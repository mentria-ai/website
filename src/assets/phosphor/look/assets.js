import * as THREE from 'three';
import { FILES } from './files.js';

export const HOME = '/assets/phosphor/look/d/';
export const STORE = 'mentria-phosphor-hd';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const pathOf = (name) => HOME + FILES[name][0];
export const sizeOf = (name) => FILES[name][1];

async function grab(name, signal) {
  const url = pathOf(name);
  try {
    if (typeof caches !== 'undefined') {
      const hit = await caches.match(url, { cacheName: STORE });
      if (hit) return await hit.blob();
    }
  } catch (_) {}
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal });
      if (!r.ok) throw new Error('Could not load ' + url);
      return await r.blob();
    } catch (e) {
      if (i > 2 || signal.aborted || navigator.onLine === false) throw e;
      await wait(300 * (i + 1));
    }
  }
}

const unpack = (blob) => new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();

function picture(blob) {
  return new Promise((ok, bad) => {
    const url = URL.createObjectURL(blob), i = new Image();
    i.decoding = 'async';
    i.onload = () => { URL.revokeObjectURL(url); ok(i); };
    i.onerror = () => { URL.revokeObjectURL(url); bad(new Error('Could not read a picture')); };
    i.src = url;
  });
}

export function createAssets(renderer, cfg) {
  const held = new Map(), loose = [];
  let heard = null;
  const max = renderer.capabilities.getMaxAnisotropy();

  function load(name, make) {
    const old = held.get(name);
    if (old) return old.p;
    const ctrl = new AbortController(), e = { done: false, stop: () => ctrl.abort(), p: null };
    e.p = grab(name, ctrl.signal).then((blob) => { e.done = true; if (heard && held.get(name) === e) heard(sizeOf(name)); return make(blob); });
    held.set(name, e);
    e.p.catch(() => { if (held.get(name) === e) held.delete(name); });
    return e.p;
  }

  async function texture(blob, o) {
    const t = new THREE.Texture(await picture(blob));
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.premultiplyAlpha = false;
    t.flipY = !o.raw;
    t.generateMipmaps = !o.flat;
    t.minFilter = o.flat ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = o.flat ? 1 : Math.min(max, cfg.aniso);
    t.needsUpdate = true;
    renderer.initTexture(t);
    return t;
  }

  async function env(blob, info) {
    const b = new Uint32Array(await unpack(blob)), mips = [];
    let at = 0;
    for (const [h, w] of info.env) { mips.push({ data: b.subarray(at, at + w * h), width: w, height: h }); at += w * h; }
    const end = info.env[info.env.length - 1], last = mips[mips.length - 1];
    let w = end[1] / 2, h = end[0] / 2;
    while (w >= 1) { const hh = Math.max(1, Math.floor(h)); mips.push({ data: new Uint32Array(w * hh).fill(last.data[0]), width: w, height: hh }); w = Math.floor(w / 2); h /= 2; }
    const t = new THREE.DataTexture(mips[0].data, mips[0].width, mips[0].height, THREE.RGBFormat, THREE.UnsignedInt5999Type);
    t.mipmaps = mips; t.internalFormat = 'RGB9_E5';
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
    return t;
  }

  async function probes(blob, grid) {
    const src = new Uint8Array(await unpack(blob)), nx = grid.nx, nz = grid.nz, ny = grid.ys.length;
    const d = new Uint8Array(nx * ny * 6 * nz * 4);
    for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) for (let k = 0; k < 6; k++) {
      const s = (((y * nz + z) * nx + x) * 6 + k) * 3, t = ((z * (ny * 6) + (k * ny + y)) * nx + x) * 4;
      d[t] = src[s]; d[t + 1] = src[s + 1]; d[t + 2] = src[s + 2]; d[t + 3] = 255;
    }
    const t = new THREE.Data3DTexture(d, nx, ny * 6, nz);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    return t;
  }

  function keepOnly(names) {
    for (const [name, e] of Array.from(held)) {
      if (names.has(name)) continue;
      held.delete(name);
      if (!e.done) e.stop();
      e.p.then((v) => { if (v && v.isTexture) v.dispose(); }).catch(() => {});
    }
  }

  function noise() {
    const S = 256, d = new Uint8Array(S * S * 4);
    const rnd = (s) => () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const layer = (cells, seed, oct, gain) => {
      const out = new Float32Array(S * S);
      let amp = 1, tot = 0;
      for (let o = 0; o < oct; o++) {
        const c = cells << o, r = rnd(seed + o * 77), g = new Float32Array(c * c);
        for (let i = 0; i < g.length; i++) g[i] = r();
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
          const u = x / S * c, v = y / S * c, xi = Math.floor(u), yi = Math.floor(v), f = u - xi, k = v - yi, a = f * f * (3 - 2 * f), b = k * k * (3 - 2 * k), x1 = (xi + 1) % c, y1 = (yi + 1) % c;
          out[y * S + x] += amp * ((g[yi * c + xi] * (1 - a) + g[yi * c + x1] * a) * (1 - b) + (g[y1 * c + xi] * (1 - a) + g[y1 * c + x1] * a) * b);
        }
        tot += amp; amp *= gain;
      }
      let lo = 1e9, hi = -1e9;
      for (let i = 0; i < out.length; i++) { out[i] /= tot; lo = Math.min(lo, out[i]); hi = Math.max(hi, out[i]); }
      for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
      return out;
    };
    const A = layer(4, 11, 5, 0.55), B = layer(8, 23, 5, 0.6), C = layer(5, 37, 4, 0.5), r = rnd(5);
    for (let i = 0; i < S * S; i++) { d[i * 4] = A[i] * 255; d[i * 4 + 1] = B[i] * 255; d[i * 4 + 2] = C[i] * 255; d[i * 4 + 3] = r() * 255; }
    const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    loose.push(t);
    return t;
  }

  function solid(r, g, b, a) {
    const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
    t.needsUpdate = true;
    loose.push(t);
    return t;
  }

  return {
    has: (name) => held.has(name) && held.get(name).done,
    hear(f) { heard = f; },
    tex: (name, o) => load(name, (b) => texture(b, o || {})),
    env: (name, info) => load(name, (b) => env(b, info)),
    probes: (name, grid) => load(name, (b) => probes(b, grid)),
    bytes: (name) => load(name, unpack),
    keepOnly, noise, solid,
    dispose() { keepOnly(new Set()); loose.forEach((t) => t.dispose()); loose.length = 0; }
  };
}
