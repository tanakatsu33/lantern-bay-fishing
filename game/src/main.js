// main.js — boots Lantern Bay: a fixed screenshot scene when the URL asks for one, otherwise the live game loop
// that turns input into game actions, steps the world, plays its sound cues and draws the frame.

import { SHOP, UI } from './config.js';
import { createAudio } from './audio.js';
import { createInput, hit } from './input.js';
import { render } from './render.js';
import { buildShot, parseShot } from './shots.js';
import { buy, createGame, nextDay, restartGame, startPlay, update } from './world.js';

const canvas = document.getElementById('game');
const IDLE_ROD = { held: false, pressed: false, released: false };
const ctx = canvas.getContext('2d');

/** Screenshot mode: draw one deterministic frame and stop. */
function showShot(shot) {
  const game = buildShot(shot);
  if (!game) return false;
  render(ctx, game, { mouse: null, muted: false });
  document.body.dataset.ready = 'shot';
  return true;
}

/** The title and end screens' clicks and keys. */
function handleMenus(game, frame) {
  const keys = new Set(frame.keys);
  if (game.mode === 'title') {
    if (frame.pressed || keys.has('Enter')) startPlay(game);
    return;
  }
  if (game.mode !== 'end') return;
  const E = UI.end;
  SHOP.forEach((item, i) => {
    const c = E.cards[i];
    const b = { x: c.x + E.buy.dx, y: c.y + E.buy.dy, w: E.buy.w, h: E.buy.h };
    if (keys.has(`Digit${i + 1}`) || keys.has(`Numpad${i + 1}`) || frame.clicks.some((p) => hit(p, b))) buy(game, item.key);
  });
  if (keys.has('Enter') || keys.has('KeyN') || frame.clicks.some((p) => hit(p, E.next))) nextDay(game);
  else if (frame.clicks.some((p) => hit(p, E.restart))) restartGame(game);
}

function runGame() {
  const audio = createAudio();
  const input = createInput(canvas, { onGesture: audio.unlock });
  const game = createGame((Date.now() ^ 0x5eed) >>> 0);
  let last = performance.now();
  // For a moment after sunset the end screen ignores input, so a click or Enter meant for the reel cannot
  // buy something or skip the summary by accident.
  let menuGuard = 0;

  const frameLoop = (now) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const frame = input.frame();
    if (frame.keys.includes('KeyM')) audio.toggleMute();
    if (frame.keys.includes('KeyR')) restartGame(game);

    // Menus take this frame's input; a press that leaves a menu never also starts a cast.
    const inMenu = game.mode !== 'play';
    if (menuGuard > 0) menuGuard -= dt;
    else if (inMenu) handleMenus(game, frame);
    const rod = inMenu ? IDLE_ROD : frame;

    const before = game.mode;
    update(game, dt, rod);
    if (before === 'play' && game.mode === 'end') menuGuard = 0.8;

    for (const cue of game.events) audio.play(cue);
    game.events.length = 0;
    render(ctx, game, { mouse: frame.mouse, muted: audio.muted });
    requestAnimationFrame(frameLoop);
  };
  requestAnimationFrame(frameLoop);
}

const shot = parseShot(location.search);
if (!(shot && showShot(shot))) runGame();
