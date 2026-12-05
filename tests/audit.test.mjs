import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { wrapNodeSqliteAsD1 } from "../worker/src/db/d1.js";
import { handleRequest } from "../worker/src/index.js";
import { AppStateManager } from "../app/src/state/app-store.js";
import { OfflineStore } from "../app/src/storage/idb.js";
import { buildApp } from "../scripts/build-app.mjs";
import { generateSigningKeyPair, exportPublicKeyB64u, toBase64Url } from "../shared/crypto.js";

test("AUDIT device-claim pairing, license public keys propagation, E2E sync apply, and dist/pages CSP build", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(fs.readFileSync("worker/migrations/0001_init.sql", "utf8"));
  const db = wrapNodeSqliteAsD1(sqlite);

  const licKp = await generateSigningKeyPair({ extractable: true, preferAlg: "Ed25519" });
  const licPrivB64u = toBase64Url(await crypto.subtle.exportKey("pkcs8", licKp.privateKey));
  const licPubB64u = await exportPublicKeyB64u(licKp.publicKey);
  const t0 = 1_780_000_000;

  const env = {
    DB: db,
    WEBAUTHN_RP_ID: "wssalny.example.com",
    WEBAUTHN_RP_NAME: "Wssalny",
    ALLOWED_ORIGINS: "https://wssalny.example.com",
    SESSION_HMAC_SECRET: "audit_test_hmac_secret_32_bytes_min",
    LICENSE_SIGNING_KID: "wssalny-lic-v1",
    LICENSE_SIGNING_ALG: licKp.alg,
    LICENSE_SIGNING_PRIV: licPrivB64u,
    LICENSE_SIGNING_PUB: licPubB64u,
    VAPID_PUB: "BTestVapidPublicKeyForAuditTest1234567890",
    __webauthnTestOverrides: {
      async verifyRegistrationResponse({ response }) {
        return {
          verified: true,
          registrationInfo: {
            credential: { id: response.id, publicKey: new Uint8Array([1, 2]), counter: 0, transports: [] },
          },
        };
      },
    },
  };

  async function api(path, { method = "POST", body, cookie, headers = {} } = {}, nowSec = t0) {
    const h = new Headers({ Origin: "https://wssalny.example.com", ...headers });
    if (cookie) h.set("Cookie", cookie);
    if (body !== undefined) h.set("Content-Type", "application/json");
    const req = new Request(`https://wssalny.example.com${path}`, {
      method,
      headers: h,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const res = await handleRequest(req, env, {}, nowSec);
    return { status: res.status, json: await res.json(), cookie: res.headers.get("Set-Cookie") };
  }

  // 1. Parent registers & initializes AppStateManager
  const parent = new AppStateManager(new OfflineStore());
  const rootKp = await generateSigningKeyPair({ extractable: false, preferAlg: "Ed25519" });
  rootKp.pubB64u = await exportPublicKeyB64u(rootKp.publicKey);

  const opt = await api("/v1/auth/register-options", { body: { phone: "01012345678" } });
  const reg = await api("/v1/auth/register-verify", {
    body: {
      challengeId: opt.json.data.challengeId,
      rootPubKey: rootKp.pubB64u,
      rootAlg: rootKp.alg,
      attestation: { id: "cred_audit", challenge: opt.json.data.options.challenge },
    },
  });
  const cookie = reg.cookie.split(";")[0];

  // GET /v1/license supplies licensePublicKeys + vapidPublicKey + rootPubKey
  const lic = await api("/v1/license", { method: "GET", cookie });
  assert.equal(lic.status, 200);
  assert.equal(lic.json.data.licensePublicKeys["wssalny-lic-v1"].pubB64u, licPubB64u);
  assert.equal(lic.json.data.vapidPublicKey, env.VAPID_PUB);

  await parent.initParentFamily({
    familyId: reg.json.data.familyId,
    userId: reg.json.data.userId,
    phoneE164: "201012345678",
    licenseToken: lic.json.data.licenseToken,
    licensePublicKeys: lic.json.data.licensePublicKeys,
    rootKeyPair: rootKp,
    nowSec: t0,
  });
  await parent.addStudent("Ali");

  // 2. Parent generates WSP1 pairing bundle with pairGrantSig -> Student pairs & claims deviceId
  const bundle = await parent.createFaceToFacePairingBundle("student", t0);
  const student = new AppStateManager(new OfflineStore());
  await student.pairFromBundleString(bundle);
  assert.ok(student.profile.pairGrantSig);

  // Tampered signature rejected 403
  const badClaim = await api("/v1/family/device-claim", {
    body: {
      familyId: student.profile.familyId,
      role: student.profile.pairGrant.role,
      exp: student.profile.pairGrant.exp,
      nonce: student.profile.pairGrant.nonce,
      pairGrantSig: "A".repeat(86),
      devicePubKey: student.profile.devicePubKey,
      deviceAlg: student.profile.deviceAlg,
    },
  });
  assert.equal(badClaim.status, 403);

  // Valid claim assigns real deviceId
  const goodClaim = await api("/v1/family/device-claim", {
    body: {
      familyId: student.profile.familyId,
      role: student.profile.pairGrant.role,
      exp: student.profile.pairGrant.exp,
      nonce: student.profile.pairGrant.nonce,
      pairGrantSig: student.profile.pairGrantSig,
      devicePubKey: student.profile.devicePubKey,
      deviceAlg: student.profile.deviceAlg,
    },
  });
  assert.equal(goodClaim.status, 201);
  student.profile.deviceId = goodClaim.json.data.deviceId;

  // 3. Regular driver scan -> Student outbox -> Worker POST /v1/events/pickup -> Parent sync decrypts
  const pass = await parent.issueRegularAdultPass({
    studentId: parent.students[0].id,
    adultName: "Omar",
    nowSec: t0,
  });
  const { createRotatingQrToken } = await import("../app/src/crypto/pass-token.js");
  const { token } = await createRotatingQrToken({
    passHeaderB64: pass.passHeaderB64,
    parentSigB64: pass.parentSigB64,
    passId: pass.passId,
    adultPrivKey: pass.adultKeys.privateKey,
    adultAlg: pass.adultKeys.alg,
    nowMs: t0 * 1000,
  });

  const scanRes = await student.verifyAndRecordGateScan(token, { nowMs: t0 * 1000 });
  assert.equal(scanRes.ok, true);

  const outboxItem = student.syncOutbox[0];
  const pickupBody = JSON.stringify({ evtId: outboxItem.id, ciphertextB64: outboxItem.ciphertextB64 });
  const devHdrs = await student.signDeviceHeaders("POST", "/v1/events/pickup", pickupBody, t0 + 1);
  const up = await api("/v1/events/pickup", {
    body: JSON.parse(pickupBody),
    headers: devHdrs,
  }, t0 + 1);
  assert.equal(up.status, 201);

  const syncRes = await api("/v1/sync", { method: "GET", cookie }, t0 + 2);
  assert.equal(syncRes.status, 200);
  const changed = await parent.applyRemoteSyncData(syncRes.json.data);
  assert.equal(changed, true);
  assert.equal(parent.pickupHistory[0].adultName, "Omar");
  assert.equal(parent.pickupHistory[0].studentName, "Ali");

  // 4. Combined Cloudflare Pages output (dist/pages/) has app, Arabic site, fonts, and hash-pinned CSP
  const built = await buildApp();
  assert.ok(fs.existsSync("dist/pages/app/index.html"));
  assert.ok(fs.existsSync("dist/pages/ar/index.html"));
  assert.ok(fs.existsSync("dist/pages/_headers"));
  const headersTxt = fs.readFileSync("dist/pages/_headers", "utf8");
  assert.match(headersTxt, new RegExp(`'sha256-${built.scriptHash.replace(/[+/=]/g, "\\$&")}'`));
  assert.doesNotMatch(headersTxt, /unsafe-inline/);
});
