import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { wrapNodeSqliteAsD1 } from "../worker/src/db/d1.js";
import { handleRequest } from "../worker/src/index.js";

function makeLeadEnv(extra = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(fs.readFileSync("worker/migrations/0001_init.sql", "utf8"));
  return {
    sqlite,
    env: {
      DB: wrapNodeSqliteAsD1(sqlite),
      ALLOWED_ORIGINS: "https://wssalny.example.com",
      ...extra,
    },
  };
}

async function postLead(env, body, ip = "198.51.100.10", nowSec = 1_780_000_000) {
  const req = new Request("https://wssalny.example.com/v1/leads/partner-call", {
    method: "POST",
    headers: {
      Origin: "https://wssalny.example.com",
      "Content-Type": "application/json",
      "CF-Connecting-IP": ip,
    },
    body: JSON.stringify(body),
  });
  const res = await handleRequest(req, env, {}, nowSec);
  return { status: res.status, json: await res.json() };
}

test("P8 POST /v1/leads/partner-call persists D1 lead, validates fields, enforces Turnstile & rate limits", async () => {
  const { sqlite, env } = makeLeadEnv({
    TURNSTILE_SECRET: "ts_secret_test",
    __turnstileFetch: async (_url, init) => {
      const token = init.body.get("response");
      return new Response(JSON.stringify({ success: token === "valid_ts_tok" }), { status: 200 });
    },
  });

  // Missing turnstile token fails closed
  const noTs = await postLead(env, {
    name: "Mona Hassan",
    school: "Nile International",
    place: "New Cairo",
    phone: "01012345678",
  });
  assert.equal(noTs.status, 400);
  assert.equal(noTs.json.error.code, "TURNSTILE_REQUIRED");

  // Unknown field rejected
  const extraFld = await postLead(env, {
    name: "Mona Hassan",
    school: "Nile International",
    place: "New Cairo",
    phone: "01012345678",
    turnstileToken: "valid_ts_tok",
    adminRole: "super",
  });
  assert.equal(extraFld.status, 400);
  assert.equal(extraFld.json.error.code, "UNKNOWN_FIELD");

  // Invalid phone rejected
  const badPhone = await postLead(env, {
    name: "Mona Hassan",
    school: "Nile International",
    place: "New Cairo",
    phone: "123",
    turnstileToken: "valid_ts_tok",
  });
  assert.equal(badPhone.status, 400);

  // Valid lead succeeds and writes row in partner_leads
  const ok = await postLead(env, {
    name: "منى حسن",
    school: "مدرسة النيل الدولية",
    place: "التجمع الخامس",
    phone: "01012345678",
    turnstileToken: "valid_ts_tok",
  });
  assert.equal(ok.status, 201);
  assert.ok(ok.json.data.leadId);
  const row = sqlite.prepare("SELECT * FROM partner_leads WHERE id = ?").get(ok.json.data.leadId);
  assert.equal(row.school_name, "مدرسة النيل الدولية");
  assert.equal(row.contact_name, "منى حسن");

  // Rate limit triggers on 6th request from same IP within 1 hour
  for (let i = 0; i < 4; i++) {
    const r = await postLead(env, {
      name: "Mona",
      school: "School " + i,
      place: "Cairo",
      phone: "01012345678",
      turnstileToken: "valid_ts_tok",
    });
    assert.equal(r.status, 201);
  }
  const blocked = await postLead(env, {
    name: "Mona",
    school: "School 6",
    place: "Cairo",
    phone: "01012345678",
    turnstileToken: "valid_ts_tok",
  });
  assert.equal(blocked.status, 429);
});

test("P8 Bold Vintage Arabic pages, self-hosted SIL OFL fonts, /app/ CTA wiring, and README state", () => {
  for (const fontFile of [
    "site/assets/fonts/rakkas-arabic-400-normal.woff2",
    "site/assets/fonts/lalezar-arabic-400-normal.woff2",
    "site/assets/fonts/cairo-arabic-400-normal.woff2",
    "site/assets/fonts/OFL-1.1-Rakkas.txt",
  ]) {
    assert.ok(fs.statSync(fontFile).size > 500, `Missing font asset: ${fontFile}`);
  }

  const enIndex = fs.readFileSync("site/index.html", "utf8");
  const arIndex = fs.readFileSync("site/ar/index.html", "utf8");
  const enPartner = fs.readFileSync("site/become-a-partner-school.html", "utf8");
  const arPartner = fs.readFileSync("site/ar/become-a-partner-school.html", "utf8");
  const readme = fs.readFileSync("README.md", "utf8");

  assert.match(enIndex, /href="\/app\/"/);
  assert.match(arIndex, /href="\/app\/"/);
  assert.match(arIndex, /dir="rtl"/);
  assert.match(arIndex, /Rakkas/);
  assert.doesNotMatch(arIndex, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  assert.doesNotMatch(arPartner, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  assert.match(enPartner, /\/v1\/leads\/partner-call/);
  assert.match(arPartner, /\/v1\/leads\/partner-call/);
  assert.doesNotMatch(readme, /\bconcept\s+demo\b/i);
});
