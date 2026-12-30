/* Vector artwork, drawn once per tile size and cached as bitmaps. */
(function () {
  "use strict";

  var GF = (window.GF = window.GF || {});

  /* Counts warm up as they rise: ice blue for 1 through white-hot for 8. */
  var NUMBER_COLORS = [
    "",
    "#5ad7ff",
    "#7dffb8",
    "#ffe066",
    "#ffab52",
    "#ff7a6b",
    "#ff6bd0",
    "#c79bff",
    "#ffffff"
  ];

  /* Single-stroke numerals on a 100-unit tile, bent like glass tubing. */
  var NUMERALS = [
    "",
    "M41 35 L52 26 V74",
    "M34 39 C34 21 66 21 66 39 C66 53 36 60 34 74 H67",
    "M35 31 C43 21 65 24 65 37 C65 46 56 49 48 49 C58 49 67 53 67 62 C67 78 42 79 33 68",
    "M58 75 V25 L32 60 H70",
    "M64 26 H39 L36 47 C46 40 67 43 67 59 C67 78 42 79 33 68",
    "M62 27 C46 24 34 41 34 58 C34 80 66 80 66 60 C66 43 42 41 35 55",
    "M33 26 H67 L46 75",
    "M50 48 C34 47 34 25 50 25 C66 25 66 47 50 48 C30 49 30 75 50 75 C70 75 70 49 50 48 Z"
  ];

  var FLAG_COLOR = "#ff4f9a";
  var MINE_COLOR = "#ff6a3d";

  function surface(size) {
    var canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    return canvas;
  }

  function rounded(context, x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
  }

  function starPath(context, x, y, outer, inner, points, turn) {
    context.beginPath();
    for (var i = 0; i < points * 2; i += 1) {
      var radius = i % 2 ? inner : outer;
      var angle = (Math.PI * i) / points + (turn || 0);
      context.lineTo(x + Math.sin(angle) * radius, y - Math.cos(angle) * radius);
    }
    context.closePath();
  }

  function tube(context, size, path, color, width) {
    context.save();
    context.lineCap = "round";
    context.lineJoin = "round";
    context.shadowColor = color;
    context.shadowBlur = size * 0.16;
    context.strokeStyle = color;
    context.scale(size / 100, size / 100);
    context.lineWidth = width;
    context.stroke(path);
    context.shadowBlur = 0;
    context.stroke(path);
    context.globalAlpha = 0.75;
    context.strokeStyle = "#ffffff";
    context.lineWidth = width * 0.28;
    context.stroke(path);
    context.restore();
  }

  function SpriteSet(size) {
    this.size = size;
    this.cache = {};
  }

  SpriteSet.prototype.get = function (name, draw) {
    if (!this.cache[name]) {
      var canvas = surface(this.size);
      draw(canvas.getContext("2d"), this.size);
      this.cache[name] = canvas;
    }
    return this.cache[name];
  };

  /* Covered tile. `blend` runs 0 to 1 across the board, from teal to magenta. */
  SpriteSet.prototype.cover = function (blend) {
    var stepIndex = Math.round(blend * 32);
    return this.get("cover" + stepIndex, function (context, size) {
      var hue = 196 + (stepIndex / 32) * 118;
      var gap = Math.max(1, Math.round(size * 0.035));
      var radius = size * 0.19;
      var inner = size - gap * 2;
      rounded(context, gap, gap, inner, inner, radius);
      context.fillStyle = "hsl(" + hue + ",62%,21%)";
      context.fill();
      var lift = Math.max(1, Math.round(size * 0.07));
      rounded(context, gap, gap, inner, inner - lift, radius);
      var glass = context.createLinearGradient(0, gap, 0, size - gap);
      glass.addColorStop(0, "hsl(" + (hue - 6) + ",58%,51%)");
      glass.addColorStop(1, "hsl(" + (hue + 8) + ",60%,35%)");
      context.fillStyle = glass;
      context.fill();
      var line = Math.max(1, size * 0.03);
      rounded(context, gap + line / 2, gap + line / 2, inner - line, inner - lift - line, radius);
      var edge = context.createLinearGradient(0, gap, 0, size * 0.7);
      edge.addColorStop(0, "hsla(" + (hue - 10) + ",95%,84%,0.75)");
      edge.addColorStop(1, "hsla(" + hue + ",90%,70%,0.05)");
      context.strokeStyle = edge;
      context.lineWidth = line;
      context.stroke();
    });
  };

  SpriteSet.prototype.well = function (hot) {
    return this.get(hot ? "wellHot" : "well", function (context, size) {
      var gap = Math.max(1, Math.round(size * 0.035));
      rounded(context, gap, gap, size - gap * 2, size - gap * 2, size * 0.17);
      context.fillStyle = hot ? "#3a0f1a" : "#0f0d1f";
      context.fill();
      context.lineWidth = Math.max(1, size * 0.018);
      context.strokeStyle = hot ? "rgba(255,106,61,0.55)" : "rgba(150,140,230,0.13)";
      context.stroke();
    });
  };

  SpriteSet.prototype.number = function (value) {
    return this.get("number" + value, function (context, size) {
      tube(context, size, new Path2D(NUMERALS[value]), NUMBER_COLORS[value], 9.5);
    });
  };

  SpriteSet.prototype.flag = function () {
    return this.get("flag", function (context, size) {
      var unit = size / 100;
      context.save();
      context.shadowColor = FLAG_COLOR;
      context.shadowBlur = size * 0.2;
      context.fillStyle = FLAG_COLOR;
      context.beginPath();
      context.moveTo(40 * unit, 22 * unit);
      context.lineTo(74 * unit, 38 * unit);
      context.lineTo(40 * unit, 54 * unit);
      context.closePath();
      context.fill();
      context.restore();
      context.lineCap = "round";
      context.strokeStyle = "#ffe3ef";
      context.lineWidth = 7 * unit;
      context.beginPath();
      context.moveTo(38 * unit, 22 * unit);
      context.lineTo(38 * unit, 76 * unit);
      context.moveTo(28 * unit, 77 * unit);
      context.lineTo(50 * unit, 77 * unit);
      context.stroke();
    });
  };

  SpriteSet.prototype.mine = function () {
    return this.get("mine", function (context, size) {
      var center = size / 2;
      context.save();
      context.shadowColor = MINE_COLOR;
      context.shadowBlur = size * 0.22;
      context.fillStyle = MINE_COLOR;
      starPath(context, center, center, size * 0.36, size * 0.15, 8, 0);
      context.fill();
      context.fill();
      context.restore();
      context.fillStyle = "#ffd9a8";
      starPath(context, center, center, size * 0.2, size * 0.09, 8, Math.PI / 8);
      context.fill();
      context.fillStyle = "#ffffff";
      context.beginPath();
      context.arc(center, center, size * 0.07, 0, Math.PI * 2);
      context.fill();
    });
  };

  SpriteSet.prototype.cross = function () {
    return this.get("cross", function (context, size) {
      tube(context, size, new Path2D("M27 27 L73 73 M73 27 L27 73"), "#ff5148", 8);
    });
  };

  GF.sprites = {
    SpriteSet: SpriteSet,
    rounded: rounded,
    starPath: starPath,
    numberColors: NUMBER_COLORS,
    flagColor: FLAG_COLOR,
    mineColor: MINE_COLOR
  };
})();
