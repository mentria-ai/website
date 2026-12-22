export const TIER_NAMES = ['Low', 'Medium', 'High'];

const LEVELS = [0.75, 0.875, 1];
const snapLevel = (v) => { let b = LEVELS[0]; for (const l of LEVELS) if (Math.abs(l - v) < Math.abs(b - v)) b = l; return b; };
const stepDown = (v) => { const c = snapLevel(v); return c < v - 0.01 ? c : LEVELS[Math.max(0, LEVELS.indexOf(c) - 1)]; };
const stepUp = (v) => { const c = snapLevel(v); return c > v + 0.01 ? c : LEVELS[Math.min(LEVELS.length - 1, LEVELS.indexOf(c) + 1)]; };
const RULES = [
  [/swiftshader|llvmpipe|softpipe|software|microsoft basic render/i, 'software', 0, 1],
  [/mali|adreno|powervr|sgx|videocore|immortalis|xclipse/i, 'mobile', 0, 1],
  [/apple m\d+ (pro|max|ultra)/i, 'apple-pro', 1, 0.875, 0.875],
  [/apple m\d+|apple gpu|apple a\d/i, 'apple', 1, 1],
  [/rtx ?[2-9]\d{3}|rtx ?a\d|geforce rtx|radeon rx ?[5-9]\d{3}|radeon pro w|arc\(tm\) a\d|arc a\d|arc\(tm\) b\d|arc b\d/i, 'discrete', 2, 1],
  [/gtx ?(9[5-9]0|10[5-8]0|16[5-6]0)|quadro (p|t|rtx)|radeon rx ?(4[6-9]0|5[5-7]0)|radeon pro [45]\d{2}/i, 'discrete-old', 1, 1],
  [/mx ?[1-5]\d{2}|geforce (gt|9\d0m|8\d0m)/i, 'low-discrete', 0, 1],
  [/radeon (7[6-9]|8[0-9])0m|radeon 890m|arc\(tm\) graphics|arc graphics|intel\(r\) arc/i, 'integrated-fast', 0, 1],
  [/iris\(r\) xe|iris xe|radeon 6[6-8]0m/i, 'integrated', 0, 1],
  [/intel|iris|uhd|hd graphics|radeon\(tm\) graphics|radeon graphics|radeon vega|vega \d|radeon \d{3}m/i, 'integrated-slow', 0, 1]
];

export function detectGpu(renderer) {
  let name = '', vendor = '';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    vendor = String(ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR) || '');
  } catch (_) {}
  const s = name + ' ' + vendor;
  const touchApple = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1 && /apple/i.test(s);
  if (touchApple) return { name, vendor, kind: 'apple-mobile', tier: 0, scale: 1, maxScale: 1 };
  for (const [re, kind, tier, scale, maxScale] of RULES) if (re.test(s)) return { name, vendor, kind, tier, scale, maxScale: maxScale || 1 };
  return { name, vendor, kind: 'unknown', tier: 0, scale: 1, maxScale: 1 };
}

function pctl(src, n, p, tmp) {
  if (!n) return null;
  for (let i = 0; i < n; i++) tmp[i] = src[i];
  const a = tmp.subarray(0, n).sort();
  return a[Math.min(n - 1, Math.floor(p * n))];
}

export function createPerf(renderer, opts = {}) {
  const o = Object.assign({ budgetMs: 16.7, minScale: 0.75, maxScale: 1, window: 1.0, settle: 1.5 }, opts);
  const gpu = detectGpu(renderer);
  let gl = null, ext = null;
  try { gl = renderer.getContext(); ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); } catch (_) { ext = null; }
  const pin = (() => { try { const m = /[?&]perf=pin(\d)(?:@([\d.]+))?/.exec(location.search); return m ? { tier: +m[1], scale: m[2] ? +m[2] : 1 } : null; } catch (_) { return null; } })();
  const N = 240;
  const ints = new Float32Array(N), gpus = new Float32Array(N), cpus = new Float32Array(N), tmp = new Float32Array(N);
  let ni = 0, ii = 0, ng = 0, gi = 0, nc = 0, ci = 0;
  const pending = [], pool = [];
  let open = null, lastT = 0, cpuStart = 0, sinceChange = 0, winT = 0, acc = 0;
  const win = { overGpu: 0, overInt: 0, underGpu: 0, cpuBound: 0 };
  let period = 16.7;
  const periods = [];
  const log = [];
  let ceiling = 2;
  const failedUp = [0, 0, 0];
  const st = { gpuP50: null, gpuP95: null, intP50: null, intP95: null, intP99: null, cpuP50: null, worst: 0, over2x: 0, frames: 0 };

  let frameNo = 0;
  const born = [];
  function poll() {
    if (pending.length && frameNo - born[0] > 90) {
      for (const q of pending) { try { gl.deleteQuery(q); } catch (_) {} }
      pending.length = 0; born.length = 0; ng = 0; gi = 0;
      return;
    }
    while (pending.length) {
      const q = pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      pending.shift(); born.shift();
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      const v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      pool.push(q);
      if (disjoint) continue;
      gpus[gi] = v; gi = (gi + 1) % N; if (ng < N) ng++;
    }
  }

  function begin(now) {
    cpuStart = typeof performance !== 'undefined' ? performance.now() : now;
    if (ext && !open && pending.length < 5) {
      open = pool.pop() || gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, open);
    }
  }

  function end(now) {
    if (ext) {
      if (open) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(open); born.push(frameNo); open = null; }
      frameNo++;
      poll();
    }
    const t = typeof performance !== 'undefined' ? performance.now() : now;
    cpus[ci] = t - cpuStart; ci = (ci + 1) % N; if (nc < N) nc++;
    if (lastT) {
      const d = now - lastT;
      if (d > 0 && d < 1000) {
        ints[ii] = d; ii = (ii + 1) % N; if (ni < N) ni++;
        st.frames++;
        if (periods.length < 90) { periods.push(d); if (periods.length === 90) { const s = periods.slice().sort((a, b) => a - b); const m = s[45]; period = m < 7.5 ? 6.94 : m < 9.5 ? 8.33 : m < 12 ? 11.1 : m < 14.5 ? 13.3 : 16.7; } }
      }
    }
    lastT = now;
  }

  function refresh() {
    st.gpuP50 = pctl(gpus, ng, 0.5, tmp);
    st.gpuP95 = pctl(gpus, ng, 0.95, tmp);
    st.intP50 = pctl(ints, ni, 0.5, tmp);
    st.intP95 = pctl(ints, ni, 0.95, tmp);
    st.intP99 = pctl(ints, ni, 0.99, tmp);
    st.cpuP50 = pctl(cpus, nc, 0.5, tmp);
    let w = 0, o2 = 0;
    const m = st.intP50 || period;
    for (let i = 0; i < ni; i++) { if (ints[i] > w) w = ints[i]; if (ints[i] > m * 2) o2++; }
    st.worst = w; st.over2x = o2;
    return st;
  }

  function reset() { ni = ii = ng = gi = nc = ci = 0; win.overGpu = win.overInt = win.underGpu = win.cpuBound = 0; sinceChange = 0; acc = 0; }

  function note(from, to, reason, t) {
    log.push({ t: Math.round(t / 100) / 10, from, to, reason });
    if (log.length > 40) log.shift();
    if (opts.onLog) { try { opts.onLog(log[log.length - 1]); } catch (_) {} }
  }

  function decide(now, s) {
    if (pin || !s || !s.auto || s.paused || s.loading) { winT = now; return null; }
    const dt = (now - (winT || now)) / 1000;
    winT = now;
    sinceChange += dt;
    if (sinceChange < o.settle) return null;
    acc += dt;
    if (acc < o.window) return null;
    acc = 0;
    refresh();
    const budget = Math.max(o.budgetMs, period) * 0.86;
    const g = st.gpuP50, i50 = st.intP50 || period;
    const gpuKnown = ext && ng >= 30 && g != null && g < i50 * 2 + 4;
    const slow = gpuKnown ? g > budget : i50 > budget * 1.18;
    if (slow) win.overGpu++; else win.overGpu = 0;
    if (gpuKnown && i50 > budget * 1.18 && g < budget * 0.5) win.cpuBound++; else win.cpuBound = 0;
    const roomy = gpuKnown && st.gpuP95 != null && st.gpuP95 < budget * 0.42 && i50 < period * 1.12;
    if (roomy) win.underGpu++; else win.underGpu = 0;
    const tier = s.tier, scale = s.scale, res = s.res == null ? 1 : s.res;
    const canScale = tier > 0 && s.scaleOk !== false;
    const gtxt = g != null ? g.toFixed(1) : '?';
    if (win.overGpu >= 2) {
      if (canScale && scale > o.minScale + 0.01) { const ns = stepDown(scale); note('s' + scale, 's' + ns, 'gpu ' + gtxt + ' ms > ' + budget.toFixed(1), now); reset(); return { scale: ns, reason: 'over' }; }
      if (s.quiet && res > o.minScale + 0.01) { const nr = stepDown(res); note('r' + res, 'r' + nr, 'gpu ' + gtxt + ' ms at scale floor', now); reset(); return { res: nr, reason: 'over' }; }
      if (tier > 0 && s.quiet) { ceiling = Math.min(ceiling, tier - 1); note('q' + tier, 'q' + (tier - 1), 'gpu ' + gtxt + ' ms at resolution floor', now); reset(); return { tier: tier - 1, scale: 1, res: 1, reason: 'over' }; }
      return null;
    }
    if (win.cpuBound >= 3 && tier > 0 && s.quiet) { ceiling = Math.min(ceiling, tier - 1); note('q' + tier, 'q' + (tier - 1), 'cpu bound: frame ' + i50.toFixed(1) + ' ms, gpu ' + gtxt, now); reset(); return { tier: tier - 1, reason: 'cpu' }; }
    if (win.underGpu >= 3) {
      if (s.quiet && res < o.maxScale - 0.01) { const nr = stepUp(res); note('r' + res, 'r' + nr, 'gpu p95 ' + st.gpuP95.toFixed(1) + ' ms', now); reset(); return { res: nr, reason: 'under' }; }
      if (canScale && scale < Math.min(o.maxScale, gpu.maxScale) - 0.01) { const ns = stepUp(scale); note('s' + scale, 's' + ns, 'gpu p95 ' + st.gpuP95.toFixed(1) + ' ms', now); reset(); return { scale: ns, reason: 'under' }; }
      if (tier < ceiling && s.screen === 'title' && failedUp[tier + 1] < 1) { note('q' + tier, 'q' + (tier + 1), 'gpu p95 ' + st.gpuP95.toFixed(1) + ' ms on the title', now); reset(); up.at = tier + 1; up.t = now; return { tier: tier + 1, reason: 'under' }; }
    }
    if (up.at != null && now - up.t > 6000) up.at = null;
    if (up.at != null && tier === up.at && win.overGpu >= 1 && s.quiet) { failedUp[up.at]++; ceiling = up.at - 1; up.at = null; note('q' + tier, 'q' + (tier - 1), 'step up did not hold', now); reset(); return { tier: tier - 1, reason: 'undo' }; }
    return null;
  }
  const up = { at: null, t: 0 };

  return {
    gpu,
    pin,
    get supported() { return !!ext; },
    get period() { return period; },
    get ceiling() { return ceiling; },
    startTier(quality) { if (pin) return pin.tier; return quality === 'auto' || quality == null ? gpu.tier : quality; },
    startScale(quality) { if (pin) return pin.scale; return quality === 'auto' || quality == null ? gpu.scale : 1; },
    startRes(quality) { if (pin) return 1; return quality === 'auto' || quality == null ? (gpu.res || 1) : 1; },
    begin,
    end,
    decide,
    reset,
    stats: refresh,
    log,
    setCeiling(c) { ceiling = Math.max(0, Math.min(2, c | 0)); failedUp.fill(0); },
    line(s) { refresh(); return 'q' + (s ? s.tier : '?') + ' x' + (s ? s.scale : '?') + (s && s.res != null && s.res < 1 ? ' r' + s.res : '') + ' ' + (st.intP50 ? (1000 / st.intP50).toFixed(0) : '-') + ' fps p99 ' + (st.intP99 != null ? st.intP99.toFixed(1) : '-') + ' ms gpu ' + (st.gpuP50 != null ? st.gpuP50.toFixed(1) : '-') + ' ms cpu ' + (st.cpuP50 != null ? st.cpuP50.toFixed(1) : '-') + ' ms ' + gpu.kind; }
  };
}

export function createPerfOverlay(perf, getState) {
  let el = null, last = '', t = 0;
  try {
    if (!/[?&]perf=(1|hud|pin)/.test(location.search)) return { update() {} };
    el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;font:12px/1.3 ui-monospace,Menlo,monospace;color:#cfe;background:rgba(0,0,0,.55);padding:4px 8px;border-radius:4px;pointer-events:none;white-space:pre';
    document.body.appendChild(el);
  } catch (_) { return { update() {} }; }
  return {
    update(now) {
      if (now - t < 500) return;
      t = now;
      const s = perf.line(getState());
      const l = perf.log.length ? perf.log[perf.log.length - 1] : null;
      const txt = s + (l ? '\n' + l.t + 's ' + l.from + '>' + l.to + ' ' + l.reason : '');
      if (txt !== last) { el.textContent = txt; last = txt; }
    }
  };
}

const S2L = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; S2L[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
const L2S = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) { const l = i / 4095; const s = l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055; L2S[i] = Math.max(0, Math.min(255, Math.round(s * 255))); }

export function buildMips(rgba, w, h, linear) {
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
        if (linear) {
          for (let k = 0; k < 4; k++) dst[o + k] = (src[a + k] + src[b + k] + src[c + k] + src[d + k] + 2) >> 2;
        } else {
          for (let k = 0; k < 3; k++) dst[o + k] = L2S[((S2L[src[a + k]] + S2L[src[b + k]] + S2L[src[c + k]] + S2L[src[d + k]]) * 1023.75) | 0];
          dst[o + 3] = (src[a + 3] + src[b + 3] + src[c + 3] + src[d + 3] + 2) >> 2;
        }
      }
    }
    out.push({ data: dst, width: dw, height: dh });
    src = dst; sw = dw; sh = dh;
  }
  return out;
}

export function encodeBC1(src, w, h, out, quality = 1) {
  const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2);
  const dst = out || new Uint8Array(bw * bh * 8);
  const words = new Uint32Array(dst.buffer, dst.byteOffset, bw * bh * 2);
  const R = new Float32Array(16), Gc = new Float32Array(16), B = new Float32Array(16);
  const pr = new Float32Array(4), pg = new Float32Array(4), pb = new Float32Array(4);
  const idxOut = new Uint8Array(16);
  let wi = 0;
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let mr = 0, mg = 0, mb = 0;
      let nr = 255, ng = 255, nb = 255, xr = 0, xg = 0, xb = 0;
      for (let j = 0; j < 4; j++) {
        const yy = Math.min(h - 1, by * 4 + j);
        for (let i = 0; i < 4; i++) {
          const xx = Math.min(w - 1, bx * 4 + i);
          const s = (yy * w + xx) * 4, k = j * 4 + i;
          const r = src[s], g = src[s + 1], b = src[s + 2];
          R[k] = r; Gc[k] = g; B[k] = b;
          mr += r; mg += g; mb += b;
          if (r < nr) nr = r; if (r > xr) xr = r;
          if (g < ng) ng = g; if (g > xg) xg = g;
          if (b < nb) nb = b; if (b > xb) xb = b;
        }
      }
      mr /= 16; mg /= 16; mb /= 16;
      let ar = xr - nr, ag = xg - ng, ab = xb - nb;
      let e0r, e0g, e0b, e1r, e1g, e1b;
      if (quality > 0 && (ar + ag + ab) > 0) {
        let crr = 0, crg = 0, crb = 0, cgg = 0, cgb = 0, cbb = 0;
        for (let k = 0; k < 16; k++) { const dr = R[k] - mr, dg = Gc[k] - mg, db = B[k] - mb; crr += dr * dr; crg += dr * dg; crb += dr * db; cgg += dg * dg; cgb += dg * db; cbb += db * db; }
        let vr = ar, vg = ag, vb = ab;
        for (let it = 0; it < 4; it++) {
          const tr = crr * vr + crg * vg + crb * vb, tg = crg * vr + cgg * vg + cgb * vb, tb = crb * vr + cgb * vg + cbb * vb;
          const m = Math.max(Math.abs(tr), Math.abs(tg), Math.abs(tb));
          if (m < 1e-9) break;
          vr = tr / m; vg = tg / m; vb = tb / m;
        }
        let lo = Infinity, hi = -Infinity;
        for (let k = 0; k < 16; k++) { const t = (R[k] - mr) * vr + (Gc[k] - mg) * vg + (B[k] - mb) * vb; if (t < lo) lo = t; if (t > hi) hi = t; }
        const n2 = vr * vr + vg * vg + vb * vb || 1;
        const inset = (hi - lo) / 32;
        lo = (lo + inset) / n2; hi = (hi - inset) / n2;
        e0r = mr + vr * hi; e0g = mg + vg * hi; e0b = mb + vb * hi;
        e1r = mr + vr * lo; e1g = mg + vg * lo; e1b = mb + vb * lo;
      } else {
        const ir = ar / 16, ig = ag / 16, ib = ab / 16;
        e0r = xr - ir; e0g = xg - ig; e0b = xb - ib;
        e1r = nr + ir; e1g = ng + ig; e1b = nb + ib;
      }
      for (let pass = 0; pass < (quality > 1 ? 2 : 1); pass++) {
        let r0 = Math.max(0, Math.min(31, Math.round(e0r * 31 / 255))), g0 = Math.max(0, Math.min(63, Math.round(e0g * 63 / 255))), b0 = Math.max(0, Math.min(31, Math.round(e0b * 31 / 255)));
        let r1 = Math.max(0, Math.min(31, Math.round(e1r * 31 / 255))), g1 = Math.max(0, Math.min(63, Math.round(e1g * 63 / 255))), b1 = Math.max(0, Math.min(31, Math.round(e1b * 31 / 255)));
        let c0 = (r0 << 11) | (g0 << 5) | b0, c1 = (r1 << 11) | (g1 << 5) | b1;
        if (c0 < c1) { let t = c0; c0 = c1; c1 = t; t = r0; r0 = r1; r1 = t; t = g0; g0 = g1; g1 = t; t = b0; b0 = b1; b1 = t; }
        let bits = 0;
        if (c0 !== c1) {
          pr[0] = (r0 << 3) | (r0 >> 2); pg[0] = (g0 << 2) | (g0 >> 4); pb[0] = (b0 << 3) | (b0 >> 2);
          pr[1] = (r1 << 3) | (r1 >> 2); pg[1] = (g1 << 2) | (g1 >> 4); pb[1] = (b1 << 3) | (b1 >> 2);
          const dr = pr[0] - pr[1], dg = pg[0] - pg[1], db = pb[0] - pb[1];
          const dd = dr * dr + dg * dg + db * db;
          const sc = 3 / dd;
          for (let k = 0; k < 16; k++) {
            const t = ((R[k] - pr[1]) * dr + (Gc[k] - pg[1]) * dg + (B[k] - pb[1]) * db) * sc;
            const q = t < 0.5 ? 1 : t < 1.5 ? 3 : t < 2.5 ? 2 : 0;
            idxOut[k] = q;
            bits |= q << (k * 2);
          }
          if (quality > 1 && pass === 0) {
            let a2 = 0, b2 = 0, ab2 = 0, axr = 0, axg = 0, axb = 0, bxr = 0, bxg = 0, bxb = 0;
            for (let k = 0; k < 16; k++) {
              const q = idxOut[k];
              const al = q === 0 ? 1 : q === 1 ? 0 : q === 2 ? 2 / 3 : 1 / 3, be = 1 - al;
              a2 += al * al; b2 += be * be; ab2 += al * be;
              axr += al * R[k]; axg += al * Gc[k]; axb += al * B[k];
              bxr += be * R[k]; bxg += be * Gc[k]; bxb += be * B[k];
            }
            const den = a2 * b2 - ab2 * ab2;
            if (Math.abs(den) > 1e-6) {
              const f = 1 / den;
              e0r = (axr * b2 - bxr * ab2) * f; e0g = (axg * b2 - bxg * ab2) * f; e0b = (axb * b2 - bxb * ab2) * f;
              e1r = (bxr * a2 - axr * ab2) * f; e1g = (bxg * a2 - axg * ab2) * f; e1b = (bxb * a2 - axb * ab2) * f;
              continue;
            }
          }
        }
        words[wi] = (c0 | (c1 << 16)) >>> 0;
        words[wi + 1] = bits >>> 0;
        break;
      }
      wi += 2;
    }
  }
  return dst;
}

export function decodeBC1(data, w, h) {
  const out = new Uint8Array(w * h * 4);
  const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2);
  const words = new Uint32Array(data.buffer, data.byteOffset, bw * bh * 2);
  const P = new Uint8Array(16);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const wi = (by * bw + bx) * 2;
    const c0 = words[wi] & 0xffff, c1 = words[wi] >>> 16, bits = words[wi + 1];
    const ex = (c, o) => { const r = (c >> 11) & 31, g = (c >> 5) & 63, b = c & 31; P[o] = (r << 3) | (r >> 2); P[o + 1] = (g << 2) | (g >> 4); P[o + 2] = (b << 3) | (b >> 2); P[o + 3] = 255; };
    ex(c0, 0); ex(c1, 4);
    for (let k = 0; k < 3; k++) {
      if (c0 > c1) { P[8 + k] = Math.round((2 * P[k] + P[4 + k]) / 3); P[12 + k] = Math.round((P[k] + 2 * P[4 + k]) / 3); }
      else { P[8 + k] = Math.round((P[k] + P[4 + k]) / 2); P[12 + k] = 0; }
    }
    P[11] = 255; P[15] = c0 > c1 ? 255 : 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x = bx * 4 + i, y = by * 4 + j;
      if (x >= w || y >= h) continue;
      const q = (bits >>> ((j * 4 + i) * 2)) & 3, o = (y * w + x) * 4;
      out[o] = P[q * 4]; out[o + 1] = P[q * 4 + 1]; out[o + 2] = P[q * 4 + 2]; out[o + 3] = P[q * 4 + 3];
    }
  }
  return out;
}

const WORKER_SRC = () => [
  'const S2L = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; S2L[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }',
  'const L2S = new Uint8Array(4096); for (let i = 0; i < 4096; i++) { const l = i / 4095; const s = l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055; L2S[i] = Math.max(0, Math.min(255, Math.round(s * 255))); }',
  buildMips.toString(),
  encodeBC1.toString(),
  'let cv = null, cx = null;',
  'self.onmessage = async (e) => {',
  '  const { id, src, srgb, quality, maxSize, flipY, layers } = e.data;',
  '  if (layers) {',
  '    try {',
  '      const t1 = performance.now();',
  '      const w = layers[0].width, h = layers[0].height;',
  '      const chains = layers.map((l) => buildMips(l.data, w, h, !srgb));',
  '      const mipmaps = [], bufs = [];',
  '      for (let lv = 0; lv < chains[0].length; lv++) {',
  '        const lw = chains[0][lv].width, lh = chains[0][lv].height;',
  '        const per = Math.max(1, (lw + 3) >> 2) * Math.max(1, (lh + 3) >> 2) * 8;',
  '        const data = new Uint8Array(per * layers.length);',
  '        for (let k = 0; k < layers.length; k++) encodeBC1(chains[k][lv].data, lw, lh, data.subarray(k * per, (k + 1) * per), quality);',
  '        mipmaps.push({ data, width: lw, height: lh }); bufs.push(data.buffer);',
  '      }',
  '      self.postMessage({ id, ok: true, width: w, height: h, depth: layers.length, mipmaps, decodeMs: 0, encodeMs: performance.now() - t1 }, bufs);',
  '    } catch (err) { self.postMessage({ id, ok: false, error: String(err && err.message || err) }); }',
  '    return;',
  '  }',
  '  try {',
  '    const t0 = performance.now();',
  '    let bmp = src;',
  '    if (typeof src === "string") { const r = await fetch(src); if (!r.ok) throw new Error("http " + r.status); bmp = await r.blob(); }',
  '    if (bmp instanceof Blob) bmp = await createImageBitmap(bmp, { colorSpaceConversion: "none", premultiplyAlpha: "none", imageOrientation: flipY ? "flipY" : "from-image" });',
  '    let w = bmp.width, h = bmp.height;',
  '    if (maxSize && Math.max(w, h) > maxSize) { const k = maxSize / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }',
  '    if (!cv || cv.width !== w || cv.height !== h) { cv = new OffscreenCanvas(w, h); cx = cv.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" }); }',
  '    cx.clearRect(0, 0, w, h); cx.drawImage(bmp, 0, 0, w, h);',
  '    if (bmp.close) bmp.close();',
  '    const px = cx.getImageData(0, 0, w, h).data;',
  '    const t1 = performance.now();',
  '    const levels = buildMips(px, w, h, !srgb);',
  '    const mipmaps = [], bufs = [];',
  '    for (const l of levels) { const d = encodeBC1(l.data, l.width, l.height, null, quality); mipmaps.push({ data: d, width: l.width, height: l.height }); bufs.push(d.buffer); }',
  '    cv = null; cx = null;',
  '    self.postMessage({ id, ok: true, width: w, height: h, mipmaps, decodeMs: t1 - t0, encodeMs: performance.now() - t1 }, bufs);',
  '  } catch (err) { cv = null; cx = null; self.postMessage({ id, ok: false, error: String(err && err.message || err) }); }',
  '};'
].join('\n');

export function createCompressor(opts = {}) {
  const n = Math.max(1, Math.min(4, opts.workers || 1));
  const pool = [];
  const jobs = new Map();
  let seq = 0, rr = 0, url = null;
  function worker(i) {
    if (pool[i]) return pool[i];
    if (!url) url = URL.createObjectURL(new Blob([WORKER_SRC()], { type: 'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = (e) => { const j = jobs.get(e.data.id); if (!j) return; jobs.delete(e.data.id); if (e.data.ok) j.resolve(e.data); else j.reject(new Error(e.data.error)); };
    w.onerror = (e) => { for (const [id, j] of jobs) if (j.w === i) { jobs.delete(id); j.reject(new Error('worker error')); } };
    pool[i] = w;
    return w;
  }
  return {
    supported(renderer) {
      try {
        const ex = renderer.extensions;
        return !!(ex.has('WEBGL_compressed_texture_s3tc') && ex.has('WEBGL_compressed_texture_s3tc_srgb')) && typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined';
      } catch (_) { return false; }
    },
    compress(src, o = {}) {
      if (typeof src === 'string') { try { src = new URL(src, location.href).href; } catch (_) {} }
      const id = ++seq;
      const i = rr++ % n;
      const w = worker(i);
      return new Promise((resolve, reject) => {
        jobs.set(id, { resolve, reject, w: i });
        const transfer = typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap ? [src] : [];
        w.postMessage({ id, src, srgb: o.srgb !== false, quality: o.quality == null ? 2 : o.quality, maxSize: o.maxSize || 0, flipY: !!o.flipY }, transfer);
      });
    },
    compressLayers(layers, o = {}) {
      const id = ++seq;
      const i = rr++ % n;
      const w = worker(i);
      return new Promise((resolve, reject) => {
        jobs.set(id, { resolve, reject, w: i });
        const copy = layers.map((l) => ({ data: l.data, width: l.width, height: l.height }));
        w.postMessage({ id, layers: copy, srgb: o.srgb !== false, quality: o.quality == null ? 0 : o.quality }, o.transfer ? copy.map((l) => l.data.buffer) : []);
      });
    },
    get busy() { return jobs.size; },
    dispose() { for (const w of pool) if (w) w.terminate(); pool.length = 0; for (const [, j] of jobs) j.reject(new Error('disposed')); jobs.clear(); if (url) { URL.revokeObjectURL(url); url = null; } }
  };
}

export function compressedTexture(THREE, res, o = {}) {
  const t = new THREE.CompressedTexture(res.mipmaps, res.width, res.height, THREE.RGB_S3TC_DXT1_Format, THREE.UnsignedByteType);
  t.colorSpace = o.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.wrapS = t.wrapT = o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (o.anisotropy) t.anisotropy = o.anisotropy;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

export function compressedArrayTexture(THREE, res, o = {}) {
  const t = new THREE.CompressedArrayTexture(res.mipmaps, res.width, res.height, res.depth, THREE.RGB_S3TC_DXT1_Format, THREE.UnsignedByteType);
  t.colorSpace = o.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.wrapS = t.wrapT = o.repeat === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (o.anisotropy) t.anisotropy = o.anisotropy;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

export function sampleCompressed(tex, u, v, out, level = 2) {
  const mm = tex && tex.mipmaps;
  if (!mm || !mm.length || !mm[0].data) return null;
  const m = mm[Math.min(level, mm.length - 1)];
  const w = m.width, h = m.height;
  const x = Math.max(0, Math.min(w - 1, Math.floor(u * w))), y = Math.max(0, Math.min(h - 1, Math.floor(v * h)));
  const bw = Math.max(1, (w + 3) >> 2);
  const o = ((y >> 2) * bw + (x >> 2)) * 8, d = m.data;
  const c0 = d[o] | (d[o + 1] << 8), c1 = d[o + 2] | (d[o + 3] << 8);
  const bits = (d[o + 4] | (d[o + 5] << 8) | (d[o + 6] << 16) | (d[o + 7] << 24)) >>> 0;
  const q = (bits >>> (((y & 3) * 4 + (x & 3)) * 2)) & 3;
  const ch = (c, s, n) => { const v0 = (c >> s) & n; return n === 31 ? (v0 << 3) | (v0 >> 2) : (v0 << 2) | (v0 >> 4); };
  const a = [ch(c0, 11, 31), ch(c0, 5, 63), ch(c0, 0, 31)], b = [ch(c1, 11, 31), ch(c1, 5, 63), ch(c1, 0, 31)];
  const r = out || [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const val = q === 0 ? a[k] : q === 1 ? b[k] : c0 > c1 ? (q === 2 ? (2 * a[k] + b[k]) / 3 : (a[k] + 2 * b[k]) / 3) : q === 2 ? (a[k] + b[k]) / 2 : 0;
    r[k] = val / 255;
  }
  return r;
}
