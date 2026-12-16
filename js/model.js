/* ---------------------------------------------------------------------------
   model.js - the data-object model: the classes and their shared primitives.

   - PlayerState / MapState / GameState: the run's object model. The classes
     own their fields and the behavior that reads them; constructing through
     the classes is what guarantees a well-shaped state.
   - Shared primitives (clamp/cheb/DIRS8/sfx) on RL.G, plus the pure
     turn/position helpers, so the game files and the classes share one
     source of truth for the small math they all need.
   - The JSDoc typedefs below document the shape of every data object
     (state, player, monster, save payload, ...) for humans and tools.

   Class syntax per MDN "Classes":
   https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Classes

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
  /* The run's object model: the classes own their fields and behavior. */

  class PlayerState {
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

  // ---------------------------------------------------------- exports
  RL.Model = {
    PlayerState: PlayerState,
    MapState: MapState,
    GameState: GameState,
    clamp: clamp, cheb: cheb, DIRS8: DIRS8, sfx: sfx,
    phaseOf: phaseOf, weatherOf: weatherOf,
    ringAtOf: ringAtOf, inTownOf: inTownOf,
  };
})();
