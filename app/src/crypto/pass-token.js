/**
 * Wssalny 30-Second Rotating QR Token (`WS1`) & Fail-Closed Offline Gate Verifier
 * Implements WSSALNY_SYSTEM_CONTRACT.md §6.3 (all 6 mandatory offline checks).
 */
import {
  QR_TOKEN_PREFIX,
  QR_SLOT_SECONDS,
  QR_SLOT_TOLERANCE,
  REPLAY_CACHE_MAX_AGE_MS,
} from "../../../shared/protocol.js";
import {
  canonicalJson,
  utf8ToBytes,
  bytesToUtf8,
  toBase64Url,
  fromBase64Url,
  importVerifyKeyB64u,
  signBytes,
  verifyBytes,
} from "../../../shared/crypto.js";
import { verifyLicenseToken } from "./license-token.js";

export function computeQrSlot(nowMs = Date.now(), serverTimeOffsetMs = 0) {
  return Math.floor((nowMs + serverTimeOffsetMs) / (QR_SLOT_SECONDS * 1000));
}

export function msUntilSlotBoundary(nowMs = Date.now(), serverTimeOffsetMs = 0) {
  const slotMs = QR_SLOT_SECONDS * 1000;
  const adj = nowMs + serverTimeOffsetMs;
  const rem = ((adj % slotMs) + slotMs) % slotMs;
  return slotMs - rem;
}

/**
 * Parent signs an immutable passHeader object with the family's rootPrivKey.
 */
export async function signPassHeader(rootPrivKey, rootAlg, passHeader) {
  const canonical = canonicalJson(passHeader);
  const headerB64 = toBase64Url(utf8ToBytes(canonical));
  const sig = await signBytes(rootPrivKey, utf8ToBytes(canonical), rootAlg);
  return {
    passHeader,
    passHeaderB64: headerB64,
    parentSigB64: toBase64Url(sig),
  };
}

/**
 * Adult/Guest phone signs the current 30-second slot token offline.
 * Format: WS1.<b64(passHeader)>.<b64(parentSig)>.<slot>.<b64(adultSlotSig)>
 */
export async function createRotatingQrToken({
  passHeaderB64,
  parentSigB64,
  passId,
  adultPrivKey,
  adultAlg = "Ed25519",
  nowMs = Date.now(),
  serverTimeOffsetMs = 0,
}) {
  const slot = computeQrSlot(nowMs, serverTimeOffsetMs);
  const slotSig = await signBytes(adultPrivKey, utf8ToBytes(`${passId}:${slot}`), adultAlg);
  return {
    token: `${QR_TOKEN_PREFIX}.${passHeaderB64}.${parentSigB64}.${slot}.${toBase64Url(slotSig)}`,
    slot,
  };
}

/**
 * Check optional recurring weekday/time window (Egypt local Africa/Cairo time).
 */
function matchesScheduleWindow(schedule, nowMs) {
  if (!schedule) return true;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Cairo",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(nowMs));

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const day = dayMap[map.weekday];
  if (Array.isArray(schedule.days) && !schedule.days.includes(day)) return false;

  const hhmm = `${map.hour}:${map.minute}`;
  if (schedule.startHHMM && hhmm < schedule.startHHMM) return false;
  if (schedule.endHHMM && hhmm > schedule.endHHMM) return false;
  return true;
}

/**
 * Verify a scanned `WS1...` token offline with 6 fail-closed cryptographic & replay checks.
 *
 * `ctx`:
 *  - `familyId`: pinned family ID
 *  - `rootPubKeyB64u` & `rootAlg`: parent's pinned root public key
 *  - `licenseToken` & `licensePublicKeys`: offline signed licenseToken + trusted Worker public keys
 *  - `revokedIds`: Set<string> of revoked pass IDs
 *  - `usedOneTimePassIds`: Set<string> of consumed `guest_once` pass IDs
 *  - `consumedSlots`: Map<string, number> mapping `${passId}:${slot}` -> recordedAtMs
 *  - `nowMs`, `serverTimeOffsetMs`
 */
export async function verifyGateToken(tokenStr, ctx) {
  const nowMs = ctx.nowMs ?? Date.now();
  const offsetMs = ctx.serverTimeOffsetMs ?? 0;
  const nowSec = Math.floor((nowMs + offsetMs) / 1000);

  // Check 1: Offline licenseToken valid & unexpired
  const lic = await verifyLicenseToken(
    ctx.licenseToken,
    ctx.licensePublicKeys,
    nowSec,
    ctx.familyId
  );
  if (!lic.ok) {
    return lic;
  }

  // Parse token envelope
  if (typeof tokenStr !== "string") {
    return { ok: false, code: "TOKEN_MALFORMED", messageKey: "err.invalid_signature" };
  }
  const parts = tokenStr.trim().split(".");
  if (parts.length !== 5 || parts[0] !== QR_TOKEN_PREFIX) {
    return { ok: false, code: "TOKEN_MALFORMED", messageKey: "err.invalid_signature" };
  }
  const [, passHeaderB64, parentSigB64, slotStr, adultSlotSigB64] = parts;
  if (!/^\d+$/.test(slotStr)) {
    return { ok: false, code: "TOKEN_INVALID_SLOT", messageKey: "err.invalid_signature" };
  }
  const slot = Number(slotStr);

  let passHeader;
  let passHeaderBytes;
  let parentSigBytes;
  let adultSlotSigBytes;
  try {
    passHeaderBytes = fromBase64Url(passHeaderB64);
    passHeader = JSON.parse(bytesToUtf8(passHeaderBytes));
    parentSigBytes = fromBase64Url(parentSigB64);
    adultSlotSigBytes = fromBase64Url(adultSlotSigB64);
  } catch {
    return { ok: false, code: "TOKEN_MALFORMED", messageKey: "err.invalid_signature" };
  }

  // Check 2: parentSig verifies canonical passHeader under pinned rootPubKey + familyId matches
  if (
    !passHeader ||
    passHeader.familyId !== ctx.familyId ||
    typeof passHeader.passId !== "string" ||
    typeof passHeader.adultPubKey !== "string"
  ) {
    return { ok: false, code: "PASS_INVALID_HEADER", messageKey: "err.invalid_signature" };
  }
  const expectedCanonical = utf8ToBytes(canonicalJson(passHeader));
  let parentOk = false;
  try {
    const rootKey = await importVerifyKeyB64u(ctx.rootPubKeyB64u, ctx.rootAlg || "Ed25519");
    parentOk = await verifyBytes(
      rootKey,
      parentSigBytes,
      expectedCanonical,
      ctx.rootAlg || "Ed25519"
    );
  } catch {
    parentOk = false;
  }
  if (!parentOk) {
    return { ok: false, code: "PARENT_SIG_INVALID", messageKey: "err.invalid_signature" };
  }

  // Check 3: Time window & optional recurring schedule
  if (
    typeof passHeader.validFrom !== "number" ||
    typeof passHeader.validUntil !== "number" ||
    nowSec < passHeader.validFrom ||
    nowSec > passHeader.validUntil ||
    !matchesScheduleWindow(passHeader.schedule, nowMs + offsetMs)
  ) {
    return { ok: false, code: "PASS_EXPIRED_OR_OUTSIDE_WINDOW", messageKey: "err.invalid_signature" };
  }

  // Check 4: Revocation & one-time guest usage
  if (ctx.revokedIds?.has(passHeader.passId)) {
    return { ok: false, code: "PASS_REVOKED", messageKey: "err.revoked" };
  }
  if (passHeader.kind === "guest_once" && ctx.usedOneTimePassIds?.has(passHeader.passId)) {
    return { ok: false, code: "PASS_ONE_TIME_USED", messageKey: "err.revoked" };
  }

  // Check 5: 30s slot tolerance (±1) and offline anti-replay cache
  const currentSlot = computeQrSlot(nowMs, offsetMs);
  if (Math.abs(slot - currentSlot) > QR_SLOT_TOLERANCE) {
    return { ok: false, code: "SLOT_OUT_OF_WINDOW", messageKey: "err.replay_slot" };
  }
  const slotKey = `${passHeader.passId}:${slot}`;
  if (ctx.consumedSlots?.has(slotKey)) {
    return { ok: false, code: "SLOT_REPLAYED", messageKey: "err.replay_slot" };
  }

  // Check 6: adultSlotSig verifies `passId:slot` under passHeader.adultPubKey
  let adultOk = false;
  try {
    const adultAlg = passHeader.adultAlg || "Ed25519";
    const adultKey = await importVerifyKeyB64u(passHeader.adultPubKey, adultAlg);
    adultOk = await verifyBytes(
      adultKey,
      adultSlotSigBytes,
      utf8ToBytes(`${passHeader.passId}:${slot}`),
      adultAlg
    );
  } catch {
    adultOk = false;
  }
  if (!adultOk) {
    return { ok: false, code: "ADULT_SIG_INVALID", messageKey: "err.invalid_signature" };
  }

  // All 6 checks passed — commit anti-replay markers & prune stale slot entries
  if (ctx.consumedSlots) {
    for (const [k, ts] of ctx.consumedSlots.entries()) {
      if (nowMs - ts > REPLAY_CACHE_MAX_AGE_MS) ctx.consumedSlots.delete(k);
    }
    ctx.consumedSlots.set(slotKey, nowMs);
  }
  if (passHeader.kind === "guest_once" && ctx.usedOneTimePassIds) {
    ctx.usedOneTimePassIds.add(passHeader.passId);
  }

  return {
    ok: true,
    passHeader,
    slot,
    verifiedAtSec: nowSec,
  };
}
