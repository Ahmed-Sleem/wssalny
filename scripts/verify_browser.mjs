// Browser layout & interaction verifier for site/index.html and site/become-a-partner-school.html.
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

const indexUrl = "file://" + path.resolve("site/index.html");
const partnerUrl = "file://" + path.resolve("site/become-a-partner-school.html");
const arIndexUrl = "file://" + path.resolve("site/ar/index.html");
const arPartnerUrl = "file://" + path.resolve("site/ar/become-a-partner-school.html");
const browser = await chromium.launch({
  args: sparticuz.args,
  executablePath: "/tmp/chromium",
  headless: true,
});

const failures = [];

async function checkViewportLayout(pageUrl, pageLabel, longestFaqIndex) {
  for (const vp of VIEWPORTS) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    const errors = [];
    page.on("pageerror", e => errors.push(String(e)));

    await page.goto(pageUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(220);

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
      failures.push(`${pageLabel} ${vp.name}: horizontal document overflow (${metrics.docOX}px)`);
    }
    for (const s of metrics.secs) {
      if (s.offsetH > s.innerH) failures.push(`${pageLabel} ${vp.name} #${s.id}: height ${s.offsetH} > viewport ${s.innerH}`);
      if (s.oy > 0) failures.push(`${pageLabel} ${vp.name} #${s.id}: vertical overflow ${s.oy}px`);
      if (s.ox > 0) failures.push(`${pageLabel} ${vp.name} #${s.id}: horizontal overflow ${s.ox}px`);
    }

    if (await page.locator("#splash").count()) {
      await page.waitForFunction(() => document.body.classList.contains("ready"), { timeout: 6000 });
    }

    // Open longest FAQ item and ensure #faq still fits viewport
    await page.locator(".fb").nth(longestFaqIndex).click();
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
      failures.push(`${pageLabel} ${vp.name} #faq (open): height=${faqOpen.offsetH}/${faqOpen.innerH}, oy=${faqOpen.oy}`);
    }
    if (errors.length) failures.push(`${pageLabel} ${vp.name} pageerror: ${errors.join("; ")}`);
    await page.close();
  }
}

try {
  await checkViewportLayout(indexUrl, "index", 6);
  await checkViewportLayout(partnerUrl, "partner", 3);
  await checkViewportLayout(arIndexUrl, "ar-index", 2);
  await checkViewportLayout(arPartnerUrl, "ar-partner", 2);

  // Interactive flow verification on desktop and mobile
  for (const vp of [{ width: 1365, height: 768 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport: vp });
    await page.goto(indexUrl, { waitUntil: "domcontentloaded" });

    // 0. Splash screen must NOT open mid-cycle even after images load, and must open after >= 1 complete cycle
    await page.waitForTimeout(700);
    const midCycle = await page.evaluate(() => ({
      splashing: document.body.classList.contains("splashing"),
      done: document.querySelector("#splash").classList.contains("done"),
      allImgsLoaded: [...document.querySelectorAll("img")].every(i => i.complete && i.naturalWidth > 0),
    }));
    if (!midCycle.splashing || midCycle.done) {
      failures.push(`${vp.width}x${vp.height}: splash opened mid-cycle at 700ms (splashing=${midCycle.splashing}, done=${midCycle.done})`);
    }
    await page.waitForFunction(() => document.body.classList.contains("ready"), { timeout: 5000 });
    const afterCycle = await page.evaluate(() => ({
      cycles: Number(document.querySelector("#splash").dataset.cycles || 0),
      done: document.querySelector("#splash").classList.contains("done"),
      allImgsLoaded: [...document.querySelectorAll("img")].every(i => i.complete && i.naturalWidth > 0),
    }));
    if (afterCycle.cycles < 1 || !afterCycle.done || !afterCycle.allImgsLoaded) {
      failures.push(`${vp.width}x${vp.height}: splash completion invalid (${JSON.stringify(afterCycle)})`);
    }
    await page.waitForTimeout(300);

    // 1. Hero characters, pre-scroll menu, removed #schools, QR
    const heroCheck = await page.evaluate(() => ({
      chars: [...document.querySelectorAll(".stg .ch")].map(e => e.dataset.i),
      qrRects: document.querySelectorAll("#qr svg rect").length,
      hasSchoolsSection: !!document.querySelector("#schools"),
      hasHowCap: !!document.querySelector("#how .cap"),
      hasHeroKk: !!document.querySelector(".hero .kk"),
      htNavHrefs: [...document.querySelectorAll(".ht nav a")].map(a => a.getAttribute("href")),
      seePriceHref: document.querySelector(".ht .pl")?.getAttribute("href"),
    }));
    if (JSON.stringify(heroCheck.chars) !== JSON.stringify(["student"])) {
      failures.push(`${vp.width}x${vp.height}: expected only ['student'] in hero, got ${JSON.stringify(heroCheck.chars)}`);
    }
    if (heroCheck.qrRects < 20) failures.push(`${vp.width}x${vp.height}: QR SVG failed to render`);
    if (heroCheck.hasSchoolsSection) failures.push(`${vp.width}x${vp.height}: #schools section still present in index.html`);
    if (heroCheck.hasHowCap) failures.push(`${vp.width}x${vp.height}: #how .cap disclaimer still present`);
    if (heroCheck.hasHeroKk) failures.push(`${vp.width}x${vp.height}: hero .kk badge still present`);
    if (heroCheck.htNavHrefs.includes("#price")) failures.push(`${vp.width}x${vp.height}: pre-scroll .ht nav still has #price`);
    if (heroCheck.seePriceHref !== "#price") failures.push(`${vp.width}x${vp.height}: header See price link missing`);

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

    // 3. Bento overlay open, stillness check (no image animation), and Escape close
    await page.locator("#bt .bc").first().click();
    await page.waitForTimeout(950);
    const ovCheck = await page.evaluate(() => {
      const ov = document.querySelector("#ov");
      const img = document.querySelector("#oc .vis img");
      const vis = document.querySelector("#oc .vis");
      return {
        open: ov.classList.contains("show") && ov.classList.contains("full"),
        imgAnim: img ? getComputedStyle(img).animationName : null,
        visTransform: vis ? getComputedStyle(vis).transform : null,
      };
    });
    if (!ovCheck.open) failures.push(`${vp.width}x${vp.height}: bento overlay did not open`);
    if (ovCheck.imgAnim !== "none") failures.push(`${vp.width}x${vp.height}: overlay image must have no animation, got ${ovCheck.imgAnim}`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(950);
    const ovClosed = await page.locator("#ov").evaluate(e => !e.classList.contains("show"));
    if (!ovClosed) failures.push(`${vp.width}x${vp.height}: bento overlay did not close on Escape`);

    // 4. Scroll reveal, floating nav, price counter to 199, and Become a partner navigation
    await page.evaluate(() => document.querySelector("#price").scrollIntoView({ behavior: "instant" }));
    await page.waitForTimeout(1600);
    const navAndPrice = await page.evaluate(() => ({
      navShown: document.querySelector("#nav").classList.contains("show"),
      priceText: document.querySelector("#pn2").textContent.trim(),
      partnerBtnText: document.querySelector("#price .pk:nth-child(2) a.btn")?.textContent.trim(),
    }));
    if (!navAndPrice.navShown) failures.push(`${vp.width}x${vp.height}: floating nav did not show on scroll`);
    if (navAndPrice.priceText !== "199") failures.push(`${vp.width}x${vp.height}: price counter ended at ${navAndPrice.priceText}, expected 199`);
    if (navAndPrice.partnerBtnText !== "Become a partner") failures.push(`${vp.width}x${vp.height}: expected 'Become a partner' button, got ${navAndPrice.partnerBtnText}`);

    // 5. Navigate to become-a-partner-school.html and test Book a sales call modal
    await page.locator("#price .pk:nth-child(2) a.btn").click();
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(250);
    if (!page.url().endsWith("become-a-partner-school.html")) {
      failures.push(`${vp.width}x${vp.height}: Become a partner link navigated to ${page.url()}`);
    }

    await page.locator("header .btn").first().click();
    await page.waitForTimeout(250);
    const modalOpen = await page.locator("#callModal").evaluate(e => e.classList.contains("open"));
    if (!modalOpen) failures.push(`${vp.width}x${vp.height}: Book a sales call modal did not open`);

    // Empty submit should trigger validation error
    await page.locator("#callForm button[type='submit']").click();
    const errShown = await page.locator("#callErr").evaluate(e => e.classList.contains("show"));
    if (!errShown) failures.push(`${vp.width}x${vp.height}: empty sales call form did not show validation error`);

    // Valid submit should POST to /v1/leads/partner-call and show summary
    await page.route("**/v1/leads/partner-call", route =>
      route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ ok: true, data: { leadId: "lead-test-1", submittedAt: 1780000000 } }) })
    );
    await page.fill("#f-name", "Mona Hassan");
    await page.fill("#f-school", "Nile International School");
    await page.fill("#f-place", "New Cairo, Tagamoa");
    await page.fill("#f-phone", "+20 10 1234 5678");
    await page.locator("#callForm button[type='submit']").click();
    await page.waitForTimeout(200);
    const submitState = await page.evaluate(() => ({
      okShown: document.querySelector("#callSuccess").classList.contains("show"),
      summaryText: document.querySelector("#okSummary").textContent,
    }));
    if (!submitState.okShown) failures.push(`${vp.width}x${vp.height}: sales call confirmation did not appear`);
    for (const val of ["Mona Hassan", "Nile International School", "New Cairo, Tagamoa", "+20 10 1234 5678", "lead-test-1"]) {
      if (!submitState.summaryText.includes(val)) failures.push(`${vp.width}x${vp.height}: confirmation missing '${val}'`);
    }

    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    const modalClosed = await page.locator("#callModal").evaluate(e => !e.classList.contains("open"));
    if (!modalClosed) failures.push(`${vp.width}x${vp.height}: sales call modal did not close on Escape`);

    await page.close();
  }
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.error("BROWSER VERIFICATION FAILED:\n- " + failures.join("\n- "));
  process.exit(1);
}
console.log(`Browser verification passed across all ${VIEWPORTS.length} viewports on both pages and interactive flows.`);
