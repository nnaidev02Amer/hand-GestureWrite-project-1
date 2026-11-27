// Guided recording of labelled hand landmarks for benchmarking. Only landmark numbers are
// kept (no images or video), and the file is saved by the user. No DOM access.
const PROMPTS = [
  ["POINT", "Point with your index finger. Move it slowly."],
  ["PEACE", "Hold up two fingers."],
  ["PALM", "Hold an open palm."],
  ["FIST", "Make a fist, thumb across your fingers."],
  ["THUMBS_UP", "Hold a thumbs-up."],
  ["PINCH", "Hold a pinch (thumb and index tips touching)."],
  ["OTHER", "No gesture: move your hand naturally, touch your face, hold a cup."],
  ["NONE", "Take your hand out of view."]
];
class Recorder {
  constructor({ rounds = 3, prepareMs = 3000, recordMs = 4000, prompts = PROMPTS } = {}) {
    Object.assign(this, { prepareMs, recordMs });
    this.queue = Array.from({ length: rounds }, () => prompts).flat();
    this.index = 0;
    this.start = null;
    this.frames = [];
    this.aspect = 4 / 3;
  }
  get done() {
    return this.index >= this.queue.length;
  }
  // Add one camera frame; returns what to show the user.
  update(lm, t, aspect) {
    if (this.done) return { phase: "done" };
    this.start ??= t;
    if (t - this.start >= this.prepareMs + this.recordMs) {
      this.index++;
      this.start = t;
      if (this.done) return { phase: "done" };
    }
    this.aspect = aspect || this.aspect;
    const elapsed = t - this.start, [label, text] = this.queue[this.index];
    const phase = elapsed < this.prepareMs ? "prepare" : "record";
    const r = (v) => Math.round(v * 1e5) / 1e5;
    this.frames.push({
      t: Math.round(t * 10) / 10,
      seg: this.index,
      label: phase === "record" ? label : null,
      lm: lm ? lm.map((p) => [r(p.x), r(p.y), r(p.z)]) : null
    });
    return {
      phase, label, text, index: this.index, total: this.queue.length,
      progress: phase === "prepare" ? elapsed / this.prepareMs : (elapsed - this.prepareMs) / this.recordMs
    };
  }
  data(note = "") {
    return { format: "gesturewrite-recording-1", created: new Date().toISOString(), note, aspect: this.aspect, frames: this.frames };
  }
}
export { PROMPTS, Recorder };
