/*
 * Boost cards: the pick screen. When a run earns a pick (js/sim.js decides when, and which 3 cards are on offer), the
 * world stands still and three cards are dealt. Tap one (or press 1, 2, 3), reroll the hand once for free (R), or skip
 * (S). After 10 seconds the pick is skipped. What the player chooses goes back to the game, which records it in the
 * run's path, so the referee replays it. Names, words, colours and art are here; the rules are in sim.js.
 */
(function (root) {
  const RARITY = { common: { label: "COMMON", color: "#9fb4d8" }, rare: { label: "RARE", color: "#4fb4ff" }, epic: { label: "EPIC", color: "#e08cff" } };
  const CARDS = {
    shield: { name: "Energy Shield", text: "Takes the next hit for you. Stacks.", icon: "shield", glow: "#4fb4ff" },
    life: { name: "Spare Life", text: "+1 extra life right now.", icon: "heart", glow: "#ff5a7a" },
    overcharge: { name: "Overcharge", text: "Power-ups last 30% longer.", icon: "clock", glow: "#ffb84d" },
    magnet: { name: "Magnetic Hull", text: "Stardust near you flies in by itself.", icon: "magnet", glow: "#4fd1ff" },
    rush: { name: "Stardust Rush", text: "Stardust counts double for 20 s.", icon: "star", glow: "#ffd45a" },
    ace: { name: "Daredevil", text: "Near misses count from further away.", icon: "eye", glow: "#5cf0c0" },
    lucky: { name: "Lucky Bubbles", text: "Power-ups turn up 35% more often.", icon: "bubble", glow: "#7dff9a" },
    horn: { name: "Horn Call", text: "A Golden Horn shows up in a few seconds.", icon: "horn", glow: "#ffcf4d" },
    steady: { name: "Steady Hands", text: "Steer 15% faster.", icon: "wheel", glow: "#9a8cff" },
    freeze: { name: "Cryo Field", text: "Slow-Mo as soon as the run goes on.", icon: "snow", glow: "#8ae8ff" },
    guardian: { name: "Guardian Angel", text: "2 shields and 1 extra life.", icon: "shield", glow: "#e08cff" },
  };
  const ICONS = {
    shield: '<path d="M24 5l15 6v11c0 10-7 17-15 21C16 39 9 32 9 22V11z"/>',
    heart: '<path d="M24 41S7 30 7 18a9 9 0 0 1 17-4 9 9 0 0 1 17 4c0 12-17 23-17 23z"/>',
    clock: '<circle cx="24" cy="26" r="16" fill="none" stroke-width="5"/><path d="M22 16h4v11l7 5-2 3-9-6z"/>',
    magnet: '<path d="M9 8h10v16a5 5 0 0 0 10 0V8h10v16a15 15 0 0 1-30 0z"/>',
    star: '<path d="M24 4l6 13 14 2-10 10 2 14-12-7-12 7 2-14L4 19l14-2z"/>',
    eye: '<path d="M4 24s8-13 20-13 20 13 20 13-8 13-20 13S4 24 4 24z"/><circle cx="24" cy="24" r="6" fill="#0b0f1c"/>',
    bubble: '<circle cx="24" cy="24" r="17" fill="none" stroke-width="5"/><circle cx="18" cy="18" r="4"/>',
    horn: '<path d="M5 20h8l20-12v32L13 28H5z"/><path d="M37 16a10 10 0 0 1 0 16" fill="none" stroke-width="4"/><path d="M14 29l3 11h6l-3-11z"/>',
    wheel: '<circle cx="24" cy="24" r="17" fill="none" stroke-width="5"/><path d="M22 7h4v34h-4zM7 22h34v4H7z"/>',
    snow: '<path d="M22 4h4v40h-4zM4 22h40v4H4zM10 7l31 31-3 3L7 10zM38 7l3 3-31 31-3-3z"/>',
  };
  const PICK_SECONDS = 10;
  const rarityOf = (id) => { const c = (root.SkimSim.CARDS || []).find((x) => x.id === id); return c ? c.rarity : "common"; };
  const info = (id) => CARDS[id] || { name: id, text: "", icon: "star", glow: "#ffb84d" };

  // onAct(code): 0, 1, 2 pick that card; 3 skip; 4 the free reroll (see SkimSim.ACT)
  function create(onAct) {
    const $ = (id) => document.getElementById(id);
    const box = $("boostCards"), hand = $("bcHand"), reroll = $("bcReroll"), skip = $("bcSkip"), title = $("bcTitle"), tFill = $("bcTFill"), tNum = $("bcTNum"), timer = $("bcTimer");
    let open = null;   // { cards, rerolled, left, busy }

    function cardHtml(id, i) {
      const c = info(id), rar = rarityOf(id), r = RARITY[rar];
      return '<button class="bc-card r-' + rar + '" data-pick="' + i + '" style="--rc:' + c.glow + ";--rar:" + r.color + '">' +
        '<span class="bc-rar">' + r.label + "</span>" +
        '<svg class="bc-ico" viewBox="0 0 48 48" aria-hidden="true" fill="' + c.glow + '" stroke="' + c.glow + '">' + ICONS[c.icon] + "</svg>" +
        "<b>" + c.name + '</b><span class="bc-text">' + c.text + "</span><kbd>" + (i + 1) + "</kbd></button>";
    }
    function deal(cards) {
      hand.innerHTML = cards.map(cardHtml).join("");
      open.cards = cards;
      open.busy = false;
    }
    function buttons() {
      reroll.disabled = open.rerolled;
      reroll.innerHTML = open.rerolled ? "Reroll used" : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg>Reroll <small>· free</small>';
    }
    function act(code) {
      if (!open || open.busy) return;
      open.busy = true;   // one action at a time (a double tap doesn't pick twice)
      if (root.SkimAudio) root.SkimAudio.play(code === 4 ? "mystery" : code === 3 ? "click" : "life");
      onAct(code);
    }
    hand.addEventListener("click", (e) => {
      const b = e.target.closest("[data-pick]");
      if (b) { e.stopPropagation(); act(Number(b.dataset.pick)); }
    });
    reroll.addEventListener("click", (e) => { e.stopPropagation(); if (open && !open.rerolled) act(4); });
    skip.addEventListener("click", (e) => { e.stopPropagation(); act(3); });
    box.addEventListener("pointerdown", (e) => e.stopPropagation());
    window.addEventListener("keydown", (e) => {
      if (!open || e.repeat) return;
      const k = e.code;
      if (k === "Digit1" || k === "Numpad1") act(0);
      else if (k === "Digit2" || k === "Numpad2") act(1);
      else if (k === "Digit3" || k === "Numpad3") act(2);
      else if (k === "KeyR") { if (!open.rerolled) act(4); }
      else if (k === "KeyS") act(3);
      else return;
      e.preventDefault();
    }, true);

    return {
      isOpen: () => !!open,
      // A new pick: number is which pick of the run this is (1, 2, 3 ...)
      open(cards, number) {
        open = { cards: [], rerolled: false, left: PICK_SECONDS, busy: false };
        title.textContent = "PICK A BOOST" + (number > 1 ? " · " + number : "");
        deal(cards);
        buttons();
        timer.classList.remove("low");
        box.classList.add("show");
        document.body.classList.add("picking");
      },
      // The free reroll dealt a new hand
      rerolled(cards) { if (!open) return; open.rerolled = true; deal(cards); buttons(); },
      close() {
        if (!open) return;
        open = null;
        box.classList.remove("show");
        document.body.classList.remove("picking");
        hand.innerHTML = "";
      },
      // The 10-second clock, run by the game's frames (so it stops while the tab is hidden)
      tick(dt) {
        if (!open) return;
        open.left = Math.max(0, open.left - Math.min(dt, 0.25));
        tFill.style.transform = "scaleX(" + (open.left / PICK_SECONDS).toFixed(3) + ")";
        tNum.textContent = Math.ceil(open.left);
        timer.classList.toggle("low", open.left <= 3);
        if (open.left <= 0 && !open.busy) act(3);
      },
      name: (id) => info(id).name,
      glow: (id) => info(id).glow,
    };
  }

  // A card's icon, as on its card
  const icon = (id, cls) => { const c = info(id); return '<svg class="' + (cls || "") + '" viewBox="0 0 48 48" aria-hidden="true" fill="' + c.glow + '" stroke="' + c.glow + '">' + ICONS[c.icon] + "</svg>"; };
  root.SkimBoosts = { create, CARDS, PICK_SECONDS, icon };
})(typeof self !== "undefined" ? self : this);
