/**
 * Worker-side Ed25519 License Token Minter (`WSL1.<header>.<payload>.<sig>`)
 * Reuses shared/crypto.js primitives. Only Worker holds LICENSE_SIGNING_PRIV.
 */
import {
  utf8ToBytes,
  toBase64Url,
  importSignKeyB64u,
  signBytes,
} from "../../../shared/crypto.js";

export const LICENSE_PREFIX = "WSL1";

export async function mintLicenseToken({
  privateKeyOrB64u,
  kid,
  alg = "Ed25519",
  familyId,
  tier,
  exp,
  iat = Math.floor(Date.now() / 1000),
}) {
  const privKey =
    typeof privateKeyOrB64u === "string"
      ? await importSignKeyB64u(privateKeyOrB64u, alg, false)
      : privateKeyOrB64u;
  const hdrB64 = toBase64Url(utf8ToBytes(JSON.stringify({ alg, kid })));
  const payB64 = toBase64Url(utf8ToBytes(JSON.stringify({ familyId, tier, exp, iat })));
  const signingInput = `${LICENSE_PREFIX}.${hdrB64}.${payB64}`;
  const sig = await signBytes(privKey, signingInput, alg);
  return `${signingInput}.${toBase64Url(sig)}`;
}
