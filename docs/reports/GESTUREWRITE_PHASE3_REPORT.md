# GestureWrite Phase 3: Tracking Stability

Date: 2026-11-27. Checkpoint after: `GestureWrite_checkpoints\03_tracking`.

**Evidence level:** unit tests, and headless Chrome with a fake camera and a stand-in detector. A real camera unplug, real lighting and real movement were **not** tested.

## 1. Investigation

| Topic | Finding | Decision |
|---|---|---|
| Landmarker configuration (detection 0.6, presence 0.55, tracking 0.5, VIDEO, 1 hand) | No data showing other values are better | Unchanged; compare with your recordings before tuning |
| One Euro filter | Measured below | Unchanged |
| EMA | Used for confidence (Phase 2) | Not applied to landmarks or pointer |
| Landmark smoothing for classification | Hysteresis already removes threshold flicker | Not added (it adds delay) |
| Handedness | The editor's gestures do not depend on left/right | Not used for decisions |
| Tracking confidence | The web API gives no per-landmark confidence | Geometric validity and confidence used instead |
| Two hands | The application is one-handed by design | Not added |
| Finger occlusion | Cannot be recovered by rules | Low-confidence poses cannot undo |

### One Euro measurement (synthetic: Gaussian noise 0.003, 30 fps)

| Setting | Still jitter | Lag at 0.03 / 0.3 / 1.0 widths per second |
|---|---|---|
| No filter | 0.00301 | 0 / 0 / 0 ms |
| cutoff 0.5, beta 10 | 0.00095 | 96 / 27 / 11 ms |
| cutoff 1, beta 2 | 0.00099 | 124 / 60 / 32 ms |
| **cutoff 1, beta 10 (current)** | 0.00106 | 79 / 25 / 11 ms |
| cutoff 1, beta 30 | 0.00132 | 49 / 12 / 5 ms |
| cutoff 2, beta 10 | 0.00134 | 57 / 23 / 11 ms |

No setting is better on both. If slow pointing feels laggy, try beta 30.

## 2. Implemented

| Improvement | Where |
|---|---|
| Automatic camera reconnect when the video track ends (waits 0.5, 1.5, 3, 5, 10 s, then asks for Retry); immediate retry when a device is plugged in | `tracking.js` (new), `main.js` |
| Model loaded once; camera retry no longer loads a second copy | `main.js` |
| Old tracker closed on GPU→CPU fallback and on failure | `main.js` |
| After 30 consecutive detector errors: stop, explain, offer Retry (previously silent) | `main.js` |
| A wrist jumping more than 1.5 palm lengths in one frame cancels holds and re-anchors (a different hand or a glitch) | `gestures.js` |
| Hints beside the FPS reading: `TOO DARK`, `MOVE CLOSER`, `MOVE BACK` (after 1.2 s) | `tracking.js`, `main.js` |

All Phase 1 protections are unchanged.

## 3. Test results

| Suite | Result |
|---|---|
| `tracking.mjs` (new) | 10 pass |
| `tracking.e2e.mjs` (new, browser) | 6 pass |
| `gestures.mjs` / `regression.mjs` / integration / Python | 42 / 49 / 21 / 16 pass |

**Failure found and fixed:** the first browser run had 4 failures. The recovery timer passed `setTimeout` as an object method, which browsers reject (`Illegal invocation`); Node allows it, so unit tests had passed. A test now covers it. The hint display was also changed to show all active conditions, not only the first.

## 4. Limitations

- Hint limits (palm 0.07-0.38 of frame height, brightness 45 of 255) are untuned.
- A camera that freezes without ending its track cancels gestures but is not reopened.
- The jump limit cannot detect a second hand that appears close to the first.

## 5. Webcam checks

1. Disable the camera (privacy key or Device Manager) while running, then re-enable. It should reconnect.
2. Open the Windows Camera app while running, then close it.
3. Cover the lamp or dim the room: `TOO DARK` should appear.
4. Move very close and very far: check the hints are sensible.
5. Swap hands in view: the selection should not jump.
