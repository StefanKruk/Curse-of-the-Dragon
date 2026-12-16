/* ---------------------------------------------------------------------------
   schema.js - the authoritative shape of every data object the core passes
   around. Two layers:

   1. JSDoc typedefs below: the human-readable contract (fields, types,
      meaning). Keep them in sync with the field table.
   2. RL.Schema.fields + RL.Schema.check/validateState/validateSave: the same
      contract in machine-readable form. The smoke suite validates live
      states and save payloads against it, so a field that appears, moves or
      disappears breaks the tests instead of a save migration.

   DOM-free like the rest of the rule core.
   --------------------------------------------------------------------------- */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});

  /* ---------------------------------------------------------------- typedefs
     @typedef {Object} Player
     @property {string}  cls        class key (warrior|rogue|mage|necromancer|...)
     @property {number}  x,y        position on the map
     @property {number}  str,dex,int,vit   base stats
     @property {number}  level,xp,points   progression
     @property {number}  hp,mana    current resources
     @property {number}  gold,kills  wallet and kill count
     @property {Object}  weapon     equipped weapon {kind,name,dmg[],plus?,uid?,speed?,ench?}
     @property {Object}  armor      equipped armor  {kind,name,def,plus?,uid?,ench?}
     @property {?Object} head,hands,feet   slot gear or null
     @property {Array}   inv        pack items (no x/y/id while carried)
     @property {Array}   quests     active quests [{qid,progress}]
     @property {Array}   questsDone completed quest ids
     @property {Array}   statuses   buff statuses on the player (e.g. bone shield)
     @property {Object}  cds        abilityId -> turn it becomes usable again
     @property {boolean} amuletTaken,victory   run outcome flags

     @typedef {Object} Monster
     @property {number}  id,x,y,hp,maxHp,xp,evd,phase
     @property {string}  type       key into RL.MONSTERS
     @property {Array}   dmg        [min,max] scaled for tier/elite
     @property {boolean} aggro,elite,hunter
     @property {Array}   statuses?  active status effects [{id,turns,power}]
     @property {boolean} nightSpawn?  true for nightfall creatures

     @typedef {Object} GroundItem   an item lying on the map
     @property {number}  id,x,y
     @property {string}  kind       weapon|armor|gear|potion|scroll|material|key|sigil|gold
     @property {string}  nameKey   display key (translated at render)
     @property {*}       ...kind-specific: dmg[], def, slot, ptype, sid, mat,
                              count, price, amount, uid, plus, ench

     @typedef {Object} Npc
     @property {number}  id,x,y,town
     @property {string}  kind       merchant|smith|wizard|inn|villager
     @property {string}  name      display key

     @typedef {Object} Shop
     @property {string}  kind       merchant|smith|wizard
     @property {number}  town      town index this shop belongs to
     @property {Array}   stock     items with a price

     @typedef {Object} Node        a gather node with live state
     @property {number}  id,x,y,respawnAt
     @property {string}  kind       ore|herb
     @property {boolean} ready

     @typedef {Object} Dungeon
     @property {number}  id,tier,x0,y0,x1,y1,doorX,doorY
     @property {string}  nameKey
     @property {string}  boss?     type key of the guardian boss (arc dungeons)

     @typedef {Object} GameMap
     @property {Uint8Array} pass,explored,visible
     @property {Uint8Array|Array} biome
     @property {Array} towns,buildings
     @property {Object} shrine

     @typedef {Object} State       the whole run
     @property {string}  seed
     @property {number}  turn,nextId
     @property {Object}  rng       seeded stream (sfc32 state a,b,c,d + methods)
     @property {Player}  player
     @property {GameMap} map
     @property {Array}   monsters,items,npcs,shops,nodes,quests,msgs,dungeons,puzzles,openedDoors,slainBosses
     @property {boolean} over
     @property {boolean} hunterSpawned?   one-way hunter flag
     @property {number}  lastPhase?       night-transition tracker (save-persisted)

     @typedef {Object} SavePayload  what save.js writes (format v5)
     @property {number}  v,mapW,mapH,when,turn,nextId
     @property {string}  seed,region,exploredB64
     @property {Object}  rng,player
     @property {Array}   monsters,items,npcs,shops
     @property {Array}   nodes?,openedDoors?,slainBosses?
     @property {boolean} hunterSpawned?
     @property {number}  lastPhase?
     --------------------------------------------------------------------------- */

  var T = {
    number: function (v) { return typeof v === "number" && isFinite(v); },
    string: function (v) { return typeof v === "string"; },
    boolean: function (v) { return typeof v === "boolean"; },
    object: function (v) { return v !== null && typeof v === "object" && !Array.isArray(v); },
    array: function (v) { return Array.isArray(v); },
    bytes: function (v) { return v instanceof Uint8Array; },
  };

  // field spec: { n: name, t: type, opt?: optional, null?: null allowed }
  RL.Schema = {
    types: T,
    fields: {
      state: [
        { n: "seed", t: "string" }, { n: "turn", t: "number" }, { n: "nextId", t: "number" },
        { n: "rng", t: "object" }, { n: "player", t: "object" }, { n: "map", t: "object" },
        { n: "monsters", t: "array" }, { n: "items", t: "array" }, { n: "npcs", t: "array" },
        { n: "shops", t: "array" }, { n: "nodes", t: "array" }, { n: "msgs", t: "array" },
        { n: "quests", t: "array" }, { n: "dungeons", t: "array" }, { n: "puzzles", t: "array" },
        { n: "openedDoors", t: "array" }, { n: "slainBosses", t: "array" },
        { n: "over", t: "boolean" },
        { n: "hunterSpawned", t: "boolean", opt: true }, { n: "lastPhase", t: "number", opt: true },
      ],
      map: [
        { n: "pass", t: "bytes" }, { n: "biome", t: "bytes" },
        { n: "explored", t: "bytes" }, { n: "visible", t: "bytes" },
        { n: "towns", t: "array" }, { n: "shrine", t: "object" }, { n: "buildings", t: "array" },
      ],
      player: [
        { n: "cls", t: "string" }, { n: "x", t: "number" }, { n: "y", t: "number" },
        { n: "str", t: "number" }, { n: "dex", t: "number" }, { n: "int", t: "number" },
        { n: "vit", t: "number" }, { n: "level", t: "number" }, { n: "xp", t: "number" },
        { n: "points", t: "number" }, { n: "hp", t: "number" }, { n: "mana", t: "number" },
        { n: "gold", t: "number" }, { n: "kills", t: "number" },
        { n: "weapon", t: "object" }, { n: "armor", t: "object" },
        { n: "head", t: "object", null: true }, { n: "hands", t: "object", null: true },
        { n: "feet", t: "object", null: true },
        { n: "inv", t: "array" },
        { n: "quests", t: "array", opt: true }, { n: "questsDone", t: "array", opt: true },
        { n: "statuses", t: "array", opt: true }, { n: "cds", t: "object", opt: true },
        { n: "amuletTaken", t: "boolean", opt: true }, { n: "victory", t: "boolean", opt: true },
      ],
      monster: [
        { n: "id", t: "number" }, { n: "type", t: "string" }, { n: "x", t: "number" },
        { n: "y", t: "number" }, { n: "hp", t: "number" }, { n: "maxHp", t: "number" },
        { n: "dmg", t: "array" }, { n: "xp", t: "number" }, { n: "evd", t: "number" },
        { n: "aggro", t: "boolean" }, { n: "phase", t: "number" }, { n: "elite", t: "boolean" },
        { n: "hunter", t: "boolean" },
        { n: "statuses", t: "array", opt: true }, { n: "nightSpawn", t: "boolean", opt: true },
      ],
      npc: [
        { n: "id", t: "number" }, { n: "kind", t: "string" }, { n: "town", t: "number" },
        { n: "x", t: "number" }, { n: "y", t: "number" }, { n: "name", t: "string" },
      ],
      shop: [
        { n: "kind", t: "string" }, { n: "town", t: "number" }, { n: "stock", t: "array" },
      ],
      node: [
        { n: "id", t: "number" }, { n: "x", t: "number" }, { n: "y", t: "number" },
        { n: "kind", t: "string" }, { n: "ready", t: "boolean" }, { n: "respawnAt", t: "number" },
      ],
      dungeon: [
        { n: "id", t: "number" }, { n: "tier", t: "number" }, { n: "nameKey", t: "string" },
        { n: "x0", t: "number" }, { n: "y0", t: "number" }, { n: "x1", t: "number" },
        { n: "y1", t: "number" }, { n: "doorX", t: "number" }, { n: "doorY", t: "number" },
        { n: "boss", t: "string", opt: true },
      ],
      groundItem: [
        { n: "id", t: "number" }, { n: "kind", t: "string" }, { n: "x", t: "number" },
        { n: "y", t: "number" },
      ],
      save: [
        { n: "v", t: "number" }, { n: "mapW", t: "number" }, { n: "mapH", t: "number" },
        { n: "when", t: "number" }, { n: "seed", t: "string" }, { n: "turn", t: "number" },
        { n: "nextId", t: "number" }, { n: "region", t: "string" }, { n: "rng", t: "object" },
        { n: "player", t: "object" }, { n: "monsters", t: "array" }, { n: "items", t: "array" },
        { n: "npcs", t: "array" }, { n: "shops", t: "array" }, { n: "exploredB64", t: "string" },
        { n: "nodes", t: "array", opt: true }, { n: "openedDoors", t: "array", opt: true },
        { n: "slainBosses", t: "array", opt: true },
        { n: "hunterSpawned", t: "boolean", opt: true }, { n: "lastPhase", t: "number", opt: true },
      ],
    },

    /* Check one object against one field spec. Returns { ok, missing, wrong }. */
    check: function (obj, kind) {
      var res = { ok: true, missing: [], wrong: [] };
      var specs = this.fields[kind];
      if (!specs) return { ok: false, missing: ["<no spec: " + kind + ">"], wrong: [] };
      if (obj === null || typeof obj !== "object") {
        return { ok: false, missing: ["<" + kind + ">"], wrong: [] };
      }
      for (var i = 0; i < specs.length; i++) {
        var f = specs[i];
        var v = obj[f.n];
        if (v === undefined) {
          if (!f.opt) res.missing.push(kind + "." + f.n);
          continue;
        }
        if (v === null) {
          if (!f.null) res.wrong.push(kind + "." + f.n);
          continue;
        }
        if (!T[f.t](v)) res.wrong.push(kind + "." + f.n + " (" + f.t + ")");
      }
      res.ok = res.missing.length === 0 && res.wrong.length === 0;
      return res;
    },

    merge: function (a, b) {
      return {
        ok: a.ok && b.ok,
        missing: a.missing.concat(b.missing),
        wrong: a.wrong.concat(b.wrong),
      };
    },

    /* Validate a live run: the state itself plus its nested player, map and
       every monster / ground item / npc / shop / node / dungeon. */
    validateState: function (state) {
      var res = this.check(state, "state");
      if (!state) return res;
      res = this.merge(res, this.check(state.map, "map"));
      res = this.merge(res, this.check(state.player, "player"));
      var lists = [
        ["monster", state.monsters], ["groundItem", state.items], ["npc", state.npcs],
        ["shop", state.shops], ["node", state.nodes], ["dungeon", state.dungeons],
      ];
      for (var li = 0; li < lists.length; li++) {
        var kind = lists[li][0], arr = lists[li][1] || [];
        for (var i = 0; i < arr.length; i++) res = this.merge(res, this.check(arr[i], kind));
      }
      return res;
    },

    /* Validate a raw save payload (pre-migration). */
    validateSave: function (payload) { return this.check(payload, "save"); },
  };
})();
