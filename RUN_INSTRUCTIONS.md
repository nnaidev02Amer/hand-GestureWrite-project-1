# GestureWrite on Windows 11: run instructions

Location: `<projects folder>\GestureWrite`
Source: https://github.com/tubakhxn/GestureWrite (commit `93b7b72`)

## Start (already installed)

Double-click `run.bat`, or in PowerShell:

```powershell
cd "<projects folder>\GestureWrite"
.\venv\Scripts\Activate.ps1
python app.py
```

Open http://127.0.0.1:5000 in Chrome or Edge and click **Allow** for the camera.
`run.bat` opens your default browser; if that is not Chrome or Edge, copy the address across.
If port 5000 is busy, the app picks the next free one and prints it.
Stop with `Ctrl+C` or by closing the console window. Options: `--port 5050`, `--no-browser`, `--check`.

## Environment and dependencies

| Item | Version | Where it comes from |
|---|---|---|
| Python | 3.14.6 (virtual environment in `venv\`) | installed on this laptop |
| Flask | 3.1.3 (plus its own dependencies) | `requirements.txt` |
| MediaPipe Tasks Vision (JavaScript) | 0.10.35, Apache-2.0 | npm `@mediapipe/tasks-vision` |
| Hand Landmarker model (float16, 7.8 MB) | downloaded by `app.py` | Google `mediapipe-models` storage |

No Python MediaPipe or OpenCV is needed: hand tracking runs in the browser.

## Fresh installation

```powershell
git clone https://github.com/nnaidev02Amer/hand-GestureWrite-project-1.git
cd hand-GestureWrite-project-1
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe app.py
```

The MediaPipe runtime and hand model are included in the repository.

## Which files are live

The server serves **`static\`**. Edit files there. The root `index.html`, `css\` and `js\` are the
original upstream front end, kept for reference, and are not used at run time.

## Changes from upstream

| File | Change |
|---|---|
| `static\js\gestures.js` | A closed fist was detected as a pinch, so "hold fist to undo" applied an edit instead. A pinch is now ignored when all fingers are curled (`fistReach`). |
| `static\js\main.js` | Paste dialog no longer passes Escape/Enter/arrows to the editor; saved file keeps the opened `.txt` name; sample dropdown clears after pasting so a sample can be reselected; dropdown releases keyboard focus after a choice. |
| `static\index.html` | Empty favicon link (removes a 404). |
| `textengine\lexicon.py` | Formal tone turned "can't really stop" into "cannot highly stop"; now uses "truly" / "particularly". |
| `run.bat` | Uses `venv\Scripts\python.exe` when it exists. |

## Testing

Run from the project folder. Details are in `docs\reports\GESTUREWRITE_FINAL_REPORT.md`.

```powershell
# Python text engine (20 tests)
.\venv\Scripts\python.exe -m unittest discover -s tests

# JavaScript unit tests (no install needed)
cd tests\js
node --test regression.mjs gestures.mjs states.mjs tracking.mjs calibration.mjs editing.mjs benchmark.mjs

# Integration (needs a running server; npm install creates node_modules here)
npm install
node integration.mjs http://127.0.0.1:5000

# Browser tests (need a running server and Google Chrome)
cd ..\browser
npm install
node functional.e2e.mjs http://127.0.0.1:5000
```

All hand data in these tests is synthetic or from still photos. To measure real accuracy,
record yourself with **Settings > Record test data**, then:

```powershell
cd tests\benchmark
node benchmark.mjs "$env:USERPROFILE\Downloads\gesturewrite-recording-....json"
```

### Physical webcam checklist (not yet verified)

Sit about 40-70 cm from the camera, light on your face and hand, plain background, palm facing the camera.
The panel under the camera picture shows what the app currently sees and the frame rate.

| # | Do this | Expected |
|---|---|---|
| 1 | Allow the camera | Mirrored live video, message box disappears |
| 2 | Show one hand | Dots and lines on the hand; label changes from NO HAND |
| 3 | Point with the index finger, move slowly | POINT; highlighted word follows. Holding still does not move it |
| 4 | Show two fingers for half a second | Word, then Sentence, then Paragraph. Wait 1 s between switches |
| 5 | In Word mode, pinch on "important" | Floating alternatives appear |
| 6 | Release, then point left/right | Highlighted option changes |
| 7 | Pinch and hold about 1 s | APPLY ring fills; text changes |
| 8 | Make a fist and hold about 1 s, thumb across the fingers | FIST, UNDO ring, edit reverted |
| 9 | In Sentence mode, pinch; try each tone | Preview shows the rewrite or NO CHANGE |
| 10 | In Paragraph mode, pinch; try each operation | Same |
| 11 | With options open, show an open palm | Options close |
| 12 | Move hand out of view and back | NO HAND, then tracking resumes |

Also try several pinches with the other three fingers relaxed or curled. If a pinch or fist is
unreliable, run **Settings > Calibrate** first.

### Mouse and keyboard

Click selects, double-click opens options, click an option to highlight it and again to apply.
Arrows move, `Tab` changes mode, `Enter` opens/applies, `Esc` goes back, `Ctrl+Z` / `Ctrl+Y` undo/redo.

## Webcam troubleshooting

- **Blocked:** click the camera icon in the address bar, choose Allow, press **Retry camera**.
- **In use:** close Teams, Zoom, Camera, OBS, other Python camera scripts and other tabs of this page.
- **Windows settings:** Settings > Privacy & security > Camera: camera access and desktop app access on.
- **No camera:** Device Manager should show your webcam; check any privacy shutter or camera key.
- **Open `http://127.0.0.1:5000`**, not the HTML file and not a LAN address.
- **Low frame rate on 8 GB RAM:** close other tabs and apps, plug in the charger, use one editor tab,
  and check that browser graphics acceleration is on.
- **"Hand tracking could not start":** hard-refresh with `Ctrl+F5`. If the model download was cut off,
  delete `static\models\hand_landmarker.task` and restart the app.

## Known limitations

- Recognition accuracy has not been measured on real webcam recordings.
- Text edits come from fixed rules and a small word list, not a language model.
- One hand only. Detection depends on lighting, distance and angle.
- Edits are lost on reload unless **Settings > Remember my document** is on.
- Paste/open accepts plain text only; export is TXT only.
- `app.py` uses Flask's development server, bound to this computer only.
