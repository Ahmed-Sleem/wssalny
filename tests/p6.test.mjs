import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { wrapNodeSqliteAsD1 } from "../worker/src/db/d1.js";
import { handleRequest } from "../worker/src/index.js";
import {
  generateSigningKeyPair,
  exportPublicKeyB64u,
  toBase64Url,
} from "../shared/crypto.js";
import { mintLicenseToken } from "../worker/src/crypto/license.js";
import { createRotatingQrToken } from "../app/src/crypto/pass-token.js";
import { OfflineStore } from "../app/src/storage/idb.js";
import { AppStateManager } from "../app/src/state/app-store.js";
import { decryptSyncJson } from "../app/src/crypto/keystore.js";

async function makeP6Env() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(fs.readFileSync("worker/migrations/0001_init.sql", "utf8"));
  const db = wrapNodeSqliteAsD1(sqlite);

  // Generate real P-256 VAPID keys for RFC 8291/8292 Web Push tests
  const vapidKp = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const vapidPriv = toBase64Url(await crypto.subtle.exportKey("pkcs8", vapidKp.privateKey));
  const rawPub = new Uint8Array(await crypto.subtle.exportKey("raw", vapidKp.publicKey));
  const vapidPub = toBase64Url(rawPub);

  const pushDeliveries = [];
  const pushStatusMap = new Map();

  const webauthnStub = {
    async verifyRegistrationResponse({ response }) {
      return {
        verified: true,
        registrationInfo: {
          credential: { id: response.id, publicKey: new Uint8Array([1, 2, 3]), counter: 0, transports: [] },
        },
      };
    },
    async verifyAuthenticationResponse() {
      return { verified: true, authenticationInfo: { newCounter: 1 } };
    },
  };

  const env = {
    DB: db,
    WEBAUTHN_RP_ID: "wssalny.example.com",
    WEBAUTHN_RP_NAME: "Wssalny",
    ALLOWED_ORIGINS: "https://wssalny.example.com",
    SESSION_HMAC_SECRET: "test_hmac_secret_32_bytes_minimum_value",
    VAPID_SUBJECT: "mailto:support@wssalny.example.com",
    VAPID_PUB: vapidPub,
    VAPID_PRIV: vapidPriv,
    __webauthnTestOverrides: webauthnStub,
    __pushFetch: async (endpoint, init) => {
      pushDeliveries.push({ endpoint, headers: init.headers, byteLength: init.body.byteLength });
      const status = pushStatusMap.get(endpoint) ?? 201;
      return new Response("", { status });
    },
  };

  return { env, pushDeliveries, pushStatusMap };
}

async function apiCall(env, path, { method = "POST", body, cookie, headers = {} } = {}, nowSec = 1_780_000_000) {
  const h = new Headers({ Origin: "https://wssalny.example.com", ...headers });
  if (cookie) h.set("Cookie", cookie);
  if (body !== undefined) h.set("Content-Type", "application/json");
  const req = new Request(`https://wssalny.example.com${path}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await handleRequest(req, env, {}, nowSec);
  return { status: res.status, json: await res.json(), setCookie: res.headers.get("Set-Cookie") };
}

async function registerParentWithApp(env, nowSec) {
  const wk = await generateSigningKeyPair({ extractable: false });
  const wkPub = await exportPublicKeyB64u(wk.publicKey);
  const parentState = new AppStateManager(new OfflineStore(undefined));
  const rootKp = await generateSigningKeyPair({ extractable: false });
  const rootPub = await exportPublicKeyB64u(rootKp.publicKey);

  const opt = await apiCall(env, "/v1/auth/register-options", { body: { phone: "01012345678" } }, nowSec);
  const reg = await apiCall(
    env,
    "/v1/auth/register-verify",
    {
      body: {
        challengeId: opt.json.data.challengeId,
        rootPubKey: rootPub,
        attestation: { id: "cred_p6", challenge: opt.json.data.options.challenge },
      },
    },
    nowSec
  );
  const cookie = reg.setCookie.split(";")[0];
  const lic = await mintLicenseToken({
    privateKeyOrB64u: wk.privateKey,
    kid: "wssalny-lic-v1",
    alg: wk.alg,
    familyId: reg.json.data.familyId,
    tier: "trial",
    exp: nowSec + 86400 * 7,
    iat: nowSec,
  });

  await parentState.initParentFamily({
    familyId: reg.json.data.familyId,
    userId: reg.json.data.userId,
    phoneE164: "201012345678",
    licenseToken: lic,
    licensePublicKeys: { "wssalny-lic-v1": { pubB64u: wkPub, alg: wk.alg } },
    rootKeyPair: { ...rootKp, pubB64u: rootPub },
    nowSec,
  });
  await parentState.addStudent("Salma");
  return { parentState, cookie, familyId: reg.json.data.familyId, userId: reg.json.data.userId };
}

test("P6 guest First-Claim Lock: Phone A unlocks & scans offline, wrong PIN fails, Phone B gets 409, and Parent gets Web Push", async () => {
  const { env, pushDeliveries } = await makeP6Env();
  const nowSec = 1_780_000_000;
  const { parentState, cookie } = await registerParentWithApp(env, nowSec);

  // Subscribe Primary Parent to Web Push
  const subKey = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const p256dh = toBase64Url(await crypto.subtle.exportKey("raw", subKey.publicKey));
  const auth = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
  await apiCall(
    env,
    "/v1/push/subscribe",
    { body: { endpoint: "https://push.example/sub1", p256dh, auth }, cookie },
    nowSec
  );

  // Create Guest Link (#guest=...)
  const guestBundle = await parentState.createGuestLinkBundle({
    studentId: parentState.students[0].id,
    guestName: "Aunt Nadia",
    targetPhone: "01555555555",
    pin: "4321",
    duration: "1d",
    baseUrl: "https://wssalny.example.com/app/",
    nowSec,
  });
  const createRes = await apiCall(
    env,
    "/v1/guest/create",
    {
      body: {
        passId: guestBundle.passId,
        targetPhone: guestBundle.targetPhone,
        pin: "4321",
        duration: "1d",
        sealedKeyBlob: guestBundle.sealedKeyBlob,
      },
      cookie,
    },
    nowSec
  );
  assert.equal(createRes.status, 201);

  const fragment = "#" + guestBundle.guestUrl.split("#")[1];

  // Wrong PIN fails 401 WITHOUT claiming/locking the link
  const guestWrongPin = new AppStateManager(new OfflineStore(undefined));
  await assert.rejects(
    () =>
      guestWrongPin.claimGuestFromFragment({
        fragment,
        phone: "01555555555",
        pin: "0000",
        claimFn: async (payload) => {
          const r = await apiCall(env, "/v1/guest/claim", { body: payload }, nowSec + 5);
          if (r.status !== 200) throw Object.assign(new Error(r.json.error.code), { status: r.status });
          return r.json.data;
        },
      }),
    (err) => err.status === 401
  );

  // Legitimate Phone A claims link -> unlocks guest key & notifies Parent via Web Push
  const guestPhoneA = new AppStateManager(new OfflineStore(undefined));
  const claimedPass = await guestPhoneA.claimGuestFromFragment({
    fragment,
    phone: "01555555555",
    pin: "4321",
    claimFn: async (payload) => {
      const r = await apiCall(env, "/v1/guest/claim", { body: payload }, nowSec + 10);
      assert.equal(r.status, 200);
      return r.json.data;
    },
  });
  assert.equal(guestPhoneA.profile.role, "guest");
  assert.equal(guestPhoneA.familySyncKey, null);
  assert.equal(pushDeliveries.length, 1);
  assert.ok(pushDeliveries[0].headers.Authorization.startsWith("vapid t="));

  // Guest generates live 30s QR offline & Student verifies offline
  const studentState = new AppStateManager(new OfflineStore(undefined));
  await studentState.pairFromBundleString(await parentState.createFaceToFacePairingBundle("student"));
  const { token } = await createRotatingQrToken({
    passHeaderB64: claimedPass.passHeaderB64,
    parentSigB64: claimedPass.parentSigB64,
    passId: claimedPass.passId,
    adultPrivKey: claimedPass.adultKeys.privateKey,
    adultAlg: claimedPass.adultKeys.alg,
    nowMs: (nowSec + 15) * 1000,
  });
  const gateOk = await studentState.verifyAndRecordGateScan(token, { nowMs: (nowSec + 15) * 1000 });
  assert.equal(gateOk.ok, true);
  assert.equal(gateOk.event.adultName, "Aunt Nadia");

  // Phone B trying forwarded link receives 409 ALREADY_CLAIMED_OTHER_DEVICE
  const guestPhoneB = new AppStateManager(new OfflineStore(undefined));
  await assert.rejects(
    () =>
      guestPhoneB.claimGuestFromFragment({
        fragment,
        phone: "01555555555",
        pin: "4321",
        claimFn: async (payload) => {
          const r = await apiCall(env, "/v1/guest/claim", { body: payload }, nowSec + 20);
          if (r.status !== 200) throw Object.assign(new Error(r.json.error.code), { status: r.status });
          return r.json.data;
        },
      }),
    (err) => err.status === 409 && err.message === "ALREADY_CLAIMED_OTHER_DEVICE"
  );
});

test("P6 E2E encrypted pickup sync, deduplication, revocation sync, gate PIN, and 410 push pruning", async () => {
  const { env, pushDeliveries, pushStatusMap } = await makeP6Env();
  const nowSec = 1_780_000_000;
  const { parentState, cookie } = await registerParentWithApp(env, nowSec);

  // Subscribe dead 410 endpoint + live 201 endpoint
  const subKey = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const p256dh = toBase64Url(await crypto.subtle.exportKey("raw", subKey.publicKey));
  const auth = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
  pushStatusMap.set("https://push.example/dead410", 410);
  await apiCall(env, "/v1/push/subscribe", { body: { endpoint: "https://push.example/dead410", p256dh, auth }, cookie }, nowSec);
  await apiCall(env, "/v1/push/subscribe", { body: { endpoint: "https://push.example/live", p256dh, auth }, cookie }, nowSec);

  // Pair Student device on Worker
  const bundle = await parentState.createFaceToFacePairingBundle("student");
  const studentState = new AppStateManager(new OfflineStore(undefined));
  await studentState.pairFromBundleString(bundle);
  const pairRes = await apiCall(
    env,
    "/v1/family/device-pair",
    {
      body: {
        role: "student",
        devicePubKey: studentState.profile.devicePubKey,
        deviceAlg: studentState.profile.deviceAlg,
      },
      cookie,
    },
    nowSec
  );
  assert.equal(pairRes.status, 201);
  studentState.profile.deviceId = pairRes.json.data.deviceId;

  // Student scans pass offline -> creates E2E outbox item
  const pass = await parentState.issueRegularAdultPass({
    studentId: parentState.students[0].id,
    adultName: "Driver Hassan",
    nowSec,
  });
  const { token } = await createRotatingQrToken({
    passHeaderB64: pass.passHeaderB64,
    parentSigB64: pass.parentSigB64,
    passId: pass.passId,
    adultPrivKey: pass.adultKeys.privateKey,
    adultAlg: pass.adultKeys.alg,
    nowMs: nowSec * 1000,
  });
  await studentState.verifyAndRecordGateScan(token, { nowMs: nowSec * 1000 });
  const item = studentState.syncOutbox[0];

  // Upload encrypted receipt via signed device headers
  const bodyObj = { evtId: item.id, ciphertextB64: item.ciphertextB64 };
  const rawBody = JSON.stringify(bodyObj);
  const sigHdrs = await studentState.signDeviceHeaders("POST", "/v1/events/pickup", rawBody, nowSec);
  const up1 = await apiCall(env, "/v1/events/pickup", { body: bodyObj, headers: sigHdrs }, nowSec);
  assert.equal(up1.status, 201);
  assert.equal(up1.json.data.deduplicated, false);

  // Duplicate retry deduplicates cleanly & fires ZERO extra pushes
  const up2 = await apiCall(env, "/v1/events/pickup", { body: bodyObj, headers: sigHdrs }, nowSec);
  assert.equal(up2.json.data.deduplicated, true);
  assert.equal(pushDeliveries.length, 2); // 1 to dead410 + 1 to live on first insert only

  // Dead 410 endpoint must have been pruned from D1
  const remainingSubs = await env.DB.prepare("SELECT endpoint FROM push_subscriptions").all();
  assert.deepEqual(
    remainingSubs.results.map((r) => r.endpoint),
    ["https://push.example/live"]
  );

  // D1 sync_events must NOT contain plaintext adult/student names
  const rawSyncRow = await env.DB.prepare("SELECT ciphertext_b64 FROM sync_events WHERE id = ?").bind(item.id).first();
  assert.ok(!rawSyncRow.ciphertext_b64.includes("Driver Hassan"));
  assert.ok(!rawSyncRow.ciphertext_b64.includes("Salma"));
  const decrypted = await decryptSyncJson(parentState.familySyncKey, rawSyncRow.ciphertext_b64);
  assert.equal(decrypted.adultName, "Driver Hassan");

  // Parent revokes pass & Student pulls via signed GET /v1/sync
  await apiCall(env, "/v1/passes/revoke", { body: { passId: pass.passId }, cookie }, nowSec);
  const syncHdrs = await studentState.signDeviceHeaders("GET", "/v1/sync", "", nowSec);
  const syncRes = await apiCall(env, "/v1/sync", { method: "GET", headers: syncHdrs }, nowSec);
  assert.equal(syncRes.status, 200);
  assert.equal(syncRes.json.data.revocations[0].passId, pass.passId);

  // Online 6-digit Gate PIN works once and rejects replay
  const pinCreate = await apiCall(
    env,
    "/v1/passes/gate-pin",
    { body: { passId: pass.passId, adultName: "Driver Hassan", studentName: "Salma" }, cookie },
    nowSec
  );
  assert.equal(pinCreate.status, 201);
  const pinVerifyBody = { pin: pinCreate.json.data.pin };
  const pinHdrs = await studentState.signDeviceHeaders("POST", "/v1/passes/gate-pin-verify", JSON.stringify(pinVerifyBody), nowSec);
  const pinOk = await apiCall(env, "/v1/passes/gate-pin-verify", { body: pinVerifyBody, headers: pinHdrs }, nowSec);
  assert.equal(pinOk.status, 200);
  assert.equal(pinOk.json.data.adultName, "Driver Hassan");

  const pinReplay = await apiCall(env, "/v1/passes/gate-pin-verify", { body: pinVerifyBody, headers: pinHdrs }, nowSec);
  assert.equal(pinReplay.status, 403);
});
