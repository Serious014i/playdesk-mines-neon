/* Seeded random numbers and calendar-day keys. */
(function (root) {
  "use strict";

  var GF = (root.GF = root.GF || {});

  function hashSeed(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= h >>> 15;
    h = Math.imul(h, 2246822507);
    h ^= h >>> 13;
    return h >>> 0;
  }

  /* mulberry32: integer-only, so every browser produces the same sequence. */
  function createRng(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randomSeed() {
    return (Math.random() * 4294967296) >>> 0;
  }

  function pad(value) {
    return value < 10 ? "0" + value : String(value);
  }

  function dayKey(date) {
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }

  function dayNumber(key) {
    var parts = key.split("-");
    return Math.round(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])) / 86400000);
  }

  function keyFromDayNumber(number) {
    var date = new Date(number * 86400000);
    return date.getUTCFullYear() + "-" + pad(date.getUTCMonth() + 1) + "-" + pad(date.getUTCDate());
  }

  /* 0 is Monday, 6 is Sunday. */
  function weekday(key) {
    return (((dayNumber(key) + 3) % 7) + 7) % 7;
  }

  GF.rng = {
    hashSeed: hashSeed,
    createRng: createRng,
    randomSeed: randomSeed,
    dayKey: dayKey,
    dayNumber: dayNumber,
    keyFromDayNumber: keyFromDayNumber,
    weekday: weekday
  };
})(typeof window === "undefined" ? globalThis : window);
