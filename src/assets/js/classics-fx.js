(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const span = (t, a, b) => clamp((t - a) / (b - a));
  const arc = (p) => Math.sin(Math.PI * clamp(p));

  function bezier(x1, y1, x2, y2) {
    const f = (a, b, s) => 3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (f(x1, x2, mid) < x) lo = mid; else hi = mid;
      }
      return f(y1, y2, (lo + hi) / 2);
    };
  }

  const ease = {
    step: bezier(0.42, 0, 0.3, 1),
    glide: bezier(0.42, 0, 0.2, 1),
    hop: bezier(0.3, 0.12, 0.6, 0.98),
    out: bezier(0.18, 0.75, 0.3, 1),
    inOut: bezier(0.4, 0, 0.2, 1),
    turn: bezier(0.4, 0.05, 0.45, 0.98)
  };

  function random(seed) {
    let a = seed;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  const Clock = {
    rate: 1,
    hold: false,
    live: new Set(),
    frame: 0,
    last: 0,
    add(one) {
      Clock.live.add(one);
      if (Clock.frame) return;
      Clock.last = performance.now();
      Clock.frame = requestAnimationFrame(Clock.tick);
    },
    tick(now) {
      const real = clamp(now - Clock.last, 0, 50);
      Clock.last = now;
      if (!Clock.hold) for (const one of [...Clock.live]) if (!one.beat(real * Clock.rate, real)) Clock.live.delete(one);
      Clock.frame = Clock.live.size ? requestAnimationFrame(Clock.tick) : 0;
    }
  };

  class Film {
    constructor() {
      this.t = 0;
      this.len = 0;
      this.parts = [];
      this.paints = [];
      this.cues = [];
      this.done = new Promise((go) => { this.go = go; });
    }
    part(from, dur, fn) {
      this.parts.push({ from, dur, fn });
      this.len = Math.max(this.len, from + dur);
      return this;
    }
    paint(from, dur, layer, fn) {
      this.paints.push({ from, dur, layer, fn });
      this.len = Math.max(this.len, from + dur);
      return this;
    }
    cue(at, fn) {
      this.cues.push({ at, fn });
      this.len = Math.max(this.len, at);
      return this;
    }
    wait(until) {
      this.len = Math.max(this.len, until);
      return this;
    }
    apply() {
      for (const p of this.parts) if (this.t >= p.from) p.fn(p.dur ? clamp((this.t - p.from) / p.dur) : 1, Math.min(p.dur, this.t - p.from));
    }
    ring() {
      if (!this.cues.length) return;
      const due = this.cues.filter((c) => c.at <= this.t);
      if (!due.length) return;
      this.cues = this.cues.filter((c) => c.at > this.t);
      due.forEach((c) => c.fn());
    }
    draw(c, layer) {
      for (const p of this.paints) if (p.layer === layer && this.t >= p.from && this.t < p.from + p.dur) p.fn(c, (this.t - p.from) / p.dur, this.t - p.from);
    }
  }

  window.ClassicsFx = {
    TAU, clamp, lerp, span, arc, ease, random, Clock, Film,
    still: () => calm.matches,
    pace(rate) { Clock.rate = rate; }
  };
})();
