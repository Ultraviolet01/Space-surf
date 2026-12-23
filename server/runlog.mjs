// Records every ranked run on Sui, in the run log contract (move-log/, <package>::run_log::record).
//
// After the replay referee accepts a run, the server queues it. A background flush stores each run's full record on
// Walrus (with its seed and path, so anyone can replay it), signs a record of the run with the referee key, and sends
// a batch of records to Sui in one transaction. The transaction is paid by the referee's own Sui address (the
// ed25519 referee key is also a Sui account), so players never sign or pay anything for it.
import crypto from "node:crypto";
import { bcs } from "@mysten/sui/bcs";
import { normalizeSuiAddress } from "@mysten/sui/utils";

export const LOG_PREFIX = "spacesurf:log:v1";
export const MODES = { free: 0, prize: 1, demo: 2 };   // Cruise, Cup, demo (guests, judges, test flights: not ranked)

export const RecordBcs = bcs.struct("Record", {
  prefix: bcs.vector(bcs.u8()),
  log: bcs.Address,
  run_id: bcs.vector(bcs.u8()),
  player: bcs.Address,
  mode: bcs.u8(),
  week: bcs.u64(),
  name: bcs.string(),
  ship: bcs.string(),
  meters: bcs.u64(),
  near_misses: bcs.u64(),
  points: bcs.u64(),
  duration_ms: bcs.u64(),
  steps: bcs.u64(),
  stardust: bcs.u64(),
  lives_used: bcs.u64(),
  seed: bcs.vector(bcs.u8()),
  path_hash: bcs.vector(bcs.u8()),
  blob_id: bcs.string(),
  finished_ms: bcs.u64(),
});

const cut = (s, n) => { let b = Buffer.from(String(s || "")); if (b.length <= n) return String(s || ""); return b.subarray(0, n).toString().replace(/\uFFFD+$/, ""); };

// f: { log, runId (hex), player, mode ("free"|"prize"), week, name, ship, meters, nearMisses, points, durationMs, steps,
//      stardust, livesUsed, seed (hex), pathHash (hex), blobId, finishedMs }
export function makeRecord(f) {
  return Buffer.from(RecordBcs.serialize({
    prefix: [...Buffer.from(LOG_PREFIX)],
    log: normalizeSuiAddress(f.log),
    run_id: [...Buffer.from(f.runId, "hex")],
    player: normalizeSuiAddress(f.player),
    mode: MODES[f.mode] ?? 0,
    week: BigInt(f.week || 0),
    name: cut(f.name, 32),
    ship: cut(f.ship, 32),
    meters: BigInt(f.meters), near_misses: BigInt(f.nearMisses), points: BigInt(f.points),
    duration_ms: BigInt(f.durationMs), steps: BigInt(f.steps), stardust: BigInt(f.stardust || 0), lives_used: BigInt(f.livesUsed || 0),
    seed: [...Buffer.from(f.seed || "", "hex")],
    path_hash: [...Buffer.from(f.pathHash || "", "hex")],
    blob_id: cut(f.blobId, 64),
    finished_ms: BigInt(f.finishedMs || 0),
  }).toBytes());
}

export function signRecord(referee, fields) {
  const record = makeRecord(fields);
  return { record: record.toString("hex"), sig: crypto.sign(null, record, referee.privateKey).toString("hex") };
}

// Sends signed records to Sui in one transaction, paid by the referee's address. Returns the transaction digest.
export function suiRecorder({ client, seedHex, packageId, logId }) {
  let signer = null;
  const keypair = async () => {
    if (signer) return signer;
    const { Ed25519Keypair } = await import("@mysten/sui/keypairs/ed25519");
    return (signer = Ed25519Keypair.fromSecretKey(Buffer.from(seedHex, "hex")));
  };
  return {
    async address() { return (await keypair()).toSuiAddress(); },
    async submit(items) {
      const { Transaction } = await import("@mysten/sui/transactions");
      const kp = await keypair();
      const tx = new Transaction();
      tx.setSender(kp.toSuiAddress());
      for (const { record, sig } of items) {
        tx.moveCall({ target: packageId + "::run_log::record", arguments: [tx.object(logId), tx.pure.vector("u8", [...Buffer.from(record, "hex")]), tx.pure.vector("u8", [...Buffer.from(sig, "hex")])] });
      }
      const r = await client.signAndExecuteTransaction({ transaction: tx, signer: kp, include: { effects: true } });
      const t = r.Transaction || r.transaction || r.FailedTransaction || r;
      const st = t.effects && t.effects.status;
      if (st && st.success === false) throw new Error("run log transaction failed: " + JSON.stringify(st.error || st));
      if (!t.digest) throw new Error("run log transaction: no digest");
      return t.digest;
    },
  };
}

// Fixture generator: node server/runlog.mjs <seedHex> '<fields as JSON>'
if (import.meta.url === `file://${process.argv[1]}`) {
  const { refereeFromSeed } = await import("./ticket.mjs");
  const [seed, fields] = process.argv.slice(2);
  const ref = refereeFromSeed(seed);
  console.log(JSON.stringify({ referee: ref.publicHex, ...signRecord(ref, JSON.parse(fields)) }));
}
