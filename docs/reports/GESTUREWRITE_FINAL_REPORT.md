# GestureWrite Final Report

Date: 2026-11-27. Application: `<projects folder>\GestureWrite` (upstream github.com/tubakhxn/GestureWrite, commit `93b7b72`).

## Status at a glance

| | |
|---|---|
| Phases 2-8 | Implemented. All automated tests pass |
| **Real webcam accuracy** | **Not measured.** No labelled recording of a real hand exists yet. No accuracy improvement is claimed |
| Your Phase 1 webcam test | Reported by you; no data was recorded. Phases 2-8 changed recognition afterwards and have **not** been webcam tested |
| One step left for you | Record test data and run the benchmark (section 7) |

The brief asked for the UI redesign after functionality and testing. It was done after all automated and functional tests passed, but **before** real-webcam benchmarking, which needs you.

---

## 1. Project overview

A browser text editor controlled by one hand. MediaPipe Hand Landmarker (21 landmarks) runs in the browser; a local Flask server provides rule-based synonyms and rewrites. Everything runs offline. The text engine is **not** a language model.

## 2. Original limitations

- A thumbs-up triggered Undo; hold actions completed through tracking loss and frame stalls.
- The selection kept moving after the hand stopped; slow pointing was ignored.
- No camera recovery; some detector errors were silent.
- Hand model ran on the page thread.
- Fixed thresholds, no calibration or settings.
- Edits lost on reload; text ran under the toolbar in short windows.

Details: `HAND_TRACKING_IMPROVEMENT_RESEARCH.md`.

## 3. Phase-by-phase improvements

| Phase | Result | Report |
|---|---|---|
| 1 Safety fixes | Thumbs-up, tracking loss, trailing movement, slow pointing | `GESTUREWRITE_PHASE1_REPORT.md` |
| 2 Accuracy | Finger hysteresis, bend checks, thumbs-up class, stricter pinch, confidence; thresholds informed by real-model photos | `..._PHASE2_REPORT.md` |
| 3 Tracking | Camera reconnect, error handling, hand-jump guard, light and distance hints | `..._PHASE3_REPORT.md` |
| 4 Calibration | Five-step calibration, local storage, sensitivity | `..._PHASE4_REPORT.md` |
| 5 Intelligence | Explicit state machine, conflict rules, no drift during gesture changes | `..._PHASE5_REPORT.md` |
| 6 Performance | Inference in a Web Worker | `..._PHASE6_REPORT.md` |
| 7 Features | Gesture mapping, keyboard keys, optional document saving, guide, diagnostics, 3 text fixes | `..._PHASE7_REPORT.md` |
| 8 Delivery | Functional tests, recorder and benchmark, redesigned UI | this report |

## 4. Implemented features

- Gestures: point, pinch, hold pinch, two fingers, open palm, fist, thumbs-up (unassigned by default).
- Remappable actions for four poses; pinch can be disabled; "fist only closes options" option.
- Calibration, pointer speed, hold duration, restore defaults.
- Word alternatives; five sentence tones; five paragraph operations; undo, redo, reset.
- Three sample documents, paste or open text, TXT export, optional "remember my document".
- Full mouse and keyboard use (`1` `2` `3`, arrows, `Tab`, `Home`, `End`, `Enter`, `Esc`, `Ctrl+Z`, `Ctrl+Y`).
- Tracking panel: skeleton, gesture name, match percentage, FPS, hints, optional diagnostics.
- Accuracy test recorder.

## 5. Technical architecture

```
Camera 640x480
  -> main.js ---- frame ----> inference.worker.js (MediaPipe)   [fallback: on the page]
       <------ landmarks ------
  -> gestures.js   analyse hand -> classify -> vote -> pointer
       hold.js     hold state machine
  -> editor.js     selection and edits  -> Flask /api (textengine)
  -> draw skeleton and status
```

| File in `static/js` | Role |
|---|---|
| `main.js` | Camera, frame loop, drawing, wiring |
| `landmarker.js`, `inference.worker.js` | Model creation and inference |
| `gestures.js`, `hold.js` | Recognition and actions |
| `tracking.js` | Camera recovery, condition hints |
| `calibration.js`, `settings.js`, `panel.js` | Calibration and preferences |
| `editor.js`, `core.js` | Editing |
| `session.js`, `guide.js`, `recorder.js` | Saved documents, guide text, test recording |

No new runtime dependency was added. Test-only npm packages: `jsdom`, `puppeteer-core`.

UI: top bar with mode and Settings; editor card; tracking panel with camera, status and gesture legend; toolbar below. Under 900 px wide the camera moves above the editor. System fonts, no network assets, minimal animation, reduced-motion respected. Checked by screenshot at 1366x768, 1920x1080 and 820x900.

## 6. Gesture recognition methodology

| Step | Rule (default) |
|---|---|
| Palm size | Longer of wrist→middle knuckle and index→pinky knuckle |
| Finger extended | Tip farther from wrist than the middle joint (×1.08, keep ×1.02) and knuckle (×1.35, keep ×1.27) |
| Open palm | Four extended, each bend angle ≥ 130° |
| Fist | Four curled, thumb within 0.5 palm of a knuckle, no finger angle > 150° |
| Thumbs up | Four curled, thumb away, straight, raised |
| Pinch | Gap < 0.25 (0.20 for a flat hand), depth gap < 0.6; release ≥ 0.40 |
| Confirmation | 3 of 5 frames (pose), 2 frames (pinch) |
| Holds | Two fingers 350 ms, palm 250 ms, apply 650 ms, undo 800 ms |
| Action gates | Confidence ≥ 0.4, cooldowns, 300 ms between actions, release before destructive actions |
| Interruption | Missing or invalid frame, gap > 250 ms or wrist jump cancels everything |
| Pointer | One Euro filter; moves only while clearly pointing; half-step remainder |

Calibration replaces several thresholds with values placed between your own measurements.

## 7. Accuracy benchmark results

### Real webcam
**No results. Not performed.** To produce them:

1. Open the app, **Settings → Record test data**. Type the conditions, follow 24 prompts (about 3 minutes). Landmark numbers only are saved to your Downloads.
2. Repeat for dim light, backlight, 30 cm, 100 cm, left hand, and other people (with their permission).
3. Score:
```powershell
cd "<projects folder>\GestureWrite\tests\benchmark"
node benchmark.mjs "%USERPROFILE%\Downloads\<recording>.json"
```
It compares the **original** engine with the current one on the same frames: accuracy, per-gesture precision, recall, F1, false positive and negative rates, unwanted actions per minute, label flicker and hand dropout.

How to read it:
- The first 0.7 s of each prompt is not scored.
- The original engine has no thumbs-up class, so it scores zero there; compare other classes and false actions.
- A replay compares gesture rules on identical landmarks. It does not compare model settings.
- Latency from your intention to the action is not measured by replay.
- If you tune thresholds on a recording, report results on a different one.

### Synthetic and still-photo evidence (not accuracy)

| Check | Original | Current |
|---|---|---|
| Regression scenarios (49, synthetic) | 16 pass | 49 pass |
| Thumbs-up held 3 s: undos | 1 | 0 |
| Hold completed after tracking loss | yes | no |
| Steps after a fast movement stops | 7 | 0 |
| Slow pointing, 0.4 widths at 0.0008/frame | 0 steps | 9 steps |
| Sample photos through the real model and app (thumbs up, pointing, two fingers) | not run | correct and steady on both inference paths |

Thresholds were chosen with the sample photos, so photo tests show consistency only. No real photo of a fist or true pinch was available.

## 8. Performance benchmark results

Headless Chrome 158, i5-8265U, 7.9 GB RAM, UHD 620, fake camera, **no hand in view**, 3 interleaved runs of 30 s after 30 s warm-up. **Final redesigned app:**

| Metric, median (min-max) | Original | Final |
|---|---|---|
| Processed FPS | 28.9 (20.3-33.9) | 27.3 (20.1-34.0) |
| Page-thread delay, median | 53.0 ms (19.7-88.7) | **0.8 ms (0.6-0.8)** |
| Page-thread delay, p95 | 71.2 ms (51.7-126.3) | **2.0 ms (1.7-2.0)** |
| Long tasks per 30 s | 3 (2-365) | **0** |
| CPU, % of machine | 11.1 (10.0-11.5) | 9.9 (8.6-11.5) |
| Chrome working set | 778 MB (778-790) | 812 MB (804-1151) |
| First FPS reading | 14.6 s | 9.0 s |

**Honest summary**
- **Responsiveness improved consistently** in every round.
- **No dependable FPS change.** An earlier round (before the redesign) measured 32.2 → 39.7 FPS; the final round did not reproduce it, and paired runs were nearly equal. Machine load clearly varied between runs.
- Memory is usually about 30 MB higher; one final run reached about 370 MB more, cause unknown.
- A real webcam normally limits FPS to about 30.

Other measurements: activation delays unchanged from the original (pinch 66 ms, undo 924 ms at 33 ms frames, plus about one inference); camera reconnect 576-587 ms (simulated); heap flat over a 4-minute soak (Phase 6).

## 9. Testing results

Final run:

| Suite | Result |
|---|---|
| Python text engine | 20 / 20 |
| JavaScript unit: regression 49, gestures 42, states 24, calibration 13, tracking 10, editing 7, benchmark 4 | 149 / 149 |
| Integration | 21 / 21 |
| Browser: functional 25, features 9, calibration 8, tracking 6, recording 2, model 2, photo 6 | 58 / 58 |

Functional items you listed:

| Item | How verified |
|---|---|
| Webcam start, landmark drawing, gesture labels, pointing, loss and recovery | Browser, stand-in hand |
| Pinch, fist, palm, thumbs-up, two fingers | Browser (stand-in); thumbs-up, pointing, two fingers also on photos |
| Word, sentence, paragraph editing; undo, redo, reset; export; keyboard; mouse | Browser |
| **Left/right hand identification** | **Not a feature.** The app does not distinguish hands; left-hand use is untested |
| All of the above with your real hand | **Not verified** |

Failures found by testing during Phases 2-8 and fixed: recovery timer rejected by browsers; selection moving while changing gesture; turning off document saving not deleting it; and text-engine bugs with curly apostrophes, capitals and repeated expansion. Some other first-run failures were mistakes in the tests themselves. Phase 1's earlier changes to the integration test remain.

Not tested: Microsoft Edge, a visible (non-headless) browser for performance, physical camera unplug, battery power, long sessions.

## 10. Known limitations

- Real accuracy unknown; all thresholds untuned on your hand.
- One dropped frame cancels a hold and requires release (deliberate; may feel strict).
- Below about 4 processed FPS gestures stop working.
- A pinch with straight fingers needs the tips almost touching.
- A fist with the thumb out does not undo unless calibrated or retuned.
- By default a fist with options open also undoes the previous edit (option in Settings).
- A slowly drifting pointing hand moves the selection.
- One hand only; voting windows count frames.
- Calibration and saved documents are per browser and port, stored unencrypted.
- Rule-based text engine: limited vocabulary, some awkward rewrites.
- A frozen camera that does not report an error is not reopened.

## 11. Installation

Already installed on this laptop. To move it, copy the whole `GestureWrite` folder **without `venv`**, then:

```powershell
cd <folder>\GestureWrite
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
```
A fresh GitHub clone does **not** contain these improvements.

**Important:** `static/` and the new tests are still untracked in Git, and nothing was committed. Commit them to protect your work (`static/vendor/` and `static/models/` are excluded locally).

## 12. Startup

Double-click `run.bat`, or:
```powershell
cd "<projects folder>\GestureWrite"
.\venv\Scripts\python.exe app.py
```
Open `http://127.0.0.1:5000` in Chrome or Edge, allow the camera, and press `Ctrl+F5` after an update. Then run **Settings → Calibrate** once.

## 13. Troubleshooting

| Problem | Action |
|---|---|
| Camera blocked or busy | Allow it in the address bar; close Teams, Zoom, Camera, OBS and other tabs; press Retry |
| `TOO DARK`, `MOVE CLOSER`, `MOVE BACK` | Light your hand from the front; sit 40-70 cm away |
| Pinch or fist unreliable | Calibrate; check diagnostics in Settings |
| Worse after calibration | Restore defaults |
| "open your hand first" | Show an open or pointing hand, then repeat the gesture |
| Slow or stuttering | Close other apps, plug in; try `/?inference=main` to compare |
| Tracking will not start | Hard refresh; if the model file is damaged delete `static\models\hand_landmarker.task` and restart |
| Settings seem lost | The app may have started on another port because 5000 was busy |

### Rollback

Checkpoints are in `GestureWrite_checkpoints\`: `00_phase1`, `02_accuracy`, `03_tracking`, `04_calibration`, `05_states`, `06_performance`, `07_features`, `08a_pre_redesign` (new features, old UI), `08_final`. The untouched original is `GestureWrite_backup_pre_phase1\`. Checkpoints hold source only (no `venv`, model or vendor files).

Example, keep all features but restore the old look:
```powershell
cd "<projects folder>"
$c = "GestureWrite_checkpoints\08a_pre_redesign\static"
Copy-Item "$c\index.html" GestureWrite\static\
Copy-Item "$c\css\style.css" GestureWrite\static\css\
Copy-Item "$c\js\main.js" GestureWrite\static\js\
```
For any other checkpoint, copy its whole `static`, `textengine` and `tests` folders over the project.

## 14. Future recommendations

1. **Record test data and run the benchmark.** Everything else should follow from its confusion table.
2. Do the webcam checklist (Phase 1 report, section 10, plus the Phase 2-5 checks).
3. Tune only thresholds the data shows are wrong.
4. If dropouts cancel holds often, add a short grace period that does not count unseen time.
5. Make voting windows time-based if low-FPS latency matters.
6. Consider a small trained classifier only if geometry cannot separate specific poses.
7. Add your recordings (with consent) as permanent regression tests.
