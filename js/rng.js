/* rng.js - deterministic seeded PRNG (xmur3 hash + sfc32).
   DOM-free so it can be unit-tested in Node. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});

  // xmur3: string -> 32-bit seeded function producing 4 seeds for sfc32
  function xmur3(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
  }

  // sfc32: small-fast-counter PRNG. Returns an RNG object.
  function sfc32(a, b, c, d) {
    var rng = {
      a: a >>> 0, b: b >>> 0, c: c >>> 0, d: d >>> 0,
    };
    rng.next = function () {
      var a = rng.a >>> 0, b = rng.b >>> 0, c = rng.c >>> 0, d = rng.d >>> 0;
      var t = (a + b) | 0;
      t = (t + d) | 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11);
      c = (c + t) | 0;
      // store unsigned so serialized state survives JSON round-trips
      rng.a = a >>> 0; rng.b = b >>> 0; rng.c = c >>> 0; rng.d = d >>> 0;
      return (t >>> 0) / 4294967296;
    };
    rng.int = function (n) { return Math.floor(rng.next() * n); };          // [0,n)
    rng.range = function (lo, hi) { return lo + rng.int(hi - lo + 1); };     // [lo,hi]
    rng.pick = function (arr) { return arr[rng.int(arr.length)]; };
    rng.chance = function (p) { return rng.next() < p; };
    rng.shuffle = function (arr) {
      for (var i = arr.length - 1; i > 0; i--) {
        var j = rng.int(i + 1);
        var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    };
    return rng;
  }

  RL.sfc32 = sfc32;

  // Build an RNG from an arbitrary seed string.
  RL.makeRng = function (seedStr) {
    var seed = xmur3(String(seedStr));
    return sfc32(seed(), seed(), seed(), seed());
  };

  // Derive an independent RNG for a specific dungeon depth (deterministic).
  RL.depthRng = function (seedStr, depth) {
    return RL.makeRng(seedStr + "::depth::" + depth);
  };

  // Random human-friendly seed word if the player leaves it blank.
  var WORDS = ["ember","hollow","crypt","ash","vale","gloom","spire","moss",
               "iron","bone","mist","root","stone","wraith","delve","grave"];
  RL.randomSeed = function () {
    // Use Math.random here (fresh world each click), not the game RNG.
    var w = WORDS[Math.floor(Math.random() * WORDS.length)];
    var n = Math.floor(Math.random() * 9000) + 1000;
    return w + "-" + n;
  };

  // Export for Node tests.
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { makeRng: RL.makeRng, depthRng: RL.depthRng, randomSeed: RL.randomSeed };
  }
})();