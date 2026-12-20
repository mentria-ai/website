import * as THREE from 'three';
import { RIVER_PATH, FOG_GLSL } from './water.js';
import { LINES, FREE_EXITS } from './lines.js';
import * as seasonMod from './season.js';

const HALF = 7000;
let SUN = new THREE.Vector3(-0.3, 0.78, 0.55).normalize();
const SUN_DISK = 60;
const CLOUD_SUN = 3.4;
const SUN_LUM = 3.2;
const SEASON_ORDER = ['summer', 'autumn', 'winter', 'spring'];
const LOW0 = 560;
const FOG_PUBLISH = 0.55;
const HIGH0 = 2300;

const PRESETS = [
  {
    name: 'summer',
    atm: { mie: 4.5e-6, mieH: 1200, g: 0.76, hazeTint: [0.74, 0.9, 1.34], hazeGrade: 0.85, hazeEl: 0.07, horizonLum: 1.1, chroma: { zen: [0.2, 0.46, 1.8], mid: [0.3, 0.6, 1.75], hor: [0.74, 0.9, 1.34], w: 0.95, rise: 3.6 }, lumCurve: { mid: 0.48, zen: 0.36, w: 0.8 } },
    fog: 0.00009, fogHigh: 1, fogH: 700, fogTint: [1, 1, 1],
    ambTint: [0.78, 0.9, 1.12], ambGrade: 1, ambLum: 0.643,
    bounce: [0.3, 0.285, 0.24],
    cum: 0.22, base: 3000, thick: 380, thickVar: 950, peak: 0.3, sigma: 1, detail: 0.62,
    oro: 0.55, wisp: 0.12, blob: 0.7, band: [1350, 2050],
    layerTop: 0, layerSoft: 32, layerSigma: 0.011, layerCover: 0.92,
    cirrus: 0.12, mist: 1, shadow: 0.6, wind: [6.5, 2.4], spin: 0,
    inside: [0.9, 0.92, 0.95], cloudAmb: 1.15
  },
  {
    name: 'autumn',
    atm: { mie: 9.5e-6, mieH: 1500, g: 0.74, hazeTint: [0.86, 0.94, 1.2], hazeGrade: 0.8, hazeEl: 0.08, horizonLum: 1.24, chroma: { zen: [0.24, 0.5, 1.72], mid: [0.36, 0.65, 1.65], hor: [0.86, 0.94, 1.2], w: 0.92, rise: 3.2 }, lumCurve: { mid: 0.54, zen: 0.42, w: 0.8 } },
    fog: 0.00012, fogHigh: 0.62, fogH: 820, fogTint: [1.0, 1.0, 1.0],
    ambTint: [0.8, 0.9, 1.08], ambGrade: 1, ambLum: 0.64,
    bounce: [0.33, 0.28, 0.2],
    cum: 0.06, base: 3200, thick: 110, thickVar: 160, peak: 0.0, sigma: 1, detail: 0.6,
    oro: 0.3, wisp: 0.5, blob: 0.85, band: [1000, 1450],
    layerTop: 1120, layerSoft: 32, layerSigma: 0.011, layerCover: 0.92,
    cirrus: 0.5, mist: 0.35, shadow: 0.8, wind: [3.5, 1.4], spin: 0,
    inside: [0.9, 0.92, 0.95], cloudAmb: 1.15
  },
  {
    name: 'winter',
    atm: { mie: 1.5e-6, mieH: 1000, g: 0.78, hazeTint: [0.72, 0.89, 1.38], hazeGrade: 0.6, hazeEl: 0.06, horizonLum: 1.26, chroma: { zen: [0.15, 0.41, 1.88], mid: [0.26, 0.56, 1.82], hor: [0.72, 0.89, 1.38], w: 0.96, rise: 3.8 }, lumCurve: { mid: 0.43, zen: 0.31, w: 0.8 } },
    fog: 0.00005, fogHigh: 1, fogH: 600, fogTint: [0.99, 1.0, 1.02],
    ambTint: [0.72, 0.88, 1.25], ambGrade: 1, ambLum: 0.68,
    bounce: [0.52, 0.54, 0.58],
    cum: 0.02, base: 3000, thick: 110, thickVar: 150, peak: 0.0, sigma: 1, detail: 0.6,
    oro: 0.22, wisp: 0.06, blob: 0.45, band: [1350, 1950],
    layerTop: 0, layerSoft: 32, layerSigma: 0.011, layerCover: 0.92,
    cirrus: 0.45, mist: 0.25, shadow: 0.6, wind: [8, 3], spin: 1,
    inside: [0.92, 0.95, 1.0], cloudAmb: 1.2
  },
  {
    name: 'spring',
    atm: { mie: 5.5e-6, mieH: 1300, g: 0.76, hazeTint: [0.74, 0.9, 1.34], hazeGrade: 0.8, hazeEl: 0.07, horizonLum: 1.08, chroma: { zen: [0.2, 0.46, 1.8], mid: [0.3, 0.6, 1.75], hor: [0.74, 0.9, 1.34], w: 0.95, rise: 3.6 }, lumCurve: { mid: 0.48, zen: 0.36, w: 0.8 } },
    fog: 0.00008, fogHigh: 1, fogH: 800, fogTint: [1, 1, 1],
    ambTint: [0.78, 0.9, 1.12], ambGrade: 1, ambLum: 0.65,
    bounce: [0.27, 0.3, 0.22],
    cum: 0.38, base: 2800, thick: 480, thickVar: 1500, peak: 0.25, sigma: 1.05, detail: 0.62,
    oro: 1.0, wisp: 0.35, blob: 0.95, band: [1300, 2000],
    layerTop: 0, layerSoft: 32, layerSigma: 0.011, layerCover: 0.92,
    cirrus: 0.1, mist: 1.3, shadow: 0.65, wind: [7, 2.6], spin: 0,
    inside: [0.9, 0.92, 0.95], cloudAmb: 1.15
  }
];

(function mergeSeasonParams() {
  const SP = seasonMod && seasonMod.SEASON_PARAMS;
  if (!SP) return;
  for (const P of PRESETS) {
    const s = SP[P.name] && SP[P.name].sky;
    if (!s) continue;
    if (typeof s.cumulus === 'number') P.cum = s.cumulus;
    if (typeof s.cloudBase === 'number') P.base = s.cloudBase;
    if (typeof s.inversionTop === 'number') P.layerTop = s.inversionTop;
    if (typeof s.spindrift === 'number') P.spin = s.spindrift;
  }
})();

function lum3(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
function tintOf(c) { const l = lum3(c[0], c[1], c[2]); return [c[0] / l, c[1] / l, c[2] / l]; }

function buildAtmosphere(prm) {
  const W = 64, H = 32;
  const R0 = 6360e3, RA = 6420e3, h0 = 1400;
  const bR = [5.8e-6, 13.5e-6, 33.1e-6], HR = 8000;
  const bM = prm.mie, bMe = bM / 0.9, HM = prm.mieH, g = prm.g;
  const sunEl = Math.asin(SUN.y);
  const sx = Math.cos(sunEl), sy = Math.sin(sunEl);
  const oy = R0 + h0;
  const exitT = (px, py, pz, dx, dy, dz, R) => {
    const b = px * dx + py * dy + pz * dz;
    const c = px * px + py * py + pz * pz - R * R;
    const disc = b * b - c;
    return disc < 0 ? -1 : -b + Math.sqrt(disc);
  };
  const hitsGround = (px, py, pz, dx, dy, dz) => {
    const b = px * dx + py * dy + pz * dz;
    const c = px * px + py * py + pz * pz - R0 * R0;
    const disc = b * b - c;
    if (disc < 0) return -1;
    const t = -b - Math.sqrt(disc);
    return t > 0 ? t : -1;
  };
  const out = [0, 0, 0];
  const sunTrans = [0, 0, 0];
  function radiance(dx, dy, dz, res) {
    let tMax = exitT(0, oy, 0, dx, dy, dz, RA);
    const tg = hitsGround(0, oy, 0, dx, dy, dz);
    if (tg > 0) tMax = tg;
    const N = 28, M = 8;
    let odR = 0, odM = 0;
    const sR = [0, 0, 0], sM = [0, 0, 0];
    for (let i = 0; i < N; i++) {
      const t0 = tMax * (i / N) * (i / N), t1 = tMax * ((i + 1) / N) * ((i + 1) / N);
      const ds = t1 - t0, tm = 0.5 * (t0 + t1);
      const px = dx * tm, py = oy + dy * tm, pz = dz * tm;
      const h = Math.hypot(px, py, pz) - R0;
      const dR = Math.exp(-h / HR), dM = Math.exp(-h / HM);
      odR += dR * ds * 0.5; odM += dM * ds * 0.5;
      if (hitsGround(px, py, pz, sx, sy, 0) < 0) {
        const tl = exitT(px, py, pz, sx, sy, 0, RA);
        const dl = tl / M;
        let lR = 0, lM = 0;
        for (let j = 0; j < M; j++) {
          const q = (j + 0.5) * dl;
          const hh = Math.hypot(px + sx * q, py + sy * q, pz) - R0;
          lR += Math.exp(-hh / HR) * dl; lM += Math.exp(-hh / HM) * dl;
        }
        for (let c = 0; c < 3; c++) {
          const T = Math.exp(-(bR[c] * (odR + lR) + bMe * (odM + lM)));
          sR[c] += dR * T * ds; sM[c] += dM * T * ds;
        }
      }
      odR += dR * ds * 0.5; odM += dM * ds * 0.5;
    }
    const mu = dx * sx + dy * sy;
    const pR = 3 / (16 * Math.PI) * (1 + mu * mu);
    const pM = 3 / (8 * Math.PI) * ((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5));
    for (let c = 0; c < 3; c++) res[c] = sR[c] * bR[c] * pR + sM[c] * bM * pM + 0.22 * (sR[c] * bR[c] + sM[c] * bM) / (4 * Math.PI);
    return res;
  }
  {
    const tl = exitT(0, oy, 0, sx, sy, 0, RA);
    const M = 32, dl = tl / M;
    let lR = 0, lM = 0;
    for (let j = 0; j < M; j++) { const q = (j + 0.5) * dl; const hh = Math.hypot(sx * q, oy + sy * q, 0) - R0; lR += Math.exp(-hh / HR) * dl; lM += Math.exp(-hh / HM) * dl; }
    for (let c = 0; c < 3; c++) sunTrans[c] = Math.exp(-(bR[c] * lR + bMe * lM));
  }
  const data = new Float32Array(W * H * 4);
  for (let j = 0; j < H; j++) {
    const v = j / (H - 1);
    const el = v * v * Math.PI / 2;
    for (let i = 0; i < W; i++) {
      const phi = i / (W - 1) * Math.PI;
      const ce = Math.cos(el);
      radiance(ce * Math.cos(phi), Math.sin(el), ce * Math.sin(phi), out);
      const k = (j * W + i) * 4;
      data[k] = out[0]; data[k + 1] = out[1]; data[k + 2] = out[2]; data[k + 3] = 1;
    }
  }
  const hazeT = tintOf(prm.hazeTint);
  if (prm.lumCurve) {
    const rowMean = new Float32Array(H);
    for (let j = 0; j < H; j++) {
      let m = 0;
      for (let i = 0; i < W; i++) { const k = (j * W + i) * 4; m += lum3(data[k], data[k + 1], data[k + 2]); }
      rowMean[j] = m / W;
    }
    const lc = prm.lumCurve;
    for (let j = 1; j < H; j++) {
      const v = j / (H - 1);
      const el = v * v * Math.PI / 2;
      const a = Math.min(1, el / (Math.PI / 4));
      const rel = el <= Math.PI / 4 ? 1 + (lc.mid - 1) * (a * (2 - a)) : lc.mid + (lc.zen - lc.mid) * ((el - Math.PI / 4) / (Math.PI / 4));
      const sc = Math.pow(Math.max(1e-6, rel * rowMean[0]) / Math.max(1e-6, rowMean[j]), lc.w);
      for (let i = 0; i < W; i++) { const k = (j * W + i) * 4; data[k] *= sc; data[k + 1] *= sc; data[k + 2] *= sc; }
    }
  }
  for (let j = 0; j < H; j++) {
    const v = j / (H - 1);
    const el = v * v * Math.PI / 2;
    const ch = prm.chroma;
    if (ch) {
      const zt = tintOf(ch.zen), mt = tintOf(ch.mid), ht = tintOf(ch.hor);
      const a = 1 - Math.pow(1 - Math.min(1, el / (Math.PI / 4)), ch.rise || 1);
      const b2 = Math.max(0, (el - Math.PI / 4) / (Math.PI / 4));
      const tgt = el <= Math.PI / 4 ? [0, 1, 2].map((c) => ht[c] + (mt[c] - ht[c]) * a) : [0, 1, 2].map((c) => mt[c] + (zt[c] - mt[c]) * b2);
      for (let i = 0; i < W; i++) {
        const k = (j * W + i) * 4;
        const phi = i / (W - 1) * Math.PI;
        const cosAng = Math.cos(el) * Math.cos(phi) * sx + Math.sin(el) * sy;
        const near = Math.min(1, Math.max(0, (cosAng - 0.86) / 0.12));
        const w2 = ch.w * (1 - near * 0.85);
        const l = lum3(data[k], data[k + 1], data[k + 2]);
        for (let c = 0; c < 3; c++) data[k + c] += (tgt[c] * l - data[k + c]) * w2;
      }
    }
    const w = prm.hazeGrade * Math.pow(1 - Math.min(1, el / (prm.hazeEl || 0.14)), 1.6);
    if (w <= 0) continue;
    for (let i = 0; i < W; i++) {
      const k = (j * W + i) * 4;
      const l = lum3(data[k], data[k + 1], data[k + 2]);
      for (let c = 0; c < 3; c++) data[k + c] += (hazeT[c] * l - data[k + c]) * w;
    }
  }
  const sample = (el, phi) => {
    const v = Math.sqrt(Math.max(el, 0) / (Math.PI / 2)) * (H - 1);
    const u = phi / Math.PI * (W - 1);
    const j = Math.min(H - 1, Math.round(v)), i = Math.min(W - 1, Math.round(u));
    const k = (j * W + i) * 4;
    return [data[k], data[k + 1], data[k + 2]];
  };
  const horizon = [0, 0, 0], zenith = sample(Math.PI / 2, 0), amb = [0, 0, 0];
  for (let i = 0; i < W; i++) { const s = sample(0.018, i / (W - 1) * Math.PI); for (let c = 0; c < 3; c++) horizon[c] += s[c] / W; }
  let wsum = 0;
  for (let j = 1; j < H; j++) for (let i = 0; i < W; i += 4) {
    const el = (j / (H - 1)) ** 2 * Math.PI / 2;
    const w = Math.sin(el) * Math.cos(el);
    const s = sample(el, i / (W - 1) * Math.PI);
    for (let c = 0; c < 3; c++) amb[c] += s[c] * w;
    wsum += w;
  }
  for (let c = 0; c < 3; c++) amb[c] /= wsum;
  const scale = prm.horizonLum / lum3(horizon[0], horizon[1], horizon[2]);
  for (let k = 0; k < data.length; k += 4) { data[k] *= scale; data[k + 1] *= scale; data[k + 2] *= scale; }
  for (let c = 0; c < 3; c++) { horizon[c] *= scale; zenith[c] *= scale; amb[c] *= scale; }
  const sl = lum3(sunTrans[0], sunTrans[1], sunTrans[2]);
  const sun = sunTrans.map((v) => v / sl);
  const half = new Uint16Array(data.length);
  for (let k = 0; k < data.length; k++) half[k] = THREE.DataUtils.toHalfFloat(data[k]);
  const tex = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return { tex, W, H, horizon, zenith, amb, sun };
}

function hash2(i, j, seed) {
  let h = (i * 374761393 + j * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, y, period, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const p = period || 1e9;
  const m = (a) => ((a % p) + p) % p;
  const a = hash2(m(xi), m(yi), seed), b = hash2(m(xi + 1), m(yi), seed);
  const c = hash2(m(xi), m(yi + 1), seed), d = hash2(m(xi + 1), m(yi + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, oct, period, seed) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let o = 0; o < oct; o++) { s += valueNoise(x * f, y * f, period ? period * f : 0, seed + o * 17) * a; n += a; a *= 0.5; f *= 2; }
  return s / n;
}

function worley2(x, y, period, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let md = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j;
    const mx = ((cx % period) + period) % period, my = ((cy % period) + period) % period;
    const px = cx + hash2(mx, my, seed), py = cy + hash2(mx, my, seed + 99);
    const d = (px - x) * (px - x) + (py - y) * (py - y);
    if (d < md) md = d;
  }
  return Math.sqrt(md);
}

function buildNoise2D() {
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i / N, y = j / N;
    const a = fbm(x * 8, y * 8, 5, 8, 11);
    const w = 1 - Math.min(1, worley2(x * 6, y * 6, 6, 5) * 1.1);
    const w2 = 1 - Math.min(1, worley2(x * 14, y * 14, 14, 9) * 1.1);
    const b = fbm(x * 16, y * 16, 4, 16, 41);
    const k = (j * N + i) * 4;
    data[k] = Math.round(a * 255);
    data[k + 1] = Math.round((w * 0.7 + w2 * 0.3) * 255);
    data[k + 2] = Math.round(b * 255);
    data[k + 3] = Math.round(fbm(x * 4, y * 4, 3, 4, 77) * 255);
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return { tex, data, N };
}

function sampler2(data, N) {
  return (u, v, c) => {
    const x = u * N - 0.5, y = v * N - 0.5;
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const x0 = ((xi % N) + N) % N, y0 = ((yi % N) + N) % N, x1 = (x0 + 1) % N, y1 = (y0 + 1) % N;
    const a = data[(y0 * N + x0) * 4 + c], b = data[(y0 * N + x1) * 4 + c];
    const d0 = data[(y1 * N + x0) * 4 + c], d1 = data[(y1 * N + x1) * 4 + c];
    return ((a + (b - a) * fx) * (1 - fy) + (d0 + (d1 - d0) * fx) * fy) / 255;
  };
}

function sampler3(data, N) {
  const out = [0, 0, 0];
  return (u, v, w) => {
    const x = u * N - 0.5, y = v * N - 0.5, z = w * N - 0.5;
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const fx = x - xi, fy = y - yi, fz = z - zi;
    const X0 = ((xi % N) + N) % N, Y0 = ((yi % N) + N) % N, Z0 = ((zi % N) + N) % N;
    const X1 = (X0 + 1) % N, Y1 = (Y0 + 1) % N, Z1 = (Z0 + 1) % N;
    for (let c = 0; c < 3; c++) {
      const at = (X, Y, Z) => data[((Z * N + Y) * N + X) * 4 + c];
      const c00 = at(X0, Y0, Z0) + (at(X1, Y0, Z0) - at(X0, Y0, Z0)) * fx;
      const c10 = at(X0, Y1, Z0) + (at(X1, Y1, Z0) - at(X0, Y1, Z0)) * fx;
      const c01 = at(X0, Y0, Z1) + (at(X1, Y0, Z1) - at(X0, Y0, Z1)) * fx;
      const c11 = at(X0, Y1, Z1) + (at(X1, Y1, Z1) - at(X0, Y1, Z1)) * fx;
      const c0 = c00 + (c10 - c00) * fy, c1 = c01 + (c11 - c01) * fy;
      out[c] = (c0 + (c1 - c0) * fz) / 255;
    }
    return out;
  };
}

const FULLSCREEN_VERT = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const NOISE3D_FRAG = `
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float worley(vec3 p, float per) {
  vec3 id = floor(p), f = fract(p);
  float md = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 r = o + hash33(mod(id + o, per)) - f;
    md = min(md, dot(r, r));
  }
  return sqrt(md);
}
float gnoise(vec3 p, float per) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n[8];
  for (int k = 0; k < 8; k++) {
    vec3 o = vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
    vec3 gr = normalize(hash33(mod(i + o, per)) * 2.0 - 1.0);
    n[k] = dot(gr, f - o);
  }
  return mix(mix(mix(n[0], n[1], u.x), mix(n[2], n[3], u.x), u.y), mix(mix(n[4], n[5], u.x), mix(n[6], n[7], u.x), u.y), u.z);
}
float remap(float v, float a, float b, float c, float d) { return c + (v - a) / (b - a) * (d - c); }
void main() {
  vec2 px = floor(gl_FragCoord.xy);
  float tz = floor(px.y / 64.0) * 8.0 + floor(px.x / 64.0);
  vec3 p = vec3((mod(px.x, 64.0) + 0.5) / 64.0, (mod(px.y, 64.0) + 0.5) / 64.0, (tz + 0.5) / 64.0);
  float pf = 0.0, amp = 0.5, fr = 4.0, tot = 0.0;
  for (int o = 0; o < 5; o++) { pf += gnoise(p * fr, fr) * amp; tot += amp; amp *= 0.5; fr *= 2.0; }
  pf = clamp(pf / tot * 1.4 + 0.5, 0.0, 1.0);
  float w1 = 1.0 - worley(p * 4.0, 4.0), w2 = 1.0 - worley(p * 8.0, 8.0), w3 = 1.0 - worley(p * 16.0, 16.0);
  float wf = clamp(w1 * 0.625 + w2 * 0.25 + w3 * 0.125, 0.0, 1.0);
  float pw = clamp(remap(pf, wf - 1.0, 1.0, 0.0, 1.0), 0.0, 1.0);
  float w4 = 1.0 - worley(p * 32.0, 32.0);
  float detail = clamp(w2 * 0.5 + w3 * 0.3 + w4 * 0.2, 0.0, 1.0);
  gl_FragColor = vec4(pw, wf, detail, 1.0);
}`;

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = `
uniform sampler2D lutA;
uniform sampler2D lutB;
uniform float lutMix;
uniform sampler2D noise2;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 fogColor;
uniform vec3 ambColor;
uniform float sunDisk;
uniform float sunK;
uniform float time;
uniform float cirrus;
uniform vec2 lutSize;
uniform float groundMode;
uniform vec3 groundColor;
uniform float flatAmt;
uniform vec4 flatP;
uniform vec2 windV;
uniform float veil;
uniform vec3 veilColor;
varying vec3 vDir;
vec3 skyLut(sampler2D lut, vec3 d) {
  float el = asin(clamp(d.y, 0.0, 1.0));
  vec2 dh = d.xz / max(length(d.xz), 1e-5);
  vec2 sh = normalize(sunDir.xz);
  float phi = acos(clamp(dot(dh, sh), -1.0, 1.0));
  float u = phi / 3.14159265;
  float v = sqrt(el / 1.5707963);
  vec2 uv = (vec2(u, v) * (lutSize - 1.0) + 0.5) / lutSize;
  return texture2D(lut, uv).rgb;
}
void main() {
  vec3 d = normalize(vDir);
  vec3 sunC = sunColor * sunK;
  vec3 col = skyLut(lutA, d);
  if (lutMix > 0.001) col = mix(col, skyLut(lutB, d), lutMix);
  float el = d.y;
  col = mix(col, fogColor, 1.0 - smoothstep(-0.004, 0.05, el));
  float mu = dot(d, sunDir);
  if (el > 0.0 && cirrus > 0.001) {
    float tP = (8600.0 - cameraPosition.y) / max(el, 0.035);
    vec2 P = (cameraPosition.xz + d.xz * tP) / 15000.0;
    vec2 Q = mat2(0.906, -0.423, 0.423, 0.906) * P + vec2(time * 0.00032, time * 0.00009);
    float warp = texture2D(noise2, Q * 0.8 + 0.13).a - 0.5;
    vec2 S = Q + vec2(warp * 0.05, warp * 0.16);
    float n1 = texture2D(noise2, S * vec2(0.45, 3.2)).r;
    float n2 = texture2D(noise2, S * vec2(1.1, 8.5) + 0.37).b;
    float n3 = texture2D(noise2, S * vec2(2.6, 19.0) + 0.71).b;
    float mask = texture2D(noise2, Q * 0.38 + 0.21).a;
    float fib = n1 * 0.62 + n2 * 0.27 + n3 * 0.11;
    float cov = smoothstep(0.5, 0.86, fib * (0.4 + mask * 0.95)) * smoothstep(0.02, 0.2, el) * cirrus;
    vec3 cc = sunC * (0.7 + 1.6 * pow(max(mu, 0.0), 8.0)) + ambColor * 0.7;
    col = mix(col, cc, cov * 0.38);
  }
  if (flatAmt > 0.001 && el > 0.02) {
    float tF = (flatP.x - cameraPosition.y) / max(el, 0.04);
    if (tF > 0.0) {
      vec2 F = (cameraPosition.xz + d.xz * tF - windV * time) / 9000.0;
      float a = texture2D(noise2, F).r * (0.55 + texture2D(noise2, F * 0.31 + 0.53).a * 0.7);
      float cv = smoothstep(flatP.y, flatP.y + 0.12, a);
      vec2 Fs = F + normalize(sunDir.xz) * 0.01;
      float a2 = texture2D(noise2, Fs).r * (0.55 + texture2D(noise2, Fs * 0.31 + 0.53).a * 0.7);
      float lit = clamp(0.55 + (a - a2) * 9.0, 0.0, 1.0);
      vec3 cc = sunC * (0.55 + 1.9 * lit) + ambColor * (0.55 + 0.45 * cv);
      float far = exp(-tF * 0.00005);
      col = mix(col, cc, cv * flatAmt * smoothstep(0.02, 0.12, el) * far);
    }
  }
  if (groundMode > 0.5) col = mix(col, groundColor, smoothstep(0.0, -0.08, el));
  float disk = smoothstep(0.999955, 0.999975, mu);
  col += sunC * sunDisk * disk * step(0.0, el + 0.01) * (1.0 - veil);
  col += sunC * (pow(max(mu, 0.0), 1400.0) * 1.6 + pow(max(mu, 0.0), 90.0) * 0.12) * (1.0 - veil * 0.8);
  col = mix(col, veilColor, veil);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const CLOUD_COMMON = `
uniform sampler2D fields;
uniform sampler2D fields2;
uniform sampler2D noise2;
uniform sampler3D noise3;
uniform float time;
uniform vec2 windV;
uniform vec4 cumP;
uniform vec4 cumQ;
uniform vec4 oroP;
uniform vec4 lowP;
uniform vec4 layerP;
uniform float highTop;
uniform vec4 clearP[12];
uniform vec4 spinC[3];
uniform vec4 spinA;
vec4 fieldAt(vec2 xz) { return texture(fields, (xz + 7000.0) / 14000.0); }
vec4 field2At(vec2 xz) { return texture(fields2, (xz + 7000.0) / 14000.0); }
float cumCover(vec2 xz) {
  vec2 uv = (xz - windV * time) / 9000.0;
  float a = textureLod(noise2, uv, 0.0).r;
  float b = textureLod(noise2, uv * 0.31 + 0.53, 0.0).a;
  return clamp((a * (0.55 + b * 0.7) - cumP.x) / 0.3, 0.0, 1.0);
}
float highBase(vec3 p, vec4 f, out float hf) {
  float y = p.y;
  float above = y - f.r * 1000.0;
  float oroBand = smoothstep(2500.0, 2780.0, y) * (1.0 - smoothstep(3080.0, 3420.0, y));
  float cling = smoothstep(0.0, 30.0, above) * (1.0 - smoothstep(140.0, 420.0, above)) * smoothstep(2250.0, 2500.0, y) * (1.0 - smoothstep(3300.0, 3700.0, y));
  float oro = f.b * max(oroBand, cling * 0.85) * oroP.x;
  float peak = 1.0 + cumQ.x * smoothstep(1600.0, 2500.0, f.g * 1000.0);
  float cm = clamp(cumCover(p.xz) * peak, 0.0, 1.0) * (1.0 - smoothstep(15000.0, 19500.0, max(abs(p.x), abs(p.z))));
  float top = cumP.y + cumP.z * sqrt(cm) + cm * cumP.w;
  float ch = (y - cumP.y) / max(top - cumP.y, 1.0);
  float cum = cm * smoothstep(-0.02, 0.05, ch) * pow(clamp(1.0 - ch, 0.0, 1.0), 1.35);
  hf = cum > oro ? clamp(ch, 0.0, 1.0) : clamp((y - 2550.0) / 700.0, 0.0, 1.0);
  return clamp(max(oro, cum), 0.0, 1.0);
}
float densHigh(vec3 p, float b, float hf, float lw) {
  vec3 q = (p - vec3(windV.x, 0.0, windV.y) * time * 0.85) / 2300.0;
  vec4 n = texture(noise3, q);
  float n2 = lw > 0.01 ? texture(noise3, q * 2.7 + vec3(0.31, 0.17, 0.53)).g : 0.5;
  float shape = mix(n.r, n.g, 0.3) * 0.74 + n2 * 0.26;
  float d = clamp((shape - (1.0 - b)) / max(b * 0.9, 0.05), 0.0, 1.0);
  if (d <= 0.0) return 0.0;
  if (lw > 0.01) {
    float det = texture(noise3, (p - vec3(windV.x, -1.6, windV.y) * time) / 300.0).b;
    det = mix(1.0 - det, det, clamp(hf * 2.5, 0.0, 1.0));
    float e = cumQ.z * lw * (1.0 - d * 0.5);
    d = clamp((d - det * e) / max(1.0 - det * e, 0.05), 0.0, 1.0);
  }
  return d * mix(0.45, 1.0, smoothstep(0.0, 0.16, hf));
}
float lowBase(vec3 p, vec4 f, out float layerD, out float wispC) {
  float above = p.y - f.r * 1000.0;
  float grd = smoothstep(1.0, 14.0, above);
  layerD = 0.0;
  wispC = 0.0;
  if (layerP.z > 0.0) {
    vec2 lq = p.xz - windV * time * 0.12;
    float und = textureLod(noise2, lq / 2100.0, 0.0).g - 0.5 + (textureLod(noise2, lq / 640.0 + 0.3, 0.0).r - 0.5) * 0.6;
    float hn = textureLod(noise2, lq / 4200.0 + 0.4, 0.0).a + (textureLod(noise2, lq / 1300.0 + 0.7, 0.0).b - 0.5) * 0.18;
    float hole = smoothstep(0.3, 0.5, hn);
    for (int k = 0; k < 12; k++) {
      vec4 c = clearP[k];
      if (c.w <= 0.0) continue;
      hole *= mix(1.0, smoothstep(c.w * 0.35, c.w, length(p.xz - c.xz)), c.y);
    }
    float top = layerP.x + und * layerP.y * 2.6;
    layerD = layerP.z * layerP.w * hole * (1.0 - smoothstep(top - layerP.y, top + layerP.y * 0.4, p.y)) * grd;
  }
  if (lowP.x + lowP.y > 0.0) {
    vec4 g = field2At(p.xz);
    float band = smoothstep(lowP.z, lowP.z + 140.0, p.y) * (1.0 - smoothstep(lowP.w - 200.0, lowP.w, p.y));
    float rim = smoothstep(-60.0, 60.0, g.g * 1000.0 - p.y);
    float wisp = lowP.x * g.r * band * rim * smoothstep(10.0, 50.0, above);
    float dy = (p.y - g.a * 1000.0) / 46.0;
    float blob = lowP.y * g.b * exp(-dy * dy) * grd;
    wispC = clamp(max(wisp, blob), 0.0, 1.0);
  }
  return max(layerD > 0.0 ? 1.0 : 0.0, wispC);
}
float wispCover(vec3 p, vec4 f) {
  if (lowP.x + lowP.y <= 0.0) return 0.0;
  float above = p.y - f.r * 1000.0;
  vec4 g = field2At(p.xz);
  float band = smoothstep(lowP.z, lowP.z + 140.0, p.y) * (1.0 - smoothstep(lowP.w - 200.0, lowP.w, p.y));
  float rim = smoothstep(-60.0, 60.0, g.g * 1000.0 - p.y);
  float wisp = lowP.x * g.r * band * rim * smoothstep(10.0, 50.0, above);
  float dy = (p.y - g.a * 1000.0) / 46.0;
  float blob = lowP.y * g.b * exp(-dy * dy) * smoothstep(1.0, 14.0, above);
  return clamp(max(wisp, blob), 0.0, 1.0);
}
float bannerCover(vec3 p) {
  if (spinA.w <= 0.0) return 0.0;
  float best = 0.0;
  for (int k = 0; k < 3; k++) {
    vec4 c = spinC[k];
    if (c.w <= 0.0) continue;
    vec3 d = p - c.xyz;
    float s = dot(d, spinA.xyz);
    if (s < -40.0 || s > 1100.0) continue;
    vec3 q = d - spinA.xyz * s;
    float w = 22.0 + s * 0.11;
    float r2 = dot(q, q) / (w * w);
    float v = c.w * exp(-r2) * smoothstep(-40.0, 60.0, s) * pow(clamp(1.0 - s / 1100.0, 0.0, 1.0), 1.4);
    best = max(best, v);
  }
  return best * spinA.w;
}
float densWisp(vec3 p, float c, float lw) {
  vec3 q = (p - vec3(windV.x, 0.0, windV.y) * time * 0.6) / vec3(760.0, 260.0, 760.0);
  vec4 n = texture(noise3, q);
  float shape = mix(n.r, n.g, 0.45);
  float d = clamp((shape - (1.0 - c)) / max(c * 0.8, 0.05), 0.0, 1.0);
  if (d > 0.0 && lw > 0.01) {
    float det = texture(noise3, (p - vec3(windV.x, -0.8, windV.y) * time) / 120.0).b;
    float e = 0.62 * lw;
    d = clamp((d - det * e) / (1.0 - e), 0.0, 1.0);
  }
  return d * 0.75;
}
`;

const TRACE_FRAG = `
precision highp float;
precision highp sampler3D;
${CLOUD_COMMON}
uniform mat4 invViewProj;
uniform vec3 camPos;
uniform vec3 sunDir;
uniform int steps;
uniform int lightSteps;
uniform float frame;
uniform vec2 outSize;
uniform vec2 jit;
uniform float lodDist;
uniform float lowMax;
uniform float lowTop;
uniform float layerNear;
varying vec2 vUv;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hg(float mu, float g) { float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * mu, 1.5); }
vec2 slab(float y0, float y1, vec3 o, vec3 d) {
  if (abs(d.y) < 1e-5) return (o.y >= y0 && o.y <= y1) ? vec2(0.0, 1e9) : vec2(1.0, 0.0);
  float ta = (y0 - o.y) / d.y, tb = (y1 - o.y) / d.y;
  return vec2(max(min(ta, tb), 0.0), max(ta, tb));
}
void main() {
  vec2 pix = floor(gl_FragCoord.xy) * 2.0 + jit + 0.5;
  vec4 wp = invViewProj * vec4(pix / outSize * 2.0 - 1.0, 1.0, 1.0);
  wp /= wp.w;
  vec3 dir = normalize(wp.xyz - camPos);
  vec2 dxz = vec2(abs(dir.x) < 1e-6 ? 1e-6 : dir.x, abs(dir.z) < 1e-6 ? 1e-6 : dir.z);
  vec2 b0 = (vec2(-7000.0) - camPos.xz) / dxz, b1 = (vec2(7000.0) - camPos.xz) / dxz;
  vec2 bmn = min(b0, b1), bmx = max(b0, b1);
  float tb0 = max(max(bmn.x, bmn.y), 0.0), tb1 = min(min(bmx.x, bmx.y), 22000.0);
  vec2 c0 = (vec2(-19500.0) - camPos.xz) / dxz, c1 = (vec2(19500.0) - camPos.xz) / dxz;
  float tc1 = min(min(max(c0.x, c1.x), max(c0.y, c1.y)), 30000.0);
  vec2 L = lowTop > ${LOW0.toFixed(1)} ? slab(${LOW0.toFixed(1)}, lowTop, camPos, dir) : vec2(1.0, 0.0);
  L = vec2(max(L.x, tb0), min(min(L.y, tb1), lowMax));
  vec2 Hs = slab(${HIGH0.toFixed(1)}, highTop, camPos, dir);
  Hs = vec2(Hs.x, min(Hs.y, tc1));
  vec2 A = L, B = Hs;
  if (B.y > B.x && (A.y <= A.x || B.x < A.x)) { A = Hs; B = L; }
  if (A.y <= A.x) { gl_FragColor = vec4(0.0, 0.0, 1.0, 60.0); return; }
  float mu = dot(dir, sunDir);
  float phase = hg(mu, 0.8) * 0.36 + hg(mu, -0.25) * 0.2 + 0.44;
  float jt = ign(gl_FragCoord.xy + 5.588238 * frame);
  float T = 1.0, S = 0.0, Am = 0.0, ds = 0.0, ws = 0.0, tHit = -1.0;
  float t = A.x, tEnd = A.y;
  bool second = false;
  int dense = 0;
  float stepK = steps > 36 ? 0.016 : 0.023;
  for (int i = 0; i < 150; i++) {
    if (t > tEnd) {
      if (!second && B.y > B.x) { second = true; t = max(t, B.x); tEnd = B.y; if (t > tEnd) break; }
      else break;
    }
    if (dense >= steps || T < 0.025) break;
    float dt = clamp(t * stepK, 16.0, 520.0);
    vec3 p = camPos + dir * (t + dt * jt);
    vec4 f = fieldAt(p.xz);
    if (p.y < f.r * 1000.0) { tHit = t; break; }
    float layerD = 0.0, wispC = 0.0, hf = 0.0;
    bool low = p.y < ${HIGH0.toFixed(1)};
    float bc = 0.0, hb = 0.0;
    float b;
    if (low) b = lowBase(p, f, layerD, wispC);
    else {
      hb = highBase(p, f, hf);
      if (spinA.w > 0.0) bc = bannerCover(p);
      b = max(hb, bc);
    }
    if (b < 0.015) {
      float sk = dt * (low ? 2.6 : 2.0);
      if (low && layerP.z > 0.0 && dir.y < -0.001) { float tl = (layerP.x + layerP.y * 2.8 - p.y) / dir.y; if (tl > 0.0) sk = min(sk, max(tl - dt * jt, 3.0)); }
      t += sk;
      continue;
    }
    dense++;
    float lod = 1.0 - smoothstep(lodDist * 0.3, lodDist, t);
    float sig = 0.0, sunL = 0.0, amb = 0.0;
    if (low) {
      float dw = wispC > 0.01 ? densWisp(p, wispC, lod) : 0.0;
      float sw = dw * 0.03;
      layerD *= smoothstep(layerNear * 0.6, layerNear, t);
      sig = sw + layerD;
      if (sig > 1e-6) {
        float lw = 1.0;
        if (sw > 0.0) {
          float od = 0.0, lt = 0.0, seg = 22.0;
          for (int j = 0; j < 3; j++) {
            if (j >= lightSteps - 1 && j > 0) break;
            vec3 lp = p + sunDir * (lt + seg * 0.5);
            float lc = wispCover(lp, fieldAt(lp.xz));
            if (lc > 0.01) od += densWisp(lp, lc, 0.0) * 0.03 * seg;
            lt += seg; seg *= 2.5;
          }
          lw = exp(-od) + 0.3 * exp(-od * 0.25);
        }
        vec2 lq = p.xz + sunDir.xz / max(sunDir.y, 0.25) * 30.0 - windV * time * 0.12;
        float lund = textureLod(noise2, lq / 2100.0, 0.0).g - 0.5 + (textureLod(noise2, lq / 640.0 + 0.3, 0.0).r - 0.5) * 0.6;
        float ltop = layerP.x + lund * layerP.y * 2.6;
        float odl = layerP.z * layerP.w * max(ltop - p.y, 0.0) / max(sunDir.y, 0.25);
        float ls = (exp(-odl) + 0.25 * exp(-odl * 0.2)) * f.a;
        float topK = smoothstep(layerP.x - 220.0, layerP.x, p.y);
        sunL = (sw * lw * phase + layerD * ls * mix(phase, 0.9, 0.5) * 0.78) / sig;
        amb = (sw * 0.85 + layerD * mix(0.55, 1.25, topK)) / sig;
      }
    } else {
      float den = hb > 0.015 ? densHigh(p, hb, hf, lod) : 0.0;
      float db = bc > 0.01 ? densWisp(p, bc, lod) * 0.022 : 0.0;
      sig = den * 0.045 * cumQ.y + db;
      if (sig > 1e-6 && den <= 0.0) {
        sunL = phase * 1.15;
        amb = 0.9;
      } else if (sig > 1e-6) {
        float od = 0.0, lt = 0.0, seg = 65.0, lhf;
        for (int j = 0; j < 4; j++) {
          if (j >= lightSteps) break;
          vec3 lp = p + sunDir * (lt + seg * 0.5);
          vec4 lf = fieldAt(lp.xz);
          float lb = highBase(lp, lf, lhf);
          if (lb > 0.015) od += densHigh(lp, lb, lhf, 0.0) * 0.045 * cumQ.y * seg;
          lt += seg; seg *= 2.7;
        }
        float beer = exp(-od) + 0.32 * exp(-od * 0.25) + 0.1 * exp(-od * 0.06);
        float powder = 1.0 - 0.6 * exp(-den * 6.0);
        sunL = beer * powder * phase;
        amb = mix(0.45, 1.0, hf) * (1.0 - 0.2 * den);
      }
    }
    if (sig > 1e-6) {
      float a = 1.0 - exp(-sig * dt);
      S += T * a * sunL * 0.62;
      Am += T * a * amb;
      ds += T * a * t; ws += T * a;
      T *= 1.0 - a;
    }
    t += dt;
  }
  float depth = ws > 1e-4 ? ds / ws : (tHit > 0.0 ? tHit : 60000.0);
  gl_FragColor = vec4(S, Am, T, depth / 1000.0);
}`;

const RESOLVE_FRAG = `
precision highp float;
uniform sampler2D traceTex;
uniform sampler2D histTex;
uniform vec2 traceSize;
uniform vec2 outSize;
uniform vec2 jit;
uniform mat4 invViewProj;
uniform mat4 prevViewProj;
uniform vec3 camPos;
uniform float histOK;
varying vec2 vUv;
void main() {
  vec2 fc = floor(gl_FragCoord.xy);
  vec2 uv = (fc + 0.5) / outSize;
  ivec2 tp = ivec2(fc * 0.5);
  ivec2 tmax = ivec2(traceSize) - 1;
  vec4 c0 = texelFetch(traceTex, clamp(tp, ivec2(0), tmax), 0);
  vec4 s1 = texelFetch(traceTex, clamp(tp + ivec2(1, 0), ivec2(0), tmax), 0);
  vec4 s2 = texelFetch(traceTex, clamp(tp + ivec2(-1, 0), ivec2(0), tmax), 0);
  vec4 s3 = texelFetch(traceTex, clamp(tp + ivec2(0, 1), ivec2(0), tmax), 0);
  vec4 s4 = texelFetch(traceTex, clamp(tp + ivec2(0, -1), ivec2(0), tmax), 0);
  vec4 mn = min(c0, min(min(s1, s2), min(s3, s4)));
  vec4 mx = max(c0, max(max(s1, s2), max(s3, s4)));
  vec4 up = texture2D(traceTex, uv);
  bool fresh = (int(fc.x) - tp.x * 2) == int(jit.x) && (int(fc.y) - tp.y * 2) == int(jit.y);
  vec4 res = fresh ? c0 : up;
  if (histOK > 0.5) {
    vec4 wp = invViewProj * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
    wp /= wp.w;
    vec3 dir = normalize(wp.xyz - camPos);
    float d = res.b < 0.995 ? min(res.a * 1000.0, 20000.0) : 20000.0;
    vec4 pc = prevViewProj * vec4(camPos + dir * d, 1.0);
    vec2 puv = pc.xy / pc.w * 0.5 + 0.5;
    if (pc.w > 0.0 && puv.x > 0.0 && puv.y > 0.0 && puv.x < 1.0 && puv.y < 1.0) {
      vec4 h = clamp(texture2D(histTex, puv), mn, mx);
      res = fresh ? mix(c0, h, 0.78) : mix(up, h, 0.94);
    }
  }
  gl_FragColor = res;
}`;

const SHADOW_FRAG = `
precision highp float;
precision highp sampler3D;
${CLOUD_COMMON}
uniform vec3 sunDir;
uniform float shadowLo;
varying vec2 vUv;
void main() {
  vec2 xz = vUv * 14000.0 - 7000.0;
  float y0 = max(fieldAt(xz).r * 1000.0, 500.0);
  float ta = max((shadowLo - y0) / sunDir.y, 0.0);
  float tb = max((highTop - y0) / sunDir.y, ta + 1.0);
  float dt = (tb - ta) / 8.0;
  float od = 0.0;
  for (int i = 0; i < 8; i++) {
    vec3 p = vec3(xz.x, y0, xz.y) + sunDir * (ta + (float(i) + 0.5) * dt);
    vec4 f = fieldAt(p.xz);
    float hf;
    float b = highBase(p, f, hf);
    if (b > 0.015) od += densHigh(p, b, hf, 0.0) * 0.045 * cumQ.y * dt;
  }
  if (layerP.z > 0.0 && y0 < layerP.x + layerP.y) {
    vec3 p0 = vec3(xz.x, y0, xz.y);
    float ld, wc;
    float lb = lowBase(p0 + vec3(0.0, 4.0, 0.0), fieldAt(xz), ld, wc);
    float thick = max(layerP.x - y0, 0.0);
    od += ld > 0.0 ? layerP.z * layerP.w * thick / max(sunDir.y, 0.3) * 0.9 : 0.0;
  }
  float T = exp(-od * 0.45);
  gl_FragColor = vec4(T, T, T, 1.0);
}`;

const COMPOSITE_VERT = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const COMPOSITE_FRAG = `
uniform sampler2D cloudTex;
uniform mat4 invViewProj;
uniform mat4 viewProj;
uniform vec3 camPos;
uniform vec3 sunColor;
uniform vec3 ambColor;
uniform vec3 fogColor;
uniform float fogDensity;
uniform float fogHeight;
uniform float sunI;
uniform vec3 sunDir;
uniform float cloudFade;
varying vec2 vUv;
${FOG_GLSL}
void main() {
  vec4 c = texture2D(cloudTex, vUv);
  float T = 1.0 - (1.0 - clamp(c.b, 0.0, 1.0)) * cloudFade;
  if (T > 0.996) discard;
  float dist = c.a * 1000.0;
  vec4 wp = invViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  wp /= wp.w;
  vec3 dir = normalize(wp.xyz - camPos);
  vec3 P = camPos + dir * dist;
  float alpha = 1.0 - T;
  vec3 ambC = mix(vec3(dot(ambColor, vec3(0.2126, 0.7152, 0.0722))), ambColor, 0.55);
  vec3 col = (sunColor * sunI * c.r + ambC * c.g) / max(1.0 - clamp(c.b, 0.0, 1.0), 1e-3);
  vec3 inscat;
  vec3 ext = envFogExt(P, inscat);
  col = col * ext + inscat * (1.0 - ext);
  vec4 clip = viewProj * vec4(P, 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 0.999999);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, T);
}`;

const VEIL_VERT = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const VEIL_FRAG = `
uniform vec3 veilColor;
uniform float amount;
uniform float wet;
varying vec2 vUv;
void main() {
  vec2 c = vUv - 0.5;
  float r = dot(c, c);
  float a = amount * (0.82 + 0.18 * smoothstep(0.0, 0.35, r)) + wet * 0.05 * smoothstep(0.08, 0.5, r);
  gl_FragColor = vec4(veilColor, clamp(a, 0.0, 0.92));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const MIST_VERT = `
attribute float mask;
varying vec3 vW;
varying float vMask;
void main() {
  vW = position;
  vMask = mask;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const MIST_FRAG = `
uniform sampler2D fields;
uniform sampler2D noise2;
uniform vec3 fogColor;
uniform vec3 sunColor;
uniform vec3 sunDir;
uniform float fogDensity;
uniform float fogHeight;
uniform float time;
uniform float opacity;
uniform float seed;
uniform float lift;
uniform float sunK;
varying vec3 vW;
varying float vMask;
${FOG_GLSL}
void main() {
  float camK = smoothstep(40.0, 170.0, abs(lift));
  if (camK < 0.001 || opacity < 0.001) discard;
  vec4 f = texture2D(fields, (vW.xz + 7000.0) / 14000.0);
  float gap = vW.y - f.r * 1000.0;
  float a = smoothstep(2.0, 22.0, gap) * (1.0 - smoothstep(60.0, 200.0, gap));
  vec2 uv = vW.xz / 1100.0 + vec2(time * 0.0011, time * 0.0004) + seed;
  float n = texture2D(noise2, uv).r * 0.6 + texture2D(noise2, uv * 3.1 + 0.37 + seed).b * 0.4;
  a *= smoothstep(0.3, 0.88, n) * vMask;
  vec3 V = cameraPosition - vW;
  float dist = length(V);
  V /= dist;
  float graze = 1.0 / max(abs(V.y), 0.35);
  a = 1.0 - pow(max(1.0 - a * opacity, 0.0), graze);
  a *= camK * smoothstep(6.0, 45.0, abs(cameraPosition.y - vW.y)) * smoothstep(60.0, 420.0, dist);
  if (a < 0.003) discard;
  vec3 col = fogColor * 0.86 + sunColor * sunK * 0.2 * (0.6 + 0.4 * max(dot(-V, sunDir), 0.0));
  col = envFog(col, vW);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SHEET_VERT = `
attribute float mask;
uniform float height;
varying vec3 vW;
varying float vMask;
void main() {
  vW = position + vec3(0.0, height, 0.0);
  vMask = mask;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

const SHEET_FRAG = `
uniform sampler2D fields;
uniform sampler2D noise2;
uniform vec3 fogColor;
uniform vec3 sunColor;
uniform vec3 ambColor;
uniform vec3 sunDir;
uniform float fogDensity;
uniform float fogHeight;
uniform float time;
uniform float opacity;
uniform vec2 windV;
uniform float sunK;
varying vec3 vW;
varying float vMask;
${FOG_GLSL}
void main() {
  if (opacity < 0.001) discard;
  vec4 f = texture2D(fields, (vW.xz + 7000.0) / 14000.0);
  float gap = vW.y - f.r * 1000.0;
  float a = smoothstep(0.0, 30.0, gap);
  vec2 uv = (vW.xz - windV * time * 0.12) / 2100.0;
  float n = texture2D(noise2, uv).g * 0.6 + texture2D(noise2, uv * 4.3 + 0.37).b * 0.4;
  float hole = smoothstep(0.18, 0.42, texture2D(noise2, (vW.xz - windV * time * 0.12) / 5200.0 + 0.4).a);
  a *= smoothstep(0.25, 0.6, n) * hole * vMask * opacity;
  vec3 V = normalize(cameraPosition - vW);
  a *= smoothstep(2.0, 40.0, cameraPosition.y - vW.y);
  if (a < 0.003) discard;
  vec3 col = sunColor * sunK * CLOUD_SUN_K * (0.55 + 0.25 * n) * f.a + ambColor * 1.05;
  col = envFog(col, vW);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`.replace('CLOUD_SUN_K', (CLOUD_SUN * 0.3).toFixed(3));

export const LENS_GLSL = `
uniform sampler2D skyDrops;
uniform float skyWet;
uniform float skyLensTime;
uniform float skyAspect;
vec2 skyLensUv(vec2 uv) {
  if (skyWet < 0.003) return uv;
  vec2 q = vec2(uv.x * skyAspect, uv.y) * 1.25;
  vec4 d = texture2D(skyDrops, q + vec2(0.0, skyLensTime * 0.012));
  float edge = smoothstep(0.06, 0.45, length(uv - 0.5));
  return uv + (d.rg - 0.5) * d.b * 0.016 * skyWet * (0.3 + 0.7 * edge);
}
`;

function buildDrops() {
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) { data[k * 4] = 128; data[k * 4 + 1] = 128; data[k * 4 + 2] = 0; data[k * 4 + 3] = 255; }
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let n = 0; n < 70; n++) {
    const cx = rnd() * N, cy = rnd() * N;
    const r = 2.5 + rnd() * rnd() * 11;
    const stretch = rnd() < 0.3 ? 1.8 + rnd() * 2.5 : 1;
    const ri = Math.ceil(r * stretch) + 1;
    for (let dy = -ri; dy <= ri; dy++) for (let dx = -Math.ceil(r) - 1; dx <= Math.ceil(r) + 1; dx++) {
      const ux = dx / r, uy = dy / (r * stretch);
      const d2 = ux * ux + uy * uy;
      if (d2 >= 1) continue;
      const x = ((Math.floor(cx) + dx) % N + N) % N, y = ((Math.floor(cy) + dy) % N + N) % N;
      const h = Math.sqrt(1 - d2);
      const k = (y * N + x) * 4;
      data[k] = Math.round(128 + ux * 120 * (1 - h * 0.4));
      data[k + 1] = Math.round(128 + uy * 120 * (1 - h * 0.4));
      data[k + 2] = Math.max(data[k + 2], Math.round(255 * Math.min(1, h * 1.6)));
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeFullscreenTri() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return g;
}

function boxBlur(src, n, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let j = 0; j < n; j++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += src[j * n + Math.min(n - 1, Math.max(0, k))];
    for (let i = 0; i < n; i++) {
      tmp[j * n + i] = s / (2 * r + 1);
      s += src[j * n + Math.min(n - 1, i + r + 1)] - src[j * n + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[Math.min(n - 1, Math.max(0, k)) * n + i];
    for (let j = 0; j < n; j++) {
      out[j * n + i] = s / (2 * r + 1);
      s += tmp[Math.min(n - 1, j + r + 1) * n + i] - tmp[Math.max(0, j - r) * n + i];
    }
  }
  return out;
}

function rankFilter(src, n, r, useMax) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  const pick = useMax ? Math.max : Math.min;
  const init = useMax ? -1e9 : 1e9;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let m = init;
    for (let k = -r; k <= r; k++) m = pick(m, src[j * n + Math.min(n - 1, Math.max(0, i + k))]);
    tmp[j * n + i] = m;
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let m = init;
    for (let k = -r; k <= r; k++) m = pick(m, tmp[Math.min(n - 1, Math.max(0, j + k)) * n + i]);
    out[j * n + i] = m;
  }
  return out;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const CLOUD_K = 0.1;
const CIRRUS_K = 0.35;
export function createSky(scene, renderer, env) {
  if (env && env.sunDir && env.sunDir.value) SUN = env.sunDir.value.clone().normalize();
  let sunLum = SUN_LUM;
  const sunK = { value: 1 / sunLum };
  const n2 = buildNoise2D();
  const noise2 = n2.tex;
  const lensU = { skyDrops: { value: null }, skyWet: { value: 0 }, skyLensTime: { value: 0 }, skyAspect: { value: 16 / 9 } };
  const n2s = sampler2(n2.data, n2.N);
  const resolved = [null, null, null, null];
  const resolve = (i) => {
    if (resolved[i]) return resolved[i];
    const P = PRESETS[i];
    const atm = buildAtmosphere(P.atm);
    const horizon = new THREE.Color(atm.horizon[0], atm.horizon[1], atm.horizon[2]);
    const amb = new THREE.Color(atm.amb[0], atm.amb[1], atm.amb[2]);
    const ambT = tintOf(P.ambTint);
    const al = lum3(amb.r, amb.g, amb.b);
    const skyAmb = new THREE.Color(amb.r + (ambT[0] * al - amb.r) * P.ambGrade, amb.g + (ambT[1] * al - amb.g) * P.ambGrade, amb.b + (ambT[2] * al - amb.b) * P.ambGrade);
    skyAmb.multiplyScalar(P.ambLum / Math.max(0.01, lum3(skyAmb.r, skyAmb.g, skyAmb.b)));
    resolved[i] = {
      tex: atm.tex,
      sun: new THREE.Color(atm.sun[0], atm.sun[1], atm.sun[2]),
      horizon,
      zenith: new THREE.Color(atm.zenith[0], atm.zenith[1], atm.zenith[2]),
      amb,
      fog: horizon.clone().multiply(new THREE.Color(P.fogTint[0], P.fogTint[1], P.fogTint[2])),
      skyAmb,
      bounce: new THREE.Color(P.bounce[0], P.bounce[1], P.bounce[2]),
      inside: new THREE.Color(P.inside[0], P.inside[1], P.inside[2])
    };
    return resolved[i];
  };
  const R0 = resolve(0);
  let lutW = 64, lutH = 32;

  const sunDir = env && env.sunDir ? env.sunDir : { value: SUN.clone() };
  const fogColor = env && env.fogColor ? env.fogColor : { value: new THREE.Color() };
  const fogDensity = env && env.fogDensity ? env.fogDensity : { value: 0 };
  const fogHeight = env && env.fogHeight ? env.fogHeight : { value: 0 };
  const envSunColor = env && env.sunColor ? env.sunColor : { value: new THREE.Color() };
  if (env && !env.sunColor) env.sunColor = envSunColor;
  if (env && !env.skyZenith) env.skyZenith = { value: new THREE.Color() };
  if (env && !env.skyAmbient) env.skyAmbient = { value: new THREE.Color() };
  if (env && !env.groundBounce) env.groundBounce = { value: new THREE.Color() };
  const whiteTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  whiteTex.needsUpdate = true;
  if (env && !env.cloudShadow) env.cloudShadow = { value: whiteTex };
  if (env && !env.cloudShadowAmt) env.cloudShadowAmt = { value: 0 };
  if (env && !env.fogRamp) env.fogRamp = { value: new THREE.Vector2(150, 600) };
  if (env && !env.fogShade) env.fogShade = { value: 0.35 };
  if (env && !env.skyHorizon) env.skyHorizon = { value: new THREE.Color() };
  const skyFog = { value: new THREE.Color() };
  const skyHorizonU = env ? env.skyHorizon : { value: new THREE.Color() };
  const skyZenith = env ? env.skyZenith : { value: new THREE.Color() };
  const skyAmbient = env ? env.skyAmbient : { value: new THREE.Color() };
  const groundBounce = env ? env.groundBounce : { value: new THREE.Color() };
  const cloudShadowU = env ? env.cloudShadow : { value: whiteTex };
  const cloudShadowAmt = env ? env.cloudShadowAmt : { value: 0 };

  const time = { value: 0 };
  const windV = { value: new THREE.Vector2(6.5, 2.4) };
  const ambColor = { value: new THREE.Color() };
  const cloudAmb = { value: new THREE.Color() };
  const horizon = new THREE.Color(), zenith = new THREE.Color(), sunColor = new THREE.Color(), ambientRaw = new THREE.Color();

  const domeMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      lutA: { value: R0.tex },
      lutB: { value: R0.tex },
      lutMix: { value: 0 },
      noise2: { value: noise2 },
      sunDir,
      sunColor: envSunColor,
      fogColor: skyFog,
      ambColor,
      sunDisk: { value: SUN_DISK },
      sunK,
      time,
      cirrus: { value: 0.3 },
      lutSize: { value: new THREE.Vector2(lutW, lutH) },
      groundMode: { value: 0 },
      groundColor: { value: new THREE.Color(0.075, 0.085, 0.07) },
      flatAmt: { value: 0 },
      flatP: { value: new THREE.Vector4(3300, 0.6, 0, 0) },
      windV,
      veil: { value: 0 },
      veilColor: { value: new THREE.Color(0.9, 0.92, 0.95) }
    }
  });
  domeMat.name = 'sky-dome';
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), domeMat);
  dome.frustumCulled = false;
  dome.renderOrder = 1000;
  dome.name = 'sky';
  dome.userData.perf = 'sky';
  scene.add(dome);

  let envMap = null;
  let envRT = null;
  let pmrem = null;
  let ownEnv = false;
  const envMat = domeMat.clone();
  envMat.uniforms.noise2.value = noise2;
  envMat.uniforms.sunDisk.value = 0;
  envMat.uniforms.cirrus.value = 0;
  envMat.uniforms.groundMode.value = 1;
  envMat.uniforms.sunColor = { value: new THREE.Color() };
  envMat.uniforms.fogColor = { value: new THREE.Color() };
  envMat.uniforms.ambColor = { value: new THREE.Color() };
  envMat.uniforms.sunDir = { value: SUN.clone() };
  envMat.uniforms.veil = { value: 0 };
  envMat.uniforms.sunK = { value: 1 };
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), envMat));
  function rebuildEnvMap() {
    try {
      const u = envMat.uniforms;
      u.lutA.value = domeMat.uniforms.lutA.value;
      u.lutB.value = domeMat.uniforms.lutB.value;
      u.lutMix.value = domeMat.uniforms.lutMix.value;
      u.sunColor.value.copy(envSunColor.value).multiplyScalar(1 / sunLum);
      u.fogColor.value.copy(fogBase);
      u.ambColor.value.copy(ambColor.value);
      u.groundColor.value.copy(groundBounce.value).multiplyScalar(0.28);
      if (!pmrem) pmrem = new THREE.PMREMGenerator(renderer);
      const prevTM = renderer.toneMapping;
      const prevRT = renderer.getRenderTarget();
      renderer.toneMapping = THREE.NoToneMapping;
      const rt = pmrem.fromScene(envScene, 0, 0.1, 2000);
      renderer.toneMapping = prevTM;
      renderer.setRenderTarget(prevRT);
      const next = rt.texture;
      const wasOwn = ownEnv || !scene.environment;
      if (wasOwn) { scene.environment = next; ownEnv = true; }
      if (envRT && envRT !== rt) envRT.dispose();
      envRT = rt;
      envMap = next;
    } catch (e) { }
  }

  const tri = makeFullscreenTri();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const noise3Tex = { value: null };
  let noise3Data = null;
  let n3s = null;
  function buildNoise3D() {
    const rt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    const mat = new THREE.ShaderMaterial({ vertexShader: FULLSCREEN_VERT, fragmentShader: NOISE3D_FRAG, depthTest: false, depthWrite: false });
    const sc = new THREE.Scene();
    const m = new THREE.Mesh(tri, mat);
    m.frustumCulled = false;
    sc.add(m);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.render(sc, quadCam);
    const buf = new Uint8Array(512 * 512 * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, 512, 512, buf);
    renderer.setRenderTarget(prev);
    mat.dispose();
    rt.dispose();
    const data = new Uint8Array(64 * 64 * 64 * 4);
    for (let py = 0; py < 512; py++) for (let px = 0; px < 512; px++) {
      const z = (py >> 6) * 8 + (px >> 6), x = px & 63, y = py & 63;
      const s = (py * 512 + px) * 4, d = ((z * 64 + y) * 64 + x) * 4;
      data[d] = buf[s]; data[d + 1] = buf[s + 1]; data[d + 2] = buf[s + 2]; data[d + 3] = 255;
    }
    const tex = new THREE.Data3DTexture(data, 64, 64, 64);
    tex.format = THREE.RGBAFormat;
    tex.type = THREE.UnsignedByteType;
    tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.unpackAlignment = 1;
    tex.needsUpdate = true;
    noise3Tex.value = tex;
    noise3Data = data;
    n3s = sampler3(data, 64);
  }

  const cumDist = (() => {
    const vals = new Float32Array(128 * 128);
    let k = 0;
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
      const u = i / 128, v = j / 128;
      const a = n2s(u, v, 0), b = n2s(u * 0.31 + 0.53, v * 0.31 + 0.53, 3);
      vals[k++] = a * (0.55 + b * 0.7);
    }
    vals.sort();
    return vals;
  })();
  const cumThreshold = (cov) => {
    const f = cov < 0.012 ? 0 : Math.min(0.95, Math.max(0.0, cov * 1.3));
    if (f <= 0) return 2;
    const idx = Math.min(cumDist.length - 1, Math.max(0, Math.floor((1 - f) * cumDist.length)));
    return cumDist[idx] - 0.04;
  };

  const fieldsTex = { value: null };
  const fields2Tex = { value: null };
  const cloudU = {
    fields: fieldsTex,
    fields2: fields2Tex,
    noise2: { value: noise2 },
    noise3: noise3Tex,
    time,
    windV,
    cumP: { value: new THREE.Vector4(0.6, 3000, 380, 950) },
    cumQ: { value: new THREE.Vector4(0.35, 1, 0.55, 0) },
    oroP: { value: new THREE.Vector4(0.55, 0, 0, 0) },
    lowP: { value: new THREE.Vector4(0.12, 0.5, 1350, 2050) },
    layerP: { value: new THREE.Vector4(1120, 32, 0, 0.92) },
    highTop: { value: 4600 },
    spinC: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    clearP: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },
    spinA: { value: new THREE.Vector4(1, 0, 0, 0) }
  };

  const makeRT = (filter) => {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: filter, magFilter: filter });
    rt.texture.generateMipmaps = false;
    return rt;
  };
  const traceRT = makeRT(THREE.LinearFilter);
  const histRTs = [makeRT(THREE.LinearFilter), makeRT(THREE.LinearFilter)];
  let histCur = 0;
  let historyValid = false;
  const invViewProj = new THREE.Matrix4();
  const viewProj = new THREE.Matrix4();
  const prevViewProj = new THREE.Matrix4();
  const prevCam = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const jit = new THREE.Vector2();
  const outSize = new THREE.Vector2(4, 4);
  const traceSize = new THREE.Vector2(2, 2);

  const traceMat = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: TRACE_FRAG,
    depthTest: false,
    depthWrite: false,
    uniforms: Object.assign({}, cloudU, {
      invViewProj: { value: invViewProj },
      camPos: { value: camPos },
      sunDir,
      steps: { value: 26 },
      lightSteps: { value: 2 },
      frame: { value: 0 },
      outSize: { value: outSize },
      jit: { value: jit },
      lodDist: { value: 6500 },
      lowMax: { value: 5000 },
      lowTop: { value: 2100 },
      layerNear: { value: 0 }
    })
  });
  traceMat.name = 'sky-trace';
  const traceScene = new THREE.Scene();
  const traceQuad = new THREE.Mesh(tri, traceMat);
  traceQuad.frustumCulled = false;
  traceQuad.userData.perf = 'sky';
  traceScene.add(traceQuad);

  const resolveMat = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: RESOLVE_FRAG,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      traceTex: { value: traceRT.texture },
      histTex: { value: null },
      traceSize: { value: traceSize },
      outSize: { value: outSize },
      jit: { value: jit },
      invViewProj: { value: invViewProj },
      prevViewProj: { value: prevViewProj },
      camPos: { value: camPos },
      histOK: { value: 0 }
    }
  });
  resolveMat.name = 'sky-resolve';
  const resolveScene = new THREE.Scene();
  const resolveQuad = new THREE.Mesh(tri, resolveMat);
  resolveQuad.frustumCulled = false;
  resolveQuad.userData.perf = 'sky';
  resolveScene.add(resolveQuad);

  const shadowRT = new THREE.WebGLRenderTarget(256, 256, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  shadowRT.texture.generateMipmaps = false;
  const shadowMat = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: SHADOW_FRAG,
    depthTest: false,
    depthWrite: false,
    uniforms: Object.assign({}, cloudU, { sunDir, shadowLo: { value: 2450 } })
  });
  shadowMat.name = 'sky-shadow';
  const shadowScene = new THREE.Scene();
  const shadowQuad = new THREE.Mesh(tri, shadowMat);
  shadowQuad.frustumCulled = false;
  shadowQuad.userData.perf = 'sky';
  shadowScene.add(shadowQuad);
  let shadowAge = 99;

  let cloudSunI = CLOUD_SUN;
  const compMat = new THREE.ShaderMaterial({
    vertexShader: COMPOSITE_VERT,
    fragmentShader: COMPOSITE_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.SrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms: {
      cloudTex: { value: histRTs[0].texture },
      invViewProj: { value: invViewProj },
      viewProj: { value: viewProj },
      camPos: { value: camPos },
      sunColor: envSunColor,
      ambColor: cloudAmb,
      fogColor: skyFog,
      fogDensity,
      fogHeight,
      sunDir,
      sunI: { value: CLOUD_SUN / SUN_LUM },
      cloudFade: { value: 1 }
    }
  });
  compMat.name = 'sky-clouds';
  const comp = new THREE.Mesh(tri, compMat);
  comp.frustumCulled = false;
  comp.renderOrder = -450;
  comp.visible = false;
  comp.name = 'clouds';
  comp.userData.perf = 'sky';
  scene.add(comp);

  const veilMat = new THREE.ShaderMaterial({
    vertexShader: VEIL_VERT,
    fragmentShader: VEIL_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: { veilColor: { value: new THREE.Color(0.95, 0.96, 0.98) }, amount: { value: 0 }, wet: { value: 0 } }
  });
  const veil = new THREE.Mesh(tri, veilMat);
  veil.frustumCulled = false;
  veil.renderOrder = 4000;
  veil.visible = false;
  veil.name = 'cloud-veil';
  veil.userData.perf = 'sky';
  scene.add(veil);

  const mistGroup = new THREE.Group();
  mistGroup.name = 'mist';
  mistGroup.visible = false;
  scene.add(mistGroup);
  const mistMats = [];
  let mistFloorAt = null;
  let sheet = null;
  const camW = new THREE.Vector3();

  let F = null;
  let crestList = [];
  let fieldsBuilt = false;
  function buildFields(terrain) {
    const N = 352, step = 14000 / N;
    const Hh = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) Hh[j * N + i] = terrain.heightCoarse(-HALF + (i + 0.5) * step, -HALF + (j + 0.5) * step);
    const Hb = boxBlur(boxBlur(boxBlur(Hh, N, 12), N, 12), N, 8);
    const Hmax = rankFilter(Hh, N, 6, true);
    const sunH = Math.hypot(SUN.x, SUN.z), sdx = SUN.x / sunH, sdz = SUN.z / sunH, rise = SUN.y / sunH;
    const nearest = (x, z) => {
      const i = Math.min(N - 1, Math.max(0, Math.floor((x + HALF) / step))), j = Math.min(N - 1, Math.max(0, Math.floor((z + HALF) / step)));
      return Hh[j * N + i];
    };
    const layerY = 1100;
    const A = new Float32Array(N * N * 4), B = new Float32Array(N * N * 4);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const x = -HALF + (i + 0.5) * step, z = -HALF + (j + 0.5) * step;
      const fade = Math.min(1, Math.min(i, j, N - 1 - i, N - 1 - j) / 10);
      const edge = i === 0 || j === 0 || i === N - 1 || j === N - 1;
      const n1 = fbm(x / 2200 + 3.1, z / 2200 + 7.7, 4, 0, 5);
      const oro = Math.max(0, Math.min(1, (n1 - 0.4) / 0.2)) * Math.min(1, Math.max(0, (Hb[k] - 2150) / 650));
      let vis = 1;
      const y0 = Math.max(layerY, Hh[k] + 5);
      for (let s = 1; s <= 40; s++) {
        const d = s * 45;
        const hy = nearest(x + sdx * d, z + sdz * d);
        const ry = y0 + d * rise;
        if (hy > ry) { vis = 0; break; }
        if (ry > 3600) break;
      }
      A[k * 4] = edge ? 0 : Hh[k] / 1000;
      A[k * 4 + 1] = Hb[k] / 1000;
      A[k * 4 + 2] = oro * fade;
      A[k * 4 + 3] = vis;
      const relief = Hmax[k] - Hh[k];
      const wn = fbm(x / 900 + 1.7, z / 900 - 3.3, 3, 0, 61);
      B[k * 4] = smooth(110, 420, relief) * (1 - smooth(2300, 2600, Hh[k])) * (0.35 + 0.65 * smooth(0.35, 0.65, wn)) * fade;
      B[k * 4 + 1] = Hmax[k] / 1000;
      B[k * 4 + 2] = 0;
      B[k * 4 + 3] = 0;
    }
    const toHalf = (arr) => { const h = new Uint16Array(arr.length); for (let k = 0; k < arr.length; k++) h[k] = THREE.DataUtils.toHalfFloat(arr[k]); return h; };
    const mk = (arr) => {
      const tex = new THREE.DataTexture(toHalf(arr), N, N, THREE.RGBAFormat, THREE.HalfFloatType);
      tex.minFilter = tex.magFilter = THREE.LinearFilter;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      return tex;
    };
    fieldsTex.value = mk(A);
    fields2Tex.value = mk(B);
    const crests = [];
    const cand = [];
    for (let j = 12; j < N - 12; j += 2) for (let i = 12; i < N - 12; i += 2) {
      const h = Hh[j * N + i];
      if (h < 2650) continue;
      let top = true;
      for (let dj = -12; dj <= 12 && top; dj += 3) for (let di = -12; di <= 12; di += 3) if (Hh[(j + dj) * N + i + di] > h) { top = false; break; }
      if (top) cand.push({ x: -HALF + (i + 0.5) * step, z: -HALF + (j + 0.5) * step, y: h });
    }
    cand.sort((a, b) => b.y - a.y);
    for (const c of cand) {
      if (crests.length >= 3) break;
      if (crests.every((d) => Math.hypot(d.x - c.x, d.z - c.z) > 1800)) crests.push(c);
    }
    crests.forEach((c, k) => cloudU.spinC.value[k].set(c.x, c.y + 8, c.z, k === 0 ? 1 : 0.8));
    crestList = crests;
    let ci = 0;
    for (const L of LINES || []) {
      if (!L || !L.landing || ci >= 12) continue;
      cloudU.clearP.value[ci++].set(L.landing.x, 1, L.landing.z, 340);
    }
    for (const L of LINES || []) {
      if (!L || L.kind !== 'tutorial' || !L.gates) continue;
      for (const g of L.gates) if (ci < 12) cloudU.clearP.value[ci++].set(g.x, 1, g.z, 300);
    }
    F = { N, step, A, B, crests: crestList };
    buildMist(Hh, N, step);
    fieldsBuilt = true;
    applyWeights();
  }

  const fieldSample = (arr, x, z, out) => {
    const N = F.N;
    const fx = Math.min(N - 1.001, Math.max(0, (x + HALF) / F.step - 0.5)), fz = Math.min(N - 1.001, Math.max(0, (z + HALF) / F.step - 0.5));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    for (let c = 0; c < 4; c++) {
      const a = arr[(j * N + i) * 4 + c], b = arr[(j * N + i + 1) * 4 + c], d0 = arr[((j + 1) * N + i) * 4 + c], d1 = arr[((j + 1) * N + i + 1) * 4 + c];
      out[c] = (a + (b - a) * u) * (1 - v) + (d0 + (d1 - d0) * u) * v;
    }
    return out;
  };
  const fA = [0, 0, 0, 0], fB = [0, 0, 0, 0];
  const cpuDensity = (x, y, z) => {
    if (!F) return { high: 0, wisp: 0, layer: 0 };
    fieldSample(F.A, x, z, fA);
    const ground = fA[0] * 1000;
    if (y < ground) return { high: 0, wisp: 0, layer: 0 };
    const t = time.value, wv = windV.value;
    const res = { high: 0, wisp: 0, layer: 0 };
    if (y >= HIGH0 && n3s) {
      const cp = cloudU.cumP.value, cq = cloudU.cumQ.value, op = cloudU.oroP.value;
      const above = y - ground;
      const oroBand = smooth(2500, 2780, y) * (1 - smooth(3080, 3420, y));
      const cling = smooth(0, 30, above) * (1 - smooth(140, 420, above)) * smooth(2250, 2500, y) * (1 - smooth(3300, 3700, y));
      const oro = fA[2] * Math.max(oroBand, cling * 0.85) * op.x;
      const peak = 1 + cq.x * smooth(1600, 2500, fA[1] * 1000);
      const u = (x - wv.x * t) / 9000, v = (z - wv.y * t) / 9000;
      const ca = n2s(u, v, 0), cb = n2s(u * 0.31 + 0.53, v * 0.31 + 0.53, 3);
      const cm = Math.min(1, Math.max(0, Math.min(1, Math.max(0, (ca * (0.55 + cb * 0.7) - cp.x) / 0.3)) * peak));
      const top = cp.y + cp.z * Math.sqrt(cm) + cm * cp.w;
      const ch = (y - cp.y) / Math.max(top - cp.y, 1);
      const cum = cm * smooth(-0.02, 0.05, ch) * Math.pow(Math.min(1, Math.max(0, 1 - ch)), 1.35);
      const hf = cum > oro ? Math.min(1, Math.max(0, ch)) : Math.min(1, Math.max(0, (y - 2550) / 700));
      const b = Math.min(1, Math.max(oro, cum));
      if (b > 0.015) {
        const qx = (x - wv.x * t * 0.85) / 2300, qy = y / 2300, qz = (z - wv.y * t * 0.85) / 2300;
        const n = n3s(qx, qy, qz);
        const s0 = n[0] + (n[1] - n[0]) * 0.3;
        const s1 = n3s(qx * 2.7 + 0.31, qy * 2.7 + 0.17, qz * 2.7 + 0.53)[1];
        const shape = s0 * 0.74 + s1 * 0.26;
        let d = Math.min(1, Math.max(0, (shape - (1 - b)) / Math.max(b * 0.9, 0.05)));
        if (d > 0) {
          let det = n3s((x - wv.x * t) / 300, (y + 1.6 * t) / 300, (z - wv.y * t) / 300)[2];
          const k2 = Math.min(1, Math.max(0, hf * 2.5));
          det = (1 - det) + (det - (1 - det)) * k2;
          const e = cq.z * (1 - d * 0.5);
          d = Math.min(1, Math.max(0, (d - det * e) / Math.max(1 - det * e, 0.05)));
          res.high = d * (0.45 + 0.55 * smooth(0, 0.16, hf));
        }
      }
    } else if (y < HIGH0) {
      const lp = cloudU.lowP.value, ly = cloudU.layerP.value;
      const above = y - ground;
      const grd = smooth(1, 14, above);
      if (ly.z > 0) {
        const qx = x - wv.x * t * 0.12, qz = z - wv.y * t * 0.12;
        const und = n2s(qx / 2100, qz / 2100, 1) - 0.5 + (n2s(qx / 640 + 0.3, qz / 640 + 0.3, 0) - 0.5) * 0.6;
        let hole = smooth(0.36, 0.47, n2s(qx / 4200 + 0.4, qz / 4200 + 0.4, 3) + (n2s(qx / 1300 + 0.7, qz / 1300 + 0.7, 2) - 0.5) * 0.35);
        for (const c of cloudU.clearP.value) if (c.w > 0) hole *= 1 + (smooth(c.w * 0.35, c.w, Math.hypot(x - c.x, z - c.z)) - 1) * c.y;
        const top = ly.x + und * ly.y * 2.6;
        res.layer = ly.z * ly.w * hole * (1 - smooth(top - ly.y, top + ly.y * 0.4, y)) * grd;
      }
      if (lp.x + lp.y > 0) {
        fieldSample(F.B, x, z, fB);
        const band = smooth(lp.z, lp.z + 140, y) * (1 - smooth(lp.w - 200, lp.w, y));
        const rim = smooth(-60, 60, fB[1] * 1000 - y);
        const wisp = lp.x * fB[0] * band * rim * smooth(10, 50, above);
        const dy = (y - fB[3] * 1000) / 46;
        const blob = lp.y * fB[2] * Math.exp(-dy * dy) * grd;
        const c = Math.min(1, Math.max(wisp, blob));
        if (c > 0.01 && n3s) {
          const n = n3s((x - wv.x * t * 0.6) / 760, y / 260, (z - wv.y * t * 0.6) / 760);
          const shape = n[0] + (n[1] - n[0]) * 0.45;
          let d = Math.min(1, Math.max(0, (shape - (1 - c)) / Math.max(c * 0.8, 0.05)));
          if (d > 0) {
            const det = n3s((x - wv.x * t) / 120, (y + 0.8 * t) / 120, (z - wv.y * t) / 120)[2];
            d = Math.min(1, Math.max(0, (d - det * 0.62) / 0.38));
          }
          res.wisp = d * 0.75;
        }
      }
    }
    return res;
  };

  function buildMist(Hh, N, step) {
    const floor = boxBlur(rankFilter(Hh, N, 14, false), N, 6);
    const x0 = -1700, x1 = 3100, z0 = -7000, z1 = 3700;
    const nx = 48, nz = 107;
    const sample = (arr, x, z) => {
      const fx = Math.min(N - 1.001, Math.max(0, (x + HALF) / step - 0.5)), fz = Math.min(N - 1.001, Math.max(0, (z + HALF) / step - 0.5));
      const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
      const a = arr[j * N + i], b = arr[j * N + i + 1], c = arr[(j + 1) * N + i], d = arr[(j + 1) * N + i + 1];
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    mistFloorAt = (x, z) => sample(floor, x, z);
    const offsets = [14, 38, 70];
    const opac = [0.065, 0.045, 0.03];
    const riverDist = (x, z) => {
      let best = 1e9;
      for (let k = 0; k < RIVER_PATH.length - 1; k++) {
        const ax = RIVER_PATH[k][0], az = RIVER_PATH[k][1], bx = RIVER_PATH[k + 1][0], bz = RIVER_PATH[k + 1][1];
        const dx = bx - ax, dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const ex = ax + dx * t - x, ez = az + dz * t - z;
        const d = ex * ex + ez * ez;
        if (d < best) best = d;
      }
      return Math.sqrt(best);
    };
    const wallMask = new Float32Array((nx + 1) * (nz + 1));
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz;
      const d = riverDist(x, z);
      wallMask[j * (nx + 1) + i] = (Math.min(1, Math.max(0, (d - 90) / 200)) * (1 - Math.min(1, Math.max(0, (d - 750) / 350))) * 0.85 + 0.15) * (1 - Math.min(1, Math.max(0, (z - 1900) / 500)));
    }
    const grid = (yAt, maskAt) => {
      const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
      const mask = new Float32Array((nx + 1) * (nz + 1));
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz;
        const k = j * (nx + 1) + i;
        pos[k * 3] = x; pos[k * 3 + 1] = yAt(x, z); pos[k * 3 + 2] = z;
        mask[k] = maskAt(x, z, i, j, k);
      }
      const idx = [];
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('mask', new THREE.BufferAttribute(mask, 1));
      g.setIndex(idx);
      g.computeBoundingSphere();
      return g;
    };
    offsets.forEach((off, li) => {
      const g = grid((x, z) => sample(floor, x, z) + off, (x, z, i, j, k) => {
        const fl = sample(floor, x, z);
        const edge = Math.min(i, nx - i, j, nz - j) / 4;
        return Math.min(1, edge) * (1 - Math.min(1, Math.max(0, (fl - 1050) / 200))) * wallMask[k];
      });
      const mat = new THREE.ShaderMaterial({
        vertexShader: MIST_VERT,
        fragmentShader: MIST_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { fields: fieldsTex, noise2: { value: noise2 }, fogColor, sunColor: envSunColor, sunDir, fogDensity, fogHeight, time, opacity: { value: opac[li] }, seed: { value: li * 0.37 }, lift: { value: 1000 }, sunK }
      });
      mat.userData.baseOpacity = opac[li];
      mat.userData.offset = off;
      mistMats.push(mat);
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = -800 + li;
      m.userData.perf = 'sky';
      m.frustumCulled = false;
      mistGroup.add(m);
    });
    const sg = grid(() => 0, (x, z, i, j) => Math.min(1, Math.min(i, nx - i, j, nz - j) / 3));
    const smat = new THREE.ShaderMaterial({
      vertexShader: SHEET_VERT,
      fragmentShader: SHEET_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { fields: fieldsTex, noise2: { value: noise2 }, fogColor: skyFog, sunColor: envSunColor, ambColor: cloudAmb, sunDir, fogDensity, fogHeight, time, opacity: { value: 0 }, windV, height: { value: 1100 }, sunK }
    });
    sheet = new THREE.Mesh(sg, smat);
    sheet.renderOrder = -850;
    sheet.frustumCulled = false;
    sheet.visible = false;
    sheet.name = 'fog-sheet';
    sheet.userData.perf = 'sky';
    scene.add(sheet);
  }

  let quality = 1;
  const tiers = [
    { clouds: false, outDiv: 2, steps: 0, light: 0, mist: 0, cirrus: 0.8, flat: 1, shadow: false, lodDist: 0, lowMax: 0, shadowEvery: 1 },
    { clouds: true, outDiv: 2, steps: 20, light: 2, mist: 1, cirrus: 1, flat: 0, shadow: true, lodDist: 5000, lowMax: 1800, shadowEvery: 0.5 },
    { clouds: true, outDiv: 2, steps: 32, light: 3, mist: 2, cirrus: 1, flat: 0, shadow: true, lodDist: 8000, lowMax: 3500, shadowEvery: 0.35 }
  ];
  const size = new THREE.Vector2();
  let frameNo = 0;

  const W4 = [1, 0, 0, 0];
  const lastW = [-1, -1, -1, -1];
  let internalW = [1, 0, 0, 0];
  const fogBase = new THREE.Color();
  const insideColor = new THREE.Color();
  const tintC = new THREE.Color();
  const tmpC = new THREE.Color();
  const tmpV = new THREE.Vector3();
  const st = { fog: 0, fogH: 700, cirrus: 0.3, mist: 1, shadow: 0.6, layerTop: 0, layerAmt: 0, layerSoft: 32, layerSigma: 0.011, layerCover: 0.92, cum: 0.22, base: 3000, thick: 380, thickVar: 950, peak: 0.35, sigma: 1, detail: 0.55, oro: 0.55, wisp: 0.12, blob: 0.5, bandLo: 1350, bandHi: 2050, cloudAmbK: 1.15 };
  const lights = { sun: null, hemi: null, sunBase: null, hemiSky: null, hemiGround: null };
  let envDirty = true;
  let envTimer = 0;
  let inCloud = 0, wet = 0, inLayer = 0;

  function readWeights() {
    const s = env && env.season;
    if (s && s.weights && s.weights.value) {
      const v = s.weights.value;
      W4[0] = v.x; W4[1] = v.y; W4[2] = v.z; W4[3] = v.w;
    } else if (s && s.skyPreset) {
      const p = Math.max(0, Math.min(3, s.skyPreset.value | 0));
      for (let i = 0; i < 4; i++) W4[i] = i === p ? 1 : 0;
    } else {
      for (let i = 0; i < 4; i++) W4[i] = internalW[i];
    }
    let sum = W4[0] + W4[1] + W4[2] + W4[3];
    if (!(sum > 1e-4)) { W4[0] = 1; W4[1] = W4[2] = W4[3] = 0; sum = 1; }
    for (let i = 0; i < 4; i++) W4[i] /= sum;
  }

  function applyWeights() {
    const keys = ['spin', 'fogHigh', 'fog', 'fogH', 'cirrus', 'mist', 'shadow', 'layerSoft', 'layerSigma', 'layerCover', 'cum', 'base', 'thick', 'thickVar', 'peak', 'sigma', 'detail', 'oro', 'wisp', 'blob', 'cloudAmbK'];
    const src = { spin: 'spin', fogHigh: 'fogHigh', fog: 'fog', fogH: 'fogH', cirrus: 'cirrus', mist: 'mist', shadow: 'shadow', layerSoft: 'layerSoft', layerSigma: 'layerSigma', layerCover: 'layerCover', cum: 'cum', base: 'base', thick: 'thick', thickVar: 'thickVar', peak: 'peak', sigma: 'sigma', detail: 'detail', oro: 'oro', wisp: 'wisp', blob: 'blob', cloudAmbK: 'cloudAmb' };
    for (const k of keys) st[k] = 0;
    st.bandLo = st.bandHi = 0;
    st.layerTop = 0; st.layerAmt = 0;
    horizon.setRGB(0, 0, 0); zenith.setRGB(0, 0, 0); sunColor.setRGB(0, 0, 0); ambientRaw.setRGB(0, 0, 0);
    fogBase.setRGB(0, 0, 0); insideColor.setRGB(0, 0, 0);
    skyAmbient.value.setRGB(0, 0, 0); groundBounce.value.setRGB(0, 0, 0);
    let wx = 0, wz = 0;
    let best = 0, second = -1;
    for (let i = 0; i < 4; i++) {
      const w = W4[i];
      if (w > W4[best]) best = i;
    }
    for (let i = 0; i < 4; i++) if (i !== best && W4[i] > 0.001 && (second < 0 || W4[i] > W4[second])) second = i;
    for (let i = 0; i < 4; i++) {
      const w = W4[i];
      if (w <= 0.0005) continue;
      const P = PRESETS[i], Rr = resolve(i);
      for (const k of keys) st[k] += P[src[k]] * w;
      st.bandLo += P.band[0] * w; st.bandHi += P.band[1] * w;
      if (P.layerTop > 0) { st.layerTop = Math.max(st.layerTop, P.layerTop); st.layerAmt += w; }
      wx += P.wind[0] * w; wz += P.wind[1] * w;
      horizon.r += Rr.horizon.r * w; horizon.g += Rr.horizon.g * w; horizon.b += Rr.horizon.b * w;
      zenith.r += Rr.zenith.r * w; zenith.g += Rr.zenith.g * w; zenith.b += Rr.zenith.b * w;
      sunColor.r += Rr.sun.r * w; sunColor.g += Rr.sun.g * w; sunColor.b += Rr.sun.b * w;
      ambientRaw.r += Rr.amb.r * w; ambientRaw.g += Rr.amb.g * w; ambientRaw.b += Rr.amb.b * w;
      fogBase.r += Rr.fog.r * w; fogBase.g += Rr.fog.g * w; fogBase.b += Rr.fog.b * w;
      insideColor.r += Rr.inside.r * w; insideColor.g += Rr.inside.g * w; insideColor.b += Rr.inside.b * w;
      skyAmbient.value.r += Rr.skyAmb.r * w; skyAmbient.value.g += Rr.skyAmb.g * w; skyAmbient.value.b += Rr.skyAmb.b * w;
      groundBounce.value.r += Rr.bounce.r * w; groundBounce.value.g += Rr.bounce.g * w; groundBounce.value.b += Rr.bounce.b * w;
    }
    st.cum *= CLOUD_K; st.oro *= CLOUD_K; st.wisp *= CLOUD_K; st.blob *= CLOUD_K; st.spin *= CLOUD_K; st.cirrus *= CIRRUS_K; st.layerAmt = 0;
    windV.value.set(wx, wz);
    const wl = Math.hypot(wx, wz) || 1;
    tmpV.set(wx / wl, 0.14, wz / wl).normalize();
    cloudU.spinA.value.set(tmpV.x, tmpV.y, tmpV.z, st.spin);
    const Rb = resolve(best);
    domeMat.uniforms.lutA.value = Rb.tex;
    if (second >= 0) {
      domeMat.uniforms.lutB.value = resolve(second).tex;
      domeMat.uniforms.lutMix.value = W4[second] / (W4[best] + W4[second]);
    } else {
      domeMat.uniforms.lutB.value = Rb.tex;
      domeMat.uniforms.lutMix.value = 0;
    }
    skyZenith.value.copy(zenith);
    ambColor.value.copy(ambientRaw);
    cloudAmb.value.copy(ambientRaw).multiplyScalar(st.cloudAmbK);
    const thr = cumThreshold(st.cum);
    cloudU.cumP.value.set(thr, st.base, st.thick, st.thickVar);
    cloudU.cumQ.value.set(st.peak, st.sigma, st.detail, 0);
    cloudU.oroP.value.set(st.oro, 0, 0, 0);
    cloudU.lowP.value.set(st.wisp, st.blob, st.bandLo, st.bandHi);
    cloudU.layerP.value.set(st.layerTop || 1120, st.layerSoft, st.layerAmt > 0.001 ? st.layerSigma * st.layerAmt : 0, st.layerCover);
    const crestTop = st.spin > 0.001 && crestList.length ? Math.max(...crestList.map((c) => c.y)) + 380 : 0;
    cloudU.highTop.value = Math.max(3500, st.base + st.thick + st.thickVar + 120, crestTop);
    shadowMat.uniforms.shadowLo.value = Math.min(2450, st.base - 60);
    const lowTop = Math.max(st.layerAmt > 0.001 ? st.layerTop + st.layerSoft * 3 : 0, st.wisp + st.blob > 0.001 ? Math.max(st.bandHi + 40, 2050) : 0);
    traceMat.uniforms.lowTop.value = lowTop;
    traceMat.uniforms.lowMax.value = st.layerAmt > 0.001 ? 22000 : tiers[quality].lowMax || 2500;
    domeMat.uniforms.flatP.value.set(st.base + 300, thr + 0.02, 0, 0);
    envDirty = true;
    envTimer = 0;
    shadowAge = 99;
  }

  function applyFrame(dt, camY) {
    const s = env && env.season;
    tintC.setRGB(1, 1, 1);
    if (s && s.sunTint && s.sunTint.value) tintC.copy(s.sunTint.value);
    envSunColor.value.copy(sunColor).multiply(tintC).multiplyScalar(sunLum);
    let kRaw = 0;
    if (st.layerAmt > 0.001 && camY !== null && F) {
      const top = st.layerTop;
      if (camY < top + 60) {
        const d = cpuDensity(camW.x, camY, camW.z).layer;
        const d2 = cpuDensity(camW.x, camY + 25, camW.z).layer;
        kRaw = Math.min(1, (d * 0.7 + d2 * 0.3) / Math.max(1e-5, st.layerSigma * st.layerCover * 0.5));
      }
    }
    inLayer += (kRaw - inLayer) * Math.min(1, dt > 0 ? dt * 2.5 : 1);
    const k = inLayer;
    skyFog.value.copy(fogBase).lerp(tmpC.copy(insideColor).multiplyScalar(lum3(fogBase.r, fogBase.g, fogBase.b) * 0.92), k);
    fogColor.value.copy(skyFog.value).multiplyScalar(FOG_PUBLISH + (1 - FOG_PUBLISH) * k);
    skyHorizonU.value.copy(fogBase);
    const baseFog = st.fog * (camY === null ? 1 : 1 + (st.fogHigh - 1) * smooth(1300, 1900, camY));
    fogDensity.value = baseFog + (0.0016 - baseFog) * k;
    traceMat.uniforms.layerNear.value = k * 900;
    compMat.uniforms.cloudFade.value = 1 - k * 0.92;
    fogHeight.value = st.fogH + (st.layerTop - st.fogH) * k;
    const tr = tiers[quality];
    domeMat.uniforms.cirrus.value = st.cirrus * tr.cirrus;
    domeMat.uniforms.flatAmt.value = tr.flat * Math.min(1, st.cum * 3.2);
    domeMat.uniforms.veil.value = Math.min(0.95, k * 0.95);
    domeMat.uniforms.veilColor.value.copy(skyFog.value);
    for (const m of mistMats) m.uniforms.opacity.value = m.userData.baseOpacity * st.mist * (1 - k);
    if (sheet) {
      sheet.visible = fieldsBuilt && st.layerAmt > 0.001 && !tr.clouds;
      sheet.material.uniforms.opacity.value = st.layerAmt * 0.92;
      sheet.material.uniforms.height.value = st.layerTop - 6;
    }
    cloudShadowAmt.value = tr.shadow && fieldsBuilt ? st.shadow : 0;
    if (lights.sun && lights.sunBase) lights.sun.color.copy(lights.sunBase).multiply(tmpC.copy(sunColor).multiply(tintC).multiply(lights.sunRef));
    if (lights.hemi && lights.hemiSky) {
      lights.hemi.color.copy(lights.hemiSky).multiply(tmpC.copy(skyAmbient.value).multiply(lights.ambRef));
      lights.hemi.groundColor.copy(lights.hemiGround).multiply(tmpC.copy(groundBounce.value).multiply(lights.bounceRef));
    }
  }

  readWeights();
  applyWeights();
  applyFrame(0, null);
  rebuildEnvMap();
  envDirty = false;
  let warm = 1;
  const warmNext = () => {
    if (warm >= 4) return;
    try { resolve(warm); } catch (e) { }
    warm++;
    setTimeout(warmNext, 60);
  };
  setTimeout(warmNext, 1500);

  function setQuality(q) {
    quality = Math.max(0, Math.min(2, q | 0));
    const tr = tiers[quality];
    traceMat.uniforms.steps.value = tr.steps;
    traceMat.uniforms.lightSteps.value = tr.light;
    traceMat.uniforms.lodDist.value = tr.lodDist;
    mistGroup.children.forEach((m, i) => { m.visible = i < tr.mist; });
    traceMat.uniforms.lowMax.value = st.layerAmt > 0.001 ? 22000 : tr.lowMax || 2500;
    historyValid = false;
    shadowAge = 99;
  }
  setQuality(1);

  function updateInCloud(dt, camera) {
    if (!camera || !F || !n3s) { inCloud += (0 - inCloud) * Math.min(1, dt * 4); return; }
    const d = cpuDensity(camW.x, camW.y, camW.z);
    const sig = d.high * 0.045 * cloudU.cumQ.value.y + d.wisp * 0.03;
    const raw = 1 - Math.exp(-sig * 38);
    const rate = raw > inCloud ? 7 : 3.2;
    inCloud += (raw - inCloud) * Math.min(1, (dt || 0) * rate);
    if (inCloud > 0.12) wet = Math.min(1, wet + (dt || 0) * 1.6 * inCloud);
    else wet = Math.max(0, wet - (dt || 0) * 0.33);
    lensU.skyWet.value = wet;
    lensU.skyLensTime.value += dt || 0;
    if (camera && camera.aspect) lensU.skyAspect.value = camera.aspect;
    if (wet > 0.003 && !lensU.skyDrops.value) lensU.skyDrops.value = buildDrops();
    const a = Math.min(0.8, inCloud * 0.78);
    veilMat.uniforms.amount.value = a;
    veilMat.uniforms.wet.value = wet;
    const vc = veilMat.uniforms.veilColor.value;
    vc.copy(envSunColor.value).multiplyScalar(compMat.uniforms.sunI.value * 0.24).add(tmpC.copy(cloudAmb.value).multiplyScalar(0.85));
    veil.visible = a > 0.003 || wet > 0.01;
  }

  function update(dt, ctx) {
    time.value += dt || 0;
    const camera = ctx && ctx.camera;
    const terrain = ctx && ctx.terrain;
    if (!fieldsBuilt && terrain && terrain.meta && terrain.chunks && typeof terrain.heightCoarse === 'function') buildFields(terrain);
    mistGroup.visible = fieldsBuilt;
    readWeights();
    let changed = false;
    for (let i = 0; i < 4; i++) if (Math.abs(W4[i] - lastW[i]) > 1e-4) changed = true;
    if (changed) { for (let i = 0; i < 4; i++) lastW[i] = W4[i]; applyWeights(); }
    let camY = null;
    if (camera) { camera.getWorldPosition(camW); camY = camW.y; }
    applyFrame(dt || 0, camY);
    if (envDirty) {
      envTimer += ctx && ctx.realDt ? ctx.realDt : 1 / 60;
      if (envTimer > 0.6) { rebuildEnvMap(); envDirty = false; }
    }
    if (camera && mistFloorAt) {
      const fl = mistFloorAt(camW.x, camW.z);
      for (const m of mistMats) m.uniforms.lift.value = camW.y - fl - m.userData.offset;
    }
    const tr = tiers[quality];
    if (fieldsBuilt && tr.clouds && !noise3Tex.value) buildNoise3D();
    updateInCloud(ctx && ctx.realDt !== undefined ? ctx.realDt : dt, camera);
    if (!camera || !fieldsBuilt || !tr.clouds || !noise3Tex.value) { comp.visible = false; cloudShadowU.value = whiteTex; return; }
    const prev = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    renderer.autoClear = true;
    if (tr.shadow) {
      shadowAge += dt || 0;
      if (shadowAge > (tr.shadowEvery || 0.5)) {
        renderer.setRenderTarget(shadowRT);
        renderer.render(shadowScene, quadCam);
        shadowAge = 0;
      }
      cloudShadowU.value = shadowRT.texture;
    } else cloudShadowU.value = whiteTex;
    renderer.getDrawingBufferSize(size);
    const ow = Math.max(2, Math.ceil(size.x / tr.outDiv)), oh = Math.max(2, Math.ceil(size.y / tr.outDiv));
    const tw = Math.ceil(ow / 2), th = Math.ceil(oh / 2);
    if (histRTs[0].width !== ow || histRTs[0].height !== oh) { histRTs[0].setSize(ow, oh); histRTs[1].setSize(ow, oh); historyValid = false; }
    if (traceRT.width !== tw || traceRT.height !== th) traceRT.setSize(tw, th);
    outSize.set(ow, oh);
    traceSize.set(tw, th);
    camera.updateMatrixWorld();
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    invViewProj.copy(viewProj).invert();
    camPos.copy(camW);
    if (camPos.distanceTo(prevCam) > 250) historyValid = false;
    frameNo = (frameNo + 1) % 64;
    const ph = frameNo & 3;
    jit.set([0, 1, 1, 0][ph], [0, 1, 0, 1][ph]);
    traceMat.uniforms.frame.value = frameNo;
    renderer.setRenderTarget(traceRT);
    renderer.render(traceScene, quadCam);
    const write = histRTs[histCur], read = histRTs[1 - histCur];
    resolveMat.uniforms.histTex.value = read.texture;
    resolveMat.uniforms.histOK.value = historyValid ? 1 : 0;
    renderer.setRenderTarget(write);
    renderer.render(resolveScene, quadCam);
    renderer.setRenderTarget(prev);
    renderer.autoClear = prevAuto;
    compMat.uniforms.cloudTex.value = write.texture;
    prevViewProj.copy(viewProj);
    prevCam.copy(camPos);
    histCur = 1 - histCur;
    historyValid = true;
    comp.visible = true;
  }

  function setSeason(name) {
    const i = typeof name === 'number' ? name : SEASON_ORDER.indexOf(name);
    if (i < 0 || i > 3) return;
    internalW = [0, 0, 0, 0];
    internalW[i] = 1;
  }

  function bindLights(sun, hemi) {
    const R = resolve(0);
    if (sun) { lights.sun = sun; lights.sunBase = sun.color.clone(); lights.sunRef = new THREE.Color(1 / R.sun.r, 1 / R.sun.g, 1 / R.sun.b); }
    if (hemi) {
      lights.hemi = hemi;
      lights.hemiSky = hemi.color.clone();
      lights.hemiGround = hemi.groundColor.clone();
      lights.ambRef = new THREE.Color(1 / R.skyAmb.r, 1 / R.skyAmb.g, 1 / R.skyAmb.b);
      lights.bounceRef = new THREE.Color(1 / R.bounce.r, 1 / R.bounce.g, 1 / R.bounce.b);
    }
  }

  function setSunScale(k) {
    sunLum = Math.max(0.2, Math.min(6, +k || 1));
    sunK.value = 1 / sunLum;
    compMat.uniforms.sunI.value = cloudSunI / sunLum;
  }

  function cloudAt(x, y, z) {
    const d = cpuDensity(x, y, z);
    return Math.min(1, Math.max(d.high, d.wisp, d.layer > 0 ? Math.min(1, d.layer / 0.011) : 0));
  }

  function dispose() {
    scene.remove(dome, comp, veil, mistGroup);
    if (sheet) { scene.remove(sheet); sheet.geometry.dispose(); sheet.material.dispose(); }
    for (const m of mistGroup.children) { m.geometry.dispose(); m.material.dispose(); }
    dome.geometry.dispose(); domeMat.dispose(); envMat.dispose(); compMat.dispose(); traceMat.dispose(); resolveMat.dispose(); shadowMat.dispose(); veilMat.dispose();
    traceRT.dispose(); histRTs[0].dispose(); histRTs[1].dispose(); shadowRT.dispose();
    noise2.dispose();
    if (noise3Tex.value) noise3Tex.value.dispose();
    if (fieldsTex.value) fieldsTex.value.dispose();
    if (fields2Tex.value) fields2Tex.value.dispose();
    for (const r of resolved) if (r) r.tex.dispose();
    if (envMap && ownEnv && scene.environment === envMap) scene.environment = null;
    if (envRT) envRT.dispose();
    if (pmrem) pmrem.dispose();
    tri.dispose();
  }

  return {
    update,
    setQuality,
    setSeason,
    bindLights,
    setSunScale,
    get sunScale() { return sunLum; },
    cloudAt,
    dispose,
    dome,
    clouds: comp,
    mist: mistGroup,
    veil,
    get extra() { return [veil, sheet].filter(Boolean); },
    colors: { horizon, zenith, ambient: ambientRaw, sun: sunColor },
    get lut() { return domeMat.uniforms.lutA.value; },
    get envMap() { return envMap; },
    get cloudShadow() { return cloudShadowU.value; },
    get inCloud() { return inCloud; },
    get wet() { return wet; },
    get inFog() { return inLayer; },
    get crests() { return crestList.slice(); },
    lens: { uniforms: lensU, glsl: LENS_GLSL },
    get season() { let b = 0; for (let i = 1; i < 4; i++) if (W4[i] > W4[b]) b = i; return SEASON_ORDER[b]; },
    tiers,
    presets: PRESETS,
    get quality() { return quality; }
  };
}
