// render-aircraft.js — the mail plane as a small 3D model: tapered
// fuselage, high wing with red tips, glass canopy, spinning propeller,
// tail feathers, landing gear and navigation lights. Faces are shaded
// by the sun and painter-sorted, so banking reads as real volume.

import { clamp, project, orientationBasis, add, scale, sub, cross, normalize, dot } from './camera.js';
import { SUN_DIR } from './world.js';

const CREAM = [243, 231, 205];
const VERMILION = [205, 68, 44];
const TEAL = [38, 116, 122];
const GLASS = [96, 168, 205];
const DARK = [44, 48, 54];

function shaded(color, normal, depth) {
  const light = clamp(0.58 + dot(normal, normalize(SUN_DIR)) * 0.62, 0.34, 1.16);
  const fog = clamp((depth - 650) / 2300, 0, 0.85);
  const rgb = color.map((c, i) => {
    const lit = c * light;
    return Math.round(lit + ([168, 205, 224][i] - lit) * fog);
  });
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

export function drawAircraft(ctx, cam, plane, options = {}) {
  const basis = orientationBasis(plane.heading, plane.pitch, plane.roll);
  const toWorld = ([x, y, z]) => add(plane.pos,
    add(add(scale(basis.right, x), scale(basis.up, y)), scale(basis.fwd, z)));
  const faces = [];
  const addFace = (localPts, color) => {
    const world = localPts.map(toWorld);
    const projected = world.map((p) => project(cam, p));
    if (projected.some((p) => !p)) return;
    const normal = normalize(cross(sub(world[1], world[0]), sub(world[2], world[0])));
    const depth = projected.reduce((sum, p) => sum + p.z, 0) / projected.length;
    faces.push({ projected, color, normal, depth });
  };
  const addLine = (a, b, color, widthM) => {
    const pa = project(cam, toWorld(a));
    const pb = project(cam, toWorld(b));
    if (!pa || !pb) return;
    faces.push({ line: [pa, pb], color, width: clamp(widthM * pa.scale, 1, 14),
      depth: (pa.z + pb.z) / 2 - 0.05 });
  };

  drawFuselage(addFace, options.cockpit);
  if (!options.cockpit) {
    drawWing(addFace);
    drawTail(addFace);
    drawCanopy(addFace);
    drawLandingGear(addFace, addLine);
  }
  drawPropeller(addFace, addLine, plane.propAngle, options.cockpit);

  faces.sort((a, b) => b.depth - a.depth);
  for (const face of faces) {
    if (face.line) {
      ctx.strokeStyle = face.color;
      ctx.lineWidth = face.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(face.line[0].x, face.line[0].y);
      ctx.lineTo(face.line[1].x, face.line[1].y);
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = shaded(face.color, face.normal, face.depth);
    ctx.beginPath();
    ctx.moveTo(face.projected[0].x, face.projected[0].y);
    for (const p of face.projected.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,52,38,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  if (!options.cockpit) drawNavLights(ctx, cam, toWorld, plane.time);
  drawPropDisc(ctx, cam, toWorld);
}

function drawFuselage(addFace, cockpit) {
  // [z, radius, centre height] from spinner backplate to tail tip.
  const sections = [
    [7.1, 0.34, 0.1], [6.3, 1.02, 0.08], [4.6, 1.42, 0.12], [2.2, 1.58, 0.16],
    [-0.6, 1.52, 0.2], [-3.2, 1.24, 0.34], [-5.4, 0.86, 0.5], [-7.0, 0.5, 0.62],
    [-7.8, 0.2, 0.7],
  ];
  const sides = 12;
  const ringPoint = (section, i) => {
    const a = (i / sides) * Math.PI * 2;
    return [Math.cos(a) * section[1], section[2] + Math.sin(a) * section[1] * 0.92, section[0]];
  };
  for (let s = 0; s < sections.length - 1; s++) {
    if (cockpit && sections[s + 1][0] < 3.2) continue; // cowling only from the seat
    for (let i = 0; i < sides; i++) {
      const aMid = ((i + 0.5) / sides) * Math.PI * 2;
      const upness = Math.sin(aMid);
      let color = CREAM;
      if (s === 0) color = VERMILION;                       // cowling
      else if (Math.abs(upness) < 0.34) color = TEAL;       // cheatline band
      else if (upness < -0.55) color = [222, 205, 172];     // shaded belly tone
      addFace([
        ringPoint(sections[s], i), ringPoint(sections[s], i + 1),
        ringPoint(sections[s + 1], i + 1), ringPoint(sections[s + 1], i),
      ], color);
    }
  }
  // Cabin windows as dark glass panels on both flanks.
  if (!cockpit) {
    for (const side of [-1, 1]) {
      addFace([
        [side * 1.5, 0.95, 2.9], [side * 1.56, 0.95, 1.5],
        [side * 1.56, 0.25, 1.5], [side * 1.5, 0.25, 2.9],
      ], GLASS);
      addFace([
        [side * 1.52, 0.9, 1.2], [side * 1.5, 0.9, 0.1],
        [side * 1.5, 0.28, 0.1], [side * 1.52, 0.28, 1.2],
      ], GLASS);
    }
  }
}

function drawWing(addFace) {
  // High wing with dihedral, split so the outer panels can be red tips.
  const panels = [
    { x0: -8.8, x1: -6.9, color: VERMILION },
    { x0: -6.9, x1: 0, color: CREAM },
    { x0: 0, x1: 6.9, color: CREAM },
    { x0: 6.9, x1: 8.8, color: VERMILION },
  ];
  const yAt = (x) => 1.28 + Math.abs(x) * 0.075;
  for (const panel of panels) {
    const lead0 = [panel.x0, yAt(panel.x0), 1.75 - Math.abs(panel.x0) * 0.05];
    const lead1 = [panel.x1, yAt(panel.x1), 1.75 - Math.abs(panel.x1) * 0.05];
    const trail1 = [panel.x1, yAt(panel.x1) - 0.1, -0.95 + Math.abs(panel.x1) * 0.04];
    const trail0 = [panel.x0, yAt(panel.x0) - 0.1, -0.95 + Math.abs(panel.x0) * 0.04];
    addFace([lead0, lead1, trail1, trail0], panel.color);                       // top
    addFace([lead1, lead0, trail0, trail1].map(([x, y, z]) => [x, y - 0.3, z]),
      panel.color === CREAM ? [226, 212, 182] : VERMILION);                    // underside
    addFace([lead0, lead1,
      [lead1[0], lead1[1] - 0.3, lead1[2]], [lead0[0], lead0[1] - 0.3, lead0[2]]], TEAL);
  }
  // Postal roundels on the upper wing.
  for (const side of [-1, 1]) {
    const cx = side * 4.6;
    const pts = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const x = cx + Math.cos(a) * 1.05;
      pts.push([x, yAt(x) + 0.03, 0.42 + Math.sin(a) * 1.05]);
    }
    addFace(pts, TEAL);
    const inner = pts.map(([x, y, z]) => [cx + (x - cx) * 0.45, y + 0.02, 0.42 + (z - 0.42) * 0.45]);
    addFace(inner, VERMILION);
  }
  // Wing struts down to the fuselage.
  for (const side of [-1, 1]) {
    addFace([[side * 1.2, -0.7, 1.1], [side * 1.35, -0.7, 0.8],
      [side * 4.4, yAt(4.4) - 0.25, 0.7], [side * 4.4, yAt(4.4) - 0.25, 1.0]], DARK);
  }
}

function drawTail(addFace) {
  const y = 0.78;
  addFace([[-3.1, y, -6.1], [3.1, y, -6.1], [2.7, y, -7.7], [-2.7, y, -7.7]], CREAM);
  addFace([[-3.1, y - 0.18, -6.1], [-2.7, y - 0.18, -7.7],
    [2.7, y - 0.18, -7.7], [3.1, y - 0.18, -6.1]], [226, 212, 182]);
  for (const side of [-1, 1]) {
    addFace([[side * 2.45, y + 0.02, -6.25], [side * 3.05, y + 0.02, -6.25],
      [side * 2.68, y + 0.02, -7.6], [side * 2.2, y + 0.02, -7.6]], VERMILION);
  }
  // Fin and rudder, extruded with a little thickness.
  const fin = [[0, 0.8, -5.2], [0, 3.15, -6.15], [0, 3.3, -7.0], [0, 0.85, -7.85]];
  for (const side of [-0.13, 0.13]) {
    addFace(fin.map(([x, yy, z]) => [x + side, yy, z]), side > 0 ? VERMILION : [178, 56, 38]);
  }
  addFace([[0.14, 2.5, -6.45], [0.14, 2.5, -7.35], [0.14, 1.35, -7.7], [0.14, 1.35, -6.7]], CREAM);
  addFace([[-0.14, 2.5, -7.35], [-0.14, 2.5, -6.45], [-0.14, 1.35, -6.7], [-0.14, 1.35, -7.7]], CREAM);
}

function drawCanopy(addFace) {
  // A faceted glasshouse over the cabin, brightest where it catches sun.
  const sections = [
    [3.3, 0.72, 1.06], [2.5, 1.18, 1.42], [1.2, 1.3, 1.55], [0.0, 1.16, 1.46], [-0.9, 0.7, 1.2],
  ];
  const steps = 7;
  const point = (section, i) => {
    const a = (i / steps) * Math.PI;
    return [Math.cos(a) * section[1], section[2] + Math.sin(a) * 0.78, section[0]];
  };
  for (let s = 0; s < sections.length - 1; s++) {
    for (let i = 0; i < steps; i++) {
      const tone = i >= 2 && i <= 4 ? [150, 205, 232] : GLASS;
      addFace([point(sections[s], i), point(sections[s], i + 1),
        point(sections[s + 1], i + 1), point(sections[s + 1], i)], tone);
    }
  }
}

function drawLandingGear(addFace, addLine) {
  for (const side of [-1, 1]) {
    addLine([side * 1.15, -1.15, 2.5], [side * 1.95, -2.75, 2.35], DARK, 0.34);
    addLine([side * 1.15, -1.15, 1.3], [side * 1.95, -2.75, 2.35], DARK, 0.3);
    // Wheel with a cream hubcap, drawn as a faceted disc.
    const wheel = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      wheel.push([side * 1.98, -2.95 + Math.sin(a) * 0.78, 2.35 + Math.cos(a) * 0.78]);
    }
    addFace(wheel, [34, 36, 40]);
    const hub = wheel.map(([x, y, z]) => [x + side * 0.06, -2.95 + (y + 2.95) * 0.42, 2.35 + (z - 2.35) * 0.42]);
    addFace(hub, CREAM);
    // Wheel spat fairing in postal red.
    addFace([[side * 1.86, -2.1, 3.25], [side * 1.86, -2.05, 1.45],
      [side * 1.86, -2.8, 1.55], [side * 1.86, -2.85, 3.15]], VERMILION);
  }
  addLine([0, 0.05, -7.3], [0, -0.75, -7.55], DARK, 0.22);
}

function drawPropeller(addFace, addLine, propAngle, cockpit) {
  // Spinner cone.
  const base = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    base.push([Math.cos(a) * 0.52, 0.1 + Math.sin(a) * 0.52, 7.25]);
  }
  for (let i = 0; i < 10; i++) {
    addFace([base[i], base[(i + 1) % 10], [0, 0.1, 8.35]], VERMILION);
  }
  // Two blades at the current rotation, with pale tips. From the seat
  // they are a blur, so only the translucent disc is drawn there.
  for (const flip of cockpit ? [] : [0, Math.PI]) {
    const a = propAngle + flip;
    const dir = [Math.cos(a), Math.sin(a)];
    const side = [-dir[1] * 0.24, dir[0] * 0.24];
    const root = [dir[0] * 0.45, 0.1 + dir[1] * 0.45, 7.32];
    const tip = [dir[0] * 3.55, 0.1 + dir[1] * 3.55, 7.32];
    addFace([
      [root[0] + side[0], root[1] + side[1], 7.32],
      [tip[0] + side[0] * 0.55, tip[1] + side[1] * 0.55, 7.32],
      [tip[0] - side[0] * 0.55, tip[1] - side[1] * 0.55, 7.32],
      [root[0] - side[0], root[1] - side[1], 7.32],
    ], [58, 44, 34]);
    const tipInner = [dir[0] * 3.05, 0.1 + dir[1] * 3.05, 7.34];
    addFace([
      [tipInner[0] + side[0] * 0.62, tipInner[1] + side[1] * 0.62, 7.34],
      [tip[0] + side[0] * 0.55, tip[1] + side[1] * 0.55, 7.34],
      [tip[0] - side[0] * 0.55, tip[1] - side[1] * 0.55, 7.34],
      [tipInner[0] - side[0] * 0.62, tipInner[1] - side[1] * 0.62, 7.34],
    ], [246, 214, 110]);
  }
  if (!cockpit) {
    // Antenna mast and aerial wire to the fin.
    addLine([0, 1.75, -0.4], [0, 2.5, -0.75], DARK, 0.12);
    addLine([0, 2.5, -0.75], [0, 3.05, -6.3], [60, 60, 60], 0.045);
  }
}

function drawPropDisc(ctx, cam, toWorld) {
  const pts = [];
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    pts.push(project(cam, toWorld([Math.cos(a) * 3.55, 0.1 + Math.sin(a) * 3.55, 7.3])));
  }
  if (pts.some((p) => !p)) return;
  ctx.fillStyle = 'rgba(230,238,240,0.10)';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(240,246,248,0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawNavLights(ctx, cam, toWorld, time) {
  const lights = [
    { at: [-8.85, 1.95, 0.6], color: '255,70,60' },
    { at: [8.85, 1.95, 0.6], color: '80,255,140' },
    { at: [0, 0.75, -7.9], color: '255,250,230' },
  ];
  const blink = 0.55 + 0.45 * Math.sin(time * 5.2);
  for (const light of lights) {
    const at = project(cam, toWorld(light.at));
    if (!at) continue;
    const r = clamp(0.42 * at.scale, 2, 9);
    const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, r * 3.2);
    glow.addColorStop(0, `rgba(${light.color},${0.85 * blink})`);
    glow.addColorStop(1, `rgba(${light.color},0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(at.x, at.y, r * 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(${light.color},1)`;
    ctx.beginPath();
    ctx.arc(at.x, at.y, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}
