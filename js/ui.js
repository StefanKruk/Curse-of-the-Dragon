/* ui.js - all rendering: open-world map, ASCII panels, overlays, shops. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
  var World = RL.World;
  var UI = (RL.UI = {});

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

    // measure one character cell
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

    var availW = window.innerWidth - 24 - (STATS_CW + 4 + 2) * cw;
    var vw = Math.floor(availW / cw);
    vw = Math.max(41, Math.min(199, vw % 2 === 1 ? vw : vw - 1));
    var chromeRows = 1 /*topbar*/ + (CFG.LOG_SHOW + 2) /*log box*/ + 2 /*help*/ + 3 /*padding*/;
    var availH = window.innerHeight - chromeRows * chh;
    var vh = Math.floor(availH / chh);
    vh = Math.max(21, Math.min(45, vh % 2 === 1 ? vh : vh - 1));

    CFG.VIEW_W = vw;
    CFG.VIEW_H = vh;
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

  /* Convert a list of line descriptors to HTML.
     {t, c}            -> plain text line, colored
     {t, c, box, cw}   -> bordered line: "| text padded |"
     {segs: [[txt,cls],...]} -> multi-colored line (already includes borders) */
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

  /* Build a boxed set of lines. CW = inner content width. */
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
      var t = arr[i];
      out.push({ t: repeat(" ", Math.max(0, Math.floor((CW - t.length) / 2))) + t, c: cls });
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
      if (map.explored[World.idx(it.x, it.y)]) itemGrid[World.idx(it.x, it.y)] = it;
    }
    for (i = 0; i < state.npcs.length; i++) {
      var n = state.npcs[i];
      if (map.visible[World.idx(n.x, n.y)]) npcGrid[World.idx(n.x, n.y)] = n;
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
        } else if (map.explored[idx]) {
          var vis = !!map.visible[idx];
          if (vis && mobGrid[idx]) {
            var mob = mobGrid[idx];
            var def = RL.MONSTERS[mob.type];
            // aggroed foes flare bright red; elites stay pink; calm foes use hue
            if (mob.elite) cell = { ch: def.ch, cls: "c-elite" };
            else if (mob.aggro) cell = { ch: def.ch, cls: "c-mob-aggro" };
            else cell = { ch: def.ch, cls: "c-mob-" + def.hue };
          } else if (vis && npcGrid[idx]) {
            cell = NPC_GLYPH[npcGrid[idx].kind];
          } else if (itemGrid[idx]) {
            cell = itemGlyph(itemGrid[idx]);
            if (!vis) cell.cls += " c-dimtile";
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

    C.push({ t: cls.name + "   Level " + p.level, c: "c-player" });
    C.push({ segs: barSegs("XP", p.xp, need, 12, "c-xpbar") });
    C.push({ segs: barSegs("HP", p.hp, d.maxHp, 12, p.hp <= d.maxHp * 0.3 ? "c-hpbar-low" : "c-hpbar") });
    if (d.maxMana > 0) {
      C.push({ segs: barSegs("MP", p.mana, d.maxMana, 12, "c-mpbar") });
    } else {
      C.push({ t: "MP  [------------] n/a", c: "c-dim" });
    }
    C.push({ t: "", c: "c-text" });
    C.push({ segs: [["STR " + pad2(p.str), "c-stat"], ["   DEX " + pad2(p.dex), "c-stat"]] });
    C.push({ segs: [["INT " + pad2(p.int), "c-stat"], ["   VIT " + pad2(p.vit), "c-stat"]] });
    C.push(p.points > 0
      ? { t: "** Points: " + p.points + " - press T **", c: "c-points" }
      : { t: "Points: " + p.points, c: "c-dim" });
    C.push({ t: "", c: "c-text" });
    C.push({ t: ") " + (p.weapon ? p.weapon.name + " (" + p.weapon.dmg[0] + "-" + p.weapon.dmg[1] + ")" : "bare fists"), c: "c-equip" });
    C.push({ t: "[ " + (p.armor ? p.armor.name + " (" + p.armor.def + ")" : "no armor"), c: "c-equip" });
    C.push({ t: "Gold: " + p.gold + "   Inv: " + p.inv.length + " [I]", c: "c-gold" });
    C.push({ t: "Danger ring: " + ring + "/" + CFG.RING_MAX, c: ring >= 3 ? "c-hpbar-low" : "c-dim" });
    if (p.amuletTaken) C.push({ t: "* Star Amulet claimed *", c: "c-amulet" });

    el.stats.innerHTML = linesToHtml(boxLines(null, C, STATS_CW, "c-border"));
  };

  UI.renderTopbar = function (state) {
    var p = state.player;
    var cls = RL.CLASSES[p.cls];
    var ring = RL.Game.ringAt(state, p.x, p.y);
    var region = RL.Game.regionName(state);
    var bio = RL.BIOMES[World.biomeAt(state.map, p.x, p.y)];
    var segs = [
      ["== THE SEEDED DEEP ==   seed: " + state.seed + "   ", "c-topbar"],
      [region, bio.cls],
      ["   ring " + ring + "   turn " + state.turn + "   " + cls.name + " Lv" + p.level + " == ", "c-topbar"],
    ];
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
    el.log.innerHTML = linesToHtml(boxLines("LOG", content, CW, "c-border"));
  };

  UI.renderHelpbar = function (state) {
    var p = state.player;
    var cls = RL.CLASSES[p.cls];
    var lines = [];
    if (p.points > 0) {
      lines.push(span(esc(pad(">>> STAT POINTS READY - press T to train <<<", totalW)), "c-points"));
    }
    var spells = "";
    if (cls.spells.length > 0) {
      spells = "  [q] " + RL.SPELLS[cls.spells[0]].name;
      if (cls.spells[1]) spells += "  [e] " + RL.SPELLS[cls.spells[1]].name;
    }
    var help = " [WASD/arrows/hjkl] move+attack  [.] wait" + spells +
      "  bump NPCs to trade  [i] inventory  [t] train  [S] save  [L] load  [?] help ";
    lines.push(span(esc(pad(help, totalW)), "c-help"));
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
    var CW = 58;
    var lines;

    if (o.name === "inventory") {
      var C = [];
      var inv = state.player.inv;
      if (inv.length === 0) {
        C.push({ t: "Your pack is empty.", c: "c-dim" });
        C.push({ t: "Walk over items to pick them up.", c: "c-dim" });
      }
      for (var i = 0; i < inv.length; i++) {
        var it = inv[i];
        var label = (i + 1) + ". " + it.name;
        var extra = "";
        if (it.kind === "weapon") {
          extra = " (" + it.dmg[0] + "-" + it.dmg[1] + ")";
          if (state.player.weapon) extra += "  [now: " + state.player.weapon.dmg[0] + "-" + state.player.weapon.dmg[1] + "]";
        } else if (it.kind === "armor") {
          extra = " (def " + it.def + ")";
          if (state.player.armor) extra += "  [now: " + state.player.armor.def + "]";
        }
        extra += "   ~" + RL.Game.sellPrice(it) + "g";
        var col = (it.kind === "weapon" || it.kind === "armor") ? "c-equip"
          : it.kind === "potion" ? (it.ptype === "heal" ? "c-heal" : it.ptype === "mana" ? "c-mana" : "c-boon")
          : "c-scroll";
        C.push({ t: label + extra, c: col });
      }
      C.push({ t: "", c: "c-text" });
      C.push({ t: "Press a number to use / equip.", c: "c-dim" });
      C.push({ t: "[Esc] or [i] to close", c: "c-dim" });
      lines = boxLines("INVENTORY", C, CW, "c-border");
    }

    else if (o.name === "train") {
      var p = state.player;
      var T = [];
      T.push({ t: "Unspent stat points: " + p.points, c: p.points > 0 ? "c-points" : "c-dim" });
      T.push({ t: "", c: "c-text" });
      for (var s = 0; s < RL.Game.STATS.length; s++) {
        var st = RL.Game.STATS[s];
        T.push({
          t: " " + (s + 1) + ". " + pad(RL.Game.STAT_NAMES[st], 15) + pad2(p[st]) + "    " + RL.Game.STAT_DESC[st],
          c: "c-stat",
        });
      }
      T.push({ t: "", c: "c-text" });
      T.push({ t: "Press 1-4 to spend a point.", c: "c-dim" });
      T.push({ t: "[Esc] or [t] to close", c: "c-dim" });
      lines = boxLines("TRAINING", T, CW, "c-border");
    }

    else if (o.name === "shop") {
      var shop = o.data.shop;
      var town = state.map.towns[shop.town];
      var shopTitle = { merchant: "MERCHANT", smith: "BLACKSMITH", wizard: "WIZARD" }[shop.kind];
      var S = [];
      S.push({ segs: [["Your purse: ", "c-dim"], [state.player.gold + " gold", "c-gold"]] });
      S.push({ t: "", c: "c-text" });
      if (!o.data.sell) {
        if (shop.stock.length === 0) S.push({ t: "Sold out. Check back never - this is a one-life world.", c: "c-dim" });
        for (var b = 0; b < shop.stock.length; b++) {
          var w = shop.stock[b];
          var afford = state.player.gold >= w.price;
          S.push({
            t: " " + (b + 1) + ". " + pad(w.name, 34) + pad(String(w.price), 5) + " g",
            c: afford ? "c-gold" : "c-dim",
          });
        }
        S.push({ t: "", c: "c-text" });
        S.push({ t: "[number] buy    [v] sell items    [Esc] leave", c: "c-dim" });
      } else {
        var inv2 = state.player.inv;
        if (inv2.length === 0) S.push({ t: "You have nothing to sell.", c: "c-dim" });
        for (var v2 = 0; v2 < inv2.length; v2++) {
          S.push({
            t: " " + (v2 + 1) + ". " + pad(inv2[v2].name, 34) + pad(String(RL.Game.sellPrice(inv2[v2])), 5) + " g",
            c: "c-heal",
          });
        }
        S.push({ t: "", c: "c-text" });
        S.push({ t: "[number] sell    [v] back to wares    [Esc] leave", c: "c-dim" });
      }
      lines = boxLines(shopTitle + " - " + town.name, S, CW, "c-border");
    }

    else if (o.name === "inn") {
      var npc = o.data.npc;
      var town2 = state.map.towns[npc.town];
      var cost = 10 + state.player.level * 4 + RL.Game.ringAt(state, state.player.x, state.player.y) * 4;
      var I = [];
      I.push({ t: "The " + town2.name + " Inn", c: "c-npc-inn" });
      I.push({ t: "", c: "c-text" });
      I.push({ t: "\"Warm bed, hot stew, no questions.\"", c: "c-dim" });
      I.push({ t: "", c: "c-text" });
      I.push({ t: " [1] Rest here - " + cost + " gold (full heal)", c: state.player.gold >= cost ? "c-gold" : "c-dim" });
      I.push({ t: " [Esc] leave", c: "c-dim" });
      lines = boxLines("THE INN", I, CW, "c-border");
    }

    else if (o.name === "help") {
      var H = [
        { t: "GOAL", c: "c-title2" },
        { t: "Roam a seeded open world of biomes, towns and danger rings.", c: "c-text" },
        { t: "Reach the Star Shrine in the far lands and claim the (*) amulet.", c: "c-text" },
        { t: "", c: "c-text" },
        { t: "CONTROLS", c: "c-title2" },
        { t: "Move/attack: arrows, WASD, or hjkl/yubn (8 dirs)", c: "c-text" },
        { t: "Bump a monster to attack. [.] or [space] wait.", c: "c-text" },
        { t: "Bump an NPC to talk / trade. Shops: numbers buy,", c: "c-text" },
        { t: "[v] toggles the sell view. The inn heals you for gold.", c: "c-text" },
        { t: "[i] inventory (numbers use/equip)    [t] train stats", c: "c-text" },
        { t: "[S] save    [L] load    [?] this help", c: "c-text" },
        { t: "", c: "c-text" },
        { t: "WORLD", c: "c-title2" },
        { t: "~ water    : sand    , grass    Y forest    ^ hills", c: "c-text" },
        { t: "A mountains    = swamp    . road    purple . shrine", c: "c-text" },
        { t: "Water and mountains block. Danger rings scale monsters:", c: "c-text" },
        { t: "the further from home, the meaner the wilds.", c: "c-text" },
        { t: "Towns are sanctuaries - monsters won't follow you in.", c: "c-text" },
        { t: "", c: "c-text" },
        { t: "SYMBOLS", c: "c-title2" },
        { t: "@ you    $ gold    ! potion    ? scroll    ) weapon", c: "c-text" },
        { t: "[ armor    * amulet    + door", c: "c-text" },
        { t: "Houses ring every town: tavern, shop, smithy, tower,", c: "c-text" },
        { t: "and cottages. Walk in through the + door; shopkeepers", c: "c-text" },
        { t: "keep their trades inside.", c: "c-text" },
        { t: "M merchant    B blacksmith    W wizard    I innkeeper", c: "c-text" },
        { t: "v villager    r rat    b bat    k kobold    g goblin", c: "c-text" },
        { t: "c cultist    w warg    o orc    s skeleton    z zombie", c: "c-text" },
        { t: "S serpent    G ghoul    O ogre    n necromancer", c: "c-text" },
        { t: "T troll    D drake    V vampire    X Bonelord", c: "c-text" },
        { t: "K Voidmaw    & Tomb Guardian    (bright = elite)", c: "c-text" },
        { t: "", c: "c-text" },
        { t: "FOES & FRIENDS", c: "c-title2" },
        { t: "Foes carry a red aura, friends a green one, you gold.", c: "c-text" },
        { t: "A monster that notices you flares bright red.", c: "c-text" },
        { t: "", c: "c-text" },
        { t: "Same seed, same world. S saves (autosaves every 30 turns).", c: "c-text" },
        { t: "", c: "c-text" },
        { t: "[Esc] or [?] to close", c: "c-dim" },
      ];
      lines = boxLines("HOW TO PLAY", H, CW, "c-border");
    }

    else if (o.name === "confirm-load") {
      var info = o.data.info;
      var L = [];
      L.push({ t: "Load the saved run?", c: "c-text" });
      L.push({ t: "Unsaved progress in the current run will be lost.", c: "c-dim" });
      L.push({ t: "", c: "c-text" });
      if (info) {
        L.push({ t: "Save:  " + RL.CLASSES[info.cls].name + " Lv" + info.level + ", " + info.region + ", turn " + info.turn, c: "c-gold" });
        L.push({ t: "Seed:  " + info.seed, c: "c-gold" });
      }
      L.push({ t: "", c: "c-text" });
      L.push({ t: "[Y] load      [Esc] cancel", c: "c-dim" });
      lines = boxLines("LOAD SAVE", L, CW, "c-border");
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
      content.push({ t: "The " + RL.CLASSES[p2.cls].name + " fell in " + RL.Game.regionName(state) + ".", c: "c-death" });
      content.push({ t: "Level " + p2.level + "    Kills " + p2.kills + "    Gold " + p2.gold + "    Turns " + state.turn, c: "c-text" });
      content.push({ t: "Seed: " + state.seed, c: "c-dim" });
      content.push({ t: "", c: "c-text" });
      content.push({ t: "[Enter] back to title", c: "c-dim" });
      lines = boxLines("GAME OVER", content, CW, "c-border");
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
      vcontent.push({ t: "You claimed the Star Amulet and survived!", c: "c-amulet" });
      vcontent.push({ t: "Level " + p3.level + "    Kills " + p3.kills + "    Gold " + p3.gold + "    Turns " + state.turn, c: "c-text" });
      vcontent.push({ t: "", c: "c-text" });
      vcontent.push({ t: "[Enter] keep roaming (endless mode)", c: "c-dim" });
      vcontent.push({ t: "[Esc] back to title (run stays saved)", c: "c-dim" });
      lines = boxLines("VICTORY!", vcontent, CW, "c-border");
    }

    el.overlayContent.innerHTML = linesToHtml(lines);
  };
})();