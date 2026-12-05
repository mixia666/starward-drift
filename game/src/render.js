// The renderer: one canvas, a fixed 1280x720 logical field scaled to the window. It paints
// the sector (nebulae, parallax starfield, planets, stations, anomalies, pods), the ship with
// its thrust flame and navigation line, and the HUD: fuel, credits, time, surveys, the
// objective, the discovery log and a minimap. Then the title, pause, complete and stranded
// screens over the top.

import { FIELD, PALETTE, FONT, FONT_MONO, SCAN, STATION } from './config.js';
import { formatTime, objectiveText } from './scan.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_COMPLETE = 'complete';
export const SCREEN_STRANDED = 'stranded';

const MINIMAP = { x: FIELD.width - 200, y: FIELD.height - 200, size: 180 };

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
  }
  resize();
  window.addEventListener('resize', resize);

  function frame(state, screen, best, navTarget, now) {
    const scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    const offsetX = (canvas.width - FIELD.width * scale) / 2;
    const offsetY = (canvas.height - FIELD.height * scale) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
    // Camera: centred on the ship, clamped to the sector so the map never shows void.
    const camX = clamp(state.ship.x - FIELD.width / 2, -3200 - 160, 3200 - FIELD.width / 2 + 160);
    const camY = clamp(state.ship.y - FIELD.height / 2, -3200 - 160, 3200 - FIELD.height / 2 + 160);
    drawSpace(state, camX, camY, now);
    drawBodies(state, camX, camY, now);
    drawShip(state, camX, camY, navTarget, now, screen);
    drawHud(state, screen, best);
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_PAUSED) drawCentred('PAUSED', 'Press P or Space to resume', now);
    else if (screen === SCREEN_COMPLETE) drawComplete(state, best);
    else if (screen === SCREEN_STRANDED) drawStranded(state);
  }

  function drawSpace(state, camX, camY, now) {
    // Deep-space gradient.
    const gradient = ctx.createRadialGradient(FIELD.width / 2, FIELD.height / 2, 80, FIELD.width / 2, FIELD.height / 2, 900);
    gradient.addColorStop(0, PALETTE.deepSpace);
    gradient.addColorStop(1, PALETTE.backdrop);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Nebulae drift slowly with the camera.
    for (const nebula of state.sector.nebulae) {
      const x = nebula.x - camX * 0.25;
      const y = nebula.y - camY * 0.25;
      const wrappedX = wrap(x, -1200, FIELD.width + 1200);
      const wrappedY = wrap(y, -900, FIELD.height + 900);
      const glow = ctx.createRadialGradient(wrappedX, wrappedY, 0, wrappedX, wrappedY, nebula.radius * 0.6);
      glow.addColorStop(0, nebula.color);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = glow;
      ctx.fillRect(wrappedX - nebula.radius, wrappedY - nebula.radius, nebula.radius * 2, nebula.radius * 2);
    }
    ctx.globalAlpha = 1;
    // Parallax starfield: each layer wraps in its own tile.
    for (const layer of state.sector.starfield) {
      for (const star of layer.stars) {
        const x = wrap(star.x - camX * layer.parallax, 0, 2400) - 560;
        const y = wrap(star.y - camY * layer.parallax, 0, 1600) - 440;
        if (x < -10 || x > FIELD.width + 10 || y < -10 || y > FIELD.height + 10) continue;
        const twinkle = 0.55 + 0.45 * Math.sin(now * 1.7 + star.twinkle);
        ctx.globalAlpha = twinkle;
        ctx.fillStyle = star.size > 2 ? '#cfe4ff' : '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, star.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawBodies(state, camX, camY, now) {
    const toScreen = (x, y) => ({ x: x - camX, y: y - camY });
    for (const anomaly of state.sector.anomalies) {
      const p = toScreen(anomaly.x, anomaly.y);
      if (!onScreen(p)) continue;
      const pulse = 0.6 + 0.4 * Math.sin(now * 2.4);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(now * 0.4);
      ctx.strokeStyle = anomaly.surveyed ? PALETTE.green : `rgba(255, 190, 90, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -20); ctx.lineTo(14, 0); ctx.lineTo(0, 20); ctx.lineTo(-14, 0); ctx.closePath();
      ctx.stroke();
      ctx.restore();
      label(p.x, p.y - 30, anomaly.surveyed ? `${anomaly.name} ✓` : `${anomaly.name} ?`, anomaly.surveyed ? PALETTE.green : '#ffbe5a');
    }
    for (const pod of state.sector.pods) {
      if (pod.taken) continue;
      const p = toScreen(pod.x, pod.y);
      if (!onScreen(p)) continue;
      const bob = Math.sin(now * 2 + pod.phase) * 3;
      ctx.fillStyle = '#ffb454';
      ctx.strokeStyle = 'rgba(255,180,84,0.5)';
      ctx.lineWidth = 1.5;
      hexagon(p.x, p.y + bob, POD_RADIUS);
      ctx.fillStyle = '#1a1206';
      ctx.font = `bold 11px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('F', p.x, p.y + bob + 0.5);
    }
    for (const station of state.sector.stations) {
      const p = toScreen(station.x, station.y);
      if (!onScreen(p)) continue;
      const blink = Math.sin(now * 3) > 0 ? '#7be495' : '#2a6b44';
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(now * 0.25);
      ctx.strokeStyle = '#9fb4d8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, STATION.radius * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(-now * 0.5);
      ctx.strokeStyle = 'rgba(159,180,216,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, STATION.radius * 0.85, 0.3, Math.PI * 0.9);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#dfe9ff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = blink;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 16, 3, 0, Math.PI * 2);
      ctx.fill();
      label(p.x, p.y - STATION.radius - 14, station.name, '#9fb4d8');
      label(p.x, p.y + STATION.radius + 18, 'REFUEL — dock slow & close', PALETTE.muted, 11);
    }
    for (const planet of state.sector.planets) {
      const p = toScreen(planet.x, planet.y);
      if (!onScreen(p, planet.radius + 90)) continue;
      // Atmosphere glow.
      const glow = ctx.createRadialGradient(p.x, p.y, planet.radius * 0.7, p.x, p.y, planet.radius * 1.5);
      glow.addColorStop(0, hexAlpha(planet.color, 0.28));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, planet.radius * 1.5, 0, Math.PI * 2);
      ctx.fill();
      // Lit sphere: light from the top left.
      const shade = ctx.createRadialGradient(p.x - planet.radius * 0.35, p.y - planet.radius * 0.4, planet.radius * 0.1, p.x, p.y, planet.radius);
      shade.addColorStop(0, planet.color);
      shade.addColorStop(1, planet.dark);
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.arc(p.x, p.y, planet.radius, 0, Math.PI * 2);
      ctx.fill();
      // Surface bands for texture.
      ctx.strokeStyle = hexAlpha(planet.dark, 0.5);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, planet.radius * 0.55, 0.4, Math.PI * 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, planet.radius * 0.8, Math.PI * 1.1, Math.PI * 1.7);
      ctx.stroke();
      if (planet.ring) {
        ctx.strokeStyle = 'rgba(220, 200, 255, 0.65)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, planet.radius * 1.7, planet.radius * 0.42, -0.35, 0, Math.PI * 2);
        ctx.stroke();
      }
      label(p.x, p.y - planet.radius - 26, planet.name, '#ffffff', 14, true);
      label(p.x, p.y - planet.radius - 10, planet.surveyed ? `✓ SURVEYED — ${planet.resource}` : `${planet.kind} — ${planet.resource}`, planet.surveyed ? PALETTE.green : PALETTE.muted, 11);
      // Scan ring: fills while a scan runs on this body.
      if (state.scan.target === planet && state.scan.progress > 0) {
        ctx.strokeStyle = PALETTE.scanRing;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(p.x, p.y, planet.radius + 16, -Math.PI / 2, -Math.PI / 2 + state.scan.progress * Math.PI * 2);
        ctx.stroke();
        label(p.x, p.y + planet.radius + 26, `SCANNING… ${Math.round(state.scan.progress * 100)}%`, PALETTE.scanRing, 12, true);
      }
    }
    // Scan ring on an anomaly target.
    if (state.scan.target && state.scan.kind === 'anomaly' && state.scan.progress > 0) {
      const p = toScreen(state.scan.target.x, state.scan.target.y);
      ctx.strokeStyle = PALETTE.scanRing;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 34, -Math.PI / 2, -Math.PI / 2 + state.scan.progress * Math.PI * 2);
      ctx.stroke();
      label(p.x, p.y + 48, `SCANNING… ${Math.round(state.scan.progress * 100)}%`, PALETTE.scanRing, 12, true);
    }
  }

  function drawShip(state, camX, camY, navTarget, now, screen) {
    const ship = state.ship;
    const x = ship.x - camX;
    const y = ship.y - camY;
    // Navigation line to the clicked target, or to the next survey when none is set.
    const target = navTarget ?? nextSurveyPoint(state);
    if (target && screen !== SCREEN_TITLE) {
      ctx.save();
      ctx.setLineDash([8, 8]);
      ctx.strokeStyle = 'rgba(123, 228, 149, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(target.x - camX, target.y - camY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.waypoint;
      ctx.beginPath();
      ctx.arc(target.x - camX, target.y - camY, 5 + Math.sin(now * 4) * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Scan range hint when a target is near.
    if (state.scan.target) {
      ctx.strokeStyle = 'rgba(111, 211, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, SCAN.range, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ship.angle);
    // Flame, flickering while the engines burn.
    if (ship.flame > 0.05) {
      const flicker = 0.8 + 0.4 * Math.sin(now * 40);
      const length = (16 + 14 * ship.flame) * flicker;
      const flame = ctx.createLinearGradient(-12, 0, -12 - length, 0);
      flame.addColorStop(0, 'rgba(255, 200, 90, 0.95)');
      flame.addColorStop(1, 'rgba(255, 90, 40, 0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-12, -6);
      ctx.lineTo(-12 - length, 0);
      ctx.lineTo(-12, 6);
      ctx.closePath();
      ctx.fill();
    }
    // Hull: a survey-ship silhouette — dart nose, swept wings, twin pods.
    ctx.fillStyle = PALETTE.ship;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-8, -11);
    ctx.lineTo(-14, -5);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-14, 5);
    ctx.lineTo(-8, 11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2a4a6b';
    ctx.beginPath();
    ctx.arc(6, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.accent;
    ctx.beginPath();
    ctx.arc(7, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Low-fuel warning above the ship.
    if (ship.fuel > 0 && ship.fuel < 25 && Math.sin(now * 6) > 0) {
      label(x, y - 34, 'LOW FUEL', PALETTE.fuel, 12, true);
    }
  }

  function drawHud(state, screen, best) {
    if (screen === SCREEN_TITLE) return;
    const ship = state.ship;
    // Top-left: ship and objective.
    panel(16, 14, 470, 62);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `11px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('SSV KESTREL  ·  VERIDIAN SECTOR SURVEY', 30, 34);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `13px ${FONT}`;
    ctx.fillText(objectiveText(state.sector, ship), 30, 58);
    // Top-right: the resource figures. Row 1: fuel bar and surveys. Row 2: credits and time.
    panel(FIELD.width - 330, 14, 314, 62);
    const fuelColor = ship.fuel < 25 ? PALETTE.red : PALETTE.fuel;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `11px ${FONT_MONO}`;
    ctx.fillText('FUEL', FIELD.width - 316, 34);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(FIELD.width - 272, 24, 90, 12);
    ctx.fillStyle = fuelColor;
    ctx.fillRect(FIELD.width - 272, 24, 90 * (ship.fuel / 100), 12);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `12px ${FONT_MONO}`;
    ctx.fillText(`${Math.round(ship.fuel)}%`, FIELD.width - 174, 35);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 12px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(`SURVEYS ${state.surveyedCount}/7`, FIELD.width - 30, 35);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `11px ${FONT_MONO}`;
    ctx.fillText('CREDITS', FIELD.width - 316, 58);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 14px ${FONT_MONO}`;
    ctx.fillText(`⧫ ${state.credits}`, FIELD.width - 246, 59);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `11px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(`TIME ${formatTime(state.time)}`, FIELD.width - 30, 58);
    ctx.textAlign = 'left';
    // Bottom-left: the log of what was found.
    const logEntries = state.log.slice(-5);
    const logHeight = 30 + logEntries.length * 30;
    panel(16, FIELD.height - 16 - logHeight, 500, logHeight);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 11px ${FONT_MONO}`;
    ctx.fillText('DISCOVERY LOG', 30, FIELD.height - 16 - logHeight + 20);
    ctx.font = `12px ${FONT}`;
    logEntries.forEach((entry, index) => {
      const y = FIELD.height - 16 - logHeight + 42 + index * 30;
      ctx.fillStyle = entry.kind === 'planet' ? PALETTE.accent : '#ffbe5a';
      ctx.fillText(`${formatTime(entry.time)}  ${entry.title} — ${entry.value > 0 ? `+${entry.value} CR` : ''}`, 30, y);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `11px ${FONT}`;
      ctx.fillText(truncate(entry.detail, 62), 30, y + 13);
      ctx.font = `12px ${FONT}`;
    });
    if (logEntries.length === 0) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `12px ${FONT}`;
      ctx.fillText('No discoveries yet — fly to a planet and hold E to scan it.', 30, FIELD.height - 16 - logHeight + 46);
    }
    // Bottom-right: minimap.
    drawMinimap(state);
    // Bottom-centre hint, centred in the gap between the log panel and the minimap.
    ctx.fillStyle = 'rgba(147, 163, 196, 0.85)';
    ctx.font = `11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('WASD / arrows thrust  ·  E scan  ·  click to set a nav target  ·  P pause  ·  M mute', 793, FIELD.height - 10);
    ctx.textAlign = 'left';
  }

  function drawMinimap(state) {
    const { x, y, size } = MINIMAP;
    panel(x - 10, y - 10, size + 20, size + 20);
    const toMap = (wx, wy) => ({ x: x + ((wx + 3200) / 6400) * size, y: y + ((wy + 3200) / 6400) * size });
    ctx.fillStyle = 'rgba(5, 7, 15, 0.9)';
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = 'rgba(120,180,255,0.25)';
    ctx.strokeRect(x, y, size, size);
    for (const planet of state.sector.planets) {
      const p = toMap(planet.x, planet.y);
      ctx.fillStyle = planet.surveyed ? PALETTE.green : planet.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, planet.surveyed ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const station of state.sector.stations) {
      const p = toMap(station.x, station.y);
      ctx.fillStyle = '#9fb4d8';
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
    }
    for (const anomaly of state.sector.anomalies) {
      if (anomaly.surveyed) continue;
      const p = toMap(anomaly.x, anomaly.y);
      ctx.fillStyle = '#ffbe5a';
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    const ship = toMap(state.ship.x, state.ship.y);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `10px ${FONT_MONO}`;
    ctx.fillText('SECTOR MAP', x, y - 16);
  }

  function drawTitle(state, best) {
    ctx.fillStyle = 'rgba(4, 6, 14, 0.45)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.accent;
    ctx.font = `600 15px ${FONT_MONO}`;
    ctx.fillText('A SURVEY OF THE VERIDIAN SECTOR', FIELD.width / 2, 168);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 76px ${FONT}`;
    ctx.fillText('STARWARD DRIFT', FIELD.width / 2, 248);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `17px ${FONT}`;
    ctx.fillText('Pilot the survey ship SSV Kestrel across a living sector. Scan seven worlds,', FIELD.width / 2, 292);
    ctx.fillText('salvage what the dark hides, and mind your fuel — the stars do not forgive.', FIELD.width / 2, 318);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `15px ${FONT}`;
    ctx.fillText('WASD / arrows — thrust    ·    E — scan a world    ·    Click — set a nav target', FIELD.width / 2, 372);
    ctx.fillText('Dock slow at a station to refuel    ·    Fuel pods drift between the rings', FIELD.width / 2, 398);
    if (best > 0) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `bold 15px ${FONT_MONO}`;
      ctx.fillText(`BEST HAUL  ⧫ ${best} CR`, FIELD.width / 2, 446);
    }
    const blink = 0.6 + 0.4 * Math.sin(Date.now() / 350);
    ctx.globalAlpha = blink;
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO LAUNCH', FIELD.width / 2, 510);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  function drawCentred(title, subtitle) {
    ctx.fillStyle = 'rgba(4, 6, 14, 0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 54px ${FONT}`;
    ctx.fillText(title, FIELD.width / 2, FIELD.height / 2 - 10);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `17px ${FONT}`;
    ctx.fillText(subtitle, FIELD.width / 2, FIELD.height / 2 + 30);
    ctx.textAlign = 'left';
  }

  function drawComplete(state, best) {
    ctx.fillStyle = 'rgba(4, 10, 8, 0.6)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.green;
    ctx.font = `bold 52px ${FONT}`;
    ctx.fillText('SECTOR SURVEY COMPLETE', FIELD.width / 2, 250);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `20px ${FONT}`;
    ctx.fillText('All seven worlds charted. The Veridian Sector is yours, surveyor.', FIELD.width / 2, 300);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 26px ${FONT_MONO}`;
    ctx.fillText(`⧫ ${state.credits} CR  ·  ${formatTime(state.time)}  ·  7/7 SURVEYS`, FIELD.width / 2, 356);
    if (state.credits >= best && state.credits > 0) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `15px ${FONT_MONO}`;
      ctx.fillText('★ NEW BEST HAUL ★', FIELD.width / 2, 396);
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `16px ${FONT}`;
    ctx.fillText('Press Space or click to fly the sector again', FIELD.width / 2, 452);
    ctx.textAlign = 'left';
  }

  function drawStranded(state) {
    ctx.fillStyle = 'rgba(14, 4, 6, 0.6)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.red;
    ctx.font = `bold 52px ${FONT}`;
    ctx.fillText('STRANDED', FIELD.width / 2, 250);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `20px ${FONT}`;
    ctx.fillText('Tanks dry, adrift in the dark. The Kestrel will not fly on hope alone.', FIELD.width / 2, 300);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `16px ${FONT}`;
    ctx.fillText(`You charted ${state.surveyedCount}/7 worlds and banked ⧫ ${state.credits} CR before the drift.`, FIELD.width / 2, 344);
    ctx.fillText('Press Space or click to launch again — and watch the fuel gauge.', FIELD.width / 2, 386);
    ctx.textAlign = 'left';
  }

  // ---- small helpers ----

  function panel(x, y, width, height) {
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 8);
    ctx.fill();
    ctx.stroke();
  }

  function label(x, y, text, color, size = 12, bold = false) {
    ctx.fillStyle = color;
    ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, x, y);
    ctx.textAlign = 'left';
  }

  function hexagon(x, y, radius) {
    ctx.beginPath();
    for (let index = 0; index < 6; index += 1) {
      const angle = (Math.PI / 3) * index - Math.PI / 6;
      const px = x + Math.cos(angle) * radius;
      const py = y + Math.sin(angle) * radius;
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function nextSurveyPoint(state) {
    const next = state.sector.planets.find((planet) => !planet.surveyed);
    return next ? { x: next.x, y: next.y } : null;
  }

  function onScreen(p, margin = 60) {
    return p.x > -margin && p.x < FIELD.width + margin && p.y > -margin && p.y < FIELD.height + margin;
  }

  function truncate(text, max) {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  }

  function hexAlpha(hex, alpha) {
    const r = Number.parseInt(hex.slice(1, 3), 16);
    const g = Number.parseInt(hex.slice(3, 5), 16);
    const b = Number.parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function wrap(value, min, max) {
    const span = max - min;
    return ((((value - min) % span) + span) % span) + min;
  }

  return { draw: frame };
}

const POD_RADIUS = 12;
