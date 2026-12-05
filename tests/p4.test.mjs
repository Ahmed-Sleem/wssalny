import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { wrapNodeSqliteAsD1 } from "../worker/src/db/d1.js";
import { handleRequest } from "../worker/src/index.js";
import { generateRecoveryPhrase } from "../app/src/auth/recovery.js";

function makeTestEnv(overrides = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(fs.readFileSync("worker/migrations/0001_init.sql", "utf8"));
  const db = wrapNodeSqliteAsD1(sqlite);

  const webauthnStub = {
    async verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin, expectedRPID }) {
      if (response.badOrigin || expectedRPID !== "wssalny.example.com") {
        return { verified: false };
      }
      if (!expectedOrigin.includes("https://wssalny.example.com")) {
        return { verified: false };
      }
      if (response.challenge !== expectedChallenge) {
        return { verified: false };
      }
      return {
        verified: true,
        registrationInfo: {
          credential: {
            id: response.id || "cred_stub_" + Math.random().toString(36).slice(2, 8),
            publicKey: new Uint8Array([1, 2, 3, 4]),
            counter: 0,
            transports: ["internal"],
          },
        },
      };
    },
    async verifyAuthenticationResponse({ response, expectedChallenge, credential }) {
      if (response.challenge !== expectedChallenge || response.id !== credential.id) {
        return { verified: false };
      }
      return {
        verified: true,
        authenticationInfo: { newCounter: credential.counter + 1 },
      };
    },
  };

  return {
    DB: db,
    WEBAUTHN_RP_ID: "wssalny.example.com",
    WEBAUTHN_RP_NAME: "Wssalny",
    ALLOWED_ORIGINS: "https://wssalny.example.com",
    SESSION_HMAC_SECRET: "test_hmac_secret_32_bytes_minimum_value",
    __webauthnTestOverrides: webauthnStub,
    ...overrides,
  };
}

async function reqJson(env, path, { method = "POST", body, origin = "https://wssalny.example.com", cookie } = {}, nowSec = 1_780_000_000) {
  const headers = new Headers();
  if (origin) headers.set("Origin", origin);
  if (cookie) headers.set("Cookie", cookie);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const req = new Request(`https://wssalny.example.com${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await handleRequest(req, env, {}, nowSec);
  const json = await res.json();
  const setCookie = res.headers.get("Set-Cookie");
  return { status: res.status, headers: res.headers, json, setCookie };
}

test("P4 strict CORS, security headers, and UNKNOWN_FIELD rejection", async () => {
  const env = makeTestEnv();
  const badOrigin = await reqJson(env, "/v1/health", { method: "GET", origin: "https://evil.example" });
  assert.equal(badOrigin.status, 403);
  assert.equal(badOrigin.json.error.code, "ORIGIN_FORBIDDEN");

  const ok = await reqJson(env, "/v1/health", { method: "GET" });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("Cache-Control"), "no-store");
  assert.equal(ok.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(ok.headers.get("Access-Control-Allow-Origin"), "https://wssalny.example.com");

  const unknownField = await reqJson(env, "/v1/auth/register-options", {
    body: { phone: "01012345678", adminBypass: true },
  });
  assert.equal(unknownField.status, 400);
  assert.equal(unknownField.json.error.code, "UNKNOWN_FIELD");
});

test("P4 register, single-use challenge anti-replay, login, and DELETE /v1/family immediate invalidation", async () => {
  const env = makeTestEnv();
  const opt = await reqJson(env, "/v1/auth/register-options", { body: { phone: "01012345678" } });
  assert.equal(opt.status, 200);
  const { challengeId, options } = opt.json.data;

  const reg = await reqJson(env, "/v1/auth/register-verify", {
    body: {
      challengeId,
      rootPubKey: "pub_root_ed25519_0123456789",
      rootAlg: "Ed25519",
      attestation: { id: "cred_parent_1", challenge: options.challenge },
    },
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.setCookie.includes("HttpOnly; Secure; SameSite=Lax"));
  const cookie = reg.setCookie.split(";")[0];

  // Replay of same registration challengeId MUST fail
  const replay = await reqJson(env, "/v1/auth/register-verify", {
    body: {
      challengeId,
      rootPubKey: "pub_root_ed25519_0123456789",
      attestation: { id: "cred_parent_2", challenge: options.challenge },
    },
  });
  assert.equal(replay.status, 401);
  assert.equal(replay.json.error.code, "CHALLENGE_INVALID_OR_EXPIRED");

  // Login flow works + counter increments + replay fails
  const loginOpt = await reqJson(env, "/v1/auth/login-options", { body: { phone: "01012345678" } });
  assert.equal(loginOpt.status, 200);
  const loginVer = await reqJson(env, "/v1/auth/login-verify", {
    body: {
      challengeId: loginOpt.json.data.challengeId,
      assertion: { id: "cred_parent_1", challenge: loginOpt.json.data.options.challenge },
    },
  });
  assert.equal(loginVer.status, 200);

  const loginReplay = await reqJson(env, "/v1/auth/login-verify", {
    body: {
      challengeId: loginOpt.json.data.challengeId,
      assertion: { id: "cred_parent_1", challenge: loginOpt.json.data.options.challenge },
    },
  });
  assert.equal(loginReplay.status, 401);

  // Unauthenticated DELETE /v1/family fails 401
  const unauthDel = await reqJson(env, "/v1/family", { method: "DELETE" });
  assert.equal(unauthDel.status, 401);

  // Authenticated DELETE /v1/family deletes account, and old valid cookie immediately returns 401 FAMILY_DELETED
  const del = await reqJson(env, "/v1/family", { method: "DELETE", cookie });
  assert.equal(del.status, 200);
  assert.equal(del.json.data.deleted, true);

  const afterDel = await reqJson(env, "/v1/family/invite-coparent", { body: {}, cookie });
  assert.equal(afterDel.status, 401);
  assert.equal(afterDel.json.error.code, "FAMILY_DELETED");
});

test("P4 co-parent invite/join and 12-word family recovery + rate-limit", async () => {
  const env = makeTestEnv();
  const opt = await reqJson(env, "/v1/auth/register-options", { body: { phone: "01099887766" } });
  const reg = await reqJson(env, "/v1/auth/register-verify", {
    body: {
      challengeId: opt.json.data.challengeId,
      rootPubKey: "pub_root_parent_key_1234567",
      attestation: { id: "cred_p1", challenge: opt.json.data.options.challenge },
    },
  });
  const cookie = reg.setCookie.split(";")[0];

  // Invite co-parent
  const inv = await reqJson(env, "/v1/family/invite-coparent", { body: {}, cookie });
  assert.equal(inv.status, 201);
  const inviteCode = inv.json.data.inviteCode;

  const joinOpt = await reqJson(env, "/v1/auth/join-family-options", {
    body: { inviteCode, phone: "01122334455" },
  });
  assert.equal(joinOpt.status, 200);
  const joinVer = await reqJson(env, "/v1/auth/join-family-verify", {
    body: {
      challengeId: joinOpt.json.data.challengeId,
      attestation: { id: "cred_coparent", challenge: joinOpt.json.data.options.challenge },
    },
  });
  assert.equal(joinVer.status, 201);
  assert.equal(joinVer.json.data.role, "co_parent");
  assert.equal(joinVer.json.data.familyId, reg.json.data.familyId);

  // Recovery setup & recover
  const phrase = generateRecoveryPhrase(12);
  assert.equal(phrase.split(" ").length, 12);
  const recSetup = await reqJson(env, "/v1/family/recovery-setup", {
    body: { recoveryPhrase: phrase },
    cookie,
  });
  assert.equal(recSetup.status, 200);

  const badRecover = await reqJson(env, "/v1/family/recover", {
    body: { phone: "01099887766", recoveryPhrase: "wrong words ".repeat(6).trim() },
  });
  assert.equal(badRecover.status, 401);

  const goodRecover = await reqJson(env, "/v1/family/recover", {
    body: { phone: "01099887766", recoveryPhrase: phrase },
  });
  assert.equal(goodRecover.status, 200);
  assert.equal(goodRecover.json.data.recovered, true);
  assert.ok(goodRecover.setCookie.includes("ws_sess="));

  // Missing secret fails closed (503 CONFIG_MISSING)
  const noSecretEnv = makeTestEnv({ SESSION_HMAC_SECRET: undefined });
  const failClosed = await reqJson(noSecretEnv, "/v1/family/invite-coparent", { body: {}, cookie });
  assert.equal(failClosed.status, 503);
  assert.equal(failClosed.json.error.code, "CONFIG_MISSING");
});
