import { decodePng16 } from './png16.js';
import { buildMips, encodeBC1 } from './perf.js';

function mipsN(src, w, h, c) {
  const out = [{ data: src, width: w, height: h }];
  let a = src, sw = w, sh = h;
  while (sw > 1 || sh > 1) {
    const dw = Math.max(1, sw >> 1), dh = Math.max(1, sh >> 1);
    const b = new Uint8Array(dw * dh * c);
    for (let y = 0; y < dh; y++) {
      const y0 = Math.min(sh - 1, y * 2) * sw, y1 = Math.min(sh - 1, y * 2 + 1) * sw;
      for (let x = 0; x < dw; x++) {
        const x0 = Math.min(sw - 1, x * 2), x1 = Math.min(sw - 1, x * 2 + 1);
        for (let k = 0; k < c; k++) b[(y * dw + x) * c + k] = (a[(y0 + x0) * c + k] + a[(y0 + x1) * c + k] + a[(y1 + x0) * c + k] + a[(y1 + x1) * c + k] + 2) >> 2;
      }
    }
    out.push({ data: b, width: dw, height: dh });
    a = b; sw = dw; sh = dh;
  }
  return out;
}

function bc4Block(src, w, h, c, k, bx, by, dst, o) {
  let lo = 255, hi = 0;
  const v = new Uint8Array(16);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const x = Math.min(w - 1, bx * 4 + i), y = Math.min(h - 1, by * 4 + j);
    const q = src[(y * w + x) * c + k];
    v[j * 4 + i] = q;
    if (q < lo) lo = q;
    if (q > hi) hi = q;
  }
  dst[o] = hi; dst[o + 1] = lo;
  let a = 0, b = 0;
  const span = hi - lo;
  for (let t = 0; t < 16; t++) {
    let idx = 0;
    if (span > 0) {
      const q = Math.round((v[t] - lo) * 7 / span);
      idx = q === 7 ? 0 : q === 0 ? 1 : 8 - q;
    }
    if (t < 8) a |= idx << (t * 3); else b |= idx << ((t - 8) * 3);
  }
  dst[o + 2] = a & 255; dst[o + 3] = (a >> 8) & 255; dst[o + 4] = (a >> 16) & 255;
  dst[o + 5] = b & 255; dst[o + 6] = (b >> 8) & 255; dst[o + 7] = (b >> 16) & 255;
}

function encodeRGTC(src, w, h, c) {
  const bw = (w + 3) >> 2, bh = (h + 3) >> 2;
  const dst = new Uint8Array(bw * bh * 8 * c);
  let o = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) for (let k = 0; k < c; k++) { bc4Block(src, w, h, c, k, bx, by, dst, o); o += 8; }
  return dst;
}

function packBC1(src, n) {
  const tw = (n + 3) & ~3;
  const rgba = new Uint8Array(tw * tw * 4);
  for (let j = 0; j < tw; j++) {
    const sj = Math.min(n - 1, j) * n;
    for (let i = 0; i < tw; i++) {
      const s = (sj + Math.min(n - 1, i)) * 4, o = (j * tw + i) * 4;
      rgba[o] = src[s]; rgba[o + 1] = src[s + 1]; rgba[o + 2] = src[s + 2]; rgba[o + 3] = 255;
    }
  }
  const mips = buildMips(rgba, tw, tw, true).map((l) => ({ data: encodeBC1(l.data, l.width, l.height, null, 2), width: l.width, height: l.height }));
  return { mips, w: tw };
}

const blocks = new Map();
let coarse = null;

function hash1(n) {
  let x = Math.imul(n | 0, 0x27d4eb2d) ^ 0x165667b1;
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function hash3(i, j, k) {
  return hash1(i * 73856093 ^ j * 19349663 ^ k * 83492791);
}

function vnoise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  const c00 = l(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), fx), c10 = l(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), fx);
  const c01 = l(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), fx), c11 = l(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), fx);
  return l(l(c00, c10, fy), l(c01, c11, fy), fz);
}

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

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function relief(x, y, z) {
  const warp = (vnoise3(x / 160, 3.7, z / 160) - 0.5) * 14 + (vnoise3(x / 37, 1.3, z / 37) - 0.5) * 3;
  const yb = y + warp;
  const base = 5.2;
  const k0 = Math.floor(yb / base);
  let k = k0, lo = 0, hi = 0;
  for (let t = k0 - 1; t <= k0 + 1; t++) {
    const a = t * base + (hash1(t) - 0.5) * 3.6, b = (t + 1) * base + (hash1(t + 1) - 0.5) * 3.6;
    if (yb >= a && yb < b) { k = t; lo = a; hi = b; break; }
  }
  if (hi <= lo) { lo = k0 * base; hi = lo + base; }
  const t = (yb - lo) / (hi - lo);
  const depth = 0.25 + 0.75 * hash1(k * 7 + 3);
  const reach = smooth(0.32, 0.62, vnoise3(x / 34 + k * 3.1, k * 0.7, z / 34));
  const under = (1 - smooth(0.0, 0.38, t)) * depth * reach;
  const joints = smooth(0.55, 0.8, vnoise3(x / 9, y / 26, z / 9)) * 0.45;
  const blocky = (vnoise3(x / 4.5, y / 3.5, z / 4.5) - 0.5) * 0.25;
  return Math.min(1, Math.max(0, under + joints + blocky + 0.12));
}

function boxBlur(src, row, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let j = 0; j < row; j++) {
    let s = 0, c = 0;
    for (let i = -r; i <= r; i++) if (i >= 0 && i < row) { s += src[j * row + i]; c++; }
    for (let i = 0; i < row; i++) {
      tmp[j * row + i] = s / c;
      const a = i - r, b = i + r + 1;
      if (a >= 0) { s -= src[j * row + a]; c--; }
      if (b < row) { s += src[j * row + b]; c++; }
    }
  }
  for (let i = 0; i < row; i++) {
    let s = 0, c = 0;
    for (let j = -r; j <= r; j++) if (j >= 0 && j < row) { s += tmp[j * row + i]; c++; }
    for (let j = 0; j < row; j++) {
      out[j * row + i] = s / c;
      const a = j - r, b = j + r + 1;
      if (a >= 0) { s -= tmp[a * row + i]; c--; }
      if (b < row) { s += tmp[b * row + i]; c++; }
    }
  }
  return out;
}

function fineAt(fine, x0c, z0c, sizeC, x, z) {
  const s = sizeC / 256;
  const fx = Math.min(Math.max((x - x0c) / s, 0), 255.999), fz = Math.min(Math.max((z - z0c) / s, 0), 255.999);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const a = fine[j * 257 + i], b = fine[j * 257 + i + 1], c = fine[(j + 1) * 257 + i], d = fine[(j + 1) * 257 + i + 1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function coarseAt(x, z) {
  const c = coarse;
  const n = c.n;
  const fx = Math.min(Math.max((x + c.half) / c.step, 0), n - 1.001), fz = Math.min(Math.max((z + c.half) / c.step, 0), n - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const h = c.h;
  const a = h[j * n + i], b = h[j * n + i + 1], cc = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1];
  return a + (b - a) * u + (cc - a) * v + (a - b - cc + d) * u * v;
}

function heightSampler(B) {
  const N = B.n + 1, gs = B.size / B.n, H = B.hts;
  return (x, z) => {
    if (x >= B.x0 && x <= B.x0 + B.size && z >= B.z0 && z <= B.z0 + B.size) {
      const fx = Math.min((x - B.x0) / gs, B.n - 0.001), fz = Math.min((z - B.z0) / gs, B.n - 0.001);
      const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
      const a = H[j * N + i], b = H[j * N + i + 1], c = H[(j + 1) * N + i], d = H[(j + 1) * N + i + 1];
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
    if (B.fine && x >= B.cx0 && x <= B.cx0 + B.csize && z >= B.cz0 && z <= B.cz0 + B.csize) return fineAt(B.fine, B.cx0, B.cz0, B.csize, x, z);
    if (coarse) return coarseAt(x, z);
    return -1e9;
  };
}

const SUN_T = [];
for (let t = 0.6; t < 1600; t *= 1.28) SUN_T.push(t);
const SKY_T = [0.6, 1.2, 2.1, 3.4, 5.2, 8, 12];
const SKY_D = [];
for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * Math.PI * 2; SKY_D.push([Math.cos(a), Math.sin(a)]); }

function occlusion(B, px, py, pz, disp, dmag, coreN, nv, sun, amp, gradAt, edgeW) {
  const out = new Uint8Array(nv * 2);
  if (!sun) return out;
  const H = heightSampler(B);
  const sh = Math.hypot(sun[0], sun[2]);
  const sx = sun[0] / sh, sz = sun[2] / sh, tanEl = sun[1] / sh, el = Math.atan(tanEl);
  const w = 2.2 * Math.PI / 180;
  for (let k = 0; k < coreN; k++) {
    if (edgeW[k] <= 0) continue;
    const x = px[k], y = py[k], z = pz[k];
    let mt = -1e9;
    for (const t of SUN_T) {
      const h = H(x + sx * t, z + sz * t);
      const m = (h - y - 0.25 - 0.004 * t) / t;
      if (m > mt) { mt = m; if (mt > tanEl + 0.2) break; }
    }
    let vis = Math.min(1, Math.max(0, 0.5 + (el - Math.atan(mt)) / (2 * w)));
    vis = vis * vis * (3 - 2 * vis);
    const g = gradAt(x, z);
    if (disp && dmag[k] > 0.02 && vis > 0) {
      const ox = -g[0] / (g[2] || 1), oz = -g[1] / (g[2] || 1);
      const cphi = sx * ox + sz * oz;
      if (cphi > 0.03) {
        let occR = 0;
        for (const t of [0.25, 0.5, 0.8, 1.2, 1.7, 2.3, 3.1]) {
          const out_ = dmag[k] - t * cphi;
          if (out_ <= 0) break;
          const d2 = amp * relief(x + sx * t, y + t * tanEl, z + sz * t) * g[3];
          const o = Math.min(1, Math.max(0, (out_ - d2) / 0.25));
          if (o > occR) occR = o;
        }
        vis *= 1 - occR;
      }
    }
    let occ = 0;
    for (const [dx, dz] of SKY_D) {
      let ht = -1e9;
      for (const t of SKY_T) {
        const m = (H(x + dx * t, z + dz * t) - y - 0.1) / t;
        if (m > ht) ht = m;
      }
      const gd = g[0] * dx + g[1] * dz;
      const st = ht / Math.sqrt(1 + ht * ht), sg = gd / Math.sqrt(1 + gd * gd);
      occ += Math.min(1, Math.max(0, st - sg));
    }
    occ /= 8;
    const ew = edgeW[k];
    out[k * 2] = Math.round((1 - vis) * ew * 255);
    out[k * 2 + 1] = Math.round(Math.min(0.7, Math.max(0, occ * 1.25 - 0.04)) * ew * 255);
  }
  return out;
}

function blockMesh(B, step, slice, amp, holes, sun) {
  const n = B.n / step, N = B.n + 1, row = n + 1, sp = B.size / n;
  const px = [], py = [], pz = [];
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = B.x0 + i * sp, z = B.z0 + j * sp;
      px.push(x); py.push(B.hts[j * step * N + i * step]); pz.push(z);
    }
  }
  const grid = row * row;
  const cutQuad = (i, j) => {
    if (!holes.length) return false;
    const qx0 = B.x0 + i * sp, qz0 = B.z0 + j * sp;
    for (const h of holes) if (qx0 >= h[0] - 0.01 && qx0 + sp <= h[0] + h[2] + 0.01 && qz0 >= h[1] - 0.01 && qz0 + sp <= h[1] + h[2] + 0.01) return true;
    return false;
  };
  const idx = [];
  const crossCache = new Map();
  const crossings = (a, b) => {
    const lo = a < b ? a : b, hi = a < b ? b : a;
    const key = lo * 4194304 + hi;
    let c = crossCache.get(key);
    if (c) return lo === a ? c : c.rev || (c.rev = c.slice().reverse());
    c = [];
    const ya = py[lo], yb = py[hi];
    const y0 = Math.min(ya, yb), y1 = Math.max(ya, yb);
    const m0 = Math.floor(y0 / slice) + 1, m1 = Math.ceil(y1 / slice) - 1;
    const up = yb > ya;
    for (let q = 0; q <= m1 - m0; q++) {
      const m = up ? m0 + q : m1 - q;
      const y = m * slice;
      if (!(y > y0 && y < y1)) continue;
      const t = (y - ya) / (yb - ya);
      const v = px.length;
      px.push(px[lo] + (px[hi] - px[lo]) * t);
      py.push(y);
      pz.push(pz[lo] + (pz[hi] - pz[lo]) * t);
      c.push(v);
    }
    crossCache.set(key, c);
    return lo === a ? c : c.rev || (c.rev = c.slice().reverse());
  };
  const per = [], poly = [];
  const triSliced = (a, b, c) => {
    const ya = py[a], yb = py[b], yc = py[c];
    const ymin = Math.min(ya, yb, yc), ymax = Math.max(ya, yb, yc);
    const m0 = Math.floor(ymin / slice), m1 = Math.floor(ymax / slice);
    if (m0 === m1) { idx.push(a, b, c); return; }
    per.length = 0;
    per.push(a); for (const v of crossings(a, b)) per.push(v);
    per.push(b); for (const v of crossings(b, c)) per.push(v);
    per.push(c); for (const v of crossings(c, a)) per.push(v);
    const L = per.length;
    for (let m = m0; m <= m1; m++) {
      const lo = m * slice, hi = (m + 1) * slice;
      let start = 0;
      for (let k = 0; k < L; k++) {
        const y = py[per[k]], yp = py[per[(k + L - 1) % L]];
        if (y >= lo && y <= hi && !(yp >= lo && yp <= hi)) { start = k; break; }
      }
      poly.length = 0;
      for (let k = 0; k < L; k++) {
        const v = per[(start + k) % L], y = py[v];
        if (y >= lo && y <= hi) poly.push(v);
      }
      if (poly.length < 3) continue;
      for (let k = 1; k + 1 < poly.length; k++) idx.push(poly[0], poly[k], poly[k + 1]);
    }
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (cutQuad(i, j)) continue;
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      if (slice > 0) { triSliced(a, c, b); triSliced(b, c, d); }
      else idx.push(a, c, b, b, c, d);
    }
  }
  const ring = [];
  for (let i = 0; i < n; i++) ring.push(i);
  for (let j = 0; j < n; j++) ring.push(j * row + n);
  for (let i = n; i > 0; i--) ring.push(n * row + i);
  for (let j = n; j > 0; j--) ring.push(j * row);
  const coreN = px.length;
  for (const k of ring) { px.push(px[k]); py.push(py[k] - 2.5); pz.push(pz[k]); }
  const m = ring.length;
  for (let k = 0; k < m; k++) {
    const a = ring[k], b = ring[(k + 1) % m];
    const sa = coreN + k, sb = coreN + ((k + 1) % m);
    idx.push(a, b, sa, b, sb, sa);
  }
  const nv = px.length;
  const disp = new Float32Array(nv * 3);
  let maxD = 0;
  {
    if (!B.grad) {
      const sm = boxBlur(B.hts, N, 6);
      const gs = B.size / B.n;
      const gx = new Float32Array(N * N), gz = new Float32Array(N * N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const i0 = Math.max(0, i - 1), i1 = Math.min(B.n, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(B.n, j + 1);
        gx[j * N + i] = (sm[j * N + i1] - sm[j * N + i0]) / ((i1 - i0) * gs);
        gz[j * N + i] = (sm[j1 * N + i] - sm[j0 * N + i]) / ((j1 - j0) * gs);
      }
      B.grad = [gx, gz];
    }
  }
  const [GX, GZ] = B.grad;
  const gsz = B.size / B.n;
  const bil = (A, fx, fz) => {
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = A[j * N + i], b = A[j * N + i + 1], c = A[(j + 1) * N + i], e = A[(j + 1) * N + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
  };
  const gtmp = [0, 0, 0, 0];
  const gradAt = (x, z) => {
    const fx = Math.min(Math.max((x - B.x0) / gsz, 0), B.n - 0.001), fz = Math.min(Math.max((z - B.z0) / gsz, 0), B.n - 0.001);
    const gx = bil(GX, fx, fz), gz = bil(GZ, fx, fz);
    gtmp[0] = gx; gtmp[1] = gz; gtmp[2] = Math.hypot(gx, gz); gtmp[3] = smooth(2.0, 3.6, gtmp[2]);
    return gtmp;
  };
  const dmag = new Float32Array(nv);
  const edgeW = new Float32Array(nv);
  const edgeN = new Float32Array(nv);
  for (let k = 0; k < coreN; k++) {
    let edge = Math.min(px[k] - B.x0, B.x0 + B.size - px[k], pz[k] - B.z0, B.z0 + B.size - pz[k]);
    for (const hr of holes) {
      const dx = Math.max(hr[0] - px[k], 0, px[k] - (hr[0] + hr[2])), dz = Math.max(hr[1] - pz[k], 0, pz[k] - (hr[1] + hr[2]));
      edge = Math.min(edge, Math.hypot(dx, dz));
    }
    edgeW[k] = smooth(0.5, 4.0, edge);
    edgeN[k] = smooth(0.5, 9.0, edge);
  }
  if (slice > 0 && amp > 0) {
    const gs = gsz;
    for (let k = 0; k < coreN; k++) {
      const fx = Math.min(Math.max((px[k] - B.x0) / gs, 0), B.n - 0.001), fz = Math.min(Math.max((pz[k] - B.z0) / gs, 0), B.n - 0.001);
      const gx = bil(GX, fx, fz), gz = bil(GZ, fx, fz);
      const g = Math.hypot(gx, gz);
      const ws = smooth(2.0, 3.6, g);
      if (ws <= 0) continue;
      const wb = edgeW[k];
      if (wb <= 0) continue;
      const d = amp * relief(px[k], py[k], pz[k]) * ws * wb;
      disp[k * 3] = gx / g * d;
      disp[k * 3 + 2] = gz / g * d;
      dmag[k] = d;
      if (d > maxD) maxD = d;
    }
  }
  const nrm = new Float32Array(nv * 3);
  const T = idx.length - m * 6;
  for (let t = 0; t < T; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ax = px[a] + disp[a * 3], ay = py[a], az = pz[a] + disp[a * 3 + 2];
    const ux = px[b] + disp[b * 3] - ax, uy = py[b] - ay, uz = pz[b] + disp[b * 3 + 2] - az;
    const vx = px[c] + disp[c * 3] - ax, vy = py[c] - ay, vz = pz[c] + disp[c * 3 + 2] - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    nrm[a * 3] += cx; nrm[a * 3 + 1] += cy; nrm[a * 3 + 2] += cz;
    nrm[b * 3] += cx; nrm[b * 3 + 1] += cy; nrm[b * 3 + 2] += cz;
    nrm[c * 3] += cx; nrm[c * 3 + 1] += cy; nrm[c * 3 + 2] += cz;
  }
  const pos = new Float32Array(nv * 3);
  const wn = new Int8Array(nv * 3);
  const ww = new Uint8Array(nv);
  const skirt = new Uint8Array(nv);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let k = 0; k < nv; k++) {
    const x = px[k], y = py[k], z = pz[k];
    pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (z < z0) z0 = z;
    if (x > x1) x1 = x; if (y > y1) y1 = y; if (z > z1) z1 = z;
    if (k >= coreN) { skirt[k] = 255; continue; }
    const l = Math.hypot(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]);
    if (l > 0) {
      wn[k * 3] = Math.round(nrm[k * 3] / l * 127);
      wn[k * 3 + 1] = Math.round(nrm[k * 3 + 1] / l * 127);
      wn[k * 3 + 2] = Math.round(nrm[k * 3 + 2] / l * 127);
      ww[k] = Math.round(255 * edgeN[k]);
    }
  }
  const occ = occlusion(B, px, py, pz, maxD > 0, dmag, coreN, nv, sun, amp, gradAt, edgeN);
  const index = nv > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
  const cxm = (x0 + x1) / 2, cym = (y0 + y1) / 2, czm = (z0 + z1) / 2;
  const radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + maxD;
  return { step, slice, pos, disp: maxD > 0 ? disp : null, wn, ww, skirt, occ, index, verts: nv, tris: idx.length / 3, sphere: [cxm, cym, czm, radius], box: [x0, y0, z0, x1, y1, z1] };
}

function chunkMesh(d) {
  const n = d.n, row = n + 1, grid = row * row, step = d.size / n;
  const fine = d.fine, useFine = !!fine && n >= 64, stride = useFine ? 256 / n : 0;
  const ring = [];
  for (let i = 0; i < n; i++) ring.push(i);
  for (let j = 0; j < n; j++) ring.push(j * row + n);
  for (let i = n; i > 0; i--) ring.push(n * row + i);
  for (let j = n; j > 0; j--) ring.push(j * row);
  const m = ring.length;
  const pos = new Float32Array((grid + m) * 3);
  for (let j = 0; j <= n; j++) {
    const z = d.z0 + j * step;
    for (let i = 0; i <= n; i++) {
      const x = d.x0 + i * step, k = (j * row + i) * 3;
      pos[k] = x;
      pos[k + 1] = useFine ? fine[j * stride * 257 + i * stride] : coarse ? coarseAt(x, z) : 0;
      pos[k + 2] = z;
    }
  }
  for (let k = 0; k < m; k++) {
    const src = ring[k] * 3, dst = (grid + k) * 3;
    pos[dst] = pos[src]; pos[dst + 1] = pos[src + 1] - d.skirtLen; pos[dst + 2] = pos[src + 2];
  }
  const eps = 0.01;
  let index = null;
  const holes = d.holes || [];
  if (holes.length) {
    const cut = new Uint8Array(n * n);
    let cutN = 0;
    for (const p of holes) {
      const i0 = Math.max(0, Math.ceil((p[0] - eps - d.x0) / step)), i1 = Math.min(n, Math.floor((p[0] + p[2] + eps - d.x0) / step));
      const j0 = Math.max(0, Math.ceil((p[1] - eps - d.z0) / step)), j1 = Math.min(n, Math.floor((p[1] + p[2] + eps - d.z0) / step));
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (!cut[j * n + i]) { cut[j * n + i] = 1; cutN++; }
    }
    index = grid + m > 65535 ? new Uint32Array((n * n - cutN) * 6 + m * 6) : new Uint16Array((n * n - cutN) * 6 + m * 6);
    let q = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (cut[j * n + i]) continue;
      const a = j * row + i, b = a + 1, c = a + row, e = c + 1;
      index[q++] = a; index[q++] = c; index[q++] = b; index[q++] = b; index[q++] = c; index[q++] = e;
    }
    for (let k = 0; k < m; k++) {
      const a = ring[k], b = ring[(k + 1) % m], sa = grid + k, sb = grid + ((k + 1) % m);
      index[q++] = a; index[q++] = b; index[q++] = sa; index[q++] = b; index[q++] = sb; index[q++] = sa;
    }
  }
  let morph = null;
  if (d.morph && useFine) {
    const fixed = new Uint8Array(grid);
    for (const p of holes) {
      const i0 = Math.max(0, Math.ceil((p[0] - eps - d.x0) / step)), i1 = Math.min(n, Math.floor((p[0] + p[2] + eps - d.x0) / step));
      const j0 = Math.max(0, Math.ceil((p[1] - eps - d.z0) / step)), j1 = Math.min(n, Math.floor((p[1] + p[2] + eps - d.z0) / step));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fixed[j * row + i] = 1;
    }
    morph = new Float32Array(grid + m);
    const half = n / 2, crow = half + 1, C = new Float32Array(crow * crow), fineC = half >= 64;
    for (let j = 0; j <= half; j++) for (let i = 0; i <= half; i++) C[j * crow + i] = fineC ? pos[(2 * j * row + 2 * i) * 3 + 1] : coarse ? coarseAt(d.x0 + 2 * i * step, d.z0 + 2 * j * step) : 0;
    for (let j = 0; j <= n; j++) {
      const oj = j & 1, cj = j >> 1;
      for (let i = 0; i <= n; i++) {
        const k = j * row + i;
        if (fixed[k]) { morph[k] = pos[k * 3 + 1]; continue; }
        const oi = i & 1, ci = i >> 1;
        if (!oi && !oj) morph[k] = C[cj * crow + ci];
        else if (oi && !oj) morph[k] = (C[cj * crow + ci] + C[cj * crow + ci + 1]) * 0.5;
        else if (!oi && oj) morph[k] = (C[cj * crow + ci] + C[(cj + 1) * crow + ci]) * 0.5;
        else morph[k] = (C[cj * crow + ci + 1] + C[(cj + 1) * crow + ci]) * 0.5;
      }
    }
    for (let k = 0; k < m; k++) morph[grid + k] = morph[ring[k]] - d.skirtLen;
  }
  const list = [pos.buffer];
  if (index) list.push(index.buffer);
  if (morph) list.push(morph.buffer);
  return [{ pos, index, morph }, list];
}

function transfer(r) {
  const list = [r.pos.buffer, r.wn.buffer, r.ww.buffer, r.skirt.buffer, r.occ.buffer, r.index.buffer];
  if (r.disp) list.push(r.disp.buffer);
  return list;
}

function periodicNoise(n, cells, seed) {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = new Float32Array(n * n);
  let total = 0;
  for (const [f, amp] of cells) {
    total += amp;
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
        out[y * n + x] += (top + (bot - top) * sy) * amp;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function meadowMask(n) {
  const sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const vr = periodicNoise(n, [[8, 1], [16, 0.6], [32, 0.35], [64, 0.2]], 3301);
  const uc = periodicNoise(n, [[12, 1], [24, 0.45], [48, 0.2]], 7717);
  const wp = periodicNoise(n, [[4, 1], [8, 0.5]], 919);
  const dist = new Float32Array(n * n).fill(4);
  let a = 4242;
  const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  const stamp = (x0, z0, x1, z1) => {
    const lx = Math.floor(Math.min(x0, x1) - 4), hx = Math.ceil(Math.max(x0, x1) + 4);
    const lz = Math.floor(Math.min(z0, z1) - 4), hz = Math.ceil(Math.max(z0, z1) + 4);
    const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1;
    for (let z = lz; z <= hz; z++) {
      for (let x = lx; x <= hx; x++) {
        const px = x + 0.5, pz = z + 0.5;
        const t = Math.min(1, Math.max(0, ((px - x0) * dx + (pz - z0) * dz) / l2));
        const ex = px - x0 - dx * t, ez = pz - z0 - dz * t;
        const dd = Math.sqrt(ex * ex + ez * ez);
        const i = (((z % n) + n) % n) * n + (((x % n) + n) % n);
        if (dd < dist[i]) dist[i] = dd;
      }
    }
  };
  for (let k = 0; k < 6; k++) {
    let x = rnd() * n, z = rnd() * n, h = rnd() * Math.PI * 2, w = 0;
    const len = 260 + rnd() * 420;
    for (let s = 0; s < len; s += 3) {
      w = w * 0.95 + (rnd() - 0.5) * 0.035;
      h += w;
      const nx = x + Math.cos(h) * 3, nz = z + Math.sin(h) * 3;
      stamp(x, z, nx, nz);
      x = nx; z = nz;
    }
  }
  const out = new Uint8Array(n * n * 4);
  const cell = n / 7;
  const hash = (i, j) => { const v = Math.sin((((i % 7) + 7) % 7) * 12.9898 + (((j % 7) + 7) % 7) * 78.233) * 43758.5453; return v - Math.floor(v); };
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const i = z * n + x;
      const wx = x + (wp[i] - 0.5) * 70, wz = z + (wp[(i + (n >> 1) * n) % (n * n)] - 0.5) * 70;
      const ci = Math.floor(wx / cell), cj = Math.floor(wz / cell);
      const fx = wx / cell - ci - 0.5, fz = wz / cell - cj - 0.5;
      const head = 1 - sm(0.38, 0.45, Math.max(Math.abs(fx), Math.abs(fz)));
      const ang = hash(ci, cj) * Math.PI, on = hash(cj + 3, ci + 5) > 0.25 ? 1 : 0;
      const ph = (wx - ci * cell) * Math.cos(ang) + (wz - cj * cell) * Math.sin(ang);
      const st = 0.5 + 0.5 * Math.sin(ph * Math.PI * 2 / 6.4) * head * on;
      out[i * 4] = Math.round(Math.min(1, Math.max(0, 0.5 + (vr[i] - 0.5) * 2.4)) * 255);
      out[i * 4 + 1] = Math.round(sm(0.56, 0.7, uc[i]) * 255);
      out[i * 4 + 2] = Math.round(Math.min(1, dist[i] / 4) * 255);
      out[i * 4 + 3] = Math.round(st * 255);
    }
  }
  return out;
}

async function onJob(d) {
  if (d.type === 'coarse') { coarse = d; return null; }
  if (d.type === 'drop') { blocks.delete(d.key); return null; }
  if (d.type === 'meadow') { const data = meadowMask(d.n || 512); return [{ data, n: d.n || 512 }, [data.buffer]]; }
  if (d.type === 'chunk') return chunkMesh(d);
  if (d.type === 'rg8') {
    const chans = [];
    let w = 0, h = 0;
    for (const blob of d.blobs) {
      const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      w = bmp.width; h = bmp.height;
      const cv = new OffscreenCanvas(w, h);
      const cx = cv.getContext('2d', { willReadFrequently: true });
      cx.drawImage(bmp, 0, 0);
      bmp.close();
      chans.push(cx.getImageData(0, 0, w, h).data);
    }
    const data = new Uint8Array(w * h * 2);
    for (let i = 0, k = 0; i < w * h; i++, k += 4) { data[2 * i] = chans[0][k]; data[2 * i + 1] = chans[1][k]; }
    if (d.rgtc) {
      const mips = mipsN(data, w, h, 2).map((l) => ({ data: encodeRGTC(l.data, l.width, l.height, 2), width: l.width, height: l.height }));
      return [{ data, w, h, rgtc: mips }, [data.buffer].concat(mips.map((m) => m.data.buffer))];
    }
    return [{ data, w, h }, [data.buffer]];
  }
  if (d.type === 'r8') {
    const bmp = await createImageBitmap(d.blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const w = bmp.width, h = bmp.height;
    const cv = new OffscreenCanvas(w, h);
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0);
    bmp.close();
    const px = cx.getImageData(0, 0, w, h).data;
    const data = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) data[i] = px[i * 4];
    if (d.rgtc) {
      const mips = mipsN(data, w, h, 1).map((l) => ({ data: encodeRGTC(l.data, l.width, l.height, 1), width: l.width, height: l.height }));
      return [{ w, h, rgtc: mips }, mips.map((m) => m.data.buffer)];
    }
    return [{ data, w, h }, [data.buffer]];
  }
  if (d.type === 'bc3') {
    const mips = mipsN(d.data, d.n, d.n, 4).map((l) => {
      const a = new Uint8Array(l.width * l.height);
      for (let i = 0; i < a.length; i++) a[i] = l.data[i * 4 + 3];
      const col = encodeBC1(l.data, l.width, l.height, null, 2);
      const alp = encodeRGTC(a, l.width, l.height, 1);
      const out = new Uint8Array(col.length * 2);
      for (let b = 0; b < col.length / 8; b++) { out.set(alp.subarray(b * 8, b * 8 + 8), b * 16); out.set(col.subarray(b * 8, b * 8 + 8), b * 16 + 8); }
      return { data: out, width: l.width, height: l.height };
    });
    return [{ mips }, mips.map((m) => m.data.buffer)];
  }
  if (d.type === 'pack') {
    const p = packBC1(d.data, d.n);
    return [{ nbc: p }, p.mips.map((m) => m.data.buffer)];
  }
  if (d.type === 'grid') {
    const png = await decodePng16(d.buf);
    const n = png.width;
    const f = new Float32Array(png.data.length);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < f.length; i++) { const v = d.hBase + png.data[i] * d.hStep; f[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    let steep = 0;
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = f[j * n + i], b = f[j * n + i + 1], c = f[(j + 1) * n + i + 1], e = f[(j + 1) * n + i];
        if (Math.max(a, b, c, e) - Math.min(a, b, c, e) > d.steepDh) steep++;
      }
    }
    const normals = encodeNormals(f, n, d.spacing, d.radius);
    if (d.bc1) {
      const p = packBC1(normals, n);
      return [{ f, n, lo, hi, steep, nbc: p }, [f.buffer].concat(p.mips.map((m) => m.data.buffer))];
    }
    return [{ f, n, lo, hi, steep, normals }, [f.buffer, normals.buffer]];
  }
  if (d.type === 'block') {
    const N = d.n + 1;
    let hts = d.hts;
    if (!hts) {
      const png = await decodePng16(d.buf);
      if (png.width !== N || png.height !== N) throw new Error('block size');
      hts = new Float32Array(N * N);
      for (let i = 0; i < hts.length; i++) hts[i] = d.hBase + png.data[i] * d.hStep;
    }
    const B = { key: d.key, n: d.n, size: d.size, x0: d.x0, z0: d.z0, hts, fine: d.fine, cx0: d.cx0, cz0: d.cz0, csize: d.csize, smooth: null };
    if (B.fine && !d.keepBorder) {
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        if (i === 0 || j === 0 || i === d.n || j === d.n) hts[j * N + i] = fineAt(B.fine, B.cx0, B.cz0, B.csize, d.x0 + i * d.size / d.n, d.z0 + j * d.size / d.n);
      }
    }
    blocks.set(d.key, B);
    const meshes = d.meshes.map((m) => blockMesh(B, m.step, m.slice, m.amp, d.holes || [], d.sun));
    const copy = hts.slice();
    const out = { key: d.key, hts: copy, meshes };
    const list = [copy.buffer];
    for (const r of meshes) list.push(...transfer(r));
    return [out, list];
  }
  if (d.type === 'blockMesh') {
    const B = blocks.get(d.key);
    if (!B) throw new Error('no block ' + d.key);
    const r = blockMesh(B, d.step, d.slice, d.amp, d.holes || [], d.sun);
    return [{ key: d.key, meshes: [r] }, transfer(r)];
  }
  throw new Error('unknown job ' + d.type);
}

self.onmessage = async (e) => {
  const d = e.data;
  try {
    const r = await onJob(d);
    if (r) self.postMessage(Object.assign({ jid: d.jid, type: d.type }, r[0]), r[1]);
    else if (d.jid !== undefined) self.postMessage({ jid: d.jid, type: d.type });
  } catch (err) {
    self.postMessage({ jid: d.jid, type: d.type, key: d.key, error: String(err && err.message || err) });
  }
};
