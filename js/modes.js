/* Difficulty table and the shared daily board. */
(function (root) {
  "use strict";

  var GF = (root.GF = root.GF || {});
  var DAILY_MINES = [34, 36, 38, 41, 44, 47, 50];
  var DAILY_SIZE = 16;

  var modes = {
    easy: { id: "easy", name: "Easy", cols: 9, rows: 9, mines: 10 },
    medium: { id: "medium", name: "Medium", cols: 16, rows: 16, mines: 40 },
    expert: { id: "expert", name: "Expert", cols: 30, rows: 16, mines: 99 }
  };

  /*
   * The date alone decides the layout and the starting tile, so everyone gets
   * the same board. It climbs from 34 mines on Monday to 50 on Sunday.
   */
  function daily(key) {
    var seed = GF.rng.hashSeed("glintfield-daily-" + key);
    var random = GF.rng.createRng(seed);
    var x = 2 + Math.floor(random() * (DAILY_SIZE - 4));
    var y = 2 + Math.floor(random() * (DAILY_SIZE - 4));
    return {
      id: "daily",
      name: "Daily",
      key: key,
      cols: DAILY_SIZE,
      rows: DAILY_SIZE,
      mines: DAILY_MINES[GF.rng.weekday(key)],
      start: y * DAILY_SIZE + x,
      seed: GF.rng.hashSeed("glintfield-layout-" + key)
    };
  }

  function dailyLayout(mode) {
    return GF.solver.generate(mode);
  }

  GF.modes = { list: modes, daily: daily, dailyLayout: dailyLayout };
})(typeof window === "undefined" ? globalThis : window);
