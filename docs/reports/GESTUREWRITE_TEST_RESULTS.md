# GestureWrite Phase 1 Test Results

Date: 2026-11-27. Machine: Windows 11, Intel i5-8265U, 7.9 GB RAM, Intel UHD 620. Node 24.19.0, Python 3.14.6, Chrome 158 (headless).

**What these results mean:** all hand data is synthetic. The results verify rule and timing logic. They are **not** webcam accuracy measurements.

"Before" = `GestureWrite_backup_pre_phase1`. "After" = current `GestureWrite`.

## 1. Test suites

| Suite | Before | After |
|---|---|---|
| Regression (`tests/js/regression.mjs`, new) | 16 pass / 33 fail of 49 | **49 pass / 0 fail** |
| Integration, original version | 21 / 21 | Fails at "panel opened" (expected, see report section 7) |
| Integration, updated version | 21 / 21 | **21 / 21** |
| Python (`tests/test_engine.py`) | 16 / 16 | **16 / 16** (Python code unchanged) |

The regression tests were first run when there were 47 of them (before: 15 pass, 32 fail). Two "wobbling fist" tests were added during development.

## 2. Regression results by group

| Group | Tests | Before pass | After pass |
|---|---|---|---|
| Thumbs-up, thumb-out and camera-pointing undo protection | 4 | 0 | 4 |
| Fist hold behaviour | 3 | 2 | 3 |
| Open palm, two fingers, pinch | 4 | 4 | 4 |
| Slow pointing | 4 | 0 | 4 |
| Still-hand jitter | 2 | 2 | 2 |
| Fast, moderate, reverse pointing | 3 | 2 | 3 |
| Loss during pinch / fist (1, 5, 14, 40 frames) | 8 | 0 | 8 |
| Entry as fist or pinch, reappearance | 3 | 0 | 3 |
| Repeated activation and recovery | 4 | 4 | 4 |
| Wobbling fist on entry | 1 | 0 | 1 |
| Invalid landmarks | 8 | 0 | 8 |
| Stale frames and timestamps | 4 | 1 | 4 |
| 10 fps operation | 1 | 1 | 1 |
| **Total** | **49** | **16** | **49** |

Some "before" failures include assertions about new behaviour (for example, recognition resuming after an invalid frame), so the count is not a count of separate bugs.

## 3. Before/after on identical synthetic input (33 ms frames)

| Scenario | Before | After |
|---|---|---|
| Thumbs-up held 3 s: undos | 1 | 0 |
| Fist ~0.5 s, 0.46 s loss, 1 frame: undos | 1 | 0 |
| Pinch ~0.3 s, 0.46 s loss, 1 frame: applies | 1 | 0 |
| 3 pinch frames, 5 s stall, 1 frame: applies | 1 | 0 |
| Flick 0.4 widths in 5 frames: steps during / after stop | 2 / 7 | 2 / 0 |
| Last step after stopping | 924 ms | none |
| Reappear 0.4 widths away: steps within 1 s | 8 | 0 |
| Pinch-open latency | 66 ms | 66 ms |
| Fist-to-undo latency | 924 ms | 924 ms |

### Pointing: 0.4 frame widths of travel (travel / step size = 10)

| Speed per frame | Before steps | After steps |
|---|---|---|
| 0.0005 | 0 | 9 |
| 0.0008 | 0 | 9 |
| 0.0011 | 0 | 10 |
| 0.0016 | 9 | 9 |
| 0.004 | 9 | 9 |
| 0.008 | 9 | 9 |
| 0.02 | 9 | **6** (fewer, intentional trade-off) |

### Still hand for 60 s with uniform noise

| Noise amplitude | Before steps | After steps |
|---|---|---|
| ±0.002 | 0 | 0 |
| ±0.006 | 0 | 0 |
| ±0.012 | 0 | 0 |
| ±0.02 | 0 | 0 |

Real jitter is correlated and differs from uniform noise; check on the webcam.

## 4. Headless browser run (real `main.js`, stand-in hand detector, fake camera)

The real app was served and driven in Chrome. Only the MediaPipe bundle was replaced, so synthetic hands could be injected.

| Step | Before | After |
|---|---|---|
| Thumbs-up shown 2 s after an edit | Label `FIST`, **edit reverted** | Label `HAND`, edit kept |
| Camera video paused 0.45 s into a fist, for 1.2 s | Label stays `FIST` | Label `NO HAND` |
| Video resumed, fist still shown | **Edit reverted** | Edit kept |
| Fresh fist after pointing | Edit undone | Edit undone |
| Page errors | none | none |

A first version of this script left the fist visible while re-applying an edit, which made the last row read "not undone" for the old code. The script was corrected and both versions rerun for the last row.

## 5. Performance

### Gesture engine only (Node, median of 7 runs of 200,000 frames)

| | Per frame |
|---|---|
| Before | 2.26 µs (range 2.21-2.62) |
| After | 4.25 µs (range 4.22-4.90) |

The engine is about 2 µs slower per frame, under 0.01% of a 33 ms frame.

### Real MediaPipe model, headless Chrome, fake camera test pattern (no hand), 150 timed frames

| Delegate | First call | Median | p95 | Max |
|---|---|---|---|---|
| GPU (UHD 620, D3D11) | 14,793 ms | 36.5 ms | 40.5 ms | 42.8 ms |
| CPU | 334 ms | 113.2 ms | 155.4 ms | 680.8 ms |

Full app, real model, no hand, FPS label after about 45 s: **before 22 fps, after 21 fps** (one reading each; not a meaningful difference).

Limits of these numbers:
- Headless Chrome, not your normal browser window.
- No hand in view; cost with a hand may differ.
- Single session. The long first GPU call was observed once in headless mode.
- On CPU, occasional frames above 250 ms would cancel pending holds.
- **CPU usage and RAM were not measured.**

## 6. Not tested

Real webcam, real hands, lighting, distance, real movement speed, multiple users, left hand, camera unplug, tab switching in a normal browser, long sessions. See the checklist in `GESTUREWRITE_PHASE1_REPORT.md` section 10.

## 7. Reproduce

```powershell
cd "<projects folder>\GestureWrite"
.\venv\Scripts\python.exe -m unittest discover -s tests

cd tests\js
node --test regression.mjs

# same regression tests against the old engine
$env:GESTURES = "..\..\..\GestureWrite_backup_pre_phase1\static\js\gestures.js"
node --test regression.mjs
Remove-Item Env:GESTURES

# integration: needs the server running and jsdom
npm install
node integration.mjs http://127.0.0.1:5000
```

`npm install` creates `node_modules` and `package-lock.json` in `tests\js`. During this phase the integration and Python tests ran on a temporary copy, so neither was added to your project. The comparison, timing and browser scripts are in the temporary folder `<temporary folder>`, which cleanup may remove.
