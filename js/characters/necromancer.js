/* Necromancer: the life-steal tank — drain and bone shield, no mana. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  RL.Characters.register({
    key: "necromancer", name: "cls.necromancer", ch: "@", color: "c-player",
    str: 11, dex: 10, int: 14, vit: 11, hpBonus: 2, dodgeBonus: 0,
    weapon: { name: "Bone Wand", dmg: [1, 4] },
    armor: { name: "Robe", def: 1 },
    spells: [],
    abilities: ["drain", "boneshield"],
    desc: "cls.necromancer.desc",
  });
})();
