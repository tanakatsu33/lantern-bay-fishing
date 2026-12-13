// world.js — the rules of Lantern Bay: the day clock, casting, bites, the tension game, catches, the log and the shop.
// Pure state and numbers: no drawing, no DOM. Randomness comes only from the game's seeded generator.

import {
  ANGLER, BITE, CAST, DAY_SECONDS, LANTERN_BONUS, ROD_TIP, SHOP, SHOP_MAX, SPECIES, SPECIES_BY_ID, SWIM, TENSION,
} from './config.js';

// ------------------------------------------------------------------ randomness

/** A small seeded generator (mulberry32): the same seed, the same bay. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const range = (rng, lo, hi) => lo + (hi - lo) * rng();
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// ------------------------------------------------------------------ the game

/** A fresh run: day one, an empty purse, no upgrades, on the title screen. */
export function createGame(seed = 1) {
  const game = {
    seed,
    rng: makeRng(seed),
    mode: 'title', // title | play | end
    day: 1,
    purse: 0,
    upgrades: { lure: 0, line: 0, lantern: 0 },
    clock: 0, // animation time, always running
    events: [], // sound cues for main to play: cast, plop, nibble, bite, hook, catch, coin, snap, free, buy
  };
  resetDay(game);
  return game;
}

/** Clears the bay for a new day (keeps the purse and the upgrades). */
export function resetDay(game) {
  game.dayTime = 0;
  game.dayLength = dayLength(game);
  game.log = [];
  game.coinsToday = 0;
  game.phase = 'idle'; // idle | aim | flight | wait | bite | reel | leap | reelin
  game.power = 0;
  game.powerDir = 1;
  game.bobber = null;
  game.biter = null;
  game.hooked = null;
  game.leap = null;
  game.lastCast = false;
  game.ripples = [];
  game.drops = [];
  game.toasts = [];
  game.shadows = [];
  for (let i = 0; i < 7; i++) game.shadows.push(spawnShadow(game, true));
}

export const dayLength = (game) => DAY_SECONDS + LANTERN_BONUS * game.upgrades.lantern;

/** 0 at the day's start .. 1 at nightfall. */
export const dayProgress = (game) => clamp(game.dayTime / game.dayLength, 0, 1);

/** The green band's half-width for the current line upgrade. */
export const bandHalf = (game) => TENSION.bandHalf + TENSION.bandPerLevel * game.upgrades.line;

/** Starts day play from the title or the end screen. */
export function startPlay(game) {
  game.mode = 'play';
  resetDay(game);
}

/** Back to the title with everything forgotten. */
export function restartGame(game) {
  const seed = (game.seed * 1103515245 + 12345) >>> 0;
  const fresh = createGame(seed);
  Object.assign(game, fresh);
}

// ------------------------------------------------------------------ fish

/** Bite odds for each species, nudged toward the rare ones by the lure. */
export function speciesWeights(lureLevel) {
  return SPECIES.map((s) => {
    if (s.junk) return s.weight / (1 + 0.5 * lureLevel);
    if (s.tier === 0) return s.weight * (1 - 0.15 * lureLevel);
    return s.weight * (1 + 0.6 * lureLevel * s.tier);
  });
}

/** Picks a species by the lure-adjusted odds. */
export function rollSpecies(game) {
  const weights = speciesWeights(game.upgrades.lure);
  const total = weights.reduce((a, b) => a + b, 0);
  let r = game.rng() * total;
  for (let i = 0; i < SPECIES.length; i++) {
    r -= weights[i];
    if (r <= 0) return SPECIES[i];
  }
  return SPECIES[0];
}

/** A caught fish of a species: its size in cm and its worth in coins. */
export function makeCatch(game, species) {
  const [lo, hi] = species.cm;
  const frac = Math.pow(game.rng(), 1.4); // big ones are rarer
  const cm = Math.round(lo + (hi - lo) * frac);
  const coins = Math.max(1, Math.round(species.coins * (0.75 + 0.6 * frac)));
  return { id: species.id, name: species.name, cm, coins, frac };
}

/** A fish shadow drifting under the surface. */
function spawnShadow(game, anywhere) {
  const species = rollSpecies(game);
  const fromLeft = game.rng() < 0.5;
  const speed = range(game.rng, 14, 34) * (fromLeft ? 1 : -1);
  return {
    species: species.id,
    x: anywhere ? range(game.rng, SWIM.x0, SWIM.x1) : fromLeft ? SWIM.x0 - 60 : SWIM.x1 + 60,
    y: range(game.rng, SWIM.y0 + 20, SWIM.y1),
    vx: speed,
    vy: 0,
    scale: range(game.rng, 0.8, 1.2),
    wiggle: game.rng() * 6.28,
    biter: false,
  };
}

function updateShadows(game, dt) {
  for (const s of game.shadows) {
    s.wiggle += dt * (3 + Math.abs(s.vx) * 0.08);
    if (s.biter) continue;
    s.x += s.vx * dt;
    s.y += Math.sin(s.wiggle * 0.3) * 6 * dt;
  }
  game.shadows = game.shadows.filter((s) => s.biter || (s.x > SWIM.x0 - 90 && s.x < SWIM.x1 + 90));
  while (game.shadows.length < 7) game.shadows.push(spawnShadow(game, false));
}

// ------------------------------------------------------------------ casting and biting

/** Where a cast of this power lands. */
export function castTarget(power) {
  return { x: CAST.nearX + (CAST.farX - CAST.nearX) * power, y: CAST.nearY + (CAST.farY - CAST.nearY) * power };
}

function beginCast(game) {
  const t = castTarget(game.power);
  game.bobber = { x: ROD_TIP.x, y: ROD_TIP.y, sx: ROD_TIP.x, sy: ROD_TIP.y, tx: t.x, ty: t.y + range(game.rng, -6, 6), t: 0, dip: 0 };
  game.phase = 'flight';
  game.events.push('cast');
}

function landBobber(game) {
  const b = game.bobber;
  b.x = b.tx;
  b.y = b.ty;
  game.ripples.push({ x: b.x, y: b.y, age: 0, size: 1.4 });
  game.events.push('plop');
  splash(game, b.x, b.y, 8, 1);
  game.phase = 'wait';
  const lure = game.upgrades.lure;
  game.waitLeft = range(game.rng, BITE.waitMin, BITE.waitMax) * (1 - 0.08 * lure);
  // The fish that will bite: a shadow that swims over to the bobber.
  const species = rollSpecies(game);
  const side = game.rng() < 0.5 ? -1 : 1;
  const biter = {
    species: species.id,
    x: b.x + side * range(game.rng, 120, 190),
    y: clamp(b.y + range(game.rng, 40, 90), SWIM.y0, SWIM.y1),
    vx: -side * 20,
    vy: 0,
    scale: range(game.rng, 0.9, 1.2),
    wiggle: 0,
    biter: true,
  };
  game.shadows.push(biter);
  game.biter = biter;
}

/** Winds the line back in without a fish. */
function reelIn(game) {
  if (game.biter) {
    game.biter.biter = false;
    game.biter.vx = (game.biter.x < 760 ? -1 : 1) * 60;
    game.biter = null;
  }
  game.phase = 'reelin';
  game.reelT = 0;
  if (game.bobber) {
    game.bobber.sx = game.bobber.x;
    game.bobber.sy = game.bobber.y;
  }
}

function hookFish(game) {
  const species = SPECIES_BY_ID[game.biter.species];
  const fish = makeCatch(game, species);
  game.shadows = game.shadows.filter((s) => s !== game.biter);
  game.biter = null;
  game.hooked = {
    fish,
    fight: species.fight * (0.85 + 0.3 * fish.frac),
    dist: 1,
    tension: TENSION.center,
    strain: 0,
    slack: 0,
    surge: 0,
    surgeNow: 0,
    surgeLeft: 0.6,
    x: game.bobber.x,
    y: game.bobber.y + 6,
    sx: game.bobber.x,
    sy: game.bobber.y + 6,
    thrash: 0,
  };
  game.phase = 'reel';
  game.events.push('hook');
  splash(game, game.bobber.x, game.bobber.y, 10, 1.3);
  toast(game, 'Hooked! Hold to reel', '#ffe39a');
}

// ------------------------------------------------------------------ the tension game

/**
 * One step of the tension game. Holding the reel pulls tension up toward holdBase, letting go lets it fall toward
 * restBase; the fish adds its pull, stronger in surges. Over the band, strain builds toward a snapped line; under it,
 * slack builds toward the fish shaking free. Reeling inside the band wins line back; letting go gives some away.
 * Returns 'caught', 'snap', 'free' or null.
 */
export function stepTension(h, holding, dt, rng, half) {
  h.surgeLeft -= dt;
  if (h.surgeLeft <= 0) {
    // The fish picks its next move: a lunge away (a jerk up, then a steady pull), a dart toward you (a sudden
    // drop into slack) or a rest. Strong fish move more often and harder.
    const roll = rng();
    const s = 0.3 + 0.7 * rng();
    if (roll < 0.45) {
      h.surge = s;
      h.tension += TENSION.jerk * s * h.fight;
    } else if (roll < 0.62) {
      h.surge = 0;
      h.tension -= TENSION.jerk * s * h.fight;
    } else {
      h.surge = 0;
    }
    h.surgeLeft = (0.6 + rng() * 1.1) / (0.7 + 0.5 * h.fight);
  }
  h.surgeNow += (h.surge - h.surgeNow) * Math.min(1, dt * (2 + 3 * h.fight)); // strong fish lunge faster
  const pull = h.fight * (0.1 + 0.32 * h.surgeNow);
  const target = (holding ? TENSION.holdBase : TENSION.restBase) + pull;
  h.tension = clamp(h.tension + (target - h.tension) * Math.min(1, dt * TENSION.follow), 0, 1);

  const lo = TENSION.center - half;
  const hi = TENSION.center + half;
  if (h.tension > hi) {
    h.strain += dt * (TENSION.strainRate + (h.tension - hi) * 6);
    h.slack = Math.max(0, h.slack - dt * TENSION.recover);
  } else if (h.tension < lo) {
    h.slack += dt * (TENSION.slackRate + (lo - h.tension) * 5);
    h.strain = Math.max(0, h.strain - dt * TENSION.recover);
  } else {
    h.strain = Math.max(0, h.strain - dt * TENSION.recover);
    h.slack = Math.max(0, h.slack - dt * TENSION.recover);
  }

  if (holding) h.dist -= dt * TENSION.reelSpeed * (h.tension > hi ? 0.4 : h.tension < lo ? 0.6 : 1) * (1.2 - 0.4 * h.fight);
  else h.dist += dt * 0.05 * h.fight;
  h.dist = clamp(h.dist, 0, 1);
  h.thrash = h.surgeNow;

  if (h.strain >= 1) return 'snap';
  if (h.slack >= 1) return 'free';
  if (h.dist <= 0) return 'caught';
  return null;
}

/** Where the hooked fish is for a given distance: from where it bit, toward the water under the rod. */
export function hookedPosition(h, clock) {
  const nearX = ANGLER.x + 120;
  const nearY = 470;
  const k = 1 - h.dist;
  const wob = Math.sin(clock * 7.3) * 10 * (0.4 + h.thrash);
  return { x: h.sx + (nearX - h.sx) * k + wob, y: h.sy + (nearY - h.sy) * k + Math.sin(clock * 5.1) * 3 };
}

function landFish(game) {
  const h = game.hooked;
  game.hooked = null;
  game.leap = { fish: h.fish, t: 0, x: h.x, y: h.y };
  game.phase = 'leap';
  game.log.push(h.fish);
  game.coinsToday += h.fish.coins;
  game.purse += h.fish.coins;
  game.events.push('catch');
  splash(game, h.x, h.y, 18, 1.8);
  game.ripples.push({ x: h.x, y: h.y, age: 0, size: 1.8 });
  const species = SPECIES_BY_ID[h.fish.id];
  const msg = species.junk ? `${h.fish.name}... +${h.fish.coins}` : `${h.fish.name} ${h.fish.cm} cm  +${h.fish.coins}`;
  toast(game, msg, species.golden ? '#ffd65a' : '#ffffff');
}

// ------------------------------------------------------------------ effects

function splash(game, x, y, n, power) {
  for (let i = 0; i < n; i++) {
    game.drops.push({ x, y, vx: range(game.rng, -70, 70) * power, vy: -range(game.rng, 60, 170) * power, life: range(game.rng, 0.4, 0.8), age: 0, y0: y });
  }
}

export function toast(game, text, color = '#ffffff') {
  game.toasts.push({ text, color, age: 0, life: 2.2 });
  if (game.toasts.length > 3) game.toasts.shift();
}

function updateEffects(game, dt) {
  for (const r of game.ripples) r.age += dt;
  game.ripples = game.ripples.filter((r) => r.age < 1.8);
  for (const d of game.drops) {
    d.age += dt;
    d.vy += 420 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
  }
  game.drops = game.drops.filter((d) => d.age < d.life && d.y < d.y0 + 4);
  for (const t of game.toasts) t.age += dt;
  game.toasts = game.toasts.filter((t) => t.age < t.life);
}

// ------------------------------------------------------------------ the shop

/** The cost of the next level of a shop item, or null when it is maxed. */
export function nextCost(game, key) {
  const item = SHOP.find((s) => s.key === key);
  const lvl = game.upgrades[key];
  return lvl >= SHOP_MAX ? null : item.cost[lvl];
}

/** Buys the next level of an item when the purse allows. Returns whether it did. */
export function buy(game, key) {
  const cost = nextCost(game, key);
  if (cost === null || game.purse < cost) return false;
  game.purse -= cost;
  game.upgrades[key]++;
  game.events.push('buy');
  return true;
}

/** Ends the day and opens the summary. */
export function endDay(game) {
  game.mode = 'end';
  game.phase = 'idle';
  game.hooked = null;
  game.leap = null;
  game.bobber = null;
  if (game.biter) game.biter.biter = false;
  game.biter = null;
  game.events.push('coin');
}

/** From the end screen: the next day, purchases kept. */
export function nextDay(game) {
  game.day++;
  startPlay(game);
}

// ------------------------------------------------------------------ the frame

/**
 * Advances the game by dt seconds with this frame's rod input ({ held, pressed, released }).
 * Title and end screens only animate; play runs the day.
 */
export function update(game, dt, rod) {
  game.clock += dt;
  updateEffects(game, dt);
  updateShadows(game, dt);
  if (game.mode !== 'play') return;

  game.dayTime = Math.min(game.dayLength, game.dayTime + dt);
  if (game.dayTime >= game.dayLength) {
    // Sunset: a fish already biting or on the line may still be landed; anything else ends the day now.
    const busy = game.phase === 'bite' || game.phase === 'reel' || game.phase === 'leap';
    if (!busy) return endDay(game);
    if (!game.lastCast) toast(game, 'Sunset! Land this last one...', '#ffb36b');
    game.lastCast = true;
  }

  switch (game.phase) {
    case 'idle':
      if (rod.pressed) {
        game.phase = 'aim';
        game.power = 0;
        game.powerDir = 1;
      }
      break;
    case 'aim':
      game.power += game.powerDir * CAST.powerSpeed * 2 * dt;
      if (game.power >= 1) {
        game.power = 1;
        game.powerDir = -1;
      } else if (game.power <= 0) {
        game.power = 0;
        game.powerDir = 1;
      }
      if (rod.released || !rod.held) beginCast(game);
      break;
    case 'flight': {
      const b = game.bobber;
      b.t += dt / CAST.flightTime;
      const t = Math.min(1, b.t);
      b.x = b.sx + (b.tx - b.sx) * t;
      b.y = b.sy + (b.ty - b.sy) * t - Math.sin(t * Math.PI) * 120;
      if (t >= 1) landBobber(game);
      break;
    }
    case 'wait': {
      if (rod.pressed) {
        toast(game, 'Too early - reeled in', '#c9d6ff');
        return reelIn(game);
      }
      game.waitLeft -= dt;
      const b = game.bobber;
      const f = game.biter;
      // The biter closes in during the last moments, nibbling as it arrives.
      const k = clamp(1 - game.waitLeft / BITE.approach, 0, 1);
      if (k > 0) {
        f.x += (b.x - f.x) * Math.min(1, dt * 2.2);
        f.y += (b.y + 18 - f.y) * Math.min(1, dt * 2.2);
        f.vx = b.x - f.x;
      } else {
        f.x += f.vx * dt * 0.4;
      }
      b.dip = k > 0.4 ? Math.max(0, Math.sin(game.clock * 14)) * 3 * k : 0;
      if (k > 0.5 && Math.sin(game.clock * 14) > 0.97) {
        game.ripples.push({ x: b.x, y: b.y, age: 0, size: 0.6 });
        game.events.push('nibble');
      }
      if (game.waitLeft <= 0) {
        game.phase = 'bite';
        game.biteLeft = BITE.window;
        b.dip = 10;
        game.ripples.push({ x: b.x, y: b.y, age: 0, size: 1.1 });
        splash(game, b.x, b.y, 6, 0.8);
        game.events.push('bite');
      }
      break;
    }
    case 'bite':
      game.biteLeft -= dt;
      game.bobber.dip = 10 + Math.sin(game.clock * 30) * 2;
      if (rod.pressed) return hookFish(game);
      if (game.biteLeft <= 0) {
        toast(game, 'Too slow - it got away', '#c9d6ff');
        game.events.push('free');
        reelIn(game);
      }
      break;
    case 'reel': {
      const h = game.hooked;
      const result = stepTension(h, rod.held, dt, game.rng, bandHalf(game));
      const p = hookedPosition(h, game.clock);
      h.x = p.x;
      h.y = p.y;
      if (h.thrash > 0.5 && game.rng() < dt * 6) splash(game, h.x, h.y, 2, 0.7);
      if (game.rng() < dt * 2.5) game.ripples.push({ x: h.x, y: h.y, age: 0, size: 0.7 + h.thrash });
      if (result === 'caught') landFish(game);
      else if (result === 'snap') {
        toast(game, 'Snap! The line broke', '#ff8a7a');
        game.events.push('snap');
        game.hooked = null;
        game.bobber = null;
        game.phase = 'idle';
      } else if (result === 'free') {
        toast(game, 'Too much slack - it shook free', '#c9d6ff');
        game.events.push('free');
        game.bobber.x = h.x;
        game.bobber.y = h.y - 4;
        game.hooked = null;
        reelIn(game);
      }
      break;
    }
    case 'leap':
      game.leap.t += dt / 1.5;
      if (game.leap.t >= 1) {
        game.leap = null;
        game.bobber = null;
        game.phase = 'idle';
        game.events.push('coin');
      }
      break;
    case 'reelin': {
      game.reelT += dt / CAST.reelInTime;
      const b = game.bobber;
      if (!b || game.reelT >= 1) {
        game.bobber = null;
        game.phase = 'idle';
        break;
      }
      const t = game.reelT;
      b.x = b.sx + (ROD_TIP.x - b.sx) * t;
      b.y = b.sy + (ROD_TIP.y - b.sy) * t * t;
      b.dip = 0;
      break;
    }
  }
}
