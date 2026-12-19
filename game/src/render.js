// Chase-camera renderer: a software-projected valley of patchwork fields,
// lake, pine woods and ridge, with the mail plane drawn large in frame.
import { COLORS, RINGS, RUNWAY } from './config.js';
import { BUILDINGS, CLOUDS, LAKE, ROCKS, TREES, groundColor, groundHeight, terrainHeight } from './world.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function createCamera() {
  return { heading: 0, pitch: -0.06, x: 0, y: 30, z: -480, roll: 0 };
}

/** Ease the camera in behind the plane; it never fights the pilot. */
export function updateCamera(cam, s, dt) {
  let diff = s.heading - cam.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  cam.heading += diff * Math.min(1, dt * 2.6);
  const targetPitch = clamp(s.pitch * 0.55 - 0.05, -0.4, 0.32);
  cam.pitch += (targetPitch - cam.pitch) * Math.min(1, dt * 2.2);
  cam.roll += (s.roll * 0.48 - cam.roll) * Math.min(1, dt * 3);
  const back = s.airborne ? 46 : 40;
  const lift = s.airborne ? 13 : 10;
  const tx = s.x - Math.sin(cam.heading) * back;
  const tz = s.z - Math.cos(cam.heading) * back;
  const ty = Math.max(s.y + lift, groundHeight(tx, tz) + 7);
  const k = Math.min(1, dt * 5);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  cam.z += (tz - cam.z) * k;
}

function basis(cam) {
  const cp = Math.cos(cam.pitch);
  const fwd = [Math.sin(cam.heading) * cp, Math.sin(cam.pitch), Math.cos(cam.heading) * cp];
  let right = [Math.cos(cam.heading), 0, -Math.sin(cam.heading)];
  let up = [
    fwd[1] * right[2] - fwd[2] * right[1],
    fwd[2] * right[0] - fwd[0] * right[2],
    fwd[0] * right[1] - fwd[1] * right[0],
  ];
  const cr = Math.cos(cam.roll);
  const sr = Math.sin(cam.roll);
  const r2 = right.map((v, i) => v * cr + up[i] * sr);
  const u2 = up.map((v, i) => v * cr - right[i] * sr);
  right = r2;
  up = u2;
  return { fwd, right, up };
}

const rgbCache = new Map();
function rgb(hex) {
  if (!rgbCache.has(hex)) {
    rgbCache.set(hex, [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  }
  return rgbCache.get(hex);
}
const FOG = rgb('#aecfe6');
function shade(hex, light, dist) {
  const c = rgb(hex);
  const fog = clamp((dist - 1300) / 2800, 0, 0.58);
  const r = Math.round(lerp(c[0] * light, FOG[0], fog));
  const g = Math.round(lerp(c[1] * light, FOG[1], fog));
  const b = Math.round(lerp(c[2] * light, FOG[2], fog));
  return `rgb(${r},${g},${b})`;
}

export function drawScene(ctx, w, h, s, cam, time) {
  const focal = h * 0.92;
  const { fwd, right, up } = basis(cam);
  const shake = s.buffet * 5;
  const ox = w / 2 + (shake ? (Math.random() - 0.5) * shake : 0);
  const oy = h * 0.52 + (shake ? (Math.random() - 0.5) * shake : 0);

  const project = (x, y, z) => {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    const cz = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
    if (cz < 2) return null;
    const cx = dx * right[0] + dy * right[1] + dz * right[2];
    const cy = dx * up[0] + dy * up[1] + dz * up[2];
    return { x: ox + (cx / cz) * focal, y: oy - (cy / cz) * focal, z: cz, scale: focal / cz };
  };

  drawSky(ctx, w, h, cam, project, time);
  drawTerrain(ctx, s, cam, project);
  drawLake(ctx, project, time);
  drawRunway(ctx, project, time);
  drawObjects(ctx, w, h, s, cam, project, time);
  drawShadow(ctx, s, project);
  drawPlane(ctx, w, h, s, cam, project, time);
  return project;
}

function drawSky(ctx, w, h, cam, project, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, COLORS.skyTop);
  grad.addColorStop(0.45, COLORS.skyMid);
  grad.addColorStop(0.72, COLORS.skyLow);
  grad.addColorStop(1, '#eef6ee');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Sun, fixed over the western ridge.
  const sun = project(cam.x - 5200, cam.y + 2600, cam.z + 3800);
  if (sun) {
    const glow = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, h * 0.42);
    glow.addColorStop(0, 'rgba(255,244,200,0.95)');
    glow.addColorStop(0.12, 'rgba(255,238,180,0.55)');
    glow.addColorStop(1, 'rgba(255,238,180,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = COLORS.sun;
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, h * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }
  void time;
}

function drawTerrain(ctx, s, cam, project) {
  const cell = 115;
  const radius = 27;
  const cx = Math.round(cam.x / cell);
  const cz = Math.round(cam.z / cell);
  const heights = [];
  for (let j = -radius; j <= radius + 1; j += 1) {
    const row = [];
    for (let i = -radius; i <= radius + 1; i += 1) {
      row.push(terrainHeight((cx + i) * cell, (cz + j) * cell));
    }
    heights.push(row);
  }
  const quads = [];
  for (let j = 0; j < radius * 2; j += 1) {
    for (let i = 0; i < radius * 2; i += 1) {
      const gx = cx - radius + i;
      const gz = cz - radius + j;
      const wx = gx * cell + cell / 2;
      const wz = gz * cell + cell / 2;
      const dist = Math.hypot(wx - cam.x, wz - cam.z);
      if (dist > 3300) continue;
      const h00 = heights[j][i];
      const h10 = heights[j][i + 1];
      const h01 = heights[j + 1][i];
      const h11 = heights[j + 1][i + 1];
      const midH = (h00 + h10 + h01 + h11) / 4;
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / cell;
      quads.push({ gx, gz, h00, h10, h01, h11, midH, slope, dist, wx, wz });
    }
  }
  quads.sort((a, b) => b.dist - a.dist);
  for (const q of quads) {
    const x0 = q.gx * cell;
    const z0 = q.gz * cell;
    const pts = [
      project(x0, q.h00, z0),
      project(x0 + cell, q.h10, z0),
      project(x0 + cell, q.h11, z0 + cell),
      project(x0, q.h01, z0 + cell),
    ];
    if (pts.some((p) => !p)) continue;
    // Simple sun shading from the east-west tilt.
    const light = clamp(1 + ((q.h00 + q.h01) - (q.h10 + q.h11)) / cell * 0.55, 0.68, 1.18);
    ctx.fillStyle = shade(groundColor(q.wx, q.wz, q.midH, q.slope), light, q.dist);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < 4; k += 1) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.closePath();
    ctx.fill();
  }
  void s;
}

function poly(ctx, pts, fill) {
  if (pts.some((p) => !p)) return false;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let k = 1; k < pts.length; k += 1) ctx.lineTo(pts[k].x, pts[k].y);
  ctx.closePath();
  ctx.fill();
  return true;
}

function drawLake(ctx, project, time) {
  const pts = [];
  for (let i = 0; i < 36; i += 1) {
    const a = (i / 36) * Math.PI * 2;
    pts.push(project(LAKE.x + Math.cos(a) * LAKE.rx * 0.96, LAKE.level, LAKE.z + Math.sin(a) * LAKE.rz * 0.96));
  }
  if (pts.every(Boolean)) {
    const top = Math.min(...pts.map((p) => p.y));
    const bottom = Math.max(...pts.map((p) => p.y));
    const grad = ctx.createLinearGradient(0, top, 0, bottom);
    grad.addColorStop(0, '#7fc4e8');
    grad.addColorStop(1, '#3d84b8');
    poly(ctx, pts, grad);
    // Sun glitter: a few drifting sparkle strokes.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 14; i += 1) {
      const a = i * 2.399 + Math.sin(time * 0.4 + i) * 0.05;
      const rr = 0.25 + ((i * 37) % 60) / 100;
      const p = project(LAKE.x + Math.cos(a) * LAKE.rx * rr, LAKE.level + 0.4, LAKE.z + Math.sin(a) * LAKE.rz * rr);
      if (p) {
        ctx.beginPath();
        ctx.moveTo(p.x - 9 * p.scale * 0.02 * 40, p.y);
        ctx.lineTo(p.x + 9 * p.scale * 0.02 * 40, p.y);
        ctx.stroke();
      }
    }
  }
}

function drawRunway(ctx, project, time) {
  const hw = RUNWAY.halfWidth;
  const y = RUNWAY.elevation + 0.25;
  // Apron and strip.
  poly(ctx, [
    project(-hw - 26, y - 0.1, RUNWAY.zMin - 30), project(hw + 26, y - 0.1, RUNWAY.zMin - 30),
    project(hw + 26, y - 0.1, RUNWAY.zMax + 30), project(-hw - 26, y - 0.1, RUNWAY.zMax + 30),
  ], '#9aa78f');
  poly(ctx, [
    project(-hw, y, RUNWAY.zMin), project(hw, y, RUNWAY.zMin),
    project(hw, y, RUNWAY.zMax), project(-hw, y, RUNWAY.zMax),
  ], '#3c434c');

  // Centreline dashes and threshold bars.
  ctx.fillStyle = 'rgba(240,246,250,0.92)';
  for (let z = RUNWAY.zMin + 26; z < RUNWAY.zMax - 20; z += 46) {
    poly(ctx, [
      project(-1.1, y + 0.05, z), project(1.1, y + 0.05, z),
      project(1.1, y + 0.05, z + 22), project(-1.1, y + 0.05, z + 22),
    ], 'rgba(240,246,250,0.92)');
  }
  for (const end of [RUNWAY.zMin + 8, RUNWAY.zMax - 8]) {
    for (let i = -3; i <= 3; i += 1) {
      if (i === 0) continue;
      const x = i * 4.4;
      poly(ctx, [
        project(x - 1.4, y + 0.05, end - 7), project(x + 1.4, y + 0.05, end - 7),
        project(x + 1.4, y + 0.05, end + 7), project(x - 1.4, y + 0.05, end + 7),
      ], 'rgba(240,246,250,0.95)');
    }
  }
  // Edge lights, gently pulsing.
  const pulse = 0.65 + Math.sin(time * 2.4) * 0.35;
  for (let z = RUNWAY.zMin; z <= RUNWAY.zMax; z += 64) {
    for (const side of [-1, 1]) {
      const p = project(side * (hw + 3), y + 1.1, z);
      if (!p) continue;
      ctx.fillStyle = `rgba(255,214,120,${pulse})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(p.scale * 0.55, 1.2, 4.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawObjects(ctx, w, h, s, cam, project, time) {
  const items = [];
  const near = (x, z, max) => Math.hypot(x - cam.x, z - cam.z) < max;
  for (const t of TREES) if (near(t.x, t.z, 1900)) items.push({ d: Math.hypot(t.x - cam.x, t.z - cam.z), kind: 'tree', o: t });
  for (const r of ROCKS) if (near(r.x, r.z, 2200)) items.push({ d: Math.hypot(r.x - cam.x, r.z - cam.z), kind: 'rock', o: r });
  for (const b of BUILDINGS) items.push({ d: Math.hypot(b.x - cam.x, b.z - cam.z), kind: 'building', o: b });
  RINGS.forEach((ring, i) => items.push({ d: Math.hypot(ring.x - cam.x, ring.z - cam.z), kind: 'ring', o: ring, index: i }));
  for (const c of CLOUDS) if (near(c.x, c.z, 5200)) items.push({ d: Math.hypot(c.x - cam.x, c.z - cam.z), kind: 'cloud', o: c });
  items.sort((a, b) => b.d - a.d);

  for (const item of items) {
    if (item.kind === 'tree') drawTree(ctx, project, item.o);
    else if (item.kind === 'rock') drawRock(ctx, project, item.o);
    else if (item.kind === 'building') drawBuilding(ctx, project, item.o);
    else if (item.kind === 'cloud') drawCloud(ctx, project, item.o, time);
    else drawRing(ctx, project, item.o, item.index, s, time);
  }
  void w; void h;
}

function drawTree(ctx, project, t) {
  const base = project(t.x, t.y, t.z);
  if (!base) return;
  const height = 21 * t.s * base.scale;
  if (height < 3) return;
  const width = height * 0.34;
  const greens = ['#2e5d3a', '#356b40', '#2a5436', '#3d7547'];
  ctx.fillStyle = greens[Math.floor(t.tone * greens.length) % greens.length];
  for (let tier = 0; tier < 3; tier += 1) {
    const ty = base.y - height * (0.28 + tier * 0.26);
    const tw = width * (1 - tier * 0.26);
    ctx.beginPath();
    ctx.moveTo(base.x - tw, ty);
    ctx.lineTo(base.x + tw, ty);
    ctx.lineTo(base.x, ty - height * 0.42);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#5a4230';
  ctx.fillRect(base.x - Math.max(1, width * 0.07), base.y - height * 0.3, Math.max(2, width * 0.14), height * 0.3);
}

function drawRock(ctx, project, r) {
  const base = project(r.x, r.y, r.z);
  if (!base) return;
  const size = 9 * r.s * base.scale;
  if (size < 2.5) return;
  ctx.fillStyle = r.tone > 0.5 ? '#7e8288' : '#6d7278';
  ctx.beginPath();
  ctx.moveTo(base.x - size, base.y);
  ctx.lineTo(base.x - size * 0.35, base.y - size * 0.85);
  ctx.lineTo(base.x + size * 0.4, base.y - size * 0.6);
  ctx.lineTo(base.x + size, base.y);
  ctx.closePath();
  ctx.fill();
}

function drawBuilding(ctx, project, b) {
  const y0 = groundHeight(b.x, b.z);
  const hw = b.w / 2;
  const hd = b.d / 2;
  const c = [
    [b.x - hw, b.z - hd], [b.x + hw, b.z - hd], [b.x + hw, b.z + hd], [b.x - hw, b.z + hd],
  ];
  const bottom = c.map(([x, z]) => project(x, y0, z));
  const top = c.map(([x, z]) => project(x, y0 + b.h, z));
  if (bottom.some((p) => !p) || top.some((p) => !p)) return;
  const faces = [0, 1, 2, 3].map((i) => {
    const j = (i + 1) % 4;
    return { pts: [bottom[i], bottom[j], top[j], top[i]], z: (bottom[i].z + bottom[j].z) / 2, i };
  }).sort((a, b2) => b2.z - a.z);
  for (const f of faces) poly(ctx, f.pts, f.i % 2 ? shade(b.wall, 0.82, f.z) : shade(b.wall, 1, f.z));
  // Pitched roof along the long axis.
  const ridgeY = y0 + b.h + (b.tower ? 3 : 6);
  const r0 = project(b.x, ridgeY, b.z - hd);
  const r1 = project(b.x, ridgeY, b.z + hd);
  if (r0 && r1) {
    poly(ctx, [top[0], r0, r1, top[3]], shade(b.roof, 0.9, top[0].z));
    poly(ctx, [top[1], top[2], r1, r0], shade(b.roof, 1.08, top[1].z));
  }
  if (b.tower) {
    // Lit cab windows.
    const cab = project(b.x, y0 + b.h - 3, b.z);
    if (cab) {
      ctx.fillStyle = 'rgba(255,224,150,0.95)';
      const s2 = clamp(cab.scale * 4.5, 2, 16);
      ctx.fillRect(cab.x - s2, cab.y - s2 * 0.4, s2 * 2, s2 * 0.8);
    }
  }
}

function drawCloud(ctx, project, c, time) {
  const drift = Math.sin(time * 0.01 + c.x * 0.001) * 30;
  const base = project(c.x + drift, c.y, c.z);
  if (!base) return;
  const size = c.s * base.scale;
  if (size < 8) return;
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  for (let i = 0; i < c.puff; i += 1) {
    const px = base.x + (i - (c.puff - 1) / 2) * size * 0.52;
    const py = base.y + Math.sin(i * 2.1 + c.z) * size * 0.08;
    ctx.beginPath();
    ctx.ellipse(px, py, size * (0.42 - Math.abs(i - (c.puff - 1) / 2) * 0.07), size * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(190,214,235,0.5)';
  ctx.beginPath();
  ctx.ellipse(base.x, base.y + size * 0.13, size * 0.78, size * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawRing(ctx, project, ring, index, s, time) {
  const state = index < s.ringIndex ? 'done' : index === s.ringIndex && s.phase !== 'land' ? 'next' : 'later';
  // Basis across the hoop: horizontal perpendicular plus world up.
  const ux = ring.nz;
  const uz = -ring.nx;
  const pts = [];
  for (let i = 0; i <= 44; i += 1) {
    const a = (i / 44) * Math.PI * 2;
    const px = ring.x + ux * Math.cos(a) * ring.r;
    const pz = ring.z + uz * Math.cos(a) * ring.r;
    const py = ring.y + Math.sin(a) * ring.r;
    pts.push(project(px, py, pz));
  }
  if (pts.some((p) => !p)) return;
  const centre = project(ring.x, ring.y, ring.z);
  if (!centre) return;

  if (state === 'next') {
    // A soft beacon pillar so the target reads from across the valley.
    const top = project(ring.x, ring.y + 260, ring.z);
    const bottom = project(ring.x, groundHeight(ring.x, ring.z), ring.z);
    if (top && bottom) {
      const grad = ctx.createLinearGradient(0, top.y, 0, bottom.y);
      grad.addColorStop(0, 'rgba(255,201,77,0)');
      grad.addColorStop(0.5, 'rgba(255,201,77,0.20)');
      grad.addColorStop(1, 'rgba(255,201,77,0.05)');
      ctx.fillStyle = grad;
      const bw = clamp(centre.scale * 7, 3, 46);
      ctx.fillRect(centre.x - bw / 2, top.y, bw, bottom.y - top.y);
    }
  }

  const pulse = state === 'next' ? 1 + Math.sin(time * 3.2) * 0.035 : 1;
  ctx.save();
  ctx.translate(centre.x, centre.y);
  ctx.scale(pulse, pulse);
  ctx.translate(-centre.x, -centre.y);
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = state === 'next' ? 'rgba(255,201,77,0.10)' : state === 'done' ? 'rgba(90,220,150,0.06)' : 'rgba(63,224,197,0.05)';
  ctx.fill();
  ctx.lineWidth = clamp(centre.scale * 2.6, 2, 15);
  ctx.strokeStyle = state === 'next' ? COLORS.gold : state === 'done' ? 'rgba(110,230,160,0.75)' : 'rgba(63,224,197,0.65)';
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = state === 'next' ? 22 : 8;
  ctx.stroke();
  ctx.restore();

  // Chevrons on the next hoop point the way through.
  if (state === 'next' && centre.scale > 0.55) {
    ctx.fillStyle = COLORS.gold;
    const r = ring.r * centre.scale;
    for (const side of [-1, 1]) {
      const x = centre.x + side * r * 0.98;
      ctx.beginPath();
      ctx.moveTo(x, centre.y - 9);
      ctx.lineTo(x + side * 13, centre.y);
      ctx.lineTo(x, centre.y + 9);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawShadow(ctx, s, project) {
  const ground = groundHeight(s.x, s.z);
  const height = s.y - ground;
  if (height > 320) return;
  const p = project(s.x + height * 0.22, ground + 0.4, s.z - height * 0.1);
  if (!p) return;
  const size = clamp(13 * p.scale, 4, 90) * (1 + height / 260);
  ctx.fillStyle = `rgba(20,40,30,${clamp(0.34 - height / 900, 0.05, 0.34)})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, size, size * 0.3, -s.roll * 0.4, 0, Math.PI * 2);
  ctx.fill();
}

// Exhaust puffs, kept between frames.
const puffs = [];
function drawPlane(ctx, w, h, s, cam, project, time) {
  const p = project(s.x, s.y, s.z);
  if (!p) return;
  const u = clamp(h * 0.00105, 0.55, 1.35); // plane size unit
  const bank = s.roll - cam.roll;

  if (s.throttle > 0.25 && Math.random() < 0.5) {
    puffs.push({ x: p.x + (Math.random() - 0.5) * 30 * u, y: p.y + 26 * u, r: 4 * u, life: 1 });
  }
  for (let i = puffs.length - 1; i >= 0; i -= 1) {
    const puff = puffs[i];
    puff.life -= 0.03;
    puff.y += 1.6;
    puff.r += 0.55 * u;
    if (puff.life <= 0) puffs.splice(i, 1);
    else {
      ctx.fillStyle = `rgba(240,244,246,${puff.life * 0.16})`;
      ctx.beginPath();
      ctx.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.save();
  ctx.translate(p.x, p.y + clamp((cam.pitch - s.pitch) * 60, -26, 26) * u);
  ctx.rotate(bank);
  ctx.scale(u, u);

  const body = ctx.createLinearGradient(0, -46, 0, 52);
  body.addColorStop(0, '#f4f7f9');
  body.addColorStop(0.55, '#cfdde6');
  body.addColorStop(1, '#93a9ba');
  const accent = '#d95436';
  const accentDark = '#b23e24';

  // Main wing with dihedral, ailerons following the stick.
  const wingY = 6;
  for (const side of [-1, 1]) {
    const tipX = side * 168;
    const tipY = wingY - 17;
    const grad = ctx.createLinearGradient(0, wingY - 22, 0, wingY + 22);
    grad.addColorStop(0, '#eef3f6');
    grad.addColorStop(1, '#a9bfce');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 14, wingY - 15);
    ctx.lineTo(tipX, tipY - 6);
    ctx.quadraticCurveTo(tipX + side * 9, tipY + 2, tipX, tipY + 11);
    ctx.lineTo(side * 16, wingY + 19);
    ctx.closePath();
    ctx.fill();
    // Coral tip stripe and aileron line.
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(side * 138, wingY - 19);
    ctx.lineTo(tipX, tipY - 6);
    ctx.quadraticCurveTo(tipX + side * 9, tipY + 2, tipX, tipY + 11);
    ctx.lineTo(side * 140, wingY + 3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,95,115,0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(side * 62, wingY + 9 + side * s.roll * 7);
    ctx.lineTo(side * 132, wingY - 4 + side * s.roll * 7);
    ctx.stroke();
    // Navigation light: red to port, green to starboard.
    const blink = Math.sin(time * 4.4) > 0.55;
    ctx.fillStyle = side < 0 ? '#ff5040' : '#39e07a';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = blink ? 16 : 4;
    ctx.beginPath();
    ctx.arc(tipX + side * 3, tipY + 2, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Tailplane and fin with the courier stripe.
  ctx.fillStyle = '#d7e3eb';
  ctx.beginPath();
  ctx.moveTo(-58, 40);
  ctx.lineTo(-14, 30);
  ctx.lineTo(14, 30);
  ctx.lineTo(58, 40);
  ctx.lineTo(52, 49);
  ctx.lineTo(-52, 49);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(-6, 34);
  ctx.quadraticCurveTo(-7, -2, 0, -16);
  ctx.quadraticCurveTo(8, -2, 7, 34);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('✉', 0, 16);

  // Fuselage: a rounded teardrop seen from behind and above.
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -52);
  ctx.bezierCurveTo(21, -48, 27, -18, 25, 12);
  ctx.bezierCurveTo(23, 38, 13, 54, 0, 56);
  ctx.bezierCurveTo(-13, 54, -23, 38, -25, 12);
  ctx.bezierCurveTo(-27, -18, -21, -48, 0, -52);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,105,128,0.5)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Cheatline sweeping back from the cowling.
  ctx.strokeStyle = accentDark;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(-23, -8);
  ctx.quadraticCurveTo(-19, 26, -7, 48);
  ctx.moveTo(23, -8);
  ctx.quadraticCurveTo(19, 26, 7, 48);
  ctx.stroke();

  // Canopy glass with a sky reflection.
  const glass = ctx.createLinearGradient(0, -44, 0, -4);
  glass.addColorStop(0, '#bfe6fb');
  glass.addColorStop(0.5, '#4d87ad');
  glass.addColorStop(1, '#274b66');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -45);
  ctx.bezierCurveTo(14, -42, 17, -22, 15, -6);
  ctx.quadraticCurveTo(0, 2, -15, -6);
  ctx.bezierCurveTo(-17, -22, -14, -42, 0, -45);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.ellipse(-6, -32, 4.5, 11, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Propeller blur disc and spinner, ahead of the cowling.
  const spin = 0.25 + s.throttle * 0.75;
  ctx.save();
  ctx.translate(0, -50);
  ctx.fillStyle = `rgba(40,52,64,${0.1 + spin * 0.13})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, 58, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(40,52,64,${0.16 + spin * 0.2})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 58, 15, 0, 0, Math.PI * 2);
  ctx.stroke();
  const bladeAngle = time * (6 + s.throttle * 46);
  ctx.strokeStyle = 'rgba(30,40,52,0.65)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(Math.cos(bladeAngle) * -54, Math.sin(bladeAngle) * -13);
  ctx.lineTo(Math.cos(bladeAngle) * 54, Math.sin(bladeAngle) * 13);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.ellipse(0, 0, 8, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Wheels tucked under the wing roots, visible on the ground run.
  if (!s.airborne || s.y - groundHeight(s.x, s.z) < 26) {
    ctx.fillStyle = '#2c343c';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 30, 30, 7, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  void w;
}
