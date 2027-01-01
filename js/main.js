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
  punch: 'Vuốt nhanh qua mặt để TÁT, chạm thẳng để ĐẤM!',
  booger: 'Giữ để ngoáy mũi, kéo ngược như ná cao su rồi thả!',
  slipper: 'Kéo & vung tay để phi Dép Lào nảy tưng tưng!',
  pillow: 'Kéo gối đập thẳng vào mặt cho bay lông vũ!',
  watergun: 'Giữ vào màn hình để xịt súng nước rửa trôi vết bẩn!',
};

const sound = new SoundEngine();
let faceEngine = null;

// Game State
const state = {
  started: false,
  mode: 'sandbox', // 'sandbox' | 'challenge'
  weapon: 'punch',
  score: 0,
  bestScore: Number(localStorage.getItem('troll_bro_best') || 0),
  meter: 0, // 0..100 (Cay Cú in sandbox, Độ Tỉnh Ngủ in challenge)
  timeLeft: 30,
  combo: 0,
  maxCombo: 0,
  comboTimer: 0,
  challengeEnded: false,

  // Juice & Timing
  hitStop: 0,
  slowMoTimer: 0,
  shakeTime: 0,
  shakeMag: 0,
  snoreTimer: 2.0,
  zzzTimer: 0.7,

  // Pointer & Weapon interaction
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

  // Active Entities
  projectiles: [], // boogers, slippers, water streams
  particles: [],   // sweat, feathers, sparks, water splash, Zzz
  popTexts: [],    // comic floating texts
  punchAnims: [],  // zooming boxing gloves
  slapTrail: [],   // motion blur trail for hand slap
  shockwaves: [],  // expanding impact rings
};

// Resize Canvas with DPR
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

// Load Brother Photo
const brotherImg = new Image();
brotherImg.src = 'assets/brother.jpg';
brotherImg.onload = () => {
  faceEngine = new FaceMeshEngine(brotherImg);
};

// UI Handlers
function setWeapon(w) {
  state.weapon = w;
  weaponBtns.forEach((b) => b.classList.toggle('active', b.dataset.weapon === w));
  hintToastEl.textContent = HINTS[w] || '';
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
  state.shockwaves = [];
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
  spawnPopText(viewW * 0.5, viewH * 0.3, 'SẠCH BÓNG! ✨', '#2de2e6', 24);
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

btnSwitchSandbox.addEventListener('click', () => {
  setMode('sandbox');
});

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

// Juice Helpers
function triggerShake(mag, time = 0.22) {
  state.shakeMag = Math.max(state.shakeMag, mag);
  state.shakeTime = Math.max(state.shakeTime, time);
}

function addScore(basePoints, meterGain, x, y, label, color = '#ffd13b', isCrit = false) {
  state.combo += 1;
  state.maxCombo = Math.max(state.maxCombo, state.combo);
  state.comboTimer = 2.1;

  const mult = 1 + Math.min(2.5, (state.combo - 1) * 0.15);
  const pts = Math.round(basePoints * mult * (isCrit ? 1.8 : 1));
  state.score += pts;

  if (state.mode === 'sandbox') {
    state.meter = Math.min(100, state.meter + meterGain * 0.6);
  } else {
    state.meter = Math.min(100, state.meter + meterGain);
  }

  if (isCrit) {
    state.hitStop = 0.055;
    state.slowMoTimer = 0.34;
    sound.playCrit();
    spawnPopText(x, y - 28, `CHÍ MẠNG! +${pts}`, '#ff3b7f', 28);
  } else {
    spawnPopText(x, y, `${label} +${pts}`, color, 22);
  }

  updateHUD();

  if (state.mode === 'challenge' && state.meter >= 100 && !state.challengeEnded) {
    endChallenge('awake');
  }
}

function endChallenge(reason) {
  state.challengeEnded = true;
  state.pointer.down = false;
  sound.stopWaterSpray();
  sound.playWakeUp();
  triggerShake(16, 0.45);

  if (faceEngine) {
    faceEngine.isAwake = true;
  }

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
  if (state.score >= 3000) rank = 'Thần Sầu Cứt Mũi 👑';
  else if (state.score >= 1800) rank = 'Cao Thủ Dép Lào 🩴';
  else if (state.score >= 900) rank = 'Thánh Tát Sấp Mặt 🥊';
  resultRankEl.textContent = `Danh hiệu: ${rank}`;

  setTimeout(() => {
    resultOverlay.classList.remove('hidden');
  }, 650);
}

function spawnPopText(x, y, text, color = '#ffd13b', size = 22) {
  state.popTexts.push({
    x,
    y,
    vy: -75 - Math.random() * 35,
    text,
    color,
    size,
    life: 0.85,
    maxLife: 0.85,
  });
}

function spawnParticles(x, y, count, type) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = type === 'feather' ? 60 + Math.random() * 140 : 120 + Math.random() * 240;
    state.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - (type === 'feather' ? 70 : 40),
      size: type === 'feather' ? 8 + Math.random() * 8 : 3 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 8,
      type,
      life: type === 'feather' ? 1.6 + Math.random() * 0.7 : 0.45 + Math.random() * 0.3,
      maxLife: type === 'feather' ? 2.1 : 0.7,
    });
  }
}

function spawnShockwave(x, y, color = '#ffd13b') {
  state.shockwaves.push({ x, y, r: 10, maxR: 95, color, life: 0.28, maxLife: 0.28 });
}

// Pointer Input (Unified Mouse + Touch)
function getCanvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: e.clientX - r.left,
    y: e.clientY - r.top,
  };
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
    const distNose = Math.hypot(pos.x - nose.x, pos.y - nose.y);
    p.isGoldenBooger = distNose < 55;
    sound.playPickBooger();
  } else if (state.weapon === 'watergun') {
    sound.startWaterSpray();
  } else if (state.weapon === 'punch') {
    state.slapTrail = [{ x: pos.x, y: pos.y, life: 0.16 }];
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

    // Fast swipe across head = SLAP!
    if (speed > 14 && p.slapCooldown <= 0 && faceEngine.isInsideHead(pos.x, pos.y, rect)) {
      p.slapCooldown = 0.22;
      const power = Math.min(2.2, speed / 22);
      const isCrit = power > 1.55;
      faceEngine.applyImpact(pos.x, pos.y, p.vx * 16, p.vy * 16, 90, rect, true);
      if (isCrit) faceEngine.dizzyTime = 2.4;

      sound.playSlap(power);
      triggerShake(8 * power, 0.22);
      spawnParticles(pos.x, pos.y, isCrit ? 16 : 9, 'spark');
      spawnShockwave(pos.x, pos.y, '#ffde59');
      addScore(65, 9, pos.x, pos.y, 'BÉP!', '#ffde59', isCrit);
    }
  }
});

canvas.addEventListener('pointerup', (e) => {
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
    // Tap / short click = PUNCH!
    if (dragDist < 22) {
      const hitHead = faceEngine.isInsideHead(p.x, p.y, rect);
      const headCenter = faceEngine.getHeadScreenCenter(rect);
      const dirX = (p.x - headCenter.x) * 4 + (Math.random() - 0.5) * 90;
      const dirY = (p.y - headCenter.y) * 4 - 60;

      state.punchAnims.push({ x: p.x, y: p.y, t: 0, dur: 0.22 });

      if (hitHead) {
        const isCrit = Math.random() < 0.28;
        faceEngine.applyImpact(p.x, p.y, dirX * 2.5, dirY * 2.5, 100, rect, true);
        if (isCrit) faceEngine.dizzyTime = 2.6;
        sound.playPunch(isCrit ? 1.5 : 1);
        triggerShake(isCrit ? 13 : 8, 0.22);
        spawnParticles(p.x, p.y, isCrit ? 16 : 8, 'spark');
        spawnShockwave(p.x, p.y, '#ff6b35');
        addScore(55, 8, p.x, p.y, 'BỐP!', '#ff6b35', isCrit);
      } else {
        sound.playPillowHit();
        spawnParticles(p.x, p.y, 4, 'spark');
      }
    }
  } else if (state.weapon === 'booger') {
    // Slingshot release
    const pullX = p.startX - p.x;
    const pullY = p.startY - p.y;
    const pullMag = Math.hypot(pullX, pullY);
    if (pullMag > 18) {
      const launchMult = 6.2;
      sound.playShootBooger();
      state.projectiles.push({
        type: 'booger',
        x: p.x,
        y: p.y,
        vx: pullX * launchMult,
        vy: pullY * launchMult,
        r: p.isGoldenBooger ? 14 : 10,
        isGolden: p.isGoldenBooger,
        rot: 0,
        vRot: 8,
        life: 3.0,
      });
    }
  } else if (state.weapon === 'slipper') {
    // Toss slipper toward head or along flick
    let vx = p.vx * 28;
    let vy = p.vy * 28;
    if (Math.hypot(vx, vy) < 220) {
      const head = faceEngine.getHeadScreenCenter(rect);
      const dx = head.x - p.x;
      const dy = head.y - p.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      vx = (dx / len) * 760;
      vy = (dy / len) * 760 - 180;
    }
    state.projectiles.push({
      type: 'slipper',
      x: p.x,
      y: p.y,
      vx: Math.max(-1100, Math.min(1100, vx)),
      vy: Math.max(-1100, Math.min(1100, vy)),
      r: 28,
      rot: 0,
      vRot: (vx >= 0 ? 1 : -1) * 16,
      bounced: false,
      life: 2.6,
    });
  } else if (state.weapon === 'pillow') {
    if (faceEngine.isInsideHead(p.x, p.y, rect) || dragDist > 20) {
      const head = faceEngine.getHeadScreenCenter(rect);
      const hitX = faceEngine.isInsideHead(p.x, p.y, rect) ? p.x : head.x;
      const hitY = faceEngine.isInsideHead(p.x, p.y, rect) ? p.y : head.y;
      faceEngine.applyImpact(hitX, hitY, p.vx * 18, 180, 140, rect, false);
      sound.playPillowHit();
      triggerShake(11, 0.25);
      spawnParticles(hitX, hitY, 22, 'feather');
      spawnShockwave(hitX, hitY, '#ffffff');
      addScore(70, 7, hitX, hitY, 'PHỤP!', '#ffffff', false);
    }
  }
});

// Main Update & Render Loop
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

  // Hit-stop freeze for juicy impacts
  if (state.hitStop > 0) {
    state.hitStop -= rawDt;
    renderScene();
    return;
  }

  // Slow motion on crits
  let dt = rawDt;
  if (state.slowMoTimer > 0) {
    state.slowMoTimer -= rawDt;
    dt *= 0.35;
  }

  updateGame(dt, rawDt);
  renderScene();
}

function updateGame(dt, rawDt) {
  const rect = faceEngine.getSceneRect(viewW, viewH);
  const p = state.pointer;

  if (p.down) {
    p.holdTime += rawDt;
    if (p.slapCooldown > 0) p.slapCooldown -= rawDt;

    // Water gun continuous stream
    if (state.weapon === 'watergun' && state.started && !state.challengeEnded) {
      const gunX = viewW * 0.5;
      const gunY = viewH - 20;
      const dx = p.x - gunX;
      const dy = p.y - gunY;
      const len = Math.max(1, Math.hypot(dx, dy));
      for (let i = 0; i < 2; i++) {
        state.projectiles.push({
          type: 'water',
          x: gunX + (Math.random() - 0.5) * 8,
          y: gunY,
          vx: (dx / len) * 980 + (Math.random() - 0.5) * 70,
          vy: (dy / len) * 980 + (Math.random() - 0.5) * 70,
          r: 5,
          life: 1.0,
        });
      }
    }
  }

  // Challenge timer
  if (state.started && state.mode === 'challenge' && !state.challengeEnded) {
    state.timeLeft -= rawDt;
    timerValueEl.textContent = Math.max(0, Math.ceil(state.timeLeft));
    if (state.timeLeft <= 0) {
      endChallenge('time');
    }
  }

  // Combo decay
  if (state.combo > 0) {
    state.comboTimer -= rawDt;
    if (state.comboTimer <= 0) {
      state.combo = 0;
      updateHUD();
    }
  }

  // Shake decay
  if (state.shakeTime > 0) {
    state.shakeTime -= rawDt;
    if (state.shakeTime <= 0) state.shakeMag = 0;
  }

  // Idle sleeping Zzz & snore
  if (state.started && !state.challengeEnded) {
    state.zzzTimer -= rawDt;
    if (state.zzzTimer <= 0) {
      state.zzzTimer = 1.1;
      const nose = faceEngine.getNoseScreenPos(rect);
      state.particles.push({
        x: nose.x + 12,
        y: nose.y - 10,
        vx: 18 + Math.random() * 14,
        vy: -42,
        size: 16,
        type: 'zzz',
        life: 1.6,
        maxLife: 1.6,
      });
    }

    state.snoreTimer -= rawDt;
    if (state.snoreTimer <= 0) {
      state.snoreTimer = 3.2;
      if (state.combo === 0) sound.playSnore();
    }
  }

  faceEngine.update(dt);

  // Update projectiles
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

      // Splat when reaching head or body area
      const hitHead = faceEngine.isInsideHead(pr.x, pr.y, rect);
      const hitBody = pr.y > viewH * 0.25 && pr.x > rect.drawX && pr.x < rect.drawX + rect.drawW;
      if ((hitHead && pr.vy > -120) || (hitBody && pr.vy > 180)) {
        faceEngine.addBoogerSplat(pr.x, pr.y, pr.r * 1.45, rect, pr.isGolden);
        if (hitHead) {
          faceEngine.applyImpact(pr.x, pr.y, pr.vx * 0.2, pr.vy * 0.2, 50, rect, false);
        }
        sound.playSplat();
        spawnParticles(pr.x, pr.y, 7, 'booger');
        const pts = pr.isGolden ? 120 : 60;
        addScore(pts, pr.isGolden ? 10 : 6, pr.x, pr.y, pr.isGolden ? 'CỨT MŨI VÀNG!' : 'BẸP!', '#7cff4f', pr.isGolden);
        state.projectiles.splice(i, 1);
      }
    } else if (pr.type === 'slipper') {
      pr.vy += 1100 * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.rot += pr.vRot * dt;

      if (!pr.bounced && faceEngine.isInsideHead(pr.x, pr.y, rect)) {
        pr.bounced = true;
        faceEngine.applyImpact(pr.x, pr.y, pr.vx * 0.35, pr.vy * 0.35, 110, rect, true);
        faceEngine.dizzyTime = 1.8;
        pr.vx = -pr.vx * 0.55 + (Math.random() - 0.5) * 180;
        pr.vy = -Math.abs(pr.vy) * 0.65 - 160;
        pr.vRot *= -1.2;
        sound.playSlipperHit();
        triggerShake(10, 0.22);
        spawnParticles(pr.x, pr.y, 10, 'spark');
        spawnShockwave(pr.x, pr.y, '#2de2e6');
        addScore(85, 11, pr.x, pr.y, 'BỘP DÉP!', '#2de2e6', false);
      }

      if (pr.x < 0 || pr.x > viewW) pr.vx *= -0.7;
      if (pr.y > viewH + 60) state.projectiles.splice(i, 1);
    } else if (pr.type === 'water') {
      pr.vy += 320 * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (faceEngine.isInsideHead(pr.x, pr.y, rect)) {
        faceEngine.addWaterDrop(pr.x, pr.y, rect);
        faceEngine.applyImpact(pr.x, pr.y, pr.vx * 0.04, pr.vy * 0.04, 30, rect, false);
        spawnParticles(pr.x, pr.y, 2, 'water');
        if (Math.random() < 0.22) {
          addScore(12, 2.2, pr.x, pr.y, 'XỊT!', '#2de2e6', false);
        }
        state.projectiles.splice(i, 1);
      }
    }
  }

  // Update particles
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
    } else if (pt.type === 'zzz') {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    } else {
      pt.vy += 500 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }
  }

  // Update popTexts
  for (let i = state.popTexts.length - 1; i >= 0; i--) {
    const t = state.popTexts[i];
    t.life -= dt;
    t.y += t.vy * dt;
    t.vy *= 0.94;
    if (t.life <= 0) state.popTexts.splice(i, 1);
  }

  // Update punchAnims
  for (let i = state.punchAnims.length - 1; i >= 0; i--) {
    state.punchAnims[i].t += rawDt;
    if (state.punchAnims[i].t >= state.punchAnims[i].dur) {
      state.punchAnims.splice(i, 1);
    }
  }

  // Update shockwaves
  for (let i = state.shockwaves.length - 1; i >= 0; i--) {
    const s = state.shockwaves[i];
    s.life -= dt;
    if (s.life <= 0) state.shockwaves.splice(i, 1);
  }

  // Update slap trail
  for (let i = state.slapTrail.length - 1; i >= 0; i--) {
    state.slapTrail[i].life -= rawDt;
    if (state.slapTrail[i].life <= 0) state.slapTrail.splice(i, 1);
  }
}

function renderScene() {
  ctx.clearRect(0, 0, viewW, viewH);

  ctx.save();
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
    ctx.lineWidth = 5 * (1 - prog);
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
      ctx.strokeStyle = `rgba(255, 222, 89, ${Math.max(0, b.life / 0.16) * 0.7})`;
      ctx.lineWidth = 18 * (i / state.slapTrail.length);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Projectiles
  for (const pr of state.projectiles) {
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.rot || 0);
    if (pr.type === 'booger') {
      ctx.fillStyle = pr.isGolden ? '#e5d429' : '#7cff4f';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, pr.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (pr.type === 'slipper') {
      drawSlipper(ctx, pr.r);
    } else if (pr.type === 'water') {
      ctx.fillStyle = '#4ce6ff';
      ctx.beginPath();
      ctx.arc(0, 0, pr.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 5. Booger Slingshot Aiming UI
  const p = state.pointer;
  if (p.down && state.weapon === 'booger') {
    const pullX = p.startX - p.x;
    const pullY = p.startY - p.y;
    const pullMag = Math.hypot(pullX, pullY);

    // Elastic band
    ctx.save();
    ctx.strokeStyle = p.isGoldenBooger ? '#ffd13b' : '#7cff4f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(p.startX, p.startY);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();

    // Growing booger at finger
    const bRad = (p.isGoldenBooger ? 14 : 10) + Math.min(5, p.holdTime * 8);
    ctx.fillStyle = p.isGoldenBooger ? '#e5d429' : '#7cff4f';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, bRad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Dotted trajectory preview
    if (pullMag > 18) {
      const vx = pullX * 6.2;
      const vy = pullY * 6.2;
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

  // 6. Pillow preview while dragging
  if (p.down && state.weapon === 'pillow') {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.sin(performance.now() * 0.01) * 0.12);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-48, -32, 96, 64, 18);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 7. Punch boxing glove zoom animations
  for (const pa of state.punchAnims) {
    const k = pa.t / pa.dur;
    const scale = 1.9 - Math.sin(k * Math.PI) * 1.1;
    ctx.save();
    ctx.translate(pa.x, pa.y);
    ctx.scale(scale, scale);
    ctx.font = '48px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🥊', 0, 0);
    ctx.restore();
  }

  // 8. Particles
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

  // 9. Floating Comic Texts
  for (const t of state.popTexts) {
    const alpha = Math.min(1, (t.life / t.maxLife) * 1.5);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `700 ${t.size}px Fredoka, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#0b0e17';
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
    ctx.restore();
  }

  ctx.restore();
}

function drawSlipper(ctx, r) {
  // Classic Vietnamese blue/white Dép Lào
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0b0e17';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.52, r * 1.05, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Blue sole trim & Y-strap
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.38, r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#93c5fd';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.52);
  ctx.lineTo(-r * 0.32, r * 0.15);
  ctx.moveTo(0, -r * 0.52);
  ctx.lineTo(r * 0.32, r * 0.15);
  ctx.stroke();
}

requestAnimationFrame(loop);
