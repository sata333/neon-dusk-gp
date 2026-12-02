// track.js — the Sunset Circuit: shape, sampling, lookup and drawing.
// The circuit is a closed Catmull-Rom loop through hand-placed control
// points: a long start straight, a tight left hairpin, a top S-curve and
// a fast right-hand sweeper back onto the straight.

export const TRACK_WIDTH = 96;
export const WORLD_W = 1280;
export const WORLD_H = 800;

// Control points, clockwise, in world coordinates. The start/finish line
// sits on the bottom straight, just after point 0.
const CONTROL_POINTS = [
  [620, 648],
  [960, 640],
  [1112, 566],
  [1152, 392],
  [1072, 224],
  [856, 158],
  [648, 196],
  [486, 138],
  [272, 182],
  [138, 306],
  [150, 478],
  [268, 592],
  [428, 652],
];

const SAMPLES_PER_SEGMENT = 26;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Build the sampled centreline with cumulative arc lengths.
export function buildTrack() {
  const n = CONTROL_POINTS.length;
  const points = [];
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT);
      points.push({ x, y });
    }
  }
  const cum = [0];
  for (let i = 1; i <= points.length; i++) {
    const a = points[i - 1];
    const b = points[i % points.length];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = cum[points.length];
  return { points, cum, length, width: TRACK_WIDTH, count: points.length };
}

// Distance along the track (0..length) for a sample index, fractional ok.
export function sampleDistance(track, index) {
  const i = ((Math.floor(index) % track.count) + track.count) % track.count;
  const frac = index - Math.floor(index);
  const next = (i + 1) % track.count;
  const seg = track.cum[i + 1] - track.cum[i];
  return track.cum[i] + frac * seg;
}

// Interpolated centreline point + tangent angle at arc distance s.
export function pointAtDistance(track, s) {
  const len = track.length;
  s = ((s % len) + len) % len;
  let lo = 0;
  let hi = track.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid + 1] < s) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.min(lo, track.count - 1);
  const segLen = track.cum[i + 1] - track.cum[i] || 1;
  const f = Math.max(0, Math.min(1, (s - track.cum[i]) / segLen));
  const a = track.points[i];
  const b = track.points[(i + 1) % track.count];
  const x = a.x + (b.x - a.x) * f;
  const y = a.y + (b.y - a.y) * f;
  return { x, y, angle: Math.atan2(b.y - a.y, b.x - a.x), index: i + f };
}

// Nearest centreline sample to (x, y), searching near a hint index so the
// lookup stays O(window) instead of O(track) every frame.
export function nearestOnTrack(track, x, y, hintIndex) {
  const WINDOW = 48;
  const count = track.count;
  let best = -1;
  let bestD2 = Infinity;
  let start = hintIndex == null ? 0 : Math.round(hintIndex) - WINDOW;
  const span = hintIndex == null ? count : WINDOW * 2 + 1;
  for (let k = 0; k < span; k++) {
    const i = ((start + k) % count + count) % count;
    const p = track.points[i];
    const dx = p.x - x;
    const dy = p.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  // Refine with the fractional position between the best sample and its
  // neighbours so lateral distance is smooth, not stepped.
  const p = track.points[best];
  const q = track.points[(best + 1) % count];
  const segX = q.x - p.x;
  const segY = q.y - p.y;
  const segLen2 = segX * segX + segY * segY || 1;
  let f = ((x - p.x) * segX + (y - p.y) * segY) / segLen2;
  f = Math.max(0, Math.min(1, f));
  const cx = p.x + segX * f;
  const cy = p.y + segY * f;
  const lateral = (x - cx) * -(segY) + (y - cy) * segX;
  const lateralSigned = lateral / Math.sqrt(segLen2);
  return {
    index: best + f,
    distance: Math.hypot(x - cx, y - cy),
    lateral: lateralSigned,
    along: sampleDistance(track, best + f),
  };
}

// Curvature ahead: signed angle change over the next `lookahead` px.
// Positive means the road bends left. Used by AI braking and by the
// racing-line helper.
export function curvatureAhead(track, along, lookahead) {
  const a0 = pointAtDistance(track, along).angle;
  const a1 = pointAtDistance(track, along + lookahead).angle;
  let d = a1 - a0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

// ---- Drawing ----------------------------------------------------------

function drawCheckeredLine(ctx, x, y, angle, width) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const rows = 2;
  const cols = Math.floor(width / 12);
  const cell = width / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? "#f5f5f5" : "#14141c";
      ctx.fillRect(-width / 2 + c * cell, -9 + r * 9, cell, 9);
    }
  }
  ctx.restore();
}

export function drawTrack(ctx, track) {
  const pts = track.points;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  };

  // Neon glow underlay: the circuit reads as a lit ribbon at dusk.
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  path();
  ctx.strokeStyle = "rgba(255, 122, 214, 0.28)";
  ctx.lineWidth = track.width + 26;
  ctx.stroke();
  path();
  ctx.strokeStyle = "rgba(124, 58, 237, 0.35)";
  ctx.lineWidth = track.width + 12;
  ctx.stroke();

  // Edge lines: a hot-pink ribbon peeking out from under the asphalt.
  path();
  ctx.strokeStyle = "#ff7ad6";
  ctx.lineWidth = track.width + 8;
  ctx.stroke();

  // Asphalt.
  path();
  ctx.strokeStyle = "#2b2b3a";
  ctx.lineWidth = track.width;
  ctx.stroke();

  // Subtle asphalt texture: darker inner band.
  path();
  ctx.strokeStyle = "#262633";
  ctx.lineWidth = track.width - 26;
  ctx.stroke();

  // Centre dashes.
  ctx.save();
  path();
  ctx.strokeStyle = "rgba(245, 245, 255, 0.5)";
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  ctx.stroke();
  ctx.restore();

  // Start/finish line on the bottom straight.
  const start = pointAtDistance(track, 0);
  drawCheckeredLine(ctx, start.x, start.y, start.angle + Math.PI / 2, track.width);

  // Start gantry: two posts across the straight. (The name lives on the
  // title screen; the track itself stays clean for the HUD.)
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  ctx.fillStyle = "#1a0b2e";
  ctx.fillRect(-8, -track.width / 2 - 16, 16, 12);
  ctx.fillRect(-8, track.width / 2 + 4, 16, 12);
  ctx.restore();

  // Tyre stacks guarding the hairpin and the sweeper exits.
  const tyreSpots = [0.16, 0.33, 0.52, 0.68, 0.86];
  ctx.save();
  for (const t of tyreSpots) {
    const p = pointAtDistance(track, track.length * t);
    const side = t % 2 === 0 ? 1 : -1;
    const nx = Math.cos(p.angle + Math.PI / 2) * side;
    const ny = Math.sin(p.angle + Math.PI / 2) * side;
    for (let k = 0; k < 3; k++) {
      const tx = p.x + nx * (track.width / 2 + 14) + Math.cos(p.angle) * (k - 1) * 22;
      const ty = p.y + ny * (track.width / 2 + 14) + Math.sin(p.angle) * (k - 1) * 22;
      ctx.beginPath();
      ctx.arc(tx, ty, 10, 0, Math.PI * 2);
      ctx.fillStyle = "#101018";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#ff5c5c";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(tx, ty, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = "#2b2b3a";
      ctx.fill();
    }
  }
  ctx.restore();
  ctx.restore();
}

// Dusk backdrop: gradient sky, low sun, skyline silhouettes, stars.
export function drawBackdrop(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  g.addColorStop(0, "#1b1038");
  g.addColorStop(0.45, "#3b1d5e");
  g.addColorStop(0.75, "#7c2d5e");
  g.addColorStop(1, "#c65b4e");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  // Stars in the upper sky.
  ctx.save();
  for (let i = 0; i < 70; i++) {
    const sx = (i * 173.3) % WORLD_W;
    const sy = (i * 97.7) % 300;
    const tw = 0.35 + 0.3 * Math.sin(i * 2.7);
    ctx.fillStyle = `rgba(255,255,255,${tw})`;
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.restore();

  // Low sun over the horizon.
  const sun = ctx.createRadialGradient(1020, 690, 8, 1020, 690, 130);
  sun.addColorStop(0, "rgba(255, 214, 120, 0.95)");
  sun.addColorStop(0.35, "rgba(255, 150, 80, 0.55)");
  sun.addColorStop(1, "rgba(255, 120, 80, 0)");
  ctx.fillStyle = sun;
  ctx.fillRect(880, 550, 280, 250);

  // Distant skyline silhouettes along the bottom.
  ctx.fillStyle = "rgba(16, 8, 32, 0.85)";
  const skyline = [40, 90, 60, 120, 80, 140, 70, 100, 55, 130, 95, 65, 110, 75];
  let bx = 0;
  for (const h of skyline) {
    ctx.fillRect(bx, WORLD_H - h, 92, h);
    bx += 92;
  }
  // Lit windows.
  ctx.fillStyle = "rgba(255, 209, 102, 0.75)";
  for (let i = 0; i < 46; i++) {
    const wx = (i * 137.5) % WORLD_W;
    const wy = WORLD_H - 20 - ((i * 53) % 110);
    ctx.fillRect(wx, wy, 4, 5);
  }
}
