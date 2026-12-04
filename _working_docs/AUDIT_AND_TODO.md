# Audit and Todo

| ID | Description | Status | Evidence |
| --- | --- | --- | --- |
| GAP-001 | Replace PR #13's `site/index.html` cleanly from `site/archive/wssalny-uploaded-original.html` while keeping previous site + uploaded HTML archived under `site/archive/` | Closed | `site/index.html`, `site/archive/*`, `./scripts/verify.sh` |
| GAP-002 | Remove driver (`c1`) and mom (`c3`) character images from intro `.stg`, keeping only the student boy (`c2`) and all other graphics/cards/beams/controls | Closed | `site/index.html`, `./scripts/verify.sh` (`[2/4]` + `[4/4]`) |
| GAP-003 | Fix broken viewport overflow/clipping across all 7 sections and all screen sizes (desktop, laptop, tablet, phone portrait & landscape) so every section fits `<= 100svh` without internal scrollbars, clipping, or horizontal overflow | Closed | `site/index.html`, `./scripts/verify.sh` (`12/12` viewports pass `offsetHeight <= innerHeight`, `oy === 0`, `ox === 0`, `docOX === 0`) |
| GAP-004 | Add centralized verification (`scripts/verify.sh` + `scripts/verify_browser.mjs`) and verify break-tests fail for the right reason | Closed | `scripts/verify.sh`, `scripts/verify_browser.mjs` |
| GAP-005 | Add Wssalny brand favicon (`site/favicon.svg`) and link it in `site/index.html` | Closed | `site/favicon.svg`, `site/index.html`, `./scripts/verify.sh` |
| GAP-006 | Keep only the single main illustration per step in `#how` ("How it works") and remove the grey card background/border behind `.pn` | Closed | `site/index.html`, `scripts/verify_browser.mjs`, `./scripts/verify.sh` |
| GAP-007 | Remove `#schools` section from `site/index.html`, create `site/become-a-partner-school.html` with full partnership details + "Book a sales call" modal (name, school name, school place, phone number), link "Become a partner" from `#price`, keep `#details` opened-card image still (`animation: none`), and remove duplicate `Trial & price` from pre-scroll `.ht nav` | Closed | `site/index.html`, `site/become-a-partner-school.html`, `site/assets/wssalny-images.js`, `./scripts/verify.sh` |
