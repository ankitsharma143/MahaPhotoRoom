/* MAHA PHOTO STUDIO - Automated Unit & Integration Test Suite (Node.js) */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Realistic Canvas 2D pixel-buffer mock with dynamic width/height resizing
function createMockCanvas(initW = 16, initH = 16) {
  let _w = initW, _h = initH;
  const makeBuf = (w, h) => {
    const b = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < b.length; i += 4) { b[i] = 128; b[i+1] = 128; b[i+2] = 128; b[i+3] = 255; }
    return b;
  };
  const canvas = {
    _data: makeBuf(initW, initH),
    get width() { return _w; },
    set width(v) { _w = Math.max(1, v | 0); canvas._data = makeBuf(_w, _h); },
    get height() { return _h; },
    set height(v) { _h = Math.max(1, v | 0); canvas._data = makeBuf(_w, _h); },
    toDataURL: (mime = 'image/png') => `data:${mime};base64,MOCK`,
    getContext: () => ({
      drawImage: (src) => {
        if (src && src._data && src._data.length === canvas._data.length) {
          canvas._data.set(src._data);
        }
      },
      getImageData: () => ({ data: new Uint8ClampedArray(canvas._data), width: _w, height: _h }),
      putImageData: (img) => { canvas._data.set(img.data); },
      clearRect: () => { canvas._data.fill(0); },
      fillRect: () => {},
      save: () => {}, restore: () => {}, translate: () => {}, rotate: () => {}, scale: () => {}
    })
  };
  return canvas;
}

const sandbox = {
  window: {},
  console,
  Math, Date, JSON, Array, Object, Number, String, Boolean, Uint8ClampedArray, Uint8Array, Int32Array, Float32Array, Uint32Array, Promise, ArrayBuffer, DataView, TextEncoder, atob: (s) => Buffer.from(s, 'base64').toString('binary'), Blob: class Blob { constructor(parts, opts) { this.parts = parts; this.type = opts?.type; } },
  localStorage: (() => {
    const m = {};
    return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => delete m[k] };
  })(),
  document: {
    createElement: (tag) => tag === 'canvas' ? createMockCanvas(16, 16) : {}
  }
};
sandbox.window = sandbox;
vm.createContext(sandbox);

const root = path.join(__dirname, '..');
for (const f of ['src/js/icons.js', 'src/js/engine.js', 'src/js/ai-modules.js', 'src/js/templates.js', 'src/js/layers.js', 'src/js/storage.js', 'src/js/pro-tools.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
}

const results = [];
async function runTest(name, fn) {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
    console.log(`[PASS] ${name}`);
  } catch (err) {
    results.push({ name, status: 'FAIL', error: err.message });
    console.error(`[FAIL] ${name}: ${err.message}`);
  }
}

(async () => {
  const E = sandbox.MahaEngine;
  const A = sandbox.MahaAI;
  const T = sandbox.MahaTemplates;
  const L = sandbox.MahaLayers;
  const S = sandbox.MahaStorage;

  await runTest('Pixel Engine: Curves LUT identity and S-curve bounds', () => {
    const idLut = E.buildCurveLUT([[0,0],[128,128],[255,255]]);
    assert.strictEqual(idLut[0], 0);
    assert.strictEqual(idLut[128], 128);
    assert.strictEqual(idLut[255], 255);
    const sCurve = E.buildCurveLUT([[0,0],[64,40],[192,220],[255,255]]);
    assert.ok(sCurve[64] < 64 && sCurve[192] > 192);
  });

  await runTest('Pixel Engine: RGB <-> HSL round-trip accuracy', () => {
    const [h, s, l] = E.rgbToHsl(220, 80, 40);
    const [r, g, b] = E.hslToRgb(h, s, l);
    assert.ok(Math.abs(r - 220) <= 2 && Math.abs(g - 80) <= 2 && Math.abs(b - 40) <= 2);
  });

  await runTest('Pixel Engine: Brightness, Exposure & Color Grading mutate actual pixels', () => {
    const src = createMockCanvas(16, 16);
    const adj = E.defaultAdjustments();
    adj.brightness = 40;
    adj.red = 25;
    adj.grading = { ...E.GRADING_PRESETS.tealOrange.apply(), preset: 'tealOrange' };
    const out = E.processCanvas(src, adj);
    assert.ok(out._data[0] > 170, `Expected brightened red channel > 170, got ${out._data[0]}`);
  });

  await runTest('AI Engine: On-Device Background Removal creates real PNG transparency', () => {
    const src = createMockCanvas(20, 20);
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 20; x++) {
        const i = (y * 20 + x) * 4;
        const isSubject = x >= 6 && x <= 13 && y >= 6 && y <= 13;
        src._data[i] = isSubject ? 30 : 255;
        src._data[i+1] = isSubject ? 30 : 255;
        src._data[i+2] = isSubject ? 30 : 255;
        src._data[i+3] = 255;
      }
    }
    const out = A.removeBackgroundLocal(src, { tolerance: 30, feather: 0 });
    assert.strictEqual(out._data[3], 0, 'Corner background pixel must be transparent (alpha=0)');
    const centerIdx = (10 * 20 + 10) * 4;
    assert.strictEqual(out._data[centerIdx + 3], 255, 'Center subject pixel must remain opaque (alpha=255)');
  });

  await runTest('AI Engine: Object Removal Inpaint fills masked hole from surrounding pixels', () => {
    const src = createMockCanvas(12, 12);
    for (let i = 0; i < src._data.length; i += 4) { src._data[i] = 200; src._data[i+1] = 100; src._data[i+2] = 50; src._data[i+3] = 255; }
    const hole = (6 * 12 + 6) * 4;
    src._data[hole] = 0; src._data[hole+1] = 0; src._data[hole+2] = 0;
    const mask = new Uint8Array(144);
    mask[6 * 12 + 6] = 1;
    const out = A.removeObjectInpaint(src, mask);
    assert.ok(out._data[hole] > 180 && out._data[hole+1] > 85, `Expected inpainted hole ~(200,100), got (${out._data[hole]},${out._data[hole+1]})`);
  });

  await runTest('AI Engine: Cloud Image Generation never fakes output when API key is missing', async () => {
    const res = await A.generateImageCloud('luxury watch on marble');
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.requiresApi, true);
  });

  await runTest('Templates: Product (Amazon/Flipkart) & Social Media (10 formats) coverage', () => {
    assert.ok(T.PRODUCT_PRESETS.some(p => p.platform === 'Amazon' && p.w === 2000));
    assert.ok(T.PRODUCT_PRESETS.some(p => p.platform === 'Flipkart' && p.w === 1600));
    assert.ok(T.SOCIAL_TEMPLATES.length >= 10);
    assert.ok(T.STUDIO_BACKGROUNDS.length >= 12);
  });

  await runTest('Layers & Storage: Project Save, Reopen, Delete & Copy/Paste Style', async () => {
    const doc = {
      id: 'test_proj_1', name: 'Test Project', width: 1080, height: 1080,
      background: { type: 'solid', color: '#ffffff' },
      adjustments: E.defaultAdjustments(),
      layers: [L.createTextLayer({ text: 'MAHA' }, 1080, 1080)]
    };
    const ser = L.serializeDocument(doc);
    await S.saveProject(ser);
    const list = await S.listProjects();
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].name, 'Test Project');
    await S.deleteProject('test_proj_1');
    assert.strictEqual((await S.listProjects()).length, 0);

    const style = E.defaultAdjustments(); style.vibrance = 44;
    S.copyStyle(style);
    assert.strictEqual(S.pasteStyle().vibrance, 44);
  });

  const P = sandbox.MahaPro;
  await runTest('Pro Converter: Binary BMP & 300-DPI PDF encoders produce valid file headers', () => {
    const src = createMockCanvas(8, 8);
    const bmp = P.canvasToBmpBytes(src);
    assert.strictEqual(bmp[0], 0x42); assert.strictEqual(bmp[1], 0x4d); // 'BM'
    const pdf = P.canvasToPdfBytes(src, 300, 0.92);
    const head = Buffer.from(pdf.slice(0, 8)).toString('ascii');
    assert.strictEqual(head, '%PDF-1.4');
  });

  await runTest('Pro Converter: Zero-Dependency ZIP writer produces valid PK header', () => {
    const z = P.createZipBlob([{ name: 'test.txt', data: new Uint8Array([65, 66, 67]) }]);
    assert.strictEqual(z.type, 'application/zip');
    assert.strictEqual(z.parts[0][0], 0x50); assert.strictEqual(z.parts[0][1], 0x4b); // 'PK'
  });

  await runTest('Pro Color: 3D .CUBE LUT parser & trilinear interpolation', () => {
    const cube = 'TITLE "Test LUT"\nLUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n';
    const lut = P.parseCubeLut(cube);
    assert.strictEqual(lut.size, 2);
    assert.strictEqual(lut.name, 'Test LUT');
    const out = P.apply3DLutToCanvas(createMockCanvas(4, 4), lut, 100);
    assert.ok(out._data[0] >= 120 && out._data[0] <= 136);
  });

  const failed = results.filter(r => r.status === 'FAIL');
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  if (failed.length) process.exit(1);
})();
