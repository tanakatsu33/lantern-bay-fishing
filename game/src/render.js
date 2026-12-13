// render.js — draws Lantern Bay on a 2D canvas: dusk sky, bay, pier and lanterns, angler, line, fish, HUD,
// catch log, tension meter, title and day-end screens. Reads the game state; never changes it.

import { ANGLER, FONT, H, HORIZON, PIER, ROD_TIP, SHOP, SHOP_MAX, SPECIES, SPECIES_BY_ID, SWIM, TENSION, UI, W } from './config.js';
import { bandHalf, castTarget, dayProgress, makeRng, nextCost } from './world.js';

// ------------------------------------------------------------------ colour helpers

const hexRgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const mixRgb = (a, b, t) => {
  const A = hexRgb(a);
  const B = hexRgb(b);
  return A.map((v, i) => Math.round(v + (B[i] - v) * t));
};
const mix = (a, b, t) => `rgb(${mixRgb(a, b, t).join(',')})`;
const mixA = (a, b, t, alpha) => `rgba(${mixRgb(a, b, t).join(',')},${alpha})`;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.72) {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = `rgba(12,14,32,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,204,120,0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, { size = 16, color = '#fff', align = 'left', font = FONT.ui, weight = 'normal', base = 'alphabetic' } = {}) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  ctx.fillText(str, x, y);
}

/** Fits a string into a width by trimming it with an ellipsis. */
function fit(ctx, str, width) {
  if (ctx.measureText(str).width <= width) return str;
  let s = str;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > width) s = s.slice(0, -1);
  return `${s}…`;
}

// ------------------------------------------------------------------ fixed scenery (seeded once)

const sceneryRng = makeRng(20261213);
const STARS = Array.from({ length: 110 }, () => ({ x: sceneryRng() * W, y: sceneryRng() * (HORIZON - 20), r: 0.5 + sceneryRng() * 1.3, tw: sceneryRng() * 6.28 }));
const CLOUDS = [
  { x: 120, y: 92, w: 300, h: 10, s: 4 },
  { x: 560, y: 64, w: 380, h: 12, s: 3 },
  { x: 980, y: 140, w: 260, h: 9, s: 5 },
  { x: 300, y: 190, w: 420, h: 8, s: 2.5 },
  { x: 820, y: 224, w: 340, h: 7, s: 3.5 },
];
const WAVE_ROWS = Array.from({ length: 46 }, (_, i) => {
  const k = i / 45;
  return { y: HORIZON + 3 + Math.pow(k, 1.7) * (H - HORIZON - 3), k, seed: sceneryRng() * 1000 };
});
const SUN_X = 836;
const LIGHTHOUSE_X = 690;

function shoreHeight(x) {
  return 16 + Math.sin(x * 0.006) * 10 + Math.sin(x * 0.017 + 1.3) * 6 + Math.max(0, 40 - Math.abs(x - LIGHTHOUSE_X) * 0.45);
}

// ------------------------------------------------------------------ sky and water

function sunY(d) {
  return 168 + d * 200;
}

function drawSky(ctx, d, clock) {
  const g = ctx.createLinearGradient(0, 0, 0, HORIZON);
  g.addColorStop(0, mix('#2b3d7c', '#050920', d));
  g.addColorStop(0.5, mix('#9c5f8c', '#22204a', d));
  g.addColorStop(0.82, mix('#f0915a', '#6a3646', d));
  g.addColorStop(1, mix('#ffc266', '#a24a32', d));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, HORIZON);

  // Stars come out as the sun goes.
  const starA = smooth(0.3, 0.95, d);
  if (starA > 0) {
    for (const s of STARS) {
      const a = starA * (0.55 + 0.45 * Math.sin(clock * 1.7 + s.tw)) * (1 - s.y / HORIZON * 0.6);
      ctx.fillStyle = `rgba(255,248,226,${a.toFixed(3)})`;
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
  }

  // The sun sinking into the bay.
  const sy = sunY(d);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, HORIZON);
  ctx.clip();
  const glow = ctx.createRadialGradient(SUN_X, sy, 10, SUN_X, sy, 260);
  glow.addColorStop(0, mixA('#fff1b0', '#ff8a4a', d, 0.85));
  glow.addColorStop(0.2, mixA('#ffb050', '#e0603a', d, 0.45));
  glow.addColorStop(1, 'rgba(255,120,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, HORIZON);
  ctx.beginPath();
  ctx.arc(SUN_X, sy, 34, 0, Math.PI * 2);
  ctx.fillStyle = mix('#fff0b8', '#ff7a44', d);
  ctx.fill();
  ctx.restore();

  // Long thin dusk clouds.
  for (const c of CLOUDS) {
    const x = ((c.x + clock * c.s) % (W + c.w)) - c.w * 0.5;
    const cg = ctx.createLinearGradient(0, c.y - c.h, 0, c.y + c.h);
    cg.addColorStop(0, mixA('#ffd9a8', '#3a3360', d, 0.55));
    cg.addColorStop(1, mixA('#c06a7a', '#1a1838', d, 0.55));
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(x, c.y, c.w / 2, c.h, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + c.w * 0.18, c.y - c.h * 0.6, c.w * 0.28, c.h * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // The far shore, with a lighthouse on its headland.
  ctx.fillStyle = mix('#6a4060', '#0b0c22', d);
  ctx.beginPath();
  ctx.moveTo(0, HORIZON);
  for (let x = 0; x <= W; x += 16) ctx.lineTo(x, HORIZON - shoreHeight(x));
  ctx.lineTo(W, HORIZON);
  ctx.closePath();
  ctx.fill();
  const lx = LIGHTHOUSE_X;
  const ly = HORIZON - shoreHeight(lx);
  ctx.fillStyle = mix('#e8d6c8', '#3a3550', d);
  ctx.beginPath();
  ctx.moveTo(lx - 7, ly + 2);
  ctx.lineTo(lx - 4, ly - 38);
  ctx.lineTo(lx + 4, ly - 38);
  ctx.lineTo(lx + 7, ly + 2);
  ctx.fill();
  ctx.fillStyle = mix('#b8443a', '#4a2030', d);
  ctx.fillRect(lx - 5, ly - 26, 10, 6);
  ctx.fillRect(lx - 6, ly - 46, 12, 8);
  const beam = smooth(0.15, 0.6, d) * (0.6 + 0.4 * Math.sin(clock * 2.2));
  if (beam > 0.02) {
    const bg = ctx.createRadialGradient(lx, ly - 42, 1, lx, ly - 42, 46);
    bg.addColorStop(0, `rgba(255,240,180,${beam})`);
    bg.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = bg;
    ctx.fillRect(lx - 50, ly - 90, 100, 96);
  }
}

function drawWater(ctx, d, clock, lanternGlow) {
  const g = ctx.createLinearGradient(0, HORIZON, 0, H);
  g.addColorStop(0, mix('#e09058', '#4a2c40', d));
  g.addColorStop(0.18, mix('#7a5a78', '#1c1a3a', d));
  g.addColorStop(0.55, mix('#2c3e66', '#0c1430', d));
  g.addColorStop(1, mix('#16264a', '#050a1c', d));
  ctx.fillStyle = g;
  ctx.fillRect(0, HORIZON, W, H - HORIZON);

  // The far shore's reflection.
  ctx.fillStyle = mixA('#5a3858', '#080a1c', d, 0.5);
  ctx.beginPath();
  ctx.moveTo(0, HORIZON);
  for (let x = 0; x <= W; x += 16) ctx.lineTo(x, HORIZON + shoreHeight(x) * 0.45 + Math.sin(x * 0.05 + clock) * 1.2);
  ctx.lineTo(W, HORIZON);
  ctx.fill();

  // Sun path: broken golden dashes that widen toward us.
  const sy = sunY(d);
  const sunVis = clamp01((HORIZON + 30 - sy) / 90);
  if (sunVis > 0) {
    for (const row of WAVE_ROWS) {
      if (row.k > 0.75) break;
      const spread = 20 + row.k * 160;
      for (let j = 0; j < 4; j++) {
        const off = Math.sin(row.seed + j * 2.1 + clock * (0.8 + j * 0.2)) * spread;
        const len = (8 + row.k * 40) * (0.5 + 0.5 * Math.sin(row.seed * 3 + j + clock * 1.3));
        ctx.fillStyle = mixA('#fff0b0', '#ff8848', d, (sunVis * (0.75 - row.k * 0.7)).toFixed(3));
        ctx.fillRect(SUN_X + off - len / 2, row.y, len, 1 + row.k * 2);
      }
    }
  }

  // Slow waves: light crests and dark troughs drifting sideways.
  for (const row of WAVE_ROWS) {
    const n = 7 + Math.floor(row.k * 5);
    const len = 14 + row.k * 70;
    const thick = 1 + row.k * 2.5;
    for (let j = 0; j < n; j++) {
      const base = ((row.seed * 37 + j * (W / n) + clock * (6 + row.k * 14) * (j % 2 ? 1 : -0.6)) % (W + 120)) - 60;
      const x = base + Math.sin(clock * 0.9 + row.seed + j) * 12;
      const yy = row.y + Math.sin(clock * 1.1 + j * 1.7 + row.seed) * (0.5 + row.k * 2);
      ctx.fillStyle = mixA('#ffd2a0', '#7f88c8', d, (0.1 + 0.14 * (1 - row.k)).toFixed(3));
      ctx.fillRect(x, yy, len, thick * 0.6);
      ctx.fillStyle = `rgba(4,8,24,${(0.1 + row.k * 0.16).toFixed(3)})`;
      ctx.fillRect(x + len * 0.4, yy + thick + 1, len * 0.8, thick * 0.7);
    }
  }

  // Lantern light pooling on the water under each lantern.
  for (const px of PIER.lanternPosts) {
    for (let i = 0; i < 16; i++) {
      const y = PIER.waterY + 2 + i * 13;
      const w = 18 + i * 3 + Math.sin(clock * 2 + i * 1.3 + px) * 6;
      const x = px + Math.sin(clock * 1.6 + i * 0.9 + px) * (3 + i * 0.6);
      ctx.fillStyle = `rgba(255,190,90,${(lanternGlow * 0.42 * (1 - i / 16)).toFixed(3)})`;
      ctx.fillRect(x - w / 2, y, w, 2 + i * 0.12);
    }
  }
}

// ------------------------------------------------------------------ fish

/** A fish of a species facing left, centred at (x, y), `len` pixels long. */
function drawFish(ctx, sp, x, y, len, angle = 0, clock = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (sp.junk) {
    drawBoot(ctx, len);
    ctx.restore();
    return;
  }
  const rx = len / 2;
  const ry = len * (sp.tall ? 0.29 : 0.2);
  const tailSwing = Math.sin(clock * 12) * ry * 0.35;
  // tail
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(rx * 0.8, 0);
  ctx.lineTo(rx * 1.32, -ry * 0.95 + tailSwing);
  ctx.lineTo(rx * 1.2, tailSwing * 0.5);
  ctx.lineTo(rx * 1.32, ry * 0.95 + tailSwing);
  ctx.closePath();
  ctx.fill();
  // dorsal fin
  ctx.beginPath();
  ctx.moveTo(-rx * 0.2, -ry * 0.8);
  ctx.quadraticCurveTo(rx * 0.1, -ry * 1.6, rx * 0.5, -ry * 0.6);
  ctx.closePath();
  ctx.fill();
  // body
  const bg = ctx.createLinearGradient(0, -ry, 0, ry);
  bg.addColorStop(0, sp.body);
  bg.addColorStop(0.55, sp.body);
  bg.addColorStop(1, sp.belly);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  if (sp.stripes) {
    ctx.fillStyle = 'rgba(40,50,20,0.45)';
    for (let i = -1; i <= 2; i++) ctx.fillRect(i * rx * 0.3 - 2, -ry * 0.85, 4, ry * 1.2);
  }
  if (sp.golden) {
    ctx.fillStyle = 'rgba(255,255,220,0.55)';
    ctx.beginPath();
    ctx.ellipse(-rx * 0.15, -ry * 0.35, rx * 0.55, ry * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190,110,20,0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(-rx * 0.1 + i * rx * 0.22, 0, ry * 0.5, -1, 1);
      ctx.stroke();
    }
  }
  // pectoral fin, gill and eye
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.ellipse(-rx * 0.25, ry * 0.35, rx * 0.18, ry * 0.22, 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(-rx * 0.45, 0, ry * 0.7, -1.1, 1.1);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-rx * 0.68, -ry * 0.22, Math.max(1.5, ry * 0.2), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.arc(-rx * 0.7, -ry * 0.22, Math.max(1, ry * 0.11), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** The Grumpy Old Boot, toe to the left, with a scowl. */
function drawBoot(ctx, len) {
  const s = len / 40;
  ctx.scale(s, s);
  ctx.fillStyle = '#5b4330';
  ctx.beginPath();
  ctx.moveTo(-20, 6);
  ctx.quadraticCurveTo(-22, -4, -10, -5);
  ctx.lineTo(4, -6);
  ctx.lineTo(6, -24);
  ctx.lineTo(18, -24);
  ctx.lineTo(19, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2e2118';
  ctx.fillRect(-21, 5, 41, 5);
  ctx.strokeStyle = '#c9b58a';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(5, -18 + i * 5);
    ctx.lineTo(12, -16 + i * 5);
    ctx.stroke();
  }
  // grumpy face
  ctx.strokeStyle = '#1a120c';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-14, -2);
  ctx.lineTo(-9, 0);
  ctx.moveTo(-4, 0);
  ctx.lineTo(1, -2);
  ctx.moveTo(-12, 4);
  ctx.quadraticCurveTo(-7, 1, -2, 4);
  ctx.stroke();
  ctx.fillStyle = '#1a120c';
  ctx.fillRect(-12, 0.5, 2, 2);
  ctx.fillRect(-4, 0.5, 2, 2);
}

function drawShadow(ctx, s, clock) {
  const sp = SPECIES_BY_ID[s.species];
  const len = sp.len * s.scale * 1.05;
  const depth = (s.y - SWIM.y0) / (SWIM.y1 - SWIM.y0);
  ctx.save();
  ctx.translate(s.x, s.y);
  if (s.vx > 0) ctx.scale(-1, 1);
  ctx.fillStyle = `rgba(3,6,20,${(0.3 + 0.12 * depth).toFixed(3)})`;
  const rx = len / 2;
  const ry = len * (sp.tall ? 0.24 : 0.16);
  const sw = Math.sin(s.wiggle) * ry * 0.6;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(rx * 0.8, 0);
  ctx.lineTo(rx * 1.35, -ry + sw);
  ctx.lineTo(rx * 1.35, ry + sw);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------------ pier, lanterns and the angler

function lanternLevel(game) {
  return 0.55 + 0.35 * dayProgress(game) + 0.06 * game.upgrades.lantern;
}

function drawPier(ctx, d, clock, glow) {
  const wood = mix('#3a2620', '#120c12', d);
  const woodLit = mix('#7a5236', '#4a3022', d);
  // posts, into the water, with their dark reflections
  for (const px of PIER.postXs) {
    ctx.fillStyle = wood;
    ctx.fillRect(px - 7, PIER.deckY, 14, PIER.waterY - PIER.deckY);
    ctx.fillStyle = 'rgba(8,6,16,0.45)';
    for (let i = 0; i < 6; i++) {
      const wob = Math.sin(clock * 2 + i + px) * 2;
      ctx.fillRect(px - 7 + wob, PIER.waterY + i * 9, 14, 7);
    }
    ctx.fillStyle = 'rgba(255,220,170,0.18)';
    ctx.fillRect(px - 7, PIER.waterY - 2, 14, 2);
  }
  // cross braces
  ctx.strokeStyle = wood;
  ctx.lineWidth = 4;
  for (let i = 0; i < PIER.postXs.length - 1; i++) {
    const a = PIER.postXs[i];
    const b = PIER.postXs[i + 1];
    ctx.beginPath();
    ctx.moveTo(a, PIER.deckY + PIER.deckH);
    ctx.lineTo(b, PIER.waterY - 8);
    ctx.stroke();
  }
  // deck
  ctx.fillStyle = wood;
  ctx.fillRect(0, PIER.deckY, PIER.endX, PIER.deckH);
  ctx.fillStyle = woodLit;
  ctx.fillRect(0, PIER.deckY, PIER.endX, 3);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  for (let x = 30; x < PIER.endX; x += 34) ctx.fillRect(x, PIER.deckY + 3, 2, PIER.deckH - 3);

  // lantern poles and the lanterns themselves
  for (const px of PIER.lanternPosts) {
    const topY = PIER.deckY - 92;
    ctx.fillStyle = wood;
    ctx.fillRect(px - 3, topY, 6, 92);
    ctx.fillRect(px - 3, topY, 20, 4);
    const lx = px + 14;
    const ly = topY + 18 + Math.sin(clock * 1.3 + px) * 1.2;
    const flicker = glow * (0.9 + 0.1 * Math.sin(clock * 9 + px) * Math.sin(clock * 5.3 + px * 0.3));
    const halo = ctx.createRadialGradient(lx, ly, 2, lx, ly, 90 + 40 * glow);
    halo.addColorStop(0, `rgba(255,214,130,${(0.75 * flicker).toFixed(3)})`);
    halo.addColorStop(0.25, `rgba(255,160,70,${(0.28 * flicker).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(lx - 140, ly - 140, 280, 280);
    ctx.strokeStyle = wood;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(lx, topY + 4);
    ctx.lineTo(lx, ly - 10);
    ctx.stroke();
    ctx.fillStyle = '#2a1a12';
    ctx.fillRect(lx - 8, ly - 11, 16, 4);
    ctx.fillRect(lx - 7, ly + 9, 14, 4);
    ctx.fillStyle = `rgba(255,${Math.round(200 + 40 * flicker)},120,1)`;
    ctx.fillRect(lx - 6, ly - 7, 12, 16);
    ctx.fillStyle = 'rgba(255,255,230,0.9)';
    ctx.fillRect(lx - 2, ly - 3, 4, 8);
  }
}

/** The angler on a crate at the pier's end, rod in hand, rim-lit by the lantern behind. */
function drawAngler(ctx, game, d) {
  const x = ANGLER.x;
  const y = ANGLER.seatY;
  const reeling = game.phase === 'reel';
  const lean = reeling ? -4 + Math.sin(game.clock * 10) * 1.5 * (game.hooked?.thrash ?? 0) : game.phase === 'aim' ? -6 * game.power : 0;
  const dark = mix('#24161e', '#06050c', d);
  const shape = (ox) => {
    ctx.beginPath();
    // crate
    ctx.rect(x - 16 + ox, y - 20, 30, 20);
    // legs: thigh forward, shin down to the deck
    ctx.moveTo(x - 6 + ox, y - 26);
    ctx.lineTo(x + 30 + ox, y - 26);
    ctx.lineTo(x + 38 + ox, y);
    ctx.lineTo(x + 28 + ox, y);
    ctx.lineTo(x + 22 + ox, y - 16);
    ctx.lineTo(x - 6 + ox, y - 14);
    // torso
    ctx.moveTo(x - 10 + ox, y - 20);
    ctx.quadraticCurveTo(x - 12 + ox + lean, y - 52, x + 4 + ox + lean, y - 66);
    ctx.lineTo(x + 18 + ox + lean, y - 60);
    ctx.quadraticCurveTo(x + 14 + ox, y - 36, x + 12 + ox, y - 20);
    ctx.closePath();
    ctx.moveTo(x + 22 + ox + lean, y - 76);
    ctx.arc(x + 12 + ox + lean, y - 76, 10, 0, Math.PI * 2);
    // hat: brim and crown
    ctx.moveTo(x - 6 + ox + lean, y - 82);
    ctx.ellipse(x + 12 + ox + lean, y - 83, 19, 4, -0.08, 0, Math.PI * 2);
    ctx.moveTo(x + 2 + ox + lean, y - 84);
    ctx.ellipse(x + 11 + ox + lean, y - 89, 10, 8, 0, Math.PI, 0);
    ctx.fill();
    // arm to the rod
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 8 + ox + lean, y - 58);
    ctx.lineTo(x + 30 + ox, y - 40);
    ctx.lineTo(x + 40 + ox, y - 46);
    ctx.stroke();
  };
  ctx.fillStyle = `rgba(255,170,80,${(0.35 + 0.3 * d).toFixed(3)})`;
  ctx.strokeStyle = ctx.fillStyle;
  shape(-2);
  ctx.fillStyle = dark;
  ctx.strokeStyle = dark;
  shape(0);

  // bucket of the day's catch
  ctx.fillStyle = mix('#4a5560', '#141820', d);
  ctx.beginPath();
  ctx.moveTo(x - 48, y - 22);
  ctx.lineTo(x - 26, y - 22);
  ctx.lineTo(x - 29, y);
  ctx.lineTo(x - 45, y);
  ctx.closePath();
  ctx.fill();
  if (game.log.length > 0) {
    const sp = SPECIES_BY_ID[game.log[game.log.length - 1].id];
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 60, y - 60, 50, 38);
    ctx.clip();
    drawFish(ctx, sp, x - 37, y - 24, 22, -1.2, 0);
    ctx.restore();
  }

  // the rod: butt at the hands, flexing toward the tip under load
  const bend = reeling ? 10 + game.hooked.tension * 36 : game.phase === 'bite' ? 14 : 4;
  const hx = x + 40;
  const hy = y - 46;
  ctx.strokeStyle = mix('#3b2a20', '#0d0a0c', d);
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hx - 14, hy + 12);
  ctx.quadraticCurveTo((hx + ROD_TIP.x) / 2, (hy + ROD_TIP.y) / 2 - 20 + bend, ROD_TIP.x, ROD_TIP.y + bend * 0.6);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,190,110,${(0.4 + 0.2 * d).toFixed(2)})`;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Where the rod tip is this frame (it dips under load). */
function rodTip(game) {
  const bend = game.phase === 'reel' ? 10 + game.hooked.tension * 36 : game.phase === 'bite' ? 14 : 4;
  return { x: ROD_TIP.x, y: ROD_TIP.y + bend * 0.6 };
}

// ------------------------------------------------------------------ line, bobber, ripples, splashes

function drawLine(ctx, from, to, sag, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.quadraticCurveTo((from.x + to.x) / 2, Math.max(from.y, to.y) + sag, to.x, to.y);
  ctx.stroke();
}

function drawBobber(ctx, b, clock) {
  const bob = Math.sin(clock * 2.4) * 1.5;
  const y = b.y + bob + (b.dip || 0);
  const under = (b.dip || 0) >= 8;
  ctx.save();
  // the glowing tip stays visible even when tugged under
  const tipY = under ? b.y + bob - 2 : y - 12;
  const tg = ctx.createRadialGradient(b.x, tipY, 0, b.x, tipY, 14);
  tg.addColorStop(0, 'rgba(190,255,170,0.9)');
  tg.addColorStop(1, 'rgba(190,255,170,0)');
  ctx.fillStyle = tg;
  ctx.fillRect(b.x - 14, tipY - 14, 28, 28);
  ctx.fillStyle = '#e8ffd8';
  ctx.fillRect(b.x - 1.2, tipY - 3, 2.4, 6);
  if (!under) {
    ctx.beginPath();
    ctx.rect(b.x - 12, y - 14, 24, 14 + 2);
    ctx.clip();
    ctx.fillStyle = '#f4f1e8';
    ctx.beginPath();
    ctx.arc(b.x, y, 7, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#d8382c';
    ctx.fillRect(b.x - 7, y - 3, 14, 3);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + bob + 1, 10, 2.5, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawRipples(ctx, game) {
  for (const r of game.ripples) {
    const t = r.age / 1.8;
    ctx.strokeStyle = `rgba(255,236,200,${(0.55 * (1 - t)).toFixed(3)})`;
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 2; k++) {
      const rr = (8 + t * 60 * r.size) * (1 - k * 0.35);
      ctx.beginPath();
      ctx.ellipse(r.x, r.y + 2, rr, rr * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.fillStyle = 'rgba(230,240,255,0.85)';
  for (const dr of game.drops) ctx.fillRect(dr.x - 1.5, dr.y - 1.5, 3, 3);
}

function drawExclaim(ctx, x, y, clock) {
  const pop = 1 + Math.abs(Math.sin(clock * 10)) * 0.15;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pop, pop);
  ctx.fillStyle = '#ffd23a';
  ctx.strokeStyle = '#3a1e00';
  ctx.lineWidth = 3;
  roundRect(ctx, -18, -34, 36, 40, 10);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-6, 6);
  ctx.lineTo(0, 16);
  ctx.lineTo(6, 6);
  ctx.fillStyle = '#ffd23a';
  ctx.fill();
  text(ctx, '!', 0, -4, { size: 32, color: '#3a1e00', align: 'center', weight: 'bold' });
  ctx.restore();
}

/** A fish on the line is drawn a little larger than life so the fight reads at a glance. */
const FISH_ZOOM = 1.35;

/** The hooked fish thrashing at the surface: back above water, belly below, the line at its mouth. */
function drawHooked(ctx, game, d) {
  const h = game.hooked;
  const sp = SPECIES_BY_ID[h.fish.id];
  const len = sp.len * (0.9 + 0.4 * h.fish.frac) * FISH_ZOOM;
  const angle = Math.sin(game.clock * 9) * 0.18 * (0.5 + h.thrash) - 0.12;
  // churned water ring
  ctx.fillStyle = `rgba(230,240,255,${(0.18 + 0.2 * h.thrash).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(h.x + len * 0.1, h.y + 4, len * 0.9, len * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.rect(h.x - len * 1.2, h.y - len, len * 2.4, len + 2);
  ctx.clip();
  drawFish(ctx, sp, h.x, h.y - len * 0.06, len, angle, game.clock);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.rect(h.x - len * 1.2, h.y + 2, len * 2.4, len);
  ctx.clip();
  ctx.globalAlpha = 0.45;
  drawFish(ctx, sp, h.x, h.y - len * 0.06, len, angle, game.clock);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(h.x, h.y + 3, len * 0.7, len * 0.1, 0, 0, Math.PI * 2);
  ctx.stroke();
  return { x: h.x - len * 0.5 * Math.cos(angle), y: h.y - len * 0.06 - len * 0.5 * Math.sin(angle) };
}

function leapPose(game) {
  const l = game.leap;
  const sp = SPECIES_BY_ID[l.fish.id];
  const t = l.t;
  const len = sp.len * (0.9 + 0.4 * l.fish.frac) * FISH_ZOOM;
  return { sp, len, x: l.x - t * 40, y: l.y - Math.sin(Math.min(1, t * 1.15) * Math.PI) * 150 - 4, angle: -0.9 + t * 1.6 };
}

function drawLeap(ctx, game) {
  const p = leapPose(game);
  if (p.sp.golden) {
    for (let i = 0; i < 10; i++) {
      const a = game.clock * 3 + i * 0.63;
      const r = p.len * (0.7 + 0.2 * Math.sin(game.clock * 5 + i));
      ctx.fillStyle = `rgba(255,236,140,${(0.5 + 0.5 * Math.sin(game.clock * 8 + i)).toFixed(2)})`;
      ctx.fillRect(p.x + Math.cos(a) * r - 2, p.y + Math.sin(a) * r * 0.7 - 2, 4, 4);
    }
  }
  drawFish(ctx, p.sp, p.x, p.y, p.len, p.angle, game.clock);
  return { x: p.x - (p.len / 2) * Math.cos(p.angle), y: p.y - (p.len / 2) * Math.sin(p.angle) };
}

// ------------------------------------------------------------------ HUD

function coinIcon(ctx, x, y, r = 8) {
  ctx.fillStyle = '#ffcf4a';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#a06a10';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#a06a10';
  ctx.fillRect(x - 1, y - r * 0.5, 2, r);
}

function drawHud(ctx, game, view) {
  panel(ctx, 16, 16, 352, 104);
  const d = dayProgress(game);
  text(ctx, `DAY ${game.day}`, 32, 44, { size: 20, color: '#ffd89a', weight: 'bold' });
  // daylight bar: the sun sliding toward night
  const bx = 112;
  const by = 32;
  const bw = 170;
  roundRect(ctx, bx, by, bw, 12, 6);
  const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  bg.addColorStop(0, '#ffb45a');
  bg.addColorStop(0.6, '#b0507a');
  bg.addColorStop(1, '#1c2050');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(bx + bw * d, by + 6, 7, 0, Math.PI * 2);
  ctx.fill();
  const left = Math.max(0, Math.ceil(game.dayLength - game.dayTime));
  text(ctx, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, 296, 44, { size: 17, color: '#fff' });

  // catch count and coins: the day's tally
  drawFish(ctx, SPECIES[0], 44, 84, 30, 0, 0);
  text(ctx, 'CATCH', 66, 76, { size: 12, color: '#bcc6e8' });
  text(ctx, String(game.log.length), 66, 104, { size: 28, color: '#fff', weight: 'bold' });
  coinIcon(ctx, 160, 84, 11);
  text(ctx, 'COINS', 178, 76, { size: 12, color: '#bcc6e8' });
  text(ctx, String(game.coinsToday), 178, 104, { size: 28, color: '#ffd65a', weight: 'bold' });
  text(ctx, 'PURSE', 270, 76, { size: 12, color: '#bcc6e8' });
  text(ctx, String(game.purse), 270, 104, { size: 20, color: '#ffe9b0' });
  text(ctx, view.muted ? 'M: sound off' : 'M: sound on', 22, 138, { size: 12, color: 'rgba(255,255,255,0.45)' });
}

function drawLog(ctx, game) {
  const L = UI.log;
  const maxRows = Math.floor((L.h - 82) / L.row);
  const n = game.log.length;
  const rows = Math.max(3, Math.min(maxRows, n));
  const h = 82 + rows * L.row;
  panel(ctx, L.x, L.y, L.w, h);
  text(ctx, 'CATCH LOG', L.x + 16, L.y + 28, { size: 16, color: '#ffd89a', weight: 'bold' });
  text(ctx, `Day ${game.day}`, L.x + L.w - 16, L.y + 28, { size: 13, color: '#bcc6e8', align: 'right' });
  ctx.fillStyle = 'rgba(255,204,120,0.35)';
  ctx.fillRect(L.x + 14, L.y + 38, L.w - 28, 1);
  if (n === 0) {
    text(ctx, 'Nothing yet - cast out!', L.x + 16, L.y + 66, { size: 14, color: '#9aa4c8' });
  }
  let entries = game.log.map((f, i) => ({ f, i }));
  let skipped = 0;
  if (n > maxRows) {
    skipped = n - (maxRows - 1);
    entries = entries.slice(skipped);
  }
  let y = L.y + 46;
  if (skipped > 0) {
    text(ctx, `... ${skipped} earlier`, L.x + 16, y + 17, { size: 13, color: '#9aa4c8' });
    y += L.row;
  }
  for (const { f, i } of entries) {
    const sp = SPECIES_BY_ID[f.id];
    const fresh = i === n - 1 && game.phase === 'leap';
    if (fresh) {
      ctx.fillStyle = 'rgba(255,214,90,0.18)';
      ctx.fillRect(L.x + 8, y + 1, L.w - 16, L.row - 2);
    }
    drawFish(ctx, sp, L.x + 26, y + 12, 22, 0, 0);
    ctx.font = `13px ${FONT.ui}`;
    text(ctx, fit(ctx, sp.name, 126), L.x + 44, y + 17, { size: 13, color: sp.golden ? '#ffd65a' : '#e8ecff' });
    text(ctx, `${f.cm}cm`, L.x + 210, y + 17, { size: 12, color: '#9aa4c8', align: 'right' });
    text(ctx, `+${f.coins}`, L.x + L.w - 16, y + 17, { size: 13, color: '#ffd65a', align: 'right', weight: 'bold' });
    y += L.row;
  }
  ctx.fillStyle = 'rgba(255,204,120,0.35)';
  ctx.fillRect(L.x + 14, L.y + h - 34, L.w - 28, 1);
  text(ctx, `${n} fish`, L.x + 16, L.y + h - 12, { size: 14, color: '#fff', weight: 'bold' });
  coinIcon(ctx, L.x + L.w - 76, L.y + h - 17, 7);
  text(ctx, `${game.coinsToday}`, L.x + L.w - 16, L.y + h - 12, { size: 15, color: '#ffd65a', align: 'right', weight: 'bold' });
}

function drawMeter(ctx, game) {
  const h = game.hooked;
  const M = UI.meter;
  panel(ctx, M.x, M.y, M.w, M.h, 0.8);
  const sp = SPECIES_BY_ID[h.fish.id];
  text(ctx, 'TENSION', M.x + 16, M.y + 22, { size: 13, color: '#ffd89a', weight: 'bold' });
  text(ctx, 'Hold to reel - let go to ease off', M.x + M.w - 16, M.y + 22, { size: 12, color: '#bcc6e8', align: 'right' });
  const bx = M.x + 16;
  const bw = M.w - 32;
  const by = M.y + 32;
  const bh = 20;
  const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  g.addColorStop(0, '#3c64b4');
  g.addColorStop(0.3, '#2a3a5a');
  g.addColorStop(0.7, '#5a2a2a');
  g.addColorStop(1, '#d23a2a');
  roundRect(ctx, bx, by, bw, bh, 6);
  ctx.fillStyle = g;
  ctx.fill();
  const half = bandHalf(game);
  const lo = TENSION.center - half;
  const hi = TENSION.center + half;
  ctx.fillStyle = 'rgba(90,220,110,0.85)';
  ctx.fillRect(bx + bw * lo, by, bw * (hi - lo), bh);
  ctx.strokeStyle = '#d9ffd8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(bx + bw * lo, by, bw * (hi - lo), bh);
  text(ctx, 'SLACK', bx + 6, by + 15, { size: 11, color: '#d8e4ff', weight: 'bold' });
  text(ctx, 'SNAP', bx + bw - 6, by + 15, { size: 11, color: '#ffe0d8', align: 'right', weight: 'bold' });
  // the needle
  const nx = bx + bw * h.tension;
  const inBand = h.tension >= lo && h.tension <= hi;
  ctx.fillStyle = inBand ? '#ffffff' : h.tension > hi ? '#ff6a50' : '#7ab0ff';
  ctx.fillRect(nx - 2, by - 6, 4, bh + 12);
  ctx.beginPath();
  ctx.moveTo(nx - 7, by - 9);
  ctx.lineTo(nx + 7, by - 9);
  ctx.lineTo(nx, by - 1);
  ctx.fill();
  // danger meters and the line won back
  const small = (x, w, v, color, label) => {
    roundRect(ctx, x, M.y + 64, w, 8, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    if (v > 0.01) {
      roundRect(ctx, x, M.y + 64, Math.max(8, w * Math.min(1, v)), 8, 4);
      ctx.fillStyle = color;
      ctx.fill();
    }
    text(ctx, label, x, M.y + 88, { size: 11, color: '#bcc6e8' });
  };
  small(bx, 110, h.slack, '#7ab0ff', 'shaking free');
  small(bx + 126, 136, 1 - h.dist, '#8be08a', `${sp.junk ? 'something' : 'fish'} ${Math.round((1 - h.dist) * 100)}% in`);
  small(bx + bw - 110, 110, h.strain, '#ff6a50', 'line strain');
}

function drawPowerArc(ctx, game) {
  const cx = ANGLER.x + 16;
  const cy = ANGLER.seatY - 120;
  const r = 44;
  ctx.lineCap = 'round';
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(10,12,30,0.7)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, 2 * Math.PI);
  ctx.stroke();
  const p = game.power;
  const col = p < 0.5 ? mix('#7ae07a', '#ffd24a', p * 2) : mix('#ffd24a', '#ff6a40', (p - 0.5) * 2);
  ctx.lineWidth = 8;
  ctx.strokeStyle = col;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.max(0.02, p) * Math.PI);
  ctx.stroke();
  ctx.lineCap = 'butt';
  text(ctx, 'POWER', cx, cy + 4, { size: 12, color: '#fff', align: 'center', weight: 'bold' });
  // where it will land
  const t = castTarget(p);
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = 'rgba(255,240,200,0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(t.x, t.y, 22, 6, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawToasts(ctx, game) {
  game.toasts.forEach((t, i) => {
    const a = Math.min(1, t.age * 6, (t.life - t.age) * 2);
    const y = 168 + i * 40 - Math.min(1, t.age * 4) * 8;
    ctx.globalAlpha = a;
    ctx.font = `bold 22px ${FONT.ui}`;
    const w = ctx.measureText(t.text).width + 36;
    roundRect(ctx, 640 - w / 2, y - 26, w, 36, 18);
    ctx.fillStyle = 'rgba(12,14,32,0.72)';
    ctx.fill();
    text(ctx, t.text, 640, y, { size: 22, color: t.color, align: 'center', weight: 'bold' });
    ctx.globalAlpha = 1;
  });
}

const HINTS = {
  idle: 'Hold the mouse button or Space to charge a cast',
  aim: 'Release to cast!',
  flight: '',
  wait: 'Watch the bobber... strike when it is tugged under',
  bite: 'CLICK or SPACE to hook it!',
  reel: '',
  leap: '',
  reelin: '',
};

function drawHint(ctx, game) {
  const s = HINTS[game.phase];
  if (!s) return;
  const strong = game.phase === 'bite';
  text(ctx, s, 640, 690, { size: strong ? 26 : 18, color: strong ? '#ffd23a' : 'rgba(255,255,255,0.8)', align: 'center', weight: strong ? 'bold' : 'normal' });
}

// ------------------------------------------------------------------ title and end screens

function drawTitle(ctx, game) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(6,8,24,0.55)');
  g.addColorStop(0.55, 'rgba(6,8,24,0.15)');
  g.addColorStop(1, 'rgba(6,8,24,0.6)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.shadowColor = 'rgba(255,170,70,0.9)';
  ctx.shadowBlur = 28;
  text(ctx, 'Lantern Bay', 640, 138, { size: 100, color: '#ffe2a8', align: 'center', font: FONT.title, weight: 'bold' });
  ctx.restore();
  text(ctx, 'a fishing day at dusk', 640, 182, { size: 24, color: '#f6c890', align: 'center', font: FONT.title, weight: 'italic' });

  panel(ctx, 150, 430, 980, 238, 0.74);
  // who swims in the bay tonight
  text(ctx, 'TONIGHT IN THE BAY', 640, 458, { size: 13, color: '#ffd89a', align: 'center', weight: 'bold' });
  const n = SPECIES.length;
  SPECIES.forEach((sp, i) => {
    const x = 640 + (i - (n - 1) / 2) * 136;
    drawFish(ctx, sp, x, 492, Math.min(58, sp.len), 0, game.clock + i);
    text(ctx, sp.name, x, 532, { size: 13, color: sp.golden ? '#ffd65a' : '#e8ecff', align: 'center' });
    text(ctx, `${Math.max(1, Math.round(sp.coins * 0.75))}+ coins`, x, 549, { size: 12, color: '#ffd65a', align: 'center' });
  });
  ctx.fillStyle = 'rgba(255,204,120,0.3)';
  ctx.fillRect(190, 566, 900, 1);
  text(ctx, 'Hold to charge a cast, release to throw, click when the bobber dips,', 640, 594, { size: 19, color: '#fff', align: 'center' });
  text(ctx, 'then hold to reel and keep the needle in the green.', 640, 619, { size: 19, color: '#fff', align: 'center' });
  const blink = 0.72 + 0.28 * Math.sin(game.clock * 3.2);
  text(ctx, 'Click or press Space to start', 640, 652, { size: 21, color: `rgba(255,214,110,${blink.toFixed(2)})`, align: 'center', weight: 'bold' });
  text(ctx, 'M mute   R restart', 640, 706, { size: 12, color: 'rgba(255,255,255,0.5)', align: 'center' });
}

function button(ctx, r, label, { hot = false, enabled = true, primary = false, size = 22 } = {}) {
  roundRect(ctx, r.x, r.y, r.w, r.h, 12);
  ctx.fillStyle = !enabled ? 'rgba(70,74,96,0.6)' : primary ? (hot ? '#ffcf5a' : '#f2b440') : hot ? 'rgba(120,130,190,0.6)' : 'rgba(70,80,130,0.6)';
  ctx.fill();
  ctx.strokeStyle = enabled ? 'rgba(255,230,170,0.8)' : 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 1, { size, color: !enabled ? '#9aa0b8' : primary ? '#2a1800' : '#fff', align: 'center', weight: 'bold', base: 'middle' });
}

const inside = (p, r) => p && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

function drawEnd(ctx, game, view) {
  const E = UI.end;
  ctx.fillStyle = 'rgba(4,6,18,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, E.panel.x, E.panel.y, E.panel.w, E.panel.h, 0.88);
  text(ctx, `Day ${game.day} is done`, E.panel.x + 30, E.panel.y + 52, { size: 38, color: '#ffe2a8', font: FONT.title, weight: 'bold' });
  text(ctx, 'The sun is down, the lanterns are lit, and the bucket is full.', E.panel.x + 34, E.panel.y + 82, { size: 16, color: '#bcc6e8' });

  // the full log in columns
  const L = E.log;
  text(ctx, "THE DAY'S CATCH", L.x, L.y - 14, { size: 14, color: '#ffd89a', weight: 'bold' });
  const perCol = Math.floor(L.h / L.row);
  const capacity = perCol * L.cols;
  const n = game.log.length;
  const shown = n > capacity ? game.log.slice(0, capacity - 1) : game.log;
  // One wide column while the day's catch fits in it, two narrower ones after that.
  const colW = n <= perCol ? L.w : L.w / L.cols;
  shown.forEach((f, i) => {
    const sp = SPECIES_BY_ID[f.id];
    const x = L.x + Math.floor(i / perCol) * colW;
    const y = L.y + (i % perCol) * L.row;
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(x, y, colW - 12, L.row);
    }
    drawFish(ctx, sp, x + 18, y + 12, 22, 0, 0);
    text(ctx, `${i + 1}.`, x + 56, y + 17, { size: 12, color: '#8890b0', align: 'right' });
    ctx.font = `13px ${FONT.ui}`;
    text(ctx, fit(ctx, sp.name, colW - 156), x + 62, y + 17, { size: 13, color: sp.golden ? '#ffd65a' : '#e8ecff' });
    text(ctx, `${f.cm}cm`, x + colW - 66, y + 17, { size: 12, color: '#9aa4c8', align: 'right' });
    text(ctx, `+${f.coins}`, x + colW - 16, y + 17, { size: 13, color: '#ffd65a', align: 'right', weight: 'bold' });
  });
  if (n > capacity) {
    const i = capacity - 1;
    text(ctx, `...and ${n - i} more`, L.x + Math.floor(i / perCol) * colW + 62, L.y + (i % perCol) * L.row + 17, { size: 13, color: '#9aa4c8' });
  }
  if (n === 0) text(ctx, 'Not a nibble today. Tomorrow, surely.', L.x, L.y + 20, { size: 15, color: '#9aa4c8' });

  // totals
  const best = game.log.reduce((b, f) => (!b || f.coins > b.coins ? f : b), null);
  const ty = 572;
  const stat = (x, w, label, value, color) => {
    roundRect(ctx, x, ty, w, 78, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    text(ctx, label, x + 14, ty + 24, { size: 12, color: '#bcc6e8' });
    text(ctx, value, x + 14, ty + 60, { size: 30, color, weight: 'bold' });
  };
  stat(100, 130, 'FISH CAUGHT', String(n), '#fff');
  stat(242, 170, 'DAY WAS WORTH', `${game.coinsToday}c`, '#ffd65a');
  stat(424, 236, 'PURSE TO SPEND', `${game.purse}c`, '#ffe9b0');
  if (best) text(ctx, `Best catch: ${best.name}, ${best.cm} cm (${best.coins}c)`, 100, 566 - 10, { size: 13, color: '#ffd89a' });

  // the tackle shop
  text(ctx, 'TACKLE SHOP', E.cards[0].x, E.cards[0].y - 14, { size: 14, color: '#ffd89a', weight: 'bold' });
  text(ctx, 'click or press 1 / 2 / 3', E.cards[0].x + E.cards[0].w, E.cards[0].y - 14, { size: 12, color: '#9aa4c8', align: 'right' });
  SHOP.forEach((item, i) => {
    const c = E.cards[i];
    const lvl = game.upgrades[item.key];
    const cost = nextCost(game, item.key);
    roundRect(ctx, c.x, c.y, c.w, c.h, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,204,120,0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();
    shopIcon(ctx, item.key, c.x + 44, c.y + c.h / 2, game.clock);
    text(ctx, `${i + 1}. ${item.name}`, c.x + 88, c.y + 34, { size: 19, color: '#fff', weight: 'bold' });
    text(ctx, item.blurb, c.x + 88, c.y + 60, { size: 14, color: '#bcc6e8' });
    for (let k = 0; k < SHOP_MAX; k++) {
      ctx.fillStyle = k < lvl ? '#ffd65a' : 'rgba(255,255,255,0.18)';
      roundRect(ctx, c.x + 88 + k * 34, c.y + 80, 28, 10, 5);
      ctx.fill();
    }
    text(ctx, `level ${lvl}/${SHOP_MAX}`, c.x + 196, c.y + 90, { size: 12, color: '#9aa4c8' });
    const b = { x: c.x + E.buy.dx, y: c.y + E.buy.dy, w: E.buy.w, h: E.buy.h };
    const can = cost !== null && game.purse >= cost;
    button(ctx, b, cost === null ? 'MAXED' : `Buy ${cost}c`, { hot: inside(view.mouse, b), enabled: can, primary: can, size: 18 });
  });

  button(ctx, E.next, `Start Day ${game.day + 1}  >`, { hot: inside(view.mouse, E.next), primary: true, size: 24 });
  button(ctx, E.restart, 'New game', { hot: inside(view.mouse, E.restart), size: 17 });
  text(ctx, 'or press Enter', E.next.x + E.next.w / 2, E.next.y + E.next.h + 18, { size: 12, color: '#9aa4c8', align: 'center' });
}

function shopIcon(ctx, key, x, y, clock) {
  ctx.save();
  ctx.translate(x, y);
  if (key === 'lure') {
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
    g.addColorStop(0, 'rgba(200,230,255,0.9)');
    g.addColorStop(1, 'rgba(120,160,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-26, -26, 52, 52);
    ctx.fillStyle = '#dfe9ff';
    ctx.beginPath();
    ctx.ellipse(0, -2, 8, 14, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c0c8d8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(4, 16, 6, 0, Math.PI);
    ctx.stroke();
  } else if (key === 'line') {
    ctx.strokeStyle = '#d8e4ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    for (let r = 6; r < 18; r += 3) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#5ad86e';
    ctx.fillRect(-20, 22, 40, 5);
  } else {
    const flick = 0.85 + 0.15 * Math.sin(clock * 8);
    const g = ctx.createRadialGradient(0, 2, 2, 0, 2, 30);
    g.addColorStop(0, `rgba(255,210,120,${flick})`);
    g.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-30, -28, 60, 60);
    ctx.fillStyle = '#3a2418';
    ctx.fillRect(-10, -16, 20, 5);
    ctx.fillRect(-9, 15, 18, 5);
    ctx.fillStyle = '#ffe08a';
    ctx.fillRect(-8, -11, 16, 26);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ the frame

/**
 * Draws one frame of the game. `view` carries what render needs from outside the game state:
 * { mouse: {x, y} | null, muted: boolean }.
 */
export function render(ctx, game, view = { mouse: null, muted: false }) {
  const d = game.mode === 'title' ? 0.12 : game.mode === 'end' ? 1 : dayProgress(game);
  const clock = game.clock;
  const glow = game.mode === 'title' ? 0.7 : lanternLevel(game);

  drawSky(ctx, d, clock);
  drawWater(ctx, d, clock, glow);
  for (const s of game.shadows) drawShadow(ctx, s, clock);
  drawRipples(ctx, game);
  drawPier(ctx, d, clock, glow);
  drawAngler(ctx, game, d);

  if (game.mode === 'title') {
    drawTitle(ctx, game);
    return;
  }

  // the line and whatever is on the end of it
  const tip = rodTip(game);
  const lineColor = 'rgba(235,235,220,0.75)';
  if (game.phase === 'reel' && game.hooked) {
    const mouth = drawHooked(ctx, game, d);
    const h = game.hooked;
    const strained = h.strain > 0.5;
    drawLine(ctx, tip, mouth, (1 - h.tension) * 70, strained ? `rgba(255,${Math.round(200 - h.strain * 140)},${Math.round(180 - h.strain * 140)},0.95)` : lineColor);
  } else if (game.phase === 'leap' && game.leap) {
    const mouth = drawLeap(ctx, game);
    drawLine(ctx, tip, mouth, 10, lineColor);
  } else if (game.bobber) {
    const b = game.bobber;
    drawLine(ctx, tip, { x: b.x, y: b.y - 10 + (b.dip || 0) }, game.phase === 'flight' ? 10 : 34, lineColor);
    drawBobber(ctx, b, clock);
    if (game.phase === 'bite') drawExclaim(ctx, b.x, b.y - 46, clock);
  }

  if (game.phase === 'aim') drawPowerArc(ctx, game);

  // night slowly settles over everything
  const night = smooth(0.55, 1, d) * 0.22;
  if (night > 0) {
    ctx.fillStyle = `rgba(4,6,30,${night.toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }

  if (game.mode === 'end') {
    drawEnd(ctx, game, view);
    return;
  }
  drawHud(ctx, game, view);
  drawLog(ctx, game);
  if (game.mode === 'play') {
    if (game.phase === 'reel' && game.hooked) drawMeter(ctx, game);
    drawHint(ctx, game);
    drawToasts(ctx, game);
  }
}
