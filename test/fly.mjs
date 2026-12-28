// Test autopilot: flies a real run of the shared simulation (public/js/sim.js) from a seed, dodging what's ahead, until it
// reaches `meters` (then the run is ended, as with End run) or crashes. Gives the path the referee replays.
import { createRequire } from "node:module";
const Sim = createRequire(import.meta.url)("../public/js/sim.js");

// rules: the game rules version (sim.js). With boost cards (2), the autopilot uses its free reroll on its first pick, then
// always takes the first card on offer (cards: a function given the pick state can choose instead: 0-2, 3 skip, 4 reroll).
export function fly(seed, { meters = 300, bankLives = 0, maxSeconds = 600, rules = Sim.RULES_NOW, cards = null, perks = [], xpMul = 1 } = {}) {
  const sim = Sim.create({ seed, bankLives, rules, perks, xpMul }), rec = Sim.recorder();
  const choose = cards || ((pk) => (pk.number === 1 && !pk.rerolls ? 4 : 0));
  sim.start();
  let goal = { x: 0, y: 0 }, replan = 0;
  while (!sim.state.dead && sim.meters() < meters && sim.state.steps < maxSeconds * 60) {
    const S = sim.state;
    if (sim.picking()) {
      const code = choose(S.pick);
      if (sim.act(code) === null) throw new Error("autopilot made a card action that isn't allowed");
      rec.mark(code);
      continue;
    }
    if (--replan <= 0) { goal = pickGoal(sim, goal); replan = 3; }
    const q = sim.legal(goal.x, goal.y);
    rec.push(q.qx, q.qy);
    if (sim.step(q.qx, q.qy) === null) throw new Error("autopilot made an illegal move");
  }
  const bytes = rec.bytes();
  return { path: Buffer.from(bytes).toString("base64"), bytes, result: sim.result() };
}

// Where the autopilot wants the rocket: the spot with the most room from where everything ahead will be when it gets
// there (what a perfect player would aim for)
export function pickGoal(sim, goal = { x: 0, y: 0 }) {
  const S = sim.state, speed = sim.speed();
  const BX = Sim.BOUND_X - 0.4, BY = Sim.BOUND_Y - 0.4, OFF = Sim.HIT_OFFSET_Y;
  const ahead = S.obstacles.filter((o) => o.z < 1 && o.z > -speed * 1.3).map((o) => {
    const t = Math.max(0, -o.z / speed);
    return { x: o.x + o.vx * t, y: o.y + o.vy * t - OFF, r: o.hitR + Sim.HIT_R + 0.35, t };
  });
  let best = -Infinity;
  for (let gx = -BX; gx <= BX + 1e-9; gx += BX / 7) for (let gy = -BY; gy <= BY + 1e-9; gy += BY / 4) {
    let room = Infinity;
    for (const a of ahead) {
      // closer in time counts more; how far the rocket must travel to get there counts against a spot
      const d = Math.sqrt((gx - a.x) ** 2 + (gy - a.y) ** 2) - a.r;
      room = Math.min(room, d * (1 + a.t));
    }
    const travel = Math.sqrt((gx - S.x) ** 2 + (gy - S.y) ** 2);
    const score = Math.min(room, 50) - travel * 0.15;
    if (score > best) { best = score; goal = { x: gx, y: gy }; }
  }
  return goal;
}

// For tests: a /api/run/finish body with no path gets a real one, flown by the autopilot from the run's own seed (read from
// the run id, a signed token whose payload is plain JSON) to the `meters` the test asks for. Other fields are kept as sent.
export function finishBody(body) {
  if (!body || body.path !== undefined || typeof body.runId !== "string" || !Number.isInteger(body.meters)) return body;
  let t;
  try { t = JSON.parse(Buffer.from(body.runId.split(".")[0], "base64url").toString()); } catch { return body; }
  if (!t || !t.sd) return body;
  return { ...body, path: fly(t.sd, { meters: body.meters, bankLives: t.bk || 0, rules: t.rv || 1, perks: t.pk || [], xpMul: t.xm || 1 }).path };
}
