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
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (k === 'm') { muted = !muted; $('muteBtn').textContent = muted ? '🔇' : '🔔'; }
  if (state === 'fight') { fightKeyDown(k, e.repeat); return; }
  if (e.key === ' ' && state === 'playing') throwGift();
  if ((e.key === 'Enter' || e.key === ' ') && state === 'menu') startGame();
  else if ((e.key === 'Enter' || e.key === ' ') && state === 'over') restartCurrent();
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
let currentMode = 'delivery';
function restartCurrent() { if (currentMode === 'fight') startFight(); else startGame(); }
function backToMenu() {
  state = 'menu';
  hud.classList.add('hidden'); throwBtn.classList.add('hidden');
  $('fightControls').classList.add('hidden');
  gameover.classList.add('hidden'); menu.classList.remove('hidden');
}
$('playBtn').addEventListener('click', startGame);
$('fightBtn').addEventListener('click', () => startFight());
$('againBtn').addEventListener('click', restartCurrent);
$('menuBtn').addEventListener('click', backToMenu);

/* ---------- jogo ---------- */
function startGame() {
  currentMode = 'delivery';
  $('fightControls').classList.add('hidden');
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
  $('finalLabel').textContent = '🎁 Presentes entregues:';
  $('finalScore').textContent = score;
  $('finalRecordLabel').textContent = '🏆 Recorde:';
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


/* ============================================================
   ⚔️ MODO LUTA — estilo Marvel vs Capcom
   A/S = soco fraco/forte · Z/X = chute fraco/forte
   A+S+Z+X juntos (barra cheia) = ESPECIAL
   ←/→ mover · ↑/W pular · segurar p/ trás ou SHIFT = defender
   ============================================================ */
const ARENA_FLOOR = H - 58;
const ATTACKS = {
  a: { name: 'soco',  dmg: 5,  range: 86,  startup: .07, active: .11, recover: .17, kb: 150, meter: 9 },
  s: { name: 'soco+', dmg: 9,  range: 92,  startup: .13, active: .13, recover: .27, kb: 260, meter: 13 },
  z: { name: 'chute', dmg: 6,  range: 100, startup: .09, active: .12, recover: .2,  kb: 190, meter: 10 },
  x: { name: 'chute+',dmg: 11, range: 108, startup: .16, active: .14, recover: .32, kb: 340, meter: 15 }
};
let fight = null; // estado da luta
const vkeys = {}; // botões de toque

function makeFighter(type, x, face, isPlayer) {
  return {
    type, x, y: ARENA_FLOOR, vx: 0, vy: 0, face, isPlayer,
    hp: 100, meter: 0, wins: 0,
    state: 'idle', stateT: 0, attack: null, attackKey: null, hitDone: false,
    blocking: false, crouching: false, walkPh: 0, flash: 0, aiT: 0, aiPlan: 'approach', combo: 0, comboT: 0
  };
}
function fighterName(f) {
  return f.type === 'santa' ? 'PAPAI NOEL' : (f.type === 'krampus' ? 'KRAMPUS' : 'O VERDE NATALINO');
}
function startFight() {
  currentMode = 'fight';
  state = 'fight';
  particles = []; shake = 0;
  houses.forEach(h => { h.lit = false; h.done = false; }); // arena sem setas de chaminé
  fight = {
    p: makeFighter('santa', 250, 1, true),
    e: makeFighter(villainType, W - 250, -1, false),
    round: 1, phase: 'intro', phaseT: 0, timer: 99,
    announce: 'ROUND 1', sub: '', hitstop: 0, special: null, winner: null
  };
  menu.classList.add('hidden'); gameover.classList.add('hidden');
  hud.classList.add('hidden'); throwBtn.classList.add('hidden');
  $('fightControls').classList.remove('hidden');
  sfx.bell();
}
function resetRound() {
  const fp = fight.p, fe = fight.e;
  const pw = fp.wins, ew = fe.wins, pm = fp.meter, em = fe.meter;
  fight.p = makeFighter('santa', 250, 1, true);
  fight.e = makeFighter(villainType, W - 250, -1, false);
  fight.p.wins = pw; fight.e.wins = ew;
  fight.p.meter = Math.min(60, pm); fight.e.meter = Math.min(60, em);
  fight.timer = 99; fight.phase = 'intro'; fight.phaseT = 0;
  fight.announce = 'ROUND ' + fight.round; fight.special = null; fight.winner = null;
}
function endFightMatch() {
  state = 'over';
  $('fightControls').classList.add('hidden');
  const pWon = fight.p.wins >= 2;
  $('goTitle').textContent = pWon ? '🎅🏆 PAPAI NOEL VENCEU!' : (villainType === 'krampus' ? '👹 KRAMPUS VENCEU!' : '💚 O VERDE VENCEU!');
  $('goText').textContent = pWon
    ? 'O Natal está salvo na porrada! 🎄 Placar de rounds: ' + fight.p.wins + ' x ' + fight.e.wins
    : 'Ele roubou o Natal dessa vez... revanche? Placar de rounds: ' + fight.p.wins + ' x ' + fight.e.wins;
  $('finalLabel').textContent = '⚔️ Rounds:';
  $('finalScore').textContent = fight.p.wins + ' x ' + fight.e.wins;
  $('finalRecordLabel').textContent = pWon ? '🎁 O trenó pode decolar em paz!' : '🎁 Treine os combos: A S Z X!';
  $('finalRecord').textContent = '';
  gameover.classList.remove('hidden');
  if (pWon) sfx.level(); else sfx.over();
}

/* ---------- entrada da luta ---------- */
let pendingAtk = null, pendingT = 0; // buffer p/ detectar os 4 juntos
function fightKeyDown(k, repeat) {
  if (repeat || !fight || fight.phase !== 'fight') return;
  if (k === 'arrowup' || k === 'w') fight.jumpBuffer = .16;
  if (['a', 's', 'z', 'x'].includes(k)) {
    // os 4 juntos? (os outros 3 já segurados)
    const others = ['a', 's', 'z', 'x'].filter(o => o !== k);
    if (others.every(o => keys[o])) { pendingAtk = null; trySpecial(fight.p); return; }
    pendingAtk = k; pendingT = .09; // espera um tiquinho: pode ser o combo de 4
  }
}
function pressAttack(k) {
  if (!fight || fight.phase !== 'fight') return;
  const others = ['a', 's', 'z', 'x'].filter(o => o !== k);
  if (others.every(o => vkeys[o])) { trySpecial(fight.p); return; }
  doAttack(fight.p, k);
}
document.querySelectorAll('#fightControls button').forEach(btn => {
  const fc = btn.dataset.fc;
  const on = e => {
    e.preventDefault();
    vkeys[fc] = true;
    if (fc === 'jump' && fight) fight.jumpBuffer = .16;
    if (['a', 's', 'z', 'x'].includes(fc)) pressAttack(fc);
    if (fc === 'special') trySpecial(fight && fight.p);
  };
  const off = e => { e.preventDefault(); vkeys[fc] = false; };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', off);
  btn.addEventListener('pointercancel', off);
});

/* ---------- golpes ---------- */
function doAttack(f, key) {
  if (!f || f.state === 'attack' || f.state === 'hit' || f.state === 'ko' || f.state === 'special') return false;
  if (fight.phase !== 'fight') return false;
  f.state = 'attack'; f.stateT = 0; f.attack = ATTACKS[key]; f.attackKey = key; f.hitDone = false;
  f.atkCrouch = !!f.crouching; f.atkAir = f.y < ARENA_FLOOR - 4;
  beep(key === 'a' || key === 'z' ? 300 : 210, .09, 'triangle', .05, 90);
  return true;
}
function trySpecial(f) {
  if (!f || !fight || fight.phase !== 'fight' || fight.special) return false;
  if (f.meter < 100) {
    if (f.isPlayer) { fight.sub = '★ Barra de especial não está cheia!'; fight.subT = 1.1; beep(160, .15, 'square', .06); }
    return false;
  }
  if (f.state === 'hit' || f.state === 'ko' || f.state === 'attack') return false;
  f.meter = 0;
  f.state = 'special'; f.stateT = 0;
  const foe = f.isPlayer ? fight.e : fight.p;
  fight.special = { who: f, foe, t: 0, dur: 1.7, applied: false, blocked: foe.blocking && foe.y >= ARENA_FLOOR - 2 };
  fight.announce = f.type === 'santa' ? '🎅 ESPECIAL: TRENÓ DE GUERRA!' :
    (f.type === 'krampus' ? '👹 ESPECIAL: CORRENTES DO INFERNO!' : '💚 ESPECIAL: ROUBO DE NATAL!');
  shake = Math.max(shake, 7);
  sfx.scare(); setTimeout(() => sfx.bell(), 350);
  return true;
}
function applyHit(att, def, atk) {
  const blocked = def.blocking && def.y >= ARENA_FLOOR - 2 && def.state !== 'attack';
  att.meter = Math.min(100, att.meter + atk.meter);
  def.meter = Math.min(100, def.meter + 7);
  if (blocked) {
    def.hp = Math.max(1, def.hp - 1);
    def.vx = att.face * atk.kb * .55;
    def.state = 'block'; def.stateT = 0;
    burst(def.x + att.face * -26, def.y - 92, '#9be7ff', 10);
    beep(880, .08, 'square', .06, 620);
    return;
  }
  def.hp = Math.max(0, def.hp - atk.dmg);
  def.vx = att.face * atk.kb;
  def.state = def.hp <= 0 ? 'ko' : 'hit'; def.stateT = 0; def.flash = .16;
  if (def.hp <= 0) def.vy = -260;
  att.combo++; att.comboT = 1.4; att.vx = -att.face * 60;
  burst(def.x, def.y - 96, '#ffffff', atk.dmg >= 9 ? 20 : 12);
  burst(def.x, def.y - 96, '#ffd782', 8);
  beep(atk.dmg >= 9 ? 130 : 180, .14, 'sawtooth', .13, 55);
  if (atk.dmg >= 9) { shake = Math.max(shake, 6); fight.hitstop = .05; }
}

/* ---------- IA do vilão ---------- */
function aiControl(e, p, dt) {
  const diff = 1 + fight.p.wins * .45; // fica mais difícil a cada round do jogador
  e.aiT -= dt;
  const dist = Math.abs(p.x - e.x);
  const dirTo = Math.sign(p.x - e.x) || 1;
  let move = 0, jump = false;
  e.blocking = false;
  // defende quando o jogador ataca de perto
  if (p.state === 'attack' && dist < 150 && Math.random() < .028 * diff) e.aiPlan = 'block';
  if (e.aiT <= 0) {
    e.aiT = (.32 + Math.random() * .4) / diff;
    const r = Math.random();
    if (e.meter >= 100 && dist < 460 && r < .8) { trySpecial(e); e.aiPlan = 'approach'; }
    else if (dist > 130) e.aiPlan = r < .82 ? 'approach' : (r < .92 ? 'jumpin' : 'wait');
    else if (dist > 78) e.aiPlan = r < .55 ? 'approach' : (r < .9 ? 'attack' : 'retreat');
    else e.aiPlan = r < .72 ? 'attack' : (r < .86 ? 'block' : 'retreat');
  }
  if (e.aiPlan === 'approach') move = dirTo;
  else if (e.aiPlan === 'retreat') move = -dirTo;
  else if (e.aiPlan === 'jumpin') { move = dirTo; jump = e.y >= ARENA_FLOOR - 2 && Math.random() < .5; }
  else if (e.aiPlan === 'block') e.blocking = e.y >= ARENA_FLOOR - 2;
  else if (e.aiPlan === 'attack') {
    if (dist > 104) move = dirTo;
    else if (e.state !== 'attack' && e.state !== 'hit') {
      const opts = dist > 88 ? ['z', 'x', 's'] : ['a', 'a', 's', 'z', 'x'];
      doAttack(e, opts[(Math.random() * opts.length) | 0]);
      e.aiPlan = 'wait'; e.aiT = (.24 + Math.random() * .3) / diff;
    }
  }
  return { move, jump, crouch: e.aiPlan === 'block' && Math.random() < .5, speed: (villainType === 'krampus' ? 238 : 218) * Math.min(1.5, diff) };
}

/* ---------- atualização da luta ---------- */
function updateFighter(f, foe, ctrl, dt) {
  f.stateT += dt;
  f.flash = Math.max(0, f.flash - dt);
  if (f.comboT > 0) { f.comboT -= dt; if (f.comboT <= 0) f.combo = 0; }
  const grounded = f.y >= ARENA_FLOOR - 2;
  if (f.state === 'ko') {
    f.vy += 1500 * dt; f.x += f.vx * dt; f.y = Math.min(ARENA_FLOOR, f.y + f.vy * dt);
    f.vx *= Math.pow(.02, dt);
    return;
  }
  if (f.state === 'special') { f.vx = 0; return; }
  if (f.state === 'attack') {
    const atk = f.attack, t = f.stateT;
    if (!f.hitDone && t >= atk.startup && t <= atk.startup + atk.active) {
      // hitbox do golpe x hurtbox do oponente (retângulos, estilo SF)
      const hb = attackBox(f);
      const hurt = hurtBox(foe);
      if (hb && foe.state !== 'ko' &&
          hb.x < hurt.x + hurt.w && hb.x + hb.w > hurt.x &&
          hb.y < hurt.y + hurt.h && hb.y + hb.h > hurt.y) {
        f.hitDone = true;
        applyHit(f, foe, atk);
      }
    }
    if (t >= atk.startup + atk.active + atk.recover) { f.state = 'idle'; f.stateT = 0; f.attack = null; }
    if (grounded) f.vx *= Math.pow(.001, dt); // no ar mantém o embalo (ataque aéreo)
  } else if (f.state === 'hit' || f.state === 'block') {
    if (f.stateT > (f.state === 'hit' ? .3 : .22)) { f.state = 'idle'; f.stateT = 0; }
    f.vx *= Math.pow(.01, dt);
  } else {
    // livre: andar / pular / defender / agachar
    f.blocking = !!ctrl.block && grounded;
    f.crouching = !!ctrl.crouch && grounded && !f.blocking;
    if (f.blocking) { f.state = 'block'; f.vx *= Math.pow(.001, dt); }
    else if (f.crouching) { f.state = 'crouch'; f.vx *= Math.pow(.001, dt); }
    else {
      if (f.state === 'block' || f.state === 'crouch') f.state = 'idle';
      const sp = ctrl.speed || 262;
      if (grounded) f.vx = ctrl.move * sp;
      else f.vx += ctrl.move * 900 * dt; // controle aéreo leve
      if (ctrl.move !== 0 && grounded) { f.state = 'walk'; f.walkPh += dt * 11; }
      else if (grounded) f.state = 'idle';
      if (ctrl.jump && grounded) { f.vy = -760; f.state = 'jump'; beep(420, .12, 'triangle', .05, 760); }
    }
  }
  if (!grounded || f.vy < 0) {
    f.vy += 1900 * dt;
    if (f.state !== 'attack' && f.state !== 'hit') f.state = 'jump';
  }
  f.x += f.vx * dt; f.y += f.vy * dt;
  if (f.y >= ARENA_FLOOR) { const wasAir = f.y > ARENA_FLOOR; f.y = ARENA_FLOOR; f.vy = 0; if (f.state === 'jump' || (wasAir && f.state === 'attack' && f.atkAir)) { f.state = 'idle'; f.attack = null; } }
  f.x = Math.max(52, Math.min(W - 52, f.x));
  if (f.state !== 'ko') f.face = foe.x >= f.x ? 1 : -1;
}
function updateFight(dt) {
  elapsed += dt;
  for (const fl of snow) {
    fl.y += fl.s * 55 * dt; fl.x += Math.sin(elapsed * 1.4 + fl.ph) * 22 * dt;
    if (fl.y > H + 4) { fl.y = -4; fl.x = Math.random() * W; }
  }
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.life -= dt; }
  particles = particles.filter(p => p.life > 0);
  shake = Math.max(0, shake - dt * 26);
  if (fight.subT > 0) fight.subT -= dt;
  const p = fight.p, e = fight.e;

  if (fight.hitstop > 0) { fight.hitstop -= dt; return; }

  if (fight.phase === 'intro') {
    fight.phaseT += dt;
    if (fight.phaseT > 1.15 && fight.announce.startsWith('ROUND')) { fight.announce = 'FIGHT! ⚔️'; sfx.bell(); }
    if (fight.phaseT > 1.75) { fight.phase = 'fight'; fight.phaseT = 0; fight.announce = ''; }
    p.walkPh += dt * 4; e.walkPh += dt * 4;
    return;
  }
  if (fight.phase === 'ko') {
    fight.phaseT += dt;
    updateFighter(p, e, { move: 0 }, dt);
    updateFighter(e, p, { move: 0 }, dt);
    if (fight.phaseT > 2.4) {
      if (p.wins >= 2 || e.wins >= 2) endFightMatch();
      else { fight.round++; resetRound(); }
    }
    return;
  }

  // fase de luta
  fight.timer -= dt;
  if (pendingAtk) {
    pendingT -= dt;
    if (['a', 's', 'z', 'x'].every(o => keys[o])) { pendingAtk = null; trySpecial(p); }
    else if (pendingT <= 0) { doAttack(p, pendingAtk); pendingAtk = null; }
  }

  // especial cinematográfico
  if (fight.special) {
    const sp = fight.special;
    sp.t += dt;
    sp.who.stateT += dt;
    if (!sp.applied && sp.t >= sp.dur * .62) {
      sp.applied = true;
      const dmg = sp.blocked ? 6 : 26;
      sp.foe.hp = Math.max(0, sp.foe.hp - dmg);
      sp.foe.meter = Math.min(100, sp.foe.meter + 18);
      sp.foe.flash = .3; sp.foe.vx = sp.who.face * (sp.blocked ? 240 : 520);
      sp.foe.state = sp.foe.hp <= 0 ? 'ko' : 'hit'; sp.foe.stateT = 0;
      if (sp.foe.hp <= 0) sp.foe.vy = -320;
      shake = 13; fight.hitstop = .07;
      burst(sp.foe.x, sp.foe.y - 90, '#ffd166', 34);
      burst(sp.foe.x, sp.foe.y - 90, '#ffffff', 22);
      beep(98, .6, 'sawtooth', .16, 40);
    }
    if (sp.t >= sp.dur) {
      sp.who.state = 'idle'; sp.who.stateT = 0;
      fight.special = null; fight.announce = '';
      checkRoundEnd();
    }
    // durante o especial o outro só sofre o impacto
    updateFighter(sp.foe, sp.who, { move: 0 }, dt);
    return;
  }

  const left = keys['arrowleft'] || vkeys.left;
  const right = keys['arrowright'] || vkeys.right;
  const awayFromFoe = (e.x > p.x && left) || (e.x < p.x && right);
  if (fight.jumpBuffer > 0) fight.jumpBuffer -= dt;
  const pCtrl = {
    move: (right ? 1 : 0) - (left ? 1 : 0),
    jump: !!(keys['arrowup'] || keys['w'] || vkeys.jump || fight.jumpBuffer > 0),
    // defender: SHIFT/botão, ou segurar p/ trás quando o vilão está atacando
    block: !!(keys['shift'] || vkeys.block || (awayFromFoe && e.state === 'attack')),
    crouch: !!keys['arrowdown'],
    speed: 268
  };
  if (p.y < ARENA_FLOOR - 4) fight.jumpBuffer = 0;
  const eCtrl = aiControl(e, p, dt);
  updateFighter(p, e, pCtrl, dt);
  updateFighter(e, p, eCtrl, dt);
  // corpos não se atravessam
  const minGap = 88;
  if (Math.abs(p.x - e.x) < minGap && Math.abs(p.y - e.y) < 90) {
    const push = (minGap - Math.abs(p.x - e.x)) / 2 * (p.x < e.x ? -1 : 1);
    p.x = Math.max(52, Math.min(W - 52, p.x + push));
    e.x = Math.max(52, Math.min(W - 52, e.x - push));
  }
  $('specialBtn').classList.toggle('hidden', p.meter < 100);
  checkRoundEnd();
}
function checkRoundEnd() {
  if (!fight || fight.phase !== 'fight') return;
  const p = fight.p, e = fight.e;
  let winner = null, reason = '';
  if (e.hp <= 0) { winner = p; reason = 'K.O.! 💥'; }
  else if (p.hp <= 0) { winner = e; reason = 'K.O.! 💥'; }
  else if (fight.timer <= 0) { winner = p.hp >= e.hp ? p : e; reason = 'TEMPO! ⏰'; }
  if (!winner) return;
  winner.wins++;
  fight.winner = winner;
  fight.phase = 'ko'; fight.phaseT = 0;
  fight.announce = reason;
  fight.sub = fighterName(winner) + ' leva o round ' + fight.round + '!';
  fight.subT = 2.4;
  const loser = winner === p ? e : p;
  if (loser.hp > 0) { loser.state = 'ko'; loser.stateT = 0; }
  shake = Math.max(shake, 8);
  sfx.scare(); setTimeout(() => sfx.bell(), 300);
}

/* ---------- desenho da luta: PIXEL ART estilo Street Fighter ---------- */
// Hitbox do golpe / hurtbox do corpo (retângulos)
function hurtBox(f) {
  const h = f.state === 'crouch' || (f.state === 'attack' && f.atkCrouch) ? 118 : 182;
  return { x: f.x - 34, y: f.y - h, w: 68, h };
}
function attackBox(f) {
  if (f.state !== 'attack' || !f.attack) return null;
  const k = f.attackKey;
  const punch = k === 'a' || k === 's';
  const strong = k === 's' || k === 'x';
  const w = (punch ? (strong ? 92 : 80) : (strong ? 104 : 92)) + (f.atkAir ? 16 : 0);
  const h = punch ? 42 : 46;
  let y;
  if (f.atkAir) y = f.y - 118;
  else if (f.atkCrouch) y = punch ? f.y - 104 : f.y - 62;
  else y = punch ? f.y - 168 : (strong ? f.y - 148 : f.y - 108);
  const x = f.face > 0 ? f.x + 26 : f.x - 26 - w;
  return { x, y, w, h };
}

/* Cenário pixel art pré-renderizado em baixa resolução (480x270) e ampliado */
let pixelBg = null;
function makePixelBg() {
  const c = document.createElement('canvas'); c.width = 560; c.height = 270;
  const g = c.getContext('2d');
  const P = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x | 0, y | 0, w, h); };
  // céu em faixas
  const sky = ['#060b2e', '#0a1440', '#101d55', '#182a6b', '#22377f'];
  sky.forEach((col, i) => P(0, i * 34, 560, 34, col));
  // estrelas
  for (let i = 0; i < 130; i++) {
    const x = (i * 73) % 560, y = (i * 41) % 130;
    P(x, y, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1, i % 3 ? '#cfe0ff' : '#ffe9a8');
  }
  // lua pixelada
  const mx = 402, my = 68;
  for (let dy = -17; dy <= 17; dy++) for (let dx = -17; dx <= 17; dx++)
    if (dx * dx + dy * dy < 289) P(mx + dx, my + dy, 1, 1, dx + dy > 8 ? '#e8dfc0' : '#fff6d8');
  P(mx - 6, my - 4, 5, 4, '#ddd2ac'); P(mx + 5, my + 7, 4, 3, '#ddd2ac');
  // montanhas nevadas
  g.fillStyle = '#1c2c5e';
  g.beginPath(); g.moveTo(0, 168);
  [40, 108, 92, 70, 150, 96, 210, 64, 268, 104, 330, 74, 392, 112, 452, 80, 512, 106, 560, 88]
    .forEach((y, i) => g.lineTo(i * 62, y));
  g.lineTo(560, 190); g.lineTo(0, 190); g.closePath(); g.fill();
  g.fillStyle = '#dfe9ff';
  [[62, 108], [248, 64], [434, 112]].forEach(([x, y]) => {
    g.beginPath(); g.moveTo(x - 13, y + 16); g.lineTo(x, y); g.lineTo(x + 13, y + 16);
    g.lineTo(x + 5, y + 11); g.lineTo(x, y + 17); g.lineTo(x - 6, y + 11); g.closePath(); g.fill();
  });
  // vila: casas pixeladas com janelas acesas e luzinhas
  const houseCols = ['#3a2b52', '#4a2c40', '#2c3a5c', '#4c3626', '#2f4a3c', '#41305e', '#503a2e'];
  let hx = -8;
  for (let i = 0; hx < 560; i++) {
    const w = 58 + (i * 29) % 30, h = 52 + (i * 37) % 34, top = 196 - h;
    P(hx, top, w, h, houseCols[i % houseCols.length]);
    // telhado em degraus com neve
    for (let r = 0; r < 9; r++) {
      P(hx - 4 + r * 2, top - 2 - r * 2, w + 8 - r * 4, 2, r > 5 ? '#eef3ff' : '#5c2436');
    }
    P(hx + w - 16, top - 24, 8, 16, '#6b4a3a'); // chaminé
    P(hx + w - 15, top - 28, 3, 4, 'rgba(255,255,255,.75)');
    P(hx + w - 11, top - 33, 4, 5, 'rgba(255,255,255,.55)');
    // janelas
    for (let wy = top + 10; wy < 188; wy += 17) for (let wx = hx + 8; wx < hx + w - 12; wx += 19) {
      const on = ((wx * 7 + wy * 13) % 5) !== 0;
      P(wx, wy, 9, 11, on ? '#ffd166' : '#141c3c');
      if (on) { P(wx + 4, wy, 1, 11, '#8a5a1e'); P(wx, wy + 5, 9, 1, '#8a5a1e'); }
    }
    // luzinhas do beiral
    for (let lx = hx - 2; lx < hx + w + 2; lx += 7)
      P(lx, top + 3 + Math.round(Math.sin(lx * .3) * 1.6), 3, 3, LIGHT_COLORS[(lx / 7 | 0) % 5]);
    hx += w + 7;
  }
  // pinheiros
  const tree = (x, s) => {
    P(x - 2 * s, 196 - 8 * s, 4 * s, 8 * s, '#5a3a22');
    for (let i = 0; i < 4; i++) {
      const w = (30 - i * 6) * s, y = 196 - (10 + i * 13) * s;
      for (let r = 0; r < 13 * s; r += 2) P(x - w / 2 + r * .8, y - r, w - r * 1.6, 2, i % 2 ? '#14532d' : '#1b6b3a');
    }
    for (let i = 0; i < 8; i++) P(x + Math.sin(i * 2.4) * 11 * s, 196 - (16 + i * 6) * s, 3, 3, LIGHT_COLORS[i % 5]);
    P(x - 2, 196 - 64 * s, 4, 4, '#ffd166');
  };
  tree(26, 1); tree(150, .8); tree(404, .9); tree(532, 1.05);
  // chão de neve em faixas + brilhos
  P(0, 196, 560, 74, '#c9d8f5');
  P(0, 196, 560, 5, '#ffffff');
  P(0, 214, 560, 4, '#aebfe6'); P(0, 238, 560, 5, '#9db1dd'); P(0, 260, 560, 10, '#8ba3d4');
  for (let i = 0; i < 90; i++) P((i * 61) % 560, 202 + (i * 37) % 62, 3, 1, '#ffffff');
  for (let i = 0; i < 26; i++) P((i * 97) % 560, 206 + (i * 43) % 56, 5, 2, '#b7c8ec');
  return c;
}

/* Sprites pixel art: desenhados numa grade de "pixels" grandes (U=6px) */
const PU = 6;
const FIGHT_PAL = {
  santa:   { main: '#d62839', dark: '#9c1626', light: '#f04a5a', skin: '#f6c79b', skinD: '#dd9a68',
             hair: '#ffffff', hairD: '#cfd8e6', shoe: '#26221f', accent: '#ffd166' },
  krampus: { main: '#43303e', dark: '#2b1e29', light: '#5c4356', skin: '#7a5138', skinD: '#5c3a28',
             hair: '#241722', hairD: '#17101c', shoe: '#17121a', accent: '#ffd166' },
  verde:   { main: '#4c8a2f', dark: '#35631f', light: '#6cb544', skin: '#5da23a', skinD: '#47802a',
             hair: '#35631f', hairD: '#274d15', shoe: '#35631f', accent: '#d62839' }
};
function drawPixelFighter(f) {
  const flash = f.flash > 0 && Math.sin(elapsed * 80) > 0;
  const C = flash
    ? { main: '#fff', dark: '#fff', light: '#fff', skin: '#fff', skinD: '#fff', hair: '#fff', hairD: '#fff', shoe: '#fff', accent: '#fff' }
    : FIGHT_PAL[f.type];
  const OUT = '#120e1e';
  // sombra pixelada
  const airH = Math.max(0, ARENA_FLOOR - f.y);
  ctx.fillStyle = 'rgba(18,26,64,.4)';
  const sw = Math.max(34, 88 - airH * .22);
  ctx.fillRect(f.x - sw / 2, ARENA_FLOOR + 6, sw, 7);
  ctx.fillRect(f.x - sw / 2 + 8, ARENA_FLOOR + 13, sw - 16, 5);

  ctx.save();
  ctx.translate(Math.round(f.x), Math.round(f.y));
  ctx.scale(f.face, 1);
  const px = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(Math.round(x * PU), Math.round(y * PU), Math.ceil(w * PU), Math.ceil(h * PU)); };
  const box = (x, y, w, h, col) => { px(x - .38, y - .38, w + .76, h + .76, OUT); px(x, y, w, h, col); };
  const pline = (x1, y1, x2, y2, thick, col) => {
    const steps = Math.max(2, Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) * 2));
    for (let i = 0; i <= steps; i++) {
      const x = x1 + (x2 - x1) * i / steps, y = y1 + (y2 - y1) * i / steps;
      px(x - thick / 2 - .34, y - thick / 2 - .34, thick + .68, thick + .68, OUT);
    }
    for (let i = 0; i <= steps; i++) {
      const x = x1 + (x2 - x1) * i / steps, y = y1 + (y2 - y1) * i / steps;
      px(x - thick / 2, y - thick / 2, thick, thick, col);
    }
  };
  const fist = (x, y, col) => { box(x - 1.5, y - 1.5, 3, 3, col); px(x - .5, y - 1.5, 1, 1, 'rgba(255,255,255,.35)'); };
  const boot = (x, y, col) => { box(x - 1.6, y - 1.7, 4.6, 1.9, col); px(x + 1.4, y - 2.3, 1.6, .8, col); };

  const t = elapsed;
  const ko = f.state === 'ko';
  if (ko) {
    const fall = Math.min(1, f.stateT * 2.6);
    ctx.rotate(-fall * 1.5);
    ctx.translate(0, -fall * 4);
  }
  // ---- pose (juntas em unidades de pixel) ----
  const idleFr = [0, 1, 1, 0, -1, -1][Math.floor(t * 7 + (f.isPlayer ? 0 : 3)) % 6];
  let hip = [0, -15], sho = [1, -25], head = [3, -30];
  let fistF = [9, -24 + idleFr * .4], elbF = [6, -19];
  let fistB = [5, -21 - idleFr * .4], elbB = [-1, -18];
  let footF = [6, 0], kneeF = [5, -8], footB = [-7, 0], kneeB = [-5, -8];
  let lean = 0;
  const crouchPose = () => {
    hip = [0, -9]; sho = [3, -17]; head = [6, -21];
    fistF = [11, -16]; elbF = [8, -11]; fistB = [7, -13]; elbB = [1, -10];
    footF = [8, 0]; kneeF = [9, -7]; footB = [-7, 0]; kneeB = [-4, -6];
  };
  if (f.state === 'idle') { hip[1] += idleFr * .45; sho[1] += idleFr * .45; head[1] += idleFr * .45; }
  else if (f.state === 'walk') {
    const s = Math.sin(f.walkPh), c = Math.cos(f.walkPh);
    footF = [s * 7, -Math.max(0, c) * 2.4]; kneeF = [s * 4 + 2, -8];
    footB = [-s * 7, -Math.max(0, -c) * 2.4]; kneeB = [-s * 4 - 2, -8];
    fistF = [9 - s * 2.4, -24]; fistB = [5 + s * 2.4, -21];
    hip[1] += Math.abs(Math.sin(f.walkPh)) * -.6; sho[1] += Math.abs(Math.sin(f.walkPh)) * -.6; head[1] += Math.abs(Math.sin(f.walkPh)) * -.6;
  } else if (f.state === 'jump') {
    footF = [7, -6]; kneeF = [8, -11]; footB = [-5, -8]; kneeB = [-3, -12];
    fistF = [10, -28]; elbF = [7, -23]; fistB = [3, -27]; elbB = [-2, -22];
  } else if (f.state === 'crouch') crouchPose();
  else if (f.state === 'block') {
    fistF = [10, -27]; elbF = [8, -21]; fistB = [10, -20]; elbB = [6, -16];
    footF = [7, 0]; footB = [-8, 0]; lean = -.06;
  } else if (f.state === 'hit') {
    lean = -.24; sho = [-1, -25]; head = [0, -30];
    fistF = [7, -30]; elbF = [4, -24]; fistB = [-7, -28]; elbB = [-5, -21];
    footF = [5, 0]; footB = [-9, 0];
  } else if (f.state === 'special') {
    const up = Math.min(1, f.stateT * 6);
    fistF = [9, -25 - 11 * up]; elbF = [7, -26];
    fistB = [-7, -25 - 11 * up]; elbB = [-5, -26];
    footF = [8, 0]; footB = [-8, 0];
    // aura pixelada
    for (let i = 0; i < 14; i++) {
      const a = t * 9 + i * 2.4, r = 13 + Math.sin(t * 13 + i) * 2.5;
      px(Math.cos(a) * r, -17 + Math.sin(a) * r * 1.25, 1.6, 1.6,
        f.type === 'santa' ? '#ffd166' : (f.type === 'krampus' ? '#ff7b3d' : '#8fe388'));
    }
  } else if (f.state === 'attack' && f.attack) {
    const atk = f.attack, tt = f.stateT;
    const ext = tt < atk.startup ? (tt / atk.startup) * .3
      : tt < atk.startup + atk.active ? 1
      : Math.max(0, 1 - (tt - atk.startup - atk.active) / atk.recover);
    const strong = f.attackKey === 's' || f.attackKey === 'x';
    if (f.atkCrouch) crouchPose();
    if (f.attackKey === 'a' || f.attackKey === 's') {
      const reach = (strong ? 17 : 14.5) * ext;
      const fy = f.atkAir ? -22 : (f.atkCrouch ? -16 : -26);
      fistF = [4 + reach, fy]; elbF = [4 + reach * .55, fy + 2.6];
      fistB = [2, -20]; elbB = [-3, -17];
      lean = ext * .14;
      if (ext > .6) { // rastro do soco
        px(fistF[0] - 5, fy - .8, 3.6, 1.6, 'rgba(255,255,255,.55)');
        px(fistF[0] - 8.4, fy - .4, 2.6, .9, 'rgba(255,255,255,.3)');
      }
    } else {
      const reach = (strong ? 19 : 16) * ext;
      const fy = f.atkAir ? -13 : (f.atkCrouch ? -4.5 : (strong ? -21 : -14));
      footF = [3 + reach, -8 + (fy + 8) * ext]; kneeF = [4 + reach * .5, -10 + (fy + 10) * ext * .6];
      fistF = [4, -21]; elbF = [1, -16]; fistB = [-6, -27]; elbB = [-4, -21];
      lean = -ext * .17;
      if (ext > .6) px(footF[0] - 5.4, footF[1] - .8, 3.8, 1.6, 'rgba(255,255,255,.5)');
    }
  }
  ctx.rotate(lean);

  // ---- cauda / saco nas costas ----
  if (f.type === 'krampus') {
    pline(-4, -15, -11, -10 + Math.sin(t * 5) * 1.6, 1.7, C.dark);
    px(-12.6, -12 + Math.sin(t * 5) * 1.6, 2.6, 2.6, C.dark);
  } else if (f.type === 'santa') {
    box(-10.5, -26, 6.4, 9, '#8a5a2b'); px(-9.6, -27.6, 4.6, 2, '#6e4520');
    box(-9.4, -30.4, 3.4, 3.4, '#2a9d8f'); px(-8.2, -30.4, 1, 3.4, '#ffd166');
  } else {
    box(-10, -24, 5.6, 8, '#7a5a34'); px(-9, -25.4, 3.6, 1.8, '#5c4326');
  }
  // ---- membros de trás ----
  pline(sho[0] - 2, sho[1] + 1, elbB[0], elbB[1], 3.1, C.dark);
  pline(elbB[0], elbB[1], fistB[0], fistB[1], 2.8, C.dark);
  fist(fistB[0], fistB[1], f.type === 'santa' ? C.skin : C.skinD);
  pline(hip[0] - 1.6, hip[1], kneeB[0], kneeB[1], 3.6, C.dark);
  pline(kneeB[0], kneeB[1], footB[0], footB[1] - 1.4, 3.2, C.dark);
  boot(footB[0], footB[1], C.shoe);
  // ---- torso pixelado (faixas empilhadas) ----
  const torsoTop = sho[1] - 1, torsoBot = hip[1] + 1.6;
  const rows = Math.max(4, Math.round(torsoBot - torsoTop));
  for (let i = 0; i < rows; i++) {
    const yy = torsoTop + i;
    const wHalf = 4.6 + Math.sin(i / rows * Math.PI) * 2.1; // barriga
    const cx = hip[0] + (sho[0] - hip[0]) * (1 - i / rows) + .6;
    px(cx - wHalf - .38, yy, .76, 1.05, OUT);
    px(cx + wHalf - .38, yy, .76, 1.05, OUT);
    px(cx - wHalf, yy, wHalf * 2, 1.05, i < 2 ? C.light : C.main);
    px(cx - wHalf, yy, 1.7, 1.05, C.dark); // sombra lateral
  }
  if (f.type === 'santa') {
    px(sho[0] + 2.2, torsoTop, 2.2, rows - 2.4, '#ffffff'); // faixa branca
    px(hip[0] - 5.6, hip[1] - 2.2, 12.4, 2.6, '#26221f'); // cinto
    px(hip[0] + .4, hip[1] - 2.6, 3.6, 3.4, '#ffd166');
    px(hip[0] + 1.5, hip[1] - 1.6, 1.5, 1.6, '#26221f');
  } else if (f.type === 'krampus') {
    for (let i = 0; i < 5; i++) px(sho[0] + 2.6, torsoTop + 2 + i * 1.7, 2.6, 1.2, C.light); // peito
    for (let i = 0; i < 6; i++) px(sho[0] - 4 + i * 1.7, torsoTop + 3.4 + Math.abs(i - 2.5) * .8, 1.3, 1.3, '#9aa3b2'); // corrente
    [-2.6, .8, 4].forEach(bx => { px(sho[0] + bx, torsoTop + 6.4, 1.9, 1.9, '#ffd166'); px(sho[0] + bx + .6, torsoTop + 7.6, .7, .7, '#8a5a1e'); }); // sinos
  } else {
    for (let i = 0; i < 5; i++) px(sho[0] + 2.4, torsoTop + 2 + i * 1.7, 2.8, 1.2, '#79b34d'); // barriga
    for (let i = 0; i < 7; i++) px(sho[0] - 6.4, torsoTop + i * 1.5, 1.8, 1, C.dark); // espinhos costas
  }
  // ---- membros da frente ----
  pline(hip[0] + 1.8, hip[1], kneeF[0], kneeF[1], 3.9, C.main);
  pline(kneeF[0], kneeF[1], footF[0], footF[1] - 1.4, 3.4, C.main);
  boot(footF[0], footF[1], C.shoe);
  pline(sho[0] + 2, sho[1] + 1, elbF[0], elbF[1], 3.3, C.main);
  pline(elbF[0], elbF[1], fistF[0], fistF[1], 3, C.main);
  fist(fistF[0], fistF[1], C.skin);
  if (f.type !== 'santa') { // garras
    px(fistF[0] + 1.4, fistF[1] - 1.7, 2.2, .8, '#e8ddc9');
    px(fistF[0] + 1.7, fistF[1] - .4, 2.4, .8, '#e8ddc9');
    px(fistF[0] + 1.4, fistF[1] + .9, 2.2, .8, '#e8ddc9');
  }
  // guarda
  if (f.state === 'block') {
    px(11.6, -30, 1.5, 17, 'rgba(155,231,255,.9)');
    px(13.4, -28, 1, 13, 'rgba(155,231,255,.45)');
    px(10, -24, 1.2, 6, 'rgba(255,255,255,.8)');
  }
  // ---- cabeça pixelada ----
  const [hx, hy] = head;
  const headRows = [[-3, 6.4], [-4, 8.4], [-4.6, 9.6], [-4.6, 9.6], [-4.2, 9.2], [-3.4, 8], [-2.2, 6]];
  headRows.forEach(([off, w], i) => {
    px(hx + off - .38, hy - 4 + i * 1.28, .76, 1.34, OUT);
    px(hx + off + w - .38, hy - 4 + i * 1.28, .76, 1.34, OUT);
    px(hx + off, hy - 4 + i * 1.28, w, 1.34, C.skin);
  });
  px(hx - 4.4, hy - 1.4, 1.8, 4.6, C.skinD); // sombra
  if (f.type === 'santa') {
    // barba branca grande
    const beard = [[-2.6, 8.6], [-2.2, 9.4], [-1.4, 8.8], [-.4, 7.4], [.6, 5.6], [1.6, 3.6]];
    beard.forEach(([off, w], i) => { px(hx + off, hy + 2.6 + i * 1.5, w, 1.56, C.hair); px(hx + off, hy + 2.6 + i * 1.5, 1.3, 1.56, C.hairD); });
    px(hx + 2.6, hy + 1.6, 4.6, 1.7, '#ffffff'); // bigode
    px(hx + 4.8, hy - .4, 1.7, 1.7, '#e87a5a'); // nariz
    if (ko) { px(hx + 2.4, hy - 2.2, 2.4, .8, '#26221f'); px(hx + 3.2, hy - 3, .8, 2.4, '#26221f'); }
    else px(hx + 3.2, hy - 2, 1.2, 1.7, '#26221f'); // olho
    px(hx + 2.2, hy - 3.4, 2.8, 1, '#ffffff'); // sobrancelha
    px(hx + .6, hy + .8, 2, 1.6, '#f2a18a'); // bochecha
    // gorro caído p/ trás
    px(hx - 5, hy - 6.4, 10.6, 2.4, '#ffffff');
    for (let i = 0; i < 5; i++) px(hx - 4.6 - i * 1.15, hy - 8.4 - i * .85, 9.6 - i * 1.2, 2.1, i % 2 ? '#b31b2e' : '#d62839');
    px(hx - 11.6, hy - 13.4, 3.2, 3.2, '#ffffff'); // pompom
  } else if (f.type === 'krampus') {
    // chifres curvos em degraus
    for (let i = 0; i < 6; i++) {
      px(hx - 4.6 - Math.sin(i * .62) * 3.4, hy - 4.4 - i * 1.5, 2, 1.7, i % 2 ? '#c9b183' : '#e3d0a4');
      px(hx + 3.4 + Math.sin(i * .62) * 3.2, hy - 4.8 - i * 1.5, 2, 1.7, i % 2 ? '#c9b183' : '#e3d0a4');
    }
    px(hx - 6.4, hy - 1.8, 2.4, 1.4, C.skinD); // orelha
    px(hx + 2.6, hy - 2.4, 3.6, 1.1, C.hairD); // sobrancelha brava
    px(hx + 3.6, hy - 1.2, 1.7, 1.5, '#ff3b30'); // olho vermelho
    px(hx + 4.1, hy - .9, .7, .7, '#ffe08a');
    px(hx + 3.4, hy + 1.6, 4.4, 2.4, C.skinD); // focinho
    px(hx + 6.8, hy + 1.9, 1.2, 1, '#2b1e29'); // narina
    px(hx + 3, hy + 4.2, 4.8, 1.1, '#3a1414'); // boca
    px(hx + 3.8, hy + 5.2, 1.1, 2, '#ffffff'); // presa
    px(hx + 6.4, hy + 5.2, 1.1, 1.6, '#ffffff');
    if (f.state !== 'hit' && !ko) px(hx + 5.2, hy + 5.4 + Math.sin(t * 6) * .5, 1.7, 3.2, '#c94f7c'); // língua
    for (let i = 0; i < 4; i++) px(hx - 3.4, hy + 3.6 + i * 1.5, 3.4 - i * .6, 1.5, C.hair); // barba escura
  } else {
    // focinho + sorriso malvado
    px(hx + 2.8, hy + 1.2, 5, 3.4, C.skinD);
    px(hx + 3, hy + 3.4, 4.8, 1.1, '#274d15');
    px(hx + 3.6, hy + 4.4, 1.1, 1.8, '#ffffff');
    px(hx + 6.2, hy + 4.4, 1.1, 1.8, '#ffffff');
    px(hx + 6.9, hy + 1.6, 1.1, 1, '#274d15');
    px(hx + 2.4, hy - 3.6, 4, 1.2, C.hairD); // sobrancelha
    px(hx + 3.4, hy - 2.2, 2, 1.8, '#ffd94d'); // olho amarelo
    px(hx + 4.1, hy - 1.9, .8, 1.2, '#1d2b12');
    for (let i = 0; i < 5; i++) px(hx - 5.4, hy - 3.4 + i * 1.9, 1.9, 1.1, C.dark); // pelo espetado
    // gorro torto roubado
    px(hx - 5, hy - 6.2, 10.4, 2.2, '#ffffff');
    for (let i = 0; i < 5; i++) px(hx - 3.8 + i * 1.5, hy - 8.2 - i * .8, 8.6 - i * 1.1, 2, i % 2 ? '#b31b2e' : '#d62839');
    px(hx + 4.6, hy - 13, 3, 3, '#ffffff');
  }
  ctx.restore();
}

function pixelText(text, x, y, size, fill, align) {
  ctx.save();
  ctx.font = '900 ' + size + 'px "Courier New",monospace';
  ctx.textAlign = align || 'center';
  ctx.fillStyle = '#120e1e';
  ctx.fillText(text, x + 3, y + 3);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}
function drawSpecialFx(sp) {
  const t = sp.t / sp.dur;
  const dir = sp.who.face;
  if (t < .14) { ctx.fillStyle = `rgba(255,244,200,${.8 * (1 - t / .14)})`; ctx.fillRect(0, 0, W, H); }
  // linhas de velocidade pixeladas
  ctx.fillStyle = sp.who.type === 'santa' ? 'rgba(255,209,102,.5)' : (sp.who.type === 'krampus' ? 'rgba(255,93,93,.5)' : 'rgba(143,227,136,.5)');
  for (let i = 0; i < 9; i++) {
    const y = 70 + i * 48 + ((elapsed * 260 + i * 37) % 23);
    const x = dir > 0 ? ((elapsed * 900 + i * 173) % (W + 240)) - 240 : W - ((elapsed * 900 + i * 173) % (W + 240)) + 60;
    ctx.fillRect(x, y, 150, 7);
  }
  if (sp.who.type === 'santa') {
    // trenó pixelado atravessando + presentes explosivos
    const sx = dir > 0 ? -300 + t * (W + 620) : W + 300 - t * (W + 620);
    const sy = 236 + Math.round(Math.sin(t * 12) * 3) * 5;
    ctx.save(); ctx.translate(Math.round(sx / 5) * 5, sy); ctx.scale(dir, 1);
    const P = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x * 5, y * 5, w * 5, h * 5); };
    for (let i = 0; i < 2; i++) { // renas
      const rx = 24 + i * 15, ry = Math.round(Math.sin(t * 26 + i * 2)) * 1.4;
      P(rx, ry, 11, 5, '#8a5a2b'); P(rx + 10, ry - 4, 5, 4, '#8a5a2b');
      P(rx + 14.6, ry - 2.6, 1.6, 1.6, '#e63946');
      P(rx + 9, ry - 8, 1.4, 4.4, '#d9c8a3'); P(rx + 6.6, ry - 7, 2.8, 1.2, '#d9c8a3');
      const gl = Math.sin(t * 30 + i * 2) * 2.4;
      P(rx + 7 + gl, ry + 5, 1.8, 5, '#6e4520'); P(rx + 1 - gl, ry + 5, 1.8, 5, '#6e4520');
    }
    P(12, 1, 12, 1, '#ffd166');
    P(-16, 2, 26, 5, '#b31b2e'); P(-18, -2, 5, 5, '#b31b2e'); P(8, -1, 4, 4, '#8f1424');
    P(-19, 8, 34, 1.4, '#ffd166');
    P(-11, -6, 9, 8, '#8a5a2b'); P(-8, -10, 4, 4, '#2a9d8f'); P(-6.6, -10, 1.2, 4, '#ffd166');
    ctx.restore();
    if (t > .34) for (let i = 0; i < 9; i++) {
      const gt = Math.min(1, (t - .34) * 2.4 - i * .045);
      if (gt <= 0) continue;
      const gx = Math.round((sp.foe.x + Math.sin(i * 2.7) * 78) / 6) * 6;
      const gy = Math.round((-30 + gt * (sp.foe.y - 40)) / 6) * 6;
      ctx.fillStyle = ['#e63946', '#2a9d8f', '#f4a261', '#9b5de5'][i % 4];
      ctx.fillRect(gx - 15, gy - 15, 30, 30);
      ctx.fillStyle = '#ffd166'; ctx.fillRect(gx - 3, gy - 15, 6, 30); ctx.fillRect(gx - 15, gy - 3, 30, 6);
    }
  } else {
    // projéteis pixelados com rastro
    for (let i = 0; i < 12; i++) {
      const pt = Math.max(0, Math.min(1, t * 1.7 - i * .055));
      if (pt <= 0) continue;
      const px2 = sp.who.x + (sp.foe.x - sp.who.x) * pt;
      const py = sp.who.y - 120 + Math.sin(pt * 9 + i * 1.8) * 54 + (i % 3 - 1) * 36;
      for (let s2 = 3; s2 >= 0; s2--) {
        const bx = Math.round((px2 - dir * s2 * 17) / 6) * 6, by = Math.round(py / 6) * 6;
        const sz = 26 - s2 * 5 - i * .5;
        ctx.fillStyle = s2 === 0
          ? (sp.who.type === 'krampus' ? '#ff7b3d' : '#79b34d')
          : 'rgba(255,160,80,.4)';
        ctx.fillRect(bx - sz / 2, by - sz / 2, sz, sz);
      }
      ctx.fillStyle = sp.who.type === 'krampus' ? '#ffe08a' : '#d9f2c0';
      ctx.fillRect(Math.round(px2 / 6) * 6 - 6, Math.round(py / 6) * 6 - 6, 12, 12);
    }
  }
}
function drawFightHud() {
  const p = fight.p, e = fight.e;
  const barW = 378, barH = 26, y = 24;
  function hpBar(f, x, flip) {
    ctx.save(); ctx.translate(x, y); if (flip) ctx.scale(-1, 1);
    // moldura inclinada estilo SF
    ctx.fillStyle = '#120e1e';
    ctx.beginPath(); ctx.moveTo(-4, -4); ctx.lineTo(barW + 4, -4); ctx.lineTo(barW - 16, barH + 4); ctx.lineTo(-4, barH + 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f4f6ff';
    ctx.beginPath(); ctx.moveTo(-1, -1); ctx.lineTo(barW + 1, -1); ctx.lineTo(barW - 17, barH + 1); ctx.lineTo(-1, barH + 1); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c81e2e'; // fundo = dano
    ctx.beginPath(); ctx.moveTo(2, 2); ctx.lineTo(barW - 2, 2); ctx.lineTo(barW - 20, barH - 2); ctx.lineTo(2, barH - 2); ctx.closePath(); ctx.fill();
    const pct = Math.max(0, f.hp / 100);
    if (pct > 0) {
      ctx.fillStyle = '#ffd81e'; // vida amarela SF
      const fw = (barW - 24) * pct;
      ctx.beginPath(); ctx.moveTo(2, 2); ctx.lineTo(2 + fw, 2); ctx.lineTo(2 + fw - 15, barH - 2); ctx.lineTo(2, barH - 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff3a0'; ctx.fillRect(2, 2, fw, 6);
      ctx.fillStyle = '#e8a812'; ctx.fillRect(2, barH - 8, fw - 10, 6);
    }
    ctx.restore();
    pixelText(fighterName(f), flip ? x : x + 2, y + barH + 24, 21, '#ffffff', flip ? 'right' : 'left');
    for (let i = 0; i < 2; i++) { // rounds vencidos
      const px2 = flip ? x - 20 - i * 28 : x + 4 + i * 28;
      ctx.fillStyle = '#120e1e'; ctx.fillRect(px2 - 2, y + barH + 32, 20, 20);
      ctx.fillStyle = f.wins > i ? '#ffd166' : 'rgba(255,255,255,.28)';
      ctx.fillRect(px2, y + barH + 34, 16, 16);
      if (f.wins > i) { ctx.fillStyle = '#fff3c4'; ctx.fillRect(px2 + 3, y + barH + 37, 5, 5); }
    }
  }
  hpBar(p, 24, false);
  hpBar(e, W - 24, true);
  // timer central
  ctx.fillStyle = '#120e1e'; ctx.fillRect(W / 2 - 42, 14, 84, 62);
  ctx.fillStyle = '#f4f6ff'; ctx.fillRect(W / 2 - 38, 18, 76, 54);
  ctx.fillStyle = '#1a1440'; ctx.fillRect(W / 2 - 34, 22, 68, 46);
  pixelText(String(Math.max(0, Math.ceil(fight.timer))),
    W / 2, 60, 42, fight.timer <= 10 && fight.phase === 'fight' ? '#ff5d5d' : '#ffd81e');
  // barra de especial segmentada
  function meterBar(f, x, flip) {
    const mw = 312, my = H - 34, seg = 10;
    ctx.save(); ctx.translate(x, my); if (flip) ctx.scale(-1, 1);
    ctx.fillStyle = '#120e1e'; ctx.fillRect(-3, -3, mw + 6, 24);
    ctx.fillStyle = '#241a4d'; ctx.fillRect(0, 0, mw, 18);
    const filled = Math.round(f.meter / 100 * seg);
    for (let i = 0; i < seg; i++) {
      if (i >= filled) break;
      ctx.fillStyle = f.meter >= 100
        ? (Math.sin(elapsed * 14) > 0 ? '#ffd166' : '#fff3c4')
        : (i < 5 ? '#3d9bdc' : '#7b2ff7');
      ctx.fillRect(3 + i * (mw / seg), 3, mw / seg - 5, 12);
    }
    ctx.restore();
    pixelText(f.meter >= 100 ? (f.isPlayer ? 'SUPER PRONTO! A+S+Z+X' : 'SUPER PRONTO!') : 'SUPER',
      flip ? x : x + 2, my - 9, 16, f.meter >= 100 ? '#ffd166' : '#cfd8ff', flip ? 'right' : 'left');
  }
  meterBar(p, 24, false);
  meterBar(e, W - 24, true);
  // anúncio ROUND / FIGHT / K.O. gigante pixelado
  if (fight.announce) {
    const clean = fight.announce.replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/gu, '').trim() || fight.announce;
    const isKo = clean.includes('K.O');
    const pop = fight.phase === 'intro' ? 1 + Math.max(0, .4 - fight.phaseT * .8) : 1;
    ctx.save();
    ctx.translate(W / 2, H / 2 - 40); ctx.scale(pop, pop);
    ctx.font = '900 ' + (isKo ? 118 : 76) + 'px "Courier New",monospace';
    const tw = ctx.measureText(clean).width;
    if (tw > W - 60) ctx.scale((W - 60) / tw, (W - 60) / tw);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#120e1e'; ctx.fillText(clean, 6, 6);
    ctx.fillStyle = '#c81e2e'; ctx.fillText(clean, 3, 3);
    ctx.fillStyle = isKo ? '#ffdf3d' : '#ffffff'; ctx.fillText(clean, 0, 0);
    ctx.restore();
  }
  if (fight.sub && fight.subT > 0) {
    ctx.save(); ctx.globalAlpha = Math.min(1, fight.subT);
    pixelText(fight.sub.replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/gu, '').trim(), W / 2, H / 2 + 26, 26, '#ffffff');
    ctx.restore();
  }
  const comboF = fight.p.combo >= 2 ? fight.p : (fight.e.combo >= 2 ? fight.e : null);
  if (comboF && fight.phase === 'fight') {
    pixelText(comboF.combo + ' HITS!', comboF.isPlayer ? 36 : W - 36, 168, 34, '#ffd166',
      comboF.isPlayer ? 'left' : 'right');
  }
}
function drawFight() {
  if (!pixelBg) pixelBg = makePixelBg();
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (shake > 0) ctx.translate(Math.round((Math.random() - .5) * shake / 3) * 3, Math.round((Math.random() - .5) * shake / 3) * 3);
  // parallax leve conforme o centro da luta
  const cam = Math.max(-26, Math.min(26, ((fight.p.x + fight.e.x) / 2 - W / 2) * .07));
  ctx.drawImage(pixelBg, -80 - cam, 0, 1120, 540);
  // pinheiros da frente (parallax maior)
  ctx.fillStyle = '#0d3a20';
  [[-cam * 1.8 - 6], [W - 54 - cam * 1.8]].forEach(([tx]) => {
    for (let i = 0; i < 5; i++) {
      const w = 74 - i * 13, y = ARENA_FLOOR + 16 - i * 34;
      ctx.fillRect(tx + (74 - w) / 2, y - 34, w, 36);
      ctx.fillStyle = '#eef3ff'; ctx.fillRect(tx + (74 - w) / 2, y - 34, w, 5);
      ctx.fillStyle = '#0d3a20';
    }
    ctx.fillStyle = '#ffd166'; ctx.fillRect(tx + 32, ARENA_FLOOR - 172, 9, 9);
    ctx.fillStyle = '#0d3a20';
  });
  const order = fight.p.state === 'hit' ? [fight.p, fight.e] : [fight.e, fight.p];
  order.forEach(drawPixelFighter);
  if (fight.special) drawSpecialFx(fight.special);
  // partículas quadradas (impacto pixelado)
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
    ctx.fillStyle = p.color;
    const s = p.life > .5 ? 9 : 6;
    ctx.fillRect(Math.round(p.x / 3) * 3 - s / 2, Math.round(p.y / 3) * 3 - s / 2, s, s);
  }
  ctx.globalAlpha = 1;
  // neve quadradinha
  ctx.fillStyle = '#ffffff';
  for (const fl of snow) {
    ctx.globalAlpha = .45 + fl.r * .16;
    const s = fl.r > 2.4 ? 5 : 3;
    ctx.fillRect(Math.round(fl.x / 3) * 3, Math.round(fl.y / 3) * 3, s, s);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  ctx.imageSmoothingEnabled = true;
  drawFightHud();
}


/* ---------- loop ---------- */
let last = performance.now();
function loop(now) {
  const dt = Math.min(.033, (now - last) / 1000);
  last = now;
  if (state === 'fight' && fight) { updateFight(dt); drawFight(); }
  else { update(dt); draw(); }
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
  startFight, get fight() { return fight; },
  fightAttack: k => doAttack(fight && fight.p, k),
  fightSpecial: () => trySpecial(fight && fight.p),
  setMeter: v => { if (fight) fight.p.meter = v; },
  setEnemyHp: v => { if (fight) fight.e.hp = v; },
  setTime: s => { timeLeft = s; }
};
