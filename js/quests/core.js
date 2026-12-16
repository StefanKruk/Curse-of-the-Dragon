/* ---------------------------------------------------------------------------
   quests/core.js - the quest engine, structured like js/achievements/core.js:

   - register(def): each quest lives in its own module next to this one and
     registers { id, type, mat?/mob?/ring?, n, gold, key? }.
   - assign(state): deals one quest per town, deterministically from the
     registered list (seeded ::quests stream); order of registration is the
     order of the old pool, so seeds keep their quests.
   - talk(state, q): offer / progress-report / turn-in lifecycle; turn-in
     consumes what a fetch quest needs, then pays the reward once.

   Quest instances (what the world offers) stay plain data in state.quests;
   active progress lives on the player. This file owns only behavior.
   DOM-free. Loaded after js/model.js; the game files call RL.Quests at
   runtime.
   --------------------------------------------------------------------------- */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var G = (RL.G = RL.G || {});

  // Frozen enum of quest types; register() rejects anything else at load.
  RL.QUEST_TYPE = Object.freeze({ FETCH: "fetch", KILL: "kill" });

  RL.Quests = {
    list: [],
    byId: {},

    register: function (def) {
      var known = false;
      for (var k in RL.QUEST_TYPE) if (RL.QUEST_TYPE[k] === def.type) known = true;
      if (!known) throw new Error("unknown quest type: " + def.type);
      this.list.push(def);
      this.byId[def.id] = def;
    },

    /* One quest per town, dealt deterministically from the registered list. */
    assign: function (state) {
      var qrng = RL.makeRng(state.seed + "::quests");
      var towns = state.map.towns;
      for (var t = 0; t < towns.length; t++) {
        var giver = null;
        for (var i = 0; i < state.npcs.length; i++) {
          if (state.npcs[i].kind === "villager" && state.npcs[i].town === t) { giver = state.npcs[i]; break; }
        }
        if (!giver) continue;
        var def = this.list[qrng.int(this.list.length)];
        state.quests.push({
          qid: "q" + t, questId: def.id, giverId: giver.id,
          n: def.n, gold: def.gold, key: !!def.key,
        });
      }
    },

    def: function (q) { return this.byId[q.questId]; },

    text: function (state, q) {
      var d = this.def(q);
      if (d.type === RL.QUEST_TYPE.FETCH) {
        return RL.t("quest.fetch", { n: d.n, mat: RL.t(RL.MATERIALS[d.mat].nameKey) });
      }
      return RL.t("quest.kill", { n: d.n, mob: RL.t(RL.MONSTERS[d.mob].name), ring: d.ring });
    },

    progress: function (state, q, active) {
      var d = this.def(q);
      if (d.type === RL.QUEST_TYPE.FETCH) return Math.min(RL.Game.countMat(state, d.mat), d.n);
      return Math.min(active.progress, d.n);
    },

    complete: function (state, q, active) {
      return this.progress(state, q, active) >= this.def(q).n;
    },

    /* Offer, progress report or turn-in when the player bumps the giver. */
    talk: function (state, q) {
      var p = state.player;
      var active = null, done = false, i;
      for (i = 0; i < p.quests.length; i++) if (p.quests[i].qid === q.qid) active = p.quests[i];
      for (i = 0; i < p.questsDone.length; i++) if (p.questsDone[i] === q.qid) done = true;
      if (done) { RL.Game.log(state, RL.t("quest.done"), "dim"); return; }
      if (!active) {
        p.quests.push({ qid: q.qid, progress: 0 });
        RL.Game.log(state, RL.t("quest.offer", { text: this.text(state, q) }), "npc");
        return;
      }
      if (!this.complete(state, q, active)) {
        RL.Game.log(state, RL.t("quest.progress", {
          text: this.text(state, q), have: this.progress(state, q, active), need: q.n,
        }), "dim");
        return;
      }
      // turn in: a fetch quest consumes its materials, then pays the reward once
      var d = this.def(q);
      if (d.type === RL.QUEST_TYPE.FETCH) {
        var need = d.n;
        for (var mi = p.inv.length - 1; mi >= 0 && need > 0; mi--) {
          var it = p.inv[mi];
          if (it.kind === "material" && it.mat === d.mat) {
            var take = Math.min(need, it.count || 1);
            it.count = (it.count || 1) - take;
            need -= take;
            if (it.count <= 0) p.inv.splice(mi, 1);
          }
        }
      }
      p.gold += q.gold;
      if (q.key) p.inv.push({ kind: "key", nameKey: "item.key" });
      for (i = 0; i < p.quests.length; i++) {
        if (p.quests[i].qid === q.qid) { p.quests.splice(i, 1); break; }
      }
      p.questsDone.push(q.qid);
      G.sfx("gold");
      RL.Game.log(state, RL.t("quest.reward", { gold: q.gold }), "loot");
    },
  };
})();
