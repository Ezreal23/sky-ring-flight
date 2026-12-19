// missions.js — the three postal sorties and their courier rings.
// A ring is a glowing hoop the mail plane must thread in order; its
// heading is the direction of travel that passes cleanly through it.

const ring = (x, y, z, headingDeg, radius = 46) => ({
  pos: [x, y, z],
  heading: (headingDeg * Math.PI) / 180,
  radius,
});

export const MISSIONS = [
  {
    id: 'ring-run',
    name: 'Sortie 1 · Ring Run',
    brief: 'Thread all six courier rings around the valley.',
    rings: [
      ring(0, 315, -380, 0),
      ring(320, 355, 300, 26),
      ring(940, 405, 790, 56),
      ring(1560, 365, 330, 138),
      ring(1300, 325, -430, 184),
      ring(600, 305, -980, 232),
    ],
  },
  {
    id: 'low-courier',
    name: 'Sortie 2 · Low Courier',
    brief: 'Four low rings: river, bridge reach, town rooftops. Stay under 720 ft for the low bonus.',
    lowBonusBelowFt: 720,
    rings: [
      ring(-80, 150, -1330, 268, 42),
      ring(-700, 128, -760, 338, 42),
      ring(-430, 142, 60, 14, 42),
      ring(430, 168, 420, 96, 44),
      ring(1080, 185, -120, 158, 44),
    ],
  },
  {
    id: 'home-landing',
    name: 'Sortie 3 · Home Landing',
    brief: 'Line up south of the field, heading 360, and land gently on runway 36.',
    rings: [],
    landing: true,
  },
];

export function freshMissionState() {
  return {
    index: 0,
    ringIndex: 0,
    ringsCleared: 0,
    score: 0,
    banner: '',
    bannerUntil: 0,
    finished: false,
    landingGrade: '',
  };
}

export function currentMission(state) {
  return MISSIONS[Math.min(state.index, MISSIONS.length - 1)];
}

// The point the HUD arrow and distance readout aim at.
export function currentTarget(state) {
  const mission = currentMission(state);
  if (mission.landing) return [0, 26, -330];
  const next = mission.rings[state.ringIndex];
  return next ? next.pos : null;
}

export function missionProgressLabel(state) {
  const mission = currentMission(state);
  if (state.finished) return 'All sorties complete';
  if (mission.landing) return 'Final approach · runway 36';
  return `Ring ${state.ringIndex + 1} of ${mission.rings.length}`;
}
