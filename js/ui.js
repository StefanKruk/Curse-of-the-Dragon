/* ui.js - all rendering: open-world map, ASCII panels, overlays, shops. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
  var World = RL.World;
  var UI = (RL.UI = {});
  function t(k, p) { return RL.t(k, p); }

  UI.overlay = null; // {name, data} or null
  UI.state = null;

  var el = {};
  var STATS_CW = 32; // stats box inner width
  var totalW = CFG.VIEW_W + 2 + STATS_CW + 4; // map + gap + stats box

  /* Size the game to the window: pick a font size, then derive the viewport
     (in tiles) from the measured character grid. Called on boot and resize. */
  UI.layout = function () {
    var fs = 15;
    if (window.innerWidth >= 1500) fs = 17;
    if (window.innerWidth >= 1800) fs = 19;
    document.body.style.fontSize = fs + "px";

    var probe = document.createElement("span");
    probe.style.position = "absolute";
    probe.style.visibility = "hidden";
    probe.style.whiteSpace = "pre";
    probe.textContent = "00000000000000000000000000000000000000000000000000";
    document.body.appendChild(probe);
    var cw = probe.offsetWidth / 50;
    var chh = probe.offsetHeight || fs * 1.2;
    document.body.removeChild(probe);
    if (!(cw > 0)) cw = fs * 0.6;

    var availW = window.innerWidth - 28 - (STATS_CW + 6) * cw;
    var vw = Math.floor(availW / cw);
    vw = Math.max(31, Math.min(199, vw % 2 === 1 ? vw : vw - 1));
    var chromeRows = 1 + (CFG.LOG_SHOW + 2) + 2 + 3;
    var availH = window.innerHeight - chromeRows * chh;
    var vh = Math.floor(availH / chh);
    vh = Math.max(15, Math.min(45, vh % 2 === 1 ? vh : vh - 1));

    CFG.VIEW_W = vw;
    CFG.VIEW_H = vh;
    // map chars + 2ch gap + stats box (inner + 2 borders) = full row width
    totalW = vw + 2 + STATS_CW + 4;
  };

  UI.init = function () {
    el.title = document.getElementById("screen-title");
    el.game = document.getElementById("screen-game");
    el.topbar = document.getElementById("topbar");
    el.map = document.getElementById("map");
    el.stats = document.getElementById("stats");
    el.log = document.getElementById("log");
    el.helpbar = document.getElementById("helpbar");
    el.overlay = document.getElementById("overlay");
    el.overlayContent = document.getElementById("overlay-content");
  };

  UI.showScreen = function (which) {
    el.title.classList.toggle("hidden", which !== "title");
    el.game.classList.toggle("hidden", which !== "game");
  };

  // ---------------------------------------------------------------- menu cursor
  /* A tiny selectable-list abstraction shared by every overlay menu: a cursor
     over N rows with W/S/arrow navigation and Enter/number picking, so menus
     are never limited to the nine number keys. */
  function mclamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  RL.Menu = function (count, onPick) {
    this.count = count || 0;
    this.onPick = onPick || null;
    this.cursor = 0;
  };
  RL.Menu.prototype.setCount = function (n) {
    this.count = n || 0;
    if (this.cursor > this.count - 1) this.cursor = Math.max(0, this.count - 1);
  };
  RL.Menu.prototype.move = function (d) {
    if (this.count <= 0) return;
    this.cursor = mclamp(this.cursor + d, 0, this.count - 1);
  };
  RL.Menu.prototype.pickAt = function (i) {
    if (i >= 0 && i < this.count && this.onPick) this.onPick(i);
  };
  RL.Menu.prototype.pick = function () { this.pickAt(this.cursor); };

  /* Get (or lazily create) the cursor menu for an overlay list, synced to the
     current row count. Overlays call this to render + navigate their list. */
  UI.menuFor = function (o, count) {
    if (!o.data.menu) {
      o.data.menu = new RL.Menu(count, function (i) { UI.pickOverlayItem(o, i); });
    }
    o.data.menu.setCount(count);
    return o.data.menu;
  };

  /* One dispatcher for "act on list row i" across the list overlays, so the
     menu class stays generic and main.js only handles navigation keys. */
  UI.pickOverlayItem = function (o, i) {
    var state = UI.state;
    if (!state || !o || i < 0) return;
    if (o.name === "inventory") {
      if (i < state.player.inv.length) {
        RL.Game.useItem(state, i);
        o.data.cursor = mclamp(i, 0, Math.max(0, state.player.inv.length - 1));
      }
      RL.UI.renderAll(state);
      return;
    }
    if (o.name === "inn") {
      if (o.data.mode === "brew") {
        if (i < RL.RECIPES.length) RL.Game.brew(state, i);
      } else if (i === 0) {
        RL.Game.innRest(state);
      }
      RL.UI.renderAll(state);
      return;
    }
    if (o.name === "shop") {
      var shop = o.data.shop;
      if (o.data.mode === "sell") RL.Game.sellItem(state, shop, i);
      else if (o.data.mode === "upgrade") RL.Game.doUpgrade(state, RL.Game.upgradable(state)[i]);
      else if (o.data.mode === "enchant") RL.Game.doEnchant(state, RL.Game.enchantable(state)[i]);
      else RL.Game.buyItem(state, shop, i);
      RL.UI.renderAll(state);
      return;
    }
  };

  // ---------------------------------------------------------------- helpers
  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function span(text, cls) {
    return '<span class="' + (cls || "") + '">' + text + "</span>";
  }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function pad(s, n) {
    s = String(s);
    while (s.length < n) s += " ";
    return s;
  }
  function pad2(s) { s = String(s); return s.length >= 2 ? s : " " + s; }
  function trunc(s, n) {
    s = String(s);
    return s.length > n ? s.slice(0, Math.max(0, n - 1)) + "." : s;
  }
  function repeat(ch, n) { return n > 0 ? new Array(n + 1).join(ch) : ""; }
  function segsLen(segs) {
    var n = 0;
    for (var i = 0; i < segs.length; i++) n += segs[i][0].length;
    return n;
  }
  function itemName(it) { return RL.Game.itemName(it); }

  // unique gear: lore affix text beside the name, distinct colour
  function isUnique(it) { return !!(it && it.uid); }
  function uniqAffix(it) { return it && it.affixKey ? " " + t(it.affixKey) : ""; }

  /* "[Head]"-style type tag for wearables, so every listing says what the
     piece is. Empty string for non-wearables. */
  function slotTag(it) {
    var k = it.kind === "gear" ? "slot." + it.slot
      : it.kind === "weapon" ? "slot.weapon"
      : it.kind === "armor" ? "slot.chest" : null;
    return k ? " [" + t(k) + "]" : "";
  }

  /* " of Might"-style suffix for enchanted pieces. */
  function enchTag(it) {
    return it && it.ench ? " " + t("ench." + it.ench) : "";
  }

  function linesToHtml(lines) {
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (ln.segs) {
        var html = "";
        for (var j = 0; j < ln.segs.length; j++) {
          html += span(esc(ln.segs[j][0]), ln.segs[j][1]);
        }
        out.push(html);
      } else if (ln.box) {
        out.push(
          span("| ", "c-border") +
          span(esc(pad(trunc(ln.t || "", ln.cw), ln.cw)), ln.c) +
          span(" |", "c-border")
        );
      } else {
        out.push(span(esc(ln.t || ""), ln.c));
      }
    }
    return out.join("\n");
  }

  function boxLines(title, content, CW, borderCls) {
    var total = CW + 4;
    var out = [];
    var head = "+--" + (title ? " " + title + " " : "");
    var topLen = total - 1;
    if (head.length > topLen) head = head.slice(0, topLen);
    out.push({ t: head + repeat("-", Math.max(0, topLen - head.length)) + "+", c: borderCls || "c-border" });
    for (var i = 0; i < content.length; i++) {
      var ln = content[i];
      if (typeof ln === "string") ln = { t: ln };
      if (ln.segs) {
        var segs = [["| ", "c-border"]].concat(ln.segs);
        var missing = CW - segsLen(ln.segs);
        if (missing > 0) segs.push([repeat(" ", missing), ""]);
        segs.push([" |", "c-border"]);
        out.push({ segs: segs });
      } else {
        out.push({ t: ln.t || "", c: ln.c || "c-text", box: true, cw: CW });
      }
    }
    out.push({ t: "+" + repeat("-", total - 2) + "+", c: borderCls || "c-border" });
    return out;
  }

  function centerLines(arr, CW, cls) {
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var s = arr[i];
      out.push({ t: repeat(" ", Math.max(0, Math.floor((CW - s.length) / 2))) + s, c: cls });
    }
    return out;
  }

  // ---------------------------------------------------------------- map
  function decor2(x, y) {
    return (Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663)) >>> 0;
  }

  function itemGlyph(it) {
    switch (it.kind) {
      case "gold": return { ch: "$", cls: "c-gold" };
      case "potion":
        return { ch: "!", cls: it.ptype === "heal" ? "c-heal" : it.ptype === "mana" ? "c-mana" : "c-boon" };
      case "scroll": return { ch: "?", cls: "c-scroll" };
      case "weapon": return { ch: ")", cls: "c-equip" };
      case "armor": return { ch: "[", cls: "c-equip" };
      case "amulet": return { ch: "*", cls: "c-amulet" };
    }
    return { ch: "?", cls: "c-text" };
  }

  var NPC_GLYPH = {
    merchant: { ch: "M", cls: "c-npc-merchant" },
    smith: { ch: "B", cls: "c-npc-smith" },
    wizard: { ch: "W", cls: "c-npc-wizard" },
    inn: { ch: "I", cls: "c-npc-inn" },
    villager: { ch: "v", cls: "c-npc-villager" },
  };

  var NODE_GLYPH = {
    ore: { ch: "%", cls: "c-node-ore" },
    herb: { ch: "f", cls: "c-node-herb" },
  };

  var PUZ_GLYPH = {
    lever: { ch: "L", cls: "c-gold" },
    plate: { ch: "P", cls: "c-stat" },
    trap:  { ch: "Q", cls: "c-hpbar-low" },
  };

  // compact status pips: letter + remaining turns, colored per status
  var STATUS_PIP = {
    poison: { ch: "P", cls: "c-poison" },
    burn:   { ch: "B", cls: "c-burn" },
    bleed:  { ch: "L", cls: "c-bleed" },
    stun:   { ch: "S", cls: "c-stun" },
    bone:   { ch: "b", cls: "c-bone" },
  };

  UI.renderMap = function (state) {
    var p = state.player, map = state.map;
    var ox = clamp(p.x - (CFG.VIEW_W >> 1), 0, CFG.MAP_W - CFG.VIEW_W);
    var oy = clamp(p.y - (CFG.VIEW_H >> 1), 0, CFG.MAP_H - CFG.VIEW_H);

    var mobGrid = {}, itemGrid = {}, npcGrid = {};
    var i;
    for (i = 0; i < state.monsters.length; i++) {
      var m = state.monsters[i];
      if (m.hp > 0 && map.visible[World.idx(m.x, m.y)]) mobGrid[World.idx(m.x, m.y)] = m;
    }
    for (i = 0; i < state.items.length; i++) {
      var it = state.items[i];
      var iidx = World.idx(it.x, it.y);
      if (map.explored[iidx] || map.visible[iidx]) itemGrid[iidx] = it;
    }
    for (i = 0; i < state.npcs.length; i++) {
      var n = state.npcs[i];
      if (map.visible[World.idx(n.x, n.y)]) npcGrid[World.idx(n.x, n.y)] = n;
    }
    var nodeGrid = {};
    for (i = 0; i < (state.nodes || []).length; i++) {
      var nd = state.nodes[i];
      var nidx = World.idx(nd.x, nd.y);
      if (map.explored[nidx] || map.visible[nidx]) nodeGrid[nidx] = nd;
    }
    var puzzleGrid = {};
    for (i = 0; i < (state.puzzles || []).length; i++) {
      var pz = state.puzzles[i];
      var pidx = World.idx(pz.x, pz.y);
      if (map.explored[pidx] || map.visible[pidx]) puzzleGrid[pidx] = pz;
    }

    var rows = [];
    for (var vy = 0; vy < CFG.VIEW_H; vy++) {
      var y = oy + vy;
      var html = "", runCls = null, runText = "";
      for (var vx = 0; vx < CFG.VIEW_W; vx++) {
        var x = ox + vx;
        var idx = World.idx(x, y);
        var cell = { ch: " ", cls: "c-black" };

        if (x === p.x && y === p.y) {
          cell = { ch: "@", cls: "c-player" };
        } else if (map.explored[idx] || map.visible[idx]) {
          // draw remembered tiles, plus anything currently in sight (the
          // city fog-lift makes distant tiles visible without memorizing them)
          var vis = !!map.visible[idx];
          if (vis && mobGrid[idx]) {
            var mob = mobGrid[idx];
            var def = RL.MONSTERS[mob.type];
            var mcls;
            if (mob.elite) mcls = "c-elite";
            else if (mob.aggro) mcls = "c-mob-aggro";
            else mcls = "c-mob-" + def.hue;
            // wounded foes tint brighter so HP is readable at a glance
            var frac = mob.maxHp > 0 ? mob.hp / mob.maxHp : 1;
            if (!mob.elite && !mob.aggro) {
              if (frac < 0.34) mcls += " m-crit";
              else if (frac < 0.67) mcls += " m-hurt";
            }
            cell = { ch: def.ch, cls: mcls };
          } else if (vis && npcGrid[idx]) {
            cell = NPC_GLYPH[npcGrid[idx].kind];
          } else if (itemGrid[idx]) {
            cell = itemGlyph(itemGrid[idx]);
            if (!vis) cell.cls += " c-dimtile";
          } else if (puzzleGrid[idx]) {
            var pg2 = PUZ_GLYPH[puzzleGrid[idx].type] || PUZ_GLYPH.trap;
            cell = { ch: pg2.ch, cls: vis ? pg2.cls : pg2.cls + " c-dimtile" };
          } else if (nodeGrid[idx]) {
            var ng = NODE_GLYPH[nodeGrid[idx].kind] || NODE_GLYPH.herb;
            cell = nodeGrid[idx].ready
              ? { ch: ng.ch, cls: vis ? ng.cls : ng.cls + " c-dimtile" }
              : { ch: ng.ch, cls: ng.cls + " c-dimtile" }; // spent: dim until it returns
          } else {
            var b = map.biome[idx];
            var bio = RL.BIOMES[b];
            var glyph = bio.glyph, cls = bio.cls;
            if (b === 3 && (decor2(x, y) % 3 === 0)) { glyph = RL.GRASS_ALT.glyph; cls = RL.GRASS_ALT.cls; }
            if (b === 7 && (decor2(x, y) % 7 === 0)) glyph = "~";
            if (b === 9 && (decor2(x, y) % 11 === 0)) glyph = "+";
            cell = { ch: glyph, cls: vis ? cls : cls + " c-dimtile" };
          }
        }

        if (cell.cls === runCls) {
          runText += cell.ch;
        } else {
          if (runCls !== null) html += span(esc(runText), runCls);
          runCls = cell.cls;
          runText = cell.ch;
        }
      }
      if (runCls !== null) html += span(esc(runText), runCls);
      rows.push(html);
    }
    el.map.innerHTML = rows.join("\n");
  };

  // ---------------------------------------------------------------- panels
  function barSegs(label, cur, max, width, fillCls) {
    var frac = max > 0 ? clamp(cur / max, 0, 1) : 0;
    var fill = Math.round(frac * width);
    return [
      [label + " [", "c-dim"],
      [repeat("#", fill), fillCls],
      [repeat("-", width - fill), "c-dim"],
      ["] " + cur + "/" + max, "c-dim"],
    ];
  }

  UI.renderStats = function (state) {
    var p = state.player;
    var cls = RL.CLASSES[p.cls];
    var d = RL.Game.derived(state);
    var need = RL.xpNeeded(p.level);
    var ring = RL.Game.ringAt(state, p.x, p.y);
    var C = [];

    C.push({ t: t(cls.name) + "   " + t("st.level") + " " + p.level, c: "c-player" });
    // time of day, so shop hours (smith shut at night) are planable
    var phaseIdxS = RL.Game.phase(state);
    var phaseNameS = ["dawn", "day", "dusk", "night"][phaseIdxS];
    C.push({
      t: t("phase.label") + ": " + t("phase." + phaseNameS),
      c: phaseIdxS === 3 ? "c-night" : phaseIdxS === 2 ? "c-dusk" : phaseIdxS === 0 ? "c-dawn" : "c-gold",
    });
    C.push({ segs: barSegs(t("st.xp"), p.xp, need, 12, "c-xpbar") });
    C.push({ segs: barSegs(t("st.hp"), p.hp, d.maxHp, 12, p.hp <= d.maxHp * 0.3 ? "c-hpbar-low" : "c-hpbar") });
    if (d.maxMana > 0) {
      C.push({ segs: barSegs(t("st.mp"), p.mana, d.maxMana, 12, "c-mpbar") });
    } else {
      C.push({ t: t("st.mp") + "  [" + repeat("-", 12) + "] " + t("st.na"), c: "c-dim" });
    }
    // skills the class carries, with their hotkeys and mana costs
    var clsSpells = cls.spells;
    for (var si = 0; si < clsSpells.length; si++) {
      var sp = RL.SPELLS[clsSpells[si]];
      C.push({
        t: "[" + (si === 0 ? "q" : "e") + "] " + t(sp.name) + " " + sp.cost + t("bar.spell.mp"),
        c: "c-mana",
      });
    }
    // cooldown abilities: show remaining turns until ready
    var clsAbs = cls.abilities || [];
    for (var ai = 0; ai < clsAbs.length; ai++) {
      var ab = RL.ABILITIES[clsAbs[ai]];
      var readyAt = (p.cds || {})[clsAbs[ai]] || 0;
      var left = readyAt - state.turn;
      C.push({
        t: "[" + (ai === 0 ? "q" : "e") + "] " + t(ab.name) +
          (left > 0 ? " (" + left + ")" : " " + t("st.ready")),
        c: left > 0 ? "c-dim" : "c-points",
      });
    }
    C.push({ t: "", c: "c-text" });
    C.push({ segs: [[t("stat.str") + " " + pad2(p.str), "c-stat"], ["  " + t("stat.dex") + " " + pad2(p.dex), "c-stat"]] });
    C.push({ segs: [[t("stat.int") + " " + pad2(p.int), "c-stat"], ["  " + t("stat.vit") + " " + pad2(p.vit), "c-stat"]] });
    C.push(p.points > 0
      ? { t: t("st.points", { n: p.points }), c: "c-points" }
      : { t: t("st.points0", { n: 0 }), c: "c-dim" });
    C.push({ t: "", c: "c-text" });
    // effective stats everywhere (base + upgrades) - what you see is what
    // you actually fight with
    var wPlus = p.weapon ? (p.weapon.plus || 0) : 0;
    C.push({
      t: ") " + (p.weapon
        ? p.weapon.name + enchTag(p.weapon) + " (" + (p.weapon.dmg[0] + wPlus) + "-" + (p.weapon.dmg[1] + wPlus) + ")"
        : t("st.fist")),
      c: "c-equip",
    });
    C.push({
      t: "[ " + (p.armor
        ? p.armor.name + enchTag(p.armor) + " (" + (p.armor.def + (p.armor.plus || 0)) + ")"
        : t("st.noarmor")),
      c: "c-equip",
    });
    // every slot gear row is always visible; empty slots show dimmed
    var SLOT_ICON = { head: "^", hands: "U", feet: "L" };
    for (var sgi = 0; sgi < RL.GEAR_SLOTS.length; sgi++) {
      var sg = p[RL.GEAR_SLOTS[sgi]];
      if (sg) {
        C.push({
          t: SLOT_ICON[RL.GEAR_SLOTS[sgi]] + " " + sg.name + enchTag(sg) + " (" + (sg.def + (sg.plus || 0)) + ")",
          c: "c-equip",
        });
      } else {
        C.push({
          t: SLOT_ICON[RL.GEAR_SLOTS[sgi]] + " -- " + t("st.empty"),
          c: "c-dim",
        });
      }
    }
    C.push({ t: t("st.gold", { g: p.gold, n: p.inv.length }), c: "c-gold" });
    // gather materials carried in the pack
    for (var mk in RL.MATERIALS) {
      var mc = RL.Game.countMat(state, mk);
      if (mc > 0) C.push({ t: RL.t(RL.MATERIALS[mk].nameKey) + ": " + mc, c: "c-stat" });
    }
    // always-visible quest tracker: live progress per active quest, with the
    // ready-to-turn-in state highlighted ("!" + points color)
    var qActS = p.quests || [];
    if (qActS.length) {
      C.push({ t: t("st.quests"), c: "c-title2" });
      for (var qts = 0; qts < qActS.length; qts++) {
        var qdefS = null;
        for (var qtd = 0; qtd < state.quests.length; qtd++) {
          if (state.quests[qtd].qid === qActS[qts].qid) qdefS = state.quests[qtd];
        }
        if (!qdefS) continue;
        var qprog = RL.Game.questProgress(state, qdefS, qActS[qts]);
        var qrdy = RL.Game.questComplete(state, qdefS, qActS[qts]);
        // counter first: the panel clips long lines, and the progress count
        // is the part you never want to lose
        C.push({
          t: (qrdy ? "! " : "- ") + "[" + qprog + "/" + qdefS.n + "] " +
            RL.Game.questText(state, qdefS),
          c: qrdy ? "c-points" : "c-text",
        });
      }
    }
    C.push({ t: t("st.ring", { r: ring, max: CFG.RING_MAX }), c: ring >= 3 ? "c-hpbar-low" : "c-dim" });
    // persistent audio state, so the M/X toggles are always verifiable
    var soundOn = !RL.Sound.muted();
    C.push({
      t: t("st.sound") + " (Esc 3): " + (soundOn ? t("menu.on") : t("menu.off")),
      c: soundOn ? "c-gold" : "c-dim",
    });
    var musicOn2 = RL.Music.enabled();
    C.push({
      t: "[x] " + t("st.music") + ": " + (musicOn2 ? t("menu.on") : t("menu.off")),
      c: musicOn2 ? "c-gold" : "c-dim",
    });
    // nearest visible foe with an HP bar, so mob health is always readable
    var foe = null, foeD = 99;
    for (var i = 0; i < state.monsters.length; i++) {
      var m = state.monsters[i];
      if (m.hp <= 0 || !state.map.visible[World.idx(m.x, m.y)]) continue;
      var dd = Math.max(Math.abs(m.x - p.x), Math.abs(m.y - p.y));
      if (dd < foeD) { foeD = dd; foe = m; }
    }
    if (foe) {
      var ffrac = foe.maxHp > 0 ? clamp(foe.hp / foe.maxHp, 0, 1) : 0;
      var ffill = Math.round(ffrac * 10);
      C.push({
        t: t("st.foe") + " " + RL.Game.monsterName(foe) +
          " [" + repeat("#", ffill) + repeat("-", 10 - ffill) + "] " + foe.hp + "/" + foe.maxHp,
        c: ffrac < 0.34 ? "c-hpbar-low" : "c-hpbar",
      });
      // status pips beside the focused foe's HP readout (letter + turns left)
      var fstat = foe.statuses || [];
      if (fstat.length) {
        var pipSegs = [[t("st.status") + ": ", "c-dim"]];
        for (var pi = 0; pi < fstat.length; pi++) {
          var pip = STATUS_PIP[fstat[pi].id];
          if (!pip) continue;
          if (pipSegs.length > 1) pipSegs.push([" ", "c-dim"]);
          pipSegs.push([pip.ch + fstat[pi].turns, pip.cls]);
        }
        C.push({ segs: pipSegs });
      }
    } else {
      C.push({ t: t("st.foe") + " " + t("st.nofoe"), c: "c-dim" });
    }
    if (p.amuletTaken) C.push({ t: t("st.amulet"), c: "c-amulet" });

    el.stats.innerHTML = linesToHtml(boxLines(null, C, STATS_CW, "c-border"));
  };

  UI.renderTopbar = function (state) {
    var p = state.player;
    var cls = RL.CLASSES[p.cls];
    var ring = RL.Game.ringAt(state, p.x, p.y);
    var region = RL.Game.regionName(state);
    var bio = RL.BIOMES[World.biomeAt(state.map, p.x, p.y)];
    var seg1 = "== " + t("game.title") + " ==   " + t("top.seed") + ": " + state.seed + "   ";
    var seg3 = "   " + t("top.ring") + " " + ring + "   " + t("top.turn") + " " + state.turn +
      "   " + t(cls.name) + " Lv" + p.level + " == ";
    // time of day rides in the top bar right after the region so narrow-window
    // truncation (which cuts the tail) always keeps it visible
    var phaseIdx = RL.Game.phase(state);
    var phaseName = ["dawn", "day", "dusk", "night"][phaseIdx];
    var phaseSeg = t("phase." + phaseName);
    var phaseCls = phaseIdx === 3 ? "c-night" : phaseIdx === 2 ? "c-dusk"
      : phaseIdx === 0 ? "c-dawn" : "c-gold";
    // music state rides in the top bar (sound lives in the stats panel):
    // placed before seg3 so narrow-window truncation cuts ring/turn first
    var musicOn = RL.Music.enabled();
    var audioMusic = "[x] " + t("st.music") + ": " + (musicOn ? t("menu.on") : t("menu.off"));
    var plain = seg1 + region + "   " + phaseSeg + "   " + audioMusic + seg3;
    var segs;
    if (plain.length <= totalW) {
      segs = [
        [seg1, "c-topbar"],
        [region, bio.cls],
        ["   " + phaseSeg, phaseCls],
        ["   " + audioMusic, musicOn ? "c-gold" : "c-dim"],
        [seg3, "c-topbar"],
      ];
    } else {
      // narrow window: drop region coloring, then the phase (the stats panel
      // repeats both), so the music state stays fully readable
      segs = [[trunc(seg1 + region + "   " + audioMusic + seg3, totalW), "c-topbar"]];
    }
    el.topbar.innerHTML = linesToHtml([{ segs: segs }]);
  };

  UI.renderLog = function (state) {
    var CW = totalW - 4;
    var msgs = state.msgs.slice(-CFG.LOG_SHOW);
    var content = [];
    if (msgs.length === 0) content.push({ t: "", c: "c-text" });
    for (var i = 0; i < msgs.length; i++) {
      content.push({ t: "> " + msgs[i].t, c: "c-log-" + (msgs[i].c || "info") });
    }
    el.log.innerHTML = linesToHtml(boxLines(t("log.box"), content, CW, "c-border"));
  };

  UI.renderHelpbar = function (state) {
    var p = state.player;
    var lines = [];
    if (p.points > 0) {
      lines.push(span(esc(pad(trunc(t("st.points", { n: p.points }), totalW), totalW)), "c-points"));
    }
    var clsSpells = RL.CLASSES[p.cls].spells;
    if (clsSpells.length > 0) {
      var spellLine = t("bar.spells") + ": ";
      for (var si = 0; si < clsSpells.length; si++) {
        var sp = RL.SPELLS[clsSpells[si]];
        spellLine += (si > 0 ? "   " : "") + "[" + (si === 0 ? "q" : "e") + "] " +
          t(sp.name) + " " + sp.cost + t("bar.spell.mp");
      }
      lines.push(span(esc(pad(trunc(spellLine, totalW), totalW)), "c-spellbar"));
    }
    var clsAbs = RL.CLASSES[p.cls].abilities || [];
    if (clsAbs.length > 0) {
      var abLine = t("bar.skills") + ": ";
      for (var ai = 0; ai < clsAbs.length; ai++) {
        var ab = RL.ABILITIES[clsAbs[ai]];
        var readyAt = (p.cds || {})[clsAbs[ai]] || 0;
        var left = readyAt - state.turn;
        abLine += (ai > 0 ? "   " : "") + "[" + (ai === 0 ? "q" : "e") + "] " +
          t(ab.name) + (left > 0 ? " (" + left + ")" : " " + t("st.ready"));
      }
      lines.push(span(esc(pad(trunc(abLine, totalW), totalW)), "c-points"));
    }
    lines.push(span(esc(pad(trunc(t("bar.help"), totalW), totalW)), "c-help"));
    // NOTE: no conditional sound/music lines here - they grew the page and
    // caused a scrollbar when toggling audio. State lives in the top bar and
    // the stats panel, both of which are always the same height.
    el.helpbar.innerHTML = lines.join("\n");
  };

  UI.renderAll = function (state) {
    UI.state = state;
    // weather tints the map palette and ducks the audio bed (rain only)
    var wx = RL.Game.weather(state);
    el.map.className = wx === 1 ? "wx-rain" : wx === 2 ? "wx-snow" : "";
    var duck = wx === 1 ? 0.6 : 1;
    if (RL.Sound) RL.Sound.setDuck(duck);
    if (RL.Music) RL.Music.setDuck(duck);
    UI.renderTopbar(state);
    UI.renderMap(state);
    UI.renderStats(state);
    UI.renderLog(state);
    UI.renderHelpbar(state);
    if (UI.overlay) UI.renderOverlay();
  };

  // ---------------------------------------------------------------- overlays
  UI.showOverlay = function (name, data) {
    UI.overlay = { name: name, data: data || {} };
    el.overlay.classList.remove("hidden");
    UI.renderOverlay();
  };
  UI.hideOverlay = function () {
    UI.overlay = null;
    el.overlay.classList.add("hidden");
  };

  /* Overlay controllers (registry pattern): every screen registers a
     { lines(o, state, CW) } that returns its finalized line array.
     renderOverlay only dispatches, so adding or fixing an overlay touches
     exactly one registration. */
  UI.overlays = {};
  UI.registerOverlay = function (name, ctrl) { UI.overlays[name] = ctrl; };

  UI.renderOverlay = function () {
    var o = UI.overlay;
    if (!o) return;
    var ctrl = UI.overlays[o.name];
    if (!ctrl) return;
    var state = UI.state;
    // the menu, workbench and enchanting table carry long info lines: wider box
    var wideBox = o.name === "menu" ||
      (o.name === "shop" && (o.data.mode === "upgrade" || o.data.mode === "enchant"));
    var CW = wideBox ? 70 : 58;
    el.overlayContent.innerHTML = linesToHtml(ctrl.lines(o, state, CW));
  };

  UI.registerOverlay("inventory", { lines: function (o, state, CW) {
      var C = [];
      var inv = state.player.inv;
      var invMenu = UI.menuFor(o, inv.length);
      if (inv.length === 0) {
        C.push({ t: t("inv.empty"), c: "c-dim" });
        C.push({ t: t("inv.empty2"), c: "c-dim" });
      }
      for (var i = 0; i < inv.length; i++) {
        var it = inv[i];
        var label = (i + 1) + ". " + itemName(it) +
          ((it.count || 1) > 1 ? " ×" + it.count : "") + slotTag(it) + enchTag(it) + uniqAffix(it);
        var extra = "";
        var itPlus = it.plus || 0;
        if (it.kind === "weapon") {
          extra = " (" + (it.dmg[0] + itPlus) + "-" + (it.dmg[1] + itPlus) + " " + t("shop.dmg") +
            (it.speed ? "  " + t("item.speed") + " " + it.speed : "") + ")";
          if (state.player.weapon) {
            var wp2 = state.player.weapon.plus || 0;
            extra += "  [" + t("shop.now") + ": " +
              (state.player.weapon.dmg[0] + wp2) + "-" + (state.player.weapon.dmg[1] + wp2) + "]";
          }
        } else if (it.kind === "armor" || it.kind === "gear") {
          extra = " (" + (it.def + itPlus) + " " + t("shop.def") + ")";
          var nowWorn = it.kind === "gear" ? state.player[it.slot] : state.player.armor;
          if (nowWorn) extra += "  [" + t("shop.now") + ": " + (nowWorn.def + (nowWorn.plus || 0)) + "]";
        }
        extra += "   ~" + RL.Game.sellPrice(it) + "g";
        var col = isUnique(it) ? "c-unique"
          : (it.kind === "weapon" || it.kind === "armor" || it.kind === "gear") ? "c-equip"
          : it.kind === "material" ? "c-stat"
          : it.kind === "potion" ? (it.ptype === "heal" ? "c-heal" : it.ptype === "mana" ? "c-mana" : "c-boon")
          : "c-scroll";
        if (i === invMenu.cursor) {
          C.push({ segs: [["> ", "c-points"], [label + extra, "c-points"]] });
        } else {
          C.push({ t: label + extra, c: col });
        }
      }
      C.push({ t: "", c: "c-text" });
      C.push({ t: t("inv.hint"), c: "c-dim" });
      C.push({ t: t("inv.close"), c: "c-dim" });
      return boxLines(t("inv.title"), C, CW, "c-border");
  } });

  UI.registerOverlay("train", { lines: function (o, state, CW) {
      var p = state.player;
      var T = [];
      T.push({ t: t("train.points", { n: p.points }), c: p.points > 0 ? "c-points" : "c-dim" });
      T.push({ t: "", c: "c-text" });
      for (var s = 0; s < RL.Game.STATS.length; s++) {
        var st = RL.Game.STATS[s];
        T.push({
          t: " " + (s + 1) + ". " + pad(t("stat." + st), 15) + pad2(p[st]) + "    " + t("stat." + st + ".d"),
          c: "c-stat",
        });
      }
      T.push({ t: "", c: "c-text" });
      T.push({ t: t("train.hint"), c: "c-dim" });
      T.push({ t: t("train.close"), c: "c-dim" });
      return boxLines(t("train.title"), T, CW, "c-border");
  } });

  UI.registerOverlay("gear", { lines: function (o, state, CW) {
      var pg = state.player;
      var G = [];
      var slotDefs = [
        { slot: "weapon", icon: ")", label: "slot.weapon" },
        { slot: "armor", icon: "[", label: "slot.chest" },
        { slot: "head", icon: "^", label: "slot.head" },
        { slot: "hands", icon: "U", label: "slot.hands" },
        { slot: "feet", icon: "L", label: "slot.feet" },
      ];
      for (var gi = 0; gi < slotDefs.length; gi++) {
        var sd = slotDefs[gi];
        var worn = pg[sd.slot];
        var numSeg = pad((gi + 1) + ". ", 4);
        var nameSeg = pad(t(sd.label) + ":", 11);
        if (worn) {
          var statTxt = worn.kind === "weapon"
            ? worn.dmg[0] + "-" + worn.dmg[1] + " " + t("shop.dmg") + (worn.plus ? " +" + worn.plus : "")
            : worn.def + " " + t("shop.def") + (worn.plus ? " +" + worn.plus : "");
          G.push({ segs: [
            [numSeg, "c-dim"], [nameSeg, "c-dim"],
            [sd.icon + " " + worn.name + uniqAffix(worn) + " (" + statTxt + ")",
              isUnique(worn) ? "c-unique" : "c-equip"],
          ] });
        } else {
          G.push({ segs: [
            [numSeg, "c-dim"], [nameSeg, "c-dim"],
            [sd.icon + "  " + t("st.empty"), "c-dim"],
          ] });
        }
      }
      G.push({ t: "", c: "c-text" });
      var dg = RL.Game.derived(state);
      G.push({ t: t("gear.stats", { d: dg.def, a: dg.melee[0], b: dg.melee[1] }), c: "c-stat" });
      var matParts = [];
      for (var mgk in RL.MATERIALS) {
        var mgc = RL.Game.countMat(state, mgk);
        if (mgc > 0) matParts.push(mgc + "x " + RL.t(RL.MATERIALS[mgk].nameKey));
      }
      if (matParts.length) {
        G.push({ t: t("gear.mats") + ": " + matParts.join(", "), c: "c-stat" });
      }
      G.push({ t: "", c: "c-text" });
      G.push({ t: t("gear.hint"), c: "c-dim" });
      G.push({ t: t("gear.close"), c: "c-dim" });
      return boxLines(t("gear.title"), G, CW, "c-border");
  } });

  UI.registerOverlay("shop", { lines: function (o, state, CW) {
      var shop = o.data.shop;
      var town = state.map.towns[shop.town];
      var shopTitle = t("shop." + shop.kind);
      var S = [];
      S.push({ segs: [[t("shop.purse", { g: state.player.gold }), "c-gold"]] });
      S.push({ t: "", c: "c-text" });
      // the cursor menu spans the WHOLE list, so every row is reachable
      var enchList = o.data.mode === "enchant" ? RL.Game.enchantable(state) : null;
      var upList = o.data.mode === "upgrade" ? RL.Game.upgradable(state) : null;
      var sellList = o.data.mode === "sell" ? state.player.inv : null;
      var shopListLen = enchList ? enchList.length
        : upList ? upList.length
        : sellList ? sellList.length : shop.stock.length;
      var shopMenu = UI.menuFor(o, shopListLen);
      var shopMark = function (i) { return i === shopMenu.cursor ? ">" : " "; };
      if (o.data.mode === "enchant") {
        shopTitle = t("shop.enchant");
        if (!enchList.length) S.push({ t: t("inv.empty"), c: "c-dim" });
        var enchCanPay = state.player.gold >= CFG.ENCH_GOLD &&
          RL.Game.countMat(state, "dust") >= CFG.ENCH_DUST;
        for (var en = 0; en < enchList.length; en++) {
          var eent = enchList[en];
          S.push({
            t: shopMark(en) + (en + 1) + ". " + eent.item.name + " [" + t(eent.label) + "]   " +
              CFG.ENCH_GOLD + "g + " + CFG.ENCH_DUST + "× " + RL.t(RL.MATERIALS.dust.nameKey),
            c: enchCanPay ? "c-mana" : "c-dim",
          });
        }
        S.push({ t: "", c: "c-text" });
        S.push({ t: t("shop.enchanthint"), c: "c-dim" });
      } else if (o.data.mode === "upgrade") {
        shopTitle = t("shop.upgrade");
        if (!upList.length) S.push({ t: t("inv.empty"), c: "c-dim" });
        for (var u = 0; u < upList.length; u++) {
          var ent = upList[u];
          var eIt = ent.item;
          var ePlus = eIt.plus || 0;
          if (ePlus >= CFG.UPGRADE_MAX) {
            S.push({ t: shopMark(u) + (u + 1) + ". " + eIt.name + " +" + ePlus + "  [MAX]", c: "c-dim" });
            continue;
          }
          var eCost = RL.Game.upgradeCost(eIt);
          var eHave = RL.Game.countMat(state, eCost.mat);
          var canDo = eHave >= eCost.mats && state.player.gold >= eCost.gold;
          // current effective stats → next level's, upgrades included
          var gain = eIt.kind === "weapon"
            ? t("shop.dmg") + " " + (eIt.dmg[0] + ePlus) + "-" + (eIt.dmg[1] + ePlus) +
              " → " + (eIt.dmg[0] + ePlus + 1) + "-" + (eIt.dmg[1] + ePlus + 1)
            : t("shop.def") + " " + (eIt.def + ePlus) + " → " + (eIt.def + ePlus + 1);
          S.push({
            t: shopMark(u) + (u + 1) + ". " + eIt.name + enchTag(eIt) + " [" + t(ent.label) + "] " + gain +
              "   " + eCost.mats + "× " + RL.t(RL.MATERIALS[eCost.mat].nameKey) + ", " + eCost.gold + "g",
            c: canDo ? "c-gold" : "c-dim",
          });
        }
        S.push({ t: "", c: "c-text" });
        S.push({ t: t("shop.upgradehint"), c: "c-dim" });
      } else if (o.data.mode === "sell") {
        if (sellList.length === 0) S.push({ t: t("shop.nosell"), c: "c-dim" });
        for (var v2 = 0; v2 < sellList.length; v2++) {
          S.push({
            t: shopMark(v2) + (v2 + 1) + ". " + itemName(sellList[v2]) +
              ((sellList[v2].count || 1) > 1 ? " ×" + sellList[v2].count : "") + slotTag(sellList[v2]) +
              "   ~" + RL.Game.sellPrice(sellList[v2]) + "g",
            c: "c-heal",
          });
        }
        S.push({ t: "", c: "c-text" });
        S.push({ t: t("shop.sellhint"), c: "c-dim" });
      } else {
        if (shop.stock.length === 0) S.push({ t: t("shop.empty"), c: "c-dim" });
        for (var b = 0; b < shop.stock.length; b++) {
          var w = shop.stock[b];
          var afford = state.player.gold >= w.price;
          var wearable = w.kind === "weapon" || w.kind === "armor" || w.kind === "gear";
          var stat = "";
          if (w.kind === "weapon") stat = " (" + w.dmg[0] + "-" + w.dmg[1] + " " + t("shop.dmg") +
            (w.speed ? "  " + t("item.speed") + " " + w.speed : "") + ")";
          else if (w.kind === "armor" || w.kind === "gear") stat = " (" + w.def + " " + t("shop.def") + ")";
          var cmp = "";
          var cmpWith = w.kind === "gear" ? state.player[w.slot]
            : w.kind === "weapon" ? state.player.weapon
            : w.kind === "armor" ? state.player.armor : null;
          if (cmpWith) {
            var cPlus = cmpWith.plus || 0;
            cmp = "  [" + t("shop.now") + ": " +
              (w.kind === "weapon"
                ? (cmpWith.dmg[0] + cPlus) + "-" + (cmpWith.dmg[1] + cPlus)
                : cmpWith.def + cPlus) + "]";
          }
          var col2 = wearable ? "c-equip"
            : w.kind === "potion" ? (w.ptype === "heal" ? "c-heal" : w.ptype === "mana" ? "c-mana" : "c-boon")
            : "c-scroll";
          S.push({ t: shopMark(b) + (b + 1) + ". " + itemName(w) + slotTag(w) + stat + cmp + "   " + w.price + "g", c: afford ? col2 : "c-dim" });
        }
        S.push({ t: "", c: "c-text" });
        S.push({ t: t("shop.buyhint"), c: "c-dim" });
        if (shop.kind === "smith") {
          S.push({ t: t("shop.smithhint"), c: "c-dim" });
        }
        if (shop.kind === "wizard") {
          S.push({ t: t("shop.wizardhint"), c: "c-dim" });
        }
      }
      return boxLines(shopTitle + " - " + town.name, S, CW, "c-border");
  } });

  UI.registerOverlay("inn", { lines: function (o, state, CW) {
      var npc = o.data.npc;
      var town2 = state.map.towns[npc.town];
      var I = [];
      var innMenu = UI.menuFor(o, o.data.mode === "brew" ? RL.RECIPES.length : 1);
      if (o.data.mode === "brew") {
        I.push({ t: t("inn.brewtitle", { town: town2.name }), c: "c-npc-inn" });
        I.push({ t: "", c: "c-text" });
        for (var ri = 0; ri < RL.RECIPES.length; ri++) {
          var rec = RL.RECIPES[ri];
          var canBrew = true;
          for (var cm in rec.cost) {
            if (RL.Game.countMat(state, cm) < rec.cost[cm]) canBrew = false;
          }
          var costTxt = [];
          for (var cm2 in rec.cost) costTxt.push(rec.cost[cm2] + "× " + RL.t(RL.MATERIALS[cm2].nameKey));
          I.push({
            t: (ri === innMenu.cursor ? ">" : " ") + (ri + 1) + ". " + t("item." + rec.out) +
              "  (" + costTxt.join(", ") + ")",
            c: canBrew ? "c-heal" : "c-dim",
          });
        }
        I.push({ t: "", c: "c-text" });
        I.push({ t: t("inn.brewhint"), c: "c-dim" });
      } else {
        var cost = 10 + state.player.level * 4 + RL.Game.ringAt(state, state.player.x, state.player.y) * 4;
        I.push({ t: t("inn.name", { town: town2.name }), c: "c-npc-inn" });
        I.push({ t: "", c: "c-text" });
        I.push({ t: t("inn.quote"), c: "c-dim" });
        I.push({ t: "", c: "c-text" });
        I.push({ t: (innMenu.cursor === 0 ? ">" : " ") + t("inn.rest", { c: cost }), c: state.player.gold >= cost ? "c-gold" : "c-dim" });
        I.push({ t: t("inn.brew"), c: "c-dim" });
        I.push({ t: t("inn.leave"), c: "c-dim" });
      }
      return boxLines(t("shop.inn"), I, CW, "c-border");
  } });

  UI.registerOverlay("help", { lines: function (o, state, CW) {
      var H = [
        { t: t("help.goal"), c: "c-title2" },
        { t: t("help.goal1"), c: "c-text" },
        { t: t("help.goal2"), c: "c-text" },
        { t: "", c: "c-text" },
        { t: t("help.controls"), c: "c-title2" },
        { t: t("help.c1"), c: "c-text" },
        { t: t("help.c2"), c: "c-text" },
        { t: t("help.c3"), c: "c-text" },
        { t: t("help.c4"), c: "c-text" },
        { t: t("help.c5"), c: "c-text" },
        { t: t("help.c6"), c: "c-text" },
        { t: t("help.cgear"), c: "c-text" },
        { t: t("help.csound"), c: "c-text" },
        { t: t("help.cmusic"), c: "c-text" },
        { t: t("help.cmenu"), c: "c-text" },
        { t: "", c: "c-text" },
        { t: t("help.world"), c: "c-title2" },
        { t: t("help.w1"), c: "c-text" },
        { t: t("help.w2"), c: "c-text" },
        { t: t("help.w3"), c: "c-text" },
        { t: t("help.w4"), c: "c-text" },
        { t: t("help.w5"), c: "c-text" },
        { t: "", c: "c-text" },
        { t: t("help.mat"), c: "c-title2" },
        { t: t("help.m1"), c: "c-text" },
        { t: t("help.m2"), c: "c-text" },
        { t: t("help.m3"), c: "c-text" },
        { t: "", c: "c-text" },
        { t: t("help.dun"), c: "c-title2" },
        { t: t("help.d1"), c: "c-text" },
        { t: t("help.d2"), c: "c-text" },
        { t: t("help.e1"), c: "c-text" },
        { t: "", c: "c-text" },
        { t: t("help.symbols"), c: "c-title2" },
        { t: t("help.s1"), c: "c-text" },
        { t: t("help.s2"), c: "c-text" },
        { t: t("help.s3"), c: "c-text" },
        { t: t("help.s4"), c: "c-text" },
        { t: t("help.s5"), c: "c-text" },
        { t: t("help.s6"), c: "c-text" },
        { t: t("help.s7"), c: "c-text" },
        { t: t("help.s8"), c: "c-text" },
        { t: t("help.s9"), c: "c-text" },
        { t: t("help.s10"), c: "c-text" },
        { t: t("help.s11"), c: "c-text" },
        { t: "", c: "c-text" },
        { t: t("help.friends"), c: "c-title2" },
        { t: t("help.f1"), c: "c-text" },
        { t: t("help.f2"), c: "c-text" },
        { t: t("help.f3"), c: "c-text" },
        { t: "", c: "c-text" },
        { t: t("help.seednote"), c: "c-text" },
        { t: "", c: "c-text" },
        { t: t("help.close"), c: "c-dim" },
      ];
      return boxLines(t("help.title"), H, CW, "c-border");
  } });

  UI.registerOverlay("journal", { lines: function (o, state, CW) {
      // full-map view at 2:1 downsample: explored terrain glyphs + waypoints;
      // unexplored tiles stay blank so no fog is leaked
      var J = [];
      J.push({ t: t("journal.title"), c: "c-title2" });
      var MW = RL.CFG.MAP_W, MH = RL.CFG.MAP_H;
      var DW = MW >> 1, DH = MH >> 1;
      // markers only on explored tiles, so the fog never leaks a location
      var mark = {};
      function seen(mx, my) { return !!state.map.explored[RL.World.idx(mx, my)]; }
      function setMark(mx, my, ch, cls) {
        if (!seen(mx, my)) return;
        mark[(my >> 1) + "," + (mx >> 1)] = [ch, cls];
      }
      var jTowns = state.map.towns || [];
      for (var jt = 0; jt < jTowns.length; jt++) setMark(jTowns[jt].x, jTowns[jt].y, "T", "c-gold");
      var jShrine = state.map.shrine;
      if (jShrine) setMark(jShrine.x, jShrine.y, "*", "c-amulet");
      var jDgs = state.dungeons || [];
      for (var jd = 0; jd < jDgs.length; jd++) {
        var jdg = jDgs[jd];
        var jOpen = RL.World.biomeAt(state.map, jdg.doorX, jdg.doorY) === 14;
        setMark(jdg.doorX, jdg.doorY, jOpen ? "/" : "+", jOpen ? "c-gate" : "c-lockeddoor");
      }
      var jSlain = state.slainBosses || [];
      for (var js = 0; js < jSlain.length; js++) setMark(jSlain[js].x, jSlain[js].y, "X", "c-hpbar-low");
      // living arc bosses mark their lair ("!") until slain, so the sigil
      // dungeons are findable without wandering the fog by chance
      var jDgsL = state.dungeons || [];
      for (var jdl = 0; jdl < jDgsL.length; jdl++) {
        if (!jDgsL[jdl].boss) continue;
        var jbm = null;
        for (var jbm2 = 0; jbm2 < state.monsters.length; jbm2++) {
          if (state.monsters[jbm2].type === jDgsL[jdl].boss) { jbm = state.monsters[jbm2]; break; }
        }
        if (jbm) setMark(jbm.x, jbm.y, "!", "c-points");
      }
      // your own tile: a bright "@" so "where am I" is instant on the map.
      // Set last, it overrides any waypoint on the same cell.
      setMark(state.player.x, state.player.y, "@", "c-player");
      for (var jy = 0; jy < DH; jy++) {
        var jsegs = [], jRunCls = null, jRunText = "";
        for (var jx = 0; jx < DW; jx++) {
          var jmk = mark[jy + "," + jx];
          var jcell;
          if (jmk) {
            jcell = { ch: jmk[0], cls: jmk[1] };
          } else {
            var jbx = jx << 1, jby = jy << 1, jshown = false;
            var jglyph = " ", jcls = "c-black";
            for (var joy = 0; joy < 2 && !jshown; joy++) {
              for (var jox = 0; jox < 2; jox++) {
                var jmx = jbx + jox, jmy = jby + joy;
                if (jmx >= MW || jmy >= MH) continue;
                if (!state.map.explored[RL.World.idx(jmx, jmy)]) continue;
                jglyph = RL.BIOMES[RL.World.biomeAt(state.map, jmx, jmy)].glyph;
                jcls = RL.BIOMES[RL.World.biomeAt(state.map, jmx, jmy)].cls;
                jshown = true; break;
              }
            }
            jcell = jshown ? { ch: jglyph, cls: jcls } : { ch: " ", cls: "c-black" };
          }
          if (jcell.cls === jRunCls) jRunText += jcell.ch;
          else {
            if (jRunCls !== null) jsegs.push([jRunText, jRunCls]);
            jRunCls = jcell.cls; jRunText = jcell.ch;
          }
        }
        if (jRunCls !== null) jsegs.push([jRunText, jRunCls]);
        J.push({ segs: jsegs });
      }
      // quest log: active quests with progress, plus a done tally
      var jAct = state.player.quests || [];
      var jDone = state.player.questsDone || [];
      if (jAct.length || jDone.length) {
        J.push({ t: "", c: "c-text" });
        J.push({ t: t("journal.quests"), c: "c-title2" });
        for (var jq = 0; jq < jAct.length; jq++) {
          var jqdef = null;
          for (var jqd = 0; jqd < state.quests.length; jqd++) {
            if (state.quests[jqd].qid === jAct[jq].qid) jqdef = state.quests[jqd];
          }
          if (!jqdef) continue;
          J.push({
            t: "  - " + RL.Game.questText(state, jqdef) + "  [" +
              RL.Game.questProgress(state, jqdef, jAct[jq]) + "/" + jqdef.n + "]",
            c: RL.Game.questComplete(state, jqdef, jAct[jq]) ? "c-points" : "c-text",
          });
        }
        J.push({ t: t("journal.questsdone", { n: jDone.length }), c: "c-dim" });
      }
      J.push({ t: "", c: "c-text" });
      J.push({ t: t("journal.legend"), c: "c-dim" });
      return J;
  } });

  UI.registerOverlay("achv", { lines: function (o, state, CW) {
      var A = [];
      var alist = RL.Achievements.list;
      for (var ai2 = 0; ai2 < alist.length; ai2++) {
        var adef = alist[ai2];
        var aun = !!RL.Achievements.unlocked[adef.id];
        // locked rows show how far you are: progress/goal, straight from the
        // achievement module's own progress()
        A.push({
          t: (aun ? "[x] " : "[ ] ") + t(adef.nameKey) +
            (aun ? "" : "  " + RL.Achievements.progressOf(state, adef.id) + "/" + adef.goal),
          c: aun ? "c-gold" : "c-dim",
        });
      }
      A.push({ t: "", c: "c-text" });
      A.push({
        t: t("achv.line", { n: RL.Achievements.count(), score: RL.Achievements.getScore() }),
        c: "c-gold",
      });
      A.push({ t: t("achv.close"), c: "c-dim" });
      return boxLines(t("achv.title"), A, CW, "c-border");
  } });

  UI.registerOverlay("menu", { lines: function (o, state, CW) {
      var M = [];
      M.push({ t: " 1. " + t("menu.save"), c: "c-equip" });
      var mInfo = RL.Save.info();
      if (mInfo && !mInfo.incompatible) {
        M.push({
          t: " 2. " + t("menu.load") + "  [" +
            t("load.save", {
              cls: t(RL.CLASSES[mInfo.cls].name), lv: mInfo.level,
              region: mInfo.region, turn: mInfo.turn,
            }) + "]",
          c: "c-equip",
        });
      } else {
        M.push({ t: " 2. " + t("menu.load") + "  [" + t("title.nosave") + "]", c: "c-dim" });
      }
      var mSoundOff = RL.Sound.muted();
      M.push({
        t: " 3. " + t("menu.sound") + ": " + (mSoundOff ? t("menu.off") : t("menu.on")),
        c: mSoundOff ? "c-dim" : "c-gold",
      });
      var mMusicOn = RL.Music.enabled();
      M.push({
        t: " 4. " + t("menu.music") + ": " + (mMusicOn ? t("menu.on") : t("menu.off")),
        c: mMusicOn ? "c-gold" : "c-dim",
      });
      M.push({ t: " 5. " + t("menu.journal"), c: "c-equip" });
      M.push({ t: " 6. " + t("menu.achv"), c: "c-equip" });
      M.push({ t: "", c: "c-text" });
      M.push({ t: t("menu.hint"), c: "c-dim" });
      return boxLines(t("menu.title"), M, CW, "c-border");
  } });

  UI.registerOverlay("confirm-load", { lines: function (o, state, CW) {
      var info = o.data.info;
      var L = [];
      L.push({ t: t("load.q"), c: "c-text" });
      L.push({ t: t("load.warn"), c: "c-dim" });
      L.push({ t: "", c: "c-text" });
      if (info) {
        L.push({ t: t("load.save", { cls: t(RL.CLASSES[info.cls].name), lv: info.level, region: info.region, turn: info.turn }), c: "c-gold" });
        L.push({ t: t("load.seed", { s: info.seed }), c: "c-gold" });
      }
      L.push({ t: "", c: "c-text" });
      L.push({ t: t("load.keys"), c: "c-dim" });
      return boxLines(t("load.title"), L, CW, "c-border");
  } });

  UI.registerOverlay("death", { lines: function (o, state, CW) {
      var p2 = state.player;
      var content = centerLines([
        "         .-\"\"\"\"\"-.         ",
        "        /  .    .  \\        ",
        "       |  (x)  (x)  |       ",
        "       |      <      |      ",
        "        \\   .---.   /       ",
        "         '-.......-'        ",
        "          |       |         ",
        "       ~~~ R.I.P. ~~~       ",
      ], CW, "c-death-art");
      content.push({ t: "", c: "c-text" });
      content.push({ t: t("death.line", { cls: t(RL.CLASSES[p2.cls].name), region: RL.Game.regionName(state) }), c: "c-death" });
      content.push({ t: t("death.stats", { lv: p2.level, k: p2.kills, g: p2.gold, t: state.turn }), c: "c-text" });
      content.push({
        t: t("achv.line", { n: RL.Achievements.count(), score: RL.Achievements.getScore() }),
        c: "c-gold",
      });
      content.push({ t: t("death.seed", { s: state.seed }), c: "c-dim" });
      content.push({ t: "", c: "c-text" });
      content.push({ t: t("death.enter"), c: "c-dim" });
      return boxLines(t("death.title"), content, CW, "c-border");
  } });

  UI.registerOverlay("victory", { lines: function (o, state, CW) {
      var p3 = state.player;
      var vcontent = centerLines([
        "     *    .       *    .        ",
        "        \\  |  /                ",
        "   *  -- ( * ) --  *           ",
        "        /  |  \\                ",
        "     *    '       *    .   *   ",
      ], CW, "c-amulet");
      vcontent.push({ t: "", c: "c-text" });
      vcontent.push({ t: t("victory.line"), c: "c-amulet" });
      vcontent.push({ t: t("victory.stats", { lv: p3.level, k: p3.kills, g: p3.gold, t: state.turn }), c: "c-text" });
      vcontent.push({
        t: t("achv.line", { n: RL.Achievements.count(), score: RL.Achievements.getScore() }),
        c: "c-gold",
      });
      vcontent.push({ t: "", c: "c-text" });
      vcontent.push({ t: t("victory.keep"), c: "c-dim" });
      vcontent.push({ t: t("victory.title2"), c: "c-dim" });
      return boxLines(t("victory.title"), vcontent, CW, "c-border");
  } });
})();