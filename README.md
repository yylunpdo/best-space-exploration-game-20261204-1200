# VOIDFARER — Survey of the Far Reaches

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/yylunpdo/best-space-exploration-game-20261204-1200/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/yylunpdo/best-space-exploration-game-20261204-1200/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

A top-down space exploration game for the [make.fun bounty “Make the best space exploration game”](https://make.fun/bounty/best-space-exploration-game-20261204-1200) (175 USDC total prize pool, 35 USDC for first
place). You are the pilot of a lone survey ship, charting a procedurally generated sector
before the eight-minute mission clock runs out.

## How to play

- **Fly:** `WASD` or arrow keys thrust, `Space` brakes. Thrust burns fuel; coasting is free.
- **Survey:** fly within range of a planet, station or derelict and hold `E` to scan it.
  A finished scan banks its survey value and writes it to the discovery log.
- **Dock:** approach a site slowly (under 70 speed) to dock and collect its resource
  cache. Waystations refuel you to full.
- **Navigate:** click anywhere to set a waypoint — the autopilot flies there. Click a
  site and the ship flies to it and scans it on arrival.
- **Survive:** asteroid fields damage the hull on impact, and a solar flare sweeps the
  sector roughly every 78 seconds — clear the orange band or lose hull. Run out of fuel
  and a rescue tug drags you back to the waystation for a 120-credit fee.

Score = survey value + credits collected. Survey all 10 sites before the clock hits
zero for a perfect run.

## The sector

Every run grows a new sector from a seed (`?seed=N` fixes it): 10 named sites — rocky,
gas, ice, lava and ocean worlds, a waystation and a derelict — plus three drifting
asteroid fields, a twinkling starfield and nebulae. The same seed always grows the same
sector, so a route can be practised.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network requests, no assets to download — the game is a static page
(`game/index.html` + ES modules) with all sound synthesized live in WebAudio.

## Files

- `game/index.html` — canvas + HUD.
- `game/src/config.js` — tuning numbers and palette.
- `game/src/random.js` — seeded RNG (mulberry32).
- `game/src/world.js` — sector generation, scanning, docking, flares, asteroids.
- `game/src/ship.js` — thrust/drift physics, fuel, hull, autopilot.
- `game/src/render.js` — canvas drawing: sector, sites, ship, flare, panels.
- `game/src/ui.js` — HUD: fuel/hull gauges, clock, credits, minimap, discovery log.
- `game/src/audio.js` — WebAudio synth: thruster hum, scan blips, dock chime, alarms.
- `game/src/main.js` — loop, input, screens, and the `?shot=` demo autopilot used for
  the screenshots in `screenshots/`.
