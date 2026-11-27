// Shared synthetic-hand helpers for the gesture tests.
export const AR = 4 / 3;
export const THUMB = { side: [-0.1, -0.05], tucked: [-0.01, -0.115], up: [-0.05, -0.23] };
const FINGERS = [[5, 6, 7, 8, -0.03, -0.115], [9, 10, 11, 12, 0, -0.12], [13, 14, 15, 16, 0.03, -0.115], [17, 18, 19, 20, 0.055, -0.1]];

// Upright hand, wrist at (x, y). `bend` curls the outer part of extended fingers (degrees).
export function synth({ ext = [1, 0, 0, 0], thumb = THUMB.side, x = 0.5, y = 0.7, scale = 1, rot = 0, bend = 0, pinch = false } = {}) {
  const rel = Array.from({ length: 21 }, () => [0, 0]);
  FINGERS.forEach(([m, p, d, t, bx, by], f) => {
    rel[m] = [bx, by];
    rel[p] = [bx, by - 0.05];
    if (ext[f]) {
      const a = bend * Math.PI / 180;
      rel[d] = [bx + 0.03 * Math.sin(a), by - 0.05 - 0.03 * Math.cos(a)];
      rel[t] = [bx + 0.06 * Math.sin(a), by - 0.05 - 0.06 * Math.cos(a)];
    } else {
      rel[d] = [bx, by - 0.025];
      rel[t] = [bx, by];
    }
  });
  [[1, 0.25], [2, 0.5], [3, 0.75], [4, 1]].forEach(([i, k]) => (rel[i] = [thumb[0] * k, thumb[1] * k]));
  const c = Math.cos(rot * Math.PI / 180), s = Math.sin(rot * Math.PI / 180);
  // Rotation is done in square pixels, so convert x with the aspect ratio.
  const lm = rel.map(([dx, dy]) => {
    const X = dx * AR, Y = dy;
    return { x: x + scale * (X * c - Y * s) / AR, y: y + scale * (X * s + Y * c), z: 0 };
  });
  if (pinch) lm[4] = { x: lm[8].x + 0.008, y: lm[8].y, z: 0 };
  return lm;
}

export function rig(engine, { dt = 33 } = {}) {
  let t = 1000, last;
  const events = [];
  return {
    engine, events,
    feed(n, frame) {
      const out = [];
      for (let i = 0; i < n; i++) {
        t += dt;
        last = engine.update(typeof frame === "function" ? frame(i) : frame, t, AR);
        for (const e of last.events) { out.push({ ...e, t }); events.push({ ...e, t }); }
      }
      return out;
    },
    count: (type) => events.filter((e) => e.type === type).length,
    stall: (ms) => (t += ms),
    now: () => t,
    last: () => last
  };
}
