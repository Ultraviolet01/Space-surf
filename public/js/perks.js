/*
 * Mystic Yeti trait perks and the trait of the week, shared by the browser and the server.
 *
 * Every Mystic Yeti gets a small edge in Cruise from its traits: one perk from its Fur and a smaller one from its Head
 * Gear. Each edge is a sidegrade (a smaller version of a boost card), never extra speed, so a good pilot still beats a
 * rare Yeti. The Cup has none: every Yeti flies it exactly the same.
 *
 * Each week (Monday 00:00 UTC) 5 traits are the traits of the week: Yetis with any of them earn double boost XP in Cruise
 * that week. The schedule is fixed and automatic: every Monday the next 5 come round (see the README for the season).
 *
 * The rules of each perk are in js/sim.js (applyPerks); this file only says which Yeti gets which.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SpacePerks = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const PERKS = {
    // From the Fur
    frost: { name: "Frost Hull", icon: "❄", text: "Starts every run with a shield" },
    gold: { name: "Gold Rush", icon: "✦", text: "Pulls in Stardust from further away" },
    agile: { name: "Nimble", icon: "➶", text: "Steers 7% faster" },
    daring: { name: "Daredevil", icon: "⚡", text: "Near misses count from 15% further" },
    charged: { name: "Supercharged", icon: "◉", text: "Power-ups last 15% longer" },
    lucky: { name: "Lucky Charm", icon: "☘", text: "Power-ups turn up 15% more often" },
    // From the Head Gear (smaller)
    stash: { name: "Stash", icon: "✧", text: "Starts 20 Stardust towards an extra life" },
    hornet: { name: "Horn Hunter", icon: "♫", text: "The first Golden Horn comes sooner" },
    scholar: { name: "Fast Learner", icon: "✎", text: "+10% boost XP" },
  };
  const FUR = {
    frost: ["White", "Blue", "Ice", "Water"],
    gold: ["BAYC Gold", "Orange", "Beige"],
    agile: ["Gray", "Circuit Board", "Cosmic Outline"],
    daring: ["Pink", "Fuscia", "Light Purple"],
    charged: ["Super Saiyan 4", "RGB", "Tie Dye"],
    lucky: ["Emerald", "Cave Painting"],
  };
  const HEAD = {
    stash: ["Cowboy Hat", "Lofi Bucket Hat", "Snakeskin Bucket Hat", "Cheetah Bucket Hat", "Lofi Plushie Hat", "Russian Toboggan",
      "Make Crypto Great Again Hat", "Spinner Hat", "Mushrooms"],
    hornet: ["Crown", "Halo", "Viking Helmet", "Arrow Head", "Satallite Dish", "Storm Cloud", "Fishbowl"],
    scholar: ["Headphones", "Blue Headband (SUI OG)", "Gray Yin And Yang Bandana", "Red Yin And Yang Bandana", "Tie Dye Bandana",
      "MF Doom Mask", "Hanya Mask", "Obito Mask"],
  };
  const FUR_IDS = Object.keys(FUR), HEAD_IDS = Object.keys(HEAD);
  const lookup = (table, v) => { for (const k in table) if (table[k].includes(v)) return k; return null; };
  // A trait value the table doesn't list yet still gets a perk, always the same one for the same name
  const hash = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1000003; return h; };
  const valid = (v) => typeof v === "string" && v && v !== "None";

  // A Yeti's perks, from its traits. The 54 one-of-ones (a "Mystic Yeti" trait and no Fur) get Frost Hull and Fast Learner.
  function perksOf(traits) {
    const t = traits || {};
    if (valid(t["Mystic Yeti"]) && !valid(t["Fur"])) return ["frost", "scholar"];
    const out = [];
    if (valid(t["Fur"])) out.push(lookup(FUR, t["Fur"]) || FUR_IDS[hash(t["Fur"]) % FUR_IDS.length]);
    if (valid(t["Head Gear"])) out.push(lookup(HEAD, t["Head Gear"]) || HEAD_IDS[hash(t["Head Gear"]) % HEAD_IDS.length]);
    return out;
  }
  const isPerk = (id) => Object.prototype.hasOwnProperty.call(PERKS, id);

  // ---------- Trait of the week ----------
  // Weeks are numbered as in js/quests.js (Monday 00:00 UTC). The list goes round in a fixed shuffled order.
  const WEEKLY = [];
  FUR_IDS.forEach((k) => FUR[k].forEach((v) => WEEKLY.push({ type: "Fur", value: v })));
  HEAD_IDS.forEach((k) => HEAD[k].forEach((v) => WEEKLY.push({ type: "Head Gear", value: v })));
  WEEKLY.push({ type: "Mystic Yeti", value: "One-of-one" });
  // The list is walked in a fixed shuffled order: position i is entry (i * STEP) mod n, with STEP sharing no factor with
  // n, so the order jumps between Furs and Head Gear and every trait comes round once per cycle. Week w takes the next
  // PER_WEEK positions, so the 5 traits of a week are always different, and all of them come round every ~9 weeks.
  const PER_WEEK = 5;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  let STEP = 17; while (gcd(STEP, WEEKLY.length) !== 1) STEP++;
  function traitsOfWeek(week) {
    const w = Math.max(0, Math.floor(Number(week) || 0)), out = [];
    for (let k = 0; k < PER_WEEK; k++) out.push(WEEKLY[((w * PER_WEEK + k) * STEP) % WEEKLY.length]);
    return out;
  }
  const traitOfWeek = (week) => traitsOfWeek(week)[0];
  // Does a Yeti have any of this week's traits? Returns the one it has, or null
  function weeklyMatch(traits, list) {
    for (const tw of list || []) if (hasTrait(traits, tw)) return tw;
    return null;
  }
  function hasTrait(traits, tw) {
    const t = traits || {};
    if (!tw) return false;
    if (tw.type === "Mystic Yeti") return valid(t["Mystic Yeti"]) && !valid(t["Fur"]);
    return t[tw.type] === tw.value;
  }
  const label = (tw) => (tw ? (tw.type === "Mystic Yeti" ? "One-of-one Yetis" : tw.value + (tw.type === "Fur" ? " Fur" : "")) : "");

  // ---------- Lifetime Yeti ranks (kept on Sui mainnet, tied to the NFT) ----------
  // By the metres the Yeti has flown in ranked runs, whoever held it. Must match move-rank/sources/yeti_rank.move.
  const RANKS = [
    { name: "Cadet", at: 0 }, { name: "Pilot", at: 5000 }, { name: "Ace", at: 25000 }, { name: "Captain", at: 100000 },
    { name: "Commander", at: 250000 }, { name: "Legend", at: 500000 },
  ];
  function rankOf(meters) {
    let r = 0;
    for (let i = 0; i < RANKS.length; i++) if ((meters || 0) >= RANKS[i].at) r = i;
    return r;
  }

  return { PERKS, FUR, HEAD, perksOf, isPerk, traitOfWeek, traitsOfWeek, weeklyMatch, hasTrait, label, RANKS, rankOf, WEEKLY, PER_WEEK };
});
