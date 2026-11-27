// User settings stored in this browser. Everything loaded is validated and clamped,
// so a damaged or outdated entry falls back to the defaults.
const KEY = "gesturewrite.settings.v1";
const ACTIONS = { none: "Do nothing", "cycle-mode": "Switch word / sentence / paragraph", back: "Close options", undo: "Undo", redo: "Redo" };
// Poses the user may map. Pointing and pinching stay fixed: they drive selection and editing.
const MAPPABLE = { PEACE: "Two fingers", PALM: "Open palm", FIST: "Fist", THUMBS_UP: "Thumbs up" };
const DEFAULTS = Object.freeze({
  sensitivity: 1,
  holdScale: 1,
  actions: Object.freeze({ PEACE: "cycle-mode", PALM: "back", FIST: "undo", THUMBS_UP: "none" }),
  pinch: true,
  fistClosesOnly: false,
  remember: false,
  diagnostics: false,
  calibration: null
});
const LIMITS = {
  pinchOn: [0.12, 0.35], pinchOnOpen: [0.1, 0.35], pinchOff: [0.2, 0.55], thumbTuckMax: [0.3, 0.75],
  straightDeg: [130, 165], palmMinDeg: [100, 145], minStep: [0, 0.08]
};
const num = (v, lo, hi, d) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d;
function cleanCalibration(c) {
  if (!c || typeof c !== "object" || !c.thresholds) return null;
  const t = {};
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) if (Number.isFinite(c.thresholds[k])) t[k] = num(c.thresholds[k], lo, hi);
  const e = c.thresholds.extPip;
  if (e && Number.isFinite(e.on) && Number.isFinite(e.keep)) t.extPip = { on: num(e.on, 1, 1.15), keep: num(e.keep, 0.94, 1.09) };
  // Release must stay above trigger, whatever was stored.
  if (t.pinchOn && t.pinchOff && t.pinchOff < t.pinchOn + 0.05) t.pinchOff = t.pinchOn + 0.08;
  const palm = c.info?.palm;
  return { thresholds: t, info: { ...c.info, palm: num(palm, 0.02, 0.6, null) }, date: typeof c.date === "string" ? c.date : "" };
}
function sanitize(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const actions = {};
  for (const pose of Object.keys(MAPPABLE)) {
    const a = s.actions?.[pose];
    actions[pose] = Object.hasOwn(ACTIONS, a) ? a : DEFAULTS.actions[pose];
  }
  return {
    sensitivity: num(s.sensitivity, 0.5, 2, 1),
    holdScale: num(s.holdScale, 0.7, 2, 1),
    actions,
    pinch: typeof s.pinch === "boolean" ? s.pinch : true,
    fistClosesOnly: s.fistClosesOnly === true,
    remember: s.remember === true,
    diagnostics: s.diagnostics === true,
    calibration: cleanCalibration(s.calibration)
  };
}
function loadSettings(storage) {
  try {
    return sanitize(JSON.parse(storage.getItem(KEY)));
  } catch (e) {
    return sanitize(null);
  }
}
function saveSettings(storage, settings) {
  const clean = sanitize(settings);
  try {
    storage.setItem(KEY, JSON.stringify(clean));
  } catch (e) {
    return false;
  }
  return true;
}
// Engine configuration = defaults + calibration + preferences.
function buildConfig(base, settings) {
  const s = sanitize(settings);
  const t = s.calibration?.thresholds || {};
  const h = s.holdScale;
  return {
    ...base, ...t,
    sensitivity: s.sensitivity,
    actions: s.actions,
    pinch: s.pinch,
    fistClosesOnly: s.fistClosesOnly,
    dwell: Object.fromEntries(Object.entries(base.dwell).map(([k, v]) => [k, Math.round(v * h)])),
    holdConfirmMs: Math.round(base.holdConfirmMs * h),
    holdUndoMs: Math.round(base.holdUndoMs * h)
  };
}
function conditionLimits(base, settings) {
  const palm = sanitize(settings).calibration?.info?.palm;
  return palm ? { ...base, minPalm: Math.max(0.05, palm * 0.55), maxPalm: Math.min(0.5, palm * 1.8) } : base;
}
export { ACTIONS, DEFAULTS, KEY, MAPPABLE, buildConfig, conditionLimits, loadSettings, sanitize, saveSettings };
