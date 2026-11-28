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
    $("photo-controls").hidden = true;
    $("photo-input").value = "";
    editor.showMask = false;
    $("show-mask").checked = false;
    editor.load({ blocks: [], leader: { x: 8, y: 0 } }, null, player);
    show("screen-build");
    setTool("select");
  }

  // ---------- Foto verwerken ----------
  function analyzePhoto(img) {
    let an;
    try {
      an = GB.analyzeImage(img, parseFloat($("sens").value));
    } catch (err) {
      // bv. bij het openen via file:// mag de browser de pixels van de voorbeeldfoto niet lezen
      alert("Deze foto kan niet gelezen worden. Start de app via een webserver (zie README) of kies zelf een foto.");
      return;
    }
    if (!an.bbox) {
      alert("Ik vind geen houten blokken op deze foto. Probeer een foto met een lichtere achtergrond, of zet de gevoeligheid hoger.");
    }
    const fort = GB.cleanFort(GB.buildFort(an));
    $("unit").value = fort.u.toFixed(2);
    $("unit").max = Math.max(40, Math.ceil(fort.u * 2.5));
    $("photo-controls").hidden = false;
    editor.load(fort, { img, an, u: fort.u, ox: fort.ox, oy: fort.oy }, state.builder);
  }

  function refit(auto) {
    const p = editor.photo;
    if (!p) return;
    const an = GB.analyzeImage(p.img, parseFloat($("sens").value));
    p.an = an;
    const fort = GB.cleanFort(GB.buildFort(an, auto ? undefined : parseFloat($("unit").value)));
    if (auto) $("unit").value = fort.u.toFixed(2);
    editor.setPhotoFit(fort, fort.u);
  }

  function loadImage(src) {
    const img = new Image();
    img.onload = () => analyzePhoto(img);
    img.onerror = () => alert("Deze afbeelding kon niet geladen worden.");
    img.src = src;
  }

  $("photo-input").onchange = (e) => {
    const f = e.target.files[0];
    if (f) loadImage(URL.createObjectURL(f));
  };
  $("btn-sample-photo").onclick = () => loadImage("assets/voorbeeld-fort.webp");
  $("btn-demo").onclick = () => {
    $("photo-controls").hidden = true;
    editor.load(GB.demoFort(), null, state.builder);
  };
  $("btn-clear").onclick = () => {
    $("photo-controls").hidden = true;
    editor.load({ blocks: [], leader: { x: 8, y: 0 } }, null, state.builder);
  };
  $("sens").onchange = () => refit(false);
  $("unit").oninput = () => refit(false);
  $("btn-auto").onclick = () => refit(true);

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
