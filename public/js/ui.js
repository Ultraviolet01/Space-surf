/*
 * Menus and flow: the pilot picker, a run (ready, flying, game over), the pilot name, the Ranks, quests and the
 * run card. There is one way to play and nothing to sign in to: pick a pilot and press PLAY.
 */
(function (root) {
  const cfg = root.SkimConfig, T = root.SkimTraits, Art = root.SkimArt, Looks = root.SkimLooks, Demo = root.SkimDemo;
  const RULES = root.SkimSim.RULES_NOW;
  const Perks = root.SpacePerks;   // Mystic Yeti trait perks, the trait of the week and lifetime ranks (js/perks.js)   // the game rules this page flies by (the server replays each run under its own)
  const $ = id => document.getElementById(id);
  const BEST_KEY = "skimlarkBest", PILOT_KEY = "skimlarkPilot", NAME_KEY = "skimlarkName", TOKEN_KEY = "skimlarkToken", ADDR_KEY = "skimlarkAddr", CHAIN_NAME_KEY = "skimlarkChainName";
  const MODE_KEY = "skimlarkMode", PAY_KEY = "skimlarkPrizePay", UNSENT_KEY = "skimlarkUnsent";
  // Touch screen: a coarse pointer, or touch support without a mouse/trackpad as the main pointer (some phones and
  // in-app browsers don't report a coarse pointer).
  const isTouch = !!window.matchMedia && (matchMedia("(pointer: coarse)").matches ||
    (("ontouchstart" in window || (navigator.maxTouchPoints || 0) > 0) && !matchMedia("(pointer: fine)").matches));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };

  let game;
  const S = {
    mode: null,             // "play" while a run screen is up, else null (home and the other panels)
    pilot: "rocket",        // the chosen pilot: "rocket" (empty seat) or one of the wallet's Mystic Yetis
    name: null,             // the pilot name shown on the Ranks (optional)
    token: null,            // proves it's the same pilot to the server (issued after the Sui wallet signs in)
    address: null,          // the pilot's Sui wallet address
    runId: null, activeRunId: null, activeWait: null, sessionWait: null, startedReq: -1, runStatus: { text: "", kind: "" }, sessionReq: 0, runCounter: 0,
    quests: null,
    lastRun: null,          // the finished run, for the run card
    yetis: [],              // the wallet's Mystic Yetis on Sui mainnet: [{ number, name, pilot }]; each one is a pilot only this wallet can fly
    tier: null,             // the wallet's LOFI holder tier
    gameMode: "free",       // the home screen's mode: "free" (Cruise: quests, streak, banked lives) or "prize" (Cup: pay per run, weekly LOFI prize)
    trial: null,            // a showcase Yeti on a one-off test flight (the tour's "Fly a Mystic Yeti"), never ranked
    runMode: "free",        // the mode of the run screen that's up
    prize: null,            // GET /api/prize (the pool, the run fee, this week's prize)
    prizePay: null,         // the paid run's transaction digest, for /run/start
    buying: false,
    guest: false,           // playing without a wallet (everything works on this device; not ranked)
    cupPractice: false,     // a free Cup practice run: Cup rules, no entry, not counted
    lbTab: "free",          // the Ranks tab: "free" or "prize" (this week) or "all" (all time, on Sui)
  };
  // ---------- Lofi the Yeti: Mystic Yeti pilots ----------
  const YETI_RE = /^yeti(\d+)$/, YETI_COLOR = "#9fd8ff";
  const yetiNum = id => { const m = YETI_RE.exec(id || ""); return m ? Number(m[1]) : 0; };
  const yetiImageUrl = n => cfg.leaderboard.apiBase + "/yeti/image?n=" + n;
  const LOFI_TIERS = { whale: "LOFI Whale", gold: "LOFI Gold", silver: "LOFI Silver", bronze: "LOFI Bronze" };
  // Showcase Yetis (js/showcase.js): real Yetis anyone can take on a test flight while their wallet holds none
  const SHOWCASE = (root.SkimShowcase || []).map(y => ({ number: y.number, name: "Mystic Yeti #" + y.number, pilot: "yeti" + y.number, traits: y.traits || {}, demo: true }));
  // The wallet's own Yetis (none: Lofi, the built-in Yeti, rides), plus a showcase Yeti while it's on a tour test flight
  const fleet = () => S.yetis.concat(SHOWCASE.filter(d => d.pilot === S.trial && !S.yetis.some(y => y.number === d.number)));
  const isDemo = id => !!yetiNum(id) && !S.yetis.some(y => y.pilot === id) && SHOWCASE.some(y => y.pilot === id);
  function PILOT_IDS() { return ["rocket"].concat(fleet().map(y => y.pilot)); }
  const pilotInfo = id => {
    const n = yetiNum(id);
    if (n && isDemo(id)) {
      const one = (SHOWCASE.find(y => y.number === n) || {}).traits || {};
      return { id, name: "YETI #" + n, tagline: (one["Mystic Yeti"] ? "The one-of-one " + one["Mystic Yeti"] + ". " : "") + "Showcase Yeti: a test flight, not ranked", shell: YETI_COLOR, yeti: n, demo: true };
    }
    if (n) return { id, name: "YETI #" + n, tagline: "Your Mystic Yeti #" + n + ". Only its holder can fly it", shell: YETI_COLOR, yeti: n };
    return { id: "rocket", name: "LOFI", tagline: S.yetis.length ? "The Lofi Yeti, not ranked. Pick one of your Mystic Yetis to fly on the Ranks"
      : "The Lofi Yeti rides with you. Hold a Mystic Yeti to fly your own and get on the Ranks", shell: "#ff9a3c" };
  };
  const pilotColor = id => pilotInfo(id).shell;
  // Each pilot's three views are drawn once and reused (they are textures for the game). A Yeti's views are drawn
  // from its NFT art once it has loaded (loadYeti); until then the seat is empty.
  const views = {};
  const pilotViews = id => views[id] || (yetiNum(id) ? Art.pilotCanvases() : (views[id] = Art.pilotCanvases()));
  const yetiLoads = {};
  function loadYeti(n) {
    const id = "yeti" + n;
    if (views[id]) return Promise.resolve(views[id]);
    return yetiLoads[n] || (yetiLoads[n] = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        // Front: the NFT's own art. Side (home screen) and back (in flight): drawn from the Yeti's traits.
        const y = fleet().find(x => x.number === n), YA = root.SkimYetiArt;
        const front = Art.yetiCanvases(img).front;
        views[id] = YA && y ? { front, side: YA.draw("threequarter", y.traits || {}, n, img), back: YA.draw("back", y.traits || {}, n, img) } : { front, side: front, back: front };
        resolve(views[id]);
      };
      img.onerror = () => { delete yetiLoads[n]; reject(new Error("Couldn't load Mystic Yeti #" + n)); };
      img.src = yetiImageUrl(n);
    }));
  }
  // After sign-in: which Mystic Yetis this wallet holds (read from Sui mainnet by the server)
  function loadHolder() {
    if (!S.holderReq) S.holderReq = readHolder().finally(() => { S.holderReq = null; });
    return S.holderReq;
  }
  // Play while the wallet's Yetis are still loading: wait for them first, so a holder's run (a paid Cup run above all)
  // never takes off with Lofi in the seat. True once it's fine to go on.
  async function holderReady() {
    if (!S.token || S.holderLoaded) return true;
    const note = $("playNote"), was = note.textContent;
    note.textContent = "Checking your Yetis…";
    try { await loadHolder(); } finally { if (note.textContent === "Checking your Yetis…") note.textContent = was; }
    return !!S.token && $("menuPanel").classList.contains("show") && !noYeti();
  }
  async function readHolder() {
    if (!S.token) return;
    try {
      const r = await apiCall("/holder", null, S.token);
      S.yetis = r.yetis || []; S.tier = r.tier || null; S.holderLoaded = true;
      if (S.onHolder && $("menuPanel").classList.contains("show")) S.onHolder();
    } catch (e) { if (e.status === 401) { signInExpired(); return; } S.yetis = S.yetis || []; }
    buildPilotPicker();
    const want = store.get(PILOT_KEY);
    const first = S.yetis.slice().sort((a, b) => a.number - b.number)[0];
    if (yetiNum(want) && PILOT_IDS().includes(want) && S.pilot !== want) pickPilot(want);
    else if (first && !yetiNum(S.pilot)) pickPilot(first.pilot);   // a holder flies a Yeti by default (Lofi runs aren't ranked)
    else if (yetiNum(S.pilot) && !PILOT_IDS().includes(S.pilot)) pickPilot("rocket");
    else refreshHome();
  }

  // ---------- Helpers ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function show(panelId) {
    ["menuPanel", "pilotPanel", "lbPanel", "howPanel", "questPanel", "prizePanel"].forEach(id => $(id).classList.toggle("show", id === panelId));
    if (panelId === "menuPanel") requestAnimationFrame(() => placeHero());
    if (panelId !== "questPanel") clearInterval(questTimer);
    if (panelId !== "prizePanel") clearInterval(prizeTimer);
    if (panelId === "menuPanel") { refreshHome(); $("questStrip").classList.remove("show"); stopReveal(); }
  }
  function setStatus(el, text, kind) { el.textContent = text; el.className = "status" + (kind ? " " + kind : ""); }
  function readNum(key) { return Number(store.get(key)) || 0; }
  // lines: strings, or [text, "warn" | "good"]
  function setMsg(title, lines) {
    const body = lines.filter(Boolean).map(l => {
      const [text, kind] = Array.isArray(l) ? l : [l, ""];
      return '<span class="sub' + (kind ? " " + kind : "") + '">' + esc(text) + "</span>";
    }).join("");
    $("msg").innerHTML = esc(title) + body;
    $("msg").style.display = "block";
  }
  function controlsText() {
    return isTouch
      ? "Drag to fly the rocket up, down, left and right."
      : "Move the mouse to fly the rocket. Or use the keyboard: W/A/S/D or the arrow keys. The rocket stays put when you let go. F for full screen. P to pause.";
  }
  const startText = () => (isTouch ? "Tap to start" : "Press Space or click to start");
  const portraitTip = () => (window.innerHeight > window.innerWidth ? "Tip: turn your phone sideways for a bigger view." : "");


  async function apiCall(path, body, token) {
    const opts = { method: body ? "POST" : "GET", headers: {} };
    if (body) { opts.headers["content-type"] = "application/json"; opts.body = JSON.stringify(body); }
    if (token) opts.headers.authorization = "Bearer " + token;
    let res;
    if (location.protocol === "file:") {   // no server when the page is opened as a file
      const err = new Error("Leaderboard server not reachable"); err.offline = true; throw err;
    }
    try { res = await fetch(cfg.leaderboard.apiBase + path, opts); }
    catch (e) { const err = new Error("Leaderboard server not reachable"); err.offline = true; throw err; }
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      const err = new Error((data && data.error) || "Leaderboard server error " + res.status);
      err.status = res.status;
      if (res.status === 404 && !data) err.offline = true;
      throw err;
    }
    return data;
  }

  // ---------- Start ----------
  function start() {
    S.pilot = PILOT_IDS().includes(store.get(PILOT_KEY)) ? store.get(PILOT_KEY) : PILOT_IDS()[0];
    S.name = store.get(NAME_KEY) || null;
    S.token = store.get(TOKEN_KEY) || null;
    S.address = store.get(ADDR_KEY) || null;
    if (S.token && !/^0x[0-9a-f]{64}$/.test(S.address || "")) { S.token = null; S.name = null; S.address = null; store.del(TOKEN_KEY); store.del(NAME_KEY); store.del(ADDR_KEY); }   // an old (pre-Sui) session: connect a Sui wallet instead
    game = root.SkimGame.init({ onReady, onStart, onEnd, onRetry: playAgain, canStart });
    buildPilotPicker();
    applyPilot();
    loadAccount();
    loadHolder();
    setTimeout(resendUnsent, 3000);   // a run from last time that never reached the server
    $("playBtn").onclick = play;
    $("altPlay").onclick = altPlay;
    setupTour();
    // Wake the server and keep its config now, so the first run's seed comes back fast (no cold start on take-off)
    getConf().then(c => { if (c && c.traitOfWeek) { S.tw = c.traitOfWeek; refreshHome(); if (S.showTourTw) S.showTourTw(); } }).catch(() => null);
    S.gameMode = store.get(MODE_KEY) === "prize" ? "prize" : "free";
    document.querySelectorAll("#modeSwitch .mode-opt").forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
    document.querySelectorAll("#lbTabs button").forEach(b => { b.onclick = () => openLeaderboard(b.dataset.tab); });
    loadPrizeInfo();
    $("pilotChip").onclick = () => (S.token ? openPilotName() : connectWallet());
    $("lbBtn").onclick = () => openLeaderboard(S.gameMode === "prize" ? "prize" : "free");
    $("howBtn").onclick = openHow;
    $("howBack").onclick = () => show("menuPanel");
    $("lbBack").onclick = () => show("menuPanel");
    $("prizeBtn").onclick = () => openPrize();
    $("prizeBack").onclick = () => show("menuPanel");
    $("prizeRefresh").onclick = () => openPrize(true);
    $("lbRefresh").onclick = () => openLeaderboard(S.lbTab);
    $("questBtn").onclick = openQuests;
    $("questBack").onclick = () => show("menuPanel");
    $("questRefresh").onclick = openQuests;
    $("pilotBack").onclick = () => show("menuPanel");
    $("pilotSave").onclick = savePilotName;
    $("signOut").onclick = signOut;
    $("walletBtn").onclick = connectWallet;
    $("chainBtn").onclick = saveOnChain;
    $("pilotInput").addEventListener("keydown", e => { if (e.key === "Enter") savePilotName(); });
    setupFullscreen();
    setupSound();
    placeHero();
    window.addEventListener("resize", () => setTimeout(placeHero, 50));
    // Space or Enter on the home screen plays
    window.addEventListener("keydown", e => {
      if (!$("menuPanel").classList.contains("show") || e.repeat || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.code === "Space" || e.code === "Enter") { e.preventDefault(); play(); }
      else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
        const ids = PILOT_IDS(), i = ids.indexOf(S.pilot);
        pickPilot(ids[(i + (e.code === "ArrowRight" ? 1 : ids.length - 1)) % ids.length]);
      }
    });
    $("hudMenuBtn").onclick = backToMenu;
    $("cardBtn").onclick = openCard;
    $("againBtn").onclick = playAgain;
    $("endHomeBtn").onclick = backToMenu;
    $("endLbBtn").onclick = () => { const t = S.runMode === "prize" ? "prize" : "free"; backToMenu(); openLeaderboard(t); };
    window.addEventListener("keydown", e => {
      if (e.code === "KeyR" && !e.repeat && game.state === "dead" && !document.querySelector(".panel.show") && e.target.tagName !== "INPUT") playAgain();
    });
    // On click (not pointer down), so the tap ends on this screen and can't land on the game over card's buttons below
    $("hsScreen").addEventListener("click", hsContinue);
    window.addEventListener("keydown", e => {
      if (!$("hsScreen").classList.contains("show") || e.repeat) return;
      if (["Space", "Enter", "Escape", "NumpadEnter"].includes(e.code)) { e.preventDefault(); hsContinue(); }
    });
    $("cardClose").onclick = closeCard;
    $("cardSave").onclick = saveCard;
    $("cardShare").onclick = shareCard;
    $("cardX").onclick = shareToX;
    $("cardFmtWide").onclick = () => setCardFormat("wide");
    $("cardFmtSquare").onclick = () => setCardFormat("square");
    window.addEventListener("keydown", e => {
      if (e.key !== "Escape") return;
      if ($("cardPanel").classList.contains("show")) closeCard();
      else if (game.state === "dead" && !document.querySelector(".panel.show")) backToMenu();
    });
    refreshHome();
  }

  // ---------- How to play: five swipeable pages ----------
  let howPage = 0, howBuilt = false;
  const HOW_PAGES = 9;
  function openHow(page) {
    if (!howBuilt) { buildHow(); howBuilt = true; }
    goHow(Number.isInteger(page) ? page : 0, true);
    show("howPanel");
  }
  function goHow(i, instant) {
    howPage = Math.max(0, Math.min(HOW_PAGES - 1, i));
    const track = $("howTrack");
    track.style.transition = instant ? "none" : "";
    track.style.transform = "translateX(" + (-howPage * 100) + "%)";
    $("howStep").textContent = (howPage + 1) + " / " + HOW_PAGES;
    [...$("howDots").children].forEach((d, k) => { d.classList.toggle("on", k === howPage); d.setAttribute("aria-selected", k === howPage); });
    $("howPrev").style.visibility = howPage ? "visible" : "hidden";
    const last = howPage === HOW_PAGES - 1;
    $("howNext").textContent = last ? "PLAY" : "Next";
    $("howNext").classList.toggle("how-play", last);
    [...track.children].forEach((pg, k) => pg.setAttribute("aria-hidden", k !== howPage));
  }
  const canvasImg = (c, cls) => '<img class="' + cls + '" alt="" src="' + c.toDataURL() + '">';
  function keycap(k, wide) { return '<span class="keycap' + (wide ? " wide" : "") + '">' + k + "</span>"; }
  function buildHow() {
    // Page 1: the player's own controls (touch or keyboard and mouse)
    const mouseSvg = '<svg class="how-mouse" viewBox="0 0 40 60" aria-hidden="true"><rect x="3" y="3" width="34" height="54" rx="17"/><path d="M20 3v18M3 21h34"/><rect x="17" y="10" width="6" height="8" rx="3" class="wheel"/></svg>';
    const fingerSvg = '<svg class="how-finger" viewBox="0 0 120 120" aria-hidden="true"><path class="trail" d="M30 90 C 50 70, 70 80, 92 40"/><path class="arrow" d="M84 36 L94 38 L92 48"/><circle class="touch" cx="30" cy="90" r="14"/><circle class="touch-dot" cx="30" cy="90" r="5"/></svg>';
    if (isTouch) {
      $("howControls").innerHTML = '<div class="ctl-touch">' + fingerSvg + "</div>";
      $("howControlsText").innerHTML = "<li><b>Drag anywhere</b> to fly up, down, left and right. Your finger never covers the rocket.</li>" +
        "<li><b>Tap</b> to start a run.</li><li><b>Pause</b> with the button top left. Resume counts down 3, 2, 1 so you can get ready.</li><li>Turn your phone sideways for a bigger view.</li>";
    } else {
      $("howControls").innerHTML = '<div class="ctl-row"><div class="ctl-keys"><div>' + keycap("W") + '</div><div>' + keycap("A") + keycap("S") + keycap("D") +
        '</div></div><span class="ctl-or">or</span><div class="ctl-keys"><div>' + keycap("&uarr;") + '</div><div>' + keycap("&larr;") + keycap("&darr;") + keycap("&rarr;") +
        '</div></div><span class="ctl-or">or</span>' + mouseSvg + "</div>";
      $("howControlsText").innerHTML = "<li><b>Mouse:</b> the rocket follows it. <b>Keys:</b> it stays where you leave it.</li>" +
        "<li>" + keycap("Space", true) + " or click to start. " + keycap("R") + " to play again after a crash.</li>" +
        "<li>" + keycap("F") + " full screen. " + keycap("M") + " sound on or off.</li>" +
        "<li>" + keycap("P") + " or " + keycap("Esc") + " pauses. Resume counts down 3, 2, 1 so you can get ready.</li>";
    }
    // Page 3: the real in-game pickup icons
    const I = root.SkimPickups.icons, P = cfg.game.pickups, TYPES = root.SkimPickups.TYPES;
    const bubble = type => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
      g.drawImage(I.bubbleCanvas(false, TYPES[type].color), 0, 0, 128, 128); g.drawImage(I.iconCanvas(type, false), 12, 12, 104, 104); g.drawImage(I.bubbleCanvas(true), 0, 0, 128, 128); return c; };
    const items = [
      [canvasImg(I.stardustCanvas(), "pk-ic"), "Stardust", "Every " + P.stardustPerLife + " = an extra life (max " + P.maxLives + ")."],
      [canvasImg(I.hornCanvas(), "pk-ic"), "Golden Horn", "Rare. Worth " + P.hornStardust + " Stardust."],
      [canvasImg(bubble("dash"), "pk-ic"), TYPES.dash.name, "x" + P.dashSpeedMult + " speed and smash through anything for " + P.dashSeconds + " s."],
      [canvasImg(bubble("magnet"), "pk-ic"), TYPES.magnet.name, "Pulls in Stardust and Horns for " + P.magnetSeconds + " s."],
      [canvasImg(bubble("slow"), "pk-ic"), TYPES.slow.name, "Slows everything down for " + P.slowSeconds + " s."],
      [canvasImg(bubble("nova"), "pk-ic"), TYPES.nova.name, "Clears every small obstacle on screen."],
      [canvasImg(bubble("radar"), "pk-ic"), TYPES.radar.name, "Outlines obstacles for " + P.radarSeconds + " s. Deep Cosmic Zone only."],
      [canvasImg(bubble("mystery"), "pk-ic"), TYPES.mystery.name, "A random power-up."],
    ];
    $("howPickups").innerHTML = items.map(([ic, n, d]) => '<div class="pk">' + ic + '<div><div class="pk-n">' + esc(n) + '</div><div class="pk-d">' + esc(d) + "</div></div></div>").join("");
    // Page 4: the boost cards, as the pick screen shows them, rarest last
    const B = root.SkimBoosts, order = { common: 0, rare: 1, epic: 2 };
    $("howBoosts").innerHTML = root.SkimSim.CARDS.slice().sort((a, b) => order[a.rarity] - order[b.rarity]).map(c => {
      const k = B.CARDS[c.id];
      return '<div class="pk bk" style="--rc:' + k.glow + '">' + B.icon(c.id, "pk-ic bk-ic") + '<div><div class="pk-n" style="color:' + k.glow + '">' + esc(k.name) +
        ' <span class="bk-r bk-' + c.rarity + '">' + c.rarity + '</span></div><div class="pk-d">' + esc(k.text) + "</div></div></div>";
    }).join("");
    // Page 5: the zones as a path, with their real lengths
    const clockOf = min => { const sec = Math.round(min * 60); return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"); };   // 1.25 min: "1:15"
    const ZC = { outer: "#7a8cff", belt: "#d8a46a", drift: "#3ad0ff", deep: "#b04cff", milky: "#ffd27a" };
    const ZD = { outer: "Open space. A balanced mix to warm up.", belt: "A packed asteroid field, with big rocks.", drift: "Debris that drifts hard sideways.",
      deep: "Darker, and you see less far ahead.", milky: "The finale: everything moves." };
    $("howZones").innerHTML = cfg.game.zones.map((z, k) => '<div class="zn" style="--zc:' + ZC[z.id] + '"><div class="zn-dot">' + (k + 1) + '</div><div class="zn-body"><div class="zn-n">' +
      esc(z.name) + ' <span class="zn-t">' + clockOf(T.zoneMinutes(k)) + '</span></div><div class="zn-d">' + esc(ZD[z.id] || "") + "</div></div></div>").join("");
    // Page 6: pilots are Mystic Yetis
    $("howModes").innerHTML =
      '<div class="md" style="--pc:#9fd8ff"><div class="md-n" style="color:#9fd8ff">MYSTIC YETIS</div><ul>' +
      "<li><b>Connect</b> the wallet that holds your Mystic Yetis. Every Yeti in it shows up on the home screen, kiosk ones too.</li>" +
      "<li><b>Pick one</b> and it rides your rocket, drawn from its own traits: fur, head gear, outfit and all. The 54 one-of-ones each have their own look.</li>" +
      "<li><b>Lots of Yetis?</b> They sit in one row: swipe it, scroll it, or press <b>← →</b>. Your last pick is remembered.</li>" +
      "<li><b>Only the holder</b> can fly a Yeti. Every run checks the wallet; sell or send one and it leaves your list.</li>" +
      "<li>Yetis are read from <b>Sui mainnet</b>, same address, so keep your wallet on Testnet. No Yeti? <b>Lofi</b>, the Lofi Yeti, rides your rocket.</li></ul></div>" +
      '<div class="md" style="--pc:#ffcf4d"><div class="md-n" style="color:#ffcf4d">LOFI BADGE</div><ul>' +
      "<li>Hold <b>LOFI</b> in the same wallet and a badge shows next to your name on the Ranks.</li>" +
      '<li><span class="lofi-badge t-bronze">LOFI Bronze</span> 1,000+</li><li><span class="lofi-badge t-silver">LOFI Silver</span> 100,000+</li>' +
      '<li><span class="lofi-badge t-gold">LOFI Gold</span> 1,000,000+</li><li><span class="lofi-badge t-whale">LOFI Whale</span> 10,000,000+</li></ul></div>' +
      '<div class="md" style="--pc:#c9a7ff"><div class="md-n" style="color:#c9a7ff">TWO MODES</div><ul>' +
      "<li><b>Cruise:</b> open to everyone, with the Lofi Yeti in the seat. Quests, badges, your streak and banked streak lives. Only runs flown by your own Mystic Yeti go on the Ranks. On the Cruise weekly board and the all-time Ranks.</li>" +
      "<li><b>Cup:</b> the weekly LOFI Cup, for <b>Mystic Yeti holders</b> (you fly one of your Yetis). Each run has a small <b>LOFI</b> entry fee on Sui mainnet. Plain runs: no streak lives, no quests. Your best single run counts.</li>" +
      "<li>The <b>top 10</b> of the Cup board share the week's prize: 30 · 20 · 12 · 8 · 6 · 6 · 5 · 5 · 4 · 4%.</li>" +
      "<li>Pick the mode above <b>PLAY</b>. <b>Ranks</b> has a tab for each weekly board; <b>Prize</b> shows the prize and who's winning.</li></ul></div>";
    // Page 7: a sample streak, 4 days in, with the day-6 reward ahead
    $("howStreak").innerHTML = '<div class="hs-top">' + bigFlame(4, false) + '<div class="qs-big">4<span>DAY STREAK</span></div></div>' +
      '<div class="road">' + [4, 5, 6].map(d => '<div class="rd' + (d === 4 ? " lit" : "") + (d === 5 ? " today" : "") + (d === 6 ? " reward" : "") + '">' +
        (d === 6 ? '<div class="rd-gift">' + G(HEART) + "<b>+" + Q.streakLives(6) + "</b></div>" : G(Q.GLYPH_PATHS.flame)) + '<span class="rd-d">' + (d === 5 ? "TODAY" : "DAY " + d) + "</span></div>").join("") + "</div>";
    // Page 8: Sui in three pictures: connect, play, save on-chain
    $("howLog").innerHTML = '<div class="hw hw-sm"><div class="hw-b">1<span>You fly</span></div><i>›</i><div class="hw-b">2<span>Server replays</span></div><i>›</i><div class="hw-b">3<span>Replay on Walrus</span></div><i>›</i><div class="hw-b">4<span>Recorded on Sui</span></div></div>';
    // The live run log on the explorer, once the server says it's on
    getConf().then(c => {
      if (c && c.runLog) { const a = $("howRunLog"); a.href = (c.explorer || "https://suiscan.xyz/testnet") + "/object/" + c.runLog.object; a.style.display = ""; }
      if (c && c.cupLog) { $("howCupLog").href = (c.cupLog.explorer || "https://suiscan.xyz/mainnet") + "/object/" + c.cupLog.object; $("howCupLogLi").style.display = ""; }
    }).catch(() => null);
    $("howChain").innerHTML = '<div class="hw"><div class="hw-b">1<span>Connect wallet</span></div><i>›</i><div class="hw-b">2<span>Fly a run</span></div><i>›</i><div class="hw-b">3<span>Save on-chain</span></div></div>';
    // Dots, buttons, keys and swipe
    $("howDots").innerHTML = Array.from({ length: HOW_PAGES }, (_, k) => '<button class="how-dot" role="tab" aria-label="Page ' + (k + 1) + '"></button>').join("");
    [...$("howDots").children].forEach((d, k) => { d.onclick = () => goHow(k); });
    $("howPrev").onclick = () => goHow(howPage - 1);
    $("howNext").onclick = () => { if (howPage < HOW_PAGES - 1) goHow(howPage + 1); else { show("menuPanel"); play(); } };
    window.addEventListener("keydown", e => {
      if (!$("howPanel").classList.contains("show")) return;
      if (e.key === "ArrowRight") goHow(howPage + 1);
      else if (e.key === "ArrowLeft") goHow(howPage - 1);
      else if (e.key === "Escape") show("menuPanel");
    });
    let sx = null;
    $("howViewport").addEventListener("pointerdown", e => { sx = e.clientX; });
    $("howViewport").addEventListener("pointerup", e => {
      if (sx == null) return;
      const dx = e.clientX - sx; sx = null;
      if (Math.abs(dx) > 50) goHow(howPage + (dx < 0 ? 1 : -1));
    });
  }

  // ---------- Sound: speaker buttons open the sound panel (music / sound effects), M key, button clicks ----------
  function setupSound() {
    const A = root.SkimAudio, panel = $("soundPanel");
    if (!A) { ["muteBtn", "hudMuteBtn"].forEach(id => { $(id).style.display = "none"; }); return; }
    let anchor = null;
    const sync = () => {
      document.body.classList.toggle("muted", A.isMuted());
      $("musicTgl").setAttribute("aria-checked", A.musicOn() ? "true" : "false");
      $("sfxTgl").setAttribute("aria-checked", A.sfxOn() ? "true" : "false");
      const t = A.isMuted() ? "Sound off" : !A.musicOn() ? "Music off" : !A.sfxOn() ? "Sound effects off" : "Sound on";
      ["muteBtn", "hudMuteBtn"].forEach(id => { $(id).title = t + " (M)"; });
    };
    const close = () => { panel.classList.remove("show"); anchor = null; };
    const open = btn => {
      anchor = btn; panel.classList.add("show");
      const r = btn.getBoundingClientRect(), w = panel.offsetWidth;
      panel.style.top = Math.round(r.bottom + 8) + "px";
      panel.style.left = Math.round(Math.max(8, Math.min(innerWidth - w - 8, r.right - w))) + "px";
    };
    const onBtn = e => { A.unlock(); if (anchor === e.currentTarget) close(); else open(e.currentTarget); };
    $("muteBtn").onclick = onBtn;
    $("hudMuteBtn").onclick = onBtn;
    $("musicTgl").onclick = () => { A.unlock(); A.setMusic(!A.musicOn()); sync(); };
    $("sfxTgl").onclick = () => { A.unlock(); A.setSfx(!A.sfxOn()); sync(); };
    // Click outside closes the panel; Esc closes it without leaving the screen; any other key (like Space to fly) closes it too
    document.addEventListener("pointerdown", e => { if (anchor && !panel.contains(e.target) && !e.target.closest(".mute-btn")) close(); });
    window.addEventListener("keydown", e => {
      if (!anchor || e.code === "KeyM") return;
      close();
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    window.addEventListener("resize", close);
    // M switches all sound off, or back on
    const toggleAll = () => { A.unlock(); A.setMuted(!A.isMuted()); sync(); if (!A.isMuted()) A.play("click"); };
    window.addEventListener("keydown", e => { if (e.code === "KeyM" && !e.repeat && !/INPUT|TEXTAREA/.test(e.target.tagName)) toggleAll(); });
    // A soft click on menu buttons (not while flying, and not the speaker buttons themselves)
    document.addEventListener("click", e => {
      const b = e.target.closest && e.target.closest("button");
      if (b && !b.classList.contains("mute-btn") && !document.body.classList.contains("flying")) A.play("click");
    });
    sync();
  }

  // ---------- Full screen (button, HUD button, F key) ----------
  function setupFullscreen() {
    const el = document.documentElement;
    const supported = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
    const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const toggle = () => {
      try {
        const r = isFull()
          ? (document.exitFullscreen || document.webkitExitFullscreen).call(document)
          : (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
        if (r && r.catch) r.catch(() => {});
      } catch (e) {}
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    };
    const sync = () => {
      document.body.classList.toggle("is-fullscreen", isFull());
      const label = isFull() ? "Exit full screen" : "Full screen";
      document.querySelectorAll(".fs-label").forEach(l => { l.textContent = label; });
      document.querySelectorAll(".fs-btn").forEach(b => { b.title = label + " (F)"; });
    };
    ["fsBtn", "hudFsBtn"].forEach(id => {
      $(id).classList.toggle("unsupported", !supported);
      $(id).onclick = toggle;
    });
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    window.addEventListener("keydown", e => {
      if (!supported || e.repeat || e.code !== "KeyF" || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      toggle();
    });
    sync();
  }

  // ---------- Home screen: the three pilots ----------
  const dataUrl = c => c.toDataURL();
  function buildPilotPicker() {
    const box = $("pilotPick");
    box.innerHTML = "";
    // The wallet's Mystic Yetis, each a pilot of its own: one row that scrolls sideways, however many there are
    const list = S.yetis.slice().sort((a, b) => a.number - b.number), n = list.length;
    $("pilotCount").textContent = n > 1 ? "MY YETIS · " + n + (n > 4 ? " · scroll ›" : "") : "";
    $("pilotCount").style.display = n > 1 ? "" : "none";
    box.style.display = n ? "" : "none";
    list.forEach(y => {
      const b = document.createElement("button");
      b.className = "pilot-card yeti" + (y.demo ? " demo" : ""); b.dataset.pilot = y.pilot; b.setAttribute("role", "radio");
      b.style.setProperty("--pc", YETI_COLOR);
      b.title = (y.demo ? y.name + " · showcase: a test flight, not ranked" : y.name + " · only you can fly it");
      b.innerHTML = '<img alt="" loading="lazy" src="' + esc(yetiImageUrl(y.number)) + '"><span class="pn">#' + y.number + "</span>";
      b.onclick = () => pickPilot(y.pilot);
      box.appendChild(b);
    });
  }
  async function pickPilot(id) {
    if (!PILOT_IDS().includes(id)) return;
    const n = yetiNum(id);
    if (n && !views[id]) {
      // The art is only the look: if it doesn't load, the Yeti still takes the seat (and its runs still count for it),
      // drawn as Lofi for now. The art is tried again next time it's picked.
      try { await loadYeti(n); } catch (e) { flashChip("Yeti art didn't load", e.message); }
      if (!PILOT_IDS().includes(id)) return;
    }
    S.pilot = id;
    store.set(PILOT_KEY, id);
    applyPilot();
    refreshHome();
  }
  // Puts the chosen pilot and its rocket on the home screen (and in the next run)
  function applyPilot() {
    const v = pilotViews(S.pilot);
    game.configure({ riderCanvas: v.front, riderPoses: { side: v.side, back: v.back }, look: Looks.forPilot(S.pilot) });
  }
  function refreshHome() {
    const p = pilotInfo(S.pilot);
    document.querySelectorAll(".pilot-card").forEach(el => {
      const on = el.dataset.pilot === S.pilot;
      el.classList.toggle("on", on); el.setAttribute("aria-checked", on ? "true" : "false");
      // keep the chosen Yeti in sight in the scrolling row (without scrolling the page)
      if (on) { const box = el.parentElement; if (box.scrollWidth > box.clientWidth) box.scrollTo({ left: el.offsetLeft - box.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: "smooth" }); }
    });
    $("pilotBlurb").innerHTML = "<b>" + esc(p.name) + "</b> &middot; " + esc(p.tagline);
    $("yetiEdge").innerHTML = edgeHtml(S.pilot);
    $("playBtn").style.setProperty("--pc", pilotColor(p.id));
    $("bestLabel").textContent = "BEST";
    $("bestLv").textContent = "";
    $("bestValue").textContent = readNum(BEST_KEY) > 0 ? readNum(BEST_KEY).toLocaleString() + " pts" : "—";
    if (!S.connecting && !S.chipFlash) $("pilotChipText").textContent = S.name || (S.token ? "Set pilot name" : "Connect");
    $("pilotChip").classList.toggle("signin", !S.token);
    $("pilotDot").classList.toggle("on", !!S.name);
    $("keyHint").textContent = (S.token || S.guest ? "SPACE to play" : "SPACE to connect & play") + "  ·  ← → pilot  ·  F full screen";
    document.querySelector("#playBtn .play-label").textContent = S.token ? "PLAY" : "CONNECT & PLAY";
    $("playBtn").classList.toggle("needs-wallet", !S.token);
    renderMode();
    placeHero();
  }
  // ---------- A Mystic Yeti's edge: its lifetime rank, its trait perks (Cruise only) and the trait of the week ----------
  const distTxt = m => (m >= 1000 ? (m / 1000).toFixed(m >= 100000 ? 0 : 1) + " km" : (m || 0) + " m");
  const yetiOf = id => fleet().find(y => y.pilot === id) || null;
  const lifePoints = life => (Number.isFinite(life.points) ? life.points : Perks.rankPoints(life));
  const rankChip = life => {
    const pts = lifePoints(life), r = Perks.rankOf(pts), R = Perks.RANKS[r];
    const how = Perks.POINTS.map(p => p.text).join(", ");
    return '<span class="ye-rank r' + Math.floor(r / 5) + '" title="Lifetime role ' + (r + 1) + ' of 35, kept with the Yeti NFT on Sui: it goes to the new holder if the Yeti is sold. Rank points: ' + esc(how) + '">' +
      esc(R.name.toUpperCase()) + " <small>" + pts.toLocaleString() + " pts</small></span>";
  };
  const twList = () => (S.tw ? (S.tw.traits || [S.tw]).map(t => ({ type: t.type, value: t.value })) : []);
  function edgeHtml(id) {
    const y = yetiNum(id) ? yetiOf(id) : null;
    const tws = twList();
    let h = "";
    if (y && y.life && !y.demo) h += rankChip(y.life);
    if (S.gameMode === "prize") return h + (y ? '<span class="ye-note">Cup: no perks, every Yeti flies the same</span>' : "");
    if (y) {
      const perks = y.perks || Perks.perksOf(y.traits);
      h += perks.map(k => { const P = Perks.PERKS[k]; return P ? '<span class="ye-perk" title="' + esc(P.text + " (Cruise)") + '"><i>' + P.icon + "</i>" + esc(P.name) + "</span>" : ""; }).join("");
      const got = Perks.weeklyMatch(y.traits, tws);
      if (got) return h + '<span class="ye-tw" title="This Yeti has one of this week\'s 5 traits: double boost XP in Cruise until Monday 00:00 UTC">★ ' + esc(Perks.label(got)) + " · trait of the week · 2x XP</span>";
    }
    if (tws.length) h += '<span class="ye-tw off" title="Yetis with any of these traits earn double boost XP in Cruise until Monday 00:00 UTC. A new 5 every Monday.">★ This week, 2x XP: ' + esc(tws.map(t => Perks.label(t)).join(" · ")) + "</span>";
    return h;
  }
  // On tall screens, place the home screen rocket in the gap between PLAY and the bottom buttons
  // Wide screens without much height (a laptop browser with its tabs and address bar): keep the whole home column
  // between the top chips and the bottom buttons, shrinking it a little if it still doesn't fit
  function fitHome() {
    const main = document.querySelector(".home-main"), bar = document.querySelector(".home-bottom");
    main.style.top = main.style.transform = main.style.transformOrigin = "";
    if (innerWidth < innerHeight || innerHeight <= 500 || !main.offsetHeight) return;
    const top = 64, bottom = bar.getBoundingClientRect().top - 12, room = bottom - top, h = main.offsetHeight;
    if (h <= room && main.getBoundingClientRect().top >= top && main.getBoundingClientRect().bottom <= bottom) return;
    const scale = Math.min(1, room / h);
    main.style.top = (top + room / 2) + "px";
    main.style.transformOrigin = "left center";
    main.style.transform = "translateY(-50%) scale(" + scale.toFixed(3) + ")";
  }
  function placeHero() {
    fitHome();
    if (!game || innerWidth >= innerHeight) { game && game.setHeroScreenY(null); return; }
    const top = Math.max(...["playBtn", "altPlay", "playNote", "keyHint"].map(id => { const r = $(id).getBoundingClientRect(); return r.height ? r.bottom : 0; })), bottom = document.querySelector(".home-bottom").getBoundingClientRect().top;
    game.setHeroScreenY(bottom > top ? ((top + bottom) / 2) / innerHeight : null);
  }

  // ---------- Cruise (free) and Cup (paid entry) modes ----------
  // Free: quests, the streak and banked lives, on the Free weekly board and the all-time Ranks. Prize: each run costs a
  // small LOFI fee on Sui mainnet (it goes into this week's prize); plain runs, on the Prize weekly board, whose top 10
  // share the prize.
  function setMode(m) {
    S.gameMode = m === "prize" ? "prize" : "free";
    store.set(MODE_KEY, S.gameMode);
    if (S.gameMode === "prize") loadPrizeInfo();
    refreshHome();
  }
  const prizeFee = () => (S.prize && S.prize.enabled ? units(S.prize.runFee, S.prize.decimals) + " " + S.prize.symbol : "");
  function renderMode() {
    const prize = S.gameMode === "prize", P = S.prize, ready = !!(P && P.enabled && P.open);
    document.querySelectorAll("#modeSwitch .mode-opt").forEach(b => {
      const on = b.dataset.mode === S.gameMode;
      b.classList.toggle("on", on); b.setAttribute("aria-checked", on ? "true" : "false");
    });
    $("modePrizeSub").textContent = ready ? units(P.plan.total, P.decimals) + " " + P.symbol + " this week" : P && !P.enabled ? "Coming soon" : "Weekly LOFI prize";
    $("playBtn").classList.toggle("prize", prize);
    const pay = prize && readPay();
    // The Cup isn't taking entries (not set up yet, or no run fee): the button fades and the practice link is the way in
    // A connected wallet with no Mystic Yeti: Space Surf is for holders, so PLAY (Cruise and Cup) is faded and off
    const locked = noYeti(), closed = !locked && cupClosed();
    $("playBtn").classList.toggle("closed", closed || locked);
    $("playBtn").setAttribute("aria-disabled", closed || locked ? "true" : "false");
    $("playBtn").disabled = locked;
    $("playSub").textContent = locked ? "Mystic Yeti holders only" : closed ? (!P.enabled ? "coming soon" : P.waiting === "deposit" ? "awaiting prize deposit" : "closed") : !prize || !S.token ? "" : !ready ? "" : pay ? "paid run ready" : prizeFee() + " per run";
    if (prize && (S.token || closed || locked)) document.querySelector("#playBtn .play-label").textContent = S.buying ? "CHECK YOUR WALLET" : "ENTER CUP";
    const alt = $("altPlay");
    alt.textContent = prize ? (S.token ? "Free practice run (no prize)" : "No wallet? Try a free Cup practice run")
      : S.token ? "" : S.guest ? "Playing as guest · connect a wallet to get ranked" : "No wallet? Play as guest";
    if (locked) alt.textContent = "";
    alt.style.display = alt.textContent ? "" : "none";
    if (!S.token && S.guest && !prize) document.querySelector("#playBtn .play-label").textContent = "PLAY";
    const expired = S.signInExpired && !S.token;   // shown until the wallet connects again
    $("playNote").textContent = expired ? "Your sign-in expired (they last 30 days). Connect your wallet again: it's free."
      : locked ? "No Mystic Yeti in this wallet. Space Surf is for Mystic Yeti holders." : !prize ? "" : P && !P.enabled ? "The Cup opens soon: a weekly LOFI prize for the best runs."
      : P && !P.open ? (P.waiting === "deposit" ? "The Cup opens once its prize pool is funded." : "The Cup is closed right now.") : "Best single run this week wins · top 10 share the prize";
    $("playNote").classList.toggle("warn", locked || expired);
  }
  async function loadPrizeInfo(fresh) {
    try { S.prize = await apiCall("/prize" + (fresh ? "?fresh=1" : ""), null, S.token); }
    catch (e) { if (!S.prize) S.prize = null; }
    if ($("menuPanel").classList.contains("show")) refreshHome();
    return S.prize;
  }
  // A paid run that hasn't flown yet (the wallet paid, then the page closed or the server was busy): flown next, free
  function readPay() {
    try { const v = JSON.parse(store.get(PAY_KEY) || "null"); return v && v.address === S.address && v.digest ? v : null; } catch (e) { return null; }
  }
  function clearPay() { store.del(PAY_KEY); S.prizePay = null; }
  // Pays one run's fee from the wallet (or picks up an unflown paid run); resolves to the payment's digest
  async function buyPrizeRun(say) {
    const old = readPay();
    if (old) return old.digest;
    const P = await loadPrizeInfo(true);
    if (!P || !P.enabled) throw new Error("The Cup isn't open yet");
    if (!P.open) throw new Error(P.waiting === "deposit" ? "The Cup opens once its prize pool is funded" : "The Cup is closed right now");
    say("Approve " + prizeFee() + " in your wallet (Sui mainnet)...");
    const r = await root.SkimWallet.prizeBuyRun(P, S.address, P.runFee);
    store.set(PAY_KEY, JSON.stringify({ digest: r.digest, address: S.address, week: P.week, at: Date.now() }));
    return r.digest;
  }
  async function playPrize() {
    if (S.buying) return;
    if (!S.name) { openPilotName(); return; }
    // A Cup run is flown by one of your own Yetis: if Lofi is in the seat, your first Yeti takes over
    if (!S.yetis.some(y => y.pilot === S.pilot)) { const mine = S.yetis.slice().sort((a, b) => a.number - b.number)[0]; if (mine) await pickPilot(mine.pilot); }
    const note = $("playNote");
    // Never take the entry fee for a run that can't count (the Yetis couldn't be read: no Yeti in the seat)
    if (!S.yetis.some(y => y.pilot === S.pilot)) {
      note.textContent = "Couldn't check your Mystic Yetis just now. Try again in a moment."; note.classList.add("warn");
      S.holderLoaded = false; setTimeout(() => note.classList.remove("warn"), 4000);
      return;
    }
    S.buying = true; refreshHome();
    try {
      const digest = await buyPrizeRun(t => { note.textContent = t; });
      S.buying = false;
      if (!$("menuPanel").classList.contains("show")) return;
      S.runMode = "prize"; S.cupPractice = false; S.prizePay = digest; S.mode = "play";
      applyPilot();
      show(null);
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      game.toReady();
    } catch (e) {
      S.buying = false; refreshHome();
      note.textContent = e.message; note.classList.add("warn");
      setTimeout(() => note.classList.remove("warn"), 4000);
    }
  }
  // PLAY AGAIN after a Prize run: the next run's fee first
  async function againPrize() {
    if (S.buying) return;
    S.buying = true;
    try {
      const digest = await buyPrizeRun(t => goStatus([t, "wait"]));
      S.buying = false;
      if (game.state !== "dead") return;
      closeCard(); showEndBar(false);
      S.prizePay = digest; S.autoStart = true;
      game.toReady();
    } catch (e) { S.buying = false; goStatus([e.message, "warn"]); }
  }
  // A Prize run takes off only once the server has checked its payment (a tap retries the check)
  // A ranked run (Cruise or Cup) takes off once the server has sent its seed: tapping before that queues the take-off
  function canStart() {
    if (S.runId) return true;
    if (S.sessionPending) { S.autoStart = true; return false; }
    if (S.runMode !== "prize" || S.cupPractice) return true;
    if (S.prizePay) requestSession();
    return false;
  }

  // No wallet needed to try everything: guest runs (quests, streak and lives on this device, not ranked) and free
  // Cup practice runs (the Cup's rules, no entry fee, not counted)
  function playGuest() { if (noYeti()) return; S.guest = true; play(); }
  function practiceCup() {
    if (noYeti()) return;
    S.runMode = "prize"; S.cupPractice = true; S.prizePay = null; S.mode = "play";
    applyPilot();
    show(null);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    game.toReady();
  }
  function altPlay() {
    if (noYeti()) return;
    if (S.gameMode === "prize") { practiceCup(); return; }
    if (S.token) return;
    if (S.guest) connectWallet(); else playGuest();
  }

  // A short guided tour for judges and first-time visitors: open the game with ?judge (or #judge)
  function setupTour() {
    const card = $("tourCard");
    const close = () => { card.classList.remove("show"); };
    const go = (fn) => () => { close(); S.touring = true; fn(); };
    $("tourClose").onclick = close;
    $("tourGuest").onclick = go(() => { setMode("free"); pickPilot("rocket"); playGuest(); });
    $("tourYeti").onclick = go(async () => {   // a one-off test flight on a one-of-one showcase Yeti (back to Lofi after)
      setMode("free");
      const one = SHOWCASE.find(y => y.traits["Mystic Yeti"]) || SHOWCASE[0];
      if (one && !S.yetis.length) { S.trial = one.pilot; await pickPilot(one.pilot); }
      if (S.token) play(); else playGuest();
    });
    $("tourCup").onclick = go(() => { setMode("prize"); practiceCup(); });
    $("tourQuests").onclick = go(() => openQuests());
    $("tourRanks").onclick = go(() => openLeaderboard("free"));
    $("tourPrize").onclick = go(() => openPrize());
    $("tourHow").onclick = go(() => openHow());
    $("tourYetiEdge").onclick = go(() => { openHow(5); setTimeout(() => $("howYetiEdge").scrollIntoView({ block: "start", behavior: "smooth" }), 450); });   // How to play, page 6: Your Yeti (perks, traits of the week, roles)
    S.showTourTw = () => { const t = twList(); $("tourTw").textContent = t.length ? "★ This week, 2x XP: " + t.map(x => Perks.label(x)).join(" · ") : ""; };
    S.showTourTw();
    $("tourBtn").onclick = () => card.classList.add("show");
    // The tour pops up as soon as the game loads, for anyone who isn't flying their own Yeti yet (judges, visitors,
    // a wallet with no Yeti). A Yeti holder signing in doesn't need it (the Tour button still opens it).
    if (!S.token || /[?&#](judge|demo|tour)\b/i.test(location.search + location.hash)) card.classList.add("show");
    S.onHolder = () => { if (S.yetis.length && !/[?&#](judge|demo|tour)\b/i.test(location.search + location.hash)) close(); else if (!S.yetis.length) card.classList.add("show"); };
  }

  // ---------- A run ----------
  // Cup mode while the Cup takes no entries (an unflown paid run can still fly)
  const cupClosed = () => S.gameMode === "prize" && !!S.prize && !(S.prize.enabled && S.prize.open) && !readPay();
  // Space Surf is for Mystic Yeti holders: a connected wallet that holds none can't play (Cruise or Cup)
  // (the tour's test flights still work for everyone: they're never ranked)
  const noYeti = () => !!S.token && !!S.holderLoaded && !S.yetis.length && !readPay() && !S.touring;
  async function play() {
    if (noYeti()) return;
    if (S.token && !S.holderLoaded && !S.touring) { if (S.waitingHolder) return; S.waitingHolder = true; let ok; try { ok = await holderReady(); } finally { S.waitingHolder = false; } if (!ok) return; }
    if (S.gameMode === "prize" && cupClosed()) {   // a faded ENTER CUP: say why, and point at the free practice run
      const note = $("playNote");
      note.textContent = (!S.prize.enabled ? "The Cup opens soon." : S.prize.waiting === "deposit" ? "The Cup opens once its prize pool is funded." : "The Cup is closed right now.") + " Try a free practice run below.";
      note.classList.add("warn"); placeHero();
      setTimeout(() => { note.classList.remove("warn"); placeHero(); }, 4000);
      return;
    }
    // Every run is saved on-chain, so a wallet is connected first (PLAY connects, then flies)
    if (!S.token && !S.guest) { connectWallet().then(() => { if (S.token && $("menuPanel").classList.contains("show")) play(); }); return; }
    if (S.gameMode === "prize") { if (S.token) playPrize(); else practiceCup(); return; }
    S.runMode = "free"; S.cupPractice = false;
    S.prizePay = null;
    S.mode = "play";
    applyPilot();
    show(null);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    game.toReady();
  }
  function backToMenu() {
    showEndBar(false);
    S.touring = false;
    S.autoStart = false;
    closeCard();
    S.sessionReq++;
    S.mode = null;
    setFlying(false);
    game.toMenu();
    // A tour test flight is over: the showcase Yeti leaves, Lofi (or your own Yeti) is back in the seat
    if (S.trial) { const was = S.trial; S.trial = null; if (S.pilot === was) { S.pilot = "rocket"; store.set(PILOT_KEY, "rocket"); applyPilot(); } buildPilotPicker(); refreshHome(); }
    show("menuPanel");
  }
  function setFlying(on) {
    document.body.classList.toggle("flying", on);
    $("hudMenuBtn").style.display = on ? "none" : "block";
    $("hudFsBtn").style.display = on ? "none" : "";
  }

  function onReady() {
    S.bankLives = S.runMode !== "free" ? 0 : Demo.lives();   // Cup runs are plain: no banked streak lives
    game.configure({ bestToBeat: readNum(BEST_KEY), bankLives: S.bankLives });
    showEndBar(false);
    closeCard();
    setFlying(false);
    renderReady();
    requestSession();
    stopReveal();
    S.quests = Demo.view();
    renderQuestStrip();
  }
  function renderReady() {
    const p = pilotInfo(S.pilot);
    const prize = S.runMode === "prize";
    setMsg((prize ? (S.cupPractice ? "CUP PRACTICE, " : "CUP RUN, ") : "READY, ") + p.name, [
      prize ? [S.cupPractice ? "Same rules as the Cup: no streak lives, no quests. Free, recorded on Sui, not counted for the prize" : "The Cup: your best run this week counts for the LOFI prize. No streak lives, no quests", "good"]
        : "Best score on this device: " + readNum(BEST_KEY).toLocaleString() + " pts",
      S.bankLives ? ["Streak lives: " + S.bankLives + " banked. Used after your Stardust lives run out", "good"] : "",
      S.runStatus.text ? [S.runStatus.text, S.runStatus.kind] : "",
      controlsText(),
      portraitTip(),
      startText(),
    ]);
  }

  // A run with a pilot name is registered with the Ranks before take-off. Without a name the run is just for you.
  async function requestSession() {
    S.runId = null;
    const req = ++S.sessionReq;
    const unranked = S.runMode === "prize" && S.cupPractice ? "Cup practice: the Cup's rules, free, not counted for the prize"
      : !S.token ? "Guest run: everything works, it just isn't ranked. Connect a Sui wallet to join the Ranks"
      : isDemo(S.pilot) ? "Showcase Yeti: a test flight, not on the Ranks"
      : !yetiNum(S.pilot) ? (S.yetis.length ? "Flying with Lofi: not ranked. Pick one of your Mystic Yetis to get on the Ranks"
        : "Lofi run: not ranked. The Ranks are for Mystic Yeti holders")
      : !S.name ? "Not on the Ranks: set a pilot name (top right on the home screen) to get ranked"
      : isDemo(S.pilot) ? "Showcase Yeti: a test flight, not on the Ranks. Fly with Lofi or your own Yeti to rank" : "";
    if (unranked) {
      S.runStatus = { text: unranked, kind: "" };
      renderReady();
      requestDemo(req);
      autoStartIfWaiting();
      return;
    }
    const prize = S.runMode === "prize";
    S.runStatus = { text: prize ? "Checking your run fee on Sui mainnet..." : "Checking in with the Ranks...", kind: "" };
    renderReady();
    const call = apiCall("/run/start", Object.assign({ pilot: S.pilot, rules: RULES }, prize ? { mode: "prize", payment: S.prizePay } : {}), S.token);
    S.sessionWait = { req, promise: call.then(r => r.runId, () => null) };
    S.sessionPending = true;
    try {
      const r = await call;
      if (req !== S.sessionReq) return;
      if (S.startedReq !== req) {
        S.runId = r.runId;
        // The replay referee: this run's world comes from the server's seed, with the streak lives the server counts
        if (r.seed && game.state === "ready") { S.bankLives = r.bankLives || 0; game.configure({ seed: r.seed, bankLives: S.bankLives, perks: r.perks || [], xpMul: r.xpMul || 1 }); }
      }
      const edge = (r.perks || []).map(k => Perks.PERKS[k] && Perks.PERKS[k].name).filter(Boolean).concat(r.xpMul === 2 ? ["2x XP: trait of the week"] : []);
      S.runStatus = { text: (prize ? "Entered. This run counts for this week's Cup as " + S.name : "This run counts for the Ranks as " + S.name) + (edge.length ? " · " + edge.join(" · ") : ""), kind: "good" };
    } catch (e) {
      if (req !== S.sessionReq) return;
      if (e.status === 401) { S.token = null; store.del(TOKEN_KEY); }
      if (prize && e.status === 409 && /already flown/i.test(e.message)) clearPay();
      // A paid run doesn't take off without its session: tapping asks again (canStart)
      S.runStatus = prize ? { text: e.message + (e.status === 409 ? ". Go Home to buy a new run" : ". Tap to try again"), kind: "warn" }
        : { text: "This run won't be on the Ranks (" + e.message + ")", kind: "warn" };
    } finally { if (req === S.sessionReq) S.sessionPending = false; }
    if (game.state === "ready") renderReady();
    autoStartIfWaiting();
  }

  // Unranked runs (guests and judges with no wallet, the tour, Cup practice, test flights) are still flown from a
  // server seed when the run log is on: the server replays them and records them on Sui as demo runs (not ranked),
  // so anyone can see a run land on-chain. Take-off waits for the seed at most 2 s; without it the run just flies.
  async function requestDemo(req) {
    S.demoId = null;
    // Pending from the very start (before the config is even read), so Play again can't take off without the seed
    S.sessionPending = true;
    // Asked at once (no config round trip first): with the run log off the server just answers runId: null
    try {
      const r = await Promise.race([apiCall("/run/demo", { pilot: S.pilot, bankLives: S.bankLives || 0, mode: S.runMode, rules: RULES }, S.token),
        new Promise(res => setTimeout(() => res(null), 2000))]);
      if (req === S.sessionReq && r && r.runId && game.state === "ready" && S.startedReq !== req) {
        game.configure({ seed: r.seed, bankLives: r.bankLives, perks: r.perks || [], xpMul: r.xpMul || 1 });
        S.demoId = r.runId;
      }
    } catch (e) { /* the run flies anyway, just not recorded */ }
    finally { if (req === S.sessionReq) { S.sessionPending = false; autoStartIfWaiting(); } }
  }

  function onStart() {
    setFlying(true);
    showEndBar(false);
    S.autoStart = false;
    $("cardBtn").style.display = "none";
    $("chainBtn").style.display = "none";
    S.chainTicket = null;
    S.lastRun = null;
    $("msg").style.display = "none";
    S.runCounter++;
    // The run's Ranks session. On a phone the player often taps to fly before the server has answered;
    // then the run waits for that answer (activeWait) and submits with it at the end, instead of being lost.
    S.activeRunId = S.runId;
    S.activeDemo = S.demoId; S.demoId = null;
    S.activeWait = !S.runId && S.sessionWait && S.sessionWait.req === S.sessionReq ? S.sessionWait.promise : null;
    S.startedReq = S.sessionReq;
    S.runId = null;
    // Tell the server the rocket took off (the run time counts from here)
    if (S.activeRunId || S.activeWait) runSession().then(id => (id ? apiCall("/run/fly", { runId: id }, S.token) : null)).catch(() => null);
    stopReveal();
    renderQuestStrip();
    if (S.runMode === "free") startLiveQuests();
  }
  // The run's session id: known at the start, or still on its way from the server (the run waits for it)
  function runSession() {
    return S.activeRunId ? Promise.resolve(S.activeRunId) : (S.activeWait || Promise.resolve(null));
  }

  function onEnd(result) {
    setFlying(false);
    clearInterval(liveTimer);
    $("questToast").classList.remove("show");
    rememberRun(result);
    const prevBest = readNum(BEST_KEY), value = result.score;
    store.set(BEST_KEY, String(Math.max(prevBest, value)));
    gameOver(result, value, prevBest);
    const prize = S.runMode === "prize";
    $("againLabel").textContent = prize && !S.cupPractice ? "AGAIN · " + (prizeFee() || "PAID") : "PLAY AGAIN";
    // Quests, badges, the streak and streak lives: Cruise only, kept on this device
    if (S.runMode !== "free") goNotes([]);
    else {
      const q = Demo.finish(result);
      if (q.badges.length) revealBadges(q.badges);
      if (q.livesEarned) revealBadges([{ lives: q.livesEarned, day: q.streakDay }]);
      S.quests = Demo.view();
      goNotes(questLines(q));
    }
    renderGoQuests();
    renderQuestStrip();
    const run = S.runCounter;
    const live = () => run === S.runCounter && game.state === "dead";
    if (!S.activeRunId && !S.activeWait) {
      goStatus([S.runMode === "prize" && S.cupPractice ? "Cup practice: not counted for the prize. Enter the Cup to play for it"
        : !S.token ? "Guest run: not ranked. Connect a Sui wallet on the home screen to join the Ranks"
        : isDemo(S.pilot) ? "Showcase Yeti: test flights aren't ranked"
        : !yetiNum(S.pilot) ? (S.yetis.length ? "Flying with Lofi: not ranked. Pick one of your Yetis to get on the Ranks" : "Lofi run: not ranked. The Ranks are for Mystic Yeti holders")
        : isDemo(S.pilot) ? "Showcase Yeti: test flights aren't ranked"
        : S.name ? "Not on the Ranks: this run wasn't registered" : "Not ranked: set a pilot name on the home screen to join the Ranks", ""]);
      // A demo run: replayed by the server and recorded on Sui all the same
      const demoId = S.activeDemo;
      if (demoId) packPath(result.path).then(p => apiCall("/run/finish", { runId: demoId, path: p.data, z: p.z, meters: result.meters }, null))
        .then(r => { if (live() && r.status === "validated") { trackOnchain(r.onchain); showTrialRole(result); } }).catch(() => null);
      showTrialRole(result);
      return;
    }
    goStatus(["Sending to the Ranks...", "wait"]); showYetiLife(null);
    let sending = null;
    runSession()
      .then(runId => {
        if (!runId) throw new Error("this run was not registered with the Ranks");
        // The rocket's recorded path goes with the result: the server replays it and keeps its own numbers
        return packPath(result.path).then(p => {
          sending = { body: { runId, path: p.data, z: p.z, meters: result.meters, durationMs: result.durationMs, nearMisses: result.nearMisses || 0 },
            token: S.token, mode: S.runMode, at: Date.now(), card: run };
          return apiCall("/run/finish", sending.body, S.token);
        });
      })
      .then(r => {
        if (r.mode === "prize") {
          clearPay();
          if (!live()) return;
          goStatus(r.status === "validated"
            ? ["Cup: " + r.points.toLocaleString() + " pts" + (r.rank ? ", rank " + r.rank + " this week" : ""), "good", r.rank]
            : ["Not counted: " + (r.reason || r.status), "warn"]);
          trackOnchain(r.onchain);
          showYetiLife(r.yetiLife);
          return;
        }
        if (r.best > 0) store.set(BEST_KEY, String(Math.max(readNum(BEST_KEY), r.best)));
        if (r.quests && r.quests.rec) { Demo.sync(r.quests.rec); S.quests = Demo.view(); S.bankLives = Demo.lives(); renderGoQuests(); renderQuestStrip(); }   // the account's saved record is the truth
        if (!live()) return;
        if (r.status === "validated" && S.lastRun) S.lastRun.rank = r.rank || null;
        goStatus(r.status === "validated"
          ? ["Ranks: " + r.points.toLocaleString() + " pts" + (r.rank ? ", rank " + r.rank : ""), "good", r.rank]
          : ["Not counted: " + (r.reason || r.status), "warn"]);
        if (r.status === "validated" && r.chain) offerChain(r.chain);
        trackOnchain(r.onchain);
        showYetiLife(r.yetiLife);
      })
      .catch(e => {
        // No answer (offline, or the server busy): the run is kept on this device and sent again by itself
        if (sending && sendLater(e)) {
          if (sending.mode === "prize") clearPay();   // the payment is this run's: it was used when the run started
          keepUnsent(sending);
          if (live()) goStatus(["No answer from the Ranks just now: this run is kept on this device and will be sent again by itself", "warn"]);
          setTimeout(resendUnsent, 15000);
          return;
        }
        if (live()) goStatus(["Not sent to the Ranks: " + e.message, "warn"]);
      });
  }
  // Runs the server didn't answer for, kept on this device while their run id is good (2 hours) and sent again on the
  // next visit, when the connection comes back, and every minute. The server gives a run sent twice the same answer,
  // counted once, so sending again is always safe.
  const sendLater = e => !!(e && (e.offline || e.status >= 500 || e.status === 429));
  const unsentRuns = () => { try { return JSON.parse(store.get(UNSENT_KEY) || "[]").filter(u => u && u.body && Date.now() - u.at < 2 * 3600e3); } catch (e) { return []; } };
  const saveUnsent = list => { if (list.length) store.set(UNSENT_KEY, JSON.stringify(list.slice(-3))); else store.del(UNSENT_KEY); };
  const keepUnsent = u => saveUnsent([...unsentRuns().filter(x => x.body.runId !== u.body.runId), u]);
  const dropUnsent = runId => saveUnsent(unsentRuns().filter(x => x.body.runId !== runId));
  let resending = false;
  async function resendUnsent() {
    if (resending || !unsentRuns().length) return;
    resending = true;
    try {
      for (const u of unsentRuns()) {
        try {
          const r = await apiCall("/run/finish", u.body, u.token);
          dropUnsent(u.body.runId);
          if (r && r.status === "validated") {
            const said = (u.mode === "prize" ? "Cup" : "Ranks") + ": your last run arrived, " + r.points.toLocaleString() + " pts" + (r.rank ? ", rank " + r.rank : "");
            // its game-over card still up: the card says so, with its record links; otherwise a note on the pilot chip
            if (u.card === S.runCounter && game.state === "dead") { goStatus([said, "good", r.rank]); trackOnchain(r.onchain); }
            else flashChip(said, "A run that couldn't be sent earlier reached the server");
          }
        } catch (e) {
          if (sendLater(e)) break;   // still no answer: try again later
          dropUnsent(u.body.runId);   // refused for good (expired, say): nothing more to do
        }
      }
    } finally { resending = false; }
  }
  window.addEventListener("online", () => resendUnsent());
  setInterval(() => resendUnsent(), 60_000);

  // ---------- Game over screen ----------
  // A beat after the crash, then GAME OVER, the distance counting up, the best (or a NEW BEST burst), the run's
  // stats, where it ranks, today's quests, and a big PLAY AGAIN with Share, Ranks and Home.
  let goAnim = null;
  const ZONE_COLORS = { outer: "#4fa8ff", belt: "#d08a4e", drift: "#c58bff", deep: "#3fd0c9", milky: "#ffcf4d" };
  function gameOver(result, value, prevBest) {
    const z = T.zoneAt(result.meters), p = pilotInfo(S.pilot);
    const newBest = value > prevBest && value > 0;   // the very first run counts too: it sets the first best
    const el = $("gameOver");
    el.style.setProperty("--tc", newBest ? "#ffcf4d" : pilotColor(p.id));   // the card glows in the pilot's colour, gold for a new best
    el.classList.toggle("best", newBest);
    $("goMode").textContent = p.name + " · " + z.zone.name + (z.loop > 1 ? " loop " + z.loop : "");
    $("goLabel").textContent = "TOTAL POINTS";
    $("goFormula").textContent = result.meters.toLocaleString() + " m flown + " + (result.nearMisses || 0) + " near misses × " + T.NEAR_MISS_POINTS + " = " + result.score.toLocaleString() + " pts";
    $("goFace").style.display = "";
    $("goFace").src = dataUrl(pilotViews(p.id).front);
    // Best: a NEW BEST burst, the first run, or how far short of it
    const bestBox = $("goBest");
    bestBox.className = "go-best" + (newBest ? " new" : "");
    bestBox.innerHTML = newBest
      ? '<div class="nb">NEW BEST!</div><div class="go-small">' + (prevBest > 0 ? "Previous best " + prevBest.toLocaleString() + " pts"
        : "Your first run: the one to beat next time") + "</div>"
      : prevBest <= 0
      ? '<div class="go-small">No score yet</div>'
      : '<div class="go-bestrow"><span>BEST</span><b>' + Math.max(prevBest, value).toLocaleString() + ' pts</b></div><div class="go-bar"><i style="width:' +
        Math.min(100, Math.round((value / prevBest) * 100)) + '%"></i></div><div class="go-small">' + (value === prevBest ? "Equal to your best!" : (prevBest - value).toLocaleString() + " pts short of your best") + "</div>";
    // Stats tiles
    const secs = Math.round((result.durationMs || 0) / 1000);
    const tiles = [
      ["DISTANCE", result.meters.toLocaleString() + " m"],
      ["TIME", Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0")],
      ["STARDUST", (result.stardust || 0).toLocaleString()],
      ["NEAR MISSES", (result.nearMisses || 0).toLocaleString()],
    ];
    $("goStats").style.setProperty("--n", tiles.length);
    $("goStats").dataset.n = tiles.length;
    $("goStats").innerHTML = tiles.map(([k, v, col], i) => '<div class="go-tile' + (k === "ZONE" ? " zone" : "") + '" style="--i:' + i + (col ? ";--zc:" + col : "") + '"><span>' + k + "</span><b>" + esc(v) + "</b></div>").join("");
    $("goNotes").innerHTML = "";
    goStatus(["", ""]); showYetiLife(null);
    clearTimeout(logTimer); goLog("");   // the last run's Sui and Walrus links aren't this run's
    renderGoQuests();
    // The distance counts up
    cancelAnimationFrame(goAnim);
    const total = $("goTotal"), t0 = performance.now(), dur = Math.min(1400, 500 + value / 8);
    total.textContent = "0";
    total.parentNode.classList.remove("landed");
    const tick = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      total.textContent = Math.round(value * e).toLocaleString();
      if (k < 1) goAnim = requestAnimationFrame(tick);
      else total.parentNode.classList.add("landed");   // a small pop when the count lands
    };
    $("msg").style.display = "none";
    clearTimeout(S.goTimer);
    el.classList.remove("show");
    S.goTimer = setTimeout(() => {   // a short beat to see the crash first
      if (game.state !== "dead") return;
      const showCard = () => {
        el.classList.add("show");
        document.body.classList.add("game-over");
        goAnim = requestAnimationFrame(tick);
      };
      if (newBest) showHighScore(value, prevBest, showCard);   // a new best gets its own moment first
      else showCard();
    }, 550);
  }


  // ---------- New high score: full screen, the pilot's rocket flies in, tap to go on to the game over card ----------
  let hsDone = null, hsReadyTimer = 0;
  function showHighScore(value, prevBest, done) {
    const el = $("hsScreen");
    if (!$("hsStreaks").children.length) {
      // Speed streaks fly out from the vanishing point, all around, past the rocket (a warp jump)
      let html = "";
      for (let i = 0; i < 28; i++) {
        const a = Math.random() * 360, d = 0.55 + Math.random() * 0.5;
        html += '<i class="hs-streak" style="--a:' + a.toFixed(1) + "deg;--w:" + Math.round(70 + Math.random() * 150) + "px;--h:" + (2 + Math.random() * 3).toFixed(1) +
          "px;--d:" + d.toFixed(2) + "s;--dl:" + (-Math.random() * d).toFixed(2) + 's"></i>';
      }
      // Teal sparkles around where the rocket flies (kept clear of the score at the top)
      for (let i = 0; i < 9; i++) {
        html += '<i class="hs-spark" style="left:' + (22 + Math.random() * 60).toFixed(1) + "%;top:" + (30 + Math.random() * 45).toFixed(1) + "%;--s:" +
          Math.round(10 + Math.random() * 14) + "px;--d:" + (1.2 + Math.random() * 1.2).toFixed(2) + "s;--dl:" + (-Math.random() * 2).toFixed(2) + 's"></i>';
      }
      $("hsStreaks").innerHTML = html;
    }
    $("hsScore").textContent = value.toLocaleString() + " pts";
    $("hsSub").textContent = prevBest > 0 ? "Previous best " + prevBest.toLocaleString() + " pts" : "Your first best!";
    hsDone = done;
    el.classList.remove("ready", "gone");
    el.classList.add("show");
    sfx("highScore");
    game.celebrate($("hsCanvas"), {
      onVanishPoint: (x, y) => { el.style.setProperty("--vx", x.toFixed(1) + "%"); el.style.setProperty("--vy", y.toFixed(1) + "%"); },
      onFlyAway: () => sfx("hsFlyAway"),
      onGone: () => { el.classList.add("gone"); sfx("hsVanish"); },   // a sparkle where it disappears into the light
    });
    clearTimeout(hsReadyTimer);
    hsReadyTimer = setTimeout(() => el.classList.add("ready"), 1200);   // "Tap to continue" once the rocket has landed
  }
  function closeHighScore(instant) {
    const el = $("hsScreen");
    if (!el.classList.contains("show") || el.classList.contains("closing")) return;
    clearTimeout(hsReadyTimer);
    const done = hsDone; hsDone = null;
    if (game.state === "dead" && done) done();   // the game over card comes in underneath while this fades out
    const finish = () => { el.classList.remove("show", "ready", "closing", "gone"); game.stopCelebrate(); };
    if (instant) finish();
    else { el.classList.add("closing"); setTimeout(finish, 280); }
  }
  function hsContinue() { if ($("hsScreen").classList.contains("ready")) closeHighScore(); }
  // [text, kind ("good" | "warn" | "wait" | ""), rank]
  function goStatus([text, kind, rank]) {
    const el = $("goRank");
    el.className = "go-rank" + (kind ? " " + kind : "") + (text ? "" : " empty");
    el.innerHTML = (rank ? '<span class="go-rk">#' + rank + "</span>" : "") + "<span>" + esc(text || "") + "</span>";
  }
  // Every ranked run is recorded on Sui by the server (the run log), with its full record on Walrus: show where it is
  let logTimer = null;
  function goLog(html, kind) {
    const el = $("goLog");
    el.className = "go-log" + (kind ? " " + kind : "") + (html ? "" : " empty");
    el.innerHTML = html || "";
  }
  // The Yeti's lifetime record after this run: rank, metres flown and how far to the next rank
  function showYetiLife(life) {
    const el = $("goYeti");
    if (!life) { el.className = "go-yeti empty"; el.innerHTML = ""; return; }
    const y = yetiOf(S.pilot);
    if (y) y.life = life;
    const R = Perks.RANKS, cur = R[life.rank], nx = life.next;
    const pct = nx ? Math.max(2, Math.min(100, Math.round(((life.points - cur.at) / (nx.at - cur.at)) * 100))) : 100;
    el.className = "go-yeti" + (life.rankUp ? " up" : "");
    el.innerHTML = (life.rankUp ? "<b style='color:#ffc93c'>RANK UP!</b> " : "") + rankChip(life) +
      "<span>" + life.runs + " run" + (life.runs === 1 ? "" : "s") + " · " + esc(distTxt(life.meters)) + (nx ? " · " + (nx.at - life.points).toLocaleString() + " pts to " + esc(nx.name) : " · top rank") + "</span>" +
      '<div class="bar"><span style="width:' + pct + '%"></span></div>' +
      "<span>" + (life.onChain ? "Kept with the Yeti NFT on Sui mainnet" : "Goes with the Yeti if it's sold") + "</span>";
  }
  // A tour test flight on a showcase Yeti: show the role this one run would earn a real Yeti (nothing is saved for it)
  function showTrialRole(result) {
    if (!isDemo(S.pilot) || !result) return;
    const m = result.meters || 0;
    const st = { meters: m, runs: 1, longRuns: m >= Perks.LONG_RUN_M ? 1 : 0, best: m, nearMisses: result.nearMisses || 0, stardust: result.stardust || 0,
      horns: result.horns || 0, cards: (result.boosts && result.boosts.length) || 0, days: 1 };
    const pts = Perks.rankPoints(st), r = Perks.rankOf(pts), nx = Perks.RANKS[r + 1], cur = Perks.RANKS[r];
    const pct = nx ? Math.max(2, Math.min(100, Math.round(((pts - cur.at) / (nx.at - cur.at)) * 100))) : 100;
    const el = $("goYeti");
    el.className = "go-yeti";
    el.innerHTML = "<span>Test flight · on a real Yeti this run would earn</span>" + rankChip({ points: pts }) +
      (nx ? "<span>" + (nx.at - pts).toLocaleString() + " pts to " + esc(nx.name) + "</span>" : "") +
      '<div class="bar"><span style="width:' + pct + '%"></span></div>' +
      "<span>Real Yetis climb 35 roles, Stowaway to Mystic Yeti God, kept on Sui mainnet with the NFT</span>";
  }
  function trackOnchain(oc) {
    clearTimeout(logTimer);
    goLog("");
    showYetiLife(null);
    if (!oc || !oc.run) return;
    const shown = S.runCounter;   // stop once another run starts
    goLog("Recording on Sui", "wait");
    let tries = 0, fileTries = 0;
    // Asked every second at first (the record usually lands within a couple of seconds), then less often
    const next = (ms) => { logTimer = setTimeout(poll, ms != null ? ms : tries < 15 ? 1000 : 2500); };
    const poll = () => apiCall("/run/onchain?run=" + oc.run, null, S.token).then(st => {
      if (S.runCounter !== shown) return;
      if (st.state === "recorded") {
        const links = [];
        if (st.txUrl) links.push('<a href="' + esc(st.txUrl) + '" target="_blank" rel="noopener">Recorded on Sui ↗</a>');
        else links.push("Recorded on Sui");
        if (st.blobUrl) links.push('<a href="' + esc(st.blobUrl) + '" target="_blank" rel="noopener">replay file on Walrus ↗</a>');
        else if (st.fileState === "uploading") links.push('<span class="go-log-up">replay file going to Walrus…</span>');
        goLog(links.join(" · "));
        // The Sui record is in; the Walrus file follows within about 20 s: its link shows once it's there
        if (st.fileState === "uploading" && ++fileTries <= 30) next(2500);
        return;
      }
      if (st.state !== "queued" || ++tries > 40) { goLog(st.state === "queued" ? "Queued to be recorded on Sui" : ""); return; }
      next();
    }).catch(() => { if (S.runCounter === shown && ++tries <= 40) next(3000); });
    next(700);
  }
  function goNotes(list) {
    $("goNotes").innerHTML = (list || []).map(l => '<div class="go-note">' + esc(Array.isArray(l) ? l[0] : l) + "</div>").join("");
  }
  // Today's quests on the game over card 
  function renderGoQuests() {
    const box = $("goQuests"), r = S.quests;
    if (!r || S.mode !== "play" || S.runMode !== "free") { box.innerHTML = ""; box.style.display = "none"; return; }
    box.style.display = "";
    box.innerHTML = '<div class="go-qh">TODAY\'S QUESTS <b>' + r.daily.filter(q => q.done).length + "/3</b></div>" + r.daily.map(q =>
      '<div class="go-q' + (q.done ? " done" : "") + '" style="--c:' + q.badge.color + '">' + badgeIcon(q.badge, q.done ? Math.max(0, q.badge.tier) : -1, "mini") +
      '<span class="go-qt">' + esc(q.title) + '</span><span class="go-qbar"><i style="width:' + (q.done ? 100 : Math.round((q.progress / q.target) * 100)) + '%"></i></span>' +
      '<span class="go-qp">' + (q.done ? "Done" : fmtProgress(q)) + "</span></div>").join("");
  }

  // ---------- Game over: PLAY AGAIN restarts straight away ----------
  function showEndBar(on) {
    $("endBar").classList.toggle("show", on);
    if (!on) { clearTimeout(S.goTimer); cancelAnimationFrame(goAnim); $("gameOver").classList.remove("show"); document.body.classList.remove("game-over"); hsDone = null; closeHighScore(true); }
    $("hudMenuBtn").style.display = on || document.body.classList.contains("flying") ? "none" : "block";   // Home in the bar replaces it
    if (on) {
      S.crashedAt = performance.now();
      $("endHint").textContent = isTouch ? "" : "Space or R to play again  ·  Esc for Home";
    }
  }

  // The path as base64, gzip'd where the browser can (a minute of flying is about 7 KB before compression)
  async function packPath(bytes) {
    const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
    try {
      if (typeof CompressionStream === "function") {
        const z = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
        return { data: b64(z), z: 1 };
      }
    } catch (e) { /* send it plain */ }
    return { data: b64(bytes), z: 0 };
  }
  function autoStartIfWaiting() {
    if (S.autoStart && game.state === "ready" && !S.sessionPending && (S.runMode !== "prize" || S.cupPractice || S.runId)) { S.autoStart = false; game.start(); }
  }


  let cardCanvas = null, cardFormat = "wide";
  function drawCard() {
    cardCanvas = root.SkimCard.render(S.lastRun, cardFormat);
    $("cardImg").src = cardCanvas.toDataURL("image/png");
    $("cardImg").className = cardFormat;
    $("cardFmtWide").classList.toggle("on", cardFormat === "wide");
    $("cardFmtSquare").classList.toggle("on", cardFormat === "square");
  }
  async function openCard() {
    if (!S.lastRun) return;
    await root.SkimCard.ready();
    drawCard();
    $("cardShare").style.display = navigator.share ? "" : "none";   // the system share menu, where there is one
    setStatus($("cardStatus"), "");
    $("cardPanel").classList.add("show");
  }
  function closeCard() { $("cardPanel").classList.remove("show"); }
  function setCardFormat(f) { cardFormat = f; if (S.lastRun) drawCard(); }

  const cardName = () => "space-surf-" + S.lastRun.score + "pts-" + cardFormat + ".png";
  const cardText = () => {
    const r = S.lastRun;
    return "I scored " + r.score.toLocaleString() + " points in Space Surf as " + r.pilotName + (r.rank ? " and I'm #" + r.rank + " on the Ranks" : "") +
      (r.newBest ? " (new best)" : "") + ". Can you beat it? #SpaceSurf";
  };
  const cardUrl = () => (/^https?:$/.test(location.protocol) ? location.origin + location.pathname : "");
  function cardBlob() { return new Promise(res => cardCanvas.toBlob(res, "image/png")); }

  async function saveCard() {
    if (!cardCanvas) return;
    const url = URL.createObjectURL(await cardBlob());
    const a = document.createElement("a");
    a.href = url; a.download = cardName();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setStatus($("cardStatus"), "Downloaded " + cardName(), "ok");
  }

  // System share menu (phones): the image goes straight to the app picked, including X
  async function shareCard() {
    if (!cardCanvas) return;
    const file = new File([await cardBlob()], cardName(), { type: "image/png" });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], text: cardText() + (cardUrl() ? " " + cardUrl() : "") });
      else await navigator.share({ text: cardText(), url: cardUrl() || undefined });
    } catch (e) {
      if (e && e.name !== "AbortError") setStatus($("cardStatus"), "Couldn't open sharing here. Use Download instead.", "err");
    }
  }


  // Share to X. On phones with file sharing, the share menu attaches the image (pick X there).
  // Elsewhere X's post link can't carry an image, so the card is copied to the clipboard (or downloaded)
  // and X opens with the text filled in, ready for the image to be pasted.
  function shareToX() {
    if (!cardCanvas) return;
    const touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.canShare && navigator.share) {
      const probe = new File([new Blob([""], { type: "image/png" })], "x.png", { type: "image/png" });
      if (navigator.canShare({ files: [probe] })) { shareCard(); return; }
    }
    const intent = "https://x.com/intent/post?text=" + encodeURIComponent(cardText()) + (cardUrl() ? "&url=" + encodeURIComponent(cardUrl()) : "");
    const win = window.open(intent, "_blank");   // opened straight away so pop-up blockers allow it
    if (win) win.opener = null;
    const st = $("cardStatus");
    setStatus(st, "Opening X...");
    const copied = navigator.clipboard && window.ClipboardItem
      ? navigator.clipboard.write([new ClipboardItem({ "image/png": cardBlob() })]).then(() => true, () => false)
      : Promise.resolve(false);
    copied.then(ok => {
      if (ok) setStatus(st, "Card copied. In the X post, paste it with Ctrl+V (Cmd+V on a Mac).", "ok");
      else { saveCard().then(() => setStatus(st, "Card downloaded as " + cardName() + ". Attach it to the X post with the image button.", "ok")); }
      if (!win) setStatus(st, st.textContent + " X didn't open (pop-up blocked?): allow pop-ups for this site and press Share to X again.", "err");
    });
  }


  // ---------- Run card (the picture to share) ----------
  // Built from the finished run. Checked against the stored best before onEnd updates it, so a record run gets the NEW BEST badge.
  function rememberRun(result) {
    const p = pilotInfo(S.pilot), z = T.zoneAt(result.meters), prevBest = readNum(BEST_KEY);
    S.lastRun = {
      portrait: pilotViews(p.id).front, color: pilotColor(p.id),
      username: S.name || "Pilot", pilotName: p.name,
      meters: result.meters, score: result.score,
      zoneIndex: z.index, zoneName: z.zone.name, loop: z.loop,
      durationMs: result.durationMs, stardust: result.stardust || 0, nearMisses: result.nearMisses || 0,
      newBest: result.score > prevBest && result.score > 0,
      url: /^https?:$/.test(location.protocol) ? location.host : null,
      rank: null,
      pin: myPin(),
    };
    $("cardBtn").style.display = result.score > 0 ? "" : "none";
    const hot = S.lastRun.newBest;   // a new best (the first run's too, as the high score screen): the moment to share
    $("cardBtn").classList.toggle("hot", hot);
    $("cardBtnLabel").innerHTML = hot ? '<span class="sb-long">Share your new best</span><span class="sb-short">Share best</span>' : "Share run";
    showEndBar(true);
  }
  function playAgain() {
    if (game.state !== "dead" || performance.now() - (S.crashedAt || 0) < 600) return;   // no accidental restarts
    if (S.runMode === "prize" && !S.cupPractice) { againPrize(); return; }
    closeCard();
    showEndBar(false);
    // A ranked run needs its run session from the server first; start as soon as it's settled
    S.autoStart = true;
    game.toReady();
  }

  // ---------- Pilot name ----------
  const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,15}$/;
  // Connect a Sui wallet, then sign the server's one-time message: that proves the player owns the address,
  // without sending anything to the chain. The address is the pilot's identity, on the server and on Sui.
  let chainConf = null;
  const getConf = async () => chainConf || (chainConf = await apiCall("/config"));
  async function connectWallet() {
    // Works from the home chip (no extra page) and from the pilot panel's button
    if (S.connecting) return;
    const st = $("walletStatus"), btn = $("walletBtn"), chip = $("pilotChipText");
    const say = (t, kind) => { setStatus(st, t, kind); if (t) chip.textContent = t.length > 26 ? t.slice(0, 24) + "…" : t; };
    S.connecting = true; btn.disabled = true; $("pilotChip").disabled = true;
    try {
      const conf = await getConf();
      say("Opening your wallet...");
      const { address, wallet } = await root.SkimWallet.connect(conf.network);
      say("Approve in " + wallet + "...");
      const c = await apiCall("/auth/challenge?address=" + encodeURIComponent(address));
      const signature = await root.SkimWallet.signMessage(address, c.message, conf.network);
      say("Connecting...");
      const r = await apiCall("/auth/sui", { token: c.token, signature });
      S.token = r.token; store.set(TOKEN_KEY, r.token);
      S.address = r.address; store.set(ADDR_KEY, r.address);
      if (r.name) { S.name = r.name; store.set(NAME_KEY, r.name); } else { S.name = null; store.del(NAME_KEY); }
      if (r.best > 0) store.set(BEST_KEY, String(Math.max(readNum(BEST_KEY), r.best)));
      // New pilots get a name straight away (tap it later to change it)
      if (!S.name) await autoName(address);
      setStatus(st, "");
      await loadAccount();
      await loadHolder();
      if ($("pilotPanel").classList.contains("show")) show("menuPanel");
    } catch (e) {
      const m = e.offline ? "The server isn't reachable from here. Connecting works on the deployed site." : e.message;
      setStatus(st, m, "err"); flashChip(/cancel/i.test(m) ? "Cancelled" : "Couldn't connect", m);
    }
    S.connecting = false; btn.disabled = false; $("pilotChip").disabled = false;
    refreshHome();
  }
  async function autoName(address) {
    const tail = address.slice(-4).toUpperCase();
    for (const name of ["Pilot_" + tail, "Pilot_" + tail + Math.floor(10 + Math.random() * 89), "Surfer_" + Math.random().toString(36).slice(2, 8)]) {
      try {
        const r = await apiCall("/pilot", { name }, S.token);
        S.name = r.name; S.token = r.token; store.set(NAME_KEY, r.name); store.set(TOKEN_KEY, r.token);
        return;
      } catch (e) { if (e.status === 401 || e.offline) return; }
    }
  }
  function flashChip(text, title) {
    S.chipFlash = true; $("pilotChipText").textContent = text; $("pilotChip").title = title || "";
    setTimeout(() => { S.chipFlash = false; $("pilotChip").title = "Connect your Sui wallet"; refreshHome(); }, 2600);
  }

  // After a validated run the save starts by itself (the wallet asks the player to approve); the button stays as a retry if
  // they decline. The server first stores the run on Walrus and signs a ticket with the blob id in it; then the player's
  // own wallet sends the ticket to the arcade contract on Sui.
  function offerChain(chain) {
    S.chainTicket = chain;
    S.sealed = null;
    const btn = $("chainBtn");
    btn.classList.remove("done");
    btn.disabled = false;
    $("chainBtnLabel").textContent = "Save on-chain";
    btn.style.display = "";
    if (S.address) saveOnChain();
  }
  const shortHash = (h) => h.slice(0, 6) + "…" + h.slice(-4);
  async function saveOnChain() {
    const chain = S.chainTicket, btn = $("chainBtn");
    if (!chain || btn.disabled) return;
    btn.disabled = true;
    try {
      const conf = await getConf();
      if (!S.sealed) {
        $("chainBtnLabel").textContent = conf.walrus ? "Storing on Walrus..." : "Preparing...";
        S.sealed = await apiCall("/run/seal", { run: chain.run }, S.token);
      }
      const sealed = S.sealed;
      $("chainBtnLabel").textContent = "Confirm in your wallet...";
      const { address } = await root.SkimWallet.connect(conf.network);
      if (address !== S.address) throw new Error("Your wallet is on a different account than the one you signed in with.");
      // The first time, the pilot name goes on-chain too, in the same transaction
      const named = store.get(CHAIN_NAME_KEY) === address + ":" + S.name;
      let res;
      try { res = await root.SkimWallet.submitRun(address, sealed, named || !S.name ? null : S.name); }
      catch (e) { if (!e.nameTaken) throw e; res = await root.SkimWallet.submitRun(address, sealed, null); }
      if (S.name) store.set(CHAIN_NAME_KEY, address + ":" + S.name);
      if (S.chainTicket !== chain) return;
      btn.classList.add("done");
      $("chainBtnLabel").textContent = res.already ? "Already on-chain" : "Saved on Sui ✓";
      const ex = (conf.explorer || "").replace(/\/$/, "");
      const links = [];
      if (res.digest && ex) links.push('<a href="' + esc(ex + "/tx/" + res.digest) + '" target="_blank" rel="noopener">transaction ' + esc(shortHash(res.digest)) + "</a>");
      if (sealed.blobUrl) links.push('<a href="' + esc(sealed.blobUrl) + '" target="_blank" rel="noopener">run record on Walrus</a>');
      if (ex && conf.arcade) links.push('<a href="' + esc(ex + "/object/" + conf.arcade) + '" target="_blank" rel="noopener">on-chain Ranks</a>');
      $("endHint").innerHTML = links.length ? "On Sui: " + links.join(" · ") : "";
    } catch (e) {
      if (S.chainTicket !== chain) return;
      btn.disabled = false;
      $("chainBtnLabel").textContent = "Save on-chain";
      $("endHint").textContent = "Not saved on-chain: " + (e.offline ? "the server isn't reachable." : e.message);
    }
  }
  // Loads the signed-in pilot's saved streak, streak lives and badges from the server
  async function loadAccount() {
    if (!S.token) return;
    try {
      const r = await apiCall("/quests", null, S.token);
      Demo.sync(r.rec);
      S.quests = Demo.view(); S.bankLives = Demo.lives();
      if (game && game.state === "ready") { game.configure({ bankLives: S.bankLives }); renderReady(); renderQuestStrip(); }
    } catch (e) { if (e.status === 401) signInExpired(); }
  }
  // A sign-in lasts 30 days: once the server turns it down, the player is signed out here too, and told why
  function signInExpired() {
    if (!S.token) return;
    S.signInExpired = true;
    signOut();
  }
  function signOut() {
    if (root.SkimWallet) root.SkimWallet.disconnect();
    S.token = null; S.name = null; S.address = null; store.del(TOKEN_KEY); store.del(NAME_KEY); store.del(ADDR_KEY);
    S.yetis = []; S.tier = null; S.holderLoaded = false; buildPilotPicker();
    if (yetiNum(S.pilot)) { S.pilot = "rocket"; applyPilot(); }
    Demo.reset();   // the streak and lives stay on the account, not on a signed-out device
    S.quests = Demo.view(); S.bankLives = Demo.lives();
    refreshHome(); show("menuPanel");
  }
  function openPilotName() {
    show("pilotPanel");
    const signedIn = !!S.token;
    $("pilotTitle").textContent = signedIn ? "Pilot name" : "Connect your wallet";
    $("signInBlock").style.display = signedIn ? "none" : "";
    $("nameBlock").style.display = signedIn ? "" : "none";
    if (!signedIn) { setStatus($("walletStatus"), ""); return; }
    $("walletAddr").textContent = S.address || "";
    $("pilotInput").value = S.name || "";
    setStatus($("pilotStatus"), S.name ? "You're flying as " + S.name + "." : "Connected. Now pick the name other pilots will see.");
    setTimeout(() => $("pilotInput").focus(), 50);
  }
  async function savePilotName() {
    const name = $("pilotInput").value.trim(), st = $("pilotStatus");
    if (!NAME_RE.test(name)) { setStatus(st, "Pilot names are 3 to 16 letters, numbers or underscores, starting with a letter.", "err"); return; }
    setStatus(st, "Saving...");
    $("pilotSave").disabled = true;
    try {
      const r = await apiCall("/pilot", { name }, S.token);
      S.name = r.name; S.token = r.token;
      store.set(NAME_KEY, r.name); store.set(TOKEN_KEY, r.token);
      if (r.best > 0) store.set(BEST_KEY, String(Math.max(readNum(BEST_KEY), r.best)));
      setStatus(st, "Saved. You're on the Ranks as " + r.name + ".", "ok");
      refreshHome();
      setTimeout(() => { if ($("pilotPanel").classList.contains("show")) show("menuPanel"); }, 900);
    } catch (e) {
      if (e.status === 401) { S.token = null; store.del(TOKEN_KEY); }
      setStatus(st, e.offline ? "The Ranks server isn't reachable from here, so a name can't be saved. It works on the deployed site." : e.message, "err");
    }
    $("pilotSave").disabled = false;
  }

  // ---------- Ranks ----------
  const fmtM = n => Number(n || 0).toLocaleString() + " pts";
  const faceCache = {};
  function rocketFace() {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"); g.font = "40px serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("🚀", 32, 35);
    return dataUrl(c);
  }
  function pilotFace(id) {
    const img = document.createElement("img");
    img.className = "face"; img.alt = "";
    const n = yetiNum(id);
    if (n) { img.src = yetiImageUrl(n); img.classList.add("yeti-face"); return img; }
    img.src = faceCache.rocket || (faceCache.rocket = rocketFace());
    return img;
  }
  // A link to the Walrus record of the run behind a Ranks entry (its best run), when it has one
  const walrusUrl = (blobId) => (blobId && chainConf && chainConf.walrusAggregator ? chainConf.walrusAggregator + "/" + encodeURIComponent(blobId) : "");
  function runLink(e) {
    const url = walrusUrl(e.blobId);
    return url ? '<a class="run-link" href="' + esc(url) + '" target="_blank" rel="noopener" title="This run\'s full record on Walrus">Run ↗</a>' : "";
  }
  function entryNames(e) {
    const n = yetiNum(e.pilot);
    const ship = n ? "MYSTIC YETI #" + n : "ROCKET";
    const tier = e.lofi && LOFI_TIERS[e.lofi] ? '<span class="lofi-badge t-' + esc(e.lofi) + '" title="Holds LOFI on Sui">' + esc(LOFI_TIERS[e.lofi]) + "</span>" : "";
    const tw = e.tw ? '<span class="tw-tag" title="Flown with the trait of the week (2x boost XP)">★ TRAIT</span>' : "";
    // a Cup run the bot check flagged: it counts, and its prize is paid once the Cup admin has looked at it
    const rv = e.inReview ? '<span class="rv-tag" title="This run is checked by the Cup admin before the prize is paid (bot check)">IN REVIEW</span>' : "";
    return '<div class="who"><span class="nm">' + esc(e.username) + "</span>" + tier + '</div><div class="ship-line">' + esc(ship) + tw + rv + runLink(e) + "</div>";
  }
  // ---------- Weekly LOFI prize ----------
  // The pool is a contract on Sui mainnet; the server works out this week's winners from the weekly Ranks.
  let prizeTimer = null;
  const until = (t) => {
    const s = Math.max(0, Math.floor((t - Date.now()) / 1000)), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return d ? d + "d " + h + "h" : h ? h + "h " + m + "m" : m + "m " + (s % 60) + "s";
  };
  function units(raw, dec) {
    const v = BigInt(raw || 0), d = 10n ** BigInt(dec), w = v / d, f = ((v % d) * 100n) / d;
    return w.toLocaleString("en-US") + (f ? "." + String(f).padStart(2, "0").replace(/0$/, "") : "");
  }
  async function openPrize(fresh) {
    show("prizePanel");
    const st = $("prizeStatus");
    $("prizeTop").innerHTML = '<div class="lb-row skeleton"></div>';
    $("prizeList").innerHTML = '<div class="lb-row skeleton"></div>'.repeat(3);
    st.textContent = ""; st.className = "lb-status";
    $("prizeRule").textContent = "";
    let r;
    try { r = await apiCall("/prize" + (fresh ? "?fresh=1" : ""), null, S.token); }
    catch (e) { $("prizeTop").innerHTML = ""; $("prizeList").innerHTML = ""; st.textContent = e.message || "Couldn't load the prize."; st.className = "lb-status warn"; return; }
    if (!$("prizePanel").classList.contains("show")) return;
    renderPrize(r);
    clearInterval(prizeTimer);
    prizeTimer = setInterval(() => { const el = $("prizeEnds"); if (el) el.textContent = until(r.endsAt); if (Date.now() > r.endsAt) { clearInterval(prizeTimer); openPrize(true); } }, 1000);
  }
  function renderPrize(r) {
    if (!r.enabled) {
      $("prizeTop").innerHTML = '<div class="lb-empty"><div class="t">COMING SOON</div><p>The weekly LOFI Cup is on its way: the week\'s top 10 Cup pilots share the prize.</p></div>';
      $("prizeList").innerHTML = "";
      return;
    }
    S.prize = r;
    const sym = esc(r.symbol), dec = r.decimals, plan = r.plan;
    $("prizeSub").textContent = "WEEK " + r.week + " · THE CUP · " + r.symbol + " ON SUI";
    $("prizeTop").innerHTML =
      '<div class="wp-card wp-open"><div class="wp-k">THIS WEEK\'S PRIZE</div><div class="wp-v">' + esc(units(plan.total, dec)) + " <small>" + sym + "</small></div>" +
        '<div class="wp-d">' + esc(units(plan.sponsorAmount, dec)) + " from sponsors + " + esc(units(plan.feesAmount, dec)) + " in run fees · top 10: 30 · 20 · 12 · 8 · 6 · 6 · 5 · 5 · 4 · 4%</div></div>" +
      '<div class="wp-card"><div class="wp-k">ENDS IN</div><div class="wp-v" id="prizeEnds">' + esc(until(r.endsAt)) + '</div><div class="wp-d">Monday 00:00 UTC · ' +
        plan.runs + " run" + (plan.runs === 1 ? "" : "s") + " by " + plan.players + " pilot" + (plan.players === 1 ? "" : "s") + "</div></div>" +
      '<div class="wp-card wp-ent"><div><div class="wp-k">CUP ENTRY</div><div class="wp-v">' + (r.open ? esc(units(r.runFee, dec)) + " <small>" + sym + "</small>" : "Closed") + "</div>" +
        '<div class="wp-d">' + (r.open ? "Enter as many Cup runs as you like: your best one counts." : (r.waiting === "deposit" ? "The Cup opens once its prize pool is funded." : "The Cup is closed right now.")) + "</div></div>" +
        (r.open ? '<button id="prizePlayBtn">' + (S.token ? "Enter the Cup" : "Connect to play") + "</button>" : "") + "</div>";
    const btn = $("prizePlayBtn");
    if (btn) btn.onclick = () => (S.token ? flyFrom("prize")() : connectWallet());
    const me = r.me;
    const rows = plan.winners.map((e) =>
      '<div class="lb-row lb-entry' + (me && e.address === me.address ? " mine" : "") + '"><div class="rk">' + e.rank + '</div><div class="names">' + entryNames({ username: e.name, pilot: e.pilot, lofi: e.lofi, inReview: e.review === "pending" }) + "</div>" +
        '<div class="wp-pts">' + e.points.toLocaleString("en-US") + ' <small>pts</small></div><div class="big wp-amt">' + esc(units(e.amount, dec)) + " <small>" + sym + "</small></div></div>");
    $("prizeList").innerHTML = rows.length ? rows.join("") : '<div class="lb-empty"><div class="t">NO CUP RUNS YET</div><p>Fly a Cup run this week to take first place.</p></div>';
    const st = $("prizeStatus");
    st.className = "lb-status";
    st.textContent = me && me.rank ? "You're #" + me.rank + " in this week's Cup with " + me.points.toLocaleString("en-US") + " points." + (me.rank > 10 ? " Reach the top 10 to win." : "")
      : S.token ? "Fly a Cup run this week to get on the board." : "Connect your wallet to compete.";
    $("prizeRule").innerHTML = "Only Cup runs count here (Cruise has its own board). When the week ends the admin pays the winners from the pool on <b>Sui mainnet</b>, to the wallet that flew. " +
      "Sponsor pool: " + esc(r.text.sponsor) + " " + sym + " · paid out so far: " + esc(r.text.totalPaid) + " " + sym +
      ' · <a href="prize.html" target="_blank" rel="noopener">Sponsor the pool ↗</a>';
  }

  function renderBoard(r, mode) {
    const podium = $("lbPodium"), list = $("lbList"), mine = r.me && r.me.rank ? r.me.username : null;
    podium.innerHTML = ""; list.innerHTML = "";
    if (!r.entries.length) {
      list.innerHTML = '<div class="lb-empty"><div class="t">No pilots yet</div><p>' + (mode === "prize" ? "No Cup runs this week yet. Fly one and take the top spot."
        : mode ? "No runs this week yet. Fly one and take the top spot." : "Set a pilot name, fly a run and take the top spot.") + "</p></div>";
      const b = document.createElement("button");
      b.textContent = mode === "prize" ? "Enter the Cup" : "Fly";
      b.onclick = flyFrom(mode);
      list.firstChild.appendChild(b);
      return;
    }
    // Podium in 2, 1, 3 order so first place stands in the middle
    [1, 0, 2].forEach(i => {
      const e = r.entries[i];
      if (!e) return;
      const d = document.createElement("div");
      d.className = "pod lb-entry r" + e.rank + (mine && e.username === mine ? " mine" : "");
      d.innerHTML = '<div class="medal">' + e.rank + "</div>";
      d.appendChild(pilotFace(e.pilot));
      d.insertAdjacentHTML("beforeend", entryNames(e) + '<div class="big">' + fmtM(e.points) + "</div>");
      podium.appendChild(d);
    });
    r.entries.slice(3).forEach(e => {
      const d = document.createElement("div");
      d.className = "lb-row lb-entry" + (mine && e.username === mine ? " mine" : "");
      d.innerHTML = '<div class="rk">' + e.rank + "</div>";
      d.appendChild(pilotFace(e.pilot));
      d.insertAdjacentHTML("beforeend", '<div class="names">' + entryNames(e) + '</div><div class="big">' + fmtM(e.points) + "</div>");
      list.appendChild(d);
    });
  }
  function renderMe(me, mode) {
    const box = $("lbMe");
    box.innerHTML = "";
    const bar = document.createElement("div");
    bar.className = "bar";
    box.appendChild(bar);
    if (me && me.rank) {
      bar.innerHTML = '<span class="you">YOU</span><div class="rk">#' + me.rank + "</div>";
      bar.appendChild(pilotFace(me.pilot));
      bar.insertAdjacentHTML("beforeend", '<div class="names">' + entryNames(me) + '</div><div class="big">' + fmtM(me.points) + "</div>");
      return;
    }
    bar.innerHTML = '<span class="you">YOU</span><div class="names"><div class="who">' + esc(S.name || "No pilot name yet") + '</div><div class="hint">' +
      (S.name ? (mode === "prize" ? "No Cup run this week yet." : mode ? "No run this week yet." : "Not ranked yet.") + " Finish a run to get on the board." : "Set a pilot name to get on the board.") + "</div></div>";
    const b = document.createElement("button");
    b.textContent = S.name ? "Fly" : "Set name";
    b.onclick = S.name ? flyFrom(mode) : openPilotName;
    bar.appendChild(b);
  }
  // Past weeks: the weekly leaderboard snapshots stored on Walrus (GET /api/snapshots)
  async function loadArchive() {
    const box = $("lbArchive");
    box.innerHTML = "";
    let list = [];
    try { list = (await apiCall("/snapshots")).snapshots || []; } catch (e) { return; }
    if (!list.length || !$("lbPanel").classList.contains("show")) return;
    const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    box.innerHTML = '<div class="arch-title">PAST WEEKS · ON WALRUS</div>' + list.slice(0, 12).map((x) => {
      const top = x.top && x.top[0] ? esc(x.top[0].name) + " · " + fmtM(x.top[0].points) : "No pilots yet";
      return '<div class="arch-row"><div class="arch-date">' + esc(fmtDate(x.takenAt)) + '</div><div class="arch-top">🏆 ' + top +
        '<span class="arch-n">' + x.count + (x.count === 1 ? " pilot" : " pilots") + "</span></div>" +
        (x.url ? '<a class="run-link" href="' + esc(x.url) + '" target="_blank" rel="noopener">Snapshot ↗</a>' : "") + "</div>";
    }).join("") + '<p class="lb-rule">Every Monday the Ranks are saved to Walrus testnet as a signed snapshot. Test-network records: each one can be read for about 50 days.</p>';
  }
  // This week's board for one mode: each pilot's best run since Monday 00:00 UTC
  async function openWeekBoard(mode) {
    const prize = mode === "prize", st = $("lbStatus");
    $("lbSub").textContent = "THIS WEEK · " + (prize ? "CUP" : "CRUISE");
    $("lbRule").innerHTML = prize
      ? "Cup runs only (LOFI entry on Sui mainnet). Your best run this week counts; the top 10 share the week's LOFI prize. Resets Monday 00:00 UTC · <a href=\"#\" id=\"lbPrizeLink\">See the prize</a>"
      : "Cruise runs. Your best run this week counts. Resets Monday 00:00 UTC. The All time tab keeps every week.";
    const link = $("lbPrizeLink");
    if (link) link.onclick = (e) => { e.preventDefault(); openPrize(); };
    $("lbPodium").innerHTML = "";
    $("lbList").innerHTML = '<div class="lb-row skeleton"></div>'.repeat(4);
    st.textContent = ""; st.className = "lb-status";
    renderMe(null);
    try {
      const r = await apiCall("/ranks?mode=" + mode, null, S.token);
      if (!$("lbPanel").classList.contains("show") || S.lbTab !== mode) return;
      $("lbSub").textContent = "WEEK " + r.week + " · " + (prize ? "CUP" : "CRUISE") + " · ENDS IN " + until(r.endsAt).toUpperCase();
      renderBoard(r, mode);
      renderMe(r.me, mode);
    } catch (e) {
      if (S.lbTab !== mode) return;
      $("lbList").innerHTML = "";
      st.className = "lb-status err";
      st.textContent = e.offline ? "The Ranks server isn't reachable from here. It runs on the deployed site (see README)." : e.message;
    }
  }
  // "Fly" from a board: home, in that board's mode
  const flyFrom = (mode) => () => { if (mode) setMode(mode); show("menuPanel"); play(); };
  async function openLeaderboard(tab) {
    S.lbTab = tab === "prize" || tab === "all" ? tab : "free";
    show("lbPanel");
    document.querySelectorAll("#lbTabs button").forEach(b => { const on = b.dataset.tab === S.lbTab; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
    $("lbArchive").innerHTML = "";
    if (S.lbTab !== "all") return openWeekBoard(S.lbTab);
    $("lbSub").textContent = "ALL TIME · BEST SCORE";
    $("lbRule").textContent = "One entry per pilot: your best run. Runs are checked by the server (run time and distance), so only possible runs count.";
    const st = $("lbStatus");
    $("lbPodium").innerHTML = "";
    $("lbList").innerHTML = '<div class="lb-row skeleton"></div>'.repeat(4);
    st.textContent = ""; st.className = "lb-status";
    renderMe(null);
    try {
      let r = null;
      // Ranks come straight from the arcade contract on Sui; the server's board is only the fallback
      const conf = await getConf().catch(() => ({}));
      if (conf.onChain && conf.arcade) {
        try {
          const top = await root.SkimWallet.topPilots(conf, 100);
          const entry = (p) => ({ rank: p.rank, username: p.name || p.address.slice(0, 6) + "…" + p.address.slice(-4), pilot: p.pilot, points: p.points, meters: p.meters, address: p.address, blobId: p.blobId });
          const mine = top.find((p) => p.address === S.address);
          r = { entries: top.slice(0, 50).map(entry), me: mine ? entry(mine) : { rank: null, username: S.name }, chain: true };
          // LOFI holder tiers come from the server (the contract only knows addresses)
          try {
            const t = (await apiCall("/holder/tiers?addresses=" + r.entries.map(e => e.address).join(","))).tiers || {};
            r.entries.forEach(e => { e.lofi = t[e.address] || null; });
            if (r.me && mine) r.me.lofi = t[mine.address] || null;
          } catch (e) {}
        } catch (e) { r = null; }
      }
      if (!r) r = await apiCall("/leaderboard", null, S.token);
      $("lbSub").textContent = r.chain ? "ON SUI · BEST SCORE" : "ALL TIME · BEST SCORE";
      if (r.chain) $("lbRule").textContent = "Read live from Space Surf's arcade contract on Sui. Every entry is a run the referee signed and the pilot's own wallet saved; its full record is on Walrus.";
      if (!$("lbPanel").classList.contains("show") || S.lbTab !== "all") return;
      renderBoard(r);
      renderMe(r.me);
      loadArchive();
    } catch (e) {
      $("lbList").innerHTML = "";
      st.className = "lb-status err";
      st.textContent = e.offline ? "The Ranks server isn't reachable from here. It runs on the deployed site (see README)." : e.message;
    }
  }


  // ---------- Quests and the streak (kept on this device) ----------
  // Progress is worked out from finished runs (js/demo.js). During a run the page predicts completions from the
  // live run so it can celebrate straight away.
  const Q = root.SkimQuests;
  const G = d => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
  const GLYPHS = { lock: G("M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2"), pin: G("M9 3h6l-1 6 4 3v2H6v-2l4-3zM12 14v7") };
  Object.keys(Q.GLYPH_PATHS).forEach(k => { GLYPHS[k] = G(Q.GLYPH_PATHS[k]); });
  const DIFF = { easy: "EASY", medium: "MEDIUM", hard: "HARD", weekly: "WEEKLY" };
  let questTimer = null, liveTimer = null, revealTimer = null, revealQueue = [];

  // A badge: the tier's frame shape in its metal, the quest's glyph in its difficulty colour. Not earned: a dim outline.
  function badgeIcon(b, tier, cls) {
    const t = Q.TIERS[tier];
    return '<span class="qbadge' + (t ? " on t-" + t.id : "") + (cls ? " " + cls : "") + '" style="--c:' + b.color + (t ? ";--m:" + t.metal : "") + '">' +
      '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="fr" d="' + Q.SHAPE_PATHS[t ? t.shape : "circle"] + '"/>' +
      '<path class="gl" transform="translate(12 12)" d="' + Q.GLYPH_PATHS[b.glyph] + '"/></svg></span>';
  }
  const tierName = k => (Q.TIERS[k] ? Q.TIERS[k].name : "");
  const fmtClock = ms => { const t = Math.max(0, Math.floor(ms / 1000)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
  const livesWord = n => n + " " + (n === 1 ? "life" : "lives");
  function fmtLeft(ms) {
    const m = Math.max(0, Math.floor(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
    return d ? d + "d " + h + "h" : h ? h + "h " + (m % 60) + "m" : (m % 60) + "m";
  }
  function fmtProgress(q) {
    const def = Q.ALL[q.id], unit = def.metric === "meters" ? " m" : "";
    if (def.metric === "zone") return q.done ? "Reached" : "Not yet";
    if (def.metric === "cleanSeconds" || def.metric === "flySeconds") return fmtClock(q.progress * 1000) + " / " + fmtClock(q.target * 1000);
    return q.progress.toLocaleString() + " / " + q.target.toLocaleString() + unit;
  }
  function questCard(q) {
    const pct = Math.round((q.progress / q.target) * 100);
    return '<div class="qcard d-' + q.difficulty + (q.done ? " done" : "") + '" style="--c:' + q.badge.color + '">' +
      badgeIcon(q.badge, q.badge.tier) +
      '<div class="qmain"><div class="qtop"><span class="qtitle">' + esc(q.title) + '</span><span class="qdiff">' + DIFF[q.difficulty] + "</span></div>" +
      '<div class="qdesc">' + esc(q.desc) + "</div>" +
      '<div class="qbar"><i style="width:' + (q.done ? 100 : pct) + '%"></i></div>' +
      '<div class="qprog">' + (q.done ? "Complete" + (q.badge.tier >= 0 ? " &middot; " + tierName(q.badge.tier) + " badge" : "") : fmtProgress(q)) + "</div></div></div>";
  }

  // Lines for the crash screen after a validated run
  function questLines(q) {
    if (!q) return [];
    const out = [];
    q.completed.forEach(id => { const d = Q.ALL[id]; if (d) out.push(["Quest complete: " + d.title, "good"]); });
    q.badges.forEach(u => out.push([(u.id === "streak" ? "Streak" : Q.badgeFor(u.id).name) + ": " + tierName(u.tier) + " badge", "good"]));
    if (q.streakDay) out.push(["Streak day " + q.streakDay + "!" + (q.livesEarned ? " +" + q.livesEarned + " streak " + (q.livesEarned === 1 ? "life" : "lives") + " banked" : ""), "good"]);
    else if (q.today === 3 && q.playMsToday < Q.STREAK_PLAY_MS) out.push(["Dailies done. Fly " + fmtClock(Q.STREAK_PLAY_MS - q.playMsToday) + " more today to count it for your streak", ""]);
    if (out.length) $("questBtn").classList.add("has-new");
    return out;
  }

  // ----- Loading, and today's quests on the ready and crash screens -----
  function renderQuestStrip() {
    const el = $("questStrip"), r = S.quests;
    const on = !!r && S.mode === "play" && S.runMode === "free" && game.state === "ready";   // after a crash the game over card shows them
    if (game.state === "dead") renderGoQuests();
    el.classList.toggle("show", on);
    if (!r) { el.innerHTML = ""; return; }
    const done = r.daily.filter(q => q.done).length;
    el.innerHTML = '<div class="qs-h">TODAY\'S QUESTS <b>' + done + "/3</b></div>" + r.daily.map(q =>
      '<div class="qs-row' + (q.done ? " done" : "") + '" style="--c:' + q.badge.color + '">' + badgeIcon(q.badge, q.done ? Math.max(0, q.badge.tier) : -1, "mini") +
      '<div class="qs-txt"><div class="qs-t">' + esc(q.title) + '</div><div class="qbar"><i style="width:' + (q.done ? 100 : Math.round((q.progress / q.target) * 100)) + '%"></i></div>' +
      '<div class="qs-p">' + (q.done ? "Complete" : fmtProgress(q)) + "</div></div></div>").join("") +
      '<div class="qs-streak' + (r.todayCounted ? " done" : r.streak ? " risk" : "") + '">' + GLYPHS.flame + "<span>" + r.streak + "-day streak &middot; " +
        (r.todayCounted ? "today counted" : (r.streak ? "ends in " + fmtLeft(r.dailyResetAt - r.serverTime) + " &middot; " : "") +
          fmtClock(Math.min(r.playMsToday, r.streakPlayMs)) + " / " + fmtClock(r.streakPlayMs) + " flown") + "</span></div>";
  }

  // ----- During a run: "Quest complete" as soon as the live run reaches a target -----
  function startLiveQuests() {
    clearInterval(liveTimer);
    S.liveDone = new Set();
    if (!S.quests || S.mode !== "play") return;
    liveTimer = setInterval(checkLiveQuests, 400);
  }
  function checkLiveQuests() {
    const live = game.live(), r = S.quests;
    if (!live || !r) return;
    const stats = Q.runStats(live);
    const dailiesNow = r.daily.filter(q => q.done || S.liveDone.has(q.id)).length - r.daily.filter(q => q.done).length;
    r.daily.concat([r.weekly]).forEach(q => {
      const def = Q.ALL[q.id];
      if (q.done || S.liveDone.has(q.id) || def.metric === "runs") return;   // a run counts once it ends
      const v = def.metric === "dailies" ? q.progress + dailiesNow : def.scope === "run" ? stats[def.metric] : q.progress + stats[def.metric];
      if (v >= q.target) { S.liveDone.add(q.id); questToast(q); }
    });
  }
  function questToast(q) {
    const el = $("questToast");
    el.style.setProperty("--c", q.badge.color);
    el.innerHTML = badgeIcon(q.badge, Math.max(0, q.badge.tier), "mini") + '<div><div class="qt-k">QUEST COMPLETE</div><div class="qt-n">' + esc(q.title) + "</div></div>";
    el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
    sfx("quest");
  }
  function sfx(name) { if (root.SkimAudio) root.SkimAudio.play(name); }

  // ----- After the run: each new badge or tier is revealed in turn -----
  function revealBadges(list) {
    revealQueue = revealQueue.concat(list);
    if (!revealTimer) nextReveal();
  }
  function nextReveal() {
    if ($("hsScreen").classList.contains("show")) { revealTimer = setTimeout(nextReveal, 300); return; }   // after the high score screen
    const el = $("badgeReveal"), u = revealQueue.shift();
    if (!u || game.state !== "dead") { el.classList.remove("show"); revealTimer = null; revealQueue = []; return; }
    if (u.lives) {   // streak lives milestone: a big heart
      el.style.setProperty("--c", "#ff7a3d"); el.style.setProperty("--m", "#ffb27a");
      el.innerHTML = '<div class="br-ring"></div><div class="br-heart">' + G(HEART) + "<b>+" + u.lives + "</b></div>" +
        '<div class="br-k">DAY ' + u.day + ' STREAK</div><div class="br-n">+' + u.lives + " STREAK " + (u.lives === 1 ? "LIFE" : "LIVES") + "</div>";
      el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
      sfx("newBest");
      revealTimer = setTimeout(nextReveal, 2600);
      return;
    }
    const b = Q.badgeFor(u.id);
    el.style.setProperty("--c", b.color);
    el.style.setProperty("--m", Q.TIERS[u.tier].metal);
    el.innerHTML = '<div class="br-ring"></div>' + badgeIcon(b, u.tier, "big") +
      '<div class="br-k">' + (u.tier === 0 ? "NEW BADGE" : tierName(u.tier).toUpperCase() + " BADGE") + '</div><div class="br-n">' + esc(b.name) + "</div>";
    el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
    sfx("badge");
    revealTimer = setTimeout(nextReveal, 2600);
  }
  function stopReveal() { clearTimeout(revealTimer); revealTimer = null; revealQueue = []; $("badgeReveal").classList.remove("show"); }

  // ----- The Quests panel -----
  function openQuests() {
    show("questPanel");
    $("questBtn").classList.remove("has-new");
    const st = $("questStatus");
    st.textContent = ""; st.className = "lb-status";
    S.quests = Demo.view();
    renderQuests(S.quests);
  }

  // ----- Streak card: a flame that grows with the streak, the road to the next streak lives, banked hearts -----
  const HEART = "M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z";
  const FLAME_BIG = "M24 4c1 8 10 12 10 22a10 10 0 0 1-20 0c0-6 4-9 4-13 2.4 2 4 4.4 4 7 3-5 2-11 2-16z";
  const FLAME_CORE = "M24 24c.5 3 4 5 4 9a4 4 0 0 1-8 0c0-2.5 1.5-3.5 1.5-5 1 .8 1.6 1.7 1.6 2.7.9-1.7.9-4 .9-6.7z";
  // Flame stages: grows at 7 days, burns hotter at 14, turns blue at 30. Grey when the streak is at risk or not started.
  const flameStage = n => (n >= 30 ? "f4" : n >= 14 ? "f3" : n >= 7 ? "f2" : n >= 1 ? "f1" : "f0");
  function bigFlame(n, risk) {
    return '<div class="sflame ' + flameStage(n) + (risk ? " risk" : "") + '"><svg viewBox="0 0 48 48" aria-hidden="true"><path class="fo" d="' + FLAME_BIG +
      '"/><path class="fi" d="' + FLAME_CORE + '"/></svg></div>';
  }
  function hearts(n, max) {
    const shown = Math.min(n, max || 6);
    return '<span class="hearts">' + Array.from({ length: shown }, () => G(HEART)).join("") + (n > shown ? '<b class="hx">+' + (n - shown) + "</b>" : "") + "</span>";
  }
  // The current 3-day block of the streak (days 1-3, 4-6 ...), with today and the reward box at its end
  function streakRoad(r) {
    const n = r.streak, counted = r.todayCounted;
    const B = Q.STREAK_BLOCK, start = counted && n > 0 && n % B === 0 ? n - B : B * Math.floor(n / B);
    let out = "";
    for (let d = start + 1; d <= start + B; d++) {
      const lit = d <= n, today = counted ? d === n : d === n + 1, reward = d === start + B;
      const lives = Q.streakLives(d);
      out += '<div class="rd' + (lit ? " lit" : "") + (today ? " today" : "") + (reward ? " reward" : "") + '">' +
        (reward ? '<div class="rd-gift">' + G(HEART) + "<b>+" + lives + "</b></div>" : G(Q.GLYPH_PATHS.flame)) +
        '<span class="rd-d">' + (today ? "TODAY" : "DAY " + d) + "</span></div>";
    }
    return '<div class="road">' + out + "</div>";
  }
  function streakCard(r) {
    const n = r.streak, risk = n > 0 && !r.todayCounted, doneToday = r.daily.filter(q => q.done).length;
    const status = r.todayCounted ? "Today counts. Come back tomorrow to keep it going."
      : risk ? 'Streak ends in <b id="qsRisk">' + fmtLeft(r.dailyResetAt - r.serverTime) + "</b>. Finish today to keep it."
      : "Finish 3 dailies and fly 4 minutes today to start your streak.";
    return '<div class="qstreak' + (n ? " on" : "") + (risk ? " at-risk" : "") + '">' +
      '<div class="qs-hero">' + bigFlame(n, risk || !n) +
        '<div class="qs-mid"><div class="qs-big">' + n + '<span>DAY STREAK</span></div><div class="qs-d">' + status + "</div></div>" +
        '<div class="qs-best"><span>BEST</span><b>' + r.bestStreak + "</b><span>DAYS</span></div></div>" +
      '<div class="qs-req"><div class="qr' + (doneToday === 3 ? " ok" : "") + '"><span>Dailies</span><b>' + doneToday + " / 3</b>" +
          '<i style="width:' + Math.round((doneToday / 3) * 100) + '%"></i></div>' +
        '<div class="qr' + (r.playMsToday >= r.streakPlayMs ? " ok" : "") + '"><span>Flown today</span><b>' + fmtClock(Math.min(r.playMsToday, r.streakPlayMs)) + " / " + fmtClock(r.streakPlayMs) + "</b>" +
          '<i style="width:' + Math.min(100, Math.round((r.playMsToday / r.streakPlayMs) * 100)) + '%"></i></div></div>' +
      streakRoad(r) +
      '<div class="qs-lives" title="Every 3 days in a row banks streak lives: 3 days +1, 6 days +2, 9 days +3, and so on. They are saved to your account and used after your Stardust lives.">' +
        '<div class="ql-h">STREAK LIVES</div>' + (r.bankLives ? hearts(r.bankLives) : '<span class="ql-none">None banked yet</span>') +
        '<div class="ql-next">Next: ' + G(HEART) + "<b>+" + r.nextLives.lives + "</b> at day " + r.nextLives.at + "</div></div>" +
      (r.nextStreakBadge ? '<div class="qs-d qs-badge-next">Streak badge: next tier at ' + r.nextStreakBadge + " days in a row.</div>" : "") +
    "</div>";
  }

  function renderQuests(r) {
    const skew = r.serverTime - Date.now();
    const doneToday = r.daily.filter(q => q.done).length;
    const mine = {};
    r.badges.forEach(b => { mine[b.id] = b; });
    const all = Q.allBadges().sort((a, b) => (a.id === "streak" ? -1 : b.id === "streak" ? 1 : 0));
    $("questBody").innerHTML = streakCard(r) +
      '<div class="qhead"><span>DAILY</span><span class="qreset" id="qResetDay"></span></div>' +
      r.daily.map(questCard).join("") +
      '<div class="qhead"><span>WEEKLY</span><span class="qreset" id="qResetWeek"></span></div>' +
      questCard(r.weekly) +
      '<div class="qhead"><span>BADGES</span><span class="qreset">' + r.badges.length + " / " + all.length + "</span></div>" +
      '<div class="qtiers">' + Q.TIERS.map((t, k) => badgeIcon({ color: "#a9b1c2", glyph: "star" }, k, "mini") + "<span>" + t.name + "</span>").join("") + "</div>" +
      '<div class="qbadges">' + all.map(b => '<button class="qb' + (mine[b.id] ? " on" : "") + (r.pin === b.id ? " pinned" : "") + '" data-id="' + b.id + '" title="' + esc(b.name) + '">' +
        badgeIcon(b, mine[b.id] ? mine[b.id].tier : -1) + (r.pin === b.id ? '<span class="qpin">' + GLYPHS.pin + "</span>" : "") + "</button>").join("") + "</div>" +
      '<div class="qbinfo" id="qbInfo">Tap a badge to see how to earn it and how rare it is.</div>' +
      '<p class="lb-rule">Quests and badges are kept on this device. Dailies reset at 00:00 UTC, the weekly quest on Monday. Badges level up: Bronze, Silver, Gold, Platinum.</p>';
    [...document.querySelectorAll("#questBody .qb")].forEach(el => { el.onclick = () => badgeInfo(r, el.dataset.id); });
    const tick = () => {
      const now = Date.now() + skew;
      if (now >= r.dailyResetAt) { openQuests(); return; }
      if ($("qsRisk")) $("qsRisk").textContent = fmtLeft(r.dailyResetAt - now);
      $("qResetDay").textContent = "New quests in " + fmtLeft(r.dailyResetAt - now);
      $("qResetWeek").textContent = "Resets in " + fmtLeft(r.weeklyResetAt - now);
    };
    clearInterval(questTimer);
    tick();
    questTimer = setInterval(tick, 30000);
  }

  function badgeInfo(r, id) {
    const b = r.badges.find(x => x.id === id) || Object.assign(Q.badgeFor(id), { tier: -1, count: 0, best: 0 });
    const streak = id === "streak", steps = Q.tierSteps(id);
    const have = streak ? b.best : b.count, k = b.tier + 1;
    const next = k < steps.length ? "Next: " + Q.TIERS[k].name + " at " + steps[k] + (streak ? " days in a row (best " + have + ")" : " completions (" + have + "/" + steps[k] + ")") : "Top tier reached";
    const pct = r.rarity[id] || 0;
    const rare = !r.players ? "" : pct > 0 ? "Earned by " + (pct < 1 ? "<1" : Math.round(pct)) + "% of pilots &middot; " + Q.rarity(pct) : "No pilot has earned this yet";
    $("qbInfo").innerHTML = '<div class="qi-top">' + badgeIcon(b, b.tier) + '<div><b>' + esc(b.name) + "</b>" +
      (b.tier >= 0 ? ' <span class="qi-tier" style="--m:' + Q.TIERS[b.tier].metal + '">' + tierName(b.tier).toUpperCase() + "</span>" : ' <span class="qi-lock">NOT EARNED</span>') +
      '<div class="qi-d">' + esc(b.desc) + "</div><div class=\"qi-d\">" + next + "</div>" + (rare ? '<div class="qi-r">' + rare + "</div>" : "") + "</div></div>";
    if (b.tier >= 0) {
      const btn = document.createElement("button");
      btn.className = "ghost qi-pin";
      btn.textContent = r.pin === id ? "Unpin this badge" : "Pin this badge";
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          const want = r.pin === id ? null : id;
          const out = { pin: Demo.setPin(want) };
          if (S.token) apiCall("/quests/pin", { badge: want }, S.token).catch(() => null);
          r.pin = out.pin;
          renderQuests(r);
          badgeInfo(r, id);
        } catch (e) { btn.disabled = false; btn.textContent = e.message; }
      };
      $("qbInfo").appendChild(btn);
    }
  }
  // The pinned badge with its tier, for the leaderboard and the run card
  function myPin() {
    const r = S.quests, b = r && r.pin && r.badges.find(x => x.id === r.pin);
    return b ? { id: b.id, tier: b.tier } : null;
  }

  root.SkimUI = { start, _state: S, _game: () => game };
})(window);
