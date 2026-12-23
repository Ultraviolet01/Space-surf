// Visual check: the weekly LOFI prize panel, with a stand-in pool and a few pilots who flew this week.
// CHROME=/opt/pw-browsers/chromium OUT=dir node test/prize-look.mjs
import { createRequire } from "node:module";
import { startDev } from "../server/dev.mjs";
import { finishBody } from "./fly.mjs";
import { testWallet } from "./wallet.mjs";
const { chromium } = createRequire(import.meta.url)("playwright-core");
const OUT = process.env.OUT || "/tmp";
const wallet = testWallet("look-" + Date.now());
const traits = { "Rarity Tier": "Tier 4", "Accessories": "Sui Basketball Jersey", "Head Gear": "Cowboy Hat", "Eyes": "Normal", "Mouth": "Blue Yelling", "Face Pads": "Pink", "Fur": "Tie Dye" };
// You hold Yeti #4526; each sample pilot holds a Yeti of its own (ranked runs are flown by a held Yeti)
const crewYeti = new Map();
const lofi = { holdings: async (a) => (a === wallet.address ? { yetis: [{ id: "0x1", number: 4526, name: "Mystic Yeti #4526", traits }], lofi: 0, tier: null }
  : crewYeti.has(a) ? { yetis: [{ id: "0x2", number: crewYeti.get(a), name: "Mystic Yeti #" + crewYeti.get(a) }], lofi: 0, tier: null } : { yetis: [], lofi: 0, tier: null }) };
const E9 = 1_000_000_000n, FEE = 250n * E9;
const week = Math.floor((Math.floor(Date.now() / 86400000) + 3) / 7);
const paid = new Map();   // digest -> player: the stand-in chain's Prize runs
const digest = (i) => "Dg" + String(i).padStart(4, "0").replace(/\d/g, (d) => "ABCDEFGHJK"[d]) + "x".repeat(38);
const prize = {
  async state(w) { const players = [...new Set(paid.values())]; return { week: w, sponsor: String(48_250n * E9), runFee: String(FEE), fees: String(BigInt(paid.size) * FEE), runs: paid.size, players,
    totalDeposited: String(60_000n * E9), totalPaid: String(11_750n * E9), paid: false }; },
  async runPayment(d, player) { if (!paid.has(d)) paid.set(d, player); return paid.get(d) === player ? { week, fee: String(FEE), run: 1 } : null; },
};
const server = await startDev({ port: 3196, lofi, prize, env: { SUI_NETWORK: "testnet", PRIZE_PACKAGE: "0x" + "c3".repeat(32), PRIZE_POOL: "0x" + "d4".repeat(32) } });
// A few pilots fly this week through the real API (run time must really pass, so each run is short)
const base = "http://localhost:3196/api";
const post = (p, b, t) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) }).then((r) => r.json());
async function pilot(w, name) {
  const c = await fetch(base + "/auth/challenge?address=" + w.address).then((r) => r.json());
  const a = await post("/auth/sui", { token: c.token, signature: await w.signPersonalMessage(c.message) });
  if (name) await post("/pilot", { name }, a.token);
  return a.token;
}
const names = ["Nova_K", "YetiRider", "Comet99", "SnowDrift", "LofiLoop", "Astra", "Pebble", "Zed_X", "Moonwalk", "Rocketeer", "Frosty", "Orbit7"];
const crew = names.map((n) => [testWallet("pz-" + n), n]);
crew.forEach(([w], i) => crewYeti.set(w.address, 100 + i));
// Everyone flies a Free run; most also buy a Prize run (two for some)
const runs = (await Promise.all([...crew, [wallet, "You_Pilot"]].map(async ([w, n], i) => {
  const t = await pilot(w, n);
  const yeti = "yeti" + (w === wallet ? 4526 : crewYeti.get(w.address));
  const out = [{ t, i, runId: (await post("/run/start", { pilot: yeti }, t)).runId }];
  if (i % 4 !== 3) out.push({ t, i, prize: true, runId: (await post("/run/start", { pilot: yeti, mode: "prize", payment: digest(i) }, t)).runId });
  return out;
}))).flat();
await new Promise((r) => setTimeout(r, 6500));
// (each sample run is really flown, by the test autopilot, from its own seed: the server replays every one)
for (const { t, runId, i, prize: pz } of runs) await post("/run/finish", finishBody({ runId, meters: i === 12 ? 61 : (pz ? 104 - ((i * 5) % 40) : 110 - i * 7) }), t);
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
page.on("pageerror", (e) => console.log("pageerror", e.message));
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await page.exposeFunction("__suiSign", (b64) => wallet.signPersonalMessage(Buffer.from(b64, "base64")));
await page.addInitScript(({ address, pub }) => {
  const b64 = (u8) => btoa(String.fromCharCode(...u8));
  const account = { address, publicKey: new Uint8Array(pub), chains: ["sui:testnet"], features: ["sui:signPersonalMessage"], label: "Test" };
  const w = { version: "1.0.0", name: "Test Wallet", icon: "data:image/svg+xml;base64,PHN2Zy8+", chains: ["sui:testnet"], accounts: [account],
    features: { "standard:connect": { version: "1.0.0", connect: async () => ({ accounts: [account] }) }, "standard:events": { version: "1.0.0", on: () => () => {} },
      "sui:signPersonalMessage": { version: "1.1.0", signPersonalMessage: async ({ message }) => ({ bytes: b64(message), signature: await window.__suiSign(b64(message)) }) } } };
  const cb = ({ register }) => register(w);
  try { window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: cb })); } catch (e) {}
  window.addEventListener("wallet-standard:app-ready", (e) => cb(e.detail));
}, { address: wallet.address, pub: [...wallet.keypair.getPublicKey().toRawBytes()] });
await page.goto("http://localhost:3196/", { waitUntil: "load" });
await page.waitForSelector("#playBtn"); await page.waitForTimeout(800);
if (await page.locator("#tourCard.show").count()) await page.click("#tourClose");   // the tour pops up for visitors
await page.click("#pilotChip"); await page.waitForTimeout(2500);
// Home in Prize mode
await page.click('.mode-opt[data-mode="prize"]'); await page.waitForTimeout(1200);
await page.screenshot({ path: OUT + "/home-prize.png" });
// Ranks: the two weekly boards
await page.click("#lbBtn"); await page.waitForSelector("#lbList .lb-entry, .pod", { timeout: 15000 }); await page.waitForTimeout(600);
await page.screenshot({ path: OUT + "/ranks-prize.png" });
await page.click('#lbTabs [data-tab="free"]'); await page.waitForTimeout(1500);
await page.screenshot({ path: OUT + "/ranks-free.png" });
await page.click("#lbBack");
await page.click("#prizeBtn"); await page.waitForSelector(".wp-open", { timeout: 15000 }); await page.waitForTimeout(800);
await page.screenshot({ path: OUT + "/prize-desktop.png", fullPage: true });
// A Prize run: the wallet's payment is stood in (its digest is one the stand-in chain knows)
await page.click("#prizeBack");
await page.evaluate((d) => { window.SkimWallet.prizeBuyRun = async () => ({ digest: d }); }, digest(99));
paid.set(digest(99), wallet.address);
await page.click("#playBtn");
await page.waitForFunction(() => /Entered/.test(document.getElementById("msg").innerText), null, { timeout: 20000 }).catch(async () => console.log("FAIL ready screen never said Entered:", await page.evaluate(() => document.getElementById("msg").innerText.replace(/\s+/g, " ").slice(0, 300) + " / note: " + document.getElementById("playNote").textContent))); await page.waitForTimeout(600);
await page.screenshot({ path: OUT + "/ready-prize.png" });
console.log("ready:", await page.evaluate(() => document.getElementById("msg").innerText.replace(/\s+/g, " ").slice(0, 200)));
// Fly the paid Cup run: the server replays its path before it counts
await page.keyboard.press("Space"); await page.waitForTimeout(6000);
await page.evaluate(() => document.getElementById("pauseEnd").click());
await page.waitForSelector("#hsScreen.show, #gameOver.show", { timeout: 15000 });
if (await page.locator("#hsScreen.show").count()) { await page.waitForSelector("#hsScreen.ready", { timeout: 8000 }); await page.keyboard.press("Space"); }
await page.waitForFunction(() => /Cup: |Not counted/.test(document.getElementById("goRank").innerText), null, { timeout: 15000 });
const cupResult = await page.$eval("#goRank", (e) => e.innerText.replace(/\s+/g, " "));
console.log("cup run:", cupResult);
if (!/Cup: \d/.test(cupResult)) { console.log("FAIL the paid Cup run wasn't accepted by the referee"); process.exitCode = 1; }
await page.click("#endHomeBtn").catch(() => {}); await page.waitForTimeout(800);
await page.setViewportSize({ width: 390, height: 844 });
await page.evaluate(() => document.getElementById("hudMenuBtn").click()); await page.waitForTimeout(800);
await page.screenshot({ path: OUT + "/home-prize-phone.png" });
await page.click("#prizeBtn"); await page.waitForSelector(".wp-open", { timeout: 15000 }); await page.waitForTimeout(800);
await page.screenshot({ path: OUT + "/prize-phone.png", fullPage: true });
const p2 = await browser.newPage({ viewport: { width: 1100, height: 900 } });
await p2.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await p2.goto("http://localhost:3196/prize.html", { waitUntil: "load" }); await p2.waitForSelector("#stats .stat", { timeout: 15000 }); await p2.waitForTimeout(500);
await p2.screenshot({ path: OUT + "/prize-desk.png", fullPage: true });
await browser.close(); server.close(); process.exit(0);
