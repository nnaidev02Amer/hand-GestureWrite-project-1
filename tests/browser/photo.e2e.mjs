// Real model, real application: Chrome's fake camera plays a still photograph of a hand.
// Needs the MediaPipe sample photos:  node photo.e2e.mjs <url> <folder with the .jpg files>
// A still photo is not a webcam test; it checks that the whole pipeline reads real hands.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { BASE, check, summary, wait } from "./harness.mjs";

const folder = process.argv[3] || process.env.PHOTOS;
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const CASES = [["thumbs_up", "THUMBS UP"], ["pointing_up", "POINT"], ["victory", "TWO FINGERS"]];
// Chrome cannot decode some image sizes as video, so centre each photo on a 640x480 frame.
async function toCameraFrame(file) {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
  const page = await browser.newPage();
  const url = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = "data:image/jpeg;base64," + data;
    await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: 640, height: 480 });
    const g = c.getContext("2d"), s = Math.min(640 / img.width, 480 / img.height);
    g.fillStyle = "#777";
    g.fillRect(0, 0, 640, 480);
    g.drawImage(img, (640 - img.width * s) / 2, (480 - img.height * s) / 2, img.width * s, img.height * s);
    return c.toDataURL("image/jpeg", 0.95);
  }, fs.readFileSync(file).toString("base64"));
  await browser.close();
  return Buffer.from(url.split(",")[1], "base64");
}
for (const [photo, expected] of CASES) {
  const source = folder && path.join(folder, photo + ".jpg");
  if (!source || !fs.existsSync(source)) {
    console.log("  skip -", photo, "(photo not supplied)");
    continue;
  }
  // Chrome reads a Motion-JPEG file as camera input; one JPEG is a one-frame film.
  const film = path.join(os.tmpdir(), `gw-${photo}.mjpeg`);
  fs.writeFileSync(film, await toCameraFrame(source));
  for (const query of ["/", "/?inference=main"]) {
    await check(`${photo} reads ${expected} (${query.includes("main") ? "page" : "worker"} path), with no edits`, async () => {
      const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-video-capture=${film}`] });
      try {
        const page = await browser.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await page.goto(BASE + query);
        await page.waitForFunction((x) => document.getElementById("gName").textContent === x, { timeout: 90000, polling: 200 }, expected);
        const before = await page.evaluate(() => document.getElementById("doc").textContent);
        const seen = new Set();
        for (let i = 0; i < 20; i++) {
          await wait(200);
          seen.add(await page.evaluate(() => document.getElementById("gName").textContent));
        }
        assert.deepEqual([...seen], [expected], "label stays steady for 4 s");
        assert.equal(await page.evaluate(() => document.getElementById("doc").textContent), before);
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
  fs.rmSync(film, { force: true });
}
summary();
