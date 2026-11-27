# GestureWrite – Hand Gesture Controlled Text Editor

Edit text with your hand. GestureWrite is a browser-based editor that reads your webcam, tracks 21 hand landmarks with MediaPipe, and lets you select words, sentences and paragraphs and rewrite them with gestures. Mouse and keyboard always work too.

> **Based on [tubakhxn/GestureWrite](https://github.com/tubakhxn/GestureWrite) by Tuba Khan (MIT License).** The original editor, hand control concept and text engine come from that project. This repository adds the Phase 1–8 improvements described below. See [Author and credits](#author-and-credits).

## Contents

[Overview](#overview) · [Problem](#problem-statement) · [Objectives](#objectives) · [Features](#key-features) · [Technology](#technology-stack) · [Architecture](#system-architecture-and-workflow) · [Recognition](#hand-tracking-and-gesture-recognition) · [Gestures](#supported-gestures) · [Phases](#development-phases) · [Calibration](#adaptive-calibration) · [Installation](#installation-requirements) · [Setup](#windows-installation) · [Running](#running-the-application) · [Usage](#usage) · [Remapping](#gesture-customization) · [Saving](#document-saving) · [Testing](#testing-and-validation) · [Performance](#performance-and-limitations) · [Troubleshooting](#troubleshooting) · [Structure](#project-structure) · [Roadmap](#future-improvements) · [Credits](#author-and-credits) · [License](#license)

## Overview

- Browse a document **word by word, sentence by sentence or paragraph by paragraph**.
- **Pinch** a word to see alternatives, choose one, and apply it.
- Rewrite a sentence in five tones, or reshape a paragraph in five ways.
- Everything runs on your computer. No API keys and no paid services.
- Text changes come from a **rule-based engine, not a language model**. When no rule applies it reports `NO CHANGE`.

## Problem statement

Controlling an editor with hand gestures is easy to demonstrate but hard to make dependable. In the original version, code review and synthetic tests showed that:

- a thumbs-up could trigger Undo;
- a half-finished pinch or fist could complete after the hand was lost or frames stalled;
- the selection kept moving after the hand stopped, while slow movements were ignored;
- a disconnected camera was not recovered;
- all users shared fixed thresholds with no way to adjust them.

## Objectives

1. Prevent accidental edits.
2. Distinguish similar gestures more reliably.
3. Recover safely from tracking and camera problems.
4. Adapt to different hands and preferences.
5. Keep the page responsive on an ordinary 8 GB laptop.
6. Preserve every original editing feature and offline operation.
7. Back changes with repeatable tests and state clearly what has not been measured.

## Key features

| Area | Features |
|---|---|
| Gestures | Point, pinch, hold pinch, two fingers, open palm, fist, thumbs-up |
| Safety | Hold timers cancel on tracking loss; destructive gestures need a release first; confidence and cooldown checks |
| Editing | Word alternatives; sentence tones (Professional, Friendly, Formal, Concise, Conversational); paragraph operations (Shorten, Expand, Simplify language, Improve clarity, Rewrite professionally); Undo, Redo, Reset |
| Documents | Three sample documents, paste or open your own text, save as `.txt`, optional saving in the browser |
| Personalisation | Hand calibration, pointer speed, hold duration, gesture remapping |
| Tracking | Skeleton overlay, gesture name, match percentage, FPS, light and distance hints, optional diagnostics, automatic camera reconnect |
| Accessibility | Full keyboard and mouse control, reduced-motion support |
| Measurement | Built-in landmark recorder and benchmark script |

## Technology stack

| Part | Technology |
|---|---|
| Hand tracking | MediaPipe Tasks Vision **0.10.35**, Hand Landmarker (float16), running in the browser |
| Front end | HTML, CSS, JavaScript ES modules, Canvas 2D, Web Worker |
| Back end | Python, Flask (`flask>=2.2`) |
| Storage | Browser `localStorage` |
| Tests | Python `unittest`, Node.js test runner, `jsdom`, `puppeteer-core` |

No build step. Python MediaPipe and OpenCV are not used.

## System architecture and workflow

```
Webcam (640x480)
   │
   ▼
main.js ── frame ──► inference.worker.js (MediaPipe)     fallback: runs on the page
   ◄── 21 landmarks ──┘
   │
   ▼
gestures.js  measure hand → classify pose → vote → move pointer
hold.js      idle → holding → fired; one action per hold
   │ events
   ▼
editor.js  selection and edits ──► Flask API ──► textengine/ (rules)
   │
   ▼
Skeleton overlay, gesture status, document
```

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Status and whether the model is present |
| `GET /api/documents` | Sample documents |
| `POST /api/synonyms` | Word alternatives |
| `POST /api/sentence`, `/api/sentence/all` | Sentence rewrites |
| `POST /api/paragraph`, `/api/paragraph/all` | Paragraph rewrites |

## Hand tracking and gesture recognition

MediaPipe returns 21 points per hand. GestureWrite tracks **one hand** and classifies it with geometric rules (no custom-trained classifier). Defaults:

| Measurement | Rule |
|---|---|
| Palm size | Longer of wrist→middle knuckle and index→pinky knuckle; used to normalise distances |
| Finger extended | Fingertip farther from the wrist than the middle joint and knuckle, with hysteresis |
| Open palm | Four fingers extended, each bend angle at least 130° |
| Fist | Four fingers curled, thumb within 0.5 palm lengths of a knuckle, no finger straighter than 150° |
| Thumbs up | Four fingers curled, thumb straight, raised and away from the knuckles |
| Pinch | Thumb–index gap below 0.25 (0.20 for a flat open hand), depth check below 0.6; release at 0.40 |
| Confirmation | Pose in 3 of the last 5 frames; pinch change in 2 frames |
| Pointer | One Euro filter on the index tip; moves only while clearly pointing |
| Interruption | Missing or invalid frame, a gap over 250 ms, or a sudden wrist jump cancels pending gestures |

Source: [`static/js/gestures.js`](static/js/gestures.js) (`CONFIG`) and [`static/js/hold.js`](static/js/hold.js).

## Supported gestures

| Gesture | Default action | Hold time | Remappable |
|---|---|---|---|
| Point and move | Move the selection | – | No |
| Pinch | Open edit options | – (180 ms if all fingers are curled) | Can be disabled |
| Point left/right or up/down while options are open | Choose an option | – | No |
| Release, then pinch and hold | Apply the option | 650 ms | Can be disabled with pinch |
| Two fingers | Switch word → sentence → paragraph | 350 ms | Yes |
| Open palm | Close options | 250 ms | Yes |
| Fist (thumb across fingers) | Undo (also closes open options) | 800 ms | Yes |
| Thumbs up | **Nothing** (recognised, unassigned) | 350 ms, or 800 ms if mapped to Undo/Redo | Yes |

Safety behaviour:
- After your hand leaves the view, **open it** before a fist or pinch counts again.
- Undo and Redo require the gesture to be released first.
- One held gesture performs one action.

## Development phases

| Phase | Focus | Implemented |
|---|---|---|
| 1 | Safety fixes | Thumbs-up no longer undoes; tracking loss and stalls cancel holds; no trailing cursor movement; slow pointing works |
| 2 | Accuracy | Finger hysteresis, bend checks, thumbs-up class, stricter pinch, confidence score |
| 3 | Tracking | Camera reconnect, detector error handling, hand-jump protection, light and distance hints |
| 4 | Calibration | Five-step calibration, local settings, sensitivity |
| 5 | State management | Hold state machine, conflict rules, no selection drift while changing gesture |
| 6 | Performance | Hand model moved to a Web Worker with fallback |
| 7 | Features | Remapping, extra keyboard keys, optional document saving, guide, diagnostics, text-engine fixes |
| 8 | Delivery | Functional tests, recorder and benchmark, redesigned interface |

Detailed reports: [`docs/reports/`](docs/reports/).

## Adaptive calibration

1. Open **Settings → Calibrate**. Gestures cannot edit the document while Settings is open.
2. Follow five poses (about 25–30 seconds): **open hand, pinch, fist, thumbs up, point and hold still**.
3. Each step has a short get-ready period before recording.

Thresholds are placed between your own measurements and limited to safe ranges. If two poses cannot be told apart, that setting keeps its default and you are told. Results are saved in the browser. Use **Recalibrate** or **Restore defaults** at any time.

## Installation requirements

- Windows 10 or 11 (developed on Windows 11)
- Python 3.9 or newer (tested with 3.14.6)
- Google Chrome (tested). Microsoft Edge is expected to work but has not been tested
- A webcam
- Git, to clone
- Optional, for JavaScript tests: Node.js (tested with 24)

The MediaPipe runtime (`static/vendor/`) and hand model (`static/models/`) are included, so hand tracking works offline after installing Flask. If the model file is missing, `app.py` downloads it from Google on first start.

## Windows installation

```powershell
git clone https://github.com/nnaidev02Amer/hand-GestureWrite-project-1.git
cd hand-GestureWrite-project-1
```

### Dependencies and setup

A virtual environment is recommended:

```powershell
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
```

Check the setup:

```powershell
.\venv\Scripts\python.exe app.py --check
```

## Running the application

**Option 1:** double-click **`run.bat`**. It uses `venv` if present (otherwise your installed Python), installs Flask if missing, starts the server and opens your default browser.

**Option 2:**

```powershell
.\venv\Scripts\python.exe app.py
```

Options: `--port 5050`, `--no-browser`, `--check`.

### Open the application

Go to **http://127.0.0.1:5000** in Chrome or Edge and allow camera access. If port 5000 is busy, the app uses the next free port and prints the address. Stop it with `Ctrl+C` or by closing the console window.

Do not open the HTML file directly: the camera requires the local server.

## Usage

1. Wait for the camera panel to show your hand and a gesture name.
2. Run calibration once (recommended).
3. **Point** with your index finger to move the highlight.
4. Hold **two fingers** to switch between word, sentence and paragraph.
5. **Pinch** to open options.
6. Release, point to choose, then **pinch and hold** to apply.
7. Use an **open palm** to close options, or hold a **fist** to undo.

Sit about 40–70 cm from the camera with light on your face and hand.

### Toolbar

Choose a sample document, **Undo**, **Redo**, **Reset**, **Paste text** (or open a text file; separate paragraphs with a blank line), and **Save** as `.txt`.

### Keyboard

| Key | Action |
|---|---|
| Arrow keys | Move selection or option |
| `Tab` | Next mode |
| `1` / `2` / `3` | Word / sentence / paragraph |
| `Home` / `End` | First / last item |
| `Enter` | Open options / apply |
| `Esc` | Back |
| `Ctrl+Z` | Undo |
| `Ctrl+Y` or `Ctrl+Shift+Z` | Redo |

### Mouse

Click to select, double-click to open options, click an option to highlight it and again to apply.

## Gesture customization

In **Settings**:

- Assign **Two fingers, Open palm, Fist, Thumbs up** to: Do nothing, Switch mode, Close options, Undo or Redo.
- Turn pinch on or off.
- **With options open, a fist only closes them** (off by default).
- **Pointer speed** 0.5–2.0×.
- **Hold duration** 0.7–2.0×.

The on-screen gesture guide updates to match.

## Document saving

- **Save** downloads the current text as a `.txt` file.
- **Settings → Remember my document and undo history in this browser** is off by default. When on, text and history survive a reload (about 1 MB maximum; older history is dropped first). Turning it off deletes the stored copy.
- Stored data is unencrypted and specific to one browser and address, including the port.

## Testing and validation

Three kinds of evidence exist. **They are not equivalent.**

| Kind | What it shows | Status |
|---|---|---|
| Automated tests with synthetic hands | Rule, timing and application logic | Done |
| Real MediaPipe model on official sample photographs | The pipeline reads a few still images correctly | Done (thumbs up, pointing, two fingers through the full app) |
| **Real webcam accuracy** | How reliably your gestures are recognised | **Not yet independently measured** |

No accuracy percentage is claimed. Several thresholds were chosen using the sample photos, so photo tests show consistency, not accuracy on new hands. No real photo of a fist or true pinch was tested.

### Run the tests

```powershell
# Python text engine (20 tests)
.\venv\Scripts\python.exe -m unittest discover -s tests

# JavaScript unit tests (149 tests, no install needed)
cd tests\js
node --test regression.mjs gestures.mjs states.mjs tracking.mjs calibration.mjs editing.mjs benchmark.mjs

# Integration (21 checks): start the app first, in another window
npm install
node integration.mjs http://127.0.0.1:5000

# Browser tests (need the app running and Google Chrome)
cd ..\browser
npm install
node functional.e2e.mjs http://127.0.0.1:5000
```

Other browser suites in `tests\browser`: `features`, `calibration`, `tracking`, `model`, `recording` (about 3 minutes) and `photo`. Set the `CHROME` environment variable if Chrome is installed elsewhere. `photo.e2e.mjs` also needs MediaPipe sample photos (not included): `node photo.e2e.mjs <url> <photo folder>`. Browser tests other than `model` and `photo` replace the hand detector with a stand-in.

### Measure real accuracy

1. **Settings → Record test data**, note the conditions, and follow the prompts (about 3 minutes). Only landmark numbers are saved, to your Downloads folder.
2. Score the recording:

```powershell
cd tests\benchmark
node benchmark.mjs "$env:USERPROFILE\Downloads\<recording-file>.json"
```

It reports accuracy, precision, recall, F1, false positive and negative rates, unwanted actions per minute, label flicker and hand dropout. To compare with another version of the engine, add `--engine name=path\to\gestures.js`. Do not commit recordings of other people without their consent.

## Performance and limitations

### Observations

Headless Chrome 158 on an Intel i5-8265U with 7.9 GB RAM, simulated camera with **no hand in view**, 3 runs each. Median values:

| Metric | Original | This version |
|---|---|---|
| Processed FPS | 28.9 | 27.3 |
| Page-thread delay | 53.0 ms | 0.8 ms |
| CPU (whole machine) | 11.1 % | 9.9 % |
| Chrome memory (working set) | 778 MB | 812 MB |

- Page responsiveness improved in every benchmark round.
- **No dependable frame-rate gain.** An earlier round measured an increase that the final round did not reproduce.
- One run used considerably more memory (about 1.15 GB); the cause is unknown.
- Results on a real webcam and visible browser window may differ.

### Known limitations

- Real webcam accuracy is unmeasured and thresholds are not tuned to many users.
- One hand only; left and right hands are not distinguished.
- One dropped frame cancels a hold, which may feel strict.
- Gestures stop working below about 4 processed frames per second.
- A pinch with straight fingers needs the tips almost touching.
- A fist with the thumb held out may not undo until calibrated.
- A slowly drifting pointing hand moves the selection.
- A camera that freezes without reporting an error is not reopened.
- The text engine has a limited vocabulary and can produce awkward rewrites.
- `app.py` uses Flask's development server, bound to this computer only.

## Troubleshooting

| Problem | Solution |
|---|---|
| Camera blocked | Click the camera icon in the address bar, allow access, press **Retry camera** |
| Camera busy | Close Teams, Zoom, Camera, OBS and other tabs of this page |
| No camera | Check Windows **Settings → Privacy & security → Camera**, including desktop app access |
| `TOO DARK`, `MOVE CLOSER`, `MOVE BACK` | Improve front lighting; sit 40–70 cm away |
| Pinch or fist unreliable | Calibrate; enable **Show tracking diagnostics** |
| Worse after calibration | **Restore defaults** |
| "open your hand first" | Show an open or pointing hand, then repeat the gesture |
| Slow tracking | Close other apps, plug in the charger; compare with `http://127.0.0.1:5000/?inference=main` |
| Hand tracking will not start | Hard refresh (`Ctrl+F5`); if the model is damaged, delete `static\models\hand_landmarker.task` and restart |
| Old interface appears | Hard refresh (`Ctrl+F5`) |
| Settings missing | The app may be on a different port because 5000 was busy |

## Project structure

```
├── app.py                  Flask server
├── documents.py            Sample documents
├── run.bat                 Windows launcher
├── requirements.txt
├── textengine/             Rule-based text engine
├── static/                 The application served to the browser
│   ├── index.html
│   ├── css/style.css
│   ├── js/
│   │   ├── main.js                 camera, frame loop, drawing
│   │   ├── landmarker.js           model creation
│   │   ├── inference.worker.js     background inference
│   │   ├── gestures.js, hold.js    recognition and actions
│   │   ├── tracking.js             camera recovery, hints
│   │   ├── calibration.js, settings.js, panel.js
│   │   ├── editor.js, core.js      editing
│   │   └── session.js, guide.js, recorder.js
│   ├── models/             MediaPipe hand model
│   └── vendor/             MediaPipe web runtime
├── tests/
│   ├── test_engine.py
│   ├── js/                 unit and integration tests
│   ├── browser/            browser tests
│   ├── benchmark/          recording scorer
│   └── fixtures/           landmarks from sample photos
├── docs/reports/           Phase reports
├── index.html, css/, js/   Original upstream front end, kept for reference (not served)
├── RUN_INSTRUCTIONS.md
├── THIRD_PARTY_NOTICES.md
└── LICENSE
```

## Future improvements

1. Record real webcam data and publish measured accuracy.
2. Tune only the thresholds that data shows to be wrong.
3. Add a short grace period for single dropped frames if holds cancel too often.
4. Make voting windows time-based for slower machines.
5. Consider a small trained classifier only if rules cannot separate specific gestures.
6. Test Microsoft Edge, left-handed use and a wider range of users.
7. Extend the synonym and rewrite rules.

## Author and credits

- **This repository:** [nnaidev02Amer](https://github.com/nnaidev02Amer) – https://github.com/nnaidev02Amer/hand-GestureWrite-project-1. Phase 1–8 improvements were developed with AI assistance (Claude Code).
- **Original project:** [tubakhxn/GestureWrite](https://github.com/tubakhxn/GestureWrite) by **Tuba Khan**. Its commit history and `dev/creator` file headers are preserved.
- **Hand tracking:** Google [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker).

## License

[MIT License](LICENSE), Copyright (c) 2026 Tuba Khan. Keep this notice in copies of the software.

The bundled MediaPipe files are third-party software under the Apache License 2.0. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
