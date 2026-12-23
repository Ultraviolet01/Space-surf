// Publishes the run log contract (move-log/) and sets it up. The referee's own Sui address publishes it and later
// pays for every run it records, so fund that address first (it prints it). Compile first:
//   cd move-log && sui move build --dump-bytecode-as-base64 -e testnet > ../runlog-pkg.json
//
//   SUI_NETWORK=testnet REFEREE_SEED=<64 hex> OWNER=0x<your address> node scripts/deploy-runlog.mjs runlog-pkg.json
//   (with no package file it only prints the referee's address and balance)
//
// 1. publishes the package, 2. sets the referee key, 3. hands the AdminCap and the UpgradeCap to OWNER.
// Prints RUNLOG_PACKAGE and RUNLOG_OBJECT for the server's settings.
import fs from "node:fs";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Transaction } from "@mysten/sui/transactions";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { refereeFromSeed } from "../server/ticket.mjs";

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
const t1 = await run(pub, "publish");
const log = created(t1, "::run_log::RunLog");
const adminCap = created(t1, "::run_log::AdminCap");
const pkgId = (t1.objectTypes[log] || "").split("::")[0];

const setup = new Transaction();
setup.moveCall({ target: `${pkgId}::run_log::set_referee`, arguments: [setup.object(adminCap), setup.object(log), setup.pure.vector("u8", [...Buffer.from(referee.publicHex, "hex")])] });
setup.transferObjects([setup.object(adminCap)], owner);
await run(setup, "set referee + hand over AdminCap");

console.log(JSON.stringify({ network, RUNLOG_PACKAGE: pkgId, RUNLOG_OBJECT: log, adminCap, owner, recorder: me }, null, 2));
