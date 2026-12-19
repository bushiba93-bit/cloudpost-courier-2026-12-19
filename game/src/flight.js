// Flight model and sortie rules: take off, thread the six courier rings,
// then bring the little mail plane home and land it on the strip.
import { PLANE, RINGS, RUNWAY, SCORE, STEP } from './config.js';
import { groundHeight, onRunway, terrainHeight } from './world.js';

export const PHASE_TAKEOFF = 'takeoff';
export const PHASE_RINGS = 'rings';
export const PHASE_LAND = 'land';
export const PHASE_DONE = 'done';
export const PHASE_CRASHED = 'crashed';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createSortie() {
  return {
    // Position and attitude. Heading 0 is north (+z), growing clockwise.
    x: RUNWAY.x, y: 2.2, z: RUNWAY.zMin + 90,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, vspeed: 0, throttle: 0,
    airborne: false, stalled: false, buffet: 0,
    phase: PHASE_TAKEOFF,
    ringIndex: 0, ringScores: [], lastRingAt: -9,
    fuel: 100, hull: 100, time: 0, score: 0,
    message: '', messageUntil: 0,
    landing: null, // { quality, sink, speed } once down for good
    events: [], // drained by the shell each frame: ring, warn, thud, ...
  };
}

function say(s, text, seconds = 3.2) {
  s.message = text;
  s.messageUntil = s.time + seconds;
}

function award(s, points) {
  s.score += Math.round(points);
}

/** Advance the sortie one fixed step. `input` is { pitch, roll, throttleDelta, brake }. */
export function stepSortie(s, input, dt = STEP) {
  if (s.phase === PHASE_DONE || s.phase === PHASE_CRASHED) return;
  s.time += dt;

  // --- Controls -------------------------------------------------------------
  s.throttle = clamp(s.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (s.fuel <= 0) s.throttle = 0;
  const rollTarget = input.roll * PLANE.maxRoll;
  s.roll += clamp(rollTarget - s.roll, -2.4 * dt, 2.4 * dt);

  const canRotate = !s.airborne && s.speed > PLANE.rotateSpeed;
  const pitchTarget = (!s.airborne && !canRotate)
    ? 0
    : clamp(input.pitch, -1, 1) * PLANE.maxPitch * (s.airborne ? 1 : 0.45);
  const pitchRate = s.airborne ? 1.15 : 0.8;
  s.pitch += clamp(pitchTarget - s.pitch, -pitchRate * dt, pitchRate * dt);

  // --- Speed: thrust against drag, gravity along the flight path ------------
  const engine = s.fuel > 0 ? s.throttle : 0;
  let accel = engine * PLANE.thrust - PLANE.drag * s.speed * s.speed
    - Math.sin(s.pitch) * 9.81 * 0.82;
  if (!s.airborne) accel -= 0.55 + (input.brake ? 7.5 : 0); // rolling resistance, brakes
  if (s.airborne && Math.abs(s.roll) > 0.5) accel -= (Math.abs(s.roll) - 0.5) * 2.2; // turn drag
  s.speed = clamp(s.speed + accel * dt, 0, PLANE.maxSpeed + 18);
  if (s.fuel > 0) s.fuel = Math.max(0, s.fuel - engine * PLANE.fuelBurn * dt);

  // --- Turning: banked lift swings the nose around --------------------------
  if (s.airborne && s.speed > 8) {
    const turn = Math.tan(clamp(s.roll, -1.2, 1.2)) * 9.81 / Math.max(22, s.speed * 0.92);
    s.heading = (s.heading + turn * dt) % (Math.PI * 2);
  } else if (!s.airborne && s.speed > 2) {
    s.heading += input.roll * 0.22 * dt * Math.min(1, s.speed / 18); // nose-wheel steering
  }

  // --- Vertical: pitch flies the plane, too slow and it mushes down ---------
  s.stalled = s.airborne && s.speed < PLANE.stallSpeed;
  let targetV = Math.sin(s.pitch) * s.speed;
  if (s.stalled) {
    targetV -= (PLANE.stallSpeed - s.speed) * 0.85 + 3.5;
    s.pitch += clamp(-0.32 - s.pitch, -0.7 * dt, 0.7 * dt); // nose drops
    s.buffet = Math.min(1, s.buffet + dt * 3);
  } else {
    s.buffet = Math.max(0, s.buffet - dt * 2);
  }
  // Ground effect: the wing floats a little in the last metres.
  if (s.airborne && targetV < 0 && s.y - groundHeight(s.x, s.z) < 18) targetV *= 0.55;
  // On the roll, rotation only starts lifting once the nose is up at speed.
  if (!s.airborne) targetV = canRotate && s.pitch > 0.08 ? Math.sin(s.pitch) * s.speed : 0;
  s.vspeed += clamp(targetV - s.vspeed, -14 * dt, 14 * dt);

  // --- Move -----------------------------------------------------------------
  const prev = { x: s.x, y: s.y, z: s.z };
  const groundSpeed = Math.cos(s.pitch) * s.speed;
  s.x += Math.sin(s.heading) * groundSpeed * dt;
  s.z += Math.cos(s.heading) * groundSpeed * dt;
  s.y += s.vspeed * dt;

  const ground = groundHeight(s.x, s.z) + 2.2; // wheel height
  if (!s.airborne && s.y > ground + 1.5 && s.vspeed > 0.4) {
    s.airborne = true;
    if (s.phase === PHASE_TAKEOFF) {
      s.phase = PHASE_RINGS;
      say(s, 'Airborne. Thread the gold rings, courier.');
      s.events.push({ type: 'liftoff' });
    }
  }

  if (s.y <= ground) {
    s.y = ground;
    if (s.airborne && s.vspeed < -0.05) touchDown(s, ground);
    else if (s.airborne && s.speed < PLANE.rotateSpeed * 0.9) {
      touchDown(s, ground); // settled back onto the wheels
    } else if (!s.airborne && s.vspeed < 0) s.vspeed = 0;
  }

  // Soft valley wall: nudge the pilot back rather than ending the flight.
  const dist = Math.hypot(s.x, s.z);
  if (dist > 3400 && s.airborne) {
    const home = Math.atan2(-s.x, -s.z);
    let diff = home - s.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    s.heading += clamp(diff, -0.35 * dt, 0.35 * dt);
    if (s.time > s.messageUntil) say(s, 'The ridge winds push you back to the valley.', 2.4);
  }

  if (s.phase === PHASE_RINGS) checkRing(s, prev);
}

function checkRing(s, prev) {
  const ring = RINGS[s.ringIndex];
  if (!ring) return;
  const side = (p) => (p.x - ring.x) * ring.nx + (p.z - ring.z) * ring.nz;
  const before = side(prev);
  const after = side(s);
  if (before === 0 || Math.sign(before) === Math.sign(after)) return;
  // Where the flight path pierced the ring's plane.
  const t = before / (before - after);
  const px = prev.x + (s.x - prev.x) * t;
  const py = prev.y + (s.y - prev.y) * t;
  const pz = prev.z + (s.z - prev.z) * t;
  // Distance from the ring centre within its plane.
  const along = (px - ring.x) * ring.nx + (pz - ring.z) * ring.nz;
  const off = Math.hypot(px - ring.x - ring.nx * along, py - ring.y, pz - ring.z - ring.nz * along);
  if (off > ring.r) return; // flew past the hoop, not through it

  const centred = 1 - off / ring.r;
  const points = SCORE.ringBase + SCORE.ringCenter * centred * centred;
  s.ringScores.push(Math.round(points));
  award(s, points);
  s.lastRingAt = s.time;
  s.ringIndex += 1;
  s.events.push({ type: 'ring', centred, index: s.ringIndex });
  if (s.ringIndex >= RINGS.length) {
    s.phase = PHASE_LAND;
    say(s, 'All rings threaded. Bring her home to the strip.', 4.5);
  } else {
    say(s, `${ring.name} threaded. ${RINGS.length - s.ringIndex} to go.`, 2.6);
  }
}

function touchDown(s, ground) {
  const sink = -s.vspeed;
  const aligned = Math.abs(Math.sin(s.heading)) < 0.34; // roughly along the strip
  const onStrip = onRunway(s.x, s.z);
  const banked = Math.abs(s.roll) > 0.42;
  s.airborne = false;
  s.pitch = Math.min(s.pitch, 0.06);
  s.events.push({ type: 'thud', sink });

  if (sink > 7.5 || s.speed > 68 || (banked && sink > 4.5)) {
    s.hull = 0;
    s.phase = PHASE_CRASHED;
    s.landing = { quality: 'crashed', sink, speed: s.speed };
    s.events.push({ type: 'crash' });
    return;
  }

  if (sink > 4.2 || banked) {
    s.hull = Math.max(0, s.hull - (sink > 4.2 ? 34 : 18));
    say(s, 'Heavy arrival — the airframe groans.', 3);
    s.events.push({ type: 'damage' });
  } else if (sink > 2.2) {
    s.hull = Math.max(0, s.hull - 8);
  }

  // A touchdown during the ring phase is just a bounce back into the air
  // unless the pilot rolls to a stop; the sortie ends on a full stop.
  s.landing = {
    quality: onStrip && aligned
      ? (sink <= 2.2 ? 'smooth' : sink <= 4.2 ? 'firm' : 'rough')
      : 'offfield',
    sink,
    speed: s.speed,
    onStrip,
    aligned,
  };
  s.vspeed = 0;
  if (s.phase === PHASE_TAKEOFF) s.phase = PHASE_RINGS;
}

/** Called by the shell when a landed plane has rolled to a stop. */
export function finishIfStopped(s) {
  if (s.airborne || s.speed > 0.6 || !s.landing) return false;
  if (s.phase === PHASE_DONE || s.phase === PHASE_CRASHED) return false;
  if (s.ringIndex < RINGS.length && s.fuel > 2) {
    // Stopped early with fuel aboard: let the pilot take off again.
    s.landing = null;
    say(s, 'Throttle up and take off again when ready.', 3.5);
    return false;
  }
  s.phase = PHASE_DONE;
  const q = s.landing.quality;
  const landingPoints = q === 'smooth' ? SCORE.landingSmooth
    : q === 'firm' ? SCORE.landingFirm
      : q === 'rough' ? SCORE.landingRough : 120;
  award(s, landingPoints);
  award(s, s.fuel * SCORE.fuelLeft + s.hull * SCORE.hullLeft);
  const underPar = Math.max(0, SCORE.parSeconds - s.time);
  award(s, underPar * 2);
  s.landing.points = landingPoints;
  s.events.push({ type: 'done' });
  return true;
}

export function altitudeAgl(s) {
  return s.y - terrainHeight(s.x, s.z);
}

export function grade(score) {
  if (score >= 6200) return 'S — Postmaster of the valley';
  if (score >= 5200) return 'A — First-class courier';
  if (score >= 4200) return 'B — Reliable mail run';
  if (score >= 3000) return 'C — Delivered, eventually';
  return 'D — The post arrived. Mostly.';
}
