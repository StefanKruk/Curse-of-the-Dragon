/* Cursebreaker — claim the Star Amulet and win the run. */
(function () {
  RL.Achievements.register({
    id: "win",
    nameKey: "achv.win",
    goal: 1,
    progress: function (state) { return state.player.victory ? 1 : 0; },
    check: function (state) { return !!state.player.victory; },
  });
})();
