// Checks a Space Surf run for yourself: downloads its record from Walrus, checks the referee's signature, and replays
// the run from its seed and the rocket's recorded path through the game's own rules (public/js/sim.js).
//   node scripts/verify-run.mjs <Walrus blob id> [aggregator URL]
// A Cup run's file is also kept by the game's server for over a year (Walrus testnet keeps files for about 50 days):
//   node scripts/verify-run.mjs <run id, 32 hex> [site URL]
// Either way the file is the referee's signed record, and its path hash and seed are in the run's record on Sui.
import crypto from "node:crypto";
import zlib from "node:zlib";
import { createRequire } from "node:module";
const Sim = createRequire(import.meta.url)("../public/js/sim.js");
const { botCheck } = await import("../server/botcheck.mjs");

const [blobId, where] = process.argv.slice(2);
if (!blobId) { console.error("usage: node scripts/verify-run.mjs <blob id> [aggregator]  or  <run id> [site]"); process.exit(2); }
const byRun = /^[0-9a-f]{32}$/.test(blobId);
const url = byRun ? (where || "https://space-surf.vercel.app").replace(/\/+$/, "") + "/api/run/file?run=" + blobId
  : (where || "https://aggregator.walrus-testnet.walrus.space").replace(/\/+$/, "") + "/v1/blobs/" + blobId;
const res = await fetch(url);
if (!res.ok) throw new Error((byRun ? "the game's server" : "Walrus") + ": HTTP " + res.status);
const { record, sig } = await res.json();
const pub = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(record.referee, "hex")]), format: "der", type: "spki" });
const signed = crypto.verify(null, Buffer.from(JSON.stringify(record)), pub, Buffer.from(sig, "hex"));
console.log("signed by the referee", record.referee.slice(0, 16) + "…:", signed ? "yes" : "NO");
console.log("recorded in the run log " + String(record.runLog || "").slice(0, 12) + "… on Sui " + (record.runLogNetwork || record.network) + ": path hash " + String(record.pathHash || "").slice(0, 16) + "…, seed " + String(record.seed || "").slice(0, 16) + "…");
if (!record.path) { console.log("this record has no path to replay"); process.exit(signed ? 0 : 1); }
const raw = zlib.gunzipSync(Buffer.from(record.path, "base64"));
const hashOk = crypto.createHash("sha256").update(raw).digest("hex") === record.pathHash;
const rp = Sim.replay(record.seed, record.bankLives || 0, new Uint8Array(raw), record.rules || 1,
  { perks: record.perks, xpMul: record.traitOfWeek ? 2 : 1 });   // with the Yeti's trait perks, if any   // under the rules it was flown by
const same = rp.ok && rp.meters === record.meters && rp.nearMisses === record.nearMisses;
console.log("path matches its hash:", hashOk ? "yes" : "NO");
console.log(`replay: ${rp.ok ? rp.meters + " m, " + rp.nearMisses + " near misses, " + (rp.durationMs / 1000).toFixed(1) + " s" : rp.reason}`);
console.log(`record: ${record.meters} m, ${record.nearMisses} near misses (${record.name}, ${record.ship || "Lofi"}${record.yeti && record.yeti.objectId ? " " + record.yeti.objectId.slice(0, 10) + "…" : ""}, ${record.mode === "prize" ? "Cup" : record.mode === "demo" ? "demo run" : "Cruise"}, rules v${record.rules || 1}${record.boosts && record.boosts.length ? ", boosts: " + record.boosts.join(", ") : ""}${record.perks && record.perks.length ? ", perks: " + record.perks.join(", ") : ""}${record.traitOfWeek ? ", trait of the week (2x XP)" : ""})`);
// The Cup's bot check (server/botcheck.mjs): how the rocket moved, step to step
const bc = botCheck(record.seed, record.bankLives || 0, new Uint8Array(raw), record.rules || 1, { perks: record.perks, xpMul: record.traitOfWeek ? 2 : 1 });
console.log(`bot check: ${Math.round(bc.stats.fullShare * 100)}% of moves at top speed, ${bc.stats.deadStops} dead stops (${bc.stats.deadPerMin}/min): ${bc.flags.length ? "FLAGGED (" + bc.flags.map((f) => f.code).join(", ") + ")" : "moves like the game's controls"}`);
console.log(signed && hashOk && same ? "VERIFIED: the replay gives exactly the recorded run" : "DOES NOT MATCH");
process.exit(signed && hashOk && same ? 0 : 1);
