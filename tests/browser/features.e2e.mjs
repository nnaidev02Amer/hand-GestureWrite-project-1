// Phase 7 browser checks: remapping, guide, diagnostics, keyboard and saved documents.
import assert from "node:assert/strict";
import { launch, openApp, check, summary, wait } from "./harness.mjs";

const browser = await launch();
const app = await openApp(browser);
const { page } = app;
const legend = () => page.evaluate(() => document.querySelector(".legend").innerText.toLowerCase());
const choose = (id, value) => page.evaluate((id, value) => { const e = document.getElementById(id); if (e.type === "checkbox") e.checked = value; else e.value = value; e.dispatchEvent(new Event("change")); }, id, value);
const selected = () => page.evaluate(() => document.querySelector(".word.sel, .sent.sel, .para.sel")?.textContent);

await check("keys 1, 2, 3 switch mode; Home and End jump", async () => {
  await page.keyboard.press("2");
  assert.equal(await app.id("title"), "BROWSE BY SENTENCE");
  await page.keyboard.press("3");
  assert.equal(await app.id("title"), "BROWSE BY PARAGRAPH");
  await page.keyboard.press("1");
  await page.keyboard.press("End");
  const last = await page.evaluate(() => [...document.querySelectorAll(".word")].at(-1).textContent);
  assert.equal(await selected(), last);
  await page.keyboard.press("Home");
  assert.equal(await selected(), await page.evaluate(() => document.querySelector(".word").textContent));
});
await check("remapping a gesture changes the legend and the behaviour", async () => {
  await page.click("#btnSettings");
  await choose("mapTHUMBS_UP", "cycle-mode");
  assert.match(await legend(), /thumbs up/);
  await page.click("#setClose");
  await app.hand("POINT"); await wait(500); await app.hand("THUMBS_UP"); await wait(900);
  assert.equal(await app.id("title"), "BROWSE BY SENTENCE");
  await page.keyboard.press("1");
});
await check("the mapping persists after reload", async () => {
  await app.hand(null); await page.reload();
  await page.waitForFunction(() => document.querySelector(".word"));
  assert.match(await legend(), /thumbs up/);
});
await check("status shows how well the pose matches", async () => {
  await app.hand("POINT"); await wait(700);
  assert.match(await app.id("conf"), /% match/);
});
await check("diagnostics appear only when enabled", async () => {
  assert.equal(await page.evaluate(() => diag.hidden), true);
  await page.click("#btnSettings"); await choose("optDiag", true);
  await wait(400);
  assert.match(await app.id("diag"), /confidence/);
  await choose("optDiag", false);
  assert.equal(await page.evaluate(() => diag.hidden), true);
  await page.click("#setClose");
});
const edit = async () => {
  await page.keyboard.press("1");
  await page.evaluate(() => [...document.querySelectorAll(".word")].find((w) => w.textContent === "important").click());
  await page.keyboard.press("Enter"); await wait(600); await page.keyboard.press("Enter"); await wait(200);
};
await check("documents are not saved unless asked", async () => {
  await app.hand(null);
  await edit();
  assert.equal(await page.evaluate(() => localStorage.getItem("gesturewrite.session.v1")), null);
});
await check("with saving on, text and undo history survive a reload", async () => {
  await page.click("#btnSettings"); await choose("optRemember", true); await page.click("#setClose");
  const edited = await app.text();
  await page.reload(); await page.waitForFunction(() => /Restored/.test(document.getElementById("status").textContent));
  assert.equal(await app.text(), edited);
  await page.keyboard.down("Control"); await page.keyboard.press("z"); await page.keyboard.up("Control");
  assert.notEqual(await app.text(), edited);
});
await check("turning saving off deletes the stored document", async () => {
  await page.click("#btnSettings"); await choose("optRemember", false); await page.click("#setClose");
  assert.equal(await page.evaluate(() => localStorage.getItem("gesturewrite.session.v1")), null);
});
await check("no page errors", async () => assert.deepEqual(app.errors, []));
await browser.close();
summary();
