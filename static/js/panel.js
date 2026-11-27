// Settings dialog: calibration, gestures and preferences. Stored in this browser only.
import { CalibrationSession, STEPS, toSample } from "./calibration.js";
import { ACTIONS, MAPPABLE, loadSettings, saveSettings, sanitize } from "./settings.js";
import { Recorder } from "./recorder.js";

const TOGGLES = { optPinch: "pinch", optFistClose: "fistClosesOnly", optRemember: "remember", optDiag: "diagnostics" };

function createPanel({ doc, storage, onApply }) {
  const $ = (id) => doc.getElementById(id);
  const dlg = $("setDlg");
  let settings = loadSettings(storage), session = null, recorder = null;
  const apply = () => {
    const saved = saveSettings(storage, settings);
    settings = sanitize(settings);
    onApply(settings);
    if (!saved) $("calStatus").textContent = "This browser would not store the settings; they last until you close the page.";
  };
  const selects = {};
  $("mapping").replaceChildren(...Object.entries(MAPPABLE).map(([pose, label]) => {
    const row = doc.createElement("label");
    row.className = "row";
    const select = doc.createElement("select");
    select.id = "map" + pose;
    select.append(...Object.entries(ACTIONS).map(([value, text]) => Object.assign(doc.createElement("option"), { value, textContent: text })));
    select.addEventListener("change", () => {
      settings.actions = { ...settings.actions, [pose]: select.value };
      apply();
    });
    selects[pose] = select;
    row.append(label, select);
    return row;
  }));
  for (const [id, key] of Object.entries(TOGGLES)) $(id).addEventListener("change", (e) => {
    settings[key] = e.target.checked;
    apply();
  });
  function refresh() {
    for (const [pose, select] of Object.entries(selects)) select.value = settings.actions[pose];
    for (const [id, key] of Object.entries(TOGGLES)) $(id).checked = settings[key];
    $("sens").value = settings.sensitivity;
    $("sensVal").textContent = settings.sensitivity.toFixed(1) + "x";
    $("hold").value = settings.holdScale;
    $("holdVal").textContent = settings.holdScale.toFixed(1) + "x";
    $("calStart").textContent = session ? "Cancel calibration" : settings.calibration ? "Recalibrate" : "Calibrate";
    $("calProgress").hidden = !session;
    if (!session) {
      $("calInfo").textContent = settings.calibration
        ? `Calibrated ${settings.calibration.date || ""}. Stored in this browser.`
        : "Using default settings. Calibration takes about 30 seconds.";
    }
  }
  function open() {
    if (dlg.open) return;
    $("calStatus").textContent = "";
    refresh();
    dlg.show();
  }
  function stopRecording(message) {
    recorder = null;
    $("recStart").textContent = "Record test data";
    $("recStatus").textContent = message;
  }
  function download(data) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
    const a = Object.assign(doc.createElement("a"), { href: url, download: `gesturewrite-recording-${data.created.slice(0, 19).replace(/[:T]/g, "-")}.json` });
    doc.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2e3);
    return a.download;
  }
  $("recStart").addEventListener("click", () => {
    if (recorder) return stopRecording("Recording cancelled. Nothing was saved.");
    session = null;
    refresh();
    recorder = new Recorder();
    $("recStart").textContent = "Cancel recording";
    $("recStatus").textContent = "Starting...";
  });
  function close() {
    if (recorder) stopRecording("");
    session = null;
    if (dlg.open) dlg.close();
    onApply(settings);
  }
  $("btnSettings").addEventListener("click", () => dlg.open ? close() : open());
  $("setClose").addEventListener("click", close);
  dlg.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
  $("sens").addEventListener("input", (e) => {
    settings.sensitivity = +e.target.value;
    apply();
    refresh();
  });
  $("hold").addEventListener("input", (e) => {
    settings.holdScale = +e.target.value;
    apply();
    refresh();
  });
  $("calStart").addEventListener("click", () => {
    if (recorder) stopRecording("Recording cancelled. Nothing was saved.");
    session = session ? null : new CalibrationSession();
    $("calStatus").textContent = "";
    refresh();
  });
  $("calReset").addEventListener("click", () => {
    session = null;
    settings = sanitize(null);
    apply();
    refresh();
    $("calStatus").textContent = "All settings restored to defaults.";
  });
  // Called for every camera frame while the dialog is open.
  function feed(frame, lm, t, aspect) {
    if (recorder) {
      const s = recorder.update(lm, t, aspect);
      if (s.phase === "done") {
        const name = download(recorder.data($("recNote").value.slice(0, 200)));
        return stopRecording("Saved " + name + " to your downloads.");
      }
      $("recStatus").textContent = `${s.index + 1}/${s.total} ${s.phase === "prepare" ? "Get ready" : "RECORDING"}: ${s.text}`;
      return;
    }
    if (!session) return;
    const state = session.update(frame.hand && lm ? toSample(frame.features, lm) : null, t);
    if (state.phase !== "done") {
      $("calInfo").textContent = `Step ${state.index + 1} of ${STEPS.length}: ${state.step.title}. ${state.step.text}`;
      $("calStatus").textContent = state.phase === "prepare" ? "Get ready..." : state.seen ? "Recording - hold still" : "Show your hand to the camera";
      $("calProgress").value = state.phase === "capture" ? state.progress : 0;
      return;
    }
    const { ok, problems, calibration } = state.result;
    session = null;
    if (ok) {
      settings.calibration = { ...calibration, date: new Date().toISOString().slice(0, 10) };
      apply();
    }
    refresh();
    $("calStatus").textContent = ok ? ["Calibration saved.", ...problems].join(" ") : problems.join(" ");
  }
  return {
    feed, open, close,
    get isOpen() {
      return dlg.open;
    },
    get settings() {
      return settings;
    },
    update(patch) {
      Object.assign(settings, patch);
      apply();
      refresh();
    }
  };
}
export { createPanel };
