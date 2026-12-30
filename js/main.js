/* Game flow: title, runs, results, menus, ad breaks and saving. */
(function () {
  "use strict";

  var GF = window.GF;
  var Board = GF.Board;
  var AD_GAP_MS = 90000;
  var COMBO_SECONDS = 2.4;
  var DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function el(id) {
    return document.getElementById(id);
  }

  var data = GF.store.load();
  var view = new GF.View(el("board"), el("stage"));
  var motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  view.effects.calm = motion.matches;

  var run = null;
  var screen = "title";
  var panel = "title";
  var panelBefore = "";
  var adActive = false;
  var flagMode = false;
  var lastAdAt = 0;
  var demoAt = 0;
  var coachTimer = 0;
  var resultTimer = 0;
  var controls = null;

  function today() {
    return GF.rng.dayKey(new Date());
  }

  function dayLabel(key) {
    var parts = key.split("-");
    return MONTHS[Number(parts[1]) - 1] + " " + Number(parts[2]);
  }

  function timeText(seconds) {
    if (seconds < 60) return seconds.toFixed(1) + "s";
    var whole = Math.floor(seconds);
    return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
  }

  function clockText(seconds) {
    var whole = Math.min(5999, Math.floor(seconds));
    return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
  }

  function plural(number, word) {
    return number + " " + word + (number === 1 ? "" : "s");
  }

  function save() {
    GF.store.save(data);
  }

  /* ---------- Panels ---------- */

  function showPanel(name) {
    panel = name;
    ["title", "pause", "result", "info", "stats", "ad"].forEach(function (id) {
      var node = el("panel-" + id);
      var on = id === name;
      node.classList.toggle("shown", on);
      node.setAttribute("aria-hidden", String(!on));
      node.inert = !on;
    });
    el("hud").inert = Boolean(name);
    document.body.classList.toggle("in-title", screen === "title");
    if (controls) controls.cancel();
    /* Enter starts the highlighted mode, so the title needs no focus ring. */
    if (!name || name === "title") {
      if (document.activeElement) document.activeElement.blur();
      return;
    }
    var first = el("panel-" + name).querySelector("[data-first]:not([hidden])");
    if (first) first.focus({ preventScroll: true });
  }

  function openOver(name) {
    panelBefore = panel;
    showPanel(name);
  }

  function boardActive() {
    return Boolean(run) && screen === "play" && !panel && !adActive;
  }

  /* ---------- Title ---------- */

  function startDemo() {
    var tile = Math.max(34, Math.min(view.width, view.height) / 11);
    var cols = Math.max(9, Math.ceil(view.width / tile));
    var rows = Math.max(7, Math.ceil(view.height / tile));
    var start = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
    var board = new Board(cols, rows, Math.round(cols * rows * 0.17));
    board.place(
      GF.solver.generate({
        cols: cols,
        rows: rows,
        mines: board.mineCount,
        start: start,
        seed: GF.rng.randomSeed()
      }).mines
    );
    view.setBoard(board, true);
    view.demoSpot = start;
    view.animateOpen(board.open(start));
    demoAt = view.time + 1;
  }

  /* The title backdrop is a real board, solved one provable tile at a time. */
  function stepDemo() {
    if (view.time < demoAt) return;
    demoAt = view.time + 0.55;
    var board = view.board;
    if (board.result) {
      startDemo();
      return;
    }
    var next = GF.solver.hint(board, view.demoSpot);
    if (next < 0) {
      startDemo();
      return;
    }
    view.demoSpot = next;
    view.animateOpen(board.open(next));
  }

  function showTitle() {
    screen = "title";
    run = null;
    window.clearTimeout(resultTimer);
    hideCoach();
    refreshTitle();
    showPanel("title");
    startDemo();
  }

  function refreshTitle() {
    var key = today();
    var mode = GF.modes.daily(key);
    var solved = data.daily.results[key];
    var streak = GF.store.currentStreak(data, key);
    el("daily-line").textContent = dayLabel(key);
    el("daily-mines").textContent = " · " + mode.mines + " mines";
    el("daily-best").textContent = solved
      ? "Solved in " + timeText(solved.time)
      : streak
        ? plural(streak, "day") + " streak"
        : "Same for everyone";
    el("pick-daily").classList.toggle("solved", Boolean(solved));
    ["easy", "medium", "expert"].forEach(function (id) {
      var best = data.levels[id].best;
      el("best-" + id).textContent = best ? "Best " + timeText(best) : "No time yet";
    });
    ["daily", "easy", "medium", "expert"].forEach(function (id) {
      var button = el("pick-" + id);
      button.classList.toggle("lead", id === data.last);
    });
  }

  /* ---------- Runs ---------- */

  function startRun(id) {
    var mode = id === "daily" ? GF.modes.daily(today()) : GF.modes.list[id];
    run = {
      mode: mode,
      board: new Board(mode.cols, mode.rows, mode.mines),
      time: 0,
      clock: false,
      assisted: false,
      revived: false,
      counted: false,
      combo: 0,
      comboAt: -100,
      before: ""
    };
    data.last = id;
    save();
    screen = "play";
    window.clearTimeout(resultTimer);
    hideCoach();
    setFlagMode(false);
    view.showWrong = false;
    showPanel("");
    document.body.classList.toggle("can-zoom", false);
    view.setBoard(run.board);
    view.resize();
    document.body.classList.toggle("can-zoom", view.zoomable());
    view.resize();
    if (id === "daily") {
      view.startMark = mode.start;
      view.reveal(mode.start);
      coach("Start on the glowing tile. Everyone gets this same board.", 5);
    } else if (!data.coached) {
      coach("Pick any tile. The first one is always safe.", 6);
    }
    refreshHud(true);
  }

  function placeMines(index) {
    var mode = run.mode;
    var plan =
      mode.id === "daily"
        ? GF.modes.dailyLayout(mode)
        : GF.solver.generate({
            cols: mode.cols,
            rows: mode.rows,
            mines: mode.mines,
            start: index,
            seed: GF.rng.randomSeed()
          });
    run.board.place(plan.mines);
    if (mode.id === "daily") {
      GF.store.countTry(data, mode.key);
      save();
    }
    view.startMark = -1;
    if (!data.coached) coach("Each number counts the mines touching it.", 6);
  }

  function primary(index) {
    var board = run.board;
    if (board.result) return;
    var state = board.state[index];
    if (state === Board.OPEN) {
      if (board.counts[index]) chord(index);
      return;
    }
    if (!board.placed) {
      if (run.mode.id === "daily" && index !== run.mode.start) {
        GF.audio.play("deny");
        view.reveal(run.mode.start);
        coach("Start on the glowing tile.", 3);
        return;
      }
      if (state === Board.FLAG) toggleFlag(index);
      placeMines(index);
    } else if (flagMode || state === Board.FLAG) {
      if (flagMode) toggleFlag(index);
      else deny([index]);
      return;
    }
    settle(index, board.open(index));
  }

  function deny(cells) {
    GF.audio.play("deny");
    view.flash(cells);
  }

  function chord(index) {
    var board = run.board;
    if (board.result || board.state[index] !== Board.OPEN || !board.counts[index]) return;
    var covered = board.coveredAround(index);
    if (!covered.length) return;
    if (!board.canChord(index)) {
      deny(covered);
      return;
    }
    settle(index, board.chord(index));
  }

  function toggleFlag(index) {
    var board = run.board;
    if (!board.toggleFlag(index)) return;
    var on = board.state[index] === Board.FLAG;
    view.animateFlag(index);
    GF.audio.play(on ? "flag" : "unflag");
    if (on) {
      var spot = view.centerOf(index);
      view.effects.spray(spot.x, spot.y, {
        count: 7,
        speed: view.size * 3.4,
        life: 0.4,
        size: view.size * 0.12,
        colors: [GF.sprites.flagColor, "#ffd0e3"]
      });
      if (!data.coached && board.placed) {
        data.coached = true;
        save();
        coach("When a number has all its flags, " + verb() + " it to open the rest.", 6);
      }
    }
    refreshHud(true);
    announce(index);
  }

  function flagAction(index, held) {
    var board = run.board;
    if (board.result) return;
    if (board.state[index] === Board.OPEN) {
      chord(index);
      return;
    }
    toggleFlag(index);
    if (held && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) {
      navigator.vibrate(18);
    }
  }

  function verb() {
    return view.touch ? "tap" : "click";
  }

  /* Plays out whatever a move opened, then checks for the end of the run. */
  function settle(index, wave) {
    if (!wave.length) return;
    var board = run.board;
    var spot = view.centerOf(index);
    run.clock = true;
    if (wave.some(function (step) { return step.index === view.hintMark; })) view.hintMark = -1;
    if (board.result === "lost") {
      view.animateOpen(wave.filter(function (step) { return !board.mines[step.index]; }));
      lose();
      return;
    }

    view.animateOpen(wave);
    run.combo = view.time - run.comboAt < COMBO_SECONDS ? run.combo + 1 : 0;
    run.comboAt = view.time;
    var level = Math.min(8, run.combo);
    if (wave.length > 4) GF.audio.play("cascade", wave.length, Math.min(4, level));
    else GF.audio.play("open", level);

    var colors = ["#9fe9ff", "#ffffff", "#c9b8ff"];
    if (wave.length > 4) {
      view.effects.ring(spot.x, spot.y, view.size * Math.min(9, 2 + Math.sqrt(wave.length)), "#9fdcff", 0.6);
      view.effects.spray(spot.x, spot.y, {
        count: Math.min(46, 10 + wave.length),
        speed: view.size * 8,
        life: 0.7,
        size: view.size * 0.16,
        colors: colors
      });
      view.effects.label(spot.x, spot.y, "+" + wave.length, "#ffffff", Math.max(16, view.size * 0.62));
    } else {
      view.effects.spray(spot.x, spot.y, {
        count: 5 + level,
        speed: view.size * 3.6,
        life: 0.38,
        size: view.size * 0.12,
        colors: colors
      });
      if (run.combo >= 4) {
        view.effects.label(spot.x, spot.y, "×" + run.combo, "#ffe066", Math.max(15, view.size * (0.42 + level * 0.03)));
      }
    }
    if (board.result === "won") {
      win(index);
      return;
    }
    if (!data.coached && board.opened > 12 && !board.flags && run.time > 5) {
      coach(view.touch ? "Hold a tile to flag a mine, or switch on Flag." : "Right-click to flag a mine.", 6);
    }
    refreshHud(true);
    announce(index);
  }

  function lose() {
    var board = run.board;
    var spot = view.centerOf(board.hit);
    run.clock = false;
    hideCoach();
    view.boomAt[board.hit] = view.time;
    view.reveal(board.hit);
    view.effects.shake(Math.min(9, 4 + view.size * 0.08), 0.42);
    view.effects.ring(spot.x, spot.y, view.size * 4.5, GF.sprites.mineColor, 0.7);
    view.effects.ring(spot.x, spot.y, view.size * 2.6, "#ffe9c4", 0.45);
    view.effects.spray(spot.x, spot.y, {
      count: 60,
      speed: view.size * 11,
      life: 0.9,
      size: view.size * 0.22,
      gravity: view.size * 6,
      colors: [GF.sprites.mineColor, "#ffd166", "#ffffff", GF.sprites.flagColor]
    });
    GF.audio.play("boom");
    run.before = JSON.stringify(data.levels);
    if (run.mode.id !== "daily") GF.store.recordLevel(data, run.mode.id, false, run.time, run.assisted);
    save();
    refreshHud(true);
    if (canRevive()) finish(1000);
    else finish(showMines() * 1000 + 700);
  }

  function canRevive() {
    return !run.revived && run.board.result === "lost" && run.board.progress() >= 0.12;
  }

  /* Sets off the remaining mines outward from the first. Returns seconds taken. */
  function showMines() {
    var board = run.board;
    var last = 0;
    var order = 0;
    view.showWrong = true;
    view.hintMark = -1;
    view.showAll();
    var hidden = [];
    for (var i = 0; i < board.size; i += 1) {
      if (board.mines[i] && i !== board.hit && board.state[i] !== Board.FLAG) hidden.push(i);
    }
    hidden
      .sort(function (a, b) {
        return view.distance(a, board.hit) - view.distance(b, board.hit);
      })
      .forEach(function (index) {
        var delay = view.effects.calm ? 0 : 0.25 + view.distance(index, board.hit) * 0.055;
        last = Math.max(last, delay);
        view.boomAt[index] = view.time + delay;
        run.pops = (run.pops || []).concat({ index: index, at: view.time + delay, order: order });
        order += 1;
      });
    view.wake(last + 1);
    return last;
  }

  function firePops() {
    if (!run || !run.pops || !run.pops.length) return;
    while (run.pops.length && run.pops[0].at <= view.time) {
      var pop = run.pops.shift();
      var spot = view.centerOf(pop.index);
      view.effects.spray(spot.x, spot.y, {
        count: 7,
        speed: view.size * 5,
        life: 0.5,
        size: view.size * 0.15,
        colors: [GF.sprites.mineColor, "#ffd166"]
      });
      if (pop.order < 30 || pop.order % 4 === 0) GF.audio.play("pop", pop.order % 20);
    }
  }

  function win(index) {
    var board = run.board;
    var id = run.mode.id;
    run.clock = false;
    run.newBest = false;
    hideCoach();
    if (id === "daily") {
      run.firstSolve = GF.store.recordDaily(data, run.mode.key, run.time, run.assisted);
    } else {
      run.newBest = GF.store.recordLevel(data, id, true, run.time, run.assisted);
    }
    data.coached = true;
    save();
    view.hintMark = -1;
    view.showAll();
    var farthest = 0;
    for (var i = 0; i < board.size; i += 1) {
      var delay = 0.12 + view.distance(i, index) * 0.045;
      farthest = Math.max(farthest, delay);
      if (!view.effects.calm) view.flashAt[i] = view.time + delay;
      if (board.mines[i]) {
        if (board.state[i] !== Board.FLAG) {
          board.state[i] = Board.FLAG;
          board.flags += 1;
          view.flagAt[i] = view.time + delay;
        }
        var spot = view.centerOf(i);
        view.effects.spray(spot.x, spot.y, {
          count: Math.max(3, Math.round(220 / board.mineCount)),
          speed: view.size * 7,
          rise: view.size * 4,
          life: 1.1,
          size: view.size * 0.2,
          gravity: view.size * 9,
          delay: delay,
          colors: ["#5ad7ff", "#7dffb8", "#ffe066", "#ff6bd0", "#ffffff"]
        });
      }
    }
    view.wake(farthest + 1);
    GF.audio.play("win");
    if (run.newBest || run.firstSolve) GF.audio.play("record");
    refreshHud(true);
    finish(1500);
  }

  function finish(delay) {
    window.clearTimeout(resultTimer);
    resultTimer = window.setTimeout(function () {
      if (!run || screen !== "play") return;
      fillResult();
      showPanel("result");
    }, delay);
  }

  function fillResult() {
    var won = run.board.result === "won";
    var daily = run.mode.id === "daily";
    var level = data.levels[run.mode.id];
    var card = el("panel-result");
    card.classList.toggle("won", won);
    el("result-title").textContent = won ? (run.newBest ? "New best time" : "Board cleared") : "Mine hit";
    el("result-mode").textContent = daily ? "Daily · " + dayLabel(run.mode.key) : run.mode.name;
    el("result-main").textContent = won ? timeText(run.time) : Math.floor(run.board.progress() * 100) + "%";
    el("result-main-label").textContent = won ? "Time" : "Cleared";

    var second = "–";
    var secondLabel = "Best";
    var third;
    var thirdLabel;
    if (daily) {
      var entry = data.daily.results[run.mode.key];
      second = String(entry ? entry.tries : data.daily.tries);
      secondLabel = entry ? "Solved on try" : "Tries today";
      third = plural(GF.store.currentStreak(data, today()), "day");
      thirdLabel = "Streak";
    } else {
      if (level.best) second = timeText(level.best);
      third = String(level.streak);
      thirdLabel = "Wins in a row";
    }
    el("result-second").textContent = second;
    el("result-second-label").textContent = secondLabel;
    el("result-third").textContent = third;
    el("result-third-label").textContent = thirdLabel;

    var note = "";
    if (won && run.assisted) note = daily ? "Solved with help." : "Wins with help don't set best times.";
    else if (won && daily && !run.firstSolve) note = "Already solved today, so your first time stands.";
    else if (won && daily) note = "New board at midnight.";
    else if (!won && daily) note = "Same board next try. Use what you learned.";
    el("result-note").textContent = note;
    el("result-note").hidden = !note;

    var revive = canRevive();
    el("btn-revive").hidden = !revive;
    el("btn-look").textContent = revive ? "Show mines" : "View board";
    el("btn-again").textContent = won ? "Play again" : "Try again";
    el("btn-back").hidden = true;
  }

  function lookAtBoard() {
    if (run.board.result === "lost" && !view.showWrong) {
      run.revived = true;
      showMines();
    }
    showPanel("");
    el("btn-back").hidden = false;
    el("btn-back").focus({ preventScroll: true });
  }

  /* ---------- Ads ---------- */

  function syncHold() {
    GF.audio.hold(adActive || document.hidden);
  }

  function adBreak(placement, reason, title) {
    if (!GF.ads.hosted()) return Promise.resolve("unavailable");
    adActive = true;
    syncHold();
    el("ad-title").textContent = title;
    el("btn-ad-skip").hidden = true;
    showPanel("ad");
    var offer = window.setTimeout(function () {
      el("btn-ad-skip").hidden = false;
      el("btn-ad-skip").focus({ preventScroll: true });
    }, 3000);
    return GF.ads.request(placement, reason).then(function (status) {
      window.clearTimeout(offer);
      adActive = false;
      syncHold();
      return status;
    });
  }

  function playAgain() {
    var id = run.mode.id;
    var now = Date.now();
    if (now - lastAdAt < AD_GAP_MS) {
      startRun(id);
      return;
    }
    lastAdAt = now;
    adBreak("interstitial", "rematch", "Next board coming up").then(function () {
      startRun(id);
    });
  }

  /* A broken or missing ad still grants the reward; only skipping one forfeits it. */
  function rewardEarned(status) {
    return status !== "skipped";
  }

  function secondChance() {
    var current = run;
    adBreak("rewarded", "second-chance", "Second chance").then(function (status) {
      if (run !== current) return;
      if (!rewardEarned(status)) {
        showPanel("result");
        el("result-note").textContent = "No second chance without the full ad.";
        el("result-note").hidden = false;
        return;
      }
      data.levels = JSON.parse(run.before);
      save();
      run.revived = true;
      run.assisted = true;
      var index = run.board.revive();
      view.boomAt[index] = Infinity;
      view.animateFlag(index);
      view.flash([index].concat(run.board.neighbors[index]));
      GF.audio.play("hint");
      showPanel("");
      refreshHud(true);
      if (run.board.result === "won") win(index);
      else coach("Mine defused. The clock starts on your next move.", 4);
    });
  }

  function useHint() {
    if (!boardActive() || !run.board.placed || run.board.result || view.hintMark >= 0) return;
    var current = run;
    run.clock = false;
    adBreak("rewarded", "hint", "Finding a safe tile").then(function (status) {
      if (run !== current) return;
      showPanel("");
      if (!rewardEarned(status)) {
        coach("No hint without the full ad.", 3);
        return;
      }
      var board = run.board;
      var index = GF.solver.hint(board, view.cursorShown ? view.cursor : nearestToCenter());
      for (var i = 0; index < 0 && i < board.size; i += 1) {
        if (!board.mines[i] && board.state[i] !== Board.OPEN) index = i;
      }
      if (index < 0) return;
      if (board.state[index] === Board.FLAG) toggleFlag(index);
      run.assisted = true;
      view.hintMark = index;
      view.reveal(index);
      GF.audio.play("hint");
      coach("The glowing tile is safe.", 3);
      refreshHud(true);
    });
  }

  function nearestToCenter() {
    var middle = view.centerCell();
    var x = Math.max(0, Math.min(view.across - 1, Math.floor(middle.x)));
    var y = Math.max(0, Math.min(view.down - 1, Math.floor(middle.y)));
    return view.toIndex(x, y);
  }

  /* ---------- HUD ---------- */

  function coach(text, seconds) {
    window.clearTimeout(coachTimer);
    el("coach").textContent = text;
    el("coach").classList.add("shown");
    coachTimer = window.setTimeout(hideCoach, seconds * 1000);
  }

  function hideCoach() {
    window.clearTimeout(coachTimer);
    el("coach").classList.remove("shown");
  }

  function announce(index) {
    var board = run.board;
    var x = (index % board.cols) + 1;
    var y = Math.floor(index / board.cols) + 1;
    var state = board.state[index];
    var text = state === Board.FLAG ? "flagged" : "covered";
    if (state === Board.OPEN) text = board.counts[index] ? plural(board.counts[index], "mine") + " nearby" : "clear";
    el("live").textContent = "Row " + y + ", column " + x + ", " + text;
  }

  var shownClock = "";
  function refreshHud(full) {
    if (!run) return;
    var text = clockText(run.time);
    if (text !== shownClock) {
      shownClock = text;
      el("clock").textContent = text;
    }
    if (!full) return;
    el("mines").textContent = String(run.board.minesLeft());
    el("progress").style.transform = "scaleX(" + run.board.progress().toFixed(4) + ")";
    el("btn-hint").disabled = !run.board.placed || Boolean(run.board.result);
    document.body.classList.toggle("over", Boolean(run.board.result));
    if (!run.board.result) el("btn-back").hidden = true;
  }

  function setFlagMode(value) {
    flagMode = value;
    el("btn-flag").setAttribute("aria-pressed", String(value));
    document.body.classList.toggle("flagging", value);
  }

  function refreshSound() {
    GF.audio.setMuted(data.muted);
    GF.audio.setMusic(data.music);
    document.body.classList.toggle("muted", data.muted);
    ["btn-sound", "btn-title-sound", "btn-pause-sound"].forEach(function (id) {
      el(id).setAttribute("aria-pressed", String(!data.muted));
    });
    el("btn-pause-music").setAttribute("aria-pressed", String(data.music));
    el("pause-sound-state").textContent = data.muted ? "Off" : "On";
    el("pause-music-state").textContent = data.music ? "On" : "Off";
  }

  function pause() {
    if (screen !== "play" || panel || adActive || run.board.result) return;
    view.veiled = true;
    view.wake();
    hideCoach();
    el("pause-mode").textContent = run.mode.name + " · " + clockText(run.time);
    showPanel("pause");
  }

  function resume() {
    view.veiled = false;
    view.wake();
    showPanel("");
  }

  /* ---------- Stats ---------- */

  function fillStats() {
    var key = today();
    ["easy", "medium", "expert"].forEach(function (id) {
      var level = data.levels[id];
      var row = el("stats-" + id).children;
      row[1].textContent = level.best ? timeText(level.best) : "–";
      row[2].textContent = String(level.wins);
      row[3].textContent = level.plays ? Math.round((level.wins / level.plays) * 100) + "%" : "–";
      row[4].textContent = String(level.bestStreak);
    });
    el("stats-streak").textContent = plural(GF.store.currentStreak(data, key), "day");
    el("stats-best-streak").textContent = plural(data.daily.best, "day");
    var week = el("stats-week");
    week.textContent = "";
    var last = GF.rng.dayNumber(key);
    for (var number = last - 6; number <= last; number += 1) {
      var day = GF.rng.keyFromDayNumber(number);
      var dot = document.createElement("span");
      dot.textContent = DAY_LETTERS[GF.rng.weekday(day)];
      if (data.daily.results[day]) dot.className = "done";
      else if (number === last) dot.className = "now";
      week.appendChild(dot);
    }
    el("transfer").hidden = Boolean(window.glintStoragePersists);
    el("save-code").value = GF.store.toCode(data);
    el("load-code").value = "";
    el("load-note").textContent = "This page can't keep saves after you close it. Copy your code, then paste it here next time.";
  }

  function loadCode() {
    var next = GF.store.fromCode(el("load-code").value);
    if (!next) {
      el("load-note").textContent = "That code isn't valid. Copy the whole code and try again.";
      return;
    }
    data = next;
    save();
    refreshSound();
    refreshTitle();
    fillStats();
    el("load-note").textContent = "Progress loaded.";
  }

  /* ---------- Wiring ---------- */

  function closeOver() {
    showPanel(panelBefore || (screen === "title" ? "title" : ""));
    panelBefore = "";
  }

  var commands = {
    pick: function (button) {
      startRun(button.dataset.mode);
    },
    pause: function () {
      if (run && run.board.result) backToResult();
      else pause();
    },
    resume: resume,
    restart: function () {
      startRun(run.mode.id);
    },
    menu: showTitle,
    again: playAgain,
    revive: secondChance,
    look: lookAtBoard,
    back: backToResult,
    hint: useHint,
    flag: function () {
      setFlagMode(!flagMode);
    },
    "zoom-in": function () {
      view.zoomBy(1.35);
    },
    "zoom-out": function () {
      view.zoomBy(1 / 1.35);
    },
    sound: function () {
      data.muted = !data.muted;
      save();
      refreshSound();
    },
    music: function () {
      data.music = !data.music;
      save();
      refreshSound();
    },
    info: function () {
      openOver("info");
    },
    stats: function () {
      fillStats();
      openOver("stats");
    },
    close: closeOver,
    "load-code": loadCode,
    "skip-ad": GF.ads.giveUp
  };

  function backToResult() {
    fillResult();
    showPanel("result");
  }

  document.addEventListener("click", function (event) {
    GF.audio.unlock();
    var button = event.target.closest("[data-do]");
    if (!button || button.disabled) return;
    /* Pointer clicks drop focus so Space goes back to the board. */
    if (event.detail > 0) button.blur();
    var name = button.dataset.do;
    commands[name](button);
    GF.audio.play("click");
  });
  document.addEventListener("pointerup", GF.audio.unlock);

  el("save-code").addEventListener("focus", function () {
    this.select();
  });

  function onKey(event) {
    if (event.repeat) return false;
    GF.audio.unlock();
    var code = event.code;
    if (code === "KeyM") {
      commands.sound();
      return true;
    }
    if (panel === "ad") return false;
    if (code === "Escape") {
      if (panel === "info" || panel === "stats") closeOver();
      else if (panel === "pause") resume();
      else if (panel === "result") showTitle();
      else if (!panel && screen === "play") commands.pause();
      return true;
    }
    if (panel === "pause" && code === "KeyP") {
      resume();
      return true;
    }
    if (panel === "result" && code === "KeyR") {
      playAgain();
      return true;
    }
    if (panel === "title" && (code === "Enter" || code === "Space") && event.target.tagName !== "BUTTON") {
      startRun(data.last);
      return true;
    }
    if (panel) return movePanelFocus(event);
    if (screen !== "play") return false;
    if (code === "KeyP") commands.pause();
    else if (code === "KeyR") {
      if (run.board.result) playAgain();
      else startRun(run.mode.id);
    } else if (code === "KeyT") setFlagMode(!flagMode);
    else if (code === "KeyH") useHint();
    else if (code === "Equal" || code === "NumpadAdd") view.zoomBy(1.35);
    else if (code === "Minus" || code === "NumpadSubtract") view.zoomBy(1 / 1.35);
    else if (code === "Digit0") view.showAll();
    else return false;
    return true;
  }

  function movePanelFocus(event) {
    var step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.code];
    if (!step) return false;
    var body = el("panel-" + panel).querySelector(".scroll");
    if (body && body.scrollHeight > body.clientHeight && event.code.indexOf("Arrow") === 0) {
      body.scrollTop += step * 40;
      return true;
    }
    var buttons = Array.from(el("panel-" + panel).querySelectorAll("button")).filter(function (button) {
      return button.offsetParent && !button.disabled;
    });
    var at = buttons.indexOf(document.activeElement);
    var next = buttons[(at + step + buttons.length) % buttons.length];
    if (next) next.focus({ preventScroll: true });
    return true;
  }

  controls = GF.input.attach(view, el("board"), {
    active: boardActive,
    primary: primary,
    flag: flagAction,
    chord: chord,
    focus: announce,
    key: onKey,
    tooSmall: function (x, y) {
      view.zoomTo(40, x, y);
      coach("Zoomed in, so your tap lands on the right tile.", 2.5);
    }
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) pause();
    syncHold();
  });

  var resizeQueued = false;
  function queueResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    window.requestAnimationFrame(function () {
      resizeQueued = false;
      view.resize();
      if (screen === "title") startDemo();
      else {
        var zoom = view.zoomable();
        if (document.body.classList.contains("can-zoom") !== zoom) {
          document.body.classList.toggle("can-zoom", zoom);
          view.resize();
        }
      }
    });
  }
  window.addEventListener("resize", queueResize);
  motion.addEventListener("change", function () {
    view.effects.calm = motion.matches;
  });

  var lastFrame = performance.now();
  function frame(now) {
    var elapsed = Math.max(0, (now - lastFrame) / 1000);
    lastFrame = now;
    if (run && run.clock && !panel && !adActive && !document.hidden) {
      run.time += Math.min(elapsed, 0.5);
      refreshHud(false);
    }
    if (screen === "title") stepDemo();
    firePops();
    view.draw(Math.min(elapsed, 0.1));
    GF.audio.tick();
    window.requestAnimationFrame(frame);
  }

  refreshSound();
  showTitle();
  window.requestAnimationFrame(frame);
})();
