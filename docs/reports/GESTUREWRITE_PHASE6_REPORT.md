# GestureWrite Phase 6: Performance

Date: 2026-11-27. Machine: Windows 11, Intel i5-8265U (8 threads), 7.9 GB RAM, Intel UHD 620. Chrome 158, **headless**, fake camera with **no hand in view**. Checkpoint after: `GestureWrite_checkpoints\06_performance`.

## 1. Change made: inference in a Web Worker

| File | Role |
|---|---|
| `static/js/inference.worker.js` (new) | Runs the hand model off the page thread |
| `static/js/landmarker.js` (new) | Creates the tracker: worker, else page; local model, else Google's copy; GPU, else CPU |
| `static/js/main.js` | One frame in flight; takes a waiting frame as soon as a result arrives; releases camera and model on page close; updates the label only on change; FPS excludes start-up |

`http://127.0.0.1:5000/?inference=main` forces the old on-page path.

### Prototype measurement (model only, 3 runs, 8 s each)

| | Page thread | Worker |
|---|---|---|
| Inference median | 35.4-37.3 ms | 35.6-36.5 ms |
| Round trip median | 35.4-37.3 ms | 36.9-38.2 ms |
| 10 ms timer lateness, median | 23-28.5 ms | 0.8 ms |

## 2. Whole application, original vs current

3 interleaved runs each, 30 s warm-up, 30 s measured. Median (min-max).

| Metric | Original | Current (worker) |
|---|---|---|
| Processed FPS | 32.2 (28.0-32.3) | **39.7 (33.8-39.8)** |
| Page-thread delay, median | 21.2 ms (20.7-54.0) | **0.6 ms (0.6-0.7)** |
| Page-thread delay, p95 | 53.0 ms (51.4-84.3) | **1.7 ms** |
| Long tasks in 30 s | 0 (0-35) | 0 |
| CPU, % of whole machine | 9.6 (8.6-10.9) | 9.9 (9.6-9.9) |
| Chrome working set | 775 MB (723-783) | 807 MB (790-808) |
| Chrome private memory | 468 MB | 487 MB |
| Time to first FPS reading | 7.6 s (7.4-9.3) | 8.1 s (8.0-11.9) |

An earlier round, before the frame-scheduling fix, gave the worker **lower** FPS (28.4 vs 32.1): it waited for the next screen refresh after each result. The page path measured 33.3 FPS in that round (2 runs; the third crashed in the test tool).

**Reading these numbers**
- The clear gain is page responsiveness.
- A laptop webcam usually delivers about 30 frames per second, which caps FPS; the FPS gain may not appear with your camera.
- Cost: about 30 MB more memory.
- The first run of each session is slower (model and shader start-up).

## 3. Other measurements

### Gesture activation delay (synthetic, event after pose change)

| Frame interval | Pinch open | Apply | Two fingers | Palm | Undo | Re-entry → label | Re-entry → pinch open |
|---|---|---|---|---|---|---|---|
| 33 ms, original | 66 | 726 | 462 | 363 | 924 | 33 | 165 |
| 33 ms, current | 66 | 726 | 462 | 363 | 924 | 99 | 165 |
| 50 ms, original | 100 | 750 | 500 | 400 | 950 | 150 | 250 |
| 50 ms, current | 100 | 750 | 500 | 400 | 950 | 150 | 250 |

All in ms. Stability work did not add activation delay. At 33 ms the label after re-entry takes 66 ms longer because history is now cleared on loss. Add about one inference time (~37 ms here) for the real pipeline.

### Camera reconnect (current only; the original does not reconnect)
584, 576, 578, 585, 587 ms (5 trials), of which 500 ms is the deliberate first delay. Simulated disconnect on a fake camera.

### Memory soak (stand-in detector, 4 minutes, 41 gesture cycles)

| Time | JS heap after GC | DOM nodes | Event listeners |
|---|---|---|---|
| 0 s | 1.08 MB | 1232 | 31 |
| 61 s | 1.43 MB | 1438 | 26 |
| 120 s | 1.45 MB | 1438 | 26 |
| 180 s | 1.42 MB | 1438 | 26 |
| 240 s | 1.47 MB | 1438 | 26 |

No growth trend after the first minute. This does not cover worker or GPU memory, or long sessions.

### Editor

| Document | One selection step: median / p95 |
|---|---|
| 250 words | 0.6 / 1.2 ms |
| 2,000 words | 1.8 / 2.3 ms |
| 8,000 words | 3.6 / 6.3 ms |

Cheap enough; the editor was not optimised.

## 4. Evaluated and not changed

| Item | Reason |
|---|---|
| Lower camera resolution | Already 640x480 |
| Skip frames or cap rate | Would add latency; CPU use is about 10% |
| Skeleton drawing | Page-thread delay is already low |
| Duplicate model initialisation | Fixed in Phase 3 |

## 5. Not measured

Real webcam and visible browser window, inference with a hand in view, battery power, GPU load, activation delay as you perceive it. The benchmark ran while the GestureWrite server (and possibly your browser) was open.
