// main.js — boot, game state, the frame loop and render order for
// Sky Ring Courier. Physics, world, aircraft and HUD each live in
// their own module; this file only conducts them.

import { clamp, wrapAngle, chaseCamera, cockpitCamera } from './camera.js';
import { freshPlane, stepFlight } from './flight-model.js';
import { freshMissionState } from './missions.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { drawSky, drawClouds, drawTerrain, drawRunway, drawTownAndTrees, drawRings } from './render-terrain.js';
import { drawAircraft } from './render-aircraft.js';
import { drawHud } from './render-hud.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const titleCard = document.getElementById('title-card');
const takeoffButton = document.getElementById('takeoff');
const audio = makeAudio();

let plane = freshPlane();
let missionState = freshMissionState();
const ui = { view: 'chase', paused: false, started: false, muted: false, frozen: false };
const view = { heading: 0, pitch: 0, roll: 0 };

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

function startFlight() {
  if (!ui.started) {
    ui.started = true;
    titleCard.classList.add('hidden');
  }
  audio.unlock();
}

function restartFlight() {
  plane = freshPlane();
  missionState = freshMissionState();
  view.heading = plane.heading;
  view.pitch = plane.pitch;
  view.roll = 0;
  ui.paused = false;
  ui.frozen = false;
  startFlight();
}

const input = makeInput(canvas, {
  onToggleView() {
    ui.view = ui.view === 'chase' ? 'cockpit' : 'chase';
  },
  onRestart: restartFlight,
  onPause() {
    if (ui.started) ui.paused = !ui.paused;
  },
  onMute() {
    ui.muted = audio.toggleMute();
  },
  onStart: startFlight,
  onAnyInput() {
    audio.unlock();
  },
});
takeoffButton.addEventListener('click', startFlight);

// Deterministic screenshot scenes: ?shot=cover|cockpit|landing|bank sets
// a frozen moment of real gameplay so the maker can photograph it.
function applyShotPreset(name) {
  const presets = {
    cover: {
      pos: [-96, 326, -800], heading: 0.21, pitch: 0.02, roll: -0.24,
      speed: 63, throttle: 0.72, fuel: 86, view: 'chase',
      mission: 0, ring: 0, score: 0, banner: 'Thread the gold courier ring',
    },
    cockpit: {
      pos: [3, 114, -856], heading: 0.01, pitch: -0.045, roll: 0.07,
      speed: 37, throttle: 0.42, fuel: 64, view: 'cockpit',
      mission: 2, ring: 0, score: 1490, banner: 'Final approach — runway 36 ahead',
    },
    landing: {
      pos: [30, 72, -790], heading: -0.035, pitch: -0.05, roll: 0.12,
      speed: 36, throttle: 0.38, fuel: 57, view: 'chase',
      mission: 2, ring: 0, score: 1490, banner: 'Short final — ease her onto the numbers',
    },
    bank: {
      pos: [512, 396, 648], heading: 0.8, pitch: 0.05, roll: 0.6,
      speed: 68, throttle: 0.78, fuel: 73, view: 'chase',
      mission: 0, ring: 2, score: 320, banner: 'Dead centre! +160',
    },
  };
  const preset = presets[name];
  if (!preset) return;
  plane.pos = [...preset.pos];
  plane.heading = preset.heading;
  plane.pitch = preset.pitch;
  plane.roll = preset.roll;
  plane.speed = preset.speed;
  plane.throttle = preset.throttle;
  plane.fuel = preset.fuel;
  plane.propAngle = 0.7;
  plane.time = 42;
  plane.verticalSpeed = preset.pitch * preset.speed;
  missionState.index = preset.mission;
  missionState.ringIndex = preset.ring;
  missionState.score = preset.score;
  missionState.ringsCleared = preset.ring;
  missionState.banner = preset.banner;
  missionState.bannerUntil = plane.time + 999;
  ui.view = preset.view;
  ui.started = true;
  ui.frozen = true;
  view.heading = plane.heading;
  view.pitch = plane.pitch;
  view.roll = plane.roll;
  titleCard.classList.add('hidden');
}
applyShotPreset(new URLSearchParams(location.search).get('shot'));

let lastStamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - lastStamp) / 1000, 0, 0.05);
  lastStamp = now;

  if (ui.started && !ui.paused && !ui.frozen) {
    // Two half-steps keep ring crossings and touchdowns honest.
    for (let i = 0; i < 2; i++) {
      const events = stepFlight(plane, missionState, input.read(), dt / 2);
      for (const event of events) audio.event(event.type);
    }
  }
  audio.engine(plane.throttle, plane.speed, ui.started && !ui.paused && !plane.crashed);

  // The chase camera eases after the plane instead of locking to it.
  const follow = ui.frozen ? 1 : Math.min(1, dt * 3.4);
  view.heading += wrapAngle(plane.heading - view.heading) * follow;
  view.pitch += (plane.pitch - view.pitch) * Math.min(1, dt * 3.0 + (ui.frozen ? 1 : 0));
  view.roll += (plane.roll - view.roll) * Math.min(1, dt * 2.6 + (ui.frozen ? 1 : 0));

  const { width, height } = canvas;
  const cam = ui.view === 'cockpit'
    ? cockpitCamera(plane, width, height)
    : chaseCamera(plane, view, width, height);

  drawSky(ctx, cam, plane.time);
  drawClouds(ctx, cam);
  drawTerrain(ctx, cam, plane);
  drawRunway(ctx, cam, plane.time);
  drawTownAndTrees(ctx, cam, plane);
  drawRings(ctx, cam, missionState, plane.time);
  drawAircraft(ctx, cam, plane, { cockpit: ui.view === 'cockpit' });
  if (ui.started) drawHud(ctx, cam, plane, missionState, ui);
}
requestAnimationFrame(frame);
