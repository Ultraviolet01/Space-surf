#!/usr/bin/env node
// The Cup's prize pool on Sui mainnet, checked without sending anything:
//   - the pool: sponsor balance, run fee, totals, and the last weeks' run fees, players and whether each was paid
//   - who holds its admin key (PrizeAdmin)
//   - a simulation of the exact transactions /prize.html sends (built as public/js/wallet.js builds them): funding the
//     pool, buying a Cup run, and paying the last week that ended with the winners the server works out; and the
//     contract's guards (a week can't be paid before it ends, nor more than the pool holds, nor to someone who didn't play)
// A simulation runs the real contract against the real pool on a mainnet fullnode, but nothing is signed or spent.
//
//   node scripts/prize-check.mjs --admin <address holding the PrizeAdmin> [--site https://space-surf.vercel.app]
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Transaction, coinWithBalance } from "@mysten/sui/transactions";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { prizePool, formatUnits, AdminBcs } from "../server/prize.mjs";
import { CHAIN_IDS } from "../server/health.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf("--" + n); return i >= 0 ? args[i + 1] : d; };
const SITE = opt("site", "https://space-surf.vercel.app").replace(/\/+$/, "");
const ADMIN = opt("admin", process.env.PRIZE_ADMIN || "");
// abort codes in move-prize/sources/prize.move
const ABORTS = { 1: "EWrongPool", 2: "EPrizeClosed", 3: "EWrongFee", 5: "EWeekNotOver", 6: "EAlreadyPaid", 7: "ETooManyWinners", 8: "ENotEnoughFunds", 9: "ENotAPlayer", 10: "EDuplicateWinner", 12: "ENoWinners" };

const conf = (await (await fetch(SITE + "/api/config")).json()).prize;
if (!conf || !conf.enabled) { console.log("The Cup's prize pool isn't set up on " + SITE); process.exit(1); }
const client = new SuiGrpcClient({ network: "mainnet", baseUrl: "https://fullnode.mainnet.sui.io:443" });
const P = conf.package + "::prize::";
const f = (v) => formatUnits(v, conf.decimals) + " " + conf.symbol;
const weekNow = Math.floor((Math.floor(Date.now() / 86_400_000) + 3) / 7);   // prize::week_at
let bad = 0;
const line = (ok, text) => { console.log("  " + (ok ? "✓" : "✗") + " " + text); if (!ok) bad++; };

console.log("Cup prize pool on Sui mainnet: " + conf.pool);
const { chainIdentifier } = await client.core.getChainIdentifier();
line(chainIdentifier === CHAIN_IDS.mainnet, "the fullnode is Sui mainnet (chain " + chainIdentifier.slice(0, 8) + "…)");
const { object } = await client.core.getObject({ objectId: conf.pool });
line(object.type === normalizeSuiAddress(conf.package) + "::prize::Pool<" + conf.coin + ">", "the pool is a prize::Pool<" + conf.symbol + "> of package " + conf.package.slice(0, 10) + "…");
const pz = prizePool({ client, poolId: conf.pool, packageId: conf.package });
const cur = await pz.state(weekNow);
console.log("\n  sponsor balance " + f(cur.sponsor) + "; run fee " + f(cur.runFee) + "; deposited in all " + f(cur.totalDeposited) + "; paid out in all " + f(cur.totalPaid));
console.log("  " + (BigInt(cur.runFee) <= 0n ? "The Cup is closed (no run fee)." : BigInt(cur.sponsor) <= 0n ? "The Cup is closed until the pool is funded (the game takes no Cup entries without a sponsor deposit)." : "The Cup is open."));
console.log("\n  week   run fees            runs  players  paid");
const weeks = [];
for (let w = weekNow; w > weekNow - 5 && w >= 0; w--) {
  const s = await pz.state(w);
  weeks.push(s);
  console.log("  " + String(w).padEnd(6) + " " + f(s.fees).padEnd(19) + " " + String(s.runs).padStart(4) + "  " + String(s.players.length).padStart(7) + "  " + (w === weekNow ? "(this week)" : s.paid ? "yes" : "no"));
}

if (!ADMIN) { console.log("\nPass --admin <address> to check the admin key and simulate the admin's transactions."); process.exit(bad ? 1 : 0); }
const admin = normalizeSuiAddress(ADMIN);
let cap = null;
for (let cursor = null; ;) {
  const r = await client.core.listOwnedObjects({ owner: admin, type: normalizeSuiAddress(conf.package) + "::prize::PrizeAdmin", cursor, limit: 50, include: { content: true } });
  for (const o of r.objects || []) if (normalizeSuiAddress(AdminBcs.parse(o.content).pool) === normalizeSuiAddress(conf.pool)) cap = o.objectId;
  if (cap || !r.hasNextPage) break;
  cursor = r.cursor;
}
console.log("");
line(!!cap, cap ? admin.slice(0, 10) + "… holds the pool's admin key " + cap.slice(0, 10) + "…" : admin.slice(0, 10) + "… doesn't hold this pool's admin key");
const gas = (await client.core.getBalance({ owner: admin, coinType: "0x2::sui::SUI" })).balance.balance;
const lofi = BigInt((await client.core.getBalance({ owner: admin, coinType: conf.coin })).balance.balance);
console.log("  it holds " + (Number(gas) / 1e9).toFixed(3) + " SUI for gas and " + f(lofi));

// Simulates one transaction from the admin's address; want: "ok" or an abort name
async function simulate(label, build, want = "ok") {
  const tx = new Transaction();
  tx.setSender(admin);
  build(tx);
  let got, extra = "";
  try {
    const r = await client.core.simulateTransaction({ transaction: tx, include: { effects: true, events: true } });
    const t = r.Transaction || r.FailedTransaction;
    if (t.status && t.status.success) {
      got = "ok";
      const ev = (t.events || []).map((e) => e.eventType.split("::").pop());
      extra = (ev.length ? " (events: " + ev.join(", ") + ")" : "") + "; gas " + (Number(BigInt(t.effects?.gasUsed?.computationCost || 0) + BigInt(t.effects?.gasUsed?.storageCost || 0) - BigInt(t.effects?.gasUsed?.storageRebate || 0)) / 1e9).toFixed(4) + " SUI";
    } else {
      const msg = JSON.stringify(t.status && t.status.error);
      const code = /abort.*?(?:code|Code)["\s:]*(\d+)|MoveAbort.*?,\s*(\d+)\)|"abortCode":"?(\d+)/.exec(msg);
      const n = code && Number(code[1] || code[2] || code[3]);
      got = n ? ABORTS[n] || "abort " + n : "failed: " + msg.slice(0, 200);
    }
  } catch (e) {
    const m = /abort.*?(\d+)/i.exec(e.message);
    got = m && ABORTS[Number(m[1])] ? ABORTS[Number(m[1])] : "error: " + e.message.slice(0, 200);
  }
  line(got === want, label + ": " + (got === "ok" ? "would succeed" + extra : got === want ? "refused by the contract with " + got + ", as it should be" : "got " + got + ", expected " + want));
}

console.log("\nSimulated on mainnet (nothing signed or sent):");
if (lofi >= 10n ** BigInt(conf.decimals)) {
  await simulate("fund the pool with 1 " + conf.symbol + " (deposit, as the Admin page's Add to the prize)", (tx) => {
    tx.moveCall({ target: P + "deposit", typeArguments: [conf.coin], arguments: [tx.object(conf.pool), coinWithBalance({ type: conf.coin, balance: 10n ** BigInt(conf.decimals) })] });
  });
} else console.log("  - fund the pool: skipped, this address holds less than 1 " + conf.symbol);
if (BigInt(cur.runFee) > 0n && lofi >= BigInt(cur.runFee)) {
  await simulate("buy one Cup run for " + f(cur.runFee) + " (buy_run, as the game's Enter the Cup)", (tx) => {
    tx.moveCall({ target: P + "buy_run", typeArguments: [conf.coin], arguments: [tx.object(conf.pool), coinWithBalance({ type: conf.coin, balance: BigInt(cur.runFee) }), tx.object.clock()] });
  });
} else console.log("  - buy a Cup run: skipped (no run fee, or this address holds less than one fee)");
if (cap) {
  const pay = (tx, week, winners, amount) => tx.moveCall({ target: P + "pay_week", typeArguments: [conf.coin],
    arguments: [tx.object(cap), tx.object(conf.pool), tx.pure.u64(week), tx.pure.vector("address", winners), tx.pure.u64(BigInt(amount)), tx.object.clock()] });
  const last = weeks.find((s) => s.week < weekNow);
  if (last) {
    const plan = await (await fetch(SITE + "/api/prize/week?w=" + last.week)).json();
    const winners = ((plan.plan && plan.plan.winners) || []).map((e) => e.address), amount = (plan.plan && plan.plan.sponsorAmount) || "0";
    if (last.paid) await simulate("pay week " + last.week + " again", (tx) => pay(tx, last.week, winners, amount), "EAlreadyPaid");
    else {
      await simulate("pay week " + last.week + " (the last that ended) to the server's " + winners.length + " winner(s), " + f(amount) + " sponsor part + " + f(last.fees) + " run fees",
        (tx) => pay(tx, last.week, winners, amount));
      await simulate("guard: pay week " + last.week + " more than the pool holds", (tx) => pay(tx, last.week, winners, BigInt(cur.sponsor) + 1n), "ENotEnoughFunds");
      if (!last.players.length) await simulate("guard: pay week " + last.week + " to someone who didn't buy a run that week", (tx) => pay(tx, last.week, [admin], 0), "ENotAPlayer");
    }
  }
  await simulate("guard: pay this week (" + weekNow + ") before it ends", (tx) => pay(tx, weekNow, [], 0), "EWeekNotOver");
}
console.log(bad ? "\n" + bad + " check(s) failed." : "\nAll checks passed.");
process.exit(bad ? 1 : 0);
