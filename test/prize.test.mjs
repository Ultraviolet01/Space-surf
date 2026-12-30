import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/core.mjs";
import { finishBody } from "./fly.mjs";
import { flyByHand } from "./hands.mjs";
import { fixedSeeds } from "./seeds.mjs";
import { memoryStore } from "../server/store.mjs";
import { testWallet } from "./wallet.mjs";
import { splitPrize, formatUnits, SPLIT, LOFI_COIN } from "../server/prize.mjs";
import Quests from "../public/js/quests.js";

const E9 = 1_000_000_000n;
const ENV = { PRIZE_PACKAGE: "0x" + "c3".repeat(32), PRIZE_POOL: "0x" + "d4".repeat(32) };
const digest = (i) => "Dg" + String(i).padStart(4, "0").replace(/\d/g, (d) => "ABCDEFGHJK"[d]) + "x".repeat(38);   // base58-looking transaction digests

// A funded pool by default (the Cup only opens with a sponsor deposit); a test can set its own `sponsor` through chain()
const SPONSOR = 1_000n * 1_000_000_000n;
// A stand-in pool: `chain(week)` gives the on-chain state; `paid` maps digest -> { player, week } (RunBought events)
function setup({ chain = () => ({}), paid = new Map(), env = ENV, startAt = 1_700_000_000_000, extra = {} } = {}) {
  let t = startAt;
  const prize = {
    calls: [],
    async state(week, opts) { this.calls.push([week, opts]); return { sponsor: String(SPONSOR), runFee: String(50n * E9), totalDeposited: "0", totalPaid: "0", paid: false, fees: "0", runs: "0", players: [], ...chain(week), week }; },
    async runPayment(d, player) { const p = paid.get(d); return p && p.player === player ? { week: p.week ?? Quests.weekNumber(t), fee: String(50n * E9), run: 1 } : null; },
  };
  // Every test wallet holds Mystic Yeti #1 (the Cup is for Yeti holders), unless it's in `noYeti`
  const noYeti = new Set();
  const lofi = { holdings: async (a) => (noYeti.has(a) ? { yetis: [], lofi: 0, tier: null } : { yetis: [{ id: "0x1", number: 1, name: "Mystic Yeti #1" }], lofi: 0, tier: null }) };
  const app = createApp({ store: memoryStore(), secret: "s3cret", now: () => t, env, sui: null, prize, lofi, newSeed: fixedSeeds(), ...extra });
  const call = async (method, path, body, token) => {
    if (path === "/api/run/start" && body && !("pilot" in body)) body = { ...body, pilot: "yeti1" };   // ranked runs are flown by the wallet's Yeti
    if (path === "/api/run/finish") body = finishBody(body);   // a real path for the referee, flown by the test autopilot
    const r = await app.handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined }));
    return { status: r.status, body: await r.json() };
  };
  const join = async (label, name) => {
    const w = testWallet(label);
    const c = await call("GET", "/api/auth/challenge?address=" + w.address);
    const a = await call("POST", "/api/auth/sui", { token: c.body.token, signature: await w.signPersonalMessage(c.body.message) });
    await call("POST", "/api/pilot", { name }, a.body.token);
    return { token: a.body.token, address: a.body.address };
  };
  const finish = async (p, runId, meters) => { t += 120_000; return (await call("POST", "/api/run/finish", { runId, meters, durationMs: 119_000, nearMisses: 0, stardust: 40, bankLivesUsed: 3 }, p.token)).body; };
  const fly = async (p, meters) => finish(p, (await call("POST", "/api/run/start", {}, p.token)).body.runId, meters);
  let n = 0;
  // pays for a Prize run (as the wallet would) and flies it
  const flyPrize = async (p, meters) => {
    const d = digest(++n); paid.set(d, { player: p.address });
    const s = await call("POST", "/api/run/start", { mode: "prize", payment: d }, p.token);
    assert.equal(s.status, 200, JSON.stringify(s.body));
    return finish(p, s.body.runId, meters);
  };
  return { call, join, fly, flyPrize, finish, prize, paid, noYeti, advance: (ms) => { t += ms; }, now: () => t };
}

test("the Cup is for Mystic Yeti holders: no Yeti (or not your Yeti), no Cup run, and nothing paid is used", async () => {
  const s = setup(), p = await s.join("cupless", "Cupless");
  s.noYeti.add(p.address);
  s.paid.set(digest(77), { player: p.address });
  const lofiRun = await s.call("POST", "/api/run/start", { mode: "prize", payment: digest(77), pilot: "rocket" }, p.token);
  assert.equal(lofiRun.status, 403); assert.match(lofiRun.body.error, /Mystic Yeti holders/);
  const notMine = await s.call("POST", "/api/run/start", { mode: "prize", payment: digest(77), pilot: "yeti1" }, p.token);
  assert.equal(notMine.status, 403);
  assert.equal((await s.call("POST", "/api/run/start", { pilot: "rocket" }, p.token)).status, 403);   // no ranked Cruise run either
  s.noYeti.delete(p.address);   // now holding a Yeti: the same payment still starts its run
  assert.equal((await s.call("POST", "/api/run/start", { mode: "prize", payment: digest(77), pilot: "yeti1" }, p.token)).status, 200);
});

test("prize split matches the contract: 30/20/12/8/6/6/5/5/4/4, scaled for fewer winners, dust to first", () => {
  assert.equal(SPLIT.reduce((a, b) => a + b), 10000);
  assert.deepEqual(splitPrize(100000n, 10).map(Number), [30000, 20000, 12000, 8000, 6000, 6000, 5000, 5000, 4000, 4000]);
  assert.deepEqual(splitPrize(1001n, 2).map(Number), [601, 400]);          // same numbers as prize_tests.move
  assert.deepEqual(splitPrize(0n, 3).map(Number), [0, 0, 0]);
  for (const n of [1, 3, 7, 10]) assert.equal(splitPrize(123456789n, n).reduce((a, b) => a + b), 123456789n);
  assert.equal(formatUnits(1234n * E9 + 500_000_000n), "1,234.5");
  assert.equal(formatUnits(0n), "0");
});

test("prize: off until the pool is configured", async () => {
  const { call, join } = setup({ env: {} });
  const r = await call("GET", "/api/prize");
  assert.equal(r.status, 200); assert.equal(r.body.enabled, false);
  assert.equal((await call("GET", "/api/config")).body.prize, null);
  assert.equal((await call("GET", "/api/prize/week?w=1")).status, 404);
  const p = await join("off-1", "OffOne");
  assert.equal((await call("POST", "/api/run/start", { mode: "prize", payment: digest(1) }, p.token)).status, 404);
});

test("Prize mode: a run needs its own payment, from this pilot, this week; each payment starts one run", async () => {
  const { call, join, finish, paid, advance, now } = setup();
  const a = await join("pay-a", "PayA"), b = await join("pay-b", "PayB");
  const start = (p, payment) => call("POST", "/api/run/start", { mode: "prize", payment }, p.token);
  assert.equal((await start(a)).status, 400);                                   // no payment
  assert.equal((await start(a, "not a digest!")).status, 400);
  assert.equal((await start(a, digest(1))).status, 402);                       // nothing paid in that transaction
  paid.set(digest(1), { player: b.address });
  assert.equal((await start(a, digest(1))).status, 402);                       // someone else's payment
  paid.set(digest(2), { player: a.address });
  const s1 = await start(a, digest(2));
  assert.equal(s1.status, 200); assert.equal(s1.body.mode, "prize"); assert.equal(s1.body.week, Quests.weekNumber(now()));
  // asking again (the first answer got lost) gives back the same run, until it's flown
  const again = await start(a, digest(2));
  assert.equal(again.body.runId, s1.body.runId); assert.equal(again.body.again, true);
  assert.equal((await start(b, digest(2))).status, 409);                       // not b's payment to use
  const f = await finish(a, s1.body.runId, 300);
  assert.equal(f.status, "validated"); assert.equal(f.mode, "prize"); assert.equal(f.quests, null); assert.equal(f.chain, null); assert.equal(f.rank, 1);
  const used = await start(a, digest(2));
  assert.equal(used.status, 409); assert.match(used.body.error, /already flown/);
  // a payment from an earlier week doesn't start a run (a few minutes' grace after Monday 00:00 UTC)
  paid.set(digest(3), { player: a.address, week: Quests.weekNumber(now()) - 1 });
  assert.equal((await start(a, digest(3))).status, 409);
  advance(Quests.nextWeekAt(now()) - now() + 5 * 60_000);
  paid.set(digest(4), { player: a.address, week: Quests.weekNumber(now()) - 1 });
  const late = await start(a, digest(4));
  assert.equal(late.status, 200); assert.equal(late.body.week, Quests.weekNumber(now()) - 1);
});

test("two modes, two weekly boards: Prize runs skip quests and banked lives, and don't touch Free mode's Ranks", async () => {
  const { call, join, fly, flyPrize, advance, now } = setup();
  const a = await join("mode-a", "ModeA"), b = await join("mode-b", "ModeB");
  const q0 = (await call("GET", "/api/quests", null, a.token)).body;
  const f = await fly(a, 500);
  assert.equal(f.status, "validated"); assert.ok(f.quests);                  // Free mode: quests progress
  const q1 = (await call("GET", "/api/quests", null, a.token)).body;
  const pa = [await flyPrize(a, 200)], pb = await flyPrize(b, 900); pa.push(await flyPrize(a, 1200), await flyPrize(a, 100));
  const bestA = Math.max(...pa.map((r) => r.points));   // points come from the replay: metres + 50 per near miss
  const q2 = (await call("GET", "/api/quests", null, a.token)).body;
  assert.deepEqual(q2, q1);                                                    // Prize runs don't move quests or lives
  assert.notDeepEqual(q1, q0);
  const free = (await call("GET", "/api/ranks?mode=free", null, a.token)).body;
  assert.deepEqual(free.entries.map((e) => [e.username, e.points]), [["ModeA", f.points]]);
  const pz = (await call("GET", "/api/ranks?mode=prize", null, b.token)).body;
  assert.equal(pz.mode, "prize"); assert.equal(pz.current, true); assert.equal(pz.endsAt, Quests.nextWeekAt(now()));
  // each pilot's best Prize run, best first (points are the replay's: the autopilot can crash short of the distance asked)
  const want = [["ModeA", bestA], ["ModeB", pb.points]].sort((x, y) => y[1] - x[1]);
  assert.deepEqual(pz.entries.map((e) => [e.username, e.points]), want);
  assert.equal(pz.me.rank, want.findIndex((e) => e[0] === "ModeB") + 1);
  // the all-time board (Free mode) never sees Prize runs
  const all = (await call("GET", "/api/leaderboard")).body;
  assert.deepEqual(all.entries.map((e) => e.points), [f.points]);
  // a new week, new boards; last week's can still be read
  const w = pz.week;
  advance(Quests.nextWeekAt(now()) - now() + 1000);
  assert.equal((await call("GET", "/api/ranks?mode=prize")).body.entries.length, 0);
  assert.equal((await call("GET", "/api/ranks?mode=prize&week=" + w)).body.entries.length, 2);
  assert.equal((await call("GET", "/api/ranks?mode=prize&week=" + (w + 5))).status, 400);
});

test("prize: the week's top 10 Prize players share the sponsor part plus every run fee", async () => {
  let players = [];
  const s = setup({ chain: () => ({ sponsor: String(50_000n * E9), fees: String(BigInt(players.length) * 50n * E9), runs: String(players.length), players }) });
  const { call, join, flyPrize, fly, prize, advance, now } = s;
  const conf = (await call("GET", "/api/config")).body.prize;
  assert.equal(conf.network, "mainnet"); assert.equal(conf.coin, LOFI_COIN); assert.equal(conf.decimals, 9); assert.equal(conf.pool, ENV.PRIZE_POOL);
  const pilots = [];
  for (let i = 0; i < 12; i++) pilots.push(await join("pz-" + i, "Pz_" + i));
  for (let i = 0; i < 12; i++) await flyPrize(pilots[i], 100 + i * 10);      // Pz_11 flies furthest
  await fly(pilots[0], 5000);                                                  // a Free run doesn't count for the prize
  players = pilots.map((p) => p.address);

  const r = (await call("GET", "/api/prize", null, pilots[5].token)).body;
  assert.equal(r.enabled, true); assert.equal(r.open, true); assert.equal(r.text.runFee, "50");
  // 10% of the sponsor balance (5,000) + 12 run fees of 50 (600)
  assert.equal(r.plan.sponsorAmount, String(5000n * E9)); assert.equal(r.plan.feesAmount, String(600n * E9)); assert.equal(r.text.total, "5,600");
  assert.deepEqual(r.plan.winners.map((e) => e.name), ["Pz_11", "Pz_10", "Pz_9", "Pz_8", "Pz_7", "Pz_6", "Pz_5", "Pz_4", "Pz_3", "Pz_2"]);
  assert.equal(r.plan.winners[0].amount, String(1680n * E9));
  assert.equal(r.plan.winners.reduce((a, e) => a + BigInt(e.amount), 0n), 5600n * E9);
  assert.deepEqual(r.me, { address: pilots[5].address, rank: 7, points: 150 });

  // a fixed weekly sponsor part, capped by the pool; with no Prize players there's no prize
  const fixed = setup({ chain: () => ({ sponsor: String(800n * E9) }), env: { ...ENV, PRIZE_OPEN_WEEKLY: "1000" } });
  assert.equal((await fixed.call("GET", "/api/prize")).body.plan.total, "0");
  const fx = await fixed.join("fx-1", "Fixed1"); await fixed.flyPrize(fx, 100);
  // (the stand-in chain lists no players, so the run doesn't qualify: winners must have paid on-chain)
  assert.equal((await fixed.call("GET", "/api/prize")).body.plan.winners.length, 0);

  // the payout view shows the week while it runs (not payable), then once it's over, with the same winners, read fresh from the chain
  const w = r.week;
  assert.equal((await call("GET", "/api/prize/week?w=" + w)).body.final, false);
  assert.equal((await call("GET", "/api/prize/week?w=" + (w + 1))).status, 400);
  advance(Quests.nextWeekAt(now()) - now() + 1000);
  const done = (await call("GET", "/api/prize/week?w=" + w)).body;
  assert.equal(done.plan.week, w);
  assert.deepEqual(done.plan.winners.map((e) => e.address), r.plan.winners.map((e) => e.address));
  assert.ok(prize.calls.some(([wk, o]) => wk === w && o && o.fresh));
});

test("prize: a chain error is a clear 503, and a failed payment check never loses the payment", async () => {
  const s = setup({ chain: () => { throw new Error("boom"); } });
  const e = await s.call("GET", "/api/prize");
  assert.equal(e.status, 503); assert.match(e.body.error, /prize pool/);
  const p = await s.join("err-1", "ErrOne");
  s.prize.runPayment = async () => { throw new Error("fullnode down"); };
  const r = await s.call("POST", "/api/run/start", { mode: "prize", payment: digest(9) }, p.token);
  assert.equal(r.status, 503); assert.match(r.body.error, /payment is safe/);
  s.prize.runPayment = async () => ({ week: Quests.weekNumber(s.now()), fee: "1", run: 1 });
  assert.equal((await s.call("POST", "/api/run/start", { mode: "prize", payment: digest(9) }, p.token)).status, 200);   // the retry works
});

test("prize: reads the Pool, the week's fees and players, and RunBought payments from Sui (BCS laid out like prize.move)", async () => {
  const { bcs } = await import("@mysten/sui/bcs");
  const { prizePool, PoolBcs, WeekBcs, RunBoughtBcs } = await import("../server/prize.mjs");
  const A = (h) => "0x" + h.repeat(64 / h.length);
  const pool = PoolBcs.serialize({ id: A("d4"), sponsor: { value: 5000n }, run_fee: 250n, weeks: { id: A("e1"), size: 1n }, paid: { id: A("e2"), size: 1n },
    total_deposited: 9000n, total_paid: 4000n }).toBytes();
  const players = [A("a1"), A("a2")];
  const ev = (o) => ({ eventType: "0xc3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3::prize::RunBought", bcs: RunBoughtBcs.serialize(o).toBytes() });
  let tries = 0;
  const client = { core: {
    async getObject({ objectId }) { assert.equal(objectId, A("d4")); return { object: { content: pool } }; },
    async getDynamicField({ parentId, name }) {
      assert.equal(name.type, "u64");
      const w = bcs.u64().parse(name.bcs);
      if (parentId === A("e1") && w === "7") return { dynamicField: { value: { bcs: WeekBcs.serialize({ fees: { value: 500n }, players: { id: A("e3"), size: 2n }, runs: 3n }).toBytes() } } };
      if (parentId === A("e2") && w === "6") return { dynamicField: { value: { bcs: bcs.bool().serialize(true).toBytes() } } };
      throw new Error("Dynamic field not found");
    },
    async listDynamicFields({ parentId, cursor }) {
      assert.equal(parentId, A("e3"));
      return cursor ? { dynamicFields: [{ name: { bcs: bcs.Address.serialize(players[1]).toBytes() } }], hasNextPage: false }
        : { dynamicFields: [{ name: { bcs: bcs.Address.serialize(players[0]).toBytes() } }], hasNextPage: true, cursor: "c1" };
    },
    async getTransaction({ digest }) {
      if (digest === "slow" && tries++ < 2) throw new Error("Transaction not found");
      if (digest === "failed") return { $kind: "FailedTransaction", FailedTransaction: { status: { success: false } } };
      const other = { pool: A("99"), week: 7n, player: players[0], fee: 250n, run: 1n };
      return { $kind: "Transaction", Transaction: { status: { success: true }, events: [
        { eventType: "0x2::coin::Whatever", bcs: new Uint8Array() }, ev(other), ev({ ...other, pool: A("d4"), run: 2n })] } };
    },
  } };
  const pz = prizePool({ client, poolId: A("d4"), packageId: "0xc3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3", sleep: async () => {} });
  assert.deepEqual(await pz.state(7), { sponsor: "5000", runFee: "250", totalDeposited: "9000", totalPaid: "4000", week: 7, fees: "500", runs: "3", players, paid: false });
  const w6 = await pz.state(6);
  assert.equal(w6.paid, true); assert.equal(w6.fees, "0"); assert.deepEqual(w6.players, []);
  assert.deepEqual(await pz.runPayment("ok", players[0]), { week: 7, fee: "250", run: 2 });   // this pool's event, not the other pool's
  assert.equal(await pz.runPayment("ok", players[1]), null);                                   // not this player's payment
  assert.equal(await pz.runPayment("failed", players[0]), null);
  assert.deepEqual(await pz.runPayment("slow", players[0]), { week: 7, fee: "250", run: 2 });  // waits for the fullnode
});

test("the Cup stays locked until the prize pool has a deposit, and a payment made meanwhile still flies once it opens", async () => {
  let sponsor = "0";
  const s = setup({ chain: () => ({ sponsor }) });
  const p = await s.join("early", "Early");
  const info = await s.call("GET", "/api/prize", null, p.token);
  assert.equal(info.body.open, false); assert.equal(info.body.waiting, "deposit");
  s.paid.set(digest(91), { player: p.address });
  const r = await s.call("POST", "/api/run/start", { mode: "prize", payment: digest(91) }, p.token);
  assert.equal(r.status, 409); assert.match(r.body.error, /prize pool is funded/);
  sponsor = String(500n * 1_000_000_000n);   // the admin deposits
  assert.equal((await s.call("GET", "/api/prize?fresh=1", null, p.token)).body.open, true);
  assert.equal((await s.call("POST", "/api/run/start", { mode: "prize", payment: digest(91) }, p.token)).status, 200);
});

test("run log: Cup runs are recorded on Sui too, as mode 1 with the week they were paid for", async () => {
  const { RecordBcs } = await import("../server/runlog.mjs");
  const sent = [], pending = [];
  const recorder = { async submit(items) { sent.push(...items); return "D" + sent.length; } };
  const s = setup({ env: { ...ENV, REFEREE_SEED: "11".repeat(32), RUNLOG_PACKAGE: "0x" + "e5".repeat(32), RUNLOG_OBJECT: "0x" + "d4".repeat(32) },
    extra: { recorder, defer: (p) => pending.push(p), walrus: { enabled: false, store: async () => "", url: () => null } } });
  const p = await s.join("cup-log", "CupLogger");
  const r = await s.flyPrize(p, 150);
  assert.equal(r.mode, "prize"); assert.equal(r.onchain.state, "queued");
  while (pending.length) await pending.shift();
  const rec = RecordBcs.parse(Buffer.from(sent[0].record, "hex"));
  assert.equal(rec.mode, 1); assert.equal(rec.week, String(r.week)); assert.equal(rec.points, String(r.points));
});

test("Cup runs are replayed by the referee like every run: the game's own numbers are ignored, and a faked run is refused and never recorded", async () => {
  const { fly } = await import("./fly.mjs");
  const { RecordBcs } = await import("../server/runlog.mjs");
  const crypto = await import("node:crypto");
  const mainnet = [], pending = [];
  const cupRecorder = { async submit(items) { mainnet.push(...items); return "MainnetDigest" + mainnet.length; } };
  const idOf = (b) => "id_" + crypto.createHash("sha256").update(b).digest("hex").slice(0, 20);
  const walrus = { enabled: true, idOf: async (b) => idOf(b), async store(b) { return idOf(b); }, url: (id) => (id ? "https://agg/v1/blobs/" + id : null) };
  const s = setup({ env: { ...ENV, REFEREE_SEED: "11".repeat(32), RUNLOG_PACKAGE: "0x" + "e5".repeat(32), RUNLOG_OBJECT: "0x" + "d4".repeat(32),
    CUP_LOG_PACKAGE: "0x" + "c8".repeat(32), CUP_LOG_OBJECT: "0x" + "c7".repeat(32) },
    extra: { recorder: { async submit() { return "TestnetDigest"; } }, cupRecorder, walrus, defer: (q) => pending.push(q) } });
  const p = await s.join("cup-referee", "CupReferee");
  let k = 900;
  const start = async () => {
    const d = digest(++k); s.paid.set(d, { player: p.address });
    const r = await s.call("POST", "/api/run/start", { mode: "prize", payment: d }, p.token);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const t = JSON.parse(Buffer.from(r.body.runId.split(".")[0], "base64url").toString());
    return { runId: r.body.runId, seed: t.sd, opts: { bankLives: t.bk || 0, rules: t.rv || 1, perks: t.pk || [], xpMul: t.xm || 1 } };
  };
  const send = (runId, path, extra = {}) => s.call("POST", "/api/run/finish", { runId, path, ...extra }, p.token);

  // an honest Cup run that claims far more than it flew: the referee counts what its replay flew
  const a = await start(), flown = fly(a.seed, { ...a.opts, meters: 400 });
  s.advance(flown.result.durationMs + 1000);
  const ok = (await send(a.runId, flown.path, { meters: 99_999, nearMisses: 500 })).body;
  assert.equal(ok.status, "validated");
  assert.equal(ok.meters, flown.result.meters); assert.equal(ok.nearMisses, flown.result.nearMisses);
  assert.ok(ok.points < 99_999);

  // a path flown in another world doesn't fit this run's: refused
  const b = await start(), other = fly("0123456789abcdef0123456789abcdef", { ...b.opts, meters: 1500 });
  s.advance(other.result.durationMs + 1000);
  const wrong = (await send(b.runId, other.path)).body;
  assert.equal(wrong.status, "rejected"); assert.match(wrong.reason, /doesn.t match|boost card|faster than/);

  // a rocket that moves faster than it can fly: refused
  const c = await start();
  s.advance(5000);
  const tele = (await send(c.runId, Buffer.from(new Uint8Array(new Int8Array([0, 0, 120, 0, 0, 0]).buffer)).toString("base64"))).body;
  assert.equal(tele.status, "rejected"); assert.match(tele.reason, /faster than it can fly/);

  // only the honest run is on the Cup board and in the Cup's run log on mainnet, with the replay's numbers
  while (pending.length) await pending.shift();
  const board = (await s.call("GET", "/api/ranks?mode=prize")).body.entries;
  assert.equal(board.length, 1); assert.equal(board[0].points, ok.points);
  assert.equal(mainnet.length, 1);
  const rec = RecordBcs.parse(Buffer.from(mainnet[0].record, "hex"));
  assert.equal(rec.mode, 1); assert.equal(rec.meters, String(flown.result.meters)); assert.equal(rec.points, String(ok.points));
});

test("run log: with the Cup's own run log on Sui mainnet, Cup runs are recorded there (Cruise stays on testnet) and their replay files are kept", async () => {
  const { RecordBcs } = await import("../server/runlog.mjs");
  const crypto = await import("node:crypto"), zlib = await import("node:zlib");
  const TESTLOG = "0x" + "d4".repeat(32), CUPLOG = "0x" + "c7".repeat(32), CUPPKG = "0x" + "c8".repeat(32);
  const testnet = [], mainnet = [], pending = [], files = new Map();
  const recorder = { async submit(items) { testnet.push(...items); return "TestnetDigest" + testnet.length; } };
  const cupRecorder = { async submit(items) { mainnet.push(...items); return "MainnetDigest" + mainnet.length; } };
  const idOf = (b) => "id_" + crypto.createHash("sha256").update(b).digest("hex").slice(0, 20);
  const walrus = { enabled: true, idOf: async (b) => idOf(b), async store(b) { files.set(idOf(b), Buffer.from(b)); return idOf(b); }, url: (id) => (id ? "https://agg/v1/blobs/" + id : null) };
  const s = setup({ env: { ...ENV, REFEREE_SEED: "11".repeat(32), RUNLOG_PACKAGE: "0x" + "e5".repeat(32), RUNLOG_OBJECT: TESTLOG, CUP_LOG_PACKAGE: CUPPKG, CUP_LOG_OBJECT: CUPLOG },
    extra: { recorder, cupRecorder, walrus, defer: (p) => pending.push(p) } });
  assert.deepEqual((await s.call("GET", "/api/config")).body.cupLog, { network: "mainnet", package: CUPPKG, object: CUPLOG, explorer: "https://suiscan.xyz/mainnet" });
  const p = await s.join("cup-main", "CupMain");
  const cup = await s.flyPrize(p, 150), cruise = await s.fly(p, 120);
  while (pending.length) await pending.shift();
  // one record each, each signed for its own log (the contract refuses a record signed for another log)
  assert.equal(mainnet.length, 1); assert.equal(testnet.length, 1);
  const m = RecordBcs.parse(Buffer.from(mainnet[0].record, "hex")), t = RecordBcs.parse(Buffer.from(testnet[0].record, "hex"));
  assert.equal(m.mode, 1); assert.equal(m.log, CUPLOG); assert.equal(m.points, String(cup.points)); assert.equal(m.week, String(cup.week));
  assert.equal(t.mode, 0); assert.equal(t.log, TESTLOG);
  // the game-over card links each run to the network it's on
  const oc = (await s.call("GET", "/api/run/onchain?run=" + cup.onchain.run)).body;
  assert.equal(oc.state, "recorded"); assert.equal(oc.network, "mainnet"); assert.equal(oc.runLog, CUPLOG);
  assert.equal(oc.txUrl, "https://suiscan.xyz/mainnet/tx/MainnetDigest1"); assert.equal(oc.fileState, "stored");
  const oc2 = (await s.call("GET", "/api/run/onchain?run=" + cruise.onchain.run)).body;
  assert.equal(oc2.network, "testnet"); assert.equal(oc2.txUrl, "https://suiscan.xyz/testnet/tx/TestnetDigest1"); assert.equal(oc2.file, null);
  // the Cup run's replay file is kept by the server as well: the same referee-signed record that's on Walrus, which
  // replays to the points on mainnet (its path matches the path hash in the mainnet record)
  assert.equal(oc.file, "/api/run/file?run=" + cup.onchain.run);
  const kept = await s.call("GET", oc.file);
  assert.equal(kept.status, 200);
  assert.deepEqual(kept.body, JSON.parse(files.get(oc.blobId).toString()));
  const { record, sig } = kept.body;
  const pub = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(record.referee, "hex")]), format: "der", type: "spki" });
  assert.ok(crypto.verify(null, Buffer.from(JSON.stringify(record)), pub, Buffer.from(sig, "hex")));
  assert.equal(record.runLog, CUPLOG); assert.equal(record.runLogNetwork, "mainnet");
  const raw = zlib.gunzipSync(Buffer.from(record.path, "base64"));
  assert.equal(crypto.createHash("sha256").update(raw).digest("hex"), Buffer.from(m.path_hash).toString("hex"));
  assert.equal((await s.call("GET", "/api/run/file?run=" + cruise.onchain.run)).status, 404);   // Cruise files are on Walrus only
});

test("Cup (audit): one payment is one try, and a week is paid only once its board is final", async () => {
  const s = setup(), p = await s.join("cup-once", "CupOnce");
  s.paid.set(digest(40), { player: p.address });
  const first = await s.call("POST", "/api/run/start", { mode: "prize", payment: digest(40) }, p.token);
  assert.equal(first.status, 200);
  // a lost answer can be asked for again straight away (same run) ...
  assert.equal((await s.call("POST", "/api/run/start", { mode: "prize", payment: digest(40) }, p.token)).body.runId, first.body.runId);
  // ... but not later: by then the world (its seed) is known, and handing it out again would let a player rehearse it
  s.advance(31_000);
  const late = await s.call("POST", "/api/run/start", { mode: "prize", payment: digest(40) }, p.token);
  assert.equal(late.status, 409); assert.match(late.body.error, /already started/);
  // the run that did start can still be finished, and the board keeps its run id so the admin can check it before paying
  const f = await s.finish(p, first.body.runId, 200);
  assert.equal(f.status, "validated");
  const w = f.week;
  // right after the week ends, runs started in its last minutes can still land: no payout yet
  s.advance(Quests.nextWeekAt(s.now()) - s.now() + 1000);
  const soon = (await s.call("GET", "/api/prize/week?w=" + w)).body;
  assert.equal(soon.final, false); assert.ok(soon.finalAt > s.now());
  s.advance(soon.finalAt - s.now() + 1);
  assert.equal((await s.call("GET", "/api/prize/week?w=" + w)).body.final, true);
});

test("Cup (audit): a run for a week that is already final doesn't change its board", async () => {
  const s = setup(), p = await s.join("cup-late", "CupLate");
  // paid in the last minute of the week, started in the grace period
  s.advance(Quests.nextWeekAt(s.now()) - s.now() - 60_000);
  s.paid.set(digest(41), { player: p.address });
  const r = await s.call("POST", "/api/run/start", { mode: "prize", payment: digest(41) }, p.token);
  assert.equal(r.status, 200);
  s.advance(3 * 3_600_000);   // past the week's final time (and the run token's 2 hours)
  const f = await s.finish(p, r.body.runId, 200);
  assert.notEqual(f.status, "validated");
});

test("Cup: a transaction that buys several runs starts one run per payment, each flown once", async () => {
  const s = setup(), p = await s.join("cup-multi", "CupMulti");
  const d = digest(50);
  s.prize.runPayments = async (dg, player) => (dg === d && player === p.address
    ? [1, 2, 3].map((run) => ({ week: Quests.weekNumber(s.now()), fee: String(50n * E9), run })) : []);
  const start = () => s.call("POST", "/api/run/start", { mode: "prize", payment: d }, p.token);
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const r = await start();
    assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(!r.body.again);
    ids.push(r.body.runId);
    assert.equal((await s.finish(p, r.body.runId, 100 + i * 50)).status, "validated");
  }
  assert.equal(new Set(ids).size, 3, "three different runs, one per payment");
  const fourth = await start();
  assert.equal(fourth.status, 409); assert.match(fourth.body.error, /already flown/);
  // and another pilot can't use any of them
  const q = await s.join("cup-multi-2", "CupMultiB");
  assert.equal((await s.call("POST", "/api/run/start", { mode: "prize", payment: d }, q.token)).status, 409);
});

// ---- Cup bot check and review ----
const tokenOf = (runId) => JSON.parse(Buffer.from(runId.split(".")[0], "base64url").toString());
const reviewText = (w, run, decision, at, pool = ENV.PRIZE_POOL) =>
  ["Space Surf Cup review", "Pool: " + pool, "Week: " + w, "Run: " + run, "Decision: " + decision, "Time: " + at].join("\n");
// A Cup world with a review admin; `cup(p, meters, hands)` pays for and flies a Cup run: on the game's keyboard (a person)
// when `hands` is set, else with the test autopilot (which writes its path directly, so the bot check flags it)
async function cupWorld() {
  const players = [], admin = testWallet("cup-admin");
  const s = setup({ chain: () => ({ players }) });
  s.prize.isAdmin = async (a) => a === admin.address;
  let n = 900;
  const cup = async (p, meters, hands) => {
    const d = digest(++n); s.paid.set(d, { player: p.address });
    if (!players.includes(p.address)) players.push(p.address);
    const st = await s.call("POST", "/api/run/start", { mode: "prize", payment: d }, p.token);
    assert.equal(st.status, 200, JSON.stringify(st.body));
    const t = tokenOf(st.body.runId), body = { runId: st.body.runId, meters, durationMs: 1, nearMisses: 0, stardust: 0, bankLivesUsed: 0 };
    if (hands) body.path = flyByHand(t.sd, { mode: hands, meters, bankLives: t.bk || 0, rules: t.rv }).path;
    s.advance(120_000);
    return (await s.call("POST", "/api/run/finish", body, p.token)).body;
  };
  const review = async (wallet, w, run, decision, { at = s.now(), message } = {}) => {
    const m = message || reviewText(w, run, decision, at);
    return s.call("POST", "/api/prize/review", { address: wallet.address, message: m, signature: await wallet.signPersonalMessage(m) });
  };
  const weekOver = async (w) => { s.advance(Quests.nextWeekAt(s.now()) - s.now() + 4 * 3_600_000); return (await s.call("GET", "/api/prize/week?w=" + w)).body; };
  return { s, admin, cup, review, weekOver };
}

test("Cup (bot check): a flagged winning run holds the week's payout until the Cup admin disqualifies it", async () => {
  const { s, admin, cup, review, weekOver } = await cupWorld();
  const bot = await s.join("cup-bot", "Botty"), ann = await s.join("cup-ann", "Ann"), ben = await s.join("cup-ben", "Ben");
  const b = await cup(bot, 900), a = await cup(ann, 300, "keys"), c = await cup(ben, 250, "mouse");
  assert.equal(b.status, "validated"); assert.equal(b.inReview, true);   // the referee accepts it: legal moves, but bot-like
  assert.equal(a.status, "validated"); assert.equal(a.inReview, undefined, "a run on the game's keyboard isn't flagged");
  assert.equal(c.inReview, undefined, "nor one on its mouse");
  const w = b.week;
  // players see it's in review on the Cup board
  const board = (await s.call("GET", "/api/ranks?mode=prize&week=" + w)).body.entries;
  assert.equal(board.find((e) => e.username === "Botty").inReview, true);
  assert.ok(board.filter((e) => e.username !== "Botty").every((e) => !e.inReview));
  // the week is final, but its payout waits for the review
  const week = await weekOver(w);
  assert.equal(week.final, true); assert.equal(week.plan.ready, false); assert.equal(week.plan.review.pending, 1);
  const top = week.plan.winners[0];
  assert.equal(top.name, "Botty"); assert.equal(top.review, "pending"); assert.ok(top.flags.some((f) => f.code === "full-speed"));
  assert.equal(week.flagged.length, 1);
  // the reviewer can see how it moved
  const tr = (await s.call("GET", "/api/prize/trace?run=" + top.run)).body;
  assert.ok(tr.check.flags.length && tr.trace.x.length > 100, JSON.stringify(tr).slice(0, 200));
  assert.equal((await s.call("GET", "/api/prize/trace?run=" + week.plan.winners[1].run)).status, 404);   // unflagged runs aren't kept
  // only the wallet holding the Cup's admin key decides, with a fresh signature of that exact decision
  assert.equal((await review(testWallet("cup-ann"), w, top.run, "disqualify")).status, 403);
  assert.equal((await review(admin, w, top.run, "disqualify", { at: s.now() - 11 * 60_000 })).status, 400);
  const forged = reviewText(w, top.run, "disqualify", s.now());
  assert.equal((await s.call("POST", "/api/prize/review", { address: admin.address, message: forged, signature: await admin.signPersonalMessage(forged + " ") })).status, 401);
  assert.equal((await review(admin, w, top.run, "disqualify", { message: reviewText(w, top.run, "disqualify", s.now(), "0x" + "ee".repeat(32)) })).status, 400);
  const dq = await review(admin, w, top.run, "disqualify");
  assert.equal(dq.status, 200, JSON.stringify(dq.body));
  // gone from the board; the people move up and the week can be paid
  const after = (await s.call("GET", "/api/prize/week?w=" + w)).body;
  assert.equal(after.plan.ready, true); assert.equal(after.plan.review.pending, 0);
  assert.deepEqual(after.plan.winners.map((e) => e.name).sort(), ["Ann", "Ben"]);
  assert.equal(after.disqualified[0].address, bot.address);
  assert.ok(!(await s.call("GET", "/api/ranks?mode=prize&week=" + w)).body.entries.some((e) => e.username === "Botty"));
  assert.equal((await review(admin, w, top.run, "disqualify")).body.already, true);
});

test("Cup (bot check): a disqualified pilot's later runs that week stay off the board; a cleared run is paid as normal", async () => {
  const { s, admin, cup, review, weekOver } = await cupWorld();
  const bot = await s.join("cup-bot2", "Botty"), pro = await s.join("cup-pro", "Pro"), ann = await s.join("cup-ann2", "Ann");
  const b = await cup(bot, 600), p = await cup(pro, 700), a = await cup(ann, 200, "keys");
  assert.equal(b.inReview, true); assert.equal(p.inReview, true); assert.equal(a.inReview, undefined);
  const w = b.week;
  const run = (name) => s.call("GET", "/api/prize/week?w=" + w).then((r) => r.body.plan.winners.find((e) => e.name === name).run);
  // reviewed during the week: one is cleared (say, a very good player), the other disqualified
  const cupDecide = async (name, decision) => (await review(admin, w, await run(name), decision)).status;
  assert.equal(await cupDecide("Pro", "clear"), 200);
  assert.equal(await cupDecide("Botty", "disqualify"), 200);
  const again = await cup(bot, 800);
  assert.equal(again.status, "validated"); assert.equal(again.rank, null); assert.match(again.note, /disqualified/);
  const week = await weekOver(w);
  assert.equal(week.plan.ready, true);
  assert.deepEqual(week.plan.winners.map((e) => [e.name, e.review || null]), [["Pro", "clear"], ["Ann", null]]);
  assert.ok(!(await s.call("GET", "/api/ranks?mode=prize&week=" + w)).body.entries.some((e) => e.inReview));
  // once paid, decisions are closed
  s.prize.state = async (wk) => ({ sponsor: String(SPONSOR), runFee: String(50n * E9), totalDeposited: "0", totalPaid: "0", paid: true, fees: "0", runs: "0", players: [], week: wk });
  assert.equal((await review(admin, w, week.plan.winners[1].run, "disqualify")).status, 409);
});
