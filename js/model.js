/* ---------------------------------------------------------------------------
   model.js - the data-object model: classes, their contracts, validation.

   Everything that describes the shape of a game object lives here:
   - SchemaType: a class wrapping a frozen field map (field name -> descriptor
     object { type, optional?, nullable? }); shorthand string specs are
     normalized. check() validates one object against the schema.
   - PlayerState / MapState / GameState: the run's object model. Each class
     carries its field contract as `static fields`, so the constructor and the
     schema can never drift apart - one source of truth per shape.
   - Plain-object contracts (monster, npc, shop, node, dungeon, groundItem,
     save) for entities that are never `new`ed but still travel through saves.
   - RL.Schema: the validator (check / validateState / validateSave) built
     from the class field maps plus the plain contracts. The smoke suite runs
     it on every live state and save payload, so a field that appears, moves
     or disappears fails the tests instead of a save migration.

   Class syntax per MDN "Classes":
   https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes
   Property enumeration per "Working with objects":
   https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Working_with_objects

   DOM-free. Loaded right after data.js; the game files alias RL.G and RL.Model.
   --------------------------------------------------------------------------- */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  var CFG = RL.CFG;
  var G = (RL.G = RL.G || {});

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


  // ---------------------------------------------------------- primitives
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function cheb(x1, y1, x2, y2) { return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)); }
  var DIRS8 = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  /* Sound effects: no-op when sound.js is not loaded (headless tests). */
  function sfx(name) { if (RL.Sound) RL.Sound.play(name); }
  G.clamp = clamp; G.cheb = cheb; G.DIRS8 = DIRS8; G.sfx = sfx;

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
  /* One instance per data object. `fields` is a frozen plain object
     (name -> descriptor object); shorthand string specs are normalized into
     descriptor objects so every field has the same shape. */
  class SchemaType {
    constructor(name, fields) {
      this.name = name;
      this.fields = Object.freeze(this.normalize(fields));
    }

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

  // ---------------------------------------------------------- pure helpers
  /* One source of truth for the turn- and position-derived reads. Both the
     class methods and the Game.* wrappers delegate here, so plain object
     states (tests, tools) behave identically. */
  function phaseOf(turn) { return Math.floor(turn / CFG.PHASE_LEN) % 4; }
  function weatherOf(turn) { return Math.floor(turn / CFG.WEATHER_LEN) % 3; }
  function ringAtOf(state, x, y) {
    var t = state.map.towns[0];
    var d = Math.sqrt((x - t.x) * (x - t.x) + (y - t.y) * (y - t.y));
    return clamp(Math.floor(d / CFG.RING_SIZE), 0, CFG.RING_MAX);
  }
  function inTownOf(state, x, y) {
    var towns = state.map.towns;
    for (var i = 0; i < towns.length; i++) {
      if (cheb(x, y, towns[i].x, towns[i].y) <= CFG.TOWN_SAFE) return towns[i];
    }
    return null;
  }

  // ---------------------------------------------------------- state classes
  /* The run's object model. `static fields` is the contract; the constructor
     and RL.Schema both read it, so shape and schema cannot drift. */

  class PlayerState {
    static fields = {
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
    };

    constructor(clsKey, x, y) {
      var cls = RL.CLASSES[clsKey];
      this.cls = clsKey;
      this.x = x; this.y = y;
      this.str = cls.str; this.dex = cls.dex; this.int = cls.int; this.vit = cls.vit;
      this.level = 1; this.xp = 0; this.points = 0;
      this.hp = 1; this.mana = 0;
      this.gold = 30; this.kills = 0;
      this.weapon = { kind: "weapon", name: cls.weapon.name, dmg: cls.weapon.dmg.slice() };
      this.armor = { kind: "armor", name: cls.armor.name, def: cls.armor.def };
      this.head = null; this.hands = null; this.feet = null;
      this.inv = [];
      this.quests = []; this.questsDone = [];
      this.statuses = []; this.cds = {};
      this.amuletTaken = false; this.victory = false;
    }
  }

  class MapState {
    static fields = {
      pass: "bytes", biome: "bytes", explored: "bytes", visible: "bytes",
      towns: "array", shrine: "object", buildings: "array",
    };

    constructor(gen) {
      this.pass = gen.pass;
      this.biome = gen.biome;
      this.explored = new Uint8Array(CFG.MAP_W * CFG.MAP_H);
      this.visible = new Uint8Array(CFG.MAP_W * CFG.MAP_H);
      this.towns = gen.towns;
      this.shrine = gen.shrine;
      this.buildings = gen.buildings;
    }
  }

  class GameState {
    static fields = {
      seed: "string", turn: "number", nextId: "number",
      rng: "object", player: "object", map: "object",
      monsters: "array", items: "array", npcs: "array", shops: "array",
      nodes: "array", msgs: "array", quests: "array", dungeons: "array",
      puzzles: "array", openedDoors: "array", slainBosses: "array",
      over: "boolean",
      hunterSpawned: { type: "boolean", optional: true },
      lastPhase: { type: "number", optional: true },
    };

    constructor(seedStr, clsKey, gen) {
      if (!gen) gen = RL.World.generate(seedStr);
      this.seed = String(seedStr);
      this.turn = 0;
      this.nextId = 1;
      this.rng = RL.makeRng(seedStr + "::game");
      var home = gen.towns[0];
      this.player = new PlayerState(clsKey, home.x, home.y);
      this.map = new MapState(gen);
      this.dungeons = gen.dungeons || [];
      this.puzzles = gen.puzzles || [];
      this.openedDoors = [];
      this.monsters = [];
      this.items = [];
      this.npcs = [];
      this.shops = [];
      this.msgs = [];
      this.quests = [];
      this.slainBosses = [];
      this.over = false;
      // gather nodes are placed by world gen; give them live state here
      this.nodes = [];
      for (var ni = 0; ni < (gen.nodes || []).length; ni++) {
        var gn = gen.nodes[ni];
        this.nodes.push({ id: this.nextId++, x: gn.x, y: gn.y, kind: gn.kind, ready: true, respawnAt: 0 });
      }
    }

    /* Behavior that reads the state lives on the state itself. */
    phase() { return phaseOf(this.turn); }
    isNight() { return phaseOf(this.turn) === 3; }
    weather() { return weatherOf(this.turn); }
    ringAt(x, y) { return ringAtOf(this, x, y); }
    inTown(x, y) { return inTownOf(this, x, y); }
    log(text, cls) {
      this.msgs.push({ t: text, c: cls || "info" });
      if (this.msgs.length > CFG.LOG_MAX) {
        this.msgs.splice(0, this.msgs.length - CFG.LOG_MAX);
      }
    }
  }

  // ---------------------------------------------------------- the validator
  RL.Schema = {
    TYPES: TYPES,

    /* Class-owned contracts first, then the plain-object kinds. */
    types: {
      state: new SchemaType("state", GameState.fields),
      map: new SchemaType("map", MapState.fields),
      player: new SchemaType("player", PlayerState.fields),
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

  // ---------------------------------------------------------- exports
  RL.Model = {
    SchemaType: SchemaType,
    PlayerState: PlayerState,
    MapState: MapState,
    GameState: GameState,
    clamp: clamp, cheb: cheb, DIRS8: DIRS8, sfx: sfx,
    phaseOf: phaseOf, weatherOf: weatherOf,
    ringAtOf: ringAtOf, inTownOf: inTownOf,
  };
})();
