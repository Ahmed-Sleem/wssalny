/**
 * Worker Security Envelope (CORS, Headers, Strict JSON, Rate Limit, Turnstile, Session & Device Auth)
 * Implements WSSALNY_SYSTEM_CONTRACT.md §§ 2, 3, 4, 7, 8.
 */
import {
  ProtocolError,
  SESSION_TTL_SECONDS,
  assertAllowedFields,
  errJson,
  okJson,
} from "../../../shared/protocol.js";
import {
  utf8ToBytes,
  bytesToUtf8,
  toBase64Url,
  fromBase64Url,
  randomId,
  importVerifyKeyB64u,
  verifyBytes,
} from "../../../shared/crypto.js";

const SECURITY_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Type": "application/json; charset=utf-8",
};

export function requireEnvSecrets(env, keys) {
  for (const k of keys) {
    if (!env?.[k] || String(env[k]).startsWith("REPLACE_")) {
      throw new ProtocolError("CONFIG_MISSING", "err.auth_failed", 503);
    }
  }
}

export function getAllowedOrigins(env) {
  return String(env?.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isOriginAllowed(origin, env) {
  if (!origin) return true; // same-origin or server-to-server webhook
  const allowed = getAllowedOrigins(env);
  if (allowed.includes(origin)) return true;
  if (env?.ALLOW_PAGES_DEV_PREVIEW === "true" && /^https:\/\/[a-z0-9-]+\.pages\.dev$/i.test(origin)) {
    return true;
  }
  return false;
}

export function applyCorsHeaders(headers, request, env) {
  const origin = request.headers.get("Origin");
  if (origin && isOriginAllowed(origin, env)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Vary", "Origin");
  }
  return headers;
}

export function jsonResponse(body, status, request, env, extraHeaders = {}) {
  const headers = new Headers({ ...SECURITY_HEADERS, ...extraHeaders });
  applyCorsHeaders(headers, request, env);
  return new Response(JSON.stringify(body), { status, headers });
}

export function okResponse(data, requestId, request, env, status = 200, extraHeaders = {}) {
  return jsonResponse(okJson(data, requestId), status, request, env, extraHeaders);
}

export function errorResponse(err, requestId, request, env) {
  if (err instanceof ProtocolError) {
    return jsonResponse(
      errJson(err.code, err.messageKey, requestId, err.details),
      err.status,
      request,
      env
    );
  }
  return jsonResponse(errJson("INTERNAL_ERROR", "err.auth_failed", requestId), 500, request, env);
}

export function handleCorsPreflight(request, env, requestId) {
  const origin = request.headers.get("Origin");
  if (origin && !isOriginAllowed(origin, env)) {
    return jsonResponse(
      errJson("ORIGIN_FORBIDDEN", "err.auth_failed", requestId),
      403,
      request,
      env
    );
  }
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Idempotency-Key, X-Wssalny-Device, X-Wssalny-Ts, X-Wssalny-Sig",
    "Access-Control-Max-Age": "86400",
  });
  applyCorsHeaders(headers, request, env);
  return new Response(null, { status: 204, headers });
}

/**
 * Parse and strictly validate JSON request body against schema allowlist.
 */
export async function readStrictJsonBody(request, schema, maxBytes = 16_384) {
  const raw = await request.text();
  if (utf8ToBytes(raw).byteLength > maxBytes) {
    throw new ProtocolError("PAYLOAD_TOO_LARGE", "err.field_bounds", 413);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ProtocolError("INVALID_BODY", "err.invalid_body", 400);
  }
  return assertAllowedFields(parsed, schema);
}

/**
 * Sliding-window rate limit backed by D1 `rate_limits` table.
 */
export async function enforceRateLimit(db, bucketKey, maxRequests, windowSec, nowSec) {
  const existing = await db
    .prepare("SELECT count, reset_at FROM rate_limits WHERE bucket_key = ?")
    .bind(bucketKey)
    .first();

  if (!existing || existing.reset_at <= nowSec) {
    await db
      .prepare(
        `INSERT INTO rate_limits (bucket_key, count, reset_at) VALUES (?, 1, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET count = 1, reset_at = excluded.reset_at`
      )
      .bind(bucketKey, nowSec + windowSec)
      .run();
    return;
  }

  if (existing.count >= maxRequests) {
    throw new ProtocolError("RATE_LIMITED", "err.auth_failed", 429);
  }
  await db
    .prepare("UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?")
    .bind(bucketKey)
    .run();
}

export async function verifyTurnstileToken(env, token, remoteIp) {
  if (env?.TURNSTILE_BYPASS_LOCAL === "true") return true;
  requireEnvSecrets(env, ["TURNSTILE_SECRET"]);
  if (!token || typeof token !== "string") {
    throw new ProtocolError("TURNSTILE_REQUIRED", "err.auth_failed", 400);
  }
  const form = new URLSearchParams();
  form.set("secret", env.TURNSTILE_SECRET);
  form.set("response", token);
  if (remoteIp && remoteIp !== "unknown") form.set("remoteip", remoteIp);

  const fetchImpl = env?.__turnstileFetch || fetch;
  const res = await fetchImpl("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    throw new ProtocolError("BOT_CHECK_FAILED", "err.auth_failed", 403);
  }
  const data = await res.json().catch(() => ({}));
  if (!data?.success) {
    throw new ProtocolError("BOT_CHECK_FAILED", "err.auth_failed", 403);
  }
  return true;
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    utf8ToBytes(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function issueSessionCookie(sessionPayload, env, nowSec = Math.floor(Date.now() / 1000)) {
  requireEnvSecrets(env, ["SESSION_HMAC_SECRET"]);
  const payload = {
    uid: sessionPayload.userId,
    fid: sessionPayload.familyId,
    role: sessionPayload.role,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const payloadB64 = toBase64Url(utf8ToBytes(JSON.stringify(payload)));
  const key = await importHmacKey(env.SESSION_HMAC_SECRET);
  const sig = await crypto.subtle.sign("HMAC", key, utf8ToBytes(payloadB64));
  const token = `${payloadB64}.${toBase64Url(sig)}`;
  return `ws_sess=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearSessionCookie() {
  return "ws_sess=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0";
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

/**
 * Authenticate Parent Session cookie AND confirm family/user still exists in D1
 * so deleted families immediately receive 401 FAMILY_DELETED.
 */
export async function authenticateParentSession(request, env, db, nowSec = Math.floor(Date.now() / 1000)) {
  requireEnvSecrets(env, ["SESSION_HMAC_SECRET"]);
  const cookies = parseCookies(request.headers.get("Cookie"));
  const raw = cookies.ws_sess;
  if (!raw) throw new ProtocolError("UNAUTHORIZED", "err.auth_failed", 401);

  const parts = raw.split(".");
  if (parts.length !== 2) throw new ProtocolError("UNAUTHORIZED", "err.auth_failed", 401);
  const [payloadB64, sigB64] = parts;

  let valid = false;
  try {
    const key = await importHmacKey(env.SESSION_HMAC_SECRET);
    valid = await crypto.subtle.verify("HMAC", key, fromBase64Url(sigB64), utf8ToBytes(payloadB64));
  } catch {
    valid = false;
  }
  if (!valid) throw new ProtocolError("UNAUTHORIZED", "err.auth_failed", 401);

  let payload;
  try {
    payload = JSON.parse(bytesToUtf8(fromBase64Url(payloadB64)));
  } catch {
    throw new ProtocolError("UNAUTHORIZED", "err.auth_failed", 401);
  }
  if (!payload || typeof payload.exp !== "number" || nowSec > payload.exp) {
    throw new ProtocolError("SESSION_EXPIRED", "err.auth_failed", 401);
  }

  const row = await db
    .prepare(
      `SELECT u.id AS userId, u.family_id AS familyId, u.role AS role, u.phone_e164 AS phoneE164,
              f.root_pub_key AS rootPubKey, f.root_alg AS rootAlg,
              f.trial_ends_at AS trialEndsAt, f.paid_until AS paidUntil
       FROM users u
       JOIN families f ON f.id = u.family_id
       WHERE u.id = ? AND u.family_id = ?`
    )
    .bind(payload.uid, payload.fid)
    .first();

  if (!row) {
    throw new ProtocolError("FAMILY_DELETED", "err.auth_failed", 401);
  }
  return row;
}

/**
 * Authenticate a paired device request (`X-Wssalny-Device`, `X-Wssalny-Ts`, `X-Wssalny-Sig`).
 */
export async function authenticatePairedDevice(
  request,
  db,
  rawBody = "",
  nowSec = Math.floor(Date.now() / 1000)
) {
  const deviceId = request.headers.get("X-Wssalny-Device");
  const tsStr = request.headers.get("X-Wssalny-Ts");
  const sigB64 = request.headers.get("X-Wssalny-Sig");
  if (!deviceId || !tsStr || !sigB64 || !/^\d+$/.test(tsStr)) {
    throw new ProtocolError("UNAUTHORIZED_DEVICE", "err.auth_failed", 401);
  }
  const ts = Number(tsStr);
  if (Math.abs(nowSec - ts) > 120) {
    throw new ProtocolError("DEVICE_CLOCK_SKEW", "err.auth_failed", 401);
  }

  const dev = await db
    .prepare(
      `SELECT d.device_id AS deviceId, d.family_id AS familyId, d.role AS role,
              d.device_pub_key AS devicePubKey, d.device_alg AS deviceAlg,
              d.revoked_at AS revokedAt
       FROM device_grants d
       JOIN families f ON f.id = d.family_id
       WHERE d.device_id = ?`
    )
    .bind(deviceId)
    .first();

  if (!dev || dev.revokedAt !== null) {
    throw new ProtocolError("DEVICE_REVOKED", "err.auth_failed", 401);
  }

  const url = new URL(request.url);
  const msg = `${request.method}:${url.pathname}:${ts}:${rawBody}`;
  let ok = false;
  try {
    const pubKey = await importVerifyKeyB64u(dev.devicePubKey, dev.deviceAlg || "Ed25519");
    ok = await verifyBytes(pubKey, fromBase64Url(sigB64), utf8ToBytes(msg), dev.deviceAlg || "Ed25519");
  } catch {
    ok = false;
  }
  if (!ok) {
    throw new ProtocolError("DEVICE_SIG_INVALID", "err.auth_failed", 401);
  }
  return dev;
}

export function requestIdFor() {
  return randomId("req_");
}
