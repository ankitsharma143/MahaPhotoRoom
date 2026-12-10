/* MAHA PHOTO STUDIO - Pro Engines: Multi-Format Converters (PDF/BMP/ICO/SVG/ZIP), 3D .CUBE LUT, Liquify, EXIF & Brand Kit */
window.MahaPro = (function() {
  /* ---------- 1. ZERO-DEPENDENCY ZIP ARCHIVE WRITER (STORE / CRC32) ---------- */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function createZipBlob(entries) {
    // entries: [{ name: 'file.png', data: Uint8Array }]
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = enc.encode(entry.name);
      const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data);
      const crc = crc32(data);
      const size = data.length;

      // Local File Header (30 bytes + name)
      const lh = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0, true);
      lv.setUint16(8, 0, true); // STORE (no compression needed for already-compressed images)
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      new Uint8Array(lh, 30).set(nameBytes);
      localParts.push(new Uint8Array(lh), data);

      // Central Directory Header (46 bytes + name)
      const ch = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(ch, 46).set(nameBytes);
      centralParts.push(new Uint8Array(ch));

      offset += 30 + nameBytes.length + size;
    }

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
  }

  /* ---------- 2. REAL MULTI-FORMAT IMAGE ENCODERS (BMP, ICO, SVG, 300-DPI PDF) ---------- */
  function dataUrlToUint8(dataUrl) {
    const b64 = dataUrl.split(',')[1] || '';
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function canvasToBmpBytes(canvas) {
    const w = canvas.width, h = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const d = ctx.getImageData(0, 0, w, h).data;
    const rowStride = Math.ceil((w * 3) / 4) * 4;
    const pixelBytes = rowStride * h;
    const fileSize = 54 + pixelBytes;
    const buf = new ArrayBuffer(fileSize);
    const v = new DataView(buf);
    const out = new Uint8Array(buf);

    // BITMAPFILEHEADER
    v.setUint16(0, 0x4d42, true); // 'BM'
    v.setUint32(2, fileSize, true);
    v.setUint32(10, 54, true);
    // BITMAPINFOHEADER
    v.setUint32(14, 40, true);
    v.setInt32(18, w, true);
    v.setInt32(22, h, true); // bottom-up
    v.setUint16(26, 1, true);
    v.setUint16(28, 24, true); // 24-bit BGR
    v.setUint32(34, pixelBytes, true);
    v.setInt32(38, 11811, true); // ~300 DPI
    v.setInt32(42, 11811, true);

    for (let y = 0; y < h; y++) {
      const dstRow = 54 + (h - 1 - y) * rowStride;
      for (let x = 0; x < w; x++) {
        const s = (y * w + x) * 4;
        const p = dstRow + x * 3;
        out[p] = d[s + 2];     // B
        out[p + 1] = d[s + 1]; // G
        out[p + 2] = d[s];     // R
      }
    }
    return out;
  }

  function canvasToIcoBytes(canvas) {
    // 256x256 PNG-in-ICO standard modern Windows icon format
    const icoC = document.createElement('canvas');
    icoC.width = 256; icoC.height = 256;
    const ctx = icoC.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const scale = Math.min(256 / canvas.width, 256 / canvas.height);
    const dw = canvas.width * scale, dh = canvas.height * scale;
    ctx.drawImage(canvas, (256 - dw) / 2, (256 - dh) / 2, dw, dh);
    const pngBytes = dataUrlToUint8(icoC.toDataURL('image/png'));

    const buf = new ArrayBuffer(22 + pngBytes.length);
    const v = new DataView(buf);
    v.setUint16(0, 0, true); // Reserved
    v.setUint16(2, 1, true); // Type 1 = ICO
    v.setUint16(4, 1, true); // 1 image
    v.setUint8(6, 0);        // 0 = 256px
    v.setUint8(7, 0);        // 0 = 256px
    v.setUint8(8, 0);
    v.setUint8(9, 0);
    v.setUint16(10, 1, true);
    v.setUint16(12, 32, true);
    v.setUint32(14, pngBytes.length, true);
    v.setUint32(18, 22, true);
    new Uint8Array(buf, 22).set(pngBytes);
    return new Uint8Array(buf);
  }

  function canvasToSvgBytes(canvas) {
    const dataUrl = canvas.toDataURL('image/png');
    const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}">\n  <image width="${canvas.width}" height="${canvas.height}" href="${dataUrl}"/>\n</svg>`;
    return new TextEncoder().encode(svg);
  }

  function canvasToPdfBytes(canvas, dpi = 300, quality = 0.95) {
    // Real binary PDF 1.4 embedding high-quality DCTDecode JPEG stream sized accurately for target DPI
    const flat = document.createElement('canvas');
    flat.width = canvas.width; flat.height = canvas.height;
    const fctx = flat.getContext('2d');
    fctx.fillStyle = '#ffffff';
    fctx.fillRect(0, 0, flat.width, flat.height);
    fctx.drawImage(canvas, 0, 0);
    const jpgBytes = dataUrlToUint8(flat.toDataURL('image/jpeg', quality));

    const ptW = +(canvas.width * (72 / dpi)).toFixed(2);
    const ptH = +(canvas.height * (72 / dpi)).toFixed(2);
    const enc = new TextEncoder();
    const parts = [];
    const offsets = [0];
    let pos = 0;

    const pushStr = (s) => { const b = enc.encode(s); parts.push(b); pos += b.length; };
    const pushBytes = (b) => { parts.push(b); pos += b.length; };
    const startObj = (n) => { offsets[n] = pos; pushStr(`${n} 0 obj\n`); };

    pushStr('%PDF-1.4\n%\xff\xff\xff\xff\n');
    startObj(1); pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    startObj(2); pushStr('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
    startObj(3); pushStr(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);
    startObj(4); pushStr(`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgBytes.length} >>\nstream\n`);
    pushBytes(jpgBytes);
    pushStr('\nendstream\nendobj\n');
    const content = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;
    startObj(5); pushStr(`<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`);

    const xrefPos = pos;
    pushStr('xref\n0 6\n0000000000 65535 f \n');
    for (let i = 1; i <= 5; i++) {
      pushStr(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
    }
    pushStr(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);

    const total = parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(total);
    let p = 0;
    for (const part of parts) { out.set(part, p); p += part.length; }
    return out;
  }

  function encodeCanvasToFormat(canvas, formatId, quality = 0.94, dpi = 300) {
    if (formatId === 'png' || formatId === 'png-transparent') {
      return { ext: 'png', mime: 'image/png', bytes: dataUrlToUint8(canvas.toDataURL('image/png')) };
    }
    if (formatId === 'jpg' || formatId === 'jpeg') {
      const flat = document.createElement('canvas');
      flat.width = canvas.width; flat.height = canvas.height;
      const ctx = flat.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, flat.width, flat.height);
      ctx.drawImage(canvas, 0, 0);
      return { ext: formatId, mime: 'image/jpeg', bytes: dataUrlToUint8(flat.toDataURL('image/jpeg', quality)) };
    }
    if (formatId === 'webp') {
      return { ext: 'webp', mime: 'image/webp', bytes: dataUrlToUint8(canvas.toDataURL('image/webp', quality)) };
    }
    if (formatId === 'bmp') {
      return { ext: 'bmp', mime: 'image/bmp', bytes: canvasToBmpBytes(canvas) };
    }
    if (formatId === 'ico') {
      return { ext: 'ico', mime: 'image/x-icon', bytes: canvasToIcoBytes(canvas) };
    }
    if (formatId === 'svg') {
      return { ext: 'svg', mime: 'image/svg+xml', bytes: canvasToSvgBytes(canvas) };
    }
    if (formatId === 'pdf') {
      return { ext: 'pdf', mime: 'application/pdf', bytes: canvasToPdfBytes(canvas, dpi, quality) };
    }
    return { ext: 'png', mime: 'image/png', bytes: dataUrlToUint8(canvas.toDataURL('image/png')) };
  }

  /* ---------- 3. HIGH-QUALITY IMAGE ENHANCE & RESOLUTION CONVERTER ---------- */
  function convertToHighQuality(srcCanvas, targetW, targetH, enhanceDetail = true) {
    const w = Math.max(16, Math.min(4096, Math.round(targetW)));
    const h = Math.max(16, Math.min(4096, Math.round(targetH)));
    // Multi-step progressive scaling for sharper high-resolution upscaling
    let cur = srcCanvas;
    while (cur.width * 1.6 < w && cur.width < 2048) {
      const step = document.createElement('canvas');
      step.width = Math.min(w, Math.round(cur.width * 1.5));
      step.height = Math.min(h, Math.round(cur.height * 1.5));
      const sctx = step.getContext('2d');
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(cur, 0, 0, step.width, step.height);
      cur = step;
    }
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cur, 0, 0, w, h);

    if (enhanceDetail && window.MahaEngine) {
      return window.MahaEngine.processCanvas(out, {
        ...window.MahaEngine.defaultAdjustments(),
        sharpness: 24,
        clarity: 12,
        contrast: 5
      });
    }
    return out;
  }

  /* ---------- 4. 3D .CUBE LUT PARSER & TRILINEAR INTERPOLATOR ---------- */
  function parseCubeLut(text, name = 'Custom LUT') {
    const lines = text.split(/\r?\n/);
    let size = 0;
    const table = [];
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      if (line.startsWith('TITLE')) {
        const m = line.match(/"([^"]+)"/);
        if (m) name = m[1];
        continue;
      }
      if (line.startsWith('LUT_3D_SIZE')) {
        size = parseInt(line.split(/\s+/)[1], 10);
        continue;
      }
      if (/^[0-9.+-]/.test(line)) {
        const parts = line.split(/\s+/).map(Number);
        if (parts.length >= 3 && !Number.isNaN(parts[0])) {
          table.push(parts[0], parts[1], parts[2]);
        }
      }
    }
    if (!size || table.length < size * size * size * 3) {
      throw new Error('Invalid .cube 3D LUT file (missing LUT_3D_SIZE or RGB entries).');
    }
    return { name, size, data: new Float32Array(table) };
  }

  function apply3DLutToCanvas(srcCanvas, lut, strength = 100) {
    if (!lut || !lut.size || strength <= 0) return srcCanvas;
    const w = srcCanvas.width, h = srcCanvas.height;
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(srcCanvas, 0, 0);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const N = lut.size, N1 = N - 1, tbl = lut.data;
    const mix = Math.max(0, Math.min(1, strength / 100));

    const idx = (r, g, b) => (b * N * N + g * N + r) * 3;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const rf = (d[i] / 255) * N1, gf = (d[i + 1] / 255) * N1, bf = (d[i + 2] / 255) * N1;
      const r0 = Math.floor(rf), g0 = Math.floor(gf), b0 = Math.floor(bf);
      const r1 = Math.min(N1, r0 + 1), g1 = Math.min(N1, g0 + 1), b1 = Math.min(N1, b0 + 1);
      const dr = rf - r0, dg = gf - g0, db = bf - b0;

      for (let c = 0; c < 3; c++) {
        const c000 = tbl[idx(r0, g0, b0) + c], c100 = tbl[idx(r1, g0, b0) + c];
        const c010 = tbl[idx(r0, g1, b0) + c], c110 = tbl[idx(r1, g1, b0) + c];
        const c001 = tbl[idx(r0, g0, b1) + c], c101 = tbl[idx(r1, g0, b1) + c];
        const c011 = tbl[idx(r0, g1, b1) + c], c111 = tbl[idx(r1, g1, b1) + c];

        const c00 = c000 * (1 - dr) + c100 * dr;
        const c01 = c001 * (1 - dr) + c101 * dr;
        const c10 = c010 * (1 - dr) + c110 * dr;
        const c11 = c011 * (1 - dr) + c111 * dr;
        const c0 = c00 * (1 - dg) + c10 * dg;
        const c1 = c01 * (1 - dg) + c11 * dg;
        const val = (c0 * (1 - db) + c1 * db) * 255;
        d[i + c] = Math.max(0, Math.min(255, Math.round(d[i + c] * (1 - mix) + val * mix)));
      }
    }
    ctx.putImageData(img, 0, 0);
    return out;
  }

  /* ---------- 5. REAL LIQUIFY & WARP DISPLACEMENT BRUSH ---------- */
  function applyLiquifyStroke(canvas, cx, cy, prevX, prevY, mode = 'push', radius = 45, strength = 0.45) {
    const w = canvas.width, h = canvas.height;
    const r = Math.max(8, Math.round(radius));
    const x0 = Math.max(0, Math.floor(cx - r)), y0 = Math.max(0, Math.floor(cy - r));
    const x1 = Math.min(w - 1, Math.ceil(cx + r)), y1 = Math.min(h - 1, Math.ceil(cy + r));
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw <= 1 || bh <= 1) return;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const srcImg = ctx.getImageData(x0, y0, bw, bh);
    const s = srcImg.data;
    const dst = new Uint8ClampedArray(s);
    const moveX = cx - prevX, moveY = cy - prevY;
    const r2 = r * r;

    for (let py = 0; py < bh; py++) {
      const gy = y0 + py;
      for (let px = 0; px < bw; px++) {
        const gx = x0 + px;
        const dx = gx - cx, dy = gy - cy;
        const dist2 = dx * dx + dy * dy;
        if (dist2 >= r2) continue;
        const falloff = Math.pow(1 - Math.sqrt(dist2) / r, 2);
        let sx = px, sy = py;

        if (mode === 'push') {
          sx = px - moveX * falloff * strength;
          sy = py - moveY * falloff * strength;
        } else if (mode === 'bloat') {
          sx = px - dx * falloff * strength * 0.35;
          sy = py - dy * falloff * strength * 0.35;
        } else if (mode === 'pinch') {
          sx = px + dx * falloff * strength * 0.35;
          sy = py + dy * falloff * strength * 0.35;
        } else if (mode === 'swirl') {
          const ang = falloff * strength * 0.65;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          sx = (cx - x0) + (dx * ca - dy * sa);
          sy = (cy - y0) + (dx * sa + dy * ca);
        }

        const ix = Math.max(0, Math.min(bw - 1, Math.round(sx)));
        const iy = Math.max(0, Math.min(bh - 1, Math.round(sy)));
        const di = (py * bw + px) * 4;
        const si = (iy * bw + ix) * 4;
        dst[di] = s[si]; dst[di + 1] = s[si + 1]; dst[di + 2] = s[si + 2]; dst[di + 3] = s[si + 3];
      }
    }
    srcImg.data.set(dst);
    ctx.putImageData(srcImg, x0, y0);
  }

  /* ---------- 6. PORTRAIT BOKEH (DEPTH-SIMULATED BACKGROUND BLUR) ---------- */
  function applyPortraitBokeh(origCanvas, cutoutCanvas, blurRadius = 10) {
    const w = origCanvas.width, h = origCanvas.height;
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const ctx = out.getContext('2d');
    ctx.save();
    ctx.filter = `blur(${Math.max(2, blurRadius)}px)`;
    ctx.drawImage(origCanvas, 0, 0, w, h);
    ctx.restore();
    ctx.drawImage(cutoutCanvas, 0, 0, w, h);
    return out;
  }

  /* ---------- 7. BRAND KIT MANAGER & CUSTOM FONT LOADER ---------- */
  const DEFAULT_BRAND = {
    name: 'MAHA INDUSTRIES',
    colors: ['#6366f1', '#f59e0b', '#0a0c12', '#ffffff', '#10b981', '#ef4444'],
    logoDataUrl: '',
    customFonts: []
  };

  function getBrandKit() {
    try {
      const raw = localStorage.getItem('maha_brand_kit');
      return raw ? { ...DEFAULT_BRAND, ...JSON.parse(raw) } : { ...DEFAULT_BRAND };
    } catch (_) { return { ...DEFAULT_BRAND }; }
  }

  function saveBrandKit(kit) {
    try {
      localStorage.setItem('maha_brand_kit', JSON.stringify({ ...DEFAULT_BRAND, ...kit }));
      return true;
    } catch (_) { return false; }
  }

  async function loadCustomFontFile(file) {
    const family = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'CustomBrandFont';
    const buf = await file.arrayBuffer();
    if (typeof FontFace !== 'undefined') {
      const face = new FontFace(family, buf);
      await face.load();
      document.fonts.add(face);
    }
    const kit = getBrandKit();
    if (!kit.customFonts.includes(family)) {
      kit.customFonts.push(family);
      saveBrandKit(kit);
    }
    return family;
  }

  /* ---------- 8. BASIC EXIF / FILE METADATA INSPECTOR ---------- */
  async function inspectImageMetadata(file, img) {
    const info = {
      name: file.name,
      mime: file.type || 'unknown',
      sizeKB: +(file.size / 1024).toFixed(1),
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      megapixels: +(((img.naturalWidth || img.width) * (img.naturalHeight || img.height)) / 1e6).toFixed(2),
      hasExif: false
    };
    try {
      const head = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
      // Detect JPEG APP1 Exif header (0xFF 0xE1 ... 'Exif')
      for (let i = 0; i < head.length - 6; i++) {
        if (head[i] === 0x45 && head[i+1] === 0x78 && head[i+2] === 0x69 && head[i+3] === 0x66) {
          info.hasExif = true;
          break;
        }
      }
    } catch (_) {}
    return info;
  }

  return {
    createZipBlob,
    canvasToBmpBytes,
    canvasToIcoBytes,
    canvasToSvgBytes,
    canvasToPdfBytes,
    encodeCanvasToFormat,
    convertToHighQuality,
    parseCubeLut,
    apply3DLutToCanvas,
    applyLiquifyStroke,
    applyPortraitBokeh,
    getBrandKit,
    saveBrandKit,
    loadCustomFontFile,
    inspectImageMetadata,
    downloadBlob: async function(blob, filename, mime = blob.type || 'application/octet-stream') {
      const isMobile = /Android|iPhone|iPad|iPod|Mobile|wv/i.test(navigator.userAgent || '');
      const file = typeof File !== 'undefined' ? new File([blob], filename, { type: mime }) : null;
      const objUrl = URL.createObjectURL(blob);

      // 1. Trigger standard DOM-attached anchor download with 30s delayed revoke (critical for mobile browsers!)
      const triggerAnchor = (href) => {
        const a = document.createElement('a');
        a.href = href;
        a.download = filename;
        a.rel = 'noopener';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { a.remove(); }, 1500);
      };

      if (!isMobile) {
        triggerAnchor(objUrl);
        setTimeout(() => URL.revokeObjectURL(objUrl), 30000);
        return { method: 'desktop-download' };
      }

      // 2. On Android / Mobile WebView: try native Web Share Sheet first, and ALSO show guaranteed Save/Share Modal!
      let shared = false;
      if (file && navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        try {
          await navigator.share({ files: [file], title: filename, text: 'Exported from MahaPhotoRoom' });
          shared = true;
        } catch (err) {
          // User cancelled or WebView restricted share -> fall through to Save Sheet
        }
      }

      // Build Data URI for Android WebView direct download & long-press image saving
      const dataUrl = await new Promise((resolve) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => resolve(objUrl);
        fr.readAsDataURL(blob);
      });

      if (!shared) {
        triggerAnchor(dataUrl);
      }

      // Populate & open the Mobile Save/Share Modal so user ALWAYS has a working save path on any Android WebView
      const modal = document.getElementById('mobile-save-modal');
      if (modal) {
        const titleEl = document.getElementById('msave-filename');
        const imgEl = document.getElementById('msave-preview');
        const linkEl = document.getElementById('msave-direct-link');
        const shareBtn = document.getElementById('msave-share-btn');
        const tipEl = document.getElementById('msave-tip');
        if (titleEl) titleEl.textContent = `${filename} (${(blob.size / 1024).toFixed(1)} KB)`;
        if (imgEl) {
          if (mime.startsWith('image/') && mime !== 'image/x-icon' && mime !== 'image/bmp') {
            imgEl.src = dataUrl;
            imgEl.style.display = 'block';
            if (tipEl) tipEl.textContent = 'Tap "Share / Save to Phone" below, or long-press the image above and tap "Download / Save image".';
          } else {
            imgEl.style.display = 'none';
            if (tipEl) tipEl.textContent = 'Tap "Share / Save to Phone" (recommended on Android APK) or "Direct Download".';
          }
        }
        if (linkEl) {
          linkEl.href = dataUrl;
          linkEl.download = filename;
        }
        if (shareBtn) {
          shareBtn.onclick = async () => {
            if (file && navigator.share) {
              try { await navigator.share({ files: [file], title: filename }); } catch (_) {}
            } else {
              triggerAnchor(dataUrl);
            }
          };
        }
        modal.classList.add('open');
      }
      setTimeout(() => URL.revokeObjectURL(objUrl), 60000);
      return { method: shared ? 'mobile-share' : 'mobile-sheet' };
    }
  };
})();
