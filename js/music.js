/* music.js - procedural background music. Like the SFX, everything is
   synthesized with WebAudio (no audio files): a small lookahead sequencer
   plays soft bass + arpeggio/pad loops per scene (title, town, wilds).
   Degrades to a no-op when WebAudio is unavailable (node tests). */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});
  if (!RL.Sound) return; // music rides on the sound module's AudioContext

  var MUSIC_KEY = "curse-of-dragon-music";
  var enabled = true;
  try { enabled = localStorage.getItem(MUSIC_KEY) !== "0"; } catch (e) { /* no storage */ }

  var Music = (RL.Music = {});

  // weather ducking: rain lowers the music bed (scale 1 = normal)
  Music.setDuck = function (scale) {
    duckScale = scale;
    if (master) master.gain.value = 0.5 * duckScale;
  };
  Music.enabled = function () { return enabled; };

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  /* ---------------- tracks ----------------
     chords: MIDI triads per bar; arp: chord-tone indices per 8th step;
     arpOct: octave offset per step; rests: 1 = skip that step. */
  var TRACKS = {
    title: {
      bpm: 60, beatsPerBar: 8, steps: 8,
      chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], // Am F C G
      arp: [0, 2, 1, 2, 0, 2, 1, 2],
      arpOct: [12, 12, 12, 24, 12, 12, 12, 24],
      rests: [1, 0, 0, 0, 1, 0, 1, 0], // sparse bells over a slow pad
      leadVol: 0.05, bassVol: 0.075, padMult: 3.4,
    },
    town: {
      bpm: 76, beatsPerBar: 4, steps: 8,
      chords: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]], // Am F G E
      arp: [0, 1, 2, 1, 0, 1, 2, 1],
      arpOct: [12, 12, 12, 12, 12, 12, 12, 12],
      rests: null,
      leadVol: 0.042, bassVol: 0.08, padMult: 1.7,
    },
    wild: {
      bpm: 92, beatsPerBar: 4, steps: 8,
      chords: [[57, 60, 64], [55, 59, 62], [53, 57, 60], [52, 56, 59]], // Am G F E
      arp: [0, 2, 1, 2, 0, 2, 1, 3],
      arpOct: [12, 12, 24, 12, 12, 12, 24, 12],
      rests: null,
      leadVol: 0.048, bassVol: 0.095, padMult: 1.5,
    },
  };
  Music.scenes = function () { return Object.keys(TRACKS); };

  // ---------------- sequencer ----------------
  var ctx = null, master = null, bus = null, timer = null, duckScale = 1;
  var scene = null, nextBarTime = 0, barIndex = 0;

  function ensure() {
    if (ctx) return ctx;
    ctx = RL.Sound.context();
    if (!ctx) return null;
    master = ctx.createGain();
    master.gain.value = 0.5 * duckScale; // music bed sits under the SFX master
    master.connect(ctx.destination);
    return ctx;
  }

  /* Each scene sounds through its own bus. Switching scenes (or turning
     music off) fades the old bus out, so bars already scheduled from the
     previous track - especially the long title pad - cannot overlap the
     incoming one. */
  function fadeBus() {
    if (!bus || !ctx) return;
    var old = bus;
    bus = null;
    var t = ctx.currentTime;
    try {
      old.gain.cancelScheduledValues(t);
      old.gain.setValueAtTime(Math.max(0.0001, old.gain.value), t);
      old.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    } catch (e) { /* ignore */ }
  }

  function newBus() {
    fadeBus();
    bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(master);
  }

  /* One soft sustained tone at an absolute time. */
  function note(f, t0, dur, type, vol) {
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t0);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.08, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(bus);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  function scheduleBar(track, t0) {
    var barDur = (60 / track.bpm) * track.beatsPerBar;
    var chord = track.chords[barIndex % track.chords.length];
    // bass root under the bar
    note(mtof(chord[0] - 12), t0, barDur * 0.95, "sine", track.bassVol);
    // arpeggio / pad on 8th steps
    var stepDur = barDur / track.steps;
    for (var s = 0; s < track.steps; s++) {
      if (track.rests && track.rests[s % track.rests.length]) continue;
      var idx = track.arp[s % track.arp.length];
      var oct = track.arpOct ? track.arpOct[s % track.arpOct.length] : 12;
      var f = mtof(chord[idx % chord.length] + oct);
      note(f, t0 + s * stepDur, stepDur * (track.padMult || 1.6), "triangle", track.leadVol);
    }
    barIndex++;
  }

  /* Lookahead scheduler: keep ~0.6s of music queued ahead of the clock. */
  function tick() {
    if (!ctx || !scene || !bus) return;
    var track = TRACKS[scene];
    if (!track) return;
    // resync after tab throttling or system sleep: if the queue fell far
    // behind, jump forward instead of dumping a pile of past bars at once
    if (nextBarTime < ctx.currentTime - 0.5) {
      nextBarTime = ctx.currentTime + 0.05;
    }
    var ahead = ctx.currentTime + 0.6;
    var guard = 0;
    while (nextBarTime < ahead && guard++ < 16) {
      scheduleBar(track, Math.max(nextBarTime, ctx.currentTime + 0.05));
      nextBarTime += (60 / track.bpm) * track.beatsPerBar;
    }
  }

  function stopScheduler() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  function startScheduler() {
    var c = ensure();
    if (!c) return;
    stopScheduler();
    newBus(); // fades the outgoing scene, opens a fresh bus
    nextBarTime = c.currentTime + 0.1;
    tick();
    timer = setInterval(tick, 250);
  }

  /* Scene switch: "title" | "town" | "wild". No-op when unchanged. */
  Music.setScene = function (name) {
    if (!TRACKS[name]) return;
    if (scene === name) return;
    scene = name;
    barIndex = 0;
    if (!enabled) { stopScheduler(); fadeBus(); return; }
    startScheduler();
  };

  Music.toggle = function () {
    enabled = !enabled;
    try { localStorage.setItem(MUSIC_KEY, enabled ? "1" : "0"); } catch (e) { /* ignore */ }
    if (enabled) { if (scene) startScheduler(); }
    else { stopScheduler(); fadeBus(); } // silence current bars too
    return enabled;
  };
})();