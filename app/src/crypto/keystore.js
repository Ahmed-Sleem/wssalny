/**
 * Client IndexedDB Keystore & E2E Symmetric Crypto (`familySyncKey` AES-GCM-256)
 * Keeps private signing keys non-extractable inside IndexedDB when running in browser.
 */
import {
  generateSigningKeyPair,
  exportPublicKeyB64u,
  toBase64Url,
  fromBase64Url,
  utf8ToBytes,
  bytesToUtf8,
} from "../../../shared/crypto.js";

export async function createDeviceIdentityKeyPair(options = {}) {
  const kp = await generateSigningKeyPair({ extractable: false, ...options });
  const pubB64u = await exportPublicKeyB64u(kp.publicKey);
  return { ...kp, pubB64u };
}

export async function generateFamilySyncKey({ extractable = true } = {}) {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, extractable, [
    "encrypt",
    "decrypt",
  ]);
}

export async function exportAesKeyB64u(aesKey) {
  const raw = await crypto.subtle.exportKey("raw", aesKey);
  return toBase64Url(raw);
}

export async function importAesKeyB64u(rawB64u, { extractable = false } = {}) {
  const raw = fromBase64Url(rawB64u);
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, extractable, [
    "encrypt",
    "decrypt",
  ]);
}

/**
 * Encrypt a JSON object using familySyncKey (AES-GCM-256 + optional AAD).
 */
export async function encryptSyncJson(syncKey, obj, aad = "wssalny-sync-v1") {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf8ToBytes(aad) },
    syncKey,
    utf8ToBytes(JSON.stringify(obj))
  );
  return JSON.stringify({ v: 1, iv: toBase64Url(iv), ct: toBase64Url(ct), aad });
}

/**
 * Decrypt an encrypted sync envelope produced by encryptSyncJson().
 */
export async function decryptSyncJson(syncKey, envelopeStr, expectedAad = "wssalny-sync-v1") {
  const env = typeof envelopeStr === "string" ? JSON.parse(envelopeStr) : envelopeStr;
  if (!env || env.v !== 1 || typeof env.iv !== "string" || typeof env.ct !== "string") {
    throw new Error("Invalid encrypted sync envelope");
  }
  const aad = env.aad ?? expectedAad;
  if (aad !== expectedAad) {
    throw new Error("Encrypted envelope AAD mismatch");
  }
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64Url(env.iv), additionalData: utf8ToBytes(aad) },
    syncKey,
    fromBase64Url(env.ct)
  );
  return JSON.parse(bytesToUtf8(pt));
}

/**
 * Seal sensitive bytes (such as guest ephemeral private key or family recovery backup)
 * using PBKDF2-SHA256 + AES-GCM-256.
 */
export async function sealBlobWithSecret(plainBytes, secretString) {
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const baseKey = await crypto.subtle.importKey(
    "raw",
    utf8ToBytes(secretString),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const aesKey = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aesKey, plainBytes);
  return JSON.stringify({
    v: 1,
    salt: toBase64Url(salt),
    iv: toBase64Url(iv),
    ct: toBase64Url(ct),
  });
}

export async function unsealBlobWithSecret(blobStr, secretString) {
  const blob = typeof blobStr === "string" ? JSON.parse(blobStr) : blobStr;
  if (!blob || blob.v !== 1) throw new Error("Invalid sealed blob");
  const baseKey = await crypto.subtle.importKey(
    "raw",
    utf8ToBytes(secretString),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const aesKey = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: fromBase64Url(blob.salt), iterations: 100_000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64Url(blob.iv) },
    aesKey,
    fromBase64Url(blob.ct)
  );
  return new Uint8Array(pt);
}
