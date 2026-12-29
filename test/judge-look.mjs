// A judge with no wallet: the ?judge tour, a guest run with a showcase Mystic Yeti, a free Cup practice run.
// CHROME=/opt/pw-browsers/chromium OUT=dir node test/judge-look.mjs
import { createRequire } from "node:module";
import { startDev } from "../server/dev.mjs";
const { chromium } = createRequire(import.meta.url)("playwright-core");
const OUT = process.env.OUT || "/tmp";
// With the run log on (a stand-in for Sui and Walrus here), a judge's runs are recorded on-chain as demo runs
const logged = [], blobs = [];
const recorder = { async submit(items) { logged.push(...items); return "JudgeRunDigest" + logged.length; } };
const walrus = { enabled: true, async store(b) { blobs.push(b); return "JudgeBlob" + blobs.length; }, url: (id) => (id ? "https://aggregator.example/v1/blobs/" + id : null) };
const server = await startDev({ port: 3197, recorder, walrus, lofi: { holdings: async () => ({ yetis: [], lofi: 0, tier: null }) },
  env: { SUI_NETWORK: "testnet", REFEREE_SEED: "11".repeat(32), RUNLOG_PACKAGE: "0x" + "e5".repeat(32), RUNLOG_OBJECT: "0x" + "d4".repeat(32) } });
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
ok((await page.$$(".pilot-card")).length === 0 && /LOFI/.test(await page.$eval("#pilotBlurb", (e) => e.innerText)), "no NFT: no Yeti row, the Lofi Yeti rides");
await page.screenshot({ path: OUT + "/judge-home.png" });
// Tour step 2: a one-off test flight on a one-of-one showcase Yeti, as a guest
await page.click("#tourBtn"); await page.click("#tourYeti");
await page.waitForFunction(() => /READY/.test(document.getElementById("msg").innerText), null, { timeout: 30000 });
await page.waitForTimeout(800);
const ready = await page.$eval("#msg", (m) => m.innerText);
ok(/YETI #2973/.test(ready) && /Guest run/.test(ready), "guest test flight with showcase Yeti #2973 is ready");
await page.screenshot({ path: OUT + "/judge-ready.png" });
await page.keyboard.press("Space"); await page.waitForTimeout(3000);
await page.screenshot({ path: OUT + "/judge-flying.png" });
await page.evaluate(() => document.getElementById("pauseEnd").click());   // ends the run (or it already crashed)
await toGameOver();
ok(/Guest run: not ranked/.test(await page.$eval("#goRank", (e) => e.innerText)), "game over says the guest run isn't ranked");
await page.waitForFunction(() => /Recorded on Sui/.test(document.getElementById("goLog").textContent), null, { timeout: 20000 }).catch(() => {});
ok(/Recorded on Sui/.test(await page.$eval("#goLog", (e) => e.innerText)) && logged.length >= 1, "the judge's run is recorded on Sui with no wallet: " + (await page.$eval("#goLog", (e) => e.innerText)));
await page.screenshot({ path: OUT + "/judge-recorded.png" });
ok(/would earn/.test(await page.$eval("#goYeti", (e) => e.innerText)) && /35 roles/.test(await page.$eval("#goYeti", (e) => e.innerText)),
  "the test flight shows the role it would earn a real Yeti: " + (await page.$eval("#goYeti", (e) => e.innerText)).replace(/\s+/g, " "));
await page.screenshot({ path: OUT + "/judge-over.png" });
// Tour step 4: a free Cup practice run
await page.click("#endHomeBtn"); await page.waitForTimeout(500);
ok((await page.$$(".pilot-card")).length === 0 && /LOFI/.test(await page.$eval("#pilotBlurb", (e) => e.innerText)), "back home after the test flight: Lofi is back in the seat");
// Tour step 4: your Yeti matters (this week's 5 traits on the tour, then the perks and roles page)
await page.click("#tourBtn"); await page.waitForTimeout(300);
ok(/This week, 2x XP: .+·.+·.+·.+·/.test(await page.$eval("#tourTw", (e) => e.innerText)), "the tour lists this week's 5 traits: " + (await page.$eval("#tourTw", (e) => e.innerText)));
await page.click("#tourYetiEdge"); await page.waitForSelector("#howPanel.show", { timeout: 5000 }); await page.waitForTimeout(900);
ok(/6 \/ 9/.test(await page.$eval("#howStep", (e) => e.textContent)) && /35 lifetime roles/.test(await page.$eval("#howYetiEdge", (e) => e.innerText)), "the Yeti step opens perks, traits of the week and the 35 roles");
await page.screenshot({ path: OUT + "/judge-yeti-edge.png" });
await page.keyboard.press("Escape"); await page.waitForTimeout(300);
if (await page.locator("#howPanel.show").count()) await page.click("#howBack, #howPanel .back").catch(() => {});
await page.waitForSelector("#menuPanel.show", { timeout: 5000 });
// Tour step 2: quests, streak and badges, no wallet
await page.click("#tourBtn"); await page.click("#tourQuests"); await page.waitForSelector("#questPanel.show", { timeout: 5000 });
ok(/streak/i.test(await page.locator("#questPanel").innerText()), "the tour opens quests, the streak and badges without a wallet");
await page.screenshot({ path: OUT + "/judge-quests.png" });
await page.keyboard.press("Escape"); await page.waitForTimeout(300);
if (await page.locator("#questPanel.show").count()) await page.click("#questPanel .back, #questBack, #questPanel [id$=Back]");
await page.waitForSelector("#menuPanel.show", { timeout: 5000 });
await page.click("#tourBtn"); await page.click("#tourCup");
await page.waitForFunction(() => /CUP PRACTICE/.test(document.getElementById("msg").innerText), null, { timeout: 15000 });
await page.keyboard.press("Space"); await page.waitForTimeout(1500);
ok(await page.evaluate(() => document.body.classList.contains("flying")), "the Cup practice run takes off without a wallet");
await page.evaluate(() => document.getElementById("pauseEnd").click());
await toGameOver();
ok(/Cup practice: not counted for the prize/.test(await page.$eval("#goRank", (e) => e.innerText)), "game over says the practice run isn't counted for the prize");
await page.waitForFunction(() => /Recorded on Sui/.test(document.getElementById("goLog").textContent), null, { timeout: 20000 }).catch(() => {});
ok(/Recorded on Sui/.test(await page.$eval("#goLog", (e) => e.innerText)), "and it's still recorded on Sui, with its link");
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
