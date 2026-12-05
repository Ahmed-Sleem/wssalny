/**
 * Wssalny Cloudflare Worker API Entrypoint
 * Centralizes origin enforcement, request IDs, routing, and fail-closed error handling.
 */
import { ProtocolError } from "../../shared/protocol.js";
import {
  errorResponse,
  handleCorsPreflight,
  isOriginAllowed,
  okResponse,
  requestIdFor,
} from "./middleware/security.js";
import {
  handleRegisterOptions,
  handleRegisterVerify,
  handleLoginOptions,
  handleLoginVerify,
  handleJoinFamilyOptions,
  handleJoinFamilyVerify,
} from "./routes/auth.js";
import {
  handleInviteCoParent,
  handleDevicePair,
  handleDeviceClaim,
  handleRecoverySetup,
  handleRecoverFamily,
  handleDeleteFamily,
} from "./routes/family.js";
import { handleGuestCreate, handleGuestClaim } from "./routes/guest.js";
import {
  handlePassRevoke,
  handlePickupEvent,
  handleSyncGet,
  handleGatePinCreate,
  handleGatePinVerify,
} from "./routes/sync.js";
import { handlePushSubscribe } from "./routes/push.js";
import { handleGetLicense } from "./routes/license.js";
import { handleBillingCheckout, handleEasyKashCallback } from "./routes/billing.js";
import { handlePartnerCallLead } from "./routes/leads.js";

export async function handleRequest(request, env, ctx = {}, nowSec = Math.floor(Date.now() / 1000)) {
  const requestId = requestIdFor();
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  try {
    if (method === "OPTIONS") {
      return handleCorsPreflight(request, env, requestId);
    }

    // Server-to-server billing webhook has no browser Origin header; enforce CORS on browser APIs
    if (path !== "/v1/billing/easykash-callback") {
      const origin = request.headers.get("Origin");
      if (origin && !isOriginAllowed(origin, env)) {
        throw new ProtocolError("ORIGIN_FORBIDDEN", "err.auth_failed", 403);
      }
    }

    const db = env?.DB;
    if (!db && path !== "/v1/health") {
      throw new ProtocolError("CONFIG_MISSING", "err.auth_failed", 503);
    }

    if (method === "GET" && path === "/v1/health") {
      return okResponse({ status: "ok", service: "wssalny-api" }, requestId, request, env);
    }

    // P4: Auth & Family routes
    if (method === "POST" && path === "/v1/auth/register-options") {
      return await handleRegisterOptions(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/auth/register-verify") {
      return await handleRegisterVerify(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/auth/login-options") {
      return await handleLoginOptions(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/auth/login-verify") {
      return await handleLoginVerify(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/auth/join-family-options") {
      return await handleJoinFamilyOptions(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/auth/join-family-verify") {
      return await handleJoinFamilyVerify(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/family/invite-coparent") {
      return await handleInviteCoParent(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/family/device-pair") {
      return await handleDevicePair(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/family/device-claim") {
      return await handleDeviceClaim(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/family/recovery-setup") {
      return await handleRecoverySetup(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/family/recover") {
      return await handleRecoverFamily(request, env, db, requestId, nowSec);
    }
    if (method === "DELETE" && path === "/v1/family") {
      return await handleDeleteFamily(request, env, db, requestId, nowSec);
    }

    // P6: Guest links, Encrypted Sync, Revocation, Gate PIN, Web Push
    if (method === "POST" && path === "/v1/guest/create") {
      return await handleGuestCreate(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/guest/claim") {
      return await handleGuestClaim(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/passes/revoke") {
      return await handlePassRevoke(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/events/pickup") {
      return await handlePickupEvent(request, env, db, requestId, nowSec);
    }
    if (method === "GET" && path === "/v1/sync") {
      return await handleSyncGet(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/passes/gate-pin") {
      return await handleGatePinCreate(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/passes/gate-pin-verify") {
      return await handleGatePinVerify(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/push/subscribe") {
      return await handlePushSubscribe(request, env, db, requestId, nowSec);
    }

    // P7: Authoritative License & EasyKash Billing
    if (method === "GET" && path === "/v1/license") {
      return await handleGetLicense(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/billing/checkout") {
      return await handleBillingCheckout(request, env, db, requestId, nowSec);
    }
    if (method === "POST" && path === "/v1/billing/easykash-callback") {
      return await handleEasyKashCallback(request, env, db, requestId, nowSec);
    }

    // P8: Partner School Lead Form
    if (method === "POST" && path === "/v1/leads/partner-call") {
      return await handlePartnerCallLead(request, env, db, requestId, nowSec);
    }

    throw new ProtocolError("NOT_FOUND", "err.invalid_body", 404);
  } catch (err) {
    return errorResponse(err, requestId, request, env);
  }
}

export default {
  async fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  },
};
