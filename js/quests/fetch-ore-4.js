/* Quest: bring 4 iron ore. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  RL.Quests.register({
    id: "fetch-ore-4", type: RL.QUEST_TYPE.FETCH, mat: RL.MAT.ORE, n: 4, gold: 60,
  });
})();
