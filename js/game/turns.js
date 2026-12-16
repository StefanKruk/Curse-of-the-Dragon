/* game/turns.js - The turn engine: player actions (move/wait/cast/ability), bump
     interactions, dungeon puzzles, pickup/harvest on step, night activity,
     end-of-turn upkeep (nodes, hunter, regen, monsters, status ticks) and
     the achievement evaluation after every action.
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
  var clamp = G.clamp, cheb = G.cheb, sfx = G.sfx;
  var occupied = G.occupied, npcAt = G.npcAt, monsterAt = G.monsterAt;
  var buildingAt = G.buildingAt, makeMonster = G.makeMonster;
  var randomWildTile = G.randomWildTile;
  var eligibleTypes = G.eligibleTypes;
  var playerAttack = G.playerAttack, doCast = G.doCast;
  var doAbility = G.doAbility, monsterTurns = G.monsterTurns;
  var npcTurns = G.npcTurns, tickStatuses = G.tickStatuses;
  var killMonster = G.killMonster, pickupAt = G.pickupAt;
  var harvestAt = Game.harvestAt;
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
    if (npc) { Game.talkTo(state, npc); return false; } // talking is free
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
