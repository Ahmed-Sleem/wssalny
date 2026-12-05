#!/usr/bin/env bash
# Centralized verification for the Wssalny static site.
# Validates archive preservation, hero character/graphic rules, partner school page,
# JS syntax, secret hygiene, and multi-viewport layout + interactions.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "[1/4] Checking repository structure and archive files..."
for required in \
  "site/index.html" \
  "site/become-a-partner-school.html" \
  "site/ar/index.html" \
  "site/ar/become-a-partner-school.html" \
  "site/assets/fonts/rakkas-arabic-400-normal.woff2" \
  "site/assets/fonts/lalezar-arabic-400-normal.woff2" \
  "site/assets/fonts/cairo-arabic-400-normal.woff2" \
  "site/assets/wssalny-images.js" \
  "site/favicon.svg" \
  "site/archive/wssalny-uploaded-original.html" \
  "site/archive/site-index-before-uploaded-replacement.html" \
  "site/archive/favicon.svg" \
  "docs/MASTER_PROJECT_BLUEPRINT.md"
do
  if [[ ! -s "$required" ]]; then
    echo "FAIL: Missing or empty required file: $required" >&2
    exit 1
  fi
done

echo "[2/4] Checking hero character constraints, removed sections, menu, partner page, and JS syntax..."
node -e '
const fs = require("fs");
const vm = require("vm");
const html = fs.readFileSync("site/index.html", "utf8");
const partnerHtml = fs.readFileSync("site/become-a-partner-school.html", "utf8");
const imgJs = fs.readFileSync("site/assets/wssalny-images.js", "utf8");

// Hero stage checks
const stgMatch = html.match(/<div class="stg"[\s\S]*?<\/header>/);
if (!stgMatch) throw new Error("Missing hero stage");
const heroHtml = stgMatch[0];

if (!heroHtml.includes("data-i=\"student\"")) throw new Error("Hero missing student character");
if (heroHtml.includes("data-i=\"driver\"")) throw new Error("Hero must not contain driver character");
if (heroHtml.includes("data-i=\"mom\"")) throw new Error("Hero must not contain mom character");

for (const marker of ["class=\"arch\"", "data-i=\"clock\"", "data-i=\"qrs\"", "data-i=\"gate\"", "class=\"bm\"", "class=\"cd pa\"", "class=\"cd pb\"", "class=\"cd pc\"", "class=\"rpl\"", "class=\"dm\""]) {
  if (!heroHtml.includes(marker)) throw new Error("Hero missing expected graphic/control: " + marker);
}

// Pre-scroll header menu must not contain duplicate Trial & price link
const htNavMatch = html.match(/<div class="ht">[\s\S]*?<nav>([\s\S]*?)<\/nav>/);
if (!htNavMatch) throw new Error("Missing .ht nav in header");
if (htNavMatch[1].includes("#price")) throw new Error("Pre-scroll .ht nav must not contain #price (See price link already exists)");
if (!html.includes("class=\"pl\" href=\"#price\">See price")) throw new Error("Missing See price link in header");

// Removed #schools section and updated CTA checks
if (html.includes("id=\"schools\"")) throw new Error("#schools section must be removed from site/index.html");
if (html.includes("href=\"#schools\"")) throw new Error("Stale #schools link found in site/index.html");
if (html.includes("Contact sales")) throw new Error("Stale Contact sales button found in site/index.html");
if (!html.includes("href=\"become-a-partner-school.html\">Become a partner</a>")) {
  throw new Error("Missing Become a partner link to become-a-partner-school.html");
}

// Detail overlay image must not animate
if (/\.og \.vis img\{[^}]*animation:\s*fl/.test(html)) {
  throw new Error("Opened detail card image must not have floating animation");
}

// No concept/demo/static disclaimer strings & clean footer across EN, AR, and README
const arIndexHtml = fs.readFileSync("site/ar/index.html", "utf8");
const arPartnerHtml = fs.readFileSync("site/ar/become-a-partner-school.html", "utf8");
const readmeMd = fs.readFileSync("README.md", "utf8");
if (/\bconcept\s+demo\b/i.test(readmeMd)) {
  throw new Error("README.md must not contain stale concept demo wording");
}
for (const doc of [
  { name: "site/index.html", text: html },
  { name: "site/become-a-partner-school.html", text: partnerHtml },
  { name: "site/ar/index.html", text: arIndexHtml },
  { name: "site/ar/become-a-partner-school.html", text: arPartnerHtml }
]) {
  if (/\b(concept|demo|static|planned|unavailable)\b/i.test(doc.text)) {
    throw new Error(doc.name + " must not contain concept/demo/static/planned/unavailable wording");
  }
  if (!doc.text.includes("<div>© Wssalny</div>")) {
    throw new Error(doc.name + " footer must be © Wssalny");
  }
}
for (const arDoc of [
  { name: "site/ar/index.html", text: arIndexHtml, ids: ["splash", "top", "how", "price", "faq", "nav"] },
  { name: "site/ar/become-a-partner-school.html", text: arPartnerHtml, ids: ["top", "overview", "scope", "faq", "nav", "callModal", "callForm"] }
]) {
  if (!arDoc.text.includes("dir=\"rtl\"") || !arDoc.text.includes("lang=\"ar\"")) {
    throw new Error(arDoc.name + " must declare dir=rtl and lang=ar");
  }
  if (/fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(arDoc.text)) {
    throw new Error(arDoc.name + " must use self-hosted fonts instead of Google Fonts CDN");
  }
  if (!arDoc.text.includes("href=\"../favicon.svg\"")) throw new Error(arDoc.name + " missing ../favicon.svg");
  for (const id of arDoc.ids) {
    if (!arDoc.text.includes(`id="${id}"`)) throw new Error(`${arDoc.name} missing element id: ${id}`);
  }
  const sm = arDoc.text.match(/<script>([\s\S]*?)<\/script>/);
  if (!sm) throw new Error(arDoc.name + " missing inline script");
  new vm.Script(sm[1]);
}
if (!html.includes("href=\"/app/\"")) throw new Error("site/index.html CTA must link to /app/");
if (!arIndexHtml.includes("href=\"/app/\"")) throw new Error("site/ar/index.html CTA must link to /app/");
if (!partnerHtml.includes("/v1/leads/partner-call") || !arPartnerHtml.includes("/v1/leads/partner-call")) {
  throw new Error("Partner school forms must post to /v1/leads/partner-call");
}
if (html.includes("Concept illustrations only")) throw new Error("#how caption must be removed");
if (html.includes("Egyptian families · 30-day")) throw new Error("Removed hero .kk badge still present");

for (const doc of [
  { name: "site/index.html", text: html, ids: ["splash", "top", "how", "details", "price", "faq", "nav", "ov"] },
  { name: "site/become-a-partner-school.html", text: partnerHtml, ids: ["top", "overview", "flow", "scope", "faq", "nav", "callModal", "callForm"] }
]) {
  if (!doc.text.includes("href=\"favicon.svg\"")) throw new Error(doc.name + " missing favicon.svg link");
  for (const id of doc.ids) {
    if (!doc.text.includes(`id="${id}"`)) throw new Error(`${doc.name} missing element id: ${id}`);
  }
  const scriptMatch = doc.text.match(/<script>([\s\S]*?)<\/script>/);
  if (!scriptMatch) throw new Error(doc.name + " missing inline script");
  new vm.Script(scriptMatch[1]);
}
new vm.Script(imgJs);
console.log("Static HTML/JS checks passed.");
'

echo "[2.5/4] Checking planning artifacts & traceability invariants..."
node "$ROOT_DIR/scripts/verify_plan.mjs"

echo "[2.6/4] Checking JS module syntax, single-source rules, and unit/contract tests..."
node -e '
const fs = require("fs");
const path = require("path");
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (/\.(mjs|js)$/.test(ent.name)) out.push(p);
  }
  return out;
}
const files = [...walk("shared"), ...walk("app/src"), ...walk("worker/src"), ...walk("scripts"), ...walk("tests")];
for (const f of files) {
  const txt = fs.readFileSync(f, "utf8");
  if ((f.startsWith("app/") || f.startsWith("worker/")) && /paymob/i.test(txt)) {
    throw new Error("Forbidden legacy billing provider reference in " + f);
  }
  if (f !== "shared/protocol.js" && /function\s+normalizeEgyptPhone/.test(txt)) {
    throw new Error("Duplicate normalizeEgyptPhone() outside shared/protocol.js in " + f);
  }
}
console.log(`Checked ${files.length} JS modules for single-source and exclusion rules.`);
'
node --test tests/*.test.mjs

echo "[3/4] Running secret scan on tracked/site files..."
if grep -rnE '(ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (RSA|EC|OPENSSH) PRIVATE KEY-----)' site/ docs/ scripts/ shared/ app/ worker/ 2>/dev/null; then
  echo "FAIL: Potential secret detected!" >&2
  exit 1
fi
echo "Secret scan clean."

echo "[4/4] Running multi-viewport browser & interaction checks..."
if [[ -x "/tmp/chromium" && -d "/tmp/pw/node_modules/playwright-core" ]]; then
  LD_LIBRARY_PATH="/tmp/al2023/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" node "$ROOT_DIR/scripts/verify_browser.mjs"
else
  echo "SKIP: Headless Chromium (/tmp/chromium) not present in this environment."
  exit 1
fi

echo "ALL VERIFICATION CHECKS PASSED."
