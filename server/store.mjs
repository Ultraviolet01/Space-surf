// Storage with two kinds of safe write:
//   create(key, value)        -> true only if the key did not exist (used for unique pilot names)
//   update(key, value, etag)  -> true only if nobody changed the key since read() gave that etag
// Redis (Upstash, from the Vercel Marketplace) in production, shared by every function instance; a Map for local runs and tests.
// Every key starts with "spacesurf:", so the game never reads or writes another app's keys in a shared database.

//   expire(key, seconds)      -> the key is deleted that long from now (writes keep it, as Redis KEEPTTL does)
export function memoryStore({ now = Date.now } = {}) {
  const m = new Map(); // key -> { value, etag, exp }
  let n = 0;
  const get = (key) => { const e = m.get(key); if (e && e.exp && e.exp <= now()) { m.delete(key); return undefined; } return e; };
  return {
    kind: "memory",
    async read(key) { const e = get(key); return e ? { value: structuredClone(e.value), etag: e.etag } : { value: null, etag: null }; },
    async create(key, value) { if (get(key)) return false; m.set(key, { value: structuredClone(value), etag: String(++n) }); return true; },
    async update(key, value, etag) {
      const e = get(key);
      if (!e || e.etag !== etag) return false;
      m.set(key, { value: structuredClone(value), etag: String(++n), exp: e.exp });
      return true;
    },
    async put(key, value) { const e = get(key); m.set(key, { value: structuredClone(value), etag: String(++n), exp: e && e.exp }); },
    async expire(key, seconds) { const e = get(key); if (e) e.exp = now() + seconds * 1000; },
    size: () => m.size,
  };
}

// Upstash Redis over its REST API (plain fetch, no package). Vercel's Upstash integration sets
// KV_REST_API_URL + KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN).
// Each key holds {"e": etag, "d": data}; update() swaps it only if the etag still matches, in one Lua script, so it is atomic.
const CAS = `local cur = redis.call('GET', KEYS[1])
if not cur then return 0 end
if cjson.decode(cur)['e'] ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
return 1`;

// The database not answering (down, slow or refusing): the API turns this into a 503, never a lost or half-made answer
export class StoreError extends Error { constructor(message) { super(message); this.name = "StoreError"; } }

// Each command gets timeoutMs to answer. Commands that are safe to send twice (GET, a plain SET of the same value,
// EXPIRE) are tried up to 3 times on a network error, a timeout or a 5xx; SET NX and the compare-and-swap are sent
// once, because a lost reply can't tell whether they took effect (mutate() reads the key again and decides).
export function redisStore({ url, token, prefix = "spacesurf:", fetchImpl = fetch, timeoutMs = 8000, retryDelayMs = 250 } = {}) {
  url = url || process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  token = token || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Redis is not configured: connect Upstash for Redis to the Vercel project (KV_REST_API_URL, KV_REST_API_TOKEN)");
  async function once(args) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
    let res;
    try { res = await fetchImpl(url, { method: "POST", signal: ctl.signal, headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify(args) }); }
    catch (e) { throw Object.assign(new StoreError("Redis: " + (e.name === "AbortError" ? "no answer in " + timeoutMs / 1000 + " s" : "can't connect (" + e.message + ")")), { retry: true }); }
    finally { clearTimeout(timer); }
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw Object.assign(new StoreError("Redis: " + (j.error || "HTTP " + res.status)), { retry: res.status >= 500 || res.status === 429 });
    return j.result;
  }
  async function cmd(...args) {
    const safe = args[0] === "GET" || args[0] === "EXPIRE" || (args[0] === "SET" && args[3] === "KEEPTTL");
    for (let i = 0; ; i++) {
      try { return await once(args); }
      catch (e) { if (!safe || !e.retry || i >= 2) throw e; await new Promise((r) => setTimeout(r, retryDelayMs * (i + 1))); }
    }
  }
  const k = (key) => prefix + key;
  const wrap = (value) => { const e = crypto.randomUUID(); return { e, text: JSON.stringify({ e, d: value }) }; };
  return {
    kind: "redis",
    async read(key) {
      const raw = await cmd("GET", k(key));
      if (raw == null) return { value: null, etag: null };
      const { e, d } = JSON.parse(raw);
      return { value: d, etag: e };
    },
    async create(key, value) { return (await cmd("SET", k(key), wrap(value).text, "NX")) === "OK"; },
    async update(key, value, etag) { return (await cmd("EVAL", CAS, "1", k(key), String(etag), wrap(value).text)) === 1; },
    async put(key, value) { await cmd("SET", k(key), wrap(value).text, "KEEPTTL"); },
    async expire(key, seconds) { await cmd("EXPIRE", k(key), String(Math.max(1, Math.floor(seconds)))); },
  };
}

// Read-modify-write on one key, retrying if someone else wrote in between.
// Under contention (many runs landing on one board at once) each retry waits a little longer, at random, so the writers
// spread out instead of colliding again.
export async function mutate(store, key, fn, fallback) {
  for (let i = 0; i < 16; i++) {
    const { value, etag } = await store.read(key);
    const next = fn(value ?? structuredClone(fallback));
    if (next === undefined) return value; // fn chose not to change anything
    const ok = etag === null ? await store.create(key, next) : await store.update(key, next, etag);
    if (ok) return next;
    await new Promise((r) => setTimeout(r, Math.random() * 5 * (i + 1)));
  }
  throw new StoreError("Too much contention on " + key);
}
