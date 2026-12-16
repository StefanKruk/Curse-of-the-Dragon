/* game/combat.js - Combat and its consequences: derived stats, hit chance, player
     attacks, spells and abilities, monster AI and turns, status effects,
     kills, uniques dropping from tied bosses, xp and leveling.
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
  var clamp = G.clamp, cheb = G.cheb, sfx = G.sfx, DIRS8 = G.DIRS8;
  var dropItem = G.dropItem, monsterAt = G.monsterAt, npcAt = G.npcAt;
  var itemName = Game.itemName;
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
      var d2 = RL.Quests.def(q2);
      if (d2.type !== RL.QUEST_TYPE.KILL || d2.mob !== mob.type) continue;
      if (Game.ringAt(state, mob.x, mob.y) < d2.ring) continue;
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
  G.playerAttack = playerAttack; G.doCast = doCast; G.doAbility = doAbility;
  G.monsterTurns = monsterTurns; G.npcTurns = npcTurns;
  G.tickStatuses = tickStatuses; G.killMonster = killMonster;
})();
