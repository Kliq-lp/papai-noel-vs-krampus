'use strict';
/* PAPAI NOEL vs O VERDE / KRAMPUS — luta pixel art estilo arcade.
   Tela lógica 384x224 (CPS-1), tiles 16x16, sprites ~72x85px,
   paleta indexada de 16 cores por personagem, cabeças desenhadas
   pixel a pixel em matrizes de caracteres. Sprites 100% originais. */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;
const W = 384, H = 224, FLOOR = 198;
const $ = id => document.getElementById(id);
const menuEl = $('menu'), overEl = $('gameover'), fcEl = $('fightControls'), specialBtn = $('specialBtn');
let villainType = 'verde';
let state = 'menu';
let elapsed = 0, shake = 0, hitstop = 0, flashA = 0, lastStart = 0;
let audioCtx = null, muted = false;
function beep(freq, dur, type, vol, slideTo) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    g.gain.setValueAtTime(vol || .12, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + dur);
  } catch (e) {}
}
const sfx = {
  swing() { beep(900, .08, 'sawtooth', .035, 300); },
  hit(strong) { beep(strong ? 150 : 210, .13, 'square', .14, 60); if (strong) beep(90, .2, 'sine', .18, 40); },
  block() { beep(520, .07, 'triangle', .1, 380); },
  jump() { beep(320, .14, 'sine', .07, 640); },
  proj() { beep(660, .22, 'sawtooth', .06, 1320); },
  spin() { beep(500, .3, 'sawtooth', .05, 1100); },
  bell() { beep(1568, .35, 'sine', .1); setTimeout(() => beep(2093, .4, 'sine', .08), 90); },
  ko() { beep(220, .7, 'sawtooth', .16, 40); setTimeout(() => sfx.bell(), 350); },
  special() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, .22, 'square', .09), i * 80)); }
};
if ($('muteBtn')) $('muteBtn').addEventListener('click', () => { muted = !muted; $('muteBtn').textContent = muted ? '🔇' : '🔔'; });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
let particles = [], snow = [], stars = [];
for (let i = 0; i < 110; i++) snow.push({ x: Math.random() * W, y: Math.random() * H, s: .5 + Math.random() * 1.2, ph: Math.random() * 6.28 });
for (let i = 0; i < 70; i++) stars.push({ x: Math.random() * W, y: Math.random() * 95, tw: Math.random() * 6.28 });
function burst(x, y, colors, n, spd) {
  for (let i = 0; i < (n || 12); i++) {
    const a = Math.random() * 6.28, s = 16 + Math.random() * (spd || 76);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 24, life: .35 + Math.random() * .4, c: colors[i % colors.length], sz: 1 + (Math.random() * 2 | 0) });
  }
}
function P(o) {
  const base = { hip: [0, -36], chest: [1, -53], head: [3, -63],
    shF: [5, -51], elF: [12, -44], haF: [17, -49],
    shB: [-4, -51], elB: [-11, -44], haB: [-6, -39],
    knF: [8, -20], ftF: [12, 0], knB: [-7, -20], ftB: [-13, 0], dy: 0 };
  for (const k in o) base[k] = o[k];
  return base;
}
const POSES = {
  idle0: P({}),
  idle1: P({ dy: -1, chest: [1, -54], head: [3, -64], haF: [18, -50], haB: [-5, -40] }),
  idle2: P({ dy: -2, chest: [2, -55], head: [4, -65], haF: [18, -52], haB: [-4, -42], knF: [8, -21], knB: [-7, -21] }),
  idle3: P({ dy: -1, chest: [1, -54], head: [3, -64], haF: [17, -50], haB: [-6, -40] }),
  walk0: P({ knF: [11, -22], ftF: [17, -3], knB: [-5, -18], ftB: [-11, 0], haF: [15, -46], haB: [-9, -41] }),
  walk1: P({ dy: -1, knF: [8, -19], ftF: [13, 0], knB: [-8, -21], ftB: [-15, -3], haF: [18, -50], haB: [-4, -38] }),
  walk2: P({ knF: [3, -20], ftF: [5, -1], knB: [-3, -20], ftB: [-6, -5], haF: [16, -47], haB: [-7, -40] }),
  walk3: P({ knB: [5, -22], ftB: [10, -3], knF: [-4, -18], ftF: [-9, 0], haF: [14, -45], haB: [-9, -42] }),
  walk4: P({ dy: -1, knB: [6, -19], ftB: [12, 0], knF: [-6, -21], ftF: [-13, -3], haF: [19, -50], haB: [-3, -37] }),
  walk5: P({ knB: [1, -20], ftB: [2, -1], knF: [-2, -20], ftF: [-5, -5], haF: [16, -48], haB: [-7, -40] }),
  jumpUp: P({ dy: -2, hip: [0, -39], chest: [2, -56], head: [4, -66], knF: [12, -25], ftF: [7, -11], knB: [-4, -24], ftB: [-12, -15], haF: [19, -59], haB: [-12, -54], elF: [13, -53], elB: [-11, -49] }),
  jumpTop: P({ hip: [0, -38], chest: [2, -55], head: [4, -65], knF: [14, -26], ftF: [15, -13], knB: [-7, -25], ftB: [-15, -11], haF: [20, -55], haB: [-13, -50] }),
  jumpFall: P({ hip: [0, -37], chest: [3, -54], head: [5, -64], knF: [10, -21], ftF: [13, -6], knB: [-8, -22], ftB: [-16, -9], haF: [19, -52], haB: [-12, -45] }),
  land: P({ dy: 3, hip: [0, -30], chest: [3, -45], head: [5, -55], knF: [14, -15], ftF: [15, 0], knB: [-10, -15], ftB: [-15, 0], haF: [18, -41], haB: [-11, -35] }),
  crouch: P({ dy: 4, hip: [-1, -22], chest: [4, -37], head: [7, -47], knF: [15, -13], ftF: [16, 0], knB: [-11, -11], ftB: [-14, 0], haF: [19, -36], haB: [-3, -30], elF: [13, -32], elB: [-6, -29] }),
  block: P({ chest: [-1, -53], head: [0, -63], haF: [14, -54], elF: [10, -45], haB: [11, -44], elB: [4, -40], knF: [9, -20], ftF: [13, 0], knB: [-7, -20], ftB: [-14, 0] }),
  crouchBlock: P({ dy: 4, hip: [-2, -22], chest: [2, -37], head: [5, -47], knF: [15, -13], ftF: [16, 0], knB: [-11, -11], ftB: [-14, 0], haF: [16, -40], elF: [12, -33], haB: [13, -31], elB: [5, -28] }),
  jabWind: P({ chest: [-1, -53], head: [1, -63], haF: [11, -50], elF: [6, -44], haB: [-8, -40] }),
  jabHit: P({ chest: [5, -54], head: [7, -64], shF: [9, -53], elF: [21, -54], haF: [35, -55], haB: [-9, -40], knF: [10, -20], ftF: [15, 0] }),
  jabRec: P({ chest: [3, -53], head: [5, -63], elF: [16, -49], haF: [25, -52] }),
  strWind: P({ chest: [-4, -52], head: [-2, -62], shF: [0, -50], elF: [-7, -43], haF: [-13, -49], haB: [14, -47], elB: [10, -41], knF: [6, -20], ftF: [9, 0], knB: [-8, -20], ftB: [-16, 0] }),
  strHit: P({ chest: [7, -54], head: [9, -64], shF: [11, -54], elF: [25, -56], haF: [41, -58], haB: [-12, -38], elB: [-8, -44], knF: [13, -19], ftF: [19, 0], knB: [-9, -20], ftB: [-19, -2] }),
  strRec: P({ chest: [5, -53], head: [7, -63], elF: [19, -51], haF: [29, -53], haB: [-8, -40] }),
  lkWind: P({ knF: [12, -27], ftF: [8, -15], haF: [14, -47], haB: [-10, -42], chest: [0, -53] }),
  lkHit: P({ chest: [-2, -54], head: [0, -64], knF: [23, -31], ftF: [37, -30], knB: [-5, -20], ftB: [-11, 0], haF: [11, -45], haB: [-13, -49], elB: [-11, -43] }),
  lkRec: P({ knF: [15, -25], ftF: [21, -15], chest: [0, -53] }),
  hkWind: P({ chest: [-5, -52], head: [-3, -62], knF: [4, -25], ftF: [-3, -13], haF: [-11, -47], haB: [12, -49], knB: [-6, -20], ftB: [-12, 0] }),
  hkHit: P({ chest: [-6, -54], head: [-4, -64], knF: [25, -40], ftF: [42, -44], knB: [-4, -20], ftB: [-9, 0], haF: [-15, -50], haB: [8, -44], elF: [-10, -45] }),
  hkRec: P({ chest: [-3, -53], knF: [18, -32], ftF: [26, -25], haF: [7, -46], haB: [-9, -42] }),
  crPunchWind: P({ dy: 4, hip: [-1, -22], chest: [2, -37], head: [5, -47], knF: [15, -13], ftF: [16, 0], knB: [-11, -11], ftB: [-14, 0], haF: [14, -35], elF: [9, -30] }),
  crPunchHit: P({ dy: 4, hip: [1, -22], chest: [7, -38], head: [10, -48], knF: [16, -13], ftF: [18, 0], knB: [-11, -11], ftB: [-15, 0], shF: [10, -39], elF: [22, -40], haF: [36, -41], haB: [-5, -29] }),
  crKickWind: P({ dy: 5, hip: [-2, -21], chest: [1, -36], head: [4, -46], knF: [13, -12], ftF: [13, 0], knB: [-10, -11], ftB: [-13, 0], haF: [15, -34], haB: [-6, -29] }),
  crKickHit: P({ dy: 6, hip: [-4, -20], chest: [-1, -35], head: [2, -45], knF: [24, -11], ftF: [41, -7], knB: [-12, -10], ftB: [-17, 0], haF: [9, -33], haB: [-13, -37] }),
  airPunch: P({ chest: [5, -54], head: [7, -64], shF: [9, -53], elF: [22, -52], haF: [36, -50], knF: [13, -25], ftF: [9, -12], knB: [-6, -24], ftB: [-14, -13], haB: [-12, -47] }),
  airKick: P({ chest: [-1, -54], head: [1, -64], knF: [24, -35], ftF: [41, -37], knB: [-7, -24], ftB: [-15, -12], haF: [12, -47], haB: [-13, -51] }),
  projCharge: P({ chest: [-3, -52], head: [-1, -62], haF: [-12, -44], elF: [-6, -40], haB: [15, -49], elB: [12, -43], knF: [6, -20], ftF: [11, 0], knB: [-8, -20], ftB: [-17, 0] }),
  projThrow: P({ chest: [6, -54], head: [8, -64], shF: [10, -53], elF: [24, -54], haF: [39, -55], haB: [-12, -40], knF: [12, -19], ftF: [18, 0], knB: [-9, -20], ftB: [-19, -1] }),
  projRec: P({ chest: [4, -53], head: [6, -63], elF: [18, -50], haF: [27, -53] }),
  hurtL: P({ chest: [-4, -52], head: [-4, -61], haF: [9, -42], elF: [7, -39], haB: [-13, -44], knF: [6, -20], ftF: [8, 0], knB: [-8, -20], ftB: [-16, 0] }),
  hurtH: P({ chest: [-7, -50], head: [-8, -59], haF: [4, -39], elF: [1, -35], haB: [-16, -47], elB: [-12, -40], knF: [4, -19], ftF: [5, -1], knB: [-10, -20], ftB: [-19, -3] }),
  launched: P({ hip: [0, -34], chest: [-8, -44], head: [-13, -50], haF: [7, -59], elF: [2, -52], haB: [-19, -35], knF: [13, -22], ftF: [19, -30], knB: [-3, -17], ftB: [-13, -8] }),
  koDown: P({ hip: [-13, -7], chest: [-27, -9], head: [-39, -10], haF: [-30, -19], elF: [-24, -14], haB: [-36, -3], knF: [3, -13], ftF: [15, -4], knB: [-1, -5], ftB: [12, 0] }),
  getup: P({ dy: 5, hip: [-3, -19], chest: [1, -33], head: [4, -43], knF: [14, -11], ftF: [15, 0], knB: [-9, -10], ftB: [-12, 0], haF: [16, -25], haB: [-5, -23] }),
  win0: P({ dy: -1, haF: [13, -71], elF: [11, -61], haB: [-7, -40], chest: [1, -54], head: [3, -65] }),
  win1: P({ dy: -3, haF: [15, -74], elF: [12, -63], haB: [-9, -42], knF: [8, -21], ftF: [12, -3], chest: [1, -55], head: [3, -66] }),
  specPose: P({ dy: -3, chest: [0, -55], head: [2, -66], haF: [19, -70], elF: [13, -61], haB: [-17, -67], elB: [-12, -59], knF: [10, -21], ftF: [15, 0], knB: [-9, -21], ftB: [-16, 0] })
};
function lerpPose(a, b, t) {
  const o = { dy: lerp(a.dy || 0, b.dy || 0, t) };
  for (const k of ['hip','chest','head','shF','elF','haF','shB','elB','haB','knF','ftF','knB','ftB'])
    o[k] = [lerp(a[k][0], b[k][0], t), lerp(a[k][1], b[k][1], t)];
  return o;
}
function animPose(frames, t) {
  if (t <= frames[0][0]) return POSES[frames[0][1]];
  for (let i = 1; i < frames.length; i++) {
    if (t <= frames[i][0]) {
      const a = frames[i - 1], b = frames[i];
      return lerpPose(POSES[a[1]], POSES[b[1]], b[0] === a[0] ? 1 : (t - a[0]) / (b[0] - a[0]));
    }
  }
  return POSES[frames[frames.length - 1][1]];
}

/* =====================================================================
   PALETAS INDEXADAS — 16 cores por personagem (4 bits/pixel)
   ===================================================================== */
const CHARS = {
  santa: { name: 'PAPAI NOEL', pal: { K:'#1a0f14', R:'#d92b3a', r:'#8e1220', L:'#ff6b5e', W:'#ffffff', w:'#c9d4e8', S:'#f2b98a', s:'#c97e52', P:'#e88a7a', E:'#20141c', G:'#ffd166', g:'#b8860b', B:'#5a3a1a', b:'#33200f', C:'#fff3d6', T:'#2a9d8f' },
    suit:'R', suitD:'r', suitL:'L', pants:'R', pantsD:'r', skin:'S', trim:'W', trimD:'w', boot:'b', glove:'W' },
  verde: { name: 'O VERDE', pal: { K:'#0d1a0c', D:'#1e4d14', d:'#2f6b1c', M:'#4d9b2f', m:'#7ec850', L:'#b8e986', Y:'#ffe14d', W:'#ffffff', w:'#d8e6c8', R:'#d92b3a', r:'#8e1220', B:'#5a3a1a', b:'#33200f', E:'#141c10', P:'#e88a7a', C:'#fff3d6' },
    suit:'M', suitD:'d', suitL:'m', pants:'d', pantsD:'D', skin:'m', trim:'L', trimD:'M', boot:'b', glove:'m' },
  krampus: { name: 'KRAMPUS', pal: { K:'#140b08', D:'#2c1a12', d:'#4a2c20', M:'#6e452a', m:'#8a5a3b', S:'#a97a52', H:'#e8dcc4', h:'#b8a888', R:'#d92b3a', r:'#8e1220', E:'#ff2b2b', W:'#ffffff', w:'#c9b8a3', G:'#ffd166', B:'#191008', P:'#ff8a7a' },
    suit:'d', suitD:'D', suitL:'M', pants:'D', pantsD:'B', skin:'m', trim:'w', trimD:'h', boot:'B', glove:'M' }
};
/* Cabeças 28px desenhadas pixel a pixel (matriz de caracteres -> paleta) */
const HEADS = {
santa: [
"......KKKK..................",
"....KKRRRRKK................",
"...KRLRRRRRrK...............",
"..KRLRRRRRRrrK......KKKK....",
"..KRRRRRRRRrrrK....KWWWWK...",
".KWWKRRRRRRrrrK...KWWWWWWK..",
".KWwK.KKKKKKKKKKKKKWWWWWWwK.",
"..KK.KWWWWWWWWWWWWWWWWWWwK..",
".....KWWwWWWWWWWWWWWWwKK....",
".....KKKKSSSSSSSSSSKK.......",
"....KSSSSSSSSSSSSSSsK.......",
"...KSSSKWWWWKSSSSSSSSsK.....",
"...KSSSSSSSSSSSSSESSsK......",
"...KSSSSSSSSSSSSSSSSsK......",
"....KSSSSPPSSSSSPPPPPsK.....",
"..KKWWSSSSSSSSSSPPPsKK......",
".KWWWWWWKSSSSSSSKKKK........",
"KWWWWWWWWKSSKKWWWWK.........",
"KWWwWWWWWWWKWWWWWWwK........",
"KWWWWWWWWWWWWWWWWwK.........",
".KWWwWWWWWWWWWWWWwK.........",
".KWWWWWWwWWWWWWwKK..........",
"..KWWWWWWWWWWwK.............",
"..KwWWwWWWWwKK..............",
"...KWWWWWWwKK...............",
"...KwWWwWKK.................",
"....KKKKK..................."],
verde: [
"..........KKKKKK............",
"........KKRRRRRRKK..........",
".......KRLRRRRRRrK..........",
"......KRRRRRRRRrrrKKKK......",
".....KRRRRRRRRRrrrKWWWK.....",
"....KKKKKKKKKKKKKKKWWWWK....",
"...KWWWWWWWWWWWWWWKWWwKK....",
"..KWWwWWWWWWWWWWwKKKK.......",
"....KKKDKDDDDDDDKKK.........",
"..KDDdMMMMMMMMMMMMdDK.......",
".KDdMMMMKKKKMMMMMMMMdK......",
"KDdMMMMKYYKKMMMMMMMMMdK.....",
"KDdMMMMKYEYKMMMMMMMMMMdKK...",
".KdMMMMMKYYKMMMMMMMMMMMdKK..",
"..KdMMMMMMMMMMMMMMMMMMmMK...",
"..KdMMMMMMMMMMKKKKKKKKKK....",
"...KdMMMMMMMMKWWKWWKWWK.....",
"....KdMMMMMMKMMMMMMMMMK.....",
".....KdMMMMKWWKWWKWWKK......",
"....KdMdMMMMMMMMMMMK........",
"...KdMdmMMMMMMMMMK..........",
"..KdMdmMdMMMMMMK............",
"..KdMdmMdmMMMK..............",
"...KKdMdmMKK................",
".....KKKK..................."],
krampus: [
"..KK....................KK..",
".KHHK..................KHHK.",
".KHhHK................KHhHK.",
"..KHhHK..............KHhHK..",
"...KHhHK....KKKK....KHhHK...",
"....KHhHKKKDDDDDDKKKHhHK....",
".....KKKDDddddddddDDKKK.....",
"....KDddMMMMMMMMMMMMddK.....",
"..KDdMMMMMMMMMMMMMMMMMdK....",
"...KdMMMMKRRKMMMMMMMMMdK....",
"...KdMMMMKRERMMMMMMMMMMdK...",
"...KdMMMMKRRKMMMMMMMMMMdK...",
"....KdMMMMMMMMMMMMMMMMMdK...",
"....KdMMMMMMMMMMMMSSSSSdK...",
".....KdMMMMMMMSSSSSSSSSsK...",
"....KKdMMMMMMKWWKWWKWWKK....",
"...KDDdMMMMMKMMMMMMMMMK.....",
"..KDdDdMMMMKRRRRK.KKK.......",
"..KdDdDdMMKRRRRRK...........",
"..KdDdDdMKRRRRK.............",
"...KdDdDKRRRK...............",
"...KdDdKKKK.................",
"....KKKK...................."]
};
/* pré-renderiza cada cabeça numa canvas própria (sprite de verdade) */
const headSprites = {};
for (const type in HEADS) {
  const rows = HEADS[type], pal = CHARS[type].pal;
  const c = document.createElement('canvas'); c.width = 28; c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) {
    const col = pal[row[x]]; if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); }
  }});
  headSprites[type] = c;
}

/* ---------------- pintura pixelada 1px ---------------- */
function R(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
function disc(cx, cy, r, c) {
  ctx.fillStyle = c;
  for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt(r * r - y * y)); ctx.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1); }
}
function ellipse(cx, cy, rx, ry, c) {
  ctx.fillStyle = c;
  for (let y = -ry; y <= ry; y++) { const w = Math.floor(rx * Math.sqrt(Math.max(0, 1 - y * y / (ry * ry)))); ctx.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1); }
}
/* membro grosso com contorno + sombra + luz (3 tons, como sprite CPS) */
function limb(a, b, thick, col, colD, colL, outline) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.round(d));
  const pass = (t, c, ox, oy) => { for (let i = 0; i <= steps; i++) disc(lerp(a[0], b[0], i / steps) + ox, lerp(a[1], b[1], i / steps) + oy, t / 2, c); };
  pass(thick + 2, outline, 0, 0);
  pass(thick, colD, 1, 1);
  pass(thick - 1, col, 0, 0);
  if (colL) pass(Math.max(2, thick - 5), colL, -1, -1);
}
function boot(ft, ch, pal, flash) {
  const x = ft[0], y = ft[1];
  R(x - 4, y - 6, 13, 6, flash ? '#fff' : pal[ch.boot]);
  R(x - 4, y - 2, 14, 2, flash ? '#fff' : pal.K);
  R(x + 6, y - 5, 4, 3, flash ? '#fff' : pal[ch.boot]);
  R(x - 5, y - 9, 11, 4, flash ? '#fff' : pal[ch.trim]);
  R(x - 5, y - 6, 11, 1, flash ? '#fff' : pal[ch.trimD]);
}
function fist(ha, ch, pal, flash, type) {
  disc(ha[0], ha[1], 5, flash ? '#fff' : pal.K);
  disc(ha[0], ha[1], 4, flash ? '#fff' : pal[ch.glove]);
  R(ha[0] - 3, ha[1] - 3, 3, 2, flash ? '#fff' : pal[ch.trim]);
  R(ha[0] + 1, ha[1] - 1, 1, 3, flash ? '#fff' : pal[ch.trimD]);
  if (type !== 'santa') for (let i = 0; i < 3; i++) R(ha[0] + 4, ha[1] - 3 + i * 3, 3, 1, flash ? '#fff' : pal.W); // garras
}

/* =====================================================================
   FOLHAS DE SPRITES originais (noel.png / verde.png)
   Grade 6x4, quadros de 128px, desenhados a ~100px na tela 384x224
   (personagem ~72x90px). Arte gerada e recortada para este jogo.
   Quadros: 0 idle, 1 idle2, 2-3 andar, 4 agachar, 5 pulo, 6 jab,
   7 soco forte, 8 chute baixo, 9 chute alto, 10 rasteira, 11 chute aéreo,
   12 giro, 13 projétil, 14 defesa, 15 apanhar, 16 lançado, 17 K.O.,
   18 levantar, 19-20 vitória, 21 especial, 22 provocação, 23 idle
   ===================================================================== */
const SPRITES = {};
for (const [type, file] of [['santa', 'noel.png'], ['verde', 'verde.png']]) {
  const img = new Image();
  const entry = { img, ready: false, flash: null };
  img.onload = () => {
    entry.ready = true;
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    entry.flash = c;
  };
  img.src = file + '?v=6';
  SPRITES[type] = entry;
}
const ATK_FRAME = { jab: 6, strong: 7, lkick: 8, hkick: 9, crPunch: 6, crKick: 10,
  airPunch: 6, airKick: 11, proj: 13, spin: 12 };
function spriteFrame(f) {
  const t = (f.animT !== undefined ? f.animT : elapsed) + (f.face < 0 ? .37 : 0);
  switch (f.state) {
    case 'attack': {
      const atk = ATTACKS[f.attack], p = clamp(f.atkT / atk.dur, 0, 1);
      const hitStart = atk.hit ? atk.hit[0] : .36;
      if (f.attack === 'spin') return 12;
      if (p < hitStart) return atk.crouch ? 4 : (atk.air ? 5 : 1);
      if (p > .86 && !atk.air) return atk.crouch ? 4 : 0;
      return ATK_FRAME[f.attack];
    }
    case 'special': return 21;
    case 'hurt': return f.grounded ? 15 : 16;
    case 'down': case 'ko': return f.grounded ? 17 : 16;
    case 'getup': return 18;
    case 'win': return Math.floor(t * 2.2) % 2 ? 20 : 19;
    case 'jump': return 5;
    case 'crouch': return f.blocking ? 14 : 4;
    case 'walk': return Math.floor(t * 7) % 2 ? 3 : 2;
    default:
      if (f.blocking) return 14;
      if (f.landT > 0) return 4;
      return Math.floor(t * 2.4) % 2 ? 1 : 0;
  }
}
function drawSpriteFighter(f) {
  const entry = SPRITES[f.type];
  if (!entry || !entry.ready) return false;
  const frame = spriteFrame(f);
  const sx = (frame % 6) * 128, sy = Math.floor(frame / 6) * 128;
  const S = 100;
  ctx.save();
  ctx.translate(Math.round(f.x), Math.round(f.y));
  ctx.scale(f.face, 1);
  if (f.spinning) { ctx.translate(0, -42); ctx.rotate(f.spinAngle); ctx.translate(0, 42); }
  const src = (f.flashT > 0 && entry.flash) ? entry.flash : entry.img;
  ctx.drawImage(src, sx, sy, 128, 128, -S / 2, -S * .97, S, S);
  ctx.restore();
  if (f.blocking && f.state !== 'hurt') {
    ctx.save(); ctx.translate(Math.round(f.x), Math.round(f.y)); ctx.scale(f.face, 1);
    ctx.globalAlpha = .35; disc(20, -48, 18, '#5dc9ff');
    ctx.globalAlpha = .7; disc(24, -48, 12, '#bfe9ff');
    ctx.globalAlpha = 1; R(32, -58, 2, 20, '#ffffff');
    ctx.restore();
  }
  return true;
}

function drawFighter(f, pose) {
  if (drawSpriteFighter(f)) return;  // Noel/Verde: folha de sprites; Krampus: procedural
  const ch = CHARS[f.type], pal = ch.pal;
  const flash = f.flashT > 0;
  const C = k => flash ? '#ffffff' : pal[ch[k]];
  const K = flash ? '#ffffff' : pal.K;
  ctx.save();
  ctx.translate(Math.round(f.x), Math.round(f.y + (pose.dy || 0)));
  ctx.scale(f.face, 1);
  if (f.spinning) { ctx.translate(0, -36); ctx.rotate(f.spinAngle); ctx.translate(0, 36); }
  const hip = pose.hip, chest = pose.chest, head = pose.head;
  /* saco nas costas / correntes */
  if (f.type !== 'krampus') {
    const sx = chest[0] - 13, sy = chest[1] + 8;
    ellipse(sx, sy + 6, 11, 12, K);
    ellipse(sx, sy + 6, 10, 11, flash ? '#fff' : pal.B);
    ellipse(sx - 3, sy + 2, 6, 7, flash ? '#fff' : (pal.m || pal.G));
    R(sx - 2, sy - 8, 6, 5, flash ? '#fff' : pal.b);
    R(sx - 7, sy - 4, 5, 5, flash ? '#fff' : pal.G);
    R(sx + 2, sy - 6, 4, 4, flash ? '#fff' : (pal.T || pal.R));
  } else {
    for (let i = 0; i < 6; i++) R(chest[0] - 12 + i * 3, chest[1] + 4 + Math.round(Math.sin(i * 1.4) * 2), 2, 2, flash ? '#fff' : pal.w);
    disc(chest[0] - 13, chest[1] + 15, 4, flash ? '#fff' : pal.G);
    R(chest[0] - 14, chest[1] + 16, 3, 1, K);
  }
  /* perna + braço de trás (tons escuros) */
  limb(hip, pose.knB, 10, C('pantsD'), K, null, K);
  limb(pose.knB, pose.ftB, 8, C('pantsD'), K, null, K);
  boot(pose.ftB, ch, pal, flash);
  limb(pose.shB, pose.elB, 8, C('suitD'), K, null, K);
  limb(pose.elB, pose.haB, 7, C('suitD'), K, null, K);
  fist(pose.haB, ch, pal, flash, f.type);
  /* tronco: barriga grande sombreada em bandas */
  const tx = (hip[0] + chest[0]) / 2, ty = (hip[1] + chest[1]) / 2 + 2;
  ellipse(tx, ty, 14, 17, K);
  ellipse(tx, ty, 13, 16, C('suitD'));
  ellipse(tx - 1, ty - 1, 12, 15, C('suit'));
  ellipse(tx - 4, ty - 5, 7, 9, C('suitL'));
  if (f.type === 'verde') for (let i = 0; i < 10; i++) R(tx - 12 + (i % 5) * 6, ty - 12 + (i / 5 | 0) * 14, 2, 5, C('trim'));
  if (f.type === 'krampus') for (let i = 0; i < 8; i++) R(tx - 10 + (i % 4) * 6, ty - 10 + (i / 4 | 0) * 12, 2, 5, flash ? '#fff' : pal.D);
  R(chest[0] - 2, chest[1] - 4, 5, 22, C('trim'));            // faixa central
  R(chest[0] + 2, chest[1] - 4, 1, 22, C('trimD'));
  R(hip[0] - 12, hip[1] - 6, 25, 5, flash ? '#fff' : pal.b);  // cinto
  R(hip[0] - 12, hip[1] - 6, 25, 1, flash ? '#fff' : pal.B);
  R(hip[0] + 1, hip[1] - 5, 7, 4, flash ? '#fff' : pal.G);   // fivela
  R(hip[0] + 3, hip[1] - 4, 3, 2, flash ? '#fff' : pal.b);
  /* perna + braço da frente (tons claros, músculos) */
  limb(hip, pose.knF, 11, C('pants'), C('pantsD'), C('suitL'), K);
  disc(pose.knF[0], pose.knF[1], 5, C('pants'));
  limb(pose.knF, pose.ftF, 9, C('pants'), C('pantsD'), C('suitL'), K);
  boot(pose.ftF, ch, pal, flash);
  limb(pose.shF, pose.elF, 9, C('suit'), C('suitD'), C('suitL'), K);
  disc(pose.shF[0], pose.shF[1], 6, C('suit'));
  R(pose.shF[0] - 4, pose.shF[1] - 5, 5, 3, C('suitL'));
  limb(pose.elF, pose.haF, 8, C('suit'), C('suitD'), C('suitL'), K);
  fist(pose.haF, ch, pal, flash, f.type);
  if (f.type === 'santa') { /* barba grande sobre o peito */
    ellipse(head[0] + 5, head[1] + 14, 8, 10, K);
    ellipse(head[0] + 5, head[1] + 14, 7, 9, flash ? '#fff' : pal.W);
    ellipse(head[0] + 3, head[1] + 18, 4, 6, flash ? '#fff' : pal.w);
    for (let i = 0; i < 5; i++) R(head[0] - 3 + i * 3, head[1] + 12 + (i % 2) * 5, 1, 6, flash ? '#fff' : pal.w);
  }
  if (f.type === 'verde') { /* pelos espetados nas costas e ombro */
    for (let i = 0; i < 6; i++) { const fy = chest[1] - 2 + i * 6; R(tx - 15 - (i % 2) * 2, fy, 5, 2, C('suitD')); R(tx - 17 - (i % 2) * 2, fy + 1, 3, 1, C('trim')); }
  }
  /* cabeça matricial 28px */
  const hs = headSprites[f.type];
  ctx.drawImage(hs, Math.round(head[0] - 13), Math.round(head[1] - 15));
  ctx.restore();
  if (f.blocking && f.state !== 'hurt') {
    ctx.save(); ctx.translate(Math.round(f.x), Math.round(f.y)); ctx.scale(f.face, 1);
    ctx.globalAlpha = .4; disc(16, -44, 16, '#5dc9ff');
    ctx.globalAlpha = .75; disc(19, -44, 11, '#bfe9ff');
    ctx.globalAlpha = 1; R(26, -52, 2, 16, '#ffffff');
    ctx.restore();
  }
}

/* ---------------- ataques ---------------- */
const ATTACKS = {
  jab:      { dur:.30, dmg:4,  hit:[.34,.55], box:[14,-62,33,15], push:38, stun:.24, cancel:true,
              frames:[[0,'idle0'],[.3,'jabWind'],[.45,'jabHit'],[.62,'jabHit'],[.8,'jabRec'],[1,'idle0']] },
  strong:   { dur:.46, dmg:8,  hit:[.42,.62], box:[15,-65,35,16], push:88, stun:.38, launch:55,
              frames:[[0,'idle0'],[.34,'strWind'],[.52,'strHit'],[.68,'strHit'],[.85,'strRec'],[1,'idle0']] },
  lkick:    { dur:.36, dmg:5,  hit:[.4,.6],  box:[15,-42,33,16], push:55, stun:.3, cancel:true,
              frames:[[0,'idle0'],[.34,'lkWind'],[.5,'lkHit'],[.66,'lkHit'],[.84,'lkRec'],[1,'idle0']] },
  hkick:    { dur:.54, dmg:10, hit:[.46,.66], box:[16,-56,35,19], push:117, stun:.46, launch:108,
              frames:[[0,'idle0'],[.38,'hkWind'],[.56,'hkHit'],[.72,'hkHit'],[.88,'hkRec'],[1,'idle0']] },
  crPunch:  { dur:.32, dmg:4,  hit:[.36,.56], box:[14,-49,25,14], push:38, stun:.24, cancel:true, crouch:true,
              frames:[[0,'crouch'],[.3,'crPunchWind'],[.46,'crPunchHit'],[.64,'crPunchHit'],[.82,'crPunchWind'],[1,'crouch']] },
  crKick:   { dur:.42, dmg:6,  hit:[.42,.62], box:[16,-20,28,13], push:71, stun:.36, knockdown:true, crouch:true,
              frames:[[0,'crouch'],[.36,'crKickWind'],[.52,'crKickHit'],[.7,'crKickHit'],[.88,'crKickWind'],[1,'crouch']] },
  airPunch: { dur:.34, dmg:5,  hit:[.3,.75],  box:[14,-61,26,16], push:50, stun:.3, air:true,
              frames:[[0,'jumpTop'],[.3,'airPunch'],[.7,'airPunch'],[1,'jumpFall']] },
  airKick:  { dur:.4,  dmg:7,  hit:[.3,.78],  box:[15,-50,28,17], push:83, stun:.38, launch:50, air:true,
              frames:[[0,'jumpTop'],[.3,'airKick'],[.75,'airKick'],[1,'jumpFall']] },
  proj:     { dur:.52, dmg:7,  hit:null, spawnAt:.48, push:67, stun:.34,
              frames:[[0,'idle0'],[.36,'projCharge'],[.52,'projThrow'],[.7,'projThrow'],[.88,'projRec'],[1,'idle0']] },
  spin:     { dur:.95, dmg:4,  hit:[.12,.92], box:[-4,-64,46,56], push:63, stun:.3, multi:3, move:125, launch:83,
              frames:[[0,'idle0'],[.14,'lkHit'],[.5,'lkHit'],[.86,'hkRec'],[1,'idle0']] }
};
const SPECIAL_DMG = 24;
function makeFighter(type, x, face, isPlayer) {
  return { type, x, y: FLOOR, vx: 0, vy: 0, face, isPlayer, hp: 100, meter: 0,
    state: 'idle', t: 0, animT: Math.random() * 9, attack: null, atkT: 0, hasHit: false, hitCount: 0,
    stun: 0, blocking: false, crouching: false, grounded: true, flashT: 0, wins: 0,
    buffer: null, bufferT: 0, aiT: 0, aiPlan: null, combo: 0, comboT: 0, spinning: false, spinAngle: 0,
    downT: 0, walkDir: 0, landT: 0, specT: 0 };
}
let fight = null;
function startFight() {
  const now = performance.now();
  if (state === 'fight' && now - lastStart < 400) return;   // clique+pointerdown não reinicia
  lastStart = now;
  fight = { p: makeFighter('santa', 96, 1, true), e: makeFighter(villainType, W - 96, -1, false),
    phase: 'intro', phaseT: 0, round: 1, timer: 99, projectiles: [], announce: '', announceT: 0,
    winner: null, camX: 0, specFx: null };
  state = 'fight';
  if (menuEl) menuEl.classList.add('hidden');
  if (overEl) overEl.classList.add('hidden');
  if (fcEl) fcEl.classList.remove('hidden');
  resetRound(true);
}
function resetRound(first) {
  const f = fight;
  f.p.x = 96; f.e.x = W - 96;
  for (const g of [f.p, f.e]) {
    g.y = FLOOR; g.vx = 0; g.vy = 0; g.hp = 100; g.state = 'idle'; g.attack = null;
    g.stun = 0; g.grounded = true; g.combo = 0; g.spinning = false; g.downT = 0;
    if (first) { g.meter = 0; g.wins = 0; }
  }
  f.p.face = 1; f.e.face = -1;
  f.timer = 99; f.projectiles = []; f.specFx = null;
  f.phase = 'intro'; f.phaseT = 0; f.announce = 'ROUND ' + f.round; f.announceT = 1.5;
}
function endMatch() {
  const f = fight, pWon = f.p.wins >= 2;
  state = 'over'; if (fcEl) fcEl.classList.add('hidden');
  $('goTitle').textContent = pWon ? '🏆 PAPAI NOEL VENCE!' : (f.e.type === 'verde' ? '💚 O VERDE VENCEU...' : '👹 KRAMPUS VENCEU...');
  $('goText').textContent = pWon ? 'O Natal está salvo! 🎄' : 'O Natal foi roubado... tenta a revanche!';
  $('finalScore').textContent = f.p.wins + ' × ' + f.e.wins;
  if (overEl) overEl.classList.remove('hidden');
}

/* ---------------- entrada ---------------- */
const keys = {}, vkeys = {};
let inputHist = [];
function noteDir(dir) { inputHist.push({ dir, t: elapsed }); inputHist = inputHist.filter(h => elapsed - h.t < .45); }
function quarterCircle(face) {
  const fwd = face > 0 ? 'right' : 'left';
  let seenDown = false;
  for (const h of inputHist) { if (h.dir === 'down') seenDown = true; else if (seenDown && h.dir === fwd) return true; }
  return false;
}
function pressAttack(key) {
  if (state !== 'fight' || !fight || fight.phase !== 'fight') return;
  const p = fight.p;
  if ((key === 'a' || key === 'z') && quarterCircle(p.face)) {
    inputHist = []; queueAttack(p, key === 'a' ? 'proj' : 'spin'); return;
  }
  if (key === 'proj' || key === 'spin') { queueAttack(p, key); return; }
  const map = !p.grounded ? { a:'airPunch', s:'airPunch', z:'airKick', x:'airKick' }
    : p.crouching ? { a:'crPunch', s:'crPunch', z:'crKick', x:'crKick' }
    : { a:'jab', s:'strong', z:'lkick', x:'hkick' };
  if (map[key]) queueAttack(p, map[key]);
}
function queueAttack(f, name) {
  if (f.state === 'attack' && f.attack && ATTACKS[f.attack].cancel && f.hasHit) { f.buffer = name; f.bufferT = .45; return; }
  if (f.state === 'idle' || f.state === 'walk' || f.state === 'crouch' || (!f.grounded && f.state !== 'attack')) doAttack(f, name);
  else { f.buffer = name; f.bufferT = .3; }
}
function doAttack(f, name) {
  const atk = ATTACKS[name]; if (!atk) return;
  if (name === 'proj' && fight.projectiles.some(pr => pr.owner === f)) return;
  f.state = 'attack'; f.attack = name; f.atkT = 0; f.hasHit = false; f.hitCount = 0;
  f.spinning = name === 'spin'; f.spinAngle = 0;
  if (name === 'spin') sfx.spin(); else if (name !== 'proj') sfx.swing();
  if (!f.grounded && atk.air) f.vy = Math.min(f.vy, 25);
}
function trySpecial(f) {
  if (state !== 'fight' || !fight || fight.phase !== 'fight' || f.meter < 100) return false;
  if (f.state === 'hurt' || f.state === 'down' || f.state === 'ko') return false;
  f.meter = 0; f.state = 'special'; f.specT = 0; f.attack = null; f.spinning = false;
  fight.specFx = { owner: f, t: 0, hitDone: false, x: f.x - f.face * 110 };
  flashA = .55; shake = Math.max(shake, 3); sfx.special(); sfx.bell();
  return true;
}
let atkHeld = {};
function checkSpecialCombo() { if (fight && atkHeld.a && atkHeld.s && atkHeld.z && atkHeld.x) trySpecial(fight.p); }
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault();
  if (k === 'arrowdown' && !keys[k]) noteDir('down');
  if (k === 'arrowright' && !keys[k]) noteDir('right');
  if (k === 'arrowleft' && !keys[k]) noteDir('left');
  keys[k] = true;
  if (e.repeat) return;
  if (['a','s','z','x'].includes(k)) { atkHeld[k] = true; checkSpecialCombo(); pressAttack(k); }
  if (k === 'f') pressAttack('proj');
  if (k === 'g') pressAttack('spin');
  if (k === 'enter' && (state === 'menu' || state === 'over')) startFight();
});
window.addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys[k] = false; if (atkHeld[k] !== undefined) atkHeld[k] = false; });
if (fcEl) fcEl.querySelectorAll('button').forEach(btn => {
  const k = btn.dataset.fc;
  const down = e => {
    e.preventDefault();
    if (k === 'down') noteDir('down');
    if (k === 'right') noteDir('right');
    if (k === 'left') noteDir('left');
    vkeys[k] = true;
    if (['a','s','z','x','proj','spin'].includes(k)) pressAttack(k);
    if (k === 'special' && fight) trySpecial(fight.p);
  };
  const up = e => { e.preventDefault(); vkeys[k] = false; };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up); btn.addEventListener('pointerleave', up); btn.addEventListener('pointercancel', up);
});
document.querySelectorAll('.villain').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.villain').forEach(x => x.classList.remove('selected'));
  b.classList.add('selected'); villainType = b.dataset.villain;
  const vs = $('vsName'); if (vs) vs.textContent = villainType === 'verde' ? 'O VERDE' : 'KRAMPUS';
}));
/* Botão LUTAR blindado: click + pointerdown + toque, sem depender de um só evento */
function bindStart(id) {
  const el = $(id); if (!el) return;
  el.addEventListener('click', e => { e.preventDefault(); startFight(); });
  el.addEventListener('pointerdown', e => { e.preventDefault(); startFight(); });
}
bindStart('fightBtn'); bindStart('againBtn');
if ($('menuBtn')) $('menuBtn').addEventListener('click', () => {
  state = 'menu';
  if (overEl) overEl.classList.add('hidden');
  if (fcEl) fcEl.classList.add('hidden');
  if (menuEl) menuEl.classList.remove('hidden');
});

/* ---------------- combate ---------------- */
function hurtBox(f) {
  const h = f.crouching || f.state === 'down' || f.state === 'ko' ? 42 : 68;
  return { x: f.x - 13, y: f.y - h, w: 26, h };
}
function attackBox(f) {
  const atk = ATTACKS[f.attack]; if (!atk || !atk.box) return null;
  const t = f.atkT / atk.dur;
  if (t < atk.hit[0] || t > atk.hit[1]) return null;
  const [bx, by, bw, bh] = atk.box;
  const x = f.face > 0 ? f.x + bx : f.x - bx - bw;
  return { x, y: f.y + by, w: bw, h: bh };
}
const overlap = (a, b) => a && b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
function applyHit(att, def, dmg, opt) {
  opt = opt || {};
  const blocking = def.blocking && def.grounded && def.state !== 'hurt' && def.state !== 'down';
  const hitX = def.x - att.face * 11, hitY = def.y - (def.crouching ? 32 : 52);
  att.meter = clamp(att.meter + (blocking ? 4 : 9), 0, 100);
  def.meter = clamp(def.meter + (blocking ? 6 : 7), 0, 100);
  if (blocking) {
    def.hp = Math.max(0, def.hp - Math.max(1, Math.round(dmg * .12)));
    def.vx = att.face * (opt.push || 58) * .7; def.stun = Math.max(def.stun, .18);
    burst(hitX, hitY, ['#5dc9ff', '#bfe9ff', '#ffffff'], 8, 55); sfx.block();
    return 'block';
  }
  def.hp = Math.max(0, def.hp - dmg);
  def.flashT = .07;
  att.combo++; att.comboT = 1.1;
  const airborne = !def.grounded;
  if (opt.knockdown || def.hp <= 0) {
    def.state = def.hp <= 0 ? 'ko' : 'down'; def.downT = 0;
    def.vy = -138; def.vx = att.face * 125; def.grounded = false;
  } else if (opt.launch || airborne) {
    def.state = 'hurt'; def.stun = Math.max(def.stun, opt.stun || .34);
    def.vy = -(opt.launch || 79); def.vx = att.face * (opt.push || 67); def.grounded = false;
  } else {
    def.state = 'hurt'; def.stun = Math.max(def.stun, opt.stun || .3);
    def.vx = att.face * (opt.push || 58);
  }
  def.attack = null; def.spinning = false; def.buffer = null;
  burst(hitX, hitY, ['#ffd166', '#ffffff', '#ff5d5d', '#7dff8a'], dmg >= 8 ? 20 : 12, dmg >= 8 ? 108 : 75);
  sfx.hit(dmg >= 8);
  hitstop = Math.max(hitstop, dmg >= 8 ? .07 : .04);
  shake = Math.max(shake, dmg >= 8 ? 3 : 1.5);
  return 'hit';
}
function aiControl(e, p, dt) {
  const ctrl = { left:false, right:false, jump:false, down:false, block:false };
  if (fight.phase !== 'fight' || e.state === 'hurt' || e.state === 'down' || e.state === 'ko') return ctrl;
  const dist = p.x - e.x, adist = Math.abs(dist), toward = dist > 0 ? 'right' : 'left', away = dist > 0 ? 'left' : 'right';
  const agg = 1 + fight.p.wins * .35 + (fight.round - 1) * .15;
  e.aiT -= dt;
  const pAtk = p.state === 'attack' && ATTACKS[p.attack] && p.atkT / ATTACKS[p.attack].dur < .5;
  const projNear = fight.projectiles.some(pr => pr.owner === p && Math.abs(pr.x - e.x) < 80);
  if ((pAtk && adist < 80 || projNear) && Math.random() < .055 * agg) e.aiPlan = { act:'block', t:.4 };
  if (e.aiPlan) {
    e.aiPlan.t -= dt;
    if (e.aiPlan.act === 'block') ctrl.block = true;
    if (e.aiPlan.act === 'retreat') ctrl[away] = true;
    if (e.aiPlan.t <= 0) e.aiPlan = null;
    return ctrl;
  }
  if (e.meter >= 100 && adist < 235 && Math.random() < .012 * agg) { trySpecial(e); return ctrl; }
  if (e.state === 'attack' || e.state === 'special') return ctrl;
  if (adist > 138) {
    ctrl[toward] = true;
    if (Math.random() < .006 * agg) queueAttack(e, 'proj');
    else if (Math.random() < .004) ctrl.jump = true;
  } else if (adist > 63) {
    ctrl[toward] = true;
    const r = Math.random();
    if (r < .008 * agg) queueAttack(e, 'spin');
    else if (r < .014 * agg) { ctrl.jump = true; setTimeout(() => { if (fight && e.state !== 'hurt') queueAttack(e, Math.random() < .5 ? 'airKick' : 'airPunch'); }, 260); }
    else if (r < .02 * agg) queueAttack(e, 'proj');
  } else {
    const r = Math.random();
    if (r < .035 * agg) queueAttack(e, ['jab','jab','lkick','strong','hkick'][Math.random() * 5 | 0]);
    else if (r < .045 * agg) { ctrl.down = true; queueAttack(e, Math.random() < .6 ? 'crKick' : 'crPunch'); }
    else if (r < .055) e.aiPlan = { act:'retreat', t:.35 };
    else if (r < .065 * agg) e.aiPlan = { act:'block', t:.35 };
    else ctrl[toward] = Math.random() < .7;
  }
  if (e.hp < 30 && Math.random() < .01 * agg) ctrl[toward] = true;
  return ctrl;
}
function playerControl() {
  return { left: !!(keys['arrowleft'] || vkeys.left), right: !!(keys['arrowright'] || vkeys.right),
    jump: !!(keys['arrowup'] || vkeys.jump), down: !!(keys['arrowdown'] || vkeys.down), block: !!vkeys.block };
}
function updateFighter(f, foe, ctrl, dt) {
  f.animT += dt; f.flashT = Math.max(0, f.flashT - dt);
  f.comboT -= dt; if (f.comboT <= 0) f.combo = 0;
  f.bufferT -= dt; if (f.bufferT <= 0) f.buffer = null;
  const wasGrounded = f.grounded;
  if (f.state === 'ko' || f.state === 'down') {
    f.downT += dt;
    if (!f.grounded) { f.vy += 790 * dt; f.y += f.vy * dt; f.x += f.vx * dt; f.vx *= .96;
      if (f.y >= FLOOR) { f.y = FLOOR; f.grounded = true; burst(f.x, FLOOR, ['#ffffff','#cfe8ff'], 14, 63); shake = Math.max(shake, 2); } }
    if (f.state === 'down' && f.grounded && f.downT > .85) { f.state = 'getup'; f.t = 0; }
    f.x = clamp(f.x, 24, W - 24); return;
  }
  if (f.state === 'getup') { f.t += dt; if (f.t > .34) f.state = 'idle'; return; }
  if (f.state === 'win') return;
  if (f.state === 'special') { f.specT += dt; if (f.specT > 1.15) f.state = 'idle'; return; }
  if (!f.grounded) {
    f.vy += 790 * dt; f.y += f.vy * dt;
    if (f.y >= FLOOR) {
      f.y = FLOOR; f.grounded = true; f.vy = 0; f.landT = .14;
      if (f.state === 'hurt') { f.state = 'down'; f.downT = 0; burst(f.x, FLOOR, ['#ffffff','#cfe8ff'], 10, 55); }
      else if (f.state === 'attack' && ATTACKS[f.attack] && ATTACKS[f.attack].air) { f.state = 'idle'; f.attack = null; }
    }
  }
  f.landT = Math.max(0, f.landT - dt);
  if (f.state === 'hurt') {
    f.stun -= dt; f.x += f.vx * dt; f.vx *= f.grounded ? .82 : .985;
    if (f.stun <= 0 && f.grounded) f.state = 'idle';
    f.x = clamp(f.x, 24, W - 24); return;
  }
  if (f.grounded && f.state !== 'attack') f.face = foe.x >= f.x ? 1 : -1;
  if (f.state === 'attack') {
    const atk = ATTACKS[f.attack];
    f.atkT += dt;
    if (atk.move) { f.x += f.face * atk.move * dt; f.spinAngle += dt * 19; }
    if (f.attack === 'proj' && !f.hasHit && f.atkT / atk.dur >= atk.spawnAt) {
      f.hasHit = true; sfx.proj();
      fight.projectiles.push({ owner: f, x: f.x + f.face * 32, y: f.y - 54, vx: f.face * 235, t: 0,
        kind: f.type === 'santa' ? 'gift' : f.type === 'verde' ? 'snowball' : 'fire' });
    }
    if (f.buffer && atk.cancel && f.hasHit && f.atkT / atk.dur > .55) {
      const next = f.buffer; f.buffer = null; doAttack(f, next); return;
    }
    if (f.atkT >= atk.dur) {
      f.state = f.grounded ? 'idle' : 'jump'; f.attack = null; f.spinning = false;
      if (f.buffer) { const next = f.buffer; f.buffer = null; doAttack(f, next); }
    }
    f.x = clamp(f.x, 24, W - 24); return;
  }
  f.crouching = !!(ctrl.down && f.grounded);
  const backHeld = f.face > 0 ? ctrl.left : ctrl.right;
  f.blocking = !!(f.grounded && (ctrl.block || (backHeld && (foe.state === 'attack' || fight.projectiles.some(pr => pr.owner === foe)))));
  const speed = f.type === 'krampus' ? 105 : 99;
  f.walkDir = 0;
  if (!f.crouching) {
    if (ctrl.left) { f.x -= speed * dt * (f.grounded ? 1 : .82); f.walkDir = -1; }
    if (ctrl.right) { f.x += speed * dt * (f.grounded ? 1 : .82); f.walkDir = 1; }
  }
  if (ctrl.jump && f.grounded && !f.crouching) {
    f.vy = -367; f.grounded = false; f.y -= 1; f.state = 'jump'; sfx.jump();
    burst(f.x, FLOOR, ['#ffffff'], 5, 34);
  } else if (f.grounded) f.state = f.crouching ? 'crouch' : (f.walkDir ? 'walk' : 'idle');
  else f.state = 'jump';
  if (!wasGrounded && f.grounded && f.buffer) { const n = f.buffer; f.buffer = null; doAttack(f, n); }
  f.x = clamp(f.x, 24, W - 24);
}
function resolveHits() {
  const f = fight;
  for (const [att, def] of [[f.p, f.e], [f.e, f.p]]) {
    if (att.state !== 'attack' || !att.attack) continue;
    const atk = ATTACKS[att.attack];
    if (!atk.box || att.hitCount >= (atk.multi || 1)) continue;
    if (atk.multi && att.atkT < att.hitCount * .3) continue;
    if (overlap(attackBox(att), hurtBox(def))) {
      const res = applyHit(att, def, atk.dmg, atk);
      if (res === 'hit' || res === 'block') { att.hasHit = true; att.hitCount++; }
    }
  }
  for (const pr of fight.projectiles) {
    const def = pr.owner === f.p ? f.e : f.p;
    if (!pr.dead && overlap({ x: pr.x - 9, y: pr.y - 9, w: 18, h: 18 }, hurtBox(def))) {
      applyHit(pr.owner, def, 7, { push: 71, stun: .36 });
      pr.dead = true;
      burst(pr.x, pr.y, pr.kind === 'gift' ? ['#ffd166','#ff5d5d','#7dff8a'] : pr.kind === 'snowball' ? ['#b8e986','#ffffff'] : ['#ff9f43','#ff5d5d'], 16, 92);
    }
    for (const q of fight.projectiles)
      if (q !== pr && !q.dead && Math.abs(q.x - pr.x) < 16 && Math.abs(q.y - pr.y) < 16) { pr.dead = q.dead = true; burst(pr.x, pr.y, ['#ffffff','#ffd166'], 18, 100); }
  }
  fight.projectiles = fight.projectiles.filter(pr => !pr.dead && pr.x > -30 && pr.x < W + 30);
  const sp = f.specFx;
  if (sp) {
    sp.t += 1 / 60;
    sp.x += sp.owner.face * 325 / 60;
    const def = sp.owner === f.p ? f.e : f.p;
    if (!sp.hitDone && Math.abs(sp.x - def.x) < 37 && def.state !== 'ko') {
      sp.hitDone = true;
      applyHit(sp.owner, def, SPECIAL_DMG, { push: 175, stun: .6, launch: 175, knockdown: true });
      flashA = Math.max(flashA, .35); shake = Math.max(shake, 4);
    }
    if (sp.t > 1.5) f.specFx = null;
  }
}
function checkRoundEnd() {
  const f = fight;
  if (f.phase !== 'fight') return;
  let winner = null;
  if (f.e.hp <= 0) winner = f.p;
  else if (f.p.hp <= 0) winner = f.e;
  else if (f.timer <= 0) winner = f.p.hp >= f.e.hp ? f.p : f.e;
  if (!winner) return;
  winner.wins++;
  f.phase = 'roundEnd'; f.phaseT = 0; f.winner = winner;
  f.announce = (f.p.hp <= 0 || f.e.hp <= 0) ? 'K.O.!' : 'TEMPO!';
  f.announceT = 2.2; sfx.ko(); shake = Math.max(shake, 4);
  const loser = winner === f.p ? f.e : f.p;
  if (loser.hp > 0) { loser.state = 'down'; loser.downT = 0; }
  if (winner.state !== 'ko') winner.state = 'win';
}
function updateFight(dt) {
  const f = fight;
  f.phaseT += dt;
  f.announceT = Math.max(0, f.announceT - dt);
  if (f.phase === 'intro') {
    if (f.phaseT > 1.5 && f.announce !== 'FIGHT!') { f.announce = 'FIGHT!'; f.announceT = .7; sfx.bell(); }
    if (f.phaseT > 2.0) { f.phase = 'fight'; f.phaseT = 0; }
  } else if (f.phase === 'fight') {
    f.timer = Math.max(0, f.timer - dt);
    updateFighter(f.p, f.e, playerControl(), dt);
    updateFighter(f.e, f.p, aiControl(f.e, f.p, dt), dt);
    const minD = 27, d = f.e.x - f.p.x;
    if (Math.abs(d) < minD && f.p.grounded && f.e.grounded && f.p.state !== 'down' && f.e.state !== 'down') {
      const push = (minD - Math.abs(d)) / 2 * Math.sign(d || 1);
      f.p.x = clamp(f.p.x - push, 24, W - 24); f.e.x = clamp(f.e.x + push, 24, W - 24);
    }
    for (const pr of f.projectiles) { pr.t += dt; pr.x += pr.vx * dt; }
    resolveHits();
    checkRoundEnd();
  } else if (f.phase === 'roundEnd') {
    updateFighter(f.p, f.e, {}, dt);
    updateFighter(f.e, f.p, {}, dt);
    if (f.phaseT > 2.6) {
      if (f.p.wins >= 2 || f.e.wins >= 2) endMatch();
      else { f.round++; resetRound(false); }
    }
  }
  if (specialBtn) specialBtn.classList.toggle('hidden', !(f.p.meter >= 100 && f.phase === 'fight'));
  f.camX = clamp(((f.p.x + f.e.x) / 2 - W / 2) * .12, -14, 14);
}

/* =====================================================================
   CENÁRIO pixel art detalhado na grade 384x224 (pré-renderizado)
   ===================================================================== */
let bgCanvas = null;
function makePixelBg() {
  const c = document.createElement('canvas'); c.width = W + 32; c.height = H;
  const g = c.getContext('2d');
  const F = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x | 0, y | 0, w | 0, h | 0); };
  const D = (cx, cy, r, col) => { g.fillStyle = col; for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt(r * r - y * y)); g.fillRect(cx - w, cy + y, w * 2 + 1, 1); } };
  /* céu em bandas com dithering */
  const bands = ['#060d2e','#0a1440','#101d52','#16265e','#1e3270','#2a4080','#364e8c'];
  bands.forEach((col, i) => F(0, i * 20, c.width, 20, col));
  for (let i = 0; i < 500; i++) F((i * 73) % c.width, (i * 37) % 130, 1, 1, bands[Math.min(6, ((i * 37) % 130) / 20 | 0) + 1] || '#364e8c');
  for (let i = 0; i < 90; i++) F((i * 47) % c.width, (i * 29) % 80, 1, 1, i % 3 ? '#cfe0ff' : '#ffffff');
  /* lua com crateras e halo */
  D(340, 60, 19, '#2a4080'); D(340, 60, 16, '#f7ead0'); D(337, 57, 13, '#fff6de');
  D(334, 55, 3, '#e3d2ac'); D(347, 65, 3, '#e3d2ac'); D(344, 52, 2, '#e3d2ac'); D(333, 66, 2, '#e3d2ac');
  /* montanhas nevadas com sombra */
  const mtn = (pts, col, snow) => {
    g.fillStyle = col; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    pts.forEach(p => g.lineTo(p[0], p[1])); g.lineTo(c.width, 150); g.lineTo(0, 150); g.fill();
    g.fillStyle = snow;
    pts.filter((p, i) => i % 2 === 1).forEach(p => { g.beginPath(); g.moveTo(p[0] - 9, p[1] + 11); g.lineTo(p[0], p[1]); g.lineTo(p[0] + 9, p[1] + 11); g.lineTo(p[0] + 3, p[1] + 8); g.lineTo(p[0], p[1] + 12); g.lineTo(p[0] - 4, p[1] + 8); g.fill(); });
  };
  mtn([[0,120],[40,72],[78,112],[124,60],[170,108],[216,76],[262,116],[308,68],[356,110],[416,84]], '#1c2c5e', '#a9c4ee');
  mtn([[0,138],[56,96],[104,130],[152,88],[204,128],[252,98],[304,132],[352,94],[416,126]], '#24356e', '#dfeaff');
  /* vila: casas com telhado, chaminé, janelas, porta, guirlanda, luzes */
  const houses = [[2,118,52,62,'#4a2f4f','#5e3d63'],[62,128,44,52,'#374a3a','#47604b'],[114,110,56,70,'#503a2e','#654a3a'],
                  [178,124,46,56,'#2f4460','#3d5878'],[232,114,54,66,'#46315e','#5a4076'],[294,130,48,50,'#3b2f5e','#4d3f76'],[350,120,54,60,'#4f3040','#653f52']];
  const lightCols = ['#ff5d5d','#ffd166','#5dff8f','#5dc9ff','#ff8ff5'];
  houses.forEach(([x, y, w, h, col, colL], hi) => {
    F(x, y, w, h, col); F(x, y, 4, h, colL);
    for (let i = 0; i < 14; i++) F(x + 3 + (i * 29 + hi * 7) % (w - 6), y + 4 + (i * 17) % (h - 10), 2, 1, colL);
    /* telhado + neve */
    g.fillStyle = '#1c1026'; g.beginPath(); g.moveTo(x - 5, y + 3); g.lineTo(x + w / 2, y - 20); g.lineTo(x + w + 5, y + 3); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(x - 5, y + 3); g.lineTo(x + w / 2, y - 20); g.lineTo(x + w + 5, y + 3);
    g.lineTo(x + w + 1, y + 6); g.lineTo(x + w / 2, y - 15); g.lineTo(x - 1, y + 6); g.fill();
    F(x + w - 14, y - 24, 7, 14, '#5a4632'); F(x + w - 15, y - 26, 9, 3, '#ffffff');
    g.globalAlpha = .7; D(x + w - 9, y - 31, 3, '#ffffff'); D(x + w - 6, y - 38, 4, '#e8f0ff'); D(x + w - 2, y - 46, 5, '#d8e6ff'); g.globalAlpha = 1;
    /* janelas acesas com caixilho e cortina */
    for (let r = 0; r < 2; r++) for (let cc = 0; cc < 2; cc++) {
      const wx = x + 7 + cc * (w - 24), wy = y + 12 + r * 24;
      F(wx - 1, wy - 1, 12, 15, '#1c1026');
      F(wx, wy, 10, 13, (r + cc + hi) % 2 ? '#ffd782' : '#ffb84d');
      F(wx, wy, 3, 13, '#e88a4d'); F(wx + 5, wy, 1, 13, '#1c1026'); F(wx, wy + 6, 10, 1, '#1c1026');
      F(wx + 1, wy + 1, 2, 2, '#fff3d6');
    }
    /* porta + guirlanda */
    F(x + w / 2 - 6, y + h - 24, 12, 24, '#2b1c12'); F(x + w / 2 - 5, y + h - 23, 10, 22, '#4a2f16');
    F(x + w / 2 + 2, y + h - 12, 2, 2, '#ffd166');
    D(x + w / 2, y + h - 30, 5, '#1d5c33'); D(x + w / 2, y + h - 30, 2, col);
    F(x + w / 2 - 1, y + h - 25, 3, 3, '#d92b3a');
    /* cordão de luzes sob o beiral */
    for (let i = 0; i <= 10; i++) {
      const lx = x + 2 + i * (w - 4) / 10, ly = y + 5 + Math.sin(i / 10 * Math.PI) * 4;
      F(lx, ly, 2, 2, lightCols[(i + hi) % 5]);
    }
  });
  /* pinheiros enfeitados em camadas */
  for (const [x, sc] of [[52,1],[166,.85],[282,1.1],[398,.8]]) {
    F(x + 6 * sc, 168, 5 * sc, 12, '#4a2f16');
    for (let i = 0; i < 4; i++) {
      const w = (34 - i * 6) * sc, y = 172 - i * 17 * sc;
      g.fillStyle = i % 2 ? '#1d5c33' : '#256b3c';
      g.beginPath(); g.moveTo(x + 8 * sc - w / 2, y); g.lineTo(x + 8 * sc, y - 22 * sc); g.lineTo(x + 8 * sc + w / 2, y); g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.moveTo(x + 8 * sc - w / 4, y - 11 * sc); g.lineTo(x + 8 * sc, y - 22 * sc); g.lineTo(x + 8 * sc + w / 4, y - 11 * sc); g.lineTo(x + 8 * sc, y - 15 * sc); g.fill();
    }
    for (let i = 0; i < 12; i++) F(x - 4 + (i * 23 % 26) * sc, 116 + i * 5 * sc, 2, 2, lightCols[i % 5]);
    F(x + 7 * sc, 96 * sc + 8, 3, 3, '#ffd166'); F(x + 8 * sc, 94 * sc + 8, 1, 7, '#ffd166');
  }
  /* postes de luz */
  for (const x of [108, 268]) {
    F(x, 140, 3, 44, '#1c1026'); D(x + 1, 136, 7, '#3a4a8a'); D(x + 1, 136, 4, '#ffe9a8'); F(x, 135, 3, 3, '#ffffff');
  }
  /* chão de neve com brilho, pegadas e linha do ringue */
  F(0, 180, c.width, H - 180, '#eaf3ff');
  F(0, 180, c.width, 3, '#ffffff');
  F(0, 183, c.width, 2, '#c9ddf7');
  for (let i = 0; i < 60; i++) F((i * 53) % c.width, 188 + (i * 29) % 30, 7, 1, i % 3 ? '#c9ddf7' : '#ffffff');
  for (let i = 0; i < 16; i++) F(20 + i * 24, 206 + (i % 2) * 5, 5, 2, '#b8cfee');
  F(0, FLOOR + 6, c.width, 2, '#b31b2e');
  F(0, FLOOR + 8, c.width, 1, '#7a1020');
  bgCanvas = c;
}
makePixelBg();

function currentPose(f) {
  const t = f.animT;
  switch (f.state) {
    case 'attack': return animPose(ATTACKS[f.attack].frames, clamp(f.atkT / ATTACKS[f.attack].dur, 0, 1));
    case 'special': return animPose([[0,'idle0'],[.25,'specPose'],[.8,'specPose'],[1,'idle0']], clamp(f.specT / 1.15, 0, 1));
    case 'hurt': return POSES[f.grounded ? (f.stun > .3 ? 'hurtH' : 'hurtL') : 'launched'];
    case 'down': case 'ko': return f.grounded ? POSES.koDown : POSES.launched;
    case 'getup': return animPose([[0,'koDown'],[.55,'getup'],[1,'idle0']], clamp(f.t / .34, 0, 1));
    case 'win': return animPose([[0,'win0'],[.5,'win1'],[1,'win0']], (t * 1.6) % 1);
    case 'jump': return POSES[f.vy < -110 ? 'jumpUp' : f.vy > 110 ? 'jumpFall' : 'jumpTop'];
    case 'crouch': return POSES[f.blocking ? 'crouchBlock' : 'crouch'];
    case 'walk': { const idx = Math.floor(t * 9) % 6; return POSES['walk' + (f.walkDir === f.face ? idx : 5 - idx)]; }
    default:
      if (f.landT > 0) return POSES.land;
      if (f.blocking) return POSES.block;
      return animPose([[0,'idle0'],[.25,'idle1'],[.5,'idle2'],[.75,'idle3'],[1,'idle0']], (t * .9) % 1);
  }
}
function pixelText(text, x, y, size, fill, align) {
  ctx.font = '900 ' + size + 'px "Courier New", monospace';
  ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#160d08'; ctx.fillText(text, x + 2, y + 2);
  ctx.fillStyle = fill; ctx.fillText(text, x, y);
}
function drawProjectile(pr) {
  ctx.save(); ctx.translate(Math.round(pr.x), Math.round(pr.y));
  const glow = pr.kind === 'gift' ? '#ffd166' : pr.kind === 'snowball' ? '#b8e986' : '#ff9f43';
  ctx.globalAlpha = .35; disc(0, 0, 11, glow); ctx.globalAlpha = 1;
  if (pr.kind === 'gift') {
    R(-7, -6, 14, 13, '#d92b3a'); R(-7, -6, 14, 3, '#ff6b5e');
    R(-2, -6, 4, 13, '#ffd166'); R(-7, -1, 14, 3, '#ffd166');
    R(-5, -10, 4, 4, '#ffd166'); R(2, -10, 4, 4, '#ffd166');
    R(-7, 5, 14, 2, '#8e1220');
  } else if (pr.kind === 'snowball') {
    disc(0, 0, 7, '#0d1a0c'); disc(0, 0, 6, '#eaffea'); disc(-2, -2, 3, '#ffffff');
    R(2, 1, 3, 3, '#7ec850'); R(-5, 3, 2, 2, '#b8e986');
  } else {
    disc(0, 0, 7, '#ff5d2b'); disc(-2, -2, 4, '#ff9f43'); disc(1, 1, 3, '#ffd166');
  }
  for (let i = 1; i <= 4; i++) { ctx.globalAlpha = .3 - i * .06; disc(-Math.sign(pr.vx) * i * 8, (i % 2 ? -2 : 2), 5 - i, glow); }
  ctx.restore(); ctx.globalAlpha = 1;
}
function drawSleigh(sp) {
  const dir = sp.owner.face;
  ctx.save(); ctx.translate(Math.round(sp.x), FLOOR - 50); ctx.scale(dir * .42, .42);
  for (let r = 0; r < 2; r++) {
    const ox = 96 + r * 64, oy = r * 26 - 8, gallop = Math.sin(elapsed * 22 + r * 2) * 9;
    limb([ox - 26, oy], [ox + 22, oy - 4], 17, '#8a5a3b', '#5a3a1a', '#a97a52', '#160d08');
    limb([ox + 20, oy - 6], [ox + 42, oy - 26], 13, '#8a5a3b', '#5a3a1a', null, '#160d08');
    disc(ox + 48, oy - 30, 11, '#96602e');
    disc(ox + 58, oy - 27, 5, r === 0 ? '#ff2b2b' : '#3a2418');
    limb([ox + 42, oy - 38], [ox + 30, oy - 58], 6, '#e8dcc4', '#b8a888', null, '#160d08');
    limb([ox + 30, oy - 50], [ox + 18, oy - 56], 5, '#e8dcc4', '#b8a888', null, '#160d08');
    limb([ox - 18, oy + 8], [ox - 30, oy + 30 + gallop], 9, '#7a4a21', '#4a2f16', null, '#160d08');
    limb([ox + 16, oy + 8], [ox + 30, oy + 30 - gallop], 9, '#7a4a21', '#4a2f16', null, '#160d08');
    R(ox - 12, oy - 16, 26, 9, '#d92b3a');
    disc(ox, oy - 4, 5, '#ffd166');
  }
  R(-86, -6, 118, 20, '#b31b2e'); R(-86, -18, 20, 16, '#d92b3a');
  R(-92, 16, 140, 7, '#ffd166'); R(38, 8, 26, 12, '#ffd166');
  R(-70, -34, 34, 28, '#7a4a21'); disc(-52, -36, 15, '#96602e');
  R(-34, -30, 16, 16, '#5dc9ff'); R(-16, -26, 13, 13, '#7dff8a');
  for (let i = 0; i < 5; i++) {
    const gx = -40 + i * 34, gy = 34 + ((elapsed * 260 + i * 47) % 74);
    R(gx, gy, 15, 15, ['#d92b3a','#2a9d8f','#7b2ff7','#f4842c','#5dc9ff'][i]);
    R(gx + 5, gy, 5, 15, '#ffd166');
  }
  ctx.restore();
}
function drawHud() {
  const f = fight;
  function hpBar(g, x, flip) {
    const w = 152, h = 11;
    ctx.save(); ctx.translate(x, 10); if (flip) ctx.scale(-1, 1);
    ctx.fillStyle = '#160d08'; ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w - 7, h); ctx.lineTo(-4, h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5c1020'; ctx.fillRect(2, 2, w - 6, h - 4);
    const pct = clamp(g.hp / 100, 0, 1);
    ctx.fillStyle = pct > .28 ? '#ffd83d' : '#ff2b2b';
    ctx.fillRect(2, 2, (w - 6) * pct, h - 4);
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(2, 2, (w - 6) * pct, 2);
    ctx.restore();
    ctx.fillStyle = 'rgba(8,12,34,.72)'; ctx.fillRect(flip ? x - 76 : x - 2, 22, 78, 12);
    pixelText(CHARS[g.type].name, flip ? x - 2 : x + 2, 28, 9, '#ffffff', flip ? 'right' : 'left');
    for (let i = 0; i < 2; i++) {
      const cx = flip ? x - 7 - i * 12 : x + 7 + i * 12;
      disc(cx, 38, 4, '#160d08'); disc(cx, 38, 3, i < g.wins ? '#ffd166' : 'rgba(255,255,255,.3)');
    }
  }
  hpBar(f.p, 12, false); hpBar(f.e, W - 12, true);
  pixelText(String(Math.ceil(f.timer)).padStart(2, '0'), W / 2, 17, 19, f.timer <= 10 ? '#ff5d5d' : '#ffffff');
  function meter(g, x, flip) {
    const w = 124;
    ctx.save(); ctx.translate(x, H - 13); if (flip) ctx.scale(-1, 1);
    ctx.fillStyle = 'rgba(10,10,20,.85)'; ctx.fillRect(0, 0, w, 8);
    const pct = g.meter / 100, full = g.meter >= 100;
    ctx.fillStyle = full && Math.sin(elapsed * 14) > 0 ? '#ffffff' : '#ffd166';
    ctx.fillRect(1, 1, (w - 2) * pct, 6);
    ctx.fillStyle = '#160d08';
    for (let i = 1; i < 4; i++) ctx.fillRect(w * i / 4, 0, 2, 8);
    ctx.restore();
    ctx.fillStyle = 'rgba(8,12,34,.78)'; ctx.fillRect(flip ? x - 62 : x - 2, H - 25, 64, 10);
    pixelText(full ? '★ ESPECIAL!' : 'ESPECIAL', flip ? x - 2 : x + 2, H - 20, 8, full ? '#ffd166' : '#ffffff', flip ? 'right' : 'left');
  }
  meter(f.p, 12, false); meter(f.e, W - 12, true);
  for (const g of [f.p, f.e]) {
    if (g.combo >= 2 && g.comboT > 0) {
      const x = g.isPlayer ? 52 : W - 52;
      pixelText(g.combo + ' HITS!', x, 64, 15, '#ffd166');
      if (g.combo >= 4) pixelText('COMBO NATALINO!', x, 80, 8, '#7dff8a');
    }
  }
  if (f.announceT > 0 && f.announce) {
    const big = f.announce === 'K.O.!' ? 52 : 34;
    const pop = 1 + Math.max(0, f.announceT - 1.9) * .8;
    ctx.save(); ctx.translate(W / 2, H / 2 - 26); ctx.scale(pop, pop);
    pixelText(f.announce, 0, 0, big, f.announce === 'FIGHT!' ? '#7dff8a' : '#ffd166');
    ctx.restore();
  }
}
function drawScene() {
  ctx.save();
  if (shake > 0) ctx.translate(Math.round((Math.random() - .5) * shake), Math.round((Math.random() - .5) * shake));
  const camX = fight ? fight.camX : Math.sin(elapsed * .3) * 6;
  ctx.drawImage(bgCanvas, Math.round(-16 - camX * .5), 0);
  for (const s of stars) if (Math.sin(elapsed * 3 + s.tw) > .2) { ctx.fillStyle = '#ffffff'; ctx.fillRect(s.x | 0, s.y | 0, 1, 1); }
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  for (const f of snow) ctx.fillRect((f.x + Math.sin(elapsed * 2 + f.ph) * 4) | 0, f.y | 0, f.s > 1.2 ? 2 : 1, f.s > 1.2 ? 2 : 1);
  if (fight && state !== 'menu') {
    for (const g of [fight.p, fight.e]) {
      const hgt = clamp(1 - (FLOOR - g.y) / 150, .3, 1);
      ctx.fillStyle = 'rgba(20,30,70,.35)';
      ctx.beginPath(); ctx.ellipse(g.x, FLOOR + 5, 23 * hgt, 4 * hgt, 0, 0, 6.29); ctx.fill();
    }
    if (fight.specFx) drawSleigh(fight.specFx);
    const order = fight.p.y > fight.e.y ? [fight.e, fight.p] : [fight.p, fight.e];
    for (const g of order) drawFighter(g, currentPose(g));
    for (const pr of fight.projectiles) drawProjectile(pr);
  } else {
    const demo1 = { type:'santa', x:104, y:FLOOR, face:1, flashT:0, blocking:false, state:'idle', spinning:false };
    const demo2 = { type:villainType, x:W - 104, y:FLOOR, face:-1, flashT:0, blocking:false, state:'idle', spinning:false };
    drawFighter(demo1, animPose([[0,'idle0'],[.5,'idle2'],[1,'idle0']], (elapsed * .9) % 1));
    drawFighter(demo2, animPose([[0,'idle2'],[.5,'idle0'],[1,'idle2']], (elapsed * .9) % 1));
  }
  for (const p of particles) { ctx.globalAlpha = clamp(p.life * 2.4, 0, 1); R(p.x, p.y, p.sz, p.sz, p.c); }
  ctx.globalAlpha = 1;
  ctx.restore();
  if (flashA > 0) { ctx.fillStyle = 'rgba(255,240,200,' + flashA + ')'; ctx.fillRect(0, 0, W, H); }
  if (fight && state !== 'menu') drawHud();
}
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  let dt = Math.min(.033, (now - last) / 1000); last = now;
  elapsed += dt;
  shake = Math.max(0, shake - dt * 12);
  flashA = Math.max(0, flashA - dt * 2.4);
  for (const f of snow) { f.y += f.s * 20 * dt; if (f.y > H) { f.y = -3; f.x = Math.random() * W; } }
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 220 * dt; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
  if (hitstop > 0) { hitstop -= dt; drawScene(); return; }
  if (state === 'fight' && fight) updateFight(dt);
  drawScene();
}
requestAnimationFrame(loop);
window.__game = { sprites: SPRITES, get fight() { return fight; }, get state() { return state; }, startFight, pressAttack, trySpecial, POSES, ATTACKS, CHARS, HEADS };
