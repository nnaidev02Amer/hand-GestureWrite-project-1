# GestureWrite Phase 4: Adaptive Calibration

Date: 2026-11-27. Checkpoint after: `GestureWrite_checkpoints\04_calibration`.

**Evidence level:** synthetic hands (unit) and a stand-in detector (browser). **Calibration has not been run with your hand.** Whether it improves recognition for you is unmeasured.

## 1. Workflow

**Settings → Calibrate**. Five steps, each 2.5 s to get ready and 2.5 s of recording (about 25 s):

| Step | Measures | Sets |
|---|---|---|
| Open hand | finger extension and bend, open thumb-index gap, hand size, wrist position | pinch thresholds, palm angle, finger thresholds, distance hints |
| Pinch | closed thumb-index gap | pinch trigger and release |
| Fist | thumb gap, finger bend | thumb limit, straight-finger limit |
| Thumbs up | thumb gap | thumb limit (between fist and thumbs-up) |
| Point and hold still | fingertip tremor | smallest pointer step |

While Settings is open, gestures cannot change the document.

## 2. Safety rules

- Each threshold is placed **between your own two measurements** and clamped to a fixed range.
- If two poses cannot be separated, that setting keeps its default and you are told.
- Fewer than 20 usable frames, or no steady hand within 12 s, fails the calibration.
- Stored data is validated on load; a damaged entry falls back to defaults.
- Calibration is never forced and never changes silently while you work.

Wrist position is recorded for information only; it does not affect recognition.

## 3. Settings

| Setting | Range | Effect |
|---|---|---|
| Pointer speed | 0.5-2.0x | Hand travel needed per step |
| Hold duration | 0.7-2.0x | Hold times for gestures, apply and undo |
| Restore defaults | | Clears calibration and all preferences |

Saved in the browser's `localStorage` (key `gesturewrite.settings.v1`), per browser and port. If the app starts on another port because 5000 is busy, saved settings are not visible there.

## 4. Files

New: `static/js/calibration.js`, `settings.js`, `panel.js`. Changed: `gestures.js` (`configure`, sensitivity, minimum step), `main.js`, `index.html` (Settings button and dialog), `style.css` (dialog rules only; no redesign).

## 5. Test results

| Suite | Result |
|---|---|
| `calibration.mjs` (new) | 13 pass |
| `calibration.e2e.mjs` (new) | 8 pass. The first run had 2 failures from a timing error in the test script, which was fixed |
| `tracking.e2e.mjs` | 6 pass |
| `gestures` / `regression` / `tracking` / integration / Python | 42 / 49 / 10 / 21 / 16 pass |

One synthetic result: a hand whose pinch leaves a 0.3 gap is not detected with defaults and is detected after calibration.

## 6. Webcam checks

1. Calibrate at your normal distance. Note any messages.
2. Repeat 20 pinches, 20 fists and 20 thumbs-ups; compare with defaults.
3. Reload the page and confirm Settings says it is calibrated.
4. If recognition is worse, use **Restore defaults** and report which gesture suffered.
