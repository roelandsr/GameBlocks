/* game.js — het katapultspel met echte natuurkunde (Matter.js) */
(function () {
  const GB = (window.GB = window.GB || {});
  const { Engine, Bodies, Body, Composite, Events, Query } = Matter;

  const W = 1600, H = 900, GROUND = 830;
  const STEP = 1000 / 60;
  const GRAVITY_PER_STEP = 0.001 * STEP * STEP; // zo rekent Matter.js de zwaartekracht per stap
  const MAX_PULL = 150;
  const POWER = 0.12; // snelheid per pixel dat je de katapult uittrekt (max ±18)

  // Levenspunten: elk blok heeft sterkte = oppervlakte in hokjes x PIERCE_COST
  // (dun plankje 1x15 -> 11, breed blok 3x15 -> 34, kopse kant 1x3 -> 2).
  // Is de kogel sneller dan de sterkte die het blok nog heeft, dan breekt het blok en vliegt
  // de kogel trager verder. Anders blijft hij steken en raakt het blok beschadigd (barsten).
  // Een breed blok breekt zo pas na een paar treffers.
  const PIERCE_COST = 0.75;
  // Puin: een blok dat meer dan ~20° gekanteld is of meer dan 0,8 eenheid gezakt is,
  // verdwijnt aan het einde van de beurt. Zo wordt het geen hoop puin op de grond.
  const DEBRIS_ANGLE = 0.35;
  const DEBRIS_DROP = 0.8;

  class Game {
    /**
     * forts: [fort1, fort2] met {blocks:[{type,x,y,seed}], leader:{x,y}}
     * names: ["Speler 1", "Speler 2"]
     */
    constructor(canvas, forts, names, hooks) {
      this.cv = canvas;
      this.ctx = canvas.getContext("2d");
      this.names = names;
      this.hooks = hooks || {};
      this.forts = forts.map((f) => GB.compactFort(f));
      this.turn = 0;
      this.shots = [0, 0];
      this.state = "settle";
      this.timer = 70;
      this.particles = [];
      this.projectile = null;
      this.pull = null;
      this.winner = null;
      this.hitLeader = -1;
      this.running = true;

      this.engine = Engine.create({ positionIterations: 10, velocityIterations: 8 });
      this.world = this.engine.world;
      this.buildWorld();
      // De forten al even "neerzetten" vóór de spelers ze zien: rekenen tot alles stil ligt.
      for (let i = 0; i < 300; i++) {
        Engine.update(this.engine, STEP);
        if (i > 20 && this.worldCalm()) break;
      }
      this.timer = 20;

      this.bindInput();
      this.last = performance.now();
      this.acc = 0;
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
      this.updateHud();
    }

    buildWorld() {
      // grond
      Composite.add(this.world, Bodies.rectangle(W / 2, GROUND + 100, W * 3, 200, { isStatic: true, friction: 1, label: "ground" }));

      // schaal: beide forten moeten passen, en krijgen dezelfde schaal (eerlijk!)
      const ext = this.forts.map((f) => fortExtent(f));
      const maxW = Math.max(...ext.map((e) => e.x1 - e.x0));
      const maxH = Math.max(...ext.map((e) => e.y1));
      this.up = Math.min(18, 420 / maxW, 560 / maxH);
      const up = this.up;

      this.leaders = [];
      this.anchors = [];
      this.forts.forEach((fort, p) => {
        const e = ext[p];
        const widthPx = (e.x1 - e.x0) * up;
        const left = p === 0 ? 50 : W - 50 - widthPx;
        const toWorld = (r) => ({
          x: left + (r.x - e.x0 + r.w / 2) * up,
          y: GROUND - (r.y + r.h / 2) * up,
        });
        for (const b of fort.blocks) {
          const r = GB.rectOf(b);
          const c = toWorld(r);
          const body = Bodies.rectangle(c.x, c.y, r.w * up, r.h * up, {
            label: "block",
            friction: 0.7,
            frictionStatic: 1.0,
            restitution: 0.02,
            density: 0.0012,
          });
          const hp = r.w * r.h * PIERCE_COST;
          body.gb = { w: r.w * up, h: r.h * up, seed: b.seed || 1, hp, maxHp: hp };
          Composite.add(this.world, body);
        }
        const lr = GB.rectOf(fort.leader);
        const lc = toWorld(lr);
        const leader = Bodies.rectangle(lc.x, lc.y, lr.w * up, lr.h * up, {
          label: "leader",
          friction: 0.8,
          density: 0.0015,
        });
        leader.gb = { w: lr.w * up, h: lr.h * up, player: p };
        this.leaders.push(leader);
        Composite.add(this.world, leader);

        // katapult tussen de forten, op veilige afstand van het eigen fort
        const fortInner = p === 0 ? left + widthPx : left;
        const ax = p === 0 ? Math.max(520, fortInner + 110) : Math.min(W - 520, fortInner - 110);
        this.anchors.push({ x: ax, y: GROUND - 125 });
      });
      this.projR = Math.max(5, 0.75 * up); // knikker van ±1,2 cm
    }

    bindInput() {
      const pos = (e) => {
        const r = this.cv.getBoundingClientRect();
        return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
      };
      this.onDown = (e) => {
        if (this.state !== "aim") return;
        const p = pos(e), a = this.anchors[this.turn];
        if (Math.hypot(p.x - a.x, p.y - a.y) < 110) {
          this.pull = { x: 0, y: 0 };
          this.cv.setPointerCapture(e.pointerId);
          this.onMove(e);
        }
      };
      this.onMove = (e) => {
        if (!this.pull) return;
        const p = pos(e), a = this.anchors[this.turn];
        let dx = p.x - a.x, dy = p.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > MAX_PULL) { dx *= MAX_PULL / d; dy *= MAX_PULL / d; }
        this.pull = { x: dx, y: dy };
      };
      this.onUp = () => {
        if (!this.pull) return;
        const p = this.pull;
        this.pull = null;
        if (Math.hypot(p.x, p.y) < 20) return; // te zacht: niet schieten
        this.launch(-p.x * POWER, -p.y * POWER);
      };
      this.cv.addEventListener("pointerdown", this.onDown);
      this.cv.addEventListener("pointermove", this.onMove);
      window.addEventListener("pointerup", this.onUp);
    }

    destroy() {
      this.running = false;
      this.cv.removeEventListener("pointerdown", this.onDown);
      this.cv.removeEventListener("pointermove", this.onMove);
      window.removeEventListener("pointerup", this.onUp);
      Events.off(this.engine);
      Composite.clear(this.world, false);
      Engine.clear(this.engine);
    }

    launch(vx, vy) {
      const a = this.anchors[this.turn];
      const proj = Bodies.circle(a.x, a.y, this.projR, {
        label: "projectile",
        density: 0.006,
        frictionAir: 0,
        collisionFilter: { mask: 0 }, // botst nergens tegen: we rekenen het doorboren zelf uit
      });
      proj.gb = { owner: this.turn, prev: { x: a.x, y: a.y }, stuck: false };
      this.pierced = new Set();
      Composite.add(this.world, proj);
      Body.setVelocity(proj, { x: vx, y: vy });
      this.projectile = proj;
      this.shots[this.turn]++;
      this.state = "flying";
      this.flightFrames = 0;
      this.slowFrames = 0;
      this.updateHud();
    }

    /**
     * Doorboren: we trekken een lijn van de vorige naar de huidige positie van de kogel
     * en kijken welke blokken (of leiders) erop liggen. Zo mist de kogel nooit iets,
     * ook niet als hij heel snel gaat.
     */
    pierce() {
      const pr = this.projectile;
      if (!pr || pr.gb.stuck) return;
      const a = pr.gb.prev, b = { x: pr.position.x, y: pr.position.y };
      pr.gb.prev = b;
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      if (len < 0.5) return;
      const cands = Composite.allBodies(this.world).filter(
        (x) => (x.label === "block" || x.label === "leader") && !this.pierced.has(x)
      );
      if (!cands.length) return;
      const hits = Query.ray(cands, a, b, this.projR * 2)
        .map((c) => (cands.includes(c.bodyA) ? c.bodyA : c.bodyB))
        .filter((x, i, arr) => cands.includes(x) && arr.indexOf(x) === i)
        // in volgorde langs de baan
        .map((body) => ({ body, t: ((body.position.x - a.x) * dx + (body.position.y - a.y) * dy) / (len * len) }))
        .sort((p, q) => p.t - q.t);

      for (const { body, t } of hits) {
        this.pierced.add(body);
        if (body.label === "leader") {
          this.leaderHit(body);
          return;
        }
        const v = pr.velocity, sp = Math.hypot(v.x, v.y) || 1;
        const newSp = sp - body.gb.hp;
        if (newSp <= 0.5) {
          // te zwak om erdoor te gaan: het blok raakt beschadigd
          body.gb.hp -= sp * 0.7;
          this.splinters(body, { x: -v.x, y: -v.y }, 0.25);
          // niet sterk genoeg: de kogel blijft in het blok steken en geeft het een duw
          const k = Math.min(1, (pr.mass / body.mass) * 0.4);
          Body.setVelocity(body, { x: body.velocity.x + v.x * k, y: body.velocity.y + v.y * k });
          const tt = Math.max(0, Math.min(1, t));
          Body.setPosition(pr, { x: a.x + dx * tt, y: a.y + dy * tt });
          Body.setVelocity(pr, { x: 0, y: 0 });
          Body.setStatic(pr, true);
          pr.gb.stuck = true;
          return;
        }
        this.breakBlock(body, v); // doorboord: het blok breekt
        Body.setVelocity(pr, { x: (v.x * newSp) / sp, y: (v.y * newSp) / sp });
      }
    }

    leaderHit(leader) {
      if (this.winner !== null) return;
      const loser = leader.gb.player;
      this.hitLeader = loser;
      this.winner = 1 - loser;
      this.state = "over";
      this.timer = 110;
      this.burst(leader.position.x, leader.position.y);
      Body.setVelocity(leader, { x: this.projectile.velocity.x * 0.3, y: -4 });
      Body.setAngularVelocity(leader, Math.sign(this.projectile.velocity.x) * 0.15);
      this.updateHud();
    }

    breakBlock(body, dir) {
      Composite.remove(this.world, body);
      this.splinters(body, dir || { x: 0, y: 0 }, 1);
    }

    splinters(body, dir, amount) {
      const n = Math.min(40, Math.round(((body.gb.w * body.gb.h) / (this.up * this.up)) * 0.8 * amount) + 6);
      const ca = Math.cos(body.angle), sa = Math.sin(body.angle);
      for (let i = 0; i < n; i++) {
        const u = (Math.random() - 0.5) * body.gb.w, w = (Math.random() - 0.5) * body.gb.h;
        this.particles.push({
          x: body.position.x + u * ca - w * sa,
          y: body.position.y + u * sa + w * ca,
          vx: dir.x * 0.25 + (Math.random() - 0.5) * 4,
          vy: dir.y * 0.25 + (Math.random() - 0.5) * 4 - 1.5,
          life: 30 + Math.random() * 30,
          size: 2 + Math.random() * 4,
          color: ["#d9b48a", "#c49567", "#e8cba5", "#a77b4f"][i % 4],
        });
      }
    }

    /** Onthoud hoe elk blok staat, om later puin te herkennen. */
    rememberBlocks() {
      for (const b of Composite.allBodies(this.world))
        if (b.label === "block") b.gb.start = { y: b.position.y, angle: b.angle };
    }

    /** Verwijder blokken die omgevallen of naar beneden gevallen zijn. Geeft het aantal terug. */
    clearDebris() {
      let n = 0;
      for (const b of Composite.allBodies(this.world)) {
        if (b.label !== "block" || !b.gb.start) continue;
        const tilted = Math.abs(b.angle - b.gb.start.angle) > DEBRIS_ANGLE;
        const dropped = b.position.y - b.gb.start.y > DEBRIS_DROP * this.up;
        const gone = b.position.y > H + 100 || b.position.x < -200 || b.position.x > W + 200;
        if (tilted || dropped || gone) {
          Composite.remove(this.world, b);
          this.splinters(b, { x: 0, y: -2 }, 0.5);
          n++;
        }
      }
      return n;
    }

    worldCalm() {
      return Composite.allBodies(this.world).every(
        (b) => b.isStatic || b.label === "projectile" || (b.speed < 0.25 && b.angularSpeed < 0.004)
      );
    }

    burst(x, y) {
      for (let i = 0; i < 60; i++) {
        const ang = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 7;
        this.particles.push({
          x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 3, life: 60 + Math.random() * 40,
          color: ["#f6c925", "#e2572b", "#ffffff", GB.PLAYER_COLORS[this.hitLeader]][i % 4],
        });
      }
    }

    tick() {
      Engine.update(this.engine, STEP);
      if (this.state === "flying") this.pierce();
      // deeltjes
      for (const p of this.particles) { p.x += p.vx; p.y += p.vy; p.vy += 0.25; p.life--; }
      this.particles = this.particles.filter((p) => p.life > 0);

      if (this.state === "settle") {
        // wacht tot alles echt stil ligt (max 4 seconden) en onthoud dan pas hoe elk blok staat
        this.timer--;
        this.settleFrames = (this.settleFrames || 0) + 1;
        if (this.timer <= 0 && (this.worldCalm() || this.settleFrames > 240)) {
          this.rememberBlocks();
          this.state = "aim";
          this.updateHud();
        }
      } else if (this.state === "flying") {
        const pr = this.projectile;
        this.flightFrames++;
        const out = pr.position.x < -150 || pr.position.x > W + 150 || pr.position.y > H + 150;
        if (!pr.gb.stuck && pr.position.y + this.projR >= GROUND) {
          // in de grond geslagen
          Body.setPosition(pr, { x: pr.position.x, y: GROUND - this.projR * 0.4 });
          Body.setStatic(pr, true);
          pr.gb.stuck = true;
        }
        if (this.state === "flying" && (out || pr.gb.stuck || this.flightFrames > 60 * 8)) {
          this.state = "wait";
          this.timer = 40; // minimaal even wachten
          this.waitFrames = 0;
          this.cleanRounds = 0;
        }
      } else if (this.state === "wait") {
        this.waitFrames++;
        if (--this.timer <= 0 && (this.worldCalm() || this.waitFrames > 60 * 5)) {
          // puin opruimen; daarna opnieuw wachten tot alles stil staat (er kan iets bijvallen)
          const removed = this.cleanRounds < 4 ? this.clearDebris() : 0;
          this.cleanRounds++;
          if (removed > 0) {
            this.timer = 30;
            this.waitFrames = 0;
          } else {
            if (this.projectile) Composite.remove(this.world, this.projectile);
            this.projectile = null;
            this.rememberBlocks();
            this.turn = 1 - this.turn;
            this.state = "aim";
            this.updateHud();
          }
        }
      } else if (this.state === "over") {
        if (this.timer > 0 && --this.timer === 0 && this.hooks.onWin) this.hooks.onWin(this.winner, this.shots);
      }
    }

    loop(now) {
      if (!this.running) return;
      this.acc += Math.min(100, now - this.last);
      this.last = now;
      while (this.acc >= STEP) { this.tick(); this.acc -= STEP; }
      this.render();
      requestAnimationFrame(this.loop);
    }

    updateHud() {
      if (this.hooks.onHud) this.hooks.onHud(this);
    }

    // ---------- tekenen ----------
    render() {
      const ctx = this.ctx;
      // lucht
      const g = ctx.createLinearGradient(0, 0, 0, GROUND);
      g.addColorStop(0, "#7cc4ef");
      g.addColorStop(1, "#d8f0fb");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // zon en wolken
      ctx.fillStyle = "#ffe48a";
      ctx.beginPath(); ctx.arc(W / 2, 140, 60, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.9)";
      for (const [x, y, s] of [[260, 120, 1], [1250, 90, 1.3], [820, 220, 0.8]]) cloud(ctx, x, y, s);
      // heuvels
      ctx.fillStyle = "#a8d68a";
      ctx.beginPath();
      ctx.moveTo(0, GROUND);
      for (let x = 0; x <= W; x += 40) ctx.lineTo(x, GROUND - 90 - Math.sin(x / 210) * 40 - Math.sin(x / 90) * 12);
      ctx.lineTo(W, GROUND);
      ctx.fill();
      // grond
      ctx.fillStyle = "#7a5534";
      ctx.fillRect(0, GROUND, W, H - GROUND);
      ctx.fillStyle = "#6ab04c";
      ctx.fillRect(0, GROUND, W, 14);

      // katapulten (achter)
      this.anchors.forEach((a, p) => this.drawCatapultBack(ctx, a, p));

      // lichamen
      for (const body of Composite.allBodies(this.world)) {
        if (body.label === "block") {
          ctx.save();
          ctx.translate(body.position.x, body.position.y);
          ctx.rotate(body.angle);
          GB.drawWood(ctx, body.gb.w, body.gb.h, body.gb.seed, { damage: 1 - body.gb.hp / body.gb.maxHp });
          ctx.restore();
        } else if (body.label === "leader") {
          ctx.save();
          ctx.translate(body.position.x, body.position.y);
          ctx.rotate(body.angle);
          GB.drawLeader(ctx, body.gb.w, body.gb.h, body.gb.player, { sad: this.hitLeader === body.gb.player });
          ctx.restore();
        } else if (body.label === "projectile") {
          stone(ctx, body.position.x, body.position.y, this.projR, body.angle);
        }
      }

      // katapulten (voor) + richten
      this.anchors.forEach((a, p) => this.drawCatapultFront(ctx, a, p));

      // deeltjes
      for (const p of this.particles) {
        ctx.globalAlpha = Math.min(1, p.life / 30);
        ctx.fillStyle = p.color;
        const sz = p.size || 6;
        ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;

      if (this.state === "over") {
        ctx.font = "bold 90px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 8;
        ctx.strokeStyle = "#3b2a1a";
        ctx.fillStyle = "#f6c925";
        ctx.strokeText("RAAK!", W / 2, 330);
        ctx.fillText("RAAK!", W / 2, 330);
      }
    }

    drawCatapultBack(ctx, a, p) {
      // paal en achterste arm
      ctx.strokeStyle = "#6b4423";
      ctx.lineCap = "round";
      ctx.lineWidth = 16;
      ctx.beginPath(); ctx.moveTo(a.x, GROUND); ctx.lineTo(a.x, a.y + 55); ctx.stroke();
      ctx.lineWidth = 12;
      const back = p === 0 ? -1 : 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y + 58); ctx.lineTo(a.x + back * 22, a.y - 8); ctx.stroke();
      // achterste elastiek
      const stonePos = this.stonePos(p);
      if (stonePos) {
        ctx.strokeStyle = "#3b2414"; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(a.x + back * 22, a.y - 6); ctx.lineTo(stonePos.x, stonePos.y); ctx.stroke();
      }
    }

    stonePos(p) {
      if (p !== this.turn || this.state !== "aim") return null;
      const a = this.anchors[p];
      return this.pull ? { x: a.x + this.pull.x, y: a.y + this.pull.y } : { x: a.x, y: a.y };
    }

    drawCatapultFront(ctx, a, p) {
      const front = p === 0 ? 1 : -1;
      const sp = this.stonePos(p);
      if (sp) {
        // voorspelling van de baan (alleen het begin, anders is het te makkelijk)
        if (this.pull) {
          let x = a.x, y = a.y, vx = -this.pull.x * POWER, vy = -this.pull.y * POWER;
          ctx.fillStyle = "rgba(255,255,255,.85)";
          for (let i = 1; i <= 34; i++) {
            vy += GRAVITY_PER_STEP; x += vx; y += vy;
            if (i % 3 === 0) { ctx.beginPath(); ctx.arc(x, y, 4 - i / 14, 0, Math.PI * 2); ctx.fill(); }
          }
        }
        stone(ctx, sp.x, sp.y, this.projR, 0);
        ctx.strokeStyle = "#3b2414"; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(a.x + front * 22, a.y - 6); ctx.lineTo(sp.x, sp.y); ctx.stroke();
      }
      ctx.strokeStyle = "#8a5a2e";
      ctx.lineCap = "round";
      ctx.lineWidth = 12;
      ctx.beginPath(); ctx.moveTo(a.x, a.y + 58); ctx.lineTo(a.x + front * 22, a.y - 8); ctx.stroke();

      // pijl boven de katapult van wie aan de beurt is
      if (p === this.turn && (this.state === "aim" || this.state === "settle")) {
        const bob = Math.sin(performance.now() / 200) * 6;
        ctx.fillStyle = GB.PLAYER_COLORS[p];
        ctx.beginPath();
        ctx.moveTo(a.x - 16, a.y - 110 + bob);
        ctx.lineTo(a.x + 16, a.y - 110 + bob);
        ctx.lineTo(a.x, a.y - 85 + bob);
        ctx.fill();
        if (this.shots[p] === 0 && !this.pull) {
          ctx.font = "bold 22px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "#3b2a1a";
          ctx.fillText("Sleep de steen naar achteren en laat los!", a.x, a.y - 130);
        }
      }
    }
  }

  function fortExtent(f) {
    let x0 = Infinity, x1 = -Infinity, y1 = 0;
    for (const it of [...f.blocks, f.leader]) {
      const r = GB.rectOf(it);
      x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
    }
    return { x0, x1, y1 };
  }

  function cloud(ctx, x, y, s) {
    ctx.beginPath();
    ctx.arc(x, y, 34 * s, 0, Math.PI * 2);
    ctx.arc(x + 40 * s, y - 14 * s, 42 * s, 0, Math.PI * 2);
    ctx.arc(x + 84 * s, y, 32 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  function stone(ctx, x, y, r, ang) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = "#8d8d8d";
    ctx.strokeStyle = "#555";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,.35)";
    ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.35, r * 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,.15)";
    ctx.beginPath(); ctx.arc(r * 0.3, r * 0.25, r * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  GB.Game = Game;
})();
