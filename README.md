# Wssalny (وصلني)

Offline-first, end-to-end encrypted school pickup authorization PWA and Cloudflare Workers API for Egyptian families (`010` / `011` / `012` / `015`).

## Core Architecture

- **Marketing Site (`site/`)**: Bilingual English (`site/index.html`, `site/become-a-partner-school.html`) and Bold Vintage Arabic RTL (`site/ar/index.html`, `site/ar/become-a-partner-school.html`) with self-hosted SIL OFL 1.1 Arabic WOFF2 fonts (`site/assets/fonts/`).
- **Offline-First PWA (`app/`, bundled to `dist/app/` via `npm run build:app`)**:
  - Passkey (`@simplewebauthn`) + 12-word recovery backup (`app/src/auth/`)
  - Non-extractable `Ed25519` (with `ECDSA P-256` fallback) identity & 30-second rotating QR pickup passes (`app/src/crypto/`, `app/src/qr/`)
  - Offline Student gate verifier with `±1` 30-second slot tolerance, anti-replay IndexedDB store, `#00D678` / `#e11d48` full-screen gate verdict, and offline WhatsApp fallback (`app/src/ui/gate-overlay.js`)
  - Single-use `#guest=` First-Claim Lock & encrypted Service Worker Web Push notifications (`app/sw.js`)
- **Cloudflare Worker + D1 Backend (`worker/`)**:
  - 14-table SQLite D1 schema (`worker/migrations/0001_init.sql`) storing zero plaintext student/adult PII or GPS data
  - Authoritative 30-day free trial + EGP 199/month **EasyKash** DirectPay & HMAC-SHA512 webhook settlement (`worker/src/routes/billing.js`, `worker/src/routes/license.js`)
  - Partner school sales-call intake (`POST /v1/leads/partner-call`)

## Verification

```bash
npm run build:app
npm test
bash scripts/verify.sh
```

Architecture & system contract: [`docs/WSSALNY_SYSTEM_CONTRACT.md`](docs/WSSALNY_SYSTEM_CONTRACT.md) and [`docs/WSSALNY_EXECUTION_PLAN.md`](docs/WSSALNY_EXECUTION_PLAN.md).
