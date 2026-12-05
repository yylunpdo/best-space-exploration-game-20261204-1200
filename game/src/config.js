// VOIDFARER — Survey of the Far Reaches.
// Every tuning number and colour in one place. The sector is a 3600x2400 world the camera
// pans across; the canvas shows a 1280x720 logical view scaled to the window, so no rule
// below depends on the screen size.

export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 3600, height: 2400 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Mission clock: eight minutes of survey time. */
export const MISSION_SECONDS = 480;

export const SHIP = {
  radius: 14,
  /** Thrust acceleration, px/s^2. */
  thrust: 300,
  /** Soft top speed; drag keeps the ship under it without a hard clamp. */
  maxSpeed: 430,
  /** Exponential drag per second when no thrust is applied. */
  drag: 0.45,
  /** Brake (Space) damps velocity hard. */
  brake: 2.6,
  /** Fuel burned per second of thrust. */
  fuelBurn: 5.5,
  fuelMax: 100,
  hullMax: 100,
};

export const SCAN = {
  /** How close the ship must be to a site to start a scan. */
  range: 300,
  /** Seconds a scan takes while the ship stays in range. */
  duration: 2.5,
};

export const DOCK = {
  /** Docking needs a slow approach: under this speed, inside the ring. */
  maxSpeed: 70,
  /** Extra ring beyond the body's radius where docking engages. */
  ring: 46,
};

export const FLARE = {
  /** Seconds between flare warnings. */
  period: 78,
  /** Seconds of warning before the band arrives. */
  warn: 8,
  /** Seconds the band sweeps the sector. */
  duration: 12,
  /** Hull lost per second inside the band. */
  hullPerSecond: 5,
  /** Width of the danger band, px. */
  width: 420,
};

export const RESCUE = { fee: 120, refuel: 55 };

export const SITE_COUNT = 10;

export const PALETTE = {
  backdrop: '#04060f',
  deep: '#070b1d',
  nebulaA: '#1b2a5e',
  nebulaB: '#3d1a4d',
  nebulaC: '#0e3a3a',
  star: '#dfe8ff',
  ship: '#ffd166',
  shipFlame: '#ff7b2f',
  thrust: '#7fd4ff',
  waypoint: '#7CFC98',
  scanRing: '#5ef2e0',
  flare: '#ff9a3d',
  danger: '#ff5a4e',
  text: '#e8eefc',
  muted: '#93a1c0',
  panel: 'rgba(8, 14, 32, 0.82)',
  panelBorder: 'rgba(127, 212, 255, 0.35)',
  gold: '#f2c94c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best survey score is kept between visits (this browser only). */
export const BEST_KEY = 'voidfarer.best';
