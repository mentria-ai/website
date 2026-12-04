import { orderQuad, validQuad } from './geometry.js';

export const DETECT_SIZE = 384;
const G5 = [0.1102, 0.2369, 0.3058, 0.2369, 0.1102];
const KC = 1.5;
const OFF = 2;
const ALIGN = 0.96;
const MAX_PEAKS = 100;
const MAX_LINES = 40;
const MIN_AREA = 0.05;
const ACCEPT = 0.5;
const DARK = [1, 0.92, 0.85, 0.8, 0.72];
const RIDGE = 14;
const COS = new Float32Array(180), SIN = new Float32Array(180);
for (let b = 0; b < 180; b++) { COS[b] = Math.cos(b * Math.PI / 180); SIN[b] = Math.sin(b * Math.PI / 180); }

function channels(rgba, w, h) {
  const n = w * h, Y = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = rgba[j], g = rgba[j + 1], b = rgba[j + 2];
    Y[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    A[i] = r - b;
    B[i] = g - 0.5 * (r + b);
  }
  return { Y, A, B };
}

function blur(src, w, h) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  const k0 = G5[0], k1 = G5[1], k2 = G5[2];
  const cx = (x) => (x < 0 ? 0 : x >= w ? w - 1 : x), cy = (y) => (y < 0 ? 0 : y >= h ? h - 1 : y);
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < w; x++) {
      const i = r + x;
      tmp[i] = x >= 2 && x < w - 2
        ? k0 * (src[i - 2] + src[i + 2]) + k1 * (src[i - 1] + src[i + 1]) + k2 * src[i]
        : k0 * (src[r + cx(x - 2)] + src[r + cx(x + 2)]) + k1 * (src[r + cx(x - 1)] + src[r + cx(x + 1)]) + k2 * src[i];
    }
  }
  const w2 = 2 * w;
  for (let y = 0; y < h; y++) {
    const r = y * w, inner = y >= 2 && y < h - 2;
    const a = cy(y - 2) * w, b = cy(y - 1) * w, c = cy(y + 1) * w, d = cy(y + 2) * w;
    for (let x = 0; x < w; x++) {
      const i = r + x;
      out[i] = inner
        ? k0 * (tmp[i - w2] + tmp[i + w2]) + k1 * (tmp[i - w] + tmp[i + w]) + k2 * tmp[i]
        : k0 * (tmp[a + x] + tmp[d + x]) + k1 * (tmp[b + x] + tmp[c + x]) + k2 * tmp[i];
    }
  }
  return out;
}

function gradients(Y, A, B, w, h) {
  const n = w * h, gx = new Float32Array(n), gy = new Float32Array(n), mag = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, a = i - w - 1, b = i - w + 1, c = i + w - 1, d = i + w + 1;
      let sx = (Y[b] + 2 * Y[i + 1] + Y[d] - Y[a] - 2 * Y[i - 1] - Y[c]) / 4;
      let sy = (Y[c] + 2 * Y[i + w] + Y[d] - Y[a] - 2 * Y[i - w] - Y[b]) / 4;
      let m = sx * sx + sy * sy;
      const ax = KC * (A[b] + 2 * A[i + 1] + A[d] - A[a] - 2 * A[i - 1] - A[c]) / 4;
      const ay = KC * (A[c] + 2 * A[i + w] + A[d] - A[a] - 2 * A[i - w] - A[b]) / 4;
      const ma = ax * ax + ay * ay;
      if (ma > m) { sx = ax; sy = ay; m = ma; }
      const bx = KC * (B[b] + 2 * B[i + 1] + B[d] - B[a] - 2 * B[i - 1] - B[c]) / 4;
      const by = KC * (B[c] + 2 * B[i + w] + B[d] - B[a] - 2 * B[i - w] - B[b]) / 4;
      const mb = bx * bx + by * by;
      if (mb > m) { sx = bx; sy = by; m = mb; }
      gx[i] = sx; gy[i] = sy; mag[i] = Math.sqrt(m);
    }
  }
  return { gx, gy, mag };
}

function middle(mag) {
  const bins = new Uint32Array(200);
  for (let i = 0; i < mag.length; i++) { const b = (mag[i] * 10) | 0; bins[b < 199 ? b : 199]++; }
  let acc = 0;
  for (let b = 0; b < 200; b++) { acc += bins[b]; if (acc * 2 >= mag.length) return (b + 0.5) / 10; }
  return 20;
}

function thin(gx, gy, mag, w, h, edge) {
  const out = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, m = mag[i];
      if (m < edge) continue;
      const ax = gx[i] < 0 ? -gx[i] : gx[i], ay = gy[i] < 0 ? -gy[i] : gy[i];
      let a, b;
      if (ay <= 0.4142 * ax) { a = mag[i - 1]; b = mag[i + 1]; }
      else if (ax <= 0.4142 * ay) { a = mag[i - w]; b = mag[i + w]; }
      else if (gx[i] * gy[i] > 0) { a = mag[i - w - 1]; b = mag[i + w + 1]; }
      else { a = mag[i - w + 1]; b = mag[i + w - 1]; }
      if (m >= a && m >= b) out[i] = m;
    }
  }
  return out;
}

function at(S, w, h, x, y) {
  let xi = Math.round(x), yi = Math.round(y);
  if (xi < 0) xi = 0; else if (xi >= w) xi = w - 1;
  if (yi < 0) yi = 0; else if (yi >= h) yi = h - 1;
  return S[yi * w + xi];
}

function features(rgba, w, h) {
  const raw = channels(rgba, w, h);
  const Y = blur(raw.Y, w, h), A = blur(blur(raw.A, w, h), w, h), B = blur(blur(raw.B, w, h), w, h);
  const g = gradients(Y, A, B, w, h);
  const noise = middle(g.mag);
  const edge = Math.min(3, Math.max(1.2, 1.1 * noise)), step = Math.min(7, Math.max(3, 2.8 * noise));
  const f = { gx: g.gx, gy: g.gy, mag: g.mag, S: [Y, A, B], Y, edge, step, rawY: raw.Y };
  const t = thin(g.gx, g.gy, g.mag, w, h, edge);
  classify(t, f, w, h);
  return { f, t };
}

function classify(t, f, w, h) {
  const { gx, gy, mag, S, step, edge } = f, n = w * h;
  const bits = new Uint8Array(n), pm = new Float32Array(n), st = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const m = t[i];
    if (!m) continue;
    const x = i % w, y = (i - x) / w, ux = gx[i] / m, uy = gy[i] / m;
    let b = 0, best = 0, far = 0;
    for (let ch = 0; ch < 3; ch++) {
      const P = S[ch], kk = ch ? KC : 1;
      let d3 = kk * (at(P, w, h, x + 3 * ux, y + 3 * uy) - at(P, w, h, x - 3 * ux, y - 3 * uy));
      if (d3 < 0) d3 = -d3;
      if (d3 > far) far = d3;
      const sd = kk * (at(P, w, h, x + OFF * ux, y + OFF * uy) - at(P, w, h, x - OFF * ux, y - OFF * uy));
      if (sd < step && sd > -step) continue;
      const sf = kk * (at(P, w, h, x + 2 * OFF * ux, y + 2 * OFF * uy) - at(P, w, h, x - 2 * OFF * ux, y - 2 * OFF * uy));
      if (sd > 0 ? sf >= 0.5 * sd : sf <= 0.5 * sd) {
        b |= 1 << (2 * ch + (sd > 0 ? 0 : 1));
        const a = sd < 0 ? -sd : sd;
        if (a > best) best = a;
      }
    }
    bits[i] = b || (m >= 2 * edge ? 64 : 0);
    pm[i] = best;
    st[i] = far;
  }
  f.bits = bits;
  f.pm = pm;
  f.st = st;
}

function hough(t, f, w, h) {
  const { gx, gy, mag, step } = f, st = f.st;
  const diag = Math.ceil(Math.sqrt(w * w + h * h)), nr = 2 * diag + 1;
  const acc = new Float32Array(180 * nr);
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (!t[i] || st[i] < step) continue;
      const wt = st[i] >= 10 ? 1 : 0.6;
      let a = Math.round(Math.atan2(gy[i], gx[i]) * 57.29578);
      if (a < 0) a += 180;
      for (let d = -3; d <= 3; d++) {
        let b = a + d;
        if (b < 0) b += 180; else if (b >= 180) b -= 180;
        acc[b * nr + Math.round(x * COS[b] + y * SIN[b]) + diag] += wt;
      }
    }
  }
  return { acc, nr, diag };
}

function peaks(acc, nr, diag, minVotes) {
  const cand = [];
  for (let b = 0; b < 180; b++) {
    const row = b * nr;
    for (let r = 0; r < nr; r++) {
      const v = acc[row + r];
      if (v < minVotes) continue;
      let ok = true;
      for (let db = -2; db <= 2 && ok; db++) {
        const bb = b + db;
        if (bb < 0 || bb >= 180) continue;
        for (let dr = -3; dr <= 3; dr++) {
          const rr = r + dr;
          if ((!db && !dr) || rr < 0 || rr >= nr) continue;
          const u = acc[bb * nr + rr];
          if (u > v || (u === v && (db < 0 || (!db && dr < 0)))) { ok = false; break; }
        }
      }
      if (ok) cand.push([v, b, r - diag]);
    }
  }
  cand.sort((p, q) => q[0] - p[0]);
  const lines = [];
  for (const [v, b, rho] of cand) {
    if (lines.length >= MAX_PEAKS) break;
    let dup = false;
    for (const l of lines) {
      let dt = Math.abs(l.b - b), rr = rho;
      if (dt > 90) { dt = 180 - dt; rr = -rho; }
      if (dt <= 3 && Math.abs(l.rho - rr) <= 4) { dup = true; break; }
    }
    if (!dup) lines.push({ b, rho, v, c: COS[b], s: SIN[b] });
  }
  return lines;
}

function profile(l, t, f, w, h) {
  const { gx, gy, bits } = f, pms = f.pm;
  const c = l.c, s = l.s, dx = -s, dy = c, px = l.rho * c, py = l.rho * s;
  let t0 = -1e9, t1 = 1e9;
  const clip = (p, d, lo, hi) => {
    if (Math.abs(d) < 1e-9) return p >= lo && p <= hi;
    let a = (lo - p) / d, b = (hi - p) / d;
    if (a > b) { const z = a; a = b; b = z; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    return true;
  };
  if (!clip(px, dx, 1, w - 2) || !clip(py, dy, 1, h - 2) || t1 - t0 < 12) return null;
  const L = Math.floor(t1 - t0) + 1;
  const H = [0, 1, 2, 3, 4, 5].map(() => new Int32Array(L + 1)), V = [0, 1, 2, 3, 4, 5].map(() => new Int32Array(L + 1)), U = new Int32Array(L + 1), G = new Int32Array(L + 1);
  const M = new Float32Array(L + 1), MW = new Float32Array(L + 1), VG = new Int32Array(L + 1);
  let pm = 0;
  const probe = (ex, ey) => {
    const xi = Math.round(ex), yi = Math.round(ey);
    if (xi < 0 || yi < 0 || xi >= w || yi >= h) return 0;
    const i = yi * w + xi, m = t[i];
    if (!m) return 0;
    const gg = gx[i] * c + gy[i] * s;
    if ((gg < 0 ? -gg : gg) < ALIGN * m) return 0;
    let b = bits[i];
    if (b & 63) {
      if (gg < 0) b = (b & 64) | ((b & 21) << 1) | ((b & 42) >> 1);
      if (pms[i] > pm) pm = pms[i];
    }
    return b;
  };
  let on = 0, gap = 0, seg = 0;
  for (let k = 0; k < L; k++) {
    const tt = t0 + k, x = px + tt * dx, y = py + tt * dy;
    let got = 0;
    pm = 0;
    for (let o = -2; o <= 2; o++) got |= probe(x + o * c, y + o * s);
    const g = got & 63 ? 1 : 0, u = !g && got & 64 ? 1 : 0, inner = pm;
    let wide = got;
    for (let o = 3; o <= 4; o++) wide |= probe(x + o * c, y + o * s) | probe(x - o * c, y - o * s);
    M[k + 1] = M[k] + inner;
    MW[k + 1] = MW[k] + pm;
    VG[k + 1] = VG[k] + (wide & 63 ? 1 : 0);
    for (let z = 0; z < 6; z++) {
      H[z][k + 1] = H[z][k] + ((got >> z) & 1);
      V[z][k + 1] = V[z][k] + ((wide >> z) & 1);
    }
    U[k + 1] = U[k] + u;
    G[k + 1] = G[k] + g;
    if (g || u) { on += g ? 1 : 0.5; gap = 0; if (on > seg) seg = on; }
    else if (++gap > 3) on = 0;
  }
  return { c, s, rho: l.rho, px, py, dx, dy, t0, L, H, U, G, V, M, MW, VG, seg };
}

function findLines(t, f, w, h) {
  const { acc, nr, diag } = hough(t, f, w, h);
  const all = [];
  for (const l of peaks(acc, nr, diag, Math.max(8, 0.05 * Math.min(w, h)))) {
    const p = profile(l, t, f, w, h);
    if (p && p.seg >= 0.06 * Math.min(w, h)) all.push(p);
  }
  return all.sort((a, b) => b.seg - a.seg).slice(0, MAX_LINES);
}

function cover(I, U, s, e) {
  const n = e - s;
  let sum = 0, min = 1;
  for (let k = 0; k < 4; k++) {
    const a = s + Math.round(n * k / 4), b = s + Math.round(n * (k + 1) / 4);
    const d = b > a ? (I[b] - I[a] + 0.5 * (U[b] - U[a])) / (b - a) : 0;
    sum += d;
    if (d < min) min = d;
  }
  const mean = sum / 4, g = 0.3 + 1.4 * min;
  return mean * (g < 1 ? g : 1);
}

function spill(l, W, a, b, strength) {
  let s = Math.ceil(a), e = Math.floor(b);
  if (s < 0) s = 0;
  if (e > l.L) e = l.L;
  if (e - s < 4) return 0;
  const n = l.VG[e] - l.VG[s];
  if (!n) return 0;
  const ratio = (l.MW[e] - l.MW[s]) / n / (strength || 1);
  return (W[e] - W[s]) / (e - s) * (ratio >= 0.6 ? 1 : ratio <= 0.3 ? 0 : (ratio - 0.3) / 0.3);
}

function runOn(over, cov) {
  const r = over / (cov + 0.05) - 0.3;
  return r <= 0 ? 1 : r >= 0.6 ? 0.3 : 1 - 0.7 * r / 0.6;
}

function sideScore(l, ta, tb, inPlus) {
  const a = ta < tb ? ta : tb, b = ta < tb ? tb : ta, len = b - a;
  const m = len * 0.06 > 2 ? len * 0.06 : 2;
  const s = Math.max(0, Math.ceil(a + m)), e = Math.min(l.L, Math.floor(b - m));
  if (e - s < 8) return null;
  let best = -1, z0 = 0;
  for (let z = 0; z < 6; z++) {
    const v = cover(l.H[z], l.U, s, e);
    if (v > best) { best = v; z0 = z; }
  }
  const kind = z0 > 1 ? 2 : (z0 === 0) === inPlus ? 0 : 1;
  const ext = len * 0.35 < 6 ? 6 : len * 0.35 > 30 ? 30 : len * 0.35;
  const W = l.V[z0], own = (W[e] - W[s]) / (e - s), hits = l.G[e] - l.G[s];
  const strength = hits ? (l.M[e] - l.M[s]) / hits : 0;
  const run = Math.min(runOn(spill(l, W, a - ext, a - 3, strength), own), runOn(spill(l, W, b + 3, b + ext, strength), own));
  return { best, kind, run };
}

function quick(l, ta, tb) {
  let a = ta < tb ? ta : tb, b = ta < tb ? tb : ta;
  const m = (b - a) * 0.06;
  a = Math.ceil(a + m); b = Math.floor(b - m);
  if (a < 0) a = 0;
  if (b > l.L) b = l.L;
  return b - a >= 8 ? (l.G[b] - l.G[a] + 0.5 * (l.U[b] - l.U[a])) / (b - a) : 0;
}

function reach(l, t0, dir) {
  let gap = 0, last = t0;
  for (let k = t0 + 3 * dir; k >= 0 && k < l.L; k += dir) {
    const i = Math.floor(k);
    if (l.G[i + 1] - l.G[i] || l.U[i + 1] - l.U[i]) { last = k; gap = 0; }
    else if (++gap > Math.max(6, 0.1 * Math.abs(last - t0))) break;
  }
  return last;
}

function beyond(l, t0, dir) {
  let a = dir > 0 ? t0 + 3 : t0 - 24, b = dir > 0 ? t0 + 24 : t0 - 3;
  a = Math.max(0, Math.ceil(a));
  b = Math.min(l.L, Math.floor(b));
  return b - a >= 6 ? (l.VG[b] - l.VG[a]) / (b - a) : 0;
}

function heading(l, t0) {
  const fwd = quick(l, t0 + 3, t0 + 24), back = quick(l, t0 - 24, t0 - 3);
  if (fwd >= 0.4 && back < 0.2) return 1;
  if (back >= 0.4 && fwd < 0.2) return -1;
  return 0;
}

function bandStep(f, w, h, P0, P1, cx, cy) {
  const dx = P1[0] - P0[0], dy = P1[1] - P0[1], len = Math.sqrt(dx * dx + dy * dy);
  if (len < 8) return 0;
  let nx = -dy / len, ny = dx / len;
  if (nx * (cx - P0[0]) + ny * (cy - P0[1]) > 0) { nx = -nx; ny = -ny; }
  let best = 0;
  for (let ch = 0; ch < 3; ch++) {
    const P = f.S[ch], kk = ch ? KC : 1, vals = [];
    let sum = 0;
    for (let u = 0.1; u <= 0.9; u += 1 / len) {
      const x = P0[0] + dx * u, y = P0[1] + dy * u;
      const v = kk * (at(P, w, h, x - 3 * nx, y - 3 * ny) - at(P, w, h, x + 3 * nx, y + 3 * ny));
      vals.push(v);
      sum += v;
    }
    const mean = sum / vals.length;
    if (Math.abs(mean) < 2.5) continue;
    let agree = 0;
    for (const v of vals) if (mean > 0 ? v >= 1.5 : v <= -1.5) agree++;
    const c = agree / vals.length;
    if (c > best) best = c;
  }
  return best;
}

function completions(lines, X, T, par, f, w, h, out) {
  const K = lines.length, minArea = MIN_AREA * w * h, minLen = 0.12 * Math.min(w, h);
  for (let i = 0; i < K; i++) {
    for (let j = i + 1; j < K; j++) {
      if (!par[i * K + j]) continue;
      for (let k = 0; k < K; k++) {
        if (k === i || k === j || !X[i * K + k] || !X[j * K + k]) continue;
        if (quick(lines[k], T[k * K + i], T[k * K + j]) < 0.5) continue;
        const Li = lines[i], Lj = lines[j], Lk = lines[k];
        const tA = T[i * K + k], tB = T[j * K + k], di = heading(Li, tA), dj = heading(Lj, tB);
        if (!di || !dj) continue;
        const A = X[i * K + k], B = X[j * K + k];
        const side = (l, t) => Lk.c * (l.px + (l.t0 + t) * l.dx) + Lk.s * (l.py + (l.t0 + t) * l.dy) - Lk.rho;
        if ((side(Li, tA + 10 * di) > 0) !== (side(Lj, tB + 10 * dj) > 0)) continue;
        const tD = reach(Li, tA, di), tC = reach(Lj, tB, dj);
        const la = Math.abs(tD - tA), lb = Math.abs(tC - tB);
        if (beyond(Li, tD, di) >= 0.25 || beyond(Lj, tC, dj) >= 0.25) continue;
        if (Math.min(la, lb) < minLen || Math.max(la, lb) > 1.5 * Math.min(la, lb)) continue;
        const D = [Li.px + (Li.t0 + tD) * Li.dx, Li.py + (Li.t0 + tD) * Li.dy], C = [Lj.px + (Lj.t0 + tC) * Lj.dx, Lj.py + (Lj.t0 + tC) * Lj.dy];
        if ([C, D].some((P) => P[0] < 3 || P[1] < 3 || P[0] > w - 4 || P[1] > h - 4)) continue;
        const ab = Math.hypot(B[0] - A[0], B[1] - A[1]), cd = Math.hypot(C[0] - D[0], C[1] - D[1]);
        if (cd < 0.6 * ab || cd > 1.6 * ab) continue;
        const quad = [A, B, C, D];
        let sign = 0, convex = true, twice = 0;
        for (let z = 0; z < 4; z++) {
          const P0 = quad[z], P1 = quad[(z + 1) % 4], P2 = quad[(z + 2) % 4];
          const sg = (P1[0] - P0[0]) * (P2[1] - P1[1]) - (P1[1] - P0[1]) * (P2[0] - P1[0]) > 0 ? 1 : -1;
          if (!sign) sign = sg; else if (sg !== sign) { convex = false; break; }
          twice += P0[0] * P1[1] - P1[0] * P0[1];
        }
        if (!convex || Math.abs(twice) / 2 < minArea) continue;
        const mx = (A[0] + B[0] + C[0] + D[0]) / 4, my = (A[1] + B[1] + C[1] + D[1]) / 4;
        const sk = sideScore(Lk, T[k * K + i], T[k * K + j], Lk.c * mx + Lk.s * my - Lk.rho > 0);
        const si = sideScore(Li, tA, tD, Li.c * mx + Li.s * my - Li.rho > 0);
        const sj = sideScore(Lj, tB, tC, Lj.c * mx + Lj.s * my - Lj.rho > 0);
        if (!sk || !si || !sj || sk.best < 0.5 || si.best < 0.5 || sj.best < 0.5) continue;
        const band = bandStep(f, w, h, D, C, mx, my);
        if (band < 0.7) continue;
        const nd = (sk.kind === 1) + (si.kind === 1) + (sj.kind === 1);
        const edge = Math.sqrt(Math.sqrt(sk.best * si.best * sj.best * Math.min(0.6, 0.7 * band))) * DARK[nd] * 0.9;
        const pen = sk.run * si.run * sj.run, score = edge * pen;
        if (score >= 0.25) out.push({ quad, edge, pen, score, done: true });
      }
    }
  }
}

function candidates(lines, w, h, f) {
  const K = lines.length, X = new Array(K * K).fill(null), T = new Float32Array(K * K), par = new Uint8Array(K * K);
  for (let i = 0; i < K; i++) {
    const A = lines[i];
    for (let k = i + 1; k < K; k++) {
      const B = lines[k], cd = Math.abs(A.c * B.c + A.s * B.s);
      if (cd >= 0.819) { par[i * K + k] = par[k * K + i] = 1; continue; }
      if (cd > 0.766) continue;
      const det = A.c * B.s - B.c * A.s;
      const x = (A.rho * B.s - B.rho * A.s) / det, y = (A.c * B.rho - B.c * A.rho) / det;
      if (x < -2 || y < -2 || x > w + 1 || y > h + 1) continue;
      X[i * K + k] = X[k * K + i] = [x, y];
      T[i * K + k] = (x - A.px) * A.dx + (y - A.py) * A.dy - A.t0;
      T[k * K + i] = (x - B.px) * B.dx + (y - B.py) * B.dy - B.t0;
    }
  }
  const minArea = MIN_AREA * w * h, out = [], S = [];
  for (let i = 0; i < K; i++) {
    for (let j = i + 1; j < K; j++) {
      if (!par[i * K + j]) continue;
      S.length = 0;
      for (let k = i + 1; k < K; k++) {
        if (k === j || !X[i * K + k] || !X[j * K + k]) continue;
        if (quick(lines[k], T[k * K + i], T[k * K + j]) >= 0.15) S.push(k);
      }
      for (let x = 0; x < S.length; x++) {
        const k = S[x];
        for (let y = x + 1; y < S.length; y++) {
          const l = S[y];
          if (!par[k * K + l]) continue;
          if (quick(lines[i], T[i * K + k], T[i * K + l]) < 0.15 || quick(lines[j], T[j * K + k], T[j * K + l]) < 0.15) continue;
          const A = X[i * K + k], B = X[k * K + j], C = X[j * K + l], D = X[l * K + i];
          const quad = [A, B, C, D];
          let sign = 0, convex = true, twice = 0;
          for (let z = 0; z < 4; z++) {
            const P0 = quad[z], P1 = quad[(z + 1) % 4], P2 = quad[(z + 2) % 4];
            const sg = (P1[0] - P0[0]) * (P2[1] - P1[1]) - (P1[1] - P0[1]) * (P2[0] - P1[0]) > 0 ? 1 : -1;
            if (!sign) sign = sg; else if (sg !== sign) { convex = false; break; }
            twice += P0[0] * P1[1] - P1[0] * P0[1];
          }
          if (!convex || Math.abs(twice) / 2 < minArea) continue;
          const mx = (A[0] + B[0] + C[0] + D[0]) / 4, my = (A[1] + B[1] + C[1] + D[1]) / 4;
          const ids = [k, j, l, i];
          const ends = [[T[k * K + i], T[k * K + j]], [T[j * K + k], T[j * K + l]], [T[l * K + j], T[l * K + i]], [T[i * K + l], T[i * K + k]]];
          let pe = 1, pen = 1, nd = 0, bad = false;
          for (let z = 0; z < 4; z++) {
            const L = lines[ids[z]];
            const sc = sideScore(L, ends[z][0], ends[z][1], L.c * mx + L.s * my - L.rho > 0);
            if (!sc || sc.best < 0.15) { bad = true; break; }
            pe *= sc.best;
            pen *= sc.run;
            if (sc.kind === 1) nd++;
          }
          if (bad) continue;
          const edge = Math.sqrt(Math.sqrt(pe)) * DARK[nd], score = edge * pen;
          if (score >= 0.25) out.push({ quad, edge, pen, score });
        }
      }
    }
  }
  if (f) completions(lines, X, T, par, f, w, h, out);
  return out;
}

function median(a) {
  if (!a.length) return 0;
  const s = a.slice().sort((x, y) => x - y);
  return s[s.length >> 1];
}

function quantile(a, p) {
  if (!a.length) return 0;
  const s = a.slice().sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

function inside(q, x, y) {
  let sign = 0;
  for (let z = 0; z < 4; z++) {
    const a = q[z], b = q[(z + 1) % 4];
    const sg = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) > 0 ? 1 : -1;
    if (!sign) sign = sg; else if (sg !== sign) return false;
  }
  return true;
}

function grid(q, n, lo, hi, keep) {
  const out = [];
  for (let u = 0; u < n; u++) {
    for (let v = 0; v < n; v++) {
      const a = lo + (hi - lo) * u / (n - 1), b = lo + (hi - lo) * v / (n - 1);
      const x = (1 - a) * (1 - b) * q[0][0] + a * (1 - b) * q[1][0] + a * b * q[2][0] + (1 - a) * b * q[3][0];
      const y = (1 - a) * (1 - b) * q[0][1] + a * (1 - b) * q[1][1] + a * b * q[2][1] + (1 - a) * b * q[3][1];
      if (!keep || keep(x, y)) out.push([x, y]);
    }
  }
  return out;
}

function photometric(q, Y, w, h) {
  const inY = grid(q, 7, 0.15, 0.85).map((p) => at(Y, w, h, p[0], p[1]));
  const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
  const ring = [];
  let lines = 0;
  for (let z = 0; z < 4; z++) {
    const P0 = q[z], P1 = q[(z + 1) % 4];
    const dx = P1[0] - P0[0], dy = P1[1] - P0[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
    let nx = -dy / len, ny = dx / len;
    if (nx * (cx - P0[0]) + ny * (cy - P0[1]) > 0) { nx = -nx; ny = -ny; }
    const nearD = [], farD = [];
    for (let k = 0; k < 9; k++) {
      const tt = 0.12 + 0.76 * k / 8, bx = P0[0] + dx * tt, by = P0[1] + dy * tt, ox = bx + 5 * nx, oy = by + 5 * ny;
      if (ox >= 0 && oy >= 0 && ox <= w - 1 && oy <= h - 1) ring.push(at(Y, w, h, ox, oy));
      const fx = bx + RIDGE * nx, fy = by + RIDGE * ny;
      if (fx < 0 || fy < 0 || fx > w - 1 || fy > h - 1) continue;
      const vin = at(Y, w, h, bx - 4 * nx, by - 4 * ny);
      nearD.push(Math.abs(at(Y, w, h, bx + 4 * nx, by + 4 * ny) - vin));
      farD.push(Math.abs(at(Y, w, h, fx, fy) - vin));
    }
    if (nearD.length >= 5) {
      const nd = median(nearD), fd = median(farD);
      if (nd > 25 && fd < 0.3 * nd) lines++;
    }
  }
  const db = (quantile(inY, 0.7) - median(ring)) / 30;
  return (db >= 0 ? 1 : db <= -1 ? 0.7 : 1 + 0.3 * db) * (lines ? 0.5 : 1);
}

function area(q) {
  let s = 0;
  for (let z = 0; z < 4; z++) s += q[z][0] * q[(z + 1) % 4][1] - q[(z + 1) % 4][0] * q[z][1];
  return Math.abs(s) / 2;
}

function outermost(best, seen, Y, w, h) {
  for (let round = 0; round < 3; round++) {
    let next = null;
    const a0 = area(best.quad);
    for (const c of seen) {
      if (c === best || c.final < 0.6 * best.final || area(c.quad) < 1.25 * a0) continue;
      if (!best.quad.every((p) => inside(c.quad, p[0], p[1]))) continue;
      const band = grid(c.quad, 11, 0.06, 0.94, (x, y) => !inside(best.quad, x, y)).map((p) => at(Y, w, h, p[0], p[1]));
      if (band.length < 8) continue;
      const core = grid(best.quad, 7, 0.15, 0.85).map((p) => at(Y, w, h, p[0], p[1]));
      if (median(band) >= median(core) - 4 && (!next || c.final > next.final)) next = c;
    }
    if (!next) break;
    best = next;
  }
  return best;
}

function refineSide(P0, P1, t, f, w, h) {
  const { gx, gy, mag } = f;
  const dx = P1[0] - P0[0], dy = P1[1] - P0[1], len = Math.sqrt(dx * dx + dy * dy);
  const ux = dx / len, uy = dy / len, nx = -uy, ny = ux, sx0 = Math.round(nx), sy0 = Math.round(ny);
  let sw = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, hits = 0, tried = 0;
  for (let k = Math.ceil(0.08 * len); k <= 0.92 * len; k++) {
    tried++;
    const bx = P0[0] + ux * k, by = P0[1] + uy * k;
    let best = 0, bi = -1, bxi = 0, byi = 0;
    for (let o = -3; o <= 3; o++) {
      const xi = Math.round(bx + o * nx), yi = Math.round(by + o * ny);
      if (xi < 1 || yi < 1 || xi >= w - 1 || yi >= h - 1) continue;
      const i = yi * w + xi, m = t[i];
      if (m > best) {
        const g = gx[i] * nx + gy[i] * ny;
        if ((g < 0 ? -g : g) >= ALIGN * m) { best = m; bi = i; bxi = xi; byi = yi; }
      }
    }
    if (bi < 0) continue;
    const a = mag[bi - sy0 * w - sx0], c = mag[bi + sy0 * w + sx0], den = a - 2 * best + c;
    let d = den < 0 ? 0.5 * (a - c) / den : 0;
    if (d > 0.5) d = 0.5; else if (d < -0.5) d = -0.5;
    const x = bxi + d * sx0, y = byi + d * sy0;
    sw += best; sx += best * x; sy += best * y; sxx += best * x * x; syy += best * y * y; sxy += best * x * y;
    hits++;
  }
  if (hits < 8 || hits < 0.4 * tried) return null;
  const mx = sx / sw, my = sy / sw;
  const cxx = sxx / sw - mx * mx, cyy = syy / sw - my * my, cxy = sxy / sw - mx * my;
  const ang = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  const ex = Math.cos(ang), ey = Math.sin(ang);
  return { c: -ey, s: ex, rho: -ey * mx + ex * my };
}

function meet(a, b) {
  const det = a.c * b.s - b.c * a.s;
  if (Math.abs(det) < 1e-6) return null;
  return [(a.rho * b.s - b.rho * a.s) / det, (a.c * b.rho - b.c * a.rho) / det];
}

function refine(q, t, f, w, h) {
  const ls = [];
  for (let z = 0; z < 4; z++) {
    const P0 = q[z], P1 = q[(z + 1) % 4];
    let l = refineSide(P0, P1, t, f, w, h);
    if (!l) {
      const dx = P1[0] - P0[0], dy = P1[1] - P0[1], len = Math.sqrt(dx * dx + dy * dy);
      l = { c: -dy / len, s: dx / len, rho: (-dy * P0[0] + dx * P0[1]) / len };
    }
    ls.push(l);
  }
  const out = [];
  for (let z = 0; z < 4; z++) {
    const p = meet(ls[(z + 3) % 4], ls[z]);
    if (!p || Math.hypot(p[0] - q[z][0], p[1] - q[z][1]) > 6) return q;
    out.push(p);
  }
  return out;
}

function laplacianVar(Y, w, h, q) {
  let x0 = 1, y0 = 1, x1 = w - 2, y1 = h - 2;
  if (q) {
    x0 = Math.max(1, Math.floor(Math.min(...q.map((p) => p[0]))));
    x1 = Math.min(w - 2, Math.ceil(Math.max(...q.map((p) => p[0]))));
    y0 = Math.max(1, Math.floor(Math.min(...q.map((p) => p[1]))));
    y1 = Math.min(h - 2, Math.ceil(Math.max(...q.map((p) => p[1]))));
  }
  let s = 0, s2 = 0, n = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * w + x;
      const v = 4 * Y[i] - Y[i - 1] - Y[i + 1] - Y[i - w] - Y[i + w];
      s += v; s2 += v * v; n++;
    }
  }
  return n ? s2 / n - (s / n) ** 2 : 0;
}

function near(a, b, tol) {
  for (let z = 0; z < 4; z++) if (Math.abs(a[z][0] - b[z][0]) > tol || Math.abs(a[z][1] - b[z][1]) > tol) return false;
  return true;
}

function choose(f, t, w, h) {
  const cands = candidates(findLines(t, f, w, h), w, h, f).sort((a, b) => b.score - a.score);
  let best = null;
  const seen = [];
  for (const c of cands) {
    if (seen.length >= 16) break;
    if (seen.some((s) => near(s.quad, c.quad, 3))) continue;
    seen.push(c);
    c.final = c.score * photometric(c.quad, f.Y, w, h);
    if (!best || c.final > best.final) best = c;
  }
  if (best && best.done) {
    const mid = (q) => [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4];
    const m0 = mid(best.quad);
    let alt = null;
    for (const c of seen) {
      if (c.done || c.final * 1.15 < best.final || (alt && alt.final >= c.final)) continue;
      const m1 = mid(c.quad);
      if (inside(c.quad, m0[0], m0[1]) && inside(best.quad, m1[0], m1[1])) alt = c;
    }
    if (alt) best = alt;
  }
  return best ? outermost(best, seen, f.Y, w, h) : null;
}

function taps(n, m) {
  const r = n / m, out = [];
  for (let o = 0; o < m; o++) {
    const a = o * r, b = a + r, list = [];
    for (let i = Math.floor(a); i < b && i < n; i++) {
      const wgt = Math.min(b, i + 1) - Math.max(a, i);
      if (wgt > 1e-6) list.push(i, wgt / r);
    }
    out.push(list);
  }
  return out;
}

function shrink(rgba, w, h, W, H) {
  const tx = taps(w, W), ty = taps(h, H), mid = new Float32Array(W * h * 3), out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < W; x++) {
      const l = tx[x];
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < l.length; k += 2) {
        const j = (y * w + l[k]) * 4, wt = l[k + 1];
        r += rgba[j] * wt; g += rgba[j + 1] * wt; b += rgba[j + 2] * wt;
      }
      const o = (y * W + x) * 3;
      mid[o] = r; mid[o + 1] = g; mid[o + 2] = b;
    }
  }
  for (let y = 0; y < H; y++) {
    const l = ty[y];
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < l.length; k += 2) {
        const j = (l[k] * W + x) * 3, wt = l[k + 1];
        r += mid[j] * wt; g += mid[j + 1] * wt; b += mid[j + 2] * wt;
      }
      const o = (y * W + x) * 4;
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255;
    }
  }
  return out;
}

export function detectQuad(rgba, w0, h0) {
  let w = w0, h = h0;
  if (Math.max(w, h) > DETECT_SIZE * 1.2) {
    const s = DETECT_SIZE / Math.max(w, h);
    w = Math.max(1, Math.round(w0 * s));
    h = Math.max(1, Math.round(h0 * s));
    rgba = shrink(rgba, w0, h0, w, h);
  }
  const { f, t } = features(rgba, w, h);
  const best = choose(f, t, w, h);
  let quad = null, conf = 0;
  if (best && best.final >= ACCEPT) {
    const r = orderQuad(refine(best.quad, t, f, w, h));
    if (validQuad(r, w, h, MIN_AREA)) { quad = r; conf = Math.min(1, best.final); }
  }
  const sharpness = laplacianVar(f.rawY, w, h, quad);
  if (!quad) return { quad: null, confidence: 0, sharpness, w: w0, h: h0 };
  return { quad: quad.map((p) => [(p[0] + 0.5) / w, (p[1] + 0.5) / h]), confidence: conf, sharpness, w: w0, h: h0 };
}
