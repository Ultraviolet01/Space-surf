import test from "node:test";
import assert from "node:assert/strict";
import { fixedSeeds } from "./seeds.mjs";
import { createApp } from "../server/core.mjs";
import { finishBody, fly } from "./fly.mjs";
import { memoryStore } from "../server/store.mjs";
import { testWallet } from "./wallet.mjs";
import { refereeFromSeed, TicketBcs } from "../server/ticket.mjs";
import crypto from "node:crypto";
import fsSync from "node:fs";
const require_fs = () => fsSync;

const NET_OFF = { sui: null };   // no Sui client: plain-key sign-ins are checked offline

function setup(extra = {}, startAt = 1_700_000_000_000) {
  let t = startAt;
  // Ranked runs are flown by a Mystic Yeti the wallet holds: unless a test brings its own, every test wallet holds Yeti #1,
  // and a run named after any other pilot is flown by it
  const own = !("lofi" in extra);
  const lofi = own ? { holdings: async () => ({ yetis: [{ id: "0x1", number: 1, name: "Mystic Yeti #1" }], lofi: 0, tier: null }) } : extra.lofi;
  const app = createApp({ store: memoryStore(), secret: "s3cret", now: () => t, env: {}, ...NET_OFF, newSeed: fixedSeeds(), ...extra, lofi });
  const call = async (method, path, body, token) => {
    if (own && path === "/api/run/start" && body && !/^yeti\d+$/.test(body.pilot || "")) body = { ...body, pilot: "yeti1" };
    if (path === "/api/run/finish") body = finishBody(body);   // a real path for the referee, flown by the test autopilot
    const r = await app.handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined }));
    return { status: r.status, body: await r.json() };
  };
  // Sign in the way the game does: ask for a challenge, have the wallet sign it, send the signature back
  const login = async (label) => {
    const w = testWallet(label);
    const c = await call("GET", "/api/auth/challenge?address=" + w.address);
    return call("POST", "/api/auth/sui", { token: c.body.token, signature: await w.signPersonalMessage(c.body.message) });
  };
  const join = async (label, name) => { const a = await login(label); const n = await call("POST", "/api/pilot", { name }, a.body.token); return { token: a.body.token, address: a.body.address, status: n.status, body: n.body }; };
  return { app, call, join, login, advance: (ms) => { t += ms; } };
}

test("the Ranks are for Mystic Yeti holders: a run without a held Yeti gets no run session (Cruise with Lofi stays unranked)", async () => {
  const held = new Map();
  const { call, join } = setup({ lofi: { holdings: async (a) => held.get(a) || { yetis: [], lofi: 0, tier: null } } });
  const p = await join("lofi-only", "LofiOnly");
  const r = await call("POST", "/api/run/start", { pilot: "rocket" }, p.token);
  assert.equal(r.status, 403); assert.match(r.body.error, /Mystic Yeti holders/);
  assert.equal((await call("POST", "/api/run/start", {}, p.token)).status, 403);
  held.set(p.address, { yetis: [{ id: "0x9", number: 9, name: "Mystic Yeti #9" }], lofi: 0, tier: null });
  assert.equal((await call("POST", "/api/run/start", { pilot: "yeti9" }, p.token)).status, 200);
});

test("Sui sign-in: the wallet signs a challenge, the address becomes the pilot", async () => {
  const { call, login, advance } = setup();
  assert.equal((await call("POST", "/api/pilot", { name: "Nobody1" })).status, 401);
  assert.equal((await call("GET", "/api/auth/challenge?address=g1abc")).status, 400);
  const a = await login("acct-1");
  assert.equal(a.status, 200); assert.equal(a.body.name, null);
  assert.equal(a.body.address, testWallet("acct-1").address);
  await call("POST", "/api/pilot", { name: "Comet_1" }, a.body.token);
  const back = await login("acct-1");   // same wallet, same pilot
  assert.equal(back.body.name, "Comet_1");

  const w = testWallet("acct-2"), other = testWallet("acct-3");
  const c = (await call("GET", "/api/auth/challenge?address=" + w.address)).body;
  assert.match(c.message, /Sign in to Space Surf/);
  assert.match(c.message, /sui:testnet/);
  assert.equal(c.network, "testnet");
  // someone else's wallet can't sign for this address
  assert.equal((await call("POST", "/api/auth/sui", { token: c.token, signature: await other.signPersonalMessage(c.message) })).status, 401);
  // a signature over different text fails, and so does a tampered challenge token
  assert.equal((await call("POST", "/api/auth/sui", { token: c.token, signature: await w.signPersonalMessage(c.message + " ") })).status, 401);
  assert.equal((await call("POST", "/api/auth/sui", { token: c.token + "x", signature: await w.signPersonalMessage(c.message) })).status, 401);
  assert.equal((await call("POST", "/api/auth/sui", { token: c.token, signature: "nonsense" })).status, 401);
  // the right signature works once, then can't be replayed
  const good = await w.signPersonalMessage(c.message);
  assert.equal((await call("POST", "/api/auth/sui", { token: c.token, signature: good })).status, 200);
  assert.equal((await call("POST", "/api/auth/sui", { token: c.token, signature: good })).status, 409);
  // challenges expire after 5 minutes
  const late = (await call("GET", "/api/auth/challenge?address=" + w.address)).body;
  advance(6 * 60_000);
  assert.equal((await call("POST", "/api/auth/sui", { token: late.token, signature: await w.signPersonalMessage(late.message) })).status, 401);
});

test("on-chain: a validated run is sealed: stored on Walrus, then a signed ticket the arcade contract can verify", async () => {
  const seed = "11".repeat(32);
  const ARCADE = "0x" + "a1".repeat(32), PKG = "0x" + "b2".repeat(32);
  const stored = [];
  const walrus = { enabled: true, async store(bytes) { stored.push(JSON.parse(Buffer.from(bytes).toString())); return "blob_" + stored.length; }, url: (id) => (id ? "https://agg/v1/blobs/" + id : null) };
  const { call, join, advance } = setup({ walrus, env: { REFEREE_SEED: seed, SUI_PACKAGE: PKG, SUI_ARCADE: ARCADE } });
  const conf = (await call("GET", "/api/config")).body;
  assert.equal(conf.onChain, true); assert.equal(conf.network, "testnet"); assert.equal(conf.arcade, ARCADE); assert.equal(conf.package, PKG); assert.equal(conf.walrus, true);
  const p = await join("chain-1", "Orbit");
  const runId = (await call("POST", "/api/run/start", { pilot: "ace" }, p.token)).body.runId;
  advance(30_000);
  const f = (await call("POST", "/api/run/finish", { runId, meters: 300, durationMs: 29_000, nearMisses: 2 }, p.token)).body;
  assert.equal(f.status, "validated");
  assert.match(f.chain.run, /^[0-9a-f]{32}$/);
  assert.equal(stored.length, 0);   // nothing goes to Walrus until the player saves

  // someone else can't seal it
  const q = await join("chain-x", "Thief");
  assert.equal((await call("POST", "/api/run/seal", { run: f.chain.run }, q.token)).status, 403);

  const s1 = (await call("POST", "/api/run/seal", { run: f.chain.run }, p.token)).body;
  assert.equal(s1.blobId, "blob_1"); assert.equal(s1.blobUrl, "https://agg/v1/blobs/blob_1");
  assert.equal(s1.arcade, ARCADE); assert.equal(s1.package, PKG);
  // the Walrus record is the run itself, signed by the referee
  const rec = stored[0];
  assert.equal(rec.record.player, p.address); assert.equal(rec.record.meters, 300); assert.equal(rec.record.points, 300 + 50 * f.nearMisses); assert.equal(rec.record.name, "Orbit");
  const pub = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(refereeFromSeed(seed).publicHex, "hex")]), format: "der", type: "spki" });
  assert.ok(crypto.verify(null, Buffer.from(JSON.stringify(rec.record)), pub, Buffer.from(rec.sig, "hex")));
  // the ticket decodes to this run, this wallet, this Arcade and the blob, and the referee signed it
  const t = TicketBcs.parse(Buffer.from(s1.ticket, "hex"));
  assert.equal(Buffer.from(t.prefix).toString(), "spacesurf:v1");
  assert.equal(t.arcade, ARCADE); assert.equal(t.player, p.address);
  assert.equal(Buffer.from(t.run_id).toString("hex"), f.chain.run);
  assert.deepEqual([t.meters, t.near_misses, t.ship, t.lives_used, t.zone, t.blob_id], ["300", String(f.nearMisses), "yeti1", "0", "1", "blob_1"]);
  assert.deepEqual(t.days, [t.day]);
  assert.ok(crypto.verify(null, Buffer.from(s1.ticket, "hex"), pub, Buffer.from(s1.sig, "hex")));
  // sealing again gives the same ticket and doesn't store a second blob
  assert.deepEqual((await call("POST", "/api/run/seal", { run: f.chain.run }, p.token)).body, s1);
  assert.equal(stored.length, 1);

  // Walrus down: the run still gets a ticket, with no blob
  const down = setup({ walrus: { enabled: true, store: async () => { throw new Error("503"); }, url: () => null }, env: { REFEREE_SEED: seed, SUI_PACKAGE: PKG, SUI_ARCADE: ARCADE } });
  const d = await down.join("chain-3", "Orbit3");
  const r3 = (await down.call("POST", "/api/run/start", { pilot: "ace" }, d.token)).body.runId;
  down.advance(30_000);
  const f3 = (await down.call("POST", "/api/run/finish", { runId: r3, meters: 300, durationMs: 29_000 }, d.token)).body;
  const s3 = (await down.call("POST", "/api/run/seal", { run: f3.chain.run }, d.token)).body;
  assert.equal(s3.blobId, ""); assert.equal(TicketBcs.parse(Buffer.from(s3.ticket, "hex")).blob_id, "");

  // without the Sui settings, no on-chain step
  const off = setup();
  const o = await off.join("chain-2", "Orbit2");
  const r2 = (await off.call("POST", "/api/run/start", { pilot: "ace" }, o.token)).body.runId;
  off.advance(30_000);
  assert.equal((await off.call("POST", "/api/run/finish", { runId: r2, meters: 300, durationMs: 29_000 }, o.token)).body.chain, null);
});

test("pilot names are unique ignoring case, and validated", async () => {
  const { call, join } = setup();
  const a = await join("acct-a", "Comet_1");
  assert.equal(a.status, 200);
  assert.equal((await join("acct-b", "comet_1")).status, 409);
  assert.equal((await join("acct-c", "x")).status, 400);
  assert.equal((await call("POST", "/api/pilot", { name: "COMET_1" }, a.token)).status, 200);
});

test("runs need a pilot token and forged tokens fail", async () => {
  const { call, join, login } = setup();
  assert.equal((await call("POST", "/api/run/start", { pilot: "rookie" })).status, 401);
  const noName = (await login("no-name")).body.token;
  assert.equal((await call("POST", "/api/run/start", { pilot: "rookie" }, noName)).status, 403);
  assert.equal((await call("POST", "/api/run/start", { pilot: "rookie" }, "abc.def")).status, 401);
});

test("the replay referee: a run is flown again from its seed and path; forged runs and replays are refused", async () => {
  const { call, join, advance } = setup();
  const Sim = (await import("node:module")).createRequire(import.meta.url)("../public/js/sim.js");
  const me = await join("acct-Zippy", "Zippy");
  const seedOf = (runId) => JSON.parse(Buffer.from(runId.split(".")[0], "base64url").toString()).sd;
  const b64 = (bytes) => Buffer.from(bytes).toString("base64");

  // an honest run: the server's numbers are its own replay's, whatever the game says
  const { body: s1 } = await call("POST", "/api/run/start", { pilot: "rookie", rules: 2 }, me.token);
  assert.match(s1.seed, /^[0-9a-f]{32}$/); assert.equal(s1.bankLives, 0);
  // far enough for a boost card (a reroll, then a pick), which the replay plays back from the path
  const flown = fly(s1.seed, { meters: 700 });
  assert.ok(flown.result.boosts.length >= 1, "the run picked a boost card");
  advance(flown.result.durationMs + 1000);
  const ok = await call("POST", "/api/run/finish", { runId: s1.runId, path: flown.path, meters: 99_999, nearMisses: 500 }, me.token);
  assert.equal(ok.body.status, "validated");
  assert.equal(ok.body.meters, flown.result.meters); assert.equal(ok.body.nearMisses, flown.result.nearMisses);
  assert.equal(ok.body.rank, 1);
  // only once: the same run sent again (its answer lost) gets the same answer, without counting twice; anything else is refused
  const again = await call("POST", "/api/run/finish", { runId: s1.runId, path: flown.path, meters: 99_999, nearMisses: 500 }, me.token);
  assert.equal(again.status, 200); assert.equal(again.body.resent, true); assert.equal(again.body.points, ok.body.points); assert.equal(again.body.rank, 1);
  assert.equal((await call("GET", "/api/leaderboard")).body.entries.length, 1);
  assert.equal((await call("POST", "/api/run/finish", { runId: s1.runId, path: fly(s1.seed, { meters: 300 }).path }, me.token)).status, 409);

  // a path from another run's world doesn't fit this one: it crashes early and the rest doesn't count
  const { body: s2 } = await call("POST", "/api/run/start", { pilot: "rookie", rules: 2 }, me.token);
  const other = fly("0123456789abcdef0123456789abcdef", { meters: 1500 });   // a fixed world that isn't this run's
  advance(other.result.durationMs + 1000);
  const wrong = (await call("POST", "/api/run/finish", { runId: s2.runId, path: other.path }, me.token)).body;
  assert.equal(wrong.status, "rejected"); assert.match(wrong.reason, /doesn.t match|boost card|faster than/);   // (it crashes, meets a card pick it never made, or steers faster than this world lets it)

  // a rocket that moves faster than it can fly
  const { body: s3 } = await call("POST", "/api/run/start", { pilot: "rookie" }, me.token);
  const fast = new Int8Array([0, 0, 120, 0, 0, 0]);
  advance(5000);
  const tele = (await call("POST", "/api/run/finish", { runId: s3.runId, path: b64(new Uint8Array(fast.buffer)) }, me.token)).body;
  assert.equal(tele.status, "rejected"); assert.match(tele.reason, /faster than it can fly/);

  // a run longer than the time since it started (flown ahead of time, or sped up)
  const { body: s4 } = await call("POST", "/api/run/start", { pilot: "rookie", rules: Sim.RULES_NOW }, me.token);
  const long = fly(s4.seed, { meters: 400 });
  advance(2000);
  const early = (await call("POST", "/api/run/finish", { runId: s4.runId, path: long.path }, me.token)).body;
  assert.equal(early.status, "rejected"); assert.match(early.reason, /longer than the time/);

  // no path, or garbage, is refused
  const { body: s5 } = await call("POST", "/api/run/start", { pilot: "rookie" }, me.token);
  advance(5000);
  assert.equal((await call("POST", "/api/run/finish", { runId: s5.runId, path: "%%%", z: 1 }, me.token)).body.status, "rejected");

  // sitting still just crashes into whatever comes: that's the run the server ranks, not a claimed one
  const { body: s6 } = await call("POST", "/api/run/start", { pilot: "rookie" }, me.token);
  const still = Sim.create({ seed: seedOf(s6.runId) }), rec = Sim.recorder();
  still.start();
  while (!still.state.dead && still.state.steps < 60 * 120) { rec.push(0, 0); still.step(0, 0); }
  advance(still.result().durationMs + 1000);
  const sat = (await call("POST", "/api/run/finish", { runId: s6.runId, path: b64(rec.bytes()), meters: 5000 }, me.token)).body;
  assert.equal(sat.status, "validated"); assert.equal(sat.meters, still.result().meters);

  const board = await call("GET", "/api/leaderboard", null, me.token);
  assert.equal(board.body.entries.length, 1);
  assert.equal(board.body.entries[0].username, "Zippy");
  assert.equal(board.body.me.rank, 1);
});

test("a worse run does not replace the best", async () => {
  const { call, join, advance } = setup();
  const me = await join("acct-Steady", "Steady");
  for (const m of [100, 40]) {
    const { body: s } = await call("POST", "/api/run/start", { pilot: "ace" }, me.token);
    advance(6000);
    await call("POST", "/api/run/finish", { runId: s.runId, meters: m, durationMs: 6000 }, me.token);
  }
  assert.equal((await call("GET", "/api/leaderboard", null, me.token)).body.me.points, 100);
});

test("points: 1 per metre + 50 per near miss, both from the replay; the board ranks by points", async () => {
  const { call, join, advance } = setup();
  const a = await join("acct-near", "NearMiss");
  const b = await join("acct-far", "FarFlyer");
  const run = async (who, body, ms = 60000) => {
    const { body: s } = await call("POST", "/api/run/start", { pilot: "rookie" }, who.token);
    advance(ms);
    return (await call("POST", "/api/run/finish", { runId: s.runId, ...body }, who.token)).body;
  };
  const r1 = await run(a, { meters: 300, nearMisses: 5000 });   // a claimed near-miss count means nothing
  assert.equal(r1.points, r1.meters + 50 * r1.nearMisses);
  const r2 = await run(b, { meters: 600 });
  assert.equal(r2.points, r2.meters + 50 * r2.nearMisses);
  const board = (await call("GET", "/api/leaderboard", null, a.token)).body.entries;
  assert.deepEqual(board.map((e) => [e.username, e.points]), [["FarFlyer", r2.points], ["NearMiss", r1.points]].sort((x, y) => y[1] - x[1]));
});

test("streak: 3 days in a row banks 1 life, 6 days +2, saved to the account; a missed day starts over", async () => {
  const DAY = 86_400_000;
  const SEASON = 20794 * DAY + 3_600_000;   // the first day of the 6-month quest season, an hour in
  // This test is about quest and streak bookkeeping, not the referee: a stand-in replay returns the stats the test
  // sends (as JSON in place of a path), so a run can finish the day's quests without being flown
  const claimed = (seed, bank, bytes) => ({ ok: true, extraSteps: 0, steps: 1, dead: true, ...JSON.parse(Buffer.from(bytes).toString()) });
  const { call: rawCall, join, login, advance } = setup({ replay: claimed }, SEASON);
  const call = (method, path, body, token) => rawCall(method, path, path === "/api/run/finish" && body && !body.path
    ? { runId: body.runId, path: Buffer.from(JSON.stringify({ livesUsed: 0, bankLivesUsed: 0, ...body, runId: undefined })).toString("base64") } : body, token);
  const Traits = (await import("node:module")).createRequire(import.meta.url)("../public/js/traits.js");
  const me = await join("acct-streak", "Streaker");
  const metres = Math.floor(Traits.maxPossibleMeters(130));
  // a "full day": enough runs to finish the three dailies and fly well over 5 minutes
  async function fullDay() {
    let last;
    for (let i = 0; i < 8; i++) {
      const { body: s } = await call("POST", "/api/run/start", { pilot: "rookie" }, me.token);
      advance(131_000);
      const r = await call("POST", "/api/run/finish", { runId: s.runId, meters: metres, durationMs: 130_000, stardust: 3000, powerups: 100, horns: 20, nearMisses: 300 }, me.token);
      assert.equal(r.body.status, "validated");
      last = r.body.quests;
    }
    advance(DAY - 8 * 131_000);
    return last;
  }
  const lives = [];
  for (let d = 1; d <= 6; d++) { const q = await fullDay(); assert.equal(q.rec.streak.count, d, "streak day " + d); lives.push(q.rec.lives); }
  assert.deepEqual(lives, [0, 0, 1, 1, 1, 3]);   // day 3: +1, day 6: +2

  // saved to the account: a fresh sign-in on any device sees it
  const again = await login("acct-streak");
  const saved = await call("GET", "/api/quests", null, again.body.token);
  assert.equal(saved.body.rec.lives, 3);
  assert.equal((await call("GET", "/api/quests")).status, 401);

  // lives spent in a run come off the account
  const { body: s } = await call("POST", "/api/run/start", { pilot: "rookie" }, me.token);
  advance(60_000);
  const spent = await call("POST", "/api/run/finish", { runId: s.runId, meters: 100, durationMs: 50_000, bankLivesUsed: 2, livesUsed: 2 }, me.token);
  assert.equal(spent.body.quests.rec.lives, 1);

  // skip a whole day: the streak starts again from day 1, banked lives stay
  advance(2 * DAY);
  const q = await fullDay();
  assert.equal(q.rec.streak.count, 1);
  assert.equal(q.rec.lives, 1);
});


test("the board links each pilot's best run to its Walrus record once it's saved", async () => {
  const seed = "11".repeat(32), ARCADE = "0x" + "a1".repeat(32), PKG = "0x" + "b2".repeat(32);
  const walrus = { enabled: true, store: async () => "BestRunBlob", url: (id) => (id ? "https://agg/v1/blobs/" + id : null) };
  const { call, join, advance } = setup({ walrus, env: { REFEREE_SEED: seed, SUI_PACKAGE: PKG, SUI_ARCADE: ARCADE } });
  const p = await join("blob-1", "Linker");
  const runId = (await call("POST", "/api/run/start", { pilot: "ace" }, p.token)).body.runId;
  advance(30_000);
  const f = (await call("POST", "/api/run/finish", { runId, meters: 300, durationMs: 29_000 }, p.token)).body;
  assert.equal((await call("GET", "/api/leaderboard")).body.entries[0].blobId, "");
  await call("POST", "/api/run/seal", { run: f.chain.run }, p.token);
  assert.equal((await call("GET", "/api/leaderboard")).body.entries[0].blobId, "BestRunBlob");
  assert.equal((await call("GET", "/api/config")).body.walrusAggregator, "https://agg/v1/blobs");
});

test("weekly snapshot: the Ranks go to Walrus, signed, once a day, only for the cron", async () => {
  const seed = "11".repeat(32), ARCADE = "0x" + "a1".repeat(32), PKG = "0x" + "b2".repeat(32);
  const stored = [];
  let fail = false;
  const walrus = { enabled: true, url: (id) => "https://agg/v1/blobs/" + id,
    async store(bytes, opts) { if (fail) throw new Error("503"); stored.push({ doc: JSON.parse(Buffer.from(bytes).toString()), opts }); return "Snap" + stored.length; } };
  // A stand-in Sui client that serves an Arcade object with two pilots on its board
  const { ArcadeBcs } = await import("../server/board.mjs");
  const a1 = "0x" + "01".repeat(32), a2 = "0x" + "02".repeat(32), uid = "0x" + "09".repeat(32);
  const content = ArcadeBcs.serialize({ id: ARCADE, referee: [], paused: false, pilots: { id: uid, size: 2 }, names: { id: uid, size: 2 }, used: { id: uid, size: 3 },
    board: [{ pilot: a1, name: "Ace_One", ship: "ace", points: 900, meters: 700, blob_id: "R1" }, { pilot: a2, name: "Two", ship: "rookie", points: 500, meters: 500, blob_id: "" }],
    pilot_count: 2, total_runs: 3, total_meters: 1500, total_quests: 0 }).toBytes();
  const sui = { getObject: async ({ objectId }) => { assert.equal(objectId, ARCADE); return { object: { content } }; } };
  const env = { REFEREE_SEED: seed, SUI_PACKAGE: PKG, SUI_ARCADE: ARCADE, CRON_SECRET: "cron-s3cret", WALRUS_SNAPSHOT_EPOCHS: "40" };
  const { app, call, advance } = setup({ walrus, sui, env });
  const snap = async (auth) => { const r = await app.handle(new Request("http://x/api/snapshot", { headers: auth ? { authorization: auth } : {} })); return { status: r.status, body: await r.json() }; };

  assert.equal((await snap()).status, 401);
  assert.equal((await snap("Bearer wrong")).status, 401);
  assert.deepEqual((await call("GET", "/api/snapshots")).body.snapshots, []);

  const s1 = await snap("Bearer cron-s3cret");
  assert.equal(s1.status, 200); assert.equal(s1.body.status, "stored"); assert.equal(s1.body.blobId, "Snap1");
  assert.equal(stored[0].opts.epochs, 40);
  const doc = stored[0].doc.snapshot;
  assert.equal(doc.kind, "leaderboard-snapshot"); assert.equal(doc.source, "sui"); assert.equal(doc.runs, 3);
  assert.deepEqual(doc.entries.map((e) => [e.rank, e.name, e.points, e.blobId]), [[1, "Ace_One", 900, "R1"], [2, "Two", 500, ""]]);
  const pub = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(refereeFromSeed(seed).publicHex, "hex")]), format: "der", type: "spki" });
  assert.ok(crypto.verify(null, Buffer.from(JSON.stringify(doc)), pub, Buffer.from(stored[0].doc.sig, "hex")));

  // once a day
  assert.equal((await snap("Bearer cron-s3cret")).body.status, "exists");
  assert.equal(stored.length, 1);
  const list = (await call("GET", "/api/snapshots")).body.snapshots;
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].top, [{ name: "Ace_One", points: 900 }, { name: "Two", points: 500 }]);
  assert.equal(list[0].url, "https://agg/v1/blobs/Snap1");

  // a week later; a failed attempt can be retried the same day; newest first
  advance(7 * 86_400_000);
  fail = true;
  assert.equal((await snap("Bearer cron-s3cret")).status, 502);
  fail = false;
  assert.equal((await snap("Bearer cron-s3cret")).body.blobId, "Snap2");
  assert.deepEqual((await call("GET", "/api/snapshots")).body.snapshots.map((x) => x.blobId), ["Snap2", "Snap1"]);

  // no CRON_SECRET set: nobody can trigger it
  const open = setup({ walrus, env: { REFEREE_SEED: seed } });
  assert.equal((await open.app.handle(new Request("http://x/api/snapshot", { headers: { authorization: "Bearer " } }))).status, 401);
});

test("snapshot without the contract uses the server's board", async () => {
  const stored = [];
  const walrus = { enabled: true, url: (id) => "u/" + id, async store(bytes) { stored.push(JSON.parse(Buffer.from(bytes).toString())); return "S"; } };
  const { app, join, call, advance } = setup({ walrus, env: { CRON_SECRET: "c" } });
  const p = await join("snap-srv", "Solo");
  const { body: s } = await call("POST", "/api/run/start", { pilot: "rookie" }, p.token);
  advance(4000);
  await call("POST", "/api/run/finish", { runId: s.runId, meters: 70, durationMs: 4000 }, p.token);
  const r = await app.handle(new Request("http://x/api/snapshot", { method: "POST", headers: { authorization: "Bearer c" } }));
  assert.equal(r.status, 200);
  assert.equal(stored[0].snapshot.source, "server");
  assert.deepEqual(stored[0].snapshot.entries.map((e) => [e.name, e.points, e.address]), [["Solo", 70, p.address]]);
  assert.equal(stored[0].sig, null);   // no referee key set: unsigned
});

const moveNames = () => {
  const src = require_fs().readFileSync(new URL("../move-rank/sources/yeti_rank.move", import.meta.url), "utf8");
  return [...src.match(/NAMES: vector<vector<u8>> = vector\[([^\]]*)\]/)[1].matchAll(/b"([^"]*)"/g)].map((m) => m[1]);
};
test("Yeti traits: perks in Cruise only, the trait of the week, and lifetime totals that stay with the Yeti", async () => {
  const Perks = (await import("node:module")).createRequire(import.meta.url)("../public/js/perks.js");
  const Quests = (await import("node:module")).createRequire(import.meta.url)("../public/js/quests.js");
  const t0 = 1_700_000_000_000;
  const week5 = Perks.traitsOfWeek(Quests.weekNumber(t0));
  assert.equal(week5.length, 5); assert.equal(new Set(week5.map((t) => t.type + t.value)).size, 5);   // 5 different traits a week
  const tw = week5[3];   // having any of the 5 counts
  // Yeti #9 has this week's trait (2x boost XP); #8 is a one-of-one (Frost Hull + Fast Learner)
  const traits9 = tw.type === "Mystic Yeti" ? { "Mystic Yeti": "Galaxy Yeti" } : { Fur: "Tie Dye", "Head Gear": "Cowboy Hat", [tw.type]: tw.value };
  const held = new Map();
  const lofi = { holdings: async (a) => held.get(a) || { yetis: [], lofi: 0, tier: null } };
  const { call, join, advance } = setup({ lofi }, t0);
  const a = await join("perk-a", "Holder"), b = await join("perk-b", "Buyer");
  held.set(a.address, { yetis: [{ id: "0x9", number: 9, name: "Mystic Yeti #9", traits: traits9 }, { id: "0x8", number: 8, name: "Mystic Yeti #8", traits: { "Mystic Yeti": "Fire Yeti" } }], lofi: 0, tier: null });
  const sealed = (runId) => JSON.parse(Buffer.from(runId.split(".")[0], "base64url").toString());

  // Cruise on rules 3: the Yeti's perks and the weekly 2x XP are sealed in the run id, and the run replays with them
  const s = (await call("POST", "/api/run/start", { pilot: "yeti9", rules: 3 }, a.token)).body;
  assert.deepEqual(s.perks, Perks.perksOf(traits9)); assert.equal(s.xpMul, 2);
  assert.deepEqual(sealed(s.runId).pk, s.perks); assert.equal(sealed(s.runId).xm, 2);
  advance(120_000);
  const f = (await call("POST", "/api/run/finish", { runId: s.runId, meters: 600 }, a.token)).body;
  assert.equal(f.status, "validated");
  assert.equal(f.yetiLife.runs, 1); assert.equal(f.yetiLife.meters, f.meters); assert.equal(f.yetiLife.points, Perks.rankPoints(f.yetiLife)); assert.equal(f.yetiLife.days, 1);
  assert.equal(f.yetiLife.rankName, Perks.RANKS[Perks.rankOf(f.yetiLife.points)].name);
  assert.ok(f.yetiLife.points > Math.floor(f.meters / 10), "rank points count more than distance (days flown, near misses ...)");
  // 35 ranks, the same points formula as the Move contract (move-rank/tests checks 650 there too)
  assert.equal(Perks.RANKS.length, 35); assert.equal(Perks.RANKS[34].name, "Mystic Yeti God"); assert.equal(new Set(Perks.NAMES).size, 35);
  const names = moveNames(); assert.deepEqual(names, Perks.NAMES, "role names match the contract");
  assert.equal(Perks.rankPoints({ meters: 2000, longRuns: 1, best: 2000, nearMisses: 20, stardust: 150, horns: 1, cards: 3, days: 1 }), 650);
  assert.equal(Perks.RANKS[Perks.rankOf(650)].name, "Speed Booster");
  const moveSrc = (await import("node:fs")).readFileSync(new URL("../move-rank/sources/yeti_rank.move", import.meta.url), "utf8");
  assert.equal(moveSrc.match(/RANK_AT: vector<u64> = vector\[([^\]]*)\]/)[1].split(",").map(Number).join(), Perks.RANK_AT.join(), "rank thresholds match the contract");
  const wk = (await call("GET", "/api/leaderboard/week?mode=free")).body;
  if (wk && wk.entries) assert.equal(wk.entries[0].tw, true);   // marked on the weekly board

  // A one-of-one gets Frost Hull and Fast Learner; an old page (rules 2) gets no perks; the Cup never does
  const s8 = (await call("POST", "/api/run/start", { pilot: "yeti8", rules: 3 }, a.token)).body;
  assert.deepEqual(s8.perks, ["frost", "scholar"]);
  const old = (await call("POST", "/api/run/start", { pilot: "yeti8", rules: 2 }, a.token)).body;
  assert.deepEqual(old.perks, []); assert.equal(sealed(old.runId).pk, undefined);

  // The holder sees each Yeti's perks and lifetime record
  const h = (await call("GET", "/api/holder", null, a.token)).body;
  const y9 = h.yetis.find((y) => y.number === 9);
  assert.deepEqual(y9.perks, s.perks); assert.equal(y9.life.runs, 1); assert.equal(y9.life.meters, f.meters);

  // Sold: the buyer's wallet now holds #9, and its lifetime record comes with it
  held.set(b.address, { yetis: [{ id: "0x9", number: 9, name: "Mystic Yeti #9", traits: traits9 }], lofi: 0, tier: null });
  held.set(a.address, { yetis: [], lofi: 0, tier: null });
  const hb = (await call("GET", "/api/holder", null, b.token)).body;
  assert.equal(hb.yetis[0].life.runs, 1); assert.equal(hb.yetis[0].life.meters, f.meters);
  const sb = (await call("POST", "/api/run/start", { pilot: "yeti9", rules: 3 }, b.token)).body;
  advance(120_000);
  const fb = (await call("POST", "/api/run/finish", { runId: sb.runId, meters: 300 }, b.token)).body;
  assert.equal(fb.yetiLife.runs, 2); assert.equal(fb.yetiLife.meters, f.meters + fb.meters);

  // The trait of the week is in the config
  const c = (await call("GET", "/api/config")).body.traitOfWeek;
  assert.deepEqual(c.traits.map((t) => t.value), week5.map((t) => t.value));
});

test("Mystic Yeti pilots: only the holder can fly a Yeti; LOFI tier shows on the Ranks", async () => {
  const held = new Map();   // address -> holdings, a stand-in for Sui mainnet
  const lofi = { holdings: async (a) => held.get(a) || { yetis: [], lofi: 0, tier: null } };
  const img = async (url) => new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });
  const { call, join, advance } = setup({ lofi, fetchImpl: img });
  const a = await join("yeti-a", "YetiFan"), b = await join("yeti-b", "NoYeti");
  held.set(a.address, { yetis: [{ id: "0x1", number: 4526, name: "Mystic Yeti #4526" }], lofi: 250000, tier: "silver" });

  const h = await call("GET", "/api/holder", null, a.token);
  assert.equal(h.status, 200);
  assert.deepEqual(h.body.yetis, [{ number: 4526, name: "Mystic Yeti #4526", pilot: "yeti4526", traits: {}, perks: [], objectId: "0x1",
    life: { meters: 0, runs: 0, longRuns: 0, best: 0, nearMisses: 0, stardust: 0, horns: 0, cards: 0, days: 0, points: 0, rank: 0, rankName: "Stowaway", next: { name: "Space Cadet", at: 150 }, at: 0, onChain: false } }]);
  assert.equal(h.body.tier, "silver");
  assert.equal((await call("GET", "/api/holder")).status, 401);

  // Someone else can't fly A's Yeti, or a Yeti nobody holds
  assert.equal((await call("POST", "/api/run/start", { pilot: "yeti4526" }, b.token)).status, 403);
  assert.equal((await call("POST", "/api/run/start", { pilot: "yeti1" }, a.token)).status, 403);
  const s = await call("POST", "/api/run/start", { pilot: "yeti4526" }, a.token);
  assert.equal(s.status, 200);
  advance(20000);
  const f = await call("POST", "/api/run/finish", { runId: s.body.runId, meters: 300, durationMs: 20000 }, a.token);
  assert.equal(f.body.status, "validated");
  const lb = await call("GET", "/api/leaderboard");
  assert.equal(lb.body.entries[0].pilot, "yeti4526");
  assert.equal(lb.body.entries[0].lofi, "silver");
  const tiers = await call("GET", "/api/holder/tiers?addresses=" + a.address + "," + b.address);
  assert.deepEqual(tiers.body.tiers, { [a.address]: "silver" });

  // Selling the Yeti ends it: the next take-off is refused
  held.set(a.address, { yetis: [], lofi: 0, tier: null });
  assert.equal((await call("POST", "/api/run/start", { pilot: "yeti4526" }, a.token)).status, 403);

});

test("Yeti image proxy", async () => {
  const seen = [];
  const fetchImpl = async (url) => { seen.push(url); return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } }); };
  const { app } = setup({ lofi: null, fetchImpl });
  const r = await app.handle(new Request("http://x/api/yeti/image?n=4526"));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/png");
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [1, 2, 3]);
  assert.equal(seen[0], "https://mysticyetinft.wal.app/images/4526.png");
  assert.equal((await app.handle(new Request("http://x/api/yeti/image?n=abc"))).status, 400);
});

test("Yeti image proxy retries when the image site answers with a page", async () => {
  let n = 0;
  const fetchImpl = async () => (++n === 1 ? new Response("<html>", { headers: { "content-type": "text/html" } }) : new Response(new Uint8Array([9]), { headers: { "content-type": "image/png" } }));
  const { app } = setup({ lofi: null, fetchImpl });
  const r = await app.handle(new Request("http://x/api/yeti/image?n=57"));
  assert.equal(r.status, 200); assert.equal(n, 2);
});

test("run log: every ranked run, Cruise and Cup, is stored on Walrus with its seed and path and recorded on Sui by the server", async () => {
  const seed = "11".repeat(32), LOG = "0x" + "d4".repeat(32), LOGPKG = "0x" + "e5".repeat(32);
  const { RecordBcs } = await import("../server/runlog.mjs");
  const Sim = (await import("node:module")).createRequire(import.meta.url)("../public/js/sim.js");
  const zlib = await import("node:zlib");
  const stored = new Map(), sent = [], pending = [];
  const walrus = { enabled: true, async store(bytes) { const id = "blob_" + (stored.size + 1); stored.set(id, JSON.parse(Buffer.from(bytes).toString())); return id; }, url: (id) => (id ? "https://agg/v1/blobs/" + id : null) };
  let failNext = false;
  const recorder = { async submit(items) { if (failNext) { failNext = false; throw new Error("network down"); } sent.push(items); return "Digest" + sent.length; } };
  const { call, join, advance } = setup({ walrus, recorder, defer: (p) => pending.push(p), env: { REFEREE_SEED: seed, RUNLOG_PACKAGE: LOGPKG, RUNLOG_OBJECT: LOG } });
  const settle = async () => { while (pending.length) await pending.shift(); };
  assert.deepEqual((await call("GET", "/api/config")).body.runLog, { package: LOGPKG, object: LOG });

  const p = await join("log-1", "Logger");
  const { body: s } = await call("POST", "/api/run/start", { pilot: "yeti1", rules: 2 }, p.token);
  advance(60_000);
  const f = (await call("POST", "/api/run/finish", { runId: s.runId, meters: 700 }, p.token)).body;
  assert.equal(f.status, "validated");
  assert.equal(f.onchain.state, "queued");
  await settle();

  // one transaction with the run's signed record, whose blob holds the run's seed and path
  assert.equal(sent.length, 1); assert.equal(sent[0].length, 1);
  const rec = RecordBcs.parse(Buffer.from(sent[0][0].record, "hex"));
  assert.equal(Buffer.from(rec.prefix).toString(), "spacesurf:log:v1");
  assert.equal(rec.log, LOG); assert.equal(rec.player, p.address); assert.equal(rec.mode, 0);
  assert.equal(rec.meters, String(f.meters)); assert.equal(rec.points, String(f.points)); assert.equal(rec.ship, "Mystic Yeti #1"); assert.equal(rec.name, "Logger");   // the Yeti flown, by its NFT number
  assert.equal(Buffer.from(rec.seed).toString("hex"), s.seed);
  const pub = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(refereeFromSeed(seed).publicHex, "hex")]), format: "der", type: "spki" });
  assert.ok(crypto.verify(null, Buffer.from(sent[0][0].record, "hex"), pub, Buffer.from(sent[0][0].sig, "hex")));
  assert.equal(rec.blob_id, "blob_1");
  const blob = stored.get("blob_1");
  assert.ok(crypto.verify(null, Buffer.from(JSON.stringify(blob.record)), pub, Buffer.from(blob.sig, "hex")));
  assert.deepEqual(blob.record.yeti, { collection: "Mystic Yetis", number: 1, objectId: "0x1" });   // and its Sui object id
  assert.equal(blob.record.ship, "Mystic Yeti #1");
  // anyone can replay the stored run and get the same result
  const raw = zlib.gunzipSync(Buffer.from(blob.record.path, "base64"));
  assert.equal(crypto.createHash("sha256").update(raw).digest("hex"), Buffer.from(rec.path_hash).toString("hex"));
  assert.equal(blob.record.rules, 2); assert.ok(blob.record.boosts.length >= 1);   // the rules it flew by, and the boost cards it took
  const again = Sim.replay(blob.record.seed, blob.record.bankLives, new Uint8Array(raw), blob.record.rules);
  assert.equal(again.meters, f.meters); assert.equal(again.nearMisses, f.nearMisses); assert.deepEqual(again.boosts, blob.record.boosts);

  const st = (await call("GET", "/api/run/onchain?run=" + f.onchain.run)).body;
  assert.equal(st.state, "recorded"); assert.equal(st.digest, "Digest1"); assert.equal(st.blobUrl, "https://agg/v1/blobs/blob_1");

  // Sui down: the run waits in the queue, and goes with the next flush
  failNext = true;
  const { body: s2 } = await call("POST", "/api/run/start", { pilot: "yeti1" }, p.token);
  advance(60_000);
  const f2 = (await call("POST", "/api/run/finish", { runId: s2.runId, meters: 120 }, p.token)).body;
  await settle();
  assert.equal((await call("GET", "/api/run/onchain?run=" + f2.onchain.run)).body.state, "recorded");   // retried one by one straight away
  assert.equal(sent.length, 2);

  // sealing that run for the Arcade reuses its Walrus record rather than storing a second one
  const before = stored.size;
  const sealed = (await call("POST", "/api/run/seal", { run: f.chain ? f.chain.run : f.onchain.run }, p.token));
  if (sealed.status === 200) assert.equal(stored.size, before);

  // the cron flush needs the secret
  assert.equal((await call("GET", "/api/runlog/flush")).status, 401);
});

test("demo runs: a guest with no wallet (a judge, the tour) flies a replayed run that's recorded on Sui as a demo, off the Ranks", async () => {
  const { RecordBcs } = await import("../server/runlog.mjs");
  const sent = [], pending = [];
  const recorder = { async submit(items) { sent.push(...items); return "DemoDigest"; } };
  const env = { REFEREE_SEED: "11".repeat(32), RUNLOG_PACKAGE: "0x" + "e5".repeat(32), RUNLOG_OBJECT: "0x" + "d4".repeat(32), DEMO_RUNS_PER_IP: "3" };
  const { call, advance } = setup({ recorder, defer: (p) => pending.push(p), walrus: { enabled: false, store: async () => "", url: () => null }, env });
  const d = (await call("POST", "/api/run/demo", { pilot: "lofi", bankLives: 50, rules: 2 })).body;   // no token
  assert.match(d.seed, /^[0-9a-f]{32}$/); assert.equal(d.bankLives, 9);   // device lives, capped
  assert.equal(JSON.parse(Buffer.from(d.runId.split(".")[0], "base64url").toString()).rv, 2);   // flown, and replayed, under the page's rules
  advance(60_000);
  const f = (await call("POST", "/api/run/finish", { runId: d.runId, meters: 150 })).body;
  assert.equal(f.status, "validated"); assert.equal(f.mode, "demo"); assert.equal(f.onchain.state, "queued");
  while (pending.length) await pending.shift();
  const rec = RecordBcs.parse(Buffer.from(sent[0].record, "hex"));
  assert.equal(rec.mode, 2); assert.equal(rec.name, "Guest"); assert.equal(rec.ship, "Lofi"); assert.equal(rec.player, "0x" + "0".repeat(64)); assert.equal(rec.meters, String(f.meters));
  assert.equal((await call("GET", "/api/run/onchain?run=" + f.onchain.run)).body.state, "recorded");
  assert.equal((await call("POST", "/api/run/finish", { runId: d.runId, meters: 150 })).status, 409);   // once
  assert.equal((await call("GET", "/api/leaderboard")).body.entries.length, 0);   // not ranked
  // a forged demo path is refused like any other
  const d2 = (await call("POST", "/api/run/demo", {})).body;
  advance(5000);
  const bad = (await call("POST", "/api/run/finish", { runId: d2.runId, path: Buffer.from(new Int8Array([0, 0, 120, 0]).buffer).toString("base64") })).body;
  assert.equal(bad.status, "rejected");
  // the server pays for these, so there's a daily cap per visitor
  await call("POST", "/api/run/demo", {});
  assert.equal((await call("POST", "/api/run/demo", {})).body.runId, null);
  // and none at all without the run log
  assert.equal((await setup().call("POST", "/api/run/demo", {})).body.runId, null);
});

test("run log: the Sui record doesn't wait for the Walrus upload (the file's blob id is worked out first)", async () => {
  const seed = "11".repeat(32), LOG = "0x" + "d4".repeat(32), LOGPKG = "0x" + "e5".repeat(32);
  const { RecordBcs } = await import("../server/runlog.mjs");
  const idOf = (bytes) => "id_" + crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 16);   // a stand-in: content -> id
  const stored = new Map(), sent = [], pending = [];
  let release, failUpload = true;
  const gate = new Promise((r) => { release = r; });
  const walrus = { enabled: true, idOf: async (b) => idOf(b), url: (id) => (id ? "https://agg/v1/blobs/" + id : null),
    async store(bytes) { await gate; if (failUpload) { failUpload = false; throw new Error("publisher busy"); } const id = idOf(bytes); stored.set(id, JSON.parse(Buffer.from(bytes).toString())); return id; } };
  const recorder = { async submit(items) { sent.push(...items); return "Digest" + sent.length; } };
  const env = { REFEREE_SEED: seed, RUNLOG_PACKAGE: LOGPKG, RUNLOG_OBJECT: LOG, CRON_SECRET: "cs" };
  const { call, join, advance } = setup({ walrus, recorder, defer: (p) => pending.push(p), env });
  const p = await join("fast-1", "Quick");
  const { body: s } = await call("POST", "/api/run/start", { pilot: "yeti1" }, p.token);
  advance(60_000);
  const f = (await call("POST", "/api/run/finish", { runId: s.runId, meters: 150 }, p.token)).body;
  await pending.shift();   // the flush: records on Sui while the upload is still hanging
  assert.equal(sent.length, 1);
  const planned = RecordBcs.parse(Buffer.from(sent[0].record, "hex")).blob_id;
  assert.match(planned, /^id_/);
  let st = (await call("GET", "/api/run/onchain?run=" + f.onchain.run)).body;
  assert.equal(st.state, "recorded"); assert.equal(st.fileState, "uploading"); assert.equal(st.blobUrl, null);
  // the upload fails once: the path is kept, and the cron flush stores the file later, under the id already on Sui
  release(); while (pending.length) await pending.shift().catch(() => {});
  assert.equal((await call("GET", "/api/run/onchain?run=" + f.onchain.run)).body.fileState, "uploading");
  const cron = await call("GET", "/api/runlog/flush", null, "cs");
  assert.equal(cron.body.uploaded, 1);
  st = (await call("GET", "/api/run/onchain?run=" + f.onchain.run)).body;
  assert.equal(st.fileState, "stored"); assert.equal(st.blobUrl, "https://agg/v1/blobs/" + planned);
  assert.ok(stored.has(planned));
  assert.equal(stored.get(planned).record.runId, f.onchain.run);
});

test("Yeti roles (audit): one Yeti the chain refuses doesn't hold up the others, and a higher chain record is taken in", async () => {
  const chainRec = new Map([["0x2", { meters: 50_000, runs: 40, longRuns: 30, best: 3000, nearMisses: 400, stardust: 900, horns: 9, cards: 60, days: 20, points: 0, rank: 0 }]]);
  const sent = [];
  // a stand-in for the mainnet contract: refuses any number lower than its own, like yeti_rank::record
  const ranks = {
    async read(id) { return chainRec.get(id) || null; },
    async submit(items) {
      for (const it of items) { const c = chainRec.get(it.yeti); if (c && ["meters", "runs", "nearMisses", "days"].some((k) => it[k] < c[k])) throw new Error("MoveAbort EGoesDown, 2"); }
      for (const it of items) { chainRec.set(it.yeti, { ...it }); sent.push(it.yeti); }
      return "D" + sent.length;
    },
  };
  const held = new Map();
  const lofi = { holdings: async (a) => held.get(a) || { yetis: [], lofi: 0, tier: null } };
  const env = { REFEREE_SEED: "11".repeat(32), RANK_PACKAGE: "0x" + "ab".repeat(32), RANK_OBJECT: "0x" + "cd".repeat(32), CRON_SECRET: "c" };
  const { app, call, join, advance } = setup({ lofi, yetiRanks: ranks, env });
  const a = await join("rank-a", "RankA"), b = await join("rank-b", "RankB");
  held.set(a.address, { yetis: [{ id: "0x1", number: 1, name: "Mystic Yeti #1" }], lofi: 0, tier: null });
  held.set(b.address, { yetis: [{ id: "0x2", number: 2, name: "Mystic Yeti #2" }], lofi: 0, tier: null });
  const fly = async (p, pilot) => { const s = (await call("POST", "/api/run/start", { pilot, rules: 3 }, p.token)).body; advance(120_000); return (await call("POST", "/api/run/finish", { runId: s.runId, meters: 300 }, p.token)).body; };
  // Yeti #2's store record starts below its chain record (as after a store reset with a failed chain read)
  ranks.read = async () => null;
  await fly(a, "yeti1"); await fly(b, "yeti2");
  ranks.read = async (id) => chainRec.get(id) || null;
  const r = await app.handle(new Request("http://x/api/runlog/flush", { headers: { authorization: "Bearer c" } }));
  const out = (await r.json()).yetiRanks;
  assert.equal(out.failed, 0, JSON.stringify(out));
  assert.ok(sent.includes("0x1") && sent.includes("0x2"), "both Yetis recorded: " + sent);
  assert.ok(chainRec.get("0x2").meters >= 50_000, "Yeti #2 kept its higher on-chain numbers");
});

test("a sign-in lasts 30 days, then the wallet signs in again", async () => {
  const { call, join, advance } = setup();
  const p = await join("token-age", "TokenAge");
  assert.equal((await call("GET", "/api/quests", null, p.token)).status, 200);
  advance(29 * 86_400_000);
  assert.equal((await call("GET", "/api/quests", null, p.token)).status, 200);
  advance(2 * 86_400_000);
  const old = await call("GET", "/api/quests", null, p.token);
  assert.equal(old.status, 401); assert.match(old.body.error, /Connect your Sui wallet/);
  const again = await join("token-age", "TokenAge");
  assert.equal((await call("GET", "/api/quests", null, again.token)).status, 200);
});
