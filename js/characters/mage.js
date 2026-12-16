/* Mage: the fire-and-heal caster — firebolt and heal on mana. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  RL.Characters.register({
    key: "mage", name: "cls.mage", ch: "@", color: "c-player",
    str: 8, dex: 10, int: 15, vit: 9, hpBonus: -4, dodgeBonus: 0,
    weapon: { name: "Quarterstaff", dmg: [1, 3] },
    armor: { name: "Robe", def: 1 },
    spells: ["firebolt", "heal"],
    desc: "cls.mage.desc",
  });
})();
