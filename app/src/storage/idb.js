/**
 * Lightweight IndexedDB persistence wrapper matching WSSALNY_SYSTEM_CONTRACT.md §5.2 stores:
 * keystore, profile, passes, consumed_slots, revoked_cache, pickup_history, sync_outbox.
 * Falls back cleanly to an in-memory Map store when executed in Node tests.
 */

const DB_NAME = "wssalny_offline_v1";
const DB_VERSION = 1;
export const STORES = Object.freeze([
  "keystore",
  "profile",
  "passes",
  "consumed_slots",
  "revoked_cache",
  "pickup_history",
  "sync_outbox",
]);

class MemoryStoreAdapter {
  constructor() {
    this.tables = new Map(STORES.map((s) => [s, new Map()]));
  }
  async get(store, key) {
    return this.tables.get(store)?.get(key) ?? undefined;
  }
  async put(store, key, val) {
    this.tables.get(store)?.set(key, val);
  }
  async del(store, key) {
    this.tables.get(store)?.delete(key);
  }
  async getAll(store) {
    return [...(this.tables.get(store)?.values() ?? [])];
  }
  async clearAll() {
    for (const m of this.tables.values()) m.clear();
  }
}

export class OfflineStore {
  constructor(idbFactory = globalThis.indexedDB) {
    this.idbFactory = idbFactory;
    this._mem = idbFactory ? null : new MemoryStoreAdapter();
    this._dbPromise = null;
  }

  async _open() {
    if (this._mem) return null;
    if (this._dbPromise) return this._dbPromise;
    this._dbPromise = new Promise((resolve, reject) => {
      const req = this.idbFactory.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name);
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this._dbPromise;
  }

  async get(store, key) {
    if (this._mem) return this._mem.get(store, key);
    const db = await this._open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, "readonly");
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async put(store, key, val) {
    if (this._mem) return this._mem.put(store, key, val);
    const db = await this._open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async del(store, key) {
    if (this._mem) return this._mem.del(store, key);
    const db = await this._open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async getAll(store) {
    if (this._mem) return this._mem.getAll(store);
    const db = await this._open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, "readonly");
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async clearAll() {
    if (this._mem) return this._mem.clearAll();
    const db = await this._open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORES, "readwrite");
      for (const name of STORES) tx.objectStore(name).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}
