# GestureWrite Phase 5: Gesture State Management

Date: 2026-11-27. Checkpoint after: `GestureWrite_checkpoints\05_states`.

**Evidence level:** synthetic hands only.

## 1. State machine (`static/js/hold.js`, new)

```
idle --pose confirmed--> unarmed (destructive, not yet released)
                    \--> holding --duration reached, allowed--> fired (latched)
any --pose changes--> idle
any --tracking lost / stall / hand jump--> idle, all poses disarmed
```

| Requirement | Rule |
|---|---|
| One hold, one action | Latch until the pose is really released; curled poses need an open finger |
| Destructive actions (undo, redo) | Long hold, plus proof of release first (any pose it is mapped to) |
| Priority | Pinch overrides poses; pointing only moves; one mapped action per pose |
| Confidence threshold | Held actions need smoothed confidence ≥ 0.4 |
| Debounce | 2-frame pinch, 3-of-5 pose vote |
| Cooldown | Per action, plus 300 ms between any action and the next held-gesture action |
| No inherited state | Pose votes are cleared when a pinch ends |
| Curled pinch | A pinch with every finger curled must last 180 ms (it may be a closing fist) |
| Tracking loss | Cancels everything (Phase 1, unchanged) |

## 2. Bug found and fixed

Curling the index finger to form another gesture moved the selection first. The pointer now moves only while the current frame reads as pointing, the index is straighter than 140°, and the thumb is away from it.

Selection steps during a gradual change from pointing (synthetic):

| Change (frames) | Phase 4 | Phase 5 |
|---|---|---|
| to fist (1 / 4 / 10) | 1 / 1 / 0 | 0 / 0 / 0 |
| to thumbs-up (1 / 4 / 10) | 1 / 1 / 0 | 0 / 0 / 0 |
| to pinch (1 / 4 / 10) | 0 / 0 / 0 | 0 / 0 / 0 |

## 3. Temporal classifier: not added

No recorded data shows geometric rules failing in a way a classifier would fix, and a model would add load on this laptop. Revisit if the Phase 8 benchmark on your recordings shows confusions that thresholds cannot remove.

"Adaptive recognition" is provided by calibration (Phase 4). Nothing learns silently during use.

## 4. Test results

| Suite | Result |
|---|---|
| `states.mjs` (new) | 24 pass |
| `calibration` / `gestures` / `regression` / `tracking` | 13 / 42 / 49 / 10 pass |
| Integration / Python | 21 / 16 pass |

The first run of `states.mjs` had 2 failures: one was the pointer bug above, the other a wrong setting inside the test.

## 5. Limitations

- Debounce and voting still count frames, so latency rises when FPS drops.
- The 140° pointing limit is untuned; if pointing with a relaxed, bent index stops moving the selection, lower `pointMoveDeg`.
- A pointing hand with the thumb touching the index no longer moves the selection.

## 6. Webcam checks

1. Point at a word, then make a fist: the selection must stay.
2. Hold a fist 10 s: one undo.
3. Point with a relaxed, slightly bent index: the selection must still follow.
4. Close your hand quickly from open to fist 20 times: no panel should open.
