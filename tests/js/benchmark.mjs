// Checks the recorder and the scoring maths on a synthetic recording. Not an accuracy result.
import test from "node:test";
import assert from "node:assert/strict";
import { Recorder } from "../../static/js/recorder.js";
import { GestureEngine } from "../../static/js/gestures.js";
import { score } from "../benchmark/score.mjs";
import { synth, THUMB, AR } from "./synth.mjs";

const HANDS = {
  POINT: synth(), PEACE: synth({ ext: [1, 1, 0, 0] }), PALM: synth({ ext: [1, 1, 1, 1] }),
  FIST: synth({ ext: [0, 0, 0, 0], thumb: THUMB.tucked }), THUMBS_UP: synth({ ext: [0, 0, 0, 0], thumb: THUMB.up }),
  PINCH: synth({ pinch: true }), OTHER: synth({ ext: [0, 0, 1, 1] }), NONE: null
};
function record(handFor = (label) => HANDS[label], switchAt = 1000) {
  const r = new Recorder({ rounds: 2 });
  let t = 1000;
  while (!r.done) {
    // The user forms the next pose during "prepare"; briefly relaxes first.
    const [label] = r.queue[r.index];
    const early = r.start === null || t - r.start < switchAt;
    r.update(early ? HANDS.POINT : handFor(label), (t += 33), AR);
  }
  return r.data("synthetic");
}
test("recorder: covers every prompt in every round with labelled frames", () => {
  const data = record();
  const labels = new Set(data.frames.map((f) => f.label).filter(Boolean));
  assert.equal(labels.size, 8);
  assert.equal(new Set(data.frames.map((f) => f.seg)).size, 16);
  assert.ok(data.frames.some((f) => f.label === null));
});
test("recording survives JSON and scores perfectly on perfect synthetic input", () => {
  const r = score(JSON.parse(JSON.stringify(record())), GestureEngine);
  assert.equal(r.accuracy, 1);
  assert.equal(r.macroF1, 1);
  assert.equal(r.falseActions.length, 0);
});
test("scoring: a wrong pose lowers recall and precision of the right classes", () => {
  // The wrong pose appears during recording, so the action it triggers is scored.
  const r = score(record((label) => label === "PEACE" ? HANDS.PALM : HANDS[label], 4000), GestureEngine);
  assert.equal(r.perClass.PEACE.recall, 0);
  assert.equal(r.perClass.PEACE.falseNegativeRate, 1);
  assert.ok(r.perClass.PALM.precision < 0.6);
  assert.ok(r.falseActions.some((a) => a.type === "back" && a.during === "PEACE"));
});
test("scoring: rejects files that are not recordings", () => {
  assert.throws(() => score({ frames: [] }, GestureEngine));
});
