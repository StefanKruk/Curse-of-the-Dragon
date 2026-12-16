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
        weapon: { name: cls.weapon.name, dmg: cls.weapon.dmg.slice() },
        armor: { name: cls.armor.name, def: cls.armor.def },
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
      monsters: [],
      items: [],
      npcs: [],
      shops: [],
      msgs: [],
      over: false,
    };
    populateWorld(state);
    var d = Game.derived(state);
    state.player.hp = d.maxHp;
    state.player.mana = d.maxMana;
    Game.log(state, "Welcome to the open world, " + cls.name + ". Seed: " + state.seed, "lvl");
    Game.log(state, "You stand in " + gen.towns[0].name + ". Trade, train, and roam far.", "info");
    Game.log(state, "The Star Amulet sleeps at a shrine in the distant lands.", "info");
    return state;
  };

  // ---------------------------------------------------------------- populate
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
    if (cheb(p.x, p.y, state.map.shrine.x, state.map.shrine.y) <= 5) return "the Star Shrine";
    return RL.BIOMES[World.biomeAt(state.map, p.x, p.y)].name;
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
          name: { merchant: "merchant", smith: "blacksmith", wizard: "wizard", inn: "innkeeper", villager: "villager" }[kind],
        });
      }
      // villagers: deterministic expanding-ring scan for free plaza tiles
      var placedV = 0;
      for (var ring = 0; ring <= 8 && placedV < 6; ring++) {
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
        else if (roll < 0.87) item = weaponItem(rng, ring);
        else item = armorItem(rng, ring);
      }
      item.x = lpos.x; item.y = lpos.y; item.id = state.nextId++;
      state.items.push(item);
    }

    World.computeFov(state.map, state.player.x, state.player.y);
  }

  // ---------------------------------------------------------------- item factories
  function goldItem(rng, ring) {
    return { kind: "gold", amount: rng.range(8, 20) + ring * rng.range(6, 14) };
  }
  function potionItem(rng) {
    var roll = rng.next();
    var pt = roll < 0.6 ? "heal" : roll < 0.9 ? "mana" : "boon";
    var names = { heal: "Healing Potion", mana: "Potion of Mana", boon: "Brew of Boons" };
    return { kind: "potion", ptype: pt, name: names[pt] };
  }
  function scrollItem(rng) {
    var st = rng.pick(RL.SCROLL_TYPES);
    return { kind: "scroll", sid: st.id, name: st.name };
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
  Game.weaponItem = weaponItem;
  Game.armorItem = armorItem;

  function priceItem(rng, kind, tier) {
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
    return null;
  }

  function merchantStock(rng, tier) {
    var stock = [];
    for (var i = 0; i < 2; i++) {
      var p = potionItem(rng);
      if (p.ptype !== "heal") { p = { kind: "potion", ptype: "heal", name: "Healing Potion" }; }
      p.price = RL.ITEM_VALUE.heal;
      stock.push(p);
    }
    var mp = { kind: "potion", ptype: "mana", name: "Potion of Mana", price: RL.ITEM_VALUE.mana };
    stock.push(mp);
    stock.push({ kind: "scroll", sid: "mapping", name: "Scroll of Mapping", price: RL.ITEM_VALUE.mapping });
    stock.push({ kind: "scroll", sid: "teleport", name: "Scroll of Teleportation", price: RL.ITEM_VALUE.teleport });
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
    return stock;
  }
  function wizardStock(rng, tier) {
    return [
      { kind: "potion", ptype: "mana", name: "Potion of Mana", price: RL.ITEM_VALUE.mana },
      { kind: "potion", ptype: "boon", name: "Brew of Boons", price: RL.ITEM_VALUE.boon },
      { kind: "scroll", sid: "fireball", name: "Scroll of Fireballs", price: RL.ITEM_VALUE.fireball },
      { kind: "scroll", sid: "teleport", name: "Scroll of Teleportation", price: RL.ITEM_VALUE.teleport },
      priceItem(rng, "weapon", tier),
    ];
  }

  Game.itemValue = function (item) {
    if (item.kind === "weapon") return 20 + (item.dmg[0] + item.dmg[1]) * 5;
    if (item.kind === "armor") return 15 + item.def * 10;
    if (item.kind === "potion") return RL.ITEM_VALUE[item.ptype] || 20;
    if (item.kind === "scroll") return RL.ITEM_VALUE[item.sid] || 40;
    return 0;
  };
  Game.sellPrice = function (item) { return Math.max(1, Math.floor(Game.itemValue(item) * 0.45)); };

  // ---------------------------------------------------------------- trading
  Game.buyItem = function (state, shop, stockIdx) {
    var it = shop.stock[stockIdx];
    if (!it) return false;
    if (state.player.gold < it.price) {
      Game.log(state, "You cannot afford the " + it.name + ".", "dim");
      return false;
    }
    state.player.gold -= it.price;
    shop.stock.splice(stockIdx, 1);
    var copy = {};
    for (var k in it) copy[k] = it[k];
    delete copy.price;
    state.player.inv.push(copy);
    Game.log(state, "Bought " + it.name + " for " + it.price + " gold.", "loot");
    return true;
  };

  Game.sellItem = function (state, shop, invIdx) {
    var it = state.player.inv[invIdx];
    if (!it) return false;
    var price = Game.sellPrice(it);
    state.player.gold += price;
    state.player.inv.splice(invIdx, 1);
    var copy = {};
    for (var k in it) copy[k] = it[k];
    copy.price = Game.itemValue(it);
    shop.stock.push(copy);
    Game.log(state, "Sold " + it.name + " for " + price + " gold.", "loot");
    return true;
  };

  Game.innRest = function (state) {
    var p = state.player;
    var cost = 10 + p.level * 4 + Game.ringAt(state, p.x, p.y) * 4;
    if (p.gold < cost) {
      Game.log(state, "The innkeeper shakes her head. Rest costs " + cost + " gold.", "dim");
      return false;
    }
    p.gold -= cost;
    var d = Game.derived(state);
    p.hp = d.maxHp;
    p.mana = d.maxMana;
    Game.log(state, "You sleep soundly at the inn. Fully rested. (-" + cost + " gold)", "good");
    return true;
  };

  // ---------------------------------------------------------------- derived stats
  Game.derived = function (state) {
    var p = state.player, cls = RL.CLASSES[p.cls];
    var maxHp = 15 + p.vit * 2 + cls.hpBonus + (p.level - 1) * 2;
    var maxMana = p.cls === "mage" ? p.int * 2 : p.cls === "cleric" ? p.int + 4 : 0;
    var strBonus = Math.floor((p.str - 10) / 2);
    var melee;
    if (p.weapon) {
      melee = [p.weapon.dmg[0] + strBonus, p.weapon.dmg[1] + strBonus];
    } else {
      melee = [1 + Math.floor(p.str / 4), 3 + Math.floor(p.str / 3)];
    }
    if (melee[0] < 1) melee[0] = 1;
    if (melee[1] < melee[0]) melee[1] = melee[0];
    var def = (p.armor ? p.armor.def : 0) + Math.floor(p.vit / 5);
    var dodge = clamp(0.05 + p.dex * 0.01 + cls.dodgeBonus, 0, 0.45);
    var crit = clamp(0.04 + p.dex * 0.006 + (p.cls === "rogue" ? 0.05 : 0), 0, 0.4);
    return { maxHp: maxHp, maxMana: maxMana, melee: melee, def: def, dodge: dodge, crit: crit, strBonus: strBonus };
  };

  Game.hitChance = function (state, mob) {
    var p = state.player;
    return clamp(0.75 + (p.dex - mob.evd * 0.5) * 0.015, 0.35, 0.95);
  };

  Game.monsterName = function (mob) {
    var def = RL.MONSTERS[mob.type];
    return (mob.elite ? "elite " : "") + def.name;
  };

  function monsterAt(state, x, y) {
    if (state._occ) return state._occ[x + "," + y] || null;
    for (var i = 0; i < state.monsters.length; i++) {
      var m = state.monsters[i];
      if (m.hp > 0 && m.x === x && m.y === y) return m;
    }
    return null;
  }
  Game.monsterAt = monsterAt;

  /* Occupancy hash of live monsters, rebuilt at the start of each monster
     phase and kept fresh as monsters move or die. Turns monster-turn costs
     from O(n^2) linear scans into O(n) hash lookups. */
  function rebuildOcc(state) {
    var occ = {};
    for (var i = 0; i < state.monsters.length; i++) {
      var m = state.monsters[i];
      if (m.hp > 0) occ[m.x + "," + m.y] = m;
    }
    state._occ = occ;
  }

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
    if (state._occ) delete state._occ[mob.x + "," + mob.y];
  }

  function killMonster(state, mob, lead) {
    var name = Game.monsterName(mob);
    Game.log(state, (lead ? lead + " the " + name : "You kill the " + name) + "! (+" + mob.xp + " xp)", "kill");
    state.player.kills++;
    removeMonster(state, mob);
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
      Game.log(state, "*** LEVEL UP! You are now level " + p.level + ". +3 stat points (press T to train) ***", "lvl");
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
    Game.log(state, "Your " + Game.STAT_NAMES[stat] + " rises to " + p[stat] + ".", "good");
    return true;
  };

  // ---------------------------------------------------------------- items on ground
  function dropItem(state, item, x, y) {
    var copy = { id: state.nextId++, kind: item.kind, name: item.name, x: x, y: y };
    if (item.dmg) copy.dmg = item.dmg.slice();
    if (item.def != null) copy.def = item.def;
    state.items.push(copy);
  }

  function removeFromInv(state, item) {
    var i = state.player.inv.indexOf(item);
    if (i !== -1) state.player.inv.splice(i, 1);
  }

  function tryAutoEquip(state, item) {
    var p = state.player;
    if (item.kind === "weapon") {
      if (!p.weapon || item.dmg[1] > p.weapon.dmg[1]) {
        if (p.weapon) dropItem(state, p.weapon, p.x, p.y);
        p.weapon = { name: item.name, dmg: item.dmg.slice() };
        removeFromInv(state, item);
        Game.log(state, "You equip the " + item.name + ".", "loot");
        return true;
      }
    } else if (item.kind === "armor") {
      if (!p.armor || item.def > p.armor.def) {
        if (p.armor) dropItem(state, p.armor, p.x, p.y);
        p.armor = { name: item.name, def: item.def };
        removeFromInv(state, item);
        Game.log(state, "You equip the " + item.name + ".", "loot");
        return true;
      }
    }
    return false;
  }

  function pickupAt(state, x, y) {
    for (var i = state.items.length - 1; i >= 0; i--) {
      var it = state.items[i];
      if (it.x !== x || it.y !== y) continue;
      if (it.kind === "gold") {
        var amt = it.amount;
        if (state.player.cls === "rogue") amt = Math.ceil(amt * 1.5);
        state.player.gold += amt;
        Game.log(state, "You pick up " + amt + " gold.", "loot");
        state.items.splice(i, 1);
      } else if (it.kind === "amulet") {
        state.items.splice(i, 1);
        state.player.amuletTaken = true;
        state.player.victory = true;
        Game.log(state, "You take up the STAR AMULET! The world tremors. YOU HAVE WON!", "lvl");
        state._victoryMoment = true;
      } else {
        state.items.splice(i, 1);
        state.player.inv.push(it);
        Game.log(state, "You pick up " + it.name + ".", "loot");
        tryAutoEquip(state, it);
      }
    }
  }

  Game.useItem = function (state, invIndex) {
    var p = state.player;
    var it = p.inv[invIndex];
    if (!it) return false;
    var rng = state.rng;
    var d = Game.derived(state);

    if (it.kind === "weapon" || it.kind === "armor") {
      var slot = it.kind === "weapon" ? "weapon" : "armor";
      var old = p[slot];
      p[slot] = it.kind === "weapon"
        ? { name: it.name, dmg: it.dmg.slice() }
        : { name: it.name, def: it.def };
      removeFromInv(state, it);
      if (old) p.inv.push(old);
      Game.log(state, "You equip the " + it.name + ".", "loot");
      return false; // free action
    }

    if (it.kind === "potion") {
      if (it.ptype === "heal") {
        var amt = Math.floor(d.maxHp * 0.35) + 8;
        p.hp = Math.min(d.maxHp, p.hp + amt);
        Game.log(state, "You drink the healing potion. (+" + amt + " HP)", "good");
      } else if (it.ptype === "mana") {
        p.mana = d.maxMana;
        Game.log(state, "You drink the blue potion. Mana fully restored.", "good");
      } else {
        var stat = Game.STATS[rng.int(4)];
        p[stat]++;
        var d2 = Game.derived(state);
        p.hp = Math.min(p.hp, d2.maxHp);
        Game.log(state, "The brew tingles... your " + Game.STAT_NAMES[stat] + " rises to " + p[stat] + "!", "lvl");
      }
      p.inv.splice(invIndex, 1);
      return true;
    }

    if (it.kind === "scroll") {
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
          Game.log(state, "A whirl of forces tears you across the world!", "spell");
        } else {
          Game.log(state, "The scroll fizzles.", "dim");
        }
      } else if (it.sid === "mapping") {
        state.map.explored.fill(1);
        Game.log(state, "The shape of the land is burned into your mind.", "spell");
      } else if (it.sid === "fireball") {
        var dmg = 12 + 3 * Game.ringAt(state, p.x, p.y);
        Game.log(state, "You read the scroll — fire erupts around visible foes!", "spell");
        var victims = state.monsters.slice();
        for (var v = 0; v < victims.length; v++) {
          var m = victims[v];
          if (!state.map.visible[World.idx(m.x, m.y)]) continue;
          m.hp -= dmg;
          m.aggro = true;
          if (m.hp <= 0) killMonster(state, m, "The fireballs consume");
          else Game.log(state, "The " + Game.monsterName(m) + " burns for " + dmg + ".", "hit");
        }
      }
      p.inv.splice(invIndex, 1);
      return true;
    }
    return false;
  };

  // ---------------------------------------------------------------- combat
  function playerAttack(state, mob) {
    var rng = state.rng;
    var d = Game.derived(state);
    if (!rng.chance(Game.hitChance(state, mob))) {
      Game.log(state, "Your attack misses the " + Game.monsterName(mob) + ".", "dim");
      return;
    }
    var dmg = rng.range(d.melee[0], d.melee[1]);
    var crit = rng.chance(d.crit);
    if (crit) dmg *= 2;
    mob.hp -= dmg;
    mob.aggro = true;
    if (mob.hp <= 0) {
      killMonster(state, mob, crit ? "CRITICAL! You smash" : "You slay");
    } else {
      Game.log(state, (crit ? "CRITICAL! " : "") + "You hit the " + Game.monsterName(mob) + " for " + dmg + ".", "hit");
    }
  }

  function doCast(state, spellId) {
    var cls = RL.CLASSES[state.player.cls];
    if (cls.spells.indexOf(spellId) === -1) return false;
    var sp = RL.SPELLS[spellId];
    var p = state.player;
    var rng = state.rng;
    if (p.mana < sp.cost) {
      Game.log(state, "You do not have enough mana for " + sp.name + ".", "dim");
      return false;
    }

    if (sp.kind === "self") {
      p.mana -= sp.cost;
      var amt = 8 + p.int + p.level;
      var maxHp = Game.derived(state).maxHp;
      var healed = Math.min(maxHp - p.hp, amt);
      p.hp += healed;
      Game.log(state, "You channel life force. (+" + healed + " HP)", "good");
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
        Game.log(state, "Nothing adjacent to smite.", "dim");
        return false;
      }
      p.mana -= sp.cost;
      var d = Game.derived(state);
      var dmg = rng.range(d.melee[0], d.melee[1]) + p.int;
      target.hp -= dmg;
      target.aggro = true;
      if (target.hp <= 0) killMonster(state, target, "Holy light engulfs");
      else Game.log(state, "You smite the " + Game.monsterName(target) + " for " + dmg + "!", "spell");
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
        Game.log(state, "No target in sight.", "dim");
        return false;
      }
      p.mana -= sp.cost;
      var fdmg = 4 + p.int + rng.range(0, 3);
      best.hp -= fdmg;
      best.aggro = true;
      if (best.hp <= 0) killMonster(state, best, "Your fire bolt incinerates");
      else Game.log(state, "Your fire bolt scorches the " + Game.monsterName(best) + " for " + fdmg + ".", "spell");
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- monsters & npcs
  function monsterAttack(state, m) {
    var rng = state.rng, p = state.player;
    var d = Game.derived(state);
    if (rng.chance(d.dodge)) {
      Game.log(state, "The " + Game.monsterName(m) + " misses you.", "dim");
      return;
    }
    var dmg = Math.max(1, rng.range(m.dmg[0], m.dmg[1]) - d.def);
    p.hp -= dmg;
    Game.log(state, "The " + Game.monsterName(m) + " hits you for " + dmg + ".", "hurt");
    if (p.hp <= 0) {
      p.hp = 0;
      state.over = true;
      Game.log(state, "You have died. The wilds claim another soul.", "death");
    }
  }

  function monsterShoot(state, m) {
    var rng = state.rng, p = state.player;
    var d = Game.derived(state);
    if (rng.chance(d.dodge)) {
      Game.log(state, "You dodge the bolt from the " + Game.monsterName(m) + ".", "dim");
      return;
    }
    var reduction = Math.floor(d.def / 2);
    var dmg = Math.max(1, rng.range(m.dmg[0], m.dmg[1]) - reduction);
    p.hp -= dmg;
    Game.log(state, "The " + Game.monsterName(m) + " cracks you with a bolt for " + dmg + ".", "hurt");
    if (p.hp <= 0) {
      p.hp = 0;
      state.over = true;
      Game.log(state, "You have died. The wilds claim another soul.", "death");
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
    if (bestDir) {
      if (state._occ) delete state._occ[m.x + "," + m.y];
      m.x += bestDir[0]; m.y += bestDir[1];
      if (state._occ) state._occ[m.x + "," + m.y] = m;
    }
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
    if (trackOcc && state._occ) {
      if (state._occ[m.x + "," + m.y] === m) delete state._occ[m.x + "," + m.y];
    }
    m.x = nx; m.y = ny;
    if (trackOcc && state._occ) state._occ[m.x + "," + m.y] = m;
  }

  function npcTurns(state) {
    for (var i = 0; i < state.npcs.length; i++) {
      var n = state.npcs[i];
      if (n.kind !== "villager") continue;
      if (!state.rng.chance(0.3)) continue;
      wander(state, n, n.town, 8, true, false);
    }
  }

  function monsterTurns(state) {
    var p = state.player;
    var playerSafe = !!Game.inTown(state, p.x, p.y);
    rebuildOcc(state);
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
      Game.log(state, npc.name + ": \"" + RL.VILLAGER_LINES[state.rng.int(RL.VILLAGER_LINES.length)] + "\"", "npc");
      return;
    }
    if (npc.kind === "inn") {
      state._pendingShop = { type: "inn", npc: npc };
      Game.log(state, "You approach the innkeeper.", "npc");
      return;
    }
    // find this npc's shop
    for (var i = 0; i < state.shops.length; i++) {
      if (state.shops[i].kind === npc.kind && state.shops[i].town === npc.town) {
        state._pendingShop = { type: "shop", shop: state.shops[i], npc: npc };
        var title = { merchant: "merchant", smith: "blacksmith", wizard: "wizard" }[npc.kind];
        Game.log(state, "You approach the " + title + " of " + state.map.towns[npc.town].name + ".", "npc");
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
    if (!World.passAt(state.map, nx, ny)) return false; // solid terrain: free
    var wasTown = Game.inTown(state, p.x, p.y);
    p.x = nx; p.y = ny;
    var nowTown = Game.inTown(state, nx, ny);
    if (nowTown && nowTown !== wasTown) {
      Game.log(state, "You enter " + nowTown.name + ".", "npc");
    }
    if (World.biomeAt(state.map, nx, ny) === 11) {
      var bld = buildingAt(state, nx, ny);
      var tag = bld ? bld.town + ":" + bld.name : "interior";
      if (state._lastBuilding !== tag) {
        state._lastBuilding = tag;
        if (bld) Game.log(state, "You step into the " + bld.name + ".", "npc");
      }
    } else {
      state._lastBuilding = null;
    }
    pickupAt(state, nx, ny);
    return true;
  }

  function endTurn(state) {
    var p = state.player;
    state.turn++;
    var d = Game.derived(state);
    var hpEvery = p.vit >= 15 ? 6 : 8;
    if (state.turn % hpEvery === 0 && p.hp < d.maxHp) p.hp++;
    if (d.maxMana > 0 && state.turn % 3 === 0 && p.mana < d.maxMana) p.mana++;
    monsterTurns(state);
    if (!state.over) {
      npcTurns(state);
      World.computeFov(state.map, p.x, p.y);
    }
  }

  /* Player actions: {type:"move",dx,dy} | {type:"wait"} | {type:"cast",spell} */
  Game.act = function (state, action) {
    if (state.over) return false;
    var acted = false;
    if (action.type === "move") acted = doMove(state, action.dx, action.dy);
    else if (action.type === "wait") acted = true;
    else if (action.type === "cast") acted = doCast(state, action.spell);
    if (acted && !state.over) endTurn(state);
    return acted;
  };
})();