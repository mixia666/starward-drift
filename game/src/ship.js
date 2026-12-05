// The survey ship: thrust with inertia and drift, fuel that only burns while thrusting,
// and a soft bounce off anything solid. The ship points along its velocity, flame on while
// the engines burn.

import { SECTOR, SHIP } from './config.js';

/** A fresh ship at the sector's heart, at rest, tanks full. */
export function createShip() {
  return { x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, fuel: SHIP.fuelMax, thrusting: false, flame: 0 };
}

/**
 * Advance the ship one step. `thrust` is a {x, y} vector of length at most 1 (zero to coast).
 * Returns true while the engines are burning.
 */
export function stepShip(ship, thrust, dt) {
  const magnitude = Math.hypot(thrust.x, thrust.y);
  ship.thrusting = magnitude > 0.05 && ship.fuel > 0;
  if (ship.thrusting) {
    const nx = thrust.x / Math.max(magnitude, 1);
    const ny = thrust.y / Math.max(magnitude, 1);
    ship.vx += nx * SHIP.accel * dt;
    ship.vy += ny * SHIP.accel * dt;
    ship.fuel = Math.max(0, ship.fuel - SHIP.burnPerSecond * dt);
    ship.flame = Math.min(1, ship.flame + dt * 8);
  } else {
    ship.flame = Math.max(0, ship.flame - dt * 6);
  }
  // Drag bleeds speed slowly, so a burn becomes a long, lazy drift.
  const dragFactor = Math.max(0, 1 - SHIP.drag * dt);
  ship.vx *= dragFactor;
  ship.vy *= dragFactor;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  // The sector's edge is a soft wall: bounce back in, a little slower.
  if (ship.x < -SECTOR) { ship.x = -SECTOR; ship.vx = Math.abs(ship.vx) * 0.5; }
  if (ship.x > SECTOR) { ship.x = SECTOR; ship.vx = -Math.abs(ship.vx) * 0.5; }
  if (ship.y < -SECTOR) { ship.y = -SECTOR; ship.vy = Math.abs(ship.vy) * 0.5; }
  if (ship.y > SECTOR) { ship.y = SECTOR; ship.vy = -Math.abs(ship.vy) * 0.5; }
  if (speed > 12) ship.angle = Math.atan2(ship.vy, ship.vx);
  return ship.thrusting;
}

/** Push the ship out of a solid body it overlaps, damping the impact. */
export function bounceOff(ship, bodyX, bodyY, bodyRadius) {
  const dx = ship.x - bodyX;
  const dy = ship.y - bodyY;
  const distance = Math.hypot(dx, dy);
  const minDistance = bodyRadius + SHIP.radius;
  if (distance >= minDistance || distance === 0) return false;
  const nx = dx / distance;
  const ny = dy / distance;
  ship.x = bodyX + nx * minDistance;
  ship.y = bodyY + ny * minDistance;
  const into = ship.vx * nx + ship.vy * ny;
  if (into < 0) {
    ship.vx -= into * nx * 1.6;
    ship.vy -= into * ny * 1.6;
  }
  return true;
}

/** The ship's speed in world units per second. */
export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}
