/**
 * Shared Pure-WebCrypto Encoding & Signing Primitives
 * Runs identically in browser PWA, Service Worker, Cloudflare Workers, and Node 22 tests.
 * Zero Buffer or Node-only APIs used.
 */

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

export function utf8ToBytes(str) {
  return TEXT_ENCODER.encode(str);
}

export function bytesToUtf8(bytes) {
  return TEXT_DECODER.decode(bytes);
}

export function toBase64Url(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function fromBase64Url(str) {
  if (typeof str !== "string" || !/^[A-Za-z0-9\-_]+$/.test(str)) {
    throw new Error("Invalid base64url string");
  }
  const padLen = (4 - (str.length % 4)) % 4;
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLen);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

/**
 * Deterministic key-sorted JSON serialization for canonical signature verification.
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalJson).join(",") + "]";
  }
  const keys = Object.keys(value).sort();
  const pairs = [];
  for (const k of keys) {
    if (value[k] === undefined) continue;
    pairs.push(JSON.stringify(k) + ":" + canonicalJson(value[k]));
  }
  return "{" + pairs.join(",") + "}";
}

export function randomId(prefix = "") {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return prefix + toBase64Url(bytes);
}

export async function sha256Bytes(input) {
  const bytes = typeof input === "string" ? utf8ToBytes(input) : input;
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

export async function sha256Hex(input) {
  const hash = await sha256Bytes(input);
  return [...hash].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256B64u(input) {
  return toBase64Url(await sha256Bytes(input));
}

/**
 * Generate signing keypair: Ed25519 primary with automatic ECDSA P-256 fallback.
 */
export async function generateSigningKeyPair({ extractable = false, preferAlg = "Ed25519" } = {}) {
  if (preferAlg === "Ed25519") {
    try {
      const kp = await crypto.subtle.generateKey({ name: "Ed25519" }, extractable, ["sign", "verify"]);
      return { alg: "Ed25519", publicKey: kp.publicKey, privateKey: kp.privateKey };
    } catch {
      // Fallback for older browsers without WebCrypto Ed25519
    }
  }
  const kp = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    extractable,
    ["sign", "verify"]
  );
  return { alg: "P-256", publicKey: kp.publicKey, privateKey: kp.privateKey };
}

export async function exportPublicKeyB64u(publicKey) {
  const spki = await crypto.subtle.exportKey("spki", publicKey);
  return toBase64Url(spki);
}

export async function importVerifyKeyB64u(spkiB64u, alg = "Ed25519") {
  const spki = fromBase64Url(spkiB64u);
  if (alg === "Ed25519") {
    return crypto.subtle.importKey("spki", spki, { name: "Ed25519" }, true, ["verify"]);
  }
  if (alg === "P-256") {
    return crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
  }
  throw new Error(`Unsupported signing algorithm: ${alg}`);
}

export async function importSignKeyB64u(pkcs8B64u, alg = "Ed25519", extractable = false) {
  const pkcs8 = fromBase64Url(pkcs8B64u);
  if (alg === "Ed25519") {
    return crypto.subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, extractable, ["sign"]);
  }
  if (alg === "P-256") {
    return crypto.subtle.importKey("pkcs8", pkcs8, { name: "ECDSA", namedCurve: "P-256" }, extractable, ["sign"]);
  }
  throw new Error(`Unsupported signing algorithm: ${alg}`);
}

export async function signBytes(privateKey, bytes, alg = "Ed25519") {
  const data = typeof bytes === "string" ? utf8ToBytes(bytes) : bytes;
  const spec = alg === "P-256" ? { name: "ECDSA", hash: "SHA-256" } : "Ed25519";
  return new Uint8Array(await crypto.subtle.sign(spec, privateKey, data));
}

export async function verifyBytes(publicKey, sigBytes, dataBytes, alg = "Ed25519") {
  const data = typeof dataBytes === "string" ? utf8ToBytes(dataBytes) : dataBytes;
  const spec = alg === "P-256" ? { name: "ECDSA", hash: "SHA-256" } : "Ed25519";
  return crypto.subtle.verify(spec, publicKey, sigBytes, data);
}
