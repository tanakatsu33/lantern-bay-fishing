// config.js — every tunable number of Lantern Bay in one place: the stage, the fish, the shop and the tension game.

export const W = 1280;
export const H = 720;

/** Where the sky meets the bay. */
export const HORIZON = 318;

/** The pier runs in from the left edge; its deck sits above the near water. */
export const PIER = { deckY: 384, deckH: 16, endX: 462, waterY: 452, postXs: [24, 128, 232, 336, 440], lanternPosts: [128, 336, 440] };

/** The angler sits at the pier's end; the rod tip is where the line leaves. */
export const ANGLER = { x: 404, seatY: 384 };
export const ROD_TIP = { x: 556, y: 228 };

/** Casting: power 0..1 maps to a landing spot between near and far. */
export const CAST = {
  nearX: 600,
  farX: 960,
  nearY: 486,
  farY: 404,
  powerSpeed: 0.95, // power sweeps 0→1→0 this many times per second while held
  flightTime: 0.7,
  reelInTime: 0.45,
};

/** Fish swim in this box under the surface (the log panel covers the far right). */
export const SWIM = { x0: 500, x1: 1000, y0: 420, y1: 690 };

/** Length of a fishing day in seconds, before lantern upgrades. */
export const DAY_SECONDS = 120;

/**
 * The bay's residents. tier: 0 common .. 4 legendary, -1 junk. weight: base bite odds. fight: how hard it pulls.
 * cm: size range. coins: base value, scaled by size. len: drawn body length in pixels at mid size.
 */
export const SPECIES = [
  { id: 'sprat', name: 'Dusk Sprat', tier: 0, weight: 44, fight: 0.35, cm: [9, 16], coins: 3, len: 34, body: '#b9c8d8', belly: '#eef3f8', fin: '#7d92a8' },
  { id: 'perch', name: 'Pier Perch', tier: 1, weight: 26, fight: 0.5, cm: [16, 28], coins: 7, len: 46, body: '#8a9a4a', belly: '#d9d59a', fin: '#c0662e', stripes: true },
  { id: 'snapper', name: 'Lantern Snapper', tier: 2, weight: 13, fight: 0.7, cm: [24, 40], coins: 14, len: 56, body: '#d8553f', belly: '#f6b48d', fin: '#a3322a' },
  { id: 'bream', name: 'Moonback Bream', tier: 2, weight: 8, fight: 0.85, cm: [30, 48], coins: 22, len: 62, body: '#9d9bc4', belly: '#e9e6f7', fin: '#6a679a', tall: true },
  { id: 'grouper', name: 'Tidebarrel Grouper', tier: 3, weight: 4, fight: 1.0, cm: [50, 80], coins: 38, len: 78, body: '#3f6f6a', belly: '#9cc2b0', fin: '#24433f', tall: true },
  { id: 'koi', name: 'Sunscale Koi', tier: 4, weight: 1.2, fight: 1.15, cm: [36, 60], coins: 90, len: 66, body: '#f2b632', belly: '#fff0a8', fin: '#e07a1a', golden: true },
  { id: 'boot', name: 'Grumpy Old Boot', tier: -1, weight: 6, fight: 0.25, cm: [27, 31], coins: 1, len: 40, body: '#5b4330', belly: '#7a5b40', fin: '#3a2a1e', junk: true },
];

export const SPECIES_BY_ID = Object.fromEntries(SPECIES.map((s) => [s.id, s]));

/** The shop: each item has three levels; cost[i] buys level i+1. */
export const SHOP = [
  { key: 'lure', name: 'Moonstone Lure', blurb: 'Rarer fish bite more often', cost: [40, 90, 180] },
  { key: 'line', name: 'Braided Line', blurb: 'Widens the green band', cost: [30, 75, 150] },
  { key: 'lantern', name: 'Brighter Lantern', blurb: '+15 seconds of daylight', cost: [25, 60, 120] },
];
export const SHOP_MAX = 3;

/** Seconds added per lantern level. */
export const LANTERN_BONUS = 15;

/** The tension game. Tension runs 0 (slack) .. 1 (snap); the green band sits around `center`. */
export const TENSION = {
  center: 0.5,
  bandHalf: 0.12, // half-width at line level 0
  bandPerLevel: 0.035,
  holdBase: 0.5, // where tension settles while reeling, before the fish pulls
  restBase: 0.08, // where it settles with the reel let go
  follow: 2.6, // how quickly tension chases its target, per second
  reelSpeed: 0.26, // line won back per second when reeling in the band
  jerk: 0.36, // how far a lunge or a dart throws the needle at once (times its strength and the fish's fight)
  strainRate: 0.45, // break meter growth over the band
  slackRate: 0.4, // shake-free meter growth under the band
  recover: 0.2, // meters drain per second in the band
};

/** Bite timing. */
export const BITE = { waitMin: 1.6, waitMax: 4.4, approach: 1.4, window: 0.9 };

/** Layout of the HUD, the catch log and the day-end screen (shared by render and input hit-testing). */
export const UI = {
  log: { x: 1000, y: 16, w: 264, h: 520, row: 25 },
  meter: { x: 430, y: 604, w: 420, h: 96 },
  end: {
    panel: { x: 70, y: 40, w: 1140, h: 640 },
    log: { x: 100, y: 170, w: 560, h: 375, row: 25, cols: 2 },
    cards: [
      { x: 700, y: 150, w: 480, h: 118 },
      { x: 700, y: 282, w: 480, h: 118 },
      { x: 700, y: 414, w: 480, h: 118 },
    ],
    buy: { dx: 340, dy: 34, w: 124, h: 50 },
    next: { x: 860, y: 584, w: 320, h: 66 },
    restart: { x: 700, y: 584, w: 144, h: 66 },
  },
};

export const FONT = {
  title: 'Georgia, "Times New Roman", serif',
  ui: '"Trebuchet MS", Verdana, "DejaVu Sans", sans-serif',
};
