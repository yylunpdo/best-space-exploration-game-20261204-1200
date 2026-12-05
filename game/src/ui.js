// The HUD: DOM panels over the canvas, so text stays crisp at any window size. The
// renderer owns the sector; this module owns the numbers. update() is cheap and runs
// every frame, but only touches the DOM when a value actually changes.
import { MISSION_SECONDS, WORLD } from './config.js';

function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function createHud() {
  const root = document.getElementById('hud');
  const fuelFill = document.getElementById('fuel-fill');
  const fuelText = document.getElementById('fuel-text');
  const hullFill = document.getElementById('hull-fill');
  const hullText = document.getElementById('hull-text');
  const creditsEl = document.getElementById('credits');
  const surveyEl = document.getElementById('survey');
  const scoreEl = document.getElementById('score');
  const clockEl = document.getElementById('clock');
  const objectiveEl = document.getElementById('objective');
  const logEl = document.getElementById('log');
  const bannerEl = document.getElementById('banner');
  const mapCanvas = document.getElementById('minimap');
  const mapCtx = mapCanvas.getContext('2d');
  const scanEl = document.getElementById('scan-status');

  const cache = { fuel: -1, hull: -1, credits: -1, survey: -1, score: -1, clock: '', logLen: -1, banner: '', scan: '', objective: '' };

  function setText(el, key, value) {
    if (cache[key] !== value) {
      cache[key] = value;
      el.textContent = value;
    }
  }

  function drawMinimap(state) {
    const w = mapCanvas.width;
    const h = mapCanvas.height;
    const sx = w / WORLD.width;
    const sy = h / WORLD.height;
    mapCtx.fillStyle = 'rgba(4, 6, 15, 0.85)';
    mapCtx.fillRect(0, 0, w, h);
    mapCtx.strokeStyle = 'rgba(127, 212, 255, 0.35)';
    mapCtx.strokeRect(0.5, 0.5, w - 1, h - 1);
    // Flare band, if one is sweeping.
    if (state.flare === 'active') {
      mapCtx.fillStyle = 'rgba(255, 154, 61, 0.45)';
      mapCtx.fillRect(state.flareX * sx - 3, 0, 6, h);
    }
    for (const site of state.sites) {
      mapCtx.fillStyle = site.scanned ? '#5ef2e0' : site.color;
      mapCtx.beginPath();
      mapCtx.arc(site.x * sx, site.y * sy, site.scanned ? 2.5 : 3.5, 0, Math.PI * 2);
      mapCtx.fill();
    }
    // Asteroid fields as dim patches.
    mapCtx.fillStyle = 'rgba(141, 125, 107, 0.5)';
    for (const field of state.fields) {
      mapCtx.fillRect(field.x * sx - 14, field.y * sy - 10, 28, 20);
    }
    // Waypoint.
    if (state.ship.waypoint) {
      mapCtx.strokeStyle = '#7CFC98';
      mapCtx.beginPath();
      mapCtx.arc(state.ship.waypoint.x * sx, state.ship.waypoint.y * sy, 4, 0, Math.PI * 2);
      mapCtx.stroke();
    }
    // The ship, always on top.
    mapCtx.fillStyle = '#ffd166';
    mapCtx.beginPath();
    mapCtx.arc(state.ship.x * sx, state.ship.y * sy, 4, 0, Math.PI * 2);
    mapCtx.fill();
    mapCtx.strokeStyle = '#e8eefc';
    mapCtx.stroke();
  }

  function update(state, screen) {
    const ship = state.ship;
    const fuelPct = Math.round(ship.fuel);
    if (cache.fuel !== fuelPct) {
      cache.fuel = fuelPct;
      fuelFill.style.width = `${fuelPct}%`;
      fuelFill.classList.toggle('low', fuelPct <= 25);
      fuelText.textContent = `${fuelPct}%`;
    }
    const hullPct = Math.round(ship.hull);
    if (cache.hull !== hullPct) {
      cache.hull = hullPct;
      hullFill.style.width = `${hullPct}%`;
      hullFill.classList.toggle('low', hullPct <= 30);
      hullText.textContent = `${hullPct}%`;
    }
    setText(creditsEl, 'credits', `${state.credits} CR`);
    setText(surveyEl, 'survey', `${state.survey}`);
    setText(scoreEl, 'score', `${state.survey + state.credits}`);
    setText(clockEl, 'clock', fmtClock(state.timeLeft));
    clockEl.classList.toggle('urgent', state.timeLeft <= 60 && state.timeLeft > 0);

    const remaining = state.sites.length - state.surveyedCount;
    const objective = remaining === 0
      ? 'All sites surveyed — dock anywhere to bank your haul.'
      : `${remaining} site${remaining === 1 ? '' : 's'} left to survey · ${state.surveyedCount}/${state.sites.length} done`;
    setText(objectiveEl, 'objective', objective);

    const banner = state.flare === 'warn'
      ? '⚠ SOLAR FLARE INBOUND — clear the marked band'
      : state.flare === 'active'
        ? '☀ SOLAR FLARE ACTIVE — stay out of the orange band'
        : ship.fuel <= 0
          ? '⛽ OUT OF FUEL — rescue tug inbound'
          : '';
    setText(bannerEl, 'banner', banner);
    bannerEl.classList.toggle('show', banner !== '');

    const scan = state.scanTarget
      ? `Scanning ${state.scanTarget.name} — ${Math.floor(state.scanTarget.scan * 100)}%`
      : state.scanTarget === null && ship.waypointSite
        ? `Autopilot → ${ship.waypointSite.name}`
        : '';
    setText(scanEl, 'scan', scan);
    scanEl.classList.toggle('show', scan !== '');

    // Discovery log: the last five entries, newest at the bottom.
    if (cache.logLen !== state.log.length) {
      cache.logLen = state.log.length;
      const tail = state.log.slice(-5);
      logEl.innerHTML = '';
      for (const entry of tail) {
        const li = document.createElement('li');
        li.textContent = `${fmtClock(MISSION_SECONDS - entry.t)}  ${entry.text}`;
        logEl.appendChild(li);
      }
    }

    drawMinimap(state);
    root.classList.toggle('hidden', screen === 'title' || screen === 'over');
  }

  return { update };
}
