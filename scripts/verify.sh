#!/usr/bin/env bash
# Centralized verification for the Wssalny static site.
# Validates archive preservation, hero character/graphic rules, JS syntax,
# secret hygiene, and (when Chromium is available) multi-viewport layout + interactions.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "[1/4] Checking repository structure and archive files..."
for required in \
  "site/index.html" \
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

echo "[2/4] Checking hero character constraints, graphics, sections, and JS syntax..."
node -e '
const fs = require("fs");
const vm = require("vm");
const html = fs.readFileSync("site/index.html", "utf8");

// Extract hero stage block
const stgMatch = html.match(/<div class="stg"[\s\S]*?<\/header>/);
if (!stgMatch) throw new Error("Missing hero stage");
const heroHtml = stgMatch[0];

if (!heroHtml.includes("data-i=\"student\"")) throw new Error("Hero missing student character");
if (heroHtml.includes("data-i=\"driver\"")) throw new Error("Hero must not contain driver character");
if (heroHtml.includes("data-i=\"mom\"")) throw new Error("Hero must not contain mom character");

for (const marker of ["class=\"arch\"", "data-i=\"clock\"", "data-i=\"qrs\"", "data-i=\"gate\"", "class=\"bm\"", "class=\"cd pa\"", "class=\"cd pb\"", "class=\"cd pc\"", "class=\"rpl\"", "class=\"dm\""]) {
  if (!heroHtml.includes(marker)) throw new Error("Hero missing expected graphic/control: " + marker);
}

if (!html.includes("href=\"favicon.svg\"")) throw new Error("Missing favicon.svg link in head");

for (const id of ["top", "how", "details", "schools", "price", "faq", "nav", "ov"]) {
  if (!html.includes(`id="${id}"`)) throw new Error("Missing element id: " + id);
}

const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
if (!scriptMatch) throw new Error("Missing inline script");
new vm.Script(scriptMatch[1]);
console.log("Static HTML/JS checks passed.");
'

echo "[3/4] Running secret scan on tracked/site files..."
if grep -rnE '(ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (RSA|EC|OPENSSH) PRIVATE KEY-----)' site/ docs/ scripts/ README.md 2>/dev/null; then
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
