import test from "node:test";
import assert from "node:assert/strict";
import { generateSigningKeyPair, exportPublicKeyB64u } from "../shared/crypto.js";
import { mintLicenseToken } from "../worker/src/crypto/license.js";
import { OfflineStore } from "../app/src/storage/idb.js";
import { AppStateManager } from "../app/src/state/app-store.js";
import { createRotatingQrToken } from "../app/src/crypto/pass-token.js";
import { renderQrSvgString } from "../app/src/qr/renderer.js";
import {
  renderParentView,
  renderAdultQrView,
  renderStudentGateView,
  renderHistoryView,
  renderBillingView,
} from "../app/src/ui/views.js";
import { buildWhatsAppFallbackUrl, escHtml } from "../app/src/ui/gate-overlay.js";

test("P5 end-to-end offline pairing, 30s QR rendering, gate verification, E2E outbox, and CSV/JSON export", async () => {
  const wk = await generateSigningKeyPair({ extractable: false });
  const wkPub = await exportPublicKeyB64u(wk.publicKey);
  const licensePublicKeys = { "wssalny-lic-v1": { pubB64u: wkPub, alg: wk.alg } };

  const nowSec = Math.floor(Date.now() / 1000);
  const licenseToken = await mintLicenseToken({
    privateKeyOrB64u: wk.privateKey,
    kid: "wssalny-lic-v1",
    alg: wk.alg,
    familyId: "fam_p5",
    tier: "trial",
    exp: nowSec + 7 * 86400,
    iat: nowSec,
  });

  // Parent phone
  const parentState = new AppStateManager(new OfflineStore(undefined));
  await parentState.initParentFamily({
    familyId: "fam_p5",
    userId: "usr_p5",
    phoneE164: "201012345678",
    licenseToken,
    licensePublicKeys,
    nowSec,
  });
  const student = await parentState.addStudent('Ali "Jr"');
  const pass = await parentState.issueRegularAdultPass({
    studentId: student.id,
    adultName: "Uncle Omar, Sr.",
    nowSec,
  });

  // Face-to-face pairing into Student phone
  const bundle = await parentState.createFaceToFacePairingBundle("student");
  const studentState = new AppStateManager(new OfflineStore(undefined));
  await studentState.pairFromBundleString(bundle);
  assert.equal(studentState.profile.role, "student");
  assert.equal(studentState.profile.familyId, "fam_p5");

  // Adult generates 30s QR SVG + WS1 token
  const nowMs = nowSec * 1000;
  const { token } = await createRotatingQrToken({
    passHeaderB64: pass.passHeaderB64,
    parentSigB64: pass.parentSigB64,
    passId: pass.passId,
    adultPrivKey: pass.adultKeys.privateKey,
    adultAlg: pass.adultKeys.alg,
    nowMs,
  });
  const qrSvg = renderQrSvgString(token, { size: 250 });
  assert.ok(qrSvg.startsWith("<svg ") && qrSvg.includes("#0b0f0d") && qrSvg.endsWith("</svg>"));

  // Student verifies completely offline
  const scanRes = await studentState.verifyAndRecordGateScan(token, { nowMs });
  assert.equal(scanRes.ok, true);
  assert.equal(scanRes.event.adultName, "Uncle Omar, Sr.");
  assert.equal(studentState.pickupHistory.length, 1);
  assert.equal(studentState.syncOutbox.length, 1);

  // Replay of same 30s slot fails offline
  const replayRes = await studentState.verifyAndRecordGateScan(token, { nowMs });
  assert.equal(replayRes.ok, false);
  assert.equal(replayRes.code, "SLOT_REPLAYED");

  // Export JSON & RFC4180 CSV with UTF-8 BOM
  const csv = studentState.exportHistoryCsv("en-EG");
  assert.ok(csv.startsWith("\uFEFFEvent ID,"));
  assert.ok(csv.includes('"Uncle Omar, Sr."'));
  assert.ok(csv.includes('"Ali ""Jr"""'));
  const json = JSON.parse(studentState.exportHistoryJson());
  assert.equal(json.length, 1);

  // WhatsApp fallback link encodes Arabic/English confirmation text
  const wa = buildWhatsAppFallbackUrl("201012345678", scanRes.event, "ar");
  assert.ok(wa.startsWith("https://wa.me/201012345678?text="));
});

test("P5 bilingual AR/EN views render cleanly and escape XSS inputs", async () => {
  const wk = await generateSigningKeyPair({ extractable: false });
  const wkPub = await exportPublicKeyB64u(wk.publicKey);
  const nowSec = Math.floor(Date.now() / 1000);
  const licenseToken = await mintLicenseToken({
    privateKeyOrB64u: wk.privateKey,
    kid: "wssalny-lic-v1",
    alg: wk.alg,
    familyId: "fam_xss",
    tier: "trial",
    exp: nowSec + 86400,
    iat: nowSec,
  });

  const st = new AppStateManager(new OfflineStore(undefined));
  await st.initParentFamily({
    familyId: "fam_xss",
    userId: "usr_xss",
    phoneE164: "201012345678",
    licenseToken,
    licensePublicKeys: { "wssalny-lic-v1": { pubB64u: wkPub, alg: wk.alg } },
    nowSec,
  });
  const stu = await st.addStudent("<script>alert(1)</script>");
  const pass = await st.issueRegularAdultPass({
    studentId: stu.id,
    adultName: '<img src=x onerror="evil()">',
    nowSec,
  });

  for (const loc of ["ar", "en"]) {
    const pHtml = renderParentView(loc, st);
    assert.ok(!pHtml.includes("<script>alert(1)</script>"));
    assert.ok(pHtml.includes(escHtml("<script>alert(1)</script>")));
    const aHtml = await renderAdultQrView(loc, st, pass);
    assert.ok(aHtml.includes("ws-qr-stage") && !aHtml.includes("<img src=x"));
    assert.ok(renderStudentGateView(loc).includes("ws-paste-token"));
    assert.ok(renderHistoryView(loc, st).includes("export-csv"));
    assert.ok(renderBillingView(loc, st).includes("easykash-checkout"));
  }
});
