/*
 * Space Surf shared configuration.
 * Loaded by the browser (as window.SkimConfig) and by the server and scripts (require).
 *
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SkimConfig = factory();
})(typeof self !== "undefined" ? self : this, function () {
  return {
    // Shared game tuning. The server uses the speed values to bound what distance is possible.
    game: {
      unitsPerMeter: 2,
      baseSpeed: 40,
      // Speed rises quickly to rampSpeed, then keeps rising for the rest of the run, more slowly the
      // further you go: speed = rampSpeed + lateGrowth * sqrt(meters past the ramp). See traits.speedAt.
      speedPerMeter: 0.015,  // a gentle ramp: about 2 minutes to reach rampSpeed
      rampSpeed: 90,
      lateGrowth: 0.15,
      // The run is split into zones that repeat in this order (loop after Milky Way).
      // Zones are short: 1, 1.25, 1.75, 2.5, 3.5, 4.75 ... minutes, i.e. length(k) = first + growth * k(k+1)/2
      // for the k-th zone of the run (k = 0, 1, 2 ...), so a new zone starts at 1:00, 2:15, 4:00, 6:30 and 10:00.
      // Times are converted to distance with the speed curve. (Runs flown before Dec 2026 had 2, 4, 8, 14 ... minute
      // zones: sim.js keeps those rules, as rules version 1, so the referee can still replay them.)
      // Pickups (js/pickups.js). The server uses the Dash values to bound possible distance.
      pickups: {
        firstAt: 10,            // seconds into a run before anything spawns
        powerGapMin: 12, powerGapMax: 18,   // seconds between power-ups
        dashSeconds: 3, dashSpeedMult: 1.8,
        magnetSeconds: 10, magnetRadius: 14,
        slowSeconds: 6, slowSpeedMult: 0.6,
        radarSeconds: 12,
        stardustPerLife: 100, maxLives: 3, hornStardust: 50,
        reviveSeconds: 2,
      },
      zoneFirstMinutes: 1,
      zoneGrowthMinutes: 0.25,
      zones: [
        { id: "outer", name: "Outer Space" },
        { id: "belt", name: "Asteroid Belt" },
        { id: "drift", name: "Galactic Drift" },
        { id: "deep", name: "Deep Cosmic Zone" },
        { id: "milky", name: "Milky Way" },
      ],
    },

    leaderboard: {
      apiBase: "/api",
      // One entry per pilot name, ranked by best distance
      rankBy: "player",
      size: 50,
    },
  };
});
