// car.js — arcade car physics and top-down car drawing.
// A velocity-vector model: the car has a heading and a velocity, and grip
// pulls the velocity toward the heading. Less grip while drifting lets the
// tail step out, which is what makes the hairpin fun.

export const CAR_LENGTH = 36;
export const CAR_WIDTH = 19;

const ACCEL = 300; // px/s^2 on tarmac
const BRAKE = 460;
const REVERSE_ACCEL = 170;
const MAX_SPEED = 430; // px/s, ~235 km/h on the HUD scale
const MAX_REVERSE = 120;
const OFFTRACK_MAX = 165;
const STEER_RATE = 2.9; // rad/s at full lock, scaled by speed
const GRIP = 7.5; // lateral velocity damping per second
const DRIFT_GRIP = 2.1;

export function createCar(options) {
  return {
    name: options.name,
    color: options.color,
    accent: options.accent || "#ffffff",
    number: options.number || 0,
    isPlayer: !!options.isPlayer,
    x: options.x,
    y: options.y,
    angle: options.angle,
    vx: 0,
    vy: 0,
    speed: 0, // forward speed along the heading
    drifting: false,
    offTrack: false,
    skidding: false,
    // Race state, maintained by main.js.
    lap: 1,
    progress: 0, // total distance raced (lap * length + along)
    along: 0,
    trackIndex: 0,
    checkpoint: false, // passed the mid-track checkpoint this lap
    finished: false,
    finishTime: null,
    bestLap: null,
    lapStart: 0,
    lastLapTime: null,
  };
}

// input: { up, down, left, right, drift } — booleans.
export function updateCar(car, input, track, dt, onTrack) {
  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const rightX = -forwardY;
  const rightY = forwardX;

  // Split velocity into forward / lateral parts.
  let fwd = car.vx * forwardX + car.vy * forwardY;
  let lat = car.vx * rightX + car.vy * rightY;

  const maxSpeed = onTrack ? MAX_SPEED : OFFTRACK_MAX;
  const accel = onTrack ? ACCEL : ACCEL * 0.45;

  if (input.up) {
    fwd += accel * dt;
  } else if (input.down) {
    if (fwd > 12) fwd -= BRAKE * dt;
    else fwd -= REVERSE_ACCEL * dt;
  } else {
    // Engine drag and rolling resistance.
    fwd -= fwd * 0.55 * dt;
    if (Math.abs(fwd) < 4) fwd = 0;
  }
  if (fwd > maxSpeed) fwd = maxSpeed;
  if (fwd < -MAX_REVERSE) fwd = -MAX_REVERSE;

  // Steering: sharper at low speed, gentler flat-out, and only with motion.
  const speedFactor = Math.min(1, Math.abs(fwd) / 150);
  const steerInput = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const steer = steerInput * STEER_RATE * speedFactor * (fwd >= 0 ? 1 : -1);
  car.angle += steer * dt * (1 - Math.min(0.45, Math.abs(fwd) / MAX_SPEED * 0.45));

  car.drifting = !!input.drift && Math.abs(fwd) > 90 && steerInput !== 0;
  const grip = car.drifting ? DRIFT_GRIP : GRIP;
  lat -= lat * Math.min(1, grip * dt);
  if (car.drifting) fwd -= fwd * 0.12 * dt; // drifting scrubs a little speed

  car.vx = forwardX * fwd + rightX * lat;
  car.vy = forwardY * fwd + rightY * lat;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = fwd;
  car.skidding = car.drifting || Math.abs(lat) > 120;
  car.offTrack = !onTrack;
}

// Soft circle collision between two cars: push apart and trade a little
// forward speed so bumps feel physical instead of ghostly.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = 30;
  if (dist === 0 || dist >= minDist) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = (minDist - dist) / 2;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;
  // Exchange a slice of forward momentum along the impact normal.
  const aFwd = a.vx * nx + a.vy * ny;
  const bFwd = b.vx * nx + b.vy * ny;
  const exchange = (aFwd - bFwd) * 0.35;
  a.vx -= nx * exchange;
  a.vy -= ny * exchange;
  b.vx += nx * exchange;
  b.vy += ny * exchange;
}

// HUD speed: the track is about 3.4 km a lap, so 430 px/s reads ~235 km/h.
export function speedKmh(car) {
  return Math.max(0, Math.round(Math.abs(car.speed) * 0.55));
}

export function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);

  // Soft shadow.
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
  roundRect(ctx, -CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 3, CAR_LENGTH, CAR_WIDTH, 6);
  ctx.fill();

  // Body.
  const body = ctx.createLinearGradient(0, -CAR_WIDTH / 2, 0, CAR_WIDTH / 2);
  body.addColorStop(0, lighten(car.color, 0.35));
  body.addColorStop(0.5, car.color);
  body.addColorStop(1, darken(car.color, 0.35));
  ctx.fillStyle = body;
  roundRect(ctx, -CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 6);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  ctx.stroke();

  // Nose stripe and rear spoiler.
  ctx.fillStyle = car.accent;
  ctx.fillRect(CAR_LENGTH / 2 - 7, -CAR_WIDTH / 2 + 2, 4, CAR_WIDTH - 4);
  ctx.fillStyle = darken(car.color, 0.5);
  ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 1, 5, CAR_WIDTH + 2);

  // Cockpit / windshield.
  ctx.fillStyle = "#101826";
  roundRect(ctx, -2, -CAR_WIDTH / 2 + 4, 12, CAR_WIDTH - 8, 4);
  ctx.fill();
  ctx.fillStyle = "rgba(155, 231, 255, 0.55)";
  ctx.fillRect(6, -CAR_WIDTH / 2 + 5, 3, CAR_WIDTH - 10);

  // Headlights.
  ctx.fillStyle = "#fff7c0";
  ctx.fillRect(CAR_LENGTH / 2 - 1, -CAR_WIDTH / 2 + 3, 2, 4);
  ctx.fillRect(CAR_LENGTH / 2 - 1, CAR_WIDTH / 2 - 7, 2, 4);

  // Racing number on the roof.
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 10px 'Segoe UI', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(car.number), -8, 0);

  ctx.restore();

  // Player marker: a small chevron above the player's car.
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 26);
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(-7, -4);
    ctx.lineTo(7, -4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lighten(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  const mix = (v) => Math.round(v + (255 - v) * amount);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

function darken(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  const mix = (v) => Math.round(v * (1 - amount));
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}
