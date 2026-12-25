// Boost cards and short zones (rules version 2 of public/js/sim.js), and older runs still replaying under rules 1
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fly } from "./fly.mjs";
const require = createRequire(import.meta.url);
const Sim = require("../public/js/sim.js");
const SEED = "0123456789abcdef0123456789abcdef";
const marks = (bytes) => { const out = []; for (let i = 0; i < bytes.length; i += 2) if (((bytes[i] << 24) >> 24) === -128) out.push(bytes[i + 1]); return out; };
const without = (bytes, keep) => { const out = []; let k = 0; for (let i = 0; i < bytes.length; i += 2) { if (((bytes[i] << 24) >> 24) === -128 && !keep(k++)) continue; out.push(bytes[i], bytes[i + 1]); } return new Uint8Array(out); };

test("short zones: a new zone at 1:00, 2:15, 4:00, 6:30; runs under rules 1 keep the old 2, 4, 8 ... minute zones", () => {
  const v2 = Sim.create({ seed: SEED }), v1 = Sim.create({ seed: SEED, rules: 1 });
  assert.equal(v2.zoneAt(1600).zone.id, "belt");
  assert.equal(v1.zoneAt(1600).zone.id, "outer");
  assert.equal(v2.zoneAt(5000).zone.id, "drift");
  assert.equal(v1.zoneAt(5000).zone.id, "belt");
});

test("boost cards: XP earns a pick of 3; the free reroll, the pick and the world all replay exactly", () => {
  const run = fly(SEED, { meters: 2500, bankLives: 1, maxSeconds: 400 });
  assert.ok(run.result.boosts.length >= 1);
  assert.equal(marks(run.bytes)[0], 4, "the first pick was rerolled");
  const rp = Sim.replay(SEED, 1, run.bytes, 2);
  assert.ok(rp.ok, rp.reason);
  for (const k of ["meters", "nearMisses", "stardust", "steps", "livesUsed"]) assert.equal(rp[k], run.result[k], k);
  assert.deepEqual(rp.boosts, run.result.boosts);
  assert.equal(rp.rules, 2);
});

test("boost cards: a run can't skip its pick, reroll twice, or take a card that wasn't dealt", () => {
  const run = fly(SEED, { meters: 900 });
  assert.ok(marks(run.bytes).length >= 2);
  // no card actions at all: the run went on while a pick was open
  assert.match(Sim.replay(SEED, 0, without(run.bytes, () => false), 2).reason, /without picking/);
  // a second reroll of the same hand
  const twice = []; for (let i = 0; i < run.bytes.length; i += 2) { twice.push(run.bytes[i], run.bytes[i + 1]); if (((run.bytes[i] << 24) >> 24) === -128 && run.bytes[i + 1] === 4) twice.push(128, 4); }
  assert.match(Sim.replay(SEED, 0, new Uint8Array(twice), 2).reason, /wasn't on offer/);
  // an unknown action
  const odd = Uint8Array.from(run.bytes); const at = Array.from(odd).findIndex((b, i) => i % 2 === 0 && b === 128); odd[at + 1] = 9;
  assert.match(Sim.replay(SEED, 0, odd, 2).reason, /wasn't on offer/);
  // and the cards are the seed's: the same path from another seed doesn't fit
  assert.ok(!Sim.replay("f".repeat(32), 0, run.bytes, 2).ok || Sim.replay("f".repeat(32), 0, run.bytes, 2).extraSteps > 1);
});

test("rules 1: a run flown before boost cards still replays the same, with no picks", () => {
  const old = fly(SEED, { meters: 1500, rules: 1 });
  assert.equal(marks(old.bytes).length, 0);
  const rp = Sim.replay(SEED, 0, old.bytes);   // no rules given: 1
  assert.ok(rp.ok); assert.equal(rp.meters, old.result.meters); assert.equal(rp.steps, old.result.steps);
  assert.deepEqual(rp.boosts, []);
});

test("cards do what they say", () => {
  const take = (card, setup) => {
    const sim = Sim.create({ seed: SEED });
    sim.start();
    if (setup) setup(sim);
    sim.state.pick = { hand: [card, "ace", "steady"], rerolls: 0, number: 1 };
    const ev = sim.act(0);
    assert.ok(ev && ev.some((e) => e.e === "picked" && e.card === card));
    return sim;
  };
  assert.equal(take("shield").state.shields, 1);
  const g = take("guardian"); assert.equal(g.state.shields, 2); assert.equal(g.state.lives, 1);
  assert.equal(take("life").state.lives, 1);
  assert.equal(take("steady").moveCap().x > Sim.create({ seed: SEED }).moveCap().x, true);
  assert.ok(take("rush").state.rush > 0);
  assert.ok(take("freeze").state.active.slow > 0);
  // an Energy Shield takes a hit: the rocket flies on, the shield is gone
  const sh = take("shield");
  sh.state.obstacles.push({ id: 999, x: sh.state.x, y: sh.state.y + Sim.HIT_OFFSET_Y, z: -0.5, vx: 0, vy: 0, hitR: 1, size: 1, huge: false });
  let hit = false;
  for (let i = 0; i < 5 && !hit; i++) hit = (sh.step(Math.round(sh.state.x * Sim.Q), Math.round(sh.state.y * Sim.Q)) || []).some((e) => e.e === "shieldHit");
  assert.ok(hit); assert.equal(sh.state.shields, 0); assert.equal(sh.state.dead, false); assert.equal(sh.state.livesUsed, 0);
});
