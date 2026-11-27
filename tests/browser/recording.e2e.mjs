// Full recording run through the application (about 3 minutes), saved to a file and scored.
// The hand is a stand-in, so this checks the benchmarking workflow, not accuracy.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GestureEngine } from "../../static/js/gestures.js";
import { score } from "../benchmark/score.mjs";
import { launch, openApp, check, summary, wait } from "./harness.mjs";

const browser = await launch();
const app = await openApp(browser);
const { page } = app;
const downloads = fs.mkdtempSync(path.join(os.tmpdir(), "gw-rec-"));
const cdp = await browser.target().createCDPSession();
await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads, browserContextId: app.context.id });
const POSE = { "Point with": "POINT", "two fingers": "PEACE", "open palm": "PALM", "Make a fist": "FIST", "thumbs-up": "THUMBS_UP", "Hold a pinch": "PINCH", "No gesture": null, "out of view": null };

await check("a full recording is saved and can be scored", async () => {
  const before = await app.text();
  await page.click("#btnSettings");
  await page.type("#recNote", "automated");
  await page.click("#recStart");
  const end = Date.now() + 240000;
  while (Date.now() < end) {
    const text = await app.id("recStatus");
    if (/Saved/.test(text)) break;
    const key = Object.keys(POSE).find((k) => text.includes(k));
    if (key) await app.hand(POSE[key]);
    await wait(200);
  }
  assert.match(await app.id("recStatus"), /Saved/);
  for (let i = 0; i < 50 && !fs.readdirSync(downloads).some((f) => f.endsWith(".json")); i++) await wait(100);
  const file = fs.readdirSync(downloads).find((f) => f.endsWith(".json"));
  const data = JSON.parse(fs.readFileSync(path.join(downloads, file), "utf8"));
  assert.equal(data.note, "automated");
  const result = score(data, GestureEngine);
  console.log(`      ${data.frames.length} frames, ${Object.keys(result.perClass).length} classes, stand-in hand accuracy ${(result.accuracy * 100).toFixed(1)}%`);
  assert.equal(Object.keys(result.perClass).length, 8);
  assert.equal(await app.text(), before, "the document is untouched while recording");
});
await check("no page errors", async () => assert.deepEqual(app.errors, []));
await browser.close();
fs.rmSync(downloads, { recursive: true, force: true });
summary();
