// Bot check for Cup runs: does the rocket move the way the game's own controls can move it?
//
// The referee already proves a run is legal (it replays the path through the game's rules). This asks a different
// question: was the path made by a person on the game's controls, or written by a program? It looks at how the
// rocket moves from one step (1/60 s) to the next:
//
//   - Keyboard and mouse change the rocket's speed gradually, and never reach its top speed (their limits in game.js
//     are 56% and 80% of it). Touch eases toward the finger, so it reaches top speed only on long drags, and slows
//     down with a long fading tail.
//   - A program that writes the path itself usually moves at the rocket's top speed (sim.legal() clamps any farther
//     goal to it) or not at all, and stops dead from full speed.
//
// Measured on every run in the testnet run log, and on hundreds of runs flown through copies of the game's keyboard,
// mouse and touch code at 12 to 120 frames a second, with slow frames and fast fingers (test/hands.mjs): keyboard and
// mouse 0% of moves at full speed, touch at most 79%, and never 4 dead stops in a run. The test autopilot
// (test/fly.mjs), which writes paths directly: 95% or more at full speed, and 6 or more dead stops a minute.
//
// A flag doesn't refuse the run. It holds the run's Cup prize until the Cup admin reviews it (prize.html). A program
// that copies the game's own steering code would not be flagged: this is a tripwire for the simple case, not proof.
import { createRequire } from "node:module";
const Sim = createRequire(import.meta.url)("../public/js/sim.js");

const MARK = -128;   // a boost card action in the path (sim.js)
export const LIMITS = {
  fullShare: 0.9,    // flag when this share (or more) of the rocket's moves are at its top speed...
  minMoves: 120,     // ...over at least this many moves (in either direction), so a short run isn't judged on a few
  deadPerMin: 4,     // flag when it stops dead from full speed this often a minute...
  minDead: 4,        // ...and at least this many times
};

// seed, bankLives, path bytes (Uint8Array), rules version, { perks, xpMul } as the referee replays them.
// Returns { flags: [{ code, text }], stats }.
export function botCheck(seed, bankLives, bytes, rules, extra = {}) {
  const sim = Sim.create({ seed, bankLives, rules: rules || 1, perks: extra.perks, xpMul: extra.xpMul });
  sim.start();
  const d = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const bound = [Sim.BOUND_X * Sim.Q, Math.round(Sim.BOUND_Y * Sim.Q)];
  const steps = [];   // per step: the move, the most it could move, where it was
  let q = [0, 0];
  for (let i = 0; i + 1 < d.length && !sim.state.dead; i += 2) {
    if (d[i] === MARK) { if (sim.act(d[i + 1]) === null) break; continue; }
    const c = sim.moveCap(), m = [d[i], d[i + 1]];
    steps.push({ m, c: [c.x, c.y], at: q });
    q = [q[0] + m[0], q[1] + m[1]];
    if (sim.step(q[0], q[1]) === null) break;
  }
  // Near the edge of the play area every control stops short (the edge stops it), so those steps aren't counted
  const nearEdge = (s, k) => Math.abs(s.at[k]) >= bound[k] - 2 * s.c[k] || Math.abs(s.at[k] + s.m[k]) >= bound[k] - 2 * s.c[k];
  let moves = 0, full = 0, dead = 0;
  for (let t = 0; t < steps.length; t++) {
    let stop = false;
    for (let k = 0; k < 2; k++) {
      const s = steps[t];
      if (nearEdge(s, k)) continue;
      if (s.m[k]) { moves++; if (Math.abs(s.m[k]) >= s.c[k] - 1) full++; }
      // a dead stop: from 60%+ of top speed to 20% or less in one step, then perfectly still for two steps
      if (t > 0 && t + 2 < steps.length && !nearEdge(steps[t + 2], k) && Math.abs(steps[t - 1].m[k]) >= 0.6 * s.c[k] &&
        Math.abs(s.m[k]) <= 0.2 * s.c[k] && steps[t + 1].m[k] === 0 && steps[t + 2].m[k] === 0) stop = true;
    }
    if (stop) dead++;
  }
  const minutes = steps.length / 3600;
  const stats = { steps: steps.length, moves, fullShare: moves ? Math.round((full / moves) * 100) / 100 : 0, deadStops: dead,
    deadPerMin: minutes ? Math.round((dead / minutes) * 10) / 10 : 0 };
  const flags = [];
  if (moves >= LIMITS.minMoves && stats.fullShare >= LIMITS.fullShare) {
    flags.push({ code: "full-speed", text: Math.round(stats.fullShare * 100) + "% of its moves are at the rocket's top speed (people: under 80%; keyboard and mouse never reach it)" });
  }
  if (dead >= LIMITS.minDead && stats.deadPerMin >= LIMITS.deadPerMin) {
    flags.push({ code: "dead-stops", text: "Stops dead from full speed " + stats.deadPerMin + " times a minute (the game's controls slow down gradually: people stay under 4 in a whole run)" });
  }
  return { flags, stats };
}

// The rocket's position over the run, every `every` steps, in world units: for the reviewer's chart
export function trace(bytes, every = 4) {
  const d = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const xs = [], ys = [];
  let x = 0, y = 0, n = 0;
  for (let i = 0; i + 1 < d.length; i += 2) {
    if (d[i] === MARK) continue;
    x += d[i]; y += d[i + 1];
    if (n++ % every === 0) { xs.push(x / Sim.Q); ys.push(y / Sim.Q); }
  }
  return { every, dt: Sim.DT, boundX: Sim.BOUND_X, boundY: Sim.BOUND_Y, x: xs, y: ys };
}
