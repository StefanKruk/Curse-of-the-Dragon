/* Quest: bring 4 ether dust. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  RL.Quests.register({
    id: "fetch-dust-4", type: RL.QUEST_TYPE.FETCH, mat: RL.MAT.DUST, n: 4, gold: 60,
  });
})();
