/* Saved settings, records and streaks. */
(function (root) {
  "use strict";

  var GF = (root.GF = root.GF || {});
  var KEY = "glintfield.v1";
  var KEEP_DAYS = 60;
  var LEVELS = ["easy", "medium", "expert"];

  function blank() {
    var data = {
      muted: false,
      music: true,
      coached: false,
      last: "easy",
      levels: {},
      daily: { streak: 0, best: 0, last: "", results: {}, tryKey: "", tries: 0 }
    };
    LEVELS.forEach(function (id) {
      data.levels[id] = { best: 0, wins: 0, plays: 0, streak: 0, bestStreak: 0 };
    });
    return data;
  }

  function count(value) {
    return typeof value === "number" && isFinite(value) && value >= 0 ? value : 0;
  }

  function isKey(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  }

  /* Rebuilds the save field by field, so a damaged or edited one cannot break play. */
  function clean(raw) {
    var data = blank();
    if (!raw || typeof raw !== "object") return data;
    data.muted = raw.muted === true;
    data.music = raw.music !== false;
    data.coached = raw.coached === true;
    if (LEVELS.indexOf(raw.last) >= 0 || raw.last === "daily") data.last = raw.last;
    LEVELS.forEach(function (id) {
      var from = (raw.levels && raw.levels[id]) || {};
      Object.keys(data.levels[id]).forEach(function (field) {
        data.levels[id][field] = count(from[field]);
      });
    });
    var daily = raw.daily || {};
    data.daily.streak = count(daily.streak);
    data.daily.best = count(daily.best);
    data.daily.last = isKey(daily.last) ? daily.last : "";
    data.daily.tryKey = isKey(daily.tryKey) ? daily.tryKey : "";
    data.daily.tries = count(daily.tries);
    Object.keys(daily.results || {})
      .filter(isKey)
      .sort()
      .slice(-KEEP_DAYS)
      .forEach(function (key) {
        var result = daily.results[key] || {};
        data.daily.results[key] = {
          time: count(result.time),
          tries: count(result.tries),
          assisted: result.assisted === true
        };
      });
    return data;
  }

  function load() {
    try {
      return clean(JSON.parse(window.localStorage.getItem(KEY)));
    } catch (error) {
      return blank();
    }
  }

  function save(data) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(data));
    } catch (error) {
      /* Storage is full or blocked: play continues without saving. */
    }
  }

  /* Returns true when this run set a new best time. */
  function recordLevel(data, id, won, time, assisted) {
    var level = data.levels[id];
    level.plays += 1;
    if (!won) {
      level.streak = 0;
      return false;
    }
    level.wins += 1;
    level.streak += 1;
    level.bestStreak = Math.max(level.bestStreak, level.streak);
    if (assisted || (level.best && time >= level.best)) return false;
    level.best = time;
    return true;
  }

  function countTry(data, key) {
    if (data.daily.tryKey !== key) {
      data.daily.tryKey = key;
      data.daily.tries = 0;
    }
    data.daily.tries += 1;
  }

  /* Only the first solve of a date counts. Returns false for a replay. */
  function recordDaily(data, key, time, assisted) {
    var daily = data.daily;
    if (daily.results[key]) return false;
    var tries = daily.tryKey === key ? daily.tries : 1;
    daily.results[key] = { time: time, tries: Math.max(1, tries), assisted: assisted };
    var gap = daily.last ? GF.rng.dayNumber(key) - GF.rng.dayNumber(daily.last) : 0;
    if (!daily.last || gap > 1) daily.streak = 1;
    else if (gap === 1) daily.streak += 1;
    if (!daily.last || gap > 0) daily.last = key;
    daily.best = Math.max(daily.best, daily.streak);
    return true;
  }

  /* A streak stays alive until a whole day passes without a solve. */
  function currentStreak(data, today) {
    if (!data.daily.last) return 0;
    return GF.rng.dayNumber(today) - GF.rng.dayNumber(data.daily.last) > 1 ? 0 : data.daily.streak;
  }

  function toCode(data) {
    return window.btoa(JSON.stringify(data));
  }

  function fromCode(code) {
    try {
      var raw = JSON.parse(window.atob(code.trim()));
      return raw && raw.levels && raw.daily ? clean(raw) : null;
    } catch (error) {
      return null;
    }
  }

  GF.store = {
    blank: blank,
    clean: clean,
    load: load,
    save: save,
    recordLevel: recordLevel,
    countTry: countTry,
    recordDaily: recordDaily,
    currentStreak: currentStreak,
    toCode: toCode,
    fromCode: fromCode
  };
})(typeof window === "undefined" ? globalThis : window);
