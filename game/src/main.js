// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between five screens: title, play, paused, mission complete and stranded.
//
// ?seed=N fixes the sector. ?shot=start|play|scan|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_BUMP, EVENT_COMPLETE, EVENT_DISCOVERY, EVENT_PICKUP, EVENT_STRANDED, resetWorld, stepWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COMPLETE, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_STRANDED, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
world.seed = seed;
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best haul then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, scene.best, null, performance.now() / 1000);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  /** The clicked navigation target in world units, or null. */
  let navTarget = null;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each discovery.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    resetWorld(world, createRandom(seed));
    world.seed = seed;
    accumulator = 0;
    navTarget = null;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Playing. Survey seven worlds. Watch your fuel.');
  }

  function endGame(complete) {
    screen = complete ? SCREEN_COMPLETE : SCREEN_STRANDED;
    if (world.credits > best) {
      best = world.credits;
      saveBest(best);
    }
    announce(complete
      ? `Sector survey complete. ${world.credits} credits in ${world.time | 0} seconds.`
      : `Stranded. ${world.credits} credits banked.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_COMPLETE || screen === SCREEN_STRANDED)) {
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    const click = input.takeClick();
    if (click && screen === SCREEN_PLAY) {
      // Convert the click from canvas pixels to world units and set the nav target.
      const scale = Math.min(canvas.clientWidth / 1280, canvas.clientHeight / 720);
      const offsetX = (canvas.clientWidth - 1280 * scale) / 2;
      const offsetY = (canvas.clientHeight - 720 * scale) / 2;
      const logicalX = (click.x - offsetX) / scale;
      const logicalY = (click.y - offsetY) / scale;
      const camX = clamp(world.ship.x - 640, -3200 - 160, 3200 - 640 + 160);
      const camY = clamp(world.ship.y - 360, -3200 - 160, 3200 - 360 + 160);
      navTarget = { x: camX + logicalX, y: camY + logicalY };
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      stepWorld(world, { x: 0, y: 0 }, false, true);
      return;
    }
    const events = stepWorld(world, input.thrust(), input.scanning(), false);
    if (events & EVENT_DISCOVERY) {
      audio.discovery();
      const entry = world.log[world.log.length - 1];
      if (entry) announce(`${entry.title}. ${entry.detail}`);
    }
    if (events & EVENT_PICKUP) audio.pickup();
    if (events & EVENT_BUMP) audio.bump();
    if (events & EVENT_COMPLETE) {
      audio.complete();
      endGame(true);
    } else if (events & EVENT_STRANDED) {
      audio.stranded();
      endGame(false);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen, best, navTarget, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting the ship drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Starward Drift. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

if (shot) runShot(shot);
else runGame();
