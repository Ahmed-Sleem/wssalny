/**
 * Pure-WebCrypto RFC 8291 (aes128gcm) + RFC 8292 (VAPID ES256) Web Push Sender
 * Zero Node dependencies — runs natively inside Cloudflare Workers.
 */
import {
  utf8ToBytes,
  toBase64Url,
  fromBase64Url,
} from "../../../shared/crypto.js";
import { requireEnvSecrets } from "../middleware/security.js";

function concatBytes(...arrays) {
  const total = arrays.reduce((sum, a) => sum + a.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.byteLength;
  }
  return out;
}

async function hkdfSha256(ikm, salt, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info },
    key,
    length * 8
  );
  return new Uint8Array(bits);
}

/**
 * Create RFC 8292 VAPID Authorization JWT (`ES256`) signed with P-256 private key.
 */
export async function buildVapidAuthHeader(endpoint, subject, vapidPubB64u, vapidPrivPkcs8B64u, nowSec) {
  const origin = new URL(endpoint).origin;
  const hdr = toBase64Url(utf8ToBytes(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const pay = toBase64Url(
    utf8ToBytes(JSON.stringify({ aud: origin, exp: nowSec + 43200, sub: subject }))
  );
  const signingInput = `${hdr}.${pay}`;
  const privKey = await crypto.subtle.importKey(
    "pkcs8",
    fromBase64Url(vapidPrivPkcs8B64u),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privKey, utf8ToBytes(signingInput))
  );
  return `vapid t=${signingInput}.${toBase64Url(sig)}, k=${vapidPubB64u}`;
}

/**
 * Encrypt Web Push payload per RFC 8291 (`aes128gcm`).
 */
export async function encryptWebPushPayload(plaintextBytes, p256dhB64u, authB64u) {
  const uaPublicBytes = fromBase64Url(p256dhB64u);
  const authSecret = fromBase64Url(authB64u);

  const uaPubKey = await crypto.subtle.importKey(
    "raw",
    uaPublicBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
  const asKp = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const asPublicBytes = new Uint8Array(await crypto.subtle.exportKey("raw", asKp.publicKey));
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: uaPubKey }, asKp.privateKey, 256)
  );

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);

  const keyInfo = concatBytes(utf8ToBytes("WebPush: info\0"), uaPublicBytes, asPublicBytes);
  const ikm = await hkdfSha256(ecdhSecret, authSecret, keyInfo, 32);
  const cek = await hkdfSha256(ikm, salt, utf8ToBytes("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdfSha256(ikm, salt, utf8ToBytes("Content-Encoding: nonce\0"), 12);

  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const paddedPlain = concatBytes(plaintextBytes, new Uint8Array([2])); // delimiter 0x02
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, paddedPlain)
  );

  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, 4096, false);
  const header = concatBytes(salt, rsBytes, new Uint8Array([asPublicBytes.length]), asPublicBytes);
  return concatBytes(header, ciphertext);
}

/**
 * Send Web Push to all subscriptions of a user; automatically prune 404/410 dead endpoints.
 */
export async function sendWebPushToUser(env, db, userId, payloadObj, nowSec = Math.floor(Date.now() / 1000)) {
  if (!env?.VAPID_PRIV || String(env.VAPID_PRIV).startsWith("REPLACE_")) {
    if (env?.__pushFetch) {
      // Allow test dispatch only if explicitly overridden; otherwise require VAPID secrets
    } else {
      requireEnvSecrets(env, ["VAPID_PRIV", "VAPID_PUB", "VAPID_SUBJECT"]);
    }
  }

  const subs = await db
    .prepare("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?")
    .bind(userId)
    .all();

  const fetchImpl = env?.__pushFetch || fetch;
  const bodyPlain = utf8ToBytes(JSON.stringify(payloadObj));
  let sent = 0;
  let pruned = 0;

  for (const sub of subs.results || []) {
    const authHeader = await buildVapidAuthHeader(
      sub.endpoint,
      env.VAPID_SUBJECT || "mailto:support@wssalny.example.com",
      env.VAPID_PUB,
      env.VAPID_PRIV,
      nowSec
    );
    const encrypted = await encryptWebPushPayload(bodyPlain, sub.p256dh, sub.auth);
    const res = await fetchImpl(sub.endpoint, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "aes128gcm",
        TTL: "86400",
        Urgency: "high",
      },
      body: encrypted,
    });

    if (res.status === 404 || res.status === 410) {
      await db.prepare("DELETE FROM push_subscriptions WHERE id = ?").bind(sub.id).run();
      pruned++;
    } else if (res.ok) {
      sent++;
    }
  }
  return { sent, pruned };
}
