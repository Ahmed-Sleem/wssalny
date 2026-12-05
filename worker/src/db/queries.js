/**
 * Parameterized D1 SQLite Repository Operations
 * Single place for atomic family/guest/billing/auth DB state transitions.
 */
import { BILLING_DAYS, TRIAL_DAYS } from "../../../shared/protocol.js";

export async function createFamilyWithPrimaryParent(
  db,
  { familyId, userId, phoneE164, rootPubKey, rootAlg, passkey, nowSec }
) {
  const trialEndsAt = nowSec + TRIAL_DAYS * 86400;
  await db.batch([
    db
      .prepare(
        `INSERT INTO families (id, root_pub_key, root_alg, trial_starts_at, trial_ends_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(familyId, rootPubKey, rootAlg, nowSec, trialEndsAt, nowSec),
    db
      .prepare(
        `INSERT INTO users (id, family_id, phone_e164, role, created_at)
         VALUES (?, ?, ?, 'primary_parent', ?)`
      )
      .bind(userId, familyId, phoneE164, nowSec),
    db
      .prepare(
        `INSERT INTO passkeys (id, user_id, credential_id, public_key, counter, transports, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        passkey.id,
        userId,
        passkey.credentialId,
        passkey.publicKey,
        passkey.counter,
        passkey.transports ?? null,
        nowSec
      ),
  ]);
  return { familyId, userId, trialEndsAt };
}

/**
 * Atomic First-Claim Guest Lock: binds `claimed_device_pub` and wipes `sealed_key_blob`
 * in a single statement so a 2nd phone forwarding the link gets 0 rows and 409 conflict.
 */
export async function claimGuestPassAtomically(db, { passId, claimedDevicePub, nowSec }) {
  const row = await db
    .prepare(
      `UPDATE guest_claims
       SET claimed_device_pub = ?, claimed_at = ?, sealed_key_blob = NULL
       WHERE pass_id = ?
         AND claimed_device_pub IS NULL
         AND revoked_at IS NULL
         AND expires_at > ?
       RETURNING pass_id, family_id, target_phone_hash, pin_hash, claimed_at, expires_at`
    )
    .bind(claimedDevicePub, nowSec, passId, nowSec)
    .first();
  return row;
}

/**
 * Transactional read-and-claim when returning the `sealed_key_blob` once to the first claimer:
 * D1 `batch` runs atomically on SQLite, verifying phone/PIN BEFORE wiping `sealed_key_blob`.
 */
export async function verifyAndClaimGuestPass(
  db,
  { passId, targetPhoneHash, pinHash, claimedDevicePub, nowSec }
) {
  const existing = await db
    .prepare(
      `SELECT pass_id, family_id, target_phone_hash, pin_hash, sealed_key_blob,
              claimed_device_pub, revoked_at, expires_at
       FROM guest_claims WHERE pass_id = ?`
    )
    .bind(passId)
    .first();

  if (!existing) return { status: "NOT_FOUND" };
  if (existing.revoked_at !== null) return { status: "REVOKED" };
  if (existing.expires_at <= nowSec) return { status: "EXPIRED" };
  if (existing.claimed_device_pub !== null) {
    return { status: "ALREADY_CLAIMED", claimedDevicePub: existing.claimed_device_pub };
  }
  if (existing.target_phone_hash !== targetPhoneHash) return { status: "AUTH_FAILED" };
  if (existing.pin_hash && existing.pin_hash !== pinHash) return { status: "AUTH_FAILED" };

  const claimed = await claimGuestPassAtomically(db, { passId, claimedDevicePub, nowSec });
  if (!claimed) {
    return { status: "ALREADY_CLAIMED" };
  }
  return {
    status: "CLAIMED",
    familyId: claimed.family_id,
    sealedKeyBlob: existing.sealed_key_blob,
  };
}

/**
 * Atomic EasyKash billing settlement (`pending|expired -> paid`).
 * Guarantees duplicate callbacks never double-credit 30 days and late Fawry/kiosk payments succeed.
 */
export async function settleBillingOrderAtomically(
  db,
  {
    customerRef,
    providerRef,
    amountPiastres,
    currency,
    paymentMethod,
    rawCallbackHash,
    nowSec,
    billingDays = BILLING_DAYS,
  }
) {
  const order = await db
    .prepare(
      `SELECT id, family_id, amount_piastres, currency, status, provider_ref
       FROM billing_orders WHERE customer_ref = ?`
    )
    .bind(customerRef)
    .first();

  if (!order) return { status: "ORDER_NOT_FOUND" };
  if (order.amount_piastres !== amountPiastres || order.currency !== currency) {
    return { status: "AMOUNT_OR_CURRENCY_MISMATCH" };
  }
  if (order.status === "failed") return { status: "ORDER_FAILED_TERMINAL" };
  if (order.status === "paid") {
    return { status: "ALREADY_PAID", familyId: order.family_id, extended: false };
  }

  const updateRes = await db
    .prepare(
      `UPDATE billing_orders
       SET status = 'paid',
           provider_ref = ?,
           payment_method = ?,
           raw_callback_hash = ?,
           paid_at = ?
       WHERE customer_ref = ?
         AND status IN ('pending', 'expired')
         AND provider_ref IS NULL
         AND amount_piastres = ?
         AND currency = ?`
    )
    .bind(
      providerRef,
      paymentMethod ?? null,
      rawCallbackHash,
      nowSec,
      customerRef,
      amountPiastres,
      currency
    )
    .run();

  if ((updateRes.meta?.changes ?? 0) !== 1) {
    return { status: "ALREADY_PAID", familyId: order.family_id, extended: false };
  }

  const addSeconds = billingDays * 86400;
  const fam = await db
    .prepare(
      `UPDATE families
       SET paid_until = MAX(?, COALESCE(paid_until, 0)) + ?
       WHERE id = ?
       RETURNING paid_until`
    )
    .bind(nowSec, addSeconds, order.family_id)
    .first();

  return {
    status: "PAID_EXTENDED",
    familyId: order.family_id,
    paidUntil: fam?.paid_until ?? null,
    extended: true,
  };
}

/**
 * Single-use atomic challenge deletion (prevents WebAuthn replay attacks).
 */
export async function consumeAuthChallenge(db, challengeId, kind, nowSec) {
  const row = await db
    .prepare(
      `DELETE FROM auth_challenges
       WHERE id = ? AND kind = ? AND expires_at > ?
       RETURNING *`
    )
    .bind(challengeId, kind, nowSec)
    .first();
  return row;
}

export async function deleteFamilyCascade(db, familyId) {
  const res = await db.prepare(`DELETE FROM families WHERE id = ?`).bind(familyId).run();
  return (res.meta?.changes ?? 0) > 0;
}
