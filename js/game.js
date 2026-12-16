/* game.js - core game state & rules for the open world. DOM-free. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
  var World = RL.World;
  var Game = (RL.Game = {});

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
    state.msgs.push({ t: text, c: cls || "info" });
    if (state.msgs.length > CFG.LOG_MAX) {
      state.msgs.splice(0, state.msgs.length - CFG.LOG_MAX);
    }
  };

  // ---------------------------------------------------------------- new game
  Game.newGame = function (seedStr, clsKey) {
    var cls = RL.CLASSES[clsKey];
    var gen = World.generate(seedStr);
    var state = {
      seed: String(seedStr),
      turn: 0,
      nextId: 1,
      rng: RL.makeRng(seedStr + "::game"),
      player: {
        cls: clsKey, x: gen.towns[0].x, y: gen.towns[0].y,
        str: cls.str, dex: cls.dex, int: cls.int, vit: cls.vit,
        level: 1, xp: 0, points: 0,
        hp: 1, mana: 0,
        gold: 30, kills: 0,
        weapon: { kind: "weapon", name: cls.weapon.name, dmg: cls.weapon.dmg.slice() },
        armor: { kind: "armor", name: cls.armor.name, def: cls.armor.def },
        head: null, hands: null, feet: null,
        inv: [],
        amuletTaken: false, victory: false,
      },
      map: {
        pass: gen.pass,
        biome: gen.biome,
        explored: new Uint8Array(CFG.MAP_W * CFG.MAP_H),
        visible: new Uint8Array(CFG.MAP_W * CFG.MAP_H),
        towns: gen.towns,
        shrine: gen.shrine,
        buildings: gen.buildings,
      },
      dungeons: gen.dungeons || [],
      openedDoors: [],
      monsters: [],
      items: [],
      npcs: [],
      shops: [],
      nodes: [],
      msgs: [],
      over: false,
    };
    // gather nodes are placed by world gen; give them live state here
    for (var ni0 = 0; ni0 < (gen.nodes || []).length; ni0++) {
      var gn = gen.nodes[ni0];
      state.nodes.push({ id: state.nextId++, x: gn.x, y: gn.y, kind: gn.kind, ready: true, respawnAt: 0 });
    }
    populateWorld(state);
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
    Game.log(state, RL.t("log.welcome", { cls: RL.t(cls.name), seed: state.seed }), "lvl");
    Game.log(state, RL.t("log.townstand", { town: gen.towns[0].name }), "info");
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

  Game.ringAt = function (state, x, y) {
    var t = state.map.towns[0];
    var d = Math.sqrt((x - t.x) * (x - t.x) + (y - t.y) * (y - t.y));
    return clamp(Math.floor(d / CFG.RING_SIZE), 0, CFG.RING_MAX);
  };

  Game.inTown = function (state, x, y) {
    var towns = state.map.towns;
    for (var i = 0; i < towns.length; i++) {
      if (cheb(x, y, towns[i].x, towns[i].y) <= CFG.TOWN_SAFE) return towns[i];
    }
    return null;
  };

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
    // named bosses in the mid/far rings
    var bossSpots = [
      { type: "bonelord", ring: 2 },
      { type: "voidmaw", ring: 4 },
    ];
    for (i = 0; i < bossSpots.length; i++) {
      var bpos = null;
      for (var bt = 0; bt < 800 && !bpos; bt++) {
        var bp = randomWildTile(state, rng, CFG.TOWN_SAFE + 2);
        if (!bp) break;
        if (Game.ringAt(state, bp.x, bp.y) === bossSpots[i].ring) bpos = bp;
      }
      if (!bpos) { // fallback: any spot at least one ring short of target
        for (var bt2 = 0; bt2 < 800 && !bpos; bt2++) {
          var bp2 = randomWildTile(state, rng, CFG.TOWN_SAFE + 2);
          if (!bp2) break;
          if (Game.ringAt(state, bp2.x, bp2.y) >= bossSpots[i].ring - 1) bpos = bp2;
        }
      }
      if (bpos) makeMonster(state, rng, bossSpots[i].type, bpos.x, bpos.y, bossSpots[i].ring, false);
    }
    // shrine: guardian on the altar, amulet beside it, two elites nearby
    var sh = state.map.shrine;
    makeMonster(state, rng, "guardian", sh.x, sh.y, 4, false);
    var amuletPos = null;
    for (i = 0; i < DIRS8.length; i++) {
      var ax2 = sh.x + DIRS8[i][0], ay2 = sh.y + DIRS8[i][1];
      if (!World.passAt(state.map, ax2, ay2)) continue;
      if (occupied(state, ax2, ay2)) continue;
      amuletPos = { x: ax2, y: ay2 };
      break;
    }
    if (!amuletPos) amuletPos = { x: sh.x, y: sh.y };
    state.items.push({ id: state.nextId++, kind: "amulet", name: "the Star Amulet", x: amuletPos.x, y: amuletPos.y });
    var elitePool = eligibleTypes(4);
    var placed = 0;
    for (i = 0; i < DIRS8.length && placed < 2; i++) {
      var gx = sh.x + DIRS8[i][0] * 2, gy = sh.y + DIRS8[i][1] * 2;
      if (!World.passAt(state.map, gx, gy)) continue;
      if (occupied(state, gx, gy)) continue;
      makeMonster(state, rng, elitePool[rng.int(elitePool.length)], gx, gy, 4, true);
      placed++;
    }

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
    World.computeFov(state.map, state.player.x, state.player.y);
  }

  /* Fill each dungeon: tier-scaled monsters, raw-material piles, treasure,
     and (keeps & vaults) a spare key. Own RNG stream - world layout stays
     independent of dungeon contents. */
  function populateDungeons(state) {
    var rng = RL.makeRng(state.seed + "::dungeon-content");
    for (var di = 0; di < state.dungeons.length; di++) {
      var dg = state.dungeons[di];
      var mt = dg.tier === 0 ? 1 : dg.tier === 1 ? 3 : 4;
      var pool = eligibleTypes(mt);
      var ix, iy, tries;
      var count = 4 + dg.tier * 2 + rng.int(3);
      for (var mi = 0; mi < count; mi++) {
        for (tries = 0; tries < 60; tries++) {
          ix = dg.x0 + 1 + rng.int(dg.x1 - dg.x0 - 1);
          iy = dg.y0 + 1 + rng.int(dg.y1 - dg.y0 - 1);
          if (occupied(state, ix, iy)) continue;
          break;
        }
        if (tries >= 60) continue;
        makeMonster(state, rng, pool[rng.int(pool.length)], ix, iy, mt,
          rng.chance(0.15 + dg.tier * 0.15));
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
    return { kind: "weapon", name: RL.WEAPON_PREFIX[tier] + " " + base.name, dmg: [min, max], tier: tier };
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

  function merchantStock(rng, tier) {
    var stock = [];
    for (var i = 0; i < 2; i++) {
      var p = potionItem(rng);
      if (p.ptype !== "heal") { p = { kind: "potion", ptype: "heal", nameKey: "item.heal" }; }
      p.price = RL.ITEM_VALUE.heal;
      stock.push(p);
    }
    var mp = { kind: "potion", ptype: "mana", nameKey: "item.mana", price: RL.ITEM_VALUE.mana };
    stock.push(mp);
    stock.push({ kind: "scroll", sid: "mapping", nameKey: "item.scroll.mapping", price: RL.ITEM_VALUE.mapping });
    stock.push({ kind: "scroll", sid: "teleport", nameKey: "item.scroll.teleport", price: RL.ITEM_VALUE.teleport });
    var ar = armorItem(rng, 0);
    ar.price = Game.itemValue(ar);
    stock.push(ar);
    return stock;
  }
  function smithStock(rng, tier) {
    var stock = [];
    for (var i = 0; i < 3; i++) stock.push(priceItem(rng, "weapon", tier));
    stock.push(priceItem(rng, "armor", tier));
    stock.push(priceItem(rng, "armor", Math.max(0, tier - 1)));
    // slot gear: one piece per wear slot
    stock.push(priceItem(rng, "gear", tier, "head"));
    stock.push(priceItem(rng, "gear", tier, "hands"));
    stock.push(priceItem(rng, "gear", tier, "feet"));
    return stock;
  }
  function wizardStock(rng, tier) {
    return [
      { kind: "potion", ptype: "mana", nameKey: "item.mana", price: RL.ITEM_VALUE.mana },
      { kind: "potion", ptype: "boon", nameKey: "item.boon", price: RL.ITEM_VALUE.boon },
      { kind: "scroll", sid: "fireball", nameKey: "item.scroll.fireball", price: RL.ITEM_VALUE.fireball },
      { kind: "scroll", sid: "teleport", nameKey: "item.scroll.teleport", price: RL.ITEM_VALUE.teleport },
      { kind: "key", nameKey: "item.key", price: 90 },
      priceItem(rng, "weapon", tier),
    ];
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
          else Game.log(state, RL.t("log.mobburn", { m: Game.monsterName(m), d: dmg }), "hit");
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
      else Game.log(state, RL.t("log.firebolt", { m: Game.monsterName(best), d: fdmg }), "spell");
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
      else { sfx("crit"); Game.log(state, RL.t("log.slam", { m: Game.monsterName(foe), d: sdmg }), "spell"); }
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
      else { sfx("crit"); Game.log(state, RL.t("log.backstab", { m: Game.monsterName(tgt), d: bdmg }), "spell"); }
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

  function wander(state, m, homeTown, homeR, allowTown, trackOcc) {
    var dir = DIRS8[state.rng.int(8)];
    var nx = m.x + dir[0], ny = m.y + dir[1];
    if (!World.passAt(state.map, nx, ny)) return;
    if (monsterAt(state, nx, ny)) return;
    var occ = npcAt(state, nx, ny);
    if (occ && occ !== m) return;
    if (!allowTown && Game.inTown(state, nx, ny)) return; // sanctuaries stay quiet
    if (homeTown >= 0) {
      var t = state.map.towns[homeTown];
      if (cheb(nx, ny, t.x, t.y) > homeR) return;
    }
    m.x = nx; m.y = ny;
  }

  function npcTurns(state) {
    var p = state.player;
    for (var i = 0; i < state.npcs.length; i++) {
      var n = state.npcs[i];
      if (n.kind !== "villager") continue;
      // villagers actively step out of the player's way: they never block
      if (cheb(n.x, n.y, p.x, p.y) <= 1) {
        var bestD = -1, bestDir = null;
        var home = state.map.towns[n.town];
        for (var d = 0; d < DIRS8.length; d++) {
          var nx = n.x + DIRS8[d][0], ny = n.y + DIRS8[d][1];
          if (!World.passAt(state.map, nx, ny)) continue;
          if (monsterAt(state, nx, ny)) continue;
          if (npcAt(state, nx, ny)) continue;
          if (cheb(nx, ny, home.x, home.y) > 9) continue;
          var dd = cheb(nx, ny, p.x, p.y);
          if (dd > bestD) { bestD = dd; bestDir = DIRS8[d]; }
        }
        if (bestDir) { n.x += bestDir[0]; n.y += bestDir[1]; }
        continue;
      }
      if (!state.rng.chance(0.3)) continue;
      wander(state, n, n.town, 9, true, false);
    }
  }

  function monsterTurns(state) {
    var p = state.player;
    var playerSafe = !!Game.inTown(state, p.x, p.y);
    for (var i = 0; i < state.monsters.length; i++) {
      var m = state.monsters[i];
      if (m.hp <= 0) continue;
      var def = RL.MONSTERS[m.type];
      if (def.slow && (state.turn + m.phase) % 2 !== 0) continue;

      var dist = cheb(m.x, m.y, p.x, p.y);
      var sees = !playerSafe && dist <= 12 && World.losClear(state.map, m.x, m.y, p.x, p.y);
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

  // ---------------------------------------------------------------- talk / shops
  function talkTo(state, npc) {
    if (npc.kind === "villager") {
      Game.log(state, RL.t("log.villager", { name: RL.t(npc.name),
          line: RL.t("vil." + state.rng.int(RL.VILLAGER_LINES.length)) }), "npc");
      return;
    }
    if (npc.kind === "inn") {
      state._pendingShop = { type: "inn", npc: npc };
      Game.log(state, RL.t("log.npcinn"), "npc");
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
    if (!World.passAt(state.map, nx, ny)) return false; // solid terrain: free
    var wasTown = Game.inTown(state, p.x, p.y);
    p.x = nx; p.y = ny;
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

  function endTurn(state) {
    var p = state.player;
    state.turn++;
    // spent gather nodes come back once their respawn turn passes
    for (var ni = 0; ni < state.nodes.length; ni++) {
      var nd = state.nodes[ni];
      if (!nd.ready && state.turn >= nd.respawnAt) nd.ready = true;
    }
    var d = Game.derived(state);
    var hpEvery = p.vit >= 15 ? 10 : 16;
    if (state.turn % hpEvery === 0 && p.hp < d.maxHp) p.hp++;
    if (d.maxMana > 0 && state.turn % 3 === 0 && p.mana < d.maxMana) p.mana++;
    monsterTurns(state);
    if (!state.over) {
      npcTurns(state);
      World.computeFov(state.map, p.x, p.y);
    }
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
    return acted;
  };
})();