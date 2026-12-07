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
  const FUR = {
    "Tie Dye": (g) => {
      const gr = g.createLinearGradient(0, 0, SIZE, SIZE);
      gr.addColorStop(0, "#f06ee6"); gr.addColorStop(0.3, "#b77ef0"); gr.addColorStop(0.55, "#6fc3e8");
      gr.addColorStop(0.75, "#e58ad8"); gr.addColorStop(1, "#56c9b8");
      g.fillStyle = gr; g.fillRect(0, 0, SIZE, SIZE);
      streaks(g, "rgba(255,255,255,0.75)", 34);
    },
  };
  const furFill = (name) => FUR[name] || ((g) => { g.fillStyle = "#e9e9ef"; g.fillRect(0, 0, SIZE, SIZE); streaks(g, "rgba(255,255,255,0.8)"); });

  // ---------- Face ----------
  const SKIN = "#ffdcf0";
  const PADS = { Pink: "#f5a3b3", Purple: "#c9a0f0", Blue: "#9cc7f5" };

  // ---------- Head Gear ----------
  const HEAD = {
    "Cowboy Hat": {
      side(p, g) {
        // crown, then the brim in front of it (a long curved brim seen edge-on, tipped down at the front)
        p.shape("#83553a", () => { g.moveTo(84, 62); g.quadraticCurveTo(80, 24, 104, 14); g.quadraticCurveTo(126, 22, 140, 12); g.quadraticCurveTo(170, 18, 176, 60); });
        p.shape("#e35d12", () => { g.moveTo(84, 54); g.lineTo(177, 52); g.lineTo(177, 62); g.lineTo(84, 64); });
        p.shape("#f4f4f4", () => { g.moveTo(106, 22); g.lineTo(126, 20); g.lineTo(128, 50); g.lineTo(108, 52); }, 4);
        g.fillStyle = INK; g.font = "bold 13px Arial"; g.fillText("A", 111, 35);
        p.shape("#6a4029", () => { g.moveTo(24, 74); g.quadraticCurveTo(30, 58, 70, 62); g.quadraticCurveTo(140, 66, 226, 56); g.quadraticCurveTo(236, 62, 226, 70);
          g.quadraticCurveTo(150, 80, 70, 74); g.quadraticCurveTo(40, 74, 28, 82); });
      },
      back(p, g) {
        p.shape("#83553a", () => { g.moveTo(76, 66); g.quadraticCurveTo(72, 22, 104, 12); g.quadraticCurveTo(128, 22, 152, 12); g.quadraticCurveTo(184, 22, 180, 66); });
        p.shape("#e35d12", () => { g.moveTo(76, 56); g.lineTo(180, 56); g.lineTo(180, 66); g.lineTo(76, 66); });
        p.shape("#6a4029", () => { g.moveTo(14, 62); g.quadraticCurveTo(20, 80, 60, 78); g.quadraticCurveTo(128, 84, 196, 78); g.quadraticCurveTo(236, 80, 242, 62);
          g.quadraticCurveTo(230, 72, 196, 68); g.quadraticCurveTo(128, 74, 60, 68); g.quadraticCurveTo(26, 72, 14, 62); });
      },
    },
  };

  // ---------- Accessories (outfit) ----------
  const OUTFIT = {
    "Sui Basketball Jersey": {
      side(p, g) {
        p.shape("#4fa0ff", () => { g.moveTo(92, 256); g.lineTo(98, 206); g.quadraticCurveTo(110, 196, 124, 198); g.quadraticCurveTo(150, 212, 176, 200);
          g.quadraticCurveTo(196, 204, 204, 222); g.lineTo(210, 256); });
        p.line([112, 202, 140, 214, 172, 204], 6, "#ffffff");
        // the Sui drop on the chest, facing left
        p.shape("#ffffff", () => { g.moveTo(112, 226); g.quadraticCurveTo(100, 240, 112, 248); g.quadraticCurveTo(124, 240, 112, 226); }, 3);
      },
      back(p, g, num) {
        p.shape("#4fa0ff", () => { g.moveTo(62, 256); g.lineTo(70, 206); g.quadraticCurveTo(100, 196, 128, 198); g.quadraticCurveTo(156, 196, 186, 206); g.lineTo(194, 256); });
        p.line([84, 204, 128, 212, 172, 204], 6, "#ffffff");
        g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
        g.font = "bold 17px Arial, sans-serif"; g.fillText("LOFI", 128, 228);
        g.font = "bold 22px Arial, sans-serif"; g.fillText(String(num || ""), 128, 245);
        g.textAlign = "start"; g.textBaseline = "alphabetic";
      },
    },
  };

  // ---------- Eyes (side view only: the back of the head hides them) ----------
  const EYES = {
    Normal: (p, g, pad) => {
      p.shape("#ffffff", () => { g.ellipse(84, 108, 17, 13, -0.1, 0, Math.PI * 2); }, 4);
      g.fillStyle = INK; g.beginPath(); g.ellipse(76, 110, 8, 10, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(73, 106, 2.5, 0, Math.PI * 2); g.fill();
      // heavy, sleepy upper lid in the pad colour
      p.shape(pad, () => { g.moveTo(64, 104); g.quadraticCurveTo(84, 88, 104, 100); g.quadraticCurveTo(84, 98, 64, 104); }, 4);
      p.line([60, 92, 84, 80, 108, 92], 4);
    },
  };

  // ---------- Mouth (side view) ----------
  const MOUTH = {
    "Blue Yelling": (p, g) => {
      p.shape("#4f9ad8", () => { g.moveTo(112, 146); g.quadraticCurveTo(80, 136, 46, 146); g.quadraticCurveTo(34, 160, 46, 176); g.quadraticCurveTo(80, 188, 116, 176); });
      p.shape("#263646", () => { g.moveTo(108, 154); g.quadraticCurveTo(78, 148, 54, 156); g.quadraticCurveTo(48, 162, 54, 168); g.quadraticCurveTo(80, 174, 108, 168); }, 4);
    },
  };

  // ---------- the Yeti ----------
  function side(g, p, t) {
    const fur = furFill(t["Fur"]), pad = PADS[t["Face Pads"]] || PADS.Pink;
    // shoulders and arm (fur), the outfit over them
    p.shape(fur, () => { g.moveTo(70, 256); g.quadraticCurveTo(76, 200, 120, 190); g.quadraticCurveTo(190, 186, 214, 214); g.lineTo(224, 256); });
    (OUTFIT[t["Accessories"]] || { side() {} }).side(p, g);
    p.shape(fur, () => { g.moveTo(96, 256); g.quadraticCurveTo(86, 222, 100, 204); g.quadraticCurveTo(116, 214, 122, 256); });   // near arm
    // head: shaggy fur, face patch on the left with a snout, the ear on the fur
    p.shape(fur, () => shag(g, 146, 124, 84, 82, 34, 0, Math.PI * 2, 0.22));
    p.shape(fur, () => shag(g, 104, 186, 42, 22, 14, 0, Math.PI * 2, 0.35));   // the shaggy chin mane under the face
    p.shape(SKIN, () => { g.moveTo(128, 70); g.quadraticCurveTo(70, 66, 62, 96); g.quadraticCurveTo(48, 104, 40, 122); g.quadraticCurveTo(34, 140, 52, 144);
      g.quadraticCurveTo(56, 178, 96, 190); g.quadraticCurveTo(130, 194, 136, 160); g.quadraticCurveTo(142, 110, 128, 70); });
    p.shape(pad, () => { g.ellipse(48, 128, 16, 13, -0.2, 0, Math.PI * 2); }, 5);           // snout
    g.fillStyle = INK; g.beginPath(); g.ellipse(42, 130, 3.5, 5, 0, 0, Math.PI * 2); g.fill();
    p.shape("#ffd2e8", () => { g.ellipse(176, 116, 20, 26, 0.2, 0, Math.PI * 2); }, 5);        // ear
    p.line([174, 104, 168, 118, 176, 132], 4);
    (EYES[t["Eyes"]] || EYES.Normal)(p, g, pad);
    (MOUTH[t["Mouth"]] || (() => p.line([56, 166, 84, 172, 112, 166], 5)))(p, g);
    (HEAD[t["Head Gear"]] || { side() {} }).side(p, g);
  }
  function back(g, p, t, num) {
    const fur = furFill(t["Fur"]);
    p.shape(fur, () => { g.moveTo(30, 256); g.quadraticCurveTo(34, 206, 80, 192); g.lineTo(176, 192); g.quadraticCurveTo(222, 206, 226, 256); });
    (OUTFIT[t["Accessories"]] || { back() {} }).back(p, g, num);
    // ears either side, then the back of the head: all fur
    p.shape("#ffd2e8", () => { g.ellipse(48, 118, 18, 24, -0.3, 0, Math.PI * 2); }, 5);
    p.shape("#ffd2e8", () => { g.ellipse(208, 118, 18, 24, 0.3, 0, Math.PI * 2); }, 5);
    p.shape(fur, () => shag(g, 128, 116, 80, 78, 36, 0, Math.PI * 2, 0.22));
    // a few tufts so the back reads as hair, not a ball
    p.line([100, 140, 112, 160, 106, 176], 4); p.line([156, 140, 144, 160, 150, 176], 4); p.line([128, 130, 130, 154, 126, 174], 4);
    (HEAD[t["Head Gear"]] || { back() {} }).back(p, g);
  }

  // Three-quarter back view (home screen): the rocket flies away up and to the left, so the Yeti is seen mostly
  // from behind, turned a little: the back of the head, hat and jersey, with the cheek, snout and lips peeking
  // out on the left, looking where the rocket goes.
  const LIP = { Blue: "#4f9ad8", Pink: "#f08bb0", Purple: "#a57be0" };
  function threeQuarter(g, p, t, num) {
    const fur = furFill(t["Fur"]), pad = PADS[t["Face Pads"]] || PADS.Pink;
    const lip = LIP[String(t["Mouth"] || "").split(" ")[0]] || LIP.Pink;
    g.save(); g.translate(10, 0);
    p.shape(fur, () => { g.moveTo(30, 256); g.quadraticCurveTo(34, 206, 80, 192); g.lineTo(176, 192); g.quadraticCurveTo(222, 206, 226, 256); });
    (OUTFIT[t["Accessories"]] || { back() {} }).back(p, g, num);
    g.restore();
    // the face, turned away: cheek, snout and the edge of the lips, mostly hidden behind the fur
    p.shape(SKIN, () => { g.ellipse(80, 128, 36, 48, 0.15, 0, Math.PI * 2); });
    p.shape(lip, () => { g.ellipse(58, 162, 20, 13, -0.2, 0, Math.PI * 2); }, 5);
    p.shape(pad, () => { g.ellipse(48, 124, 14, 12, -0.2, 0, Math.PI * 2); }, 5);
    g.fillStyle = INK; g.beginPath(); g.ellipse(42, 126, 3, 4.5, 0, 0, Math.PI * 2); g.fill();
    p.line([56, 98, 70, 90, 84, 96], 4);   // the brow lid edge
    // the far ear, then the back of the head
    p.shape("#ffd2e8", () => { g.ellipse(222, 118, 18, 24, 0.35, 0, Math.PI * 2); }, 5);
    p.shape(fur, () => shag(g, 146, 116, 76, 78, 36, 0, Math.PI * 2, 0.22));
    p.line([120, 140, 130, 160, 124, 176], 4); p.line([170, 140, 160, 160, 166, 176], 4); p.line([146, 130, 148, 154, 144, 174], 4);
    g.save(); g.translate(18, 2); g.rotate(-0.06);
    (HEAD[t["Head Gear"]] || { back() {} }).back(p, g);
    g.restore();
  }

  function draw(view, traits, number) {
    const c = newCanvas(), g = c.getContext("2d"), p = pen(g);
    (view === "back" ? back : view === "threequarter" ? threeQuarter : side)(g, p, traits || {}, number);
    return c;
  }

  root.SkimYetiArt = { draw, FUR, HEAD, OUTFIT, EYES, MOUTH, PADS };
})(window);
