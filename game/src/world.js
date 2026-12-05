// The sector: a seeded set of survey sites, drifting asteroid fields, and the mission
// clock. No drawing and no browser in here — step() advances one fixed step and returns
// what happened as bit flags, so the caller can react (sound, log, HUD) without the world
// knowing about screens. Nothing here allocates after createSector returns.
import { DOCK, FLARE, MISSION_SECONDS, RESCUE, SCAN, SITE_COUNT, WORLD } from './config.js';
import { createShip } from './ship.js';
import { int, pick, range, shuffled } from './random.js';

export const EVENT_SCANNED = 1;
export const EVENT_DOCKED = 2;
export const EVENT_HIT = 4;
export const EVENT_FLARE_START = 8;
export const EVENT_FLARE_END = 16;
export const EVENT_RESCUE = 32;
export const EVENT_TIME_UP = 64;
export const EVENT_HULL_LOST = 128;
export const EVENT_SCAN_START = 256;

const NAME_A = ['AURELIA', 'BOREAS', 'CALYPSO', 'DRAKO', 'ELARA', 'FENRIS', 'HALCYON', 'IO', 'KESTREL', 'LYRA', 'NYX', 'ORPHEUS', 'PALLAS', 'QUORRA', 'RHEA', 'SELENE', 'TALOS', 'VEGA', 'WRAITH', 'ZEPHYR'];
const NAME_B = ['PRIME', 'MINOR', 'REACH', 'DEEP', 'GATE', 'SHALLOWS', 'RISE', 'FALL', 'EDGE', 'HOLLOW'];

const SITE_TYPES = [
  { type: 'rocky', label: 'Rocky World', value: 120, color: '#b08968', radius: 52 },
  { type: 'gas', label: 'Gas Giant', value: 200, color: '#e0a458', radius: 86 },
  { type: 'ice', label: 'Ice World', value: 150, color: '#a8d8ea', radius: 58 },
  { type: 'lava', label: 'Lava World', value: 180, color: '#e4572e', radius: 48 },
  { type: 'ocean', label: 'Ocean World', value: 220, color: '#2e86ab', radius: 62 },
  { type: 'station', label: 'Waystation', value: 90, color: '#7CFC98', radius: 44 },
  { type: 'derelict', label: 'Derelict Station', value: 300, color: '#c77dff', radius: 40 },
];

function siteName(random, used) {
  for (let tries = 0; tries < 40; tries += 1) {
    const name = `${pick(random, NAME_A)} ${pick(random, NAME_B)}`;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  return `SITE-${used.size + 1}`;
}

/** A site's resource cache, in credits: planets hold ore, stations hold supplies. */
function cacheFor(random, type) {
  if (type === 'derelict') return int(random, 120, 200);
  if (type === 'station') return int(random, 60, 110);
  if (type === 'gas') return int(random, 70, 130);
  return int(random, 40, 90);
}

export function createSector(random) {
  // --- starfield (drawn, not simulated) -------------------------------------
  const stars = [];
  for (let i = 0; i < 420; i += 1) {
    stars.push({
      x: random() * WORLD.width,
      y: random() * WORLD.height,
      r: range(random, 0.6, 2.1),
      twinkle: range(random, 0, Math.PI * 2),
      layer: random() < 0.5 ? 0.35 : 1,
    });
  }
  const nebulae = [];
  for (let i = 0; i < 7; i += 1) {
    nebulae.push({
      x: random() * WORLD.width,
      y: random() * WORLD.height,
      r: range(random, 260, 520),
      hue: pick(random, ['nebulaA', 'nebulaB', 'nebulaC']),
    });
  }

  // --- survey sites ----------------------------------------------------------
  const usedNames = new Set();
  const typeDeck = shuffled(random, [
    'rocky', 'gas', 'ice', 'lava', 'ocean', 'station', 'derelict',
    'rocky', 'ice', 'ocean',
  ]);
  const sites = [];
  const margin = 260;
  const minGap = 560;
  for (let i = 0; i < SITE_COUNT; i += 1) {
    const def = SITE_TYPES.find((t) => t.type === typeDeck[i]);
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 200; tries += 1) {
      x = range(random, margin, WORLD.width - margin);
      y = range(random, margin, WORLD.height - margin);
      if (sites.every((s) => Math.hypot(s.x - x, s.y - y) > minGap)) break;
    }
    sites.push({
      id: i,
      name: siteName(random, usedNames),
      type: def.type,
      label: def.label,
      value: def.value,
      color: def.color,
      radius: def.radius,
      x,
      y,
      scanned: false,
      docked: false,
      cache: cacheFor(random, def.type),
      cacheTaken: false,
      /** 0..1 scan progress; resets if the ship leaves range. */
      scan: 0,
    });
  }
  const home = sites.find((s) => s.type === 'station') ?? sites[0];

  // --- asteroid fields --------------------------------------------------------
  const fields = [];
  const fieldCenters = [
    { x: WORLD.width * 0.24, y: WORLD.height * 0.72 },
    { x: WORLD.width * 0.68, y: WORLD.height * 0.26 },
    { x: WORLD.width * 0.82, y: WORLD.height * 0.74 },
  ];
  for (const center of fieldCenters) {
    const rocks = [];
    const count = int(random, 8, 11);
    for (let i = 0; i < count; i += 1) {
      rocks.push({
        x: center.x + range(random, -260, 260),
        y: center.y + range(random, -190, 190),
        vx: range(random, -9, 9),
        vy: range(random, -7, 7),
        r: range(random, 10, 26),
        rot: range(random, 0, Math.PI * 2),
        spin: range(random, -0.25, 0.25),
      });
    }
    fields.push({ x: center.x, y: center.y, rocks });
  }

  const shipApi = createShip({ x: home.x + home.radius + 90, y: home.y });
  const ship = shipApi.ship;

  const state = {
    stars,
    nebulae,
    sites,
    fields,
    ship,
    home,
    elapsed: 0,
    timeLeft: MISSION_SECONDS,
    credits: 0,
    survey: 0,
    surveyedCount: 0,
    /** The site currently being scanned, or null. */
    scanTarget: null,
    /** Flare state machine: 'calm' | 'warn' | 'active'. */
    flare: 'calm',
    flareTimer: FLARE.period,
    flareX: 0,
    flareDir: 1,
    flareWarned: false,
    /** Seconds until the next rescue completes, once out of fuel. */
    rescueTimer: 0,
    rescued: false,
    over: false,
    failed: false,
    log: [],
  };

  function logEntry(text) {
    state.log.push({ t: state.elapsed, text });
    if (state.log.length > 24) state.log.shift();
  }

  function nearestSite(x, y, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const site of sites) {
      const d = Math.hypot(site.x - x, site.y - y) - site.radius;
      if (d < bestD) {
        bestD = d;
        best = site;
      }
    }
    return best;
  }

  function reset() {
    for (const site of sites) {
      site.scanned = false;
      site.docked = false;
      site.cacheTaken = false;
      site.scan = 0;
    }
    ship.x = home.x + home.radius + 90;
    ship.y = home.y;
    ship.vx = 0;
    ship.vy = 0;
    ship.fuel = 100;
    ship.hull = 100;
    ship.waypoint = null;
    ship.waypointSite = null;
    state.elapsed = 0;
    state.timeLeft = MISSION_SECONDS;
    state.credits = 0;
    state.survey = 0;
    state.surveyedCount = 0;
    state.scanTarget = null;
    state.flare = 'calm';
    state.flareTimer = FLARE.period;
    state.flareWarned = false;
    state.rescueTimer = 0;
    state.rescued = false;
    state.over = false;
    state.failed = false;
    state.log = [];
    logEntry(`Survey launched from ${home.name}. ${SITE_COUNT} sites on the chart.`);
  }

  /**
   * One fixed step. `input` is { ax, ay, brake, scan } from the player; the autopilot
   * inside the ship overrides thrust when a waypoint is set. Events are bit flags.
   */
  function step(dt, input) {
    if (state.over) return 0;
    let events = 0;
    state.elapsed += dt;
    state.timeLeft = Math.max(0, MISSION_SECONDS - state.elapsed);

    shipApi.step(dt, { ax: input.ax, ay: input.ay }, input.brake);

    // --- scanning ------------------------------------------------------------
    const inRange = state.scanTarget && Math.hypot(state.scanTarget.x - ship.x, state.scanTarget.y - ship.y) - state.scanTarget.radius <= SCAN.range;
    if (state.scanTarget && !inRange) {
      state.scanTarget.scan = 0;
      state.scanTarget = null;
    }
    if (input.scan && !state.scanTarget) {
      const target = nearestSite(ship.x, ship.y, SCAN.range + 120);
      if (target && !target.scanned) {
        state.scanTarget = target;
        events |= EVENT_SCAN_START;
      }
    }
    if (state.scanTarget) {
      const target = state.scanTarget;
      target.scan += dt / SCAN.duration;
      if (target.scan >= 1) {
        target.scan = 1;
        target.scanned = true;
        state.survey += target.value;
        state.surveyedCount += 1;
        logEntry(`SURVEYED ${target.name} — ${target.label}, +${target.value} survey value.`);
        state.scanTarget = null;
        events |= EVENT_SCANNED;
      }
    }

    // --- docking ---------------------------------------------------------------
    for (const site of sites) {
      const d = Math.hypot(site.x - ship.x, site.y - ship.y);
      const inRing = d < site.radius + DOCK.ring;
      const slow = shipApi.speed() < DOCK.maxSpeed;
      if (inRing && slow && !site.docked) {
        site.docked = true;
        let gained = 0;
        if (!site.cacheTaken) {
          gained = site.cache;
          site.cacheTaken = true;
          state.credits += gained;
        }
        if (site.type === 'station') {
          ship.fuel = 100;
          logEntry(`DOCKED at ${site.name} — refuelled to full${gained ? `, +${gained} credits supplies` : ''}.`);
        } else {
          logEntry(`DOCKED at ${site.name} — collected ${gained} credits of ${site.type === 'derelict' ? 'salvage' : 'ore'}.`);
        }
        events |= EVENT_DOCKED;
      } else if (!inRing && site.docked) {
        site.docked = false;
      }
    }

    // --- asteroids: drift, wrap inside their field, collide --------------------
    for (const field of fields) {
      for (const rock of field.rocks) {
        rock.x += rock.vx * dt;
        rock.y += rock.vy * dt;
        rock.rot += rock.spin * dt;
        if (rock.x < field.x - 320) rock.x = field.x + 320;
        if (rock.x > field.x + 320) rock.x = field.x - 320;
        if (rock.y < field.y - 240) rock.y = field.y + 240;
        if (rock.y > field.y + 240) rock.y = field.y - 240;
        const d = Math.hypot(rock.x - ship.x, rock.y - ship.y);
        if (d < rock.r + 14 && state.rescueTimer === 0) {
          // Bounce off and take hull damage; a short grace avoids multi-hit shredding.
          const nx = (ship.x - rock.x) / (d || 1);
          const ny = (ship.y - rock.y) / (d || 1);
          ship.x = rock.x + nx * (rock.r + 15);
          ship.y = rock.y + ny * (rock.r + 15);
          const push = 160;
          ship.vx = nx * push + rock.vx;
          ship.vy = ny * push + rock.vy;
          ship.hull = Math.max(0, ship.hull - 12);
          logEntry(`Hull strike in the asteroid field — hull ${Math.round(ship.hull)}%.`);
          events |= EVENT_HIT;
          if (ship.hull <= 0) {
            state.failed = true;
            state.over = true;
            events |= EVENT_HULL_LOST;
          }
        }
      }
    }

    // --- solar flare: warn, then a band sweeps the sector -----------------------
    state.flareTimer -= dt;
    if (state.flare === 'calm' && state.flareTimer <= FLARE.warn && !state.flareWarned) {
      state.flare = 'warn';
      state.flareWarned = true;
      logEntry('WARNING — solar flare inbound. Clear the marked band.');
    } else if (state.flare === 'warn' && state.flareTimer <= 0) {
      state.flare = 'active';
      state.flareTimer = FLARE.duration;
      state.flareDir = Math.random() < 0.5 ? 1 : -1;
      state.flareX = state.flareDir === 1 ? -FLARE.width : WORLD.width + FLARE.width;
      events |= EVENT_FLARE_START;
    } else if (state.flare === 'active') {
      state.flareX += state.flareDir * ((WORLD.width + FLARE.width * 2) / FLARE.duration) * dt;
      const inside = Math.abs(ship.x - state.flareX) < FLARE.width / 2;
      if (inside) {
        ship.hull = Math.max(0, ship.hull - FLARE.hullPerSecond * dt);
        if (ship.hull <= 0) {
          state.failed = true;
          state.over = true;
          events |= EVENT_HULL_LOST;
        }
      }
      if (state.flareTimer <= 0) {
        state.flare = 'calm';
        state.flareTimer = FLARE.period;
        state.flareWarned = false;
        events |= EVENT_FLARE_END;
      }
    }

    // --- out of fuel: drift, then a rescue tug ----------------------------------
    if (ship.fuel <= 0 && state.rescueTimer === 0 && !state.over) {
      state.rescueTimer = 3;
      logEntry('Fuel empty — drifting. Rescue tug dispatched.');
    }
    if (state.rescueTimer > 0) {
      state.rescueTimer -= dt;
      if (state.rescueTimer <= 0) {
        state.credits = Math.max(0, state.credits - RESCUE.fee);
        shipApi.respawnAt(home.x + home.radius + 90, home.y);
        state.rescued = true;
        logEntry(`Rescue tug recovered the ship at ${home.name} — fee ${RESCUE.fee} credits.`);
        events |= EVENT_RESCUE;
      }
    }

    // --- mission clock ------------------------------------------------------------
    if (state.timeLeft <= 0) {
      state.over = true;
      events |= EVENT_TIME_UP;
    }
    return events;
  }

  function score() {
    return state.survey + state.credits;
  }

  reset();
  return { state, reset, step, score, nearestSite, logEntry, shipApi };
}
