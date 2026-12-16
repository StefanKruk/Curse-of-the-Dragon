/* game/world.js - World assembly: gates, region names, populateWorld (npcs, shops,
     monsters, loot), dungeon filling and the arc-boss lairs, plus the gather
     nodes (placement state, harvest, material counting).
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
  var occupied = G.occupied, randomWildTile = G.randomWildTile;
  var makeMonster = G.makeMonster, eligibleTypes = G.eligibleTypes;
  var potionItem = G.potionItem, goldItem = G.goldItem, scrollItem = G.scrollItem;
  var weaponItem = Game.weaponItem, armorItem = Game.armorItem;
  var gearItem = Game.gearItem;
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
      state.shops.push({ kind: "merchant", town: ti, stock: Game.merchantStock(rng, townTier) });
      state.shops.push({ kind: "smith", town: ti, stock: Game.smithStock(rng, townTier) });
      state.shops.push({ kind: "wizard", town: ti, stock: Game.wizardStock(rng, townTier) });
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
          var mat = rng.chance(0.6) ? RL.MAT.ORE : RL.MAT.DUST;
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

  Game.findGate = findGate;
  Game.populateWorld = populateWorld;
})();
