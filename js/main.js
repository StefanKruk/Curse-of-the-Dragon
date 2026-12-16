/* main.js - bootstrap, title screen, input handling, save/load wiring. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;

  var state = null;
  var mode = "title"; // "title" | "game"
  var selectedClass = "warrior";
  var els = {};

  // ------------------------------------------------------------ title banner
  // Tiny 5-row block font (each glyph 7 cols) so the banner is always aligned.
  var FONT = {
    S: [" ____ ", "/ ___|", "\\___ \\", " ___) |", "|____/ "],
    E: [" _____ ", "| ____|", "|  _|  ", "| |___ ", "|_____|"],
    D: [" ____  ", "|  _ \\ ", "| | | |", "| |_| |", "|____/ "],
    P: [" ____  ", "|  _ \\ ", "| |_) |", "|  __/ ", "|_|    "],
    T: [" _____ ", "|_   _|", "  | |  ", "  | |  ", "  |_|  "],
    H: [" _   _ ", "| | | |", "| |_| |", "|  _  |", "|_| |_|"],
  };

  function renderBanner(text) {
    var words = text.split(" ");
    var rows = ["", "", "", "", ""];
    var first = true;
    for (var w = 0; w < words.length; w++) {
      var word = words[w];
      var prefix = first ? "" : "  ";
      first = false;
      for (var r = 0; r < 5; r++) {
        var line = prefix;
        for (var i = 0; i < word.length; i++) {
          var g = FONT[word[i]];
          if (g) line += g[r] + " ";
        }
        rows[r] += line;
      }
    }
    // trim trailing spaces per row
    for (var rr = 0; rr < 5; rr++) rows[rr] = rows[rr].replace(/\s+$/, "");
    return rows.join("\n");
  }

  // ------------------------------------------------------------ title screen
  function pad(s, n) { s = String(s); while (s.length < n) s += " "; return s; }
  function pad2(s) { s = String(s); return s.length >= 2 ? s : " " + s; }

  function renderClassList() {
    var html = "";
    var keys = Object.keys(RL.CLASSES);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var c = RL.CLASSES[k];
      var sel = k === selectedClass;
      html += '<div class="class-row' + (sel ? " sel" : "") + '" data-cls="' + k + '">' +
        (sel ? "&gt; " : "&nbsp;&nbsp;") +
        pad(c.name, 9) +
        "STR " + pad2(c.str) + "  DEX " + pad2(c.dex) +
        "  INT " + pad2(c.int) + "  VIT " + pad2(c.vit) +
        "</div>";
    }
    els.classList.innerHTML = html;
    var rows = els.classList.querySelectorAll(".class-row");
    for (var j = 0; j < rows.length; j++) {
      rows[j].addEventListener("click", function () {
        selectedClass = this.getAttribute("data-cls");
        renderClassList();
        renderClassDesc();
      });
    }
  }

  function renderClassDesc() {
    var c = RL.CLASSES[selectedClass];
    var spells = c.spells.length
      ? "Spells: " + c.spells.map(function (s) { return RL.SPELLS[s].name; }).join(", ")
      : "Spells: none (bump-and-smash)";
    els.classDesc.textContent = c.desc + "\n\n" + spells;
  }

  function refreshContinue() {
    var info = RL.Save.info();
    if (!info) {
      els.btnContinue.innerHTML = '<span class="c-dim">[C]  No saved run found</span>';
      els.btnContinue.classList.add("disabled");
    } else if (info.incompatible) {
      els.btnContinue.innerHTML = '<span class="c-dim">[C]  Saved run is from an incompatible version</span>';
      els.btnContinue.classList.add("disabled");
    } else {
      els.btnContinue.innerHTML =
        '[C]  Continue: <span class="c-gold">' + RL.CLASSES[info.cls].name + " Lv" + info.level +
        "</span>, depth " + info.depth + ", turn " + info.turn +
        ' <span class="c-dim">(seed: ' + info.seed + ")</span>";
      els.btnContinue.classList.remove("disabled");
    }
  }

  function refreshTitle() {
    els.titleArt.textContent = renderBanner("SEEDED DEEP");
    els.titleTag.textContent =
      "       an open-world ASCII roguelike — three towns, five rings, one amulet";
    els.titleFoot.textContent =
      "up/down or 1-4: choose class   ·   enter: begin   ·   C: continue   ·   R: reroll seed";
    renderClassList();
    renderClassDesc();
    refreshContinue();
  }

  // ------------------------------------------------------------ game flow
  function enterGame() {
    mode = "game";
    RL.gameState = state;
    RL.UI.showScreen("game");
    RL.UI.hideOverlay();
    RL.UI.renderAll(state);
  }

  function toTitle() {
    mode = "title";
    RL.gameState = null;
    RL.UI.hideOverlay();
    RL.UI.showScreen("title");
    refreshTitle();
  }

  function startNewGame() {
    var seed = els.seedInput.value.trim();
    if (!seed) seed = RL.randomSeed();
    els.seedInput.value = seed;
    state = RL.Game.newGame(seed, selectedClass);
    enterGame();
  }

  function doContinue() {
    var loaded = RL.Save.read();
    if (!loaded) {
      // back on title: show why
      if (mode === "title") refreshContinue();
      return;
    }
    state = loaded;
    enterGame();
  }

  function doManualSave() {
    if (RL.Save.write(state)) {
      RL.Game.log(state, "Game saved. You can close this tab and continue later.", "good");
    } else {
      RL.Game.log(state, "Saving failed (storage unavailable?).", "death");
    }
    RL.UI.renderAll(state);
  }

  function afterAction() {
    if (state.over) {
      RL.Save.clear(); // permadeath: the save is gone
      RL.UI.renderAll(state);
      RL.UI.showOverlay("death");
      return;
    }
    if (state._needSave) {
      state._needSave = false;
      if (RL.Save.write(state)) RL.Game.log(state, "(auto-saved)", "dim");
    } else if (state.turn > 0 && state.turn % CFG.AUTOSAVE_EVERY === 0) {
      if (RL.Save.write(state)) RL.Game.log(state, "(auto-saved)", "dim");
    }
    if (state._victoryMoment) {
      state._victoryMoment = false;
      RL.Save.write(state);
      RL.UI.renderAll(state);
      RL.UI.showOverlay("victory");
      return;
    }
    RL.UI.renderAll(state);
  }

  function act(action) {
    var changed = RL.Game.act(state, action);
    if (changed) afterAction();
  }

  function openPendingShop() {
    var ps = state && state._pendingShop;
    if (!ps) return;
    state._pendingShop = null;
    if (ps.type === "shop") {
      RL.UI.showOverlay("shop", { shop: ps.shop, npc: ps.npc, sell: false });
    } else if (ps.type === "inn") {
      RL.UI.showOverlay("inn", { npc: ps.npc });
    }
  }

  // ------------------------------------------------------------ input
  var MOVE_KEYS = {
    ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
    w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
    k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
    y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1],
  };

  function onKeydown(e) {
    var key = e.key;

    // ---- title screen ----
    if (mode === "title") {
      var typing = document.activeElement === els.seedInput;
      if (typing) {
        if (key === "Enter") { e.preventDefault(); startNewGame(); }
        else if (key === "Escape") { els.seedInput.blur(); }
        return;
      }
      if (key === "ArrowUp" || key === "ArrowDown" || key === "w" || key === "s") {
        e.preventDefault();
        var keys = Object.keys(RL.CLASSES);
        var i = keys.indexOf(selectedClass);
        var delta = (key === "ArrowUp" || key === "w") ? -1 : 1;
        selectedClass = keys[(i + delta + keys.length) % keys.length];
        renderClassList();
        renderClassDesc();
        return;
      }
      if (key >= "1" && key <= "4") {
        var ks = Object.keys(RL.CLASSES);
        var pick = ks[parseInt(key, 10) - 1];
        if (pick) {
          selectedClass = pick;
          renderClassList();
          renderClassDesc();
        }
        return;
      }
      if (key === "Enter") { e.preventDefault(); startNewGame(); return; }
      if (key === "c" || key === "C") {
        if (RL.Save.has() && !els.btnContinue.classList.contains("disabled")) doContinue();
        return;
      }
      if (key === "r" || key === "R") { els.seedInput.value = RL.randomSeed(); return; }
      return;
    }

    // ---- game screen ----
    var ovl = RL.UI.overlay;

    if (ovl) {
      e.preventDefault();
      handleOverlayKey(ovl.name, key);
      return;
    }

    // movement: arrows plus lowercase letters only (uppercase is reserved
    // for commands like S=save, L=load)
    var mv = MOVE_KEYS[key];
    if (!mv && key.length === 1 && key >= "a" && key <= "z") mv = MOVE_KEYS[key];
    if (mv) {
      e.preventDefault();
      act({ type: "move", dx: mv[0], dy: mv[1] });
      openPendingShop();
      return;
    }

    if (key === "." || key === " ") { e.preventDefault(); act({ type: "wait" }); return; }
    var lk = key.length === 1 ? key.toLowerCase() : key;

    if (lk === "q" || lk === "e") {
      var spells = RL.CLASSES[state.player.cls].spells;
      var spell = lk === "q" ? spells[0] : spells[1];
      if (spell) { e.preventDefault(); act({ type: "cast", spell: spell }); }
      return;
    }
    if (lk === "i" || key === "I") { e.preventDefault(); RL.UI.showOverlay("inventory"); return; }
    if (lk === "t" || key === "T") { e.preventDefault(); RL.UI.showOverlay("train"); return; }
    if (key === "S") { e.preventDefault(); doManualSave(); return; }
    if (key === "L") {
      e.preventDefault();
      var info = RL.Save.info();
      if (!info || info.incompatible) {
        RL.Game.log(state, "No compatible save found.", "dim");
        RL.UI.renderAll(state);
      } else {
        RL.UI.showOverlay("confirm-load", { info: info });
      }
      return;
    }
    if (key === "?" || key === "/") { e.preventDefault(); RL.UI.showOverlay("help"); return; }
  }

  function handleOverlayKey(name, key) {
    if (name === "shop") {
      var shop = RL.UI.overlay.data.shop;
      if (key === "Escape") { RL.UI.hideOverlay(); return; }
      if (key === "v" || key === "V") {
        RL.UI.overlay.data.sell = !RL.UI.overlay.data.sell;
        RL.UI.renderOverlay();
        return;
      }
      if (key >= "1" && key <= "9") {
        var n = parseInt(key, 10) - 1;
        if (RL.UI.overlay.data.sell) RL.Game.sellItem(state, shop, n);
        else RL.Game.buyItem(state, shop, n);
        RL.UI.renderAll(state);
        return;
      }
      return;
    }
    if (name === "inn") {
      if (key === "Escape") { RL.UI.hideOverlay(); return; }
      if (key === "1") {
        RL.Game.innRest(state);
        RL.UI.renderAll(state);
        return;
      }
      return;
    }
    if (name === "inventory") {
      if (key === "Escape" || key === "i" || key === "I") { RL.UI.hideOverlay(); return; }
      if (key >= "1" && key <= "9") {
        var idx = parseInt(key, 10) - 1;
        if (idx < state.player.inv.length) {
          RL.Game.useItem(state, idx);
          RL.UI.renderAll(state); // keeps overlay open, re-renders it
        }
        return;
      }
      return;
    }
    if (name === "train") {
      if (key === "Escape" || key === "t" || key === "T") { RL.UI.hideOverlay(); return; }
      if (key >= "1" && key <= "4") {
        RL.Game.spendPoint(state, RL.Game.STATS[parseInt(key, 10) - 1]);
        RL.UI.renderAll(state);
        return;
      }
      return;
    }
    if (name === "help") {
      if (key === "Escape" || key === "?" || key === "/" || key === "Enter") RL.UI.hideOverlay();
      return;
    }
    if (name === "confirm-load") {
      if (key === "Escape" || key === "n" || key === "N") { RL.UI.hideOverlay(); return; }
      if (key === "y" || key === "Y" || key === "Enter") {
        RL.UI.hideOverlay();
        doContinue();
        return;
      }
      return;
    }
    if (name === "death") {
      if (key === "Enter" || key === "Escape") toTitle();
      return;
    }
    if (name === "victory") {
      if (key === "Enter") { RL.UI.hideOverlay(); return; }
      if (key === "Escape") toTitle();
      return;
    }
  }

  // ------------------------------------------------------------ boot
  function boot() {
    RL.UI.init();
    els.titleArt = document.getElementById("title-art");
    els.titleTag = document.getElementById("title-tag");
    els.titleFoot = document.getElementById("title-foot");
    els.seedInput = document.getElementById("seed-input");
    els.classList = document.getElementById("class-list");
    els.classDesc = document.getElementById("class-desc");
    els.btnStart = document.getElementById("btn-start");
    els.btnContinue = document.getElementById("btn-continue");
    els.seedReroll = document.getElementById("seed-reroll");

    els.seedInput.value = RL.randomSeed();
    els.btnStart.addEventListener("click", function () { els.seedInput.blur(); startNewGame(); });
    els.btnContinue.addEventListener("click", function () {
      if (!els.btnContinue.classList.contains("disabled")) doContinue();
    });
    els.seedReroll.addEventListener("click", function () { els.seedInput.value = RL.randomSeed(); });

    document.addEventListener("keydown", onKeydown);
    window.addEventListener("beforeunload", function () {
      if (mode === "game" && state && !state.over) RL.Save.write(state);
    });
    window.addEventListener("resize", function () {
      RL.UI.layout();
      if (mode === "game" && state) RL.UI.renderAll(state);
    });

    RL.UI.layout();
    RL.UI.showScreen("title");
    refreshTitle();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();