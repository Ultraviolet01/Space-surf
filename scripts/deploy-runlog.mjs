// Publishes the run log contract (move-log/) and sets it up. The referee's own Sui address publishes it and later
// pays for every run it records, so fund that address first (it prints it). Compile first:
//   cd move-log && sui move build --dump-bytecode-as-base64 -e testnet > ../runlog-pkg.json
//
//   SUI_NETWORK=testnet REFEREE_SEED=<64 hex> OWNER=0x<your address> node scripts/deploy-runlog.mjs runlog-pkg.json
//   (with no package file it only prints the referee's address and balance)
//
// 1. publishes the package, 2. sets the referee key, 3. hands the AdminCap and the UpgradeCap to OWNER,
// 4. dry-runs recording a referee-signed Cup run (simulated, nothing is written) and one signed for another log.
// Prints RUNLOG_PACKAGE and RUNLOG_OBJECT for the server's settings. With SUI_NETWORK=mainnet it's the Cup's run log
// (Cup runs only, kept on a network that isn't reset): it prints CUP_LOG_PACKAGE and CUP_LOG_OBJECT instead.
import fs from "node:fs";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Transaction } from "@mysten/sui/transactions";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { refereeFromSeed } from "../server/ticket.mjs";
import { signRecord } from "../server/runlog.mjs";

const network = process.env.SUI_NETWORK || "testnet";
const referee = refereeFromSeed(process.env.REFEREE_SEED);
const signer = Ed25519Keypair.fromSecretKey(Buffer.from(process.env.REFEREE_SEED, "hex"));
const client = new SuiGrpcClient({ network, baseUrl: process.env.SUI_RPC || `https://fullnode.${network}.sui.io:443` });
const me = signer.toSuiAddress();
const bal = await client.core.getBalance({ owner: me });
console.error(`referee address ${me} on ${network}: ${Number(bal.balance.balance) / 1e9} SUI`);
if (!process.argv[2]) process.exit(0);
if (!process.env.OWNER) throw new Error("Set OWNER to the address that should own the AdminCap and UpgradeCap");
const owner = normalizeSuiAddress(process.env.OWNER);
const pkg = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));

async function run(tx, what) {
  tx.setSender(me);
  const r = await client.signAndExecuteTransaction({ transaction: tx, signer, include: { effects: true, objectTypes: true } });
  const t = r.Transaction || r.transaction || r;
  if (t.effects && t.effects.status && t.effects.status.success === false) throw new Error(what + " failed: " + JSON.stringify(t.effects.status));
  await client.waitForTransaction({ digest: t.digest });
  console.error(what + ": " + t.digest);
  return t;
}
const created = (t, suffix) => {
  const types = t.objectTypes || {};
  const ch = (t.effects.changedObjects || []).filter((o) => o.idOperation === "Created" && (types[o.objectId] || "").endsWith(suffix));
  if (ch.length !== 1) throw new Error("couldn't find the created " + suffix + " in " + JSON.stringify(types));
  return ch[0].objectId;
};

const pub = new Transaction();
const [upgradeCap] = pub.publish({ modules: pkg.modules, dependencies: pkg.dependencies });
pub.transferObjects([upgradeCap], owner);

// Mainnet asks a publish to reserve a large gas budget (1.03 SUI in December 2026; what isn't used is refunded, the
// real cost is a few cents), so the address must hold more than that. Asked first, by a simulation with a tiny budget.
{
  // the node names one floor at a time (any transaction's, then a publish's): ask again with each floor it names
  let min = 0n;
  for (let i = 0; i < 4; i++) {
    const probe = new Transaction();
    probe.setSender(me);
    const [cap] = probe.publish({ modules: pkg.modules, dependencies: pkg.dependencies });
    probe.transferObjects([cap], owner);
    probe.setGasBudget(min || 1n);
    const named = await client.core.simulateTransaction({ transaction: probe }).then(() => 0n, (e) => BigInt((/lower than min: (\d+)/.exec(e.message) || [0, 0])[1]));
    if (named <= min) break;
    min = named;
  }
  const have = BigInt(bal.balance.balance), need = min + 20_000_000n;   // and a little for the setup transaction
  if (min) console.error(`publishing reserves at least ${Number(min) / 1e9} SUI of gas on ${network} (mostly refunded)`);
  if (have < need) {
    console.error(`${me} has ${Number(have) / 1e9} SUI: send it at least ${(Number(need - have) / 1e9).toFixed(3)} SUI more, then run this again. Nothing was published.`);
    process.exit(1);
  }
}
const t1 = await run(pub, "publish");
const log = created(t1, "::run_log::RunLog");
const adminCap = created(t1, "::run_log::AdminCap");
const pkgId = (t1.objectTypes[log] || "").split("::")[0];

const setup = new Transaction();
setup.moveCall({ target: `${pkgId}::run_log::set_referee`, arguments: [setup.object(adminCap), setup.object(log), setup.pure.vector("u8", [...Buffer.from(referee.publicHex, "hex")])] });
setup.transferObjects([setup.object(adminCap)], owner);
await run(setup, "set referee + hand over AdminCap");

// A dry run of recording: a referee-signed Cup run for this log goes through; the same run signed for another log is
// refused (EWrongLog, 3). Simulated only, so nothing is written to the log.
const sample = (logId) => signRecord(referee, { log: logId, runId: "5a".repeat(16), player: owner, mode: "prize", week: 2975, name: "Dry run", ship: "Lofi",
  meters: 300, nearMisses: 1, points: 350, durationMs: 60_000, steps: 3600, stardust: 0, livesUsed: 0, seed: "00".repeat(16), pathHash: "00".repeat(32), blobId: "", finishedMs: Date.now() });
for (const [what, logId] of [["a referee-signed Cup run", log], ["the same run signed for another log", "0x" + "1".repeat(64)]]) {
  const tx = new Transaction();
  tx.setSender(me);
  const { record, sig } = sample(logId);
  tx.moveCall({ target: `${pkgId}::run_log::record`, arguments: [tx.object(log), tx.pure.vector("u8", [...Buffer.from(record, "hex")]), tx.pure.vector("u8", [...Buffer.from(sig, "hex")])] });
  const r = await client.core.simulateTransaction({ transaction: tx, include: { effects: true, events: true } });
  const t = r.Transaction || r.FailedTransaction;
  const g = t.effects && t.effects.gasUsed;
  console.error("dry run, " + what + ": " + (t.status && t.status.success ? "recorded (" + (t.events || []).map((e) => e.eventType.split("::").pop()).join(", ") + "), gas " +
    (Number(BigInt(g.computationCost) + BigInt(g.storageCost) - BigInt(g.storageRebate)) / 1e9).toFixed(4) + " SUI" : "refused: " + JSON.stringify(t.status && t.status.error).slice(0, 160)));
}

const names = network === "mainnet" ? ["CUP_LOG_PACKAGE", "CUP_LOG_OBJECT"] : ["RUNLOG_PACKAGE", "RUNLOG_OBJECT"];
console.log(JSON.stringify({ network, [names[0]]: pkgId, [names[1]]: log, adminCap, owner, recorder: me }, null, 2));
