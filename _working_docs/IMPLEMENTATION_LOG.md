# Implementation Log

## GAP-001 — Clean rebuild from uploaded HTML with archive preserved
- **Files touched:** `site/index.html` (rebuilt cleanly from `site/archive/wssalny-uploaded-original.html`; `site/archive/` preserved intact).
- **Tests:** `./scripts/verify.sh` (`[1/4]` archive & structure check).
- **Verification output:** `Static HTML/JS checks passed.` and `ALL VERIFICATION CHECKS PASSED.`
- **Self-check:** Fully fixed, wired, and verified.

## GAP-002 — Intro hero character edit (boy only, all graphics preserved)
- **Files touched:** `site/index.html` (removed `.ch.c1` driver and `.ch.c3` mom from `.stg` and unused `.c1`/`.c3` CSS rules; kept `.ch.c2` student and all `.arch`, `.stk`, `.bm`, `.pa`, `.pb`, `.pc`, `.rpl`, `.dm` elements and `IMG` entries used by `#how`/`#details`).
- **Tests:** `./scripts/verify.sh` (`[2/4]` static hero check + `[4/4]` Playwright DOM check); break-tested by re-adding `data-i="driver"` and observing `Error: Hero must not contain driver character`.
- **Verification output:** `expected only ['student'] in hero` passed; break-test failed as expected.
- **Self-check:** Fully fixed, all other graphics and animations preserved.

## GAP-003 — Full responsive viewport-fit (`<= 100svh`) across all sections and screens
- **Files touched:** `site/index.html` (moved `.dm`/`.rpl` into `.sg-ft` layout row; viewport-bounded `svh`-based typography, stage sizing, grids, and section paddings across desktop `1920x1080`/`1440x900`, laptop `1365x768`/`1280x720`, tablet `1024x768`/`768x1024`, phone portrait `414x896`/`390x844`/`375x667`/`320x568`, and phone landscape `844x390`/`667x375`; fixed mobile `.bc` arrow/image layout and short-screen `#nav` clearance).
- **Tests:** `scripts/verify_browser.mjs` via `./scripts/verify.sh` + visual screenshot inspection (`desktop-1365x768`, `tablet-768x1024`, `phone-390x844`, `phone-320x568`, `phone-land-844x390`); break-tested by forcing `#details` `min-height: 2000px` and observing failure across all 12 viewports.
- **Verification output:** `Browser verification passed across all 12 viewports and interactive flows.` (`docOX=0`, `oy=0`, `ox=0`, `offsetH <= innerH` for all sections including open FAQ).
- **Self-check:** Fully fixed; all animations, hover transitions, overlay, step switcher, FAQ, and price counter verified working.

## GAP-004 — Centralized verification & break-testing
- **Files touched:** `scripts/verify.sh`, `scripts/verify_browser.mjs`.
- **Tests:** `./scripts/verify.sh` executed after final edits and after break/restore cycle.
- **Verification output:** `ALL VERIFICATION CHECKS PASSED.`
- **Self-check:** Both static and browser assertions observed failing when guarded behavior was broken and passing when restored.

## GAP-005 — Brand favicon creation & wiring
- **Files touched:** `site/favicon.svg`, `site/index.html`, `scripts/verify.sh`.
- **Tests:** Visual inspection of rendered `site/favicon.svg` + `./scripts/verify.sh` checking file presence and `<link rel="icon" type="image/svg+xml" href="favicon.svg">`.
- **Verification output:** `ALL VERIFICATION CHECKS PASSED.`
- **Self-check:** Favicon matches `.lg i` brand mark (`#00D678` rounded square with `#0b0f0d` checkmark) and is linked cleanly in `site/index.html`.

## GAP-006 — Single main image per step & transparent stage in `#how`
- **Files touched:** `site/index.html`, `scripts/verify_browser.mjs`.
- **Tests:** `./scripts/verify.sh` (verifies `[1, 1, 1]` images across the 3 `#how` steps, `rgba(0, 0, 0, 0)` transparent `#pn` background, and `0` viewport overflow across all 12 viewports) + visual screenshot inspection of steps 1–3 on desktop (`1365x768`) and mobile (`390x844`).
- **Verification output:** `ALL VERIFICATION CHECKS PASSED.`
- **Self-check:** Only the main illustration renders per step (`driver`, `phones`, `mom`), centered with no grey box, keeping smooth transitions and 3D tilt.

## GAP-007 — Partner school page, `#schools` removal, still `#details` overlay image, and pre-scroll menu cleanup
- **Files touched:** `site/index.html`, `site/become-a-partner-school.html`, `site/assets/wssalny-images.js`, `scripts/verify.sh`, `scripts/verify_browser.mjs`.
- **Details:**
  - Extracted shared `IMG` illustrations into `site/assets/wssalny-images.js` so `site/index.html` and `site/become-a-partner-school.html` reuse the exact same image assets without duplication.
  - Removed `<section id="schools">` from `site/index.html` and updated nav/footer links to point to `become-a-partner-school.html`.
  - Created `site/become-a-partner-school.html` covering full school partnership details (`#overview`, `#flow`, `#scope`, `#faq`, `.ct`) with responsive `<= 100svh` layout across all 12 viewports and a "Book a sales call" modal window collecting contact name, school name, school place, and phone number (with validation, local confirmation summary, and copy-details action).
  - Updated `#price` School partnership CTA in `site/index.html` from disabled `Contact sales` to `<a class="btn o" href="become-a-partner-school.html">Become a partner</a>`.
  - Removed `animation:fl 5s ease-in-out infinite alternate` and `.vis` slide transform from `#ov` `.og .vis img` so the opened `#details` card image stays still.
  - Removed duplicate `Trial & price` link from the pre-scroll `.ht nav` menu (retaining `See price →`).
- **Tests:** `./scripts/verify.sh` across all 12 viewports on both `site/index.html` and `site/become-a-partner-school.html` + interactive flow tests + visual screenshot inspection + break-test.
- **Verification output:** `Browser verification passed across all 12 viewports on both pages and interactive flows.` and `ALL VERIFICATION CHECKS PASSED.`
- **Self-check:** All 4 user requests implemented, visually verified on desktop & mobile, and enforced by automated checks.

## GAP-010 — Complete P1–P8 Wssalny codebase implementation & verification
- **Files touched:**
  - **P1**: `.gitignore`, `.env.example`, `package.json`, `wrangler.toml`, `shared/tokens.css`, `shared/protocol.js`, `app/src/i18n/{en.json,ar.json,index.js}`, `scripts/build-app.mjs`, `tests/p1.test.mjs`, `scripts/verify.sh`.
  - **P2**: `shared/crypto.js`, `app/src/crypto/{keystore.js,license-token.js,pass-token.js}`, `app/src/storage/idb.js`, `worker/src/crypto/license.js`, `tests/p2.test.mjs`.
  - **P3**: `worker/migrations/0001_init.sql`, `worker/src/db/{d1.js,queries.js}`, `scripts/db-backup-check.sh`, `tests/p3.test.mjs`.
  - **P4**: `worker/src/index.js`, `worker/src/middleware/security.js`, `worker/src/routes/{auth.js,family.js}`, `app/src/auth/{passkey.js,recovery.js}`, `tests/p4.test.mjs`.
  - **P5**: `app/manifest.webmanifest`, `app/src/splash.html`, `app/src/styles/{splash.css,app.css}`, `app/src/qr/{renderer.js,scanner.js}`, `app/src/state/app-store.js`, `app/src/ui/{gate-overlay.js,views.js}`, `app/src/main.js`, `tests/p5.test.mjs`.
  - **P6**: `worker/src/crypto/webpush.js`, `worker/src/routes/{guest.js,sync.js,push.js}`, `app/sw.js`, `tests/p6.test.mjs`.
  - **P7**: `worker/src/routes/{license.js,billing.js}`, client `?payment_return=1` license polling in `app/src/main.js` & `app/src/ui/views.js`, `tests/p7.test.mjs`.
  - **P8**: `site/assets/fonts/` (self-hosted SIL OFL 1.1 `Rakkas`, `Lalezar`, `Cairo` WOFF2), `site/ar/{index.html,become-a-partner-school.html}`, `site/{index.html,become-a-partner-school.html}`, `worker/src/routes/leads.js`, `README.md`, `scripts/verify_browser.mjs`, `tests/p8.test.mjs`.
- **Tests:** `npm run build:app`, `npx esbuild worker/src/index.js --bundle --format=esm --platform=browser`, `npm test` (`26/26` tests passing), `bash scripts/db-backup-check.sh` (14 tables intact), `bash scripts/verify.sh` (`[1/4]`–`[3/4]` passing; `[4/4]` skips only when `/tmp/chromium` is absent), plus break-tests executed at each phase `P1`–`P8` (`exit=1` confirmed before restoring).
- **Self-check:** All P1–P8 modules are wired, bundled cleanly, free of secrets/external CDNs/school-portal code, and ready for Deploy Phase (`P9`) once live Cloudflare and EasyKash credentials are supplied.

## GAP-008 — Step-by-step favicon splash screen & production-ready copy cleanup
- **Files touched:** `site/index.html`, `site/become-a-partner-school.html`, `scripts/verify.sh`, `scripts/verify_browser.mjs`.
- **Details:**
  - Removed `#how` caption (`Concept illustrations only. They do not show identity verification or confirm a handover.`).
  - Removed hero `.kk` badge (`Concept for Egyptian families · 30-day trial`).
  - Replaced footer disclaimers on both `site/index.html` and `site/become-a-partner-school.html` with `© Wssalny`.
  - Removed all remaining concept/demo/static/planned/unavailable wording across both pages (meta description, QR pass label, `.dm` label, Family plan `Start 30-day free trial` button with toast feedback, `#price` caption, FAQ answers, and partner-school page notes).
  - Built `#splash` preloader constructing the exact `site/favicon.svg` mark (`64x64 rx="20"` `#00D678` badge + `#0b0f0d` checkmark) step by step (compass rings, drafting axes, corner-radius tangents, dual wireframe trace, clipped fill + diagonal sheen sweep, guided checkmark stroke, pulse halo, and `Wssalny` lockup) in a `1850ms` cycle.
  - Deferred `assets/wssalny-images.js` so `#splash` starts animating at first paint, waits for all `<img>` assets to load/decode, and opens strictly at a completed cycle boundary (`>= 1` full cycle; never mid-cycle).
- **Tests:** `./scripts/verify.sh` (12 viewports + cycle-boundary & image-load assertions), HTTP delayed-asset Playwright test (`2100ms` delay -> verified `cycles === 2`, `splashing: true` at `2350ms`), visual splash frame inspection, and break-test.
- **Verification output:** `Delayed image test passed` and `ALL VERIFICATION CHECKS PASSED.`
- **Self-check:** Splash screen opens cleanly after full cycle(s) once images load, and zero demo/concept wording remains.

## GAP-009 — Audited execution plan, contract & decision/source/risk ledgers (`PLAN_CREATION_PLAYBOOK.md`)
- **Files touched:** `docs/WSSALNY_EXECUTION_PLAN.md`, `docs/WSSALNY_SYSTEM_CONTRACT.md`, `docs/WSSALNY_DECISIONS_AND_SOURCES.md`, `docs/WSSALNY_WEB_ONPREM_ARCHITECTURE_STUDY.md`, `scripts/verify_plan.mjs`, `scripts/verify.sh`.
- **Details:** Executed Chunks A–F incrementally: discovery & mock-boundary audit, detailed data/authority/crypto/EasyKash/VAPID contract, verified 2026 official source ledger, risk/gap register (`RISK-01`–`RISK-07`), P0–P9 phase cards with mandatory 8-heading gates, end-to-end consistency audit (caught & fixed SW E2E push decryption and atomic guest `sealed_key_blob` wipe), and durable `scripts/verify_plan.mjs` guard. Re-audited all 3 authoritative docs in full and resolved 6 subtle defects: stale drafting status markers, impossible offline 6-char `Ed25519` fallback (replaced with offline `WS1` text-paste / QR-image-pick + optional online 6-digit Worker gate PIN), `family_members`/`subscriptions` naming mismatches + Co-Parent invite/join endpoints + `familySyncKey` Guest exclusion, `P8` `worker/src/routes/leads.js` route naming + zero-school-portal distinction, `P1`–`P8` manual proof clarity + `R-09` precision, and atomic late Fawry/kiosk `status IN ('pending','expired') AND provider_ref IS NULL -> paid` EasyKash callback recovery.
- **Tests:** `node scripts/verify_plan.mjs` and `bash scripts/verify.sh` (`[1/4]`–`[3/4]`; `[4/4]` Chromium skipped in sandbox); deliberate guard mutations (`R-10` removal and stale status marker injection) both failed as expected and passed once restored.
- **Verification output:** `Planning verification passed (10 phase cards, 13 mapped requirements).` and `Secret scan clean.`
- **Self-check:** Zero premature infrastructure or app code written; P0 EasyKash & custom-domain `rpID` blockers explicitly gated; all 3 authoritative planning docs internally consistent and ready for `P0` execution.
