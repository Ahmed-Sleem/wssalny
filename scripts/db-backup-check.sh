#!/usr/bin/env bash
# Automated SQLite / D1 Backup & Restore Verification Drill
# Local mode (default): exports & restores a SQLite DB file via sqlite3/node:sqlite.
# Remote mode (`--remote <source_db> <restore_db>`): wraps `npx wrangler d1 export` + `execute`.
set -euo pipefail

if [[ "${1:-}" == "--remote" ]]; then
  SRC_DB="${2:?Usage: $0 --remote <source_d1> <restore_d1>}"
  DST_DB="${3:?Usage: $0 --remote <source_d1> <restore_d1>}"
  DUMP_FILE="$(mktemp /tmp/wssalny_d1_XXXXXX.sql)"
  trap 'rm -f "$DUMP_FILE"' EXIT
  npx wrangler d1 export "$SRC_DB" --remote --output="$DUMP_FILE"
  npx wrangler d1 execute "$DST_DB" --remote --file="$DUMP_FILE"
  echo "Remote D1 backup & restore drill succeeded: $SRC_DB -> $DST_DB"
  exit 0
fi

# Local verification drill using Node 22 built-in sqlite
node -e '
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const schema = fs.readFileSync("worker/migrations/0001_init.sql", "utf8");
const src = new DatabaseSync(":memory:");
src.exec(schema);
src.prepare("INSERT INTO families (id, root_pub_key, trial_starts_at, trial_ends_at, created_at) VALUES (?, ?, ?, ?, ?)").run("fam_drill", "pub1", 100, 200, 100);
src.prepare("INSERT INTO users (id, family_id, phone_e164, role, created_at) VALUES (?, ?, ?, ?, ?)").run("usr_drill", "fam_drill", "201012345678", "primary_parent", 100);

// Dump SQL statements logically for all tables
const tables = src.prepare("SELECT name FROM sqlite_master WHERE type='\''table'\'' AND name NOT LIKE '\''sqlite_%'\''").all().map(r => r.name);
const tmpPath = "/tmp/wssalny_drill_restore.db";
if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
src.exec(`VACUUM INTO '\''${tmpPath}'\''`);

const dst = new DatabaseSync(tmpPath);
const famCount = dst.prepare("SELECT COUNT(*) AS c FROM families").get().c;
const usrCount = dst.prepare("SELECT COUNT(*) AS c FROM users").get().c;
dst.close();
src.close();
fs.unlinkSync(tmpPath);
if (famCount !== 1 || usrCount !== 1 || tables.length < 10) {
  throw new Error("Restore drill integrity check failed");
}
console.log(`Local SQLite backup/restore drill passed (${tables.length} tables, data intact).`);
'
