// Visual check: a wallet holding Mystic Yeti #4526 (real traits and art) on the home screen and in flight.
// CHROME=/opt/pw-browsers/chromium OUT=dir node test/yeti-look.mjs
import { createRequire } from "node:module";
import { startDev } from "../server/dev.mjs";
import { testWallet } from "./wallet.mjs";
const { chromium } = createRequire(import.meta.url)("playwright-core");
const OUT = process.env.OUT || "/tmp";
const wallet = testWallet("look-" + Date.now());
const traits = { "Rarity Tier": "Tier 4", "Accessories": "Sui Basketball Jersey", "Head Gear": "Cowboy Hat", "Eyes": "Normal", "Mouth": "Blue Yelling", "Face Pads": "Pink", "Fur": "Tie Dye" };
const lofi = { holdings: async (a) => (a === wallet.address ? { yetis: [{ id: "0x1", number: 4526, name: "Mystic Yeti #4526", traits }], lofi: 0, tier: null } : { yetis: [], lofi: 0, tier: null }) };
const server = await startDev({ port: 3196, lofi, env: { SUI_NETWORK: "testnet" } });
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
await page.waitForSelector("#playBtn"); await page.waitForTimeout(1000);
if (await page.isVisible("#tourCard.show")) await page.click("#tourClose");   // the tour pops up on a first visit
await page.click("#pilotChip");
await page.waitForSelector('.pilot-card.yeti[data-pilot="yeti4526"]', { timeout: 30000 });
await page.click('.pilot-card.yeti[data-pilot="yeti4526"]'); await page.waitForTimeout(2500);
await page.screenshot({ path: OUT + "/yeti-home.png" });
await page.click("#playBtn"); await page.waitForTimeout(1500);
await page.keyboard.press("Space"); await page.waitForTimeout(2500);
await page.screenshot({ path: OUT + "/yeti-flying.png" });
await browser.close(); server.close();
