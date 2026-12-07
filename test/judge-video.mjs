// Records ~30s of the judge path (the ?judge tour, a guest run with a showcase Yeti, game over, Ranks and the prize)
// as screencast frames, then joins them into an mp4 next to the frames (not in the repo) with ffmpeg (sped up 1.15x to fit 30 seconds).
// CHROME=/opt/pw-browsers/chromium node test/judge-video.mjs [frames dir]
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { startDev } from "../server/dev.mjs";
const { chromium } = createRequire(import.meta.url)("playwright-core");
const OUT = process.argv[2] || "/tmp/space-surf-judge-frames";
const server = await startDev({ port: 3198, lofi: { holdings: async () => ({ yetis: [], lofi: 0, tier: null }) }, env: { SUI_NETWORK: "testnet" } });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
// Warm the image cache first (so the Yeti art is there when recording)
const warm = await browser.newPage();
await warm.goto("http://localhost:3198/", { waitUntil: "load" }); await warm.waitForTimeout(4000); await warm.close();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
// Frames from the browser's screencast (Chrome DevTools Protocol), each with its timestamp
const fs = await import("node:fs");
fs.mkdirSync(OUT, { recursive: true });
const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on("Page.screencastFrame", async (f) => {
  const name = "f" + String(frames.length).padStart(5, "0") + ".jpg";
  fs.writeFileSync(OUT + "/" + name, Buffer.from(f.data, "base64"));
  frames.push({ name, ts: f.metadata.timestamp });
  try { await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); } catch (e) {}
});
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
const t0 = Date.now();
const mark = (m) => console.log(((Date.now() - t0) / 1000).toFixed(1) + "s " + m);
await page.goto("http://localhost:3198/?judge", { waitUntil: "load" });
await page.waitForSelector("#tourCard.show"); mark("tour");
await page.waitForTimeout(3500);
await page.hover("#tourYeti"); await page.waitForTimeout(700);
await page.click("#tourYeti");
await page.waitForFunction(() => /READY/.test(document.getElementById("msg").innerText), null, { timeout: 30000 }); mark("ready");
await page.waitForTimeout(2200);
await page.mouse.move(640, 400); await page.keyboard.press("Space"); mark("fly");
// Steer around for ~13s (a smooth, human-ish path)
const fly0 = Date.now();
while (Date.now() - fly0 < 13000 && await page.evaluate(() => document.body.classList.contains("flying"))) {
  const t = (Date.now() - fly0) / 1000;
  await page.mouse.move(640 + Math.sin(t * 1.3) * 260 + Math.sin(t * 3.1) * 60, 380 + Math.cos(t * 0.9) * 150, { steps: 3 });
  await page.waitForTimeout(80);
}
mark("end flight");
await page.evaluate(() => { const b = document.getElementById("pauseEnd"); if (document.body.classList.contains("flying")) b.click(); });
await page.waitForSelector("#hsScreen.show, #gameOver.show", { timeout: 15000 });
if (await page.locator("#hsScreen.show").count()) { await page.waitForSelector("#hsScreen.ready", { timeout: 8000 }); await page.waitForTimeout(1500); await page.keyboard.press("Space"); }
await page.waitForSelector("#gameOver.show"); mark("game over");
await page.waitForTimeout(3500);
await page.click("#endHomeBtn"); await page.waitForTimeout(800);
await page.click("#lbBtn"); mark("ranks"); await page.waitForTimeout(2200);
await page.click('#lbTabs [data-tab="prize"]'); await page.waitForTimeout(1600);
await page.click("#lbBack"); await page.click("#prizeBtn"); mark("prize"); await page.waitForTimeout(2200);
mark("done");
await cdp.send("Page.stopScreencast");
// ffmpeg concat list: each frame shown until the next one
const lines = [];
frames.forEach((f, i) => { const d = i + 1 < frames.length ? frames[i + 1].ts - f.ts : 0.1; lines.push("file '" + f.name + "'", "duration " + Math.max(0.01, d).toFixed(3)); });
lines.push("file '" + frames[frames.length - 1].name + "'");
fs.writeFileSync(OUT + "/list.txt", lines.join("\n"));
console.log(frames.length + " frames over " + (frames[frames.length - 1].ts - frames[0].ts).toFixed(1) + "s");
await ctx.close(); await browser.close(); server.close();
const mp4 = OUT + "/../space-surf-judge-run.mp4";
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", OUT + "/list.txt",
  "-vf", "setpts=PTS/1.15,fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "20", "-movflags", "+faststart", mp4]);
console.log("saved " + mp4);
