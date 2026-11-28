/* draw.js — tekenfuncties die zowel de editor als het spel gebruiken */
(function () {
  const GB = (window.GB = window.GB || {});
  GB.PLAYER_COLORS = ["#d63b2f", "#2f6fd6"];

  // Eenvoudige pseudo-random zodat elk blok altijd dezelfde houtnerf heeft
  function rand(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }

  /** Teken een houten blok gecentreerd rond (0,0) met breedte w en hoogte h. */
  GB.drawWood = function (ctx, w, h, seed = 1, opts = {}) {
    const r = rand(seed * 7919 + 13);
    const base = opts.color || `hsl(${28 + r() * 6}, ${48 + r() * 10}%, ${70 + r() * 6}%)`;
    ctx.fillStyle = base;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    // houtnerf: lijnen in de lengterichting
    ctx.save();
    ctx.beginPath();
    ctx.rect(-w / 2, -h / 2, w, h);
    ctx.clip();
    ctx.strokeStyle = "rgba(140, 90, 45, 0.28)";
    ctx.lineWidth = Math.max(0.6, Math.min(w, h) * 0.06);
    const horizontal = w >= h;
    const len = horizontal ? w : h, across = horizontal ? h : w;
    const n = Math.max(2, Math.round(across / 4));
    for (let i = 0; i < n; i++) {
      const off = -across / 2 + (across * (i + 0.5 + (r() - 0.5) * 0.6)) / n;
      const wob = (r() - 0.5) * across * 0.3;
      ctx.beginPath();
      if (horizontal) {
        ctx.moveTo(-len / 2, off);
        ctx.quadraticCurveTo(0, off + wob, len / 2, off);
      } else {
        ctx.moveTo(off, -len / 2);
        ctx.quadraticCurveTo(off + wob, 0, off, len / 2);
      }
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = opts.stroke || "#8a5d34";
    ctx.lineWidth = opts.lineWidth || 1.2;
    ctx.strokeRect(-w / 2, -h / 2, w, h);

    // barsten bij schade (0 = heel, 1 = bijna kapot)
    if (opts.damage > 0.02) {
      const cr = rand(seed * 31 + 7);
      const n = Math.ceil(opts.damage * 4);
      const long = Math.max(w, h), short = Math.min(w, h);
      ctx.save();
      ctx.beginPath();
      ctx.rect(-w / 2, -h / 2, w, h);
      ctx.clip();
      ctx.strokeStyle = "rgba(60, 35, 15, 0.85)";
      ctx.lineWidth = Math.max(1, short * 0.08);
      for (let i = 0; i < n; i++) {
        // barst dwars over het blok, met een paar knikjes
        const pos = (cr() - 0.5) * long * 0.8;
        const steps = 4;
        ctx.beginPath();
        for (let k = 0; k <= steps; k++) {
          const a = -short / 2 + (short * k) / steps;
          const b = pos + (cr() - 0.5) * short * 0.9 * opts.damage + (k * long * 0.03 * (cr() - 0.5));
          if (w >= h) k ? ctx.lineTo(b, a) : ctx.moveTo(b, a);
          else k ? ctx.lineTo(a, b) : ctx.moveTo(a, b);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  /** Teken een Lego-leider gecentreerd rond (0,0) in een kader w x h. */
  GB.drawLeader = function (ctx, w, h, playerIdx = 0, opts = {}) {
    const torso = GB.PLAYER_COLORS[playerIdx] || "#d63b2f";
    const legs = playerIdx === 0 ? "#284a9c" : "#2b2b2b";
    const top = -h / 2;
    const headH = h * 0.3, torsoH = h * 0.35, legH = h * 0.35;
    ctx.lineWidth = Math.max(1, w * 0.05);
    ctx.strokeStyle = "rgba(0,0,0,.45)";
    // hoofd
    ctx.fillStyle = "#f6c925";
    const hw = w * 0.62;
    ctx.fillRect(-hw * 0.3, top, hw * 0.6, headH * 0.15); // nopje
    roundRect(ctx, -hw / 2, top + headH * 0.12, hw, headH * 0.88, w * 0.12);
    ctx.fill(); ctx.stroke();
    // gezichtje
    ctx.fillStyle = "#222";
    const ey = top + headH * 0.5;
    dot(ctx, -hw * 0.18, ey, w * 0.05);
    dot(ctx, hw * 0.18, ey, w * 0.05);
    ctx.beginPath();
    ctx.lineWidth = Math.max(0.8, w * 0.04);
    ctx.strokeStyle = "#222";
    if (opts.sad) ctx.arc(0, ey + headH * 0.35, hw * 0.2, Math.PI * 1.15, Math.PI * 1.85);
    else ctx.arc(0, ey + headH * 0.05, hw * 0.22, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
    // romp (trapezium) + armen
    const ty = top + headH;
    ctx.fillStyle = torso;
    ctx.strokeStyle = "rgba(0,0,0,.45)";
    ctx.lineWidth = Math.max(1, w * 0.05);
    ctx.beginPath();
    ctx.moveTo(-w * 0.3, ty);
    ctx.lineTo(w * 0.3, ty);
    ctx.lineTo(w * 0.42, ty + torsoH);
    ctx.lineTo(-w * 0.42, ty + torsoH);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#f6c925";
    dot(ctx, -w * 0.44, ty + torsoH * 0.95, w * 0.08);
    dot(ctx, w * 0.44, ty + torsoH * 0.95, w * 0.08);
    // benen
    const ly = ty + torsoH;
    ctx.fillStyle = legs;
    ctx.fillRect(-w * 0.42, ly, w * 0.4, legH);
    ctx.fillRect(w * 0.02, ly, w * 0.4, legH);
    ctx.strokeRect(-w * 0.42, ly, w * 0.4, legH);
    ctx.strokeRect(w * 0.02, ly, w * 0.4, legH);
  };

  function dot(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  GB.roundRect = roundRect;
})();
