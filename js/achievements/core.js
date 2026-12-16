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
  // persistence goes through RL.Storage; unlocks are announced on the event
  // bus so browser-side feedback (logs, sfx) stays out of the engine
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
      this.unlocked = RL.Storage.get(RL.Storage.KEYS.achv, {}) || {};
      this.score = RL.Storage.get(RL.Storage.KEYS.score, 0) || 0;
    },
    persist: function () {
      RL.Storage.set(RL.Storage.KEYS.achv, this.unlocked);
    },
    unlock: function (name) {
      if (this.unlocked[name]) return;
      this.unlocked[name] = true;
      this.persist();
      RL.Events.emit("achv:unlocked", { id: name });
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
      RL.Storage.set(RL.Storage.KEYS.score, this.score);
    },
    getScore: function () { return this.score; },
  };

  RL.Achievements.load();
})();
