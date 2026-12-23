/*
 * Pilot artwork, drawn onto 256x256 canvases that the game uses as textures.
 * Pilots: Mystic Yetis (yetiCanvases, from the holder's NFT art), or without one Lofi, the built-in Yeti (pilotCanvases).
 */
(function (root) {
  const SIZE = 256;

  function newCanvas() {
    const c = document.createElement("canvas");
    c.width = c.height = SIZE;
    return c;
  }

  // The built-in pilot: Lofi, a Yeti drawn from traits (js/yeti-art.js), rides the rocket for anyone without a Mystic Yeti
  const PILOTS = [];
  function pilotCanvases() {
    const YA = root.SkimYetiArt;
    if (!YA) { const c = newCanvas(); return { front: c, side: c, back: c }; }
    return { front: YA.draw("front", YA.LOFI, 0), side: YA.draw("side", YA.LOFI, 0), back: YA.draw("back", YA.LOFI, 0) };
  }

  function dotCanvas() {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.4, "rgba(255,255,255,0.8)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return c;
  }

  // A Mystic Yeti pilot: the holder's own NFT art, cut into a round portrait with an ice-blue rim so it sits
  // in the rocket seat like the other riders. Same picture from every side (the art is a front view).
  function yetiCanvases(img) {
    const c = newCanvas(), g = c.getContext("2d"), S = c.width, R = S * 0.42, cx = S / 2, cy = S / 2;
    g.save();
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.closePath(); g.clip();
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, k = Math.max((2 * R) / w, (2 * R) / h);
    g.drawImage(img, cx - (w * k) / 2, cy - (h * k) / 2, w * k, h * k);
    g.restore();
    g.lineWidth = S * 0.035; g.strokeStyle = "#151515";
    g.beginPath(); g.arc(cx, cy, R + S * 0.012, 0, Math.PI * 2); g.stroke();
    g.lineWidth = S * 0.022; g.strokeStyle = "#9fd8ff";
    g.beginPath(); g.arc(cx, cy, R - S * 0.004, 0, Math.PI * 2); g.stroke();
    return { front: c, side: c, back: c };
  }

  root.SkimArt = { PILOTS, pilotCanvases, dotCanvas, yetiCanvases };
})(window);
