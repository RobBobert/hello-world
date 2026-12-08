// Scene choreography for "ANGRON" — every time is derived from the voiceover timeline.
'use strict';
let SCENES = [], CAPS = [], BOTS = [], CUES = [], IMPACTS = [], MUSIC = [];

function cue(t, type, g = 1, extra = {}) { CUES.push({ t: +t.toFixed(3), type, g, ...extra }); }
// o: { zoom, x, y (zoom centre), dir: [dx, dy] shove, frame: true (invert + lines) | 'lines', chroma: px }
// spit flung from a roaring mouth: droplets born over [t0, t1], thrown out in a fan, falling
function spit(mx, my, t, t0, t1, s = 1, seed = 1) {
  if (t < t0 || t > t1 + .9) return;
  for (let i = 0; i < 18; i++) {
    const r = rng(seed * 31 + i), born = t0 + r() * Math.max(.01, t1 - t0), life = .4 + r() * .35, q = (t - born) / life;
    if (q < 0 || q > 1) continue;
    const ang = -Math.PI * (.1 + .8 * r()), sp = (220 + r() * 520) * s, d = sp * life * q;
    const x = mx + Math.cos(ang) * d, y = my + Math.sin(ang) * d * .55 + 700 * s * (q * life) * (q * life) + d * .25;
    const rr = (2.5 + r() * 4.5) * s * (1 - q * .4);
    circle(x, y, rr, `rgba(236,246,255,${.9 * (1 - q)})`); circle(x - rr * .3, y - rr * .3, rr * .35, `rgba(255,255,255,${1 - q})`);
  }
}
const CUTINS = []; // hard punch-in: the camera jumps to z x around (x, y) for d seconds, then cuts back
function cutIn(t, d, x, y, z) { CUTINS.push({ t, d, x, y, z }); }
function impact(t, amp, type = 'impact', g = 1, o = {}) { IMPACTS.push({ t, amp, ...o }); if (type) cue(t, type, g); }
// a hit you can feel: swing, contact, sub, music stab, debris, crowd reaction
function hitFX(t, p = 1, o = {}) {
  if (o.swing !== false) cue(t - .11, 'swish', .5 + .5 * p);
  cue(t, o.metal ? 'metalhit' : 'crack', .6 + .5 * p);
  cue(t, 'sub', p);
  if (o.stab) cue(t, 'stab', o.stab);
  if (p > .75) cue(t + .03, 'debris', p);
  if (o.crowd) cue(t + .08, 'crowdswell', o.crowd);
}
function shakeAt(t) {
  let x = 0, y = 0;
  for (const im of IMPACTS) {
    const d = t - im.t; if (d < 0 || d > .7) continue; const k = Math.exp(-d * 9) * im.amp;
    x += Math.sin(d * 70 + im.t * 13) * k; y += Math.cos(d * 63 + im.t * 7) * k;
    if (im.dir) { const sh = im.amp * 1.4 * Math.exp(-d * 11) * Math.min(1, d * 40); x += im.dir[0] * sh; y += im.dir[1] * sh; }
  }
  return [x, y];
}
function zoomAt(t) { // quick zoom kick toward the point of impact
  let k = 0, x = 0, y = 0;
  for (const im of IMPACTS) { if (!im.zoom) continue; const d = t - im.t; if (d < 0 || d > .9) continue; const z = im.zoom * Math.min(1, d * 30) * Math.exp(-d * 6); k += z; x += (im.x ?? W / 2) * z; y += (im.y ?? H / 2) * z; }
  return k > 0 ? [x / k, y / k, k] : [W / 2, H / 2, 0];
}
function postFX(t) { // impact frames + RGB split, applied over the scene (captions stay clean)
  let chroma = 0;
  for (const im of IMPACTS) {
    const d = t - im.t; if (d < 0 || d > .5) continue;
    if (im.chroma) chroma = Math.max(chroma, im.chroma * Math.exp(-d * 7));
    if (!im.frame) continue;
    const cx = im.x ?? W / 2, cy = im.y ?? H / 2;
    if (im.frame === true && d < 2 / 30) { ctx.save(); ctx.globalCompositeOperation = 'difference'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    else if (d < 5.5 / 30 && (im.frame === 'lines' || d >= 2 / 30)) { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(200,40,40,.55)'; ctx.fillRect(0, 0, W, H); ctx.restore(); radialLines(cx, cy, 1, Math.floor(im.t * 100), 230); }
  }
  rgbSplit(chroma);
}
function scene(from, to, draw, o = {}) { SCENES.push({ from, to, draw, ...o }); }
// camera arc: the focal plane (the characters, depth 1) stays put while layers at depth d slide by ARC * (1 - d):
// far layers drift with the arc, near ones sweep against it, as when a camera circles its subject
let ARC = 0;
const react = (u, dur = .45) => (u > 0 && u < dur ? Math.sin(u / dur * Math.PI) : 0);
function depth(d, fn) { if (!ARC) return fn(); ctx.save(); ctx.translate(ARC * (1 - d), 0); fn(); ctx.restore(); }
// soft foreground: drawn out of focus (blurred) at depth d
// Foreground layers are drawn at half resolution, blurred there and stretched back up. A blur filter on the full-size
// canvas costs 20-60 ms per shape in the software rasteriser; this costs a few ms per layer. P is a margin so shapes
// that run off the frame don't fade at its edge.
let _fgA = null, _fgB = null;
function fg(d, blur, fn) {
  depth(d, () => {
    const q = 2, P = 24, w = W / q + 2 * P, h = H / q + 2 * P;
    if (!_fgA) { _fgA = document.createElement('canvas'); _fgB = document.createElement('canvas'); _fgA.width = _fgB.width = w; _fgA.height = _fgB.height = h; }
    const main = ctx, a = _fgA.getContext('2d'), b = _fgB.getContext('2d'), m = main.getTransform();
    a.setTransform(1, 0, 0, 1, 0, 0); a.globalAlpha = 1; a.globalCompositeOperation = 'source-over'; a.filter = 'none'; a.clearRect(0, 0, w, h);
    a.setTransform(m.a / q, m.b / q, m.c / q, m.d / q, m.e / q + P, m.f / q + P);
    ctx = a; try { fn(); } finally { ctx = main; }
    b.setTransform(1, 0, 0, 1, 0, 0); b.globalAlpha = 1; b.globalCompositeOperation = 'source-over'; b.clearRect(0, 0, w, h);
    b.filter = `blur(${blur / q}px)`; b.drawImage(_fgA, 0, 0); b.filter = 'none';
    main.save(); main.setTransform(1, 0, 0, 1, 0, 0); main.imageSmoothingEnabled = true; main.imageSmoothingQuality = 'medium';
    main.drawImage(_fgB, P, P, W / q, H / q, 0, 0, W, H); main.restore();
  });
}
function capGroup(t0, t1, lines) { CAPS.push({ t0, t1, lines }); }
// time each caption word from the VO: match it, in order, against the timeline's spoken words from the line's start;
// words the VO doesn't say verbatim are spaced evenly between their matched neighbours
function alignWords(text, t0) {
  const norm = w => w.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const toks = text.split(/\s+/).filter(Boolean);
  const pool = []; for (const c of TL.clips) for (const w of c.words || []) if (w.t >= t0 - .15) pool.push(w);
  pool.sort((a, b) => a.t - b.t);
  const ts = []; let j = 0;
  for (const tk of toks) {
    const n = norm(tk); let hit = -1;
    if (n) for (let k = j; k < Math.min(pool.length, j + 4); k++) if (norm(pool[k].w) === n) { hit = k; break; }
    if (hit >= 0) { ts.push(Math.max(t0, pool[hit].t)); j = hit + 1; } else ts.push(null);
  }
  if (ts[0] == null) ts[0] = t0;
  for (let i = 1; i < ts.length; i++) if (ts[i] == null) { // fill a run of misses
    let e = i; while (e < ts.length && ts[e] == null) e++;
    const a = ts[i - 1], b = e < ts.length ? ts[e] : a + .22 * (e - i + 1);
    for (let k = i; k < e; k++) ts[k] = a + (b - a) * (k - i + 1) / (e - i + 1);
    i = e - 1;
  }
  for (let i = 1; i < ts.length; i++) ts[i] = Math.max(ts[i], ts[i - 1] + .1); // aligner ties: keep words at least 0.1 s apart
  return toks.map((w, i) => ({ w, t: ts[i], next: i + 1 < ts.length ? ts[i + 1] : ts[i] + .45 }));
}
function bot(t0, t1, text, size = 78) { BOTS.push({ t0, t1, text, size }); }

function buildAll() {
  SCENES = []; CAPS = []; BOTS = []; CUES = []; IMPACTS = []; MUSIC = [];
  const T = {};
  T.slider = 2.4;
  T.planet = ct('c2') - 0.4;
  T.pod = ct('c4') - 0.25;
  T.sold = ct('c6') - 0.25;
  T.arena = ct('c7') - 0.3;
  T.masters = ct('c9') - 0.24;
  T.oeno = ct('o1') - 0.2;
  T.surgery = ct('c10') - 0.3;
  T.frenzy = ct('o4') - 0.12;
  T.pain = ct('c11') - 0.3;
  T.revolt = ct('c13') - 0.35;
  T.mount = ct('c16') - 0.35;
  T.army = ct('c18') - 0.3;
  T.family = ct('c19') - 0.15;
  T.emperor = ct('c20') - 0.35;
  T.refuse = ct('c22') - 0.3;
  T.tele = ct('c24') - 0.3;
  T.hall = ct('c26') - 0.35;
  T.sons = ct('c28') - 0.4;
  T.name = ct('c30') - 0.35;
  T.we = ct('c31') - 0.1;
  T.end = ct('c32') - 0.3;
  T.fin = TL.duration;
  window.T = T;

  MUSIC = [
    [0, T.slider, 'alarm'], [T.slider, T.planet, 'slider'], [T.planet, T.pod, 'planet'], [T.pod, T.arena, 'story'],
    [T.arena, T.masters, 'arena'], [T.masters, T.oeno, 'nails'], [T.oeno, ct('o2') - .12, 'order'], [ct('o2') - .12, ce('o2') + .2, 'memory'], [ce('o2') + .2, T.surgery, 'order'], [T.surgery, T.frenzy, 'nails'], [T.frenzy, T.pain, 'frenzy'], [T.pain, T.revolt, 'pain'], [T.revolt, T.mount, 'revolt'],
    [T.mount, T.army, 'snow'], [T.army, T.emperor, 'army'], [T.emperor, T.tele, 'emperor'], [T.tele, T.hall, 'loss'],
    [T.hall, T.name, 'ship'], [T.name, T.end, 'legion'], [T.end, T.fin, 'end'],
  ].map(([t0, t1, m]) => ({ t0: +t0.toFixed(3), t1: +t1.toFixed(3), m }));

  // ================= 0. DISTRESS SIGNAL =================
  const tgt = [742, 1000];
  for (const t of [0.05, 0.55, 1.05]) cue(t, 'alarm');
  cue(1.4, 'whoosh', 1); cue(2.32, 'boom', .8);
  scene(0, T.slider, (t) => {
    rect(0, 0, W, H, '#06080e'); stars(11, 260, t);
    const k = inv(1.45, 2.4, t), z = lerp(1, 9, E.inC(k));
    const px = lerp(W / 2, tgt[0], E.io(Math.min(1, k * 1.6))), py = lerp(H / 2, tgt[1], E.io(Math.min(1, k * 1.6)));
    save(); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-px, -py);
    galaxyMap(t);
    // reticle
    const pr = (t * 1.3) % 1;
    ring(tgt[0], tgt[1], 20 + pr * 80, '#e3342b', 4, 1 - pr);
    ring(tgt[0], tgt[1], 20 + ((pr + .5) % 1) * 80, '#e3342b', 4, 1 - (pr + .5) % 1);
    const b = 26, bl = 12; ctx.strokeStyle = '#e3342b'; ctx.lineWidth = 4;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.beginPath(); ctx.moveTo(tgt[0] + sx * b, tgt[1] + sy * (b - bl)); ctx.lineTo(tgt[0] + sx * b, tgt[1] + sy * b); ctx.lineTo(tgt[0] + sx * (b - bl), tgt[1] + sy * b); ctx.stroke(); }
    circle(tgt[0], tgt[1], 6, '#ff4436');
    restore();
    // title
    const blink = (Math.floor(t / .5) % 2 === 0) ? 1 : .82;
    alpha(1 - k * 2, () => {
      line(90, 610, 990, 610, 'rgba(227,52,43,.8)', 3, 'butt'); line(90, 1330, 990, 1330, 'rgba(227,52,43,.8)', 3, 'butt');
      capText('DISTRESS SIGNAL', W / 2, 470, 118, '#e3342b', { a: blink });
      serifText('ASTROPATHIC CHOIR · PRIORITY VERMILION', W / 2, 1380, 28, '#c9a65a', .9, 700, 2);
    });
    flash(inv(2.22, 2.4, t), '#fff');
  });

  // ================= 1. LEGION SLIDER =================
  const sL = T.slider + .05, sLand = T.slider + 3.8, pStart = 5, pEnd = 31; // lands on index 31 = XII (11 + 20)
  const sliderP = t => lerp(pStart, pEnd, E.outQuart(inv(sL, sLand, t)));
  for (let i = pStart + 1; i <= pEnd; i++) { // tick each time an icon passes centre
    let lo = sL, hi = sLand; for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; if (sliderP(m) < i - .0001) lo = m; else hi = m; }
    cue(hi, 'tick', i === pEnd ? 1.2 : .7);
  }
  cue(sLand + .02, 'lock', 1); cue(T.planet - .9, 'riser', .9); cue(T.planet, 'boom', 1);
  scene(T.slider, T.planet, (t) => {
    rect(0, 0, W, H, '#06080e'); stars(12, 160, t);
    const p = sliderP(t), cy = 1010, sp = 250;
    const zk = inv(T.planet - .95, T.planet - .1, t), z = lerp(1, 10, E.inC(zk));
    save(); ctx.translate(W / 2, cy); ctx.scale(z, z); ctx.translate(-W / 2, -cy);
    for (let i = Math.floor(p) - 4; i <= Math.ceil(p) + 4; i++) {
      const L = LEGIONS[((i % 20) + 20) % 20], d = i - p, x = W / 2 + d * sp;
      const near = Math.max(0, 1 - Math.abs(d)), r = 78 + 52 * E.io(near);
      const landed = t > sLand && i === pEnd;
      const a = clamp(1.3 - Math.abs(d) * .32) * (zk > 0 && i !== pEnd ? 1 - zk * 3 : 1);
      const pulse = landed ? 1 + .06 * Math.sin((t - sLand) * 9) * Math.exp(-(t - sLand) * 1.5) : 1;
      legionIcon(L, x, cy, r * pulse, { a, ring: near > .5 ? '#e0b23c' : '#8a6a2a', glow: landed ? E.outC(inv(sLand, sLand + .35, t)) : 0 });
      alpha(a * (landed ? 0 : 1), () => { ctx.font = `600 ${near > .5 ? 40 : 30}px Oswald`; ctx.textAlign = 'center'; ctx.fillStyle = near > .5 ? '#e0b23c' : '#8d8778'; ctx.fillText(L.n, x, cy + r + 52); });
    }
    restore();
    if (t > sLand) {
      const k1 = inv(sLand + .1, sLand + .35, t), k2 = inv(sLand + .35, sLand + .6, t);
      alpha(1 - zk * 4, () => {
        capText('XII · ANGRON', W / 2, cy + 175, 84, CAP_GOLD, { a: k1, sc: lerp(1.3, 1, E.back(k1)) });
        serifText('THE WORLD EATERS', W / 2, cy + 300, 46, '#e6dfd2', k2, 700, 4);
      });
    }
    flash(E.inQ(inv(T.planet - .3, T.planet, t)) * .95, '#b0121a');
  });

  // ================= 2. NUCERIA =================
  scene(T.planet, T.pod, (t, lt) => {
    rect(0, 0, W, H, '#05070d'); stars(13, 240, t, { drift: 4 });
    const zk = E.io(inv(ct('c3'), ct('c3') + 3.8, t));
    const pr = 310 * E.outC(inv(T.planet, T.planet + 1.3, t)) + 10;
    const pxz = lerp(540, 690, zk), pyz = lerp(1080, 1280, zk), zz = lerp(1, 1.75, zk);
    save(); ctx.translate(540, 1080); ctx.scale(zz, zz); ctx.translate(-pxz, -pyz);
    // orbit + moon behind
    ctx.save(); ctx.translate(540, 1080); ctx.rotate(-.18);
    ctx.strokeStyle = 'rgba(214,170,74,.55)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.55, pr * .42, 0, 0, 7); ctx.stroke();
    const ma = t * .35 + 2; const mx = Math.cos(ma) * pr * 1.55, my = Math.sin(ma) * pr * .42;
    ctx.restore();
    planet(540, 1080, pr, t, { base: ['#c58955', '#7b4527'], land: '#5e341d', seed: 4 });
    const mpos = [540 + Math.cos(-.18) * mx - Math.sin(-.18) * my, 1080 + Math.sin(-.18) * mx + Math.cos(-.18) * my];
    if (Math.sin(ma) > 0) planet(mpos[0], mpos[1], 26, t, { base: ['#b8b2a6', '#5e5a55'], land: '#7a756e', seed: 9 });
    // Desh'ea marker
    const mk = inv(ct('c3') + .4, ct('c3') + .9, t);
    if (mk > 0) {
      const cx = 690, cy2 = 1280 - 40;
      for (let i = 0; i < 3; i++) { const q = ((t * .8) + i / 3) % 1; ring(cx, cy2, 10 + q * 70, '#e3342b', 3, (1 - q) * mk); }
      alpha(mk, () => {
        circle(cx, cy2, 13, '#e3342b', INK, 3); ctx.beginPath(); ctx.ellipse(cx, cy2, 7, 4, 0, 0, 7); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
        ctx.font = '600 30px Oswald'; ctx.textAlign = 'left'; ctx.fillStyle = '#efe5cf'; ctx.strokeStyle = '#120a08'; ctx.lineWidth = 6; ctx.strokeText("DESH'EA", cx + 26, cy2 - 30); ctx.fillText("DESH'EA", cx + 26, cy2 - 30);
        line(cx + 8, cy2 - 8, cx + 24, cy2 - 26, '#efe5cf', 2.5);
      });
    }
    restore();
    // title
    const tk = inv(ct('c2') - .05, ct('c2') + .35, t), tout = 1 - inv(ct('c3') + .6, ct('c3') + 1.1, t);
    serifText('NUCERIA', W / 2, 600 + (1 - E.outC(tk)) * 30, 104, '#e8dfcf', tk * tout, 700, 8);
    serifText('WHERE THE TWELFTH PRIMARCH FELL', W / 2, 690, 30, '#c9a65a', inv(ct('c2') + .3, ct('c2') + .8, t) * tout, 700, 3);
    flash(1 - inv(T.planet, T.planet + .35, t), '#b0121a');
  }, { vig: .5 });
  cue(ct('c2') - .05, 'hit', .6); cue(ct('c3') + .45, 'ping', .7);

  // ================= 3. THE POD =================
  const podFall0 = T.pod + .05, podHit = T.pod + .85;
  cue(podFall0, 'whoosh', 1.2); cue(podHit, 'sub', 1.1); cue(podHit + .03, 'debris', 1.2); impact(podHit, 30, 'boom', 1.3, { zoom: .08, x: 690, y: 1340, chroma: 8, dir: [0, 1] });
  const slav = ct('c5') - .1;
  cue(slav, 'chain', .7);
  scene(T.pod, T.sold, (t, lt) => {
    rect(0, 0, W, H, vgrad(0, H * .72, [[0, '#1a1330'], [.55, '#5e2a40'], [1, '#c45a38']]));
    stars(14, 120, t, { y1: H * .45 });
    sun(820, 900, 120, '#f1c08a', 'rgba(255,190,140,');
    mesas(1030, '#3b2232', 21, 190);
    mesas(1120, '#2b1824', 22, 120, '#1a0e14');
    rect(0, 1150, W, H - 1150, vgrad(1150, H, [[0, '#4a2d27'], [1, '#22140f']]));
    texFill('sand', 0, 1150, W, H - 1150, .8);
    line(0, 1152, W, 1152, '#1a0e0c', 5);
    const g = 1400; // ground line for figures
    { const fl = .8 + .2 * Math.sin(t * 13) * Math.sin(t * 7.3);
      setLight(t >= podHit ? { x: 690, y: 1320, col: '255,150,70', shade: '60,20,50', k: .55, rim: .75 * fl, pool: { r: 750, a: .22 * fl, dark: '110,80,130' }, cast: { a: .45 * fl, flat: .22 } }
        : { x: 820, y: 900, col: '255,190,140', shade: '60,25,60', k: .45, rim: .45, cast: { a: .3, flat: -.22 } }); }
    fogBand(1330, 150, t, '200,110,90', .22, 14, 3);
    // falling pod
    const fk = inv(podFall0, podHit, t);
    const sx = 1100, sy = -150, ex = 690, ey = g - 64;
    if (t < podHit) {
      const kk = E.inQ(fk), x = lerp(sx, ex, kk), y = lerp(sy, ey, kk), ang = Math.atan2(ey - sy, ex - sx);
      for (let i = 0; i < 14; i++) { const q = i / 14, tx = x - Math.cos(ang) * q * 520, ty = y - Math.sin(ang) * q * 520; circle(tx, ty, 34 * (1 - q), `rgba(255,${180 - i * 8},80,${.5 * (1 - q)})`); }
      withT(x, y, 1.6, ang + Math.PI / 2, () => podShape(0, 0, 1, true));
    } else {
      // crater, smoke, pod
      ctx.fillStyle = '#1e110d'; ctx.beginPath(); ctx.ellipse(ex, g - 6, 250, 44, 0, 0, 7); ctx.fill();
      withT(ex, g - 84, 1.6, .32, () => podShape(0, 0, 1, false, inv(T.pod + 1.5, T.pod + 1.9, t)));
      for (let i = 0; i < 7; i++) { const q = ((t - podHit) * .35 + i / 7) % 1; circle(ex - 30 + Math.sin(i * 3 + t) * 30, g - 80 - q * 420, 30 + q * 50, `rgba(70,50,55,${.45 * (1 - q)})`, null); }
      const dk = inv(podHit, podHit + 1.2, t);
      if (dk < 1) for (let i = 0; i < 10; i++) { const a = Math.PI + i / 9 * Math.PI; circle(ex + Math.cos(a) * dk * 340, g - 20 + Math.sin(a) * dk * 120, 40 + dk * 60, `rgba(120,85,70,${.6 * (1 - dk)})`); }
      ring(ex, g - 20, E.outC(inv(podHit, podHit + .5, t)) * 520, '#ffd9a0', 10, 1 - inv(podHit, podHit + .5, t));
      groundCracks(ex, g - 4, t, podHit, 91, 300, 9); debris(ex, g - 20, t, podHit, 92, 16, '#4a2d27', 1.1);
    }
    // child
    const ck = inv(T.pod + 1.6, T.pod + 2.0, t);
    if (ck > 0) {
      const scared = t > slav + .3;
      const [lkx, lky] = saccade(t, 3, 1, scared ? .32 : .95);
      const fig = angronFig({ age: 'child', mood: scared ? 'worried' : 'calm', look: lkx, lookY: lky * .6, brow: scared ? -1 : -.15, aL: -14, aR: 14 });
      groundShadow(390, g, 115);
      drawFig(fig, 390 - (scared ? E.io(inv(slav + .3, slav + .9, t)) * 40 : 0), g, 1.9 * lerp(.7, 1, E.back(ck)), { a: ck });
    }
    // slavers
    if (t > slav) {
      const k = E.outC(inv(slav, slav + 1.3, t));
      const lantern = (f, hx, hy) => { f.limb(hx, hy, hx, hy + 30, 4, '#3a2a20'); f.rr(hx - 14, hy + 30, 28, 34, 6, '#ffcf6a'); f.glow(c => { c.globalAlpha = .45; c.fillStyle = '#ffd27a'; c.beginPath(); c.arc(hx, hy + 47, 60, 0, 7); c.fill(); }); };
      const chainIt = (f, hx, hy) => propChain(f, hx, hy, hx + 40, hy + 80, 18, 7);
      drawFig(slaverFig({ aR: 40, step: Math.sin(t * 8 + 2) * (1 - k) }), lerp(1420, 1010, k), g - 50, 1.5, { flip: true });
      drawFig(slaverFig({ aR: 35, itemR: { fn: lantern }, step: Math.sin(t * 8) * (1 - k) }), lerp(-240, 90, k), g + 20, 1.75);
      drawFig(slaverFig({ aL: -50, itemL: { fn: chainIt }, step: Math.sin(t * 8 + 1) * (1 - k) }), lerp(1300, 860, k), g + 30, 1.8, { flip: true });
    }
    flash(.8 * (1 - inv(podHit, podHit + .35, t)) * (t > podHit ? 1 : 0), '#ffe6c0');
  }, { vig: .55, dust: ['255,200,170', 30] });

  // ================= 4. SOLD TO THE PITS =================
  const gate0 = ct('c6') + .6;
  cue(gate0, 'gate', .9); cue(T.sold + .2, 'chain', .6);
  scene(T.sold, T.arena, (t, lt) => {
    desertSky('#8a3a1e', '#d97a3c', '#efa055');
    sun(250, 420, 110);
    setLight({ x: 250, y: 420, col: '255,220,160', shade: '90,40,40', k: .45, rim: .5, cast: { a: .32, flat: -.26 } });
    godRays(250, 420, t, .55, '255,220,160', 7, .45, 2000, Math.PI / 2 - .55);
    mesas(1000, '#9a4f2c', 31, 120, '#5a2a18');
    // arena facade
    const fy = 560, fh = 680;
    rect(0, fy, W, fh, vgrad(fy, fy + fh, [[0, '#b77447'], [1, '#8a4f2f']]));
    texFill('stone', 0, fy, W, fh, 1);
    line(0, fy, W, fy, INK, 6);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 7; i++) { const x = 20 + i * 155, y = fy + 50 + r * 230; ctx.fillStyle = '#4a2617'; ctx.beginPath(); ctx.roundRect(x, y, 110, 170, [55, 55, 6, 6]); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke(); }
    rect(0, fy + 470, W, 18, '#6e3c22');
    // banners
    for (const bx of [170, 910]) { poly([[bx - 60, fy + 30], [bx + 60, fy + 30], [bx + 60, fy + 360], [bx, fy + 320], [bx - 60, fy + 360]], '#5b2d82', INK, 4); circle(bx, fy + 150, 34, '#d8ae3d', INK, 3); }
    // gate
    const gx = 540, gw = 400, gy = fy + 230;
    ctx.fillStyle = '#1b0e09'; ctx.beginPath(); ctx.roundRect(gx - gw / 2, gy, gw, fy + fh - gy, [150, 150, 0, 0]); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.stroke();
    const lift = E.io(inv(gate0, gate0 + 1.2, t)) * 440;
    ctx.save(); ctx.beginPath(); ctx.roundRect(gx - gw / 2, gy, gw, fy + fh - gy, [150, 150, 0, 0]); ctx.clip();
    for (let i = 0; i < 9; i++) line(gx - gw / 2 + 28 + i * 43, gy - lift, gx - gw / 2 + 28 + i * 43, fy + fh - lift, '#5d6168', 10, 'butt');
    for (let j = 0; j < 6; j++) line(gx - gw / 2, gy + 70 + j * 75 - lift, gx + gw / 2, gy + 70 + j * 75 - lift, '#5d6168', 9, 'butt');
    ctx.restore();
    rect(0, fy + fh, W, H - fy - fh, vgrad(fy + fh, H, [[0, '#d9995a'], [1, '#a9653a']]));
    line(0, fy + fh, W, fy + fh, INK, 5);
    // walk toward gate
    const g = 1470, wk = inv(T.sold, T.arena + .2, t);
    const cx = lerp(110, 360, wk), sxl = lerp(440, 720, wk);
    groundShadow(cx, g, 110); groundShadow(sxl, g, 125);
    const [lkx, lky] = saccade(t, 9, .6, 1.1);
    const child = angronFig({ age: 'child', mood: 'sad', shackles: true, aL: 35, aR: -35, step: Math.sin(t * 7) * .8, look: lkx, lookY: .5 + lky * .8 });
    drawFig(child, cx, g, 1.9);
    const sl = slaverFig({ aL: -70, step: Math.sin(t * 7 + 1) });
    drawFig(sl, sxl, g, 1.8);
    // chain from slaver hand to child's wrists
    const hand = [sxl + sl.geo.handL[0] * 1.8, g + sl.geo.handL[1] * 1.8];
    const cw = [cx + (child.geo.handL[0] + child.geo.handR[0]) / 2 * 1.9, g + child.geo.handR[1] * 1.9];
    ctx.save(); for (let i = 0; i <= 12; i++) { const k = i / 12, x = lerp(cw[0], hand[0], k), y = lerp(cw[1], hand[1], k) + Math.sin(k * Math.PI) * 40; ctx.beginPath(); ctx.ellipse(x, y, i % 2 ? 13 : 8, i % 2 ? 8 : 13, 0, 0, 7); ctx.strokeStyle = '#9aa3ad'; ctx.lineWidth = 6; ctx.stroke(); } ctx.restore();
  }, { vig: .5, dust: ['255,225,190', 40] });

  // ================= 5. THE ARENA =================
  // Tempo of a real exchange: parry, parry, counter, the charge met with a fist, the chain, the axe.
  const hA = wt('c7', 'blood') + .07, hB = hA + .42, hC = hB + .45;
  const m1 = wt('c8', 'gave') + .18, hit1 = wt('c8', 'rivers') + .03;
  const m2 = hit1 + .72, hit2 = m2 + .36, m3 = hit2 + .62, hit3 = m3 + .52, rip = hit3 + 1.05;
  const pulseAt = tt => tt < hit3 + .05 || tt > rip + .25 ? 0 : Math.exp(-((tt - hit3 - .05) % .34) * 13) * Math.pow(.86, Math.floor((tt - hit3 - .05) / .34));
  const AST = [[hA, .05], [hB, .05], [hC, .08], [hit1, .1], [hit2, .08], [hit3, .17]];
  cutIn(hit1, .2, 700, 1120, 1.5); cutIn(hit3 + .04, .3, 660, 1150, 1.55); cutIn(rip, .22, 660, 1130, 1.4);
  [T.arena + .2, T.arena + .72].forEach(ft => cue(ft, 'foot', 1)); [m1 + .08, m1 + .15, m1 + .22].forEach(ft => cue(ft, 'foot', .9));
  [hA - .12, hB - .12, hC - .26, hit1 - .26, m2 + .1, m3 + .12, rip + .06].forEach(rt => cue(rt, 'rattle', 1.2));
  cue(m3 + .25, 'foot', 1.5); cue(rip + .5, 'motif', .9);
  cue(T.arena + .1, 'crowd', 1, { dur: T.masters - T.arena });
  hitFX(hA, .35, { metal: 1, stab: .45, crowd: .35 }); impact(hA, 8, null, 0, { zoom: .025, x: 560, y: 1140 });
  hitFX(hB, .4, { metal: 1, stab: .5, crowd: .4 }); impact(hB, 8, null, 0, { zoom: .025, x: 550, y: 1130 });
  hitFX(hC, .65, { metal: 1, stab: .7, crowd: .6 }); impact(hC, 16, null, 0, { zoom: .045, dir: [1, 0], x: 650, y: 1200 }); 
  cue(m1, 'whoosh', .8); hitFX(hit1, .9, { stab: .9, crowd: .8 }); impact(hit1, 24, null, 0, { zoom: .07, dir: [1, 0], x: 740, y: 1170, chroma: 6 }); 
  cue(m2 + .12, 'chainswing', .9); hitFX(hit2, .75, { metal: 1, swing: false, stab: .8, crowd: .7 }); impact(hit2, 18, null, 0, { zoom: .045, x: 760, y: 1200 });
  cue(m3 + .2, 'whoosh', 1.1); cue(m3 - .02, 'roll', .9, { dur: hit3 - m3 - .2 }); cue(hit3 - .2, 'gap', 1, { dur: .2 }); hitFX(hit3, 1.35, { stab: 1.3, crowd: .7 }); cue(hit3 + .02, 'gore', 1); [0, 1, 2].forEach(k => cue(hit3 + .05 + k * .34, 'spurt', .8 * Math.pow(.86, k))); cue(rip - .02, 'rip', 1.2); cue(rip + .08, 'cheer', 1.5, { dur: 2.6 }); cue(rip + .6, 'bodyfall', 1);
  impact(rip, 16, null, 0, { zoom: .045, dir: [-1, 0], x: 720, y: 1150, chroma: 6 }); impact(hit3, 36, null, 0, { zoom: .13, dir: [1, .35], x: 760, y: 1180, frame: true, chroma: 16 }); cue(hit3 + .01, 'snap', .9);
  // gladiator channels (flipped figure: positive rot = leaning back, away from Angron)
  const G_X = [[0, 860], [hA - .32, 875], [hA, 720, E.inQ], [hA + .25, 785, E.outC], [hB - .25, 790], [hB, 700, E.inQ], [hB + .2, 760, E.outC], [hC - .1, 750], [hC + .4, 890, E.outC], [m1 - .22, 885], [m1, 915], [hit1, 760, E.inQ], [hit1 + .45, 870, E.outC], [hit2, 870], [hit2 + .4, 895, E.outC], [m3, 840], [m3 + .4, 780, E.io], [hit3, 770]];
  const G_ROT = [[0, 0], [hA - .32, .08], [hA, -.14, E.inQ], [hA + .25, 0], [hB - .25, .06], [hB, -.14, E.inQ], [hB + .2, 0], [hC - .02, .04], [hC + .12, .24, E.outC], [hC + .4, .04], [m1 - .22, 0], [m1, .16], [m1 + .06, -.2, E.outC], [hit1, -.24], [hit1 + .12, .42, E.outC], [hit1 + .5, .1], [hit2, 0], [hit2 + .1, .3, E.outC], [hit2 + .5, .04]];
  const G_SY = [[0, 1], [m1 - .22, 1], [m1, .92], [m1 + .08, 1.04], [hit1, 1]];
  const G_AR = [[0, 70], [hA - .32, 40], [hA, 92, E.inQ], [hA + .25, 125, E.outC], [hB - .25, 45], [hB, 92, E.inQ], [hB + .2, 115, E.outC], [hC - .1, 60], [m1 - .22, 50], [m1, 38], [hit1 - .1, 92], [hit1 + .2, 135, E.outC], [m2, 80], [m3, 80], [m3 + .25, 150, E.outC]];
  const G_BR = [[0, 30], [hA - .32, 85, E.outC], [hA, 4, E.inQ], [hA + .25, 30], [hB - .25, 88, E.outC], [hB, 4, E.inQ], [hB + .2, 30], [hC - .1, 30], [m1, 40], [hit1 - .1, 10], [hit1 + .2, 50, E.outC], [m2, 30], [m3, 30], [m3 + .25, 60, E.outC]];
  const G_SP = [[0, 100], [hA - .32, 110], [hA, 90, E.inQ], [hA + .25, 150, E.outC], [hB - .25, 110], [hB, 90, E.inQ], [hB + .2, 145, E.outC], [hC - .1, 100], [m1, 100], [hit1 - .1, 90], [hit1 + .2, 160, E.outC], [m2, 100], [m3, 100], [m3 + .25, 78, E.outC]];
  const G_AL = [[0, -25], [hC - .2, -25], [hC - .05, 70, E.outC], [hC + .4, 40], [m1, -20], [hit1, -30], [hit1 + .2, -70, E.outC], [m2, 35], [hit2, 35]];
  const G_LEG = [[0, { c: .15, st: 1.2, fR: [0, 0], fL: [0, 0] }], [hA - .32, { c: .25, fR: [-4, 0], fL: [-14, 0] }], [hA, { c: .45, fR: [34, 0], fL: [-20, 0] }, E.inQ], [hA + .25, { c: .25, fR: [12, 0], fL: [-8, 0] }],
    [hB - .25, { c: .25, fR: [0, 0], fL: [-14, 0] }], [hB, { c: .5, fR: [36, 0], fL: [-22, 0] }, E.inQ], [hB + .2, { c: .25, fR: [12, 0], fL: [-8, 0] }],
    [hC - .1, { c: .2 }], [hC + .12, { c: .5, st: 1.5, fR: [26, 0], fL: [-6, 0] }, E.outC], [hC + .4, { c: .3, st: 1.2, fR: [12, 0], fL: [-8, 0] }],
    [m1 - .22, { c: .2 }], [m1, { c: .7, fR: [10, 0], fL: [-24, 0] }], [m1 + .1, { c: .35, fR: [10, 0], fL: [-8, 0] }], [hit1, { c: .4, fR: [28, 10], fL: [-10, 0] }, E.outC], [hit1 + .45, { c: .35, fR: [20, 0], fL: [-8, 0] }],
    [hit2, { c: .3 }], [hit2 + .1, { c: .45, fR: [16, 6], fL: [-14, 0] }, E.outC], [hit2 + .4, { c: .3, fR: [10, 0], fL: [-6, 0] }], [m3, { c: .35, st: 1.35 }], [hit3 - .1, { c: .45 }]];
  // Angron channels (positive rot = leaning into the blow)
  const A_X = [[0, 230], [hA - .4, 300], [hA, 318], [hB, 330], [hC - .15, 330], [hC, 425, E.inQ], [hC + .3, 395, E.outC], [m1, 380], [hit1 - .13, 370], [hit1, 420, E.inQ], [hit1 + .3, 405], [m2 - .1, 340], [m2, 330], [hit2, 350], [m3, 340], [m3 + .22, 330], [hit3, 390, E.io], [hit3 + .25, 372], [rip - .12, 376], [rip + .1, 322, E.outC], [rip + .5, 332]];
  const A_ROT = [[0, .06], [hA - .1, .06], [hA, -.05], [hA + .2, .04], [hB, -.05], [hB + .2, .04], [hC - .2, -.08], [hC, .2, E.inQ], [hC + .3, .06], [hit1 - .13, -.08], [hit1, .22, E.inQ], [hit1 + .3, .06], [m2 + .2, -.14], [hit2, .12, E.inQ], [hit2 + .3, .04], [m3 + .22, .12], [hit3 - .1, .1], [hit3, .3, E.inQ], [hit3 + .35, .08], [rip - .1, .14], [rip + .08, -.24, E.outC], [rip + .45, 0]];
  const A_AR = [[0, 25], [hA - .12, 25], [hA, 125, E.outQ], [hA + .2, 60], [hB - .12, 60], [hB, 130, E.outQ], [hB + .2, 70], [hC - .3, 150, E.outC], [hC - .14, 158], [hC, 70, E.inQ], [hC + .3, 40], [m1, 30], [hit1 - .24, 105, E.outC], [hit1 - .1, 112], [hit1, 100, E.inQ], [hit1 + .3, 50], [m2, 30], [hit2 + .3, 30], [m3, 40], [m3 + .22, 178, E.outC], [hit3 - .09, 178], [hit3, 95, E.inQ], [hit3 + .15, 90, E.outC], [rip - .1, 94], [rip, 62, E.inQ], [rip + .12, 42, E.outC], [rip + .35, 50], [rip + .55, 150, E.back]];
  // elbow: blocks fold the forearm across, wind-ups cock the axe behind (negative = forearm turns back past the upper arm), strikes snap straight at contact
  const A_BR = [[0, 15], [hA - .12, 15], [hA, 48, E.outQ], [hA + .2, 22], [hB - .12, 22], [hB, 50, E.outQ], [hB + .2, 22], [hC - .3, -20, E.outC], [hC - .14, -28], [hC, 4, E.inQ], [hC + .3, 18],
    [m1, 18], [hit1 - .24, -72, E.outC], [hit1 - .1, -80], [hit1, 2, E.inQ], [hit1 + .3, 20], [m2, 18], [m3, 18], [m3 + .22, -25, E.outC], [hit3 - .09, -34], [hit3, 0, E.inQ], [hit3 + .15, 6], [rip - .12, 4], [rip, 58, E.inQ], [rip + .15, 30], [rip + .35, 20], [rip + .55, -40, E.back]];
  const A_BL = [[0, 12], [m2, 12], [m2 + .2, -60, E.outC], [hit2, 0, E.inQ], [hit2 + .3, 20], [m3, 12], [rip + .35, 20], [rip + .55, 30, E.back]];
  const A_AL = [[0, -20], [m2, -20], [m2 + .2, -110, E.outC], [hit2, 95, E.inQ], [hit2 + .3, 30], [m3, -20], [m3 + .22, -40], [m3 + .4, -70], [hit3, -35], [rip - .1, -60], [rip + .1, -20, E.outC], [rip + .35, -30], [rip + .55, -142, E.back]];
  const A_SY = [[0, 1], [m3, 1], [m3 + .2, .9, E.outC], [m3 + .3, 1.08, E.outC], [hit3 - .1, 1], [hit3, .91, E.inQ], [hit3 + .3, 1, E.back]];
  // footwork: c = crouch, st = stance width, fR/fL = [forward, lift] foot offsets (figure units; +x is toward the gladiator)
  const A_LEG = [[0, { c: 0, st: 1, fR: [0, 0], fL: [0, 0] }], [hA - .4, { c: 0 }], [hA - .14, { c: .22, st: 1.3 }],
    [hA, { c: .38, fR: [8, 0] }, E.outC], [hA + .2, { c: .22, fR: [4, 0] }], [hB - .12, { c: .22 }], [hB, { c: .4, fR: [10, 0] }, E.outC], [hB + .2, { c: .22, fR: [4, 0] }],
    [hC - .22, { c: .32, fR: [0, 0], fL: [-8, 0] }], [hC, { c: .58, fR: [36, 0], fL: [-24, 0] }, E.inQ], [hC + .3, { c: .3, fR: [16, 0], fL: [-10, 0] }],
    [m1, { c: .2, fR: [8, 0], fL: [-4, 0] }], [hit1 - .13, { c: .32, fR: [2, 0], fL: [-14, 0] }], [hit1, { c: .62, fR: [40, 0], fL: [-28, 0] }, E.inQ], [hit1 + .3, { c: .3, fR: [14, 0], fL: [-10, 0] }],
    [m2, { c: .2, fR: [6, 0], fL: [-6, 0] }], [m2 + .2, { c: .38, fR: [24, 0], fL: [-20, 0] }, E.outC], [hit2, { c: .3, fR: [28, 0], fL: [-14, 0] }, E.inQ], [hit2 + .3, { c: .2, fR: [10, 0], fL: [-8, 0] }],
    [m3, { c: .2, st: 1.3 }], [m3 + .2, { c: 1, st: 1.55, fR: [6, 0], fL: [-6, 0] }, E.outC], [m3 + .3, { c: -.15, st: 1, fR: [10, -8], fL: [-12, -10] }, E.outC],
    [m3 + .48, { c: 0, fR: [38, 28], fL: [-34, 6] }, E.outC], [hit3 - .08, { fR: [26, 4], fL: [-24, 0], st: 1.3 }], [hit3, { c: 1, st: 1.75, fR: [10, 0], fL: [-6, 0] }, E.inQ],
    [hit3 + .35, { c: .55, st: 1.5 }, E.outC], [hit3 + .7, { c: .4, st: 1.5, fR: [14, 0], fL: [-16, 0] }], [rip - .1, { c: .45, fR: [18, 0], fL: [-20, 0] }],
    [rip + .1, { c: .5, fR: [0, 0], fL: [-34, 0] }, E.outC], [rip + .5, { c: .3, st: 1.35, fR: [0, 0], fL: [-10, 0] }]];
  const ARG = 1480, AS = 1.9;
  const angronPose = (ta) => {
    const lk = inv(m3 + .24, hit3, ta), x = kf(ta, A_X), y = ARG - Math.sin(lk * Math.PI) * 280 * (lk < 1 ? 1 : 0);
    const sy = kf(ta, A_SY), rot = kf(ta, A_ROT), aR = kf(ta, A_AR), aL = kf(ta, A_AL), bR = kf(ta, A_BR), bL = kf(ta, A_BL);
    const roar = ta > rip + .3, rj = E.outC(inv(rip + .3, rip + .41, ta)), stuck = ta > hit3 - .004 && ta < rip;
    const mood = ta > hC - .25 ? 'rage' : 'angry';
    const L = kfo(ta, A_LEG), vx = (x - kf(ta - .06, A_X)) / .06, air = lk > 0 && lk < 1;
    const fig = angronFig({ age: 'adult', mood, mouth: roar ? 'roar' : undefined, jaw: rj, lid: mood === 'rage' ? .2 + .12 * inv(m3, hit3, ta) : .1, clench: mood === 'rage' && !roar ? .6 : 0, browShake: roar ? .5 : 0,
      look: ta < hA - .4 ? saccade(ta, 21, .7, .5)[0] : .5, shackles: true, aR, aL, bendR: bR, bendL: bL, fistL: ta > rip + .5, step: ta < hA - .4 ? Math.sin(ta * 6) * .5 : 0,
      crouch: L.c, stance: L.st, footR: L.fR, footL: L.fL, kneeR: 1, flap: clamp(-vx * .05, -40, 40) - (air ? 28 : 0) + Math.sin(ta * 9) * 4,
      itemR: stuck ? null : { fn: (f, hx, hy, a, gg) => propAxe(f, hx, hy, a, gg, { tilt: 0, len: 110, blade: ta > rip ? '#c9a3a3' : undefined }) } });
    return { fig, x, y, sy, sx: 1 / Math.sqrt(sy), rot, aR, aL, lk, stuck };
  };
  // where the axe head is: hand plus the haft along the forearm (follows the elbow, unlike the old shoulder-radius guess)
  const axeAt = (P) => { const h = handWorld(P.fig, P.x, P.y, AS, 1, { rot: P.rot, sy: P.sy }); return { hx: h.x, hy: h.y, x: h.x + Math.cos(h.th) * 62 * AS, y: h.y + Math.sin(h.th) * 62 * AS }; };
  scene(T.arena, T.masters, (t0, lt) => {
    const ta = hitStop(t0, AST), t = ta;
    const excite = .3 + .4 * inv(hit3, hit3 + .3, t) + .5 * inv(rip, rip + .25, t) + .3 * inv(ct('c7'), ct('c7') + .4, t);
    arenaBG(t, { excite, rt: t0, cheer: E.outC(inv(rip + .05, rip + .4, t)) * (1 - .4 * inv(rip + 1.6, rip + 2.6, t)), throwT: rip + .12, hits: [[hA, 560, .45], [hB, 550, .5], [hC, 650, .8], [hit1, 740, 1], [hit2, 760, .8], [hit3, 760, .9], [rip, 760, 1.6], [rip + .55, 760, 1.2]] });
    { const hk = [hA, hB, hC, hit1, hit2, hit3].reduce((m, h) => m + (t0 >= h ? Math.exp(-(t0 - h) * 7) : 0), 0);
      setLight({ x: 820, y: 380, col: '255,228,180', shade: '90,40,50', k: .42, rim: .45 + .6 * hk, wash: hk > .05 ? ['255,255,255', .3 * hk, 'screen'] : null, cast: { a: .3, flat: -.26, gy: ARG } }); }
    godRays(820, 380, t, .5, '255,225,170', 7, .4, 2200, Math.PI / 2 + .5);
    fogBand(1250, 220, t, '240,190,140', .18, 26, 5);
    motes([[300, 380], [1100, 380], [1100, 1700], [0, 1700]], t, 26, 3, .6);
    const g = ARG, S = AS;
    // ---- gladiator
    let gx = kf(t, G_X) + (t < hA - .32 ? Math.sin(t * 1.7) * 22 : 0), gy = g, grot = kf(t, G_ROT), gsy = kf(t, G_SY);
    const kb = inv(hit3, hit3 + .55, t), helmFly = kb, fallK = inv(rip + .06, rip + .62, t), pul = pulseAt(t);
    if (kb > 0) { const st = E.outC(inv(hit3, hit3 + .22, t)); gx = lerp(770, 796, st) - 16 * E.outC(inv(rip, rip + .08, t)) * (1 - fallK) + 30 * fallK;
      grot = .2 * st + .05 * pul + (1.48 - .2) * E.inQ(fallK); gy = g; }
    const shieldOff = t > hit2, spearSnapped = t > hit3;
    const gmood = kb > 0 || (t > hit1 && t < hit1 + .5) ? 'pain' : 'angry';
    const gar = kb > 0 ? lerp(150, 30, E.outC(inv(hit3, hit3 + .3, t))) + 30 * fallK : kf(t, G_AR), gsp = kf(t, G_SP), gal = shieldOff ? (kb > 0 ? -40 + 25 * E.outC(inv(hit3, hit3 + .3, t)) - 60 * fallK : -40) : kf(t, G_AL);
    const GL = kfo(t, G_LEG), run = t > m1 + .06 && t < hit1 - .04 ? Math.sin((t - m1) * 42) : 0;
    const legs = kb > 0 ? (fallK > 0 ? { crouch: .1, footR: [24 * fallK, 26 * fallK], footL: [-18, 10 * fallK] } : { crouch: .42 + .12 * pul + .06 * Math.sin(t * 23), stance: 1.35, footR: [12, 0], footL: [-14, 0] }) : { crouch: GL.c, stance: GL.st, footR: GL.fR, footL: GL.fL, step: run };
    const glad = gladiatorFig({ helmOff: helmFly > 0, mood: gmood, aL: gal, aR: gar, lookY: t > m3 && t < hit3 ? -1 : 0, look: kb > 0 && fallK === 0 ? -1 : 0, jaw: kb > 0 ? .6 : undefined, mouth: kb > 0 ? 'open' : undefined, bendR: kb > 0 ? 25 : kf(t, G_BR), kneeR: 1, ...legs,
      itemL: shieldOff ? null : { fn: (f, hx, hy) => { f.c(hx - 14, hy - 14, 50, '#b8873a'); f.c(hx - 14, hy - 14, 30, null, { noOut: true, inkColor: '#7a5622', inkW: 5 }); f.c(hx - 14, hy - 14, 10, '#e0c070'); } },
      itemR: spearSnapped ? null : { fn: (f, hx, hy, a, gg) => propSpear(f, hx, hy, a, gg, { abs: gsp, len: 220, up: t > m3 ? .5 : .6 }) } });
    // skids: knocked back across the sand
    skidDust(t, hC, hC + .4, tt => kf(tt, G_X), g, 71);
    skidDust(t, hit1 + .02, hit1 + .45, tt => kf(tt, G_X), g, 72);
    skidDust(t, hit2 + .02, hit2 + .4, tt => kf(tt, G_X), g, 73);
    // the charge: speed lines behind him
    speedLines(gx + 60, g - 40, -1, 300, inv(m1, m1 + .08, t) * (1 - inv(hit1 - .02, hit1, t)), 75);
    groundCracks(kf(hC, G_X), g, t0, hC, 81, 120); groundCracks(kf(hit1, G_X), g, t0, hit1, 82, 150);
    groundCracks(800, g, t0, hit3, 83, 260, 9); groundCracks(420, g + 6, t0, hit3 + .02, 84, 200, 8);
    bloodPool(890, g + 10, t0, rip + .5, 190); bloodPool(820, g + 6, t0, hit3 + .25, 70);
    dustRing(420, g, t0, hit3, 380);
    groundShadow(gx, g, 130);
    drawFigSS(glad, gx, gy, S, 1 / Math.sqrt(gsy), gsy, { flip: true, rot: grot });
    if (helmFly > 0) withT(gx + helmFly * 300, gy - 350 - Math.sin(helmFly * Math.PI) * 320 + helmFly * helmFly * 650, S, helmFly * 9, () => { circle(0, 0, 58, '#b8873a', INK, 4); });
    if (shieldOff) { const q = inv(hit2, hit2 + .9, t); withT(lerp(gx - 110, -220, q), g - 300 - Math.sin(q * Math.PI) * 520, S * .95, q * 14, () => { circle(0, 0, 50, '#b8873a', INK, 4); circle(0, 0, 30, null, '#7a5622', 5); }); }
    if (spearSnapped) { // the spear breaks in two under the axe
      const q = inv(hit3, hit3 + 1, t);
      for (const sd of [-1, 1]) withT(gx - 90 + sd * 70 * q * 3, g - 420 - Math.sin(q * Math.PI) * 380 + q * q * 700, S, sd * q * 9 + .4, () => { ctx.lineCap = 'round'; line(-55, 0, 55, 0, OUT, 22); line(-55, 0, 55, 0, INK, 14); line(-55, 0, 55, 0, '#7a5634', 8); if (sd > 0) poly([[55, -12], [95, 0], [55, 12]], '#d6dde4', INK, 3); });
    }
    // ---- the wound: chest point on the (flipped, rotated) gladiator
    const P = angronPose(t);
    const wound = (() => { const gg = glad.geo, lx = -gg.bw * .3 * S, ly = (gg.bodyTop + gg.bh * .38) * S * gsy; return [gx + lx * Math.cos(grot) - ly * Math.sin(grot), gy + lx * Math.sin(grot) + ly * Math.cos(grot)]; })();
    if (kb > 0) { // gash on the chest
      const [wx, wy] = wound; ctx.save(); ctx.translate(wx, wy); ctx.rotate(grot + .5);
      ctx.fillStyle = '#5a0608'; ctx.beginPath(); ctx.ellipse(0, 0, 34, 9, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#c4161c'; ctx.beginPath(); ctx.ellipse(-4, 6, 26, 6, 0, 0, Math.PI); ctx.fill();
      for (let i = 0; i < 3; i++) { const dl = Math.min(1, (t - hit3 - i * .12) / .7); if (dl > 0) { ctx.strokeStyle = '#a3121a'; ctx.lineWidth = 7 - i; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-14 + i * 14, 6); ctx.lineTo(-14 + i * 14, 6 + dl * (60 + i * 25)); ctx.stroke(); } }
      ctx.restore();
    }
    if (P.stuck) { // haft from his grip into the chest; only the spine of the head shows, the edge is buried
      const H = handWorld(P.fig, P.x, P.y, S, 1, { rot: P.rot, sy: P.sy }), [wx, wy] = wound;
      let dx = wx - H.x, dy = wy - H.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L; const px = -dy, py = dx, sd = py > 0 ? 1 : -1;
      const ex = wx - dx * 18, ey = wy - dy * 18, bx = H.x - dx * 30, by = H.y - dy * 30;
      ctx.lineCap = 'round'; line(bx, by, ex, ey, OUT, 30); line(bx, by, ex, ey, INK, 23); line(bx, by, ex, ey, '#6b4a2e', 15);
      const bw = 46 * S * .5, b0 = [ex - dx * 4, ey - dy * 4], b1 = [ex - dx * 74, ey - dy * 74];
      poly([[b0[0], b0[1]], [b0[0] - px * sd * 12, b0[1] - py * sd * 12], [b1[0] - px * sd * 12, b1[1] - py * sd * 12], [b1[0], b1[1]], [b1[0] + px * sd * bw, b1[1] + py * sd * bw], [b0[0] + px * sd * bw, b0[1] + py * sd * bw]], '#b9c2cc', INK, 4);
      line(b0[0] + px * sd * bw, b0[1] + py * sd * bw, b1[0] + px * sd * bw, b1[1] + py * sd * bw, '#7a0a10', 7);
    }
    { // the fountain: pulsed spurts from the wound while the axe is in, a gush as it tears out
      const [wx, wy] = wound;
      for (let i = 0; i < 64; i++) { const ts = hit3 + .05 + i * .02; if (ts > t) break; const a = t - ts, amp = pulseAt(ts); if (amp < .12 || a > .75) continue;
        const r = rng(900 + i), vx = (150 + r() * 160) * amp, vy = -(380 + r() * 260) * amp, x = wx + vx * a, y = wy + vy * a + 980 * a * a;
        if (y > g + 8) continue; circle(x, y, (5 + r() * 7) * (1 - a * .6), '#c4161c', INK, 2.5); }
      blood(wx - 10, wy, inv(rip, rip + .95, t0), 41, 22, 300);
      if (t > rip) for (let i = 0; i < 14; i++) { const r = rng(940 + i), a = t - rip - r() * .1; if (a < 0 || a > .8) continue; const x = wx - (220 + r() * 260) * a, y = wy - (300 + r() * 220) * a + 980 * a * a; if (y < g) circle(x, y, 6 + r() * 7, '#c4161c', INK, 2.5); }
    }
    // ---- Angron (with red afterimages through the leap)
    if (P.lk > 0 && P.lk < 1) for (const back of [.1, .05]) { const Q = angronPose(t - back); ctx.save(); ctx.translate(Q.x, Q.y); ctx.scale(Q.sx, Q.sy); drawSil(Q.fig, 0, 0, S, `rgba(255,60,40,${back === .1 ? .18 : .3})`, { rot: Q.rot }); ctx.restore(); }
    // swing trail behind the axe on every fast swing
    { const samp = [0, .025, .05, .075, .1].map(b => b ? axeAt(angronPose(t - b)) : axeAt(P)), sp = Math.hypot(samp[0].x - samp[2].x, samp[0].y - samp[2].y);
      if (sp > 90) smearRibbon(samp.map(q => [q.hx, q.hy, q.x, q.y]), P.mood === 'rage' ? '255,190,170' : '255,236,220', Math.min(.75, sp / 400)); }
    groundShadow(P.x, g, 145 * (1 - Math.sin(P.lk * Math.PI) * .4));
    drawFigSS(P.fig, P.x, P.y, S, P.sx, P.sy, { rot: P.rot });
    spit(P.x, P.y + (P.fig.geo.headY + P.fig.geo.hr * .55) * S * P.sy, t, rip + .32, rip + .7, 1, 23);
    // chain whip from the left wrist: flies up and over, wraps the shield and rips it away
    const lw = handWorld(P.fig, P.x, P.y, S, -1, { rot: P.rot, sy: P.sy }), lhx = lw.x, lhy = lw.y;
    const gw = handWorld(glad, gx, gy, S, -1, { flip: true, rot: grot, sy: gsy }), shx = gw.x, shy = gw.y;
    if (t > m2 + .2 && t < hit2 + .3) {
      const q = E.inQ(inv(m2 + .2, hit2, t)), back = inv(hit2, hit2 + .3, t);
      const p0 = [lhx - 160, lhy - 260], pc = [(lhx + shx) / 2, Math.min(lhy, shy) - 380], p1 = [shx, shy];
      let tip = [(1 - q) * (1 - q) * p0[0] + 2 * (1 - q) * q * pc[0] + q * q * p1[0], (1 - q) * (1 - q) * p0[1] + 2 * (1 - q) * q * pc[1] + q * q * p1[1]];
      tip = [lerp(tip[0], lhx + 60, back), lerp(tip[1], lhy - 40, back)];
      const cpx = (lhx + tip[0]) / 2, cpy = Math.min(lhy, tip[1]) - 120 * (1 - q) + 60 * back;
      ctx.save(); for (let i = 0; i <= 18; i++) { const k = i / 18, x = (1 - k) * (1 - k) * lhx + 2 * (1 - k) * k * cpx + k * k * tip[0], y = (1 - k) * (1 - k) * lhy + 2 * (1 - k) * k * cpy + k * k * tip[1]; ctx.beginPath(); ctx.ellipse(x, y, i % 2 ? 10 : 7, i % 2 ? 7 : 10, k * 3, 0, 7); ctx.strokeStyle = INK; ctx.lineWidth = 9; ctx.stroke(); ctx.strokeStyle = '#b4bdc6'; ctx.lineWidth = 5; ctx.stroke(); } ctx.restore();
    }
    // contact flashes run on real time so they bloom during the freeze
    const axeHead = (tt) => { const q = axeAt(angronPose(tt)); return [q.x, q.y]; };
    const HITS = [[hA, axeHead(hA), 90], [hB, axeHead(hB), 90], [hC, axeHead(hC), 120], [hit1, axeHead(hit1), 135], [hit2, [shx, shy], 120], [hit3, axeHead(hit3), 200]];
    HITS.forEach(([h, [x, y], r], i) => {
      impactBurst(x, y, t0, h, r, i === 5 ? '#ff5a3a' : i % 2 ? '#9fd8ff' : '#ffb36b');
      if (i !== 3 && i !== 5) sparks(x, y, inv(h, h + .45, t0), 10 + i, 12, '#ffd27a', 160);
    });
    blood(HITS[3][1][0], HITS[3][1][1], inv(hit1, hit1 + .8, t0), 6, 8, 160);
    blood(HITS[5][1][0], HITS[5][1][1], inv(hit3, hit3 + 1.1, t0), 5, 18, 320);
    debris(420, g, t0, hit3, 85, 14, '#8a5634', 1.1); debris(800, g, t0, hit3, 86, 8, '#8a5634', .8);
    arenaFG(t);
  }, { vig: .5, dust: ['255,225,190', 36], pan: t => 70 + 80 * E.io(inv(rip + .15, rip + .8, t)) });
  bot(T.arena + .15, hA - .1, 'YEARS LATER', 58);
  // the camera arcs with the exchange: drifts left over the parries, swings right as Angron drives forward
  SCENES[SCENES.length - 1].arc = (t, lt) => { const m = (kf(t - .12, A_X) + kf(t - .12, G_X)) / 2; return (m - 600) * .55 + Math.sin(lt * .9) * 10; };
  bot(m1 - .1, m2 - .05, 'THE CHARGE'); bot(m2, m3 - .05, 'THE CHAIN'); bot(m3, T.masters - .15, 'THE AXE');

  // ================= 6a. THE MASTERS =================
  scene(T.masters, T.oeno, (t, lt) => {
    arenaBG(t, { excite: .6, far: true });
    setLight({ x: 820, y: 380, col: '255,228,180', shade: '90,40,50', k: .42, rim: .45 });
    godRays(820, 380, t, .45, '255,225,170', 7, .4, 2200, Math.PI / 2 + .5);
    rect(0, 0, W, H, 'rgba(30,10,20,.35)');
    // canopy
    poly([[60, 540], [1020, 540], [1080, 720], [0, 720]], '#5b2d82', INK, 6);
    for (let i = 0; i < 14; i++) poly([[i * 80, 720], [i * 80 + 80, 720], [i * 80 + 40, 768]], '#d8ae3d', INK, 3);
    const g = 1420;
    const pointK = E.back(inv(T.masters + .35, T.masters + .7, t));
    drawFig(highRiderFig(1, { aR: 30, aL: -20, mood: 'smug' }), 230, g, 1.55, { flip: false });
    drawFig(highRiderFig(0, { aR: lerp(10, 120, pointK), aL: -15, mood: 'smug', look: .5, lookY: .8 }), 540, g + 20, 1.7);
    drawFig(highRiderFig(2, { aL: -40, aR: 20, mood: 'smug', itemL: { fn: (f, hx, hy) => { f.rr(hx - 14, hy - 40, 28, 36, 6, '#d8ae3d'); f.e(hx, hy - 40, 16, 6, '#7a1020'); } } }), 850, g, 1.55, { flip: true });
    // balcony rail
    rect(0, 1300, W, 620, vgrad(1300, H, [[0, '#b07a48'], [1, '#6e4426']]));
    line(0, 1300, W, 1300, INK, 7);
    for (let i = 0; i < 12; i++) { rect(i * 96 + 20, 1340, 46, 260, '#9b6a3e'); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(i * 96 + 20, 1340, 46, 260); }
    rect(0, 1290, W, 40, '#d8ae3d'); ctx.strokeRect(0, 1290, W, 40);
  }, { vig: .55 });

  // ================= 6a2. OENOMAUS: THE ORDER, THE MEMORY, THE REFUSAL =================
  const memIn = ct('o2') - .12, memOut = ce('o2') + .2, refT = wt('o3', 'refused') + .05, dropK = tt => inv(refT, refT + .38, tt);
  cue(wt('o1', 'kill') - .05, 'crowdswell', .9, { dur: 2.2 }); cue(wt('o1', 'kill'), 'sting', .7); cue(wt('o1', 'kill') - .12, 'whoosh', .5);
  cue(memIn - .05, 'whoosh', .6); cue(memIn, 'shine', .5); cue(memOut - .05, 'whoosh', .6);
  cue(refT + .36, 'clang', 1.1); cue(refT + .4, 'thud', .7); cue(refT + .5, 'boo', 1, { dur: 1.8 }); cue(refT + .78, 'cloth', .8); cue(refT + .8, 'growl', .6, { dur: .7 }); cue(refT - .1, 'gap', 1, { dur: .1 });
  impact(refT + .37, 8, null, 0, { zoom: .02, x: 470, y: 1460 });
  // the same axe he holds (drawn by propAxe, so it keeps its shape): hanging blade-down, it drops, lands blade-first and tips over
  const looseAxe = (k) => {
    const f = new Fig(); propAxe(f, 0, 0, 0, null, { tilt: 0, len: 110 });
    const fall = E.inQ(clamp(k / .5)), tip = E.inQ(inv(.5, 1, k)), L = 110 * .55 * 1.9; // grip to blade end
    const bx = lerp(395, 420, fall), by = lerp(1265 + L, ARG - 8, fall), rot = 1.45 * tip + (k >= 1 ? .03 * react(1, 1) : 0);
    ctx.save(); ctx.translate(bx, by); ctx.rotate(rot); drawFig(f, 0, -L, 1.9, { breathe: false }); ctx.restore(); };
  scene(T.oeno, T.surgery, (t, lt) => {
    if (t >= memIn && t < memOut) { // ---- the memory: a warm, faded cell; the old man's hand on a child's head
      const mk = inv(memIn, memOut, t);
      rect(0, 0, W, H, vgrad(0, H, [[0, '#4a3220'], [1, '#22150c']]));
      alpha(.55, () => poly([[620, 0], [780, 0], [1000, 1500], [380, 1500]], 'rgba(255,220,150,.22)'));
      rect(640, 220, 120, 150, '#f3d79a'); ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.strokeRect(640, 220, 120, 150); for (let i = 1; i < 4; i++) line(640 + i * 30, 220, 640 + i * 30, 370, INK, 6);
      setLight({ x: 700, y: 260, col: '255,220,160', shade: '60,30,10', k: .45, rim: .5 });
      motes([[620, 0], [780, 0], [1000, 1500], [380, 1500]], t, 22, 4, .6, '255,230,180');
      const g = 1500, z = lerp(1, 1.06, mk);
      save(); ctx.translate(W / 2, 1100); ctx.scale(z, z); ctx.translate(-W / 2, -1100);
      rect(0, g - 10, W, H - g + 10, '#3a2614');
      for (let i = 0; i < 40; i++) { const r0 = rng(700 + i); line(r0() * W, g + r0() * 300, r0() * W, g + r0() * 300, '#a8823e', 4); }
      drawFig(angronFig({ age: 'child', mood: 'smile', brow: -.6, look: .7, lookY: -.7, aL: -15, aR: 25 }), 400, g, 2.1);
      drawFig(oenomausFig({ mood: 'smile', look: -.6, lookY: .5, aR: 150 + 4 * Math.sin(t * 2), bendR: 40, aL: -12 }), 640, g, 2.0, { flip: true });
      restore();
      // faded photograph: sepia wash, grain, burnt vignette, flash at each edge
      rect(0, 0, W, H, 'rgba(150,100,40,.22)');
      for (let i = 0; i < 120; i++) { const r0 = rng(Math.floor(t * 24) * 131 + i); circle(r0() * W, r0() * H, 1.5 + r0() * 2, `rgba(255,240,210,${.08 + r0() * .1})`); }
      rect(0, 0, W, H, rgrad(W / 2, H / 2, 380, 1150, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(30,12,0,.75)']]));
      flash(1 - inv(memIn, memIn + .18, t), '#fff3d6'); flash(inv(memOut - .15, memOut, t) * .8, '#fff3d6');
      return;
    }
    const after = t >= memOut, dk = dropK(t);
    arenaBG(t, { excite: after ? .25 : .55 + .35 * inv(wt('o1', 'kill'), wt('o1', 'kill') + .4, t) });
    setLight({ x: 820, y: 380, col: '255,228,180', shade: '90,40,50', k: .42, rim: .45, cast: { a: .3, flat: -.26, gy: ARG } });
    godRays(820, 380, t, .45, '255,225,170', 7, .4, 2200, Math.PI / 2 + .5);
    fogBand(1250, 220, t, '240,190,140', .16, 26, 5);
    const z = after ? lerp(1.06, 1.14, E.io(inv(memOut, T.surgery, t))) : lerp(1, 1.06, inv(T.oeno, memIn, t));
    save(); ctx.translate(W / 2, 1150); ctx.scale(z, z); ctx.translate(-W / 2, -1150);
    const g = ARG;
    // Oenomaus: unarmed, waiting; on the refusal a small nod
    const nod = after ? .06 * react(t - refT - .5, .7) : 0;
    drawFig(oenomausFig({ mood: after && t > refT + .4 ? 'smile' : 'sad', look: -.5, aL: -14, aR: 14, bendL: 10, bendR: 10, flap: Math.sin(t * 2.2) * 4 }), 760, g - 3 * Math.sin(t * 2.2), 1.85, { flip: true, rot: nod });
    // Angron: axe in hand while ordered; he opens his hand and lets it fall, then looks up at the box
    const up = E.io(inv(refT + .45, refT + .9, t)), ordered = inv(wt('o1', 'kill'), wt('o1', 'kill') + .3, t);
    const trem = after ? 0 : ordered * (noise1(t * 30, 5) - .5) * 10, defy = E.back(inv(refT + .75, refT + 1.05, t));
    const aR = (after ? lerp(18, 4, E.outC(dk)) : 18) + trem, flapR = 0;
    const fig = angronFig({ age: 'adult', mood: after ? 'angry' : 'worried', shackles: true, aR, aL: lerp(-16, -150, defy), bendR: after ? lerp(28, 6, dk) : 28, bendL: lerp(12, 20, defy),
      look: after ? lerp(.5, -.3, up) : lerp(.5, -.2, ordered * (1 - inv(wt('o1', 'kill') + .6, wt('o1', 'kill') + 1, t))), lookY: after ? -.9 * up : -.6 * ordered * (1 - inv(wt('o1', 'kill') + .6, wt('o1', 'kill') + 1, t)),
      fistL: after && t > refT + .5, clench: after ? .5 * up : 0, flap: flapR, browShake: ordered * (after ? 0 : .6),
      itemR: dk > 0 ? null : { fn: (f, hx, hy, a, gg) => propAxe(f, hx, hy, a, gg, { tilt: 0, len: 110 }) } });
    drawFig(fig, 330, g, 1.9);
    if (dk > 0) { looseAxe(dk); if (dk >= 1) dustRing(500, g, t, refT + .38, 110); }
    { const kT = wt('o1', 'kill') - .1, q = E.back(inv(kT, kT + .25, t)) * (1 - inv(memIn - .35, memIn - .1, t)), bx = 540, by = 770 + 10 * Math.sin(t * 3);
      if (q > 0) { circle(bx, by, 120 * q, rgrad(bx, by, 0, 120 * q, [[0, 'rgba(255,60,40,.45)'], [1, 'rgba(255,60,40,0)']]));
        withT(bx, by, q * 1.6, 0, () => { for (const [x0, y0, w0, h0, r0] of [[-12, 18, 24, 58, 10], [-34, -30, 68, 56, 16]]) { ctx.beginPath(); ctx.roundRect(x0, y0, w0, h0, r0); ctx.fillStyle = '#d8ae3d'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke(); } for (let i = 0; i < 3; i++) line(-26, -14 + i * 14, 22, -14 + i * 14, '#8a6a1a', 3); }); } }
    restore();
    alpha(inv(wt('o1', 'oenomaus') - .1, wt('o1', 'oenomaus') + .25, t) * (1 - inv(memIn - .3, memIn, t)), () => {
      serifText('OENOMAUS', 760, 880, 50, CAP_GOLD, 1, 700, 4); serifText('THE ONLY FATHER HE KNEW', 760, 936, 28, '#e6dfd2', .9, 700, 3); });
  }, { vig: .55 });

  // ================= 6b. THE NAILS =================
  const nailT = ['butcher', 'nails', 'into', 'his', 'skull'].map(w => wt('c10', w));
  nailT.push(ce('c10') + .05);
  nailT.forEach((nt, i) => impact(nt, 10, 'clink', .9, { zoom: .03, x: 400, y: 950 }));
  cue(T.surgery + .1, 'drill', .6, { dur: ce('c10') - T.surgery });
  scene(T.surgery, T.frenzy, (t, lt) => {
    rect(0, 0, W, H, vgrad(0, H, [[0, '#18221f'], [1, '#0a0f0e']]));
    texFill('metal', 0, 0, W, H, .45);
    for (let i = 0; i < 9; i++) line(i * 135, 0, i * 135, H, 'rgba(120,160,150,.07)', 3);
    for (let j = 0; j < 14; j++) line(0, j * 140, W, j * 140, 'rgba(120,160,150,.07)', 3);
    // lamp cone
    alpha(.5 + .05 * Math.sin(t * 30), () => poly([[440, 0], [640, 0], [900, 1500], [180, 1500]], 'rgba(255,240,200,.12)'));
    setLight({ x: 540, y: -100, col: '225,255,240', shade: '10,40,40', k: .6, rim: .55 * (.95 + .05 * Math.sin(t * 30)), pool: { r: 1250, a: 0, dark: '120,140,140' } });
    motes([[440, 0], [640, 0], [900, 1500], [180, 1500]], t, 30, 8, .7, '230,255,240');
    fogBand(1480, 160, t, '150,190,180', .14, 10, 9);
    rect(420, 0, 240, 40, '#2a3230');
    // slab
    poly([[180, 900], [620, 900], [660, 1640], [140, 1640]], '#4b4f4c', INK, 6);
    const g = 1580, S = 2.0, AX = 400;
    const pop = nailT.map(nt => E.back(inv(nt, nt + .1, t)));
    const nailsIn = pop.filter(p => p > 0).length;
    const fig = angronFig({ age: 'adult', mood: 'pain', aL: -28, aR: 28, nails: 6, nailPop: pop, nailGlow: 0, shackles: true, clench: 1, sweat: .9, browShake: 1 });
    drawFig(fig, AX, g, S);
    // straps
    for (const sy of [g - 270, g - 150]) { rect(170, sy, 460, 40, '#3b2a20'); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(170, sy, 460, 40); circle(AX, sy + 20, 14, '#9aa3ad', INK, 3); }
    // surgeon + drill
    const lunge = nailT.reduce((acc, nt) => acc + Math.max(0, 1 - Math.abs(t - nt) * 8), 0);
    const sx = 860 - lunge * 50;
    const dA = Math.PI + 34 * D2R, ux = Math.cos(dA), uy = Math.sin(dA);
    const drill = { fn: (f, hx, hy) => {
      f.rr(hx - 13, hy - 4, 26, 58, 6, '#3b3f44');
      f.rr(hx + ux * 62 - 62, hy + uy * 62 - 21, 124, 42, 10, '#7f8892', { rot: dA - Math.PI });
      f.rr(hx + ux * 160 - 38, hy + uy * 160 - 8, 76, 16, 4, '#c9d0d6', { rot: dA - Math.PI });
      f.c(hx + ux * 200, hy + uy * 200, 9, '#ff5a3a');
    } };
    drawFig(surgeonFig({ aL: -150, aR: -30, itemL: drill }), sx, g + 10, 1.85, { flip: false });
    const hc = fig.geo.headY, hr0 = fig.geo.hr;
    for (let i = 0; i < nailT.length; i++) { const k = inv(nailT[i], nailT[i] + .45, t), a = [-58, 58, -34, 34, -12, 12][i] * D2R; sparks(AX + Math.sin(a) * hr0 * 1.3 * S, g + (hc - Math.cos(a) * hr0 * 1.3) * S, k, 40 + i, 12, '#ffcf6a', 150); }
    const lastNail = nailT.reduce((m, nt) => (t >= nt ? nt : m), -9);
    flash(.35 * (1 - inv(lastNail, lastNail + .2, t)), '#ff2a1a');
  }, { vig: .6 });

  // ================= 6c. THE FRENZY: SET ON OENOMAUS ANYWAY =================
  const fzK = wt('o4', 'oenomaus') + .05;
  cue(T.frenzy, 'ragedrone', 1, { dur: T.pain - T.frenzy + .2 }); cue(T.frenzy + .05, 'growl', 1.1, { dur: 1.2 }); rageWindow(T.frenzy, T.pain, .9, 160);
  cue(fzK - .14, 'swish', 1.1); cue(fzK, 'gore', 1.1); cue(fzK + .05, 'spurt', .8); cue(fzK + .6, 'bodyfall', 1); cue(fzK + .9, 'growl', .9, { dur: 1.1 });
  impact(fzK, 26, 'braam', 1.1, { zoom: .09, x: 640, y: 1100, frame: 'lines', chroma: 12 });
  scene(T.frenzy, T.pain, (t, lt) => {
    const lunge = E.inQ(inv(T.frenzy + .2, fzK, t)), fall = E.inQ(inv(fzK + .05, fzK + .6, t)), hitK = inv(fzK, fzK + .5, t);
    rect(-200, 0, W + 400, H, rgrad(560, 1000, 60, 1300, [[0, '#a3150f'], [1, '#1a0203']]));
    for (let i = 0; i < 2; i++) { const q = inv(fzK + i * .15, fzK + .8 + i * .15, t); if (q > 0 && q < 1) ring(640, 1080, q * 1100, '#ff6a4a', 24 * (1 - q), 1 - q); }
    embers(t, 8, 50, 1);
    const g = 1560, sh = (noise1(t * 40, 3) - .5) * 14, zf = lerp(1, 1.12, E.io(inv(fzK + .3, T.pain, t)));
    save(); ctx.translate(540, 1300); ctx.scale(zf, zf); ctx.translate(-540, -1300);
    rect(-200, g, W + 400, H - g, '#140102');
    // Oenomaus: arms open, he does not fight back
    const of = oenomausFig({ aL: -40, aR: 40, bendL: 8, bendR: 8 });
    drawSil(of, 640 + 30 * fall, g + 20 * fall, 1.9, '#3a0808', { flip: true, rot: 1.25 * fall });
    if (fall >= 1) bloodPool(820, g + 4, t, fzK + .6, 160);
    // Angron: a black shape with burning eyes, lunging in with the axe high, then cutting down
    const raise2 = E.back(inv(fzK + .75, fzK + 1.05, t));
    const aR = t < fzK - .12 ? lerp(40, 165, E.outC(inv(T.frenzy, T.frenzy + .4, t))) : lerp(lerp(165, -30, E.outC(inv(fzK - .12, fzK + .06, t))), 170, raise2);
    const fig = angronFig({ age: 'adult', mood: 'rage', nails: 6, aR, aL: lerp(-40, -150, raise2), bendR: 10, bendL: lerp(40, 10, raise2), crouch: lerp(.3 + .3 * lunge, .1, raise2), stance: 1.5,
      itemR: { fn: (f, hx, hy, a, gg) => propAxe(f, hx, hy, a, gg, { tilt: 0, len: 110 }) } });
    const ax = lerp(180, 400, lunge) + sh * (1 + 1.5 * raise2), s = 1.95;
    drawSil(fig, ax, g, s, '#050000');
    for (const sx of [-1, 1]) { const ex = ax + sx * fig.geo.hr * .36 * s, ey = g + (fig.geo.headY + fig.geo.hr * .06) * s; circle(ex, ey, 22, rgrad(ex, ey, 0, 22, [[0, 'rgba(255,90,60,.9)'], [1, 'rgba(255,40,20,0)']])); circle(ex, ey, 6, '#ffd2a0'); }
    for (let i = 0; i < 6; i++) { const a = [-58, 58, -34, 34, -12, 12][i] * D2R, nx = ax + Math.sin(a) * fig.geo.hr * 1.05 * s, ny = g + (fig.geo.headY - Math.cos(a) * fig.geo.hr * 1.05) * s; circle(nx, ny, 9, '#ff9a50'); }
    if (hitK > 0 && hitK < 1) { // the cut: a white arc, then the spray
      alpha(1 - hitK, () => { ctx.strokeStyle = '#fff1e6'; ctx.lineWidth = 30 * (1 - hitK); ctx.beginPath(); ctx.arc(520, 1150, 260, -1.9, .5); ctx.stroke(); });
      blood(600, 1200, hitK, 91, 28, 420);
    }
    restore();
    flash(.6 * (1 - inv(fzK, fzK + .12, t)) * (t >= fzK ? 1 : 0), '#fff');
    flash(inv(T.pain - .25, T.pain, t), '#000');
  }, { vig: .6, pan: t => 90 * E.io(inv(fzK + .1, fzK + .7, t)) });

  // ================= 7. PAIN / RAGE =================
  const rageT = ct('c12') + .05;
  const breakT = [ct('c11') + .45, ct('c11') + 1.05, ct('c11') + 1.65];
  breakT.forEach(bt => cue(bt, 'shatter', .7));
  // heartbeat: steady through the pain, racing once the rage takes him
  const beats = []; for (let b = T.pain + .1; b < T.revolt; b += b > rageT ? .4 : .62) beats.push(b);
  beats.forEach(b => cue(b, 'heart', b > rageT ? 1.15 : .8));
  cue(T.pain + .1, 'tinnitus', 1, { dur: rageT - T.pain - .15 }); cue(T.pain + .2, 'ragedrone', .9, { dur: rageT - T.pain + 1.6 }); cue(rageT + .02, 'growl', 1.1, { dur: 1.5 });
  rageWindow(rageT - .1, T.revolt + .2, 1, 150); rageWindow(T.pain, rageT, .45, 97);
  cue(rageT - .25, 'gap', 1, { dur: .25 }); cue(rageT + .95, 'motif', 1.1); cue(rageT, 'sub', 1.2); impact(rageT, 30, 'braam', 1.2, { zoom: .1, x: 540, y: 1000, frame: 'lines', chroma: 12 }); cue(rageT, 'impact', 1);
  scene(T.pain, T.revolt, (t, lt) => {
    const rage = inv(rageT, rageT + .25, t);
    // lub-dub envelope locked to the heart cues
    const lb = beats.reduce((m, b) => (t >= b ? b : m), -9), dt = t - lb;
    const beat = lb < 0 ? 0 : Math.exp(-dt * 9) + (dt > .17 ? .6 * Math.exp(-(dt - .17) * 9) : 0);
    rect(0, 0, W, H, rgrad(540, 1000, 50, 1200, [[0, rage > 0 ? '#9c1c16' : '#4a1412'], [1, '#100405']]));
    alpha(.3 * beat + .35 * rage, () => rect(0, 0, W, H, rgrad(540, 1000, 0, 900, [[0, 'rgba(255,60,40,.6)'], [1, 'rgba(255,0,0,0)']])));
    setLight({ x: 540, y: 1950, col: '255,80,50', shade: '50,0,10', k: .5 + .2 * rage, rim: .35 + .45 * beat + .35 * rage, d: 22, wash: ['255,140,130', .2 * rage + .12 * beat] });
    if (rage > 0) { for (let i = 0; i < 2; i++) { const q = inv(rageT + i * .18, rageT + .9 + i * .18, t); ring(540, 980, q * 1100, '#ff5a3a', 26 * (1 - q), 1 - q); } embers(t, 7, 60, rage); }
    // trembling: a fine tremor in the pain, a violent shake in the rage, a jolt on every heartbeat
    const tr = .22 + .78 * rage + .4 * beat;
    const jx = (noise1(t * 37, 11) - .5) * 2 * 20 * tr, jy = (noise1(t * 41, 12) - .5) * 2 * 12 * tr;
    const jr = (noise1(t * 29, 13) - .5) * 2 * .02 * tr;
    const s = 4.0 * (1 + .022 * beat * (1 + rage)), hy0 = 1000;
    const rc = .08 + .27 * rage + .06 * beat, rdrop = clamp(rc, -.2, 1) * 36 * .62;
    const fx = 540 + jx, fy = hy0 + (193.2 - rdrop * .5) * s + jy; // head stays near centre while he throbs and sinks into his stance
    const heave = 1 + .016 * Math.sin((t - T.pain) * (rage > 0 ? 10 : 5.5));
    // steam boiling off his scalp once the rage hits
    if (rage > 0) for (let i = 0; i < 12; i++) {
      const r0 = rng(300 + i), q = ((t - rageT) * (.55 + r0() * .3) + r0()) % 1;
      const sx2 = 540 + (r0() - .5) * 420 + Math.sin(t * 2 + i) * 30, sy2 = hy0 - 200 - q * 520, sr = 50 + q * 110;
      circle(sx2, sy2, sr, rgrad(sx2, sy2, 0, sr, [[0, `rgba(255,170,160,${.2 * (1 - q) * rage})`], [1, 'rgba(255,170,160,0)']]));
    }
    const veinGrow = t < rageT ? .18 + .3 * inv(T.pain, rageT, t) : lerp(.48, 1, E.outC(inv(rageT, rageT + .35, t)));
    const roarP = E.outC(inv(rageT, rageT + .12, t)) * (1 - E.inQ(inv(rageT + 1.15, rageT + 1.45, t)));
    const fig = angronFig({
      age: 'adult', mood: rage > 0 ? 'rage' : 'pain', redEyes: rage > 0, nails: 6, nailGlow: .45 + .5 * beat + rage,
      aL: -20 - 10 * rage + (noise1(t * 33, 14) - .5) * 10 * tr, aR: 20 + 10 * rage + (noise1(t * 31, 15) - .5) * 10 * tr,
      bendL: 30 + 22 * rage + 10 * beat + (noise1(t * 27, 16) - .5) * 8 * tr, bendR: 30 + 22 * rage + 10 * beat + (noise1(t * 25, 17) - .5) * 8 * tr, fist: true,
      crouch: rc, stance: 1.12 + .55 * E.outC(rage), flap: (noise1(t * 21, 18) - .5) * 14 * tr,
      veins: rage > 0 ? .8 + .2 * beat : .3 + .25 * beat,
      vein: { grow: veinGrow, phase: lb < 0 ? -1 : dt / .5, t },
      clench: rage > 0 ? .6 : .8 + .2 * beat, sweat: .85 * (1 - rage), browShake: tr, lid: rage > 0 ? .3 + .08 * beat : undefined,
      mouth: roarP > .05 ? 'roar' : undefined, jaw: roarP,
    });
    // underlit: his shadow looms huge on the wall behind him and swells on every heartbeat
    { const ws = s * (1.22 + .06 * beat + .1 * rage); softSil(fig, ws, '#140002', .45 + .2 * beat + .15 * rage, { rot: jr }, c => c.translate(fx + jx * 3, fy - 30 - 40 * rage)); }
    ctx.save(); ctx.translate(fx, fy); ctx.scale(1, heave); ctx.translate(-fx, -fy);
    silGlow(fig, fx, fy, s, '#ff2a12', (.25 + .35 * beat) * (.3 + .7 * rage), .08 + .04 * beat, { rot: jr });
    drawFig(fig, fx, fy, s, { rot: jr });
    ctx.restore();
    spit(fx, fy + (fig.geo.headY + fig.geo.hr * .55) * s * heave, t, rageT + .02, rageT + .5, 1.6, 7);
    // feelings that get punished
    const icons = [['heart', 170, 640], ['sun', 910, 600], ['dove', 950, 1080]];
    icons.forEach(([kind, x, y], i) => {
      const bt = breakT[i], q = inv(bt, bt + .6, t);
      const bob = Math.sin(t * 2 + i) * 14, appear = inv(T.pain + .1 + i * .15, T.pain + .4 + i * .15, t);
      if (q <= 0) feelingIcon(kind, x, y + bob, 115 * E.back(appear), 1);
      else for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 + i; withT(x + Math.cos(a) * q * 220, y + bob + Math.sin(a) * q * 220 + q * q * 260, 1.6, q * 4 + k, () => poly([[-14, -10], [16, -6], [4, 16]], kind === 'heart' ? '#e8505b' : kind === 'sun' ? '#f2c94c' : '#e9eef2', INK, 3)); }
      if (q > 0 && q < 1) ring(x, y, q * 200, '#ff4a30', 12 * (1 - q), 1 - q);
    });
  }, { vig: .5 });

  // ================= 8. REVOLT =================
  const snapT = ct('c14') + .5, freeT = ct('c15') + .1;
  cue(snapT - .22, 'gap', 1, { dur: .22 }); hitFX(snapT, 1.1, { metal: 1, swing: false, stab: 1.1 }); impact(snapT, 28, 'snap', 1.2, { zoom: .1, x: 540, y: 1150, frame: true, chroma: 10 }); cue(snapT + .02, 'impact', 1);
  cue(freeT, 'gate', .8); cue(freeT + .2, 'roar', 1); cue(ct('c13'), 'crowd', .5, { dur: 2.4 });
  const strainK = (t) => clamp(inv(T.revolt, snapT, t)) * (.5 + .5 * Math.sin(t * 23));
  scene(T.revolt, T.mount, (t0, lt) => {
    const t = hitStop(t0, [[snapT, .12]]);
    arenaBG(t, { excite: t > freeT ? .2 : .8, dusk: true, flee: inv(freeT, freeT + 1.4, t) });
    setLight({ x: 820, y: 380, col: '255,150,110', shade: '70,10,30', k: .5, rim: .55 + (t0 >= snapT ? .8 * Math.exp(-(t0 - snapT) * 6) : 0), cast: { a: .32, flat: -.26 } });
    godRays(820, 380, t, .5, '255,140,100', 7, .4, 2200, Math.PI / 2 + .5);
    fogBand(1300, 240, t, '200,90,70', .2, 22, 11);
    const g = 1500, S = 2.0;
    const broke = t > snapT;
    // rebels pour in
    if (t > freeT) {
      const pos = [[300, 1360, 1], [780, 1360, 2], [130, 1390, 0], [950, 1390, 3], [40, 1440, 4], [1040, 1440, 5]];
      pos.forEach(([x, y, i]) => {
        const k = E.outC(inv(freeT + i * .08, freeT + .7 + i * .08, t));
        const fromX = x < 540 ? -150 : 1230;
        const pump = k > .7 ? Math.sin(t * 8 + i * 1.3) : 0, arr = react(t - freeT - i * .08 - .62, .3);
        drawFig(rebelFig(i, { raise: k > .7, aR: k > .7 ? 160 + 12 * pump : 30, bendR: k > .7 ? 20 - 20 * pump : 30, step: Math.sin(t * 9 + i) * (1 - k), mood: 'angry', mouth: k > .7 && pump > -.3 ? 'open' : undefined, crouch: (1 - k) * .3 + .3 * arr }), lerp(fromX, x, k), y - arr * 40, 1.45, { flip: x > 540 });
      });
    }
    // stakes + chains
    const stakes = [[110, g - 10], [970, g - 10]];
    for (const [sx, sy] of stakes) { rect(sx - 18, sy - 90, 36, 110, '#5b4636'); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(sx - 18, sy - 90, 36, 110); circle(sx, sy - 90, 18, '#7f8892', INK, 3); }
    const up = E.back(inv(snapT, snapT + .3, t));
    const pull = E.inQ(inv(snapT - .35, snapT, t)); // gathers himself, then tears upward
    const aL = broke ? lerp(-35, -150, up) : lerp(-60, -35, pull), aR = broke ? lerp(35, 150, up) : lerp(60, 35, pull);
    const bnd = broke ? lerp(70, 18, up) : lerp(25, 70, pull) + 10 * strainK(t); // elbows fold as he hauls, snap straight as the chains go
    const strain = inv(T.revolt, snapT, t), shk = t < snapT ? .25 + .75 * E.inQ(strain) : .5 * (1 - inv(snapT, snapT + 1.2, t)) + .12;
    const hop = broke ? Math.sin(clamp(inv(snapT, snapT + .34, t)) * Math.PI) : 0;
    const AX = 540 + (noise1(t * 37, 31) - .5) * 2 * 16 * shk, AY = g + (noise1(t * 41, 32) - .5) * 2 * 6 * shk - hop * 70;
    const RL = kfo(t, [[T.revolt, { c: .3, st: 1.45, f: -2 }], [snapT - .35, { c: .5, st: 1.55 }], [snapT, { c: .8, st: 1.6 }, E.inQ], [snapT + .1, { c: -.15, st: 1.15, f: -8 }, E.outC],
      [snapT + .34, { c: .62, st: 1.7, f: 0 }, E.inQ], [snapT + .8, { c: .28, st: 1.45 }, E.outC]]);
    const rj = broke ? E.outC(inv(snapT, snapT + .1, t)) * (1 - E.inQ(inv(snapT + 1.25, snapT + 1.5, t))) : 0;
    const fig = angronFig({ age: 'adult', mood: 'rage', redEyes: true, nails: 6, nailGlow: .8 + .2 * Math.sin(t * 9), aL, aR, bendL: bnd, bendR: bnd, fist: true, shackles: true, lookY: t < ct('c14') ? -1 : 0, mouth: rj > .05 ? 'roar' : undefined, jaw: rj,
      clench: broke ? 0 : .5 + .5 * strain, browShake: shk, lid: broke ? .2 : .26 + .1 * strain, sweat: broke ? 0 : .6 * strain,
      crouch: RL.c + .04 * strainK(t), stance: RL.st, footR: [0, RL.f], footL: [0, RL.f], flap: hop * 24 * Math.sin(t * 31) + (noise1(t * 19, 34) - .5) * 10 * shk,
      veins: broke ? 1 : .55 + .45 * strain, vein: { phase: (t * 2.3) % 1, t } });
    groundShadow(540, g, 170 * (1 - hop * .3));
    const rsq = broke ? lerp(.94, 1, E.back(inv(snapT, snapT + .3, t))) : lerp(1, .95, pull);
    { const ga = (.25 + .45 * strain) * (broke ? 1.6 - inv(snapT, snapT + 1.5, t) * .6 : 1) * (.85 + .15 * Math.sin(t * 15)); ctx.save(); ctx.translate(AX, AY); ctx.scale(1 / Math.sqrt(rsq), rsq); silGlow(fig, 0, 0, S, '#ff3214', ga, .09); ctx.restore(); }
    drawFigSS(fig, AX, AY, S, 1 / Math.sqrt(rsq), rsq, { rot: (noise1(t * 29, 33) - .5) * .03 * shk });
    const handPos = (side) => { const h = side < 0 ? fig.geo.handL : fig.geo.handR; return [AX + h[0] * S / Math.sqrt(rsq), AY + h[1] * S * rsq]; };
    for (const [i, side, a] of [[0, -1, aL], [1, 1, aR]]) {
      const [hx, hy] = handPos(side); const [sx, sy] = stakes[i];
      if (!broke) { ctx.save(); for (let j = 0; j <= 12; j++) { const k = j / 12, x = lerp(hx, sx, k), y = lerp(hy, sy - 90, k) + Math.sin(k * Math.PI) * 40; ctx.beginPath(); ctx.ellipse(x, y, j % 2 ? 14 : 9, j % 2 ? 9 : 14, 0, 0, 7); ctx.strokeStyle = '#a9b2bc'; ctx.lineWidth = 6; ctx.stroke(); } ctx.restore(); }
      else { const q = inv(snapT, snapT + 1.1, t); if (q < 1) for (let j = 0; j < 7; j++) { const a2 = -Math.PI / 2 + (j - 3) * .35 + side * .6; const x = lerp(hx, sx, j / 7) + Math.cos(a2) * q * 300, y = lerp(hy, sy - 90, j / 7) + Math.sin(a2) * q * 300 + q * q * 500; withT(x, y, 1, q * 10 + j, () => { ctx.beginPath(); ctx.ellipse(0, 0, 10, 7, 0, 0, 7); ctx.strokeStyle = '#a9b2bc'; ctx.lineWidth = 5; ctx.stroke(); }); } }
    }
    spit(AX, AY + (fig.geo.headY + fig.geo.hr * .55) * S * rsq, t, snapT + .02, snapT + .45, 1.1, 13);
    groundCracks(540, g, t0, snapT, 95, 260, 9); dustRing(540, g, t0, snapT, 360, '200,120,90');
    if (broke) { const q = inv(snapT, snapT + .5, t); sparks(handPos(-1)[0], handPos(-1)[1], q, 61, 14, '#ffd27a', 180); sparks(handPos(1)[0], handPos(1)[1], q, 62, 14, '#ffd27a', 180); ring(540, g - 360, E.outC(q) * 800, '#ffcf6a', 14 * (1 - q), 1 - q); }
    embers(t, 8, 30, .7);
  }, { vig: .55 });
  bot(snapT, snapT + 1.15, 'THE BREAK');
  cue(snapT - .02, 'growl', 1.25, { dur: 1.6 });
  cue(T.revolt + .2, 'creak', 1.5, { dur: snapT - T.revolt - .9 }); cue(snapT - .7, 'creak', 3, { dur: .68 }); cue(snapT + .35, 'motiffrag', .85);
  for (let i = 0; i < 6; i++) cue(freeT + .25 + i * .09, 'foot', .8); cue(T.revolt + .1, 'ragedrone', .7, { dur: snapT - T.revolt + .3 });
  rageWindow(snapT - .6, snapT + 1.6, 1, 160);

  // ================= 9. THE MOUNTAINS =================
  cue(T.mount, 'wind', 1, { dur: T.emperor - T.mount + 9.5 });
  scene(T.mount, T.army, (t, lt) => {
    snowBG(t, { cam: lt * 6 });
    fogBand(1000, 200, t, '200,210,240', .22, 18, 21); fogBand(1250, 220, t, '220,228,248', .2, 30, 22);
    // winding path
    const pathPt = k => [lerp(-60, 1000, k) + Math.sin(k * 7) * 90, lerp(1740, 1060, k) - Math.sin(k * 3.1) * 60];
    ctx.strokeStyle = 'rgba(150,165,200,.6)'; ctx.lineWidth = 26; ctx.beginPath(); for (let i = 0; i <= 60; i++) { const [x, y] = pathPt(i / 60); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
    const N = 26, lose = inv(ct('c17') - .1, ct('c17') + 1.6, t);
    const rr = rng(77);
    const figs = [];
    for (let i = 0; i < N; i++) {
      const k = clamp(.88 - i * .033 + lt * .012), [x, y] = pathPt(k), sc = lerp(.62, .26, k);
      const survives = i % 4 === 0 || i < 2; const ft = rr();
      const a = survives ? 1 : 1 - inv(ft * .85, ft * .85 + .15, lose);
      figs.push([y, () => { if (a > 0) drawSil(i === 0 ? angronFig({ age: 'adult', nails: 6, aR: 10, aL: -10, step: Math.sin(t * 6) }) : rebelFig(i, { cloak: true, step: Math.sin(t * 6 + i), noWeapon: i % 2 === 0, aR: 15 }), x, y + (1 - a) * 16 * sc, sc, '#262b47', { a: Math.min(1, a * 1.6), rot: (1 - a) * (i % 2 ? 1.3 : -1.3) }); }]);
    }
    figs.sort((p, q) => p[0] - q[0]).forEach(f => f[1]());
    snow(t, 5, 110, .9);
    fg(1.9, 8, () => {
      const x = 980 - lt * 60;
      poly([[x - 260, H + 20], [x - 150, 1650], [x - 20, 1600], [x + 120, 1690], [x + 260, H + 20]], '#141a33');
      ctx.save(); ctx.translate(x - 60, 1640); rect(-12, -500, 24, 520, '#10142a'); for (let j = 0; j < 5; j++) { const y = -450 + j * 90, w = 50 + j * 20; poly([[0, y - 36], [w, y + 46], [-w * .8, y + 42]], '#10142a'); } ctx.restore();
    });
  }, { vig: .5, arc: (t, lt) => -20 + lt * 9 });

  // ================= 10. THE ARMIES / FAMILY =================
  cue(T.army + .1, 'march', 1, { dur: T.emperor - T.army });
  scene(T.army, T.family, (t, lt) => {
    rect(0, 0, W, H, vgrad(0, H, [[0, '#0c1028'], [.5, '#262c52'], [1, '#141830']]));
    stars(16, 120, t, { y1: 600 });
    mountainRange(560, '#39426e', 41, 260, '#cfd8ee');
    mountainRange(760, '#262c4f', 42, 200, '#9aa6c8');
    fogBand(800, 160, t, '120,130,180', .25, 10, 23);
    // valley full of soldiers with torches
    const pan = E.io(inv(T.army, T.family, t)) * 140;
    save(); ctx.translate(0, -pan);
    rect(0, 820, W, H + 400, vgrad(820, H + 200, [[0, '#2c2a48'], [1, '#17152a']]));
    for (let row = 0; row < 9; row++) {
      const y = 900 + row * 120, sc = .32 + row * .07, n = 13 - Math.floor(row / 3);
      for (let i = 0; i < n + 2; i++) {
        const x = (i + (row % 2) * .5) * (W / n) - 40 + Math.sin(t * 2 + i + row) * 3;
        drawSil(soldierFig(i), x, y + Math.sin(t * 4 + i * 1.7 + row) * 3, sc, '#120f22');
        if ((i + row) % 3 === 0) { const fl = .7 + .3 * Math.sin(t * 13 + i * 3 + row); circle(x + 40 * sc * 2, y - 300 * sc, 40 * sc * fl * 1.6, 'rgba(255,150,60,.25)'); circle(x + 40 * sc * 2, y - 300 * sc, 12 * sc * fl * 1.6, '#ffb04a'); }
        if ((i + row * 2) % 5 === 0 && row > 1) { const bx = x + 20, by = y - 330 * sc; line(bx, by, bx, y - 60 * sc, '#2a1d14', 5 * sc + 1); poly([[bx, by], [bx + 120 * sc, by + 20 * sc], [bx, by + 70 * sc]], '#5b2d82', INK, 2); }
      }
    }
    restore();
    snow(t, 6, 80, .7);
  }, { vig: .55 });
  scene(T.family, T.emperor, (t, lt) => {
    snowBG(t, { night: true, cam: 0 });
    { const ff = .75 + .15 * Math.sin(t * 11) + .1 * Math.sin(t * 23.7);
      setLight({ x: 150, y: 1560, col: '255,170,80', shade: '45,40,100', k: .5, rim: .8 * ff, pool: { r: 950, a: .2 * ff, dark: '70,70,120' }, cast: { a: .4 * ff, flat: .2 } }); }
    fogBand(1250, 200, t, '150,160,200', .16, 12, 13);
    // campfire glow
    const fl = .8 + .2 * Math.sin(t * 14) + .1 * Math.sin(t * 31);
    circle(150, 1560, 300 * fl, 'rgba(255,140,60,.16)');
    const g = 1530;
    const reb = [[360, 1370, 1], [720, 1370, 2], [180, 1400, 0], [900, 1400, 3], [70, 1450, 4], [1010, 1450, 5]];
    reb.forEach(([x, y, i]) => drawFig(rebelFig(i, { cloak: true, mood: i % 2 ? 'sad' : 'angry', aR: 20 }), x, y, 1.3, { flip: x > 540 }));
    groundShadow(540, g, 160, .25);
    drawFig(angronFig({ age: 'adult', mood: 'angry', nails: 6, nailGlow: .35, aR: 20, aL: -20, itemR: { fn: (f, hx, hy, a, gg) => propAxe(f, hx, hy, a, gg, { tilt: 160, len: 110 }) } }), 540, g, 1.9);
    // fire
    line(95, 1650, 205, 1625, '#5b3a22', 18); line(95, 1625, 205, 1650, '#4a2e1a', 18);
    for (const [dx, h, c] of [[-28, 70, '#e8572a'], [26, 80, '#e8572a'], [0, 120, '#ffb347'], [0, 60, '#fff0a0']]) { const hh = h * fl; ctx.beginPath(); ctx.moveTo(150 + dx - h * .32, 1630); ctx.quadraticCurveTo(150 + dx - h * .3, 1630 - hh * .6, 150 + dx + Math.sin(t * 9 + dx) * 6, 1630 - hh); ctx.quadraticCurveTo(150 + dx + h * .3, 1630 - hh * .6, 150 + dx + h * .32, 1630); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke(); }
    snow(t, 7, 120, .9);
  }, { vig: .55 });

  // ================= 11. THE GOLDEN STRANGER =================
  const gT = wt('c20', 'golden') - .3, landT = gT + 1.9;
  cue(T.refuse + .05, 'growl', .7, { dur: 1.1 });
  cue(gT - .1, 'choir', .9, { dur: T.refuse - gT + .4 }); cue(ct('c24') + .1, 'choiro', 1.0, { dur: 2.2 }); cue(gT, 'shine', 1.1); cue(landT, 'land', .9); cue(landT, 'sub', .9); cue(ct('c21') + .2, 'hum', .8);
  impact(landT, 20, null, 0, { zoom: .05, x: 790, y: 1300, dir: [0, 1], chroma: 6 });
  scene(T.emperor, T.hall, (t, lt) => {
    nightSnowBG(t);
    const g = 1500, EX = 790;
    const beamA = E.io(inv(gT, gT + .6, t));
    const mc = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',');
      setLight({ x: 790, y: 950, col: mc([170, 195, 255], [255, 225, 140], beamA), shade: '25,28,70', k: .5, rim: .35 + .55 * beamA, pool: { r: 1100, a: .16 * beamA, dark: '70,70,120' }, cast: { a: .25 + .2 * beamA, flat: -.24, gy: 1500 } });
    fogBand(1330, 220, t, mc([150, 160, 200], [255, 225, 160], beamA * .7), .14 + .1 * beamA, 12, 17);
    const teleT = ct('c24') + .95; // within the teleport section
    const empGone = t > teleT + .5;
    const beamK = beamA * (t > teleT ? 1 - inv(teleT, teleT + .5, t) : 1);
    if (!empGone) { godRays(EX, -200, t, beamK); beam(EX, beamK, t, 330); }
    const refuse = t > T.refuse;
    // rebels
    const reb = refuse ? [[250, 1370, 1], [110, 1390, 0], [380, 1400, 2], [40, 1450, 3], [300, 1460, 4]] : [[200, 1370, 1], [90, 1390, 0], [30, 1450, 3]];
    const died = inv(ct('c25') + .2, ct('c25') + 1.9, t);
    const drift = E.io(inv(teleT + .6, teleT + 1.8, t)) * 220;
    reb.forEach(([x0, y, i], j) => {
      const x = x0 + drift;
      const fall = clamp(died * reb.length - j);
      const shade = inv(gT + .1, gT + .4, t) * (1 - inv(landT + .5, landT + .9, t)), flinch = react(t - landT - j * .03, .45), reachA = inv(teleT + .2, teleT + .5, t) * (1 - inv(teleT + 1.6, teleT + 2.2, t));
      const fig = rebelFig(i, { cloak: true, mood: t > teleT ? 'sad' : t > gT && t < landT + .9 ? 'worried' : 'angry', aR: 20 + 125 * shade + 85 * reachA, bendR: 105 * shade, lookY: (t > teleT && fall === 0) || (t > gT && t < landT) ? -1 : 0, look: .6 * reachA, crouch: .35 * flinch });
      if (fall <= 0) drawFig(fig, x - flinch * 22, y, 1.3, { rot: -.06 * flinch });
      else { drawFig(fig, x - fall * 40, y + fall * 14, 1.3, { rot: -fall * 1.45, a: 1 - fall * .3 }); }
    });
    // Angron
    if (t < teleT + .45) {
      const offer = inv(ct('c21'), ct('c21') + .4, t);
      const tk = inv(teleT, teleT + .45, t);
      const awe = inv(gT, gT + .3, t) * (1 - inv(T.refuse - .1, T.refuse + .1, t)), hard = inv(T.refuse - .05, T.refuse + .2, t);
      const fig = angronFig({ age: 'adult', mood: refuse ? 'angry' : t > gT ? 'worried' : 'angry', nails: 6, nailGlow: .3, lookY: t > gT && t < landT ? -1 : 0, look: refuse ? -1 : 1,
        brow: lerp(lerp(.7, -.7, awe), 1, hard), lid: refuse ? .22 : 0, clench: hard * .9, browY: -.03 * awe,
        aL: refuse ? -14 : -20, aR: refuse ? 14 : 20, bendL: refuse ? 118 : 10, bendR: refuse ? 112 : 10, fist: refuse, armBehind: refuse ? 'L' : null, veins: refuse ? .5 : 0, vein: { phase: (t * 1.6) % 1, t } });
      const ax = refuse ? 480 : 340;
      drawFig(fig, ax, g - tk * 340, 1.8, { flip: refuse, a: 1 - tk });
      if (t > teleT) beam(ax, 1 - inv(teleT + .3, teleT + .9, t), t, 280, '#ffffff');
    } else {
      // motes rising where he stood
      const q = inv(teleT + .45, teleT + 3, t); for (let i = 0; i < 18; i++) { const r = rng(i + 5); circle(480 + (r() - .5) * 160, g - 120 - q * 1000 * (.5 + r()), 7 * (1 - q), `rgba(255,240,200,${1 - q})`); }
    }
    // Emperor
    if (!empGone) {
      const dk = E.outC(inv(gT + .15, landT, t));
      const ey = lerp(-300, g, dk);
      const reach = inv(ct('c21'), ct('c21') + .5, t), raise = inv(ct('c24') + .2, ct('c24') + .6, t);
      const aR = raise > 0 ? lerp(70, 165, E.back(raise)) : lerp(10, 70, E.back(reach));
      if (t > landT - .2) alpha(beamA, () => { ctx.fillStyle = 'rgba(255,230,150,.35)'; ctx.beginPath(); ctx.ellipse(EX, g, 250, 44, 0, 0, 7); ctx.fill(); });
      // landing: shockwave, snow blown outward, scorched glowing ring
      if (t > landT) {
        const lq = t - landT;
        dustRing(EX, g, t, landT, 420, '255,236,190');
        alpha(1 - inv(landT, landT + 1.2, t), () => { ctx.beginPath(); ctx.ellipse(EX, g, 120 + lq * 900, 24 + lq * 170, 0, 0, 7); ctx.strokeStyle = 'rgba(255,244,210,.8)'; ctx.lineWidth = 10 * (1 - inv(landT, landT + 1.2, t)) + 1; ctx.stroke(); });
        for (let i = 0; i < 26; i++) { const r = rng(i * 13 + 2), sd = r() < .5 ? -1 : 1, q = clamp(lq / (.6 + r() * .6)); if (q >= 1) continue; circle(EX + sd * (60 + q * (300 + r() * 380)), g - 20 - Math.sin(q * Math.PI) * (80 + r() * 160), 6 + r() * 8, `rgba(255,255,255,${.9 * (1 - q)})`); }
      }
      // hologram of the legion behind him when offering
      const holo = inv(ct('c21') + .2, ct('c21') + .9, t) * (1 - inv(T.refuse + .3, T.refuse + .9, t));
      if (holo > 0) alpha(holo * .6, () => { for (let i = 0; i < 5; i++) drawSil(marineFig({}), 600 + i * 95, 1080 + (i % 2) * 40, .75, 'rgba(140,200,255,.8)'); withT(EX, 700, 1, 0, () => legionIcon(LEGIONS[11], 0, 0, 85, { a: 1 })); });
      const ea = t > teleT + .3 ? 1 - inv(teleT + .3, teleT + .6, t) : 1;
      const lc = t < landT ? -.12 * (1 - inv(landT - .3, landT, t)) : t < landT + .07 ? .9 * E.outC(inv(landT, landT + .07, t)) : .9 * (1 - E.io(inv(landT + .25, landT + 1.05, t)));
      const warm = inv(ct('c21'), ct('c21') + .3, t) * (1 - inv(T.refuse, T.refuse + .25, t)), stern = inv(T.refuse + .1, T.refuse + .4, t), will = inv(ct('c24'), ct('c24') + .3, t);
      const efig = emperorFig({ aR, aL: -20, bendR: raise > 0 ? lerp(25, 0, raise) : 25 * reach, bendL: 12, mood: 'calm', look: -1, t, eyeGlow: `rgba(255,220,110,${.6 + .4 * beamA})`,
        mouth: warm > .5 ? 'smile' : stern > .5 ? 'flat' : undefined, brow: -.2 * warm + .45 * stern + .4 * will, lid: .12 * stern + .1 * will,
        crouch: lc, stance: 1 + .45 * clamp(lc / .9) });
      const hy = ey + efig.geo.headY * 1.9;
      emperorHalo(EX, hy, 175, t, ea * (.35 + .65 * beamA));
      alpha(ea * (.55 + .2 * Math.sin(t * 3)), () => figAura(efig, EX, ey, 1.9, 'rgba(255,214,110,.9)', 60, { flip: true }));
      drawFig(efig, EX, ey, 1.9, { flip: true, a: ea });
      // psychic lightning crackles from the raised hand as he takes Angron
      if (raise > .5 && t < teleT + .4) { const hw = armWorld(efig, EX, ey, 1.9, 1, aR, { flip: true }); const L = efig.geo.armLen * 1.9, hx = hw.x + Math.cos(hw.th) * L, hyy = hw.y + Math.sin(hw.th) * L;
        for (let k = 0; k < 2; k++) lightning(hx, hyy, hx + (k ? -260 : -120) + Math.sin(t * 40 + k) * 60, hyy - 260 - k * 120, Math.floor(t * 18) * 3 + k, .8 * inv(.5, .8, raise)); }
    }
    // dawn of the massacre
    if (died > 0) {
      alpha(died * .55, () => rect(0, 0, W, H, 'rgba(120,10,10,1)'));
      for (let i = 0; i < 12; i++) { const x = i * 98 + 20, rise = E.outC(clamp(died * 1.6 - i * .03)); drawSil(soldierFig(i), x, H + 300 - rise * 420, 1.15, '#0d0910'); }
    }
    flash(t < teleT + .45 ? E.inQ(inv(teleT + .1, teleT + .45, t)) : 1 - inv(teleT + .45, teleT + 1.2, t), '#fff');
    snow(t, 8, 110, .85);
    fg(2.2, 6, () => { for (let i = 0; i < 9; i++) { const r = rng(400 + i), q = ((t * (.08 + r() * .06) + r()) % 1); circle(r() * W + Math.sin(t * .7 + i) * 60, -80 + q * (H + 160), 16 + r() * 22, `rgba(235,240,255,${.5 + r() * .3})`); } });
    alpha(inv(T.hall - .45, T.hall, t), () => rect(0, 0, W, H, '#000'));
  }, { vig: .55, arc: (t, lt) => -lt * 7 });
  const teleT = ct('c24') + .95;
  impact(teleT + .4, 22, 'teleport', 1.3, { chroma: 14 }); cue(ct('c25') + .3, 'charge', .8);

  // ================= 12. AMONG THE WAR HOUNDS =================
  const off1 = ct('c27') + .1, p1 = off1 + .95, off2 = p1 + .55, p2 = off2 + .55;
  cue(T.hall + .05, 'shiphum', 1, { dur: T.name - T.hall }); hitFX(p1, 1.1, { metal: 1, stab: 1 }); cue(p1 + .7, 'bodyfall', .8); impact(p1, 26, null, 0, { zoom: .08, dir: [1, 0], x: 770, y: 1100, frame: true }); hitFX(p2, 1.1, { metal: 1, stab: 1 }); cue(p2 + .7, 'bodyfall', .8); impact(p2, 26, null, 0, { zoom: .08, dir: [-1, 0], x: 310, y: 1100, chroma: 5 });
  cue(off1 + .3, 'step', .6); cue(off2 + .2, 'step', .6); cue(p1 - .02, 'foot', 1.4); cue(p2 - .02, 'foot', 1.4);
  cutIn(p1, .17, 700, 1100, 1.35); cutIn(p2, .17, 380, 1100, 1.35);
  scene(T.hall, T.sons, (t0, lt) => {
    const t = hitStop(t0, [[p1, .1], [p2, .1]]);
    hallBG(t);
    { const hk = [p1, p2].reduce((m, h) => m + (t0 >= h ? Math.exp(-(t0 - h) * 7) : 0), 0);
      setLight({ x: 540, y: 560, col: '160,200,255', shade: '20,25,55', k: .5, rim: .6 + .6 * hk, wash: hk > .05 ? ['255,255,255', .25 * hk, 'screen'] : null, cast: { a: .35, flat: -.3 }, rim2: { x: 540, y: 1180, col: '255,50,30', k: .45 + .5 * hk } }); }
    hallShafts(t, 1);
    const g = 1500;
    const scared = inv(p1, p1 + .6, t);
    const ring4 = [[300, 1330], [780, 1330], [110, 1360], [970, 1360]];
    ring4.forEach(([x, y], i) => {
      const fl = Math.max(react(t0 - p1 - .04 - Math.abs(x - 770) / 3000, .4) * (x > 540 ? 1 : .55), react(t0 - p2 - .04 - Math.abs(x - 310) / 3000, .4) * (x < 540 ? 1 : .55));
      drawFig(marineFig({ aR: 15 + 10 * scared + 70 * fl, aL: -15 - 10 * scared - 70 * fl, bendR: 14 + 40 * scared + 50 * fl, bendL: 14 + 40 * scared + 50 * fl, crouch: .38 * scared + .3 * fl, stance: 1 + .4 * scared, footR: [-10 * scared, 0], footL: [-6 * scared, 0] }), x + (x < 540 ? -1 : 1) * (scared * 70 + fl * 26), y, 1.05, { flip: x > 540, rot: (x < 540 ? -1 : 1) * .08 * fl });
    });
    // officer 1 from the right
    const o1in = E.outC(inv(off1, off1 + .5, t)), o1fly = inv(p1, p1 + .7, t);
    let tagAt = null, bub = [];
    if (o1fly < 1) {
      const x = lerp(1260, 810, o1in) + E.outC(o1fly) * 650, y = g - Math.sin(o1fly * Math.PI) * 560;
      drawFig(marineFig({ officer: true, aL: -40, aR: 10 }), x, y, 1.45, { flip: true, rot: o1fly * 8 });
      if (o1fly === 0 && o1in > .9) { tagAt = [Math.min(x, 820), g - 410]; bub.push([x - 30, g - 530]); }
    }
    const o2in = E.outC(inv(off2, off2 + .4, t)), o2fly = inv(p2, p2 + .7, t);
    if (o2in > 0 && o2fly < 1) {
      const x = lerp(-200, 275, o2in) - E.outC(o2fly) * 650, y = g - Math.sin(o2fly * Math.PI) * 560;
      drawFig(marineFig({ officer: true, aR: 40, aL: -10 }), x, y, 1.45, { rot: -o2fly * 8 });
      if (o2fly === 0 && o2in > .9) bub.push([x + 40, g - 500]);
    }
    // Angron
    // wind up, swing through, hold, recover — a backhand each way
    const HR = [[0, 15], [p1 - .45, 15], [p1 - .14, -50, E.outC], [p1, 105, E.inQ], [p1 + .35, 95], [p1 + .65, 15]];
    const HL = [[0, -15], [p2 - .45, -15], [p2 - .14, 55, E.outC], [p2, -105, E.inQ], [p2 + .35, -95], [p2 + .65, -15]];
    const HROT = [[0, 0], [p1 - .14, -.08], [p1, .14, E.inQ], [p1 + .4, 0], [p2 - .14, .08], [p2, -.14, E.inQ], [p2 + .4, 0]];
    const BR = [[0, 14], [p1 - .45, 14], [p1 - .14, 120, E.outC], [p1, 0, E.inQ], [p1 + .35, 8], [p1 + .65, 14]];
    const BL = [[0, 14], [p2 - .45, 14], [p2 - .14, 120, E.outC], [p2, 0, E.inQ], [p2 + .35, 8], [p2 + .65, 14]];
    const HLEG = [[0, { c: .15, st: 1.3, fR: [0, 0], fL: [0, 0], bx: 0 }], [p1 - .45, { c: .15 }], [p1 - .14, { c: .3, fR: [-4, 0], fL: [-6, 0], bx: -12 }, E.outC],
      [p1, { c: .52, fR: [30, 0], fL: [-10, 0], bx: 24 }, E.inQ], [p1 + .35, { c: .4, bx: 18 }], [p1 + .65, { c: .2, fR: [0, 0], fL: [0, 0], bx: 0 }],
      [p2 - .45, { c: .2 }], [p2 - .14, { c: .3, fR: [6, 0], fL: [4, 0], bx: 12 }, E.outC], [p2, { c: .52, fR: [10, 0], fL: [-30, 0], bx: -24 }, E.inQ], [p2 + .35, { c: .4, bx: -18 }], [p2 + .65, { c: .25, fR: [0, 0], fL: [0, 0], bx: 0 }]];
    const legAt = tt => { const L = kfo(tt, HLEG); return { crouch: L.c, stance: L.st, footR: L.fR, footL: L.fL, flap: -(L.bx - kfo(tt - .05, HLEG).bx) * .9 }; };
    const aR = kf(t, HR), aL = kf(t, HL), hrot = kf(t, HROT);
    const hj = (noise1(t * 37, 41) - .5) * 2 * 6 + kfo(t, HLEG).bx, hrt = hrot + (noise1(t * 31, 42) - .5) * .02;
    groundShadow(540 + hj, g, 160);
    const roarK = Math.max(inv(p1 + .03, p1 + .12, t) * (1 - inv(p1 + .6, p1 + .72, t)), inv(p2 + .03, p2 + .12, t) * (1 - inv(p2 + .6, p2 + .72, t))); // roar on the follow-through, not on contact
    const hf = angronFig({ age: 'adult', mood: 'rage', redEyes: true, nails: 6, nailGlow: .6 + .3 * Math.sin(t * 8), aR, aL, bendR: kf(t, BR), bendL: kf(t, BL), fist: true, shackles: true, veins: .85, vein: { phase: (t * 2) % 1, t }, mouth: roarK > .05 ? 'roar' : undefined, jaw: roarK, lid: .3, browShake: .4, ...legAt(t) });
    silGlow(hf, 540 + hj, g, 1.9, '#ff2a12', .3 + .4 * roarK + .1 * Math.sin(t * 9), .07 + .05 * roarK, { rot: hrt });
    for (const back of [.09, .05]) { const ar0 = kf(t - back, HR), al0 = kf(t - back, HL); if (Math.abs(ar0 - aR) + Math.abs(al0 - aL) > 40) drawSil(angronFig({ age: 'adult', nails: 6, aR: ar0, aL: al0, bendR: kf(t - back, BR), bendL: kf(t - back, BL), ...legAt(t - back) }), 540 + hj, g, 1.9, `rgba(255,40,20,${back < .07 ? .35 : .2})`, { rot: kf(t - back, HROT) }); }
    for (const [side, keys] of [[1, HR], [-1, HL]]) { const a0 = kf(t - .08, keys), a1 = kf(t, keys); if (Math.abs(a1 - a0) > 30) { const w0 = armWorld(hf, 540 + hj, g, 1.9, side, a0, { rot: hrt }), w1 = armWorld(hf, 540 + hj, g, 1.9, side, a1, { rot: hrt }); const hw1 = handWorld(hf, 540 + hj, g, 1.9, side, { rot: hrt }), rr = Math.hypot(hw1.x - w1.x, hw1.y - w1.y); swingTrail(w1.x, w1.y, 40, rr + 30, w0.th, w1.th, '255,200,180', .55); } }
    drawFig(hf, 540 + hj, g, 1.9, { rot: hrt });
    if (tagAt) tag('LEGION MASTER GHEER', tagAt[0], tagAt[1]);
    bub.forEach(([bx, by]) => bubble(bx, by, t));
    impactBurst(770, g - 400, t0, p1, 150, '#9fd8ff'); impactBurst(310, g - 400, t0, p2, 150, '#9fd8ff');
    { const q = E.io(clamp(lt / 2.6)); if (q < 1) fg(2.1, 10, () => { const x = -230 + q * 1520; rect(x, -40, 190, H + 80, '#05070c'); rect(x + 30, -40, 26, H + 80, 'rgba(90,110,150,.35)'); }); }
  }, { vig: .55, arc: (t, lt) => 40 - 80 * E.io(clamp(lt / 2.6)) });
  bot(p1, off2 + .5, 'THE GREETING'); bot(p2, T.sons - .15, 'THE REPLY');
  cue(p1 + .04, 'growl', .9, { dur: .9 }); cue(p2 + .04, 'growl', 1.0, { dur: 1.0 }); rageWindow(p1 + .35, p2 + .9, .6, 140);

  // ================= 13. THE SONS TAKE THE NAILS =================
  const sonN = [0, 1, 2, 3].map(i => ct('c28') + .55 + i * .5);
  sonN.forEach(nt => { impact(nt, 8, 'clink', .8); cue(nt + .12, 'clink', .6); });
  cue(ct('c29') + .1, 'braam', .7); cue(ct('c29') + .05, 'growl', .8, { dur: 1.4 }); rageWindow(ct('c29'), T.name, .7, 120);
  scene(T.sons, T.name, (t, lt) => {
    hallBG(t, true);
    setLight({ x: 540, y: 1000, col: '255,60,40', shade: '40,5,15', k: .55, rim: .55, minS: 1.1, cast: { a: .35, flat: -.3 } });
    fogBand(1560, 200, t, '150,30,30', .2, 14, 19);
    // looming primarch
    const eyes = .5 + .5 * inv(ct('c29'), ct('c29') + .3, t);
    { const lf = angronFig({ age: 'adult', mood: 'rage', redEyes: true, nails: 6, nailGlow: eyes, aR: 15, aL: -15, veins: .6 + .4 * eyes, vein: { phase: (t * 1.8) % 1, t } }), lx = 540 + (noise1(t * 30, 51) - .5) * 8;
      silGlow(lf, lx, 1330, 2.8, '#ff2410', .25 + .35 * eyes * (.8 + .2 * Math.sin(t * 7)), .07);
      drawFig(lf, lx, 1330, 2.8, { a: .95, outline: '#7a2a2a' }); }
    rect(0, 0, W, H, 'rgba(10,8,14,.5)');
    const g = 1580, xs = [140, 400, 680, 940];
    xs.forEach((x, i) => {
      const pop = [0, 1, 2].map(j => E.back(inv(sonN[i] + j * .1, sonN[i] + j * .1 + .1, t)));
      const red = t > sonN[i] + .4;
      const skin = [SKIN.fair, SKIN.tan, SKIN.pale, SKIN.brown][i];
      const buck = Math.max(...[0, 1, 2].map(j => react(t - sonN[i] - j * .1, .35))), rise = inv(sonN[i] + .4, sonN[i] + .7, t), shk = buck * 10 * (noise1(t * 40, 70 + i) - .5);
      const f = marineFig({ helm: false, skin, nails: 3, nailPop: pop, nailGlow: red ? .9 : 0, mood: red ? 'rage' : 'pain', redEyes: red, aR: red ? 22 : 15 + 30 * buck, aL: red ? -22 : -15 - 30 * buck, bendR: red ? 48 : 12 + 60 * buck, bendL: red ? 48 : 12 + 60 * buck, fist: red || buck > .2,
        crouch: .5 * buck + .14 * rise, stance: 1 + .35 * rise, clench: buck > .1 ? 1 : 0, lid: red ? .26 : undefined });
      drawFig(f, x + shk, g, 1.22, { flip: x > 540 });
      withT(x + (x > 540 ? -92 : 92), g - 38, 1, x > 540 ? .32 : -.32, () => {
        ctx.save(); ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fillStyle = '#e8ebee'; ctx.fill(); ctx.clip();
        rect(-8, -44, 16, 40, '#2d5fae'); rect(-44, 20, 88, 30, '#c9ced6'); ctx.restore();
        circle(0, 0, 42, null, INK, 4);
        circle(-15, -2, 9, '#3fbf5a', INK, 3); circle(15, -2, 9, '#3fbf5a', INK, 3);
        ctx.beginPath(); ctx.roundRect(-14, 14, 28, 16, 5); ctx.fillStyle = '#7d8590'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
        line(-6, 17, -6, 27, INK, 2); line(0, 17, 0, 27, INK, 2); line(6, 17, 6, 27, INK, 2);
      });
      sparks(x, g - 320, inv(sonN[i], sonN[i] + .45, t), 90 + i, 12, '#ffcf6a', 120);
    });
  }, { vig: .55 });

  // ================= 14. A NEW NAME =================
  const slam = T.we + .28;
  cue(slam - .6, 'riser', 1); cue(slam - .2, 'gap', 1, { dur: .2 }); cue(slam, 'sub', 1.3); cue(slam, 'stab', 1.2); impact(slam, 34, 'boom', 1.4, { zoom: .1, x: 540, y: 900, frame: 'lines', chroma: 12 }); cue(slam, 'braam', 1.3);
  scene(T.name, T.we, (t, lt) => {
    hallBG(t);
    setLight({ x: 540, y: 560, col: '160,200,255', shade: '20,25,55', k: .45, rim: .55, cast: { a: .3, flat: -.3 } });
    hallShafts(t, .8);
    // War Hounds banner
    const bx = 540, by = 640;
    line(bx - 200, by - 20, bx + 200, by - 20, '#6b5a2a', 12);
    poly([[bx - 170, by - 20], [bx + 170, by - 20], [bx + 170, by + 420], [bx, by + 360], [bx - 170, by + 420]], '#e8ebee', INK, 5);
    houndHead(bx, by + 170, 90);
    for (let row = 0; row < 2; row++) for (let i = 0; i < 5 - row; i++) drawFig(marineFig({ aR: row ? 15 : 170 + 6 * Math.sin(t * 6 + i), aL: -15, bendR: row ? 14 : 6, bendL: 14, fistR: !row }), 110 + i * 215 + row * 107, 1420 + row * 160, 1.0 + row * .2, { flip: i > 2 });
  }, { vig: .55 });
  scene(T.we, T.end, (t, lt) => {
    const k = inv(T.we, slam, t);
    rect(0, 0, W, H, '#5c0a0c');
    ctx.save(); ctx.translate(540, 900); ctx.rotate(t * .12);
    for (let i = 0; i < 18; i++) { ctx.rotate(Math.PI / 9); poly([[0, 0], [-90, -1400], [90, -1400]], i % 2 ? 'rgba(160,20,22,.9)' : 'rgba(120,10,14,.9)'); }
    ctx.restore();
    circle(540, 900, 420, rgrad(540, 900, 50, 520, [[0, 'rgba(255,90,60,.55)'], [1, 'rgba(255,40,30,0)']]));
    const sc = t < slam ? lerp(3.2, 1, E.inC(k)) : 1 + .05 * Math.exp(-(t - slam) * 4) * Math.sin((t - slam) * 25);
    const a = t < slam ? E.outQ(k) : 1;
    withT(540, 900, sc, 0, () => legionIcon(LEGIONS[11], 0, 0, 230, { a, ring: '#e0b23c' }));
    const q = inv(slam, slam + .6, t); ring(540, 900, E.outC(q) * 900, '#ffd9a0', 30 * (1 - q), 1 - q);
    const tk = inv(slam + .1, slam + .4, t);
    capText('WORLD EATERS', W / 2, 1220, 150, '#f3ede3', { a: tk, sc: lerp(1.4, 1, E.back(tk)), font: 'Anton', weight: 400 });
    serifText('XII LEGION ASTARTES', W / 2, 1445, 54, '#f3cf6a', inv(slam + .4, slam + .8, t), 700, 5);
    embers(t, 9, 70, .9);
    flash(.9 * (1 - inv(slam, slam + .25, t)) * (t > slam ? 1 : 0), '#fff2e0');
  }, { vig: .45 });

  // ================= 15. END CARD =================
  cue(T.end, 'endhit', .8); cue(T.end + .45, 'motif', .7);
  T.thumb = T.fin - 2;
  scene(T.end, T.thumb, (t, lt) => {
    rect(0, 0, W, H, '#1c1512');
    const k1 = inv(ct('c32') - .05, ct('c32') + .2, t), k2 = inv(ct('c33') - .05, ct('c33') + .2, t);
    capText('HE GAINED A FATHER.', W / 2, 470, 104, '#f3ede3', { a: k1, sc: lerp(1.2, 1, E.back(k1)), font: 'Anton', weight: 400 });
    capText('AND LOST HIS FAMILY.', W / 2, 590, 104, '#e3342b', { a: k2, sc: lerp(1.2, 1, E.back(k2)), font: 'Anton', weight: 400 });
    const ak = E.back(inv(T.end + .3, T.end + .7, t));
    withT(540, 960, ak, 0, () => {
      circle(0, 0, 232, '#d4a537'); circle(0, 0, 216, '#1c1512');
      if (window.AVATAR && window.AVATAR.complete) { ctx.save(); ctx.beginPath(); ctx.arc(0, 0, 212, 0, 7); ctx.clip(); ctx.drawImage(window.AVATAR, -240, -240, 480, 480); ctx.restore(); }
      circle(0, 0, 224, null, '#d4a537', 14);
    });
    serifText('@AVANZO.TV', W / 2, 1290, 66, '#efe8dc', inv(T.end + .5, T.end + .8, t), 700, 1);
    serifText('Should he have died with them?', W / 2, 1410, 46, '#efe8dc', inv(ct('c33') + .4, ct('c33') + .8, t), 700);
    serifText('Yes or No — Horus Heresy next?', W / 2, 1490, 42, '#d4a537', inv(ct('c33') + .7, ct('c33') + 1.1, t), 700);
  }, { noVig: true });

  // ================= THUMBNAIL (last 2 s, so it can be picked as the cover frame) =================
  cue(T.thumb, 'endhit', .9);
  scene(T.thumb, T.fin + 1, (t) => {
    rect(0, 0, W, H, rgrad(540, 1150, 60, 1500, [[0, '#c41d12'], [.55, '#5a0707'], [1, '#120102']]));
    for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2, a2 = a + Math.PI / 28 * .55;
      poly([[540, 1150], [540 + Math.cos(a) * 2200, 1150 + Math.sin(a) * 2200], [540 + Math.cos(a2) * 2200, 1150 + Math.sin(a2) * 2200]], 'rgba(255,90,50,.10)'); }
    embers(0.6, 7, 70, 1);
    setLight({ x: 540, y: 1950, col: '255,80,50', shade: '50,0,10', k: .6, rim: .9, d: 22, wash: ['255,140,130', .15] });
    const fig = angronFig({ age: 'adult', mood: 'rage', redEyes: true, nails: 6, nailGlow: 1.3, aL: -30, aR: 30, bendL: 60, bendR: 60, fist: true,
      crouch: .35, stance: 1.6, veins: 1, vein: { grow: 1, phase: .3, t: 0 }, clench: .6, lid: .3, mouth: 'roar', jaw: 1, browShake: 0 });
    const s = 4.3, fx = 540, fy = 1150 + (193.2 - 9) * s;
    softSil(fig, s * 1.25, '#140002', .55, {}, c => c.translate(fx, fy - 40));
    silGlow(fig, fx, fy, s, '#ff2a12', .55, .1);
    drawFig(fig, fx, fy, s);
    // title, kept in the upper third, clear of the app buttons at the bottom and right
    capText('XII · ANGRON', W / 2, 150, 64, CAP_GOLD, { font: 'Anton', weight: 400 });
    capText('THEY PUT NAILS', W / 2, 250, 150, '#f6f0e4', { font: 'Anton', weight: 400 });
    capText('IN HIS BRAIN', W / 2, 410, 150, '#ff3b2c', { font: 'Anton', weight: 400 });
  }, { noCam: true, vig: .55 });

  for (const sc of SCENES) if ([0, T.slider, T.end].includes(sc.from)) sc.noCam = true; // map, slider and end card stay locked

  // ================= CAPTIONS =================
  const G = (t0, t1, ...lines) => capGroup(t0, t1, lines);
  const grey = (text, t) => ({ text, color: CAP_GREY, t }), red = (text, t) => ({ text, color: CAP_RED, t });
  const HEAVY = ['impact', 'boom', 'braam', 'sub', 'stab', 'snap', 'land', 'teleport', 'hit', 'shatter', 'endhit', 'bodyfall', 'clink', 'gate'];
  const redS = (text, t) => { if (!CUES.some(c => Math.abs(c.t - t) < .35 && HEAVY.includes(c.type))) cue(t - .25, 'sting', .45); return red(text, t); };
  G(ct('c1'), T.planet - .55, grey('THEY PUT NAILS IN HIS BRAIN...', ct('c1')), redS('AND MADE HIM KILL FOR A CROWD.', wt('c1', 'and')));
  G(ct('c3'), T.pod, grey('A WORLD RULED BY THE HIGH RIDERS.', ct('c3')), red('WHERE SLAVES BLED FOR SPORT.', wt('c3', 'where')));
  G(ct('c4'), T.sold, grey('THE CHILD FELL FROM THE STARS.', ct('c4')), redS('SLAVERS FOUND HIM FIRST.', ct('c5')));
  G(ct('c6'), T.arena, grey('THEY SOLD HIM TO THE FIGHTING PITS', ct('c6')), red("OF DESH'EA.", wt('c6', 'of')));
  G(ct('c7'), T.masters, grey('THE CROWD WANTED BLOOD.', ct('c7')), red('HE GAVE THEM RIVERS.', ct('c8')));
  G(ct('c9'), memIn - .02, grey('HIS MASTERS WANTED MORE.', ct('c9')), red('THEY ORDERED HIM TO KILL OENOMAUS,', ct('o1')));
  G(memIn, T.surgery, grey('THE GLADIATOR WHO RAISED HIM LIKE A SON.', ct('o2')), redS('HE REFUSED.', ct('o3')));
  G(ct('c10'), T.pain, grey("SO THEY DROVE THE BUTCHER'S NAILS INTO HIS SKULL...", ct('c10')), redS('...AND SET HIM ON OENOMAUS ANYWAY.', ct('o4')));
  G(ct('c11'), T.revolt, grey('THE NAILS PUNISHED EVERY FEELING...', ct('c11')), { ...red('EXCEPT RAGE.', ct('c12')), shake: 1 });
  G(ct('c13'), ct('c14') - .05, grey('SO HE TURNED THAT RAGE ON HIS MASTERS.', ct('c13')));
  G(ct('c14'), T.mount, grey('HE BROKE HIS CHAINS.', ct('c14')), red('AND FREED HIS BROTHERS AND SISTERS.', ct('c15')));
  G(ct('c16'), T.army, grey('THEY FLED INTO THE MOUNTAINS.', ct('c16')), redS('HUNDREDS BECAME FIFTY.', ct('c17')));
  G(ct('c18'), T.emperor, grey("THE HIGH RIDERS' ARMIES CLOSED IN.", ct('c18')), redS('ANGRON WOULD DIE WITH HIS FAMILY.', ct('c19')));
  G(ct('c20'), ct('c21') - .05, grey('ON THE EVE OF THE FINAL BATTLE...', ct('c20')), red('A GOLDEN STRANGER CAME DOWN FROM THE SKY.', wt('c20', 'golden') - .12));
  G(ct('c21'), T.refuse, grey('HE OFFERED ANGRON A LEGION.', ct('c21')));
  G(ct('c22'), T.tele, grey('ANGRON REFUSED.', ct('c22')), redS('HE WOULD NOT LEAVE THEM.', ct('c23')));
  G(ct('c24'), T.hall - .4, grey('SO THE EMPEROR TOOK HIM ANYWAY.', ct('c24')), red('HIS BROTHERS AND SISTERS DIED WITHOUT HIM.', ct('c25')));
  G(ct('c26'), T.sons, grey('HE WOKE AMONG THE WAR HOUNDS...', ct('c26')), red('AND KILLED EVERY OFFICER WHO TRIED TO SPEAK TO HIM.', ct('c27')));
  G(ct('c28'), T.name, grey('HIS SONS DROVE THE NAILS INTO THEIR OWN SKULLS...', ct('c28')), redS('...TO BE LIKE HIM.', ct('c29')));
  G(ct('c30'), T.we - .02, grey('HE GAVE THEM A NEW NAME.', ct('c30')));

  // a soft whoosh on every hard cut keeps the pacing tight
  for (const s of SCENES.slice(1)) if (!CUES.some(c => Math.abs(c.t - s.from) < .2)) cue(s.from - .05, 'cut', .5);
  CUES.sort((a, b) => a.t - b.t);
}

// ---------- scene-specific drawing ----------
function galaxyMap(t) {
  const cx = 540, cy = 970, rx = 480, ry = 300;
  // warp-storm blotches under
  const r = rng(5);
  const blob = (n) => { ctx.beginPath(); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; const k = 1 + .14 * (noise1(a * 2.2, 3) - .5) * 2 + .06 * Math.sin(a * 7); const x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.closePath(); };
  blob(120); ctx.fillStyle = rgrad(cx, cy, 50, rx, [[0, '#f1e8d2'], [1, '#d9c9a6']]); ctx.fill(); ctx.strokeStyle = '#7a6440'; ctx.lineWidth = 3; ctx.stroke();
  ctx.save(); blob(120); ctx.clip();
  // spiral dust
  for (let i = 0; i < 380; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()); const x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d; ctx.fillStyle = `rgba(70,50,30,${.15 + r() * .35})`; ctx.fillRect(x, y, 2 + r() * 3, 2 + r() * 3); }
  ctx.setLineDash([6, 8]); ctx.strokeStyle = 'rgba(110,80,40,.5)'; ctx.lineWidth = 2;
  for (const s of [.35, .7]) { ctx.beginPath(); ctx.ellipse(cx, cy, rx * s, ry * s, 0, 0, 7); ctx.stroke(); }
  line(cx - rx, cy, cx + rx, cy, 'rgba(110,80,40,.35)', 2); line(cx, cy - ry, cx, cy + ry, 'rgba(110,80,40,.35)', 2);
  ctx.setLineDash([]);
  ctx.restore();
  ctx.font = '700 22px Cinzel'; ctx.textAlign = 'center'; ctx.fillStyle = '#5a4630';
  ctx.fillText('SEGMENTUM OBSCURUS', cx - 120, cy - ry * .62); ctx.fillText('SEGMENTUM SOLAR', cx, cy + 6);
  ctx.fillText('ULTIMA SEGMENTUM', cx + 270, cy + 70); ctx.fillText('PACIFICUS', cx - 330, cy + 30); ctx.fillText('SEGMENTUM TEMPESTUS', cx - 20, cy + ry * .72);
  circle(cx, cy - 24, 7, '#c99a2e', INK, 2); ctx.font = '700 18px Cinzel'; ctx.fillText('TERRA', cx, cy - 40);
  // Eye of Terror tag
  rect(cx - 410, cy - ry + 40, 190, 34, '#3a2a2a'); ctx.font = '700 17px Cinzel'; ctx.fillStyle = '#efe0c8'; ctx.fillText('THE EYE OF TERROR', cx - 315, cy - ry + 63);
  // warp-storm red blotches around and over the map
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2, d = .8 + r() * .5, x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d;
    const rr = (40 + r() * 90) * (1 + .15 * Math.sin(t * 3 + i));
    circle(x, y, rr, rgrad(x, y, 0, rr, [[0, 'rgba(200,10,10,.85)'], [.6, 'rgba(170,0,0,.45)'], [1, 'rgba(120,0,0,0)']]));
  }
}
function planet(x, y, r, t, o) {
  if (r <= 1) return;
  ctx.save();
  circle(x, y, r * 1.08, rgrad(x, y, r * .9, r * 1.12, [[0, 'rgba(255,170,100,.35)'], [1, 'rgba(255,170,100,0)']]));
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
  rect(x - r, y - r, r * 2, r * 2, rgrad(x - r * .3, y - r * .3, r * .1, r * 1.3, [[0, o.base[0]], [1, o.base[1]]]));
  const rr = rng(o.seed);
  for (let i = 0; i < 16; i++) { const px = ((rr() * 2.4 + t * .02) % 2.4 - 1.2) * r + x, py = (rr() * 2 - 1) * r * .85 + y, s = r * (.1 + rr() * .28); ctx.fillStyle = o.land; ctx.beginPath(); ctx.ellipse(px, py, s * 1.6, s * .7, rr(), 0, 7); ctx.fill(); }
  rect(x - r, y - r, r * 2, r * 2, rgrad(x + r * .55, y + r * .5, r * .2, r * 1.5, [[0, 'rgba(0,0,0,0)'], [.5, 'rgba(0,0,0,.25)'], [1, 'rgba(0,0,0,.85)']]));
  ctx.restore();
  circle(x, y, r, null, 'rgba(255,200,150,.35)', 3);
}
function podShape(x, y, s, fire, open = 0) {
  withT(x, y, s, 0, () => {
    if (fire) circle(0, 40, 60, 'rgba(255,170,80,.6)');
    ctx.beginPath(); ctx.roundRect(-46, -80, 92, 160, 46); ctx.fillStyle = '#9aa0a8'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 14; ctx.stroke(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
    rect(-46, 20, 92, 16, '#6c7178');
    ctx.beginPath(); ctx.ellipse(0, -20, 28, 38 * (1 - open * .7), 0, 0, 7); ctx.fillStyle = '#ffd25a'; ctx.shadowColor = '#ffcc33'; ctx.shadowBlur = 30; ctx.fill(); ctx.shadowBlur = 0; ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
  });
}
function arenaFG(t, dusk) {
  const c = dusk ? '#1e0806' : '#2e1408', c2 = dusk ? '#2c0e0a' : '#40200e';
  fg(1.75, 6, () => {
    ctx.save(); ctx.translate(230, 1770); ctx.rotate(-.3); rect(-330, -20, 600, 40, c); poly([[270, -40], [370, 0], [270, 40]], c2); ctx.restore();
    ctx.beginPath(); ctx.ellipse(70, 1870, 210, 115, -.2, 0, 7); ctx.fillStyle = c2; ctx.fill(); ctx.lineWidth = 30; ctx.strokeStyle = c; ctx.stroke();
    ctx.save(); ctx.translate(1005, 1960); ctx.rotate(.1); rect(-42, -560, 84, 600, c); poly([[-42, -560], [0, -640], [42, -560]], c); ctx.restore();
  });
}
function arenaBG(t, o = {}) {
  const { excite = .5, dusk = false, flee = 0, hits = null, rt = t, cheer = 0 } = o;
  const hop = (x, y, i, k) => { if (!hits) return 0; let j = 0; const dl = ((i * 7919 + k * 104729) % 97) / 97 * .08; for (const [h, hx, a] of hits) j = Math.max(j, react(rt - h - Math.abs(x - hx) / 2600 - dl, .5) * a); return j; };
  rect(-200, 0, W + 400, H, vgrad(0, 840, dusk ? [[0, '#3a0f14'], [1, '#a2301e']] : [[0, '#a8401f'], [1, '#e48a46']]));
  depth(.2, () => sun(820, 380, 80, dusk ? '#f0a070' : '#f6e3b4', dusk ? 'rgba(255,140,100,' : 'rgba(255,220,170,'));
  ctx.save(); if (ARC) ctx.translate(ARC * .5, 0); // stands and crowd at depth .5
  const tiers = [[520, '#a9673d'], [650, '#b8754a'], [780, '#a9673d']];
  for (let k = 0; k < 3; k++) {
    const [y, c] = tiers[k]; rect(-200, y, W + 400, 140, c); line(-200, y, W + 200, y, INK, 4);
    const r = rng(100 + k); const n = 26;
    for (let i = -5; i < n + 5; i++) {
      const x = i * (W / (n - 1)) + (k % 2) * 18, bob = Math.sin(t * (5 + excite * 6) + i * 1.7 + k) * (3 + excite * 6);
      const col = ['#4a2a1c', '#5a3424', '#3b2216', '#6a3f2a'][Math.floor(r() * 4)];
      const pump = cheer > 0 ? Math.max(0, Math.sin(t * 9 + i * 2.3 + k * 1.1)) * cheer : 0; // the stands on their feet, fists pumping
      const jp = Math.max(hop(x, y, i, k), pump * .8), hy = y + 30 + bob - jp * 38; ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x - 20, hy + 12, 40, 70, 12); ctx.fill(); circle(x, hy, 18, col);
      if (jp > .3) { line(x - 14, hy + 20, x - 24, hy - 26, col, 9); line(x + 14, hy + 20, x + 24, hy - 26, col, 9); }
      if (r() < excite * .9) { const up = Math.sin(t * 7 + i) * .3; line(x + 14, hy + 20, x + 26 + up * 10, hy - 30, col, 9); }
    }
  }
  // royal box
  const bx = 540, by = 560;
  poly([[bx - 170, by - 60], [bx + 170, by - 60], [bx + 190, by], [bx - 190, by]], '#5b2d82', INK, 4);
  rect(bx - 170, by, 340, 110, '#3a2230'); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(bx - 170, by, 340, 110);
  for (let i = 0; i < 3; i++) { const x = bx - 90 + i * 90 + flee * (i - 1) * 240, a = 1 - flee; ctx.save(); ctx.translate(0, -hop(x, by, i, 9) * 12); alpha(a, () => { circle(x, by + 50, 22, '#f3dccb', INK, 3); poly([[x - 16, by + 34], [x + 16, by + 34], [x + 11, by - 4], [x - 11, by - 4]], '#5b2d82', INK, 3); }); ctx.restore(); }
  rect(bx - 170, by + 80, 340, 30, '#d8ae3d');
  ctx.restore();
  // podium wall with gates (depth .8)
  ctx.save(); if (ARC) ctx.translate(ARC * .2, 0);
  rect(-200, 920, W + 400, 150, '#8f5634'); line(-200, 920, W + 200, 920, INK, 5);
  texFill('stone', -200, 922, W + 400, 148, 1);
  for (let i = -1; i < 8; i++) { const x = 60 + i * 180; ctx.fillStyle = '#2a140c'; ctx.beginPath(); ctx.roundRect(x, 945, 110, 125, [55, 55, 0, 0]); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke(); }
  ctx.restore();
  rect(-160, 1070, W + 320, H - 1070, vgrad(1070, H, dusk ? [[0, '#9a4a2c'], [1, '#5e2a18']] : [[0, '#dca064'], [1, '#b06a3a']]));
  texFill('sand', -160, 1072, W + 320, H - 1072, 1); texFill('sand', -160, 1072, W + 320, H - 1072, .5, 'source-over', 2.2);
  line(-160, 1070, W + 160, 1070, INK, 5);
  const r = rng(9); for (let i = 0; i < 18; i++) { const x = r() * W, y = 1120 + r() * 780; line(x, y, x + 40 + r() * 80, y, 'rgba(90,40,20,.3)', 4); }
  if (o.throwT != null) for (let i = 0; i < 9; i++) {
    const r2 = rng(600 + i), t0 = o.throwT + r2() * .9, q = (rt - t0) / (.8 + r2() * .3);
    if (q <= 0) continue;
    const x0 = 80 + r2() * 920, y0 = 560 + r2() * 300, x1 = x0 + (r2() - .5) * 260, y1 = 1110 + r2() * 90, qq = Math.min(q, 1);
    const x = lerp(x0, x1, qq), y = lerp(y0, y1, qq) - Math.sin(qq * Math.PI) * (160 + r2() * 120), kind = i % 3;
    withT(x, y, 1.8, q < 1 ? q * 9 + i : .4 + i, () => kind === 0 ? circle(0, 0, 11, '#e8505b', INK, 3) : kind === 1 ? rect(-14, -6, 28, 12, '#c9a43a') : poly([[-10, -12], [12, -4], [-4, 12]], '#e9e1d4', INK, 3));
  }
  if (dusk) rect(0, 0, W, H, 'rgba(80,0,10,.18)');
}
function snowBG(t, o = {}) {
  const night = o.night;
  rect(0, 0, W, H, vgrad(0, H * .8, night ? [[0, '#0b0f26'], [1, '#2b3560']] : [[0, '#141a36'], [.6, '#3b4a7a'], [1, '#8494bf']]));
  stars(17, 160, t, { y1: 900 });
  depth(.25, () => mountainRange(760, night ? '#2a3360' : '#56669a', 51, 380, '#e2e9f6'));
  depth(.5, () => mountainRange(1000, night ? '#1d2448' : '#3c4a7c', 52, 300, '#c8d3ea'));
  ctx.beginPath(); ctx.moveTo(0, 1180); ctx.quadraticCurveTo(540, 1080, W, 1220); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
  ctx.fillStyle = vgrad(1100, H, night ? [[0, '#aab6d2'], [1, '#6c7aa0']] : [[0, '#e8eef8'], [1, '#aeb9d4']]); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
  texFill('snow', null, null, null, null, 1);
}
function nightSnowBG(t) {
  rect(0, 0, W, H, vgrad(0, H * .8, [[0, '#070b20'], [1, '#1f2a55']]));
  stars(18, 260, t, { y1: 1100 });
  depth(.3, () => mountainRange(980, '#141a38', 61, 360, '#7a88b4'));
  ctx.beginPath(); ctx.moveTo(0, 1300); ctx.quadraticCurveTo(540, 1240, W, 1320); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
  ctx.fillStyle = vgrad(1240, H, [[0, '#8e9cc2'], [1, '#4c5880']]); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
  texFill('snow', null, null, null, null, 1);
}
function mountainRange(y, col, seed, hgt, cap) {
  const r = rng(seed); const pts = []; let x = -100;
  while (x < W + 200) { const w = 160 + r() * 220; pts.push([x + w / 2, y - hgt * (.5 + r() * .5), w]); x += w * .7; }
  for (const [px, py, w] of pts) {
    poly([[px - w / 2 - 60, y + 200], [px, py], [px + w / 2 + 60, y + 200]], col, INK, 4);
    const cy = py + (y - py) * .3; poly([[px - (cy - py) * .9, cy], [px, py], [px + (cy - py) * .9, cy], [px + (cy - py) * .3, cy - 14], [px - (cy - py) * .2, cy + 6]], cap, INK, 3);
  }
}
function beam(x, a, t, w = 280, col = '#fff1c4') {
  if (a <= 0) return;
  alpha(a, () => {
    const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    g.addColorStop(0, 'rgba(255,240,200,0)'); g.addColorStop(.3, 'rgba(255,240,200,.45)'); g.addColorStop(.5, 'rgba(255,250,235,.85)'); g.addColorStop(.7, 'rgba(255,240,200,.45)'); g.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = g; ctx.fillRect(x - w / 2, 0, w, H);
    for (let i = 0; i < 12; i++) { const r = rng(i * 7 + 1), yy = (r() * H - t * 300 * (0.5 + r())) % H; circle(x + (r() - .5) * w * .7, (yy + H) % H, 3 + r() * 4, 'rgba(255,255,255,.8)'); }
  });
}
// soft rays fanning down from a point in the sky, slowly sweeping
function godRays(x, y, t, a, col = '255,236,180', n = 9, spread = .55, len = 2300, dir = Math.PI / 2) {
  if (a <= 0) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const r = rng(i * 31 + 7), th = dir + (i / (n - 1) - .5) * spread * 2 + Math.sin(t * .4 + i) * .03, w = .025 + r() * .04;
    const fl = .55 + .45 * Math.sin(t * (1.3 + r()) + i * 2.1);
    const g = ctx.createLinearGradient(x, y, x + Math.cos(th) * len, y + Math.sin(th) * len);
    g.addColorStop(0, `rgba(${col},${.32 * a * fl})`); g.addColorStop(.6, `rgba(${col},${.12 * a * fl})`); g.addColorStop(1, `rgba(${col},0)`);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(th - w) * len, y + Math.sin(th - w) * len); ctx.lineTo(x + Math.cos(th + w) * len, y + Math.sin(th + w) * len); ctx.closePath();
    ctx.fillStyle = g; ctx.fill();
  }
  ctx.restore();
}
// cold light falling from the hall window onto the deck, with dust in it
function hallShafts(t, a) {
  const pts = [[300, 520], [780, 520], [1060, 1700], [80, 1700]];
  alpha(a, () => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(0, 520, 0, 1700); g.addColorStop(0, 'rgba(150,190,255,.16)'); g.addColorStop(1, 'rgba(150,190,255,0)');
    poly(pts, g);
    for (let i = 0; i < 4; i++) { const x0 = 330 + i * 125, w = 40 + 20 * Math.sin(t * .6 + i); poly([[x0, 520], [x0 + w, 520], [x0 + w + (x0 - 540) * 1.1 + 60, 1700], [x0 + (x0 - 540) * 1.1, 1700]], `rgba(170,210,255,${.06 + .03 * Math.sin(t * 1.3 + i * 2)})`); }
    ctx.restore();
    motes(pts, t, 28, 31, .55, '200,225,255');
  });
}
function hallBG(t, dark) {
  rect(-120, 0, W + 240, H, vgrad(0, H, [[0, '#121722'], [1, '#222a37']]));
  ctx.save(); if (ARC) ctx.translate(ARC * .55, 0); // far wall and window at depth .45
  texFill('metal', -120, 0, W + 240, 1280, .8);
  // window
  ctx.save(); ctx.beginPath(); ctx.roundRect(260, 180, 560, 760, [280, 280, 10, 10]); ctx.clip(); rect(0, 0, W, H, '#05070d'); stars(19, 120, t, { drift: 10 }); planet(700, 900, 260, t, { base: ['#c58955', '#7b4527'], land: '#5e341d', seed: 4 }); ctx.restore();
  ctx.beginPath(); ctx.roundRect(260, 180, 560, 760, [280, 280, 10, 10]); ctx.strokeStyle = '#3d4757'; ctx.lineWidth = 26; ctx.stroke(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
  line(540, 180, 540, 940, '#3d4757', 14); line(260, 560, 820, 560, '#3d4757', 14);
  ctx.restore(); ctx.save(); if (ARC) ctx.translate(ARC * .2, 0);
  for (const x of [60, 1020]) { rect(x - 60, 0, 120, 1300, vgrad(0, 1300, [[0, '#2b3442'], [1, '#384354']])); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeRect(x - 60, -10, 120, 1310); for (let j = 0; j < 9; j++) circle(x, 80 + j * 140, 8, '#56637a', INK, 2); }
  texFill('metal', 0, 0, 120, 1300, .9); texFill('metal', 960, 0, 120, 1300, .9);
  ctx.restore();
  rect(0, 1280, W, H - 1280, vgrad(1280, H, [[0, '#2a323f'], [1, '#141920']])); line(0, 1280, W, 1280, INK, 5);
  texFill('metal', 0, 1282, W, H - 1282, .6, 'source-over', 1.6);
  for (let i = -6; i <= 6; i++) line(540 + i * 60, 1280, 540 + i * 260, H, 'rgba(120,150,190,.15)', 3);
  for (let j = 0; j < 6; j++) { const y = 1280 + Math.pow(j / 6, 1.6) * 640; line(0, y, W, y, 'rgba(120,150,190,.12)', 3); }
  if (dark) rect(0, 0, W, H, 'rgba(0,0,0,.3)');
}
function tag(text, x, y) {
  ctx.font = '600 38px Oswald'; const w = ctx.measureText(text).width + 36;
  rect(x - w / 2, y - 28, w, 56, 'rgba(20,14,10,.88)'); ctx.strokeStyle = CAP_GOLD; ctx.lineWidth = 3; ctx.strokeRect(x - w / 2, y - 28, w, 56);
  ctx.fillStyle = CAP_GOLD; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 1);
}
function bubble(x, y, t) {
  ctx.beginPath(); ctx.roundRect(x - 70, y - 40, 140, 80, 30); ctx.moveTo(x - 10, y + 40); ctx.lineTo(x + 10, y + 70); ctx.lineTo(x + 20, y + 40);
  ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
  for (let i = 0; i < 3; i++) circle(x - 30 + i * 30, y + Math.sin(t * 10 + i) * 4, 8, INK);
}
function houndHead(x, y, r) {
  poly([[x - r * .7, y - r * .9], [x - r * .3, y - r * .3], [x + r * .3, y - r * .3], [x + r * .7, y - r * .9], [x + r * .8, y], [x + r * .35, y + r * .8], [x - r * .35, y + r * .8], [x - r * .8, y]], '#2f62ad', INK, 5);
  circle(x - r * .3, y, r * .12, '#e8ebee'); circle(x + r * .3, y, r * .12, '#e8ebee');
  poly([[x - r * .2, y + r * .45], [x + r * .2, y + r * .45], [x, y + r * .65]], INK);
}
function feelingIcon(kind, x, y, r, a) {
  alpha(a, () => withT(x, y, r / 70, 0, () => {
    ctx.lineJoin = 'round';
    if (kind === 'heart') { ctx.beginPath(); ctx.moveTo(0, 50); ctx.bezierCurveTo(-90, -10, -40, -70, 0, -30); ctx.bezierCurveTo(40, -70, 90, -10, 0, 50); ctx.fillStyle = '#e8505b'; ctx.strokeStyle = OUT; ctx.lineWidth = 16; ctx.stroke(); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke(); }
    else if (kind === 'sun') { for (let i = 0; i < 8; i++) { const a2 = i * Math.PI / 4; line(Math.cos(a2) * 45, Math.sin(a2) * 45, Math.cos(a2) * 70, Math.sin(a2) * 70, '#f2c94c', 10); } circle(0, 0, 44, '#f2c94c', OUT, 14); circle(0, 0, 44, null, INK, 4); line(-14, -8, -14, 2, INK, 5); line(14, -8, 14, 2, INK, 5); ctx.beginPath(); ctx.arc(0, 8, 16, .2, Math.PI - .2); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke(); }
    else { // dove of peace, facing left, wing raised, olive sprig in its beak
      const fillOut = (fn, col) => { ctx.beginPath(); fn(); ctx.fillStyle = col; ctx.strokeStyle = OUT; ctx.lineWidth = 16; ctx.stroke(); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke(); };
      fillOut(() => { ctx.moveTo(48, 6); ctx.lineTo(82, -6); ctx.lineTo(86, 10); ctx.lineTo(80, 24); ctx.lineTo(46, 18); ctx.closePath(); }, '#e2e8ec'); // tail fan
      line(56, 6, 84, 4, '#b9c4cc', 3); line(56, 14, 82, 18, '#b9c4cc', 3);
      fillOut(() => { ctx.moveTo(-44, -6); ctx.bezierCurveTo(-40, 30, 30, 34, 56, 12); ctx.bezierCurveTo(30, 2, 0, -4, -14, -12); ctx.closePath(); }, '#f4f7f9'); // body
      fillOut(() => { ctx.arc(-40, -20, 20, 0, Math.PI * 2); }, '#f4f7f9'); // head
      fillOut(() => { ctx.moveTo(-58, -24); ctx.lineTo(-76, -17); ctx.lineTo(-58, -13); ctx.closePath(); }, '#e9a640'); // beak
      circle(-45, -24, 4.5, INK);
      fillOut(() => { ctx.moveTo(-14, -6); ctx.bezierCurveTo(-30, -60, 10, -96, 52, -92); ctx.lineTo(40, -76); ctx.lineTo(54, -70); ctx.lineTo(40, -56); ctx.lineTo(50, -48); ctx.lineTo(34, -36); ctx.bezierCurveTo(26, -18, 10, -8, -14, -6); ctx.closePath(); }, '#ffffff'); // raised wing, feather tips
      line(-4, -30, 30, -70, '#c9d3da', 3); line(4, -18, 36, -46, '#c9d3da', 3);
      line(-74, -16, -96, -2, '#4f7a2a', 4); // olive sprig
      for (const [lx, ly, ra] of [[-82, -10, -.9], [-90, -4, .5], [-96, 2, -.6]]) { ctx.save(); ctx.translate(lx, ly); ctx.rotate(ra); ctx.beginPath(); ctx.ellipse(0, 0, 9, 4, 0, 0, Math.PI * 2); ctx.fillStyle = '#7ab04a'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke(); ctx.restore(); }
    }
  }));
}

// ---------- frame compositor ----------
function drawCaptions(t) {
  for (const g of CAPS) {
    if (t < g.t0 || t > g.t1 + .15) continue;
    const out = 1 - inv(g.t1, g.t1 + .15, t);
    let y = 250;
    for (const ln of g.lines) {
      const k = inv(ln.t, ln.t + .16, t);
      const j = ln.shake && t > ln.t ? ln.shake * (5 + 12 * Math.exp(-(t - ln.t) * 3)) : 0; // trembling text
      const jx = (noise1(t * 43, 21) - .5) * 2 * j, jy = (noise1(t * 47, 22) - .5) * 2 * j;
      ln.words = ln.words || alignWords(ln.text, ln.t);
      const h = capWords(ln.words, W / 2 + jx, y + jy, ln.text.length > 34 ? 68 : 76, ln.color, t, { out, hi: ln.color === CAP_RED ? '#ff6a4e' : '#ffffff' });
      y += h + 14;
    }
  }
  for (const b of BOTS) {
    if (t < b.t0 || t > b.t1 + .12) continue;
    const k = inv(b.t0, b.t0 + .14, t), out = 1 - inv(b.t1, b.t1 + .12, t);
    capText(b.text, W / 2, 1655, b.size, CAP_GOLD, { a: k * out, sc: lerp(1.35, 1, E.back(k)) });
  }
}
// red vignette that throbs like a pulse while Angron's rage is up (windows registered by the scenes)
const RAGEV = [];
function rageWindow(t0, t1, k = 1, bpm = 150) { RAGEV.push([t0, t1, k, bpm]); }
function rageVignette(t) {
  let a = 0, bpm = 120;
  for (const [t0, t1, k, b] of RAGEV) { const e = Math.min(inv(t0, t0 + .35, t), 1 - inv(t1 - .5, t1, t)) * k; if (e > a) { a = e; bpm = b; } }
  if (a <= .01) return;
  const ph = (t * bpm / 60) % 1, pulse = Math.exp(-ph * 7) + .5 * Math.exp(-Math.max(0, ph - .22) * 7) * (ph > .22);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = rgrad(W / 2, H * .48, H * (.3 - .06 * pulse), H * .78, [[0, 'rgba(120,0,0,0)'], [.6, `rgba(150,0,0,${.35 * a})`], [1, `rgba(70,0,0,${(.65 + .25 * pulse) * a})`]]);
  ctx.fillRect(0, 0, W, H); ctx.restore();
}
// warm light leak sweeping across the frame for a moment after each cut
function lightLeak(t, s, lt) {
  if (lt > .55 || s.from < .1) return;
  const i = SCENES.indexOf(s), r = rng(i * 17 + 5), k = Math.exp(-lt * 7) * (1 - Math.exp(-lt * 60)), side = r() < .5 ? -1 : 1;
  const x = W / 2 + side * (W * .55 - lt * 900), y = H * (.2 + r() * .5);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = rgrad(x, y, 0, H * .7, [[0, `rgba(255,190,120,${.55 * k})`], [.35, `rgba(255,120,60,${.25 * k})`], [1, 'rgba(255,80,40,0)']]); ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
function renderFrame(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  rect(0, 0, W, H, '#000');
  const s = SCENES.find(sc => t >= sc.from && t < sc.to) || SCENES[SCENES.length - 1];
  const lt = t - s.from;
  NOW = t; FACE_I = 0;
  const [sx, sy] = shakeAt(t);
  const punch = 1 + .045 * (1 - E.outC(clamp(lt / .4)));
  ctx.save();
  ctx.translate(W / 2 + sx, H / 2 + sy); ctx.scale(punch, punch); ctx.translate(-W / 2, -H / 2);
  if (!s.noCam) { // slow push-in across the scene and a faint handheld drift
    const push = 1.02 + .035 * E.io(clamp(lt / Math.max(1, s.to - s.from))), hx = (noise1(t * .35, 91) - .5) * 12, hy = (noise1(t * .3, 92) - .5) * 10, hr = (noise1(t * .25, 93) - .5) * .006;
    ctx.translate(W / 2 + hx, H * .55 + hy); ctx.rotate(hr); ctx.scale(push, push); ctx.translate(-W / 2, -H * .55);
  }
  const [zx, zy, zk] = zoomAt(t);
  if (zk) { ctx.translate(zx, zy); ctx.scale(1 + zk, 1 + zk); ctx.translate(-zx, -zy); }
  for (const c of CUTINS) if (t >= c.t && t < c.t + c.d) { const z = c.z * (1 + .04 * (t - c.t) / c.d); ctx.translate(c.x, c.y); ctx.scale(z, z); ctx.translate(-c.x, -c.y); }
  if (s.pan) ctx.translate(-s.pan(t), 0); // sideways follow, e.g. to keep a falling body in frame
  LIGHT = null; ARC = s.arc ? s.arc(t, lt) : 0;
  s.draw(t, lt);
  if (LIGHT) lightPool(LIGHT);
  LIGHT = null;
  if (s.dust) dust(t, 3, s.dust[1], s.dust[0], .45);
  ctx.restore();
  bloom(s.bloom ?? .32);
  grade(s.grade || {});
  postFX(t);
  if (!s.noVig) vignette(s.vig ?? .5);
  rageVignette(t);
  lightLeak(t, s, lt);
  filmFinish(t);
  drawCaptions(t);
}
