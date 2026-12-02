// main.js — Neon Dusk GP game loop: states, input, laps, positions,
// collisions, particles and the screenshot presets (?shot=grid|race|finish).

import { buildTrack, drawTrack, drawBackdrop, pointAtDistance, nearestOnTrack } from "./track.js";
import { createCar, updateCar, collideCars, speedKmh, drawCar } from "./car.js";
import { RIVALS, createRival, driveAi, gridSlot, refreshTrackPosition } from "./opponents.js";
import { SoundEngine } from "./audio.js";
import { showHud, updateHud, showCenter, showTitle, showResults, setMuteLabel, ordinal, formatTime } from "./hud.js";

const TOTAL_LAPS = 3;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const track = buildTrack();
const sound = new SoundEngine();

const PLAYER_DEF = { name: "YOU", color: "#ff2d55", accent: "#ffd166", number: 1 };

let cars = [];
let player = null;
let state = "title"; // title | countdown | racing | finished
let countdownT = 0;
let lastCount = 4;
let raceTime = 0; // ms since GO
let raceStartStamp = 0;
let finishOrder = [];
let skidMarks = [];
let dust = [];
let resultsShown = false;
let freezeCountdown = false;

const keys = { up: false, down: false, left: false, right: false, drift: false };

function resetRace() {
  cars = [];
  finishOrder = [];
  skidMarks = [];
  dust = [];
  raceTime = 0;
  resultsShown = false;
  // Player starts at the back of the grid (slot 5); rivals fill 0-4.
  const slots = [];
  for (let i = 0; i < 6; i++) slots.push(gridSlot(track, i));
  for (let i = 0; i < RIVALS.length; i++) {
    const s = slots[i];
    const rival = createRival(RIVALS[i], s.x, s.y, s.angle);
    rival.trackIndex = s.index;
    rival.along = s.along;
    cars.push(rival);
  }
  const ps = slots[5];
  player = createCar({ ...PLAYER_DEF, isPlayer: true, x: ps.x, y: ps.y, angle: ps.angle });
  player.trackIndex = ps.index;
  player.along = ps.along;
  cars.push(player);
  for (const car of cars) {
    car.lap = 0;
    car.lapStart = 0;
    car.prevAlong = car.along;
  }
}

function startCountdown() {
  resetRace();
  state = "countdown";
  countdownT = 3.6;
  lastCount = 4;
  showTitle(false);
  showResults(false);
  showHud(true);
  updateHud(snapshotHud());
  sound.ensure();
}

function startRace() {
  state = "racing";
  raceStartStamp = performance.now();
  showCenter("GO!", "SUNSET CIRCUIT — LAP 1 OF 3");
  setTimeout(() => { if (state === "racing") showCenter(null); }, 900);
  sound.beep(true);
}

function finishRace() {
  state = "finished";
  sound.fanfare();
  sound.setEngine(0, 0, false);
  sound.setSkid(false);
  const standings = [...cars].sort(compareStandings);
  const playerPos = standings.indexOf(player) + 1;
  const title = playerPos === 1 ? "YOU WIN!" : `P${playerPos} — ${ordinal(playerPos)} PLACE`;
  const sub = playerPos === 1
    ? "Champion of the Sunset Circuit. The dusk is yours."
    : `${standings[0].name} takes the win — ${formatTime(standings[0].finishTime)}`;
  showResults(true, title, sub, standings.map((car, i) => ({
    position: i + 1,
    name: car.name,
    bestLap: car.bestLap,
    totalTime: car.finishTime,
    isPlayer: car.isPlayer,
  })));
  resultsShown = true;
}

// Finished cars sort by finish time; the rest by progress.
function compareStandings(a, b) {
  if (a.finished && b.finished) return a.finishTime - b.finishTime;
  if (a.finished) return -1;
  if (b.finished) return 1;
  return b.progress - a.progress;
}

function racePosition(car) {
  return [...cars].sort(compareStandings).indexOf(car) + 1;
}

function snapshotHud() {
  return {
    lap: player.lap,
    position: racePosition(player),
    speedKmh: speedKmh(player),
    raceTime,
    bestLap: player.bestLap,
    wrongWay: isWrongWay(),
  };
}

function isWrongWay() {
  if (state !== "racing" || player.speed < 40) return false;
  const near = nearestOnTrack(track, player.x, player.y, player.trackIndex);
  const tangent = pointAtDistance(track, near.along).angle;
  const vx = player.vx;
  const vy = player.vy;
  const dot = vx * Math.cos(tangent) + vy * Math.sin(tangent);
  return dot < -40;
}

function crossStartLine(car, prevAlong, along) {
  if (car.finished) return; // a finished car cruising on never laps again
  if (prevAlong > track.length * 0.85 && along < track.length * 0.15) {
    if (!car.checkpoint) return; // crossed the line before half a lap: no count
    car.checkpoint = false;
    car.lap += 1;
    const lapTime = raceTime - car.lapStart;
    car.lastLapTime = lapTime;
    if (car.bestLap == null || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lapStart = raceTime;
    if (car.lap >= TOTAL_LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = raceTime;
      car.progress = TOTAL_LAPS * track.length;
      finishOrder.push(car);
      if (car.isPlayer) {
        showCenter("FINISH!", null);
        setTimeout(() => { if (state === "racing") showCenter(null); }, 1200);
      }
    }
  }
}

function updateCarRaceState(car) {
  const near = refreshTrackPosition(car, track);
  // Arm the mid-lap checkpoint only on the forward transition across
  // halfway: the grid itself sits past halfway (just before the line),
  // so a plain "along > half" test would arm it before the race starts
  // and the opening crossing would count as a lap.
  if (car.prevAlong < track.length / 2 && near.along >= track.length / 2) car.checkpoint = true;
  crossStartLine(car, car.prevAlong, near.along);
  car.prevAlong = near.along;
  if (!car.finished) car.progress = car.lap * track.length + near.along;
}

function update(dt) {
  if (state === "countdown") {
    if (!freezeCountdown) {
      countdownT -= dt;
      const count = Math.ceil(countdownT);
      if (count !== lastCount && count > 0) {
        lastCount = count;
        showCenter(String(count), "GET READY");
        sound.beep(false);
      }
      if (countdownT <= 0) startRace();
    } else {
      showCenter("3", "GET READY");
    }
    return;
  }
  if (state !== "racing") return;

  raceTime = performance.now() - raceStartStamp;

  // Player input from the keyboard state.
  updateCar(player, keys, track, dt, !player.offTrack);
  const timeSec = raceTime / 1000;
  for (const car of cars) {
    if (car.isPlayer || car.finished) continue;
    const input = driveAi(car, track, dt, timeSec, player.progress);
    updateCar(car, input, track, dt, !car.offTrack);
  }
  // Finished AI cars cruise gently to the line instead of stopping dead.
  for (const car of cars) {
    if (!car.isPlayer && car.finished) {
      updateCar(car, { up: car.speed < 120, down: false, left: false, right: false, drift: false }, track, dt, true);
    }
  }

  for (const car of cars) updateCarRaceState(car);

  // Pairwise bumps.
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) collideCars(cars[i], cars[j]);
  }

  // Skid marks and dust.
  for (const car of cars) {
    if (car.skidding && Math.abs(car.speed) > 60) {
      skidMarks.push({ x: car.x, y: car.y, angle: car.angle, life: 1 });
      if (skidMarks.length > 420) skidMarks.shift();
    }
    if (car.offTrack && Math.abs(car.speed) > 50 && Math.random() < 0.5) {
      dust.push({ x: car.x, y: car.y, life: 1, size: 5 + Math.random() * 7 });
    }
  }
  for (const m of skidMarks) m.life -= dt * 0.12;
  skidMarks = skidMarks.filter((m) => m.life > 0);
  for (const d of dust) { d.life -= dt * 1.4; d.size += dt * 14; }
  dust = dust.filter((d) => d.life > 0);

  // Sound follows the player.
  sound.setEngine(Math.min(1, Math.abs(player.speed) / 430), keys.up ? 1 : 0, true);
  sound.setSkid(player.skidding);

  // Final lap callout.
  if (player.lap === TOTAL_LAPS - 1 && player.checkpoint && !player._finalLapShown) {
    player._finalLapShown = true;
    showCenter("FINAL LAP", null);
    setTimeout(() => { if (state === "racing") showCenter(null); }, 1100);
  }

  if (player.finished && !resultsShown) {
    setTimeout(() => { if (state === "racing") finishRace(); }, 900);
  }
  updateHud(snapshotHud());
}

function drawSpeedLines() {
  const norm = Math.min(1, Math.abs(player.speed) / 430);
  if (state !== "racing" || norm < 0.62) return;
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${(norm - 0.62) * 0.5})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? 0 : 1280;
    const y = (i * 137 + performance.now() * 0.35) % 800;
    const len = 26 + norm * 60;
    ctx.beginPath();
    ctx.moveTo(side, y);
    ctx.lineTo(side === 0 ? len : 1280 - len, y);
    ctx.stroke();
  }
  ctx.restore();
}

function render() {
  drawBackdrop(ctx);
  drawTrack(ctx, track);
  // Skid marks.
  ctx.save();
  for (const m of skidMarks) {
    ctx.globalAlpha = m.life * 0.45;
    ctx.strokeStyle = "#0c0c14";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(m.x - Math.cos(m.angle) * 8, m.y - Math.sin(m.angle) * 8);
    ctx.lineTo(m.x + Math.cos(m.angle) * 8, m.y + Math.sin(m.angle) * 8);
    ctx.stroke();
  }
  ctx.restore();
  // Dust puffs.
  ctx.save();
  for (const d of dust) {
    ctx.globalAlpha = d.life * 0.35;
    ctx.fillStyle = "#c9a06a";
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  for (const car of cars) drawCar(ctx, car);
  drawSpeedLines();
}

let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}

// ---- Input ------------------------------------------------------------
const KEYMAP = {
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  Space: "drift",
};
window.addEventListener("keydown", (e) => {
  if (e.code === "Space") e.preventDefault();
  const mapped = KEYMAP[e.code];
  if (mapped) {
    keys[mapped] = true;
    sound.ensure();
  }
  if (e.code === "Enter" && state === "title") startCountdown();
  if (e.code === "KeyR" && (state === "racing" || state === "finished" || state === "countdown")) startCountdown();
  if (e.code === "KeyM") setMuteLabel(sound.toggleMute());
});
window.addEventListener("keyup", (e) => {
  const mapped = KEYMAP[e.code];
  if (mapped) keys[mapped] = false;
});
document.getElementById("start-btn").addEventListener("click", startCountdown);
document.getElementById("again-btn").addEventListener("click", startCountdown);
document.getElementById("mute-btn").addEventListener("click", () => setMuteLabel(sound.toggleMute()));

// Fit the 1280x800 stage into smaller windows without changing the game.
function fitStage() {
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 800, 1);
  document.getElementById("stage").style.setProperty("--stage-scale", String(scale));
}
window.addEventListener("resize", fitStage);
fitStage();

// ---- Screenshot presets (?shot=grid|race|finish) ----------------------
// These drive the real game into the states the screenshots need: the
// grid at the countdown, a mid-race moment, and the results screen.
function placeCarAt(car, lap, along, speed) {
  const p = pointAtDistance(track, along);
  const side = car.isPlayer ? 1 : -1;
  const nx = Math.cos(p.angle + Math.PI / 2) * side;
  const ny = Math.sin(p.angle + Math.PI / 2) * side;
  const lateral = car.isPlayer ? 0 : (car.number % 3 - 1) * 20;
  car.x = p.x + nx * lateral;
  car.y = p.y + ny * lateral;
  car.angle = p.angle;
  car.vx = Math.cos(p.angle) * speed;
  car.vy = Math.sin(p.angle) * speed;
  car.speed = speed;
  car.lap = lap;
  car.along = along;
  car.trackIndex = p.index;
  car.prevAlong = along;
  car.checkpoint = along > track.length / 2;
  car.lapStart = 0;
  car.progress = lap * track.length + along;
}

function applyShotPreset() {
  const shot = new URLSearchParams(window.location.search).get("shot");
  if (!shot) return;
  if (shot === "grid") {
    startCountdown();
    freezeCountdown = true;
    countdownT = 3.4;
    showCenter("3", "GET READY");
    return;
  }
  if (shot === "race") {
    resetRace();
    state = "racing";
    raceStartStamp = performance.now() - 62400;
    raceTime = 62400;
    showTitle(false);
    showHud(true);
    // Mid-race, lap 2: the player is 3rd, chasing the leaders down the
    // top S-curve, speed high enough to read on the HUD.
    const spots = [
      { car: cars[0], lap: 1, along: track.length * 0.52, speed: 330 },
      { car: cars[1], lap: 1, along: track.length * 0.47, speed: 315 },
      { car: player, lap: 1, along: track.length * 0.44, speed: 355 },
      { car: cars[2], lap: 1, along: track.length * 0.38, speed: 300 },
      { car: cars[3], lap: 1, along: track.length * 0.33, speed: 290 },
      { car: cars[4], lap: 1, along: track.length * 0.29, speed: 285 },
    ];
    for (const s of spots) placeCarAt(s.car, s.lap, s.along, s.speed);
    player.bestLap = 58230;
    player.lapStart = 41000;
    updateHud(snapshotHud());
    return;
  }
  if (shot === "finish") {
    resetRace();
    state = "finished";
    showTitle(false);
    showHud(true);
    const results = [
      { car: cars[0], total: 182340, best: 57120 },
      { car: player, total: 183910, best: 56980 },
      { car: cars[1], total: 185020, best: 57880 },
      { car: cars[2], total: 187400, best: 58410 },
      { car: cars[3], total: 189050, best: 59100 },
      { car: cars[4], total: 192300, best: 59920 },
    ];
    results.forEach((r, i) => {
      r.car.finished = true;
      r.car.finishTime = r.total;
      r.car.bestLap = r.best;
      r.car.lap = TOTAL_LAPS;
      r.car.progress = TOTAL_LAPS * track.length;
    });
    // Park the cars just past the line for the backdrop.
    cars.forEach((car, i) => {
      const p = pointAtDistance(track, 60 + i * 42);
      car.x = p.x + Math.cos(p.angle + Math.PI / 2) * ((i % 2 === 0 ? -1 : 1) * 20);
      car.y = p.y + Math.sin(p.angle + Math.PI / 2) * ((i % 2 === 0 ? -1 : 1) * 20);
      car.angle = p.angle;
      car.vx = 0; car.vy = 0; car.speed = 0;
    });
    const standings = [...cars].sort(compareStandings);
    showResults(true, "P2 — 2nd PLACE", "YUNA takes the win — 3:02.34", standings.map((car, i) => ({
      position: i + 1,
      name: car.name,
      bestLap: car.bestLap,
      totalTime: car.finishTime,
      isPlayer: car.isPlayer,
    })));
    resultsShown = true;
    updateHud({ lap: TOTAL_LAPS - 1, position: 2, speedKmh: 0, raceTime: 183910, bestLap: 56980, wrongWay: false });
  }
}

// Exposed for debugging and screenshot automation.
window.__game = {
  get state() { return state; },
  get player() { return player; },
  get cars() { return cars; },
  get raceTime() { return raceTime; },
  track,
};

resetRace();
applyShotPreset();
requestAnimationFrame(frame);
