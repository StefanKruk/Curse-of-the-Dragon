/* Cleric: the holy fighter — smite and heal on mana. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  RL.Characters.register({
    key: "cleric", name: "cls.cleric", ch: "@", color: "c-player",
    str: 12, dex: 9, int: 13, vit: 12, hpBonus: 4, dodgeBonus: 0,
    weapon: { name: "Mace", dmg: [2, 6] },
    armor: { name: "Chain Mail", def: 3 },
    spells: ["smite", "heal"],
    desc: "cls.cleric.desc",
  });
})();
