/**
 * Browser WebAuthn Passkey Client Ceremony Helpers
 * Wraps navigator.credentials.create() and navigator.credentials.get() cleanly.
 */
import { toBase64Url, fromBase64Url } from "../../../shared/crypto.js";

function toPublicKeyCreationOptions(opts) {
  return {
    ...opts,
    challenge: fromBase64Url(opts.challenge),
    user: {
      ...opts.user,
      id: fromBase64Url(opts.user.id),
    },
    excludeCredentials: (opts.excludeCredentials || []).map((c) => ({
      ...c,
      id: fromBase64Url(c.id),
    })),
  };
}

function toPublicKeyRequestOptions(opts) {
  return {
    ...opts,
    challenge: fromBase64Url(opts.challenge),
    allowCredentials: (opts.allowCredentials || []).map((c) => ({
      ...c,
      id: fromBase64Url(c.id),
    })),
  };
}

export function serializeRegistrationCredential(cred) {
  return {
    id: cred.id,
    rawId: toBase64Url(cred.rawId),
    type: cred.type,
    authenticatorAttachment: cred.authenticatorAttachment,
    clientExtensionResults: cred.getClientExtensionResults?.() || {},
    response: {
      clientDataJSON: toBase64Url(cred.response.clientDataJSON),
      attestationObject: toBase64Url(cred.response.attestationObject),
      transports: cred.response.getTransports?.() || [],
    },
  };
}

export function serializeAuthenticationCredential(cred) {
  return {
    id: cred.id,
    rawId: toBase64Url(cred.rawId),
    type: cred.type,
    authenticatorAttachment: cred.authenticatorAttachment,
    clientExtensionResults: cred.getClientExtensionResults?.() || {},
    response: {
      clientDataJSON: toBase64Url(cred.response.clientDataJSON),
      authenticatorData: toBase64Url(cred.response.authenticatorData),
      signature: toBase64Url(cred.response.signature),
      userHandle: cred.response.userHandle ? toBase64Url(cred.response.userHandle) : null,
    },
  };
}

export async function apiJson(url, method = "GET", body = undefined, extraHeaders = {}) {
  const res = await fetch(url, {
    method,
    credentials: "include",
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...extraHeaders,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    const err = new Error(data?.error?.code || `HTTP_${res.status}`);
    err.code = data?.error?.code || `HTTP_${res.status}`;
    err.messageKey = data?.error?.messageKey || "err.auth_failed";
    err.status = res.status;
    throw err;
  }
  return data.data;
}

export async function registerPasskeyAccount({ phone, rootPubKey, rootAlg }) {
  const { challengeId, options } = await apiJson("/v1/auth/register-options", "POST", { phone });
  const cred = await navigator.credentials.create({
    publicKey: toPublicKeyCreationOptions(options),
  });
  return apiJson("/v1/auth/register-verify", "POST", {
    challengeId,
    rootPubKey,
    rootAlg,
    attestation: serializeRegistrationCredential(cred),
  });
}

export async function loginPasskeyAccount({ phone }) {
  const { challengeId, options } = await apiJson("/v1/auth/login-options", "POST", { phone });
  const cred = await navigator.credentials.get({
    publicKey: toPublicKeyRequestOptions(options),
  });
  return apiJson("/v1/auth/login-verify", "POST", {
    challengeId,
    assertion: serializeAuthenticationCredential(cred),
  });
}

export async function joinCoParentWithPasskey({ inviteCode, phone }) {
  const { challengeId, options } = await apiJson("/v1/auth/join-family-options", "POST", {
    inviteCode,
    phone,
  });
  const cred = await navigator.credentials.create({
    publicKey: toPublicKeyCreationOptions(options),
  });
  return apiJson("/v1/auth/join-family-verify", "POST", {
    challengeId,
    attestation: serializeRegistrationCredential(cred),
  });
}
