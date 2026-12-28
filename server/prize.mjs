// Prize mode's weekly LOFI pool: reads the Pool object on Sui mainnet (move-prize/sources/prize.move), checks run
// payments (RunBought events), and works out who wins what with the same split and rounding as the contract, so the
// admin's payout matches what the game shows.
import { bcs } from "@mysten/sui/bcs";
import { normalizeSuiAddress } from "@mysten/sui/utils";

export const LOFI_COIN = "0xf22da9a24ad027cccb5f2d496cbe91de953d363513db08a3a734d361c7c17503::LOFI::LOFI";
export const LOFI_DECIMALS = 9;
// Basis points per place, 1st to 10th: must match split() in prize.move
export const SPLIT = [3000, 2000, 1200, 800, 600, 600, 500, 500, 400, 400];

const Table = bcs.struct("Table", { id: bcs.Address, size: bcs.u64() });
const Balance = bcs.struct("Balance", { value: bcs.u64() });
export const PoolBcs = bcs.struct("Pool", { id: bcs.Address, sponsor: Balance, run_fee: bcs.u64(), weeks: Table, paid: Table,
  total_deposited: bcs.u64(), total_paid: bcs.u64() });
export const WeekBcs = bcs.struct("Week", { fees: Balance, players: Table, runs: bcs.u64() });
export const AdminBcs = bcs.struct("PrizeAdmin", { id: bcs.Address, pool: bcs.Address });
export const RunBoughtBcs = bcs.struct("RunBought", { pool: bcs.Address, week: bcs.u64(), player: bcs.Address, fee: bcs.u64(), run: bcs.u64() });

// Splits `total` (BigInt) among n winners like pay_out in prize.move: shares scaled to the first n places, dust to 1st
export function splitPrize(total, n) {
  total = BigInt(total);
  if (n <= 0) return [];
  const w = SPLIT.slice(0, n).reduce((a, b) => a + BigInt(b), 0n);
  const out = SPLIT.slice(0, n).map((s) => (total * BigInt(s)) / w);
  out[0] += total - out.reduce((a, b) => a + b, 0n);
  return out;
}

// "1234500000000" -> "1,234.5" (whole units, up to 2 decimals)
export function formatUnits(raw, decimals = LOFI_DECIMALS) {
  const v = BigInt(raw), d = 10n ** BigInt(decimals);
  const whole = v / d, frac = ((v % d) * 100n) / d;
  return whole.toLocaleString("en-US") + (frac ? "." + String(frac).padStart(2, "0").replace(/0$/, "") : "");
}

export function prizePool({ client, poolId, packageId, ttlMs = 30_000, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const cache = new Map();
  const cached = async (key, fn) => {
    const c = cache.get(key);
    if (c && now() - c.at < ttlMs) return c.value;
    const value = await fn();
    cache.set(key, { at: now(), value });
    if (cache.size > 64) cache.delete(cache.keys().next().value);   // one entry per week asked about: keep it small
    return value;
  };
  const field = async (parentId, type, bytes) => {
    try { return (await client.core.getDynamicField({ parentId, name: { type, bcs: bytes } })).dynamicField; }
    catch (e) { if (/not.?found|does not exist|NOT_FOUND/i.test(String(e && e.message))) return null; throw e; }
  };
  const u64 = (n) => bcs.u64().serialize(n).toBytes();

  async function pool() {
    const { object } = await client.core.getObject({ objectId: poolId, include: { content: true } });
    const p = PoolBcs.parse(object.content);
    return { sponsor: p.sponsor.value, runFee: p.run_fee, weeksId: p.weeks.id, paidId: p.paid.id, totalDeposited: p.total_deposited, totalPaid: p.total_paid };
  }
  // Every address in a Table<address, _>
  async function addresses(tableId) {
    const out = [];
    let cursor = null;
    do {
      const r = await client.core.listDynamicFields({ parentId: tableId, cursor, limit: 50 });
      for (const f of r.dynamicFields) out.push(bcs.Address.parse(f.name.bcs));
      cursor = r.hasNextPage ? r.cursor : null;
    } while (cursor);
    return out;
  }
  // The pool, plus one week's run fees, the players who bought runs, and whether that week was paid out.
  // Amounts are strings (raw units).
  async function state(week, { fresh = false } = {}) {
    if (fresh) cache.delete("w" + week);
    return cached("w" + week, async () => {
      const p = await pool();
      const [wf, paid] = await Promise.all([field(p.weeksId, "u64", u64(week)), field(p.paidId, "u64", u64(week))]);
      let fees = "0", runs = "0", players = [];
      if (wf) {
        const w = WeekBcs.parse(wf.value.bcs);
        fees = w.fees.value; runs = w.runs;
        players = await addresses(w.players.id);
      }
      return { sponsor: p.sponsor, runFee: p.runFee, totalDeposited: p.totalDeposited, totalPaid: p.totalPaid,
        week, fees, runs, players, paid: !!paid };
    });
  }
  // Every Prize run `player` paid for in transaction `digest`, in order: [{ week, fee, run }] (a transaction can buy several).
  // Waits a little for a transaction the wallet just sent to reach the fullnode.
  async function runPayments(digest, player, { tries = 6 } = {}) {
    const want = normalizeSuiAddress(player), pool = normalizeSuiAddress(poolId);
    const type = normalizeSuiAddress(packageId) + "::prize::RunBought";
    for (let i = 0; i < tries; i++) {
      let r;
      try { r = await client.core.getTransaction({ digest, include: { events: true } }); }
      catch (e) { if (i === tries - 1) throw e; await sleep(800 + i * 400); continue; }
      const tx = r.Transaction;
      if (!tx || !tx.status || !tx.status.success) return [];
      const out = [];
      for (const ev of tx.events || []) {
        const [pkg, mod, name] = String(ev.eventType).split("::");
        if (normalizeSuiAddress(pkg) + "::" + mod + "::" + name !== type) continue;
        const e = RunBoughtBcs.parse(ev.bcs);
        if (normalizeSuiAddress(e.pool) === pool && normalizeSuiAddress(e.player) === want) out.push({ week: Number(e.week), fee: e.fee, run: Number(e.run) });
      }
      return out;
    }
    return [];
  }
  // The first of them, or null
  const runPayment = async (digest, player, opts) => (await runPayments(digest, player, opts))[0] || null;
  // Whether `address` holds this pool's PrizeAdmin key (the key that sets the fee and pays the weeks)
  async function isAdmin(address) {
    const want = normalizeSuiAddress(poolId);
    let cursor = null;
    do {
      const r = await client.core.listOwnedObjects({ owner: address, type: normalizeSuiAddress(packageId) + "::prize::PrizeAdmin", cursor, limit: 50, include: { content: true } });
      for (const o of r.objects || []) if (normalizeSuiAddress(AdminBcs.parse(o.content).pool) === want) return true;
      cursor = r.hasNextPage ? r.cursor : null;
    } while (cursor);
    return false;
  }
  return { state, runPayment, runPayments, isAdmin };
}
