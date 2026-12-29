#!/usr/bin/env node
// A Cup week's board rebuilt from public records only, without the server's database:
//   - the run log on Sui testnet: every Cup run, recorded by the referee with its player, week and replayed points
//     (RunRecorded events, mode 1)
//   - the prize pool on Sui mainnet: who paid for Cup runs that week (RunBought)
// It prints each pilot's best Cup run that week and compares the top 10 with the winners the server would pay
// (/api/prize/week). Run it before paying a week (OPERATIONS.md), and to rebuild a week's board if the database were lost.
//
//   node scripts/cup-board.mjs [--week N] [--site https://space-surf.vercel.app]
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { bcs } from "@mysten/sui/bcs";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { prizePool } from "../server/prize.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf("--" + n); return i >= 0 ? args[i + 1] : d; };
const SITE = opt("site", "https://space-surf.vercel.app").replace(/\/+$/, "");
const MODE = Number(opt("mode", 1));   // 1 = Cup (0 = Cruise, for a look at the Cruise week instead)
// Field for field as RunRecorded in move-log/sources/run_log.move
const RunRecorded = bcs.struct("RunRecorded", { number: bcs.u64(), run_id: bcs.vector(bcs.u8()), player: bcs.Address, mode: bcs.u8(), week: bcs.u64(),
  name: bcs.string(), ship: bcs.string(), meters: bcs.u64(), near_misses: bcs.u64(), points: bcs.u64(), duration_ms: bcs.u64(), steps: bcs.u64(),
  stardust: bcs.u64(), lives_used: bcs.u64(), seed: bcs.vector(bcs.u8()), path_hash: bcs.vector(bcs.u8()), blob_id: bcs.string(), finished_ms: bcs.u64() });

const conf = await (await fetch(SITE + "/api/config")).json();
const weekNow = Math.floor((Math.floor(Date.now() / 86_400_000) + 3) / 7);
const week = Number(opt("week", weekNow - 1));
if (!conf.runLog) { console.log("The run log is off on " + SITE); process.exit(1); }
const testnet = new SuiGrpcClient({ network: conf.network, baseUrl: "https://fullnode." + conf.network + ".sui.io:443" });
const type = normalizeSuiAddress(conf.runLog.package) + "::run_log::RunRecorded";

// every recorded run (oldest first), keeping this week's runs of this mode
const runs = [];
let total = 0;
for (let cursor = null; ;) {
  const r = await testnet.core.listEvents({ filter: { eventType: type }, cursor, limit: 50 });
  for (const ev of r.events) {
    total++;
    const e = RunRecorded.parse(ev.bcs);
    if (e.mode === MODE && Number(e.week) === week) runs.push({ player: normalizeSuiAddress(e.player), name: e.name, points: Number(e.points), meters: Number(e.meters),
      at: Number(e.finished_ms), run: Buffer.from(e.run_id).toString("hex"), blob: e.blob_id, tx: ev.transactionDigest });
  }
  if (!r.hasNextPage) break;
  cursor = r.endCursor;
}
const best = new Map();
for (const r of runs) { const b = best.get(r.player); if (!b || r.points > b.points || (r.points === b.points && r.at < b.at)) best.set(r.player, r); }
const board = [...best.values()].sort((a, b) => b.points - a.points || a.at - b.at);
const what = MODE === 1 ? "Cup" : MODE === 0 ? "Cruise" : "mode " + MODE;
console.log(what + " week " + week + " from the run log on Sui " + conf.network + " (" + total + " runs recorded in all): " + runs.length + " " + what + " run(s), " + board.length + " pilot(s)");

let paid = null;
if (MODE === 1 && conf.prize && conf.prize.enabled) {
  const mainnet = new SuiGrpcClient({ network: "mainnet", baseUrl: "https://fullnode.mainnet.sui.io:443" });
  const st = await prizePool({ client: mainnet, poolId: conf.prize.pool, packageId: conf.prize.package }).state(week);
  paid = new Set(st.players.map((a) => normalizeSuiAddress(a)));
  console.log("Prize pool on Sui mainnet: " + st.runs + " run(s) bought by " + paid.size + " player(s) that week; week paid: " + (st.paid ? "yes" : "no"));
}
board.forEach((e, i) => console.log("  " + String(i + 1).padStart(2) + ". " + e.name.padEnd(18) + String(e.points).padStart(7) + " pts  " + e.player.slice(0, 10) + "…" +
  (paid && !paid.has(e.player) ? "  ✗ NOT A PAYING PLAYER" : "") + "  run " + e.run.slice(0, 8) + "… " + (e.blob ? "replay " + e.blob.slice(0, 10) + "…" : "")));

let bad = paid ? board.filter((e) => !paid.has(e.player)).length : 0;
if (MODE === 1) {
  const w = await (await fetch(SITE + "/api/prize/week?w=" + week)).json();
  if (w.plan) {
    const dq = new Set((w.disqualified || []).map((d) => normalizeSuiAddress(d.address)));
    const ours = board.filter((e) => !dq.has(e.player)).slice(0, 10).map((e) => e.player + ":" + e.points);
    const theirs = w.plan.winners.map((e) => normalizeSuiAddress(e.address) + ":" + e.points);
    const same = ours.length === theirs.length && ours.every((x, i) => x === theirs[i]);
    console.log(same ? "✓ The server's " + theirs.length + " winner(s) match the run log" + (dq.size ? " (" + dq.size + " disqualified after review left out)" : "")
      : "✗ The server's winners differ from the run log:\n    server:  " + theirs.join(", ") + "\n    run log: " + ours.join(", "));
    if (!same) bad++;
  } else console.log("The server has no plan for week " + week + ": " + JSON.stringify(w).slice(0, 200));
}
process.exit(bad ? 1 : 0);
