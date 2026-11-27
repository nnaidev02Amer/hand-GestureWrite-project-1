// Camera recovery and tracking-condition hints. No DOM access, so it can be unit tested.

// Reopens the camera after it is lost, waiting a little longer after each failure.
class CameraSupervisor {
  // The timer defaults are wrapped: browsers reject setTimeout called as a method.
  constructor({ open, onState = () => {}, delays = [500, 1500, 3000, 5000, 10000], timer = (fn, ms) => setTimeout(fn, ms), cancel = (h) => clearTimeout(h) }) {
    Object.assign(this, { open, onState, delays, timer, cancel });
    this.state = "ok";
    this.attempt = 0;
    this.handle = null;
    this.busy = false;
  }
  lost() {
    if (this.state !== "ok") return;
    this._set("recovering");
    this.attempt = 0;
    this._schedule();
  }
  // A device was plugged in, or the user pressed Retry: try immediately.
  retryNow() {
    if (this.state === "ok") return;
    this.attempt = 0;
    this._set("recovering");
    this._clear();
    return this._try();
  }
  recovered() {
    this._clear();
    this.attempt = 0;
    this._set("ok");
  }
  _set(s) {
    if (s !== this.state) this.onState(this.state = s);
  }
  _clear() {
    if (this.handle !== null) this.cancel(this.handle);
    this.handle = null;
  }
  _schedule() {
    this._clear();
    if (this.attempt >= this.delays.length) return this._set("failed");
    this.handle = this.timer(() => this._try(), this.delays[this.attempt]);
  }
  async _try() {
    this.handle = null;
    if (this.busy || this.state !== "recovering") return;
    this.busy = true;
    let ok = false;
    try {
      ok = await this.open();
    } catch (e) {
    }
    this.busy = false;
    if (ok) return this.recovered();
    this.attempt++;
    this._schedule();
  }
}

const QUALITY = { minPalm: 0.07, maxPalm: 0.38, minLuma: 45, holdMs: 1200 };
// Returns a short hint once a poor condition has lasted `holdMs`, otherwise "".
class ConditionMonitor {
  constructor(cfg = QUALITY) {
    this.cfg = cfg;
    this.since = {};
  }
  update({ palm = null, luma = null }, t) {
    const c = this.cfg;
    const bad = {
      "too dark": luma !== null && luma < c.minLuma,
      "move closer": palm !== null && palm < c.minPalm,
      "move back": palm !== null && palm > c.maxPalm
    };
    const hints = [];
    for (const [name, on] of Object.entries(bad)) {
      if (!on) delete this.since[name];
      else {
        this.since[name] ??= t;
        if (t - this.since[name] >= c.holdMs) hints.push(name);
      }
    }
    return hints.join(", ");
  }
}
// Average brightness 0-255 of RGBA pixel data.
function meanLuma(rgba) {
  let sum = 0;
  for (let i = 0; i < rgba.length; i += 4) sum += 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
  return rgba.length ? sum / (rgba.length / 4) : 0;
}
export { CameraSupervisor, ConditionMonitor, QUALITY, meanLuma };
