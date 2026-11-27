// Phase 2: one group of tests per gesture, on synthetic hands and on real-model photo landmarks.
// Neither is webcam accuracy. Run: node --test gestures.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { synth, rig, THUMB, AR } from "./synth.mjs";

const target = process.env.GESTURES
  ? pathToFileURL(path.resolve(process.env.GESTURES)).href
  : new URL("../../static/js/gestures.js", import.meta.url).href;
const M = await import(target);
const pose = (lm) => M.classifyHand(M.analyzeHand(lm, AR));
const make = () => new M.GestureEngine();

const POSES = {
  POINT: { ext: [1, 0, 0, 0], thumb: THUMB.side },
  PEACE: { ext: [1, 1, 0, 0], thumb: THUMB.side },
  PALM: { ext: [1, 1, 1, 1], thumb: THUMB.side },
  FIST: { ext: [0, 0, 0, 0], thumb: THUMB.tucked },
  THUMBS_UP: { ext: [0, 0, 0, 0], thumb: THUMB.up }
};
const TRANSFORMS = {
  upright: {},
  "far (40% size)": { scale: 0.4 },
  "near (180% size)": { scale: 1.8 },
  "rotated +30": { rot: 30 },
  "rotated -30": { rot: -30 },
  "left side of frame": { x: 0.2 }
};
for (const [name, spec] of Object.entries(POSES)) {
  for (const [tn, tr] of Object.entries(TRANSFORMS)) {
    if (name === "THUMBS_UP" && tn.startsWith("rotated")) continue;
    test(`${name}: recognised when ${tn}`, () => assert.equal(pose(synth({ ...spec, ...tr })), name));
  }
}
test("thumbs down is neither fist nor thumbs up", () => {
  assert.equal(pose(synth({ ext: [0, 0, 0, 0], thumb: [-0.05, 0.12] })), "OTHER");
});
test("open palm: half-closed fingers are not an open palm", () => {
  assert.notEqual(pose(synth({ ext: [1, 1, 1, 1], bend: 70, thumb: THUMB.side })), "PALM");
});
test("finger state: tiny jitter at the extension threshold does not flicker", () => {
  let prev, flips = 0, last;
  for (let i = 0; i < 200; i++) {
    const lm = synth(POSES.POINT), w = lm[0], p = lm[6], f = 1.08 * (i % 2 ? 1.004 : 0.996);
    lm[8] = { x: w.x + (p.x - w.x) * f, y: w.y + (p.y - w.y) * f, z: 0 };
    last = M.analyzeHand(lm, AR, last?.ext);
    if (i > 1 && last.ext[0] !== prev) flips++;
    prev = last.ext[0];
  }
  assert.equal(flips, 0);
});
test("confidence: clear poses score high, borderline poses score low", () => {
  const e = make(), r = rig(e);
  r.feed(10, synth(POSES.POINT));
  assert.ok(r.last().confidence > 0.8, `clear ${r.last().confidence}`);
  const lm = synth(POSES.POINT), w = lm[0], p = lm[10];
  lm[12] = { x: w.x + (p.x - w.x) * 1.02, y: w.y + (p.y - w.y) * 1.02, z: 0 };
  r.feed(10, lm);
  assert.ok(r.last().confidence < 0.6, `borderline ${r.last().confidence}`);
});

// ---- Pinch: accidental proximity ----
const near = (ratio, ext = [1, 0, 0, 0]) => {
  const lm = synth({ ext, thumb: THUMB.side });
  lm[4] = { x: lm[8].x - (ratio * 0.12) / AR, y: lm[8].y, z: lm[8].z };
  return lm;
};
test("pinch: touching tips opens", () => {
  const r = rig(make());
  r.feed(10, synth(POSES.POINT));
  r.feed(20, near(0.08));
  assert.equal(r.count("open"), 1);
});
test("pinch: open hand with thumb resting near the index (ratio 0.27) does not open", () => {
  const r = rig(make());
  r.feed(10, synth(POSES.PALM));
  r.feed(40, near(0.27, [1, 1, 1, 1]));
  assert.equal(r.count("open"), 0);
});
test("pinch: a relaxed gap of 0.42 still arms the next pinch", () => {
  const r = rig(make());
  r.feed(10, near(0.42));
  r.feed(20, near(0.08));
  assert.equal(r.count("open"), 1);
});
test("pinch: tips overlapping on screen but far apart in depth do not open", () => {
  const r = rig(make());
  r.feed(10, synth(POSES.POINT));
  const lm = near(0.05);
  lm[4].z = 0.1;
  lm[8] = { ...lm[8], z: -0.1 };
  r.feed(30, lm);
  assert.equal(r.count("open"), 0);
});

// ---- Real-model landmarks from still photos ----
const photos = JSON.parse(fs.readFileSync(new URL("../fixtures/photo_landmarks.json", import.meta.url))).samples;
const EXPECT = { pointing_up: "POINT", thumbs_up: "THUMBS_UP", thumbs_down: "OTHER", victory: "PEACE", woman_hands: "PALM" };
// The mirrored victory photo is skipped: the model itself returns a curled middle finger for it.
const skip = (s) => s.photo === "victory" && s.variant === "flip";
for (const [name, want] of Object.entries(EXPECT)) {
  test(`photo: ${name} reads ${want} in every altered copy`, () => {
    const wrong = photos.filter((s) => s.photo === name && !skip(s))
      .flatMap((s) => s.hands.map((h) => [s.variant, pose(h)])).filter(([, p]) => p !== want);
    assert.deepEqual(wrong, []);
  });
}
test("photo: no sample ever opens a panel, applies, or undoes", () => {
  const bad = [];
  for (const s of photos) for (const h of s.hands) {
    for (const editing of [false, true]) {
      const e = make();
      if (editing) e.setContext({ editing: true, stepX: 0.07, stepY: 0.1 });
      const r = rig(e);
      r.feed(10, synth(POSES.POINT));
      r.feed(60, h);
      for (const ev of r.events) if (["open", "confirm", "undo"].includes(ev.type)) bad.push(`${s.photo}/${s.variant}:${ev.type}`);
    }
  }
  assert.deepEqual(bad, []);
});
