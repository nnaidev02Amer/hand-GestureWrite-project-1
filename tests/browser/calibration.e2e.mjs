// Phase 4 browser checks: the calibration workflow, storage and recalibration.
import assert from "node:assert/strict";
import { launch, openApp, check, summary, wait } from "./harness.mjs";

const browser = await launch();
const app = await openApp(browser);
const { page } = app;
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("gesturewrite.settings.v1")));
const POSE = { "Open hand": "PALM", "Pinch": "PINCH", "Fist": "FIST", "Thumbs up": "THUMBS_UP", "Point and hold still": "POINT" };

await check("settings open without a forced calibration", async () => {
  assert.equal(await page.evaluate(() => setDlg.open), false);
  await page.click("#btnSettings");
  assert.match(await app.id("calInfo"), /default settings/);
});
await check("gestures cannot edit the document while settings are open", async () => {
  const before = await app.text();
  await app.hand("POINT"); await wait(500); await app.hand("PINCH"); await wait(1500);
  assert.equal(await page.evaluate(() => document.querySelectorAll(".alt").length), 0);
  assert.equal(await app.text(), before);
});
await check("calibration walks five steps and saves to this browser", async () => {
  await page.click("#calStart");
  await wait(800);
  const end = Date.now() + 60000;
  while (Date.now() < end) {
    const info = await app.id("calInfo");
    const title = Object.keys(POSE).find((t) => info.includes(": " + t + "."));
    if (!title) break;
    await app.hand(POSE[title]);
    await wait(200);
  }
  assert.match(await app.id("calStatus"), /Calibration saved/);
  const s = await stored();
  assert.ok(s.calibration.thresholds.thumbTuckMax > 0.3);
});
await check("calibration persists after reload, with no repeat prompt", async () => {
  await app.hand(null);
  await page.reload();
  await page.waitForFunction(() => document.querySelector(".word"));
  assert.equal(await page.evaluate(() => setDlg.open), false);
  await page.click("#btnSettings");
  assert.match(await app.id("calInfo"), /Calibrated/);
  assert.equal(await app.id("calStart"), "Recalibrate");
});
await check("sensitivity is saved", async () => {
  await page.evaluate(() => { sens.value = 1.5; sens.dispatchEvent(new Event("input")); });
  assert.equal((await stored()).sensitivity, 1.5);
});
await check("restore defaults clears calibration and sensitivity", async () => {
  await page.click("#calReset");
  const s = await stored();
  assert.equal(s.calibration, null);
  assert.equal(s.sensitivity, 1);
});
await check("closing settings restores gestures", async () => {
  await page.click("#setClose");
  await app.hand("POINT"); await wait(600); await app.hand("PINCH"); await wait(800);
  assert.ok(await page.evaluate(() => document.querySelectorAll(".alt").length > 0));
});
await check("no page errors", async () => assert.deepEqual(app.errors, []));
await browser.close();
summary();
