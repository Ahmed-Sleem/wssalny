import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { wrapNodeSqliteAsD1 } from "../worker/src/db/d1.js";
import { handleRequest } from "../worker/src/index.js";
import { computeEasyKashCallbackHmac } from "../worker/src/routes/billing.js";
import {
  generateSigningKeyPair,
  exportPublicKeyB64u,
  toBase64Url,
} from "../shared/crypto.js";
import { verifyLicenseToken } from "../app/src/crypto/license-token.js";

async function makeP7Env() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(fs.readFileSync("worker/migrations/0001_init.sql", "utf8"));
  const db = wrapNodeSqliteAsD1(sqlite);

  const licKp = await generateSigningKeyPair({ extractable: true, preferAlg: "Ed25519" });
  const licPrivB64u = toBase64Url(await crypto.subtle.exportKey("pkcs8", licKp.privateKey));
  const licPubB64u = await exportPublicKeyB64u(licKp.publicKey);

  const easykashCalls = [];
  const webauthnStub = {
    async verifyRegistrationResponse({ response }) {
      return {
        verified: true,
        registrationInfo: {
          credential: { id: response.id, publicKey: new Uint8Array([1, 2]), counter: 0, transports: [] },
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
    LICENSE_SIGNING_KID: "wssalny-lic-v1",
    LICENSE_SIGNING_ALG: licKp.alg,
    LICENSE_SIGNING_PRIV: licPrivB64u,
    LICENSE_SIGNING_PUB: licPubB64u,
    EASYKASH_API_BASE: "https://sandbox.easykash.example",
    EASYKASH_API_KEY: "test_ek_api_key",
    EASYKASH_HMAC_SECRET: "test_ek_hmac_secret_64_bytes",
    EASYKASH_PRODUCT_CODE: "WSSALNY_MO",
    __webauthnTestOverrides: webauthnStub,
    __easykashFetch: async (url, init) => {
      const payload = JSON.parse(init.body);
      easykashCalls.push({ url, payload });
      return new Response(
        JSON.stringify({ redirectUrl: `https://sandbox.easykash.example/pay/${payload.customerReference}` }),
        { status: 200 }
      );
    },
  };

  return {
    env,
    easykashCalls,
    licensePublicKeys: { "wssalny-lic-v1": { pubB64u: licPubB64u, alg: licKp.alg } },
  };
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

test("P7 trial gating, server-hardcoded checkout, HMAC callback negative checks, and offline license minting", async () => {
  const { env, easykashCalls, licensePublicKeys } = await makeP7Env();
  const t0 = 1_780_000_000;

  // Register family (30d trial)
  const opt = await apiCall(env, "/v1/auth/register-options", { body: { phone: "01012345678" } }, t0);
  const reg = await apiCall(
    env,
    "/v1/auth/register-verify",
    {
      body: {
        challengeId: opt.json.data.challengeId,
        rootPubKey: "pub_root_key_1234567890",
        attestation: { id: "cred_p7", challenge: opt.json.data.options.challenge },
      },
    },
    t0
  );
  let cookie = reg.setCookie.split(";")[0];
  const familyId = reg.json.data.familyId;

  // During active trial: GET /v1/license mints verifiable trial licenseToken
  const trialLic = await apiCall(env, "/v1/license", { method: "GET", cookie }, t0 + 10);
  assert.equal(trialLic.status, 200);
  assert.equal(trialLic.json.data.active, true);
  assert.equal(trialLic.json.data.tier, "trial");
  const verifiedTrial = await verifyLicenseToken(
    trialLic.json.data.licenseToken,
    licensePublicKeys,
    t0 + 10,
    familyId
  );
  assert.equal(verifiedTrial.ok, true);

  // After 31 days: Day-0 cookie expires (7d TTL), so parent logs in fresh
  const tExpired = t0 + 31 * 86400;
  const expiredCookieRes = await apiCall(env, "/v1/license", { method: "GET", cookie }, tExpired);
  assert.equal(expiredCookieRes.status, 401);

  const lOpt = await apiCall(env, "/v1/auth/login-options", { body: { phone: "01012345678" } }, tExpired);
  const lVer = await apiCall(
    env,
    "/v1/auth/login-verify",
    { body: { challengeId: lOpt.json.data.challengeId, assertion: { id: "cred_p7", challenge: lOpt.json.data.options.challenge } } },
    tExpired
  );
  cookie = lVer.setCookie.split(";")[0];

  const expLic = await apiCall(env, "/v1/license", { method: "GET", cookie }, tExpired);
  assert.equal(expLic.json.data.active, false);
  assert.equal(expLic.json.data.tier, "expired");
  assert.equal(expLic.json.data.licenseToken, null);

  // Checkout rejects client-submitted amount
  const badAmtBody = await apiCall(
    env,
    "/v1/billing/checkout",
    { body: { amount: 1 }, cookie, headers: { "Idempotency-Key": "idem_bad_1" } },
    tExpired
  );
  assert.equal(badAmtBody.status, 400);
  assert.equal(badAmtBody.json.error.code, "UNKNOWN_FIELD");

  // Valid checkout hardcodes 199 EGP and honors Idempotency-Key
  const co1 = await apiCall(
    env,
    "/v1/billing/checkout",
    { body: {}, cookie, headers: { "Idempotency-Key": "idem_checkout_1234" } },
    tExpired
  );
  const co2 = await apiCall(
    env,
    "/v1/billing/checkout",
    { body: {}, cookie, headers: { "Idempotency-Key": "idem_checkout_1234" } },
    tExpired
  );
  assert.equal(co1.status, 200);
  assert.equal(co1.json.data.amountPiastres, 19900);
  assert.equal(co1.json.data.customerReference, co2.json.data.customerReference);
  assert.equal(easykashCalls[0].payload.amount, 199);

  const custRef = co1.json.data.customerReference;

  // Before webhook arrives, family MUST remain expired (simulating unverified redirect ?status=PAID)
  const stillLocked = await apiCall(env, "/v1/license", { method: "GET", cookie }, tExpired + 5);
  assert.equal(stillLocked.json.data.active, false);

  // Tampered HMAC signature rejected 403
  const baseCb = {
    ProductCode: "WSSALNY_MO",
    Amount: 199,
    currency: "EGP",
    PaymentMethod: "InstaPay",
    status: "PAID",
    easykashRef: "ek_tx_9001",
    customerReference: custRef,
  };
  const validHmac = await computeEasyKashCallbackHmac(baseCb, env.EASYKASH_HMAC_SECRET);
  const flippedHmac = (validHmac[0] === "a" ? "b" : "a") + validHmac.slice(1);
  const badSig = await apiCall(
    env,
    "/v1/billing/easykash-callback",
    { body: { ...baseCb, signatureHash: flippedHmac }, headers: {} },
    tExpired + 10
  );
  assert.equal(badSig.status, 403);

  // Wrong amount rejected 400 even with valid HMAC
  const wrongAmtCb = { ...baseCb, Amount: 1 };
  wrongAmtCb.signatureHash = await computeEasyKashCallbackHmac(wrongAmtCb, env.EASYKASH_HMAC_SECRET);
  const badAmtCb = await apiCall(
    env,
    "/v1/billing/easykash-callback",
    { body: wrongAmtCb },
    tExpired + 10
  );
  assert.equal(badAmtCb.status, 400);

  // Valid HMAC PAID callback settles order & credits 30 days once
  const goodCb = { ...baseCb, signatureHash: validHmac };
  const settle1 = await apiCall(env, "/v1/billing/easykash-callback", { body: goodCb }, tExpired + 15);
  assert.equal(settle1.status, 200);
  assert.equal(settle1.json.data.status, "PAID_EXTENDED");
  const expectedPaidUntil = tExpired + 15 + 30 * 86400;
  assert.equal(settle1.json.data.paidUntil, expectedPaidUntil);

  // Duplicate webhook retry returns ALREADY_PAID & does not add another 30 days
  const settle2 = await apiCall(env, "/v1/billing/easykash-callback", { body: goodCb }, tExpired + 20);
  assert.equal(settle2.status, 200);
  assert.equal(settle2.json.data.extended, false);

  // Now GET /v1/license mints active 30-day 'paid' licenseToken
  const paidLic = await apiCall(env, "/v1/license", { method: "GET", cookie }, tExpired + 25);
  assert.equal(paidLic.json.data.active, true);
  assert.equal(paidLic.json.data.tier, "paid");
  const verifiedPaid = await verifyLicenseToken(
    paidLic.json.data.licenseToken,
    licensePublicKeys,
    tExpired + 25,
    familyId
  );
  assert.equal(verifiedPaid.ok, true);
  assert.equal(verifiedPaid.payload.exp, expectedPaidUntil);

  // Missing EASYKASH_HMAC_SECRET fails closed (503 CONFIG_MISSING)
  const noSecret = await apiCall(
    { ...env, EASYKASH_HMAC_SECRET: undefined },
    "/v1/billing/easykash-callback",
    { body: goodCb },
    tExpired + 30
  );
  assert.equal(noSecret.status, 503);
});
