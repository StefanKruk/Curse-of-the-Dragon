/* game/core.js - Game-logic internals shared by the other game files: state
     hydration, Game.newGame, entity accessors and monster factories.
   The data-object classes and the schema live in js/model.js; shared
   primitives live on RL.G (set by model.js) - this file aliases what it needs
   at load. Cross-file calls to later-loaded files go through RL.Game at call
   time. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
  var World = RL.World;
  var Game = (RL.Game = RL.Game || {});
  var G = (RL.G = RL.G || {});
  var M = RL.Model;

  var cheb = G.cheb;
  var phaseOf = M.phaseOf, weatherOf = M.weatherOf;
  var ringAtOf = M.ringAtOf, inTownOf = M.inTownOf;
  var GameState = M.GameState, PlayerState = M.PlayerState;

  Game.STATS = ["str", "dex", "int", "vit"];
  Game.STAT_NAMES = { str: "Strength", dex: "Dexterity", int: "Intelligence", vit: "Vitality" };
  Game.STAT_DESC = {
    str: "melee damage",
    dex: "hit, crit, dodge",
    int: "max mana, spell power",
    vit: "max HP, regen",
  };

  // ---------------------------------------------------------------- logging
  Game.log = function (state, text, cls) {
    // the state object owns its log; the wrapper keeps every call site stable
    if (state.log) { state.log(text, cls); return; }
    state.msgs.push({ t: text, c: cls || "info" });
    if (state.msgs.length > CFG.LOG_MAX) {
      state.msgs.splice(0, state.msgs.length - CFG.LOG_MAX);
    }
  };

  /* Rebuild a state from a save payload (save.js decodes the fog and runs
     migratePlayer first). Puzzles and the quest pool regenerate from the
     seed; opened doors are re-applied to the regenerated terrain. */
  function hydrateState(data, explored, nodes, nextId, gen) {
    if (!gen) gen = World.generate(data.seed);
    var st = new GameState(data.seed, data.player.cls, gen);
    st.turn = data.turn;
    st.nextId = nextId;
    st.rng = RL.sfc32(data.rng.a, data.rng.b, data.rng.c, data.rng.d);
    st.player = data.player;
    st.map.explored = explored;
    st.monsters = data.monsters || [];
    st.items = data.items || [];
    st.npcs = data.npcs || [];
    st.shops = data.shops || [];
    st.nodes = nodes;
    st.openedDoors = data.openedDoors || [];
    st.hunterSpawned = data.hunterSpawned || false;
    st.lastPhase = data.lastPhase || 0;
    st.slainBosses = data.slainBosses || [];
    for (var oi = 0; oi < st.openedDoors.length; oi++) {
      var od = st.dungeons[st.openedDoors[oi]];
      if (!od) continue;
      var oIdx = World.idx(od.doorX, od.doorY);
      st.map.biome[oIdx] = 14;
      st.map.pass[oIdx] = 1;
    }
    Game.assignQuests(st);
    World.computeFov(st.map, st.player.x, st.player.y);
    return st;
  }

  // ---------------------------------------------------------------- new game
  Game.newGame = function (seedStr, clsKey) {
    var state = new GameState(seedStr, clsKey);
    Game.populateWorld(state);
    Game.assignQuests(state);
    // always start at the city gate, not the middle of the square
    var gate = Game.findGate(state, state.map.towns[0]);
    if (gate) {
      state.player.x = gate.x;
      state.player.y = gate.y;
      RL.World.computeFov(state.map, gate.x, gate.y);
    }
    var d = Game.derived(state);
    state.player.hp = d.maxHp;
    state.player.mana = d.maxMana;
    Game.log(state, RL.t("log.welcome", { cls: RL.t(RL.CLASSES[clsKey].name), seed: state.seed }), "lvl");
    Game.log(state, RL.t("log.townstand", { town: state.map.towns[0].name }), "info");
    Game.log(state, RL.t("log.amuletgoal"), "info");
    return state;
  };

  Game.phase = function (state) { return phaseOf(state.turn); };
  Game.isNight = function (state) { return phaseOf(state.turn) === 3; };
  Game.weather = function (state) { return weatherOf(state.turn); };
  Game.ringAt = function (state, x, y) { return ringAtOf(state, x, y); };
  Game.inTown = function (state, x, y) { return inTownOf(state, x, y); };

  function occupied(state, x, y) {
    var p = state.player;
    if (p.x === x && p.y === y) return true;
    var i;
    for (i = 0; i < state.monsters.length; i++) {
      if (state.monsters[i].x === x && state.monsters[i].y === y) return true;
    }
    for (i = 0; i < state.items.length; i++) {
      if (state.items[i].x === x && state.items[i].y === y) return true;
    }
    for (i = 0; i < state.npcs.length; i++) {
      if (state.npcs[i].x === x && state.npcs[i].y === y) return true;
    }
    return false;
  }

  function randomWildTile(state, rng, minTownDist) {
    for (var tries = 0; tries < 500; tries++) {
      var x = rng.range(2, CFG.MAP_W - 3);
      var y = rng.range(2, CFG.MAP_H - 3);
      if (!World.passAt(state.map, x, y)) continue;
      if (minTownDist) {
        var near = false;
        var towns = state.map.towns;
        for (var i = 0; i < towns.length; i++) {
          if (cheb(x, y, towns[i].x, towns[i].y) < minTownDist) { near = true; break; }
        }
        if (near) continue;
      }
      // the shrine precinct belongs to the guardian and the amulet
      if (state.map.shrine && cheb(x, y, state.map.shrine.x, state.map.shrine.y) <= 6) continue;
      if (occupied(state, x, y)) continue;
      return { x: x, y: y };
    }
    return null;
  }

  function scaleMonster(def, tier, elite) {
    var hp = Math.round(def.hp * (1 + 0.22 * tier));
    var dmg = [def.dmg[0] + tier, def.dmg[1] + Math.floor(tier * 1.4)];
    var xp = Math.round(def.xp * (1 + 0.18 * tier));
    if (elite) {
      hp = Math.round(hp * 1.7);
      dmg = [Math.round(dmg[0] * 1.3), Math.round(dmg[1] * 1.3)];
      xp = Math.round(xp * 2.2);
    }
    return { hp: hp, dmg: dmg, xp: xp };
  }
  Game.scaleMonster = scaleMonster;

  function makeMonster(state, rng, typeKey, x, y, tier, elite) {
    var def = RL.MONSTERS[typeKey];
    var s = scaleMonster(def, tier, elite);
    var m = {
      id: state.nextId++, type: typeKey, x: x, y: y,
      hp: s.hp, maxHp: s.hp, dmg: s.dmg, xp: s.xp,
      evd: def.evd, aggro: false, phase: rng.int(2),
      elite: !!elite,
      hunter: !!def.hunter,
    };
    state.monsters.push(m);
    return m;
  }

  function eligibleTypes(tier) {
    var out = [];
    for (var k in RL.MONSTERS) {
      var m = RL.MONSTERS[k];
      if (m.minTier <= tier && !m.boss) out.push(k);
    }
    return out;
  }

  function monsterAt(state, x, y) {
    for (var i = 0; i < state.monsters.length; i++) {
      var m = state.monsters[i];
      if (m.hp > 0 && m.x === x && m.y === y) return m;
    }
    return null;
  }
  Game.monsterAt = monsterAt;

  function npcAt(state, x, y) {
    for (var i = 0; i < state.npcs.length; i++) {
      if (state.npcs[i].x === x && state.npcs[i].y === y) return state.npcs[i];
    }
    return null;
  }
  Game.npcAt = npcAt;

  function buildingAt(state, x, y) {
    var bs = state.map.buildings || [];
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return b;
    }
    return null;
  }

  function dropItem(state, item, x, y) {
    var copy = {};
    for (var k in item) copy[k] = item[k];
    delete copy.price;
    if (item.dmg) copy.dmg = item.dmg.slice();
    copy.id = state.nextId++;
    copy.x = x; copy.y = y;
    state.items.push(copy);
  }


  /* Dragon sigils carried in the pack (the shrine seal counts these). */
  Game.countSigils = function (state) {
    var n = 0;
    for (var i = 0; i < state.player.inv.length; i++) {
      if (state.player.inv[i].kind === "sigil") n++;
    }
    return n;
  };
  // ---- shared internals for the other game files ----
  // (primitives clamp/cheb/DIRS8/sfx come from js/model.js via RL.G)
  G.occupied = occupied; G.npcAt = npcAt; G.monsterAt = monsterAt;
  G.buildingAt = buildingAt; G.randomWildTile = randomWildTile;
  G.scaleMonster = scaleMonster; G.makeMonster = makeMonster;
  G.eligibleTypes = eligibleTypes; G.dropItem = dropItem;
  Game.scaleMonster = scaleMonster;
  Game.State = GameState;           // exposed for tests and introspection
  Game.PlayerState = PlayerState;
  Game.stateFromSave = hydrateState; // save.js rebuilds states through this
})();
