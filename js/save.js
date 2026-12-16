/* save.js - save/load game state to localStorage. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
  var SAVE_KEY = "seeded-deep-save-v1";
  var SAVE_VERSION = 1;

  // --- base64 helpers for Uint8Array ---
  function b64FromBytes(u8) {
    var s = "";
    var CHUNK = 8192;
    for (var i = 0; i < u8.length; i += CHUNK) {
      s += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK));
    }
    return btoa(s);
  }
  function bytesFromB64(b64) {
    var s = atob(b64);
    var u8 = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    return u8;
  }

  var Save = (RL.Save = {});

  Save.has = function () {
    try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
  };

  Save.info = function () {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (data.v !== SAVE_VERSION || data.mapW !== CFG.MAP_W || data.mapH !== CFG.MAP_H) {
        return { incompatible: true };
      }
      return {
        seed: data.seed,
        cls: data.player.cls,
        depth: data.depth,
        level: data.player.level,
        turn: data.turn,
        gold: data.player.gold,
        when: data.when,
      };
    } catch (e) {
      return null;
    }
  };

  Save.serialize = function (state) {
    return JSON.stringify({
      v: SAVE_VERSION,
      mapW: CFG.MAP_W,
      mapH: CFG.MAP_H,
      when: Date.now(),
      seed: state.seed,
      depth: state.depth,
      turn: state.turn,
      nextId: state.nextId,
      rng: { a: state.rng.a, b: state.rng.b, c: state.rng.c, d: state.rng.d },
      player: state.player,
      monsters: state.monsters,
      items: state.items,
      exploredB64: b64FromBytes(state.map.explored),
    });
  };

  Save.write = function (state) {
    try {
      localStorage.setItem(SAVE_KEY, Save.serialize(state));
      return true;
    } catch (e) {
      return false;
    }
  };

  /* Rebuild a playable state from the save. Returns null on failure. */
  Save.read = function () {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (data.v !== SAVE_VERSION || data.mapW !== CFG.MAP_W || data.mapH !== CFG.MAP_H) {
        return null;
      }
      // Regenerate the level shell deterministically from seed+depth,
      // then overwrite fog-of-war memory from the save.
      var state = {
        seed: data.seed,
        depth: data.depth,
        turn: data.turn,
        nextId: data.nextId,
        rng: RL.sfc32(data.rng.a, data.rng.b, data.rng.c, data.rng.d),
        player: data.player,
        map: null,
        monsters: data.monsters || [],
        items: data.items || [],
        msgs: [],
        over: false,
      };
      var gen = RL.generateLevel(data.seed, data.depth);
      state.map = {
        walls: gen.walls,
        explored: bytesFromB64(data.exploredB64),
        visible: new Uint8Array(CFG.MAP_W * CFG.MAP_H),
        rooms: gen.rooms,
        stairs: gen.stairs,
        start: gen.start,
      };
      if (state.map.explored.length !== CFG.MAP_W * CFG.MAP_H) return null;
      RL.computeFov(state.map, state.player.x, state.player.y);
      RL.Game.log(state, "Game resumed. Seed: " + state.seed + " (depth " + state.depth + ")", "info");
      return state;
    } catch (e) {
      return null;
    }
  };

  Save.clear = function () {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
  };
})();