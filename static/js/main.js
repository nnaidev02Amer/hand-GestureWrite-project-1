// dev/creator=tubakhxn
import { CONFIG, GestureEngine } from "./gestures.js";
import { EditorController, makeApi } from "./editor.js";
import { parseParagraphs } from "./core.js";
import { CameraSupervisor, ConditionMonitor, QUALITY, meanLuma } from "./tracking.js";
import { buildConfig, conditionLimits, sanitize } from "./settings.js";
import { createPanel } from "./panel.js";
import { createTracker } from "./landmarker.js";
import { clearSession, loadSession, restoreInto, saveSession } from "./session.js";
import { diagnostics, legendRows, statusNote } from "./guide.js";
const $ = (id) => document.getElementById(id);
// ?inference=main runs the hand model on the page instead of in a worker.
const USE_WORKER = new URLSearchParams(location.search).get("inference") !== "main";
const ctrl = new EditorController({
  refs: {
    docEl: $("doc"),
    overlayEl: $("overlay"),
    titleEl: $("title"),
    subtitleEl: $("subtitle"),
    statusEl: $("status"),
    modeEls: Object.fromEntries([...document.querySelectorAll("#modeSeg button")].map((b) => [b.dataset.mode, b]))
  },
  api: makeApi(""),
  onChange: () => {
    $("btnUndo").disabled = !ctrl.model.canUndo;
    $("btnRedo").disabled = !ctrl.model.canRedo;
    remember();
  }
});
// Saving is opt-in (Settings). `ready` stops the first load from overwriting a stored session.
let ready = false, preferences = null;
function remember() {
  if (!ready || !preferences?.remember) return;
  if (!saveSession(safeStorage(), ctrl.model, docTitle)) ctrl.say("This document is too large to remember in the browser", "error");
}
let docs = [], docTitle = "document", pickedFileName = "";
async function loadDocs() {
  try {
    docs = await (await fetch("/api/documents")).json();
    $("docSelect").replaceChildren(...docs.map((d, i) => Object.assign(document.createElement("option"), { value: i, textContent: d.title })));
    const saved = preferences.remember ? loadSession(safeStorage()) : null;
    if (saved) {
      docTitle = saved.title;
      restoreInto(ctrl, saved);
      $("docSelect").selectedIndex = -1;
      ctrl.say("Restored your last document", "ok");
    } else useDoc(0);
    ready = true;
  } catch (e) {
    ctrl.say("Could not reach the local server - start it with run.bat", "error");
  }
}
function useDoc(i) {
  docTitle = docs[i].title;
  ctrl.loadParagraphs(docs[i].paragraphs, docTitle);
  $("docSelect").value = i;
}
$("docSelect").addEventListener("change", (e) => {
  useDoc(+e.target.value);
  e.target.blur();
});
$("btnUndo").onclick = () => ctrl.undo();
$("btnRedo").onclick = () => ctrl.redo();
$("btnReset").onclick = () => ctrl.reset();
$("btnSave").onclick = () => {
  const blob = new Blob([ctrl.getText() + "\n"], { type: "text/plain;charset=utf-8" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: docTitle.replace(/[^\w-]+/g, "_") + "_edited.txt" });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2e3);
  ctrl.say("Saved " + a.download, "ok");
};
$("btnPaste").onclick = () => {
  $("pasteText").value = "";
  pickedFileName = "";
  $("pasteDlg").showModal();
  $("pasteText").focus();
};
$("pasteForm").addEventListener("submit", (e) => {
  if (e.submitter && e.submitter.value === "ok") {
    const paras = parseParagraphs($("pasteText").value);
    if (paras.length) {
      docTitle = pickedFileName || "pasted text";
      ctrl.loadParagraphs(paras, "your text");
      $("docSelect").selectedIndex = -1;
    } else ctrl.say("Nothing to load - the text was empty", "error");
  }
});
$("fileInput").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  $("pasteText").value = await f.text();
  pickedFileName = f.name.replace(/\.\w+$/, "");
  e.target.value = "";
});
document.querySelectorAll("#modeSeg button").forEach((b) => b.addEventListener("click", () => ctrl.setMode(b.dataset.mode)));
window.addEventListener("keydown", (e) => {
  if ($("pasteDlg").open || panel.isOpen) return;
  if (ctrl.handleKey(e)) e.preventDefault();
});
const video = $("video"), fx = $("fx"), g2 = fx.getContext("2d");
const engine = new GestureEngine();
let tracker = null, lastVideoTime = -1, lastFrameAt = 0, errStreak = 0, running = false, busy = false;
const trail = [];
let frames = 0, fpsT = 0, fpsStarted = false;
function camMsg(text, retry = false) {
  $("camText").textContent = text;
  $("camRetry").hidden = !retry;
  $("camMsg").classList.toggle("off", !text);
}
function camError(e) {
  const n = e && e.name;
  if (!navigator.mediaDevices) return "The camera needs a secure page. Open http://127.0.0.1 (not a file:// path) in Chrome or Edge.";
  if (n === "NotAllowedError" || n === "SecurityError") return "Camera access was blocked. Click the camera icon in the address bar, allow access, then press Retry. Mouse and keyboard still work.";
  if (n === "NotFoundError" || n === "OverconstrainedError") return "No camera was found. Plug one in, then press Retry. Mouse and keyboard still work.";
  if (n === "NotReadableError" || n === "AbortError") return "The browser could not open the camera. Something else is using it: close Zoom/Teams/Camera/OBS, any Python or OpenCV script, and any other tab of this page, then press Retry. Also check Windows Settings > Privacy > Camera is on for desktop apps.";
  return "The camera could not start (" + (n || e) + "). Mouse and keyboard still work.";
}
async function getStream() {
  const md = navigator.mediaDevices;
  const tries = [
    { video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }, audio: false },
    { video: true, audio: false }
  ];
  let err;
  for (const c of tries) {
    try {
      return await md.getUserMedia(c);
    } catch (e) {
      err = e;
      if (e.name === "NotAllowedError" || e.name === "SecurityError") throw e;
    }
  }
  try {
    const cams = (await md.enumerateDevices()).filter((d) => d.kind === "videoinput");
    for (const d of cams) {
      try {
        return await md.getUserMedia({ video: { deviceId: { exact: d.deviceId } }, audio: false });
      } catch (e) {
        err = e;
      }
    }
  } catch (e) {
  }
  throw err;
}
async function openCamera() {
  try {
    if (video.srcObject) video.srcObject.getTracks().forEach((t) => t.stop());
    const stream = await getStream();
    video.srcObject = stream;
    // Unplugged, disabled or taken by the system: reconnect automatically.
    for (const track of stream.getVideoTracks()) track.addEventListener("ended", () => {
      if (video.srcObject !== stream) return;
      setChip("NO CAMERA", "off");
      camMsg("Camera disconnected - reconnecting...", true);
      camera.lost();
    });
    if (video.readyState < 1) await new Promise((res) => video.addEventListener("loadedmetadata", res, { once: true }));
    await video.play();
    return true;
  } catch (e) {
    console.warn("camera error", e);
    camMsg(camError(e), true);
    setChip("NO CAMERA", "off");
    return false;
  }
}
const camera = new CameraSupervisor({
  open: openCamera,
  onState: (state) => {
    if (state === "ok") camMsg("");
    else if (state === "failed") camMsg("The camera did not come back. Check it is connected and not in use, then press Retry. Mouse and keyboard still work.", true);
  }
});
navigator.mediaDevices?.addEventListener?.("devicechange", () => camera.retryNow());
let starting = false;
async function start() {
  if (starting) return;
  starting = true;
  $("camRetry").hidden = true;
  camMsg("Requesting camera access...");
  try {
    if (!await openCamera()) return;
    camera.recovered();
    // The model is loaded once; a camera retry must not create a second copy.
    if (!tracker) {
      camMsg("Loading hand-tracking model...");
      try {
        tracker = await createTracker({ useWorker: USE_WORKER });
        errStreak = 0;
      } catch (e) {
        camMsg("Hand tracking could not start (" + (e.message || e) + "). Mouse and keyboard still work.", true);
        setChip("NO TRACKER", "off");
        return;
      }
    }
    camMsg("");
    if (!running) {
      running = true;
      requestAnimationFrame(loop);
    }
  } finally {
    starting = false;
  }
}
$("camRetry").onclick = () => camera.state !== "ok" && tracker ? camera.retryNow() : start();
function closeTracker(t) {
  try {
    t?.close?.();
  } catch (e) {
    console.warn("tracker close failed", e);
  }
}
// Repeated inference errors: fall back from GPU to CPU once, then ask the user to retry.
function trackerFailed() {
  const broken = tracker;
  if (errStreak === 5 && broken.delegate === "GPU") {
    tracker = null;
    closeTracker(broken);
    createTracker({ useWorker: USE_WORKER, delegates: ["CPU"] }).then((t) => {
      tracker = t;
      errStreak = 0;
    }).catch(() => camMsg("Hand tracking stopped unexpectedly. Press Retry.", true));
  } else if (errStreak === 30) {
    tracker = null;
    closeTracker(broken);
    show(null, engine.update(null, performance.now()));
    camMsg("Hand tracking stopped unexpectedly. Press Retry.", true);
  }
}
const conditions = new ConditionMonitor();
const probe = Object.assign(document.createElement("canvas"), { width: 32, height: 24 });
const probeCtx = probe.getContext("2d", { willReadFrequently: true });
let luma = null, lumaAt = 0, hint = "", fpsText = "";
function checkConditions(frame, now) {
  if (now - lumaAt >= 1e3) {
    lumaAt = now;
    probeCtx.drawImage(video, 0, 0, probe.width, probe.height);
    luma = meanLuma(probeCtx.getImageData(0, 0, probe.width, probe.height).data);
  }
  const next = conditions.update({ palm: frame.hand ? frame.features.palm : null, luma }, now);
  if (next !== hint) {
    hint = next;
    showInfo();
  }
}
function showInfo() {
  $("fps").textContent = [hint.toUpperCase(), fpsText].filter(Boolean).join("  |  ");
}
const NAMES = { NONE: "NO HAND", POINT: "POINT", PEACE: "TWO FINGERS", PALM: "OPEN PALM", FIST: "FIST", PINCH: "PINCH", THUMBS_UP: "THUMBS UP", OTHER: "HAND" };
let chip = "";
function setChip(text, cls) {
  // Touch the page only when something changes.
  const next = text + "|" + (cls || "");
  if (next === chip) return;
  chip = next;
  $("gName").textContent = text;
  $("gChip").className = "chip " + (cls || "");
}
function loop() {
  requestAnimationFrame(loop);
  step();
}
function step() {
  if (!tracker) return;
  if (video.readyState < 2 || video.currentTime === lastVideoTime) {
    // The camera stopped delivering frames: cancel pending gestures and clear the overlay.
    const idle = performance.now();
    if (lastFrameAt && idle - lastFrameAt > CONFIG.stallMs) {
      lastFrameAt = 0;
      show(null, engine.update(null, idle));
    }
    return;
  }
  // One frame at a time: while the model is busy, newer frames replace older ones.
  if (busy) return;
  lastVideoTime = video.currentTime;
  const now = performance.now();
  lastFrameAt = now;
  const used = tracker;
  busy = true;
  used.detect(video, now).then((res) => {
    if (tracker !== used) return;
    errStreak = 0;
    handle(res, now);
  }, (e) => {
    if (tracker !== used) return;
    console.warn("hand tracking error", e);
    errStreak++;
    handle(null, now);
    trackerFailed();
  }).finally(() => {
    busy = false;
    // A worker may finish between screen refreshes: take a waiting frame straight away.
    if (used.inWorker && !document.hidden) step();
  });
}
function handle(res, now) {
  let lm = null;
  if (res && res.landmarks && res.landmarks.length) lm = res.landmarks[0].map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }));
  const frame = engine.update(lm, now, video.videoWidth / video.videoHeight);
  // While settings are open, hands are only measured: nothing in the document changes.
  if (panel.isOpen) panel.feed(frame, lm, now, video.videoWidth / video.videoHeight);
  else for (const ev of frame.events) ctrl.handleGestureEvent(ev);
  engine.setContext(ctrl.context());
  show(frame.hand ? lm : null, frame);
  checkConditions(frame, now);
  if (preferences.diagnostics) $("diag").textContent = diagnostics(frame, { ms: performance.now() - now, path: tracker?.inWorker ? "worker" : "page", luma });
  // The first window starts at the first result, so model start-up is not counted.
  if (!fpsStarted) {
    fpsStarted = true;
    fpsT = performance.now();
  } else if (++frames >= 20) {
    const t = performance.now();
    fpsText = Math.round(frames * 1e3 / (t - fpsT)) + " fps";
    showInfo();
    frames = 0;
    fpsT = t;
  }
}
function show(lm, frame) {
  draw(lm, frame);
  const name = frame.hand && frame.gesture === "NONE" ? "HAND" : NAMES[frame.gesture] || frame.gesture;
  setChip(name, frame.hand ? frame.gesture === "PINCH" ? "live pinch" : "live" : "");
  const note = statusNote(frame, preferences?.actions);
  if ($("conf").textContent !== note) $("conf").textContent = note;
  const level = note.endsWith("match") ? parseInt(note, 10) / 100 : 0;
  $("meter").style.transform = `scaleX(${level})`;
}
const LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
const TIPS = [4, 8, 12, 16, 20];
function draw(lm, frame) {
  const dpr = window.devicePixelRatio || 1, w = fx.clientWidth, h = fx.clientHeight;
  if (fx.width !== Math.round(w * dpr) || fx.height !== Math.round(h * dpr)) {
    fx.width = Math.round(w * dpr);
    fx.height = Math.round(h * dpr);
  }
  g2.setTransform(dpr, 0, 0, dpr, 0, 0);
  g2.clearRect(0, 0, w, h);
  if (!lm) {
    trail.length = 0;
    return;
  }
  const vw = video.videoWidth || 4, vh = video.videoHeight || 3, sc = Math.max(w / vw, h / vh);
  const ox = (w - vw * sc) / 2, oy = (h - vh * sc) / 2;
  const map = (x, y) => [x * vw * sc + ox, y * vh * sc + oy];
  const P = lm.map((p) => map(p.x, p.y));
  g2.lineWidth = 1;
  g2.strokeStyle = "rgba(94,231,255,.7)";
  g2.beginPath();
  for (const [a, b] of LINKS) {
    g2.moveTo(...P[a]);
    g2.lineTo(...P[b]);
  }
  g2.stroke();
  g2.fillStyle = "rgba(220,247,255,.9)";
  P.forEach(([x, y], i) => {
    if (!TIPS.includes(i)) {
      g2.beginPath();
      g2.arc(x, y, 2, 0, 6.283);
      g2.fill();
    }
  });
  if (frame.pointer) {
    trail.push(map(frame.pointer.x, frame.pointer.y));
    if (trail.length > 14) trail.shift();
  }
  for (let i = 1; i < trail.length; i++) {
    g2.strokeStyle = `rgba(155,140,255,${i / trail.length * 0.45})`;
    g2.lineWidth = 1 + i / trail.length * 2;
    g2.beginPath();
    g2.moveTo(...trail[i - 1]);
    g2.lineTo(...trail[i]);
    g2.stroke();
  }
  for (const i of TIPS) {
    const [x, y] = P[i], idx = i === 8;
    g2.beginPath();
    g2.arc(x, y, idx ? 9 : 5.5, 0, 6.283);
    g2.fillStyle = idx ? "#5ee7ff" : "#9b8cff";
    g2.shadowColor = "#5ee7ff";
    g2.shadowBlur = idx ? 18 : 8;
    g2.fill();
    g2.shadowBlur = 0;
    if (idx) {
      g2.beginPath();
      g2.arc(x, y, 15, 0, 6.283);
      g2.strokeStyle = "rgba(94,231,255,.55)";
      g2.lineWidth = 1;
      g2.stroke();
    }
  }
  if (frame.pinchRatio < 0.7) {
    const [ax, ay] = P[4], [bx, by] = P[8], mx = (ax + bx) / 2, my = (ay + by) / 2;
    g2.strokeStyle = frame.pinch ? "#fff" : "rgba(255,255,255,.45)";
    g2.lineWidth = frame.pinch ? 2 : 1;
    g2.beginPath();
    g2.moveTo(ax, ay);
    g2.lineTo(bx, by);
    g2.stroke();
    if (frame.progress && frame.progress.kind === "confirm") ring(mx, my, frame.progress.value, "APPLY");
  }
  if (frame.progress && frame.progress.kind !== "confirm") ring(P[9][0], P[9][1], frame.progress.value, frame.progress.kind.toUpperCase());
}
function ring(x, y, v, label) {
  g2.lineWidth = 3;
  g2.strokeStyle = "rgba(255,255,255,.2)";
  g2.beginPath();
  g2.arc(x, y, 18, 0, 6.283);
  g2.stroke();
  g2.strokeStyle = "#5ee7ff";
  g2.beginPath();
  g2.arc(x, y, 18, -Math.PI / 2, -Math.PI / 2 + v * 6.283);
  g2.stroke();
  g2.fillStyle = "#fff";
  g2.font = "10px monospace";
  g2.textAlign = "center";
  g2.fillText(label, x, y - 26);
}
const panel = createPanel({ doc: document, storage: safeStorage(), onApply: applySettings });
function safeStorage() {
  try {
    return window.localStorage;
  } catch (e) {
    return { getItem: () => null, setItem: () => { throw e; } };
  }
}
function applySettings(settings) {
  const was = preferences;
  // A private copy, so that the next change can be compared with this one.
  preferences = sanitize(settings);
  if (was?.remember && !settings.remember) clearSession(safeStorage());
  else remember();
  $("diag").hidden = !settings.diagnostics;
  document.querySelector(".legend").replaceChildren(...legendRows(settings).map(([what, does]) => {
    const li = document.createElement("li");
    li.append(Object.assign(document.createElement("b"), { textContent: what }), Object.assign(document.createElement("span"), { textContent: does }));
    return li;
  }));
  engine.configure(buildConfig(CONFIG, settings));
  conditions.cfg = conditionLimits(QUALITY, settings);
}
applySettings(panel.settings);
// Release the camera and the model when the page is closed for good.
window.addEventListener("pagehide", (e) => {
  if (e.persisted) return;
  video.srcObject?.getTracks().forEach((t) => t.stop());
  closeTracker(tracker);
  tracker = null;
});
loadDocs();
start();
