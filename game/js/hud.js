// hud.js — the DOM overlay: lap, position, speed, time, centre messages
// and the results table. The canvas draws the world; the DOM draws the
// numbers, so they stay crisp when a screenshot is shrunk.

const $ = (id) => document.getElementById(id);

export function ordinal(n) {
  if (n === 1) return "1st";
  if (n === 2) return "2nd";
  if (n === 3) return "3rd";
  return `${n}th`;
}

export function formatTime(ms) {
  if (ms == null || !isFinite(ms)) return "—";
  const total = Math.max(0, ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const hundredths = Math.floor((total % 1000) / 10);
  return `${minutes}:${String(seconds).padStart(2, "0")}.${String(hundredths).padStart(2, "0")}`;
}

export function showHud(show) {
  $("hud").classList.toggle("hidden", !show);
}

export function updateHud(state) {
  $("hud-lap").textContent = `${Math.min(state.lap + 1, 3)}/3`;
  $("hud-pos").textContent = ordinal(state.position);
  $("hud-speed").textContent = String(state.speedKmh);
  $("hud-time").textContent = formatTime(state.raceTime);
  $("hud-best").textContent = state.bestLap == null
    ? "BEST —"
    : `BEST ${formatTime(state.bestLap)}`;
  $("hud-warn").classList.toggle("hidden", !state.wrongWay);
}

export function showCenter(text, sub) {
  const msg = $("center-msg");
  const subEl = $("center-sub");
  if (text == null) {
    msg.classList.add("hidden");
    subEl.classList.add("hidden");
    return;
  }
  msg.textContent = text;
  msg.classList.remove("hidden");
  if (sub) {
    subEl.textContent = sub;
    subEl.classList.remove("hidden");
  } else {
    subEl.classList.add("hidden");
  }
}

export function showTitle(show) {
  $("title-screen").classList.toggle("hidden", !show);
}

export function showResults(show, title, sub, rows) {
  const screen = $("results-screen");
  screen.classList.toggle("hidden", !show);
  if (!show) return;
  $("results-title").textContent = title;
  $("results-sub").textContent = sub || "";
  const body = $("results-body");
  body.innerHTML = "";
  for (const row of rows) {
    const tr = document.createElement("tr");
    if (row.isPlayer) tr.className = "player-row";
    const pos = document.createElement("td");
    pos.textContent = ordinal(row.position);
    const name = document.createElement("td");
    name.textContent = `${row.name}${row.isPlayer ? "  (YOU)" : ""}`;
    const best = document.createElement("td");
    best.textContent = formatTime(row.bestLap);
    const total = document.createElement("td");
    total.textContent = formatTime(row.totalTime);
    tr.append(pos, name, best, total);
    body.appendChild(tr);
  }
}

export function setMuteLabel(muted) {
  $("mute-btn").textContent = muted ? "SOUND: OFF" : "SOUND: ON";
}
