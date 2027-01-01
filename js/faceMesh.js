/**
 * FaceMeshEngine v2:
 * - 14x14 spring-deformable mesh with asymmetric cheek swelling
 * - Hyper-reactive cartoon-real facial overlays:
 *   snot bubble while sleeping, drool, jaw-drop screaming mouth,
 *   rolled/googly eyes on impact, slap handprints, green stink tint,
 *   X-ray skull flash on crits, and animated buzzing flies.
 */
export class FaceMeshEngine {
  constructor(image) {
    this.img = image;
    this.imgW = image.width;   // 960
    this.imgH = image.height;  // 1280

    this.headBox = {
      nx: 0.19,
      ny: 0.07,
      nw: 0.37,
      nh: 0.31,
    };

    // Normalized landmarks on brother.jpg
    this.noseNorm = { x: 0.316, y: 0.247 };
    this.mouthNorm = { x: 0.334, y: 0.289 };
    this.eyeLNorm = { x: 0.305, y: 0.212 };
    this.eyeRNorm = { x: 0.375, y: 0.214 };

    this.headCanvas = document.createElement('canvas');
    this.headCanvas.width = Math.round(this.imgW * this.headBox.nw);
    this.headCanvas.height = Math.round(this.imgH * this.headBox.nh);
    this._buildFeatheredHead();

    // 14x14 high-res jelly mesh
    this.cols = 14;
    this.rows = 14;
    this.vertices = [];
    for (let r = 0; r <= this.rows; r++) {
      for (let c = 0; c <= this.cols; c++) {
        const u = c / this.cols;
        const v = r / this.rows;
        this.vertices.push({
          u, v,
          dx: 0, dy: 0,
          vx: 0, vy: 0,
          pinned: r === 0 || r === this.rows || c === 0 || c === this.cols,
        });
      }
    }

    this.headSpring = {
      ox: 0, oy: 0, vx: 0, vy: 0,
      rot: 0, vRot: 0,
      sx: 1, sy: 1, vsx: 0, vsy: 0,
    };

    // Gross-out & reaction states
    this.bruises = [];
    this.handprints = [];
    this.bandaids = [];
    this.boogers = [];
    this.waterDrops = [];
    this.flies = [];
    this.droolLen = 0.015;
    this.snotBubble = 0;
    this.snotPoppedTimer = 0;

    this.hurtTimer = 0;
    this.xrayTimer = 0;
    this.stinkLevel = 0; // 0..1 green face tint
    this.swellingL = 0;
    this.swellingR = 0;
    this.dizzyTime = 0;
    this.breathTime = 0;
    this.isAwake = false;
  }

  _buildFeatheredHead() {
    const ctx = this.headCanvas.getContext('2d');
    const w = this.headCanvas.width;
    const h = this.headCanvas.height;
    const sx = this.imgW * this.headBox.nx;
    const sy = this.imgH * this.headBox.ny;

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.drawImage(this.img, sx, sy, w, h, 0, 0, w, h);

    ctx.globalCompositeOperation = 'destination-in';
    const grad = ctx.createRadialGradient(
      w * 0.48, h * 0.52, Math.min(w, h) * 0.28,
      w * 0.48, h * 0.52, Math.max(w, h) * 0.52
    );
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.72, 'rgba(0,0,0,0.96)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  getSceneRect(canvasW, canvasH) {
    const cropX = 40;
    const cropY = 20;
    const cropW = 860;
    const cropH = 1140;
    const cropAspect = cropW / cropH;
    const viewAspect = canvasW / canvasH;

    let drawW, drawH;
    if (viewAspect > cropAspect) {
      drawH = canvasH * 0.98;
      drawW = drawH * cropAspect;
    } else {
      drawW = canvasW * 1.02;
      drawH = drawW / cropAspect;
    }

    const drawX = (canvasW - drawW) * 0.5;
    const drawY = (canvasH - drawH) * 0.35;
    return { cropX, cropY, cropW, cropH, drawX, drawY, drawW, drawH };
  }

  normToScreen(nx, ny, rect) {
    const px = nx * this.imgW;
    const py = ny * this.imgH;
    return {
      x: rect.drawX + ((px - rect.cropX) / rect.cropW) * rect.drawW,
      y: rect.drawY + ((py - rect.cropY) / rect.cropH) * rect.drawH,
    };
  }

  screenToNorm(sx, sy, rect) {
    const px = rect.cropX + ((sx - rect.drawX) / rect.drawW) * rect.cropW;
    const py = rect.cropY + ((sy - rect.drawY) / rect.cropH) * rect.cropH;
    return { nx: px / this.imgW, ny: py / this.imgH };
  }

  getHeadScreenCenter(rect) {
    return this.normToScreen(
      this.headBox.nx + this.headBox.nw * 0.48,
      this.headBox.ny + this.headBox.nh * 0.52,
      rect
    );
  }

  getNoseScreenPos(rect) {
    const p = this.normToScreen(this.noseNorm.x, this.noseNorm.y, rect);
    return {
      x: p.x + this.headSpring.ox * 0.7,
      y: p.y + this.headSpring.oy * 0.7,
    };
  }

  getMouthScreenPos(rect) {
    const p = this.normToScreen(this.mouthNorm.x, this.mouthNorm.y, rect);
    return {
      x: p.x + this.headSpring.ox * 0.7,
      y: p.y + this.headSpring.oy * 0.7,
    };
  }

  isInsideHead(sx, sy, rect) {
    const { nx, ny } = this.screenToNorm(sx, sy, rect);
    const cx = this.headBox.nx + this.headBox.nw * 0.48;
    const cy = this.headBox.ny + this.headBox.nh * 0.52;
    const rx = this.headBox.nw * 0.48;
    const ry = this.headBox.nh * 0.52;
    return ((nx - cx) / rx) ** 2 + ((ny - cy) / ry) ** 2 <= 1.15;
  }

  applyImpact(sx, sy, fx, fy, radiusPx, rect, options = {}) {
    const { addBruise = true, isSlap = false, isCrit = false, angle = 0 } = options;
    const { nx, ny } = this.screenToNorm(sx, sy, rect);
    const uHit = (nx - this.headBox.nx) / this.headBox.nw;
    const vHit = (ny - this.headBox.ny) / this.headBox.nh;

    // Deform mesh vertices with stronger jelly displacement
    for (const vert of this.vertices) {
      if (vert.pinned) continue;
      const du = vert.u - uHit;
      const dv = vert.v - vHit;
      const distSq = du * du + dv * dv;
      const falloff = Math.exp(-distSq / 0.095);
      vert.vx += fx * falloff * 0.78;
      vert.vy += fy * falloff * 0.78;
    }

    const forceMag = Math.hypot(fx, fy);
    this.headSpring.vx += fx * 0.36;
    this.headSpring.vy += fy * 0.36;
    this.headSpring.vRot += (fx * 0.003) * (vHit < 0.5 ? -1 : 1);
    this.headSpring.vsx -= Math.min(0.42, forceMag * 0.003);
    this.headSpring.vsy += Math.min(0.42, forceMag * 0.003);

    // Shock reaction!
    this.hurtTimer = Math.max(this.hurtTimer, isCrit ? 0.9 : 0.48);
    if (isCrit) {
      this.xrayTimer = 0.14;
    }

    // Pop sleeping snot bubble on hit!
    if (this.snotBubble > 0.2) {
      this.snotBubble = 0;
      this.snotPoppedTimer = 0.5;
    }

    if (addBruise && uHit >= 0.08 && uHit <= 0.92 && vHit >= 0.08 && vHit <= 0.92) {
      if (uHit < 0.5) this.swellingL = Math.min(1, this.swellingL + 0.12);
      else this.swellingR = Math.min(1, this.swellingR + 0.12);

      if (isSlap && this.handprints.length < 10) {
        this.handprints.push({
          nx, ny,
          rot: angle,
          alpha: 0.78,
        });
      }

      if (this.bruises.length < 32) {
        this.bruises.push({
          nx, ny,
          r: 0.025 + Math.random() * 0.022,
          alpha: 0.35 + Math.min(0.35, forceMag * 0.0035),
          hue: Math.random() > 0.4 ? '140, 25, 115' : '220, 35, 55',
        });
      }

      // Add comic band-aid occasionally after heavy damage
      if (this.bruises.length % 6 === 0 && this.bandaids.length < 4) {
        this.bandaids.push({
          nx, ny,
          rot: (Math.random() - 0.5) * 1.4,
        });
      }
    }
  }

  addStink(amount = 0.18, sx, sy, rect) {
    this.stinkLevel = Math.min(1, this.stinkLevel + amount);
    this.hurtTimer = Math.max(this.hurtTimer, 0.65);
    this._ensureFlies(rect, sx, sy, 2);
  }

  addBoogerSplat(sx, sy, size, rect, isGolden = false) {
    const { nx, ny } = this.screenToNorm(sx, sy, rect);
    const lobes = [];
    const count = 6 + Math.floor(Math.random() * 4);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const dist = 0.3 + Math.random() * 0.75;
      lobes.push({ ang, dist, r: 0.35 + Math.random() * 0.5 });
    }
    this.boogers.push({
      nx, ny, size, isGolden, lobes,
      slide: 0, alpha: 1,
    });
    if (this.boogers.length > 40) this.boogers.shift();
    this._ensureFlies(rect, sx, sy, 1);
  }

  _ensureFlies(rect, sx, sy, addCount = 1) {
    if (this.flies.length >= 12) return;
    const { nx, ny } = this.screenToNorm(sx, sy, rect);
    for (let i = 0; i < addCount; i++) {
      this.flies.push({
        nx: nx + (Math.random() - 0.5) * 0.08,
        ny: ny + (Math.random() - 0.5) * 0.08,
        phase: Math.random() * Math.PI * 2,
        speed: 3.5 + Math.random() * 3.5,
        rad: 0.02 + Math.random() * 0.035,
      });
    }
  }

  addWaterDrop(sx, sy, rect) {
    const { nx, ny } = this.screenToNorm(sx, sy, rect);
    this.waterDrops.push({
      nx, ny,
      r: 3 + Math.random() * 5,
      vy: 0.0002 + Math.random() * 0.00025,
      alpha: 0.85,
    });
    if (this.waterDrops.length > 65) this.waterDrops.shift();

    // Wash away boogers, handprints, stink & flies
    this.stinkLevel = Math.max(0, this.stinkLevel - 0.025);
    for (let i = this.boogers.length - 1; i >= 0; i--) {
      const b = this.boogers[i];
      if (Math.hypot(b.nx - nx, b.ny - ny) < 0.09) {
        b.alpha -= 0.16;
        b.ny += 0.004;
        if (b.alpha <= 0.05) this.boogers.splice(i, 1);
      }
    }
    for (let i = this.handprints.length - 1; i >= 0; i--) {
      const h = this.handprints[i];
      if (Math.hypot(h.nx - nx, h.ny - ny) < 0.1) {
        h.alpha -= 0.1;
        if (h.alpha <= 0.05) this.handprints.splice(i, 1);
      }
    }
    if (this.boogers.length === 0 && this.stinkLevel < 0.1) {
      this.flies = [];
    }
  }

  resetFace() {
    this.bruises = [];
    this.handprints = [];
    this.bandaids = [];
    this.boogers = [];
    this.waterDrops = [];
    this.flies = [];
    this.stinkLevel = 0;
    this.swellingL = 0;
    this.swellingR = 0;
    this.dizzyTime = 0;
    this.hurtTimer = 0;
    this.xrayTimer = 0;
    this.isAwake = false;
  }

  update(dt) {
    this.breathTime += dt;
    if (this.dizzyTime > 0) this.dizzyTime = Math.max(0, this.dizzyTime - dt);
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    if (this.xrayTimer > 0) this.xrayTimer = Math.max(0, this.xrayTimer - dt);
    if (this.snotPoppedTimer > 0) this.snotPoppedTimer = Math.max(0, this.snotPoppedTimer - dt);

    // Sleeping snot bubble & drool animation
    if (this.hurtTimer <= 0 && !this.isAwake) {
      this.snotBubble = 0.5 + 0.5 * Math.sin(this.breathTime * 2.1);
      this.droolLen = 0.018 + Math.abs(Math.sin(this.breathTime * 1.1)) * 0.025;
    }

    if (this.stinkLevel > 0) {
      this.stinkLevel = Math.max(0, this.stinkLevel - dt * 0.03);
    }

    // Mesh spring physics
    const stiffness = 195;
    const damping = 10.5;
    for (const vert of this.vertices) {
      if (vert.pinned) continue;
      const ax = -stiffness * vert.dx - damping * vert.vx;
      const ay = -stiffness * vert.dy - damping * vert.vy;
      vert.vx += ax * dt;
      vert.vy += ay * dt;
      vert.dx += vert.vx * dt;
      vert.dy += vert.vy * dt;
    }

    const hs = this.headSpring;
    hs.vx += (-150 * hs.ox - 10 * hs.vx) * dt;
    hs.vy += (-150 * hs.oy - 10 * hs.vy) * dt;
    hs.ox += hs.vx * dt;
    hs.oy += hs.vy * dt;

    hs.vRot += (-170 * hs.rot - 11 * hs.vRot) * dt;
    hs.rot += hs.vRot * dt;

    hs.vsx += (-190 * (hs.sx - 1) - 12 * hs.vsx) * dt;
    hs.vsy += (-190 * (hs.sy - 1) - 12 * hs.vsy) * dt;
    hs.sx += hs.vsx * dt;
    hs.sy += hs.vsy * dt;

    for (const b of this.boogers) {
      if (b.slide < 0.06) {
        const step = 0.005 * dt;
        b.ny += step;
        b.slide += step;
      }
    }

    for (let i = this.waterDrops.length - 1; i >= 0; i--) {
      const w = this.waterDrops[i];
      w.ny += w.vy * dt * 60;
      w.alpha -= 0.28 * dt;
      if (w.alpha <= 0) this.waterDrops.splice(i, 1);
    }

    for (const f of this.flies) {
      f.phase += f.speed * dt;
    }
  }

  render(ctx, canvasW, canvasH) {
    const rect = this.getSceneRect(canvasW, canvasH);
    const breathScale = 1 + Math.sin(this.breathTime * 2.1) * 0.006;

    // 1. Base sleeping photo
    ctx.save();
    const cx = rect.drawX + rect.drawW * 0.5;
    const cy = rect.drawY + rect.drawH * 0.65;
    ctx.translate(cx, cy);
    ctx.scale(breathScale, breathScale);
    ctx.translate(-cx, -cy);
    ctx.drawImage(
      this.img,
      rect.cropX, rect.cropY, rect.cropW, rect.cropH,
      rect.drawX, rect.drawY, rect.drawW, rect.drawH
    );
    ctx.restore();

    // 2. Deformed head mesh
    const topLeft = this.normToScreen(this.headBox.nx, this.headBox.ny, rect);
    const botRight = this.normToScreen(
      this.headBox.nx + this.headBox.nw,
      this.headBox.ny + this.headBox.nh,
      rect
    );
    const headW = botRight.x - topLeft.x;
    const headH = botRight.y - topLeft.y;
    const headCx = topLeft.x + headW * 0.48;
    const headCy = topLeft.y + headH * 0.52;

    ctx.save();
    ctx.translate(headCx + this.headSpring.ox, headCy + this.headSpring.oy);
    ctx.rotate(this.headSpring.rot);
    ctx.scale(this.headSpring.sx, this.headSpring.sy);
    ctx.translate(-headCx, -headCy);

    this._drawDeformedMesh(ctx, topLeft.x, topLeft.y, headW, headH);

    // 3. Green stink overlay if gassed by socks/fart
    if (this.stinkLevel > 0.02) {
      const g = ctx.createRadialGradient(headCx, headCy, headW * 0.1, headCx, headCy, headW * 0.52);
      g.addColorStop(0, `rgba(110, 210, 40, ${this.stinkLevel * 0.48})`);
      g.addColorStop(1, `rgba(110, 210, 40, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(headCx, headCy, headW * 0.52, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Cheek swelling bumps
    if (this.swellingL > 0.05) {
      const pL = this.normToScreen(0.285, 0.275, rect);
      const rad = rect.drawW * (0.028 + this.swellingL * 0.026);
      const g = ctx.createRadialGradient(pL.x, pL.y, 0, pL.x, pL.y, rad);
      g.addColorStop(0, `rgba(255, 95, 110, ${0.42 * this.swellingL})`);
      g.addColorStop(1, 'rgba(255, 95, 110, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pL.x, pL.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    if (this.swellingR > 0.05) {
      const pR = this.normToScreen(0.395, 0.272, rect);
      const rad = rect.drawW * (0.028 + this.swellingR * 0.026);
      const g = ctx.createRadialGradient(pR.x, pR.y, 0, pR.x, pR.y, rad);
      g.addColorStop(0, `rgba(255, 95, 110, ${0.42 * this.swellingR})`);
      g.addColorStop(1, 'rgba(255, 95, 110, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pR.x, pR.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Bruises & Slap Handprints
    for (const b of this.bruises) {
      const p = this.normToScreen(b.nx, b.ny, rect);
      const rad = b.r * rect.drawW;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
      g.addColorStop(0, `rgba(${b.hue}, ${b.alpha})`);
      g.addColorStop(0.65, `rgba(${b.hue}, ${b.alpha * 0.45})`);
      g.addColorStop(1, `rgba(${b.hue}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const hp of this.handprints) {
      const p = this.normToScreen(hp.nx, hp.ny, rect);
      this._drawHandprint(ctx, p.x, p.y, rect.drawW * 0.05, hp.rot, hp.alpha);
    }

    for (const ba of this.bandaids) {
      const p = this.normToScreen(ba.nx, ba.ny, rect);
      this._drawBandaid(ctx, p.x, p.y, rect.drawW * 0.055, ba.rot);
    }

    // 6. Exaggerated Facial Reactions (Eyes & Mouth)
    if (this.hurtTimer > 0 || this.isAwake) {
      this._drawShockedFace(ctx, rect);
    } else {
      // Sleeping drool + snot bubble!
      this._drawSleepingGrossness(ctx, rect);
    }

    // 7. X-Ray Skull Flash on Crits!
    if (this.xrayTimer > 0) {
      this._drawXraySkull(ctx, headCx, headCy, headW, headH);
    }

    // 8. Boogers stuck on face/shirt
    for (const b of this.boogers) {
      const p = this.normToScreen(b.nx, b.ny, rect);
      ctx.save();
      ctx.globalAlpha = b.alpha;
      ctx.translate(p.x, p.y);
      ctx.fillStyle = b.isGolden ? '#d9c826' : '#78b833';
      ctx.strokeStyle = b.isGolden ? '#736504' : '#3d6910';
      ctx.lineWidth = 1.8;

      ctx.beginPath();
      for (let i = 0; i < b.lobes.length; i++) {
        const l = b.lobes[i];
        const lx = Math.cos(l.ang) * b.size * l.dist * 0.52;
        const ly = Math.sin(l.ang) * b.size * l.dist * 0.52;
        ctx.moveTo(lx + b.size * l.r * 0.52, ly);
        ctx.arc(lx, ly, b.size * l.r * 0.52, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();

      // Stringy slime drip
      ctx.fillStyle = b.isGolden ? '#d9c826' : '#8fd43f';
      ctx.beginPath();
      ctx.ellipse(0, b.size * 0.55, b.size * 0.16, b.size * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.arc(-b.size * 0.2, -b.size * 0.2, b.size * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 9. Water droplets
    for (const w of this.waterDrops) {
      const p = this.normToScreen(w.nx, w.ny, rect);
      ctx.save();
      ctx.globalAlpha = w.alpha;
      ctx.fillStyle = 'rgba(135, 225, 255, 0.8)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, w.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 10. Buzzing flies
    for (const f of this.flies) {
      const fx = f.nx + Math.cos(f.phase) * f.rad;
      const fy = f.ny + Math.sin(f.phase * 1.7) * f.rad * 0.7;
      const p = this.normToScreen(fx, fy, rect);
      this._drawFly(ctx, p.x, p.y, f.phase);
    }

    // 11. Dizzy stars
    if (this.dizzyTime > 0) {
      const starOrbitY = topLeft.y + headH * 0.08;
      for (let i = 0; i < 3; i++) {
        const ang = this.breathTime * 5.5 + (i * Math.PI * 2) / 3;
        const sx = headCx + Math.cos(ang) * headW * 0.42;
        const sy = starOrbitY + Math.sin(ang) * headH * 0.08;
        this._drawStar(ctx, sx, sy, 11, '#ffd13b', '#111');
      }
    }

    ctx.restore();
    return rect;
  }

  _drawSleepingGrossness(ctx, rect) {
    // Drool strand from corner of mouth
    const mp = this.normToScreen(this.mouthNorm.x + 0.022, this.mouthNorm.y + 0.008, rect);
    const dLen = this.droolLen * rect.drawH;
    ctx.save();
    ctx.fillStyle = 'rgba(200, 240, 255, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mp.x - 2, mp.y);
    ctx.quadraticCurveTo(mp.x - 4, mp.y + dLen * 0.6, mp.x - 1, mp.y + dLen);
    ctx.arc(mp.x, mp.y + dLen, 4, Math.PI, 0, true);
    ctx.quadraticCurveTo(mp.x + 4, mp.y + dLen * 0.6, mp.x + 2, mp.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Expanding snot bubble from nostril!
    if (this.snotBubble > 0.08) {
      const np = this.normToScreen(this.noseNorm.x - 0.004, this.noseNorm.y + 0.006, rect);
      const r = rect.drawW * (0.012 + this.snotBubble * 0.028);
      ctx.fillStyle = 'rgba(180, 235, 255, 0.42)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(np.x - r * 0.3, np.y + r * 0.3, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(np.x - r * 0.6, np.y + r * 0.05, r * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawShockedFace(ctx, rect) {
    const eyeL = this.normToScreen(this.eyeLNorm.x, this.eyeLNorm.y, rect);
    const eyeR = this.normToScreen(this.eyeRNorm.x, this.eyeRNorm.y, rect);
    const mouth = this.normToScreen(this.mouthNorm.x, this.mouthNorm.y, rect);
    const eyeRSize = rect.drawW * 0.029;

    // Googly / rolled eyes!
    [eyeL, eyeR].forEach((ep, idx) => {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(ep.x, ep.y, eyeRSize * 1.15, eyeRSize * 0.9, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bloodshot veins when hurt
      ctx.strokeStyle = 'rgba(220, 40, 40, 0.65)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ep.x - eyeRSize * 0.8, ep.y);
      ctx.lineTo(ep.x - eyeRSize * 0.3, ep.y - 2);
      ctx.moveTo(ep.x + eyeRSize * 0.8, ep.y + 2);
      ctx.lineTo(ep.x + eyeRSize * 0.35, ep.y);
      ctx.stroke();

      // Cross-eyed / rolled pupils
      const px = ep.x + (idx === 0 ? 4 : -4) + Math.sin(this.breathTime * 22) * 2;
      const py = ep.y + (this.isAwake ? 0 : -4);
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(px, py, eyeRSize * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Screaming jaw-drop mouth
    const mw = rect.drawW * 0.044;
    const mh = rect.drawW * (this.isAwake ? 0.036 : 0.048);
    ctx.save();
    ctx.translate(mouth.x, mouth.y + 4);
    ctx.rotate(-0.18);
    ctx.fillStyle = '#4a0714';
    ctx.strokeStyle = '#1f0308';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, mw, mh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tongue
    ctx.fillStyle = '#ff6b8b';
    ctx.beginPath();
    ctx.ellipse(0, mh * 0.45, mw * 0.62, mh * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Upper teeth (with a missing gap if hurt a lot!)
    ctx.fillStyle = '#ffffff';
    const toothW = mw * 0.34;
    ctx.fillRect(-toothW * 1.1, -mh * 0.85, toothW, mh * 0.34);
    if (this.bruises.length < 10) {
      ctx.fillRect(toothW * 0.1, -mh * 0.85, toothW, mh * 0.34);
    }
    ctx.restore();
  }

  _drawXraySkull(ctx, cx, cy, w, h) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 12, 24, 0.72)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * 0.42, h * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#a5f3fc';
    ctx.fillStyle = 'rgba(207, 250, 254, 0.88)';
    ctx.lineWidth = 3;

    // Cranium
    ctx.beginPath();
    ctx.arc(cx, cy - h * 0.08, w * 0.24, Math.PI, 0);
    ctx.lineTo(cx + w * 0.18, cy + h * 0.16);
    ctx.lineTo(cx - w * 0.18, cy + h * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Eye sockets
    ctx.fillStyle = '#081826';
    ctx.beginPath();
    ctx.arc(cx - w * 0.09, cy - h * 0.04, w * 0.065, 0, Math.PI * 2);
    ctx.arc(cx + w * 0.09, cy - h * 0.04, w * 0.065, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawHandprint(ctx, x, y, size, rot, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(225, 29, 72, 0.72)';
    // Palm
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.42, size * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // 5 fingers
    const fingers = [-0.45, -0.2, 0.05, 0.3, 0.65];
    fingers.forEach((ang, i) => {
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

  _drawBandaid(ctx, x, y, size, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = '#f5cfa0';
    ctx.strokeStyle = '#9c6b3b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-size * 0.5, -size * 0.18, size, size * 0.36, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff5e6';
    ctx.fillRect(-size * 0.16, -size * 0.14, size * 0.32, size * 0.28);
    ctx.restore();
  }

  _drawFly(ctx, x, y, phase) {
    ctx.save();
    ctx.translate(x, y);
    // Wings flapping fast
    const wingY = Math.sin(phase * 14) * 3;
    ctx.fillStyle = 'rgba(235, 245, 255, 0.78)';
    ctx.beginPath();
    ctx.ellipse(-3, -3 + wingY, 4.5, 2.2, -0.5, 0, Math.PI * 2);
    ctx.ellipse(3, -3 - wingY, 4.5, 2.2, 0.5, 0, Math.PI * 2);
    ctx.fill();
    // Body
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.6, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawDeformedMesh(ctx, dx, dy, dw, dh) {
    const texW = this.headCanvas.width;
    const texH = this.headCanvas.height;
    const cols = this.cols;
    const rows = this.rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i00 = r * (cols + 1) + c;
        const i10 = i00 + 1;
        const i01 = i00 + (cols + 1);
        const i11 = i01 + 1;

        const v00 = this.vertices[i00];
        const v10 = this.vertices[i10];
        const v01 = this.vertices[i01];
        const v11 = this.vertices[i11];

        const x00 = dx + v00.u * dw + v00.dx;
        const y00 = dy + v00.v * dh + v00.dy;
        const x10 = dx + v10.u * dw + v10.dx;
        const y10 = dy + v10.v * dh + v10.dy;
        const x01 = dx + v01.u * dw + v01.dx;
        const y01 = dy + v01.v * dh + v01.dy;
        const x11 = dx + v11.u * dw + v11.dx;
        const y11 = dy + v11.v * dh + v11.dy;

        const u0 = v00.u * texW;
        const v0 = v00.v * texH;
        const u1 = v11.u * texW;
        const v1 = v11.v * texH;

        this._drawTexturedTriangle(ctx, this.headCanvas,
          x00, y00, x10, y10, x01, y01,
          u0, v0, u1, v0, u0, v1
        );
        this._drawTexturedTriangle(ctx, this.headCanvas,
          x10, y10, x11, y11, x01, y01,
          u1, v0, u1, v1, u0, v1
        );
      }
    }
  }

  _drawTexturedTriangle(ctx, img, x0, y0, x1, y1, x2, y2, u0, v0, u1, v1, u2, v2) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.closePath();
    ctx.clip();

    const denom = u0 * (v1 - v2) - v0 * (u1 - u2) + (u1 * v2 - v1 * u2);
    if (Math.abs(denom) < 0.0001) {
      ctx.restore();
      return;
    }

    const m11 = -(v0 * (x2 - x1) - v1 * x2 + v2 * x1 + (v1 - v2) * x0) / denom;
    const m12 = (v0 * (y2 - y1) - v1 * y2 + v2 * y1 + (v1 - v2) * y0) / denom;
    const m21 = (u0 * (x2 - x1) - u1 * x2 + u2 * x1 + (u1 - u2) * x0) / denom;
    const m22 = -(u0 * (y2 - y1) - u1 * y2 + u2 * y1 + (u1 - u2) * y0) / denom;
    const dx = (u0 * (v2 * x1 - v1 * x2) + v0 * (u1 * x2 - u2 * x1) + (u2 * v1 - u1 * v2) * x0) / denom;
    const dy = (u0 * (v2 * y1 - v1 * y2) + v0 * (u1 * y2 - u2 * y1) + (u2 * v1 - u1 * v2) * y0) / denom;

    ctx.transform(m11, m12, m21, m22, dx, dy);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }

  _drawStar(ctx, cx, cy, r, fill, stroke) {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
