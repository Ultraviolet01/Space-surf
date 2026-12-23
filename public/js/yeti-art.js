/*
 * Mystic Yeti side and back views, drawn in the collection's style: thick black outlines, flat colour,
 * a pink face patch with heavy lids, a pig snout, big lips and shaggy fur. The front view is the NFT's own art.
 *
 * Every Yeti is a stack of its traits (Fur, Head Gear, Accessories, Eyes, Mouth, Face Pads), so each trait is
 * drawn here once per view and a Yeti's views are built from its own traits. Canvas is 256x256: the rider sits
 * in the rocket seat with the shoulders at the bottom edge.
 *   draw(view, traits, number) -> canvas       view: "side" (facing left), "back" or "front" (portrait)
 *   LOFI: the traits of the built-in Lofi Yeti, who rides the rocket for anyone without a Mystic Yeti
 */
(function (root) {
  const SIZE = 256, INK = "#151515", OUT = 6;
  let ink = INK;   // the outline colour: black, except for glowing one-of-ones (neon, hologram, gold outline...)

  function newCanvas() { const c = document.createElement("canvas"); c.width = c.height = SIZE; return c; }

  // ---------- pens ----------
  function pen(g) {
    g.lineJoin = "round"; g.lineCap = "round";
    return {
      // fill can be a colour or a function(g) that paints inside the current path (clipped)
      shape(fill, path, width = OUT) {
        g.beginPath(); path(); g.closePath();
        if (typeof fill === "function") { g.save(); g.clip(); fill(g); g.restore(); g.beginPath(); path(); g.closePath(); }
        else { g.fillStyle = fill; g.fill(); }
        g.lineWidth = width; g.strokeStyle = ink; g.stroke();
      },
      line(pts, width = 4, col = ink) {
        g.beginPath(); g.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 4) g.quadraticCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]);
        g.lineWidth = width; g.strokeStyle = col; g.stroke();
      },
    };
  }
  // A shaggy outline round an ellipse: tufts that point outwards (fur)
  function shag(g, cx, cy, rx, ry, tufts, from = 0, to = Math.PI * 2, jag = 0.16) {
    const n = tufts, step = (to - from) / n;
    for (let i = 0; i <= n; i++) {
      const a = from + i * step, r = i % 2 ? 1 + jag : 1;
      const x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r;
      if (i === 0) g.moveTo(x, y);
      else {
        const m = a - step / 2;
        g.quadraticCurveTo(cx + Math.cos(m) * rx * (1 + jag * 0.4), cy + Math.sin(m) * ry * (1 + jag * 0.4), x, y);
      }
    }
  }

  // ---------- Fur ----------
  // Each fur paints the inside of a fur shape. Streaks give the hand-drawn hair texture.
  function streaks(g, col, n = 26, seed = 7) {
    let s = seed;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    g.strokeStyle = col; g.lineCap = "round";
    for (let i = 0; i < n; i++) {
      const x = rnd() * SIZE, y = rnd() * SIZE, l = 10 + rnd() * 22;
      g.lineWidth = 2 + rnd() * 2.5;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l * 0.6, y + 2, x + l, y - 3); g.stroke();
    }
  }
  // Simple furs: a base colour with darker hair streaks and lighter highlights
  const plain = (base, dark, light) => (g) => { g.fillStyle = base; g.fillRect(0, 0, SIZE, SIZE); streaks(g, dark, 30, 3); streaks(g, light, 18, 11); };
  function lines(g, col, w, fn) { g.strokeStyle = col; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); fn(); g.stroke(); }
  // Each fur: paint (the hair) and muzzle (the colour of the lower face, which follows the fur in the collection)
  const FUR = {
    "Gray": { paint: plain("#8b8b8f", "#5c5c62", "rgba(255,255,255,0.55)"), muzzle: "#8e8e92" },
    "Light Purple": { paint: plain("#b996f3", "#7a4fc6", "rgba(255,255,255,0.5)"), muzzle: "#8a56d2" },
    "Pink": { paint: plain("#f59be6", "#c056b8", "rgba(255,255,255,0.55)"), muzzle: "#c851b2" },
    "Orange": { paint: plain("#ea7b12", "#8f4a0a", "rgba(255,214,150,0.6)"), muzzle: "#c8650c" },
    "Fuscia": { paint: plain("#cf8ff2", "#8d58c9", "rgba(255,230,255,0.55)"), muzzle: "#a7a6d8" },
    "White": { paint: plain("#f6f6f8", "#c6d2e6", "rgba(170,195,235,0.55)"), muzzle: "#e6eaf1" },
    "Beige": { paint: plain("#f6d9c5", "#d09a78", "rgba(255,255,255,0.6)"), muzzle: "#e2b79b" },
    "Blue": { paint: plain("#1e5b9d", "#0c2e5a", "rgba(88,200,248,0.6)"), muzzle: "#1d4f8d" },
    "BAYC Gold": { paint: plain("#f6b93a", "#d4822a", "rgba(255,240,170,0.8)"), muzzle: "#f0a43a" },
    "Super Saiyan 4": { paint: plain("#d62a4a", "#8a1029", "rgba(255,150,170,0.55)"), muzzle: "#f8d2c0" },
    "Emerald": { paint: plain("#2fd3b1", "#12917c", "rgba(200,255,240,0.6)"), muzzle: "#9eecd1" },
    "Tie Dye": {
      paint: (g) => {
        const gr = g.createLinearGradient(0, 0, SIZE, SIZE);
        gr.addColorStop(0, "#f06ee6"); gr.addColorStop(0.3, "#b77ef0"); gr.addColorStop(0.55, "#6fc3e8");
        gr.addColorStop(0.75, "#e58ad8"); gr.addColorStop(1, "#56c9b8");
        g.fillStyle = gr; g.fillRect(0, 0, SIZE, SIZE);
        streaks(g, "rgba(255,255,255,0.75)", 34);
      }, muzzle: "#ffdcf0" },
    "RGB": {
      paint: (g) => {
        const gr = g.createLinearGradient(0, 0, SIZE, SIZE * 0.6);
        ["#ff5a5a", "#ffb43c", "#f4f05a", "#5ae07a", "#4ab8ff", "#8a6cff", "#ff5ad2"].forEach((c, i, l) => gr.addColorStop(i / (l.length - 1), c));
        g.fillStyle = gr; g.fillRect(0, 0, SIZE, SIZE); streaks(g, "rgba(255,255,255,0.6)", 26);
      }, muzzle: "#9cc1a8" },
    "Ice": {
      paint: (g) => {
        g.fillStyle = "#6fc1e2"; g.fillRect(0, 0, SIZE, SIZE); streaks(g, "#3f8fc0", 22, 5);
        lines(g, "rgba(255,255,255,0.85)", 2.5, () => { for (let i = 0; i < 9; i++) { const x = 20 + i * 27, y = 30 + (i * 53) % 200;
          g.moveTo(x, y); g.lineTo(x + 14, y + 10); g.lineTo(x + 8, y + 26); g.moveTo(x + 14, y + 10); g.lineTo(x + 30, y + 6); } });
      }, muzzle: "#6ab8de" },
    "Water": {
      paint: (g) => {
        g.fillStyle = "#62d8f8"; g.fillRect(0, 0, SIZE, SIZE);
        lines(g, "#2a8fd2", 4, () => { for (let y = 10; y < SIZE; y += 22) { g.moveTo(0, y); for (let x = 0; x < SIZE; x += 32) g.quadraticCurveTo(x + 8, y - 8, x + 16, y), g.quadraticCurveTo(x + 24, y + 8, x + 32, y); } });
        streaks(g, "rgba(255,255,255,0.8)", 20, 9);
      }, muzzle: "#6fd8f6" },
    "Circuit Board": {
      paint: (g) => {
        g.fillStyle = "#0c2c30"; g.fillRect(0, 0, SIZE, SIZE);
        lines(g, "#1bc4b2", 3, () => { for (let i = 0; i < 16; i++) { const x = (i * 37) % SIZE, y = (i * 61) % SIZE;
          g.moveTo(x, y); g.lineTo(x, y + 24); g.lineTo(x + 18, y + 42); g.lineTo(x + 40, y + 42); } });
        g.fillStyle = "#1bc4b2"; for (let i = 0; i < 16; i++) { g.beginPath(); g.arc(((i * 37) % SIZE) + 40, ((i * 61) % SIZE) + 42, 4, 0, Math.PI * 2); g.fill(); }
      }, muzzle: "#1fbfb8" },
    "Cave Painting": {
      paint: (g) => {
        g.fillStyle = "#5b3112"; g.fillRect(0, 0, SIZE, SIZE); streaks(g, "#3a1d08", 26, 4);
        lines(g, "#e0a24a", 4, () => { for (let i = 0; i < 7; i++) { const x = 14 + (i * 41) % 220, y = 20 + (i * 67) % 210;
          g.moveTo(x, y + 14); g.lineTo(x + 10, y); g.lineTo(x + 20, y + 14); g.moveTo(x + 10, y); g.lineTo(x + 10, y + 26); } });
      }, muzzle: "#4a2a0c" },
    "Cosmic Outline": {
      paint: (g) => {
        g.fillStyle = "#1c1952"; g.fillRect(0, 0, SIZE, SIZE); streaks(g, "rgba(170,40,240,0.8)", 24, 6);
        g.fillStyle = "#ffffff"; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc((i * 47) % SIZE, (i * 83) % SIZE, i % 5 ? 1.4 : 2.6, 0, Math.PI * 2); g.fill(); }
      }, muzzle: "#a48fe0" },
  };
  // One-of-one Mystic Yetis have no Fur trait: their fur is painted from their own NFT art (set by draw)
  let artFur = null;
  const furOf = (name) => FUR[name] || artFur || FUR["White"];
  const furFill = (name) => furOf(name).paint;
  function furFromArt(img) {
    // The art's most common colours, leaving out the background (the colour of the corners) and the black outlines:
    // the first is the fur, the second the lower face.
    const c = newCanvas(), g = c.getContext("2d"); g.drawImage(img, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data, key = (i) => ((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5);
    const bg = new Set([0, 63, 64 * 63, 64 * 64 - 1].map((k) => key(k * 4))), count = {}, sum = {};
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] + d[i + 1] + d[i + 2] < 110) continue;
      const k = key(i); if (bg.has(k)) continue;
      count[k] = (count[k] || 0) + 1; const t = sum[k] || (sum[k] = [0, 0, 0]); t[0] += d[i]; t[1] += d[i + 1]; t[2] += d[i + 2];
    }
    const top = Object.keys(count).sort((x, y) => count[y] - count[x]);
    const col = (k, m = 1) => k === undefined ? "#e9e9ef" : "#" + sum[k].map((v) => Math.min(255, Math.round((v / count[k]) * m)).toString(16).padStart(2, "0")).join("");
    return { paint: plain(col(top[0]), col(top[0], 0.62), "rgba(255,255,255,0.5)"), muzzle: col(top[1] !== undefined ? top[1] : top[0]) };
  }


  // ---------- Face ----------
  // Face Pads colour the upper face (round the eyes) and the snout; the lower face follows the fur
  const PADS = { Pink: "#f7a5b5", Purple: "#a990de", Blue: "#5ba0da" };

  // ---------- Head Gear ----------
  // Drawn from behind, on the back view's head (centre 128,116, about 160 wide; the crown of the head is at y 40).
  // The three-quarter view uses the same drawing, turned a little.
  const spots = (base, spot, r = 6, n = 40) => (g) => { g.fillStyle = base; g.fillRect(0, 0, SIZE, SIZE); g.fillStyle = spot;
    for (let i = 0; i < n; i++) { g.beginPath(); g.ellipse((i * 53) % SIZE, (i * 29 + (i % 3) * 11) % 120, r, r * 0.75, i, 0, Math.PI * 2); g.fill(); } };
  const cheetah = (g) => { spots("#d9a35a", "#3a2412", 6, 60)(g); };
  const snake = (g) => { g.fillStyle = "#8a6a4a"; g.fillRect(0, 0, SIZE, SIZE); g.strokeStyle = "#4a3422"; g.lineWidth = 2;
    for (let y = 0; y < 120; y += 9) for (let x = (y / 9) % 2 ? 6 : 0; x < SIZE; x += 12) { g.beginPath(); g.ellipse(x, y, 6, 5, 0, 0, Math.PI * 2); g.stroke(); } };
  const tieDye = (g) => { const gr = g.createLinearGradient(40, 0, 216, 120); ["#5a7cff", "#b45aff", "#5ad2ff", "#8a5aff"].forEach((c, i) => gr.addColorStop(i / 3, c)); g.fillStyle = gr; g.fillRect(0, 0, SIZE, SIZE); };
  function bucket(p, g, fill) {
    p.shape(fill, () => { g.moveTo(70, 74); g.quadraticCurveTo(66, 26, 128, 22); g.quadraticCurveTo(190, 26, 186, 74); });
    p.shape(fill, () => { g.moveTo(40, 92); g.quadraticCurveTo(60, 66, 128, 68); g.quadraticCurveTo(196, 66, 216, 92); g.quadraticCurveTo(128, 104, 40, 92); });
  }
  function bandana(p, g, fill, knot) {
    p.shape(fill, () => { g.moveTo(52, 70); g.quadraticCurveTo(60, 32, 128, 30); g.quadraticCurveTo(196, 32, 204, 70); g.quadraticCurveTo(128, 82, 52, 70); });
    p.shape(fill, () => { g.moveTo(48, 66); g.quadraticCurveTo(128, 80, 208, 66); g.lineTo(206, 84); g.quadraticCurveTo(128, 98, 50, 84); });
    // the knot at the back of the head, with two tails
    p.shape(fill, () => { g.moveTo(120, 82); g.quadraticCurveTo(104, 112, 98, 130); g.lineTo(114, 128); g.lineTo(126, 92); });
    p.shape(fill, () => { g.moveTo(136, 82); g.quadraticCurveTo(152, 112, 160, 128); g.lineTo(144, 130); g.lineTo(130, 92); });
    p.shape(knot || fill, () => { g.ellipse(128, 86, 12, 10, 0, 0, Math.PI * 2); });
  }
  function headband(p, g, col) {
    p.shape(col, () => { g.moveTo(46, 70); g.quadraticCurveTo(128, 86, 210, 70); g.lineTo(208, 90); g.quadraticCurveTo(128, 106, 48, 90); });
  }
  function mask(p, g, edge, strap) {   // a face mask seen from behind: its edge round the face and a strap across the back of the head
    p.shape(edge, () => { g.moveTo(40, 80); g.quadraticCurveTo(30, 124, 50, 160); g.lineTo(62, 156); g.quadraticCurveTo(48, 122, 56, 84); });
    p.shape(edge, () => { g.moveTo(216, 80); g.quadraticCurveTo(226, 124, 206, 160); g.lineTo(194, 156); g.quadraticCurveTo(208, 122, 200, 84); });
    p.shape(strap, () => { g.moveTo(50, 108); g.quadraticCurveTo(128, 124, 206, 108); g.lineTo(206, 120); g.quadraticCurveTo(128, 136, 50, 120); }, 4);
  }
  const HEAD = {
    "Cowboy Hat": {
      back(p, g) {
        p.shape("#83553a", () => { g.moveTo(76, 66); g.quadraticCurveTo(72, 22, 104, 12); g.quadraticCurveTo(128, 22, 152, 12); g.quadraticCurveTo(184, 22, 180, 66); });
        p.shape("#e35d12", () => { g.moveTo(76, 56); g.lineTo(180, 56); g.lineTo(180, 66); g.lineTo(76, 66); });
        p.shape("#6a4029", () => { g.moveTo(14, 62); g.quadraticCurveTo(20, 80, 60, 78); g.quadraticCurveTo(128, 84, 196, 78); g.quadraticCurveTo(236, 80, 242, 62);
          g.quadraticCurveTo(230, 72, 196, 68); g.quadraticCurveTo(128, 74, 60, 68); g.quadraticCurveTo(26, 72, 14, 62); });
      },
    },
    "Blue Headband (SUI OG)": { back(p, g) { headband(p, g, "#3f8ee8"); p.shape("#3f8ee8", () => { g.moveTo(124, 96); g.lineTo(110, 132); g.lineTo(122, 134); g.lineTo(130, 98); }, 4); p.shape("#3f8ee8", () => { g.moveTo(132, 96); g.lineTo(150, 130); g.lineTo(138, 134); g.lineTo(128, 98); }, 4); } },
    "Gray Yin And Yang Bandana": { back(p, g) { bandana(p, g, "#8c8f96"); } },
    "Red Yin And Yang Bandana": { back(p, g) { bandana(p, g, "#d8323c"); } },
    "Tie Dye Bandana": { back(p, g) { bandana(p, g, tieDye); } },
    "Lofi Bucket Hat": { back(p, g) { bucket(p, g, "#3f8ee8"); } },
    "Snakeskin Bucket Hat": { back(p, g) { bucket(p, g, snake); } },
    "Cheetah Bucket Hat": { back(p, g) { bucket(p, g, cheetah); } },
    "Lofi Plushie Hat": {   // a white plush yeti hood over the head and down the back
      back(p, g) {
        p.shape((g2) => { g2.fillStyle = "#f6f7fb"; g2.fillRect(0, 0, SIZE, SIZE); streaks(g2, "#cfd8ea", 24, 5); },
          () => shag(g, 128, 92, 92, 74, 34, Math.PI * 0.95, Math.PI * 2.05, 0.18));
        p.shape("#f6f7fb", () => { g.moveTo(40, 96); g.quadraticCurveTo(30, 150, 52, 186); g.lineTo(70, 180); g.quadraticCurveTo(56, 140, 62, 100); });
        p.shape("#f6f7fb", () => { g.moveTo(216, 96); g.quadraticCurveTo(226, 150, 204, 186); g.lineTo(186, 180); g.quadraticCurveTo(200, 140, 194, 100); });
      },
    },
    "Halo": { back(p, g) { g.save(); g.shadowColor = "#ffe27a"; g.shadowBlur = 16; p.shape("#ffd84a", () => { g.ellipse(128, 22, 62, 12, 0, 0, Math.PI * 2); g.moveTo(178, 22); g.ellipse(128, 22, 48, 6, 0, 0, Math.PI * 2, true); }, 4); g.restore(); } },
    "Crown": {
      back(p, g) {
        p.shape("#f6c234", () => { g.moveTo(78, 62); g.lineTo(74, 18); g.lineTo(96, 40); g.lineTo(112, 10); g.lineTo(128, 38); g.lineTo(144, 10); g.lineTo(160, 40); g.lineTo(182, 18); g.lineTo(178, 62); g.quadraticCurveTo(128, 72, 78, 62); });
        [[96, 52, "#e23b4a"], [128, 56, "#3fa0ff"], [160, 52, "#3fd08a"]].forEach(([x, y, c]) => p.shape(c, () => { g.arc(x, y, 6, 0, Math.PI * 2); }, 3));
      },
    },
    "Viking Helmet": {
      back(p, g) {
        p.shape("#ece4d2", () => { g.moveTo(66, 58); g.quadraticCurveTo(30, 40, 22, 6); g.quadraticCurveTo(52, 26, 80, 42); });
        p.shape("#ece4d2", () => { g.moveTo(190, 58); g.quadraticCurveTo(226, 40, 234, 6); g.quadraticCurveTo(204, 26, 176, 42); });
        p.shape("#8a8d94", () => { g.moveTo(54, 82); g.quadraticCurveTo(52, 24, 128, 20); g.quadraticCurveTo(204, 24, 202, 82); });
        p.shape("#5d6068", () => { g.moveTo(52, 74); g.quadraticCurveTo(128, 88, 204, 74); g.lineTo(204, 88); g.quadraticCurveTo(128, 102, 52, 88); });
        g.fillStyle = "#d0d3da"; [70, 98, 128, 158, 186].forEach((x) => { g.beginPath(); g.arc(x, 84 + Math.abs(128 - x) * -0.08, 3.5, 0, Math.PI * 2); g.fill(); });
      },
    },
    "Russian Toboggan": {
      back(p, g) {
        p.shape("#7a4e34", () => { g.moveTo(52, 86); g.quadraticCurveTo(48, 20, 128, 18); g.quadraticCurveTo(208, 20, 204, 86); });
        p.shape("#d9b896", () => { g.moveTo(44, 70); g.quadraticCurveTo(36, 120, 50, 150); g.lineTo(72, 146); g.quadraticCurveTo(60, 116, 64, 80); });
        p.shape("#d9b896", () => { g.moveTo(212, 70); g.quadraticCurveTo(220, 120, 206, 150); g.lineTo(184, 146); g.quadraticCurveTo(196, 116, 192, 80); });
        p.shape("#d9b896", () => { g.moveTo(54, 78); g.quadraticCurveTo(128, 94, 202, 78); g.lineTo(202, 94); g.quadraticCurveTo(128, 110, 54, 94); });
      },
    },
    "Fishbowl": {
      back(p, g) {
        g.save(); g.globalAlpha = 0.28; g.fillStyle = "#bfefff"; g.beginPath(); g.arc(128, 110, 104, 0, Math.PI * 2); g.fill(); g.restore();
        g.lineWidth = 5; g.strokeStyle = INK; g.beginPath(); g.arc(128, 110, 104, 0, Math.PI * 2); g.stroke();
        p.shape("rgba(220,248,255,0.85)", () => { g.ellipse(128, 12, 54, 9, 0, 0, Math.PI * 2); }, 4);
        g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 6; g.beginPath(); g.arc(128, 110, 88, Math.PI * 1.15, Math.PI * 1.4); g.stroke();
      },
    },
    "Storm Cloud": {
      back(p, g) {
        p.shape("#fff04a", () => { g.moveTo(140, 30); g.lineTo(124, 54); g.lineTo(136, 54); g.lineTo(122, 78); g.lineTo(150, 46); g.lineTo(138, 46); g.lineTo(150, 30); }, 4);
        p.shape("#9aa1ad", () => { g.moveTo(60, 34); g.arc(78, 26, 18, Math.PI * 0.6, Math.PI * 1.5); g.arc(108, 12, 22, Math.PI, Math.PI * 1.9); g.arc(146, 12, 24, Math.PI * 1.1, Math.PI * 1.95);
          g.arc(180, 24, 18, Math.PI * 1.3, Math.PI * 0.4); g.lineTo(60, 42); });
      },
    },
    "Make Crypto Great Again Hat": {
      back(p, g) {
        p.shape("#d8323c", () => { g.moveTo(56, 78); g.quadraticCurveTo(52, 22, 128, 20); g.quadraticCurveTo(204, 22, 200, 78); g.quadraticCurveTo(128, 90, 56, 78); });
        p.shape("#f2efe6", () => { g.moveTo(108, 80); g.quadraticCurveTo(128, 60, 148, 80); g.quadraticCurveTo(128, 86, 108, 80); }, 4);   // the strap opening
        p.line([128, 22, 128, 50, 128, 62], 3);
      },
    },
    "Spinner Hat": {
      back(p, g) {
        const cols = ["#f6c234", "#3f8ee8", "#d8323c", "#3fd08a"];
        cols.forEach((c, i) => p.shape(c, () => { const a0 = Math.PI + (i * Math.PI) / 4, a1 = a0 + Math.PI / 4; g.moveTo(128, 76); g.ellipse(128, 76, 74, 54, 0, a0, a1); }, 4));
        p.line([128, 22, 128, 12, 128, 4], 4);
        p.shape("#d8323c", () => { g.ellipse(104, 6, 24, 5, 0.1, 0, Math.PI * 2); }, 3); p.shape("#3f8ee8", () => { g.ellipse(152, 6, 24, 5, -0.1, 0, Math.PI * 2); }, 3);
      },
    },
    "Satallite Dish": {
      back(p, g) {
        p.shape("#5d6068", () => { g.moveTo(150, 46); g.lineTo(168, 20); g.lineTo(176, 24); g.lineTo(160, 50); });
        p.shape("#3a3d44", () => { g.ellipse(184, 14, 30, 18, -0.6, 0, Math.PI * 2); }, 5);
        p.shape("#8a8d94", () => { g.arc(184, 14, 5, 0, Math.PI * 2); }, 3);
      },
    },
    "Arrow Head": {
      back(p, g) {
        p.shape("#9b6a3a", () => { g.moveTo(8, 60); g.lineTo(248, 52); g.lineTo(248, 58); g.lineTo(8, 66); }, 4);
        p.shape("#c7ccd6", () => { g.moveTo(0, 64); g.lineTo(22, 52); g.lineTo(22, 74); }, 4);
        p.shape("#e23b4a", () => { g.moveTo(228, 54); g.lineTo(250, 42); g.lineTo(246, 56); g.lineTo(252, 66); g.lineTo(228, 60); }, 4);
      },
    },
    "Mushrooms": {
      back(p, g) {
        [[84, 44, 14, "#d8323c"], [112, 28, 18, "#b5773e"], [146, 30, 16, "#d8323c"], [174, 46, 12, "#b5773e"]].forEach(([x, y, r, c]) => {
          p.shape("#f2efe6", () => { g.rect(x - 4, y, 8, 20); }, 3);
          p.shape(c, () => { g.moveTo(x - r, y + 2); g.quadraticCurveTo(x, y - r * 1.4, x + r, y + 2); }, 4);
          g.fillStyle = "#fff"; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, 2.5, 0, Math.PI * 2); g.fill();
        });
      },
    },
    "Headphones": {
      back(p, g) {
        p.shape("#2a2c33", () => { g.moveTo(42, 112); g.quadraticCurveTo(40, 22, 128, 20); g.quadraticCurveTo(216, 22, 214, 112); g.lineTo(202, 112);
          g.quadraticCurveTo(204, 34, 128, 32); g.quadraticCurveTo(52, 34, 54, 112); });
        p.shape("#2a2c33", () => { g.ellipse(46, 120, 20, 30, 0, 0, Math.PI * 2); }); p.shape("#2a2c33", () => { g.ellipse(210, 120, 20, 30, 0, 0, Math.PI * 2); });
      },
    },
    "MF Doom Mask": { back(p, g) { mask(p, g, "#7c8088", "#3a3d44"); } },
    "Hanya Mask": {
      back(p, g) {
        mask(p, g, "#c8202c", "#3a2a2a");
        p.shape("#c8202c", () => { g.moveTo(84, 56); g.quadraticCurveTo(70, 26, 82, 4); g.quadraticCurveTo(92, 30, 102, 50); });
        p.shape("#c8202c", () => { g.moveTo(172, 56); g.quadraticCurveTo(186, 26, 174, 4); g.quadraticCurveTo(164, 30, 154, 50); });
      },
    },
    "Obito Mask": { back(p, g) { mask(p, g, "#f08a24", "#3a2a2a"); } },
  };

  // ---------- Accessories (outfit) ----------
  // Drawn from behind on the shoulders (the fur body runs from y 192 to the bottom edge).
  const shirt = (p, g, fill, w = 0) => p.shape(fill, () => { g.moveTo(34 + w, 256); g.quadraticCurveTo(38 + w, 212, 80, 200); g.quadraticCurveTo(128, 208, 176, 200); g.quadraticCurveTo(218 - w, 212, 222 - w, 256); });
  const collar = (p, g, fill) => p.shape(fill, () => { g.moveTo(84, 200); g.quadraticCurveTo(128, 214, 172, 200); g.lineTo(168, 192); g.quadraticCurveTo(128, 204, 88, 192); }, 4);
  const pattern = (base, draw) => (g) => { g.fillStyle = base; g.fillRect(0, 0, SIZE, SIZE); draw(g); };
  const camo = pattern("#6fa2da", (g) => { [["#3f70aa", 18], ["#b4d2f2", 14], ["#2f5584", 10]].forEach(([c, r], k) => { g.fillStyle = c;
    for (let i = 0; i < 16; i++) { g.beginPath(); g.ellipse((i * 47 + k * 19) % SIZE, 190 + ((i * 31 + k * 13) % 70), r, r * 0.6, i, 0, Math.PI * 2); g.fill(); } }); });
  const checks = pattern("#1d1d22", (g) => { g.fillStyle = "#2e9a62"; for (let y = 180; y < SIZE; y += 16) for (let x = ((y - 180) / 16) % 2 ? 16 : 0; x < SIZE; x += 32) g.fillRect(x, y, 16, 16); });
  const hawaii = pattern("#f7a8c8", (g) => { for (let i = 0; i < 14; i++) { const x = (i * 41) % SIZE, y = 196 + ((i * 23) % 60);
    g.fillStyle = "#3fae6a"; g.beginPath(); g.ellipse(x, y, 12, 5, i, 0, Math.PI * 2); g.fill(); g.fillStyle = "#ffe07a"; g.beginPath(); g.arc(x + 9, y - 6, 4, 0, Math.PI * 2); g.fill(); } });
  const stripes80 = pattern("#6a4ad8", (g) => { [["#f6c234", 214], ["#e2453c", 228], ["#3fa0ff", 242]].forEach(([c, y]) => { g.fillStyle = c; g.fillRect(0, y, SIZE, 10); }); });
  const akatsuki = pattern("#141418", (g) => { [[80, 226], [170, 238], [128, 214]].forEach(([x, y]) => { g.fillStyle = "#d8202c"; g.strokeStyle = "#fff"; g.lineWidth = 3;
    g.beginPath(); g.arc(x - 9, y, 8, Math.PI * 0.5, Math.PI * 1.5); g.arc(x, y - 6, 9, Math.PI, 0); g.arc(x + 10, y, 8, Math.PI * 1.5, Math.PI * 0.5); g.closePath(); g.fill(); g.stroke(); }); });
  function chain(p, g, col, thick) {   // a chain round the back of the neck
    g.strokeStyle = INK; g.lineWidth = thick + 4; g.beginPath(); g.moveTo(78, 196); g.quadraticCurveTo(128, 212, 178, 196); g.stroke();
    g.strokeStyle = col; g.lineWidth = thick; g.setLineDash([thick * 1.2, thick * 0.6]); g.beginPath(); g.moveTo(78, 196); g.quadraticCurveTo(128, 212, 178, 196); g.stroke(); g.setLineDash([]);
  }
  const OUTFIT = {
    "Sui Basketball Jersey": {
      back(p, g, num) {
        p.shape("#4fa0ff", () => { g.moveTo(62, 256); g.lineTo(70, 206); g.quadraticCurveTo(100, 196, 128, 198); g.quadraticCurveTo(156, 196, 186, 206); g.lineTo(194, 256); });
        p.line([84, 204, 128, 212, 172, 204], 6, "#ffffff");
        g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
        g.font = "bold 17px Arial, sans-serif"; g.fillText("LOFI", 128, 228);
        g.font = "bold 22px Arial, sans-serif"; g.fillText(String(num || ""), 128, 245);
        g.textAlign = "start"; g.textBaseline = "alphabetic";
      },
    },
    "Lofi Hoodie": { back(p, g) { shirt(p, g, "#3e70b6"); p.shape("#335f9e", () => { g.ellipse(128, 202, 62, 18, 0, 0, Math.PI * 2); }); p.line([96, 204, 128, 214, 160, 204], 3); } },
    "Monkey Suit": { back(p, g) { shirt(p, g, "#a2643a"); p.shape("#8a5230", () => { g.ellipse(128, 202, 62, 18, 0, 0, Math.PI * 2); }); } },
    "Binance Shirt": { back(p, g) { shirt(p, g, "#1f1f24"); collar(p, g, "#1f1f24"); p.line([60, 246, 128, 250, 196, 246], 4, "#f3ba2f"); } },
    "Hawaiian Shirt": { back(p, g) { shirt(p, g, hawaii); collar(p, g, "#f7a8c8"); } },
    "Army Uniform": { back(p, g) { shirt(p, g, camo); collar(p, g, camo); } },
    "Lab Coat": { back(p, g) { shirt(p, g, "#f4f5f7"); collar(p, g, "#e4e6ea"); p.line([128, 214, 128, 236, 128, 256], 3); } },
    "I Love Greenland Shirt": { back(p, g) { shirt(p, g, "#f6f6f4", 4); p.line([92, 204, 128, 212, 164, 204], 3); } },
    "Walrus Protocol Shirt": { back(p, g) { shirt(p, g, "#f6f6f4", 4); p.line([92, 204, 128, 212, 164, 204], 3); } },
    "Prison Jumpsuit": { back(p, g) { shirt(p, g, "#f47a22"); collar(p, g, "#e06814"); } },
    "Trump Iconic Suit": { back(p, g) { shirt(p, g, "#23264f"); collar(p, g, "#f4f4f4"); p.line([128, 216, 128, 236, 128, 256], 3); } },
    "Vintage 80s Snow Suit": { back(p, g) { shirt(p, g, stripes80); collar(p, g, "#6a4ad8"); } },
    "Caveman Overall": { back(p, g) { p.shape(cheetah, () => { g.moveTo(40, 256); g.lineTo(60, 214); g.lineTo(150, 200); g.lineTo(186, 210); g.quadraticCurveTo(214, 226, 218, 256); }); } },
    "Demon Slayer Robe": { back(p, g) { shirt(p, g, checks); collar(p, g, "#1d1d22"); } },
    "Akatsuki Cloak": { back(p, g) { shirt(p, g, akatsuki); p.shape("#141418", () => { g.moveTo(74, 206); g.quadraticCurveTo(70, 182, 84, 172); g.lineTo(172, 172); g.quadraticCurveTo(186, 182, 182, 206); g.quadraticCurveTo(128, 214, 74, 206); }); } },
    "Astronaut Suit": {
      back(p, g) {
        shirt(p, g, "#eef0f4"); collar(p, g, "#c9ced8");
        p.shape("#c9ced8", () => { g.moveTo(84, 256); g.lineTo(88, 214); g.quadraticCurveTo(128, 206, 168, 214); g.lineTo(172, 256); });   // the life-support pack
        p.shape("#3fa0ff", () => { g.rect(104, 226, 48, 12); }, 3); p.shape("#e2453c", () => { g.arc(112, 248, 4, 0, Math.PI * 2); }, 2); p.shape("#3fd08a", () => { g.arc(144, 248, 4, 0, Math.PI * 2); }, 2);
      },
    },
    "Fanny PacK": { back(p, g) { p.shape("#2e7bd6", () => { g.moveTo(52, 206); g.lineTo(64, 198); g.lineTo(224, 248); g.lineTo(218, 256); }, 4); } },
    "Lofi Snowboard": {
      back(p, g) {
        g.save(); g.translate(128, 228); g.rotate(-0.5);
        p.shape((g2) => { g2.fillStyle = "#3f8ee8"; g2.fillRect(-200, -200, 400, 400); g2.strokeStyle = "rgba(255,255,255,0.8)"; g2.lineWidth = 2;
          for (let i = -4; i < 5; i++) { g2.beginPath(); g2.moveTo(i * 26, -14); g2.lineTo(i * 26 + 10, 0); g2.lineTo(i * 26 + 4, 14); g2.stroke(); } },
          () => { g.moveTo(-118, -16); g.quadraticCurveTo(-134, 0, -118, 16); g.lineTo(118, 16); g.quadraticCurveTo(134, 0, 118, -16); });
        g.restore();
        p.shape("#26262c", () => { g.moveTo(70, 200); g.lineTo(82, 196); g.lineTo(96, 256); g.lineTo(84, 256); }, 3);
        p.shape("#26262c", () => { g.moveTo(186, 200); g.lineTo(174, 196); g.lineTo(160, 256); g.lineTo(172, 256); }, 3);
      },
    },
    "DMC Chain": { back(p, g) { chain(p, g, "#f6c234", 7); } },
    "Penrose Triangle Gold Chain": { back(p, g) { chain(p, g, "#f6c234", 4); } },
    "Tribal Bone Necklace": { back(p, g) { chain(p, g, "#7a4e2a", 3); } },
  };

  // ---------- Eyes and Mouth: what shows from behind ----------
  // Straps of goggles, patches and the scouter go round the back of the head (back coordinates)
  const STRAP = { "Eye Patch": ["#151515", 6], "Snow Goggles": ["#e2453c", 12], "Lofi Snow Goggles": ["#3f8ee8", 12], "Clout Goggles": ["#f4f4f4", 5], "Cyclops Glasses": ["#3a3d44", 5], "DBZ Scouter": ["#3a3d44", 5] };
  function strap(p, g, eyes) {
    const s_ = STRAP[eyes]; if (!s_) return;
    p.shape(s_[0], () => { g.moveTo(46, 96); g.quadraticCurveTo(128, 112, 210, 96); g.lineTo(210, 96 + s_[1]); g.quadraticCurveTo(128, 112 + s_[1], 46, 96 + s_[1]); }, 4);
  }
  // In the three-quarter view: laser beams, the scouter's lens, and what sticks out of the mouth (screen coordinates)
  function faceExtras(p, g, t) {
    const eyes = t["Eyes"] || "", mouth = t["Mouth"] || "";
    const laser = { "Ice Laser": "#9ff4ff", "Green Laser": "#5aff6a" }[eyes];
    if (laser) { g.save(); g.shadowColor = laser; g.shadowBlur = 14; g.strokeStyle = laser; g.lineWidth = 7; g.beginPath(); g.moveTo(60, 104); g.lineTo(-10, 88); g.stroke();
      g.strokeStyle = "#ffffff"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(60, 104); g.lineTo(-10, 88); g.stroke(); g.restore(); }
    if (eyes === "DBZ Scouter") p.shape("rgba(90,255,120,0.75)", () => { g.ellipse(56, 100, 12, 9, -0.2, 0, Math.PI * 2); }, 4);
    if (/Cigar/.test(mouth)) { p.shape("#8a5a34", () => { g.moveTo(52, 166); g.lineTo(14, 160); g.lineTo(14, 170); g.lineTo(52, 174); }, 4); p.shape("#ff7a2a", () => { g.rect(8, 159, 8, 12); }, 3); }
    if (/Bone/.test(mouth)) { p.shape("#f2efe6", () => { g.rect(14, 160, 40, 8); g.moveTo(14, 156); g.arc(12, 159, 5, 0, Math.PI * 2); g.moveTo(14, 172); g.arc(12, 169, 5, 0, Math.PI * 2); }, 4); }
    if (/Fish Mouth/.test(mouth)) p.shape("#f6a04a", () => { g.moveTo(44, 166); g.quadraticCurveTo(28, 154, 14, 164); g.lineTo(4, 156); g.lineTo(6, 174); g.lineTo(14, 168); g.quadraticCurveTo(28, 178, 44, 166); }, 4);
    if (/Ice Breath/.test(mouth)) { g.save(); g.globalAlpha = 0.8; p.shape("#dff6ff", () => { g.arc(30, 168, 12, 0, Math.PI * 2); g.moveTo(14, 160); g.arc(12, 160, 9, 0, Math.PI * 2); g.moveTo(6, 176); g.arc(4, 176, 7, 0, Math.PI * 2); }, 3); g.restore(); }
  }

  // ---------- One-of-ones ----------
  // The 54 one-of-one Mystic Yetis have no Fur, Head Gear or outfit traits, just a name ("Mystic Yeti" trait).
  // Each gets its own drawing here, in back coordinates: fur, pads, and parts drawn behind the body (under),
  // on the body (outfit), on the head (head), or instead of the head (helmet: helmets, masks and TV heads).
  const pat = (base, fn) => (g) => { g.fillStyle = base; g.fillRect(0, 0, SIZE, SIZE); fn(g); };
  const rng = (seed) => { let s = seed; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); };
  const fur1 = (paint, muzzle) => ({ paint, muzzle });
  const facets = (cols, size = 34, seed = 5) => (g) => { const r = rng(seed);   // triangles of flat colour (origami, ice, diamond)
    for (let y = -size; y < SIZE + size; y += size) for (let x = -size; x < SIZE + size; x += size) for (let k = 0; k < 2; k++) {
      g.fillStyle = cols[Math.floor(r() * cols.length)]; g.beginPath(); g.moveTo(x, y);
      if (k) { g.lineTo(x + size, y); g.lineTo(x + size, y + size); } else { g.lineTo(x, y + size); g.lineTo(x + size, y + size); } g.fill(); } };
  const blocks = (base, line) => pat(base, (g) => { g.strokeStyle = line; g.lineWidth = 3;   // stone blocks
    for (let y = 0; y < SIZE; y += 22) for (let x = (y / 22) % 2 ? -14 : 0; x < SIZE; x += 30) { g.strokeRect(x + 2, y + 2, 26, 18); } });
  const stars = (base, n = 70, seed = 3) => pat(base, (g) => { const r = rng(seed);
    for (let i = 0; i < n; i++) { g.fillStyle = i % 5 ? "rgba(255,255,255,0.85)" : "#ff9cf2"; g.beginPath(); g.arc(r() * SIZE, r() * SIZE, 0.8 + r() * 2, 0, Math.PI * 2); g.fill(); } });
  const cracks = (base, col) => pat(base, (g) => { const r = rng(9); g.strokeStyle = col; g.lineWidth = 3; g.lineJoin = "round";
    for (let i = 0; i < 22; i++) { let x = r() * SIZE, y = r() * SIZE; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += r() * 30 - 15; y += r() * 30 - 15; g.lineTo(x, y); } g.stroke(); } });
  const veins = (base, col) => pat(base, (g) => { const r = rng(4); g.strokeStyle = col; g.lineWidth = 1.6;
    for (let i = 0; i < 14; i++) { let x = r() * SIZE, y = r() * SIZE; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += r() * 40 - 10; y += r() * 26 - 13; g.lineTo(x, y); } g.stroke(); } });
  const code = pat("#0b140d", (g) => { const r = rng(8); g.font = "bold 11px monospace";   // falling green code
    for (let x = 4; x < SIZE; x += 12) for (let y = (x * 7) % 20; y < SIZE; y += 13) { g.fillStyle = r() > 0.75 ? "#c8ffcf" : "#29c94a"; g.fillText("01アイウエカキ"[Math.floor(r() * 9)] || "1", x, y); } });
  const bandage = pat("#c8ae78", (g) => { g.strokeStyle = "#8b7146"; g.lineWidth = 2.5;
    for (let y = -40; y < SIZE + 40; y += 11) { g.beginPath(); g.moveTo(0, y); g.lineTo(SIZE, y + 26 * Math.sin(y)); g.stroke(); } });
  const sprinkles = (base) => pat(base, (g) => { const r = rng(6), cs = ["#ff5d8f", "#ffd34a", "#5ad2ff", "#8be36a", "#ffffff"];
    for (let i = 0; i < 90; i++) { g.strokeStyle = cs[i % 5]; g.lineWidth = 3; const x = r() * SIZE, y = r() * SIZE, a = r() * 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6); g.stroke(); } });
  const tiles = pat("#8a5ad8", (g) => { const r = rng(2), cs = ["#b88cff", "#6a3ec0", "#e3d2ff", "#9a6ef0", "#5ad2ff"];   // disco mirror tiles
    for (let y = 0; y < SIZE; y += 12) for (let x = 0; x < SIZE; x += 12) { g.fillStyle = cs[Math.floor(r() * 5)]; g.fillRect(x + 1, y + 1, 10, 10); } });
  const spines = (base) => pat(base, (g) => { const r = rng(7); g.fillStyle = "#2e6a2a"; for (let i = 0; i < 160; i++) { g.beginPath(); g.arc(r() * SIZE, r() * SIZE, 2.4, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = "#f4f0c8"; g.lineWidth = 1.2; for (let i = 0; i < 90; i++) { const x = r() * SIZE, y = r() * SIZE; g.beginPath(); g.moveTo(x - 3, y - 3); g.lineTo(x + 3, y + 3); g.moveTo(x + 3, y - 3); g.lineTo(x - 3, y + 3); g.stroke(); } });
  const grad = (stops, x1 = 0, y1 = 0, x2 = SIZE, y2 = SIZE) => (g) => { const gr = g.createLinearGradient(x1, y1, x2, y2); stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c)); g.fillStyle = gr; g.fillRect(0, 0, SIZE, SIZE); };
  const flames = (g) => { grad(["#ffe36a", "#ff9a1e", "#e8411a"], 0, 40, 0, 256)(g); streaks(g, "rgba(255,250,200,0.8)", 26, 5); };
  const water = (g) => { grad(["#8fe0ff", "#3a9cf0", "#1d5fc8"], 0, 0, 0, 256)(g); streaks(g, "rgba(255,255,255,0.75)", 30, 2); };
  const camoBlue = pattern("#5f8fd0", (g) => { [["#2f5584", 16], ["#a9c8f0", 12], ["#1e3a64", 9]].forEach(([c, r], k) => { g.fillStyle = c;
    for (let i = 0; i < 40; i++) { g.beginPath(); g.arc((i * 47 + k * 19) % SIZE, (i * 31 + k * 13) % SIZE, r * 0.6, 0, Math.PI * 2); g.fill(); } }); });

  // parts shared by several one-of-ones
  const robe = (p, g, fill, w = 0) => shirt(p, g, fill, w);
  function hood(p, g, fill) {   // a hood over the whole head, falling onto the shoulders
    p.shape(fill, () => { g.moveTo(34, 206); g.quadraticCurveTo(22, 116, 56, 60); g.quadraticCurveTo(128, 2, 200, 60); g.quadraticCurveTo(234, 116, 222, 206); g.quadraticCurveTo(128, 222, 34, 206); });
    p.line([128, 30, 124, 110, 128, 196], 3);
  }
  function horns(p, g, col, big = 1) {
    p.shape(col, () => { g.moveTo(82, 62); g.quadraticCurveTo(62 - 10 * big, 40, 70 - 8 * big, 6 + 14 * (1 - big)); g.quadraticCurveTo(84, 30, 100, 50); });
    p.shape(col, () => { g.moveTo(174, 62); g.quadraticCurveTo(194 + 10 * big, 40, 186 + 8 * big, 6 + 14 * (1 - big)); g.quadraticCurveTo(172, 30, 156, 50); });
  }
  function wings(p, g, fill) {   // feathered wings behind the shoulders
    for (const s of [-1, 1]) p.shape(fill, () => { const x = (v) => 128 + s * v;
      g.moveTo(x(70), 208); g.quadraticCurveTo(x(110), 120, x(126), 96); g.quadraticCurveTo(x(122), 130, x(128), 150); g.quadraticCurveTo(x(114), 156, x(124), 176);
      g.quadraticCurveTo(x(108), 182, x(118), 202); g.quadraticCurveTo(x(100), 206, x(104), 226); g.quadraticCurveTo(x(90), 222, x(84), 236); });
  }
  function saber(p, g, col) {   // a lightsaber held to the right
    g.save(); g.shadowColor = col; g.shadowBlur = 16; p.shape("#ffffff", () => { g.moveTo(226, 216); g.lineTo(250, 60); g.lineTo(256, 62); g.lineTo(234, 218); }, 3);
    g.restore(); p.shape("#9aa0aa", () => { g.moveTo(222, 214); g.lineTo(238, 216); g.lineTo(234, 252); g.lineTo(218, 250); }, 4);
    g.save(); g.globalAlpha = 0.55; g.strokeStyle = col; g.lineWidth = 12; g.beginPath(); g.moveTo(230, 210); g.lineTo(252, 64); g.stroke(); g.restore();
  }
  function cape(p, g, fill) { p.shape(fill, () => { g.moveTo(66, 194); g.quadraticCurveTo(128, 206, 190, 194); g.quadraticCurveTo(224, 220, 238, 256); g.lineTo(18, 256); g.quadraticCurveTo(32, 220, 66, 194); }); }
  function spiky(p, g, fill, tips) {   // spiky hair over the top of the head; tips: [x,y] points
    p.shape(fill, () => { g.moveTo(46, 120); tips.forEach(([x, y], i) => { const a = 46 + (i + 1) * (164 / (tips.length + 1)); g.lineTo(x, y); g.lineTo(a + 8, 70 + (i % 2) * 8); }); g.lineTo(210, 120); g.quadraticCurveTo(128, 100, 46, 120); });
  }
  const spikeTips = [[30, 70], [50, 22], [86, 0], [128, -6], [170, 0], [206, 22], [228, 70]];
  function cap(p, g, fill, logo) {   // a cap worn backwards: the peak sticks out at the back
    p.shape(fill, () => { g.moveTo(52, 92); g.quadraticCurveTo(52, 32, 128, 30); g.quadraticCurveTo(204, 32, 204, 92); g.quadraticCurveTo(128, 80, 52, 92); });
    p.shape(fill, () => { g.moveTo(84, 90); g.quadraticCurveTo(128, 80, 172, 90); g.quadraticCurveTo(170, 116, 128, 118); g.quadraticCurveTo(86, 116, 84, 90); });
    if (logo) p.shape(logo, () => { g.ellipse(128, 66, 16, 10, 0, 0, Math.PI * 2); }, 3);
  }
  const sash = (p, g, col) => p.shape(col, () => { g.moveTo(60, 214); g.lineTo(80, 200); g.lineTo(200, 256); g.lineTo(170, 256); });
  const spine = (p, g, col) => { for (let y = 196; y < 256; y += 12) p.shape(col, () => { g.ellipse(128, y, 9, 5, 0, 0, Math.PI * 2); }, 3);
    for (let y = 206; y < 256; y += 16) { p.line([120, y, 96, y - 6, 70, y + 4], 4, col); p.line([136, y, 160, y - 6, 186, y + 4], 4, col); } };

  const ONE = {
    "Sculpted Yeti": { fur: fur1(blocks("#9a9aa0", "#5a5a60"), "#8a8a90"), pad: "#b6b6bc" },
    "Mariner Yeti": { fur: fur1(plain("#8fd4e6", "#4a9cb8", "rgba(255,255,255,0.5)"), "#6fc0d8"), pad: "#7fd0e4",
      under(p, g) { for (const [x, s] of [[30, 1], [226, -1]]) p.shape("#d850b8", () => { g.moveTo(x, 256); g.quadraticCurveTo(x - 30 * s, 190, x + 6 * s, 150); g.quadraticCurveTo(x + 30 * s, 130, x + 18 * s, 170);
        g.quadraticCurveTo(x - 4 * s, 196, x + 22 * s, 256); }); },
      helmet(p, g) { p.shape("#e0a030", () => { g.ellipse(128, 110, 92, 90, 0, 0, Math.PI * 2); });
        p.shape("#c4841e", () => { g.moveTo(44, 172); g.quadraticCurveTo(128, 200, 212, 172); g.lineTo(206, 196); g.quadraticCurveTo(128, 222, 50, 196); });
        for (const [x, y] of [[66, 70], [190, 70], [128, 26], [52, 120], [204, 120]]) p.shape("#f4c860", () => { g.arc(x, y, 7, 0, Math.PI * 2); }, 3);
        p.line([62, 150, 128, 168, 194, 150], 4); } },
    "Zombie Yeti": { fur: fur1((g) => { plain("#93d9b4", "#4f9a74", "rgba(255,255,255,0.45)")(g); g.fillStyle = "#6a9a5a"; [[70, 210], [170, 150], [110, 80]].forEach(([x, y]) => { g.fillRect(x, y, 22, 14); }); }, "#7fc8a2"), pad: "#a8e4c0",
      outfit(p, g) { shirt(p, g, "#5d6a74"); p.line([70, 236, 84, 226, 98, 240], 3); chain(p, g, "#f4c232", 6); },
      head(p, g) { p.shape("#3a3d44", () => { g.moveTo(54, 84); g.quadraticCurveTo(56, 34, 128, 30); g.quadraticCurveTo(200, 34, 202, 84); g.quadraticCurveTo(128, 74, 54, 84); });
        for (let x = 66; x < 196; x += 22) p.shape("#d8dce4", () => { g.moveTo(x, 54); g.lineTo(x + 7, 32); g.lineTo(x + 14, 54); }, 3); } },
    "Evan Yeti": { fur: fur1(plain("#f2a332", "#b8681a", "rgba(255,240,170,0.7)"), "#e8902a"), pad: "#f4c27a",
      under(p, g) { g.save(); g.globalAlpha = 0.85; p.shape(flames, () => { shag(g, 128, 150, 120, 110, 18, Math.PI, Math.PI * 2, 0.35); }, 0); g.restore(); },
      outfit(p, g) { shirt(p, g, "#fff8e6"); collar(p, g, "#f6eacc"); }, head(p, g) { horns(p, g, "#f6d36a", 0.6); } },
    "George Yeti": { fur: fur1(plain("#9eeedd", "#4eb8a2", "rgba(255,255,255,0.6)"), "#7fdcc8"), pad: "#a9f0e0",
      outfit(p, g) { shirt(p, g, "#f6f6f4", 4); p.line([92, 204, 128, 212, 164, 204], 3); },
      head(p, g) { p.shape("#a98de8", () => { g.moveTo(52, 90); g.quadraticCurveTo(50, 26, 128, 22); g.quadraticCurveTo(206, 26, 204, 90); g.quadraticCurveTo(128, 78, 52, 90); });
        p.shape("#8a6ad0", () => { g.moveTo(50, 80); g.quadraticCurveTo(128, 70, 206, 80); g.lineTo(206, 96); g.quadraticCurveTo(128, 86, 50, 96); });
        p.shape("#f4f4f8", () => { g.arc(128, 18, 14, 0, Math.PI * 2); }); } },
    "Bubble Yeti": { fur: fur1(grad(["rgba(120,255,230,0.55)", "rgba(40,170,200,0.6)"]), "rgba(140,250,230,0.7)"), pad: "#9ff4e8", ink: "#f2ffff", glow: "#6affe6" },
    "Origami Yeti": { fur: fur1(facets(["#ffffff", "#eef1f7", "#d6deec", "#c4cfe2"]), "#4d7fc0"), pad: "#5d8fd0" },
    "Batman Yeti": { fur: fur1(plain("#5c5d66", "#33343a", "rgba(255,255,255,0.3)"), "#808088"), pad: "#9a9aa2",
      outfit(p, g) { cape(p, g, "#2a2b33"); },
      head(p, g) { p.shape("#3a3b44", () => { g.moveTo(46, 150); g.quadraticCurveTo(30, 60, 64, 44); g.lineTo(70, -4); g.lineTo(96, 36); g.quadraticCurveTo(128, 28, 160, 36); g.lineTo(186, -4); g.lineTo(192, 44);
        g.quadraticCurveTo(226, 60, 210, 150); g.quadraticCurveTo(128, 170, 46, 150); }); } },
    "Jedi Yeti": { fur: FUR["White"], pad: "#4f8fd8", outfit(p, g) { robe(p, g, "#8a5a34"); p.shape("#e9dcc0", () => { g.moveTo(84, 200); g.quadraticCurveTo(128, 222, 172, 200); g.lineTo(164, 194); g.quadraticCurveTo(128, 210, 92, 194); }, 4); },
      over(p, g) { saber(p, g, "#5aff6a"); } },
    "Volcanic Yeti": { fur: fur1(cracks("#26262c", "#ff4a1e"), "#3a3a42"), pad: "#4a4a52", glow: "#ff5a2a", head(p, g) { horns(p, g, "#2a2a30", 0.6); } },
    "Sam Yeti": { fur: fur1(plain("#4f4470", "#2c2444", "rgba(200,180,255,0.4)"), "#6a5a92"), pad: "#7ab8e8",
      outfit(p, g) { shirt(p, g, tieDye); }, head(p, g) { p.shape("#3a3256", () => { g.arc(128, 34, 20, 0, Math.PI * 2); }); horns(p, g, "#e6e0f0", 0.4); } },
    "Sweet Treat Yeti": { fur: fur1(sprinkles("#d6c2f2"), "#ffb0c8"), pad: "#ff9cc0",
      outfit(p, g) { p.shape(pat("#e8b066", (g2) => { g2.strokeStyle = "#b47a32"; g2.lineWidth = 3; for (let i = -200; i < 260; i += 16) { g2.beginPath(); g2.moveTo(i, 190); g2.lineTo(i + 80, 256); g2.moveTo(i + 80, 190); g2.lineTo(i, 256); g2.stroke(); } }),
        () => { g.moveTo(40, 256); g.lineTo(56, 200); g.quadraticCurveTo(128, 214, 200, 200); g.lineTo(216, 256); }); },
      head(p, g) { p.shape(sprinkles("#ff9cc8"), () => { g.moveTo(54, 80); g.quadraticCurveTo(60, 24, 128, 22); g.quadraticCurveTo(196, 24, 202, 80); g.quadraticCurveTo(190, 100, 176, 84); g.quadraticCurveTo(160, 108, 144, 86);
        g.quadraticCurveTo(128, 110, 112, 86); g.quadraticCurveTo(96, 108, 80, 84); g.quadraticCurveTo(66, 100, 54, 80); }); } },
    "Tibetan Sherpa Yeti": { fur: FUR["White"], pad: "#c8968a",
      outfit(p, g) { shirt(p, g, pattern("#f4f2ec", (g2) => { g2.strokeStyle = "#c8323c"; g2.lineWidth = 4; g2.beginPath(); for (let x = 0; x < SIZE; x += 16) { g2.lineTo(x, 230); g2.lineTo(x + 8, 240); } g2.stroke(); }));
        p.shape("#e9e2d2", () => { g.ellipse(128, 202, 64, 14, 0, 0, Math.PI * 2); }); },
      head(p, g) { p.shape("#7a4e2e", () => { g.moveTo(56, 86); g.quadraticCurveTo(56, 24, 128, 20); g.quadraticCurveTo(200, 24, 200, 86); g.quadraticCurveTo(128, 76, 56, 86); });
        p.shape(plain("#f2e6cc", "#cbb48a", "rgba(255,255,255,0.6)"), () => { g.moveTo(40, 80); g.quadraticCurveTo(128, 66, 216, 80); g.lineTo(220, 150); g.lineTo(196, 146); g.lineTo(194, 100); g.quadraticCurveTo(128, 92, 62, 100); g.lineTo(60, 146); g.lineTo(36, 150); }); } },
    "Gigabrain Yeti": { pad: "#4f8fd8", outfit(p, g) { OUTFIT["Lab Coat"].back(p, g); },
      head(p, g) { p.shape(plain("#f4f6fa", "#c0cce0", "rgba(255,255,255,0.7)"), () => { shag(g, 128, 76, 90, 74, 14, Math.PI * 0.85, Math.PI * 2.15, 0.28); }); p.line([90, 40, 110, 60, 96, 80], 3); p.line([150, 30, 140, 56, 160, 76], 3); } },
    "Koto Yeti": { fur: fur1(pat("#f6f6f8", (g) => { g.strokeStyle = "#2a2a30"; g.lineWidth = 1.2; const r = rng(3); for (let i = 0; i < 60; i++) { const x = r() * SIZE, y = r() * SIZE; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 14, y + r() * 8 - 4); g.stroke(); } }), "#5a8fd0"), pad: "#6a9ad8",
      outfit(p, g) { p.shape(pat("#e4e6ea", (g2) => { g2.strokeStyle = "#3a3d44"; g2.lineWidth = 1.5; for (let y = 196; y < 256; y += 8) { g2.beginPath(); g2.moveTo(40, y); g2.lineTo(216, y); g2.stroke(); } for (let x = 50; x < 216; x += 14) { g2.beginPath(); g2.moveTo(x, 196); g2.lineTo(x, 256); g2.stroke(); } }),
        () => { g.moveTo(128, 196); g.lineTo(200, 200); g.quadraticCurveTo(220, 220, 222, 256); g.lineTo(128, 256); }); } },
    "Sith Yeti": { pad: "#d8323c", fur: fur1(plain("#f4f4f6", "#c6cad4", "rgba(255,255,255,0.5)"), "#e04848"),
      outfit(p, g) { robe(p, g, "#26262c"); }, helmet(p, g) { hood(p, g, "#2c2c32"); }, over(p, g) { saber(p, g, "#ff3030"); } },
    "Nightcrawler Yeti": { fur: fur1(plain("#1f2236", "#0c0e1a", "rgba(120,140,220,0.4)"), "#2c3050"), pad: "#34385a",
      under(p, g) { cape(p, g, "#161827"); }, head(p, g) { horns(p, g, "#4f8fe8", 0.7); } },
    "Kostas Yeti": { fur: fur1(plain("#f6f2ec", "#d0c4b4", "rgba(255,255,255,0.6)"), "#e8d8c4"), pad: "#7fd0e0",
      outfit(p, g) { shirt(p, g, "#f2f3f6"); collar(p, g, "#2a2b33"); p.line([128, 214, 128, 236, 128, 256], 3); },
      head(p, g) { p.shape("rgba(190,240,220,0.6)", () => { g.ellipse(128, 70, 74, 50, 0, 0, Math.PI * 2); }, 5);
        p.shape(pat("#f08ab0", (g2) => { g2.strokeStyle = "#b8507a"; g2.lineWidth = 2.5; for (let i = 0; i < 9; i++) { g2.beginPath(); g2.arc(80 + i * 12, 60 + (i % 3) * 10, 10, 0, Math.PI); g2.stroke(); } }),
          () => { g.ellipse(128, 72, 58, 36, 0, 0, Math.PI * 2); }, 4);
        p.shape("#3a3b44", () => { g.moveTo(54, 96); g.quadraticCurveTo(128, 120, 202, 96); g.lineTo(202, 108); g.quadraticCurveTo(128, 132, 54, 108); }, 4); } },
    "Diamond Yeti": { fur: fur1(facets(["#dff8ff", "#b6ecff", "#8fd8f8", "#f4fdff"], 26, 8), "#a8e6fa"), pad: "#c8f2ff", ink: "#3a7fa8" },
    "Hologram Yeti": { fur: fur1(grad(["#ff5ad8", "#5af0ff", "#ffe35a", "#b45aff"]), "#8ae8ff"), pad: "#ff9af0", ink: "#1a1040", glow: "#ff6ae8" },
    "BL Yeti": { fur: FUR["White"], pad: "#5ad8e8", outfit(p, g) { shirt(p, g, "#2a2b33"); },
      helmet(p, g) { p.line([96, 40, 80, 14, 60, -4], 4); p.line([160, 40, 176, 14, 196, -4], 4);
        p.shape("#9aa0b4", () => { g.moveTo(40, 40); g.lineTo(216, 40); g.lineTo(212, 186); g.lineTo(44, 186); });
        p.shape("#7a8096", () => { g.rect(70, 70, 116, 90); }, 4); for (let y = 80; y < 160; y += 14) p.line([80, y, 128, y, 176, y], 3, "#5a6074");
        for (const [x, c] of [[160, "#e85a5a"], [70, "#5adc78"]]) p.shape(c, () => { g.moveTo(x, 186); g.quadraticCurveTo(x + 10, 220, x - 20, 240); }, 4); } },
    "Chimera Yeti": { fur: FUR["White"], pad: "#4f6fd8", under(p, g) { wings(p, g, plain("#f4f6fb", "#c8d2e6", "rgba(255,255,255,0.6)")); }, head(p, g) { horns(p, g, "#5a8fe8", 1); } },
    "Neon Yeti": { fur: fur1("#0e1a0e", "#122a12"), pad: "#1a3a1a", ink: "#9aff4a", glow: "#7aff2a" },
    "Slime Yeti": { fur: fur1(grad(["#9aff8a", "#38d85a", "#1c9a3a"], 0, 0, 0, 256), "#5ae07a"), pad: "#8af89a", ink: "#0e4a1e", glow: "#5aff7a",
      over(p, g) { for (const x of [70, 108, 150, 190]) p.shape("#5ae07a", () => { g.moveTo(x - 8, 180); g.quadraticCurveTo(x - 6, 214, x, 220); g.quadraticCurveTo(x + 6, 214, x + 8, 180); }, 4); } },
    "Angel Yeti": { fur: FUR["White"], pad: "#6a8fb8", under(p, g) { wings(p, g, plain("#ffffff", "#d0d8e8", "rgba(255,255,255,0.6)")); },
      outfit(p, g) { robe(p, g, "#f6f6fa"); sash(p, g, "#e8b43a"); }, head(p, g) { HEAD["Halo"].back(p, g); } },
    "Galaxy Yeti": { fur: fur1(stars("#2a1050"), "#4a2088"), pad: "#7a3ad8", ink: "#f0d8ff", glow: "#c86aff" },
    "Goku Yeti": { fur: fur1(plain("#9a5a32", "#5e3218", "rgba(255,200,150,0.4)"), "#b46e40"), pad: "#d8956a",
      outfit(p, g) { shirt(p, g, "#f07a1e"); collar(p, g, "#2c4fb8"); p.shape("#2c4fb8", () => { g.rect(40, 236, 176, 12); }, 4); },
      head(p, g) { spiky(p, g, "#1a1a1e", spikeTips); } },
    "X Ray Yeti": { fur: fur1(grad(["#123a6a", "#0a1e3e"]), "#1a4a80"), pad: "#2a5a98", ink: "#bfe8ff", glow: "#7ad0ff",
      outfit(p, g) { spine(p, g, "#e8f6ff"); } },
    "Chinese Yeti": { fur: FUR["White"], pad: "#e8484a",
      outfit(p, g) { shirt(p, g, pattern("#d8282c", (g2) => { g2.fillStyle = "#f4c232"; for (let x = 10; x < SIZE; x += 30) { g2.beginPath(); g2.arc(x, 236, 6, 0, Math.PI * 2); g2.fill(); } })); },
      helmet(p, g) { p.shape("#d8282c", () => { g.ellipse(128, 104, 92, 84, 0, 0, Math.PI * 2); });
        p.shape(plain("#f6f6f8", "#c6d2e6", "rgba(255,255,255,0.6)"), () => { shag(g, 128, 168, 96, 30, 20, 0, Math.PI, 0.3); });
        p.shape("#f4c232", () => { g.moveTo(60, 60); g.quadraticCurveTo(128, 0, 196, 60); g.quadraticCurveTo(128, 34, 60, 60); });
        for (const x of [78, 128, 178]) p.shape("#2c8a5a", () => { g.arc(x, 110, 9, 0, Math.PI * 2); }, 3); } },
    "Queen Yeti": { fur: FUR["White"], pad: "#e85a6a", outfit(p, g) { shirt(p, g, "#c8202c"); p.shape(spots("#f6f6f8", "#151515", 3, 30), () => { g.ellipse(128, 204, 70, 16, 0, 0, Math.PI * 2); }); },
      head(p, g) { (HEAD["Crown"] || { back() {} }).back(p, g); } },
    "Samurai Yeti": { fur: FUR["White"], pad: "#8aa0c0", outfit(p, g) { shirt(p, g, "#26262e"); collar(p, g, "#e8e6e0"); p.shape("#3a2a1a", () => { g.moveTo(60, 250); g.lineTo(196, 186); g.lineTo(204, 194); g.lineTo(68, 258); }, 4); },
      head(p, g) { p.shape(pat("#c8a464", (g2) => { g2.strokeStyle = "#8a6a34"; g2.lineWidth = 2; for (let a = 0; a < 18; a++) { g2.beginPath(); g2.moveTo(128, 4); g2.lineTo(128 + Math.cos(a / 18 * Math.PI) * 160, 4 + Math.sin(a / 18 * Math.PI) * 100); g2.stroke(); } }),
        () => { g.moveTo(128, 0); g.lineTo(240, 74); g.quadraticCurveTo(128, 96, 16, 74); }); } },
    "Phantom Yeti": { fur: fur1(grad(["rgba(220,200,255,0.9)", "rgba(170,140,240,0.75)"], 0, 0, 0, 256), "#b49af0"), pad: "#8a6ad8", ink: "#6a4ab8", glow: "#c8a8ff" },
    "Soldier Yeti": { fur: FUR["White"], pad: "#4f8fd8", outfit(p, g) { shirt(p, g, camoBlue); p.shape("#26303e", () => { g.rect(64, 200, 128, 56); }, 5); for (const x of [80, 112, 144]) p.shape("#3a4658", () => { g.rect(x, 214, 26, 22); }, 3); },
      head(p, g) { p.shape(camoBlue, () => { g.moveTo(44, 92); g.quadraticCurveTo(44, 20, 128, 16); g.quadraticCurveTo(212, 20, 212, 92); g.quadraticCurveTo(128, 80, 44, 92); }); } },
    "Cactus Yeti": { fur: fur1(spines("#5a9a3a"), "#6aaa4a"), pad: "#7aba5a",
      head(p, g) { for (const [x, y] of [[92, 40], [168, 46]]) { for (let k = 0; k < 5; k++) p.shape("#ff8ab8", () => { g.ellipse(x + Math.cos(k * 1.26) * 8, y + Math.sin(k * 1.26) * 8, 7, 5, k * 1.26, 0, Math.PI * 2); }, 3); p.shape("#ffd34a", () => { g.arc(x, y, 4, 0, Math.PI * 2); }, 2); } } },
    "Green Painter Yeti": { fur: fur1(plain("#4ad46a", "#1f8a3a", "rgba(220,255,220,0.6)"), "#5ae07a"), pad: "#8af0a0",
      outfit(p, g) { shirt(p, g, pattern("#f4f6f4", (g2) => { g2.fillStyle = "#3ad45a"; [[80, 230], [150, 244], [180, 214], [110, 250]].forEach(([x, y]) => { g2.beginPath(); g2.arc(x, y, 7, 0, Math.PI * 2); g2.fill(); }); }));
        p.line([92, 200, 92, 228, 96, 256], 6, "#e4e6ea"); p.line([164, 200, 164, 228, 160, 256], 6, "#e4e6ea"); },
      head(p, g) { cap(p, g, "#f4f6f4", "#3ad45a"); }, over(p, g) { p.shape("#3ad45a", () => { g.rect(214, 150, 40, 22); }, 4); p.line([234, 172, 234, 200, 230, 246], 5); } },
    "Disco Yeti": { fur: fur1(tiles, "#b88cff"), pad: "#ff8ad8", glow: "#e0c0ff",
      head(p, g) { p.shape(tiles, () => { shag(g, 128, 80, 94, 70, 22, Math.PI * 0.9, Math.PI * 2.1, 0.12); }); } },
    "Mummy Yeti": { fur: fur1(bandage, "#b89a62"), pad: "#d8c090" },
    "Designer Yeti": { fur: fur1(plain("#8a8c94", "#56585e", "rgba(255,255,255,0.4)"), "#a0a2aa"), pad: "#b8bac2",
      outfit(p, g) { shirt(p, g, pattern("#1c1c20", (g2) => { g2.strokeStyle = "#e8c45a"; g2.lineWidth = 2; for (const [x, y] of [[80, 226], [176, 232], [128, 246]]) { g2.beginPath(); g2.arc(x, y, 9, 0, Math.PI * 2); g2.moveTo(x - 6, y); g2.lineTo(x + 6, y); g2.stroke(); } })); collar(p, g, "#1c1c20"); },
      head(p, g) { cap(p, g, "#1c1c20", "#f4f4f4"); } },
    "President Yeti": { fur: fur1(plain("#e8963a", "#a8601e", "rgba(255,220,160,0.6)"), "#d88a3a"), pad: "#f0b070",
      outfit(p, g) { shirt(p, g, "#23264f"); collar(p, g, "#f4f4f4"); p.line([128, 216, 128, 236, 128, 256], 3); },
      head(p, g) { p.shape(plain("#f8d24a", "#d8a02a", "rgba(255,255,220,0.7)"), () => { g.moveTo(40, 100); g.quadraticCurveTo(30, 30, 128, 22); g.quadraticCurveTo(230, 24, 226, 90); g.quadraticCurveTo(200, 70, 160, 80); g.quadraticCurveTo(110, 60, 40, 100); }); } },
    "Zeues Yeti": { fur: fur1(plain("#fff4d8", "#e8c47a", "rgba(255,255,255,0.7)"), "#f6dca0"), pad: "#f4d27a", glow: "#ffe08a",
      outfit(p, g) { for (const s of [-1, 1]) p.shape(pattern("#f4c232", (g2) => { streaks(g2, "#b88414", 10, 4); }), () => { const x = (v) => 128 + s * v; g.moveTo(x(40), 196); g.quadraticCurveTo(x(96), 180, x(112), 222); g.lineTo(x(96), 230); g.quadraticCurveTo(x(80), 214, x(44), 214); }); },
      head(p, g) { p.shape("#f4c232", () => { g.moveTo(40, 86); g.quadraticCurveTo(70, 50, 100, 60); g.lineTo(128, 6); g.lineTo(156, 60); g.quadraticCurveTo(186, 50, 216, 86); g.quadraticCurveTo(128, 70, 40, 86); }); } },
    "Sasuke Yeti": { fur: fur1(plain("#7a7cb8", "#4a4c80", "rgba(230,230,255,0.5)"), "#9a9ccc"), pad: "#c8b8f0",
      outfit(p, g) { shirt(p, g, "#c8cad8"); p.shape("#7a4ad8", () => { g.moveTo(60, 228); g.quadraticCurveTo(128, 240, 196, 228); g.lineTo(196, 240); g.quadraticCurveTo(128, 252, 60, 240); }, 4); },
      head(p, g) { spiky(p, g, "#262840", [[34, 80], [44, 30], [80, 8], [120, -4], [164, 4], [214, 34], [236, 90]]); } },
    "Unicorn Yeti": { fur: fur1(plain("#f8a8d8", "#d066a8", "rgba(255,255,255,0.6)"), "#f290c8"), pad: "#ffc0e0",
      under(p, g) { wings(p, g, plain("#ffffff", "#e0d6ea", "rgba(255,255,255,0.6)")); },
      head(p, g) { p.shape(pat("#f8d6f0", (g2) => { g2.strokeStyle = "#e080c0"; g2.lineWidth = 3; for (let y = 0; y < 60; y += 10) { g2.beginPath(); g2.moveTo(100, y + 6); g2.lineTo(160, y); g2.stroke(); } }), () => { g.moveTo(112, 46); g.lineTo(134, -6); g.lineTo(146, 46); }); } },
    "Adeniyi Yeti": { fur: FUR["White"], pad: "#4f8fd8", outfit(p, g) { shirt(p, g, "#1e3a34"); p.line([60, 230, 128, 236, 196, 230], 5, "#e8e8ea"); }, head(p, g) { horns(p, g, "#e8a03a", 0.45); } },
    "Jack Frost Yeti": { fur: fur1(plain("#eef8ff", "#9ccbe8", "rgba(255,255,255,0.7)"), "#cde8f8"), pad: "#9ad4f0",
      outfit(p, g) { p.shape("#5a9ad8", () => { g.moveTo(70, 196); g.quadraticCurveTo(128, 216, 186, 196); g.lineTo(186, 212); g.quadraticCurveTo(128, 232, 70, 212); }); p.shape("#5a9ad8", () => { g.rect(150, 210, 18, 40); }, 4); },
      under(p, g) { for (const s of [-1, 1]) { const x = (v) => 128 + s * v; p.line([x(80), 214, x(108), 190, x(124), 150], 6, "#6a4022"); p.line([x(110), 186, x(126), 184, x(130), 176], 4, "#6a4022"); p.line([x(118), 166, x(110), 150, x(112), 138], 4, "#6a4022"); } } },
    "Fire Yeti": { fur: fur1(flames, "#ffb43a"), pad: "#ffd86a", ink: "#7a1e08", glow: "#ff7a1e",
      head(p, g) { p.shape(flames, () => { g.moveTo(54, 80); g.lineTo(70, 20); g.lineTo(90, 56); g.lineTo(110, 0); g.lineTo(128, 50); g.lineTo(150, -4); g.lineTo(166, 54); g.lineTo(188, 16); g.lineTo(202, 80); g.quadraticCurveTo(128, 60, 54, 80); }, 4); } },
    "Sui Legend Yeti": { fur: fur1(water, "#5ab4f0"), pad: "#8ad8ff", ink: "#0c2c6a", glow: "#5ad2ff", outfit(p, g) { chain(p, g, "#f4f6fa", 7); } },
    "Lucha Yeti": { fur: FUR["White"], pad: "#8a5ad8", outfit(p, g) { shirt(p, g, "#7a4ad8", 18); p.shape("#f4c232", () => { g.moveTo(132, 212); g.lineTo(116, 234); g.lineTo(130, 234); g.lineTo(120, 254); g.lineTo(144, 228); g.lineTo(130, 228); g.lineTo(142, 212); }, 3); },
      helmet(p, g) { p.shape("#7a4ad8", () => { g.ellipse(128, 112, 84, 80, 0, 0, Math.PI * 2); }); p.line([60, 160, 128, 50, 196, 160], 7, "#f4c232"); p.line([128, 36, 128, 120, 128, 190], 5, "#f4c232");
        horns(p, g, "#f4f4f6", 0.5); for (let y = 110; y < 190; y += 16) p.line([116, y, 128, y + 6, 140, y], 3); } },
    "Gold Outline Yeti": { fur: fur1("#0a0a0a", "#0a0a0a"), pad: "#0a0a0a", ink: "#e8b43a", glow: "#ffcc4a" },
    // these six names are in the collection, but no item carrying them is listed on Tradeport: drawn from the name
    "Silver Surfer Yeti": { fur: fur1(grad(["#f4f6fa", "#a8b0bc", "#e0e4ea", "#7a828e"]), "#c8ced8"), pad: "#d8dee8", glow: "#dfe8ff",
      under(p, g) { p.shape(grad(["#f4f6fa", "#9aa2ae"]), () => { g.ellipse(128, 250, 130, 18, 0, 0, Math.PI * 2); }); } },
    "Fashion Diva Yeti": { fur: fur1(plain("#f8b8d8", "#d070a8", "rgba(255,255,255,0.6)"), "#f6a0c8"), pad: "#ff8ac0",
      outfit(p, g) { shirt(p, g, "#1c1c20"); for (let x = 74; x <= 182; x += 12) p.shape("#fdfcf6", () => { g.arc(x, 200 + Math.sin((x - 74) / 108 * Math.PI) * 10, 5, 0, Math.PI * 2); }, 2); },
      head(p, g) { p.shape("#f2e0b8", () => { g.ellipse(128, 70, 120, 26, 0, 0, Math.PI * 2); }); p.shape("#f2e0b8", () => { g.moveTo(74, 66); g.quadraticCurveTo(76, 14, 128, 12); g.quadraticCurveTo(180, 14, 182, 66); });
        p.shape("#e0287a", () => { g.moveTo(76, 56); g.quadraticCurveTo(128, 64, 180, 56); g.lineTo(180, 68); g.quadraticCurveTo(128, 76, 76, 68); }, 4); } },
    "Matrix Yeti": { fur: fur1(code, "#123a1a"), pad: "#1a4a24", ink: "#0a0a0a",
      outfit(p, g) { p.shape("#121214", () => { g.moveTo(26, 256); g.quadraticCurveTo(30, 206, 78, 194); g.quadraticCurveTo(128, 204, 178, 194); g.quadraticCurveTo(226, 206, 230, 256); }); collar(p, g, "#1e1e22"); } },
    "Terminator Yeti": { fur: fur1(grad(["#d8dce4", "#8a909c", "#c0c6d0", "#5a606c"]), "#a0a6b2"), pad: "#ff2a2a",
      outfit(p, g) { shirt(p, g, "#1a1a1e"); collar(p, g, "#26262a"); } },
    "Marble Legend Yeti": { fur: fur1(veins("#f4f2ee", "#8a8a92"), "#e0ded8"), pad: "#d8d6d0" },
    "Avatar Yeti": { fur: fur1(pat("#3a8ad8", (g) => { g.strokeStyle = "#1c4a8a"; g.lineWidth = 3; for (let i = 0; i < 18; i++) { g.beginPath(); g.moveTo((i * 37) % SIZE, (i * 53) % SIZE); g.quadraticCurveTo((i * 37) % SIZE + 10, (i * 53) % SIZE + 10, (i * 37) % SIZE + 4, (i * 53) % SIZE + 24); g.stroke(); }
      g.fillStyle = "rgba(200,240,255,0.8)"; for (let i = 0; i < 30; i++) { g.beginPath(); g.arc((i * 71) % SIZE, (i * 43) % SIZE, 2, 0, Math.PI * 2); g.fill(); } }), "#5aa8e8"), pad: "#f4c232",
      head(p, g) { p.line([128, 100, 140, 160, 130, 230], 10); p.line([128, 100, 140, 160, 130, 230], 6, "#2a2a30"); } },
  };
  let one = null;   // the one-of-one being drawn (set by draw)


  // ---------- the Yeti ----------
  function back(g, p, t, num) {
    const fur = furFill(t["Fur"]), muzzle = furOf(t["Fur"]).muzzle, o = one || {};
    if (o.under) o.under(p, g);
    p.shape(fur, () => { g.moveTo(30, 256); g.quadraticCurveTo(34, 206, 80, 192); g.lineTo(176, 192); g.quadraticCurveTo(222, 206, 226, 256); });
    (OUTFIT[t["Accessories"]] || { back() {} }).back(p, g, num);
    if (o.outfit) o.outfit(p, g, num);
    if (o.helmet) o.helmet(p, g);
    else {
      // ears either side, then the back of the head: all fur
      p.shape(muzzle, () => { g.ellipse(48, 118, 18, 24, -0.3, 0, Math.PI * 2); }, 5);
      p.shape(muzzle, () => { g.ellipse(208, 118, 18, 24, 0.3, 0, Math.PI * 2); }, 5);
      p.shape(fur, () => shag(g, 128, 116, 80, 78, 36, 0, Math.PI * 2, 0.22));
      // a few tufts so the back reads as hair, not a ball
      p.line([100, 140, 112, 160, 106, 176], 4); p.line([156, 140, 144, 160, 150, 176], 4); p.line([128, 130, 130, 154, 126, 174], 4);
    }
    strap(p, g, t["Eyes"]);
    (HEAD[t["Head Gear"]] || { back() {} }).back(p, g);
    if (o.head) o.head(p, g);
    if (o.over) o.over(p, g);
  }

  // Three-quarter back view (home screen): the rocket flies away up and to the left, so the Yeti is seen mostly
  // from behind, turned a little: the back of the head, hat and jersey, with the cheek, snout and lips peeking
  // out on the left, looking where the rocket goes.
  const LIP = { Blue: "#4f9ad8", Pink: "#f08bb0", Purple: "#a57be0" };
  function threeQuarter(g, p, t, num) {
    const o = one || {}, fur = furFill(t["Fur"]), pad = o.pad || PADS[t["Face Pads"]] || PADS.Pink, muzzle = furOf(t["Fur"]).muzzle;
    const lip = o.pad ? o.pad : t["Mouth"] === "Zipper" ? "#8a8d94" : LIP[String(t["Mouth"] || "").split(" ")[0]] || LIP.Pink;
    g.save(); g.translate(10, 0);
    if (o.under) o.under(p, g);
    p.shape(fur, () => { g.moveTo(30, 256); g.quadraticCurveTo(34, 206, 80, 192); g.lineTo(176, 192); g.quadraticCurveTo(222, 206, 226, 256); });
    (OUTFIT[t["Accessories"]] || { back() {} }).back(p, g, num);
    if (o.outfit) o.outfit(p, g, num);
    g.restore();
    // the face, turned away: cheek, snout and the edge of the lips, mostly hidden behind the fur
    if (!o.helmet) {
    p.shape((g2) => { g2.fillStyle = muzzle; g2.fillRect(0, 0, SIZE, SIZE); g2.fillStyle = pad; g2.fillRect(0, 0, SIZE, 136); }, () => { g.ellipse(80, 128, 36, 48, 0.15, 0, Math.PI * 2); });
    p.shape(lip, () => { g.ellipse(58, 162, 20, 13, -0.2, 0, Math.PI * 2); }, 5);
    p.shape(pad, () => { g.ellipse(48, 124, 14, 12, -0.2, 0, Math.PI * 2); }, 5);
    g.fillStyle = INK; g.beginPath(); g.ellipse(42, 126, 3, 4.5, 0, 0, Math.PI * 2); g.fill();
    p.line([56, 98, 70, 90, 84, 96], 4);   // the brow lid edge
    // the far ear, then the back of the head
    p.shape(muzzle, () => { g.ellipse(222, 118, 18, 24, 0.35, 0, Math.PI * 2); }, 5);
    p.shape(fur, () => shag(g, 146, 116, 76, 78, 36, 0, Math.PI * 2, 0.22));
    p.line([120, 140, 130, 160, 124, 176], 4); p.line([170, 140, 160, 160, 166, 176], 4); p.line([146, 130, 148, 154, 144, 174], 4);
    }
    g.save(); g.translate(18, 2); g.rotate(-0.06);
    if (o.helmet) o.helmet(p, g);
    strap(p, g, t["Eyes"]);
    (HEAD[t["Head Gear"]] || { back() {} }).back(p, g);
    if (o.head) o.head(p, g);
    g.restore();
    faceExtras(p, g, t);
    if (o.over) { g.save(); g.translate(10, 0); o.over(p, g); g.restore(); }
  }

  // Front view: a portrait for the game over card and the run card. Only the built-in Lofi Yeti uses it (an NFT
  // Yeti's front view is its own art), so it draws the traits Lofi wears: any fur, face pads, lips, headphones, hoodie.
  function front(g, p, t) {
    const fur = furFill(t["Fur"]), muzzle = furOf(t["Fur"]).muzzle, pad = PADS[t["Face Pads"]] || PADS.Pink;
    const lip = LIP[String(t["Mouth"] || "").split(" ")[0]] || LIP.Pink;
    const hoodie = t["Accessories"] === "Lofi Hoodie";
    // shoulders, in the hoodie (with its hood behind the neck and two drawstrings) or bare fur
    p.shape(hoodie ? "#3e70b6" : fur, () => { g.moveTo(24, 256); g.quadraticCurveTo(28, 204, 80, 192); g.lineTo(176, 192); g.quadraticCurveTo(228, 204, 232, 256); });
    if (hoodie) {
      p.shape("#335f9e", () => { g.ellipse(128, 198, 60, 16, 0, 0, Math.PI * 2); });
      p.line([110, 206, 109, 222, 108, 240], 3, "#eef2fa"); p.line([146, 206, 147, 222, 148, 240], 3, "#eef2fa");
    }
    // ears, then the shaggy head
    p.shape(muzzle, () => { g.ellipse(46, 112, 18, 24, -0.3, 0, Math.PI * 2); }, 5);
    p.shape(muzzle, () => { g.ellipse(210, 112, 18, 24, 0.3, 0, Math.PI * 2); }, 5);
    p.shape(fur, () => shag(g, 128, 114, 82, 80, 36, 0, Math.PI * 2, 0.2));
    // the face: pad colour round the eyes, the lower face in the fur's muzzle colour
    p.shape((g2) => { g2.fillStyle = muzzle; g2.fillRect(0, 0, SIZE, SIZE); g2.fillStyle = pad; g2.fillRect(0, 0, SIZE, 138); }, () => { g.ellipse(128, 132, 58, 56, 0, 0, Math.PI * 2); });
    // eyes under heavy lids: sleepy, lofi
    for (const x of [104, 152]) {
      p.shape("#ffffff", () => { g.ellipse(x, 120, 15, 13, 0, 0, Math.PI * 2); }, 4);
      g.fillStyle = INK; g.beginPath(); g.ellipse(x, 124, 6, 7, 0, 0, Math.PI * 2); g.fill();
      p.shape(pad, () => { g.moveTo(x - 18, 121); g.quadraticCurveTo(x, 98, x + 18, 121); g.quadraticCurveTo(x, 114, x - 18, 121); }, 4);
    }
    // pig snout and big lips
    p.shape(pad, () => { g.ellipse(128, 148, 20, 14, 0, 0, Math.PI * 2); }, 5);
    g.fillStyle = INK; for (const x of [121, 135]) { g.beginPath(); g.ellipse(x, 148, 3.5, 5, 0, 0, Math.PI * 2); g.fill(); }
    p.shape(lip, () => { g.ellipse(128, 172, 28, 13, 0, 0, Math.PI * 2); }, 5);
    p.line([104, 172, 128, 178, 152, 172], 4);
    if (t["Head Gear"] === "Headphones") {
      p.shape("#2a2c33", () => { g.moveTo(40, 112); g.quadraticCurveTo(38, 20, 128, 18); g.quadraticCurveTo(218, 20, 216, 112); g.lineTo(204, 112);
        g.quadraticCurveTo(206, 32, 128, 30); g.quadraticCurveTo(50, 32, 52, 112); });
      for (const x of [42, 214]) { p.shape("#2a2c33", () => { g.ellipse(x, 120, 20, 30, 0, 0, Math.PI * 2); }); p.shape("#ff9a3c", () => { g.ellipse(x, 120, 9, 17, 0, 0, Math.PI * 2); }, 3); }
    }
  }

  // The built-in pilot for anyone without a Mystic Yeti: Lofi, a white Yeti in headphones and the Lofi hoodie
  const LOFI = { "Fur": "White", "Face Pads": "Pink", "Mouth": "Pink Smile", "Eyes": "Normal", "Head Gear": "Headphones", "Accessories": "Lofi Hoodie" };

  // img: the Yeti's NFT art, used for one-of-ones (which have no Fur trait)
  function draw(view, traits, number, img) {
    const c = newCanvas(), g = c.getContext("2d"), p = pen(g);
    const t = traits || {};
    one = ONE[t["Mystic Yeti"]] || null;
    artFur = FUR[t["Fur"]] ? null : one && one.fur ? one.fur : img ? (() => { try { return furFromArt(img); } catch (e) { return null; } })() : null;
    if (one && one.ink) ink = one.ink;
    if (one && one.glow) { g.shadowColor = one.glow; g.shadowBlur = 12; }
    try { (view === "back" ? back : view === "front" ? front : threeQuarter)(g, p, t, number); }
    finally { artFur = null; one = null; ink = INK; }
    return c;
  }

  root.SkimYetiArt = { draw, LOFI, FUR, HEAD, OUTFIT, PADS, ONE };
})(window);
