// The weekly LOFI prize pool: reads the Pool object on Sui mainnet (move-prize/sources/prize.move) and works out who
// wins what, with the same split and rounding as the contract, so the admin's payout matches what the game shows.
import { bcs } from "@mysten/sui/bcs";

export const LOFI_COIN = "0xf22da9a24ad027cccb5f2d496cbe91de953d363513db08a3a734d361c7c17503::LOFI::LOFI";
export const LOFI_DECIMALS = 9;
// Basis points per place, 1st to 10th: must match split() in prize.move
export const SPLIT = [3000, 2000, 1200, 800, 600, 600, 500, 500, 400, 400];

const Table = bcs.struct("Table", { id: bcs.Address, size: bcs.u64() });
const Balance = bcs.struct("Balance", { value: bcs.u64() });
export const PoolBcs = bcs.struct("Pool", { id: bcs.Address, sponsor: Balance, entry_fee: bcs.u64(), weeks: Table, paid: Table,
  total_deposited: bcs.u64(), total_paid: bcs.u64() });
const WeekBcs = bcs.struct("Week", { fees: Balance, entrants: Table, count: bcs.u64() });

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

export function prizePool({ client, poolId, ttlMs = 30_000, now = Date.now }) {
  const cache = new Map();
  const cached = async (key, fn) => {
    const c = cache.get(key);
    if (c && now() - c.at < ttlMs) return c.value;
    const value = await fn();
    cache.set(key, { at: now(), value });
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
    return { sponsor: p.sponsor.value, entryFee: p.entry_fee, weeksId: p.weeks.id, paidId: p.paid.id, totalDeposited: p.total_deposited, totalPaid: p.total_paid };
  }
  // Every address in a Table<address, bool>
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
  // The pool, plus one week's paid entry and whether that week was paid out. Amounts are strings (raw units).
  async function state(week, { fresh = false } = {}) {
    if (fresh) cache.delete("w" + week);
    return cached("w" + week, async () => {
      const p = await pool();
      const [wf, paid] = await Promise.all([field(p.weeksId, "u64", u64(week)), field(p.paidId, "u64", u64(week))]);
      let fees = "0", entrants = [];
      if (wf) {
        const w = WeekBcs.parse(wf.value.bcs);
        fees = w.fees.value;
        entrants = await addresses(w.entrants.id);
      }
      return { sponsor: p.sponsor, entryFee: p.entryFee, totalDeposited: p.totalDeposited, totalPaid: p.totalPaid,
        week, fees, entrants, paid: !!paid };
    });
  }
  return { state };
}
