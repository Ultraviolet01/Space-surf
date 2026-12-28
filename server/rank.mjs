// Lifetime Yeti ranks on Sui mainnet (move-rank/, module yeti_rank). Each Yeti's record is kept under the NFT's own
// object id, so it stays with the Yeti when it changes hands. The referee's address records; anyone can read.
import { bcs } from "@mysten/sui/bcs";

const Table = bcs.struct("Table", { id: bcs.Address, size: bcs.u64() });
export const RanksBcs = bcs.struct("YetiRanks", { id: bcs.Address, recorder: bcs.Address, yetis: Table, count: bcs.u64() });
// Field for field as `Yeti` in move-rank/sources/yeti_rank.move
export const STATS = ["meters", "runs", "longRuns", "best", "nearMisses", "stardust", "horns", "cards", "days"];
export const YetiBcs = bcs.struct("Yeti", { meters: bcs.u64(), runs: bcs.u64(), long_runs: bcs.u64(), best: bcs.u64(), near_misses: bcs.u64(),
  stardust: bcs.u64(), horns: bcs.u64(), cards: bcs.u64(), days: bcs.u64(), points: bcs.u64(), rank: bcs.u8() });
const FieldBcs = bcs.struct("Field", { id: bcs.Address, name: bcs.Address, value: YetiBcs });

export function rankChain({ client, seedHex, packageId, ranksId }) {
  let signer = null, tableId = null;
  const keypair = async () => {
    if (signer) return signer;
    const { Ed25519Keypair } = await import("@mysten/sui/keypairs/ed25519");
    return (signer = Ed25519Keypair.fromSecretKey(Buffer.from(seedHex, "hex")));
  };
  const table = async () => {
    if (tableId) return tableId;
    const { object } = await client.getObject({ objectId: ranksId, include: { content: true } });
    return (tableId = RanksBcs.parse(object.content).yetis.id);
  };
  return {
    // A Yeti's record on-chain, or null if it has none yet
    async read(yetiId) {
      const { deriveDynamicFieldID } = await import("@mysten/sui/utils");
      const fieldId = deriveDynamicFieldID(await table(), "0x2::object::ID", bcs.Address.serialize(yetiId).toBytes());
      try {
        const { object } = await client.getObject({ objectId: fieldId, include: { content: true } });
        const v = FieldBcs.parse(object.content).value;
        return { meters: +v.meters, runs: +v.runs, longRuns: +v.long_runs, best: +v.best, nearMisses: +v.near_misses, stardust: +v.stardust,
          horns: +v.horns, cards: +v.cards, days: +v.days, points: +v.points, rank: v.rank };
      } catch (e) {
        if (/not.?found|does not exist|deleted/i.test(e.message)) return null;
        throw e;
      }
    },
    // items: [{ yeti: object id, ...STATS }] in one transaction (one record call each), paid by the referee. Returns the digest.
    async submit(items) {
      const { Transaction } = await import("@mysten/sui/transactions");
      const kp = await keypair();
      const tx = new Transaction();
      tx.setSender(kp.toSuiAddress());
      for (const it of items) {
        tx.moveCall({ target: packageId + "::yeti_rank::record",
          arguments: [tx.object(ranksId), tx.pure.id(it.yeti), ...STATS.map((k) => tx.pure.u64(Math.max(0, Math.floor(it[k] || 0))))] });
      }
      const r = await client.signAndExecuteTransaction({ transaction: tx, signer: kp, include: { effects: true } });
      const t = r.Transaction || r.transaction || r.FailedTransaction || r;
      const st = t.effects && t.effects.status;
      if (st && st.success === false) throw new Error("yeti rank transaction failed: " + JSON.stringify(st.error || st));
      if (!t.digest) throw new Error("yeti rank transaction: no digest");
      return t.digest;
    },
  };
}
