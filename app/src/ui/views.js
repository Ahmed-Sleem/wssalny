/**
 * Wssalny Bilingual App Views (Auth/Pairing, Parent Console, Adult 30s QR, Student Gate, History, Billing)
 */
import { formatCairoTime, QR_SLOT_SECONDS } from "../../../shared/protocol.js";
import { t } from "../i18n/index.js";
import { createRotatingQrToken, msUntilSlotBoundary } from "../crypto/pass-token.js";
import { renderQrSvgString } from "../qr/renderer.js";
import { escHtml } from "./gate-overlay.js";

export function renderTopBar(locale, isOnline) {
  return `
    <header class="ws-topbar">
      <div class="ws-brand">
        <span class="ws-mark" aria-hidden="true"></span>
        <span>${escHtml(t(locale, "app.name"))}</span>
      </div>
      <div class="ws-row">
        <span class="ws-pill ${isOnline ? "is-online" : "is-offline"}">${isOnline ? "Online" : "Offline"}</span>
        <button type="button" class="ws-btn ws-btn-sec" data-action="toggle-locale">${escHtml(t(locale, "lang.toggle"))}</button>
      </div>
    </header>
  `;
}

export function renderAuthAndPairingView(locale) {
  return `
    <section class="ws-card">
      <h2>${escHtml(t(locale, "auth.title"))}</h2>
      <p class="ws-muted">${escHtml(t(locale, "auth.phone_label"))}</p>
      <input id="ws-phone" class="ws-input" type="tel" inputmode="tel" placeholder="${escHtml(t(locale, "auth.phone_placeholder"))}" autocomplete="tel">
      <div class="ws-row">
        <button type="button" class="ws-btn" data-action="register-passkey">${escHtml(t(locale, "auth.register_btn"))}</button>
        <button type="button" class="ws-btn ws-btn-sec" data-action="login-passkey">${escHtml(t(locale, "auth.login_btn"))}</button>
      </div>
      <hr style="border-color:var(--ws-dark-line)">
      <p class="ws-muted">${escHtml(t(locale, "parent.pair_student"))}</p>
      <textarea id="ws-pair-input" class="ws-textarea" rows="2" placeholder="WSP1...."></textarea>
      <button type="button" class="ws-btn ws-btn-sec" data-action="pair-bundle">${escHtml(t(locale, "parent.pair_student"))}</button>
      <hr style="border-color:var(--ws-dark-line)">
      <p class="ws-muted">${escHtml(t(locale, "auth.join_coparent_btn"))}</p>
      <input id="ws-invite-code" class="ws-input" type="text" placeholder="inv_...">
      <button type="button" class="ws-btn ws-btn-sec" data-action="join-coparent">${escHtml(t(locale, "auth.join_coparent_btn"))}</button>
      <hr style="border-color:var(--ws-dark-line)">
      <p class="ws-muted">${escHtml(t(locale, "auth.recovery_title"))}</p>
      <input id="ws-recover-phrase" class="ws-input" type="text" placeholder="12 recovery words...">
      <button type="button" class="ws-btn ws-btn-sec" data-action="recover-family">Recover Account</button>
    </section>
  `;
}

export function renderGuestClaimView(locale) {
  return `
    <section class="ws-card">
      <h2>${escHtml(t(locale, "guest.claim_title"))}</h2>
      <p class="ws-muted">${escHtml(t(locale, "guest.locked_banner"))}</p>
      <input id="ws-claim-phone" class="ws-input" type="tel" inputmode="tel" placeholder="${escHtml(t(locale, "guest.claim_phone"))}">
      <input id="ws-claim-pin" class="ws-input" type="password" inputmode="numeric" maxlength="4" placeholder="${escHtml(t(locale, "guest.claim_pin"))}">
      <button type="button" class="ws-btn" data-action="claim-guest-pass">${escHtml(t(locale, "guest.claim_btn"))}</button>
    </section>
  `;
}

export function renderIosA2hsBanner(locale) {
  return `
    <section class="ws-card" data-ios-a2hs="1">
      <h2>${escHtml(t(locale, "push.ios_a2hs_title"))}</h2>
      <p class="ws-muted">${escHtml(t(locale, "push.ios_a2hs_steps"))}</p>
    </section>
  `;
}

export function renderNavTabs(locale, activeTab, role) {
  const tabs = [];
  if (role === "parent") tabs.push(["parent", "nav.parent"]);
  if (role === "parent" || role === "adult" || role === "guest") tabs.push(["adult", "nav.adult"]);
  if (role === "parent" || role === "student") tabs.push(["student", "nav.student"]);
  if (role !== "guest") tabs.push(["history", "nav.history"]);
  if (role === "parent") tabs.push(["billing", "nav.billing"]);

  return `
    <nav class="ws-tabs" aria-label="Primary">
      ${tabs
        .map(
          ([id, key]) =>
            `<button type="button" class="ws-tab ${activeTab === id ? "is-active" : ""}" data-tab="${id}">${escHtml(t(locale, key))}</button>`
        )
        .join("")}
    </nav>
  `;
}

export function renderParentView(locale, state, extra = {}) {
  const studentOptions = state.students
    .map((s) => `<option value="${escHtml(s.id)}">${escHtml(s.name)}</option>`)
    .join("");
  const passesHtml = state.passes
    .map((p) => {
      const revoked = state.revokedIds.has(p.passId);
      return `
        <div class="ws-list-item">
          <div>
            <strong>${escHtml(p.passHeader.adultName)}</strong>
            <div class="ws-muted">${escHtml(p.passHeader.studentName)} · ${revoked ? "REVOKED" : p.passHeader.kind}</div>
          </div>
          ${revoked ? "" : `<button type="button" class="ws-btn ws-btn-danger" data-revoke-pass="${escHtml(p.passId)}">${escHtml(t(locale, "parent.revoke_pass"))}</button>`}
        </div>
      `;
    })
    .join("");

  return `
    <section class="ws-card">
      <h2>${escHtml(t(locale, "parent.students_title"))}</h2>
      <div class="ws-row">
        <input id="ws-student-name" class="ws-input" placeholder="${escHtml(t(locale, "parent.add_student"))}">
        <button type="button" class="ws-btn" data-action="add-student">${escHtml(t(locale, "parent.add_student"))}</button>
      </div>
      <div class="ws-list">
        ${state.students.map((s) => `<div class="ws-list-item"><span>${escHtml(s.name)}</span><span class="ws-mono">${escHtml(s.id)}</span></div>`).join("")}
      </div>
      <div class="ws-row">
        <button type="button" class="ws-btn ws-btn-sec" data-action="gen-pair-student">${escHtml(t(locale, "parent.pair_student"))}</button>
        <button type="button" class="ws-btn ws-btn-sec" data-action="invite-coparent">${escHtml(t(locale, "parent.invite_coparent"))}</button>
        <button type="button" class="ws-btn ws-btn-sec" data-action="enable-push">${escHtml(t(locale, "push.enable_btn"))}</button>
      </div>
      ${extra.pairingCode ? `<div class="ws-mono" id="ws-pairing-out">${escHtml(extra.pairingCode)}</div>` : ""}
      ${extra.recoveryWords ? `<div class="ws-card"><p class="ws-muted">${escHtml(t(locale, "auth.recovery_hint"))}</p><p class="ws-mono">${escHtml(extra.recoveryWords)}</p></div>` : ""}
    </section>

    <section class="ws-card">
      <h2>${escHtml(t(locale, "parent.drivers_title"))}</h2>
      <select id="ws-pass-student" class="ws-select">${studentOptions}</select>
      <input id="ws-adult-name" class="ws-input" placeholder="${escHtml(t(locale, "parent.add_driver"))}">
      <button type="button" class="ws-btn" data-action="add-regular-pass">${escHtml(t(locale, "parent.add_driver"))}</button>
      <div class="ws-list">${passesHtml}</div>
    </section>

    <section class="ws-card">
      <h2>${escHtml(t(locale, "parent.guests_title"))}</h2>
      <select id="ws-guest-student" class="ws-select">${studentOptions}</select>
      <input id="ws-guest-name" class="ws-input" placeholder="Guest name">
      <input id="ws-guest-phone" class="ws-input" type="tel" placeholder="${escHtml(t(locale, "auth.phone_placeholder"))}">
      <input id="ws-guest-pin" class="ws-input" type="password" inputmode="numeric" maxlength="4" placeholder="${escHtml(t(locale, "guest.claim_pin"))}">
      <select id="ws-guest-dur" class="ws-select">
        <option value="once">Once (12h)</option>
        <option value="1d">1 Day</option>
        <option value="7d">7 Days</option>
        <option value="30d">30 Days</option>
      </select>
      <button type="button" class="ws-btn" data-action="create-guest-link">${escHtml(t(locale, "parent.create_guest"))}</button>
      ${extra.guestUrl ? `<div class="ws-mono" id="ws-guest-url-out">${escHtml(extra.guestUrl)}</div>` : ""}
    </section>

    <section class="ws-card">
      <button type="button" class="ws-btn ws-btn-danger" data-action="delete-family">${escHtml(t(locale, "parent.delete_family"))}</button>
    </section>
  `;
}

export async function renderAdultQrView(locale, state, activePass) {
  if (!activePass) {
    return `<section class="ws-card"><h2>${escHtml(t(locale, "adult.qr_title"))}</h2><p class="ws-muted">No active pass yet.</p></section>`;
  }
  const nowMs = Date.now();
  const { token, slot } = await createRotatingQrToken({
    passHeaderB64: activePass.passHeaderB64,
    parentSigB64: activePass.parentSigB64,
    passId: activePass.passId,
    adultPrivKey: activePass.adultKeys.privateKey,
    adultAlg: activePass.adultKeys.alg,
    nowMs,
    serverTimeOffsetMs: state.profile?.serverTimeOffsetMs || 0,
  });
  const remSec = Math.ceil(msUntilSlotBoundary(nowMs, state.profile?.serverTimeOffsetMs || 0) / 1000);
  const pct = Math.max(0, Math.min(100, (remSec / QR_SLOT_SECONDS) * 100));
  const svg = renderQrSvgString(token, { size: 250 });

  return `
    <section class="ws-card" data-qr-slot="${slot}">
      <h2>${escHtml(activePass.passHeader.adultName)}</h2>
      <p class="ws-muted">${escHtml(activePass.passHeader.studentName)} · ${escHtml(t(locale, "adult.qr_rotate_hint"))}</p>
      <div class="ws-qr-stage">${svg}</div>
      <div class="ws-ring-wrap">
        <svg class="ws-ring" viewBox="0 0 36 36">
          <circle class="bg" cx="18" cy="18" r="15.9"/>
          <circle class="fg" cx="18" cy="18" r="15.9" stroke-dasharray="100" stroke-dashoffset="${(100 - pct).toFixed(1)}"/>
        </svg>
        <span id="ws-slot-countdown">${remSec}s</span>
      </div>
      <div class="ws-row">
        <button type="button" class="ws-btn ws-btn-sec" data-action="copy-ws1" data-token="${escHtml(token)}">${escHtml(t(locale, "adult.copy_token"))}</button>
        <button type="button" class="ws-btn ws-btn-sec" data-action="request-gate-pin" data-pass-id="${escHtml(activePass.passId)}">${escHtml(t(locale, "adult.request_pin"))}</button>
      </div>
    </section>
  `;
}

export function renderStudentGateView(locale) {
  return `
    <section class="ws-card">
      <h2>${escHtml(t(locale, "student.scan_title"))}</h2>
      <p class="ws-muted">${escHtml(t(locale, "student.scan_hint"))}</p>
      <div class="ws-video-box"><video id="ws-cam" muted playsinline></video></div>
      <div class="ws-row">
        <button type="button" class="ws-btn" data-action="start-cam">Start Camera</button>
        <button type="button" class="ws-btn ws-btn-sec" data-action="stop-cam">Stop Camera</button>
      </div>
      <hr style="border-color:var(--ws-dark-line)">
      <label class="ws-muted" for="ws-paste-token">${escHtml(t(locale, "student.paste_token"))}</label>
      <textarea id="ws-paste-token" class="ws-textarea" rows="2" placeholder="WS1...."></textarea>
      <div class="ws-row">
        <button type="button" class="ws-btn" data-action="verify-pasted-token">Verify Token</button>
        <label class="ws-btn ws-btn-sec">
          ${escHtml(t(locale, "student.pick_qr_image"))}
          <input id="ws-pick-qr-file" type="file" accept="image/*" hidden>
        </label>
      </div>
      <div class="ws-row">
        <input id="ws-gate-pin-in" class="ws-input" inputmode="numeric" maxlength="6" placeholder="6-digit Gate PIN">
        <button type="button" class="ws-btn ws-btn-sec" data-action="verify-gate-pin">${escHtml(t(locale, "student.enter_gate_pin"))}</button>
      </div>
    </section>
  `;
}

export function renderHistoryView(locale, state) {
  const rows = state.pickupHistory
    .map(
      (e) => `
      <div class="ws-list-item">
        <div>
          <strong>${escHtml(e.adultName)}</strong>
          <div class="ws-muted">${escHtml(e.studentName)} · ${escHtml(formatCairoTime(e.approvedAt, locale === "ar" ? "ar-EG" : "en-EG"))}</div>
        </div>
        <span class="ws-mono">${escHtml(e.kind)}</span>
      </div>
    `
    )
    .join("");
  return `
    <section class="ws-card">
      <h2>${escHtml(t(locale, "nav.history"))}</h2>
      <div class="ws-row">
        <button type="button" class="ws-btn ws-btn-sec" data-action="export-json">${escHtml(t(locale, "parent.export_json"))}</button>
        <button type="button" class="ws-btn ws-btn-sec" data-action="export-csv">${escHtml(t(locale, "parent.export_csv"))}</button>
      </div>
      <div class="ws-list">${rows || `<p class="ws-muted">—</p>`}</div>
    </section>
  `;
}

export function renderBillingView(locale, state, extra = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const activeUntil = Math.max(state.profile?.trialEndsAt || 0, state.profile?.paidUntil || 0);
  const daysLeft = Math.max(0, Math.ceil((activeUntil - nowSec) / 86400));
  const badgeKey =
    (state.profile?.paidUntil || 0) > nowSec
      ? "billing.paid_badge"
      : daysLeft > 0
        ? "billing.trial_badge"
        : "billing.expired_badge";
  return `
    <section class="ws-card">
      <h2>${escHtml(t(locale, badgeKey))}</h2>
      <p class="ws-muted">${escHtml(t(locale, "billing.price_label"))} · ${daysLeft}d</p>
      ${extra.confirmingPayment ? `<p class="ws-muted" id="ws-billing-polling">${escHtml(t(locale, "billing.confirming"))}</p>` : ""}
      <button type="button" class="ws-btn" data-action="easykash-checkout">${escHtml(t(locale, "billing.pay_btn"))}</button>
    </section>
  `;
}
