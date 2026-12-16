/* First blood — slay your first monster. */
(function () {
  RL.Achievements.register({
    id: "firstkill",
    nameKey: "achv.firstkill",
    goal: 1,
    progress: function (state) { return state.player.kills; },
    check: function (state) { return state.player.kills >= 1; },
  });
})();
