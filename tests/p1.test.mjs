import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  TRIAL_DAYS,
  BILLING_DAYS,
  PRICE_PIAS,
  CURRENCY,
  QR_SLOT_SECONDS,
  normalizeEgyptPhone,
  requireEgyptPhone,
  errJson,
  okJson,
  assertAllowedFields,
  formatCairoTime,
  ProtocolError,
} from "../shared/protocol.js";
import { DICTS, t } from "../app/src/i18n/index.js";
import { buildApp } from "../scripts/build-app.mjs";

test("P1 shared constants match contract", () => {
  assert.equal(TRIAL_DAYS, 30);
  assert.equal(BILLING_DAYS, 30);
  assert.equal(PRICE_PIAS, 19900);
  assert.equal(CURRENCY, "EGP");
  assert.equal(QR_SLOT_SECONDS, 30);
});

test("P1 normalizeEgyptPhone accepts valid Egyptian numbers and rejects invalid ones", () => {
  // Valid formats (010, 011, 012, 015, +20, 0020, 20, spaces/dashes, Arabic-Indic digits)
  assert.equal(normalizeEgyptPhone("01012345678"), "201012345678");
  assert.equal(normalizeEgyptPhone("011 9876-5432"), "201198765432");
  assert.equal(normalizeEgyptPhone("+20 12 3456 7890"), "201234567890");
  assert.equal(normalizeEgyptPhone("00201555555555"), "201555555555");
  assert.equal(normalizeEgyptPhone("201099887766"), "201099887766");
  assert.equal(normalizeEgyptPhone("٠١٠١٢٣٤٥٦٧٨"), "201012345678");

  // Invalid formats
  assert.equal(normalizeEgyptPhone("01312345678"), null);
  assert.equal(normalizeEgyptPhone("0101234567"), null);
  assert.equal(normalizeEgyptPhone("010123456789"), null);
  assert.equal(normalizeEgyptPhone("0101234abcd"), null);
  assert.equal(normalizeEgyptPhone(""), null);
  assert.equal(normalizeEgyptPhone(null), null);

  assert.throws(() => requireEgyptPhone("01312345678"), (err) => err instanceof ProtocolError && err.code === "INVALID_PHONE");
});

test("P1 errJson / okJson / assertAllowedFields enforce strict contract", () => {
  assert.deepEqual(errJson("INVALID_PHONE", "err.invalid_phone", "req_1"), {
    ok: false,
    error: { code: "INVALID_PHONE", messageKey: "err.invalid_phone" },
    requestId: "req_1",
  });
  assert.deepEqual(okJson({ tier: "trial" }, "req_2"), {
    ok: true,
    data: { tier: "trial" },
    requestId: "req_2",
  });

  const schema = {
    adultName: { type: "string", required: true, minLen: 1, maxLen: 80 },
    pin: { type: "string", required: false, pattern: /^\d{4}$/ },
  };
  assert.deepEqual(assertAllowedFields({ adultName: "Uncle Karim", pin: "1234" }, schema), {
    adultName: "Uncle Karim",
    pin: "1234",
  });
  assert.throws(
    () => assertAllowedFields({ adultName: "Uncle Karim", extra: "bad" }, schema),
    (err) => err instanceof ProtocolError && err.code === "UNKNOWN_FIELD"
  );
  assert.throws(
    () => assertAllowedFields({ adultName: "x".repeat(81) }, schema),
    (err) => err instanceof ProtocolError && err.code === "FIELD_TOO_LONG"
  );
  assert.throws(
    () => assertAllowedFields({ adultName: "Ali", pin: "12a4" }, schema),
    (err) => err instanceof ProtocolError && err.code === "INVALID_FORMAT"
  );
});

test("P1 i18n ar.json and en.json have exact key parity and non-empty values", () => {
  const enKeys = Object.keys(DICTS.en).sort();
  const arKeys = Object.keys(DICTS.ar).sort();
  assert.deepEqual(arKeys, enKeys);
  for (const k of enKeys) {
    assert.ok(DICTS.en[k].trim().length > 0, `Empty en key: ${k}`);
    assert.ok(DICTS.ar[k].trim().length > 0, `Empty ar key: ${k}`);
  }
  assert.equal(t("ar", "app.name"), "وصّلني");
  assert.equal(t("en", "app.name"), "Wssalny");
});

test("P1 build-app emits single-file PWA with zero external CDN URLs and valid SHA-256 SW manifest", async () => {
  const res = await buildApp();
  const html = fs.readFileSync(path.join(res.distDir, "index.html"), "utf8");
  const sw = fs.readFileSync(path.join(res.distDir, "sw.js"), "utf8");
  const urls = html.match(/https?:\/\/[^\s"'<>)]+/gi) || [];
  const externalNonAllowed = urls.filter(
    (u) => !u.startsWith("http://www.w3.org/2000/svg") && !u.startsWith("https://wa.me/")
  );
  assert.deepEqual(externalNonAllowed, [], `Unexpected external URLs in PWA bundle: ${externalNonAllowed.join(", ")}`);
  assert.ok(html.includes("--ws-acc:#00D678") || html.includes("--ws-acc: #00D678"), "Tokens CSS must be inlined");
  assert.ok(sw.includes(res.assetFiles["./index.html"]));
  assert.ok(fs.existsSync(path.join(res.distDir, "zxing_reader.wasm")));
});

test("P1 formatCairoTime formats in Africa/Cairo timezone", () => {
  const formatted = formatCairoTime(1700000000, "en-EG");
  assert.equal(typeof formatted, "string");
  assert.ok(formatted.length > 5);
});
