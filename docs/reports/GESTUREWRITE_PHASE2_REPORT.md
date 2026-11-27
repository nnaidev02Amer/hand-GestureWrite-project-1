# GestureWrite Phase 2: Gesture Accuracy

Date: 2026-11-27. Checkpoint before: `GestureWrite_checkpoints\00_phase1`. Checkpoint after: `GestureWrite_checkpoints\02_accuracy`.

**Evidence level:** synthetic landmarks, plus the real MediaPipe model run on 5 official sample photos and altered copies (34 images with a detected hand). **No webcam accuracy was measured.**

## 1. What the real-model photos showed

HandLandmarker was run on MediaPipe's sample photos (original, mirrored, rotated ±25°, smaller, dimmed, brightened, blurred).

| Measurement | Result | Consequence |
|---|---|---|
| Tip/PIP distance ratio from wrist | extended ≥ 1.17, curled ≤ 0.81 | Clean separation. Kept as the primary finger test |
| Middle-joint angle | extended 138-177°, curled 20-148° | Ranges overlap. Angles used only as extra vetoes |
| Thumb to knuckle gap | pointing 0.16-0.25, thumbs up/down 0.63-0.72 | Phase 1 threshold 0.5 sits between them |
| Thumb to index gap, **open** hands | 0.27-0.53 | Close to the old pinch trigger (0.30) and mostly below the old release level (0.48) |

The last row exposed a problem in Phase 1: arming required a gap of 0.48, so a person whose relaxed hand sits near 0.4 could never arm a pinch.

## 2. Changes (`static/js/gestures.js`)

| Requirement | Implementation |
|---|---|
| Normalized distances | Palm size = longer of wrist→middle knuckle and index→pinky knuckle |
| Joint angles | Middle-joint angle per finger; open palm requires all ≥ 130°; fist rejects any > 150° |
| Pinch thresholds | Trigger 0.25 (was 0.30); **0.20 when the hand is flat and open**; release and arm 0.40 (was 0.48); depth gap < 0.6 |
| Thumb classification | Tucked, or raised (`THUMBS_UP`: curled fingers, thumb away, straight, pointing up) |
| Extension / flexion | Hysteresis: stricter to become extended than to stay extended |
| Confidence | 0-1 margin from the nearest boundary, smoothed; Undo needs ≥ 0.4 |
| Temporal confirmation | Existing 3-of-5 vote, 2-frame pinch debounce and hold timers kept. See Phase 5 |

`THUMBS_UP` is shown as a label. It triggers nothing by default. "Adaptive" thresholds here means adapting to hand shape (flat vs bent); per-user adaptation is Phase 4. Nothing adapts silently during use.

`main.js`: one label added.

## 3. Test results

| Suite | Result |
|---|---|
| `gestures.mjs` (new, 42) | **42 pass**. Same tests on the Phase 1 engine: 30 pass, 12 fail |
| `regression.mjs` (49) | 49 pass |
| `integration.mjs` | 21 pass |
| Python (16) | 16 pass |

The 12 Phase 1 failures: thumbs-up label (5, new feature), confidence (1, new), half-closed palm (1), threshold flicker (1), accidental open-hand pinch (1), relaxed-gap arming (1), depth-overlap pinch (1), a real-photo landmark set causing an action (1).

## 4. Limitations

- **Thresholds were chosen using the same photos they are tested on.** The photo tests show consistency, not accuracy on new hands.
- No real photo of a fist or of a true pinch was available. Both are verified only synthetically. The assumption that a real pinch measures under 0.25 (0.20 with a flat hand) must be checked on your webcam.
- A pinch with straight fingers now needs the tips nearly touching.
- One sample was excluded: for the mirrored victory photo the model itself returned a curled middle finger.
- The model found no hand in many altered thumbs-down copies; that is a detector limit.

## 5. Webcam checks

1. Pinch 20 times with other fingers relaxed, 20 with them straight. Count misses.
2. Hold a relaxed open hand 30 s. Count unwanted panels.
3. Half-close your hand: label should not be `OPEN PALM`.
4. Thumbs-up: label `THUMBS UP`, no undo.
