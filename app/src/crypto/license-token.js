/**
 * Offline Ed25519 License Token Verifier (`WSL1.<header>.<payload>.<sig>`)
 * Verifies trial/paid entitlement offline without trusting device wall clock alone.
 */
import {
  fromBase64Url,
  bytesToUtf8,
  importVerifyKeyB64u,
  verifyBytes,
} from "../../../shared/crypto.js";

export const LICENSE_PREFIX = "WSL1";

/**
 * Verify a signed offline licenseToken against pinned Worker public keys by `kid`.
 * Returns `{ ok: true, payload }` or `{ ok: false, code, messageKey }`.
 */
export async function verifyLicenseToken(
  tokenStr,
  publicKeysByKid,
  nowSec = Math.floor(Date.now() / 1000),
  expectedFamilyId = undefined
) {
  if (typeof tokenStr !== "string") {
    return { ok: false, code: "LICENSE_MISSING", messageKey: "err.expired_license" };
  }
  const parts = tokenStr.split(".");
  if (parts.length !== 4 || parts[0] !== LICENSE_PREFIX) {
    return { ok: false, code: "LICENSE_MALFORMED", messageKey: "err.invalid_signature" };
  }
  const [, hdrB64, payB64, sigB64] = parts;
  let header;
  let payload;
  let sigBytes;
  try {
    header = JSON.parse(bytesToUtf8(fromBase64Url(hdrB64)));
    payload = JSON.parse(bytesToUtf8(fromBase64Url(payB64)));
    sigBytes = fromBase64Url(sigB64);
  } catch {
    return { ok: false, code: "LICENSE_MALFORMED", messageKey: "err.invalid_signature" };
  }

  const keyInfo = publicKeysByKid?.[header?.kid];
  if (!keyInfo || !keyInfo.pubB64u) {
    return { ok: false, code: "LICENSE_UNKNOWN_KID", messageKey: "err.invalid_signature" };
  }
  const alg = header.alg || keyInfo.alg || "Ed25519";
  let validSig = false;
  try {
    const pubKey =
      typeof keyInfo.pubB64u === "string"
        ? await importVerifyKeyB64u(keyInfo.pubB64u, alg)
        : keyInfo.pubB64u;
    validSig = await verifyBytes(pubKey, sigBytes, `${LICENSE_PREFIX}.${hdrB64}.${payB64}`, alg);
  } catch {
    validSig = false;
  }
  if (!validSig) {
    return { ok: false, code: "LICENSE_BAD_SIGNATURE", messageKey: "err.invalid_signature" };
  }

  if (
    !payload ||
    typeof payload.familyId !== "string" ||
    !["trial", "paid"].includes(payload.tier) ||
    typeof payload.exp !== "number"
  ) {
    return { ok: false, code: "LICENSE_INVALID_CLAIMS", messageKey: "err.invalid_signature" };
  }
  if (expectedFamilyId && payload.familyId !== expectedFamilyId) {
    return { ok: false, code: "LICENSE_FAMILY_MISMATCH", messageKey: "err.invalid_signature" };
  }
  if (nowSec > payload.exp) {
    return { ok: false, code: "LICENSE_EXPIRED", messageKey: "err.expired_license" };
  }
  return { ok: true, payload };
}
