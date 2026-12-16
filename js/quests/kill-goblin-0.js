/* Quest: slay 3 goblins near the starting ring. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  RL.Quests.register({
    id: "kill-goblin-0", type: RL.QUEST_TYPE.KILL, mob: RL.MOB.GOBLIN, ring: 0, n: 3, gold: 50,
  });
})();
