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
    blocking: false, walkPh: 0, flash: 0, aiT: 0, aiPlan: 'approach', combo: 0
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
  att.combo++;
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
  return { move, jump, speed: (villainType === 'krampus' ? 238 : 218) * Math.min(1.5, diff) };
}

/* ---------- atualização da luta ---------- */
function updateFighter(f, foe, ctrl, dt) {
  f.stateT += dt;
  f.flash = Math.max(0, f.flash - dt);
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
      const dx = (foe.x - f.x) * f.face;
      const dy = Math.abs((foe.y - 84) - (f.y - 84));
      if (dx > 8 && dx < atk.range + 34 && dy < 104 && foe.state !== 'ko') {
        f.hitDone = true;
        applyHit(f, foe, atk);
      }
    }
    if (t >= atk.startup + atk.active + atk.recover) { f.state = 'idle'; f.stateT = 0; f.attack = null; }
    f.vx *= Math.pow(.001, dt);
  } else if (f.state === 'hit' || f.state === 'block') {
    if (f.stateT > (f.state === 'hit' ? .3 : .22)) { f.state = 'idle'; f.stateT = 0; }
    f.vx *= Math.pow(.01, dt);
  } else {
    // livre: andar / pular / defender
    f.blocking = !!ctrl.block && grounded;
    if (f.blocking) { f.state = 'block'; f.vx *= Math.pow(.001, dt); }
    else {
      if (f.state === 'block') f.state = 'idle';
      const sp = ctrl.speed || 262;
      f.vx = ctrl.move * sp;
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
  if (f.y >= ARENA_FLOOR) { f.y = ARENA_FLOOR; f.vy = 0; if (f.state === 'jump') f.state = 'idle'; }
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
    speed: 268
  };
  if (p.y < ARENA_FLOOR - 4) fight.jumpBuffer = 0;
  const eCtrl = aiControl(e, p, dt);
  updateFighter(p, e, pCtrl, dt);
  updateFighter(e, p, eCtrl, dt);
  // corpos não se atravessam
  const minGap = 58;
  if (Math.abs(p.x - e.x) < minGap && Math.abs(p.y - e.y) < 90) {
    const push = (minGap - Math.abs(p.x - e.x)) / 2 * (p.x < e.x ? -1 : 1);
    p.x = Math.max(52, Math.min(W - 52, p.x + push));
    e.x = Math.max(52, Math.min(W - 52, e.x - push));
  }
  if (e.state === 'idle' || e.state === 'walk') p.combo = 0;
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

/* ---------- desenho da luta ---------- */
function limb(x1, y1, x2, y2, w, color) {
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}
function drawFighter(f) {
  const t = elapsed;
  const ko = f.state === 'ko';
  const koFall = ko ? Math.min(1, f.stateT * 2.4) : 0;
  const bounce = f.state === 'idle' ? Math.sin(t * 5 + (f.isPlayer ? 0 : 2)) * 3.4 : 0;
  const walkBob = f.state === 'walk' ? Math.abs(Math.sin(f.walkPh)) * 4 : 0;
  ctx.save();
  // sombra
  ctx.fillStyle = 'rgba(20,30,70,.35)';
  ctx.beginPath(); ctx.ellipse(f.x, ARENA_FLOOR + 8, 46 - Math.min(20, (ARENA_FLOOR - f.y) * .12), 9, 0, 0, 6.29); ctx.fill();
  ctx.translate(f.x, f.y + bounce - walkBob);
  ctx.scale(f.face * 1.32, 1.32);
  if (ko) { ctx.rotate(-koFall * 1.42); ctx.translate(0, -koFall * 6); }
  if (f.flash > 0) ctx.globalAlpha = .55 + .45 * Math.sin(t * 70);
  const hitLean = f.state === 'hit' ? -.22 : 0;
  ctx.rotate(hitLean);

  // pose dos membros
  let armF = [16, -86, 34, -66], armB = [-14, -86, -30, -68];   // ombro->mão
  let legF = [8, -46, 20, -4], legB = [-8, -46, -20, -4];       // quadril->pé
  if (f.state === 'walk') {
    const s = Math.sin(f.walkPh) * 17;
    legF = [8, -46, 10 + s, -3]; legB = [-8, -46, -10 - s, -3];
    armF = [16, -86, 30 - s * .5, -64]; armB = [-14, -86, -28 + s * .5, -66];
  } else if (f.state === 'jump') {
    legF = [8, -46, 26, -22]; legB = [-8, -46, -14, -18];
    armF = [16, -86, 36, -104]; armB = [-14, -86, -32, -100];
  } else if (f.state === 'block') {
    armF = [16, -86, 30, -92]; armB = [-6, -88, 26, -70];
    legF = [8, -46, 24, -3]; legB = [-8, -46, -24, -3];
  } else if (f.state === 'hit') {
    armF = [16, -86, 26, -108]; armB = [-14, -86, -38, -96];
    legF = [8, -46, 18, -3]; legB = [-8, -46, -26, -3];
  } else if (f.state === 'special') {
    const up = Math.min(1, f.stateT * 5);
    armF = [16, -86, 34, -86 - 44 * up]; armB = [-14, -86, -34, -86 - 44 * up];
    legF = [8, -46, 24, -3]; legB = [-8, -46, -24, -3];
  } else if (f.state === 'attack' && f.attack) {
    const atk = f.attack, tt = f.stateT;
    const ext = tt < atk.startup ? (tt / atk.startup) * .35
      : tt < atk.startup + atk.active ? 1
      : Math.max(0, 1 - (tt - atk.startup - atk.active) / atk.recover);
    if (f.attackKey === 'a' || f.attackKey === 's') {
      const reach = (f.attackKey === 's' ? 62 : 52) * ext;
      armF = [16, -88, 16 + reach, -88 - (f.attackKey === 's' ? 4 : 0)];
      armB = [-14, -86, -30, -70];
      ctx.rotate(ext * .13);
    } else {
      const reach = (f.attackKey === 'x' ? 66 : 56) * ext;
      const height = f.attackKey === 'x' ? -72 : -48;
      legF = [8, -46, 8 + reach, -46 + (height + 46) * ext];
      armF = [16, -86, 6, -64]; armB = [-14, -86, -36, -92];
      ctx.rotate(-ext * .16);
    }
  }

  const C = f.type === 'santa'
    ? { body: '#d62839', dark: '#a51c2c', skin: '#f6c79b', leg: '#b31b2e', shoe: '#26221f' }
    : f.type === 'krampus'
      ? { body: '#3a2a33', dark: '#2a1e26', skin: '#6e4a3f', leg: '#3a2a33', shoe: '#17121a' }
      : { body: '#4c8a2f', dark: '#3c7024', skin: '#5da23a', leg: '#4c8a2f', shoe: '#3c7024' };

  // membro de trás
  limb(armB[0], armB[1], armB[2], armB[3], 13, C.dark);
  limb(legB[0], legB[1], legB[2], legB[3], 14, C.dark);
  ctx.fillStyle = C.shoe;
  ctx.beginPath(); ctx.ellipse(legB[2] + 4, legB[3] - 1, 11, 5.5, 0, 0, 6.29); ctx.fill();

  // torso
  ctx.fillStyle = C.body;
  ctx.beginPath(); ctx.ellipse(0, -70, 27, 34, 0, 0, 6.29); ctx.fill();
  if (f.type === 'santa') {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(9, -64, 14, 24, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#26221f'; ctx.fillRect(-26, -52, 52, 10);
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.6; ctx.strokeRect(-7, -53, 15, 12);
    // saco nas costas
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath(); ctx.ellipse(-30, -76, 16, 20, .3, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#2a9d8f'; ctx.fillRect(-40, -100, 12, 12);
  } else if (f.type === 'krampus') {
    ctx.fillStyle = '#57404e';
    ctx.beginPath(); ctx.ellipse(7, -62, 15, 23, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#9aa3b2'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(-20, -84); ctx.quadraticCurveTo(2, -70, 22, -84); ctx.stroke();
    ctx.fillStyle = '#ffd166';
    [-11, 2, 14].forEach(bx => { ctx.beginPath(); ctx.arc(bx, -75 - Math.abs(bx) * .3, 4.6, 0, 6.29); ctx.fill(); });
  } else {
    ctx.fillStyle = '#79b34d';
    ctx.beginPath(); ctx.ellipse(7, -62, 14, 22, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#3c7024'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * 6.28;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 23, -70 + Math.sin(a) * 30);
      ctx.lineTo(Math.cos(a) * 31, -70 + Math.sin(a) * 38);
      ctx.stroke();
    }
  }

  // perna e braço da frente
  limb(legF[0], legF[1], legF[2], legF[3], 15, C.leg);
  ctx.fillStyle = C.shoe;
  ctx.beginPath(); ctx.ellipse(legF[2] + 5, legF[3] - 1, 12, 6, 0, 0, 6.29); ctx.fill();
  limb(armF[0], armF[1], armF[2], armF[3], 14, C.body);
  // mão / garra
  ctx.fillStyle = C.skin;
  ctx.beginPath(); ctx.arc(armF[2], armF[3], 8, 0, 6.29); ctx.fill();
  if (f.type !== 'santa') {
    ctx.strokeStyle = f.type === 'krampus' ? '#e8ddc9' : '#3c7024'; ctx.lineWidth = 2.8;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(armF[2] + 5, armF[3] + i * 4);
      ctx.lineTo(armF[2] + 15, armF[3] + i * 6.4);
      ctx.stroke();
    }
  }
  ctx.fillStyle = C.skin;
  ctx.beginPath(); ctx.arc(armB[2], armB[3], 7.4, 0, 6.29); ctx.fill();

  // guarda visual
  if (f.state === 'block') {
    ctx.strokeStyle = 'rgba(155,231,255,.85)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(24, -78, 34, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(155,231,255,.35)'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.arc(24, -78, 34, -1.1, 1.1); ctx.stroke();
  }

  // cabeça
  const hx = 5, hy = -116;
  ctx.fillStyle = C.skin;
  ctx.beginPath(); ctx.arc(hx, hy, 17, 0, 6.29); ctx.fill();
  if (f.type === 'santa') {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(hx + 8, hy + 15, 14, 18, -.25, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(hx, hy + 9, 13, 10, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#26221f'; ctx.beginPath(); ctx.arc(hx + 9, hy - 3, 2.5, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#f2a18a'; ctx.beginPath(); ctx.arc(hx + 15, hy + 3, 5, 0, 6.29); ctx.fill();
    if (ko) { // olhinho X
      ctx.strokeStyle = '#26221f'; ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(hx + 5, hy - 7); ctx.lineTo(hx + 13, hy + 1);
      ctx.moveTo(hx + 13, hy - 7); ctx.lineTo(hx + 5, hy + 1);
      ctx.stroke();
    }
    ctx.fillStyle = '#d62839';
    ctx.beginPath();
    ctx.moveTo(hx - 15, hy - 10); ctx.quadraticCurveTo(hx, hy - 38, hx + 28, hy - 24);
    ctx.quadraticCurveTo(hx + 37, hy - 17, hx + 27, hy - 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; rr(hx - 17, hy - 15, 38, 10, 5); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + 31, hy - 18, 7.6, 0, 6.29); ctx.fill();
  } else if (f.type === 'krampus') {
    ctx.strokeStyle = '#d9c8a3'; ctx.lineWidth = 6.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx - 9, hy - 12); ctx.quadraticCurveTo(hx - 30, hy - 30, hx - 21, hy - 46); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx + 12, hy - 14); ctx.quadraticCurveTo(hx + 30, hy - 36, hx + 17, hy - 48); ctx.stroke();
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath(); ctx.arc(hx + 9, hy - 4, 3.5, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + 18, hy - 3, 3, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(hx + 6, hy + 9); ctx.lineTo(hx + 11, hy + 17); ctx.lineTo(hx + 15, hy + 9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c94f7c';
    ctx.beginPath(); ctx.ellipse(hx + 16, hy + 15 + Math.sin(t * 6) * 2, 4.4, 8.6, .3, 0, 6.29); ctx.fill();
  } else {
    ctx.fillStyle = '#5da23a';
    ctx.beginPath(); ctx.ellipse(hx + 13, hy + 7, 12, 8.6, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#274d15'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(hx + 11, hy + 5, 8.6, .15, 2.2); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(hx + 16, hy + 10); ctx.lineTo(hx + 19, hy + 17); ctx.lineTo(hx + 22, hy + 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.ellipse(hx + 8, hy - 5, 5, 3.7, -.3, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#1d2b12'; ctx.beginPath(); ctx.arc(hx + 9.6, hy - 5, 2, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#274d15'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(hx, hy - 12); ctx.lineTo(hx + 15, hy - 9); ctx.stroke();
    ctx.fillStyle = '#d62839';
    ctx.beginPath();
    ctx.moveTo(hx - 13, hy - 11); ctx.quadraticCurveTo(hx, hy - 40, hx + 32, hy - 27);
    ctx.quadraticCurveTo(hx + 40, hy - 20, hx + 30, hy - 11); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; rr(hx - 15, hy - 16, 36, 9.4, 4.7); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + 34, hy - 20, 7.2, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}
function drawSpecialFx(sp) {
  const t = sp.t / sp.dur;
  const dir = sp.who.face;
  // flash de abertura
  if (t < .16) { ctx.fillStyle = `rgba(255,240,200,${.75 * (1 - t / .16)})`; ctx.fillRect(0, 0, W, H); }
  // raios de fundo
  ctx.save();
  ctx.globalAlpha = .16 + .1 * Math.sin(elapsed * 30);
  ctx.fillStyle = sp.who.type === 'santa' ? '#ffd166' : (sp.who.type === 'krampus' ? '#ff5d5d' : '#8fe388');
  for (let i = 0; i < 7; i++) {
    const y = 60 + i * 62 + Math.sin(elapsed * 9 + i) * 8;
    ctx.fillRect(0, y, W, 13);
  }
  ctx.restore();
  if (sp.who.type === 'santa') {
    // trenó + renas atravessando a tela
    const sx = dir > 0 ? -260 + t * (W + 560) : W + 260 - t * (W + 560);
    const sy = 250 + Math.sin(t * 12) * 16;
    ctx.save(); ctx.translate(sx, sy); ctx.scale(dir, 1);
    for (let i = 0; i < 2; i++) {
      const rx = 130 + i * 78, ry = Math.sin(t * 26 + i * 2) * 7;
      ctx.fillStyle = '#8a5a2b';
      ctx.beginPath(); ctx.ellipse(rx, ry, 34, 17, 0, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.ellipse(rx + 36, ry - 15, 13, 10, .4, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.arc(rx + 48, ry - 11, 4.6, 0, 6.29); ctx.fill();
      ctx.strokeStyle = '#d9c8a3'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(rx + 30, ry - 22); ctx.lineTo(rx + 20, ry - 42);
      ctx.moveTo(rx + 24, ry - 32); ctx.lineTo(rx + 10, ry - 36); ctx.stroke();
      ctx.strokeStyle = '#6e4520'; ctx.lineWidth = 6;
      const gallop = Math.sin(t * 30 + i * 2) * 14;
      ctx.beginPath(); ctx.moveTo(rx + 18, ry + 12); ctx.lineTo(rx + 30 + gallop, ry + 34); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(rx - 18, ry + 12); ctx.lineTo(rx - 30 - gallop, ry + 34); ctx.stroke();
    }
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(60, 4); ctx.lineTo(112, -2); ctx.stroke();
    ctx.fillStyle = '#b31b2e';
    ctx.beginPath();
    ctx.moveTo(-88, 8); ctx.quadraticCurveTo(-40, 34, 46, 22); ctx.lineTo(66, -6); ctx.lineTo(40, -2);
    ctx.quadraticCurveTo(-30, 8, -70, -12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-96, 30); ctx.quadraticCurveTo(0, 46, 78, 28); ctx.stroke();
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath(); ctx.ellipse(-34, -16, 26, 22, .2, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#2a9d8f'; ctx.fillRect(-52, -42, 17, 17);
    ctx.fillStyle = '#ffd166'; ctx.fillRect(-45, -42, 4, 17);
    ctx.restore();
    // presentes explosivos caindo no alvo
    if (t > .34) {
      for (let i = 0; i < 9; i++) {
        const gt = Math.min(1, (t - .34) * 2.4 - i * .045);
        if (gt <= 0) continue;
        const gx = sp.foe.x + Math.sin(i * 2.7) * 74;
        const gy = -30 + gt * (sp.foe.y - 40);
        drawGift({ x: gx, y: gy, rot: gt * 6 + i, color: ['#e63946', '#2a9d8f', '#f4a261', '#9b5de5'][i % 4] });
      }
    }
  } else {
    // projéteis do vilão: correntes de fogo / enfeites verdes
    for (let i = 0; i < 12; i++) {
      const pt = Math.max(0, Math.min(1, t * 1.7 - i * .055));
      if (pt <= 0) continue;
      const px = sp.who.x + (sp.foe.x - sp.who.x) * pt;
      const py = sp.who.y - 110 + Math.sin(pt * 9 + i * 1.8) * 52 + (i % 3 - 1) * 34;
      ctx.save();
      ctx.globalAlpha = .95;
      ctx.fillStyle = sp.who.type === 'krampus' ? '#ff7b3d' : '#79b34d';
      ctx.beginPath(); ctx.arc(px, py, 13 - i * .4, 0, 6.29); ctx.fill();
      ctx.fillStyle = sp.who.type === 'krampus' ? '#ffd166' : '#d9f2c0';
      ctx.beginPath(); ctx.arc(px, py, 6.4, 0, 6.29); ctx.fill();
      ctx.restore();
    }
  }
}
function drawFightHud() {
  const p = fight.p, e = fight.e;
  const barW = 372, barH = 24, y = 26;
  function hpBar(f, x, flip) {
    ctx.save();
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.fillStyle = 'rgba(5,9,28,.78)';
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(barW, 0); ctx.lineTo(barW - 18, barH); ctx.lineTo(0, barH);
    ctx.closePath(); ctx.fill();
    const pct = Math.max(0, f.hp / 100);
    const grad = ctx.createLinearGradient(0, 0, barW, 0);
    grad.addColorStop(0, pct > .3 ? '#5dff8f' : '#ff5d5d');
    grad.addColorStop(1, pct > .3 ? '#ffd166' : '#e63946');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(3, 3); ctx.lineTo(3 + (barW - 24) * pct, 3);
    ctx.lineTo(3 + (barW - 24) * pct - 14, barH - 3); ctx.lineTo(3, barH - 3);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffd782'; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(barW, 0); ctx.lineTo(barW - 18, barH); ctx.lineTo(0, barH);
    ctx.closePath(); ctx.stroke();
    ctx.restore();
    // nome + rounds
    ctx.font = '900 19px "Segoe UI",sans-serif';
    ctx.textAlign = flip ? 'right' : 'left';
    ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 6;
    ctx.fillStyle = '#fff';
    ctx.fillText(fighterName(f), flip ? x : x + 2, y + barH + 22);
    ctx.shadowBlur = 0;
    for (let i = 0; i < 2; i++) {
      const px = flip ? x - 12 - i * 26 : x + 12 + i * 26;
      ctx.fillStyle = f.wins > i ? '#ffd166' : 'rgba(255,255,255,.25)';
      ctx.beginPath(); ctx.arc(px, y + barH + 38, 8, 0, 6.29); ctx.fill();
      ctx.strokeStyle = '#ffd782'; ctx.lineWidth = 1.8; ctx.stroke();
    }
  }
  hpBar(p, 26, false);
  hpBar(e, W - 26, true);
  // timer
  ctx.save();
  ctx.fillStyle = 'rgba(5,9,28,.85)';
  ctx.beginPath(); ctx.arc(W / 2, 44, 34, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#ffd782'; ctx.lineWidth = 3; ctx.stroke();
  ctx.font = '900 32px "Segoe UI",sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = fight.timer <= 10 && fight.phase === 'fight' ? '#ff5d5d' : '#fff';
  ctx.fillText(Math.max(0, Math.ceil(fight.timer)), W / 2, 56);
  ctx.restore();
  // barras de especial
  function meterBar(f, x, flip) {
    const mw = 300, my = H - 30;
    ctx.save(); ctx.translate(x, my); if (flip) ctx.scale(-1, 1);
    ctx.fillStyle = 'rgba(5,9,28,.78)'; rr(0, 0, mw, 16, 8); ctx.fill();
    const pct = f.meter / 100;
    const full = f.meter >= 100;
    ctx.fillStyle = full ? (Math.sin(elapsed * 14) > 0 ? '#ffd166' : '#fff3c4') : '#5dc9ff';
    if (pct > 0) { rr(2, 2, (mw - 4) * pct, 12, 6); ctx.fill(); }
    ctx.strokeStyle = full ? '#ffd166' : 'rgba(255,255,255,.5)'; ctx.lineWidth = 2;
    rr(0, 0, mw, 16, 8); ctx.stroke();
    ctx.restore();
    ctx.font = '800 13px "Segoe UI",sans-serif';
    ctx.textAlign = flip ? 'right' : 'left';
    ctx.fillStyle = f.meter >= 100 ? '#ffd166' : 'rgba(255,255,255,.85)';
    ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 5;
    ctx.fillText(f.meter >= 100 ? (f.isPlayer ? '★ ESPECIAL PRONTO! A+S+Z+X' : '★ ESPECIAL PRONTO!') : '★ ESPECIAL',
      flip ? x : x + 2, my - 7);
    ctx.shadowBlur = 0;
  }
  meterBar(p, 26, false);
  meterBar(e, W - 26, true);
  // anúncio central
  if (fight.announce) {
    ctx.save();
    const scale = fight.phase === 'intro' ? 1 + Math.max(0, .35 - fight.phaseT) : 1;
    ctx.translate(W / 2, H / 2 - 56); ctx.scale(scale, scale);
    ctx.font = '900 58px "Segoe UI",sans-serif'; ctx.textAlign = 'center';
    const tw = ctx.measureText(fight.announce).width;
    if (tw > W - 70) ctx.scale((W - 70) / tw, (W - 70) / tw);
    ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 16;
    ctx.lineWidth = 9; ctx.strokeStyle = '#7a1020';
    ctx.strokeText(fight.announce, 0, 0);
    ctx.fillStyle = '#ffd782';
    ctx.fillText(fight.announce, 0, 0);
    ctx.restore();
  }
  if (fight.sub && fight.subT > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, fight.subT);
    ctx.font = '800 25px "Segoe UI",sans-serif'; ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 10;
    ctx.fillStyle = '#fff';
    ctx.fillText(fight.sub, W / 2, H / 2 + 4);
    ctx.restore();
  }
  if (fight.p.combo >= 3 && fight.phase === 'fight') {
    ctx.save();
    ctx.font = '900 30px "Segoe UI",sans-serif'; ctx.textAlign = 'left';
    ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 9;
    ctx.fillStyle = '#ffd166';
    ctx.fillText(fight.p.combo + ' HITS! 🔥', 34, 150);
    ctx.restore();
  }
}
function drawFight() {
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
  drawBackground();
  ctx.save(); ctx.globalAlpha = .82;
  houses.forEach(drawHouse);
  ctx.restore();
  drawTree(46, .95); drawTree(W - 42, 1.05);
  // ringue de neve
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.beginPath(); ctx.ellipse(W / 2, ARENA_FLOOR + 14, 430, 26, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(230,57,70,.75)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(W / 2, ARENA_FLOOR + 14, 430, 26, 0, 0, 6.29); ctx.stroke();
  // cordas festivas
  ctx.strokeStyle = 'rgba(255,215,130,.55)'; ctx.lineWidth = 3;
  [ARENA_FLOOR - 128, ARENA_FLOOR - 88].forEach(ry => {
    ctx.beginPath(); ctx.moveTo(30, ry); ctx.quadraticCurveTo(W / 2, ry + 17, W - 30, ry); ctx.stroke();
  });
  // lutadores (quem apanha atrás)
  const order = fight.p.state === 'hit' ? [fight.p, fight.e] : [fight.e, fight.p];
  order.forEach(drawFighter);
  if (fight.special) drawSpecialFx(fight.special);
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.6, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffffff';
  for (const fl of snow) { ctx.globalAlpha = .5 + fl.r * .14; ctx.beginPath(); ctx.arc(fl.x, fl.y, fl.r, 0, 6.29); ctx.fill(); }
  ctx.globalAlpha = 1;
  ctx.restore();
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
