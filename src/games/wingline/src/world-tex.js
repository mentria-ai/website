import * as THREE from 'three';
import { encodeBC1, buildMips } from './perf.js';

function mipsAlpha(rgba, w, h) {
  const out = [{ data: rgba, width: w, height: h }];
  let src = rgba, sw = w, sh = h;
  while (sw > 1 || sh > 1) {
    const dw = Math.max(1, sw >> 1), dh = Math.max(1, sh >> 1);
    const dst = new Uint8Array(dw * dh * 4);
    for (let y = 0; y < dh; y++) {
      const y0 = Math.min(sh - 1, y * 2), y1 = Math.min(sh - 1, y * 2 + 1);
      for (let x = 0; x < dw; x++) {
        const x0 = Math.min(sw - 1, x * 2), x1 = Math.min(sw - 1, x * 2 + 1);
        const a = (y0 * sw + x0) * 4, b = (y0 * sw + x1) * 4, c = (y1 * sw + x0) * 4, d = (y1 * sw + x1) * 4, o = (y * dw + x) * 4;
        const wa = src[a + 3] + 1, wb = src[b + 3] + 1, wc = src[c + 3] + 1, wd = src[d + 3] + 1, ws = wa + wb + wc + wd;
        for (let k = 0; k < 3; k++) dst[o + k] = L2S[(((S2L[src[a + k]] * wa + S2L[src[b + k]] * wb + S2L[src[c + k]] * wc + S2L[src[d + k]] * wd) / ws) * 4095.99) | 0];
        dst[o + 3] = (src[a + 3] + src[b + 3] + src[c + 3] + src[d + 3] + 2) >> 2;
      }
    }
    out.push({ data: dst, width: dw, height: dh });
    src = dst; sw = dw; sh = dh;
  }
  return out;
}

function fillClear(px, w, h) {
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4) {
    let r = 0, g = 0, b = 0, n = 0, m = 0;
    for (let j = by; j < Math.min(h, by + 4); j++) for (let i = bx; i < Math.min(w, bx + 4); i++) {
      const k = (j * w + i) * 4;
      if (px[k + 3] >= 24) { r += px[k]; g += px[k + 1]; b += px[k + 2]; n++; } else m++;
    }
    if (!n || !m) continue;
    r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
    for (let j = by; j < Math.min(h, by + 4); j++) for (let i = bx; i < Math.min(w, bx + 4); i++) {
      const k = (j * w + i) * 4;
      if (px[k + 3] < 24) { px[k] = r; px[k + 1] = g; px[k + 2] = b; }
    }
  }
}

function encodeBC3(px, w, h, out, quality) {
  const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2);
  const colour = encodeBC1(px, w, h, null, quality);
  const dst = out || new Uint8Array(bw * bh * 16);
  const A = new Uint8Array(16);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let lo = 255, hi = 0;
    for (let j = 0; j < 4; j++) {
      const yy = Math.min(h - 1, by * 4 + j);
      for (let i = 0; i < 4; i++) {
        const xx = Math.min(w - 1, bx * 4 + i);
        const a = px[(yy * w + xx) * 4 + 3];
        A[j * 4 + i] = a;
        if (a < lo) lo = a;
        if (a > hi) hi = a;
      }
    }
    const o = (by * bw + bx) * 16;
    dst[o] = hi; dst[o + 1] = lo;
    let bits0 = 0, bits1 = 0;
    if (hi > lo) {
      const sc = 7 / (hi - lo);
      for (let k = 0; k < 16; k++) {
        const p = Math.round((hi - A[k]) * sc);
        const idx = p === 0 ? 0 : p === 7 ? 1 : p + 1;
        if (k < 8) bits0 |= idx << (k * 3); else bits1 |= idx << ((k - 8) * 3);
      }
    }
    dst[o + 2] = bits0 & 255; dst[o + 3] = (bits0 >> 8) & 255; dst[o + 4] = (bits0 >> 16) & 255;
    dst[o + 5] = bits1 & 255; dst[o + 6] = (bits1 >> 8) & 255; dst[o + 7] = (bits1 >> 16) & 255;
    const c = (by * bw + bx) * 8;
    for (let k = 0; k < 8; k++) dst[o + 8 + k] = colour[c + k];
  }
  return dst;
}

const WORKER_SRC = () => [
  'const S2L = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; S2L[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }',
  'const L2S = new Uint8Array(4096); for (let i = 0; i < 4096; i++) { const l = i / 4095; const s = l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055; L2S[i] = Math.max(0, Math.min(255, Math.round(s * 255))); }',
  buildMips.toString(),
  encodeBC1.toString(),
  mipsAlpha.toString(),
  fillClear.toString(),
  encodeBC3.toString(),
  'function pixelsOf(src, w, h, layers) {',
  '  if (src && src.data) return src.data;',
  '  const cv = new OffscreenCanvas(w, h * layers);',
  '  const cx = cv.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" });',
  '  cx.drawImage(src, 0, 0);',
  '  if (src.close) src.close();',
  '  return cx.getImageData(0, 0, w, h * layers).data;',
  '}',
  'self.onmessage = (e) => {',
  '  const { id, src, w, h, layers, alpha, coverage, premul, srgb, quality, flipLayers } = e.data;',
  '  try {',
  '    const t0 = performance.now();',
  '    const px = pixelsOf(src, w, h, layers);',
  '    const per = w * h * 4, chains = [];',
  '    for (let l = 0; l < layers; l++) {',
  '      let lp;',
  '      if (flipLayers) { lp = new Uint8Array(per); const row = w * 4; for (let y = 0; y < h; y++) { const s = (l * h + (h - 1 - y)) * row; lp.set(px.subarray(s, s + row), y * row); } }',
  '      else lp = new Uint8Array(px.buffer, px.byteOffset + l * per, per).slice();',
  '      if (premul) for (let k = 0; k < lp.length; k += 4) { const a = lp[k + 3] / 255; lp[k] = Math.round(lp[k] * a); lp[k + 1] = Math.round(lp[k + 1] * a); lp[k + 2] = Math.round(lp[k + 2] * a); }',
  '      chains.push(alpha && coverage && !premul ? mipsAlpha(lp, w, h) : buildMips(lp, w, h, !srgb));',
  '    }',
  '    const bs = alpha ? 16 : 8, mipmaps = [], bufs = [];',
  '    for (let lv = 0; lv < chains[0].length; lv++) {',
  '      const lw = chains[0][lv].width, lh = chains[0][lv].height;',
  '      const size = Math.max(1, (lw + 3) >> 2) * Math.max(1, (lh + 3) >> 2) * bs;',
  '      const data = new Uint8Array(size * layers);',
  '      for (let l = 0; l < layers; l++) {',
  '        const d = chains[l][lv].data;',
  '        if (alpha) { if (coverage && !premul) fillClear(d, lw, lh); encodeBC3(d, lw, lh, data.subarray(l * size, (l + 1) * size), quality); }',
  '        else encodeBC1(d, lw, lh, data.subarray(l * size, (l + 1) * size), quality);',
  '      }',
  '      mipmaps.push({ data, width: lw, height: lh }); bufs.push(data.buffer);',
  '    }',
  '    self.postMessage({ id, ok: true, mipmaps, ms: performance.now() - t0 }, bufs);',
  '  } catch (err) { self.postMessage({ id, ok: false, error: String(err && err.message || err) }); }',
  '};'
].join('\n');

let shared = null;

function pool() {
  if (shared) return shared;
  const jobs = new Map();
  let seq = 0, w = null, url = null;
  const get = () => {
    if (w) return w;
    url = URL.createObjectURL(new Blob([WORKER_SRC()], { type: 'text/javascript' }));
    w = new Worker(url);
    w.onmessage = (e) => { const j = jobs.get(e.data.id); if (!j) return; jobs.delete(e.data.id); if (e.data.ok) j.resolve(e.data); else j.reject(new Error(e.data.error)); };
    w.onerror = () => { for (const [, j] of jobs) j.reject(new Error('worker error')); jobs.clear(); };
    return w;
  };
  shared = {
    run(msg, transfer) {
      const id = ++seq;
      return new Promise((resolve, reject) => {
        jobs.set(id, { resolve, reject });
        try { get().postMessage(Object.assign({ id }, msg), transfer || []); } catch (err) { jobs.delete(id); reject(err); }
      });
    }
  };
  return shared;
}

export function bcSupported(renderer) {
  try {
    const ex = renderer && renderer.extensions;
    return !!(ex && ex.has('WEBGL_compressed_texture_s3tc') && ex.has('WEBGL_compressed_texture_s3tc_srgb')) && typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined';
  } catch (_) { return false; }
}

export function compressTexture(src, opts = {}) {
  const layers = opts.layers || 1;
  const w = opts.width || src.width, h = opts.height || (src.height / layers);
  const transfer = [];
  if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) transfer.push(src);
  else if (src && src.data && src.data.buffer && opts.transfer) transfer.push(src.data.buffer);
  const msg = { src: src && src.data ? { data: src.data } : src, w, h, layers, alpha: !!opts.alpha, coverage: opts.coverage !== false, premul: !!opts.premul, srgb: opts.srgb !== false, quality: opts.quality == null ? 1 : opts.quality, flipLayers: !!opts.flipLayers };
  return pool().run(msg, transfer).then((res) => {
    const fmt = opts.alpha ? THREE.RGBA_S3TC_DXT5_Format : THREE.RGB_S3TC_DXT1_Format;
    const t = layers > 1 || opts.array ? new THREE.CompressedArrayTexture(res.mipmaps, w, h, layers, fmt, THREE.UnsignedByteType) : new THREE.CompressedTexture(res.mipmaps, w, h, fmt, THREE.UnsignedByteType);
    t.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.flipY = false;
    t.wrapS = opts.wrapS || THREE.ClampToEdgeWrapping;
    t.wrapT = opts.wrapT || THREE.ClampToEdgeWrapping;
    if (opts.anisotropy) t.anisotropy = opts.anisotropy;
    t.userData.bc = { ms: Math.round(res.ms), bytes: res.mipmaps.reduce((a, m) => a + m.data.byteLength, 0) };
    t.needsUpdate = true;
    return t;
  });
}
