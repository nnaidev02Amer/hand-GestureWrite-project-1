// Phase 3 browser checks: camera recovery, tracker lifecycle, condition hints.
// Usage: node tracking.e2e.mjs http://127.0.0.1:5000
import assert from "node:assert/strict";
import { launch, openApp, check, summary, wait } from "./harness.mjs";

const browser = await launch();
const app = await openApp(browser);
const { page } = app;
const stream = () => page.evaluate(() => ({ id: video.srcObject?.id, live: video.srcObject?.getTracks()[0]?.readyState, hidden: camMsg.classList.contains("off") }));

await check("camera disconnect reconnects automatically with a new stream", async () => {
  const before = await stream();
  await page.evaluate(() => { const t = video.srcObject.getTracks()[0]; t.stop(); t.dispatchEvent(new Event("ended")); });
  assert.equal((await stream()).hidden, false, "message shown");
  await wait(2000);
  const after = await stream();
  assert.notEqual(after.id, before.id);
  assert.equal(after.live, "live");
  assert.equal(after.hidden, true, "message cleared");
});
await check("the hand model is not loaded again after a camera reconnect", async () => {
  assert.equal(await page.evaluate(() => window.__made), 1);
});
await check("gestures work after reconnecting", async () => {
  await app.hand("POINT"); await wait(600);
  assert.equal(await app.id("gName"), "POINT");
});
await check("repeated detector errors close the old tracker and offer Retry", async () => {
  await page.evaluate(() => (window.__throw = true));
  await page.waitForFunction(() => !camRetry.hidden && !camMsg.classList.contains("off"), { timeout: 20000 });
  assert.ok(await page.evaluate(() => window.__closed >= 1));
  await page.evaluate(() => (window.__throw = false));
  await page.click("#camRetry"); await wait(1500);
  assert.equal(await app.id("gName"), "POINT");
});
await check("a distant hand shows the 'move closer' hint, then clears", async () => {
  await app.hand("POINT", { scale: 0.4 }); await wait(2800);
  assert.match(await app.id("fps"), /MOVE CLOSER/);
  await app.hand("POINT"); await wait(1500);
  assert.doesNotMatch(await app.id("fps"), /MOVE CLOSER/);
});
await check("no page errors", async () => assert.deepEqual(app.errors, []));
await browser.close();
summary();
