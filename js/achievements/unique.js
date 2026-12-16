/* Relic hunter — claim a unique item (while it rides in your pack). */
(function () {
  function uniques(state) {
    var n = 0;
    for (var i = 0; i < state.player.inv.length; i++) {
      if (state.player.inv[i].uid) n++;
    }
    return n;
  }
  RL.Achievements.register({
    id: "unique",
    nameKey: "achv.unique",
    goal: 1,
    progress: uniques,
    check: function (state) { return uniques(state) >= 1; },
  });
})();
