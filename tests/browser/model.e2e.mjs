// Real MediaPipe model on Chrome's fake camera: both inference paths start and run.
// No hand is in view, so this says nothing about recognition.
import assert from "node:assert/strict";
import { launch, check, summary, wait, BASE } from "./harness.mjs";

const browser = await launch();
for (const [name, query, workers] of [["worker", "/", 1], ["page", "/?inference=main", 0]]) {
  await check(`real model runs (${name} path)`, async () => {
    const page = await browser.newPage();
    const errors = [], warnings = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => /tracker init failed|hand tracking error/.test(m.text()) && warnings.push(m.text()));
    await page.goto(BASE + query);
    await page.waitForFunction(() => /\d+ fps/.test(document.getElementById("fps").textContent), { timeout: 90000 });
    await wait(1000);
    assert.equal(await page.evaluate(() => document.getElementById("gName").textContent), "NO HAND");
    assert.equal(page.workers().length, workers);
    assert.deepEqual(errors, []);
    assert.deepEqual(warnings, []);
    console.log("      " + await page.evaluate(() => document.getElementById("fps").textContent));
    await page.close();
  });
}
await browser.close();
summary();
