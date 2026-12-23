import test from "node:test";
import assert from "node:assert/strict";
import { redisStore, memoryStore, mutate } from "../server/store.mjs";
import { createApp } from "../server/core.mjs";

// A stand-in for Upstash's REST API: POST [command, ...args] with a bearer token, answers { result }.
// It runs GET, SET (with NX) and the store's compare-and-swap script the way Redis would.
function fakeUpstash(token = "tok") {
  const db = new Map(), seen = [];
  const fetchImpl = async (url, init) => {
    if (init.headers.authorization !== "Bearer " + token) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    const [cmd, ...a] = JSON.parse(init.body);
    seen.push(cmd);
    let result;
    if (cmd === "GET") result = db.has(a[0]) ? db.get(a[0]) : null;
    else if (cmd === "SET") { if (a[2] === "NX" && db.has(a[0])) result = null; else { db.set(a[0], a[1]); result = "OK"; } }
    else if (cmd === "EVAL") {
      assert.match(a[0], /cjson\.decode\(cur\)\['e'\] ~= ARGV\[1\]/);
      assert.equal(a[1], "1");
      const [, , key, etag, value] = a;
      const cur = db.get(key);
      result = cur && JSON.parse(cur).e === etag ? (db.set(key, value), 1) : 0;
    } else if (cmd === "EXPIRE") result = db.has(a[0]) ? 1 : 0;
    else return new Response(JSON.stringify({ error: "unknown command" }), { status: 400 });
    return new Response(JSON.stringify({ result }), { status: 200 });
  };
  return { db, seen, fetchImpl };
}

test("redis store: create once, update only with the current etag", async () => {
  const up = fakeUpstash();
  const s = redisStore({ url: "https://x.upstash.io", token: "tok", fetchImpl: up.fetchImpl });
  assert.deepEqual(await s.read("a"), { value: null, etag: null });
  assert.equal(await s.create("a", { n: 1 }), true);
  assert.equal(await s.create("a", { n: 2 }), false);
  const r = await s.read("a");
  assert.deepEqual(r.value, { n: 1 });
  assert.equal(await s.update("a", { n: 3 }, r.etag), true);
  assert.equal(await s.update("a", { n: 4 }, r.etag), false);   // stale etag
  assert.deepEqual((await s.read("a")).value, { n: 3 });
  assert.ok([...up.db.keys()].every((k) => k.startsWith("spacesurf:")));
  assert.equal(await mutate(s, "count", (v) => v + 1, 0), 1);
  assert.equal(await mutate(s, "count", (v) => v + 1, 0), 2);
});

test("redis store: needs its settings, reports errors", async () => {
  assert.throws(() => redisStore({ url: "", token: "" }), /Redis is not configured/);
  const s = redisStore({ url: "https://x.upstash.io", token: "wrong", fetchImpl: fakeUpstash().fetchImpl });
  await assert.rejects(s.read("a"), /Unauthorized/);
});

test("the game API runs on the redis store", async () => {
  const up = fakeUpstash();
  const app = createApp({ store: redisStore({ url: "https://x.upstash.io", token: "tok", fetchImpl: up.fetchImpl }), secret: "s", env: {} });
  const r = await app.handle(new Request("http://x/api/leaderboard"));
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).entries, []);
});

test("expiry: keys that only matter for a while go away, and writes keep the expiry (as Redis KEEPTTL)", async () => {
  let t = 0;
  const m = memoryStore({ now: () => t });
  await m.create("a", 1); await m.expire("a", 10);
  await mutate(m, "a", (v) => v + 1, 0);           // a write keeps the expiry
  assert.equal((await m.read("a")).value, 2);
  t = 11_000;
  assert.equal((await m.read("a")).value, null);   // gone
  assert.equal(await m.create("a", 5), true);      // and the key is free again
  // Redis: writes ask Redis to keep the key's expiry, and expire() sends EXPIRE
  const u = fakeUpstash(), r = redisStore({ url: "https://x", token: "tok", fetchImpl: u.fetchImpl });
  const sent = [];
  const spy = redisStore({ url: "https://x", token: "tok", fetchImpl: async (url, init) => { sent.push(JSON.parse(init.body)); return u.fetchImpl(url, init); } });
  await spy.put("k", 1); await spy.expire("k", 60);
  const { etag } = await spy.read("k"); await spy.update("k", 2, etag);
  assert.deepEqual(sent[0].slice(-1), ["KEEPTTL"]);
  assert.deepEqual(sent[1], ["EXPIRE", "spacesurf:k", "60"]);
  assert.match(sent[3][1], /'KEEPTTL'/);
  assert.equal((await r.read("k")).value, 2);
});
