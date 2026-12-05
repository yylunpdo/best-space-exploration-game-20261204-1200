// Drawing only: the sector's state and the camera in, pixels out. The 1280x720 view is
// scaled to fit the window and centred, the margin filled with the backdrop colour. The
// camera follows the ship and never shows outside the sector. Nothing here changes state.
import { FLARE, PALETTE, VIEW, WORLD } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, baseline) {
    if (!fonts.has(size)) fonts.set(size, `${size}px system-ui, -apple-system, "Segoe UI", sans-serif`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = baseline ?? 'alphabetic';
    context.fillText(value, x, y);
  }

  function circle(x, y, r, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  function drawBackground(state, time) {
    context.fillStyle = PALETTE.deep;
    context.fillRect(camera.x - 40, camera.y - 40, VIEW.width + 80, VIEW.height + 80);
    // Nebulae: big soft radial blobs, drawn first so stars sit on top of them.
    for (const neb of state.nebulae) {
      const grad = context.createRadialGradient(neb.x, neb.y, 0, neb.x, neb.y, neb.r);
      grad.addColorStop(0, PALETTE[neb.hue]);
      grad.addColorStop(1, 'rgba(4, 6, 15, 0)');
      context.globalAlpha = 0.55;
      context.fillStyle = grad;
      context.beginPath();
      context.arc(neb.x, neb.y, neb.r, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
    // Stars, two parallax layers: the far layer moves slower than the camera.
    for (const star of state.stars) {
      const sx = star.layer === 1 ? star.x : camera.x + (star.x - camera.x) * 0.35;
      const sy = star.layer === 1 ? star.y : camera.y + (star.y - camera.y) * 0.35;
      if (sx < camera.x - 10 || sx > camera.x + VIEW.width + 10 || sy < camera.y - 10 || sy > camera.y + VIEW.height + 10) continue;
      const tw = 0.55 + 0.45 * Math.sin(time * 1.7 + star.twinkle);
      context.globalAlpha = tw;
      circle(sx, sy, star.r, PALETTE.star);
    }
    context.globalAlpha = 1;
    // Sector edge: a faint boundary so the map reads as a bounded chart.
    context.strokeStyle = 'rgba(127, 212, 255, 0.18)';
    context.lineWidth = 2;
    context.strokeRect(4, 4, WORLD.width - 8, WORLD.height - 8);
  }

  function drawSite(site, time) {
    const pulse = 1 + 0.03 * Math.sin(time * 2 + site.id);
    const r = site.radius * pulse;
    if (site.type === 'gas') {
      const grad = context.createRadialGradient(site.x - r * 0.3, site.y - r * 0.3, r * 0.1, site.x, site.y, r);
      grad.addColorStop(0, '#f6d493');
      grad.addColorStop(0.55, site.color);
      grad.addColorStop(1, '#7a4a12');
      context.fillStyle = grad;
      context.beginPath();
      context.arc(site.x, site.y, r, 0, Math.PI * 2);
      context.fill();
      // Bands and a ring.
      context.strokeStyle = 'rgba(246, 212, 147, 0.55)';
      context.lineWidth = 5;
      context.beginPath();
      context.ellipse(site.x, site.y, r * 1.05, r * 0.32, -0.25, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = 'rgba(232, 238, 252, 0.5)';
      context.lineWidth = 3;
      context.beginPath();
      context.ellipse(site.x, site.y, r * 1.45, r * 0.42, -0.25, 0, Math.PI * 2);
      context.stroke();
    } else if (site.type === 'station' || site.type === 'derelict') {
      // A ring station: hub, spokes, docking ring.
      context.strokeStyle = site.color;
      context.lineWidth = 5;
      context.beginPath();
      context.arc(site.x, site.y, r, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.arc(site.x, site.y, r * 0.45, 0, Math.PI * 2);
      context.stroke();
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2 + time * 0.05;
        context.beginPath();
        context.moveTo(site.x + Math.cos(a) * r * 0.45, site.y + Math.sin(a) * r * 0.45);
        context.lineTo(site.x + Math.cos(a) * r, site.y + Math.sin(a) * r);
        context.stroke();
      }
      circle(site.x, site.y, r * 0.22, site.color);
      if (site.type === 'derelict') {
        // Derelict: dim, with a blinking distress light.
        const blink = Math.floor(time * 1.4) % 2 === 0;
        if (blink) circle(site.x + r * 0.7, site.y - r * 0.6, 4, '#ff5a4e');
      }
    } else {
      const grad = context.createRadialGradient(site.x - r * 0.35, site.y - r * 0.35, r * 0.1, site.x, site.y, r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.25, site.color);
      grad.addColorStop(1, '#0a0d18');
      context.fillStyle = grad;
      context.beginPath();
      context.arc(site.x, site.y, r, 0, Math.PI * 2);
      context.fill();
      if (site.type === 'lava') {
        context.fillStyle = 'rgba(255, 190, 60, 0.7)';
        context.beginPath();
        context.arc(site.x - r * 0.3, site.y + r * 0.2, r * 0.22, 0, Math.PI * 2);
        context.arc(site.x + r * 0.35, site.y - r * 0.25, r * 0.16, 0, Math.PI * 2);
        context.fill();
      }
      if (site.type === 'ice' || site.type === 'ocean') {
        context.strokeStyle = 'rgba(232, 238, 252, 0.35)';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(site.x, site.y, r * 0.72, 0.4, 2.2);
        context.arc(site.x, site.y, r * 0.5, 3.4, 5.1);
        context.stroke();
      }
    }
    // Scan ring while a scan runs; dashed survey ring once scanned.
    if (site.scan > 0 && site.scan < 1) {
      context.strokeStyle = PALETTE.scanRing;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(site.x, site.y, r + 14, -Math.PI / 2, -Math.PI / 2 + site.scan * Math.PI * 2);
      context.stroke();
    }
    if (site.scanned) {
      context.setLineDash([6, 6]);
      context.strokeStyle = 'rgba(94, 242, 224, 0.6)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(site.x, site.y, r + 10, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
    }
    // Name label, always readable against the dark.
    context.font = '600 15px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'top';
    context.fillStyle = 'rgba(4, 6, 15, 0.75)';
    const label = site.scanned ? `${site.name} ✓` : site.name;
    const w = context.measureText(label).width;
    context.fillRect(site.x - w / 2 - 5, site.y + r + 8, w + 10, 21);
    context.fillStyle = site.scanned ? PALETTE.scanRing : PALETTE.text;
    context.fillText(label, site.x, site.y + r + 11);
    // Small value tag under the name.
    context.font = '12px system-ui, sans-serif';
    context.fillStyle = PALETTE.muted;
    context.fillText(site.scanned ? 'surveyed' : `${site.label} · ${site.value} value`, site.x, site.y + r + 31);
  }

  function drawRocks(state) {
    for (const field of state.fields) {
      for (const rock of field.rocks) {
        context.save();
        context.translate(rock.x, rock.y);
        context.rotate(rock.rot);
        context.fillStyle = '#8d7d6b';
        context.beginPath();
        context.moveTo(-rock.r, -rock.r * 0.4);
        context.lineTo(-rock.r * 0.3, -rock.r);
        context.lineTo(rock.r * 0.8, -rock.r * 0.5);
        context.lineTo(rock.r, rock.r * 0.4);
        context.lineTo(rock.r * 0.2, rock.r);
        context.lineTo(-rock.r * 0.7, rock.r * 0.6);
        context.closePath();
        context.fill();
        context.fillStyle = '#5d5348';
        context.beginPath();
        context.arc(-rock.r * 0.2, rock.r * 0.1, rock.r * 0.25, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
    }
  }

  function drawShip(ship, time) {
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    // Engine flame while thrusting, flickering with time.
    if (ship.thrusting) {
      const flick = 16 + 7 * Math.sin(time * 42) + Math.random() * 5;
      context.fillStyle = PALETTE.shipFlame;
      context.beginPath();
      context.moveTo(-12, 7);
      context.lineTo(-12 - flick, 0);
      context.lineTo(-12, -7);
      context.closePath();
      context.fill();
    }
    // Hull: a survey dart, gold nose, pale spine.
    context.fillStyle = PALETTE.ship;
    context.beginPath();
    context.moveTo(20, 0);
    context.lineTo(-12, 11);
    context.lineTo(-6, 0);
    context.lineTo(-12, -11);
    context.closePath();
    context.fill();
    context.fillStyle = '#e8eefc';
    context.beginPath();
    context.moveTo(20, 0);
    context.lineTo(-2, 4);
    context.lineTo(-2, -4);
    context.closePath();
    context.fill();
    // Cockpit dot.
    circle(6, 0, 2.5, '#0a0d18');
    context.restore();
    // Out-of-fuel drift marker.
    if (ship.fuel <= 0) {
      text('OUT OF FUEL', ship.x, ship.y - 30, 13, PALETTE.danger, 'center');
    }
  }

  function drawWaypoint(ship, time) {
    if (!ship.waypoint) return;
    const blink = 0.55 + 0.45 * Math.sin(time * 5);
    context.globalAlpha = blink;
    context.strokeStyle = PALETTE.waypoint;
    context.lineWidth = 2;
    const { x, y } = ship.waypoint;
    context.beginPath();
    context.arc(x, y, 12, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.moveTo(x - 18, y);
    context.lineTo(x - 6, y);
    context.moveTo(x + 6, y);
    context.lineTo(x + 18, y);
    context.moveTo(x, y - 18);
    context.lineTo(x, y - 6);
    context.moveTo(x, y + 6);
    context.lineTo(x, y + 18);
    context.stroke();
    context.globalAlpha = 1;
  }

  function drawFlare(state) {
    if (state.flare === 'calm') return;
    const x = state.flareX;
    if (state.flare === 'warn') {
      // The warning shows where the band will arrive: the whole sector edge glows.
      context.fillStyle = 'rgba(255, 154, 61, 0.08)';
      context.fillRect(camera.x, camera.y, VIEW.width, VIEW.height);
      return;
    }
    const grad = context.createLinearGradient(x - FLARE.width / 2, 0, x + FLARE.width / 2, 0);
    grad.addColorStop(0, 'rgba(255, 154, 61, 0)');
    grad.addColorStop(0.5, 'rgba(255, 154, 61, 0.30)');
    grad.addColorStop(1, 'rgba(255, 154, 61, 0)');
    context.fillStyle = grad;
    context.fillRect(x - FLARE.width / 2, camera.y - 40, FLARE.width, VIEW.height + 80);
    context.strokeStyle = 'rgba(255, 90, 78, 0.7)';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x - FLARE.width / 2, camera.y);
    context.lineTo(x - FLARE.width / 2, camera.y + VIEW.height);
    context.moveTo(x + FLARE.width / 2, camera.y);
    context.lineTo(x + FLARE.width / 2, camera.y + VIEW.height);
    context.stroke();
  }

  function drawScanBeam(state) {
    const target = state.scanTarget;
    if (!target) return;
    const ship = state.ship;
    context.strokeStyle = 'rgba(94, 242, 224, 0.5)';
    context.lineWidth = 1.5;
    context.setLineDash([4, 6]);
    context.beginPath();
    context.moveTo(ship.x, ship.y);
    context.lineTo(target.x, target.y);
    context.stroke();
    context.setLineDash([]);
    text(`SCANNING ${target.name} ${Math.floor(target.scan * 100)}%`, (ship.x + target.x) / 2, (ship.y + target.y) / 2 - 14, 13, PALETTE.scanRing, 'center');
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const lineH = 30;
    const height = 150 + lines.length * lineH + 64;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 1.5;
    context.strokeRect(x, y, width, height);
    text(title, VIEW.width / 2, y + 62, 44, PALETTE.text, 'center');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], VIEW.width / 2, y + 118 + i * lineH, 19, PALETTE.muted, 'center');
    }
    text(prompt, VIEW.width / 2, y + height - 26, 20, PALETTE.gold, 'center');
  }

  /** Paint one frame. `screen` is one of the SCREEN_* constants; `best` is the saved best score. */
  function draw(state, screen, best, time) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    // Camera: follow the ship, clamped to the sector.
    const ship = state.ship;
    camera.x = clamp(ship.x - VIEW.width / 2, 0, WORLD.width - VIEW.width);
    camera.y = clamp(ship.y - VIEW.height / 2, 0, WORLD.height - VIEW.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x - camera.x * view.scale, view.y - camera.y * view.scale);
    drawBackground(state, time);
    drawFlare(state);
    for (const site of state.sites) drawSite(site, time);
    drawRocks(state);
    drawWaypoint(ship, time);
    drawScanBeam(state);
    drawShip(ship, time);

    // Panels are drawn in view space, not world space.
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      drawPanel('VOIDFARER', [
        'Survey of the Far Reaches',
        'Chart 10 sites in 8 minutes. Thrust costs fuel — plan your route.',
        'WASD / arrows thrust · Space brake · E scan · Click a site to fly there',
        `Best survey ${best}`,
      ], 'Press Space or click to launch');
      return;
    }
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The sector waits for no one — except now.'], 'Press P to resume');
      return;
    }
    if (screen === SCREEN_OVER) {
      const lines = state.failed
        ? ['Hull lost. The survey ends here.', `Survey value ${state.survey} · Credits ${state.credits}`, `Sites surveyed ${state.surveyedCount} of ${state.sites.length}`]
        : ['Mission clock reached zero.', `Survey value ${state.survey} · Credits ${state.credits}`, `Sites surveyed ${state.surveyedCount} of ${state.sites.length}`];
      drawPanel(state.failed ? 'SHIP LOST' : 'SURVEY COMPLETE', [...lines, `Total score ${state.survey + state.credits} · Best ${best}`], 'Press Space or click to fly again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, camera: () => ({ ...camera }) };
}
