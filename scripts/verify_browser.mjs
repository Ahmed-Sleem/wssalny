// Browser layout & interaction verifier for site/index.html.
// Checks viewport-fit invariants (offsetHeight <= innerHeight, scrollHeight <= clientHeight,
// scrollWidth <= clientWidth) across desktop, laptop, tablet, and mobile screens plus UI flows.

import { chromium } from "/tmp/pw/node_modules/playwright-core/index.mjs";
import sparticuz from "/tmp/pw/node_modules/@sparticuz/chromium/build/index.js";
import path from "node:path";

const VIEWPORTS = [
  { name: "desktop-1920x1080", width: 1920, height: 1080 },
  { name: "desktop-1440x900", width: 1440, height: 900 },
  { name: "laptop-1365x768", width: 1365, height: 768 },
  { name: "laptop-1280x720", width: 1280, height: 720 },
  { name: "tablet-land-1024x768", width: 1024, height: 768 },
  { name: "tablet-768x1024", width: 768, height: 1024 },
  { name: "phone-414x896", width: 414, height: 896 },
  { name: "phone-390x844", width: 390, height: 844 },
  { name: "phone-375x667", width: 375, height: 667 },
  { name: "phone-320x568", width: 320, height: 568 },
  { name: "phone-land-844x390", width: 844, height: 390 },
  { name: "phone-land-667x375", width: 667, height: 375 },
];

const targetUrl = "file://" + path.resolve("site/index.html");
const browser = await chromium.launch({
  args: sparticuz.args,
  executablePath: "/tmp/chromium",
  headless: true,
});

const failures = [];

try {
  for (const vp of VIEWPORTS) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    const errors = [];
    page.on("pageerror", e => errors.push(String(e)));

    await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(250);

    const metrics = await page.evaluate(() => {
      const docOX = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      const secs = [...document.querySelectorAll("header.hero, section")].map(el => ({
        id: el.id || el.className,
        offsetH: el.offsetHeight,
        innerH: window.innerHeight,
        oy: el.scrollHeight - el.clientHeight,
        ox: el.scrollWidth - el.clientWidth,
      }));
      return { docOX, secs };
    });

    if (metrics.docOX > 0) {
      failures.push(`${vp.name}: horizontal document overflow (${metrics.docOX}px)`);
    }
    for (const s of metrics.secs) {
      if (s.offsetH > s.innerH) failures.push(`${vp.name} #${s.id}: height ${s.offsetH} > viewport ${s.innerH}`);
      if (s.oy > 0) failures.push(`${vp.name} #${s.id}: vertical overflow ${s.oy}px`);
      if (s.ox > 0) failures.push(`${vp.name} #${s.id}: horizontal overflow ${s.ox}px`);
    }

    // Open longest FAQ item and ensure #faq still fits viewport
    await page.locator(".fb").nth(6).click();
    await page.waitForTimeout(650);
    const faqOpen = await page.evaluate(() => {
      const el = document.querySelector("#faq");
      return {
        offsetH: el.offsetHeight,
        innerH: window.innerHeight,
        oy: el.scrollHeight - el.clientHeight,
      };
    });
    if (faqOpen.offsetH > faqOpen.innerH || faqOpen.oy > 0) {
      failures.push(`${vp.name} #faq (open): height=${faqOpen.offsetH}/${faqOpen.innerH}, oy=${faqOpen.oy}`);
    }
    if (errors.length) failures.push(`${vp.name} pageerror: ${errors.join("; ")}`);
    await page.close();
  }

  // Interactive flow verification on desktop and mobile
  for (const vp of [{ width: 1365, height: 768 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport: vp });
    await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(300);

    // 1. Hero characters & QR
    const heroCheck = await page.evaluate(() => ({
      chars: [...document.querySelectorAll(".stg .ch")].map(e => e.dataset.i),
      qrRects: document.querySelectorAll("#qr svg rect").length,
      stageState: document.querySelector("#stg").dataset.s,
    }));
    if (JSON.stringify(heroCheck.chars) !== JSON.stringify(["student"])) {
      failures.push(`${vp.width}x${vp.height}: expected only ['student'] in hero, got ${JSON.stringify(heroCheck.chars)}`);
    }
    if (heroCheck.qrRects < 20) failures.push(`${vp.width}x${vp.height}: QR SVG failed to render`);

    // Wait for hero animation to advance beyond state 0, then replay
    await page.waitForTimeout(1900);
    const advancedState = await page.locator("#stg").getAttribute("data-s");
    if (advancedState === "0") failures.push(`${vp.width}x${vp.height}: hero loop did not advance from state 0`);
    await page.locator(".rpl").click();
    const replayedState = await page.locator("#stg").getAttribute("data-s");
    if (replayedState !== "0") failures.push(`${vp.width}x${vp.height}: Replay did not reset to state 0`);

    // 2. Step switcher & single-image / no-grey-box invariant in #how
    const howCheck = await page.evaluate(() => {
      const pn = document.querySelector("#pn");
      const cs = getComputedStyle(pn);
      return {
        bg: cs.backgroundColor,
        shadow: cs.boxShadow,
        scnCounts: [...document.querySelectorAll("#pn .scn")].map(s => s.querySelectorAll("img").length),
      };
    });
    if (howCheck.bg !== "rgba(0, 0, 0, 0)") failures.push(`${vp.width}x${vp.height}: #pn expected transparent bg, got ${howCheck.bg}`);
    if (JSON.stringify(howCheck.scnCounts) !== JSON.stringify([1, 1, 1])) {
      failures.push(`${vp.width}x${vp.height}: expected 1 image per #how step, got ${JSON.stringify(howCheck.scnCounts)}`);
    }
    await page.locator("#sl .si").nth(1).click();
    const step2Active = await page.locator("#sl .si").nth(1).evaluate(e => e.classList.contains("on"));
    if (!step2Active) failures.push(`${vp.width}x${vp.height}: step switcher click failed`);

    // 3. Bento overlay open & Escape close
    await page.locator("#bt .bc").first().click();
    await page.waitForTimeout(950);
    const ovOpen = await page.locator("#ov").evaluate(e => e.classList.contains("show") && e.classList.contains("full"));
    if (!ovOpen) failures.push(`${vp.width}x${vp.height}: bento overlay did not open`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(950);
    const ovClosed = await page.locator("#ov").evaluate(e => !e.classList.contains("show"));
    if (!ovClosed) failures.push(`${vp.width}x${vp.height}: bento overlay did not close on Escape`);

    // 4. Scroll reveal, floating nav, price counter to 199
    await page.evaluate(() => document.querySelector("#price").scrollIntoView({ behavior: "instant" }));
    await page.waitForTimeout(1600);
    const navAndPrice = await page.evaluate(() => ({
      navShown: document.querySelector("#nav").classList.contains("show"),
      priceText: document.querySelector("#pn2").textContent.trim(),
    }));
    if (!navAndPrice.navShown) failures.push(`${vp.width}x${vp.height}: floating nav did not show on scroll`);
    if (navAndPrice.priceText !== "199") failures.push(`${vp.width}x${vp.height}: price counter ended at ${navAndPrice.priceText}, expected 199`);

    await page.close();
  }
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.error("BROWSER VERIFICATION FAILED:\n- " + failures.join("\n- "));
  process.exit(1);
}
console.log(`Browser verification passed across all ${VIEWPORTS.length} viewports and interactive flows.`);
