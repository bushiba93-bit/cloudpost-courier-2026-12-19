// Instruments and screens: compass, speed and altitude tapes, attitude
// ball, fuel and hull gauges, a valley map, and the title / debrief panels.
import { COLORS, PLANE, RINGS, RUNWAY } from './config.js';
import { PHASE_CRASHED, PHASE_DONE, PHASE_LAND, PHASE_RINGS, PHASE_TAKEOFF, altitudeAgl, grade } from './flight.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const KNOTS = 1.94384;
const FEET = 3.28084;

function panel(ctx, x, y, w, h, r = 12) {
  ctx.fillStyle = COLORS.hud;
  ctx.strokeStyle = COLORS.hudEdge;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = COLORS.ink, align = 'center', weight = 600) {
  ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(4, 22, 36, 0.45)';
  ctx.fillText(str, x, y + 1.2);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function headingDeg(s) {
  return ((s.heading * 180 / Math.PI) % 360 + 360) % 360;
}

function drawCompass(ctx, w, s) {
  const cw = Math.min(430, w * 0.44);
  const x = w / 2 - cw / 2;
  panel(ctx, x, 14, cw, 40);
  const hdg = headingDeg(s);
  const pxPerDeg = cw / 90;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, 14, cw, 40, 12);
  ctx.clip();
  for (let d = -60; d <= 60; d += 5) {
    const deg = Math.round((hdg + d) / 5) * 5;
    const px = w / 2 + (deg - hdg) * pxPerDeg;
    if (px < x + 6 || px > x + cw - 6) continue;
    const norm = ((deg % 360) + 360) % 360;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[norm];
    if (cardinal) text(ctx, cardinal, px, 34, 16, norm === 0 ? COLORS.gold : COLORS.ink);
    else if (norm % 30 === 0) text(ctx, String(norm / 10).padStart(2, '0'), px, 34, 12, COLORS.dim);
    else {
      ctx.fillStyle = COLORS.dim;
      ctx.fillRect(px - 0.75, 42, 1.5, 7);
    }
  }
  ctx.restore();
  // Lubber line and digital heading.
  ctx.fillStyle = COLORS.gold;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 7, 14);
  ctx.lineTo(w / 2 + 7, 14);
  ctx.lineTo(w / 2, 24);
  ctx.closePath();
  ctx.fill();
  text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, w / 2, 66, 14, COLORS.ink);
}

function drawTape(ctx, x, y, h, value, step, format, label, warnBelow = null) {
  panel(ctx, x, y, 74, h);
  const midY = y + h / 2;
  const pxPerUnit = h / (step * 6);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, 74, h, 12);
  ctx.clip();
  const first = Math.floor((value - step * 3.4) / step) * step;
  for (let v = first; v <= value + step * 3.4; v += step) {
    if (v < 0) continue;
    const py = midY - (v - value) * pxPerUnit;
    ctx.fillStyle = COLORS.dim;
    ctx.fillRect(x + 8, py - 0.75, 12, 1.5);
    text(ctx, format(v), x + 46, py, 13, COLORS.dim);
  }
  ctx.restore();
  // Current value window.
  ctx.fillStyle = 'rgba(10,34,52,0.92)';
  ctx.strokeStyle = COLORS.gold;
  ctx.beginPath();
  ctx.roundRect(x + 4, midY - 17, 66, 34, 8);
  ctx.fill();
  ctx.stroke();
  const warn = warnBelow !== null && value < warnBelow;
  text(ctx, format(Math.round(value)), x + 37, midY + 1, 19, warn ? COLORS.warn : COLORS.ink, 'center', 700);
  text(ctx, label, x + 37, y + h + 14, 11, COLORS.dim);
}

function drawAttitude(ctx, x, y, r, s) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-s.roll);
  const pitchPx = clamp(s.pitch, -0.6, 0.6) * r * 1.15;
  const sky = ctx.createLinearGradient(0, -r, 0, r);
  sky.addColorStop(0, '#4d94d6');
  sky.addColorStop(1, '#9fd0f2');
  ctx.fillStyle = sky;
  ctx.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 1.5 + pitchPx);
  ctx.fillStyle = '#8a6a48';
  ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#fff';
  ctx.fillRect(-r * 1.5, pitchPx - 1, r * 3, 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const py = pitchPx - deg * r * 0.028;
    const len = deg % 20 === 0 ? r * 0.34 : r * 0.2;
    ctx.beginPath();
    ctx.moveTo(-len, py);
    ctx.lineTo(len, py);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bezel.
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y);
  ctx.lineTo(x - r * 0.2, y);
  ctx.lineTo(x - r * 0.12, y + r * 0.14);
  ctx.moveTo(x + r * 0.62, y);
  ctx.lineTo(x + r * 0.2, y);
  ctx.lineTo(x + r * 0.12, y + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = COLORS.gold;
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = COLORS.hudEdge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  // Bank pointer.
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-s.roll);
  ctx.fillStyle = COLORS.ink;
  ctx.beginPath();
  ctx.moveTo(0, -r + 3);
  ctx.lineTo(-6, -r + 13);
  ctx.lineTo(6, -r + 13);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGauges(ctx, x, y, s) {
  panel(ctx, x, y, 196, 118);
  const bar = (label, value, color, row) => {
    text(ctx, label, x + 16, y + 24 + row * 34, 12, COLORS.dim, 'left');
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(x + 62, y + 16 + row * 34, 112, 13, 6);
    ctx.fill();
    ctx.fillStyle = value < 25 ? COLORS.warn : color;
    ctx.beginPath();
    ctx.roundRect(x + 62, y + 16 + row * 34, 112 * clamp(value / 100, 0, 1), 13, 6);
    ctx.fill();
    text(ctx, `${Math.round(value)}`, x + 186, y + 23 + row * 34, 12, COLORS.ink, 'right');
  };
  bar('FUEL', s.fuel, COLORS.teal, 0);
  bar('HULL', s.hull, '#8fd07a', 1);
  // Throttle lever.
  text(ctx, 'THR', x + 16, y + 24 + 68, 12, COLORS.dim, 'left');
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(x + 62, y + 16 + 68, 112, 13, 6);
  ctx.fill();
  ctx.fillStyle = COLORS.gold;
  ctx.beginPath();
  ctx.roundRect(x + 62, y + 16 + 68, 112 * s.throttle, 13, 6);
  ctx.fill();
}

function drawMap(ctx, x, y, size, s) {
  panel(ctx, x, y, size, size);
  const scale = size / 4200;
  const toMap = (wx, wz) => [x + size / 2 + wx * scale, y + size / 2 - wz * scale];
  // Lake and strip.
  ctx.fillStyle = 'rgba(110,190,235,0.8)';
  ctx.beginPath();
  const [lx, ly] = toMap(1650, 1250);
  ctx.ellipse(lx, ly, 620 * scale, 430 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  const [rx0, ry0] = toMap(RUNWAY.x, RUNWAY.zMin);
  const [rx1, ry1] = toMap(RUNWAY.x, RUNWAY.zMax);
  ctx.strokeStyle = '#e8f2f8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(rx0, ry0);
  ctx.lineTo(rx1, ry1);
  ctx.stroke();
  // Rings: done green, next gold, later teal.
  RINGS.forEach((ring, i) => {
    const [px, py] = toMap(ring.x, ring.z);
    ctx.fillStyle = i < s.ringIndex ? '#6ee6a0' : i === s.ringIndex ? COLORS.gold : 'rgba(63,224,197,0.75)';
    ctx.beginPath();
    ctx.arc(px, py, i === s.ringIndex ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
  });
  // Plane arrow.
  const [px, py] = toMap(s.x, s.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(s.heading);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, 'N', x + size / 2, y + 11, 11, COLORS.gold);
}

function objective(s) {
  if (s.phase === PHASE_TAKEOFF) {
    return s.speed < 4
      ? 'W / wheel: throttle up — roll down the strip'
      : `Keep her straight… rotate at ${Math.round(PLANE.rotateSpeed * KNOTS)} kt with ↑`;
  }
  if (s.phase === PHASE_RINGS) {
    const ring = RINGS[s.ringIndex];
    const dist = Math.hypot(ring.x - s.x, ring.z - s.z);
    return `Ring ${s.ringIndex + 1}/${RINGS.length} · ${ring.name} · ${Math.round(dist)} m`;
  }
  if (s.phase === PHASE_LAND) {
    const dist = Math.hypot(s.x - RUNWAY.x, s.z);
    return `Land on the strip · ${Math.round(dist)} m · gentle sink, wings level`;
  }
  return '';
}

export function drawHud(ctx, w, h, s, time) {
  drawCompass(ctx, w, s);
  const tapeH = Math.min(300, h * 0.42);
  const tapeY = h / 2 - tapeH / 2;
  drawTape(ctx, 18, tapeY, tapeH, s.speed * KNOTS, 20, (v) => String(v), 'KNOTS', s.airborne ? PLANE.stallSpeed * KNOTS : null);
  drawTape(ctx, w - 92, tapeY, tapeH, Math.max(0, s.y * FEET), 200, (v) => String(v), 'FEET');
  drawAttitude(ctx, 92, h - 104, 62, s);
  drawGauges(ctx, w - 214, h - 150, s);
  drawMap(ctx, w - 164, 66, 146, s);

  // Vertical speed beside the attitude ball.
  const vsi = s.vspeed * FEET * 60;
  text(ctx, `${vsi >= 0 ? '+' : ''}${Math.round(vsi / 50) * 50} fpm`, 92, h - 26, 13, Math.abs(vsi) > 900 ? COLORS.warn : COLORS.dim);

  // Objective banner.
  const obj = objective(s);
  if (obj) {
    ctx.font = '600 17px system-ui, sans-serif';
    const tw = ctx.measureText(obj).width + 44;
    panel(ctx, w / 2 - tw / 2, 84, tw, 38, 19);
    text(ctx, obj, w / 2, 104, 17, COLORS.ink);
  }

  // Score, clock and ring pips, top-left.
  panel(ctx, 18, 14, 196, 76);
  text(ctx, `SCORE ${s.score.toLocaleString()}`, 34, 38, 19, COLORS.ink, 'left', 700);
  const mins = Math.floor(s.time / 60);
  const secs = Math.floor(s.time % 60);
  text(ctx, `${mins}:${String(secs).padStart(2, '0')}`, 34, 66, 15, COLORS.dim, 'left');
  RINGS.forEach((ring, i) => {
    ctx.strokeStyle = i < s.ringIndex ? '#6ee6a0' : i === s.ringIndex ? COLORS.gold : 'rgba(168,200,222,0.5)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(96 + i * 19, 66, 6.5, 0, Math.PI * 2);
    ctx.stroke();
    void ring;
  });

  // Guide arrow toward the next ring when it is off the nose.
  if (s.phase === PHASE_RINGS) {
    const ring = RINGS[s.ringIndex];
    const bearing = Math.atan2(ring.x - s.x, ring.z - s.z);
    let diff = bearing - s.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > 0.32) {
      const ax = w / 2 + clamp(diff, -1.2, 1.2) * w * 0.3;
      const ay = h * 0.3;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(clamp(diff, -1.5, 1.5));
      ctx.fillStyle = COLORS.gold;
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.lineTo(13, 12);
      ctx.lineTo(0, 5);
      ctx.lineTo(-13, 12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Warnings, centre screen.
  const agl = altitudeAgl(s);
  let warning = '';
  if (s.stalled) warning = 'STALL — nose down, add power';
  else if (s.airborne && agl < 55 && s.vspeed < -6) warning = 'TERRAIN — pull up';
  else if (s.fuel <= 0 && s.airborne) warning = 'ENGINE OUT — glide her home';
  else if (s.fuel < 18 && s.airborne) warning = 'LOW FUEL';
  if (warning && Math.sin(time * 6) > -0.35) {
    ctx.font = '700 22px system-ui, sans-serif';
    const tw = ctx.measureText(warning).width + 48;
    ctx.fillStyle = 'rgba(120,26,16,0.72)';
    ctx.beginPath();
    ctx.roundRect(w / 2 - tw / 2, h * 0.62, tw, 44, 12);
    ctx.fill();
    text(ctx, warning, w / 2, h * 0.62 + 23, 22, '#ffe2da', 'center', 700);
  }

  // Radio-style message line.
  if (s.message && s.time < s.messageUntil) {
    ctx.font = '600 18px system-ui, sans-serif';
    const tw = ctx.measureText(s.message).width + 44;
    panel(ctx, w / 2 - tw / 2, h - 148, tw, 38, 19);
    text(ctx, s.message, w / 2, h - 128, 18, '#fff7dd', 'center', 600);
  }
}

function bigPanel(ctx, w, h, pw, ph) {
  ctx.fillStyle = 'rgba(6,20,34,0.42)';
  ctx.fillRect(0, 0, w, h);
  const x = w / 2 - pw / 2;
  const y = h / 2 - ph / 2;
  ctx.fillStyle = 'rgba(9,28,44,0.88)';
  ctx.strokeStyle = 'rgba(140,220,255,0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, pw, ph, 22);
  ctx.fill();
  ctx.stroke();
  return { x, y };
}

export function drawTitle(ctx, w, h, best) {
  const pw = Math.min(680, w - 48);
  const { x, y } = bigPanel(ctx, w, h, pw, 470);
  const cx = w / 2;
  text(ctx, '✉  CLOUDPOST COURIER', cx, y + 58, 40, COLORS.ink, 'center', 800);
  text(ctx, 'One little mail plane, six gold rings, and a valley to bring her home to.', cx, y + 98, 16.5, COLORS.dim);
  const lines = [
    ['Take off', 'W or mouse wheel for throttle · ↑ to rotate at 56 kt'],
    ['Fly the rings', '← → bank to turn · ↑ ↓ climb and dive · or steer with the mouse'],
    ['Mind the gauges', 'Stall below 47 kt · fuel burns with throttle · hard arrivals bend the hull'],
    ['Land', 'Line up with the strip, sink gently, wings level, then brake with B'],
  ];
  lines.forEach(([head, body], i) => {
    const ly = y + 152 + i * 52;
    text(ctx, head, x + 56, ly, 17, COLORS.gold, 'left', 700);
    text(ctx, body, x + 56, ly + 23, 15, COLORS.ink, 'left', 500);
  });
  // Start button.
  const bw = 260;
  ctx.fillStyle = '#d95436';
  ctx.beginPath();
  ctx.roundRect(cx - bw / 2, y + 378, bw, 52, 26);
  ctx.fill();
  text(ctx, 'START THE MAIL RUN', cx, y + 405, 18, '#fff', 'center', 800);
  text(ctx, best > 0 ? `Best score ${best.toLocaleString()} · Enter or click to fly · M mutes` : 'Enter or click to fly · M mutes · P pauses', cx, y + 452, 13.5, COLORS.dim);
}

export function drawPaused(ctx, w, h) {
  bigPanel(ctx, w, h, 380, 190);
  text(ctx, 'PAUSED', w / 2, h / 2 - 34, 34, COLORS.ink, 'center', 800);
  text(ctx, 'P or Enter to keep flying · R restarts the run', w / 2, h / 2 + 12, 15, COLORS.dim);
  text(ctx, 'W/S throttle · arrows or mouse to steer · B brakes', w / 2, h / 2 + 42, 15, COLORS.dim);
}

export function drawDebrief(ctx, w, h, s, best) {
  const crashed = s.phase === PHASE_CRASHED;
  const pw = Math.min(620, w - 48);
  const { x, y } = bigPanel(ctx, w, h, pw, 452);
  const cx = w / 2;
  text(ctx, crashed ? 'THE MAIL IS IN THE PINE TREES' : 'MAIL DELIVERED', cx, y + 52, 32, crashed ? COLORS.warn : COLORS.ink, 'center', 800);
  const landingWord = {
    smooth: 'A greaser — barely a chirp from the tyres.',
    firm: 'A firm arrival, but she is in one piece.',
    rough: 'A rough arrival. The mechanic is sighing.',
    offfield: 'Down in a field, short of the strip.',
    crashed: 'The valley keeps this one. The post office sends its regards.',
  }[s.landing?.quality] || '';
  text(ctx, landingWord, cx, y + 90, 15.5, COLORS.dim);

  const rows = [
    [`Rings threaded`, `${s.ringIndex} / ${RINGS.length}`],
    ['Ring points', s.ringScores.reduce((a, b) => a + b, 0).toLocaleString()],
    ['Landing', s.landing?.points ? `+${s.landing.points}` : '—'],
    ['Fuel remaining', `${Math.round(s.fuel)}`],
    ['Hull remaining', `${Math.round(s.hull)}`],
    ['Flight time', `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}`],
  ];
  rows.forEach(([label, value], i) => {
    const ly = y + 138 + i * 36;
    text(ctx, label, x + 70, ly, 16, COLORS.dim, 'left', 500);
    text(ctx, value, x + pw - 70, ly, 16, COLORS.ink, 'right', 700);
  });
  ctx.strokeStyle = 'rgba(140,220,255,0.3)';
  ctx.beginPath();
  ctx.moveTo(x + 70, y + 362);
  ctx.lineTo(x + pw - 70, y + 362);
  ctx.stroke();
  text(ctx, `SCORE ${s.score.toLocaleString()}`, cx, y + 392, 27, COLORS.gold, 'center', 800);
  text(ctx, crashed ? 'Press R or Enter to fly the run again' : `${grade(s.score)} · Best ${Math.max(best, s.score).toLocaleString()} · R to fly again`, cx, y + 428, 14.5, COLORS.dim);
  void PHASE_DONE;
}
