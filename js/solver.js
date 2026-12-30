/*
 * Deduction engine. It only sees what a player sees, so a layout it finishes
 * from the first opening never needs a guess. Also powers the hint button.
 */
(function (root) {
  "use strict";

  var GF = (root.GF = root.GF || {});
  var ENDGAME_LIMIT = 12;
  var MAX_ATTEMPTS = 2000;

  function Solver(cols, rows, mineCount, counts) {
    this.size = cols * rows;
    this.mineCount = mineCount;
    this.counts = counts;
    this.neighbors = GF.Board.neighborTable(cols, rows);
    this.known = new Uint8Array(this.size); // 0 unknown, 1 open, 2 deduced mine
    this.safe = [];
    this.openCount = 0;
    this.markCount = 0;
  }

  Solver.prototype.reveal = function (index) {
    var stack = [index];
    while (stack.length) {
      var cell = stack.pop();
      if (this.known[cell]) continue;
      this.known[cell] = 1;
      this.openCount += 1;
      if (this.counts[cell]) continue;
      var list = this.neighbors[cell];
      for (var i = 0; i < list.length; i += 1) {
        if (!this.known[list[i]]) stack.push(list[i]);
      }
    }
  };

  Solver.prototype.mark = function (index) {
    if (this.known[index]) return;
    this.known[index] = 2;
    this.markCount += 1;
  };

  /* Unknown neighbours of an open number, with the mines still missing. */
  Solver.prototype.constraint = function (index) {
    var unknown = [];
    var left = this.counts[index];
    var list = this.neighbors[index];
    for (var i = 0; i < list.length; i += 1) {
      var status = this.known[list[i]];
      if (status === 0) unknown.push(list[i]);
      else if (status === 2) left -= 1;
    }
    return { cells: unknown, left: left };
  };

  /* Finds safe tiles and mines from one number at a time. */
  Solver.prototype.stepSingle = function () {
    var changed = false;
    for (var i = 0; i < this.size; i += 1) {
      if (this.known[i] !== 1 || !this.counts[i]) continue;
      var rule = this.constraint(i);
      if (!rule.cells.length) continue;
      if (rule.left === 0) {
        this.safe = this.safe.concat(rule.cells);
        return true;
      }
      if (rule.left === rule.cells.length) {
        rule.cells.forEach(this.mark, this);
        changed = true;
      }
    }
    return changed;
  };

  /*
   * Compares two overlapping numbers. If B needs exactly as many extra mines as
   * it has private tiles, those are all mines and A's private tiles are safe.
   */
  Solver.prototype.stepPair = function () {
    var rules = [];
    var byCell = {};
    for (var i = 0; i < this.size; i += 1) {
      if (this.known[i] !== 1 || !this.counts[i]) continue;
      var rule = this.constraint(i);
      if (!rule.cells.length) continue;
      rule.id = rules.length;
      rules.push(rule);
      for (var c = 0; c < rule.cells.length; c += 1) {
        (byCell[rule.cells[c]] = byCell[rule.cells[c]] || []).push(rule);
      }
    }
    for (var a = 0; a < rules.length; a += 1) {
      var ruleA = rules[a];
      var tried = {};
      for (var k = 0; k < ruleA.cells.length; k += 1) {
        var touching = byCell[ruleA.cells[k]];
        for (var t = 0; t < touching.length; t += 1) {
          var ruleB = touching[t];
          if (ruleB === ruleA || tried[ruleB.id]) continue;
          tried[ruleB.id] = true;
          var onlyB = without(ruleB.cells, ruleA.cells);
          if (ruleB.left - ruleA.left !== onlyB.length) continue;
          var onlyA = without(ruleA.cells, ruleB.cells);
          if (!onlyA.length && !onlyB.length) continue;
          onlyB.forEach(this.mark, this);
          this.safe = this.safe.concat(onlyA);
          return true;
        }
      }
    }
    return false;
  };

  /* Uses the mine counter once few enough tiles remain to check every case. */
  Solver.prototype.stepCount = function () {
    var unknown = [];
    for (var i = 0; i < this.size; i += 1) {
      if (!this.known[i]) unknown.push(i);
    }
    var left = this.mineCount - this.markCount;
    if (!unknown.length) return false;
    if (left === 0) {
      this.safe = unknown;
      return true;
    }
    if (unknown.length > ENDGAME_LIMIT) return false;

    var slot = {};
    unknown.forEach(function (cell, position) {
      slot[cell] = position;
    });
    var rules = [];
    for (var n = 0; n < this.size; n += 1) {
      if (this.known[n] !== 1 || !this.counts[n]) continue;
      var rule = this.constraint(n);
      if (!rule.cells.length) continue;
      var mask = 0;
      for (var c = 0; c < rule.cells.length; c += 1) mask |= 1 << slot[rule.cells[c]];
      rules.push({ mask: mask, left: rule.left });
    }
    var everMine = 0;
    var alwaysMine = (1 << unknown.length) - 1;
    for (var layout = 0; layout < 1 << unknown.length; layout += 1) {
      if (bits(layout) !== left) continue;
      var fits = true;
      for (var r = 0; r < rules.length && fits; r += 1) {
        fits = bits(layout & rules[r].mask) === rules[r].left;
      }
      if (!fits) continue;
      everMine |= layout;
      alwaysMine &= layout;
    }
    var found = false;
    unknown.forEach(function (cell, position) {
      if (!(everMine & (1 << position))) {
        this.safe.push(cell);
        found = true;
      } else if (alwaysMine & (1 << position)) {
        this.mark(cell);
        found = true;
      }
    }, this);
    return found;
  };

  Solver.prototype.findSafe = function () {
    while (!this.safe.length) {
      if (!this.stepSingle() && !this.stepPair() && !this.stepCount()) return [];
    }
    return this.safe;
  };

  Solver.prototype.run = function (start) {
    this.reveal(start);
    while (this.openCount < this.size - this.mineCount) {
      if (!this.findSafe().length) return false;
      var batch = this.safe;
      this.safe = [];
      batch.forEach(this.reveal, this);
    }
    return true;
  };

  function bits(value) {
    var count = 0;
    while (value) {
      value &= value - 1;
      count += 1;
    }
    return count;
  }

  function without(list, removed) {
    return list.filter(function (item) {
      return removed.indexOf(item) < 0;
    });
  }

  function solvable(cols, rows, mines, start) {
    var total = 0;
    for (var i = 0; i < mines.length; i += 1) total += mines[i];
    var counts = GF.Board.countMines(cols, rows, mines);
    return new Solver(cols, rows, total, counts).run(start);
  }

  /*
   * Tries layouts in order until one needs no guess, so the result depends only
   * on the seed. About one Expert layout in seven passes; a few tries is normal.
   */
  function generate(options) {
    var random = GF.rng.createRng(options.seed);
    var attempts = 0;
    var mines = null;
    var exact = false;
    while (!exact && attempts < MAX_ATTEMPTS) {
      mines = GF.Board.mineArray(options.cols, options.rows, options.mines, options.start, random);
      exact = solvable(options.cols, options.rows, mines, options.start);
      attempts += 1;
    }
    return { mines: mines, attempts: attempts, exact: exact };
  }

  /* A tile the visible numbers prove safe, or -1 when nothing is provable. */
  function hint(board, near) {
    var solver = new Solver(board.cols, board.rows, board.mineCount, board.counts);
    for (var i = 0; i < board.size; i += 1) {
      if (board.state[i] === GF.Board.OPEN) {
        solver.known[i] = 1;
        solver.openCount += 1;
      }
    }
    var options = solver.findSafe();
    if (!options.length) return -1;
    var best = options[0];
    var bestDistance = Infinity;
    options.forEach(function (index) {
      var dx = (index % board.cols) - (near % board.cols);
      var dy = Math.floor(index / board.cols) - Math.floor(near / board.cols);
      var distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    });
    return best;
  }

  GF.solver = {
    Solver: Solver,
    solvable: solvable,
    generate: generate,
    hint: hint
  };
})(typeof window === "undefined" ? globalThis : window);
