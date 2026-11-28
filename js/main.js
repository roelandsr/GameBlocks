/* main.js — schermen en spelverloop */
(function () {
  const GB = window.GB;
  const $ = (id) => document.getElementById(id);

  const state = {
    names: ["Speler 1", "Speler 2"],
    forts: [null, null],
    builder: 0, // welke speler is aan het bouwen
    game: null,
  };

  function show(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
  }

  // ---------- Editor ----------
  const editor = new GB.Editor($("editor-canvas"), updateBuildStatus);

  // knoppen voor de bloktypes
  const tools = $("tools");
  function addTool(id, label, shape) {
    const b = document.createElement("button");
    b.dataset.tool = id;
    if (shape) {
      const k = 3.2, w = shape.w * k, h = shape.h * k;
      b.innerHTML = `<svg width="50" height="50" viewBox="0 0 50 50"><rect x="${25 - w / 2}" y="${25 - h / 2}" width="${w}" height="${h}" fill="#d9b48a" stroke="#8a5d34"/></svg>${label}`;
    } else b.textContent = label;
    b.addEventListener("click", () => setTool(id));
    tools.appendChild(b);
  }
  function setTool(id) {
    editor.tool = id;
    tools.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.tool === id));
  }
  addTool("select", "✋ Verplaats");
  for (const id of GB.SHAPE_CYCLE) addTool(id, GB.SHAPES[id].label, GB.SHAPES[id]);
  // "Verplaats" over de hele breedte
  tools.firstChild.style.gridColumn = "1 / -1";
  setTool("select");

  $("btn-rotate").onclick = () => editor.rotateSelected();
  $("btn-delete").onclick = () => editor.deleteSelected();
  $("show-photo").onchange = (e) => { editor.showPhoto = e.target.checked; editor.render(); };
  $("show-mask").onchange = (e) => { editor.showMask = e.target.checked; editor.render(); };

  function updateBuildStatus() {
    const st = $("build-status");
    const bad = GB.findOverlaps(editor.fort);
    const n = editor.fort.blocks.length;
    if (bad.size) {
      st.textContent = "Rode blokken overlappen. Verschuif of wis ze.";
      st.className = "status bad";
    } else if (n === 0) {
      st.textContent = "Je fort heeft nog geen blokken.";
      st.className = "status bad";
    } else {
      st.textContent = `${n} blokken – klaar om te spelen!`;
      st.className = "status good";
    }
  }

  function startBuild(player) {
    state.builder = player;
    $("build-title").textContent = `${state.names[player]}: maak je fort`;
    $("build-title").style.color = GB.PLAYER_COLORS[player];
    $("photo-input").value = "";
    editor.showMask = false;
    $("show-mask").checked = false;
    ph = null;
    setPhase("edit");
    $("photo-controls").hidden = true;
    editor.load({ blocks: [], leader: { x: 8, y: 0 } }, null, player);
    show("screen-build");
    setTool("select");
  }

  // ---------- Foto verwerken ----------
  // ph = { img, crop, prep, wood, leaderBox } — de foto waar we nu mee bezig zijn
  let ph = null;
  const photoTool = new GB.PhotoTool($("photo-canvas"));

  /** phase: "edit" (blokken aanpassen) of een fotostap: "crop", "pick", "box" */
  function setPhase(phase) {
    const photoStep = phase !== "edit";
    $("photo-canvas").hidden = !photoStep;
    $("editor-canvas").hidden = photoStep;
    $("photo-steps").hidden = !photoStep;
    $("edit-controls").hidden = photoStep;
    $("photo-controls").hidden = photoStep || !ph;
    $("btn-build-done").disabled = photoStep;
    $("btn-photo-next").hidden = phase !== "crop";
    if (!photoStep) photoTool.mode = null;
  }

  function stepText(label, text) {
    $("photo-step-label").textContent = label;
    $("photo-instruction").textContent = text;
  }

  function startCrop() {
    setPhase("crop");
    stepText("Stap 1 van 2 – uitsnijden", "Sleep een kader rond je fort, met de leider erin. Zo weinig mogelijk achtergrond!");
    photoTool.startCrop(ph.img, ph.crop);
  }

  $("btn-photo-next").onclick = () => {
    const crop = photoTool.cropRect();
    if (!crop) return;
    try {
      ph.prep = GB.prepareImage(ph.img, crop);
    } catch (err) {
      // bv. bij het openen via file:// mag de browser de pixels van de voorbeeldfoto niet lezen
      alert("Deze foto kan niet gelezen worden. Start de app via een webserver (zie README) of kies zelf een foto.");
      return;
    }
    ph.crop = crop;
    ph.leaderBox = null;
    startPick();
  };

  function startPick() {
    setPhase("pick");
    stepText("Stap 2 van 2 – hout aanduiden", "Tik op een houten blok, op een plek waar het goed belicht is.");
    photoTool.startPick(ph.img, ph.crop, (p) => {
      const pr = ph.prep;
      ph.wood = GB.sampleWood(pr, (p.x - ph.crop.x) * pr.scale, (p.y - ph.crop.y) * pr.scale);
      // even tonen waar getikt werd, dan analyseren
      setTimeout(() => runAnalysis(true), 250);
    });
  }

  function startBox(reason) {
    setPhase("box");
    stepText(reason || "Leider aanduiden", "Sleep een kader rond je Lego-leider, van hoofd tot voeten. Hij is het ijkpunt voor de grootte van de blokken.");
    photoTool.startBox(ph.img, ph.crop, (r) => {
      const s = ph.prep.scale, c = ph.crop;
      ph.leaderBox = {
        x0: Math.round((r.x - c.x) * s), y0: Math.round((r.y - c.y) * s),
        x1: Math.round((r.x + r.w - c.x) * s), y1: Math.round((r.y + r.h - c.y) * s),
      };
      runAnalysis(false);
    });
  }

  function runAnalysis(askLeader) {
    const an = GB.analyzeImage(ph.prep, {
      sensitivity: parseFloat($("sens").value),
      wood: ph.wood,
      leaderBox: ph.leaderBox,
    });
    if (!an.leader && askLeader) {
      startBox("Leider niet gevonden");
      return;
    }
    if (!an.bbox) {
      alert("Ik vind geen hout op deze foto. Duid het hout opnieuw aan of zet de gevoeligheid hoger.");
    }
    const fort = GB.cleanFort(GB.buildFort(an));
    setPhase("edit");
    editor.load(fort, { img: ph.img, an, u: fort.u, ox: fort.ox, oy: fort.oy }, state.builder);
  }

  function loadImage(src) {
    const img = new Image();
    img.onload = () => {
      ph = { img, crop: null, prep: null, wood: null, leaderBox: null };
      startCrop();
    };
    img.onerror = () => alert("Deze afbeelding kon niet geladen worden.");
    img.src = src;
  }

  $("photo-input").onchange = (e) => {
    const f = e.target.files[0];
    if (f) loadImage(URL.createObjectURL(f));
  };
  $("btn-sample-photo").onclick = () => loadImage("assets/voorbeeld-fort-groen.webp");
  $("btn-demo").onclick = () => {
    ph = null;
    setPhase("edit");
    editor.load(GB.demoFort(), null, state.builder);
  };
  $("btn-clear").onclick = () => {
    ph = null;
    setPhase("edit");
    editor.load({ blocks: [], leader: { x: 8, y: 0 } }, null, state.builder);
  };
  $("sens").onchange = () => ph && ph.prep && runAnalysis(false);
  $("btn-recrop").onclick = () => ph && startCrop();
  $("btn-repick").onclick = () => ph && ph.prep && startPick();
  $("btn-releader").onclick = () => ph && ph.prep && startBox();

  $("btn-build-done").onclick = () => {
    const fort = editor.fort;
    if (GB.findOverlaps(fort).size || fort.blocks.length === 0) {
      updateBuildStatus();
      return;
    }
    // kopie bewaren (zonder foto)
    state.forts[state.builder] = JSON.parse(JSON.stringify({ blocks: fort.blocks, leader: fort.leader }));
    if (state.builder === 0) startBuild(1);
    else startGame();
  };

  // ---------- Spel ----------
  function startGame() {
    $("win-overlay").hidden = true;
    show("screen-game");
    if (state.game) state.game.destroy();
    state.game = new GB.Game($("game-canvas"), JSON.parse(JSON.stringify(state.forts)), state.names, {
      onHud: (g) => {
        $("hud-p1").textContent = `${state.names[0]} · ${g.shots[0]} schoten`;
        $("hud-p2").textContent = `${state.names[1]} · ${g.shots[1]} schoten`;
        $("hud-p1").classList.toggle("turn", g.turn === 0 && g.winner === null);
        $("hud-p2").classList.toggle("turn", g.turn === 1 && g.winner === null);
        $("hud-turn").textContent =
          g.winner !== null ? `De leider van ${state.names[g.hitLeader]} is geraakt!`
          : g.state === "settle" ? "De forten worden neergezet…"
          : `${state.names[g.turn]} is aan de beurt`;
      },
      onWin: (winner, shots) => {
        $("win-title").textContent = `🏆 ${state.names[winner]} wint!`;
        $("win-title").style.color = GB.PLAYER_COLORS[winner];
        $("win-text").textContent = `Raak na ${shots[winner]} ${shots[winner] === 1 ? "schot" : "schoten"}.`;
        $("win-overlay").hidden = false;
      },
    });
    GB.currentGame = state.game; // handig om te debuggen in de console
  }

  $("btn-replay").onclick = startGame;
  $("btn-new").onclick = () => {
    if (state.game) { state.game.destroy(); state.game = null; }
    $("win-overlay").hidden = true;
    startBuild(0);
  };

  $("btn-start").onclick = () => {
    state.names = [$("name1").value.trim() || "Speler 1", $("name2").value.trim() || "Speler 2"];
    startBuild(0);
  };
})();
