/* save.js - save/load game state to localStorage (format v5).
   v2/v3/v4/v5 payloads are all accepted: v2 saves migrate gear slots to
   empty and regenerate gather nodes fresh (all ready); saves from the
   pre-rename "seeded-deep-save-v2" key are migrated to the current key on
   first use; ancient v1 fossils (unloadable by any current code) are pruned.
   The payload shape is defined in js/schema.js (the "save" field spec). */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
  var World = RL.World;
  var SAVE_KEY = "curse-of-dragon-save";
  var LEGACY_KEY = "seeded-deep-save-v2"; // pre-rename key, migrated once
  var SAVE_VERSION = 5;

  // v2/v3/v4 payloads are all accepted structurally; the mapW/mapH check
  // below is what actually rejects saves from a differently-sized world.
  function versionOk(v) { return v === SAVE_VERSION || v === 4 || v === 3 || v === 2; }

  /* Raw save payload: current key first, then the legacy key (migrating
     its content over and removing the old entry). */
  function rawSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (raw) return raw;
      var legacy = localStorage.getItem(LEGACY_KEY);
      if (!legacy) return null;
      localStorage.setItem(SAVE_KEY, legacy);
      localStorage.removeItem(LEGACY_KEY);
      return legacy;
    } catch (e) { return null; }
  }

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
    // phase-4 optional fields default for older saves
    if (p.quests == null) p.quests = [];
    if (p.questsDone == null) p.questsDone = [];
    if (p.statuses == null) p.statuses = [];
    if (p.cds == null) p.cds = {};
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

  /* Remove fossil entries from ancient versions that no current code can
     load - they only ever confuse the storage view. */
  Save.prune = function () {
    try {
      var doomed = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (/^seeded-deep-save-(v0|v1)$/.test(k)) doomed.push(k);
      }
      for (var d = 0; d < doomed.length; d++) localStorage.removeItem(doomed[d]);
    } catch (e) { /* ignore */ }
  };

  Save.has = function () {
    try { return !!rawSave(); } catch (e) { return false; }
  };

  Save.info = function () {
    try {
      var raw = rawSave();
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
      openedDoors: state.openedDoors || [],
      hunterSpawned: state.hunterSpawned || false,
      lastPhase: state.lastPhase || 0,
      slainBosses: state.slainBosses || [],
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
      var raw = rawSave();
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
        dungeons: gen.dungeons || [],
        puzzles: gen.puzzles || [],
        quests: [],
        openedDoors: data.openedDoors || [],
        hunterSpawned: data.hunterSpawned || false,
        lastPhase: data.lastPhase || 0,
        slainBosses: data.slainBosses || [],
        monsters: data.monsters || [],
        items: data.items || [],
        npcs: data.npcs || [],
        shops: data.shops || [],
        nodes: nodes,
        msgs: [],
        over: false,
      };
      // regenerate the quest pool deterministically from the seed: the save
      // carries per-player progress, not the world's offer list
      RL.Game.assignQuests(state);
      // re-open the doors that were unlocked in the previous run
      for (var oi = 0; oi < state.openedDoors.length; oi++) {
        var od = state.dungeons[state.openedDoors[oi]];
        if (!od) continue;
        var oIdx = World.idx(od.doorX, od.doorY);
        state.map.biome[oIdx] = 14;
        state.map.pass[oIdx] = 1;
      }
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