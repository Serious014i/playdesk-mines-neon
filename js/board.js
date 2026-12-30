/*
 * Board rules, ported from emoji-minesweeper (github.com/muan/emoji-minesweeper).
 * Copyright (c) 2019 Mu-An Chiou, MIT License. See LICENSE.
 *
 * Kept from the original Game object: the mine array and its shuffle, neighbour
 * counting, the recursive open, "restart the layout if the first pick is a mine"
 * and the win and loss checks. Changed: state lives in typed arrays instead of
 * DOM nodes, opening is iterative and records wave depth for the animation, the
 * first pick always clears an area, and double click became a flag-checked chord.
 */
(function (root) {
  "use strict";

  var GF = (root.GF = root.GF || {});
  var COVERED = 0;
  var OPEN = 1;
  var FLAG = 2;

  function Board(cols, rows, mineCount) {
    this.cols = cols;
    this.rows = rows;
    this.size = cols * rows;
    this.mineCount = mineCount;
    this.mines = new Uint8Array(this.size);
    this.counts = new Uint8Array(this.size);
    this.state = new Uint8Array(this.size);
    this.neighbors = Board.neighborTable(cols, rows);
    this.placed = false;
    this.opened = 0;
    this.flags = 0;
    this.defused = 0;
    this.result = "";
    this.hit = -1;
  }

  Board.COVERED = COVERED;
  Board.OPEN = OPEN;
  Board.FLAG = FLAG;

  var tables = {};
  Board.neighborTable = function (cols, rows) {
    var key = cols + "x" + rows;
    if (tables[key]) return tables[key];
    var table = [];
    for (var y = 0; y < rows; y += 1) {
      for (var x = 0; x < cols; x += 1) {
        var list = [];
        for (var dy = -1; dy <= 1; dy += 1) {
          for (var dx = -1; dx <= 1; dx += 1) {
            var nx = x + dx;
            var ny = y + dy;
            if (!dx && !dy) continue;
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
            list.push(ny * cols + nx);
          }
        }
        table.push(list);
      }
    }
    tables[key] = table;
    return table;
  };

  Board.shuffle = function (array, random) {
    var current = array.length;
    while (current !== 0) {
      var pick = Math.floor(random() * current);
      current -= 1;
      var held = array[current];
      array[current] = array[pick];
      array[pick] = held;
    }
    return array;
  };

  /* Returns a mine map that leaves `start` and everything touching it empty. */
  Board.mineArray = function (cols, rows, mineCount, start, random) {
    var size = cols * rows;
    var safe = new Uint8Array(size);
    safe[start] = 1;
    Board.neighborTable(cols, rows)[start].forEach(function (index) {
      safe[index] = 1;
    });
    var spots = [];
    for (var i = 0; i < size; i += 1) {
      if (!safe[i]) spots.push(i);
    }
    Board.shuffle(spots, random);
    var mines = new Uint8Array(size);
    for (var m = 0; m < mineCount; m += 1) mines[spots[m]] = 1;
    return mines;
  };

  Board.countMines = function (cols, rows, mines) {
    var table = Board.neighborTable(cols, rows);
    var counts = new Uint8Array(cols * rows);
    for (var i = 0; i < counts.length; i += 1) {
      if (!mines[i]) continue;
      var list = table[i];
      for (var n = 0; n < list.length; n += 1) counts[list[n]] += 1;
    }
    return counts;
  };

  Board.prototype.place = function (mines) {
    this.mines = mines;
    this.counts = Board.countMines(this.cols, this.rows, mines);
    this.placed = true;
  };

  Board.prototype.minesLeft = function () {
    return this.mineCount - this.flags;
  };

  Board.prototype.safeLeft = function () {
    return this.size - this.mineCount - this.opened;
  };

  Board.prototype.progress = function () {
    return this.opened / (this.size - this.mineCount);
  };

  Board.prototype.toggleFlag = function (index) {
    if (this.result || this.state[index] === OPEN) return false;
    if (this.state[index] === FLAG) {
      this.state[index] = COVERED;
      this.flags -= 1;
    } else {
      this.state[index] = FLAG;
      this.flags += 1;
    }
    return true;
  };

  /* Opens a covered tile. Returns [{ index, depth }] in wave order. */
  Board.prototype.open = function (index) {
    if (this.result || !this.placed || this.state[index] !== COVERED) return [];
    var wave = this.spread([index]);
    this.check();
    return wave;
  };

  /* Opens every unflagged neighbour once the flags match the number. */
  Board.prototype.chord = function (index) {
    if (this.result || !this.canChord(index)) return [];
    var state = this.state;
    var targets = this.neighbors[index].filter(function (n) {
      return state[n] === COVERED;
    });
    var wave = this.spread(targets);
    this.check();
    return wave;
  };

  Board.prototype.flagsAround = function (index) {
    var state = this.state;
    return this.neighbors[index].reduce(function (sum, n) {
      return sum + (state[n] === FLAG ? 1 : 0);
    }, 0);
  };

  Board.prototype.coveredAround = function (index) {
    var state = this.state;
    return this.neighbors[index].filter(function (n) {
      return state[n] === COVERED;
    });
  };

  Board.prototype.canChord = function (index) {
    if (this.state[index] !== OPEN || !this.counts[index]) return false;
    return this.flagsAround(index) === this.counts[index] && this.coveredAround(index).length > 0;
  };

  Board.prototype.spread = function (starts) {
    var state = this.state;
    var wave = [];
    var depth = 0;
    var ring = starts;
    while (ring.length) {
      var next = [];
      for (var i = 0; i < ring.length; i += 1) {
        var index = ring[i];
        if (state[index] !== COVERED) continue;
        if (this.mines[index]) {
          if (this.hit < 0) this.hit = index;
          wave.push({ index: index, depth: depth });
          continue;
        }
        state[index] = OPEN;
        this.opened += 1;
        wave.push({ index: index, depth: depth });
        if (!this.counts[index]) {
          var list = this.neighbors[index];
          for (var n = 0; n < list.length; n += 1) {
            if (state[list[n]] === COVERED) next.push(list[n]);
          }
        }
      }
      ring = next;
      depth += 1;
    }
    return wave;
  };

  Board.prototype.check = function () {
    if (this.hit >= 0) this.result = "lost";
    else if (this.safeLeft() === 0) this.result = "won";
  };

  /* Second chance: the mine that went off becomes a correct flag. */
  Board.prototype.revive = function () {
    if (this.result !== "lost") return -1;
    var index = this.hit;
    this.result = "";
    this.hit = -1;
    this.state[index] = FLAG;
    this.flags += 1;
    this.defused += 1;
    this.check();
    return index;
  };

  GF.Board = Board;
})(typeof window === "undefined" ? globalThis : window);
