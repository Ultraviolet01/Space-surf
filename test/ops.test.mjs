// Failure drills: each outside service the game depends on goes down (or is set up wrong) and comes back, and the
// tests check what players see, what the health check reports, and that nothing is lost or counted twice.
// OPERATIONS.md is the runbook for the same situations in production.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createApp } from "../server/core.mjs";
import { memoryStore, redisStore, mutate, StoreError } from "../server/store.mjs";
import { CHAIN_IDS } from "../server/health.mjs";
import { RecordBcs } from "../server/runlog.mjs";
import { finishBody } from "./fly.mjs";
import { fixedSeeds } from "./seeds.mjs";
import { testWallet } from "./wallet.mjs";

const SEED = "11".repeat(32), CRON = "cron-secret";
const LOG = { package: "0x" + "e5".repeat(32), object: "0x" + "d4".repeat(32) };
const PRIZE = { package: "0x" + "a1".repeat(32), pool: "0x" + "b2".repeat(32) };
const RANK = { package: "0x" + "c3".repeat(32), object: "0x" + "f6".repeat(32) };
const CUPLOG = { package: "0x" + "c8".repeat(32), object: "0x" + "c7".repeat(32) };
const LOFI = "0xf22da9a24ad027cccb5f2d496cbe91de953d363513db08a3a734d361c7c17503::LOFI::LOFI";
const ENV = { REFEREE_SEED: SEED, CRON_SECRET: CRON, RUNLOG_PACKAGE: LOG.package, RUNLOG_OBJECT: LOG.object,
  PRIZE_PACKAGE: PRIZE.package, PRIZE_POOL: PRIZE.pool, RANK_PACKAGE: RANK.package, RANK_OBJECT: RANK.object, CUP_LOG_PACKAGE: CUPLOG.package, CUP_LOG_OBJECT: CUPLOG.object };

// A stand-in Sui node: its chain id, the objects it holds (id -> type) and each address's SUI balance
function chain(network, objects, balance = 5_000_000_000n) {
  return { core: {
    getChainIdentifier: async () => ({ chainIdentifier: CHAIN_IDS[network] || network }),
    getObjects: async ({ objectIds }) => ({ objects: objectIds.map((id) => (objects[id] ? { objectId: id, type: objects[id] } : new Error("Object " + id + " not found"))) }),
    getBalance: async () => ({ balance: { balance: String(balance) } }),
  } };
}
const testnetOk = () => chain("testnet", { [LOG.object]: LOG.package + "::run_log::RunLog" });
const mainnetOk = () => chain("mainnet", { [PRIZE.pool]: PRIZE.package + "::prize::Pool<" + LOFI + ">", [RANK.object]: RANK.package + "::yeti_rank::YetiRanks", [CUPLOG.object]: CUPLOG.package + "::run_log::RunLog" });
// A stand-in Walrus: ids come from the content, so a file stored late gets the id already recorded on Sui
function walrusStub() {
  const w = { up: true, aggUp: true, files: new Map(), stores: 0 };
  const idOf = (b) => "id_" + crypto.createHash("sha256").update(b).digest("hex").slice(0, 20);
  Object.assign(w, {
    enabled: true, idOf: async (b) => idOf(b), url: (id) => (id ? "https://agg/v1/blobs/" + id : null),
    async store(bytes) { w.stores++; if (!w.up) throw new Error("Walrus publisher: HTTP 503"); const id = idOf(bytes); w.files.set(id, Buffer.from(bytes)); return id; },
    async ping(blobId) {
      return { publisher: w.up ? { ok: true, status: 200, ms: 5 } : { ok: false, status: 0, ms: 8000, error: "no answer in 8 s" },
        aggregator: !w.aggUp ? { ok: false, status: 503, ms: 5, read: blobId || null } : blobId && !w.files.has(blobId) ? { ok: false, status: 404, ms: 5, read: blobId } : { ok: true, status: 200, ms: 5, bytes: 10, read: blobId || null } };
    },
  });
  return w;
}
// The run log contract, which can be down; it refuses a run it already has (as run_log::record does)
function recorderStub() {
  const r = { up: true, sent: [], calls: 0, seen: new Set() };
  r.submit = async (items) => {
    r.calls++;
    if (!r.up) throw new Error("gRPC: UNAVAILABLE: fullnode.testnet.sui.io");
    for (const it of items) { const id = RecordBcs.parse(Buffer.from(it.record, "hex")).run_id; const k = Buffer.from(id).toString("hex"); if (r.seen.has(k)) throw new Error("MoveAbort EAlreadyRecorded, 4)"); }
    for (const it of items) r.seen.add(Buffer.from(RecordBcs.parse(Buffer.from(it.record, "hex")).run_id).toString("hex"));
    r.sent.push(...items);
    return "Digest" + r.sent.length;
  };
  return r;
}
const prizeStub = (over = {}) => ({ async state(week) { return { sponsor: "0", runFee: String(50n * 10n ** 9n), totalDeposited: "0", totalPaid: "0", week, fees: "0", runs: "0", players: [], paid: false, ...over }; } });

function setup(extra = {}) {
  let t = 1_800_000_000_000;
  const pending = [];
  const yeti = { holdings: async () => ({ yetis: [{ id: "0x1", number: 1, name: "Mystic Yeti #1" }], lofi: 0, tier: null }) };
  const app = createApp({ store: memoryStore({ now: () => t }), secret: "s3cret", now: () => t, env: ENV, lofi: yeti, newSeed: fixedSeeds("ops"),
    sui: testnetOk(), mainnet: mainnetOk(), prize: prizeStub(), yetiRanks: { read: async () => null, submit: async () => "R" },
    defer: (p) => pending.push(p), ...extra });
  const call = async (method, path, body, token) => {
    if (path === "/api/run/finish" && body && !body.path) body = finishBody(body);
    const r = await app.handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined }));
    return { status: r.status, body: await r.json() };
  };
  const join = async (label, name) => {
    const w = testWallet(label);
    const c = (await call("GET", "/api/auth/challenge?address=" + w.address)).body;
    const a = (await call("POST", "/api/auth/sui", { token: c.token, signature: await w.signPersonalMessage(c.message) })).body;
    await call("POST", "/api/pilot", { name }, a.token);
    return { token: a.token, address: a.address };
  };
  const settle = async () => { while (pending.length) await pending.shift().catch(() => {}); };
  const health = async () => { const r = await call("GET", "/api/health?fresh=1", null, CRON); return { http: r.status, ...r.body, by: Object.fromEntries(r.body.checks.map((c) => [c.name, c])) }; };
  // one ranked run: start, fly `meters`, finish (the server replays it)
  const run = async (p, meters = 300) => {
    const s = (await call("POST", "/api/run/start", { pilot: "yeti1" }, p.token)).body;
    t += 120_000;
    const body = finishBody({ runId: s.runId, meters });
    return { body, res: await call("POST", "/api/run/finish", body, p.token) };
  };
  return { app, call, join, settle, health, run, advance: (ms) => { t += ms; }, now: () => t };
}

test("health: every outside service is checked, and all green once the daily jobs have run", async () => {
  const walrus = walrusStub(), recorder = recorderStub();
  const s = setup({ walrus, recorder });
  const first = await s.health();
  assert.deepEqual(first.checks.map((c) => c.name), ["database", "walrus", "walrus-uploads", "run-log", "cup-log", "yeti-roles", "sui-testnet", "sui-mainnet", "cup-prize", "daily-jobs"]);
  assert.equal(first.by["daily-jobs"].status, "warn");   // nothing has run yet
  assert.equal((await s.call("GET", "/api/runlog/flush", null, CRON)).status, 200);
  assert.equal((await s.call("POST", "/api/snapshot", null, CRON)).status, 200);
  const h = await s.health();
  assert.equal(h.status, "ok", JSON.stringify(h.checks.filter((c) => c.status !== "ok")));
  assert.equal(h.http, 200);
  assert.match(h.by.database.detail, /wrote a key and read it back/);
  assert.match(h.by.walrus.detail, /read back the latest Ranks snapshot/);
  assert.match(h.by["sui-testnet"].detail, /run log found; the referee \(run log gas\) has 5\.000 SUI/);
  assert.match(h.by["sui-mainnet"].detail, /Cup prize pool, Yeti roles, Cup run log found; the referee \(Yeti role and Cup run log gas\) has 5\.000 SUI/);
  assert.match(h.by["cup-prize"].detail, /closed until the pool is funded/);
  assert.equal(h.by["cup-log"].network, "mainnet"); assert.equal(h.by["cup-log"].object, CUPLOG.object);
  assert.match(h.by["cup-log"].detail, /Cup runs are recorded on Sui mainnet, in run log 0xc7c7c7c7…c7c7c7 \(package 0xc8c8c8c8…c8c8c8\); Cruise and demo runs on testnet/);
  assert.equal(h.by["sui-testnet"].chainId, CHAIN_IDS.testnet);
  // anyone may look (no secrets in it); answers are reused for a minute; only the cron secret forces a fresh one
  const pub = await s.call("GET", "/api/health");
  assert.equal(pub.status, 200); assert.equal(pub.body.status, "ok");
  assert.doesNotMatch(JSON.stringify(pub.body), /cron-secret|11111111/);
});

test("health: with the Cup set up and its mainnet run log not configured, the check fails instead of Cup runs going to testnet unnoticed", async () => {
  const noCup = { ...ENV }; delete noCup.CUP_LOG_OBJECT;
  const s = setup({ env: noCup, walrus: walrusStub(), recorder: recorderStub() });
  const h = await s.health();
  assert.equal(h.status, "fail"); assert.equal(h.http, 503);
  assert.equal(h.by["cup-log"].status, "fail"); assert.equal(h.by["cup-log"].network, "testnet");
  assert.match(h.by["cup-log"].detail, /Cup runs would be recorded on the testnet run log, not on mainnet: CUP_LOG_OBJECT not set/);
  assert.equal((await s.call("GET", "/api/config")).body.cupLog, null);
  // and with no Cup at all, there's nothing to record
  const noPrize = { ...ENV }; for (const k of ["PRIZE_PACKAGE", "PRIZE_POOL", "CUP_LOG_PACKAGE", "CUP_LOG_OBJECT"]) delete noPrize[k];
  const off = await setup({ env: noPrize, walrus: walrusStub(), recorder: recorderStub() }).health();
  assert.equal(off.by["cup-log"].status, "off");
});

test("health: two server instances checking the same database at the same moment don't read each other's probe", async () => {
  // Both write their probe before either reads it back: with one shared probe key, one of them read the other's value
  const base = memoryStore({ now: () => 1_800_000_000_000 });
  let writes = 0, bothWritten;
  const written = new Promise((r) => (bothWritten = r));
  const store = { ...base,
    put: async (k, v) => { const r = await base.put(k, v); if (k.startsWith("ops/probe") && ++writes === 2) bothWritten(); return r; },
    read: async (k) => { if (k.startsWith("ops/probe")) await written; return base.read(k); } };
  const a = setup({ store, walrus: walrusStub(), recorder: recorderStub() }), b = setup({ store, walrus: walrusStub(), recorder: recorderStub() });
  const [ha, hb] = await Promise.all([a.health(), b.health()]);
  assert.equal(writes, 2);
  for (const h of [ha, hb]) assert.equal(h.by.database.status, "ok", h.by.database.detail);
});

test("health: a wrong network, a wrong object and an empty gas wallet fail loudly (503)", async () => {
  // the "testnet" node is really mainnet; the prize pool id points at some other object; the referee is out of gas
  const s = setup({ sui: chain("mainnet", {}), mainnet: chain("mainnet", { [PRIZE.pool]: "0x2::coin::Coin<0x2::sui::SUI>", [RANK.object]: RANK.package + "::yeti_rank::YetiRanks" }, 5_000_000n) });
  const h = await s.health();
  assert.equal(h.status, "fail"); assert.equal(h.http, 503);
  assert.match(h.by["sui-testnet"].detail, /answers for chain 4btiuiMP.*not testnet.*if testnet was reset, publish the testnet contracts again/);
  assert.match(h.by["sui-mainnet"].detail, /Cup prize pool is a 0x2::coin::Coin<0x2::sui::SUI>, expected .*::prize::Pool</);
  assert.match(h.by["sui-mainnet"].detail, /Cup run log 0xc7c7c7c7… not found on mainnet/);   // e.g. CUP_LOG_OBJECT copied from testnet
  assert.match(h.by["sui-mainnet"].detail, /the referee \(Yeti role and Cup run log gas\) has 0\.005 SUI for gas/);
  // low (not empty) gas is a warning
  const low = setup({ mainnet: chain("mainnet", { [PRIZE.pool]: PRIZE.package + "::prize::Pool<" + LOFI + ">", [RANK.object]: RANK.package + "::yeti_rank::YetiRanks", [CUPLOG.object]: CUPLOG.package + "::run_log::RunLog" }, 150_000_000n) });
  const hl = await low.health();
  assert.equal(hl.by["sui-mainnet"].status, "warn"); assert.match(hl.by["sui-mainnet"].detail, /low on gas: 0\.150 SUI/);
  // a node that doesn't answer fails after its time limit instead of hanging the check
  const slow = setup({ sui: { core: { getChainIdentifier: () => new Promise(() => {}) } } });
  const t0 = Date.now(), hs = await slow.health();
  assert.match(hs.by["sui-testnet"].detail, /no answer in 10 s/);
  assert.ok(Date.now() - t0 < 12_000);
});

test("Walrus outage: runs still count and are recorded on Sui; their files wait and are stored, under the same ids, once Walrus is back", async () => {
  const walrus = walrusStub(), recorder = recorderStub();
  const s = setup({ walrus, recorder });
  const p = await s.join("walrus-out", "WalrusOut");
  walrus.up = false;
  const runs = [];
  for (let i = 0; i < 3; i++) { const { res } = await s.run(p, 200 + i * 100); assert.equal(res.body.status, "validated"); runs.push(res.body.onchain.run); }
  await s.settle();
  // on Sui at once, each with the blob id its file will have
  assert.equal(recorder.sent.length, 3);
  const planned = recorder.sent.map((it) => RecordBcs.parse(Buffer.from(it.record, "hex")).blob_id);
  for (const run of runs) {
    const st = (await s.call("GET", "/api/run/onchain?run=" + run)).body;
    assert.equal(st.state, "recorded"); assert.equal(st.fileState, "uploading"); assert.equal(st.blobUrl, null);
  }
  let h = await s.health();
  assert.equal(h.by.walrus.status, "fail"); assert.match(h.by.walrus.detail, /publisher \(uploads\) doesn't answer: no answer in 8 s/);
  assert.equal(h.by["walrus-uploads"].waiting, 3);
  s.advance(40 * 60_000);
  assert.equal((await s.health()).by["walrus-uploads"].status, "warn");
  s.advance(26 * 3_600_000);
  h = await s.health();
  assert.equal(h.by["walrus-uploads"].status, "fail"); assert.match(h.by["walrus-uploads"].detail, /3 run file\(s\) waiting .* the oldest for 27 h/);
  // a daily job while still down changes nothing and loses nothing
  assert.equal((await s.call("GET", "/api/runlog/flush", null, CRON)).body.uploaded, 0);
  // Walrus is back: the next daily job stores every file under the id already on Sui
  walrus.up = true;
  assert.equal((await s.call("GET", "/api/runlog/flush", null, CRON)).body.uploaded, 3);
  for (const [i, run] of runs.entries()) {
    const st = (await s.call("GET", "/api/run/onchain?run=" + run)).body;
    assert.equal(st.fileState, "stored"); assert.equal(st.blobId, planned[i]); assert.equal(st.blobUrl, "https://agg/v1/blobs/" + planned[i]);
    assert.equal(JSON.parse(walrus.files.get(planned[i])).record.runId, run);
  }
  h = await s.health();
  assert.equal(h.by.walrus.status, "ok"); assert.equal(h.by["walrus-uploads"].status, "ok");
  // the aggregator down (downloads) is its own failure, and says what it couldn't do
  await s.call("POST", "/api/snapshot", null, CRON);
  walrus.aggUp = false;
  assert.match((await s.health()).by.walrus.detail, /aggregator can't hand back the latest Ranks snapshot .*HTTP 503/);
});

test("Sui outage for the run log: after 8 tries a run is set aside and reported; /api/ops/retry records it once Sui is back, and only once", async () => {
  const walrus = walrusStub(), recorder = recorderStub();
  const s = setup({ walrus, recorder });
  const p = await s.join("sui-out", "SuiOut");
  recorder.up = false;
  const { res } = await s.run(p, 250);
  assert.equal(res.body.status, "validated");   // the player's run counts whatever happens to the record
  await s.settle();
  const run = res.body.onchain.run;
  for (let i = 0; i < 12 && (await s.call("GET", "/api/run/onchain?run=" + run)).body.state !== "failed"; i++) {
    await s.call("GET", "/api/runlog/flush", null, CRON); await s.settle();
  }
  assert.equal((await s.call("GET", "/api/run/onchain?run=" + run)).body.state, "failed");
  let h = await s.health();
  assert.equal(h.by["run-log"].status, "warn"); assert.equal(h.by["run-log"].failed, 1);
  assert.match(h.by["run-log"].detail, /1 gave up after 8 tries \(POST \/api\/ops\/retry sends them again\)/);
  // the list, with the last error, for whoever holds the cron secret
  assert.equal((await s.call("GET", "/api/ops/failed")).status, 401);
  const list = (await s.call("GET", "/api/ops/failed", null, CRON)).body;
  assert.equal(list.count, 1); assert.equal(list.runs[0].run, run); assert.equal(list.runs[0].tries, 8); assert.match(list.runs[0].error, /UNAVAILABLE/);
  // Sui is back (say the referee got gas again): one call sends it
  recorder.up = true;
  assert.equal((await s.call("POST", "/api/ops/retry")).status, 401);
  const r = (await s.call("POST", "/api/ops/retry", null, CRON)).body;
  assert.equal(r.requeued, 1); assert.equal(r.recorded, 1);
  assert.equal((await s.call("GET", "/api/run/onchain?run=" + run)).body.state, "recorded");
  h = await s.health();
  assert.equal(h.by["run-log"].status, "ok"); assert.equal(h.by["run-log"].failed, 0);
  // again: nothing to send, and nothing recorded twice
  const calls = recorder.calls;
  assert.equal((await s.call("POST", "/api/ops/retry", null, CRON)).body.requeued, 0);
  assert.equal(recorder.sent.length, 1); assert.equal(recorder.calls, calls);
});

test("database outage: a clear 503, the health check fails, and the run the game sends again afterwards counts once", async () => {
  // the real store behind a switch: down, or failing one chosen call (the database dying in the middle of a run)
  const inner = memoryStore();
  let down = false, failOn = null;
  const gate = (op, key) => { if (down || (failOn && failOn(op, key))) { failOn = null; throw new StoreError("Redis: can't connect (fetch failed)"); } };
  const store = Object.fromEntries(["read", "create", "update", "put", "expire"].map((op) => [op, async (key, ...a) => { gate(op, key); return inner[op](key, ...a); }]));
  const s = setup({ store, walrus: walrusStub(), recorder: recorderStub() });
  const p = await s.join("db-out", "DbOut");
  const sess = (await s.call("POST", "/api/run/start", { pilot: "yeti1" }, p.token)).body;
  s.advance(120_000);
  const body = finishBody({ runId: sess.runId, meters: 400 });
  // 1. down from the start: nothing is kept, the game keeps the run and sends it again
  down = true;
  const r1 = await s.call("POST", "/api/run/finish", body, p.token);
  assert.equal(r1.status, 503); assert.match(r1.body.error, /database isn't answering right now\. Try again in a minute/);
  const h = await s.call("GET", "/api/health?fresh=1", null, CRON);
  assert.equal(h.status, 503); assert.equal(h.body.checks.find((c) => c.name === "database").status, "fail");
  down = false;
  const r2 = await s.call("POST", "/api/run/finish", body, p.token);
  assert.equal(r2.status, 200); assert.equal(r2.body.status, "validated");
  // its answer lost on the way: sent again, the same answer, counted once
  const r3 = await s.call("POST", "/api/run/finish", body, p.token);
  assert.equal(r3.body.resent, true); assert.equal(r3.body.points, r2.body.points);
  const board = (await s.call("GET", "/api/ranks?mode=free", null, p.token)).body;
  assert.equal(board.entries.length, 1);
  const q1 = (await s.call("GET", "/api/quests", null, p.token)).body;

  // 2. the database dies half-way through the next run (after the claim, before anything is kept)
  const sess2 = (await s.call("POST", "/api/run/start", { pilot: "yeti1" }, p.token)).body;
  s.advance(120_000);
  const body2 = finishBody({ runId: sess2.runId, meters: 600 });
  failOn = (op, key) => op === "create" && key.startsWith("log/");
  assert.equal((await s.call("POST", "/api/run/finish", body2, p.token)).status, 503);
  // sent again at once: still being saved (the first try might be alive); a minute later the run is taken again
  const busy = await s.call("POST", "/api/run/finish", body2, p.token);
  assert.equal(busy.status, 503); assert.match(busy.body.error, /still being saved/);
  s.advance(61_000);
  const r4 = await s.call("POST", "/api/run/finish", body2, p.token);
  assert.equal(r4.status, 200); assert.equal(r4.body.status, "validated");
  const q2 = (await s.call("GET", "/api/quests", null, p.token)).body;
  assert.notDeepEqual(q2, q1);
  // a different path for a run that's in: refused, whatever happened before
  assert.equal((await s.call("POST", "/api/run/finish", finishBody({ runId: sess2.runId, meters: 900 }), p.token)).status, 409);
  // a rejected run is final too: never taken again after the minute
  const sess3 = (await s.call("POST", "/api/run/start", { pilot: "yeti1" }, p.token)).body;
  s.advance(5_000);
  const bad = await s.call("POST", "/api/run/finish", { runId: sess3.runId, path: Buffer.from(new Int8Array([0, 0, 120, 0]).buffer).toString("base64") }, p.token);
  assert.equal(bad.body.status, "rejected");
  s.advance(120_000);
  assert.equal((await s.call("POST", "/api/run/finish", finishBody({ runId: sess3.runId, meters: 300 }), p.token)).status, 409);
});

// A stand-in for Upstash's REST API with a delay on every command, so writers interleave as they do in production
function slowUpstash() {
  const db = new Map();
  let calls = 0;
  const fetchImpl = async (url, init) => {
    calls++;
    await new Promise((r) => setTimeout(r, Math.random() * 4));
    const [cmd, ...a] = JSON.parse(init.body);
    let result;
    if (cmd === "GET") result = db.get(a[0]) ?? null;
    else if (cmd === "SET") { if (a[2] === "NX" && db.has(a[0])) result = null; else { db.set(a[0], a[1]); result = "OK"; } }
    else if (cmd === "EVAL") { const cur = db.get(a[2]); result = cur && JSON.parse(cur).e === a[3] ? (db.set(a[2], a[4]), 1) : 0; }
    else if (cmd === "EXPIRE") result = 1;
    return new Response(JSON.stringify({ result }));
  };
  return { fetchImpl, count: () => calls };
}

test("database under load: 40 runs landing on one board at once are all kept", async () => {
  const up = slowUpstash();
  const s = redisStore({ url: "https://x", token: "t", fetchImpl: up.fetchImpl });
  await Promise.all(Array.from({ length: 40 }, (_, i) => mutate(s, "board", (b) => [...b, "pilot" + i], [])));
  const b = (await s.read("board")).value;
  assert.equal(b.length, 40); assert.equal(new Set(b).size, 40);
});

test("database slow or failing: each command has a time limit; only commands that are safe to repeat are repeated", async () => {
  let n = 0;
  const hang = async (url, init) => { n++; return new Promise((_, no) => init.signal.addEventListener("abort", () => no(Object.assign(new Error("aborted"), { name: "AbortError" })))); };
  const s = redisStore({ url: "https://x", token: "t", fetchImpl: hang, timeoutMs: 30, retryDelayMs: 1 });
  await assert.rejects(s.read("a"), (e) => e.name === "StoreError" && /no answer in 0\.03 s/.test(e.message));
  assert.equal(n, 3);   // a read is tried 3 times
  n = 0;
  await assert.rejects(s.create("a", 1), /no answer/);
  assert.equal(n, 1);   // SET NX once: a lost reply can't say whether it took
  n = 0;
  await assert.rejects(s.update("a", 1, "e"), /no answer/);
  assert.equal(n, 1);
  // a 5xx is repeated for a read, and the read gets through once the database answers again
  let fails = 2;
  const flaky = async () => (fails-- > 0 ? new Response("{}", { status: 502 }) : new Response(JSON.stringify({ result: null })));
  assert.deepEqual(await redisStore({ url: "https://x", token: "t", fetchImpl: flaky, retryDelayMs: 1 }).read("k"), { value: null, etag: null });
  // a refused token is not retried
  let m = 0;
  const denied = async () => { m++; return new Response(JSON.stringify({ error: "WRONGPASS" }), { status: 401 }); };
  await assert.rejects(redisStore({ url: "https://x", token: "t", fetchImpl: denied }).read("k"), /WRONGPASS/);
  assert.equal(m, 1);
});
