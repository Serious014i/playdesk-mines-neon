/* Every sound is synthesized. Nothing starts before the first gesture. */
(function () {
  "use strict";

  var GF = (window.GF = window.GF || {});
  var SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
  var CHORDS = [
    [45, 52, 57, 64],
    [41, 48, 57, 60],
    [48, 55, 60, 64],
    [43, 50, 59, 62]
  ];
  var CHORD_SECONDS = 7;

  var context = null;
  var master = null;
  var effects = null;
  var music = null;
  var noise = null;
  var muted = false;
  var musicOn = true;
  var held = false;
  var nextChordAt = 0;
  var chordIndex = 0;

  function frequency(note) {
    return 440 * Math.pow(2, (note - 69) / 12);
  }

  function unlock() {
    if (!context) {
      var Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      context = new Context();
      var limiter = context.createDynamicsCompressor();
      limiter.connect(context.destination);
      master = context.createGain();
      master.connect(limiter);
      effects = context.createGain();
      effects.gain.value = 0.5;
      effects.connect(master);
      music = context.createGain();
      music.gain.value = 0;
      music.connect(master);
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      var samples = noise.getChannelData(0);
      for (var i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
      applyLevels();
    }
    if (!held && context.state === "suspended") context.resume().catch(function () {});
  }

  function applyLevels() {
    if (!context) return;
    var now = context.currentTime;
    master.gain.setTargetAtTime(muted || held ? 0 : 1, now, 0.03);
    music.gain.setTargetAtTime(musicOn ? 0.16 : 0, now, 0.4);
  }

  function ready() {
    return context && !muted && !held && context.state === "running";
  }

  function tone(options) {
    if (!ready()) return;
    var start = context.currentTime + (options.delay || 0);
    var length = options.length || 0.15;
    var oscillator = context.createOscillator();
    var gain = context.createGain();
    oscillator.type = options.type || "sine";
    oscillator.frequency.setValueAtTime(options.from, start);
    if (options.to) oscillator.frequency.exponentialRampToValueAtTime(options.to, start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(options.volume || 0.2, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain);
    gain.connect(effects);
    oscillator.start(start);
    oscillator.stop(start + length + 0.02);
  }

  function burst(options) {
    if (!ready()) return;
    var start = context.currentTime + (options.delay || 0);
    var source = context.createBufferSource();
    var filter = context.createBiquadFilter();
    var gain = context.createGain();
    source.buffer = noise;
    filter.type = options.filter || "lowpass";
    filter.frequency.setValueAtTime(options.from, start);
    filter.frequency.exponentialRampToValueAtTime(options.to, start + options.length);
    gain.gain.setValueAtTime(options.volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + options.length);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(effects);
    source.start(start, Math.random() * 0.4, options.length);
  }

  function step(level) {
    return frequency(64 + SCALE[Math.min(level, SCALE.length - 1)]);
  }

  var sounds = {
    open: function (combo) {
      tone({ type: "triangle", from: step(combo), length: 0.16, volume: 0.32 });
      tone({ from: step(combo) * 2, length: 0.1, volume: 0.1 });
    },
    cascade: function (size, combo) {
      var notes = Math.min(9, 3 + Math.floor(size / 6));
      for (var i = 0; i < notes; i += 1) {
        tone({ type: "triangle", from: step(combo + i), delay: i * 0.045, length: 0.22, volume: 0.22 });
      }
      burst({ filter: "bandpass", from: 900, to: 5200, length: 0.35, volume: 0.06 });
    },
    flag: function () {
      tone({ type: "square", from: 620, to: 930, length: 0.09, volume: 0.1 });
      tone({ from: 1240, delay: 0.05, length: 0.12, volume: 0.16 });
    },
    unflag: function () {
      tone({ type: "square", from: 760, to: 430, length: 0.09, volume: 0.09 });
    },
    deny: function () {
      tone({ type: "triangle", from: 190, to: 150, length: 0.12, volume: 0.24 });
    },
    click: function () {
      tone({ type: "triangle", from: 520, to: 700, length: 0.06, volume: 0.16 });
    },
    hint: function () {
      [0, 4, 7].forEach(function (offset, i) {
        tone({ from: frequency(76 + offset), delay: i * 0.08, length: 0.3, volume: 0.16 });
      });
    },
    boom: function () {
      tone({ type: "sine", from: 170, to: 34, length: 0.7, volume: 0.9 });
      burst({ from: 2600, to: 90, length: 0.8, volume: 0.6 });
    },
    pop: function (order) {
      burst({ from: 1400, to: 160, length: 0.18, volume: 0.16 });
      tone({ from: 150 - Math.min(80, order * 4), to: 50, length: 0.18, volume: 0.22 });
    },
    win: function () {
      [0, 4, 7, 12, 16, 19, 24].forEach(function (offset, i) {
        tone({ type: "triangle", from: frequency(64 + offset), delay: i * 0.085, length: 0.5, volume: 0.24 });
      });
      burst({ filter: "bandpass", from: 1200, to: 8000, length: 0.9, volume: 0.05 });
    },
    record: function () {
      [0, 7, 12, 19].forEach(function (offset, i) {
        tone({ from: frequency(76 + offset), delay: 0.65 + i * 0.09, length: 0.6, volume: 0.16 });
      });
    }
  };

  function pad(note, start) {
    var oscillator = context.createOscillator();
    var filter = context.createBiquadFilter();
    var gain = context.createGain();
    oscillator.type = "sawtooth";
    oscillator.frequency.value = frequency(note);
    oscillator.detune.value = (Math.random() - 0.5) * 12;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(240, start);
    filter.frequency.linearRampToValueAtTime(620, start + CHORD_SECONDS / 2);
    filter.frequency.linearRampToValueAtTime(240, start + CHORD_SECONDS + 2);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.24, start + 2.4);
    gain.gain.linearRampToValueAtTime(0, start + CHORD_SECONDS + 2);
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(music);
    oscillator.start(start);
    oscillator.stop(start + CHORD_SECONDS + 2.1);
  }

  function pluck(note, start) {
    var oscillator = context.createOscillator();
    var gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency(note);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.6);
    oscillator.connect(gain);
    gain.connect(music);
    oscillator.start(start);
    oscillator.stop(start + 1.7);
  }

  /* Called every frame; queues the next bar of the ambient loop when it is due. */
  function tick() {
    if (!ready() || !musicOn || context.currentTime < nextChordAt - 0.2) return;
    var start = Math.max(context.currentTime + 0.05, nextChordAt);
    var chord = CHORDS[chordIndex % CHORDS.length];
    chord.forEach(function (note) {
      pad(note, start);
    });
    for (var i = 0; i < 4; i += 1) {
      var note = chord[Math.floor(Math.random() * chord.length)] + 24;
      pluck(note, start + 1 + i * 1.5 + (Math.random() < 0.4 ? 0.75 : 0));
    }
    chordIndex += 1;
    nextChordAt = start + CHORD_SECONDS;
  }

  function hold(value) {
    held = value;
    applyLevels();
    if (!context) return;
    var change = value ? context.suspend() : context.resume();
    change.catch(function () {});
  }

  GF.audio = {
    unlock: unlock,
    tick: tick,
    hold: hold,
    setMuted: function (value) {
      muted = value;
      applyLevels();
    },
    setMusic: function (value) {
      musicOn = value;
      applyLevels();
    },
    play: function (name, a, b) {
      sounds[name](a || 0, b || 0);
    },
    status: function () {
      return { created: Boolean(context), state: context ? context.state : "none", muted: muted, held: held };
    }
  };
})();
