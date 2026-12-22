// The game's sounds (SC35), made with Web Audio: no sound files. The engine is Cosmic Junkyard's and Contagion's, with a
// sea added. Adjust them by ear with tools/sound-tuning.html (npm run tuning-page builds it from this file); its
// "Copy settings" gives the text to put over SOUND_SETTINGS here.
//
// Each sound is a list of notes: { wave, from, to, at, dur, gain, attack }: a waveform, a pitch in Hz sliding from `from`
// to `to`, starting `at` seconds in, lasting `dur` seconds, at `gain`, rising over `attack` seconds and then fading out.
// wave "noise" is a hiss with no pitch: for it `from` and `to` are how bright it is. Any other note may add `cutoff` (and
// `cutoffTo`), which softens its top.
//
// The sea is a wash that never stops while a game is on: gain and bright (how bright its hiss is, in Hz) when calm, and
// rough and roughBright in a storm; each gamble moves it part of the way. period is the seconds from one swell to the
// next, swell how much of it comes and goes (0 to 1).
export const SOUND_SETTINGS = {
  volume: 0.6,
  sea: { gain: 0.05, bright: 520, rough: 0.16, roughBright: 1100, period: 7, swell: 0.6 },
  sounds: {
    rattle: [
      { wave: "noise", from: 2600, to: 1500, at: 0, dur: 0.07, gain: 0.169, attack: 0.002 },
      { wave: "triangle", from: 760, to: 560, at: 0.01, dur: 0.04, gain: 0.091, attack: 0.002 },
      { wave: "noise", from: 2300, to: 1300, at: 0.13, dur: 0.07, gain: 0.143, attack: 0.002 },
      { wave: "triangle", from: 690, to: 500, at: 0.14, dur: 0.04, gain: 0.078, attack: 0.002 },
      { wave: "noise", from: 2700, to: 1500, at: 0.27, dur: 0.06, gain: 0.13, attack: 0.002 },
      { wave: "noise", from: 2200, to: 1200, at: 0.42, dur: 0.06, gain: 0.104, attack: 0.002 },
    ],
    land: [
      { wave: "triangle", from: 420, to: 260, at: 0, dur: 0.09, gain: 0.26, attack: 0.002 },
      { wave: "noise", from: 1900, to: 700, at: 0, dur: 0.045, gain: 0.14, attack: 0.001 },
      { wave: "triangle", from: 520, to: 340, at: 0.085, dur: 0.05, gain: 0.1, attack: 0.002 },
    ],
    ship: [
      { wave: "triangle", from: 392, to: 392, at: 0, dur: 0.7, gain: 0.2, attack: 0.012 },
      { wave: "sine", from: 784, to: 784, at: 0, dur: 0.5, gain: 0.06, attack: 0.012 },
    ],
    captain: [
      { wave: "triangle", from: 493.88, to: 493.88, at: 0, dur: 0.7, gain: 0.2, attack: 0.012 },
      { wave: "sine", from: 987.77, to: 987.77, at: 0, dur: 0.5, gain: 0.06, attack: 0.012 },
    ],
    crew: [
      { wave: "triangle", from: 587.33, to: 587.33, at: 0, dur: 0.8, gain: 0.2, attack: 0.012 },
      { wave: "sine", from: 1174.66, to: 1174.66, at: 0, dur: 0.6, gain: 0.06, attack: 0.012 },
      { wave: "sine", from: 1568, to: 1568, at: 0.3, dur: 1.5, gain: 0.13, attack: 0.002 },
      { wave: "sine", from: 3136, to: 3136, at: 0.3, dur: 0.8, gain: 0.05, attack: 0.002 },
      { wave: "sine", from: 4312, to: 4312, at: 0.3, dur: 0.4, gain: 0.03, attack: 0.001 },
      { wave: "sine", from: 1568, to: 1568, at: 0.62, dur: 1.7, gain: 0.12, attack: 0.002 },
      { wave: "sine", from: 3136, to: 3136, at: 0.62, dur: 0.8, gain: 0.045, attack: 0.002 },
      { wave: "sine", from: 4312, to: 4312, at: 0.62, dur: 0.4, gain: 0.025, attack: 0.001 },
    ],
    hold: [
      { wave: "triangle", from: 640, to: 430, at: 0, dur: 0.07, gain: 0.16, attack: 0.002 },
      { wave: "noise", from: 1500, to: 700, at: 0, dur: 0.03, gain: 0.06, attack: 0.001 },
    ],
    crate: [
      { wave: "triangle", from: 260, to: 170, at: 0, dur: 0.16, gain: 0.4, attack: 0.003 },
      { wave: "noise", from: 1100, to: 350, at: 0, dur: 0.09, gain: 0.2, attack: 0.002 },
      { wave: "triangle", from: 330, to: 240, at: 0.11, dur: 0.08, gain: 0.12, attack: 0.003 },
    ],
    splash: [
      { wave: "noise", from: 3600, to: 500, at: 0, dur: 0.55, gain: 0.392, attack: 0.012 },
      { wave: "noise", from: 1200, to: 300, at: 0.05, dur: 0.9, gain: 0.224, attack: 0.05 },
      { wave: "sine", from: 260, to: 620, at: 0.16, dur: 0.12, gain: 0.112, attack: 0.01 },
      { wave: "sine", from: 340, to: 820, at: 0.3, dur: 0.1, gain: 0.07, attack: 0.01 },
    ],
    thunder: [
      { wave: "noise", from: 4200, to: 700, at: 0, dur: 0.35, gain: 0.38, attack: 0.004 },
      { wave: "noise", from: 900, to: 260, at: 0.08, dur: 1.7, gain: 0.75, attack: 0.05 },
      { wave: "noise", from: 600, to: 220, at: 0.9, dur: 2, gain: 0.6, attack: 0.3 },
      { wave: "triangle", from: 190, to: 150, at: 0.1, dur: 1.2, gain: 0.16, attack: 0.08 },
    ],
    sunk: [
      { wave: "triangle", from: 392, to: 392, at: 0, dur: 0.5, gain: 0.17, attack: 0.02 },
      { wave: "triangle", from: 349.23, to: 349.23, at: 0.42, dur: 0.5, gain: 0.17, attack: 0.02 },
      { wave: "triangle", from: 311.13, to: 311.13, at: 0.84, dur: 0.5, gain: 0.17, attack: 0.02 },
      { wave: "triangle", from: 261.63, to: 246.94, at: 1.26, dur: 1.3, gain: 0.18, attack: 0.02 },
    ],
    home: [
      { wave: "sine", from: 1568, to: 1568, at: 0, dur: 1.5, gain: 0.12, attack: 0.002 },
      { wave: "sine", from: 3136, to: 3136, at: 0, dur: 0.8, gain: 0.045, attack: 0.002 },
      { wave: "sine", from: 4312, to: 4312, at: 0, dur: 0.4, gain: 0.025, attack: 0.001 },
      { wave: "triangle", from: 293.66, to: 293.66, at: 0.32, dur: 1.5, gain: 0.13, attack: 0.03 },
      { wave: "triangle", from: 392, to: 392, at: 0.35, dur: 1.5, gain: 0.13, attack: 0.03 },
      { wave: "triangle", from: 493.88, to: 493.88, at: 0.38, dur: 1.5, gain: 0.12, attack: 0.03 },
    ],
    homeHigh: [
      { wave: "sine", from: 1568, to: 1568, at: 0, dur: 1.5, gain: 0.13, attack: 0.002 },
      { wave: "sine", from: 3136, to: 3136, at: 0, dur: 0.8, gain: 0.05, attack: 0.002 },
      { wave: "sine", from: 1568, to: 1568, at: 0.3, dur: 1.6, gain: 0.12, attack: 0.002 },
      { wave: "sine", from: 3136, to: 3136, at: 0.3, dur: 0.8, gain: 0.045, attack: 0.002 },
      { wave: "triangle", from: 392, to: 392, at: 0.6, dur: 1.9, gain: 0.13, attack: 0.02 },
      { wave: "triangle", from: 493.88, to: 493.88, at: 0.7, dur: 1.8, gain: 0.13, attack: 0.02 },
      { wave: "triangle", from: 587.33, to: 587.33, at: 0.8, dur: 1.7, gain: 0.12, attack: 0.02 },
      { wave: "triangle", from: 783.99, to: 783.99, at: 0.92, dur: 1.7, gain: 0.12, attack: 0.02 },
    ],
    click: [
      { wave: "triangle", from: 900, to: 700, at: 0, dur: 0.035, gain: 0.1, attack: 0.002 },
    ],
  },
};

/**
 * createSoundEngine(settings) → { unlock, play, sea, mute, pause }
 *   unlock()          from a tap or key press (browsers start sound only then)
 *   play(name, tune)  one sound; tune shifts its pitch a little (1 = as it is), so five dice don't land on one note
 *   sea(level)        the wash: 0 calm to 1 storm, eased; null fades it out
 *   mute(on), pause(on)   pause is for a hidden tab: everything stops where it is
 * context: an audio context to use instead of the browser's own (the checks listen through one).
 */
export function createSoundEngine(settings, { context = null } = {}) {
  let ac = context, master = null, noiseBuffer = null, wash = null, muted = false, level = null;

  function wire() {
    master = ac.createGain();
    master.gain.value = muted ? 0 : settings.volume;
    master.connect(ac.destination);
  }
  if (ac) wire();

  // A few seconds of white noise, made once: every "noise" note and the sea play it.
  function noise() {
    if (!noiseBuffer) {
      const length = Math.floor(ac.sampleRate * 5);
      noiseBuffer = ac.createBuffer(1, length, ac.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    return noiseBuffer;
  }
  const ramp = (param, to, seconds) => { param.cancelScheduledValues(ac.currentTime); param.setTargetAtTime(to, ac.currentTime, seconds / 3); };

  // Two layers of the same hiss, each swelling at its own pace, so it never quite repeats.
  function startSea() {
    const s = settings.sea, out = ac.createGain(), dull = ac.createBiquadFilter(), thin = ac.createBiquadFilter();
    out.gain.value = 0;
    dull.type = "lowpass"; dull.frequency.value = s.bright; dull.Q.value = 0.3;
    thin.type = "highpass"; thin.frequency.value = 140;
    dull.connect(thin); thin.connect(out); out.connect(master);
    const layers = [];
    for (const [k, pace, from] of [[0, 1, 0], [1, 1.63, 2.1]]) {
      const src = ac.createBufferSource(), g = ac.createGain(), swell = ac.createOscillator(), depth = ac.createGain();
      src.buffer = noise(); src.loop = true;
      src.playbackRate.value = k ? 0.83 : 1;
      swell.connect(depth); depth.connect(g.gain);
      src.connect(g); g.connect(dull);
      src.start(0, from); swell.start();
      layers.push({ g, swell, depth, pace });
    }
    wash = { out, dull, layers };
  }
  function setSea() {
    if (!ac) return;
    try {
      if (!wash) { if (level === null) return; startSea(); }
      const s = settings.sea;
      for (const l of wash.layers) { l.g.gain.value = 1 - s.swell / 2; l.depth.gain.value = s.swell / 2; l.swell.frequency.value = 1 / (s.period * l.pace); }
      ramp(wash.out.gain, level === null ? 0 : s.gain + (s.rough - s.gain) * level, level === null ? 3 : 2);
      if (level !== null) ramp(wash.dull.frequency, s.bright + (s.roughBright - s.bright) * level, 2);
    } catch { /* no sea */ }
  }

  return {
    settings,
    unlock() {
      try {
        if (!ac) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          ac = new AC();
          wire();
          setSea();
        }
        if (ac.state === "suspended") ac.resume();
      } catch { ac = null; }
    },
    play(name, tune = 1) {
      const notes = settings.sounds[name];
      if (!ac || !notes || muted) return;
      try {
        for (const n of notes) {
          const t0 = ac.currentTime + Math.max(0, n.at), end = t0 + Math.max(0.01, n.dur), g = ac.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(Math.max(0.0001, n.gain), t0 + Math.max(0.001, n.attack));
          g.gain.exponentialRampToValueAtTime(0.0001, end);
          g.connect(master);
          let src, sweep;
          if (n.wave === "noise") {
            src = ac.createBufferSource();
            src.buffer = noise();
            src.loop = true;
            const filter = ac.createBiquadFilter();
            filter.type = "lowpass";
            sweep = filter.frequency;
            src.connect(filter);
            filter.connect(g);
          } else {
            src = ac.createOscillator();
            src.type = n.wave;
            sweep = src.frequency;
            if (n.cutoff > 0) {
              const filter = ac.createBiquadFilter();
              filter.type = "lowpass";
              filter.frequency.setValueAtTime(n.cutoff, t0);
              if (n.cutoffTo > 0 && n.cutoffTo !== n.cutoff) filter.frequency.exponentialRampToValueAtTime(n.cutoffTo, end);
              src.connect(filter);
              filter.connect(g);
            } else src.connect(g);
          }
          sweep.setValueAtTime(Math.max(1, n.from * tune), t0);
          if (n.to > 0 && n.to !== n.from) sweep.exponentialRampToValueAtTime(n.to * tune, end);
          src.start(t0, ...(n.wave === "noise" ? [Math.random() * 4] : []));
          src.stop(end + 0.02);
        }
      } catch { /* no sound this time */ }
    },
    sea(to) { level = to; setSea(); },
    mute(on) { muted = on; if (master) ramp(master.gain, on ? 0 : settings.volume, 0.1); },
    pause(on) { if (!ac) return; try { if (on) ac.suspend(); else ac.resume(); } catch { /* as it is */ } },
  };
}
