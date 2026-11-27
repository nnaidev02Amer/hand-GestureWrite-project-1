// Phase 7: saved sessions, gesture guide and settings. (No browser needed.)
import test from "node:test";
import assert from "node:assert/strict";
import { DocModel } from "../../static/js/core.js";
import { loadSession, packSession, saveSession, clearSession } from "../../static/js/session.js";
import { diagnostics, legendRows, statusNote } from "../../static/js/guide.js";
import { sanitize } from "../../static/js/settings.js";

const storage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const edited = () => { const m = new DocModel(["One.", "Two."]); m.replaceParagraph(0, "Uno."); m.replaceParagraph(1, "Dos."); m.undo(); return m; };

test("session: document, undo and redo survive a round trip", () => {
  const s = storage();
  assert.ok(saveSession(s, edited(), "mine"));
  const r = loadSession(s);
  assert.deepEqual(r.paras, ["Uno.", "Two."]);
  assert.deepEqual(r.original, ["One.", "Two."]);
  assert.equal(r.undo.length, 1);
  assert.equal(r.redo.length, 1);
  assert.equal(r.title, "mine");
  clearSession(s);
  assert.equal(loadSession(s), null);
});
test("session: damaged data is ignored", () => {
  for (const bad of ["{", "null", '{"paras":[1],"original":[]}', '{"paras":[],"original":[]}']) {
    assert.equal(loadSession({ getItem: () => bad }), null);
  }
});
test("session: old history is trimmed, oversized documents are refused", () => {
  const m = new DocModel(["x".repeat(100000)]);
  for (let i = 0; i < 30; i++) m.replaceParagraph(0, "y".repeat(100000) + i);
  const packed = JSON.parse(packSession(m, "big"));
  assert.ok(packed.undo.length < 30 && JSON.stringify(packed).length <= 1e6);
  assert.equal(saveSession(storage(), new DocModel(["z".repeat(700000)]), "huge"), false);
});
test("session: storage errors are reported, not thrown", () => {
  assert.equal(saveSession({ setItem: () => { throw new Error("quota"); } }, edited(), "a"), false);
  assert.equal(loadSession({ getItem: () => { throw new Error("blocked"); } }), null);
});
test("guide: default legend matches the default gestures", () => {
  const rows = legendRows(sanitize(null)).map((r) => r.join(": "));
  assert.ok(rows.includes("Hold fist: undo"));
  assert.ok(rows.includes("Two fingers: word / sentence / paragraph"));
  assert.ok(!rows.some((r) => /thumbs up/i.test(r)));
});
test("guide: legend follows remapping and disabled pinch", () => {
  const s = sanitize({ pinch: false, actions: { FIST: "none", THUMBS_UP: "redo" } });
  const rows = legendRows(s).map((r) => r.join(": "));
  assert.ok(rows.includes("Hold thumbs up: redo"));
  assert.ok(!rows.some((r) => /fist|pinch/i.test(r)));
});
test("guide: status note shows confidence, or asks to open the hand", () => {
  const f = { hand: true, gesture: "FIST", state: "unarmed", confidence: 0.9 };
  assert.equal(statusNote(f, { FIST: "undo" }), "open your hand first");
  assert.equal(statusNote({ ...f, state: "holding" }, { FIST: "undo" }), "90% match");
  assert.equal(statusNote({ hand: false, gesture: "NONE" }, {}), "");
  assert.match(diagnostics({ gesture: "NONE" }), /gesture\s+NONE/);
});
