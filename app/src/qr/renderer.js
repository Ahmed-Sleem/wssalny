/**
 * Crisp Offline QR SVG Matrix Renderer + Screen Wake Lock Manager
 * Uses `qrcode` (`L` error correction for crisp outdoor scanning of ~577-char WS1 tokens).
 */
import QRCode from "qrcode";

export function renderQrSvgString(text, { size = 260, errorCorrectionLevel = "L" } = {}) {
  const qr = QRCode.create(text, { errorCorrectionLevel });
  const modules = qr.modules;
  const count = modules.size;
  const margin = 3;
  const total = count + margin * 2;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="Wssalny QR Code">`,
    `<rect width="${total}" height="${total}" fill="#ffffff"/>`,
    `<path fill="#0b0f0d" d="`,
  ];

  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (modules.get(r, c)) {
        parts.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }
  parts.push(`"/></svg>`);
  return parts.join("");
}

export async function acquireScreenWakeLock() {
  try {
    if (typeof navigator !== "undefined" && navigator.wakeLock?.request) {
      return await navigator.wakeLock.request("screen");
    }
  } catch {
    // Graceful no-op when battery saver or unsupported browser blocks wake lock
  }
  return null;
}
