// Seeded random numbers for Duskline GP: every random choice in the game
// comes from a fixed seed, so a race always plays out the same way.
(function () {
  'use strict';

  // mulberry32: small fast deterministic PRNG.
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Turn a short string into a stable 32-bit seed.
  function hashSeed(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // Range helper: rand(0, 1), rand(lo, hi).
  function makeRange(rand) {
    return function (lo, hi) {
      if (hi === undefined) return rand() * lo;
      return lo + rand() * (hi - lo);
    };
  }

  window.DuskRng = {
    mulberry32: mulberry32,
    hashSeed: hashSeed,
    makeRange: makeRange,
  };
})();
