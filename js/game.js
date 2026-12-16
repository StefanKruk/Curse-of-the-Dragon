/* game.js - core game state & rules. DOM-free (testable in Node). */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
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
    var state = {
      seed: String(seedStr),
      depth: 1,
      turn: 0,
      nextId: 1,
      rng: RL.makeRng(seedStr + "::game"),
      player: {
        cls: clsKey, x: 0, y: 0,
        str: cls.str, dex: cls.dex, int: cls.int, vit: cls.vit,
        level: 1, xp: 0, points: 0,
        hp: 1, mana: 0,
        gold: 0, kills: 0,
        weapon: { name: cls.weapon.name, dmg: cls.weapon.dmg.slice() },
        armor: { name: cls.armor.name, def: cls.armor.def },
        inv: [],
        amuletTaken: false, victory: false,
      },
      map: null,
      monsters: [],
      items: [],
      msgs: [],
      over: false,
    };
    Game.buildLevel(state, 1);
    var d = Game.derived(state);
    state.player.hp = d.maxHp;
    state.player.mana = d.maxMana;
    Game.log(state, "Welcome to the seeded deep, " + cls.name + ". Seed: " + state.seed, "lvl");
    Game.log(state, "Find the amulet on depth " + CFG.AMULET_DEPTH + ". Descend with >.", "info");
    return state;
  };

  // ---------------------------------------------------------------- levels
  Game.buildLevel = function (state, depth) {
    var gen = RL.generateLevel(state.seed, depth);
    state.map = {
      walls: gen.walls,
      explored: new Uint8Array(CFG.MAP_W * CFG.MAP_H),
      visible: new Uint8Array(CFG.MAP_W * CFG.MAP_H),
      rooms: gen.rooms,
      stairs: gen.stairs,
      start: gen.start,
    };
    state.depth = depth;
    state.player.x = gen.start.x;
    state.player.y = gen.start.y;
    state.monsters = [];
    state.items = [];

    var rng = RL.depthRng(state.seed, depth);
    spawnMonsters(state, rng, depth);
    spawnItems(state, rng, depth);
    if (depth === CFG.AMULET_DEPTH && !state.player.amuletTaken) placeAmulet(state, rng, depth);
    RL.computeFov(state.map, state.player.x, state.player.y);
  };

  function eligibleTypes(depth) {
    var out = [];
    for (var k in RL.MONSTERS) {
      var m = RL.MONSTERS[k];
      if (m.minDepth <= depth && m.ch !== "&") out.push(k);
    }
    return out;
  }

  function scaleMonster(def, depth) {
    var dcap = Math.min(depth, 15);
    var f = 1 + 0.13 * (dcap - 1);
    var bonus = Math.floor((dcap - 1) / 3);
    return {
      hp: Math.round(def.hp * f),
      dmg: [def.dmg[0] + bonus, def.dmg[1] + Math.floor(bonus * 1.5)],
      xp: Math.round(def.xp * (1 + 0.12 * (dcap - 1))),
    };
  }

  function occupied(state, x, y) {
    var p = state.player;
    if (p.x === x && p.y === y) return true;
    if (state.map.stairs.x === x && state.map.stairs.y === y) return true;
    for (var i = 0; i < state.monsters.length; i++) {
      if (state.monsters[i].x === x && state.monsters[i].y === y) return true;
    }
    for (var j = 0; j < state.items.length; j++) {
      if (state.items[j].x === x && state.items[j].y === y) return true;
    }
    return false;
  }

  function randomFloorTile(state, rng, minDistFromStart) {
    for (var tries = 0; tries < 400; tries++) {
      var x = rng.range(1, CFG.MAP_W - 2);
      var y = rng.range(1, CFG.MAP_H - 2);
      if (RL.tileAt(state.map, x, y) !== RL.FLOOR) continue;
      if (minDistFromStart && cheb(x, y, state.map.start.x, state.map.start.y) < minDistFromStart) continue;
      if (occupied(state, x, y)) continue;
      return { x: x, y: y };
    }
    return null;
  }

  function spawnMonsters(state, rng, depth) {
    var types = eligibleTypes(depth);
    var count = Math.min(5 + depth, 13);
    for (var i = 0; i < count; i++) {
      var t = types[rng.int(types.length)];
      var def = RL.MONSTERS[t];
      var pos = randomFloorTile(state, rng, 6);
      if (!pos) continue;
      var s = scaleMonster(def, depth);
      state.monsters.push({
        id: state.nextId++, type: t, x: pos.x, y: pos.y,
        hp: s.hp, maxHp: s.hp, dmg: s.dmg, xp: s.xp,
        evd: def.evd, aggro: false, phase: rng.int(2),
      });
    }
  }

  function makeWeapon(rng, depth) {
    var maxTier = RL.WEAPON_PREFIX.length - 1;
    var tier = clamp(Math.floor((depth - 1) / 2), 0, maxTier);
    var baseIdx = clamp(tier + rng.range(-1, 1), 0, RL.WEAPON_BASE.length - 1);
    var base = RL.WEAPON_BASE[baseIdx];
    var min = 1 + tier + rng.int(2);
    var max = min + 2 + tier + rng.int(2);
    return { kind: "weapon", name: RL.WEAPON_PREFIX[tier] + " " + base.name, dmg: [min, max] };
  }

  function makeArmor(rng, depth) {
    var maxTier = RL.ARMOR_PREFIX.length - 1;
    var tier = clamp(Math.floor((depth - 1) / 2), 0, maxTier);
    var baseIdx = clamp(tier + rng.range(0, 1), 0, RL.ARMOR_BASE.length - 1);
    var base = RL.ARMOR_BASE[baseIdx];
    return { kind: "armor", name: RL.ARMOR_PREFIX[tier] + " " + base.name, def: base.def + rng.int(2) };
  }

  function spawnItems(state, rng, depth) {
    var i, pos;
    // gold piles
    var goldPiles = 2 + rng.int(3);
    for (i = 0; i < goldPiles; i++) {
      pos = randomFloorTile(state, rng, 2);
      if (pos) {
        state.items.push({
          id: state.nextId++, kind: "gold", x: pos.x, y: pos.y,
          amount: rng.range(8, 20) + depth * rng.range(3, 8),
        });
      }
    }
    // potions
    var npotions = 1 + rng.int(2);
    for (i = 0; i < npotions; i++) {
      pos = randomFloorTile(state, rng, 2);
      if (!pos) continue;
      var roll = rng.next();
      var pt = roll < 0.6 ? "heal" : roll < 0.9 ? "mana" : "boon";
      var names = { heal: "Healing Potion", mana: "Potion of Mana", boon: "Brew of Boons" };
      state.items.push({ id: state.nextId++, kind: "potion", ptype: pt, name: names[pt], x: pos.x, y: pos.y });
    }
    // scrolls
    var nscrolls = rng.chance(0.75) ? 1 : 0;
    for (i = 0; i < nscrolls; i++) {
      pos = randomFloorTile(state, rng, 2);
      if (!pos) continue;
      var st = rng.pick(RL.SCROLL_TYPES);
      state.items.push({ id: state.nextId++, kind: "scroll", sid: st.id, name: st.name, x: pos.x, y: pos.y });
    }
    // equipment
    if (rng.chance(0.55)) {
      pos = randomFloorTile(state, rng, 2);
      if (pos) {
        var w = makeWeapon(rng, depth);
        w.x = pos.x; w.y = pos.y; w.id = state.nextId++;
        state.items.push(w);
      }
    }
    if (rng.chance(0.45)) {
      pos = randomFloorTile(state, rng, 2);
      if (pos) {
        var a = makeArmor(rng, depth);
        a.x = pos.x; a.y = pos.y; a.id = state.nextId++;
        state.items.push(a);
      }
    }
  }

  function placeAmulet(state, rng, depth) {
    // choose a room far from start (preferably not the stairs room)
    var rooms = state.map.rooms;
    var best = null, bestD = -1;
    for (var i = 1; i < rooms.length; i++) {
      var r = rooms[i];
      var d = cheb(r.cx, r.cy, state.map.start.x, state.map.start.y);
      if (d > bestD) { bestD = d; best = r; }
    }
    if (!best) best = rooms[rooms.length - 1];
    var ax = best.cx, ay = best.cy;
    state.items.push({ id: state.nextId++, kind: "amulet", name: "the Star Amulet", x: ax, y: ay });
    // guardian adjacent to the amulet
    var shuffled = rng.shuffle(DIRS8.slice());
    for (var j = 0; j < shuffled.length; j++) {
      var gx = ax + shuffled[j][0], gy = ay + shuffled[j][1];
      if (RL.tileAt(state.map, gx, gy) !== RL.FLOOR) continue;
      if (occupied(state, gx, gy)) continue;
      var def = RL.MONSTERS.guardian;
      var s = scaleMonster(def, CFG.AMULET_DEPTH);
      state.monsters.push({
        id: state.nextId++, type: "guardian", x: gx, y: gy,
        hp: s.hp, maxHp: s.hp, dmg: s.dmg, xp: s.xp,
        evd: def.evd, aggro: false, phase: 0,
      });
      break;
    }
  }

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

  Game.monsterName = function (mob) { return RL.MONSTERS[mob.type].name; };

  function monsterAt(state, x, y) {
    for (var i = 0; i < state.monsters.length; i++) {
      var m = state.monsters[i];
      if (m.hp > 0 && m.x === x && m.y === y) return m;
    }
    return null;
  }
  Game.monsterAt = monsterAt;

  function removeMonster(state, mob) {
    var i = state.monsters.indexOf(mob);
    if (i !== -1) state.monsters.splice(i, 1);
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

  // ---------------------------------------------------------------- items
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
        Game.log(state, "You take up the STAR AMULET! The dungeon tremors. YOU HAVE WON!", "lvl");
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
      // manual equip (free action)
      var slot = it.kind === "weapon" ? "weapon" : "armor";
      var old = p[slot];
      p[slot] = it.kind === "weapon"
        ? { name: it.name, dmg: it.dmg.slice() }
        : { name: it.name, def: it.def };
      removeFromInv(state, it);
      if (old) p.inv.push(old);
      Game.log(state, "You equip the " + it.name + ".", "loot");
      return false; // no turn consumed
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
        for (var t = 0; t < 400; t++) {
          var x = rng.range(1, CFG.MAP_W - 2), y = rng.range(1, CFG.MAP_H - 2);
          if (RL.tileAt(state.map, x, y) !== RL.FLOOR) continue;
          if (monsterAt(state, x, y)) continue;
          pos = { x: x, y: y }; break;
        }
        if (pos) {
          p.x = pos.x; p.y = pos.y;
          Game.log(state, "A whirl of forces tears you through space!", "spell");
        } else {
          Game.log(state, "The scroll fizzles.", "dim");
        }
      } else if (it.sid === "mapping") {
        state.map.explored.fill(1);
        Game.log(state, "The layout of the dungeon is burned into your mind.", "spell");
      } else if (it.sid === "fireball") {
        var dmg = 10 + 2 * state.depth;
        Game.log(state, "You read the scroll — fire erupts around visible foes!", "spell");
        var victims = state.monsters.slice();
        for (var v = 0; v < victims.length; v++) {
          var m = victims[v];
          if (!state.map.visible[RL.idx(m.x, m.y)]) continue;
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

  // ---------------------------------------------------------------- combat helpers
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
        if (!state.map.visible[RL.idx(mm.x, mm.y)]) continue;
        if (!RL.losClear(state.map.walls, p.x, p.y, mm.x, mm.y)) continue;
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

  function doDescend(state) {
    var p = state.player;
    if (p.x !== state.map.stairs.x || p.y !== state.map.stairs.y) {
      Game.log(state, "There are no stairs down here.", "dim");
      return false;
    }
    var nd = state.depth + 1;
    Game.buildLevel(state, nd);
    Game.log(state, "You descend the stairs. The air grows colder. (Depth " + nd + ")", "info");
    if (nd === CFG.AMULET_DEPTH) {
      Game.log(state, "You sense an ancient, starlit presence on this level...", "lvl");
    }
    state._needSave = true;
    return true;
  }

  // ---------------------------------------------------------------- monsters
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
      Game.log(state, "You have died. The deep claims another soul.", "death");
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
      Game.log(state, "You have died. The deep claims another soul.", "death");
    }
  }

  function stepToward(state, m, tx, ty) {
    var cur = cheb(m.x, m.y, tx, ty);
    var bestDir = null, bestCost = cur;
    for (var i = 0; i < DIRS8.length; i++) {
      var nx = m.x + DIRS8[i][0], ny = m.y + DIRS8[i][1];
      if (!RL.inBounds(nx, ny)) continue;
      if (RL.tileAt(state.map, nx, ny) !== RL.FLOOR) continue;
      if (monsterAt(state, nx, ny)) continue;
      var cost = cheb(nx, ny, tx, ty);
      if (cost < bestCost) { bestCost = cost; bestDir = DIRS8[i]; }
    }
    if (bestDir) { m.x += bestDir[0]; m.y += bestDir[1]; }
  }

  function wander(state, m) {
    var dir = DIRS8[state.rng.int(8)];
    var nx = m.x + dir[0], ny = m.y + dir[1];
    if (!RL.inBounds(nx, ny)) return;
    if (RL.tileAt(state.map, nx, ny) !== RL.FLOOR) return;
    if (monsterAt(state, nx, ny)) return;
    m.x = nx; m.y = ny;
  }

  function monsterTurns(state) {
    var p = state.player;
    for (var i = 0; i < state.monsters.length; i++) {
      var m = state.monsters[i];
      if (m.hp <= 0) continue;
      var def = RL.MONSTERS[m.type];
      if (def.slow && (state.turn + m.phase) % 2 !== 0) continue;

      var dist = cheb(m.x, m.y, p.x, p.y);
      var sees = dist <= 12 && RL.losClear(state.map.walls, m.x, m.y, p.x, p.y);
      if (sees) m.aggro = true;

      if (!m.aggro) {
        if (state.rng.chance(0.25)) wander(state, m);
        continue;
      }
      if (dist === 1) { monsterAttack(state, m); continue; }
      if (def.ranged && sees && dist <= 7) { monsterShoot(state, m); continue; }
      stepToward(state, m, p.x, p.y);
      if (state.over) return;
    }
  }

  // ---------------------------------------------------------------- turn engine
  function doMove(state, dx, dy) {
    var p = state.player;
    var nx = p.x + dx, ny = p.y + dy;
    if (!RL.inBounds(nx, ny)) return false;
    var mob = monsterAt(state, nx, ny);
    if (mob) { playerAttack(state, mob); return true; }
    if (RL.tileAt(state.map, nx, ny) !== RL.FLOOR) return false; // wall bump: free
    p.x = nx; p.y = ny;
    pickupAt(state, nx, ny);
    if (p.x === state.map.stairs.x && p.y === state.map.stairs.y) {
      Game.log(state, "Stairs down lead deeper. Press > to descend.", "info");
    }
    return true;
  }

  function endTurn(state) {
    var p = state.player;
    state.turn++;
    var d = Game.derived(state);
    // regen
    var hpEvery = p.vit >= 13 ? 4 : 6;
    if (state.turn % hpEvery === 0 && p.hp < d.maxHp) p.hp++;
    if (d.maxMana > 0 && state.turn % 3 === 0 && p.mana < d.maxMana) p.mana++;
    monsterTurns(state);
    if (!state.over) RL.computeFov(state.map, p.x, p.y);
  }

  /* Main entry point for player actions.
     action: {type:"move",dx,dy} | {type:"wait"} | {type:"cast",spell} | {type:"descend"}
     Returns true if the world changed and should be re-rendered. */
  Game.act = function (state, action) {
    if (state.over) return false;
    var acted = false;
    if (action.type === "move") acted = doMove(state, action.dx, action.dy);
    else if (action.type === "wait") acted = true;
    else if (action.type === "cast") acted = doCast(state, action.spell);
    else if (action.type === "descend") acted = doDescend(state);
    if (acted && !state.over) endTurn(state);
    return acted;
  };
})();