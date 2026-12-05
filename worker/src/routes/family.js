/**
 * Family Admin Endpoints:
 * - POST /v1/family/invite-coparent
 * - POST /v1/family/device-pair
 * - POST /v1/family/recovery-setup
 * - POST /v1/family/recover
 * - DELETE /v1/family (cascade offboarding)
 */
import { ProtocolError, requireEgyptPhone } from "../../../shared/protocol.js";
import { randomId, sha256Hex } from "../../../shared/crypto.js";
import { deleteFamilyCascade } from "../db/queries.js";
import {
  authenticateParentSession,
  clearSessionCookie,
  enforceRateLimit,
  issueSessionCookie,
  okResponse,
  readStrictJsonBody,
} from "../middleware/security.js";

export async function handleInviteCoParent(request, env, db, requestId, nowSec) {
  const session = await authenticateParentSession(request, env, db, nowSec);
  await readStrictJsonBody(request, {}); // reject unexpected fields
  const inviteCode = randomId("inv_");
  const inviteHash = await sha256Hex(inviteCode);
  const inviteId = randomId("cpi_");
  const expiresAt = nowSec + 86400; // 24 hours

  await db
    .prepare(
      `INSERT INTO coparent_invites (id, family_id, invite_hash, expires_at)
       VALUES (?, ?, ?, ?)`
    )
    .bind(inviteId, session.familyId, inviteHash, expiresAt)
    .run();

  return okResponse({ inviteCode, expiresAt }, requestId, request, env, 201);
}

export async function handleDevicePair(request, env, db, requestId, nowSec) {
  const session = await authenticateParentSession(request, env, db, nowSec);
  const body = await readStrictJsonBody(request, {
    role: { type: "string", required: true, enum: ["parent", "student", "adult"] },
    devicePubKey: { type: "string", required: true, minLen: 20, maxLen: 256 },
    deviceAlg: { type: "string", required: false, enum: ["Ed25519", "P-256"] },
    wrappedSyncKey: { type: "string", required: false, minLen: 10, maxLen: 2048 },
  });

  const deviceId = randomId("dev_");
  await db
    .prepare(
      `INSERT INTO device_grants (device_id, family_id, role, device_pub_key, device_alg, wrapped_sync_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      deviceId,
      session.familyId,
      body.role,
      body.devicePubKey,
      body.deviceAlg || "Ed25519",
      body.wrappedSyncKey ?? null,
      nowSec
    )
    .run();

  return okResponse(
    {
      deviceId,
      familyId: session.familyId,
      role: body.role,
      rootPubKey: session.rootPubKey,
      rootAlg: session.rootAlg,
    },
    requestId,
    request,
    env,
    201
  );
}

export async function handleRecoverySetup(request, env, db, requestId, nowSec) {
  const session = await authenticateParentSession(request, env, db, nowSec);
  const body = await readStrictJsonBody(request, {
    recoveryPhrase: { type: "string", required: true, minLen: 30, maxLen: 256 },
  });
  const recoveryHash = await sha256Hex(`${body.recoveryPhrase.trim()}:${session.familyId}`);
  await db
    .prepare("UPDATE families SET recovery_hash = ? WHERE id = ?")
    .bind(recoveryHash, session.familyId)
    .run();

  return okResponse({ configured: true }, requestId, request, env);
}

export async function handleRecoverFamily(request, env, db, requestId, nowSec) {
  const body = await readStrictJsonBody(request, {
    phone: { type: "string", required: true, minLen: 8, maxLen: 24 },
    recoveryPhrase: { type: "string", required: true, minLen: 30, maxLen: 256 },
  });
  const phoneE164 = requireEgyptPhone(body.phone);
  await enforceRateLimit(db, `recover:${await sha256Hex(phoneE164)}`, 5, 900, nowSec);

  const row = await db
    .prepare(
      `SELECT u.id AS userId, u.family_id AS familyId, u.role AS role, f.recovery_hash AS recoveryHash
       FROM users u
       JOIN families f ON f.id = u.family_id
       WHERE u.phone_e164 = ?`
    )
    .bind(phoneE164)
    .first();

  if (!row || !row.recoveryHash) {
    throw new ProtocolError("AUTH_FAILED", "err.auth_failed", 401);
  }
  const candidateHash = await sha256Hex(`${body.recoveryPhrase.trim()}:${row.familyId}`);
  if (candidateHash !== row.recoveryHash) {
    throw new ProtocolError("AUTH_FAILED", "err.auth_failed", 401);
  }

  const cookie = await issueSessionCookie(
    { userId: row.userId, familyId: row.familyId, role: row.role },
    env,
    nowSec
  );
  return okResponse(
    { userId: row.userId, familyId: row.familyId, role: row.role, recovered: true },
    requestId,
    request,
    env,
    200,
    { "Set-Cookie": cookie }
  );
}

export async function handleDeleteFamily(request, env, db, requestId, nowSec) {
  const session = await authenticateParentSession(request, env, db, nowSec);
  await deleteFamilyCascade(db, session.familyId);
  return okResponse(
    { deleted: true, familyId: session.familyId },
    requestId,
    request,
    env,
    200,
    { "Set-Cookie": clearSessionCookie() }
  );
}
