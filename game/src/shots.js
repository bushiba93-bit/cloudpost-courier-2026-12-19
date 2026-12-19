// Deterministic screenshot scenes behind ?shot=cover|title|landing|debrief.
// Each one places the real sortie in a real moment of the run and lets the
// ordinary renderer draw it, so a shot is exactly what a player would see.
import { RINGS } from './config.js';
import { PHASE_DONE, PHASE_LAND, PHASE_RINGS, PHASE_TAKEOFF, createSortie } from './flight.js';
import { createCamera } from './render.js';

function airborne(s, { x, y, z, heading, speed = 58, pitch = 0.02, roll = 0 }) {
  Object.assign(s, {
    x, y, z, heading, speed, pitch, roll,
    throttle: 0.78, airborne: true, vspeed: Math.sin(pitch) * speed,
  });
  return s;
}

function settleCamera(cam, s) {
  cam.heading = s.heading;
  cam.pitch = s.pitch * 0.55 - 0.05;
  cam.roll = s.roll * 0.48;
  cam.x = s.x - Math.sin(s.heading) * 46;
  cam.z = s.z - Math.cos(s.heading) * 46;
  cam.y = s.y + 13;
}

/** Build the named scene; returns { sortie, camera, screen }. */
export function stageShot(name) {
  const s = createSortie();
  const cam = createCamera();

  if (name === 'title') {
    s.phase = PHASE_TAKEOFF;
    s.throttle = 0.35;
    s.speed = 9;
    settleCamera(cam, s);
    cam.y = 26;
    cam.pitch = -0.1;
    return { sortie: s, camera: cam, screen: 'title' };
  }

  if (name === 'landing') {
    // Short final over the south threshold, strip and tower ahead.
    s.phase = PHASE_LAND;
    s.ringIndex = RINGS.length;
    s.ringScores = [860, 790, 910, 840, 880, 930];
    s.score = 5210;
    s.fuel = 34;
    s.hull = 92;
    s.time = 264;
    airborne(s, { x: 14, y: 118, z: -980, heading: -0.03, speed: 39, pitch: -0.09, roll: 0.06 });
    s.throttle = 0.32;
    settleCamera(cam, s);
    return { sortie: s, camera: cam, screen: 'play' };
  }

  if (name === 'debrief') {
    s.phase = PHASE_DONE;
    s.ringIndex = RINGS.length;
    s.ringScores = [860, 790, 910, 840, 880, 930];
    s.score = 6840;
    s.fuel = 31;
    s.hull = 92;
    s.time = 278;
    s.landing = { quality: 'smooth', sink: 1.4, speed: 34, points: 900 };
    airborne(s, { x: 0, y: 3, z: 120, heading: 0, speed: 0, pitch: 0, roll: 0 });
    s.airborne = false;
    s.throttle = 0;
    settleCamera(cam, s);
    cam.y = 30;
    return { sortie: s, camera: cam, screen: 'debrief' };
  }

  // Cover: banked gently toward the Pine Ridge ring, lake off the wing.
  s.phase = PHASE_RINGS;
  s.ringIndex = 1;
  s.ringScores = [880];
  s.score = 880;
  s.fuel = 84;
  s.hull = 100;
  s.time = 58;
  const ring = RINGS[1];
  airborne(s, {
    x: ring.x - ring.nx * 400,
    y: ring.y + 18,
    z: ring.z - ring.nz * 400,
    heading: Math.atan2(ring.nx, ring.nz),
    speed: 61,
    pitch: -0.02,
    roll: 0.3,
  });
  s.message = 'Pine Ridge ahead — climb with the ridge wind.';
  s.messageUntil = 999;
  settleCamera(cam, s);
  return { sortie: s, camera: cam, screen: 'play' };
}
