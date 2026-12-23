'use strict';
/* PAPAI NOEL vs O VERDE / KRAMPUS — jogo de luta pixel art.
   Sprites originais desenhados por código numa grade de pixels,
   com muitos quadros por ação (windup/extensão/recuperação). */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;
const W = canvas.width, H = canvas.height;
const FLOOR = H - 58;
const $ = id => document.getElementById(id);
const menuEl = $('menu'), overEl = $('gameover'), fcEl = $('fightControls'), specialBtn = $('specialBtn');

let villainType = 'verde';
let state = 'menu';           // menu | fight | over
let elapsed = 0, shake = 0, hitstop = 0, flashA = 0;

/* ---------------- áudio ---------------- */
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
  } catch (e) { /* sem áudio */ }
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
$('muteBtn').addEventListener('click', () => { muted = !muted; $('muteBtn').textContent = muted ? '🔇' : '🔔'; });

/* ---------------- util ---------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
let particles = [], snow = [], stars = [];
for (let i = 0; i < 150; i++) snow.push({ x: Math.random() * W, y: Math.random() * H, s: .5 + Math.random() * 1.2, ph: Math.random() * 6.28 });
for (let i = 0; i < 90; i++) stars.push({ x: Math.random() * W, y: Math.random() * 240, tw: Math.random() * 6.28 });
function burst(x, y, colors, n, spd) {
  for (let i = 0; i < (n || 14); i++) {
    const a = Math.random() * 6.28, s = 40 + Math.random() * (spd || 190);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: .35 + Math.random() * .4, c: colors[i % colors.length], sz: 3 + (Math.random() * 3 | 0) });
  }
}

/* =====================================================================
   SPRITES — poses originais em "esqueleto" pixelado.
   Origem nos pés, +x = direção encarada, y negativo = pra cima.
   A animação interpola entre quadros-chave de cada ação.
   ===================================================================== */
function P(o) {
  const base = { hip: [0, -86], chest: [2, -126], head: [6, -150],
    shF: [10, -122], elF: [26, -104], haF: [38, -116],
    shB: [-8, -122], elB: [-24, -104], haB: [-14, -92],
    knF: [16, -46], ftF: [26, 0], knB: [-14, -46], ftB: [-28, 0], lean: 0, dy: 0 };
  for (const k in o) base[k] = o[k];
  return base;
}
const POSES = {
  idle0: P({}),
  idle1: P({ dy: -3, chest: [3, -129], head: [7, -153], haF: [40, -120], haB: [-12, -96], elF: [27, -107] }),
  idle2: P({ dy: -5, chest: [4, -131], head: [8, -155], haF: [41, -123], haB: [-10, -99], knF: [17, -48], knB: [-15, -48] }),
  idle3: P({ dy: -2, chest: [3, -128], head: [7, -152], haF: [39, -118], haB: [-13, -94] }),
  walk0: P({ knF: [24, -52], ftF: [38, -6], knB: [-10, -42], ftB: [-24, 0], haF: [34, -110], haB: [-18, -98] }),
  walk1: P({ dy: -3, knF: [18, -44], ftF: [30, 0], knB: [-18, -50], ftB: [-34, -8], haF: [40, -118], haB: [-10, -90] }),
  walk2: P({ knF: [6, -48], ftF: [10, -2], knB: [-6, -48], ftB: [-14, -12], haF: [36, -112], haB: [-16, -96] }),
  walk3: P({ knB: [10, -52], ftB: [22, -6], knF: [-8, -42], ftF: [-20, 0], haF: [32, -108], haB: [-20, -100] }),
  walk4: P({ dy: -3, knB: [14, -44], ftB: [26, 0], knF: [-14, -50], ftF: [-30, -8], haF: [42, -120], haB: [-8, -88] }),
  walk5: P({ knB: [2, -48], ftB: [4, -2], knF: [-4, -48], ftF: [-10, -12], haF: [37, -114], haB: [-15, -95] }),
  jumpUp: P({ dy: -4, hip: [0, -92], chest: [4, -134], head: [8, -158], knF: [26, -58], ftF: [16, -26], knB: [-8, -56], ftB: [-26, -34], haF: [42, -140], haB: [-26, -128], elF: [28, -126], elB: [-24, -116] }),
  jumpTop: P({ hip: [0, -90], chest: [5, -132], head: [9, -156], knF: [30, -62], ftF: [34, -30], knB: [-16, -58], ftB: [-34, -26], haF: [46, -132], haB: [-30, -118] }),
  jumpFall: P({ hip: [0, -88], chest: [6, -130], head: [10, -154], knF: [22, -50], ftF: [30, -14], knB: [-18, -52], ftB: [-36, -20], haF: [44, -124], haB: [-28, -106] }),
  land: P({ dy: 8, hip: [0, -70], chest: [6, -108], head: [10, -132], knF: [30, -34], ftF: [34, 0], knB: [-22, -34], ftB: [-34, 0], haF: [40, -98], haB: [-24, -84] }),
  crouch: P({ dy: 10, hip: [-2, -52], chest: [8, -88], head: [14, -112], knF: [34, -30], ftF: [36, 0], knB: [-24, -26], ftB: [-32, 0], haF: [42, -86], haB: [-6, -72], elF: [28, -76], elB: [-14, -70] }),
  block: P({ chest: [-2, -126], head: [0, -150], haF: [30, -128], elF: [22, -106], haB: [24, -104], elB: [8, -96], knF: [20, -46], ftF: [28, 0], knB: [-16, -46], ftB: [-32, 0] }),
  crouchBlock: P({ dy: 10, hip: [-4, -52], chest: [4, -88], head: [10, -112], knF: [34, -30], ftF: [36, 0], knB: [-24, -26], ftB: [-32, 0], haF: [36, -96], elF: [26, -78], haB: [30, -74], elB: [12, -66] }),
  jabWind: P({ chest: [-2, -126], head: [2, -150], haF: [24, -120], elF: [12, -104], haB: [-18, -96] }),
  jabHit: P({ chest: [10, -128], head: [14, -152], shF: [18, -126], elF: [48, -128], haF: [80, -130], haB: [-20, -94], knF: [22, -46], ftF: [34, 0] }),
  jabRec: P({ chest: [6, -127], head: [10, -151], elF: [36, -118], haF: [58, -124] }),
  strWind: P({ chest: [-8, -124], head: [-4, -148], shF: [0, -120], elF: [-16, -102], haF: [-30, -118], haB: [30, -112], elB: [22, -98], knF: [12, -46], ftF: [20, 0], knB: [-18, -46], ftB: [-36, 0] }),
  strHit: P({ chest: [16, -130], head: [20, -154], shF: [24, -130], elF: [58, -134], haF: [94, -138], haB: [-28, -90], elB: [-18, -104], knF: [28, -44], ftF: [44, 0], knB: [-20, -48], ftB: [-44, -4] }),
  strRec: P({ chest: [10, -128], head: [14, -152], elF: [44, -122], haF: [68, -128], haB: [-18, -94] }),
  lkWind: P({ knF: [26, -64], ftF: [18, -34], haF: [30, -112], haB: [-22, -100], chest: [0, -126] }),
  lkHit: P({ chest: [-4, -128], head: [0, -152], knF: [52, -74], ftF: [86, -70], knB: [-10, -46], ftB: [-24, 0], haF: [24, -108], haB: [-30, -116], elB: [-24, -102] }),
  lkRec: P({ knF: [34, -58], ftF: [48, -36], chest: [0, -127] }),
  hkWind: P({ chest: [-10, -124], head: [-6, -148], knF: [8, -60], ftF: [-6, -30], haF: [-24, -112], haB: [26, -118], knB: [-12, -46], ftB: [-26, 0] }),
  hkHit: P({ chest: [-14, -130], head: [-10, -154], knF: [56, -96], ftF: [96, -104], knB: [-8, -46], ftB: [-20, 0], haF: [-34, -120], haB: [18, -104], elF: [-22, -108] }),
  hkRec: P({ chest: [-6, -128], knF: [40, -76], ftF: [58, -58], haF: [16, -110], haB: [-20, -100] }),
  crPunchWind: P({ dy: 10, hip: [-2, -52], chest: [4, -88], head: [10, -112], knF: [34, -30], ftF: [36, 0], knB: [-24, -26], ftB: [-32, 0], haF: [30, -84], elF: [20, -72] }),
  crPunchHit: P({ dy: 10, hip: [2, -52], chest: [14, -90], head: [20, -114], knF: [36, -30], ftF: [40, 0], knB: [-24, -26], ftB: [-34, 0], shF: [20, -92], elF: [50, -94], haF: [82, -96], haB: [-12, -70] }),
  crKickWind: P({ dy: 12, hip: [-4, -50], chest: [2, -86], head: [8, -110], knF: [30, -28], ftF: [30, 0], knB: [-22, -26], ftB: [-30, 0], haF: [34, -82], haB: [-14, -70] }),
  crKickHit: P({ dy: 14, hip: [-8, -46], chest: [-2, -84], head: [4, -108], knF: [54, -26], ftF: [92, -16], knB: [-26, -24], ftB: [-38, 0], haF: [20, -78], haB: [-30, -88] }),
  airPunch: P({ chest: [10, -130], head: [14, -154], shF: [18, -128], elF: [50, -124], haF: [82, -118], knF: [28, -60], ftF: [20, -28], knB: [-14, -56], ftB: [-32, -30], haB: [-26, -112] }),
  airKick: P({ chest: [-2, -130], head: [2, -154], knF: [54, -82], ftF: [92, -88], knB: [-16, -56], ftB: [-34, -28], haF: [26, -112], haB: [-30, -122] }),
  projCharge: P({ chest: [-6, -124], head: [-2, -148], haF: [-26, -104], elF: [-14, -96], haB: [34, -118], elB: [26, -102], knF: [14, -46], ftF: [24, 0], knB: [-18, -46], ftB: [-38, 0] }),
  projThrow: P({ chest: [14, -130], head: [18, -154], shF: [22, -128], elF: [54, -130], haF: [88, -132], haB: [-26, -96], knF: [26, -44], ftF: [40, 0], knB: [-20, -48], ftB: [-42, -2] }),
  projRec: P({ chest: [8, -128], head: [12, -152], elF: [40, -120], haF: [62, -126] }),
  hurtL: P({ chest: [-8, -124], head: [-8, -146], haF: [20, -100], elF: [16, -92], haB: [-28, -104], knF: [12, -46], ftF: [18, 0], knB: [-18, -46], ftB: [-36, 0] }),
  hurtH: P({ chest: [-16, -120], head: [-18, -140], haF: [8, -92], elF: [2, -84], haB: [-36, -112], elB: [-28, -96], knF: [8, -44], ftF: [10, -2], knB: [-22, -48], ftB: [-44, -6] }),
  launched: P({ hip: [0, -80], chest: [-18, -104], head: [-30, -118], haF: [16, -140], elF: [4, -124], haB: [-44, -84], knF: [30, -52], ftF: [44, -70], knB: [-6, -40], ftB: [-30, -18] }),
  koDown: P({ hip: [-30, -16], chest: [-64, -20], head: [-92, -22], haF: [-70, -44], elF: [-56, -32], haB: [-84, -6], knF: [6, -30], ftF: [34, -8], knB: [-2, -12], ftB: [26, 0] }),
  getup: P({ dy: 12, hip: [-6, -44], chest: [2, -78], head: [8, -102], knF: [32, -26], ftF: [34, 0], knB: [-20, -22], ftB: [-28, 0], haF: [36, -60], haB: [-10, -54] }),
  win0: P({ dy: -2, haF: [30, -168], elF: [24, -144], haB: [-16, -94], chest: [2, -128], head: [6, -154] }),
  win1: P({ dy: -8, haF: [34, -176], elF: [26, -150], haB: [-20, -100], knF: [18, -50], ftF: [28, -6], chest: [3, -132], head: [7, -158] }),
  specPose: P({ dy: -6, chest: [0, -132], head: [4, -158], haF: [44, -166], elF: [30, -146], haB: [-40, -160], elB: [-28, -140], knF: [22, -50], ftF: [34, 0], knB: [-20, -50], ftB: [-38, 0] })
};
function lerpPose(a, b, t) {
  const o = { lean: lerp(a.lean || 0, b.lean || 0, t), dy: lerp(a.dy || 0, b.dy || 0, t) };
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

/* ---------------- paletas / identidade ---------------- */
const CHARS = {
  santa:   { name: 'PAPAI NOEL', skin: '#f2b98a', suit: '#d92b3a', suitD: '#9e1626', trim: '#ffffff',
             pants: '#c22433', boot: '#3a2418', glove: '#ffffff', belt: '#2b1c12', buckle: '#ffd166',
             hair: '#ffffff', accent: '#ffd166' },
  verde:   { name: 'O VERDE', skin: '#7ec850', suit: '#4d9b2f', suitD: '#2f6b1c', trim: '#b8e986',
             pants: '#3c7d24', boot: '#4a2f16', glove: '#8fd95e', belt: '#5a3a1a', buckle: '#c9a227',
             hair: '#a8e063', accent: '#d8ff7a' },
  krampus: { name: 'KRAMPUS', skin: '#8a5a3b', suit: '#4a2c20', suitD: '#2c1a12', trim: '#c9b8a3',
             pants: '#38221a', boot: '#1c100a', glove: '#6e452a', belt: '#191008', buckle: '#ffd166',
             hair: '#241610', accent: '#ff5d5d' }
};
const PX = 5; // tamanho do "pixel" do sprite
function pxRect(x, y, w, h, c) {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x / PX) * PX, Math.round(y / PX) * PX, Math.max(PX, Math.round(w / PX) * PX), Math.max(PX, Math.round(h / PX) * PX));
}
/* membro grosso pixelado entre dois pontos (com contorno) */
function limb(a, b, thick, color, outline) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.round(d / (PX * .8)));
  for (let i = 0; i <= steps; i++) {
    const x = lerp(a[0], b[0], i / steps), y = lerp(a[1], b[1], i / steps);
    pxRect(x - thick / 2 - 2, y - thick / 2 - 2, thick + 4, thick + 4, outline);
  }
  for (let i = 0; i <= steps; i++) {
    const x = lerp(a[0], b[0], i / steps), y = lerp(a[1], b[1], i / steps);
    pxRect(x - thick / 2, y - thick / 2, thick, thick, color);
  }
}
function pxCircle(cx, cy, r, c) {
  for (let y = -r; y <= r; y += PX) for (let x = -r; x <= r; x += PX)
    if (x * x + y * y <= r * r) pxRect(cx + x - PX / 2, cy + y - PX / 2, PX, PX, c);
}
/* Desenha o lutador a partir da pose. f: lutador; pose já em coords locais. */
function drawFighter(f, pose) {
  const ch = CHARS[f.type];
  const flash = f.flashT > 0;
  const C = k => flash ? '#ffffff' : ch[k];
  ctx.save();
  ctx.translate(Math.round(f.x), Math.round(f.y + (pose.dy || 0)));
  ctx.scale(f.face, 1);
  if (f.spinning) { // chute giratório: corpo gira como helicóptero
    ctx.translate(0, -86); ctx.rotate(f.spinAngle); ctx.translate(0, 86);
  }
  const J = k => pose[k];
  const hip = J('hip'), chest = J('chest'), head = J('head');
  /* sombra já desenhada fora; saco nas costas do Noel / saco roubado do Verde */
  if (f.type !== 'krampus') {
    const sx = chest[0] - 30, sy = chest[1] + 6;
    pxCircle(sx, sy + 22, 24, flash ? '#fff' : (f.type === 'santa' ? '#7a4a21' : '#6e452a'));
    pxCircle(sx - 6, sy + 14, 16, flash ? '#fff' : (f.type === 'santa' ? '#96602e' : '#855631'));
    pxRect(sx - 4, sy - 12, 12, 12, flash ? '#fff' : '#5a3a1a');
    pxRect(sx - 14, sy + 2, 10, 10, flash ? '#fff' : '#ffd166'); // presente espiando
    pxRect(sx + 4, sy - 2, 9, 9, flash ? '#fff' : '#5dc9ff');
  } else { // correntes do Krampus
    for (let i = 0; i < 7; i++) pxRect(chest[0] - 26 + i * 4, chest[1] + 10 + Math.sin(i * 1.4) * 5, 6, 6, flash ? '#fff' : '#9aa3ad');
    pxCircle(chest[0] - 30, chest[1] + 34, 8, flash ? '#fff' : '#ffd166'); // sino
  }
  /* perna de trás, braço de trás */
  limb(hip, J('knB'), 17, C('pants'), '#160d08'); limb(J('knB'), J('ftB'), 14, C('pants'), '#160d08');
  pxRect(J('ftB')[0] - 6, J('ftB')[1] - 9, 26, 10, C('boot'));
  limb(J('shB'), J('elB'), 15, C('suitD'), '#160d08'); limb(J('elB'), J('haB'), 13, C('suitD'), '#160d08');
  pxCircle(J('haB')[0], J('haB')[1], 10, C('glove'));
  /* tronco: barriga pixelada em camadas */
  limb(hip, chest, 40, C('suit'), '#160d08');
  pxCircle((hip[0] + chest[0]) / 2 + 4, (hip[1] + chest[1]) / 2 + 8, 24, C('suit'));
  pxRect(hip[0] - 20, hip[1] - 14, 42, 11, C('belt'));                    // cinto
  pxRect(hip[0] + 2, hip[1] - 13, 13, 9, C('buckle'));                   // fivela
  pxRect(chest[0] - 4, chest[1] - 8, 10, 42, C('trim'));                 // faixa central
  if (f.type === 'verde') for (let i = 0; i < 8; i++)                   // pelos espetados
    pxRect(hip[0] - 22 + (i % 4) * 12, hip[1] - 34 + (i / 4 | 0) * 22, 5, 12, C('trim'));
  /* perna da frente, braço da frente */
  limb(hip, J('knF'), 18, C('pants'), '#160d08'); limb(J('knF'), J('ftF'), 15, C('pants'), '#160d08');
  pxRect(J('ftF')[0] - 6, J('ftF')[1] - 9, 27, 10, C('boot'));
  pxRect(J('ftF')[0] - 6, J('ftF')[1] - 13, 27, 5, C('trim'));
  limb(J('shF'), J('elF'), 16, C('suit'), '#160d08'); limb(J('elF'), J('haF'), 14, C('suit'), '#160d08');
  pxCircle(J('haF')[0], J('haF')[1], 11, C('glove'));
  /* cabeça */
  pxCircle(head[0], head[1], 19, '#160d08');
  pxCircle(head[0], head[1], 16, C('skin'));
  if (f.type === 'santa') {
    /* barba branca grande */
    pxCircle(head[0] + 8, head[1] + 14, 15, C('hair'));
    pxCircle(head[0] + 2, head[1] + 24, 13, C('hair'));
    pxCircle(head[0] + 12, head[1] + 26, 10, C('hair'));
    pxRect(head[0] + 12, head[1] + 6, 9, 6, flash ? '#fff' : '#e88a7a'); // nariz
    pxRect(head[0] + 6, head[1] - 6, 6, 6, '#160d08');                   // olho
    pxRect(head[0] + 4, head[1] - 12, 12, 5, C('hair'));                 // sobrancelha
    /* gorro caído */
    pxRect(head[0] - 18, head[1] - 24, 38, 11, C('trim'));
    pxRect(head[0] - 14, head[1] - 38, 30, 16, C('suit'));
    pxRect(head[0] - 26, head[1] - 44, 20, 13, C('suit'));
    pxCircle(head[0] - 30, head[1] - 34, 8, C('trim'));                   // pompom
  } else if (f.type === 'verde') {
    /* focinho, sorriso malvado, gorro roubado torto */
    pxCircle(head[0] + 12, head[1] + 8, 10, C('skin'));
    pxRect(head[0] + 16, head[1] + 2, 8, 5, flash ? '#fff' : '#3c7d24'); // nariz
    for (let i = 0; i < 4; i++) pxRect(head[0] + 4 + i * 6, head[1] + 13 + (i % 2) * 3, 5, 7, '#ffffff'); // dentes
    pxRect(head[0] + 4, head[1] - 8, 7, 7, flash ? '#fff' : '#ffe14d');  // olho amarelo
    pxRect(head[0] + 7, head[1] - 5, 3, 3, '#160d08');
    pxRect(head[0] + 1, head[1] - 15, 15, 5, C('suitD'));                // sobrancelha má
    pxRect(head[0] - 20, head[1] - 6, 10, 22, C('suit'));                 // orelha pontuda
    pxRect(head[0] - 16, head[1] - 26, 34, 10, flash ? '#fff' : '#ffffff');
    pxRect(head[0] - 8, head[1] - 42, 24, 18, flash ? '#fff' : '#d92b3a');
    pxRect(head[0] + 12, head[1] - 50, 16, 12, flash ? '#fff' : '#d92b3a');
    pxCircle(head[0] + 30, head[1] - 40, 7, flash ? '#fff' : '#ffffff');
    for (let i = 0; i < 6; i++) pxRect(head[0] - 18 + i * 6, head[1] + 12 + (i % 3) * 5, 5, 11, C('hair')); // pelos do queixo
  } else { /* krampus */
    pxRect(head[0] + 10, head[1] + 4, 12, 8, C('skin'));                  // focinho
    pxRect(head[0] + 14, head[1] + 12, 7, 14, flash ? '#fff' : '#d92b3a'); // língua
    pxRect(head[0] + 5, head[1] - 8, 7, 7, flash ? '#fff' : '#ff2b2b');  // olho vermelho
    for (let i = 0; i < 3; i++) pxRect(head[0] + 6 + i * 6, head[1] + 11, 4, 8, '#ffffff'); // presas
    /* chifres curvos */
    limb([head[0] - 8, head[1] - 14], [head[0] - 26, head[1] - 34], 9, flash ? '#fff' : '#e8dcc4', '#160d08');
    limb([head[0] - 26, head[1] - 34], [head[0] - 12, head[1] - 48], 7, flash ? '#fff' : '#e8dcc4', '#160d08');
    limb([head[0] + 8, head[1] - 16], [head[0] + 2, head[1] - 40], 8, flash ? '#fff' : '#d8c8a8', '#160d08');
    for (let i = 0; i < 7; i++) pxRect(head[0] - 16 + i * 5, head[1] + 14 + (i % 3) * 5, 5, 12, C('hair')); // barba escura
  }
  /* guarda de defesa */
  if (f.blocking && f.state !== 'hurt') {
    ctx.globalAlpha = .55; pxCircle(34, -104, 34, '#5dc9ff'); ctx.globalAlpha = .9;
    pxCircle(40, -104, 26, '#bfe9ff'); ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/* ---------------- ataques ----------------
   frames: quadros-chave da animação; hit: [início,fim] normalizados;
   box: alcance a partir do centro; cancel: pode cancelar em combo ao acertar */
const ATTACKS = {
  jab:      { dur: .30, dmg: 4,  hit: [.34, .55], box: [34, -148, 58, 34], push: 90,  stun: .24, cancel: true,
              frames: [[0,'idle0'],[.3,'jabWind'],[.45,'jabHit'],[.62,'jabHit'],[.8,'jabRec'],[1,'idle0']] },
  strong:   { dur: .46, dmg: 8,  hit: [.42, .62], box: [36, -156, 66, 38], push: 210, stun: .38, launch: 130,
              frames: [[0,'idle0'],[.34,'strWind'],[.52,'strHit'],[.68,'strHit'],[.85,'strRec'],[1,'idle0']] },
  lkick:    { dur: .36, dmg: 5,  hit: [.4, .6], box: [36, -96, 60, 36], push: 130, stun: .3, cancel: true,
              frames: [[0,'idle0'],[.34,'lkWind'],[.5,'lkHit'],[.66,'lkHit'],[.84,'lkRec'],[1,'idle0']] },
  hkick:    { dur: .54, dmg: 10, hit: [.46, .66], box: [38, -128, 68, 44], push: 280, stun: .46, launch: 260,
              frames: [[0,'idle0'],[.38,'hkWind'],[.56,'hkHit'],[.72,'hkHit'],[.88,'hkRec'],[1,'idle0']] },
  crPunch:  { dur: .32, dmg: 4,  hit: [.36, .56], box: [34, -116, 56, 32], push: 90, stun: .24, cancel: true, crouch: true,
              frames: [[0,'crouch'],[.3,'crPunchWind'],[.46,'crPunchHit'],[.64,'crPunchHit'],[.82,'crPunchWind'],[1,'crouch']] },
  crKick:   { dur: .42, dmg: 6,  hit: [.42, .62], box: [38, -44, 64, 30], push: 170, stun: .36, knockdown: true, crouch: true,
              frames: [[0,'crouch'],[.36,'crKickWind'],[.52,'crKickHit'],[.7,'crKickHit'],[.88,'crKickWind'],[1,'crouch']] },
  airPunch: { dur: .34, dmg: 5,  hit: [.3, .75], box: [34, -146, 58, 36], push: 120, stun: .3, air: true,
              frames: [[0,'jumpTop'],[.3,'airPunch'],[.7,'airPunch'],[1,'jumpFall']] },
  airKick:  { dur: .4,  dmg: 7,  hit: [.3, .78], box: [36, -118, 64, 40], push: 200, stun: .38, launch: 120, air: true,
              frames: [[0,'jumpTop'],[.3,'airKick'],[.75,'airKick'],[1,'jumpFall']] },
  proj:     { dur: .52, dmg: 7,  hit: null, spawnAt: .48, push: 160, stun: .34,
              frames: [[0,'idle0'],[.36,'projCharge'],[.52,'projThrow'],[.7,'projThrow'],[.88,'projRec'],[1,'idle0']] },
  spin:     { dur: .95, dmg: 4,  hit: [.12, .92], box: [-6, -150, 104, 130], push: 150, stun: .3, multi: 3, move: 300, launch: 200,
              frames: [[0,'idle0'],[.14,'lkHit'],[.5,'lkHit'],[.86,'hkRec'],[1,'idle0']] }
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
  fight = { p: makeFighter('santa', 240, 1, true), e: makeFighter(villainType, W - 240, -1, false),
    phase: 'intro', phaseT: 0, round: 1, timer: 99, projectiles: [], announce: '', announceT: 0,
    winner: null, camX: 0, specFx: null };
  state = 'fight';
  menuEl.classList.add('hidden'); overEl.classList.add('hidden'); fcEl.classList.remove('hidden');
  resetRound(true);
}
function resetRound(first) {
  const f = fight;
  f.p.x = 240; f.e.x = W - 240;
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
  state = 'over'; fcEl.classList.add('hidden');
  $('goTitle').textContent = pWon ? '🏆 PAPAI NOEL VENCE!' : (f.e.type === 'verde' ? '💚 O VERDE VENCEU...' : '👹 KRAMPUS VENCEU...');
  $('goText').textContent = pWon ? 'O Natal está salvo! 🎄' : 'O Natal foi roubado... tenta a revanche!';
  $('finalScore').textContent = f.p.wins + ' × ' + f.e.wins;
  overEl.classList.remove('hidden');
}

/* ---------------- entrada ---------------- */
const keys = {}, vkeys = {};
let inputHist = [];   // histórico p/ comando ↓→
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
    inputHist = [];
    queueAttack(p, key === 'a' ? 'proj' : 'spin'); return;
  }
  if (key === 'proj' || key === 'spin') { queueAttack(p, key); return; }
  const map = !p.grounded ? { a: 'airPunch', s: 'airPunch', z: 'airKick', x: 'airKick' }
    : p.crouching ? { a: 'crPunch', s: 'crPunch', z: 'crKick', x: 'crKick' }
    : { a: 'jab', s: 'strong', z: 'lkick', x: 'hkick' };
  if (map[key]) queueAttack(p, map[key]);
}
function queueAttack(f, name) {
  /* combo: se está no meio de um golpe cancelável que acertou, guarda no buffer */
  if (f.state === 'attack' && f.attack && ATTACKS[f.attack].cancel && f.hasHit) {
    f.buffer = name; f.bufferT = .45; return;
  }
  if (f.state === 'idle' || f.state === 'walk' || f.state === 'crouch' || (!f.grounded && f.state !== 'attack'))
    doAttack(f, name);
  else { f.buffer = name; f.bufferT = .3; }
}
function doAttack(f, name) {
  const atk = ATTACKS[name];
  if (!atk) return;
  if (name === 'proj' && fight.projectiles.some(pr => pr.owner === f)) return; // 1 projétil por vez
  f.state = 'attack'; f.attack = name; f.atkT = 0; f.hasHit = false; f.hitCount = 0;
  f.spinning = name === 'spin'; f.spinAngle = 0;
  if (name === 'spin') sfx.spin(); else if (name !== 'proj') sfx.swing();
  if (!f.grounded && atk.air) f.vy = Math.min(f.vy, 60); // flutua um pouco no golpe aéreo
}
function trySpecial(f) {
  if (state !== 'fight' || fight.phase !== 'fight' || f.meter < 100) return false;
  if (f.state === 'hurt' || f.state === 'down' || f.state === 'ko') return false;
  f.meter = 0; f.state = 'special'; f.specT = 0; f.attack = null; f.spinning = false;
  fight.specFx = { owner: f, t: 0, hitDone: false, x: f.x - f.face * 260 };
  flashA = .55; shake = Math.max(shake, 7); sfx.special(); sfx.bell();
  return true;
}
let atkHeld = {};
function checkSpecialCombo() {
  if (atkHeld.a && atkHeld.s && atkHeld.z && atkHeld.x) trySpecial(fight.p);
}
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
  if (k === 'enter') { if (state === 'menu') startFight(); else if (state === 'over') startFight(); }
});
window.addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys[k] = false; if (atkHeld[k] !== undefined) atkHeld[k] = false; });

/* botões de toque */
fcEl.querySelectorAll('button').forEach(btn => {
  const k = btn.dataset.fc;
  const down = e => {
    e.preventDefault();
    if (k === 'down') noteDir('down');
    if (k === 'right') noteDir('right');
    if (k === 'left') noteDir('left');
    vkeys[k] = true;
    if (['a','s','z','x','proj','spin'].includes(k)) pressAttack(k);
    if (k === 'special') trySpecial(fight.p);
  };
  const up = e => { e.preventDefault(); vkeys[k] = false; };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up); btn.addEventListener('pointerleave', up); btn.addEventListener('pointercancel', up);
});
document.querySelectorAll('.villain').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.villain').forEach(x => x.classList.remove('selected'));
  b.classList.add('selected'); villainType = b.dataset.villain;
  $('vsName').textContent = villainType === 'verde' ? 'O VERDE' : 'KRAMPUS';
}));
$('fightBtn').addEventListener('click', startFight);
$('againBtn').addEventListener('click', startFight);
$('menuBtn').addEventListener('click', () => {
  state = 'menu'; overEl.classList.add('hidden'); fcEl.classList.add('hidden'); menuEl.classList.remove('hidden');
});

/* ---------------- combate ---------------- */
function hurtBox(f) {
  const h = f.crouching || f.state === 'down' || f.state === 'ko' ? 96 : 158;
  return { x: f.x - 30, y: f.y - h, w: 60, h };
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
  const hitX = def.x - att.face * 26, hitY = def.y - (def.crouching ? 74 : 122);
  att.meter = clamp(att.meter + (blocking ? 4 : 9), 0, 100);
  def.meter = clamp(def.meter + (blocking ? 6 : 7), 0, 100);
  if (blocking) {
    def.hp = Math.max(0, def.hp - Math.max(1, Math.round(dmg * .12)));
    def.vx = att.face * (opt.push || 140) * .7; def.stun = Math.max(def.stun, .18);
    burst(hitX, hitY, ['#5dc9ff', '#bfe9ff', '#ffffff'], 8, 130); sfx.block();
    return 'block';
  }
  def.hp = Math.max(0, def.hp - dmg);
  def.flashT = .12;
  att.combo++; att.comboT = 1.1;
  const airborne = !def.grounded;
  if (opt.knockdown || def.hp <= 0) {
    def.state = def.hp <= 0 ? 'ko' : 'down'; def.downT = 0;
    def.vy = -330; def.vx = att.face * 300; def.grounded = false;
  } else if (opt.launch || airborne) {
    def.state = 'hurt'; def.stun = Math.max(def.stun, opt.stun || .34);
    def.vy = -(opt.launch || 190); def.vx = att.face * (opt.push || 160); def.grounded = false;
  } else {
    def.state = 'hurt'; def.stun = Math.max(def.stun, opt.stun || .3);
    def.vx = att.face * (opt.push || 140);
  }
  def.attack = null; def.spinning = false; def.buffer = null;
  burst(hitX, hitY, ['#ffd166', '#ffffff', '#ff5d5d', '#7dff8a'], dmg >= 8 ? 22 : 13, dmg >= 8 ? 260 : 180);
  sfx.hit(dmg >= 8);
  hitstop = Math.max(hitstop, dmg >= 8 ? .07 : .04);
  shake = Math.max(shake, dmg >= 8 ? 6 : 3);
  return 'hit';
}

function aiControl(e, p, dt) {
  const ctrl = { left: false, right: false, jump: false, down: false, block: false };
  if (fight.phase !== 'fight' || e.state === 'hurt' || e.state === 'down' || e.state === 'ko') return ctrl;
  const dist = p.x - e.x, adist = Math.abs(dist), toward = dist > 0 ? 'right' : 'left', away = dist > 0 ? 'left' : 'right';
  const agg = 1 + fight.p.wins * .35 + (fight.round - 1) * .15; // fica mais bravo
  e.aiT -= dt;
  /* defesa reativa */
  const pAtk = p.state === 'attack' && ATTACKS[p.attack] && p.atkT / ATTACKS[p.attack].dur < .5;
  const projNear = fight.projectiles.some(pr => pr.owner === p && Math.abs(pr.x - e.x) < 190);
  if ((pAtk && adist < 190 || projNear) && Math.random() < .055 * agg) e.aiPlan = { act: 'block', t: .4 };
  if (e.aiPlan) {
    e.aiPlan.t -= dt;
    if (e.aiPlan.act === 'block') ctrl.block = true;
    if (e.aiPlan.act === 'retreat') ctrl[away] = true;
    if (e.aiPlan.t <= 0) e.aiPlan = null;
    return ctrl;
  }
  if (e.meter >= 100 && adist < 560 && Math.random() < .012 * agg) { trySpecial(e); return ctrl; }
  if (e.state === 'attack' || e.state === 'special') return ctrl;
  if (adist > 330) {
    ctrl[toward] = true;
    if (Math.random() < .006 * agg) queueAttack(e, 'proj');
    else if (Math.random() < .004) ctrl.jump = true;
  } else if (adist > 150) {
    ctrl[toward] = true;
    const r = Math.random();
    if (r < .008 * agg) queueAttack(e, 'spin');
    else if (r < .014 * agg) { ctrl.jump = true; setTimeout(() => { if (fight && e.state !== 'hurt') queueAttack(e, Math.random() < .5 ? 'airKick' : 'airPunch'); }, 260); }
    else if (r < .02 * agg) queueAttack(e, 'proj');
  } else {
    const r = Math.random();
    if (r < .035 * agg) queueAttack(e, ['jab','jab','lkick','strong','hkick'][Math.random() * 5 | 0]);
    else if (r < .045 * agg) { ctrl.down = true; queueAttack(e, Math.random() < .6 ? 'crKick' : 'crPunch'); }
    else if (r < .055) e.aiPlan = { act: 'retreat', t: .35 };
    else if (r < .065 * agg) e.aiPlan = { act: 'block', t: .35 };
    else ctrl[toward] = Math.random() < .7;
  }
  if (e.hp < 30 && Math.random() < .01 * agg) ctrl[toward] = true; // desespero final
  return ctrl;
}

function playerControl() {
  return {
    left: !!(keys['arrowleft'] || vkeys.left), right: !!(keys['arrowright'] || vkeys.right),
    jump: !!(keys['arrowup'] || vkeys.jump), down: !!(keys['arrowdown'] || vkeys.down),
    block: !!vkeys.block
  };
}

function updateFighter(f, foe, ctrl, dt) {
  f.animT += dt; f.flashT = Math.max(0, f.flashT - dt);
  f.comboT -= dt; if (f.comboT <= 0) f.combo = 0;
  f.bufferT -= dt; if (f.bufferT <= 0) f.buffer = null;
  const wasGrounded = f.grounded;

  if (f.state === 'ko' || f.state === 'down') {
    f.downT += dt;
    if (!f.grounded) { f.vy += 1900 * dt; f.y += f.vy * dt; f.x += f.vx * dt; f.vx *= .96;
      if (f.y >= FLOOR) { f.y = FLOOR; f.grounded = true; burst(f.x, FLOOR, ['#ffffff','#cfe8ff'], 16, 150); shake = Math.max(shake, 4); } }
    if (f.state === 'down' && f.grounded && f.downT > .85) { f.state = 'getup'; f.t = 0; }
    f.x = clamp(f.x, 56, W - 56);
    return;
  }
  if (f.state === 'getup') { f.t += dt; if (f.t > .34) f.state = 'idle'; return; }
  if (f.state === 'win') return;
  if (f.state === 'special') { f.specT += dt; if (f.specT > 1.15) f.state = 'idle'; return; }

  /* física vertical */
  if (!f.grounded) {
    f.vy += 1900 * dt; f.y += f.vy * dt;
    if (f.y >= FLOOR) {
      f.y = FLOOR; f.grounded = true; f.vy = 0; f.landT = .14;
      if (f.state === 'hurt') { f.state = 'down'; f.downT = 0; burst(f.x, FLOOR, ['#ffffff','#cfe8ff'], 12, 130); }
      else if (f.state === 'attack' && ATTACKS[f.attack] && ATTACKS[f.attack].air) { f.state = 'idle'; f.attack = null; }
    }
  }
  f.landT = Math.max(0, f.landT - dt);

  if (f.state === 'hurt') {
    f.stun -= dt; f.x += f.vx * dt; f.vx *= f.grounded ? .82 : .985;
    if (f.stun <= 0 && f.grounded) f.state = 'idle';
    f.x = clamp(f.x, 56, W - 56);
    return;
  }

  /* encarar o oponente quando livre no chão */
  if (f.grounded && f.state !== 'attack') f.face = foe.x >= f.x ? 1 : -1;

  if (f.state === 'attack') {
    const atk = ATTACKS[f.attack];
    f.atkT += dt;
    if (atk.move) { f.x += f.face * atk.move * dt; f.spinAngle += dt * 19; }
    if (f.attack === 'proj' && !f.hasHit && f.atkT / atk.dur >= atk.spawnAt) {
      f.hasHit = true; sfx.proj();
      fight.projectiles.push({ owner: f, x: f.x + f.face * 74, y: f.y - 128, vx: f.face * 560, t: 0,
        kind: f.type === 'santa' ? 'gift' : f.type === 'verde' ? 'snowball' : 'fire' });
    }
    /* cancelamento de combo */
    if (f.buffer && atk.cancel && f.hasHit && f.atkT / atk.dur > .55) {
      const next = f.buffer; f.buffer = null; doAttack(f, next); return;
    }
    if (f.atkT >= atk.dur) {
      f.state = f.grounded ? 'idle' : 'jump'; f.attack = null; f.spinning = false;
      if (f.buffer) { const next = f.buffer; f.buffer = null; doAttack(f, next); }
    }
    f.x = clamp(f.x, 56, W - 56);
    return;
  }

  /* livre: mover / agachar / pular / defender */
  f.crouching = !!(ctrl.down && f.grounded);
  const backHeld = f.face > 0 ? ctrl.left : ctrl.right;
  f.blocking = !!(f.grounded && (ctrl.block || (backHeld && (foe.state === 'attack' || fight.projectiles.some(pr => pr.owner === foe)))));
  const speed = f.type === 'krampus' ? 252 : 238;
  f.walkDir = 0;
  if (!f.crouching) {
    if (ctrl.left) { f.x -= speed * dt * (f.grounded ? 1 : .82); f.walkDir = -1; }
    if (ctrl.right) { f.x += speed * dt * (f.grounded ? 1 : .82); f.walkDir = 1; }
  }
  if (ctrl.jump && f.grounded && !f.crouching) {
    f.vy = -880; f.grounded = false; f.y -= 2; f.state = 'jump'; sfx.jump();
    burst(f.x, FLOOR, ['#ffffff'], 6, 80);
  } else if (f.grounded) {
    f.state = f.crouching ? 'crouch' : (f.walkDir ? 'walk' : 'idle');
  } else f.state = 'jump';
  if (!wasGrounded && f.grounded && f.buffer) { const n = f.buffer; f.buffer = null; doAttack(f, n); }
  f.x = clamp(f.x, 56, W - 56);
}

function resolveHits() {
  const f = fight;
  for (const [att, def] of [[f.p, f.e], [f.e, f.p]]) {
    if (att.state !== 'attack' || !att.attack) continue;
    const atk = ATTACKS[att.attack];
    if (!atk.box) continue;
    const maxHits = atk.multi || 1;
    if (att.hitCount >= maxHits) continue;
    if (atk.multi && att.atkT < att.hitCount * .3) continue; // giro acerta em intervalos
    if (overlap(attackBox(att), hurtBox(def))) {
      const res = applyHit(att, def, atk.dmg, atk);
      if (res === 'hit' || res === 'block') { att.hasHit = true; att.hitCount++; }
    }
  }
  /* projéteis */
  for (const pr of fight.projectiles) {
    const def = pr.owner === f.p ? f.e : f.p;
    if (!pr.dead && overlap({ x: pr.x - 20, y: pr.y - 20, w: 40, h: 40 }, hurtBox(def))) {
      applyHit(pr.owner, def, 7, { push: 170, stun: .36 });
      pr.dead = true;
      burst(pr.x, pr.y, pr.kind === 'gift' ? ['#ffd166','#ff5d5d','#7dff8a'] : pr.kind === 'snowball' ? ['#b8e986','#ffffff'] : ['#ff9f43','#ff5d5d'], 18, 220);
    }
    /* projétil x projétil se anulam */
    for (const q of fight.projectiles)
      if (q !== pr && !q.dead && Math.abs(q.x - pr.x) < 36 && Math.abs(q.y - pr.y) < 36) { pr.dead = q.dead = true; burst(pr.x, pr.y, ['#ffffff','#ffd166'], 20, 240); }
  }
  fight.projectiles = fight.projectiles.filter(pr => !pr.dead && pr.x > -60 && pr.x < W + 60);
  /* especial: trenó atravessa e acerta */
  const sp = f.specFx;
  if (sp) {
    sp.t += 1 / 60;
    sp.x += sp.owner.face * 780 / 60;
    const def = sp.owner === f.p ? f.e : f.p;
    if (!sp.hitDone && Math.abs(sp.x - def.x) < 86 && def.state !== 'ko') {
      sp.hitDone = true;
      applyHit(sp.owner, def, SPECIAL_DMG, { push: 420, stun: .6, launch: 420, knockdown: true });
      flashA = Math.max(flashA, .35); shake = Math.max(shake, 10);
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
  f.announceT = 2.2; sfx.ko(); shake = Math.max(shake, 9);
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
    /* corpos não se atravessam */
    const minD = 62, d = f.e.x - f.p.x;
    if (Math.abs(d) < minD && f.p.grounded && f.e.grounded && f.p.state !== 'down' && f.e.state !== 'down') {
      const push = (minD - Math.abs(d)) / 2 * Math.sign(d || 1);
      f.p.x = clamp(f.p.x - push, 56, W - 56); f.e.x = clamp(f.e.x + push, 56, W - 56);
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
  specialBtn.classList.toggle('hidden', !(f.p.meter >= 100 && f.phase === 'fight'));
  f.camX = clamp(((f.p.x + f.e.x) / 2 - W / 2) * .12, -34, 34);
}

/* ---------------- cenário pixel art ---------------- */
let bgCanvas = null;
function makePixelBg() {
  const s = 4, c = document.createElement('canvas');
  c.width = W / s; c.height = H / s;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, c.height);
  sky.addColorStop(0, '#0a1440'); sky.addColorStop(.55, '#1b2f6e'); sky.addColorStop(1, '#3a4a8a');
  g.fillStyle = sky; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#f7ead0'; g.beginPath(); g.arc(205, 26, 15, 0, 6.29); g.fill();      // lua
  g.fillStyle = '#e8d9b8'; g.beginPath(); g.arc(200, 22, 4, 0, 6.29); g.arc(211, 31, 3, 0, 6.29); g.fill();
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 70; i++) g.fillRect(Math.random() * c.width, Math.random() * 62, 1, 1);
  g.fillStyle = '#24356e';                                                            // montanhas
  g.beginPath(); g.moveTo(0, 96);
  [[30,58],[58,88],[92,48],[128,86],[162,60],[198,92],[240,66]].forEach(p => g.lineTo(p[0], p[1]));
  g.lineTo(240, 110); g.lineTo(0, 110); g.fill();
  g.fillStyle = '#dfeaff';
  [[92,48],[30,58],[162,60]].forEach(p => { g.beginPath(); g.moveTo(p[0]-7,p[1]+9); g.lineTo(p[0],p[1]); g.lineTo(p[0]+7,p[1]+9); g.fill(); });
  /* vila */
  const houses = [[6,66,34,44,'#4a2f4f'],[46,74,28,36,'#374a3a'],[80,60,38,50,'#503a2e'],[124,72,30,38,'#2f4460'],[160,64,36,46,'#46315e'],[202,76,32,34,'#3b2f5e']];
  const lightCols = ['#ff5d5d','#ffd166','#5dff8f','#5dc9ff','#ff8ff5'];
  for (const [x, y, w, h, col] of houses) {
    g.fillStyle = col; g.fillRect(x, y, w, h);
    g.fillStyle = '#20142e'; g.beginPath(); g.moveTo(x - 3, y + 2); g.lineTo(x + w / 2, y - 13); g.lineTo(x + w + 3, y + 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(x - 3, y + 2); g.lineTo(x + w / 2, y - 13); g.lineTo(x + w + 3, y + 2); g.lineTo(x + w, y + 4); g.lineTo(x + w / 2, y - 9); g.lineTo(x, y + 4); g.fill();
    g.fillStyle = '#5a4632'; g.fillRect(x + w - 9, y - 16, 5, 10);                    // chaminé
    g.fillStyle = 'rgba(255,255,255,.75)';
    g.fillRect(x + w - 8, y - 21, 3, 3); g.fillRect(x + w - 6, y - 26, 4, 4);
    for (let r = 0; r < 2; r++) for (let cc = 0; cc < 2; cc++) {
      g.fillStyle = (r + cc) % 2 ? '#ffd782' : '#ffb84d';
      g.fillRect(x + 5 + cc * (w - 15), y + 8 + r * 16, 7, 9);
      g.fillStyle = '#20142e'; g.fillRect(x + 8 + cc * (w - 15), y + 8 + r * 16, 1, 9);
    }
    for (let i = 0; i <= 8; i++) { g.fillStyle = lightCols[i % 5]; g.fillRect(x + i * w / 8, y + 3 + Math.sin(i / 8 * Math.PI) * 2, 2, 2); }
  }
  /* pinheiros */
  for (const [x, sc] of [[38,1],[118,.8],[196,1.1],[228,.75]]) {
    g.fillStyle = '#4a2f16'; g.fillRect(x + 5 * sc, 104, 4 * sc, 8);
    for (let i = 0; i < 3; i++) {
      g.fillStyle = i % 2 ? '#1d5c33' : '#256b3c';
      const w = (22 - i * 5) * sc, y = 104 - i * 13 * sc;
      g.beginPath(); g.moveTo(x + 7 * sc - w / 2, y); g.lineTo(x + 7 * sc, y - 16 * sc); g.lineTo(x + 7 * sc + w / 2, y); g.fill();
    }
    for (let i = 0; i < 7; i++) { g.fillStyle = lightCols[i % 5]; g.fillRect(x + 2 + (i * 37 % 12), 78 + i * 4, 2, 2); }
    g.fillStyle = '#ffd166'; g.fillRect(x + 6, 62, 3, 3);
  }
  /* chão de neve / ringue */
  g.fillStyle = '#eaf3ff'; g.fillRect(0, 110, c.width, c.height - 110);
  g.fillStyle = '#c9ddf7'; g.fillRect(0, 110, c.width, 3);
  g.fillStyle = 'rgba(160,190,235,.55)';
  for (let i = 0; i < 26; i++) g.fillRect((i * 53) % c.width, 116 + (i * 29) % 16, 9, 2);
  g.fillStyle = '#b31b2e'; g.fillRect(0, 124, c.width, 2);                            // linha do ringue
  bgCanvas = c;
}
makePixelBg();

/* ---------------- pose atual do lutador ---------------- */
function currentPose(f) {
  const t = f.animT;
  switch (f.state) {
    case 'attack': {
      const atk = ATTACKS[f.attack];
      return animPose(atk.frames, clamp(f.atkT / atk.dur, 0, 1));
    }
    case 'special': return animPose([[0,'idle0'],[.25,'specPose'],[.8,'specPose'],[1,'idle0']], clamp(f.specT / 1.15, 0, 1));
    case 'hurt': return POSES[f.grounded ? (f.stun > .3 ? 'hurtH' : 'hurtL') : 'launched'];
    case 'down': case 'ko': return f.grounded ? POSES.koDown : POSES.launched;
    case 'getup': return animPose([[0,'koDown'],[.55,'getup'],[1,'idle0']], clamp(f.t / .34, 0, 1));
    case 'win': return animPose([[0,'win0'],[.5,'win1'],[1,'win0']], (t * 1.6) % 1);
    case 'jump': return POSES[f.vy < -260 ? 'jumpUp' : f.vy > 260 ? 'jumpFall' : 'jumpTop'];
    case 'crouch': return POSES[f.blocking ? 'crouchBlock' : 'crouch'];
    case 'walk': {
      const idx = Math.floor(t * 9) % 6;
      return POSES['walk' + (f.walkDir === f.face ? idx : 5 - idx)];
    }
    default:
      if (f.landT > 0) return POSES.land;
      if (f.blocking) return POSES.block;
      return animPose([[0,'idle0'],[.25,'idle1'],[.5,'idle2'],[.75,'idle3'],[1,'idle0']], (t * .9) % 1);
  }
}

/* ---------------- desenho ---------------- */
function pixelText(text, x, y, size, fill, align) {
  ctx.font = '900 ' + size + 'px "Courier New", monospace';
  ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#160d08'; ctx.fillText(text, x + 4, y + 4);
  ctx.fillStyle = fill; ctx.fillText(text, x, y);
}
function drawProjectile(pr) {
  ctx.save(); ctx.translate(pr.x, pr.y);
  const glow = pr.kind === 'gift' ? '#ffd166' : pr.kind === 'snowball' ? '#b8e986' : '#ff9f43';
  ctx.globalAlpha = .35; pxCircle(0, 0, 26, glow); ctx.globalAlpha = 1;
  if (pr.kind === 'gift') {
    pxRect(-15, -13, 30, 27, '#d92b3a'); pxRect(-3, -13, 7, 27, '#ffd166'); pxRect(-15, -3, 30, 7, '#ffd166');
    pxRect(-10, -21, 8, 9, '#ffd166'); pxRect(3, -21, 8, 9, '#ffd166');
  } else if (pr.kind === 'snowball') {
    pxCircle(0, 0, 16, '#eaffea'); pxCircle(-5, -5, 9, '#ffffff');
    pxRect(4, 2, 6, 6, '#7ec850'); pxRect(-11, 6, 5, 5, '#b8e986');
  } else {
    pxCircle(0, 0, 16, '#ff5d2b'); pxCircle(-4, -4, 10, '#ff9f43'); pxCircle(2, 2, 6, '#ffd166');
  }
  /* rastro */
  for (let i = 1; i <= 4; i++) { ctx.globalAlpha = .3 - i * .06; pxCircle(-Math.sign(pr.vx) * i * 17, (i % 2 ? -4 : 4), 11 - i * 2, glow); }
  ctx.restore(); ctx.globalAlpha = 1;
}
function drawSleigh(sp) {
  const dir = sp.owner.face;
  ctx.save(); ctx.translate(sp.x, FLOOR - 118); ctx.scale(dir, 1);
  /* renas pixeladas */
  for (let r = 0; r < 2; r++) {
    const ox = 96 + r * 64, oy = r * 26 - 8, gallop = Math.sin(elapsed * 22 + r * 2) * 9;
    limb([ox - 26, oy], [ox + 22, oy - 4], 17, '#8a5a3b', '#160d08');
    limb([ox + 20, oy - 6], [ox + 42, oy - 26], 13, '#8a5a3b', '#160d08');
    pxCircle(ox + 48, oy - 30, 11, '#96602e');
    pxCircle(ox + 58, oy - 27, 5, r === 0 ? '#ff2b2b' : '#3a2418');   // nariz vermelho da líder
    limb([ox + 42, oy - 38], [ox + 30, oy - 58], 6, '#e8dcc4', '#160d08');
    limb([ox + 30, oy - 50], [ox + 18, oy - 56], 5, '#e8dcc4', '#160d08');
    limb([ox - 18, oy + 8], [ox - 30, oy + 30 + gallop], 9, '#7a4a21', '#160d08');
    limb([ox + 16, oy + 8], [ox + 30, oy + 30 - gallop], 9, '#7a4a21', '#160d08');
    pxRect(ox - 12, oy - 16, 26, 9, '#d92b3a');                        // arreio
    pxCircle(ox, oy - 4, 5, '#ffd166');
  }
  /* trenó */
  pxRect(-86, -6, 118, 20, '#b31b2e'); pxRect(-86, -18, 20, 16, '#d92b3a');
  pxRect(-92, 16, 140, 7, '#ffd166'); pxRect(38, 8, 26, 12, '#ffd166');
  pxRect(-70, -34, 34, 28, '#7a4a21');                                 // saco
  pxCircle(-52, -36, 15, '#96602e');
  pxRect(-34, -30, 16, 16, '#5dc9ff'); pxRect(-16, -26, 13, 13, '#7dff8a');
  /* presentes explosivos caindo */
  for (let i = 0; i < 5; i++) {
    const gx = -40 + i * 34, gy = 34 + ((elapsed * 260 + i * 47) % 74);
    pxRect(gx, gy, 15, 15, ['#d92b3a','#2a9d8f','#7b2ff7','#f4842c','#5dc9ff'][i]);
    pxRect(gx + 5, gy, 5, 15, '#ffd166');
  }
  ctx.restore();
}
function drawHud() {
  const f = fight;
  function hpBar(g, x, flip) {
    const w = 368, h = 24;
    ctx.save(); ctx.translate(x, 26); if (flip) ctx.scale(-1, 1);
    ctx.fillStyle = '#160d08'; ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w - 16, h); ctx.lineTo(-8, h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5c1020'; ctx.fillRect(4, 4, w - 12, h - 8);
    const pct = clamp(g.hp / 100, 0, 1);
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#ffe14d'); grad.addColorStop(1, '#ffb84d');
    ctx.fillStyle = pct > .28 ? grad : '#ff2b2b';
    ctx.fillRect(4, 4, (w - 12) * pct, h - 8);
    ctx.restore();
    pixelText(CHARS[g.type].name, flip ? x - 6 : x + 6, 66, 19, '#ffffff', flip ? 'right' : 'left');
    for (let i = 0; i < 2; i++) {
      const cx = flip ? x - 18 - i * 26 : x + 18 + i * 26;
      pxCircle(cx, 88, 8, i < g.wins ? '#ffd166' : 'rgba(255,255,255,.25)');
    }
  }
  hpBar(f.p, 34, false); hpBar(f.e, W - 34, true);
  pixelText(String(Math.ceil(f.timer)).padStart(2, '0'), W / 2, 40, 42, f.timer <= 10 ? '#ff5d5d' : '#ffffff');
  /* barras de especial */
  function meter(g, x, flip) {
    const w = 300;
    ctx.save(); ctx.translate(x, H - 34); if (flip) ctx.scale(-1, 1);
    ctx.fillStyle = 'rgba(10,10,20,.8)'; ctx.fillRect(0, 0, w, 16);
    const pct = g.meter / 100, full = g.meter >= 100;
    ctx.fillStyle = full && Math.sin(elapsed * 14) > 0 ? '#ffffff' : '#ffd166';
    ctx.fillRect(2, 2, (w - 4) * pct, 12);
    ctx.fillStyle = '#160d08';
    for (let i = 1; i < 4; i++) ctx.fillRect(w * i / 4, 0, 3, 16);
    ctx.restore();
    pixelText(full ? '★ ESPECIAL PRONTO!' : 'ESPECIAL', flip ? x - 4 : x + 4, H - 48, 14, full ? '#ffd166' : 'rgba(255,255,255,.75)', flip ? 'right' : 'left');
  }
  meter(f.p, 30, false); meter(f.e, W - 30, true);
  /* contador de combo */
  for (const g of [f.p, f.e]) {
    if (g.combo >= 2 && g.comboT > 0) {
      const x = g.isPlayer ? 120 : W - 120;
      pixelText(g.combo + ' HITS!', x, 150, 34, '#ffd166');
      if (g.combo >= 4) pixelText('COMBO NATALINO! 🎄', x, 186, 17, '#7dff8a');
    }
  }
  if (f.announceT > 0 && f.announce) {
    const big = f.announce === 'K.O.!' ? 118 : 76;
    const pop = 1 + Math.max(0, f.announceT - 1.9) * .8;
    ctx.save(); ctx.translate(W / 2, H / 2 - 60); ctx.scale(pop, pop);
    pixelText(f.announce, 0, 0, big, f.announce === 'FIGHT!' ? '#7dff8a' : '#ffd166');
    ctx.restore();
  }
}
function drawScene() {
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
  const camX = fight ? fight.camX : Math.sin(elapsed * .3) * 12;
  ctx.drawImage(bgCanvas, -40 - camX * .5, 0, W + 80, H);
  /* estrelas cintilando + neve quadradinha */
  for (const s of stars) if (Math.sin(elapsed * 3 + s.tw) > .2) { ctx.fillStyle = '#ffffff'; ctx.fillRect(s.x, s.y, 3, 3); }
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  for (const f of snow) ctx.fillRect(f.x + Math.sin(elapsed * 2 + f.ph) * 8, f.y, 4, 4);
  if (fight && state !== 'menu') {
    for (const g of [fight.p, fight.e]) {   // sombras
      const hgt = clamp(1 - (FLOOR - g.y) / 340, .3, 1);
      ctx.fillStyle = 'rgba(20,30,70,.35)';
      ctx.beginPath(); ctx.ellipse(g.x, FLOOR + 12, 52 * hgt, 10 * hgt, 0, 0, 6.29); ctx.fill();
    }
    if (fight.specFx) drawSleigh(fight.specFx);
    /* desenha quem está atrás primeiro */
    const order = fight.p.y > fight.e.y ? [fight.e, fight.p] : [fight.p, fight.e];
    for (const g of order) drawFighter(g, currentPose(g));
    for (const pr of fight.projectiles) drawProjectile(pr);
  } else {
    /* menu: os dois encarando */
    const demo1 = { type: 'santa', x: 250, y: FLOOR, face: 1, flashT: 0, blocking: false, state: 'idle', spinning: false };
    const demo2 = { type: villainType, x: W - 250, y: FLOOR, face: -1, flashT: 0, blocking: false, state: 'idle', spinning: false };
    drawFighter(demo1, animPose([[0,'idle0'],[.5,'idle2'],[1,'idle0']], (elapsed * .9) % 1));
    drawFighter(demo2, animPose([[0,'idle2'],[.5,'idle0'],[1,'idle2']], (elapsed * .9) % 1));
  }
  for (const p of particles) { ctx.globalAlpha = clamp(p.life * 2.4, 0, 1); pxRect(p.x, p.y, p.sz, p.sz, p.c); }
  ctx.globalAlpha = 1;
  ctx.restore();
  if (flashA > 0) { ctx.fillStyle = 'rgba(255,240,200,' + flashA + ')'; ctx.fillRect(0, 0, W, H); }
  if (fight && state !== 'menu') drawHud();
}

/* ---------------- loop ---------------- */
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  let dt = Math.min(.033, (now - last) / 1000); last = now;
  elapsed += dt;
  shake = Math.max(0, shake - dt * 26);
  flashA = Math.max(0, flashA - dt * 2.4);
  for (const f of snow) { f.y += f.s * 46 * dt; if (f.y > H) { f.y = -6; f.x = Math.random() * W; } }
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
  if (hitstop > 0) { hitstop -= dt; drawScene(); return; }
  if (state === 'fight' && fight) updateFight(dt);
  drawScene();
}
requestAnimationFrame(loop);
/* exposto p/ QA automatizado */
window.__game = { get fight() { return fight; }, get state() { return state; }, startFight, pressAttack, trySpecial, POSES, ATTACKS };
