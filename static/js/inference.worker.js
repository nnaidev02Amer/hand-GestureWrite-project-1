// Runs the hand model off the main thread so typing, clicking and animation stay responsive.
// Messages in: {id, init: {bundle, wasm, model, options}} | {id, bitmap, t}
let landmarker = null;
self.onmessage = async (event) => {
  const { id, init, bitmap, t } = event.data;
  try {
    if (init) {
      const vision = await import(init.bundle);
      const files = await vision.FilesetResolver.forVisionTasks(init.wasm, true);
      landmarker = await vision.HandLandmarker.createFromOptions(files, {
        ...init.options,
        baseOptions: { modelAssetPath: init.model, delegate: init.delegate }
      });
      self.postMessage({ id, ready: true });
    } else {
      const res = landmarker.detectForVideo(bitmap, t);
      self.postMessage({ id, landmarks: res.landmarks });
    }
  } catch (e) {
    self.postMessage({ id, error: String(e && e.message || e) });
  } finally {
    bitmap?.close();
  }
};
