// State machine for gestures that act after being held.
//
//   idle --(pose confirmed)--> unarmed | holding --(duration reached)--> fired
//   any state --(pose changes)--> idle
//   tracking lost --> idle, every pose disarmed
//   fired stays latched until the pose is really released, so one hold gives one action.

// Poses with every finger curled. A moving thumb alone does not release them.
const CURLED = new Set(["FIST", "THUMBS_UP"]);

class HoldMachine {
  constructor() {
    this.latch = null;
    this.reset();
  }
  // Tracking interrupted: cancel holds. The latch is kept unless `forget` is called.
  reset() {
    this.state = "idle";
    this.pose = "NONE";
    this.since = 0;
    this.uncurled = 0;
    this.opened = false;
    this.seen = new Set();
  }
  forget() {
    this.latch = null;
  }
  // `anyExtended`: at least one finger is open in this frame.
  observe(pose, anyExtended, t, need) {
    this.uncurled = anyExtended ? this.uncurled + 1 : 0;
    if (this.uncurled >= need) this.opened = true;
    if (pose !== "NONE") this.seen.add(pose);
    if (pose !== this.pose) {
      this.pose = pose;
      this.since = t;
      this.state = "idle";
    }
    const released = !CURLED.has(this.latch) || this.uncurled >= need;
    if (pose !== "NONE" && pose !== this.latch && released) this.latch = null;
  }
  // A destructive action needs proof that the user was doing something else first.
  armed(pose) {
    if (CURLED.has(pose)) return this.opened;
    return [...this.seen].some((p) => p !== pose);
  }
  // Returns { fire, progress } for the current pose.
  step(t, { duration, destructive, allowed }) {
    const pose = this.pose;
    if (this.latch === pose) {
      this.state = "fired";
      return { fire: false, progress: null };
    }
    if (destructive && !this.armed(pose)) {
      this.state = "unarmed";
      return { fire: false, progress: null };
    }
    this.state = "holding";
    const value = Math.min(1, (t - this.since) / duration);
    if (value < 1 || !allowed) return { fire: false, progress: value };
    this.latch = pose;
    this.state = "fired";
    return { fire: true, progress: 1 };
  }
}
export { CURLED, HoldMachine };
