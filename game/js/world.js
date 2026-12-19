// world.js — the valley itself: terrain height, the river, the town,
// trees, clouds and the home runway. Everything is deterministic, built
// from seeded hashes, so the valley is identical on every flight.

import { clamp, lerp } from './camera.js';

export const RUNWAY = { x: 0, halfWidth: 24, halfLength: 470, headingDeg: 360 };
export const TOWN = { x: 820, z: -460, radius: 430 };
export const SUN_DIR = [-0.45, 0.72, 0.38];

function hash2(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// Smooth value noise in [0,1], sampled in world metres.
export function valueNoise(x, z, cell) {
  const gx = x / cell;
  const gz = z / cell;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}

const smooth = (lo, hi, v) => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

// The river wanders down the west side of the valley.
export function riverCenterX(z) {
  return -560 + 330 * Math.sin(z / 820) + 120 * Math.sin(z / 310 + 1.7);
}
export function riverDistance(x, z) {
  return Math.abs(x - riverCenterX(z));
}

export function terrainHeight(x, z) {
  const dist = Math.hypot(x, z);
  const rolling = valueNoise(x, z, 760) * 64 + valueNoise(x + 900, z - 400, 280) * 20;
  const ridge = 1 - Math.abs(2 * valueNoise(x - 300, z + 700, 950) - 1);
  const mountains = smooth(1500, 3400, dist) * (120 + ridge * ridge * 430);
  let h = 8 + rolling + mountains;
  // Carve the river channel.
  const rd = riverDistance(x, z);
  h = lerp(2.5, h, smooth(26, 120, rd));
  // Flatten the town plateau and the airfield apron.
  const townD = Math.hypot(x - TOWN.x, z - TOWN.z);
  h = lerp(15, h, smooth(TOWN.radius * 0.72, TOWN.radius * 1.25, townD));
  const fieldD = Math.max(Math.abs(x) / 190, Math.abs(z) / 720);
  h = lerp(6, h, smooth(0.85, 1.9, fieldD));
  return h;
}

export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth && Math.abs(z) <= RUNWAY.halfLength;
}

// Seeded generator so trees, houses and clouds never move between runs.
function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HOUSE_WALLS = ['#e8dcc4', '#d9c8a9', '#cdb894', '#e3d3b8', '#d6b48c', '#c9d2c0'];
const HOUSE_ROOFS = ['#a24a38', '#8c4a3a', '#b05a3c', '#7a4a42', '#96604a'];

export function buildTown() {
  const rand = mulberry(20261219);
  const houses = [];
  for (let street = -3; street <= 3; street++) {
    for (let lot = -5; lot <= 5; lot++) {
      if (rand() < 0.18) continue;
      const x = TOWN.x + street * 96 + (rand() - 0.5) * 26;
      const z = TOWN.z + lot * 82 + (rand() - 0.5) * 22;
      const tall = Math.abs(street) <= 1 && Math.abs(lot) <= 1;
      houses.push({
        x, z,
        w: 30 + rand() * 22,
        d: 30 + rand() * 22,
        h: tall ? 52 + rand() * 46 : 17 + rand() * 26,
        wall: HOUSE_WALLS[Math.floor(rand() * HOUSE_WALLS.length)],
        roof: HOUSE_ROOFS[Math.floor(rand() * HOUSE_ROOFS.length)],
        seed: rand(),
      });
    }
  }
  // The clock tower: the town's landmark, easy to navigate by.
  houses.push({ x: TOWN.x + 8, z: TOWN.z + 6, w: 30, d: 30, h: 118,
    wall: '#e6d7b4', roof: '#5d7d8c', seed: 0.5, tower: true });
  return houses;
}

export function buildTrees() {
  const rand = mulberry(77123);
  const trees = [];
  let guard = 0;
  while (trees.length < 340 && guard++ < 6000) {
    const x = (rand() - 0.5) * 5600;
    const z = (rand() - 0.5) * 5600;
    if (Math.abs(x) < 210 && Math.abs(z) < 760) continue;
    if (Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.radius) continue;
    if (riverDistance(x, z) < 55) continue;
    const y = terrainHeight(x, z);
    if (y > 300) continue;
    trees.push({ x, z, y, size: 13 + rand() * 15, tone: rand() });
  }
  return trees;
}

export function buildClouds() {
  const rand = mulberry(4451);
  const clouds = [];
  for (let i = 0; i < 30; i++) {
    clouds.push({
      x: (rand() - 0.5) * 9000,
      y: 560 + rand() * 320,
      z: (rand() - 0.5) * 9000,
      r: 130 + rand() * 230,
      puffs: 4 + Math.floor(rand() * 4),
      seed: rand() * 10,
    });
  }
  return clouds;
}

export const WORLD = {
  houses: buildTown(),
  trees: buildTrees(),
  clouds: buildClouds(),
};
