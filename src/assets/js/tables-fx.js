(() => {
  'use strict';
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const span = (t, a, b) => clamp((t - a) / (b - a));
  const arc = (p) => Math.sin(Math.PI * clamp(p));
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => media.matches;

  function bezier(x1, y1, x2, y2) {
    const f = (a, b, s) => 3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s;
    const table = new Float32Array(257);
    for (let k = 0; k <= 256; k++) {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (f(x1, x2, mid) < k / 256) lo = mid; else hi = mid;
      }
      table[k] = f(y1, y2, (lo + hi) / 2);
    }
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      const i = Math.floor(x * 256);
      return lerp(table[i], table[i + 1], x * 256 - i);
    };
  }

  const ease = {
    out: bezier(0.18, 0.75, 0.3, 1),
    inOut: bezier(0.4, 0, 0.2, 1),
    glide: bezier(0.42, 0, 0.2, 1),
    set: bezier(0.45, 0.05, 0.35, 1),
    press: bezier(0.5, 0, 0.75, 0.6),
    in: bezier(0.5, 0, 0.8, 0.5)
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

  const Clock = {
    rate: 1,
    held: false,
    jobs: new Set(),
    dirty: new Set(),
    frame: 0,
    last: 0,
    wake() {
      if (Clock.frame) return;
      Clock.last = performance.now();
      Clock.frame = requestAnimationFrame(Clock.tick);
    },
    touch(owner) {
      Clock.dirty.add(owner);
      Clock.wake();
    },
    tick(now) {
      Clock.frame = -1;
      const step = Clock.held ? 0 : clamp(now - Clock.last, 0, 60) * Clock.rate;
      Clock.last = now;
      Clock.advance(step);
      Clock.frame = (Clock.jobs.size && !Clock.held) || Clock.dirty.size ? requestAnimationFrame(Clock.tick) : 0;
    },
    advance(step) {
      if (step > 0) {
        for (const job of [...Clock.jobs]) {
          if (!Clock.jobs.has(job)) continue;
          job.t += step;
          if (job.t >= job.dur) job.end(true);
          else job.draw(job.t);
          if (job.owner) Clock.dirty.add(job.owner);
        }
      }
      const list = [...Clock.dirty];
      Clock.dirty.clear();
      list.forEach((o) => o.paint());
    },
    hold(on) {
      Clock.held = on;
      if (!on) Clock.wake();
    },
    drop(owner) {
      owner.gen = (owner.gen || 0) + 1;
      for (const job of [...Clock.jobs]) if (job.owner === owner) job.end(false);
    },
    busy: (owner) => [...Clock.jobs].some((job) => job.owner === owner)
  };

  function run(owner, dur, draw, done) {
    return new Promise((res) => {
      const job = {
        owner, t: 0, dur: Math.max(1, dur),
        draw: draw || (() => {}),
        end(whole) {
          if (!Clock.jobs.delete(job)) return;
          if (whole && draw) draw(job.dur);
          if (done) done(whole);
          if (owner) Clock.touch(owner);
          res(whole);
        }
      };
      Clock.jobs.add(job);
      job.draw(0);
      if (owner) Clock.dirty.add(owner);
      Clock.wake();
    });
  }

  const wait = (ms, owner = null) => run(owner, ms);

  window.TablesFx = { clamp, lerp, span, arc, ease, random, calm, Clock, run, wait };
})();
