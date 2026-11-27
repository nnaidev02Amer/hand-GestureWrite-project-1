// Hand calibration: record a few poses, then place each threshold between the user's own
// measurements. No DOM access, so it can be unit tested.
const STEPS = [
  { id: "open", title: "Open hand", text: "Hold your hand open and relaxed, palm to the camera, at a comfortable distance." },
  { id: "pinch", title: "Pinch", text: "Touch thumb and index tips together and hold." },
  { id: "fist", title: "Fist", text: "Make a fist with your thumb resting across your fingers." },
  { id: "thumbsup", title: "Thumbs up", text: "Hold a thumbs-up." },
  { id: "point", title: "Point and hold still", text: "Point with your index finger and keep it as still as you comfortably can." }
];
const MIN_SAMPLES = 20;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function quantile(values, q) {
  const s = values.slice().sort((a, b) => a - b);
  if (!s.length) return NaN;
  const i = (s.length - 1) * q, lo = Math.floor(i);
  return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo);
}
const round = (v) => Math.round(v * 1e3) / 1e3;

// One sample per frame, taken from the engine's features and the landmarks.
function toSample(features, lm) {
  const { pinchRatio, thumbGap, maxAngle, angles, reach, palm } = features;
  return { pinchRatio, thumbGap, maxAngle, angles, reach, palm, wrist: { x: lm[0].x, y: lm[0].y }, tip: { x: lm[8].x, y: lm[8].y } };
}

// Returns { ok, problems, calibration }. A step that cannot be separated is reported and
// keeps the default values, so a bad recording never makes recognition worse silently.
function computeCalibration(samples) {
  const problems = [], thresholds = {}, info = {};
  const missing = STEPS.filter((s) => (samples[s.id]?.length || 0) < MIN_SAMPLES);
  if (missing.length) return { ok: false, problems: missing.map((s) => `Not enough frames for "${s.title}".`), calibration: null };
  const get = (id, f) => samples[id].map(f);

  const openGap = quantile(get("open", (s) => s.pinchRatio), 0.1);
  const pinchGap = quantile(get("pinch", (s) => s.pinchRatio), 0.9);
  if (openGap - pinchGap < 0.12) problems.push("Pinch and open hand looked too similar. Pinch settings stay at their defaults.");
  else {
    const span = openGap - pinchGap;
    thresholds.pinchOn = round(clamp(pinchGap + 0.35 * span, 0.12, 0.35));
    thresholds.pinchOnOpen = round(clamp(pinchGap + 0.2 * span, 0.1, thresholds.pinchOn));
    thresholds.pinchOff = round(clamp(pinchGap + 0.7 * span, thresholds.pinchOn + 0.08, 0.55));
  }

  const fistGap = quantile(get("fist", (s) => s.thumbGap), 0.9);
  const upGap = quantile(get("thumbsup", (s) => s.thumbGap), 0.1);
  if (upGap - fistGap < 0.1) problems.push("Fist and thumbs-up looked too similar. Thumb setting stays at its default.");
  else thresholds.thumbTuckMax = round(clamp((fistGap + upGap) / 2, 0.3, 0.75));

  const fistBend = quantile(get("fist", (s) => s.maxAngle), 0.95);
  thresholds.straightDeg = Math.round(clamp(fistBend + 25, 130, 165));
  const openBend = quantile(get("open", (s) => Math.min(...s.angles)), 0.1);
  thresholds.palmMinDeg = Math.round(clamp(openBend - 15, 100, 145));

  const openReach = quantile(get("open", (s) => Math.min(...s.reach)), 0.1);
  const fistReach = quantile(get("fist", (s) => Math.max(...s.reach)), 0.9);
  if (openReach - fistReach < 0.15) problems.push("Open fingers and curled fingers looked too similar. Finger settings stay at their defaults.");
  else {
    const on = clamp(fistReach + 0.45 * (openReach - fistReach), 1, 1.15);
    thresholds.extPip = { on: round(on), keep: round(on - 0.06) };
  }

  info.palm = round(quantile(get("open", (s) => s.palm), 0.5));
  info.position = { x: round(quantile(get("open", (s) => s.wrist.x), 0.5)), y: round(quantile(get("open", (s) => s.wrist.y), 0.5)) };
  const spread = (key) => (quantile(get("point", (s) => s.tip[key]), 0.95) - quantile(get("point", (s) => s.tip[key]), 0.05)) / 2;
  info.jitter = round(Math.max(spread("x"), spread("y")));
  // A cursor step should be well above the hand's own tremor.
  thresholds.minStep = round(clamp(info.jitter * 2.5, 0, 0.08));
  return { ok: true, problems, calibration: { thresholds, info } };
}

// Walks through the steps from a stream of frames.
class CalibrationSession {
  constructor({ prepareMs = 2500, captureMs = 2500, timeoutMs = 12000 } = {}) {
    Object.assign(this, { prepareMs, captureMs, timeoutMs });
    this.index = 0;
    this.samples = {};
    this.start = null;
    this.result = null;
  }
  get step() {
    return STEPS[this.index];
  }
  update(sample, t) {
    if (this.result) return { phase: "done", result: this.result };
    this.start ??= t;
    const step = this.step, elapsed = t - this.start;
    if (elapsed < this.prepareMs) return { phase: "prepare", step, index: this.index, progress: elapsed / this.prepareMs };
    const list = this.samples[step.id] ??= [];
    if (sample) {
      this.captureStart ??= t;
      list.push(sample);
    }
    const captured = this.captureStart === void 0 || this.captureStart === null ? 0 : t - this.captureStart;
    if (captured >= this.captureMs && list.length >= MIN_SAMPLES) {
      this.index++;
      this.start = t;
      this.captureStart = null;
      if (this.index >= STEPS.length) {
        this.result = computeCalibration(this.samples);
        return { phase: "done", result: this.result };
      }
      return { phase: "prepare", step: this.step, index: this.index, progress: 0 };
    }
    if (elapsed - this.prepareMs > this.timeoutMs) {
      this.result = { ok: false, problems: [`No steady hand during "${step.title}". Check the lighting and try again.`], calibration: null };
      return { phase: "done", result: this.result };
    }
    return { phase: "capture", step, index: this.index, progress: Math.min(1, captured / this.captureMs), seen: !!sample };
  }
}
export { CalibrationSession, MIN_SAMPLES, STEPS, computeCalibration, quantile, toSample };
