/* Far reaches — set foot in ring 5. Progress is your current depth. */
(function () {
  function depth(state) { return RL.Game.ringAt(state, state.player.x, state.player.y); }
  RL.Achievements.register({
    id: "ring5",
    nameKey: "achv.ring5",
    goal: 5,
    progress: depth,
    check: function (state) { return depth(state) >= 5; },
  });
})();
