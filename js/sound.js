/* sound.js - tiny WebAudio synth for game effects. No audio files: every
   effect is generated from oscillators and filtered noise, so the game stays
   dependency-free. Degrades to a no-op when WebAudio is unavailable (node
   tests, old browsers). */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});

  /* Registry of effect names - pure data, also used by the test suite to
     verify every sfx() call in game.js has a matching effect. */
  RL.SFX = {
    hit: 1, crit: 1, miss: 1, hurt: 1, kill: 1,
    pickup: 1, gold: 1, potion: 1, cast: 1, heal: 1,
    gather: 1, equip: 1, buy: 1, sell: 1, upgrade: 1, denied: 1,
    levelup: 1, death: 1, victory: 1, ui: 1,
  };

  var SOUND_KEY = "curse-of-dragon-sound";
  var ctx = null, master = null, noiseBuf = null, duckScale = 1;
  var muted = false;
  try { muted = localStorage.getItem(SOUND_KEY) === "0"; } catch (e) { /* no storage */ }

  var Sound = (RL.Sound = {});

  // weather ducking: rain lowers the SFX bed (scale 1 = normal)
  Sound.setDuck = function (scale) {
    duckScale = scale;
    if (master) master.gain.value = 0.22 * duckScale;
  };
  Sound.muted = function () { return muted; };

  /* Shared AudioContext for sound.js and music.js (null without WebAudio). */
  Sound.context = function () { return ensureCtx(); };

  function ensureCtx() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.22 * duckScale;
      master.connect(ctx.destination);
    } catch (e) { ctx = null; }
    return ctx;
  }

  /* Browsers require a user gesture before audio can start; call this from
     key/click handlers. Safe to call any time. */
  Sound.unlock = function () {
    var c = ensureCtx();
    if (c && c.state === "suspended") { try { c.resume(); } catch (e) { /* ignore */ } }
  };

  Sound.toggle = function () {
    muted = !muted;
    try { localStorage.setItem(SOUND_KEY, muted ? "0" : "1"); } catch (e) { /* ignore */ }
    return muted;
  };

  // ------------------------------------------------------------ synth helpers
  function tone(o) {
    var c = ensureCtx();
    if (!c || muted) return;
    var t0 = c.currentTime + (o.at || 0);
    var osc = c.createOscillator();
    osc.type = o.type || "square";
    osc.frequency.setValueAtTime(o.f0, t0);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + o.dur);
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.vol || 0.4, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + o.dur + 0.02);
  }

  function noise(o) {
    var c = ensureCtx();
    if (!c || muted) return;
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, Math.floor(c.sampleRate * 0.5), c.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    var t0 = c.currentTime + (o.at || 0);
    var src = c.createBufferSource();
    src.buffer = noiseBuf;
    var filt = c.createBiquadFilter();
    filt.type = o.filter || "lowpass";
    filt.frequency.setValueAtTime(o.freq || 800, t0);
    if (o.freq1) filt.frequency.exponentialRampToValueAtTime(Math.max(1, o.freq1), t0 + o.dur);
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.vol || 0.4, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(filt); filt.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + o.dur + 0.02);
  }

  function arp(freqs, step, dur, type, vol) {
    for (var i = 0; i < freqs.length; i++) {
      tone({ type: type || "triangle", f0: freqs[i], dur: dur, vol: vol, at: i * step });
    }
  }

  // ------------------------------------------------------------ effect table
  var FX = {
    hit:     function () { noise({ dur: 0.06, freq: 900, vol: 0.5 }); tone({ f0: 120, f1: 70, dur: 0.07, vol: 0.35 }); },
    crit:    function () { noise({ dur: 0.09, freq: 1400, vol: 0.6 }); tone({ f0: 240, f1: 80, dur: 0.1, vol: 0.45 }); },
    miss:    function () { tone({ type: "sine", f0: 320, f1: 220, dur: 0.05, vol: 0.18 }); },
    hurt:    function () { tone({ type: "sawtooth", f0: 190, f1: 65, dur: 0.18, vol: 0.5 }); },
    kill:    function () { tone({ f0: 170, f1: 55, dur: 0.13, vol: 0.4 }); noise({ dur: 0.08, freq: 600, vol: 0.35, at: 0.02 }); },
    pickup:  function () { tone({ type: "sine", f0: 620, f1: 900, dur: 0.07, vol: 0.3 }); },
    gold:    function () { tone({ type: "sine", f0: 1320, dur: 0.05, vol: 0.25 }); tone({ type: "sine", f0: 1760, dur: 0.07, vol: 0.25, at: 0.06 }); },
    potion:  function () { tone({ type: "sine", f0: 300, f1: 720, dur: 0.16, vol: 0.3 }); },
    cast:    function () { noise({ dur: 0.14, freq: 400, freq1: 2400, filter: "bandpass", vol: 0.35 }); },
    heal:    function () { tone({ type: "sine", f0: 520, f1: 780, dur: 0.2, vol: 0.28 }); },
    gather:  function () { noise({ dur: 0.09, freq: 500, filter: "bandpass", vol: 0.45 }); },
    equip:   function () { tone({ f0: 420, f1: 340, dur: 0.05, vol: 0.3 }); noise({ dur: 0.04, freq: 2000, vol: 0.2 }); },
    buy:     function () { tone({ type: "sine", f0: 880, dur: 0.05, vol: 0.25 }); tone({ type: "sine", f0: 1100, dur: 0.06, vol: 0.25, at: 0.05 }); },
    sell:    function () { tone({ type: "sine", f0: 660, f1: 990, dur: 0.08, vol: 0.25 }); },
    upgrade: function () {
      noise({ dur: 0.07, freq: 2500, vol: 0.4 });
      tone({ f0: 130, f1: 90, dur: 0.09, vol: 0.4 });
      arp([520, 780], 0.09, 0.09, "triangle", 0.3);
      tone({ type: "triangle", f0: 780, dur: 0.1, vol: 0.3, at: 0.18 });
    },
    denied:  function () { tone({ f0: 120, dur: 0.06, vol: 0.35 }); tone({ f0: 110, dur: 0.08, vol: 0.35, at: 0.09 }); },
    levelup: function () { arp([523, 659, 784, 1046], 0.09, 0.1, "triangle", 0.32); },
    death:   function () { tone({ type: "sawtooth", f0: 160, f1: 38, dur: 0.8, vol: 0.5 }); },
    victory: function () {
      arp([523, 659, 784, 1046], 0.12, 0.12, "triangle", 0.35);
      tone({ type: "triangle", f0: 1318, dur: 0.4, vol: 0.35, at: 0.48 });
    },
    ui:      function () { tone({ type: "sine", f0: 1000, dur: 0.03, vol: 0.15 }); },
  };

  Sound.play = function (name) {
    if (muted || !RL.SFX[name]) return;
    var c = ensureCtx();
    if (!c) return;
    if (c.state === "suspended") { try { c.resume(); } catch (e) { /* ignore */ } }
    try { FX[name](); } catch (e) { /* sound never breaks the game */ }
  };
})();