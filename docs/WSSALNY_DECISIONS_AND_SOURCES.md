# Wssalny — Decision, Source, Risk & Verification Ledger

> **Status:** Audited & Ready (`Chunks A–F` complete under `PLAN_CREATION_PLAYBOOK.md` v1.0).
> **Scope:** Full production plan for Wssalny (Bilingual AR/EN Web App + Vintage Arabic Landing Website + Minimal Always-Free Cloudflare Edge + EasyKash Subscription).

---

## 1. Discovery Fact Table (Chunk A — Verified From Repo & Live Commands)

| # | Fact | Evidence Location / Command | Confidence | Relevance | Status |
|---|---|---|---|---|---|
| F1 | Branch is `arena/129fbc3d-wssalny`; local sandbox `HEAD` started at `d70a453` behind `origin/main` (`a634cae`, PR #19) and `origin/arena/129fbc3d-wssalny` (`9ce5071`), with working-tree files matching `9ce5071` | `git status`, `git fetch origin`, `git log -n 8 origin/main` | Verified | Must align onto `origin/arena/129fbc3d-wssalny` before final commit/PR | Operational rule |
| F2 | Active website consists of `site/index.html` (48,978 B), `site/become-a-partner-school.html` (36,422 B), `site/assets/wssalny-images.js` (640,971 B), `site/favicon.svg` (281 B), deployed via `.github/workflows/deploy-pages.yml` (`path: site`) | `ls -la site`, `.github/workflows/deploy-pages.yml` | Verified | Existing English marketing site + partner page must be preserved/localized without breaking existing layout/tests | Locked baseline |
| F3 | Static checks (`[1/4]`–`[3/4]`) pass in `./scripts/verify.sh`; `[4/4]` Playwright Chromium check skipped here because `/tmp/chromium` is absent in this sandbox | `bash scripts/verify.sh` | Verified | Any new verification scripts/guards must run deterministically in CI & local sandbox; browser suite needs Chromium path check | Verified constraint |
| F4 | `site/index.html` `#qr` renders a deterministic pseudo-random SVG (`function qr(seed)`), and the Family plan button calls `showToast('Start your 30-day free trial in the Wssalny app')` | `site/index.html` lines 264, 290–292 | Verified | Current landing page has **zero** real QR cryptography or account creation; must not be mistaken for live auth | Mock boundary |
| F5 | `site/become-a-partner-school.html` `#callForm` saves submissions ONLY to `localStorage.setItem('wssalny_partner_call_request', ...)` and displays `"Sales call request saved"` | `site/become-a-partner-school.html` lines 369–383 | Verified | Currently **local-only** with zero backend persistence; violates Rule 4 if left looking like a live submitted lead without real backend or clear local-save behavior | Gap to resolve |
| F6 | `README.md` still contains stale copy (`# Wssalny concept demo`, `Static English-language product concept...`) contradicting GAP-008 cleanup | `README.md` lines 1–5 | Verified | Cross-doc contradiction to fix during plan/implementation | Tracked gap |
| F7 | Product rules in `docs/MASTER_PROJECT_BLUEPRINT.md`: 30-day family trial -> EGP 199/mo; Student scans Adult's changing QR; Green screen = app authentication result (not physical handover); Second parent = equal admin; Regular pickup people see history; Temporary guest sees ONLY own pass; Indefinite pickup history, no GPS tracking; AR + EN RTL | `docs/MASTER_PROJECT_BLUEPRINT.md` §§ 1–8 | Verified | Core product invariants | Locked rules |
| F8 | Owner vision decisions confirmed in session: (1) 95% Offline Single-File PWA + Cloudflare Pages/Workers/D1 ($0/mo); (2) 30s Authenticator-style changing QR; (3) Zero school portals/accounts/hardware in app code; (4) Mobile-number login + Passkeys + First-Claim Guest Lock (+ optional 4-digit PIN); (5) EasyKash gateway (no CR, supports InstaPay) for EGP 199/mo; (6) Bold vintage Arabic website (`Rakkas`/`Lalezar`); (7) Custom domain & live provider binding in Deploy Phase | Session user selections & custom responses | Verified | Defines architecture, exclusions, and phased rollout | Locked vision (with P0 provider checks) |
| F9 | Project rules require: checklists in `_working_docs/thinking/`, single-source-of-truth libraries, no duplicated rules, break-testing every automated guard, and updating `_working_docs/{AUDIT_AND_TODO,IMPLEMENTATION_LOG,CHANGELOG}.md` | `_working_docs/rules/*.md` | Verified | Governs all implementation & documentation phases | Locked governance |

---

## 2. Atomic Requirements & Classification Table (Chunk A)

| ID | Requirement (Explicit or Implied) | Classification | Notes / Owner |
|---|---|---|---|
| **R-01** | **Web PWA (95% Offline Core):** Single-file / offline-first PWA on Cloudflare Pages; works offline at school gate once installed/cached (`Service Worker` + `IndexedDB`) | **Locked** | Follows `OTA_SHELL_APP_ARCHITECTURE_PLAYBOOK.md` + `LOGO_CONSTRUCTION_ANIMATION_PLAYBOOK.md` splash |
| **R-02** | **Minimal Free Cloudflare Edge ($0/mo):** Cloudflare Workers + D1 SQLite used ONLY for Passkey/device registry, First-Claim Guest Lock, encrypted revocation/sync, Web Push (VAPID), and 30-day trial / EasyKash license issuance | **Locked** | Never sleeps; hard-capped free tier |
| **R-03** | **Zero School Code:** Zero school accounts, zero school admin dashboards, zero school gate hardware in code; schools only visually check Student's green screen | **Locked** | Explicitly excluded by owner |
| **R-04** | **Parent & Co-Parent Accounts (`010/011/012/015` + Passkeys):** Egyptian mobile number registration + WebAuthn Passkey (`FaceID`/Fingerprint) + non-extractable `Ed25519` (or `ECDSA P-256` fallback) family signing key in `IndexedDB` | **Locked** | Zero-SIM $0 auth; Co-Parent added via face-to-face QR/pair link with equal admin rights |
| **R-05** | **Student Face-to-Face Pairing & Offline Gate Scanner:** Student pairs phone once via Parent Pairing QR; scans adult QR completely offline using `zxing-wasm` Web Worker + optional native `BarcodeDetector`; displays full-viewport `#00D678` Green Approved Screen with adult's name | **Locked** | Offline fallback: paste `WS1` text / pick QR image; optional online 6-digit gate PIN via Worker |
| **R-06** | **30-Second Authenticator-Style Changing QR:** Adult/Guest pass rotates every 30s (`slot = Math.floor(utc / 30000)`); signed with ephemeral adult key (`adultPub` signed by Parent); Student verifies signature + `[slot-1..slot+1]` + anti-replay `(passId, slot)` offline | **Locked** | No shared TOTP secret stored on Student's phone |
| **R-07** | **Regular Pickup Persons (Drivers / Relatives):** Continuing pass with optional recurring schedule/windows, 30s changing QR, ability to view allowed pickup event history, instant edit/revoke by either parent | **Locked** | Synced via Worker when online |
| **R-08** | **Temporary Guest Links (`#guest=...` + First-Claim Device Lock):** Time-limited (`once`, `1d`, `7d`, `30d`) WhatsApp-shareable URL; guest opens in mobile browser with zero install; First-Claim Lock binds pass in D1 to guest's browser key + optional 4-digit PIN + Parent push alert; guest sees ONLY their own pass & result | **Locked** | Blocks link forwarding to a 2nd device |
| **R-09** | **Pickup Notifications & Event History:** Student approval records event (`adultName`, `studentName`, `passId`, `approvedAt`) locally + queues Worker outbox → sends **Web Push (VAPID)** to Primary Parent Home Screen PWA (with iOS *Add to Home Screen* onboarding + 1-tap WhatsApp fallback if offline). Indefinite retention; no GPS tracking | **Locked (P0.3 Legal Block)** | Export + `DELETE /v1/family` offboarding locked in Contract §6/Operations; AR/EN Privacy Policy approval gated at `P0.3` (`RISK-07`) |
| **R-10** | **30-Day Free Trial & EGP 199/mo Subscription via EasyKash:** New family receives 30-day server-tracked trial from signup; after expiry, core pass-issuing/scanning locks until paid via **EasyKash** (`InstaPay`, Wallets, Meeza, Cards, Fawry) → webhook issues **`Ed25519`-signed 30-day Offline License** | **Locked (P0 Blocked for Live)** | EasyKash exact API signature/canonicalization, InstaPay live fee, and individual KYC acceptance **Blocked on P0 doc/account verification** |
| **R-11** | **Bilingual AR / EN App + Bold Vintage Arabic Website:** Web app supports Arabic (RTL) & English (LTR); landing website gets an Arabic vintage edition (`Rakkas` / `Lalezar` + dark emerald `#0A0F0D`/`#00D678` palette, self-hosted SIL OFL fonts) | **Locked** | Preserves existing English site (`site/index.html`) |
| **R-12** | **Lead Form Honesty (`become-a-partner-school.html`) & `README.md` Sync:** Partner school call modal must not pretend local `localStorage` is a live server submission; either wire to D1 `leads` endpoint or label/deliver honestly. Update stale `README.md` | **Locked** | Enforces Rule 4 ("No fake completeness") |
| **R-13** | **Deploy Phase Custom Domain + Backup/Restore/Recovery:** Custom domain binding, DNS, production secrets, EasyKash live keys, D1 backup/export & restore drill | **Locked (Deploy Phase)** | Dev/staging uses `*.pages.dev` / `*.workers.dev` first |

---

## 3. Explicit Exclusions ("Must Not Build")

- **NO** school admin portal, school login, teacher/gate-guard app, or school gate hardware.
- **NO** continuous background GPS or post-pickup route tracking.
- **NO** paid SMS OTP providers, Firebase Blaze/Functions, or Supabase free-tier databases (7-day pause risk).
- **NO** client-trusted trial dates, payment redirects, or client-computed subscription statuses.
- **NO** unpinned remote CDNs (Google Fonts CDN, external unpkg WASM/JS) inside the offline PWA runtime.
- **NO** claims of legal custody adjudication, verified physical identity, or guaranteed school release.

---

## 4. Current Runtime / Mock / Local-Data Boundary Audit (Chunk A)

| Surface | Current State | Mock / Local-Only Boundary | Required Plan Action |
|---|---|---|---|
| `site/index.html` (`#qr`) | Animated 21x21 seeded pseudo-random SVG | Decorative landing graphic only | Keep on landing page; never reuse `qr(seed)` in the production app (use real ISO 18004 QR encoder + signed 30s payload) |
| `site/index.html` (`Start 30-day free trial`) | `<button onclick="showToast(...)">` | Placeholder toast; no app URL yet | Wire CTA to launch the real Wssalny Web App route (`/app/` or app subdomain) once app is built & live |
| `site/become-a-partner-school.html` (`#callForm`) | Writes to `localStorage` only + shows `"Sales call request saved"` | Local browser only; founder never receives the lead | Wire to Cloudflare Worker `POST /v1/leads/partner-call` (stored in D1 + optional alert) OR disclose local-draft/WhatsApp send before launch |
| `README.md` | Claims "Static English-language product concept" | Stale metadata from before GAP-008 | Update to match actual repository & live product state |
| `docs/MASTER_PROJECT_BLUEPRINT.md` | Documents open items in §11 | Blueprint baseline | Cross-reference resolved items in our Contract while keeping legal/school-release disclaimers intact |

---

## 5. Official Source Ledger (Chunk C — Verified Dec 2026)

| Source / Date Checked | Fact Learned | Decision It Supports | Implementation Consequence | Re-Check Trigger |
|---|---|---|---|---|
| **Cloudflare Workers & D1 Pricing/Limits** (`developers.cloudflare.com`, checked 2026-12-04) | Workers Free: 100k req/day, 10ms CPU, static Pages bandwidth unlimited, never pauses. D1 Free: 500 MB/DB, 5M reads/day, 100k writes/day, 10 DBs, fails closed at cap (resets 00:00 UTC) | Locked Cloudflare Pages + Workers + D1 $0/mo edge | Keep heavy QR/crypto/history 100% client-side; index every D1 `WHERE` column to avoid full scans hitting 5M reads | Before production launch & if D1 read/write utilization >50% |
| **Cloudflare D1 Time Travel & Export** (`developers.cloudflare.com/d1/reference/time-travel/`, checked 2026-12-04) | Free tier has always-on 7-day Time Travel (in-place restore with undo bookmark); `wrangler d1 export --remote` produces full SQL dump (blocks DB briefly, no virtual tables) | Backup & disaster recovery strategy | Never use SQLite virtual tables (FTS5) on D1; schedule off-peak export + isolated restore drill onto staging DB | Before P3 schema freeze & before P9 launch |
| **Cloudflare Turnstile Plans** (`developers.cloudflare.com/turnstile/plans/`, checked 2026-12-04) | Free plan allows 20 widgets, unlimited bot challenges, WCAG 2.2 AAA | Abuse protection on public auth/lead endpoints | Attach Turnstile verification on `/v1/leads/partner-call` and `/v1/auth/register-options` | Before enabling public endpoints |
| **Web Push VAPID on Workers & iOS PWA** (`atyantik.com`, `docs.ntfy.sh`, checked 2026-12-04) | RFC 8291/8292 (`aes128gcm` + ES256 VAPID JWT) runs via `crypto.subtle` + `fetch()` without Node `web-push`. iOS 16.4+/18.4+ requires manual *Add to Home Screen* + `userVisibleOnly: true`; `404/410` means prune subscription | Lock-screen Parent notifications at $0 | Implement pure WebCrypto VAPID sender + explicit iOS *Add to Home Screen* setup guide; prune on `404/410`; keep 1-tap WhatsApp fallback | On iOS major releases & before P6 |
| **SimpleWebAuthn on Workers** (`toolchew.com`, `zenn.dev`, checked 2026-12-04) | `@simplewebauthn/server` v8–v13+ runs natively on Workers WebCrypto; Passkeys bind permanently to `rpID` domain | Zero-SIM Parent mobile-number login | Store `WEBAUTHN_RP_ID` via env config; **do not onboard real production users on `*.pages.dev` before custom domain is bound** | At P0 / Deploy domain cutover |
| **WebCrypto Ed25519 Baseline & IDB Keys** (`blogs.igalia.com`, `developer.chrome.com`, checked 2026-12-04) | `Ed25519` Baseline May 2025 (Chrome 137+, Safari 17+, Firefox 129+); `extractable: false` keys persist in `IndexedDB` via structured clone; `ECDSA P-256` works on older devices | Offline 30s QR signing & verification | Feature-detect `Ed25519` at runtime (`alg: 'Ed25519' | 'ES256'`) inside `keystore.js` | Before P2 crypto harness |
| **QR Decoding Benchmarks (`zxing-wasm` vs `jsQR`)** (`blairlabs/huia#471`, `scanbot.io`, checked 2026-12-04) | `BarcodeDetector` unsupported on iOS Safari/Firefox; `jsQR` (abandoned 2021) got 19.5% decode on door lighting; self-hosted `zxing-wasm/reader` (~427 KB gz) got 70–100% in ~10 ms in a Web Worker | Student Gate Scanner engine | Self-host `zxing_reader.wasm` inside Service Worker precache + Blob Web Worker; optional `BarcodeDetector` fast path; stop camera tracks on `visibilitychange` | Before P5 scanner build |
| **EasyKash Freelancer Gateway & DirectPay V1** (`easykash.net`, `daliva.ai`, `hackmd.io/@fawaz404dev`, `Cofa12/Payment-validator`, checked 2026-12-04) | Accepts freelancers (National ID, no CR), $0 setup/monthly, supports InstaPay/Wallets/Cards/Meeza/Fawry, min payout EGP 500 weekly. DirectPay V1 redirect is untrusted; **callback signed field list differs per merchant profile** | Automated EGP 199/mo subscription | **P0 HARD STOP before live billing:** confirm exact `EasyKash` merchant contract, InstaPay enablement, fee %, sandbox creds, and exact `signatureHash` field concatenation list from official EasyKash docs/support | **P0 Gate** + integration day |
| **Secure Contexts (MDN)** (`developer.mozilla.org`, checked 2026-12-04) | `getUserMedia`, `crypto.subtle`, and `serviceWorker` are disabled on non-HTTPS LAN `http://` | Hosting & local dev policy | Serve local dev via `localhost` or HTTPS tunnel; production strictly HTTPS with HSTS | Before P1 setup |
| **Arabic Vintage Display Fonts (SIL OFL 1.1)** (`openarabic.org`, `mohamedmetwally.art`, checked 2026-12-04) | `Rakkas`, `Lalezar`, `Reem Kufi`, `Aref Ruqaa`, `Fustat` are SIL OFL 1.1 free for commercial self-hosting | Bold vintage Arabic landing website | Bundle subset WOFF2 files directly in `site/assets/fonts/` (no Google Fonts CDN dependency) | Before P8 Arabic website build |

---

## 6. Operations, Security, Backup & Offboarding Model (Chunk C)

1. **Backup & Restore:**
   - Automatic D1 7-day Time Travel always active.
   - Scheduled/manual `wrangler d1 export wssalny-prod --remote --output=backup-YYYYMMDD.sql` stored encrypted outside Cloudflare.
   - **Restore Proof Requirement:** Before launch (`P9`), import a real dump into a separate staging D1 database (`wssalny-staging-restore`), run schema + integrity + login + license checks against it, and record evidence.
2. **Secret & Key Continuity:**
   - `LICENSE_SIGNING_PRIV` (`Ed25519`, tagged with `kid: "k1"`), `VAPID_PRIV`, `SESSION_HMAC_SECRET`, `EASYKASH_API_KEY`, `EASYKASH_HMAC_SECRET` stored ONLY via `wrangler secret put` + encrypted founder offline backup.
   - Rotating `LICENSE_SIGNING_PRIV` keeps `k1` public key embedded in PWA alongside `k2` for 30 days so active offline licenses never break.
3. **Minor-Data Privacy, Retention & Offboarding (`MASTER_PROJECT_BLUEPRINT.md` §8 & §11):**
   - Signup requires explicit bilingual consent notice explaining: (a) indefinite local/encrypted pickup log retention, (b) lock-screen notifications show adult name + time, (c) zero GPS tracking, (d) app admin status ≠ legal custody, (e) green screen ≠ physical handover proof.
   - **Data Export & Family Offboarding (`DELETE /v1/family`):** Primary or Co-Parent can export full decrypted pickup history JSON/CSV client-side and permanently delete the family in D1 (cascading `users`, `passkeys`, `device_grants`, `guest_claims`, `revocations`, `sync_events`, `push_subscriptions`; anonymizing `billing_orders` to `family_id = 'deleted'` for accounting without personal phone/names). Subsequent sync/license refreshes immediately return `401 FAMILY_DELETED`.
4. **Failure, Retry & Degraded Mode:**
   - **Offline at gate:** QR scan, verification, green screen, and `sync_outbox` queueing keep working with zero internet as long as `licenseToken.exp > now`.
   - **EasyKash outage / callback delay:** Redirect URL polls `GET /v1/license` with backoff; callback handler handles duplicate retries idempotently; unresolved orders appear in a read-only reconciliation lookup by `customerRef`.
   - **D1 daily quota alert:** Alert founder at 70% daily reads/writes; cache `GET /v1/license` client-side cleanly so phones don't poll unnecessarily.

---

## 7. Risk & Gap Register (Chunk C)

| ID | Risk / Gap | Impact | Owner | Decision | Evidence Required |
|---|---|---|---|---|---|
| **RISK-01** | EasyKash signed webhook field order & InstaPay enablement for non-CR Egyptian National ID accounts varies by merchant contract | **High** (could break webhook verification or miss InstaPay method) | Founder + Implementer | **P0 BLOCK** before live billing | Written EasyKash onboarding approval + exact sandbox/live API field order & fee quote |
| **RISK-02** | WebAuthn Passkeys created on `*.pages.dev` will NOT work once custom domain (`wssalny.com`) is attached (`rpID` mismatch) | **High** (locks out beta parents on cutover) | Founder + Implementer | **Mitigate / Gate** | Custom domain bound BEFORE opening production registration; staging clearly marked non-prod |
| **RISK-03** | iOS Safari blocks Web Push unless user manually taps Share → *Add to Home Screen* | **Medium** (parents expecting push in raw Safari tab miss alerts) | Implementer | **Mitigate** | Guided AR/EN *Add to Home Screen* wizard + 1-tap WhatsApp fallback |
| **RISK-04** | Parent loses phone & Passkey | **Medium** (family locked out of admin console) | Implementer | **Mitigate** | Require ≥1 recovery path at setup (Co-Parent admin OR printable/offline 12-word Recovery Key wrapped in `IndexedDB` setup) |
| **RISK-05** | `become-a-partner-school.html` saves leads only to `localStorage` | **Medium** (lost real partner inquiries) | Implementer | **Fix in P7/P8** | Wire to `POST /v1/leads/partner-call` + Turnstile + D1 `partner_leads` |
| **RISK-06** | `README.md` still states "Static English-language product concept" | **Low** (doc contradiction) | Implementer | **Fix in P8/P9** | Reconcile `README.md` with live product state |
| **RISK-07** | Legal/privacy review for indefinite retention of minors' pickup events in Egypt | **High** (compliance/trust) | Founder / Legal | **P0 BLOCK** before public launch | Founder-approved AR/EN Privacy Policy & Terms published on site |

---
*Ledger audited across Chunks A–F (`PLAN_CREATION_PLAYBOOK.md` v1.0) and verified consistent with Execution Plan and System Contract.*

