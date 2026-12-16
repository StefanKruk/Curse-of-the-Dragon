/* ---------------------------------------------------------------------------
   schema.js - the authoritative shape of every data object the core passes
   around, written as plain JavaScript objects (see MDN's "Working with
   objects": https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Working_with_objects).

   Structure:
   - SchemaType: a class (MDN "Classes":
     https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes);
     each data object (state, player, monster, ...) gets one instance whose
     `fields` property is a frozen plain object mapping field name -> field
     descriptor object ({ type, optional?, nullable? }). Methods live on the
     class body, shared by every instance.
   - RL.Schema: the public object - holds the `types` object of SchemaType
     instances, a getter enumerating the kind names, and the validation
     entry points (check / validateState / validateSave).

   Field enumeration uses Object.keys / Object.hasOwn per the guide's
   "Enumerating properties" section. The JSDoc typedefs below remain the
   human-readable contract; the objects below are the machine-checked one.
   The smoke suite validates live states and save payloads against them.

   DOM-free: headless tests shim localStorage and drive this like the rest.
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
     @property {Uint8Array} biome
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

  // ---------------------------------------------------------- type predicates
  var TYPES = {
    number: function (v) { return typeof v === "number" && isFinite(v); },
    string: function (v) { return typeof v === "string"; },
    boolean: function (v) { return typeof v === "boolean"; },
    object: function (v) { return v !== null && typeof v === "object" && !Array.isArray(v); },
    array: function (v) { return Array.isArray(v); },
    bytes: function (v) { return v instanceof Uint8Array; },
  };

  // ---------------------------------------------------------- SchemaType
  /* One instance per data object, expressed as a class (MDN "Classes"):
     the constructor freezes the field map, methods live on the class body.
     `fields` is a frozen plain object (name -> descriptor object); shorthand
     string specs are normalized into descriptor objects so every field has
     the same shape. */
  class SchemaType {
    constructor(name, fields) {
      this.name = name;
      this.fields = Object.freeze(this.normalize(fields));
    }

    /* Shorthand string specs become descriptor objects; every field is frozen. */
    normalize(fields) {
      var out = {};
      var keys = Object.keys(fields);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var spec = fields[k];
        out[k] = Object.freeze(typeof spec === "string" ? { type: spec } : spec);
      }
      return out;
    }

    /* Own field names of this schema (enumerating properties, MDN style). */
    fieldNames() {
      return Object.keys(this.fields);
    }

    /* Check one object against this schema: { ok, missing, wrong }. */
    check(obj) {
      var res = { ok: true, missing: [], wrong: [] };
      if (obj === null || typeof obj !== "object") {
        return { ok: false, missing: ["<" + this.name + ">"], wrong: [] };
      }
      var names = this.fieldNames();
      for (var i = 0; i < names.length; i++) {
        var name = names[i];
        var spec = this.fields[name];
        if (!Object.hasOwn(obj, name) || obj[name] === undefined) {
          if (!spec.optional) res.missing.push(this.name + "." + name);
          continue;
        }
        var v = obj[name];
        if (v === null) {
          if (!spec.nullable) res.wrong.push(this.name + "." + name);
          continue;
        }
        var test = TYPES[spec.type];
        if (!test || !test(v)) res.wrong.push(this.name + "." + name + " (" + spec.type + ")");
      }
      res.ok = res.missing.length === 0 && res.wrong.length === 0;
      return res;
    }
  }

  // ---------------------------------------------------------- the type object
  RL.Schema = {
    TYPES: TYPES,

    /* One SchemaType object per data object of the game. */
    types: {
      state: new SchemaType("state", {
        seed: "string", turn: "number", nextId: "number",
        rng: "object", player: "object", map: "object",
        monsters: "array", items: "array", npcs: "array", shops: "array",
        nodes: "array", msgs: "array", quests: "array", dungeons: "array",
        puzzles: "array", openedDoors: "array", slainBosses: "array",
        over: "boolean",
        hunterSpawned: { type: "boolean", optional: true },
        lastPhase: { type: "number", optional: true },
      }),
      map: new SchemaType("map", {
        pass: "bytes", biome: "bytes", explored: "bytes", visible: "bytes",
        towns: "array", shrine: "object", buildings: "array",
      }),
      player: new SchemaType("player", {
        cls: "string", x: "number", y: "number",
        str: "number", dex: "number", int: "number", vit: "number",
        level: "number", xp: "number", points: "number",
        hp: "number", mana: "number", gold: "number", kills: "number",
        weapon: "object", armor: "object",
        head: { type: "object", nullable: true },
        hands: { type: "object", nullable: true },
        feet: { type: "object", nullable: true },
        inv: "array",
        quests: { type: "array", optional: true },
        questsDone: { type: "array", optional: true },
        statuses: { type: "array", optional: true },
        cds: { type: "object", optional: true },
        amuletTaken: { type: "boolean", optional: true },
        victory: { type: "boolean", optional: true },
      }),
      monster: new SchemaType("monster", {
        id: "number", type: "string", x: "number", y: "number",
        hp: "number", maxHp: "number", dmg: "array", xp: "number",
        evd: "number", aggro: "boolean", phase: "number",
        elite: "boolean", hunter: "boolean",
        statuses: { type: "array", optional: true },
        nightSpawn: { type: "boolean", optional: true },
      }),
      npc: new SchemaType("npc", {
        id: "number", kind: "string", town: "number",
        x: "number", y: "number", name: "string",
      }),
      shop: new SchemaType("shop", {
        kind: "string", town: "number", stock: "array",
      }),
      node: new SchemaType("node", {
        id: "number", x: "number", y: "number", kind: "string",
        ready: "boolean", respawnAt: "number",
      }),
      dungeon: new SchemaType("dungeon", {
        id: "number", tier: "number", nameKey: "string",
        x0: "number", y0: "number", x1: "number", y1: "number",
        doorX: "number", doorY: "number",
        boss: { type: "string", optional: true },
      }),
      groundItem: new SchemaType("groundItem", {
        id: "number", kind: "string", x: "number", y: "number",
      }),
      save: new SchemaType("save", {
        v: "number", mapW: "number", mapH: "number", when: "number",
        seed: "string", turn: "number", nextId: "number", region: "string",
        rng: "object", player: "object",
        monsters: "array", items: "array", npcs: "array", shops: "array",
        exploredB64: "string",
        nodes: { type: "array", optional: true },
        openedDoors: { type: "array", optional: true },
        slainBosses: { type: "array", optional: true },
        hunterSpawned: { type: "boolean", optional: true },
        lastPhase: { type: "number", optional: true },
      }),
    },

    /* Getter: the catalog of schema kinds (MDN "Defining getters"). */
    get kindNames() { return Object.keys(this.types); },

    /* Check one object against one named schema. */
    check: function (obj, kind) {
      var t = this.types[kind];
      if (!t) return { ok: false, missing: ["<no schema: " + kind + ">"], wrong: [] };
      return t.check(obj);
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
        var arr = lists[li][1] || [];
        for (var i = 0; i < arr.length; i++) {
          res = this.merge(res, this.check(arr[i], lists[li][0]));
        }
      }
      return res;
    },

    /* Validate a raw save payload (pre-migration). */
    validateSave: function (payload) { return this.check(payload, "save"); },
  };
})();
