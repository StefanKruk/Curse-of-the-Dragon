/* Quest: slay 3 skeletons in ring 2 or deeper; rewards a dungeon key. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  RL.Quests.register({
    id: "kill-skeleton-2", type: "kill", mob: "skeleton", ring: 2, n: 3, gold: 90, key: true,
  });
})();
