import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { refereeFromSeed, signTicket, makeTicket, TicketBcs } from "../server/ticket.mjs";
import { generate, FIXTURES, SEED } from "../scripts/gen-fixtures.mjs";

const alice = "0x" + "b0".repeat(32);
const base = { arcade: "0xa11ce", player: alice, runId: "0102030405060708", meters: 1, nearMisses: 0, pilot: "ace" };

test("the Move tests use exactly the tickets this server signs (run node scripts/gen-fixtures.mjs if this fails)", () => {
  assert.equal(fs.readFileSync(new URL("../move/tests/fixtures.move", import.meta.url), "utf8"), generate());
});

test("a ticket is BCS in the contract's field order, signed with the referee's ed25519 key", () => {
  const ref = refereeFromSeed(SEED);
  assert.equal(ref.publicHex, "d04ab232742bb4ab3a1368bd4615e4e6d0224ab71a016baf8520a332c9778737");
  const { ticket, sig } = signTicket(ref, FIXTURES.first);
  const t = TicketBcs.parse(Buffer.from(ticket, "hex"));
  assert.equal(Buffer.from(t.prefix).toString(), "spacesurf:v1");
  assert.equal(t.arcade, "0x" + "0".repeat(59) + "a11ce");
  assert.equal(t.meters, "1200"); assert.equal(t.ship, "rookie"); assert.equal(t.blob_id, "AbC_d-123");
  assert.deepEqual(t.quests, [{ id: "e-fly-800", family: "flyer" }, { id: "e-near-2", family: "swoosh" }]);
  const pub = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(ref.publicHex, "hex")]), format: "der", type: "spki" });
  assert.ok(crypto.verify(null, Buffer.from(ticket, "hex"), pub, Buffer.from(sig, "hex")));
});

test("refuses fields that would break the ticket", () => {
  assert.throws(() => makeTicket({ ...base, player: "g1notsui" }));
  assert.throws(() => makeTicket({ ...base, arcade: "nope" }));
  assert.throws(() => makeTicket({ ...base, runId: "zz" }));
  assert.throws(() => makeTicket({ ...base, runId: "abc" }));
  assert.throws(() => makeTicket({ ...base, pilot: "two words" }));
  assert.throws(() => makeTicket({ ...base, quests: [{ id: "a:b", family: "flyer" }] }));
  assert.throws(() => makeTicket({ ...base, blobId: "x".repeat(65) }));
  assert.throws(() => makeTicket({ ...base, blobId: "has space" }));
  assert.throws(() => makeTicket({ ...base, meters: -1 }));
  assert.throws(() => refereeFromSeed("abcd"));
  assert.equal(TicketBcs.parse(makeTicket({ ...base, meters: 12.9 })).meters, "12");
  // repeated days and quests are sent once, and only days from the last week
  const t = TicketBcs.parse(makeTicket({ ...base, day: 10, days: [1, 4, 9, 10, 10], quests: [{ id: "e-a-1", family: "flyer" }, { id: "e-a-1", family: "flyer" }] }));
  assert.deepEqual(t.days, ["4", "9", "10"]);
  assert.equal(t.quests.length, 1);
});
