// Publishes the lifetime Yeti rank contract (move-rank/) on Sui mainnet. The referee's own address publishes it, so it
// becomes the recorder (the only address that can record ranks) and pays the small gas for each rank update. Fund that
// address with a little mainnet SUI first (it prints it). Compile first:
//   cd move-rank && sui move build --dump-bytecode-as-base64 -e mainnet > ../rank-pkg.json
//
//   REFEREE_SEED=<64 hex> OWNER=0x<your address> node scripts/deploy-rank.mjs rank-pkg.json
//   (with no package file it only prints the referee's address and mainnet balance)
//
// Hands the AdminCap (can change the recorder) and the UpgradeCap to OWNER. Prints RANK_PACKAGE and RANK_OBJECT.
import fs from "node:fs";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Transaction } from "@mysten/sui/transactions";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { normalizeSuiAddress } from "@mysten/sui/utils";

const network = process.env.SUI_NETWORK || "mainnet";
const signer = Ed25519Keypair.fromSecretKey(Buffer.from(process.env.REFEREE_SEED, "hex"));
const client = new SuiGrpcClient({ network, baseUrl: process.env.SUI_RPC || `https://fullnode.${network}.sui.io:443` });
const me = signer.toSuiAddress();
const bal = await client.core.getBalance({ owner: me });
console.error(`referee address ${me} on ${network}: ${Number(bal.balance.balance) / 1e9} SUI`);
if (!process.argv[2]) process.exit(0);
if (!process.env.OWNER) throw new Error("Set OWNER to the address that should own the AdminCap and UpgradeCap");
const owner = normalizeSuiAddress(process.env.OWNER);
const pkg = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));

const tx = new Transaction();
tx.setSender(me);
const [upgradeCap] = tx.publish({ modules: pkg.modules, dependencies: pkg.dependencies });
tx.transferObjects([upgradeCap], owner);
const r = await client.signAndExecuteTransaction({ transaction: tx, signer, include: { effects: true, objectTypes: true } });
const t = r.Transaction || r.transaction || r;
if (t.effects && t.effects.status && t.effects.status.success === false) throw new Error("publish failed: " + JSON.stringify(t.effects.status));
await client.waitForTransaction({ digest: t.digest });
console.error("publish: " + t.digest);
const types = t.objectTypes || {};
const made = (suffix) => (t.effects.changedObjects || []).find((o) => o.idOperation === "Created" && (types[o.objectId] || "").endsWith(suffix)).objectId;
const ranks = made("::yeti_rank::YetiRanks"), adminCap = made("::yeti_rank::AdminCap");
const pkgId = types[ranks].split("::")[0];

const give = new Transaction();
give.setSender(me);
give.transferObjects([give.object(adminCap)], owner);
const g = await client.signAndExecuteTransaction({ transaction: give, signer, include: { effects: true } });
console.error("AdminCap to owner: " + (g.Transaction || g.transaction || g).digest);

console.log(JSON.stringify({ network, RANK_PACKAGE: pkgId, RANK_OBJECT: ranks, adminCap, owner, recorder: me }, null, 2));
