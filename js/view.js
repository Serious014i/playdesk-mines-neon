/* Draws the board, and owns zoom, pan and orientation. */
(function () {
  "use strict";

  var GF = (window.GF = window.GF || {});
  var Board = GF.Board;
  var NEVER = Infinity;

  /* Smallest tile that is comfortable to hit, in CSS pixels. */
  var TOUCH_TILE = 36;
  var MOUSE_TILE = 26;
  /* Below this, a touch zooms in rather than risking the wrong tile. */
  var TAP_MINIMUM = 24;

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
  }

  function backOut(t) {
    var p = t - 1;
    return 1 + 2.4 * p * p * p + 1.4 * p * p;
  }

  function View(canvas, stage) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.stage = stage;
    this.effects = new GF.Effects();
    this.board = null;
    this.demo = false;
    this.touch = window.matchMedia("(pointer: coarse)").matches;
    this.time = 0;
    this.activeUntil = 0;
    this.size = 30;
    this.x = 0;
    this.y = 0;
    this.goal = { size: 30, x: 0, y: 0 };
    this.auto = true;
    this.hover = -1;
    this.pressed = [];
    this.cursor = 0;
    this.cursorShown = false;
    this.startMark = -1;
    this.hintMark = -1;
    this.veiled = false;
    this.mapShownAt = -10;
    this.glide = { x: 0, y: 0 };
    this.resize();
  }

  View.prototype.wake = function (seconds) {
    this.activeUntil = Math.max(this.activeUntil, this.time + (seconds || 0.05));
  };

  View.prototype.setBoard = function (board, demo) {
    this.board = board;
    this.demo = Boolean(demo);
    this.openAt = new Float64Array(board.size).fill(NEVER);
    this.flagAt = new Float64Array(board.size).fill(-NEVER);
    this.boomAt = new Float64Array(board.size).fill(NEVER);
    this.flashAt = new Float64Array(board.size).fill(-NEVER);
    this.introAt = this.time;
    this.hover = -1;
    this.pressed = [];
    this.cursor = Math.floor(board.rows / 2) * board.cols + Math.floor(board.cols / 2);
    this.startMark = -1;
    this.hintMark = -1;
    this.veiled = false;
    this.auto = true;
    this.effects.clear();
    this.glide = { x: 0, y: 0 };
    this.layout(true);
    this.wake(1.2);
  };

  View.prototype.resize = function () {
    var center = this.board ? this.centerCell() : null;
    var ratio = clamp(window.devicePixelRatio || 1, 1, 3);
    this.ratio = ratio;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    var pixelWidth = Math.round(this.width * ratio);
    var pixelHeight = Math.round(this.height * ratio);
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }
    var box = this.stage.getBoundingClientRect();
    this.area = { x: box.left, y: box.top, width: box.width, height: box.height };
    if (this.board) this.layout(false, center);
    this.wake(0.3);
  };

  /* Long boards turn to match the screen; the tiles underneath never change. */
  View.prototype.layout = function (fresh, center) {
    var board = this.board;
    var area = this.demo ? { x: 0, y: 0, width: this.width, height: this.height } : this.area;
    this.frame = area;
    this.turned = board.cols !== board.rows && !this.demo && area.width < area.height === board.cols > board.rows;
    this.across = this.turned ? board.rows : board.cols;
    this.down = this.turned ? board.cols : board.rows;
    if (this.demo) {
      this.fit = Math.max(area.width / this.across, area.height / this.down);
      this.place(this.fit, (area.width - this.fit * this.across) / 2, (area.height - this.fit * this.down) / 2, true);
      return;
    }
    var margin = Math.min(12, Math.min(area.width, area.height) * 0.025);
    var fit = Math.min((area.width - margin * 2) / this.across, (area.height - margin * 2) / this.down);
    this.fit = this.snap(Math.max(6, Math.min(fit, Math.min(area.width, area.height) * 0.125)), true);
    this.largest = Math.max(this.fit, 76);
    var comfortable = this.touch ? TOUCH_TILE : MOUSE_TILE;
    this.standard = Math.max(this.fit, comfortable);
    var size = this.auto ? this.standard : clamp(this.goal.size, this.fit, this.largest);
    if (!center) center = { x: this.across / 2, y: this.down / 2 };
    else if (center.turned !== this.turned) center = { x: center.y, y: center.x };
    this.place(
      size,
      area.x + area.width / 2 - center.x * size,
      area.y + area.height / 2 - center.y * size,
      true
    );
  };

  View.prototype.snap = function (size, floor) {
    var pixels = size * this.ratio;
    return (floor ? Math.floor(pixels) : Math.round(pixels)) / this.ratio;
  };

  View.prototype.place = function (size, x, y, now) {
    var frame = this.frame;
    var margin = Math.min(14, size * 0.4);
    var width = size * this.across;
    var height = size * this.down;
    if (!this.demo) {
      x = this.bound(x, width, frame.x, frame.width, margin);
      y = this.bound(y, height, frame.y, frame.height, margin);
    }
    this.goal = { size: size, x: x, y: y };
    if (now) {
      this.size = size;
      this.x = x;
      this.y = y;
    }
    this.wake(0.4);
  };

  View.prototype.bound = function (value, length, start, room, margin) {
    if (length <= room) return start + (room - length) / 2;
    return clamp(value, start + room - length - margin, start + margin);
  };

  View.prototype.centerCell = function () {
    return {
      x: (this.frame.x + this.frame.width / 2 - this.goal.x) / this.goal.size,
      y: (this.frame.y + this.frame.height / 2 - this.goal.y) / this.goal.size,
      turned: this.turned
    };
  };

  View.prototype.pannable = function () {
    if (this.demo) return false;
    return (
      this.goal.size * this.across > this.frame.width + 0.5 || this.goal.size * this.down > this.frame.height + 0.5
    );
  };

  View.prototype.zoomable = function () {
    return !this.demo && this.fit < 40;
  };

  View.prototype.pan = function (dx, dy) {
    this.place(this.goal.size, this.goal.x + dx, this.goal.y + dy, true);
    this.mapShownAt = this.time;
    this.wake(1.4);
  };

  View.prototype.zoomTo = function (size, x, y, now) {
    if (this.demo) return;
    var next = clamp(now ? size : this.snap(size), this.fit, this.largest);
    if (x === undefined) {
      x = this.frame.x + this.frame.width / 2;
      y = this.frame.y + this.frame.height / 2;
    }
    var scale = next / this.goal.size;
    this.auto = false;
    this.place(next, x - (x - this.goal.x) * scale, y - (y - this.goal.y) * scale, now);
    this.mapShownAt = this.time;
    this.wake(1.4);
  };

  View.prototype.zoomBy = function (factor, x, y) {
    this.zoomTo(this.goal.size * factor, x, y);
  };

  View.prototype.showAll = function () {
    if (!this.demo && this.goal.size > this.fit) this.zoomTo(this.fit);
  };

  View.prototype.tooSmallToTap = function () {
    return this.goal.size < TAP_MINIMUM && this.fit < TAP_MINIMUM;
  };

  View.prototype.toCell = function (index) {
    var x = index % this.board.cols;
    var y = Math.floor(index / this.board.cols);
    return this.turned ? { x: y, y: x } : { x: x, y: y };
  };

  View.prototype.toIndex = function (x, y) {
    if (x < 0 || y < 0 || x >= this.across || y >= this.down) return -1;
    return this.turned ? x * this.board.cols + y : y * this.board.cols + x;
  };

  View.prototype.hit = function (x, y) {
    var frame = this.frame;
    if (!this.board || this.demo) return -1;
    if (x < frame.x || y < frame.y || x > frame.x + frame.width || y > frame.y + frame.height) return -1;
    return this.toIndex(Math.floor((x - this.x) / this.size), Math.floor((y - this.y) / this.size));
  };

  View.prototype.centerOf = function (index) {
    var cell = this.toCell(index);
    return { x: this.x + (cell.x + 0.5) * this.size, y: this.y + (cell.y + 0.5) * this.size };
  };

  View.prototype.reveal = function (index) {
    if (this.demo) return;
    var cell = this.toCell(index);
    var size = this.goal.size;
    var frame = this.frame;
    var edge = size * 1.2;
    var left = this.goal.x + cell.x * size;
    var top = this.goal.y + cell.y * size;
    var dx = 0;
    var dy = 0;
    if (left < frame.x + edge) dx = frame.x + edge - left;
    else if (left + size > frame.x + frame.width - edge) dx = frame.x + frame.width - edge - left - size;
    if (top < frame.y + edge) dy = frame.y + edge - top;
    else if (top + size > frame.y + frame.height - edge) dy = frame.y + frame.height - edge - top - size;
    if (dx || dy) this.place(size, this.goal.x + dx, this.goal.y + dy);
  };

  View.prototype.animateOpen = function (wave) {
    var deepest = wave.length ? wave[wave.length - 1].depth : 0;
    var pace = Math.min(0.032, 0.5 / Math.max(1, deepest));
    if (this.effects.calm) pace = 0;
    wave.forEach(function (step) {
      this.openAt[step.index] = this.time + step.depth * pace;
    }, this);
    this.wake(deepest * pace + 0.5);
  };

  View.prototype.animateFlag = function (index) {
    this.flagAt[index] = this.time;
    this.wake(0.4);
  };

  View.prototype.flash = function (cells) {
    cells.forEach(function (index) {
      this.flashAt[index] = this.time;
    }, this);
    this.wake(0.5);
  };

  View.prototype.distance = function (a, b) {
    var from = this.toCell(a);
    var to = this.toCell(b);
    return Math.sqrt((from.x - to.x) * (from.x - to.x) + (from.y - to.y) * (from.y - to.y));
  };

  View.prototype.draw = function (dt) {
    this.time += dt;
    this.effects.update(dt);
    if (!this.board) return;
    this.drift(dt);
    var marks = this.startMark >= 0 || this.hintMark >= 0;
    if (this.time > this.activeUntil && !this.effects.busy() && !marks) return;

    var context = this.context;
    var shake = this.effects.offset();
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    context.clearRect(0, 0, this.width, this.height);
    context.save();
    context.translate(shake.x, shake.y);
    if (!this.demo) this.drawTray(context);
    this.drawTiles(context);
    if (!this.demo) {
      this.drawMarks(context);
      context.restore();
      this.drawEdges(context);
      this.drawMap(context);
    } else {
      context.restore();
    }
    context.save();
    context.translate(shake.x, shake.y);
    this.effects.draw(context);
    context.restore();
  };

  View.prototype.drift = function (dt) {
    if (Math.abs(this.glide.x) + Math.abs(this.glide.y) > 12) {
      this.pan(this.glide.x * dt, this.glide.y * dt);
      var slow = Math.exp(-dt * 5);
      this.glide.x *= slow;
      this.glide.y *= slow;
    } else {
      this.glide.x = 0;
      this.glide.y = 0;
    }
    var goal = this.goal;
    if (this.size === goal.size && this.x === goal.x && this.y === goal.y) return;
    var ease = this.effects.calm ? 1 : 1 - Math.exp(-dt * 16);
    this.size += (goal.size - this.size) * ease;
    this.x += (goal.x - this.x) * ease;
    this.y += (goal.y - this.y) * ease;
    if (Math.abs(this.size - goal.size) < 0.02 && Math.abs(this.x - goal.x) + Math.abs(this.y - goal.y) < 0.3) {
      this.size = goal.size;
      this.x = goal.x;
      this.y = goal.y;
    }
    this.wake(0.1);
  };

  View.prototype.spriteSet = function () {
    var pixels = Math.max(4, Math.round(this.size * this.ratio));
    var settled = this.size === this.goal.size;
    var current = this.sprites;
    var stretched = current ? pixels / current.size : 0;
    if (!current || (settled && current.size !== pixels) || stretched > 1.6 || stretched < 0.6) {
      this.sprites = new GF.sprites.SpriteSet(pixels);
    }
    return this.sprites;
  };

  View.prototype.drawTray = function (context) {
    var pad = Math.min(8, this.size * 0.2);
    var frame = this.frame;
    context.save();
    context.beginPath();
    context.rect(frame.x, frame.y, frame.width, frame.height);
    context.clip();
    GF.sprites.rounded(
      context,
      this.x - pad,
      this.y - pad,
      this.size * this.across + pad * 2,
      this.size * this.down + pad * 2,
      this.size * 0.3
    );
    context.fillStyle = "rgba(12,9,26,0.85)";
    context.fill();
    context.strokeStyle = "rgba(170,150,255,0.24)";
    context.lineWidth = 1;
    context.stroke();
    context.restore();
  };

  View.prototype.drawTiles = function (context) {
    var board = this.board;
    var sprites = this.spriteSet();
    var frame = this.frame;
    var ratio = this.ratio;
    context.save();
    if (!this.demo) {
      context.beginPath();
      context.rect(frame.x, frame.y, frame.width, frame.height);
      context.clip();
    }
    var firstX = Math.max(0, Math.floor((frame.x - this.x) / this.size));
    var firstY = Math.max(0, Math.floor((frame.y - this.y) / this.size));
    var lastX = Math.min(this.across - 1, Math.floor((frame.x + frame.width - this.x) / this.size));
    var lastY = Math.min(this.down - 1, Math.floor((frame.y + frame.height - this.y) / this.size));
    var span = Math.max(1, this.across + this.down - 2);
    for (var y = firstY; y <= lastY; y += 1) {
      for (var x = firstX; x <= lastX; x += 1) {
        var left = Math.round((this.x + x * this.size) * ratio) / ratio;
        var top = Math.round((this.y + y * this.size) * ratio) / ratio;
        this.drawTile(context, sprites, board, this.toIndex(x, y), left, top, (x + y) / span);
      }
    }
    context.restore();
  };

  View.prototype.drawTile = function (context, sprites, board, index, left, top, blend) {
    var size = this.size;
    var intro = (this.time - this.introAt - blend * 0.35) / 0.3;
    if (this.effects.calm || this.demo) intro = 1;
    if (intro <= 0) return;
    if (intro < 1) {
      this.stamp(context, sprites.cover(blend), left, top, size, 0.5 + 0.5 * backOut(intro), intro);
      return;
    }

    var state = board.state[index];
    if (this.veiled) {
      this.stamp(context, sprites.cover(blend), left, top, size, 1, 1);
      return;
    }
    var boomed = this.time >= this.boomAt[index];
    var openAge = (this.time - this.openAt[index]) / 0.2;
    var open = state === Board.OPEN && openAge > 0;

    if (open || boomed) {
      var age = boomed ? (this.time - this.boomAt[index]) / 0.25 : openAge;
      this.stamp(context, sprites.well(boomed), left, top, size, 1, 1);
      var pop = age < 1 && !this.effects.calm ? 0.55 + 0.45 * backOut(age) : 1;
      if (boomed) this.stamp(context, sprites.mine(), left, top, size, pop, 1);
      else if (board.counts[index]) this.stamp(context, sprites.number(board.counts[index]), left, top, size, pop, 1);
      if (age < 1 && !this.effects.calm) this.stamp(context, sprites.cover(blend), left, top, size, 1 + age * 0.22, 1 - age);
    } else {
      this.stamp(context, sprites.cover(blend), left, top, size, 1, 1);
      var flagAge = (this.time - this.flagAt[index]) / 0.22;
      if (state === Board.FLAG && flagAge >= 0) {
        var wrong = board.result === "lost" && !board.mines[index] && this.showWrong;
        this.stamp(context, sprites.flag(), left, top, size, flagAge < 1 ? 1.7 - 0.7 * backOut(flagAge) : 1, wrong ? 0.45 : 1);
        if (wrong) this.stamp(context, sprites.cross(), left, top, size, 1, 1);
      }
      if (index === this.hover && !this.touch) this.tint(context, left, top, "rgba(255,255,255,0.16)");
      if (this.pressed.indexOf(index) >= 0) this.tint(context, left, top, "rgba(255,255,255,0.34)");
    }

    var flashAge = (this.time - this.flashAt[index]) / 0.42;
    if (flashAge >= 0 && flashAge < 1) {
      this.tint(context, left, top, "rgba(255,246,214," + (0.6 * (1 - flashAge)).toFixed(3) + ")");
    }
  };

  View.prototype.stamp = function (context, sprite, left, top, size, scale, alpha) {
    var drawn = size * scale;
    var shift = (size - drawn) / 2;
    if (alpha < 1) context.globalAlpha = Math.max(0, alpha);
    context.drawImage(sprite, left + shift, top + shift, drawn, drawn);
    if (alpha < 1) context.globalAlpha = 1;
  };

  View.prototype.tint = function (context, left, top, color) {
    var gap = this.size * 0.035;
    GF.sprites.rounded(context, left + gap, top + gap, this.size - gap * 2, this.size - gap * 2, this.size * 0.19);
    context.fillStyle = color;
    context.fill();
  };

  View.prototype.drawMarks = function (context) {
    if (this.veiled) return;
    var frame = this.frame;
    context.save();
    context.beginPath();
    context.rect(frame.x, frame.y, frame.width, frame.height);
    context.clip();
    if (this.startMark >= 0) this.drawBeacon(context, this.startMark, "#fff1b8");
    if (this.hintMark >= 0) this.drawBeacon(context, this.hintMark, "#8dffcf");
    if (this.cursorShown) {
      var spot = this.centerOf(this.cursor);
      var half = this.size * 0.5;
      context.strokeStyle = "#ffffff";
      context.lineWidth = Math.max(2, this.size * 0.07);
      context.shadowColor = "#ffffff";
      context.shadowBlur = this.size * 0.2;
      GF.sprites.rounded(context, spot.x - half, spot.y - half, half * 2, half * 2, this.size * 0.2);
      context.stroke();
    }
    context.restore();
  };

  View.prototype.drawBeacon = function (context, index, color) {
    var spot = this.centerOf(index);
    var pulse = this.effects.calm ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 4.2);
    context.save();
    context.fillStyle = color;
    context.strokeStyle = color;
    context.shadowColor = color;
    context.shadowBlur = this.size * 0.4;
    GF.sprites.starPath(context, spot.x, spot.y, this.size * (0.3 + pulse * 0.09), this.size * 0.09, 4, 0);
    context.fill();
    context.globalAlpha = 0.9 - pulse * 0.6;
    context.lineWidth = Math.max(1.5, this.size * 0.06);
    var half = this.size * (0.48 + pulse * 0.14);
    GF.sprites.rounded(context, spot.x - half, spot.y - half, half * 2, half * 2, this.size * 0.22);
    context.stroke();
    context.restore();
  };

  /* A soft shade on any side with more board beyond it. */
  View.prototype.drawEdges = function (context) {
    if (!this.pannable()) return;
    var frame = this.frame;
    var depth = Math.min(26, frame.width * 0.08);
    var right = frame.x + frame.width;
    var bottom = frame.y + frame.height;
    var self = this;
    function shade(hidden, x0, y0, x1, y1, x, y, width, height) {
      if (hidden < 2) return;
      var gradient = context.createLinearGradient(x0, y0, x1, y1);
      gradient.addColorStop(0, "rgba(8,6,18," + (Math.min(1, hidden / self.size) * 0.85).toFixed(3) + ")");
      gradient.addColorStop(1, "rgba(8,6,18,0)");
      context.fillStyle = gradient;
      context.fillRect(x, y, width, height);
    }
    shade(frame.x - this.x, frame.x, 0, frame.x + depth, 0, frame.x, frame.y, depth, frame.height);
    shade(this.x + this.size * this.across - right, right, 0, right - depth, 0, right - depth, frame.y, depth, frame.height);
    shade(frame.y - this.y, 0, frame.y, 0, frame.y + depth, frame.x, frame.y, frame.width, depth);
    shade(this.y + this.size * this.down - bottom, 0, bottom, 0, bottom - depth, frame.x, bottom - depth, frame.width, depth);
  };

  /* Overview shown only while the board moves, so it never hides a tile at rest. */
  View.prototype.drawMap = function (context) {
    var age = this.time - this.mapShownAt;
    if (!this.pannable() || this.veiled || age > 1.2) return;
    var frame = this.frame;
    var limit = Math.min(frame.width, frame.height) * 0.34;
    var dot = Math.min(limit / this.across, limit / this.down);
    dot = Math.max(1.5, Math.min(5, dot));
    var width = dot * this.across;
    var height = dot * this.down;
    var left = frame.x + frame.width - width - 14;
    var top = frame.y + 14;
    context.save();
    context.globalAlpha = age < 0.8 ? 0.94 : 0.94 * (1 - (age - 0.8) / 0.4);
    GF.sprites.rounded(context, left - 6, top - 6, width + 12, height + 12, 6);
    context.fillStyle = "rgba(8,6,18,0.92)";
    context.fill();
    context.strokeStyle = "rgba(190,175,255,0.4)";
    context.lineWidth = 1;
    context.stroke();
    for (var i = 0; i < this.board.size; i += 1) {
      var cell = this.toCell(i);
      var state = this.board.state[i];
      context.fillStyle = state === Board.OPEN ? "#1c1838" : state === Board.FLAG ? GF.sprites.flagColor : "#6d64c9";
      context.fillRect(left + cell.x * dot, top + cell.y * dot, dot - 0.4, dot - 0.4);
    }
    var scale = dot / this.size;
    var viewLeft = clamp((frame.x - this.x) * scale, 0, width);
    var viewTop = clamp((frame.y - this.y) * scale, 0, height);
    var viewRight = clamp((frame.x + frame.width - this.x) * scale, 0, width);
    var viewBottom = clamp((frame.y + frame.height - this.y) * scale, 0, height);
    context.strokeStyle = "#ffffff";
    context.lineWidth = 1.5;
    context.strokeRect(left + viewLeft, top + viewTop, viewRight - viewLeft, viewBottom - viewTop);
    context.restore();
  };

  GF.View = View;
})();
