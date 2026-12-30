/* Turns mouse, touch, pen and keyboard input into board actions. */
(function () {
  "use strict";

  var GF = (window.GF = window.GF || {});
  var HOLD_MS = 340;
  var DRAG_TOUCH = 10;
  var DRAG_MOUSE = 6;

  /*
   * actions: primary(index), flag(index), chord(index), key(name) -> handled,
   * active() -> true while the board accepts input, tooSmall(x, y).
   */
  function attach(view, canvas, actions) {
    var pointers = new Map();
    var press = null;
    var pinch = null;

    function spread() {
      var points = Array.from(pointers.values());
      var dx = points[0].x - points[1].x;
      var dy = points[0].y - points[1].y;
      return {
        distance: Math.max(20, Math.sqrt(dx * dx + dy * dy)),
        x: (points[0].x + points[1].x) / 2,
        y: (points[0].y + points[1].y) / 2
      };
    }

    function preview(index) {
      var board = view.board;
      view.pressed = [];
      if (index < 0 || !board) return view.wake();
      if (board.state[index] === GF.Board.COVERED) view.pressed = [index];
      else if (board.state[index] === GF.Board.OPEN && board.counts[index]) view.pressed = board.coveredAround(index);
      view.wake();
    }

    function drop() {
      if (press) window.clearTimeout(press.timer);
      press = null;
      preview(-1);
    }

    canvas.addEventListener("pointerdown", function (event) {
      if (!actions.active()) return;
      var touch = event.pointerType !== "mouse";
      event.preventDefault();
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      if (view.touch !== touch) {
        view.touch = touch;
        if (view.auto) view.resize();
      }
      view.cursorShown = false;
      view.glide = { x: 0, y: 0 };
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        /* The pointer already ended; the up event still arrives without capture. */
      }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (pointers.size === 2) {
        drop();
        pinch = spread();
        return;
      }
      if (pointers.size > 2) return;

      var index = view.hit(event.clientX, event.clientY);
      if (!touch) {
        var both = (event.buttons & 3) === 3;
        if (event.button === 1 || both) {
          drop();
          if (index >= 0) actions.chord(index);
          return;
        }
        if (event.button === 2 || (event.button === 0 && (event.ctrlKey || event.metaKey))) {
          if (index >= 0) actions.flag(index);
          return;
        }
        if (event.button !== 0) return;
      }
      press = {
        id: event.pointerId,
        index: index,
        x: event.clientX,
        y: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        lastTime: event.timeStamp,
        dragging: false,
        slack: touch ? DRAG_TOUCH : DRAG_MOUSE,
        vx: 0,
        vy: 0,
        timer: 0
      };
      preview(index);
      if (touch && index >= 0) {
        press.timer = window.setTimeout(function () {
          if (!press || press.dragging || !actions.active()) return;
          drop();
          if (view.tooSmallToTap()) actions.tooSmall(event.clientX, event.clientY);
          else actions.flag(index, true);
        }, HOLD_MS);
      }
    });

    canvas.addEventListener("pointermove", function (event) {
      if (event.pointerType === "mouse" && !pointers.size) {
        var over = actions.active() ? view.hit(event.clientX, event.clientY) : -1;
        if (over !== view.hover) {
          view.hover = over;
          view.wake();
        }
        canvas.style.cursor = over >= 0 ? "pointer" : "default";
        return;
      }
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (pinch && pointers.size === 2) {
        var next = spread();
        view.zoomTo(view.goal.size * (next.distance / pinch.distance), pinch.x, pinch.y, true);
        view.pan(next.x - pinch.x, next.y - pinch.y);
        pinch = next;
        return;
      }
      if (!press || press.id !== event.pointerId) return;
      var moved = Math.max(Math.abs(event.clientX - press.x), Math.abs(event.clientY - press.y));
      if (!press.dragging && moved > press.slack) {
        press.dragging = true;
        window.clearTimeout(press.timer);
        preview(-1);
      }
      if (!press.dragging) return;
      var dx = event.clientX - press.lastX;
      var dy = event.clientY - press.lastY;
      var seconds = Math.max(0.004, (event.timeStamp - press.lastTime) / 1000);
      press.vx = press.vx * 0.6 + (dx / seconds) * 0.4;
      press.vy = press.vy * 0.6 + (dy / seconds) * 0.4;
      press.lastX = event.clientX;
      press.lastY = event.clientY;
      press.lastTime = event.timeStamp;
      if (view.pannable()) {
        view.pan(dx, dy);
        canvas.style.cursor = "grabbing";
      }
    });

    function release(event, canceled) {
      if (!pointers.has(event.pointerId)) return;
      pointers.delete(event.pointerId);
      if (pinch) {
        if (pointers.size < 2) {
          pinch = null;
          view.zoomTo(view.goal.size);
        }
        return;
      }
      if (!press || press.id !== event.pointerId) return;
      var done = press;
      drop();
      if (canceled) return;
      if (done.dragging) {
        if (view.pannable() && event.timeStamp - done.lastTime < 60 && !view.effects.calm) {
          view.glide = {
            x: Math.max(-1800, Math.min(1800, done.vx)),
            y: Math.max(-1800, Math.min(1800, done.vy))
          };
        }
        return;
      }
      if (!actions.active() || done.index < 0) return;
      if (event.pointerType !== "mouse" && view.tooSmallToTap()) {
        actions.tooSmall(done.x, done.y);
        return;
      }
      actions.primary(done.index);
    }

    canvas.addEventListener("pointerup", function (event) {
      release(event, false);
    });
    canvas.addEventListener("pointercancel", function (event) {
      release(event, true);
    });
    canvas.addEventListener("pointerleave", function () {
      if (view.hover < 0) return;
      view.hover = -1;
      view.wake();
    });
    document.addEventListener("contextmenu", function (event) {
      if (event.target.tagName !== "INPUT") event.preventDefault();
    });
    canvas.addEventListener(
      "wheel",
      function (event) {
        event.preventDefault();
        if (!actions.active() || !view.zoomable()) return;
        view.zoomTo(view.goal.size * Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) * 0.004), event.clientX, event.clientY);
      },
      { passive: false }
    );

    function moveCursor(dx, dy) {
      var cell = view.toCell(view.cursor);
      if (view.cursorShown) {
        cell.x = Math.max(0, Math.min(view.across - 1, cell.x + dx));
        cell.y = Math.max(0, Math.min(view.down - 1, cell.y + dy));
      }
      view.cursor = view.toIndex(cell.x, cell.y);
      view.cursorShown = true;
      view.reveal(view.cursor);
      view.wake();
      actions.focus(view.cursor);
    }

    var arrows = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      KeyA: [-1, 0],
      KeyD: [1, 0],
      KeyW: [0, -1],
      KeyS: [0, 1]
    };

    window.addEventListener("keydown", function (event) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.target.tagName === "INPUT") return;
      if (actions.key(event)) {
        event.preventDefault();
        return;
      }
      if (!actions.active()) return;
      var onButton = event.target.tagName === "BUTTON";
      if (arrows[event.code]) {
        if (onButton) event.target.blur();
        moveCursor(arrows[event.code][0], arrows[event.code][1]);
      } else if ((event.code === "Space" || event.code === "Enter") && !onButton) {
        if (event.repeat) return event.preventDefault();
        if (view.cursorShown) actions.primary(view.cursor);
        else moveCursor(0, 0);
      } else if (event.code === "KeyF" && !event.repeat) {
        if (view.cursorShown) actions.flag(view.cursor);
        else moveCursor(0, 0);
      } else {
        return;
      }
      event.preventDefault();
    });

    return {
      cancel: function () {
        drop();
        pointers.clear();
        pinch = null;
      }
    };
  }

  GF.input = { attach: attach };
})();
