(() => {
  'use strict';
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const span = (t, a, b) => clamp((t - a) / (b - a));
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const QUICK = 140;

  function bezier(x1, y1, x2, y2) {
    const f = (a, b, s) => 3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2;
        if (f(x1, x2, mid) < x) lo = mid;
        else hi = mid;
      }
      return f(y1, y2, (lo + hi) / 2);
    };
  }
  const ease = { out: bezier(0.18, 0.75, 0.3, 1), inOut: bezier(0.4, 0, 0.2, 1) };
  const CURVE = { out: 'cubic-bezier(0.18, 0.75, 0.3, 1)', inOut: 'cubic-bezier(0.4, 0, 0.2, 1)' };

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
    live: new Set(),
    frame: 0,
    last: 0,
    pace(rate) {
      Clock.rate = rate;
      for (const track of Clock.live) track.anims.forEach((a) => { if (a.playState === 'running') a.updatePlaybackRate(rate); });
    },
    start(track) {
      Clock.live.add(track);
      if (Clock.frame) return;
      Clock.last = performance.now();
      Clock.frame = requestAnimationFrame(Clock.tick);
    },
    tick(now) {
      const step = Math.max(0, now - Clock.last) * Clock.rate;
      Clock.last = now;
      const owners = new Set();
      for (const track of [...Clock.live]) {
        track.t = track.t < 0 ? 0 : track.t + step;
        track.beat();
        owners.add(track.owner);
        if (track.t >= track.len) track.end(true);
      }
      owners.forEach((o) => o.paint());
      Clock.frame = Clock.live.size ? requestAnimationFrame(Clock.tick) : 0;
    }
  };

  const wait = (ms) => new Promise((done) => {
    let gone = 0;
    let last = performance.now();
    const tick = (now) => {
      gone += Math.max(0, now - last) * Clock.rate;
      last = now;
      if (gone >= ms) done();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  class Track {
    constructor(owner) {
      this.owner = owner;
      this.anims = [];
      this.beats = [];
      this.draws = [];
      this.tidy = [];
      this.t = -1;
      this.len = 1;
      this.over = false;
      this.done = new Promise((res) => { this.res = res; });
    }
    move(el, frames, delay, duration, easing = CURVE.out, pseudoElement) {
      if (!el) return;
      let list = frames;
      let from = delay;
      let long = duration;
      if (calm.matches) {
        list = frames.filter((f) => 'opacity' in f).map((f) => ({ opacity: f.opacity }));
        if (list.length < 2 || list.every((f) => f.opacity === list[0].opacity)) return;
        from = 0;
        long = Math.min(duration, QUICK);
      }
      const a = el.animate(list, { delay: from, duration: long, easing, fill: 'backwards', ...(pseudoElement ? { pseudoElement } : {}) });
      a.playbackRate = Clock.rate;
      this.anims.push(a);
      this.len = Math.max(this.len, from + long);
    }
    at(ms, fn) {
      this.beats.push({ ms, fn });
      this.len = Math.max(this.len, ms);
    }
    draw(until, fn) {
      if (calm.matches) return;
      this.draws.push(fn);
      this.len = Math.max(this.len, until);
    }
    after(fn) { this.tidy.push(fn); }
    play() {
      if (document.hidden) { this.end(false); return this; }
      this.owner.tracks.add(this);
      this.owner.paint();
      Clock.start(this);
      return this;
    }
    beat() {
      const due = this.beats.filter((b) => b.ms <= this.t);
      if (!due.length) return;
      this.beats = this.beats.filter((b) => b.ms > this.t);
      due.forEach((b) => b.fn());
    }
    end(whole) {
      if (this.over) return;
      this.over = true;
      Clock.live.delete(this);
      this.owner.tracks.delete(this);
      if (!whole) this.anims.forEach((a) => a.cancel());
      this.tidy.forEach((fn) => fn());
      this.res(whole);
    }
  }

  class Stage {
    constructor() {
      this.canvas = document.createElement('canvas');
      this.canvas.setAttribute('aria-hidden', 'true');
      this.pen = this.canvas.getContext('2d');
      this.tracks = new Set();
      this.inked = false;
    }
    stop() {
      [...this.tracks].forEach((t) => t.end(false));
      this.paint();
    }
    busy() { return this.tracks.size > 0; }
    paint() {
      const jobs = [...this.tracks].filter((t) => t.draws.length);
      const { canvas, pen } = this;
      if (!jobs.length) {
        if (!this.inked) return;
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.clearRect(0, 0, canvas.width, canvas.height);
        canvas.style.display = 'none';
        this.inked = false;
        return;
      }
      const { w, h, unit, pad } = this.room();
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1500000 / (w * h)));
      const cw = Math.round(w * ratio);
      const ch = Math.round(h * ratio);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      if (!this.inked) canvas.style.display = 'block';
      this.inked = true;
      const k = unit * ratio;
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, cw, ch);
      pen.setTransform(k, 0, 0, k, pad * ratio, pad * ratio);
      for (const t of jobs) for (const fn of t.draws) {
        pen.globalAlpha = 1;
        fn(pen, Math.max(0, t.t));
      }
      pen.globalAlpha = 1;
    }
  }

  function rise(el) {
    const a = el.animate(calm.matches ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: calm.matches ? 160 : 300, easing: CURVE.out });
    a.playbackRate = Clock.rate;
  }

  window.SudokuFx = { clamp, lerp, span, ease, CURVE, QUICK, random, calm, Clock, Track, Stage, wait, rise };
})();
