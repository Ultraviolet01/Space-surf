// Browser test: node test/e2e.mjs   (CHROME=<chromium path>, SHOTS=<dir>; needs playwright-core)
// The Sui wallet is a stand-in registered through the Wallet Standard (exactly how real wallets appear to the page),
// signing with a real ed25519 key in Node. Walrus is a local stand-in publisher. So this runs offline.
import { createRequire } from "node:module";
import fs from "node:fs";
import http from "node:http";
import { startDev } from "../server/dev.mjs";
import { testWallet } from "./wallet.mjs";
import { Transaction } from "@mysten/sui/transactions";
import { bcs } from "@mysten/sui/bcs";
import { TicketBcs } from "../server/ticket.mjs";
const { chromium } = createRequire(import.meta.url)("playwright-core");

const OUT = process.env.SHOTS || "/tmp/hd-shots"; fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) failed++; };
const PKG = "0x" + "c0".repeat(32), ARCADE = "0x" + "a1".repeat(32);
// Stand-in Walrus publisher: keeps blobs in memory, under the blob id real Walrus would give them (from their content)
const { blobIdOf } = await import("../server/walrus.mjs");
const blobs = [];
const walrusSrv = http.createServer((req, res) => {
  const chunks = []; req.on("data", (c) => chunks.push(c)); req.on("end", () => {
    const body = Buffer.concat(chunks), b = { url: req.url, method: req.method, body: body.toString() };
    blobs.push(b);
    blobIdOf(body).then((id) => { b.id = id; res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ newlyCreated: { blobObject: { blobId: id } } })); });
  });
}).listen(3198);
// Stand-in Sui mainnet: the test wallet holds Mystic Yeti #4526 and some LOFI. Yeti art is a tiny stand-in PNG.
const yetiHolder = { address: null };
const lofi = { holdings: async (a) => (a === yetiHolder.address ? { yetis: [{ id: "0x1", number: 4526, name: "Mystic Yeti #4526" }], lofi: 2_000_000, tier: "gold" } : { yetis: [], lofi: 0, tier: null }) };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const fetchImpl = async () => new Response(PNG, { headers: { "content-type": "image/png" } });
// The run log on Sui: a stand-in that keeps the records the server sends (each ranked run, recorded by the server)
const logged = [];
const recorder = { async submit(items) { logged.push(...items); return "RunLogDigest" + logged.length; } };
const server = await startDev({ port: 3199, lofi, fetchImpl, recorder, env: { SUI_NETWORK: "testnet", SUI_PACKAGE: PKG, SUI_ARCADE: ARCADE, REFEREE_SEED: "11".repeat(32),
  WALRUS_PUBLISHER: "http://localhost:3198", WALRUS_AGGREGATOR: "https://aggregator.example", CRON_SECRET: "e2e-cron",
  RUNLOG_PACKAGE: "0x" + "e5".repeat(32), RUNLOG_OBJECT: "0x" + "d4".repeat(32) } });

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error" && !/fonts\.g|Failed to load resource|ERR_/.test(m.text())) errors.push("console: " + m.text()); });
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await page.route(/sui\.io/, (r) => r.abort());   // no real chain: the Ranks fall back to the server's board
// The stand-in wallet: signing happens in Node with a real key; transactions are recorded, not sent
const wallet = testWallet("e2e-" + Date.now());
yetiHolder.address = wallet.address;
const txs = [];
await page.exposeFunction("__suiSign", (b64) => wallet.signPersonalMessage(Buffer.from(b64, "base64")));
await page.exposeFunction("__suiExec", (json) => { txs.push(json); return "DIGEST" + txs.length; });
await page.addInitScript(({ address, pub }) => {
  const b64 = (u8) => btoa(String.fromCharCode(...u8));
  const account = { address, publicKey: new Uint8Array(pub), chains: ["sui:testnet"], features: ["sui:signPersonalMessage", "sui:signAndExecuteTransaction"], label: "Test" };
  const wallet = {
    version: "1.0.0", name: "Test Wallet", icon: "data:image/svg+xml;base64,PHN2Zy8+", chains: ["sui:testnet"], accounts: [account],
    features: {
      "standard:connect": { version: "1.0.0", connect: async () => ({ accounts: [account] }) },
      "standard:events": { version: "1.0.0", on: () => () => {} },
      "sui:signPersonalMessage": { version: "1.1.0", signPersonalMessage: async ({ message }) => ({ bytes: b64(message), signature: await window.__suiSign(b64(message)) }) },
      "sui:signAndExecuteTransaction": { version: "2.0.0", signAndExecuteTransaction: async ({ transaction }) => ({ digest: await window.__suiExec(await transaction.toJSON()), bytes: "", signature: "", effects: "" }) },
    },
  };
  const cb = ({ register }) => register(wallet);
  try { window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: cb })); } catch (e) {}
  window.addEventListener("wallet-standard:app-ready", (e) => cb(e.detail));
}, { address: wallet.address, pub: [...wallet.keypair.getPublicKey().toRawBytes()] });
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const flying = () => page.evaluate(() => SkimUI._game().state);

await page.goto("http://localhost:3199/#test", { waitUntil: "load" });
await page.waitForSelector("#playBtn", { timeout: 20000 });
await page.waitForTimeout(1500);
ok(await page.locator("#tourCard.show").count() === 1, "the tour pops up as soon as the plain link loads (no wallet)");
const closeTour = async () => { if (await page.locator("#tourCard.show").count()) { await page.click("#tourClose"); await page.waitForTimeout(300); } };
await closeTour(); await shot("01-home");
ok((await page.locator(".pilot-card").count()) === 0 && /LOFI/.test(await page.$eval("#pilotBlurb", (e) => e.innerText)), "before connecting: no Yeti cards, the Lofi Yeti rides");
ok(!(await page.locator("#menuPanel >> text=/NFT|laser/i").count()), "no NFT / laser wording on the Cruise home screen");
ok(/CONNECT & PLAY/.test(await page.locator("#playBtn").innerText()), "PLAY asks for a wallet first: " + await page.locator("#playBtn").innerText());

// Connect the Sui wallet (signs a free message), then the pilot name
ok(/^Connect$/.test(await page.locator("#pilotChipText").innerText()), "home button says Connect"); await shot("02-connect");
await page.click("#pilotChip");
await page.waitForFunction(() => /^Pilot_/.test(document.getElementById("pilotChipText").textContent), null, { timeout: 8000 });
ok(await page.locator("#menuPanel.show").count() === 1 && !(await page.locator("#pilotPanel.show").count()), "Connect opens the wallet straight from home, no extra page");
ok(true, "connected with a Sui wallet and got a pilot name: " + await page.locator("#pilotChipText").innerText());
// Lofi the Yeti: the wallet's Mystic Yeti shows up as a pilot only it can fly
await page.waitForSelector('.pilot-card.yeti[data-pilot="yeti4526"]', { timeout: 8000 }).catch(() => {});
ok(await page.locator('.pilot-card.yeti[data-pilot="yeti4526"]').count() === 1, "the holder's Mystic Yeti #4526 appears as a pilot");
await page.click('.pilot-card.yeti[data-pilot="yeti4526"]'); await page.waitForTimeout(600);
ok(/YETI #4526/.test(await page.locator("#pilotBlurb").innerText()), "picking the Yeti makes it the pilot: " + await page.locator("#pilotBlurb").innerText());
await shot("02b-yeti-pilot");
const yetiStart = await page.evaluate(async () => {
  const t = localStorage.getItem("skimlarkToken"), h = { "content-type": "application/json", authorization: "Bearer " + t };
  const a = await fetch("/api/run/start", { method: "POST", headers: h, body: JSON.stringify({ pilot: "yeti4526" }) });
  const b = await fetch("/api/run/start", { method: "POST", headers: h, body: JSON.stringify({ pilot: "yeti77" }) });
  return [a.status, b.status];
});
ok(yetiStart[0] === 200 && yetiStart[1] === 403, "the server lets the holder fly #4526 and refuses a Yeti they don't hold: " + yetiStart);

// Tapping the name opens the pilot panel to change it
await page.click("#pilotChip"); await page.waitForSelector("#nameBlock", { state: "visible" });
ok((await page.locator("#walletAddr").innerText()) === wallet.address, "the panel shows the connected wallet address");
await page.fill("#pilotInput", "Smoke_" + Math.floor(Math.random() * 1e6));
await page.click("#pilotSave");
await page.waitForFunction(() => /Saved/.test(document.getElementById("pilotStatus").textContent), null, { timeout: 8000 });
await page.waitForSelector("#menuPanel.show", { timeout: 4000 });

// Fly
await page.click("#playBtn"); await page.waitForTimeout(1200); await shot("03-ready");
ok(/YETI #4526/.test(await page.locator("#msg").innerText()), "ready screen names the Yeti pilot");
ok(/counts for the Ranks/i.test(await page.locator("#msg").innerText()), "run is registered for the Ranks");
await page.keyboard.press("Space"); await page.waitForTimeout(1500); await shot("04-flying");
ok((await flying()) === "playing", "game is playing");
const t0 = Date.now();
while (Date.now() - t0 < 70000 && (await flying()) === "playing") { await page.mouse.move(640 + Math.sin(Date.now() / 300) * 300, 360 + Math.cos(Date.now() / 250) * 200); await page.waitForTimeout(200); }
await page.waitForSelector("#hsScreen.show, #gameOver.show", { timeout: 15000 });
if (await page.locator("#hsScreen.show").count()) { await page.waitForSelector("#hsScreen.ready", { timeout: 8000 }); await shot("05-newbest"); await page.keyboard.press("Space"); }
await page.waitForSelector("#gameOver.show", { timeout: 8000 }); await page.waitForTimeout(2000); await shot("06-gameover");
await page.waitForFunction(() => /Ranks/.test(document.getElementById("goRank").textContent), null, { timeout: 8000 }).catch(() => {});
const rank = (await page.locator("#goRank").innerText()).replace(/\n/g, " ");
ok(/rank 1/.test(rank), "run reached the online Ranks: " + rank);
// The server records the run on Sui by itself (no wallet step), with its seed and path on Walrus
await page.waitForFunction(() => /Recorded on Sui/.test(document.getElementById("goLog").textContent), null, { timeout: 20000 }).catch(() => {});
const logLine = await page.locator("#goLog").innerText();
ok(/Recorded on Sui/.test(logLine) && logged.length >= 1, "run recorded on Sui by the server: " + logLine.replace(/\n/g, " ") + " (" + logged.length + " record)");
ok((await page.locator("#goLog a").first().getAttribute("href") || "").includes("/tx/RunLogDigest"), "game-over card links the Sui transaction");
// The Yeti's lifetime record: its rank and metres flown, which stay with the NFT
const yetiLine = (await page.locator("#goYeti").innerText().catch(() => "")).replace(/\n/g, " ");
ok(/STOWAWAY|SPACE CADET|LAUNCH ROOKIE|STARDUST COLLECTOR|ASTEROID CHASER/.test(yetiLine) && /run/.test(yetiLine), "game-over card shows the Yeti's lifetime rank: " + yetiLine);
// Save on-chain: the server stores the run on Walrus and signs a ticket; the wallet sends set_name + submit_run
await page.waitForSelector("#chainBtn", { state: "visible", timeout: 8000 }); await shot("06b-save-onchain");
await page.waitForFunction(() => /Saved on Sui/.test(document.getElementById("chainBtnLabel").textContent), null, { timeout: 15000 });
for (let i = 0; i < 100 && !(blobs[0] && blobs[0].id); i++) await new Promise((r) => setTimeout(r, 100));   // stored alongside the Sui record
ok(blobs.length === 1 && blobs[0].method === "PUT" && /^\/v1\/blobs\?epochs=\d+$/.test(blobs[0].url), "the run record was stored on Walrus");
const record = blobs[0] && JSON.parse(blobs[0].body).record;
ok(record && record.player === wallet.address && record.game === "space-surf" && record.meters > 0, "the Walrus record is this run, for this wallet");
const tx = txs[0] ? Transaction.from(txs[0]) : null;
const cmds = tx ? tx.getData().commands.filter((c) => c.MoveCall) : [];
const call = (fn) => cmds.find((c) => c.MoveCall.module === "arcade" && c.MoveCall.function === fn);
const submit = call("submit_run"), named = call("set_name");
ok(!!submit && submit.MoveCall.package === PKG && tx.getData().sender === wallet.address, "the run saves on-chain by itself: submit_run on the arcade contract from the player's wallet");
const inputs = tx ? tx.getData().inputs : [];
const pureArg = (c, i) => { const a = c.MoveCall.arguments[i]; const inp = inputs[a.Input]; return Buffer.from(inp.Pure.bytes, "base64"); };
let ticket = null;
try { ticket = TicketBcs.parse(Uint8Array.from(bcs.vector(bcs.u8()).parse(pureArg(submit, 1)))); } catch (e) {}
ok(!!ticket && ticket.player === wallet.address && ticket.arcade === ARCADE && ticket.ship === "yeti4526" && ticket.blob_id === blobs[0].id && bcs.vector(bcs.u8()).parse(pureArg(submit, 2)).length === 64,
  "the ticket names this wallet, this Arcade, the pilot and the Walrus blob, with a 64-byte referee signature");
ok(!!named && /^Smoke_/.test(bcs.string().parse(pureArg(named, 1))), "the first save also puts the pilot name on-chain");
const hint = await page.locator("#endHint").innerText();
ok(/transaction/.test(hint) && /Walrus/.test(hint) && /on-chain Ranks/.test(hint), "links to the transaction, the Walrus record and the on-chain Ranks: " + hint); await shot("06c-saved-onchain");
// The weekly cron stores a Ranks snapshot on Walrus
const snapRes = await fetch("http://localhost:3199/api/snapshot", { headers: { authorization: "Bearer e2e-cron" } }).then((r) => r.json());
ok(snapRes.status === "stored" && blobs.length === 2 && JSON.parse(blobs[1].body).snapshot.kind === "leaderboard-snapshot", "the weekly snapshot stored the Ranks on Walrus");
await page.click("#endLbBtn"); await page.waitForSelector("#lbPanel.show"); await page.waitForTimeout(400); ok(await page.$eval("#lbTabs .on", (b) => b.dataset.tab) === "free", "Ranks opens on this week's Free board"); await page.click('#lbTabs [data-tab="all"]'); await page.waitForSelector("#lbArchive .arch-row", { timeout: 8000 }).catch(() => {});
await page.waitForTimeout(800); await shot("07-ranks");
await page.evaluate(() => document.getElementById("lbScroll").scrollTo(0, 1e5)); await page.waitForTimeout(300); await shot("07b-ranks-archive");
const runHref = await page.locator("#lbPanel .run-link").first().getAttribute("href").catch(() => null);
ok(runHref === "https://aggregator.example/v1/blobs/" + blobs[0].id, "the pilot's Ranks entry links to their run on Walrus: " + runHref);
const arch = await page.locator("#lbArchive").innerText();
ok(/PAST WEEKS/.test(arch) && /Smoke_/.test(arch) && /Snapshot/.test(arch), "Ranks shows past weeks from Walrus: " + arch.replace(/\n/g, " "));
ok(/Smoke_/.test(await page.locator("#lbList").innerText() + await page.locator("#lbPodium").innerText()), "ranks lists the pilot");
await page.click("#lbBack");

// The connection drops just as a run is sent: the run is kept on this device, then sent again once the connection is
// back, and counted once
if (await page.locator("#gameOver.show").count()) await page.click("#againBtn");
else { if (!(await page.locator("#menuPanel.show").count())) await page.goto("http://localhost:3199/?r=3", { waitUntil: "load" }); await page.waitForSelector("#playBtn"); await page.waitForTimeout(1500); await closeTour(); await page.click("#playBtn"); }
await page.waitForTimeout(1200);
if ((await flying()) !== "playing") { await page.keyboard.press("Space"); await page.waitForTimeout(1500); }
ok((await flying()) === "playing", "second run is playing");
let dropped = 0;
await page.route("**/api/run/finish", (r) => { dropped++; return r.abort("internetdisconnected"); });
const t1 = Date.now();
while (Date.now() - t1 < 70000 && (await flying()) === "playing") { await page.mouse.move(640 + Math.sin(Date.now() / 210) * 330, 360 + Math.cos(Date.now() / 170) * 220); await page.waitForTimeout(200); }
await page.waitForSelector("#hsScreen.show, #gameOver.show", { timeout: 15000 });
if (await page.locator("#hsScreen.show").count()) { await page.waitForSelector("#hsScreen.ready", { timeout: 8000 }); await page.keyboard.press("Space"); }
await page.waitForSelector("#gameOver.show", { timeout: 8000 });
await page.waitForFunction(() => /kept on this device/.test(document.getElementById("goRank").textContent), null, { timeout: 10000 }).catch(() => {});
const keptLine = (await page.locator("#goRank").innerText()).replace(/\n/g, " ");
const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("skimlarkUnsent") || "[]").length);
ok(dropped >= 1 && kept === 1 && /kept on this device/.test(keptLine), "connection lost while sending a run: it's kept on this device (" + keptLine + ")");
ok(!/Recorded on Sui/.test(await page.locator("#goLog").innerText()), "the unsent run's card doesn't show the last run's Sui links");
await shot("07d-run-kept");
await page.unroute("**/api/run/finish");
await page.evaluate(() => window.dispatchEvent(new Event("online")));
await page.waitForFunction(() => !localStorage.getItem("skimlarkUnsent") && /your last run arrived/.test(document.getElementById("goRank").textContent), null, { timeout: 20000 }).catch(() => {});
const arrived = (await page.locator("#goRank").innerText()).replace(/\n/g, " ");
ok(!(await page.evaluate(() => localStorage.getItem("skimlarkUnsent"))) && /your last run arrived, \d+ pts/.test(arrived), "back online, the kept run is sent by itself and its card says so: " + arrived);
await page.waitForFunction(() => /Recorded on Sui/.test(document.getElementById("goLog").textContent), null, { timeout: 20000 }).catch(() => {});
ok(/Recorded on Sui/.test(await page.locator("#goLog").innerText()), "and links its own record on Sui");
for (let i = 0; i < 40 && logged.length < 2; i++) await page.waitForTimeout(250);
ok(logged.length === 2, "the kept run was counted and recorded once (" + logged.length + " runs on the run log)");

// A connected wallet with no Mystic Yeti: Space Surf is for holders, so PLAY is faded and can't be pressed, in Cruise and the Cup
yetiHolder.address = "nobody"; await page.reload({ waitUntil: "load" }); await page.waitForTimeout(2500);
ok(await page.locator("#tourCard.show").count() === 1, "a wallet with no Yeti gets the tour too");
await closeTour();
for (const m of ["free", "prize"]) {
  await page.click(`.mode-opt[data-mode="${m}"]`); await page.waitForTimeout(300);
  ok(await page.$eval("#playBtn", (b) => b.disabled && b.classList.contains("closed")) && /holders/.test(await page.locator("#playNote").innerText())
    && !(await page.locator("#altPlay").isVisible()), "no Yeti in the wallet: " + m + " PLAY is faded and off, no guest or practice link");
}
await page.keyboard.press("Space"); await page.waitForTimeout(500);
ok(await page.locator("#menuPanel.show").count() === 1, "no Yeti: SPACE doesn't start a run either");
await shot("07c-no-yeti");
await page.click('.mode-opt[data-mode="free"]');
yetiHolder.address = wallet.address; await page.reload({ waitUntil: "load" }); await page.waitForTimeout(2500);
ok(await page.locator("#tourCard.show").count() === 0, "a Yeti holder doesn't get the tour popup");

// Signing out (Disconnect) and back to a fresh page
await page.click("#pilotChip"); await page.waitForSelector("#signOut", { state: "visible" });
await page.click("#signOut");
ok(/^Connect$/.test(await page.locator("#pilotChipText").innerText()) && await page.locator("#menuPanel.show").count() === 1, "Disconnect signs the wallet out and returns home");
ok((await page.locator(".pilot-card.yeti:not(.demo):not(.rocket-card)").count()) === 0, "signing out removes the Yeti pilot");
ok(!(await page.locator("#workshopBtn, #bankBtn, #workshopPanel").count()), "no Workshop left in the page");
await page.goto("http://localhost:3199/?r=2", { waitUntil: "load" }); await page.waitForSelector("#playBtn"); await page.waitForTimeout(1500);
await closeTour();

// Quests, streak, zones, pickups and lives are the original game's: check they are all still there
await page.click("#questBtn").catch(() => {}); await page.waitForSelector("#questPanel.show"); await page.waitForTimeout(600); await shot("10-quests");
const qtext = await page.locator("#questPanel").innerText();
ok(/streak/i.test(qtext) && /DAILY/i.test(qtext) && /WEEKLY/i.test(qtext), "quests screen has dailies, weekly and the streak");
await page.click("#questBack"); await page.click("#howBtn");
for (let i = 0; i < 8; i++) { await page.waitForTimeout(400); await shot("11-how-" + (i + 1)); if (i < 7) await page.click("#howNext"); }
ok(/THE RUN LOG/.test(await page.locator("#howPanel").innerText()) && /replay/i.test(await page.locator("#howPanel").innerText())
  && /\/object\/0x/.test((await page.locator("#howRunLog").getAttribute("href")) || ""), "How to play explains the run log, with a link to it on Sui");
ok(/ON SUI/i.test(await page.locator("#howPanel").innerText()) && /Walrus/.test(await page.locator("#howPanel").innerText()) && /Save on-chain/.test(await page.locator("#howPanel").innerText()), "How to play explains Sui, Walrus and saving on-chain");
ok(!/\badena\b|gno\.land|\bgnot?\b|realm/i.test(await page.content()), "no Adena or Gno left in the page");
ok(!(await page.locator("#howPanel").innerText()).match(/laser|Monad/i), "How to play has no laser / Monad wording");
ok(/MYSTIC YETIS/.test(await page.locator("#howPanel").innerText()) && /LOFI Whale/.test(await page.locator("#howPanel").innerText()), "How to play explains Mystic Yetis and LOFI badges");
ok(errors.length === 0, "no page or console errors" + (errors.length ? ": " + errors.join(" | ") : ""));
await browser.close(); server.close(); walrusSrv.close();
console.log(failed ? failed + " check(s) failed" : "all checks passed"); process.exit(failed ? 1 : 0);
