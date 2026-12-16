/* Endurance — survive the configured turn count in a single run. */
(function () {
  RL.Achievements.register({
    id: "survive",
    nameKey: "achv.survive",
    goal: RL.CFG.SURVIVE_TURNS,
    progress: function (state) { return state.turn; },
    check: function (state) { return state.turn >= RL.CFG.SURVIVE_TURNS; },
  });
})();
