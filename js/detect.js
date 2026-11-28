/*
 * detect.js — van foto naar digitaal fort
 *
 * Stappen (handig voor de spreekbeurt!):
 *  1. De speler snijdt de foto bij rond het fort. Dat stuk wordt verkleind
 *     zodat de computer snel kan rekenen.
 *  2. Elke pixel krijgt een kleur in HSV (tint, verzadiging, helderheid).
 *     - De speler tikt één keer op een blok: zo leert de computer welke
 *       kleur het hout op DEZE foto heeft (licht en camera verschillen altijd).
 *     - Lego is fel gekleurd: knalrood, knalgeel of blauw.
 *  3. We houden het grootste stuk "hout" over: dat is het fort.
 *     Het grootste stuk "lego" is de leider.
 *  4. We leggen een raster over het fort. Eén hokje = 0,78 cm (de dikte
 *     van een Kapla-blok). Een blok is dan precies 1 x 3 x 15 hokjes.
 *  5. De computer "legt" van onder naar boven virtuele blokken op de
 *     plaatsen waar hout is (staand of liggend), zoals een puzzel.
 *  6. Het Lego-poppetje is ons ijkpunt: het is altijd ±4 cm (±5 hokjes) hoog.
 *     Zo weet de computer hoe groot één hokje op de foto is.
 */
(function () {
  const GB = (window.GB = window.GB || {});

  // Afmetingen van één Kapla-blok in cm en in "eenheden" (1 eenheid = 0,78 cm)
  GB.KAPLA = { L: 11.7, W: 2.34, T: 0.78 };
  GB.UNIT_CM = 0.78;

  // Hoe een blok eruitziet van voren (breedte x hoogte in eenheden)
  GB.SHAPES = {
    "staand-breed": { w: 3, h: 15, label: "Staand (breed)" },
    "staand-smal": { w: 1, h: 15, label: "Staand (smal)" },
    "liggend-kant": { w: 15, h: 3, label: "Liggend op de kant" },
    "liggend-plat": { w: 15, h: 1, label: "Liggend plat" },
    "kop-liggend": { w: 3, h: 1, label: "Kopse kant (liggend)" },
    "kop-staand": { w: 1, h: 3, label: "Kopse kant (staand)" },
  };
  // Volgorde voor "draaien" in de editor
  GB.SHAPE_CYCLE = ["staand-breed", "staand-smal", "liggend-kant", "liggend-plat", "kop-liggend", "kop-staand"];

  // Leider (Lego-poppetje ≈ 1,6 cm breed, 3,9 cm hoog)
  GB.LEADER = { w: 2, h: 5 };
  // Voor het ijken: een Lego-poppetje (met nopje op het hoofd) is ±4,0 cm hoog
  GB.LEADER_CM = 4.0;

  const MAX_DIM = 360; // analyse-resolutie

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d > 0) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return [h, max === 0 ? 0 : d / max, max];
  }

  // Lego-kleur van een pixel: 0 = geen, 1 = rood, 2 = geel, 3 = blauw, 4 = groen
  function legoColor(h, s, v) {
    if ((h < 12 || h > 335) && s > 0.55 && v > 0.18) return 1;
    if (h >= 25 && h <= 65 && s > 0.62 && v > 0.35) return 2;
    if (h >= 190 && h <= 260 && s > 0.35 && v > 0.08) return 3;
    if (h >= 90 && h <= 160 && s > 0.45 && v > 0.15) return 4;
    return 0;
  }

  // Hout volgens de kleur die de speler aanduidde (ref = {h, s, v})
  function isWoodLike(h, s, v, ref, sens) {
    if (!ref) return isWood(h, s, v, sens);
    let dh = Math.abs(h - ref.h);
    if (dh > 180) dh = 360 - dh;
    const hTol = 6 + sens * 14; // 6° .. 20°
    const sTol = 0.04 + sens * 0.12;
    return (
      s > 0.05 &&
      dh <= hTol &&
      s >= ref.s - sTol &&
      s <= ref.s + sTol * 2.5 && // schaduwkanten zijn vaak iets verzadigder
      v >= ref.v * (0.7 - sens * 0.35) &&
      v <= ref.v * (1.3 + sens * 0.4)
    );
  }

  function isWood(h, s, v, sens) {
    // sens 0..1: hoger = meer pixels tellen als hout
    const sMin = 0.27 - sens * 0.18; // 0.09 .. 0.27
    const vMin = 0.3 - sens * 0.16; // 0.14 .. 0.30
    const hMax = 26 + sens * 10; // 26 .. 36
    return h >= 6 && h <= hMax && s >= sMin && s <= 0.8 && v >= vMin;
  }

  // Morfologie: dichten (kleine gaatjes vullen) en openen (ruis weghalen)
  function dilate(m, w, h) {
    const o = new Uint8Array(m.length);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let dy = -1; dy <= 1 && !v; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < w && yy < h && m[yy * w + xx]) { v = 1; break; }
          }
        o[y * w + x] = v;
      }
    return o;
  }
  function erode(m, w, h) {
    const o = new Uint8Array(m.length);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let v = 1;
        for (let dy = -1; dy <= 1 && v; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h || !m[yy * w + xx]) { v = 0; break; }
          }
        o[y * w + x] = v;
      }
    return o;
  }

  // Samenhangende gebieden zoeken (flood fill)
  function components(m, w, h) {
    const label = new Int32Array(m.length).fill(-1);
    const comps = [];
    const stack = [];
    for (let i = 0; i < m.length; i++) {
      if (!m[i] || label[i] >= 0) continue;
      const c = { id: comps.length, area: 0, x0: w, y0: h, x1: 0, y1: 0 };
      label[i] = c.id;
      stack.push(i);
      while (stack.length) {
        const j = stack.pop();
        const x = j % w, y = (j / w) | 0;
        c.area++;
        if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x;
        if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
        const nb = [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1];
        for (const k of nb) if (k >= 0 && m[k] && label[k] < 0) { label[k] = c.id; stack.push(k); }
      }
      comps.push(c);
    }
    return { label, comps };
  }

  /**
   * Snij de foto bij en verklein ze. crop = {x, y, w, h} in pixels van de originele foto.
   */
  GB.prepareImage = function (img, crop) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    crop = crop || { x: 0, y: 0, w: iw, h: ih };
    const f = Math.min(1, MAX_DIM / Math.max(crop.w, crop.h));
    const w = Math.max(1, Math.round(crop.w * f)), h = Math.max(1, Math.round(crop.h * f));
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data; // faalt bij een "onveilige" foto (file://)
    const hsv = new Float32Array(w * h * 3);
    for (let i = 0, p = 0; i < w * h; i++, p += 4) {
      const [hh, s, v] = rgbToHsv(data[p], data[p + 1], data[p + 2]);
      hsv[i * 3] = hh; hsv[i * 3 + 1] = s; hsv[i * 3 + 2] = v;
    }
    return { img, crop, scale: f, w, h, hsv };
  };

  /** Lees de houtkleur rond punt (x, y) (in pixels van de verkleinde foto): mediaan van een vierkantje. */
  GB.sampleWood = function (prep, x, y) {
    const r = Math.max(2, Math.round(Math.min(prep.w, prep.h) / 80));
    const H = [], S = [], V = [];
    for (let yy = Math.round(y) - r; yy <= Math.round(y) + r; yy++)
      for (let xx = Math.round(x) - r; xx <= Math.round(x) + r; xx++) {
        if (xx < 0 || yy < 0 || xx >= prep.w || yy >= prep.h) continue;
        const i = (yy * prep.w + xx) * 3;
        H.push(prep.hsv[i]); S.push(prep.hsv[i + 1]); V.push(prep.hsv[i + 2]);
      }
    const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
    return { h: med(H), s: med(S), v: med(V) };
  };

  /**
   * Analyseer een (bijgesneden) foto. Geeft het hout-masker, het fort-kader en de leider terug.
   * opts: { sensitivity, wood: {h,s,v} | null, leaderBox: {x0,y0,x1,y1} | null }
   */
  GB.analyzeImage = function (prep, opts = {}) {
    const sensitivity = opts.sensitivity ?? 0.5;
    const { w, h, hsv } = prep;
    let wood = new Uint8Array(w * h);
    let lego = new Uint8Array(w * h);
    const col = new Uint8Array(w * h);
    const count = [0, 0, 0, 0, 0];
    for (let i = 0; i < w * h; i++) {
      const c = legoColor(hsv[i * 3], hsv[i * 3 + 1], hsv[i * 3 + 2]);
      col[i] = c;
      count[c]++;
    }
    // Een Lego-kleur die een groot deel van de foto vult, is achtergrond (bv. een groene
    // Lego-plaat of een blauw laken), geen poppetje.
    const isBackground = count.map((n, c) => c > 0 && n > w * h * 0.12);
    for (let i = 0; i < w * h; i++) {
      const c = col[i];
      if (c && !isBackground[c]) lego[i] = 1;
      else if (!c && isWoodLike(hsv[i * 3], hsv[i * 3 + 1], hsv[i * 3 + 2], opts.wood, sensitivity)) wood[i] = 1;
    }
    // ruis wegwerken
    wood = erode(dilate(wood, w, h), w, h); // dichten
    wood = dilate(erode(wood, w, h), w, h); // openen
    lego = erode(lego, w, h); // losse pixeltjes weg
    for (let k = 0; k < 4; k++) lego = dilate(lego, w, h); // hoofd, romp en benen samenvoegen

    // --- Leider: grootste lego-gebied ---
    const lc = components(lego, w, h);
    let leader = null;
    if (opts.leaderBox) {
      // door de speler aangeduid
      leader = Object.assign({ area: 1, manual: true }, opts.leaderBox);
      for (let y = Math.max(0, leader.y0 | 0); y <= Math.min(h - 1, leader.y1); y++)
        for (let x = Math.max(0, leader.x0 | 0); x <= Math.min(w - 1, leader.x1); x++) wood[y * w + x] = 0;
    } else {
      // tel per gebied de gele pixels (het typische hoofd van een Lego-poppetje)
      const yellow = new Int32Array(lc.comps.length);
      for (let i = 0; i < w * h; i++) if (col[i] === 2 && lc.label[i] >= 0) yellow[lc.label[i]]++;
      let best = -1;
      for (const c of lc.comps) {
        const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
        if (c.area < 40 || bh < bw * 0.9) continue; // poppetje is hoger dan breed
        if (c.area > w * h * 0.15 || bh > h * 0.8) continue; // veel te groot
        const borders = (c.x0 <= 0) + (c.y0 <= 0) + (c.x1 >= w - 1) + (c.y1 >= h - 1);
        if (borders >= 2) continue; // loopt tot in de hoeken: achtergrond
        const score = c.area * (yellow[c.id] > 10 ? 3 : 1);
        if (score > best) { best = score; leader = c; }
      }
    }
    if (leader && !leader.manual) {
      // de extra rand van het samenvoegen er weer af (min 1 pixel die het weghalen van ruis kostte)
      leader = { x0: leader.x0 + 3, y0: leader.y0 + 3, x1: leader.x1 - 3, y1: leader.y1 - 3, area: leader.area };
    }

    // --- Fort: grootste hout-gebied + stukken die er tegenaan liggen ---
    const wc = components(wood, w, h);
    const sorted = wc.comps.slice().sort((a, b) => b.area - a.area);
    const fortMask = new Uint8Array(w * h);
    let bbox = null;
    if (sorted.length) {
      const main = sorted[0];
      bbox = { x0: main.x0, y0: main.y0, x1: main.x1, y1: main.y1 };
      const padX = (main.x1 - main.x0) * 0.08, padY = (main.y1 - main.y0) * 0.08;
      const keep = new Set([main.id]);
      for (const c of sorted.slice(1)) {
        if (c.area < main.area * 0.01) continue;
        const touches = c.x1 >= main.x0 - padX && c.x0 <= main.x1 + padX && c.y1 >= main.y0 - padY && c.y0 <= main.y1 + padY;
        if (touches) {
          keep.add(c.id);
          bbox.x0 = Math.min(bbox.x0, c.x0); bbox.y0 = Math.min(bbox.y0, c.y0);
          bbox.x1 = Math.max(bbox.x1, c.x1); bbox.y1 = Math.max(bbox.y1, c.y1);
        }
      }
      for (let i = 0; i < w * h; i++) if (wood[i] && keep.has(wc.label[i])) fortMask[i] = 1;
    }
    if (leader && bbox) {
      // leider moet in de buurt van het fort staan; zijn voeten bepalen mee de grond
      bbox.y1 = Math.max(bbox.y1, leader.y1);
    }

    return { w, h, scale: prep.scale, crop: prep.crop, mask: fortMask, bbox, leader, sensitivity };
  };

  // Fractie hout per rastercel
  function cellFractions(an, u, ox, oy) {
    const cols = Math.ceil((an.bbox.x1 + 1 - ox) / u);
    const rows = Math.ceil((oy - an.bbox.y0) / u);
    const frac = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const x0 = ox + c * u, x1 = x0 + u;
        const y1 = oy - r * u, y0 = y1 - u; // r = 0 is onderaan
        let n = 0, t = 0;
        for (let y = Math.max(0, Math.floor(y0)); y < Math.min(an.h, Math.ceil(y1)); y++)
          for (let x = Math.max(0, Math.floor(x0)); x < Math.min(an.w, Math.ceil(x1)); x++) {
            t++;
            n += an.mask[y * an.w + x];
          }
        frac[r * cols + c] = t ? n / t : 0;
      }
    return { cols, rows, frac };
  }

  const ORDER = ["staand-breed", "liggend-kant", "staand-smal", "liggend-plat", "kop-liggend", "kop-staand"];

  // De "puzzel": leg blokken van onder naar boven
  function decomposeGrid(grid, leaderCells) {
    const { cols, rows, frac } = grid;
    const claimed = new Uint8Array(cols * rows);
    const blocked = new Uint8Array(cols * rows);
    if (leaderCells) for (const i of leaderCells) blocked[i] = 1;
    const filled = (i) => frac[i] >= 0.5 && !blocked[i];
    const blocks = [];
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (!filled(i) || claimed[i]) continue;
        let best = null;
        for (const id of ORDER) {
          const s = GB.SHAPES[id];
          if (c + s.w > cols + 1 || r + s.h > rows + 1) continue; // 1 cel speling aan de rand
          let sum = 0, ok = true;
          for (let dr = 0; dr < s.h && ok; dr++)
            for (let dc = 0; dc < s.w; dc++) {
              const cc = c + dc, rr = r + dr;
              if (cc >= cols || rr >= rows) continue; // buiten raster telt als leeg
              const j = rr * cols + cc;
              if (claimed[j] || blocked[j]) { ok = false; break; }
              sum += frac[j];
            }
          if (!ok) continue;
          const cov = sum / (s.w * s.h);
          const small = s.w * s.h <= 3;
          if (cov >= (small ? 0.85 : 0.62)) {
            const score = sum * (0.7 + 0.3 * cov);
            if (!best || score > best.score) best = { id, score };
          }
        }
        if (!best) { claimed[i] = 1; continue; }
        const s = GB.SHAPES[best.id];
        for (let dr = 0; dr < s.h; dr++)
          for (let dc = 0; dc < s.w; dc++) {
            const cc = c + dc, rr = r + dr;
            if (cc < cols && rr < rows) claimed[rr * cols + cc] = 1;
          }
        blocks.push({ type: best.id, x: c, y: r });
      }
    return blocks;
  }

  function fitError(grid, blocks) {
    const { cols, rows, frac } = grid;
    const cover = new Uint8Array(cols * rows);
    for (const b of blocks) {
      const s = GB.SHAPES[b.type];
      for (let dr = 0; dr < s.h; dr++)
        for (let dc = 0; dc < s.w; dc++) {
          const cc = b.x + dc, rr = b.y + dr;
          if (cc < cols && rr < rows) cover[rr * cols + cc] = 1;
        }
    }
    let err = 0, total = 0;
    for (let i = 0; i < frac.length; i++) {
      err += Math.abs(frac[i] - cover[i]);
      total += frac[i];
    }
    return total ? err / total : 1;
  }

  function leaderCellsFor(an, grid, u, ox, oy) {
    if (!an.leader) return null;
    const L = an.leader, cells = [];
    for (let r = 0; r < grid.rows; r++)
      for (let c = 0; c < grid.cols; c++) {
        const x0 = ox + c * u, y1 = oy - r * u;
        const cx = x0 + u / 2, cy = y1 - u / 2;
        if (cx >= L.x0 - u * 0.3 && cx <= L.x1 + u * 0.3 && cy >= L.y0 - u * 0.3 && cy <= L.y1 + u * 0.3) cells.push(r * grid.cols + c);
      }
    return cells;
  }

  /**
   * Bouw een fort uit de analyse, bij een gegeven rastergrootte u (pixels per eenheid).
   * Zonder u zoekt de computer zelf de best passende grootte.
   */
  GB.buildFort = function (an) {
    if (!an.bbox) return { blocks: [], leader: { x: 4, y: 0 }, u: 10, ox: 0, oy: 0, error: 1 };
    const oy = an.bbox.y1 + 1;
    const run = (uu, ox) => {
      const grid = cellFractions(an, uu, ox, oy);
      const blocks = decomposeGrid(grid, leaderCellsFor(an, grid, uu, ox, oy));
      const error = fitError(grid, blocks);
      // kleine straf per blok: liever een eenvoudige uitleg
      return { blocks, grid, u: uu, ox, error, score: error + blocks.length * 0.012 };
    };
    // Schaal: het Lego-poppetje is het ijkpunt (5 hokjes hoog). Omdat het poppetje soms
    // iets verder van de camera staat dan de voorkant van het fort, laten we een klein
    // beetje speling (-5% .. +8%). Ook schuiven we het raster een fractie van een hokje
    // opzij, zodat de hokjes mooi op de randen van de blokken vallen.
    let us;
    if (an.leader) {
      const u0 = (an.leader.y1 - an.leader.y0 + 1) / (GB.LEADER_CM / GB.UNIT_CM);
      us = [0.95, 0.98, 1, 1.02, 1.05, 1.08].map((f) => Math.max(1.5, u0 * f));
    } else {
      // noodoplossing zonder leider: verschillende schalen proberen
      const bh = an.bbox.y1 - an.bbox.y0 + 1;
      us = [];
      for (let k = 0; k <= 30; k++) us.push(Math.max(1.5, bh / 45 + ((bh / 12 - bh / 45) * k) / 30));
    }
    let res = null;
    for (const uu of us)
      for (const ph of [0, 0.25, 0.5, 0.75]) {
        const r = run(uu, an.bbox.x0 - ph * uu);
        if (!res || r.score < res.score) res = r;
      }
    const ox = res.ox;
    // leider omzetten naar eenheden
    let leader;
    if (an.leader) {
      const L = an.leader;
      leader = {
        x: Math.round(((L.x0 + L.x1) / 2 - ox) / res.u - GB.LEADER.w / 2),
        y: Math.max(0, Math.round((oy - (L.y1 + 1)) / res.u)),
        detected: true,
      };
    } else {
      leader = { x: Math.max(0, Math.round(res.grid.cols / 2 - 1)), y: 0, detected: false };
    }
    return { blocks: res.blocks, leader, u: res.u, ox, oy, error: res.error, cols: res.grid.cols, rows: res.grid.rows };
  };

  // Voorbeeldfort (zoals op de foto in de opdracht) voor wie geen foto heeft
  GB.demoFort = function () {
    return {
      blocks: [
        { type: "staand-breed", x: 0, y: 0 },
        { type: "staand-smal", x: 3, y: 0 },
        { type: "staand-smal", x: 11, y: 0 },
        { type: "staand-breed", x: 12, y: 0 },
        { type: "liggend-plat", x: 0, y: 15 },
        { type: "liggend-plat", x: 0, y: 16 },
        { type: "liggend-plat", x: 0, y: 17 },
        { type: "kop-staand", x: 5, y: 0 },
        { type: "kop-staand", x: 9, y: 0 },
      ],
      leader: { x: 6, y: 0 },
    };
  };
})();
