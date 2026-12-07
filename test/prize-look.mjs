// Visual check: the weekly LOFI prize panel, with a stand-in pool and a few pilots who flew this week.
// CHROME=/opt/pw-browsers/chromium OUT=dir node test/prize-look.mjs
import { createRequire } from "node:module";
import { startDev } from "../server/dev.mjs";
import { testWallet } from "./wallet.mjs";
const { chromium } = createRequire(import.meta.url)("playwright-core");
const OUT = process.env.OUT || "/tmp";
const wallet = testWallet("look-" + Date.now());
const traits = { "Rarity Tier": "Tier 4", "Accessories": "Sui Basketball Jersey", "Head Gear": "Cowboy Hat", "Eyes": "Normal", "Mouth": "Blue Yelling", "Face Pads": "Pink", "Fur": "Tie Dye" };
const lofi = { holdings: async (a) => (a === wallet.address ? { yetis: [{ id: "0x1", number: 4526, name: "Mystic Yeti #4526", traits }], lofi: 0, tier: null } : { yetis: [], lofi: 0, tier: null }) };
const E9 = 1_000_000_000n;
let entrants = [];
const prize = { async state(week) { return { week, sponsor: String(48_250n * E9), entryFee: String(250n * E9), fees: String(BigInt(entrants.length) * 250n * E9), entrants,
  totalDeposited: String(60_000n * E9), totalPaid: String(11_750n * E9), paid: false }; } };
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
const runs = await Promise.all([...crew, [wallet, "You_Pilot"]].map(async ([w, n], i) => {
  const t = await pilot(w, n);
  const { runId } = await post("/run/start", { pilot: i % 3 ? "rocket" : "rocket" }, t);
  return { t, runId, i };
}));
await new Promise((r) => setTimeout(r, 6500));
for (const { t, runId, i } of runs) await post("/run/finish", { runId, meters: i === 12 ? 61 : 110 - i * 7, durationMs: 6000, nearMisses: i === 12 ? 4 : 12 - (i % 5) }, t);
entrants = [crew[1][0].address, crew[4][0].address, crew[11][0].address, wallet.address];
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
await page.click("#pilotChip"); await page.waitForTimeout(2500);
await page.click("#prizeBtn"); await page.waitForSelector(".wp-open", { timeout: 15000 }); await page.waitForTimeout(800);
await page.screenshot({ path: OUT + "/prize-desktop.png", fullPage: true });
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(600);
await page.screenshot({ path: OUT + "/prize-phone.png", fullPage: true });
const p2 = await browser.newPage({ viewport: { width: 1100, height: 900 } });
await p2.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await p2.goto("http://localhost:3196/prize.html", { waitUntil: "load" }); await p2.waitForSelector("#stats .stat", { timeout: 15000 }); await p2.waitForTimeout(500);
await p2.screenshot({ path: OUT + "/prize-desk.png", fullPage: true });
await browser.close(); server.close(); process.exit(0);
