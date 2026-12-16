/* ---------------------------------------------------------------------------
   storage.js - the single gateway to localStorage (repository/adapter pattern).

   Every persistence key lives in KEYS below, and every read/write goes through
   the safe accessors (try/catch included), so private-browsing modes, disabled
   storage or quota errors degrade gracefully instead of throwing. Two flavors:

     get/set      JSON values (objects, numbers, booleans)
     getRaw/setRaw  plain strings (payloads and "0"/"1" flags keep their
                    historical on-disk format)

   DOM-free: headless tests shim localStorage and drive this like the rest.
   --------------------------------------------------------------------------- */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});

  RL.Storage = {
    KEYS: {
      save: "curse-of-dragon-save",
      legacySave: "seeded-deep-save-v2", // pre-rename key, migrated on first use
      achv: "curse-of-dragon-achv",
      score: "curse-of-dragon-score",
      lang: "curse-of-dragon-lang",
      sound: "curse-of-dragon-sound",
      music: "curse-of-dragon-music",
    },

    /* JSON value, or `fallback` when missing/unreadable/corrupt. */
    get: function (key, fallback) {
      try {
        var raw = localStorage.getItem(key);
        if (raw === null) return fallback;
        return JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; }
      catch (e) { return false; }
    },

    /* Plain string, or `fallback` when missing/unreadable. */
    getRaw: function (key, fallback) {
      try {
        var raw = localStorage.getItem(key);
        return raw === null ? fallback : raw;
      } catch (e) { return fallback; }
    },
    setRaw: function (key, value) {
      try { localStorage.setItem(key, value); return true; }
      catch (e) { return false; }
    },

    remove: function (key) {
      try { localStorage.removeItem(key); return true; }
      catch (e) { return false; }
    },

    /* All stored keys (diagnostics / pruning). */
    keys: function () {
      var out = [];
      try {
        for (var i = 0; i < localStorage.length; i++) out.push(localStorage.key(i));
      } catch (e) { /* ignore */ }
      return out;
    },
  };
})();
