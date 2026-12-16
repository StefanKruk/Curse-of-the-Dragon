/* game.js - core game state & rules for the open world. DOM-free. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
  var World = RL.World;
  var Game = (RL.Game = {});

  // ------------------------------------------------------------ achievements
  /* Achievements live in js/achievements/ (one module per achievement plus
     the engine in core.js); the turn loop evaluates them after every action. */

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
  /* A run is an object, not a literal blob: PlayerState and MapState own
     their fields, GameState composes them and carries the behavior that
     reads them (phase, ring, town membership, logging). The Game.* wrappers
     below delegate to those methods, so existing call sites stay unchanged. */

  function PlayerState(clsKey, x, y) {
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

  function MapState(gen) {
    this.pass = gen.pass;
    this.biome = gen.biome;
    this.explored = new Uint8Array(CFG.MAP_W * CFG.MAP_H);
    this.visible = new Uint8Array(CFG.MAP_W * CFG.MAP_H);
    this.towns = gen.towns;
    this.shrine = gen.shrine;
    this.buildings = gen.buildings;
  }

  function GameState(seedStr, clsKey, gen) {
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

  /* Pure helpers: one source of truth for the turn- and position-derived
     reads. Both the prototype methods and the Game.* wrappers delegate here,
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

  /* Behavior that reads the state lives on the state itself. */
  GameState.prototype.phase = function () { return phaseOf(this.turn); };
  GameState.prototype.isNight = function () { return phaseOf(this.turn) === 3; };
  GameState.prototype.weather = function () { return weatherOf(this.turn); };
  GameState.prototype.ringAt = function (x, y) { return ringAtOf(this, x, y); };
  GameState.prototype.inTown = function (x, y) { return inTownOf(this, x, y); };
  GameState.prototype.log = function (text, cls) {
    this.msgs.push({ t: text, c: cls || "info" });
    if (this.msgs.length > CFG.LOG_MAX) {
      this.msgs.splice(0, this.msgs.length - CFG.LOG_MAX);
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
    assignQuests(st);
    World.computeFov(st.map, st.player.x, st.player.y);
    return st;
  }

  // ---------------------------------------------------------------- new game
  Game.newGame = function (seedStr, clsKey) {
    var state = new GameState(seedStr, clsKey);
    populateWorld(state);
    assignQuests(state);
    // always start at the city gate, not the middle of the square
    var gate = findGate(state, state.map.towns[0]);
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

  // ---------------------------------------------------------------- populate
  /* Find a gate of the given town: prefer one whose outward step is
     passable (i.e. the road side), else any gate on the wall ring. */
  function findGate(state, town) {
    var R = CFG.TOWN_WALL;
    var first = null;
    for (var dy = -R; dy <= R; dy++) {
      for (var dx = -R; dx <= R; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== R) continue;
        var x = town.x + dx, y = town.y + dy;
        if (!RL.World.inBounds(x, y)) continue;
        if (state.map.biome[RL.World.idx(x, y)] !== 14) continue;
        var g = { x: x, y: y };
        var ox = dx === 0 ? 0 : (dx > 0 ? 1 : -1);
        var oy = dy === 0 ? 0 : (dy > 0 ? 1 : -1);
        if (RL.World.passAt(state.map, x + ox, y + oy)) return g;
        if (!first) first = g;
      }
    }
    return first;
  }

  /* Turn-derived day/night phase and weather: pure functions of the turn
     counter, never stored in state or the save.
     phase: 0 dawn, 1 day, 2 dusk, 3 night. weather: 0 clear, 1 rain, 2 snow. */
  /* Thin wrappers over the same helpers, keeping the historical
     Game.fn(state, ...) call sites working for any object shape. */
  Game.phase = function (state) { return phaseOf(state.turn); };
  Game.isNight = function (state) { return phaseOf(state.turn) === 3; };
  Game.weather = function (state) { return weatherOf(state.turn); };
  Game.ringAt = function (state, x, y) { return ringAtOf(state, x, y); };
  Game.inTown = function (state, x, y) { return inTownOf(state, x, y); };

  Game.regionName = function (state) {
    var p = state.player;
    var town = Game.inTown(state, p.x, p.y);
    if (town) return town.name;
    var dgs = state.dungeons || [];
    for (var di = 0; di < dgs.length; di++) {
      var dg = dgs[di];
      if (p.x >= dg.x0 && p.x <= dg.x1 && p.y >= dg.y0 && p.y <= dg.y1) return RL.t(dg.nameKey);
    }
    if (cheb(p.x, p.y, state.map.shrine.x, state.map.shrine.y) <= 5) return RL.t("bio.shrine");
    return RL.t(RL.BIOMES[World.biomeAt(state.map, p.x, p.y)].name);
  };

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

  function populateWorld(state) {
    var rng = RL.depthRng(state.seed, "world-entities");
    var i;

    // ---- NPCs & shops per town ----
    var shopKinds = ["merchant", "smith", "wizard", "inn"];
    var npcBuildingKind = { merchant: "shop", smith: "smithy", wizard: "tower", inn: "tavern" };
    var offsets = [[-3, -3], [3, -3], [-3, 3], [3, 3]];
    for (var ti = 0; ti < state.map.towns.length; ti++) {
      var town = state.map.towns[ti];
      var tier = Game.ringAt(state, town.x, town.y);
      for (var si = 0; si < shopKinds.length; si++) {
        var kind = shopKinds[si];
        // shopkeepers stand inside their building when one exists
        var bld = null;
        for (var b = 0; b < state.map.buildings.length; b++) {
          var cand = state.map.buildings[b];
          if (cand.town === ti && cand.kind === npcBuildingKind[kind]) { bld = cand; break; }
        }
        var nx = bld ? bld.ix : town.x + offsets[si][0];
        var ny = bld ? bld.iy : town.y + offsets[si][1];
        if (!World.passAt(state.map, nx, ny)) { nx = town.x; ny = town.y + si - 1; }
        state.npcs.push({
          id: state.nextId++, kind: kind, town: ti, x: nx, y: ny,
          name: kind === "villager" ? "npc.villager" : kind === "inn" ? "npc.inn" : "log." + kind,
        });
      }
      // villagers: deterministic expanding-ring scan for free plaza tiles,
      // starting a few tiles out so they never spawn on the player's nose
      var placedV = 0;
      for (var ring = 3; ring <= 8 && placedV < 6; ring++) {
        for (var ox = -ring; ox <= ring && placedV < 6; ox++) {
          for (var oy = -ring; oy <= ring && placedV < 6; oy++) {
            if (Math.max(Math.abs(ox), Math.abs(oy)) !== ring) continue;
            var vx = town.x + ox, vy = town.y + oy;
            if (!World.passAt(state.map, vx, vy)) continue;
            if (occupied(state, vx, vy)) continue;
            state.npcs.push({
              id: state.nextId++, kind: "villager", town: ti, x: vx, y: vy, name: "villager",
            });
            placedV++;
          }
        }
      }
      // shops
      var townTier = clamp(tier + 1, 0, 4);
      state.shops.push({ kind: "merchant", town: ti, stock: merchantStock(rng, townTier) });
      state.shops.push({ kind: "smith", town: ti, stock: smithStock(rng, townTier) });
      state.shops.push({ kind: "wizard", town: ti, stock: wizardStock(rng, townTier) });
    }

    // ---- monsters ----
    var typesCache = [];
    for (var t = 0; t <= CFG.RING_MAX; t++) typesCache[t] = eligibleTypes(t);
    for (i = 0; i < CFG.MONSTERS; i++) {
      var pos = randomWildTile(state, rng, CFG.TOWN_SAFE + 1);
      if (!pos) continue;
      var tier2 = Game.ringAt(state, pos.x, pos.y);
      var pool = typesCache[tier2];
      var type = pool[rng.int(pool.length)];
      var elite = rng.chance(0.12);
      makeMonster(state, rng, type, pos.x, pos.y, tier2, elite);
    }
    // The named arc bosses and the sealed Star Amulet are placed inside
    // dungeons (see placeArcBosses below): the sigils are dungeon rewards.

    // ---- scattered loot, weighted by ring ----
    for (i = 0; i < CFG.LOOT; i++) {
      var lpos = randomWildTile(state, rng, CFG.TOWN_SAFE);
      if (!lpos) continue;
      var ring = Game.ringAt(state, lpos.x, lpos.y);
      var roll = rng.next();
      var item;
      if (ring === 0) {
        if (roll < 0.55) item = goldItem(rng, ring);
        else if (roll < 0.85) item = potionItem(rng);
        else item = scrollItem(rng);
      } else {
        if (roll < 0.35) item = goldItem(rng, ring);
        else if (roll < 0.55) item = potionItem(rng);
        else if (roll < 0.7) item = scrollItem(rng);
        else if (roll < 0.82) item = weaponItem(rng, ring);
        else if (roll < 0.9) item = armorItem(rng, ring);
        else item = gearItem(rng, ring, RL.GEAR_SLOTS[rng.int(RL.GEAR_SLOTS.length)]);
        // keys turn up in the wilds too
        if (rng.chance(0.08)) item = { kind: "key", nameKey: "item.key" };
      }
      item.x = lpos.x; item.y = lpos.y; item.id = state.nextId++;
      state.items.push(item);
    }

    populateDungeons(state);
    placeArcBosses(state);
    World.computeFov(state.map, state.player.x, state.player.y);
  }

  /* Fill each dungeon: tier-scaled monsters, raw-material piles, treasure,
     and (keeps & vaults) a spare key. Own RNG stream - world layout stays
     independent of dungeon contents. */
  function populateDungeons(state) {
    var rng = RL.makeRng(state.seed + "::dungeon-content");
    for (var di = 0; di < state.dungeons.length; di++) {
      var dg = state.dungeons[di];
      // dungeons are meant to hurt: one tier hotter than the open wilds at the
      // same ring, so clearing them forces levels and gear before the lair
      var mt = dg.tier === 0 ? 2 : dg.tier === 1 ? 4 : 5;
      var pool = eligibleTypes(mt);
      var ix, iy, tries;
      var count = 6 + dg.tier * 3 + rng.int(3);
      var ps = state.puzzles || [];
      for (var mi = 0; mi < count; mi++) {
        for (tries = 0; tries < 60; tries++) {
          ix = dg.x0 + 1 + rng.int(dg.x1 - dg.x0 - 1);
          iy = dg.y0 + 1 + rng.int(dg.y1 - dg.y0 - 1);
          if (occupied(state, ix, iy)) continue;
          // puzzle tiles stay clear: levers, plates and traps are set pieces
          var onPuzzle = false;
          for (var pi2 = 0; pi2 < ps.length; pi2++) {
            if (ps[pi2].x === ix && ps[pi2].y === iy) { onPuzzle = true; break; }
          }
          if (onPuzzle) continue;
          break;
        }
        if (tries >= 60) continue;
        makeMonster(state, rng, pool[rng.int(pool.length)], ix, iy, mt,
          rng.chance(0.25 + dg.tier * 0.2));
      }
      var piles = 3 + dg.tier * 2 + rng.int(2);
      for (var li = 0; li < piles; li++) {
        for (tries = 0; tries < 60; tries++) {
          ix = dg.x0 + 1 + rng.int(dg.x1 - dg.x0 - 1);
          iy = dg.y0 + 1 + rng.int(dg.y1 - dg.y0 - 1);
          if (occupied(state, ix, iy)) continue;
          break;
        }
        if (tries >= 60) continue;
        var roll = rng.next();
        var item;
        if (roll < 0.4) {
          var mat = rng.chance(0.6) ? "ore" : "dust";
          item = {
            kind: "material", mat: mat, nameKey: RL.MATERIALS[mat].nameKey,
            count: 2 + dg.tier + rng.int(2),
          };
        } else if (roll < 0.65) {
          item = { kind: "gold", amount: rng.range(15, 40) + dg.tier * rng.range(15, 30) };
        } else if (roll < 0.85) {
          item = potionItem(rng);
        } else {
          item = rng.chance(0.5) ? weaponItem(rng, dg.tier * 2) : armorItem(rng, dg.tier * 2);
        }
        item.x = ix; item.y = iy; item.id = state.nextId++;
        state.items.push(item);
      }
      // keeps and vaults guard a spare key
      if (dg.tier >= 1) {
        for (tries = 0; tries < 150; tries++) {
          ix = dg.x0 + 1 + rng.int(dg.x1 - dg.x0 - 1);
          iy = dg.y0 + 1 + rng.int(dg.y1 - dg.y0 - 1);
          if (occupied(state, ix, iy)) continue;
          state.items.push({ id: state.nextId++, kind: "key", nameKey: "item.key", x: ix, y: iy });
          break;
        }
      }
    }
  }

  /* The victory arc lives in dungeons: the three named bosses each guard one
     dungeon (sorted by distance from the spawn town), the farthest being the
     dragon's lair, where the sealed Star Amulet waits. Slain bosses drop their
     sigil (see killMonster), so all three seals are guaranteed dungeon
     rewards — and the journal marks each living lair with "!". */
  function placeArcBosses(state) {
    var dgs = state.dungeons || [];
    if (dgs.length < 3) return;
    var rng = RL.makeRng(state.seed + "::arc-bosses");
    var t0 = state.map.towns[0];
    var order = dgs.slice().sort(function (a, b) {
      var da = Math.abs((a.x0 + a.x1) / 2 - t0.x) + Math.abs((a.y0 + a.y1) / 2 - t0.y);
      var db = Math.abs((b.x0 + b.x1) / 2 - t0.x) + Math.abs((b.y0 + b.y1) / 2 - t0.y);
      return da - db;
    });
    var plan = [
      { type: "bonelord", ring: 2, dg: order[0] },
      { type: "voidmaw", ring: 4, dg: order[order.length >> 1] },
      { type: "dragon", ring: CFG.RING_MAX, dg: order[order.length - 1] },
    ];
    for (var pi = 0; pi < plan.length; pi++) {
      var dg = plan[pi].dg;
      var spot = null;
      for (var tries = 0; tries < 200 && !spot; tries++) {
        var ix = dg.x0 + 1 + rng.int(dg.x1 - dg.x0 - 1);
        var iy = dg.y0 + 1 + rng.int(dg.y1 - dg.y0 - 1);
        if (occupied(state, ix, iy)) continue;
        spot = { x: ix, y: iy };
      }
      if (!spot) spot = { x: (dg.x0 + dg.x1) >> 1, y: (dg.y0 + dg.y1) >> 1 };
      makeMonster(state, rng, plan[pi].type, spot.x, spot.y, plan[pi].ring, false);
      dg.boss = plan[pi].type;
      if (plan[pi].type === "dragon") {
        // the sealed Star Amulet waits in the lair, beside the dragon
        var cand = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (var ci = 0; ci < cand.length; ci++) {
          var ax = spot.x + cand[ci][0], ay = spot.y + cand[ci][1];
          if (!World.passAt(state.map, ax, ay)) continue;
          if (occupied(state, ax, ay)) continue;
          state.items.push({ id: state.nextId++, kind: "amulet", name: "the Star Amulet", x: ax, y: ay });
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------- item factories
  function goldItem(rng, ring) {
    return { kind: "gold", amount: rng.range(8, 20) + ring * rng.range(6, 14) };
  }
  function potionItem(rng) {
    var roll = rng.next();
    var pt = roll < 0.6 ? "heal" : roll < 0.9 ? "mana" : "boon";
    return { kind: "potion", ptype: pt, nameKey: "item." + pt };
  }
  function scrollItem(rng) {
    var st = rng.pick(RL.SCROLL_TYPES);
    return { kind: "scroll", sid: st.id, nameKey: "item.scroll." + st.id };
  }
  function weaponItem(rng, ring) {
    var maxTier = RL.WEAPON_PREFIX.length - 1;
    var tier = clamp(Math.floor(ring / 1.5) + rng.int(2), 0, maxTier);
    var baseIdx = clamp(tier + rng.range(-1, 1), 0, RL.WEAPON_BASE.length - 1);
    var base = RL.WEAPON_BASE[baseIdx];
    var min = 1 + tier + rng.int(2);
    var max = min + 2 + tier + rng.int(2);
    // attack speed: fast weapons occasionally strike twice (see playerAttack)
    var speed = 0;
    if (rng.chance(0.15 + 0.05 * tier)) speed = 1;
    if (speed === 1 && rng.chance(0.25)) speed = 2;
    return { kind: "weapon", name: RL.WEAPON_PREFIX[tier] + " " + base.name, dmg: [min, max], tier: tier, speed: speed };
  }
  function armorItem(rng, ring) {
    var maxTier = RL.ARMOR_PREFIX.length - 1;
    var tier = clamp(Math.floor(ring / 1.5) + rng.int(2), 0, maxTier);
    var baseIdx = clamp(tier + rng.range(0, 1), 0, RL.ARMOR_BASE.length - 1);
    var base = RL.ARMOR_BASE[baseIdx];
    return { kind: "armor", name: RL.ARMOR_PREFIX[tier] + " " + base.name, def: base.def + rng.int(2), tier: tier };
  }
  function gearItem(rng, ring, slot) {
    var bases = RL.GEAR_BASE[slot];
    var maxTier = RL.ARMOR_PREFIX.length - 1;
    var tier = clamp(Math.floor(ring / 1.5) + rng.int(2), 0, maxTier);
    var base = bases[clamp(tier, 0, bases.length - 1)];
    return { kind: "gear", slot: slot, name: RL.ARMOR_PREFIX[tier] + " " + base.name, def: base.def + rng.int(2), tier: tier };
  }
  Game.weaponItem = weaponItem;
  Game.armorItem = armorItem;
  Game.gearItem = gearItem;

  function priceItem(rng, kind, tier, slot) {
    if (kind === "weapon") {
      var it = weaponItem(rng, tier * 1.5);
      it.price = Game.itemValue(it);
      return it;
    }
    if (kind === "armor") {
      var ar = armorItem(rng, tier * 1.5);
      ar.price = Game.itemValue(ar);
      return ar;
    }
    if (kind === "gear" && slot && RL.GEAR_BASE[slot]) {
      var g = gearItem(rng, tier * 1.5, slot);
      g.price = Game.itemValue(g);
      return g;
    }
    return null;
  }

  /* Stock is randomized for variety but every price comes from the item's
     own stats / the fixed ITEM_VALUE table, so variety never breaks balance. */
  function randomScroll(rng) {
    var sid = RL.SCROLL_TYPES[rng.int(RL.SCROLL_TYPES.length)].id;
    return { kind: "scroll", sid: sid, nameKey: "item.scroll." + sid, price: RL.ITEM_VALUE[sid] };
  }
  function merchantStock(rng, tier) {
    var stock = [];
    var heals = 1 + rng.int(2);
    for (var i = 0; i < heals; i++) {
      stock.push({ kind: "potion", ptype: "heal", nameKey: "item.heal", price: RL.ITEM_VALUE.heal });
    }
    if (rng.chance(0.7)) stock.push({ kind: "potion", ptype: "mana", nameKey: "item.mana", price: RL.ITEM_VALUE.mana });
    if (rng.chance(0.45)) stock.push({ kind: "potion", ptype: "boon", nameKey: "item.boon", price: RL.ITEM_VALUE.boon });
    var nScroll = 1 + rng.int(2);
    for (var s = 0; s < nScroll; s++) stock.push(randomScroll(rng));
    if (rng.chance(0.8)) {
      var g = rng.chance(0.5)
        ? armorItem(rng, tier)
        : gearItem(rng, tier, RL.GEAR_SLOTS[rng.int(RL.GEAR_SLOTS.length)]);
      g.price = Game.itemValue(g);
      stock.push(g);
    }
    return stock;
  }
  function smithStock(rng, tier) {
    var stock = [];
    var nWeap = 2 + rng.int(2);
    for (var i = 0; i < nWeap; i++) stock.push(priceItem(rng, "weapon", tier));
    var nArmor = 1 + rng.int(2);
    for (var a = 0; a < nArmor; a++) {
      stock.push(priceItem(rng, "armor", Math.max(0, tier - (a % 2))));
    }
    for (var gi = 0; gi < RL.GEAR_SLOTS.length; gi++) {
      if (rng.chance(0.7)) stock.push(priceItem(rng, "gear", tier, RL.GEAR_SLOTS[gi]));
    }
    return stock;
  }
  function wizardStock(rng, tier) {
    var stock = [];
    stock.push({ kind: "potion", ptype: "mana", nameKey: "item.mana", price: RL.ITEM_VALUE.mana });
    if (rng.chance(0.6)) stock.push({ kind: "potion", ptype: "boon", nameKey: "item.boon", price: RL.ITEM_VALUE.boon });
    var nS = 1 + rng.int(2);
    for (var s = 0; s < nS; s++) stock.push(randomScroll(rng));
    stock.push({ kind: "key", nameKey: "item.key", price: 90 });
    if (rng.chance(0.7)) stock.push(priceItem(rng, "weapon", tier));
    return stock;
  }

  Game.itemValue = function (item) {
    var plus = item.plus || 0;
    if (item.kind === "weapon") return 20 + (item.dmg[0] + item.dmg[1] + 2 * plus) * 5;
    if (item.kind === "armor" || item.kind === "gear") return 15 + (item.def + plus) * 10;
    if (item.kind === "potion") return RL.ITEM_VALUE[item.ptype] || 20;
    if (item.kind === "scroll") return RL.ITEM_VALUE[item.sid] || 40;
    if (item.kind === "material") return (RL.MATERIALS[item.mat] || {}).value || 0;
    return 0;
  };
  Game.sellPrice = function (item) { return Math.max(1, Math.floor(Game.itemValue(item) * 0.45)); };

  // ---------------------------------------------------------------- stacking
  /* Consumables stack into counted entries; gear never does (every piece
     differs). Keyed by nameKey; anything without one stays a lone entry. */
  var STACKABLE = { material: 1, potion: 1, scroll: 1 };

  function stackKey(it) {
    if (!STACKABLE[it.kind] || !it.nameKey) return null;
    return it.nameKey;
  }
  Game.stackKey = stackKey;

  /* Add an item to the pack: merge into an existing stack when possible. */
  Game.addToInv = function (state, it) {
    var p = state.player;
    var key = stackKey(it);
    if (key) {
      for (var i = 0; i < p.inv.length; i++) {
        var ex = p.inv[i];
        if (ex.kind === it.kind && ex.nameKey === key) {
          ex.count = (ex.count || 1) + (it.count || 1);
          return ex;
        }
      }
    }
    p.inv.push(it);
    return it;
  };

  /* Use up one unit of the stack at invIndex (or remove the lone entry). */
  function consumeOne(state, invIndex) {
    var it = state.player.inv[invIndex];
    if (!it) return;
    if ((it.count || 1) > 1) it.count--;
    else state.player.inv.splice(invIndex, 1);
  }

  // ---------------------------------------------------------------- trading
  Game.buyItem = function (state, shop, stockIdx) {
    var it = shop.stock[stockIdx];
    if (!it) return false;
    if (state.player.gold < it.price) {
      sfx("denied");
      Game.log(state, RL.t("log.cannotafford", { name: itemName(it) }), "dim");
      return false;
    }
    state.player.gold -= it.price;
    shop.stock.splice(stockIdx, 1);
    var copy = {};
    for (var k in it) copy[k] = it[k];
    delete copy.price;
    Game.addToInv(state, copy);
    sfx("buy");
    Game.log(state, RL.t("log.bought", { name: itemName(it), p: it.price }), "loot");
    return true;
  };

  Game.sellItem = function (state, shop, invIdx) {
    var it = state.player.inv[invIdx];
    if (!it) return false;
    if (it.kind === "key") {
      // shops do not buy keys back - they gate dungeons
      Game.log(state, RL.t("log.nosellkey"), "dim");
      return false;
    }
    if (it.kind === "sigil") {
      // dragon sigils are quest items the seal consumes, not merchandise
      Game.log(state, RL.t("log.nosellkey"), "dim");
      return false;
    }
    var price = Game.sellPrice(it);
    state.player.gold += price;
    // selling takes one unit; the rest of the stack stays put
    if ((it.count || 1) > 1) {
      it.count--;
    } else {
      state.player.inv.splice(invIdx, 1);
    }
    var copy = {};
    for (var k in it) copy[k] = it[k];
    delete copy.count;
    copy.price = Game.itemValue(it);
    shop.stock.push(copy);
    sfx("sell");
    Game.log(state, RL.t("log.sold", { name: itemName(it), p: price }), "loot");
    return true;
  };

  // ---------------------------------------------------------------- gathering
  function nodeAt(state, x, y) {
    for (var i = 0; i < state.nodes.length; i++) {
      var n = state.nodes[i];
      if (n.x === x && n.y === y) return n;
    }
    return null;
  }
  Game.nodeAt = nodeAt;

  /* Walking onto a ready node harvests it: 1 unit, 25% chance of a bonus
     unit. The node is spent until its respawn turn passes. */
  function harvestAt(state, x, y) {
    var n = nodeAt(state, x, y);
    if (!n || !n.ready) return;
    var mat = RL.NODE_MAT[n.kind];
    if (!mat) return;
    var count = 1 + (state.rng.chance(0.25) ? 1 : 0);
    n.ready = false;
    n.respawnAt = state.turn + CFG.NODE_RESPAWN;
    Game.addToInv(state, {
      kind: "material", mat: mat, nameKey: RL.MATERIALS[mat].nameKey, count: count,
    });
    sfx("gather");
    Game.log(state, RL.t("log.gather", { n: count, name: RL.t(RL.MATERIALS[mat].nameKey) }), "loot");
  }
  Game.harvestAt = harvestAt;

  Game.countMat = function (state, mat) {
    var c = 0;
    for (var i = 0; i < state.player.inv.length; i++) {
      var it = state.player.inv[i];
      if (it.kind === "material" && it.mat === mat) c += it.count || 1;
    }
    return c;
  };

  // ---------------------------------------------------------------- smithing
  /* Weapons are upgraded with ore, wearable armor/gear with ether dust.
     Cost grows linearly with the current enhancement level. */
  Game.MAT_FOR = { weapon: "ore", armor: "dust", gear: "dust" };

  Game.upgradeCost = function (item) {
    var n = (item.plus || 0) + 1;
    return {
      mat: Game.MAT_FOR[item.kind] || "ore",
      mats: n,
      gold: (item.kind === "weapon" ? 25 : 20) * n,
    };
  };

  /* Everything the smith can work on: all worn pieces, then spare gear. */
  Game.upgradable = function (state) {
    var p = state.player, out = [];
    var worn = [
      { item: p.weapon, label: "slot.weapon" },
      { item: p.armor, label: "slot.chest" },
      { item: p.head, label: "slot.head" },
      { item: p.hands, label: "slot.hands" },
      { item: p.feet, label: "slot.feet" },
    ];
    for (var i = 0; i < worn.length; i++) {
      if (worn[i].item) out.push({ item: worn[i].item, label: worn[i].label });
    }
    for (var j = 0; j < p.inv.length; j++) {
      var it = p.inv[j];
      var slot = slotOf(it);
      if (!slot) continue;
      var label = it.kind === "gear" ? "slot." + it.slot
        : it.kind === "armor" ? "slot.chest" : "slot.weapon";
      out.push({ item: it, label: label });
    }
    return out;
  };

  Game.doUpgrade = function (state, entry) {
    if (!entry || !entry.item) return false;
    var p = state.player, it = entry.item;
    var plus = it.plus || 0;
    if (plus >= CFG.UPGRADE_MAX) {
      sfx("denied");
      Game.log(state, RL.t("log.upgrademax", { name: itemName(it) }), "dim");
      return false;
    }
    var cost = Game.upgradeCost(it);
    var have = Game.countMat(state, cost.mat);
    if (have < cost.mats) {
      sfx("denied");
      Game.log(state, RL.t("log.needmat", {
        n: cost.mats - have, name: RL.t(RL.MATERIALS[cost.mat].nameKey),
      }), "dim");
      return false;
    }
    if (p.gold < cost.gold) {
      sfx("denied");
      Game.log(state, RL.t("log.upgradepoor", { g: cost.gold }), "dim");
      return false;
    }
    // take materials from stacks first, removing emptied entries
    var need = cost.mats;
    for (var i = 0; i < p.inv.length && need > 0; i++) {
      var slot = p.inv[i];
      if (slot.kind !== "material" || slot.mat !== cost.mat) continue;
      var take = Math.min(need, slot.count || 1);
      slot.count = (slot.count || 1) - take;
      need -= take;
      if (slot.count <= 0) { p.inv.splice(i, 1); i--; }
    }
    p.gold -= cost.gold;
    it.plus = plus + 1;
    sfx("upgrade");
    Game.log(state, RL.t("log.upgraded", { name: itemName(it), p: it.plus }), "lvl");
    return true;
  };

  // ---------------------------------------------------------------- enchanting
  /* The wizard binds one random enchantment onto a piece of gear (gold +
     ether dust). One enchant per piece; weapons and wearables draw from
     different pools (RL.ENCH). */
  Game.enchantable = function (state) {
    var p = state.player, out = [];
    var worn = [
      { item: p.weapon, label: "slot.weapon" },
      { item: p.armor, label: "slot.chest" },
      { item: p.head, label: "slot.head" },
      { item: p.hands, label: "slot.hands" },
      { item: p.feet, label: "slot.feet" },
    ];
    for (var i = 0; i < worn.length; i++) {
      if (worn[i].item && !worn[i].item.ench) out.push({ item: worn[i].item, label: worn[i].label });
    }
    for (var j = 0; j < p.inv.length; j++) {
      var it = p.inv[j];
      if (!slotOf(it) || it.ench) continue;
      var label = it.kind === "gear" ? "slot." + it.slot
        : it.kind === "armor" ? "slot.chest" : "slot.weapon";
      out.push({ item: it, label: label });
    }
    return out;
  };

  Game.doEnchant = function (state, entry) {
    if (!entry || !entry.item) return false;
    var p = state.player, it = entry.item;
    if (it.ench) {
      Game.log(state, RL.t("log.enchalready", { name: itemName(it) }), "dim");
      return false;
    }
    var pool = it.kind === "weapon" ? RL.ENCH.weapon : RL.ENCH.armor;
    if (p.gold < CFG.ENCH_GOLD) {
      sfx("denied");
      Game.log(state, RL.t("log.enchpoor", { g: CFG.ENCH_GOLD }), "dim");
      return false;
    }
    var need = CFG.ENCH_DUST;
    if (Game.countMat(state, "dust") < need) {
      sfx("denied");
      Game.log(state, RL.t("log.needmat", { n: need, name: RL.t(RL.MATERIALS.dust.nameKey) }), "dim");
      return false;
    }
    // spend dust (stack-aware) and gold, then bind a random enchantment
    for (var i = p.inv.length - 1; i >= 0 && need > 0; i--) {
      var slot = p.inv[i];
      if (slot.kind !== "material" || slot.mat !== "dust") continue;
      var take = Math.min(need, slot.count || 1);
      slot.count = (slot.count || 1) - take;
      need -= take;
      if (slot.count <= 0) { p.inv.splice(i, 1); i--; }
    }
    p.gold -= CFG.ENCH_GOLD;
    it.ench = pool[state.rng.int(pool.length)];
    sfx("levelup");
    Game.log(state, RL.t("log.enchanted", { name: itemName(it), ench: RL.t("ench." + it.ench) }), "lvl");
    return true;
  };

  Game.innRest = function (state) {
    var p = state.player;
    var cost = 10 + p.level * 4 + Game.ringAt(state, p.x, p.y) * 4;
    if (p.gold < cost) {
      sfx("denied");
      Game.log(state, RL.t("log.innpoor", { c: cost }), "dim");
      return false;
    }
    p.gold -= cost;
    var d = Game.derived(state);
    p.hp = d.maxHp;
    p.mana = d.maxMana;
    sfx("heal");
    Game.log(state, RL.t("log.innrest", { c: cost }), "good");
    return true;
  };

  /* Alchemy: brew a recipe at the inn. Consumes materials only (no gold);
     refuses and consumes nothing when short on any material. */
  Game.brew = function (state, recipeIdx) {
    var rec = RL.RECIPES[recipeIdx];
    if (!rec) return false;
    var p = state.player;
    for (var mat in rec.cost) {
      if (Game.countMat(state, mat) < rec.cost[mat]) {
        sfx("denied");
        Game.log(state, RL.t("log.brewshort", {
          mat: RL.t(RL.MATERIALS[mat].nameKey), need: rec.cost[mat],
        }), "dim");
        return false;
      }
    }
    for (var mat2 in rec.cost) {
      var need = rec.cost[mat2];
      for (var i = p.inv.length - 1; i >= 0 && need > 0; i--) {
        var it = p.inv[i];
        if (it.kind === "material" && it.mat === mat2) {
          var take = Math.min(need, it.count || 1);
          it.count = (it.count || 1) - take;
          need -= take;
          if (it.count <= 0) p.inv.splice(i, 1);
        }
      }
    }
    p.inv.push({ kind: "potion", ptype: rec.out, nameKey: "item." + rec.out });
    sfx("heal");
    Game.log(state, RL.t("log.brewed", { potion: RL.t("item." + rec.out) }), "good");
    return true;
  };

  // ---------------------------------------------------------------- derived stats
  Game.derived = function (state) {
    var p = state.player, cls = RL.CLASSES[p.cls];
    var maxHp = 15 + p.vit * 2 + cls.hpBonus + (p.level - 1) * 2;
    var maxMana = p.cls === "mage" ? p.int * 2 : p.cls === "cleric" ? p.int + 4 : 0;
    var strBonus = Math.floor((p.str - 10) / 2);
    var wPlus = p.weapon ? (p.weapon.plus || 0) : 0;
    var melee;
    if (p.weapon) {
      melee = [p.weapon.dmg[0] + strBonus + wPlus, p.weapon.dmg[1] + strBonus + wPlus];
    } else {
      melee = [1 + Math.floor(p.str / 4), 3 + Math.floor(p.str / 3)];
    }
    if (melee[0] < 1) melee[0] = 1;
    if (melee[1] < melee[0]) melee[1] = melee[0];
    // defense stacks across every worn slot, upgrades included
    var def = Math.floor(p.vit / 5);
    var worn = [p.armor, p.head, p.hands, p.feet];
    for (var wi = 0; wi < worn.length; wi++) {
      if (worn[wi]) def += worn[wi].def + (worn[wi].plus || 0);
    }
    // bone-shield and other buff statuses add flat defense
    var pst = p.statuses || [];
    for (var bsi = 0; bsi < pst.length; bsi++) {
      var bsdef = RL.STATUS[pst[bsi].id];
      if (bsdef && bsdef.kind === "buff") def += bsdef.power;
    }
    var dodge = clamp(0.05 + p.dex * 0.01 + cls.dodgeBonus, 0, 0.45);
    var crit = clamp(0.04 + p.dex * 0.006 + (p.cls === "rogue" ? 0.05 : 0), 0, 0.4);
    // enchantments bound by the wizard, summed across all worn pieces
    var ench = { might: 0, keen: 0, turtle: 0, vigor: 0, swift: 0 };
    var allWorn = [p.weapon, p.armor, p.head, p.hands, p.feet];
    for (var ei = 0; ei < allWorn.length; ei++) {
      if (allWorn[ei] && allWorn[ei].ench && ench[allWorn[ei].ench] != null) ench[allWorn[ei].ench]++;
    }
    melee[0] += RL.ENCH_FX.might.melee * ench.might;
    melee[1] += RL.ENCH_FX.might.melee * ench.might;
    def += RL.ENCH_FX.turtle.def * ench.turtle;
    maxHp += RL.ENCH_FX.vigor.hp * ench.vigor;
    dodge = clamp(dodge + RL.ENCH_FX.swift.dodge * ench.swift, 0, 0.45);
    crit = clamp(crit + RL.ENCH_FX.keen.crit * ench.keen, 0, 0.4);
    return { maxHp: maxHp, maxMana: maxMana, melee: melee, def: def, dodge: dodge, crit: crit, strBonus: strBonus };
  };

  Game.hitChance = function (state, mob) {
    var p = state.player;
    return clamp(0.75 + (p.dex - mob.evd * 0.5) * 0.015, 0.35, 0.95);
  };

  Game.monsterName = function (mob) {
    var def = RL.MONSTERS[mob.type];
    return (mob.elite ? RL.t("elite.word") + " " : "") + RL.t(def.name);
  };

  /* Display name for an inventory/ground item (i18n-aware). */
  function itemName(it) {
    return it.nameKey ? RL.t(it.nameKey) : it.name;
  }
  Game.itemName = itemName;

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
  Game.buildingAt = buildingAt;

  function removeMonster(state, mob) {
    var i = state.monsters.indexOf(mob);
    if (i !== -1) state.monsters.splice(i, 1);
  }

  function killMonster(state, mob, lead) {
    var name = Game.monsterName(mob);
    Game.log(state, lead ? RL.t("log.killLead", { lead: RL.t(lead), m: name, x: mob.xp })
        : RL.t("log.kill", { m: name, x: mob.xp }), "kill");
    state.player.kills++;

    removeMonster(state, mob);
    // elites sometimes carry a dungeon key
    if (mob.elite && state.rng.chance(0.3)) {
      dropItem(state, { kind: "key", nameKey: "item.key" }, mob.x, mob.y);
      Game.log(state, RL.t("log.keydrop"), "loot");
    }
    // each arc boss carries exactly one dragon sigil
    if (mob.type === "bonelord" || mob.type === "voidmaw" || mob.type === "dragon") {
      dropItem(state, { kind: "sigil", nameKey: "item.sigil." + mob.type }, mob.x, mob.y);
    }
    // tied enemies drop their unique once (derived drop-state guards reloads)
    dropTiedUnique(state, mob);
    // remember slain boss sites for the journal waypoints
    if (RL.MONSTERS[mob.type] && RL.MONSTERS[mob.type].boss) {
      state.slainBosses = state.slainBosses || [];
      state.slainBosses.push({ type: mob.type, x: mob.x, y: mob.y });
    }
    // kill-quest progress on matching kills at/above the quest ring
    for (var qi2 = 0; qi2 < state.quests.length; qi2++) {
      var q2 = state.quests[qi2];
      if (q2.type !== "kill" || q2.mob !== mob.type) continue;
      if (Game.ringAt(state, mob.x, mob.y) < q2.ring) continue;
      for (var pi = 0; pi < state.player.quests.length; pi++) {
        if (state.player.quests[pi].qid === q2.qid) state.player.quests[pi].progress++;
      }
    }
    Game.gainXp(state, mob.xp);
  }

  // ---------------------------------------------------------------- xp / leveling
  Game.gainXp = function (state, amt) {
    var p = state.player;
    p.xp += amt;
    var need = RL.xpNeeded(p.level);
    while (p.xp >= need) {
      p.xp -= need;
      p.level++;
      p.points += 3;
      var d = Game.derived(state);
      p.hp = Math.min(d.maxHp, p.hp + Math.ceil(d.maxHp * 0.4));
      p.mana = Math.min(d.maxMana, p.mana + 5);
      sfx("levelup");
      Game.log(state, RL.t("log.levelup", { lv: p.level }), "lvl");
      need = RL.xpNeeded(p.level);
    }
  };

  Game.spendPoint = function (state, stat) {
    var p = state.player;
    if (p.points <= 0 || Game.STATS.indexOf(stat) === -1) return false;
    p.points--;
    p[stat]++;
    var d = Game.derived(state);
    p.hp = Math.min(p.hp, d.maxHp);
    p.mana = Math.min(p.mana, d.maxMana);
    sfx("heal");
    Game.log(state, RL.t("log.statup", { stat: RL.t("stat." + stat), v: p[stat] }), "good");
    return true;
  };

  // ---------------------------------------------------------------- items on ground
  function dropItem(state, item, x, y) {
    var copy = {};
    for (var k in item) copy[k] = item[k];
    delete copy.price;
    if (item.dmg) copy.dmg = item.dmg.slice();
    copy.id = state.nextId++;
    copy.x = x; copy.y = y;
    state.items.push(copy);
  }

  /* Wearable copy for an equipment slot: keeps kind/slot/plus so the piece
     can be swapped back into the inventory and upgraded later. */
  function equipCopy(it) {
    var c = {};
    for (var k in it) c[k] = it[k];
    delete c.price;
    if (it.dmg) c.dmg = it.dmg.slice();
    return c;
  }

  function removeFromInv(state, item) {
    var i = state.player.inv.indexOf(item);
    if (i !== -1) state.player.inv.splice(i, 1);
  }

  /* Which player slot a wearable belongs to. */
  function slotOf(it) {
    if (it.kind === "weapon") return "weapon";
    if (it.kind === "armor") return "armor";
    if (it.kind === "gear") return it.slot;
    return null;
  }

  function tryAutoEquip(state, item) {
    var slot = slotOf(item);
    if (!slot) return false;
    var p = state.player;
    var cur = p[slot];
    var better = !cur ||
      (item.kind === "weapon" ? item.dmg[1] > cur.dmg[1] : item.def > cur.def);
    if (!better) return false;
    if (cur) dropItem(state, cur, p.x, p.y);
    p[slot] = equipCopy(item);
    removeFromInv(state, item);
    Game.log(state, RL.t("log.equip", { name: itemName(item) }), "loot");
    return true;
  }

  function pickupAt(state, x, y) {
    for (var i = state.items.length - 1; i >= 0; i--) {
      var it = state.items[i];
      if (it.x !== x || it.y !== y) continue;
      if (it.kind === "gold") {
        var amt = it.amount;
        if (state.player.cls === "rogue") amt = Math.ceil(amt * 1.5);
        state.player.gold += amt;
        sfx("gold");
        Game.log(state, RL.t("log.pickgold", { n: amt }), "loot");
        state.items.splice(i, 1);
      } else if (it.kind === "amulet") {
        // the lair seal only opens for a bearer of three dragon sigils
        var haveSigils = Game.countSigils(state);
        if (haveSigils < RL.SIGIL_COUNT) {
          Game.log(state, RL.t("log.sealed", { need: RL.SIGIL_COUNT, have: haveSigils }), "dim");
          continue; // the amulet stays on the altar
        }
        state.items.splice(i, 1);
        state.player.amuletTaken = true;
        state.player.victory = true;
        sfx("victory");
        Game.log(state, RL.t("log.amulet"), "lvl");
        state._victoryMoment = true;
      } else {
        state.items.splice(i, 1);
        Game.addToInv(state, it);

        sfx("pickup");
        Game.log(state, RL.t("log.pickup", { name: itemName(it) }), "loot");
        tryAutoEquip(state, it);
      }
    }
  }

  /* Gear-menu shortcut: equip the best spare from the pack for a slot
     (weapon / armor / head / hands / feet). Returns false if none fits. */
  Game.equipBestFor = function (state, slot) {
    if (["weapon", "armor"].concat(RL.GEAR_SLOTS).indexOf(slot) === -1) return false;
    var p = state.player;
    var best = -1, bestScore = -1;
    for (var i = 0; i < p.inv.length; i++) {
      if (slotOf(p.inv[i]) !== slot) continue;
      var score = p.inv[i].kind === "weapon" ? p.inv[i].dmg[1] : p.inv[i].def;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    if (best === -1) return false;
    var it = p.inv[best];
    var old = p[slot];
    p[slot] = equipCopy(it);
    p.inv.splice(best, 1);
    if (old) p.inv.push(old);
    Game.log(state, RL.t("log.equip", { name: itemName(it) }), "loot");
    return true;
  };

  Game.useItem = function (state, invIndex) {
    var p = state.player;
    var it = p.inv[invIndex];
    if (!it) return false;
    var rng = state.rng;
    var d = Game.derived(state);

    var eqSlot = slotOf(it);
    if (eqSlot) {
      var old = p[eqSlot];
      p[eqSlot] = equipCopy(it);
      removeFromInv(state, it);
      if (old) p.inv.push(old);
      sfx("equip");
      Game.log(state, RL.t("log.equip", { name: itemName(it) }), "loot");
      return false; // free action
    }

    if (it.kind === "potion") {
      sfx("potion");
      if (it.ptype === "heal") {
        var amt = Math.floor(d.maxHp * 0.35) + 8;
        p.hp = Math.min(d.maxHp, p.hp + amt);
        Game.log(state, RL.t("log.potionheal", { h: amt }), "good");
      } else if (it.ptype === "mana") {
        p.mana = d.maxMana;
        Game.log(state, RL.t("log.potionmana"), "good");
      } else {
        var stat = Game.STATS[rng.int(4)];
        p[stat]++;
        var d2 = Game.derived(state);
        p.hp = Math.min(p.hp, d2.maxHp);
        Game.log(state, RL.t("log.boon", { stat: RL.t("stat." + stat), v: p[stat] }), "lvl");
      }
      consumeOne(state, invIndex);
      return true;
    }

    if (it.kind === "scroll") {
      sfx("cast");
      if (it.sid === "teleport") {
        var pos = null;
        for (var t = 0; t < 500; t++) {
          var x = rng.range(2, CFG.MAP_W - 3), y = rng.range(2, CFG.MAP_H - 3);
          if (!World.passAt(state.map, x, y)) continue;
          if (monsterAt(state, x, y)) continue;
          pos = { x: x, y: y }; break;
        }
        if (pos) {
          p.x = pos.x; p.y = pos.y;
          Game.log(state, RL.t("log.teleport"), "spell");
        } else {
          Game.log(state, RL.t("log.fizzle"), "dim");
        }
      } else if (it.sid === "mapping") {
        state.map.explored.fill(1);
        Game.log(state, RL.t("log.mapping"), "spell");
      } else if (it.sid === "fireball") {
        var dmg = 12 + 3 * Game.ringAt(state, p.x, p.y);
        Game.log(state, RL.t("log.fireballcast"), "spell");
        var victims = state.monsters.slice();
        for (var v = 0; v < victims.length; v++) {
          var m = victims[v];
          if (!state.map.visible[World.idx(m.x, m.y)]) continue;
          m.hp -= dmg;
          m.aggro = true;
          if (m.hp <= 0) killMonster(state, m, "lead.fireballs");
          else {
            Game.addStatus(state, m, "burn");
            Game.log(state, RL.t("log.mobburn", { m: Game.monsterName(m), d: dmg }), "hit");
          }
        }
      }
      consumeOne(state, invIndex);
      return true;
    }
    return false;
  };

  // ---------------------------------------------------------------- combat
  function playerAttack(state, mob) {
    var rng = state.rng;
    var d = Game.derived(state);
    if (!rng.chance(Game.hitChance(state, mob))) {
      sfx("miss");
      Game.log(state, RL.t("log.miss", { m: Game.monsterName(mob) }), "dim");
      return;
    }
    var dmg = rng.range(d.melee[0], d.melee[1]);
    var crit = rng.chance(d.crit);
    if (crit) dmg *= 2;
    mob.hp -= dmg;
    mob.aggro = true;
    if (mob.hp <= 0) {
      sfx("kill");
      killMonster(state, mob, crit ? "lead.smash" : "lead.slay");
    } else {
      sfx(crit ? "crit" : "hit");
      Game.log(state, crit ? RL.t("log.critHit", { m: Game.monsterName(mob), d: dmg })
        : RL.t("log.hit", { m: Game.monsterName(mob), d: dmg }), "hit");
      // big foes wind easily: melee can stun ogres and trolls
      if ((mob.type === "ogre" || mob.type === "troll") && rng.chance(0.2)) {
        Game.addStatus(state, mob, "stun");
      }
    }
    // fast weapons sometimes strike twice (attack speed)
    var wspd = state.player.weapon ? (state.player.weapon.speed || 0) : 0;
    if (wspd > 0 && mob.hp > 0 && rng.chance(wspd * 0.12)) {
      var fdmg = rng.range(d.melee[0], d.melee[1]);
      mob.hp -= fdmg;
      if (mob.hp <= 0) {
        sfx("kill");
        killMonster(state, mob, "lead.slay");
      } else {
        sfx("hit");
        Game.log(state, RL.t("log.flurry", { m: Game.monsterName(mob), d: fdmg }), "hit");
      }
    }
  }

  function doCast(state, spellId) {
    var cls = RL.CLASSES[state.player.cls];
    if (cls.spells.indexOf(spellId) === -1) return false;
    var sp = RL.SPELLS[spellId];
    var p = state.player;
    var rng = state.rng;
    if (p.mana < sp.cost) {
      Game.log(state, RL.t("log.nomana", { spell: RL.t(sp.name) }), "dim");
      return false;
    }

    if (sp.kind === "self") {
      p.mana -= sp.cost;
      var amt = 8 + p.int + p.level;
      var maxHp = Game.derived(state).maxHp;
      var healed = Math.min(maxHp - p.hp, amt);
      p.hp += healed;
      sfx("heal");
      Game.log(state, RL.t("log.heal", { h: healed }), "good");
      return true;
    }

    if (sp.kind === "melee") {
      var target = null, bestD = 99;
      for (var i = 0; i < state.monsters.length; i++) {
        var m = state.monsters[i];
        var dd = cheb(m.x, m.y, p.x, p.y);
        if (dd <= sp.range && dd < bestD) { bestD = dd; target = m; }
      }
      if (!target) {
        Game.log(state, RL.t("log.nosmite"), "dim");
        return false;
      }
      p.mana -= sp.cost;
      var d = Game.derived(state);
      var dmg = rng.range(d.melee[0], d.melee[1]) + p.int;
      target.hp -= dmg;
      target.aggro = true;
      sfx(target.hp <= 0 ? "kill" : "crit");
      if (target.hp <= 0) killMonster(state, target, "lead.holy");
      else Game.log(state, RL.t("log.smite", { m: Game.monsterName(target), d: dmg }), "spell");
      return true;
    }

    if (sp.kind === "ranged") {
      var best = null, bestDist = 99;
      for (var j = 0; j < state.monsters.length; j++) {
        var mm = state.monsters[j];
        var dist = cheb(mm.x, mm.y, p.x, p.y);
        if (dist > sp.range) continue;
        if (!state.map.visible[World.idx(mm.x, mm.y)]) continue;
        if (!World.losClear(state.map, p.x, p.y, mm.x, mm.y)) continue;
        if (dist < bestDist) { bestDist = dist; best = mm; }
      }
      if (!best) {
        Game.log(state, RL.t("log.notarget"), "dim");
        return false;
      }
      p.mana -= sp.cost;
      var fdmg = 4 + p.int + rng.range(0, 3);
      best.hp -= fdmg;
      best.aggro = true;
      sfx(best.hp <= 0 ? "kill" : "cast");
      if (best.hp <= 0) killMonster(state, best, "lead.firebolt");
      else {
        Game.addStatus(state, best, "burn");
        Game.log(state, RL.t("log.firebolt", { m: Game.monsterName(best), d: fdmg }), "spell");
      }
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- abilities
  /* Cooldown skills for classes without mana (Warrior, Rogue).
     state.player.cds maps abilityId -> turn it becomes usable again. */
  Game.abilityReady = function (state, abilityId) {
    var cds = state.player.cds;
    return !cds || !cds[abilityId] || state.turn >= cds[abilityId];
  };

  function adjacentFoe(state) {
    var p = state.player;
    var best = null, bestD = 99;
    for (var i = 0; i < state.monsters.length; i++) {
      var m = state.monsters[i];
      if (m.hp <= 0) continue;
      var dd = cheb(m.x, m.y, p.x, p.y);
      if (dd <= 1 && dd < bestD) { bestD = dd; best = m; }
    }
    return best;
  }

  function doAbility(state, abilityId) {
    var cls = RL.CLASSES[state.player.cls];
    if (!cls.abilities || cls.abilities.indexOf(abilityId) === -1) return false;
    var ab = RL.ABILITIES[abilityId];
    if (!ab) return false;
    var p = state.player;
    if (!Game.abilityReady(state, abilityId)) {
      var left = p.cds[abilityId] - state.turn;
      Game.log(state, RL.t("log.notready", { name: RL.t(ab.name), t: left }), "dim");
      return false;
    }
    var rng = state.rng;
    var d = Game.derived(state);

    if (abilityId === "slam") {
      var foe = adjacentFoe(state);
      if (!foe) {
        Game.log(state, RL.t("log.noslam"), "dim");
        return false; // no target: free, cooldown not spent
      }
      var sdmg = rng.range(d.melee[0], d.melee[1]) * 2;
      foe.hp -= sdmg;
      foe.aggro = true;
      p.cds = p.cds || {};
      p.cds.slam = state.turn + ab.cd;
      if (foe.hp <= 0) { sfx("kill"); killMonster(state, foe, "lead.slam"); }
      else {
        sfx("crit");
        if (state.rng.chance(0.35)) Game.addStatus(state, foe, "bleed");
        Game.log(state, RL.t("log.slam", { m: Game.monsterName(foe), d: sdmg }), "spell");
      }
      return true;
    }

    if (abilityId === "secondwind") {
      var maxHp = Game.derived(state).maxHp;
      var amt = Math.min(maxHp - p.hp, Math.floor(maxHp * 0.25) + 5);
      p.hp += amt;
      p.cds = p.cds || {};
      p.cds.secondwind = state.turn + ab.cd;
      sfx("heal");
      Game.log(state, RL.t("log.secondwind", { h: amt }), "good");
      return true;
    }

    if (abilityId === "backstab") {
      var tgt = adjacentFoe(state);
      if (!tgt) {
        Game.log(state, RL.t("log.noslam"), "dim");
        return false;
      }
      var bdmg = rng.range(d.melee[0], d.melee[1]) * 3;
      tgt.hp -= bdmg;
      tgt.aggro = true;
      p.cds = p.cds || {};
      p.cds.backstab = state.turn + ab.cd;
      if (tgt.hp <= 0) { sfx("kill"); killMonster(state, tgt, "lead.backstab"); }
      else {
        sfx("crit");
        if (state.rng.chance(0.35)) Game.addStatus(state, tgt, "bleed");
        Game.log(state, RL.t("log.backstab", { m: Game.monsterName(tgt), d: bdmg }), "spell");
      }
      return true;
    }

    if (abilityId === "vanish") {
      var cleared = 0;
      for (var j = 0; j < state.monsters.length; j++) {
        var mm = state.monsters[j];
        if (mm.hp <= 0 || !mm.aggro) continue;
        if (cheb(mm.x, mm.y, p.x, p.y) > 8) continue;
        mm.aggro = false;
        cleared++;
      }
      if (!cleared) {
        Game.log(state, RL.t("log.vanishnone"), "dim");
        return false;
      }
      p.cds = p.cds || {};
      p.cds.vanish = state.turn + ab.cd;
      sfx("cast");
      Game.log(state, RL.t("log.vanish", { n: cleared }), "spell");
      return true;
    }

    if (abilityId === "drain") {
      var dfoe = adjacentFoe(state);
      if (!dfoe) {
        Game.log(state, RL.t("log.noslam"), "dim");
        return false;
      }
      var ddmg = rng.range(d.melee[0], d.melee[1]);
      dfoe.hp -= ddmg;
      dfoe.aggro = true;
      var dheal = Math.max(1, Math.floor(ddmg / 2));
      p.hp = Math.min(Game.derived(state).maxHp, p.hp + dheal);
      p.cds = p.cds || {};
      p.cds.drain = state.turn + ab.cd;
      if (dfoe.hp <= 0) { sfx("kill"); killMonster(state, dfoe); }
      else {
        sfx("crit");
        Game.log(state, RL.t("log.drain", { m: Game.monsterName(dfoe), d: ddmg, h: dheal }), "spell");
      }
      return true;
    }

    if (abilityId === "boneshield") {
      Game.addStatus(state, p, "bone");
      p.cds = p.cds || {};
      p.cds.boneshield = state.turn + ab.cd;
      sfx("heal");
      Game.log(state, RL.t("log.boneshield"), "good");
      return true;
    }
    return false;
  }
  Game.doAbility = doAbility;

  // ---------------------------------------------------------------- monsters & npcs
  function monsterAttack(state, m) {
    var rng = state.rng, p = state.player;
    var d = Game.derived(state);
    if (rng.chance(d.dodge)) {
      Game.log(state, RL.t("log.mobmiss", { m: Game.monsterName(m) }), "dim");
      return;
    }
    var dmg = Math.max(1, rng.range(m.dmg[0], m.dmg[1]) - d.def);
    p.hp -= dmg;
    sfx("hurt");
    Game.log(state, RL.t("log.mobhit", { m: Game.monsterName(m), d: dmg }), "hurt");
    // serpent bites fester: poison the player on hit
    if (m.type === "serpent" && rng.chance(0.4)) Game.addStatus(state, p, "poison");
    if (p.hp <= 0) {
      p.hp = 0;
      state.over = true;
      sfx("death");
      Game.log(state, RL.t("log.died"), "death");
    }
  }

  function monsterShoot(state, m) {
    var rng = state.rng, p = state.player;
    var d = Game.derived(state);
    if (rng.chance(d.dodge)) {
      Game.log(state, RL.t("log.dodgebolt", { m: Game.monsterName(m) }), "dim");
      return;
    }
    var reduction = Math.floor(d.def / 2);
    var dmg = Math.max(1, rng.range(m.dmg[0], m.dmg[1]) - reduction);
    p.hp -= dmg;
    sfx("hurt");
    Game.log(state, RL.t("log.mobbolt", { m: Game.monsterName(m), d: dmg }), "hurt");
    if (p.hp <= 0) {
      p.hp = 0;
      state.over = true;
      sfx("death");
      Game.log(state, RL.t("log.died"), "death");
    }
  }

  function stepToward(state, m, tx, ty) {
    var cur = cheb(m.x, m.y, tx, ty);
    var bestDir = null, bestCost = cur;
    for (var i = 0; i < DIRS8.length; i++) {
      var nx = m.x + DIRS8[i][0], ny = m.y + DIRS8[i][1];
      if (!World.passAt(state.map, nx, ny)) continue;
      if (Game.inTown(state, nx, ny)) continue; // towns are sanctuaries
      if (monsterAt(state, nx, ny)) continue;
      var cost = cheb(nx, ny, tx, ty);
      if (cost < bestCost) { bestCost = cost; bestDir = DIRS8[i]; }
    }
    if (bestDir) { m.x += bestDir[0]; m.y += bestDir[1]; }
  }

  function wander(state, m, homeTown, homeR, allowTown, trackOcc, avoidPlayer) {
    var dir = DIRS8[state.rng.int(8)];
    var nx = m.x + dir[0], ny = m.y + dir[1];
    if (!World.passAt(state.map, nx, ny)) return;
    if (monsterAt(state, nx, ny)) return;
    var occ = npcAt(state, nx, ny);
    if (occ && occ !== m) return;
    if (avoidPlayer && nx === state.player.x && ny === state.player.y) return;
    if (!allowTown && Game.inTown(state, nx, ny)) return; // sanctuaries stay quiet
    if (homeTown >= 0) {
      var t = state.map.towns[homeTown];
      if (cheb(nx, ny, t.x, t.y) > homeR) return;
    }
    m.x = nx; m.y = ny;
  }

  function npcTurns(state) {
    for (var i = 0; i < state.npcs.length; i++) {
      var n = state.npcs[i];
      if (n.kind !== "villager") continue;
      // Villagers hold their ground: talking works by bumping, and quests hang
      // on it, so they must never dodge away. They only decline to wander onto
      // the tile the player stands on.
      if (!state.rng.chance(0.3)) continue;
      wander(state, n, n.town, 9, true, false, true);
    }
  }

  function monsterTurns(state) {
    var p = state.player;
    var playerSafe = !!Game.inTown(state, p.x, p.y);
    for (var i = 0; i < state.monsters.length; i++) {
      var m = state.monsters[i];
      if (m.hp <= 0) continue;
      if (Game.hasStatus(m, "stun")) continue; // a stunned monster idles
      var def = RL.MONSTERS[m.type];
      if (def.slow && (state.turn + m.phase) % 2 !== 0) continue;

      var dist = cheb(m.x, m.y, p.x, p.y);
      // the hunter ignores wandering and tracks map-wide; towns still shelter
      if (m.hunter) {
        m.aggro = true;
        if (playerSafe) continue; // waits outside the walls
        if (dist === 1) { monsterAttack(state, m); continue; }
        stepToward(state, m, p.x, p.y);
        continue;
      }
      // night sharpens monster detection
      var seeRange = 12 + (Game.isNight(state) ? CFG.NIGHT_AGGRO : 0);
      var sees = !playerSafe && dist <= seeRange && World.losClear(state.map, m.x, m.y, p.x, p.y);
      if (sees) m.aggro = true;

      if (!m.aggro) {
        if (state.rng.chance(0.25)) wander(state, m, -1, 0, false, true);
        continue;
      }
      if (playerSafe) { m.aggro = false; continue; }
      if (dist === 1) { monsterAttack(state, m); continue; }
      if (def.ranged && sees && dist <= 7) { monsterShoot(state, m); continue; }
      stepToward(state, m, p.x, p.y);
      if (state.over) return;
    }
  }

  // ---------------------------------------------------------------- statuses
  /* Status effects live on the entity (monster or player) so they serialize
     with it automatically. DoTs tick each end-turn; stun blocks a monster's
     action (never applied to the player); buffs modify derived stats.
     Re-applying refreshes turns, never stacks copies. */
  Game.addStatus = function (state, ent, id) {
    var def = RL.STATUS[id];
    if (!def) return false;
    ent.statuses = ent.statuses || [];
    for (var i = 0; i < ent.statuses.length; i++) {
      if (ent.statuses[i].id === id) {
        ent.statuses[i].turns = Math.max(ent.statuses[i].turns, def.turns);
        return true;
      }
    }
    if (ent.statuses.length >= RL.STATUS_CAP) return false;
    ent.statuses.push({ id: id, turns: def.turns, power: def.power || 0 });
    return true;
  };

  Game.hasStatus = function (ent, id) {
    var s = ent.statuses || [];
    for (var i = 0; i < s.length; i++) if (s[i].id === id) return true;
    return false;
  };

  function tickStatuses(state, ent, isPlayer) {
    if (!ent.statuses || !ent.statuses.length) return;
    for (var i = ent.statuses.length - 1; i >= 0; i--) {
      var st = ent.statuses[i];
      var def = RL.STATUS[st.id];
      if (def && def.kind === "dot") {
        ent.hp -= st.power;
        Game.log(state, isPlayer
          ? RL.t("log.statusTickYou", { status: RL.t(def.nameKey), d: st.power })
          : RL.t("log.statusTick", { status: RL.t(def.nameKey), d: st.power }), "hurt");
      }
      st.turns--;
      if (st.turns <= 0) ent.statuses.splice(i, 1);
    }
    if (isPlayer && ent.hp <= 0) {
      ent.hp = 0; // clamp even if the run was already over from a monster hit
      if (!state.over) {
        state.over = true;
        sfx("death");
        Game.log(state, RL.t("log.died"), "death");
      }
    }
  }

  /* Dragon sigils carried in the pack (the shrine seal counts these). */
  Game.countSigils = function (state) {
    var n = 0;
    for (var i = 0; i < state.player.inv.length; i++) {
      if (state.player.inv[i].kind === "sigil") n++;
    }
    return n;
  };

  /* Unique drop-state is derived, never stored: search world items, the pack
     and worn gear for the uid so a reload can never double-drop, and shops
     (which never generate uniques) can't hand them out twice. */
  Game.uniquePresent = function (state, uid) {
    var worn = [state.player.weapon, state.player.armor, state.player.head,
      state.player.hands, state.player.feet];
    var pools = [state.items, state.player.inv];
    for (var w = 0; w < worn.length; w++) if (worn[w]) pools.push([worn[w]]);
    for (var p = 0; p < pools.length; p++) {
      for (var i = 0; i < pools[p].length; i++) {
        if (pools[p][i] && pools[p][i].uid === uid) return true;
      }
    }
    return false;
  };

  function dropTiedUnique(state, mob) {
    var list = RL.UNIQUES || [];
    for (var u = 0; u < list.length; u++) {
      var un = list[u];
      var tied = un.tie === "hunter" ? !!mob.hunter : mob.type === un.tie;
      if (!tied || Game.uniquePresent(state, un.id)) continue;
      var copy = {};
      for (var k in un) copy[k] = un[k];
      delete copy.tie;
      copy.uid = un.id;
      if (un.dmg) copy.dmg = un.dmg.slice();
      dropItem(state, copy, mob.x, mob.y);
    }
  }

  /* The hunt: spawned once, the first time the player crosses ring 3, away
     from them; it never respawns (hunterSpawned is one-way). */
  function spawnHunter(state) {
    var p = state.player;
    for (var tries = 0; tries < 300; tries++) {
      var t = randomWildTile(state, state.rng, CFG.TOWN_SAFE + 2);
      if (!t) return;
      if (cheb(t.x, t.y, p.x, p.y) < 15) continue; // spawn away from the player
      var m = makeMonster(state, state.rng, "hunter", t.x, t.y, 4, false);
      m.aggro = true; // the hunt begins immediately
      state.hunterSpawned = true;
      Game.log(state, RL.t("log.huntspawn"), "hurt");
      return;
    }
  }

  // ---------------------------------------------------------------- quests
  /* One quest per town, assigned deterministically on a dedicated RNG stream
     so existing world/entity streams never shift. Progress lives on the
     player; turn-in consumes materials and pays the reward once. */
  function assignQuests(state) {
    var qrng = RL.makeRng(state.seed + "::quests");
    var pool = RL.QUEST_POOL;
    var towns = state.map.towns;
    for (var t = 0; t < towns.length; t++) {
      var giver = null;
      for (var i = 0; i < state.npcs.length; i++) {
        if (state.npcs[i].kind === "villager" && state.npcs[i].town === t) { giver = state.npcs[i]; break; }
      }
      if (!giver) continue;
      var def = pool[qrng.int(pool.length)];
      state.quests.push({
        qid: "q" + t, type: def.type, mat: def.mat, mob: def.mob, ring: def.ring,
        n: def.n, gold: def.gold, key: !!def.key, giverId: giver.id,
      });
    }
  }

  function questText(state, q) {
    if (q.type === "fetch") {
      return RL.t("quest.fetch", { n: q.n, mat: RL.t(RL.MATERIALS[q.mat].nameKey) });
    }
    return RL.t("quest.kill", { n: q.n, mob: RL.t(RL.MONSTERS[q.mob].name), ring: q.ring });
  }
  function questProgress(state, q, active) {
    if (q.type === "fetch") return Math.min(Game.countMat(state, q.mat), q.n);
    return Math.min(active.progress, q.n);
  }
  function questComplete(state, q, active) {
    return questProgress(state, q, active) >= q.n;
  }
  Game.questText = questText;
  Game.questProgress = questProgress;
  Game.questComplete = questComplete;
  Game.assignQuests = assignQuests; // save.js regenerates the pool on load
  Game.State = GameState;           // exposed for tests and introspection
  Game.PlayerState = PlayerState;
  Game.stateFromSave = hydrateState; // save.js rebuilds states through this

  function handleQuestTalk(state, q) {
    var p = state.player;
    var active = null, done = false, i;
    for (i = 0; i < p.quests.length; i++) if (p.quests[i].qid === q.qid) active = p.quests[i];
    for (i = 0; i < p.questsDone.length; i++) if (p.questsDone[i] === q.qid) done = true;
    if (done) { Game.log(state, RL.t("quest.done"), "dim"); return; }
    if (!active) {
      p.quests.push({ qid: q.qid, progress: 0 });
      Game.log(state, RL.t("quest.offer", { text: questText(state, q) }), "npc");
      return;
    }
    if (!questComplete(state, q, active)) {
      Game.log(state, RL.t("quest.progress", {
        text: questText(state, q), have: questProgress(state, q, active), need: q.n,
      }), "dim");
      return;
    }
    // turn in: consume fetch materials, pay gold/key, mark done once
    if (q.type === "fetch") {
      var need = q.n;
      for (var mi = p.inv.length - 1; mi >= 0 && need > 0; mi--) {
        var it = p.inv[mi];
        if (it.kind === "material" && it.mat === q.mat) {
          var take = Math.min(need, it.count || 1);
          it.count = (it.count || 1) - take;
          need -= take;
          if (it.count <= 0) p.inv.splice(mi, 1);
        }
      }
    }
    p.gold += q.gold;
    if (q.key) p.inv.push({ kind: "key", nameKey: "item.key" });
    for (var ai = 0; ai < p.quests.length; ai++) {
      if (p.quests[ai].qid === q.qid) { p.quests.splice(ai, 1); break; }
    }
    p.questsDone.push(q.qid);
    sfx("gold");
    Game.log(state, RL.t("quest.reward", { gold: q.gold }), "loot");
  }

  // ---------------------------------------------------------------- talk / shops
  function talkTo(state, npc) {
    if (npc.kind === "villager") {
      var quest = null;
      for (var qi = 0; qi < state.quests.length; qi++) {
        if (state.quests[qi].giverId === npc.id) { quest = state.quests[qi]; break; }
      }
      if (quest) { handleQuestTalk(state, quest); return; }
      Game.log(state, RL.t("log.villager", { name: RL.t(npc.name),
          line: RL.t("vil." + state.rng.int(RL.VILLAGER_LINES.length)) }), "npc");
      return;
    }
    if (npc.kind === "inn") {
      state._pendingShop = { type: "inn", npc: npc };
      Game.log(state, RL.t("log.npcinn"), "npc");
      return;
    }
    // smith and merchant shut at dark; the inn and wizard never close
    if (Game.isNight(state) && (npc.kind === "smith" || npc.kind === "merchant")) {
      Game.log(state, RL.t("log.shopclosed", { who: RL.t("log." + npc.kind) }), "dim");
      return;
    }
    // find this npc's shop
    for (var i = 0; i < state.shops.length; i++) {
      if (state.shops[i].kind === npc.kind && state.shops[i].town === npc.town) {
        state._pendingShop = { type: "shop", shop: state.shops[i], npc: npc };
        var title = "log." + npc.kind;
        Game.log(state, RL.t("log.npcshop", { title: RL.t(title), town: state.map.towns[npc.town].name }), "npc");
        return;
      }
    }
  }
  Game.talkTo = talkTo;

  // ---------------------------------------------------------------- turn engine
  /* Dungeon puzzle helpers. The used-state of a lever/plate is the linked
     door's passability, so no extra flag is needed. */
  function openDungeonDoor(state, d) {
    var dg = (state.dungeons || [])[d];
    if (!dg) return;
    var di = World.idx(dg.doorX, dg.doorY);
    if (state.map.biome[di] !== 15) return; // already open
    state.map.biome[di] = 14;
    state.map.pass[di] = 1;
    if (state.openedDoors.indexOf(d) === -1) state.openedDoors.push(d);
    sfx("equip");
  }
  function puzzleAt(state, x, y) {
    var ps = state.puzzles || [];
    for (var i = 0; i < ps.length; i++) if (ps[i].x === x && ps[i].y === y) return ps[i];
    return null;
  }
  function randomExploredTile(state) {
    for (var t = 0; t < 300; t++) {
      var x = state.rng.range(2, CFG.MAP_W - 3);
      var y = state.rng.range(2, CFG.MAP_H - 3);
      if (!state.map.explored[World.idx(x, y)]) continue;
      if (!World.passAt(state.map, x, y)) continue;
      if (monsterAt(state, x, y)) continue;
      return { x: x, y: y };
    }
    return null;
  }

  function doMove(state, dx, dy) {
    var p = state.player;
    var nx = p.x + dx, ny = p.y + dy;
    if (!World.inBounds(nx, ny)) return false;
    var npc = npcAt(state, nx, ny);
    if (npc) { talkTo(state, npc); return false; } // talking is free
    var mob = monsterAt(state, nx, ny);
    if (mob) { playerAttack(state, mob); return true; }
    // locked dungeon doors: bumping spends a key, otherwise nothing happens
    if (World.biomeAt(state.map, nx, ny) === 15) {
      var keyI = -1;
      for (var ki = 0; ki < p.inv.length; ki++) {
        if (p.inv[ki].kind === "key") { keyI = ki; break; }
      }
      if (keyI === -1) {
        Game.log(state, RL.t("log.locked"), "dim");
        return false; // free: the door stays shut
      }
      p.inv.splice(keyI, 1);
      var dIdx = World.idx(nx, ny);
      state.map.biome[dIdx] = 14; // now a passable, open doorway
      state.map.pass[dIdx] = 1;
      var dgs2 = state.dungeons || [];
      for (var dj = 0; dj < dgs2.length; dj++) {
        if (dgs2[dj].doorX === nx && dgs2[dj].doorY === ny &&
            state.openedDoors.indexOf(dj) === -1) {
          state.openedDoors.push(dj);
        }
      }
      sfx("equip");
      Game.log(state, RL.t("log.dooropen"), "npc");
      return true; // the turn goes into turning the key
    }
    // a lever is a solid fixture: bumping it pulls and opens the door (free)
    var leverPz = puzzleAt(state, nx, ny);
    if (leverPz && leverPz.type === "lever") {
      openDungeonDoor(state, leverPz.d);
      Game.log(state, RL.t("log.lever"), "npc");
      return false;
    }
    if (!World.passAt(state.map, nx, ny)) return false; // solid terrain: free
    var wasTown = Game.inTown(state, p.x, p.y);
    p.x = nx; p.y = ny;
    // stepped-tile puzzles: a plate opens the door, a trap relocates you
    var stepPz = puzzleAt(state, nx, ny);
    if (stepPz && stepPz.type === "plate") {
      openDungeonDoor(state, stepPz.d);
      Game.log(state, RL.t("log.plate"), "npc");
    } else if (stepPz && stepPz.type === "trap") {
      var tp = randomExploredTile(state);
      if (tp) {
        p.x = tp.x; p.y = tp.y;
        sfx("cast");
        Game.log(state, RL.t("log.trap"), "hurt");
      }
    }
    var nowTown = Game.inTown(state, nx, ny);
    if (nowTown && nowTown !== wasTown) {
      Game.log(state, RL.t("log.entertown", { town: nowTown.name }), "npc");
    }
    if (World.biomeAt(state.map, nx, ny) === 11) {
      var bld = buildingAt(state, nx, ny);
      var tag = bld ? bld.town + ":" + bld.name : "interior";
      if (state._lastBuilding !== tag) {
        state._lastBuilding = tag;
        if (bld) Game.log(state, RL.t("log.stepinto", { bld: RL.t(bld.name) }), "npc");
      }
    } else {
      state._lastBuilding = null;
    }
    pickupAt(state, nx, ny);
    harvestAt(state, nx, ny);
    return true;
  }

  // ---------------------------------------------------------------- night activity
  /* When night falls a small pack of night creatures appears near (but never
     inside) a town and hunts; at dawn they dissolve. Flagged so dawn cleans
     them up and the save can persist the phase transition. */
  function spawnNightMonster(state) {
    var p = state.player;
    var tier = clamp(Game.ringAt(state, p.x, p.y), 0, CFG.RING_MAX);
    var pool = eligibleTypes(tier);
    for (var tries = 0; tries < 200; tries++) {
      var x = p.x + state.rng.range(-20, 20);
      var y = p.y + state.rng.range(-20, 20);
      if (!World.inBounds(x, y)) continue;
      if (!World.passAt(state.map, x, y)) continue;
      if (Game.inTown(state, x, y)) continue;
      if (occupied(state, x, y)) continue;
      var m = makeMonster(state, state.rng, pool[state.rng.int(pool.length)], x, y, tier,
        state.rng.chance(0.15));
      m.nightSpawn = true;
      m.aggro = true; // they hunt after dark
      return m;
    }
    return null;
  }

  function updateNightSpawns(state) {
    var phase = Game.phase(state);
    var prev = state.lastPhase == null ? phase : state.lastPhase;
    state.lastPhase = phase;
    if (phase === 3 && prev !== 3) {
      for (var i = 0; i < 3; i++) spawnNightMonster(state);
      Game.log(state, RL.t("log.nightfall"), "dim");
    } else if (phase === 0 && prev === 3) {
      if (state.monsters.some(function (m) { return m.nightSpawn; })) {
        state.monsters = state.monsters.filter(function (m) { return !m.nightSpawn; });
        Game.log(state, RL.t("log.dawndissolve"), "dim");
      }
    }
  }

  function endTurn(state) {
    var p = state.player;
    state.turn++;
    // spent gather nodes come back once their respawn turn passes
    for (var ni = 0; ni < state.nodes.length; ni++) {
      var nd = state.nodes[ni];
      if (!nd.ready && state.turn >= nd.respawnAt) nd.ready = true;
    }
    // crossing into ring 3 starts the hunt (once per world)
    if (!state.hunterSpawned && Game.ringAt(state, p.x, p.y) >= 3) spawnHunter(state);
    // milestone achievements

    // night activity: creatures spawn at nightfall, dissolve at dawn
    updateNightSpawns(state);
    var d = Game.derived(state);
    var hpEvery = p.vit >= 15 ? 10 : 16;
    if (state.turn % hpEvery === 0 && p.hp < d.maxHp) p.hp++;
    if (d.maxMana > 0 && state.turn % 3 === 0 && p.mana < d.maxMana) p.mana++;
    monsterTurns(state);
    // status ticks AFTER monsters have acted: a stun blocks the response
    // first, then DoTs tick and decrement (fixed order: monsters, then player)
    var monSnap = state.monsters.slice();
    for (var stI = 0; stI < monSnap.length; stI++) {
      var mstat = monSnap[stI];
      if (mstat.hp <= 0) continue;
      tickStatuses(state, mstat, false);
      if (mstat.hp <= 0) killMonster(state, mstat); // a DoT finishing blow
    }
    tickStatuses(state, p, true);
    if (state.over) return;
    npcTurns(state);
    // at night the lanterns burn lower: tighter field of view
    World.computeFov(state.map, p.x, p.y, Game.isNight(state) ? CFG.NIGHT_FOV : undefined);
  }

  /* Player actions: {type:"move",dx,dy} | {type:"wait"} | {type:"cast",spell}
     | {type:"ability",ability:id} */
  Game.act = function (state, action) {
    if (state.over) return false;
    var acted = false;
    if (action.type === "move") acted = doMove(state, action.dx, action.dy);
    else if (action.type === "wait") acted = true;
    else if (action.type === "cast") acted = doCast(state, action.spell);
    else if (action.type === "ability") acted = doAbility(state, action.ability);
    if (acted && !state.over) endTurn(state);
    // the achievement engine evaluates its registered conditions after each action
    RL.Achievements.evaluate(state);
    return acted;
  };
})();