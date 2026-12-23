// A judge with no wallet: the ?judge tour, a guest run with a showcase Mystic Yeti, a free Cup practice run.
// CHROME=/opt/pw-browsers/chromium OUT=dir node test/judge-look.mjs
import { createRequire } from "node:module";
import { startDev } from "../server/dev.mjs";
const { chromium } = createRequire(import.meta.url)("playwright-core");
const OUT = process.env.OUT || "/tmp";
const server = await startDev({ port: 3197, lofi: { holdings: async () => ({ yetis: [], lofi: 0, tier: null }) }, env: { SUI_NETWORK: "testnet" } });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) failed++; };
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const errors = [];
// A new best shows the high score screen first; past it is the game over card
async function toGameOver() {
  await page.waitForSelector("#hsScreen.show, #gameOver.show", { timeout: 15000 });
  if (await page.locator("#hsScreen.show").count()) { await page.waitForSelector("#hsScreen.ready", { timeout: 8000 }); await page.keyboard.press("Space"); }
  await page.waitForSelector("#gameOver.show", { timeout: 8000 }); await page.waitForTimeout(2500);
}
page.on("pageerror", (e) => errors.push(e.message));
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await page.goto("http://localhost:3197/?judge", { waitUntil: "load" });
await page.waitForSelector("#tourCard.show", { timeout: 15000 });
ok(true, "?judge opens the tour");
await page.waitForTimeout(600);
await page.screenshot({ path: OUT + "/judge-tour.png" });
await page.click("#tourClose");
ok(await page.$eval("#altPlay", (b) => b.textContent) === "No wallet? Play as guest", "home offers a guest run");
ok((await page.$$(".pilot-card")).length === 0, "Cruise without a Yeti: just the rocket, no showcase row");
await page.click('.mode-opt[data-mode="practice"]'); await page.waitForTimeout(400);
ok((await page.$$(".pilot-card.demo")).length >= 8, "Practice: the showcase Yetis are in the pilot row");
await page.click('.mode-opt[data-mode="free"]'); await page.waitForTimeout(400);
await page.screenshot({ path: OUT + "/judge-home.png" });
// Tour step 2: a one-of-one showcase Yeti, in Practice
await page.click("#tourBtn"); await page.click("#tourYeti");
await page.waitForFunction(() => /PRACTICE,/.test(document.getElementById("msg").innerText), null, { timeout: 30000 });
await page.waitForTimeout(800);
const ready = await page.$eval("#msg", (m) => m.innerText);
ok(/YETI #2973/.test(ready) && /Practice run/.test(ready), "practice run with showcase Yeti #2973 is ready");
await page.screenshot({ path: OUT + "/judge-ready.png" });
await page.keyboard.press("Space"); await page.waitForTimeout(3000);
await page.screenshot({ path: OUT + "/judge-flying.png" });
await page.evaluate(() => document.getElementById("pauseEnd").click());   // ends the run (or it already crashed)
await toGameOver();
ok(/Practice run: not ranked/.test(await page.$eval("#goRank", (e) => e.innerText)), "game over says the practice run isn't ranked");
await page.screenshot({ path: OUT + "/judge-over.png" });
// Tour step 3: a free Cup practice run
await page.click("#endHomeBtn"); await page.waitForTimeout(500);
await page.click("#tourBtn"); await page.click("#tourCup");
await page.waitForFunction(() => /CUP PRACTICE/.test(document.getElementById("msg").innerText), null, { timeout: 15000 });
await page.keyboard.press("Space"); await page.waitForTimeout(1500);
ok(await page.evaluate(() => document.body.classList.contains("flying")), "the Cup practice run takes off without a wallet");
await page.evaluate(() => document.getElementById("pauseEnd").click());
await toGameOver();
ok(/Cup practice: not counted/.test(await page.$eval("#goRank", (e) => e.innerText)), "game over says the practice run isn't counted");
await page.click("#endHomeBtn"); await page.waitForTimeout(500);
await page.screenshot({ path: OUT + "/judge-home-cup.png" });
// A phone (touch screen), straight from the judge link
const { devices } = createRequire(import.meta.url)("playwright-core");
const phone = await browser.newPage({ ...devices["iPhone 13"] });
phone.on("pageerror", (e) => errors.push(e.message));
await phone.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await phone.goto("http://localhost:3197/?judge", { waitUntil: "load" });
await phone.waitForSelector("#tourCard.show", { timeout: 15000 }); await phone.waitForTimeout(800);
await phone.screenshot({ path: OUT + "/judge-tour-phone.png" });
await phone.tap("#tourClose"); await phone.waitForTimeout(1500);
await phone.screenshot({ path: OUT + "/judge-home-phone.png" });
ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.join(" | ") : ""));
await browser.close(); server.close();
console.log(failed ? failed + " check(s) failed" : "all checks passed");
process.exit(failed ? 1 : 0);
