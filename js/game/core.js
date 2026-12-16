/* game/core.js - Shared primitives (clamp/cheb/sfx), the state objects (PlayerState,
     MapState, GameState with their prototype behavior), state hydration and
     Game.newGame, plus the entity accessors every other file needs.
   Part of the DOM-free rule core. Shared primitives and accessors live
   in js/game/core.js (RL.G); this file aliases what it needs at load.
   Cross-file calls to later-loaded files go through RL.Game at call time. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
  var World = RL.World;
  var Game = (RL.Game = RL.Game || {});
  var G = (RL.G = RL.G || {});

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function cheb(x1, y1, x2, y2) { return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)); }

  Game.STATS = ["str", "dex", "int", "vit"];
  Game.STAT_NAMES = { str: "Strength", dex: "Dexterity", int: "Intelligence", vit: "Vitality" };
  Game.STAT_DESC = {
    str: "melee damage",
    dex: "hit, crit, dodge",
    int: "max mana, spell power",
    vit: "max HP, regen",
  };

  var DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

  // ---------------------------------------------------------------- logging
  /* Sound effects: no-op when sound.js is not loaded (headless tests). */
  function sfx(name) { if (RL.Sound) RL.Sound.play(name); }

  Game.log = function (state, text, cls) {
    // the state object owns its log; the wrapper keeps every call site stable
    if (state.log) { state.log(text, cls); return; }
    state.msgs.push({ t: text, c: cls || "info" });
    if (state.msgs.length > CFG.LOG_MAX) {
      state.msgs.splice(0, state.msgs.length - CFG.LOG_MAX);
    }
  };

  // ---------------------------------------------------------------- game state
  /* A run is an object, not a literal blob: the PlayerState, MapState and
     GameState classes own their fields, GameState carries the behavior that
     reads them (phase, ring, town membership, logging). The Game.* wrappers
     below delegate to those methods, so existing call sites stay unchanged.
     Class syntax per MDN "Classes":
     https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes */

  /* Pure helpers: one source of truth for the turn- and position-derived
     reads. Both the class methods and the Game.* wrappers delegate here,
     so plain object states (tests, tools) behave identically. */
  function phaseOf(turn) { return Math.floor(turn / CFG.PHASE_LEN) % 4; }
  function weatherOf(turn) { return Math.floor(turn / CFG.WEATHER_LEN) % 3; }
  function ringAtOf(state, x, y) {
    var t = state.map.towns[0];
    var d = Math.sqrt((x - t.x) * (x - t.x) + (y - t.y) * (y - t.y));
    return clamp(Math.floor(d / CFG.RING_SIZE), 0, CFG.RING_MAX);
  }
  function inTownOf(state, x, y) {
    var towns = state.map.towns;
    for (var i = 0; i < towns.length; i++) {
      if (cheb(x, y, towns[i].x, towns[i].y) <= CFG.TOWN_SAFE) return towns[i];
    }
    return null;
  }

  class PlayerState {
    constructor(clsKey, x, y) {
      var cls = RL.CLASSES[clsKey];
      this.cls = clsKey;
      this.x = x; this.y = y;
      this.str = cls.str; this.dex = cls.dex; this.int = cls.int; this.vit = cls.vit;
      this.level = 1; this.xp = 0; this.points = 0;
      this.hp = 1; this.mana = 0;
      this.gold = 30; this.kills = 0;
      this.weapon = { kind: "weapon", name: cls.weapon.name, dmg: cls.weapon.dmg.slice() };
      this.armor = { kind: "armor", name: cls.armor.name, def: cls.armor.def };
      this.head = null; this.hands = null; this.feet = null;
      this.inv = [];
      this.quests = []; this.questsDone = [];
      this.statuses = []; this.cds = {};
      this.amuletTaken = false; this.victory = false;
    }
  }

  class MapState {
    constructor(gen) {
      this.pass = gen.pass;
      this.biome = gen.biome;
      this.explored = new Uint8Array(CFG.MAP_W * CFG.MAP_H);
      this.visible = new Uint8Array(CFG.MAP_W * CFG.MAP_H);
      this.towns = gen.towns;
      this.shrine = gen.shrine;
      this.buildings = gen.buildings;
    }
  }

  class GameState {
    constructor(seedStr, clsKey, gen) {
      if (!gen) gen = World.generate(seedStr);
      this.seed = String(seedStr);
      this.turn = 0;
      this.nextId = 1;
      this.rng = RL.makeRng(seedStr + "::game");
      var home = gen.towns[0];
      this.player = new PlayerState(clsKey, home.x, home.y);
      this.map = new MapState(gen);
      this.dungeons = gen.dungeons || [];
      this.puzzles = gen.puzzles || [];
      this.openedDoors = [];
      this.monsters = [];
      this.items = [];
      this.npcs = [];
      this.shops = [];
      this.msgs = [];
      this.quests = [];
      this.slainBosses = [];
      this.over = false;
      // gather nodes are placed by world gen; give them live state here
      this.nodes = [];
      for (var ni = 0; ni < (gen.nodes || []).length; ni++) {
        var gn = gen.nodes[ni];
        this.nodes.push({ id: this.nextId++, x: gn.x, y: gn.y, kind: gn.kind, ready: true, respawnAt: 0 });
      }
    }

    /* Behavior that reads the state lives on the state itself. */
    phase() { return phaseOf(this.turn); }
    isNight() { return phaseOf(this.turn) === 3; }
    weather() { return weatherOf(this.turn); }
    ringAt(x, y) { return ringAtOf(this, x, y); }
    inTown(x, y) { return inTownOf(this, x, y); }
    log(text, cls) {
      this.msgs.push({ t: text, c: cls || "info" });
      if (this.msgs.length > CFG.LOG_MAX) {
        this.msgs.splice(0, this.msgs.length - CFG.LOG_MAX);
      }
    }
  }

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
  G.clamp = clamp; G.cheb = cheb; G.DIRS8 = DIRS8; G.sfx = sfx;
  G.occupied = occupied; G.npcAt = npcAt; G.monsterAt = monsterAt;
  G.buildingAt = buildingAt; G.randomWildTile = randomWildTile;
  G.scaleMonster = scaleMonster; G.makeMonster = makeMonster;
  G.eligibleTypes = eligibleTypes; G.dropItem = dropItem;
  Game.scaleMonster = scaleMonster;
  Game.State = GameState;           // exposed for tests and introspection
  Game.PlayerState = PlayerState;
  Game.stateFromSave = hydrateState; // save.js rebuilds states through this
})();
