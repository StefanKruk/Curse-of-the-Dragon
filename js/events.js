/* ---------------------------------------------------------------------------
   events.js - a minimal publish/subscribe bus (observer pattern).

   The rule core emits domain events (something happened); browser-side code
   and future extensions subscribe without the core knowing they exist. Keeps
   cross-cutting reactions (feedback, logging, audio, future stats) out of the
   rules themselves.

     RL.Events.on("achv:unlocked", function (info) { ... })
     RL.Events.emit("achv:unlocked", { id: "firstkill" })
     RL.Events.off(name, fn)

   Handlers are called in registration order; a throwing handler never stops
   the others. DOM-free and dependency-free.
   --------------------------------------------------------------------------- */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});

  var subs = {};

  RL.Events = {
    on: function (name, fn) {
      if (typeof fn !== "function") return;
      (subs[name] = subs[name] || []).push(fn);
    },
    off: function (name, fn) {
      var list = subs[name];
      if (!list) return;
      for (var i = list.length - 1; i >= 0; i--) if (list[i] === fn) list.splice(i, 1);
    },
    emit: function (name, info) {
      var list = subs[name];
      if (!list || !list.length) return;
      var copy = list.slice(); // handlers may unsubscribe mid-emit
      for (var i = 0; i < copy.length; i++) {
        try { copy[i](info); } catch (e) { /* one bad listener, no cascade */ }
      }
    },
  };
})();
