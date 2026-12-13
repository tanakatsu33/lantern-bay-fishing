// input.js — mouse and keyboard folded into one "rod button" (mouse button or Space), plus clicks and keys per frame.

import { W, H } from './config.js';

/**
 * Listens on the canvas and window. Each frame, call frame() for a snapshot:
 *   held      the rod button (left mouse or Space) is down now
 *   pressed   it went down since the last frame
 *   released  it went up since the last frame
 *   clicks    left clicks since the last frame, in canvas pixels
 *   keys      other keys pressed since the last frame (KeyboardEvent.code)
 *   mouse     the pointer's position in canvas pixels
 * onGesture runs inside each press's own event handler, where browsers allow audio to start.
 */
export function createInput(canvas, { onGesture = () => {} } = {}) {
  let mouseDown = false;
  let spaceDown = false;
  let pressed = false;
  let released = false;
  let clicks = [];
  let keys = [];
  const mouse = { x: W / 2, y: H / 2 };
  const listeners = [];

  const toCanvas = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const down = () => {
    if (!mouseDown && !spaceDown) pressed = true;
  };
  const up = () => {
    if (!mouseDown && !spaceDown) released = true;
  };
  const on = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    listeners.push(() => target.removeEventListener(type, fn, opts));
  };

  on(canvas, 'pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    onGesture();
    const p = toCanvas(e);
    mouse.x = p.x;
    mouse.y = p.y;
    clicks.push(p);
    down();
    mouseDown = true;
  });
  on(window, 'pointerup', (e) => {
    if (e.button !== 0 || !mouseDown) return;
    mouseDown = false;
    up();
  });
  on(window, 'pointermove', (e) => {
    const p = toCanvas(e);
    mouse.x = p.x;
    mouse.y = p.y;
  });
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  on(window, 'keydown', (e) => {
    onGesture();
    if (e.code === 'Space') {
      e.preventDefault();
      if (e.repeat || spaceDown) return;
      down();
      spaceDown = true;
      return;
    }
    if (!e.repeat) keys.push(e.code);
  });
  on(window, 'keyup', (e) => {
    if (e.code !== 'Space' || !spaceDown) return;
    e.preventDefault();
    spaceDown = false;
    up();
  });
  on(window, 'blur', () => {
    if (mouseDown || spaceDown) released = true;
    mouseDown = false;
    spaceDown = false;
  });

  return {
    frame() {
      const snap = { held: mouseDown || spaceDown, pressed, released, clicks, keys, mouse: { ...mouse } };
      pressed = false;
      released = false;
      clicks = [];
      keys = [];
      return snap;
    },
    dispose() {
      for (const off of listeners) off();
    },
  };
}

/** Whether a point lies inside a rect {x, y, w, h}. */
export function hit(p, r) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}
