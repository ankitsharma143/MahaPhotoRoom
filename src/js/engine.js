/* MAHA PHOTO STUDIO - Non-Destructive Pixel & Color Grading Engine */
window.MahaEngine = (function() {
  function defaultAdjustments() {
    return {
      brightness: 0,       // -100..100
      contrast: 0,         // -100..100
      exposure: 0,         // -200..200 (EV * 100)
      gamma: 100,          // 20..250 (100 = 1.0)
      highlights: 0,       // -100..100
      shadows: 0,          // -100..100
      temperature: 0,      // -100..100
      tint: 0,             // -100..100
      saturation: 0,       // -100..100
      vibrance: 0,         // -100..100
      hue: 0,              // -180..180
      red: 0,              // -100..100
      green: 0,            // -100..100
      blue: 0,             // -100..100
      sharpness: 0,        // 0..100
      clarity: 0,          // -100..100
      blur: 0,             // 0..20
      vignette: 0,         // 0..100
      noise: 0,            // 0..100
      levelsBlack: 0,      // 0..240
      levelsMid: 100,      // 20..250
      levelsWhite: 255,    // 15..255
      perspectiveX: 0,     // -35..35
      perspectiveY: 0,     // -35..35
      curves: {
        rgb: [[0,0],[64,64],[128,128],[192,192],[255,255]],
        r: [[0,0],[128,128],[255,255]],
        g: [[0,0],[128,128],[255,255]],
        b: [[0,0],[128,128],[255,255]]
      },
      hsl: {
        red:     { h: 0, s: 0, l: 0 },
        yellow:  { h: 0, s: 0, l: 0 },
        green:   { h: 0, s: 0, l: 0 },
        cyan:    { h: 0, s: 0, l: 0 },
        blue:    { h: 0, s: 0, l: 0 },
        magenta: { h: 0, s: 0, l: 0 }
      },
      grading: {
        shadowHue: 220, shadowAmt: 0,
        midHue: 40, midAmt: 0,
        highHue: 35, highAmt: 0,
        preset: 'none'
      },
      lighting: {
        enabled: false,
        x: 0.35, y: 0.25,
        intensity: 35,
        warmth: 20,
        radius: 0.7
      }
    };
  }

  function clamp(v, min = 0, max = 255) {
    return v < min ? min : (v > max ? max : v);
  }

  function buildCurveLUT(points) {
    const lut = new Uint8ClampedArray(256);
    const pts = [...points].sort((a, b) => a[0] - b[0]);
    for (let x = 0; x < 256; x++) {
      if (x <= pts[0][0]) { lut[x] = clamp(pts[0][1]); continue; }
      if (x >= pts[pts.length - 1][0]) { lut[x] = clamp(pts[pts.length - 1][1]); continue; }
      let i = 0;
      while (i < pts.length - 1 && x > pts[i + 1][0]) i++;
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const span = Math.max(1, p2[0] - p1[0]);
      const t = (x - p1[0]) / span;
      // Catmull-Rom monotone-clamped spline interpolation
      const t2 = t * t, t3 = t2 * t;
      const y = 0.5 * (
        (2 * p1[1]) +
        (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
      );
      lut[x] = clamp(Math.round(y));
    }
    return lut;
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        case b: h = (r - g) / d + 4; break;
      }
      h *= 60;
    }
    return [h, s, l];
  }

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h / 60) % 2 - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [
      clamp(Math.round((r + m) * 255)),
      clamp(Math.round((g + m) * 255)),
      clamp(Math.round((b + m) * 255))
    ];
  }

  function hueToRgbTint(deg) {
    const [r, g, b] = hslToRgb(deg, 1, 0.5);
    return [(r - 128) / 128, (g - 128) / 128, (b - 128) / 128];
  }

  function isIdentity(adj) {
    if (!adj) return true;
    const numKeys = ['brightness','contrast','exposure','highlights','shadows','temperature','tint','saturation','vibrance','hue','red','green','blue','sharpness','clarity','blur','vignette','noise','perspectiveX','perspectiveY'];
    for (const k of numKeys) if (adj[k]) return false;
    if (adj.gamma !== 100 || adj.levelsBlack !== 0 || adj.levelsMid !== 100 || adj.levelsWhite !== 255) return false;
    if (adj.lighting && adj.lighting.enabled && adj.lighting.intensity > 0) return false;
    if (adj.grading && (adj.grading.shadowAmt || adj.grading.midAmt || adj.grading.highAmt)) return false;
    for (const band of Object.values(adj.hsl || {})) {
      if (band.h || band.s || band.l) return false;
    }
    if (adj.curves) {
      for (const ch of ['rgb','r','g','b']) {
        const pts = adj.curves[ch] || [];
        for (const [x, y] of pts) if (x !== y) return false;
      }
    }
    return true;
  }

  function applyPerspective(srcCanvas, px, py) {
    if (!px && !py) return srcCanvas;
    const w = srcCanvas.width, h = srcCanvas.height;
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const ctx = out.getContext('2d');
    const strips = Math.min(180, Math.max(48, Math.round(h / 4)));
    // Vertical keystone (py) and Horizontal keystone (px) via strip projection
    if (py) {
      const factor = py / 100;
      for (let i = 0; i < strips; i++) {
        const t = i / strips;
        const sh = h / strips;
        const scaleX = 1 + factor * (0.5 - t) * 1.4;
        const dw = w * scaleX;
        const dx = (w - dw) / 2;
        ctx.drawImage(srcCanvas, 0, i * sh, w, sh + 1, dx, i * sh, dw, sh + 1);
      }
    } else {
      ctx.drawImage(srcCanvas, 0, 0);
    }
    if (px) {
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = h;
      const tctx = tmp.getContext('2d');
      const factor = px / 100;
      const vStrips = Math.min(180, Math.max(48, Math.round(w / 4)));
      for (let i = 0; i < vStrips; i++) {
        const t = i / vStrips;
        const sw = w / vStrips;
        const scaleY = 1 + factor * (0.5 - t) * 1.4;
        const dh = h * scaleY;
        const dy = (h - dh) / 2;
        tctx.drawImage(out, i * sw, 0, sw + 1, h, i * sw, dy, sw + 1, dh);
      }
      return tmp;
    }
    return out;
  }

  function applyBoxBlur(data, w, h, radius) {
    const r = Math.max(1, Math.round(radius));
    const tmp = new Uint8ClampedArray(data.length);
    const div = r * 2 + 1;
    // Horizontal pass
    for (let y = 0; y < h; y++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let x = -r; x <= r; x++) {
        const idx = (y * w + clamp(x, 0, w - 1)) * 4;
        sr += data[idx]; sg += data[idx+1]; sb += data[idx+2]; sa += data[idx+3];
      }
      for (let x = 0; x < w; x++) {
        const out = (y * w + x) * 4;
        tmp[out] = sr / div; tmp[out+1] = sg / div; tmp[out+2] = sb / div; tmp[out+3] = sa / div;
        const addIdx = (y * w + clamp(x + r + 1, 0, w - 1)) * 4;
        const remIdx = (y * w + clamp(x - r, 0, w - 1)) * 4;
        sr += data[addIdx] - data[remIdx];
        sg += data[addIdx+1] - data[remIdx+1];
        sb += data[addIdx+2] - data[remIdx+2];
        sa += data[addIdx+3] - data[remIdx+3];
      }
    }
    // Vertical pass
    for (let x = 0; x < w; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let y = -r; y <= r; y++) {
        const idx = (clamp(y, 0, h - 1) * w + x) * 4;
        sr += tmp[idx]; sg += tmp[idx+1]; sb += tmp[idx+2]; sa += tmp[idx+3];
      }
      for (let y = 0; y < h; y++) {
        const out = (y * w + x) * 4;
        data[out] = sr / div; data[out+1] = sg / div; data[out+2] = sb / div; data[out+3] = sa / div;
        const addIdx = (clamp(y + r + 1, 0, h - 1) * w + x) * 4;
        const remIdx = (clamp(y - r, 0, h - 1) * w + x) * 4;
        sr += tmp[addIdx] - tmp[remIdx];
        sg += tmp[addIdx+1] - tmp[remIdx+1];
        sb += tmp[addIdx+2] - tmp[remIdx+2];
        sa += tmp[addIdx+3] - tmp[remIdx+3];
      }
    }
  }

  function applyUnsharpAndClarity(data, w, h, sharpness, clarity) {
    if (!sharpness && !clarity) return;
    const orig = new Uint8ClampedArray(data);
    const blurBuf = new Uint8ClampedArray(data);
    applyBoxBlur(blurBuf, w, h, clarity ? 3 : 1);
    const sAmt = sharpness / 45;
    const cAmt = clarity / 75;
    for (let i = 0; i < data.length; i += 4) {
      if (orig[i + 3] === 0) continue;
      for (let c = 0; c < 3; c++) {
        const diff = orig[i + c] - blurBuf[i + c];
        let v = orig[i + c];
        if (sAmt) v += diff * sAmt;
        if (cAmt) {
          const lum = orig[i + c] / 255;
          const midWeight = 1 - Math.abs(lum - 0.5) * 1.8;
          v += diff * cAmt * Math.max(0.15, midWeight);
        }
        data[i + c] = clamp(v);
      }
    }
  }

  function processCanvas(sourceCanvas, adj) {
    if (!adj || isIdentity(adj)) return sourceCanvas;
    let work = applyPerspective(sourceCanvas, adj.perspectiveX || 0, adj.perspectiveY || 0);
    const w = work.width, h = work.height;
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(work, 0, 0);

    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    // Precompute LUTs
    const lutRGB = buildCurveLUT(adj.curves.rgb);
    const lutR = buildCurveLUT(adj.curves.r);
    const lutG = buildCurveLUT(adj.curves.g);
    const lutB = buildCurveLUT(adj.curves.b);

    const expMult = Math.pow(2, (adj.exposure || 0) / 100);
    const gammaInv = 1 / Math.max(0.15, (adj.gamma || 100) / 100);
    const brightAdd = (adj.brightness || 0) * 1.45;
    const cFactor = (259 * ((adj.contrast || 0) * 1.8 + 255)) / (255 * (259 - (adj.contrast || 0) * 1.8));
    const lvlBlack = adj.levelsBlack || 0;
    const lvlWhite = Math.max(lvlBlack + 5, adj.levelsWhite ?? 255);
    const lvlSpan = lvlWhite - lvlBlack;
    const lvlGamma = 1 / Math.max(0.2, (adj.levelsMid || 100) / 100);

    const tempR = (adj.temperature || 0) * 0.65;
    const tempB = -(adj.temperature || 0) * 0.65;
    const tintG = -(adj.tint || 0) * 0.45;
    const tintRB = (adj.tint || 0) * 0.25;

    const rGain = 1 + (adj.red || 0) / 100;
    const gGain = 1 + (adj.green || 0) / 100;
    const bGain = 1 + (adj.blue || 0) / 100;

    const satMult = 1 + (adj.saturation || 0) / 100;
    const vibAmt = (adj.vibrance || 0) / 100;
    const hueShift = adj.hue || 0;
    const hiAmt = (adj.highlights || 0) / 100;
    const shAmt = (adj.shadows || 0) / 100;

    const hasHsl = Object.values(adj.hsl || {}).some(b => b.h || b.s || b.l);
    const hasGrading = adj.grading && (adj.grading.shadowAmt || adj.grading.midAmt || adj.grading.highAmt);
    const shTint = hasGrading ? hueToRgbTint(adj.grading.shadowHue) : [0,0,0];
    const mdTint = hasGrading ? hueToRgbTint(adj.grading.midHue) : [0,0,0];
    const hiTint = hasGrading ? hueToRgbTint(adj.grading.highHue) : [0,0,0];
    const shStr = hasGrading ? adj.grading.shadowAmt * 0.45 : 0;
    const mdStr = hasGrading ? adj.grading.midAmt * 0.35 : 0;
    const hiStr = hasGrading ? adj.grading.highAmt * 0.45 : 0;

    const noiseAmt = (adj.noise || 0) * 1.1;
    const vigAmt = (adj.vignette || 0) / 100;
    const light = adj.lighting && adj.lighting.enabled ? adj.lighting : null;

    const cx = w / 2, cy = h / 2;
    const maxDist = Math.sqrt(cx * cx + cy * cy) || 1;
    const bandCenters = [
      ['red', 0], ['yellow', 60], ['green', 120],
      ['cyan', 180], ['blue', 240], ['magenta', 300]
    ];

    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0) continue;

      let r = d[i], g = d[i + 1], b = d[i + 2];

      // 1. Levels
      if (lvlBlack > 0 || lvlWhite < 255 || adj.levelsMid !== 100) {
        r = Math.pow(clamp((r - lvlBlack) / lvlSpan, 0, 1), lvlGamma) * 255;
        g = Math.pow(clamp((g - lvlBlack) / lvlSpan, 0, 1), lvlGamma) * 255;
        b = Math.pow(clamp((b - lvlBlack) / lvlSpan, 0, 1), lvlGamma) * 255;
      }

      // 2. Exposure & Brightness & Contrast & Gamma
      r = r * expMult + brightAdd;
      g = g * expMult + brightAdd;
      b = b * expMult + brightAdd;

      if (adj.contrast) {
        r = cFactor * (r - 128) + 128;
        g = cFactor * (g - 128) + 128;
        b = cFactor * (b - 128) + 128;
      }
      if (adj.gamma !== 100) {
        r = Math.pow(clamp(r) / 255, gammaInv) * 255;
        g = Math.pow(clamp(g) / 255, gammaInv) * 255;
        b = Math.pow(clamp(b) / 255, gammaInv) * 255;
      }

      // 3. Highlights & Shadows
      if (hiAmt || shAmt) {
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        let delta = 0;
        if (hiAmt && lum > 0.5) delta += hiAmt * ((lum - 0.5) * 2) * 85;
        if (shAmt && lum < 0.5) delta += shAmt * ((0.5 - lum) * 2) * 85;
        r += delta; g += delta; b += delta;
      }

      // 4. Temperature, Tint, RGB Gain
      r = (r + tempR + tintRB) * rGain;
      g = (g + tintG) * gGain;
      b = (b + tempB + tintRB) * bGain;

      // 5. Curves LUT
      r = lutR[lutRGB[clamp(Math.round(r))]];
      g = lutG[lutRGB[clamp(Math.round(g))]];
      b = lutB[lutRGB[clamp(Math.round(b))]];

      // 6. Saturation, Vibrance, Hue, 6-Band HSL
      if (adj.saturation || adj.vibrance || hueShift || hasHsl) {
        let [hVal, sVal, lVal] = rgbToHsl(r, g, b);
        hVal = (hVal + hueShift + 360) % 360;
        if (vibAmt) {
          const vibBoost = vibAmt * (1 - sVal);
          sVal = clamp(sVal + vibBoost, 0, 1);
        }
        sVal = clamp(sVal * satMult, 0, 1);

        if (hasHsl && sVal > 0.04) {
          for (const [bName, center] of bandCenters) {
            const band = adj.hsl[bName];
            if (!band || (!band.h && !band.s && !band.l)) continue;
            let dist = Math.abs(hVal - center);
            if (dist > 180) dist = 360 - dist;
            if (dist < 45) {
              const weight = 1 - dist / 45;
              hVal = (hVal + band.h * weight + 360) % 360;
              sVal = clamp(sVal * (1 + (band.s / 100) * weight), 0, 1);
              lVal = clamp(lVal + (band.l / 220) * weight, 0, 1);
            }
          }
        }
        [r, g, b] = hslToRgb(hVal, sVal, lVal);
      }

      // 7. 3-Way Color Grading
      if (hasGrading) {
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        const wSh = Math.max(0, 1 - lum * 2);
        const wHi = Math.max(0, (lum - 0.5) * 2);
        const wMd = 1 - Math.abs(lum - 0.5) * 2;
        r += shTint[0] * shStr * wSh + mdTint[0] * mdStr * wMd + hiTint[0] * hiStr * wHi;
        g += shTint[1] * shStr * wSh + mdTint[1] * mdStr * wMd + hiTint[1] * hiStr * wHi;
        b += shTint[2] * shStr * wSh + mdTint[2] * mdStr * wMd + hiTint[2] * hiStr * wHi;
      }

      // 8. Directional Studio Lighting & Vignette
      if (vigAmt || light) {
        const px = (i / 4) % w;
        const py = Math.floor((i / 4) / w);
        if (light) {
          const lx = light.x * w, ly = light.y * h;
          const dist = Math.hypot(px - lx, py - ly) / (Math.max(w, h) * light.radius);
          const falloff = Math.max(0, 1 - dist);
          const boost = falloff * falloff * (light.intensity * 1.15);
          r += boost + (light.warmth * 0.35 * falloff);
          g += boost + (light.warmth * 0.12 * falloff);
          b += boost - (light.warmth * 0.28 * falloff);
        }
        if (vigAmt) {
          const dist = Math.hypot(px - cx, py - cy) / maxDist;
          const dark = Math.max(0, (dist - 0.35) / 0.65);
          const mult = 1 - dark * dark * vigAmt * 0.85;
          r *= mult; g *= mult; b *= mult;
        }
      }

      // 9. Film Grain / Noise
      if (noiseAmt) {
        const n = (Math.random() - 0.5) * noiseAmt;
        r += n; g += n; b += n;
      }

      d[i] = clamp(r);
      d[i + 1] = clamp(g);
      d[i + 2] = clamp(b);
    }

    // 10. Blur / Sharpness / Clarity spatial passes
    if (adj.blur > 0) applyBoxBlur(d, w, h, adj.blur);
    if (adj.sharpness > 0 || adj.clarity !== 0) {
      applyUnsharpAndClarity(d, w, h, adj.sharpness || 0, adj.clarity || 0);
    }

    ctx.putImageData(imgData, 0, 0);
    return out;
  }

  function computeHistogram(canvas) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const { width, height } = canvas;
    const step = Math.max(1, Math.floor((width * height) / 40000));
    const d = ctx.getImageData(0, 0, width, height).data;
    const r = new Uint32Array(256), g = new Uint32Array(256), b = new Uint32Array(256), l = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4 * step) {
      if (d[i + 3] === 0) continue;
      r[d[i]]++; g[d[i+1]]++; b[d[i+2]]++;
      l[Math.round(0.299 * d[i] + 0.587 * d[i+1] + 0.114 * d[i+2])]++;
    }
    return { r, g, b, l };
  }

  const GRADING_PRESETS = {
    none: { label: 'None', apply: () => ({ shadowHue: 220, shadowAmt: 0, midHue: 40, midAmt: 0, highHue: 35, highAmt: 0 }) },
    tealOrange: { label: 'Teal & Orange', apply: () => ({ shadowHue: 195, shadowAmt: 55, midHue: 28, midAmt: 18, highHue: 34, highAmt: 42 }) },
    filmWarm: { label: 'Kodak Warm', apply: () => ({ shadowHue: 35, shadowAmt: 22, midHue: 42, midAmt: 25, highHue: 48, highAmt: 35 }) },
    matteNoir: { label: 'Matte Noir', apply: () => ({ shadowHue: 225, shadowAmt: 35, midHue: 210, midAmt: 12, highHue: 45, highAmt: 15 }) },
    goldenHour: { label: 'Golden Hour', apply: () => ({ shadowHue: 20, shadowAmt: 25, midHue: 36, midAmt: 40, highHue: 45, highAmt: 52 }) },
    cyberCool: { label: 'Cyber Studio', apply: () => ({ shadowHue: 250, shadowAmt: 45, midHue: 195, midAmt: 22, highHue: 310, highAmt: 30 }) }
  };

  return {
    defaultAdjustments,
    buildCurveLUT,
    processCanvas,
    computeHistogram,
    applyBoxBlur,
    rgbToHsl,
    hslToRgb,
    GRADING_PRESETS
  };
})();
