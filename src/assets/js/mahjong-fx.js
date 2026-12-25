(() => {
  'use strict';
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const span = (t, a, b) => clamp((t - a) / (b - a));
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  const ease = {
    line: (p) => p,
    soft: (p) => p * p * (3 - 2 * p),
    out: (p) => 1 - (1 - p) ** 3,
    glide: (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2)
  };
  const swell = (t, rise, hold, fall) => ease.soft(span(t, 0, rise)) * (1 - ease.soft(span(t, rise + hold, rise + hold + fall)));

  const Clock = {
    rate: 1,
    held: false,
    jobs: new Set(),
    dirty: new Set(),
    frame: 0,
    last: 0,
    wake() {
      if (Clock.frame || Clock.held) return;
      Clock.last = 0;
      Clock.frame = requestAnimationFrame(Clock.tick);
    },
    tick(now) {
      Clock.frame = 0;
      const step = Clock.last ? Math.min(100, now - Clock.last) : 0;
      Clock.last = now;
      if (Clock.jobs.size) Clock.advance(step * Clock.rate);
      else Clock.flush();
      if ((Clock.jobs.size || Clock.dirty.size) && !Clock.frame && !Clock.held) Clock.frame = requestAnimationFrame(Clock.tick);
    },
    advance(ms) {
      for (const job of [...Clock.jobs]) {
        if (!Clock.jobs.has(job)) continue;
        job.t += ms;
        const t = job.t - job.delay;
        Clock.dirty.add(job.owner);
        if (t < 0) continue;
        if (!job.begun) { job.begun = true; if (job.start) job.start(); }
        if (job.fn) job.fn(job.len ? job.ease(clamp(t / job.len)) : 1, Math.min(t, job.len));
        if (t >= job.len) { Clock.jobs.delete(job); if (job.end) job.end(true); }
      }
      Clock.flush();
    },
    flush() {
      const list = [...Clock.dirty];
      Clock.dirty.clear();
      list.forEach((o) => o.paint());
    },
    touch(owner) { Clock.dirty.add(owner); Clock.wake(); },
    run(owner, o) {
      const job = { owner, t: 0, delay: 0, len: 0, ease: ease.line, ...o };
      if (job.id) Clock.drop(owner, job.id);
      Clock.jobs.add(job);
      Clock.wake();
      return job;
    },
    tween(owner, obj, key, to, len, o = {}) {
      let from = obj[key];
      const id = `${o.name || obj.id}:${key}`;
      Clock.drop(owner, id);
      if (from === to && !o.delay) return null;
      return Clock.run(owner, { ease: ease.out, ...o, id, len, start: () => { from = obj[key]; }, fn: (p) => { obj[key] = lerp(from, to, p); } });
    },
    drop(owner, id) { for (const job of Clock.jobs) if (job.owner === owner && job.id === id) Clock.jobs.delete(job); },
    wait(owner, ms) { return new Promise((done) => Clock.run(owner, { delay: ms, end: done })); },
    clear(owner) { for (const job of [...Clock.jobs]) if (job.owner === owner) { Clock.jobs.delete(job); if (job.end) job.end(false); } },
    pace(rate) { Clock.rate = rate; },
    hold(on) {
      Clock.held = on;
      if (on) { cancelAnimationFrame(Clock.frame); Clock.frame = 0; } else Clock.wake();
    }
  };

  const TIME = { crack: 780, gather: 520, mix: 1000, win: 2300 };

  function shards(cells, { W, H, cols, rows, from, to, rnd }) {
    const far = Math.hypot(to.x - from.x, to.y - from.y);
    const ux = far ? (to.x - from.x) / far : 0;
    const uy = far ? (to.y - from.y) / far : 0;
    const pull = Math.min(far * 0.42, W * 1.25);
    return cells.map((c) => {
      const ox = (c.x + 0.5) / cols - 0.5;
      const oy = (c.y + 0.5) / rows - 0.5;
      const lead = 0.5 - (ox * ux + oy * uy) * 0.7;
      return {
        c,
        x: from.x + (ox + 0.5) * W,
        y: from.y + (oy + 0.5) * H,
        dx: ux * pull * lerp(0.3, 1, rnd()) + ox * W * lerp(0.3, 1.1, rnd()) + (rnd() - 0.5) * W * 0.18,
        dy: uy * pull * lerp(0.3, 1, rnd()) + oy * H * lerp(0.2, 0.7, rnd()) - H * lerp(0.03, 0.2, rnd()),
        wait: 60 + lead * 110 + rnd() * 70,
        life: lerp(330, 540, rnd()),
        size: lerp(0.5, 0.82, rnd()) * (c.rim ? 0.62 : 1),
        pale: !c.rim && rnd() < 0.14
      };
    });
  }

  const rise = (el) => el.animate(calm.matches ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: calm.matches ? 180 : 300, easing: 'cubic-bezier(0.18, 0.75, 0.3, 1)' });

  window.MahjongFx = { clamp, lerp, span, ease, swell, calm, Clock, TIME, shards, rise };
})();
