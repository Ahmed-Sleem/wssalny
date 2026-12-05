/**
 * Authoritative Offline License Token Endpoint (`GET /v1/license`)
 * Mints Ed25519-signed `WSL1` tokens from D1 `families` trial/paid dates.
 */
import { OFFLINE_TRIAL_LICENSE_MAX_DAYS, BILLING_DAYS } from "../../../shared/protocol.js";
import { mintLicenseToken } from "../crypto/license.js";
import {
  authenticatePairedDevice,
  authenticateParentSession,
  okResponse,
  requireEnvSecrets,
} from "../middleware/security.js";

export async function handleGetLicense(request, env, db, requestId, nowSec) {
  requireEnvSecrets(env, ["LICENSE_SIGNING_PRIV", "LICENSE_SIGNING_KID"]);

  const actor = request.headers.get("X-Wssalny-Device")
    ? await authenticatePairedDevice(request, db, "", nowSec)
    : await authenticateParentSession(request, env, db, nowSec);

  const fam = await db
    .prepare("SELECT id, trial_ends_at AS trialEndsAt, paid_until AS paidUntil FROM families WHERE id = ?")
    .bind(actor.familyId)
    .first();

  if (!fam) {
    return okResponse(
      { active: false, tier: "expired", licenseToken: null, serverTimeSec: nowSec },
      requestId,
      request,
      env
    );
  }

  let tier = "expired";
  let exp = 0;
  if (fam.paidUntil && fam.paidUntil > nowSec) {
    tier = "paid";
    exp = Math.min(fam.paidUntil, nowSec + BILLING_DAYS * 86400);
  } else if (fam.trialEndsAt > nowSec) {
    tier = "trial";
    exp = Math.min(fam.trialEndsAt, nowSec + OFFLINE_TRIAL_LICENSE_MAX_DAYS * 86400);
  }

  if (tier === "expired") {
    return okResponse(
      {
        active: false,
        tier: "expired",
        licenseToken: null,
        trialEndsAt: fam.trialEndsAt,
        paidUntil: fam.paidUntil,
        serverTimeSec: nowSec,
      },
      requestId,
      request,
      env
    );
  }

  const licenseToken = await mintLicenseToken({
    privateKeyOrB64u: env.LICENSE_SIGNING_PRIV,
    kid: env.LICENSE_SIGNING_KID,
    alg: env.LICENSE_SIGNING_ALG || "Ed25519",
    familyId: fam.id,
    tier,
    exp,
    iat: nowSec,
  });

  return okResponse(
    {
      active: true,
      tier,
      exp,
      licenseToken,
      trialEndsAt: fam.trialEndsAt,
      paidUntil: fam.paidUntil,
      serverTimeSec: nowSec,
    },
    requestId,
    request,
    env
  );
}
