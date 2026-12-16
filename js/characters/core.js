/* ---------------------------------------------------------------------------
   characters/core.js - the character registry, structured like
   js/achievements/core.js: each playable character lives in its own module
   next to this one and registers its definition; RL.CLASSES (the registry the
   UI and the rules read) is filled in registration order, which is the
   title-screen class-list order.

   DOM-free. Loaded right after data.js.
   --------------------------------------------------------------------------- */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});

  RL.Characters = {
    register: function (def) {
      (RL.CLASSES = RL.CLASSES || {})[def.key] = def;
    },
  };
})();
