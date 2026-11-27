// Phase 4: calibration and settings, on synthetic hands.
import test from "node:test";
import assert from "node:assert/strict";
import { CalibrationSession, STEPS, computeCalibration, toSample } from "../../static/js/calibration.js";
import { buildConfig, conditionLimits, loadSettings, sanitize, saveSettings } from "../../static/js/settings.js";
import { CONFIG, GestureEngine, analyzeHand } from "../../static/js/gestures.js";
import { QUALITY } from "../../static/js/tracking.js";
import { synth, rig, THUMB, AR } from "./synth.mjs";

// A "user" whose pinch leaves a gap (in palm lengths) between the tips.
function userHand(step, { scale = 1, pinchGap = 0.06, n = 0 } = {}) {
  const spec = {
    open: { ext: [1, 1, 1, 1], thumb: THUMB.side }, pinch: { ext: [1, 0, 0, 0], thumb: THUMB.side },
    fist: { ext: [0, 0, 0, 0], thumb: THUMB.tucked }, thumbsup: { ext: [0, 0, 0, 0], thumb: THUMB.up },
    point: { ext: [1, 0, 0, 0], thumb: THUMB.side }
  }[step];
  const lm = synth({ ...spec, scale, x: 0.5 + 0.001 * Math.sin(n), y: 0.7 + 0.001 * Math.cos(n * 1.7) });
  if (step === "pinch") lm[4] = { x: lm[8].x - (pinchGap * 0.12 * scale) / AR, y: lm[8].y, z: 0 };
  return lm;
}
const samplesFor = (opts) => Object.fromEntries(STEPS.map((s) => [s.id, Array.from({ length: 40 }, (_, n) => {
  const lm = userHand(s.id, { ...opts, n });
  return toSample(analyzeHand(lm, AR), lm);
})]));
const storage = (init = null) => { let v = init; return { getItem: () => v, setItem: (_, x) => (v = x), raw: () => v }; };

for (const scale of [0.5, 1, 1.8]) {
  test(`calibration succeeds for hand size ${scale}x with ordered thresholds`, () => {
    const r = computeCalibration(samplesFor({ scale }));
    assert.ok(r.ok);
    assert.deepEqual(r.problems, []);
    const t = r.calibration.thresholds;
    assert.ok(t.pinchOnOpen <= t.pinchOn && t.pinchOn < t.pinchOff);
    assert.ok(Math.abs(r.calibration.info.palm - 0.12 * scale) < 0.02);
  });
}
test("calibration: a user whose pinch leaves a gap is recognised only after calibrating", () => {
  const opts = { pinchGap: 0.3 };
  const run = (cfg) => {
    const r = rig(new GestureEngine(cfg));
    r.feed(10, userHand("point"));
    r.feed(30, userHand("pinch", opts));
    return r.count("open");
  };
  assert.equal(run(CONFIG), 0, "default misses it");
  const cal = computeCalibration(samplesFor(opts)).calibration;
  assert.equal(run(buildConfig(CONFIG, { calibration: cal })), 1, "calibrated finds it");
});
test("calibration: every pose still reads correctly with calibrated thresholds", () => {
  const cfg = buildConfig(CONFIG, { calibration: computeCalibration(samplesFor({})).calibration });
  for (const [step, want] of [["open", "PALM"], ["fist", "FIST"], ["thumbsup", "THUMBS_UP"], ["point", "POINT"]]) {
    const r = rig(new GestureEngine(cfg));
    r.feed(10, userHand(step));
    assert.equal(r.last().gesture, want);
  }
});
test("calibration: inseparable poses are reported and keep defaults", () => {
  const s = samplesFor({});
  s.pinch = s.open;
  s.thumbsup = s.fist;
  const r = computeCalibration(s);
  assert.ok(r.ok);
  assert.equal(r.problems.length, 2);
  assert.equal(r.calibration.thresholds.pinchOn, undefined);
  assert.equal(r.calibration.thresholds.thumbTuckMax, undefined);
  assert.equal(buildConfig(CONFIG, { calibration: r.calibration }).pinchOn, CONFIG.pinchOn);
});
test("calibration: too few frames fails", () => {
  const s = samplesFor({});
  s.fist = s.fist.slice(0, 3);
  assert.equal(computeCalibration(s).ok, false);
});
test("session: walks all steps and produces a result", () => {
  const session = new CalibrationSession();
  let t = 0, state;
  for (let i = 0; i < 2000 && state?.phase !== "done"; i++) {
    const id = session.step?.id ?? "point", lm = userHand(id, { n: i });
    state = session.update(toSample(analyzeHand(lm, AR), lm), (t += 33));
  }
  assert.equal(state.phase, "done");
  assert.ok(state.result.ok);
  assert.ok(t > 20000 && t < 40000, `took ${t} ms`);
});
test("session: no hand times out with a clear message", () => {
  const session = new CalibrationSession();
  let t = 0, state;
  while (state?.phase !== "done") state = session.update(null, (t += 100));
  assert.equal(state.result.ok, false);
  assert.match(state.result.problems[0], /No steady hand/);
});
test("settings: defaults when empty, damaged or hostile", () => {
  for (const raw of [null, "{oops", "42", JSON.stringify({ sensitivity: 99, actions: { FIST: "rm -rf" }, calibration: { thresholds: { pinchOn: 9, pinchOff: 0 } } })]) {
    const s = loadSettings(storage(raw));
    assert.ok(s.sensitivity >= 0.5 && s.sensitivity <= 2);
    assert.equal(s.actions.FIST, "undo");
    const c = buildConfig(CONFIG, s);
    assert.ok(c.pinchOff > c.pinchOn);
  }
});
test("settings: round trip, and a storage failure is reported", () => {
  const st = storage();
  assert.ok(saveSettings(st, { ...sanitize(null), sensitivity: 1.5 }));
  assert.equal(loadSettings(st).sensitivity, 1.5);
  assert.equal(saveSettings({ setItem: () => { throw new Error("full"); } }, {}), false);
});
test("settings: hold duration and sensitivity change behaviour", () => {
  const cfg = buildConfig(CONFIG, { holdScale: 2, sensitivity: 2 });
  assert.equal(cfg.holdUndoMs, 1600);
  const steps = (c) => {
    const r = rig(new GestureEngine(c));
    r.feed(15, synth({ x: 0.3 }));
    r.feed(60, (i) => synth({ x: 0.3 + 0.004 * (i + 1) }));
    return r.count("move");
  };
  assert.ok(steps(buildConfig(CONFIG, { sensitivity: 2 })) >= 1.7 * steps(CONFIG));
});
test("settings: distance hints follow the calibrated hand size", () => {
  assert.equal(conditionLimits(QUALITY, null), QUALITY);
  const l = conditionLimits(QUALITY, { calibration: { thresholds: {}, info: { palm: 0.2 } } });
  assert.ok(l.minPalm > QUALITY.minPalm && l.maxPalm > 0.3);
});
