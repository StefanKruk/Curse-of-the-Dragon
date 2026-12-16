/* ---------------------------------------------------------------------------
   Achievement engine (abstract core).

   Each achievement is its own module file in this folder and registers
   itself: id, nameKey, goal, progress(state) and check(state). The engine
   owns the registry, the persistence (localStorage keys of their own, so
   permadeath never wipes them) and evaluation: after every player action the
   game calls RL.Achievements.evaluate(state), which unlocks whatever
   condition now holds. DOM-free, like the rest of the rule core.
   --------------------------------------------------------------------------- */
(function () {
  var ACHV_KEY = "curse-of-dragon-achv";
  var SCORE_KEY = "curse-of-dragon-score";

  RL.Achievements = {
    list: [],      // registration order, one entry per achievement module
    byId: {},
    unlocked: {},
    score: 0,

    register: function (def) {
      if (!def || !def.id || this.byId[def.id]) return; // first registration wins
      if (typeof def.progress !== "function") def.progress = function () { return 0; };
      if (typeof def.check !== "function") def.check = function () { return false; };
      def.goal = def.goal || 1;
      this.list.push(def);
      this.byId[def.id] = def;
    },

    load: function () {
      try {
        var a = localStorage.getItem(ACHV_KEY);
        if (a) this.unlocked = JSON.parse(a);
        var s = localStorage.getItem(SCORE_KEY);
        if (s) this.score = JSON.parse(s);
      } catch (e) { /* ignore */ }
    },
    persist: function () {
      try { localStorage.setItem(ACHV_KEY, JSON.stringify(this.unlocked)); } catch (e) { /* ignore */ }
    },
    unlock: function (name) {
      if (this.unlocked[name]) return;
      this.unlocked[name] = true;
      this.persist();
    },

    /* Run every registered condition against the state and unlock the ones
       that now hold. Returns the ids unlocked by this pass. */
    evaluate: function (state) {
      var got = [];
      for (var i = 0; i < this.list.length; i++) {
        var def = this.list[i];
        if (this.unlocked[def.id]) continue;
        if (def.check(state)) { this.unlock(def.id); got.push(def.id); }
      }
      return got;
    },

    /* How far one achievement currently is, clamped to its goal. */
    progressOf: function (state, id) {
      var def = this.byId[id];
      if (!def) return 0;
      return Math.min(def.goal, def.progress(state));
    },

    count: function () { return Object.keys(this.unlocked).length; },
    addScore: function (delta) {
      this.score += delta;
      try { localStorage.setItem(SCORE_KEY, JSON.stringify(this.score)); } catch (e) { /* ignore */ }
    },
    getScore: function () { return this.score; },
  };

  RL.Achievements.load();
})();
