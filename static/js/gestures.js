// dev/creator=tubakhxn
import { HoldMachine } from "./hold.js";
const CONFIG = {
  // Thumb-to-index gap in palm lengths. A flat open hand must come closer than pinchOnOpen,
  // because relaxed open hands measured 0.27 to 0.53 on real-model landmarks.
  pinchOn: 0.25,
  pinchOnOpen: 0.2,
  pinchOff: 0.4,
  openIndexDeg: 140,
  // The same gap including depth, to reject tips that only overlap on screen.
  pinchDepthMax: 0.6,
  // Finger counts as extended above `on`; once extended it stays so above `keep`.
  extPip: { on: 1.08, keep: 1.02 },
  extMcp: { on: 1.35, keep: 1.27 },
  palmMinDeg: 130,
  thumbUpRise: 0.3,
  thumbUpDeg: 140,
  // A held gesture acts only if its smoothed confidence reaches this.
  actionConfidence: 0.4,
  // Shortest time between a pinch or gesture action and the next held-gesture action.
  actionGapMs: 300,
  // A pinch made with every finger curled may be a closing fist, so it must last this long.
  openCurledMs: 180,
  actions: { PEACE: "cycle-mode", PALM: "back", FIST: "undo", THUMBS_UP: "none" },
  pinch: true,
  fistClosesOnly: false,
  fistReach: 1.05,
  voteWindow: 5,
  voteNeed: 3,
  dwell: { PEACE: 350, PALM: 250 },
  cooldown: { "cycle-mode": 1e3, open: 900, back: 700, undo: 1600, redo: 1600, confirm: 900 },
  holdConfirmMs: 650,
  holdUndoMs: 800,
  stepInterval: 100,
  settleMs: 180,
  lostResetMs: 500,
  stallMs: 250,
  stepCarry: 0.5,
  thumbTuckMax: 0.5,
  straightDeg: 150,
  minPalm: 0.02,
  // A wrist moving further than this many palm lengths in one frame is a different hand
  // or a detection glitch, not a movement.
  jumpPalms: 1.5,
  // The pointer only moves while the index finger is straighter than this.
  pointMoveDeg: 140,
  // Pointer speed (higher moves further for the same hand travel) and the smallest allowed step.
  sensitivity: 1,
  minStep: 0
};
const LM = { WRIST: 0, THUMB_TIP: 4, INDEX_TIP: 8, MIDDLE_MCP: 9 };
const FINGERS = [[8, 6, 5], [12, 10, 9], [16, 14, 13], [20, 18, 17]];
function dist(a, b, ar = 1) {
  return Math.hypot((a.x - b.x) * ar, a.y - b.y);
}
// Distance using depth too. MediaPipe z has roughly the same scale as x.
function dist3(a, b, ar = 1) {
  return Math.hypot((a.x - b.x) * ar, a.y - b.y, ((a.z || 0) - (b.z || 0)) * ar);
}
// Angle in degrees at joint j between points a and b.
function jointAngle(a, j, b, ar = 1) {
  const ab = dist3(a, b, ar), aj = dist3(a, j, ar), bj = dist3(b, j, ar);
  if (aj < 1e-6 || bj < 1e-6) return 0;
  const cos = (aj * aj + bj * bj - ab * ab) / (2 * aj * bj);
  return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
}
function isValidHand(lm, ar = 4 / 3, minPalm = CONFIG.minPalm) {
  if (!Array.isArray(lm) || lm.length !== 21) return false;
  for (let i = 0; i < 21; i++) {
    const p = lm[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.z !== void 0 && !Number.isFinite(p.z)) return false;
    if (p.x < -1 || p.x > 2 || p.y < -1 || p.y > 2) return false;
  }
  return dist(lm[0], lm[9], ar) >= minPalm;
}
// 0 below `lo`, 1 above `hi`, linear between.
const ramp = (v, lo, hi) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
// `prev` is the previous frame's finger flags, used for hysteresis.
function analyzeHand(lm, ar = 4 / 3, prev = null, cfg = CONFIG) {
  const w = lm[0];
  // The longer of two palm spans resists foreshortening when the hand tilts.
  const palm = Math.max(dist(w, lm[9], ar), dist(lm[5], lm[17], ar), 1e-6);
  const palm3 = Math.max(dist3(w, lm[9], ar), dist3(lm[5], lm[17], ar), 1e-6);
  const reach = [];
  const ext = FINGERS.map(([tip, pip, mcp], i) => {
    const dt = dist(lm[tip], w, ar);
    const tp = dt / Math.max(dist(lm[pip], w, ar), 1e-6), tm = dt / Math.max(dist(lm[mcp], w, ar), 1e-6);
    reach.push(tp);
    const k = prev && prev[i] ? "keep" : "on";
    return tp > cfg.extPip[k] && tm > cfg.extMcp[k];
  });
  const angles = FINGERS.map(([tip, pip, mcp]) => jointAngle(lm[mcp], lm[pip], lm[tip], ar));
  const indexReach = dist(lm[8], w, ar) / Math.max(dist(lm[5], w, ar), 1e-6);
  // Gap from the thumb tip to the nearest index or middle knuckle, in palm lengths.
  const thumbGap = Math.min(...[5, 6, 9, 10].map((i) => dist3(lm[4], lm[i], ar))) / palm3;
  const thumbAngle = jointAngle(lm[2], lm[3], lm[4], ar);
  const thumbRise = (lm[2].y - lm[4].y) / palm;
  return {
    ext, palm, reach, angles, indexReach, thumbGap, thumbAngle, thumbRise,
    maxAngle: Math.max(...angles),
    pinchRatio: dist(lm[4], lm[8], ar) / palm,
    pinchDepth: dist3(lm[4], lm[8], ar) / palm3
  };
}
// How far the measurements sit from the nearest decision boundary: 0 borderline, 1 clear.
function poseConfidence(h, pose, cfg = CONFIG) {
  if (pose === "PINCH") return ramp(h.pinchRatio, cfg.pinchOff, cfg.pinchOn / 2);
  if (pose === "OTHER" || pose === "NONE") return 0;
  let c = Math.min(...h.ext.map((e, i) => e ? ramp(h.reach[i], 1, 1.2) : ramp(h.reach[i], 1.1, 0.85)));
  if (pose === "FIST") c = Math.min(c, ramp(h.thumbGap, cfg.thumbTuckMax + 0.1, cfg.thumbTuckMax - 0.2));
  if (pose === "THUMBS_UP") c = Math.min(c, ramp(h.thumbGap, cfg.thumbTuckMax - 0.05, cfg.thumbTuckMax + 0.15));
  return c;
}
function classifyFingers([i, m, r, p]) {
  if (i && !m && !r && !p) return "POINT";
  if (i && m && !r && !p) return "PEACE";
  if (i && m && r && p) return "PALM";
  if (!i && !m && !r && !p) return "FIST";
  return "OTHER";
}
// FIST triggers Undo, so it needs positive evidence: thumb tucked and no finger straight.
function classifyHand(h, cfg = CONFIG) {
  const pose = classifyFingers(h.ext);
  // A palm with noticeably bent fingers is a half-closed hand, not an open one.
  if (pose === "PALM" && Math.min(...h.angles) < cfg.palmMinDeg) return "OTHER";
  if (pose !== "FIST") return pose;
  if (h.maxAngle > cfg.straightDeg) return "OTHER";
  if (h.thumbGap <= cfg.thumbTuckMax) return "FIST";
  return h.thumbRise >= cfg.thumbUpRise && h.thumbAngle >= cfg.thumbUpDeg ? "THUMBS_UP" : "OTHER";
}
class OneEuro {
  constructor(minCutoff = 1, beta = 10, dCutoff = 1) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.reset();
  }
  reset() {
    this.x = null;
    this.dx = 0;
    this.t = null;
  }
  static alpha(cutoff, dt) {
    return 1 / (1 + 1 / (2 * Math.PI * cutoff) / dt);
  }
  filter(v, t) {
    if (this.x === null) {
      this.x = v;
      this.t = t;
      return v;
    }
    const dt = Math.max(1e-3, t - this.t);
    this.t = t;
    const ad = OneEuro.alpha(this.dCutoff, dt);
    this.dx = ad * ((v - this.x) / dt) + (1 - ad) * this.dx;
    const a = OneEuro.alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt);
    this.x = a * v + (1 - a) * this.x;
    return this.x;
  }
}
class GestureEngine {
  constructor(cfg = CONFIG) {
    this.cfg = cfg;
    this.fx = new OneEuro();
    this.fy = new OneEuro();
    this.ctx = { editing: false, stepX: 0.04, stepY: 0.075 };
    this.holds = new HoldMachine();
    this.lostSince = null;
    this._reset();
  }
  _reset() {
    this.cool = {};
    this.lastAction = -1e9;
    this.holds.forget();
    this.lastT = null;
    this.lastFrame = null;
    this._interrupt();
  }
  // Tracking was interrupted: drop every pending hold and all movement history.
  // Cooldowns and the already-fired latch survive, so a flicker cannot repeat an action.
  _interrupt() {
    this.history = [];
    this.pose = "NONE";
    this.gesture = "NONE";
    this.gestureSince = 0;
    this.holds.reset();
    this.openPending = false;
    this.pinchDown = false;
    this.pinchFlip = 0;
    this.pinchSince = 0;
    this.needRelease = false;
    this.holdFired = false;
    // Pinch and fist must be seen released before they count again.
    this.pinchArmed = false;
    this.openFrames = 0;
    this.ext = null;
    this.conf = 0;
    this.wrist = null;
    this.lastPos = null;
    this.acc = { x: 0, y: 0 };
    this.lastStep = -1e9;
    this.fx.reset();
    this.fy.reset();
  }
  // New thresholds take effect immediately; pending holds are dropped.
  configure(cfg) {
    this.cfg = cfg;
    this._interrupt();
  }
  setContext(c) {
    const was = this.ctx.editing;
    Object.assign(this.ctx, c);
    if (this.ctx.editing !== was) {
      if (this.pinchDown) this.needRelease = true;
      this.acc = { x: 0, y: 0 };
    }
  }
  _ready(name, t) {
    return t - (this.cool[name] ?? -1e9) >= this.cfg.cooldown[name];
  }
  _mark(name, t) {
    this.cool[name] = t;
  }
  _noHand(lostFor, events) {
    return this.lastFrame = { hand: false, gesture: "NONE", pinch: false, pointer: null, progress: null, events, lostFor };
  }
  update(lm, t, ar = 4 / 3) {
    const cfg = this.cfg, events = [];
    // A repeated, backward or invalid timestamp carries no new observation.
    if (!Number.isFinite(t) || this.lastT !== null && t <= this.lastT) {
      return this.lastFrame ? { ...this.lastFrame, events } : this._noHand(0, events);
    }
    const gap = this.lastT === null ? 0 : t - this.lastT;
    this.lastT = t;
    if (gap > cfg.stallMs) {
      this._interrupt();
      if (gap > cfg.lostResetMs) this.holds.forget();
    }
    if (!lm || !isValidHand(lm, ar, cfg.minPalm)) {
      if (this.lostSince === null) this.lostSince = t;
      const lostFor = t - this.lostSince;
      this._interrupt();
      if (lostFor > cfg.lostResetMs) this.holds.forget();
      return this._noHand(lostFor, events);
    }
    this.lostSince = null;
    if (this.wrist && dist(lm[0], this.wrist, ar) > cfg.jumpPalms * Math.max(dist(lm[0], lm[9], ar), this.wrist.palm)) this._interrupt();
    this.wrist = { x: lm[0].x, y: lm[0].y, palm: dist(lm[0], lm[9], ar) };
    const h = analyzeHand(lm, ar, this.ext, cfg);
    this.ext = h.ext;
    // In a closed fist the thumb also touches the index tip; that must not count as a pinch.
    const fisted = !h.ext.some(Boolean) && h.indexReach < cfg.fistReach;
    if (cfg.pinch && !this.pinchArmed) {
      this.openFrames = !fisted && h.pinchRatio >= cfg.pinchOff ? this.openFrames + 1 : 0;
      if (this.openFrames >= 2) this.pinchArmed = true;
    }
    const flat = h.ext.every(Boolean) && h.angles[0] >= cfg.openIndexDeg;
    const close = h.pinchRatio < (flat ? cfg.pinchOnOpen : cfg.pinchOn) && h.pinchDepth < cfg.pinchDepthMax;
    const wantPinch = this.pinchArmed && !fisted && (this.pinchDown ? h.pinchRatio < cfg.pinchOff : close);
    if (wantPinch !== this.pinchDown) {
      if (++this.pinchFlip >= 2) {
        this.pinchDown = wantPinch;
        this.pinchFlip = 0;
        if (wantPinch) {
          this.pinchSince = t;
          this.holdFired = false;
          this.openPending = !this.ctx.editing;
        } else {
          this.needRelease = false;
          this.openPending = false;
          // The next gesture must be seen afresh, not inherited from before the pinch.
          this.history = [];
          this.pose = "NONE";
        }
      }
    } else this.pinchFlip = 0;
    this.history.push(classifyHand(h, cfg));
    if (this.history.length > cfg.voteWindow) this.history.shift();
    const counts = {};
    for (const p of this.history) counts[p] = (counts[p] || 0) + 1;
    for (const [p, n] of Object.entries(counts)) if (n >= cfg.voteNeed) this.pose = p;
    const g = this.pinchDown ? "PINCH" : this.pose;
    if (g !== this.gesture) {
      this.gesture = g;
      this.gestureSince = t;
    }
    this.holds.observe(g, h.ext.some(Boolean), t, cfg.voteNeed);
    const held = t - this.gestureSince;
    // Smoothed confidence of the confirmed gesture.
    this.conf += 0.35 * (poseConfidence(h, g, cfg) - this.conf);
    const px = this.fx.filter(lm[8].x, t / 1e3), py = this.fy.filter(lm[8].y, t / 1e3);
    // A finger that is curling or closing into a pinch is changing gesture, not pointing.
    const steady = this.history.at(-1) === "POINT" && h.angles[0] >= cfg.pointMoveDeg && h.pinchRatio >= cfg.pinchOff;
    if (g === "POINT" && held > cfg.settleMs && this.lastPos && steady) {
      const dx = px - this.lastPos.x, dy = py - this.lastPos.y;
      // Every delta counts, so slow movement adds up while jitter cancels itself out.
      this.acc.x += dx;
      this.acc.y += dy;
      const stepX = Math.max(this.ctx.stepX / cfg.sensitivity, cfg.minStep);
      const stepY = Math.max(this.ctx.stepY / cfg.sensitivity, cfg.minStep);
      const nx = Math.abs(this.acc.x) / stepX, ny = Math.abs(this.acc.y) / stepY;
      if ((nx >= 1 || ny >= 1) && t - this.lastStep >= cfg.stepInterval) {
        if (nx >= ny) {
          const s = Math.sign(this.acc.x);
          events.push({ type: "move", dx: s, dy: 0 });
          // Keep only a small remainder, so no backlog replays after the hand stops.
          const rest = cfg.stepCarry * stepX;
          this.acc.x = Math.max(-rest, Math.min(rest, this.acc.x - s * stepX));
          this.acc.y = 0;
        } else {
          const s = Math.sign(this.acc.y);
          events.push({ type: "move", dx: 0, dy: s });
          const rest = cfg.stepCarry * stepY;
          this.acc.y = Math.max(-rest, Math.min(rest, this.acc.y - s * stepY));
          this.acc.x = 0;
        }
        this.lastStep = t;
      }
    } else if (g !== "POINT") this.acc = { x: 0, y: 0 };
    // Re-anchor after unsteady frames so that their travel is never counted.
    this.lastPos = steady || g !== "POINT" ? { x: px, y: py } : null;
    const act = (type) => {
      this.cool[type] = t;
      this.lastAction = t;
      events.push({ type });
    };
    if (this.openPending) {
      if (this.ctx.editing) this.openPending = false;
      else if ((h.ext.some(Boolean) || t - this.pinchSince >= cfg.openCurledMs) && this._ready("open", t)) {
        this.openPending = false;
        act("open");
      }
    }
    let progress = null;
    if (this.pinchDown && this.ctx.editing && !this.needRelease && !this.holdFired) {
      const v = Math.min(1, (t - this.pinchSince) / cfg.holdConfirmMs);
      progress = { kind: "confirm", value: v };
      if (v >= 1 && this._ready("confirm", t)) {
        this.holdFired = true;
        act("confirm");
      }
    }
    // Pinch has priority: while it is down the pose is PINCH, which has no mapped action.
    const action = cfg.actions[g];
    if (action && action !== "none") {
      const destructive = action === "undo" || action === "redo";
      const type = action === "undo" && g === "FIST" && cfg.fistClosesOnly && this.ctx.editing ? "back" : action;
      const step = this.holds.step(t, {
        duration: destructive ? cfg.holdUndoMs : cfg.dwell[g] ?? cfg.dwell.PEACE,
        destructive,
        allowed: this.conf >= cfg.actionConfidence && this._ready(type, t) && t - this.lastAction >= cfg.actionGapMs
      });
      if (destructive && step.progress !== null) progress = { kind: type === "back" ? "close" : action, value: step.progress };
      if (step.fire) act(type);
    }
    return this.lastFrame = { hand: true, gesture: g, pinch: this.pinchDown, pointer: { x: px, y: py }, progress, events, pinchRatio: h.pinchRatio, ext: h.ext, confidence: this.conf, state: this.pinchDown ? "pinch" : this.holds.state, features: h };
  }
}
export {
  CONFIG,
  GestureEngine,
  LM,
  OneEuro,
  analyzeHand,
  classifyFingers,
  classifyHand,
  dist,
  isValidHand,
  poseConfidence
};
