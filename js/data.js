/* data.js - static game data: tuning, biomes, classes, monsters, items, shops. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});

  RL.CFG = {
    MAP_W: 320,
    MAP_H: 200,
    VIEW_W: 61,          // viewport must be odd for centering
    VIEW_H: 27,
    FOV_RADIUS: 10,
    RING_SIZE: 38,       // distance per danger ring
    RING_MAX: 5,
    PHASE_LEN: 120,      // turns per day/night phase (dawn,day,dusk,night)
    WEATHER_LEN: 200,    // turns per weather step (clear,rain,snow)
    NIGHT_FOV: 7,        // field-of-view radius at night
    NIGHT_AGGRO: 3,      // extra monster detection range at night
    SURVIVE_TURNS: 600,  // achievement: survive this many turns
    AUTOSAVE_EVERY: 30,  // turns
    LOG_MAX: 200,
    LOG_SHOW: 6,
    TOWNS: 4,
    TOWN_PLAZA: 10,      // plaza radius (chebyshev)
    TOWN_WALL: 18,       // city wall ring radius (chebyshev)
    TOWN_SAFE: 19,       // sanctuary radius: monsters stay out
    MONSTERS: 220,
    LOOT: 120,
    DUNGEONS: 7,         // locked-door dungeons scattered in the wilds
    NODE_RESPAWN: 240,  // turns until a harvested node comes back
    UPGRADE_MAX: 5,     // hard cap on gear enhancement level
    ENCH_GOLD: 100,     // wizard enchantment price
    ENCH_DUST: 3,       // ...paid in ether dust
  };

  // ---------------- Biomes ----------------
  // glyph + color class per biome; solid = impassable. `name` is an i18n key.
  RL.BIOMES = [
    { id: 0, name: "bio.deepwater", glyph: "~", cls: "c-water-deep", solid: true },
    { id: 1, name: "bio.water", glyph: "~", cls: "c-water", solid: true },
    { id: 2, name: "bio.sand", glyph: ":", cls: "c-sand", solid: false },
    { id: 3, name: "bio.plains", glyph: ",", cls: "c-grass", solid: false },
    { id: 4, name: "bio.forest", glyph: "Y", cls: "c-forest", solid: false },
    { id: 5, name: "bio.hill", glyph: "^", cls: "c-hill", solid: false },
    { id: 6, name: "bio.mtn", glyph: "A", cls: "c-mtn", solid: true },
    { id: 7, name: "bio.swamp", glyph: "=", cls: "c-swamp", solid: false },
    { id: 8, name: "bio.road", glyph: ".", cls: "c-road", solid: false },
    { id: 9, name: "bio.shrine", glyph: ".", cls: "c-shrine", solid: false },
    { id: 10, name: "bio.housewall", glyph: "#", cls: "c-house-wall", solid: true },
    { id: 11, name: "bio.house", glyph: ".", cls: "c-house-floor", solid: false },
    { id: 12, name: "bio.door", glyph: "+", cls: "c-door", solid: false },
    { id: 13, name: "bio.wall", glyph: "#", cls: "c-citywall", solid: true },
    { id: 14, name: "bio.gate", glyph: "+", cls: "c-gate", solid: false },
    { id: 15, name: "bio.lockeddoor", glyph: "+", cls: "c-lockeddoor", solid: true },
  ];
  // second grass tint for variety
  RL.GRASS_ALT = { glyph: "'", cls: "c-grass-alt" };

  RL.TOWN_NAMES = ["Willowbrook", "Emberhold", "Frostgate", "Stonecross",
                   "Ashford", "Mire's End", "Ravenshollow", "Goldmere"];

  // ---------------- Classes ----------------
  RL.CLASSES = {
    warrior: {
      key: "warrior", name: "cls.warrior", ch: "@", color: "c-player",
      str: 15, dex: 10, int: 8, vit: 14, hpBonus: 8, dodgeBonus: 0,
      weapon: { name: "Short Sword", dmg: [2, 5] },
      armor: { name: "Leather Armor", def: 2 },
      spells: [],
      abilities: ["slam", "secondwind"],
      desc: "cls.warrior.desc",
    },
    rogue: {
      key: "rogue", name: "cls.rogue", ch: "@", color: "c-player",
      str: 10, dex: 15, int: 10, vit: 10, hpBonus: 2, dodgeBonus: 0.10,
      weapon: { name: "Dagger", dmg: [1, 4] },
      armor: { name: "Padded Vest", def: 1 },
      spells: [],
      abilities: ["backstab", "vanish"],
      desc: "cls.rogue.desc",
    },
    mage: {
      key: "mage", name: "cls.mage", ch: "@", color: "c-player",
      str: 8, dex: 10, int: 15, vit: 9, hpBonus: -4, dodgeBonus: 0,
      weapon: { name: "Quarterstaff", dmg: [1, 3] },
      armor: { name: "Robe", def: 1 },
      spells: ["firebolt", "heal"],
      desc: "cls.mage.desc",
    },
    cleric: {
      key: "cleric", name: "cls.cleric", ch: "@", color: "c-player",
      str: 12, dex: 9, int: 13, vit: 12, hpBonus: 4, dodgeBonus: 0,
      weapon: { name: "Mace", dmg: [2, 6] },
      armor: { name: "Chain Mail", def: 3 },
      spells: ["smite", "heal"],
      desc: "cls.cleric.desc",
    },
    necromancer: {
      key: "necromancer", name: "cls.necromancer", ch: "@", color: "c-player",
      str: 11, dex: 10, int: 14, vit: 11, hpBonus: 2, dodgeBonus: 0,
      weapon: { name: "Bone Wand", dmg: [1, 4] },
      armor: { name: "Robe", def: 1 },
      spells: [],
      abilities: ["drain", "boneshield"],
      desc: "cls.necromancer.desc",
    },
  };

  // ---------------- Cooldown abilities (Warrior & Rogue, no mana) ----------------
  RL.ABILITIES = {
    slam:       { name: "ability.slam",       key: "q", cd: 8,
                  desc: "Crack the nearest adjacent foe for double melee damage." },
    secondwind: { name: "ability.secondwind", key: "e", cd: 12,
                  desc: "Catch your breath and recover a quarter of your max HP." },
    backstab:   { name: "ability.backstab",   key: "q", cd: 6,
                  desc: "Guaranteed triple melee damage on an adjacent foe." },
    vanish:     { name: "ability.vanish",     key: "e", cd: 10,
                  desc: "Melt into the shadows: nearby foes lose your trail." },
    drain:      { name: "ability.drain",      key: "q", cd: 7,
                  desc: "Drain an adjacent foe: damage it and heal for half." },
    boneshield: { name: "ability.boneshield", key: "e", cd: 12,
                  desc: "Raise a bone shield: +2 defense for five turns." },
  };

  // ---------------- NPC quest pool (templated) ----------------
  // fetch: bring N of a material; kill: slay N of a mob at/above a ring.
  // `key` adds a dungeon key to the reward.
  RL.QUEST_POOL = [
    { type: "fetch", mat: "ore",  n: 4, gold: 60 },
    { type: "fetch", mat: "dust", n: 4, gold: 60 },
    { type: "kill",  mob: "goblin",   ring: 0, n: 3, gold: 50 },
    { type: "kill",  mob: "orc",      ring: 1, n: 3, gold: 70 },
    { type: "kill",  mob: "skeleton", ring: 2, n: 3, gold: 90, key: true },
    { type: "fetch", mat: "ore",  n: 6, gold: 90, key: true },
  ];

  // ---------------- Alchemy (inn brewing) ----------------
  // Recipes consume materials only (no gold) and yield one potion.
  RL.RECIPES = [
    { id: "heal", out: "heal", cost: { dust: 2 } },
    { id: "mana", out: "mana", cost: { ore: 1, dust: 1 } },
    { id: "boon", out: "boon", cost: { dust: 3, ore: 1 } },
  ];

  // ---------------- Spells ----------------
  RL.SPELLS = {
    firebolt: { name: "spell.firebolt", cost: 4, key: "q", kind: "ranged", range: 9,
                desc: "Hurl fire at the nearest foe in sight." },
    heal:     { name: "spell.heal", cost: 5, key: "e", kind: "self",
                desc: "Channel life force to restore HP." },
    smite:    { name: "spell.smite", cost: 4, key: "q", kind: "melee", range: 1,
                desc: "Strike an adjacent foe for holy damage." },
  };

  // ---------------- Monsters ----------------
  // minTier: first danger ring it appears in. hue: renderer color group.
  RL.MONSTERS = {
    rat:         { ch: "r", name: "mob.rat",      hp: 7,  dmg: [1, 4],  xp: 5,  evd: 5,  hue: "beast",    minTier: 0 },
    bat:         { ch: "b", name: "mob.bat",       hp: 6,  dmg: [1, 4],  xp: 4,  evd: 18, hue: "beast",    minTier: 0 },
    kobold:      { ch: "k", name: "mob.kobold",         hp: 10, dmg: [2, 5],  xp: 7,  evd: 8,  hue: "humanoid", minTier: 0 },
    goblin:      { ch: "g", name: "mob.goblin",         hp: 12, dmg: [2, 6],  xp: 9,  evd: 10, hue: "humanoid", minTier: 0 },
    cultist:     { ch: "c", name: "mob.cultist",        hp: 11, dmg: [3, 6],  xp: 12, evd: 8,  hue: "caster",    minTier: 1, ranged: true },
    warg:        { ch: "w", name: "mob.warg",           hp: 17, dmg: [4, 7],  xp: 14, evd: 14, hue: "beast",    minTier: 1 },
    orc:         { ch: "o", name: "mob.orc",    hp: 20, dmg: [4, 8],  xp: 16, evd: 12, hue: "humanoid", minTier: 1 },
    skeleton:    { ch: "s", name: "mob.skeleton",       hp: 15, dmg: [3, 7],  xp: 13, evd: 10, hue: "undead",   minTier: 2 },
    zombie:      { ch: "z", name: "mob.zombie",         hp: 26, dmg: [4, 7],  xp: 14, evd: 0,  hue: "undead",   minTier: 2, slow: true },
    serpent:     { ch: "S", name: "mob.serpent",  hp: 18, dmg: [4, 9],  xp: 18, evd: 16, hue: "beast",    minTier: 2 },
    ghoul:       { ch: "G", name: "mob.ghoul",          hp: 22, dmg: [5, 9],  xp: 20, evd: 14, hue: "undead",   minTier: 3 },
    ogre:        { ch: "O", name: "mob.ogre",           hp: 34, dmg: [6, 10], xp: 26, evd: 6,  hue: "humanoid", minTier: 3 },
    necromancer: { ch: "n", name: "mob.necromancer",    hp: 20, dmg: [5, 8],  xp: 28, evd: 10, hue: "caster",   minTier: 3, ranged: true },
    troll:       { ch: "T", name: "mob.troll",          hp: 42, dmg: [7, 12], xp: 36, evd: 8,  hue: "humanoid", minTier: 4 },
    drake:       { ch: "d", name: "mob.drake",    hp: 36, dmg: [7, 11], xp: 38, evd: 14, hue: "beast",    minTier: 4 },
    vampire:     { ch: "V", name: "mob.vampire",        hp: 32, dmg: [6, 11], xp: 42, evd: 18, hue: "undead",   minTier: 4 },
    // named bosses
    bonelord:    { ch: "X", name: "mob.bonelord",       hp: 70, dmg: [8, 13], xp: 90, evd: 12, hue: "boss", minTier: 99, boss: true },
    voidmaw:     { ch: "K", name: "mob.voidmaw",        hp: 90, dmg: [9, 15], xp: 130, evd: 14, hue: "boss", minTier: 99, boss: true },
    guardian:    { ch: "&", name: "mob.guardian",  hp: 80, dmg: [9, 15], xp: 110, evd: 12, hue: "boss", minTier: 99, boss: true },
    // the curse's namesake: farthest-ring boss, drops a dragon sigil
    dragon:      { ch: "D", name: "mob.dragon",        hp: 120, dmg: [10, 16], xp: 220, evd: 14, hue: "boss", minTier: 99, boss: true },
    // the roaming hunter: spawned manually on ring-3 crossing, never random
    hunter:      { ch: "H", name: "mob.hunter",        hp: 60, dmg: [7, 12], xp: 90, evd: 14, hue: "boss", minTier: 99, boss: true, hunter: true },
  };

  // ---------------- Items ----------------
  RL.WEAPON_PREFIX = ["Rusty", "Iron", "Steel", "Silver", "Mythril", "Runed"];
  RL.WEAPON_BASE = [
    { name: "Dagger", dmg: [1, 3] },
    { name: "Short Sword", dmg: [1, 4] },
    { name: "Mace", dmg: [2, 4] },
    { name: "Long Sword", dmg: [2, 5] },
    { name: "Battle Axe", dmg: [2, 6] },
    { name: "War Hammer", dmg: [3, 6] },
  ];
  RL.ARMOR_PREFIX = ["Tattered", "Padded", "Leather", "Studded", "Ring Mail", "Chain", "Plate"];
  RL.ARMOR_BASE = [
    { name: "Cloak", def: 1 },
    { name: "Vest", def: 1 },
    { name: "Leather Armor", def: 2 },
    { name: "Ring Mail", def: 3 },
    { name: "Chain Mail", def: 4 },
    { name: "Plate Mail", def: 5 },
  ];

  // Slot gear: worn on head / hands / feet in addition to weapon & chest.
  RL.GEAR_SLOTS = ["head", "hands", "feet"];
  RL.GEAR_BASE = {
    head:  [{ name: "Cap", def: 1 }, { name: "Helm", def: 2 }, { name: "Great Helm", def: 3 }],
    hands: [{ name: "Gloves", def: 1 }, { name: "Gauntlets", def: 2 }],
    feet:  [{ name: "Leather Boots", def: 1 }, { name: "Iron Boots", def: 2 }, { name: "Greaves", def: 3 }],
  };

  // Smithing materials, gathered from world nodes (see world.js).
  // node kind -> material id; value is the trade baseline.
  RL.NODE_MAT = { ore: "ore", herb: "dust" };
  RL.MATERIALS = {
    ore:  { nameKey: "mat.ore",  value: 14 },
    dust: { nameKey: "mat.dust", value: 18 },
  };

  // ---------------- Enchantments (wizard) ----------------
  // One enchant per piece; weapons draw from the weapon pool, wearables
  // from the armor pool. Effects are applied in Game.derived.
  RL.ENCH = {
    weapon: ["might", "keen"],
    armor:  ["turtle", "vigor", "swift"],
  };
  RL.ENCH_FX = {
    might:  { melee: 2 },          // +2 damage, both ends
    keen:   { crit: 0.08 },        // +8% critical chance
    turtle: { def: 2 },            // +2 defense
    vigor:  { hp: 10 },            // +10 max HP
    swift:  { dodge: 0.06 },       // +6% dodge
  };

  // ---------------- Status effects ----------------
  // kind "dot" ticks `power` damage each end-turn; "stun" blocks a monster's
  // action (never applied to the player); "buff" modifies derived stats.
  // Re-applying refreshes turns; distinct statuses coexist up to STATUS_CAP.
  RL.STATUS = {
    poison: { nameKey: "status.poison", kind: "dot",  turns: 4, power: 2 },
    burn:   { nameKey: "status.burn",   kind: "dot",  turns: 3, power: 3 },
    bleed:  { nameKey: "status.bleed", kind: "dot",  turns: 3, power: 2 },
    stun:   { nameKey: "status.stun",  kind: "stun", turns: 2, power: 0 },
    bone:   { nameKey: "status.bone",  kind: "buff", turns: 5, power: 2 },
  };
  RL.STATUS_CAP = 4;

  // ---------------- Dragon sigils (victory arc) ----------------
  // One named sigil per arc boss; the Star Shrine seal opens at three.
  RL.SIGIL_COUNT = 3;

  // ---------------- Achievements ----------------
  // ids match the unlock() calls in game.js; names live in i18n (achv.<id>).
  RL.ACHV_LIST = ["firstkill", "unique", "ring5", "survive", "win"];

  // ---------------- Unique items ----------------
  // Fixed stat blocks (no random rolls) tied to one enemy each. `tie` is the
  // monster type that drops them; `hunter` ties to the roaming hunter.
  // Affix text is lore + bonus descriptor shown beside the name.
  RL.UNIQUES = [
    { id: "fang",    tie: "voidmaw",  kind: "weapon", nameKey: "item.unique.fang",
      dmg: [4, 8], affixKey: "affix.void" },
    { id: "crown",   tie: "bonelord", kind: "gear", slot: "head", nameKey: "item.unique.crown",
      def: 3, affixKey: "affix.bone" },
    { id: "scale",   tie: "dragon",   kind: "armor",  nameKey: "item.unique.scale",
      def: 5, affixKey: "affix.dragon" },
    { id: "greaves", tie: "hunter",   kind: "gear", slot: "feet", nameKey: "item.unique.greaves",
      def: 3, affixKey: "affix.hunt" },
  ];

  RL.SCROLL_TYPES = [
    { id: "teleport", name: "Scroll of Teleportation" },
    { id: "mapping", name: "Scroll of Mapping" },
    { id: "fireball", name: "Scroll of Fireballs" },
  ];

  // Base trade values; shops mark up, sellers pay ~45%.
  RL.ITEM_VALUE = {
    heal: 25, mana: 30, boon: 120,
    teleport: 50, mapping: 40, fireball: 60,
  };

  // Villager small talk
  RL.VILLAGER_LINES = [
    "The roads used to be safe. Those were different times.",
    "Rumour says the Star Amulet sleeps at a shrine in the far lands.",
    "Buy a potion before you head out, traveler. Seriously.",
    "The rings get worse the further you roam. Mind your neck.",
    "My cousin went to the Greenwild and came back... quieter.",
    "Elites walk among the wilds now. Bigger, brighter, meaner.",
    "The inn is the only warm bed for leagues around.",
    "Ogres at the Stonebarrows. Ogres! With clubs.",
    "They say a Bonelord holds court in the midlands.",
    "Gold in your purse buys courage. Spend it wisely.",
  ];

  // XP needed to go from `level` to level+1.
  RL.xpNeeded = function (level) {
    return Math.floor(12 * Math.pow(level, 1.55));
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = RL;
  }
})();