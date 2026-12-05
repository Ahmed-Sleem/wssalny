/**
 * Wssalny Client State & Offline Gate Store (`OfflineStore` / IndexedDB)
 * Coordinates family profile, students, passes, anti-replay cache, pickup history,
 * E2E sync outbox, and JSON/CSV exports.
 */
import {
  TRIAL_DAYS,
  GUEST_DURATIONS_SEC,
  formatCairoTime,
  requireEgyptPhone,
} from "../../../shared/protocol.js";
import {
  randomId,
  utf8ToBytes,
  bytesToUtf8,
  toBase64Url,
  fromBase64Url,
  generateSigningKeyPair,
  exportPublicKeyB64u,
  importSignKeyB64u,
  signBytes,
} from "../../../shared/crypto.js";
import {
  createDeviceIdentityKeyPair,
  generateFamilySyncKey,
  exportAesKeyB64u,
  importAesKeyB64u,
  encryptSyncJson,
  decryptSyncJson,
  sealBlobWithSecret,
  unsealBlobWithSecret,
} from "../crypto/keystore.js";
import { signPassHeader, verifyGateToken } from "../crypto/pass-token.js";
import { OfflineStore } from "../storage/idb.js";

export const PAIRING_PREFIX = "WSP1";

export class AppStateManager {
  constructor(store = new OfflineStore()) {
    this.store = store;
    this.profile = null;
    this.students = [];
    this.passes = [];
    this.revokedIds = new Set();
    this.usedOneTimePassIds = new Set();
    this.consumedSlots = new Map();
    this.pickupHistory = [];
    this.syncOutbox = [];
    this.rootKeyPair = null;
    this.familySyncKey = null;
  }

  async hydrate() {
    this.profile = (await this.store.get("profile", "current")) || null;
    this.students = (await this.store.get("profile", "students")) || [];
    this.passes = await this.store.getAll("passes");
    const rev = await this.store.get("revoked_cache", "ids");
    this.revokedIds = new Set(rev?.revokedIds || []);
    this.usedOneTimePassIds = new Set(rev?.usedOneTimePassIds || []);
    const slotsArr = await this.store.get("consumed_slots", "map");
    this.consumedSlots = new Map(Array.isArray(slotsArr) ? slotsArr : []);
    this.pickupHistory = await this.store.getAll("pickup_history");
    this.pickupHistory.sort((a, b) => b.approvedAt - a.approvedAt);
    this.syncOutbox = await this.store.getAll("sync_outbox");
    this.rootKeyPair = (await this.store.get("keystore", "root")) || null;
    this.familySyncKey = (await this.store.get("keystore", "syncKey")) || null;
    return this.profile;
  }

  async initParentFamily({
    familyId,
    userId,
    phoneE164,
    licenseToken,
    licensePublicKeys,
    rootKeyPair,
    nowSec = Math.floor(Date.now() / 1000),
  }) {
    this.rootKeyPair = rootKeyPair || (await createDeviceIdentityKeyPair());
    this.familySyncKey = await generateFamilySyncKey({ extractable: true });
    this.profile = {
      role: "parent",
      familyId,
      userId,
      phoneE164,
      rootPubKey: this.rootKeyPair.pubB64u,
      rootAlg: this.rootKeyPair.alg,
      licenseToken,
      licensePublicKeys: licensePublicKeys || {},
      serverTimeOffsetMs: 0,
      trialEndsAt: nowSec + TRIAL_DAYS * 86400,
    };
    await this.store.put("keystore", "root", this.rootKeyPair);
    await this.store.put("keystore", "syncKey", this.familySyncKey);
    await this.store.put("profile", "current", this.profile);
    return this.profile;
  }

  async addStudent(name) {
    const clean = String(name || "").trim();
    if (!clean) throw new Error("Student name is required");
    const stu = { id: randomId("stu_"), name: clean, createdAt: Math.floor(Date.now() / 1000) };
    this.students.push(stu);
    await this.store.put("profile", "students", this.students);
    return stu;
  }

  /**
   * Parent creates a face-to-face pairing bundle (`WSP1.<b64u(json)>`) for a Student phone
   * or a Co-Parent / Regular Adult phone. Never used for Temporary Guests.
   */
  async createFaceToFacePairingBundle(role = "student", nowSec = Math.floor(Date.now() / 1000)) {
    if (!this.profile) throw new Error("No active parent profile");
    const syncKeyB64u = this.familySyncKey ? await exportAesKeyB64u(this.familySyncKey) : null;
    let pairGrant = null;
    let pairGrantSig = null;
    if (this.rootKeyPair?.privateKey) {
      const exp = nowSec + 86400;
      const nonce = randomId("pg_");
      const msg = `WSP1_PAIR:${this.profile.familyId}:${role}:${exp}:${nonce}`;
      const sig = await signBytes(
        this.rootKeyPair.privateKey,
        utf8ToBytes(msg),
        this.rootKeyPair.alg || "Ed25519"
      );
      pairGrant = { role, exp, nonce };
      pairGrantSig = toBase64Url(sig);
    }
    const payload = {
      v: 1,
      role,
      familyId: this.profile.familyId,
      rootPubKey: this.profile.rootPubKey,
      rootAlg: this.profile.rootAlg,
      licenseToken: this.profile.licenseToken,
      licensePublicKeys: this.profile.licensePublicKeys,
      syncKeyB64u,
      students: this.students,
      ...(pairGrant ? { pairGrant, pairGrantSig } : {}),
    };
    return `${PAIRING_PREFIX}.${toBase64Url(utf8ToBytes(JSON.stringify(payload)))}`;
  }

  async pairFromBundleString(bundleStr, { deviceId = undefined } = {}) {
    if (typeof bundleStr !== "string" || !bundleStr.startsWith(`${PAIRING_PREFIX}.`)) {
      throw new Error("Invalid pairing bundle");
    }
    const payload = JSON.parse(bytesToUtf8(fromBase64Url(bundleStr.slice(PAIRING_PREFIX.length + 1))));
    const deviceKeyPair = await createDeviceIdentityKeyPair();
    if (payload.syncKeyB64u) {
      this.familySyncKey = await importAesKeyB64u(payload.syncKeyB64u, { extractable: true });
      await this.store.put("keystore", "syncKey", this.familySyncKey);
    }
    this.profile = {
      role: payload.role || "student",
      familyId: payload.familyId,
      rootPubKey: payload.rootPubKey,
      rootAlg: payload.rootAlg || "Ed25519",
      licenseToken: payload.licenseToken,
      licensePublicKeys: payload.licensePublicKeys || {},
      serverTimeOffsetMs: 0,
      deviceId: deviceId || null,
      devicePubKey: deviceKeyPair.pubB64u,
      deviceAlg: deviceKeyPair.alg,
      pairGrant: payload.pairGrant || null,
      pairGrantSig: payload.pairGrantSig || null,
    };
    this.students = payload.students || [];
    await this.store.put("keystore", "device", deviceKeyPair);
    await this.store.put("profile", "current", this.profile);
    await this.store.put("profile", "students", this.students);
    return this.profile;
  }

  async applyRemoteSyncData({ revocations = [], events = [] } = {}) {
    let changed = false;
    for (const r of revocations) {
      if (r?.passId && !this.revokedIds.has(r.passId)) {
        this.revokedIds.add(r.passId);
        changed = true;
      }
    }
    if (changed) {
      await this.store.put("revoked_cache", "ids", {
        revokedIds: [...this.revokedIds],
        usedOneTimePassIds: [...this.usedOneTimePassIds],
      });
    }
    if (this.familySyncKey && Array.isArray(events)) {
      const seen = new Set(this.pickupHistory.map((e) => e.evtId));
      for (const item of events) {
        if (item?.kind !== "pickup_receipt" || !item.ciphertextB64) continue;
        try {
          const evt = await decryptSyncJson(this.familySyncKey, item.ciphertextB64);
          if (evt?.evtId && !seen.has(evt.evtId)) {
            seen.add(evt.evtId);
            this.pickupHistory.push(evt);
            await this.store.put("pickup_history", evt.evtId, evt);
            changed = true;
          }
        } catch {
          // Skip undecryptable entry
        }
      }
      this.pickupHistory.sort((a, b) => b.approvedAt - a.approvedAt);
    }
    return changed;
  }

  async signDeviceHeaders(method, pathname, rawBody = "", nowSec = Math.floor(Date.now() / 1000)) {
    const devKp = await this.store.get("keystore", "device");
    if (!devKp?.privateKey || !this.profile?.deviceId) return {};
    const { signBytes } = await import("../../../shared/crypto.js");
    const msg = `${method.toUpperCase()}:${pathname}:${nowSec}:${rawBody}`;
    const sig = await signBytes(devKp.privateKey, utf8ToBytes(msg), devKp.alg || "Ed25519");
    return {
      "X-Wssalny-Device": this.profile.deviceId,
      "X-Wssalny-Ts": String(nowSec),
      "X-Wssalny-Sig": toBase64Url(sig),
    };
  }

  async issueRegularAdultPass({
    studentId,
    adultName,
    validDays = 365,
    schedule = undefined,
    nowSec = Math.floor(Date.now() / 1000),
  }) {
    if (!this.profile || !this.rootKeyPair) throw new Error("Parent key required");
    const student = this.students.find((s) => s.id === studentId);
    if (!student) throw new Error("Student not found");

    const adultKeys = await createDeviceIdentityKeyPair();
    const passId = randomId("pas_");
    const passHeader = {
      v: 1,
      passId,
      familyId: this.profile.familyId,
      studentId: student.id,
      studentName: student.name,
      adultName: adultName.trim(),
      kind: "regular",
      adultPubKey: adultKeys.pubB64u,
      adultAlg: adultKeys.alg,
      validFrom: nowSec - 60,
      validUntil: nowSec + validDays * 86400,
      ...(schedule ? { schedule } : {}),
    };
    const signed = await signPassHeader(
      this.rootKeyPair.privateKey,
      this.rootKeyPair.alg,
      passHeader
    );
    const passRecord = {
      passId,
      passHeader,
      passHeaderB64: signed.passHeaderB64,
      parentSigB64: signed.parentSigB64,
      adultKeys,
      createdAt: nowSec,
    };
    await this.store.put("passes", passId, passRecord);
    this.passes.push(passRecord);
    return passRecord;
  }

  async revokePassLocal(passId) {
    this.revokedIds.add(passId);
    await this.store.put("revoked_cache", "ids", {
      revokedIds: [...this.revokedIds],
      usedOneTimePassIds: [...this.usedOneTimePassIds],
    });
  }

  /**
   * Parent creates a Guest URL (`#guest=<passId>.<passHeaderB64>.<parentSigB64>`)
   * with zero private signing key in the URL; guest private key is sealed for D1 First-Claim Lock.
   */
  async createGuestLinkBundle({
    studentId,
    guestName,
    targetPhone,
    pin = "",
    duration = "1d",
    baseUrl = globalThis.location?.href || "/app/",
    nowSec = Math.floor(Date.now() / 1000),
  }) {
    if (!this.profile || !this.rootKeyPair) throw new Error("Parent key required");
    const student = this.students.find((s) => s.id === studentId);
    if (!student) throw new Error("Student not found");
    const normPhone = requireEgyptPhone(targetPhone);
    const durSec = GUEST_DURATIONS_SEC[duration];
    if (!durSec) throw new Error("Invalid guest duration");

    const guestEphem = await generateSigningKeyPair({ extractable: true });
    const guestPub = await exportPublicKeyB64u(guestEphem.publicKey);
    const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", guestEphem.privateKey));

    const passId = randomId("pas_");
    const passHeader = {
      v: 1,
      passId,
      familyId: this.profile.familyId,
      studentId: student.id,
      studentName: student.name,
      adultName: guestName.trim(),
      kind: duration === "once" ? "guest_once" : "guest_multi",
      adultPubKey: guestPub,
      adultAlg: guestEphem.alg,
      validFrom: nowSec - 60,
      validUntil: nowSec + durSec,
    };
    const signed = await signPassHeader(
      this.rootKeyPair.privateKey,
      this.rootKeyPair.alg,
      passHeader
    );
    const secret = `${normPhone}${pin ? ":" + pin : ""}`;
    const sealedKeyBlob = await sealBlobWithSecret(pkcs8, secret);
    const cleanBase = baseUrl.split("#")[0];
    const guestUrl = `${cleanBase}#guest=${passId}.${signed.passHeaderB64}.${signed.parentSigB64}`;

    return {
      passId,
      targetPhone: normPhone,
      pin: pin || undefined,
      duration,
      sealedKeyBlob,
      guestUrl,
    };
  }

  /**
   * Guest opens `#guest=...` link, claims First-Claim Lock on Worker, unseals guest key locally,
   * and stores ONLY the guest pass in IndexedDB (never familySyncKey or family history).
   */
  async claimGuestFromFragment({ fragment, phone, pin = "", claimFn }) {
    const raw = fragment.replace(/^#guest=/, "");
    const parts = raw.split(".");
    if (parts.length !== 3) throw new Error("Invalid guest link");
    const [passId, passHeaderB64, parentSigB64] = parts;
    const passHeader = JSON.parse(bytesToUtf8(fromBase64Url(passHeaderB64)));
    const normPhone = requireEgyptPhone(phone);

    const guestDeviceKp = await createDeviceIdentityKeyPair();
    const claimed = await claimFn({
      passId,
      phone: normPhone,
      ...(pin ? { pin } : {}),
      guestDevicePub: guestDeviceKp.pubB64u,
    });

    const secret = `${normPhone}${pin ? ":" + pin : ""}`;
    const pkcs8Bytes = await unsealBlobWithSecret(claimed.sealedKeyBlob, secret);
    const adultPrivKey = await importSignKeyB64u(
      toBase64Url(pkcs8Bytes),
      passHeader.adultAlg || "Ed25519",
      false
    );

    this.familySyncKey = null;
    this.students = [];
    this.pickupHistory = [];
    this.profile = {
      role: "guest",
      familyId: claimed.familyId,
      serverTimeOffsetMs: 0,
    };
    const passRecord = {
      passId,
      passHeader,
      passHeaderB64,
      parentSigB64,
      adultKeys: { privateKey: adultPrivKey, alg: passHeader.adultAlg || "Ed25519" },
      createdAt: Math.floor(Date.now() / 1000),
    };
    await this.store.put("keystore", "device", guestDeviceKp);
    await this.store.put("profile", "current", this.profile);
    await this.store.put("passes", passId, passRecord);
    this.passes = [passRecord];
    return passRecord;
  }

  async verifyAndRecordGateScan(tokenStr, { nowMs = Date.now() } = {}) {
    if (!this.profile) {
      return { ok: false, code: "NOT_PAIRED", messageKey: "err.auth_failed" };
    }
    const res = await verifyGateToken(tokenStr, {
      familyId: this.profile.familyId,
      rootPubKeyB64u: this.profile.rootPubKey,
      rootAlg: this.profile.rootAlg,
      licenseToken: this.profile.licenseToken,
      licensePublicKeys: this.profile.licensePublicKeys,
      revokedIds: this.revokedIds,
      usedOneTimePassIds: this.usedOneTimePassIds,
      consumedSlots: this.consumedSlots,
      nowMs,
      serverTimeOffsetMs: this.profile.serverTimeOffsetMs || 0,
    });

    if (!res.ok) return res;

    const evt = {
      evtId: randomId("evt_"),
      passId: res.passHeader.passId,
      studentName: res.passHeader.studentName,
      adultName: res.passHeader.adultName,
      kind: res.passHeader.kind,
      approvedAt: res.verifiedAtSec,
    };
    this.pickupHistory.unshift(evt);
    await this.store.put("pickup_history", evt.evtId, evt);
    await this.store.put("consumed_slots", "map", [...this.consumedSlots.entries()]);
    await this.store.put("revoked_cache", "ids", {
      revokedIds: [...this.revokedIds],
      usedOneTimePassIds: [...this.usedOneTimePassIds],
    });

    if (this.familySyncKey) {
      const ciphertextB64 = await encryptSyncJson(this.familySyncKey, evt);
      const outboxItem = { id: evt.evtId, kind: "pickup_receipt", ciphertextB64, createdAt: evt.approvedAt };
      this.syncOutbox.push(outboxItem);
      await this.store.put("sync_outbox", outboxItem.id, outboxItem);
    }

    return { ok: true, event: evt };
  }

  exportHistoryJson() {
    return JSON.stringify(this.pickupHistory, null, 2);
  }

  exportHistoryCsv(locale = "en-EG") {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Event ID", "Adult Name", "Student Name", "Kind", "Approved At (Cairo)"].join(",")];
    for (const e of this.pickupHistory) {
      rows.push(
        [
          esc(e.evtId),
          esc(e.adultName),
          esc(e.studentName),
          esc(e.kind),
          esc(formatCairoTime(e.approvedAt, locale)),
        ].join(",")
      );
    }
    return "\uFEFF" + rows.join("\r\n");
  }
}
