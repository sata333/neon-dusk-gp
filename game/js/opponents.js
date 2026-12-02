// opponents.js — the five AI rivals. Each one follows the racing line
// (the centreline plus its own lateral offset), brakes for corners by
// reading the curvature ahead, and carries its own skill, aggression and
// wobble so the field stays close and the cars feel different.

import { pointAtDistance, curvatureAhead, nearestOnTrack, sampleDistance } from "./track.js";

// The field: five original drivers, each with a distinct car and style.
export const RIVALS = [
  { name: "YUNA", color: "#ff5c8a", accent: "#ffffff", number: 7, skill: 0.99, aggression: 0.9, offset: -16 },
  { name: "KAI", color: "#22d3ee", accent: "#0b0716", number: 12, skill: 0.97, aggression: 0.7, offset: 14 },
  { name: "MIO", color: "#a78bfa", accent: "#ffffff", number: 23, skill: 0.95, aggression: 0.6, offset: -6 },
  { name: "REN", color: "#f59e0b", accent: "#1a0b2e", number: 31, skill: 0.93, aggression: 0.8, offset: 20 },
  { name: "SORA", color: "#34d399", accent: "#0b0716", number: 44, skill: 0.91, aggression: 0.5, offset: -24 },
];

const AI_MAX_SPEED = 415; // px/s before the skill multiplier
const AI_ACCEL = 285;

export function createRival(def, x, y, angle) {
  return {
    name: def.name,
    color: def.color,
    accent: def.accent,
    number: def.number,
    isPlayer: false,
    x, y, angle,
    vx: 0, vy: 0,
    speed: 0,
    drifting: false,
    offTrack: false,
    skidding: false,
    lap: 1,
    progress: 0,
    along: 0,
    trackIndex: 0,
    checkpoint: false,
    finished: false,
    finishTime: null,
    bestLap: null,
    lapStart: 0,
    lastLapTime: null,
    // AI brain state.
    skill: def.skill,
    aggression: def.aggression,
    laneOffset: def.offset,
    wobblePhase: Math.random() * Math.PI * 2,
    stuckTime: 0,
  };
}

// Steer the AI toward a point on its racing line and pick a throttle.
// Returns an input object shaped like the player's ({ up, down, left,
// right, drift }) so the shared car physics in car.js drives both.
export function driveAi(car, track, dt, time, playerProgress) {
  const lookahead = 70 + Math.abs(car.speed) * 0.32;
  const target = pointAtDistance(track, car.along + lookahead);
  // Personal racing line: centreline plus a slowly wandering offset.
  const wobble = Math.sin(time * 0.7 + car.wobblePhase) * 7;
  const offset = car.laneOffset + wobble;
  const nx = Math.cos(target.angle + Math.PI / 2);
  const ny = Math.sin(target.angle + Math.PI / 2);
  const tx = target.x + nx * offset;
  const ty = target.y + ny * offset;

  const desired = Math.atan2(ty - car.y, tx - car.x);
  let diff = desired - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;

  // Corner speed: the sharper the bend ahead, the slower the target.
  const bend = Math.abs(curvatureAhead(track, car.along, 170));
  const cornerFactor = Math.max(0.42, 1 - bend * 1.35);
  let targetSpeed = AI_MAX_SPEED * car.skill * cornerFactor;

  // Rubber-banding: a rival far behind the player finds a little extra
  // pace, one far ahead eases off, so the field never strings out.
  const gap = playerProgress - car.progress;
  if (gap > 260) targetSpeed *= 1.05;
  else if (gap < -260) targetSpeed *= 0.96;

  const input = { up: false, down: false, left: false, right: false, drift: false };
  if (car.speed < targetSpeed) input.up = true;
  else if (car.speed > targetSpeed + 26) input.down = true;

  const steerDead = 0.045;
  if (diff > steerDead) input.right = true;
  else if (diff < -steerDead) input.left = true;

  // Aggressive rivals drift the hairpin when they arrive hot.
  const hairpin = bend > 0.55 && Math.abs(car.speed) > 250;
  if (hairpin && car.aggression > 0.75) input.drift = true;

  // Unstick: if the car barely moved while flooring it, reverse briefly.
  if (Math.abs(car.speed) < 18 && input.up) {
    car.stuckTime += dt;
    if (car.stuckTime > 0.9) {
      input.up = false;
      input.down = true;
      if (car.stuckTime > 1.7) car.stuckTime = 0;
    }
  } else {
    car.stuckTime = 0;
  }
  return input;
}

// Place the six cars on the start grid: two columns, staggered, player
// last so the opening lap is a fight through the field.
export function gridSlot(track, slotIndex) {
  const start = pointAtDistance(track, -26 - Math.floor(slotIndex / 2) * 46);
  const side = slotIndex % 2 === 0 ? -1 : 1;
  const nx = Math.cos(start.angle + Math.PI / 2) * side;
  const ny = Math.sin(start.angle + Math.PI / 2) * side;
  return {
    x: start.x + nx * 22,
    y: start.y + ny * 22,
    angle: start.angle,
    // index is the centreline sample (a lookup hint); along is the arc
    // distance from the start line, just behind it for the grid.
    index: start.index,
    along: sampleDistance(track, start.index),
  };
}

// Keep a car's along-track position fresh after its physics step.
export function refreshTrackPosition(car, track) {
  const near = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.along = near.along;
  car.offTrack = near.distance > track.width / 2 + 4;
  return near;
}
