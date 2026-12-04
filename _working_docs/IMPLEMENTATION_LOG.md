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
