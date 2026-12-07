// Reads the Ranks straight from the shared Arcade object on Sui. Must match `Arcade` and `Entry` in
// move/sources/arcade.move, field for field.
import { bcs } from "@mysten/sui/bcs";

const Table = bcs.struct("Table", { id: bcs.Address, size: bcs.u64() });
export const EntryBcs = bcs.struct("Entry", { pilot: bcs.Address, name: bcs.string(), ship: bcs.string(), points: bcs.u64(), meters: bcs.u64(), blob_id: bcs.string() });
export const ArcadeBcs = bcs.struct("Arcade", {
  id: bcs.Address, referee: bcs.vector(bcs.u8()), paused: bcs.bool(), pilots: Table, names: Table, used: Table,
  board: bcs.vector(EntryBcs), pilot_count: bcs.u64(), total_runs: bcs.u64(), total_meters: bcs.u64(), total_quests: bcs.u64(),
});

// [{ rank, address, name, pilot, points, meters, blobId }] plus the Arcade's totals
export async function readChainBoard(client, arcadeId) {
  const { object } = await client.getObject({ objectId: arcadeId, include: { content: true } });
  const a = ArcadeBcs.parse(object.content);
  return {
    entries: a.board.map((e, i) => ({ rank: i + 1, address: e.pilot, name: e.name, pilot: e.ship, points: +e.points, meters: +e.meters, blobId: e.blob_id })),
    pilots: +a.pilot_count, runs: +a.total_runs, meters: +a.total_meters,
  };
}
