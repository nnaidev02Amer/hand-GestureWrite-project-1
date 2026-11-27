# GestureWrite Phase 7: Application Features

Date: 2026-11-27. Checkpoint after: `GestureWrite_checkpoints\07_features`.

**Evidence level:** unit tests and headless browser checks with a stand-in detector.

## 1. Evaluation

| Feature | Decision |
|---|---|
| Assign actions to gestures; enable or disable | **Done** for two fingers, open palm, fist, thumbs-up; pinch can be turned off. Pointing and pinch stay fixed because they drive editing |
| Durations and sensitivity | Done (Phase 4 sliders) |
| "Fist only closes options" | **Done**, off by default so existing behaviour is unchanged |
| Keyboard precision | **Done:** `1` `2` `3` choose mode, `Home` `End` jump |
| Keep document and undo history across reload | **Done**, opt-in, off by default |
| Gesture instructions and camera troubleshooting | **Done** in Settings; on-screen legend follows your mapping |
| Match percentage and "open your hand first" | **Done** |
| Tracking diagnostics | **Done**, off by default |
| Text engine predictability | **Done**: three bugs fixed (below) |
| External AI rewriting service | **Not added.** It would need a key and network access and send your text away. The app stays offline |
| Larger synonym lexicon | Not added; needs careful manual review |
| Finer selection (ranges, multi-word) | Not added; changes the interaction model |

The text engine remains **rule-based, not a language model**. When no rule applies it says `NO CHANGE`.

## 2. Text engine fixes (`textengine/engine.py`)

| Problem | Before | After |
|---|---|---|
| Curly apostrophes (pasted from word processors) | `I can’t go there.` unchanged | `I cannot go there.` |
| All capitals | `I CAN'T GO.` → `I Cannot GO.` | `I CANNOT GO.` |
| Expanding twice | Second summary, "…center on addition and datasets." | Summary added once; transition words excluded |

Some words still have no suggestions (for example "goes", "studies").

## 3. Privacy

Settings and, only if you enable it, the document text and history are stored in this browser's `localStorage`, unencrypted. Turning the option off deletes the stored document. Limit: about 1 MB; older history is dropped first, and you are told if a document is too large.

## 4. Test results

| Suite | Result |
|---|---|
| `editing.mjs` (new) | 7 pass |
| `features.e2e.mjs` (new) | 9 pass |
| Python (4 new tests) | 20 pass |
| All other unit suites | benchmark 4, calibration 13, gestures 42, regression 49, states 24, tracking 10, integration 21: all pass |
| `calibration.e2e` / `tracking.e2e` | 8 / 6 pass |

**Failure found and fixed:** the first `features.e2e` run showed that turning saving off did not delete the stored document, because two modules shared one settings object.
