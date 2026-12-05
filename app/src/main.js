/**
 * Wssalny PWA Entrypoint
 * Coordinates architectural #splash cycle-boundary gate, IndexedDB hydration,
 * role-based UI rendering, 30-second QR ticker, and offline gate scanner.
 */
import { applyLocaleToDocument, t } from "./i18n/index.js";
import { AppStateManager } from "./state/app-store.js";
import { acquireScreenWakeLock } from "./qr/renderer.js";
import { decodeImageFileQr, startCameraScanner } from "./qr/scanner.js";
import {
  renderTopBar,
  renderAuthAndPairingView,
  renderGuestClaimView,
  renderIosA2hsBanner,
  renderNavTabs,
  renderParentView,
  renderAdultQrView,
  renderStudentGateView,
  renderHistoryView,
  renderBillingView,
} from "./ui/views.js";
import { showGateOverlay } from "./ui/gate-overlay.js";
import { registerPasskeyAccount, loginPasskeyAccount, apiJson } from "./auth/passkey.js";
import { createDeviceIdentityKeyPair } from "./crypto/keystore.js";
import { generateRecoveryPhrase } from "./auth/recovery.js";

const state = new AppStateManager();
let locale = globalThis.localStorage?.getItem("wssalny.locale") || "ar";
let activeTab = "parent";
let stopScanner = null;
let wakeLock = null;
let qrTimer = null;
let transientExtra = {};

function showToast(msg) {
  let el = document.getElementById("ws-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "ws-toast";
    el.className = "ws-toast";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    el.hidden = true;
  }, 3000);
}

function stopBackgroundLoops() {
  if (stopScanner) {
    stopScanner();
    stopScanner = null;
  }
  if (qrTimer) {
    clearInterval(qrTimer);
    qrTimer = null;
  }
  if (wakeLock) {
    wakeLock.release?.().catch(() => {});
    wakeLock = null;
  }
}

function downloadText(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function flushSyncOutbox() {
  if (!state.profile || state.profile.role === "guest" || !state.syncOutbox.length) return;
  for (const item of [...state.syncOutbox]) {
    try {
      const payload = { evtId: item.id, ciphertextB64: item.ciphertextB64 };
      const hdrs = await state.signDeviceHeaders("POST", "/v1/events/pickup", JSON.stringify(payload));
      await apiJson("/v1/events/pickup", "POST", payload, hdrs);
      await state.store.del("sync_outbox", item.id);
      state.syncOutbox = state.syncOutbox.filter((x) => x.id !== item.id);
    } catch {
      break; // retry next online event
    }
  }
}

async function handleGateVerify(tokenStr) {
  const res = await state.verifyAndRecordGateScan(tokenStr);
  if (res.ok && globalThis.navigator?.onLine !== false) {
    flushSyncOutbox().catch(() => {});
  }
  if (stopScanner) {
    stopScanner();
    stopScanner = null;
  }
  showGateOverlay(document, {
    ok: res.ok,
    event: res.event,
    messageKey: res.messageKey,
    locale,
    parentPhone: state.profile?.phoneE164,
    onClose: () => render(),
  });
}

async function render() {
  stopBackgroundLoops();
  applyLocaleToDocument(document, locale);
  const root = document.getElementById("app");
  if (!root) return;

  const isOnline = globalThis.navigator?.onLine !== false;
  const hash = globalThis.location?.hash || "";
  const isIosBrowser =
    /iPad|iPhone|iPod/.test(globalThis.navigator?.userAgent || "") &&
    !globalThis.navigator?.standalone;
  let bodyHtml = "";

  if (!state.profile && hash.startsWith("#guest=")) {
    bodyHtml = renderGuestClaimView(locale);
  } else if (!state.profile) {
    bodyHtml = renderAuthAndPairingView(locale);
  } else {
    if (state.profile.role === "student" && activeTab === "parent") activeTab = "student";
    if ((state.profile.role === "adult" || state.profile.role === "guest") && activeTab !== "adult") {
      activeTab = "adult";
    }

    if (state.profile.role === "parent" && isIosBrowser) {
      bodyHtml += renderIosA2hsBanner(locale);
    }
    bodyHtml += renderNavTabs(locale, activeTab, state.profile.role);
    if (activeTab === "parent") {
      bodyHtml += renderParentView(locale, state, transientExtra);
    } else if (activeTab === "adult") {
      const pass = state.passes.find((p) => !state.revokedIds.has(p.passId));
      bodyHtml += await renderAdultQrView(locale, state, pass);
      if (pass) {
        wakeLock = await acquireScreenWakeLock();
        qrTimer = setInterval(() => {
          if (activeTab === "adult") render();
        }, 1000);
      }
    } else if (activeTab === "student") {
      bodyHtml += renderStudentGateView(locale);
    } else if (activeTab === "history") {
      bodyHtml += renderHistoryView(locale, state);
    } else if (activeTab === "billing") {
      bodyHtml += renderBillingView(locale, state, transientExtra);
    }
  }

  root.innerHTML = `${renderTopBar(locale, isOnline)}<main class="ws-shell">${bodyHtml}</main>`;
  bindHandlers(root);
}

function bindHandlers(root) {
  root.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab;
      render();
    });
  });

  root.querySelectorAll("[data-revoke-pass]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const passId = btn.dataset.revokePass;
      await state.revokePassLocal(passId);
      apiJson("/v1/passes/revoke", "POST", { passId }).catch(() => {});
      render();
    });
  });

  const fileInput = root.querySelector("#ws-pick-qr-file");
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const text = await decodeImageFileQr(file);
      if (!text) return showToast(t(locale, "err.invalid_signature"));
      await handleGateVerify(text);
    } catch {
      showToast(t(locale, "err.invalid_signature"));
    }
  });

  root.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;

    try {
      if (action === "toggle-locale") {
        locale = locale === "ar" ? "en" : "ar";
        globalThis.localStorage?.setItem("wssalny.locale", locale);
        return render();
      }
      if (action === "register-passkey") {
        const phone = document.getElementById("ws-phone")?.value || "";
        const rootKp = await createDeviceIdentityKeyPair();
        const res = await registerPasskeyAccount({
          phone,
          rootPubKey: rootKp.pubB64u,
          rootAlg: rootKp.alg,
        });
        const phrase = generateRecoveryPhrase(12);
        await apiJson("/v1/family/recovery-setup", "POST", { recoveryPhrase: phrase });
        await state.initParentFamily({
          familyId: res.familyId,
          userId: res.userId,
          phoneE164: phone,
          rootKeyPair: rootKp,
        });
        transientExtra.recoveryWords = phrase;
        activeTab = "parent";
        return render();
      }
      if (action === "login-passkey") {
        const phone = document.getElementById("ws-phone")?.value || "";
        await loginPasskeyAccount({ phone });
        return render();
      }
      if (action === "pair-bundle") {
        const raw = document.getElementById("ws-pair-input")?.value?.trim() || "";
        await state.pairFromBundleString(raw);
        activeTab = state.profile.role === "student" ? "student" : "adult";
        return render();
      }
      if (action === "recover-family") {
        const phone = document.getElementById("ws-phone")?.value || "";
        const recoveryPhrase = document.getElementById("ws-recover-phrase")?.value || "";
        await apiJson("/v1/family/recover", "POST", { phone, recoveryPhrase });
        showToast("Recovered session");
      }
      if (action === "add-student") {
        const name = document.getElementById("ws-student-name")?.value || "";
        await state.addStudent(name);
        return render();
      }
      if (action === "gen-pair-student") {
        transientExtra.pairingCode = await state.createFaceToFacePairingBundle("student");
        return render();
      }
      if (action === "add-regular-pass") {
        const studentId = document.getElementById("ws-pass-student")?.value;
        const adultName = document.getElementById("ws-adult-name")?.value || "";
        await state.issueRegularAdultPass({ studentId, adultName });
        return render();
      }
      if (action === "create-guest-link") {
        const studentId = document.getElementById("ws-guest-student")?.value;
        const guestName = document.getElementById("ws-guest-name")?.value || "";
        const targetPhone = document.getElementById("ws-guest-phone")?.value || "";
        const pin = document.getElementById("ws-guest-pin")?.value || "";
        const duration = document.getElementById("ws-guest-dur")?.value || "1d";
        const bundle = await state.createGuestLinkBundle({
          studentId,
          guestName,
          targetPhone,
          pin,
          duration,
          baseUrl: globalThis.location.href,
        });
        await apiJson("/v1/guest/create", "POST", {
          passId: bundle.passId,
          targetPhone: bundle.targetPhone,
          ...(bundle.pin ? { pin: bundle.pin } : {}),
          duration: bundle.duration,
          sealedKeyBlob: bundle.sealedKeyBlob,
        });
        transientExtra.guestUrl = bundle.guestUrl;
        return render();
      }
      if (action === "claim-guest-pass") {
        const phone = document.getElementById("ws-claim-phone")?.value || "";
        const pin = document.getElementById("ws-claim-pin")?.value || "";
        await state.claimGuestFromFragment({
          fragment: globalThis.location.hash,
          phone,
          pin,
          claimFn: (payload) => apiJson("/v1/guest/claim", "POST", payload),
        });
        activeTab = "adult";
        return render();
      }
      if (action === "enable-push") {
        if (!("Notification" in globalThis) || !("serviceWorker" in navigator)) {
          return showToast("Notifications not supported in this browser");
        }
        const perm = await Notification.requestPermission();
        if (perm !== "granted") return showToast("Permission denied");
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true });
        const json = sub.toJSON();
        await apiJson("/v1/push/subscribe", "POST", {
          endpoint: json.endpoint,
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
        });
        showToast("Notifications enabled");
      }
      if (action === "invite-coparent") {
        const res = await apiJson("/v1/family/invite-coparent", "POST", {});
        transientExtra.pairingCode = res.inviteCode;
        return render();
      }
      if (action === "request-gate-pin") {
        const passId = btn.dataset.passId;
        const pass = state.passes.find((p) => p.passId === passId);
        if (pass) {
          const res = await apiJson("/v1/passes/gate-pin", "POST", {
            passId,
            adultName: pass.passHeader.adultName,
            studentName: pass.passHeader.studentName,
          });
          showToast(`Gate PIN: ${res.pin}`);
        }
      }
      if (action === "verify-gate-pin") {
        const pin = document.getElementById("ws-gate-pin-in")?.value?.trim() || "";
        const res = await apiJson("/v1/passes/gate-pin-verify", "POST", { pin });
        showGateOverlay(document, {
          ok: true,
          event: {
            evtId: "pin_" + res.approvedAt,
            adultName: res.adultName,
            studentName: res.studentName,
            approvedAt: res.approvedAt,
          },
          locale,
          parentPhone: state.profile?.phoneE164,
          onClose: () => render(),
        });
      }
      if (action === "copy-ws1") {
        await navigator.clipboard?.writeText(btn.dataset.token || "");
        showToast("Token copied");
      }
      if (action === "start-cam") {
        const videoEl = document.getElementById("ws-cam");
        stopScanner = await startCameraScanner({
          videoEl,
          onResult: (code) => handleGateVerify(code),
          onError: () => showToast("Camera unavailable — use paste or QR image"),
        });
      }
      if (action === "stop-cam") {
        if (stopScanner) {
          stopScanner();
          stopScanner = null;
        }
      }
      if (action === "verify-pasted-token") {
        const tok = document.getElementById("ws-paste-token")?.value?.trim() || "";
        await handleGateVerify(tok);
      }
      if (action === "export-json") {
        downloadText("wssalny-history.json", state.exportHistoryJson(), "application/json");
      }
      if (action === "export-csv") {
        downloadText("wssalny-history.csv", state.exportHistoryCsv(locale === "ar" ? "ar-EG" : "en-EG"), "text/csv;charset=utf-8");
      }
      if (action === "easykash-checkout") {
        const res = await apiJson(
          "/v1/billing/checkout",
          "POST",
          {},
          { "Idempotency-Key": crypto.randomUUID() }
        );
        if (res.redirectUrl) globalThis.location.assign(res.redirectUrl);
      }
      if (action === "delete-family") {
        await apiJson("/v1/family", "DELETE");
        await state.store.clearAll();
        state.profile = null;
        return render();
      }
    } catch (err) {
      showToast(t(locale, err?.messageKey || "err.auth_failed"));
    }
  });
}

function runSplashWithReadyGate(readyPromise) {
  const splash = document.getElementById("splash");
  if (!splash) return readyPromise;

  document.body.classList.add("splashing");
  const cycleMs = matchMedia?.("(prefers-reduced-motion:reduce)").matches ? 400 : 1850;
  let hydrated = false;
  readyPromise.finally(() => {
    hydrated = true;
  });

  function cycle() {
    splash.classList.remove("sp-run", "sp-fade");
    void splash.offsetWidth;
    splash.classList.add("sp-run");
    setTimeout(() => {
      if (hydrated) {
        splash.classList.add("done");
        document.body.classList.remove("splashing");
        document.body.classList.add("ready");
      } else {
        splash.classList.add("sp-fade");
        setTimeout(cycle, 220);
      }
    }, cycleMs);
  }
  cycle();
}

export async function syncLicenseFromServer() {
  if (!state.profile || state.profile.role === "guest") return null;
  try {
    const hdrs =
      state.profile.role !== "parent"
        ? await state.signDeviceHeaders("GET", "/v1/license", "")
        : {};
    const lic = await apiJson("/v1/license", "GET", undefined, hdrs);
    state.profile.licenseToken = lic.licenseToken || null;
    state.profile.trialEndsAt = lic.trialEndsAt ?? state.profile.trialEndsAt;
    state.profile.paidUntil = lic.paidUntil ?? state.profile.paidUntil;
    if (lic.serverTimeSec) {
      state.profile.serverTimeOffsetMs = lic.serverTimeSec * 1000 - Date.now();
    }
    await state.store.put("profile", "current", state.profile);
    return lic;
  } catch {
    return null;
  }
}

export async function bootApp() {
  if ("serviceWorker" in (globalThis.navigator || {})) {
    globalThis.navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  const params = new URLSearchParams(globalThis.location?.search || "");
  if (params.get("payment_return") === "1") {
    activeTab = "billing";
    transientExtra.confirmingPayment = true;
  }
  const initPromise = state.hydrate().then(async () => {
    if (transientExtra.confirmingPayment) {
      const lic = await syncLicenseFromServer();
      if (lic?.tier === "paid") transientExtra.confirmingPayment = false;
    }
    return render();
  });
  runSplashWithReadyGate(initPromise);
  await initPromise;
  globalThis.addEventListener?.("online", () => {
    flushSyncOutbox().catch(() => {});
    syncLicenseFromServer().catch(() => {});
    render();
  });
  globalThis.addEventListener?.("offline", () => render());
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => bootApp());
  } else {
    bootApp();
  }
}
