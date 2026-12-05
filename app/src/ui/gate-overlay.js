/**
 * Full-Viewport Gate Authorization Result Overlay
 * - Approved: #00D678 bright emerald green with giant adult name + explicit non-handover disclaimer
 * - Denied: #e11d48 red fail-closed screen with clear reason
 */
import { formatCairoTime } from "../../../shared/protocol.js";
import { t } from "../i18n/index.js";

export function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildWhatsAppFallbackUrl(phoneE164, event, locale) {
  const timeStr = formatCairoTime(event.approvedAt, locale === "ar" ? "ar-EG" : "en-EG");
  const msg =
    locale === "ar"
      ? `وصّلني: تم اعتماد استلام ${event.studentName} بواسطة ${event.adultName} (${timeStr}).`
      : `Wssalny: Pickup authorized for ${event.studentName} by ${event.adultName} (${timeStr}).`;
  const cleanPhone = String(phoneE164 || "").replace(/^\+/, "");
  const base = cleanPhone ? `https://wa.me/${cleanPhone}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(msg)}`;
}

export function showGateOverlay(doc, { ok, event, messageKey, locale, parentPhone, onClose }) {
  let ov = doc.getElementById("ws-gate-ov");
  if (!ov) {
    ov = doc.createElement("div");
    ov.id = "ws-gate-ov";
    doc.body.appendChild(ov);
  }
  ov.className = `ws-gate-ov ${ok ? "is-approved" : "is-denied"}`;
  ov.setAttribute("role", "dialog");
  ov.setAttribute("aria-modal", "true");

  if (ok && event) {
    const timeStr = formatCairoTime(event.approvedAt, locale === "ar" ? "ar-EG" : "en-EG");
    const waUrl = buildWhatsAppFallbackUrl(parentPhone, event, locale);
    ov.innerHTML = `
      <div class="ws-gate-card">
        <div class="ws-gate-icon" aria-hidden="true">✓</div>
        <div class="ws-gate-badge">${escHtml(t(locale, "student.approved_title"))}</div>
        <h1 class="ws-gate-adult">${escHtml(event.adultName)}</h1>
        <p class="ws-gate-meta">${escHtml(event.studentName)} · ${escHtml(timeStr)}</p>
        <p class="ws-gate-disc">${escHtml(t(locale, "student.approved_disclaimer"))}</p>
        <div class="ws-gate-actions">
          <a class="ws-btn ws-btn-dark" href="${escHtml(waUrl)}" target="_blank" rel="noopener">${escHtml(t(locale, "student.send_whatsapp_fallback"))}</a>
          <button type="button" class="ws-btn ws-btn-outline-dark" data-action="close-gate">OK</button>
        </div>
      </div>
    `;
  } else {
    ov.innerHTML = `
      <div class="ws-gate-card">
        <div class="ws-gate-icon" aria-hidden="true">✕</div>
        <div class="ws-gate-badge">${escHtml(t(locale, "student.denied_title"))}</div>
        <p class="ws-gate-meta">${escHtml(t(locale, messageKey || "err.invalid_signature"))}</p>
        <div class="ws-gate-actions">
          <button type="button" class="ws-btn ws-btn-dark" data-action="close-gate">OK</button>
        </div>
      </div>
    `;
  }

  ov.querySelector('[data-action="close-gate"]')?.addEventListener("click", () => {
    ov.remove();
    onClose?.();
  });
}
