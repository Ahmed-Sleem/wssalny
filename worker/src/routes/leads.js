import { ProtocolError } from "../../../shared/protocol.js";
import {
  enforceRateLimit,
  okResponse,
  readStrictJsonBody,
  verifyTurnstileToken,
} from "../middleware/security.js";

export async function handlePartnerCallLead(request, env, db, requestId, nowSec) {
  const body = await readStrictJsonBody(request, {
    name: { required: true, type: "string", minLen: 1, maxLen: 120 },
    school: { required: true, type: "string", minLen: 1, maxLen: 160 },
    place: { required: true, type: "string", minLen: 1, maxLen: 160 },
    phone: { required: true, type: "string", minLen: 7, maxLen: 32 },
    turnstileToken: { required: false, type: "string", minLen: 1, maxLen: 4096 },
  });

  const name = body.name.trim();
  const school = body.school.trim();
  const place = body.place.trim();
  const rawPhone = body.phone.trim();

  if (!name || !school || !place) {
    throw new ProtocolError("INVALID_LEAD_FIELDS", "err.invalid_body", 400);
  }
  const phoneDigits = rawPhone.replace(/\D/g, "");
  if (phoneDigits.length < 7) {
    throw new ProtocolError("INVALID_PHONE", "err.invalid_phone", 400);
  }

  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (env?.TURNSTILE_SECRET && !String(env.TURNSTILE_SECRET).startsWith("REPLACE_")) {
    await verifyTurnstileToken(env, body.turnstileToken, ip);
  }
  await enforceRateLimit(db, `lead:${ip}`, 5, 3600, nowSec);

  const leadId = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO partner_leads (id, contact_name, school_name, school_place, phone, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(leadId, name, school, place, rawPhone, nowSec)
    .run();

  return okResponse(
    {
      leadId,
      submittedAt: nowSec,
    },
    requestId,
    request,
    env,
    201
  );
}
