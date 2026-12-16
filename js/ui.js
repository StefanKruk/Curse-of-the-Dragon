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
    C.push({ t: t("st.ring", { r: ring, max: CFG.RING_MAX }), c: ring >= 3 ? "c-hpbar-low" : "c-dim" });
    // persistent audio state, so the M/X toggles are always verifiable
    var soundOn = !RL.Sound.muted();
    C.push({
      t: "[m] " + t("st.sound") + ": " + (soundOn ? t("menu.on") : t("menu.off")),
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
    // audio state rides in the top bar: always visible, never clipped.
    // Placed before seg3 so narrow-window truncation cuts ring/turn first.
    var soundOn = !RL.Sound.muted();
    var musicOn = RL.Music.enabled();
    var audioSound = "[m] " + (soundOn ? t("menu.on") : t("menu.off"));
    var audioMusic = "[x] " + (musicOn ? t("menu.on") : t("menu.off"));
    var plain = seg1 + region + "   " + audioSound + "   " + audioMusic + seg3;
    var segs;
    if (plain.length <= totalW) {
      segs = [
        [seg1, "c-topbar"],
        [region, bio.cls],
        ["   " + audioSound, soundOn ? "c-gold" : "c-dim"],
        ["   " + audioMusic, musicOn ? "c-gold" : "c-dim"],
        [seg3, "c-topbar"],
      ];
    } else {
      // narrow window: drop the region coloring and truncate the whole line
      segs = [[trunc(plain, totalW), "c-topbar"]];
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
    if (RL.Sound && RL.Sound.muted()) {
      lines.push(span(esc(pad(trunc(t("bar.muted"), totalW), totalW)), "c-dim"));
    }
    if (RL.Music && !RL.Music.enabled()) {
      lines.push(span(esc(pad(trunc(t("bar.musicoff"), totalW), totalW)), "c-dim"));
    }
    el.helpbar.innerHTML = lines.join("\n");
  };

  UI.renderAll = function (state) {
    UI.state = state;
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

  UI.renderOverlay = function () {
    var o = UI.overlay;
    if (!o) return;
    var state = UI.state;
    // the menu, workbench and enchanting table carry long info lines: wider box
    var wideBox = o.name === "menu" ||
      (o.name === "shop" && (o.data.mode === "upgrade" || o.data.mode === "enchant"));
    var CW = wideBox ? 70 : 58;
    var lines;

    if (o.name === "inventory") {
      var C = [];
      var inv = state.player.inv;
      if (inv.length === 0) {
        C.push({ t: t("inv.empty"), c: "c-dim" });
        C.push({ t: t("inv.empty2"), c: "c-dim" });
      }
      for (var i = 0; i < inv.length; i++) {
        var it = inv[i];
        var label = (i + 1) + ". " + itemName(it) +
          ((it.count || 1) > 1 ? " ×" + it.count : "") + slotTag(it) + enchTag(it);
        var extra = "";
        var itPlus = it.plus || 0;
        if (it.kind === "weapon") {
          extra = " (" + (it.dmg[0] + itPlus) + "-" + (it.dmg[1] + itPlus) + " " + t("shop.dmg") + ")";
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
        var col = (it.kind === "weapon" || it.kind === "armor" || it.kind === "gear") ? "c-equip"
          : it.kind === "material" ? "c-stat"
          : it.kind === "potion" ? (it.ptype === "heal" ? "c-heal" : it.ptype === "mana" ? "c-mana" : "c-boon")
          : "c-scroll";
        if (i === (o.data.cursor || 0)) {
          C.push({ segs: [["> ", "c-points"], [label + extra, "c-points"]] });
        } else {
          C.push({ t: label + extra, c: col });
        }
      }
      C.push({ t: "", c: "c-text" });
      C.push({ t: t("inv.hint"), c: "c-dim" });
      C.push({ t: t("inv.close"), c: "c-dim" });
      lines = boxLines(t("inv.title"), C, CW, "c-border");
    }

    else if (o.name === "train") {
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
      lines = boxLines(t("train.title"), T, CW, "c-border");
    }

    else if (o.name === "gear") {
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
            [sd.icon + " " + worn.name + " (" + statTxt + ")", "c-equip"],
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
      lines = boxLines(t("gear.title"), G, CW, "c-border");
    }

    else if (o.name === "shop") {
      var shop = o.data.shop;
      var town = state.map.towns[shop.town];
      var shopTitle = t("shop." + shop.kind);
      var S = [];
      S.push({ segs: [[t("shop.purse", { g: state.player.gold }), "c-gold"]] });
      S.push({ t: "", c: "c-text" });
      if (o.data.mode === "enchant") {
        shopTitle = t("shop.enchant");
        var enchList = RL.Game.enchantable(state);
        if (enchList.length === 0) S.push({ t: t("inv.empty"), c: "c-dim" });
        var enchShown = Math.min(enchList.length, 9);
        var enchCanPay = state.player.gold >= CFG.ENCH_GOLD &&
          RL.Game.countMat(state, "dust") >= CFG.ENCH_DUST;
        for (var en = 0; en < enchShown; en++) {
          var eent = enchList[en];
          S.push({
            t: " " + (en + 1) + ". " + eent.item.name + " [" + t(eent.label) + "]   " +
              CFG.ENCH_GOLD + "g + " + CFG.ENCH_DUST + "× " + RL.t(RL.MATERIALS.dust.nameKey),
            c: enchCanPay ? "c-mana" : "c-dim",
          });
        }
        if (enchList.length > enchShown) {
          S.push({ t: t("shop.moreitems", { n: enchList.length - enchShown }), c: "c-dim" });
        }
        S.push({ t: "", c: "c-text" });
        S.push({ t: t("shop.enchanthint"), c: "c-dim" });
      } else if (o.data.mode === "upgrade") {
        shopTitle = t("shop.upgrade");
        var upList = RL.Game.upgradable(state);
        if (upList.length === 0) S.push({ t: t("inv.empty"), c: "c-dim" });
        // only the first 9 entries are selectable (number keys 1-9)
        var upShown = Math.min(upList.length, 9);
        for (var u = 0; u < upShown; u++) {
          var ent = upList[u];
          var eIt = ent.item;
          var ePlus = eIt.plus || 0;
          if (ePlus >= CFG.UPGRADE_MAX) {
            S.push({ t: " " + (u + 1) + ". " + eIt.name + " +" + ePlus + "  [MAX]", c: "c-dim" });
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
            t: " " + (u + 1) + ". " + eIt.name + enchTag(eIt) + " [" + t(ent.label) + "] " + gain +
              "   " + eCost.mats + "× " + RL.t(RL.MATERIALS[eCost.mat].nameKey) + ", " + eCost.gold + "g",
            c: canDo ? "c-gold" : "c-dim",
          });
        }
        if (upList.length > upShown) {
          S.push({ t: t("shop.moreitems", { n: upList.length - upShown }), c: "c-dim" });
        }
        S.push({ t: "", c: "c-text" });
        S.push({ t: t("shop.upgradehint"), c: "c-dim" });
      } else if (o.data.mode === "sell") {
        var inv2 = state.player.inv;
        if (inv2.length === 0) S.push({ t: t("shop.nosell"), c: "c-dim" });
        for (var v2 = 0; v2 < inv2.length; v2++) {
          S.push({
            t: " " + (v2 + 1) + ". " + itemName(inv2[v2]) +
              ((inv2[v2].count || 1) > 1 ? " ×" + inv2[v2].count : "") + slotTag(inv2[v2]) +
              "   ~" + RL.Game.sellPrice(inv2[v2]) + "g",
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
          if (w.kind === "weapon") stat = " (" + w.dmg[0] + "-" + w.dmg[1] + " " + t("shop.dmg") + ")";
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
          S.push({ t: " " + (b + 1) + ". " + itemName(w) + slotTag(w) + stat + cmp + "   " + w.price + "g", c: afford ? col2 : "c-dim" });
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
      lines = boxLines(shopTitle + " - " + town.name, S, CW, "c-border");
    }

    else if (o.name === "inn") {
      var npc = o.data.npc;
      var town2 = state.map.towns[npc.town];
      var cost = 10 + state.player.level * 4 + RL.Game.ringAt(state, state.player.x, state.player.y) * 4;
      var I = [];
      I.push({ t: t("inn.name", { town: town2.name }), c: "c-npc-inn" });
      I.push({ t: "", c: "c-text" });
      I.push({ t: t("inn.quote"), c: "c-dim" });
      I.push({ t: "", c: "c-text" });
      I.push({ t: t("inn.rest", { c: cost }), c: state.player.gold >= cost ? "c-gold" : "c-dim" });
      I.push({ t: t("inn.leave"), c: "c-dim" });
      lines = boxLines(t("shop.inn"), I, CW, "c-border");
    }

    else if (o.name === "help") {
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
      lines = boxLines(t("help.title"), H, CW, "c-border");
    }

    else if (o.name === "menu") {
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
      M.push({ t: "", c: "c-text" });
      M.push({ t: t("menu.hint"), c: "c-dim" });
      lines = boxLines(t("menu.title"), M, CW, "c-border");
    }

    else if (o.name === "confirm-load") {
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
      lines = boxLines(t("load.title"), L, CW, "c-border");
    }

    else if (o.name === "death") {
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
      content.push({ t: t("death.seed", { s: state.seed }), c: "c-dim" });
      content.push({ t: "", c: "c-text" });
      content.push({ t: t("death.enter"), c: "c-dim" });
      lines = boxLines(t("death.title"), content, CW, "c-border");
    }

    else if (o.name === "victory") {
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
      vcontent.push({ t: "", c: "c-text" });
      vcontent.push({ t: t("victory.keep"), c: "c-dim" });
      vcontent.push({ t: t("victory.title2"), c: "c-dim" });
      lines = boxLines(t("victory.title"), vcontent, CW, "c-border");
    }

    el.overlayContent.innerHTML = linesToHtml(lines);
  };
})();