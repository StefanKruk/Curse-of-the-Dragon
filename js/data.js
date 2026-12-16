/* data.js - static game data: tuning, biomes, classes, monsters, items, shops. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});

  RL.CFG = {
    MAP_W: 200,
    MAP_H: 120,
    VIEW_W: 61,          // viewport must be odd for centering
    VIEW_H: 27,
    FOV_RADIUS: 10,
    RING_SIZE: 26,       // distance per danger ring
    RING_MAX: 4,
    AUTOSAVE_EVERY: 30,  // turns
    LOG_MAX: 200,
    LOG_SHOW: 6,
    TOWNS: 3,
    TOWN_PLAZA: 9,       // plaza radius (chebyshev)
    TOWN_SAFE: 20,       // sanctuary radius: monsters stay out
    MONSTERS: 150,
    LOOT: 75,
  };

  // ---------------- Biomes ----------------
  // glyph + color class per biome; solid = impassable.
  RL.BIOMES = [
    { id: 0, name: "Deep Water", glyph: "~", cls: "c-water-deep", solid: true },
    { id: 1, name: "Shallows", glyph: "~", cls: "c-water", solid: true },
    { id: 2, name: "Sands", glyph: ":", cls: "c-sand", solid: false },
    { id: 3, name: "Verdant Plains", glyph: ",", cls: "c-grass", solid: false },
    { id: 4, name: "Greenwild", glyph: "Y", cls: "c-forest", solid: false },
    { id: 5, name: "Stonebarrows", glyph: "^", cls: "c-hill", solid: false },
    { id: 6, name: "Mountains", glyph: "A", cls: "c-mtn", solid: true },
    { id: 7, name: "Mire of Sighs", glyph: "=", cls: "c-swamp", solid: false },
    { id: 8, name: "Road", glyph: ".", cls: "c-road", solid: false },
    { id: 9, name: "Shrine", glyph: ".", cls: "c-shrine", solid: false },
    { id: 10, name: "House Wall", glyph: "#", cls: "c-house-wall", solid: true },
    { id: 11, name: "Interior", glyph: ".", cls: "c-house-floor", solid: false },
    { id: 12, name: "Door", glyph: "+", cls: "c-door", solid: false },
  ];
  // second grass tint for variety
  RL.GRASS_ALT = { glyph: "'", cls: "c-grass-alt" };

  RL.TOWN_NAMES = ["Willowbrook", "Emberhold", "Frostgate", "Stonecross",
                   "Ashford", "Mire's End", "Ravenshollow", "Goldmere"];

  // ---------------- Classes ----------------
  RL.CLASSES = {
    warrior: {
      key: "warrior", name: "Warrior", ch: "@", color: "c-player",
      str: 15, dex: 10, int: 8, vit: 14, hpBonus: 8, dodgeBonus: 0,
      weapon: { name: "Short Sword", dmg: [2, 5] },
      armor: { name: "Leather Armor", def: 2 },
      spells: [],
      desc: "A stalwart fighter. Heavy armor, high HP,\nand deadly melee damage. Learn the ropes\nthe old-fashioned way: bumping into things.",
    },
    rogue: {
      key: "rogue", name: "Rogue", ch: "@", color: "c-player",
      str: 10, dex: 15, int: 10, vit: 10, hpBonus: 2, dodgeBonus: 0.10,
      weapon: { name: "Dagger", dmg: [1, 4] },
      armor: { name: "Padded Vest", def: 1 },
      spells: [],
      desc: "Quick and slippery. High dodge and critical\nchance, finds more gold. Strikes from the\nshadows, one punch at a time.",
    },
    mage: {
      key: "mage", name: "Mage", ch: "@", color: "c-player",
      str: 8, dex: 10, int: 15, vit: 9, hpBonus: -4, dodgeBonus: 0,
      weapon: { name: "Quarterstaff", dmg: [1, 3] },
      armor: { name: "Robe", def: 1 },
      spells: ["firebolt", "heal"],
      desc: "Fragile but lethal. Burns foes with Fire Bolt\nfrom afar and mends wounds. Spends mana,\nso keep potions handy.",
    },
    cleric: {
      key: "cleric", name: "Cleric", ch: "@", color: "c-player",
      str: 12, dex: 9, int: 13, vit: 12, hpBonus: 4, dodgeBonus: 0,
      weapon: { name: "Mace", dmg: [2, 6] },
      armor: { name: "Chain Mail", def: 3 },
      spells: ["smite", "heal"],
      desc: "A holy warrior. Solid in a fight, can Smite\nadjacent foes for heavy damage and Heal\nself. Balanced, dependable, moderately holy.",
    },
  };

  // ---------------- Spells ----------------
  RL.SPELLS = {
    firebolt: { name: "Fire Bolt", cost: 4, key: "q", kind: "ranged", range: 9,
                desc: "Hurl fire at the nearest foe in sight." },
    heal:     { name: "Heal", cost: 5, key: "e", kind: "self",
                desc: "Channel life force to restore HP." },
    smite:    { name: "Smite", cost: 4, key: "q", kind: "melee", range: 1,
                desc: "Strike an adjacent foe for holy damage." },
  };

  // ---------------- Monsters ----------------
  // minTier: first danger ring it appears in. hue: renderer color group.
  RL.MONSTERS = {
    rat:         { ch: "r", name: "giant rat",     hp: 7,  dmg: [1, 4],  xp: 5,  evd: 5,  hue: "beast",    minTier: 0 },
    bat:         { ch: "b", name: "cave bat",      hp: 6,  dmg: [1, 4],  xp: 4,  evd: 18, hue: "beast",    minTier: 0 },
    kobold:      { ch: "k", name: "kobold",        hp: 10, dmg: [2, 5],  xp: 7,  evd: 8,  hue: "humanoid", minTier: 0 },
    goblin:      { ch: "g", name: "goblin",        hp: 12, dmg: [2, 6],  xp: 9,  evd: 10, hue: "humanoid", minTier: 0 },
    cultist:     { ch: "c", name: "cultist",       hp: 11, dmg: [3, 6],  xp: 12, evd: 8,  hue: "caster",    minTier: 1, ranged: true },
    warg:        { ch: "w", name: "warg",          hp: 17, dmg: [4, 7],  xp: 14, evd: 14, hue: "beast",    minTier: 1 },
    orc:         { ch: "o", name: "orc warrior",   hp: 20, dmg: [4, 8],  xp: 16, evd: 12, hue: "humanoid", minTier: 1 },
    skeleton:    { ch: "s", name: "skeleton",      hp: 15, dmg: [3, 7],  xp: 13, evd: 10, hue: "undead",   minTier: 2 },
    zombie:      { ch: "z", name: "zombie",        hp: 26, dmg: [4, 7],  xp: 14, evd: 0,  hue: "undead",   minTier: 2, slow: true },
    serpent:     { ch: "S", name: "giant serpent", hp: 18, dmg: [4, 9],  xp: 18, evd: 16, hue: "beast",    minTier: 2 },
    ghoul:       { ch: "G", name: "ghoul",         hp: 22, dmg: [5, 9],  xp: 20, evd: 14, hue: "undead",   minTier: 3 },
    ogre:        { ch: "O", name: "ogre",          hp: 34, dmg: [6, 10], xp: 26, evd: 6,  hue: "humanoid", minTier: 3 },
    necromancer: { ch: "n", name: "necromancer",   hp: 20, dmg: [5, 8],  xp: 28, evd: 10, hue: "caster",   minTier: 3, ranged: true },
    troll:       { ch: "T", name: "troll",         hp: 42, dmg: [7, 12], xp: 36, evd: 8,  hue: "humanoid", minTier: 4 },
    drake:       { ch: "D", name: "crypt drake",   hp: 36, dmg: [7, 11], xp: 38, evd: 14, hue: "beast",    minTier: 4 },
    vampire:     { ch: "V", name: "vampire",       hp: 32, dmg: [6, 11], xp: 42, evd: 18, hue: "undead",   minTier: 4 },
    // named bosses
    bonelord:    { ch: "X", name: "Bonelord",      hp: 70, dmg: [8, 13], xp: 90, evd: 12, hue: "boss", minTier: 99, boss: true },
    voidmaw:     { ch: "K", name: "Voidmaw",       hp: 90, dmg: [9, 15], xp: 130, evd: 14, hue: "boss", minTier: 99, boss: true },
    guardian:    { ch: "&", name: "Tomb Guardian", hp: 80, dmg: [9, 15], xp: 110, evd: 12, hue: "boss", minTier: 99, boss: true },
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