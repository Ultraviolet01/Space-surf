/*
 * Space Surf's gameplay rules as a deterministic simulation, shared by the browser and the server (the replay referee).
 *
 * A run is a seed plus the rocket's path. The world (obstacles, pickups, every random choice) comes from a seeded
 * generator, and the game advances in fixed steps of 1/60 s. The browser records where the rocket is after each step
 * (in hundredths of a world unit); the server replays the same seed and path through this same code and takes the
 * distance, near misses, pickups and lives from its own replay, never from what the game reports.
 *
 * Only + - * / and Math.sqrt / floor / abs / min / max are used here (no sin, exp, pow or hypot), because those are
 * exactly the same in every browser and in Node, so a replay always lands on the same result as the run.
 * Nothing here draws or plays sound: js/game.js and js/pickups.js show this state and react to its events.
 *
 * Rules versions: a run is replayed under the rules it was flown with.
 *   1  runs flown before Dec 2026: 2, 4, 8, 14 ... minute zones, no boost cards
 *   2  short zones (1, 1.25, 1.75, 2.5 ... minutes, from config.js) and boost cards: XP from metres, near misses and
 *      Stardust earns a pick of 1 of 3 cards, with one free reroll per pick. The world stands still while you pick;
 *      the cards on offer come from the run's seed, and each pick, reroll or skip is written into the path, so the
 *      referee replays them exactly.
 *   3  the same world as 2, plus Mystic Yeti trait perks and the trait of the week's double XP (Cruise only; see
 *      js/perks.js). The server decides a run's perks from the Yeti's on-chain traits and seals them in the run id.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./config.js"), require("./traits.js"));
  else root.SkimSim = factory(root.SkimConfig, root.SkimTraits);
})(typeof self !== "undefined" ? self : this, function (config, Traits) {
  const G = config.game, P = G.pickups;

  const DT = 1 / 60;                    // one step of the simulation
  const Q = 100;                        // the path is recorded in hundredths of a world unit
  const BOUND_X = 7, BOUND_Y = 4.2;     // play area half-width and half-height
  const HIT_R = 0.6;                    // player hitbox radius (smaller than the visible rocket + rider)
  const HIT_OFFSET_Y = 0.35;            // hitbox centre, above the rocket's middle
  const STEER_SPEED = 14, MAX_UP = 10;  // keyboard steering speeds (for the safe path)
  // Fastest the rocket can move sideways / up and down (touch steering's top speed), per second, before speed-ups
  const MOVE_X = 25, MOVE_Y = 20;
  const NEAR_MISS_MARGIN = 1.3;         // extra distance that still counts as a near miss
  const SPAWN_Z = -260, DESPAWN_Z = 12;
  const START_SPACING = 30, MIN_SPACING = 11, SPACING_SHRINK = 0.003;   // obstacles close up gradually
  const CLUSTER_START = 120, TRIPLE_START = 400;
  const SAFE_MARGIN = 1.2;
  const BREATHER_M = 45;                // no obstacles this close to a zone boundary, either side
  const MAX_STEPS = 60 * 60 * 120;      // two hours

  // Obstacle mix per zone. Every zone keeps the safe path.
  const ZONE_RULES = {
    outer: { rock: 0.55, huge: 0.15, drift: 1.5, rockDrift: 0 },
    belt: { rock: 0.92, huge: 0.24, drift: 1.0, rockDrift: 0.3 },
    drift: { rock: 0.3, huge: 0.08, drift: 4.5, rockDrift: 1.5 },
    deep: { rock: 0.6, huge: 0.2, drift: 2.0, rockDrift: 0.5 },
    milky: { rock: 0.5, huge: 0.22, drift: 2.5, rockDrift: 0.8 },
  };
  const ZONE_RAMP_M = 800;   // a new zone's mix fades in over this distance
  function zoneRulesAt(z) {
    const zones = G.zones, cur = ZONE_RULES[z.zone.id] || ZONE_RULES.outer;
    if (z.number <= 1) return cur;
    const prev = ZONE_RULES[zones[(z.index - 1 + zones.length) % zones.length].id] || ZONE_RULES.outer;
    const t = Math.min(1, Math.max(0, z.intoZone / ZONE_RAMP_M));
    if (t >= 1) return cur;
    const out = {};
    for (const k in cur) out[k] = prev[k] + (cur[k] - prev[k]) * t;
    return out;
  }
  const DEBRIS = { plate: 0.9, tube: 1.0, shard: 0.7 };   // hit radius at scale 1
  const DEBRIS_KINDS = ["plate", "tube", "shard"];

  // Pickups
  const POWER = {
    dash: { seconds: P.dashSeconds }, magnet: { seconds: P.magnetSeconds }, slow: { seconds: P.slowSeconds },
    nova: { seconds: 0 }, radar: { seconds: P.radarSeconds, zones: ["deep"] }, mystery: { seconds: 0 },
  };
  const WEIGHTS = { dash: 1, magnet: 1, slow: 1, nova: 0.6, radar: 1.2, mystery: 0.8 };
  // The rocket and rider's shape (relative to the player), for collecting pickups
  const BODY = { front: -1.9, back: 1.4, hullR: 0.45, riderZ: 0.15, riderHalfW: 0.65, riderBottom: 0.3, riderTop: 1.95 };
  const WAVE = [0, 0.644217687237691, 0.9854497299884601, 0.8632093666488739, 0.3349881501559051, -0.35078322768961984,
    -0.8715757724135877, -0.9824526126243326, -0.6312666378723216, 0.016813900484349713, 0.6569865987187891];   // sin(i * 0.7)

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------- Rules versions ----------
  const RULES_NOW = 3;
  const RULES = {
    1: { cfg: { ...config, game: { ...G, zoneFirstMinutes: 2, zoneGrowthMinutes: 2 } }, cards: false },
    2: { cfg: config, cards: true },
    3: { cfg: config, cards: true },
  };

  // ---------- Boost cards ----------
  // Rarer cards are stronger and turn up less. A card's own w scales its rarity's weight. max: how often it can be
  // taken in a run; once: leaves the deck when taken. None makes the rocket faster, so distances stay comparable.
  // (Names, words and art are in js/cards.js; the rules are here.)
  const RARITY_W = { common: 60, rare: 30, epic: 10 };
  const CARDS = [
    { id: "shield", rarity: "rare", w: 0.7 },                  // absorbs the next hit; stacks
    { id: "life", rarity: "rare", w: 0.4, max: 1 },            // +1 extra life now
    { id: "overcharge", rarity: "common", max: 3 },            // power-ups last 30% longer
    { id: "magnet", rarity: "common", max: 3 },                // nearby Stardust flies in by itself
    { id: "rush", rarity: "common" },                          // Stardust counts double for 20 s
    { id: "ace", rarity: "rare", max: 2 },                     // near misses count from further away
    { id: "lucky", rarity: "common", max: 2 },                 // power-ups turn up 35% more often
    { id: "horn", rarity: "rare" },                            // a Golden Horn in a few seconds
    { id: "steady", rarity: "common", max: 2 },                // steer 15% faster
    { id: "freeze", rarity: "epic" },                          // Slow-Mo as the run goes on
    { id: "guardian", rarity: "epic", w: 0.35, once: true },   // 2 shields and 1 extra life
  ];
  // XP: 1 a metre, 10 a near miss, 2 a Stardust. Each pick needs 70% more XP than the last: 400, 680, 1156 ...
  // (by repeated multiplication, not Math.pow, so every engine gets the same numbers)
  const PICK_AT = [];
  (function () { let need = 400, total = 0; for (let i = 0; i < 40; i++) { total += Math.round(need); PICK_AT.push(total); need *= 1.7; } })();
  const pickAt = (n) => (n < PICK_AT.length ? PICK_AT[n] : Infinity);
  // Card actions, written into the path as the pair (-128, action): a step never moves 128 hundredths, so they can't mix up
  const MARK = -128, ACT = { choose0: 0, choose1: 1, choose2: 2, skip: 3, reroll: 4 };
  const RUSH_SECONDS = 20, SHIELD_GRACE = 0.6;
  const PERK_IDS = ["frost", "gold", "agile", "daring", "charged", "lucky", "stash", "hornet", "scholar"];

  // sfc32, seeded from 32 hex characters
  function rng(seedHex) {
    const s = String(seedHex || "").padEnd(32, "0");
    let a = parseInt(s.slice(0, 8), 16) >>> 0, b = parseInt(s.slice(8, 16), 16) >>> 0, c = parseInt(s.slice(16, 24), 16) >>> 0, d = parseInt(s.slice(24, 32), 16) >>> 0;
    const next = () => {
      a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
      const t = (a + b) | 0;
      a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); d = (d + 1) | 0;
      const r = (t + d) | 0; c = (c + r) | 0;
      return (r >>> 0) / 4294967296;
    };
    for (let i = 0; i < 16; i++) next();
    return next;
  }
  function newSeed() {
    let s = "";
    const c = typeof crypto !== "undefined" && crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(4)) : null;
    for (let i = 0; i < 4; i++) s += ((c ? c[i] : Math.random() * 4294967296) >>> 0).toString(16).padStart(8, "0");
    return s;
  }

  // opts: { seed, bankLives, rules, perks: [perk ids, rules 3+], xpMul: 1 or 2 (trait of the week, rules 3+) }
  function create(opts) {
    const o = opts || {};
    const RV = RULES[o.rules] ? Number(o.rules) : RULES_NOW, CFG = RULES[RV].cfg, CARDS_ON = RULES[RV].cards;
    const zoneAt = (m) => Traits.zoneAt(m, CFG);
    const r = rng(o.seed), rand = (a, b) => a + r() * (b - a);
    // The cards on offer come from their own stream, so the world doesn't depend on how many cards were drawn
    const seedStr = String(o.seed || "").padEnd(32, "0");
    const cr = rng(seedStr.slice(16) + seedStr.slice(0, 16));
    let nextId = 1;
    const S = {
      seed: o.seed, steps: 0, t: 0, distance: 0, sinceSpawn: 0, nextSpacing: START_SPACING, dead: false, started: false,
      qx: 0, qy: 0, x: 0, y: 0, safe: { x: 0, y: 0 }, nearMisses: 0,
      obstacles: [], items: [], active: {}, lives: 0, meter: 0, runDust: 0, revive: 0,
      runPowerups: 0, runHorns: 0, livesUsed: 0, bankLives: Math.max(0, Math.floor(o.bankLives || 0)), bankUsed: 0,
      nextDust: P.firstAt, nextPower: 0, nextHorn: 0, rules: RV,
      // boost cards
      cardsDone: 0, taken: {}, pick: null, shields: 0, guard: 0, rush: 0, boosts: [],
      mods: { powerTime: 0, pull: 0, near: 0, powerGap: 0, steer: 1 },
      perks: [], xpMul: 1,
    };
    S.nextPower = P.firstAt + rand(0, 3); S.nextHorn = P.firstAt + rand(30, 60);
    // Mystic Yeti trait perks (js/perks.js says which Yeti gets which): small sidegrades, never extra speed
    if (RV >= 3) {
      const ids = Array.isArray(o.perks) ? o.perks.filter((p) => PERK_IDS.includes(p)).slice(0, 2) : [];
      S.perks = ids;
      for (const id of ids) {
        if (id === "frost") S.shields += 1;
        else if (id === "gold") S.mods.pull += 1.5;
        else if (id === "agile") S.mods.steer *= 1.07;
        else if (id === "daring") S.mods.near += 0.15;
        else if (id === "charged") S.mods.powerTime += 0.15;
        else if (id === "lucky") S.mods.powerGap += 0.15;
        else if (id === "stash") S.meter += 20;
        else if (id === "hornet") S.nextHorn -= 15;
        else if (id === "scholar") S.xpMul *= 1.1;
      }
      if (Number(o.xpMul) === 2) S.xpMul *= 2;
    }
    let events = [];
    const emit = (e) => { events.push(e); };

    const meters = () => Math.floor(S.distance / G.unitsPerMeter);
    const baseSpeed = () => Traits.speedAt(meters());
    const speedScale = () => Math.max(1, baseSpeed() / G.rampSpeed);
    const steerScale = () => Math.min(1.8, Math.sqrt(speedScale()));
    const spawnZ = () => -Math.min(880, Math.max(260, baseSpeed() * 2.4));
    const currentSpacing = () => Math.max(START_SPACING - meters() * SPACING_SHRINK, MIN_SPACING * speedScale());
    const on = (k) => (S.active[k] || 0) > 0;
    const speedFactor = () => (on("dash") ? P.dashSpeedMult : 1) * (on("slow") ? P.slowSpeedMult : 1);

    // ---------- Obstacles ----------
    function makeObstacle(rules) {
      const ob = { id: nextId++, kind: "rock", geo: 0, scale: 1, hitR: 1, vx: 0, vy: 0, huge: false, x: 0, y: 0, z: 0, passed: false, gone: false };
      if (r() < rules.rock) {
        ob.huge = r() < rules.huge;
        ob.scale = ob.huge ? rand(2.2, 2.8) : rand(0.9, 1.7);
        ob.geo = Math.floor(r() * 4);
        ob.hitR = ob.scale * 0.9;
        if (rules.rockDrift && !ob.huge) { ob.vx = rand(-rules.rockDrift, rules.rockDrift); ob.vy = rand(-rules.rockDrift, rules.rockDrift); }
      } else {
        ob.kind = DEBRIS_KINDS[Math.floor(r() * DEBRIS_KINDS.length)];
        ob.scale = rand(0.9, 1.4);
        ob.hitR = DEBRIS[ob.kind] * ob.scale;
        ob.vx = rand(-rules.drift, rules.drift); ob.vy = rand(-rules.drift, rules.drift);
      }
      return ob;
    }
    function nearBoundary(arrivalM) {
      const z = zoneAt(arrivalM), b = BREATHER_M * speedScale();
      return (z.number > 1 && z.intoZone < b) || z.endMeters - arrivalM < b;
    }
    function spawnGroup(z) {
      const speed = baseSpeed(), spacing = S.nextSpacing;
      // The guaranteed-safe point moves no further than the rocket can travel before the group arrives
      const reach = (spacing / speed) * Math.min(STEER_SPEED, MAX_UP) * steerScale() * 0.7 + 1;
      S.safe.x = clamp(S.safe.x + rand(-reach, reach), -BOUND_X + 0.8, BOUND_X - 0.8);
      S.safe.y = clamp(S.safe.y + rand(-reach, reach), -BOUND_Y + 0.8, BOUND_Y - 0.8);
      const m = meters();
      let count = 1;
      if (m > CLUSTER_START && r() < Math.min(0.6, (m - CLUSTER_START) / 500)) count = 2;
      if (m > TRIPLE_START && r() < Math.min(0.4, (m - TRIPLE_START) / 800)) count = 3;
      const arrive = -z / speed;
      const arrivalM = m + Math.floor(-z / G.unitsPerMeter);
      // Breather around zone boundaries: nothing to dodge while flying through a warp gate
      if (nearBoundary(arrivalM)) { S.nextSpacing = currentSpacing(); return; }
      const rules = zoneRulesAt(zoneAt(arrivalM));
      for (let n = 0; n < count; n++) {
        const ob = makeObstacle(rules);
        for (let t = 0; t < 8; t++) {
          let x, y;
          if (n === 0 && r() < 0.35) { x = S.x + rand(-1, 1); y = S.y + HIT_OFFSET_Y + rand(-1, 1); }
          else { x = rand(-BOUND_X - 1, BOUND_X + 1); y = rand(-BOUND_Y - 1, BOUND_Y + 1); }
          const dx = x - S.safe.x, dy = y - (S.safe.y + HIT_OFFSET_Y), need = ob.hitR + HIT_R + SAFE_MARGIN;
          if (dx * dx + dy * dy < need * need) continue;
          // (x, y) is where it will be on arrival: start it back along its drift
          ob.x = x - ob.vx * arrive; ob.y = y - ob.vy * arrive; ob.z = z + rand(-3, 3);
          S.obstacles.push(ob);
          emit({ e: "spawn", ob });
          break;
        }
      }
      S.nextSpacing = currentSpacing() * rand(0.85, 1.2) * (count > 1 ? 1.3 : 1);
    }
    function smash(ob) {
      if (ob.gone) return;
      ob.gone = true;
      emit({ e: "smash", ob });
    }

    // ---------- Pickups ----------
    function allowedTypes(zoneId, onField) {
      return Object.keys(POWER).filter((t) => (!POWER[t].zones || POWER[t].zones.includes(zoneId)) && !onField.includes(t));
    }
    function pickType(types) {
      let total = 0;
      for (const t of types) total += WEIGHTS[t];
      let v = r() * total;
      for (const t of types) { v -= WEIGHTS[t]; if (v <= 0) return t; }
      return types[types.length - 1];
    }
    function addItem(kind, type, x, y, z) {
      const it = { id: nextId++, kind, type, x, y, z, homing: false };
      S.items.push(it);
      emit({ e: "item", it });
      return it;
    }
    function spawnDust() {
      const n = Math.floor(rand(5, 11));
      const x0 = rand(-BOUND_X + 0.5, BOUND_X - 0.5), y0 = rand(-BOUND_Y + 0.5, BOUND_Y - 0.5);
      const shape = Math.floor(r() * 3);   // 0 line, 1 wave, 2 diagonal
      const dx = rand(-0.5, 0.5), dy = rand(-0.4, 0.4);
      for (let i = 0; i < n; i++) {
        let x = x0, y = y0;
        if (shape === 1) x = x0 + WAVE[i] * 2.2;
        if (shape === 2) { x = x0 + dx * i; y = y0 + dy * i; }
        addItem("stardust", null, clamp(x, -BOUND_X, BOUND_X), clamp(y, -BOUND_Y, BOUND_Y) + HIT_OFFSET_Y, spawnZ() - i * 5);
      }
    }
    function spawnPower(zoneId) {
      const types = allowedTypes(zoneId, S.items.filter((i) => i.kind === "power").map((i) => i.type));
      if (!types.length) return;
      const type = pickType(types);
      // Within the central 75% of the flying area, so it's always in view and reachable
      addItem("power", type, rand(-BOUND_X * 0.75, BOUND_X * 0.75), rand(-BOUND_Y * 0.75, BOUND_Y * 0.75) + HIT_OFFSET_Y, spawnZ());
    }
    function addStardust(n) {
      S.runDust += n; S.meter += n;
      let gained = false;
      while (S.meter >= P.stardustPerLife && S.lives < P.maxLives) { S.meter -= P.stardustPerLife; S.lives++; gained = true; }
      if (S.lives >= P.maxLives) S.meter = Math.min(S.meter, P.stardustPerLife);
      if (gained) emit({ e: "lifeGained" });
    }
    function activate(type, zoneId, fromMystery) {
      if (type === "mystery") return activate(pickType(allowedTypes(zoneId, []).filter((t) => t !== "mystery")), zoneId, true);
      if (type === "nova") {
        // Clears every small obstacle in view; huge asteroids stay
        for (const ob of S.obstacles) if (!ob.huge && ob.z > -230) smash(ob);
        emit({ e: "power", type, mystery: !!fromMystery });
        return;
      }
      const extending = on(type);
      S.active[type] = (extending ? S.active[type] : 0) + POWER[type].seconds * (1 + S.mods.powerTime);
      emit({ e: "power", type, mystery: !!fromMystery, extending });
    }
    function collect(it, zoneId) {
      if (it.kind === "stardust") addStardust(S.rush > 0 ? 2 : 1);
      else if (it.kind === "horn") { S.runHorns++; addStardust(P.hornStardust); }
      else { S.runPowerups++; activate(it.type, zoneId); }
      emit({ e: "collect", it });
    }
    function touches(it, prevZ, py) {
      const ir = it.kind === "power" ? 0.7 : it.kind === "horn" ? 0.65 : 0.6;
      const zlo = Math.min(prevZ, it.z), zhi = Math.max(prevZ, it.z);
      const gapZ = (a, b) => (zhi < a ? a - zhi : zlo > b ? zlo - b : 0);   // how far this step's path misses [a, b] along z
      const dx = it.x - S.x;
      const rr = it.kind === "power" ? 1.4 : it.kind === "horn" ? 1.45 : 1.2;
      let gz = gapZ(0, 0), dy = it.y - py;
      if (dx * dx + dy * dy + gz * gz < rr * rr) return true;
      gz = gapZ(BODY.front, BODY.back); dy = it.y - S.y;
      const hr = BODY.hullR + ir;
      if (dx * dx + dy * dy + gz * gz < hr * hr) return true;
      const ex = Math.max(0, Math.abs(dx) - BODY.riderHalfW);
      const ey = Math.max(0, it.y - (S.y + BODY.riderTop), (S.y + BODY.riderBottom) - it.y);
      gz = gapZ(BODY.riderZ - 0.3, BODY.riderZ + 0.3);
      return ex * ex + ey * ey + gz * gz < ir * ir;
    }
    function updatePickups(speed, zoneId) {
      for (const k in S.active) if (S.active[k] > 0) S.active[k] = Math.max(0, S.active[k] - DT);
      if (S.revive > 0) S.revive = Math.max(0, S.revive - DT);
      if (S.guard > 0) S.guard = Math.max(0, S.guard - DT);
      if (S.rush > 0) S.rush = Math.max(0, S.rush - DT);
      if (S.t >= S.nextDust) { spawnDust(); S.nextDust = S.t + rand(2.5, 4.5); }
      if (S.t >= S.nextPower) { spawnPower(zoneId); S.nextPower = S.t + rand(P.powerGapMin, P.powerGapMax) / (1 + S.mods.powerGap); }
      if (S.t >= S.nextHorn) {
        addItem("horn", null, rand(-BOUND_X + 0.5, BOUND_X - 0.5), rand(-BOUND_Y + 0.5, BOUND_Y - 0.5) + HIT_OFFSET_Y, spawnZ());
        S.nextHorn = S.t + rand(80, 140);
      }
      const py = S.y + HIT_OFFSET_Y, magnet = on("magnet"), R2 = P.magnetRadius * P.magnetRadius, pull2 = S.mods.pull * S.mods.pull;
      const keep = [];
      for (const it of S.items) {
        if ((magnet || pull2 > 0) && it.kind !== "power" && !it.homing && it.z > -45 && it.z < 3) {
          const dx = it.x - S.x, dy = it.y - py;
          if (dx * dx + dy * dy < (magnet ? R2 : pull2)) it.homing = true;
        }
        const prevZ = it.z;
        if (it.homing) { const k = Math.min(1, DT * 9); it.x += (S.x - it.x) * k; it.y += (py - it.y) * k; it.z += (0 - it.z) * k; }
        else it.z += speed * DT;
        if (touches(it, prevZ, py)) { collect(it, zoneId); continue; }
        if (it.z > DESPAWN_Z) { emit({ e: "itemGone", it }); continue; }
        keep.push(it);
      }
      S.items = keep;
    }
    function tryUseLife() {
      if (S.lives <= 0 && S.bankLives <= 0) return false;
      const fromBank = S.lives <= 0;
      if (fromBank) { S.bankLives--; S.bankUsed++; } else S.lives--;
      S.livesUsed++;
      S.revive = P.reviveSeconds;
      addStardust(0);
      emit({ e: "lifeUsed", bank: fromBank });
      return true;
    }

    // ---------- The run ----------
    function start() {
      if (S.started) return events.splice(0);
      S.started = true;
      for (let z = -90; z > SPAWN_Z; z -= START_SPACING) spawnGroup(z);
      return events.splice(0);
    }
    // Most the rocket may move in the next step, in path units (hundredths)
    function moveCap() {
      const ss = steerScale() * S.mods.steer;
      return { x: Math.floor(MOVE_X * ss * DT * Q), y: Math.floor(MOVE_Y * ss * DT * Q) };
    }
    // Where the rocket may go next, from a wanted position (world units): clamped to the step's reach and the play area
    function legal(x, y) {
      const c = moveCap();
      const qx = clamp(Math.round(x * Q), S.qx - c.x, S.qx + c.x), qy = clamp(Math.round(y * Q), S.qy - c.y, S.qy + c.y);
      return { qx: clamp(qx, -BOUND_X * Q, BOUND_X * Q), qy: clamp(qy, -Math.round(BOUND_Y * Q), Math.round(BOUND_Y * Q)) };
    }
    // One step with the rocket at (qx, qy). Returns this step's events, or null if the move wasn't possible.
    function step(qx, qy) {
      if (!S.started) start();
      if (S.dead) return [];
      if (S.pick) return null;   // the world stands still until a card is picked (or skipped)
      const c = moveCap();
      if (!Number.isInteger(qx) || !Number.isInteger(qy) || Math.abs(qx - S.qx) > c.x || Math.abs(qy - S.qy) > c.y ||
        Math.abs(qx) > BOUND_X * Q || Math.abs(qy) > Math.round(BOUND_Y * Q)) return null;
      S.qx = qx; S.qy = qy; S.x = qx / Q; S.y = qy / Q;
      S.steps++;
      const speed = baseSpeed() * speedFactor();
      S.t += DT;
      updatePickups(speed, zoneAt(meters()).zone.id);
      S.distance += speed * DT; S.sinceSpawn += speed * DT;
      if (S.sinceSpawn >= S.nextSpacing) { S.sinceSpawn = 0; spawnGroup(spawnZ()); }
      // Move obstacles, collide (swept along this step, so nothing jumps through the rocket), count near misses
      const px = S.x, py = S.y + HIT_OFFSET_Y;
      for (const ob of S.obstacles) {
        const prevZ = ob.z;
        ob.z += speed * DT; ob.x += ob.vx * DT; ob.y += ob.vy * DT;
        if (ob.gone) continue;
        const zc = prevZ <= 0 && ob.z >= 0 ? 0 : (Math.abs(ob.z) < Math.abs(prevZ) ? ob.z : prevZ);
        const dx = px - ob.x, dy = py - ob.y, dz = -zc, rr = HIT_R + ob.hitR;
        if (dx * dx + dy * dy + dz * dz < rr * rr) {
          if (on("dash") || S.revive > 0 || S.guard > 0) { smash(ob); continue; }
          if (S.shields > 0) { S.shields--; S.guard = SHIELD_GRACE; smash(ob); emit({ e: "shieldHit", left: S.shields }); continue; }
          if (tryUseLife()) { for (const q of S.obstacles) if (q.z > -45) smash(q); continue; }
          S.dead = true;
          emit({ e: "dead" });
          break;
        }
        if (!ob.passed && prevZ < 0 && ob.z >= 0) {
          ob.passed = true;
          const near = rr + NEAR_MISS_MARGIN + S.mods.near;
          if (dx * dx + dy * dy < near * near) { S.nearMisses++; emit({ e: "near" }); }
        }
      }
      S.obstacles = S.obstacles.filter((ob) => {
        if (ob.gone) return false;
        if (ob.z > DESPAWN_Z) { emit({ e: "obGone", ob }); return false; }
        return true;
      });
      if (CARDS_ON && !S.dead) checkPick();
      return events.splice(0);
    }

    // ---------- Boost cards ----------
    const xp = () => Math.floor((meters() + S.nearMisses * 10 + S.runDust * 2) * S.xpMul);
    // 3 different cards the player can still take, weighted by rarity (avoid: the hand being rerolled)
    function draw(avoid) {
      const pool = CARDS.filter((c) => !(c.once && S.taken[c.id]) && !(c.max && (S.taken[c.id] || 0) >= c.max) && !(c.id === "life" && S.lives >= P.maxLives));
      const out = [];
      for (let tries = 0; out.length < 3 && tries < 50; tries++) {
        const fresh = pool.filter((c) => !out.includes(c) && !(avoid || []).includes(c.id));
        const list = fresh.length ? fresh : pool.filter((c) => !out.includes(c));
        if (!list.length) break;
        const wt = (c) => RARITY_W[c.rarity] * (c.w || 1);
        let total = 0; for (const c of list) total += wt(c);
        let v = cr() * total, got = list[list.length - 1];
        for (const c of list) { v -= wt(c); if (v <= 0) { got = c; break; } }
        out.push(got);
      }
      return out.map((c) => c.id);
    }
    function checkPick() {
      while (!S.pick && xp() >= pickAt(S.cardsDone)) {
        const hand = draw();
        if (!hand.length) { S.cardsDone++; continue; }   // every card taken as often as it can be: no more picks
        S.pick = { hand, rerolls: 0, number: S.cardsDone + 1 };
        emit({ e: "pick", hand: hand.slice(), number: S.pick.number });
      }
    }
    function giveLife() { if (S.lives < P.maxLives) { S.lives++; emit({ e: "lifeGained", card: true }); } }
    function applyCard(id) {
      S.taken[id] = (S.taken[id] || 0) + 1;
      S.boosts.push(id);
      const later = [];
      if (id === "shield") S.shields += 1;
      else if (id === "life") giveLife();
      else if (id === "overcharge") S.mods.powerTime += 0.3;
      else if (id === "magnet") S.mods.pull += 3;
      else if (id === "rush") S.rush += RUSH_SECONDS;
      else if (id === "ace") S.mods.near += 0.35;
      else if (id === "lucky") { S.mods.powerGap += 0.35; S.nextPower = Math.min(S.nextPower, S.t + P.powerGapMin / (1 + S.mods.powerGap)); }
      else if (id === "horn") S.nextHorn = Math.min(S.nextHorn, S.t + 3);
      else if (id === "steady") S.mods.steer *= 1.15;
      else if (id === "freeze") later.push(() => activate("slow", zoneAt(meters()).zone.id));
      else if (id === "guardian") { S.shields += 2; giveLife(); }
      return later;
    }
    // A card action (see ACT): pick one of the hand, skip, or the free reroll. Returns its events, or null if it
    // isn't allowed right now (no pick open, a second reroll, a card that isn't there).
    function act(code) {
      const pk = S.pick;
      if (!pk || !Number.isInteger(code)) return null;
      if (code === ACT.reroll) {
        if (pk.rerolls > 0) return null;
        pk.rerolls++;
        pk.hand = draw(pk.hand);
        emit({ e: "reroll", hand: pk.hand.slice(), number: pk.number });
        return events.splice(0);
      }
      let later = [], card = null;
      if (code >= 0 && code <= 2) { card = pk.hand[code]; if (!card) return null; }
      else if (code !== ACT.skip) return null;
      S.pick = null;
      S.cardsDone++;
      if (card) later = applyCard(card);
      emit({ e: "picked", card, number: pk.number });
      // The run goes on with a Nova that clears what's ahead, so a pick never costs a life
      for (const ob of S.obstacles) if (!ob.huge && ob.z > -230) smash(ob);
      for (const f of later) f();
      checkPick();   // enough XP for the next pick already
      return events.splice(0);
    }
    function result() {
      const m = meters();
      return { meters: m, score: Traits.computeScore(m, S.nearMisses), nearMisses: S.nearMisses, durationMs: Math.round(S.steps * DT * 1000),
        steps: S.steps, dead: S.dead, stardust: S.runDust, powerups: S.runPowerups, horns: S.runHorns, livesUsed: S.livesUsed, bankLivesUsed: S.bankUsed,
        rules: RV, boosts: S.boosts.slice(), perks: S.perks.slice(), xpMul: S.xpMul >= 2 ? 2 : 1 };
    }
    return {
      state: S, start, step, act, legal, moveCap, result, meters, xp, nextPickAt: () => pickAt(S.cardsDone), prevPickAt: () => (S.cardsDone ? pickAt(S.cardsDone - 1) : 0),
      picking: () => !!S.pick, cardsOn: CARDS_ON, zoneAt, speed: () => baseSpeed() * speedFactor(), baseSpeed, steerScale, spawnZ,
      dashing: () => on("dash"), slowed: () => on("slow"), radarOn: () => on("radar"), magnetOn: () => on("magnet"), reviving: () => S.revive > 0,
    };
  }

  // ---------- The path: 2 bytes a step (signed moves along x and y, in hundredths) ----------
  function recorder() {
    let buf = new Int8Array(4096), n = 0, px = 0, py = 0;
    return {
      push(qx, qy) {
        if (n + 2 > buf.length) { const b = new Int8Array(buf.length * 2); b.set(buf); buf = b; }
        buf[n++] = qx - px; buf[n++] = qy - py; px = qx; py = qy;
      },
      // a card action (pick, skip or reroll) at this point of the run
      mark(code) {
        if (n + 2 > buf.length) { const b = new Int8Array(buf.length * 2); b.set(buf); buf = b; }
        buf[n++] = MARK; buf[n++] = code;
      },
      bytes: () => new Uint8Array(buf.buffer, 0, n),
      get steps() { return n / 2; },
    };
  }
  // Replays a run: the seed, the streak lives it started with, its path and the rules it was flown with (1 for runs
  // from before rules versions existed). The result is the referee's.
  function replay(seed, bankLives, bytes, rules, extra) {
    const x = extra || {};
    const sim = create({ seed, bankLives, rules: rules || 1, perks: x.perks, xpMul: x.xpMul });
    sim.start();
    const d = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (d.length % 2 || d.length / 2 > MAX_STEPS) return { ok: false, reason: "The run's path is malformed" };
    let qx = 0, qy = 0, i = 0;
    for (; i < d.length && !sim.state.dead; i += 2) {
      if (d[i] === MARK) {
        if (sim.act(d[i + 1]) === null) return { ok: false, reason: "A boost card pick that wasn't on offer (step " + (sim.state.steps + 1) + ")" };
        continue;
      }
      if (sim.state.pick) return { ok: false, reason: "The run went on without picking its boost card (step " + (sim.state.steps + 1) + ")" };
      qx += d[i]; qy += d[i + 1];
      if (sim.step(qx, qy) === null) return { ok: false, reason: "The rocket moved faster than it can fly (step " + (i / 2 + 1) + ")" };
    }
    return { ok: true, ...sim.result(), extraSteps: (d.length - i) / 2 };
  }

  return { DT, Q, BOUND_X, BOUND_Y, HIT_R, HIT_OFFSET_Y, SPAWN_Z, DESPAWN_Z, MAX_STEPS, POWER, RULES_NOW, CARDS, ACT, pickAt, create, recorder, replay, newSeed, rng };
});
