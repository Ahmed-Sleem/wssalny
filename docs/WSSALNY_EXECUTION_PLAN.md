# Wssalny — Permanent Execution Plan (`PLAN_CREATION_PLAYBOOK.md`)

> **Status:** Audited & Ready for Execution (`Chunks A–F` complete under `PLAN_CREATION_PLAYBOOK.md` v1.0).
> **Rule:** **Plan before implementation.** Do not provision Cloudflare/EasyKash credentials, databases, or production code until P0 gates for the target phase are verified.

---

## 1. Product Identity & Scope

- **Product:** **Wssalny** — an Egypt-focused student pickup authorization & parent notification web service (`site/` marketing website + `/app` offline-first PWA + minimal Cloudflare Worker/D1 edge).
- **What it IS:**
  - A **95% offline-capable PWA** where Primary & Co-Parents issue passes, authorized adults display a **30-second changing QR**, temporary guests open a **phone-locked `#guest=` link** in any mobile browser, and the **Student's phone** scans & verifies offline at the school gate to display a full-screen **`#00D678` Green Approved Screen** + notify the primary parent.
  - Backed by a **minimal, always-free Cloudflare Edge** (`Pages` + `Worker` + `D1 SQLite`) used strictly for Passkey/device registration, First-Claim Guest Locking, encrypted family sync/revocation, Web Push (`VAPID`), and 30-day Trial / **EasyKash** (`EGP 199/mo`) offline-signed licensing.
  - Includes a **Bold Vintage Arabic** edition of the marketing website (`Rakkas` / `Lalezar` + dark emerald palette) alongside the existing English site.
- **What it IS NOT (Hard Exclusions):**
  - **Zero school accounts, portals, dashboards, or school gate hardware** in the codebase.
  - **Not** a legal custody authority, physical ID verifier, or proof of physical child exit.
  - **No** continuous GPS/route tracking, **no** paid SMS OTP, and **no** client-trusted billing state.

---

## 2. Locked Vision & Architecture Decisions (Chunk A Baseline)

| Area | Locked Choice | Source / Rationale |
|---|---|---|
| **Client App** | Single-file-capable offline-first PWA (`Service Worker` + `IndexedDB` + `WebCrypto` + `zxing-wasm` Web Worker), bilingual AR (RTL) / EN (LTR) | Verified in `WSSALNY_WEB_ONPREM_ARCHITECTURE_STUDY.md` Parts 1–5; works without gate internet |
| **Edge / DB ($0/mo)** | Cloudflare Pages (unlimited static) + Cloudflare Workers (100k req/day) + D1 SQLite (5M reads/day, 100k writes/day, never sleeps) | Beats Supabase (7-day pause) & Firebase Spark (no Cloud Functions/SMS) |
| **Gate Crypto** | `Ed25519` (with `ECDSA P-256` fallback) non-extractable keys in `IndexedDB`; 30s rotating QR (`slot = floor(utc / 30000)`) signed by ephemeral adult key; local `(passId, slot)` replay cache | Zero shared secrets on Student phone; resistant to screenshot replay |
| **Auth & Guest Lock** | Egyptian mobile number (`010/011/012/015`) + **WebAuthn Passkeys** + face-to-face QR pairing; Guest URL `#guest=` protected by **First-Claim Device Lock** (+ optional 4-digit PIN) + Parent push alert | $0 cost, zero dedicated WhatsApp SIM, works in Safari & Chrome |
| **Billing (EGP 199/mo)** | 30-day server-tracked trial → **EasyKash** (freelancer/National ID, $0 setup/monthly, supports InstaPay + Wallets + Meeza + Cards + Fawry) → `Ed25519`-signed 30-day offline license | Automated webhook activation; zero-trust client state |
| **Arabic Website** | Bold vintage Egyptian poster Arabic display typography (`Rakkas` / `Lalezar` + clean Arabic body font, self-hosted SIL OFL 1.1) matching dark emerald & neon green theme | Owner requirement; deploy custom domain in Deploy Phase |

---

## 3. Phase Dependency Map (Chunk D)

```text
[P0 Owner Evidence & Hard Stops] ──(P0.1 unblocks P1–P6; P0.2+P0.3 unblock P7/P9)
        │
        ▼
[P1 Foundation, Shared Theme/i18n Lib & Verify Harness]
        │
        ├──────────────────────────────────────┐
        ▼                                      ▼
[P2 Offline Crypto & 30s QR Engine]    [P3 D1 Schema, Migrations & Restore]
        │                                      │
        │                                      ▼
        │                              [P4 Passkey Identity & Security Envelope]
        └──────────────────┬───────────────────┘
                           ▼
[P5 Offline PWA Shell, Student Gate Scanner & Green Screen + Parent/Driver Core]
                           │
                           ▼
[P6 Encrypted Sync, Revocation, First-Claim Guest Links & Web Push (VAPID)]
                           │
                           ▼
[P7 30-Day Trial License & EasyKash Automated Subscription (EGP 199/mo)]
                           │
                           ▼
[P8 Bold Vintage Arabic Website, Partner Lead API & Site/App Integration]
                           │
                           ▼
[P9 Deploy Cutover: Custom Domain/rpID, Live Secrets, Restore Drill & Field UAT]
```

---

## 4. Requirement-to-Phase Traceability Matrix

| Requirement | Primary Owning Phase | Verification / Release Phase |
|---|---|---|
| **R-01** (95% Offline Single-File PWA) | P1, P5 | P5, P9 |
| **R-02** (Free Cloudflare Pages/Workers/D1) | P1, P3 | P3, P9 |
| **R-03** (Zero School Code / Portals) | All (guarded in P1/P8) | P1, P9 |
| **R-04** (Mobile + Passkeys + Recovery) | P4 | P4, P9 |
| **R-05** (Student QR Scanner + `#00D678` Green Screen) | P2, P5 | P5, P9 |
| **R-06** (30s Authenticator-Style Rotating QR) | P2, P5 | P2, P5, P9 |
| **R-07** (Regular Pickup Persons + Revoke) | P5, P6 | P6, P9 |
| **R-08** (`#guest=...` + First-Claim Device Lock + PIN) | P6 | P6, P9 |
| **R-09** (Web Push VAPID + iOS A2HS + History) | P6 | P6, P9 |
| **R-10** (30d Trial + EasyKash EGP 199/mo License) | P0, P7 | P7, P9 |
| **R-11** (Bilingual AR/EN App + Vintage Arabic Site) | P1, P8 | P8, P9 |
| **R-12** (Lead Form Honesty + `README.md` Sync) | P8 | P8, P9 |
| **R-13** (Custom Domain, `rpID`, Backups & Launch) | P0, P3, P9 | P9 |

---

## 5. Mandatory Phase Cards (`P0` – `P9`)

### P0 — Owner Evidence & Hard-Stop Gates

**Purpose:** Gather irreversible business, provider, domain, and legal inputs before live user data, Passkeys, or real billing are enabled.

**Entry gate:** Vision locked by owner; planning chunks A–F audited.
**Required reread:** `docs/MASTER_PROJECT_BLUEPRINT.md` §§ 8–11, `docs/WSSALNY_SYSTEM_CONTRACT.md` §1 & §8, `docs/WSSALNY_DECISIONS_AND_SOURCES.md` §5 & §7.

**Build only:**
- Zero code. Obtain and record written evidence for:
  1. **P0.1 (Unblocks P1–P6):** Confirm Cloudflare free account creation (`Pages`, `Workers`, `D1`, `Turnstile`) and planned production domain name (required before production Passkey `rpID` launch in `P9`).
  2. **P0.2 (Unblocks P7 live billing):** Apply for **EasyKash** individual/freelancer account (Egyptian National ID), obtain sandbox credentials, written fee quote, confirmation that **InstaPay** is enabled on the account, and the **exact signed callback field list & order** (`signatureHash`).
  3. **P0.3 (Unblocks P9 public launch):** Founder/legal approval of Arabic & English Privacy Policy, Terms of Service, indefinite minor-event retention disclosure, and account-deletion rules.

**Must not build:**
- No infrastructure provisioning, no fake EasyKash keys, no live payment buttons, and no production user signups on `*.pages.dev`.

**Automated proof:**
- Planning guard checks P0 blocker status in `docs/WSSALNY_DECISIONS_AND_SOURCES.md` before `P7`/`P9`.

**Manual proof:**
- Environment/Actor: Founder + EasyKash Onboarding / Cloudflare Dashboard.
- Steps: Record sandbox creds in local `.env.example` (placeholders only), verify EasyKash email/docs confirming signed field list and InstaPay method, store domain + legal text path.
- Expected result: All 3 P0 evidence items logged with date & owner in `docs/WSSALNY_DECISIONS_AND_SOURCES.md`.

**Exit gate and permanent record:**
- Owner signs off P0.1 (to start P1–P6) and P0.2/P0.3 (to unlock P7 live & P9); update `_working_docs/AUDIT_AND_TODO.md` & `IMPLEMENTATION_LOG.md`.

---

### P1 — Foundation, Shared Design/i18n Libraries & Verification Harness

**Purpose:** Establish the clean codebase structure, single-source-of-truth tokens/i18n/error modules, and automated guards so zero logic or styling is duplicated across `site/`, `app/`, and `worker/`.

**Entry gate:** P0.1 confirmed; planning docs audited (`Chunk F` complete).
**Required reread:** `_working_docs/rules/AGENT_RULES_SANITIZED_ACTIVE.md` §0.3, `avoid-over-generation-rules.md`, `scripts/verify.sh`, `docs/WSSALNY_SYSTEM_CONTRACT.md` §2.

**Build only:**
- Shared design token stylesheet (`shared/tokens.css`: `#0A0F0D`, `#00D678`, logical spacing, radii, typography).
- Shared domain constants & error formatter (`shared/protocol.js`: `EGP 19900`, `30_DAYS`, phone canonicalizer `normalizeEgyptPhone()`, error shape `{ ok, error, requestId }`).
- Bilingual dictionary loader (`app/src/i18n/{ar,en}.json`).
- Worker & PWA build scripts (`wrangler.toml` template with zero secrets, `scripts/build-app.mjs` single-file bundler) + extended `scripts/verify.sh` checking zero secret leaks, zero school-portal code, valid syntax, and single-source token usage.

**Must not build:**
- No D1 database writes, no authentication endpoints, no payment screens, and no school portals.

**Automated proof:**
- Unit tests on `normalizeEgyptPhone()` (valid `010/011/012/015`, `+20`, spaces vs rejected `013`, short, non-digits) + `./scripts/verify.sh` static/syntax/secret checks.

**Manual proof:**
- Environment: Local dev (`localhost`). Actor: Developer. Verify `wrangler dev` + static server start without errors and no external CDN calls appear in browser DevTools Network tab.

**Exit gate and permanent record:**
- Deliberately break `normalizeEgyptPhone()` and observe test failure; restore; update `_working_docs/*` and push branch.

---

### P2 — Offline Cryptography & 30-Second Rotating QR Engine

**Purpose:** Deliver the deterministic, fail-closed cryptographic core that enables 100% offline rotating QR generation (`30s` slot) and Student gate verification without server connectivity.

**Entry gate:** P1 complete and verified.
**Required reread:** `docs/WSSALNY_SYSTEM_CONTRACT.md` §3, §5.2, §6.3, `docs/WSSALNY_DECISIONS_AND_SOURCES.md` §5 (`WebCrypto` & `QR` entries).

**Build only:**
- `app/src/crypto/keystore.js`: Non-extractable `Ed25519` (with runtime `ECDSA P-256` fallback) keypair generation and `IndexedDB` persistence + `AES-GCM-256` `familySyncKey` wrapper.
- `app/src/crypto/pass-token.js`: Canonical pass signing (`parentSig`), `WS1` 30-second token creation (`slot = floor(utc / 30000)` + `adultSlotSig`), and 6-step fail-closed verifier (`verifyGateToken()`) including `±1` slot tolerance and `(passId, slot)` anti-replay store.
- `app/src/crypto/license-token.js`: `Ed25519` offline `licenseToken` verifier checking Worker public key (`kid` rotation-ready) and `exp`.

**Must not build:**
- No QR camera UI, no network APIs, no fake `qr(seed)` graphics.

**Automated proof:**
- Unit & negative test suite proving: valid `slot` passes; `slot - 1` and `slot + 1` pass; `slot - 2` and `slot + 2` fail; tampered `adultName` or `validUntil` fails; expired `licenseToken` fails; revoked `passId` fails; second scan of same `(passId, slot)` fails replay check; `ECDSA P-256` fallback passes.

**Manual proof:**
- Environment: Headless/real Safari & Chrome WebCrypto console check verifying `extractable === false` cannot be exported via `crypto.subtle.exportKey()` (throws `InvalidAccessError`).

**Exit gate and permanent record:**
- Deliberately skip signature check in `verifyGateToken()`, verify negative tests fail, restore, record evidence in `_working_docs/*`.

---

### P3 — Cloudflare D1 Schema, Migrations & Backup/Restore Invariants

**Purpose:** Create the authoritative D1 SQLite schema, transactional repository layer, and tested export/restore workflow.

**Entry gate:** P1 complete; `wrangler` authenticated locally (`dev` DB only).
**Required reread:** `docs/WSSALNY_SYSTEM_CONTRACT.md` §4–§6, `docs/WSSALNY_DECISIONS_AND_SOURCES.md` §5 (`D1 Time Travel & Export`) & §6.

**Build only:**
- `worker/migrations/0001_init.sql`: All 10 tables (`families`, `users`, `passkeys`, `device_grants`, `guest_claims`, `revocations`, `sync_events`, `push_subscriptions`, `billing_orders`, `partner_leads`) with foreign keys, `CHECK` constraints, `UNIQUE` indexes, and zero virtual tables.
- `worker/src/db/*.js`: Parameterized query helpers using explicit transactions/batches (`UNIQUE` conflict handling, atomic `guest_claims` first-claim update, atomic `billing_orders` pending→paid update).
- `scripts/db-backup-check.sh`: Automated `wrangler d1 export` + restore drill verification helper.

**Must not build:**
- No HTTP routes exposed publicly yet, no real user data, no Paymob/legacy gateway tables.

**Automated proof:**
- Local D1/Miniflare migration tests verifying: FK enforcement, duplicate `phone_e164` rejected, concurrent `guest_claims` updates succeed **exactly once** (`changes === 1` then `0`), duplicate `provider_ref` rejected, `(pending|expired) -> paid` runs at most once (`changes === 1`).

**Manual proof:**
- Environment: Dev Cloudflare D1 (`wssalny-dev`). Run `wrangler d1 export` and restore into `wssalny-dev-restore`, confirm table counts & `d1_migrations` match.

**Exit gate and permanent record:**
- Deliberately drop `UNIQUE(provider_ref)` or `WHERE status = 'pending'` in a test, watch concurrency test fail, restore, update `_working_docs/*`.

---

### P4 — Identity, WebAuthn Passkeys, Recovery & Security Envelope

**Purpose:** Implement zero-SIM Egyptian mobile-number accounts using `@simplewebauthn/server` Passkeys, session cookies, Family Recovery Key, and full Worker security middleware.

**Entry gate:** P2 & P3 complete.
**Required reread:** `docs/WSSALNY_SYSTEM_CONTRACT.md` §3, §7, §8, `docs/WSSALNY_DECISIONS_AND_SOURCES.md` §5 (`SimpleWebAuthn`, `Turnstile`).

**Build only:**
- Worker security envelope: strict CORS origin allowlist, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, strict JSON schema validator (`UNKNOWN_FIELD` rejection), rate-limiter, Turnstile verification helper, `HttpOnly; Secure; SameSite=Lax` HMAC session cookie middleware.
- Endpoints: `/v1/auth/register-options`, `/v1/auth/register-verify` (creates `families` with 30d trial + `users`), `/v1/auth/login-options`, `/v1/auth/login-verify`, `/v1/family/recovery-setup`, `/v1/family/recover`, `DELETE /v1/family` (offboarding cascade).
- Client auth flow (`app/src/auth/`) with Egyptian mobile input + WebAuthn ceremony + mandatory setup of Co-Parent OR offline 12-word Recovery Key.

**Must not build:**
- No SMS OTP, no WhatsApp Cloud API integration, no guest links or billing UI yet.

**Automated proof:**
- Contract/negative tests: wrong `rpID`/origin rejected; replay challenge rejected; unknown JSON fields rejected; unauthenticated `DELETE /v1/family` returns `401`; deleted family session & `/v1/license` immediately fail with `401 FAMILY_DELETED`.

**Manual proof:**
- Environment: Staging `*.pages.dev` HTTPS on real iPhone Safari & Android Chrome. Register `010...` with FaceID/Fingerprint Passkey, sign out, sign back in, and verify Co-Parent/Recovery Key restore works.

**Exit gate and permanent record:**
- Deliberately remove challenge single-use deletion and verify replay test fails; restore; update `_working_docs/*`.

---

### P5 — Offline PWA Shell, Student Gate Scanner (`#00D678`) & Parent/Driver Core

**Purpose:** Assemble the 95% offline bilingual AR/EN single-file PWA with Wssalny's architectural splash screen, Student `zxing-wasm` camera scanner, full-viewport Green Approved Screen, Parent Console, and Regular Adult 30s QR screen.

**Entry gate:** P2 & P4 complete.
**Required reread:** `docs/LOGO_CONSTRUCTION_ANIMATION_PLAYBOOK.md`, `docs/WSSALNY_SYSTEM_CONTRACT.md` §2 & §6.3, `docs/WSSALNY_WEB_ONPREM_ARCHITECTURE_STUDY.md` Parts 1 & 3.

**Build only:**
- `app/sw.js` & `manifest.webmanifest` + single-file bundler (`dist/app/index.html`) precaching self-hosted `zxing_reader.wasm`, icons, and UI with SHA-256 asset integrity.
- `#splash` preloader using `LOGO_CONSTRUCTION_ANIMATION_PLAYBOOK.md` (`>=1` cycle + asset-ready gate).
- **Parent Console:** Add Student, face-to-face Student/Co-Parent QR Pairing, Add/Edit Regular Drivers (`30s` QR), bilingual AR (RTL)/EN toggle, local pickup history + JSON/CSV export.
- **Regular Adult View:** High-contrast 30-second rotating QR + circular countdown ring + `Screen Wake Lock` (`navigator.wakeLock`).
- **Student Gate Mode:** Camera scanner (`zxing-wasm` Blob Web Worker + optional `BarcodeDetector` fast path + `visibilitychange` camera cleanup + offline `WS1` text-paste / QR-image-pick fallback and optional online 6-digit gate PIN), full-viewport `#00D678` **Green Approved Screen** with giant adult name + clear non-handover label, and Red Denied Screen.

**Must not build:**
- No school portal tabs, no GPS tracking, no fake notification successes without P6 sync/push.

**Automated proof:**
- Playwright multi-viewport tests (`12` viewports, AR RTL + EN LTR) + **offline airplane-mode Playwright route block** proving cached PWA loads, Driver QR rotates across 30s boundary, and Student verification renders `#00D678` Green Screen with synthetic camera/frame feed.

**Manual proof:**
- Environment: Staging HTTPS on real iPhone Safari + Android Chrome in **Airplane Mode**. Pair Student & Parent phones face-to-face, scan Driver's 30s QR outdoors in daylight, confirm <1s decode & green screen; confirm screenshot replay fails.

**Exit gate and permanent record:**
- Deliberately break Service Worker precache or offline scan verifier, observe failure, restore, update `_working_docs/*`.

---

### P6 — Encrypted Sync, Revocation, First-Claim Guest Links (`#guest=...`) & Web Push (`VAPID`)

**Purpose:** Wire the minimal Cloudflare Edge channels for cross-device encrypted pickup receipts, instant revocation, First-Claim Guest Links locked to one phone, and OS lock-screen Web Push.

**Entry gate:** P3, P4, P5 complete.
**Required reread:** `docs/WSSALNY_SYSTEM_CONTRACT.md` §5.1, §6.2, §7, `docs/WSSALNY_DECISIONS_AND_SOURCES.md` §5 (`Web Push VAPID & iOS PWA`).

**Build only:**
- **Guest Flow:** Parent `POST /v1/guest/create` (`once` / `1d` / `7d` / `30d`, target phone hash, optional 4-digit PIN, `sealed_key_blob`) → generates WhatsApp share link `#guest=...`; Guest minimal view (`app` locks out family history/tabs) → `POST /v1/guest/claim` atomic First-Claim Lock → unlocks offline 30s QR + triggers Parent push alert.
- **Encrypted Sync & Revocation:** `POST /v1/passes/revoke`, `POST /v1/events/pickup`, `GET /v1/sync` (all family payloads encrypted client-side with `familySyncKey` AES-GCM), plus `IndexedDB` `sync_outbox` retry when Student comes back online.
- **Web Push (`VAPID` RFC 8291/8292):** Pure-WebCrypto Worker sender (`POST /v1/push/subscribe`, automatic prune on `404/410`), Service Worker `push` + `notificationclick` handlers decrypting E2E pickup payload locally via `IndexedDB` `familySyncKey` to display `adultName` + event time (generic fallback if locked), iOS Safari *Add to Home Screen* guided onboarding wizard, and 1-tap WhatsApp confirmation fallback when Student is offline.

**Must not build:**
- No plaintext child/driver names stored in D1 `sync_events`; no silent background pushes on iOS (`userVisibleOnly: true` enforced).

**Automated proof:**
- Integration & concurrency tests: concurrent `guest/claim` from 2 devices succeeds once (`200`) and rejects 2nd (`409 ALREADY_CLAIMED_OTHER_DEVICE`); wrong PIN fails; wrong phone fails; revoked pass syncs to Student and rejects scan; duplicate `evt_id` outbox flush records 1 event & fires 1 push; `410` push response prunes subscription row.

**Manual proof:**
- Environment: Real iPhone Home Screen PWA (iOS 16.4+) + Android Chrome PWA. Student scans Adult QR → Primary Parent receives lock-screen push showing adult name + Cairo time; test Guest link on Phone A then forward to Phone B and confirm Phone B is blocked.

**Exit gate and permanent record:**
- Deliberately drop `WHERE claimed_device_pub IS NULL` in `guest/claim`, observe concurrency test fail, restore, update `_working_docs/*`.

---

### P7 — 30-Day Trial Gate & EasyKash Subscription Billing (`EGP 199/mo`)

**Purpose:** Enforce the authoritative 30-day free trial and automated **EasyKash** EGP 199/month renewal issuing `Ed25519`-signed 30-day offline licenses.

**Entry gate:** P0.2 EasyKash Sandbox/contract evidence verified; P4 & P6 complete.
**Required reread:** `docs/WSSALNY_SYSTEM_CONTRACT.md` §6.1, §6.4, §7, `docs/WSSALNY_DECISIONS_AND_SOURCES.md` §5 (`EasyKash`) & `RISK-01`.

**Build only:**
- Worker `GET /v1/license` minting `Ed25519`-signed `licenseToken` (`kid`, `familyId`, `tier: 'trial' | 'paid'`, `exp`).
- Client enforcement: App displays trial countdown, locks new pass creation & Student gate approvals cleanly once `exp` passes, and prompts 1-tap EasyKash checkout.
- `POST /v1/billing/checkout` (server-hardcoded `19900` piastres `'EGP'`, `Idempotency-Key`, calls EasyKash DirectPay V1) + `POST /v1/billing/easykash-callback` (verifies `HMAC` over P0-confirmed exact fields, checks `amount_piastres` & `'EGP'`, atomic `status IN ('pending','expired') AND provider_ref IS NULL -> paid` update so duplicate retries never double-credit and late Fawry/kiosk payments succeed) + redirect polling screen (`"Confirming payment..."` — never grants access from redirect URL!).

**Must not build:**
- No client-provided amounts/statuses, no live billing keys in repo, no Paymob/Kashier dead drivers.

**Automated proof:**
- Unit/contract/negative tests: forged `licenseToken` rejected; tampered `signatureHash` rejected (`403`); wrong amount (`100` vs `19900`) rejected; wrong currency rejected; duplicate `PAID` callback extends `paid_until` **only once**; redirect `?status=PAID` alone leaves family locked until callback arrives.

**Manual proof:**
- Environment: EasyKash Sandbox + Staging Worker. Complete full sandbox InstaPay/Card/Wallet checkout on mobile browser → verify webhook arrives, `paid_until` updates +30d, and Student phone refreshes `licenseToken` and resumes offline gate scanning.

**Exit gate and permanent record:**
- Deliberately trust `?status=PAID` redirect in test or bypass HMAC check, observe negative test fail, restore, update `_working_docs/*`.

---

### P8 — Bold Vintage Arabic Website, Partner Lead API & Site/App Integration

**Purpose:** Build the Bold Vintage Egyptian Poster Arabic edition of the marketing website (`Rakkas`/`Lalezar` + dark emerald palette), wire the real App launch CTA & Partner School lead form to Cloudflare D1, and bring `README.md` up to date.

**Entry gate:** P5 complete (app URL known); P4 Turnstile/rate-limit middleware ready.
**Required reread:** `site/index.html`, `site/become-a-partner-school.html`, `scripts/verify.sh`, `scripts/verify_browser.mjs`, `docs/WSSALNY_DECISIONS_AND_SOURCES.md` §4 & §5 (`Arabic Fonts`).

**Build only:**
- Bundle self-hosted SIL OFL 1.1 bold vintage Arabic WOFF2 fonts (`Rakkas` / `Lalezar` + readable Arabic body font) in `site/assets/fonts/`.
- Create Arabic landing & partner pages (`site/ar/index.html`, `site/ar/become-a-partner-school.html` + clean EN ↔ AR switcher) matching Wssalny's `#0A0F0D`/`#00D678` aesthetic and `<= 100svh` viewport rules.
- Wire `site/index.html` & `site/ar/index.html` `"Start 30-day free trial"` CTAs to the live `/app/` PWA URL.
- Wire `#callForm` on both EN & AR partner pages to a new Worker route `worker/src/routes/leads.js` (`POST /v1/leads/partner-call` + Turnstile + D1 `partner_leads` persistence + honest error/offline retry message instead of `localStorage`-only fake success); keep partner pages purely informational + call request (zero school portals/accounts).
- Update `README.md` to reflect real production product state (removing stale `concept demo` copy).

**Must not build:**
- No school login or school dashboard pages; no unpinned external Google Fonts CDN links.

**Automated proof:**
- Extend `scripts/verify.sh` + `scripts/verify_browser.mjs` to test BOTH English and Arabic RTL pages across all **12 viewports** (`docOX === 0`, `offsetH <= innerH`, zero console errors, splash cycle gate, lead form validation & real API mock/live status).

**Manual proof:**
- Environment: Staging HTTPS (`*.pages.dev` + Worker). Actor: Reviewer. Inspect desktop (`1365x768`) & mobile (`390x844`) screenshots for Arabic vintage typography, RTL mirroring, arrow/icon direction, and verify submitting `#callForm` creates a real `partner_leads` row in staging D1.

**Exit gate and permanent record:**
- Deliberately inject overflow or stale `concept/demo` word in AR/EN site, observe `./scripts/verify.sh` fail, restore, update `_working_docs/*`.

---

### P9 — Deploy Cutover, Custom Domain / `rpID` Binding, Restore Drill & Field Launch

**Purpose:** Safely cut over to the live custom domain, bind production secrets & EasyKash live credentials, verify D1 disaster recovery, and complete final launch UAT.

**Entry gate:** P0.2 & P0.3 signed off; P1–P8 all green.
**Required reread:** `docs/WSSALNY_SYSTEM_CONTRACT.md` §8, `docs/WSSALNY_DECISIONS_AND_SOURCES.md` §6 & §7 (`RISK-02`, `RISK-07`), `PLAN_CREATION_PLAYBOOK.md` §11 & §13.

**Build only:**
- Custom domain DNS + Cloudflare Pages & Worker routing (`wssalny.com` + `app`/`api`), updating `WEBAUTHN_RP_ID` & strict CORS allowlist to the final domain before allowing any real user Passkey registration.
- Provision production D1 (`wssalny-prod`), run migrations, set production secrets via `wrangler secret put` (`LICENSE_SIGNING_PRIV`, `VAPID_PRIV`, `SESSION_HMAC_SECRET`, `EASYKASH_API_KEY`, `EASYKASH_HMAC_SECRET`, `TURNSTILE_SECRET`), and back up signing keys offline.
- Publish Founder-approved AR & EN Privacy Policy / Terms pages.

**Must not build:**
- Zero new product features during cutover; zero staging test seeds or demo flags in `wssalny-prod`.

**Automated proof:**
- Production smoke verification (read-only health, `CSP`/`HSTS`/`CORS` headers, `wrangler d1 export wssalny-prod` → isolated restore into `wssalny-staging-restore` + automated DB integrity check, zero-secret scan).

**Manual proof:**
- Environment: Live `https://<custom-domain>` on real iPhone (iOS Home Screen PWA) & real Android Chrome. Execute full end-to-end field script:
  1. Parent signs up with `010...` + Passkey + Recovery Key;
  2. Pairs Student phone face-to-face;
  3. Parent issues Driver pass & Guest `#guest=...` link (confirm 2nd device blocked);
  4. Disconnect both phones (Airplane Mode) → Student scans 30s QR → `#00D678` Green Screen appears;
  5. Reconnect Student → Primary Parent lock-screen Web Push arrives with adult name & Cairo time;
  6. Execute real EGP 199 EasyKash transaction (or controlled live smoke test) → confirm `PAID` webhook updates `paid_until` + `licenseToken`;
  7. Execute family export + test account offboarding (`DELETE /v1/family`).

**Exit gate and permanent record:**
- Owner launch go/no-go decision + rollback playbook verified (D1 Time Travel bookmark noted before release); update `_working_docs/{AUDIT_AND_TODO,IMPLEMENTATION_LOG,CHANGELOG}.md` and commit/push release tag.

---
*Execution plan audited across Chunks A–F (`PLAN_CREATION_PLAYBOOK.md` v1.0) and verified ready to start at `P0`.*

