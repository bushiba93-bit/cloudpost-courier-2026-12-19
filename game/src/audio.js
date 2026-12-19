// Synthesised sound: a little piston engine, slipstream wind, ring chimes
// and the thump of the wheels. No audio files, everything is WebAudio.

let ctx = null;
let engineOsc = null;
let engineGain = null;
let windGain = null;
let muted = false;

export function startAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();

  // Engine: two detuned saws through a lowpass, pitch follows the throttle.
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 55;
  const sub = ctx.createOscillator();
  sub.type = 'square';
  sub.frequency.value = 28;
  const subGain = ctx.createGain();
  subGain.gain.value = 0.5;
  engineOsc.connect(filter);
  sub.connect(subGain).connect(filter);
  filter.connect(engineGain).connect(ctx.destination);
  engineOsc.start();
  sub.start();
  engineOsc._sub = sub;
  engineOsc._filter = filter;

  // Wind: filtered noise, louder with speed.
  const len = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 900;
  band.Q.value = 0.6;
  windGain = ctx.createGain();
  windGain.gain.value = 0;
  noise.connect(band).connect(windGain).connect(ctx.destination);
  noise.start();
}

export function setMuted(value) {
  muted = value;
  if (engineGain) engineGain.gain.value = 0;
  if (windGain) windGain.gain.value = 0;
}

export function isMuted() {
  return muted;
}

/** Per-frame engine and wind levels from throttle and airspeed. */
export function updateAudio(throttle, speed, airborne) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const rpm = 52 + throttle * 118 + speed * 0.22;
  engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
  engineOsc._sub.frequency.setTargetAtTime(rpm / 2, t, 0.08);
  engineOsc._filter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
  engineGain.gain.setTargetAtTime(0.015 + throttle * 0.075, t, 0.1);
  windGain.gain.setTargetAtTime(airborne ? Math.min(0.11, speed * 0.0016) : speed * 0.0006, t, 0.15);
}

function tone(freq, at, dur, type = 'sine', gain = 0.16) {
  if (!ctx || muted) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

export function ringChime(centred) {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(880, t, 0.35);
  tone(1318, t + 0.07, 0.4);
  if (centred > 0.72) tone(1760, t + 0.14, 0.55, 'sine', 0.13);
}

export function thud(sink) {
  if (!ctx || muted) return;
  tone(64, ctx.currentTime, 0.28, 'sine', Math.min(0.4, 0.12 + sink * 0.04));
}

export function warningBeep() {
  if (!ctx) return;
  tone(1180, ctx.currentTime, 0.12, 'square', 0.045);
}

export function fanfare() {
  if (!ctx) return;
  const t = ctx.currentTime;
  [523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.13, 0.6, 'triangle', 0.15));
}

export function crashNoise() {
  if (!ctx || muted) return;
  tone(48, ctx.currentTime, 0.8, 'sawtooth', 0.3);
  tone(90, ctx.currentTime + 0.05, 0.6, 'square', 0.18);
}
