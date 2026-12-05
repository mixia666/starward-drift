// Scanning and the discovery log. Hold the scan key (or the scan button) near a planet or an
// anomaly: a ring fills, the survey lands, the log records what was found and the credits
// pay out. Each discovery names the next move: the log always points at the nearest body
// still worth reaching.

import { SCAN } from './config.js';
import { nextUnsurveyedPlanet } from './sector.js';

/** A fresh scan state: nothing targeted, no progress. */
export function createScan() {
  return { target: null, kind: null, progress: 0, active: false };
}

/**
 * Advance the scan one step. `wantScan` is true while the player holds the scan key.
 * Returns an event object when a survey completes, else null.
 */
export function stepScan(scan, sector, ship, wantScan, time) {
  // Find the nearest scannable body in range: an unsurveyed planet first, then an anomaly.
  let target = null;
  let kind = null;
  for (const planet of sector.planets) {
    if (planet.surveyed) continue;
    if (Math.hypot(planet.x - ship.x, planet.y - ship.y) <= SCAN.range + planet.radius) {
      target = planet;
      kind = 'planet';
      break;
    }
  }
  if (!target) {
    for (const anomaly of sector.anomalies) {
      if (anomaly.surveyed) continue;
      if (Math.hypot(anomaly.x - ship.x, anomaly.y - ship.y) <= SCAN.range) {
        target = anomaly;
        kind = 'anomaly';
        break;
      }
    }
  }

  if (!target || target !== scan.target) {
    scan.target = target;
    scan.kind = kind;
    scan.progress = 0;
  }
  scan.active = Boolean(target) && wantScan;
  if (!scan.active) {
    // Let a half-finished scan fade, not vanish, when the key is released.
    if (scan.progress > 0) scan.progress = Math.max(0, scan.progress - 0.01);
    return null;
  }
  scan.progress += 1 / SCAN.seconds / 60;
  if (scan.progress < 1) return null;

  // The survey lands.
  scan.progress = 0;
  scan.target = null;
  target.surveyed = true;
  const entry = {
    time,
    title: kind === 'planet' ? `Surveyed ${target.name}` : `Logged ${target.name}`,
    detail: kind === 'planet'
      ? `${target.resource} +${target.value} CR — ${target.blurb}`
      : `Salvage +${target.value} CR — ${target.blurb}`,
    value: target.value,
    kind,
  };
  return { type: 'discovery', entry };
}

/** Format a mission-clock time (seconds) as MM:SS. */
export function formatTime(seconds) {
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

/** The current objective line for the HUD: what to do next, and where it is. */
export function objectiveText(sector, ship) {
  const next = nextUnsurveyedPlanet(sector);
  if (!next) return 'Sector survey complete — return to Halcyon Station, surveyor.';
  const distance = Math.round(Math.hypot(next.x - ship.x, next.y - ship.y));
  const direction = compassDirection(next.x - ship.x, next.y - ship.y);
  return `Next survey: ${next.name} (${next.kind}) — ${distance}m ${direction}`;
}

/** A compass word for a direction vector, for the objective line. */
export function compassDirection(dx, dy) {
  const angle = Math.atan2(dy, dx);
  const words = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  const index = Math.round(angle / (Math.PI / 4)) & 7;
  return words[(index + 8) % 8];
}
