const TAU = Math.PI * 2;

function norm(d, peak = 0.9) {
  let m = 0;
  for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > m) m = a; }
  if (m > 0) { const k = peak / m; for (let i = 0; i < d.length; i++) d[i] *= k; }
  return d;
}

function fadeEdges(d, sr, a = 0.0015, r = 0.02) {
  const na = Math.max(1, Math.round(a * sr)), nr = Math.max(1, Math.round(r * sr));
  for (let i = 0; i < na && i < d.length; i++) d[i] *= i / na;
  for (let i = 0; i < nr && i < d.length; i++) d[d.length - 1 - i] *= i / nr;
  return d;
}

function partials(sr, dur, list, rnd, o = {}) {
  const n = Math.round(sr * dur), d = new Float32Array(n);
  for (const p of list) {
    const f = p.f, a = p.a, k = 1 / Math.max(1e-3, p.t);
    if (f >= sr * 0.45) continue;
    let ph = rnd() * TAU;
    const w = TAU * f / sr;
    const beat = p.beat ? TAU * p.beat / sr : 0;
    let bp = rnd() * TAU;
    const att = Math.max(1, Math.round((p.att || 0.001) * sr));
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = Math.exp(-t * k) * (i < att ? i / att : 1);
      if (env < 1e-5) break;
      const m = beat ? 1 - 0.35 * (0.5 + 0.5 * Math.cos(bp)) : 1;
      d[i] += a * env * m * Math.sin(ph);
      ph += w;
      bp += beat;
    }
  }
  if (o.strike) {
    let lp = 0;
    const sn = Math.round(sr * 0.012);
    for (let i = 0; i < sn; i++) { lp += 0.5 * (rnd() * 2 - 1 - lp); d[i] += o.strike * lp * (1 - i / sn); }
  }
  return fadeEdges(norm(d, o.peak || 0.9), sr, 0.0008, 0.05);
}

export function cowbell(sr, rnd, f0, strength = 1) {
  const r = [1, 1.49, 2.07, 2.76, 3.47, 4.31];
  const a = [1, 0.62, 0.5, 0.32, 0.2, 0.1];
  const t = [0.34, 0.24, 0.17, 0.12, 0.08, 0.06];
  const list = r.map((m, i) => ({ f: f0 * m * (1 + (rnd() - 0.5) * 0.01), a: a[i] * (i > 2 ? 0.6 + 0.6 * strength : 1), t: t[i] * (0.8 + 0.4 * rnd()), beat: i < 2 ? 2 + rnd() * 4 : 0 }));
  const d = partials(sr, 1.3, list, rnd, { strike: 0.5 * strength, peak: 0.8 });
  if (rnd() < 0.5) {
    const off = Math.round(sr * (0.05 + rnd() * 0.08));
    const g = 0.25 + 0.3 * rnd();
    for (let i = d.length - 1; i >= off; i--) d[i] += d[i - off] * g;
    norm(d, 0.8);
  }
  return d;
}

export function churchBell(sr, rnd, nominal) {
  const list = [
    { f: nominal * 0.5, a: 0.55, t: 5.5, beat: 0.7, att: 0.004 },
    { f: nominal * 1.0, a: 0.6, t: 3.2, beat: 1.1 },
    { f: nominal * 1.19, a: 0.5, t: 2.4, beat: 0.9 },
    { f: nominal * 1.5, a: 0.3, t: 1.8 },
    { f: nominal * 2.0, a: 0.8, t: 2.2, beat: 1.4 },
    { f: nominal * 2.51, a: 0.25, t: 1.2 },
    { f: nominal * 2.99, a: 0.22, t: 1.0 },
    { f: nominal * 4.03, a: 0.12, t: 0.6 },
    { f: nominal * 5.3, a: 0.06, t: 0.35 }
  ];
  return partials(sr, 6.5, list, rnd, { strike: 0.35, peak: 0.85 });
}

export function chime(sr, rnd, f0, dur = 2.2, bright = 1) {
  const list = [
    { f: f0, a: 1, t: dur * 0.42 },
    { f: f0 * 2.0, a: 0.32 * bright, t: dur * 0.22 },
    { f: f0 * 3.0, a: 0.12 * bright, t: dur * 0.12 },
    { f: f0 * 4.2, a: 0.07 * bright, t: dur * 0.06 },
    { f: f0 * 1.003, a: 0.3, t: dur * 0.5 }
  ];
  return partials(sr, dur, list, rnd, { peak: 0.85 });
}

export function karplus(sr, rnd, f0, dur = 2.2, o = {}) {
  const n = Math.round(sr * dur), d = new Float32Array(n);
  const p = Math.max(2, Math.round(sr / f0));
  const line = new Float32Array(p);
  let lp = 0;
  for (let i = 0; i < p; i++) { lp += (o.soft || 0.55) * (rnd() * 2 - 1 - lp); line[i] = lp; }
  const decay = o.decay || 0.996;
  const blend = o.blend || 0.5;
  let idx = 0, prev = 0;
  for (let i = 0; i < n; i++) {
    const cur = line[idx];
    const next = decay * (blend * cur + (1 - blend) * prev);
    prev = cur;
    line[idx] = next;
    d[i] = cur;
    idx = (idx + 1) % p;
  }
  let y1 = 0;
  const body = Math.exp(-TAU * (o.body || 2600) / sr);
  for (let i = 0; i < n; i++) { y1 = (1 - body) * d[i] + body * y1; d[i] = y1; }
  return fadeEdges(norm(d, 0.85), sr, 0.002, 0.08);
}

export function fm(sr, rnd, f0, dur, o = {}) {
  const n = Math.round(sr * dur), d = new Float32Array(n);
  const ratio = o.ratio || 1, index = o.index || 2, idecay = o.idecay || 3, adecay = o.adecay || 1.2;
  const att = Math.max(1, Math.round((o.attack || 0.002) * sr));
  let pc = 0, pm = rnd() * TAU;
  const wc = TAU * f0 / sr, wm = TAU * f0 * ratio / sr;
  const ratio2 = o.ratio2 || 0, idx2 = o.index2 || 0, wm2 = TAU * f0 * ratio2 / sr;
  let pm2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const I = index * Math.exp(-t * idecay);
    const I2 = idx2 * Math.exp(-t * idecay * 1.7);
    const env = Math.exp(-t * adecay) * (i < att ? i / att : 1);
    d[i] = env * Math.sin(pc + I * Math.sin(pm) + I2 * Math.sin(pm2));
    pc += wc; pm += wm; pm2 += wm2;
  }
  return fadeEdges(norm(d, 0.85), sr, 0.001, 0.06);
}

export function marimba(sr, rnd, f0, dur = 1.6) {
  return partials(sr, dur, [
    { f: f0, a: 1, t: 0.55, att: 0.002 },
    { f: f0 * 3.93, a: 0.28, t: 0.09 },
    { f: f0 * 9.2, a: 0.06, t: 0.03 },
    { f: f0 * 2.0, a: 0.08, t: 0.25 }
  ], rnd, { strike: 0.08, peak: 0.85 });
}

export function kick(sr, rnd) {
  const n = Math.round(sr * 0.5), d = new Float32Array(n);
  let ph = 0, lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = 46 + 70 * Math.exp(-t * 28);
    ph += TAU * f / sr;
    const env = Math.exp(-t * 7) * Math.min(1, i / (sr * 0.002));
    lp += 0.2 * (rnd() * 2 - 1 - lp);
    d[i] = env * (Math.sin(ph) + 0.18 * Math.tanh(3 * Math.sin(ph))) + lp * 0.25 * Math.exp(-t * 90);
  }
  return fadeEdges(norm(d, 0.9), sr, 0.0005, 0.05);
}

export function tom(sr, rnd, f0 = 98) {
  const n = Math.round(sr * 0.9), d = new Float32Array(n);
  let ph = 0, ph2 = 0, lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = f0 * (1 + 0.5 * Math.exp(-t * 18));
    ph += TAU * f / sr;
    ph2 += TAU * f * 1.5 / sr;
    lp += 0.25 * (rnd() * 2 - 1 - lp);
    d[i] = Math.exp(-t * 4.2) * (Math.sin(ph) + 0.25 * Math.sin(ph2) * Math.exp(-t * 6)) + lp * 0.3 * Math.exp(-t * 40);
  }
  return fadeEdges(norm(d, 0.9), sr, 0.0008, 0.06);
}

export function shaker(sr, rnd, len = 0.09) {
  const n = Math.round(sr * len), d = new Float32Array(n);
  let x1 = 0, y1 = 0, y2 = 0;
  const f = 6500 / sr, r = 0.86;
  const a1 = -2 * r * Math.cos(TAU * f), a2 = r * r;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const env = Math.sin(Math.PI * Math.pow(t, 0.55)) ** 2;
    const x = rnd() * 2 - 1;
    const y = x - x1 - a1 * y1 - a2 * y2;
    x1 = x; y2 = y1; y1 = y;
    d[i] = y * env;
  }
  return fadeEdges(norm(d, 0.7), sr, 0.001, 0.01);
}

export function snare(sr, rnd) {
  const n = Math.round(sr * 0.35), d = new Float32Array(n);
  let ph = 0, lp = 0, hp = 0, prev = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    ph += TAU * (190 - 30 * t) / sr;
    const w = rnd() * 2 - 1;
    lp += 0.55 * (w - lp);
    hp = lp - prev; prev = lp;
    d[i] = 0.5 * Math.sin(ph) * Math.exp(-t * 30) + 0.7 * hp * Math.exp(-t * 16);
  }
  return fadeEdges(norm(d, 0.8), sr, 0.0005, 0.04);
}

export function creak(sr, rnd, len = 0.3) {
  const n = Math.round(sr * len), d = new Float32Array(n);
  let rate = 90 + rnd() * 120, ph = 0;
  const slide = (rnd() - 0.5) * 2.2;
  const res = [[520 + rnd() * 300, 0.985], [1250 + rnd() * 500, 0.975], [2300 + rnd() * 400, 0.96]];
  const st = res.map(() => [0, 0]);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    rate *= 1 + slide / n;
    ph += rate / sr;
    let x = 0;
    if (ph >= 1) { ph -= 1; x = (0.6 + 0.4 * rnd()) * Math.sin(Math.PI * t) ** 0.6; }
    let y = 0;
    for (let k = 0; k < res.length; k++) {
      const [f, r] = res[k];
      const a1 = -2 * r * Math.cos(TAU * f / sr), a2 = r * r;
      const s = st[k];
      const v = x - a1 * s[0] - a2 * s[1];
      s[1] = s[0]; s[0] = v;
      y += v * (k === 0 ? 1 : k === 1 ? 0.6 : 0.25);
    }
    d[i] = y;
  }
  return fadeEdges(norm(d, 0.8), sr, 0.004, 0.03);
}

export function birdCall(sr, rnd, kind) {
  const dur = kind === 'chough' ? 0.22 + rnd() * 0.12 : kind === 'trill' ? 0.6 + rnd() * 0.5 : kind === 'raven' ? 0.32 : 0.1 + rnd() * 0.08;
  const n = Math.round(sr * dur), d = new Float32Array(n);
  let ph = 0, ph2 = 0;
  const base = kind === 'chough' ? 2300 + rnd() * 700 : kind === 'trill' ? 3600 + rnd() * 1400 : kind === 'raven' ? 520 + rnd() * 120 : 3800 + rnd() * 1800;
  const notes = kind === 'trill' ? 7 + Math.floor(rnd() * 8) : 1;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    let f, env;
    if (kind === 'chough') {
      f = base * (1 + 0.35 * Math.sin(Math.PI * Math.min(1, t * 1.6))) * (1 - 0.25 * t);
      env = Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 1.5;
    } else if (kind === 'trill') {
      const k = t * notes, fr = k - Math.floor(k);
      f = base * (1 + 0.25 * fr) * (1 - 0.15 * t);
      env = Math.sin(Math.PI * fr) ** 2 * (0.6 + 0.4 * Math.sin(Math.PI * t));
    } else if (kind === 'raven') {
      f = base * (1 - 0.18 * t);
      env = Math.sin(Math.PI * Math.min(1, t * 1.1)) ** 0.8;
    } else {
      f = base * (1 + 0.6 * t);
      env = Math.sin(Math.PI * t) ** 2;
    }
    ph += TAU * f / sr;
    ph2 += TAU * 2 * f / sr;
    const buzz = kind === 'raven' ? 0.6 + 0.4 * Math.sin(TAU * 38 * i / sr) : kind === 'chough' ? 0.85 + 0.15 * Math.sin(TAU * 70 * i / sr) : 1;
    const tone = kind === 'raven' ? Math.tanh(2.2 * Math.sin(ph)) * 0.7 + 0.3 * Math.sin(ph2) : Math.sin(ph) + 0.18 * Math.sin(ph2);
    d[i] = env * buzz * tone;
  }
  return fadeEdges(norm(d, 0.7), sr, 0.002, 0.01);
}

export function impact(sr, rnd, surface = 'grass', strength = 1) {
  const dur = surface === 'tree' ? 0.9 : 0.6;
  const n = Math.round(sr * dur), d = new Float32Array(n);
  let ph = 0, lp = 0, lp2 = 0, bp1 = 0, bp2 = 0;
  const f0 = surface === 'rock' ? 95 : surface === 'snow' ? 60 : 72;
  const crisp = surface === 'rock' ? 0.55 : surface === 'snow' ? 0.08 : surface === 'tree' ? 0.35 : 0.22;
  const r = 0.94, fc = (surface === 'rock' ? 1900 : surface === 'snow' ? 700 : 1100) / sr;
  const a1 = -2 * r * Math.cos(TAU * fc), a2 = r * r;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    ph += TAU * f0 * (1 + 0.8 * Math.exp(-t * 30)) / sr;
    const w = rnd() * 2 - 1;
    lp += 0.08 * (w - lp);
    lp2 += (surface === 'snow' ? 0.04 : 0.15) * (w - lp2);
    const v = w - a1 * bp1 - a2 * bp2;
    bp2 = bp1; bp1 = v;
    d[i] = Math.sin(ph) * Math.exp(-t * 14) * 0.9
      + lp * 3 * Math.exp(-t * 9)
      + v * 0.06 * crisp * Math.exp(-t * (surface === 'rock' ? 22 : 12))
      + lp2 * 0.5 * Math.exp(-t * 5) * (surface === 'snow' ? 1.4 : 0.6);
  }
  if (surface === 'tree') {
    for (let k = 0; k < 5; k++) {
      const at = Math.round(sr * (0.02 + rnd() * 0.5)), w = Math.round(sr * 0.012);
      let s = 0;
      for (let i = 0; i < w && at + i < n; i++) { s += 0.6 * (rnd() * 2 - 1 - s); d[at + i] += s * 0.7 * (1 - i / w) * (0.5 + rnd() * 0.5); }
    }
  }
  if (surface === 'rock') {
    for (let k = 0; k < 14; k++) {
      const at = Math.round(sr * (0.04 + Math.pow(rnd(), 1.5) * 0.5)), w = Math.round(sr * 0.003);
      const g = 0.15 + rnd() * 0.25;
      for (let i = 0; i < w && at + i < n; i++) d[at + i] += (rnd() * 2 - 1) * g * (1 - i / w);
    }
  }
  return fadeEdges(norm(d, 0.9 * Math.min(1, 0.5 + 0.5 * strength)), sr, 0.0008, 0.08);
}

export function step(sr, rnd, surface = 'grass') {
  const dur = 0.16, n = Math.round(sr * dur), d = new Float32Array(n);
  let ph = 0, lp = 0, hp = 0, prev = 0;
  const swish = surface === 'snow' ? 0.9 : surface === 'rock' ? 0.25 : 0.6;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    ph += TAU * (70 + 40 * Math.exp(-t * 40)) / sr;
    const w = rnd() * 2 - 1;
    lp += (surface === 'snow' ? 0.25 : 0.45) * (w - lp);
    hp = lp - prev; prev = lp;
    const crunch = surface === 'snow' ? (rnd() < 0.08 ? 1.6 : 0.4) : surface === 'rock' ? (rnd() < 0.03 ? 2 : 0.3) : 0.5;
    d[i] = Math.sin(ph) * Math.exp(-t * 35) * 0.7 + hp * swish * crunch * Math.exp(-t * 22);
  }
  return fadeEdges(norm(d, 0.8), sr, 0.001, 0.02);
}

export function trickle(sr, rnd, dur = 1.4) {
  const n = Math.round(sr * dur), d = new Float32Array(n);
  const count = 26;
  for (let k = 0; k < count; k++) {
    const at = Math.round(n * Math.pow(rnd(), 1.4) * 0.9), w = Math.round(sr * (0.002 + rnd() * 0.004));
    const f = 1800 + rnd() * 3500, g = (0.2 + rnd() * 0.8) * (1 - at / n);
    for (let i = 0; i < w && at + i < n; i++) d[at + i] += g * Math.sin(TAU * f * i / sr) * Math.exp(-6 * i / w);
  }
  return fadeEdges(norm(d, 0.6), sr, 0.002, 0.05);
}
