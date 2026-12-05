// Boot and the one loop: input is read every frame, the sector advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the sector. ?shot=cover|play|discover|scan (with &seed=N) skips the title,
// flies the ship with the same autopilot and scan the player uses, and sets
// window.__shotReady once the scene shows what that shot is for — a real render of real
// play, staged by playing, not by compositing.
import { BEST_KEY, DOCK, SCAN, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createSector,
  EVENT_DOCKED,
  EVENT_FLARE_END,
  EVENT_FLARE_START,
  EVENT_HIT,
  EVENT_HULL_LOST,
  EVENT_RESCUE,
  EVENT_SCANNED,
  EVENT_SCAN_START,
  EVENT_TIME_UP,
} from './world.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createHud } from './ui.js';
import { createAudio } from './audio.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
/** In shot mode the demo runs four steps per frame, so a scene stages in seconds. */
const SHOT_SPEED = 4;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const sector = createSector(createRandom(seed));
const renderer = createRenderer(canvas);
const hud = createHud();
const audio = createAudio();
const state = sector.state;
const ship = state.ship;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

let screen = SCREEN_TITLE;
let best = readBest();
/** The site a click asked the autopilot to reach and scan, or null. */
let autoScanSite = null;
/** The demo's target site in shot mode, or null. */
let demoTarget = null;
let shotReady = false;
let lastScanTick = -1;

function announce(message) {
  status.textContent = message;
}

// --- input -------------------------------------------------------------------

const keys = new Set();
let clickPoint = null;

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  keys.add(event.code);
  audio.unlock();
  if (event.code === 'Space') event.preventDefault();
  if ((event.code === 'Space' || event.code === 'Enter') && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
    startGame();
  } else if (event.code === 'KeyP' && screen === SCREEN_PLAY) {
    screen = SCREEN_PAUSED;
    announce('Paused.');
  } else if (event.code === 'KeyP' && screen === SCREEN_PAUSED) {
    screen = SCREEN_PLAY;
    announce('Playing.');
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('pointerdown', (event) => {
  audio.unlock();
  if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
    startGame();
    return;
  }
  if (screen !== SCREEN_PLAY) return;
  const rect = canvas.getBoundingClientRect();
  const viewX = ((event.clientX - rect.left) / rect.width) * 1280;
  const viewY = ((event.clientY - rect.top) / rect.height) * 720;
  const cam = renderer.camera();
  clickPoint = { x: viewX + cam.x, y: viewY + cam.y };
});

function readInput() {
  let ax = 0;
  let ay = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ax -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ax += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) ay -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) ay += 1;
  const input = {
    ax,
    ay,
    brake: keys.has('Space'),
    scan: keys.has('KeyE'),
  };
  // A click becomes a waypoint: a site gets a standoff point and an auto-scan, open
  // space gets the clicked point itself.
  if (clickPoint) {
    const point = clickPoint;
    clickPoint = null;
    const site = sector.nearestSite(point.x, point.y, 80);
    if (site) {
      const dx = ship.x - site.x;
      const dy = ship.y - site.y;
      const d = Math.hypot(dx, dy) || 1;
      const stand = site.radius + 150;
      sector.shipApi.setWaypoint(site.x + (dx / d) * stand, site.y + (dy / d) * stand, site);
      autoScanSite = site.scanned ? null : site;
      audio.click();
    } else {
      sector.shipApi.setWaypoint(point.x, point.y, null);
      autoScanSite = null;
      audio.click();
    }
  }
  return input;
}

// --- demo autopilot (shot mode only) ------------------------------------------

function demoStandoff(site) {
  const dx = ship.x - site.x;
  const dy = ship.y - site.y;
  const d = Math.hypot(dx, dy) || 1;
  const stand = site.radius + 150;
  return { x: site.x + (dx / d) * stand, y: site.y + (dy / d) * stand };
}

function demoPickTarget() {
  if (shot === 'discover') return state.sites.find((s) => s.type === 'derelict') ?? null;
  if (shot === 'scan') return state.sites.find((s) => s.type === 'ocean') ?? null;
  // Prefer a planet over the home waystation: the cover wants a world, not a dock.
  const pool = state.sites.filter((s) => !s.scanned && s.type !== 'station');
  const candidates = pool.length > 0 ? pool : state.sites.filter((s) => !s.scanned);
  let bestSite = null;
  let bestD = Infinity;
  for (const site of candidates) {
    const d = Math.hypot(site.x - ship.x, site.y - ship.y);
    if (d < bestD) {
      bestD = d;
      bestSite = site;
    }
  }
  return bestSite;
}

/**
 * Flies the ship like a player would: pick the nearest unscanned site (or the shot's
 * fixed site), autopilot to its standoff, brake in close, and hold E to scan. Returns
 * the input for this step.
 */
function demoInput() {
  const input = { ax: 0, ay: 0, brake: false, scan: false };
  const speed = Math.hypot(ship.vx, ship.vy);
  // Hold still while a scan runs: kill drift so the ship stays inside scan range.
  if (state.scanTarget) {
    input.scan = true;
    if (speed > 40) input.brake = true;
    return input;
  }
  // Discover shot, after the scan: dock with the derelict. Creep straight at it:
  // thrust only while slow, brake whenever faster — a controlled ~50 px/s approach
  // that enters the docking ring slow enough to dock instead of blowing past it.
  if (shot === 'discover' && demoTarget && demoTarget.scanned) {
    const dx = demoTarget.x - ship.x;
    const dy = demoTarget.y - ship.y;
    const d = Math.hypot(dx, dy) || 1;
    const edge = d - demoTarget.radius;
    if (edge > DOCK.ring - 8) {
      sector.shipApi.clearWaypoint();
      if (speed > 55) input.brake = true;
      else if (speed < 45) {
        input.ax = dx / d;
        input.ay = dy / d;
      }
    }
    return input;
  }
  if (!demoTarget || demoTarget.scanned) {
    demoTarget = demoPickTarget();
    if (demoTarget && !ship.waypoint) {
      const stand = demoStandoff(demoTarget);
      sector.shipApi.setWaypoint(stand.x, stand.y, demoTarget);
      autoScanSite = demoTarget;
    }
  }
  if (demoTarget) {
    const dist = Math.hypot(demoTarget.x - ship.x, demoTarget.y - ship.y) - demoTarget.radius;
    // Drifted out of range with no waypoint (a bounce, a flare push): fly back in.
    if (!ship.waypoint && dist > SCAN.range) {
      const stand = demoStandoff(demoTarget);
      sector.shipApi.setWaypoint(stand.x, stand.y, demoTarget);
    }
    // Brake in close so a docking approach arrives slow.
    if (dist < 260 && speed > 70) input.brake = true;
    if (!ship.waypoint && dist <= SCAN.range) input.scan = true;
  }
  return input;
}

function demoReady() {
  if (shotReady) return true;
  if (shot === 'cover') return state.surveyedCount >= 2 && ship.thrusting;
  if (shot === 'play') return state.surveyedCount >= 1 && ship.thrusting;
  if (shot === 'discover') {
    const derelict = state.sites.find((s) => s.type === 'derelict');
    return Boolean(derelict && derelict.docked);
  }
  if (shot === 'scan') return Boolean(state.scanTarget && state.scanTarget.scan >= 0.6);
  return false;
}

// --- game flow -----------------------------------------------------------------

function startGame() {
  sector.reset();
  autoScanSite = null;
  demoTarget = null;
  shotReady = false;
  lastScanTick = -1;
  screen = SCREEN_PLAY;
  announce('Survey launched. 10 sites on the chart, 8 minutes on the clock.');
}

function endGame() {
  screen = SCREEN_OVER;
  const total = state.survey + state.credits;
  if (total > best) {
    best = total;
    saveBest(best);
  }
  announce(state.failed
    ? `Ship lost. Score ${total}. Best ${best}.`
    : `Survey complete. Score ${total}. Best ${best}.`);
}

function handleEvents(events) {
  if (events & EVENT_SCAN_START) announce(`Scanning ${state.scanTarget.name}.`);
  if (events & EVENT_SCANNED) {
    audio.scanned();
    announce(`Surveyed. ${state.surveyedCount} of ${state.sites.length} sites done.`);
  }
  if (events & EVENT_DOCKED) audio.docked();
  if (events & EVENT_HIT) {
    audio.hit();
    announce(`Hull strike. Hull ${Math.round(ship.hull)}%.`);
  }
  if (events & EVENT_FLARE_START) {
    audio.flareAlarm();
    announce('Solar flare active. Stay out of the orange band.');
  }
  if (events & EVENT_FLARE_END) announce('Flare passed.');
  if (events & EVENT_RESCUE) {
    audio.rescue();
    announce('Rescued at the waystation. 120 credits fee.');
  }
  if (events & (EVENT_TIME_UP | EVENT_HULL_LOST)) endGame();
}

function step() {
  if (screen !== SCREEN_PLAY) return;
  const input = shot ? demoInput() : readInput();
  // A click-ordered auto-scan: hold E once the autopilot has delivered us in range.
  if (!shot && autoScanSite && !state.scanTarget && !ship.waypoint) {
    const d = Math.hypot(autoScanSite.x - ship.x, autoScanSite.y - ship.y) - autoScanSite.radius;
    if (d <= SCAN.range) input.scan = true;
    if (autoScanSite.scanned) autoScanSite = null;
  }
  if (state.scanTarget) input.scan = true;
  const events = sector.step(STEP, input);
  audio.setThrust(ship.thrusting && screen === SCREEN_PLAY);
  if (state.scanTarget) {
    const tick = Math.floor(state.scanTarget.scan * 10);
    if (tick !== lastScanTick) {
      lastScanTick = tick;
      audio.scanTick();
    }
  } else {
    lastScanTick = -1;
  }
  handleEvents(events);
  if (shot && demoReady()) {
    shotReady = true;
    window.__shotReady = true;
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, MAX_FRAME);
  last = now;
  const time = now / 1000;
  if (screen === SCREEN_PLAY) {
    // Once a shot is staged, freeze the sim: the screenshot must catch the exact
    // staged frame (a scan at 60%, a ship mid-thrust), not the frame after it.
    if (!(shot && shotReady)) {
      const repeats = shot ? SHOT_SPEED : 1;
      for (let i = 0; i < repeats; i += 1) {
        step();
        if (screen !== SCREEN_PLAY) break;
      }
    }
  }
  renderer.draw(state, screen, best, time);
  hud.update(state, screen);
}

let last = performance.now();

// Leaving the tab pauses a running game rather than letting the clock run unseen.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === SCREEN_PLAY) {
    screen = SCREEN_PAUSED;
    audio.setThrust(false);
    announce('Paused.');
  }
});

if (shot) {
  // Shot mode: straight into play, no title, no waiting on a key.
  screen = SCREEN_PLAY;
  announce(`Staging the ${shot} shot.`);
  // Safety net: a scene that never stages still becomes screenshottable.
  setTimeout(() => {
    if (!shotReady) {
      shotReady = true;
      window.__shotReady = true;
    }
  }, 90000);
  requestAnimationFrame(frame);
} else {
  announce('VOIDFARER. Press Space or click to launch.');
  requestAnimationFrame(frame);
}
