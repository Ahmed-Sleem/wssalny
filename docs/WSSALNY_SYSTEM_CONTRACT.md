# Wssalny — Detailed System, Crypto, API & Billing Contract

> **Status:** Audited & Ready (`Chunks B–E` complete under `PLAN_CREATION_PLAYBOOK.md` v1.0).
> **Rule:** **Authority lives in one place.** No implementation may invent fields, bypass state transitions, or trust browser-claimed billing/trial/auth status.

---

## 1. Scope & Exclusions

- **Included surfaces:**
  1. **Marketing Website (`site/`):** Existing English landing & partner-info pages (`site/index.html`, `site/become-a-partner-school.html`) + **Bold Vintage Arabic edition** (`site/ar/` or language switcher, using self-hosted SIL OFL 1.1 `Rakkas` / `Lalezar` + clean Arabic body font).
  2. **Wssalny Web App (`/app/`):** Offline-first single-file-capable PWA (`Parent / Co-Parent Console`, `Regular Adult Pass`, `Guest #fragment View`, `Student Gate Scanner + #00D678 Green Approved Screen`).
  3. **Minimal Cloudflare Edge (`worker/` + D1 SQLite):** Passkey/device registry, encrypted family sync/revocation, First-Claim Guest Lock, Web Push (`VAPID`), 30-day Trial & **EasyKash** billing + `Ed25519`-signed 30-day offline license issuance, and partner-call lead capture.
- **Explicit Exclusions:**
  - Zero school accounts, school portals, staff apps, or school gate hardware.
  - Zero continuous GPS/post-pickup route tracking.
  - Zero paid SMS OTP, Firebase Blaze, or Supabase pausing databases.
  - Zero client-trusted trial dates, billing statuses, or redirect-only payment confirmations.

---

## 2. Shared Conventions

| Convention | Contract Rule |
|---|---|
| **Identifiers** | Cryptographically random URL-safe IDs (`crypto.randomUUID()` or 16+ random bytes base64url, prefixed: `fam_`, `usr_`, `stu_`, `pas_`, `evt_`, `ord_`, `dev_`). Never sequential integers for public/URL tokens. |
| **Time & Clocks** | All stored/signed timestamps in **UTC Unix epoch seconds (`INTEGER`)** or ISO-8601 UTC (`Z`). UI formats in **`Africa/Cairo`** (`Intl.DateTimeFormat`). Clients maintain `serverTimeOffsetMs` derived from HTTPS `Date` headers on sync. |
| **Money & Currency** | **Integer piastres** (`19900` = `199.00 EGP`), currency locked to `'EGP'`. Never floating-point EGP in D1 or signature comparisons. EasyKash amounts converted cleanly with exact string/minor checks per P0 EasyKash spec. |
| **Phone Normalization** | User enters Egyptian mobile (`010/011/012/015` + 8 digits, optionally `+20`/`0020`). Server normalizes strictly to canonical **`201[0125][0-9]{8}`** (12 digits); rejects any other format (`400 INVALID_PHONE`). |
| **Error Shape** | All Worker JSON errors return `{ ok: false, error: { code: string, messageKey: string, details?: object }, requestId: string }` with appropriate `4xx`/`5xx` status. Never leak stack traces, SQL, or secret env names. |
| **Pagination** | Cursor-based (`?cursor=<ts_id>&limit=50`, max `100`). |
| **Localization** | `ar` (RTL `dir="rtl"`) and `en` (LTR `dir="ltr"`) using CSS logical properties (`margin-inline`, `padding-inline`). Error responses return stable `messageKey` mapped client-side to AR/EN strings. |
| **Cache Control** | API JSON responses: `Cache-Control: no-store`. App shell `/app/index.html` + WASM: hashed/versioned or Service Worker `StaleWhileRevalidate`/`CacheFirst` with SHA-256 manifest verification. |

---

## 3. Authority Model (Who Decides Truth)

| Domain / State | Single Authority | Explicitly **Non-Authoritative** (Never Trust) |
|---|---|---|
| **Identity & Session** | Cloudflare Worker verifying **WebAuthn Passkey assertion** (`@simplewebauthn/server`, bound to `rpID`) + signed `HttpOnly; Secure; SameSite=Lax` session cookie / short-lived bearer token; recovery only via **Co-Parent admin** or **offline Family Recovery Key** created at setup | Client-submitted `phone`, `userId`, or `localStorage` flags without verified Passkey/recovery signature |
| **Family Admin Actions** | Verified `users` row with `role IN ('primary_parent', 'co_parent')` bound to `family_id` | Guest links, regular drivers, student devices, or browser URL parameters |
| **Gate QR Verification** | **Student's device offline verifier** checking: (1) Parent's locally pinned `Ed25519` root public key (`rootPubKey`), (2) Adult's 30s `slot` signature (`adultPubKey`), (3) `[validFrom, validUntil]`, (4) local `revokedIds` + consumed `(passId, slot)` set | Visual screenshot, unverified QR text, or Adult's own device display |
| **Guest First-Claim Lock** | Cloudflare Worker + D1 **atomic conditional `UPDATE`** (`WHERE claimed_device_pub IS NULL`) binding `guest` pass to first claiming browser's non-extractable `Ed25519` public key | Browser `localStorage`, query params, or unverified `010...` input alone |
| **Trial & Subscription Entitlement** | Cloudflare D1 `families` (`trial_ends_at`, `paid_until`) & `billing_orders` tables updated **only** by signup trigger (30-day trial) or **HMAC-verified EasyKash server callback** → minted as **`Ed25519`-signed Offline License JWT** (`licenseToken`) | Browser `Date.now()`, `IndexedDB` trial timer, EasyKash redirect URL `?status=PAID`, or user-submitted screenshots |
| **Pickup Event & Handover Meaning** | Student device signs approval receipt (`evt_...`) when QR verification passes; represents **app authorization success** only | Never authoritative proof of legal custody or physical campus departure |

---

## 4. Input / Output Rules

- **Strict schema validation:** Every Worker endpoint strips/rejects unknown JSON keys (`400 UNKNOWN_FIELD`) and enforces string byte/length bounds (`adultName <= 80`, `pin === /^\d{4}$/`, `payload <= 16 KB`).
- **Idempotency:**
  - Payment creation (`POST /v1/billing/checkout`) requires `Idempotency-Key` header (UUID) so double-taps return the same active checkout session.
  - EasyKash callbacks deduplicate atomically on `UNIQUE(provider_ref)` (`easykashRef`) inside D1.
  - Offline pickup receipts deduplicate on `PRIMARY KEY (evt_id)` so retry flushes never duplicate parent notifications or history rows.
- **No public enumeration:** Failed Passkey / phone lookups return generic timing-safe errors (`401 AUTH_FAILED`) where appropriate; rate-limited per IP and per phone hash via Cloudflare Rate Limiting / KV sliding counter.

---

## 5. Data Model

### 5.1 Cloudflare D1 SQLite Schema (Minimal Server State)

> **Privacy-by-Minimization:** Plaintext child names, driver names, and pickup history stay **E2E-encrypted (`AES-GCM` using `familySyncKey`)** when synced via D1, or local-only on family devices. D1 stores plaintext **only** for routing/billing/auth metadata it must enforce.

1. **`families`**: `id TEXT PK`, `root_pub_key TEXT NOT NULL`, `trial_starts_at INT NOT NULL`, `trial_ends_at INT NOT NULL`, `paid_until INT`, `created_at INT NOT NULL`.
2. **`users`**: `id TEXT PK`, `family_id TEXT NOT NULL FK`, `phone_e164 TEXT NOT NULL UNIQUE`, `role TEXT CHECK(role IN ('primary_parent','co_parent'))`, `created_at INT NOT NULL`.
3. **`passkeys`**: `id TEXT PK`, `user_id TEXT NOT NULL FK`, `credential_id TEXT NOT NULL UNIQUE`, `public_key BLOB NOT NULL`, `counter INT NOT NULL`, `transports TEXT`, `created_at INT NOT NULL`. *(Wait-note: bound to production `rpID`!)*
4. **`device_grants`**: `device_id TEXT PK`, `family_id TEXT NOT NULL FK`, `role TEXT CHECK(role IN ('parent','student','adult'))`, `device_pub_key TEXT NOT NULL`, `revoked_at INT`, `created_at INT NOT NULL`.
5. **`guest_claims`**: `pass_id TEXT PK`, `family_id TEXT NOT NULL FK`, `target_phone_hash TEXT NOT NULL`, `pin_hash TEXT`, `sealed_key_blob TEXT`, `claimed_device_pub TEXT`, `claimed_at INT`, `revoked_at INT`, `expires_at INT NOT NULL`. *(First-Claim Lock atomic column `claimed_device_pub`; `sealed_key_blob` is wiped to `NULL` upon first claim so no 2nd device can ever retrieve the guest signing key!)*
6. **`revocations`**: `pass_id TEXT PK`, `family_id TEXT NOT NULL FK`, `revoked_at INT NOT NULL`.
7. **`sync_events`**: `id TEXT PK`, `family_id TEXT NOT NULL FK`, `kind TEXT NOT NULL`, `ciphertext_b64 TEXT NOT NULL`, `created_at INT NOT NULL`. *(E2E encrypted pickup receipts & roster updates; server cannot read child/driver names!)*
8. **`push_subscriptions`**: `id TEXT PK`, `user_id TEXT NOT NULL FK`, `endpoint TEXT NOT NULL UNIQUE`, `p256dh TEXT NOT NULL`, `auth TEXT NOT NULL`, `created_at INT NOT NULL`.
9. **`billing_orders`**: `id TEXT PK`, `family_id TEXT NOT NULL FK`, `customer_ref TEXT NOT NULL UNIQUE`, `provider_ref TEXT UNIQUE`, `amount_piastres INT NOT NULL`, `currency TEXT NOT NULL DEFAULT 'EGP'`, `status TEXT CHECK(status IN ('pending','paid','failed','expired'))`, `payment_method TEXT`, `raw_callback_hash TEXT`, `created_at INT NOT NULL`, `paid_at INT`.
10. **`partner_leads`** *(for `become-a-partner-school.html`)*: `id TEXT PK`, `contact_name TEXT NOT NULL`, `school_name TEXT NOT NULL`, `school_place TEXT NOT NULL`, `phone TEXT NOT NULL`, `created_at INT NOT NULL`.

### 5.2 Client `IndexedDB` Stores (On-Device Local Truth)

- `keystore`: Non-extractable `Ed25519` (or `ECDSA P-256` fallback) `CryptoKeyPair` + `familySyncKey` (`AES-GCM-256`).
- `profile`: `role`, `familyId`, `rootPubKey`, signed `licenseToken` (offline cached, checked against `exp`), `serverTimeOffsetMs`.
- `passes`: Local active passes (`regular`, `guest`) + signed headers + `adultPrivKey` (non-extractable).
- `consumed_slots`: `(passId, slot)` tuple store pruned > 120s old (prevents same-30s screenshot replay offline).
- `revoked_cache`: Synced `revokedIds` + `revokedDevices`.
- `pickup_history` & `sync_outbox`: Indefinite local event log + pending encrypted receipts awaiting upload when back online.

---

## 6. State Machines

### 6.1 Trial & Subscription License Lifecycle
- `TRIAL_ACTIVE` (`now <= trial_ends_at`): Full features enabled; Worker issues `licenseToken` valid up to `min(now + 7 days, trial_ends_at)` (refreshed silently when online).
- `EXPIRED_LOCKED` (`now > max(trial_ends_at, paid_until)`): Issuing new passes & Student gate approvals fail closed with `"Subscription required (EGP 199/mo)"` + 1-tap Pay button. *(Note: active grace window if offline? No silent bypass—signed `licenseToken.exp` strictly gates offline scanning!)*
- `PAID_ACTIVE` (`now <= paid_until`): Triggered **ONLY** by verified `EasyKash` `paid` webhook -> updates `paid_until = max(now, paid_until) + 30 days` -> Worker mints 30-day `Ed25519`-signed `licenseToken` for offline gate reliability.

### 6.2 Pass & First-Claim Guest Lock Lifecycle
- `ACTIVE` → (`revoked_at` set OR `now > validUntil` OR `one_time` consumed) → `REVOKED` / `EXPIRED` (terminal).
- **Guest Claim (`#guest=...`):**
  1. `CREATION`: Parent's phone generates ephemeral `(guestPriv, guestPub)`, signs `passHeader` (`adultPub = guestPub`) with `rootPrivKey` → `parentSig`, encrypts `guestPriv` inside `sealed_key_blob`, shares `#guest=<passId>.<passHeader>.<parentSig>` via WhatsApp (zero signing secret in URL!), and uploads `sealed_key_blob` + `target_phone_hash` + optional `pin_hash` to Worker.
  2. `UNCLAIMED`: Guest opens link in browser → enters expected phone digits (+ optional 4-digit PIN).
  3. Browser generates local non-extractable device key `guestDevicePub` and calls `POST /v1/guest/claim` (`passId`, `phone`, `pin`, `guestDevicePub`).
  4. Worker verifies `sha256(phone) === target_phone_hash` & optional `pin_hash`, then runs a single atomic D1 statement returning the sealed key once:
     `UPDATE guest_claims SET claimed_device_pub = ?, claimed_at = ?, sealed_key_blob = NULL WHERE pass_id = ? AND claimed_device_pub IS NULL AND revoked_at IS NULL AND expires_at > ? RETURNING ...` (or transactional read-then-clear).
  5. If claimed (`changes === 1`): Transitions to `CLAIMED_LOCKED`, returns `sealed_key_blob` **once** (stored in Guest's `IndexedDB` so reopening on the same browser and scanning offline at the gate work with zero internet), and sends **Web Push** to Parent (*"Guest pass unlocked"*).
  6. If `changes === 0` (2nd phone trying a forwarded link): Returns `409 ALREADY_CLAIMED_OTHER_DEVICE`.

### 6.3 30-Second Rotating QR Token (`WS1`) & Gate Verification
- **Token string (~200 chars):** `WS1.<b64(passHeader)>.<b64(parentSig)>.<slot>.<b64(adultSlotSig)>`
  - `slot = Math.floor((Date.now() + serverTimeOffsetMs) / 30000)`.
  - `adultSlotSig = Sign(adultPriv, passId + ":" + slot)`.
- **Student Offline Verifier (All 6 checks must pass; any failure shows Red Rejected screen):**
  1. Offline `licenseToken` signature valid & `now <= licenseToken.exp`.
  2. `parentSig` verifies `passHeader` under pinned `rootPubKey` (`familyId` matches).
  3. `now` within `[validFrom, validUntil]`.
  4. `passId` not in `revoked_cache` and (if `guest_once`) not already used.
  5. `Math.abs(slot - currentSlot) <= 1` (±30s boundary tolerance) AND `(passId, slot)` not in `consumed_slots`.
  6. `adultSlotSig` verifies `passId + ":" + slot` under `passHeader.adultPubKey`.

- **Damaged-Camera Fallback (Offline & Online):**
  - **Offline:** Adult can tap *"Copy Text Token"* (`WS1...`) or Student can pick a QR image file (`decodeFile()`); Student never stores a shared symmetric TOTP secret (preventing forgery if Student's phone is lost).
  - **Online (optional):** Parent/Adult can request a 1-time 6-digit gate PIN (`POST /v1/passes/gate-pin`, 2-minute TTL) verified online by the Student app via `POST /v1/passes/gate-pin-verify`.

### 6.4 Billing Order Lifecycle (`EasyKash`)
- `pending` (or late kiosk/Fawry `expired` order before settlement) → (`HMAC`-verified `status=PAID` AND `amount_piastres === expected` AND `currency === 'EGP'` via atomic `UPDATE billing_orders SET status = 'paid', provider_ref = ?, paid_at = ? WHERE customer_ref = ? AND status IN ('pending','expired') AND provider_ref IS NULL`) → `paid` (terminal; `changes === 1` required before extending `families.paid_until` so duplicate webhook retries NEVER double-credit 30 days and late Fawry/kiosk payments are never lost!).
- `pending` → (`status=FAILED/CANCELED` or 24h timeout) → `failed` / `expired` (`failed` is terminal).
- **Never** transition `paid` back to `pending`/`failed`.

---

## 7. Key API & Security Endpoints (Cloudflare Worker)

| Endpoint | Auth | Purpose & Security Controls |
|---|---|---|
| `POST /v1/auth/register-options` & `register-verify` | Public (rate-limited) | WebAuthn Passkey registration + create `families` (30d trial) + `users` (`primary_parent`) |
| `POST /v1/auth/login-options` & `login-verify` | Public (rate-limited) | WebAuthn Passkey login; issues `HttpOnly; Secure; SameSite=Lax` session |
| `POST /v1/family/invite-coparent` & `POST /v1/auth/join-family-verify` | Parent / Invited Co-Parent | Parent creates signed invite; Co-Parent registers their own WebAuthn Passkey under the existing `family_id` (`role = 'co_parent'`) |
| `POST /v1/family/device-pair` | Parent Session | Registers Student/Regular-Adult `devicePubKey`; returns E2E `familySyncKey` wrapper ONLY to paired family/regular-adult devices (**never** to Temporary Guests) |
| `POST /v1/passes/gate-pin` & `gate-pin-verify` | Paired Adult / Student | Optional online-only 6-digit single-use gate PIN (2-min TTL) when Student's camera is damaged |
| `POST /v1/guest/create` & `POST /v1/guest/claim` | Parent / Guest (`claim` atomic) | Stores `guest_claims` hash + First-Claim Lock; triggers Parent push alert |
| `POST /v1/passes/revoke` | Parent Session | Writes `revocations` + pushes silent sync hint |
| `POST /v1/events/pickup` & `GET /v1/sync` | Paired `devicePubKey` signed req | Stores E2E encrypted receipt (`familySyncKey` AES-GCM); triggers RFC 8291/8292 Web Push carrying the encrypted payload so Parent's `sw.js` decrypts `adultName` + Cairo time from `IndexedDB` locally for `showNotification()` (with generic fallback if key unavailable) |
| `POST /v1/push/subscribe` | Parent Session | Saves `PushSubscription` (`endpoint`, `p256dh`, `auth`) in D1 |
| `GET /v1/license` | Session or Paired `devicePubKey` | Mints fresh `Ed25519`-signed offline `licenseToken` from authoritative `families` row |
| `POST /v1/billing/checkout` | Parent Session + `Idempotency-Key` | Calls EasyKash `DirectPay V1` server-side (`19900` piastres); returns `redirectUrl` |
| `POST /v1/billing/easykash-callback` | **EasyKash HMAC Signature** | Verifies signature over P0-confirmed field order + amount + currency; idempotent `paid` update |
| `POST /v1/leads/partner-call` | Public (rate-limited + honeypot/Turnstile) | Persists `become-a-partner-school.html` call request into `partner_leads` |

**Direct-Origin, CORS & CSP Rules:**
- Strict CORS allowlist matching exact production/staging Pages origin (`https://wssalny.com` / `https://*.pages.dev` in staging only).
- Worker secrets (`WEBAUTHN_RP_ID`, `LICENSE_SIGNING_PRIV`, `VAPID_PRIV`, `EASYKASH_API_KEY`, `EASYKASH_HMAC_SECRET`, `SESSION_HMAC_SECRET`) stored **only** via `wrangler secret put`—never in `wrangler.toml` or client JS.
- PWA served with strict `Content-Security-Policy` (`default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' https://<worker-origin>`).

---

## 8. Contract Red-Team Audit (`PLAN_CREATION_PLAYBOOK.md` §7.2)

| Red-Team Question | Contract Answer / Control |
|---|---|
| Can a browser submit a price, trial end, or payment outcome the server trusts? | **No.** `19900` piastres is hardcoded server-side; trial/paid dates live in D1; client uses an `Ed25519`-signed `licenseToken` minted only by Worker. |
| Can a visible "Approved" screen occur without valid authorization? | **No.** Green `#00D678` screen opens **only** after all 6 offline cryptographic + expiry + revocation + `(passId, slot)` checks return `true`. |
| Can duplicate checkout taps, callback retries, or offline receipt retries duplicate state/subscriptions? | **No.** `Idempotency-Key` on checkout, `UNIQUE(provider_ref)` + atomic `status IN ('pending','expired') AND provider_ref IS NULL` guard on EasyKash callback (verified `changes === 1` so duplicate webhooks never double-credit 30 days), and `PK(evt_id)` on pickup receipts. |
| Can an old/stale UI overwrite a newer Parent revocation? | **No.** `revocations` table is append/monotonic (`revoked_at`); once revoked, a pass never re-activates. |
| Can a guest link be forwarded to another phone? | **Mitigated.** First-Claim Lock binds `claimed_device_pub` atomically in D1 + optional 4-digit PIN + instant Parent push notification. *(Honest physical edge case: if guest's *own* phone is physically handed to someone else, that's out of software scope—same as Blueprint §11).* |
| Can an EasyKash redirect (`?status=PAID`) be mistaken for verified payment? | **No.** Redirect page shows `"Processing / Awaiting Confirmation"` and polls `GET /v1/license`; **only** the HMAC-verified server callback updates `paid_until`. |
| Can Passkeys break when moving from `*.pages.dev` to custom domain? | **Caught!** WebAuthn `rpID` is domain-bound. Production launch of real user Passkeys is **gated on custom domain binding (`P0/Deploy`)** so `rpID` never changes post-launch. |
| Can a missing env secret fail permissive/free? | **No.** Startup/request validation fails closed (`503 CONFIG_MISSING`) if `LICENSE_SIGNING_PRIV`, `EASYKASH_HMAC_SECRET`, or `VAPID_PRIV` is missing when needed. |
| Can backup restore D1 data & keys cleanly? | Addressed in **Chunk C** (D1 Time Travel + encrypted logical export/restore drill + `LICENSE_SIGNING_PRIV` / `VAPID_PRIV` key continuity!). |

---
*Contract audited across Chunks B–E and verified ready for `P0`–`P9` execution.*
