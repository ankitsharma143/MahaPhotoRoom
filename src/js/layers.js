/* MAHA PHOTO STUDIO - Multi-Layer Compositor, Graphics Tools, Curved Text & History Engine */
window.MahaLayers = (function() {
  let idSeq = 1;
  function uid(prefix = 'layer') {
    return `${prefix}_${Date.now().toString(36)}_${idSeq++}`;
  }

  const BLEND_MODES = [
    { value: 'source-over', label: 'Normal' },
    { value: 'multiply', label: 'Multiply' },
    { value: 'screen', label: 'Screen' },
    { value: 'overlay', label: 'Overlay' },
    { value: 'darken', label: 'Darken' },
    { value: 'lighten', label: 'Lighten' },
    { value: 'color-dodge', label: 'Color Dodge' },
    { value: 'color-burn', label: 'Color Burn' },
    { value: 'hard-light', label: 'Hard Light' },
    { value: 'soft-light', label: 'Soft Light' },
    { value: 'difference', label: 'Difference' },
    { value: 'hue', label: 'Hue' },
    { value: 'saturation', label: 'Saturation' },
    { value: 'color', label: 'Color' },
    { value: 'luminosity', label: 'Luminosity' }
  ];

  const STICKERS = [
    { id: 'badge-new', label: 'NEW Badge', draw: (ctx, w, h, color) => {
      ctx.fillStyle = color || '#ef4444';
      ctx.beginPath(); ctx.roundRect(-w/2, -h/2, w, h, h * 0.45); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = `800 ${Math.round(h*0.52)}px Inter, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('NEW', 0, 2);
    }},
    { id: 'badge-sale', label: 'SALE Ribbon', draw: (ctx, w, h, color) => {
      ctx.fillStyle = color || '#f59e0b';
      ctx.beginPath(); ctx.roundRect(-w/2, -h/2, w, h, 10); ctx.fill();
      ctx.fillStyle = '#111827'; ctx.font = `800 ${Math.round(h*0.5)}px Inter, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('SALE', 0, 2);
    }},
    { id: 'star-seal', label: 'Quality Seal', draw: (ctx, w, h, color) => {
      const r = Math.min(w, h) / 2, spikes = 14;
      ctx.fillStyle = color || '#6366f1';
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? r : r * 0.82;
        const a = (i * Math.PI) / spikes;
        const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = `700 ${Math.round(r*0.42)}px Inter, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('PRO', 0, 2);
    }},
    { id: 'verified', label: 'Verified Mark', draw: (ctx, w, h, color) => {
      const r = Math.min(w, h) / 2;
      ctx.fillStyle = color || '#10b981';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(4, r * 0.18);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-r * 0.38, 0); ctx.lineTo(-r * 0.08, r * 0.32); ctx.lineTo(r * 0.42, -r * 0.28); ctx.stroke();
    }},
    { id: 'arrow-cta', label: 'Pointer Arrow', draw: (ctx, w, h, color) => {
      ctx.fillStyle = color || '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(-w/2, -h*0.2); ctx.lineTo(w*0.12, -h*0.2); ctx.lineTo(w*0.12, -h/2);
      ctx.lineTo(w/2, 0); ctx.lineTo(w*0.12, h/2); ctx.lineTo(w*0.12, h*0.2); ctx.lineTo(-w/2, h*0.2);
      ctx.closePath(); ctx.fill();
    }},
    { id: 'crown', label: 'Luxury Crown', draw: (ctx, w, h, color) => {
      ctx.fillStyle = color || '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(-w*0.45, h*0.35); ctx.lineTo(-w*0.45, -h*0.25); ctx.lineTo(-w*0.15, h*0.05);
      ctx.lineTo(0, -h*0.4); ctx.lineTo(w*0.15, h*0.05); ctx.lineTo(w*0.45, -h*0.25);
      ctx.lineTo(w*0.45, h*0.35); ctx.closePath(); ctx.fill();
    }}
  ];

  function createBlankCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function cloneCanvas(src) {
    if (!src) return null;
    const c = createBlankCanvas(src.width, src.height);
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  }

  function createImageLayer(name, srcCanvas, docW, docH) {
    const scale = Math.min(1, docW / srcCanvas.width, docH / srcCanvas.height);
    const w = Math.round(srcCanvas.width * scale);
    const h = Math.round(srcCanvas.height * scale);
    return {
      id: uid('img'),
      type: 'image',
      name: name || 'Image Layer',
      visible: true,
      locked: false,
      opacity: 100,
      blendMode: 'source-over',
      x: Math.round(docW / 2),
      y: Math.round(docH / 2),
      w, h,
      rotation: 0,
      flipH: false,
      flipV: false,
      originalCanvas: cloneCanvas(srcCanvas),
      sourceCanvas: cloneCanvas(srcCanvas),
      _previewCanvas: null,
      _previewSrcRef: null,
      _procCacheKey: null,
      _procCacheCanvas: null,
      maskEnabled: false,
      maskCanvas: null,
      shadow: { enabled: false, type: 'contact', opacity: 38, blur: 20, offsetX: 0, offsetY: 14, reflection: 0 }
    };
  }

  function createPaintLayer(name, docW, docH) {
    return {
      id: uid('paint'),
      type: 'paint',
      name: name || 'Paint Layer',
      visible: true,
      locked: false,
      opacity: 100,
      blendMode: 'source-over',
      x: Math.round(docW / 2),
      y: Math.round(docH / 2),
      w: docW,
      h: docH,
      rotation: 0,
      sourceCanvas: createBlankCanvas(docW, docH),
      maskEnabled: false,
      maskCanvas: null
    };
  }

  function createTextLayer(opts, docW, docH) {
    return {
      id: uid('text'),
      type: 'text',
      name: (opts.text || 'Text').slice(0, 22),
      visible: true,
      locked: false,
      opacity: 100,
      blendMode: 'source-over',
      x: opts.x ?? Math.round(docW / 2),
      y: opts.y ?? Math.round(docH / 2),
      rotation: opts.rotation || 0,
      text: opts.text || 'MAHA PHOTO STUDIO',
      fontFamily: opts.fontFamily || 'Inter',
      fontSize: opts.fontSize || Math.max(36, Math.round(docW * 0.055)),
      bold: opts.bold ?? true,
      italic: opts.italic ?? false,
      align: opts.align || 'center',
      color: opts.color || '#ffffff',
      outlineColor: opts.outlineColor || '#000000',
      outlineWidth: opts.outlineWidth || 0,
      shadowBlur: opts.shadowBlur || 0,
      shadowOffsetX: opts.shadowOffsetX || 0,
      shadowOffsetY: opts.shadowOffsetY || 4,
      shadowColor: opts.shadowColor || 'rgba(0,0,0,0.65)',
      letterSpacing: opts.letterSpacing || 0,
      lineSpacing: opts.lineSpacing || 1.2,
      curve: opts.curve || 0 // -180..180 degrees arc
    };
  }

  function createShapeLayer(opts, docW, docH) {
    return {
      id: uid('shape'),
      type: 'shape',
      name: opts.name || `Shape (${opts.shape || 'rect'})`,
      visible: true,
      locked: false,
      opacity: opts.opacity ?? 100,
      blendMode: 'source-over',
      shape: opts.shape || 'rect', // rect, roundRect, circle, triangle, star, line
      x: opts.x ?? Math.round(docW / 2),
      y: opts.y ?? Math.round(docH / 2),
      w: opts.w ?? Math.round(docW * 0.28),
      h: opts.h ?? Math.round(docH * 0.18),
      rotation: opts.rotation || 0,
      fill: opts.fill ?? '#6366f1',
      stroke: opts.stroke ?? '#ffffff',
      strokeWidth: opts.strokeWidth ?? 0
    };
  }

  function createStickerLayer(stickerId, docW, docH) {
    const def = STICKERS.find(s => s.id === stickerId) || STICKERS[0];
    return {
      id: uid('sticker'),
      type: 'sticker',
      name: def.label,
      visible: true,
      locked: false,
      opacity: 100,
      blendMode: 'source-over',
      stickerId: def.id,
      color: '',
      x: Math.round(docW / 2),
      y: Math.round(docH / 2),
      w: Math.round(docW * 0.22),
      h: Math.round(docW * 0.12),
      rotation: 0
    };
  }

  function createBorderLayer(style, color, thickness, docW, docH) {
    return {
      id: uid('border'),
      type: 'border',
      name: `Border (${style})`,
      visible: true,
      locked: false,
      opacity: 100,
      blendMode: 'source-over',
      borderStyle: style || 'solid', // solid, double, polaroid, gold
      color: color || '#ffffff',
      thickness: thickness || Math.max(12, Math.round(Math.min(docW, docH) * 0.03))
    };
  }

  function createWatermarkLayer(text, mode, opacity) {
    return {
      id: uid('watermark'),
      type: 'watermark',
      name: 'Watermark',
      visible: true,
      locked: false,
      opacity: opacity ?? 30,
      blendMode: 'source-over',
      text: text || 'MAHA PHOTO STUDIO',
      mode: mode || 'tiled', // tiled | corner
      color: '#ffffff',
      fontSize: 28,
      angle: -25
    };
  }

  function ensureMaskCanvas(layer, docW, docH) {
    if (!layer.maskCanvas) {
      const w = layer.sourceCanvas ? layer.sourceCanvas.width : docW;
      const h = layer.sourceCanvas ? layer.sourceCanvas.height : docH;
      const m = createBlankCanvas(w, h);
      const mctx = m.getContext('2d');
      mctx.fillStyle = '#ffffff';
      mctx.fillRect(0, 0, w, h);
      layer.maskCanvas = m;
    }
    layer.maskEnabled = true;
    return layer.maskCanvas;
  }

  function applyMaskToCanvas(srcCanvas, maskCanvas) {
    const out = cloneCanvas(srcCanvas);
    const ctx = out.getContext('2d');
    const tmpMask = createBlankCanvas(out.width, out.height);
    const mctx = tmpMask.getContext('2d');
    mctx.drawImage(maskCanvas, 0, 0, out.width, out.height);
    // Convert mask luminance into alpha channel
    const mData = mctx.getImageData(0, 0, out.width, out.height);
    const d = mData.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i + 3] = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    }
    mctx.putImageData(mData, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(tmpMask, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    return out;
  }

  function drawTextWithSpacing(ctx, text, x, y, spacing, stroke) {
    if (!spacing) {
      if (stroke) ctx.strokeText(text, x, y);
      else ctx.fillText(text, x, y);
      return;
    }
    const chars = [...text];
    const totalW = chars.reduce((s, ch) => s + ctx.measureText(ch).width, 0) + spacing * Math.max(0, chars.length - 1);
    let curX = x;
    if (ctx.textAlign === 'center') curX = x - totalW / 2;
    else if (ctx.textAlign === 'right') curX = x - totalW;
    const prevAlign = ctx.textAlign;
    ctx.textAlign = 'left';
    for (const ch of chars) {
      if (stroke) ctx.strokeText(ch, curX, y);
      else ctx.fillText(ch, curX, y);
      curX += ctx.measureText(ch).width + spacing;
    }
    ctx.textAlign = prevAlign;
  }

  function drawCurvedText(ctx, layer) {
    const text = layer.text || '';
    if (!text) return;
    const chars = [...text];
    const arcRad = (layer.curve * Math.PI) / 180;
    const widths = chars.map(ch => ctx.measureText(ch).width + (layer.letterSpacing || 0));
    const totalW = widths.reduce((a, b) => a + b, 0) || 1;
    const radius = Math.max(40, totalW / Math.abs(arcRad));
    const sign = arcRad >= 0 ? 1 : -1;
    let angle = -arcRad / 2;

    ctx.save();
    ctx.translate(0, sign * radius);
    for (let i = 0; i < chars.length; i++) {
      const charAngle = (widths[i] / totalW) * arcRad;
      angle += charAngle / 2;
      ctx.save();
      ctx.rotate(angle);
      ctx.translate(0, -sign * radius);
      if (sign < 0) ctx.rotate(Math.PI);
      if (layer.outlineWidth > 0) ctx.strokeText(chars[i], 0, 0);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
      angle += charAngle / 2;
    }
    ctx.restore();
  }

  function renderLayer(ctx, layer, docW, docH, globalAdj, isPrimaryImage) {
    if (!layer.visible) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, (layer.opacity ?? 100) / 100));
    ctx.globalCompositeOperation = layer.blendMode || 'source-over';

    if (layer.type === 'image' || layer.type === 'paint') {
      let bmp = layer.sourceCanvas;
      const useProxy = Boolean(ctx._mahaFastPreview && layer.type === 'image' && bmp && Math.max(bmp.width, bmp.height) > ctx._mahaProxyMax);
      if (useProxy) {
        if (!layer._previewCanvas || layer._previewSrcRef !== bmp) {
          const maxD = ctx._mahaProxyMax;
          const r = maxD / Math.max(bmp.width, bmp.height);
          const pc = createBlankCanvas(Math.round(bmp.width * r), Math.round(bmp.height * r));
          const pctx = pc.getContext('2d');
          pctx.imageSmoothingEnabled = true;
          pctx.imageSmoothingQuality = 'medium';
          pctx.drawImage(bmp, 0, 0, pc.width, pc.height);
          layer._previewCanvas = pc;
          layer._previewSrcRef = bmp;
          layer._procCacheKey = null;
        }
        bmp = layer._previewCanvas;
      }
      if (layer.type === 'image' && isPrimaryImage && globalAdj) {
        const adjKey = useProxy ? JSON.stringify({ ...globalAdj, lut: globalAdj.lut ? globalAdj.lut.name + globalAdj.lutStrength : null }) + ':' + bmp.width : null;
        if (useProxy && layer._procCacheKey === adjKey && layer._procCacheCanvas) {
          bmp = layer._procCacheCanvas;
        } else {
          bmp = window.MahaEngine.processCanvas(bmp, globalAdj);
          if (globalAdj.lut && window.MahaPro) {
            bmp = window.MahaPro.apply3DLutToCanvas(bmp, globalAdj.lut, globalAdj.lutStrength ?? 100);
          }
          if (useProxy) {
            layer._procCacheKey = adjKey;
            layer._procCacheCanvas = bmp;
          }
        }
      }
      if (layer.maskEnabled && layer.maskCanvas) {
        bmp = applyMaskToCanvas(bmp, layer.maskCanvas);
      }
      ctx.translate(layer.x, layer.y);
      ctx.rotate(((layer.rotation || 0) * Math.PI) / 180);
      ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
      if (layer.type === 'image' && layer.shadow && (layer.shadow.enabled || layer.shadow.reflection > 0)) {
        window.MahaAI.renderShadowAndReflection(ctx, bmp, -layer.w / 2, -layer.h / 2, layer.w, layer.h, layer.shadow);
      }
      ctx.drawImage(bmp, -layer.w / 2, -layer.h / 2, layer.w, layer.h);
    } else if (layer.type === 'text') {
      ctx.translate(layer.x, layer.y);
      ctx.rotate(((layer.rotation || 0) * Math.PI) / 180);
      const weight = layer.bold ? '700' : '400';
      const style = layer.italic ? 'italic' : 'normal';
      ctx.font = `${style} ${weight} ${layer.fontSize}px ${layer.fontFamily}, Inter, sans-serif`;
      ctx.fillStyle = layer.color || '#ffffff';
      ctx.textAlign = layer.align || 'center';
      ctx.textBaseline = 'middle';
      if (layer.shadowBlur > 0) {
        ctx.shadowColor = layer.shadowColor || 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = layer.shadowBlur;
        ctx.shadowOffsetX = layer.shadowOffsetX || 0;
        ctx.shadowOffsetY = layer.shadowOffsetY || 4;
      }
      if (layer.outlineWidth > 0) {
        ctx.strokeStyle = layer.outlineColor || '#000000';
        ctx.lineWidth = layer.outlineWidth;
        ctx.lineJoin = 'round';
      }
      if (Math.abs(layer.curve || 0) >= 8) {
        drawCurvedText(ctx, layer);
      } else {
        const lines = (layer.text || '').split('\n');
        const lh = layer.fontSize * (layer.lineSpacing || 1.2);
        const startY = -((lines.length - 1) * lh) / 2;
        lines.forEach((line, idx) => {
          const ly = startY + idx * lh;
          if (layer.outlineWidth > 0) drawTextWithSpacing(ctx, line, 0, ly, layer.letterSpacing || 0, true);
          drawTextWithSpacing(ctx, line, 0, ly, layer.letterSpacing || 0, false);
        });
      }
    } else if (layer.type === 'shape') {
      ctx.translate(layer.x, layer.y);
      ctx.rotate(((layer.rotation || 0) * Math.PI) / 180);
      const w = layer.w, h = layer.h;
      ctx.beginPath();
      if (layer.shape === 'rect') ctx.rect(-w / 2, -h / 2, w, h);
      else if (layer.shape === 'roundRect') ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.22);
      else if (layer.shape === 'circle') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      else if (layer.shape === 'triangle') {
        ctx.moveTo(0, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2, h / 2); ctx.closePath();
      } else if (layer.shape === 'star') {
        const outer = Math.min(w, h) / 2, inner = outer * 0.45;
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? outer : inner;
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          const px = Math.cos(a) * r, py = Math.sin(a) * r;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
      } else if (layer.shape === 'line') {
        ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0);
      }
      if (layer.fill && layer.fill !== 'transparent' && layer.shape !== 'line') {
        ctx.fillStyle = layer.fill; ctx.fill();
      }
      if (layer.strokeWidth > 0 || layer.shape === 'line') {
        ctx.strokeStyle = layer.stroke || '#ffffff';
        ctx.lineWidth = Math.max(2, layer.strokeWidth || 4);
        ctx.stroke();
      }
    } else if (layer.type === 'sticker') {
      const def = STICKERS.find(s => s.id === layer.stickerId) || STICKERS[0];
      ctx.translate(layer.x, layer.y);
      ctx.rotate(((layer.rotation || 0) * Math.PI) / 180);
      def.draw(ctx, layer.w, layer.h, layer.color);
    } else if (layer.type === 'border') {
      const t = layer.thickness || 20;
      ctx.strokeStyle = layer.color || '#ffffff';
      if (layer.borderStyle === 'polaroid') {
        ctx.fillStyle = layer.color || '#ffffff';
        ctx.fillRect(0, 0, docW, t);
        ctx.fillRect(0, 0, t, docH);
        ctx.fillRect(docW - t, 0, t, docH);
        ctx.fillRect(0, docH - t * 3.2, docW, t * 3.2);
      } else if (layer.borderStyle === 'double') {
        ctx.lineWidth = t * 0.5;
        ctx.strokeRect(t * 0.4, t * 0.4, docW - t * 0.8, docH - t * 0.8);
        ctx.lineWidth = Math.max(2, t * 0.18);
        ctx.strokeRect(t * 1.15, t * 1.15, docW - t * 2.3, docH - t * 2.3);
      } else if (layer.borderStyle === 'gold') {
        const g = ctx.createLinearGradient(0, 0, docW, docH);
        g.addColorStop(0, '#fef08a'); g.addColorStop(0.5, '#d97706'); g.addColorStop(1, '#fef08a');
        ctx.strokeStyle = g;
        ctx.lineWidth = t;
        ctx.strokeRect(t / 2, t / 2, docW - t, docH - t);
      } else {
        ctx.lineWidth = t;
        ctx.strokeRect(t / 2, t / 2, docW - t, docH - t);
      }
    } else if (layer.type === 'watermark') {
      ctx.fillStyle = layer.color || '#ffffff';
      ctx.font = `700 ${layer.fontSize || 28}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (layer.mode === 'corner') {
        ctx.textAlign = 'right';
        ctx.fillText(layer.text, docW - 28, docH - 28);
      } else {
        const stepX = Math.max(220, docW * 0.34);
        const stepY = Math.max(150, docH * 0.24);
        for (let y = 0; y < docH + stepY; y += stepY) {
          for (let x = 0; x < docW + stepX; x += stepX) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(((layer.angle ?? -25) * Math.PI) / 180);
            ctx.fillText(layer.text, 0, 0);
            ctx.restore();
          }
        }
      }
    }
    ctx.restore();
  }

  function compositeDocument(doc, targetCanvas, loadedImages = {}, skipAdjustments = false, previewMaxDim = 0) {
    let scale = 1;
    let outW = doc.width, outH = doc.height;
    if (previewMaxDim > 0 && Math.max(doc.width, doc.height) > previewMaxDim) {
      scale = previewMaxDim / Math.max(doc.width, doc.height);
      outW = Math.round(doc.width * scale);
      outH = Math.round(doc.height * scale);
    }
    if (targetCanvas.width !== outW) targetCanvas.width = outW;
    if (targetCanvas.height !== outH) targetCanvas.height = outH;
    const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
    ctx._mahaFastPreview = previewMaxDim > 0;
    ctx._mahaProxyMax = previewMaxDim || 720;
    ctx.save();
    ctx.clearRect(0, 0, outW, outH);
    if (scale !== 1) ctx.scale(scale, scale);
    window.MahaTemplates.paintBackground(ctx, doc.width, doc.height, doc.background, loadedImages);
    const primaryImg = doc.layers.find(l => l.type === 'image');
    for (const layer of doc.layers) {
      renderLayer(ctx, layer, doc.width, doc.height, skipAdjustments ? null : doc.adjustments, primaryImg && layer.id === primaryImg.id);
    }
    ctx.restore();
    return targetCanvas;
  }

  function serializeDocument(doc) {
    return {
      id: doc.id,
      name: doc.name,
      width: doc.width,
      height: doc.height,
      background: doc.background ? { ...doc.background, imageObj: undefined } : { type: 'transparent' },
      adjustments: JSON.parse(JSON.stringify(doc.adjustments)),
      layers: doc.layers.map(l => {
        const copy = { ...l };
        if (l.sourceCanvas) copy.sourceDataUrl = l.sourceCanvas.toDataURL('image/png');
        if (l.originalCanvas) copy.originalDataUrl = l.originalCanvas.toDataURL('image/png');
        if (l.maskCanvas) copy.maskDataUrl = l.maskCanvas.toDataURL('image/png');
        delete copy.sourceCanvas;
        delete copy.originalCanvas;
        delete copy.maskCanvas;
        delete copy._previewCanvas; delete copy._previewSrcRef; delete copy._procCacheKey; delete copy._procCacheCanvas;
        return copy;
      })
    };
  }

  function dataUrlToCanvas(url) {
    return new Promise((resolve) => {
      if (!url) return resolve(null);
      const img = new Image();
      img.onload = () => {
        const c = createBlankCanvas(img.naturalWidth, img.naturalHeight);
        c.getContext('2d').drawImage(img, 0, 0);
        resolve(c);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  async function deserializeDocument(data) {
    const layers = [];
    for (const l of (data.layers || [])) {
      const copy = { ...l };
      if (l.sourceDataUrl) copy.sourceCanvas = await dataUrlToCanvas(l.sourceDataUrl);
      if (l.originalDataUrl) copy.originalCanvas = await dataUrlToCanvas(l.originalDataUrl);
      if (l.maskDataUrl) copy.maskCanvas = await dataUrlToCanvas(l.maskDataUrl);
      delete copy.sourceDataUrl; delete copy.originalDataUrl; delete copy.maskDataUrl;
      layers.push(copy);
    }
    return {
      id: data.id || uid('proj'),
      name: data.name || 'Untitled Project',
      width: data.width || 1080,
      height: data.height || 1080,
      background: data.background || { type: 'transparent' },
      adjustments: { ...window.MahaEngine.defaultAdjustments(), ...(data.adjustments || {}) },
      layers
    };
  }

  return {
    uid,
    BLEND_MODES,
    STICKERS,
    createBlankCanvas,
    cloneCanvas,
    createImageLayer,
    createPaintLayer,
    createTextLayer,
    createShapeLayer,
    createStickerLayer,
    createBorderLayer,
    createWatermarkLayer,
    ensureMaskCanvas,
    compositeDocument,
    snapshotDocument: (doc, cloneBitmaps = false) => ({
      id: doc.id,
      name: doc.name,
      width: doc.width,
      height: doc.height,
      background: doc.background ? { ...doc.background } : { type: 'transparent' },
      adjustments: { ...JSON.parse(JSON.stringify({ ...doc.adjustments, lut: null })), lut: doc.adjustments.lut || null },
      layers: doc.layers.map(l => ({
        ...l,
        shadow: l.shadow ? { ...l.shadow } : undefined,
        sourceCanvas: cloneBitmaps && l.sourceCanvas ? cloneCanvas(l.sourceCanvas) : l.sourceCanvas,
        originalCanvas: l.originalCanvas,
        maskCanvas: cloneBitmaps && l.maskCanvas ? cloneCanvas(l.maskCanvas) : l.maskCanvas,
        _previewCanvas: null,
        _previewSrcRef: null,
        _procCacheKey: null,
        _procCacheCanvas: null
      }))
    }),
    serializeDocument,
    deserializeDocument
  };
})();
