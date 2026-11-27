// Phase 5: state machine, transitions, priority and conflicting actions (synthetic hands).
import test from "node:test";
import assert from "node:assert/strict";
import { CONFIG, GestureEngine } from "../../static/js/gestures.js";
import { HoldMachine } from "../../static/js/hold.js";
import { synth, rig, THUMB } from "./synth.mjs";

const POINT = synth(), FIST = synth({ ext: [0, 0, 0, 0], thumb: THUMB.tucked }), PEACE = synth({ ext: [1, 1, 0, 0] });
const PALM = synth({ ext: [1, 1, 1, 1] }), UP = synth({ ext: [0, 0, 0, 0], thumb: THUMB.up }), PINCH = synth({ pinch: true });
const make = (over = {}) => rig(new GestureEngine({ ...CONFIG, ...over }));
const EDIT = { editing: true, stepX: 0.07, stepY: 0.1 };
const map = (actions) => ({ actions: { ...CONFIG.actions, ...actions } });
// All fingers curled, thumb and index tips touching, held away from the palm.
const curledPinch = () => {
  const lm = synth({ ext: [0, 0, 0, 0], thumb: THUMB.side });
  lm[8] = { x: lm[5].x, y: lm[5].y - 0.04, z: 0 };
  lm[4] = { ...lm[8] };
  return lm;
};

test("machine: idle -> holding -> fired, once", () => {
  const m = new HoldMachine(), opt = { duration: 100, destructive: false, allowed: true };
  assert.equal(m.state, "idle");
  m.observe("PEACE", true, 0, 3);
  assert.equal(m.step(0, opt).fire, false);
  assert.equal(m.state, "holding");
  assert.equal(m.step(120, opt).fire, true);
  assert.equal(m.state, "fired");
  assert.equal(m.step(500, opt).fire, false);
});
test("machine: a destructive hold stays unarmed until released", () => {
  const m = new HoldMachine();
  m.observe("FIST", false, 0, 3);
  assert.equal(m.step(500, { duration: 100, destructive: true, allowed: true }).fire, false);
  assert.equal(m.state, "unarmed");
});
test("frame reports the state", () => {
  const r = make();
  r.feed(10, POINT);
  r.feed(10, FIST);
  assert.equal(r.last().state, "holding");
  r.feed(40, FIST);
  assert.equal(r.last().state, "fired");
});
test("one held fist: one undo, even over 20 s", () => {
  const r = make();
  r.feed(10, POINT);
  r.feed(600, FIST);
  assert.equal(r.count("undo"), 1);
});
test("one held pinch: one open, and one apply while editing", () => {
  const r = make();
  r.feed(10, POINT);
  r.feed(20, PINCH);
  assert.equal(r.count("open"), 1);
  r.engine.setContext(EDIT);
  r.feed(200, PINCH);
  assert.equal(r.count("confirm"), 0, "the opening pinch never applies");
  r.feed(10, POINT);
  r.feed(200, PINCH);
  assert.equal(r.count("confirm"), 1);
});
test("transition: a pinch that closes straight into a fist opens nothing", () => {
  const r = make();
  r.feed(10, POINT);
  r.feed(4, curledPinch());
  r.feed(40, FIST);
  assert.equal(r.count("open"), 0);
});
test("transition: a curled pinch that is held still opens", () => {
  const r = make();
  r.feed(10, POINT);
  r.feed(20, curledPinch());
  assert.equal(r.count("open"), 1);
});
test("transition: gestures after a pinch start from zero", () => {
  const r = make();
  r.feed(10, POINT);
  r.feed(30, PEACE);
  r.feed(10, PINCH);
  assert.equal(r.feed(8, PEACE).filter((e) => e.type === "cycle-mode").length, 0);
});
test("transition: alternating poses faster than their hold time does nothing", () => {
  const r = make();
  r.feed(10, POINT);
  r.feed(400, (i) => [FIST, PEACE, PALM][Math.floor(i / 6) % 3]);
  assert.equal(r.events.filter((e) => e.type !== "move").length, 0);
});
test("conflicts: a held-gesture action keeps the minimum gap after any action", () => {
  const r = make();
  r.feed(10, POINT);
  r.feed(900, (i) => [PINCH, PALM, POINT, FIST, PEACE][Math.floor(i / 30) % 5]);
  const acts = r.events.filter((e) => e.type !== "move");
  assert.ok(acts.length > 5);
  for (let i = 1; i < acts.length; i++) {
    if (["open", "confirm"].includes(acts[i].type)) continue;
    assert.ok(acts[i].t - acts[i - 1].t >= CONFIG.actionGapMs, `${acts[i - 1].type} -> ${acts[i].type}`);
  }
});
test("confidence: a barely-curled fist does not undo", () => {
  const weak = synth({ ext: [0, 0, 0, 0], thumb: THUMB.tucked }), w = weak[0], p = weak[6];
  weak[8] = { x: w.x + (p.x - w.x) * 1.07, y: w.y + (p.y - w.y) * 1.07, z: 0 };
  const r = make();
  r.feed(10, POINT);
  r.feed(100, weak);
  assert.equal(r.count("undo"), 0);
});
test("mapping: thumbs up does nothing by default and can be mapped to redo", () => {
  const a = make();
  a.feed(10, POINT);
  a.feed(60, UP);
  assert.equal(a.events.length, 0);
  const b = make(map({ THUMBS_UP: "redo" }));
  b.feed(10, POINT);
  b.feed(18, UP);
  assert.equal(b.count("redo"), 0, "destructive actions use the long hold");
  b.feed(40, UP);
  assert.equal(b.count("redo"), 1);
});
test("mapping: a destructive action on any pose needs a release first", () => {
  for (const [pose, lm] of [["PALM", PALM], ["PEACE", PEACE], ["THUMBS_UP", UP]]) {
    const r = make(map({ [pose]: "undo" }));
    r.feed(90, lm);
    assert.equal(r.count("undo"), 0, `${pose} on entry`);
    r.feed(10, POINT);
    r.feed(60, lm);
    assert.equal(r.count("undo"), 1, pose);
  }
});
test("mapping: disabled gestures and disabled pinch do nothing", () => {
  const r = make({ ...map({ FIST: "none", PEACE: "none" }), pinch: false });
  r.feed(10, POINT);
  r.feed(60, FIST);
  r.feed(60, PEACE);
  r.feed(60, PINCH);
  assert.equal(r.events.filter((e) => e.type !== "move").length, 0);
});
test("option: fist closes the options panel without undoing", () => {
  const r = make({ fistClosesOnly: true });
  r.engine.setContext(EDIT);
  r.feed(10, POINT);
  r.feed(40, FIST);
  assert.equal(r.count("back"), 1);
  assert.equal(r.count("undo"), 0);
  r.engine.setContext({ editing: false });
  r.feed(60, FIST);
  assert.equal(r.count("undo"), 0, "the same fist must not then undo");
});

// Intermediate shapes between two poses: every point moves a little each frame.
const morph = (a, b, n) => (i) => { const k = Math.min(1, (i + 1) / n); return a.map((p, j) => ({ x: p.x + (b[j].x - p.x) * k, y: p.y + (b[j].y - p.y) * k, z: 0 })); };
for (const [name, target] of [["fist", FIST], ["thumbs up", UP], ["pinch", PINCH]]) {
  for (const frames of [1, 4, 10]) {
    test(`pointer: changing from pointing to ${name} over ${frames} frames does not move the selection`, () => {
      const r = make();
      r.feed(15, POINT);
      r.feed(frames, morph(POINT, target, frames));
      r.feed(20, target);
      assert.equal(r.count("move"), 0);
    });
  }
}
