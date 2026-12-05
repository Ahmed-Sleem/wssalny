/**
 * Authoritative Offline License Token Endpoint (`GET /v1/license`)
 * Mints Ed25519-signed `WSL1` tokens from D1 `families` trial/paid dates,
 * and returns pinned public verification keys + VAPID public key.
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

  const isDevice = Boolean(request.headers.get("X-Wssalny-Device"));
  const actor = isDevice
    ? await authenticatePairedDevice(request, db, "", nowSec)
    : await authenticateParentSession(request, env, db, nowSec);

  const fam = await db
    .prepare(
      `SELECT id, root_pub_key AS rootPubKey, root_alg AS rootAlg,
              trial_ends_at AS trialEndsAt, paid_until AS paidUntil
       FROM families WHERE id = ?`
    )
    .bind(actor.familyId)
    .first();

  const kid = env.LICENSE_SIGNING_KID;
  const alg = env.LICENSE_SIGNING_ALG || "Ed25519";
  const licensePublicKeys =
    env.LICENSE_SIGNING_PUB && !String(env.LICENSE_SIGNING_PUB).startsWith("REPLACE_")
      ? { [kid]: { pubB64u: env.LICENSE_SIGNING_PUB, alg } }
      : undefined;
  const vapidPublicKey =
    env.VAPID_PUB && !String(env.VAPID_PUB).startsWith("REPLACE_") ? env.VAPID_PUB : null;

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

  const licenseToken =
    tier === "expired"
      ? null
      : await mintLicenseToken({
          privateKeyOrB64u: env.LICENSE_SIGNING_PRIV,
          kid,
          alg,
          familyId: fam.id,
          tier,
          exp,
          iat: nowSec,
        });

  return okResponse(
    {
      active: tier !== "expired",
      tier,
      exp: tier === "expired" ? undefined : exp,
      licenseToken,
      licensePublicKeys,
      vapidPublicKey,
      familyId: fam.id,
      rootPubKey: fam.rootPubKey,
      rootAlg: fam.rootAlg,
      ...(!isDevice
        ? { userId: actor.userId, role: actor.role, phoneE164: actor.phoneE164 }
        : { deviceId: actor.deviceId, role: actor.role }),
      trialEndsAt: fam.trialEndsAt,
      paidUntil: fam.paidUntil,
      serverTimeSec: nowSec,
    },
    requestId,
    request,
    env
  );
}
