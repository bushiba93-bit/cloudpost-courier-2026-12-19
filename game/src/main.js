// Cloudpost Courier shell: screens, the fixed-step loop, event sounds and
// the best-score keepsake. The flying itself lives in flight.js.
import { STEP } from './config.js';
import { PHASE_CRASHED, PHASE_DONE, createSortie, finishIfStopped, stepSortie } from './flight.js';
import { drawDebrief, drawHud, drawPaused, drawTitle } from './hud.js';
import { createInput } from './input.js';
import { createCamera, drawScene, updateCamera } from './render.js';
import { crashNoise, fanfare, isMuted, ringChime, setMuted, startAudio, thud, updateAudio, warningBeep } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);

let sortie = createSortie();
let camera = createCamera();
let screen = 'title'; // title | play | paused | debrief
let best = Number(localStorage.getItem('cloudpost-best') || 0);
let lastWarnAt = -9;
let accumulator = 0;
let lastFrame = performance.now();

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  const staged = stageShot(shot);
  sortie = staged.sortie;
  camera = staged.camera;
  screen = staged.screen;
}

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function startRun() {
  sortie = createSortie();
  camera = createCamera();
  camera.z = sortie.z - 46;
  camera.y = 16;
  screen = 'play';
  startAudio();
  status.textContent = 'Mail run started. Throttle up with W, rotate with the up arrow.';
}

function drainEvents() {
  for (const event of sortie.events) {
    if (event.type === 'ring') {
      ringChime(event.centred);
      status.textContent = `Ring ${event.index} threaded.`;
    } else if (event.type === 'thud') thud(event.sink);
    else if (event.type === 'crash') crashNoise();
    else if (event.type === 'done') fanfare();
    else if (event.type === 'liftoff') status.textContent = 'Airborne. Thread the gold rings.';
  }
  sortie.events.length = 0;
}

function handleKeys() {
  const pressed = input.takePressed();
  if (pressed.has('m')) setMuted(!isMuted());
  if (screen === 'title' && (pressed.has('enter') || pressed.has(' ') || pressed.has('pointer'))) {
    startRun();
    return;
  }
  if (screen === 'play' && (pressed.has('p') || pressed.has('escape'))) {
    screen = 'paused';
    return;
  }
  if (screen === 'paused' && (pressed.has('p') || pressed.has('enter') || pressed.has('escape'))) {
    screen = 'play';
    return;
  }
  if ((screen === 'paused' || screen === 'debrief') && pressed.has('r')) {
    startRun();
    return;
  }
  if (screen === 'debrief' && pressed.has('enter')) startRun();
}

function frame(now) {
  requestAnimationFrame(frame);
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  const time = now / 1000;

  handleKeys();

  if (screen === 'play' && !shot) {
    accumulator += dt;
    const controls = input.sample();
    while (accumulator >= STEP) {
      stepSortie(sortie, controls, STEP);
      accumulator -= STEP;
    }
    finishIfStopped(sortie);
    drainEvents();
    updateCamera(camera, sortie, dt);
    updateAudio(sortie.throttle, sortie.speed, sortie.airborne);
    if ((sortie.stalled || sortie.fuel < 12) && sortie.airborne && time - lastWarnAt > 1.1) {
      warningBeep();
      lastWarnAt = time;
    }
    if (sortie.phase === PHASE_DONE || sortie.phase === PHASE_CRASHED) {
      screen = 'debrief';
      if (sortie.score > best) {
        best = sortie.score;
        localStorage.setItem('cloudpost-best', String(best));
      }
      updateAudio(0, 0, false);
    }
  } else if (screen === 'title' && !shot) {
    // Slow orbit of the strip behind the title panel.
    const a = time * 0.05;
    camera.x = Math.sin(a) * 320;
    camera.z = -60 + Math.cos(a) * 320;
    camera.y = 95 + Math.sin(time * 0.11) * 18;
    camera.heading = Math.atan2(-camera.x, -60 - camera.z);
    camera.pitch = -0.16;
    camera.roll = 0;
    sortie.heading = 0;
  }

  drawScene(ctx, w, h, sortie, camera, time);
  if (screen === 'play' || screen === 'paused') drawHud(ctx, w, h, sortie, time);
  if (screen === 'title') drawTitle(ctx, w, h, best);
  if (screen === 'paused') drawPaused(ctx, w, h);
  if (screen === 'debrief') {
    drawHud(ctx, w, h, sortie, time);
    drawDebrief(ctx, w, h, sortie, best);
  }
}
requestAnimationFrame(frame);
