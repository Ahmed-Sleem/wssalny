// Wssalny Service Worker
// - Offline SHA-256 verified app shell precache
// - E2E Web Push decryption using local IndexedDB `familySyncKey` (AES-GCM-256)
const ASSET_MANIFEST = /*__WSSALNY_ASSET_MANIFEST__*/ {};
const CACHE_NAME = /*__WSSALNY_CACHE_NAME__*/ "wssalny-app-dev";

function fromB64u(str) {
  const pad = (4 - (str.length % 4)) % 4;
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(pad);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function readSyncKeyFromIdb() {
  return new Promise((resolve) => {
    if (!self.indexedDB) return resolve(null);
    const req = self.indexedDB.open("wssalny_offline_v1", 1);
    req.onerror = () => resolve(null);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("keystore")) return resolve(null);
      const tx = db.transaction("keystore", "readonly");
      const getReq = tx.objectStore("keystore").get("syncKey");
      getReq.onsuccess = () => resolve(getReq.result || null);
      getReq.onerror = () => resolve(null);
    };
  });
}

async function decryptPushPayload(payload, syncKey) {
  if (!payload) return { title: "Wssalny", body: "Pickup update received." };
  if (payload.type === "guest_unlocked") {
    return { title: "Wssalny", body: "Temporary guest pickup pass was unlocked." };
  }
  if (payload.type === "pickup_receipt" && payload.ciphertext_b64 && syncKey) {
    try {
      const env = JSON.parse(payload.ciphertext_b64);
      const aad = new TextEncoder().encode(env.aad || "wssalny-sync-v1");
      const pt = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: fromB64u(env.iv), additionalData: aad },
        syncKey,
        fromB64u(env.ct)
      );
      const evt = JSON.parse(new TextDecoder().decode(pt));
      const cairo = new Intl.DateTimeFormat("en-EG", {
        timeZone: "Africa/Cairo",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date((evt.approvedAt || Math.floor(Date.now() / 1000)) * 1000));
      return {
        title: "Wssalny · Pickup Approved",
        body: `${evt.adultName} picked up ${evt.studentName} (${cairo})`,
      };
    } catch {
      // Fallback if key rotated or unavailable
    }
  }
  return { title: "Wssalny", body: "New pickup confirmation in your Family Console." };
}

self.addEventListener("install", (event) => {
  const urls = Object.keys(ASSET_MANIFEST);
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      for (const url of urls) {
        const res = await fetch(url, { cache: "reload" });
        if (!res.ok) throw new Error(`Precache fetch failed: ${url}`);
        const buf = await res.clone().arrayBuffer();
        const digest = await crypto.subtle.digest("SHA-256", buf);
        const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
        if (ASSET_MANIFEST[url] && hex !== ASSET_MANIFEST[url]) {
          throw new Error(`SHA-256 mismatch for ${url}`);
        }
        await cache.put(url, res);
      }
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/v1/")) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      if (req.mode === "navigate") {
        return caches.match("./index.html").then((shell) => shell || fetch(req));
      }
      return fetch(req);
    })
  );
});

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let payload = null;
      try {
        payload = event.data?.json();
      } catch {
        payload = null;
      }
      const syncKey = await readSyncKeyFromIdb();
      const { title, body } = await decryptPushPayload(payload, syncKey);
      await self.registration.showNotification(title, {
        body,
        icon: "./favicon.svg",
        badge: "./favicon.svg",
        tag: payload?.evtId || "wssalny-pickup",
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const c of clients) {
        if ("focus" in c) return c.focus();
      }
      return self.clients.openWindow("./");
    })
  );
});
