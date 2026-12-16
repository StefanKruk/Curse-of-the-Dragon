/* ui.js - all rendering: map viewport, ASCII panels, overlays. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
  var UI = (RL.UI = {});

  UI.overlay = null; // {name, data} or null
  UI.state = null;

  var el = {};
  var STATS_CW = 32; // stats box inner width
  var TOTAL_W = CFG.VIEW_W + 2 + STATS_CW + 4; // map + gap + stats box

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
  function floorDecor(x, y, depth) {
    var h = (Math.imul(x + 1, 2654435761) ^ Math.imul(y + 1, 40503) ^ Math.imul(depth, 97)) >>> 0;
    return h % 100 < 14 ? "," : ".";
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

  UI.renderMap = function (state) {
    var p = state.player, map = state.map;
    var ox = clamp(p.x - (CFG.VIEW_W >> 1), 0, CFG.MAP_W - CFG.VIEW_W);
    var oy = clamp(p.y - (CFG.VIEW_H >> 1), 0, CFG.MAP_H - CFG.VIEW_H);

    var mobGrid = {}, itemGrid = {};
    var i;
    for (i = 0; i < state.monsters.length; i++) {
      var m = state.monsters[i];
      if (m.hp > 0 && map.visible[RL.idx(m.x, m.y)]) mobGrid[RL.idx(m.x, m.y)] = m;
    }
    for (i = 0; i < state.items.length; i++) {
      var it = state.items[i];
      if (map.explored[RL.idx(it.x, it.y)]) itemGrid[RL.idx(it.x, it.y)] = it;
    }

    var rows = [];
    for (var vy = 0; vy < CFG.VIEW_H; vy++) {
      var y = oy + vy;
      var html = "", runCls = null, runText = "";
      for (var vx = 0; vx < CFG.VIEW_W; vx++) {
        var x = ox + vx;
        var idx = RL.idx(x, y);
        var cell = { ch: " ", cls: "c-black" };

        if (x === p.x && y === p.y) {
          cell = { ch: "@", cls: "c-player" };
        } else if (map.explored[idx]) {
          var vis = !!map.visible[idx];
          if (vis && mobGrid[idx]) {
            var def = RL.MONSTERS[mobGrid[idx].type];
            cell = { ch: def.ch, cls: "c-mob-" + def.hue };
          } else if (itemGrid[idx]) {
            cell = itemGlyph(itemGrid[idx]);
            if (!vis) cell.cls += " c-remembered";
          } else if (map.stairs.x === x && map.stairs.y === y) {
            cell = { ch: ">", cls: vis ? "c-stairs" : "c-stairs-dim" };
          } else if (map.walls[idx] === RL.WALL) {
            cell = { ch: "#", cls: vis ? "c-wall" : "c-wall-dim" };
          } else {
            cell = { ch: floorDecor(x, y, state.depth), cls: vis ? "c-floor" : "c-floor-dim" };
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
    if (p.amuletTaken) C.push({ t: "* Star Amulet claimed *", c: "c-amulet" });

    el.stats.innerHTML = linesToHtml(boxLines(null, C, STATS_CW, "c-border"));
  };

  UI.renderTopbar = function (state) {
    var p = state.player;
    var cls = RL.CLASSES[p.cls];
    var t = "== THE SEEDED DEEP ==   seed: " + state.seed +
      "   depth: " + state.depth + (state.depth === CFG.AMULET_DEPTH ? " (amulet!)" : "") +
      "   turn: " + state.turn + "   " + cls.name + " Lv" + p.level + " == ";
    el.topbar.innerHTML = span(esc(pad(t, TOTAL_W)), "c-topbar");
  };

  UI.renderLog = function (state) {
    var CW = TOTAL_W - 4;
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
      lines.push(span(esc(pad(">>> STAT POINTS READY - press T to train <<<", TOTAL_W)), "c-points"));
    }
    var spells = "";
    if (cls.spells.length > 0) {
      spells = "  [q] " + RL.SPELLS[cls.spells[0]].name;
      if (cls.spells[1]) spells += "  [e] " + RL.SPELLS[cls.spells[1]].name;
    }
    var help = " [WASD/arrows/hjkl] move+attack  [.] wait  [>] descend" + spells +
      "  [i] inventory  [t] train  [S] save  [L] load  [?] help ";
    lines.push(span(esc(pad(help, TOTAL_W)), "c-help"));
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

    else if (o.name === "help") {
      var H = [
        { t: "GOAL", c: "c-title2" },
        { t: "Descend 10 depths and claim the Star Amulet (*).", c: "c-text" },
        { t: "Then keep delving forever, if you dare.", c: "c-text" },
        { t: "", c: "c-text" },
        { t: "CONTROLS", c: "c-title2" },
        { t: "Move/attack: arrows, WASD, or hjkl/yubn (8 dirs)", c: "c-text" },
        { t: "Bump into a monster to attack. [.] or [space] wait.", c: "c-text" },
        { t: "Stand on > and press > to descend.", c: "c-text" },
        { t: "[i] inventory (numbers use/equip)    [t] train stats", c: "c-text" },
        { t: "[S] save    [L] load    [?] this help", c: "c-text" },
        { t: "", c: "c-text" },
        { t: "SYMBOLS", c: "c-title2" },
        { t: "@ you    > stairs    $ gold    ! potion    ? scroll", c: "c-text" },
        { t: ") weapon    [ armor    * amulet", c: "c-text" },
        { t: "r rat   k kobold   g goblin   b bat    c cultist", c: "c-text" },
        { t: "w warg   o orc    s skeleton   z zombie   S serpent", c: "c-text" },
        { t: "G ghoul   O ogre   n necromancer   T troll   D drake", c: "c-text" },
        { t: "V vampire   & Tomb Guardian", c: "c-text" },
        { t: "", c: "c-text" },
        { t: "The world is generated from the seed: same seed,", c: "c-text" },
        { t: "same dungeon. S saves (also autosaves every 30 turns).", c: "c-text" },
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
        L.push({ t: "Save:  " + RL.CLASSES[info.cls].name + " Lv" + info.level + ", depth " + info.depth + ", turn " + info.turn, c: "c-gold" });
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
      content.push({ t: "The " + RL.CLASSES[p2.cls].name + " fell on depth " + state.depth + ".", c: "c-death" });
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
      vcontent.push({ t: "[Enter] keep delving (endless mode)", c: "c-dim" });
      vcontent.push({ t: "[Esc] back to title (run stays saved)", c: "c-dim" });
      lines = boxLines("VICTORY!", vcontent, CW, "c-border");
    }

    el.overlayContent.innerHTML = linesToHtml(lines);
  };
})();