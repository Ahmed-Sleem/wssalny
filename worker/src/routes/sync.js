/**
 * Encrypted Family Sync, Instant Revocation, Pickup Receipt Push & Online 6-Digit Gate PIN
 * Zero plaintext child/driver names are stored in D1 `sync_events`.
 */
import {
  GATE_PIN_6_REGEX,
  GATE_PIN_TTL_SECONDS,
  ProtocolError,
} from "../../../shared/protocol.js";
import { randomId, sha256Hex } from "../../../shared/crypto.js";
import { sendWebPushToUser } from "../crypto/webpush.js";
import {
  authenticatePairedDevice,
  authenticateParentSession,
  okResponse,
  readStrictJsonBody,
} from "../middleware/security.js";

async function resolveFamilyActor(request, env, db, rawBody, nowSec) {
  if (request.headers.get("X-Wssalny-Device")) {
    return authenticatePairedDevice(request, db, rawBody, nowSec);
  }
  return authenticateParentSession(request, env, db, nowSec);
}

export async function handlePassRevoke(request, env, db, requestId, nowSec) {
  const session = await authenticateParentSession(request, env, db, nowSec);
  const body = await readStrictJsonBody(request, {
    passId: { type: "string", required: true, minLen: 6, maxLen: 64 },
  });

  await db.batch([
    db
      .prepare(
        `INSERT INTO revocations (pass_id, family_id, revoked_at) VALUES (?, ?, ?)
         ON CONFLICT(pass_id) DO NOTHING`
      )
      .bind(body.passId, session.familyId, nowSec),
    db
      .prepare("UPDATE guest_claims SET revoked_at = ? WHERE pass_id = ? AND family_id = ?")
      .bind(nowSec, body.passId, session.familyId),
  ]);

  return okResponse({ revoked: true, passId: body.passId }, requestId, request, env);
}

export async function handlePickupEvent(request, env, db, requestId, nowSec) {
  const rawBody = await request.clone().text();
  const actor = await resolveFamilyActor(request, env, db, rawBody, nowSec);
  const body = await readStrictJsonBody(
    new Request(request.url, { method: "POST", headers: request.headers, body: rawBody }),
    {
      evtId: { type: "string", required: true, minLen: 6, maxLen: 64 },
      ciphertextB64: { type: "string", required: true, minLen: 16, maxLen: 16384 },
    }
  );

  const insertRes = await db
    .prepare(
      `INSERT INTO sync_events (id, family_id, kind, ciphertext_b64, created_at)
       VALUES (?, ?, 'pickup_receipt', ?, ?)
       ON CONFLICT(id) DO NOTHING`
    )
    .bind(body.evtId, actor.familyId, body.ciphertextB64, nowSec)
    .run();

  const inserted = (insertRes.meta?.changes ?? 0) === 1;
  if (inserted) {
    const primary = await db
      .prepare("SELECT id FROM users WHERE family_id = ? AND role = 'primary_parent'")
      .bind(actor.familyId)
      .first();
    if (primary && env?.VAPID_PRIV && !String(env.VAPID_PRIV).startsWith("REPLACE_")) {
      await sendWebPushToUser(
        env,
        db,
        primary.id,
        {
          type: "pickup_receipt",
          evtId: body.evtId,
          ciphertext_b64: body.ciphertextB64,
          createdAt: nowSec,
        },
        nowSec
      ).catch(() => {});
    }
  }

  return okResponse({ recorded: true, deduplicated: !inserted }, requestId, request, env, 201);
}

export async function handleSyncGet(request, env, db, requestId, nowSec) {
  const actor = await resolveFamilyActor(request, env, db, "", nowSec);
  const url = new URL(request.url);
  const cursorTs = Number(url.searchParams.get("since") || "0");
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || "50")));

  const [revs, evts] = await Promise.all([
    db
      .prepare("SELECT pass_id AS passId, revoked_at AS revokedAt FROM revocations WHERE family_id = ?")
      .bind(actor.familyId)
      .all(),
    db
      .prepare(
        `SELECT id, kind, ciphertext_b64 AS ciphertextB64, created_at AS createdAt
         FROM sync_events
         WHERE family_id = ? AND created_at >= ?
         ORDER BY created_at ASC, id ASC
         LIMIT ?`
      )
      .bind(actor.familyId, Number.isFinite(cursorTs) ? cursorTs : 0, limit)
      .all(),
  ]);

  return okResponse(
    {
      serverTimeSec: nowSec,
      revocations: revs.results || [],
      events: evts.results || [],
    },
    requestId,
    request,
    env
  );
}

export async function handleGatePinCreate(request, env, db, requestId, nowSec) {
  const session = await authenticateParentSession(request, env, db, nowSec);
  const body = await readStrictJsonBody(request, {
    passId: { type: "string", required: true, minLen: 6, maxLen: 64 },
    adultName: { type: "string", required: true, minLen: 1, maxLen: 80 },
    studentName: { type: "string", required: true, minLen: 1, maxLen: 80 },
  });

  const num = new Uint32Array(1);
  crypto.getRandomValues(num);
  const pin = String(num[0] % 1_000_000).padStart(6, "0");
  const pinHash = await sha256Hex(`${pin}:${session.familyId}`);
  const expiresAt = nowSec + GATE_PIN_TTL_SECONDS;

  await db
    .prepare(
      `INSERT INTO gate_pins (id, family_id, pass_id, pin_hash, adult_name, student_name, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      randomId("gpin_"),
      session.familyId,
      body.passId,
      pinHash,
      body.adultName,
      body.studentName,
      expiresAt
    )
    .run();

  return okResponse({ pin, expiresAt }, requestId, request, env, 201);
}

export async function handleGatePinVerify(request, env, db, requestId, nowSec) {
  const rawBody = await request.clone().text();
  const actor = await resolveFamilyActor(request, env, db, rawBody, nowSec);
  const body = await readStrictJsonBody(
    new Request(request.url, { method: "POST", headers: request.headers, body: rawBody }),
    { pin: { type: "string", required: true, pattern: GATE_PIN_6_REGEX } }
  );

  const pinHash = await sha256Hex(`${body.pin}:${actor.familyId}`);
  const row = await db
    .prepare(
      `UPDATE gate_pins
       SET used_at = ?
       WHERE family_id = ? AND pin_hash = ? AND used_at IS NULL AND expires_at > ?
       RETURNING pass_id AS passId, adult_name AS adultName, student_name AS studentName`
    )
    .bind(nowSec, actor.familyId, pinHash, nowSec)
    .first();

  if (!row) {
    throw new ProtocolError("GATE_PIN_INVALID", "err.invalid_signature", 403);
  }

  return okResponse({ approved: true, ...row, approvedAt: nowSec }, requestId, request, env);
}
