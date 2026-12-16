/* game/economy.js - Trade and services: shop stock generation, buying and selling,
     smith upgrades, wizard enchanting, the inn (rest and brewing), the
     quest pool (offers, progress, turn-in) and talking to NPCs.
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
  var sfx = G.sfx, priceItem = G.priceItem, consumeOne = G.consumeOne;
  var countMat = Game.countMat;
  var armorItem = Game.armorItem, gearItem = Game.gearItem;
  var itemName = Game.itemName, stackKey = Game.stackKey;
  var slotOf = G.slotOf, removeFromInv = G.removeFromInv;
  var equipCopy = G.equipCopy, tryAutoEquip = G.tryAutoEquip;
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
  Game.merchantStock = merchantStock; Game.smithStock = smithStock;
  Game.wizardStock = wizardStock;
})();
