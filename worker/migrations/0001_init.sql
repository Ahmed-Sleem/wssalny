-- Wssalny Cloudflare D1 Schema (Migration 0001)
-- Standard SQLite tables only (zero virtual tables so `wrangler d1 export` stays compatible).
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  root_pub_key TEXT NOT NULL,
  root_alg TEXT NOT NULL DEFAULT 'Ed25519',
  recovery_hash TEXT,
  trial_starts_at INTEGER NOT NULL,
  trial_ends_at INTEGER NOT NULL,
  paid_until INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  phone_e164 TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK(role IN ('primary_parent', 'co_parent')),
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS device_grants (
  device_id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('parent', 'student', 'adult')),
  device_pub_key TEXT NOT NULL UNIQUE,
  device_alg TEXT NOT NULL DEFAULT 'Ed25519',
  wrapped_sync_key TEXT,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS guest_claims (
  pass_id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  target_phone_hash TEXT NOT NULL,
  pin_hash TEXT,
  sealed_key_blob TEXT,
  claimed_device_pub TEXT,
  claimed_at INTEGER,
  revoked_at INTEGER,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS revocations (
  pass_id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  revoked_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_events (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  ciphertext_b64 TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sync_events_fam_ts ON sync_events(family_id, created_at, id);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS billing_orders (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  customer_ref TEXT NOT NULL UNIQUE,
  idempotency_key TEXT UNIQUE,
  provider_ref TEXT UNIQUE,
  amount_piastres INTEGER NOT NULL CHECK(amount_piastres > 0),
  currency TEXT NOT NULL DEFAULT 'EGP' CHECK(currency = 'EGP'),
  status TEXT NOT NULL CHECK(status IN ('pending', 'paid', 'failed', 'expired')),
  payment_method TEXT,
  raw_callback_hash TEXT,
  created_at INTEGER NOT NULL,
  paid_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_billing_orders_fam ON billing_orders(family_id, created_at);

CREATE TABLE IF NOT EXISTS partner_leads (
  id TEXT PRIMARY KEY,
  contact_name TEXT NOT NULL,
  school_name TEXT NOT NULL,
  school_place TEXT NOT NULL,
  phone TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Auxiliary ephemeral security/coordination tables (no extra KV binding required)
CREATE TABLE IF NOT EXISTS auth_challenges (
  id TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('register', 'login', 'join_coparent')),
  family_id TEXT,
  user_id TEXT,
  phone_e164 TEXT,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS coparent_invites (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  invite_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);

CREATE TABLE IF NOT EXISTS gate_pins (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  pass_id TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  adult_name TEXT NOT NULL,
  student_name TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
