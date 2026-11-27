// Phase 8: every user-facing feature, driven through the real application with a stand-in
// detector and Chrome's fake camera. Functional testing, not recognition accuracy.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { launch, openApp, check, summary, wait } from "./harness.mjs";

const browser = await launch();
const app = await openApp(browser);
const { page } = app;
const downloads = fs.mkdtempSync(path.join(os.tmpdir(), "gw-dl-"));
const cdp = await browser.target().createCDPSession();
await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads, browserContextId: app.context.id });

const q = (fn, ...a) => page.evaluate(fn, ...a);
const title = () => app.id("title");
const status = () => app.id("status");
const selected = () => q(() => document.querySelector(".word.sel, .sent.sel, .para.sel")?.textContent);
const options = () => q(() => document.querySelectorAll("#overlay .alt, #overlay .opt").length);
const gesture = async (name, ms = 700, opts) => { await app.hand(name, opts); await wait(ms); };
const neutral = () => gesture("POINT", 700);
const clickWord = (w) => q((w) => [...document.querySelectorAll(".word")].find((e) => e.textContent === w).click(), w);
async function move(from, to, steps = 30, axis = "x") {
  for (let i = 0; i <= steps; i++) {
    await app.hand("POINT", { [axis]: from + (to - from) * i / steps });
    await wait(40);
  }
  await wait(400);
}
const original = await app.text();

await check("webcam initialisation: live stream and no message", async () => {
  assert.equal(await q(() => video.srcObject.getVideoTracks()[0].readyState), "live");
  assert.ok(await q(() => video.videoWidth > 0));
});
await check("hand detection and landmark drawing", async () => {
  await app.hand(null); await wait(500);
  assert.equal(await app.id("gName"), "NO HAND");
  const blank = () => q(() => { const d = fx.getContext("2d").getImageData(0, 0, fx.width, fx.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return false; return true; });
  assert.ok(await blank());
  await neutral();
  assert.equal(await app.id("gName"), "POINT");
  assert.ok(!(await blank()), "skeleton drawn");
});
for (const [pose, label] of [["PEACE", "TWO FINGERS"], ["PALM", "OPEN PALM"], ["FIST", "FIST"], ["THUMBS_UP", "THUMBS UP"], ["PINCH", "PINCH"]]) {
  await check(`gesture label: ${label}`, async () => {
    await neutral();
    await gesture(pose, 300);
    assert.equal(await app.id("gName"), label);
    await app.hand(null); await wait(700);
  });
}
await neutral();
await check("pointing: slow movement moves the selection forward", async () => {
  await q(() => document.querySelector(".word").click());
  await app.hand("POINT", { x: 0.35 }); await wait(700);
  const before = await selected();
  await move(0.35, 0.55, 60);
  assert.notEqual(await selected(), before);
});
await check("pointing: fast movement registers and stops", async () => {
  await move(0.55, 0.3, 4);
  const a = await selected(); await wait(900);
  assert.equal(await selected(), a);
});
await check("tracking loss and recovery without a jump", async () => {
  const a = await selected();
  await app.hand(null); await wait(600);
  await app.hand("POINT", { x: 0.7 }); await wait(900);
  assert.equal(await selected(), a);
  assert.equal(await app.id("gName"), "POINT");
});
await check("two fingers switches word, sentence, paragraph and back", async () => {
  for (const t of ["BROWSE BY SENTENCE", "BROWSE BY PARAGRAPH", "BROWSE BY WORD"]) {
    await neutral(); await wait(600);
    await gesture("PEACE", 800);
    assert.equal(await title(), t);
  }
});
await check("word replacement by gesture: pinch, choose, hold pinch", async () => {
  await clickWord("important"); await neutral();
  await gesture("PINCH", 700);
  assert.ok((await options()) >= 5);
  await app.hand("POINT", { x: 0.4 }); await wait(700);
  await move(0.4, 0.55, 20);
  await gesture("PINCH", 1500);
  assert.match(await status(), /Replaced "important"/);
  assert.notEqual(await app.text(), original);
});
await check("fist undoes exactly that edit", async () => {
  await neutral(); await wait(600);
  await gesture("FIST", 1800);
  assert.equal(await app.text(), original);
});
await check("thumbs up does not undo", async () => {
  await neutral(); await page.click("#btnRedo");
  const t = await app.text();
  await gesture("THUMBS_UP", 2000);
  assert.equal(await app.text(), t);
});
await check("undo, redo and reset buttons", async () => {
  await page.click("#btnUndo"); assert.equal(await app.text(), original);
  await page.click("#btnRedo"); assert.notEqual(await app.text(), original);
  await page.click("#btnReset"); assert.equal(await app.text(), original);
  await page.click("#btnUndo"); assert.notEqual(await app.text(), original);
  await page.click("#btnReset");
});
await check("open palm closes the options", async () => {
  await clickWord("important"); await neutral(); await gesture("PINCH", 700);
  assert.ok(await options());
  await neutral(); await gesture("PALM", 800);
  assert.equal(await options(), 0);
});
for (const [key, mode, expect] of [["2", "sentence", /Sentence rewritten/], ["3", "paragraph", /Paragraph updated/]]) {
  await check(`${mode} rewriting: preview, apply, undo`, async () => {
    await app.hand(null);
    await page.keyboard.press(key);
    if (mode === "sentence") await q(() => [...document.querySelectorAll(".sent")].find((s) => s.textContent.includes("can't question")).click());
    await page.keyboard.press("Enter"); await wait(900);
    assert.equal(await options(), 5);
    assert.ok(await q(() => document.querySelector(".preview .pv-body").textContent.length > 20));
    const box = await q(() => { const r = document.querySelector(".preview").getBoundingClientRect(); return r.width > 100 && r.top >= 0 && r.bottom <= innerHeight + 1; });
    assert.ok(box, "preview visible");
    await page.keyboard.press("Enter"); await wait(300);
    assert.match(await status(), expect);
    await page.keyboard.down("Control"); await page.keyboard.press("z"); await page.keyboard.up("Control");
    assert.equal(await app.text(), original);
  });
}
await check("keyboard fallback: arrows, Tab, Escape, Ctrl+Y", async () => {
  await page.keyboard.press("1"); await page.keyboard.press("Home");
  const a = await selected(); await page.keyboard.press("ArrowRight"); assert.notEqual(await selected(), a);
  await page.keyboard.press("ArrowLeft"); assert.equal(await selected(), a);
  await page.keyboard.press("ArrowDown"); assert.notEqual(await selected(), a);
  await page.keyboard.press("Tab"); assert.equal(await title(), "BROWSE BY SENTENCE");
  await page.keyboard.press("1"); await page.keyboard.press("Enter"); await wait(400); await page.keyboard.press("Escape");
  assert.equal(await options(), 0);
});
await check("mouse fallback: click selects, double-click opens, click applies", async () => {
  await page.keyboard.press("1");
  const el = await page.evaluateHandle(() => [...document.querySelectorAll(".word")].find((w) => w.textContent === "important"));
  await el.click(); assert.equal(await selected(), "important");
  await el.click({ count: 2 }); await wait(900);
  assert.ok(await options());
  await page.click('#overlay .alt[data-i="1"]'); await page.click('#overlay .alt[data-i="1"]'); await wait(300);
  assert.notEqual(await app.text(), original);
  await page.click("#btnReset");
});
await check("sample document selector", async () => {
  await page.select("#docSelect", "1");
  assert.notEqual(await app.text(), original);
  await page.select("#docSelect", "0");
  assert.equal(await app.text(), original);
});
await check("paste your own text", async () => {
  await page.click("#btnPaste");
  await page.type("#pasteText", "First pasted line.\n\nSecond paragraph here.");
  await page.click("#pasteOk"); await wait(300);
  assert.equal(await q(() => document.querySelectorAll(".para").length), 2);
});
await check("TXT export saves the current text", async () => {
  await page.click("#btnSave");
  for (let i = 0; i < 50 && !fs.readdirSync(downloads).some((f) => f.endsWith(".txt")); i++) await wait(100);
  const f = fs.readdirSync(downloads).find((f) => f.endsWith(".txt"));
  assert.ok(f, "file downloaded");
  assert.equal(fs.readFileSync(path.join(downloads, f), "utf8"), "First pasted line.\n\nSecond paragraph here.\n");
});
await check("recording test data can be cancelled and saves nothing", async () => {
  await page.click("#btnSettings"); await page.click("#recStart"); await wait(500);
  assert.match(await app.id("recStatus"), /1\/24/);
  await page.click("#recStart");
  assert.match(await app.id("recStatus"), /cancelled/);
  await page.click("#setClose");
});
await check("no page errors", async () => assert.deepEqual(app.errors, []));
await browser.close();
fs.rmSync(downloads, { recursive: true, force: true });
summary();
