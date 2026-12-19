// flight-model.js — how the mail plane flies: throttle, pitch and roll
// discipline, stall, fuel burn, ring crossings, landings and crashes.
// Pure state stepping; rendering and input live in their own files.

import { clamp, orientationBasis, wrapAngle, dot, sub } from './camera.js';
import { terrainHeight, onRunway } from './world.js';
import { MISSIONS, currentMission } from './missions.js';

export const STALL_SPEED = 28; // m/s, about 55 knots

export function freshPlane() {
  return {
    pos: [0, 300, -1080],
    heading: 0,
    pitch: 0.02,
    roll: 0,
    speed: 62,
    throttle: 0.68,
    fuel: 100,
    damage: 0,
    verticalSpeed: 0,
    stalled: false,
    landed: false,
    crashed: false,
    crashReason: '',
    propAngle: 0,
    time: 0,
  };
}

export const knots = (plane) => plane.speed * 1.944;
export const altitudeFt = (plane) => Math.max(0, (plane.pos[1] - 6) * 3.281);
export const headingDeg = (plane) =>
  ((Math.round((plane.heading * 180) / Math.PI) % 360) + 360) % 360;

function banner(missionState, plane, text, seconds = 3.2) {
  missionState.banner = text;
  missionState.bannerUntil = plane.time + seconds;
}

function checkRingCrossing(plane, missionState, prevPos, events) {
  const mission = currentMission(missionState);
  const target = mission.rings[missionState.ringIndex];
  if (!target || plane.landed) return;
  const normal = [Math.sin(target.heading), 0, Math.cos(target.heading)];
  const before = dot(sub(prevPos, target.pos), normal);
  const after = dot(sub(plane.pos, target.pos), normal);
  if (before === 0 || Math.sign(before) === Math.sign(after)) return;
  const t = Math.abs(before) / (Math.abs(before) + Math.abs(after));
  const crossPoint = [
    prevPos[0] + (plane.pos[0] - prevPos[0]) * t,
    prevPos[1] + (plane.pos[1] - prevPos[1]) * t,
    prevPos[2] + (plane.pos[2] - prevPos[2]) * t,
  ];
  const offCenter = Math.hypot(
    crossPoint[0] - target.pos[0],
    crossPoint[1] - target.pos[1],
    crossPoint[2] - target.pos[2],
  );
  if (offCenter > target.radius) {
    banner(missionState, plane, 'Missed the ring — circle back through it', 2.4);
    events.push({ type: 'miss' });
    return;
  }
  const centered = offCenter < target.radius * 0.38;
  let points = centered ? 160 : 100;
  let note = centered ? 'Dead centre! +160' : 'Ring threaded +100';
  if (mission.lowBonusBelowFt && altitudeFt(plane) < mission.lowBonusBelowFt) {
    points += 50;
    note += ' · low bonus +50';
  }
  missionState.score += points;
  missionState.ringsCleared += 1;
  missionState.ringIndex += 1;
  events.push({ type: 'ring', centered });
  if (missionState.ringIndex >= mission.rings.length) {
    missionState.index += 1;
    missionState.ringIndex = 0;
    const next = MISSIONS[missionState.index];
    banner(missionState, plane,
      next ? `${mission.name} complete! Next: ${next.name}` : 'All sorties complete!', 4.5);
    events.push({ type: 'mission' });
  } else {
    banner(missionState, plane, note, 2.2);
  }
}

function touchdown(plane, missionState, events) {
  const groundY = terrainHeight(plane.pos[0], plane.pos[2]);
  const headingOff = Math.abs(wrapAngle(plane.heading));
  const gentle = plane.verticalSpeed > -5.5;
  const flat = Math.abs(plane.roll) < 0.24;
  const slowEnough = plane.speed < 46;
  if (onRunway(plane.pos[0], plane.pos[2]) && gentle && flat && slowEnough) {
    plane.landed = true;
    plane.pos[1] = groundY + 2.4;
    plane.pitch = 0;
    plane.roll = 0;
    const mission = currentMission(missionState);
    if (mission.landing && headingOff < 0.55 && !missionState.finished) {
      const grade = plane.verticalSpeed > -2.2 && Math.abs(plane.pos[0]) < 9
        ? 'Feather landing on the centreline'
        : plane.verticalSpeed > -3.8 ? 'Smooth landing' : 'Firm arrival, but down safely';
      const points = plane.verticalSpeed > -2.2 ? 400 : plane.verticalSpeed > -3.8 ? 300 : 200;
      missionState.score += points;
      missionState.landingGrade = grade;
      missionState.finished = true;
      banner(missionState, plane, `${grade} · +${points} · mail delivered!`, 6);
      events.push({ type: 'complete' });
    } else {
      banner(missionState, plane, 'Touchdown — refuelling and patching up', 3.5);
      events.push({ type: 'landed' });
    }
    return;
  }
  if (onRunway(plane.pos[0], plane.pos[2]) && plane.verticalSpeed > -9 && plane.speed < 62) {
    // A hard arrival on the strip: damage, a bounce, and a second chance.
    plane.damage += 34;
    plane.pos[1] = groundY + 7;
    plane.pitch = Math.max(plane.pitch, 0.1);
    plane.speed *= 0.82;
    banner(missionState, plane,
      plane.damage >= 68 ? 'Airframe badly bent — land gently!' : 'Hard bounce! Ease her down slower', 3);
    events.push({ type: 'bounce' });
    if (plane.damage >= 100) crash(plane, missionState, events, 'The airframe gave up after one bounce too many.');
    return;
  }
  const reason = onRunway(plane.pos[0], plane.pos[2])
    ? 'Came in too fast and too steep for the strip.'
    : 'Flew into the valley floor.';
  crash(plane, missionState, events, reason);
}

function crash(plane, missionState, events, reason) {
  plane.crashed = true;
  plane.crashReason = reason;
  plane.speed = 0;
  banner(missionState, plane, `Down: ${reason} Press R to fly again.`, 8);
  events.push({ type: 'crash' });
}

// input: { pitch, roll, throttle } each in [-1, 1], plus brake boolean.
// Positive pitch input climbs; positive roll banks right.
export function stepFlight(plane, missionState, input, dt) {
  const events = [];
  if (plane.crashed) return events;
  plane.time += dt;
  const prevPos = [...plane.pos];

  plane.throttle = clamp(plane.throttle + input.throttle * dt * 0.55, 0, 1);
  const power = plane.fuel > 0 ? plane.throttle : 0;
  plane.fuel = clamp(plane.fuel - dt * (0.05 + power * 0.34), 0, 100);
  plane.propAngle += dt * (6 + power * 46);

  if (plane.landed) {
    // Rollout, refuel, repair; throttle up and pull to lift off again.
    plane.fuel = clamp(plane.fuel + dt * 14, 0, 100);
    plane.damage = clamp(plane.damage - dt * 9, 0, 100);
    plane.speed = clamp(plane.speed + (power * 13 - 3.2 - plane.speed * 0.06) * dt, 0, 70);
    plane.heading += input.roll * dt * 0.22 * clamp(plane.speed / 18, 0, 1);
    const basis = orientationBasis(plane.heading, 0, 0);
    plane.pos[0] += basis.fwd[0] * plane.speed * dt;
    plane.pos[2] += basis.fwd[2] * plane.speed * dt;
    plane.pos[1] = terrainHeight(plane.pos[0], plane.pos[2]) + 2.4;
    plane.verticalSpeed = 0;
    if (plane.speed > 33 && input.pitch > 0.25) {
      plane.landed = false;
      plane.pitch = 0.16;
      banner(missionState, plane, 'Airborne again', 1.8);
      events.push({ type: 'takeoff' });
    } else if (!onRunway(plane.pos[0], plane.pos[2]) && plane.speed > 26) {
      crash(plane, missionState, events, 'Ran off the end of the strip at speed.');
    }
    return events;
  }

  // Pitch and roll answer at every speed, but sluggishly when slow.
  // The stick sets a target attitude: hold W to climb at a steady angle,
  // release and she settles back to level flight on her own.
  const authority = clamp(plane.speed / 55, 0.35, 1.15);
  const targetPitch = input.pitch > 0 ? input.pitch * 0.46 : input.pitch * 0.52;
  plane.pitch += (targetPitch - plane.pitch) * Math.min(1, dt * 2.7 * authority);
  plane.pitch = clamp(plane.pitch, -0.58, 0.52);
  const targetRoll = input.roll * 1.02;
  plane.roll += (targetRoll - plane.roll) * Math.min(1, dt * 3.4 * authority);
  plane.heading = wrapAngle(
    plane.heading + (Math.tan(plane.roll) * 14.5 * dt) / Math.max(plane.speed, 26),
  );

  const drag = 0.0022 * plane.speed * plane.speed;
  const accel = power * 16.5 - drag - 9.4 * Math.sin(plane.pitch) - (input.brake ? 9 : 0);
  plane.speed = clamp(plane.speed + accel * dt, 9, 96);

  plane.stalled = plane.speed < STALL_SPEED;
  if (plane.stalled) {
    plane.pitch = clamp(plane.pitch - dt * 0.55, -0.58, 0.52); // nose drops
    if (Math.random() < dt * 0.5) events.push({ type: 'stall' });
  }

  const basis = orientationBasis(plane.heading, plane.pitch, plane.roll);
  const sink = plane.stalled ? (STALL_SPEED - plane.speed) * 0.42 : 0;
  plane.verticalSpeed = basis.fwd[1] * plane.speed - sink;
  plane.pos[0] += basis.fwd[0] * plane.speed * dt;
  plane.pos[1] += plane.verticalSpeed * dt;
  plane.pos[2] += basis.fwd[2] * plane.speed * dt;
  plane.pos[1] = Math.min(plane.pos[1], 1500);
  // Soft valley walls: nudge a wandering pilot back toward the post run.
  const dist = Math.hypot(plane.pos[0], plane.pos[2]);
  if (dist > 5200) {
    plane.pos[0] *= 5200 / dist;
    plane.pos[2] *= 5200 / dist;
    banner(missionState, plane, 'Edge of the valley — turn back to the rings', 2.5);
  }

  checkRingCrossing(plane, missionState, prevPos, events);

  const groundY = terrainHeight(plane.pos[0], plane.pos[2]);
  if (plane.pos[1] <= groundY + 2.4) touchdown(plane, missionState, events);
  return events;
}
