/**
 * Guest Link Creation & Atomic First-Claim Device Lock Routes
 * - POST /v1/guest/create (Parent Session)
 * - POST /v1/guest/claim (Public, rate-limited, atomic D1 lock + Parent push alert)
 */
import {
  GUEST_DURATIONS_SEC,
  PIN_4_REGEX,
  ProtocolError,
  requireEgyptPhone,
} from "../../../shared/protocol.js";
import { sha256Hex } from "../../../shared/crypto.js";
import { verifyAndClaimGuestPass } from "../db/queries.js";
import { sendWebPushToUser } from "../crypto/webpush.js";
import {
  authenticateParentSession,
  enforceRateLimit,
  okResponse,
  readStrictJsonBody,
} from "../middleware/security.js";

export async function handleGuestCreate(request, env, db, requestId, nowSec) {
  const session = await authenticateParentSession(request, env, db, nowSec);
  const body = await readStrictJsonBody(request, {
    passId: { type: "string", required: true, minLen: 6, maxLen: 64 },
    targetPhone: { type: "string", required: true, minLen: 8, maxLen: 24 },
    pin: { type: "string", required: false, pattern: PIN_4_REGEX },
    duration: { type: "string", required: true, enum: Object.keys(GUEST_DURATIONS_SEC) },
    sealedKeyBlob: { type: "string", required: true, minLen: 16, maxLen: 8192 },
  });

  const normalizedPhone = requireEgyptPhone(body.targetPhone);
  const targetPhoneHash = await sha256Hex(normalizedPhone);
  const pinHash = body.pin ? await sha256Hex(`${body.pin}:${body.passId}`) : null;
  const expiresAt = nowSec + GUEST_DURATIONS_SEC[body.duration];

  await db
    .prepare(
      `INSERT INTO guest_claims (pass_id, family_id, target_phone_hash, pin_hash, sealed_key_blob, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(body.passId, session.familyId, targetPhoneHash, pinHash, body.sealedKeyBlob, expiresAt)
    .run();

  return okResponse({ passId: body.passId, expiresAt }, requestId, request, env, 201);
}

export async function handleGuestClaim(request, env, db, requestId, nowSec) {
  const body = await readStrictJsonBody(request, {
    passId: { type: "string", required: true, minLen: 6, maxLen: 64 },
    phone: { type: "string", required: true, minLen: 8, maxLen: 24 },
    pin: { type: "string", required: false, pattern: PIN_4_REGEX },
    guestDevicePub: { type: "string", required: true, minLen: 20, maxLen: 256 },
  });

  const normalizedPhone = requireEgyptPhone(body.phone);
  await enforceRateLimit(db, `claim:${body.passId}`, 10, 900, nowSec);

  const targetPhoneHash = await sha256Hex(normalizedPhone);
  const pinHash = body.pin ? await sha256Hex(`${body.pin}:${body.passId}`) : null;

  const res = await verifyAndClaimGuestPass(db, {
    passId: body.passId,
    targetPhoneHash,
    pinHash,
    claimedDevicePub: body.guestDevicePub,
    nowSec,
  });

  if (res.status === "ALREADY_CLAIMED") {
    throw new ProtocolError("ALREADY_CLAIMED_OTHER_DEVICE", "err.already_claimed", 409);
  }
  if (res.status === "REVOKED" || res.status === "EXPIRED" || res.status === "NOT_FOUND") {
    throw new ProtocolError("PASS_REVOKED", "err.revoked", 403);
  }
  if (res.status !== "CLAIMED") {
    throw new ProtocolError("AUTH_FAILED", "err.auth_failed", 401);
  }

  // Notify Primary Parent that guest pass was unlocked on first device
  const primary = await db
    .prepare("SELECT id FROM users WHERE family_id = ? AND role = 'primary_parent'")
    .bind(res.familyId)
    .first();
  if (primary && env?.VAPID_PRIV && !String(env.VAPID_PRIV).startsWith("REPLACE_")) {
    await sendWebPushToUser(
      env,
      db,
      primary.id,
      { type: "guest_unlocked", passId: body.passId, unlockedAt: nowSec },
      nowSec
    ).catch(() => {});
  }

  return okResponse(
    { familyId: res.familyId, sealedKeyBlob: res.sealedKeyBlob },
    requestId,
    request,
    env
  );
}
