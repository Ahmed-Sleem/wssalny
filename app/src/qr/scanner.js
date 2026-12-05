/**
 * Offline QR Camera Scanner & Image File Decoder
 * - Native BarcodeDetector fast path when supported
 * - Self-hosted zxing-wasm Blob Web Worker fallback (zero external CDN requests)
 * - Automatic camera teardown on `visibilitychange`
 */

/* global __WSSALNY_ZXING_IIFE__ */
function getZxingIifeSource() {
  return typeof __WSSALNY_ZXING_IIFE__ === "string" ? __WSSALNY_ZXING_IIFE__ : "";
}

function createScannerWorker(wasmUrl) {
  const zxingSrc = getZxingIifeSource();
  if (!zxingSrc) {
    throw new Error("ZXing WASM reader bundle is not embedded");
  }
  const workerBody = `
${zxingSrc}
const WASM_URL = ${JSON.stringify(wasmUrl)};
ZXingWASM.prepareZXingModule({
  overrides: {
    locateFile: (file) => file.endsWith(".wasm") ? WASM_URL : file,
  },
});
self.onmessage = async (e) => {
  const { id, imageData } = e.data;
  try {
    const results = await ZXingWASM.readBarcodes(imageData, {
      formats: ["QRCode"],
      tryHarder: true,
      maxNumberOfSymbols: 1,
    });
    self.postMessage({ id, text: results?.[0]?.text || null });
  } catch (err) {
    self.postMessage({ id, text: null, error: String(err) });
  }
};
`;
  const blob = new Blob([workerBody], { type: "application/javascript" });
  const blobUrl = URL.createObjectURL(blob);
  const worker = new Worker(blobUrl);
  return {
    decodeImageData(imageData) {
      return new Promise((resolve) => {
        const id = Math.random().toString(36).slice(2);
        const onMsg = (ev) => {
          if (ev.data?.id !== id) return;
          worker.removeEventListener("message", onMsg);
          resolve(ev.data.text || null);
        };
        worker.addEventListener("message", onMsg);
        worker.postMessage({ id, imageData }, [imageData.data.buffer]);
      });
    },
    terminate() {
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
    },
  };
}

export async function decodeImageFileQr(file, wasmUrl = "./zxing_reader.wasm") {
  if (typeof globalThis.BarcodeDetector === "function") {
    try {
      const detector = new globalThis.BarcodeDetector({ formats: ["qr_code"] });
      const bmp = await createImageBitmap(file);
      const found = await detector.detect(bmp);
      bmp.close?.();
      if (found?.[0]?.rawValue) return found[0].rawValue;
    } catch {
      // Fall through to zxing-wasm
    }
  }
  const bmp = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  bmp.close?.();
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const worker = createScannerWorker(new URL(wasmUrl, globalThis.location.href).href);
  try {
    return await worker.decodeImageData(imgData);
  } finally {
    worker.terminate();
  }
}

export async function startCameraScanner({
  videoEl,
  onResult,
  onError,
  wasmUrl = "./zxing_reader.wasm",
}) {
  if (!navigator.mediaDevices?.getUserMedia) {
    onError?.(new Error("Camera API unavailable in this context"));
    return () => {};
  }

  let stream = null;
  let stopped = false;
  let rafId = 0;
  let worker = null;
  let nativeDetector =
    typeof globalThis.BarcodeDetector === "function"
      ? new globalThis.BarcodeDetector({ formats: ["qr_code"] })
      : null;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  function stop() {
    if (stopped) return;
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    document.removeEventListener("visibilitychange", onVisibility);
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
    if (videoEl) videoEl.srcObject = null;
    if (worker) {
      worker.terminate();
      worker = null;
    }
  }

  function onVisibility() {
    if (document.hidden) stop();
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
      audio: false,
    });
    videoEl.srcObject = stream;
    videoEl.setAttribute("playsinline", "true");
    await videoEl.play();
    document.addEventListener("visibilitychange", onVisibility);

    if (!nativeDetector) {
      worker = createScannerWorker(new URL(wasmUrl, globalThis.location.href).href);
    }

    let lastTick = 0;
    const tick = async (ts) => {
      if (stopped) return;
      if (ts - lastTick >= 150 && videoEl.readyState >= 2) {
        lastTick = ts;
        try {
          let code = null;
          if (nativeDetector) {
            const found = await nativeDetector.detect(videoEl);
            code = found?.[0]?.rawValue || null;
          } else if (worker) {
            const w = Math.min(640, videoEl.videoWidth || 640);
            const h = Math.round((videoEl.videoHeight || 480) * (w / (videoEl.videoWidth || 640)));
            canvas.width = w;
            canvas.height = h;
            ctx.drawImage(videoEl, 0, 0, w, h);
            const imgData = ctx.getImageData(0, 0, w, h);
            code = await worker.decodeImageData(imgData);
          }
          if (code && !stopped) {
            onResult(code);
          }
        } catch {
          // Continue scanning frames smoothly
        }
      }
      if (!stopped) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  } catch (err) {
    stop();
    onError?.(err);
  }

  return stop;
}
