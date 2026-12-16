/* main.js - bootstrap, title screen, input handling, save/load wiring. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
  function t(k, p) { return RL.t(k, p); }

  var state = null;
  var mode = "title"; // "title" | "game"
  var selectedClass = "warrior";
  var els = {};

  // ------------------------------------------------------------ title banner
  // Tiny 5-row block font (each glyph 7 cols) so the banner is always aligned.
  var FONT = {
    A: ["   _   ", "  / \\  ", " / _ \\ ", "/ ___ \\", "/_/ \\_/\\"],
    C: [" ____  ", " / ___|", "| |    ", "| |___ ", " \\____|"],
    D: [" ____  ", "|  _ \\ ", "| | | |", "| |_| |", "|____/ "],
    E: [" _____ ", "| ____|", "|  _|  ", "| |___ ", "|_____|"],
    F: [" _____ ", "|  ___|", "| |_   ", "|  _|  ", "|_|    "],
    G: [" ____  ", "/ ___|", "| |  _ ", "| |_| |", " \\____|"],
    H: [" _   _ ", "| | | |", "| |_| |", "|  _  |", "|_| |_|"],
    I: [" _____ ", "|_   _|", "   |   ", "   |   ", " _____ "],
    K: [" _  __ ", "| |/ / ", "| ' /  ", "| . \\  ", "|_|\\_\\ "],
    L: [" _     ", "| |    ", "| |    ", "| |___ ", "|_____|"],
    M: [" _   _ ", "| \\ / |", "|  |  |", "|  |  |", "|  |  |"],
    N: [" _   _ ", "| \\ | |", "|  \\| |", "| |\\  |", "|_| \\_|"],
    O: [" ____  ", "/ _ \\  ", "| | | |", "| |_| |", " \\___/ "],
    R: [" ____  ", "|  _ \\ ", "| |_) |", "|  _ < ", "|_| \\_\\"],
    S: [" ____ ", "/ ___|", "\\___ \\", " ___) |", "|____/ "],
    T: [" _____ ", "|_   _|", "  | |  ", "  | |  ", "  |_|  "],
    U: [" _   _ ", "| | | |", "| | | |", "| |_| |", " \\___/ "],
    V: [" _   _ ", " \\   / ", "  \\ /  ", "   V   ", "       "],
    Z: [" _____ ", "|__  / ", "  / /  ", " / /_  ", "/____| "],
    "É": ["  __   ", " _____ ", "|  _|  ", "| |___ ", "|_____|"],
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
        pad(t(c.name), 9) +
        t("stat.str") + " " + pad2(c.str) + "  " + t("stat.dex") + " " + pad2(c.dex) +
        "  " + t("stat.int") + " " + pad2(c.int) + "  " + t("stat.vit") + " " + pad2(c.vit) +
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
    var lines = [];
    if (c.spells.length) {
      lines.push(t("cls.spells") + ": " + c.spells.map(function (s) {
        return t(RL.SPELLS[s].name);
      }).join(", "));
    }
    if (c.abilities && c.abilities.length) {
      lines.push(t("cls.skills") + ": " + c.abilities.map(function (a) {
        return t(RL.ABILITIES[a].name) + " [" + RL.ABILITIES[a].key.toUpperCase() + ", " +
          t("cls.cool", { n: RL.ABILITIES[a].cd }) + "]";
      }).join(" · "));
    }
    els.classDesc.textContent = t(c.desc) + "\n\n" + (lines.join("\n") || t("cls.nospells"));
    fitTitle(); // description height changed: re-fit the screen
  }

  function renderLangRow() {
    var html = pad(t("title.lang"), 10) + ": ";
    for (var i = 0; i < RL.LANGS.length; i++) {
      var L = RL.LANGS[i];
      html += '<span class="lang-opt' + (L === RL.lang ? " sel" : "") + '" data-lang="' + L + '">' +
        RL.langName(L) + "</span>" + (i < RL.LANGS.length - 1 ? " " : "");
    }
    html += '  <span class="c-dim">[L]</span>';
    els.langRow.innerHTML = html;
    var opts = els.langRow.querySelectorAll(".lang-opt");
    for (var j = 0; j < opts.length; j++) {
      opts[j].addEventListener("click", function () {
        RL.setLang(this.getAttribute("data-lang"));
        refreshTitle();
      });
    }
  }

  function cycleLang() {
    var i = RL.LANGS.indexOf(RL.lang);
    RL.setLang(RL.LANGS[(i + 1) % RL.LANGS.length]);
    refreshTitle();
  }

  /* Live sound/music state on the title screen, so the M/X toggles are
     verifiable before the game even starts. */
  function renderAudioRow() {
    var soundOn = !RL.Sound.muted();
    var musicOn = RL.Music.enabled();
    els.audioRow.innerHTML =
      '<span class="' + (soundOn ? "c-gold" : "c-dim") + '">[m] ' + t("st.sound") +
        ": " + (soundOn ? t("menu.on") : t("menu.off")) + "</span>" +
      '&nbsp;&nbsp; ' +
      '<span class="' + (musicOn ? "c-gold" : "c-dim") + '">[x] ' + t("st.music") +
        ": " + (musicOn ? t("menu.on") : t("menu.off")) + "</span>";
  }

  function refreshContinue() {
    var info = RL.Save.info();
    if (!info) {
      els.btnContinue.innerHTML = '<span class="c-dim">' + t("title.nosave") + "</span>";
      els.btnContinue.classList.add("disabled");
    } else if (info.incompatible) {
      els.btnContinue.innerHTML = '<span class="c-dim">' + t("title.badsave") + "</span>";
      els.btnContinue.classList.add("disabled");
    } else {
      els.btnContinue.innerHTML = t("title.continue", {
        cls: t(RL.CLASSES[info.cls].name), lv: info.level,
        region: info.region, turn: info.turn, seed: info.seed,
      });
      els.btnContinue.classList.remove("disabled");
    }
  }

  /* Shrink the title screen's font until all of its content fits the
     window, so no scrollbar ever appears - whatever the window size. */
  function fitTitle() {
    var screen = document.getElementById("screen-title");
    if (!screen) return;
    screen.style.fontSize = "";
    var de = document.documentElement;
    if (de.scrollHeight > window.innerHeight) {
      var scale = window.innerHeight / de.scrollHeight;
      if (scale < 0.65) scale = 0.65; // floor: still readable
      screen.style.fontSize = Math.floor(15 * scale) + "px";
    }
  }

  function refreshTitle() {
    document.documentElement.lang = RL.lang;
    els.titleArt.textContent = renderBanner(t("title.line1")) + "\n" + renderBanner(t("title.line2"));
    els.titleTag.textContent = t("title.tag");
    els.titleGoal.textContent = t("title.goal");
    els.seedLabel.textContent = t("title.seed");
    els.seedReroll.textContent = t("title.reroll");
    els.classLabel.textContent = t("title.class");
    els.btnStart.textContent = t("title.new");
    els.titleFoot.textContent = t("title.foot");
    renderClassList();
    renderClassDesc();
    renderLangRow();
    renderAudioRow();
    refreshContinue();
    els.titleAchv.textContent = t("achv.titleline", {
      n: RL.Achievements.count(), score: RL.Achievements.getScore(),
    });
    fitTitle();
  }

  // ------------------------------------------------------------ game flow
  function enterGame() {
    mode = "game";
    RL.gameState = state;
    RL.UI.showScreen("game");
    RL.UI.hideOverlay();
    RL.UI.renderAll(state);
    RL.Music.setScene(RL.Game.inTown(state, state.player.x, state.player.y) ? "town" : "wild");
  }

  function toTitle() {
    mode = "title";
    RL.gameState = null;
    RL.UI.hideOverlay();
    RL.UI.showScreen("title");
    RL.Music.setScene("title");
    refreshTitle();
  }

  function startNewGame() {
    var seed = els.seedInput.value.trim();
    if (!seed) seed = RL.randomSeed();
    els.seedInput.value = seed;
    state = RL.Game.newGame(seed, selectedClass);
    enterGame();
    // store immediately so the save always reflects the run in progress
    RL.Save.write(state);
  }

  function doContinue() {
    var loaded = RL.Save.read();
    if (!loaded) {
      if (mode === "title") refreshContinue();
      return;
    }
    state = loaded;
    enterGame();
  }

  function doManualSave() {
    if (RL.Save.write(state)) {
      RL.Game.log(state, t("log.saved"), "good");
    } else {
      RL.Game.log(state, t("log.savefail"), "death");
    }
    RL.UI.renderAll(state);
  }

  function afterAction() {
    // music follows the player between town and wilds
    RL.Music.setScene(RL.Game.inTown(state, state.player.x, state.player.y) ? "town" : "wild");
    // bank the endless score when a run ends (win or death)
    function bankScore() {
      if (!RL.Achievements) return;
      var ring = RL.Game.ringAt(state, state.player.x, state.player.y);
      RL.Achievements.addScore(state.player.kills + state.player.gold + ring);
    }
    if (state.over) {
      bankScore();
      RL.Save.clear(); // permadeath: the save is gone
      RL.UI.renderAll(state);
      RL.UI.showOverlay("death");
      return;
    }
    if (state._needSave) {
      state._needSave = false;
      if (RL.Save.write(state)) RL.Game.log(state, t("log.autosaved"), "dim");
    } else if (state.turn > 0 && state.turn % CFG.AUTOSAVE_EVERY === 0) {
      if (RL.Save.write(state)) RL.Game.log(state, t("log.autosaved"), "dim");
    }
    if (state._victoryMoment) {
      state._victoryMoment = false;
      bankScore();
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
      RL.UI.showOverlay("shop", { shop: ps.shop, npc: ps.npc, sell: false, mode: "buy" });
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
    if (RL.Sound) RL.Sound.unlock(); // browsers need a gesture before audio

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
      if (key === "l" || key === "L") { cycleLang(); return; }
      if (key === "m" || key === "M") {
        var nowMuted = RL.Sound.toggle();
        if (!nowMuted) RL.Sound.play("gold"); // audible confirmation when switching on
        renderAudioRow();
        return;
      }
      if (key === "x" || key === "X") {
        var musicOn = RL.Music.toggle();
        if (musicOn) RL.Sound.play("gold");
        renderAudioRow();
        return;
      }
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

    if (lk === "m" || key === "M") {
      // M opens the map (journal); sound lives in the Esc menu now
      e.preventDefault();
      RL.UI.showOverlay("journal");
      return;
    }
    if (lk === "x" || key === "X") {
      e.preventDefault();
      var musicOn = RL.Music.toggle();
      RL.Game.log(state, t(musicOn ? "log.mustion" : "log.musicoff"), "dim");
      RL.UI.renderAll(state);
      return;
    }

    if (lk === "q" || lk === "e") {
      var cls = RL.CLASSES[state.player.cls];
      var spell = lk === "q" ? cls.spells[0] : cls.spells[1];
      if (spell) { e.preventDefault(); act({ type: "cast", spell: spell }); return; }
      var abs = cls.abilities || [];
      var ability = lk === "q" ? abs[0] : abs[1];
      if (ability) { e.preventDefault(); act({ type: "ability", ability: ability }); }
      return;
    }
    if (lk === "i" || key === "I") { e.preventDefault(); RL.UI.showOverlay("inventory", { cursor: 0 }); return; }
    if (lk === "g" || key === "G") { e.preventDefault(); RL.UI.showOverlay("gear"); return; }
    if (lk === "o" || key === "O") { e.preventDefault(); RL.UI.showOverlay("journal"); return; }
    if (lk === "t" || key === "T") { e.preventDefault(); RL.UI.showOverlay("train"); return; }
    if (key === "S") { e.preventDefault(); doManualSave(); return; }
    if (key === "L") {
      e.preventDefault();
      var info = RL.Save.info();
      if (!info || info.incompatible) {
        RL.Game.log(state, t("title.nosave"), "dim");
        RL.UI.renderAll(state);
      } else {
        RL.UI.showOverlay("confirm-load", { info: info });
      }
      return;
    }
    if (key === "?" || key === "/") { e.preventDefault(); RL.UI.showOverlay("help"); return; }
    if (key === "Escape") { e.preventDefault(); RL.UI.showOverlay("menu"); return; }
  }

  /* Overlay key handlers (command table): one entry per overlay, mirroring
     UI.overlays — each handler owns its overlay's keys end to end. */
  var OVERLAY_KEYS = {
    shop: function (key) {
      var shop = RL.UI.overlay.data.shop;
      var sdata = RL.UI.overlay.data;
      if (key === "Escape") { RL.UI.hideOverlay(); return; }
      if (key === "v" || key === "V") {
        sdata.mode = sdata.mode === "sell" ? "buy" : "sell";
        RL.UI.renderOverlay();
        return;
      }
      // smiths can also upgrade gear with gathered materials
      if ((key === "u" || key === "U") && shop.kind === "smith") {
        sdata.mode = sdata.mode === "upgrade" ? "buy" : "upgrade";
        RL.UI.renderOverlay();
        return;
      }
      // wizards enchant gear with gold + ether dust
      if ((key === "e" || key === "E") && shop.kind === "wizard") {
        sdata.mode = sdata.mode === "enchant" ? "buy" : "enchant";
        RL.UI.renderOverlay();
        return;
      }
      // shared menu cursor: W/S/arrows move, Enter/numbers pick any row
      var smenu = sdata.menu;
      if (key === "w" || key === "W" || key === "ArrowUp") {
        if (smenu) { smenu.move(-1); RL.UI.renderOverlay(); }
        return;
      }
      if (key === "s" || key === "S" || key === "ArrowDown") {
        if (smenu) { smenu.move(1); RL.UI.renderOverlay(); }
        return;
      }
      if (key === "Enter" || key === " ") {
        if (smenu) smenu.pick();
        return;
      }
      if (key >= "1" && key <= "9") {
        if (smenu) smenu.pickAt(parseInt(key, 10) - 1);
        return;
      }
      return;
    },
    inn: function (key) {
      if (key === "Escape") { RL.UI.hideOverlay(); return; }
      if (key === "b" || key === "B") {
        RL.UI.overlay.data.mode = RL.UI.overlay.data.mode === "brew" ? "buy" : "brew";
        RL.UI.renderOverlay();
        return;
      }
      var imenu = RL.UI.overlay.data.menu;
      if (key === "w" || key === "W" || key === "ArrowUp") {
        if (imenu) { imenu.move(-1); RL.UI.renderOverlay(); }
        return;
      }
      if (key === "s" || key === "S" || key === "ArrowDown") {
        if (imenu) { imenu.move(1); RL.UI.renderOverlay(); }
        return;
      }
      if (key === "Enter" || key === " ") {
        if (imenu) imenu.pick();
        return;
      }
      if (key >= "1" && key <= "9") {
        if (imenu) imenu.pickAt(parseInt(key, 10) - 1);
        return;
      }
      return;
    },
    inventory: function (key) {
      if (key === "Escape" || key === "i" || key === "I") { RL.UI.hideOverlay(); return; }
      var menu = RL.UI.overlay.data.menu;
      if (key === "w" || key === "W" || key === "ArrowUp") {
        if (menu) { menu.move(-1); RL.UI.renderOverlay(); }
        return;
      }
      if (key === "s" || key === "S" || key === "ArrowDown") {
        if (menu) { menu.move(1); RL.UI.renderOverlay(); }
        return;
      }
      if (key === "Enter" || key === " ") {
        if (menu) menu.pick();
        return;
      }
      if (key >= "1" && key <= "9") {
        if (menu) menu.pickAt(parseInt(key, 10) - 1);
        return;
      }
      return;
    },
    train: function (key) {
      if (key === "Escape" || key === "t" || key === "T") { RL.UI.hideOverlay(); return; }
      if (key >= "1" && key <= "4") {
        RL.Game.spendPoint(state, RL.Game.STATS[parseInt(key, 10) - 1]);
        RL.UI.renderAll(state);
        return;
      }
      return;
    },
    gear: function (key) {
      if (key === "Escape" || key === "g" || key === "G") { RL.UI.hideOverlay(); return; }
      if (key >= "1" && key <= "5") {
        var gearSlots = ["weapon", "armor", "head", "hands", "feet"];
        RL.Game.equipBestFor(state, gearSlots[parseInt(key, 10) - 1]);
        RL.UI.renderAll(state);
        return;
      }
      return;
    },
    help: function (key) {
      if (key === "Escape" || key === "?" || key === "/" || key === "Enter") RL.UI.hideOverlay();
      return;
    },
    journal: function (key) {
      // Esc or the hotkey that opened it (o / m) closes the map again
      if (key === "Escape" || key === "o" || key === "O" || key === "m" || key === "M") {
        RL.UI.hideOverlay();
        return;
      }
      return;
    },
    menu: function (key) {
      if (key === "Escape") { RL.UI.hideOverlay(); return; }
      // audio toggles work from the menu too, matching the M/X hotkeys
      if (key === "m" || key === "M") { RL.UI.showOverlay("journal"); return; }
      if (key === "x" || key === "X") { RL.Music.toggle(); RL.UI.renderOverlay(); return; }
      if (key === "1") {
        doManualSave(); // logs + re-renders, menu stays open
        return;
      }
      if (key === "2") {
        var mInfo = RL.Save.info();
        if (!mInfo || mInfo.incompatible) {
          RL.UI.hideOverlay();
          RL.Game.log(state, t(mInfo && mInfo.incompatible ? "title.badsave" : "title.nosave"), "dim");
          RL.UI.renderAll(state);
        } else {
          RL.UI.showOverlay("confirm-load", { info: mInfo });
        }
        return;
      }
      if (key === "3") {
        var muted3 = RL.Sound.toggle();
        RL.Game.log(state, t(muted3 ? "log.soundoff" : "log.soundon"), "dim");
        RL.UI.renderOverlay();
        return;
      }
      if (key === "4") { RL.Music.toggle(); RL.UI.renderOverlay(); return; }
      if (key === "5") { RL.UI.showOverlay("journal"); return; }
      if (key === "6") { RL.UI.showOverlay("achv"); return; }
      return;
    },
    achv: function (key) {
      if (key === "Escape" || key === "Enter") { RL.UI.hideOverlay(); return; }
      return;
    },
    "confirm-load": function (key) {
      if (key === "Escape" || key === "n" || key === "N") { RL.UI.hideOverlay(); return; }
      if (key === "y" || key === "Y" || key === "Enter") {
        RL.UI.hideOverlay();
        doContinue();
        return;
      }
      return;
    },
    death: function (key) {
      if (key === "Enter" || key === "Escape") toTitle();
      return;
    },
    victory: function (key) {
      if (key === "Enter") { RL.UI.hideOverlay(); return; }
      if (key === "Escape") toTitle();
      return;
    }
  };

  function handleOverlayKey(name, key) {
    var fn = OVERLAY_KEYS[name];
    if (fn) fn(key);
  }

  // ------------------------------------------------------------ boot
  function boot() {
    RL.Save.prune(); // drop unloadable fossils from ancient versions
    RL.UI.init();
    // achievement feedback through the event bus: the engine never calls us
    RL.Events.on("achv:unlocked", function (info) {
      var st = RL.UI.state;
      if (!st || st.over) return;
      RL.Game.log(st, t("log.achv", { name: RL.t("achv." + info.id) }), "loot");
      RL.Sound.play("levelup");
      RL.UI.renderAll(st);
    });
    els.titleArt = document.getElementById("title-art");
    els.titleTag = document.getElementById("title-tag");
    els.titleGoal = document.getElementById("title-goal");
    els.titleFoot = document.getElementById("title-foot");
    els.seedInput = document.getElementById("seed-input");
    els.seedLabel = document.getElementById("seed-label");
    els.classList = document.getElementById("class-list");
    els.classLabel = document.getElementById("class-label");
    els.classDesc = document.getElementById("class-desc");
    els.langRow = document.getElementById("lang-row");
    els.audioRow = document.getElementById("audio-row");
    els.btnStart = document.getElementById("btn-start");
    els.btnContinue = document.getElementById("btn-continue");
    els.titleAchv = document.getElementById("title-achv");
    els.seedReroll = document.getElementById("seed-reroll");

    els.seedInput.value = RL.randomSeed();
    els.btnStart.addEventListener("click", function () {
      els.seedInput.blur();
      if (RL.Sound) RL.Sound.play("ui");
      startNewGame();
    });
    els.btnContinue.addEventListener("click", function () {
      if (!els.btnContinue.classList.contains("disabled")) {
        if (RL.Sound) RL.Sound.play("ui");
        doContinue();
      }
    });
    els.seedReroll.addEventListener("click", function () {
      els.seedInput.value = RL.randomSeed();
      if (RL.Sound) RL.Sound.play("ui");
    });

    // capture phase: beat any bubble-phase interceptor (extensions, injected
    // scripts) so a tap always reaches the game first
    document.addEventListener("keydown", onKeydown, true);
    document.addEventListener("pointerdown", function () {
      if (RL.Sound) RL.Sound.unlock();
    });
    window.addEventListener("beforeunload", function () {
      if (mode === "game" && state && !state.over) RL.Save.write(state);
    });
    window.addEventListener("resize", function () {
      RL.UI.layout();
      if (mode === "title") fitTitle();
      if (mode === "game" && state) RL.UI.renderAll(state);
    });

    RL.UI.layout();
    RL.UI.showScreen("title");
    refreshTitle();
    RL.Music.setScene("title");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();