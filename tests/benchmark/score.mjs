// Replays a labelled recording through a gesture engine and scores it.
export const CLASSES = ["POINT", "PEACE", "PALM", "FIST", "THUMBS_UP", "PINCH", "OTHER", "NONE"];
// Which actions are legitimate while the user is asked to hold each gesture.
const ALLOWED = { POINT: ["move"], PEACE: ["cycle-mode"], PALM: ["back"], FIST: ["undo"], PINCH: ["open", "confirm"] };

export function score(recording, Engine, { settleMs = 700 } = {}) {
  if (recording?.format !== "gesturewrite-recording-1" || !Array.isArray(recording.frames)) throw new Error("not a GestureWrite recording");
  const engine = new Engine();
  const confusion = Object.fromEntries(CLASSES.map((a) => [a, Object.fromEntries(CLASSES.map((p) => [p, 0]))]));
  const segStart = new Map(), falseActions = [];
  let frames = 0, changes = 0, labelledMs = 0, missedHand = 0, handFrames = 0, prev = null;
  for (const f of recording.frames) {
    const lm = f.lm && f.lm.map(([x, y, z]) => ({ x, y, z }));
    const out = engine.update(lm, f.t, recording.aspect);
    if (!f.label) { prev = null; continue; }
    if (!segStart.has(f.seg)) segStart.set(f.seg, f.t);
    // The first moments of a segment are left out while the user settles.
    if (f.t - segStart.get(f.seg) < settleMs) { prev = null; continue; }
    let got = !out.hand ? "NONE" : out.gesture;
    if (got === "NONE" && out.hand) got = "OTHER";
    if (!CLASSES.includes(got)) got = "OTHER";
    confusion[f.label][got]++;
    frames++;
    if (prev && prev.seg === f.seg) {
      labelledMs += f.t - prev.t;
      if (prev.got !== got) changes++;
    }
    prev = { seg: f.seg, t: f.t, got };
    if (f.label !== "NONE") {
      handFrames++;
      if (!lm) missedHand++;
    }
    for (const e of out.events) if (!(ALLOWED[f.label] || []).includes(e.type)) falseActions.push({ type: e.type, during: f.label, t: f.t });
  }
  const perClass = {};
  for (const c of CLASSES) {
    const tp = confusion[c][c];
    const fn = CLASSES.reduce((s, p) => s + confusion[c][p], 0) - tp;
    const fp = CLASSES.reduce((s, a) => s + confusion[a][c], 0) - tp;
    const tn = frames - tp - fn - fp;
    if (tp + fn === 0) continue;
    const precision = tp + fp ? tp / (tp + fp) : 0, recall = tp / (tp + fn);
    perClass[c] = {
      support: tp + fn, precision, recall,
      f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0,
      falsePositiveRate: fp + tn ? fp / (fp + tn) : 0,
      falseNegativeRate: 1 - recall
    };
  }
  const correct = CLASSES.reduce((s, c) => s + confusion[c][c], 0);
  const list = Object.values(perClass);
  return {
    frames,
    accuracy: frames ? correct / frames : 0,
    macroF1: list.length ? list.reduce((s, m) => s + m.f1, 0) / list.length : 0,
    perClass, confusion, falseActions,
    falseActionsPerMinute: labelledMs ? falseActions.length / (labelledMs / 60000) : 0,
    labelChangesPerSecond: labelledMs ? changes / (labelledMs / 1000) : 0,
    handDropoutRate: handFrames ? missedHand / handFrames : 0
  };
}

export function report(name, r) {
  const pc = (v) => (v * 100).toFixed(1) + "%";
  const lines = [`== ${name}`, `frames ${r.frames} | accuracy ${pc(r.accuracy)} | macro F1 ${pc(r.macroF1)}`,
    `false actions ${r.falseActions.length} (${r.falseActionsPerMinute.toFixed(2)}/min) | label changes ${r.labelChangesPerSecond.toFixed(2)}/s | hand dropout ${pc(r.handDropoutRate)}`,
    "class       frames  precision  recall    F1      FPR     FNR"];
  for (const [c, m] of Object.entries(r.perClass)) lines.push(`${c.padEnd(11)} ${String(m.support).padStart(6)}  ${pc(m.precision).padStart(9)}  ${pc(m.recall).padStart(6)}  ${pc(m.f1).padStart(6)}  ${pc(m.falsePositiveRate).padStart(6)}  ${pc(m.falseNegativeRate).padStart(6)}`);
  return lines.join("\n");
}
