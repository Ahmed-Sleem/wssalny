/**
 * EasyKash Subscription Billing Routes (`EGP 199/mo`)
 * - POST /v1/billing/checkout (Parent Session + Idempotency-Key; server-hardcoded 19900 piastres)
 * - POST /v1/billing/easykash-callback (HMAC-SHA512 verified; atomic pending|expired -> paid)
 */
import { CURRENCY, PRICE_PIAS, ProtocolError } from "../../../shared/protocol.js";
import { randomId, sha256Hex, utf8ToBytes } from "../../../shared/crypto.js";
import { settleBillingOrderAtomically } from "../db/queries.js";
import {
  authenticateParentSession,
  okResponse,
  readStrictJsonBody,
  requireEnvSecrets,
} from "../middleware/security.js";

function timingSafeHexEqual(aHex, bHex) {
  if (typeof aHex !== "string" || typeof bHex !== "string") return false;
  const a = aHex.toLowerCase();
  const b = bHex.toLowerCase();
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Compute EasyKash DirectPay V1 callback HMAC-SHA512 hex digest.
 * Signed fields list/order is verified at P0.2 onboarding; default canonical concatenation:
 * `[ProductCode, Amount, PaymentMethod, status, easykashRef, customerReference]`.
 */
export async function computeEasyKashCallbackHmac(payload, hmacSecret) {
  const fields = [
    payload.ProductCode ?? "",
    String(payload.Amount ?? ""),
    payload.PaymentMethod ?? "",
    payload.status ?? "",
    payload.easykashRef ?? "",
    payload.customerReference ?? "",
  ].join("");

  const key = await crypto.subtle.importKey(
    "raw",
    utf8ToBytes(hmacSecret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"]
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8ToBytes(fields)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function handleBillingCheckout(request, env, db, requestId, nowSec) {
  requireEnvSecrets(env, ["EASYKASH_API_KEY", "EASYKASH_API_BASE", "EASYKASH_PRODUCT_CODE"]);
  const session = await authenticateParentSession(request, env, db, nowSec);
  // Reject any client-supplied amount, currency, or status
  await readStrictJsonBody(request, {});

  const idemKey = request.headers.get("Idempotency-Key");
  if (!idemKey || idemKey.length < 8 || idemKey.length > 128) {
    throw new ProtocolError("IDEMPOTENCY_KEY_REQUIRED", "err.missing_field", 400);
  }

  const existing = await db
    .prepare(
      `SELECT id, customer_ref AS customerRef, status
       FROM billing_orders
       WHERE family_id = ? AND idempotency_key = ?`
    )
    .bind(session.familyId, idemKey)
    .first();

  const customerRef = existing?.customerRef || randomId("cust_");
  if (!existing) {
    await db
      .prepare(
        `INSERT INTO billing_orders (id, family_id, customer_ref, idempotency_key, amount_piastres, currency, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
      )
      .bind(randomId("ord_"), session.familyId, customerRef, idemKey, PRICE_PIAS, CURRENCY, nowSec)
      .run();
  }

  const origin = new URL(request.url).origin;
  const fetchImpl = env?.__easykashFetch || fetch;
  const ekRes = await fetchImpl(`${env.EASYKASH_API_BASE.replace(/\/$/, "")}/api/directpayv1/pay`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: env.EASYKASH_API_KEY,
    },
    body: JSON.stringify({
      amount: PRICE_PIAS / 100,
      currency: CURRENCY,
      name: "Wssalny Family Monthly",
      mobile: session.phoneE164,
      cashExpiry: 24,
      redirectUrl: `${origin}/app/?payment_return=1&customerReference=${encodeURIComponent(customerRef)}`,
      customerReference: customerRef,
      ProductCode: env.EASYKASH_PRODUCT_CODE,
    }),
  });

  if (!ekRes.ok) {
    throw new ProtocolError("GATEWAY_UNAVAILABLE", "err.auth_failed", 502);
  }
  const ekData = await ekRes.json();
  if (!ekData?.redirectUrl) {
    throw new ProtocolError("GATEWAY_INVALID_RESPONSE", "err.auth_failed", 502);
  }

  return okResponse(
    {
      customerReference: customerRef,
      amountPiastres: PRICE_PIAS,
      currency: CURRENCY,
      redirectUrl: ekData.redirectUrl,
    },
    requestId,
    request,
    env
  );
}

export async function handleEasyKashCallback(request, env, db, requestId, nowSec) {
  requireEnvSecrets(env, ["EASYKASH_HMAC_SECRET"]);
  const rawBody = await request.text();
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw new ProtocolError("INVALID_BODY", "err.invalid_body", 400);
  }

  if (!payload || typeof payload.signatureHash !== "string" || !payload.customerReference) {
    throw new ProtocolError("INVALID_CALLBACK", "err.invalid_signature", 403);
  }

  const expectedHex = await computeEasyKashCallbackHmac(payload, env.EASYKASH_HMAC_SECRET);
  if (!timingSafeHexEqual(payload.signatureHash, expectedHex)) {
    throw new ProtocolError("INVALID_SIGNATURE", "err.invalid_signature", 403);
  }

  const amountPiastres = Math.round(Number(payload.Amount) * 100);
  const currency = payload.currency || CURRENCY;
  if (!Number.isFinite(amountPiastres) || amountPiastres !== PRICE_PIAS || currency !== CURRENCY) {
    throw new ProtocolError("AMOUNT_OR_CURRENCY_MISMATCH", "err.invalid_format", 400);
  }

  const rawHash = await sha256Hex(rawBody);
  if (payload.status === "PAID") {
    if (!payload.easykashRef) {
      throw new ProtocolError("MISSING_PROVIDER_REF", "err.missing_field", 400);
    }
    const res = await settleBillingOrderAtomically(db, {
      customerRef: payload.customerReference,
      providerRef: String(payload.easykashRef),
      amountPiastres,
      currency,
      paymentMethod: payload.PaymentMethod || "EasyKash",
      rawCallbackHash: rawHash,
      nowSec,
    });
    if (res.status === "ORDER_NOT_FOUND") {
      throw new ProtocolError("ORDER_NOT_FOUND", "err.invalid_body", 404);
    }
    if (res.status === "ORDER_FAILED_TERMINAL") {
      throw new ProtocolError("ORDER_FAILED", "err.invalid_body", 409);
    }
    return okResponse(res, requestId, request, env);
  }

  if (payload.status === "FAILED" || payload.status === "CANCELED") {
    await db
      .prepare(
        `UPDATE billing_orders SET status = 'failed', raw_callback_hash = ?
         WHERE customer_ref = ? AND status = 'pending'`
      )
      .bind(rawHash, payload.customerReference)
      .run();
  }

  return okResponse({ received: true, status: payload.status }, requestId, request, env);
}
