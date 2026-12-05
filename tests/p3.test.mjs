import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { wrapNodeSqliteAsD1 } from "../worker/src/db/d1.js";
import {
  createFamilyWithPrimaryParent,
  verifyAndClaimGuestPass,
  settleBillingOrderAtomically,
  consumeAuthChallenge,
  deleteFamilyCascade,
} from "../worker/src/db/queries.js";

function createTestD1() {
  const sqlite = new DatabaseSync(":memory:");
  const sql = fs.readFileSync("worker/migrations/0001_init.sql", "utf8");
  sqlite.exec(sql);
  return { sqlite, db: wrapNodeSqliteAsD1(sqlite) };
}

test("P3 schema creates all 10 core tables + zero virtual tables and enforces FKs/UNIQUE", async () => {
  const { sqlite, db } = createTestD1();
  const tables = sqlite
    .prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .all();
  const names = new Set(tables.map((t) => t.name));
  for (const expected of [
    "families",
    "users",
    "passkeys",
    "device_grants",
    "guest_claims",
    "revocations",
    "sync_events",
    "push_subscriptions",
    "billing_orders",
    "partner_leads",
  ]) {
    assert.ok(names.has(expected), `Missing table: ${expected}`);
  }
  for (const t of tables) {
    assert.ok(!/VIRTUAL TABLE/i.test(t.sql), `Virtual table forbidden for D1 export: ${t.name}`);
  }

  const now = 1_780_000_000;
  await createFamilyWithPrimaryParent(db, {
    familyId: "fam_1",
    userId: "usr_1",
    phoneE164: "201012345678",
    rootPubKey: "pub_root_1",
    rootAlg: "Ed25519",
    passkey: { id: "pk_1", credentialId: "cred_1", publicKey: new Uint8Array([1, 2, 3]), counter: 0 },
    nowSec: now,
  });

  // Duplicate phone_e164 must fail
  await assert.rejects(() =>
    createFamilyWithPrimaryParent(db, {
      familyId: "fam_2",
      userId: "usr_2",
      phoneE164: "201012345678",
      rootPubKey: "pub_root_2",
      rootAlg: "Ed25519",
      passkey: { id: "pk_2", credentialId: "cred_2", publicKey: new Uint8Array([4, 5]), counter: 0 },
      nowSec: now,
    })
  );

  // FK enforcement: device_grant referencing non-existent family fails
  await assert.rejects(() =>
    db
      .prepare(
        `INSERT INTO device_grants (device_id, family_id, role, device_pub_key, created_at)
         VALUES ('dev_bad', 'fam_missing', 'student', 'pub_dev', ?)`
      )
      .bind(now)
      .run()
  );

  // Cascade delete removes users and passkeys cleanly
  const deleted = await deleteFamilyCascade(db, "fam_1");
  assert.equal(deleted, true);
  assert.equal(await db.prepare("SELECT COUNT(*) AS c FROM users").first("c"), 0);
  assert.equal(await db.prepare("SELECT COUNT(*) AS c FROM passkeys").first("c"), 0);
});

test("P3 atomic First-Claim Guest Lock succeeds once and blocks 2nd claimer", async () => {
  const { db } = createTestD1();
  const now = 1_780_000_000;
  await createFamilyWithPrimaryParent(db, {
    familyId: "fam_g",
    userId: "usr_g",
    phoneE164: "201112345678",
    rootPubKey: "pub_g",
    rootAlg: "Ed25519",
    passkey: { id: "pk_g", credentialId: "cred_g", publicKey: new Uint8Array([1]), counter: 0 },
    nowSec: now,
  });

  await db
    .prepare(
      `INSERT INTO guest_claims (pass_id, family_id, target_phone_hash, pin_hash, sealed_key_blob, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind("pas_g1", "fam_g", "hash_phone", "hash_pin", '{"v":1,"sealed":"blob"}', now + 3600)
    .run();

  const [first, second] = await Promise.all([
    verifyAndClaimGuestPass(db, {
      passId: "pas_g1",
      targetPhoneHash: "hash_phone",
      pinHash: "hash_pin",
      claimedDevicePub: "dev_phone_1",
      nowSec: now + 10,
    }),
    verifyAndClaimGuestPass(db, {
      passId: "pas_g1",
      targetPhoneHash: "hash_phone",
      pinHash: "hash_pin",
      claimedDevicePub: "dev_phone_2",
      nowSec: now + 10,
    }),
  ]);

  const statuses = [first.status, second.status].sort();
  assert.deepEqual(statuses, ["ALREADY_CLAIMED", "CLAIMED"]);

  // Verify sealed_key_blob is permanently wiped to NULL in D1 after claim
  const row = await db
    .prepare("SELECT sealed_key_blob, claimed_device_pub FROM guest_claims WHERE pass_id = 'pas_g1'")
    .first();
  assert.equal(row.sealed_key_blob, null);
  assert.ok(row.claimed_device_pub === "dev_phone_1" || row.claimed_device_pub === "dev_phone_2");
});

test("P3 atomic billing settlement credits 30d once, rejects duplicate provider_ref, and recovers expired Fawry order", async () => {
  const { db } = createTestD1();
  const now = 1_780_000_000;
  await createFamilyWithPrimaryParent(db, {
    familyId: "fam_b",
    userId: "usr_b",
    phoneE164: "201212345678",
    rootPubKey: "pub_b",
    rootAlg: "Ed25519",
    passkey: { id: "pk_b", credentialId: "cred_b", publicKey: new Uint8Array([1]), counter: 0 },
    nowSec: now,
  });

  await db
    .prepare(
      `INSERT INTO billing_orders (id, family_id, customer_ref, idempotency_key, amount_piastres, currency, status, created_at)
       VALUES (?, ?, ?, ?, 19900, 'EGP', 'pending', ?)`
    )
    .bind("ord_1", "fam_b", "cust_1", "idem_1", now)
    .run();

  // First callback settles and extends paid_until by 30d
  const r1 = await settleBillingOrderAtomically(db, {
    customerRef: "cust_1",
    providerRef: "ek_ref_1",
    amountPiastres: 19900,
    currency: "EGP",
    paymentMethod: "InstaPay",
    rawCallbackHash: "h1",
    nowSec: now + 60,
  });
  assert.equal(r1.status, "PAID_EXTENDED");
  assert.equal(r1.extended, true);
  const expectedPaidUntil = now + 60 + 30 * 86400;
  assert.equal(r1.paidUntil, expectedPaidUntil);

  // Duplicate webhook retry MUST NOT re-extend 30 days
  const r2 = await settleBillingOrderAtomically(db, {
    customerRef: "cust_1",
    providerRef: "ek_ref_1",
    amountPiastres: 19900,
    currency: "EGP",
    paymentMethod: "InstaPay",
    rawCallbackHash: "h1",
    nowSec: now + 120,
  });
  assert.equal(r2.status, "ALREADY_PAID");
  assert.equal(r2.extended, false);
  const famRow = await db.prepare("SELECT paid_until FROM families WHERE id = 'fam_b'").first();
  assert.equal(famRow.paid_until, expectedPaidUntil);

  // Late Fawry/kiosk order marked `expired` can still settle when bank confirms payment
  await db
    .prepare(
      `INSERT INTO billing_orders (id, family_id, customer_ref, idempotency_key, amount_piastres, currency, status, created_at)
       VALUES (?, ?, ?, ?, 19900, 'EGP', 'expired', ?)`
    )
    .bind("ord_2", "fam_b", "cust_2", "idem_2", now)
    .run();

  // Duplicate provider_ref on a different order must fail UNIQUE constraint
  await assert.rejects(() =>
    db
      .prepare(
        `UPDATE billing_orders SET provider_ref = 'ek_ref_1' WHERE customer_ref = 'cust_2'`
      )
      .run()
  );

  const r3 = await settleBillingOrderAtomically(db, {
    customerRef: "cust_2",
    providerRef: "ek_ref_fawry_2",
    amountPiastres: 19900,
    currency: "EGP",
    paymentMethod: "Fawry",
    rawCallbackHash: "h2",
    nowSec: now + 90_000,
  });
  assert.equal(r3.status, "PAID_EXTENDED");
  assert.equal(r3.paidUntil, expectedPaidUntil + 30 * 86400);
});

test("P3 auth_challenges consume atomically once", async () => {
  const { db } = createTestD1();
  const now = 1_780_000_000;
  await db
    .prepare(
      `INSERT INTO auth_challenges (id, challenge, kind, phone_e164, expires_at)
       VALUES ('chg_1', 'rand_chal', 'register', '201012345678', ?)`
    )
    .bind(now + 300)
    .run();

  const first = await consumeAuthChallenge(db, "chg_1", "register", now + 10);
  const second = await consumeAuthChallenge(db, "chg_1", "register", now + 10);
  assert.equal(first?.challenge, "rand_chal");
  assert.equal(second, null);
});
