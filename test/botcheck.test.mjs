import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { botCheck, trace, LIMITS } from "../server/botcheck.mjs";
import { fly } from "./fly.mjs";
import { flyByHand } from "./hands.mjs";
const Sim = createRequire(import.meta.url)("../public/js/sim.js");

const seeds = ["a1b2c3d4e5f60718293a4b5c6d7e8f90", "0f1e2d3c4b5a69788796a5b4c3d2e1f0", "1234567890abcdef1234567890abcdef", "fedcba0987654321fedcba0987654321"];

test("bot check: paths written by a program (the test autopilot) are flagged", () => {
  for (const seed of seeds) {
    const f = fly(seed, { meters: 700 });
    const b = botCheck(seed, 0, f.bytes, Sim.RULES_NOW);
    assert.ok(b.flags.some((x) => x.code === "full-speed"), JSON.stringify(b.stats));
    assert.ok(b.stats.fullShare >= 0.95);
  }
});

test("bot check: runs flown on the game's own keyboard, mouse and touch controls aren't flagged, even on slow phones", () => {
  const hands = [{ mode: "keys" }, { mode: "mouse" }, { mode: "keys", fps: 15, stalls: 0.08 }, { mode: "mouse", fps: 15, stalls: 0.08 },
    { mode: "touch" }, { mode: "touch", fps: 30 }, { mode: "touch", fps: 20, stalls: 0.08 }, { mode: "touch", fps: 12, stalls: 0.08, fingerMax: 7000, fingerAcc: 200000, retouch: 3 },
    { mode: "touch", fps: 120, u: 0.05, retouch: 0.2 }, { mode: "touch", fps: 45, u: 0.015 }];
  for (const h of hands) for (const [i, seed] of seeds.entries()) {
    const r = flyByHand(seed, { ...h, meters: 1500, handSeed: i + 3 });
    const b = botCheck(seed, 0, r.bytes, Sim.RULES_NOW);
    assert.deepEqual(b.flags, [], JSON.stringify({ h, m: r.result.meters, ...b.stats }));
    if (h.mode !== "touch") assert.equal(b.stats.fullShare, 0, "keyboard and mouse never reach the rocket's top speed");
    else assert.ok(b.stats.fullShare < LIMITS.fullShare - 0.1, "touch stays well under the line: " + b.stats.fullShare);
  }
});

test("bot check: a short run isn't judged on a handful of moves, and the trace follows the path", () => {
  const f = fly(seeds[0], { meters: 30 });
  const b = botCheck(seeds[0], 0, f.bytes, Sim.RULES_NOW);
  assert.ok(b.stats.moves < LIMITS.minMoves); assert.deepEqual(b.flags.filter((x) => x.code === "full-speed"), []);
  const long = fly(seeds[1], { meters: 400 }), t = trace(long.bytes, 4);
  assert.equal(t.x.length, Math.ceil(long.result.durationMs / 1000 * 60 / 4));
  assert.ok(t.x.every((x) => Math.abs(x) <= t.boundX + 1e-9) && t.y.every((y) => Math.abs(y) <= t.boundY + 1e-9));
});
