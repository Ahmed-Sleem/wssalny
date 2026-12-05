# Changelog

## 2026-12-04 session 1

- Rebuilt `site/index.html` cleanly from `site/archive/wssalny-uploaded-original.html` while keeping `site/archive/` intact (previous site + uploaded original HTML).
- Removed the driver and mom illustrations from the intro hero stage while keeping the boy student illustration and all graphics, cards, SVG beams, stickers, captions, and animations.
- Made all 7 sections (`header.hero`, `#how`, `#details`, `#schools`, `#price`, `#faq`, `.ct`) and `#ov` overlay fully adaptive across PC, laptop, tablet, mobile portrait, and mobile landscape so every section fits within `<= 100svh` with zero clipping, zero internal scrollbars, and zero horizontal overflow.
- Added `site/favicon.svg` matching the Wssalny brand mark (`#00D678` rounded square with `#0b0f0d` checkmark) and linked it in `site/index.html`.
- Updated `#how` ("Three steps. One clear flow.") to keep only the single main illustration per step (`driver`, `phones`, `mom`), centered without the grey box background/border.
- Extracted shared illustrations into `site/assets/wssalny-images.js`, removed the inline `#schools` section from `site/index.html`, created `site/become-a-partner-school.html` with full partnership details and a "Book a sales call" modal form (name, school name, school place, phone number), updated the `#price` School partnership CTA from disabled `Contact sales` to `Become a partner`, removed the floating image animation inside `#details` card overlays, and removed the duplicate `Trial & price` link from the pre-scroll header menu.
- Added a step-by-step animated `#splash` preloader building the Wssalny favicon logo (`site/favicon.svg`) and opening only at a complete cycle boundary once all images finish loading; removed `#how` illustration disclaimer caption, removed the hero `Concept for Egyptian families · 30-day trial` badge, removed all demo/concept/static wording across both pages, and simplified the footer to `© Wssalny`.
- Added `scripts/verify.sh` and `scripts/verify_browser.mjs` and verified all 12 viewports, interactive flows, secret scan, and break-tests (`ALL VERIFICATION CHECKS PASSED.`).
- Branch state: committed, pushed, and merged via PR into `main` to deploy GitHub Pages.

## 2026-12-04 session 2

- Studied `OTA_SHELL_APP_ARCHITECTURE_PLAYBOOK.md` and `PLAN_CREATION_PLAYBOOK.md`; completed iterative browser/crypto/payment research and documented exploratory options in `docs/WSSALNY_WEB_ONPREM_ARCHITECTURE_STUDY.md`.
- Locked Wssalny full-app vision with owner (95% offline single-file PWA on Cloudflare Pages + minimal Workers/D1 edge, 30s rotating QR, Passkeys + First-Claim Guest Lock, EasyKash EGP 199/mo subscription, zero school portal code, Bold Vintage Arabic website, custom domain at Deploy Phase).
- Authored chunk-by-chunk (Chunks A–F) the audited execution plan (`docs/WSSALNY_EXECUTION_PLAN.md`, P0–P9), detailed system/crypto/billing contract (`docs/WSSALNY_SYSTEM_CONTRACT.md`), and decision/source/risk ledgers (`docs/WSSALNY_DECISIONS_AND_SOURCES.md`).
- Added durable planning consistency guard `scripts/verify_plan.mjs` (wired into `scripts/verify.sh`) and verified deliberate guard mutation & restore.
- Completed post-plan full audit across `WSSALNY_EXECUTION_PLAN.md`, `WSSALNY_SYSTEM_CONTRACT.md`, and `WSSALNY_DECISIONS_AND_SOURCES.md` (resolved stale drafting banners, offline `WS1` text-paste/QR-image-pick camera fallback, `users`/`families` authority names, Co-Parent invite/join + Guest `familySyncKey` isolation, late Fawry/kiosk `expired -> paid` atomic callback guard, `P8` `worker/src/routes/leads.js`, and hardened `scripts/verify_plan.mjs` against stale status markers).
