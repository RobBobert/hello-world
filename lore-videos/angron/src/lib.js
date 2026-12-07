// Shared drawing helpers: math, text, sticker-style characters, backgrounds, particles.
'use strict';
const W = 1080, H = 1920;
const OUT = '#5ab9ec';      // light-blue sticker outline (reference style)
const INK = '#1b1520';      // inner line colour
const CAP_GREY = '#ddd5c6', CAP_RED = '#d9352a', CAP_GOLD = '#ecc45c';

// ---------- math ----------
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const inv = (a, b, v) => clamp((v - a) / (b - a));
const E = {
  lin: k => k,
  inQ: k => k * k, outQ: k => 1 - (1 - k) * (1 - k),
  inC: k => k * k * k, outC: k => 1 - Math.pow(1 - k, 3),
  outQuart: k => 1 - Math.pow(1 - k, 4), outQuint: k => 1 - Math.pow(1 - k, 5),
  io: k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2,
  ioC: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
  back: k => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); },
  elastic: k => k === 0 || k === 1 ? k : Math.pow(2, -10 * k) * Math.sin((k * 10 - .75) * (2 * Math.PI / 3)) + 1,
};
// animate value from a to b between t0..t1 with easing
const anim = (t, t0, t1, a, b, ease = E.io) => lerp(a, b, ease(inv(t0, t1, t)));
const D2R = Math.PI / 180;
function rng(seed) { // mulberry32
  let s = seed >>> 0;
  return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const noise1 = (x, seed = 0) => { // smooth value noise
  const i = Math.floor(x), f = x - i, h = n => { const s = Math.sin((n + seed * 101.7) * 127.1) * 43758.5453; return s - Math.floor(s); };
  const u = f * f * (3 - 2 * f); return lerp(h(i), h(i + 1), u);
};

// keyframed channel: keys = [[time, value, easeInto?], ...] sorted by time
function kf(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1, e = E.io] = keys[i];
    if (t <= t1) { const [t0, v0] = keys[i - 1]; return lerp(v0, v1, e(inv(t0, t1, t))); }
  }
  return keys[keys.length - 1][1];
}
// keyframed pose: keys = [[time, {field: number | [numbers]}, ease?], ...]; a field left out of a key carries over from the key before
function kfo(t, keys) {
  let prev = keys[0][1];
  if (t <= keys[0][0]) return prev;
  for (let i = 1; i < keys.length; i++) {
    const [t1, o1, e = E.io] = keys[i], cur = { ...prev, ...o1 };
    if (t <= t1) {
      const k = e(inv(keys[i - 1][0], t1, t)), r = {};
      for (const f in cur) { const a = prev[f] ?? cur[f], b = cur[f]; r[f] = Array.isArray(b) ? b.map((v, j) => lerp(a[j], v, k)) : lerp(a, b, k); }
      return r;
    }
    prev = cur;
  }
  return prev;
}
// hit-stop: animation freezes for d seconds at each hit, then catches up over `cu` seconds (stays in sync)
function hitStop(t, stops, cu = .22) {
  let lost = 0;
  for (const [h, d] of stops) {
    if (t < h) continue;
    if (t < h + d) lost += t - h;
    else if (t < h + d + cu) lost += d * (1 - (t - h - d) / cu);
  }
  return t - lost;
}

// ---------- timeline ----------
let TL = null; const CL = {};
function initTimeline(tl) { TL = tl; for (const c of tl.clips) CL[c.id] = c; }
const ct = id => CL[id].t, ce = id => CL[id].end;
function wt(id, word) { // time a word starts inside a clip (falls back to clip start)
  const c = CL[id]; const k = word.toLowerCase();
  for (const w of c.words) if (w.w.toLowerCase().replace(/[^a-z']/g, '').startsWith(k)) return w.t;
  return c.t;
}

// ---------- canvas helpers ----------
let ctx = null;
let NOW = 0, FACE_I = 0; // current frame time and a per-frame face counter (for desynced blinks)
function setCtx(c) { ctx = c; }
function save() { ctx.save(); } function restore() { ctx.restore(); }
function rect(x, y, w, h, fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
function vgrad(y0, y1, stops) { const g = ctx.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; }
function rgrad(x, y, r0, r1, stops) { const g = ctx.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; }
function circle(x, y, r, fill, stroke, lw) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); } }
function poly(pts, fill, stroke, lw) { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.lineJoin = 'round'; ctx.stroke(); } }
function line(x1, y1, x2, y2, color, lw, cap = 'round') { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = cap; ctx.stroke(); }
function alpha(a, fn) { if (a <= 0.001) return; ctx.save(); ctx.globalAlpha *= clamp(a); fn(); ctx.restore(); }
function withT(x, y, s, rot, fn, sy) { ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.scale(s, sy === undefined ? s : sy); fn(); ctx.restore(); }
function vignette(strength = .55) {
  ctx.fillStyle = rgrad(W / 2, H * .47, H * .28, H * .78, [[0, 'rgba(0,0,0,0)'], [1, `rgba(0,0,0,${strength})`]]);
  ctx.fillRect(0, 0, W, H);
}
function flash(a, color = '#fff') { if (a > 0.001) alpha(a, () => rect(0, 0, W, H, color)); }

// ---------- text ----------
function wrapLines(text, maxW) {
  const words = text.split(' '); const lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}
// Big condensed caption with dark outline + drop shadow (reference look). Returns height used.
function capText(text, x, y, size, color, opts = {}) {
  const { a = 1, sc = 1, maxW = 930, font = 'Oswald', weight = 700, lh = 1.08, align = 'center', outline = true } = opts;
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`; ctx.textAlign = align; ctx.textBaseline = 'top';
  const lines = wrapLines(text, maxW / sc);
  const totalH = lines.length * size * lh;
  if (a > 0.001) {
    ctx.globalAlpha *= clamp(a);
    ctx.translate(x, y + totalH / 2); ctx.scale(sc, sc); ctx.translate(-x, -(y + totalH / 2));
    lines.forEach((ln, i) => {
      const yy = y + i * size * lh;
      ctx.lineJoin = 'round';
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(ln, x + size * .03, yy + size * .085);
      if (outline) { ctx.strokeStyle = '#140d0b'; ctx.lineWidth = size * .13; ctx.strokeText(ln, x, yy); }
      ctx.fillStyle = color; ctx.fillText(ln, x, yy);
    });
  }
  ctx.restore();
  return totalH;
}
// caption laid out word by word (same look as capText): each word pops in at its time; the word being spoken is lit
function capWords(words, x, y, size, color, t, o = {}) {
  const { out = 1, maxW = 930, lh = 1.08, hi = null } = o;
  ctx.save(); ctx.font = `700 ${size}px Oswald`; ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
  const sp = ctx.measureText(' ').width, rows = [[]]; let rw = 0;
  for (const wd of words) {
    const w = ctx.measureText(wd.w).width, row = rows[rows.length - 1];
    if (row.length && rw + sp + w > maxW) { rows.push([]); rw = 0; }
    rows[rows.length - 1].push({ ...wd, width: w }); rw += (rows[rows.length - 1].length > 1 ? sp : 0) + w;
  }
  rows.forEach((row, ri) => {
    const tw = row.reduce((a, w) => a + w.width, 0) + sp * (row.length - 1), yy = y + ri * size * lh;
    let cx = x - tw / 2;
    for (const wd of row) {
      const k = inv(wd.t, wd.t + .12, t);
      if (k > 0 && out > 0) {
        const act = t >= wd.t && t < wd.next, sc = lerp(1.35, 1, E.back(k)) * (act ? 1.07 : 1), wx = cx + wd.width / 2, wy = yy + size / 2;
        ctx.save(); ctx.globalAlpha *= clamp(k) * out; ctx.translate(wx, wy); ctx.scale(sc, sc); ctx.translate(-wx, -wy);
        ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(wd.w, cx + size * .03, yy + size * .085);
        ctx.strokeStyle = '#140d0b'; ctx.lineWidth = size * .13; ctx.strokeText(wd.w, cx, yy);
        ctx.fillStyle = act && hi ? hi : color; ctx.fillText(wd.w, cx, yy);
        ctx.restore();
      }
      cx += wd.width + sp;
    }
  });
  ctx.restore();
  return rows.length * size * lh;
}
function serifText(text, x, y, size, color, a = 1, weight = 700, spacing = 0) {
  alpha(a, () => {
    ctx.font = `${weight} ${size}px Cinzel`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (spacing) ctx.letterSpacing = spacing + 'px';
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillText(text, x + 2, y + 4);
    ctx.fillStyle = color; ctx.fillText(text, x, y);
    ctx.letterSpacing = '0px';
  });
}

// ---------- sticker figures ----------
// A Fig is a display list drawn in two passes: a fat light-blue silhouette, then fills with ink lines.
class Fig {
  constructor() { this.items = []; }
  add(o) { this.items.push(o); return this; }
  c(x, y, r, fill, o = {}) { return this.add({ k: 'c', x, y, r, fill, ...o }); }
  e(x, y, rx, ry, fill, o = {}) { return this.add({ k: 'e', x, y, rx, ry, fill, ...o }); }
  rr(x, y, w, h, r, fill, o = {}) { return this.add({ k: 'r', x, y, w, h, r, fill, ...o }); }
  p(pts, fill, o = {}) { return this.add({ k: 'p', pts, fill, ...o }); }
  limb(x1, y1, x2, y2, w, fill, o = {}) { return this.add({ k: 'l', x1, y1, x2, y2, w, fill, ...o }); }
  limbs(pts, w, fill, o = {}) { return this.add({ k: 'pl', pts, w, fill, ...o }); } // jointed limb drawn as one stroke, so the joint has no seam
  path(fn, fill, o = {}) { return this.add({ k: 'f', fn, fill, ...o }); }
  d(x1, y1, x2, y2, color = INK, w = 3) { return this.add({ k: 'd', x1, y1, x2, y2, color, w, noOut: true }); }
  dpath(fn, color = INK, w = 3) { return this.add({ k: 'dp', fn, color, w, noOut: true }); }
  glow(fn) { return this.add({ k: 'g', fn, noOut: true }); }
}
function limbPath(it) { ctx.beginPath(); if (it.k === 'l') { ctx.moveTo(it.x1, it.y1); ctx.lineTo(it.x2, it.y2); } else it.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); }
function figPath(it) {
  ctx.beginPath();
  if (it.k === 'c') ctx.arc(it.x, it.y, it.r, 0, Math.PI * 2);
  else if (it.k === 'e') ctx.ellipse(it.x, it.y, it.rx, it.ry, it.rot || 0, 0, Math.PI * 2);
  else if (it.k === 'r') { if (it.rot) { ctx.save(); ctx.translate(it.x + it.w / 2, it.y + it.h / 2); ctx.rotate(it.rot); ctx.roundRect(-it.w / 2, -it.h / 2, it.w, it.h, it.r); ctx.restore(); } else ctx.roundRect(it.x, it.y, it.w, it.h, it.r); }
  else if (it.k === 'p') { it.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); }
  else if (it.k === 'f') it.fn(ctx);
}
function drawFig(fig, x, y, s, o = {}) {
  if (o.breathe === false || !fig.geo) return _drawFig(fig, x, y, s, o);
  const b = Math.sin(NOW * (2 * Math.PI / 3.4) + x * .013 + s * 3);
  ctx.save(); ctx.translate(x, y); ctx.scale(1 - .006 * b, 1 + .016 * b); ctx.translate(-x, -y);
  _drawFig(fig, x, y, s, o); ctx.restore();
}
function _drawFig(fig, x, y, s, o = {}) {
  const { flip = false, rot = 0, outline = OUT, a = 1, tint = null } = o;
  const ow = (o.owPx ?? 5.6 * Math.pow(s, .6)) / s, ink = (o.inkPx ?? 2.9 * Math.pow(s, .6)) / s;
  if (a <= 0.001) return;
  if (LIGHT && LIGHT.cast) castShadow(fig, x, y, s, o);
  ctx.save(); ctx.globalAlpha *= a;
  ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.scale(flip ? -s : s, s);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // pass 1: silhouette
  if (outline) {
    ctx.strokeStyle = outline; ctx.fillStyle = outline;
    for (const it of fig.items) {
      if (it.noOut) continue;
      if (it.k === 'l' || it.k === 'pl') { ctx.lineWidth = it.w + ink * 2 + ow * 2; limbPath(it); ctx.stroke(); continue; }
      ctx.lineWidth = ink + ow * 2; figPath(it); ctx.fill(); ctx.stroke();
    }
  }
  // pass 2: fills + ink
  for (const it of fig.items) {
    if (it.k === 'l' || it.k === 'pl') {
      limbPath(it);
      ctx.strokeStyle = INK; ctx.lineWidth = it.w + ink * 2; ctx.stroke();
      ctx.strokeStyle = it.fill; ctx.lineWidth = it.w; ctx.stroke(); continue;
    }
    if (it.k === 'd') { line(it.x1, it.y1, it.x2, it.y2, it.color, it.w); continue; }
    if (it.k === 'dp') { ctx.beginPath(); it.fn(ctx); ctx.strokeStyle = it.color; ctx.lineWidth = it.w; ctx.stroke(); continue; }
    if (it.k === 'g') { ctx.save(); it.fn(ctx); ctx.restore(); continue; }
    figPath(it);
    if (it.fill) { ctx.fillStyle = it.fill; ctx.fill(); }
    if (!it.noInk) { ctx.strokeStyle = it.inkColor || INK; ctx.lineWidth = it.inkW || ink; ctx.stroke(); }
  }
  if (tint) { // flat colour wash over the figure (used for silhouettes / dying figures)
    ctx.globalCompositeOperation = 'source-atop';
  }
  ctx.restore();
  if (LIGHT) litPass(fig, x, y, s, o);
}
// ---------- dynamic lighting ----------
// A scene sets LIGHT each frame; every figure drawn with drawFig then gets a soft shadow band on the side away from
// the light and a rim of light on the side facing it (silhouette minus a shifted copy of itself), plus an optional
// colour wash. LIGHT = { x, y, col: 'r,g,b' (light), shade: 'r,g,b' (shadow tint), k: shadow, rim, d: band px at s=1,
//   wash: [rgb, k], minS, pool: { r, a, dark } (scene-level glow + falloff, drawn after the scene) }
let LIGHT = null, _litC = null, _litS = null;
function setLight(L) { LIGHT = L; }
const _shrink = {};
let _litB = null;
function litCanvases() {
  if (!_litC) { _litC = document.createElement('canvas'); _litC.width = W; _litC.height = H; }
  if (!_litB) { _litB = document.createElement('canvas'); _litB.width = W; _litB.height = H; }
  if (!_litS) { _litS = document.createElement('canvas'); _litS.width = Math.ceil(W / 3) + 2; _litS.height = Math.ceil(H / 3) + 2; _shrink[3] = _litS; }
}
function shrinkCanvas(q) { litCanvases(); if (!_shrink[q]) { const c = document.createElement('canvas'); c.width = Math.ceil(W / q) + 2; c.height = Math.ceil(H / q) + 2; _shrink[q] = c; } return _shrink[q]; }
// device-space box around a figure drawn by drawSil(fig, 0, 0, s, {rot}) under matrix M, snapped to multiples of q
function figBox(fig, M, s, rot, pad, q = 1, tight = false) { // tight: body only (no weapons or Nails)
  const g = fig.geo, hw = (tight ? Math.max(g.bw / 2 + g.armLen + 24, g.hr + 30) : g.hr * 2 + g.armLen + 90) * s, top = (tight ? g.headY - g.hr - 40 : g.headY - g.hr * 1.8 - 80) * s, bot = (tight ? 14 : 40) * s;
  const cr = Math.cos(rot || 0), sr = Math.sin(rot || 0);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [lx, ly] of [[-hw, top], [hw, top], [-hw, bot], [hw, bot]]) {
    const px = lx * cr - ly * sr, py = lx * sr + ly * cr, X = M.a * px + M.c * py + M.e, Y = M.b * px + M.d * py + M.f;
    x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y);
  }
  x0 = Math.max(0, Math.floor((x0 - pad) / q) * q); y0 = Math.max(0, Math.floor((y0 - pad) / q) * q);
  x1 = Math.min(Math.floor(W / q) * q, Math.ceil((x1 + pad) / q) * q); y1 = Math.min(Math.floor(H / q) * q, Math.ceil((y1 + pad) / q) * q);
  return x1 - x0 < 2 || y1 - y0 < 2 ? null : [x0, y0, x1 - x0, y1 - y0];
}
// a figure's silhouette, drawn opaque offscreen, softened (shrink + stretch) and laid down at alpha a; place(c) positions it.
// Works only inside the figure's box, so it stays cheap.
function softSil(fig, s, col, a, o, place, op = 'source-over', q = 3) {
  if (a <= .01 || !fig.geo) return; litCanvases();
  const main = ctx, c2 = _litC.getContext('2d'), m = main.getTransform();
  c2.setTransform(m); place(c2); const M = c2.getTransform();
  const box = figBox(fig, M, s, o.rot, 3 * q + 6, q); if (!box) return; const [x0, y0, bw, bh] = box;
  c2.setTransform(1, 0, 0, 1, 0, 0); c2.globalCompositeOperation = 'source-over'; c2.globalAlpha = 1; c2.clearRect(x0, y0, bw, bh);
  c2.setTransform(M); ctx = c2; drawSil(fig, 0, 0, s, col, { flip: o.flip, rot: o.rot, a: 1, noAcc: o.noAcc }); ctx = main;
  const sc = shrinkCanvas(q), c3 = sc.getContext('2d'); c3.globalCompositeOperation = 'copy'; c3.imageSmoothingEnabled = true; c3.imageSmoothingQuality = 'medium';
  c3.drawImage(_litC, x0, y0, bw, bh, x0 / q, y0 / q, bw / q, bh / q);
  const ga = main.globalAlpha; main.save(); main.setTransform(1, 0, 0, 1, 0, 0); main.globalAlpha = clamp(a) * ga; main.globalCompositeOperation = op; main.imageSmoothingEnabled = true;
  main.drawImage(sc, x0 / q, y0 / q, bw / q, bh / q, x0, y0, bw, bh); main.restore();
}
// shadow cast on the ground away from the light. LIGHT.cast = { a, flat (>0 falls behind the figure, <0 toward camera), len, gy (ground for airborne figures) }
function castShadow(fig, x, y, s, o = {}) {
  const L = LIGHT, C = L && L.cast; if (!C || o.lit === false || o.cast === false || s < (L.minS ?? .8) || !fig.geo || Math.abs(o.rot || 0) > .35) return;
  const gy = C.gy != null && y < C.gy - 4 ? C.gy : y, air = gy - y;
  const a = (o.a ?? 1) * (C.a ?? .35) * clamp(1 - air / 600); if (a <= .02) return;
  const h = Math.max(160, Math.abs(gy - L.y)), skew = clamp((x - L.x) / h, -2, 2) * (C.len ?? 1), flat = C.flat ?? -.28;
  softSil(fig, s, C.col || '#0a0614', a, o, c => { c.translate(x, gy); c.transform(1, 0, -skew, flat, 0, 0); });
}
// Shading: the figure's body silhouette (no Nails, weapons or chains, which would carve holes) is rasterised once;
// each band is that raster minus a shifted copy of itself, so a figure costs one silhouette draw however many bands it has.
function litPass(fig, x, y, s, o = {}) {
  const L = LIGHT; if (!L || o.lit === false || s < (L.minS ?? .8) || !fig.geo) return;
  const a = (o.a ?? 1); if (a <= .02) return;
  litCanvases();
  const main = ctx, c2 = _litC.getContext('2d'), cb = _litB.getContext('2d'), m = main.getTransform(), g = fig.geo;
  let dx = L.x - x, dy = L.y - (y + (g.bodyTop + g.bh * .2) * s); const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
  const M0 = new DOMMatrix([m.a, m.b, m.c, m.d, m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
  const box = figBox(fig, M0, s, o.rot, 14, 3, true); if (!box) return; const [x0, y0, bw, bh] = box;
  cb.setTransform(1, 0, 0, 1, 0, 0); cb.globalCompositeOperation = 'source-over'; cb.globalAlpha = 1; cb.clearRect(x0, y0, bw, bh);
  cb.setTransform(m); ctx = cb; drawSil(fig, x, y, s, '#000', { flip: o.flip, rot: o.rot, a: 1, noAcc: true }); ctx = main;
  const sc = Math.hypot(m.a, m.b), dev = (ox, oy) => [m.a * ox + m.c * oy, m.b * ox + m.d * oy];
  const band = (off, col, op, k, soft, dotsK = 0) => {
    if (k <= .01 && dotsK <= .01) return;
    c2.setTransform(1, 0, 0, 1, 0, 0); c2.globalAlpha = 1; c2.globalCompositeOperation = 'source-over'; c2.clearRect(x0, y0, bw, bh);
    c2.drawImage(_litB, x0, y0, bw, bh, x0, y0, bw, bh);
    if (off) { const [ox, oy] = dev(off[0], off[1]); c2.globalCompositeOperation = 'destination-out'; c2.drawImage(_litB, x0, y0, bw, bh, x0 + ox, y0 + oy, bw, bh); }
    c2.globalCompositeOperation = 'source-in'; c2.fillStyle = `rgb(${col})`; c2.fillRect(x0, y0, bw, bh);
    main.save(); main.setTransform(1, 0, 0, 1, 0, 0); main.globalCompositeOperation = op;
    if (k > .01) {
      main.globalAlpha = clamp(k);
      if (soft) { // soften cheaply: shrink the mask and stretch it back with bilinear filtering (canvas blur filters are slow here)
        const c3 = _litS.getContext('2d'); c3.globalCompositeOperation = 'copy'; c3.imageSmoothingEnabled = true;
        c3.drawImage(_litC, x0, y0, bw, bh, x0 / 3, y0 / 3, bw / 3, bh / 3);
        main.imageSmoothingEnabled = true; main.drawImage(_litS, x0 / 3, y0 / 3, bw / 3, bh / 3, x0, y0, bw, bh);
      } else main.drawImage(_litC, x0, y0, bw, bh, x0, y0, bw, bh);
    }
    if (dotsK > .01) { // halftone dots inside the same mask
      texLib(); TEX.halftone.pat.setTransform(new DOMMatrix()); c2.globalCompositeOperation = 'source-in'; c2.fillStyle = TEX.halftone.pat; c2.fillRect(x0, y0, bw, bh);
      main.globalCompositeOperation = 'multiply'; main.globalAlpha = clamp(dotsK); main.drawImage(_litC, x0, y0, bw, bh, x0, y0, bw, bh);
    }
    main.restore();
  };
  const d = (L.d ?? 18) * 1.45 * s;
  if (L.wash) band(null, L.wash[0], L.wash[2] || 'multiply', L.wash[1] * a, false);
  band([dx * d, dy * d], L.shade || '40,30,70', 'multiply', (L.k ?? .5) * 1.12 * a, true, L.dots === 0 ? 0 : (L.dots ?? .22) * a);
  band([-dx * d * .3, -dy * d * .3], L.col, 'screen', (L.rim ?? .5) * 1.25 * a, false);
  const R2 = L.rim2; if (R2 && R2.k > .02) {
    let ex = R2.x - x, ey = R2.y - (y + (g.bodyTop + g.bh * .2) * s); const l2 = Math.hypot(ex, ey);
    if (l2 > 160) { ex /= l2; ey /= l2; band([-ex * d * .45, -ey * d * .45], R2.col, 'screen', R2.k * a * clamp(1.4 - l2 / 900), true); }
  }
}
function silGlow(fig, x, y, s, col, a, grow = .1, o = {}, op = 'lighter', q = 8) {
  if (a <= .01 || !fig.geo) return; const h = (fig.geo.hr - fig.geo.headY) * s;
  softSil(fig, s * (1 + grow), col, a, o, c => c.translate(x, y + h * grow * .45), op, q);
}
// scene-level light: a glow around the source and a falloff into darkness away from it
function lightPool(L) {
  const P = L && L.pool; if (!P) return;
  ctx.save();
  if (P.dark) { ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = rgrad(L.x, L.y, P.r * .25, P.r * 1.7, [[0, '#ffffff'], [.4, '#ffffff'], [1, `rgb(${P.dark})`]]); ctx.fillRect(-300, -300, W + 600, H + 600); }
  if (P.a) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = rgrad(L.x, L.y, 0, P.r, [[0, `rgba(${L.col},${P.a})`], [1, `rgba(${L.col},0)`]]); ctx.fillRect(-300, -300, W + 600, H + 600); }
  ctx.restore();
}
// drifting fog: soft blobs along a horizontal band, wrapping around the frame
function fogBand(y, h, t, col, a, speed = 20, seed = 1, n = 7) {
  if (a <= 0) return; const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const w = 380 + r() * 420, x = ((i / n) * (W + 800) + t * speed * (.6 + r() * .8) + r() * 300) % (W + 800) - 400, yy = y + (r() - .5) * h * .6 + Math.sin(t * .5 + i) * 10;
    ctx.save(); ctx.translate(x, yy); ctx.scale(1, h / w);
    ctx.fillStyle = rgrad(0, 0, 0, w / 2, [[0, `rgba(${col},${a * (.6 + .4 * r())})`], [1, `rgba(${col},0)`]]);
    ctx.beginPath(); ctx.arc(0, 0, w / 2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
}
// dust motes hanging in a light shaft (inside the polygon given), twinkling and drifting
function motes(pts, t, n, seed, a = 1, col = '255,240,210') {
  if (a <= 0) return; const r = rng(seed);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  ctx.save(); ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.clip();
  for (let i = 0; i < n; i++) {
    const x = x0 + ((r() * (x1 - x0) + Math.sin(t * .7 + i) * 30 + t * 8) % (x1 - x0)), y = y0 + ((r() * (y1 - y0) - t * (10 + r() * 20)) % (y1 - y0) + (y1 - y0)) % (y1 - y0);
    circle(x, y, 2 + r() * 3.5, `rgba(${col},${a * (.35 + .5 * Math.abs(Math.sin(t * (1 + r() * 2) + i)))})`);
  }
  ctx.restore();
}
// ---------- textures (generated once, deterministic) ----------
const TEX = {};
function makeTex(name, w, h, seed, paint) {
  if (TEX[name]) return TEX[name];
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); paint(x, rng(seed), w, h);
  TEX[name] = { c, pat: ctx.createPattern(c, 'repeat') }; return TEX[name];
}
function _pixels(x, w, h, fn) { const id = x.createImageData(w, h), d = id.data; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = fn(i, j), k = (j * w + i) * 4; d[k] = v[0]; d[k + 1] = v[1]; d[k + 2] = v[2]; d[k + 3] = v[3]; } x.putImageData(id, 0, 0); }
function texLib() {
  makeTex('grain', 256, 256, 71, (x, r, w, h) => _pixels(x, w, h, () => { const v = 128 + ((r() + r() + r()) / 3 - .5) * 190; return [v, v, v, 255]; }));
  makeTex('paper', 512, 512, 72, (x, r, w, h) => {
    // soft mottling (a few big faint blobs) plus fibres
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { const cx = r() * w, cy = r() * h, rr = 30 + r() * 90; x.fillStyle = rgradOn(x, cx, cy, rr, `rgba(${200 + r() * 30},${190 + r() * 30},${170 + r() * 30},.18)`); x.fillRect(cx - rr, cy - rr, rr * 2, rr * 2); }
    for (let i = 0; i < 900; i++) { const cx = r() * w, cy = r() * h, a = r() * Math.PI, l = 4 + r() * 16; x.strokeStyle = `rgba(150,130,110,${.05 + r() * .12})`; x.lineWidth = .6 + r(); x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l); x.stroke(); }
  });
  makeTex('sand', 256, 256, 73, (x, r, w, h) => { for (let i = 0; i < 1400; i++) { const d = r() < .6; x.fillStyle = d ? `rgba(70,35,15,${.12 + r() * .25})` : `rgba(255,236,200,${.12 + r() * .25})`; x.beginPath(); x.arc(r() * w, r() * h, .8 + r() * (r() < .05 ? 4 : 1.8), 0, 7); x.fill(); } });
  makeTex('stone', 256, 256, 74, (x, r, w, h) => {
    for (let i = 0; i < 60; i++) { const cx = r() * w, cy = r() * h, rr = 10 + r() * 40; x.fillStyle = rgradOn(x, cx, cy, rr, r() < .5 ? 'rgba(40,20,10,.16)' : 'rgba(255,230,200,.1)'); x.fillRect(cx - rr, cy - rr, rr * 2, rr * 2); }
    for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(40,20,10,${.1 + r() * .2})`; x.fillRect(r() * w, r() * h, 1.5, 1.5); }
    for (let i = 0; i < 6; i++) { let px = r() * w, py = r() * h; x.strokeStyle = 'rgba(40,20,10,.25)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 5; k++) { px += (r() - .5) * 30; py += r() * 14; x.lineTo(px, py); } x.stroke(); }
  });
  makeTex('snow', 256, 256, 75, (x, r, w, h) => { for (let i = 0; i < 700; i++) { x.fillStyle = r() < .7 ? `rgba(90,105,150,${.08 + r() * .14})` : `rgba(255,255,255,${.3 + r() * .5})`; x.beginPath(); x.arc(r() * w, r() * h, .7 + r() * 1.8, 0, 7); x.fill(); } });
  makeTex('metal', 256, 256, 76, (x, r, w, h) => {
    for (let i = 0; i < 260; i++) { const y = r() * h; x.strokeStyle = r() < .5 ? `rgba(255,255,255,${.02 + r() * .05})` : `rgba(0,0,0,${.04 + r() * .08})`; x.lineWidth = .6 + r() * 1.2; x.beginPath(); x.moveTo(r() * w - 60, y); x.lineTo(r() * w + 60, y); x.stroke(); }
    x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, h - 2);
    for (const [cx, cy] of [[12, 12], [w - 12, 12], [12, h - 12], [w - 12, h - 12]]) { x.fillStyle = 'rgba(0,0,0,.4)'; x.beginPath(); x.arc(cx + 1, cy + 1, 4, 0, 7); x.fill(); x.fillStyle = 'rgba(200,215,235,.35)'; x.beginPath(); x.arc(cx, cy, 3.5, 0, 7); x.fill(); }
  });
  makeTex('halftone', 10, 10, 77, (x) => { x.fillStyle = '#000'; x.beginPath(); x.arc(5, 5, 2.6, 0, 7); x.fill(); });
}
function rgradOn(x, cx, cy, r, col) { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); return g; }
// fill an area (or the current path when w is null) with a texture pattern
function texFill(name, x, y, w, h, a = 1, op = 'source-over', scale = 1) {
  texLib(); const T = TEX[name]; if (!T || a <= 0) return;
  ctx.save(); ctx.globalAlpha *= a; ctx.globalCompositeOperation = op;
  if (scale !== 1) T.pat.setTransform(new DOMMatrix().scale(scale)); else T.pat.setTransform(new DOMMatrix());
  ctx.fillStyle = T.pat; if (w == null) ctx.fill(); else ctx.fillRect(x, y, w, h);
  ctx.restore();
}
// bloom: shrink the frame, raise it to the 8th power so only the bright parts survive, then lay two soft levels back with screen
function bloom(a = .35) {
  const q = 8, sc = shrinkCanvas(q), c = sc.getContext('2d'), w = W / q, h = H / q;
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.imageSmoothingEnabled = true;
  c.globalCompositeOperation = 'copy'; c.drawImage(ctx.canvas, 0, 0, W, H, 0, 0, w, h);
  c.globalCompositeOperation = 'multiply'; for (let i = 0; i < 3; i++) c.drawImage(sc, 0, 0, w, h, 0, 0, w, h); // x^8: only real highlights (gold, fire, beams, glowing eyes) bloom
  c.restore();
  const q2 = 24, s2 = shrinkCanvas(q2), c2 = s2.getContext('2d');
  c2.globalCompositeOperation = 'copy'; c2.imageSmoothingEnabled = true; c2.drawImage(sc, 0, 0, w, h, 0, 0, W / q2, H / q2);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'screen'; ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = a; ctx.drawImage(sc, 0, 0, w, h, 0, 0, W, H);
  ctx.globalAlpha = a * .9; ctx.drawImage(s2, 0, 0, W / q2, H / q2, 0, 0, W, H);
  ctx.restore();
}
// final grade: a touch more contrast and saturation, warm mids
function grade(o = {}) {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = `contrast(${o.contrast ?? 1.06}) saturate(${o.sat ?? 1.08})`; ctx.globalCompositeOperation = 'copy'; ctx.drawImage(ctx.canvas, 0, 0);
  ctx.filter = 'none'; ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = o.tint || 'rgba(255,170,110,.10)'; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
// whole-frame finish: paper texture and animated film grain (screen space)
function filmFinish(t, o = {}) {
  texLib(); const fi = Math.floor(Math.round(t * 30) / 2); // grain changes every other frame (12-15 fps grain reads as film and halves the bitrate cost)
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = o.paper ?? .4; TEX.paper.pat.setTransform(new DOMMatrix()); ctx.fillStyle = TEX.paper.pat; ctx.fillRect(0, 0, W, H);
  const r = rng(fi * 7 + 3); TEX.grain.pat.setTransform(new DOMMatrix().translate(Math.floor(r() * 512), Math.floor(r() * 512)).scale(2));
  ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = o.grain ?? .085; ctx.fillStyle = TEX.grain.pat; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
// squash & stretch around the feet
function drawFigSS(fig, x, y, s, sx, sy, o = {}) {
  ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy); drawFig(fig, 0, 0, s, o); ctx.restore();
}
// world position of a shoulder and the screen angle of that arm (for trails and contact points)
function armWorld(fig, x, y, s, side, a, o = {}) {
  const g = fig.geo, fl = o.flip ? -1 : 1, r = o.rot || 0, sy = o.sy || 1;
  const lx = side * g.sx * s * fl, ly = g.sy * s * sy;
  const sxw = x + lx * Math.cos(r) - ly * Math.sin(r), syw = y + lx * Math.sin(r) + ly * Math.cos(r);
  const th = Math.atan2(Math.cos(a * D2R), Math.sin(a * D2R) * fl) + r;
  return { x: sxw, y: syw, th };
}
function handWorld(fig, x, y, s, side, o = {}) {
  const g = fig.geo, fl = o.flip ? -1 : 1, r = o.rot || 0, sy = o.sy || 1, [hx, hy] = side < 0 ? g.handL : g.handR, fa = (side < 0 ? g.faL : g.faR) * D2R;
  const lx = hx * s * fl, ly = hy * s * sy;
  return { x: x + lx * Math.cos(r) - ly * Math.sin(r), y: y + lx * Math.sin(r) + ly * Math.cos(r), th: Math.atan2(Math.cos(fa), Math.sin(fa) * fl) + r };
}
// smear: quads between consecutive samples of a weapon (inner = hand, outer = tip), newest first; fades toward the oldest
function smearRibbon(samp, rgb = '255,236,220', a = .6) {
  ctx.save(); ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < samp.length - 1; i++) {
    const [h0x, h0y, t0x, t0y] = samp[i], [h1x, h1y, t1x, t1y] = samp[i + 1], k = 1 - i / (samp.length - 1);
    ctx.beginPath(); ctx.moveTo(h0x, h0y); ctx.lineTo(t0x, t0y); ctx.lineTo(t1x, t1y); ctx.lineTo(h1x, h1y); ctx.closePath();
    const g = ctx.createLinearGradient(h0x, h0y, t0x, t0y); g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(.6, `rgba(${rgb},${a * k * .5})`); g.addColorStop(1, `rgba(${rgb},${a * k})`);
    ctx.fillStyle = g; ctx.fill();
  }
  // bright leading edge along the tip path
  ctx.beginPath(); ctx.moveTo(samp[0][2], samp[0][3]); for (let i = 1; i < samp.length; i++) ctx.lineTo(samp[i][2], samp[i][3]);
  ctx.strokeStyle = `rgba(255,255,255,${a * .8})`; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();
  ctx.restore();
}
// translucent fan swept by a weapon between two screen angles (brightest at the leading edge)
function swingTrail(cx, cy, r0, r1, th0, th1, rgb = '255,236,220', a = .55) {
  if (Math.abs(th1 - th0) < .05 || a <= 0) return;
  const n = 12;
  for (let i = 0; i < n; i++) {
    const t0 = lerp(th0, th1, i / n), t1 = lerp(th0, th1, (i + 1) / n), k = (i + 1) / n;
    ctx.beginPath(); ctx.arc(cx, cy, r1, t0, t1, th1 < th0); ctx.arc(cx, cy, r0 + (r1 - r0) * .35 * (1 - k), t1, t0, th1 >= th0); ctx.closePath();
    ctx.fillStyle = `rgba(${rgb},${a * k * k})`; ctx.fill();
  }
  ctx.beginPath(); ctx.arc(cx, cy, r1, lerp(th0, th1, .5), th1, th1 < th0); ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 5; ctx.stroke();
}
// streaks behind a fast-moving body (dir = direction of travel)
function speedLines(x, y, dir, h, k, seed, n = 9, col = '255,245,230') {
  if (k <= 0) return;
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const yy = y - r() * h, len = 120 + r() * 260, off = 40 + r() * 80;
    line(x - dir * off, yy, x - dir * (off + len * k), yy, `rgba(${col},${.55 * k})`, 3 + r() * 5);
  }
}
// dust kicked up by a skid: puffs emitted at the feet between te0..te1 (xAt gives x at a time)
function skidDust(t, te0, te1, xAt, gy, seed) {
  if (t < te0) return;
  const r = rng(seed);
  for (let te = te0; te <= Math.min(t, te1); te += .045) {
    const age = t - te; if (age > .8) continue;
    const q = age / .8, x = xAt(te) + (r() - .5) * 30;
    circle(x + (r() - .2) * 60 * q, gy - 10 - q * 70 - r() * 20, 18 + q * 55, `rgba(235,205,170,${.5 * (1 - q)})`);
  }
  const x0 = xAt(te0), x1 = xAt(Math.min(t, te1));
  alpha(1 - inv(te1 + .6, te1 + 2, t), () => { line(x0, gy + 4, x1, gy + 4, 'rgba(90,45,25,.45)', 9); line(x0, gy + 14, x1, gy + 14, 'rgba(90,45,25,.3)', 5); });
}
// silhouette-only draw (single colour) for crowds and far figures
function drawSil(fig, x, y, s, color, o = {}) {
  const { flip = false, a = 1, rot = 0 } = o;
  if (a <= 0.001) return;
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.scale(flip ? -s : s, s);
  ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const it of fig.items) {
    if (it.noOut || (o.noAcc && it.acc)) continue;
    if (it.k === 'l' || it.k === 'pl') { ctx.lineWidth = it.w + 4; limbPath(it); ctx.stroke(); continue; }
    ctx.lineWidth = 4; figPath(it); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

// items added inside fn are accessories: kept out of the shading masks (they would carve holes in the shadow bands)
function accItems(f, fn) { const i0 = f.items.length; fn(); for (let i = i0; i < f.items.length; i++) f.items[i].acc = true; }
// ----- humanoid builder -----
// Feet at (0,0). Angles in degrees: 0 = arm hanging down, 90 = pointing to +x, 180 = straight up, -90 = pointing to -x.
function humanoid(o) {
  const f = new Fig();
  const hr = o.headR || 58, bw = o.bodyW || 78, bh = o.bodyH || 86, legL0 = o.legL || 50;
  // crouch lowers everything above the hips; the legs keep their length and fold at the knee to make up the difference
  const boneL = legL0 - 20, drop = clamp(o.crouch || 0, -.2, 1) * boneL * .62 + (o.hipY || 0), legL = legL0 - drop;
  const skin = o.skin || '#f0dcc6';
  const bodyTop = -legL - bh, headY = bodyTop - hr * (o.neck || .62);
  const sx = bw / 2 - 7, sy = bodyTop + (o.shoulderDrop || 16);
  const armLen = o.armLen || 60, armW = o.armW || 20, handR = o.handR || 12.5;
  const geo = { hr, bw, bh, legL, legL0, drop, bodyTop, headY, sx, sy, armLen };
  // arm: upper arm at angle a; with a bend the forearm turns by -side*bend at the elbow (bend 0 = the old straight arm)
  const armEnd = (side, a, bend = 0) => {
    const ang = a * D2R, ua = armLen * (bend ? .54 : .5), fa = a - side * bend;
    const ex = side * sx + Math.sin(ang) * ua, ey = sy + Math.cos(ang) * ua, fl = armLen * (bend ? .5 : .5);
    return [ex + Math.sin(fa * D2R) * fl, ey + Math.cos(fa * D2R) * fl, ex, ey, fa];
  };
  const bendOf = side => o['bend' + (side > 0 ? 'R' : 'L')] || 0;
  const fistOf = side => { const v = o['fist' + (side > 0 ? 'R' : 'L')] ?? o.fist; return !!v && !o['item' + (side > 0 ? 'R' : 'L')]; };
  { const r = armEnd(1, o.aR ?? 10, bendOf(1)), l = armEnd(-1, o.aL ?? -10, bendOf(-1));
    geo.handR = [r[0], r[1]]; geo.handL = [l[0], l[1]]; geo.elbowR = [r[2], r[3]]; geo.elbowL = [l[2], l[3]]; geo.faR = r[4]; geo.faL = l[4]; }
  if (o.back) o.back(f, geo);
  // legs
  const spread = o.legSpread ?? 14, lc = o.legColor || '#5b4636', fc = o.footColor || '#e9e1d4';
  const step = o.step || 0; // walk cycle -1..1
  const lyL = -legL + 4, footW = o.footW || 30, stance = o.stance ?? 1;
  // two-bone legs: hip fixed under the body, ankle placed (stance, step, foot offsets, lift), knee solved.
  // The knee folds outward by default (a front-on squat); kneeL/kneeR = +1/-1 point it at +x/-x instead.
  for (const side of [-1, 1]) {
    const k = side > 0 ? 'R' : 'L', fo = o['foot' + k] || [0, 0];
    const hx = side * spread, hy = lyL;
    const ax = side * spread * stance + side * step * 10 + fo[0], lift = Math.max(0, -side * step) * 6 + (fo[1] || 0);
    const ay = -16 - lift, dx = ax - hx, dy = ay - hy, d = Math.hypot(dx, dy);
    const kd = o['knee' + k] ?? side;
    if (d < boneL - .5) { // fold: knee sits off the hip-ankle line by the triangle's height
      const dd = Math.max(d, boneL * .28), h = Math.sqrt(Math.max(0, boneL * boneL / 4 - dd * dd / 4));
      let nx = -dy / d, ny = dx / d; if (nx * kd < 0) { nx = -nx; ny = -ny; }
      const kx = hx + dx / 2 + nx * h, ky = hy + dy / 2 + ny * h;
      f.limbs([[hx, hy], [kx, ky], [ax, ay]], o.legW || 22, lc);
      geo['knee' + k] = [kx, ky];
    } else { f.limb(hx, hy, ax, ay, o.legW || 22, lc); geo['knee' + k] = [(hx + ax) / 2, (hy + ay) / 2]; }
    geo['ankle' + k] = [ax, ay];
    f.rr(ax - footW / 2 + side * 3, ay - 6, footW, 22, 9, fc);
  }
  // far arm (drawn behind body) when requested
  const drawArm = (side, a, behind) => {
    const bend = bendOf(side), [hx, hy, ex, ey, fa] = armEnd(side, a, bend);
    const item = o['item' + (side > 0 ? 'R' : 'L')];
    if (item && item.under) accItems(f, () => item.fn(f, hx, hy, fa, geo));
    if (Math.abs(bend) > .5) f.limbs([[side * sx, sy], [ex, ey], [hx, hy]], armW, o.armColor || skin);
    else f.limb(side * sx, sy, hx, hy, armW, o.armColor || skin);
    if (o.cuffs) f.rr(hx - 13 + Math.sin(fa * D2R) * -8, hy - 12 + Math.cos(fa * D2R) * -8, 26, 12, 4, o.cuffs);
    const hc = o.handColor || skin;
    if (fistOf(side)) { // fist: knuckle creases across the end of the hand, thumb wrapped on the inner side
      const ux = Math.sin(fa * D2R), uy = Math.cos(fa * D2R), px = -uy, py = ux, r = handR * 1.08;
      f.c(hx + ux * 2, hy + uy * 2, r, hc);
      for (const k of [-.5, 0, .5]) f.d(hx + ux * r * .25 + px * k * r, hy + uy * r * .25 + py * k * r, hx + ux * r * .8 + px * k * r * .9, hy + uy * r * .8 + py * k * r * .9, INK, 2.4);
      f.e(hx - px * side * r * .55 - ux * r * .1, hy - py * side * r * .55 - uy * r * .1, r * .42, r * .3, hc, { rot: Math.atan2(uy, ux), inkW: 2.4 });
    } else f.c(hx, hy, handR, hc);
    if (item && !item.under) accItems(f, () => item.fn(f, hx, hy, fa, geo));
  };
  if (o.armBehind === 'L') drawArm(-1, o.aL ?? -10, true);
  if (o.armBehind === 'R') drawArm(1, o.aR ?? 10, true);
  // body
  f.rr(-bw / 2, bodyTop, bw, bh + 6, o.bodyR ?? 16, o.bodyColor || '#cdb894');
  if (o.torso) o.torso(f, geo);
  if (o.armBehind !== 'L') drawArm(-1, o.aL ?? -10);
  if (o.armBehind !== 'R') drawArm(1, o.aR ?? 10);
  if (o.shoulders) o.shoulders(f, geo);
  // head
  if (o.hairBack) o.hairBack(f, geo);
  if (o.helmet) { o.helmet(f, geo); }
  else {
    f.c(0, headY, hr, skin);
    if (o.skinDetail) o.skinDetail(f, geo);
    face(f, 0, headY, hr, o);
    if (o.hairFront) o.hairFront(f, geo);
  }
  if (o.headTop) accItems(f, () => o.headTop(f, geo));
  if (o.front) o.front(f, geo);
  f.geo = geo;
  return f;
}
function face(f, x, y, r, o) {
  const ex = r * .36, ey = y + r * .06 + (o.eyeY || 0), er = r * (o.eyeR || .23);
  const mood = o.mood || 'calm';
  const eyeCol = o.eyeColor || '#f3c22e';
  const lookX = (o.look || 0) * er * .35, lookY = (o.lookY || 0) * er * .3;
  if (o.blush) { f.e(x - ex - 4, y + r * .42, er * .8, er * .45, 'rgba(240,120,110,.45)', { noOut: true, noInk: true }); f.e(x + ex + 4, y + r * .42, er * .8, er * .45, 'rgba(240,120,110,.45)', { noOut: true, noInk: true }); }
  const bph = ((FACE_I++ * .6180339) % 1) * 3.7, blink = !o.redEyes && o.blink !== false && (mood === 'calm' || mood === 'angry' || mood === 'worried' || mood === 'sad' || mood === 'smug') && ((NOW + bph) % 3.7) < .1;
  if (mood === 'closed' || mood === 'pain' || blink) {
    f.dpath(c => { c.moveTo(x - ex - er * .8, y + r * .06); c.quadraticCurveTo(x - ex, y + r * (mood === 'pain' ? -.06 : .16), x - ex + er * .8, y + r * .06); }, INK, 4);
    f.dpath(c => { c.moveTo(x + ex - er * .8, y + r * .06); c.quadraticCurveTo(x + ex, y + r * (mood === 'pain' ? -.06 : .16), x + ex + er * .8, y + r * .06); }, INK, 4);
  } else {
    for (const s of [-1, 1]) {
      f.c(x + s * ex, ey, er, eyeCol, { noOut: true, inkW: 3 });
      if (o.redEyes) f.glow(c => { c.shadowColor = '#ff2a1a'; c.shadowBlur = 26; c.fillStyle = '#ff3b24'; c.beginPath(); c.arc(x + s * ex, ey, er * .95, 0, Math.PI * 2); c.fill(); });
      else if (o.eyeGlow) f.glow(c => { c.shadowColor = o.eyeGlow; c.shadowBlur = 22; c.fillStyle = o.eyeGlow; c.beginPath(); c.arc(x + s * ex, ey, er * .9, 0, Math.PI * 2); c.fill(); });
      f.c(x + s * ex + lookX, ey + lookY, er * (o.pupil || .5), o.redEyes ? '#5a0a06' : '#2b1a10', { noOut: true, noInk: true });
      f.c(x + s * ex + lookX - er * .2, ey + lookY - er * .22, er * .16, '#fff', { noOut: true, noInk: true });
    }
    const lid = o.lid ?? (mood === 'rage' ? .3 : mood === 'angry' ? .14 : 0);
    if (lid > .02) for (const s of [-1, 1]) {
      const cx = x + s * ex, bkk = Math.max(0, o.brow ?? (mood === 'angry' || mood === 'rage' ? 1 : 0)), tilt = er * .45 * bkk;
      const yo = ey - er + 2 * er * lid - tilt, yi = ey - er + 2 * er * lid + tilt; // outer, inner edge of the lid
      const xo = cx + s * (er + 2), xi = cx - s * (er + 2);
      f.p([[xo, ey - er - 5], [xi, ey - er - 5], [xi, yi], [xo, yo]], o.skin || '#f0dcc6', { noOut: true, noInk: true });
      f.d(xo - s * 3, yo + 1, xi + s * 3, yi + 1, INK, 3.4);
    }
  }
  const by = y - r * .2 + (o.browY || 0) * r;
  // brow: +1 knitted down (anger), -1 lifted at the middle (grief, fear), anything between; browShake trembles it
  const bk = o.brow ?? (mood === 'angry' || mood === 'rage' || mood === 'pain' ? 1 : mood === 'sad' || mood === 'worried' ? -1 : 0);
  if (mood !== 'smug' && Math.abs(bk) > .04) {
    const a = Math.abs(bk), up = bk > 0, w = up ? lerp(4, 5.5, a) : lerp(4, 4.5, a);
    for (const sd of [-1, 1]) {
      const sh = o.browShake ? (noise1(NOW * 31 + sd * 7, 77) - .5) * r * .05 * o.browShake : 0;
      const ox = x + sd * (ex + er * (up ? 1 : .8)), ix = x + sd * ex * (up ? .25 : .3);
      const oy = by + sh + (up ? -r * .08 * a : r * .04 * a), iy = by + sh + (up ? r * .07 * a : -r * .07 * a) + (o.knit || 0) * r * .04;
      f.d(ox, oy, ix, iy, INK, w);
    }
  } else if (mood === 'smug') {
    f.d(x - ex - er * .7, by + r * .02, x - ex * .3, by + r * .02, INK, 4);
    f.d(x + ex + er * .7, by - r * .04, x + ex * .3, by + r * .02, INK, 4);
    for (const s of [-1, 1]) f.rr(x + s * ex - er - 1, ey - er - 1, er * 2 + 2, er * 1.05, 2, o.skin || '#f0dcc6', { noOut: true, noInk: true });
    f.d(x - ex - er, ey, x - ex + er, ey, INK, 3.5); f.d(x + ex - er, ey, x + ex + er, ey, INK, 3.5);
  }
  const my = y + r * .5;
  const mouth = o.mouth || (mood === 'rage' ? 'snarl' : mood === 'angry' ? 'flat' : mood === 'smile' ? 'smile' : mood === 'pain' ? 'grit' : mood === 'smug' ? 'smirk' : mood === 'sad' ? 'frown' : 'small');
  if (mouth === 'smile') f.dpath(c => { c.moveTo(x - r * .14, my - 3); c.quadraticCurveTo(x, my + r * .1, x + r * .14, my - 3); }, INK, 3.5);
  else if (mouth === 'smirk') f.dpath(c => { c.moveTo(x - r * .1, my); c.quadraticCurveTo(x + r * .05, my + r * .05, x + r * .17, my - r * .06); }, INK, 3.5);
  else if (mouth === 'frown') f.dpath(c => { c.moveTo(x - r * .13, my + 4); c.quadraticCurveTo(x, my - r * .07, x + r * .13, my + 4); }, INK, 3.5);
  else if (mouth === 'flat') f.d(x - r * .13, my, x + r * .13, my, INK, 4);
  else if (mouth === 'small') f.d(x - r * .05, my, x + r * .05, my, INK, 3.5);
  else if (mouth === 'open') f.e(x, my + 2, r * .12, r * .1, '#4a1712', { noOut: true, inkW: 3 });
  else if (mouth === 'roar') { // wide open, teeth top and bottom; o.jaw (0..1) opens it by degrees
    // teeth scale with the opening: a snarl interlocks them, the full roar parts them over a dark throat
    const jw = o.jaw ?? 1, mw = r * (.24 + .07 * jw), mh = r * (.15 + .31 * jw), top = my - mh * .35, th = 4 + mh * .28;
    f.rr(x - mw, top, mw * 2, mh, mw * .6, '#4a1712', { noOut: true, inkW: 3.4 });
    f.e(x, top + mh * .8, mw * .55, mh * .16, '#b8323a', { noOut: true, noInk: true });
    for (let i = 0; i < 5; i++) { const tx = x - mw * .7 + i * mw * .35; f.p([[tx - 6, top + 3], [tx + 6, top + 3], [tx, top + 3 + th]], '#f4efe6', { noOut: true, inkW: 1.5 }); f.p([[tx - 6, top + mh - 3], [tx + 6, top + mh - 3], [tx, top + mh - 3 - th * .9]], '#f4efe6', { noOut: true, inkW: 1.5 }); }
  }
  else if (mouth === 'grit' || mouth === 'snarl') {
    const mw = mouth === 'snarl' ? r * .3 : r * .22, mh = mouth === 'snarl' ? r * .2 : r * .12;
    f.rr(x - mw, my - mh / 2, mw * 2, mh, 5, '#f4efe6', { noOut: true, inkW: 3.2 });
    f.d(x - mw, my, x + mw, my, INK, 2.5);
    for (let i = -2; i <= 2; i++) f.d(x + i * mw * .38, my - mh / 2, x + i * mw * .38, my + mh / 2, INK, 2);
  }
  if (o.clench) for (const sd of [-1, 1]) { // masseters knot at the hinge of the jaw
    const cx = x + sd * r * .66, cy = y + r * .4, k = o.clench;
    f.dpath(c => { c.moveTo(cx, cy - r * .12 * k); c.quadraticCurveTo(cx + sd * r * .06 * k, cy, cx, cy + r * .12 * k); }, 'rgba(60,20,10,.55)', 3);
  }
  if (o.sweat) for (let i = 0; i < 3; i++) { // drops bead at the temple and run down
    const q = ((NOW * (.7 + i * .17) + i * .37) % 1), sd = i === 1 ? -1 : 1, a = o.sweat * Math.min(1, (1 - q) * 3);
    if (a < .05) continue;
    const dx = x + sd * r * (.72 - .04 * i), dy = y - r * (.3 - .15 * i) + q * r * .5;
    f.e(dx, dy, r * .045, r * .065, `rgba(200,235,255,${a})`, { noOut: true, inkW: 2, inkColor: `rgba(30,60,90,${a})` });
  }
}

// eyes hold a point for a while, then jump to the next (fast, small); returns [look, lookY]
function saccade(t, seed = 0, amp = 1, L = .75) {
  const h = k => { const v = Math.sin((k * 12.9898 + seed * 78.233) * 43.17) * 43758.5453; return v - Math.floor(v); };
  const p = k => k * L + (h(k + .5) - .5) * L * .6; // jittered fixation starts (monotonic)
  let k = Math.floor(t / L); if (p(k) > t) k--; else if (p(k + 1) <= t) k++;
  const tgt = j => [(h(j) * 2 - 1) * amp, (h(j + .25) * 2 - 1) * amp * .5];
  const a = tgt(k - 1), b = tgt(k), u = clamp((t - p(k)) / .06);
  return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
}

// ----- props -----
function propAxe(f, hx, hy, a, g, o = {}) { // axe gripped in hand, pointing along arm
  const ang = (a + (o.tilt ?? -20)) * D2R, len = o.len || 95;
  const dx = Math.sin(ang), dy = Math.cos(ang);
  const tx = hx + dx * len * .55, ty = hy + dy * len * .55, bx = hx - dx * len * .45, by = hy - dy * len * .45;
  f.limb(bx, by, tx, ty, 10, '#6b4a2e');
  // blade at the far end, perpendicular
  const px = -dy, py = dx; const s = o.side || 1;
  const b0 = [tx - dx * 4, ty - dy * 4], b1 = [tx - dx * 40, ty - dy * 40];
  f.p([[b0[0], b0[1]], [b0[0] + px * 46 * s + dx * 10, b0[1] + py * 46 * s + dy * 10], [b1[0] + px * 46 * s - dx * 10, b1[1] + py * 46 * s - dy * 10], [b1[0], b1[1]]], o.blade || '#b9c2cc');
  f.d(b0[0] + px * 40 * s + dx * 8, b0[1] + py * 40 * s + dy * 8, b1[0] + px * 40 * s - dx * 8, b1[1] + py * 40 * s - dy * 8, '#eef3f7', 3);
}
function propSpear(f, hx, hy, a, g, o = {}) {
  const ang = (o.abs ?? 180) * D2R; const len = o.len || 230, up = o.up ?? .75;
  const dx = Math.sin(ang), dy = Math.cos(ang);
  const tx = hx + dx * len * up, ty = hy + dy * len * up, bx = hx - dx * len * (1 - up), by = hy - dy * len * (1 - up);
  f.limb(bx, by, tx, ty, 7, o.shaft || '#7a5634');
  const px = -dy, py = dx;
  f.p([[tx + dx * 44, ty + dy * 44], [tx + px * 13, ty + py * 13], [tx - dx * 6, ty - dy * 6], [tx - px * 13, ty - py * 13]], o.tip || '#d6dde4');
}
function propSword(f, hx, hy, a, g, o = {}) {
  const ang = (o.abs ?? (a + 160)) * D2R; const len = o.len || 120;
  const dx = Math.sin(ang), dy = Math.cos(ang), px = -dy, py = dx;
  f.limb(hx - dx * 18, hy - dy * 18, hx + dx * 6, hy + dy * 6, 8, '#5a3d27');
  f.limb(hx + dx * 10 + px * 20, hy + dy * 10 + py * 20, hx + dx * 10 - px * 20, hy + dy * 10 - py * 20, 8, o.guard || '#c9a43a');
  f.p([[hx + dx * 14 + px * 9, hy + dy * 14 + py * 9], [hx + dx * len + px * 7, hy + dy * len + py * 7], [hx + dx * (len + 20), hy + dy * (len + 20)], [hx + dx * len - px * 7, hy + dy * len - py * 7], [hx + dx * 14 - px * 9, hy + dy * 14 - py * 9]], o.blade || '#cfd8e0');
}
function propClub(f, hx, hy, a, g) { const ang = (a + 170) * D2R, dx = Math.sin(ang), dy = Math.cos(ang); f.limb(hx - dx * 10, hy - dy * 10, hx + dx * 80, hy + dy * 80, 18, '#7b5534'); }
function propChain(f, x1, y1, x2, y2, sag = 30, n = 9, col = '#9aa3ad') {
  for (let i = 0; i <= n; i++) {
    const k = i / n, x = lerp(x1, x2, k), y = lerp(y1, y2, k) + Math.sin(k * Math.PI) * sag;
    f.e(x, y, i % 2 ? 9 : 6, i % 2 ? 6 : 9, null, { noOut: true, inkColor: col, inkW: 4.5 });
  }
}

// ---------- characters ----------
const SKIN = { pale: '#efd6c0', fair: '#f2dcc6', tan: '#d9a77b', brown: '#a8714b', dark: '#6f4630', ang: '#ecd0b8' };
// Angron. opts: age ('child'|'adult'|'big'), nails (0..6 visible), nailGlow (0..1), mood, aL, aR, chains, items...
function angronFig(o = {}) {
  const child = o.age === 'child';
  const hr = child ? 56 : 60;
  const nails = o.nails ?? (child ? 0 : 0);
  return humanoid({
    ...o, skin: SKIN.ang, headR: hr, bodyW: child ? 62 : 104, bodyH: child ? 62 : 100, legL: child ? 38 : 56,
    armLen: child ? 46 : 66, armW: child ? 17 : 27, handR: child ? 11 : 15, legW: child ? 18 : 26, footW: child ? 26 : 34,
    bodyColor: child ? '#bfa57f' : SKIN.ang, legColor: child ? '#8a6e4e' : '#6a4a35', footColor: child ? '#d9cdb8' : '#5b3f2c',
    cuffs: o.shackles ? '#7f8892' : null,
    torso: (f, g) => {
      if (child) { // ragged tunic
        f.p([[-g.bw / 2, g.bodyTop + g.bh - 8], [-g.bw / 2 + 12, g.bodyTop + g.bh + 14], [-4, g.bodyTop + g.bh + 4], [10, g.bodyTop + g.bh + 16], [g.bw / 2, g.bodyTop + g.bh - 6]], '#a88d68');
        f.d(-12, g.bodyTop + 20, -4, g.bodyTop + 34, '#7b6448', 3);
        return;
      }
      // pecs + harness + loincloth
      f.d(-30, g.bodyTop + 40, -4, g.bodyTop + 46, '#b98f74', 3); f.d(30, g.bodyTop + 40, 4, g.bodyTop + 46, '#b98f74', 3);
      f.p([[-g.bw / 2 + 4, g.bodyTop + 6], [-g.bw / 2 + 22, g.bodyTop + 6], [g.bw / 2 - 4, g.bodyTop + g.bh - 30], [g.bw / 2 - 20, g.bodyTop + g.bh - 22]], '#5f3b26');
      f.rr(-g.bw / 2, g.bodyTop + g.bh - 26, g.bw, 20, 6, '#5f3b26');
      f.c(0, g.bodyTop + g.bh - 16, 10, '#b08a3a');
      { // short kilt so the knees read, plus a front flap that swings on o.flap (degrees, + toward +x)
        const kb = g.bodyTop + g.bh, fa = -(o.flap ?? Math.sin(NOW * 2.3) * 5) * D2R, ca = Math.cos(fa), sa = Math.sin(fa), fl = Math.max(20, 45 - g.drop * 1.15);
        f.p([[-g.bw / 2 + 8, kb - 8], [g.bw / 2 - 8, kb - 8], [g.bw / 2 - 11, kb + 13], [g.bw / 4, kb + 17], [0, kb + 12], [-g.bw / 4, kb + 17], [-g.bw / 2 + 11, kb + 13]], '#8c2a22');
        const P = (x, y) => [x * ca - y * sa, kb - 8 + x * sa + y * ca];
        f.p([P(-18, 0), P(18, 0), P(14, fl * .89), P(0, fl), P(-14, fl * .89)], '#7c231c');
        f.d(...P(-10, 14), ...P(-8, fl * .75), 'rgba(40,6,4,.45)', 2.5); f.d(...P(9, 12), ...P(7, fl * .71), 'rgba(40,6,4,.45)', 2.5);
      }
      if (o.scars !== false) { f.d(18, g.bodyTop + 54, 34, g.bodyTop + 70, '#b5705e', 3); f.d(-28, g.bodyTop + 66, -16, g.bodyTop + 80, '#b5705e', 3); }
    },
    shoulders: child ? null : (f, g) => {
      f.e(-g.sx - 4, g.sy - 4, 30, 22, '#9c7b3a'); f.d(-g.sx - 26, g.sy - 2, -g.sx + 18, g.sy - 2, '#6e5222', 3);
    },
    hairFront: (f, g) => {
      for (const s of [-1, 1]) f.d(s * g.hr * .18, g.headY - g.hr * .2, s * g.hr * .56, g.headY - g.hr * .27, '#17100f', 6);
      // heavy brow ridge & scars on a shaved head
      if (!child) { f.d(-hr * .62, g.headY - hr * .52, -hr * .2, g.headY - hr * .78, '#c79a83', 3); f.d(hr * .3, g.headY - hr * .9, hr * .5, g.headY - hr * .62, '#c79a83', 3); }
    },
    headTop: nails > 0 ? (f, g) => nailCrown(f, 0, g.headY, hr, nails, o.nailGlow || 0, o.nailPop) : null,
    skinDetail: o.veins > 0 ? (f, g) => rageVeins(f, g, o.veins, o.vein || {}) : null,
    front: o.veins > .35 && !child ? (f, g) => { armVeins(f, g, -1, o.aL ?? -10, o.veins, o.vein || {}); armVeins(f, g, 1, o.aR ?? 10, o.veins, o.vein || {}); } : null,
  });
}
// Butcher's Nails: steel spikes driven into the crown of the skull
function nailCrown(f, x, y, r, n, glow, pop) {
  const angs = n === 3 ? [-40, 40, 0] : [-58, 58, -34, 34, -12, 12, 0];
  for (let i = 0; i < Math.min(n, angs.length); i++) {
    const a = angs[i] * D2R; const p = pop ? (pop[i] ?? 1) : 1; if (p <= 0) continue;
    const bx = x + Math.sin(a) * r * .92, by = y - Math.cos(a) * r * .92;
    const len = r * .46 * p, tx = bx + Math.sin(a) * len, ty = by - Math.cos(a) * len;
    f.limb(bx, by, tx, ty, r * .16, '#a9b2bc');
    f.c(tx, ty, r * .1, '#6d7680');
    if (glow > 0) f.glow(c => { c.globalAlpha = glow; c.shadowColor = '#ff2a1a'; c.shadowBlur = 30; c.fillStyle = '#ff4630'; c.beginPath(); c.arc(tx, ty, r * .09, 0, Math.PI * 2); c.fill(); });
  }
}
// ----- rage veins -----
// mix two #rrggbb colours
function mixHex(a, b, k) { // mix two #rrggbb colours -> #rrggbb
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16)), pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(lerp(v, pb[i], clamp(k))).toString(16).padStart(2, '0')).join('');
}
// A fixed, seeded vein network in head-normalised coords (head centre 0,0, radius 1). Thick trunks start at
// the Nail sites and run down over the skull toward the brow; two bulging veins sit on the temples.
const _veinNets = {};
function veinNet(seed = 7) {
  if (_veinNets[seed]) return _veinNets[seed];
  const r = rng(seed), out = [];
  const grow = (x, y, a, len, w, depth, t0, bend) => {
    const n = 5, pts = [[x, y]];
    for (let i = 0; i < n; i++) { a += bend + (r() - .5) * .38; x += Math.sin(a) * len / n; y += Math.cos(a) * len / n; pts.push([x, y]); }
    out.push({ pts: smoothPts(pts, 4), w, t0, ph: r() * 6.28 });
    if (depth <= 0) return;
    const k = 2 + Math.floor(r() * 2), side = r() < .5 ? -1 : 1;
    grow(pts[k][0], pts[k][1], a + side * (.55 + r() * .3), len * (.42 + r() * .15), w * .6, depth - 1, t0 + k / n * .55, -side * .06);
  };
  for (const deg of [-58, 58, -30, 30, -8, 8]) { // one trunk per Nail
    const p = deg * D2R;
    grow(Math.sin(p) * .9, -Math.cos(p) * .9, -p * .25, .56 + r() * .14, .085, Math.abs(deg) < 20 ? 0 : 1, 0, -Math.sign(deg) * .03);
  }
  for (const s of [-1, 1]) grow(s * .82, -.5, -s * .1, .7, .115, 1, .1, s * .02); // temple veins
  return (_veinNets[seed] = out);
}
// Catmull-Rom resample so veins curve smoothly instead of zig-zagging
function smoothPts(pts, sub) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let j = 0; j < sub; j++) {
      const t = j / sub, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(d => .5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
// draw a vein in local coords; cx,cy,R map its normalised points; vis 0..1 = how much of it has grown
function _vein(c, v, cx, cy, R, vis, amt, o, pass) {
  const n = v.pts.length - 1, upto = vis * n, t = o.t || 0, ph = o.phase ?? -1;
  const wob = j => Math.sin(t * 7 + v.ph + j * .35) * .006 * amt; // slow writhing, continuous across joints
  for (let i = 0; i < Math.ceil(upto); i++) {
    const k = Math.min(1, upto - i), [x0, y0] = v.pts[i], [xn, yn] = v.pts[i + 1];
    const x1 = x0 + (xn - x0) * k, y1 = y0 + (yn - y0) * k;
    const d = v.t0 + (i / n) * (1 - v.t0); // distance from the Nail, 0..1
    const bump = ph < 0 ? 0 : Math.exp(-Math.pow((d - ph) * 4.5, 2)); // heartbeat pulse travelling outward
    const w = v.w * (1 - .6 * i / n) * (1 + .75 * bump * amt) * R;
    const off = pass === 3 ? -w * .22 : 0;
    c.beginPath(); c.moveTo(cx + (x0 + wob(i)) * R + off, cy + y0 * R + off); c.lineTo(cx + (x1 + wob(i + k)) * R + off, cy + y1 * R + off);
    if (pass === 0) { c.strokeStyle = `rgba(255,40,20,${.16 * amt})`; c.lineWidth = w * 2.4 + 6; }
    else if (pass === 1) { c.strokeStyle = '#3a0407'; c.lineWidth = w + 2.4; }
    else if (pass === 2) { c.strokeStyle = mixHex(mixHex('#9a1f20', '#d9231c', amt), '#ff7650', bump * amt); c.lineWidth = w; }
    else { c.strokeStyle = `rgba(255,185,155,${.45 + .5 * bump})`; c.lineWidth = w * .3; }
    c.stroke();
  }
}
// veins over the bare head + reddening skin. o: { grow 0..1, phase 0..1 (pulse position, -1 = none), t }
function rageVeins(f, g, amt, o = {}) {
  const net = veinNet(o.seed || 7), R = g.hr, cy = g.headY, grow = o.grow ?? 1;
  f.glow(c => {
    c.beginPath(); c.arc(0, cy, R - .6, 0, Math.PI * 2); c.clip();
    const fl = c.createRadialGradient(0, cy - R * 1.05, R * .1, 0, cy - R * .3, R * 1.35);
    fl.addColorStop(0, `rgba(205,30,24,${.6 * amt})`); fl.addColorStop(.6, `rgba(205,30,24,${.22 * amt})`); fl.addColorStop(1, 'rgba(205,30,24,0)');
    c.fillStyle = fl; c.fillRect(-R, cy - R, R * 2, R * 2);
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let pass = amt > .3 ? 0 : 1; pass < 4; pass++)
      for (const v of net) { const vis = clamp((grow - v.t0) / .45); if (vis > 0) _vein(c, v, 0, cy, R, vis, amt, o, pass); }
  });
}
// two veins running up each forearm from the fist (drawn over the arm)
const _armVeins = [smoothPts([[.02, .05], [.22, -.12], [.45, .06], [.7, -.08]], 5), smoothPts([[.3, -.06], [.42, -.32], [.6, -.36]], 5)];
function armVeins(f, g, side, a, amt, o = {}) {
  const [hx, hy] = side < 0 ? g.handL : g.handR, [ex, ey] = side < 0 ? g.elbowL : g.elbowR, L = g.armLen, Wd = 27;
  const sx0 = side * g.sx, sy0 = g.sy, fl = Math.hypot(hx - ex, hy - ey) || 1, ul = Math.hypot(ex - sx0, ey - sy0) || 1;
  const at = (u, w) => { // point u*L up the arm from the hand, w across it
    let d = u * L, ax, ay, bx, by, k;
    if (d <= fl) { ax = hx; ay = hy; bx = ex; by = ey; k = d / fl; } else { ax = ex; ay = ey; bx = sx0; by = sy0; k = Math.min(1, (d - fl) / ul); }
    const tx = (bx - ax), ty = (by - ay), tl = Math.hypot(tx, ty) || 1, nx = -ty / tl, ny = tx / tl;
    return [(ax + tx * k - nx * w * Wd * side) / 60, (ay + ty * k - ny * w * Wd * side) / 60];
  };
  f.glow(c => {
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let pass = 1; pass < 4; pass++) _armVeins.forEach((pts, j) => {
      const v = { pts: pts.map(([u, w]) => at(u, w)), w: .06 - j * .02, t0: 0, ph: j * 2 };
      _vein(c, v, 0, 0, 60, 1, amt, { ...o, phase: o.phase ?? -1 }, pass);
    });
  });
}
// The Emperor: towering, layered gold plate, aquila on the breast, red cape and tabard, laurel wreath.
function emperorFig(o = {}) {
  const G1 = '#e9b93f', G2 = '#f8dc7c', G3 = '#b8852b', G4 = '#7e561a', RED = '#b3262c', RED2 = '#6e1016', t = o.t || 0;
  return humanoid({
    ...o, skin: '#f0d3b4', headR: 54, bodyW: 120, bodyH: 126, legL: 80, armLen: 74, armW: 30, handR: 17, legW: 30, footW: 40, legSpread: 18,
    neck: .55, shoulderDrop: 18, bodyColor: G1, legColor: G3, footColor: G4, armColor: G1, handColor: G3,
    eyeColor: '#ffd75a', eyeGlow: o.eyeGlow ?? 'rgba(255,215,90,.9)', mood: o.mood || 'calm',
    back: (f, g) => { // cape: hangs from the shoulders, flares to the ground, hem ripples
      const top = g.bodyTop + 8, hem = [];
      for (let i = 0; i <= 8; i++) { const k = i / 8, x = lerp(g.bw / 2 + 58, -g.bw / 2 - 58, k); hem.push([x, -2 + Math.sin(t * 2.4 + k * 6) * 9 + Math.abs(k - .5) * 10]); }
      f.p([[-g.bw / 2 - 6, top], [g.bw / 2 + 6, top], ...hem], RED);
      f.p([[-g.bw / 2 + 10, top + 30], [g.bw / 2 - 10, top + 30], ...hem.slice(2, 7).map(([x, y]) => [x * .7, y - 6])], RED2, { noOut: true, noInk: true });
      for (const k of [.3, .5, .7]) { const x = lerp(g.bw / 2 + 40, -g.bw / 2 - 40, k); f.d(x * .5, top + 40, x, -16, 'rgba(60,8,12,.6)', 3); }
      f.path(c => { const y0 = g.headY - g.hr * .3, y1 = g.bodyTop + g.bh * .45; c.moveTo(-g.hr - 6, y0); c.lineTo(g.hr + 6, y0); c.quadraticCurveTo(g.hr + 18, y1 - 30, g.hr - 6, y1); c.lineTo(-g.hr + 6, y1); c.quadraticCurveTo(-g.hr - 18, y1 - 30, -g.hr - 6, y0); }, '#17100f'); // long hair
    },
    torso: (f, g) => {
      const bt = g.bodyTop, bw = g.bw, bh = g.bh;
      f.rr(-bw / 2 + 6, bt + 8, bw - 12, bh * .66, 20, G1); // breastplate
      f.p([[-bw / 2 + 14, bt + 18], [-bw / 2 + 40, bt + 14], [-bw / 2 + 22, bt + bh * .55], [-bw / 2 + 12, bt + bh * .5]], G2, { noOut: true, noInk: true }); // sheen
      for (let i = 0; i < 3; i++) f.rr(-bw / 2 + 14 + i * 3, bt + bh * .66 + 2 + i * 12, bw - 28 - i * 6, 12, 5, i % 2 ? G1 : G3); // abdomen plates
      f.rr(-bw / 2, bt + bh - 20, bw, 18, 6, G3); f.c(0, bt + bh - 11, 9, RED, { inkW: 2 }); // belt
      f.p([[-26, bt + bh - 4], [26, bt + bh - 4], [34, -30], [0, -20], [-34, -30]], RED); // tabard
      f.d(-22, bt + bh + 4, -29, -32, G2, 3); f.d(22, bt + bh + 4, 29, -32, G2, 3);
      f.c(0, bt + bh + 28, 9, G1, { inkW: 2 }); f.d(-16, bt + bh + 28, 16, bt + bh + 28, G1, 4);
    },
    shoulders: (f, g) => {
      for (const s of [-1, 1]) { // tiered pauldrons
        const cx = s * (g.sx + 10), cy = g.sy - 4;
        f.path(c => { c.ellipse(cx, cy + 22, 44, 22, 0, 0, Math.PI); c.closePath(); }, G3);
        f.path(c => { c.ellipse(cx, cy + 10, 48, 26, 0, Math.PI, 0); c.lineTo(cx + 48, cy + 22); c.lineTo(cx - 48, cy + 22); c.closePath(); }, G1);
        f.path(c => { c.ellipse(cx, cy - 2, 40, 22, 0, Math.PI, 0); c.closePath(); }, G2);
        f.c(cx, cy + 4, 9, RED, { inkW: 2 });
        f.d(cx - 42, cy + 18, cx + 42, cy + 18, G4, 3);
      }
      f.rr(-32, g.bodyTop - 14, 64, 30, 12, G1); f.d(-26, g.bodyTop - 4, 26, -4 + g.bodyTop, G2, 3); // gorget
    },
    hairFront: (f, g) => {
      for (const s of [-1, 1]) f.d(s * g.hr * .18, g.headY - g.hr * .2, s * g.hr * .56, g.headY - g.hr * .27, '#17100f', 6);
      f.path(c => { c.arc(0, g.headY, g.hr + 2, Math.PI * 1.02, Math.PI * 1.98); c.quadraticCurveTo(g.hr * .35, g.headY - g.hr * .6, 0, g.headY - g.hr * .5); c.quadraticCurveTo(-g.hr * .35, g.headY - g.hr * .6, -g.hr, g.headY - g.hr * .2); }, '#17100f');
    },
    hairBack: (f, g) => { for (const s of [-1, 1]) f.path(c => { const x0 = s * (g.hr - 10), y0 = g.headY - g.hr * .2; c.moveTo(x0, y0); c.quadraticCurveTo(s * (g.hr + 22), g.headY + g.hr * .4, s * (g.hr + 8), g.headY + g.hr * 1.15); c.lineTo(s * (g.hr - 16), g.headY + g.hr * .95); c.closePath(); }, '#17100f'); }, // locks resting on the pauldrons
    front: (f, g) => { // aquila on the breastplate, over the pauldron edges
      // aquila: two heads, spread wings
      const bt = g.bodyTop, ay = bt + g.bh * .47;
      for (const s of [-1, 1]) {
        f.p([[s * 6, ay - 4], [s * 46, ay - 22], [s * 52, ay - 8], [s * 40, ay - 2], [s * 46, ay + 8], [s * 30, ay + 6], [s * 34, ay + 18], [s * 10, ay + 12]], G4, { inkW: 2 });
        f.c(s * 11, ay - 16, 8, G4, { inkW: 2 }); f.p([[s * 17, ay - 18], [s * 27, ay - 14], [s * 17, ay - 11]], G2, { noOut: true, inkW: 1.5 });
      }
      f.p([[-7, ay - 8], [7, ay - 8], [5, ay + 24], [0, ay + 30], [-5, ay + 24]], G4, { inkW: 2 });
      f.c(0, ay + 4, 5, RED, { noOut: true, inkW: 1.5 });
    },
    headTop: (f, g) => { // laurel wreath: two leafy branches meeting at the brow
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
        const a = s * (88 - i * 13) * D2R, rr = g.hr * .9, bx = Math.sin(a) * rr, by = g.headY - Math.cos(a) * rr;
        for (const o2 of [-1, 1]) f.e(bx + Math.sin(a) * o2 * 7, by - Math.cos(a) * o2 * 7, 6, 14, i % 2 ? G2 : G1, { rot: a + s * Math.PI / 2 + o2 * s * .5, inkW: 2, inkColor: G4 });
      }
      f.dpath(c => c.arc(0, g.headY, g.hr * .9, -Math.PI / 2 - 1.55, -Math.PI / 2 + 1.55), G4, 3);
    },
  });
}
// radiant halo behind the Emperor's head
function emperorHalo(x, y, r, t, a = 1) {
  if (a <= 0) return;
  alpha(a, () => {
    circle(x, y, r * 2.1, rgrad(x, y, r * .2, r * 2.1, [[0, 'rgba(255,238,175,.8)'], [.45, 'rgba(255,214,120,.28)'], [1, 'rgba(255,200,100,0)']]));
    ctx.save(); ctx.translate(x, y); ctx.rotate(t * .22);
    for (let i = 0; i < 24; i++) { ctx.rotate(Math.PI / 12); ctx.beginPath(); ctx.moveTo(-r * .05, r * .96); ctx.lineTo(r * .05, r * .96); ctx.lineTo(0, r * (i % 2 ? 1.4 : 1.75)); ctx.closePath(); ctx.fillStyle = 'rgba(255,232,160,.6)'; ctx.fill(); }
    ctx.restore();
    circle(x, y, r, null, 'rgba(255,244,200,.95)', 7); circle(x, y, r * .8, null, 'rgba(255,226,140,.6)', 3);
  });
}
// golden glow hugging a figure's silhouette
function figAura(fig, x, y, s, col, blur, o = {}) { silGlow(fig, x, y, s, col, 1, blur / 600, o, 'lighter', 8); }
// jagged psychic lightning between two points (re-rolled every frame)
function lightning(x1, y1, x2, y2, seed, a = 1, col = '255,236,160') {
  if (a <= 0) return; const r = rng(seed), n = 12, pts = [[x1, y1]];
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), px = -dy / L, py = dx / L;
  for (let i = 1; i < n; i++) { const k = i / n, j = (r() - .5) * 90 * Math.sin(k * Math.PI); pts.push([x1 + dx * k + px * j, y1 + dy * k + py * j]); }
  pts.push([x2, y2]);
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const [w, c] of [[16, `rgba(${col},${.25 * a})`], [7, `rgba(${col},${.8 * a})`], [3, `rgba(255,255,255,${a})`]]) { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); }
  ctx.restore();
}
function marineFig(o = {}) { // War Hounds / pre-Heresy World Eaters: white with blue
  const white = '#e8ebee', blue = '#2f62ad', dark = '#1d3f78';
  return humanoid({
    ...o, skin: o.skin || SKIN.fair, headR: o.helm === false ? 54 : 52, bodyW: 108, bodyH: 96, legL: 56, armLen: 60, armW: 28, handR: 15, legW: 28, footW: 36,
    bodyColor: white, legColor: '#d7dbe0', footColor: blue, armColor: '#dde1e5', handColor: blue, neck: .5,
    torso: (f, g) => {
      f.p([[-24, g.bodyTop + 18], [24, g.bodyTop + 18], [0, g.bodyTop + 42]], blue);
      f.rr(-g.bw / 2, g.bodyTop + g.bh - 22, g.bw, 16, 5, blue);
      if (o.officer) f.p([[-g.bw / 2 - 4, g.bodyTop + 6], [g.bw / 2 + 4, g.bodyTop + 6], [g.bw / 2 + 12, -8], [-g.bw / 2 - 12, -8]], '#8b1f22', { noOut: true });
    },
    shoulders: (f, g) => { for (const s of [-1, 1]) { f.path(c => { c.ellipse(s * (g.sx + 10), g.sy, 38, 30, 0, Math.PI, 0); c.closePath(); }, white); f.rr(s * (g.sx + 10) - 38, g.sy - 4, 76, 12, 5, blue); } },
    helmet: o.helm === false ? null : (f, g) => {
      // Astartes helm: blue crest stripe, two round eye lenses, breathing grille
      f.rr(-g.hr, g.headY - g.hr, g.hr * 2, g.hr * 1.9, g.hr * .7, white);
      f.path(c => { c.moveTo(-g.hr * .2, g.headY - g.hr * .98); c.lineTo(g.hr * .2, g.headY - g.hr * .98); c.lineTo(g.hr * .14, g.headY - g.hr * .1); c.lineTo(-g.hr * .14, g.headY - g.hr * .1); c.closePath(); }, blue, { noOut: true });
      for (const s of [-1, 1]) {
        f.c(s * g.hr * .42, g.headY + g.hr * .05, g.hr * .25, o.redEyes ? '#ff3b24' : '#3fae63', { noOut: true, inkW: 4 });
        if (o.redEyes) f.glow(c => { c.shadowColor = '#ff2a1a'; c.shadowBlur = 20; c.fillStyle = '#ff5a3a'; c.beginPath(); c.arc(s * g.hr * .42, g.headY + g.hr * .05, g.hr * .2, 0, 7); c.fill(); });
        f.c(s * g.hr * .42 - g.hr * .07, g.headY - g.hr * .03, g.hr * .07, 'rgba(255,255,255,.85)', { noOut: true, noInk: true });
      }
      f.rr(-g.hr * .32, g.headY + g.hr * .38, g.hr * .64, g.hr * .44, 10, '#9aa1aa');
      for (let i = -1; i <= 1; i++) f.d(i * g.hr * .15, g.headY + g.hr * .46, i * g.hr * .15, g.headY + g.hr * .74, '#4f565e', 3);
      if (o.officer) f.rr(-9, g.headY - g.hr - 30, 18, 46, 8, '#b3262c');
    },
    headTop: o.helm === false && o.nails ? (f, g) => nailCrown(f, 0, g.headY, g.hr, o.nails, o.nailGlow || 0, o.nailPop) : null,
  });
}
function rebelFig(i, o = {}) { // Angron's brothers and sisters
  const r = rng(i * 977 + 13);
  const skins = [SKIN.fair, SKIN.tan, SKIN.brown, SKIN.dark, SKIN.pale];
  const cloth = ['#9e8562', '#7b5a3c', '#857c6a', '#6b4f3a', '#a18a6b'];
  const sister = i % 3 === 1;
  const hairC = ['#2a1d16', '#5b3a22', '#1c1412', '#7a4b2a'][Math.floor(r() * 4)];
  const weapon = [propSpear, propSword, propClub, propAxe][i % 4];
  const skin = skins[Math.floor(r() * skins.length)];
  const cl = cloth[Math.floor(r() * cloth.length)];
  return humanoid({
    skin, headR: 50, bodyW: 74, bodyH: 78, legL: 46, armLen: 54, armW: 20, handR: 12,
    bodyColor: cl, legColor: '#4f3b2c', footColor: '#6b5442', mood: o.mood || (r() > .5 ? 'angry' : 'calm'),
    aL: o.aL ?? -12, aR: o.aR ?? (o.raise ? 160 : 20), cuffs: '#7f8892', ...o,
    torso: (f, g) => { if (o.cloak) f.p([[-g.bw / 2 - 6, g.bodyTop + 4], [g.bw / 2 + 6, g.bodyTop + 4], [g.bw / 2 + 12, g.bodyTop + g.bh + 10], [-g.bw / 2 - 12, g.bodyTop + g.bh + 10]], '#5d5a63'); f.d(-g.bw / 2 + 6, g.bodyTop + g.bh - 14, g.bw / 2 - 6, g.bodyTop + g.bh - 14, '#3e2e22', 4); },
    hairBack: sister ? (f, g) => f.rr(-g.hr - 4, g.headY - g.hr * .5, g.hr * 2 + 8, g.hr * 1.75, 22, hairC) : null,
    hairFront: (f, g) => { if (sister || r() > .45) f.path(c => { c.arc(0, g.headY, g.hr + 2, Math.PI * 1.05, Math.PI * 1.95); c.quadraticCurveTo(0, g.headY - g.hr * .45, -g.hr, g.headY - g.hr * .25); }, hairC); },
    itemR: o.noWeapon ? null : { fn: (f, hx, hy, a, g) => weapon(f, hx, hy, a, g, weapon === propSpear ? { abs: 172, len: 200 } : {}) },
  });
}
function slaverFig(o = {}) {
  return humanoid({
    skin: '#2a1a1c', headR: 54, bodyW: 82, bodyH: 92, legL: 44, bodyColor: '#5c2532', legColor: '#3a1b22', footColor: '#2e1a1c',
    armColor: '#5c2532', handColor: '#c69c7c', mood: 'angry', eyeColor: '#f2c12e', ...o,
    helmet: (f, g) => {
      f.path(c => { c.moveTo(-g.hr - 6, g.headY + g.hr * .9); c.quadraticCurveTo(-g.hr - 10, g.headY - g.hr * 1.2, 0, g.headY - g.hr * 1.25); c.quadraticCurveTo(g.hr + 10, g.headY - g.hr * 1.2, g.hr + 6, g.headY + g.hr * .9); c.closePath(); }, '#5c2532');
      f.e(0, g.headY + 6, g.hr * .7, g.hr * .62, '#1c1012');
      for (const s of [-1, 1]) f.glow(c => { c.shadowColor = '#ffcc33'; c.shadowBlur = 12; c.fillStyle = '#ffd34a'; c.beginPath(); c.ellipse(s * g.hr * .28, g.headY + 2, 7, 5, 0, 0, Math.PI * 2); c.fill(); });
    },
  });
}
function highRiderFig(i = 0, o = {}) { // Nucerian aristocrat
  const robes = ['#5b2d82', '#6d2443', '#3f2f7a'];
  return humanoid({
    skin: '#f3dccb', headR: 54, bodyW: 86, bodyH: 92, legL: 40, bodyColor: robes[i % 3], legColor: '#2f1d3d', footColor: '#2a1a2e',
    armColor: robes[i % 3], mood: 'smug', ...o,
    torso: (f, g) => { f.rr(-8, g.bodyTop, 16, g.bh, 4, '#d8ae3d', { noOut: true }); f.d(-g.bw / 2 + 4, g.bodyTop + 10, g.bw / 2 - 4, g.bodyTop + 10, '#d8ae3d', 5); },
    headTop: (f, g) => { f.p([[-g.hr * .7, g.headY - g.hr * .7], [g.hr * .7, g.headY - g.hr * .7], [g.hr * .5, g.headY - g.hr * 1.75], [-g.hr * .5, g.headY - g.hr * 1.75]], robes[i % 3]); f.rr(-g.hr * .72, g.headY - g.hr * .85, g.hr * 1.44, 14, 4, '#d8ae3d'); },
  });
}
function soldierFig(i = 0, o = {}) { // High Riders' armies
  return humanoid({
    skin: '#d6b090', headR: 50, bodyW: 80, bodyH: 84, legL: 46, bodyColor: '#4a4f63', legColor: '#33374a', footColor: '#2a2c38',
    armColor: '#565c73', handColor: '#3d4152', mood: 'angry', aR: 25, ...o,
    torso: (f, g) => { f.rr(-g.bw / 2 + 10, g.bodyTop + 8, g.bw - 20, g.bh, 6, '#5b2d82'); f.c(0, g.bodyTop + 34, 9, '#d8ae3d'); },
    helmet: (f, g) => {
      f.c(0, g.headY, g.hr, '#d6b090'); face(f, 0, g.headY + 6, g.hr * .9, { mood: 'angry' });
      f.path(c => { c.arc(0, g.headY - 2, g.hr + 4, Math.PI, 0); c.lineTo(g.hr + 4, g.headY - 6); c.lineTo(-g.hr - 4, g.headY - 6); c.closePath(); }, '#6c7389');
      f.e(0, g.headY - g.hr - 14, 12, 26, '#7a3fa8');
    },
    itemR: { fn: (f, hx, hy, a, g) => propSpear(f, hx, hy, a, g, { abs: 178, len: 230 }) },
  });
}
function gladiatorFig(o = {}) {
  return humanoid({
    skin: SKIN.brown, headR: 56, bodyW: 100, bodyH: 96, legL: 52, bodyColor: SKIN.brown, legColor: '#5a3a26', footColor: '#4a3020',
    armW: 26, handR: 15, mood: 'angry', ...o,
    torso: (f, g) => { f.p([[-g.bw / 2 + 8, g.bodyTop + g.bh - 10], [g.bw / 2 - 8, g.bodyTop + g.bh - 10], [g.bw / 2 - 18, g.bodyTop + g.bh + 30], [-g.bw / 2 + 18, g.bodyTop + g.bh + 30]], '#3e5c74'); f.rr(-g.bw / 2, g.bodyTop + g.bh - 22, g.bw, 16, 5, '#7a5a2a'); },
    helmet: o.helmOff ? null : (f, g) => {
      f.path(c => { c.arc(0, g.headY, g.hr + 4, Math.PI * .85, Math.PI * 2.15); c.closePath(); }, '#b8873a');
      f.rr(-g.hr * .5, g.headY - g.hr * .1, g.hr, g.hr * .3, 6, '#2a1a10');
      f.rr(-g.hr * .14, g.headY - g.hr * .1, g.hr * .28, g.hr * .85, 6, '#2a1a10');
      for (const s of [-1, 1]) f.c(s * g.hr * .3, g.headY + g.hr * .05, 6, '#ffcf4a', { noOut: true, noInk: true });
      f.path(c => { c.moveTo(-g.hr * .9, g.headY - g.hr * .7); c.quadraticCurveTo(0, g.headY - g.hr * 2.1, g.hr * .9, g.headY - g.hr * .7); c.quadraticCurveTo(0, g.headY - g.hr * 1.4, -g.hr * .9, g.headY - g.hr * .7); }, '#b3262c');
    },
  });
}
// Oenomaus: the old gladiator who raised Angron. Bare head, grey beard, worn leathers.
function oenomausFig(o = {}) {
  return gladiatorFig({
    helmOff: true, skin: '#a8754e', headR: 54, bodyColor: '#a8754e', armColor: '#a8754e', mood: 'calm', ...o,
    skinDetail: (f, g) => {
      const r = g.hr, y = g.headY;
      // beard: a grey crescent under the face, the mouth draws over it
      f.path(c => { c.moveTo(-r * .86, y + r * .05); c.quadraticCurveTo(-r * .8, y + r * 1.15, 0, y + r * 1.22); c.quadraticCurveTo(r * .8, y + r * 1.15, r * .86, y + r * .05);
        c.quadraticCurveTo(r * .5, y + r * .62, 0, y + r * .6); c.quadraticCurveTo(-r * .5, y + r * .62, -r * .86, y + r * .05); }, '#b9b4ac', { noInk: true });
      f.d(-r * .55, y + r * .9, -r * .4, y + r * 1.02, '#8e8982', 3); f.d(r * .55, y + r * .9, r * .4, y + r * 1.02, '#8e8982', 3);
      // scar over the left brow and wrinkles
      f.d(-r * .55, y - r * .5, -r * .22, y - r * .1, '#7e4a32', 4);
      f.d(-r * .3, y - r * .62, r * .3, y - r * .62, '#8a5638', 3);
    },
    hairFront: (f, g) => {
      const r = g.hr, y = g.headY;
      for (const s of [-1, 1]) f.path(c => { c.moveTo(s * r * .98, y - r * .1); c.quadraticCurveTo(s * r * 1.05, y - r * .7, s * r * .55, y - r * .86); c.lineTo(s * r * .62, y - r * .55); c.quadraticCurveTo(s * r * .8, y - r * .4, s * r * .84, y + r * .05); c.closePath(); }, '#c9c4bb', { noInk: true });
    },
  });
}
function surgeonFig(o = {}) {
  return humanoid({
    skin: '#e6cdb6', headR: 54, bodyW: 82, bodyH: 92, legL: 44, bodyColor: '#6f7a72', legColor: '#3d4440', footColor: '#2c302d',
    armColor: '#6f7a72', handColor: '#3b3f3c', mood: 'calm', ...o,
    torso: (f, g) => { f.rr(-g.bw / 2 + 8, g.bodyTop + 10, g.bw - 16, g.bh, 8, '#9aa39b'); f.c(-14, g.bodyTop + 40, 5, '#7d2a22', { noOut: true }); f.c(10, g.bodyTop + 62, 4, '#7d2a22', { noOut: true }); },
    headTop: (f, g) => {
      f.rr(-g.hr * .6, g.headY + g.hr * .25, g.hr * 1.2, g.hr * .55, 10, '#c9cfc9');
      for (const s of [-1, 1]) { f.c(s * g.hr * .36, g.headY + g.hr * .02, g.hr * .27, '#47d18f'); f.c(s * g.hr * .36 - 5, g.headY - 5, 5, '#d9ffe9', { noOut: true, noInk: true }); }
      f.d(-g.hr, g.headY, g.hr, g.headY, '#2b2b2b', 5);
    },
  });
}

// ---------- icons (legion glyphs, simplified) ----------
const LEGIONS = [
  { n: 'I', c: '#2f6b3a', g: 'swordwing' }, { n: 'II', c: '#2a2a33', g: 'lost' }, { n: 'III', c: '#6a2f86', g: 'eagle' },
  { n: 'IV', c: '#7c8189', g: 'cog' }, { n: 'V', c: '#e9e4d8', g: 'bolt' }, { n: 'VI', c: '#5d7590', g: 'wolf' },
  { n: 'VII', c: '#d7a51e', g: 'fist' }, { n: 'VIII', c: '#1f3270', g: 'skull' }, { n: 'IX', c: '#a5171d', g: 'drop' },
  { n: 'X', c: '#3a3f46', g: 'hand' }, { n: 'XI', c: '#2a2a33', g: 'lost' }, { n: 'XII', c: '#1f3f78', g: 'maw', hi: true },
  { n: 'XIII', c: '#1e4fa3', g: 'omega' }, { n: 'XIV', c: '#8a9a72', g: 'skull2' }, { n: 'XV', c: '#9d2320', g: 'eye' },
  { n: 'XVI', c: '#2b6f69', g: 'eye2' }, { n: 'XVII', c: '#59595f', g: 'book' }, { n: 'XVIII', c: '#2f7a37', g: 'drake' },
  { n: 'XIX', c: '#1d1d22', g: 'raven' }, { n: 'XX', c: '#1f6f7a', g: 'hydra' },
];
function glyph(g, r, col) { // draw centred glyph of radius r
  const ink = INK; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const P = (pts, fill) => poly(pts.map(([x, y]) => [x * r, y * r]), fill, ink, r * .05);
  switch (g) {
    case 'swordwing': P([[-.06, -.75], [.06, -.75], [.06, .5], [-.06, .5]], '#d8dde2'); P([[-.06, .1], [-.7, -.3], [-.55, .05], [-.06, .3]], '#e8e1c8'); P([[.06, .1], [.7, -.3], [.55, .05], [.06, .3]], '#e8e1c8'); break;
    case 'lost': ctx.font = `700 ${r * 1.1}px Oswald`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#6d6d78'; ctx.fillText('?', 0, r * .05); line(-r * .6, r * .6, r * .6, -r * .6, '#6d6d78', r * .07); break;
    case 'eagle': P([[0, -.6], [.15, -.3], [.75, -.45], [.4, .15], [.12, .1], [0, .6], [-.12, .1], [-.4, .15], [-.75, -.45], [-.15, -.3]], '#d9b8ef'); break;
    case 'cog': for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; withT(Math.cos(a) * r * .55, Math.sin(a) * r * .55, 1, a, () => poly([[-r * .1, -r * .12], [r * .18, -r * .1], [r * .18, r * .1], [-r * .1, r * .12]], '#c9ced5', ink, r * .04)); } circle(0, 0, r * .55, '#c9ced5', ink, r * .05); circle(0, 0, r * .25, '#2d3035', ink, r * .04); break;
    case 'bolt': P([[.15, -.75], [-.35, .08], [-.02, .08], [-.2, .75], [.38, -.12], [.05, -.12]], '#c8232a'); break;
    case 'wolf': P([[-.5, -.55], [-.2, -.25], [.2, -.25], [.5, -.55], [.45, .05], [.15, .55], [-.15, .55], [-.45, .05]], '#c7d2dd'); circle(-r * .18, 0, r * .07, '#e9b31f'); circle(r * .18, 0, r * .07, '#e9b31f'); break;
    case 'fist': ctx.fillStyle = '#c42a1f'; ctx.strokeStyle = ink; ctx.lineWidth = r * .05; ctx.beginPath(); ctx.roundRect(-r * .45, -r * .4, r * .9, r * .8, r * .2); ctx.fill(); ctx.stroke(); for (let i = 0; i < 3; i++) line(-r * .2 + i * r * .2, -r * .4, -r * .2 + i * r * .2, -r * .05, ink, r * .04); break;
    case 'skull': case 'skull2': circle(0, -r * .12, r * .45, g === 'skull' ? '#e6e8ea' : '#d7dfc8', ink, r * .05); ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(-r * .17, -r * .12, r * .11, 0, 7); ctx.arc(r * .17, -r * .12, r * .11, 0, 7); ctx.fill(); poly([[-r * .25, r * .2], [r * .25, r * .2], [r * .2, r * .48], [-r * .2, r * .48]], g === 'skull' ? '#e6e8ea' : '#d7dfc8', ink, r * .05); if (g === 'skull') { P([[-.45, -.2], [-.85, -.45], [-.8, .05]], '#7ea0e0'); P([[.45, -.2], [.85, -.45], [.8, .05]], '#7ea0e0'); } break;
    case 'drop': P([[0, -.7], [.38, .1], [.3, .45], [0, .6], [-.3, .45], [-.38, .1]], '#e0323a'); P([[-.3, -.05], [-.85, -.45], [-.7, .15]], '#f2d6a0'); P([[.3, -.05], [.85, -.45], [.7, .15]], '#f2d6a0'); break;
    case 'hand': ctx.fillStyle = '#d8dde3'; ctx.strokeStyle = ink; ctx.lineWidth = r * .05; ctx.beginPath(); ctx.roundRect(-r * .35, -r * .1, r * .7, r * .6, r * .15); ctx.fill(); ctx.stroke(); for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.roundRect(-r * .33 + i * r * .17, -r * .6, r * .14, r * .55, r * .07); ctx.fill(); ctx.stroke(); } break;
    case 'maw': worldEaterGlyph(r); break;
    case 'omega': ctx.strokeStyle = '#e8ecf2'; ctx.lineWidth = r * .16; ctx.beginPath(); ctx.arc(0, 0, r * .4, Math.PI * .72, Math.PI * 2.28, false); ctx.stroke(); line(-r * .58, r * .36, -r * .26, r * .36, '#e8ecf2', r * .14); line(r * .26, r * .36, r * .58, r * .36, '#e8ecf2', r * .14); break;
    case 'eye': case 'eye2': ctx.fillStyle = g === 'eye' ? '#f0c64a' : '#d9efe9'; ctx.strokeStyle = ink; ctx.lineWidth = r * .05; ctx.beginPath(); ctx.moveTo(-r * .7, 0); ctx.quadraticCurveTo(0, -r * .6, r * .7, 0); ctx.quadraticCurveTo(0, r * .6, -r * .7, 0); ctx.fill(); ctx.stroke(); circle(0, 0, r * .22, g === 'eye' ? '#9d2320' : '#1a1a1a', ink, r * .04); break;
    case 'book': P([[-.6, -.4], [0, -.3], [.6, -.4], [.6, .45], [0, .55], [-.6, .45]], '#efe6cf'); line(0, -r * .3, 0, r * .55, ink, r * .04); break;
    case 'drake': P([[-.6, .2], [-.2, -.3], [.3, -.35], [.65, -.1], [.3, .05], [.5, .45], [0, .2], [-.3, .45]], '#4fbf5a'); break;
    case 'raven': P([[0, -.45], [.25, -.2], [.8, -.35], [.45, .25], [.1, .2], [0, .6], [-.1, .2], [-.45, .25], [-.8, -.35], [-.25, -.2]], '#f0f0f0'); break;
    case 'hydra': ctx.font = `700 ${r * 1.15}px Oswald`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#7fe0e6'; ctx.strokeStyle = ink; ctx.lineWidth = r * .06; ctx.strokeText('A', 0, r * .05); ctx.fillText('A', 0, r * .05); break;
  }
}
// World Eaters glyph: a fanged maw closing on a planet (original simplified design)
function worldEaterGlyph(r, col = '#b3262c') {
  const ink = INK;
  circle(0, 0, r * .42, col, ink, r * .05);
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r * .42, 0, 7); ctx.clip(); line(-r * .5, -r * .08, r * .5, r * .1, '#e0555a', r * .08); line(-r * .5, r * .18, r * .5, r * .3, '#e0555a', r * .05); ctx.restore();
  for (const s of [-1, 1]) { // upper and lower jaw arcs with teeth
    ctx.fillStyle = '#e9ecef'; ctx.strokeStyle = ink; ctx.lineWidth = r * .05;
    ctx.beginPath(); ctx.arc(0, 0, r * .78, s < 0 ? Math.PI * 1.08 : Math.PI * .08, s < 0 ? Math.PI * 1.92 : Math.PI * .92); ctx.arc(0, 0, r * .56, s < 0 ? Math.PI * 1.92 : Math.PI * .92, s < 0 ? Math.PI * 1.08 : Math.PI * .08, true); ctx.closePath(); ctx.fill(); ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const a = (s < 0 ? Math.PI * 1.2 : Math.PI * .2) + i * Math.PI * .15;
      const a1 = a - .13, a2 = a + .13, tip = i === 0 || i === 4 ? .36 : .3;
      poly([[Math.cos(a1) * r * .58, Math.sin(a1) * r * .58], [Math.cos(a2) * r * .58, Math.sin(a2) * r * .58], [Math.cos(a) * r * tip, Math.sin(a) * r * tip]], '#ffffff', ink, r * .035);
    }
  }
}
function legionIcon(L, x, y, r, o = {}) {
  const { ring = '#c99a2e', glow = 0, a = 1 } = o;
  alpha(a, () => {
    if (glow > 0) alpha(glow, () => circle(x, y, r * 1.55, rgrad(x, y, r * .6, r * 1.6, [[0, 'rgba(200,30,30,.95)'], [1, 'rgba(120,10,10,0)']])));
    withT(x, y, 1, 0, () => {
      circle(0, 0, r, L.c, INK, r * .06);
      circle(0, 0, r * .9, null, ring, r * .1);
      withT(0, 0, .82, 0, () => glyph(L.g, r, L.c));
    });
  });
}

// ---------- backgrounds ----------
function stars(seed, n, t, o = {}) {
  const r = rng(seed); const { y0 = 0, y1 = H, col = '255,255,255', size = 2.4, drift = 0 } = o;
  for (let i = 0; i < n; i++) {
    const x = (r() * W + drift * t * (0.3 + r())) % W, y = lerp(y0, y1, r()), s = size * (0.3 + r()), tw = .5 + .5 * Math.sin(t * (1 + r() * 3) + r() * 9);
    ctx.fillStyle = `rgba(${col},${(.25 + .75 * r()) * (.55 + .45 * tw)})`; ctx.fillRect(x, y, s, s);
  }
}
function sun(x, y, r, col = '#f4e2b0', halo = 'rgba(255,220,170,') {
  circle(x, y, r * 2.3, halo + '.07)'); circle(x, y, r * 1.75, halo + '.10)'); circle(x, y, r * 1.35, halo + '.16)');
  circle(x, y, r, col);
}
function desertSky(top = '#7a2f1c', mid = '#d26a32', low = '#e88c45') {
  rect(0, 0, W, H, vgrad(0, H * .62, [[0, top], [.6, mid], [1, low]]));
}
function mesas(y, col, seed, hgt = 160, outline = '#3a1c14') {
  const r = rng(seed); ctx.beginPath(); ctx.moveTo(-20, H); let x = -20; ctx.lineTo(x, y);
  while (x < W + 40) { const w = 60 + r() * 160, h = r() * hgt; ctx.lineTo(x + w * .15, y - h); ctx.lineTo(x + w * .85, y - h * (.8 + r() * .3)); ctx.lineTo(x + w, y); x += w + r() * 60; ctx.lineTo(x, y); }
  ctx.lineTo(W + 40, H); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = outline; ctx.lineWidth = 4; ctx.stroke();
}
function dust(t, seed, n, col = '255,220,180', a = .5) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const sp = 10 + r() * 30, x = (r() * W + t * sp) % (W + 40) - 20, y = (r() * H - t * sp * .3 + H * 4) % H, s = 2 + r() * 5;
    ctx.fillStyle = `rgba(${col},${a * (.3 + .7 * r()) * (.6 + .4 * Math.sin(t * 2 + i))})`; ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill();
  }
}
function snow(t, seed, n, a = .9, speed = 1) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const sp = (60 + r() * 120) * speed, sw = 20 + r() * 40, ph = r() * 9;
    const y = (r() * H + t * sp) % (H + 20) - 10, x = (r() * W + Math.sin(t * .8 + ph) * sw + t * 25) % W, s = 2 + r() * 5;
    ctx.fillStyle = `rgba(240,246,255,${a * (.4 + .6 * r())})`; ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill();
  }
}
function embers(t, seed, n, a = .9) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const sp = 80 + r() * 160, y = H - ((r() * H + t * sp) % (H + 40)), x = (r() * W + Math.sin(t * 1.5 + i) * 30) % W, s = 2 + r() * 4;
    ctx.fillStyle = `rgba(255,${80 + r() * 80 | 0},40,${a * (.4 + .6 * r())})`; ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill();
  }
}
function groundShadow(x, y, w, a = .3) { ctx.fillStyle = `rgba(0,0,0,${a})`; ctx.beginPath(); ctx.ellipse(x, y, w, w * .18, 0, 0, 7); ctx.fill(); }
function impactStar(x, y, r, a = 1, col = '#fff6d8') {
  alpha(a, () => {
    ctx.beginPath(); for (let i = 0; i < 16; i++) { const rr = i % 2 ? r * .45 : r; const ang = i * Math.PI / 8; ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr); }
    ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
  });
}
// ---------- impact effects ----------
// white core + starburst + a thin coloured ring racing outward; runs on real time from hit h
function impactBurst(x, y, t, h, r, ringCol = '#ffb36b') {
  const d = t - h; if (d < 0 || d > .5) return;
  const k = E.outC(clamp(d / .07)), fade = 1 - inv(.08, .32, d);
  alpha(fade, () => circle(x, y, r * 1.5 * k, rgrad(x, y, 0, r * 1.5, [[0, 'rgba(255,255,245,1)'], [.35, 'rgba(255,250,230,.7)'], [1, 'rgba(255,240,210,0)']])));
  impactStar(x, y, r * k, fade);
  const rq = E.outC(clamp(d / .4)); ring(x, y, r * (.6 + 1.9 * rq), ringCol, 7 * (1 - rq) + 1.5, 1 - rq);
}
// dark cracks splitting the ground (flattened for perspective), fade after a while
function groundCracks(x, y, t, h, seed, R = 170, n = 7) {
  if (t < h) return; const a = 1 - inv(h + 1.4, h + 2.6, t); if (a <= 0) return;
  const grow = E.outC(inv(h, h + .1, t)), r = rng(seed);
  ctx.save(); ctx.translate(x, y); ctx.scale(1, .3); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.fillStyle = `rgba(45,20,12,${.35 * a})`; ctx.beginPath(); ctx.ellipse(0, 0, R * .32 * grow, R * .32 * grow, 0, 0, 7); ctx.fill();
  for (let i = 0; i < n; i++) {
    let ang = (i / n) * Math.PI * 2 + r() * .6, px = 0, py = 0; const pts = [[0, 0]];
    for (let j = 0; j < 4; j++) { ang += (r() - .5) * .8; const L = R * (.55 + r() * .55) / 4 * grow; px += Math.cos(ang) * L; py += Math.sin(ang) * L; pts.push([px, py]); }
    ctx.beginPath(); pts.forEach(([u, v], j) => j ? ctx.lineTo(u, v) : ctx.moveTo(u, v));
    ctx.strokeStyle = `rgba(35,15,8,${.8 * a})`; ctx.lineWidth = 9; ctx.stroke();
    ctx.strokeStyle = `rgba(255,220,170,${.25 * a})`; ctx.lineWidth = 2.5; ctx.translate(0, 4); ctx.stroke(); ctx.translate(0, -4);
  }
  ctx.restore();
}
// chunks of ground thrown up by a heavy impact
function debris(x, y, t, h, seed, n = 12, col = '#7a4a2c', pow = 1) {
  const d = t - h; if (d < 0 || d > 1.6) return;
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const vx = (r() - .5) * 1100 * pow, vy = -(450 + r() * 800) * pow, sz = 8 + r() * 16, spin = (r() - .5) * 20;
    const tl = Math.min(d, (vy * -2) / 2600 + .001);
    const px = x + vx * tl, py = Math.min(y, y + vy * tl + 1300 * tl * tl);
    alpha(1 - inv(1, 1.6, d), () => withT(px, py, 1, spin * tl, () => poly([[-sz, -sz * .6], [sz * .8, -sz], [sz, sz * .5], [-sz * .5, sz]], col, INK, 3)));
  }
}
// ring of dust rolling out along the ground
function dustRing(x, y, t, h, R = 320, col = '235,205,170') {
  const d = t - h; if (d < 0 || d > 1.1) return;
  const q = E.outC(d / 1.1);
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; circle(x + Math.cos(a) * R * q, y + Math.sin(a) * R * .22 * q - 20, 30 + 50 * q, `rgba(${col},${.5 * (1 - q)})`); }
}
// blood pooling under a fallen body
function bloodPool(x, y, t, h, R = 150) {
  const k = E.outC(inv(h, h + 2.2, t)); if (k <= 0) return;
  ctx.fillStyle = '#6e0c10'; ctx.beginPath(); ctx.ellipse(x, y, R * k, R * .24 * k, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(200,40,40,.5)'; ctx.beginPath(); ctx.ellipse(x - R * .2 * k, y - R * .04 * k, R * .45 * k, R * .07 * k, 0, 0, 7); ctx.fill();
}
// converging white streaks around a point (manga impact lines), clear in the centre
function radialLines(cx, cy, a, seed, clear = 260) {
  if (a <= 0) return; const r = rng(seed);
  ctx.save(); ctx.globalAlpha *= a;
  for (let i = 0; i < 70; i++) {
    const ang = r() * Math.PI * 2, w = .008 + r() * .02, r0 = clear + r() * 220, r1 = 2400;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
    ctx.lineTo(cx + Math.cos(ang - w) * r1, cy + Math.sin(ang - w) * r1); ctx.lineTo(cx + Math.cos(ang + w) * r1, cy + Math.sin(ang + w) * r1); ctx.closePath();
    ctx.fillStyle = '#fffaf2'; ctx.fill();
  }
  ctx.restore();
}
// RGB split of the whole frame (used for a few frames on the heaviest hits)
let _fxA = null, _fxB = null;
function rgbSplit(px) {
  if (px < .5) return;
  if (!_fxA) { _fxA = document.createElement('canvas'); _fxA.width = W; _fxA.height = H; _fxB = document.createElement('canvas'); _fxB.width = W; _fxB.height = H; }
  const src = ctx.canvas, a = _fxA.getContext('2d'), b = _fxB.getContext('2d');
  for (const [c, col] of [[a, '#ff0000'], [b, '#00ffff']]) { c.globalCompositeOperation = 'source-over'; c.drawImage(src, 0, 0); c.globalCompositeOperation = 'multiply'; c.fillStyle = col; c.fillRect(0, 0, W, H); }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(_fxA, px, 0); ctx.drawImage(_fxB, -px, 0);
  ctx.restore();
}
function ring(x, y, r, col, lw, a = 1) { alpha(a, () => circle(x, y, r, null, col, lw)); }
function sparks(x, y, k, seed, n = 10, col = '#ffd27a', spread = 120) {
  if (k <= 0 || k >= 1) return; const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = spread * (0.4 + r() * .6) * E.outC(k);
    const x2 = x + Math.cos(a) * d, y2 = y + Math.sin(a) * d + k * k * 60;
    line(x + Math.cos(a) * d * .6, y + Math.sin(a) * d * .6 + k * k * 40, x2, y2, col, 5 * (1 - k));
  }
}
function blood(x, y, k, seed, n = 12, spread = 160) { // stylised red droplets
  if (k <= 0 || k >= 1) return; const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (r() - .5) * 2.4, sp = spread * (.5 + r() * .7);
    const x2 = x + Math.cos(a) * sp * k, y2 = y + Math.sin(a) * sp * k + 420 * k * k;
    circle(x2, y2, (5 + r() * 9) * (1 - k * .5), '#c4161c', INK, 2.5);
  }
}
