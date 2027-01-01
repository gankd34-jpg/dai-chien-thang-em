import { SoundEngine } from './audio.js';
import { WebGLStage } from './webglStage.js';

const glCanvas = document.getElementById('glCanvas');
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// UI Elements
const scoreEl = document.getElementById('scoreValue');
const meterLabelEl = document.getElementById('meterLabel');
const meterTextEl = document.getElementById('meterText');
const meterFillEl = document.getElementById('meterFill');
const timerPillEl = document.getElementById('timerPill');
const timerValueEl = document.getElementById('timerValue');
const comboBadgeEl = document.getElementById('comboBadge');
const comboCountEl = document.getElementById('comboCount');
const hintToastEl = document.getElementById('hintToast');

const startOverlay = document.getElementById('startOverlay');
const resultOverlay = document.getElementById('resultOverlay');
const finalScoreEl = document.getElementById('finalScore');
const bestScoreEl = document.getElementById('bestScore');
const maxComboValEl = document.getElementById('maxComboVal');
const resultRankEl = document.getElementById('resultRank');
const resultBadgeEl = document.getElementById('resultBadge');
const resultTitleEl = document.getElementById('resultTitle');

const btnStartGame = document.getElementById('btnStartGame');
const btnPlayAgain = document.getElementById('btnPlayAgain');
const btnSwitchSandbox = document.getElementById('btnSwitchSandbox');
const btnResetFace = document.getElementById('btnResetFace');
const btnSound = document.getElementById('btnSound');
const btnUpload = document.getElementById('btnUpload');
const fileUpload = document.getElementById('fileUpload');
const btnMeme = document.getElementById('btnMeme');
const btnModeSandbox = document.getElementById('btnModeSandbox');
const btnModeChallenge = document.getElementById('btnModeChallenge');
const weaponBtns = Array.from(document.querySelectorAll('.weapon-btn'));

const HINTS = {
  punch: 'Vuốt nhanh qua mặt để TÁT, chạm thẳng để ĐẤM!',
  booger: 'Giữ để ngoáy sợi nhớt, kéo ngược như ná cao su rồi thả!',
  slipper: 'Kéo & vung tay để phi Dép Tổ Ong thật nảy tưng tưng!',
  pillow: 'Kéo gối đập thẳng vào mặt cho bay lông vũ!',
  watergun: 'Giữ vào màn hình để xịt súng nước rửa trôi vết bẩn!',
  stink: 'Chạm/giữ dí Tất Thối vào mũi để hun khói xanh & gọi ruồi!',
};

const sound = new SoundEngine();
let glStage = null;
try {
  glStage = new WebGLStage(glCanvas);
} catch (err) {
  console.error('WebGL init failed:', err);
}

// Load Photorealistic Assets
function loadImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const assets = {
  base: null,
  swollen: null,
  shocked: null,
  fist: null,
  slap: null,
  slipper: null,
  sock: null,
  ready: false,
};

Promise.all([
  loadImg('assets/brother.jpg'),
  loadImg('assets/brother_swollen.jpg'),
  loadImg('assets/brother_shocked.jpg'),
  loadImg('assets/fist.png'),
  loadImg('assets/slap.png'),
  loadImg('assets/slipper.png'),
  loadImg('assets/sock.png'),
]).then(([base, swollen, shocked, fist, slap, slipper, sock]) => {
  assets.base = base;
  assets.swollen = swollen;
  assets.shocked = shocked;
  assets.fist = fist;
  assets.slap = slap;
  assets.slipper = slipper;
  assets.sock = sock;
  assets.ready = true;
  if (glStage && base) {
    glStage.setImages(base, swollen, shocked, true);
  }
});

// Game State
const state = {
  started: false,
  mode: 'sandbox',
  weapon: 'punch',
  score: 0,
  bestScore: Number(localStorage.getItem('troll_bro_best') || 0),
  meter: 0,
  timeLeft: 30,
  combo: 0,
  maxCombo: 0,
  comboTimer: 0,
  challengeEnded: false,
  damageCount: 0,
  hurtTimer: 0,
  dizzyTime: 0,
  isCustomPhoto: false,

  // Juice & Camera
  hitStop: 0,
  slowMoTimer: 0,
  shakeTime: 0,
  shakeMag: 0,
  speedLineTimer: 0,
  snoreTimer: 2.0,
  zzzTimer: 0.7,
  stinkTick: 0,
  snotBubble: 0,
  droolLen: 0.015,

  pointer: {
    down: false,
    x: 0, y: 0,
    startX: 0, startY: 0,
    prevX: 0, prevY: 0,
    vx: 0, vy: 0,
    holdTime: 0,
    slapCooldown: 0,
    isGoldenBooger: false,
  },

  // Surface FX stored in Image UV space (0..1) so they stick to photo!
  boogers: [],
  waterDrops: [],
  flies: [],
  handprints: [],

  // World/Screen FX
  projectiles: [],
  particles: [],
  punchAnims: [],
  slapAnims: [],
  slapTrail: [],
  shockwaves: [],
  screenCracks: [],
};

let dpr = Math.min(window.devicePixelRatio || 1, 2);
let viewW = 0;
let viewH = 0;

function resizeCanvas() {
  const rect = canvas.parentElement.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewW = rect.width;
  viewH = rect.height;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  glCanvas.width = Math.round(viewW * dpr);
  glCanvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

let hintFadeTimer = null;
function setWeapon(w) {
  state.weapon = w;
  weaponBtns.forEach((b) => b.classList.toggle('active', b.dataset.weapon === w));
  hintToastEl.textContent = HINTS[w] || '';
  hintToastEl.style.opacity = '1';
  clearTimeout(hintFadeTimer);
  hintFadeTimer = setTimeout(() => {
    hintToastEl.style.opacity = '0';
  }, 2400);
  state.pointer.down = false;
  sound.stopWaterSpray();
}

weaponBtns.forEach((btn) => {
  btn.addEventListener('click', () => setWeapon(btn.dataset.weapon));
});

function setMode(mode) {
  state.mode = mode;
  btnModeSandbox.classList.toggle('active', mode === 'sandbox');
  btnModeChallenge.classList.toggle('active', mode === 'challenge');
  resultOverlay.classList.add('hidden');
  resetGameRound();
}

btnModeSandbox.addEventListener('click', () => setMode('sandbox'));
btnModeChallenge.addEventListener('click', () => setMode('challenge'));

function resetGameRound() {
  state.score = 0;
  state.meter = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.comboTimer = 0;
  state.timeLeft = 30;
  state.challengeEnded = false;
  state.damageCount = 0;
  state.hurtTimer = 0;
  state.dizzyTime = 0;

  state.boogers = [];
  state.waterDrops = [];
  state.flies = [];
  state.handprints = [];
  state.projectiles = [];
  state.punchAnims = [];
  state.slapAnims = [];
  state.shockwaves = [];
  state.screenCracks = [];

  if (glStage) glStage.reset();

  if (state.mode === 'challenge') {
    meterLabelEl.textContent = 'Độ Tỉnh Ngủ 👀';
    timerPillEl.classList.remove('hidden');
  } else {
    meterLabelEl.textContent = 'Độ Cay Cú 😤';
    timerPillEl.classList.add('hidden');
  }
  updateHUD();
}

btnResetFace.addEventListener('click', () => {
  state.boogers = [];
  state.waterDrops = [];
  state.flies = [];
  state.handprints = [];
  state.screenCracks = [];
  state.damageCount = 0;
  state.hurtTimer = 0;
  state.dizzyTime = 0;
  if (glStage) glStage.reset();
  if (state.mode === 'sandbox') {
    state.meter = Math.max(0, state.meter - 40);
    updateHUD();
  }
});

btnSound.addEventListener('click', () => {
  const next = !sound.enabled;
  sound.setEnabled(next);
  btnSound.textContent = next ? '🔊' : '🔇';
});

// Upload Custom Victim Photo
btnUpload.addEventListener('click', () => fileUpload.click());
fileUpload.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      state.isCustomPhoto = true;
      resetGameRound();
      if (glStage) glStage.setCustomImage(img);
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

// Export Viral Meme Card
btnMeme.addEventListener('click', () => {
  if (!assets.ready) return;
  const pad = 28;
  const headerH = 86;
  const footerH = 74;
  const out = document.createElement('canvas');
  out.width = glCanvas.width + pad * 2;
  out.height = glCanvas.height + headerH + footerH;
  const octx = out.getContext('2d');

  // Poster background
  octx.fillStyle = '#0f131f';
  octx.fillRect(0, 0, out.width, out.height);

  // Header
  octx.fillStyle = '#ffd13b';
  octx.font = `700 ${Math.round(28 * dpr)}px Fredoka, sans-serif`;
  octx.textAlign = 'center';
  octx.fillText('BÁO CÁO HIỆN TRƯỜNG: THẰNG EM BỊ HÀNH 💀', out.width / 2, headerH * 0.62);

  // Composite WebGL + 2D FX
  octx.drawImage(glCanvas, pad, headerH);
  octx.drawImage(canvas, pad, headerH);

  // Border around photo
  octx.strokeStyle = '#ffd13b';
  octx.lineWidth = 4 * dpr;
  octx.strokeRect(pad, headerH, glCanvas.width, glCanvas.height);

  // Footer
  octx.fillStyle = '#ffffff';
  octx.font = `600 ${Math.round(20 * dpr)}px Fredoka, sans-serif`;
  octx.fillText(
    `Tổng Điểm: ${state.score.toLocaleString('vi-VN')}  •  Combo Max: x${state.maxCombo}`,
    out.width / 2,
    headerH + glCanvas.height + footerH * 0.62
  );

  const link = document.createElement('a');
  link.download = `meme-thang-em-${Date.now()}.png`;
  link.href = out.toDataURL('image/png');
  link.click();
});

btnStartGame.addEventListener('click', () => {
  sound.init();
  startOverlay.classList.add('hidden');
  state.started = true;
  setWeapon('punch');
});

btnPlayAgain.addEventListener('click', () => {
  resultOverlay.classList.add('hidden');
  resetGameRound();
});

btnSwitchSandbox.addEventListener('click', () => setMode('sandbox'));

function updateHUD() {
  scoreEl.textContent = state.score.toLocaleString('vi-VN');
  const m = Math.min(100, Math.round(state.meter));
  meterTextEl.textContent = `${m}%`;
  meterFillEl.style.width = `${m}%`;
  timerValueEl.textContent = Math.max(0, Math.ceil(state.timeLeft));

  if (state.combo >= 2) {
    comboBadgeEl.classList.remove('hidden');
    comboCountEl.textContent = `x${state.combo}`;
  } else {
    comboBadgeEl.classList.add('hidden');
  }
}

function isInsideFace(sx, sy) {
  if (!glStage) return true;
  const { u, v } = glStage.screenToImgUv(sx, sy, viewW, viewH);
  if (state.isCustomPhoto) {
    return u >= 0.1 && u <= 0.9 && v >= 0.08 && v <= 0.85;
  }
  const cx = 0.375;
  const cy = 0.225;
  return ((u - cx) / 0.19) ** 2 + ((v - cy) / 0.17) ** 2 <= 1.25;
}

function getFaceCenterScreen() {
  if (!glStage) return { x: viewW * 0.5, y: viewH * 0.35 };
  return glStage.imgUvToScreen(state.isCustomPhoto ? 0.5 : 0.37, state.isCustomPhoto ? 0.4 : 0.23, viewW, viewH);
}

function getNoseScreen() {
  if (!glStage) return { x: viewW * 0.5, y: viewH * 0.35 };
  return glStage.imgUvToScreen(state.isCustomPhoto ? 0.5 : 0.316, state.isCustomPhoto ? 0.42 : 0.247, viewW, viewH);
}

function triggerShake(mag, time = 0.22) {
  state.shakeMag = Math.max(state.shakeMag, mag);
  state.shakeTime = Math.max(state.shakeTime, time);
}

function registerHit(sx, sy, fx, fy, basePoints, meterGain, isCrit = false, isSlap = false, angle = 0) {
  state.combo += 1;
  state.maxCombo = Math.max(state.maxCombo, state.combo);
  state.comboTimer = 2.2;
  state.damageCount += 1;
  state.hurtTimer = Math.max(state.hurtTimer, isCrit ? 1.15 : 0.55);

  const mult = 1 + Math.min(2.5, (state.combo - 1) * 0.15);
  const pts = Math.round(basePoints * mult * (isCrit ? 1.8 : 1));
  state.score += pts;

  if (state.mode === 'sandbox') {
    state.meter = Math.min(100, state.meter + meterGain * 0.6);
  } else {
    state.meter = Math.min(100, state.meter + meterGain);
  }

  if (glStage) {
    glStage.addImpact(sx, sy, fx, fy, isCrit ? 0.24 : 0.18, viewW, viewH, isCrit);
    const { u } = glStage.screenToImgUv(sx, sy, viewW, viewH);
    if (u < 0.37) glStage.swellL = Math.min(1, glStage.swellL + 0.12);
    else glStage.swellR = Math.min(1, glStage.swellR + 0.12);
    glStage.swollenMix = Math.min(1, state.damageCount / 10);
  }

  if (isSlap && glStage && state.handprints.length < 10) {
    const { u, v } = glStage.screenToImgUv(sx, sy, viewW, viewH);
    state.handprints.push({ u, v, rot: angle, alpha: 0.72 });
  }

  if (isCrit) {
    state.hitStop = 0.065;
    state.slowMoTimer = 0.42;
    state.speedLineTimer = 0.42;
    state.dizzyTime = 2.6;
    sound.playCrit();
    sound.playBoneCrack();
    spawnCrack(sx, sy);
    spawnParticles(sx, sy, 3, 'tooth');
  }

  updateHUD();

  if (state.mode === 'challenge' && state.meter >= 100 && !state.challengeEnded) {
    endChallenge('awake');
  }
}

function spawnCrack(x, y) {
  if (state.screenCracks.length >= 4) state.screenCracks.shift();
  const rays = [];
  const count = 6 + Math.floor(Math.random() * 4);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
    rays.push({ a, len: 45 + Math.random() * 75 });
  }
  state.screenCracks.push({ x, y, rays, life: 2.2 });
}

function endChallenge(reason) {
  state.challengeEnded = true;
  state.pointer.down = false;
  sound.stopWaterSpray();
  sound.playWakeUp();
  triggerShake(18, 0.5);
  state.hurtTimer = 99;

  if (state.score > state.bestScore) {
    state.bestScore = state.score;
    localStorage.setItem('troll_bro_best', String(state.bestScore));
  }

  if (reason === 'awake') {
    resultBadgeEl.textContent = '👀 NÓ TỈNH DẬY RỒI!';
    resultTitleEl.textContent = 'CHẠY NGAY ĐI!';
  } else {
    resultBadgeEl.textContent = '⏱️ HẾT GIỜ!';
    resultTitleEl.textContent = 'VẪN NGỦ SAY!';
  }

  finalScoreEl.textContent = state.score.toLocaleString('vi-VN');
  bestScoreEl.textContent = state.bestScore.toLocaleString('vi-VN');
  maxComboValEl.textContent = `x${state.maxCombo}`;

  let rank = 'Tập Sự Chọc Phá 🐣';
  if (state.score >= 3500) rank = 'Đại Ca Ra Tù Truyền Nhân 👑';
  else if (state.score >= 2000) rank = 'Thánh Hun Tất Thối 🧦';
  else if (state.score >= 1000) rank = 'Cao Thủ Tát Rụng Răng 🥊';
  resultRankEl.textContent = `Danh hiệu: ${rank}`;

  setTimeout(() => {
    resultOverlay.classList.remove('hidden');
  }, 700);
}

function spawnParticles(x, y, count, type) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    let spd = 120 + Math.random() * 240;
    if (type === 'feather') spd = 60 + Math.random() * 140;
    if (type === 'stink') spd = 25 + Math.random() * 55;
    if (type === 'tooth') spd = 180 + Math.random() * 180;

    state.particles.push({
      x, y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - (type === 'feather' || type === 'stink' ? 80 : 60),
      size: type === 'feather' ? 8 + Math.random() * 8 : type === 'stink' ? 16 + Math.random() * 18 : 3 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 12,
      type,
      life: type === 'feather' ? 1.8 : type === 'stink' ? 1.3 : type === 'tooth' ? 1.1 : 0.45 + Math.random() * 0.3,
      maxLife: type === 'feather' ? 1.8 : type === 'stink' ? 1.3 : type === 'tooth' ? 1.1 : 0.75,
    });
  }
}

function spawnShockwave(x, y, color = '#ffd13b') {
  state.shockwaves.push({ x, y, r: 10, maxR: 110, color, life: 0.28, maxLife: 0.28 });
}

function ensureFlies(sx, sy, addCount = 1) {
  if (!glStage || state.flies.length >= 12) return;
  const { u, v } = glStage.screenToImgUv(sx, sy, viewW, viewH);
  for (let i = 0; i < addCount; i++) {
    state.flies.push({
      u: u + (Math.random() - 0.5) * 0.08,
      v: v + (Math.random() - 0.5) * 0.08,
      phase: Math.random() * Math.PI * 2,
      speed: 3.5 + Math.random() * 3.5,
      rad: 0.02 + Math.random() * 0.035,
    });
  }
}

function getCanvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

canvas.addEventListener('pointerdown', (e) => {
  if (!state.started || state.challengeEnded || !assets.ready) return;
  sound.init();
  canvas.setPointerCapture(e.pointerId);

  const pos = getCanvasPos(e);
  const p = state.pointer;
  p.down = true;
  p.x = pos.x;
  p.y = pos.y;
  p.startX = pos.x;
  p.startY = pos.y;
  p.prevX = pos.x;
  p.prevY = pos.y;
  p.vx = 0;
  p.vy = 0;
  p.holdTime = 0;

  if (state.weapon === 'booger') {
    const nose = getNoseScreen();
    p.isGoldenBooger = Math.hypot(pos.x - nose.x, pos.y - nose.y) < 58;
    sound.playPickBooger();
  } else if (state.weapon === 'watergun') {
    sound.startWaterSpray();
  } else if (state.weapon === 'punch') {
    state.slapTrail = [{ x: pos.x, y: pos.y, life: 0.16 }];
  } else if (state.weapon === 'stink') {
    sound.playFart();
    state.stinkTick = 0;
  }
});

canvas.addEventListener('pointermove', (e) => {
  const p = state.pointer;
  if (!p.down || !assets.ready || state.challengeEnded) return;
  const pos = getCanvasPos(e);
  p.vx = pos.x - p.prevX;
  p.vy = pos.y - p.prevY;
  p.prevX = p.x;
  p.prevY = p.y;
  p.x = pos.x;
  p.y = pos.y;

  if (state.weapon === 'punch') {
    state.slapTrail.push({ x: pos.x, y: pos.y, life: 0.16 });
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 13 && p.slapCooldown <= 0 && isInsideFace(pos.x, pos.y)) {
      p.slapCooldown = 0.22;
      const power = Math.min(2.3, speed / 21);
      const isCrit = power > 1.5;
      const angle = Math.atan2(p.vy, p.vx);

      state.slapAnims.push({ x: pos.x, y: pos.y, angle, t: 0, dur: 0.22 });
      sound.playSlap(power);
      triggerShake(9 * power, 0.24);
      spawnParticles(pos.x, pos.y, isCrit ? 18 : 10, 'spit');
      spawnShockwave(pos.x, pos.y, '#ffde59');
      registerHit(pos.x, pos.y, p.vx * 18, p.vy * 18, 75, 9, isCrit, true, angle);
    }
  }
});

canvas.addEventListener('pointerup', () => {
  const p = state.pointer;
  if (!p.down || !assets.ready || state.challengeEnded) {
    p.down = false;
    sound.stopWaterSpray();
    return;
  }
  p.down = false;
  sound.stopWaterSpray();

  const dragDist = Math.hypot(p.x - p.startX, p.y - p.startY);

  if (state.weapon === 'punch') {
    if (dragDist < 22) {
      const hitHead = isInsideFace(p.x, p.y);
      const headCenter = getFaceCenterScreen();
      const dirX = (p.x - headCenter.x) * 4.5 + (Math.random() - 0.5) * 90;
      const dirY = (p.y - headCenter.y) * 4.5 - 70;

      state.punchAnims.push({ x: p.x, y: p.y, t: 0, dur: 0.22 });

      if (hitHead) {
        const isCrit = Math.random() < 0.32;
        sound.playPunch(isCrit ? 1.6 : 1.0);
        triggerShake(isCrit ? 15 : 9, 0.24);
        spawnParticles(p.x, p.y, isCrit ? 16 : 9, 'spit');
        spawnShockwave(p.x, p.y, '#ff6b35');
        registerHit(p.x, p.y, dirX * 2.8, dirY * 2.8, 65, 8, isCrit, false, 0);
      } else {
        sound.playPillowHit();
        spawnParticles(p.x, p.y, 4, 'spark');
      }
    }
  } else if (state.weapon === 'booger') {
    const pullX = p.startX - p.x;
    const pullY = p.startY - p.y;
    const pullMag = Math.hypot(pullX, pullY);
    if (pullMag > 16) {
      const launchMult = 6.4;
      sound.playShootBooger();
      state.projectiles.push({
        type: 'booger',
        x: p.x, y: p.y,
        vx: pullX * launchMult,
        vy: pullY * launchMult,
        r: p.isGoldenBooger ? 15 : 11,
        isGolden: p.isGoldenBooger,
        rot: 0, vRot: 9, life: 3.0,
      });
    }
  } else if (state.weapon === 'slipper') {
    let vx = p.vx * 28;
    let vy = p.vy * 28;
    if (Math.hypot(vx, vy) < 220) {
      const head = getFaceCenterScreen();
      const dx = head.x - p.x;
      const dy = head.y - p.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      vx = (dx / len) * 780;
      vy = (dy / len) * 780 - 180;
    }
    state.projectiles.push({
      type: 'slipper',
      x: p.x, y: p.y,
      vx: Math.max(-1150, Math.min(1150, vx)),
      vy: Math.max(-1150, Math.min(1150, vy)),
      r: 42, rot: 0,
      vRot: (vx >= 0 ? 1 : -1) * 16,
      bounced: false, life: 2.6,
    });
  } else if (state.weapon === 'pillow') {
    if (isInsideFace(p.x, p.y) || dragDist > 20) {
      const head = getFaceCenterScreen();
      const hitX = isInsideFace(p.x, p.y) ? p.x : head.x;
      const hitY = isInsideFace(p.x, p.y) ? p.y : head.y;
      sound.playPillowHit();
      triggerShake(12, 0.26);
      spawnParticles(hitX, hitY, 26, 'feather');
      spawnShockwave(hitX, hitY, '#ffffff');
      registerHit(hitX, hitY, p.vx * 20, 200, 75, 7, false, false, 0);
    }
  }
});

let lastTime = performance.now();

function loop(now) {
  requestAnimationFrame(loop);
  let rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (!assets.ready) {
    ctx.clearRect(0, 0, viewW, viewH);
    ctx.fillStyle = '#fff';
    ctx.font = '600 18px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Đang tải ảnh & đồ nghề thật...', viewW / 2, viewH / 2);
    return;
  }

  if (state.hitStop > 0) {
    state.hitStop -= rawDt;
    renderScene();
    return;
  }

  let dt = rawDt;
  if (state.slowMoTimer > 0) {
    state.slowMoTimer -= rawDt;
    dt *= 0.32;
  }

  updateGame(dt, rawDt);
  renderScene();
}

function updateGame(dt, rawDt) {
  const p = state.pointer;

  if (state.hurtTimer > 0) state.hurtTimer = Math.max(0, state.hurtTimer - rawDt);
  if (state.dizzyTime > 0) state.dizzyTime = Math.max(0, state.dizzyTime - rawDt);
  if (state.speedLineTimer > 0) state.speedLineTimer = Math.max(0, state.speedLineTimer - rawDt);

  if (glStage) {
    glStage.update(dt);
    // Smoothly cross-fade to shocked expression during hurtTimer!
    const targetShock = state.hurtTimer > 0 ? 1.0 : 0.0;
    glStage.shockMix += (targetShock - glStage.shockMix) * Math.min(1, rawDt * 18);
    if (glStage.stinkMix > 0) {
      glStage.stinkMix = Math.max(0, glStage.stinkMix - dt * 0.03);
    }
  }

  // Sleeping snot bubble & drool
  if (state.hurtTimer <= 0 && !state.challengeEnded) {
    const bt = glStage ? glStage.breathTime : performance.now() * 0.001;
    state.snotBubble = 0.5 + 0.5 * Math.sin(bt * 2.1);
    state.droolLen = 0.016 + Math.abs(Math.sin(bt * 1.1)) * 0.022;
  } else {
    state.snotBubble = 0;
  }

  if (p.down) {
    p.holdTime += rawDt;
    if (p.slapCooldown > 0) p.slapCooldown -= rawDt;

    if (state.weapon === 'watergun' && state.started && !state.challengeEnded) {
      const gunX = viewW * 0.52;
      const gunY = viewH - 22;
      const dx = p.x - gunX;
      const dy = p.y - gunY;
      const len = Math.max(1, Math.hypot(dx, dy));
      for (let i = 0; i < 2; i++) {
        state.projectiles.push({
          type: 'water',
          x: gunX + (Math.random() - 0.5) * 6,
          y: gunY,
          vx: (dx / len) * 1020 + (Math.random() - 0.5) * 65,
          vy: (dy / len) * 1020 + (Math.random() - 0.5) * 65,
          r: 5.5, life: 1.0,
        });
      }
    } else if (state.weapon === 'stink' && state.started && !state.challengeEnded) {
      state.stinkTick -= rawDt;
      if (state.stinkTick <= 0) {
        state.stinkTick = 0.24;
        spawnParticles(p.x, p.y, 4, 'stink');
        const nose = getNoseScreen();
        if (Math.hypot(p.x - nose.x, p.y - nose.y) < 120 || isInsideFace(p.x, p.y)) {
          if (glStage) glStage.stinkMix = Math.min(1, glStage.stinkMix + 0.16);
          ensureFlies(p.x, p.y, 2);
          registerHit(p.x, p.y, 0, -40, 45, 7, false, false, 0);
        }
      }
    }
  }

  if (state.started && state.mode === 'challenge' && !state.challengeEnded) {
    state.timeLeft -= rawDt;
    timerValueEl.textContent = Math.max(0, Math.ceil(state.timeLeft));
    if (state.timeLeft <= 0) endChallenge('time');
  }

  if (state.combo > 0) {
    state.comboTimer -= rawDt;
    if (state.comboTimer <= 0) {
      state.combo = 0;
      updateHUD();
    }
  }

  if (state.shakeTime > 0) {
    state.shakeTime -= rawDt;
    if (state.shakeTime <= 0) state.shakeMag = 0;
  }

  if (state.started && !state.challengeEnded) {
    state.zzzTimer -= rawDt;
    if (state.zzzTimer <= 0) {
      state.zzzTimer = 1.1;
      const nose = getNoseScreen();
      state.particles.push({
        x: nose.x + 12, y: nose.y - 10,
        vx: 18 + Math.random() * 14, vy: -42,
        size: 16, type: 'zzz', life: 1.6, maxLife: 1.6,
      });
    }

    state.snoreTimer -= rawDt;
    if (state.snoreTimer <= 0) {
      state.snoreTimer = 3.2;
      if (state.combo === 0) sound.playSnore();
    }
  }

  // Slowly ooze stuck boogers
  for (const b of state.boogers) {
    if (b.slide < 0.06) {
      const step = 0.0045 * dt;
      b.v += step;
      b.slide += step;
    }
  }
  for (let i = state.waterDrops.length - 1; i >= 0; i--) {
    const w = state.waterDrops[i];
    w.v += w.vy * dt * 60;
    w.alpha -= 0.28 * dt;
    if (w.alpha <= 0) state.waterDrops.splice(i, 1);
  }
  for (const f of state.flies) f.phase += f.speed * dt;

  // Projectiles
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const pr = state.projectiles[i];
    pr.life -= dt;
    if (pr.life <= 0) {
      state.projectiles.splice(i, 1);
      continue;
    }

    if (pr.type === 'booger') {
      pr.vy += 980 * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.rot += pr.vRot * dt;

      const hitHead = isInsideFace(pr.x, pr.y);
      const hitBody = pr.y > viewH * 0.25 && pr.x > viewW * 0.15 && pr.x < viewW * 0.85;
      if ((hitHead && pr.vy > -120) || (hitBody && pr.vy > 180)) {
        if (glStage) {
          const { u, v } = glStage.screenToImgUv(pr.x, pr.y, viewW, viewH);
          const lobes = [];
          for (let k = 0; k < 7; k++) {
            lobes.push({
              ang: (k / 7) * Math.PI * 2 + Math.random() * 0.5,
              dist: 0.3 + Math.random() * 0.7,
              r: 0.35 + Math.random() * 0.5,
            });
          }
          state.boogers.push({ u, v, size: pr.r * 1.45, isGolden: pr.isGolden, lobes, slide: 0, alpha: 1 });
          if (state.boogers.length > 40) state.boogers.shift();
        }
        ensureFlies(pr.x, pr.y, 1);
        sound.playSplat();
        spawnParticles(pr.x, pr.y, 8, 'booger');
        registerHit(pr.x, pr.y, pr.vx * 0.2, pr.vy * 0.2, pr.isGolden ? 130 : 65, pr.isGolden ? 10 : 6, pr.isGolden, false, 0);
        state.projectiles.splice(i, 1);
      }
    } else if (pr.type === 'slipper') {
      pr.vy += 1100 * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.rot += pr.vRot * dt;

      if (!pr.bounced && isInsideFace(pr.x, pr.y)) {
        pr.bounced = true;
        state.dizzyTime = 2.0;
        const oldVx = pr.vx;
        const oldVy = pr.vy;
        pr.vx = -pr.vx * 0.55 + (Math.random() - 0.5) * 180;
        pr.vy = -Math.abs(pr.vy) * 0.65 - 160;
        pr.vRot *= -1.2;
        sound.playSlipperHit();
        triggerShake(11, 0.24);
        spawnParticles(pr.x, pr.y, 10, 'spit');
        spawnShockwave(pr.x, pr.y, '#2de2e6');
        registerHit(pr.x, pr.y, oldVx * 0.4, oldVy * 0.4, 90, 11, false, false, 0);
      }

      if (pr.x < 0 || pr.x > viewW) pr.vx *= -0.7;
      if (pr.y > viewH + 60) state.projectiles.splice(i, 1);
    } else if (pr.type === 'water') {
      pr.vy += 320 * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (isInsideFace(pr.x, pr.y)) {
        if (glStage) {
          const { u, v } = glStage.screenToImgUv(pr.x, pr.y, viewW, viewH);
          state.waterDrops.push({ u, v, r: 3 + Math.random() * 5, vy: 0.0002, alpha: 0.85 });
          if (state.waterDrops.length > 65) state.waterDrops.shift();
          glStage.stinkMix = Math.max(0, glStage.stinkMix - 0.025);
          for (let bi = state.boogers.length - 1; bi >= 0; bi--) {
            if (Math.hypot(state.boogers[bi].u - u, state.boogers[bi].v - v) < 0.09) {
              state.boogers[bi].alpha -= 0.18;
              if (state.boogers[bi].alpha <= 0.05) state.boogers.splice(bi, 1);
            }
          }
          for (let hi = state.handprints.length - 1; hi >= 0; hi--) {
            if (Math.hypot(state.handprints[hi].u - u, state.handprints[hi].v - v) < 0.1) {
              state.handprints[hi].alpha -= 0.12;
              if (state.handprints[hi].alpha <= 0.05) state.handprints.splice(hi, 1);
            }
          }
          if (state.boogers.length === 0 && glStage.stinkMix < 0.1) state.flies = [];
        }
        spawnParticles(pr.x, pr.y, 2, 'water');
        if (Math.random() < 0.22) registerHit(pr.x, pr.y, pr.vx * 0.04, pr.vy * 0.04, 12, 2.2, false, false, 0);
        state.projectiles.splice(i, 1);
      }
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    if (pt.type === 'feather') {
      pt.vy += 120 * dt;
      pt.vx *= 0.96;
      pt.x += (pt.vx + Math.sin(pt.life * 6) * 45) * dt;
      pt.y += pt.vy * dt;
      pt.rot += pt.vRot * dt;
    } else if (pt.type === 'stink') {
      pt.vy -= 35 * dt;
      pt.x += (pt.vx + Math.sin(pt.life * 8) * 18) * dt;
      pt.y += pt.vy * dt;
      pt.size += 12 * dt;
    } else if (pt.type === 'zzz') {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    } else {
      pt.vy += 560 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.rot += pt.vRot * dt;
    }
  }

  for (let i = state.punchAnims.length - 1; i >= 0; i--) {
    state.punchAnims[i].t += rawDt;
    if (state.punchAnims[i].t >= state.punchAnims[i].dur) state.punchAnims.splice(i, 1);
  }
  for (let i = state.slapAnims.length - 1; i >= 0; i--) {
    state.slapAnims[i].t += rawDt;
    if (state.slapAnims[i].t >= state.slapAnims[i].dur) state.slapAnims.splice(i, 1);
  }
  for (let i = state.shockwaves.length - 1; i >= 0; i--) {
    state.shockwaves[i].life -= dt;
    if (state.shockwaves[i].life <= 0) state.shockwaves.splice(i, 1);
  }
  for (let i = state.slapTrail.length - 1; i >= 0; i--) {
    state.slapTrail[i].life -= rawDt;
    if (state.slapTrail[i].life <= 0) state.slapTrail.splice(i, 1);
  }
  for (let i = state.screenCracks.length - 1; i >= 0; i--) {
    state.screenCracks[i].life -= rawDt;
    if (state.screenCracks[i].life <= 0) state.screenCracks.splice(i, 1);
  }
}

function renderScene() {
  // 1. Render WebGL Liquify + Multi-expression + RGB/MotionBlur
  if (glStage) {
    glStage.render(viewW, viewH);
  }

  // 2. Render 2D Photoreal Sprites & Glossy Gross-Out Overlay
  ctx.clearRect(0, 0, viewW, viewH);
  ctx.save();

  if (state.shakeTime > 0 && state.shakeMag > 0) {
    const sx = (Math.random() - 0.5) * state.shakeMag * 2;
    const sy = (Math.random() - 0.5) * state.shakeMag * 2;
    ctx.translate(sx, sy);
    glCanvas.style.transform = `translate(${sx}px, ${sy}px)`;
  } else {
    glCanvas.style.transform = '';
  }

  // Slap handprints on skin
  if (glStage) {
    for (const hp of state.handprints) {
      const p = glStage.imgUvToScreen(hp.u, hp.v, viewW, viewH);
      drawHandprint(ctx, p.x, p.y, 38, hp.rot, hp.alpha);
    }

    // Sleeping drool & snot bubble (default brother photo)
    if (!state.isCustomPhoto && state.hurtTimer <= 0 && !state.challengeEnded) {
      const mp = glStage.imgUvToScreen(0.354, 0.296, viewW, viewH);
      const dLen = state.droolLen * viewH;
      ctx.save();
      ctx.fillStyle = 'rgba(210, 245, 255, 0.72)';
      ctx.beginPath();
      ctx.moveTo(mp.x - 2, mp.y);
      ctx.quadraticCurveTo(mp.x - 4, mp.y + dLen * 0.6, mp.x, mp.y + dLen);
      ctx.arc(mp.x, mp.y + dLen, 3.5, Math.PI, 0, true);
      ctx.closePath();
      ctx.fill();

      if (state.snotBubble > 0.08) {
        const np = glStage.imgUvToScreen(0.312, 0.252, viewW, viewH);
        const r = 8 + state.snotBubble * 20;
        ctx.fillStyle = 'rgba(185, 238, 255, 0.38)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(np.x - r * 0.3, np.y + r * 0.3, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Glossy stuck boogers
    for (const b of state.boogers) {
      const p = glStage.imgUvToScreen(b.u, b.v, viewW, viewH);
      ctx.save();
      ctx.globalAlpha = b.alpha;
      ctx.translate(p.x, p.y);
      ctx.fillStyle = b.isGolden ? '#d9c826' : '#78b833';
      ctx.strokeStyle = b.isGolden ? '#736504' : '#3d6910';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const l of b.lobes) {
        const lx = Math.cos(l.ang) * b.size * l.dist * 0.52;
        const ly = Math.sin(l.ang) * b.size * l.dist * 0.52;
        ctx.moveTo(lx + b.size * l.r * 0.52, ly);
        ctx.arc(lx, ly, b.size * l.r * 0.52, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.arc(-b.size * 0.2, -b.size * 0.2, b.size * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Water droplets
    for (const w of state.waterDrops) {
      const p = glStage.imgUvToScreen(w.u, w.v, viewW, viewH);
      ctx.save();
      ctx.globalAlpha = w.alpha;
      ctx.fillStyle = 'rgba(135, 225, 255, 0.8)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, w.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Buzzing flies
    for (const f of state.flies) {
      const fu = f.u + Math.cos(f.phase) * f.rad;
      const fv = f.v + Math.sin(f.phase * 1.7) * f.rad * 0.7;
      const p = glStage.imgUvToScreen(fu, fv, viewW, viewH);
      drawFly(ctx, p.x, p.y, f.phase);
    }
  }

  // Shockwaves
  for (const s of state.shockwaves) {
    const prog = 1 - s.life / s.maxLife;
    const rad = s.r + (s.maxR - s.r) * prog;
    ctx.save();
    ctx.globalAlpha = 1 - prog;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 5 * (1 - prog);
    ctx.beginPath();
    ctx.arc(s.x, s.y, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Slap trail
  if (state.slapTrail.length > 1) {
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < state.slapTrail.length; i++) {
      const a = state.slapTrail[i - 1];
      const b = state.slapTrail[i];
      ctx.strokeStyle = `rgba(255, 222, 89, ${Math.max(0, b.life / 0.16) * 0.7})`;
      ctx.lineWidth = 20 * (i / state.slapTrail.length);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Projectiles (Real Dép Tổ Ong & Glossy Boogers)
  for (const pr of state.projectiles) {
    ctx.save();
    if (pr.type === 'booger') {
      ctx.translate(pr.x, pr.y);
      const g = ctx.createRadialGradient(-pr.r * 0.3, -pr.r * 0.3, pr.r * 0.1, 0, 0, pr.r);
      g.addColorStop(0, pr.isGolden ? '#fef08a' : '#bef264');
      g.addColorStop(1, pr.isGolden ? '#ca8a04' : '#4d7c0f');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, pr.r, 0, Math.PI * 2);
      ctx.fill();
    } else if (pr.type === 'slipper' && assets.slipper) {
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.rot);
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetX = 10;
      ctx.shadowOffsetY = 14;
      const w = 135;
      const h = (assets.slipper.height / assets.slipper.width) * w;
      ctx.drawImage(assets.slipper, -w / 2, -h / 2, w, h);
    } else if (pr.type === 'water') {
      ctx.translate(pr.x, pr.y);
      ctx.fillStyle = '#67e8f9';
      ctx.beginPath();
      ctx.arc(0, 0, pr.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Booger Slingshot Stringy Mucus Aiming
  const p = state.pointer;
  if (p.down && state.weapon === 'booger') {
    const pullX = p.startX - p.x;
    const pullY = p.startY - p.y;
    const pullMag = Math.hypot(pullX, pullY);
    ctx.save();
    ctx.strokeStyle = p.isGoldenBooger ? 'rgba(250, 204, 21, 0.85)' : 'rgba(132, 204, 22, 0.85)';
    ctx.lineWidth = Math.max(2, 8 - pullMag * 0.025);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.startX, p.startY);
    ctx.quadraticCurveTo((p.startX + p.x) * 0.5, (p.startY + p.y) * 0.5 + 14, p.x, p.y);
    ctx.stroke();

    const bRad = (p.isGoldenBooger ? 14 : 10) + Math.min(6, p.holdTime * 8);
    ctx.fillStyle = p.isGoldenBooger ? '#e5d429' : '#84cc16';
    ctx.beginPath();
    ctx.arc(p.x, p.y, bRad, 0, Math.PI * 2);
    ctx.fill();

    if (pullMag > 16) {
      const vx = pullX * 6.4;
      const vy = pullY * 6.4;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let step = 1; step <= 10; step++) {
        const t = step * 0.055;
        ctx.beginPath();
        ctx.arc(p.x + vx * t, p.y + vy * t + 0.5 * 980 * t * t, 3.5 - step * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Real Stinky Sock Sprite while holding
  if (p.down && state.weapon === 'stink' && assets.sock) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-0.25 + Math.sin(performance.now() * 0.015) * 0.12);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 12;
    const h = 135;
    const w = (assets.sock.width / assets.sock.height) * h;
    ctx.drawImage(assets.sock, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  // Real Human Fist Punch Animations
  for (const pa of state.punchAnims) {
    if (!assets.fist) continue;
    const k = pa.t / pa.dur;
    const scale = 1.8 - Math.sin(k * Math.PI) * 1.05;
    ctx.save();
    ctx.translate(pa.x, pa.y);
    ctx.scale(scale, scale);
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 18;
    const w = 150;
    const h = (assets.fist.height / assets.fist.width) * w;
    ctx.drawImage(assets.fist, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  // Real Human Open Hand Slap Animations
  for (const sa of state.slapAnims) {
    if (!assets.slap) continue;
    const k = sa.t / sa.dur;
    const scale = 1.3 - Math.sin(k * Math.PI) * 0.45;
    ctx.save();
    ctx.globalAlpha = 1 - k * 0.65;
    ctx.translate(sa.x, sa.y);
    ctx.rotate(sa.angle + Math.PI * 0.45);
    ctx.scale(scale, scale);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 14;
    const h = 170;
    const w = (assets.slap.width / assets.slap.height) * h;
    ctx.drawImage(assets.slap, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  // Particles
  for (const pt of state.particles) {
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(pt.x, pt.y);
    if (pt.type === 'feather') {
      ctx.rotate(pt.rot);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(0, 0, pt.size, pt.size * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.type === 'tooth') {
      ctx.rotate(pt.rot);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-5, -7, 10, 14, 3);
      ctx.fill();
      ctx.stroke();
    } else if (pt.type === 'spit') {
      ctx.fillStyle = 'rgba(225, 248, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(0, 0, pt.size * 0.75, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.type === 'stink') {
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, pt.size);
      g.addColorStop(0, 'rgba(132, 204, 22, 0.55)');
      g.addColorStop(1, 'rgba(132, 204, 22, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, pt.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.type === 'zzz') {
      ctx.fillStyle = '#a5f3fc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.font = '700 20px Fredoka, sans-serif';
      ctx.strokeText('Zzz', 0, 0);
      ctx.fillText('Zzz', 0, 0);
    } else {
      ctx.fillStyle = pt.type === 'water' ? '#67e8f9' : pt.type === 'booger' ? '#84cc16' : '#ffd13b';
      ctx.beginPath();
      ctx.arc(0, 0, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Screen Glass Cracks
  for (const cr of state.screenCracks) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, cr.life * 0.65);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2;
    for (const r of cr.rays) {
      ctx.beginPath();
      ctx.moveTo(cr.x, cr.y);
      ctx.lineTo(cr.x + Math.cos(r.a + 0.1) * r.len * 0.5, cr.y + Math.sin(r.a + 0.1) * r.len * 0.5);
      ctx.lineTo(cr.x + Math.cos(r.a) * r.len, cr.y + Math.sin(r.a) * r.len);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Cinematic edge speed-lines on crits
  if (state.speedLineTimer > 0) {
    const alpha = Math.min(0.65, state.speedLineTimer * 1.5);
    const maxR = Math.hypot(viewW, viewH) * 0.7;
    const innerR = Math.min(viewW, viewH) * 0.34;
    ctx.save();
    ctx.translate(viewW * 0.5, viewH * 0.42);
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + state.speedLineTimer * 2;
      const r0 = innerR + (i % 3) * 18;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * maxR, Math.sin(a) * maxR);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawHandprint(ctx, x, y, size, rot, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = 'rgba(220, 25, 65, 0.58)';
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.42, size * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  [-0.45, -0.2, 0.05, 0.3, 0.65].forEach((ang, i) => {
    ctx.save();
    ctx.rotate(ang);
    const len = i === 4 ? size * 0.45 : size * 0.68;
    ctx.beginPath();
    ctx.ellipse(0, -size * 0.55 - len * 0.3, size * 0.1, len * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
  ctx.restore();
}

function drawFly(ctx, x, y, phase) {
  ctx.save();
  ctx.translate(x, y);
  const wingY = Math.sin(phase * 14) * 3;
  ctx.fillStyle = 'rgba(235, 245, 255, 0.78)';
  ctx.beginPath();
  ctx.ellipse(-3, -3 + wingY, 4.5, 2.2, -0.5, 0, Math.PI * 2);
  ctx.ellipse(3, -3 - wingY, 4.5, 2.2, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.ellipse(0, 0, 3.6, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

requestAnimationFrame(loop);
