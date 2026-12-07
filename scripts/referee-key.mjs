// Prints the referee's public key for the arcade contract's set_referee call.
// Run: REFEREE_SEED=<64 hex> node scripts/referee-key.mjs
import { refereeFromSeed } from "../server/ticket.mjs";
const seed = process.env.REFEREE_SEED || process.argv[2];
if (!seed) { console.error("Set REFEREE_SEED (64 hex characters) first"); process.exit(1); }
console.log("0x" + refereeFromSeed(seed).publicHex);
