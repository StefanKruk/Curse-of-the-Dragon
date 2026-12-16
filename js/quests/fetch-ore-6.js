/* Quest: bring 6 iron ore, paid with a dungeon key. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  RL.Quests.register({
    id: "fetch-ore-6", type: RL.QUEST_TYPE.FETCH, mat: RL.MAT.ORE, n: 6, gold: 90, key: true,
  });
})();
