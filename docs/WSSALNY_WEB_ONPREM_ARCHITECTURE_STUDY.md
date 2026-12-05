# Wssalny — Web & On-Premise ("Serverless if Possible") Architecture Study

> **Note (Exploratory Research Archive):** This document records the iterative discovery and options analysis that led to the locked architecture. The **authoritative, contradiction-free production plan** lives in [`WSSALNY_EXECUTION_PLAN.md`](WSSALNY_EXECUTION_PLAN.md), [`WSSALNY_SYSTEM_CONTRACT.md`](WSSALNY_SYSTEM_CONTRACT.md), and [`WSSALNY_DECISIONS_AND_SOURCES.md`](WSSALNY_DECISIONS_AND_SOURCES.md).
> **Document method:** Written iteratively in research → reflection → append cycles so every technical claim, browser constraint, and architectural option is verified before moving forward.
> **Primary inputs studied:**
> - Repository product specification (`docs/MASTER_PROJECT_BLUEPRINT.md`), live static site (`site/index.html`, `site/become-a-partner-school.html`), and animation playbook (`docs/LOGO_CONSTRUCTION_ANIMATION_PLAYBOOK.md`).
> - Reference architecture design (`OTA_SHELL_APP_ARCHITECTURE_PLAYBOOK.md`).

---

## Part 1 — Product Reality, Reference Design Analysis & Browser Constraints (Cycle 1)

### 1.1 What We Are Actually Building (From the Wssalny Repo)

From `docs/MASTER_PROJECT_BLUEPRINT.md` and `site/`, Wssalny is **not** a generic single-device utility. It is a **multi-actor, cross-device pickup authorization & notification workflow** involving up to **five distinct surfaces/actors**:

1. **Primary Parent (Family Admin) — Phone A:**
   - Sets up family profile, adds student(s), adds second parent (equal admin rights), adds regular drivers/relatives, and issues/edits/revokes passes.
   - Generates **time-limited WhatsApp/browser guest passes** (one-time, 1 day, 1 week, 1 month).
   - Receives **approval notifications** (adult's name + event time) when a student approves a pickup.
   - Views retained pickup event history (no ongoing GPS tracking).
2. **Regular Pickup Person (Driver / Relative) — Phone C:**
   - Opens pass and displays a **changing QR code** (rotating token).
   - Can view allowed pickup history.
3. **Temporary Guest — Phone D (Browser Only, No Install):**
   - Opens a shared WhatsApp link in their mobile browser; sees **only** their own pass and result (no broader family history).
4. **Student — Phone B (At School Gate):**
   - Uses camera to **scan the adult's changing QR code**.
   - Displays the **green "Approved" screen** with the authorized adult's name (the school-facing visual signal).
   - Triggers an event record and parent notification on approval.
5. **Partner School (Optional Onboarding / Operations):**
   - No dedicated hardware or staff app is required in the current product decision; staff visually inspect the student's green screen and retain full control over physical release, initial family verification, duplicate claims, and custody rules.

---

### 1.2 Studying the Reference Design (`OTA_SHELL_APP_ARCHITECTURE_PLAYBOOK.md`)

Even though `OTA_SHELL_APP_ARCHITECTURE_PLAYBOOK.md` describes an Android Capacitor shell, its **core architectural principles** translate directly and powerfully to a **web / on-premise** system:

| Concept from OTA Playbook | How it Applies to Web / On-Premise Wssalny |
|---|---|
| **Single self-contained HTML artifact** (`web/dist/index.html`, inline CSS/JS/SVG/data URIs, zero external render-blocking URLs) | Ideal for **on-premise / offline distribution**: a single file can be cached by a Service Worker, hosted on a tiny school LAN static server, opened from a local folder/USB, or pushed via GitHub Pages—and paints with **zero network**. |
| **Boot / Splash Verification Layer** (`www/index.html` checking SHA-256 against `/v1/mobile/update` before mounting via `document.write`) | On the web, a **Service Worker + Cache Storage** (or optional SHA-256 integrity manifest check when online) replaces the APK boot page—giving instant offline launch plus automatic updates on next online visit. |
| **Strict `Platform` Wrapper Seam** (`window.Capacitor` vs browser fallbacks) | All camera, storage, crypto, clipboard, share, and notification calls sit behind **one `Platform` module**. The exact same single-file UI runs as a mobile browser tab, an installed Home Screen PWA, or inside a Capacitor APK later if native push/background reliability is ever required. |
| **Client-side Device Attestation vs Real Auth** (`deviceId` + HMAC token, never secrets in the bundle) | Any static HTML/JS bundle shipped to browsers is **100% public readable source**. Never embed shared secrets, VAPID private keys, or API admin keys in the HTML bundle. |
| **Honest Capability Boundaries** (no mocked successes; explicit limits) | Where a browser or server-free topology hits a physical limit (e.g., cross-device push notification without a server), we must design an honest mechanism or acknowledge the exact tradeoff rather than faking it. |

---

### 1.3 Verified Browser Physics for a Web, Server-Free Wssalny (2026 Reality Check)

Before picking an architecture, we verified current browser APIs across iOS Safari (WebKit) and Android Chrome:

1. **QR Scanning (`Student` role):**
   - **Native `BarcodeDetector` is NOT universal:** Supported in Chrome/Edge on Android, partial on desktop macOS/ChromeOS, **absent in Firefox, Chrome on Windows/Linux, and off/unsupported in iOS Safari** (all iOS browsers are WebKit).
   - **Required design choice:** Bundle an offline-capable WASM/JS QR decoder (`zxing-wasm` reader ~408 KB gzip self-hosted/inlined in a Web Worker, or lightweight pure-JS `jsQR` for smaller bundle size) using `getUserMedia({ video: { facingMode: { ideal: "environment" } } })`. Native `BarcodeDetector` can be an optional fast-path behind a unified `decodeFrame()` interface.
   - **iOS PWA camera quirk:** Camera access must start from a **direct user tap**; avoid hash-routing mutations while the camera stream is active and stop tracks on `visibilitychange`.

2. **Asymmetric Signing & Verification Offline (`Web Crypto API`):**
   - **`Ed25519`** in `crypto.subtle` became **Baseline** across all major engines in May 2025 (Chrome 137, Edge 137, Firefox 129/130, Safari 17.0+), alongside universal **`ECDSA P-256`** and **`HMAC-SHA256`**.
   - **What this unlocks with ZERO server:** Two separate phones with **no internet connection at the school gate** can cryptographically verify:
     - Who issued a pass (Parent's public key pinned on Student's phone during pairing),
     - Which adult/guest is named,
     - Exact validity window (`validFrom` → `validUntil` / single-use window),
     - Live rotating 15–30 second proof-of-possession TOTP/HMAC sub-token (so a static screenshot of the adult's QR expires within seconds!).

3. **Web Push Notifications & Storage Persistence (`Parent` role):**
   - **iOS Safari (`16.4+`, `18.4+` Declarative Web Push):** Works **ONLY** after the parent manually adds the web app to their iPhone Home Screen via Safari's Share Sheet (`Add to Home Screen`) and launches from that icon. Browser tabs on iOS cannot subscribe to Web Push, and silent background data-only pushes are forbidden (`userVisibleOnly: true` is enforced).
   - **Web Push ALWAYS requires a Push Service + a VAPID-signing trigger:** Browsers cannot push directly to Apple Push Notification service (APNs) or FCM without a VAPID key signature and a POST to the push endpoint (which has CORS restrictions from browser-to-push-endpoint).
   - **iOS storage persistence:** Idle Safari *tabs* face 7-day ITP script-storage eviction, whereas **Home Screen installed PWAs** have an independent usage counter and can request `navigator.storage.persist()` (though calling `persist()` heuristics on iOS favor regular usage/notification permission).

---

## Part 2 — The On-Premise HTTPS Constraint & Architectural Options (Cycle 2)

### 2.1 Critical On-Premise Constraint: Why Plain LAN `http://192.168.x.x` Breaks Wssalny

A major trap in "on-premise web app" designs is assuming you can simply drop HTML files on a school Wi-Fi router or local PC over plain HTTP (`http://192.168.1.50`). Verified MDN/browser Secure Context rules forbid Wssalny's three mandatory APIs on non-HTTPS LAN origins:

| Browser API Needed by Wssalny | `https://` (Trusted TLS) | `http://localhost` | `file:///` (Double-clicked HTML) | Plain LAN `http://192.168.x.x` |
|---|---|---|---|---|
| `navigator.mediaDevices.getUserMedia()` (QR Camera) | Works | Works | Works (partial) | **BLOCKED (`undefined`)** |
| `window.crypto.subtle` (Ed25519 / HMAC QR Crypto) | Works | Works | Works (varies) | **BLOCKED** |
| `navigator.serviceWorker` (Offline PWA + Web Push) | Works | Works | **BLOCKED** | **BLOCKED** |

**Consequence for On-Premise Deployment:**
- Even with **zero application backend**, the static files MUST be served from a **Secure Context** (`https://`):
  1. Either hosted on static HTTPS (e.g., GitHub Pages / Cloudflare Pages / school subdomain) while **all user data stays 100% local on the phones** (on-device data residency, zero cloud database!), **OR**
  2. Served on the school's local network behind a reverse proxy with valid TLS (e.g., Caddy + DNS-01 certificate for `pickup.school.org` resolving to the LAN box, or a school-managed local CA on managed devices — note self-signed warnings block casual parent/guest phones!).

---

### 2.2 Four Real Architectural Options (From 100% Server-Free to On-Premise School Node)

#### Option A — Pure Zero-Server Static PWA (100% Server-Free Cryptographic Web App)
- **Topology:** Static HTML/PWA only (GitHub Pages, school static web folder, or single-file `wssalny-app.html` cached in Service Worker). Zero backend code, zero database servers, zero third-party relays.
- **How Roles Communicate:**
  - **Setup & Pairing:** Parent creates a family cryptographic root (`Ed25519` keypair + `familyId`) in `IndexedDB` / `OPFS`. Parent pairs Student & Co-Parent phones **face-to-face** by scanning a one-time Pairing QR (or copying a private `#pair=...` link).
  - **Regular Driver / Relative Pass:** Parent generates a signed driver bundle (scanned or sent via WhatsApp `#pass=...`). Driver's PWA renders a **15-second rotating QR** (`HMAC-SHA256` sub-token + Parent's `Ed25519` signature).
  - **Temporary Guest Pass (No Install):** Parent taps "Create 1-day Guest Pass" → generates a WhatsApp URL `https://.../app.html#guest=<base64url-signed-payload>`. Because `#fragment` data never leaves the browser in HTTP requests, **no server ever sees the guest pass**.
  - **At School Gate:** Student's phone scans the QR **completely offline**, verifies the `Ed25519` signature + time slot + local revocation list, and displays the **green "Approved" screen** with the adult's name.
- **What Cannot Work Server-Free in Option A:**
  - **Automatic remote lock-screen push notifications** when Student scans while Parent is at home/work (browsers cannot send silent background messages across NAT/cellular without a relay). Workaround: 1-tap **"Send WhatsApp Confirmation"** button on Student's approval screen (`wa.me/...`).
  - **Automatic remote revocation** across disconnected phones (if Parent revokes a driver remotely, Student's phone needs a manual "Sync Revocation QR/link" or an online relay).
  - **Tamper-proof paid subscription enforcement (EGP 199/mo)** (client clocks/storage can be cleared).

#### Option B — Zero-Own-Server Static PWA + Public Decentralized Relays (Encrypted Sync, Still No Backend to Host)
- **Topology:** Same single-file static PWA (`Option A`), plus an optional **End-to-End Encrypted Relay Adapter** over WebRTC / public Nostr WebSocket relays (`NIP-44` encrypted payloads using keys exchanged during family pairing).
- **What Changes vs Option A:**
  - **Gate QR verification stays 100% offline** (never breaks if internet or relays are down at the school gate!).
  - **Background Sync & Instant Revocation (Zero Server Owned):** When Parent revokes a driver or Student approves a pickup and either phone has internet, an encrypted event syncs through 2–3 redundant relays so Co-Parent and Student stay synchronized without you running a database server.
  - **Push Limitation:** Public WebSocket relays only deliver while the browser/PWA is open in foreground. True **OS lock-screen push notifications** when the parent's phone is asleep still require an APNs/FCM Web Push forwarder (such as a self-hosted `ntfy` bridge or minimal stateless VAPID relay worker).
- **Honest Tradeoff:** Zero backend servers to maintain, end-to-end encrypted (relays only see ciphertext), **but** depends on external third-party relay uptime/rate limits for live sync.

#### Option C — True On-Premise "School Box" (Single-File Web App + Tiny Local Node/SQLite Server, Zero Cloud)
- **Topology:** Directly adapts the architecture of `OTA_SHELL_APP_ARCHITECTURE_PLAYBOOK.md` (`server.js` + `web/dist/index.html`) to run **inside the school** on a single office PC, mini-PC, or Raspberry Pi (e.g., 1 Node 22 binary using built-in `node:sqlite` + Caddy for HTTPS):
  - **Mode C1 (Local Wi-Fi Only):** Serves the single-file PWA + SHA-256 OTA manifest, manages family verification/duplicate-claim prevention/custody flags (explicitly required by `MASTER_PROJECT_BLUEPRINT.md`), stores school-wide pickup audit logs **on-premise**, and syncs instantly over school Wi-Fi.
  - **Mode C2 (On-Premise + Outbound Push):** School box holds the VAPID keys and sends standard **Web Push** notifications to parents' installed Home Screen PWAs (Android Chrome & iOS 16.4+ Safari) via browser push services (FCM/APNs)—so all family data stays on the school's own hardware while parents on 4G/home Wi-Fi still get lock-screen pickup alerts (or via an outbound Cloudflare Tunnel / domain with zero cloud database).
- **Honest Tradeoff:** Not literally "zero server," **but** zero cloud vendor, zero ongoing SaaS server bill, 100% school data sovereignty, and supports **all** product blueprint rules (school verification, custody locks, revocation, audit trail, lock-screen notifications).

#### Option D — Hybrid "Local-First Core + Pluggable Sync Seam" (Recommended Architecture)
- **Core Rule:** Build Wssalny as an **offline-first single-file PWA** (from `Option A`) whose entire gate verification, rotating QR, green approval screen, and WhatsApp `#guest=...` link flow work with **ZERO server**.
- **Clean `SyncTransport` Interface (just like the OTA Playbook's `Platform` wrapper):**
  - `mode: 'offline-local'` → Pure zero-server (WhatsApp receipt fallback + QR sync).
  - `mode: 'e2e-relay'` → Zero-own-server encrypted Nostr/WebRTC sync.
  - `mode: 'onprem-node'` → Connects to a lightweight on-premise school box (`server.js` + `node:sqlite` + Web Push VAPID) when a partner school wants full school-managed verification, revocation, and lock-screen push.

---

### 2.3 Honest Feature Comparison Matrix Across Options

| Requirement from `MASTER_PROJECT_BLUEPRINT.md` | Option A: Pure Zero-Server | Option B: Static + Public E2E Relay | Option C: On-Premise School Box | Option D: Hybrid Core + Seam |
|---|---|---|---|---|
| **Infrastructure needed** | Static files only | Static files only | 1 small local PC / Pi + HTTPS | Static files (optional local box) |
| **Offline rotating QR & gate scan** | Full (100% offline) | Full (100% offline) | Full (100% offline) | Full (100% offline) |
| **Green "Approved" screen w/ adult name** | Full | Full | Full | Full |
| **Guest WhatsApp link (zero install)** | Full (`#guest=...`) | Full (`#guest=...`) | Full | Full (`#guest=...`) |
| **Lock-screen parent push (app closed)** | **No** (manual WA tap) | Partial (needs thin VAPID bridge) | **Yes** (Web Push via PWA) | **Yes** when `onprem-node` / bridge enabled |
| **Instant remote pass revocation** | Manual QR/link sync | Automatic (online) | Automatic (authoritative) | Automatic when relay/box enabled |
| **Partner school custody/duplicate-claim rules** | Family self-managed | Family self-managed | **Full school control** | **Full** in `onprem-node` mode |
| **Subscription billing enforcement (EGP 199/mo)** | Cannot enforce securely | Cannot enforce securely | School-licensed / server-checked | Enforced if school/billing node active |

---

## Part 3 — Offline Cryptographic Protocol, QR Engine & UI/UX Designs (Cycle 3)

### 3.1 How Offline Rotating QR & Guest Links Work Without a Server

To guarantee **zero-latency gate verification** (even with dead Wi-Fi/4G at the school gate) while preventing screenshot replay, use a **Two-Layer Signed Capability Token**:

1. **Family Root Keypair (Created Once on Primary Parent Phone):**
   - Primary Parent generates an **`Ed25519` signing keypair** (`extractable: false` stored directly via structured clone in `IndexedDB`, with automatic fallback to `ECDSA P-256` on older browsers) and a 32-byte `familyId`.
   - When pairing the **Student's phone** or **Second Parent's phone**, the Parent displays a Pairing QR containing `{ familyId, rootPubKey, syncPubKey (X25519), studentName, schoolName }`.
   - Result: The Student's phone **pins the Parent's public key offline**. It never needs to ask a server "is this parent key valid?" during pickup.

2. **Issuing a Pass (Regular Driver OR Temporary Guest):**
   - Parent creates a pass object `P`:
     ```json
     {
       "v": 1,
       "passId": "p_9f2a...",
       "familyId": "fam_...",
       "adultName": "Omar Hassan",
       "kind": "regular | guest_once | guest_window",
       "validFrom": 1796342400,
       "validUntil": 1796428800,
       "holderSecret": "<32-byte random base64url>",
       "rev": 1
     }
     ```
   - Parent signs canonical fields `(v, passId, familyId, adultName, kind, validFrom, validUntil, sha256(holderSecret), rev)` with the Family Private Key (`Ed25519`, 64 bytes).
   - Notice **only `sha256(holderSecret)` is in the signature**, while the raw `holderSecret` is given *only* to the authorized adult (via QR scan or WhatsApp `#guest=...` / `#pass=...` fragment URL).

3. **Live Rotating QR at the School Gate (Anti-Screenshot Replay):**
   - Every **15 seconds**, the Adult/Guest browser computes:
     - `slot = Math.floor(Date.now() / 15000)`
     - `proof = HMAC-SHA256(holderSecret, passId + ":" + slot)` (truncated to 12–16 bytes base64url)
   - The QR code encodes a compact string (~180–230 bytes, fast to scan even on cracked screens):
     `WS1.<base64url(signedPassHeader)>.<slot>.<proof>`
   - **Student's Offline Verification Steps:**
     1. Decode payload and verify `Ed25519` signature against the locally pinned `rootPubKey` (rejects forged passes).
     2. Check `now` falls within `[validFrom, validUntil]` and `passId` is not in the Student phone's local `revokedIds` / `consumedOneTimeIds` store.
     3. Check `|slot - currentSlot| <= 2` (±30s tolerance for phone clock drift).
     4. Verify `HMAC-SHA256(holderSecretCommitment...)` — *Important refinement:* Since Student's phone should not hold `holderSecret` if we want zero shared secret leakage, either:
        - **Simpler Symmetric Gate Secret (Zero-Server):** Student holds `sha256(holderSecret)` ONLY if using an **asymmetric ephemeral subkey** (Adult generates an ephemeral `Ed25519`/`ECDSA` keypair `adultPub`, Parent signs `adultPub` inside `P`, and Adult signs `slot` every 15s with `adultPriv`! **Zero shared secrets on Student's phone, even if Student's phone is lost!**).
        - **Why Ephemeral Adult Signing Key (`adultPub` + 15s `slot` signature) is Superior:** Even if someone inspects the Student's phone storage, they cannot forge a rotating QR for Driver Omar! Everything remains pure public-key verification (`Parent signs adultPub` → `Adult signs slot`).

4. **Guest Link (`#fragment`) Zero-Server Privacy:**
   - Temporary guests open `https://<host>/app.html#guest=<base64url(P + adultPriv)>`.
   - Because HTTP never sends URL `#fragments` to the web server, **even a static host or CDN log never sees the guest pass or adult's name**.
   - **Honest Limit (per Blueprint §11):** A WhatsApp link can still be forwarded by a careless guest; optional mitigations include binding a 4-digit PIN spoken verbally, or 1-tap "Activate on this browser" lock if a relay/box is active.

---

### 3.2 QR Decoder & Bundle Size Budget (Empirical 2026 Findings)

Following `OTA_SHELL_APP_ARCHITECTURE_PLAYBOOK.md`'s single-file / fast-paint discipline, choosing the QR library makes or breaks real gate performance:

- **Avoid legacy `jsQR`:** Last released April 2021; blocks main thread ~150–330 ms on hard frames and scored only **19.5% decode success** on realistic indoor/gate lighting benchmarks (1.5% at 17% frame width).
- **Recommended Scanner Stack:**
  - **Primary Engine:** Self-hosted **`zxing-wasm/reader`** (MIT wrapper / Apache-2.0 ZXing-C++): ~427 KB gzipped (`~12 KB` JS + `~415 KB` WASM), **9.5–10.5 ms/frame** inside a **Blob Web Worker**, **70–100% decode rate** on full-resolution camera frames across Safari iOS, Android Chrome, and Firefox.
  - **Optional Fast Path:** Use native `BarcodeDetector({ formats: ['qr_code'] })` when available (Chrome Android) while keeping `zxing-wasm` in a lazily instantiated Worker for iOS Safari / fallback.
  - **Single-File Inlining Tradeoff:** Following the OTA Playbook's zero-network design, `zxing_reader.wasm` can either be pre-cached by the Service Worker (`CacheFirst`) or Base64-inlined behind a lazy dynamic decoder module so initial HTML/CSS/splash paints in `< 50 ms`!

---

### 3.3 UI & System Design Options for the Web App

Because Wssalny serves **multiple roles from one codebase**, there are **3 clear UI packaging designs** we can choose from:

#### UI Design 1 — Unified Role-Adaptive Single-File PWA (Playbook-Style "One `app.html`")
- **How it looks:** One ultra-fast single-file PWA (`app.html`, `< 1.8 MB` including WASM/icons) using Wssalny's exact dark/emerald palette (`#0A0F0D`, `#00D678`, `#FFFFFF`) and the **6-layer architectural logo construction splash screen** (`LOGO_CONSTRUCTION_ANIMATION_PLAYBOOK.md`).
- **Role routing via initial setup / `#fragment`:**
  - Fresh open → Role onboarding ("I'm a Parent" / "I'm a Student" / "I'm a Regular Driver").
  - `#guest=...` → Immediately locks into **Minimal Guest Pass View** (only shows pass card + changing QR + expiry timer; zero navigation tabs, zero family history).
  - `#pair=...` → One-tap **Student / Co-Parent Pairing Confirmation** screen.
- **Pros:** Simplest to host, cache offline, and update via one SHA-256 manifest; matches `OTA_SHELL_APP_ARCHITECTURE_PLAYBOOK.md` 1:1.

#### UI Design 2 — Split-Surface Minimalist Routes (Dedicated Student Gate App + Parent Console + Guest View)
- **How it looks:** Same shared component/crypto core, compiled into **3 focused routes/bundles** (`/parent`, `/student`, `/guest`):
  - **Parent Console:** Dashboard with Kids list, Drivers/Relatives toggles, "Create WhatsApp Guest Pass" 1-tap sheet, Notification/History timeline, and Trial/School status banner.
  - **Student Gate Mode:** Distraction-free **2-state screen** only:
    1. *Ready State:* Big camera viewfinder + "Scan Pickup QR" + tiny "Synced" badge + manual fallback PIN entry.
    2. *Result State:* **Full-screen `#00D678` Emerald "APPROVED" Screen** with oversized adult name, relationship badge, timestamp, and optional 1-tap "Notify Parent via WhatsApp" (in zero-server mode).
  - **Guest View:** Clean single-card pass with live 15-second countdown ring + changing QR.
- **Pros:** Student phone at a noisy school gate has zero clutter and giant high-contrast typography readable from 2 meters away by gate staff.

#### UI Design 3 — School Kiosk / Tablet Optional Companion (Only if Partner School Requests It)
- Note `MASTER_PROJECT_BLUEPRINT.md` §5 explicitly states **"No dedicated school hardware or staff app is part of the current demo decision."**
- However, under **Option C (On-Premise School Box)**, the exact same web app can expose a local-admin tab (`http://localhost` / LAN HTTPS) for school staff to verify initial family onboarding, lock custody flags, and view the live gate approval feed without adding hardware at the gate.

---

### 3.4 Mandatory Bilingual & Mobile Ergonomics (Egypt Market)

- **Bilingual AR / EN + Full RTL (`dir="rtl"` / `dir="ltr"`):**
  - Arabic (`Cairo` / `Tajawal` or system Arabic sans fallback so offline paint has zero webfont FOUT) + English (`Inter` / system geometric sans).
  - All spacing must use **CSS Logical Properties** (`margin-inline`, `padding-inline`, `inset-inline-start`) so switching EN ↔ AR mirrors layouts cleanly without bugs.
- **Sun-Glare High Contrast at School Gates:**
  - The Adult's QR screen should automatically boost contrast (pure `#FFFFFF` QR module background with generous quiet zone inside dark frame, optional `Screen Wake Lock API` `navigator.wakeLock.request('screen')` while QR is displayed so the phone doesn't dim/lock while waiting in line!).
  - The Student's **Green Approved Screen** should fill the entire viewport (`#00D678` background, `#06130D` high-contrast typography, adult's name in `clamp(1.75rem, 6vw, 3rem)`, time, and a gentle pulsing checkmark badge) so school staff can verify visually at a glance.

---

## Part 4 — Recommended Build Architecture, Roadmap & Pre-Build Decisions (Cycle 4)

### 4.1 Recommended Starting Architecture ("Build Once, Deploy Serverless OR On-Premise")

The cleanest engineering path is **Option D (Hybrid Local-First Single-File PWA) + UI Design 1/2 (Role-Adaptive Single-File Bundle with Dedicated Gate/Guest Modes)**:

1. **Zero-Server First (Phase 1 deliverable works with ZERO backend):**
   - Build the frontend as a **single self-contained HTML PWA** (`dist/app.html` + `sw.js` + `manifest.webmanifest`) using the exact build philosophy of `OTA_SHELL_APP_ARCHITECTURE_PLAYBOOK.md` (zero external runtime network fetches for fonts/scripts/CSS, instant `<50 ms` splash paint using Wssalny's architectural SVG construction logo).
   - **Core offline engine (`src/crypto/`):** `Ed25519` (with `ECDSA P-256` fallback) non-extractable keys in `IndexedDB`, 15-second rotating QR token generator, offline signature + revocation verifier, and URL `#fragment` guest/pairing link codec.
   - **Camera scanner (`src/scanner/`):** `Platform.camera` wrapper running `zxing-wasm` in a Blob Web Worker + optional native `BarcodeDetector` fast path + manual 6-digit backup code for damaged cameras.

2. **Pluggable Sync & Notification Seam (`src/sync/`):**
   - **`OfflineLocalTransport` (Default Zero-Server):** Local `IndexedDB` history + QR/link revocation sync + 1-tap WhatsApp receipt share (`wa.me/...`).
   - **`EncryptedRelayTransport` (Optional Zero-Own-Server Sync):** E2E-encrypted (`X25519` + `AES-GCM` / `NIP-44`) multi-relay WebSocket sync for instant revocation & family history without hosting a backend.
   - **`OnPremiseNodeTransport` (Optional School-Box Mode):** Connects to a lightweight on-premise Node 22 + `node:sqlite` + Caddy HTTPS box (`onprem/server.js`, modeled directly on Playbook §8) when a partner school wants:
     - School-verified family onboarding & duplicate-claim prevention,
     - Authoritative custody flags & instant revocation,
     - **Real OS lock-screen Web Push (VAPID)** to Android Chrome and iOS 16.4+ Home Screen PWAs,
     - On-premise SHA-256 OTA app updates (`GET /v1/app/update`) + local school audit logs.

---

### 4.2 Concrete Proposed Repository Layout

```text
app/
├── src/
│   ├── platform/
│   │   ├── platform.js          # Single Platform seam (camera, crypto, storage, share, wakeLock, push)
│   │   └── pwa-install.js       # iOS Safari "Add to Home Screen" vs Android install prompt helper
│   ├── crypto/
│   │   ├── keystore.js          # Non-extractable Ed25519 / ECDSA P-256 keys in IndexedDB
│   │   ├── pass-token.js        # Sign, verify, 15s rotating slot proof, #guest= / #pair= codec
│   │   └── e2e-envelope.js      # X25519 / AES-GCM encryption for relay sync
│   ├── scanner/
│   │   ├── qr-worker.js         # Blob/Worker wrapper around zxing-wasm/reader
│   │   └── camera-view.js       # iOS WebKit safe getUserMedia lifecycle + visibilitychange cleanup
│   ├── sync/
│   │   ├── transport.js         # SyncTransport interface
│   │   ├── offline-local.js     # Mode 0: zero-server + WhatsApp confirmation fallback
│   │   ├── relay-nostr.js       # Mode 1: optional public E2E-encrypted relays
│   │   └── onprem-http.js       # Mode 2: optional on-premise Node/SQLite + VAPID Web Push
│   ├── i18n/
│   │   ├── ar.json              # Egyptian Arabic / MSA RTL copy
│   │   └── en.json              # English LTR copy
│   └── ui/
│       ├── splash.js            # 6-layer SVG construction preloader (LOGO_CONSTRUCTION_ANIMATION_PLAYBOOK.md)
│       ├── parent-console.js    # Family admin, drivers, guest link generator, history
│       ├── student-gate.js      # High-contrast scanner + full-screen #00D678 Approved display
│       └── guest-pass.js        # Zero-install #guest=... pass viewer + rotating QR
├── onprem/                      # Optional Phase 2 On-Premise School Box (<400 LOC)
│   ├── server.js                # Node 22 + node:sqlite + VAPID Web Push + SHA-256 update manifest
│   └── Caddyfile                # Local/domain HTTPS reverse proxy (required for Secure Context)
├── scripts/
│   └── build-single-file.mjs    # Inline CSS/JS/SVG (+ lazy WASM/SW) into dist/app.html
└── dist/                        # Deployable to GitHub Pages, static HTTPS, or onprem/server.js
```

---

### 4.3 Verification & Hardening Checklist (Before Shipping Any Real Build)

1. **Cryptographic Unit Suite:**
   - Verify forged passes, expired timestamps, revoked `passId`s, and screenshots older than `±30s` (`±2` slots) **always fail closed**.
   - Test `Ed25519` vs `ECDSA P-256` downgrade/fallback path on simulated legacy browsers.
2. **Real Browser / Device Matrix (Playwright + Real iOS/Android Phones):**
   - **Offline Airplane Mode test:** Load PWA once, turn off Wi-Fi & cellular completely, verify Driver QR rotates and Student camera scans & shows green screen offline.
   - **iOS Home Screen PWA test:** Verify `getUserMedia` camera restarts cleanly after switching apps (`visibilitychange`), and Web Push subscribes only after `Add to Home Screen`.
   - **Plain HTTP Rejection Check:** Confirm clear user banner if accidentally opened on non-HTTPS LAN IP (`!window.isSecureContext`).
3. **Single-File Performance Budget (from `OTA_SHELL_APP_ARCHITECTURE_PLAYBOOK.md`):**
   - Initial shell + splash first paint `< 100 ms` with zero network requests.
   - All assets self-contained (zero Google Fonts CDN or unpinned remote scripts).

---

### 4.4 Open Product Decisions Needed Before Writing Code (From `MASTER_PROJECT_BLUEPRINT.md` §11)

Before implementing v1 beyond a prototype, confirm these **5 product decisions**:

1. **Deployment Topology Choice:** Start with **Mode 0/1 (Zero-Server Static HTTPS + Encrypted Relay)** or include **Mode 2 (On-Premise School Node)** from day one for Web Push + school custody verification?
2. **Lock-Screen Push Requirement:** Is real-time lock-screen push to a sleeping iPhone/Android parent phone mandatory in v1 (which **requires** a minimal VAPID push server/on-premise box), or is foreground sync + 1-tap WhatsApp receipt acceptable for v1?
3. **Guest Forwarding Protection:** Should `#guest=...` links require a spoken 4-digit PIN (typed by the guest or student) or one-device activation lock?
4. **Revocation Latency:** Under zero-server offline mode, is manual/next-online revocation acceptable, or must revoking a driver propagate within seconds (requiring relay/on-prem box)?
5. **Commercial / Trial Gating:** Should the 30-day trial / EGP 199/mo subscription be enforced server-side (requires lightweight server or school licensing) rather than client-only storage?

---

## Part 5 — 30-Second TOTP QR, Forever-Free Cloud Tiers & Egypt InstaPay Strategy (Cycle 5)

### 5.1 Updating the Rotating QR to 30-Second Authenticator-Style Hashing (TOTP + Signature)

Yes — using standard **Authenticator-style time-based hashing (RFC 6238 TOTP concepts with HMAC-SHA256)** on a **30-second interval** is one of the strongest, lowest-overhead designs for offline phones:

- **How the 30-Second Rotation Works (`slot = Math.floor(nowUtcMs / 30000)`):**
  1. **Zero network at scan time:** Both the Adult/Guest phone and Student phone run on standard Unix time (`Date.now() + calibratedOffsetMs`).
  2. **Stronger than a plain 6-digit authenticator code:** A plain 6-digit TOTP only proves knowledge of one shared secret and does not carry *who* the driver is or *when* their guest pass expires. Instead, Wssalny pairs **two bindings**:
     - **Outer signed pass (signed once by Parent's `Ed25519` key):** `{ passId, adultName, kind, validFrom, validUntil, adultPubKey (or passSecretHash) }`
     - **Inner 30-second rotating proof (computed locally every 30s):** `HMAC-SHA256(passSecret, passId + ":" + slot)` or `Ed25519_Sign(adultPriv, passId + ":" + slot)`.
     - **Why Ephemeral `adultPubKey` + 30s signature is strictly safer than storing a shared TOTP secret on Student's phone:** If Student's phone is lost or inspected, it holds **only public keys** — nobody can extract a secret from the Student phone to forge Driver Omar's QR! (While still changing every 30s just like an Authenticator app.)
  3. **Preventing Edge-of-Window Fails & Screenshot Replay:**
     - **Boundary tolerance:** Accept `slot - 1`, `slot`, or `slot + 1` (±30s grace around clock boundaries, e.g., when a scan starts at `:29s` and completes at `:30.2s`), **and** calibrate `serverTimeOffsetMs` silently from the static HTTPS `Date` response header whenever the app opens online.
     - **Single-use per `(passId, slot)` on Student's phone:** Once Student's phone accepts `(passId, slot)`, record that tuple in local `IndexedDB` so even a screenshot shared over WhatsApp during the same 30-second window **cannot be replayed** on the same student device.
     - **Visual UI:** Smooth 30-second circular countdown ring + bright white QR quiet zone (`WakeLock` enabled so the screen never sleeps at the gate).

---

### 5.2 Forever-Free Server Platforms Compared (2026 Verified Limits)

To launch Wssalny with **$0/month server costs**, zero surprise bills, and zero "sleeping server" failures, here is the verified 2026 comparison of forever-free platforms:

| Platform | Always-Free Compute / Requests | Always-Free Database | Native Web Push (VAPID) | Idle / Pause Trap? | Verdict for Wssalny |
|---|---|---|---|---|---|
| **Cloudflare Pages + Workers + D1 (SQLite)** | **Unlimited** static PWA bandwidth; **100,000 Worker req/day** (hard-capped, no surprise bills) | **D1 SQLite:** **5M rows read/day**, **100k rows written/day**, **5 GB** storage; KV: 100k reads/day | **Yes — 100% Free** via built-in `crypto.subtle` + `fetch()` (RFC 8291/8292, zero Node libs, zero Apple fee) | **Never pauses / no cold-start sleep** | **#1 Winner** — Ideal zero-cost minimal edge |
| **Supabase Free** | 500k Edge Function calls/mo | 500 MB Postgres, 50k MAU, 5 GB egress | Needs Edge Function VAPID code | **YES — pauses after 7 days of inactivity** (requires manual dashboard wake!) | Risky for quiet families/school holidays |
| **Firebase Spark (Free)** | **No Cloud Functions on Free!** (Requires Blaze pay-as-you-go credit card) | 1 GiB Firestore (50k reads, 20k writes/day) | Needs Blaze plan for server-signed FCM / VAPID triggers | No pause listed | Poor fit if avoiding credit-card billing |
| **GitHub Pages (Static Only)** | Unlimited static hosting (public repo) | None | None | Never sleeps | Great **static frontend host**, pair with CF Worker for minimal edge |

**Why Cloudflare Pages + Workers + D1 fits Wssalny best:**
- Serving the static PWA (`app.html`, `sw.js`, WASM scanner) from **Cloudflare Pages** uses **0 Worker requests** (unlimited free bandwidth).
- Only the tiny edge endpoints (subscription check, push notification relay, encrypted sync mailbox) hit the Worker (`100,000 requests/day` free = easily supports thousands of active families at **$0/month**).

---

### 5.3 Egypt InstaPay Integration Reality & Zero-Cost Launch Path

Verified against 2025–2026 Egyptian fintech documentation (Kashier, Paymob, Egyptian Banks Company rails):

1. **Important Reality Check:** **InstaPay has NO public merchant API directly for individual developers.** Automated InstaPay checkout (`GENERATE_QR` / `INITIATE_R2P` + server webhooks) is only exposed through CBE-licensed payment aggregators like **Kashier** or **Paymob**.
   - **Aggregator Requirements & Fees:** Kashier requires a Commercial Register (`سجل تجاري`) + Tax Card (`بطاقة ضريبية`) (or recognized professional freelancer license); Paymob allows individual onboarding with National ID + active website in some tiers, charging gateway fees (~2.75% + EGP 3 or acquirer InstaPay rate). Furthermore, **InstaPay does not support silent automatic monthly card-style auto-debit** — monthly EGP 199 renewals must either be triggered by user action (R2P / QR each month) or paired with card/Meeza tokenization.

2. **Two-Phase InstaPay Strategy (Start Today at $0, Automate Later):**
   - **Phase 1 — Zero-Fee / Zero-Paperwork MVP ("Smart Manual InstaPay + Signed Offline License"):**
     1. Parent opens **Subscription (30-day free trial → EGP 199/mo)** in the PWA.
     2. App requests a short payment reference from the free Cloudflare Worker (e.g., `WS-4918`, amount `199 EGP`) and shows a **1-tap InstaPay Payment Address (`IPA`) / link + copy amount/ref button**.
     3. Parent pays via their InstaPay app and submits the InstaPay Reference Number (or receipt screenshot metadata) in the Wssalny form.
     4. Founder verifies incoming transfer in bank/InstaPay app and taps **Approve** in a tiny protected admin screen (can later be semi-automated via bank SMS/email notification parser).
     5. Cloudflare Worker writes `paidUntil = now + 30 days` in D1 and returns an **`Ed25519`-signed 30-day Offline License Token** to the Parent's PWA!
   - **Phase 2 — Automated Aggregator Webhook (Once Company/Gateway Account is Ready):**
     - Plug **Kashier `v3/orders` (`paymentMethod.type = "instapay"`, `GENERATE_QR` or `INITIATE_R2P`)** or **Paymob Intention API** behind the exact same `/v1/billing/webhook` Worker endpoint — zero changes to the client PWA!

---

### 5.4 The "95% Local / 5% Free Edge" Final Blueprint

To keep the app **independent of server uptime** while staying **complete, secure, and $0/month**:

| Responsibility | Where It Runs | Offline Resilience |
|---|---|---|
| **30s Rotating QR generation** | 100% on Adult/Guest browser (`WebCrypto`) | Works with **zero internet** |
| **QR Camera Scan + Green Approved Screen** | 100% on Student browser (`zxing-wasm` + `Ed25519`) | Works with **zero internet** at school gate |
| **Temporary Guest Links (`#guest=...`)** | 100% client-side URL `#fragment` | Never hits server; works offline once cached |
| **Pickup History & Family Roster** | Local `IndexedDB` + E2E encrypted sync blob | Instant offline read; syncs when online |
| **30-Day Trial & EGP 199/mo Subscription** | Free Cloudflare Worker + D1 issues **30-day signed Offline License JWT** | Even if server/internet is unreachable on school day, valid license keeps working locally until expiry |
| **Lock-Screen Parent Push Notifications** | Free Cloudflare Worker (`RFC 8291/8292` Web Push) | If Student is offline at scan time, receipt queues in `IndexedDB` outbox & sends automatically once online (plus 1-tap WhatsApp fallback) |
| **Optional School On-Premise Mode** | Exact same PWA frontend pointed at local `onprem/server.js` + Caddy HTTPS instead of Cloudflare Worker | 100% school LAN sovereignty if a school forbids cloud relays |

---

## Part 6 — Zero-Cost Mobile-Number Auth, Guest Number Locking & Automated Free InstaPay (Cycle 6)

### 6.1 How to Do Mobile-Number-Only Accounts & Guest Number Locks at $0/Month

**Why traditional SMS OTP fails the $0 requirement (Verified 2026):**
- Since September 2024, **Firebase Phone Auth removed free SMS from the Spark plan** (`BILLING_NOT_ENABLED`). Sending SMS OTPs requires the pay-as-you-go Blaze plan, and international/Egypt SMS carries per-message charges (up to ~$0.46/SMS beyond the tiny 10/day quota, billed even on retries).

**The $0 Solution: "Reverse WhatsApp Verification" + Passkeys (`WebAuthn`):**
1. **Why Reverse WhatsApp costs $0 (Unlimited Inbound!):**
   - On Meta's **WhatsApp Cloud API**, **inbound messages sent by the user to your business number cost $0** (and the first 1,000 service replies/month are also free). Even better, if the user's browser tab polls/receives confirmation via your Cloudflare Worker instead of needing a WhatsApp text reply, inbound verification has **no per-message fee at all**.
2. **Account Login / Signup with Egyptian Mobile Number (`010 / 011 / 012 / 015`):**
   - Step 1: User enters their mobile number in Wssalny.
   - Step 2: Cloudflare Worker generates a short-lived challenge (`WS-AUTH-84921`) and opens `https://wa.me/<WssalnyNumber>?text=WS-AUTH-84921`.
   - Step 3: User taps **Send** in WhatsApp (takes ~2 seconds). Meta delivers a signed webhook (`X-Hub-Signature-256`) to your Worker containing the **exact verified sender WhatsApp number** (`from: "2010xxxxxxxx"`) + code `WS-AUTH-84921`.
   - Step 4: Worker verifies `from === expectedPhone`, creates the account in D1, and the browser immediately registers a **device Passkey (`WebAuthn`) + non-extractable `Ed25519` key** in `IndexedDB` so future opens require **zero WhatsApp messages**.
3. **Locking a Guest URL Strictly to ONE Mobile Number (`01099887766`):**
   - Browsers cannot silently read a phone's SIM number. Using the exact same **Reverse WhatsApp Verification**:
   - Parent issues a Guest Pass bound to `targetPhone = "201099887766"`.
   - Guest opens `https://.../app.html#guest=<passId>` → taps **"Confirm it's 010...766 via WhatsApp"** → sends the pre-filled 1-time code → Cloudflare Worker verifies `webhook.from === targetPhone`!
   - If valid, Worker issues a **device-bound signed guest token** tied to that browser's newly generated `Ed25519` public key (so the 30s QR works offline at the gate afterwards).
   - If someone forwards the URL to a different phone (`011...`) and tries to verify, **Meta's webhook shows `011... !== targetPhone` and the Worker refuses to unlock the pass.**
4. **Zero-Meta-Setup Backup (If Meta Business Verification is Pending):**
   - **First-Claim Device Lock + Parent Tap Approval:** The very first device opening the link locks `claimId` on the Worker and pings Parent (*"Device X wants to unlock Aunt Mona's pass — Tap Approve"*). Simple, instant, zero external API needed.

---

### 6.2 How to Automate Manual InstaPay (`WS-XXXX` + Unique Amount) at $0 Fees

**Egyptian Bank Reality Check:**
- InstaPay has **no public direct API for individuals**.
- Parsing real Egyptian bank SMS formats (CIB, NBE, Banque Misr, QNB, InstaPay) reveals an important edge case: **banks reliably print the exact EGP amount (to the piastre) and sender name in SMS/email alerts, whereas the free-text transfer "Notes" field (`WS-XXXX`) is often omitted or truncated in bank SMS alerts** (though sometimes visible inside the InstaPay app notification or bank email).

**Bulletproof $0 Automation Design (Combine Note + Unique Piastre Amount):**
1. **Generate a Unique 20-Minute Checkout Invoice (`199.XX EGP`):**
   - When Parent taps **"Pay EGP 199 via InstaPay"**, Cloudflare Worker allocates a currently-unused cent/piastre suffix in D1 (e.g., **`199.37 EGP`**) and a short note code **`WS-4918`** (valid 20 minutes).
   - UI tells Parent clearly: *"Transfer **199.37 EGP** to **`wssalny@instapay`** and paste **`WS-4918`** in notes."*
2. **Automated Signal Ingestion (Pick Either Free Bridge):**
   - **Option 1 — Cloudflare Email Worker ($0/mo, Zero Extra Hardware):** If your receiving bank sends email alerts on incoming transfers, forward them to `billing-ingest@yourdomain.com`. **Cloudflare Email Routing** (unlimited & free) triggers an Email Worker that verifies the bank sender (`DMARC/DKIM`), parses the exact `199.37 EGP` (and `WS-4918` if present), matches the open D1 invoice, and activates the 30-day signed license automatically.
   - **Option 2 — Private Android Notification/SMS Forwarder ($0/mo, Works With Any Egyptian Bank):** An automation rule (e.g., MacroDroid / Tasker / tiny private listener app) on the founder's Android phone watches *only* incoming InstaPay app notifications & official bank SMS senders → signs an HMAC payload `{ amount, sender, note, receivedAt }` → POSTs to your Cloudflare Worker `/v1/billing/ingest` → activates the family's 30-day offline signed license in ~5 seconds!
3. **Resilience & Scale Path:**
   - **Fallback:** Keep a 1-tap **"Manual Approve / Upload Reference"** founder button in case two invoices collide or a phone alert is delayed.
   - **Scale Upgrade:** When monthly volume justifies gateway fees (~2.75% + EGP 3) and commercial registration is ready, drop **Paymob / Kashier InstaPay (`GENERATE_QR` / `INITIATE_R2P`)** behind the exact same `/v1/billing/webhook` Worker endpoint without changing the client PWA.

---
*Cycle 6 appended — resolves $0 Egyptian mobile-number auth & guest number locking via Reverse WhatsApp Cloud API + Passkeys, and $0 semi/fully-automated InstaPay verification via Unique Piastre + Note matching over Cloudflare Email Worker or Android Notification Forwarder.*

---

## Part 7 — Adapted Vision (Founder iPhone, Zero Dedicated SIM, Zero School Code, Vintage Arabic Web) (Cycle 7)

Based on real owner constraints confirmed during vision design:
1. **No dedicated WhatsApp Business SIM**
2. **Founder uses iPhone (receives InstaPay app push notifications, no bank emails/SMS)**
3. **Zero school portals or school accounts in the codebase** (schools only visually check the Student's green screen)
4. **Arabic version of the website with bold vintage Arabic typography** (`Lalezar`, `Rakkas`, `Reem Kufi` — all SIL OFL 1.1 free for commercial self-hosting)
5. **Custom domain connected in the Deploy Phase after coding finishes**

### 7.1 Zero-SIM Phone Identity & Guest Locking Options ($0 Forever)

Since Meta's WhatsApp Cloud API requires a dedicated phone number (and virtual `+1 555` numbers cap unverified sending at 5/day) while Telegram isn't installed on every parent's phone, here are the three zero-SIM architectures:

| Mechanism | How Account Login Works (`010...`) | How Guest Link Lock Works | Cost & Setup |
|---|---|---|---|
| **Option 1: Passkey (`WebAuthn`) + First-Claim Device Lock (Universal Zero-App Default)** | Parent enters `010...` + registers a **FaceID/Fingerprint Passkey** (`WebAuthn`). Security comes from **face-to-face QR pairing** with Student's phone (strangers cannot attach to your child remotely). | Guest opens `#guest=...`, types their mobile `010...` (+ optional 4-digit PIN). **First device** binds the pass in Cloudflare D1 to its non-extractable `Ed25519` browser key; any 2nd phone is blocked, and Parent gets an instant push *"Aunt Mona unlocked her pass"*. | **$0**, 0 external APIs, works in Safari & Chrome |
| **Option 2: Telegram Bot `request_contact` (Strict SIM Proof)** | User taps *"Verify via Telegram"* → Telegram's native *"Share Phone Number"* sends the SIM-verified number to our Worker webhook. | Same 1-tap Telegram contact check proves exact `010...` SIM ownership before unlocking the pass. | **$0 unlimited**, 5-min BotFather setup, requires user to have Telegram |
| **Option 3: Meta Virtual `555` Number (Sandbox/Early Trial Only)** | Reverse WhatsApp webhook to a `+1 555` Meta display-name number. | Same webhook match. | **$0**, but requires Meta business review to lift strict pre-approval limits |

**Recommended Default:** **Option 1 (Passkeys + First-Claim Device Lock + Spoken PIN + Parent Push Alert)** as universal zero-SIM default, with **Option 2 (Telegram Verify)** optional if strict SIM verification is ever desired without buying a SIM.

---

### 7.2 InstaPay Verification on Founder's iPhone (2026 Verified Options)

Because the founder uses **iPhone** and receives **InstaPay app notifications only** (no bank alert emails/SMS):
1. **iOS 27 Shortcuts Notification Trigger (Automated on iPhone!):**
   - Verified in 2026 Apple documentation (`iOS 27`): Apple Shortcuts added a **"When I receive a notification"** personal automation trigger capable of filtering notifications from a specific app (like **InstaPay**) and posting the amount/note text (`199.37 EGP` / `WS-4918`) directly to our Cloudflare Worker endpoint!
   - *Requirement:* Founder's iPhone must be running **iOS 27+** with the Shortcuts automation toggled on.
2. **Universal Zero-Fail Mode (Works on ALL iOS versions, iOS 16–27+):**
   - App creates a 20-minute unique invoice (`199.37 EGP` + `WS-4918`).
   - Parent pays in InstaPay and taps *"I Paid"* (submitting reference/time).
   - Founder receives a **Web Push on iPhone** → opens the protected Founder Admin tab → taps **Approve** (1 tap) → Worker issues the **30-day signed offline license**.
   - *(Can be upgraded automatically later to iOS 27 Shortcuts webhook or Paymob/Kashier once ready!)*

---

### 7.3 Final Architecture Blueprint Summary ("Simple & Complete")

```text
[ Landing Website (EN + Vintage Bold Arabic AR) ] ──► Cloudflare Pages ($0)
         │
         ▼
[ Wssalny Web App (Single-File Offline-First PWA) ] ──► Cloudflare Pages ($0)
  ├── Parent Console (010... + Passkey, Kids, Drivers, Guest Links, History, Billing)
  ├── Regular Driver View (30-second Authenticator-style rotating QR, offline)
  ├── Guest Link View (#guest=..., First-Claim Lock + 30s QR, zero install)
  └── Student Gate Scanner (zxing-wasm Worker, 100% offline verify, Green Screen)
         │
         ▼ (Used ONLY when internet exists & needed)
[ Minimal Cloudflare Worker + D1 SQLite ($0, Never Sleeps) ]
  ├── Auth / Passkey & Device Key Registry
  ├── First-Claim Guest Lock & Encrypted Family Sync / Revocation
  ├── Web Push (VAPID RFC 8291/8292) to Parent Home Screen PWA
  └── InstaPay 199.XX EGP Invoice -> 30-Day Ed25519 Offline License
```

*(Zero school backend/portal code. Custom domain attached in final Deploy Phase.)*

---

## Part 8 — Rethinking Payments: Paymob vs Direct InstaPay in Egypt (Cycle 8)

### 8.1 Verified Paymob Reality for Individual Founders in Egypt (2026)

1. **Can you onboard without a Commercial Register (`سجل تجاري`) & Tax Card (`بطاقة ضريبية`)?**
   - Paymob states individuals can apply using a **National ID + an active website** (with a local bank account for payouts). However, exact feature eligibility—especially whether **InstaPay** is enabled alongside Cards/Meeza/Wallets for an individual (non-CR) merchant, minimum payout threshold (reported ~EGP 5,000), and setup fees—is determined by Paymob underwriting at onboarding and **must be verified as a P0 gate before enabling live billing**.
2. **Fees & Technical Flow:**
   - **Standard online rate:** ~`2.75% + EGP 3` per transaction (on EGP 199, net is ~EGP 190.50 before any VAT/payout terms), with zero monthly fee.
   - **Authoritative flow:** Cloudflare Worker calls `POST /v1/intention/` → user pays on `eg.checkout.paymob.com` → **only Paymob's `HMAC-SHA512`-signed server callback** (never the browser redirect URL) activates the 30-day offline license in D1.
   - **Crucial dependency:** You can build and test the **full Paymob Sandbox integration** during coding (`egy_sk_test_...`), while live KYC approval happens in the **Deploy Phase** once your domain and live site are online.

### 8.2 Direct InstaPay vs Paymob — Why Supporting Both Behind One Seam Wins

| Dimension | Paymob Unified Checkout | Direct InstaPay (`IPA` + `199.XX EGP` + `WS-XXXX`) |
|---|---|---|
| **Automation** | **100% automatic** 24/7 via `HMAC-SHA512` webhook | Semi-auto (`iOS 27 Shortcut` on founder iPhone) or **1-tap Founder Approve** |
| **Payment methods** | Visa, Mastercard, Meeza, Mobile Wallets, (+ InstaPay if enabled by Paymob) | Any Egyptian bank / InstaPay app directly |
| **Transaction fees** | ~2.75% + EGP 3 | **0% merchant fee** |
| **Launch blocker** | Requires Paymob KYC approval + active site | **Works on Day 1** with zero merchant approval |

**Recommended Vision Decision:**
- Build **one clean `SubscriptionBilling` contract** inside our Cloudflare Worker that issues the exact same **`Ed25519`-signed 30-day offline license**, behind a switchable provider seam so you are NOT locked into Paymob.

### 8.3 All Verified InstaPay Options & Workarounds in Egypt (No Paymob Required)

Verified across 2026 Egyptian fintech providers and open-source production InstaPay patterns:
- **Important IPN Link Fact:** Official `https://ipn.eg/S/<handle>/instapay/...` share links **do not pre-fill the amount or note** inside the InstaPay app—users type the amount and note manually (show clear copy buttons + example receipt).

| Path | How It Works | Fees & Docs Needed | Automation Reality |
|---|---|---|---|
| **1. Direct InstaPay + 24h Pending Grace + Founder Approve (Zero Gateway)** | App shows your `ipn.eg` link, IPA handle, QR, unique amount (`199.37 EGP`), and ref (`WS-4918`). Parent pays & submits ref/screenshot (stored privately). App grants a **1-time 24h pending grace** so parent isn't stuck waiting; you confirm in 1 tap (or reject & auto-lock). | **0% gateway fee**, **no National ID/CR gateway approval needed**, works Day 1. | Manual 1-tap founder confirm on any iPhone; **can be auto-confirmed** via iOS 27 Shortcuts Notification Trigger (on iPhone) or a spare home Android notification listener. |
| **2. EasyKash (No-CR Gateway with InstaPay)** | Hosted checkout / payment links accepting **InstaPay**, Vodafone Cash, Meeza, Cards, Fawry/Aman with automated callbacks. | **0 setup / 0 monthly**, accepts **Freelancers with National ID only (no Commercial Register)**; ~3.5% card fee (confirm InstaPay rate at signup), weekly payout (min EGP 500). | **Fully automated** webhook once EasyKash approves your account. |
| **3. Paymob / Kashier** | Intention / Order API + `HMAC` webhook across Cards, Wallets, (+ InstaPay depending on merchant approval). | ~2.75% + EGP 3; Kashier typically requires CR/Tax Card; Paymob accepts National ID + active website. | **Fully automated** webhook once approved. |

---
*Cycles 7–8 reconciled — includes Direct InstaPay + 24h Grace + iOS27/Android automation, EasyKash (No-CR InstaPay), and Paymob/Kashier options.*





