(() => {
  'use strict';
  const { random } = window.SolitaireModel;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const span = (t, a, b) => clamp((t - a) / (b - a));
  const quiet = window.matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => quiet.matches;

  function bezier(x1, y1, x2, y2) {
    const f = (a, b, s) => 3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s;
    const STEPS = 240;
    const table = Float64Array.from({ length: STEPS + 1 }, (_, k) => {
      const x = k / STEPS;
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (f(x1, x2, mid) < x) lo = mid; else hi = mid;
      }
      return f(y1, y2, (lo + hi) / 2);
    });
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      const at = Math.floor(x * STEPS);
      return table[at] + (table[at + 1] - table[at]) * (x * STEPS - at);
    };
  }

  const SHAPE = { carry: [0.34, 0.04, 0.16, 1], settle: [0.2, 0.7, 0.25, 1], heavy: [0.5, 0, 0.18, 1], even: [0.4, 0, 0.3, 1] };
  const CURVE = {};
  const ease = {};
  for (const k in SHAPE) { CURVE[k] = `cubic-bezier(${SHAPE[k]})`; ease[k] = bezier(...SHAPE[k]); }

  const live = new Set();
  const jobs = new Set();
  let rate = 1;
  let frame = 0;
  let timer = 0;
  let last = 0;

  function play(el, frames, { delay = 0, dur = 200, curve = 'carry', pseudo, owner } = {}) {
    const options = { delay, duration: Math.max(1, dur), easing: CURVE[curve] || curve, fill: 'backwards' };
    if (pseudo) options.pseudoElement = pseudo;
    const a = el.animate(frames, options);
    a.playbackRate = rate;
    a.owner = owner;
    live.add(a);
    a.onfinish = a.oncancel = () => live.delete(a);
    return a;
  }

  function cancel(a) {
    if (!a) return;
    live.delete(a);
    a.cancel();
  }

  const since = () => (performance.now() - last) * rate;

  function schedule() {
    clearTimeout(timer);
    timer = 0;
    const drawing = rate && [...jobs].some((j) => j.draw);
    if (!drawing) {
      cancelAnimationFrame(frame);
      frame = 0;
      if (rate && jobs.size) timer = setTimeout(tick, Math.max(0, (Math.min(...[...jobs].map((j) => j.ms - j.t)) - since()) / rate));
    } else if (!frame) frame = requestAnimationFrame(tick);
  }

  function run(ms) {
    const owners = new Set();
    for (const j of [...jobs]) {
      if (!jobs.has(j)) continue;
      j.t += ms;
      if (j.draw) { j.draw(clamp(j.t, 0, j.ms), ms); owners.add(j.owner); }
      if (j.t < j.ms) continue;
      jobs.delete(j);
      if (j.done) j.done();
      owners.add(j.owner);
    }
    owners.forEach((o) => { if (o && o.paint) o.paint(); });
  }

  function tick() {
    frame = 0;
    timer = 0;
    const ms = since();
    last = performance.now();
    run(ms);
    schedule();
  }

  function add(job) {
    if (!jobs.size) last = performance.now();
    jobs.add({ t: -since(), ...job });
    schedule();
  }
  const after = (ms, done, owner) => add({ ms, done, owner });
  const draw = (ms, fn, owner, done) => add({ ms, draw: fn, owner, done });
  const wait = (ms, owner) => new Promise((done) => { after(ms, done, owner); });

  function drop(owner) {
    for (const j of [...jobs]) if (j.owner === owner) jobs.delete(j);
    for (const a of [...live]) if (a.owner === owner) cancel(a);
    if (owner && owner.paint) owner.paint();
    schedule();
  }

  const busy = () => jobs.size + live.size;

  function pace(to) {
    const ms = since();
    jobs.forEach((j) => { j.t += ms; });
    last = performance.now();
    rate = to;
    for (const a of live) a.updatePlaybackRate(to);
    schedule();
  }

  function step(ms) {
    for (let left = ms; left > 0; left -= 8) {
      const d = Math.min(8, left);
      for (const a of [...live]) {
        const end = a.effect.getComputedTiming().endTime;
        const t = Number(a.currentTime || 0) + d;
        if (t >= end) { a.playbackRate = 1; a.finish(); live.delete(a); } else a.currentTime = t;
      }
      run(d);
    }
  }

  const COLS = 4;
  const ROWS = 6;
  const PALE = '#eef2f5';

  class Light {
    constructor(host, tone) {
      this.host = host;
      this.tone = tone;
      this.el = document.createElement('canvas');
      this.el.className = 'sol-light';
      this.el.setAttribute('aria-hidden', 'true');
      this.items = new Set();
      this.serial = 1;
      host.append(this.el);
    }
    size(w, h) {
      this.k = Math.min(2, window.devicePixelRatio || 1);
      this.el.width = Math.round(w * this.k);
      this.el.height = Math.round(h * this.k);
    }
    add(delay, dur, fn) {
      const item = { u: -1, fn };
      this.items.add(item);
      draw(delay + dur, (t) => { item.u = t < delay ? -1 : (t - delay) / dur; }, this, () => { this.items.delete(item); });
    }
    clear() {
      this.items.clear();
      drop(this);
    }
    paint() {
      const on = [...this.items].some((i) => i.u >= 0);
      if (!on && !this.lit) return;
      const c = this.el.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, this.el.width, this.el.height);
      this.lit = on;
      this.el.style.display = on ? 'block' : 'none';
      if (!on) return;
      c.setTransform(this.k, 0, 0, this.k, 0, 0);
      for (const i of this.items) if (i.u >= 0) i.fn(c, i.u);
      c.globalAlpha = 1;
    }
    paper() { return this.host.dataset.look === 'paper'; }

    land(box, s, delay, strong = 1) {
      const tone = this.tone(s);
      const next = random(this.serial++);
      const { x, y, w, h } = box;
      const bits = Array.from({ length: 16 }, (_, i) => {
        const side = i % 4;
        const p = next();
        return {
          x: side === 0 ? x : side === 1 ? x + w : x + w * p,
          y: side === 2 ? y : side === 3 ? y + h : y + h * p,
          dx: (side === 0 ? -1 : side === 1 ? 1 : (next() - 0.5) * 0.4) * w * lerp(0.08, 0.26, next()),
          dy: (side === 2 ? -1 : side === 3 ? 0.6 : -0.3) * w * lerp(0.06, 0.24, next()),
          k: w * lerp(0.035, 0.06, next()),
          wait: next() * 0.2
        };
      });
      this.add(delay, 560, (c, u) => {
        const glow = (1 - ease.even(u)) * strong;
        c.strokeStyle = tone.light;
        for (const [pen, a] of [[w * 0.16, 0.1], [w * 0.09, 0.18], [w * 0.035, 0.7]]) {
          c.globalAlpha = a * glow;
          c.lineWidth = pen;
          c.beginPath();
          c.roundRect(x, y, w, h, w * 0.09 + 1);
          c.stroke();
        }
        c.fillStyle = tone.light;
        for (const b of bits) {
          const p = span(u, b.wait, 1);
          const go = ease.settle(p);
          c.globalAlpha = (1 - p) * 0.85 * strong * clamp(p * 8);
          c.fillRect(b.x + b.dx * go - b.k / 2, b.y + b.dy * go - b.k / 2, b.k, b.k);
        }
      });
    }

    tiles(box, cols = COLS, rows = ROWS) {
      const cw = box.w / cols;
      const ch = box.h / rows;
      const next = random(this.serial++);
      const out = [];
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const rim = i === 0 || j === 0 || (cols > 2 && i === cols - 1) || j === rows - 1;
          out.push({ x: box.x + cw * (i + 0.5), y: box.y + ch * (j + 0.5), w: cw, h: ch, i, j, a: rim ? 0.92 : 0.5, r: next(), q: next(), z: next() });
        }
      }
      return out;
    }

    fade(box, s, delay, dur = 950, cols = COLS, rows = ROWS) {
      const tone = this.tone(s);
      const paper = this.paper();
      const list = this.tiles(box, cols, rows);
      this.add(delay, dur, (c, u) => {
        for (const t of list) {
          const wait = t.r * 0.26 + (t.j / rows) * 0.12;
          const p = span(u, wait, wait + 0.62);
          const go = ease.settle(p);
          const a = t.a * 0.78 * (1 - ease.even(p)) * clamp(u * 9);
          if (a <= 0.01) continue;
          const k = lerp(0.92, 0.42, go);
          const w = t.w * k;
          const h = lerp(t.h, t.w, go) * k;
          c.globalAlpha = a;
          c.fillStyle = paper && p < 0.12 ? PALE : tone.light;
          c.fillRect(t.x + (t.q - 0.5) * box.h * 0.36 * go - w / 2, t.y - box.h * lerp(0.12, 0.6, t.z) * go - h / 2, w, h);
        }
      });
    }

    carry(from, to, s, delay, dur = 620) {
      const tone = this.tone(s);
      const paper = this.paper();
      const list = this.tiles(from);
      const bend = (to.x - from.x) * 0.1;
      this.add(delay, dur, (c, u) => {
        for (const t of list) {
          const wait = t.r * 0.24;
          const p = ease.heavy(span(u, wait, wait + 0.74));
          const swell = Math.sin(Math.PI * p);
          const tx = to.x + (t.i + 0.5) * (to.w / COLS);
          const ty = to.y + (t.j + 0.5) * (to.h / ROWS);
          const k = lerp(0.92, 0.5, clamp(swell * 1.4));
          const w = lerp(t.w, to.w / COLS, p) * k;
          const h = lerp(lerp(t.h, to.h / ROWS, p), t.w, clamp(swell * 1.4)) * k;
          c.globalAlpha = t.a * 0.7 * (1 - span(p, 0.72, 1) * 0.9) * (1 - span(u, 0.9, 1)) * clamp(u * 10);
          c.fillStyle = paper && u < 0.12 ? PALE : tone.light;
          c.fillRect(lerp(t.x, tx, p) + (t.q - 0.5) * from.w * 0.8 * swell - w / 2, lerp(t.y, ty, p) + ((t.z - 0.5) * from.h * 0.35 - Math.abs(bend) * 0.4) * swell - h / 2, w, h);
        }
      });
    }
  }

  window.SolitaireFx = { clamp, lerp, span, calm, ease, play, cancel, after, draw, drop, busy, pace, step, wait, live, jobs, Light };
})();
