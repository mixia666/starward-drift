// The world: one state, one fixed step. It owns the ship, the sector, the scan, the log,
// the credits and the mission clock, and reports what happened as event flags so the loop
// can play sounds and change screens. Nothing here touches the DOM.

import { MISSION, POD, SCAN, SHIP, STATION, STEP } from './config.js';
import { createSector } from './sector.js';
import { bounceOff, createShip, shipSpeed, stepShip } from './ship.js';
import { createScan, stepScan } from './scan.js';

export const EVENT_NONE = 0;
export const EVENT_DISCOVERY = 1;
export const EVENT_PICKUP = 2;
export const EVENT_BUMP = 4;
export const EVENT_REFUEL = 8;
export const EVENT_COMPLETE = 16;
export const EVENT_STRANDED = 32;
export const EVENT_SCAN_TICK = 64;

/** A fresh world for `seed`: the ship at the sector's heart, nothing surveyed yet. */
export function createWorld(random) {
  return {
    seed: 0,
    ship: createShip(),
    sector: createSector(random),
    scan: createScan(),
    log: [],
    credits: 0,
    time: 0,
    surveyedCount: 0,
    anomaliesFound: 0,
    podsCollected: 0,
    complete: false,
    stranded: false,
    strandedTimer: 0,
    refuelling: false,
    lowFuelAnnounced: false,
    attractTime: 0,
  };
}

/** Reset a world to its fresh state (same seed, same sector). */
export function resetWorld(world, random) {
  const fresh = createWorld(random);
  fresh.seed = world.seed;
  Object.assign(world, fresh);
}

/**
 * Advance the world one fixed step. `thrust` is a {x, y} vector, `wantScan` holds the scan
 * key, `attract` runs the title-screen drift (no fuel burn, no clock). Returns event flags.
 */
export function stepWorld(world, thrust, wantScan, attract, dt = STEP) {
  let events = EVENT_NONE;
  const ship = world.ship;

  if (!attract) world.time += dt;
  else world.attractTime += dt;

  // Fly. On the title screen the ship drifts in a slow circle, panning the camera
  // across the sector; in play the player's thrust vector drives it.
  const drift = attract
    ? { x: Math.cos(world.attractTime * 0.12) * 0.12, y: Math.sin(world.attractTime * 0.12) * 0.12 }
    : thrust;
  const burning = stepShip(ship, drift, dt);
  if (attract) ship.fuel = SHIP.fuelMax;

  // Bump off planets and stations.
  for (const planet of world.sector.planets) {
    if (bounceOff(ship, planet.x, planet.y, planet.radius)) events |= EVENT_BUMP;
  }
  for (const station of world.sector.stations) {
    if (bounceOff(ship, station.x, station.y, STATION.radius)) events |= EVENT_BUMP;
  }

  // Fuel pods: fly through one to take its fuel.
  for (const pod of world.sector.pods) {
    if (pod.taken) continue;
    if (Math.hypot(pod.x - ship.x, pod.y - ship.y) <= POD.pickupRange) {
      pod.taken = true;
      ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + POD.fuel);
      world.podsCollected += 1;
      events |= EVENT_PICKUP;
      world.log.push({
        time: world.time,
        title: 'Fuel pod collected',
        detail: `Salvaged a drifting pod. +${POD.fuel} fuel.`,
        value: 0,
        kind: 'pod',
      });
    }
  }

  // Stations: slow and close refuels the ship.
  world.refuelling = false;
  for (const station of world.sector.stations) {
    const distance = Math.hypot(station.x - ship.x, station.y - ship.y);
    if (distance <= STATION.dockRange && shipSpeed(ship) <= STATION.dockSpeed && ship.fuel < SHIP.fuelMax) {
      ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + STATION.refuelPerSecond * dt);
      world.refuelling = true;
      events |= EVENT_REFUEL;
    }
  }

  // Scanning: hold the key near a body to survey it.
  if (!attract) {
    const before = world.scan.progress;
    const done = stepScan(world.scan, world.sector, ship, wantScan, world.time);
    if (world.scan.active && world.scan.progress > before && Math.floor(world.scan.progress * 10) !== Math.floor(before * 10)) {
      events |= EVENT_SCAN_TICK;
    }
    if (done) {
      world.log.push(done.entry);
      world.credits += done.entry.value;
      if (done.entry.kind === 'planet') world.surveyedCount += 1;
      else world.anomaliesFound += 1;
      events |= EVENT_DISCOVERY;
      if (world.surveyedCount >= world.sector.planets.length && !world.complete) {
        world.complete = true;
        world.credits += MISSION.completeBonus;
        world.log.push({
          time: world.time,
          title: 'Sector survey complete',
          detail: `All seven worlds charted. Mission bonus +${MISSION.completeBonus} CR.`,
          value: MISSION.completeBonus,
          kind: 'planet',
        });
        events |= EVENT_COMPLETE;
      }
    }
  }

  // Stranded: out of fuel, barely moving, and no station in reach.
  if (!attract && !world.complete && ship.fuel <= 0 && shipSpeed(ship) < 20) {
    const nearStation = world.sector.stations.some(
      (station) => Math.hypot(station.x - ship.x, station.y - ship.y) <= STATION.dockRange + 120,
    );
    if (!nearStation) {
      world.strandedTimer += dt;
      if (world.strandedTimer >= MISSION.strandedGraceSeconds && !world.stranded) {
        world.stranded = true;
        events |= EVENT_STRANDED;
      }
    } else {
      world.strandedTimer = 0;
    }
  } else {
    world.strandedTimer = 0;
  }

  // Low-fuel warning, once per run.
  if (!world.lowFuelAnnounced && ship.fuel > 0 && ship.fuel < 25) {
    world.lowFuelAnnounced = true;
    world.log.push({
      time: world.time,
      title: 'Low fuel warning',
      detail: 'Tanks under a quarter. Find a station or a fuel pod.',
      value: 0,
      kind: 'pod',
    });
  }
  return events;
}

/** True while the ship is close enough to a station to refuel. */
export function isDocked(world) {
  return world.refuelling;
}
