/* save.js - save/load game state to localStorage (open-world format v3).
   v2 saves are migrated on load: gear slots default to empty and gather
   nodes are regenerated fresh (all ready). */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
  var World = RL.World;
  var SAVE_KEY = "seeded-deep-save-v2"; // key kept from v2 for continuity
  var SAVE_VERSION = 3;

  function versionOk(v) { return v === SAVE_VERSION || v === 2; }

  /* Fresh node list with live state, ids continuing after `startId`. */
  function freshNodes(gen, startId) {
    var out = [], id = startId;
    var src = gen.nodes || [];
    for (var i = 0; i < src.length; i++) {
      out.push({ id: id++, x: src[i].x, y: src[i].y, kind: src[i].kind, ready: true, respawnAt: 0 });
    }
    return out;
  }

  /* Old saves lack slot fields and item kinds on equipped copies. */
  function migratePlayer(p) {
    if (p.head == null) p.head = null;
    if (p.hands == null) p.hands = null;
    if (p.feet == null) p.feet = null;
    if (p.weapon && !p.weapon.kind) p.weapon.kind = "weapon";
    if (p.armor && !p.armor.kind) p.armor.kind = "armor";
    return p;
  }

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
      if (!versionOk(data.v) || data.mapW !== CFG.MAP_W || data.mapH !== CFG.MAP_H) {
        return { incompatible: true };
      }
      return {
        seed: data.seed,
        cls: data.player.cls,
        level: data.player.level,
        turn: data.turn,
        gold: data.player.gold,
        region: data.region || "?",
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
      turn: state.turn,
      nextId: state.nextId,
      region: RL.Game.regionName(state),
      rng: { a: state.rng.a, b: state.rng.b, c: state.rng.c, d: state.rng.d },
      player: state.player,
      monsters: state.monsters,
      items: state.items,
      npcs: state.npcs,
      shops: state.shops,
      nodes: state.nodes || [],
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

  /* Rebuild a playable state from the save. Returns null on failure.
     Terrain is regenerated deterministically from the seed; fog-of-war,
     entities and shops come from the save. */
  Save.read = function () {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!versionOk(data.v) || data.mapW !== CFG.MAP_W || data.mapH !== CFG.MAP_H) {
        return null;
      }
      var gen = World.generate(data.seed);
      var explored = bytesFromB64(data.exploredB64);
      if (explored.length !== CFG.MAP_W * CFG.MAP_H) return null;
      migratePlayer(data.player);

      // v3 saves carry node state; older ones get fresh (all-ready) nodes
      var nodes = data.nodes;
      var nextId = data.nextId;
      if (!nodes || !nodes.length) {
        nodes = freshNodes(gen, nextId);
        nextId = Math.max(nextId, nextId + nodes.length);
      }

      var state = {
        seed: data.seed,
        turn: data.turn,
        nextId: nextId,
        rng: RL.sfc32(data.rng.a, data.rng.b, data.rng.c, data.rng.d),
        player: data.player,
        map: {
          pass: gen.pass,
          biome: gen.biome,
          explored: explored,
          visible: new Uint8Array(CFG.MAP_W * CFG.MAP_H),
          towns: gen.towns,
          shrine: gen.shrine,
          buildings: gen.buildings,
        },
        monsters: data.monsters || [],
        items: data.items || [],
        npcs: data.npcs || [],
        shops: data.shops || [],
        nodes: nodes,
        msgs: [],
        over: false,
      };
      World.computeFov(state.map, state.player.x, state.player.y);
      RL.Game.log(state, "Game resumed. Seed: " + state.seed + " (" + (data.region || "the wilds") + ")", "info");
      return state;
    } catch (e) {
      return null;
    }
  };

  Save.clear = function () {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
  };
})();