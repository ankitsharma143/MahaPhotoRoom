/* MAHA PHOTO STUDIO - Background Studio, Product Photography & Social Media Templates */
window.MahaTemplates = (function() {
  // Sample asset URLs (inlined as base64 data URIs in the self-contained Canvas bundle)
  const SAMPLE_ASSETS = {
    productHeadphones: 'assets/product-headphones.jpg',
    editorialPortrait: 'assets/portrait-studio.jpg',
    luxuryTravertine: 'assets/bg-travertine.jpg'
  };

  const SOLID_BACKGROUNDS = [
    { id: 'transparent', label: 'Transparent', type: 'transparent' },
    { id: 'pure-white', label: 'Pure White', type: 'solid', color: '#ffffff' },
    { id: 'pure-black', label: 'Pure Black', type: 'solid', color: '#09090b' },
    { id: 'studio-gray', label: 'Studio Gray', type: 'solid', color: '#e5e7eb' },
    { id: 'warm-sand', label: 'Warm Sand', type: 'solid', color: '#e8dfd5' },
    { id: 'soft-sage', label: 'Soft Sage', type: 'solid', color: '#d7e3dc' },
    { id: 'royal-indigo', label: 'Royal Indigo', type: 'solid', color: '#312e81' },
    { id: 'crimson-luxe', label: 'Crimson Luxe', type: 'solid', color: '#7f1d1d' },
    { id: 'champagne', label: 'Champagne', type: 'solid', color: '#f3e8d2' },
    { id: 'slate-pro', label: 'Slate Pro', type: 'solid', color: '#1e293b' },
    { id: 'blush-studio', label: 'Blush Studio', type: 'solid', color: '#fce7f3' },
    { id: 'mint-fresh', label: 'Mint Fresh', type: 'solid', color: '#d1fae5' }
  ];

  const STUDIO_BACKGROUNDS = [
    // Gradients
    { id: 'grad-sunset', category: 'Gradient', label: 'Sunset Aura', type: 'gradient', colors: ['#f97316', '#ec4899', '#6366f1'], angle: 135 },
    { id: 'grad-obsidian', category: 'Gradient', label: 'Obsidian Glow', type: 'gradient', colors: ['#0f172a', '#1e1b4b', '#312e81'], angle: 145 },
    { id: 'grad-pearl', category: 'Gradient', label: 'Pearl Studio', type: 'gradient', colors: ['#f8fafc', '#e2e8f0', '#cbd5e1'], angle: 180 },
    { id: 'grad-gold', category: 'Gradient', label: 'Royal Gold', type: 'gradient', colors: ['#1c1917', '#451a03', '#b45309'], angle: 135 },
    // Photography & Product
    { id: 'photo-cyclorama', category: 'Photography', label: 'Soft Cyclorama', type: 'radial', colors: ['#ffffff', '#e2e8f0', '#94a3b8'] },
    { id: 'photo-darkroom', category: 'Photography', label: 'Dramatic Spotlight', type: 'radial', colors: ['#334155', '#0f172a', '#020617'] },
    { id: 'prod-travertine', category: 'Luxury', label: 'Travertine Podium', type: 'image', srcKey: 'luxuryTravertine' },
    { id: 'prod-pedestal', category: 'Product', label: 'Studio Horizon', type: 'scene', scene: 'horizon', top: '#f1f5f9', bottom: '#cbd5e1', accent: '#ffffff' },
    // Nature, Office, Luxury, 3D
    { id: 'nature-mist', category: 'Nature', label: 'Alpine Mist', type: 'gradient', colors: ['#dbeafe', '#bfdbfe', '#a7f3d0'], angle: 170 },
    { id: 'nature-golden', category: 'Nature', label: 'Golden Meadow', type: 'gradient', colors: ['#fef3c7', '#fde68a', '#d97706'], angle: 160 },
    { id: 'office-modern', category: 'Office', label: 'Executive Glass', type: 'scene', scene: 'office', top: '#1e293b', bottom: '#0f172a', accent: '#38bdf8' },
    { id: 'luxury-velvet', category: 'Luxury', label: 'Velvet Noir', type: 'radial', colors: ['#3b0764', '#1e1b4b', '#09090b'] },
    { id: '3d-neon-grid', category: '3D', label: '3D Cyber Grid', type: 'scene', scene: 'grid3d', top: '#090d16', bottom: '#1e1b4b', accent: '#6366f1' },
    { id: '3d-podium-gold', category: '3D', label: '3D Gold Stage', type: 'scene', scene: 'stage3d', top: '#18181b', bottom: '#27272a', accent: '#f59e0b' }
  ];

  const PRODUCT_PRESETS = [
    { id: 'amazon-main', name: 'Amazon Main Listing', platform: 'Amazon', w: 2000, h: 2000, bg: { type: 'solid', color: '#ffffff' }, shadow: { enabled: true, type: 'contact', opacity: 32, blur: 18, offsetX: 0, offsetY: 12, reflection: 0 }, badge: 'Pure White #FFFFFF' },
    { id: 'flipkart-main', name: 'Flipkart Main Catalog', platform: 'Flipkart', w: 1600, h: 1600, bg: { type: 'solid', color: '#ffffff' }, shadow: { enabled: true, type: 'contact', opacity: 28, blur: 16, offsetX: 0, offsetY: 10, reflection: 0 }, badge: '1600x1600 White' },
    { id: 'flipkart-vertical', name: 'Flipkart Fashion Portrait', platform: 'Flipkart', w: 1080, h: 1440, bg: { type: 'solid', color: '#f8fafc' }, shadow: { enabled: true, type: 'contact', opacity: 30, blur: 20, offsetX: 0, offsetY: 12, reflection: 0 }, badge: '3:4 Vertical' },
    { id: 'luxury-podium', name: 'Luxury Travertine Stage', platform: 'Brand Ad', w: 1600, h: 1200, bg: { type: 'image', srcKey: 'luxuryTravertine' }, shadow: { enabled: true, type: 'contact', opacity: 45, blur: 22, offsetX: 0, offsetY: 16, reflection: 0 }, badge: 'Editorial Stage' },
    { id: 'dark-reflection', name: 'Obsidian Gloss Reflection', platform: 'Luxury E-Com', w: 1600, h: 1600, bg: { type: 'radial', colors: ['#334155', '#0f172a', '#020617'] }, shadow: { enabled: true, type: 'drop', opacity: 55, blur: 28, offsetX: 0, offsetY: 18, reflection: 65 }, badge: 'Mirror Floor' },
    { id: 'shopify-hero', name: 'Shopify / D2C Square', platform: 'Shopify', w: 2048, h: 2048, bg: { type: 'gradient', colors: ['#f8fafc', '#e2e8f0', '#cbd5e1'], angle: 180 }, shadow: { enabled: true, type: 'contact', opacity: 35, blur: 22, offsetX: 0, offsetY: 14, reflection: 22 }, badge: '2048x2048 HD' }
  ];

  const SOCIAL_TEMPLATES = [
    {
      id: 'ig-post', category: 'Instagram Post', name: 'Product Launch Drop', w: 1080, h: 1080,
      bg: { type: 'gradient', colors: ['#0f172a', '#312e81', '#1e1b4b'], angle: 135 },
      elements: [
        { type: 'shape', shape: 'circle', x: 540, y: 540, w: 660, h: 660, fill: 'rgba(99,102,241,0.18)', stroke: '#818cf8', strokeWidth: 2 },
        { type: 'text', text: 'NEW ARRIVAL', x: 540, y: 150, fontSize: 34, fontFamily: 'Inter', bold: true, color: '#fbbf24', letterSpacing: 8, align: 'center' },
        { type: 'text', text: 'STUDIO PRO SERIES', x: 540, y: 235, fontSize: 68, fontFamily: 'Inter', bold: true, color: '#ffffff', align: 'center' },
        { type: 'text', text: 'Crafted by MAHA INDUSTRIES', x: 540, y: 940, fontSize: 28, fontFamily: 'Inter', color: '#cbd5e1', align: 'center' }
      ]
    },
    {
      id: 'ig-story', category: 'Instagram Story', name: 'Flash Sale Vertical', w: 1080, h: 1920,
      bg: { type: 'gradient', colors: ['#18181b', '#451a03', '#92400e'], angle: 165 },
      elements: [
        { type: 'shape', shape: 'roundRect', x: 540, y: 280, w: 460, h: 90, fill: '#f59e0b', stroke: 'transparent', strokeWidth: 0 },
        { type: 'text', text: 'LIMITED EDITION', x: 540, y: 295, fontSize: 36, fontFamily: 'Inter', bold: true, color: '#111827', letterSpacing: 4, align: 'center' },
        { type: 'text', text: '40% OFF TODAY', x: 540, y: 470, fontSize: 96, fontFamily: 'Inter', bold: true, color: '#ffffff', align: 'center' },
        { type: 'text', text: 'SWIPE UP TO SHOP NOW', x: 540, y: 1700, fontSize: 38, fontFamily: 'Inter', bold: true, color: '#fde68a', letterSpacing: 3, align: 'center' }
      ]
    },
    {
      id: 'yt-thumb', category: 'YouTube Thumbnail', name: 'High-CTR Creator Review', w: 1280, h: 720,
      bg: { type: 'gradient', colors: ['#09090b', '#1e1b4b', '#4f46e5'], angle: 120 },
      elements: [
        { type: 'shape', shape: 'roundRect', x: 290, y: 160, w: 420, h: 74, fill: '#ef4444', stroke: 'transparent', strokeWidth: 0 },
        { type: 'text', text: 'HONEST REVIEW', x: 290, y: 174, fontSize: 34, fontFamily: 'Inter', bold: true, color: '#ffffff', align: 'center' },
        { type: 'text', text: 'WORTH IT?', x: 350, y: 360, fontSize: 108, fontFamily: 'Impact', bold: true, color: '#facc15', outlineColor: '#000000', outlineWidth: 8, align: 'center' },
        { type: 'text', text: 'FULL STUDIO TEST', x: 350, y: 495, fontSize: 54, fontFamily: 'Inter', bold: true, color: '#ffffff', align: 'center' }
      ]
    },
    {
      id: 'yt-banner', category: 'YouTube Banner', name: 'Channel Art Studio', w: 2560, h: 1440,
      bg: { type: 'gradient', colors: ['#020617', '#1e293b', '#312e81'], angle: 135 },
      elements: [
        { type: 'text', text: 'MAHA CREATIVE LABS', x: 1280, y: 670, fontSize: 124, fontFamily: 'Inter', bold: true, color: '#ffffff', letterSpacing: 10, align: 'center' },
        { type: 'text', text: 'DESIGN  •  PHOTOGRAPHY  •  AI WORKFLOWS', x: 1280, y: 790, fontSize: 42, fontFamily: 'Inter', color: '#fbbf24', letterSpacing: 6, align: 'center' }
      ]
    },
    {
      id: 'fb-post', category: 'Facebook Post', name: 'Brand Announcement', w: 1200, h: 630,
      bg: { type: 'gradient', colors: ['#111827', '#1f2937', '#374151'], angle: 145 },
      elements: [
        { type: 'text', text: 'ELEVATE YOUR VISUALS', x: 600, y: 260, fontSize: 70, fontFamily: 'Inter', bold: true, color: '#ffffff', align: 'center' },
        { type: 'text', text: 'Studio-grade editing directly in your browser', x: 600, y: 360, fontSize: 34, fontFamily: 'Inter', color: '#cbd5e1', align: 'center' }
      ]
    },
    {
      id: 'poster', category: 'Poster', name: 'Exhibition Event Poster', w: 1200, h: 1600,
      bg: { type: 'gradient', colors: ['#09090b', '#1c1917', '#44403c'], angle: 175 },
      elements: [
        { type: 'shape', shape: 'rect', x: 600, y: 800, w: 1040, h: 1440, fill: 'transparent', stroke: '#f59e0b', strokeWidth: 4 },
        { type: 'text', text: 'DESIGN SUMMIT 2026', x: 600, y: 250, fontSize: 78, fontFamily: 'Georgia', bold: true, color: '#fef3c7', align: 'center' },
        { type: 'text', text: 'CREATIVE DIRECTION & AI IMAGING', x: 600, y: 360, fontSize: 30, fontFamily: 'Inter', color: '#f59e0b', letterSpacing: 5, align: 'center' },
        { type: 'text', text: 'NEW DELHI  |  MUMBAI  |  BENGALURU', x: 600, y: 1410, fontSize: 28, fontFamily: 'Inter', color: '#e2e8f0', letterSpacing: 4, align: 'center' }
      ]
    },
    {
      id: 'ad-banner', category: 'Advertisement', name: 'Performance Ad Card', w: 1200, h: 628,
      bg: { type: 'gradient', colors: ['#312e81', '#4f46e5', '#6366f1'], angle: 125 },
      elements: [
        { type: 'text', text: 'SHOP THE COLLECTION', x: 420, y: 250, fontSize: 64, fontFamily: 'Inter', bold: true, color: '#ffffff', align: 'center' },
        { type: 'shape', shape: 'roundRect', x: 420, y: 400, w: 320, h: 78, fill: '#f59e0b', stroke: 'transparent', strokeWidth: 0 },
        { type: 'text', text: 'ORDER NOW', x: 420, y: 414, fontSize: 32, fontFamily: 'Inter', bold: true, color: '#111827', align: 'center' }
      ]
    },
    {
      id: 'business-card', category: 'Business Card', name: 'Executive Minimal Card', w: 1050, h: 600,
      bg: { type: 'gradient', colors: ['#0a0c12', '#171c2b'], angle: 135 },
      elements: [
        { type: 'shape', shape: 'rect', x: 90, y: 300, w: 14, h: 420, fill: '#f59e0b', stroke: 'transparent', strokeWidth: 0 },
        { type: 'text', text: 'MAHA INDUSTRIES', x: 160, y: 220, fontSize: 54, fontFamily: 'Inter', bold: true, color: '#ffffff', align: 'left' },
        { type: 'text', text: 'CREATIVE STUDIO & VISUAL ENGINEERING', x: 160, y: 290, fontSize: 22, fontFamily: 'Inter', color: '#f59e0b', letterSpacing: 4, align: 'left' },
        { type: 'text', text: 'studio@mahaindustries.com  •  +91 98000 00000', x: 160, y: 430, fontSize: 24, fontFamily: 'Inter', color: '#94a3b8', align: 'left' }
      ]
    },
    {
      id: 'product-label', category: 'Product Label', name: 'Artisan Packaging Label', w: 1200, h: 800,
      bg: { type: 'solid', color: '#f5efe6' },
      elements: [
        { type: 'shape', shape: 'rect', x: 600, y: 400, w: 1080, h: 680, fill: 'transparent', stroke: '#78350f', strokeWidth: 6 },
        { type: 'text', text: 'MAHA RESERVE', x: 600, y: 270, fontSize: 82, fontFamily: 'Georgia', bold: true, color: '#451a03', align: 'center' },
        { type: 'text', text: 'SMALL BATCH  •  PREMIUM EDITION', x: 600, y: 375, fontSize: 28, fontFamily: 'Inter', color: '#92400e', letterSpacing: 6, align: 'center' },
        { type: 'text', text: 'NET WT. 250G  |  CRAFTED IN INDIA', x: 600, y: 620, fontSize: 24, fontFamily: 'Inter', color: '#78350f', letterSpacing: 3, align: 'center' }
      ]
    },
    {
      id: 'marketing-banner', category: 'Marketing Banner', name: 'Website Hero Strip', w: 1600, h: 500,
      bg: { type: 'gradient', colors: ['#0f172a', '#1e1b4b', '#4338ca'], angle: 90 },
      elements: [
        { type: 'text', text: 'PRO STUDIO WORKFLOW — ZERO FRICTION', x: 800, y: 215, fontSize: 62, fontFamily: 'Inter', bold: true, color: '#ffffff', align: 'center' },
        { type: 'text', text: 'Non-destructive photo editing, product cutouts & social design in one place', x: 800, y: 305, fontSize: 30, fontFamily: 'Inter', color: '#c7d2fe', align: 'center' }
      ]
    }
  ];

  // Procedural background renderer for Canvas
  function paintBackground(ctx, w, h, bg, loadedImages = {}) {
    if (!bg || bg.type === 'transparent') return;
    ctx.save();
    if (bg.type === 'solid') {
      ctx.fillStyle = bg.color || '#ffffff';
      ctx.fillRect(0, 0, w, h);
    } else if (bg.type === 'gradient') {
      const rad = ((bg.angle ?? 135) * Math.PI) / 180;
      const dx = Math.cos(rad) * w * 0.5;
      const dy = Math.sin(rad) * h * 0.5;
      const grad = ctx.createLinearGradient(w/2 - dx, h/2 - dy, w/2 + dx, h/2 + dy);
      const cols = bg.colors || ['#1e1b4b', '#312e81'];
      cols.forEach((c, i) => grad.addColorStop(i / Math.max(1, cols.length - 1), c));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (bg.type === 'radial') {
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, w * 0.05, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      const cols = bg.colors || ['#ffffff', '#94a3b8'];
      cols.forEach((c, i) => grad.addColorStop(i / Math.max(1, cols.length - 1), c));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (bg.type === 'image') {
      const img = bg.imageObj || (bg.srcKey && loadedImages[bg.srcKey]);
      if (img) {
        const scale = (bg.scale ?? 100) / 100;
        const offX = bg.offsetX ?? 0;
        const offY = bg.offsetY ?? 0;
        const ratio = Math.max(w / img.width, h / img.height) * scale;
        const dw = img.width * ratio, dh = img.height * ratio;
        ctx.drawImage(img, (w - dw) / 2 + offX, (h - dh) / 2 + offY, dw, dh);
      } else {
        ctx.fillStyle = '#18181b';
        ctx.fillRect(0, 0, w, h);
      }
    } else if (bg.type === 'scene') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, bg.top || '#1e293b');
      grad.addColorStop(0.68, bg.bottom || '#0f172a');
      grad.addColorStop(1, bg.top || '#1e293b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      if (bg.scene === 'horizon') {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(0, h * 0.68, w, h * 0.32);
      } else if (bg.scene === 'grid3d') {
        ctx.strokeStyle = 'rgba(99,102,241,0.38)';
        ctx.lineWidth = Math.max(1, w / 600);
        const hy = h * 0.62;
        for (let i = -8; i <= 8; i++) {
          ctx.beginPath(); ctx.moveTo(w / 2 + i * w * 0.06, hy); ctx.lineTo(w / 2 + i * w * 0.24, h); ctx.stroke();
        }
        for (let r = 1; r <= 7; r++) {
          const y = hy + (h - hy) * Math.pow(r / 7, 1.8);
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        }
      } else if (bg.scene === 'stage3d') {
        const g2 = ctx.createRadialGradient(w/2, h*0.72, w*0.04, w/2, h*0.72, w*0.42);
        g2.addColorStop(0, 'rgba(245,158,11,0.45)');
        g2.addColorStop(1, 'rgba(245,158,11,0)');
        ctx.fillStyle = g2;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#27272a';
        ctx.beginPath();
        ctx.ellipse(w/2, h*0.78, w*0.36, h*0.09, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(245,158,11,0.6)';
        ctx.lineWidth = 3;
        ctx.stroke();
      } else if (bg.scene === 'office') {
        ctx.fillStyle = 'rgba(56,189,248,0.08)';
        for (let i = 0; i < 6; i++) {
          ctx.fillRect(w * (0.06 + i * 0.16), h * 0.08, w * 0.11, h * 0.55);
        }
      }
    }
    ctx.restore();
  }

  return {
    SAMPLE_ASSETS,
    SOLID_BACKGROUNDS,
    STUDIO_BACKGROUNDS,
    PRODUCT_PRESETS,
    SOCIAL_TEMPLATES,
    paintBackground
  };
})();
