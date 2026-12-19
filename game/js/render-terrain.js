// render-terrain.js — sky, sun, clouds, the projected terrain mesh with
// its fields and river, the runway, the town, trees and courier rings.

import { clamp, lerp, project, add, scale } from './camera.js';
import { terrainHeight, riverDistance, valueNoise, WORLD, RUNWAY, SUN_DIR, TOWN } from './world.js';
import { currentMission } from './missions.js';

const HORIZON = [172, 204, 198];
const FIELD_COLORS = [
  [106, 160, 74], [126, 176, 82], [88, 146, 70], [178, 168, 92],
  [142, 182, 90], [98, 154, 96], [196, 178, 104],
];

function mix(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
const css = (c, alpha = 1) =>
  `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`;
const fogged = (color, depth) => mix(color, HORIZON, clamp((depth - 650) / 2300, 0, 0.88));

function hashCell(ix, iz) {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function drawSky(ctx, cam, time) {
  const { width, height } = cam;
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#3d7fb8');
  grad.addColorStop(0.42, '#79b3d9');
  grad.addColorStop(0.62, '#bcd9e8');
  grad.addColorStop(1, '#dfe9dc');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Sun with a warm halo, placed by its world direction.
  const sunPoint = add(cam.pos, scale(SUN_DIR, 9000));
  const sun = project(cam, sunPoint);
  if (sun) {
    const halo = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 190);
    halo.addColorStop(0, 'rgba(255,244,196,0.95)');
    halo.addColorStop(0.18, 'rgba(255,226,150,0.55)');
    halo.addColorStop(1, 'rgba(255,226,150,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sun.x - 200, sun.y - 200, 400, 400);
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant ridge silhouette so the valley feels ringed by high ground.
  const flatFwd = [cam.fwd[0], 0, cam.fwd[2]];
  const ahead = project(cam, add(cam.pos, scale(flatFwd, 9000)));
  const horizonY = ahead ? ahead.y : height * 0.52;
  const roll = Math.asin(clamp(-cam.right[1], -1, 1));
  ctx.save();
  ctx.translate(cam.cx, horizonY);
  ctx.rotate(roll);
  ctx.fillStyle = 'rgba(104,140,152,0.38)';
  ctx.beginPath();
  ctx.moveTo(-width, 60);
  const heading = Math.atan2(cam.fwd[0], cam.fwd[2]);
  for (let x = -width; x <= width; x += 34) {
    const n = valueNoise((heading * 2600 + x) * 1.4, 880, 620);
    const n2 = valueNoise((heading * 2600 + x) * 0.5, 140, 900);
    const peak = Math.pow(n, 1.6) * 150 + n2 * 62;
    ctx.lineTo(x, 34 - peak);
  }
  ctx.lineTo(width, 60);
  ctx.closePath();
  ctx.fill();
  // Haze floor under the horizon: any gap in the near mesh reads as
  // distant ground rather than sky.
  const floor = ctx.createLinearGradient(0, 0, 0, height);
  floor.addColorStop(0, 'rgba(172,204,198,0.96)');
  floor.addColorStop(0.35, 'rgba(140,178,148,0.98)');
  floor.addColorStop(1, 'rgba(96,138,88,1)');
  ctx.fillStyle = floor;
  ctx.fillRect(-width, 30, width * 2, height);
  ctx.restore();
  return horizonY;
}

export function drawClouds(ctx, cam) {
  const sorted = WORLD.clouds
    .map((cloud) => ({ cloud, at: project(cam, [cloud.x, cloud.y, cloud.z]) }))
    .filter((entry) => entry.at && entry.at.z < 8000)
    .sort((a, b) => b.at.z - a.at.z);
  for (const { cloud, at } of sorted) {
    const r = cloud.r * at.scale;
    if (r < 6 || at.x < -r * 2 || at.x > cam.width + r * 2) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    for (let i = 0; i < cloud.puffs; i++) {
      const t = cloud.puffs === 1 ? 0 : i / (cloud.puffs - 1) - 0.5;
      const wobble = Math.sin(cloud.seed + i * 2.3) * 0.16;
      ctx.beginPath();
      ctx.ellipse(at.x + t * r * 1.5, at.y + wobble * r * 0.4,
        r * (0.52 - Math.abs(t) * 0.22), r * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(214,228,238,0.5)';
    ctx.beginPath();
    ctx.ellipse(at.x, at.y + r * 0.16, r * 0.85, r * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function terrainColor(x, z, h, slope) {
  if (riverDistance(x, z) < 36 && h < 26) return [64, 138, 178];
  if (riverDistance(x, z) < 52 && h < 26) return [186, 176, 128];
  let color;
  if (h > 400) color = mix([122, 124, 128], [242, 246, 248], clamp((h - 400) / 160, 0, 1));
  else if (h > 210) color = mix([92, 128, 84], [128, 122, 112], clamp((h - 210) / 190, 0, 1));
  else if (h < 86 && slope < 0.16) {
    const patch = hashCell(Math.floor(x / 330), Math.floor(z / 330));
    color = FIELD_COLORS[Math.floor(patch * FIELD_COLORS.length) % FIELD_COLORS.length];
    const townD = Math.hypot(x - TOWN.x, z - TOWN.z);
    if (townD < TOWN.radius) color = mix(color, [168, 158, 138], 0.55);
  } else color = mix([84, 142, 74], [116, 150, 88], valueNoise(x, z, 420));
  if (slope > 0.34) color = mix(color, [116, 106, 94], clamp((slope - 0.34) * 1.5, 0, 0.75));
  return color;
}

export function drawTerrain(ctx, cam, plane) {
  const cell = 66;
  const radius = 38;
  const centerX = Math.round((plane.pos[0] + cam.fwd[0] * 420) / cell) * cell;
  const centerZ = Math.round((plane.pos[2] + cam.fwd[2] * 420) / cell) * cell;
  const verts = [];
  for (let j = -radius; j <= radius; j++) {
    const row = [];
    for (let i = -radius; i <= radius; i++) {
      const x = centerX + i * cell;
      const z = centerZ + j * cell;
      const y = terrainHeight(x, z);
      row.push({ x, y, z, at: project(cam, [x, y, z]) });
    }
    verts.push(row);
  }
  const quads = [];
  for (let j = 0; j < radius * 2; j++) {
    for (let i = 0; i < radius * 2; i++) {
      const a = verts[j][i];
      const b = verts[j][i + 1];
      const c = verts[j + 1][i + 1];
      const d = verts[j + 1][i];
      if (!a.at || !b.at || !c.at || !d.at) continue;
      const depth = (a.at.z + b.at.z + c.at.z + d.at.z) / 4;
      if (depth > 4200) continue;
      quads.push({ a, b, c, d, depth });
    }
  }
  quads.sort((p, q) => q.depth - p.depth);
  for (const { a, b, c, d, depth } of quads) {
    const cx = (a.x + c.x) / 2;
    const cz = (a.z + c.z) / 2;
    const h = (a.y + b.y + c.y + d.y) / 4;
    const slope = Math.max(Math.abs(b.y - a.y), Math.abs(d.y - a.y)) / cell;
    // Cheap sun shading from the height gradient.
    const shade = clamp(0.86 + ((a.y - c.y) / cell) * 0.55 + ((d.y - b.y) / cell) * 0.3, 0.62, 1.14);
    const base = terrainColor(cx, cz, h, slope);
    const lit = [base[0] * shade, base[1] * shade, base[2] * shade];
    const fill = css(fogged(lit, depth));
    ctx.fillStyle = fill;
    ctx.strokeStyle = fill; // stroke in the same colour seals quad seams
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(a.at.x, a.at.y);
    ctx.lineTo(b.at.x, b.at.y);
    ctx.lineTo(c.at.x, c.at.y);
    ctx.lineTo(d.at.x, d.at.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function groundQuad(ctx, cam, corners, color) {
  const pts = corners.map((p) => project(cam, p));
  if (pts.some((p) => !p)) return null;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fill();
  return pts;
}

export function drawRunway(ctx, cam, time) {
  const y = 6.5;
  const hw = RUNWAY.halfWidth;
  const hl = RUNWAY.halfLength;
  // Apron and strip.
  groundQuad(ctx, cam, [[-86, y - 0.2, -hl - 60], [86, y - 0.2, -hl - 60],
    [86, y - 0.2, hl + 60], [-86, y - 0.2, hl + 60]], '#9aa08e');
  groundQuad(ctx, cam, [[-hw, y, -hl], [hw, y, -hl], [hw, y, hl], [-hw, y, hl]], '#3c4148');
  // Threshold piano keys at both ends.
  for (const end of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const x = i * 6.2;
      const z0 = end * (hl - 8);
      const z1 = end * (hl - 52);
      groundQuad(ctx, cam, [[x - 2, y + 0.15, z0], [x + 2, y + 0.15, z0],
        [x + 2, y + 0.15, z1], [x - 2, y + 0.15, z1]], '#eef1ea');
    }
  }
  // Centreline dashes and edge lines.
  for (let z = -hl + 80; z < hl - 70; z += 72) {
    groundQuad(ctx, cam, [[-1.6, y + 0.15, z], [1.6, y + 0.15, z],
      [1.6, y + 0.15, z + 38], [-1.6, y + 0.15, z + 38]], '#f2f4ec');
  }
  for (const side of [-1, 1]) {
    groundQuad(ctx, cam, [[side * (hw - 2.4), y + 0.12, -hl], [side * (hw - 0.6), y + 0.12, -hl],
      [side * (hw - 0.6), y + 0.12, hl], [side * (hw - 2.4), y + 0.12, hl]], '#dfe5da');
  }
  // Runway designator, read on final approach.
  const numAt = project(cam, [0, y + 0.3, -hl + 96]);
  const numTop = project(cam, [0, y + 0.3, -hl + 150]);
  if (numAt && numTop && numAt.z < 2400) {
    const size = clamp(30 * numAt.scale, 4, 64);
    ctx.save();
    ctx.translate(numAt.x, numAt.y);
    ctx.rotate(Math.atan2(numTop.y - numAt.y, numTop.x - numAt.x) + Math.PI / 2);
    ctx.fillStyle = 'rgba(240,244,236,0.92)';
    ctx.font = `800 ${size}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('36', 0, 0);
    ctx.restore();
  }
  // Edge lights, gently twinkling.
  for (let z = -hl; z <= hl; z += 78) {
    for (const side of [-1, 1]) {
      const at = project(cam, [side * (hw + 5), y + 1.6, z]);
      if (!at || at.z > 3200) continue;
      const r = clamp(1.7 * at.scale, 1, 5);
      const glow = 0.72 + 0.28 * Math.sin(time * 3 + z * 0.05 + side);
      ctx.fillStyle = `rgba(255,224,130,${glow})`;
      ctx.beginPath();
      ctx.arc(at.x, at.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  drawAirfieldBuildings(ctx, cam, time);
}

function boxFaces(ctx, cam, cx, baseY, cz, w, h, d, wall, roof, windows) {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;
  const y1 = baseY + h;
  const corners = {
    a: [x0, baseY, z0], b: [x1, baseY, z0], c: [x1, baseY, z1], e: [x0, baseY, z1],
    f: [x0, y1, z0], g: [x1, y1, z0], k: [x1, y1, z1], l: [x0, y1, z1],
  };
  const faces = [
    { pts: [corners.f, corners.g, corners.k, corners.l], color: roof, top: true },
    { pts: [corners.a, corners.b, corners.g, corners.f], color: wall, shade: 0.78, win: windows },
    { pts: [corners.b, corners.c, corners.k, corners.g], color: wall, shade: 1.02, win: windows },
    { pts: [corners.c, corners.e, corners.l, corners.k], color: wall, shade: 0.9, win: windows },
    { pts: [corners.e, corners.a, corners.f, corners.l], color: wall, shade: 0.68, win: windows },
  ];
  const drawn = [];
  for (const face of faces) {
    const projected = face.pts.map((p) => project(cam, p));
    if (projected.some((p) => !p)) continue;
    const depth = projected.reduce((sum, p) => sum + p.z, 0) / 4;
    drawn.push({ ...face, projected, depth });
  }
  drawn.sort((p, q) => q.depth - p.depth);
  for (const face of drawn) {
    const rgb = hexToRgb(face.color);
    const shade = face.top ? 1.06 : face.shade;
    const lit = [rgb[0] * shade, rgb[1] * shade, rgb[2] * shade];
    ctx.fillStyle = css(fogged(lit, face.depth));
    ctx.beginPath();
    ctx.moveTo(face.projected[0].x, face.projected[0].y);
    for (const p of face.projected.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fill();
    if (face.win && face.depth < 1500) drawWindows(ctx, face);
  }
  return corners;
}

function hexToRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function drawWindows(ctx, face) {
  const [bl, br, tr, tl] = face.projected;
  const floors = Math.max(1, Math.round(Math.abs(bl.y - tl.y) / 26));
  const cols = Math.max(1, Math.round(Math.hypot(br.x - bl.x, br.y - bl.y) / 30));
  ctx.fillStyle = 'rgba(255,214,120,0.85)';
  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const u = (c + 0.5) / cols;
      const v = (f + 0.55) / floors;
      const x = lerp(lerp(bl.x, br.x, u), lerp(tl.x, tr.x, u), v);
      const yy = lerp(lerp(bl.y, br.y, u), lerp(tl.y, tr.y, u), v);
      const s = clamp(120 / face.depth, 1.2, 5);
      ctx.fillRect(x - s / 2, yy - s * 0.7, s, s * 1.4);
    }
  }
}

function drawAirfieldBuildings(ctx, cam, time) {
  // Hangar, fuel shed and a windsock beside the strip.
  boxFaces(ctx, cam, -128, 6, -240, 86, 30, 120, '#b8c4c6', '#7d929c', false);
  boxFaces(ctx, cam, 118, 6, -330, 54, 22, 70, '#d8c9a4', '#a24a38', true);
  boxFaces(ctx, cam, 112, 6, 260, 44, 18, 58, '#c9d2c0', '#8c4a3a', true);
  const poleBase = project(cam, [58, 6, -420]);
  const poleTop = project(cam, [58, 34, -420]);
  if (poleBase && poleTop) {
    ctx.strokeStyle = '#e8ecec';
    ctx.lineWidth = clamp(0.8 * poleTop.scale, 1, 4);
    ctx.beginPath();
    ctx.moveTo(poleBase.x, poleBase.y);
    ctx.lineTo(poleTop.x, poleTop.y);
    ctx.stroke();
    const sway = Math.sin(time * 1.7) * 0.25;
    const sockEnd = project(cam, [58 + 17 * Math.cos(sway), 32.5, -420 + 17 * Math.sin(sway)]);
    if (sockEnd) {
      ctx.strokeStyle = '#e8762c';
      ctx.lineWidth = clamp(2.6 * poleTop.scale, 2, 9);
      ctx.beginPath();
      ctx.moveTo(poleTop.x, poleTop.y);
      ctx.lineTo(sockEnd.x, sockEnd.y);
      ctx.stroke();
    }
  }
}

export function drawTownAndTrees(ctx, cam, plane) {
  const houses = WORLD.houses
    .map((house) => ({ house, dist: Math.hypot(house.x - plane.pos[0], house.z - plane.pos[2]) }))
    .filter((entry) => entry.dist < 3400)
    .sort((a, b) => b.dist - a.dist);
  for (const { house } of houses) {
    const baseY = terrainHeight(house.x, house.z);
    const corners = boxFaces(ctx, cam, house.x, baseY, house.z,
      house.w, house.h, house.d, house.wall, house.roof, true);
    if (house.tower && corners) drawClockTowerTop(ctx, cam, house, baseY);
  }
  const trees = WORLD.trees
    .map((tree) => ({ tree, at: project(cam, [tree.x, tree.y, tree.z]) }))
    .filter((entry) => entry.at && entry.at.z < 1700)
    .sort((a, b) => b.at.z - a.at.z);
  for (const { tree, at } of trees) {
    const s = tree.size * at.scale;
    if (s < 2.5) continue;
    const green = mix([38, 96, 52], [74, 138, 66], tree.tone);
    ctx.fillStyle = css(fogged([92, 66, 44], at.z));
    ctx.fillRect(at.x - s * 0.05, at.y - s * 0.32, s * 0.1, s * 0.32);
    ctx.fillStyle = css(fogged(green, at.z));
    for (let tier = 0; tier < 3; tier++) {
      const w = s * (0.62 - tier * 0.16);
      const base = at.y - s * (0.24 + tier * 0.3);
      ctx.beginPath();
      ctx.moveTo(at.x - w / 2, base);
      ctx.lineTo(at.x + w / 2, base);
      ctx.lineTo(at.x, base - s * 0.52);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawClockTowerTop(ctx, cam, house, baseY) {
  const topY = baseY + house.h;
  const apex = project(cam, [house.x, topY + 34, house.z]);
  const corners = [
    [house.x - house.w / 2, topY, house.z - house.d / 2],
    [house.x + house.w / 2, topY, house.z - house.d / 2],
    [house.x + house.w / 2, topY, house.z + house.d / 2],
    [house.x - house.w / 2, topY, house.z + house.d / 2],
  ].map((p) => project(cam, p));
  if (!apex || corners.some((p) => !p)) return;
  ctx.fillStyle = '#4d6d7d';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(corners[i].x, corners[i].y);
    ctx.lineTo(corners[(i + 1) % 4].x, corners[(i + 1) % 4].y);
    ctx.lineTo(apex.x, apex.y);
    ctx.closePath();
    ctx.fill();
  }
  const clock = project(cam, [house.x, topY - 18, house.z - house.d / 2 - 0.4]);
  if (clock && clock.z < 2600) {
    const r = clamp(9 * clock.scale, 2, 26);
    ctx.fillStyle = '#f6efdc';
    ctx.beginPath();
    ctx.arc(clock.x, clock.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#33424c';
    ctx.lineWidth = Math.max(1, r * 0.12);
    ctx.beginPath();
    ctx.moveTo(clock.x, clock.y);
    ctx.lineTo(clock.x, clock.y - r * 0.72);
    ctx.moveTo(clock.x, clock.y);
    ctx.lineTo(clock.x + r * 0.55, clock.y + r * 0.2);
    ctx.stroke();
  }
}

export function drawRings(ctx, cam, missionState, time) {
  const mission = currentMission(missionState);
  mission.rings.forEach((ring, index) => {
    if (index < missionState.ringIndex) return;
    const isNext = index === missionState.ringIndex;
    const right = [Math.cos(ring.heading), 0, -Math.sin(ring.heading)];
    const pulse = isNext ? 1 + Math.sin(time * 3.4) * 0.025 : 1;
    const points = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const p = [
        ring.pos[0] + right[0] * Math.cos(a) * ring.radius * pulse,
        ring.pos[1] + Math.sin(a) * ring.radius * pulse,
        ring.pos[2] + right[2] * Math.cos(a) * ring.radius * pulse,
      ];
      points.push(project(cam, p));
    }
    if (points.some((p) => !p)) return;
    const center = project(cam, ring.pos);
    if (!center) return;
    if (isNext) {
      // A soft pillar of light so the next ring is findable at a glance.
      const foot = project(cam, [ring.pos[0], terrainHeight(ring.pos[0], ring.pos[2]), ring.pos[2]]);
      if (foot) {
        ctx.strokeStyle = 'rgba(255,205,92,0.17)';
        ctx.lineWidth = clamp(7 * center.scale, 2, 15);
        ctx.beginPath();
        ctx.moveTo(center.x, center.y);
        ctx.lineTo(foot.x, foot.y);
        ctx.stroke();
      }
    }
    const width = clamp((isNext ? 3.4 : 2.2) * center.scale, 2, isNext ? 17 : 10);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = isNext ? 'rgba(255,170,40,0.45)' : 'rgba(120,220,205,0.30)';
    ctx.lineWidth = width * 2.1;
    strokeRingPath(ctx, points);
    ctx.strokeStyle = isNext ? '#ffb62e' : 'rgba(140,228,214,0.85)';
    ctx.lineWidth = width;
    strokeRingPath(ctx, points);
    ctx.strokeStyle = isNext ? '#fff3cf' : 'rgba(240,255,250,0.8)';
    ctx.lineWidth = Math.max(1, width * 0.34);
    strokeRingPath(ctx, points);
    // Pennant flags at the top of the hoop.
    const top = points[10];
    if (top && center.z < 2200) {
      const s = clamp(7 * center.scale, 3, 30);
      ctx.fillStyle = isNext ? '#d84a35' : '#3f8f84';
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(top.x + s, top.y + s * 0.32);
      ctx.lineTo(top.x, top.y + s * 0.64);
      ctx.closePath();
      ctx.fill();
    }
  });
}

function strokeRingPath(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.stroke();
}
