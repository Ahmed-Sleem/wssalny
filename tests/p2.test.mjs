import test from "node:test";
import assert from "node:assert/strict";
import {
  generateSigningKeyPair,
  exportPublicKeyB64u,
  toBase64Url,
  fromBase64Url,
  utf8ToBytes,
  bytesToUtf8,
} from "../shared/crypto.js";
import {
  createDeviceIdentityKeyPair,
  generateFamilySyncKey,
  encryptSyncJson,
  decryptSyncJson,
  sealBlobWithSecret,
  unsealBlobWithSecret,
} from "../app/src/crypto/keystore.js";
import { verifyLicenseToken } from "../app/src/crypto/license-token.js";
import {
  signPassHeader,
  createRotatingQrToken,
  verifyGateToken,
} from "../app/src/crypto/pass-token.js";
import { OfflineStore, STORES } from "../app/src/storage/idb.js";
import { mintLicenseToken } from "../worker/src/crypto/license.js";

async function setupFixture(preferAlg = "Ed25519") {
  const workerKeys = await generateSigningKeyPair({ extractable: false, preferAlg });
  const workerPubB64u = await exportPublicKeyB64u(workerKeys.publicKey);
  const licensePublicKeys = {
    "wssalny-lic-v1": { pubB64u: workerPubB64u, alg: workerKeys.alg },
  };

  const parentKeys = await createDeviceIdentityKeyPair({ preferAlg });
  const adultKeys = await createDeviceIdentityKeyPair({ preferAlg });

  const nowMs = 1_780_000_000_000; // aligned cleanly
  const nowSec = Math.floor(nowMs / 1000);
  const familyId = "fam_test_01";
  const passId = "pas_test_01";

  const licenseToken = await mintLicenseToken({
    privateKeyOrB64u: workerKeys.privateKey,
    kid: "wssalny-lic-v1",
    alg: workerKeys.alg,
    familyId,
    tier: "paid",
    exp: nowSec + 86400 * 30,
    iat: nowSec,
  });

  const passHeader = {
    v: 1,
    passId,
    familyId,
    studentId: "stu_1",
    studentName: "Youssef",
    adultName: "Uncle Karim",
    kind: "regular",
    adultPubKey: adultKeys.pubB64u,
    adultAlg: adultKeys.alg,
    validFrom: nowSec - 60,
    validUntil: nowSec + 86400,
  };

  const signed = await signPassHeader(parentKeys.privateKey, parentKeys.alg, passHeader);
  return {
    nowMs,
    nowSec,
    familyId,
    passId,
    workerKeys,
    licensePublicKeys,
    licenseToken,
    parentKeys,
    adultKeys,
    signed,
  };
}

function makeCtx(fx, overrides = {}) {
  return {
    familyId: fx.familyId,
    rootPubKeyB64u: fx.parentKeys.pubB64u,
    rootAlg: fx.parentKeys.alg,
    licenseToken: fx.licenseToken,
    licensePublicKeys: fx.licensePublicKeys,
    revokedIds: new Set(),
    usedOneTimePassIds: new Set(),
    consumedSlots: new Map(),
    nowMs: fx.nowMs,
    serverTimeOffsetMs: 0,
    ...overrides,
  };
}

test("P2 private identity keys are non-extractable via WebCrypto exportKey", async () => {
  const dev = await createDeviceIdentityKeyPair();
  assert.equal(dev.privateKey.extractable, false);
  await assert.rejects(() => crypto.subtle.exportKey("pkcs8", dev.privateKey));
});

test("P2 valid 30s slot and +-1 slot boundary tolerance pass; +-2 slots fail", async () => {
  const fx = await setupFixture("Ed25519");
  const { token: currentTok } = await createRotatingQrToken({
    ...fx.signed,
    passId: fx.passId,
    adultPrivKey: fx.adultKeys.privateKey,
    adultAlg: fx.adultKeys.alg,
    nowMs: fx.nowMs,
  });

  const ctx = makeCtx(fx);
  const okCurrent = await verifyGateToken(currentTok, ctx);
  assert.equal(okCurrent.ok, true);
  assert.equal(okCurrent.passHeader.adultName, "Uncle Karim");

  // slot - 1 (-30s) and slot + 1 (+30s)
  const { token: prevTok } = await createRotatingQrToken({
    ...fx.signed,
    passId: fx.passId,
    adultPrivKey: fx.adultKeys.privateKey,
    adultAlg: fx.adultKeys.alg,
    nowMs: fx.nowMs - 30_000,
  });
  const { token: nextTok } = await createRotatingQrToken({
    ...fx.signed,
    passId: fx.passId,
    adultPrivKey: fx.adultKeys.privateKey,
    adultAlg: fx.adultKeys.alg,
    nowMs: fx.nowMs + 30_000,
  });
  assert.equal((await verifyGateToken(prevTok, makeCtx(fx))).ok, true);
  assert.equal((await verifyGateToken(nextTok, makeCtx(fx))).ok, true);

  // slot - 2 (-60s) and slot + 2 (+60s) must fail
  const { token: minus2 } = await createRotatingQrToken({
    ...fx.signed,
    passId: fx.passId,
    adultPrivKey: fx.adultKeys.privateKey,
    adultAlg: fx.adultKeys.alg,
    nowMs: fx.nowMs - 60_000,
  });
  const { token: plus2 } = await createRotatingQrToken({
    ...fx.signed,
    passId: fx.passId,
    adultPrivKey: fx.adultKeys.privateKey,
    adultAlg: fx.adultKeys.alg,
    nowMs: fx.nowMs + 60_000,
  });
  const resM2 = await verifyGateToken(minus2, makeCtx(fx));
  const resP2 = await verifyGateToken(plus2, makeCtx(fx));
  assert.equal(resM2.ok, false);
  assert.equal(resM2.code, "SLOT_OUT_OF_WINDOW");
  assert.equal(resP2.ok, false);
  assert.equal(resP2.code, "SLOT_OUT_OF_WINDOW");
});

test("P2 anti-replay rejects 2nd scan of same (passId, slot) and guest_once reuse", async () => {
  const fx = await setupFixture();
  const ctx = makeCtx(fx);
  const { token } = await createRotatingQrToken({
    ...fx.signed,
    passId: fx.passId,
    adultPrivKey: fx.adultKeys.privateKey,
    adultAlg: fx.adultKeys.alg,
    nowMs: fx.nowMs,
  });
  assert.equal((await verifyGateToken(token, ctx)).ok, true);
  const replay = await verifyGateToken(token, ctx);
  assert.equal(replay.ok, false);
  assert.equal(replay.code, "SLOT_REPLAYED");

  // guest_once cannot be reused even in a fresh +30s slot
  const onceHeader = { ...fx.signed.passHeader, passId: "pas_once_1", kind: "guest_once" };
  const signedOnce = await signPassHeader(fx.parentKeys.privateKey, fx.parentKeys.alg, onceHeader);
  const t1 = await createRotatingQrToken({
    ...signedOnce,
    passId: "pas_once_1",
    adultPrivKey: fx.adultKeys.privateKey,
    adultAlg: fx.adultKeys.alg,
    nowMs: fx.nowMs,
  });
  const t2 = await createRotatingQrToken({
    ...signedOnce,
    passId: "pas_once_1",
    adultPrivKey: fx.adultKeys.privateKey,
    adultAlg: fx.adultKeys.alg,
    nowMs: fx.nowMs + 30_000,
  });
  assert.equal((await verifyGateToken(t1.token, ctx)).ok, true);
  const secondOnce = await verifyGateToken(t2.token, { ...ctx, nowMs: fx.nowMs + 30_000 });
  assert.equal(secondOnce.ok, false);
  assert.equal(secondOnce.code, "PASS_ONE_TIME_USED");
});

test("P2 tampered passHeader, adultSlotSig, revoked passId, and expired/forged licenseToken fail closed", async () => {
  const fx = await setupFixture();
  const { token } = await createRotatingQrToken({
    ...fx.signed,
    passId: fx.passId,
    adultPrivKey: fx.adultKeys.privateKey,
    adultAlg: fx.adultKeys.alg,
    nowMs: fx.nowMs,
  });
  const parts = token.split(".");
  const tamperedHeader = JSON.parse(bytesToUtf8(fromBase64Url(parts[1])));
  tamperedHeader.adultName = "Imposter";
  const tamperedToken = [
    parts[0],
    toBase64Url(utf8ToBytes(JSON.stringify(tamperedHeader))),
    parts[2],
    parts[3],
    parts[4],
  ].join(".");

  const hdrRes = await verifyGateToken(tamperedToken, makeCtx(fx));
  assert.equal(hdrRes.ok, false);
  assert.equal(hdrRes.code, "PARENT_SIG_INVALID");

  // Tamper adult slot signature deterministically (flip first character)
  const flippedAdultSig = (parts[4][0] === "A" ? "B" : "A") + parts[4].slice(1);
  const badSigToken = [parts[0], parts[1], parts[2], parts[3], flippedAdultSig].join(".");
  const adultRes = await verifyGateToken(badSigToken, makeCtx(fx));
  assert.equal(adultRes.ok, false);
  assert.equal(adultRes.code, "ADULT_SIG_INVALID");

  // Revoked pass
  const revRes = await verifyGateToken(token, makeCtx(fx, { revokedIds: new Set([fx.passId]) }));
  assert.equal(revRes.ok, false);
  assert.equal(revRes.code, "PASS_REVOKED");

  // Expired licenseToken
  const expiredLic = await mintLicenseToken({
    privateKeyOrB64u: fx.workerKeys.privateKey,
    kid: "wssalny-lic-v1",
    alg: fx.workerKeys.alg,
    familyId: fx.familyId,
    tier: "trial",
    exp: fx.nowSec - 1,
    iat: fx.nowSec - 100,
  });
  const expRes = await verifyGateToken(token, makeCtx(fx, { licenseToken: expiredLic }));
  assert.equal(expRes.ok, false);
  assert.equal(expRes.code, "LICENSE_EXPIRED");

  // Forged licenseToken deterministically (flip first signature character)
  const licParts = fx.licenseToken.split(".");
  const flippedLicSig = (licParts[3][0] === "A" ? "B" : "A") + licParts[3].slice(1);
  const forgedLic = `${licParts[0]}.${licParts[1]}.${licParts[2]}.${flippedLicSig}`;
  const forgedRes = await verifyLicenseToken(forgedLic, fx.licensePublicKeys, fx.nowSec);
  assert.equal(forgedRes.ok, false);
  assert.equal(forgedRes.code, "LICENSE_BAD_SIGNATURE");
});

test("P2 ECDSA P-256 fallback keypairs work identically end-to-end", async () => {
  const fx = await setupFixture("P-256");
  assert.equal(fx.parentKeys.alg, "P-256");
  assert.equal(fx.adultKeys.alg, "P-256");
  const { token } = await createRotatingQrToken({
    ...fx.signed,
    passId: fx.passId,
    adultPrivKey: fx.adultKeys.privateKey,
    adultAlg: fx.adultKeys.alg,
    nowMs: fx.nowMs,
  });
  const res = await verifyGateToken(token, makeCtx(fx));
  assert.equal(res.ok, true);
});

test("P2 AES-GCM familySyncKey, sealed blobs, and OfflineStore work cleanly", async () => {
  const syncKey = await generateFamilySyncKey();
  const env = await encryptSyncJson(syncKey, { adultName: "Mom", studentName: "Youssef" });
  const dec = await decryptSyncJson(syncKey, env);
  assert.equal(dec.adultName, "Mom");
  await assert.rejects(() => decryptSyncJson(syncKey, env, "wrong-aad"));

  const sealed = await sealBlobWithSecret(utf8ToBytes("secret-guest-key"), "201012345678:1234");
  const unsealed = await unsealBlobWithSecret(sealed, "201012345678:1234");
  assert.equal(bytesToUtf8(unsealed), "secret-guest-key");
  await assert.rejects(() => unsealBlobWithSecret(sealed, "201012345678:9999"));

  const store = new OfflineStore(undefined);
  assert.equal(STORES.length, 7);
  await store.put("profile", "me", { role: "parent" });
  assert.deepEqual(await store.get("profile", "me"), { role: "parent" });
});
