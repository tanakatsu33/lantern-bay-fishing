// shots.js — fixed, deterministic scenes for screenshots, chosen by URL query: ?shot=start, ?shot=play, ?shot=end
// (each with an optional &seed=N). A scene is a game state built directly from the rules in world.js, frozen at a
// chosen moment, so the same query always draws the same frame without any input.

import { SPECIES_BY_ID, TENSION } from './config.js';
import { createGame, hookedPosition, makeCatch, startPlay } from './world.js';

/** Reads ?shot= and ?seed= from a query string; null when there is no shot. */
export function parseShot(search) {
  const q = new URLSearchParams(search);
  const shot = q.get('shot');
  if (!shot) return null;
  const seed = Number.parseInt(q.get('seed') ?? '1', 10);
  return { shot, seed: Number.isFinite(seed) ? seed >>> 0 : 1 };
}

/** Adds a catch of a species to the day's log, as landing it would. */
function logCatch(game, id) {
  const fish = makeCatch(game, SPECIES_BY_ID[id]);
  game.log.push(fish);
  game.coinsToday += fish.coins;
  game.purse += fish.coins;
  return fish;
}

/** Lets the bay's shadows drift for a while so the scene looks lived in. */
function settle(game, seconds) {
  for (const s of game.shadows) {
    s.x += s.vx * seconds * 0.3;
    s.wiggle += seconds;
  }
}

/** The title over the dusk water. */
function startScene(seed) {
  const game = createGame(seed);
  game.clock = 4.2;
  settle(game, 4);
  return game;
}

/** Mid-day: five catches in the log, a Moonback Bream hooked and thrashing near the surface, tension in the green. */
function playScene(seed) {
  const game = createGame(seed);
  startPlay(game);
  game.dayTime = game.dayLength * 0.46;
  game.clock = 61.3;
  for (const id of ['sprat', 'perch', 'boot', 'snapper', 'sprat']) logCatch(game, id);
  settle(game, 6);

  const species = SPECIES_BY_ID.bream;
  const fish = makeCatch(game, species);
  const start = { x: 830, y: 452 };
  game.bobber = { x: start.x, y: start.y, sx: start.x, sy: start.y, tx: start.x, ty: start.y, t: 1, dip: 0 };
  game.hooked = {
    fish,
    fight: species.fight,
    dist: 0.38,
    tension: TENSION.center + 0.05,
    strain: 0.22,
    slack: 0,
    surge: 0.6,
    surgeNow: 0.6,
    surgeLeft: 1,
    sx: start.x,
    sy: start.y,
    x: 0,
    y: 0,
    thrash: 0.6,
  };
  const p = hookedPosition(game.hooked, game.clock);
  game.hooked.x = p.x;
  game.hooked.y = p.y;
  game.phase = 'reel';
  game.ripples.push({ x: p.x, y: p.y, age: 0.5, size: 1.6 }, { x: p.x + 20, y: p.y, age: 1.1, size: 1.2 });
  // spray from the thrashing tail, frozen mid-air
  for (let i = 0; i < 14; i++) {
    const a = Math.PI * (0.1 + 0.8 * game.rng());
    const r = 20 + 50 * game.rng();
    game.drops.push({ x: p.x + 30 + Math.cos(a) * r, y: p.y - Math.sin(a) * r * 0.9, vx: 0, vy: 0, life: 1, age: 0.2, y0: p.y });
  }
  game.toasts.push({ text: 'A big one! Keep the needle in the green', color: '#ffe39a', age: 0.5, life: 2.2 });
  return game;
}

/** Nightfall: the day's summary with its full log, totals and the tackle shop. */
function endScene(seed) {
  const game = createGame(seed);
  startPlay(game);
  game.clock = 130;
  const day = ['sprat', 'perch', 'sprat', 'snapper', 'boot', 'bream', 'sprat', 'perch', 'grouper', 'sprat', 'koi', 'perch', 'snapper'];
  for (const id of day) logCatch(game, id);
  game.dayTime = game.dayLength;
  game.mode = 'end';
  game.phase = 'idle';
  return game;
}

/** The game state for a shot name, or null for an unknown one. */
export function buildShot({ shot, seed }) {
  if (shot === 'start') return startScene(seed);
  if (shot === 'play') return playScene(seed);
  if (shot === 'end') return endScene(seed);
  return null;
}
