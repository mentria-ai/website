import * as THREE from 'three';
import { decodePng16 } from './png16.js';
import { createCompressor, compressedTexture } from './perf.js';
import { LIGHT_GLSL, createTerrainMaterial, initTerrainShader, terrainShaderQuality } from './terrain-shader.js';


const LOD_STEPS = [
  { d: 170, n: 256 },
  { d: 560, n: 128 },
  { d: 1250, n: 64 },
  { d: 2600, n: 32 },
  { d: 5200, n: 16 },
  { d: Infinity, n: 8 }
];
const FINE_LOAD = 1800;
const PATCH_LOAD = 900;
const PATCH_DROP = 1500;
const PATCH_STEP = [4, 2, 1];
const FINE_DROP = 3000;
const TIERS = [
  { lod: 0.62, hi: 560, ultra: 0, maxHi: 6, maxUltra: 0, detail: 0.7, aniso: 4, close: 0 },
  { lod: 0.82, hi: 850, ultra: 260, maxHi: 12, maxUltra: 2, detail: 0.85, aniso: 8, close: 45 },
  { lod: 1.0, hi: 1150, ultra: 480, maxHi: 22, maxUltra: 8, detail: 1.0, aniso: 16, close: 90 }
];
const ROCK_TILE = { macro: 16, ledge: 30, close: 4.5 };
const ROCK_KEYS = ['macro', 'ledge', 'close'];
const BLOCK_RINGS = [
  null,
  { load: 420, rings: [[120, 2, 0, 0], [Infinity, 4, 0, 0]] },
  { load: 600, rings: [[100, 1, 1.5, 1.6], [300, 2, 0, 0], [Infinity, 4, 0, 0]] }
];
const BLOCK_BASE = '4:0';
function freeArray() { this.array = null; }
function byDist(a, b) { return a.dist - b.dist; }
for (const T of BLOCK_RINGS) if (T) for (const r of T.rings) r.key = r[1] + ':' + r[2];
const PATCH_Q0_RING = [Infinity, 4, 0, 0];
PATCH_Q0_RING.key = '4:0';
const QUICK_RING = [0, 2, 0, 0];
QUICK_RING.key = '2:0';
const AHEAD_S = 5;
const HINT_FINE = 400;
const HINT_BLOCK = 60;
const HINT_PATCH = 40;

function encodeNormals(h, n, spacing, radius) {
  const out = new Uint8Array(n * n * 4);
  const tmp = new Float32Array(n * n);
  const mean = new Float32Array(n * n);
  const span = 2 * radius + 1;
  for (let j = 0; j < n; j++) {
    const row = j * n;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = -radius; k <= radius; k++) s += h[row + Math.min(n - 1, Math.max(0, i + k))];
      tmp[row + i] = s / span;
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = -radius; k <= radius; k++) s += tmp[Math.min(n - 1, Math.max(0, j + k)) * n + i];
      mean[j * n + i] = s / span;
    }
  }
  const cavScale = 26 / Math.max(1, spacing * radius * 0.5);
  for (let j = 0; j < n; j++) {
    const j0 = j > 0 ? j - 1 : j, j1 = j < n - 1 ? j + 1 : j;
    for (let i = 0; i < n; i++) {
      const i0 = i > 0 ? i - 1 : i, i1 = i < n - 1 ? i + 1 : i;
      const gx = (h[j * n + i1] - h[j * n + i0]) / ((i1 - i0) * spacing);
      const gz = (h[j1 * n + i] - h[j0 * n + i]) / ((j1 - j0) * spacing);
      const l = Math.hypot(gx, 1, gz);
      const k = (j * n + i) * 4;
      out[k] = Math.round((-gx / l * 0.5 + 0.5) * 255);
      out[k + 1] = Math.round((-gz / l * 0.5 + 0.5) * 255);
      const cav = (h[j * n + i] - mean[j * n + i]) * cavScale;
      out[k + 2] = Math.max(0, Math.min(255, Math.round(128 + cav)));
      out[k + 3] = 255;
    }
  }
  return out;
}

function dataTexture(data, w, h, format, opts = {}) {
  const t = new THREE.DataTexture(data, w, h, format, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = opts.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = opts.aniso || 1;
  t.unpackAlignment = 1;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

function noiseTexture(n, seed) {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = new Uint8Array(n * n * 4);
  const octs = [[[4, 1], [8, 0.5], [16, 0.25], [32, 0.12]], [[8, 1], [16, 0.5], [32, 0.25], [64, 0.1]], [[4, 1], [8, 0.6], [16, 0.3], [32, 0.15]], [[8, 1], [16, 0.6], [32, 0.35], [64, 0.15]]];
  const val = new Float32Array(n * n);
  const idx = new Uint32Array(n * n);
  for (let c = 0; c < 4; c++) {
    val.fill(0);
    for (const [f, amp] of octs[c]) {
      const g = new Float32Array(f * f);
      for (let i = 0; i < g.length; i++) g[i] = rnd();
      const k = n / f;
      for (let y = 0; y < n; y++) {
        const fy = y / k, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
        const y0 = (iy % f) * f, y1 = ((iy + 1) % f) * f;
        for (let x = 0; x < n; x++) {
          const fx = x / k, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
          const x0 = ix % f, x1 = (ix + 1) % f;
          const top = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * sx;
          const bot = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * sx;
          val[y * n + x] += (top + (bot - top) * sy) * amp;
        }
      }
    }
    for (let i = 0; i < idx.length; i++) idx[i] = i;
    idx.sort((p, q) => val[p] - val[q]);
    for (let r = 0; r < idx.length; r++) out[idx[r] * 4 + c] = Math.min(255, Math.floor(r * 256 / idx.length));
  }
  return dataTexture(out, n, n, THREE.RGBAFormat, { repeat: true, aniso: 4 });
}

const tileCache = { map: new Map(), bytes: 0, max: 40e6, hits: 0, misses: 0, flight: new Map() };

function fetchBlob(url) {
  const hit = tileCache.map.get(url);
  if (hit) {
    tileCache.map.delete(url);
    tileCache.map.set(url, hit);
    tileCache.hits++;
    return Promise.resolve(hit);
  }
  const busy = tileCache.flight.get(url);
  if (busy) { tileCache.hits++; return busy; }
  const p = fetchBlobNet(url);
  tileCache.flight.set(url, p);
  const done = () => { if (tileCache.flight.get(url) === p) tileCache.flight.delete(url); };
  p.then(done, done);
  return p;
}

async function fetchBlobNet(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  const blob = await r.blob();
  tileCache.misses++;
  tileCache.map.set(url, blob);
  tileCache.bytes += blob.size;
  while (tileCache.bytes > tileCache.max && tileCache.map.size > 1) {
    const [k, v] = tileCache.map.entries().next().value;
    tileCache.map.delete(k);
    tileCache.bytes -= v.size;
  }
  return blob;
}

async function fetchBitmap(url, flip) {
  const blob = await fetchBlob(url);
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(blob, { imageOrientation: flip ? 'flipY' : 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch (_) {}
  }
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  await img.decode();
  return img;
}

function pixels(img) {
  const w = img.width, h = img.height;
  const cv = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, w, h).data;
}

export class Terrain {
  constructor(scene, base, env) {
    this.scene = scene;
    this.base = base;
    this.env = env;
    this.group = new THREE.Group();
    this.group.name = 'terrain';
    scene.add(this.group);
    this.indexCache = new Map();
    this.buildQueue = [];
    this.loading = 0;
    this.imgLoading = 0;
    this.textureLoader = new THREE.TextureLoader();
    this.maxAniso = 8;
    this.quality = 2;
    this.tier = TIERS[2];
    this.lodScale = 1;
    this.materials = new Set();
    this.counts = { hi: 0, ultra: 0, relief: 0 };
    this.rockTexList = [];
    this.patches = [];
    this.patchCount = 0;
    this.blocksOn = true;
    this.blocks = [];
    this.blockGrid = new Map();
    this.blockCount = 0;
    this.blockVersion = 0;
    this.blockBusy = 0;
    this.meshBusy = 0;
    this.worker = null;
    this.ioWorker = null;
    this.jobs = new Map();
    this.jid = 0;
    this.uploads = [];
    this.vel = new THREE.Vector3();
    this.ahead = new THREE.Vector3();
    this.hintOn = false;
    this.hintP = new THREE.Vector3();
    this.hintT = 0;
    this.hintWait = false;
    this.hintWarm = false;
    this.wetT = 0;
    this.lastCam = null;
    this.lastT = 0;
    this.heightVersion = 0;
    this.inflight = [0, 0, 0];
    this.blankRelief = dataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
    this.shared = {
      shadeMap: { value: null },
      detailMap: { value: null },
      worldOrigin: { value: new THREE.Vector2() },
      worldSize: { value: 1 },
      detailGain: { value: 1 },
      skyAmbient: env.skyAmbient || { value: new THREE.Color(0.6, 0.65, 0.74) },
      groundBounce: env.groundBounce || { value: new THREE.Color(0.3, 0.28, 0.22) },
      rockScale: { value: new THREE.Vector4(1 / ROCK_TILE.macro, 1 / ROCK_TILE.ledge, 1 / ROCK_TILE.close, 60) },
      limeGrey: { value: new THREE.Color(0.28, 0.277, 0.27) },
      limeWarm: { value: new THREE.Color(0.34, 0.31, 0.26) },
      limeStreak: { value: new THREE.Color(0.32, 0.315, 0.31) },
      noiseMap: { value: noiseTexture(256, 7) }
    };
    const flatC = dataTexture(new Uint8Array([55, 55, 55, 255]), 1, 1, THREE.RGBAFormat);
    const flatN = dataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
    this.rock = {};
    for (const k of ROCK_KEYS) {
      this.rock[k + 'C'] = { value: flatC };
      this.rock[k + 'N'] = { value: flatN };
    }
  }

  async init(renderer) {
    this.renderer = renderer;
    this.maxAniso = renderer.capabilities.getMaxAnisotropy();
    this.bc1 = null;
    try { const c = createCompressor({ workers: 2 }); if (c.supported(renderer) && !/[?&]bc1=0/.test(location.search)) this.bc1 = c; else c.dispose(); } catch (_) { this.bc1 = null; }
    const meta = await (await fetch(this.base + 'meta.json')).json();
    this.meta = meta;
    this.half = meta.sizeM / 2;
    this.scaleH = (meta.hMax - meta.hMin) / 65535;
    this.hiSet = new Set(meta.hi ? meta.hi.chunks : []);
    this.ultraSet = new Set(meta.ultra ? meta.ultra.chunks : []);
    this.reliefSet = new Set(meta.relief ? meta.relief.chunks : []);
    this.shared.worldOrigin.value.set(-this.half, -this.half);
    this.shared.worldSize.value = meta.sizeM;
    this.shadeData = null;
    this.shared.shadeMap.value = dataTexture(new Uint8Array([255, 255]), 1, 1, THREE.RGFormat);
    const [coarse, coarseTex] = await Promise.all([
      fetch(this.base + 'h_coarse.png').then((r) => r.arrayBuffer()).then(decodePng16),
      this.loadPhotoTexture(this.base + 'img_coarse.webp'),
      this.loadDetail()
    ]);
    this.rockReady = this.loadRock();
    this.coarseN = coarse.width;
    this.coarseStep = meta.coarse.spacingM;
    this.coarseH = new Float32Array(coarse.data.length);
    const cBase = meta.coarse.hBase != null ? meta.coarse.hBase : meta.hMin, cStep = meta.coarse.hStep || this.scaleH;
    for (let i = 0; i < coarse.data.length; i++) this.coarseH[i] = cBase + coarse.data[i] * cStep;
    this.coarseTex = coarseTex;
    this.commitTexture(coarseTex, true);
    const cn = encodeNormals(this.coarseH, this.coarseN, this.coarseStep, 2);
    this.coarseNormal = dataTexture(cn, this.coarseN, this.coarseN, THREE.RGBAFormat, { aniso: 4 });
    this.commitTexture(this.coarseNormal, true);
    this.coarseNormalData = cn;
    this.coarseMat = this.makeMaterial(this.coarseTex, this.coarseNormal, this.coarseN, -this.half, -this.half, meta.sizeM);
    this.coarseMat.defines.TS_FAR = 1;
    this.farMaskData = new Uint8Array(meta.chunks * meta.chunks);
    this.farMask = new THREE.DataTexture(this.farMaskData, meta.chunks, meta.chunks, THREE.RedFormat, THREE.UnsignedByteType);
    this.farMask.minFilter = this.farMask.magFilter = THREE.NearestFilter;
    this.farMask.needsUpdate = true;
    this.farMat = this.makeMaterial(this.coarseTex, this.coarseNormal, this.coarseN, -this.half, -this.half, meta.sizeM);
    this.farMat.defines.FAR = 1;
    this.farMat.defines.TS_FAR = 1;
    this.farMat.uniforms.farMask = { value: this.farMask };
    this.farMat.uniforms.farGrid = { value: new THREE.Vector3(this.half, meta.chunkM, meta.chunks) };
    this.buildFarField();
    this.chunks = [];
    const n = meta.chunks;
    for (let cy = 0; cy < n; cy++) {
      for (let cx = 0; cx < n; cx++) {
        const x0 = -this.half + cx * meta.chunkM;
        const z0 = this.half - meta.chunkM - cy * meta.chunkM;
        const name = cx + '_' + cy;
        this.chunks.push({ cx, cy, name, x0, z0, size: meta.chunkM, fine: null, fineState: 'none', mesh: null, lod: 0, wantLod: 0, mat: null, queued: false, img: 0, wantImg: 0, imgBusy: false, texHi: null, texUltra: null, hasHi: this.hiSet.has(name), hasUltra: this.ultraSet.has(name), hasRelief: this.reliefSet.has(name), texRelief: null, hy: 0 });
      }
    }
    for (const ch of this.chunks) {
      ch.hy = this.heightCoarse(ch.x0 + ch.size / 2, ch.z0 + ch.size / 2);
      [ch.hLo, ch.hHi] = this.coarseRange(ch.x0, ch.z0, ch.size);
    }
    const hasBlocks = !!(meta.blocks && meta.blocks.list && meta.blocks.list.length);
    this.patches = [...(meta.exits || []), ...(hasBlocks ? [] : meta.walls || [])].map((e) => {
      const p = Object.assign({}, e, { sp: e.size / e.n, state: 'none', active: false, mesh: null, hts: null, mat: null, tex: null, ntex: null, step: 0, dist: Infinity, chunks: [], meshes: new Map(), pending: new Set(), ver: 0, want: '', showKey: '' });
      const eps = 0.01;
      for (const ch of this.chunks) {
        if (ch.x0 < p.x0 + p.size - eps && ch.x0 + ch.size > p.x0 + eps && ch.z0 < p.z0 + p.size - eps && ch.z0 + ch.size > p.z0 + eps) p.chunks.push(ch);
      }
      p.hy = this.heightCoarse(p.x0 + p.size / 2, p.z0 + p.size / 2);
      [p.hLo, p.hHi] = this.coarseRange(p.x0, p.z0, p.size);
      for (const ch of p.chunks) (ch.patchList || (ch.patchList = [])).push(p);
      return p;
    });
    this.createWorker();
    const cnd = this.coarseNormalData;
    this.coarseNormalData = null;
    if (cnd && this.bc1 && this.worker) {
      this.post({ type: 'pack', data: cnd, n: this.coarseN }, [cnd.buffer], (r) => {
        if (!r || !r.nbc || !this.coarseMat) return;
        const old = this.coarseNormal;
        const t = this.normalTexture(r, this.coarseN);
        this.commitTexture(t);
        for (const m of [this.coarseMat, this.farMat]) if (m) { m.uniforms.nmap.value = t; if (m.uniforms.nTex) m.uniforms.nTex.value = r.nbc.w; }
        this.coarseNormal = t;
        old.dispose();
      });
    }
    this.shadeReady = this.loadShade();
    if (hasBlocks) this.initBlocks(meta.blocks);
    this.setQuality(this.quality);
    this.shaderReady = Promise.resolve().then(() => initTerrainShader(this, renderer)).catch((e) => { console.warn('terrain-shader: ' + (e && e.message)); });
  }

  async loadShade() {
    const s = this.meta.shade;
    if (s && (this.ioWorker || this.worker) && typeof OffscreenCanvas === 'function') {
      try {
        const blobs = await Promise.all(s.files.map((f) => fetchBlob(this.base + f)));
        let rgtc = false;
        try { rgtc = !!(this.renderer && this.renderer.extensions.has('EXT_texture_compression_rgtc')); } catch (_) { rgtc = false; }
        const r = await new Promise((resolve) => this.post({ type: 'rg8', blobs, rgtc }, null, resolve));
        if (r && r.data) {
          this.shadeN = r.w;
          this.shadeData = r.data;
          let t = null;
          if (r.rgtc && r.rgtc.length) {
            t = new THREE.CompressedTexture(r.rgtc, r.w, r.h, THREE.RED_GREEN_RGTC2_Format, THREE.UnsignedByteType);
            t.colorSpace = THREE.NoColorSpace;
            t.minFilter = THREE.LinearMipmapLinearFilter;
            t.magFilter = THREE.LinearFilter;
            t.generateMipmaps = false;
            t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
            t.anisotropy = 4;
            t.flipY = false;
            t.needsUpdate = true;
          } else t = dataTexture(r.data, r.w, r.h, THREE.RGFormat, { aniso: 4 });
          this.commitTexture(t, true);
          this.shared.shadeMap.value = t;
          return;
        }
      } catch (_) {}
    }
    if (s) {
      try {
        const [sun, ao] = await Promise.all(s.files.map((f) => fetchBitmap(this.base + f, false)));
        const a = pixels(sun), b = pixels(ao);
        const n = sun.width;
        const rg = new Uint8Array(n * n * 2);
        for (let i = 0, k = 0; i < n * n; i++, k += 4) { rg[2 * i] = a[k]; rg[2 * i + 1] = b[k]; }
        if (sun.close) sun.close();
        if (ao.close) ao.close();
        this.shadeN = n;
        this.shadeData = rg;
        this.shared.shadeMap.value = dataTexture(rg, n, n, THREE.RGFormat, { aniso: 4 });
        return;
      } catch (_) {}
    }
    this.shadeData = null;
    this.shared.shadeMap.value = dataTexture(new Uint8Array([255, 255]), 1, 1, THREE.RGFormat);
  }

  async loadDetail() {
    const dm = this.meta.detail;
    const root = this.base.replace(/terrain\/[^/]+\/$/, 'textures/terrain/');
    let rgba = null, size = 1;
    if (dm) {
      try {
        const imgs = await Promise.all(dm.files.map((f) => fetchBitmap(root + f, false)));
        size = imgs[0].width;
        rgba = new Uint8Array(size * size * 4);
        imgs.forEach((img, c) => {
          const p = pixels(img);
          for (let i = 0; i < size * size; i++) rgba[i * 4 + c] = p[i * 4];
          if (img.close) img.close();
        });
      } catch (_) { rgba = null; }
    }
    if (!rgba) { size = 1; rgba = new Uint8Array([128, 128, 128, 128]); }
    this.shared.detailMap.value = dataTexture(rgba, size, size, THREE.RGBAFormat, { repeat: true, aniso: this.maxAniso });
  }

  async loadRock() {
    const rm = this.meta.rock;
    if (!rm) return false;
    const root = this.base.replace(/terrain\/[^/]+\/$/, 'textures/terrain/');
    const jobs = [];
    for (const k of ROCK_KEYS) {
      const set = rm[k];
      if (!set) continue;
      for (const [suffix, file, linear] of [['C', set.c, false], ['N', set.n, true]]) {
        jobs.push((linear && k === 'close' ? this.loadBitmapTexture(root + file, true) : this.loadRockTexture(root + file, linear)).then((t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.anisotropy = Math.min(this.maxAniso, this.tier.aniso);
          this.commitTexture(t, true);
          this.rock[k + suffix].value = t;
          this.rockTexList.push(t);
        }).catch(() => {}));
      }
    }
    await Promise.all(jobs);
    return true;
  }

  initBlocks(bm) {
    const size = bm.size;
    this.blockSize = size;
    for (const e of bm.list) {
      const b = { id: e.id, x0: e.x0, z0: e.z0, size, n: bm.n, hBase: e.hBase, hStep: e.hStep, file: (bm.dir || 'block/') + e.id + '.png', state: 'none', hts: null, meshes: new Map(), shown: null, cut: false, mat: null, dist: Infinity, want: null, pending: new Set(), dispT: 0 };
      b.ch = this.chunkAt(e.x0 + size / 2, e.z0 + size / 2);
      if (!b.ch) continue;
      b.req = this.patches.filter((p) => p.x0 < b.x0 + size && p.x0 + p.size > b.x0 && p.z0 < b.z0 + size && p.z0 + p.size > b.z0);
      b.holes = b.req.map((p) => [p.x0, p.z0, p.size]);
      [b.hLo, b.hHi] = this.coarseRange(b.x0, b.z0, size);
      (b.ch.blocks || (b.ch.blocks = [])).push(b);
      this.blocks.push(b);
      this.blockGrid.set(this.blockKey(b.x0 + 1, b.z0 + 1), b);
    }
  }

  createWorker() {
    if (typeof Worker !== 'function') return;
    const make = () => {
      const w = new Worker(new URL('./terrain-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (ev) => this.onWorker(ev.data);
      w.onerror = () => this.workerFailed(w);
      return w;
    };
    try {
      this.worker = make();
      this.post({ type: 'coarse', h: this.coarseH, n: this.coarseN, step: this.coarseStep, half: this.half }, null, () => {});
      this.ioWorker = make();
      this.ioWorker.postMessage({ type: 'coarse', h: this.coarseH, n: this.coarseN, step: this.coarseStep, half: this.half });
    } catch (_) {
      if (!this.worker) this.worker = null;
      this.ioWorker = null;
    }
  }

  decodeGrid(buf, hBase, hStep, spacing, radius, steepDh) {
    if (this.worker) {
      return new Promise((resolve, reject) => {
        this.post({ type: 'grid', buf, hBase, hStep, spacing, radius, steepDh, bc1: !!this.bc1 }, null, (r) => {
          if (r.error === 'worker') resolve(null);
          else if (r.error) reject(new Error(r.error));
          else resolve(r);
        });
      }).then((r) => r || this.decodeGridMain(buf, hBase, hStep, spacing, radius, steepDh));
    }
    return this.decodeGridMain(buf, hBase, hStep, spacing, radius, steepDh);
  }

  async decodeGridMain(buf, hBase, hStep, spacing, radius, steepDh) {
    const png = await decodePng16(buf);
    const n = png.width;
    const f = new Float32Array(png.data.length);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < f.length; i++) { const v = hBase + png.data[i] * hStep; f[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    let steep = 0;
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = f[j * n + i], b = f[j * n + i + 1], c = f[(j + 1) * n + i + 1], e = f[(j + 1) * n + i];
        if (Math.max(a, b, c, e) - Math.min(a, b, c, e) > steepDh) steep++;
      }
    }
    return { f, n, lo, hi, steep, normals: encodeNormals(f, n, spacing, radius) };
  }

  workerFailed(w) {
    if (w === this.ioWorker) this.ioWorker = null;
    else this.worker = null;
    for (const [id, j] of this.jobs) if (j.w === w) { this.jobs.delete(id); j.cb({ error: 'worker' }); }
  }

  post(job, transfer, cb) {
    const w = (job.type === 'grid' || job.type === 'r8' || job.type === 'rg8' || job.type === 'chunk') && this.ioWorker ? this.ioWorker : this.worker;
    if (!w) { cb({ error: 'worker' }); return; }
    job.jid = ++this.jid;
    this.jobs.set(job.jid, { cb, w });
    w.postMessage(job, transfer || []);
  }

  onWorker(d) {
    const j = this.jobs.get(d.jid);
    if (!j) return;
    this.jobs.delete(d.jid);
    j.cb(d);
  }

  blockKey(x, z) {
    return Math.floor((x + this.half) / this.blockSize) * 4096 + Math.floor((z + this.half) / this.blockSize);
  }

  blockAt(x, z) {
    const b = this.blockGrid.get(this.blockKey(x, z));
    return b && b.hts ? b : null;
  }

  heightBlock(b, x, z) {
    const N = b.n + 1, sp = b.size / b.n;
    const fx = Math.min(Math.max((x - b.x0) / sp, 0), b.n - 0.001);
    const fz = Math.min(Math.max((z - b.z0) / sp, 0), b.n - 0.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const h = b.hts;
    const a = h[j * N + i], c1 = h[j * N + i + 1], c2 = h[(j + 1) * N + i], d = h[(j + 1) * N + i + 1];
    return a + (c1 - a) * u + (c2 - a) * v + (a - c1 - c2 + d) * u * v;
  }

  setWalls(on) {
    this.blocksOn = !!on;
    if (this.chunks) for (const ch of this.chunks) if (ch.blocks && ch.lod === LOD_STEPS[0].n) ch.lod = -1;
  }

  setRelief(amp, slice) {
    const T = BLOCK_RINGS[2];
    const r = T.rings[0];
    if (amp != null) r[3] = Math.max(0, +amp);
    if (slice != null) r[2] = Math.max(0.5, +slice);
    r.key = r[1] + ':' + r[2] + ':' + r[3];
    for (const b of this.blocks) {
      for (const [k, m] of b.meshes) if (k.split(':').length > 2 || +k.split(':')[1] > 0) { if (m !== b.shown) { m.geometry.dispose(); b.meshes.delete(k); } }
    }
    for (const p of this.patches) {
      for (const [k, m] of p.meshes) if (k.split(':').length > 2 || +k.split(':')[1] > 0) { if (m !== p.mesh) { m.geometry.dispose(); p.meshes.delete(k); } }
    }
    return { amp: r[3], slice: r[2] };
  }

  blockRing(b) {
    const T = BLOCK_RINGS[this.quality];
    if (!T) return null;
    for (const r of T.rings) if (b.dist < r[0] + (b.showKey === r[1] + ':' + r[2] ? 20 : 0)) return r;
    return T.rings[T.rings.length - 1];
  }

  blockEligible(b) {
    if (!this.blocksOn || !BLOCK_RINGS[this.quality] || b.state !== 'ready' || !b.meshes.size) return false;
    for (const p of b.req) if (!p.active) return false;
    return true;
  }

  loadBlock(b, ring, hint) {
    b.state = 'loading';
    this.blockBusy++;
    const ch = b.ch;
    fetchBlob(this.base + b.file).then((bl) => bl.arrayBuffer()).then((buf) => {
      if (b.state !== 'loading' || !ch.fine) { this.blockBusy--; if (b.state === 'loading') b.state = 'none'; return; }
      const meshes = hint && b.dist > 260 ? [] : [{ step: 4, slice: 0, amp: 0 }];
      if (ring && ring[1] !== 4 && meshes.length) meshes.push({ step: 2, slice: 0, amp: 0 });
      this.post({ type: 'block', key: b.id, buf, n: b.n, size: b.size, x0: b.x0, z0: b.z0, hBase: b.hBase, hStep: b.hStep, fine: ch.fine, cx0: ch.x0, cz0: ch.z0, csize: ch.size, holes: b.holes, meshes, sun: this.sunArray() }, [buf], (r) => this.onBlock(b, r));
    }).catch(() => { this.blockBusy--; b.state = 'failed'; });
  }

  onBlock(b, r) {
    this.blockBusy--;
    if (r.error) { if (b.state === 'loading') b.state = r.error === 'worker' ? 'none' : 'failed'; return; }
    if (b.state !== 'loading') { this.post({ type: 'drop', key: b.id }, null, () => {}); return; }
    b.hts = r.hts;
    b.state = 'ready';
    this.blockCount++;
    this.blockVersion++;
    for (const m of r.meshes) b.meshes.set(m.step + ':' + m.slice, this.blockGeometry(m));
    if (b.ch.lod === LOD_STEPS[0].n) b.ch.lod = -1;
  }

  requestBlockMesh(b, ring) {
    const key = ring.key || ring[1] + ':' + ring[2];
    b.pending.add(key);
    this.meshBusy++;
    this.post({ type: 'blockMesh', key: b.id, step: ring[1], slice: ring[2], amp: ring[3], holes: b.holes, sun: this.sunArray() }, null, (r) => {
      this.meshBusy--;
      b.pending.delete(key);
      if (r.error || b.state !== 'ready' || !r.meshes) return;
      const old = b.meshes.get(key);
      if (old && old !== b.shown) old.geometry.dispose();
      b.meshes.set(key, this.blockGeometry(r.meshes[0]));
    });
  }

  sunArray() {
    const v = this.env.sunDir && this.env.sunDir.value;
    if (!v) return null;
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return [v.x / l, v.y / l, v.z / l];
  }

  blockGeometry(m) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
    if (m.disp) geo.setAttribute('disp', new THREE.BufferAttribute(m.disp, 3));
    geo.setAttribute('wallN', new THREE.BufferAttribute(m.wn, 3, true));
    geo.setAttribute('wallW', new THREE.BufferAttribute(m.ww, 1, true));
    geo.setAttribute('skirt', new THREE.BufferAttribute(m.skirt, 1, true));
    geo.setAttribute('occ', new THREE.BufferAttribute(m.occ, 2, true));
    for (const k of ['disp', 'wallN', 'wallW', 'skirt', 'occ']) { const a = geo.attributes[k]; if (a) a.onUpload(freeArray); }
    geo.setIndex(new THREE.BufferAttribute(m.index, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(m.sphere[0], m.sphere[1], m.sphere[2]), m.sphere[3]);
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(m.box[0], m.box[1], m.box[2]), new THREE.Vector3(m.box[3], m.box[4], m.box[5]));
    const mesh = new THREE.Mesh(geo, this.coarseMat);
    mesh.matrixAutoUpdate = false;
    mesh.userData.disp = !!m.disp;
    mesh.userData.tris = m.tris;
    mesh.userData.bytes = m.pos.byteLength + (m.disp ? m.disp.byteLength : 0) + m.wn.byteLength + m.ww.byteLength + m.skirt.byteLength + m.occ.byteLength + m.index.byteLength;
    mesh.name = 'block-' + m.step;
    return mesh;
  }

  blockMaterial(b) {
    const ch = b.ch;
    if (!ch.mat) return null;
    if (!b.mat) {
      const u = ch.mat.uniforms;
      b.mat = this.makeMaterial(u.map.value, ch.normalTex, 257, ch.x0, ch.z0, ch.size);
      b.mat.uniforms.uDisp.value = 1;
      if (b.mat.uniforms.uWallW) b.mat.uniforms.uWallW.value = 1;
    }
    this.syncBlockMat(b);
    return b.mat;
  }

  syncBlockMat(b) {
    const ch = b.ch;
    if (!b.mat || !ch.mat) return;
    const u = ch.mat.uniforms, v = b.mat.uniforms;
    v.map.value = u.map.value;
    v.relief.value = u.relief.value;
    v.reliefOn.value = u.reliefOn.value;
    v.nmap.value = u.nmap.value;
    if (v.nTex && u.nTex) v.nTex.value = u.nTex.value;
  }

  syncBlocks(ch) {
    if (ch.blocks) for (const b of ch.blocks) this.syncBlockMat(b);
  }

  showBlock(b) {
    let mesh = b.meshes.get(b.want);
    if (!mesh) {
      if (b.shown && b.meshes.get(b.showKey) === b.shown) return;
      mesh = b.meshes.get(BLOCK_BASE) || b.meshes.values().next().value;
    }
    if (!mesh || mesh === b.shown) return;
    const mat = this.blockMaterial(b);
    if (!mat) return;
    if (b.shown) this.group.remove(b.shown);
    mesh.material = mat;
    mesh.renderOrder = Math.min(0.48, b.dist * 1e-5);
    this.group.add(mesh);
    if (mesh.userData.disp && !(b.shown && b.shown.userData.disp)) { mat.uniforms.uDisp.value = 0; b.dispT = performance.now(); }
    b.shown = mesh;
    for (const [k, m] of b.meshes) if (m === mesh) b.showKey = k;
  }

  hideBlock(b) {
    if (b.shown) this.group.remove(b.shown);
    b.shown = null;
    b.showKey = '';
  }

  dropBlock(b) {
    this.hideBlock(b);
    for (const m of b.meshes.values()) m.geometry.dispose();
    b.meshes.clear();
    b.pending.clear();
    if (b.mat) { b.mat.dispose(); this.materials.delete(b.mat); b.mat = null; }
    if (b.state === 'ready') { this.blockCount--; this.blockVersion++; this.post({ type: 'drop', key: b.id }, null, () => {}); }
    b.hts = null;
    b.cut = false;
    b.state = 'none';
  }

  hintDist(x0, z0, size) {
    if (!this.hintOn) return Infinity;
    const p = this.hintP;
    return Math.max(x0 - p.x, 0, p.x - (x0 + size), z0 - p.z, p.z - (z0 + size));
  }

  prefetchAt(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !(Math.abs(x) < 7000 && Math.abs(z) < 7000)) { this.hintOn = false; return false; }
    if (!this.hintOn || Math.abs(this.hintP.x - x) > 1 || Math.abs(this.hintP.z - z) > 1) { this.hintT = performance.now(); this.hintWarm = false; }
    this.hintP.set(x, 0, z);
    this.hintOn = true;
    return this.chunks ? this.readyAt(x, z) : false;
  }

  warmHint() {
    this.hintWarm = true;
    const x = this.hintP.x, z = this.hintP.z;
    const ch = this.chunkAt(x, z);
    const urls = [];
    if (ch && ch.fineState === 'none') urls.push('h/' + ch.name + '.png', 'img/' + ch.name + '.webp');
    for (const p of this.patches) if (p.state === 'none' && this.hintDist(p.x0, p.z0, p.size) < HINT_PATCH) urls.push(p.h, p.img);
    if (BLOCK_RINGS[this.quality] && this.blocksOn) for (const b of this.blocks) if (b.state === 'none' && this.hintDist(b.x0, b.z0, b.size) < HINT_BLOCK) urls.push(b.file);
    for (const u of urls) fetchBlob(this.base + u).catch(() => {});
  }

  boxDist(p, x0, z0, size, lo, hi) {
    const dx = Math.max(x0 - p.x, 0, p.x - (x0 + size));
    const dz = Math.max(z0 - p.z, 0, p.z - (z0 + size));
    const dy = Math.max(0, lo - p.y, p.y - hi);
    return Math.sqrt(dx * dx + dz * dz + dy * dy);
  }

  updateBlocks(cam) {
    const T = this.blocksOn ? BLOCK_RINGS[this.quality] : null;
    const now = performance.now();
    let need = null;
    for (const b of this.blocks) {
      b.dist = this.boxDist(cam, b.x0, b.z0, b.size, b.hLo, b.hHi);
      if (b.mat) this.farFor(b.mat, b.dist);
      const dc = Math.min(b.dist, this.boxDist(this.ahead, b.x0, b.z0, b.size, b.hLo, b.hHi) + 40);
      const dh = this.hintDist(b.x0, b.z0, b.size);
      const da = dh < HINT_BLOCK ? Math.min(dc, dh) : dc;
      if (!T) {
        if (b.state === 'ready' && !b.cut) this.dropBlock(b);
        continue;
      }
      const ring = this.blockRing(b);
      if (b.state === 'none') {
        if (da < T.load && b.ch.fineState === 'ready' && this.worker && this.blockBusy < 2 && (!need || da < need.da) && (!this.hintWait || dh < HINT_BLOCK || dc < 200)) need = { b, da, ring, hint: dh < dc };
        continue;
      }
      if (b.state !== 'ready') continue;
      if (b.dist > T.load + 300 && da > T.load + 300 && !b.cut) { this.dropBlock(b); continue; }
      b.want = ring.key;
      const near256 = b.ch.lod === LOD_STEPS[0].n || b.ch.wantLod === LOD_STEPS[0].n;
      if (!b.cut && !near256 && b.meshes.size && b.dist > 260) {
        for (const m of b.meshes.values()) m.geometry.dispose();
        b.meshes.clear();
      }
      if (!b.meshes.has(b.want) && !b.pending.has(b.want) && this.meshBusy < 2 && (b.cut || (near256 && !b.meshes.size))) this.requestBlockMesh(b, b.cut ? ring : [ring[0], ring[1] === 1 ? 2 : ring[1], 0, 0]);
      if (b.cut) this.showBlock(b);
      if (b.shown) b.shown.renderOrder = Math.min(0.48, b.dist * 1e-5);
      if (b.meshes.size > 1) for (const [k, m] of b.meshes) {
        if (k === b.want || m === b.shown || b.meshes.size < 2) continue;
        m.geometry.dispose();
        b.meshes.delete(k);
      }
      if (b.mat && b.mat.uniforms.uDisp.value < 1) b.mat.uniforms.uDisp.value = Math.min(1, (now - b.dispT) / 700);
    }
    if (need) this.loadBlock(need.b, need.ring, need.hint);
    for (const ch of this.chunks) {
      if (!ch.blocks || ch.lod !== LOD_STEPS[0].n || !ch.mesh) continue;
      const cut = ch.mesh.userData.cut || null;
      let n = 0, diff = false;
      for (const b of ch.blocks) {
        const e = this.blockEligible(b);
        if (e) n++;
        if (e !== !!(cut && cut.includes(b))) diff = true;
      }
      if (diff && !ch.queued) { ch.lod = -1; ch.queued = true; this.buildQueue.push(ch); }
    }
  }

  blockRects() {
    return this.blocks.filter((b) => b.state === 'ready').map((b) => ({ id: b.id, kind: 'block', x0: b.x0, z0: b.z0, size: b.size, shown: !!b.shown }));
  }

  gpuBytes() {
    let n = 0;
    const tex = (t, bpp) => { if (t && t.image) n += (t.userData.w || t.image.width || 0) * (t.userData.h || t.image.height || 0) * (t.isCompressedTexture ? 0.5 : bpp) * 1.33; };
    if (this.chunks) for (const ch of this.chunks) {
      tex(ch.fineTex, 4); tex(ch.texHi, 4); tex(ch.texUltra, 4); tex(ch.normalTex, 4); tex(ch.texRelief, 1);
      if (ch.mesh) { const g = ch.mesh.geometry; n += g.attributes.position.array.byteLength + (g.index && ch.mesh.userData.ownIndex ? g.index.array.byteLength : 0); }
    }
    for (const p of this.patches) { tex(p.tex, 4); tex(p.ntex, 4); if (p.mesh) n += p.mesh.geometry.attributes.position.array.byteLength; }
    for (const b of this.blocks) for (const m of b.meshes.values()) n += m.userData.bytes || 0;
    return n;
  }

  buildFarField(step = 50) {
    if (this.far) { this.group.remove(this.far); this.far.geometry.dispose(); this.far = null; }
    this.farStep = step;
    const n = Math.round(this.meta.sizeM / step);
    const row = n + 1;
    const pos = new Float32Array(row * row * 3);
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const x = -this.half + i * step, z = -this.half + j * step;
        const k = (j * row + i) * 3;
        pos[k] = x; pos[k + 1] = this.heightCoarse(x, z) - 14; pos[k + 2] = z;
      }
    }
    const idx = new Uint32Array(n * n * 6);
    let q = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    this.far = new THREE.Mesh(geo, this.farMat || this.coarseMat);
    this.far.matrixAutoUpdate = false;
    this.far.frustumCulled = false;
    this.far.renderOrder = 0.5;
    this.group.add(this.far);
  }

  loadTexture(url) {
    return this.textureLoader.loadAsync(url).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(this.maxAniso, this.tier.aniso);
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    });
  }

  commitTexture(t, release) {
    if (!t || !this.renderer || !t.image) return t;
    this.renderer.initTexture(t);
    const w = t.image.width, h = t.image.height;
    t.userData.w = w;
    t.userData.h = h;
    if (release !== true) return t;
    if (typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap) { t.image.close(); t.image = { width: w, height: h }; }
    else if (t.isDataTexture && t.image.data) t.image.data = null;
    return t;
  }

  async loadPhotoTexture(url) {
    if (this.bc1) {
      try {
        const blob = await fetchBlob(url);
        const res = await this.bc1.compress(blob, { srgb: true, flipY: true, quality: 2 });
        const ok = res && res.mipmaps && res.mipmaps.length && res.mipmaps.every((m) => m && m.width > 0 && m.height > 0 && m.data && m.data.length);
        if (ok) return compressedTexture(THREE, res, { srgb: true, anisotropy: Math.min(this.maxAniso, this.tier.aniso) });
      } catch (_) {}
    }
    return this.loadBitmapTexture(url);
  }

  farFor(m, d) {
    const cur = m.defines.TS_FAR ? 2 : m.defines.TS_MID ? 1 : 0;
    const lv = d > (cur === 2 ? 420 : 470) ? 2 : d > (cur >= 1 ? (this.quality > 1 ? 200 : 150) : (this.quality > 1 ? 230 : 175)) ? 1 : 0;
    if (lv === cur) return;
    delete m.defines.TS_FAR;
    delete m.defines.TS_MID;
    if (lv === 2) m.defines.TS_FAR = 1; else if (lv === 1) m.defines.TS_MID = 1;
    m.needsUpdate = true;
  }

  warmVariants() {
    if (!this.renderer || !this.coarseMat || this.warmQ === this.quality) return;
    this.warmQ = this.quality;
    if (!this.warm) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
      this.warm = { meshes: [] };
      for (const lv of ['', 'TS_MID', 'TS_FAR']) {
        const m = createTerrainMaterial(this, this.coarseTex, this.coarseNormal, this.coarseN, -this.half, -this.half, this.meta.sizeM);
        if (lv) m.defines[lv] = 1;
        const mesh = new THREE.Mesh(geo, m);
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        this.warm.meshes.push(mesh);
      }
    }
    for (const mesh of this.warm.meshes) {
      const m = mesh.material;
      if (m.defines.QUALITY !== this.quality) { m.defines.QUALITY = this.quality; m.needsUpdate = true; }
      if (!mesh.parent) this.group.add(mesh);
    }
    this.warmFrames = 3;
  }

  normalTexture(g, n) {
    if (!g.nbc) return dataTexture(g.normals, n, n, THREE.RGBAFormat, { aniso: 4 });
    const t = new THREE.CompressedTexture(g.nbc.mips, g.nbc.w, g.nbc.w, THREE.RGB_S3TC_DXT1_Format, THREE.UnsignedByteType);
    t.colorSpace = THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 4;
    t.flipY = false;
    t.needsUpdate = true;
    return t;
  }

  async loadRockTexture(url, linear) {
    if (this.bc1) {
      try {
        const blob = await fetchBlob(url);
        const res = await this.bc1.compress(blob, { srgb: !linear, flipY: true, quality: 2 });
        if (res && res.mipmaps && res.mipmaps.length) return compressedTexture(THREE, res, { srgb: !linear, repeat: true, anisotropy: Math.min(this.maxAniso, this.tier.aniso) });
      } catch (_) {}
    }
    return this.loadBitmapTexture(url, linear);
  }

  async loadRelief(url) {
    if (this.worker && typeof OffscreenCanvas === 'function') {
      const blob = await fetchBlob(url);
      let rgtc = false;
      try { rgtc = !!(this.renderer && this.renderer.extensions.has('EXT_texture_compression_rgtc')); } catch (_) { rgtc = false; }
      const r = await new Promise((resolve) => this.post({ type: 'r8', blob, rgtc }, null, resolve));
      if (r && r.rgtc && r.rgtc.length) {
        const t = new THREE.CompressedTexture(r.rgtc, r.w, r.h, THREE.RED_RGTC1_Format, THREE.UnsignedByteType);
        t.colorSpace = THREE.NoColorSpace;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        t.anisotropy = Math.min(this.maxAniso, 4);
        t.flipY = false;
        t.userData.r8 = true;
        t.needsUpdate = true;
        return t;
      }
      if (r && r.data) {
        const t = dataTexture(r.data, r.w, r.h, THREE.RedFormat, { aniso: Math.min(this.maxAniso, 4) });
        t.flipY = false;
        t.userData.r8 = true;
        return t;
      }
    }
    return this.loadBitmapTexture(url, true);
  }

  async loadBitmapTexture(url, linear) {
    const bmp = await fetchBitmap(url, true);
    const t = new THREE.Texture(bmp);
    t.flipY = !(typeof ImageBitmap !== 'undefined' && bmp instanceof ImageBitmap);
    t.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.anisotropy = Math.min(this.maxAniso, this.tier.aniso);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  }

  makeMaterial(map, nmap, nCount, ox, oz, size) {
    const m = createTerrainMaterial(this, map, nmap, nCount, ox, oz, size);
    this.materials.add(m);
    return m;
  }

  setQuality(level) {
    const q = Math.max(0, Math.min(2, Math.round(Number(level) || 0)));
    this.quality = q;
    this.tier = TIERS[q];
    this.lodScale = this.tier.lod;
    this.shared.detailGain.value = this.tier.detail;
    this.shared.rockScale.value.w = this.tier.close;
    if (this.chunks && this.quality !== this.tessQ) {
      for (const ch of this.chunks) if (ch.lod === LOD_STEPS[0].n) ch.lod = -1;
    }
    this.tessQ = this.quality;
    for (const m of this.materials) {
      if (m.defines.QUALITY !== q) { m.defines.QUALITY = q; m.needsUpdate = true; }
    }
    const aniso = Math.min(this.maxAniso, this.tier.aniso);
    if (this.coarseTex) this.coarseTex.anisotropy = aniso;
    for (const t of this.rockTexList) t.anisotropy = aniso;
    if (this.chunks) {
      for (const ch of this.chunks) {
        for (const t of [ch.fineTex, ch.texHi, ch.texUltra]) if (t) t.anisotropy = aniso;
      }
    }
    if (this.far && this.farStep !== (q === 0 ? 100 : 50)) this.buildFarField(q === 0 ? 100 : 50);
    terrainShaderQuality(this, q);
    this.warmVariants();
  }

  chunkAt(x, z) {
    const cs = this.meta.chunkM;
    const cx = Math.floor((x + this.half) / cs);
    const cy = Math.floor((this.half - z) / cs);
    if (cx < 0 || cy < 0 || cx >= this.meta.chunks || cy >= this.meta.chunks) return null;
    return this.chunks[cy * this.meta.chunks + cx];
  }

  heightCoarse(x, z) {
    const n = this.coarseN;
    const fx = Math.min(Math.max((x + this.half) / this.coarseStep, 0), n - 1.001);
    const fz = Math.min(Math.max((z + this.half) / this.coarseStep, 0), n - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const h = this.coarseH;
    const a = h[j * n + i], b = h[j * n + i + 1], c = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  coarseRange(x0, z0, size) {
    const n = this.coarseN, st = this.coarseStep;
    const i0 = Math.max(0, Math.floor((x0 + this.half) / st)), i1 = Math.min(n - 1, Math.ceil((x0 + size + this.half) / st));
    const j0 = Math.max(0, Math.floor((z0 + this.half) / st)), j1 = Math.min(n - 1, Math.ceil((z0 + size + this.half) / st));
    let lo = Infinity, hi = -Infinity;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const h = this.coarseH[j * n + i];
        if (h < lo) lo = h;
        if (h > hi) hi = h;
      }
    }
    return [lo - 3, hi + 3];
  }

  heightFine(ch, x, z) {
    const f = ch.fine;
    const s = ch.size / 256;
    const fx = Math.min(Math.max((x - ch.x0) / s, 0), 255.999);
    const fz = Math.min(Math.max((z - ch.z0) / s, 0), 255.999);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const a = f[j * 257 + i], b = f[j * 257 + i + 1], c = f[(j + 1) * 257 + i], d = f[(j + 1) * 257 + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  patchAt(x, z) {
    for (const p of this.patches) {
      if (p.hts && x >= p.x0 && z >= p.z0 && x <= p.x0 + p.size && z <= p.z0 + p.size) return p;
    }
    return null;
  }

  heightPatch(p, x, z) {
    const N = p.n + 1;
    const fx = Math.min(Math.max((x - p.x0) / p.sp, 0), p.n - 0.001);
    const fz = Math.min(Math.max((z - p.z0) / p.sp, 0), p.n - 0.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const h = p.hts;
    const a = h[j * N + i], b = h[j * N + i + 1], c = h[(j + 1) * N + i], d = h[(j + 1) * N + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  readyAt(x, z) {
    const ch = this.chunkAt(x, z);
    if (ch && ch.fineState !== 'ready' && ch.fineState !== 'failed') return false;
    for (const p of this.patches) {
      if (x >= p.x0 && z >= p.z0 && x <= p.x0 + p.size && z <= p.z0 + p.size && p.state !== 'failed' && (p.state !== 'ready' || (this.worker && !p.meshes.size))) return false;
    }
    if (this.blocksOn && BLOCK_RINGS[this.quality] && this.worker) {
      for (const b of this.blocks) {
        if (b.state === 'ready' || b.state === 'failed') continue;
        if (Math.max(b.x0 - x, 0, x - b.x0 - b.size) < 60 && Math.max(b.z0 - z, 0, z - b.z0 - b.size) < 60) return false;
      }
    }
    return true;
  }

  getHeight(x, z) {
    if (this.patchCount) {
      const p = this.patchAt(x, z);
      if (p) return this.heightPatch(p, x, z);
    }
    if (this.blockCount) {
      const b = this.blockAt(x, z);
      if (b) return this.heightBlock(b, x, z);
    }
    const ch = this.chunkAt(x, z);
    if (ch && ch.fine) return this.heightFine(ch, x, z);
    return this.heightCoarse(x, z);
  }

  triHeight(h00, h10, h01, h11, u, v) {
    if (u + v <= 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
    return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }

  drawnHeight(x, z) {
    if (!this.chunks) return 0;
    for (const p of this.patches) {
      if (!p.active || !p.mesh || x < p.x0 || z < p.z0 || x > p.x0 + p.size || z > p.z0 + p.size) continue;
      const st = p.step || 1, n = p.n / st, sp = p.size / n, N = p.n + 1;
      const fx = Math.min(Math.max((x - p.x0) / sp, 0), n - 0.001), fz = Math.min(Math.max((z - p.z0) / sp, 0), n - 0.001);
      const i = Math.floor(fx), j = Math.floor(fz);
      const H = (ii, jj) => ((ii === 0 || jj === 0 || ii === n || jj === n) ? this.getHeightFineOnly(p.x0 + ii * sp, p.z0 + jj * sp) : p.hts[jj * st * N + ii * st]);
      return this.triHeight(H(i, j), H(i + 1, j), H(i, j + 1), H(i + 1, j + 1), fx - i, fz - j);
    }
    if (this.blockCount) {
      const b = this.blockGrid.get(this.blockKey(x, z));
      if (b && b.shown && b.hts) {
        const st = +b.showKey.split(':')[0] || 1, n = b.n / st, sp = b.size / n, N = b.n + 1;
        const fx = Math.min(Math.max((x - b.x0) / sp, 0), n - 0.001), fz = Math.min(Math.max((z - b.z0) / sp, 0), n - 0.001);
        const i = Math.floor(fx), j = Math.floor(fz);
        const H = (ii, jj) => b.hts[jj * st * N + ii * st];
        return this.triHeight(H(i, j), H(i + 1, j), H(i, j + 1), H(i + 1, j + 1), fx - i, fz - j);
      }
    }
    const ch = this.chunkAt(x, z);
    if (ch && ch.mesh && ch.lod > 0) {
      const n = ch.lod, sp = ch.size / n;
      const useFine = !!ch.fine && n >= 64, stride = 256 / n;
      const fx = Math.min(Math.max((x - ch.x0) / sp, 0), n - 0.001), fz = Math.min(Math.max((z - ch.z0) / sp, 0), n - 0.001);
      const i = Math.floor(fx), j = Math.floor(fz);
      const H = (ii, jj) => (useFine ? ch.fine[jj * stride * 257 + ii * stride] : this.heightCoarse(ch.x0 + ii * sp, ch.z0 + jj * sp));
      return this.triHeight(H(i, j), H(i + 1, j), H(i, j + 1), H(i + 1, j + 1), fx - i, fz - j);
    }
    const st = 50, fx = (x + this.half) / st, fz = (z + this.half) / st;
    const i = Math.floor(fx), j = Math.floor(fz);
    const H = (ii, jj) => this.heightCoarse(-this.half + ii * st, -this.half + jj * st) - 14;
    return this.triHeight(H(i, j), H(i + 1, j), H(i, j + 1), H(i + 1, j + 1), fx - i, fz - j);
  }

  getHeightFineOnly(x, z) {
    const ch = this.chunkAt(Math.min(x, this.half - 0.01), Math.min(z, this.half - 0.01));
    return ch && ch.fine ? this.heightFine(ch, x, z) : this.heightCoarse(x, z);
  }

  normalAt(x, z, out) {
    const e = 1.0;
    const hx = this.getHeight(x + e, z) - this.getHeight(x - e, z);
    const hz = this.getHeight(x, z + e) - this.getHeight(x, z - e);
    const l = Math.hypot(hx, 2 * e, hz);
    const o = out || { x: 0, y: 0, z: 0 };
    o.x = -hx / l; o.y = 2 * e / l; o.z = -hz / l;
    return o;
  }

  contains(x, z) {
    return x > -this.half && x < this.half && z > -this.half && z < this.half;
  }

  shadeAt(x, z, channel) {
    if (!this.shadeData) return 1;
    const n = this.shadeN;
    const fx = Math.min(Math.max((x + this.half) / this.meta.sizeM * n - 0.5, 0), n - 1.001);
    const fz = Math.min(Math.max((z + this.half) / this.meta.sizeM * n - 0.5, 0), n - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    const s = this.shadeData;
    const a = s[(j * n + i) * 2 + channel], b = s[(j * n + i + 1) * 2 + channel];
    const c = s[((j + 1) * n + i) * 2 + channel], d = s[((j + 1) * n + i + 1) * 2 + channel];
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) / 255;
  }

  sunVisibility(x, z) { return this.shadeAt(x, z, 0); }

  skyVisibility(x, z) { return this.shadeAt(x, z, 1); }

  async loadFine(ch) {
    ch.fineState = 'loading';
    this.loading++;
    try {
      const [buf, tex] = await Promise.all([
        fetchBlob(this.base + 'h/' + ch.name + '.png').then((b) => b.arrayBuffer()),
        this.loadPhotoTexture(this.base + 'img/' + ch.name + '.webp')
      ]);
      const g = await this.decodeGrid(buf, this.meta.hMin, this.scaleH, ch.size / 256, 3, 3.6);
      if (ch.fineState !== 'loading') { tex.dispose(); return; }
      ch.fine = g.f;
      ch.steep = g.steep;
      ch.hLo = g.lo;
      ch.hHi = g.hi;
      ch.fineTex = tex;
      ch.normalTex = this.normalTexture(g, 257);
      this.commitTexture(tex);
      this.commitTexture(ch.normalTex);
      ch.mat = this.makeMaterial(tex, ch.normalTex, 257, ch.x0, ch.z0, ch.size);
      ch.img = 0;
      ch.fineState = 'ready';
      ch.lod = -1;
    } catch (_) {
      ch.fineState = 'failed';
    } finally {
      this.loading--;
    }
  }

  releaseImagery(ch, level) {
    if (level <= 1 && ch.texRelief) {
      ch.texRelief.dispose();
      if (ch.texRelief.image && ch.texRelief.image.close) ch.texRelief.image.close();
      ch.texRelief = null;
      this.counts.relief--;
      if (ch.mat) { ch.mat.uniforms.relief.value = this.blankRelief; ch.mat.uniforms.reliefOn.value = 0; }
      this.syncBlocks(ch);
    }
    if (ch.mat) {
      const u = ch.mat.uniforms.map;
      if (level <= 2 && ch.texUltra && u.value === ch.texUltra) u.value = (level <= 1 ? null : ch.texHi) || ch.fineTex || this.coarseTex;
      if (level <= 1 && ch.texHi && u.value === ch.texHi) u.value = ch.fineTex || this.coarseTex;
      this.syncBlocks(ch);
    }
    if (level <= 1 && ch.texHi) { ch.texHi.dispose(); ch.texHi = null; this.counts.hi--; }
    if (level <= 2 && ch.texUltra) { ch.texUltra.dispose(); ch.texUltra = null; this.counts.ultra--; }
  }

  showImagery(ch) {
    if (!ch.mat) return;
    ch.mat.uniforms.map.value = ch.texUltra || ch.texHi || ch.fineTex;
    ch.img = ch.texUltra ? 2 : ch.texHi ? 1 : 0;
    this.syncBlocks(ch);
  }

  async loadImagery(ch, level) {
    ch.imgBusy = true;
    this.imgLoading++;
    this.inflight[level]++;
    try {
      const dir = level === 2 ? 'img_ultra/' : 'img_hi/';
      const [tex, rel] = await Promise.all([
        this.loadPhotoTexture(this.base + dir + ch.name + '.webp'),
        level === 1 && ch.hasRelief && !ch.texRelief ? this.loadRelief(this.base + 'relief/' + ch.name + '.webp').catch(() => null) : null
      ]);
      if (ch.fineState !== 'ready' || ch.wantImg < level) {
        for (const t of [tex, rel]) if (t) { t.dispose(); if (t.image.close) t.image.close(); }
        ch.imgBusy = false;
        this.imgLoading--;
        this.inflight[level]--;
        return;
      }
      this.uploads.push({ ch, level, tex, rel });
    } catch (_) {
      if (level === 2) ch.hasUltra = false; else ch.hasHi = false;
      ch.imgBusy = false;
      this.imgLoading--;
      this.inflight[level]--;
    }
  }

  pumpUploads() {
    const job = this.uploads[0];
    if (!job) return;
    const { ch, level, rel } = job;
    let tex = job.tex;
    const stale = ch.fineState !== 'ready' || ch.wantImg < level || !ch.mat;
    const img = tex.image;
    if (!stale && this.renderer && this.stripUploads !== false && img && img.height >= 1024 && typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
      try {
        if (!job.dst) {
          const d = new THREE.DataTexture(null, img.width, img.height, THREE.RGBAFormat, THREE.UnsignedByteType);
          d.colorSpace = tex.colorSpace;
          d.flipY = false;
          d.wrapS = d.wrapT = THREE.ClampToEdgeWrapping;
          d.magFilter = THREE.LinearFilter;
          d.minFilter = THREE.LinearMipmapLinearFilter;
          d.generateMipmaps = true;
          d.anisotropy = tex.anisotropy;
          d.source.dataReady = false;
          d.needsUpdate = true;
          this.renderer.initTexture(d);
          job.dst = d;
          job.y = 0;
          return;
        }
        const rows = 256, y1 = Math.min(img.height, job.y + rows), last = y1 >= img.height;
        job.dst.generateMipmaps = last;
        this.renderer.copyTextureToTexture(tex, job.dst, new THREE.Box2(new THREE.Vector2(0, job.y), new THREE.Vector2(img.width, y1)), new THREE.Vector2(0, job.y));
        job.dst.generateMipmaps = true;
        job.y = y1;
        if (!last) return;
        tex.dispose();
        if (img.close) img.close();
        tex = job.dst;
      } catch (_) {
        this.stripUploads = false;
        if (job.dst) { job.dst.dispose(); job.dst = null; }
      }
    }
    this.uploads.shift();
    ch.imgBusy = false;
    this.imgLoading--;
    this.inflight[level]--;
    if (stale) {
      for (const t of [tex, rel, job.dst]) if (t) { t.dispose(); if (t.image && t.image.close) t.image.close(); }
      return;
    }
    if (tex !== job.dst) this.commitTexture(tex);
    if (rel) {
      this.commitTexture(rel);
      ch.texRelief = rel;
      this.counts.relief++;
      ch.mat.uniforms.relief.value = rel;
      ch.mat.uniforms.reliefOn.value = 1;
    }
    if (level === 2) { if (ch.texUltra) this.releaseImagery(ch, 2); ch.texUltra = tex; this.counts.ultra++; }
    else { if (ch.texHi) this.releaseImagery(ch, 1); ch.texHi = tex; this.counts.hi++; }
    this.showImagery(ch);
  }

  dropFine(ch) {
    if (ch.blocks) for (const b of ch.blocks) this.dropBlock(b);
    if (ch.mesh && ch.mesh.material === ch.mat) { ch.mesh.material = this.coarseMat; this.morphFor(ch); }
    if (ch.mat) { ch.mat.uniforms.map.value = this.coarseTex; ch.mat.uniforms.relief.value = this.blankRelief; ch.mat.uniforms.reliefOn.value = 0; }
    this.releaseImagery(ch, 0);
    if (ch.fineTex) ch.fineTex.dispose();
    if (ch.normalTex) ch.normalTex.dispose();
    if (ch.mat) { ch.mat.dispose(); this.materials.delete(ch.mat); }
    ch.fine = null;
    ch.fineTex = null;
    ch.normalTex = null;
    ch.mat = null;
    ch.img = 0;
    ch.wantImg = 0;
    ch.fineState = 'none';
    ch.lod = -1;
  }

  async loadPatch(p) {
    p.state = 'loading';
    try {
      const [buf, tex] = await Promise.all([
        fetchBlob(this.base + p.h).then((b) => b.arrayBuffer()),
        this.loadPhotoTexture(this.base + p.img)
      ]);
      const N = p.n + 1;
      const g = await this.decodeGrid(buf, p.hBase, p.hStep, p.sp, 4, 1e9);
      if (p.state !== 'loading') { tex.dispose(); return; }
      p.hts = g.f;
      p.hLo = g.lo;
      p.hHi = g.hi;
      p.tex = tex;
      p.ntex = this.normalTexture(g, N);
      this.commitTexture(p.ntex);
      p.mat = this.makeMaterial(tex, p.ntex, N, p.x0, p.z0, p.size);
      this.commitTexture(tex);
      p.state = 'ready';
      this.patchCount++;
      this.heightVersion++;
    } catch (_) {
      p.state = 'failed';
    }
  }

  chunksFine(list) {
    for (let i = 0; i < list.length; i++) if (list[i].fineState !== 'ready') return false;
    return true;
  }

  chunksFinest(list) {
    for (let i = 0; i < list.length; i++) if (list[i].wantLod !== LOD_STEPS[0].n) return false;
    return true;
  }

  patchRing(p) {
    const T = BLOCK_RINGS[this.quality];
    if (!T) return PATCH_Q0_RING;
    for (const r of T.rings) if (p.dist < r[0] + (p.showKey === r[1] + ':' + r[2] ? 20 : 0)) return r;
    return T.rings[T.rings.length - 1];
  }

  patchMeshes(p) {
    let ring = this.patchRing(p);
    p.want = ring.key;
    if (!p.meshes.size && ring[2] > 0) ring = QUICK_RING;
    const key = ring.key;
    if (!p.meshes.has(key) && !p.pending.has(key) && (this.meshBusy < 2 || !p.meshes.size)) {
      p.pending.add(key);
      this.meshBusy++;
      const N = p.n + 1;
      const hts = p.hts.slice();
      for (let j = 0; j <= p.n; j++) {
        for (let i = 0; i <= p.n; i++) {
          if (i && j && i < p.n && j < p.n) continue;
          hts[j * N + i] = this.getHeightFineOnly(p.x0 + i * p.sp, p.z0 + j * p.sp);
        }
      }
      const cc = this.chunkAt(p.x0 + p.size / 2, p.z0 + p.size / 2);
      const ver = p.ver;
      this.post({ type: 'block', key: 'p:' + p.id, hts, n: p.n, size: p.size, x0: p.x0, z0: p.z0, keepBorder: true, fine: cc && cc.fine, cx0: cc ? cc.x0 : 0, cz0: cc ? cc.z0 : 0, csize: cc ? cc.size : 1, holes: [], meshes: [{ step: ring[1], slice: ring[2], amp: ring[3] }], sun: this.sunArray() }, [hts.buffer], (r) => {
        this.meshBusy--;
        p.pending.delete(key);
        if (r.error || p.state !== 'ready' || p.ver !== ver || !r.meshes) return;
        const mesh = this.blockGeometry(r.meshes[0]);
        mesh.userData.worker = true;
        mesh.name = 'exit-' + p.id;
        p.meshes.set(key, mesh);
      });
    }
    if (p.meshes.size > 1) for (const [k, m] of p.meshes) {
      if (k === p.want || m === p.mesh || p.meshes.size < 2) continue;
      m.geometry.dispose();
      p.meshes.delete(k);
    }
  }

  showPatch(p) {
    let mesh = p.meshes.get(p.want);
    if (!mesh) {
      if (p.mesh && p.mesh.userData.worker) return;
      mesh = p.meshes.values().next().value;
    }
    if (!mesh || mesh === p.mesh) return;
    if (p.mesh) { this.group.remove(p.mesh); if (!p.mesh.userData.worker) p.mesh.geometry.dispose(); }
    mesh.material = p.mat;
    if (p.mat.uniforms.uWallW) p.mat.uniforms.uWallW.value = 1;
    if (mesh.userData.disp && !(p.mesh && p.mesh.userData.disp)) { p.mat.uniforms.uDisp.value = 0; p.dispT = performance.now(); }
    else if (!mesh.userData.disp) p.mat.uniforms.uDisp.value = 1;
    mesh.renderOrder = Math.min(0.49, p.dist * 1e-5);
    mesh.visible = this.patchCut(p);
    p.mesh = mesh;
    for (const [k, m] of p.meshes) if (m === mesh) { p.showKey = k; p.step = +k.split(':')[0]; }
    this.group.add(mesh);
  }

  dropPatch(p) {
    if (p.active) this.setPatchActive(p, false);
    if (p.mesh) { this.group.remove(p.mesh); if (!p.mesh.userData.worker) p.mesh.geometry.dispose(); p.mesh = null; }
    if (p.meshes) { for (const m of p.meshes.values()) m.geometry.dispose(); p.meshes.clear(); p.pending.clear(); }
    p.ver = (p.ver || 0) + 1;
    if (this.worker) this.post({ type: 'drop', key: 'p:' + p.id }, null, () => {});
    if (p.tex) p.tex.dispose();
    if (p.ntex) p.ntex.dispose();
    if (p.mat) { p.mat.dispose(); this.materials.delete(p.mat); }
    if (p.hts) { this.patchCount--; this.heightVersion++; }
    p.hts = p.tex = p.ntex = p.mat = null;
    p.state = 'none';
  }

  buildPatchMesh(p, step) {
    const n = p.n / step;
    const N = p.n + 1;
    const row = n + 1;
    const grid = row * row;
    const ring = [];
    for (let i = 0; i < n; i++) ring.push(i);
    for (let j = 0; j < n; j++) ring.push(j * row + n);
    for (let i = n; i > 0; i--) ring.push(n * row + i);
    for (let j = n; j > 0; j--) ring.push(j * row);
    const pos = new Float32Array((grid + ring.length) * 3);
    const sp = p.sp * step;
    for (let j = 0; j <= n; j++) {
      const z = p.z0 + j * sp;
      for (let i = 0; i <= n; i++) {
        const x = p.x0 + i * sp;
        const k = (j * row + i) * 3;
        const edge = i === 0 || j === 0 || i === n || j === n;
        let y = p.hts[j * step * N + i * step];
        if (edge) {
          const ch = this.chunkAt(Math.min(x, p.x0 + p.size - 0.01), Math.min(z, p.z0 + p.size - 0.01));
          if (ch && ch.fine) y = this.heightFine(ch, x, z);
        }
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
      }
    }
    for (let k = 0; k < ring.length; k++) {
      const src = ring[k] * 3, dst = (grid + k) * 3;
      pos[dst] = pos[src];
      pos[dst + 1] = pos[src + 1] - 2.5;
      pos[dst + 2] = pos[src + 2];
    }
    const idx = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const m = ring.length;
    for (let k = 0; k < m; k++) {
      const a = ring[k], b = ring[(k + 1) % m];
      const sa = grid + k, sb = grid + ((k + 1) % m);
      idx.push(a, b, sa, b, sb, sa);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('skirt', this.skirtAttr(grid, m));
    geo.setIndex(new THREE.BufferAttribute(grid + m > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, p.mat);
    mesh.matrixAutoUpdate = false;
    mesh.name = 'exit-' + p.id;
    return mesh;
  }

  setPatchActive(p, on) {
    p.active = on;
    if (on) {
      if (this.worker && p.meshes && p.meshes.size) this.showPatch(p);
      else {
        const step = PATCH_STEP[this.quality];
        if (!p.mesh || p.step !== step || p.mesh.userData.worker) {
          if (p.mesh) { this.group.remove(p.mesh); if (!p.mesh.userData.worker) p.mesh.geometry.dispose(); }
          p.mesh = this.buildPatchMesh(p, step);
          p.step = step;
          p.showKey = '';
          if (p.mat && p.mat.uniforms.uWallW) p.mat.uniforms.uWallW.value = 0;
          this.group.add(p.mesh);
        }
      }
    }
    if (this.worker && !this.syncBuild) {
      for (const ch of p.chunks) { ch.lod = -1; if (!ch.queued) { ch.queued = true; this.buildQueue.push(ch); } }
    } else {
      for (const ch of p.chunks) {
        const lod = ch.wantLod;
        const mesh = lod > 0 ? this.buildMesh(ch, lod) : null;
        this.swapMesh(ch, mesh, lod);
      }
    }
    if (p.mesh) p.mesh.visible = this.patchCut(p);
  }

  pumpBuilds() {
    let i = 0;
    while (i < this.buildQueue.length && (this.chunkBusy || 0) < 3) {
      const ch = this.buildQueue[i];
      if (ch.building) { i++; continue; }
      this.buildQueue.splice(i, 1);
      ch.queued = false;
      if (ch.wantLod === ch.lod) continue;
      if (ch.wantLod <= 0) { this.swapMesh(ch, null, ch.wantLod); continue; }
      this.requestChunkMesh(ch, ch.wantLod);
    }
  }

  chunkCuts(ch, n, useFine) {
    const holes = [], cutB = [], cutP = [];
    if (!useFine || n !== LOD_STEPS[0].n) return { holes, cutB, cutP };
    for (const p of this.patches) if (p.active && p.chunks.includes(ch)) { holes.push([p.x0, p.z0, p.size]); cutP.push(p); }
    if (ch.blocks) for (const b of ch.blocks) if (this.blockEligible(b)) { holes.push([b.x0, b.z0, b.size]); cutB.push(b); }
    return { holes, cutB, cutP };
  }

  sameList(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  requestChunkMesh(ch, n) {
    const useFine = !!ch.fine && n >= 64;
    const { holes, cutB, cutP } = this.chunkCuts(ch, n, useFine);
    const seq = ch.buildSeq = (ch.buildSeq || 0) + 1;
    ch.building = true;
    this.chunkBusy = (this.chunkBusy || 0) + 1;
    const skirtLen = Math.max(12, (ch.size / n) * 2.5);
    this.post({ type: 'chunk', n, x0: ch.x0, z0: ch.z0, size: ch.size, fine: useFine ? ch.fine : null, holes, morph: useFine && !!ch.mat, skirtLen }, null, (r) => {
      this.chunkBusy--;
      ch.building = false;
      const requeue = () => { if (!ch.queued) { ch.queued = true; this.buildQueue.push(ch); } };
      if (r.error) { if (ch.wantLod === n) this.swapMesh(ch, this.buildMesh(ch, n), n); return; }
      if (seq !== ch.buildSeq || ch.wantLod !== n || useFine !== (!!ch.fine && n >= 64) || (useFine && !ch.mat)) { requeue(); return; }
      const now = this.chunkCuts(ch, n, useFine);
      if (!this.sameList(now.cutB, cutB) || !this.sameList(now.cutP, cutP)) { requeue(); return; }
      const { ring, grid, attr } = this.indexFor(n);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(r.pos, 3));
      geo.setAttribute('skirt', this.skirtAttr(grid, ring.length));
      if (r.morph) geo.setAttribute('morphY', new THREE.BufferAttribute(r.morph, 1));
      geo.setIndex(r.index ? new THREE.BufferAttribute(r.index, 1) : attr);
      const lo = (useFine ? ch.hLo : Math.min(ch.hLo, ch.hy)) - skirtLen, hi = Math.max(ch.hHi, ch.hy);
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(ch.x0 + ch.size / 2, (lo + hi) / 2, ch.z0 + ch.size / 2), Math.hypot(ch.size / 2, ch.size / 2, (hi - lo) / 2) + 20);
      const mesh = new THREE.Mesh(geo, useFine && ch.mat ? ch.mat : this.coarseMat);
      mesh.matrixAutoUpdate = false;
      mesh.userData.ownIndex = !!r.index;
      mesh.userData.cut = cutB.length ? cutB : null;
      mesh.userData.patches = cutP;
      this.swapMesh(ch, mesh, n);
    });
  }

  patchCut(p) {
    for (const c of p.chunks) if (c.mesh && c.mesh.userData.patches && c.mesh.userData.patches.includes(p)) return true;
    return false;
  }

  takeArray(len) {
    const list = this.pool && this.pool.get(len);
    return list && list.length ? list.pop() : new Float32Array(len);
  }

  giveArray(a) {
    if (!a || !(a instanceof Float32Array)) return;
    if (!this.pool) this.pool = new Map();
    let list = this.pool.get(a.length);
    if (!list) this.pool.set(a.length, list = []);
    if (list.length < 3) list.push(a);
  }

  swapMesh(ch, mesh, lod) {
    if (ch.mesh) {
      this.group.remove(ch.mesh);
      const g = ch.mesh.geometry;
      if (!ch.mesh.userData.ownIndex) g.setIndex(null);
      g.dispose();
      this.giveArray(g.attributes.position && g.attributes.position.array);
      this.giveArray(g.attributes.morphY && g.attributes.morphY.array);
    }
    ch.mesh = mesh;
    ch.lod = lod;
    ch.ver = (ch.ver || 0) + 1;
    if (this.farMaskData) { this.farMaskData[ch.cy * this.meta.chunks + ch.cx] = mesh ? 255 : 0; this.farMask.needsUpdate = true; }
    if (mesh) { mesh.renderOrder = Math.min(0.49, (ch.dist || 0) * 1e-5); this.group.add(mesh); }
    if (ch.patchList) for (const p of ch.patchList) if (p.mesh) p.mesh.visible = this.patchCut(p);
    if (ch.blocks) {
      const cut = mesh && mesh.userData.cut;
      for (const b of ch.blocks) {
        b.cut = !!(cut && cut.includes(b));
        if (!b.cut) this.hideBlock(b);
        else this.showBlock(b);
      }
    }
  }

  updatePatches(cam) {
    for (const p of this.patches) {
      const dx = Math.max(p.x0 - cam.x, 0, cam.x - (p.x0 + p.size));
      const dz = Math.max(p.z0 - cam.z, 0, cam.z - (p.z0 + p.size));
      const dy = Math.max(0, p.hLo - cam.y, cam.y - p.hHi);
      p.dist = Math.sqrt(dx * dx + dz * dz + dy * dy);
      if (p.mat) this.farFor(p.mat, p.dist - p.size);
      if (p.mesh) p.mesh.renderOrder = Math.min(0.49, p.dist * 1e-5);
      const dh = this.hintOn ? this.hintDist(p.x0, p.z0, p.size) : Infinity;
      if (p.state === 'none' && (p.dist < PATCH_LOAD || dh < HINT_PATCH)) this.loadPatch(p);
      else if (p.state === 'ready' && p.dist > PATCH_DROP && dh >= HINT_PATCH && !this.patchCut(p)) this.dropPatch(p);
      const fine = p.state === 'ready' && this.chunksFine(p.chunks);
      if (fine && this.worker) this.patchMeshes(p);
      const want = fine && (!this.worker || p.meshes.size > 0) && this.chunksFinest(p.chunks);
      if (want !== p.active) this.setPatchActive(p, want);
      else if (want && this.worker) this.showPatch(p);
      else if (want && p.step !== (PATCH_STEP[this.quality])) this.setPatchActive(p, true);
      if (p.mat && p.mat.uniforms.uDisp.value < 1) p.mat.uniforms.uDisp.value = Math.min(1, (performance.now() - (p.dispT || 0)) / 700);
    }
  }

  holeIndex(ch, n, patches) {
    const row = n + 1;
    const grid = row * row;
    const step = ch.size / n;
    const eps = 0.01;
    const cut = new Uint8Array(n * n);
    let cutN = 0;
    for (const p of patches) {
      const i0 = Math.max(0, Math.ceil((p.x0 - eps - ch.x0) / step)), i1 = Math.min(n, Math.floor((p.x0 + p.size + eps - ch.x0) / step));
      const j0 = Math.max(0, Math.ceil((p.z0 - eps - ch.z0) / step)), j1 = Math.min(n, Math.floor((p.z0 + p.size + eps - ch.z0) / step));
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (!cut[j * n + i]) { cut[j * n + i] = 1; cutN++; }
    }
    const { ring } = this.indexFor(n);
    const m = ring.length;
    const out = grid + m > 65535 ? new Uint32Array((n * n - cutN) * 6 + m * 6) : new Uint16Array((n * n - cutN) * 6 + m * 6);
    let q = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        if (cut[j * n + i]) continue;
        const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
        out[q++] = a; out[q++] = c; out[q++] = b; out[q++] = b; out[q++] = c; out[q++] = d;
      }
    }
    for (let k = 0; k < m; k++) {
      const a = ring[k], b = ring[(k + 1) % m];
      const sa = grid + k, sb = grid + ((k + 1) % m);
      out[q++] = a; out[q++] = b; out[q++] = sa; out[q++] = b; out[q++] = sb; out[q++] = sa;
    }
    return new THREE.BufferAttribute(out, 1);
  }

  skirtAttr(grid, ringLen) {
    const a = new Uint8Array(grid + ringLen);
    a.fill(255, grid);
    return new THREE.BufferAttribute(a, 1, true);
  }

  indexFor(n) {
    if (this.indexCache.has(n)) return this.indexCache.get(n);
    const row = n + 1;
    const grid = row * row;
    const idx = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const ring = [];
    for (let i = 0; i < n; i++) ring.push(i);
    for (let j = 0; j < n; j++) ring.push(j * row + n);
    for (let i = n; i > 0; i--) ring.push(n * row + i);
    for (let j = n; j > 0; j--) ring.push(j * row);
    const m = ring.length;
    for (let k = 0; k < m; k++) {
      const a = ring[k], b = ring[(k + 1) % m];
      const sa = grid + k, sb = grid + ((k + 1) % m);
      idx.push(a, b, sa, b, sb, sa);
    }
    const attr = new THREE.BufferAttribute(grid + m > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1);
    const entry = { attr, ring, grid };
    this.indexCache.set(n, entry);
    return entry;
  }

  buildMesh(ch, n) {
    const useFine = !!ch.fine && n >= 64;
    const { attr, ring, grid } = this.indexFor(n);
    const row = n + 1;
    const step = ch.size / n;
    const pos = this.takeArray((grid + ring.length) * 3);
    const f = ch.fine;
    const stride = useFine ? 256 / n : 0;
    for (let j = 0; j <= n; j++) {
      const z = ch.z0 + j * step;
      for (let i = 0; i <= n; i++) {
        const x = ch.x0 + i * step;
        const k = (j * row + i) * 3;
        pos[k] = x;
        pos[k + 1] = useFine ? f[j * stride * 257 + i * stride] : this.heightCoarse(x, z);
        pos[k + 2] = z;
      }
    }
    const skirt = Math.max(12, step * 2.5);
    for (let k = 0; k < ring.length; k++) {
      const src = ring[k] * 3, dst = (grid + k) * 3;
      pos[dst] = pos[src];
      pos[dst + 1] = pos[src + 1] - skirt;
      pos[dst + 2] = pos[src + 2];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('skirt', this.skirtAttr(grid, ring.length));
    const holes = useFine && n === LOD_STEPS[0].n ? this.patches.filter((p) => p.active && p.chunks.includes(ch)) : null;
    const cut = holes && ch.blocks ? ch.blocks.filter((b) => this.blockEligible(b)) : null;
    if (cut && cut.length) for (const b of cut) holes.push(b);
    geo.setIndex(holes && holes.length ? this.holeIndex(ch, n, holes) : attr);
    const lo = (useFine ? ch.hLo : Math.min(ch.hLo, ch.hy)) - skirt, hi = Math.max(ch.hHi, ch.hy);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(ch.x0 + ch.size / 2, (lo + hi) / 2, ch.z0 + ch.size / 2), Math.hypot(ch.size / 2, ch.size / 2, (hi - lo) / 2) + 20);
    if (useFine && ch.mat) this.addMorph(geo, ch, n, pos, grid, ring, skirt, holes);
    const mat = useFine && ch.mat ? ch.mat : this.coarseMat;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    mesh.userData.ownIndex = !!(holes && holes.length);
    mesh.userData.cut = cut && cut.length ? cut : null;
    mesh.userData.patches = holes ? holes.filter((h) => this.patches.includes(h)) : [];
    return mesh;
  }

  addMorph(geo, ch, n, pos, grid, ring, skirt, holes) {
    const row = n + 1, step = ch.size / n, eps = 0.01;
    const fixed = new Uint8Array(grid);
    if (holes) for (const p of holes) {
      const i0 = Math.max(0, Math.ceil((p.x0 - eps - ch.x0) / step)), i1 = Math.min(n, Math.floor((p.x0 + p.size + eps - ch.x0) / step));
      const j0 = Math.max(0, Math.ceil((p.z0 - eps - ch.z0) / step)), j1 = Math.min(n, Math.floor((p.z0 + p.size + eps - ch.z0) / step));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fixed[j * row + i] = 1;
    }
    const m = this.takeArray(grid + ring.length);
    const half = n / 2, crow = half + 1;
    const C = new Float32Array(crow * crow);
    const fineC = !!ch.fine && half >= 64;
    for (let j = 0; j <= half; j++) {
      for (let i = 0; i <= half; i++) {
        C[j * crow + i] = fineC ? pos[(2 * j * row + 2 * i) * 3 + 1] : this.heightCoarse(ch.x0 + 2 * i * step, ch.z0 + 2 * j * step);
      }
    }
    for (let j = 0; j <= n; j++) {
      const oj = j & 1, cj = j >> 1;
      for (let i = 0; i <= n; i++) {
        const k = j * row + i;
        if (fixed[k]) { m[k] = pos[k * 3 + 1]; continue; }
        const oi = i & 1, ci = i >> 1;
        if (!oi && !oj) m[k] = C[cj * crow + ci];
        else if (oi && !oj) m[k] = (C[cj * crow + ci] + C[cj * crow + ci + 1]) * 0.5;
        else if (!oi && oj) m[k] = (C[cj * crow + ci] + C[(cj + 1) * crow + ci]) * 0.5;
        else m[k] = (C[cj * crow + ci + 1] + C[(cj + 1) * crow + ci]) * 0.5;
      }
    }
    for (let k = 0; k < ring.length; k++) m[grid + k] = m[ring[k]] - skirt;
    geo.setAttribute('morphY', new THREE.BufferAttribute(m, 1));
  }

  morphFor(ch) {
    const u = ch.mat && ch.mat.uniforms.morphRange;
    if (!u) return;
    if (!ch.mesh || ch.mesh.material !== ch.mat || !ch.mesh.geometry.attributes.morphY) { u.value.set(0, 0); return; }
    let D = 0;
    for (let i = 0; i < LOD_STEPS.length; i++) if (LOD_STEPS[i].n === ch.lod) { if (Number.isFinite(LOD_STEPS[i].d)) D = LOD_STEPS[i].d * (this.lodScale || 1); break; }
    u.value.set(D * (ch.lod >= 256 ? 0.7 : 0.4), D * 0.98);
  }

  lodFor(d) {
    const k = this.lodScale || 1;
    for (const s of LOD_STEPS) if (d < s.d * k) return s.n;
    return 8;
  }

  updateImagery(ch, d) {
    const t = this.tier;
    let want = 0;
    if (ch.hasHi && (d < t.hi || (ch.texHi && d < t.hi + 300))) want = 1;
    if (ch.hasUltra && t.ultra > 0 && (d < t.ultra || (ch.texUltra && d < t.ultra + 200))) want = 2;
    ch.wantImg = want;
    if (want < 2 && ch.texUltra) { this.releaseImagery(ch, 2); this.showImagery(ch); }
    if (want < 1 && ch.texHi) { this.releaseImagery(ch, 1); this.showImagery(ch); }
  }

  evictFarthest(level, nearer) {
    let far = null;
    for (const ch of this.chunks) {
      if (ch.imgBusy || !(level === 2 ? ch.texUltra : ch.texHi)) continue;
      if (!far || ch.dist > far.dist) far = ch;
    }
    if (!far || far.dist < nearer + 200) return false;
    this.releaseImagery(far, level);
    this.showImagery(far);
    return true;
  }

  imgFull(lv) {
    const t = this.tier;
    return (lv === 2 ? this.counts.ultra : this.counts.hi) + this.inflight[lv] >= (lv === 2 ? t.maxUltra : t.maxHi);
  }

  pumpImagery() {
    const t = this.tier;
    while (this.counts.ultra > t.maxUltra && this.evictFarthest(2, -Infinity)) {}
    while (this.counts.hi > t.maxHi && this.evictFarthest(1, -Infinity)) {}
    if (this.imgLoading >= 2) return;
    let best = null, level = 0;
    for (const ch of this.chunks) {
      if (ch.fineState !== 'ready' || ch.imgBusy || !ch.wantImg) continue;
      const lv = !ch.texHi ? 1 : ch.wantImg === 2 && !ch.texUltra ? 2 : 0;
      if (!lv) continue;
      if (!best || ch.dist < best.dist) { best = ch; level = lv; }
    }
    if (!best) return;
    if (level === 1 && this.imgFull(1) && !this.evictFarthest(1, best.dist)) {
      if (best.wantImg === 2 && !best.texUltra && (!this.imgFull(2) || this.evictFarthest(2, best.dist))) level = 2;
      else return;
    }
    if (level === 2 && this.imgFull(2) && !this.evictFarthest(2, best.dist)) return;
    this.loadImagery(best, level);
  }

  track(cam) {
    const now = performance.now();
    if (!this.lastCam) { this.lastCam = new THREE.Vector3().copy(cam); this.lastT = now; }
    const dt = (now - this.lastT) / 1000;
    if (dt > 0.001) {
      const jump = this.lastCam.distanceTo(cam);
      if (dt > 0.6 || jump > 250) this.vel.set(0, 0, 0);
      else {
        const k = 1 - Math.exp(-dt * 2.5);
        this.vel.x += ((cam.x - this.lastCam.x) / dt - this.vel.x) * k;
        this.vel.y += ((cam.y - this.lastCam.y) / dt - this.vel.y) * k;
        this.vel.z += ((cam.z - this.lastCam.z) / dt - this.vel.z) * k;
      }
      this.lastCam.copy(cam);
      this.lastT = now;
    }
    const sp = this.vel.length();
    const t = sp > 1 ? Math.min(AHEAD_S, 700 / sp) : 0;
    this.ahead.copy(cam).addScaledVector(this.vel, t);
  }

  update(cam, budgetMs = 2.5) {
    if (!this.chunks) return;
    if (this.warmFrames > 0 && --this.warmFrames === 0) for (const mesh of this.warm.meshes) this.group.remove(mesh);
    if (--this.wetT <= 0) { this.wetT = 30; this.updateWetNear(); }
    this.track(cam);
    const cs = this.meta.chunkM;
    const ahead = this.ahead;
    let next = null, nextD = Infinity, nextH = false;
    const hintOn = this.hintOn;
    const hp = this.hintP;
    const hintWait = this.hintWait = hintOn && performance.now() - this.hintT < 6000 && Math.max(Math.abs(cam.x - hp.x), Math.abs(cam.z - hp.z)) > 600 && !this.readyAt(hp.x, hp.z);
    if (hintWait && !this.hintWarm && (typeof window === 'undefined' || window.__wingsuit)) this.warmHint();
    for (const ch of this.chunks) {
      const dx = Math.max(ch.x0 - cam.x, 0, cam.x - (ch.x0 + cs));
      const dz = Math.max(ch.z0 - cam.z, 0, cam.z - (ch.z0 + cs));
      const dy = Math.max(0, ch.hLo - cam.y, cam.y - ch.hHi);
      const d = Math.sqrt(dx * dx + dz * dz + dy * dy);
      ch.dist = d;
      if (ch.mat) this.farFor(ch.mat, d);
      if (ch.mesh) { ch.mesh.renderOrder = Math.min(0.49, d * 1e-5); this.morphFor(ch); }
      const ax = Math.max(ch.x0 - ahead.x, 0, ahead.x - (ch.x0 + cs));
      const az = Math.max(ch.z0 - ahead.z, 0, ahead.z - (ch.z0 + cs));
      const ay = Math.max(0, ch.hLo - ahead.y, ahead.y - ch.hHi);
      const dc = Math.min(d, Math.sqrt(ax * ax + az * az + ay * ay) + 150);
      const dh = hintOn ? this.hintDist(ch.x0, ch.z0, cs) : Infinity;
      const da = dh < HINT_FINE ? Math.min(dc, dh) : dc;
      ch.distA = da;
      if (da < FINE_LOAD && ch.fineState === 'none' && da < nextD && (!hintWait || dh < HINT_FINE || dc < 500)) { next = ch; nextD = da; nextH = dh < HINT_FINE; }
      else if (d > FINE_DROP && da > FINE_DROP && ch.fineState === 'ready') this.dropFine(ch);
      if (ch.fineState === 'ready') this.updateImagery(ch, d);
      let want = this.lodFor(d);
      if (want >= 64 && !ch.fine) want = 32;
      if (want < 32) want = 0;
      ch.wantLod = want;
      if (want !== ch.lod && !ch.queued) { ch.queued = true; this.buildQueue.push(ch); }
    }
    if (next && (this.loading < 6 || (nextH && this.loading < 8))) this.loadFine(next);
    const tu = performance.now();
    this.pumpUploads();
    const tu1 = performance.now();
    if (!hintWait) this.pumpImagery();
    if (this.patches.length) this.updatePatches(cam);
    if (this.blocks.length) this.updateBlocks(cam);
    if (this.buildQueue.length > 1) this.buildQueue.sort(byDist);
    const t0 = performance.now();
    if (this.worker && !this.syncBuild && budgetMs < 50) this.pumpBuilds();
    else while (this.buildQueue.length && performance.now() - t0 < budgetMs) {
      const ch = this.buildQueue.shift();
      ch.queued = false;
      if (ch.wantLod === ch.lod) continue;
      this.swapMesh(ch, ch.wantLod > 0 ? this.buildMesh(ch, ch.wantLod) : null, ch.wantLod);
    }
    const t1 = performance.now();
    const pk = this.peaks || (this.peaks = { update: 0, build: 0, upload: 0 });
    pk.update = Math.max(pk.update, t1 - t0 + (t0 - tu));
    pk.build = Math.max(pk.build, t1 - t0);
    pk.upload = Math.max(pk.upload, tu1 - tu);
  }

  updateWetNear() {
    const w = this.env && this.env.waterWet;
    const n = w && w.wetCount ? w.wetCount.value : 0;
    const F = n > 0 ? w.wetFall.value : null, B = n > 0 ? w.wetBase.value : null;
    for (const m of this.materials) {
      const u = m.uniforms;
      if (!u.wetNear || !u.uvOrigin) continue;
      let on = 0;
      if (B) {
        const x0 = u.uvOrigin.value.x, z0 = u.uvOrigin.value.y, s = u.uvSize.value;
        for (let i = 0; i < n && on < 2; i++) {
          const a = F[i], c = B[i], r = c.z * 1.5 + 6, R = c.z * 1.5 + 110;
          if (Math.max(x0 - c.x, 0, c.x - x0 - s) < r && Math.max(z0 - c.y, 0, c.y - z0 - s) < r) on = 2;
          else if (Math.max(x0 - Math.max(a.x, c.x) - R, 0, Math.min(a.x, c.x) - R - x0 - s) <= 0 && Math.max(z0 - Math.max(a.y, c.y) - R, 0, Math.min(a.y, c.y) - R - z0 - s) <= 0) on = Math.max(on, 1);
        }
      }
      u.wetNear.value = on;
    }
  }

  takePeaks() {
    const p = this.peaks || { update: 0, build: 0, upload: 0 };
    this.peaks = { update: 0, build: 0, upload: 0 };
    return { update: +p.update.toFixed(2), build: +p.build.toFixed(2), upload: +p.upload.toFixed(2) };
  }

  shadeUniforms() {
    const env = this.env;
    return {
      shadeMap: this.shared.shadeMap,
      worldOrigin: this.shared.worldOrigin,
      worldSize: this.shared.worldSize,
      skyAmbient: this.shared.skyAmbient,
      groundBounce: this.shared.groundBounce,
      sunDir: env.sunDir,
      sunColor: env.sunColor,
      fogColor: env.fogColor,
      fogDensity: env.fogDensity,
      fogHeight: env.fogHeight
    };
  }

  get lightingGLSL() {
    return LIGHT_GLSL;
  }

  rockTextures() {
    const out = {};
    for (const k of ROCK_KEYS) {
      const c = this.rock[k + 'C'].value, n = this.rock[k + 'N'].value;
      out[k] = { c: c && c.isDataTexture ? null : c, n: n && n.isDataTexture ? null : n, tileM: ROCK_TILE[k] };
    }
    out.palette = { grey: this.shared.limeGrey, warm: this.shared.limeWarm, streak: this.shared.limeStreak };
    return out;
  }

  patchRects() {
    return this.patches.map((p) => ({ id: p.id, kind: p.kind || 'exit', x0: p.x0, z0: p.z0, size: p.size, ready: p.state === 'ready', active: p.active, y: p.y, lip: p.lip }));
  }

  pendingBuilds() {
    return this.buildQueue.length;
  }

  stats() {
    let fine = 0, meshes = 0;
    if (this.chunks) for (const ch of this.chunks) { if (ch.fine) fine++; if (ch.mesh) meshes++; }
    let exits = 0, exitsLoading = 0;
    for (const p of this.patches) { if (p.active) exits++; if (p.state === 'loading') exitsLoading++; }
    let walls = 0, blocksReady = 0, blocksShown = 0, blockTris = 0;
    for (const b of this.blocks) { if (b.state === 'ready') blocksReady++; if (b.shown) { blocksShown++; walls++; blockTris += b.shown.userData.tris || 0; } }
    return { quality: this.quality, fine, meshes, walls, wallBusy: this.meshBusy, hi: this.counts.hi, ultra: this.counts.ultra, relief: this.counts.relief, loading: this.loading + exitsLoading, imgLoading: this.imgLoading, pending: this.buildQueue.length, exits, cacheMB: +(tileCache.bytes / 1e6).toFixed(1), cacheHits: tileCache.hits, cacheMisses: tileCache.misses, rock: this.rockTexList.length, blocks: blocksReady, blocksShown, blocksBusy: this.blockBusy + this.meshBusy, blockTris, uploads: this.uploads.length, gpuMB: +(this.gpuBytes() / 1e6).toFixed(1), bc1: !!this.bc1 };
  }
}
