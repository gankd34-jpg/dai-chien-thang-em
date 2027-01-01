import { SoundEngine } from './audio.js';
import { FaceMeshEngine } from './faceMesh.js';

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
const btnModeSandbox = document.getElementById('btnModeSandbox');
const btnModeChallenge = document.getElementById('btnModeChallenge');
const weaponBtns = Array.from(document.querySelectorAll('.weapon-btn'));

const HINTS = {
  punch: 'Vuốt nhanh qua mặt để TÁT (hằn dấu tay!), chạm thẳng để ĐẤM!',
  booger: 'Giữ để ngoáy sợi nhớt, kéo ngược như ná cao su rồi thả!',
  slipper: 'Kéo & vung tay để phi Dép Tổ Ong 3D nảy tưng tưng!',
  pillow: 'Kéo gối đập thẳng vào mặt cho bay lông vũ mù mịt!',
  watergun: 'Giữ vào màn hình để xịt súng nước rửa trôi vết bẩn!',
  stink: 'Chạm/giữ dí Tất Thối vào mũi để hun khói xanh & gọi ruồi!',
};

const sound = new SoundEngine();
let faceEngine = null;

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

  // Juice & Camera
  hitStop: 0,
  slowMoTimer: 0,
  shakeTime: 0,
  shakeMag: 0,
  camZoom: 1,
  camZoomTarget: 1,
  camFocusX: 0,
  camFocusY: 0,
  snoreTimer: 2.0,
  zzzTimer: 0.7,
  stinkTick: 0,

  pointer: {
    down: false,
    x: 0,
    y: 0,
    startX: 0,
    startY: 0,
    prevX: 0,
    prevY: 0,
    vx: 0,
    vy: 0,
    holdTime: 0,
    slapCooldown: 0,
    isGoldenBooger: false,
  },

  projectiles: [],
  particles: [],
  punchAnims: [],
  slapAnims: [],
  slapTrail: [],
  shockwaves: [],
  screenCracks: [],
  speedLineTimer: 0,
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
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

const brotherImg = new Image();
brotherImg.src = 'assets/brother.jpg';
brotherImg.onload = () => {
  faceEngine = new FaceMeshEngine(brotherImg);
};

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
  state.projectiles = [];
  state.punchAnims = [];
  state.slapAnims = [];
  state.shockwaves = [];
  state.screenCracks = [];
  state.camZoom = 1;
  state.camZoomTarget = 1;
  if (faceEngine) faceEngine.resetFace();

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
  if (faceEngine) faceEngine.resetFace();
  state.screenCracks = [];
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

btnStartGame.addEventListener('click', () => {
  sound.init();
  startOverlay.classList.add('hidden');
  state.started = true;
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

function triggerShake(mag, time = 0.22) {
  state.shakeMag = Math.max(state.shakeMag, mag);
  state.shakeTime = Math.max(state.shakeTime, time);
}

function addScore(basePoints, meterGain, x, y, label, color = '#ffd13b', isCrit = false) {
  state.combo += 1;
  state.maxCombo = Math.max(state.maxCombo, state.combo);
  state.comboTimer = 2.2;

  const mult = 1 + Math.min(2.5, (state.combo - 1) * 0.15);
  const pts = Math.round(basePoints * mult * (isCrit ? 1.8 : 1));
  state.score += pts;

  if (state.mode === 'sandbox') {
    state.meter = Math.min(100, state.meter + meterGain * 0.6);
  } else {
    state.meter = Math.min(100, state.meter + meterGain);
  }

  if (isCrit) {
    state.hitStop = 0.065;
    state.slowMoTimer = 0.42;
    state.speedLineTimer = 0.42;
    state.camZoomTarget = 1.18;
    state.camFocusX = x;
    state.camFocusY = y;
    sound.playCrit();
    sound.playBoneCrack();
    spawnCrack(x, y);
    spawnParticles(x, y, 3, 'tooth');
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
    const len = 45 + Math.random() * 75;
    rays.push({ a, len });
  }
  state.screenCracks.push({ x, y, rays, life: 2.2 });
}

function endChallenge(reason) {
  state.challengeEnded = true;
  state.pointer.down = false;
  sound.stopWaterSpray();
  sound.playWakeUp();
  triggerShake(18, 0.5);

  if (faceEngine) faceEngine.isAwake = true;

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
      size: type === 'feather' ? 8 + Math.random() * 8 : type === 'stink' ? 14 + Math.random() * 16 : 3 + Math.random() * 5,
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

function getCanvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

canvas.addEventListener('pointerdown', (e) => {
  if (!state.started || state.challengeEnded || !faceEngine) return;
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

  const rect = faceEngine.getSceneRect(viewW, viewH);

  if (state.weapon === 'booger') {
    const nose = faceEngine.getNoseScreenPos(rect);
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
  if (!p.down || !faceEngine || state.challengeEnded) return;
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
    const rect = faceEngine.getSceneRect(viewW, viewH);

    if (speed > 13 && p.slapCooldown <= 0 && faceEngine.isInsideHead(pos.x, pos.y, rect)) {
      p.slapCooldown = 0.22;
      const power = Math.min(2.3, speed / 21);
      const isCrit = power > 1.5;
      const angle = Math.atan2(p.vy, p.vx);

      faceEngine.applyImpact(pos.x, pos.y, p.vx * 18, p.vy * 18, 95, rect, {
        addBruise: true,
        isSlap: true,
        isCrit,
        angle,
      });
      if (isCrit) faceEngine.dizzyTime = 2.6;

      state.slapAnims.push({ x: pos.x, y: pos.y, angle, t: 0, dur: 0.22 });
      sound.playSlap(power);
      triggerShake(9 * power, 0.24);
      spawnParticles(pos.x, pos.y, isCrit ? 18 : 10, 'spit');
      spawnShockwave(pos.x, pos.y, '#ffde59');
      addScore(75, 9, pos.x, pos.y, 'BÉP MẶT!', '#ffde59', isCrit);
    }
  }
});

canvas.addEventListener('pointerup', () => {
  const p = state.pointer;
  if (!p.down || !faceEngine || state.challengeEnded) {
    p.down = false;
    sound.stopWaterSpray();
    return;
  }
  p.down = false;
  sound.stopWaterSpray();

  const rect = faceEngine.getSceneRect(viewW, viewH);
  const dragDist = Math.hypot(p.x - p.startX, p.y - p.startY);

  if (state.weapon === 'punch') {
    if (dragDist < 22) {
      const hitHead = faceEngine.isInsideHead(p.x, p.y, rect);
      const headCenter = faceEngine.getHeadScreenCenter(rect);
      const dirX = (p.x - headCenter.x) * 4.5 + (Math.random() - 0.5) * 90;
      const dirY = (p.y - headCenter.y) * 4.5 - 70;

      state.punchAnims.push({ x: p.x, y: p.y, t: 0, dur: 0.22 });

      if (hitHead) {
        const isCrit = Math.random() < 0.32;
        faceEngine.applyImpact(p.x, p.y, dirX * 2.8, dirY * 2.8, 105, rect, {
          addBruise: true,
          isSlap: false,
          isCrit,
        });
        if (isCrit) faceEngine.dizzyTime = 2.8;
        sound.playPunch(isCrit ? 1.6 : 1.0);
        triggerShake(isCrit ? 15 : 9, 0.24);
        spawnParticles(p.x, p.y, isCrit ? 16 : 9, 'spit');
        spawnShockwave(p.x, p.y, '#ff6b35');
        addScore(65, 8, p.x, p.y, 'BỐP!', '#ff6b35', isCrit);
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
      const head = faceEngine.getHeadScreenCenter(rect);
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
      r: 32, rot: 0,
      vRot: (vx >= 0 ? 1 : -1) * 16,
      bounced: false, life: 2.6,
    });
  } else if (state.weapon === 'pillow') {
    if (faceEngine.isInsideHead(p.x, p.y, rect) || dragDist > 20) {
      const head = faceEngine.getHeadScreenCenter(rect);
      const hitX = faceEngine.isInsideHead(p.x, p.y, rect) ? p.x : head.x;
      const hitY = faceEngine.isInsideHead(p.x, p.y, rect) ? p.y : head.y;
      faceEngine.applyImpact(hitX, hitY, p.vx * 20, 200, 145, rect, { addBruise: false });
      sound.playPillowHit();
      triggerShake(12, 0.26);
      spawnParticles(hitX, hitY, 26, 'feather');
      spawnShockwave(hitX, hitY, '#ffffff');
      addScore(75, 7, hitX, hitY, 'PHỤP GỐI!', '#ffffff', false);
    }
  }
});

let lastTime = performance.now();

function loop(now) {
  requestAnimationFrame(loop);
  let rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (!faceEngine) {
    ctx.clearRect(0, 0, viewW, viewH);
    ctx.fillStyle = '#fff';
    ctx.font = '600 18px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Đang tải ảnh thằng em...', viewW / 2, viewH / 2);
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
  } else {
    state.camZoomTarget = 1;
  }

  // Smooth camera zoom interpolation
  state.camZoom += (state.camZoomTarget - state.camZoom) * Math.min(1, rawDt * 10);

  updateGame(dt, rawDt);
  renderScene();
}

function updateGame(dt, rawDt) {
  const rect = faceEngine.getSceneRect(viewW, viewH);
  const p = state.pointer;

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
        const nose = faceEngine.getNoseScreenPos(rect);
        if (Math.hypot(p.x - nose.x, p.y - nose.y) < 120 || faceEngine.isInsideHead(p.x, p.y, rect)) {
          faceEngine.addStink(0.14, p.x, p.y, rect);
          addScore(45, 7, p.x, p.y - 20, 'THỐI QUÁ! 🤢', '#84cc16', false);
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
      const nose = faceEngine.getNoseScreenPos(rect);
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

  faceEngine.update(dt);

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

      const hitHead = faceEngine.isInsideHead(pr.x, pr.y, rect);
      const hitBody = pr.y > viewH * 0.25 && pr.x > rect.drawX && pr.x < rect.drawX + rect.drawW;
      if ((hitHead && pr.vy > -120) || (hitBody && pr.vy > 180)) {
        faceEngine.addBoogerSplat(pr.x, pr.y, pr.r * 1.45, rect, pr.isGolden);
        if (hitHead) {
          faceEngine.applyImpact(pr.x, pr.y, pr.vx * 0.22, pr.vy * 0.22, 55, rect, { addBruise: false });
        }
        sound.playSplat();
        spawnParticles(pr.x, pr.y, 8, 'booger');
        const pts = pr.isGolden ? 130 : 65;
        addScore(pts, pr.isGolden ? 10 : 6, pr.x, pr.y, pr.isGolden ? 'CỨT MŨI VÀNG!' : 'BẸP NHẦY!', '#7cff4f', pr.isGolden);
        state.projectiles.splice(i, 1);
      }
    } else if (pr.type === 'slipper') {
      pr.vy += 1100 * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.rot += pr.vRot * dt;

      if (!pr.bounced && faceEngine.isInsideHead(pr.x, pr.y, rect)) {
        pr.bounced = true;
        faceEngine.applyImpact(pr.x, pr.y, pr.vx * 0.38, pr.vy * 0.38, 115, rect, { addBruise: true });
        faceEngine.dizzyTime = 2.0;
        pr.vx = -pr.vx * 0.55 + (Math.random() - 0.5) * 180;
        pr.vy = -Math.abs(pr.vy) * 0.65 - 160;
        pr.vRot *= -1.2;
        sound.playSlipperHit();
        triggerShake(11, 0.24);
        spawnParticles(pr.x, pr.y, 10, 'spit');
        spawnShockwave(pr.x, pr.y, '#2de2e6');
        addScore(90, 11, pr.x, pr.y, 'BỘP TỔ ONG!', '#2de2e6', false);
      }

      if (pr.x < 0 || pr.x > viewW) pr.vx *= -0.7;
      if (pr.y > viewH + 60) state.projectiles.splice(i, 1);
    } else if (pr.type === 'water') {
      pr.vy += 320 * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (faceEngine.isInsideHead(pr.x, pr.y, rect)) {
        faceEngine.addWaterDrop(pr.x, pr.y, rect);
        faceEngine.applyImpact(pr.x, pr.y, pr.vx * 0.04, pr.vy * 0.04, 30, rect, { addBruise: false });
        spawnParticles(pr.x, pr.y, 2, 'water');
        if (Math.random() < 0.22) addScore(12, 2.2, pr.x, pr.y, 'XỊT!', '#2de2e6', false);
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

  if (state.speedLineTimer > 0) {
    state.speedLineTimer = Math.max(0, state.speedLineTimer - rawDt);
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
    const s = state.shockwaves[i];
    s.life -= dt;
    if (s.life <= 0) state.shockwaves.splice(i, 1);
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
  ctx.clearRect(0, 0, viewW, viewH);

  ctx.save();
  // Camera Zoom + Screen Shake
  if (state.camZoom > 1.002) {
    ctx.translate(state.camFocusX, state.camFocusY);
    ctx.scale(state.camZoom, state.camZoom);
    ctx.translate(-state.camFocusX, -state.camFocusY);
  }
  if (state.shakeTime > 0 && state.shakeMag > 0) {
    const sx = (Math.random() - 0.5) * state.shakeMag * 2;
    const sy = (Math.random() - 0.5) * state.shakeMag * 2;
    ctx.translate(sx, sy);
  }

  // 1. Face & Sleeping Scene
  faceEngine.render(ctx, viewW, viewH);

  // 2. Shockwaves
  for (const s of state.shockwaves) {
    const prog = 1 - s.life / s.maxLife;
    const rad = s.r + (s.maxR - s.r) * prog;
    ctx.save();
    ctx.globalAlpha = 1 - prog;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 6 * (1 - prog);
    ctx.beginPath();
    ctx.arc(s.x, s.y, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Slap motion blur trail
  if (state.slapTrail.length > 1) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < state.slapTrail.length; i++) {
      const a = state.slapTrail[i - 1];
      const b = state.slapTrail[i];
      ctx.strokeStyle = `rgba(255, 222, 89, ${Math.max(0, b.life / 0.16) * 0.75})`;
      ctx.lineWidth = 22 * (i / state.slapTrail.length);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. 3D Shaded Projectiles
  for (const pr of state.projectiles) {
    ctx.save();
    if (pr.type === 'booger') {
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.rot || 0);
      // Drop shadow
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.arc(4, 6, pr.r, 0, Math.PI * 2);
      ctx.fill();
      // 3D sphere booger
      const g = ctx.createRadialGradient(-pr.r * 0.3, -pr.r * 0.3, pr.r * 0.1, 0, 0, pr.r);
      g.addColorStop(0, pr.isGolden ? '#fef08a' : '#bef264');
      g.addColorStop(1, pr.isGolden ? '#ca8a04' : '#4d7c0f');
      ctx.fillStyle = g;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, pr.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (pr.type === 'slipper') {
      // Dynamic 3D shadow offset
      ctx.save();
      ctx.translate(pr.x + 12, pr.y + 18);
      ctx.rotate(pr.rot);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 0, pr.r * 0.52, pr.r * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.rot);
      draw3DSlipper(ctx, pr.r);
    } else if (pr.type === 'water') {
      ctx.translate(pr.x, pr.y);
      ctx.fillStyle = '#67e8f9';
      ctx.beginPath();
      ctx.arc(0, 0, pr.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 5. Booger Slingshot Stringy Mucus Aiming
  const p = state.pointer;
  if (p.down && state.weapon === 'booger') {
    const pullX = p.startX - p.x;
    const pullY = p.startY - p.y;
    const pullMag = Math.hypot(pullX, pullY);

    ctx.save();
    // Sticky mucus tether
    ctx.strokeStyle = p.isGoldenBooger ? 'rgba(250, 204, 21, 0.85)' : 'rgba(132, 204, 22, 0.85)';
    ctx.lineWidth = Math.max(2, 8 - pullMag * 0.025);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.startX, p.startY);
    ctx.quadraticCurveTo((p.startX + p.x) * 0.5, (p.startY + p.y) * 0.5 + 14, p.x, p.y);
    ctx.stroke();

    const bRad = (p.isGoldenBooger ? 14 : 10) + Math.min(6, p.holdTime * 8);
    ctx.fillStyle = p.isGoldenBooger ? '#e5d429' : '#84cc16';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, bRad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (pullMag > 16) {
      const vx = pullX * 6.4;
      const vy = pullY * 6.4;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let step = 1; step <= 10; step++) {
        const t = step * 0.055;
        const tx = p.x + vx * t;
        const ty = p.y + vy * t + 0.5 * 980 * t * t;
        ctx.beginPath();
        ctx.arc(tx, ty, 3.5 - step * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 6. 3D Pillow while dragging
  if (p.down && state.weapon === 'pillow') {
    draw3DPillow(ctx, p.x, p.y, Math.sin(performance.now() * 0.01) * 0.12);
  }

  // 7. 3D Stinky Sock while holding
  if (p.down && state.weapon === 'stink') {
    draw3DStinkySock(ctx, p.x, p.y);
  }

  // 8. 3D Water Gun in corner when active
  if (state.weapon === 'watergun') {
    draw3DWaterGun(ctx, viewW * 0.52, viewH - 12, p.x, p.y);
  }

  // 9. 3D Shaded Fist Punch Animations
  for (const pa of state.punchAnims) {
    const k = pa.t / pa.dur;
    const scale = 2.6 - Math.sin(k * Math.PI) * 1.65;
    draw3DFist(ctx, pa.x, pa.y, scale);
  }

  // 10. 3D Shaded Open Hand Slap Animations
  for (const sa of state.slapAnims) {
    const k = sa.t / sa.dur;
    const scale = 1.6 - Math.sin(k * Math.PI) * 0.6;
    draw3DSlapHand(ctx, sa.x, sa.y, sa.angle, scale, 1 - k);
  }

  // 11. Particles (spit, flying teeth, feathers, stink clouds, Zzz)
  for (const pt of state.particles) {
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(pt.x, pt.y);
    if (pt.type === 'feather') {
      ctx.rotate(pt.rot);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, pt.size, pt.size * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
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
      ctx.fillStyle = 'rgba(220, 248, 255, 0.9)';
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

  // 12. Screen Glass Cracks on Crits
  for (const cr of state.screenCracks) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, cr.life * 0.65);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 2;
    for (const r of cr.rays) {
      ctx.beginPath();
      ctx.moveTo(cr.x, cr.y);
      const midX = cr.x + Math.cos(r.a + 0.1) * r.len * 0.5;
      const midY = cr.y + Math.sin(r.a + 0.1) * r.len * 0.5;
      ctx.lineTo(midX, midY);
      ctx.lineTo(cr.x + Math.cos(r.a) * r.len, cr.y + Math.sin(r.a) * r.len);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 13. Dramatic edge speed-lines on critical hits (never covers the face)
  if (state.speedLineTimer > 0) {
    const alpha = Math.min(0.65, state.speedLineTimer * 1.5);
    const maxR = Math.hypot(viewW, viewH) * 0.7;
    const innerR = Math.min(viewW, viewH) * 0.34;
    ctx.save();
    ctx.translate(viewW * 0.5, viewH * 0.42);
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + (state.speedLineTimer * 2);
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

// ===== 3D-SHADED PROCEDURAL WEAPON RENDERERS =====

function draw3DFist(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(6, 10, 34, 30, 0, 0, Math.PI * 2);
  ctx.fill();

  // Skin gradient fist
  const grad = ctx.createRadialGradient(-10, -10, 6, 0, 0, 38);
  grad.addColorStop(0, '#ffdfc4');
  grad.addColorStop(0.65, '#f0b284');
  grad.addColorStop(1, '#b87346');

  ctx.fillStyle = grad;
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-32, -26, 64, 52, 18);
  ctx.fill();
  ctx.stroke();

  // Knuckles
  for (let i = -1.5; i <= 1.5; i += 1) {
    ctx.beginPath();
    ctx.ellipse(i * 14, -14, 7, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // Thumb tucked across
  ctx.beginPath();
  ctx.roundRect(-22, 6, 36, 16, 8);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function draw3DSlapHand(ctx, x, y, angle, scale, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle + Math.PI * 0.5);
  ctx.scale(scale, scale);

  const grad = ctx.createLinearGradient(-20, -40, 20, 30);
  grad.addColorStop(0, '#ffe3cb');
  grad.addColorStop(1, '#d99366');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 2.5;

  // Palm
  ctx.beginPath();
  ctx.ellipse(0, 10, 22, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 5 fingers
  const fAngles = [-0.45, -0.2, 0.04, 0.28, 0.68];
  fAngles.forEach((a, idx) => {
    ctx.save();
    ctx.rotate(a);
    const len = idx === 4 ? 22 : 34;
    ctx.beginPath();
    ctx.roundRect(-5, -14 - len, 10, len, 5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });
  ctx.restore();
}

function draw3DSlipper(ctx, r) {
  // Classic Vietnamese Dép Tổ Ong (Honeycomb beige/white) with 3D rim
  ctx.fillStyle = '#e5e7eb';
  ctx.strokeStyle = '#0b0e17';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.54, r * 1.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner foot bed
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.42, r * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wide strap with honeycomb holes
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#0b0e17';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-r * 0.44, -r * 0.45, r * 0.88, r * 0.46, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  for (let hx = -1; hx <= 1; hx++) {
    for (let hy = -1; hy <= 0; hy++) {
      ctx.beginPath();
      ctx.arc(hx * r * 0.2, -r * 0.16 + hy * r * 0.16, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function draw3DPillow(ctx, x, y, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.roundRect(-52, -30, 108, 70, 20);
  ctx.fill();

  const grad = ctx.createRadialGradient(-15, -12, 8, 0, 0, 75);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#cbd5e1');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(-54, -34, 108, 68, 20);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function draw3DStinkySock(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.35 + Math.sin(performance.now() * 0.015) * 0.12);

  // Dirty brownish-green sock
  const grad = ctx.createLinearGradient(-20, -35, 25, 30);
  grad.addColorStop(0, '#d6d3d1');
  grad.addColorStop(0.6, '#a3b18a');
  grad.addColorStop(1, '#6b705c');

  ctx.fillStyle = grad;
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-14, -36);
  ctx.lineTo(14, -36);
  ctx.lineTo(14, 10);
  ctx.quadraticCurveTo(14, 24, 34, 24);
  ctx.arc(34, 12, 12, Math.PI * 0.5, -Math.PI * 0.5, true);
  ctx.lineTo(10, 0);
  ctx.lineTo(-14, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Stink lines
  ctx.strokeStyle = '#84cc16';
  ctx.lineWidth = 2.5;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 14, -44);
    ctx.quadraticCurveTo(i * 14 + 6, -54, i * 14 - 4, -64);
    ctx.stroke();
  }
  ctx.restore();
}

function draw3DWaterGun(ctx, gx, gy, aimX, aimY) {
  const ang = Math.atan2(aimY - gy, aimX - gx);
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(ang);
  ctx.fillStyle = '#06b6d4';
  ctx.strokeStyle = '#083344';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(0, -10, 48, 20, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.roundRect(44, -6, 12, 12, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

requestAnimationFrame(loop);
