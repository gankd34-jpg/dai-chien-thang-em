/**
 * FaceMeshEngine:
 * Renders brother.jpg as the sleeping scene and overlays a feathered,
 * 10x10 spring-deformable mesh for the head so punches, slaps, slippers,
 * pillows, and boogers deform his face with silky 60fps jelly physics.
 */
export class FaceMeshEngine {
  constructor(image) {
    this.img = image;
    this.imgW = image.width;   // 960
    this.imgH = image.height;  // 1280

    // Normalized head region in brother.jpg (960x1280)
    // Head sits around x: 0.21..0.55, y: 0.08..0.38
    this.headBox = {
      nx: 0.19,
      ny: 0.07,
      nw: 0.37,
      nh: 0.31,
    };

    // Normalized key landmarks in brother.jpg
    this.noseNorm = { x: 0.318, y: 0.246 };
    this.foreheadNorm = { x: 0.34, y: 0.165 };

    // Build feathered offscreen head texture
    this.headCanvas = document.createElement('canvas');
    this.headCanvas.width = Math.round(this.imgW * this.headBox.nw);
    this.headCanvas.height = Math.round(this.imgH * this.headBox.nh);
    this._buildFeatheredHead();

    // 10x10 mesh grid
    this.cols = 10;
    this.rows = 10;
    this.vertices = [];
    for (let r = 0; r <= this.rows; r++) {
      for (let c = 0; c <= this.cols; c++) {
        const u = c / this.cols;
        const v = r / this.rows;
        this.vertices.push({
          u,
          v,
          dx: 0,
          dy: 0,
          vx: 0,
          vy: 0,
          pinned: r === 0 || r === this.rows || c === 0 || c === this.cols,
        });
      }
    }

    // Global head spring (squash & stretch + recoil)
    this.headSpring = {
      ox: 0, oy: 0, vx: 0, vy: 0,
      rot: 0, vRot: 0,
      sx: 1, sy: 1, vsx: 0, vsy: 0,
    };

    // Persistent facial effects in normalized image space
    this.bruises = [];
    this.boogers = [];
    this.waterDrops = [];
    this.swelling = 0;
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
    // Draw cropped head
    ctx.drawImage(this.img, sx, sy, w, h, 0, 0, w, h);

    // Feathered elliptical mask so edges blend seamlessly into pillow
    ctx.globalCompositeOperation = 'destination-in';
    const grad = ctx.createRadialGradient(
      w * 0.48, h * 0.52, Math.min(w, h) * 0.28,
      w * 0.48, h * 0.52, Math.max(w, h) * 0.52
    );
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.7, 'rgba(0,0,0,0.96)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  /**
   * Computes the destination rect on the screen canvas so his face and upper body
   * are framed front-and-center on both portrait mobile and landscape desktop.
   */
  getSceneRect(canvasW, canvasH) {
    // Crop source slightly to focus on brother + pillow + blanket
    const cropX = 40;
    const cropY = 20;
    const cropW = 860;
    const cropH = 1140;
    const cropAspect = cropW / cropH;
    const viewAspect = canvasW / canvasH;

    let drawW, drawH;
    if (viewAspect > cropAspect) {
      // Desktop / wide: fit height nicely or slight cover
      drawH = canvasH * 0.98;
      drawW = drawH * cropAspect;
    } else {
      // Mobile / portrait: fill width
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
    const sx = rect.drawX + ((px - rect.cropX) / rect.cropW) * rect.drawW;
    const sy = rect.drawY + ((py - rect.cropY) / rect.cropH) * rect.drawH;
    return { x: sx, y: sy };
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

  isInsideHead(sx, sy, rect) {
    const { nx, ny } = this.screenToNorm(sx, sy, rect);
    const cx = this.headBox.nx + this.headBox.nw * 0.48;
    const cy = this.headBox.ny + this.headBox.nh * 0.52;
    const rx = this.headBox.nw * 0.48;
    const ry = this.headBox.nh * 0.52;
    const dist = ((nx - cx) / rx) ** 2 + ((ny - cy) / ry) ** 2;
    return dist <= 1.15;
  }

  applyImpact(sx, sy, fx, fy, radiusPx, rect, addBruise = true) {
    const { nx, ny } = this.screenToNorm(sx, sy, rect);
    const uHit = (nx - this.headBox.nx) / this.headBox.nw;
    const vHit = (ny - this.headBox.ny) / this.headBox.nh;

    // Deform nearby mesh vertices
    for (const vert of this.vertices) {
      if (vert.pinned) continue;
      const du = vert.u - uHit;
      const dv = vert.v - vHit;
      const distSq = du * du + dv * dv;
      const falloff = Math.exp(-distSq / 0.085);
      vert.vx += fx * falloff * 0.55;
      vert.vy += fy * falloff * 0.55;
    }

    // Global head recoil + squash & stretch
    const forceMag = Math.hypot(fx, fy);
    this.headSpring.vx += fx * 0.28;
    this.headSpring.vy += fy * 0.28;
    this.headSpring.vRot += (fx * 0.0022) * (vHit < 0.5 ? -1 : 1);
    this.headSpring.vsx -= Math.min(0.35, forceMag * 0.0025);
    this.headSpring.vsy += Math.min(0.35, forceMag * 0.0025);

    if (addBruise && uHit >= 0.08 && uHit <= 0.92 && vHit >= 0.08 && vHit <= 0.92) {
      this.swelling = Math.min(1, this.swelling + 0.07);
      if (this.bruises.length < 28) {
        this.bruises.push({
          nx,
          ny,
          r: 0.022 + Math.random() * 0.018,
          alpha: 0.28 + Math.min(0.32, forceMag * 0.003),
          hue: Math.random() > 0.4 ? '145, 35, 110' : '215, 45, 65',
        });
      }
    }
  }

  addBoogerSplat(sx, sy, size, rect, isGolden = false) {
    const { nx, ny } = this.screenToNorm(sx, sy, rect);
    const lobes = [];
    const count = 5 + Math.floor(Math.random() * 4);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const dist = 0.3 + Math.random() * 0.7;
      lobes.push({ ang, dist, r: 0.35 + Math.random() * 0.45 });
    }
    this.boogers.push({
      nx,
      ny,
      size,
      isGolden,
      lobes,
      slide: 0,
      alpha: 1,
    });
    if (this.boogers.length > 35) {
      this.boogers.shift();
    }
  }

  addWaterDrop(sx, sy, rect) {
    const { nx, ny } = this.screenToNorm(sx, sy, rect);
    this.waterDrops.push({
      nx,
      ny,
      r: 3 + Math.random() * 5,
      vy: 0.00018 + Math.random() * 0.00025,
      alpha: 0.85,
    });
    if (this.waterDrops.length > 60) {
      this.waterDrops.shift();
    }

    // Water washes away nearby boogers & slightly fades bruises
    for (let i = this.boogers.length - 1; i >= 0; i--) {
      const b = this.boogers[i];
      const d = Math.hypot(b.nx - nx, b.ny - ny);
      if (d < 0.08) {
        b.alpha -= 0.14;
        b.ny += 0.004;
        if (b.alpha <= 0.05) {
          this.boogers.splice(i, 1);
        }
      }
    }
  }

  resetFace() {
    this.bruises = [];
    this.boogers = [];
    this.waterDrops = [];
    this.swelling = 0;
    this.dizzyTime = 0;
    this.isAwake = false;
  }

  update(dt) {
    this.breathTime += dt;
    if (this.dizzyTime > 0) {
      this.dizzyTime = Math.max(0, this.dizzyTime - dt);
    }

    // Spring physics for mesh vertices
    const stiffness = 210;
    const damping = 12;
    for (const vert of this.vertices) {
      if (vert.pinned) continue;
      const ax = -stiffness * vert.dx - damping * vert.vx;
      const ay = -stiffness * vert.dy - damping * vert.vy;
      vert.vx += ax * dt;
      vert.vy += ay * dt;
      vert.dx += vert.vx * dt;
      vert.dy += vert.vy * dt;
    }

    // Spring physics for global head transform
    const hs = this.headSpring;
    const hStiff = 160;
    const hDamp = 11;
    hs.vx += (-hStiff * hs.ox - hDamp * hs.vx) * dt;
    hs.vy += (-hStiff * hs.oy - hDamp * hs.vy) * dt;
    hs.ox += hs.vx * dt;
    hs.oy += hs.vy * dt;

    hs.vRot += (-180 * hs.rot - 12 * hs.vRot) * dt;
    hs.rot += hs.vRot * dt;

    hs.vsx += (-200 * (hs.sx - 1) - 13 * hs.vsx) * dt;
    hs.vsy += (-200 * (hs.sy - 1) - 13 * hs.vsy) * dt;
    hs.sx += hs.vsx * dt;
    hs.sy += hs.vsy * dt;

    // Boogers slowly ooze down
    for (const b of this.boogers) {
      if (b.slide < 0.045) {
        const step = 0.004 * dt;
        b.ny += step;
        b.slide += step;
      }
    }

    // Water drops drip down and fade
    for (let i = this.waterDrops.length - 1; i >= 0; i--) {
      const w = this.waterDrops[i];
      w.ny += w.vy * dt * 60;
      w.alpha -= 0.28 * dt;
      if (w.alpha <= 0) {
        this.waterDrops.splice(i, 1);
      }
    }
  }

  render(ctx, canvasW, canvasH) {
    const rect = this.getSceneRect(canvasW, canvasH);
    const breathScale = 1 + Math.sin(this.breathTime * 2.1) * 0.006;

    // 1. Base sleeping photo with subtle breathing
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

    // 2. Deformed head mesh overlay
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

    // 3. Bruises & swelling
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

    // 4. Cartoon wide-awake eyes if Challenge mode ended!
    if (this.isAwake) {
      const eyeL = this.normToScreen(0.307, 0.212, rect);
      const eyeR = this.normToScreen(0.378, 0.214, rect);
      const eyeRSize = rect.drawW * 0.028;
      [eyeL, eyeR].forEach((ep) => {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(ep.x, ep.y, eyeRSize * 1.1, eyeRSize * 0.85, -0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, eyeRSize * 0.36, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // 5. Stuck boogers on face/shirt
    for (const b of this.boogers) {
      const p = this.normToScreen(b.nx, b.ny, rect);
      ctx.save();
      ctx.globalAlpha = b.alpha;
      ctx.translate(p.x, p.y);
      ctx.fillStyle = b.isGolden ? '#d9c826' : '#78b833';
      ctx.strokeStyle = b.isGolden ? '#8c7d0b' : '#4a7a18';
      ctx.lineWidth = 1.5;

      ctx.beginPath();
      for (let i = 0; i < b.lobes.length; i++) {
        const l = b.lobes[i];
        const lx = Math.cos(l.ang) * b.size * l.dist * 0.5;
        const ly = Math.sin(l.ang) * b.size * l.dist * 0.5;
        ctx.moveTo(lx + b.size * l.r * 0.5, ly);
        ctx.arc(lx, ly, b.size * l.r * 0.5, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();

      // Wet highlight
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.arc(-b.size * 0.2, -b.size * 0.2, b.size * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Water droplets
    for (const w of this.waterDrops) {
      const p = this.normToScreen(w.nx, w.ny, rect);
      ctx.save();
      ctx.globalAlpha = w.alpha;
      ctx.fillStyle = 'rgba(135, 225, 255, 0.78)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, w.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(p.x - w.r * 0.3, p.y - w.r * 0.3, w.r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. Dizzy stars orbiting head
    if (this.dizzyTime > 0) {
      const starOrbitY = topLeft.y + headH * 0.1;
      for (let i = 0; i < 3; i++) {
        const ang = this.breathTime * 5 + (i * Math.PI * 2) / 3;
        const sx = headCx + Math.cos(ang) * headW * 0.42;
        const sy = starOrbitY + Math.sin(ang) * headH * 0.08;
        this._drawStar(ctx, sx, sy, 10, '#ffd13b', '#111');
      }
    }

    ctx.restore();
    return rect;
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
