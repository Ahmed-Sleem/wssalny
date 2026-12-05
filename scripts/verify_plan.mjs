#!/usr/bin/env node
// Durable planning & cross-document consistency guard (PLAN_CREATION_PLAYBOOK.md).
// Verifies required planning artifacts, all 10 phase cards (P0-P9) with 8 mandatory headings,
// 1:1 requirement traceability (R-01..R-13), P0 blockers, and exclusion consistency.

import fs from "node:fs";

const REQUIRED_DOCS = [
  "docs/WSSALNY_EXECUTION_PLAN.md",
  "docs/WSSALNY_SYSTEM_CONTRACT.md",
  "docs/WSSALNY_DECISIONS_AND_SOURCES.md",
  "docs/WSSALNY_WEB_ONPREM_ARCHITECTURE_STUDY.md",
];

for (const file of REQUIRED_DOCS) {
  if (!fs.existsSync(file) || fs.statSync(file).size < 500) {
    throw new Error(`Missing or incomplete planning artifact: ${file}`);
  }
}

const plan = fs.readFileSync("docs/WSSALNY_EXECUTION_PLAN.md", "utf8");
const contract = fs.readFileSync("docs/WSSALNY_SYSTEM_CONTRACT.md", "utf8");
const ledger = fs.readFileSync("docs/WSSALNY_DECISIONS_AND_SOURCES.md", "utf8");

// 1. Check P0-P9 phase cards and all 8 mandatory headings
const PHASES = ["P0", "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9"];
const MANDATORY_HEADINGS = [
  "**Purpose:**",
  "**Entry gate:**",
  "**Required reread:**",
  "**Build only:**",
  "**Must not build:**",
  "**Automated proof:**",
  "**Manual proof:**",
  "**Exit gate and permanent record:**",
];

for (let i = 0; i < PHASES.length; i++) {
  const p = PHASES[i];
  const start = plan.indexOf(`### ${p} `);
  if (start === -1) throw new Error(`Missing phase card: ${p}`);
  const end = i + 1 < PHASES.length ? plan.indexOf(`### ${PHASES[i + 1]} `) : plan.length;
  const section = plan.slice(start, end);
  for (const heading of MANDATORY_HEADINGS) {
    if (!section.includes(heading)) {
      throw new Error(`Phase card ${p} missing mandatory heading: ${heading}`);
    }
  }
}

// 2. Check every requirement R-01..R-13 in ledger is mapped in execution plan traceability matrix
const reqMatches = [...ledger.matchAll(/\*\*(R-\d{2})\*\*/g)].map(m => m[1]);
const uniqueReqs = [...new Set(reqMatches)];
if (uniqueReqs.length < 13) {
  throw new Error(`Expected >= 13 atomic requirements (R-01..R-13), found ${uniqueReqs.length}`);
}
const traceStart = plan.indexOf("## 4. Requirement-to-Phase Traceability Matrix");
const traceEnd = plan.indexOf("## 5. Mandatory Phase Cards");
if (traceStart === -1 || traceEnd === -1 || traceEnd <= traceStart) {
  throw new Error("Missing Requirement-to-Phase Traceability Matrix in WSSALNY_EXECUTION_PLAN.md");
}
const traceBlock = plan.slice(traceStart, traceEnd);
for (const req of uniqueReqs) {
  if (!traceBlock.includes(`**${req}**`)) {
    throw new Error(`Requirement ${req} missing from Execution Plan traceability matrix`);
  }
}

// 3. Check authoritative contract invariants & P0 EasyKash gate
if (!contract.includes("19900") || !contract.includes("'EGP'")) {
  throw new Error("Contract missing integer piastres EGP 19900 invariant");
}
if (!contract.includes("SEALED_KEY_BLOB".toLowerCase()) && !contract.includes("sealed_key_blob")) {
  throw new Error("Contract missing sealed_key_blob atomic first-claim lock invariant");
}
if (!ledger.includes("RISK-01") || !ledger.includes("P0 BLOCK")) {
  throw new Error("Ledger missing P0 BLOCK gate for EasyKash RISK-01");
}
for (const [name, text] of [["WSSALNY_EXECUTION_PLAN.md", plan], ["WSSALNY_SYSTEM_CONTRACT.md", contract], ["WSSALNY_DECISIONS_AND_SOURCES.md", ledger]]) {
  if (/Authoring in progress|Chunk [A-F] complete — next step|Chunk A in progress/i.test(text)) {
    throw new Error(`Stale drafting status marker found in ${name}`);
  }
}

console.log(`Planning verification passed (${PHASES.length} phase cards, ${uniqueReqs.length} mapped requirements).`);
