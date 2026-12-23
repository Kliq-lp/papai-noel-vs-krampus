'use strict';
/* PAPAI NOEL vs KRAMPUS — jogo natalino em canvas
   Entregue presentes nas chaminés acesas e fuja do vilão!
   Vilões: Krampus (rápido) ou O Verde Natalino (sorrateiro). */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const GROUND = H - 64;

const $ = id => document.getElementById(id);
const hud = $('hud'), menu = $('menu'), gameover = $('gameover'), throwBtn = $('throwBtn');

/* ---------- estado ---------- */
let state = 'menu'; // menu | playing | over
let villainType = 'krampus';
let score = 0, lives = 3, level = 1, timeLeft = 90, elapsed = 0;
let record = Number(localStorage.getItem('noel-krampus-record') || 0);
$('record').textContent = record;

const santa = { x: 140, y: 180, vx: 0, vy: 0, r: 26, face: 1, invuln: 0, bob: 0 };
const villain = { x: W - 140, y: 200, vx: 0, vy: 0, r: 28, face: -1, wob: 0, dashCd: 3 };
let gifts = [];        // presentes voando
let particles = [];
let houses = [];
let snow = [];
let stars = [];
let throwCd = 0;
let shake = 0;
let flashMsg = '', flashT = 0;

for (let i = 0; i < 160; i++) snow.push({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.6, s: .4 + Math.random() * 1.1, ph: Math.random() * 6.28 });
for (let i = 0; i < 110; i++) stars.push({ x: Math.random() * W, y: Math.random() * 300, r: Math.random() * 1.6 + .4, tw: Math.random() * 6.28 });

function makeHouses() {
  houses = [];
  const cols = ['#3b2f5e', '#4a2f4f', '#2f4460', '#503a2e', '#374a3a', '#46315e'];
  let x = 18;
  while (x < W - 110) {
    const w = 104 + Math.random() * 46;
    const h = 118 + Math.random() * 66;
    houses.push({
      x, w, h, top: GROUND - h, color: cols[(Math.random() * cols.length) | 0],
      chimneyX: x + w * (.28 + Math.random() * .44),
      lit: Math.random() < .75, done: false, glow: 0,
      winSeed: Math.random() * 100
    });
    x += w + 14 + Math.random() * 22;
  }
  if (!houses.some(h => h.lit)) houses[0].lit = true;
}
makeHouses();

/* ---------- áudio (WebAudio) ---------- */
let audioCtx = null, muted = false;
function beep(freq, dur, type, vol, slideTo) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol || .12, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t); o.stop(t + dur);
  } catch (e) { /* sem áudio, sem problema */ }
}
const sfx = {
  bell: () => { beep(1568, .35, 'sine', .14); setTimeout(() => beep(2093, .4, 'sine', .1), 70); },
  throwIt: () => beep(520, .22, 'triangle', .08, 980),
  scare: () => { beep(196, .5, 'sawtooth', .12, 82); beep(233, .5, 'square', .05, 98); },
  level: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, .3, 'triangle', .12), i * 110)),
  over: () => [392, 330, 262].forEach((f, i) => setTimeout(() => beep(f, .45, 'triangle', .12), i * 220))
};
$('muteBtn').addEventListener('click', () => {
  muted = !muted;
  $('muteBtn').textContent = muted ? '🔇' : '🔔';
});

/* ---------- entrada ---------- */
const keys = {};
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()] = true;
  if (e.key === ' ' && state === 'playing') throwGift();
  if ((e.key === 'Enter' || e.key === ' ') && state !== 'playing') startGame();
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

let pointer = null;
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}
canvas.addEventListener('pointerdown', e => { pointer = canvasPos(e); canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (pointer) pointer = canvasPos(e); });
canvas.addEventListener('pointerup', () => { pointer = null; });
canvas.addEventListener('pointercancel', () => { pointer = null; });
throwBtn.addEventListener('pointerdown', e => { e.preventDefault(); if (state === 'playing') throwGift(); });

document.querySelectorAll('.villain').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.villain').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    villainType = btn.dataset.villain;
    beep(villainType === 'krampus' ? 220 : 440, .18, 'triangle', .1);
  });
});
$('playBtn').addEventListener('click', startGame);
$('againBtn').addEventListener('click', startGame);

/* ---------- jogo ---------- */
function startGame() {
  score = 0; lives = 3; level = 1; timeLeft = 90; elapsed = 0;
  gifts = []; particles = []; throwCd = 0; shake = 0;
  santa.x = 140; santa.y = 180; santa.vx = santa.vy = 0; santa.invuln = 0;
  villain.x = W - 140; villain.y = 210; villain.vx = villain.vy = 0; villain.dashCd = 3;
  makeHouses();
  state = 'playing';
  menu.classList.add('hidden'); gameover.classList.add('hidden');
  hud.classList.remove('hidden'); throwBtn.classList.remove('hidden');
  syncHud();
  sfx.bell();
}
function syncHud() {
  $('score').textContent = score;
  $('timer').textContent = Math.max(0, Math.ceil(timeLeft));
  $('lives').textContent = lives;
  $('level').textContent = level;
}
function endGame(reason) {
  state = 'over';
  if (score > record) { record = score; localStorage.setItem('noel-krampus-record', record); }
  $('record').textContent = record;
  $('finalScore').textContent = score;
  $('finalRecord').textContent = record;
  if (reason === 'caught') {
    $('goTitle').textContent = villainType === 'krampus' ? '👹 O Krampus te pegou!' : '💚 O Verde roubou o Natal!';
    $('goText').textContent = 'Ele levou os presentes restantes no saco dele...';
  } else {
    $('goTitle').textContent = '🌅 O sol nasceu!';
    $('goText').textContent = 'A noite de Natal acabou — hora do chocolate quente.';
  }
  hud.classList.add('hidden'); throwBtn.classList.add('hidden');
  gameover.classList.remove('hidden');
  sfx.over();
}
function throwGift() {
  if (throwCd > 0) return;
  throwCd = .38;
  // mira na chaminé acesa mais próxima (ajuda de mira leve)
  let target = null, best = 1e9;
  for (const h of houses) {
    if (!h.lit || h.done) continue;
    const d = Math.abs(h.chimneyX - santa.x);
    if (d < best) { best = d; target = h; }
  }
  const tx = target ? target.chimneyX : santa.x + santa.face * 160;
  const ty = target ? target.top - 34 : santa.y + 60;
  const dx = tx - santa.x, dy = ty - (santa.y + 10);
  const dist = Math.max(60, Math.hypot(dx, dy));
  const speed = 430;
  gifts.push({
    x: santa.x, y: santa.y + 12,
    vx: dx / dist * speed, vy: dy / dist * speed - 90,
    rot: 0, vr: (Math.random() - .5) * 10,
    color: ['#e63946', '#2a9d8f', '#f4a261', '#9b5de5', '#ffd166'][(Math.random() * 5) | 0]
  });
  sfx.throwIt();
}
function burst(x, y, color, n) {
  for (let i = 0; i < (n || 16); i++) {
    const a = Math.random() * 6.28, s = 40 + Math.random() * 160;
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: .8, color });
  }
}
function flash(text) { flashMsg = text; flashT = 1.6; }

function update(dt) {
  elapsed += dt;
  // neve sempre cai
  for (const f of snow) {
    f.y += f.s * 55 * dt; f.x += Math.sin(elapsed * 1.4 + f.ph) * 22 * dt;
    if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; }
  }
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
  if (flashT > 0) flashT -= dt;
  if (state !== 'playing') return;

  timeLeft -= dt;
  if (timeLeft <= 0) { timeLeft = 0; syncHud(); endGame('dawn'); return; }
  throwCd = Math.max(0, throwCd - dt);
  santa.invuln = Math.max(0, santa.invuln - dt);
  shake = Math.max(0, shake - dt * 22);

  /* --- Papai Noel --- */
  const ACC = 1500, MAXV = 330;
  let ax = 0, ay = 0;
  if (keys['arrowleft'] || keys['a']) ax -= 1;
  if (keys['arrowright'] || keys['d']) ax += 1;
  if (keys['arrowup'] || keys['w']) ay -= 1;
  if (keys['arrowdown'] || keys['s']) ay += 1;
  if (pointer) {
    const dx = pointer.x - santa.x, dy = pointer.y - santa.y;
    if (Math.abs(dx) > 14) ax += Math.sign(dx) * Math.min(1, Math.abs(dx) / 90);
    if (Math.abs(dy) > 14) ay += Math.sign(dy) * Math.min(1, Math.abs(dy) / 90);
  }
  santa.vx += ax * ACC * dt;
  santa.vy += ay * ACC * dt;
  santa.vy += 190 * dt; // gravidade leve: voar exige segurar ↑
  santa.vx *= Math.pow(.12, dt); santa.vy *= Math.pow(.2, dt);
  santa.vx = Math.max(-MAXV, Math.min(MAXV, santa.vx));
  santa.vy = Math.max(-MAXV, Math.min(MAXV, santa.vy));
  santa.x += santa.vx * dt; santa.y += santa.vy * dt;
  santa.bob += dt * 6;
  if (Math.abs(santa.vx) > 24) santa.face = Math.sign(santa.vx);
  santa.x = Math.max(34, Math.min(W - 34, santa.x));
  santa.y = Math.max(48, Math.min(GROUND - 30, santa.y));

  /* --- Vilão (IA perseguidora) --- */
  const baseSpeed = villainType === 'krampus' ? 128 : 112;
  const vSpeed = baseSpeed + (level - 1) * 24 + elapsed * .55;
  const dx = santa.x - villain.x, dy = santa.y - villain.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  villain.dashCd -= dt;
  let mult = 1;
  if (villainType === 'verde') {
    // sorrateiro: aproxima devagar e dá bote quando está perto
    mult = dist < 240 ? 1.55 : .82;
  } else if (villain.dashCd <= 0 && dist < 330) {
    mult = 2.15; // investida do Krampus
    if (villain.dashCd < -.42) villain.dashCd = 3.4 - Math.min(1.4, level * .18);
  }
  villain.vx += (dx / dist * vSpeed * mult - villain.vx) * Math.min(1, dt * 2.4);
  villain.vy += (dy / dist * vSpeed * mult - villain.vy) * Math.min(1, dt * 2.4);
  villain.x += villain.vx * dt; villain.y += villain.vy * dt;
  villain.wob += dt * 8;
  if (Math.abs(villain.vx) > 16) villain.face = Math.sign(villain.vx);
  villain.x = Math.max(34, Math.min(W - 34, villain.x));
  villain.y = Math.max(48, Math.min(GROUND - 26, villain.y));

  // pegou o Noel?
  if (dist < santa.r + villain.r - 6 && santa.invuln <= 0) {
    lives--; shake = 9; sfx.scare();
    burst(santa.x, santa.y, '#ffffff', 22);
    flash(lives > 0 ? '😱 Ele te pegou! -1 ❤️' : '😱 Pegou de vez!');
    santa.invuln = 2;
    santa.x = santa.x < W / 2 ? W - 120 : 120; santa.y = 150;
    villain.x = W / 2; villain.y = 260;
    syncHud();
    if (lives <= 0) { endGame('caught'); return; }
  }

  /* --- presentes --- */
  for (const g of gifts) {
    g.vy += 620 * dt;
    g.x += g.vx * dt; g.y += g.vy * dt; g.rot += g.vr * dt;
    for (const h of houses) {
      if (!h.lit || h.done) continue;
      if (Math.abs(g.x - h.chimneyX) < 24 && Math.abs(g.y - (h.top - 30)) < 30) {
        h.done = true; h.glow = 1; g.dead = true;
        score++; timeLeft += 2;
        burst(h.chimneyX, h.top - 34, '#ffd782', 20);
        flash('🎁 Entregue! +2s');
        sfx.bell();
        if (houses.every(x => !x.lit || x.done)) {
          level++; timeLeft += 12;
          makeHouses();
          flash('⭐ Nível ' + level + '! Vilão mais rápido!');
          sfx.level();
        }
        syncHud();
        break;
      }
    }
    if (g.y > GROUND + 6) { g.dead = true; burst(g.x, GROUND, '#dfe9ff', 7); }
  }
  gifts = gifts.filter(g => !g.dead);
  for (const h of houses) h.glow = Math.max(0, h.glow - dt * .7);
  syncHud();
}

/* ---------- desenho ---------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0a1436'); sky.addColorStop(.55, '#16265c'); sky.addColorStop(1, '#27407c');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  for (const s of stars) {
    ctx.globalAlpha = .45 + .55 * Math.abs(Math.sin(elapsed * 1.6 + s.tw));
    ctx.fillStyle = '#fff8e0';
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // lua
  const mg = ctx.createRadialGradient(836, 84, 8, 836, 84, 90);
  mg.addColorStop(0, 'rgba(255,244,200,.85)'); mg.addColorStop(1, 'rgba(255,244,200,0)');
  ctx.fillStyle = mg; ctx.fillRect(730, -10, 220, 200);
  ctx.fillStyle = '#fdf3cf'; ctx.beginPath(); ctx.arc(836, 84, 34, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#e9dcb4';
  [[824, 72, 6], [848, 96, 8], [838, 66, 4]].forEach(c => { ctx.beginPath(); ctx.arc(c[0], c[1], c[2], 0, 6.29); ctx.fill(); });
  // colinas
  ctx.fillStyle = '#1d3268';
  ctx.beginPath(); ctx.moveTo(0, GROUND + 6);
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, GROUND - 26 - Math.sin(x * .011 + 2) * 26);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
  // chão de neve
  const gr = ctx.createLinearGradient(0, GROUND, 0, H);
  gr.addColorStop(0, '#eef4ff'); gr.addColorStop(1, '#b9cdee');
  ctx.fillStyle = gr; ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (let x = 0; x < W; x += 46) { ctx.beginPath(); ctx.ellipse(x + 20, GROUND + 4, 30, 7, 0, 0, 6.29); ctx.fill(); }
}
const LIGHT_COLORS = ['#ff5d5d', '#ffd166', '#5dff8f', '#5dc9ff', '#ff8ff5'];
function drawHouse(h, idx) {
  const roofH = 42;
  // corpo
  ctx.fillStyle = h.color;
  rr(h.x, h.top, h.w, h.h, 4); ctx.fill();
  // telhado com neve
  ctx.fillStyle = '#5a2d3a';
  ctx.beginPath();
  ctx.moveTo(h.x - 10, h.top + 4); ctx.lineTo(h.x + h.w / 2, h.top - roofH); ctx.lineTo(h.x + h.w + 10, h.top + 4);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(h.x - 8, h.top + 1); ctx.lineTo(h.x + h.w / 2, h.top - roofH + 2); ctx.lineTo(h.x + h.w + 8, h.top + 1);
  ctx.stroke();
  // chaminé
  const cy = h.top - roofH * .62;
  ctx.fillStyle = '#7a4a3a';
  ctx.fillRect(h.chimneyX - 11, cy - 26, 22, 34);
  ctx.fillStyle = '#fff'; ctx.fillRect(h.chimneyX - 13, cy - 30, 26, 7);
  if (h.lit && !h.done) {
    // alvo brilhante + fumaça
    const pulse = .6 + .4 * Math.sin(elapsed * 5 + idx);
    ctx.save();
    ctx.globalAlpha = .55 * pulse;
    const g = ctx.createRadialGradient(h.chimneyX, cy - 34, 2, h.chimneyX, cy - 34, 42);
    g.addColorStop(0, '#ffd782'); g.addColorStop(1, 'rgba(255,215,130,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(h.chimneyX, cy - 34, 42, 0, 6.29); ctx.fill();
    ctx.restore();
    ctx.font = '17px serif'; ctx.textAlign = 'center';
    ctx.fillText('⬇️', h.chimneyX, cy - 44 - Math.sin(elapsed * 4 + idx) * 4);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    for (let i = 0; i < 3; i++) {
      const t = (elapsed * .5 + i / 3 + idx * .13) % 1;
      ctx.globalAlpha = .5 * (1 - t);
      ctx.beginPath(); ctx.arc(h.chimneyX + Math.sin(t * 7 + idx) * 6, cy - 38 - t * 44, 5 + t * 9, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (h.done) {
    ctx.font = '19px serif'; ctx.textAlign = 'center';
    ctx.fillText('✅', h.chimneyX, cy - 40);
    if (h.glow > 0) {
      ctx.save(); ctx.globalAlpha = h.glow * .6;
      ctx.fillStyle = '#ffd782';
      ctx.beginPath(); ctx.arc(h.chimneyX, cy - 34, 50 * (1.4 - h.glow), 0, 6.29); ctx.fill();
      ctx.restore();
    }
  }
  // janelas
  const cols = Math.max(2, Math.floor(h.w / 42)), rows = Math.max(2, Math.floor(h.h / 52));
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const wx = h.x + 14 + c * (h.w - 34) / Math.max(1, cols - 1) - 8;
    const wy = h.top + 20 + r * 46;
    const on = Math.sin(h.winSeed + c * 7.3 + r * 13.7) > -.25;
    ctx.fillStyle = on ? '#ffd98a' : '#1a2447';
    rr(wx, wy, 17, 23, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(wx + 8.5, wy); ctx.lineTo(wx + 8.5, wy + 23);
    ctx.moveTo(wx, wy + 11.5); ctx.lineTo(wx + 17, wy + 11.5); ctx.stroke();
  }
  // porta + guirlanda
  ctx.fillStyle = '#40251f';
  rr(h.x + h.w / 2 - 13, GROUND - 44, 26, 44, 8); ctx.fill();
  ctx.strokeStyle = '#2e7d46'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(h.x + h.w / 2, GROUND - 32, 8, 0, 6.29); ctx.stroke();
  ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.arc(h.x + h.w / 2, GROUND - 24, 3.4, 0, 6.29); ctx.fill();
  // luzinhas no beiral
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const lx = h.x - 6 + t * (h.w + 12);
    const ly = h.top + 8 + Math.sin(t * Math.PI) * 9;
    const on = Math.sin(elapsed * 6 + i * 1.7 + idx * 2.3) > -.2;
    ctx.fillStyle = LIGHT_COLORS[(i + idx) % LIGHT_COLORS.length];
    ctx.globalAlpha = on ? 1 : .25;
    ctx.beginPath(); ctx.arc(lx, ly, 3.4, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function drawTree(x, s) {
  ctx.fillStyle = '#5a3d27'; ctx.fillRect(x - 4 * s, GROUND - 14 * s, 8 * s, 14 * s);
  for (let i = 0; i < 3; i++) {
    const w = (44 - i * 11) * s, y = GROUND - (14 + i * 30) * s;
    ctx.fillStyle = i % 2 ? '#1e5c3a' : '#247047';
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y); ctx.lineTo(x, y - 40 * s); ctx.lineTo(x + w / 2, y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    ctx.beginPath(); ctx.ellipse(x, y - 34 * s, 9 * s, 4 * s, 0, 0, 6.29); ctx.fill();
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, yy = GROUND - (26 + i * 10) * s;
    ctx.fillStyle = LIGHT_COLORS[i % LIGHT_COLORS.length];
    ctx.globalAlpha = Math.sin(elapsed * 7 + i * 2) > -.3 ? 1 : .3;
    ctx.beginPath(); ctx.arc(x + Math.sin(a) * 13 * s, yy, 3 * s, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = `${15 * s}px serif`; ctx.textAlign = 'center';
  ctx.fillText('⭐', x, GROUND - 112 * s);
}
function drawSanta() {
  const { x, y, face } = santa;
  const bobY = Math.sin(santa.bob) * 3;
  ctx.save();
  ctx.translate(x, y + bobY);
  if (santa.invuln > 0 && Math.sin(elapsed * 22) > 0) ctx.globalAlpha = .35;
  ctx.scale(face, 1);
  // saco de presentes nas costas
  ctx.fillStyle = '#8a5a2b';
  ctx.beginPath(); ctx.ellipse(-24, 2, 17, 21, .3, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#e63946'; ctx.fillRect(-34, -20, 13, 13);
  ctx.fillStyle = '#ffd166'; ctx.fillRect(-29, -20, 3.4, 13);
  ctx.fillStyle = '#2a9d8f'; ctx.fillRect(-22, -24, 11, 11);
  // pernas / botas
  const kick = Math.sin(santa.bob * 1.6) * 7;
  ctx.strokeStyle = '#b31b2e'; ctx.lineWidth = 10; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-4, 22); ctx.lineTo(-10 + kick, 38); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, 22); ctx.lineTo(14 - kick, 38); ctx.stroke();
  ctx.fillStyle = '#26221f';
  ctx.beginPath(); ctx.ellipse(-8 + kick, 41, 9, 5.5, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(16 - kick, 41, 9, 5.5, 0, 0, 6.29); ctx.fill();
  // corpo
  ctx.fillStyle = '#d62839';
  ctx.beginPath(); ctx.ellipse(0, 4, 24, 27, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.ellipse(7, 8, 12, 20, 0, 0, 6.29); ctx.fill(); // barriga/barba base
  ctx.fillStyle = '#26221f'; ctx.fillRect(-22, 16, 44, 9); // cinto
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4; ctx.strokeRect(-6, 15, 13, 11);
  // braço
  ctx.strokeStyle = '#d62839'; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(12, -4); ctx.lineTo(28, 8 + Math.sin(santa.bob * 1.6) * 5); ctx.stroke();
  ctx.fillStyle = '#f6c79b'; ctx.beginPath(); ctx.arc(29, 9 + Math.sin(santa.bob * 1.6) * 5, 6.4, 0, 6.29); ctx.fill();
  // cabeça + barba
  ctx.fillStyle = '#f6c79b'; ctx.beginPath(); ctx.arc(4, -28, 15, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.ellipse(10, -14, 13, 17, -.25, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(2, -19, 12, 10, 0, 0, 6.29); ctx.fill();
  // rosto
  ctx.fillStyle = '#26221f'; ctx.beginPath(); ctx.arc(12, -31, 2.3, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#f2a18a'; ctx.beginPath(); ctx.arc(17, -25, 4.6, 0, 6.29); ctx.fill(); // nariz/bochecha
  // gorro
  ctx.fillStyle = '#d62839';
  ctx.beginPath();
  ctx.moveTo(-12, -38); ctx.quadraticCurveTo(2, -62, 26, -50);
  ctx.quadraticCurveTo(34, -44, 26, -38); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff'; rr(-14, -42, 34, 9, 4.5); ctx.fill();
  ctx.beginPath(); ctx.arc(28, -44, 7, 0, 6.29); ctx.fill();
  ctx.restore();
}
function drawVillain() {
  const { x, y, face } = villain;
  const wobY = Math.sin(villain.wob) * 4;
  ctx.save();
  ctx.translate(x, y + wobY);
  ctx.scale(face, 1);
  if (villainType === 'krampus') {
    // corpo peludo escuro
    ctx.fillStyle = '#3a2a33';
    ctx.beginPath(); ctx.ellipse(0, 6, 23, 29, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#57404e';
    ctx.beginPath(); ctx.ellipse(6, 12, 13, 19, 0, 0, 6.29); ctx.fill();
    // pernas de bode + cascos
    const kick = Math.sin(villain.wob * 1.7) * 8;
    ctx.strokeStyle = '#3a2a33'; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-5, 26); ctx.lineTo(-12 + kick, 42); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(9, 26); ctx.lineTo(16 - kick, 42); ctx.stroke();
    ctx.fillStyle = '#17121a';
    ctx.beginPath(); ctx.ellipse(-10 + kick, 45, 9, 5, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(18 - kick, 45, 9, 5, 0, 0, 6.29); ctx.fill();
    // braços com garras
    ctx.strokeStyle = '#3a2a33'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(12, -2); ctx.lineTo(32, 8 + Math.sin(villain.wob * 1.7) * 6); ctx.stroke();
    ctx.strokeStyle = '#e8ddc9'; ctx.lineWidth = 2.6;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(33, 8 + Math.sin(villain.wob * 1.7) * 6 + i * 4);
      ctx.lineTo(42, 10 + Math.sin(villain.wob * 1.7) * 6 + i * 6);
      ctx.stroke();
    }
    // cabeça
    ctx.fillStyle = '#6e4a3f'; ctx.beginPath(); ctx.arc(4, -28, 16, 0, 6.29); ctx.fill();
    // chifres curvos
    ctx.strokeStyle = '#d9c8a3'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-6, -40); ctx.quadraticCurveTo(-26, -56, -18, -70); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(14, -42); ctx.quadraticCurveTo(28, -62, 16, -74); ctx.stroke();
    // olhos vermelhos + língua
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath(); ctx.arc(11, -32, 3.2, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(20, -31, 2.7, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(8, -20); ctx.lineTo(12, -13); ctx.lineTo(15, -20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c94f7c';
    ctx.beginPath(); ctx.ellipse(17, -14 + Math.sin(villain.wob * 2) * 2, 4, 8, .3, 0, 6.29); ctx.fill();
    // sinos e correntes
    ctx.strokeStyle = '#9aa3b2'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-16, 4); ctx.quadraticCurveTo(2, 16, 18, 4); ctx.stroke();
    ctx.fillStyle = '#ffd166';
    [-8, 3, 13].forEach(bx => { ctx.beginPath(); ctx.arc(bx, 12 - Math.abs(bx) * .28, 4.4, 0, 6.29); ctx.fill(); });
  } else {
    /* O Verde Natalino — peludo verde de gorro (genérico) */
    ctx.fillStyle = '#4c8a2f';
    ctx.beginPath(); ctx.ellipse(0, 6, 22, 30, 0, 0, 6.29); ctx.fill();
    // pelos
    ctx.strokeStyle = '#3c7024'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * 6.28;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 18, 6 + Math.sin(a) * 25);
      ctx.lineTo(Math.cos(a) * 26, 6 + Math.sin(a) * 33);
      ctx.stroke();
    }
    ctx.fillStyle = '#79b34d';
    ctx.beginPath(); ctx.ellipse(6, 13, 12, 18, 0, 0, 6.29); ctx.fill();
    // pernas compridas
    const kick = Math.sin(villain.wob * 1.5) * 9;
    ctx.strokeStyle = '#4c8a2f'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(-5, 28); ctx.lineTo(-13 + kick, 44); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(9, 28); ctx.lineTo(17 - kick, 44); ctx.stroke();
    ctx.fillStyle = '#3c7024';
    ctx.beginPath(); ctx.ellipse(-10 + kick, 47, 10, 5, 0, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(20 - kick, 47, 10, 5, 0, 0, 6.29); ctx.fill();
    // braço comprido com dedos
    ctx.strokeStyle = '#4c8a2f'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(12, -2); ctx.quadraticCurveTo(30, 2, 36, 14 + Math.sin(villain.wob * 1.5) * 5); ctx.stroke();
    ctx.lineWidth = 3.4;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(36, 14 + Math.sin(villain.wob * 1.5) * 5 + i * 3);
      ctx.lineTo(45, 16 + Math.sin(villain.wob * 1.5) * 5 + i * 6);
      ctx.stroke();
    }
    // cabeça verde, focinho e sorriso malvado
    ctx.fillStyle = '#5da23a'; ctx.beginPath(); ctx.arc(5, -29, 16, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(16, -22, 11, 8, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#274d15'; ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.arc(14, -24, 8, .15, 2.2); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(18, -19); ctx.lineTo(21, -13); ctx.lineTo(23, -19); ctx.closePath(); ctx.fill();
    // olhos amarelos
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.ellipse(11, -34, 4.6, 3.4, -.3, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#1d2b12'; ctx.beginPath(); ctx.arc(12.4, -34, 1.8, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#274d15'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(4, -41); ctx.lineTo(17, -38); ctx.stroke(); // sobrancelha brava
    // gorro de Natal torto
    ctx.fillStyle = '#d62839';
    ctx.beginPath();
    ctx.moveTo(-10, -40); ctx.quadraticCurveTo(0, -66, 30, -54);
    ctx.quadraticCurveTo(38, -48, 28, -40); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; rr(-12, -44, 32, 8.6, 4.3); ctx.fill();
    ctx.beginPath(); ctx.arc(31, -47, 6.6, 0, 6.29); ctx.fill();
    // saco roubado
    ctx.fillStyle = '#6e4a2f';
    ctx.beginPath(); ctx.ellipse(-25, 4, 15, 19, .3, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}
function drawGift(g) {
  ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.rot);
  ctx.fillStyle = g.color; rr(-11, -11, 22, 22, 3); ctx.fill();
  ctx.fillStyle = '#ffd166'; ctx.fillRect(-2.4, -11, 4.8, 22); ctx.fillRect(-11, -2.4, 22, 4.8);
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.ellipse(-5, -14, 5, 3.4, -.6, 0, 6.29); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(5, -14, 5, 3.4, .6, 0, 6.29); ctx.stroke();
  ctx.restore();
}
function draw() {
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
  drawBackground();
  houses.forEach(drawHouse);
  drawTree(52, .92); drawTree(W - 46, 1.05); drawTree(W / 2 + 190, .7);
  // boneco de neve
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(118, GROUND - 16, 17, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(118, GROUND - 42, 12, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#26221f';
  ctx.beginPath(); ctx.arc(114, GROUND - 45, 1.9, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(122, GROUND - 45, 1.9, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#f4842c';
  ctx.beginPath(); ctx.moveTo(118, GROUND - 41); ctx.lineTo(132, GROUND - 38); ctx.lineTo(118, GROUND - 37); ctx.fill();
  ctx.strokeStyle = '#e63946'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(108, GROUND - 32); ctx.lineTo(128, GROUND - 32); ctx.stroke();

  for (const g of gifts) drawGift(g);
  drawVillain();
  drawSanta();
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // neve na frente
  ctx.fillStyle = '#ffffff';
  for (const f of snow) { ctx.globalAlpha = .55 + f.r * .14; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.29); ctx.fill(); }
  ctx.globalAlpha = 1;
  // mensagem rápida
  if (flashT > 0 && state === 'playing') {
    ctx.save();
    ctx.globalAlpha = Math.min(1, flashT);
    ctx.font = '900 30px "Segoe UI",sans-serif'; ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 12;
    ctx.fillStyle = '#ffd782';
    ctx.fillText(flashMsg, W / 2, 92);
    ctx.restore();
  }
  // vinheta de perigo quando o vilão está perto
  if (state === 'playing') {
    const d = Math.hypot(santa.x - villain.x, santa.y - villain.y);
    if (d < 190) {
      const a = (1 - d / 190) * .4 * (.75 + .25 * Math.sin(elapsed * 10));
      const vg = ctx.createRadialGradient(W / 2, H / 2, H * .34, W / 2, H / 2, H * .85);
      vg.addColorStop(0, 'rgba(200,0,30,0)'); vg.addColorStop(1, `rgba(200,0,30,${a})`);
      ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    }
  }
  ctx.restore();
}

/* ---------- loop ---------- */
let last = performance.now();
function loop(now) {
  const dt = Math.min(.033, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/* gancho de teste (Playwright) */
window.__game = {
  get state() { return state; },
  get score() { return score; },
  get lives() { return lives; },
  get level() { return level; },
  get villainType() { return villainType; },
  santa, villain, houses: () => houses,
  start: startGame, throwGift,
  setTime: s => { timeLeft = s; }
};
