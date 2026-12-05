// The survey ship: thrust-and-drift physics, fuel, hull, and the waypoint autopilot.
// Position and velocity live in world coordinates; the ship has no grid and no rails, so
// every move is a decision about fuel: thrust is cheap to start and expensive to keep.
import { RESCUE, SHIP, WORLD } from './config.js';

export function createShip(spawn) {
  const ship = {
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    /** Facing angle in radians; the nose follows the last thrust direction. */
    angle: -Math.PI / 2,
    fuel: SHIP.fuelMax,
    hull: SHIP.hullMax,
    /** Thrust is on this step (for the flame and the sound). */
    thrusting: false,
    /** Autopilot target, or null: { x, y } in world coordinates. */
    waypoint: null,
    /** The site the autopilot is steering to, or null. */
    waypointSite: null,
  };

  function speed() {
    return Math.hypot(ship.vx, ship.vy);
  }

  /**
   * One fixed step. `input` is { ax, ay } thrust direction (unit-ish, 0 when idle),
   * `brake` damps velocity, and the autopilot overrides manual thrust when it has a
   * waypoint: it thrusts toward the point and brakes inside the approach cone.
   * Returns the fuel burned this step.
   */
  function step(dt, input, brake) {
    let ax = input.ax;
    let ay = input.ay;
    if (ship.waypoint) {
      const dx = ship.waypoint.x - ship.x;
      const dy = ship.waypoint.y - ship.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 30) {
        // Arrived: stop steering, keep whatever drift is left.
        ship.waypoint = null;
        ship.waypointSite = null;
        ax = 0;
        ay = 0;
      } else {
        // Steer toward the point, easing off as we close in so we do not overshoot.
        const want = Math.min(SHIP.maxSpeed, 90 + dist * 0.55);
        const tx = (dx / dist) * want - ship.vx;
        const ty = (dy / dist) * want - ship.vy;
        const mag = Math.hypot(tx, ty);
        if (mag > 1) {
          ax = tx / mag;
          ay = ty / mag;
        } else {
          ax = 0;
          ay = 0;
        }
      }
    }

    const wantThrust = (ax !== 0 || ay !== 0) && ship.fuel > 0;
    ship.thrusting = wantThrust;
    if (wantThrust) {
      const mag = Math.hypot(ax, ay) || 1;
      ship.vx += (ax / mag) * SHIP.thrust * dt;
      ship.vy += (ay / mag) * SHIP.thrust * dt;
      ship.angle = Math.atan2(ay, ax);
      ship.fuel = Math.max(0, ship.fuel - SHIP.fuelBurn * dt);
    }

    // Drag: gentle when coasting, strong while braking.
    const damp = Math.exp(-(brake ? SHIP.brake : SHIP.drag) * dt);
    ship.vx *= damp;
    ship.vy *= damp;

    // Soft top speed, so a long burn still tops out instead of running away.
    const sp = speed();
    if (sp > SHIP.maxSpeed) {
      ship.vx = (ship.vx / sp) * SHIP.maxSpeed;
      ship.vy = (ship.vy / sp) * SHIP.maxSpeed;
    }

    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;

    // The sector has an edge: bounce softly instead of letting the ship leave the map.
    const m = 30;
    if (ship.x < m) { ship.x = m; ship.vx = Math.abs(ship.vx) * 0.4; }
    if (ship.x > WORLD.width - m) { ship.x = WORLD.width - m; ship.vx = -Math.abs(ship.vx) * 0.4; }
    if (ship.y < m) { ship.y = m; ship.vy = Math.abs(ship.vy) * 0.4; }
    if (ship.y > WORLD.height - m) { ship.y = WORLD.height - m; ship.vy = -Math.abs(ship.vy) * 0.4; }
    return wantThrust ? SHIP.fuelBurn * dt : 0;
  }

  function setWaypoint(x, y, site) {
    ship.waypoint = { x, y };
    ship.waypointSite = site ?? null;
  }

  function clearWaypoint() {
    ship.waypoint = null;
    ship.waypointSite = null;
  }

  function respawnAt(x, y) {
    ship.x = x;
    ship.y = y;
    ship.vx = 0;
    ship.vy = 0;
    ship.fuel = RESCUE.refuel;
    clearWaypoint();
  }

  return { ship, speed, step, setWaypoint, clearWaypoint, respawnAt };
}
