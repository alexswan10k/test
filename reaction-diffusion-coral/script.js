'use strict';

/*
 * Gray-Scott reaction-diffusion, painted on a modest typed-array grid and
 * scaled up to fill the stage canvas.
 *
 *   dA/dt = Du * lap(A) - A*B*B + F * (1 - A)
 *   dB/dt = Dv * lap(B) + A*B*B - (F + k) * B
 */
const PRESETS = {
  coral:   { label: 'Coral',   F: 0.0545, k: 0.0620, seed: 'blobs',   count: 70, rMin: 3, rMax: 5 },
  spots:   { label: 'Spots',   F: 0.0300, k: 0.0620, seed: 'blobs',   count: 40, rMin: 3, rMax: 5 },
  stripes: { label: 'Stripes', F: 0.0260, k: 0.0540, seed: 'lattice', spacing: 26, rMin: 4, rMax: 4 },
  waves:   { label: 'Waves',   F: 0.0140, k: 0.0480, seed: 'blobs',   count: 24, rMin: 3, rMax: 5 },
  maze:    { label: 'Maze',    F: 0.0290, k: 0.0570, seed: 'blobs',   count: 60, rMin: 3, rMax: 5 }
};

const DU = 1.0;
const DV = 0.5;
const DT = 1.0;
const STEPS_PER_FRAME = 3;
const GRID_TARGET = 30000;

const wrap = document.getElementById('stageWrap');
const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const playBtn = document.getElementById('playBtn');
const resetBtn = document.getElementById('resetBtn');
const paramF = document.getElementById('paramF');
const paramK = document.getElementById('paramK');
const stepCountEl = document.getElementById('stepCount');
const presetBtns = Array.prototype.slice.call(document.querySelectorAll('[data-preset]'));

let W = 0;
let H = 0;
let gridW = 0;
let gridH = 0;
let u = null;
let v = null;
let uNext = null;
let vNext = null;
let currentKey = 'coral';
let playing = true;
let steps = 0;
let frame = 0;

const off = document.createElement('canvas');
const offCtx = off.getContext('2d');
let img = null;

function buildPalette() {
  const stops = [
    [0.00, 7, 24, 38],
    [0.22, 10, 62, 92],
    [0.42, 14, 130, 130],
    [0.62, 36, 190, 160],
    [0.80, 255, 138, 76],
    [0.92, 255, 196, 110],
    [1.00, 255, 244, 200]
  ];
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s = 0;
    while (s < stops.length - 2 && t > stops[s + 1][0]) s++;
    const a = stops[s];
    const b = stops[s + 1];
    const span = b[0] - a[0] || 1;
    const f = Math.min(1, Math.max(0, (t - a[0]) / span));
    lut[i * 3] = a[1] + (b[1] - a[1]) * f;
    lut[i * 3 + 1] = a[2] + (b[2] - a[2]) * f;
    lut[i * 3 + 2] = a[3] + (b[3] - a[3]) * f;
  }
  return lut;
}
const palette = buildPalette();

function computeGrid() {
  const rect = wrap.getBoundingClientRect();
  const aspect = Math.max(0.3, Math.min(3.2, rect.width / Math.max(1, rect.height)));
  let w = Math.round(Math.sqrt(GRID_TARGET * aspect));
  w = Math.max(120, Math.min(260, w));
  let h = Math.round(w / aspect);
  h = Math.max(90, Math.min(260, h));
  return { w: w, h: h };
}

function allocateFresh() {
  const n = W * H;
  u = new Float32Array(n).fill(1);
  v = new Float32Array(n);
  uNext = new Float32Array(n);
  vNext = new Float32Array(n);
  gridW = W;
  gridH = H;
  off.width = W;
  off.height = H;
  img = offCtx.createImageData(W, H);
}

/* Re-fit the grid to the stage's aspect ratio, carrying the current
 * chemicals across with nearest-neighbour resampling so a resize never
 * blanks or breaks the pattern. */
function syncGridToViewport() {
  const next = computeGrid();
  if (next.w === W && next.h === H && u) return;
  const oldU = u;
  const oldV = v;
  const oldW = gridW;
  const oldH = gridH;
  W = next.w;
  H = next.h;
  if (!oldU || !oldV || !oldW || !oldH) {
    allocateFresh();
    return;
  }
  const n = W * H;
  const nu = new Float32Array(n);
  const nv = new Float32Array(n);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(oldH - 1, Math.floor((y + 0.5) * oldH / H));
    const srcRow = sy * oldW;
    const dstRow = y * W;
    for (let x = 0; x < W; x++) {
      const sx = Math.min(oldW - 1, Math.floor((x + 0.5) * oldW / W));
      nu[dstRow + x] = oldU[srcRow + sx];
      nv[dstRow + x] = oldV[srcRow + sx];
    }
  }
  u = nu;
  v = nv;
  uNext = new Float32Array(n);
  vNext = new Float32Array(n);
  gridW = W;
  gridH = H;
  off.width = W;
  off.height = H;
  img = offCtx.createImageData(W, H);
}

function seedBlob(cx, cy, r) {
  const r2 = r * r;
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y > r2) continue;
      const xx = (cx + x + W) % W;
      const yy = (cy + y + H) % H;
      const i = yy * W + xx;
      v[i] = 0.5;
      u[i] = 0.25;
    }
  }
}

function seed(key) {
  const preset = PRESETS[key];
  u.fill(1);
  v.fill(0);
  steps = 0;
  if (preset.seed === 'lattice') {
    const step = preset.spacing;
    const ox = Math.floor(Math.random() * 10);
    const oy = Math.floor(Math.random() * 10);
    for (let gy = 12 + oy; gy < H; gy += step) {
      for (let gx = 12 + ox; gx < W; gx += step) {
        seedBlob(gx, gy, preset.rMin);
      }
    }
  } else {
    for (let i = 0; i < preset.count; i++) {
      const cx = Math.floor(Math.random() * W);
      const cy = Math.floor(Math.random() * H);
      const r = preset.rMin + Math.floor(Math.random() * (preset.rMax - preset.rMin + 1));
      seedBlob(cx, cy, r);
    }
  }
}

function stepSimulation() {
  const F = PRESETS[currentKey].F;
  const k = PRESETS[currentKey].k;
  const kill = F + k;
  for (let y = 0; y < H; y++) {
    const ym = y === 0 ? H - 1 : y - 1;
    const yp = y === H - 1 ? 0 : y + 1;
    const row = y * W;
    const rowM = ym * W;
    const rowP = yp * W;
    for (let x = 0; x < W; x++) {
      const xm = x === 0 ? W - 1 : x - 1;
      const xp = x === W - 1 ? 0 : x + 1;
      const i = row + x;
      const lapU = -u[i]
        + 0.2 * (u[row + xm] + u[row + xp] + u[rowM + x] + u[rowP + x])
        + 0.05 * (u[rowM + xm] + u[rowM + xp] + u[rowP + xm] + u[rowP + xp]);
      const lapV = -v[i]
        + 0.2 * (v[row + xm] + v[row + xp] + v[rowM + x] + v[rowP + x])
        + 0.05 * (v[rowM + xm] + v[rowM + xp] + v[rowP + xm] + v[rowP + xp]);
      const uvv = u[i] * v[i] * v[i];
      const a = u[i] + (DU * lapU - uvv + F * (1 - u[i])) * DT;
      const b = v[i] + (DV * lapV + uvv - kill * v[i]) * DT;
      uNext[i] = a < 0 ? 0 : a > 1 ? 1 : a;
      vNext[i] = b < 0 ? 0 : b > 1 ? 1 : b;
    }
  }
  let tmp = u; u = uNext; uNext = tmp;
  tmp = v; v = vNext; vNext = tmp;
  steps++;
}

function render() {
  if (!img || !canvas.width || !canvas.height) return;
  const data = img.data;
  const n = W * H;
  for (let i = 0; i < n; i++) {
    let t = v[i] * 2.3;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const pi = ((t * 255) | 0) * 3;
    const di = i * 4;
    data[di] = palette[pi];
    data[di + 1] = palette[pi + 1];
    data[di + 2] = palette[pi + 2];
    data[di + 3] = 255;
  }
  offCtx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
}

function resizeCanvas() {
  const rect = wrap.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return;
  syncGridToViewport();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  render();
}

function coverage() {
  let c = 0;
  for (let i = 0; i < v.length; i++) if (v[i] > 0.1) c++;
  return v.length ? c / v.length : 0;
}

function updatePlayBtn() {
  playBtn.textContent = playing ? '⏸ Pause' : '▶ Play';
  playBtn.setAttribute('aria-label', playing ? 'Pause simulation' : 'Play simulation');
}

function setPreset(key) {
  if (!PRESETS[key]) return;
  currentKey = key;
  presetBtns.forEach(function (btn) {
    btn.setAttribute('aria-pressed', btn.getAttribute('data-preset') === key ? 'true' : 'false');
  });
  paramF.textContent = PRESETS[key].F.toFixed(4);
  paramK.textContent = PRESETS[key].k.toFixed(4);
  seed(key);
  stepCountEl.textContent = '0';
  playing = true;
  updatePlayBtn();
  render();
}

function paintAt(gx, gy) {
  const r = Math.max(4, Math.round(W * 0.032));
  const r2 = r * r;
  const x0 = Math.max(0, Math.floor(gx - r));
  const x1 = Math.min(W - 1, Math.ceil(gx + r));
  const y0 = Math.max(0, Math.floor(gy - r));
  const y1 = Math.min(H - 1, Math.ceil(gy + r));
  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx - gx;
      const dy = yy - gy;
      if (dx * dx + dy * dy > r2) continue;
      const i = yy * W + xx;
      v[i] = 0.5;
      u[i] = 0.25;
    }
  }
}

let painting = false;
let lastGX = 0;
let lastGY = 0;

function pointerGrid(e) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  return {
    x: (e.clientX - rect.left) / rect.width * W,
    y: (e.clientY - rect.top) / rect.height * H
  };
}

function beginPaint(p) {
  painting = true;
  lastGX = p.x;
  lastGY = p.y;
  paintAt(p.x, p.y);
}
function movePaint(p) {
  if (!painting) return;
  const dx = p.x - lastGX;
  const dy = p.y - lastGY;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const n = Math.max(1, Math.ceil(dist / 2));
  for (let i = 1; i <= n; i++) {
    paintAt(lastGX + dx * i / n, lastGY + dy * i / n);
  }
  lastGX = p.x;
  lastGY = p.y;
}
function endPaint() {
  painting = false;
}
if (typeof window.PointerEvent !== 'undefined') {
  canvas.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = pointerGrid(e);
    if (!p) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* capture is best-effort */ }
    beginPaint(p);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!painting) return;
    const p = pointerGrid(e);
    if (!p) return;
    movePaint(p);
    e.preventDefault();
  });
  canvas.addEventListener('pointerup', endPaint);
  canvas.addEventListener('pointercancel', endPaint);
  canvas.addEventListener('lostpointercapture', endPaint);
} else {
  /* iOS < 13 / old Safari: no Pointer Events — use touch + mouse. */
  canvas.addEventListener('touchstart', function (e) {
    e.preventDefault();
    const t = e.touches[0];
    const p = pointerGrid({ clientX: t.clientX, clientY: t.clientY });
    if (p) beginPaint(p);
  }, false);
  canvas.addEventListener('touchmove', function (e) {
    e.preventDefault();
    if (!painting || !e.touches.length) return;
    const t = e.touches[0];
    const p = pointerGrid({ clientX: t.clientX, clientY: t.clientY });
    if (p) movePaint(p);
  }, false);
  canvas.addEventListener('touchend', endPaint, false);
  canvas.addEventListener('touchcancel', endPaint, false);
  canvas.addEventListener('mousedown', function (e) {
    if (e.button !== 0) return;
    const p = pointerGrid(e);
    if (p) beginPaint(p);
  });
  canvas.addEventListener('mousemove', function (e) {
    if (!painting) return;
    const p = pointerGrid(e);
    if (p) movePaint(p);
  });
  canvas.addEventListener('mouseup', endPaint);
  canvas.addEventListener('mouseleave', endPaint);
}

presetBtns.forEach(function (btn) {
  btn.addEventListener('click', function () {
    setPreset(btn.getAttribute('data-preset'));
  });
});

playBtn.addEventListener('click', function () {
  playing = !playing;
  updatePlayBtn();
});

resetBtn.addEventListener('click', function () {
  seed(currentKey);
  stepCountEl.textContent = '0';
  render();
});

function loop() {
  if (playing) {
    for (let s = 0; s < STEPS_PER_FRAME; s++) stepSimulation();
  }
  render();
  frame++;
  if (frame % 10 === 0) stepCountEl.textContent = String(steps);
  requestAnimationFrame(loop);
}

window.addEventListener('resize', resizeCanvas);
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(resizeCanvas).observe(wrap);
}
resizeCanvas();
setPreset('coral');
updatePlayBtn();
requestAnimationFrame(loop);

window.__rdDemo = {
  getState: function () {
    return {
      preset: currentKey,
      F: PRESETS[currentKey].F,
      k: PRESETS[currentKey].k,
      playing: playing,
      steps: steps,
      width: W,
      height: H,
      coverage: coverage()
    };
  },
  presets: PRESETS
};
