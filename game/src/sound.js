// Tumbang Yard sound: every effect is synthesised with the Web Audio API,
// so the game ships no audio files. Audio starts only after a user gesture;
// until then every call is a silent no-op, which also keeps the scripted
// screenshot runs quiet and deterministic.

let audio = null;
let enabled = true;

function ensure() {
  if (audio) return audio;
  try {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    audio = new Ctor();
  } catch {
    audio = null;
  }
  return audio;
}

export function initSound() {
  ensure();
}

export function setSoundEnabled(on) {
  enabled = on;
}

export function soundEnabled() {
  return enabled;
}

function noiseBuffer(ctx, seconds) {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function playNoise(when, duration, filterFreq, gainPeak, type) {
  const ctx = ensure();
  if (!ctx || !enabled) return;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, duration + 0.05);
    const filter = ctx.createBiquadFilter();
    filter.type = type || 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, ctx.currentTime + when);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + duration);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(ctx.currentTime + when);
    src.stop(ctx.currentTime + when + duration + 0.05);
  } catch {
    // Sound never breaks the game.
  }
}

function playTone(when, duration, freqFrom, freqTo, gainPeak, type) {
  const ctx = ensure();
  if (!ctx || !enabled) return;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freqFrom, ctx.currentTime + when);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), ctx.currentTime + when + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, ctx.currentTime + when);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + when);
    osc.stop(ctx.currentTime + when + duration + 0.05);
  } catch {
    // Sound never breaks the game.
  }
}

// A heavy thud, scaled by impact strength 0..1.
export function playThud(strength) {
  const s = Math.min(1, Math.max(0.1, strength));
  playTone(0, 0.16, 110, 42, 0.25 * s, 'sine');
  playNoise(0, 0.1, 320, 0.18 * s, 'lowpass');
}

// A wooden creak when a beam is close to snapping.
export function playCreak() {
  playTone(0, 0.28, 220, 140, 0.05, 'sawtooth');
  playTone(0.05, 0.2, 180, 260, 0.04, 'sawtooth');
}

// A sharp snap when a link breaks.
export function playSnap() {
  playNoise(0, 0.12, 2400, 0.22, 'highpass');
  playTone(0, 0.08, 900, 300, 0.08, 'square');
}

// A bright two-note chime when a challenge completes.
export function playChime() {
  playTone(0, 0.22, 660, 660, 0.16, 'sine');
  playTone(0.12, 0.3, 880, 880, 0.16, 'sine');
  playTone(0.24, 0.4, 1320, 1320, 0.1, 'sine');
}

// A soft click for toolbar and button presses.
export function playClick() {
  playTone(0, 0.06, 700, 500, 0.08, 'sine');
}
