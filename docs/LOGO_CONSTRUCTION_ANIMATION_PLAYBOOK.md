# Architectural SVG Logo Construction Animation — Agent Playbook

Use this playbook to create the **step-by-step precision SVG construction animation** for **any logo, icon, or brand mark**, in **any context** (fullscreen splash screen, hero stage, scroll-triggered section reveal, card showcase, or looping loader).

> **Who this is for:** Any coding agent implementing this effect. Follow every step **in order**. Do not improvise shortcuts, skip the gating logic, or replace the user's real icon geometry with generic placeholder shapes.

---

## 1. How to Think Before Writing Any Code

Never treat a logo reveal as a cheap fade-in or spin. Think like an architectural motion designer drafting a real blueprint into a finished emblem:

1. **Extract the REAL geometry first.**
   - Read the target icon/SVG (`favicon.svg`, brand logo SVG, or vector paths).
   - Record its exact `viewBox`, outer silhouette (`<rect rx="...">`, `<circle>`, `<path>`, `<polygon>`), inner foreground strokes/cuts, exact hex colors, stroke widths, `stroke-linecap`, and `stroke-linejoin`.
   - **Rule:** When the animation finishes at `90%–100%` of a cycle, the rendered mark MUST match the user's actual icon pixel-for-pixel (shape, proportions, radius, stroke weight, colors).

2. **Give the icon a padded studio canvas (`viewBox`).**
   - Never animate drafting rings or pulses inside a tight `0 0 64 64` viewBox—the rings and impact halo will get clipped at the edges.
   - Wrap a `64×64` icon inside a centered `160×160` stage (`<g transform="translate(48, 48)">`), or generally:
     - `padding = iconSize * 0.75`
     - `canvasSize = iconSize + 2 * padding`
     - `center = canvasSize / 2`
   - Always set `overflow: visible` on the `<svg>`.

3. **Decompose the icon into 6 distinct motion layers.**
   Instead of animating one element at once, stagger six purposeful phases across one clean cycle (`CYCLE_MS = 1850ms`):
   1. **Precision Drafting Grid & Calibration (`0% → 45%`, fades out `62% → 84%`)**: compass rings, center axes, 45° diagonals, corner-radius tangent circles matched to the icon's curves, and cardinal tick dots.
   2. **Dual-Stagger Wireframe Trace (`18% → 62%`, fades out `70% → 85%`)**: neutral wireframe of the outer silhouette, followed ~7% later by a brand-accent wireframe trace.
   3. **Clipped Surface Fill + Specular Sheen Sweep (`45% → 72%` fill, `58% → 84%` sheen)**: solid brand-color fill emerging from center inside an exact `<clipPath>` of the silhouette, crossed by a soft diagonal light sheen.
   4. **Guided Inner Mark Forging (`60% → 87%`)**: faint construction guide path slightly ahead of the bold final foreground stroke/cutout.
   5. **Lock-In Impact Halo (`80% → 100%`)**: a crisp perimeter pulse expanding outward and fading just as the foreground mark finishes drawing.
   6. **Brand Lockup / Wordmark (`72% → 100%`, optional)**: brand name gliding up with tightening `letter-spacing` and holding cleanly.

4. **Use universal SVG path tricks so you never have to compute path pixel lengths.**
   - Add `pathLength="100"` to **every** stroked `<circle>`, `<rect>`, `<line>`, and `<path>`.
   - Then `stroke-dasharray: 100; stroke-dashoffset: 100;` → `0` works identically for **any** geometry regardless of size or complexity.
   - Always set explicit `transform-origin` in SVG user units (e.g. `transform-origin: 80px 80px;`) or `transform-box: fill-box; transform-origin: center;`—otherwise CSS `scale()`/`rotate()` pivots around `(0, 0)` (top-left corner) and flies off-center!

---

## 2. Exact Timing & Choreography Blueprint (`1.85s` Master Cycle)

Every element animates inside the **same `1.85s` master timeline** (keyframe percentages `0%`–`100%`). Keeping all layers on one synchronized clock prevents drift across browsers and makes cycle resets trivial.

| Phase | Timeline Window | What Happens | Keyframe Easing |
| :--- | :--- | :--- | :--- |
| **1. Compass & Grid** | `0% → 44%` (exit `62% → 84%`) | Outer ring draws & rotates `-80° → 0°`, inner dashed ring counter-rotates `60° → 0°`, axes & diagonals expand from center, corner tangent circles draw, 4 cardinal ticks pop in. | `cubic-bezier(.22, 1, .36, 1)` |
| **2. Wireframe Trace** | `18% → 62%` (exit `70% → 85%`) | Base grey wireframe traces the outer silhouette (`18% → 54%`), accent wireframe chases it (`25% → 62%`). | `cubic-bezier(.3, 0, .2, 1)` |
| **3. Fill & Sheen** | `45% → 72%` / `58% → 84%` | Silhouette fill scales `0.32 → 1.03 → 1.0` inside `<clipPath>`, then diagonal white linear-gradient sheen sweeps across. | `cubic-bezier(.22, 1, .36, 1)` / `ease-in-out` |
| **4. Foreground Mark** | `60% → 87%` | Faint guide path traces `60% → 78%`, bold foreground stroke/paths forge cleanly `66% → 86%`. | `cubic-bezier(.4, 0, .2, 1)` |
| **5. Lock-In Pulse** | `80% → 100%` | Outer perimeter clone pulses `scale(.96 → 1.44)` while `opacity: 0 → .55 → 0`. | `cubic-bezier(.16, 1, .3, 1)` |
| **6. Wordmark + Hold** | `72% → 90%` (hold `90% → 100%`) | Optional wordmark translates `8px → 0` and tightens `letter-spacing: .06em → -.05em`, then holds still for a clean ~185ms finish. | `cubic-bezier(.22, 1, .36, 1)` |

---

## 3. Adapting the 6 Layers to ANY Icon Type

### Case A: Solid Badge + Inner Glyph (e.g., Rounded Square / Circle + Checkmark / Bolt / Letter)
- **Silhouette (`<clipPath>` & Layer 2 wireframes & Layer 3 fill & Layer 5 pulse):** Use the badge `<rect>` or `<circle>` or outer `<path>`.
- **Layer 1 Corner Tangents:** Place small construction `<circle>`s at the corner-radius centers (e.g., if `64×64` starts at `(48, 48)` with `rx="20"`, the top-left and bottom-right arc centers are `(68, 68)` and `(92, 92)` with `r="20"`).
- **Layer 4 Foreground Mark:** Use the inner `<path>`(s) with `fill: none`, `stroke`, `stroke-width`, `stroke-linecap="round"`, `stroke-linejoin="round"`, and `pathLength="100"`.
- **If the inner mark is a filled shape (not a stroke):** Trace its outline in Layer 4a (`stroke-dashoffset: 100 → 0`), then fade/scale its `<path fill="...">` in right behind the stroke (`74% → 86%`).

### Case B: Outline-Only Icon or Multi-Path Monogram (No Background Badge)
- **Layer 1 Drafting Grid:** Keep the outer/inner compass rings, axes, and 1–2 tangent circles matching the monogram's main curves.
- **Layer 2 Wireframes:** Put ALL icon `<path>` elements inside `.sp-wire-base` and `.sp-wire-accent` (each with `pathLength="100"`), staggering their `stroke-dashoffset` slightly (`animation-delay` or keyframe offsets).
- **Layer 3 Fill + Sheen:** Put all icon paths inside `<clipPath id="sp-clip">`, then animate a full-canvas fill `<rect>` scaling from center + `.sp-sheen` sweeping across the clipped region!
- **Layer 4 Accent Highlight:** If the icon has a signature detail (a dot, underline, slash, or secondary color), draw that detail last (`68% → 86%`) so it lands with crisp hierarchy.

### Case C: Multi-Color Icon
- Keep Layer 2 wireframe in the primary brand color (or split paths by color).
- Inside `<clipPath>`, place one `<g class="sp-fill">` containing the exact colored shapes of the real SVG—they will all reveal together as one crisp solid icon, followed by the specular sheen sweep across the entire group!

### Case D: Dark Background Theme
- Swap background to `radial-gradient(circle at 50% 45%, #141917 0%, #0b0f0d 70%)`.
- Swap dark hairline drafting strokes (`rgba(11,15,13,.16)`) to subtle light hairlines (`rgba(255,255,255,.16)`).
- Keep specular sheen at lower opacity (`0.22–0.30` white) so it never blows out dark surfaces.

---

## 4. Placement Modes & Critical Lifecycle Rules

Choose the mode that matches where the animation lives. **Do NOT mix up splash-screen gating with inline section triggers.**

### Mode 1: Fullscreen Splash Screen (`#splash`) — STRICT RULES

If you are putting this animation on a **splash screen** that reveals a page/app behind it, you **MUST** obey **all 5 invariants**:

1. **NEVER dismiss in the middle of an animation cycle.**
   - Even if all images finish loading at `t = 120ms`, **DO NOT** hide the splash screen immediately!
   - The splash screen **MUST** finish the current cycle completely (`>= 1` full logo construction, `CYCLE_MS = 1850ms`) and only open at an exact cycle boundary (`setTimeout(..., CYCLE_MS)`).
2. **NEVER open before page images/media have finished loading.**
   - Track `imagesReady = false` until **every** `<img>` in the page has `complete && naturalWidth > 0` (and `img.decode()` resolves when supported, with an `error` listener so a broken image never hangs forever).
   - **Only check `if (imagesReady)` at the end of a full cycle.**
   - If `imagesReady` is still `false` when cycle 1 finishes:
     - Add `.sp-fade` (`220ms` clean fade-out of the built mark),
     - Then run Cycle 2 from `0%` (`runSplashCycle()`),
     - Repeat complete cycles until `imagesReady === true` at a cycle boundary!
3. **NEVER let blocking `<script>` tags delay splash startup.**
   - **Critical pitfall:** If you put a large `<script src="images.js"></script>` (or heavy bundle) synchronously before the splash script, the user stares at a frozen blank screen while that script downloads, AND `DOMContentLoaded` won't fire until after it downloads!
   - **Required pattern:**
     - Put `defer` on heavy data/asset scripts (`<script src="assets/images.js" defer></script>`).
     - Start `runSplashCycle()` **immediately** at parse time (`t ≈ 0ms`).
     - Bind image `src` values and call `waitAllImages().then(() => { imagesReady = true; })` inside `DOMContentLoaded` (or immediately if the deferred data is already present).
4. **Pause underlying hero entrance animations until splash opens.**
   - Put `class="splashing"` on `<body>` initially.
   - In CSS:
     ```css
     body.splashing { overflow: hidden; }
     body.splashing .hero .animate-in { animation-play-state: paused !important; }
     ```
   - When `openSplash()` runs at the cycle boundary, remove `body.splashing` and add `body.ready`—so the page's hero entrance animations begin right as the splash curtain lifts!
5. **Respect `prefers-reduced-motion: reduce`.**
   - Shorten `CYCLE_MS` (e.g. `400ms`), flatten transforms/durations, and still wait for `imagesReady` before opening.

### Mode 2: Hero Stage or Feature Showcase (Inline, Non-Blocking)
- **No** `#splash` overlay, **no** `body.splashing` scroll lock, **no** `imagesReady` gate.
- Add `.sp-run` on load (or after hero text enters) to play **once** (`forwards`), keeping the built logo visible.
- Optionally wire a `↻ Replay` button that removes `.sp-run`, forces reflow (`void el.offsetWidth`), and re-adds `.sp-run`.

### Mode 3: Scroll-Triggered Section / Card Reveal
- Observe the container with `IntersectionObserver` (`threshold: 0.25`).
- On intersection, add `.sp-run` once and call `io.unobserve(entry.target)` so it constructs cleanly when the user scrolls to it.

### Mode 4: Continuous Loader / Empty-State Loop
- Run `runCycle()` infinitely: at `CYCLE_MS`, apply `.sp-fade` for `220ms`, then restart `.sp-run`. Never snap abruptly from `100%` back to `0%`.

---

## 5. Complete Copy-Paste Reference Template

Replace `[PLACEHOLDER_*]` values with the exact target icon geometry and brand tokens.

### A. HTML Skeleton (Splash Mode shown; strip `#splash` wrapper for Inline Mode)

```html
<body class="splashing">
  <!-- For Inline Mode, use <div class="sp-stage" id="logoStage"> instead of fixed #splash -->
  <div id="splash" aria-hidden="true">
    <div class="sp-wrap">
      <!-- 160x160 padded studio viewBox centered around a 64x64 icon (48px margin each side) -->
      <svg class="sp-svg" viewBox="0 0 160 160" width="160" height="160">
        <defs>
          <!-- [REPLACE_SILHOUETTE]: Exact outer shape of your icon inside the 48..112 box -->
          <clipPath id="sp-clip">
            <rect x="48" y="48" width="64" height="64" rx="20"/>
          </clipPath>
          <linearGradient id="sp-sheen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#fff" stop-opacity="0"/>
            <stop offset="45%" stop-color="#fff" stop-opacity=".44"/>
            <stop offset="55%" stop-color="#fff" stop-opacity=".44"/>
            <stop offset="100%" stop-color="#fff" stop-opacity="0"/>
          </linearGradient>
        </defs>

        <!-- LAYER 1: Drafting Grid, Compass Rings & Tangent Circles -->
        <g>
          <circle class="sp-ring-outer" cx="80" cy="80" r="66" pathLength="100"/>
          <circle class="sp-ring-inner" cx="80" cy="80" r="50" pathLength="100"/>
          <line class="sp-axis" x1="80" y1="8" x2="80" y2="152" pathLength="100"/>
          <line class="sp-axis" x1="8" y1="80" x2="152" y2="80" pathLength="100"/>
          <line class="sp-diag" x1="28" y1="28" x2="132" y2="132" pathLength="100"/>
          <line class="sp-diag" x1="132" y1="28" x2="28" y2="132" pathLength="100"/>
          <!-- [OPTIONAL_TANGENTS]: Match corner radii or curve centers of the real icon -->
          <circle class="sp-corner" cx="68" cy="68" r="20" pathLength="100"/>
          <circle class="sp-corner" cx="92" cy="92" r="20" pathLength="100"/>
          <g class="sp-ticks">
            <circle cx="80" cy="14" r="1.8"/><circle cx="146" cy="80" r="1.8"/>
            <circle cx="80" cy="146" r="1.8"/><circle cx="14" cy="80" r="1.8"/>
          </g>
        </g>

        <!-- LAYER 5: Impact Pulse (placed behind the solid fill) -->
        <rect class="sp-pulse" x="48" y="48" width="64" height="64" rx="20"/>

        <!-- LAYER 2: Dual-Stagger Wireframe Trace -->
        <rect class="sp-wire-base" x="48" y="48" width="64" height="64" rx="20" pathLength="100"/>
        <rect class="sp-wire-accent" x="48" y="48" width="64" height="64" rx="20" pathLength="100"/>

        <!-- LAYER 3: Clipped Solid Fill + Specular Sheen Sweep -->
        <g clip-path="url(#sp-clip)">
          <rect class="sp-fill" x="48" y="48" width="64" height="64" rx="20"/>
          <rect class="sp-sheen" x="16" y="32" width="52" height="96" fill="url(#sp-sheen)"/>
        </g>

        <!-- LAYER 4: Guided Foreground Mark (translated to 48,48 for 64x64 icon coords) -->
        <g transform="translate(48,48)">
          <!-- [REPLACE_INNER_PATHS]: Exact foreground path(s) from the real SVG -->
          <path class="sp-mark-guide" d="[REPLACE_INNER_PATH_D]" pathLength="100"/>
          <path class="sp-mark" d="[REPLACE_INNER_PATH_D]" pathLength="100"/>
        </g>
      </svg>

      <!-- LAYER 6: Brand Wordmark (remove if icon-only) -->
      <div class="sp-word">[BRAND_NAME]</div>
    </div>
  </div>
</body>
```

### B. Complete CSS (Self-Contained)

```css
:root {
  --bg: #fbfcfb;
  --g3: #cdd5d0;
  --ink: #0b0f0d;
  --acc: #00D678;   /* [REPLACE_PRIMARY_BRAND_ACCENT] */
  --accd: #00A85C;  /* [REPLACE_DARKER_BRAND_ACCENT] */
}

/* Splash Lock & Entrance Sync (Splash Mode only) */
body.splashing { overflow: hidden; }
body.splashing .hero .fade,
body.splashing .hero h1 .w span { animation-play-state: paused !important; }

#splash {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: grid;
  place-items: center;
  background: radial-gradient(circle at 50% 45%, #fff 0%, var(--bg) 56%, #eef4f0 100%);
  transition: opacity .6s cubic-bezier(.22, 1, .36, 1),
              transform .65s cubic-bezier(.22, 1, .36, 1),
              visibility .65s;
}
#splash.done {
  opacity: 0;
  transform: scale(1.03);
  visibility: hidden;
  pointer-events: none;
}

.sp-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  transition: opacity .22s ease, transform .22s ease;
}
#splash.sp-fade .sp-wrap {
  opacity: 0;
  transform: scale(.96);
}
.sp-svg {
  width: clamp(132px, 22vw, 176px);
  height: auto;
  overflow: visible;
}

/* Base layer states */
.sp-ring-outer {
  fill: none; stroke: rgba(0, 168, 92, .28); stroke-width: 1.1;
  stroke-dasharray: 100; stroke-dashoffset: 100;
  transform-origin: 80px 80px; opacity: 0;
}
.sp-ring-inner {
  fill: none; stroke: rgba(11, 15, 13, .15); stroke-width: .95;
  stroke-dasharray: 3.5 3.5;
  transform-origin: 80px 80px; opacity: 0;
}
.sp-axis, .sp-diag {
  fill: none; stroke: rgba(11, 15, 13, .16); stroke-width: .85;
  stroke-dasharray: 100; stroke-dashoffset: 100; opacity: 0;
}
.sp-corner {
  fill: none; stroke: rgba(0, 168, 92, .36); stroke-width: .95;
  stroke-dasharray: 100; stroke-dashoffset: 100; opacity: 0;
}
.sp-ticks circle {
  fill: var(--accd); opacity: 0;
  transform-box: fill-box; transform-origin: center;
}
.sp-wire-base {
  fill: none; stroke: var(--g3); stroke-width: 1.6;
  stroke-dasharray: 100; stroke-dashoffset: 100; opacity: 0;
}
.sp-wire-accent {
  fill: none; stroke: var(--acc); stroke-width: 2.5;
  stroke-dasharray: 100; stroke-dashoffset: 100; opacity: 0;
}
.sp-fill {
  fill: var(--acc);
  transform-origin: 80px 80px; transform: scale(.3); opacity: 0;
}
.sp-sheen {
  opacity: 0; transform: translateX(-110px) rotate(24deg);
  transform-origin: 80px 80px;
}
.sp-mark-guide {
  fill: none; stroke: rgba(11, 15, 13, .24); stroke-width: 2;
  stroke-linecap: round; stroke-linejoin: round;
  stroke-dasharray: 100; stroke-dashoffset: 100; opacity: 0;
}
.sp-mark {
  fill: none; stroke: var(--ink); stroke-width: 7.2; /* [MATCH_ICON_STROKE_WIDTH] */
  stroke-linecap: round; stroke-linejoin: round;
  stroke-dasharray: 100; stroke-dashoffset: 100;
}
.sp-pulse {
  fill: none; stroke: var(--acc); stroke-width: 2.2;
  transform-origin: 80px 80px; opacity: 0;
}
.sp-word {
  font-size: clamp(19px, 2.8vw, 23px); font-weight: 800;
  letter-spacing: .06em; color: var(--ink);
  opacity: 0; transform: translateY(8px);
}

/* Synchronized 1.85s timeline triggered by .sp-run */
#splash.sp-run .sp-ring-outer { animation: spRingOut 1.85s cubic-bezier(.22, 1, .36, 1) forwards; }
#splash.sp-run .sp-ring-inner { animation: spRingIn  1.85s cubic-bezier(.22, 1, .36, 1) forwards; }
#splash.sp-run .sp-axis       { animation: spAxis    1.85s cubic-bezier(.22, 1, .36, 1) forwards; }
#splash.sp-run .sp-diag       { animation: spDiag    1.85s cubic-bezier(.22, 1, .36, 1) forwards; }
#splash.sp-run .sp-corner     { animation: spCorner  1.85s cubic-bezier(.22, 1, .36, 1) forwards; }
#splash.sp-run .sp-ticks circle { animation: spTicks 1.85s ease forwards; }
#splash.sp-run .sp-wire-base  { animation: spWireBase 1.85s cubic-bezier(.3, 0, .2, 1) forwards; }
#splash.sp-run .sp-wire-accent{ animation: spWireAcc  1.85s cubic-bezier(.3, 0, .2, 1) forwards; }
#splash.sp-run .sp-fill       { animation: spFill    1.85s cubic-bezier(.22, 1, .36, 1) forwards; }
#splash.sp-run .sp-sheen      { animation: spSheen   1.85s ease-in-out forwards; }
#splash.sp-run .sp-mark-guide { animation: spGuide   1.85s cubic-bezier(.22, 1, .36, 1) forwards; }
#splash.sp-run .sp-mark       { animation: spMark    1.85s cubic-bezier(.4, 0, .2, 1) forwards; }
#splash.sp-run .sp-pulse      { animation: spPulse   1.85s cubic-bezier(.16, 1, .3, 1) forwards; }
#splash.sp-run .sp-word       { animation: spWord    1.85s cubic-bezier(.22, 1, .36, 1) forwards; }

@keyframes spRingOut {
  0%        { stroke-dashoffset: 100; opacity: 0; transform: rotate(-80deg) scale(.86); }
  24%       { stroke-dashoffset: 0;   opacity: 1; transform: rotate(0deg)   scale(1); }
  64%       { opacity: 1; transform: rotate(22deg) scale(1); }
  84%, 100% { stroke-dashoffset: 0;   opacity: 0; transform: rotate(40deg)  scale(1.09); }
}
@keyframes spRingIn {
  0%        { opacity: 0;  transform: rotate(60deg)  scale(.85); }
  22%       { opacity: 1;  transform: rotate(0deg)   scale(1); }
  64%       { opacity: .9; transform: rotate(-28deg) scale(1); }
  82%, 100% { opacity: 0;  transform: rotate(-45deg) scale(1.06); }
}
@keyframes spAxis {
  0%        { stroke-dashoffset: 100; opacity: 0; }
  10%       { opacity: 1; }
  32%       { stroke-dashoffset: 0;   opacity: 1; }
  62%       { opacity: .8; }
  80%, 100% { stroke-dashoffset: 0;   opacity: 0; }
}
@keyframes spDiag {
  0%, 6%    { stroke-dashoffset: 100; opacity: 0; }
  16%       { opacity: .75; }
  38%       { stroke-dashoffset: 0;   opacity: .75; }
  62%       { opacity: .55; }
  80%, 100% { stroke-dashoffset: 0;   opacity: 0; }
}
@keyframes spCorner {
  0%, 12%   { stroke-dashoffset: 100; opacity: 0; }
  22%       { opacity: 1; }
  44%       { stroke-dashoffset: 0;   opacity: 1; }
  64%       { opacity: .85; }
  80%, 100% { stroke-dashoffset: 0;   opacity: 0; }
}
@keyframes spTicks {
  0%, 14%   { opacity: 0; transform: scale(0); }
  26%, 60%  { opacity: 1; transform: scale(1); }
  78%, 100% { opacity: 0; transform: scale(.4); }
}
@keyframes spWireBase {
  0%, 18%   { stroke-dashoffset: 100; opacity: 0; }
  26%       { opacity: 1; }
  54%       { stroke-dashoffset: 0;   opacity: 1; }
  70%       { opacity: .9; }
  84%, 100% { stroke-dashoffset: 0;   opacity: 0; }
}
@keyframes spWireAcc {
  0%, 25%   { stroke-dashoffset: 100; opacity: 0; }
  32%       { opacity: 1; }
  62%       { stroke-dashoffset: 0;   opacity: 1; }
  72%       { opacity: 1; }
  85%, 100% { stroke-dashoffset: 0;   opacity: 0; }
}
@keyframes spFill {
  0%, 45%   { transform: scale(.32); opacity: 0; }
  64%       { transform: scale(1.03); opacity: 1; }
  72%, 100% { transform: scale(1);    opacity: 1; }
}
@keyframes spSheen {
  0%, 58%   { opacity: 0; transform: translateX(-95px)  rotate(24deg); }
  66%       { opacity: 1; }
  84%       { opacity: 0; transform: translateX(125px)  rotate(24deg); }
  100%      { opacity: 0; }
}
@keyframes spGuide {
  0%, 60%   { stroke-dashoffset: 100; opacity: 0; }
  66%       { opacity: .9; }
  78%       { stroke-dashoffset: 0;   opacity: .8; }
  86%, 100% { opacity: 0; }
}
@keyframes spMark {
  0%, 66%   { stroke-dashoffset: 100; }
  86%, 100% { stroke-dashoffset: 0; }
}
@keyframes spPulse {
  0%, 80%   { opacity: 0;   transform: scale(.96); }
  86%       { opacity: .55; transform: scale(1.06); }
  100%      { opacity: 0;   transform: scale(1.44); }
}
@keyframes spWord {
  0%, 72%   { opacity: 0; transform: translateY(8px); letter-spacing: .06em; }
  90%, 100% { opacity: 1; transform: none;            letter-spacing: -.05em; }
}

@media (prefers-reduced-motion: reduce) {
  * { animation-duration: .01s !important; animation-delay: 0s !important; transition-duration: .01s !important; }
}
```

### C. Cycle-Safe & Image-Gated JS Controller (Splash Mode)

```html
<!-- IMPORTANT: Use `defer` on heavy asset scripts so splash starts animating at t = 0 -->
<script src="assets/images.js" defer></script>
<script>
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];

const splash = $("#splash");
const CYCLE_MS = matchMedia("(prefers-reduced-motion: reduce)").matches ? 400 : 1850;
let splashCycles = 0;
let imagesReady = false;

function openSplash() {
  splash.dataset.cycles = String(splashCycles);
  splash.classList.add("done");
  document.body.classList.remove("splashing");
  document.body.classList.add("ready");
}

function runSplashCycle() {
  splash.classList.remove("sp-run", "sp-fade");
  void splash.offsetWidth; // Force CSS animation restart on repeat cycles
  splash.classList.add("sp-run");

  setTimeout(() => {
    splashCycles++;
    // CRITICAL: Only evaluate exit at the exact end of a completed cycle!
    if (imagesReady) {
      openSplash();
    } else {
      splash.classList.add("sp-fade");
      setTimeout(runSplashCycle, 220);
    }
  }, CYCLE_MS);
}

// Start Cycle 1 immediately at first paint
runSplashCycle();

function waitAllImages() {
  const imgs = $$("img");
  return Promise.all(imgs.map(im => {
    if (im.complete && im.naturalWidth > 0) {
      return im.decode ? im.decode().catch(() => {}) : Promise.resolve();
    }
    return new Promise(res => {
      const ok = () => (im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(res);
      im.addEventListener("load", ok, { once: true });
      im.addEventListener("error", res, { once: true }); // Never deadlock on broken image
    });
  }));
}

function initPageAssets() {
  // 1. Populate any dynamic <img> tags or data-src attributes here FIRST
  // 2. Then wait for all <img> elements to load & decode before allowing splash exit
  waitAllImages().then(() => { imagesReady = true; });
}

if (document.readyState === "loading") {
  addEventListener("DOMContentLoaded", initPageAssets, { once: true });
} else {
  initPageAssets();
}
</script>
```

#### Inline / Scroll-Reveal JS Variant (Non-Splash Usage)

```js
// Replace `runSplashCycle()` with this when placing the animation inside a section or card:
const stage = document.querySelector("#logoStage");
const io = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    stage.classList.add("sp-run");
    io.unobserve(stage);
  }
}, { threshold: 0.25 });
io.observe(stage);

// Optional Replay handler:
function replayLogoBuild() {
  stage.classList.remove("sp-run");
  void stage.offsetWidth;
  stage.classList.add("sp-run");
}
```

---

## 6. Anti-Dumb-Agent Pitfalls (DO NOT Make These Mistakes)

| Mistake | Why It Fails | Exact Fix |
| :--- | :--- | :--- |
| **Dismissing splash inside `waitAllImages().then(openSplash)`** | Cuts off the animation mid-cycle (`t = 80ms` or `t = 400ms`), leaving half-drawn lines. | **ONLY** set `imagesReady = true` when images finish; **ONLY** call `openSplash()` inside `runSplashCycle()`'s cycle-end callback (`splashCycles++`). |
| **Putting blocking `<script src="...">` before `runSplashCycle()`** | Browser stalls on blank screen downloading JS assets before Cycle 1 even starts. | Add `defer` to asset scripts and call `runSplashCycle()` immediately. |
| **Calling `waitAllImages()` before dynamic `<img>` tags are inserted** | Resolves immediately on `0` images while hero/section images are still loading. | Populate all `<img>` tags (`innerHTML` / `src`) **first**, then call `waitAllImages()`. |
| **Using `transform: scale()` on SVG elements without `transform-origin`** | Elements scale/rotate from `(0, 0)` top-left instead of center. | Explicitly set `transform-origin: 80px 80px;` (or `transform-box: fill-box; transform-origin: center;`). |
| **Hardcoding `stroke-dasharray: 240` without measuring path length** | Stroke stops halfway or flashes fully drawn on different icons. | Put `pathLength="100"` on **every** SVG stroke element and always use `100`. |
| **Using a tight `viewBox="0 0 64 64"` without padding** | Outer compass rings and lock-in halo clip cleanly off at the edges. | Always use a padded square `viewBox` (`160×160` around a centered `64×64` mark) with `overflow: visible`. |
| **Leaving hero animations running behind the splash** | By the time splash opens at `1.85s`, hero headline animations are already over. | Use `body.splashing` to pause hero animations until `openSplash()` runs. |
| **Forgetting `error` handler in `waitAllImages()`** | One failed image permanently traps the user on the splash screen forever. | Attach `{ once: true }` to **both** `load` and `error` events. |

---

## 7. Mandatory Verification Checklist (Run Before Finishing)

After implementing the animation in a real browser (Playwright/Chromium), verify **all** of these:

1. **Visual Frame Inspection (at least 4 timestamps on `1365×768` and `390×844`):**
   - `t ≈ 450ms`: Compass rings, drafting axes, and corner tangents are clearly visible and centered (zero clipping).
   - `t ≈ 1000ms`: Wireframe has traced and solid fill is emerging cleanly inside `<clipPath>`.
   - `t ≈ 1650ms`: Foreground mark is forged, pulse has fired, and finished icon matches the target logo/favicon accurately.
   - `after exit`: Underlying page is clean, scrollable (`overflow` restored), and hero entrance has played.
2. **Mid-Cycle Guard Test (Splash Mode):**
   - At `t = 700ms` (even when images already finished loading at `< 100ms`), assert `#splash` is **NOT** `.done` and `body.classList.contains("splashing") === true`.
3. **Delayed-Asset Multi-Cycle Test (Splash Mode):**
   - Serve assets over HTTP with a `2100ms` delay on the image bundle (finishing mid-Cycle 2).
   - Assert at `t = 2350ms` that splash is **still active** (did not break Cycle 2 mid-way).
   - Assert when ready that `Number(splash.dataset.cycles) === 2` (opened cleanly at end of Cycle 2).
4. **No Horizontal/Vertical Overflow:**
   - Check `document.documentElement.scrollWidth <= document.documentElement.clientWidth` both while `#splash` is active and after it exits.
