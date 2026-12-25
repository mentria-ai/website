(() => {
  'use strict';
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const span = (t, a, b) => clamp((t - a) / (b - a));
  const query = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const calm = () => query.matches;

  function bezier(x1, y1, x2, y2) {
    const f = (a, b, s) => 3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2;
        if (f(x1, x2, mid) < x) lo = mid; else hi = mid;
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
      const step = clamp(now - Clock.last, 0, 100) * Clock.rate;
      Clock.last = now;
      const owners = new Set();
      for (const track of [...Clock.live]) {
        track.t += step;
        track.beat();
        if (track.owner) owners.add(track.owner);
        if (track.t >= track.len) track.end(true);
      }
      owners.forEach((o) => o.paint());
      Clock.frame = Clock.live.size ? requestAnimationFrame(Clock.tick) : 0;
    }
  };

  class Track {
    constructor(owner) {
      this.owner = owner;
      this.anims = [];
      this.beats = [];
      this.draws = [];
      this.tidy = [];
      this.t = 0;
      this.len = 1;
      this.over = false;
      this.done = new Promise((res) => { this.res = res; });
    }
    add(el, frames, options) {
      const a = el.animate(frames, { fill: 'backwards', ...options });
      a.playbackRate = Clock.rate;
      this.anims.push(a);
      this.len = Math.max(this.len, options.delay + options.duration);
    }
    move(el, frames, delay, duration, easing = CURVE.out) {
      if (!calm()) { this.add(el, frames, { delay, duration, easing }); return; }
      const list = frames.filter((f) => 'opacity' in f).map((f) => ({ opacity: f.opacity }));
      if (list.length < 2 || list.every((f) => f.opacity === list[0].opacity)) return;
      this.add(el, list, { delay: 0, duration: Math.min(duration, 160), easing });
    }
    film(el, duration, at) {
      const n = Math.max(2, Math.ceil(duration / 16));
      const frames = [];
      for (let i = 0; i <= n; i++) frames.push(at(duration * i / n));
      this.add(el, frames, { delay: 0, duration, easing: 'linear' });
    }
    at(ms, fn) {
      this.beats.push({ ms, fn });
      this.len = Math.max(this.len, ms);
    }
    draw(until, fn) {
      if (calm()) return;
      this.draws.push(fn);
      this.len = Math.max(this.len, until);
    }
    after(fn) { this.tidy.push(fn); }
    play() {
      if (this.owner) this.owner.tracks.add(this);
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
      if (this.owner) this.owner.tracks.delete(this);
      this.anims.forEach((a) => a.cancel());
      this.tidy.forEach((fn) => fn());
      this.res(whole);
    }
  }

  function wait(ms) {
    const track = new Track(null);
    track.len = ms;
    return track.play().done;
  }

  window.LudoFx = { clamp, lerp, span, ease, CURVE, random, calm, Clock, Track, wait };
})();
