// Text for the on-screen gesture guide, status and diagnostics. No DOM access.
import { MAPPABLE } from "./settings.js";

const SHORT = { "cycle-mode": "word / sentence / paragraph", back: "back", undo: "undo", redo: "redo" };
// Rows for the gesture legend, following the user's mapping.
function legendRows(settings) {
  const rows = [["Point", "move"]];
  if (settings.pinch) rows.push(["Pinch", "open options"]);
  rows.push(["Point left / right", "choose"]);
  if (settings.pinch) rows.push(["Hold pinch", "apply"]);
  for (const [pose, label] of Object.entries(MAPPABLE)) {
    const action = settings.actions[pose];
    if (action === "none") continue;
    const hold = action === "undo" || action === "redo";
    const what = action === "undo" && pose === "FIST" && settings.fistClosesOnly ? "undo (closes options first)" : SHORT[action];
    rows.push([hold ? "Hold " + label.toLowerCase() : label, what]);
  }
  return rows;
}
// A short explanation shown beside the gesture name.
function statusNote(frame, actions) {
  if (!frame.hand || frame.gesture === "NONE" || frame.gesture === "OTHER") return "";
  if (frame.state === "unarmed" && ["undo", "redo"].includes(actions?.[frame.gesture])) return "open your hand first";
  return Math.round(Math.max(0, Math.min(1, frame.confidence)) * 100) + "% match";
}
function diagnostics(frame, extra = {}) {
  const f = frame.features;
  const n = (v) => Number.isFinite(v) ? v.toFixed(2) : "-";
  return [
    `gesture    ${frame.gesture}  state ${frame.state ?? "-"}`,
    `confidence ${n(frame.confidence)}`,
    `fingers    ${f ? f.ext.map(Number).join("") : "-"}  angles ${f ? f.angles.map((a) => Math.round(a)).join(" ") : "-"}`,
    `pinch      ${n(f?.pinchRatio)}  depth ${n(f?.pinchDepth)}`,
    `thumb gap  ${n(f?.thumbGap)}  rise ${n(f?.thumbRise)}`,
    `hand size  ${n(f?.palm)}`,
    `inference  ${n(extra.ms)} ms  ${extra.path ?? ""}`,
    `brightness ${n(extra.luma)}`
  ].join("\n");
}
export { diagnostics, legendRows, statusNote };
