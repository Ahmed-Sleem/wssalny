/**
 * Web Push Subscription Route (`POST /v1/push/subscribe`)
 */
import { randomId } from "../../../shared/crypto.js";
import { authenticateParentSession, okResponse, readStrictJsonBody } from "../middleware/security.js";

export async function handlePushSubscribe(request, env, db, requestId, nowSec) {
  const session = await authenticateParentSession(request, env, db, nowSec);
  const body = await readStrictJsonBody(request, {
    endpoint: { type: "string", required: true, minLen: 12, maxLen: 2048 },
    p256dh: { type: "string", required: true, minLen: 20, maxLen: 256 },
    auth: { type: "string", required: true, minLen: 10, maxLen: 128 },
  });

  const subId = randomId("sub_");
  await db
    .prepare(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET
         user_id = excluded.user_id,
         p256dh = excluded.p256dh,
         auth = excluded.auth`
    )
    .bind(subId, session.userId, body.endpoint, body.p256dh, body.auth, nowSec)
    .run();

  return okResponse({ subscribed: true }, requestId, request, env, 201);
}
