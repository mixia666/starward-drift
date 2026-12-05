// The screenshot scenes behind ?shot=start|play|scan|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot
// (thrust toward the nearest unsurveyed planet, brake into scan range, hold the scan key),
// so the frame is what a short game really looks like and the same seed always gives the
// same frame.

import { STEP } from './config.js';
import { EVENT_COMPLETE, EVENT_STRANDED, stepWorld } from './world.js';
import { SCREEN_COMPLETE, SCREEN_PLAY, SCREEN_STRANDED, SCREEN_TITLE } from './render.js';
import { nextUnsurveyedPlanet } from './sector.js';

const START_SECONDS = 8;
const PLAY_SECONDS = 55;
const SCAN_SECONDS = 90;
const END_LIMIT_SECONDS = 480;

/** How far from a body the autopilot starts braking, and how close it must get to scan. */
const BRAKE_DISTANCE = 420;
const SCAN_HOLD_DISTANCE = 300;

/**
 * The autopilot's thrust for this step: toward the target, braking as it closes in, and
 * holding still (no thrust) while a scan runs. Returns {thrust, wantScan}.
 */
export function autopilot(world) {
  const ship = world.ship;
  const scan = world.scan;
  // Low on fuel: detour to the nearest station and dock until the tanks are full.
  // Fuel is the route decision, so the autopilot makes it the way a player must.
  if (ship.fuel < 35 && !world.refuelling) {
    let station = null;
    let bestDistance = Infinity;
    for (const candidate of world.sector.stations) {
      const distance = Math.hypot(candidate.x - ship.x, candidate.y - ship.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        station = candidate;
      }
    }
    if (station) {
      const speed = Math.hypot(ship.vx, ship.vy);
      if (bestDistance < 150 && speed < 70) return { thrust: { x: 0, y: 0 }, wantScan: false };
      return { thrust: steerToward(ship, station.x, station.y, 1), wantScan: false };
    }
  }
  if (world.refuelling && ship.fuel < 95) return { thrust: { x: 0, y: 0 }, wantScan: false };
  // A scan is already running: hold position and keep the key down.
  if (scan.target) {
    const dx = scan.target.x - ship.x;
    const dy = scan.target.y - ship.y;
    const distance = Math.hypot(dx, dy);
    const speed = Math.hypot(ship.vx, ship.vy);
    if (distance < SCAN_HOLD_DISTANCE && speed < 90) return { thrust: { x: 0, y: 0 }, wantScan: true };
    // Drifted out of the pocket: steer gently back.
    return { thrust: steerToward(ship, scan.target.x, scan.target.y, 0.5), wantScan: true };
  }
  // Pick the nearest unsurveyed planet; anomalies and pods on the way are a bonus the
  // autopilot ignores, the way a hurried player would.
  const target = nextUnsurveyedPlanet(world.sector);
  if (!target) return { thrust: { x: 0, y: 0 }, wantScan: false };
  return { thrust: steerToward(ship, target.x, target.y, 1), wantScan: false };
}

/**
 * A thrust vector toward (tx, ty) that brakes as the ship closes in: full thrust far away,
 * a counter-burn when the stopping distance exceeds the remaining distance.
 */
function steerToward(ship, tx, ty, power) {
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1) return { x: 0, y: 0 };
  const nx = dx / distance;
  const ny = dy / distance;
  const speed = Math.hypot(ship.vx, ship.vy);
  const towardSpeed = (ship.vx * nx + ship.vy * ny);
  // Stopping distance at the current closing speed, with the ship's drag.
  const stopping = (towardSpeed * towardSpeed) / (2 * 300 * 0.9);
  if (towardSpeed > 30 && stopping > Math.max(0, distance - BRAKE_DISTANCE * 0.6)) {
    // Brake: thrust against the velocity.
    return { x: (-ship.vx / Math.max(speed, 1)) * power, y: (-ship.vy / Math.max(speed, 1)) * power };
  }
  if (distance < BRAKE_DISTANCE && towardSpeed > 120) {
    return { x: (-ship.vx / Math.max(speed, 1)) * power, y: (-ship.vy / Math.max(speed, 1)) * power };
  }
  return { x: nx * power, y: ny * power };
}

/**
 * Set `world` to the named scene (start, play, scan or end; any other name is start) and
 * return the screen to draw over it and the best credits to show.
 */
export function stageShot(name, world) {
  if (name !== 'play' && name !== 'scan' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) stepWorld(world, { x: 0, y: 0 }, false, true);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : name === 'scan' ? SCAN_SECONDS : PLAY_SECONDS;
  let events = 0;
  for (let index = 0; index < limit / STEP; index += 1) {
    const pilot = autopilot(world);
    events = stepWorld(world, pilot.thrust, pilot.wantScan, false);
    if (events & EVENT_COMPLETE) break;
    if (events & EVENT_STRANDED) break;
    // The play scene stops the moment the fourth survey lands, so the frame shows the
    // ship beside the world it just charted, the log full of discoveries.
    if (name === 'play' && world.surveyedCount >= 4) break;
    // The scan scene stops mid-scan on the second world, ring half full, so the frame
    // shows the mechanic with a discovery already in the log and credits banked.
    if (name === 'scan' && world.surveyedCount >= 1 && world.scan.target && world.scan.progress >= 0.55) break;
  }
  if (world.complete) return { screen: SCREEN_COMPLETE, best: world.credits };
  if (world.stranded) return { screen: SCREEN_STRANDED, best: world.credits };
  return { screen: SCREEN_PLAY, best: world.credits };
}
