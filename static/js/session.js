// Optionally keeps the open document and its undo history in this browser.
const SESSION_KEY = "gesturewrite.session.v1";
const MAX_CHARS = 1e6;
const MAX_HISTORY = 40;
const strings = (a) => Array.isArray(a) && a.every((x) => typeof x === "string");

function packSession(model, title) {
  const data = { title, paras: model.paras, original: model.original, undo: model.undoStack.slice(-MAX_HISTORY), redo: model.redoStack.slice(-MAX_HISTORY) };
  let json = JSON.stringify(data);
  // Drop the oldest history first if the document is large.
  while (json.length > MAX_CHARS && (data.undo.length || data.redo.length)) {
    data.undo.length ? data.undo.shift() : data.redo.shift();
    json = JSON.stringify(data);
  }
  return json.length > MAX_CHARS ? null : json;
}
function unpackSession(json) {
  try {
    const d = JSON.parse(json);
    if (!d || !strings(d.paras) || !d.paras.length || !strings(d.original)) return null;
    const history = (h) => Array.isArray(h) && h.every(strings) ? h : [];
    return { title: typeof d.title === "string" ? d.title : "document", paras: d.paras, original: d.original, undo: history(d.undo), redo: history(d.redo) };
  } catch (e) {
    return null;
  }
}
// Returns false when the browser could not store it.
function saveSession(storage, model, title) {
  try {
    const json = packSession(model, title);
    if (json === null) return false;
    storage.setItem(SESSION_KEY, json);
    return true;
  } catch (e) {
    return false;
  }
}
function loadSession(storage) {
  try {
    return unpackSession(storage.getItem(SESSION_KEY));
  } catch (e) {
    return null;
  }
}
function clearSession(storage) {
  try {
    storage.removeItem(SESSION_KEY);
  } catch (e) {
  }
}
function restoreInto(controller, session) {
  controller.loadParagraphs(session.original, session.title);
  const m = controller.model;
  m.paras = session.paras.slice();
  m.undoStack = session.undo.map((p) => p.slice());
  m.redoStack = session.redo.map((p) => p.slice());
  controller.render();
}
export { SESSION_KEY, clearSession, loadSession, packSession, restoreInto, saveSession, unpackSession };
