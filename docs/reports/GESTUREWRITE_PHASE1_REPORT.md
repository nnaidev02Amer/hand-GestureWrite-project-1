# GestureWrite Phase 1 Report

Date: 2026-11-27. Scope: GestureWrite gesture recognition accuracy and reliability. `hand-gesture-detection` was not modified.

**Status:** the four problems are fixed in automated tests and in a headless-browser run with a stand-in hand detector. **Nothing has been tested with a real webcam and a real hand**, so no accuracy improvement is claimed. Use the checklist in section 10.

Test numbers are in `GESTUREWRITE_TEST_RESULTS.md`.

---

## 1. Source audit

| Item | Finding |
|---|---|
| Git | `HEAD` = `93b7b72`. Before this phase: `run.bat` and `textengine/lexicon.py` modified, `RUN_INSTRUCTIONS.md` and `static/` untracked |
| Live code | `static/` (served by `app.py`). Root `js/`, `css/`, `index.html` are unused upstream copies |
| Changes since research | None (hashes matched the audit snapshot) |
| Webcam loop | `main.js`: `requestAnimationFrame`, skips repeated video frames, `detectForVideo` on the main thread, mirrors x |
| Engine | `gestures.js`: finger flags, pinch hysteresis, 3-of-5 vote, One Euro on index tip, dwell/hold/cooldown timers |
| Editor | `editor.js`: turns events into edits; no gesture recognition |
| Tests | 16 Python, 21 JS integration checks |

## 2. Backup and rollback

Full copy made before any change (everything except `venv/`, including `.git` and the untracked `static/`):

`<projects folder>\GestureWrite_backup_pre_phase1`

SHA-256 manifest of 72 files: `GestureWrite_backup_pre_phase1.sha256` (next to the folder). The backup was re-verified after the work. No Git commit was made and no history changed.

**Roll back** (PowerShell):

```powershell
cd "<projects folder>"
$b = "GestureWrite_backup_pre_phase1"
Copy-Item "$b\static\js\gestures.js","$b\static\js\main.js" "GestureWrite\static\js\"
Copy-Item "$b\tests\js\integration.mjs" "GestureWrite\tests\js\"
Remove-Item "GestureWrite\tests\js\regression.mjs"
```

`static/` is still untracked in Git. Committing it is recommended.

## 3. Original problems and root causes

| # | Problem | Root cause |
|---|---|---|
| 1 | Thumbs-up triggered Undo | `classifyFingers` looked only at four fingers. Any pose with those curled was `FIST`. An index finger aimed at the camera was also read as `FIST` because only 2D distances were used |
| 2 | Holds completed through tracking loss or stalls | Losses under 500 ms kept the hold start times, so unseen time counted. There was no check on the gap between frames. A frozen camera never reached the engine at all |
| 3 | Selection kept moving after the hand stopped | Movement accumulated without limit and drained at one step per 100 ms. The last pointer position also survived a loss, so reappearing elsewhere caused steps |
| 4 | Slow pointing ignored | Per-frame deadzone `0.0012`: any smaller frame-to-frame change was thrown away, however far the hand travelled in total |

Note on problem 3: the One Euro filter and landmark data were checked and were not the cause of the repeated movement.

## 4. Files modified

| File | Change | Lines |
|---|---|---|
| `static/js/gestures.js` | All four fixes | +95 / -19 |
| `static/js/main.js` | Camera-stall watchdog; skeleton is not drawn for a rejected hand | +18 / -5 |
| `tests/js/integration.mjs` | Fixture and timing update (section 7) | +13 / -9 |
| `tests/js/regression.mjs` | **New**, 49 tests | new |

Unchanged: `editor.js`, `core.js`, HTML, CSS, Python, `run.bat`. No UI, colour or layout change. No feature removed. `main.js` previously mixed CRLF and LF line endings; it is now all CRLF.

## 5. Fixes implemented

### 5.1 Thumbs-up versus fist
`FIST` now needs positive evidence (`classifyHand`):
- all four fingers curled (as before), **and**
- thumb tip within `thumbTuckMax` 0.5 palm lengths of an index or middle knuckle (3D), **and**
- no finger with a middle-joint angle above `straightDeg` 150° (3D).

Anything else with curled fingers is `OTHER` (shown as `HAND`). The new checks can only reject a fist; they never create one.

### 5.2 Tracking loss, stalls, invalid frames
- Any missing or invalid frame, or a gap over `stallMs` 250 ms, cancels pending holds and clears vote history, pointer position, accumulators and filters.
- Invalid means: not 21 points, non-finite values, far outside the frame, or palm smaller than `minPalm`.
- Repeated, backward or non-numeric timestamps are ignored.
- After an interruption (and when a hand first appears), a **pinch** counts only after fingers were seen apart for 2 frames, and a **fist** only after at least one finger was seen extended for 3 frames.
- Cooldowns survive interruptions. A command already fired (undo, mode switch, back) cannot repeat after a flicker shorter than 500 ms.
- A fired fist unlocks only when a finger really opens. During development, a thumb crossing the threshold could otherwise cause repeated undos; two tests cover this.
- `main.js` tells the engine when no new camera frame arrives for 250 ms.

### 5.3 Trailing movement
After each step only half a step of remainder is kept (`stepCarry`). The pointer is re-anchored after any interruption.

### 5.4 Slow pointing
The per-frame deadzone was removed. All movement accumulates, so the step size itself acts as the dead zone around an anchor; zero-mean jitter cancels out.

## 6. Behaviour changes you will notice

These are trade-offs. Please judge them during webcam testing.

1. **A single dropped frame cancels a hold**, and you must release before trying again. This follows the requirement strictly. If real tracking drops often, holds will feel unreliable. For illustration only, assuming independent drops at 30 fps, the chance of an uninterrupted 650 ms pinch (~20 frames) is about 82% at a 1% drop rate, 67% at 2% and 36% at 5%. Your real drop rate is unknown. A short grace period that excludes unseen time is the alternative.
2. **Fast flicks give fewer steps.** At 0.02 frame widths per frame, 0.4 of travel gave 6 steps (before: 9). Movement faster than 10 steps per second is discarded instead of queued.
3. **Slow drift now moves the selection.** A relaxed pointing hand that sags will step eventually.
4. **A fist with the thumb out no longer undoes.** If your natural fist keeps the thumb to the side, raise `thumbTuckMax`.
5. **Entering the view already pinching or fisted does nothing** until you open your fingers.
6. **Below about 4 processed frames per second, gestures stop working**, because every gap exceeds 250 ms.

## 7. Existing test changes

The unmodified integration test failed on the new code at "panel opened". Three of its assumptions conflict with the new rules:

| Old test behaviour | Why it failed | Change |
|---|---|---|
| Jumped the clock 1-1.7 s, then gestured | That is a frame stall | Feeds real idle frames |
| Moved the hand 0.1 frame widths in one frame before confirming | The old deadzone/backlog logic masked it; the new engine moves the highlighted option | Hand stays in place |
| Synthetic "fist" had the thumb far out to the side | Now correctly not a fist | Thumb across the knuckles |

All 21 assertions are unchanged. The updated test also passes 21/21 on the **original** code.

## 8. Additional techniques evaluated

| Technique | Decision | Reason |
|---|---|---|
| Normalized distances | Already present | Ratios are divided by palm length |
| Joint angles | **Used narrowly** (fist veto) | Fixes the camera-pointing undo with low risk. Replacing all finger detection needs real recordings |
| Gesture state management | **Done, minimal** | Interrupt, arm and latch states; no rewrite |
| Temporal confirmation / debouncing | Kept | 3-of-5 vote and 2-frame pinch debounce retained. Still frame-based |
| Tracking-loss recovery | **Done** for gesture state | Camera restart after unplug is not implemented |
| One Euro filter | Kept, untuned | Tuning needs real jitter data |
| Adaptive pinch thresholds | Not done | No data to show benefit; risk of bad calibration |
| Gesture confidence scores | Not done | Nothing consumes them yet |
| Finger-extension hysteresis | Not done | Flicker was seen synthetically, but the vote filters it; measure first |
| 3D pinch distance | Not done | Depth noise could make pinch worse; needs recordings |

## 9. Remaining limitations

- No real-webcam validation. New thresholds (`stallMs` 250, `stepCarry` 0.5, `thumbTuckMax` 0.5, `straightDeg` 150, `minPalm` 0.02) are **untuned starting values**.
- The fist rule depends on MediaPipe depth estimates, which may be noisy. Real fists could be rejected.
- Pinch is still 2D and can fire when thumb and index only overlap on screen.
- Pinch with the other fingers curled may still be rejected (`fistReach`).
- The selection may drift while the index moves into a pinch (not reproduced).
- A deliberate fist while an options panel is open still closes it **and** undoes the previous edit (`editor.js`). Changing this alters behaviour, so it needs your decision.
- Camera unplug or track end is not recovered automatically. Pending gestures are cancelled.
- Identical landmarks delivered with new video timestamps are not detected as stale.
- One hand only; no left-hand verification.
- Inference runs on the main thread.

## 10. Webcam testing checklist

### Setup
```powershell
cd "<projects folder>\GestureWrite"
.\venv\Scripts\python.exe app.py
```
Open the printed address in Chrome and press `Ctrl+F5`. The top-right label shows the detected gesture and FPS.

To compare with the old version (the backup has no `venv`, so reuse this one):
```powershell
cd "<projects folder>\GestureWrite_backup_pre_phase1"
..\GestureWrite\venv\Scripts\python.exe app.py --port 5001
```
Use one tab at a time. Plug in the charger and close other apps.

### A. Gestures (baseline: even light, about 60 cm). 20 attempts each

| # | Action | Expected | Old pass /20 | New pass /20 |
|---|---|---|---|---|
| A1 | Make an edit, hold thumbs-up 3 s | No undo; label `HAND` | | |
| A2 | Thumbs-down and sideways thumb, 3 s | No undo | | |
| A3 | Fist, thumb across fingers, hold 1.5 s | One undo | | |
| A4 | Fist, thumb alongside the index | Note whether it undoes | | |
| A5 | Point index at the camera, 3 s | No undo | | |
| A6 | Open palm with panel open | Panel closes | | |
| A7 | Two fingers, hold 3 s | One mode switch | | |
| A8 | Pinch, other fingers relaxed | Panel opens | | |
| A9 | Pinch, other fingers curled | Panel opens | | |
| A10 | Release, pinch and hold 1 s | Applies once | | |
| A11 | Short pinch (under 0.5 s) | Nothing applied | | |

### B. Pointing

| # | Action | Expected | Old | New |
|---|---|---|---|---|
| B1 | Move very slowly across the frame | Selection follows | | |
| B2 | Hold still 30 s | No movement (count steps) | | |
| B3 | Normal speed to a target word, 20 targets | Count successes and seconds | | |
| B4 | Fast flick, stop suddenly | No more than one step after stopping | | |
| B5 | Slow reverse direction | Steps backwards | | |
| B6 | Rest the hand in a pointing pose 30 s | Note any drift | | |

### C. Tracking loss

| # | Action | Expected | Old | New |
|---|---|---|---|---|
| C1 | Start a pinch-hold, leave view halfway, return pinching | Nothing applied until release and re-pinch | | |
| C2 | Same with a fist | No undo until fingers open | | |
| C3 | Switch tab mid-hold, return | Nothing fires | | |
| C4 | Cover the lens mid-hold | Nothing fires | | |
| C5 | Leave on the left, return on the right pointing | Selection does not jump | | |
| C6 | Bring a fist or pinch into view | Nothing fires | | |
| C7 | Hold pinch 20 times in good light | **Count unexplained cancellations** (trade-off 1) | | |

### D. Conditions
Repeat A1, A3, A10, B1 and B2 (10 attempts each) under:

| Condition | A1 false undos | A3 /10 | A10 /10 | B1 ok? | B2 steps | FPS |
|---|---|---|---|---|---|---|
| Bright, even | | | | | | |
| Dim | | | | | | |
| Backlit (window behind) | | | | | | |
| Side light | | | | | | |
| 30 cm | | | | | | |
| 100 cm | | | | | | |
| Cluttered background | | | | | | |
| Left hand | | | | | | |

### E. False actions
Use the computer normally in view for 5 minutes (talk with hands, drink, touch face). Count every unintended action, old and new.

### If something fails (`CONFIG` in `static/js/gestures.js`, change one at a time)

| Symptom | Try |
|---|---|
| Real fist not recognized | `thumbTuckMax` 0.6, then 0.7; if still failing, `straightDeg` 165 |
| Thumbs-up undoes | `thumbTuckMax` 0.4 |
| Holds keep cancelling with a steady hand | Report counts; a grace period is needed. Raise `stallMs` only if FPS is very low |
| Selection drifts or jitters | Raise `stepX`/`stepY` in `editor.js` `context()` |
| Fast pointing feels slow | `stepCarry` 0.8 (keep below 1) |

Run `node --test regression.mjs` after any change.

## 11. Recommended next step

Run sections A-C. Then add a landmark recorder so that future changes can be compared on your own hand data.
