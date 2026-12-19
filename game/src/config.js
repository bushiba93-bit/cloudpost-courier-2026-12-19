// Cloudpost Courier — shared constants for the flight model, course and scoring.

export const STEP = 1 / 120; // fixed physics step, seconds

export const PLANE = {
  maxSpeed: 92, // m/s, about 179 knots
  stallSpeed: 24, // m/s, about 47 knots
  rotateSpeed: 29, // m/s needed to lift off the runway
  maxPitch: 0.52, // radians of climb or descent the stick can ask for
  maxRoll: 1.05, // radians of bank
  thrust: 15.5, // m/s^2 at full throttle before drag
  drag: 0.00185, // quadratic drag coefficient
  fuelBurn: 0.5, // fuel units per second at full throttle
};

export const RUNWAY = {
  x: 0,
  zMin: -430,
  zMax: 430,
  halfWidth: 17,
  elevation: 0,
};

// The courier course: six rings over lake, fields and ridge, then home.
// Each ring faces the direction of travel (nx, nz is its normal).
export const RINGS = [
  { x: 0, y: 150, z: 1150, r: 54, nx: 0, nz: 1, name: 'North Gate' },
  { x: 720, y: 210, z: 1750, r: 52, nx: 0.55, nz: 0.84, name: 'Pine Ridge' },
  { x: 1450, y: 170, z: 950, r: 50, nx: 0.83, nz: -0.55, name: 'Lake Turn' },
  { x: 1250, y: 260, z: 60, r: 50, nx: -0.2, nz: -0.98, name: 'High Post' },
  { x: 420, y: 150, z: -720, r: 52, nx: -0.72, nz: -0.7, name: 'South Fields' },
  { x: -260, y: 120, z: -1250, r: 56, nx: -0.3, nz: 0.95, name: 'Homeward' },
];

export const SCORE = {
  ringBase: 400,
  ringCenter: 600, // extra for threading the middle
  landingSmooth: 900,
  landingFirm: 550,
  landingRough: 250,
  fuelLeft: 6, // per unit of fuel remaining
  hullLeft: 4, // per point of hull remaining
  parSeconds: 300,
};

export const COLORS = {
  skyTop: '#2e6fb8',
  skyMid: '#7db8e8',
  skyLow: '#dceefb',
  sun: '#fff3c4',
  hud: 'rgba(8, 24, 38, 0.55)',
  hudEdge: 'rgba(140, 220, 255, 0.35)',
  ink: '#eaf6ff',
  dim: '#a8c8de',
  gold: '#ffc94d',
  teal: '#3fe0c5',
  warn: '#ff6b57',
};
