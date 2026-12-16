/* game/items.js - Item factories (weapons, armor, gear, potions, scrolls, gold), pricing,
     the pack (stacking, addToInv, consumeOne) and everything that touches a
     carried item: pickup, equip, auto-equip, use.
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
  var clamp = G.clamp, sfx = G.sfx;
  var dropItem = G.dropItem, monsterAt = G.monsterAt;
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


  function itemName(it) {
    return it.nameKey ? RL.t(it.nameKey) : it.name;
  }
  Game.itemName = itemName;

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
          if (m.hp <= 0) G.killMonster(state, m, "lead.fireballs");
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

  G.priceItem = priceItem; G.potionItem = potionItem;
  G.goldItem = goldItem; G.scrollItem = scrollItem;
  G.consumeOne = consumeOne; G.pickupAt = pickupAt;
  G.slotOf = slotOf; G.removeFromInv = removeFromInv;
  G.equipCopy = equipCopy; G.tryAutoEquip = tryAutoEquip;
})();
