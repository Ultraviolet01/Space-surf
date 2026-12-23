import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/core.mjs";
import { memoryStore } from "../server/store.mjs";
import { testWallet } from "./wallet.mjs";
import { refereeFromSeed, TicketBcs } from "../server/ticket.mjs";
import crypto from "node:crypto";

const NET_OFF = { sui: null };   // no Sui client: plain-key sign-ins are checked offline

function setup(extra = {}, startAt = 1_700_000_000_000) {
  let t = startAt;
  // Ranked runs are flown by a Mystic Yeti the wallet holds: unless a test brings its own, every test wallet holds Yeti #1,
  // and a run named after any other pilot is flown by it
  const own = !("lofi" in extra);
  const lofi = own ? { holdings: async () => ({ yetis: [{ id: "0x1", number: 1, name: "Mystic Yeti #1" }], lofi: 0, tier: null }) } : extra.lofi;
  const app = createApp({ store: memoryStore(), secret: "s3cret", now: () => t, env: {}, ...NET_OFF, ...extra, lofi });
  const call = async (method, path, body, token) => {
    if (own && path === "/api/run/start" && body && !/^yeti\d+$/.test(body.pilot || "")) body = { ...body, pilot: "yeti1" };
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
  assert.equal(rec.record.player, p.address); assert.equal(rec.record.meters, 300); assert.equal(rec.record.points, 400); assert.equal(rec.record.name, "Orbit");
  const pub = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(refereeFromSeed(seed).publicHex, "hex")]), format: "der", type: "spki" });
  assert.ok(crypto.verify(null, Buffer.from(JSON.stringify(rec.record)), pub, Buffer.from(rec.sig, "hex")));
  // the ticket decodes to this run, this wallet, this Arcade and the blob, and the referee signed it
  const t = TicketBcs.parse(Buffer.from(s1.ticket, "hex"));
  assert.equal(Buffer.from(t.prefix).toString(), "spacesurf:v1");
  assert.equal(t.arcade, ARCADE); assert.equal(t.player, p.address);
  assert.equal(Buffer.from(t.run_id).toString("hex"), f.chain.run);
  assert.deepEqual([t.meters, t.near_misses, t.ship, t.lives_used, t.zone, t.blob_id], ["300", "2", "yeti1", "0", "1", "blob_1"]);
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

test("valid run ranks, cheats and replays are refused", async () => {
  const { call, join, advance } = setup();
  const me = await join("acct-Zippy", "Zippy");
  const { body: s1 } = await call("POST", "/api/run/start", { pilot: "rookie" }, me.token);
  advance(4000);
  const ok = await call("POST", "/api/run/finish", { runId: s1.runId, meters: 70, durationMs: 4000 }, me.token);
  assert.equal(ok.body.status, "validated");
  assert.equal(ok.body.rank, 1);
  assert.equal((await call("POST", "/api/run/finish", { runId: s1.runId, meters: 70, durationMs: 4000 }, me.token)).status, 409);

  const { body: s2 } = await call("POST", "/api/run/start", { pilot: "blaster" }, me.token);
  advance(4000);
  const bad = await call("POST", "/api/run/finish", { runId: s2.runId, meters: 5000, durationMs: 4000 }, me.token);
  assert.equal(bad.body.status, "rejected");

  const { body: s3 } = await call("POST", "/api/run/start", { pilot: "blaster" }, me.token);
  advance(1000);
  const slow = await call("POST", "/api/run/finish", { runId: s3.runId, meters: 10, durationMs: 60000 }, me.token);
  assert.equal(slow.body.status, "rejected");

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

test("points: 1 per metre + 50 per near miss, near misses are capped by distance, board ranks by points", async () => {
  const { call, join, advance } = setup();
  const a = await join("acct-near", "NearMiss");
  const b = await join("acct-far", "FarFlyer");
  const run = async (who, body, ms = 20000) => {
    const { body: s } = await call("POST", "/api/run/start", { pilot: "rookie" }, who.token);
    advance(ms + 100);
    return (await call("POST", "/api/run/finish", { runId: s.runId, durationMs: ms, ...body }, who.token)).body;
  };
  const r1 = await run(a, { meters: 300, nearMisses: 10 });
  assert.equal(r1.points, 300 + 10 * 50);
  const r2 = await run(b, { meters: 600, nearMisses: 0 }, 60000);   // flew further, but fewer points than 300 m + 10 near misses
  assert.equal(r2.points, 600);
  assert.equal(r2.rank, 2);
  const r3 = await run(b, { meters: 100, nearMisses: 5000 });   // absurd near-miss count is capped to what 100 m allows
  assert.equal(r3.points, 100 + 50 * 23);
  const board = (await call("GET", "/api/leaderboard", null, a.token)).body.entries;
  assert.deepEqual(board.map((e) => [e.username, e.points]), [["FarFlyer", 1250], ["NearMiss", 800]].sort((x, y) => y[1] - x[1]));
});

test("streak: 3 days in a row banks 1 life, 6 days +2, saved to the account; a missed day starts over", async () => {
  const DAY = 86_400_000;
  const SEASON = 20794 * DAY + 3_600_000;   // the first day of the 6-month quest season, an hour in
  const { call, join, login, advance } = setup({}, SEASON);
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

test("Mystic Yeti pilots: only the holder can fly a Yeti; LOFI tier shows on the Ranks", async () => {
  const held = new Map();   // address -> holdings, a stand-in for Sui mainnet
  const lofi = { holdings: async (a) => held.get(a) || { yetis: [], lofi: 0, tier: null } };
  const img = async (url) => new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });
  const { call, join, advance } = setup({ lofi, fetchImpl: img });
  const a = await join("yeti-a", "YetiFan"), b = await join("yeti-b", "NoYeti");
  held.set(a.address, { yetis: [{ id: "0x1", number: 4526, name: "Mystic Yeti #4526" }], lofi: 250000, tier: "silver" });

  const h = await call("GET", "/api/holder", null, a.token);
  assert.equal(h.status, 200);
  assert.deepEqual(h.body.yetis, [{ number: 4526, name: "Mystic Yeti #4526", pilot: "yeti4526", traits: {} }]);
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
