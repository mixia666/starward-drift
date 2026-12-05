// The Veridian Sector: everything worth flying to. Planets sit on seven rings around the
// sector's heart, further out the richer; two stations refuel the ship; three anomalies hide
// bonus salvage; fuel pods drift between the rings. All of it is fixed by the seed.

import { SECTOR } from './config.js';
import { pick, range } from './random.js';

/** The seven survey targets, inner ring first. `value` is the credits a survey pays. */
const PLANET_DEFS = [
  { name: 'Aurelia', kind: 'Desert world', resource: 'Aurum ore', value: 140, radius: 46, color: '#d9a441', dark: '#8a5f1d', ring: false, blurb: 'Dune seas hide veins of aurum under the glass flats.' },
  { name: 'Thalassa', kind: 'Ocean world', resource: 'Abyssal pearls', value: 170, radius: 58, color: '#3f8fd2', dark: '#1d4e7a', ring: false, blurb: 'Bioluminescent reefs sing in the deep trenches.' },
  { name: 'Virelia', kind: 'Jungle world', resource: 'Xenospores', value: 190, radius: 52, color: '#4fae5f', dark: '#256b34', ring: false, blurb: 'Canopy spores drift for kilometres on the wind.' },
  { name: 'Kethra', kind: 'Volcanic world', resource: 'Magma crystals', value: 220, radius: 44, color: '#c65a3a', dark: '#7a2c17', ring: false, blurb: 'Crystal vents bloom where lava meets the ash plains.' },
  { name: 'Icarion', kind: 'Ice world', resource: 'Glacial cores', value: 240, radius: 50, color: '#bfe3f2', dark: '#5d8ba3', ring: false, blurb: 'Cores of ancient ice hold trapped starlight.' },
  { name: 'Morvain', kind: 'Swamp world', resource: 'Spore blooms', value: 260, radius: 56, color: '#8fae4f', dark: '#4d6b25', ring: false, blurb: 'The marshes glow at night with slow, patient light.' },
  { name: 'Elyndor', kind: 'Ringed giant', resource: 'Helium-3', value: 320, radius: 84, color: '#c9a7e8', dark: '#6d4a94', ring: true, blurb: 'Helium-3 skims off the ring ice like morning frost.' },
];

const STATION_DEFS = [
  { name: 'Halcyon Station', blurb: 'Inner-ring refuel post. Dock slow and close to refuel.' },
  { name: 'Meridian Outpost', blurb: 'Outer-ring refuel post. The last warm light before the dark.' },
];

const ANOMALY_DEFS = [
  { name: 'Whisper Signal', value: 90, blurb: 'A repeating signal in a dead language. Nobody sent it.' },
  { name: 'Derelict Ark', value: 120, blurb: 'A generation ship, empty, doors open, logs intact.' },
  { name: 'Quantum Bloom', value: 150, blurb: 'A flower of bent light that should not exist.' },
];

/** Starfield layers: [parallax factor, star count, max size]. */
export const STAR_LAYERS = [
  { parallax: 0.15, count: 140, maxSize: 1.4 },
  { parallax: 0.35, count: 90, maxSize: 2.0 },
  { parallax: 0.6, count: 50, maxSize: 2.8 },
];

/**
 * Build the sector from `random`. Planets are placed on rings at golden-angle steps with a
 * small jitter, so the map is open in every direction and no two bodies overlap.
 */
export function createSector(random) {
  const planets = PLANET_DEFS.map((def, index) => {
    const ringRadius = 520 + index * 360;
    const angle = index * 2.39996 + range(random, -0.3, 0.3);
    return {
      ...def,
      x: Math.cos(angle) * ringRadius,
      y: Math.sin(angle) * ringRadius,
      surveyed: false,
      angle,
      ringRadius,
    };
  });

  const stations = STATION_DEFS.map((def, index) => {
    const angle = index === 0 ? 0.7 : 3.6 + range(random, -0.2, 0.2);
    const radius = index === 0 ? 1080 : 2150;
    return {
      ...def,
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
    };
  });

  const anomalies = ANOMALY_DEFS.map((def) => {
    const angle = range(random, 0, Math.PI * 2);
    const radius = range(random, 700, 2600);
    return {
      ...def,
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      surveyed: false,
    };
  });

  const pods = [];
  for (let index = 0; index < 10; index += 1) {
    const angle = range(random, 0, Math.PI * 2);
    const radius = range(random, 350, SECTOR - 300);
    pods.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, taken: false, phase: range(random, 0, Math.PI * 2) });
  }

  // Nebula blobs: soft coloured clouds that make the map read as places, not void.
  const nebulae = [];
  const nebulaColors = ['#1b2a52', '#3a1f4d', '#123a3a', '#2a1f4d'];
  for (let index = 0; index < 9; index += 1) {
    nebulae.push({
      x: range(random, -SECTOR, SECTOR),
      y: range(random, -SECTOR, SECTOR),
      radius: range(random, 500, 1100),
      color: pick(random, nebulaColors),
    });
  }

  // Star layers, each a tile of stars that wraps around the camera.
  const starfield = STAR_LAYERS.map((layer) => {
    const stars = [];
    for (let index = 0; index < layer.count; index += 1) {
      stars.push({ x: random() * 2400, y: random() * 1600, size: 0.6 + random() * layer.maxSize, twinkle: range(random, 0, Math.PI * 2) });
    }
    return { ...layer, stars };
  });

  return { planets, stations, anomalies, pods, nebulae, starfield };
}

/** The nearest body (planet, station or anomaly) to a point, with its distance. */
export function nearestBody(sector, x, y) {
  let best = null;
  let bestDistance = Infinity;
  const consider = (body, kind) => {
    const distance = Math.hypot(body.x - x, body.y - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { body, kind, distance };
    }
  };
  for (const planet of sector.planets) consider(planet, 'planet');
  for (const station of sector.stations) consider(station, 'station');
  for (const anomaly of sector.anomalies) consider(anomaly, 'anomaly');
  return best;
}

/** The nearest planet not yet surveyed, or null when the survey is done. */
export function nextUnsurveyedPlanet(sector) {
  return sector.planets.find((planet) => !planet.surveyed) ?? null;
}
