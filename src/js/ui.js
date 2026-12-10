/* MAHA PHOTO STUDIO - Complete Application Controller (All 10 Screens + Interactive Canvas + Modals) */
window.MahaApp = (function() {
  const I = window.MahaIcons.svg;
  const E = window.MahaEngine;
  const A = window.MahaAI;
  const T = window.MahaTemplates;
  const L = window.MahaLayers;
  const S = window.MahaStorage;
  const P = window.MahaPro;

  const state = {
    screen: 'welcome',
    doc: null,
    selectedLayerId: null,
    activeTool: 'move', // move, crop, select, wand, brush, eraser, stamp, heal, text, shape, sticker, frame
    inspectorTab: 'adjust', // adjust, procolor, tool, layers
    zoom: 1,
    panX: 0,
    panY: 0,
    splitPreview: false,
    splitRatio: 0.5,
    history: [],
    historyIndex: -1,
    maxHistory: 35,
    loadedAssets: {},
    selection: null, // { x, y, w, h } or { mask, bounds }
    cropBox: null,
    brush: { size: 28, color: '#6366f1', opacity: 100, hardness: 80, targetMask: false },
    cloneSource: null,
    cloneOffset: null,
    dragging: null,
    activeCurveChannel: 'rgb',
    activeHslBand: 'red',
    settings: { autosave: true, maxPreviewPx: 1400, defaultQuality: 92 },
    batchFiles: [],
    bgCategory: 'All',
    snapEnabled: true,
    snapGuides: { x: null, y: null },
    liquify: { mode: 'push', size: 48, strength: 55 },
    lastExif: null,
    socialCategory: 'All',
    renderScheduled: false,
    autosaveTimer: null
  };

  function toast(msg, type = 'info') {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'toast';
    const dotColor = type === 'error' ? '#ef4444' : (type === 'success' ? '#10b981' : '#6366f1');
    el.innerHTML = `<span style="width:8px;height:8px;border-radius:50%;background:${dotColor};flex-shrink:0;"></span><span>${escapeHtml(msg)}</span>`;
    stack.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.25s'; setTimeout(() => el.remove(), 260); }, 3400);
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  }

  function loadImageFromUrl(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  }

  function imageToCanvas(img, maxDim = 2400) {
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (Math.max(w, h) > maxDim) {
      const r = maxDim / Math.max(w, h);
      w = Math.round(w * r); h = Math.round(h * r);
    }
    const c = L.createBlankCanvas(w, h);
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c;
  }

  function getSelectedLayer() {
    if (!state.doc) return null;
    return state.doc.layers.find(l => l.id === state.selectedLayerId) || state.doc.layers[state.doc.layers.length - 1] || null;
  }

  function getPrimaryImageLayer() {
    if (!state.doc) return null;
    const sel = getSelectedLayer();
    if (sel && sel.type === 'image') return sel;
    return state.doc.layers.find(l => l.type === 'image') || null;
  }

  /* ---------- HISTORY (UNDO / REDO) ---------- */
  function pushHistory(label = 'Edit', cloneBitmaps = false) {
    if (!state.doc) return;
    const snap = L.snapshotDocument(state.doc, cloneBitmaps);
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push({ label, snap });
    if (state.history.length > state.maxHistory) state.history.shift();
    state.historyIndex = state.history.length - 1;
    updateUndoRedoButtons();
    scheduleAutosave();
  }

  async function undo() {
    if (state.historyIndex <= 0) return;
    state.historyIndex--;
    state.doc = L.snapshotDocument(state.history[state.historyIndex].snap, false);
    state.selectedLayerId = state.doc.layers[state.doc.layers.length - 1]?.id || null;
    updateUndoRedoButtons();
    renderAllEditorUI();
    scheduleRender();
    toast(`Undo: ${state.history[state.historyIndex].label}`);
  }

  async function redo() {
    if (state.historyIndex >= state.history.length - 1) return;
    state.historyIndex++;
    state.doc = L.snapshotDocument(state.history[state.historyIndex].snap, false);
    state.selectedLayerId = state.doc.layers[state.doc.layers.length - 1]?.id || null;
    updateUndoRedoButtons();
    renderAllEditorUI();
    scheduleRender();
    toast(`Redo: ${state.history[state.historyIndex].label}`);
  }

  function updateUndoRedoButtons() {
    const u = document.getElementById('btn-undo');
    const r = document.getElementById('btn-redo');
    if (u) u.disabled = state.historyIndex <= 0;
    if (r) r.disabled = state.historyIndex >= state.history.length - 1;
  }

  function scheduleAutosave() {
    if (!state.settings.autosave || !state.doc) return;
    clearTimeout(state.autosaveTimer);
    state.autosaveTimer = setTimeout(() => saveCurrentProject(true), 6000);
  }

  async function saveCurrentProject(silent = false) {
    if (!state.doc) return;
    const thumbCanvas = L.createBlankCanvas(320, Math.max(180, Math.round(320 * (state.doc.height / state.doc.width))));
    const mainC = document.getElementById('main-canvas');
    if (mainC && mainC.width > 0) {
      thumbCanvas.getContext('2d').drawImage(mainC, 0, 0, thumbCanvas.width, thumbCanvas.height);
    }
    const payload = L.serializeDocument(state.doc);
    payload.thumbnail = thumbCanvas.toDataURL('image/jpeg', 0.72);
    await S.saveProject(payload);
    if (!silent) toast(`Saved "${state.doc.name}" locally.`, 'success');
    refreshProjectsScreen();
  }

  /* ---------- DOCUMENT CREATION ---------- */
  function openNewBlankDocument(w = 1200, h = 1200, name = 'Untitled Studio Project', bg = { type: 'solid', color: '#ffffff' }) {
    state.doc = {
      id: L.uid('proj'),
      name,
      width: w,
      height: h,
      background: bg,
      adjustments: E.defaultAdjustments(),
      layers: [L.createPaintLayer('Canvas Layer', w, h)]
    };
    state.selectedLayerId = state.doc.layers[0].id;
    state.history = [];
    state.historyIndex = -1;
    state.selection = null;
    state.cropBox = null;
    pushHistory('New Document');
    navigate('editor');
    fitCanvasToViewport();
    renderAllEditorUI();
    scheduleRender();
  }

  function openImageAsDocument(img, name = 'Imported Photo') {
    const bmp = imageToCanvas(img, 2400);
    const layer = L.createImageLayer(name, bmp, bmp.width, bmp.height);
    state.doc = {
      id: L.uid('proj'),
      name,
      width: bmp.width,
      height: bmp.height,
      background: { type: 'transparent' },
      adjustments: E.defaultAdjustments(),
      layers: [layer]
    };
    state.selectedLayerId = layer.id;
    state.history = [];
    state.historyIndex = -1;
    state.selection = null;
    state.cropBox = null;
    pushHistory('Import Image');
    navigate('editor');
    fitCanvasToViewport();
    renderAllEditorUI();
    scheduleRender();
    toast(`Opened "${name}" (${bmp.width}x${bmp.height})`, 'success');
  }

  async function openSampleAsset(key, name, targetScreen = 'editor') {
    const img = state.loadedAssets[key];
    if (!img) return toast('Sample asset still loading...', 'error');
    openImageAsDocument(img, name);
    if (targetScreen !== 'editor') navigate(targetScreen);
  }

  function openSocialTemplate(tplId) {
    const tpl = T.SOCIAL_TEMPLATES.find(t => t.id === tplId);
    if (!tpl) return;
    const layers = tpl.elements.map(el => {
      if (el.type === 'text') return L.createTextLayer(el, tpl.w, tpl.h);
      if (el.type === 'shape') return L.createShapeLayer(el, tpl.w, tpl.h);
      return null;
    }).filter(Boolean);
    state.doc = {
      id: L.uid('proj'),
      name: `${tpl.category} - ${tpl.name}`,
      width: tpl.w,
      height: tpl.h,
      background: JSON.parse(JSON.stringify(tpl.bg)),
      adjustments: E.defaultAdjustments(),
      layers
    };
    state.selectedLayerId = layers[layers.length - 1]?.id || null;
    state.history = [];
    state.historyIndex = -1;
    pushHistory(`Template: ${tpl.name}`);
    navigate('editor');
    fitCanvasToViewport();
    renderAllEditorUI();
    scheduleRender();
    toast(`Loaded editable template: ${tpl.name} (${tpl.w}x${tpl.h})`, 'success');
  }

  /* ---------- RENDERING & VIEWPORT ---------- */
  function scheduleRender() {
    if (state.renderScheduled) return;
    state.renderScheduled = true;
    requestAnimationFrame(() => {
      state.renderScheduled = false;
      renderCanvas();
    });
  }

  let histTimer = null;
  function getPreviewMaxDim() {
    return window.innerWidth <= 960 ? 640 : 960;
  }

  function renderCanvas() {
    if (!state.doc) return;
    const canvas = document.getElementById('main-canvas');
    const overlay = document.getElementById('overlay-canvas');
    if (!canvas || !overlay) return;

    const pMax = getPreviewMaxDim();
    L.compositeDocument(state.doc, canvas, state.loadedAssets, false, pMax);

    // Keep visual CSS size at logical document dimensions so zoom/pan feel identical
    canvas.style.width = `${state.doc.width}px`;
    canvas.style.height = `${state.doc.height}px`;
    overlay.style.width = `${state.doc.width}px`;
    overlay.style.height = `${state.doc.height}px`;

    // Before/After split preview (also at fast proxy scale)
    if (state.splitPreview) {
      const beforeC = L.createBlankCanvas(canvas.width, canvas.height);
      L.compositeDocument(state.doc, beforeC, state.loadedAssets, true, pMax);
      const splitX = Math.round(canvas.width * state.splitRatio);
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, canvas.height);
      ctx.clip();
      ctx.clearRect(0, 0, splitX, canvas.height);
      ctx.drawImage(beforeC, 0, 0);
      ctx.restore();
    }

    if (overlay.width !== state.doc.width) overlay.width = state.doc.width;
    if (overlay.height !== state.doc.height) overlay.height = state.doc.height;
    renderOverlay(overlay);
    updateCanvasTransform();
    updateSubbarReadout();

    // Debounce histogram calculation so dragging sliders stays 60fps
    clearTimeout(histTimer);
    histTimer = setTimeout(() => updateHistogramUI(canvas), 240);
  }

  function renderOverlay(overlay) {
    const ctx = overlay.getContext('2d');
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    // Selection box
    if (state.selection && state.selection.bounds) {
      const b = state.selection.bounds;
      ctx.save();
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = Math.max(2, overlay.width / 450);
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = 'rgba(99,102,241,0.12)';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.restore();
    }
    // Crop box
    if (state.activeTool === 'crop' && state.cropBox) {
      const c = state.cropBox;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, overlay.width, c.y);
      ctx.fillRect(0, c.y + c.h, overlay.width, overlay.height - (c.y + c.h));
      ctx.fillRect(0, c.y, c.x, c.h);
      ctx.fillRect(c.x + c.w, c.y, overlay.width - (c.x + c.w), c.h);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = Math.max(2, overlay.width / 400);
      ctx.strokeRect(c.x, c.y, c.w, c.h);
      // Rule of thirds
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = Math.max(1, overlay.width / 800);
      ctx.beginPath();
      ctx.moveTo(c.x + c.w / 3, c.y); ctx.lineTo(c.x + c.w / 3, c.y + c.h);
      ctx.moveTo(c.x + (c.w * 2) / 3, c.y); ctx.lineTo(c.x + (c.w * 2) / 3, c.y + c.h);
      ctx.moveTo(c.x, c.y + c.h / 3); ctx.lineTo(c.x + c.w, c.y + c.h / 3);
      ctx.moveTo(c.x, c.y + (c.h * 2) / 3); ctx.lineTo(c.x + c.w, c.y + (c.h * 2) / 3);
      ctx.stroke();
      ctx.restore();
    }
    // Magnetic Smart Alignment Guides
    if (state.snapGuides && (state.snapGuides.x !== null || state.snapGuides.y !== null)) {
      ctx.save();
      ctx.strokeStyle = '#ec4899';
      ctx.lineWidth = Math.max(1.5, overlay.width / 600);
      ctx.setLineDash([6, 4]);
      if (state.snapGuides.x !== null) {
        ctx.beginPath(); ctx.moveTo(state.snapGuides.x, 0); ctx.lineTo(state.snapGuides.x, overlay.height); ctx.stroke();
      }
      if (state.snapGuides.y !== null) {
        ctx.beginPath(); ctx.moveTo(0, state.snapGuides.y); ctx.lineTo(overlay.width, state.snapGuides.y); ctx.stroke();
      }
      ctx.restore();
    }
    // Clone source crosshair
    if ((state.activeTool === 'stamp' || state.activeTool === 'heal') && state.cloneSource) {
      const { x, y } = state.cloneSource;
      ctx.save();
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = Math.max(2, overlay.width / 450);
      ctx.beginPath();
      ctx.arc(x, y, 12, 0, Math.PI * 2);
      ctx.moveTo(x - 18, y); ctx.lineTo(x + 18, y);
      ctx.moveTo(x, y - 18); ctx.lineTo(x, y + 18);
      ctx.stroke();
      ctx.restore();
    }
  }

  function updateCanvasTransform() {
    const wrap = document.getElementById('canvas-wrapper');
    const splitBar = document.getElementById('split-bar');
    if (wrap) {
      wrap.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    }
    if (splitBar) {
      splitBar.style.display = state.splitPreview ? 'block' : 'none';
      splitBar.style.left = `${state.splitRatio * 100}%`;
    }
    const zEl = document.getElementById('zoom-readout');
    if (zEl) zEl.textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function fitCanvasToViewport() {
    if (!state.doc) return;
    const vp = document.getElementById('canvas-viewport');
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const availW = Math.max(220, rect.width - 48);
    const availH = Math.max(220, rect.height - 48);
    state.zoom = Math.min(1, availW / state.doc.width, availH / state.doc.height);
    state.panX = 0;
    state.panY = 0;
    updateCanvasTransform();
  }

  function updateSubbarReadout() {
    const el = document.getElementById('doc-meta-readout');
    if (el && state.doc) {
      el.textContent = `${state.doc.name}  •  ${state.doc.width}×${state.doc.height}px  •  ${state.doc.layers.length} layer${state.doc.layers.length === 1 ? '' : 's'}`;
    }
  }

  function updateHistogramUI(canvas) {
    const hc = document.getElementById('histogram-canvas');
    if (!hc || !canvas || canvas.width === 0) return;
    const h = E.computeHistogram(canvas);
    const ctx = hc.getContext('2d');
    const W = hc.width, H = hc.height;
    ctx.clearRect(0, 0, W, H);
    const maxV = Math.max(1, ...h.l.slice(4, 252));
    const drawCh = (arr, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let i = 0; i < 256; i++) {
        const x = (i / 255) * W;
        const y = H - Math.min(1, arr[i] / maxV) * (H - 4);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    };
    drawCh(h.r, 'rgba(239,68,68,0.32)');
    drawCh(h.g, 'rgba(16,185,129,0.32)');
    drawCh(h.b, 'rgba(99,102,241,0.38)');
  }

  /* ---------- NAVIGATION ACROSS ALL 10 SCREENS ---------- */
  function navigate(screenId) {
    state.screen = screenId;
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === `screen-${screenId}`));
    document.querySelectorAll('[data-nav]').forEach(b => b.classList.toggle('active', b.getAttribute('data-nav') === screenId));
    if (screenId === 'editor') {
      if (!state.doc && state.loadedAssets.editorialPortrait) {
        openImageAsDocument(state.loadedAssets.editorialPortrait, 'Studio Portrait');
        return;
      }
      setTimeout(() => { fitCanvasToViewport(); scheduleRender(); }, 40);
    }
    if (screenId === 'projects') refreshProjectsScreen();
    if (screenId === 'social') renderSocialGrid();
    if (screenId === 'backgrounds') renderBackgroundStudio();
    if (screenId === 'product') renderProductStudio();
    if (screenId === 'ai') renderAIStudio();
    if (screenId === 'settings') renderSettingsScreen();
  }

  /* ---------- CANVAS POINTER INTERACTIONS ---------- */
  function getCanvasCoords(evt) {
    const canvas = document.getElementById('main-canvas');
    const rect = canvas.getBoundingClientRect();
    const w = state.doc ? state.doc.width : canvas.width;
    const h = state.doc ? state.doc.height : canvas.height;
    return {
      x: ((evt.clientX - rect.left) / rect.width) * w,
      y: ((evt.clientY - rect.top) / rect.height) * h
    };
  }

  function ensureDrawableLayer() {
    let layer = getSelectedLayer();
    if (!layer || layer.locked || (layer.type !== 'paint' && layer.type !== 'image')) {
      layer = L.createPaintLayer('Brush Layer', state.doc.width, state.doc.height);
      state.doc.layers.push(layer);
      state.selectedLayerId = layer.id;
      renderLayersPanel();
    }
    return layer;
  }

  function paintStrokeAt(layer, x, y, prevX, prevY) {
    const isMask = state.brush.targetMask && layer.maskEnabled && layer.maskCanvas;
    const target = isMask ? layer.maskCanvas : layer.sourceCanvas;
    if (!target) return;
    const ctx = target.getContext('2d');
    // Convert document coords to layer-local bitmap coords
    const sx = target.width / (layer.w || state.doc.width);
    const sy = target.height / (layer.h || state.doc.height);
    const lx = (x - (layer.x - layer.w / 2)) * sx;
    const ly = (y - (layer.y - layer.h / 2)) * sy;
    const plx = (prevX - (layer.x - layer.w / 2)) * sx;
    const ply = (prevY - (layer.y - layer.h / 2)) * sy;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = state.brush.size * Math.max(sx, sy);

    if (state.activeTool === 'eraser') {
      if (isMask) {
        ctx.strokeStyle = '#000000';
      } else {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = `rgba(0,0,0,${state.brush.opacity / 100})`;
      }
    } else if (state.activeTool === 'stamp' || state.activeTool === 'heal') {
      if (!state.cloneSource || !state.cloneOffset) { ctx.restore(); return; }
      const srcX = lx + state.cloneOffset.dx;
      const srcY = ly + state.cloneOffset.dy;
      const rad = (state.brush.size * Math.max(sx, sy)) / 2;
      ctx.beginPath();
      ctx.arc(lx, ly, rad, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = state.activeTool === 'heal' ? 0.55 : (state.brush.opacity / 100);
      if (state.activeTool === 'heal') ctx.filter = 'blur(1px)';
      ctx.drawImage(target, srcX - rad, srcY - rad, rad * 2, rad * 2, lx - rad, ly - rad, rad * 2, rad * 2);
      ctx.restore();
      return;
    } else {
      ctx.globalAlpha = state.brush.opacity / 100;
      ctx.strokeStyle = isMask ? '#ffffff' : state.brush.color;
    }

    ctx.beginPath();
    ctx.moveTo(plx, ply);
    ctx.lineTo(lx, ly);
    ctx.stroke();
    ctx.restore();
  }

  function setupCanvasPointerEvents() {
    const canvas = document.getElementById('main-canvas');
    if (!canvas) return;
    canvas.addEventListener('pointerdown', (e) => {
      if (!state.doc) return;
      canvas.setPointerCapture(e.pointerId);
      const pt = getCanvasCoords(e);

      if (state.activeTool === 'wand') {
        const comp = document.getElementById('main-canvas');
        const res = A.magicWandSelect(comp, pt.x, pt.y, 32);
        state.selection = res;
        scheduleRender();
        toast(`Selected ${res.count.toLocaleString()} pixels (${res.bounds.w}x${res.bounds.h}). Use Object Removal or Clear Selection in Tool panel.`);
        return;
      }

      if ((state.activeTool === 'stamp' || state.activeTool === 'heal') && (e.altKey || !state.cloneSource)) {
        state.cloneSource = { x: pt.x, y: pt.y };
        scheduleRender();
        toast('Sample point set. Drag to paint cloned/healed pixels.');
        return;
      }

      if (state.activeTool === 'move') {
        const layer = getSelectedLayer();
        if (layer && !layer.locked && layer.x !== undefined) {
          state.dragging = { mode: 'move', layer, startX: pt.x, startY: pt.y, origX: layer.x, origY: layer.y };
        }
      } else if (state.activeTool === 'select') {
        state.dragging = { mode: 'select', startX: pt.x, startY: pt.y };
      } else if (state.activeTool === 'crop') {
        state.dragging = { mode: 'crop', startX: pt.x, startY: pt.y };
      } else if (state.activeTool === 'liquify') {
        const layer = getPrimaryImageLayer();
        if (layer && !layer.locked) {
          state.dragging = { mode: 'liquify', layer, lastX: pt.x, lastY: pt.y };
        }
      } else if (['brush', 'eraser', 'stamp', 'heal'].includes(state.activeTool)) {
        const layer = ensureDrawableLayer();
        if ((state.activeTool === 'stamp' || state.activeTool === 'heal') && state.cloneSource) {
          const target = layer.sourceCanvas;
          const sx = target.width / (layer.w || state.doc.width);
          const sy = target.height / (layer.h || state.doc.height);
          state.cloneOffset = {
            dx: (state.cloneSource.x - pt.x) * sx,
            dy: (state.cloneSource.y - pt.y) * sy
          };
        }
        state.dragging = { mode: 'paint', layer, lastX: pt.x, lastY: pt.y };
        paintStrokeAt(layer, pt.x, pt.y, pt.x + 0.1, pt.y + 0.1);
        scheduleRender();
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!state.dragging || !state.doc) return;
      const pt = getCanvasCoords(e);
      if (state.dragging.mode === 'move') {
        let nx = Math.round(state.dragging.origX + (pt.x - state.dragging.startX));
        let ny = Math.round(state.dragging.origY + (pt.y - state.dragging.startY));
        state.snapGuides = { x: null, y: null };
        if (state.snapEnabled && state.doc) {
          const thr = Math.max(10, state.doc.width * 0.015);
          const cx = Math.round(state.doc.width / 2), cy = Math.round(state.doc.height / 2);
          if (Math.abs(nx - cx) < thr) { nx = cx; state.snapGuides.x = cx; }
          if (Math.abs(ny - cy) < thr) { ny = cy; state.snapGuides.y = cy; }
        }
        state.dragging.layer.x = nx;
        state.dragging.layer.y = ny;
        scheduleRender();
      } else if (state.dragging.mode === 'liquify') {
        const l = state.dragging.layer;
        const target = l.sourceCanvas;
        const sx = target.width / (l.w || state.doc.width);
        const sy = target.height / (l.h || state.doc.height);
        const lx = (pt.x - (l.x - l.w / 2)) * sx;
        const ly = (pt.y - (l.y - l.h / 2)) * sy;
        const plx = (state.dragging.lastX - (l.x - l.w / 2)) * sx;
        const ply = (state.dragging.lastY - (l.y - l.h / 2)) * sy;
        P.applyLiquifyStroke(target, lx, ly, plx, ply, state.liquify.mode, state.liquify.size * sx, state.liquify.strength / 100);
        state.dragging.lastX = pt.x; state.dragging.lastY = pt.y;
        scheduleRender();
      } else if (state.dragging.mode === 'select') {
        const x = Math.min(state.dragging.startX, pt.x);
        const y = Math.min(state.dragging.startY, pt.y);
        const w = Math.abs(pt.x - state.dragging.startX);
        const h = Math.abs(pt.y - state.dragging.startY);
        state.selection = { bounds: { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) } };
        scheduleRender();
      } else if (state.dragging.mode === 'crop') {
        const x = Math.max(0, Math.min(state.dragging.startX, pt.x));
        const y = Math.max(0, Math.min(state.dragging.startY, pt.y));
        const w = Math.min(state.doc.width - x, Math.abs(pt.x - state.dragging.startX));
        const h = Math.min(state.doc.height - y, Math.abs(pt.y - state.dragging.startY));
        state.cropBox = { x: Math.round(x), y: Math.round(y), w: Math.max(20, Math.round(w)), h: Math.max(20, Math.round(h)) };
        scheduleRender();
      } else if (state.dragging.mode === 'paint') {
        paintStrokeAt(state.dragging.layer, pt.x, pt.y, state.dragging.lastX, state.dragging.lastY);
        state.dragging.lastX = pt.x;
        state.dragging.lastY = pt.y;
        scheduleRender();
      }
    });

    canvas.addEventListener('pointerup', () => {
      if (!state.dragging) return;
      const mode = state.dragging.mode;
      state.dragging = null;
      state.snapGuides = { x: null, y: null };
      if (mode === 'move' || mode === 'paint' || mode === 'liquify') {
        pushHistory(mode === 'move' ? 'Move Layer' : (mode === 'liquify' ? 'Liquify Warp' : 'Brush Stroke'), mode !== 'move');
        scheduleRender();
      }
    });

    // Split bar handle drag
    const handle = document.getElementById('split-handle');
    if (handle) {
      handle.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        const wrap = document.getElementById('canvas-wrapper');
        const onMove = (ev) => {
          const rect = wrap.getBoundingClientRect();
          state.splitRatio = Math.max(0.05, Math.min(0.95, (ev.clientX - rect.left) / rect.width));
          scheduleRender();
        };
        const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
    }
  }

  /* ---------- EDITOR ACTIONS ---------- */
  function setTool(toolId) {
    state.activeTool = toolId;
    document.querySelectorAll('.tool-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-tool') === toolId));
    if (toolId === 'crop' && state.doc && !state.cropBox) {
      state.cropBox = {
        x: Math.round(state.doc.width * 0.1),
        y: Math.round(state.doc.height * 0.1),
        w: Math.round(state.doc.width * 0.8),
        h: Math.round(state.doc.height * 0.8)
      };
    }
    if (['crop','select','wand','brush','eraser','stamp','heal','liquify','text','shape','sticker','frame'].includes(toolId)) {
      setInspectorTab('tool');
    }
    scheduleRender();
  }

  function setInspectorTab(tab) {
    state.inspectorTab = tab;
    document.querySelectorAll('.inspector-tab').forEach(t => t.classList.toggle('active', t.getAttribute('data-tab') === tab));
    renderInspectorBody();
  }

  function applyCrop() {
    if (!state.doc || !state.cropBox) return;
    const c = state.cropBox;
    const comp = L.createBlankCanvas(state.doc.width, state.doc.height);
    L.compositeDocument(state.doc, comp, state.loadedAssets, true);
    const cropped = L.createBlankCanvas(c.w, c.h);
    cropped.getContext('2d').drawImage(comp, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
    state.doc.width = c.w;
    state.doc.height = c.h;
    const layer = L.createImageLayer('Cropped Image', cropped, c.w, c.h);
    state.doc.layers = [layer];
    state.selectedLayerId = layer.id;
    state.cropBox = null;
    pushHistory(`Crop ${c.w}x${c.h}`);
    fitCanvasToViewport();
    renderAllEditorUI();
    scheduleRender();
    toast(`Cropped canvas to ${c.w}×${c.h}px`, 'success');
  }

  function setCropAspect(ratio) {
    if (!state.doc) return;
    if (!ratio) {
      state.cropBox = { x: Math.round(state.doc.width*0.1), y: Math.round(state.doc.height*0.1), w: Math.round(state.doc.width*0.8), h: Math.round(state.doc.height*0.8) };
    } else {
      let w = state.doc.width * 0.85, h = w / ratio;
      if (h > state.doc.height * 0.85) { h = state.doc.height * 0.85; w = h * ratio; }
      state.cropBox = { x: Math.round((state.doc.width - w)/2), y: Math.round((state.doc.height - h)/2), w: Math.round(w), h: Math.round(h) };
    }
    scheduleRender();
  }

  function rotateDocument90(dir = 1) {
    if (!state.doc) return;
    const layer = getPrimaryImageLayer();
    if (layer) {
      layer.rotation = ((layer.rotation || 0) + dir * 90 + 360) % 360;
      pushHistory('Rotate 90°');
      scheduleRender();
    }
  }

  function flipDocument(axis) {
    const layer = getPrimaryImageLayer();
    if (!layer) return;
    if (axis === 'h') layer.flipH = !layer.flipH;
    else layer.flipV = !layer.flipV;
    pushHistory(`Flip ${axis.toUpperCase()}`);
    scheduleRender();
  }

  function resizeDocument(newW, newH) {
    if (!state.doc) return;
    const w = Math.max(32, Math.min(4096, Math.round(newW)));
    const h = Math.max(32, Math.min(4096, Math.round(newH)));
    const sx = w / state.doc.width, sy = h / state.doc.height;
    state.doc.width = w;
    state.doc.height = h;
    for (const l of state.doc.layers) {
      if (l.x !== undefined) l.x = Math.round(l.x * sx);
      if (l.y !== undefined) l.y = Math.round(l.y * sy);
      if (l.w !== undefined) l.w = Math.round(l.w * sx);
      if (l.h !== undefined) l.h = Math.round(l.h * sy);
    }
    pushHistory(`Resize ${w}x${h}`);
    fitCanvasToViewport();
    scheduleRender();
    toast(`Resized canvas to ${w}×${h}px`, 'success');
  }

  async function runAIAction(actionId) {
    if (!state.doc) return toast('Open or import an image first.', 'error');
    const imgLayer = getPrimaryImageLayer();
    if (!imgLayer && actionId !== 'generate') return toast('Add or select an image layer first.', 'error');

    if (actionId === 'removebg') {
      const tol = Number(document.getElementById('ai-bg-tol')?.value ?? 38);
      const feather = Number(document.getElementById('ai-bg-feather')?.value ?? 2);
      const contract = Number(document.getElementById('ai-bg-contract')?.value ?? 0);
      toast('Running Background Removal...');
      const res = await A.removeBackground(imgLayer.originalCanvas || imgLayer.sourceCanvas, { tolerance: tol, feather, contract });
      imgLayer.sourceCanvas = res.canvas;
      state.doc.background = { type: 'transparent' };
      pushHistory('Remove Background');
      scheduleRender();
      toast(res.message, 'success');
    } else if (actionId === 'inpaint') {
      if (!state.selection) return toast('First use the Select or Magic Wand tool on the canvas to highlight the object to remove.', 'error');
      const w = imgLayer.sourceCanvas.width, h = imgLayer.sourceCanvas.height;
      let mask = new Uint8Array(w * h);
      if (state.selection.mask && state.selection.mask.length === w * h) {
        mask = state.selection.mask;
      } else if (state.selection.bounds) {
        const b = state.selection.bounds;
        const sx = w / (imgLayer.w || state.doc.width);
        const sy = h / (imgLayer.h || state.doc.height);
        const x0 = Math.max(0, Math.round((b.x - (imgLayer.x - imgLayer.w/2)) * sx));
        const y0 = Math.max(0, Math.round((b.y - (imgLayer.y - imgLayer.h/2)) * sy));
        const x1 = Math.min(w, Math.round(x0 + b.w * sx));
        const y1 = Math.min(h, Math.round(y0 + b.h * sy));
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) mask[y * w + x] = 1;
      }
      imgLayer.sourceCanvas = A.removeObjectInpaint(imgLayer.sourceCanvas, mask);
      state.selection = null;
      pushHistory('Object Removal');
      scheduleRender();
      toast('Removed selected object using boundary-diffusion inpainting.', 'success');
    } else if (actionId === 'enhance') {
      imgLayer.sourceCanvas = A.autoEnhance(imgLayer.sourceCanvas);
      pushHistory('Auto Enhance');
      scheduleRender();
      toast('Applied Auto Tone, Local Contrast & Clarity enhancement.', 'success');
    } else if (actionId === 'upscale') {
      imgLayer.sourceCanvas = A.upscale2x(imgLayer.sourceCanvas);
      state.doc.width = Math.min(4096, state.doc.width * 2);
      state.doc.height = Math.min(4096, state.doc.height * 2);
      imgLayer.x = Math.round(state.doc.width / 2);
      imgLayer.y = Math.round(state.doc.height / 2);
      imgLayer.w = imgLayer.sourceCanvas.width;
      imgLayer.h = imgLayer.sourceCanvas.height;
      pushHistory('2x Upscale');
      fitCanvasToViewport();
      scheduleRender();
      toast(`Upscaled to ${imgLayer.sourceCanvas.width}×${imgLayer.sourceCanvas.height}px with detail sharpening.`, 'success');
    } else if (actionId === 'skin') {
      imgLayer.sourceCanvas = A.skinSmooth(imgLayer.sourceCanvas, 65);
      pushHistory('Skin Smoothing');
      scheduleRender();
      toast('Applied edge-preserving skin smoothing.', 'success');
    } else if (actionId === 'portrait') {
      imgLayer.sourceCanvas = A.portraitEnhance(imgLayer.sourceCanvas);
      pushHistory('Portrait Enhancement');
      scheduleRender();
      toast('Applied Portrait Enhancement (skin smooth + warm tone + studio vignette).', 'success');
    } else if (actionId === 'restore') {
      imgLayer.sourceCanvas = A.restoreImage(imgLayer.sourceCanvas);
      pushHistory('Image Restoration');
      scheduleRender();
      toast('Restored contrast and reduced grain noise.', 'success');
    } else if (actionId === 'shadow') {
      imgLayer.shadow = { enabled: true, type: 'contact', opacity: 45, blur: 22, offsetX: 0, offsetY: 16, reflection: imgLayer.shadow?.reflection || 0 };
      pushHistory('Studio Shadow');
      scheduleRender();
      toast('Generated realistic subject contact shadow.', 'success');
    } else if (actionId === 'lighting') {
      state.doc.adjustments.lighting = { enabled: true, x: 0.3, y: 0.2, intensity: 42, warmth: 25, radius: 0.72 };
      pushHistory('AI Studio Lighting');
      scheduleRender();
      toast('Applied directional studio key-light illumination.', 'success');
    } else if (actionId === 'bokeh') {
      const orig = imgLayer.originalCanvas || imgLayer.sourceCanvas;
      const cut = await A.removeBackground(orig, { tolerance: 38, feather: 3 });
      imgLayer.sourceCanvas = P.applyPortraitBokeh(orig, cut.canvas, 12);
      pushHistory('Studio Portrait Bokeh');
      scheduleRender();
      toast('Applied DSLR Studio Bokeh background blur while keeping subject sharp.', 'success');
    } else if (actionId === 'expand') {
      const res = await A.expandImage(imgLayer.sourceCanvas, 120);
      imgLayer.sourceCanvas = res.canvas;
      state.doc.width = res.canvas.width;
      state.doc.height = res.canvas.height;
      imgLayer.x = Math.round(res.canvas.width / 2);
      imgLayer.y = Math.round(res.canvas.height / 2);
      imgLayer.w = res.canvas.width;
      imgLayer.h = res.canvas.height;
      pushHistory('Expand Canvas');
      fitCanvasToViewport();
      scheduleRender();
      toast(res.message, 'success');
    } else if (actionId === 'restore-orig') {
      if (imgLayer.originalCanvas) {
        imgLayer.sourceCanvas = L.cloneCanvas(imgLayer.originalCanvas);
        pushHistory('Restore Original');
        scheduleRender();
        toast('Restored original preserved image pixels.', 'success');
      }
    }
  }

  /* ---------- INSPECTOR RENDERING ---------- */
  function renderAllEditorUI() {
    renderInspectorBody();
    updateSubbarReadout();
    updateUndoRedoButtons();
  }

  function sliderHtml(id, label, val, min, max, step = 1, suffix = '') {
    return `<div class="slider-row">
      <div class="slider-head"><span>${label}</span><span class="slider-val" id="val-${id}">${val}${suffix}</span></div>
      <input type="range" id="inp-${id}" min="${min}" max="${max}" step="${step}" value="${val}" data-adj="${id}" data-suffix="${suffix}">
    </div>`;
  }

  function renderInspectorBody() {
    const body = document.getElementById('inspector-body');
    if (!body || !state.doc) return;
    const adj = state.doc.adjustments;

    if (state.inspectorTab === 'adjust') {
      body.innerHTML = `
        <canvas id="histogram-canvas" class="histogram-canvas" width="260" height="70"></canvas>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-sm" id="btn-copy-style">${I('copy',13)} Copy Style</button>
          <button class="btn btn-sm" id="btn-paste-style">${I('check',13)} Paste Style</button>
          <button class="btn btn-sm btn-danger" id="btn-reset-adj">Reset All</button>
        </div>
        <div class="control-group">
          <div class="control-group-title">Light &amp; Tone</div>
          ${sliderHtml('brightness','Brightness', adj.brightness, -100, 100)}
          ${sliderHtml('contrast','Contrast', adj.contrast, -100, 100)}
          ${sliderHtml('exposure','Exposure', adj.exposure, -200, 200)}
          ${sliderHtml('gamma','Gamma', adj.gamma, 20, 250, 1, '%')}
          ${sliderHtml('highlights','Highlights', adj.highlights, -100, 100)}
          ${sliderHtml('shadows','Shadows', adj.shadows, -100, 100)}
        </div>
        <div class="control-group">
          <div class="control-group-title">Color &amp; RGB</div>
          ${sliderHtml('temperature','Temperature', adj.temperature, -100, 100)}
          ${sliderHtml('tint','Tint', adj.tint, -100, 100)}
          ${sliderHtml('saturation','Saturation', adj.saturation, -100, 100)}
          ${sliderHtml('vibrance','Vibrance', adj.vibrance, -100, 100)}
          ${sliderHtml('hue','Hue', adj.hue, -180, 180, 1, '°')}
          ${sliderHtml('red','Red Channel', adj.red, -100, 100)}
          ${sliderHtml('green','Green Channel', adj.green, -100, 100)}
          ${sliderHtml('blue','Blue Channel', adj.blue, -100, 100)}
        </div>
        <div class="control-group">
          <div class="control-group-title">Detail, Optics &amp; Perspective</div>
          ${sliderHtml('sharpness','Sharpness', adj.sharpness, 0, 100)}
          ${sliderHtml('clarity','Clarity', adj.clarity, -100, 100)}
          ${sliderHtml('blur','Blur', adj.blur, 0, 20)}
          ${sliderHtml('vignette','Vignette', adj.vignette, 0, 100)}
          ${sliderHtml('noise','Noise & Grain', adj.noise, 0, 100)}
          ${sliderHtml('perspectiveX','Perspective Horizontal', adj.perspectiveX, -35, 35)}
          ${sliderHtml('perspectiveY','Perspective Vertical', adj.perspectiveY, -35, 35)}
        </div>`;

      body.querySelectorAll('input[data-adj]').forEach(inp => {
        inp.addEventListener('input', () => {
          const k = inp.getAttribute('data-adj');
          const v = Number(inp.value);
          state.doc.adjustments[k] = v;
          const vEl = document.getElementById(`val-${k}`);
          if (vEl) vEl.textContent = v + (inp.getAttribute('data-suffix') || '');
          scheduleRender();
        });
        inp.addEventListener('change', () => pushHistory(`Adjust ${inp.getAttribute('data-adj')}`));
      });
      document.getElementById('btn-copy-style')?.addEventListener('click', () => { S.copyStyle(state.doc.adjustments); toast('Copied adjustment style recipe.', 'success'); });
      document.getElementById('btn-paste-style')?.addEventListener('click', () => {
        const s = S.pasteStyle();
        if (!s) return toast('No copied style yet.', 'error');
        state.doc.adjustments = { ...E.defaultAdjustments(), ...s };
        pushHistory('Paste Style');
        renderInspectorBody();
        scheduleRender();
        toast('Pasted adjustment style.', 'success');
      });
      document.getElementById('btn-reset-adj')?.addEventListener('click', () => {
        state.doc.adjustments = E.defaultAdjustments();
        pushHistory('Reset Adjustments');
        renderInspectorBody();
        scheduleRender();
      });
      updateHistogramUI(document.getElementById('main-canvas'));
    } else if (state.inspectorTab === 'procolor') {
      const band = adj.hsl[state.activeHslBand];
      body.innerHTML = `
        <div class="control-group">
          <div class="control-group-title">
            <span>Tone Curves</span>
            <div style="display:flex;gap:4px;">
              ${['rgb','r','g','b'].map(ch => `<button class="btn btn-sm ${state.activeCurveChannel===ch?'btn-primary':''}" data-curve-ch="${ch}">${ch.toUpperCase()}</button>`).join('')}
            </div>
          </div>
          <div class="curves-box"><canvas id="curves-canvas" width="260" height="170" style="width:100%;height:100%;cursor:pointer;"></canvas></div>
          <button class="btn btn-sm" id="btn-reset-curve">Reset ${state.activeCurveChannel.toUpperCase()} Curve</button>
        </div>
        <div class="control-group">
          <div class="control-group-title">Levels</div>
          ${sliderHtml('levelsBlack','Black Point', adj.levelsBlack, 0, 220)}
          ${sliderHtml('levelsMid','Midtone Gamma', adj.levelsMid, 25, 220, 1, '%')}
          ${sliderHtml('levelsWhite','White Point', adj.levelsWhite, 35, 255)}
        </div>
        <div class="control-group">
          <div class="control-group-title">6-Band HSL Mixer</div>
          <div style="display:flex;gap:4px;flex-wrap:wrap;">
            ${[
              ['red','#ef4444'],['yellow','#eab308'],['green','#22c55e'],
              ['cyan','#06b6d4'],['blue','#3b82f6'],['magenta','#d946ef']
            ].map(([k,col]) => `<button class="btn btn-sm ${state.activeHslBand===k?'btn-primary':''}" data-hsl-band="${k}" style="padding:4px 7px;"><span style="width:8px;height:8px;border-radius:50%;background:${col};"></span>${k}</button>`).join('')}
          </div>
          <div class="slider-row"><div class="slider-head"><span>Hue</span><span class="slider-val" id="val-hsl-h">${band.h}°</span></div><input type="range" id="inp-hsl-h" min="-60" max="60" value="${band.h}"></div>
          <div class="slider-row"><div class="slider-head"><span>Saturation</span><span class="slider-val" id="val-hsl-s">${band.s}</span></div><input type="range" id="inp-hsl-s" min="-100" max="100" value="${band.s}"></div>
          <div class="slider-row"><div class="slider-head"><span>Luminance</span><span class="slider-val" id="val-hsl-l">${band.l}</span></div><input type="range" id="inp-hsl-l" min="-100" max="100" value="${band.l}"></div>
        </div>
        <div class="control-group">
          <div class="control-group-title">Professional Color Grading</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            ${Object.entries(E.GRADING_PRESETS).map(([k,p]) => `<button class="btn btn-sm ${adj.grading.preset===k?'btn-primary':''}" data-grade-preset="${k}">${p.label}</button>`).join('')}
          </div>
          <div class="slider-row"><div class="slider-head"><span>Shadows Tint Strength</span><span class="slider-val" id="val-gr-sh">${adj.grading.shadowAmt}</span></div><input type="range" id="inp-gr-sh" min="0" max="100" value="${adj.grading.shadowAmt}"></div>
          <div class="slider-row"><div class="slider-head"><span>Midtones Tint Strength</span><span class="slider-val" id="val-gr-md">${adj.grading.midAmt}</span></div><input type="range" id="inp-gr-md" min="0" max="100" value="${adj.grading.midAmt}"></div>
          <div class="slider-row"><div class="slider-head"><span>Highlights Tint Strength</span><span class="slider-val" id="val-gr-hi">${adj.grading.highAmt}</span></div><input type="range" id="inp-gr-hi" min="0" max="100" value="${adj.grading.highAmt}"></div>
        </div>
        <div class="control-group">
          <div class="control-group-title"><span>3D .CUBE Cinema LUT</span><span class="badge badge-pro">${adj.lut ? escapeHtml(adj.lut.name) : 'None'}</span></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-sm btn-primary" id="btn-import-lut">Import .cube LUT</button>
            <button class="btn btn-sm" id="btn-clear-lut" ${!adj.lut?'disabled':''}>Clear LUT</button>
            <input type="file" id="inp-lut-file" accept=".cube" style="display:none;">
          </div>
          <div class="slider-row"><div class="slider-head"><span>LUT Intensity</span><span class="slider-val" id="val-lut-str">${adj.lutStrength ?? 100}%</span></div><input type="range" id="inp-lut-str" min="0" max="100" value="${adj.lutStrength ?? 100}"></div>
        </div>`;

      initCurvesWidget();
      body.querySelectorAll('[data-curve-ch]').forEach(b => b.addEventListener('click', () => { state.activeCurveChannel = b.getAttribute('data-curve-ch'); renderInspectorBody(); }));
      document.getElementById('btn-reset-curve')?.addEventListener('click', () => {
        const ch = state.activeCurveChannel;
        state.doc.adjustments.curves[ch] = ch === 'rgb' ? [[0,0],[64,64],[128,128],[192,192],[255,255]] : [[0,0],[128,128],[255,255]];
        pushHistory('Reset Curve'); renderInspectorBody(); scheduleRender();
      });
      body.querySelectorAll('input[data-adj]').forEach(inp => {
        inp.addEventListener('input', () => {
          const k = inp.getAttribute('data-adj');
          state.doc.adjustments[k] = Number(inp.value);
          document.getElementById(`val-${k}`).textContent = inp.value + (inp.getAttribute('data-suffix') || '');
          scheduleRender();
        });
        inp.addEventListener('change', () => pushHistory('Adjust Levels'));
      });
      body.querySelectorAll('[data-hsl-band]').forEach(b => b.addEventListener('click', () => { state.activeHslBand = b.getAttribute('data-hsl-band'); renderInspectorBody(); }));
      ['h','s','l'].forEach(axis => {
        const el = document.getElementById(`inp-hsl-${axis}`);
        el?.addEventListener('input', () => {
          state.doc.adjustments.hsl[state.activeHslBand][axis] = Number(el.value);
          document.getElementById(`val-hsl-${axis}`).textContent = el.value + (axis==='h'?'°':'');
          scheduleRender();
        });
        el?.addEventListener('change', () => pushHistory('HSL Mix'));
      });
      body.querySelectorAll('[data-grade-preset]').forEach(b => b.addEventListener('click', () => {
        const key = b.getAttribute('data-grade-preset');
        state.doc.adjustments.grading = { ...E.GRADING_PRESETS[key].apply(), preset: key };
        pushHistory(`Color Grade: ${E.GRADING_PRESETS[key].label}`);
        renderInspectorBody();
        scheduleRender();
      }));
      [['sh','shadowAmt'],['md','midAmt'],['hi','highAmt']].forEach(([sid, key]) => {
        const el = document.getElementById(`inp-gr-${sid}`);
        el?.addEventListener('input', () => {
          state.doc.adjustments.grading[key] = Number(el.value);
          document.getElementById(`val-gr-${sid}`).textContent = el.value;
          scheduleRender();
        });
        el?.addEventListener('change', () => pushHistory('Color Grading'));
      });
      document.getElementById('btn-import-lut')?.addEventListener('click', () => document.getElementById('inp-lut-file').click());
      document.getElementById('inp-lut-file')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        try {
          const lut = P.parseCubeLut(await f.text(), f.name.replace(/\.cube$/i, ''));
          state.doc.adjustments.lut = lut;
          state.doc.adjustments.lutStrength = 100;
          pushHistory(`3D LUT: ${lut.name}`); renderInspectorBody(); scheduleRender();
          toast(`Loaded 3D .CUBE LUT "${lut.name}" (${lut.size}³)`, 'success');
        } catch (err) { toast(err.message, 'error'); }
      });
      document.getElementById('btn-clear-lut')?.addEventListener('click', () => {
        state.doc.adjustments.lut = null; pushHistory('Clear LUT'); renderInspectorBody(); scheduleRender();
      });
      document.getElementById('inp-lut-str')?.addEventListener('input', e => {
        state.doc.adjustments.lutStrength = Number(e.target.value);
        document.getElementById('val-lut-str').textContent = `${e.target.value}%`;
        scheduleRender();
      });
    } else if (state.inspectorTab === 'tool') {
      renderToolInspector(body);
    } else if (state.inspectorTab === 'layers') {
      renderLayersPanel(body);
    }
  }

  function initCurvesWidget() {
    const c = document.getElementById('curves-canvas');
    if (!c || !state.doc) return;
    const ch = state.activeCurveChannel;
    const pts = state.doc.adjustments.curves[ch];
    const draw = () => {
      const ctx = c.getContext('2d');
      const W = c.width, H = c.height;
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = '#1e2538'; ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath(); ctx.moveTo((W/4)*i, 0); ctx.lineTo((W/4)*i, H); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, (H/4)*i); ctx.lineTo(W, (H/4)*i); ctx.stroke();
      }
      const lut = E.buildCurveLUT(pts);
      ctx.strokeStyle = ch === 'r' ? '#ef4444' : (ch === 'g' ? '#10b981' : (ch === 'b' ? '#6366f1' : '#e2e8f0'));
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x < 256; x++) {
        const px = (x / 255) * W, py = H - (lut[x] / 255) * H;
        if (x === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      pts.forEach(([x, y]) => {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc((x/255)*W, H - (y/255)*H, 5, 0, Math.PI * 2); ctx.fill();
      });
    };
    draw();
    let dragIdx = -1;
    c.onpointerdown = (e) => {
      const r = c.getBoundingClientRect();
      const mx = ((e.clientX - r.left) / r.width) * 255;
      const my = (1 - (e.clientY - r.top) / r.height) * 255;
      dragIdx = pts.findIndex(([x, y]) => Math.hypot(x - mx, y - my) < 24);
      if (dragIdx >= 0) c.setPointerCapture(e.pointerId);
    };
    c.onpointermove = (e) => {
      if (dragIdx < 0) return;
      const r = c.getBoundingClientRect();
      const my = Math.max(0, Math.min(255, Math.round((1 - (e.clientY - r.top) / r.height) * 255)));
      pts[dragIdx][1] = my;
      draw();
      scheduleRender();
    };
    c.onpointerup = () => { if (dragIdx >= 0) { dragIdx = -1; pushHistory('Edit Curve'); } };
  }

  function renderToolInspector(body) {
    const sel = getSelectedLayer();
    if (state.activeTool === 'crop') {
      body.innerHTML = `
        <div class="control-group">
          <div class="control-group-title">Crop &amp; Aspect Presets</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <button class="btn btn-sm" data-crop-r="0">Free</button>
            <button class="btn btn-sm" data-crop-r="1">1:1</button>
            <button class="btn btn-sm" data-crop-r="1.333">4:3</button>
            <button class="btn btn-sm" data-crop-r="1.777">16:9</button>
            <button class="btn btn-sm" data-crop-r="0.8">4:5</button>
            <button class="btn btn-sm" data-crop-r="0.5625">9:16</button>
          </div>
          <p class="section-sub">Drag on the canvas to adjust crop area, then apply.</p>
          <button class="btn btn-primary" id="btn-apply-crop">${I('check',14)} Apply Crop</button>
        </div>
        <div class="control-group">
          <div class="control-group-title">Rotate, Flip &amp; Resize</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-sm" id="btn-rot-ccw">-90°</button>
            <button class="btn btn-sm" id="btn-rot-cw">${I('rotateCw',13)} +90°</button>
            <button class="btn btn-sm" id="btn-flip-h">${I('flipH',13)} Flip H</button>
            <button class="btn btn-sm" id="btn-flip-v">Flip V</button>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px;">
            <input type="number" id="inp-res-w" value="${state.doc.width}" placeholder="Width">
            <input type="number" id="inp-res-h" value="${state.doc.height}" placeholder="Height">
          </div>
          <button class="btn btn-sm" id="btn-apply-resize">Resize Canvas</button>
        </div>`;
      body.querySelectorAll('[data-crop-r]').forEach(b => b.addEventListener('click', () => setCropAspect(Number(b.getAttribute('data-crop-r')))));
      document.getElementById('btn-apply-crop')?.addEventListener('click', applyCrop);
      document.getElementById('btn-rot-ccw')?.addEventListener('click', () => rotateDocument90(-1));
      document.getElementById('btn-rot-cw')?.addEventListener('click', () => rotateDocument90(1));
      document.getElementById('btn-flip-h')?.addEventListener('click', () => flipDocument('h'));
      document.getElementById('btn-flip-v')?.addEventListener('click', () => flipDocument('v'));
      document.getElementById('btn-apply-resize')?.addEventListener('click', () => {
        resizeDocument(Number(document.getElementById('inp-res-w').value), Number(document.getElementById('inp-res-h').value));
      });
    } else if (state.activeTool === 'liquify') {
      body.innerHTML = `
        <div class="control-group">
          <div class="control-group-title">Liquify &amp; Warp Mesh Brush</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            ${['push','bloat','pinch','swirl'].map(m => `<button class="btn btn-sm ${state.liquify.mode===m?'btn-primary':''}" data-liq-m="${m}">${m.toUpperCase()}</button>`).join('')}
          </div>
          <div class="slider-row"><div class="slider-head"><span>Brush Radius</span><span class="slider-val" id="val-liq-s">${state.liquify.size}px</span></div><input type="range" id="inp-liq-s" min="15" max="150" value="${state.liquify.size}"></div>
          <div class="slider-row"><div class="slider-head"><span>Warp Strength</span><span class="slider-val" id="val-liq-str">${state.liquify.strength}%</span></div><input type="range" id="inp-liq-str" min="10" max="100" value="${state.liquify.strength}"></div>
          <p class="section-sub">Drag directly on the image layer to push, bloat, pinch, or swirl pixels smoothly.</p>
        </div>`;
      body.querySelectorAll('[data-liq-m]').forEach(b => b.addEventListener('click', () => { state.liquify.mode = b.getAttribute('data-liq-m'); renderInspectorBody(); }));
      document.getElementById('inp-liq-s')?.addEventListener('input', e => { state.liquify.size = Number(e.target.value); document.getElementById('val-liq-s').textContent = `${e.target.value}px`; });
      document.getElementById('inp-liq-str')?.addEventListener('input', e => { state.liquify.strength = Number(e.target.value); document.getElementById('val-liq-str').textContent = `${e.target.value}%`; });
    } else if (['brush','eraser','stamp','heal'].includes(state.activeTool)) {
      body.innerHTML = `
        <div class="control-group">
          <div class="control-group-title">${state.activeTool.toUpperCase()} Settings</div>
          <div class="slider-row"><div class="slider-head"><span>Brush Size</span><span class="slider-val" id="val-bsize">${state.brush.size}px</span></div><input type="range" id="inp-bsize" min="2" max="160" value="${state.brush.size}"></div>
          <div class="slider-row"><div class="slider-head"><span>Opacity</span><span class="slider-val" id="val-bop">${state.brush.opacity}%</span></div><input type="range" id="inp-bop" min="5" max="100" value="${state.brush.opacity}"></div>
          ${state.activeTool === 'brush' ? `<div style="display:flex;align-items:center;justify-content:space-between;"><span>Brush Color</span><input type="color" id="inp-bcol" value="${state.brush.color}"></div>` : ''}
          ${(state.activeTool === 'stamp' || state.activeTool === 'heal') ? `<p class="section-sub">Click once (or Alt+Click) on the canvas to set the source sample point, then drag to clone or heal.</p><button class="btn btn-sm" id="btn-clear-clone">Reset Sample Point</button>` : ''}
          <label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;">
            <input type="checkbox" id="chk-paint-mask" ${state.brush.targetMask?'checked':''}> Paint onto active Layer Mask (White reveals, Eraser hides)
          </label>
        </div>`;
      document.getElementById('inp-bsize')?.addEventListener('input', e => { state.brush.size = Number(e.target.value); document.getElementById('val-bsize').textContent = `${state.brush.size}px`; });
      document.getElementById('inp-bop')?.addEventListener('input', e => { state.brush.opacity = Number(e.target.value); document.getElementById('val-bop').textContent = `${state.brush.opacity}%`; });
      document.getElementById('inp-bcol')?.addEventListener('input', e => { state.brush.color = e.target.value; });
      document.getElementById('chk-paint-mask')?.addEventListener('change', e => {
        state.brush.targetMask = e.target.checked;
        if (state.brush.targetMask && sel) L.ensureMaskCanvas(sel, state.doc.width, state.doc.height);
      });
      document.getElementById('btn-clear-clone')?.addEventListener('click', () => { state.cloneSource = null; scheduleRender(); });
    } else if (state.activeTool === 'text' || (sel && sel.type === 'text')) {
      const t = (sel && sel.type === 'text') ? sel : null;
      body.innerHTML = `
        <div class="control-group">
          <div class="control-group-title">Text &amp; Typography Studio</div>
          <button class="btn btn-primary" id="btn-add-text">${I('plus',14)} Add New Text Layer</button>
          ${t ? `
            <textarea id="txt-content" rows="2">${escapeHtml(t.text)}</textarea>
            <select id="txt-font">
              ${[...P.getBrandKit().customFonts, 'Inter','Georgia','Impact','Trebuchet MS','Courier New','Brush Script MT','Verdana'].map(f => `<option value="${f}" ${t.fontFamily===f?'selected':''}>${f}</option>`).join('')}
            </select>
            <div class="slider-row"><div class="slider-head"><span>Font Size</span><span class="slider-val" id="val-tsize">${t.fontSize}px</span></div><input type="range" id="inp-tsize" min="14" max="220" value="${t.fontSize}"></div>
            <div style="display:flex;gap:5px;">
              <button class="btn btn-sm ${t.bold?'btn-primary':''}" id="btn-tbold">B</button>
              <button class="btn btn-sm ${t.italic?'btn-primary':''}" id="btn-titalic">I</button>
              <button class="btn btn-sm ${t.align==='left'?'btn-primary':''}" data-talign="left">Left</button>
              <button class="btn btn-sm ${t.align==='center'?'btn-primary':''}" data-talign="center">Center</button>
              <button class="btn btn-sm ${t.align==='right'?'btn-primary':''}" data-talign="right">Right</button>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;"><span>Text Color</span><input type="color" id="inp-tcol" value="${t.color}"></div>
            <div style="display:flex;align-items:center;justify-content:space-between;"><span>Outline Color</span><input type="color" id="inp-tocol" value="${t.outlineColor}"></div>
            <div class="slider-row"><div class="slider-head"><span>Outline Width</span><span class="slider-val" id="val-tow">${t.outlineWidth}px</span></div><input type="range" id="inp-tow" min="0" max="20" value="${t.outlineWidth}"></div>
            <div class="slider-row"><div class="slider-head"><span>Shadow Blur</span><span class="slider-val" id="val-tsh">${t.shadowBlur}px</span></div><input type="range" id="inp-tsh" min="0" max="40" value="${t.shadowBlur}"></div>
            <div class="slider-row"><div class="slider-head"><span>Letter Spacing</span><span class="slider-val" id="val-tls">${t.letterSpacing}px</span></div><input type="range" id="inp-tls" min="-4" max="30" value="${t.letterSpacing}"></div>
            <div class="slider-row"><div class="slider-head"><span>Line Spacing</span><span class="slider-val" id="val-tlh">${t.lineSpacing}</span></div><input type="range" id="inp-tlh" min="0.8" max="2.4" step="0.05" value="${t.lineSpacing}"></div>
            <div class="slider-row"><div class="slider-head"><span>Curved Text Arc</span><span class="slider-val" id="val-tcurve">${t.curve}°</span></div><input type="range" id="inp-tcurve" min="-180" max="180" value="${t.curve}"></div>
            <div class="slider-row"><div class="slider-head"><span>Rotation</span><span class="slider-val" id="val-trot">${t.rotation}°</span></div><input type="range" id="inp-trot" min="-180" max="180" value="${t.rotation}"></div>
          ` : '<p class="section-sub">Click "Add New Text Layer" or select an existing text layer to customize typography, outlines, shadows, and curved arcs.</p>'}
        </div>`;
      document.getElementById('btn-add-text')?.addEventListener('click', () => {
        const nl = L.createTextLayer({ text: 'MAHA STUDIO' }, state.doc.width, state.doc.height);
        state.doc.layers.push(nl);
        state.selectedLayerId = nl.id;
        pushHistory('Add Text');
        renderInspectorBody();
        scheduleRender();
      });
      if (t) {
        const bind = (id, key, num = true, suf = '') => {
          const el = document.getElementById(id);
          el?.addEventListener('input', () => {
            t[key] = num ? Number(el.value) : el.value;
            if (key === 'text') t.name = t.text.slice(0, 22) || 'Text';
            const vEl = document.getElementById(id.replace('inp-', 'val-'));
            if (vEl) vEl.textContent = el.value + suf;
            scheduleRender();
          });
          el?.addEventListener('change', () => pushHistory('Edit Text'));
        };
        bind('txt-content', 'text', false);
        bind('txt-font', 'fontFamily', false);
        bind('inp-tsize', 'fontSize', true, 'px');
        bind('inp-tcol', 'color', false);
        bind('inp-tocol', 'outlineColor', false);
        bind('inp-tow', 'outlineWidth', true, 'px');
        bind('inp-tsh', 'shadowBlur', true, 'px');
        bind('inp-tls', 'letterSpacing', true, 'px');
        bind('inp-tlh', 'lineSpacing', true, '');
        bind('inp-tcurve', 'curve', true, '°');
        bind('inp-trot', 'rotation', true, '°');
        document.getElementById('btn-tbold')?.addEventListener('click', () => { t.bold = !t.bold; pushHistory('Text Bold'); renderInspectorBody(); scheduleRender(); });
        document.getElementById('btn-titalic')?.addEventListener('click', () => { t.italic = !t.italic; pushHistory('Text Italic'); renderInspectorBody(); scheduleRender(); });
        body.querySelectorAll('[data-talign]').forEach(b => b.addEventListener('click', () => { t.align = b.getAttribute('data-talign'); pushHistory('Text Align'); renderInspectorBody(); scheduleRender(); }));
      }
    } else if (state.activeTool === 'shape') {
      body.innerHTML = `
        <div class="control-group">
          <div class="control-group-title">Add Vector Shape</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            ${['rect','roundRect','circle','triangle','star','line'].map(sh => `<button class="btn btn-sm" data-add-shape="${sh}">${sh}</button>`).join('')}
          </div>
          ${sel && sel.type === 'shape' ? `
            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;"><span>Fill Color</span><input type="color" id="inp-sh-fill" value="${sel.fill === 'transparent' ? '#6366f1' : sel.fill}"></div>
            <div style="display:flex;align-items:center;justify-content:space-between;"><span>Stroke Color</span><input type="color" id="inp-sh-stroke" value="${sel.stroke}"></div>
            <div class="slider-row"><div class="slider-head"><span>Stroke Width</span><span class="slider-val" id="val-sh-sw">${sel.strokeWidth}px</span></div><input type="range" id="inp-sh-sw" min="0" max="24" value="${sel.strokeWidth}"></div>
            <div class="slider-row"><div class="slider-head"><span>Rotation</span><span class="slider-val" id="val-sh-rot">${sel.rotation}°</span></div><input type="range" id="inp-sh-rot" min="-180" max="180" value="${sel.rotation}"></div>
          ` : ''}
        </div>`;
      body.querySelectorAll('[data-add-shape]').forEach(b => b.addEventListener('click', () => {
        const nl = L.createShapeLayer({ shape: b.getAttribute('data-add-shape') }, state.doc.width, state.doc.height);
        state.doc.layers.push(nl); state.selectedLayerId = nl.id;
        pushHistory('Add Shape'); renderInspectorBody(); scheduleRender();
      }));
      if (sel && sel.type === 'shape') {
        document.getElementById('inp-sh-fill')?.addEventListener('input', e => { sel.fill = e.target.value; scheduleRender(); });
        document.getElementById('inp-sh-stroke')?.addEventListener('input', e => { sel.stroke = e.target.value; scheduleRender(); });
        document.getElementById('inp-sh-sw')?.addEventListener('input', e => { sel.strokeWidth = Number(e.target.value); document.getElementById('val-sh-sw').textContent = `${sel.strokeWidth}px`; scheduleRender(); });
        document.getElementById('inp-sh-rot')?.addEventListener('input', e => { sel.rotation = Number(e.target.value); document.getElementById('val-sh-rot').textContent = `${sel.rotation}°`; scheduleRender(); });
      }
    } else if (state.activeTool === 'sticker') {
      body.innerHTML = `
        <div class="control-group">
          <div class="control-group-title">Graphics &amp; Vector Stickers</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            ${L.STICKERS.map(st => `<button class="btn btn-sm" data-add-sticker="${st.id}">${st.label}</button>`).join('')}
          </div>
        </div>`;
      body.querySelectorAll('[data-add-sticker]').forEach(b => b.addEventListener('click', () => {
        const nl = L.createStickerLayer(b.getAttribute('data-add-sticker'), state.doc.width, state.doc.height);
        state.doc.layers.push(nl); state.selectedLayerId = nl.id;
        pushHistory('Add Sticker'); scheduleRender();
      }));
    } else if (state.activeTool === 'frame') {
      body.innerHTML = `
        <div class="control-group">
          <div class="control-group-title">Borders &amp; Frames</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            ${['solid','double','polaroid','gold'].map(st => `<button class="btn btn-sm" data-add-border="${st}">${st.toUpperCase()}</button>`).join('')}
          </div>
        </div>
        <div class="control-group">
          <div class="control-group-title">Watermarks</div>
          <input type="text" id="inp-wm-text" value="MAHA INDUSTRIES">
          <div style="display:flex;gap:6px;">
            <button class="btn btn-sm btn-primary" id="btn-wm-tiled">Add Tiled Watermark</button>
            <button class="btn btn-sm" id="btn-wm-corner">Corner Mark</button>
          </div>
        </div>`;
      body.querySelectorAll('[data-add-border]').forEach(b => b.addEventListener('click', () => {
        const nl = L.createBorderLayer(b.getAttribute('data-add-border'), '#ffffff', 28, state.doc.width, state.doc.height);
        state.doc.layers.push(nl); state.selectedLayerId = nl.id;
        pushHistory('Add Border'); scheduleRender();
      }));
      document.getElementById('btn-wm-tiled')?.addEventListener('click', () => {
        const txt = document.getElementById('inp-wm-text').value || 'MAHA PHOTO STUDIO';
        const nl = L.createWatermarkLayer(txt, 'tiled', 24);
        state.doc.layers.push(nl); state.selectedLayerId = nl.id;
        pushHistory('Add Watermark'); scheduleRender();
      });
      document.getElementById('btn-wm-corner')?.addEventListener('click', () => {
        const txt = document.getElementById('inp-wm-text').value || 'MAHA PHOTO STUDIO';
        const nl = L.createWatermarkLayer(txt, 'corner', 60);
        state.doc.layers.push(nl); state.selectedLayerId = nl.id;
        pushHistory('Add Corner Watermark'); scheduleRender();
      });
    } else if (state.activeTool === 'select' || state.activeTool === 'wand') {
      body.innerHTML = `
        <div class="control-group">
          <div class="control-group-title">Selection Actions</div>
          <p class="section-sub">${state.selection ? `Active selection: ${state.selection.bounds.w}×${state.selection.bounds.h}px` : 'Drag on canvas (Marquee) or click a region (Magic Wand) to select.'}</p>
          <button class="btn btn-primary" id="btn-sel-remove" ${!state.selection?'disabled':''}>${I('sparkles',14)} Remove Selected Object (Inpaint)</button>
          <button class="btn btn-sm" id="btn-sel-crop" ${!state.selection?'disabled':''}>Crop to Selection</button>
          <button class="btn btn-sm" id="btn-sel-clear" ${!state.selection?'disabled':''}>Clear Selection</button>
        </div>`;
      document.getElementById('btn-sel-remove')?.addEventListener('click', () => runAIAction('inpaint'));
      document.getElementById('btn-sel-crop')?.addEventListener('click', () => {
        if (state.selection?.bounds) { state.cropBox = state.selection.bounds; applyCrop(); }
      });
      document.getElementById('btn-sel-clear')?.addEventListener('click', () => { state.selection = null; renderInspectorBody(); scheduleRender(); });
    } else {
      body.innerHTML = `
        <div class="control-group">
          <div class="control-group-title">Move &amp; Layer Transform</div>
          <p class="section-sub">Drag directly on the canvas to reposition the selected layer.</p>
          ${sel && sel.w ? `
            <div class="slider-row"><div class="slider-head"><span>Scale Width</span><span class="slider-val" id="val-lw">${sel.w}px</span></div><input type="range" id="inp-lw" min="40" max="${state.doc.width * 2}" value="${sel.w}"></div>
            <div class="slider-row"><div class="slider-head"><span>Rotation</span><span class="slider-val" id="val-lrot">${sel.rotation || 0}°</span></div><input type="range" id="inp-lrot" min="-180" max="180" value="${sel.rotation || 0}"></div>
            <button class="btn btn-sm" id="btn-lcenter">Center on Canvas</button>
          ` : ''}
        </div>`;
      if (sel && sel.w) {
        const aspect = sel.h / sel.w;
        document.getElementById('inp-lw')?.addEventListener('input', e => {
          sel.w = Number(e.target.value); sel.h = Math.round(sel.w * aspect);
          document.getElementById('val-lw').textContent = `${sel.w}px`; scheduleRender();
        });
        document.getElementById('inp-lrot')?.addEventListener('input', e => {
          sel.rotation = Number(e.target.value);
          document.getElementById('val-lrot').textContent = `${sel.rotation}°`; scheduleRender();
        });
        document.getElementById('btn-lcenter')?.addEventListener('click', () => {
          sel.x = Math.round(state.doc.width / 2); sel.y = Math.round(state.doc.height / 2);
          pushHistory('Center Layer'); scheduleRender();
        });
      }
    }
  }

  function renderLayersPanel(container) {
    const body = container || document.getElementById('inspector-body');
    if (!body || !state.doc || state.inspectorTab !== 'layers') return;
    const sel = getSelectedLayer();
    body.innerHTML = `
      <div style="display:flex;gap:5px;flex-wrap:wrap;">
        <button class="btn btn-sm btn-primary" id="btn-lyr-add-paint">${I('plus',13)} Paint</button>
        <button class="btn btn-sm" id="btn-lyr-add-text">${I('text',13)} Text</button>
        <button class="btn btn-sm" id="btn-lyr-add-img">${I('image',13)} Image</button>
        <input type="file" id="inp-lyr-img-file" accept="image/*" style="display:none;">
      </div>
      ${sel ? `
        <div class="control-group">
          <div class="control-group-title">Active Layer: ${escapeHtml(sel.name)}</div>
          <div class="slider-row"><div class="slider-head"><span>Opacity</span><span class="slider-val" id="val-lop">${sel.opacity}%</span></div><input type="range" id="inp-lop" min="0" max="100" value="${sel.opacity}"></div>
          <select id="sel-lblend">
            ${L.BLEND_MODES.map(m => `<option value="${m.value}" ${sel.blendMode===m.value?'selected':''}>Blend: ${m.label}</option>`).join('')}
          </select>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <button class="btn btn-sm" id="btn-lyr-up">${I('arrowUp',13)}</button>
            <button class="btn btn-sm" id="btn-lyr-down">${I('arrowDown',13)}</button>
            <button class="btn btn-sm" id="btn-lyr-dup">${I('copy',13)} Dup</button>
            <button class="btn btn-sm" id="btn-lyr-mask">${I('mask',13)} ${sel.maskEnabled?'Mask On':'Add Mask'}</button>
            <button class="btn btn-sm btn-danger" id="btn-lyr-del">${I('trash',13)}</button>
          </div>
        </div>` : ''}
      <div style="display:flex;flex-direction:column;gap:6px;">
        ${[...state.doc.layers].reverse().map(l => `
          <div class="layer-item ${l.id === state.selectedLayerId ? 'active' : ''}" data-layer-id="${l.id}">
            <div class="layer-thumb">${I(l.type==='text'?'text':(l.type==='shape'?'shapes':(l.type==='paint'?'brush':'image')), 16)}</div>
            <div class="layer-info">
              <div class="layer-name">${escapeHtml(l.name)}</div>
              <div class="layer-sub">${l.type} • ${l.opacity}% ${l.maskEnabled ? '• Masked' : ''}</div>
            </div>
            <button class="btn btn-ghost btn-icon" data-toggle-vis="${l.id}" title="Toggle Visibility">${I(l.visible ? 'eye' : 'eyeOff', 14)}</button>
            <button class="btn btn-ghost btn-icon" data-toggle-lock="${l.id}" title="Toggle Lock">${I(l.locked ? 'lock' : 'unlock', 14)}</button>
          </div>`).join('')}
      </div>`;

    document.getElementById('btn-lyr-add-paint')?.addEventListener('click', () => {
      const nl = L.createPaintLayer(`Paint ${state.doc.layers.length + 1}`, state.doc.width, state.doc.height);
      state.doc.layers.push(nl); state.selectedLayerId = nl.id; pushHistory('Add Paint Layer'); renderLayersPanel(); scheduleRender();
    });
    document.getElementById('btn-lyr-add-text')?.addEventListener('click', () => {
      const nl = L.createTextLayer({ text: 'NEW HEADLINE' }, state.doc.width, state.doc.height);
      state.doc.layers.push(nl); state.selectedLayerId = nl.id; pushHistory('Add Text Layer'); setTool('text'); scheduleRender();
    });
    document.getElementById('btn-lyr-add-img')?.addEventListener('click', () => document.getElementById('inp-lyr-img-file').click());
    document.getElementById('inp-lyr-img-file')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const url = URL.createObjectURL(f);
      const img = await loadImageFromUrl(url);
      URL.revokeObjectURL(url);
      const nl = L.createImageLayer(f.name, imageToCanvas(img, 1800), state.doc.width, state.doc.height);
      state.doc.layers.push(nl); state.selectedLayerId = nl.id; pushHistory('Add Image Layer'); renderLayersPanel(); scheduleRender();
    });

    if (sel) {
      document.getElementById('inp-lop')?.addEventListener('input', e => { sel.opacity = Number(e.target.value); document.getElementById('val-lop').textContent = `${sel.opacity}%`; scheduleRender(); });
      document.getElementById('inp-lop')?.addEventListener('change', () => pushHistory('Layer Opacity'));
      document.getElementById('sel-lblend')?.addEventListener('change', e => { sel.blendMode = e.target.value; pushHistory('Blend Mode'); scheduleRender(); });
      document.getElementById('btn-lyr-up')?.addEventListener('click', () => {
        const idx = state.doc.layers.findIndex(x => x.id === sel.id);
        if (idx < state.doc.layers.length - 1) {
          [state.doc.layers[idx], state.doc.layers[idx+1]] = [state.doc.layers[idx+1], state.doc.layers[idx]];
          pushHistory('Reorder Layer'); renderLayersPanel(); scheduleRender();
        }
      });
      document.getElementById('btn-lyr-down')?.addEventListener('click', () => {
        const idx = state.doc.layers.findIndex(x => x.id === sel.id);
        if (idx > 0) {
          [state.doc.layers[idx], state.doc.layers[idx-1]] = [state.doc.layers[idx-1], state.doc.layers[idx]];
          pushHistory('Reorder Layer'); renderLayersPanel(); scheduleRender();
        }
      });
      document.getElementById('btn-lyr-dup')?.addEventListener('click', () => {
        const copy = { ...sel, id: L.uid(sel.type), name: `${sel.name} Copy`, x: (sel.x || 0) + 20, y: (sel.y || 0) + 20 };
        if (sel.sourceCanvas) copy.sourceCanvas = L.cloneCanvas(sel.sourceCanvas);
        if (sel.originalCanvas) copy.originalCanvas = L.cloneCanvas(sel.originalCanvas);
        if (sel.maskCanvas) copy.maskCanvas = L.cloneCanvas(sel.maskCanvas);
        state.doc.layers.push(copy); state.selectedLayerId = copy.id;
        pushHistory('Duplicate Layer'); renderLayersPanel(); scheduleRender();
      });
      document.getElementById('btn-lyr-mask')?.addEventListener('click', () => {
        if (!sel.sourceCanvas) return toast('Masks apply to Image and Paint layers.', 'error');
        if (sel.maskEnabled) sel.maskEnabled = false;
        else { L.ensureMaskCanvas(sel, state.doc.width, state.doc.height); state.brush.targetMask = true; toast('Layer mask enabled. Use Eraser/Brush with Mask toggle to hide/reveal.'); }
        pushHistory('Toggle Mask'); renderLayersPanel(); scheduleRender();
      });
      document.getElementById('btn-lyr-del')?.addEventListener('click', () => {
        if (state.doc.layers.length <= 1) return toast('Cannot delete the only layer.', 'error');
        state.doc.layers = state.doc.layers.filter(x => x.id !== sel.id);
        state.selectedLayerId = state.doc.layers[state.doc.layers.length - 1].id;
        pushHistory('Delete Layer'); renderLayersPanel(); scheduleRender();
      });
    }

    body.querySelectorAll('.layer-item').forEach(row => row.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      state.selectedLayerId = row.getAttribute('data-layer-id');
      renderLayersPanel();
    }));
    body.querySelectorAll('[data-toggle-vis]').forEach(b => b.addEventListener('click', () => {
      const l = state.doc.layers.find(x => x.id === b.getAttribute('data-toggle-vis'));
      if (l) { l.visible = !l.visible; pushHistory('Layer Visibility'); renderLayersPanel(); scheduleRender(); }
    }));
    body.querySelectorAll('[data-toggle-lock]').forEach(b => b.addEventListener('click', () => {
      const l = state.doc.layers.find(x => x.id === b.getAttribute('data-toggle-lock'));
      if (l) { l.locked = !l.locked; renderLayersPanel(); }
    }));
  }

  /* ---------- SCREEN 5: AI EDITING STUDIO ---------- */
  function renderAIStudio() {
    const el = document.getElementById('ai-studio-content');
    if (!el) return;
    const cfg = A.getApiConfig();
    const hasCloudBg = Boolean(cfg.removeBgKey);
    const hasCloudGen = Boolean(cfg.stabilityKey || cfg.customEndpoint);

    const cards = [
      { id: 'removebg', title: 'Automatic Background Removal', badge: hasCloudBg ? 'Remove.bg Connected' : 'On-Device Engine', badgeClass: 'badge-local', desc: 'Border-seeded foreground segmentation with edge feathering & spill decontamination (or Remove.bg cloud API when configured).' },
      { id: 'bgreplace', title: 'Background Replacement', badge: 'On-Device Engine', badgeClass: 'badge-local', desc: 'Cut out the subject and jump straight into Background Studio with shadows & scaling.' },
      { id: 'inpaint', title: 'Object Removal (Inpaint)', badge: 'On-Device Engine', badgeClass: 'badge-local', desc: 'Removes selected regions using inward boundary-diffusion fill. Highlight region with Select or Magic Wand first.' },
      { id: 'selectobj', title: 'Smart Object Selection', badge: 'On-Device Engine', badgeClass: 'badge-local', desc: 'Activates Magic Wand intelligent region selection directly on the editor canvas.' },
      { id: 'enhance', title: 'AI Image Enhancement', badge: 'On-Device Engine', badgeClass: 'badge-local', desc: 'Percentile auto-levels, adaptive midtone clarity, vibrance and crisp micro-sharpening.' },
      { id: 'upscale', title: 'AI Upscaling (2x HD)', badge: 'On-Device Engine', badgeClass: 'badge-local', desc: '2x high-quality bicubic upscaling paired with unsharp edge detail recovery (up to 4096px).' },
      { id: 'skin', title: 'Face Retouching & Skin Smooth', badge: 'On-Device Engine', badgeClass: 'badge-local', desc: 'Edge-preserving bilateral surface smoothing targeted at skin-tone chroma while keeping eyes sharp.' },
      { id: 'portrait', title: 'Portrait Enhancement', badge: 'On-Device Engine', badgeClass: 'badge-local', desc: 'One-click studio portrait finish combining skin smoothing, warm balance, clarity and subtle vignette.' },
      { id: 'restore', title: 'Image Restoration', badge: 'On-Device Engine', badgeClass: 'badge-local', desc: 'Despeckle noise reduction combined with faded-contrast dynamic range restoration.' },
      { id: 'shadow', title: 'AI Shadow Generation', badge: 'On-Device Engine', badgeClass: 'badge-local', desc: 'Projects realistic silhouette-matched contact & drop shadows beneath cutout subjects.' },
      { id: 'lighting', title: 'AI Lighting Adjustment', badge: 'On-Device Engine', badgeClass: 'badge-local', desc: 'Adds directional virtual studio key-light illumination with controllable warmth and falloff.' },
      { id: 'bokeh', title: 'DSLR Studio Bokeh Blur', badge: 'On-Device Engine', badgeClass: 'badge-local', desc: 'Separates subject from backdrop and applies optical DSLR background bokeh blur while keeping the subject crisp.' },
      { id: 'expand', title: 'Image Expansion (Outpaint)', badge: 'On-Device + API', badgeClass: 'badge-local', desc: 'Expands canvas dimensions with smoothly blended edge-extended studio backdrop fill.' }
    ];

    el.innerHTML = `
      <div class="control-group" style="margin-bottom:18px;">
        <div class="control-group-title"><span>Cutout Edge Refinement Parameters</span><button class="btn btn-sm" id="ai-open-editor">Return to Canvas</button></div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;">
          <div class="slider-row"><div class="slider-head"><span>Color Tolerance</span><span class="slider-val" id="ai-tol-v">38</span></div><input type="range" id="ai-bg-tol" min="10" max="90" value="38"></div>
          <div class="slider-row"><div class="slider-head"><span>Edge Feather</span><span class="slider-val" id="ai-fea-v">2</span></div><input type="range" id="ai-bg-feather" min="0" max="5" value="2"></div>
          <div class="slider-row"><div class="slider-head"><span>Edge Contract</span><span class="slider-val" id="ai-con-v">0</span></div><input type="range" id="ai-bg-contract" min="-3" max="3" value="0"></div>
        </div>
      </div>

      <div class="grid-cards" style="margin-bottom:24px;">
        ${cards.map(c => `
          <div class="studio-card" data-ai-run="${c.id}">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <div class="studio-card-icon">${I('sparkles',18)}</div>
              <span class="badge ${c.badgeClass}">${c.badge}</span>
            </div>
            <h3>${c.title}</h3>
            <p>${c.desc}</p>
          </div>`).join('')}
      </div>

      <div class="control-group">
        <div class="control-group-title">
          <span>AI Image Generation (Cloud API Module)</span>
          <span class="badge ${hasCloudGen ? 'badge-local' : 'badge-api'}">${hasCloudGen ? 'API Configured' : 'API Key Required'}</span>
        </div>
        <p class="section-sub">Generative text-to-image requires a real external diffusion API (Stability AI or Custom REST endpoint). MAHA PHOTO STUDIO never displays fake AI results.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input type="text" id="inp-ai-gen-prompt" style="flex:1;min-width:220px;" placeholder="Describe the studio image or backdrop to generate...">
          <button class="btn btn-primary" id="btn-ai-gen-run">${I('sparkles',14)} Generate via API</button>
          <button class="btn" id="btn-ai-gen-cfg">${I('settings',14)} Configure API</button>
        </div>
      </div>`;

    document.getElementById('ai-bg-tol')?.addEventListener('input', e => document.getElementById('ai-tol-v').textContent = e.target.value);
    document.getElementById('ai-bg-feather')?.addEventListener('input', e => document.getElementById('ai-fea-v').textContent = e.target.value);
    document.getElementById('ai-bg-contract')?.addEventListener('input', e => document.getElementById('ai-con-v').textContent = e.target.value);
    document.getElementById('ai-open-editor')?.addEventListener('click', () => navigate('editor'));
    document.getElementById('btn-ai-gen-cfg')?.addEventListener('click', () => navigate('settings'));
    document.getElementById('btn-ai-gen-run')?.addEventListener('click', async () => {
      const prompt = document.getElementById('inp-ai-gen-prompt').value.trim();
      if (!prompt) return toast('Enter a prompt first.', 'error');
      const res = await A.generateImageCloud(prompt, '1:1');
      if (!res.ok) {
        toast(res.message, 'error');
        if (res.requiresApi) navigate('settings');
      } else {
        openImageAsDocument(res.canvas, `AI: ${prompt.slice(0, 24)}`);
      }
    });

    el.querySelectorAll('[data-ai-run]').forEach(card => card.addEventListener('click', async () => {
      const id = card.getAttribute('data-ai-run');
      if (!state.doc) await openSampleAsset('productHeadphones', 'Studio Headphones', 'ai');
      if (id === 'bgreplace') { await runAIAction('removebg'); navigate('backgrounds'); return; }
      if (id === 'selectobj') { navigate('editor'); setTool('wand'); toast('Magic Wand active: click any object on canvas to select it.'); return; }
      await runAIAction(id);
      navigate('editor');
    }));
  }

  /* ---------- SCREEN 6: BACKGROUND STUDIO ---------- */
  function renderBackgroundStudio() {
    const el = document.getElementById('bg-studio-content');
    if (!el) return;
    const cats = ['All','Gradient','Photography','Product','Nature','Office','Luxury','3D'];
    const filtered = state.bgCategory === 'All' ? T.STUDIO_BACKGROUNDS : T.STUDIO_BACKGROUNDS.filter(b => b.category === state.bgCategory);
    const imgL = getPrimaryImageLayer();

    el.innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;align-items:center;">
        <button class="btn btn-primary" id="bg-cutout-btn">${I('sparkles',14)} Auto Remove Background</button>
        <button class="btn" id="bg-upload-btn">${I('upload',14)} Upload Custom Background</button>
        <input type="file" id="bg-upload-inp" accept="image/*" style="display:none;">
        <button class="btn" id="bg-open-ed">${I('sliders',14)} Open in Editor</button>
      </div>
      <div class="control-group" style="margin-bottom:16px;">
        <div class="control-group-title">Transparent &amp; Solid Colors</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          ${T.SOLID_BACKGROUNDS.map(b => `
            <button class="swatch" data-solid-bg="${b.id}" title="${b.label}" style="width:38px;height:34px;${b.type==='transparent'?'background:repeating-conic-gradient(#334155 0% 25%,#0f172a 0% 50%) 50%/12px 12px;':`background:${b.color};`}"></button>
          `).join('')}
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;">Custom: <input type="color" id="bg-custom-color" value="#6366f1"></label>
        </div>
      </div>
      <div class="control-group" style="margin-bottom:16px;">
        <div class="control-group-title">Subject Separation, Shadow &amp; Backdrop Scaling</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:12px;">
          <div class="slider-row"><div class="slider-head"><span>Shadow Opacity</span><span class="slider-val" id="bg-sh-op-v">${imgL?.shadow?.opacity ?? 38}%</span></div><input type="range" id="bg-sh-op" min="0" max="100" value="${imgL?.shadow?.opacity ?? 38}"></div>
          <div class="slider-row"><div class="slider-head"><span>Shadow Blur</span><span class="slider-val" id="bg-sh-bl-v">${imgL?.shadow?.blur ?? 20}px</span></div><input type="range" id="bg-sh-bl" min="0" max="60" value="${imgL?.shadow?.blur ?? 20}"></div>
          <div class="slider-row"><div class="slider-head"><span>Background Scale</span><span class="slider-val" id="bg-sc-v">${state.doc?.background?.scale ?? 100}%</span></div><input type="range" id="bg-sc" min="100" max="200" value="${state.doc?.background?.scale ?? 100}"></div>
          <div class="slider-row"><div class="slider-head"><span>Background Offset Y</span><span class="slider-val" id="bg-oy-v">${state.doc?.background?.offsetY ?? 0}px</span></div><input type="range" id="bg-oy" min="-200" max="200" value="${state.doc?.background?.offsetY ?? 0}"></div>
        </div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
        ${cats.map(c => `<button class="btn btn-sm ${state.bgCategory===c?'btn-primary':''}" data-bg-cat="${c}">${c}</button>`).join('')}
      </div>
      <div class="grid-templates">
        ${filtered.map(bg => `
          <div class="thumb-card" data-studio-bg="${bg.id}">
            <div class="thumb-preview"><canvas class="bg-thumb-canvas" data-bg-id="${bg.id}" width="240" height="140"></canvas></div>
            <div class="thumb-meta"><div class="thumb-title">${bg.label}</div><div class="thumb-dim">${bg.category}</div></div>
          </div>`).join('')}
      </div>`;

    // Render crisp previews onto each background thumbnail canvas
    el.querySelectorAll('.bg-thumb-canvas').forEach(c => {
      const bg = T.STUDIO_BACKGROUNDS.find(b => b.id === c.getAttribute('data-bg-id'));
      if (bg) T.paintBackground(c.getContext('2d'), c.width, c.height, bg, state.loadedAssets);
    });

    document.getElementById('bg-cutout-btn')?.addEventListener('click', async () => {
      if (!state.doc) await openSampleAsset('productHeadphones', 'Studio Headphones', 'backgrounds');
      await runAIAction('removebg');
      navigate('editor');
    });
    document.getElementById('bg-open-ed')?.addEventListener('click', () => navigate('editor'));
    document.getElementById('bg-upload-btn')?.addEventListener('click', () => document.getElementById('bg-upload-inp').click());
    document.getElementById('bg-upload-inp')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      if (!state.doc) await openSampleAsset('productHeadphones', 'Studio Headphones', 'backgrounds');
      const url = URL.createObjectURL(f);
      const img = await loadImageFromUrl(url);
      URL.revokeObjectURL(url);
      state.doc.background = { type: 'image', imageObj: img, scale: 100, offsetX: 0, offsetY: 0 };
      pushHistory('Custom Background');
      navigate('editor');
      scheduleRender();
      toast('Applied custom uploaded background.', 'success');
    });
    el.querySelectorAll('[data-bg-cat]').forEach(b => b.addEventListener('click', () => { state.bgCategory = b.getAttribute('data-bg-cat'); renderBackgroundStudio(); }));
    el.querySelectorAll('[data-solid-bg]').forEach(b => b.addEventListener('click', async () => {
      if (!state.doc) await openSampleAsset('productHeadphones', 'Studio Headphones', 'backgrounds');
      const def = T.SOLID_BACKGROUNDS.find(x => x.id === b.getAttribute('data-solid-bg'));
      state.doc.background = { ...def };
      pushHistory(`Background: ${def.label}`);
      navigate('editor'); scheduleRender();
    }));
    document.getElementById('bg-custom-color')?.addEventListener('change', async (e) => {
      if (!state.doc) await openSampleAsset('productHeadphones', 'Studio Headphones', 'backgrounds');
      state.doc.background = { type: 'solid', color: e.target.value };
      pushHistory('Solid Background'); navigate('editor'); scheduleRender();
    });
    el.querySelectorAll('[data-studio-bg]').forEach(card => card.addEventListener('click', async () => {
      if (!state.doc) await openSampleAsset('productHeadphones', 'Studio Headphones', 'backgrounds');
      const bg = T.STUDIO_BACKGROUNDS.find(x => x.id === card.getAttribute('data-studio-bg'));
      state.doc.background = { ...bg, scale: 100, offsetX: 0, offsetY: 0 };
      pushHistory(`Background: ${bg.label}`);
      navigate('editor'); scheduleRender();
      toast(`Applied "${bg.label}" background.`, 'success');
    }));
    ['bg-sh-op','bg-sh-bl'].forEach(id => document.getElementById(id)?.addEventListener('input', e => {
      const l = getPrimaryImageLayer(); if (!l) return;
      l.shadow = l.shadow || { enabled: true, type: 'contact', opacity: 38, blur: 20, offsetX: 0, offsetY: 14, reflection: 0 };
      l.shadow.enabled = true;
      if (id === 'bg-sh-op') { l.shadow.opacity = Number(e.target.value); document.getElementById('bg-sh-op-v').textContent = `${e.target.value}%`; }
      else { l.shadow.blur = Number(e.target.value); document.getElementById('bg-sh-bl-v').textContent = `${e.target.value}px`; }
      scheduleRender();
    }));
    document.getElementById('bg-sc')?.addEventListener('input', e => {
      if (state.doc?.background) { state.doc.background.scale = Number(e.target.value); document.getElementById('bg-sc-v').textContent = `${e.target.value}%`; scheduleRender(); }
    });
    document.getElementById('bg-oy')?.addEventListener('input', e => {
      if (state.doc?.background) { state.doc.background.offsetY = Number(e.target.value); document.getElementById('bg-oy-v').textContent = `${e.target.value}px`; scheduleRender(); }
    });
  }

  /* ---------- SCREEN 7: PRODUCT PHOTOGRAPHY STUDIO ---------- */
  function renderProductStudio() {
    const el = document.getElementById('product-studio-content');
    if (!el) return;
    el.innerHTML = `
      <div class="control-group" style="margin-bottom:18px;">
        <div class="control-group-title">Quick Product Workflow</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-gold" id="prod-load-sample">${I('bag',14)} Load Studio Headphones Sample</button>
          <button class="btn btn-primary" id="prod-auto-cutout">${I('sparkles',14)} 1-Click Auto Product Cutout</button>
          <button class="btn" id="prod-add-reflect">${I('layers',14)} Toggle Gloss Floor Reflection</button>
          <button class="btn" id="prod-studio-light">${I('sparkles',14)} Studio Key Light</button>
          <button class="btn btn-primary" id="prod-magic-pack">${I('download',14)} Magic Multi-Size Pack (ZIP)</button>
        </div>
      </div>
      <div class="section-header"><div><div class="section-title">E-Commerce &amp; Luxury Product Presets</div><div class="section-sub">Amazon, Flipkart, Shopify &amp; Luxury Stage layouts with automatic cutout, sizing, and contact shadows</div></div></div>
      <div class="grid-cards">
        ${T.PRODUCT_PRESETS.map(p => `
          <div class="studio-card" data-prod-preset="${p.id}">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="badge badge-pro">${p.platform}</span>
              <span class="badge badge-local">${p.badge}</span>
            </div>
            <h3>${p.name}</h3>
            <p>Dimensions: ${p.w} × ${p.h}px • Includes realistic contact shadow${p.shadow.reflection ? ' & floor reflection' : ''}.</p>
          </div>`).join('')}
      </div>`;

    document.getElementById('prod-load-sample')?.addEventListener('click', () => openSampleAsset('productHeadphones', 'Studio Headphones', 'editor'));
    document.getElementById('prod-auto-cutout')?.addEventListener('click', async () => {
      if (!state.doc) await openSampleAsset('productHeadphones', 'Studio Headphones', 'product');
      await runAIAction('removebg');
      navigate('editor');
    });
    document.getElementById('prod-add-reflect')?.addEventListener('click', async () => {
      if (!state.doc) await openSampleAsset('productHeadphones', 'Studio Headphones', 'product');
      const l = getPrimaryImageLayer();
      if (l) {
        l.shadow = l.shadow || { enabled: true, type: 'contact', opacity: 38, blur: 20, offsetX: 0, offsetY: 14, reflection: 0 };
        l.shadow.reflection = l.shadow.reflection > 0 ? 0 : 60;
        pushHistory('Toggle Reflection'); navigate('editor'); scheduleRender();
        toast(l.shadow.reflection ? 'Enabled product floor reflection.' : 'Disabled reflection.', 'success');
      }
    });
    document.getElementById('prod-studio-light')?.addEventListener('click', async () => {
      if (!state.doc) await openSampleAsset('productHeadphones', 'Studio Headphones', 'product');
      await runAIAction('lighting'); navigate('editor');
    });
    document.getElementById('prod-magic-pack')?.addEventListener('click', async () => {
      if (!state.doc) await openSampleAsset('productHeadphones', 'Studio Headphones', 'product');
      toast('Generating Amazon, Flipkart, Instagram & YouTube pack...');
      const base = L.createBlankCanvas(state.doc.width, state.doc.height);
      L.compositeDocument(state.doc, base, state.loadedAssets, false);
      const sizes = [
        { name: 'amazon_2000x2000.jpg', w: 2000, h: 2000, fmt: 'jpg' },
        { name: 'flipkart_1600x1600.jpg', w: 1600, h: 1600, fmt: 'jpg' },
        { name: 'instagram_post_1080x1080.png', w: 1080, h: 1080, fmt: 'png' },
        { name: 'instagram_story_1080x1920.png', w: 1080, h: 1920, fmt: 'png' },
        { name: 'youtube_thumb_1280x720.jpg', w: 1280, h: 720, fmt: 'jpg' }
      ];
      const files = sizes.map(sz => {
        const c = L.createBlankCanvas(sz.w, sz.h);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, sz.w, sz.h);
        const fit = Math.min((sz.w * 0.86) / base.width, (sz.h * 0.86) / base.height);
        const dw = base.width * fit, dh = base.height * fit;
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(base, (sz.w - dw) / 2, (sz.h - dh) / 2, dw, dh);
        const enc = P.encodeCanvasToFormat(c, sz.fmt, 0.94, 300);
        return { name: sz.name, data: enc.bytes };
      });
      const zip = P.createZipBlob(files);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(zip);
      a.download = `${(state.doc.name || 'maha_product').replace(/[^a-z0-9-_]+/gi,'_')}_MultiSize_Pack.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast('Downloaded 5-size E-Commerce & Social ZIP pack!', 'success');
    });

    el.querySelectorAll('[data-prod-preset]').forEach(card => card.addEventListener('click', async () => {
      const preset = T.PRODUCT_PRESETS.find(p => p.id === card.getAttribute('data-prod-preset'));
      if (!preset) return;
      if (!state.doc) await openSampleAsset('productHeadphones', 'Studio Headphones', 'product');
      const imgL = getPrimaryImageLayer();
      if (imgL) {
        const res = await A.removeBackground(imgL.originalCanvas || imgL.sourceCanvas, { tolerance: 36, feather: 2 });
        imgL.sourceCanvas = res.canvas;
        state.doc.width = preset.w;
        state.doc.height = preset.h;
        state.doc.background = JSON.parse(JSON.stringify(preset.bg));
        const fit = Math.min((preset.w * 0.72) / imgL.sourceCanvas.width, (preset.h * 0.72) / imgL.sourceCanvas.height);
        imgL.w = Math.round(imgL.sourceCanvas.width * fit);
        imgL.h = Math.round(imgL.sourceCanvas.height * fit);
        imgL.x = Math.round(preset.w / 2);
        imgL.y = Math.round(preset.h * (preset.id === 'luxury-podium' ? 0.48 : 0.5));
        imgL.shadow = { ...preset.shadow };
        pushHistory(`Product Preset: ${preset.name}`);
        navigate('editor');
        fitCanvasToViewport();
        scheduleRender();
        toast(`Applied ${preset.name} (${preset.w}×${preset.h}px)`, 'success');
      }
    }));
  }

  /* ---------- SCREEN 8: SOCIAL MEDIA DESIGN STUDIO ---------- */
  function renderSocialGrid() {
    const el = document.getElementById('social-studio-content');
    if (!el) return;
    const cats = ['All', ...new Set(T.SOCIAL_TEMPLATES.map(t => t.category))];
    const list = state.socialCategory === 'All' ? T.SOCIAL_TEMPLATES : T.SOCIAL_TEMPLATES.filter(t => t.category === state.socialCategory);

    el.innerHTML = `
      <div class="control-group" style="margin-bottom:16px;">
        <div class="control-group-title">Create Custom Dimension Design</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <input type="number" id="soc-cw" value="1080" style="width:110px;" placeholder="Width">
          <span>×</span>
          <input type="number" id="soc-ch" value="1080" style="width:110px;" placeholder="Height">
          <input type="text" id="soc-cname" value="Custom Social Design" style="flex:1;min-width:160px;">
          <button class="btn btn-primary" id="soc-create-custom">${I('plus',14)} Create Canvas</button>
        </div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;">
        ${cats.map(c => `<button class="btn btn-sm ${state.socialCategory===c?'btn-primary':''}" data-soc-cat="${c}">${c}</button>`).join('')}
      </div>
      <div class="grid-templates">
        ${list.map(t => `
          <div class="thumb-card" data-open-tpl="${t.id}">
            <div class="thumb-preview"><canvas class="tpl-thumb-canvas" data-tpl-id="${t.id}" width="240" height="140"></canvas></div>
            <div class="thumb-meta">
              <div class="thumb-title">${t.name}</div>
              <div class="thumb-dim">${t.category} • ${t.w}×${t.h}px</div>
            </div>
          </div>`).join('')}
      </div>`;

    // Lazy-render thumbnails in idle frames so UI never stalls
    const canvases = [...el.querySelectorAll('.tpl-thumb-canvas')];
    const renderNextThumb = (idx) => {
      if (idx >= canvases.length) return;
      const c = canvases[idx];
      const tpl = T.SOCIAL_TEMPLATES.find(x => x.id === c.getAttribute('data-tpl-id'));
      if (tpl) {
        const ctx = c.getContext('2d');
        T.paintBackground(ctx, c.width, c.height, tpl.bg, state.loadedAssets);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 13px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(tpl.name, c.width / 2, c.height / 2);
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.font = '500 10px Inter, sans-serif';
        ctx.fillText(`${tpl.w} × ${tpl.h}`, c.width / 2, c.height / 2 + 18);
      }
      requestAnimationFrame(() => renderNextThumb(idx + 1));
    };
    requestAnimationFrame(() => renderNextThumb(0));

    document.getElementById('soc-create-custom')?.addEventListener('click', () => {
      const w = Math.max(64, Math.min(4096, Number(document.getElementById('soc-cw').value) || 1080));
      const h = Math.max(64, Math.min(4096, Number(document.getElementById('soc-ch').value) || 1080));
      const name = document.getElementById('soc-cname').value.trim() || 'Custom Design';
      openNewBlankDocument(w, h, name, { type: 'gradient', colors: ['#0f172a', '#1e1b4b'], angle: 135 });
    });
    el.querySelectorAll('[data-soc-cat]').forEach(b => b.addEventListener('click', () => { state.socialCategory = b.getAttribute('data-soc-cat'); renderSocialGrid(); }));
    el.querySelectorAll('[data-open-tpl]').forEach(c => c.addEventListener('click', () => openSocialTemplate(c.getAttribute('data-open-tpl'))));
  }

  /* ---------- SCREEN 9: MY PROJECTS ---------- */
  async function refreshProjectsScreen() {
    const el = document.getElementById('projects-list-content');
    if (!el) return;
    const projects = await S.listProjects();
    if (!projects.length) {
      el.innerHTML = `<div class="control-group" style="text-align:center;padding:36px;">
        <h3>No Saved Projects Yet</h3>
        <p class="section-sub">Projects you edit and save are stored locally in IndexedDB on this device for offline reopening.</p>
        <div style="margin-top:10px;"><button class="btn btn-primary" id="proj-start-new">Start New Project</button></div>
      </div>`;
      document.getElementById('proj-start-new')?.addEventListener('click', () => navigate('import'));
      return;
    }
    el.innerHTML = `<div class="grid-templates">
      ${projects.map(p => `
        <div class="thumb-card">
          <div class="thumb-preview" data-reopen-proj="${p.id}">
            ${p.thumbnail ? `<img src="${p.thumbnail}" alt="${escapeHtml(p.name)}">` : I('image', 36)}
          </div>
          <div class="thumb-meta">
            <div class="thumb-title">${escapeHtml(p.name)}</div>
            <div class="thumb-dim">${p.width}×${p.height} • ${new Date(p.updatedAt || Date.now()).toLocaleDateString()}</div>
            <div style="display:flex;gap:6px;margin-top:6px;">
              <button class="btn btn-sm btn-primary" data-reopen-proj="${p.id}">Open</button>
              <button class="btn btn-sm" data-export-proj="${p.id}">JSON</button>
              <button class="btn btn-sm btn-danger" data-del-proj="${p.id}">${I('trash',12)}</button>
            </div>
          </div>
        </div>`).join('')}
    </div>`;

    el.querySelectorAll('[data-reopen-proj]').forEach(b => b.addEventListener('click', async () => {
      const proj = await S.getProject(b.getAttribute('data-reopen-proj'));
      if (!proj) return;
      state.doc = await L.deserializeDocument(proj);
      state.selectedLayerId = state.doc.layers[state.doc.layers.length - 1]?.id || null;
      state.history = []; state.historyIndex = -1;
      pushHistory('Reopened Project');
      navigate('editor'); fitCanvasToViewport(); renderAllEditorUI(); scheduleRender();
      toast(`Reopened "${state.doc.name}"`, 'success');
    }));
    el.querySelectorAll('[data-export-proj]').forEach(b => b.addEventListener('click', async () => {
      const proj = await S.getProject(b.getAttribute('data-export-proj'));
      if (!proj) return;
      const blob = new Blob([JSON.stringify(proj)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(proj.name || 'project').replace(/\s+/g,'_')}.maha.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    }));
    el.querySelectorAll('[data-del-proj]').forEach(b => b.addEventListener('click', async () => {
      await S.deleteProject(b.getAttribute('data-del-proj'));
      refreshProjectsScreen();
      toast('Deleted project from local storage.');
    }));
  }

  /* ---------- SCREEN 10: SETTINGS ---------- */
  function renderSettingsScreen() {
    const el = document.getElementById('settings-content');
    if (!el) return;
    const cfg = A.getApiConfig();
    el.innerHTML = `
      <div class="control-group" style="margin-bottom:16px;">
        <div class="control-group-title">AI API Configuration (Optional Cloud Connectors)</div>
        <p class="section-sub">Basic editing, Studio Cutout, Object Inpaint, Skin Smoothing, Upscaling, and Shadow Generation work 100% offline on-device. Add API keys below only if you want cloud neural AI.</p>
        <label>Remove.bg API Key (Complex Scene Background Removal)<input type="password" id="cfg-removebg" value="${escapeHtml(cfg.removeBgKey)}" placeholder="Enter Remove.bg API Key" style="width:100%;margin-top:4px;"></label>
        <label>Stability AI API Key (Generative Image &amp; Outpainting)<input type="password" id="cfg-stability" value="${escapeHtml(cfg.stabilityKey)}" placeholder="sk-..." style="width:100%;margin-top:4px;"></label>
        <label>Custom REST AI Endpoint URL<input type="url" id="cfg-custom-url" value="${escapeHtml(cfg.customEndpoint)}" placeholder="https://your-ai-api.example.com/generate" style="width:100%;margin-top:4px;"></label>
        <label>Custom Endpoint Bearer Token<input type="password" id="cfg-custom-key" value="${escapeHtml(cfg.customKey)}" placeholder="Optional Bearer Token" style="width:100%;margin-top:4px;"></label>
        <div><button class="btn btn-primary" id="btn-save-api">${I('save',14)} Save API Settings Locally</button></div>
      </div>
      <div class="control-group" style="margin-bottom:16px;">
        <div class="control-group-title">Brand Kit Manager (Logos, Colors &amp; Custom Fonts)</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button class="btn btn-sm btn-primary" id="bk-upload-logo">Upload Brand Logo</button>
          <button class="btn btn-sm" id="bk-stamp-logo">Stamp Logo on Canvas</button>
          <button class="btn btn-sm" id="bk-upload-font">Upload Custom Font (.ttf/.woff2)</button>
          <input type="file" id="bk-logo-inp" accept="image/*" style="display:none;">
          <input type="file" id="bk-font-inp" accept=".ttf,.otf,.woff,.woff2" style="display:none;">
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px;">
          ${P.getBrandKit().colors.map(col => `<button class="swatch" data-bk-color="${col}" title="Apply ${col} to background" style="width:28px;height:24px;background:${col};"></button>`).join('')}
          <input type="color" id="bk-new-color" value="#6366f1">
          <button class="btn btn-sm" id="bk-add-color">+ Swatch</button>
        </div>
        <div class="section-sub">Loaded Custom Fonts: ${P.getBrandKit().customFonts.length ? escapeHtml(P.getBrandKit().customFonts.join(', ')) : 'None yet (uploaded fonts appear in Text Editor)'}</div>
      </div>
      <div class="control-group" style="margin-bottom:16px;">
        <div class="control-group-title">Editor &amp; Performance Preferences</div>
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
          <input type="checkbox" id="cfg-autosave" ${state.settings.autosave ? 'checked' : ''}> Enable Automatic Local Project Autosave (IndexedDB)
        </label>
        <div class="slider-row"><div class="slider-head"><span>Default Export Quality</span><span class="slider-val" id="cfg-q-v">${state.settings.defaultQuality}%</span></div><input type="range" id="cfg-q" min="50" max="100" value="${state.settings.defaultQuality}"></div>
      </div>
      <div class="control-group">
        <div class="control-group-title">Platform Architecture — MAHA INDUSTRIES</div>
        <p class="section-sub"><strong>Current Runtime:</strong> Responsive HTML5/Canvas Progressive Web App (PWA) with local IndexedDB storage and zero login requirement.</p>
        <p class="section-sub"><strong>Android Deployment:</strong> Packaged via Capacitor WebView wrapper (<code>capacitor.config.json</code> included in project source archive) — built cleanly as a hybrid Android APK/AAB rather than pretending a web app is native Kotlin.</p>
        <p class="section-sub"><strong>Windows Deployment:</strong> Packaged via Electron desktop wrapper (<code>electron/main.js</code> &amp; <code>package.json</code> included in project source archive) for offline Windows .exe distribution.</p>
        <p class="section-sub"><strong>GitHub Auto-Build &amp; Live Index Auto-Update:</strong> Pushing to <code>main</code> triggers <code>.github/workflows/build-release.yml</code> to automatically build Android <code>.apk</code>, Windows <code>.exe</code>, and deploy GitHub Pages so installed apps auto-update whenever <code>index.html</code> changes.</p>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:6px;">
          <button class="btn btn-sm btn-primary" id="btn-check-update">Check for Live Update</button>
          <span id="update-status-readout" class="section-sub">Auto-sync enabled via Network-First Service Worker.</span>
        </div>
      </div>`;

    document.getElementById('btn-save-api')?.addEventListener('click', () => {
      A.saveApiConfig({
        removeBgKey: document.getElementById('cfg-removebg').value.trim(),
        stabilityKey: document.getElementById('cfg-stability').value.trim(),
        customEndpoint: document.getElementById('cfg-custom-url').value.trim(),
        customKey: document.getElementById('cfg-custom-key').value.trim()
      });
      toast('Saved AI API settings locally in browser storage.', 'success');
    });
    document.getElementById('bk-upload-logo')?.addEventListener('click', () => document.getElementById('bk-logo-inp').click());
    document.getElementById('bk-logo-inp')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const reader = new FileReader();
      reader.onload = () => { const k = P.getBrandKit(); k.logoDataUrl = reader.result; P.saveBrandKit(k); toast('Brand logo saved to Brand Kit!', 'success'); };
      reader.readAsDataURL(f);
    });
    document.getElementById('bk-stamp-logo')?.addEventListener('click', async () => {
      const k = P.getBrandKit();
      if (!k.logoDataUrl) return toast('Upload a Brand Logo first.', 'error');
      if (!state.doc) await openSampleAsset('productHeadphones', 'Studio Headphones', 'editor');
      const img = await loadImageFromUrl(k.logoDataUrl);
      const nl = L.createImageLayer('Brand Logo', imageToCanvas(img, 600), state.doc.width, state.doc.height);
      nl.w = Math.round(state.doc.width * 0.22); nl.h = Math.round(nl.w * (img.height / img.width));
      nl.x = Math.round(state.doc.width - nl.w / 2 - 36); nl.y = Math.round(nl.h / 2 + 36);
      state.doc.layers.push(nl); state.selectedLayerId = nl.id; pushHistory('Stamp Brand Logo'); navigate('editor'); scheduleRender();
    });
    document.getElementById('bk-upload-font')?.addEventListener('click', () => document.getElementById('bk-font-inp').click());
    document.getElementById('bk-font-inp')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      try { const fam = await P.loadCustomFontFile(f); toast(`Loaded custom font "${fam}"!`, 'success'); renderSettingsScreen(); }
      catch (err) { toast('Font load failed: ' + err.message, 'error'); }
    });
    document.getElementById('bk-add-color')?.addEventListener('click', () => {
      const k = P.getBrandKit(); const c = document.getElementById('bk-new-color').value;
      if (!k.colors.includes(c)) { k.colors.push(c); P.saveBrandKit(k); renderSettingsScreen(); }
    });
    el.querySelectorAll('[data-bk-color]').forEach(b => b.addEventListener('click', () => {
      if (state.doc) { state.doc.background = { type: 'solid', color: b.getAttribute('data-bk-color') }; pushHistory('Brand Color BG'); navigate('editor'); scheduleRender(); }
    }));
    document.getElementById('cfg-autosave')?.addEventListener('change', e => { state.settings.autosave = e.target.checked; });
    document.getElementById('cfg-q')?.addEventListener('input', e => { state.settings.defaultQuality = Number(e.target.value); document.getElementById('cfg-q-v').textContent = `${e.target.value}%`; });
    document.getElementById('btn-check-update')?.addEventListener('click', async () => {
      const out = document.getElementById('update-status-readout');
      if (out) out.textContent = 'Checking live version...';
      try {
        if (!/^https?:$/.test(window.location.protocol)) {
          if (out) out.textContent = 'Running in local/preview mode. Push to GitHub Pages to enable live auto-updates.';
          return toast('Local/preview mode active. Push to GitHub to enable live auto-updates.');
        }
        const resp = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const data = await resp.json();
        if (out) out.textContent = `Latest build: ${data.buildId} (Updated: ${new Date(data.updatedAt).toLocaleString()})`;
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) await reg.update();
        }
        toast(`Synced with build ${data.buildId}. Reload to apply any new index.html updates.`, 'success');
      } catch (_) {
        if (out) out.textContent = 'Offline mode active — using cached local build.';
        toast('Offline or standalone preview — using local build.');
      }
    });
  }

  /* ---------- PRO HIGH-QUALITY CONVERTER & MULTI-FORMAT EXPORT MODAL ---------- */
  function openExportModal() {
    if (!state.doc) return toast('Open or create a project before exporting.', 'error');
    const modal = document.getElementById('export-modal');
    document.getElementById('exp-hq-preset').value = 'orig';
    document.getElementById('exp-w').value = state.doc.width;
    document.getElementById('exp-h').value = state.doc.height;
    document.getElementById('exp-q').value = 95;
    document.getElementById('exp-q-v').textContent = '95%';
    modal.classList.add('open');
    updateExportPreview();
  }

  function buildExportMasterCanvas(forceTransparent = false) {
    const w = Math.max(32, Math.min(4096, Number(document.getElementById('exp-w').value) || state.doc.width));
    const h = Math.max(32, Math.min(4096, Number(document.getElementById('exp-h').value) || state.doc.height));
    const hqEnhance = Boolean(document.getElementById('exp-hq-sharpen')?.checked);
    const full = L.createBlankCanvas(state.doc.width, state.doc.height);
    const prevBg = state.doc.background;
    if (forceTransparent) state.doc.background = { type: 'transparent' };
    L.compositeDocument(state.doc, full, state.loadedAssets, false);
    state.doc.background = prevBg;
    return P.convertToHighQuality(full, w, h, hqEnhance);
  }

  function updateExportPreview() {
    if (!state.doc) return;
    const selected = [...document.querySelectorAll('.exp-multi-fmt:checked')].map(c => c.value);
    const primaryFmt = selected[0] || 'png';
    const canvas = buildExportMasterCanvas(primaryFmt === 'png-transparent');
    const previewImg = document.getElementById('exp-preview-img');
    if (previewImg) previewImg.src = canvas.toDataURL('image/png');
    const q = Number(document.getElementById('exp-q').value) / 100;
    const enc = P.encodeCanvasToFormat(canvas, primaryFmt, q, 300);
    const multiNote = selected.length > 1 ? ` • ${selected.length} formats will download as 1 ZIP` : ` • Est. ${(enc.bytes.length / 1024).toFixed(1)} KB`;
    document.getElementById('exp-size-est').textContent = `Output: ${canvas.width}×${canvas.height}px (${selected.join(', ').toUpperCase() || 'PNG'})${multiNote}`;
  }

  function executeExportDownload() {
    const selected = [...document.querySelectorAll('.exp-multi-fmt:checked')].map(c => c.value);
    if (!selected.length) return toast('Select at least one export format.', 'error');
    const q = Number(document.getElementById('exp-q').value) / 100;
    const baseName = (state.doc.name || 'maha-studio-export').replace(/[^a-z0-9-_]+/gi, '_');

    if (selected.length === 1) {
      const fmt = selected[0];
      const canvas = buildExportMasterCanvas(fmt === 'png-transparent');
      const enc = P.encodeCanvasToFormat(canvas, fmt, q, 300);
      const blob = new Blob([enc.bytes], { type: enc.mime });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${baseName}.${enc.ext}`;
      a.click();
      URL.revokeObjectURL(a.href);
      document.getElementById('export-modal').classList.remove('open');
      toast(`Converted & downloaded ${a.download} (${(enc.bytes.length / 1024).toFixed(1)} KB)`, 'success');
      return;
    }

    // Multiple formats selected -> convert all and package into 1 ZIP archive!
    const masterOpaque = buildExportMasterCanvas(false);
    const masterTrans = selected.includes('png-transparent') ? buildExportMasterCanvas(true) : null;
    const entries = selected.map(fmt => {
      const c = fmt === 'png-transparent' ? masterTrans : masterOpaque;
      const enc = P.encodeCanvasToFormat(c, fmt, q, 300);
      const suffix = fmt === 'png-transparent' ? '_transparent' : '';
      return { name: `${baseName}${suffix}.${enc.ext}`, data: enc.bytes };
    });
    const zipBlob = P.createZipBlob(entries);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(zipBlob);
    a.download = `${baseName}_MultiFormat_${selected.length}x.zip`;
    a.click();
    URL.revokeObjectURL(a.href);
    document.getElementById('export-modal').classList.remove('open');
    toast(`Converted ${selected.length} formats into ${a.download}`, 'success');
  }

  /* ---------- BATCH HIGH-QUALITY CONVERTER & AUTO-CUTOUT ZIP ---------- */
  async function runBatchProcess() {
    if (!state.batchFiles.length) return toast('Select multiple images for batch conversion first.', 'error');
    const fmt = document.getElementById('batch-fmt').value;
    const maxW = Math.max(128, Math.min(4096, Number(document.getElementById('batch-maxw').value) || 2000));
    const doHq = Boolean(document.getElementById('batch-hq')?.checked);
    const doCutout = Boolean(document.getElementById('batch-cutout')?.checked);
    const applyAdj = document.getElementById('batch-apply-adj').checked && state.doc;
    const status = document.getElementById('batch-status');
    const entries = [];

    for (let i = 0; i < state.batchFiles.length; i++) {
      const f = state.batchFiles[i];
      status.textContent = `Processing ${i + 1} / ${state.batchFiles.length}: ${f.name}...`;
      const url = URL.createObjectURL(f);
      const img = await loadImageFromUrl(url);
      URL.revokeObjectURL(url);
      let c = imageToCanvas(img, maxW);
      if (doCutout) {
        const res = await A.removeBackground(c, { tolerance: 36, feather: 2 });
        const white = L.createBlankCanvas(res.canvas.width, res.canvas.height);
        const wctx = white.getContext('2d');
        wctx.fillStyle = '#ffffff'; wctx.fillRect(0, 0, white.width, white.height);
        wctx.drawImage(res.canvas, 0, 0);
        c = white;
      }
      if (applyAdj) c = E.processCanvas(c, state.doc.adjustments);
      if (doHq) c = P.convertToHighQuality(c, c.width, c.height, true);
      const enc = P.encodeCanvasToFormat(c, fmt, 0.94, 300);
      entries.push({ name: `maha_${i + 1}_${f.name.replace(/\.[^.]+$/, '')}.${enc.ext}`, data: enc.bytes });
      await new Promise(r => setTimeout(r, 40));
    }
    const zipBlob = P.createZipBlob(entries);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(zipBlob);
    a.download = `MahaPhotoRoom_Batch_${entries.length}_${fmt.toUpperCase()}.zip`;
    a.click();
    URL.revokeObjectURL(a.href);
    status.textContent = `Completed! Downloaded ${entries.length} converted files in 1 ZIP.`;
    toast(`Batch ZIP ready (${entries.length} images converted to ${fmt.toUpperCase()}).`, 'success');
  }

  /* ---------- INITIALIZATION ---------- */
  async function init() {
    // Load bundled sample studio assets
    for (const [k, url] of Object.entries(T.SAMPLE_ASSETS)) {
      loadImageFromUrl(url).then(img => {
        state.loadedAssets[k] = img;
        document.querySelectorAll(`[data-sample-img="${k}"]`).forEach(el => { el.src = url; });
      }).catch(() => {});
    }

    // Navigation bindings
    document.querySelectorAll('[data-nav]').forEach(btn => btn.addEventListener('click', () => navigate(btn.getAttribute('data-nav'))));
    document.querySelectorAll('.tool-btn').forEach(btn => btn.addEventListener('click', () => setTool(btn.getAttribute('data-tool'))));
    document.querySelectorAll('.inspector-tab').forEach(tab => tab.addEventListener('click', () => setInspectorTab(tab.getAttribute('data-tab'))));

    // Topbar & Canvas controls
    document.getElementById('btn-undo')?.addEventListener('click', undo);
    document.getElementById('btn-redo')?.addEventListener('click', redo);
    document.getElementById('btn-save')?.addEventListener('click', () => saveCurrentProject(false));
    document.getElementById('btn-export')?.addEventListener('click', openExportModal);
    document.getElementById('btn-zoom-in')?.addEventListener('click', () => { state.zoom = Math.min(4, state.zoom * 1.2); updateCanvasTransform(); });
    document.getElementById('btn-zoom-out')?.addEventListener('click', () => { state.zoom = Math.max(0.15, state.zoom / 1.2); updateCanvasTransform(); });
    document.getElementById('btn-zoom-fit')?.addEventListener('click', fitCanvasToViewport);
    document.getElementById('btn-split-toggle')?.addEventListener('click', () => {
      state.splitPreview = !state.splitPreview;
      document.getElementById('btn-split-toggle').classList.toggle('btn-primary', state.splitPreview);
      scheduleRender();
    });

    // Welcome & Dashboard quick launchers
    document.querySelectorAll('[data-open-sample]').forEach(b => b.addEventListener('click', () => {
      const key = b.getAttribute('data-open-sample');
      const title = b.getAttribute('data-sample-title') || 'Studio Sample';
      openSampleAsset(key, title, 'editor');
    }));

    // Import screen dropzone & file inputs
    const dz = document.getElementById('import-dropzone');
    const fileInp = document.getElementById('import-file-input');
    const handleFile = async (file) => {
      if (!file) return;
      if (file.name.endsWith('.json')) {
        const text = await file.text();
        const data = JSON.parse(text);
        state.doc = await L.deserializeDocument(data);
        state.selectedLayerId = state.doc.layers[state.doc.layers.length - 1]?.id || null;
        state.history = []; state.historyIndex = -1;
        pushHistory('Imported Project');
        navigate('editor'); fitCanvasToViewport(); renderAllEditorUI(); scheduleRender();
        return toast(`Opened project "${state.doc.name}"`, 'success');
      }
      const url = URL.createObjectURL(file);
      try {
        const img = await loadImageFromUrl(url);
        openImageAsDocument(img, file.name.replace(/\.[^.]+$/, ''));
      } catch (_) {
        toast('Unsupported or corrupted image file.', 'error');
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    dz?.addEventListener('click', () => fileInp.click());
    dz?.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
    dz?.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz?.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('dragover'); handleFile(e.dataTransfer.files?.[0]); });
    fileInp?.addEventListener('change', e => handleFile(e.target.files?.[0]));

    document.getElementById('btn-create-blank')?.addEventListener('click', () => {
      const w = Math.max(64, Math.min(4096, Number(document.getElementById('imp-bw').value) || 1200));
      const h = Math.max(64, Math.min(4096, Number(document.getElementById('imp-bh').value) || 1200));
      openNewBlankDocument(w, h, 'New Studio Canvas');
    });

    // Batch input
    document.getElementById('batch-files-inp')?.addEventListener('change', e => {
      state.batchFiles = [...(e.target.files || [])];
      document.getElementById('batch-status').textContent = `${state.batchFiles.length} image(s) queued for batch processing.`;
    });
    document.getElementById('btn-run-batch')?.addEventListener('click', runBatchProcess);

    // Export modal bindings
    document.getElementById('exp-close')?.addEventListener('click', () => document.getElementById('export-modal').classList.remove('open'));
    document.getElementById('exp-cancel')?.addEventListener('click', () => document.getElementById('export-modal').classList.remove('open'));
    document.getElementById('exp-download')?.addEventListener('click', executeExportDownload);
    document.getElementById('btn-snap-toggle')?.addEventListener('click', () => {
      state.snapEnabled = !state.snapEnabled;
      document.getElementById('btn-snap-toggle').classList.toggle('btn-primary', state.snapEnabled);
      toast(state.snapEnabled ? 'Smart Alignment Snapping ON' : 'Smart Alignment Snapping OFF');
    });
    document.getElementById('exp-hq-preset')?.addEventListener('change', (e) => {
      if (!state.doc) return;
      const v = e.target.value;
      const ratio = state.doc.height / state.doc.width;
      if (v === 'orig') { document.getElementById('exp-w').value = state.doc.width; document.getElementById('exp-h').value = state.doc.height; }
      else if (v === '2x') { document.getElementById('exp-w').value = Math.min(4096, state.doc.width * 2); document.getElementById('exp-h').value = Math.min(4096, state.doc.height * 2); }
      else if (v === '4k') { const w = 3840; document.getElementById('exp-w').value = w; document.getElementById('exp-h').value = Math.min(4096, Math.round(w * ratio)); }
      else if (v === 'print300') { document.getElementById('exp-w').value = Math.max(state.doc.width, 2480); document.getElementById('exp-h').value = Math.min(4096, Math.round(Math.max(state.doc.width, 2480) * ratio)); }
      updateExportPreview();
    });
    document.querySelectorAll('.exp-multi-fmt').forEach(chk => chk.addEventListener('change', updateExportPreview));
    ['exp-w','exp-h','exp-q','exp-hq-sharpen'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => {
        if (id === 'exp-q') document.getElementById('exp-q-v').textContent = `${document.getElementById('exp-q').value}%`;
        if (id === 'exp-w' && document.getElementById('exp-lock').checked && state.doc) {
          document.getElementById('exp-h').value = Math.round(Number(document.getElementById('exp-w').value) * (state.doc.height / state.doc.width));
        }
        updateExportPreview();
      });
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveCurrentProject(false); }
      else if (e.key === '+' || e.key === '=') { state.zoom = Math.min(4, state.zoom * 1.15); updateCanvasTransform(); }
      else if (e.key === '-') { state.zoom = Math.max(0.15, state.zoom / 1.15); updateCanvasTransform(); }
      else if (e.key === '0') fitCanvasToViewport();
    });

    setupCanvasPointerEvents();
    if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        reg.addEventListener('updatefound', () => {
          toast('New MahaPhotoRoom update downloaded — reopen or refresh to apply.', 'success');
        });
      }).catch(() => {});
    }
    navigate('welcome');
  }

  return { init, navigate, openSampleAsset, openSocialTemplate, undo, redo, saveCurrentProject };
})();

window.addEventListener('DOMContentLoaded', () => window.MahaApp.init());
