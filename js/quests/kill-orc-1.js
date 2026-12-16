/* Quest: slay 3 orcs in ring 1 or deeper. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  RL.Quests.register({
    id: "kill-orc-1", type: RL.QUEST_TYPE.KILL, mob: RL.MOB.ORC, ring: 1, n: 3, gold: 70,
  });
})();
