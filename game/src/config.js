// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.
// The sector itself is a much larger world (SECTOR half-size 3200) the camera pans across.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Half the sector's width/height in world units; planets and stations live inside it. */
export const SECTOR = 3200;

/** The survey ship: thrust, drag and fuel. Thrust burns fuel; coasting is free. */
export const SHIP = {
  radius: 14,
  accel: 300,
  drag: 0.45,
  maxSpeed: 430,
  fuelMax: 100,
  burnPerSecond: 2.0,
  turnRate: 0, // the ship points along its velocity; no separate turning
};

/** How close the ship must be to a body to scan it, and how long a scan takes. */
export const SCAN = {
  range: 240,
  seconds: 2.5,
};

/** Refuel stations: being slow and close refuels the ship. */
export const STATION = {
  radius: 46,
  dockRange: 170,
  dockSpeed: 60,
  refuelPerSecond: 30,
};

/** Drifting fuel pods: fly through one to pick it up. */
export const POD = {
  radius: 12,
  pickupRange: 34,
  fuel: 30,
};

/** Mission rules: survey every planet to complete the sector. */
export const MISSION = {
  completeBonus: 500,
  strandedGraceSeconds: 6,
};

/** Where the best credits total is kept between visits (this browser only). */
export const BEST_KEY = 'starward-drift.best-credits';

export const PALETTE = {
  backdrop: '#05070f',
  deepSpace: '#0a0e22',
  nebulaA: '#1b2a52',
  nebulaB: '#3a1f4d',
  nebulaC: '#123a3a',
  panel: 'rgba(10, 16, 34, 0.82)',
  panelBorder: 'rgba(120, 180, 255, 0.35)',
  text: '#e8f0ff',
  muted: '#93a3c4',
  accent: '#6fd3ff',
  gold: '#f2c94c',
  green: '#7be495',
  red: '#ff6b5e',
  fuel: '#ffb454',
  ship: '#dfe9ff',
  shipFlame: '#ffb454',
  scanRing: '#6fd3ff',
  waypoint: '#7be495',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_MONO = '"SF Mono", ui-monospace, Menlo, Consolas, monospace';
