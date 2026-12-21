'use strict';

/* Shared constants, math helpers, a tiny 5x7 bitmap font. */

const TILE_SIZE = 16;
const VIEW_W = 400;
const VIEW_H = 240;
const STEP = 1 / 60;

const clamp = (value, min, max) => (value < min ? min : value > max ? max : value);
const lerp = (a, b, t) => a + (b - a) * t;
const signOf = (value) => (value < 0 ? -1 : value > 0 ? 1 : 0);
const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function approach(value, target, amount) {
  if (value < target) return Math.min(value + amount, target);
  if (value > target) return Math.max(value - amount, target);
  return target;
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FONT_GLYPHS = {
  A: '01110/10001/10001/11111/10001/10001/10001',
  B: '11110/10001/10001/11110/10001/10001/11110',
  C: '01111/10000/10000/10000/10000/10000/01111',
  D: '11110/10001/10001/10001/10001/10001/11110',
  E: '11111/10000/10000/11110/10000/10000/11111',
  F: '11111/10000/10000/11110/10000/10000/10000',
  G: '01111/10000/10000/10111/10001/10001/01111',
  H: '10001/10001/10001/11111/10001/10001/10001',
  I: '11111/00100/00100/00100/00100/00100/11111',
  J: '00111/00010/00010/00010/10010/10010/01100',
  K: '10001/10010/10100/11000/10100/10010/10001',
  L: '10000/10000/10000/10000/10000/10000/11111',
  M: '10001/11011/10101/10101/10001/10001/10001',
  N: '10001/11001/10101/10011/10001/10001/10001',
  O: '01110/10001/10001/10001/10001/10001/01110',
  P: '11110/10001/10001/11110/10000/10000/10000',
  Q: '01110/10001/10001/10001/10101/10010/01101',
  R: '11110/10001/10001/11110/10100/10010/10001',
  S: '01111/10000/10000/01110/00001/00001/11110',
  T: '11111/00100/00100/00100/00100/00100/00100',
  U: '10001/10001/10001/10001/10001/10001/01110',
  V: '10001/10001/10001/10001/10001/01010/00100',
  W: '10001/10001/10001/10101/10101/11011/10001',
  X: '10001/10001/01010/00100/01010/10001/10001',
  Y: '10001/10001/01010/00100/00100/00100/00100',
  Z: '11111/00001/00010/00100/01000/10000/11111',
  0: '01110/10011/10101/10101/10101/11001/01110',
  1: '00100/01100/00100/00100/00100/00100/01110',
  2: '01110/10001/00001/00010/00100/01000/11111',
  3: '11111/00010/00100/00010/00001/10001/01110',
  4: '00010/00110/01010/10010/11111/00010/00010',
  5: '11111/10000/11110/00001/00001/10001/01110',
  6: '00110/01000/10000/11110/10001/10001/01110',
  7: '11111/00001/00010/00100/01000/01000/01000',
  8: '01110/10001/10001/01110/10001/10001/01110',
  9: '01110/10001/10001/01111/00001/00010/01100',
  ' ': '00000/00000/00000/00000/00000/00000/00000',
  '-': '00000/00000/00000/11111/00000/00000/00000',
  '+': '00000/00100/00100/11111/00100/00100/00000',
  '!': '00100/00100/00100/00100/00100/00000/00100',
  '?': '01110/10001/00001/00010/00100/00000/00100',
  '.': '00000/00000/00000/00000/00000/00110/00110',
  ',': '00000/00000/00000/00000/00110/00110/00100',
  ':': '00000/00110/00110/00000/00110/00110/00000',
  "'": '00100/00100/00000/00000/00000/00000/00000',
  '/': '00001/00010/00010/00100/01000/01000/10000',
  '(': '00010/00100/01000/01000/01000/00100/00010',
  ')': '01000/00100/00010/00010/00010/00100/01000',
  '*': '00000/10101/01110/11111/01110/10101/00000',
  '=': '00000/00000/11111/00000/11111/00000/00000',
  '<': '00010/00100/01000/10000/01000/00100/00010',
  '>': '01000/00100/00010/00001/00010/00100/01000',
  '&': '01100/10010/10100/01000/10101/10010/01101',
};

const FONT_W = 5;
const FONT_H = 7;
const FONT_GAP = 1;

function drawGlyph(ctx, glyph, x, y, scale, color) {
  const rows = FONT_GLYPHS[glyph];
  if (!rows) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let ry = 0; ry < FONT_H; ry++) {
    const row = rows.split('/')[ry];
    for (let rx = 0; rx < FONT_W; rx++) {
      if (row[rx] === '1') ctx.rect(x + rx * scale, y + ry * scale, scale, scale);
    }
  }
  ctx.fill();
}

function measureText(text, scale = 1) {
  const chars = String(text).length;
  return chars * (FONT_W + FONT_GAP) * scale - FONT_GAP * scale;
}

function drawText(ctx, text, x, y, options = {}) {
  const scale = options.scale || 1;
  const color = options.color || '#ffffff';
  const shadow = options.shadow === undefined ? 'rgba(0,0,0,0.55)' : options.shadow;
  const upper = String(text).toUpperCase();
  if (options.align === 'center') x -= measureText(upper, scale) / 2;
  else if (options.align === 'right') x -= measureText(upper, scale);
  if (shadow) {
    for (const [dx, dy] of [[scale, 0], [0, scale], [scale, scale]]) {
      let cx = x + dx;
      for (const glyph of upper) {
        if (glyph !== ' ') drawGlyph(ctx, glyph, cx, y + dy, scale, shadow);
        cx += (FONT_W + FONT_GAP) * scale;
      }
    }
  }
  let cx = x;
  for (const glyph of upper) {
    if (glyph !== ' ') drawGlyph(ctx, glyph, cx, y, scale, color);
    cx += (FONT_W + FONT_GAP) * scale;
  }
}

function padNumber(value, length) {
  return String(Math.max(0, Math.floor(value))).padStart(length, '0');
}
