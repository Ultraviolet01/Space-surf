import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/core.mjs";
import { memoryStore } from "../server/store.mjs";
import { testWallet } from "./wallet.mjs";
import { splitPrize, formatUnits, SPLIT, LOFI_COIN } from "../server/prize.mjs";
import Quests from "../public/js/quests.js";

const E9 = 1_000_000_000n;
const ENV = { PRIZE_PACKAGE: "0x" + "c3".repeat(32), PRIZE_POOL: "0x" + "d4".repeat(32) };

function setup(chain, env = ENV, startAt = 1_700_000_000_000) {
  let t = startAt;
  const prize = { calls: [], async state(week, opts) { this.calls.push([week, opts]); return { totalDeposited: "0", totalPaid: "0", paid: false, fees: "0", entrants: [], entryFee: "0", ...chain(week), week }; } };
  const app = createApp({ store: memoryStore(), secret: "s3cret", now: () => t, env, sui: null, prize });
  const call = async (method, path, body, token) => {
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
  const fly = async (p, meters) => {
    const runId = (await call("POST", "/api/run/start", {}, p.token)).body.runId;
    t += 120_000;
    return (await call("POST", "/api/run/finish", { runId, meters, durationMs: 119_000, nearMisses: 0 }, p.token)).body;
  };
  return { call, join, fly, prize, advance: (ms) => { t += ms; }, now: () => t };
}

test("prize split matches the contract: 30/20/12/8/6/6/5/5/4/4, scaled for fewer winners, dust to first", () => {
  assert.equal(SPLIT.reduce((a, b) => a + b), 10000);
  assert.deepEqual(splitPrize(100000n, 10).map(Number), [30000, 20000, 12000, 8000, 6000, 6000, 5000, 5000, 4000, 4000]);
  assert.deepEqual(splitPrize(1001n, 2).map(Number), [601, 400]);          // same numbers as prize_tests.move
  assert.deepEqual(splitPrize(1500n, 3).map(Number), [727, 483, 290]);
  assert.deepEqual(splitPrize(0n, 3).map(Number), [0, 0, 0]);
  for (const n of [1, 3, 7, 10]) assert.equal(splitPrize(123456789n, n).reduce((a, b) => a + b), 123456789n);
  assert.equal(formatUnits(1234n * E9 + 500_000_000n), "1,234.5");
  assert.equal(formatUnits(0n), "0");
});

test("prize: off until the pool is configured", async () => {
  const { call } = setup(() => ({ sponsor: "0" }), {});
  const r = await call("GET", "/api/prize");
  assert.equal(r.status, 200); assert.equal(r.body.enabled, false);
  assert.equal((await call("GET", "/api/config")).body.prize, null);
  assert.equal((await call("GET", "/api/prize/week?w=1")).status, 404);
});

test("prize: this week's top 10 win the open prize, entrants share the entry fees", async () => {
  const pilots = [];
  let entrants = [];
  const { call, join, fly, prize, advance, now } = setup(() => ({ sponsor: String(50_000n * E9), entryFee: String(100n * E9), fees: String(BigInt(entrants.length) * 100n * E9), entrants }));
  const conf = (await call("GET", "/api/config")).body.prize;
  assert.equal(conf.network, "mainnet"); assert.equal(conf.coin, LOFI_COIN); assert.equal(conf.decimals, 9); assert.equal(conf.pool, ENV.PRIZE_POOL);

  for (let i = 0; i < 12; i++) pilots.push(await join("pz-" + i, "Pz_" + i));
  for (let i = 0; i < 12; i++) await fly(pilots[i], 100 + i * 10);      // Pz_11 flies furthest
  await fly(pilots[0], 50);                                              // a worse run doesn't replace a pilot's best
  entrants = [pilots[2].address, pilots[5].address, pilots[11].address];

  const r = (await call("GET", "/api/prize", null, pilots[5].token)).body;
  assert.equal(r.enabled, true);
  assert.equal(r.week, Quests.weekNumber(now()));
  assert.equal(r.endsAt, Quests.nextWeekAt(now()));
  assert.equal(r.players, 12);
  // the open prize is 10% of the sponsor balance by default: 5,000 LOFI
  assert.equal(r.plan.openAmount, String(5000n * E9)); assert.equal(r.text.open, "5,000");
  assert.equal(r.plan.open.length, 10);
  assert.deepEqual(r.plan.open.map((e) => e.name), ["Pz_11", "Pz_10", "Pz_9", "Pz_8", "Pz_7", "Pz_6", "Pz_5", "Pz_4", "Pz_3", "Pz_2"]);
  assert.equal(r.plan.open[0].amount, String(1500n * E9));
  assert.equal(r.plan.open.reduce((a, e) => a + BigInt(e.amount), 0n), 5000n * E9);
  assert.deepEqual(r.plan.open.filter((e) => e.entered).map((e) => e.name), ["Pz_11", "Pz_5", "Pz_2"]);
  // the entrants' prize: all 300 LOFI of entry fees, to the entrants in their own order
  assert.equal(r.plan.entrantsAmount, String(300n * E9));
  assert.deepEqual(r.plan.entrants.map((e) => [e.name, e.rank]), [["Pz_11", 1], ["Pz_5", 2], ["Pz_2", 3]]);
  assert.equal(r.plan.entrants.reduce((a, e) => a + BigInt(e.amount), 0n), 300n * E9);
  assert.deepEqual(r.me, { address: pilots[5].address, rank: 7, points: 150, entered: true });
  assert.equal(r.text.entryFee, "100");

  // a fixed weekly open prize, capped by the sponsor balance
  const fixed = setup(() => ({ sponsor: String(800n * E9) }), { ...ENV, PRIZE_OPEN_WEEKLY: "1000" });
  const a = await fixed.join("fx-1", "Fixed1"); await fixed.fly(a, 100);
  assert.equal((await fixed.call("GET", "/api/prize")).body.plan.openAmount, String(800n * E9));

  // the payout view only opens once the week is over, and then shows the same winners
  const w = r.week;
  assert.equal((await call("GET", "/api/prize/week?w=" + w)).status, 400);
  advance(Quests.nextWeekAt(now()) - now() + 1000);
  const done = (await call("GET", "/api/prize/week?w=" + w)).body;
  assert.equal(done.plan.week, w);
  assert.deepEqual(done.plan.open.map((e) => e.address), r.plan.open.map((e) => e.address));
  assert.equal(done.endsAt, Quests.nextWeekAt(Quests.nextWeekAt(0) + (w - 1) * 7 * 86_400_000));
  assert.ok(prize.calls.some(([wk, o]) => wk === w && o && o.fresh));    // the payout view always reads the chain fresh
  // runs in the new week start a new board
  await fly(pilots[0], 999);
  const next = (await call("GET", "/api/prize")).body;
  assert.equal(next.week, w + 1); assert.equal(next.players, 1); assert.equal(next.plan.open[0].name, "Pz_0");
});

test("prize: no winners, no prize; a chain error is a clear 503", async () => {
  const { call } = setup(() => ({ sponsor: String(1000n * E9) }));
  const r = (await call("GET", "/api/prize")).body;
  assert.equal(r.plan.open.length, 0); assert.equal(r.plan.openAmount, "0");
  const bad = setup(() => { throw new Error("boom"); });
  const e = await bad.call("GET", "/api/prize");
  assert.equal(e.status, 503); assert.match(e.body.error, /prize pool/);
});

test("prize: reads the Pool, the week's entry fees and entrants from Sui (BCS laid out like prize.move)", async () => {
  const { bcs } = await import("@mysten/sui/bcs");
  const { prizePool, PoolBcs } = await import("../server/prize.mjs");
  const A = (h) => "0x" + h.repeat(64 / h.length);
  const Week = bcs.struct("Week", { fees: bcs.struct("Balance", { value: bcs.u64() }), entrants: bcs.struct("Table", { id: bcs.Address, size: bcs.u64() }), count: bcs.u64() });
  const pool = PoolBcs.serialize({ id: A("d4"), sponsor: { value: 5000n }, entry_fee: 250n, weeks: { id: A("e1"), size: 1n }, paid: { id: A("e2"), size: 1n },
    total_deposited: 9000n, total_paid: 4000n }).toBytes();
  const players = [A("a1"), A("a2")];
  const client = { core: {
    async getObject({ objectId }) { assert.equal(objectId, A("d4")); return { object: { content: pool } }; },
    async getDynamicField({ parentId, name }) {
      assert.equal(name.type, "u64");
      const w = bcs.u64().parse(name.bcs);
      if (parentId === A("e1") && w === "7") return { dynamicField: { value: { bcs: Week.serialize({ fees: { value: 500n }, entrants: { id: A("e3"), size: 2n }, count: 2n }).toBytes() } } };
      if (parentId === A("e2") && w === "6") return { dynamicField: { value: { bcs: bcs.bool().serialize(true).toBytes() } } };
      throw new Error("Dynamic field not found");
    },
    async listDynamicFields({ parentId, cursor }) {
      assert.equal(parentId, A("e3"));
      return cursor ? { dynamicFields: [{ name: { bcs: bcs.Address.serialize(players[1]).toBytes() } }], hasNextPage: false }
        : { dynamicFields: [{ name: { bcs: bcs.Address.serialize(players[0]).toBytes() } }], hasNextPage: true, cursor: "c1" };
    },
  } };
  const pz = prizePool({ client, poolId: A("d4") });
  const w7 = await pz.state(7);
  assert.deepEqual(w7, { sponsor: "5000", entryFee: "250", totalDeposited: "9000", totalPaid: "4000", week: 7, fees: "500", entrants: players, paid: false });
  const w6 = await pz.state(6);
  assert.equal(w6.paid, true); assert.equal(w6.fees, "0"); assert.deepEqual(w6.entrants, []);
});
