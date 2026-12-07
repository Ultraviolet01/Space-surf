/*
 * Rocket looks. One per pilot, matching the pilot's colour. Looks only: nothing here changes speed, hitbox or score.
 * Every pilot's rocket flies exactly the same.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SkimLooks = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const STANDARD = {
    id: "standard", name: "Standard rocket",
    hull: 0xe9e4d8, trim: 0xff7a2f, dark: 0x2b3340, metal: 0.3, glow: 0, glowColor: 0x000000,
    flame: 0xffb84d, exhaust: [1, 0.72, 0.3], extra: null, trail: null,
  };

  // Trail styles (see game.js updateTrail): flame, glow, spark ... each pilot has a soft glow in its colour
  const LOOKS = {};


  const hex = c => parseInt(String(c).replace("#", ""), 16);
  // Every Mystic Yeti pilot flies the same icy rocket (looks only, like the rest)
  const YETI = Object.assign({}, STANDARD, { id: "yeti", name: "Yeti's rocket", hull: 0xeaf6ff, trim: 0x9fd8ff, dark: 0x1b3a5c, flame: 0xbfefff,
    metal: 0.4, glow: 0.3, glowColor: 0x9fd8ff, exhaust: [0.6, 0.9, 1], trail: { name: "Yeti frost", style: "wind", color: 0xbfefff } });
  function forPilot(id) {
    if (LOOKS[id]) return LOOKS[id];
    if (/^yeti\d+$/.test(id)) return YETI;
    const art = (typeof window !== "undefined" ? window : globalThis).SkimArt, p = art && art.PILOTS.find(x => x.id === id);
    if (!p) return STANDARD;
    const ex = [0, 1, 2].map(i => parseInt(String(p.glow).slice(1 + i * 2, 3 + i * 2), 16) / 255);
    return (LOOKS[id] = Object.assign({}, STANDARD, { id, name: p.name + "'s rocket", hull: hex(p.shell), trim: hex(p.trim), dark: hex(p.suitDark), flame: hex(p.glow),
      exhaust: ex, trail: { name: p.name + " glow", style: "glow", color: hex(p.shell) } }));
  }
  return { STANDARD, LOOKS, YETI, forPilot };
});
