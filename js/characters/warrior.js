/* Warrior: the melee bruiser — slam and second wind, no mana. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  RL.Characters.register({
    key: "warrior", name: "cls.warrior", ch: "@", color: "c-player",
    str: 15, dex: 10, int: 8, vit: 14, hpBonus: 8, dodgeBonus: 0,
    weapon: { name: "Short Sword", dmg: [2, 5] },
    armor: { name: "Leather Armor", def: 2 },
    spells: [],
    abilities: ["slam", "secondwind"],
    desc: "cls.warrior.desc",
  });
})();
