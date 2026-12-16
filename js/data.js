/* data.js - static game data: tuning, classes, monsters, item tables. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});

  RL.CFG = {
    MAP_W: 80,
    MAP_H: 45,
    VIEW_W: 61,          // viewport must be odd for centering
    VIEW_H: 27,
    FOV_RADIUS: 9,
    AMULET_DEPTH: 10,    // the amulet waits here; grab it to win
    AUTOSAVE_EVERY: 30,  // turns
    LOG_MAX: 200,
    LOG_SHOW: 6,
  };

  // ---------------- Classes ----------------
  // hpBonus adds to max HP; dodge is added to base dodge chance.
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
    firebolt: {
      name: "Fire Bolt", cost: 4, key: "q",
      desc: "Hurl fire at the nearest foe in sight.",
      kind: "ranged", range: 9,
    },
    heal: {
      name: "Heal", cost: 5, key: "e",
      desc: "Channel life force to restore HP.",
      kind: "self",
    },
    smite: {
      name: "Smite", cost: 4, key: "q",
      desc: "Strike an adjacent foe for holy damage.",
      kind: "melee", range: 1,
    },
  };

  // ---------------- Monsters ----------------
  // hue: color group used by the renderer.
  // minDepth: first depth it can appear. ranged: attacks at distance.
  RL.MONSTERS = {
    rat:         { ch: "r", name: "giant rat",     hp: 6,  dmg: [1, 3],  xp: 4,  evd: 5,  hue: "beast",   minDepth: 1 },
    kobold:      { ch: "k", name: "kobold",        hp: 8,  dmg: [1, 4],  xp: 6,  evd: 8,  hue: "humanoid", minDepth: 1 },
    goblin:      { ch: "g", name: "goblin",        hp: 10, dmg: [2, 5],  xp: 8,  evd: 10, hue: "humanoid", minDepth: 1 },
    bat:         { ch: "b", name: "cave bat",      hp: 5,  dmg: [1, 3],  xp: 3,  evd: 18, hue: "beast",   minDepth: 1 },
    cultist:     { ch: "c", name: "cultist",       hp: 9,  dmg: [2, 5],  xp: 10, evd: 8,  hue: "caster",   minDepth: 2, ranged: true },
    warg:        { ch: "w", name: "warg",          hp: 14, dmg: [3, 6],  xp: 12, evd: 14, hue: "beast",   minDepth: 2 },
    orc:         { ch: "o", name: "orc warrior",   hp: 16, dmg: [3, 7],  xp: 14, evd: 12, hue: "humanoid", minDepth: 2 },
    skeleton:    { ch: "s", name: "skeleton",      hp: 12, dmg: [2, 6],  xp: 11, evd: 10, hue: "undead",   minDepth: 3 },
    zombie:      { ch: "z", name: "zombie",        hp: 22, dmg: [3, 6],  xp: 12, evd: 0,  hue: "undead",   minDepth: 3, slow: true },
    serpent:     { ch: "S", name: "giant serpent", hp: 15, dmg: [3, 8],  xp: 16, evd: 16, hue: "beast",   minDepth: 3 },
    ghoul:       { ch: "G", name: "ghoul",         hp: 18, dmg: [4, 8],  xp: 18, evd: 14, hue: "undead",   minDepth: 4 },
    ogre:        { ch: "O", name: "ogre",          hp: 28, dmg: [5, 9],  xp: 24, evd: 6,  hue: "humanoid", minDepth: 4 },
    necromancer: { ch: "n", name: "necromancer",   hp: 16, dmg: [4, 7],  xp: 26, evd: 10, hue: "caster",   minDepth: 5, ranged: true },
    troll:       { ch: "T", name: "troll",         hp: 36, dmg: [6, 11], xp: 34, evd: 8,  hue: "humanoid", minDepth: 6 },
    drake:       { ch: "D", name: "crypt drake",   hp: 30, dmg: [6, 10], xp: 36, evd: 14, hue: "beast",   minDepth: 6 },
    vampire:     { ch: "V", name: "vampire",       hp: 28, dmg: [5, 10], xp: 40, evd: 18, hue: "undead",   minDepth: 8 },
    guardian:    { ch: "&", name: "Tomb Guardian", hp: 60, dmg: [8, 14], xp: 80, evd: 12, hue: "boss",    minDepth: 99 },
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

  RL.POTION_TYPES = [
    { id: "heal", name: "Healing Potion", color: "i-heal" },
    { id: "mana", name: "Potion of Mana", color: "i-mana" },
    { id: "boon", name: "Brew of Boons", color: "i-boon" },
  ];

  // XP needed to go from `level` to level+1.
  RL.xpNeeded = function (level) {
    return Math.floor(12 * Math.pow(level, 1.55));
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = RL;
  }
})();