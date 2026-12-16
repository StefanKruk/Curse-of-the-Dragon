/* Quest: bring 4 ether dust. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  RL.Quests.register({
    id: "fetch-dust-4", type: "fetch", mat: "dust", n: 4, gold: 60,
  });
})();
