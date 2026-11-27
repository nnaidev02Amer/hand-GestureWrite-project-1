// Gesture engine regression tests on SYNTHETIC landmarks.
// They verify rule and timing logic only. They say nothing about webcam accuracy.
//
// Run:      node --test regression.mjs
// Compare:  set GESTURES to another gestures.js to run the same tests against it.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const target = process.env.GESTURES
  ? pathToFileURL(path.resolve(process.env.GESTURES)).href
  : new URL("../../static/js/gestures.js", import.meta.url).href;
const { GestureEngine } = await import(target);

const AR = 4 / 3;
const EDIT = { editing: true, stepX: 0.07, stepY: 0.1 };
const THUMB = { side: [-0.1, -0.05], tucked: [-0.01, -0.115], up: [-0.05, -0.23], flat: [-0.15, -0.115] };
const FINGERS = [[5, 6, 7, 8, -0.03, -0.115], [9, 10, 11, 12, 0, -0.12], [13, 14, 15, 16, 0.03, -0.115], [17, 18, 19, 20, 0.055, -0.1]];
const EXT = { POINT: [1, 0, 0, 0], PEACE: [1, 1, 0, 0], PALM: [1, 1, 1, 1], FIST: [0, 0, 0, 0] };

// Upright synthetic hand with the wrist at (x, y).
function hand(pose = "POINT", { x = 0.5, y = 0.8, thumb, pinch = false } = {}) {
  const lm = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
  const put = (i, dx, dy, z = 0) => (lm[i] = { x: x + dx, y: y + dy, z });
  FINGERS.forEach(([mcp, pip, dip, tip, bx, by], f) => {
    const open = EXT[pose][f];
    put(mcp, bx, by);
    put(pip, bx, by - 0.05);
    put(dip, bx, open ? by - 0.08 : by - 0.025);
    put(tip, bx, open ? by - 0.11 : by);
  });
  const th = thumb ?? (pose === "FIST" ? THUMB.tucked : THUMB.side);
  put(2, th[0] / 2, th[1] / 2);
  put(4, th[0], th[1]);
  if (pinch) lm[4] = { x: lm[8].x + 0.01, y: lm[8].y, z: 0 };
  return lm;
}
const thumbsUp = (o) => hand("FIST", { ...o, thumb: THUMB.up });
const pinching = (o) => hand("POINT", { ...o, pinch: true });

// Index finger aimed at the camera: short on screen, long in depth.
function pointingAtCamera() {
  const lm = hand("POINT");
  const m = lm[5];
  lm[6] = { x: m.x, y: m.y - 0.012, z: -0.04 };
  lm[7] = { x: m.x, y: m.y - 0.017, z: -0.065 };
  lm[8] = { x: m.x, y: m.y - 0.022, z: -0.09 };
  return lm;
}

function rig({ dt = 33, editing = false } = {}) {
  const engine = new GestureEngine();
  if (editing) engine.setContext(EDIT);
  let t = 1000;
  const events = [];
  const feed = (n, frame) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      t += dt;
      const lm = typeof frame === "function" ? frame(i) : frame;
      const res = engine.update(lm, t, AR);
      for (const e of res.events) {
        const ev = { ...e, t };
        out.push(ev);
        events.push(ev);
      }
      rig.last = res;
    }
    return out;
  };
  return {
    engine, events, feed,
    count: (type) => events.filter((e) => e.type === type).length,
    stall: (ms) => (t += ms),
    now: () => t,
    last: () => rig.last
  };
}
function noise(seed) {
  let s = seed;
  return (amp) => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * amp;
}
const ready = (r) => r.feed(10, hand("POINT"));

// ---- Thumbs-up versus fist / undo protection ----
for (const [name, thumb] of [["thumbs up", THUMB.up], ["thumb sticking out flat", THUMB.flat], ["thumb sticking out to the side", THUMB.side]]) {
  test(`undo protection: ${name} held 3 s never undoes`, () => {
    const r = rig();
    ready(r);
    r.feed(90, hand("FIST", { thumb }));
    assert.equal(r.count("undo"), 0);
  });
}
test("undo protection: index aimed at the camera never undoes", () => {
  const r = rig();
  ready(r);
  r.feed(90, pointingAtCamera());
  assert.equal(r.count("undo"), 0);
});
test("fist: a tucked-thumb fist held undoes exactly once and never opens a panel", () => {
  const r = rig();
  ready(r);
  r.feed(150, hand("FIST"));
  assert.equal(r.count("undo"), 1);
  assert.equal(r.count("open"), 0);
});
test("fist: a short fist does not undo", () => {
  const r = rig();
  ready(r);
  r.feed(18, hand("FIST"));
  r.feed(20, hand("POINT"));
  assert.equal(r.count("undo"), 0);
});
test("fist: thumb moving from up to tucked starts a fresh full hold", () => {
  const r = rig();
  ready(r);
  r.feed(60, thumbsUp());
  assert.equal(r.count("undo"), 0);
  r.feed(15, hand("FIST"));
  assert.equal(r.count("undo"), 0, "time spent in thumbs-up must not count");
  r.feed(30, hand("FIST"));
  assert.equal(r.count("undo"), 1);
});

// ---- Open palm, peace, pinch ----
test("open palm: fires back exactly once while held", () => {
  const r = rig();
  ready(r);
  r.feed(90, hand("PALM"));
  assert.equal(r.count("back"), 1);
});
test("two fingers: switches mode once while held", () => {
  const r = rig();
  ready(r);
  r.feed(90, hand("PEACE"));
  assert.equal(r.count("cycle-mode"), 1);
});
test("pinch: opens once while held", () => {
  const r = rig();
  ready(r);
  r.feed(60, pinching());
  assert.equal(r.count("open"), 1);
});
test("pinch: short pinch does not confirm; held pinch confirms exactly once", () => {
  const r = rig({ editing: true });
  ready(r);
  r.feed(10, pinching());
  r.feed(10, hand("POINT"));
  assert.equal(r.count("confirm"), 0);
  r.feed(60, pinching());
  assert.equal(r.count("confirm"), 1);
});

// ---- Slow, still and fast pointing ----
for (const [axis, speed] of [["x", 0.0005], ["x", 0.0008], ["x", 0.0011], ["y", 0.0008]]) {
  test(`slow pointing: ${axis} at ${speed}/frame is followed`, () => {
    const r = rig();
    const at = (d) => hand("POINT", axis === "x" ? { x: 0.3 + d } : { y: 0.6 + d });
    r.feed(15, at(0));
    const frames = Math.round(0.3 / speed);
    r.feed(frames, (i) => at(speed * (i + 1)));
    r.feed(20, at(speed * frames));
    const expected = Math.floor(0.3 / (axis === "x" ? 0.04 : 0.075));
    const got = r.count("move");
    assert.ok(got >= expected - 1 && got <= expected, `expected ~${expected} steps, got ${got}`);
    assert.ok(r.events.every((e) => (axis === "x" ? e.dx === 1 : e.dy === 1)), "wrong direction");
  });
}
for (const amp of [0.002, 0.006]) {
  test(`jitter: still hand with +/-${amp} noise for 20 s does not move`, () => {
    const r = rig();
    const n = noise(11);
    r.feed(600, () => hand("POINT", { x: 0.5 + n(amp), y: 0.7 + n(amp) }));
    assert.equal(r.count("move"), 0);
  });
}
test("fast pointing: no trailing steps after the hand stops", () => {
  const r = rig();
  r.feed(15, hand("POINT", { x: 0.3 }));
  const during = r.feed(5, (i) => hand("POINT", { x: 0.3 + 0.08 * (i + 1) }));
  const stopped = r.now();
  const after = r.feed(60, hand("POINT", { x: 0.7 }));
  assert.ok(during.length >= 1, "fast movement must still register");
  assert.ok(after.length <= 1, `${after.length} steps after stopping`);
  assert.ok(after.every((e) => e.t - stopped <= 250), "late step");
});
test("moderate pointing: a sustained sweep is followed in order", () => {
  const r = rig();
  r.feed(15, hand("POINT", { x: 0.2 }));
  r.feed(60, (i) => hand("POINT", { x: 0.2 + 0.008 * (i + 1) }));
  r.feed(20, hand("POINT", { x: 0.68 }));
  assert.ok(r.count("move") >= 9 && r.count("move") <= 12, `got ${r.count("move")}`);
  assert.ok(r.events.every((e) => e.dx === 1));
});
test("pointing: reversing direction steps backwards", () => {
  const r = rig();
  r.feed(15, hand("POINT", { x: 0.3 }));
  r.feed(60, (i) => hand("POINT", { x: 0.3 + 0.004 * (i + 1) }));
  const back = r.feed(60, (i) => hand("POINT", { x: 0.54 - 0.004 * (i + 1) }));
  assert.ok(back.filter((e) => e.dx === -1).length >= 4);
});

// ---- Tracking loss ----
for (const lost of [1, 5, 14, 40]) {
  test(`tracking loss during pinch (${lost} frames): hold is cancelled and stays cancelled`, () => {
    const r = rig({ editing: true });
    ready(r);
    r.feed(15, pinching());
    r.feed(lost, null);
    r.feed(60, pinching());
    assert.equal(r.count("confirm"), 0);
    r.feed(10, hand("POINT"));
    r.feed(40, pinching());
    assert.equal(r.count("confirm"), 1, "a fresh pinch after release must work");
  });
  test(`tracking loss during fist (${lost} frames): hold is cancelled and stays cancelled`, () => {
    const r = rig();
    ready(r);
    r.feed(18, hand("FIST"));
    r.feed(lost, null);
    r.feed(60, hand("FIST"));
    assert.equal(r.count("undo"), 0);
    r.feed(10, hand("POINT"));
    r.feed(40, hand("FIST"));
    assert.equal(r.count("undo"), 1, "a fresh fist after release must work");
  });
}
test("tracking loss: a hand entering as a fist does not undo", () => {
  const r = rig();
  r.feed(90, hand("FIST"));
  assert.equal(r.count("undo"), 0);
});
test("tracking loss: a hand entering already pinching does not open or confirm", () => {
  const a = rig();
  a.feed(60, pinching());
  assert.equal(a.count("open"), 0);
  const b = rig({ editing: true });
  b.feed(60, pinching());
  assert.equal(b.count("confirm"), 0);
});
test("tracking loss: reappearing somewhere else does not move the selection", () => {
  const r = rig();
  r.feed(15, hand("POINT", { x: 0.3 }));
  r.feed(10, null);
  r.feed(30, hand("POINT", { x: 0.7 }));
  assert.equal(r.count("move"), 0);
});
test("repeated activation: brief dropouts do not re-fire two fingers or open palm", () => {
  for (const [pose, type] of [["PEACE", "cycle-mode"], ["PALM", "back"]]) {
    const r = rig();
    ready(r);
    for (let k = 0; k < 6; k++) {
      r.feed(40, hand(pose));
      r.feed(2, null);
    }
    assert.equal(r.count(type), 1, type);
  }
});
test("recovery: after a long absence two fingers works again", () => {
  const r = rig();
  ready(r);
  r.feed(40, hand("PEACE"));
  r.feed(40, null);
  r.feed(40, hand("PEACE"));
  assert.equal(r.count("cycle-mode"), 2);
});
test("repeated activation: two separate fists undo twice", () => {
  const r = rig();
  ready(r);
  r.feed(40, hand("FIST"));
  r.feed(45, hand("POINT"));
  r.feed(40, hand("FIST"));
  assert.equal(r.count("undo"), 2);
});

// A held fist whose thumb briefly crosses the "tucked" threshold, long enough to change the vote.
const wobblingFist = (i) => hand("FIST", { thumb: i % 60 < 54 ? THUMB.tucked : THUMB.up });
test("repeated activation: a wobbling thumb on a held fist undoes at most once", () => {
  const r = rig();
  ready(r);
  r.feed(40, hand("FIST"));
  r.feed(300, wobblingFist);
  assert.equal(r.count("undo"), 1);
});
test("tracking loss: a hand entering as a wobbling fist does not undo", () => {
  const r = rig();
  r.feed(300, wobblingFist);
  assert.equal(r.count("undo"), 0);
});

// ---- Invalid landmarks ----
const BAD = {
  "NaN coordinate": () => { const l = hand(); l[8] = { x: NaN, y: 0.5, z: 0 }; return l; },
  "Infinity coordinate": () => { const l = hand(); l[0] = { x: 0.5, y: Infinity, z: 0 }; return l; },
  "NaN depth": () => { const l = hand(); l[6] = { ...l[6], z: NaN }; return l; },
  "20 points": () => hand().slice(0, 20),
  "empty array": () => [],
  "missing point": () => { const l = hand(); l[12] = undefined; return l; },
  "collapsed hand": () => Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 })),
  "far outside frame": () => hand("POINT", { x: 7 })
};
for (const [name, make] of Object.entries(BAD)) {
  test(`invalid landmarks (${name}): no crash, no events, holds cancelled`, () => {
    const r = rig();
    ready(r);
    r.feed(18, hand("FIST"));
    const during = r.feed(1, make());
    assert.equal(during.length, 0);
    assert.equal(r.last().hand, false);
    r.feed(60, hand("FIST"));
    assert.equal(r.count("undo"), 0);
    r.feed(15, hand("POINT"));
    assert.equal(r.last().gesture, "POINT", "tracking recovers");
  });
}

// ---- Stale frames and timestamps ----
test("stale frames: a stall during pinch cannot confirm", () => {
  const r = rig({ editing: true });
  ready(r);
  r.feed(5, pinching());
  r.stall(5000);
  r.feed(60, pinching());
  assert.equal(r.count("confirm"), 0);
});
test("stale frames: a stall during fist cannot undo", () => {
  const r = rig();
  ready(r);
  r.feed(8, hand("FIST"));
  r.stall(5000);
  r.feed(60, hand("FIST"));
  assert.equal(r.count("undo"), 0);
});
test("stale frames: a stall followed by a jump does not move the selection", () => {
  const r = rig();
  r.feed(15, hand("POINT", { x: 0.3 }));
  r.stall(2000);
  r.feed(30, hand("POINT", { x: 0.7 }));
  assert.equal(r.count("move"), 0);
});
test("stale frames: repeated or backward timestamps are ignored", () => {
  const r = rig({ editing: true });
  ready(r);
  r.feed(5, pinching());
  const t = r.now();
  for (const bad of [t, t - 500, NaN, undefined]) {
    assert.equal(r.engine.update(pinching(), bad, AR).events.length, 0);
  }
  r.feed(40, pinching());
  assert.equal(r.count("confirm"), 1, "valid frames continue normally");
});

// ---- Slower camera ----
test("10 fps: pinch, fist, two fingers and pointing still work", () => {
  const r = rig({ dt: 100 });
  r.feed(8, hand("POINT"));
  r.feed(15, pinching());
  r.feed(8, hand("POINT"));
  r.feed(20, hand("FIST"));
  r.feed(8, hand("POINT"));
  r.feed(10, hand("PEACE"));
  r.feed(8, hand("POINT", { x: 0.3 }));
  r.feed(20, (i) => hand("POINT", { x: 0.3 + 0.01 * (i + 1) }));
  assert.equal(r.count("open"), 1);
  assert.equal(r.count("undo"), 1);
  assert.equal(r.count("cycle-mode"), 1);
  assert.ok(r.count("move") >= 3);
});
