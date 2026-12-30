/* Particles, floating labels, shock rings and screen shake. */
(function () {
  "use strict";

  var GF = (window.GF = window.GF || {});
  var LIMIT = 700;

  function Effects() {
    this.parts = [];
    this.rings = [];
    this.labels = [];
    this.shakeTime = 0;
    this.shakeSize = 0;
    this.calm = false;
  }

  Effects.prototype.clear = function () {
    this.parts.length = 0;
    this.rings.length = 0;
    this.labels.length = 0;
    this.shakeTime = 0;
  };

  Effects.prototype.busy = function () {
    return this.parts.length > 0 || this.rings.length > 0 || this.labels.length > 0 || this.shakeTime > 0;
  };

  Effects.prototype.spray = function (x, y, options) {
    var amount = this.calm ? Math.ceil(options.count / 4) : options.count;
    for (var i = 0; i < amount && this.parts.length < LIMIT; i += 1) {
      var angle = Math.random() * Math.PI * 2;
      var speed = options.speed * (0.35 + Math.random() * 0.65);
      var life = options.life * (0.6 + Math.random() * 0.4);
      this.parts.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (options.rise || 0),
        gravity: options.gravity || 0,
        life: life,
        total: life,
        size: options.size * (0.6 + Math.random() * 0.7),
        color: options.colors[Math.floor(Math.random() * options.colors.length)],
        spin: Math.random() * Math.PI,
        delay: options.delay || 0
      });
    }
  };

  Effects.prototype.ring = function (x, y, radius, color, life) {
    this.rings.push({ x: x, y: y, radius: radius, color: color, life: life, total: life });
  };

  Effects.prototype.label = function (x, y, text, color, size) {
    this.labels.push({ x: x, y: y, text: text, color: color, size: size, life: 0.95, total: 0.95 });
  };

  Effects.prototype.shake = function (size, time) {
    if (this.calm) return;
    this.shakeSize = size;
    this.shakeTime = time;
    this.shakeTotal = time;
  };

  Effects.prototype.offset = function () {
    if (this.shakeTime <= 0) return { x: 0, y: 0 };
    var strength = this.shakeSize * Math.pow(this.shakeTime / this.shakeTotal, 2);
    return { x: (Math.random() * 2 - 1) * strength, y: (Math.random() * 2 - 1) * strength };
  };

  Effects.prototype.update = function (dt) {
    this.shakeTime = Math.max(0, this.shakeTime - dt);
    var drag = Math.exp(-dt * 2.4);
    this.parts = this.parts.filter(function (part) {
      if (part.delay > 0) {
        part.delay -= dt;
        return true;
      }
      part.life -= dt;
      part.vx *= drag;
      part.vy = part.vy * drag + part.gravity * dt;
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.spin += dt * 4;
      return part.life > 0;
    });
    function age(item) {
      item.life -= dt;
      return item.life > 0;
    }
    this.rings = this.rings.filter(age);
    this.labels = this.labels.filter(age);
  };

  Effects.prototype.draw = function (context) {
    context.save();
    context.globalCompositeOperation = "lighter";
    this.rings.forEach(function (ring) {
      var t = 1 - ring.life / ring.total;
      context.globalAlpha = (1 - t) * 0.8;
      context.strokeStyle = ring.color;
      context.lineWidth = Math.max(1, ring.radius * 0.08 * (1 - t));
      context.beginPath();
      context.arc(ring.x, ring.y, ring.radius * (1 - Math.pow(1 - t, 3)), 0, Math.PI * 2);
      context.stroke();
    });
    this.parts.forEach(function (part) {
      if (part.delay > 0) return;
      var t = part.life / part.total;
      context.globalAlpha = Math.min(1, t * 1.6);
      context.fillStyle = part.color;
      GF.sprites.starPath(context, part.x, part.y, part.size * t, part.size * t * 0.3, 4, part.spin);
      context.fill();
    });
    context.restore();
    context.save();
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.lineJoin = "round";
    this.labels.forEach(function (label) {
      var t = 1 - label.life / label.total;
      context.globalAlpha = Math.min(1, (1 - t) * 2.4);
      context.font = "800 " + label.size + "px ui-rounded, 'Segoe UI', system-ui, sans-serif";
      context.lineWidth = label.size * 0.28;
      context.strokeStyle = "rgba(8,6,18,0.85)";
      var y = label.y - label.size * (0.4 + 1.5 * (1 - Math.pow(1 - t, 3)));
      context.strokeText(label.text, label.x, y);
      context.fillStyle = label.color;
      context.fillText(label.text, label.x, y);
    });
    context.restore();
  };

  GF.Effects = Effects;
})();
