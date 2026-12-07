// Signs Space Surf run tickets for the arcade contract on Sui (<package>::arcade::submit_run).
// The server calls signTicket() after it has checked a run and stored its record on Walrus; the player submits
// the ticket and signature from their own Sui wallet. The contract verifies the signature with the referee key.
import crypto from "node:crypto";
import { bcs } from "@mysten/sui/bcs";
import { isValidSuiAddress, normalizeSuiAddress } from "@mysten/sui/utils";

// REFEREE_SEED: 32 random bytes as 64 hex characters. Keep it secret (a Vercel environment variable).
export function refereeFromSeed(seedHex) {
  const seed = Buffer.from(seedHex || "", "hex");
  if (seed.length !== 32) throw new Error("REFEREE_SEED must be 64 hex characters");
  // PKCS#8 wrapper for a raw ed25519 seed
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]);
  const privateKey = crypto.createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  const publicHex = crypto.createPublicKey(privateKey).export({ format: "der", type: "spki" }).subarray(-32).toString("hex");
  return { privateKey, publicHex };
}

export const TICKET_PREFIX = "spacesurf:v1";

// Must match `Ticket` in move/sources/arcade.move, field for field (the prefix comes first).
export const TicketBcs = bcs.struct("Ticket", {
  prefix: bcs.vector(bcs.u8()),
  arcade: bcs.Address,
  player: bcs.Address,
  run_id: bcs.vector(bcs.u8()),
  meters: bcs.u64(),
  near_misses: bcs.u64(),
  ship: bcs.string(),
  lives_used: bcs.u64(),
  zone: bcs.u64(),
  day: bcs.u64(),
  quest_streak: bcs.u64(),
  days: bcs.vector(bcs.u64()),
  quests: bcs.vector(bcs.struct("QuestDone", { id: bcs.string(), family: bcs.string() })),
  blob_id: bcs.string(),
});

const WORD = /^[A-Za-z0-9_-]+$/;
const int = (v, what, max = 1e9) => {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 0 || n > max) throw new Error("bad " + what);
  return n;
};
const address = (a, what) => {
  if (typeof a !== "string" || !isValidSuiAddress(normalizeSuiAddress(a)) || !/^0x[0-9a-fA-F]{1,64}$/.test(a)) throw new Error("bad " + what);
  return normalizeSuiAddress(a);
};

/**
 * The fields the referee signs. runId is hex (the server's run hash); blobId is the Walrus blob id ("" if none).
 * days: UTC day numbers flown in the last 7 days. quests: [{id, family}] completed in the last 7 days.
 * The contract ignores days and quests it has already recorded, so sending the last week again is safe.
 */
export function ticketFields({ arcade, player, runId, meters, nearMisses, pilot, livesUsed = 0, zone = 1, day = 0, questStreak = 0, days = [], quests = [], blobId = "" }) {
  if (typeof runId !== "string" || !/^[0-9a-f]{16,128}$/.test(runId) || runId.length % 2) throw new Error("bad run id");
  if (typeof pilot !== "string" || !WORD.test(pilot) || pilot.length > 16) throw new Error("bad pilot");
  if (typeof blobId !== "string" || blobId.length > 64 || (blobId && !/^[A-Za-z0-9_-]+$/.test(blobId))) throw new Error("bad blob id");
  const d = int(day, "day", 1e6);
  const dayList = [...new Set(days.map((x) => int(x, "day", 1e6)))].filter((x) => x <= d && x + 7 > d).slice(-7);
  const seen = new Set();
  const questList = [];
  for (const q of quests) {
    if (!/^[a-z0-9-]{3,40}$/.test(q.id) || !/^[a-z0-9]{2,16}$/.test(q.family)) throw new Error("bad quest");
    if (!seen.has(q.id)) { seen.add(q.id); questList.push({ id: q.id, family: q.family }); }
  }
  return {
    prefix: [...Buffer.from(TICKET_PREFIX)],
    arcade: address(arcade, "arcade id"),
    player: address(player, "player address"),
    run_id: [...Buffer.from(runId, "hex")],
    meters: int(meters, "meters", 10_000_000),
    near_misses: int(nearMisses, "near misses"),
    ship: pilot,
    lives_used: int(livesUsed, "lives", 99),
    zone: Math.max(1, int(zone, "zone", 1000)),
    day: d,
    quest_streak: int(questStreak, "streak", 1e5),
    days: dayList,
    quests: questList.slice(-40),
    blob_id: blobId,
  };
}

export const makeTicket = (fields) => Buffer.from(TicketBcs.serialize(ticketFields(fields)).toBytes());

// Returns { ticket, sig } as hex: the wallet passes both as vector<u8> to submit_run.
export function signTicket(referee, fields) {
  const ticket = makeTicket(fields);
  const sig = crypto.sign(null, ticket, referee.privateKey);
  return { ticket: ticket.toString("hex"), sig: sig.toString("hex") };
}

// Fixture generator: node server/ticket.mjs <seedHex> '<fields as JSON>'
if (import.meta.url === `file://${process.argv[1]}`) {
  const [seed, fields] = process.argv.slice(2);
  const ref = refereeFromSeed(seed);
  console.log(JSON.stringify({ referee: ref.publicHex, ...signTicket(ref, JSON.parse(fields)) }));
}
