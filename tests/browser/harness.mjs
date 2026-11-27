// Shared helpers for the browser tests. Chrome's fake camera is used and the hand
// detector is replaced by a stand-in, so these test the application, not recognition accuracy.
import puppeteer from "puppeteer-core";
import { synth } from "../js/synth.mjs";

export const BASE = process.argv[2] || "http://127.0.0.1:5000";
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch() {
  return puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--enable-unsafe-swiftshader"]
  });
}
const STUB = `
export const FilesetResolver = { forVisionTasks: async () => ({}) };
export const HandLandmarker = { createFromOptions: async () => {
  window.__made = (window.__made || 0) + 1;
  return { detectForVideo: () => { if (window.__throw) throw new Error("stub failure"); return { landmarks: window.__hand ? [window.__hand] : [] }; }, close: () => { window.__closed = (window.__closed || 0) + 1; } };
} };`;
export async function openApp(browser, { stub = true, viewport = { width: 1366, height: 768 }, keepStorage = false } = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport(viewport);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (stub) {
    await page.setRequestInterception(true);
    page.on("request", (q) => q.url().endsWith("/static/vendor/vision_bundle.mjs")
      ? q.respond({ contentType: "text/javascript", body: STUB }) : q.continue());
  }
  await page.goto(stub ? BASE + "/?inference=main" : BASE, { waitUntil: "load" });
  await page.waitForFunction(() => document.getElementById("camMsg").classList.contains("off") && document.querySelector(".word"), { timeout: 60000 });
  const poses = {
    POINT: { ext: [1, 0, 0, 0] }, PEACE: { ext: [1, 1, 0, 0] }, PALM: { ext: [1, 1, 1, 1] },
    FIST: { ext: [0, 0, 0, 0], thumb: [-0.01, -0.115] }, THUMBS_UP: { ext: [0, 0, 0, 0], thumb: [-0.05, -0.23] },
    PINCH: { ext: [1, 0, 0, 0], pinch: true }
  };
  return {
    page, errors, context,
    // The stand-in returns raw camera coordinates; the app mirrors x.
    hand: (name, opts = {}) => page.evaluate((lm) => (window.__hand = lm),
      name ? synth({ ...poses[name], ...opts }).map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })) : null),
    text: () => page.evaluate(() => document.getElementById("doc").textContent),
    id: (i) => page.evaluate((i) => document.getElementById(i).textContent, i),
    close: () => context.close()
  };
}
let failures = 0, passes = 0;
export async function check(name, fn) {
  try {
    await fn();
    passes++;
    console.log("  ok   -", name);
  } catch (e) {
    failures++;
    console.log("  FAIL -", name, "::", e.message);
  }
}
export function summary() {
  console.log(`\nbrowser checks: ${passes} passed, ${failures} failed`);
  process.exitCode = failures ? 1 : 0;
}
