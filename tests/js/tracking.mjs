// Phase 3: camera recovery, condition hints and hand-jump protection (no real camera).
import test from "node:test";
import assert from "node:assert/strict";
import { CameraSupervisor, ConditionMonitor, meanLuma } from "../../static/js/tracking.js";
import { GestureEngine } from "../../static/js/gestures.js";
import { synth, rig, THUMB } from "./synth.mjs";

function fakeTimers() {
  const q = [];
  return {
    q,
    timer: (fn, ms) => (q.push({ fn, ms }), q.at(-1)),
    cancel: (h) => { const i = q.indexOf(h); if (i >= 0) q.splice(i, 1); },
    run: async () => { const j = q.shift(); await j?.fn(); return j?.ms; }
  };
}
const supervisor = (results) => {
  const f = fakeTimers(), states = [];
  let calls = 0;
  const s = new CameraSupervisor({ open: async () => results[calls++] ?? false, onState: (x) => states.push(x), timer: f.timer, cancel: f.cancel });
  return { s, f, states, calls: () => calls };
};
test("camera: recovers after failures with growing delays", async () => {
  const { s, f, states, calls } = supervisor([false, false, true]);
  s.lost();
  const delays = [await f.run(), await f.run(), await f.run()];
  assert.deepEqual(delays, [500, 1500, 3000]);
  assert.equal(calls(), 3);
  assert.deepEqual(states, ["recovering", "ok"]);
  assert.equal(f.q.length, 0);
});
test("camera: gives up after the last delay, and a retry starts again", async () => {
  const { s, f, states, calls } = supervisor([false, false, false, false, false, true]);
  s.lost();
  while (f.q.length) await f.run();
  assert.equal(s.state, "failed");
  assert.equal(calls(), 5);
  await s.retryNow();
  assert.equal(s.state, "ok");
  assert.deepEqual(states, ["recovering", "failed", "recovering", "ok"]);
});
test("camera: repeated loss signals schedule only one attempt", () => {
  const { s, f } = supervisor([]);
  s.lost(); s.lost(); s.lost();
  assert.equal(f.q.length, 1);
});
test("camera: an exception while opening counts as a failure", async () => {
  const f = fakeTimers();
  const s = new CameraSupervisor({ open: async () => { throw new Error("busy"); }, timer: f.timer, cancel: f.cancel });
  s.lost();
  await f.run();
  assert.equal(s.state, "recovering");
  assert.equal(f.q.length, 1);
});
test("camera: default timers are not called as object methods", async () => {
  const real = globalThis.setTimeout;
  let receiver = "unset";
  globalThis.setTimeout = function () { receiver = this; return 1; };
  try { new CameraSupervisor({ open: async () => true }).lost(); } finally { globalThis.setTimeout = real; }
  assert.ok(receiver === undefined || receiver === globalThis);
});
test("conditions: hint only after the condition persists, and clears", () => {
  const m = new ConditionMonitor();
  assert.equal(m.update({ palm: 0.04, luma: 120 }, 0), "");
  assert.equal(m.update({ palm: 0.04, luma: 120 }, 1300), "move closer");
  assert.equal(m.update({ palm: 0.12, luma: 120 }, 1400), "");
  m.update({ palm: null, luma: 10 }, 2000);
  assert.equal(m.update({ palm: null, luma: 10 }, 3300), "too dark");
  m.update({ palm: 0.5, luma: 120 }, 4000);
  assert.equal(m.update({ palm: 0.5, luma: 120 }, 5300), "move back");
});
test("conditions: mean brightness", () => {
  assert.equal(meanLuma(new Uint8ClampedArray([0, 0, 0, 255])), 0);
  assert.ok(Math.abs(meanLuma(new Uint8ClampedArray([255, 255, 255, 255])) - 255) < 0.01);
});

// ---- Hand identity: a different hand appearing in one frame ----
const point = (x) => synth({ ext: [1, 0, 0, 0], x });
const fist = (x) => synth({ ext: [0, 0, 0, 0], thumb: THUMB.tucked, x });
test("identity: a hand that jumps across the frame does not move the selection", () => {
  const r = rig(new GestureEngine());
  r.feed(20, point(0.2));
  r.feed(30, point(0.8));
  assert.equal(r.count("move"), 0);
});
test("identity: a jump during a fist hold cancels it", () => {
  const r = rig(new GestureEngine());
  r.feed(10, point(0.5));
  r.feed(18, fist(0.5));
  r.feed(60, fist(0.9));
  assert.equal(r.count("undo"), 0);
});
test("identity: fast but continuous movement is not treated as a jump", () => {
  const r = rig(new GestureEngine());
  r.feed(10, point(0.2));
  r.feed(8, (i) => point(0.2 + 0.07 * (i + 1)));
  assert.ok(r.count("move") >= 2);
});
