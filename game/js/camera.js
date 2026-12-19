// camera.js — vector helpers, flight orientation basis, chase/cockpit
// camera placement and the perspective projection every renderer shares.
// World axes: x east, y up, z north. Heading 0 is north, +90 is east.

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export function normalize(a) {
  const n = length(a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
}

// Right / up / forward basis for a heading, pitch and roll (radians).
// Positive roll banks right: the right wing drops and the nose turns east
// of north. Positive pitch raises the nose.
export function orientationBasis(heading, pitch, roll) {
  const cp = Math.cos(pitch);
  const fwd = [Math.sin(heading) * cp, Math.sin(pitch), Math.cos(heading) * cp];
  const flatRight = normalize(cross([0, 1, 0], fwd));
  const flatUp = cross(fwd, flatRight);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const right = add(scale(flatRight, cr), scale(flatUp, -sr));
  const up = add(scale(flatRight, sr), scale(flatUp, cr));
  return { right, up, fwd };
}

// A camera is a position plus a basis; project() maps world to screen.
export function makeCamera(pos, heading, pitch, roll, width, height) {
  const basis = orientationBasis(heading, pitch, roll);
  return {
    pos, ...basis, width, height,
    cx: width / 2, cy: height / 2,
    focal: height * 0.86,
  };
}

export function project(cam, point) {
  const d = sub(point, cam.pos);
  const z = dot(d, cam.fwd);
  if (z < 2.5) return null;
  const x = dot(d, cam.right);
  const y = dot(d, cam.up);
  return {
    x: cam.cx + (x / z) * cam.focal,
    y: cam.cy - (y / z) * cam.focal,
    z,
    scale: cam.focal / z,
  };
}

// Chase camera: behind, above and a touch to starboard of the plane so
// the fuselage reads in three-quarter view. It follows a damped heading
// and only part of the roll, so it never fights the pilot in a turn.
export function chaseCamera(plane, view, width, height) {
  const basis = orientationBasis(view.heading, view.pitch * 0.55, view.roll * 0.45);
  const back = scale(basis.fwd, -36);
  const pos = add(add(plane.pos, back), add(scale(basis.up, 11), scale(basis.right, 5)));
  return makeCamera(pos, view.heading, view.pitch * 0.55 - 0.045, view.roll * 0.45, width, height);
}

// Cockpit camera: at the pilot's eyes, full roll, nose and panel in frame.
export function cockpitCamera(plane, width, height) {
  const basis = orientationBasis(plane.heading, plane.pitch, plane.roll);
  const pos = add(plane.pos, add(scale(basis.fwd, 0.4), scale(basis.up, 2.55)));
  return makeCamera(pos, plane.heading, plane.pitch, plane.roll, width, height);
}

// Screen-space bearing helper for the target arrow: which way to turn.
export function relativeBearing(plane, target) {
  const dx = target[0] - plane.pos[0];
  const dz = target[2] - plane.pos[2];
  return wrapAngle(Math.atan2(dx, dz) - plane.heading);
}
