// The valley: a deterministic heightfield with a lake, patchwork fields,
// pine woods, a ridge to the east and one grass-strip runway at its heart.
import { RUNWAY } from './config.js';

// Small seeded hash so the valley is the same on every visit.
function hash(ix, iz) {
  let n = Math.imul(ix, 0x9e3779b1) ^ Math.imul(iz, 0x85ebca6b);
  n ^= n >>> 15;
  n = Math.imul(n, 0x2c1b3c6d);
  n ^= n >>> 12;
  n = Math.imul(n, 0x297a2d39);
  n ^= n >>> 15;
  return (n >>> 0) / 4294967295;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

// Value noise at a given cell size, bilinearly smoothed.
function noise(x, z, cell) {
  const ix = Math.floor(x / cell);
  const iz = Math.floor(z / cell);
  const fx = smooth(x / cell - ix);
  const fz = smooth(z / cell - iz);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

export const LAKE = { x: 1650, z: 1250, rx: 620, rz: 430, level: -4 };

function lakeFactor(x, z) {
  const dx = (x - LAKE.x) / LAKE.rx;
  const dz = (z - LAKE.z) / LAKE.rz;
  const d = dx * dx + dz * dz;
  return d >= 1.44 ? 0 : smooth(Math.min(1, Math.max(0, (1.2 - Math.sqrt(d)) / 0.45)));
}

/** Terrain height in metres at (x, z). Flat at the strip, rising to a rim. */
export function terrainHeight(x, z) {
  const dist = Math.hypot(x, z);
  let h = noise(x, z, 900) * 130 + noise(x + 5000, z - 3000, 340) * 46 + noise(x - 2000, z + 7000, 130) * 12 - 16;
  // Eastern ridge the course climbs over.
  h += Math.max(0, (x - 900) / 1600) ** 2 * 210 * (0.55 + noise(z, x, 700));
  // Rim of mountains closing the valley.
  const rim = Math.max(0, (dist - 2750) / 1500);
  h += rim * rim * 400 * (0.6 + noise(x * 0.5, z * 0.5, 800) * 0.8);
  // Lake basin.
  const lf = lakeFactor(x, z);
  if (lf > 0) h = h * (1 - lf) + (LAKE.level - 9) * lf;
  // Flatten around the airfield so the strip sits in a calm bowl.
  const field = Math.hypot(x / 680, z / 1320);
  const flat = smooth(Math.min(1, Math.max(0, (field - 0.55) / 0.75)));
  h = h * flat + RUNWAY.elevation * (1 - flat) + noise(x, z, 260) * 3 * (1 - flat);
  return h;
}

export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth && z >= RUNWAY.zMin && z <= RUNWAY.zMax;
}

/** Ground height the wheels meet: the strip itself, else the terrain. */
export function groundHeight(x, z) {
  return onRunway(x, z) ? RUNWAY.elevation : terrainHeight(x, z);
}

// --- Scenery, placed once with the same seeded hash -------------------------

function scatter(count, place) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const item = place(i);
    if (item) out.push(item);
  }
  return out;
}

export const TREES = scatter(3600, (i) => {
  const x = (hash(i, 11) - 0.5) * 5600;
  const z = (hash(i, 23) - 0.5) * 5600;
  const y = terrainHeight(x, z);
  if (y < 2 || y > 280 || onRunway(x, z)) return null;
  if (Math.abs(x) < 190 && Math.abs(z) < 640) return null; // keep the strip clear
  if (noise(x, z, 520) < 0.33) return null; // woods grow in stands
  return { x, y, z, s: 0.75 + hash(i, 37) * 0.9, tone: hash(i, 41) };
});

export const ROCKS = scatter(140, (i) => {
  const x = (hash(i, 53) - 0.5) * 6000;
  const z = (hash(i, 59) - 0.5) * 6000;
  const y = terrainHeight(x, z);
  if (y < 40) return null;
  return { x, y, z, s: 0.6 + hash(i, 61) * 1.6, tone: hash(i, 67) };
});

// Hangars, a small tower and fuel drums beside the strip.
export const BUILDINGS = [
  { x: -95, z: -180, w: 46, d: 34, h: 15, roof: '#b5543c', wall: '#e8ddcb' },
  { x: -105, z: -95, w: 38, d: 30, h: 12, roof: '#7a8b99', wall: '#ded5c2' },
  { x: 88, z: 60, w: 30, d: 24, h: 10, roof: '#b5543c', wall: '#e8ddcb' },
  { x: 96, z: -40, w: 16, d: 16, h: 30, roof: '#44586b', wall: '#cfd8de', tower: true },
  { x: -80, z: 210, w: 34, d: 26, h: 11, roof: '#5d7d5a', wall: '#e2d8c4' },
];

export const CLOUDS = scatter(46, (i) => ({
  x: (hash(i, 71) - 0.5) * 7000,
  y: 430 + hash(i, 73) * 260,
  z: (hash(i, 79) - 0.5) * 7000,
  s: 90 + hash(i, 83) * 190,
  puff: 3 + Math.floor(hash(i, 89) * 3),
}));

/** Field colour for a terrain cell, by height, slope and patchwork. */
export function groundColor(x, z, h, slope) {
  if (h < LAKE.level + 1.5 && lakeFactor(x, z) > 0.25) return '#c9b183'; // shore sand
  if (slope > 0.66) return h > 460 ? '#eef3f7' : '#8b8d90'; // rock and snow
  if (h > 440) return '#dfe9ef';
  if (h > 170) return '#7d8f6d';
  // Patchwork fields on the valley floor.
  const cell = hash(Math.floor(x / 300), Math.floor(z / 300));
  if (h < 78 && Math.hypot(x, z) < 2150) {
    if (cell < 0.3) return '#79a84e';
    if (cell < 0.52) return '#a9bd57';
    if (cell < 0.68) return '#d9b95c';
    if (cell < 0.84) return '#5d9450';
    return '#8fae4a';
  }
  return noise(x, z, 520) > 0.40 ? '#4e7d46' : '#6f9a52';
}
