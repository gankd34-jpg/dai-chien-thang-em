/**
 * WebGLStage:
 * GPU-accelerated Liquify deformation + multi-expression blending +
 * Chromatic Aberration + Radial Motion Blur + X-Ray flash.
 */
export class WebGLStage {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: true,
      preserveDrawingBuffer: true, // Needed for "Chụp Meme" export!
    });

    if (!this.gl) {
      throw new Error('WebGL not supported');
    }

    this.textures = {
      base: null,
      swollen: null,
      shocked: null,
    };

    this.hasExpressions = true;
    this.impacts = []; // { x, y, dx, dy, vx, vy, r, life, maxLife }
    this.chromatic = 0;
    this.blurAmount = 0;
    this.blurCenter = { x: 0.5, y: 0.5 };
    this.xrayFlash = 0;
    this.stinkMix = 0;
    this.swellL = 0;
    this.swellR = 0;
    this.shockMix = 0;
    this.swollenMix = 0;
    this.breathTime = 0;

    this._initShaders();
    this._initQuad();
  }

  _initShaders() {
    const gl = this.gl;

    const vsSource = `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        vUv = aPos * 0.5 + 0.5;
        vUv.y = 1.0 - vUv.y;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;

    const fsSource = `
      precision highp float;
      varying vec2 vUv;

      uniform sampler2D uBaseTex;
      uniform sampler2D uSwollenTex;
      uniform sampler2D uShockedTex;

      uniform float uHasExpressions;
      uniform float uSwollenMix;
      uniform float uShockMix;
      uniform float uStinkMix;
      uniform float uSwellL;
      uniform float uSwellR;
      uniform float uBreath;

      uniform float uChromatic;
      uniform float uBlurAmount;
      uniform vec2 uBlurCenter;
      uniform float uXrayFlash;

      uniform vec4 uRect; // x, y, w, h in UV space (image framing)
      uniform vec2 uImgAspect;

      // Up to 8 simultaneous GPU liquify impacts:
      // uImpPos[i] = (uvX, uvY, radius, strength)
      // uImpDir[i] = (dirX, dirY)
      uniform vec4 uImpPos[8];
      uniform vec2 uImpDir[8];

      vec2 warpUV(vec2 uv) {
        // Subtle breathing
        vec2 center = vec2(0.5, 0.6);
        uv = center + (uv - center) * (1.0 - uBreath * 0.005);

        // Asymmetric cheek swelling (for brother.jpg face area)
        if (uHasExpressions > 0.5) {
          if (uSwellL > 0.01) {
            vec2 cL = vec2(0.32, 0.34);
            vec2 dL = uv - cL;
            float distL = length(dL);
            float rL = 0.14;
            if (distL < rL) {
              float f = (1.0 - distL / rL);
              uv -= dL * (f * f * 0.28 * uSwellL);
            }
          }
          if (uSwellR > 0.01) {
            vec2 cR = vec2(0.45, 0.34);
            vec2 dR = uv - cR;
            float distR = length(dR);
            float rR = 0.14;
            if (distR < rR) {
              float f = (1.0 - distR / rR);
              uv -= dR * (f * f * 0.28 * uSwellR);
            }
          }
        }

        // GPU Liquify Impacts
        for (int i = 0; i < 8; i++) {
          float rad = uImpPos[i].z;
          float str = uImpPos[i].w;
          if (rad > 0.001 && abs(str) > 0.0001) {
            vec2 d = uv - uImpPos[i].xy;
            float dist = length(d);
            if (dist < rad) {
              float norm = 1.0 - dist / rad;
              float smoothF = norm * norm * (3.0 - 2.0 * norm);
              // Directional push + slight radial indent
              uv -= uImpDir[i] * (smoothF * str * 0.085);
              uv += d * (smoothF * str * 0.18);
            }
          }
        }
        return uv;
      }

      vec3 sampleScene(vec2 screenUv) {
        // Map screenUv to framed image UV
        vec2 imgUv = (screenUv - uRect.xy) / uRect.zw;
        if (imgUv.x < 0.0 || imgUv.x > 1.0 || imgUv.y < 0.0 || imgUv.y > 1.0) {
          return vec3(0.06, 0.08, 0.13);
        }

        vec2 wUv = clamp(warpUV(imgUv), 0.001, 0.999);
        vec3 col = texture2D(uBaseTex, wUv).rgb;

        if (uHasExpressions > 0.5) {
          // Smoothly blend swollen & shocked expressions over the face region
          float faceDist = length((wUv - vec2(0.36, 0.24)) * vec2(1.0, 0.85));
          float faceMask = 1.0 - smoothstep(0.14, 0.26, faceDist);

          if (uSwollenMix > 0.01) {
            vec3 sw = texture2D(uSwollenTex, wUv).rgb;
            col = mix(col, sw, uSwollenMix * faceMask);
          }
          if (uShockMix > 0.01) {
            vec3 sh = texture2D(uShockedTex, wUv).rgb;
            col = mix(col, sh, uShockMix * faceMask);
          }
        }

        // Sickly green stink tint around face
        if (uStinkMix > 0.01) {
          float faceDist = length((wUv - vec2(0.38, 0.25)) * vec2(1.0, 0.85));
          float stinkMask = (1.0 - smoothstep(0.12, 0.30, faceDist)) * uStinkMix;
          col = mix(col, col * vec3(0.75, 1.25, 0.55) + vec3(0.05, 0.18, 0.02), stinkMask * 0.65);
        }

        return col;
      }

      void main() {
        vec2 uv = vUv;
        vec3 col = vec3(0.0);

        if (uBlurAmount > 0.001) {
          // 6-tap radial motion blur
          vec2 dir = uv - uBlurCenter;
          for (int i = 0; i < 6; i++) {
            float t = float(i) / 5.0;
            vec2 bUv = uv - dir * (t * uBlurAmount * 0.08);
            col += sampleScene(bUv);
          }
          col /= 6.0;
        } else {
          col = sampleScene(uv);
        }

        // Chromatic Aberration (RGB Split)
        if (uChromatic > 0.0005) {
          vec2 offset = (uv - uBlurCenter) * (uChromatic * 0.035);
          float r = sampleScene(uv + offset).r;
          float b = sampleScene(uv - offset).b;
          col.r = mix(col.r, r, 0.85);
          col.b = mix(col.b, b, 0.85);
        }

        // X-Ray high-contrast negative flash on crits
        if (uXrayFlash > 0.01) {
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          vec3 xray = mix(vec3(0.02, 0.08, 0.14), vec3(0.75, 0.96, 1.0), 1.0 - luma);
          col = mix(col, xray, uXrayFlash * 0.85);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `;

    const vs = this._compile(gl.VERTEX_SHADER, vsSource);
    const fs = this._compile(gl.FRAGMENT_SHADER, fsSource);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog));
    }
    this.program = prog;
    gl.useProgram(prog);

    this.locs = {
      aPos: gl.getAttribLocation(prog, 'aPos'),
      uBaseTex: gl.getUniformLocation(prog, 'uBaseTex'),
      uSwollenTex: gl.getUniformLocation(prog, 'uSwollenTex'),
      uShockedTex: gl.getUniformLocation(prog, 'uShockedTex'),
      uHasExpressions: gl.getUniformLocation(prog, 'uHasExpressions'),
      uSwollenMix: gl.getUniformLocation(prog, 'uSwollenMix'),
      uShockMix: gl.getUniformLocation(prog, 'uShockMix'),
      uStinkMix: gl.getUniformLocation(prog, 'uStinkMix'),
      uSwellL: gl.getUniformLocation(prog, 'uSwellL'),
      uSwellR: gl.getUniformLocation(prog, 'uSwellR'),
      uBreath: gl.getUniformLocation(prog, 'uBreath'),
      uChromatic: gl.getUniformLocation(prog, 'uChromatic'),
      uBlurAmount: gl.getUniformLocation(prog, 'uBlurAmount'),
      uBlurCenter: gl.getUniformLocation(prog, 'uBlurCenter'),
      uXrayFlash: gl.getUniformLocation(prog, 'uXrayFlash'),
      uRect: gl.getUniformLocation(prog, 'uRect'),
      uImpPos: gl.getUniformLocation(prog, 'uImpPos'),
      uImpDir: gl.getUniformLocation(prog, 'uImpDir'),
    };
  }

  _compile(type, src) {
    const gl = this.gl;
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s));
    }
    return s;
  }

  _initQuad() {
    const gl = this.gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(this.locs.aPos);
    gl.vertexAttribPointer(this.locs.aPos, 2, gl.FLOAT, false, 0, 0);
  }

  _createTexture(img) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    return tex;
  }

  setImages(baseImg, swollenImg, shockedImg, hasExpressions = true) {
    this.baseImg = baseImg;
    this.hasExpressions = hasExpressions;
    this.textures.base = this._createTexture(baseImg);
    this.textures.swollen = this._createTexture(swollenImg || baseImg);
    this.textures.shocked = this._createTexture(shockedImg || baseImg);
  }

  setCustomImage(img) {
    this.baseImg = img;
    this.hasExpressions = false;
    this.textures.base = this._createTexture(img);
    this.reset();
  }

  getImageRect(viewW, viewH) {
    if (!this.baseImg) return { x: 0, y: 0, w: viewW, h: viewH };
    const imgAspect = this.baseImg.width / this.baseImg.height;
    const viewAspect = viewW / viewH;
    let drawW, drawH;
    if (viewAspect > imgAspect) {
      drawH = viewH * 0.98;
      drawW = drawH * imgAspect;
    } else {
      drawW = viewW * 1.02;
      drawH = drawW / imgAspect;
    }
    return {
      x: (viewW - drawW) * 0.5,
      y: (viewH - drawH) * 0.35,
      w: drawW,
      h: drawH,
    };
  }

  screenToImgUv(sx, sy, viewW, viewH) {
    const r = this.getImageRect(viewW, viewH);
    return {
      u: (sx - r.x) / r.w,
      v: (sy - r.y) / r.h,
    };
  }

  imgUvToScreen(u, v, viewW, viewH) {
    const r = this.getImageRect(viewW, viewH);
    return {
      x: r.x + u * r.w,
      y: r.y + v * r.h,
    };
  }

  addImpact(sx, sy, fx, fy, radiusNorm, viewW, viewH, isCrit = false) {
    const { u, v } = this.screenToImgUv(sx, sy, viewW, viewH);
    const len = Math.max(1, Math.hypot(fx, fy));
    this.impacts.push({
      x: u,
      y: v,
      dx: fx / len,
      dy: fy / len,
      r: radiusNorm,
      strength: Math.min(2.2, len / 180),
      t: 0,
      maxLife: isCrit ? 0.75 : 0.48,
    });
    if (this.impacts.length > 8) this.impacts.shift();

    this.chromatic = Math.max(this.chromatic, isCrit ? 1.2 : 0.5);
    if (isCrit) {
      this.blurAmount = 1.0;
      this.blurCenter = { x: sx / viewW, y: sy / viewH };
      this.xrayFlash = 1.0;
    }
  }

  reset() {
    this.impacts = [];
    this.chromatic = 0;
    this.blurAmount = 0;
    this.xrayFlash = 0;
    this.stinkMix = 0;
    this.swellL = 0;
    this.swellR = 0;
    this.shockMix = 0;
    this.swollenMix = 0;
  }

  update(dt) {
    this.breathTime += dt;
    this.chromatic = Math.max(0, this.chromatic - dt * 3.5);
    this.blurAmount = Math.max(0, this.blurAmount - dt * 3.2);
    this.xrayFlash = Math.max(0, this.xrayFlash - dt * 6.5);

    for (let i = this.impacts.length - 1; i >= 0; i--) {
      this.impacts[i].t += dt;
      if (this.impacts[i].t >= this.impacts[i].maxLife) {
        this.impacts.splice(i, 1);
      }
    }
  }

  render(viewW, viewH) {
    const gl = this.gl;
    if (!this.textures.base) return;

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.program);

    const r = this.getImageRect(viewW, viewH);
    gl.uniform4f(this.locs.uRect, r.x / viewW, r.y / viewH, r.w / viewW, r.h / viewH);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.base);
    gl.uniform1i(this.locs.uBaseTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.swollen);
    gl.uniform1i(this.locs.uSwollenTex, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.shocked);
    gl.uniform1i(this.locs.uShockedTex, 2);

    gl.uniform1f(this.locs.uHasExpressions, this.hasExpressions ? 1.0 : 0.0);
    gl.uniform1f(this.locs.uSwollenMix, this.swollenMix);
    gl.uniform1f(this.locs.uShockMix, this.shockMix);
    gl.uniform1f(this.locs.uStinkMix, this.stinkMix);
    gl.uniform1f(this.locs.uSwellL, this.swellL);
    gl.uniform1f(this.locs.uSwellR, this.swellR);
    gl.uniform1f(this.locs.uBreath, Math.sin(this.breathTime * 2.1));

    gl.uniform1f(this.locs.uChromatic, this.chromatic);
    gl.uniform1f(this.locs.uBlurAmount, this.blurAmount);
    gl.uniform2f(this.locs.uBlurCenter, this.blurCenter.x, this.blurCenter.y);
    gl.uniform1f(this.locs.uXrayFlash, this.xrayFlash);

    const impPos = new Float32Array(32);
    const impDir = new Float32Array(16);
    for (let i = 0; i < Math.min(8, this.impacts.length); i++) {
      const imp = this.impacts[i];
      const p = imp.t / imp.maxLife;
      // Elastic damped sine oscillation for jelly skin bounce!
      const env = Math.exp(-p * 4.5) * Math.cos(p * 18.0);
      impPos[i * 4 + 0] = imp.x;
      impPos[i * 4 + 1] = imp.y;
      impPos[i * 4 + 2] = imp.r;
      impPos[i * 4 + 3] = imp.strength * env;
      impDir[i * 2 + 0] = imp.dx;
      impDir[i * 2 + 1] = imp.dy;
    }

    gl.uniform4fv(this.locs.uImpPos, impPos);
    gl.uniform2fv(this.locs.uImpDir, impDir);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
