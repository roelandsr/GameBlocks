/* editor.js — de speler controleert en verbetert het herkende fort */
(function () {
  const GB = (window.GB = window.GB || {});

  function rectOf(item) {
    const s = item.type ? GB.SHAPES[item.type] : GB.LEADER;
    return { x: item.x, y: item.y, w: s.w, h: s.h };
  }
  function overlap(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }
  GB.rectOf = rectOf;

  /** Geeft de set van items terug die met iets anders overlappen. */
  GB.findOverlaps = function (fort) {
    const items = [...fort.blocks, fort.leader];
    const bad = new Set();
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++)
        if (overlap(rectOf(items[i]), rectOf(items[j]))) { bad.add(items[i]); bad.add(items[j]); }
    return bad;
  };

  /** Haal overlappende blokken weg (na automatische herkenning) en zet de leider vrij. */
  GB.cleanFort = function (fort) {
    const kept = [];
    for (const b of fort.blocks) {
      const r = rectOf(b);
      if (!kept.some((k) => overlap(rectOf(k), r))) kept.push(b);
    }
    fort.blocks = kept;
    GB.freeLeader(fort);
    GB.compactFort(fort);
    return fort;
  };

  /**
   * Laat alles recht naar beneden zakken tot het op de grond of op een ander blok staat.
   * De herkenning zet blokken soms een hokje te hoog; zo begint het spel zonder zwevende
   * blokken die bij de start omvallen.
   */
  GB.compactFort = function (fort) {
    const items = [...fort.blocks, fort.leader].map((it) => ({ it, r: rectOf(it) }));
    items.sort((a, b) => a.r.y - b.r.y);
    const placed = [];
    for (const { it, r } of items) {
      let y = 0;
      for (const p of placed) if (p.x < r.x + r.w && r.x < p.x + p.w) y = Math.max(y, p.y + p.h);
      it.y = y;
      placed.push({ x: r.x, y, w: r.w, h: r.h });
    }
    return fort;
  };

  /** Schuif de leider omhoog tot hij nergens meer in een blok staat. */
  GB.freeLeader = function (fort) {
    const L = fort.leader;
    for (let k = 0; k < 200; k++) {
      const r = rectOf(L);
      if (!fort.blocks.some((b) => overlap(rectOf(b), r))) return;
      L.y++;
    }
  };

  let seedCounter = 1;
  GB.newSeed = () => seedCounter++;

  class Editor {
    constructor(canvas, onChange) {
      this.cv = canvas;
      this.ctx = canvas.getContext("2d");
      this.onChange = onChange || (() => {});
      this.fort = { blocks: [], leader: { x: 4, y: 0 } };
      this.photo = null; // {img, an, u, ox, oy}
      this.tool = "select";
      this.selected = null;
      this.drag = null;
      this.showPhoto = true;
      this.showMask = false;
      this.playerIdx = 0;
      this.maskCanvas = null;

      canvas.addEventListener("pointerdown", (e) => this.down(e));
      canvas.addEventListener("pointermove", (e) => this.move(e));
      window.addEventListener("pointerup", () => this.up());
      window.addEventListener("keydown", (e) => {
        if (!canvas.offsetParent) return; // editor niet zichtbaar
        if (e.target.tagName === "INPUT") return;
        if (e.key === "Delete" || e.key === "Backspace") this.deleteSelected();
        if (e.key === "r" || e.key === "R") this.rotateSelected();
      });
    }

    load(fort, photo, playerIdx) {
      this.fort = fort;
      for (const b of fort.blocks) b.seed = b.seed || GB.newSeed();
      this.photo = photo || null;
      this.playerIdx = playerIdx;
      this.selected = null;
      this.maskCanvas = null;
      this.computeView();
      this.render();
      this.onChange();
    }

    computeView() {
      let W = 20, H = 20;
      const items = [...this.fort.blocks, this.fort.leader];
      for (const it of items) {
        const r = rectOf(it);
        W = Math.max(W, r.x + r.w);
        H = Math.max(H, r.y + r.h);
      }
      if (this.photo) {
        const p = this.photo;
        W = Math.max(W, (p.an.bbox.x1 - p.ox) / p.u);
        H = Math.max(H, (p.oy - p.an.bbox.y0) / p.u);
      }
      this.view = { x0: -4, x1: W + 4, y0: -2, y1: H + 5 };
      const vw = this.view.x1 - this.view.x0, vh = this.view.y1 - this.view.y0;
      // canvas met dezelfde verhouding als het zichtbare gebied
      const maxW = 900, maxH = 680;
      const k = Math.min(maxW / vw, maxH / vh);
      this.cv.width = Math.round(vw * k);
      this.cv.height = Math.round(vh * k);
      this.k = k;
    }

    // eenheden -> canvas-pixels
    sx(x) { return (x - this.view.x0) * this.k; }
    sy(y) { return (this.view.y1 - y) * this.k; }
    // canvas-pixels -> eenheden
    ux(px) { return px / this.k + this.view.x0; }
    uy(py) { return this.view.y1 - py / this.k; }

    eventPos(e) {
      const r = this.cv.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * this.cv.width;
      const py = ((e.clientY - r.top) / r.height) * this.cv.height;
      return { x: this.ux(px), y: this.uy(py) };
    }

    hit(p) {
      const inside = (r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
      if (inside(rectOf(this.fort.leader))) return this.fort.leader;
      for (let i = this.fort.blocks.length - 1; i >= 0; i--)
        if (inside(rectOf(this.fort.blocks[i]))) return this.fort.blocks[i];
      return null;
    }

    down(e) {
      const p = this.eventPos(e);
      const h = this.hit(p);
      if (h) {
        this.selected = h;
        this.drag = { item: h, dx: p.x - h.x, dy: p.y - h.y };
        this.cv.setPointerCapture(e.pointerId);
      } else if (this.tool !== "select") {
        const s = GB.SHAPES[this.tool];
        const b = { type: this.tool, x: Math.round(p.x - s.w / 2), y: Math.max(0, Math.round(p.y - s.h / 2)), seed: GB.newSeed() };
        this.fort.blocks.push(b);
        this.selected = b;
        this.drag = { item: b, dx: p.x - b.x, dy: p.y - b.y };
        this.cv.setPointerCapture(e.pointerId);
      } else {
        this.selected = null;
      }
      this.render();
      this.onChange();
    }

    move(e) {
      if (!this.drag) return;
      const p = this.eventPos(e);
      const it = this.drag.item;
      it.x = Math.round(p.x - this.drag.dx);
      it.y = Math.max(0, Math.round(p.y - this.drag.dy));
      this.render();
    }

    up() {
      if (this.drag) {
        this.drag = null;
        this.onChange();
      }
    }

    rotateSelected() {
      const b = this.selected;
      if (!b || !b.type) return;
      const i = GB.SHAPE_CYCLE.indexOf(b.type);
      b.type = GB.SHAPE_CYCLE[(i + 1) % GB.SHAPE_CYCLE.length];
      this.render();
      this.onChange();
    }

    deleteSelected() {
      const b = this.selected;
      if (!b || !b.type) return; // de leider kan je niet wissen
      this.fort.blocks = this.fort.blocks.filter((x) => x !== b);
      this.selected = null;
      this.render();
      this.onChange();
    }

    buildMaskCanvas() {
      const an = this.photo.an;
      const c = document.createElement("canvas");
      c.width = an.w; c.height = an.h;
      const cx = c.getContext("2d");
      const id = cx.createImageData(an.w, an.h);
      for (let i = 0; i < an.w * an.h; i++) {
        id.data[i * 4 + 3] = 255;
        if (an.mask[i]) { id.data[i * 4] = 255; id.data[i * 4 + 1] = 190; id.data[i * 4 + 2] = 40; }
      }
      cx.putImageData(id, 0, 0);
      this.maskCanvas = c;
    }

    render() {
      const ctx = this.ctx, k = this.k;
      ctx.clearRect(0, 0, this.cv.width, this.cv.height);
      ctx.fillStyle = "#fbf7f0";
      ctx.fillRect(0, 0, this.cv.width, this.cv.height);

      // foto of masker op de achtergrond, op dezelfde schaal als het raster
      if (this.photo && (this.showPhoto || this.showMask)) {
        // de bijgesneden foto: analyse-pixel (0,0) ligt op eenheid (-ox/u, oy/u)
        const p = this.photo, an = p.an, c = an.crop;
        const x = this.sx(-p.ox / p.u), y = this.sy(p.oy / p.u);
        const w = (an.w / p.u) * k, h = (an.h / p.u) * k;
        ctx.save();
        if (this.showMask) {
          if (!this.maskCanvas) this.buildMaskCanvas();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(this.maskCanvas, x, y, w, h);
        } else {
          ctx.globalAlpha = 0.75;
          ctx.drawImage(p.img, c.x, c.y, c.w, c.h, x, y, w, h);
        }
        ctx.restore();
      }

      // raster
      ctx.strokeStyle = "rgba(120, 90, 60, 0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = Math.ceil(this.view.x0); x <= this.view.x1; x++) {
        ctx.moveTo(this.sx(x), 0); ctx.lineTo(this.sx(x), this.cv.height);
      }
      for (let y = Math.ceil(this.view.y0); y <= this.view.y1; y++) {
        ctx.moveTo(0, this.sy(y)); ctx.lineTo(this.cv.width, this.sy(y));
      }
      ctx.stroke();
      // grond
      ctx.fillStyle = "rgba(110, 160, 70, 0.35)";
      ctx.fillRect(0, this.sy(0), this.cv.width, this.cv.height - this.sy(0));
      ctx.strokeStyle = "#5c8a34";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, this.sy(0)); ctx.lineTo(this.cv.width, this.sy(0)); ctx.stroke();

      const bad = GB.findOverlaps(this.fort);
      const alpha = this.photo && this.showPhoto && !this.showMask ? 0.72 : 1;

      for (const b of this.fort.blocks) {
        const r = rectOf(b);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(this.sx(r.x + r.w / 2), this.sy(r.y + r.h / 2));
        GB.drawWood(ctx, r.w * k, r.h * k, b.seed, bad.has(b) ? { color: "#f19a8f", stroke: "#b3261e", lineWidth: 2 } : {});
        ctx.restore();
      }
      // leider
      const L = this.fort.leader, lr = rectOf(L);
      ctx.save();
      ctx.translate(this.sx(lr.x + lr.w / 2), this.sy(lr.y + lr.h / 2));
      GB.drawLeader(ctx, lr.w * k, lr.h * k, this.playerIdx);
      if (bad.has(L)) {
        ctx.strokeStyle = "#b3261e"; ctx.lineWidth = 3;
        ctx.strokeRect((-lr.w * k) / 2, (-lr.h * k) / 2, lr.w * k, lr.h * k);
      }
      ctx.restore();

      // selectie
      if (this.selected) {
        const r = rectOf(this.selected);
        ctx.strokeStyle = "#e2572b";
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(this.sx(r.x) - 3, this.sy(r.y + r.h) - 3, r.w * k + 6, r.h * k + 6);
        ctx.setLineDash([]);
      }
    }
  }

  GB.Editor = Editor;
})();
