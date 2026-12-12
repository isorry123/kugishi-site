// Original city-pop style background loop, synthesized live with Web Audio.
// No recordings, so no licensing questions: electric piano, slap-ish bass, drum machine and a little lead line.

const BPM = 98;
const BEAT = 60 / BPM, STEP = BEAT / 4;      // sixteenth notes
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

// Key of F. IVmaj7 | iii7 | vi9 | ii7 V7  (a classic city-pop turnaround)
const PROG = [
  { root: 46, notes: [58, 62, 65, 69] },            // Bbmaj7
  { root: 45, notes: [57, 60, 64, 67] },            // Am7
  { root: 50, notes: [57, 60, 62, 65, 64] },        // Dm9
  { root: 43, notes: [58, 62, 65, 67], half: { root: 48, notes: [58, 60, 64, 67] } }, // Gm7 -> C7
];
const SCALE = [65, 67, 69, 72, 74, 77, 79, 81];      // F major pentatonic, for the lead
const STABS = [0, 6, 10, 14];                        // chord hits per bar (in 16ths): syncopated
const BASS = [[0, 0], [3, 12], [6, 7], [8, 0], [10, 12], [11, 10], [14, 7]];

export function createMusic() {
  let ctx = null, master = null, verbSend = null, delaySend = null;
  let timer = 0, step = 0, nextTime = 0, playing = false, level = 0.32, muted = false;
  let lead = [], lastTink = 0;

  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
    const warm = ctx.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 7000;
    master.connect(warm).connect(comp).connect(ctx.destination);
    // small room reverb
    const verb = ctx.createConvolver(); verb.buffer = impulse(1.8);
    verbSend = ctx.createGain(); verbSend.gain.value = 0.28; verbSend.connect(verb).connect(master);
    // dotted-eighth delay for the lead
    const dl = ctx.createDelay(1); dl.delayTime.value = STEP * 3;
    const fb = ctx.createGain(); fb.gain.value = 0.32;
    delaySend = ctx.createGain(); delaySend.gain.value = 0.3;
    delaySend.connect(dl); dl.connect(fb).connect(dl); dl.connect(master);
  }
  function impulse(sec) {
    const len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    return b;
  }
  function out(node, dry = 1, wet = 0.5, echo = 0) {
    const g = ctx.createGain(); g.gain.value = dry; node.connect(g).connect(master);
    if (wet) { const w = ctx.createGain(); w.gain.value = wet; node.connect(w).connect(verbSend); }
    if (echo) { const e = ctx.createGain(); e.gain.value = echo; node.connect(e).connect(delaySend); }
  }

  // ---- instruments ----
  function ep(note, t, dur, vel = 0.08) {        // FM electric piano
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), amp = ctx.createGain();
    car.frequency.value = midi(note); mod.frequency.value = midi(note) * 14;
    mg.gain.setValueAtTime(midi(note) * 2.2, t); mg.gain.exponentialRampToValueAtTime(1, t + 0.25);
    mod.connect(mg).connect(car.frequency);
    const trem = ctx.createOscillator(), tg = ctx.createGain(); trem.frequency.value = 4.5; tg.gain.value = vel * 0.25;
    trem.connect(tg).connect(amp.gain);
    amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(vel, t + 0.008);
    amp.gain.exponentialRampToValueAtTime(vel * 0.35, t + 0.4); amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    car.connect(amp); out(amp, 1, 0.45);
    for (const o of [car, mod, trem]) { o.start(t); o.stop(t + dur + 0.05); }
  }
  function bass(note, t, dur) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), a = ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'sine'; o.frequency.value = o2.frequency.value = midi(note);
    f.type = 'lowpass'; f.Q.value = 6; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(220, t + 0.18);
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(0.16, t + 0.005); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); o2.connect(f); f.connect(a); out(a, 1, 0.05);
    for (const x of [o, o2]) { x.start(t); x.stop(t + dur + 0.05); }
  }
  let noiseBuf = null;
  function noise(t, dur, type, freq, vol, wet = 0.2) {
    if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), a = ctx.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
    a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(a); out(a, 1, wet); s.start(t); s.stop(t + dur + 0.02);
  }
  function kick(t) {
    const o = ctx.createOscillator(), a = ctx.createGain();
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    a.gain.setValueAtTime(0.5, t); a.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(a); out(a, 1, 0); o.start(t); o.stop(t + 0.32);
  }
  function snare(t) {
    noise(t, 0.18, 'bandpass', 1800, 0.22, 0.4);
    const o = ctx.createOscillator(), a = ctx.createGain(); o.type = 'triangle'; o.frequency.value = 190;
    a.gain.setValueAtTime(0.12, t); a.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(a); out(a, 1, 0.3); o.start(t); o.stop(t + 0.12);
  }
  function leadNote(note, t, dur) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), a = ctx.createGain();
    o.type = 'square'; o.frequency.value = midi(note);
    const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 5.5; vg.gain.value = 4; vib.connect(vg).connect(o.frequency);
    f.type = 'lowpass'; f.frequency.value = 2400;
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(0.035, t + 0.03); a.gain.setValueAtTime(0.035, t + dur * 0.7); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(a); out(a, 1, 0.5, 0.6);
    for (const x of [o, vib]) { x.start(t); x.stop(t + dur + 0.05); }
  }

  // a fresh lead phrase every 8 bars: a few notes, lots of space
  function newPhrase() {
    lead = [];
    let i = 3 + Math.floor(Math.random() * 3);
    for (let s = 0; s < 64; s += 2) {
      if (Math.random() < (s % 16 < 8 ? 0.42 : 0.12)) {
        i = Math.max(0, Math.min(SCALE.length - 1, i + Math.floor(Math.random() * 5) - 2));
        lead.push({ s, n: SCALE[i], d: (Math.random() < 0.4 ? 4 : 2) * STEP });
      }
    }
  }

  function schedule(s, t) {
    const bar = Math.floor(s / 16) % 4, pos = s % 16, phraseBar = Math.floor(s / 16) % 8, cycle = Math.floor(s / 128);
    let chord = PROG[bar];
    if (chord.half && pos >= 8) chord = chord.half;
    const swing = pos % 2 ? STEP * 0.12 : 0;
    t += swing;
    if (STABS.includes(pos)) chord.notes.forEach((n, k) => ep(n, t + k * 0.006, pos === 0 ? 1.6 : 0.5, pos === 0 ? 0.06 : 0.045));
    for (const [p, iv] of BASS) if (p === pos) bass(chord.root + iv - 12, t, p % 4 === 0 ? 0.32 : 0.16);
    if (pos === 0 || pos === 10) kick(t);
    if (pos === 4 || pos === 12) snare(t);
    if (pos % 2 === 0) noise(t, pos % 4 === 2 ? 0.09 : 0.04, 'highpass', 8000, pos % 4 === 2 ? 0.07 : 0.045, 0.1);
    if (pos === 0 && phraseBar === 0) newPhrase();
    const local = s % 128;   // the lead answers in the second half of every 8-bar phrase, skipping the first time round
    if (cycle > 0 && local >= 64) for (const L of lead) if (L.s === local - 64) leadNote(L.n, t, L.d);
  }

  function tick() {
    while (nextTime < ctx.currentTime + 0.15) { schedule(step, nextTime); step++; nextTime += STEP; }
  }
  function fadeTo(v, sec = 1.2) {
    if (!ctx) return;
    const g = master.gain, now = ctx.currentTime;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(muted ? 0 : v, now + sec);
  }

  return {
    start() {
      if (!ctx) init();
      if (ctx.state === 'suspended') ctx.resume();
      if (playing) return;
      playing = true; nextTime = ctx.currentTime + 0.1; step = 0;
      timer = setInterval(tick, 25);
      fadeTo(level, 2.5);
    },
    setMuted(v) { muted = v; fadeTo(level, 0.4); },
    duck(v) { level = v ? 0.1 : 0.32; fadeTo(level, 0.8); },
    pause() { if (ctx && ctx.state === 'running') ctx.suspend(); },
    resume() { if (ctx && playing) ctx.resume(); },
    // A steel ball on a brass nail, somewhere down the row: quiet, and never the same pitch twice.
    tinkle() {
      if (!ctx || !playing || muted || ctx.state !== 'running' || ctx.currentTime - lastTink < 0.07) return;
      lastTink = ctx.currentTime;
      const t = ctx.currentTime, o = ctx.createOscillator(), a = ctx.createGain(), vol = 0.006 + Math.random() * 0.008;
      o.type = 'triangle'; o.frequency.value = 2600 + Math.random() * 2400;
      a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(vol, t + 0.003); a.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(a); out(a, 1, 0.6); o.start(t); o.stop(t + 0.09);
    },
    get playing() { return playing; },
  };
}
