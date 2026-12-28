// A person on the game's controls, for tests: flies a run through copies of the game's own keyboard, mouse and touch
// steering (game.js steer() and flySteps()), with the game's own constants read from game.js. The player aims where
// the test autopilot would (fly.mjs pickGoal), sees it after a reaction time, and moves a physical hand: keys held, a
// mouse that has to travel, or a finger dragging on a phone (with the thumb lifted and put down again now and then).
// Frames come at `fps` with jitter, and `stalls` adds slow frames, as on a busy phone.
import fs from "node:fs";
import { createRequire } from "node:module";
import { pickGoal } from "./fly.mjs";
const Sim = createRequire(import.meta.url)("../public/js/sim.js");

const src = fs.readFileSync(new URL("../public/js/game.js", import.meta.url), "utf8");
const num = (name) => { const m = new RegExp("\\b" + name + "\\s*=\\s*([0-9.]+)").exec(src); if (!m) throw new Error("game.js has no " + name); return Number(m[1]); };
const G = Object.fromEntries(["STEER_SPEED", "STEER_ACCEL", "MAX_UP", "POINTER_SPEED_X", "POINTER_SPEED_Y", "POINTER_ACCEL", "POINTER_GAIN",
  "TOUCH_SMOOTH", "TOUCH_MAX"].map((n) => [n, num(n)]));
const DT = Sim.DT, BX = Sim.BOUND_X, BY = Sim.BOUND_Y, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rngOf = (s) => { let x = (s >>> 0) || 1; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); };

// mode: "keys" | "mouse" | "touch". u: world units per screen pixel of finger travel (a phone in portrait is about 0.03).
// fingerMax / fingerAcc: the finger's top speed (px/s) and acceleration (px/s²). retouch: thumb lifts a second.
export function flyByHand(seed, { mode = "keys", fps = 60, stalls = 0, meters = 500, maxSeconds = 400, react = 0.18, u = 0.03,
  fingerMax = 4000, fingerAcc = 80000, retouch = 0.8, handSeed = 1, bankLives = 0, rules = Sim.RULES_NOW } = {}) {
  const sim = Sim.create({ seed, bankLives, rules }), rec = Sim.recorder(), R = rngOf(handSeed);
  sim.start();
  const vel = { x: 0, y: 0 }, hand = { x: 0, y: 0, vx: 0, vy: 0 }, keys = { x: 0, y: 0 }, seen = [];
  let T = { x: 0, y: 0 }, goal = { x: 0, y: 0 }, aim = goal, acc = 0, t = 0, drawn = { x: 0, y: 0 }, replan = 0;
  while (!sim.state.dead && sim.meters() < meters && sim.state.steps < maxSeconds * 60) {
    let frame = (1 / fps) * (0.8 + 0.4 * R());
    if (stalls && R() < stalls) frame += 0.08 + 0.17 * R();
    t += frame;
    if (--replan <= 0) { aim = pickGoal(sim, aim); seen.push({ at: t + react, g: aim }); replan = 2; }
    while (seen.length && seen[0].at <= t) goal = seen.shift().g;
    const S = sim.state;
    if (mode === "touch") {
      if (R() < retouch * frame) { T = { ...drawn }; hand.vx = hand.vy = 0; }   // a new touch starts from the rocket (game.js)
      for (const k of ["x", "y"]) {
        const want = clamp(((goal[k] - T[k]) / u) * 12, -fingerMax, fingerMax), v = "v" + k;
        hand[v] += clamp(want - hand[v], -fingerAcc * frame, fingerAcc * frame);
      }
      T = { x: clamp(T.x + hand.vx * frame * u, -BX, BX), y: clamp(T.y + hand.vy * frame * u, -BY, BY) };
    } else if (mode === "mouse") {
      for (const k of ["x", "y"]) { const v = "v" + k; hand[v] += clamp(clamp((goal[k] - hand[k]) * 14, -60, 60) - hand[v], -900 * frame, 900 * frame); hand[k] += hand[v] * frame; }
      T = { x: clamp(hand.x, -BX, BX), y: clamp(hand.y, -BY, BY) };
    } else {
      keys.x = Math.abs(goal.x - S.x) > 0.3 ? Math.sign(goal.x - S.x) : 0;
      keys.y = Math.abs(goal.y - S.y) > 0.3 ? Math.sign(goal.y - S.y) : 0;
    }
    // game.js flySteps(): fixed 1/60 s steps, as many as the frame took (at most 0.25 s worth)
    acc += Math.min(frame, 0.25);
    while (acc >= DT && !sim.state.dead) {
      if (sim.picking()) { sim.act(0); rec.mark(0); acc = 0; break; }
      acc -= DT;
      const st = sim.state, ss = sim.steerScale();
      let x = st.x, y = st.y;
      if (mode === "keys") {
        const step = G.STEER_ACCEL * ss * DT;
        vel.x += clamp(keys.x * G.STEER_SPEED * ss - vel.x, -step, step); vel.y += clamp(keys.y * G.MAX_UP * ss - vel.y, -step, step);
        x += vel.x * DT; y += vel.y * DT;
      } else if (mode === "touch") {
        const a = 1 - Math.exp(-G.TOUCH_SMOOTH * DT), cap = G.TOUCH_MAX * ss * DT;
        x += clamp((T.x - x) * a, -G.POINTER_SPEED_X * cap, G.POINTER_SPEED_X * cap);
        y += clamp((T.y - y) * a, -G.POINTER_SPEED_Y * cap, G.POINTER_SPEED_Y * cap);
      } else {
        const tx = clamp((T.x - x) * G.POINTER_GAIN, -G.POINTER_SPEED_X * ss, G.POINTER_SPEED_X * ss);
        const ty = clamp((T.y - y) * G.POINTER_GAIN, -G.POINTER_SPEED_Y * ss, G.POINTER_SPEED_Y * ss), ps = G.POINTER_ACCEL * ss * DT;
        vel.x += clamp(tx - vel.x, -ps, ps); vel.y += clamp(ty - vel.y, -ps, ps);
        x += vel.x * DT; y += vel.y * DT;
      }
      if (Math.abs(x) > BX) { x = Math.sign(x) * BX; vel.x = 0; }
      if (Math.abs(y) > BY) { y = Math.sign(y) * BY; vel.y = 0; }
      const q = sim.legal(x, y), px = st.x, py = st.y;
      rec.push(q.qx, q.qy);
      sim.step(q.qx, q.qy);
      drawn = { x: px + (sim.state.x - px) * (acc / DT), y: py + (sim.state.y - py) * (acc / DT) };   // what's on screen
    }
  }
  const bytes = rec.bytes();
  return { path: Buffer.from(bytes).toString("base64"), bytes, result: sim.result() };
}
