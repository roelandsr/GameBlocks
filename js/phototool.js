/*
 * phototool.js — de foto voorbereiden:
 *   "crop":  een kader rond het fort slepen
 *   "pick":  één keer op een houten blok tikken
 *   "box":   een kader rond de Lego-leider slepen (als hij niet gevonden werd)
 */
(function () {
  const GB = (window.GB = window.GB || {});

  class PhotoTool {
    constructor(canvas) {
      this.cv = canvas;
      this.ctx = canvas.getContext("2d");
      this.img = null;
      this.mode = null;
      this.rect = null; // kader in pixels van de originele foto
      this.region = null; // welk deel van de foto we tonen
      this.marker = null;
      this.dragStart = null;
      this.onDone = null;

      canvas.addEventListener("pointerdown", (e) => this.down(e));
      canvas.addEventListener("pointermove", (e) => this.move(e));
      canvas.addEventListener("pointerup", (e) => this.up(e));
    }

    /** Toon (een deel van) de foto. region = {x,y,w,h} in foto-pixels. */
    show(img, region) {
      this.img = img;
      const iw = img.naturalWidth, ih = img.naturalHeight;
      this.region = region || { x: 0, y: 0, w: iw, h: ih };
      const maxW = 900, maxH = 680;
      this.k = Math.min(maxW / this.region.w, maxH / this.region.h);
      this.cv.width = Math.round(this.region.w * this.k);
      this.cv.height = Math.round(this.region.h * this.k);
    }

    startCrop(img, rect, onDone) {
      this.show(img);
      this.mode = "crop";
      const iw = img.naturalWidth, ih = img.naturalHeight;
      this.rect = rect ? { ...rect } : { x: iw * 0.05, y: ih * 0.05, w: iw * 0.9, h: ih * 0.9 };
      this.onDone = onDone;
      this.render();
    }

    startPick(img, region, onDone) {
      this.show(img, region);
      this.mode = "pick";
      this.marker = null;
      this.onDone = onDone;
      this.render();
    }

    startBox(img, region, onDone) {
      this.show(img, region);
      this.mode = "box";
      this.rect = null;
      this.onDone = onDone;
      this.render();
    }

    // canvas-pixels <-> foto-pixels
    toImg(e) {
      const r = this.cv.getBoundingClientRect();
      const cx = ((e.clientX - r.left) / r.width) * this.cv.width;
      const cy = ((e.clientY - r.top) / r.height) * this.cv.height;
      return { x: this.region.x + cx / this.k, y: this.region.y + cy / this.k };
    }
    toCv(x, y) {
      return { x: (x - this.region.x) * this.k, y: (y - this.region.y) * this.k };
    }

    down(e) {
      if (!this.mode) return;
      const p = this.toImg(e);
      if (this.mode === "pick") {
        this.marker = p;
        this.render();
        if (this.onDone) this.onDone(p);
        return;
      }
      this.cv.setPointerCapture(e.pointerId);
      this.dragStart = p;
      this.rect = { x: p.x, y: p.y, w: 0, h: 0 };
      this.render();
    }

    move(e) {
      if (!this.dragStart) return;
      const p = this.toImg(e), s = this.dragStart;
      const R = this.region;
      const cx = (v) => Math.max(R.x, Math.min(R.x + R.w, v));
      const cy = (v) => Math.max(R.y, Math.min(R.y + R.h, v));
      const x0 = cx(Math.min(s.x, p.x)), x1 = cx(Math.max(s.x, p.x));
      const y0 = cy(Math.min(s.y, p.y)), y1 = cy(Math.max(s.y, p.y));
      this.rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      this.render();
    }

    up() {
      if (!this.dragStart) return;
      this.dragStart = null;
      const small = !this.rect || this.rect.w * this.k < 12 || this.rect.h * this.k < 12;
      if (small) {
        this.rect = this.mode === "crop" ? this.lastGoodRect || null : null;
        this.render();
        return;
      }
      this.lastGoodRect = { ...this.rect };
      if (this.mode === "box" && this.onDone) this.onDone({ ...this.rect });
    }

    /** Het kader voor het uitsnijden, afgerond op hele pixels. */
    cropRect() {
      const r = this.rect || this.lastGoodRect;
      if (!r) return null;
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.max(8, Math.round(r.w)), h: Math.max(8, Math.round(r.h)) };
    }

    render() {
      const ctx = this.ctx, R = this.region;
      ctx.clearRect(0, 0, this.cv.width, this.cv.height);
      if (!this.img) return;
      ctx.drawImage(this.img, R.x, R.y, R.w, R.h, 0, 0, this.cv.width, this.cv.height);

      if ((this.mode === "crop" || this.mode === "box") && this.rect) {
        const a = this.toCv(this.rect.x, this.rect.y);
        const w = this.rect.w * this.k, h = this.rect.h * this.k;
        if (this.mode === "crop") {
          // buiten het kader donkerder maken
          ctx.fillStyle = "rgba(0,0,0,.55)";
          ctx.fillRect(0, 0, this.cv.width, a.y);
          ctx.fillRect(0, a.y + h, this.cv.width, this.cv.height - a.y - h);
          ctx.fillRect(0, a.y, a.x, h);
          ctx.fillRect(a.x + w, a.y, this.cv.width - a.x - w, h);
        }
        ctx.strokeStyle = this.mode === "crop" ? "#fff" : "#f6c925";
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 6]);
        ctx.strokeRect(a.x, a.y, w, h);
        ctx.setLineDash([]);
      }
      if (this.mode === "pick" && this.marker) {
        const m = this.toCv(this.marker.x, this.marker.y);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(m.x, m.y, 12, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = "#e2572b";
        ctx.beginPath(); ctx.arc(m.x, m.y, 9, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }

  GB.PhotoTool = PhotoTool;
})();
