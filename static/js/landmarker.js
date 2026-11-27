// Creates the hand tracker: in a worker when the browser supports it, otherwise on the page.
// Both kinds expose { delegate, inWorker, detect(video, t) -> Promise<{landmarks}>, close() }.
const REMOTE_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const url = (p) => new URL(p, import.meta.url).href;
const OPTIONS = {
  runningMode: "VIDEO",
  numHands: 1,
  minHandDetectionConfidence: 0.6,
  minHandPresenceConfidence: 0.55,
  minTrackingConfidence: 0.5
};
const TIMEOUT = { init: 45e3, detect: 20e3 };

async function workerTracker(model, delegate) {
  const worker = new Worker(url("./inference.worker.js"), { type: "module" });
  const pending = new Map();
  let nextId = 0, dead = null;
  const fail = (error) => {
    dead = error;
    for (const p of pending.values()) p.reject(error);
    pending.clear();
  };
  worker.onmessage = (e) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    e.data.error ? p.reject(new Error(e.data.error)) : p.resolve(e.data);
  };
  worker.onerror = (e) => fail(new Error(e.message || "worker failed"));
  const ask = (message, transfer, timeout) => new Promise((resolve, reject) => {
    if (dead) return reject(dead);
    const id = ++nextId;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("hand tracking timed out"));
    }, timeout);
    pending.set(id, { resolve: (v) => (clearTimeout(timer), resolve(v)), reject: (e) => (clearTimeout(timer), reject(e)) });
    worker.postMessage({ id, ...message }, transfer || []);
  });
  const close = () => {
    fail(new Error("tracker closed"));
    worker.terminate();
  };
  try {
    await ask({ init: { bundle: url("../vendor/vision_bundle.mjs"), wasm: url("../vendor/wasm"), model, delegate, options: OPTIONS } }, [], TIMEOUT.init);
  } catch (e) {
    close();
    throw e;
  }
  return {
    delegate, inWorker: true, close,
    async detect(video, t) {
      const bitmap = await createImageBitmap(video);
      return ask({ bitmap, t }, [bitmap], TIMEOUT.detect);
    }
  };
}

async function pageTracker(model, delegate) {
  const vision = await import(url("../vendor/vision_bundle.mjs"));
  const files = await vision.FilesetResolver.forVisionTasks(url("../vendor/wasm"));
  const lm = await vision.HandLandmarker.createFromOptions(files, { ...OPTIONS, baseOptions: { modelAssetPath: model, delegate } });
  return {
    delegate, inWorker: false,
    async detect(video, t) {
      return lm.detectForVideo(video, t);
    },
    close: () => lm.close?.()
  };
}

// Tries, in order: worker then page; local model then Google's copy; GPU then CPU.
async function createTracker({ useWorker = true, delegates = ["GPU", "CPU"] } = {}) {
  const kinds = useWorker && typeof Worker === "function" && typeof createImageBitmap === "function" ? [workerTracker, pageTracker] : [pageTracker];
  let last;
  for (const model of [url("../models/hand_landmarker.task"), REMOTE_MODEL]) {
    for (const kind of kinds) {
      for (const delegate of delegates) {
        try {
          return await kind(model, delegate);
        } catch (e) {
          last = e;
          console.warn("tracker init failed", kind.name, delegate, model, e);
        }
      }
    }
  }
  throw last;
}
export { OPTIONS, createTracker };
