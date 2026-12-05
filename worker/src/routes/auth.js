/**
 * WebAuthn Passkey Registration, Login, and Co-Parent Family Join Routes
 * Uses @simplewebauthn/server v13 + atomic D1 auth_challenges.
 */
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { ProtocolError, requireEgyptPhone } from "../../../shared/protocol.js";
import { randomId, sha256Hex, utf8ToBytes, fromBase64Url } from "../../../shared/crypto.js";
import { createFamilyWithPrimaryParent, consumeAuthChallenge } from "../db/queries.js";
import {
  readStrictJsonBody,
  enforceRateLimit,
  issueSessionCookie,
  okResponse,
  getAllowedOrigins,
  requireEnvSecrets,
} from "../middleware/security.js";

function getWebAuthnContext(env, request) {
  requireEnvSecrets(env, ["WEBAUTHN_RP_ID", "WEBAUTHN_RP_NAME"]);
  const allowed = getAllowedOrigins(env);
  const reqOrigin = request.headers.get("Origin");
  const expectedOrigin =
    env.ALLOW_PAGES_DEV_PREVIEW === "true" && reqOrigin
      ? [reqOrigin, ...allowed]
      : allowed.length
        ? allowed
        : [`https://${env.WEBAUTHN_RP_ID}`];
  return {
    rpID: env.WEBAUTHN_RP_ID,
    rpName: env.WEBAUTHN_RP_NAME,
    expectedOrigin,
  };
}

function getWebAuthnVerifier(env) {
  // Dependency injection seam for deterministic automated verification without WebAuthn hardware
  return env?.__webauthnTestOverrides || {
    verifyRegistrationResponse,
    verifyAuthenticationResponse,
  };
}

export async function handleRegisterOptions(request, env, db, requestId, nowSec) {
  const body = await readStrictJsonBody(request, {
    phone: { type: "string", required: true, minLen: 8, maxLen: 24 },
  });
  const phoneE164 = requireEgyptPhone(body.phone);
  await enforceRateLimit(db, `reg:${await sha256Hex(phoneE164)}`, 10, 900, nowSec);

  const existing = await db
    .prepare("SELECT id FROM users WHERE phone_e164 = ?")
    .bind(phoneE164)
    .first();
  if (existing) {
    throw new ProtocolError("PHONE_ALREADY_REGISTERED", "err.auth_failed", 409);
  }

  const { rpID, rpName } = getWebAuthnContext(env, request);
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: phoneE164,
    userID: utf8ToBytes(phoneE164),
    attestationType: "none",
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
  });

  const challengeId = randomId("chg_");
  await db
    .prepare(
      `INSERT INTO auth_challenges (id, challenge, kind, phone_e164, expires_at)
       VALUES (?, ?, 'register', ?, ?)`
    )
    .bind(challengeId, options.challenge, phoneE164, nowSec + 300)
    .run();

  return okResponse({ challengeId, options }, requestId, request, env);
}

export async function handleRegisterVerify(request, env, db, requestId, nowSec) {
  const body = await readStrictJsonBody(
    request,
    {
      challengeId: { type: "string", required: true, minLen: 6, maxLen: 64 },
      rootPubKey: { type: "string", required: true, minLen: 20, maxLen: 256 },
      rootAlg: { type: "string", required: false, enum: ["Ed25519", "P-256"] },
      attestation: { type: "object", required: true },
    },
    32_768
  );

  const chg = await consumeAuthChallenge(db, body.challengeId, "register", nowSec);
  if (!chg) {
    throw new ProtocolError("CHALLENGE_INVALID_OR_EXPIRED", "err.auth_failed", 401);
  }

  const { rpID, expectedOrigin } = getWebAuthnContext(env, request);
  const verifier = getWebAuthnVerifier(env);
  const verification = await verifier.verifyRegistrationResponse({
    response: body.attestation,
    expectedChallenge: chg.challenge,
    expectedOrigin,
    expectedRPID: rpID,
    requireUserVerification: true,
  });

  if (!verification?.verified || !verification.registrationInfo?.credential) {
    throw new ProtocolError("PASSKEY_VERIFY_FAILED", "err.auth_failed", 401);
  }

  const cred = verification.registrationInfo.credential;
  const familyId = randomId("fam_");
  const userId = randomId("usr_");
  const passkeyId = randomId("pk_");

  await createFamilyWithPrimaryParent(db, {
    familyId,
    userId,
    phoneE164: chg.phone_e164,
    rootPubKey: body.rootPubKey,
    rootAlg: body.rootAlg || "Ed25519",
    passkey: {
      id: passkeyId,
      credentialId: cred.id,
      publicKey: cred.publicKey,
      counter: cred.counter ?? 0,
      transports: JSON.stringify(cred.transports ?? []),
    },
    nowSec,
  });

  const cookie = await issueSessionCookie({ userId, familyId, role: "primary_parent" }, env, nowSec);
  return okResponse(
    { userId, familyId, role: "primary_parent", trialDays: 30 },
    requestId,
    request,
    env,
    201,
    { "Set-Cookie": cookie }
  );
}

export async function handleLoginOptions(request, env, db, requestId, nowSec) {
  const body = await readStrictJsonBody(request, {
    phone: { type: "string", required: true, minLen: 8, maxLen: 24 },
  });
  const phoneE164 = requireEgyptPhone(body.phone);
  await enforceRateLimit(db, `login:${await sha256Hex(phoneE164)}`, 20, 900, nowSec);

  const user = await db
    .prepare("SELECT id, family_id FROM users WHERE phone_e164 = ?")
    .bind(phoneE164)
    .first();
  if (!user) {
    throw new ProtocolError("AUTH_FAILED", "err.auth_failed", 401);
  }

  const creds = await db
    .prepare("SELECT credential_id, transports FROM passkeys WHERE user_id = ?")
    .bind(user.id)
    .all();

  const { rpID } = getWebAuthnContext(env, request);
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: (creds.results || []).map((c) => ({
      id: c.credential_id,
      transports: c.transports ? JSON.parse(c.transports) : undefined,
    })),
  });

  const challengeId = randomId("chg_");
  await db
    .prepare(
      `INSERT INTO auth_challenges (id, challenge, kind, family_id, user_id, phone_e164, expires_at)
       VALUES (?, ?, 'login', ?, ?, ?, ?)`
    )
    .bind(challengeId, options.challenge, user.family_id, user.id, phoneE164, nowSec + 300)
    .run();

  return okResponse({ challengeId, options }, requestId, request, env);
}

export async function handleLoginVerify(request, env, db, requestId, nowSec) {
  const body = await readStrictJsonBody(
    request,
    {
      challengeId: { type: "string", required: true, minLen: 6, maxLen: 64 },
      assertion: { type: "object", required: true },
    },
    32_768
  );

  const chg = await consumeAuthChallenge(db, body.challengeId, "login", nowSec);
  if (!chg) {
    throw new ProtocolError("CHALLENGE_INVALID_OR_EXPIRED", "err.auth_failed", 401);
  }

  const credId = body.assertion?.id;
  if (!credId || typeof credId !== "string") {
    throw new ProtocolError("AUTH_FAILED", "err.auth_failed", 401);
  }

  const stored = await db
    .prepare(
      `SELECT p.id AS pkId, p.credential_id AS credentialId, p.public_key AS publicKey,
              p.counter AS counter, p.transports AS transports,
              u.id AS userId, u.family_id AS familyId, u.role AS role
       FROM passkeys p
       JOIN users u ON u.id = p.user_id
       WHERE p.credential_id = ? AND u.id = ?`
    )
    .bind(credId, chg.user_id)
    .first();

  if (!stored) {
    throw new ProtocolError("AUTH_FAILED", "err.auth_failed", 401);
  }

  const { rpID, expectedOrigin } = getWebAuthnContext(env, request);
  const verifier = getWebAuthnVerifier(env);
  const pubBytes =
    stored.publicKey instanceof Uint8Array
      ? stored.publicKey
      : typeof stored.publicKey === "string"
        ? fromBase64Url(stored.publicKey)
        : new Uint8Array(stored.publicKey);

  const verification = await verifier.verifyAuthenticationResponse({
    response: body.assertion,
    expectedChallenge: chg.challenge,
    expectedOrigin,
    expectedRPID: rpID,
    credential: {
      id: stored.credentialId,
      publicKey: pubBytes,
      counter: stored.counter,
      transports: stored.transports ? JSON.parse(stored.transports) : undefined,
    },
    requireUserVerification: true,
  });

  if (!verification?.verified) {
    throw new ProtocolError("AUTH_FAILED", "err.auth_failed", 401);
  }

  await db
    .prepare("UPDATE passkeys SET counter = ? WHERE id = ?")
    .bind(verification.authenticationInfo?.newCounter ?? stored.counter + 1, stored.pkId)
    .run();

  const cookie = await issueSessionCookie(
    { userId: stored.userId, familyId: stored.familyId, role: stored.role },
    env,
    nowSec
  );
  return okResponse(
    { userId: stored.userId, familyId: stored.familyId, role: stored.role },
    requestId,
    request,
    env,
    200,
    { "Set-Cookie": cookie }
  );
}

export async function handleJoinFamilyOptions(request, env, db, requestId, nowSec) {
  const body = await readStrictJsonBody(request, {
    inviteCode: { type: "string", required: true, minLen: 12, maxLen: 128 },
    phone: { type: "string", required: true, minLen: 8, maxLen: 24 },
  });
  const phoneE164 = requireEgyptPhone(body.phone);
  const inviteHash = await sha256Hex(body.inviteCode);

  const inv = await db
    .prepare(
      `SELECT id, family_id FROM coparent_invites
       WHERE invite_hash = ? AND used_at IS NULL AND expires_at > ?`
    )
    .bind(inviteHash, nowSec)
    .first();
  if (!inv) {
    throw new ProtocolError("INVITE_INVALID", "err.auth_failed", 401);
  }

  const existing = await db.prepare("SELECT id FROM users WHERE phone_e164 = ?").bind(phoneE164).first();
  if (existing) {
    throw new ProtocolError("PHONE_ALREADY_REGISTERED", "err.auth_failed", 409);
  }

  const { rpID, rpName } = getWebAuthnContext(env, request);
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: phoneE164,
    userID: utf8ToBytes(phoneE164),
    attestationType: "none",
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
  });

  const challengeId = randomId("chg_");
  await db
    .prepare(
      `INSERT INTO auth_challenges (id, challenge, kind, family_id, user_id, phone_e164, expires_at)
       VALUES (?, ?, 'join_coparent', ?, ?, ?, ?)`
    )
    .bind(challengeId, options.challenge, inv.family_id, inv.id, phoneE164, nowSec + 300)
    .run();

  return okResponse({ challengeId, familyId: inv.family_id, options }, requestId, request, env);
}

export async function handleJoinFamilyVerify(request, env, db, requestId, nowSec) {
  const body = await readStrictJsonBody(
    request,
    {
      challengeId: { type: "string", required: true, minLen: 6, maxLen: 64 },
      attestation: { type: "object", required: true },
    },
    32_768
  );

  const chg = await consumeAuthChallenge(db, body.challengeId, "join_coparent", nowSec);
  if (!chg) {
    throw new ProtocolError("CHALLENGE_INVALID_OR_EXPIRED", "err.auth_failed", 401);
  }

  const invRes = await db
    .prepare(
      `UPDATE coparent_invites SET used_at = ?
       WHERE id = ? AND used_at IS NULL AND expires_at > ?`
    )
    .bind(nowSec, chg.user_id, nowSec)
    .run();
  if ((invRes.meta?.changes ?? 0) !== 1) {
    throw new ProtocolError("INVITE_ALREADY_USED", "err.auth_failed", 409);
  }

  const { rpID, expectedOrigin } = getWebAuthnContext(env, request);
  const verifier = getWebAuthnVerifier(env);
  const verification = await verifier.verifyRegistrationResponse({
    response: body.attestation,
    expectedChallenge: chg.challenge,
    expectedOrigin,
    expectedRPID: rpID,
    requireUserVerification: true,
  });
  if (!verification?.verified || !verification.registrationInfo?.credential) {
    throw new ProtocolError("PASSKEY_VERIFY_FAILED", "err.auth_failed", 401);
  }

  const cred = verification.registrationInfo.credential;
  const userId = randomId("usr_");
  const passkeyId = randomId("pk_");
  await db.batch([
    db
      .prepare(
        `INSERT INTO users (id, family_id, phone_e164, role, created_at)
         VALUES (?, ?, ?, 'co_parent', ?)`
      )
      .bind(userId, chg.family_id, chg.phone_e164, nowSec),
    db
      .prepare(
        `INSERT INTO passkeys (id, user_id, credential_id, public_key, counter, transports, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        passkeyId,
        userId,
        cred.id,
        cred.publicKey,
        cred.counter ?? 0,
        JSON.stringify(cred.transports ?? []),
        nowSec
      ),
  ]);

  const cookie = await issueSessionCookie(
    { userId, familyId: chg.family_id, role: "co_parent" },
    env,
    nowSec
  );
  return okResponse(
    { userId, familyId: chg.family_id, role: "co_parent" },
    requestId,
    request,
    env,
    201,
    { "Set-Cookie": cookie }
  );
}
