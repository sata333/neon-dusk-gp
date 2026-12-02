[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/sata333/neon-dusk-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/sata333/neon-dusk-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

# Neon Dusk GP — Sunset Circuit

An original top-down 2D racing game. Six cars, three laps, one dusk-lit
circuit: the Sunset Circuit, a hand-designed loop with a long start
straight, a tight left hairpin, a top S-curve and a fast right-hand
sweeper back onto the straight. Brake early, hug the neon line, drift
the hairpin, and beat five rivals to the chequered flag.

## Play

Open `game/index.html` in desktop Chrome (or serve `game/` with any
static HTTP server). No network requests, no build step, no assets to
download — every sound is synthesized live with WebAudio.

- **Arrow keys / WASD** — accelerate, brake / reverse, steer
- **Space** — drift (hold through a corner to slide the tail out)
- **Enter** — start from the title screen
- **R** — restart the race
- **M** — toggle sound
- **Mouse** — START RACE / RACE AGAIN buttons and the sound toggle

## The race

- 3 laps around the Sunset Circuit against 5 AI rivals (YUNA, KAI, MIO,
  REN, SORA), each with its own car colour, skill, aggression and racing
  line, plus mild rubber-banding so the field stays close all race.
- Live HUD: lap counter, race position, speed in km/h, race time and
  best lap. A countdown start, a FINAL LAP callout, a wrong-way warning,
  and a results table with positions, best laps and total times.
- Off the tarmac you lose grip and speed; scrape a rival and you both
  feel it. Skid marks and dust stay on the track behind you.
- Synthesized WebAudio: an engine note that climbs with speed, tyre
  skid, countdown beeps and a finish fanfare. No audio files.

## Structure

- `game/index.html` — page, HUD overlay, title and results screens
- `game/css/style.css` — dusk palette, neon HUD, screens
- `game/js/track.js` — Sunset Circuit shape (Catmull-Rom loop), lookup, drawing
- `game/js/car.js` — arcade car physics and top-down car drawing
- `game/js/opponents.js` — the five AI drivers and the start grid
- `game/js/audio.js` — synthesized engine, skid, beeps and fanfare
- `game/js/hud.js` — HUD, messages and results table
- `game/js/main.js` — game loop, race states, laps, collisions, particles
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` with `buildDossier`
- `screenshots/` — real renders of the game (start grid, mid-race, finish)

## Screenshots

`01-grid.png` — the start grid at the countdown. `02-race.png` — lap 2,
mid-field battle through the S-curve with LAP and speed on the HUD.
`03-finish.png` — the results screen after the chequered flag.

## License

MIT — see `LICENSE`.
