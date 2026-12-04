# Changelog

## 2026-12-04 session 1

- Rebuilt `site/index.html` cleanly from `site/archive/wssalny-uploaded-original.html` while keeping `site/archive/` intact (previous site + uploaded original HTML).
- Removed the driver and mom illustrations from the intro hero stage while keeping the boy student illustration and all graphics, cards, SVG beams, stickers, captions, and animations.
- Made all 7 sections (`header.hero`, `#how`, `#details`, `#schools`, `#price`, `#faq`, `.ct`) and `#ov` overlay fully adaptive across PC, laptop, tablet, mobile portrait, and mobile landscape so every section fits within `<= 100svh` with zero clipping, zero internal scrollbars, and zero horizontal overflow.
- Added `site/favicon.svg` matching the Wssalny brand mark (`#00D678` rounded square with `#0b0f0d` checkmark) and linked it in `site/index.html`.
- Updated `#how` ("Three steps. One clear flow.") to keep only the single main illustration per step (`driver`, `phones`, `mom`), centered without the grey box background/border.
- Added `scripts/verify.sh` and `scripts/verify_browser.mjs` and verified all 12 viewports, interactive flows, secret scan, and break-tests (`ALL VERIFICATION CHECKS PASSED.`).
- Branch state: committed, pushed, and merged via PR into `main` to deploy GitHub Pages.
