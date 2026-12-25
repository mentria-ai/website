(() => {
  'use strict';
  const { clamp, lerp, random, Body } = window.WindCore;
  const { KITES } = window.WindGear;
  const { tailOf } = Body;
  const near = (dt, tau) => 1 - Math.exp(-dt / tau);

  const YAW = 1.02;
  const LOOK = 0.72;
  const CY = Math.cos(YAW);
  const SY = Math.sin(YAW);
  const CP = Math.cos(LOOK);
  const SP = Math.sin(LOOK);

  const diamond = (w, up, down, dip = 0.1) => [[0, up], [w, dip], [0.15, -down], [0, -down + 0.13], [-0.15, -down], [-w, dip]];
  const SHAPES = {
    diamond: { out: diamond(1.06, 0.9, 0.9), cross: 0.1, spars: [[0, 0.9, 0, -0.88]], rib: [-1.06, 0.1, 1.06, 0.1], arch: 0.3, tail: [0, -0.8] },
    small: { out: diamond(1.08, 0.88, 0.86), cross: 0.1, spars: [[0, 0.88, 0, -0.84]], rib: [-1.08, 0.1, 1.08, 0.1], arch: 0.28, tail: [0, -0.8] },
    large: { out: diamond(1.06, 0.92, 0.94), cross: 0.1, spars: [[0, 0.92, 0, -0.92], [-0.53, 0.5, 0.53, 0.5]], rib: [-1.06, 0.1, 1.06, 0.1], arch: 0.3, tail: [0, -0.85] },
    bowed: { out: diamond(1.12, 0.9, 0.88, 0.04), cross: 0.04, spars: [[0, 0.9, 0, -0.86]], rib: [-1.12, 0.04, 1.12, 0.04], arch: 0.44, tail: [0, -0.8] },
    broad: { out: diamond(1.3, 0.74, 0.76), cross: 0.08, spars: [[0, 0.74, 0, -0.74]], rib: [-1.3, 0.1, 1.3, 0.1], arch: 0.24, tail: [0, -0.7] },
    streamer: { out: [[-0.3, 1], [0.3, 1], [0.72, 0.42], [0, -1.05], [-0.72, 0.42]], cross: 0.42, spars: [[0, 1, 0, -1.05], [-0.36, 0.92, 0.36, 0.92]], rib: [-0.72, 0.42, 0.72, 0.42], arch: 0, tail: [0, -1.05] },
    square: { out: [[0, 1], [0.98, 0], [0, -1], [-0.98, 0]], cross: 0, spars: [[0, 1, 0, -1]], rib: [-0.98, 0, 0.98, 0], arch: 0.34, tail: [0, -1] },
    feather: { out: [[0, 0.86], [1.12, 0.14], [0, -0.86], [-1.12, 0.14]], cross: 0.14, spars: [[0, 0.86, 0, -0.86]], rib: [-1.12, 0.14, 1.12, 0.14], arch: 0.12, tail: [0, -0.8], tassel: true },
    hexagon: { out: [[0, 1.08], [0.78, 0.6], [0.78, -0.56], [0, -1.04], [-0.78, -0.56], [-0.78, 0.6]], cross: 0, spars: [[0, 1.08, 0, -1.04], [-0.78, -0.56, 0.78, -0.56]], rib: [-0.78, 0.6, 0.78, 0.6], arch: 0, tail: [0, -1] },
    stiff: { out: [[0, 0.98], [0.52, 0.62], [0.84, 0], [0.42, -0.62], [0.2, -0.96], [-0.2, -0.96], [-0.42, -0.62], [-0.84, 0], [-0.52, 0.62]], cross: 0, spars: [[0, 0.98, 0, -0.96]], rib: [-0.84, 0, 0.84, 0], arch: 0.26, tail: [0, -0.9] }
  };

  function frame(k, out = {}) {
    if (k.basis) { Object.assign(out, k.basis); return out; }
    const lean = k.pitch - k.beta;
    const c = Math.cos(k.roll);
    const s = Math.sin(k.roll);
    const over = clamp((0.35 - c) / 0.7);
    const tilt = lerp(lean, 0.2, over * over * (3 - 2 * over));
    const cs = Math.cos(tilt);
    const sn = Math.sin(tilt);
    const ex = -Math.sin(k.beta);
    const ey = Math.cos(k.beta);
    const lx = -Math.cos(k.beta);
    const ly = -Math.sin(k.beta);
    const view = (x, y, z) => [x * CY + z * SY, y * CP + (z * CY - x * SY) * SP];
    out.c = view(cs * c * ex + sn * lx, cs * c * ey + sn * ly, cs * s);
    out.s = view(-s * ex, -s * ey, c);
    out.n = view(cs * lx - sn * c * ex, cs * ly - sn * c * ey, -sn * s);
    return out;
  }

  function place(k, f, size, u, v, w = 0) {
    const off = 0.42;
    return [
      k.x + (f.s[0] * u + f.c[0] * v + f.n[0] * (w - off)) * size,
      k.y + (f.s[1] * u + f.c[1] * v + f.n[1] * (w - off)) * size
    ];
  }

  const bow = (k) => 0.1 + 0.46 * clamp(k.load / 11) * (34 / KITES[k.kite].flex);

  function points(k, f, size, t) {
    const shape = SHAPES[k.kite];
    const bend = bow(k);
    const limp = 1 - k.full;
    return shape.out.map(([u, v], i) => {
      const wave = i ? Math.sin(t * 21 + i * 1.9) * 0.1 * limp * (Math.abs(u) + 0.3) : 0;
      return place(k, f, size, u, v, -bend * u * u + wave);
    });
  }

  class Tail {
    constructor(k, size) {
      this.k = k;
      this.size = size;
      this.n = 13;
      this.p = null;
      this.f = {};
    }

    root() {
      const t = SHAPES[this.k.kite].tail;
      return place(this.k, frame(this.k, this.f), this.size, t[0], t[1]);
    }

    span() { return (tailOf(this.k) * 1.3 * (this.size / 1.9)) / (this.n - 1); }

    reset() {
      const r = this.root();
      const gap = this.span();
      this.p = [];
      for (let i = 0; i < this.n; i++) {
        const x = r[0] + i * gap * 0.86;
        const y = r[1] - i * gap * 0.5;
        this.p.push(x, y, x, y);
      }
    }

    step(dt, t) {
      if (tailOf(this.k) < 0.2) { this.p = null; return; }
      if (!this.p) this.reset();
      const { p, n, k } = this;
      const r = this.root();
      const gap = this.span();
      const hold = Math.exp(-3.2 * dt);
      const blow = near(dt, 0.32);
      for (let i = 1; i < n; i++) {
        const j = i * 4;
        const wave = Math.sin(t * 6.4 - i * 0.85) * 0.16 + Math.sin(t * 3.1 - i * 0.5 + 1) * 0.1;
        const wx = k.wx * 2 * dt;
        const wy = (k.wy + k.wx * wave) * 2 * dt;
        let vx = (p[j] - p[j + 2]) * hold;
        let vy = (p[j + 1] - p[j + 3]) * hold;
        vx += (wx - vx) * blow;
        vy += (wy - vy) * blow - 7.5 * dt * dt;
        p[j + 2] = p[j];
        p[j + 3] = p[j + 1];
        p[j] += vx;
        p[j + 1] += vy;
      }
      p[2] = p[0];
      p[3] = p[1];
      p[0] = r[0];
      p[1] = r[1];
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 1; i < n; i++) {
          const a = (i - 1) * 4;
          const b = i * 4;
          const dx = p[b] - p[a];
          const dy = p[b + 1] - p[a + 1];
          const d = Math.hypot(dx, dy) || 0.001;
          const e = (d - gap) / d;
          if (i === 1) { p[b] -= dx * e; p[b + 1] -= dy * e; } else {
            p[a] += dx * e * 0.35;
            p[a + 1] += dy * e * 0.35;
            p[b] -= dx * e * 0.65;
            p[b + 1] -= dy * e * 0.65;
          }
        }
      }
    }
  }

  class Strand {
    constructor(pts, { tie = -1, vx = 0, vy = 0, wind = 0 } = {}) {
      this.n = pts.length / 2;
      this.p = [];
      this.tie = tie;
      this.t = 0;
      this.gap = [];
      for (let i = 0; i < this.n; i++) {
        const x = pts[i * 2];
        const y = pts[i * 2 + 1];
        this.p.push(x, y, x - vx / 120, y - vy / 120);
        if (i) this.gap.push(Math.hypot(x - pts[i * 2 - 2], y - pts[i * 2 - 1]));
      }
      this.wind = wind;
    }

    step(dt, at) {
      this.t += dt;
      const { p, n } = this;
      const hold = Math.exp(-1.6 * dt);
      const blow = near(dt, 0.6);
      for (let i = 0; i < n; i++) {
        const j = i * 4;
        if (i === this.tie && at) { p[j + 2] = p[j]; p[j + 3] = p[j + 1]; p[j] = at.x; p[j + 1] = at.y; continue; }
        let vx = (p[j] - p[j + 2]) * hold;
        const vy = (p[j + 1] - p[j + 3]) * hold;
        vx += (this.wind * dt - vx) * blow;
        p[j + 2] = p[j];
        p[j + 3] = p[j + 1];
        p[j] += vx;
        p[j + 1] += vy - 9 * dt * dt + Math.sin(this.t * 5 + i * 0.9) * 0.0011;
      }
      for (let pass = 0; pass < 6; pass++) {
        for (let i = 1; i < n; i++) {
          const a = (i - 1) * 4;
          const b = i * 4;
          const dx = p[b] - p[a];
          const dy = p[b + 1] - p[a + 1];
          const d = Math.hypot(dx, dy) || 0.001;
          if (d <= this.gap[i - 1]) continue;
          const e = (d - this.gap[i - 1]) / d;
          const wa = i - 1 === this.tie ? 0 : i === this.tie ? 1 : 0.5;
          p[a] += dx * e * wa;
          p[a + 1] += dy * e * wa;
          p[b] -= dx * e * (1 - wa);
          p[b + 1] -= dy * e * (1 - wa);
        }
      }
    }
  }

  const slide = (v, t, drag) => (v * (1 - Math.exp(-drag * t))) / drag;

  function breakup(k, size, t, tail, seed = 7, hit = null) {
    const rnd = random(seed);
    const f = frame(k);
    const shape = SHAPES[k.kite];
    const out = points(k, f, size, t);
    const vx = k.vx * 0.9;
    const vy = k.vy * 0.9;
    const from = hit || { x: k.x, y: k.y };
    const bits = [];
    const drop = (x, y, w, pale, kick = 1) => {
      const dx = x - from.x;
      const dy = y - from.y;
      const r = Math.hypot(dx, dy) || 1;
      const push = lerp(1.6, 8.5, rnd() * rnd()) * kick;
      bits.push({
        x, y,
        vx: vx * lerp(0.6, 1.2, rnd()) + (dx / r) * push + (rnd() - 0.5) * 2.4,
        vy: vy * lerp(0.6, 1.2, rnd()) + (dy / r) * push + (rnd() - 0.5) * 2.4,
        size: w * lerp(0.7, 1.25, rnd()), wait: clamp(r / 5) * 0.12 + rnd() * 0.06, life: lerp(0.75, 1.45, rnd()), pale: pale || rnd() < 0.2
      });
    };
    const run = (a, b, gap, w, pale) => {
      const m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap));
      for (let i = 0; i < m; i++) { const u = (i + rnd()) / m; drop(lerp(a[0], b[0], u), lerp(a[1], b[1], u), w, pale); }
    };
    for (let i = 0; i < out.length; i++) run(out[i], out[(i + 1) % out.length], 0.13 * size, 0.17, false);
    for (const [a, b, c, d] of shape.spars) run(place(k, f, size, a, b), place(k, f, size, c, d), 0.17 * size, 0.14, true);
    run(place(k, f, size, shape.rib[0], shape.rib[1]), place(k, f, size, shape.rib[2], shape.rib[3]), 0.17 * size, 0.14, true);
    if (tail && tail.p) for (let i = 1; i < tail.n; i++) for (let j = 0; j < 2; j++) drop(lerp(tail.p[i * 4 - 4], tail.p[i * 4], j / 2), lerp(tail.p[i * 4 - 3], tail.p[i * 4 + 1], j / 2), 0.13, false, 0.3);
    const mid = [out.reduce((a, p) => a + p[0], 0) / out.length, out.reduce((a, p) => a + p[1], 0) / out.length];
    const panes = out.map((p, i) => {
      const q = out[(i + 1) % out.length];
      const cx = (p[0] + q[0] + mid[0]) / 3;
      const cy = (p[1] + q[1] + mid[1]) / 3;
      const dx = cx - mid[0];
      const dy = cy - mid[1];
      const r = Math.hypot(dx, dy) || 1;
      const push = lerp(2.2, 4.4, rnd());
      return {
        pts: [p, q, mid].map((v) => [v[0] - cx, v[1] - cy]), x: cx, y: cy,
        vx: vx + (dx / r) * push, vy: vy + (dy / r) * push + 0.8, spin: (rnd() - 0.5) * 3 + (i % 2 ? 1 : -1), wait: rnd() * 0.05
      };
    });
    return { bits, panes, t: 0 };
  }

  class Looks {
    constructor() {
      this.strands = [];
      this.breaks = [];
    }

    add(sim, k) { k.tail = new Tail(k, k.size); }

    step(sim, dt) {
      const { strands, breaks } = this;
      for (const k of sim.kites) if (!k.gone) k.tail.step(dt, sim.vt);
      for (const s of strands) s.step(dt, s.at());
      if (strands.length && strands[0].t > 5) strands.shift();
      for (const b of breaks) b.t += dt;
      if (breaks.length && breaks[0].t > 3) breaks.shift();
    }

    shatter(sim, k, hit) {
      const b = breakup(k, k.size, sim.vt, k.tail, sim.seed + sim.n, hit);
      b.tone = k.tone;
      b.gold = k.gold;
      this.breaks.push(b);
    }

    part(sim, k, u) {
      const pts = [];
      if (sim.thread) sim.thread(k, k.x, k.y, 28, pts); else Body.line(k, k.x, k.y, 28, pts);
      const m = clamp(Math.round(u * 28), 3, 25);
      const back = new Strand(pts.slice(0, (m + 1) * 2), { tie: 0, wind: k.wx * 0.8 });
      const loose = new Strand(pts.slice(m * 2), { tie: 28 - m, wind: k.wx * 1.5 });
      const { ax, ay } = k;
      back.at = () => ({ x: ax, y: ay });
      loose.at = () => (k.gone ? null : { x: k.x, y: k.y });
      back.tone = loose.tone = k.tone;
      this.strands.push(back, loose);
    }
  }

  window.WindFx = { SHAPES, bow, frame, place, points, breakup, slide, Looks, BREAK: 1.6 };
})();
