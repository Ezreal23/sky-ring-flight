// render-hud.js — instruments that look flown: speed and altitude tapes,
// a compass ribbon, pitch ladder, throttle and fuel gauges, the mission
// banner, target arrow, warnings and the cockpit dashboard.

import { clamp, relativeBearing } from './camera.js';
import { knots, altitudeFt, headingDeg } from './flight-model.js';
import { currentMission, currentTarget, missionProgressLabel } from './missions.js';

const INK = '#eafff2';
const AMBER = '#ffcd5c';
const PANEL = 'rgba(10,26,34,0.62)';
const EDGE = 'rgba(140,230,200,0.55)';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, value, x, y, size, color = INK, align = 'center', weight = 700) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

export function drawHud(ctx, cam, plane, missionState, ui) {
  const { width: w, height: h } = cam;
  drawCompassTape(ctx, w, plane);
  drawSpeedTape(ctx, h, plane);
  drawAltitudeTape(ctx, w, h, plane);
  drawPitchLadder(ctx, w, h, plane);
  drawMissionPanel(ctx, w, plane, missionState);
  drawEngineGauges(ctx, h, plane);
  drawTargetGuide(ctx, w, h, plane, missionState);
  drawWarnings(ctx, w, h, plane, ui);
  if (ui.view === 'cockpit') drawCockpitDashboard(ctx, w, h, plane);
  if (missionState.banner && plane.time < missionState.bannerUntil) {
    drawBanner(ctx, w, h, missionState.banner);
  }
  if (ui.paused) drawCentreMessage(ctx, w, h, 'Paused', 'Press P to keep flying');
  if (plane.crashed) {
    drawCentreMessage(ctx, w, h, 'Mail plane down', `${plane.crashReason}  Press R to fly again.`);
  }
  if (missionState.finished && plane.landed) {
    drawCentreMessage(ctx, w, h, 'Mail delivered!',
      `${missionState.landingGrade} · final score ${missionState.score} · press R for another day`);
  }
  drawVignette(ctx, w, h);
}

function drawCompassTape(ctx, w, plane) {
  const tapeW = Math.min(520, w * 0.46);
  const x = w / 2 - tapeW / 2;
  const y = 14;
  panel(ctx, x, y, tapeW, 46);
  const heading = headingDeg(plane);
  const pxPerDeg = tapeW / 110;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, tapeW - 6, 40, 9);
  ctx.clip();
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  const firstTick = Math.floor((heading - 60) / 5) * 5;
  for (let tick = firstTick; tick <= heading + 60; tick += 5) {
    const value = ((tick % 360) + 360) % 360;
    const tx = w / 2 + (tick - heading) * pxPerDeg;
    const major = value % 45 === 0;
    ctx.strokeStyle = major ? AMBER : 'rgba(234,255,242,0.65)';
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(tx, y + 30);
    ctx.lineTo(tx, y + (major ? 16 : 22));
    ctx.stroke();
    if (major) text(ctx, names[value], tx, y + 10, 13, AMBER);
    else if (value % 30 === 0) text(ctx, String(value / 10).padStart(2, '0'), tx, y + 10, 11);
  }
  ctx.restore();
  // Current heading readout in a lit box.
  panel(ctx, w / 2 - 38, y + 34, 76, 30, 8);
  text(ctx, `${String(heading).padStart(3, '0')}°`, w / 2, y + 50, 19, AMBER, 'center', 800);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 7, y + 34);
  ctx.lineTo(w / 2 + 7, y + 34);
  ctx.lineTo(w / 2, y + 26);
  ctx.closePath();
  ctx.fill();
}

function drawTape(ctx, x, y, tapeH, value, unit, label, step, format, dangerBelow) {
  panel(ctx, x, y, 86, tapeH);
  const pxPerUnit = tapeH / (step * 7);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, 80, tapeH - 6, 9);
  ctx.clip();
  if (dangerBelow !== null) {
    const dangerY = y + tapeH / 2 + (value - dangerBelow) * pxPerUnit;
    ctx.fillStyle = 'rgba(216,64,44,0.4)';
    ctx.fillRect(x + 3, Math.max(y + 3, dangerY), 80, tapeH);
  }
  const first = Math.floor((value - step * 3.6) / step) * step;
  for (let v = first; v < value + step * 3.8; v += step) {
    if (v < 0) continue;
    const ty = y + tapeH / 2 - (v - value) * pxPerUnit;
    ctx.strokeStyle = 'rgba(234,255,242,0.75)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 12, ty);
    ctx.lineTo(x + 28, ty);
    ctx.stroke();
    text(ctx, format(v), x + 58, ty, 14);
  }
  ctx.restore();
  panel(ctx, x - 4, y + tapeH / 2 - 21, 94, 42, 9);
  text(ctx, format(Math.round(value)), x + 43, y + tapeH / 2 - 6, 24, AMBER, 'center', 800);
  text(ctx, unit, x + 43, y + tapeH / 2 + 13, 11, INK);
  text(ctx, label, x + 43, y - 13, 12, INK, 'center', 800);
}

function drawSpeedTape(ctx, h, plane) {
  const tapeH = Math.min(340, h * 0.48);
  drawTape(ctx, 22, h / 2 - tapeH / 2, tapeH, knots(plane), 'KNOTS', 'AIRSPEED',
    20, (v) => String(v), 55);
}

function drawAltitudeTape(ctx, w, h, plane) {
  const tapeH = Math.min(340, h * 0.48);
  drawTape(ctx, w - 108, h / 2 - tapeH / 2, tapeH, altitudeFt(plane), 'FEET', 'ALTITUDE',
    200, (v) => String(v), null);
  // Vertical speed readout under the altitude tape.
  const vs = Math.round(plane.verticalSpeed * 196.85 / 50) * 50;
  panel(ctx, w - 112, h / 2 + tapeH / 2 + 12, 94, 34, 9);
  text(ctx, `${vs > 0 ? '+' : ''}${vs} fpm`, w - 65, h / 2 + tapeH / 2 + 30, 14,
    vs < -700 ? '#ff9a7a' : INK);
}

function drawPitchLadder(ctx, w, h, plane) {
  const cx = w / 2;
  const cy = h / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pxPerRad = h * 0.86;
  for (const deg of [-20, -10, 10, 20]) {
    const y = (plane.pitch - (deg * Math.PI) / 180) * pxPerRad;
    if (Math.abs(y) > 150) continue;
    const half = deg % 20 === 0 ? 86 : 58;
    ctx.strokeStyle = 'rgba(234,255,242,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-half, y);
    ctx.lineTo(-26, y);
    ctx.moveTo(26, y);
    ctx.lineTo(half, y);
    if (deg < 0) {
      ctx.moveTo(-half, y);
      ctx.lineTo(-half, y - 9);
      ctx.moveTo(half, y);
      ctx.lineTo(half, y - 9);
    }
    ctx.stroke();
    text(ctx, String(Math.abs(deg)), -half - 16, y, 12);
    text(ctx, String(Math.abs(deg)), half + 16, y, 12);
  }
  // Horizon bar.
  const horizonY = plane.pitch * pxPerRad;
  if (Math.abs(horizonY) < 190) {
    ctx.strokeStyle = 'rgba(255,205,92,0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-150, horizonY);
    ctx.lineTo(-34, horizonY);
    ctx.moveTo(34, horizonY);
    ctx.lineTo(150, horizonY);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and flight-path marker.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 52, cy);
  ctx.lineTo(cx - 16, cy);
  ctx.lineTo(cx - 16, cy + 9);
  ctx.moveTo(cx + 52, cy);
  ctx.lineTo(cx + 16, cy);
  ctx.lineTo(cx + 16, cy + 9);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
  ctx.fill();
  // Bank pointer arc.
  ctx.strokeStyle = 'rgba(234,255,242,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy - 118, 62, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();
  const bankA = -Math.PI / 2 + plane.roll;
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  const bx = cx + Math.cos(bankA) * 62;
  const by = cy - 118 + Math.sin(bankA) * 62;
  ctx.moveTo(bx, by);
  ctx.lineTo(bx - 7, by - 11);
  ctx.lineTo(bx + 7, by - 11);
  ctx.closePath();
  ctx.fill();
}

function drawMissionPanel(ctx, w, plane, missionState) {
  const mission = currentMission(missionState);
  const pw = 372;
  const x = w / 2 - pw / 2;
  const y = 76;
  panel(ctx, x, y, pw, 58);
  text(ctx, mission.name.toUpperCase(), w / 2, y + 17, 16, AMBER, 'center', 800);
  const mins = Math.floor(plane.time / 60);
  const secs = String(Math.floor(plane.time % 60)).padStart(2, '0');
  text(ctx, `${missionProgressLabel(missionState)}   ·   Score ${missionState.score}   ·   ${mins}:${secs}`,
    w / 2, y + 40, 15);
}

function drawEngineGauges(ctx, h, plane) {
  const x = 22;
  const y = h - 128;
  panel(ctx, x, y, 226, 106);
  gaugeBar(ctx, x + 16, y + 24, 142, 'THROTTLE', plane.throttle, '#7ee2a8');
  gaugeBar(ctx, x + 16, y + 58, 142, 'FUEL', plane.fuel / 100,
    plane.fuel < 22 ? '#ff7a5c' : '#ffcd5c');
  text(ctx, `${Math.round(plane.throttle * 100)}%`, x + 196, y + 24, 15, INK, 'right');
  text(ctx, `${Math.round(plane.fuel)}%`, x + 196, y + 58, 15,
    plane.fuel < 22 ? '#ff9a7a' : INK, 'right');
  if (plane.damage > 0) {
    gaugeBar(ctx, x + 16, y + 90, 142, 'DAMAGE', plane.damage / 100, '#ff7a5c');
    text(ctx, `${Math.round(plane.damage)}%`, x + 196, y + 90, 15, '#ff9a7a', 'right');
  } else {
    text(ctx, 'Airframe sound · land to refuel', x + 16, y + 90, 12.5,
      'rgba(234,255,242,0.8)', 'left', 600);
  }
}

function gaugeBar(ctx, x, y, w, label, fraction, color) {
  text(ctx, label, x, y - 11, 11, INK, 'left', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(x, y - 5, w, 11, 5);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y - 5, Math.max(8, w * clamp(fraction, 0, 1)), 11, 5);
  ctx.fill();
  for (let i = 1; i < 4; i++) {
    ctx.fillStyle = 'rgba(10,26,34,0.55)';
    ctx.fillRect(x + (w * i) / 4, y - 5, 2, 11);
  }
}

function drawTargetGuide(ctx, w, h, plane, missionState) {
  const target = currentTarget(missionState);
  if (!target || missionState.finished) return;
  const dx = target[0] - plane.pos[0];
  const dy = target[1] - plane.pos[1];
  const dz = target[2] - plane.pos[2];
  const dist = Math.hypot(dx, dy, dz);
  const bearing = relativeBearing(plane, target);
  const x = w - 238;
  const y = h - 128;
  panel(ctx, x, y, 216, 106);
  text(ctx, currentMission(missionState).landing ? 'RUNWAY 36' : 'NEXT RING', x + 108, y + 20, 13, AMBER, 'center', 800);
  // Turning arrow: points where the target lies relative to the nose.
  const ax = x + 52;
  const ay = y + 62;
  ctx.strokeStyle = 'rgba(234,255,242,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ax, ay, 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(bearing);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(0, -26);
  ctx.lineTo(10, 8);
  ctx.lineTo(0, 2);
  ctx.lineTo(-10, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  const distLabel = dist > 950 ? `${(dist / 1000).toFixed(2)} km` : `${Math.round(dist)} m`;
  text(ctx, distLabel, x + 140, y + 50, 24, INK, 'center', 800);
  const heightNote = Math.abs(dy) < 18 ? 'level with you'
    : dy > 0 ? `${Math.round(dy * 3.281)} ft above` : `${Math.round(-dy * 3.281)} ft below`;
  text(ctx, heightNote, x + 140, y + 78, 13.5, 'rgba(234,255,242,0.85)');
  text(ctx, 'W/S climb · A/D bank · Shift throttle', w / 2, h - 18, 13,
    'rgba(240,250,244,0.85)', 'center', 600);
}

function drawWarnings(ctx, w, h, plane, ui) {
  const flash = Math.sin(performance.now() / 160) > -0.2;
  const warnings = [];
  if (plane.stalled && !plane.landed) warnings.push('STALL — nose down, add power');
  if (plane.fuel <= 0) warnings.push('FUEL EMPTY — glide to the strip');
  else if (plane.fuel < 18) warnings.push('LOW FUEL — land to refuel');
  if (plane.damage >= 68) warnings.push('AIRFRAME CRITICAL');
  warnings.forEach((warning, i) => {
    if (!flash && i === 0) return;
    const y = h * 0.3 + i * 44;
    panel(ctx, w / 2 - 190, y - 19, 380, 38, 10);
    text(ctx, warning, w / 2, y + 1, 18, '#ffb09a', 'center', 800);
  });
  if (ui.muted) text(ctx, 'sound off (M)', w - 24, 26, 13, INK, 'right', 600);
}

function drawBanner(ctx, w, h, message) {
  ctx.font = '800 21px "Trebuchet MS", sans-serif';
  const tw = Math.min(w - 80, ctx.measureText(message).width + 56);
  const y = h * 0.248;
  panel(ctx, w / 2 - tw / 2, y - 25, tw, 50, 14);
  text(ctx, message, w / 2, y + 1, 21, AMBER, 'center', 800);
}

function drawCentreMessage(ctx, w, h, title, detail) {
  panel(ctx, w / 2 - 330, h / 2 - 74, 660, 148, 18);
  text(ctx, title, w / 2, h / 2 - 34, 40, AMBER, 'center', 800);
  text(ctx, detail, w / 2, h / 2 + 18, 18);
}

function drawVignette(ctx, w, h) {
  const grad = ctx.createRadialGradient(w / 2, h / 2, h * 0.52, w / 2, h / 2, h * 1.05);
  grad.addColorStop(0, 'rgba(6,18,26,0)');
  grad.addColorStop(1, 'rgba(6,18,26,0.26)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

// The cockpit's own panel: round lit gauges under the glareshield.
function drawCockpitDashboard(ctx, w, h, plane) {
  const top = h * 0.735;
  ctx.fillStyle = '#22303a';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, top + 46);
  ctx.quadraticCurveTo(w / 2, top - 58, w, top + 46);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,92,0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, top + 46);
  ctx.quadraticCurveTo(w / 2, top - 58, w, top + 46);
  ctx.stroke();
  // Yoke columns.
  for (const side of [-1, 1]) {
    const x = w / 2 + side * w * 0.21;
    ctx.strokeStyle = '#141e26';
    ctx.lineWidth = 17;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, h + 6);
    ctx.lineTo(x - side * 12, top + 88);
    ctx.stroke();
    ctx.strokeStyle = '#31424f';
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(x - side * 12, top + 80, 44, Math.PI * 0.95, Math.PI * 2.05);
    ctx.stroke();
  }
  const cy = top + 92;
  const r = Math.min(58, h * 0.082);
  roundGauge(ctx, w / 2 - r * 4.35, cy, r, 'KNOTS', knots(plane), 0, 180, 20);
  roundGauge(ctx, w / 2 - r * 2.18, cy, r, 'ALT FT', altitudeFt(plane) % 1000, 0, 1000, 100);
  drawHorizonBall(ctx, w / 2, cy, r * 1.12, plane);
  roundGauge(ctx, w / 2 + r * 2.18, cy, r, 'HEADING', headingDeg(plane), 0, 360, 30, true);
  roundGauge(ctx, w / 2 + r * 4.35, cy, r, 'FUEL %', plane.fuel, 0, 100, 20);
  // Throttle quadrant with a red knob.
  const qx = w / 2 + r * 6.1;
  ctx.fillStyle = '#141e26';
  ctx.beginPath();
  ctx.roundRect(qx - 13, cy - r, 26, r * 2, 10);
  ctx.fill();
  const knobY = cy + r - plane.throttle * r * 1.8 - r * 0.1;
  ctx.fillStyle = '#d84a35';
  ctx.beginPath();
  ctx.arc(qx, knobY, 17, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, 'THR', qx, cy + r + 24, 13, AMBER, 'center', 800);
  text(ctx, 'SKY RING COURIER · VALLEY POST', w / 2, h - 16, 13, 'rgba(255,205,92,0.75)', 'center', 800);
}

function roundGauge(ctx, cx, cy, r, label, value, min, max, step, compass = false) {
  ctx.fillStyle = '#101a21';
  ctx.strokeStyle = '#54656f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Compass rose reads clockwise from north at the top; other gauges
  // sweep the usual 270 degrees from lower-left.
  const angleOf = compass
    ? (v) => -Math.PI / 2 + (v / 360) * Math.PI * 2
    : (v) => Math.PI * 0.75 + ((v - min) / (max - min)) * Math.PI * 1.5;
  for (let v = min; v <= max; v += step) {
    const a = angleOf(v);
    const major = compass ? v % 90 === 0 : (v / step) % 2 === 0;
    ctx.strokeStyle = major ? AMBER : 'rgba(234,255,242,0.7)';
    ctx.lineWidth = major ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.stroke();
    if (major) {
      const label2 = compass ? ['N', 'E', 'S', 'W', 'N'][v / 90] : String(v);
      text(ctx, label2, cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62,
        Math.max(11, r * 0.24), INK);
    }
  }
  const needle = angleOf(clamp(value, min, max));
  ctx.strokeStyle = '#ff8a5c';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needle) * r * 0.78, cy + Math.sin(needle) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, label, cx, cy + r * 0.52, Math.max(10, r * 0.21), AMBER, 'center', 800);
}

function drawHorizonBall(ctx, cx, cy, r, plane) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const shift = clamp(plane.pitch * r * 1.7, -r, r);
  ctx.fillStyle = '#4d94c4';
  ctx.fillRect(-r * 1.4, -r * 1.4 + shift, r * 2.8, r * 1.4);
  ctx.fillStyle = '#7a5c38';
  ctx.fillRect(-r * 1.4, shift, r * 2.8, r * 1.4);
  ctx.strokeStyle = '#f4ecd8';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-r * 1.4, shift);
  ctx.lineTo(r * 1.4, shift);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#54656f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.55, cy);
  ctx.lineTo(cx - r * 0.16, cy);
  ctx.moveTo(cx + r * 0.16, cy);
  ctx.lineTo(cx + r * 0.55, cy);
  ctx.stroke();
  text(ctx, 'HORIZON', cx, cy + r * 0.62, Math.max(10, r * 0.19), AMBER, 'center', 800);
}
