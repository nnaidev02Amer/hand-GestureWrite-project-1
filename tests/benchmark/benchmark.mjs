// Compare gesture engines on your own recordings.
//
//   node benchmark.mjs recording.json [more.json ...]
//
// By default the current engine is compared with the original backup if it is next to the
// project. Add engines with:  --engine name=path/to/gestures.js
// Recordings come from Settings > Record test data. The original engine has no THUMBS_UP
// class, so it scores zero recall there; read the other classes and the false actions.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { report, score } from "./score.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), files = [], engines = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--engine") {
    const [name, p] = args[++i].split("=");
    engines.push([name, path.resolve(p)]);
  } else files.push(args[i]);
}
if (!files.length) {
  console.log("usage: node benchmark.mjs recording.json [--engine name=path]");
  process.exit(1);
}
if (!engines.length) {
  const original = path.resolve(here, "../../../GestureWrite_backup_pre_phase1/static/js/gestures.js");
  if (fs.existsSync(original)) engines.push(["original", original]);
  engines.push(["current", path.resolve(here, "../../static/js/gestures.js")]);
}
for (const file of files) {
  const recording = JSON.parse(fs.readFileSync(file, "utf8"));
  console.log(`\n##### ${path.basename(file)} (${recording.frames.length} frames, ${recording.created})`);
  for (const [name, p] of engines) {
    const { GestureEngine } = await import(pathToFileURL(p).href);
    console.log(report(name, score(recording, GestureEngine)));
  }
}
