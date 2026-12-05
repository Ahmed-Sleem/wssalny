/**
 * Wssalny Shared Domain Protocol & Constants
 * Single source of truth imported by both /app/ (browser PWA) and /worker/ (Cloudflare edge).
 * Never duplicate phone normalization, currency/trial constants, or error envelopes elsewhere.
 */

export const TRIAL_DAYS = 30;
export const BILLING_DAYS = 30;
export const PRICE_PIAS = 19900;
export const CURRENCY = "EGP";

export const QR_TOKEN_PREFIX = "WS1";
export const QR_SLOT_SECONDS = 30;
export const QR_SLOT_TOLERANCE = 1;
export const REPLAY_CACHE_MAX_AGE_MS = 120_000;

export const GATE_PIN_TTL_SECONDS = 120;
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const OFFLINE_TRIAL_LICENSE_MAX_DAYS = 7;

export const GUEST_DURATIONS_SEC = Object.freeze({
  once: 60 * 60 * 12,       // Single pickup window up to 12 hours
  "1d": 60 * 60 * 24,
  "7d": 60 * 60 * 24 * 7,
  "30d": 60 * 60 * 24 * 30,
});

export const PIN_4_REGEX = /^\d{4}$/;
export const GATE_PIN_6_REGEX = /^\d{6}$/;

const ARABIC_INDIC_MAP = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
  "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

export class ProtocolError extends Error {
  constructor(code, messageKey, status = 400, details = undefined) {
    super(code);
    this.name = "ProtocolError";
    this.code = code;
    this.messageKey = messageKey;
    this.status = status;
    this.details = details;
  }
}

/**
 * Convert Arabic-Indic / Eastern digits to ASCII and strip formatting separators,
 * then canonicalize valid Egyptian mobile numbers to `201[0125][0-9]{8}`.
 * Returns null if invalid.
 */
export function normalizeEgyptPhone(raw) {
  if (typeof raw !== "string") return null;
  let ascii = "";
  for (const ch of raw.trim()) {
    ascii += ARABIC_INDIC_MAP[ch] ?? ch;
  }
  // Allow leading + and separators (spaces, dashes, dots, parens)
  const stripped = ascii.replace(/[\s\-().]/g, "");
  let digits = stripped.startsWith("+") ? stripped.slice(1) : stripped;
  if (!/^\d+$/.test(digits)) return null;

  if (digits.startsWith("0020")) {
    digits = digits.slice(2); // -> 20...
  } else if (digits.startsWith("01") && digits.length === 11) {
    digits = "2" + digits; // -> 201...
  }

  return /^201[0125]\d{8}$/.test(digits) ? digits : null;
}

/**
 * Strict wrapper around normalizeEgyptPhone() that throws ProtocolError on invalid input.
 */
export function requireEgyptPhone(raw) {
  const normalized = normalizeEgyptPhone(raw);
  if (!normalized) {
    throw new ProtocolError("INVALID_PHONE", "err.invalid_phone", 400);
  }
  return normalized;
}

/**
 * Canonical API error envelope per WSSALNY_SYSTEM_CONTRACT.md §2.
 */
export function errJson(code, messageKey, requestId = "req_unknown", details = undefined) {
  const error = { code, messageKey };
  if (details !== undefined) error.details = details;
  return { ok: false, error, requestId };
}

/**
 * Canonical API success envelope.
 */
export function okJson(data, requestId = "req_unknown") {
  return { ok: true, data, requestId };
}

/**
 * Validate plain JSON object keys against a strict allowlist + per-field bounds.
 * Rejects unknown keys with UNKNOWN_FIELD (Contract §4).
 */
export function assertAllowedFields(obj, schema) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    throw new ProtocolError("INVALID_BODY", "err.invalid_body", 400);
  }
  const allowedKeys = new Set(Object.keys(schema));
  for (const key of Object.keys(obj)) {
    if (!allowedKeys.has(key)) {
      throw new ProtocolError("UNKNOWN_FIELD", "err.unknown_field", 400, { field: key });
    }
  }
  for (const [key, rule] of Object.entries(schema)) {
    const val = obj[key];
    if (val === undefined || val === null) {
      if (rule.required) {
        throw new ProtocolError("MISSING_FIELD", "err.missing_field", 400, { field: key });
      }
      continue;
    }
    if (rule.type && typeof val !== rule.type) {
      throw new ProtocolError("INVALID_TYPE", "err.invalid_type", 400, { field: key });
    }
    if (rule.type === "string") {
      if (rule.minLen !== undefined && val.length < rule.minLen) {
        throw new ProtocolError("FIELD_TOO_SHORT", "err.field_bounds", 400, { field: key });
      }
      if (rule.maxLen !== undefined && val.length > rule.maxLen) {
        throw new ProtocolError("FIELD_TOO_LONG", "err.field_bounds", 400, { field: key });
      }
      if (rule.pattern && !rule.pattern.test(val)) {
        throw new ProtocolError("INVALID_FORMAT", "err.invalid_format", 400, { field: key });
      }
    }
    if (rule.enum && !rule.enum.includes(val)) {
      throw new ProtocolError("INVALID_ENUM", "err.invalid_format", 400, { field: key });
    }
  }
  return obj;
}

/**
 * Format UTC epoch seconds in Africa/Cairo timezone.
 */
export function formatCairoTime(epochSec, locale = "en-EG") {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(epochSec * 1000));
}
