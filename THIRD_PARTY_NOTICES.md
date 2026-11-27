# Third-party notices

## Original project

GestureWrite is based on [tubakhxn/GestureWrite](https://github.com/tubakhxn/GestureWrite), Copyright (c) 2026 Tuba Khan, MIT License. See [LICENSE](LICENSE).

## MediaPipe (bundled, unmodified)

| Files | Source | License |
|---|---|---|
| `static/vendor/vision_bundle.mjs`, `static/vendor/wasm/` | npm package [`@mediapipe/tasks-vision`](https://www.npmjs.com/package/@mediapipe/tasks-vision) 0.10.35, Google | Apache License 2.0 |
| `static/models/hand_landmarker.task` | [Google MediaPipe model storage](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) | Distributed by Google for MediaPipe Hand Landmarker; see the [model documentation](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) for its terms |

A copy of the Apache License 2.0 is in [`licenses/Apache-2.0.txt`](licenses/Apache-2.0.txt).

## Test fixture

`tests/fixtures/photo_landmarks.json` contains landmark coordinates computed from Google's public MediaPipe sample photographs. The photographs themselves are not included.
