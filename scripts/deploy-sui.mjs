// Publishes the arcade contract and sets it up, using the TypeScript SDK (works where the Sui CLI can't reach the
// network). Compile first:  cd move && sui move build --dump-bytecode-as-base64 --no-tree-shaking -e <network> > ../pkg.json
//
//   SUI_NETWORK=testnet DEPLOYER_KEY=suiprivkey... REFEREE_SEED=<64 hex> OWNER=0x<your address> \
//     node scripts/deploy-sui.mjs pkg.json
//
// 1. publishes the package (gas from the deployer), 2. sets the referee key, 3. hands the AdminCap and the UpgradeCap
// to OWNER. Prints SUI_PACKAGE and SUI_ARCADE for the server's settings.
import fs from "node:fs";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Transaction } from "@mysten/sui/transactions";
import { decodeSuiPrivateKey } from "@mysten/sui/cryptography";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { normalizeSuiAddress } from "@mysten/sui/utils";
import { refereeFromSeed } from "../server/ticket.mjs";

const network = process.env.SUI_NETWORK || "testnet";
const owner = normalizeSuiAddress(process.env.OWNER || "");
if (!process.env.OWNER) throw new Error("Set OWNER to the address that should own the AdminCap and UpgradeCap");
const referee = refereeFromSeed(process.env.REFEREE_SEED);
const { secretKey } = decodeSuiPrivateKey(process.env.DEPLOYER_KEY || "");
const signer = Ed25519Keypair.fromSecretKey(secretKey);
const pkg = JSON.parse(fs.readFileSync(process.argv[2] || "pkg.json", "utf8"));
const client = new SuiGrpcClient({ network, baseUrl: process.env.SUI_RPC || `https://fullnode.${network}.sui.io:443` });

async function run(tx, what) {
  tx.setSender(signer.toSuiAddress());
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

console.error("deployer " + signer.toSuiAddress() + " on " + network + ", owner " + owner);
const pub = new Transaction();
const [upgradeCap] = pub.publish({ modules: pkg.modules, dependencies: pkg.dependencies });
pub.transferObjects([upgradeCap], owner);
const t1 = await run(pub, "publish");
const packageId = Object.values(t1.objectTypes || {}).length
  ? (t1.effects.changedObjects || []).find((o) => o.idOperation === "Created" && (t1.objectTypes[o.objectId] || "") === "package")?.objectId
  : null;
const arcade = created(t1, "::arcade::Arcade");
const adminCap = created(t1, "::arcade::AdminCap");
const pkgId = packageId || (t1.objectTypes[arcade] || "").split("::")[0];

const setup = new Transaction();
setup.moveCall({ target: `${pkgId}::arcade::set_referee`, arguments: [setup.object(adminCap), setup.object(arcade), setup.pure.vector("u8", [...Buffer.from(referee.publicHex, "hex")])] });
setup.transferObjects([setup.object(adminCap)], owner);
await run(setup, "set referee + hand over AdminCap");

console.log(JSON.stringify({ network, SUI_PACKAGE: pkgId, SUI_ARCADE: arcade, adminCap, owner, referee: referee.publicHex }, null, 2));
