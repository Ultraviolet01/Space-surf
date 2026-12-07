/*
 * Mystic Yeti side and back views, drawn in the collection's style: thick black outlines, flat colour,
 * a pink face patch with heavy lids, a pig snout, big lips and shaggy fur. The front view is the NFT's own art.
 *
 * Every Yeti is a stack of its traits (Fur, Head Gear, Accessories, Eyes, Mouth, Face Pads), so each trait is
 * drawn here once per view and a Yeti's views are built from its own traits. Canvas is 256x256: the rider sits
 * in the rocket seat with the shoulders at the bottom edge.
 *   draw(view, traits, number) -> canvas       view: "side" (facing left) or "back"
 */
(function (root) {
  const SIZE = 256, INK = "#151515", OUT = 6;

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
        g.lineWidth = width; g.strokeStyle = INK; g.stroke();
      },
      line(pts, width = 4, col = INK) {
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

  // ---------- the Yeti ----------
  function back(g, p, t, num) {
    const fur = furFill(t["Fur"]), muzzle = furOf(t["Fur"]).muzzle;
    p.shape(fur, () => { g.moveTo(30, 256); g.quadraticCurveTo(34, 206, 80, 192); g.lineTo(176, 192); g.quadraticCurveTo(222, 206, 226, 256); });
    (OUTFIT[t["Accessories"]] || { back() {} }).back(p, g, num);
    // ears either side, then the back of the head: all fur
    p.shape(muzzle, () => { g.ellipse(48, 118, 18, 24, -0.3, 0, Math.PI * 2); }, 5);
    p.shape(muzzle, () => { g.ellipse(208, 118, 18, 24, 0.3, 0, Math.PI * 2); }, 5);
    p.shape(fur, () => shag(g, 128, 116, 80, 78, 36, 0, Math.PI * 2, 0.22));
    // a few tufts so the back reads as hair, not a ball
    p.line([100, 140, 112, 160, 106, 176], 4); p.line([156, 140, 144, 160, 150, 176], 4); p.line([128, 130, 130, 154, 126, 174], 4);
    strap(p, g, t["Eyes"]);
    (HEAD[t["Head Gear"]] || { back() {} }).back(p, g);
  }

  // Three-quarter back view (home screen): the rocket flies away up and to the left, so the Yeti is seen mostly
  // from behind, turned a little: the back of the head, hat and jersey, with the cheek, snout and lips peeking
  // out on the left, looking where the rocket goes.
  const LIP = { Blue: "#4f9ad8", Pink: "#f08bb0", Purple: "#a57be0" };
  function threeQuarter(g, p, t, num) {
    const fur = furFill(t["Fur"]), pad = PADS[t["Face Pads"]] || PADS.Pink, muzzle = furOf(t["Fur"]).muzzle;
    const lip = t["Mouth"] === "Zipper" ? "#8a8d94" : LIP[String(t["Mouth"] || "").split(" ")[0]] || LIP.Pink;
    g.save(); g.translate(10, 0);
    p.shape(fur, () => { g.moveTo(30, 256); g.quadraticCurveTo(34, 206, 80, 192); g.lineTo(176, 192); g.quadraticCurveTo(222, 206, 226, 256); });
    (OUTFIT[t["Accessories"]] || { back() {} }).back(p, g, num);
    g.restore();
    // the face, turned away: cheek, snout and the edge of the lips, mostly hidden behind the fur
    p.shape((g2) => { g2.fillStyle = muzzle; g2.fillRect(0, 0, SIZE, SIZE); g2.fillStyle = pad; g2.fillRect(0, 0, SIZE, 136); }, () => { g.ellipse(80, 128, 36, 48, 0.15, 0, Math.PI * 2); });
    p.shape(lip, () => { g.ellipse(58, 162, 20, 13, -0.2, 0, Math.PI * 2); }, 5);
    p.shape(pad, () => { g.ellipse(48, 124, 14, 12, -0.2, 0, Math.PI * 2); }, 5);
    g.fillStyle = INK; g.beginPath(); g.ellipse(42, 126, 3, 4.5, 0, 0, Math.PI * 2); g.fill();
    p.line([56, 98, 70, 90, 84, 96], 4);   // the brow lid edge
    // the far ear, then the back of the head
    p.shape(muzzle, () => { g.ellipse(222, 118, 18, 24, 0.35, 0, Math.PI * 2); }, 5);
    p.shape(fur, () => shag(g, 146, 116, 76, 78, 36, 0, Math.PI * 2, 0.22));
    p.line([120, 140, 130, 160, 124, 176], 4); p.line([170, 140, 160, 160, 166, 176], 4); p.line([146, 130, 148, 154, 144, 174], 4);
    g.save(); g.translate(18, 2); g.rotate(-0.06);
    strap(p, g, t["Eyes"]);
    (HEAD[t["Head Gear"]] || { back() {} }).back(p, g);
    g.restore();
    faceExtras(p, g, t);
  }

  // img: the Yeti's NFT art, used for one-of-ones (which have no Fur trait)
  function draw(view, traits, number, img) {
    const c = newCanvas(), g = c.getContext("2d"), p = pen(g);
    const t = traits || {};
    artFur = !FUR[t["Fur"]] && img ? (() => { try { return furFromArt(img); } catch (e) { return null; } })() : null;
    (view === "back" ? back : threeQuarter)(g, p, t, number);
    artFur = null;
    return c;
  }

  root.SkimYetiArt = { draw, FUR, HEAD, OUTFIT, PADS };
})(window);
