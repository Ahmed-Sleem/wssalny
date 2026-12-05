/**
 * Builds the Wssalny offline PWA into dist/app/ and combined Cloudflare Pages bundle into dist/pages/:
 *  - Bundles app/src/main.js via esbuild (zero external requests)
 *  - Inlines shared/tokens.css + app/src/styles/app.css + JS into single-file dist/app/index.html
 *  - Copies self-hosted zxing_reader.wasm, favicon.svg, manifest.webmanifest
 *  - Computes SHA-256 hashes of all precached files and injects manifest into dist/app/sw.js
 *  - Assembles dist/pages/ (site/ + dist/app/ at /app/ + _headers with strict SHA-256 CSP)
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { build } from "esbuild";

const ROOT = process.cwd();
const DIST_APP = path.join(ROOT, "dist", "app");
const DIST_PAGES = path.join(ROOT, "dist", "pages");
fs.mkdirSync(DIST_APP, { recursive: true });

function sha256Hex(bufOrStr) {
  return crypto.createHash("sha256").update(bufOrStr).digest("hex");
}

function sha256B64(str) {
  return crypto.createHash("sha256").update(str, "utf8").digest("base64");
}

function escapeInlineScript(js) {
  return js.replace(/<\/script/gi, "<\\/script");
}

function escapeInlineStyle(css) {
  return css.replace(/<\/style/gi, "<\\/style");
}

function copyDirFiltered(src, dst, skipNames = new Set()) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (skipNames.has(ent.name)) continue;
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDirFiltered(s, d, skipNames);
    else fs.copyFileSync(s, d);
  }
}

export async function buildApp() {
  const zxingIife = fs
    .readFileSync(
      path.join(ROOT, "node_modules", "zxing-wasm", "dist", "iife", "reader", "index.js"),
      "utf8"
    )
    .replaceAll("https://fastly.jsdelivr.net/npm/", "./vendor-disabled/");
  const jsOut = await build({
    entryPoints: [path.join(ROOT, "app", "src", "main.js")],
    bundle: true,
    write: false,
    format: "iife",
    target: ["es2022"],
    minify: true,
    legalComments: "none",
    define: {
      __WSSALNY_ZXING_IIFE__: JSON.stringify(zxingIife),
    },
  });

  const bundledJs = jsOut.outputFiles[0].text;
  const tokensCss = fs.readFileSync(path.join(ROOT, "shared", "tokens.css"), "utf8");
  const splashCssPath = path.join(ROOT, "app", "src", "styles", "splash.css");
  const splashCss = fs.existsSync(splashCssPath) ? fs.readFileSync(splashCssPath, "utf8") : "";
  const appCss = fs.readFileSync(path.join(ROOT, "app", "src", "styles", "app.css"), "utf8");
  const splashHtmlPath = path.join(ROOT, "app", "src", "splash.html");
  const splashHtml = fs.existsSync(splashHtmlPath) ? fs.readFileSync(splashHtmlPath, "utf8") : "";

  const inlineStyleBody = escapeInlineStyle(tokensCss + "\n" + splashCss + "\n" + appCss);
  const inlineScriptBody = escapeInlineScript(bundledJs);
  const styleHash = sha256B64(inlineStyleBody);
  const scriptHash = sha256B64(inlineScriptBody);

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0A0F0D">
<title>Wssalny — وصّلني</title>
<link rel="icon" type="image/svg+xml" href="./favicon.svg">
<link rel="manifest" href="./manifest.webmanifest">
<style>${inlineStyleBody}</style>
</head>
<body>
${splashHtml}
<div id="app"></div>
<script>${inlineScriptBody}</script>
</body>
</html>
`;

  const indexPath = path.join(DIST_APP, "index.html");
  fs.writeFileSync(indexPath, html, "utf8");

  const wasmSrc = path.join(ROOT, "node_modules", "zxing-wasm", "dist", "reader", "zxing_reader.wasm");
  const wasmDst = path.join(DIST_APP, "zxing_reader.wasm");
  fs.copyFileSync(wasmSrc, wasmDst);

  const favSrc = path.join(ROOT, "site", "favicon.svg");
  const favDst = path.join(DIST_APP, "favicon.svg");
  fs.copyFileSync(favSrc, favDst);

  const manifestSrc = path.join(ROOT, "app", "manifest.webmanifest");
  const manifestDst = path.join(DIST_APP, "manifest.webmanifest");
  fs.copyFileSync(manifestSrc, manifestDst);

  const assetFiles = {
    "./index.html": sha256Hex(fs.readFileSync(indexPath)),
    "./zxing_reader.wasm": sha256Hex(fs.readFileSync(wasmDst)),
    "./favicon.svg": sha256Hex(fs.readFileSync(favDst)),
    "./manifest.webmanifest": sha256Hex(fs.readFileSync(manifestDst)),
  };

  const cacheVersion = sha256Hex(JSON.stringify(assetFiles)).slice(0, 12);
  let swSrc = fs.readFileSync(path.join(ROOT, "app", "sw.js"), "utf8");
  swSrc = swSrc.replace(
    "/*__WSSALNY_ASSET_MANIFEST__*/ {}",
    JSON.stringify(assetFiles)
  );
  swSrc = swSrc.replace(
    '/*__WSSALNY_CACHE_NAME__*/ "wssalny-app-dev"',
    JSON.stringify(`wssalny-app-${cacheVersion}`)
  );
  fs.writeFileSync(path.join(DIST_APP, "sw.js"), swSrc, "utf8");

  // Assemble combined Cloudflare Pages output (`dist/pages/`)
  fs.rmSync(DIST_PAGES, { recursive: true, force: true });
  copyDirFiltered(path.join(ROOT, "site"), DIST_PAGES, new Set(["archive"]));
  copyDirFiltered(DIST_APP, path.join(DIST_PAGES, "app"));
  const headersContent = `/app/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-${scriptHash}'; style-src 'self' 'sha256-${styleHash}'; worker-src 'self' blob:; connect-src 'self'; img-src 'self' data: blob:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'
`;
  fs.writeFileSync(path.join(DIST_PAGES, "_headers"), headersContent, "utf8");

  return { distDir: DIST_APP, pagesDir: DIST_PAGES, cacheVersion, assetFiles, scriptHash, styleHash };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const res = await buildApp();
  console.log(`Built Wssalny PWA (${Object.keys(res.assetFiles).length} precached assets, cache ${res.cacheVersion}) + dist/pages/.`);
}
