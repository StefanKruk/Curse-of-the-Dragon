/* Rogue: the evasion duelist — backstab and vanish, no mana. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  RL.Characters.register({
    key: "rogue", name: "cls.rogue", ch: "@", color: "c-player",
    str: 10, dex: 15, int: 10, vit: 10, hpBonus: 2, dodgeBonus: 0.10,
    weapon: { name: "Dagger", dmg: [1, 4] },
    armor: { name: "Padded Vest", def: 1 },
    spells: [],
    abilities: ["backstab", "vanish"],
    desc: "cls.rogue.desc",
  });
})();
