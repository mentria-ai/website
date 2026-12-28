(() => {
  'use strict';
  const { clamp, lerp, ease, random, Body } = window.WindCore;
  const { THREADS } = window.WindGear;
  const { BREAK } = window.WindFx;
  const Art = window.WindArt;
  const { INK, MONO, TONE, ROOF, mix, rgba } = Art;
  const DARK = 'rgb(8,8,13)';
  const HUD = 940;
  const EDGE = 54;
  const near = (dt, tau) => 1 - Math.exp(-dt / tau);

  const STARS = (() => {
    const rnd = random(77);
    return Array.from({ length: 70 }, () => [rnd(), rnd() * 0.8, lerp(0.6, 1.3, rnd()), lerp(0.1, 0.5, rnd())]);
  })();

  function place(w, h, span) {
    const base = Math.min(w / span[0], h / span[1]);
    const wide = span[0] * base;
    return { base, x: (w - wide) / 2, w: wide };
  }

  class View {
    constructor(canvas, { words = {}, still = () => false } = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.words = words;
      this.calm = still;
      this.hud = true;
      this.hudAlpha = 0;
      this.veil = 0;
      this.cap = 2;
      this.lead = 0;
      this.lift = 0;
      this.pts = [];
      this.rnd = random(5);
      this.farScale = 0.72;
      this.air = Array.from({ length: 30 }, () => ({ x: 0, y: 0, on: false, a: 0, w: lerp(0.7, 1.3, this.rnd()) }));
    }

    get still() { return this.calm(); }

    size(w, h) {
      this.w = w;
      this.h = h;
      this.dpr = Math.min(window.devicePixelRatio || 1, this.cap);
      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);
      const c = this.ctx;
      const fade = (y0, y1, stops) => {
        const g = c.createLinearGradient(0, y0, 0, y1);
        for (const [at, color] of stops) g.addColorStop(at, color);
        return g;
      };
      this.sky = fade(0, h, [[0, '#07070d'], [0.34, '#0a0d19'], [0.55, '#121327'], [0.76, '#27183a'], [0.9, '#43203f'], [1, '#54283a']]);
      this.dusk = fade(h * 0.5, h, [[0, 'rgba(8,9,20,0)'], [1, 'rgba(8,9,20,.92)']]);
      this.shade = fade(0, 124, [[0, 'rgba(8,8,13,.86)'], [0.5, 'rgba(8,8,13,.55)'], [1, 'rgba(8,8,13,0)']]);
      this.wall = fade(h * 0.35, h, [[0, '#150f21'], [1, '#0a0810']]);
      this.horizon = h * 0.9;
      this.fit();
    }

    fit() {
      if (!this.sim || !this.w) return;
      this.win = place(this.w, this.h, this.sim.span);
      this.base = this.win.base;
      const wide = Math.min(HUD, this.w);
      this.left = (this.w - wide) / 2 + 18;
      this.right = (this.w + wide) / 2 - 18;
    }

    use(sim) {
      this.sim = sim;
      for (const q of this.air) q.on = false;
      this.fit();
    }

    camera(sim, alpha) {
      const z = lerp(sim.was.z, sim.cam.z, alpha);
      const cx = lerp(sim.was.x, sim.cam.x, alpha);
      const cy = lerp(sim.was.y, sim.cam.y, alpha);
      const ppm = this.ppm = this.base / z;
      const ox = this.ox = this.win.x + this.lead * this.w;
      this.k = clamp(ppm / 11, 0.72, 1.35);
      this.grow = sim.mode === 'climb' ? 1 : clamp(8.4 / ppm, 1, 1.45);
      this.fat = sim.mode === 'climb' ? 1 : 1.2;
      this.X = (x) => ox + (x - cx) * ppm;
      const floor = this.h - this.lift;
      this.Y = (y) => floor - (y - cy) * ppm;
      this.box = { x0: cx - ox / ppm, x1: cx + (this.w - ox) / ppm, y0: cy - this.lift / ppm, y1: cy + floor / ppm };
      this.cx = cx;
      this.cy = cy;
    }

    backdrop(sim, t) {
      const c = this.ctx;
      const { still, cx, cy } = this;
      c.globalAlpha = 1;
      c.fillStyle = this.sky;
      c.fillRect(0, 0, this.w, this.h);
      const high = sim.mode === 'climb' ? clamp(cy / 160) : 0;
      if (high > 0.01) {
        c.globalAlpha = high;
        c.fillStyle = this.dusk;
        c.fillRect(0, 0, this.w, this.h);
      }
      c.fillStyle = '#c9dcf2';
      for (const [x, y, d, a] of STARS) {
        c.globalAlpha = a * clamp(1.2 - y * (1.5 - high));
        c.fillRect(x * this.w, y * this.h, d, d);
      }
      c.globalAlpha = 1;
      Art.skyline(c, this, still ? 0 : cx, cy);
      Art.flock(c, this, still ? 0 : cx, cy, t, still);
    }

    streaks(sim, dt) {
      if (this.still) return;
      const c = this.ctx;
      const W = this.gale || (this.gale = {});
      const { x0, y0, x1, y1 } = this.box;
      const strong = [];
      const soft = [];
      for (const q of this.air) {
        if (!q.on || q.x > x1 + 4 || q.x < x0 - 8 || q.y < y0 - 6 || q.y > y1 + 6) {
          const first = !q.on;
          q.on = true;
          q.x = first || this.rnd() < 0.2 ? lerp(x0, x1, this.rnd()) : x0 - this.rnd() * 4;
          q.y = lerp(y0, y1, this.rnd());
          q.a = 0;
        }
        sim.wind.at(q.x, q.y, sim.t, W);
        const level = W.x / sim.wind.mean(q.y);
        q.x += W.x * dt;
        q.y += W.y * dt;
        const want = clamp((level - 0.72) * 0.34, 0, 0.12) + clamp((level - 1.12) * 1.15, 0, 0.42);
        q.a += (want - q.a) * near(dt || 0.016, 0.16);
        if (q.a < 0.01) continue;
        const len = W.x * 0.28 * lerp(0.7, 1.7, clamp(level - 0.8)) * q.w;
        const px = this.X(q.x);
        const py = this.Y(q.y);
        (q.a > 0.16 ? strong : soft).push(px, py, px - len * this.ppm, py + W.y * 0.28 * this.ppm, q.a);
      }
      c.lineCap = 'round';
      for (const [list, w] of [[soft, 1], [strong, 1.35]]) {
        c.lineWidth = w;
        c.strokeStyle = rgba(w > 1 ? mix(INK.cyan, INK.white, 0.55) : INK.white);
        for (let i = 0; i < list.length; i += 5) {
          c.globalAlpha = list[i + 4];
          c.beginPath();
          c.moveTo(list[i], list[i + 1]);
          c.lineTo(list[i + 2], list[i + 3]);
          c.stroke();
        }
      }
      c.globalAlpha = 1;
    }

    wings(sim) {
      if (sim.wings) return sim.wings;
      const r = random(sim.seed ^ 0x33c1);
      const list = [];
      const fill = (from, to) => {
        for (let x = from; x < to;) {
          const w = lerp(4.5, 9, r());
          list.push({ x0: x, x1: Math.min(to, x + w), y: lerp(-3.4, 0.6, r()), prop: null, seed: Math.floor(r() * 9e4) });
          x += w;
        }
      };
      fill(-230, sim.town[0].x0);
      fill(sim.town[sim.town.length - 1].x1, 300);
      return (sim.wings = list);
    }

    street(sim, t) {
      const c = this.ctx;
      const { box, still } = this;
      const low = box.y0 - 4;
      const all = sim.mode === 'climb' ? sim.town : sim.town.concat(this.wings(sim));
      const seen = all.filter((b) => b.x1 > box.x0 - 12 && b.x0 < box.x1 + 6);
      for (const b of seen) Art.face(c, this, b, low);
      for (const b of seen) if (b.seed % 4 === 1 && !b.prop && !b.home) Art.washing(c, this, b, t, still);
      for (const b of seen) Art.rim(c, this, b);
      for (const b of seen) Art.prop(c, this, b);
      for (const b of seen) if (b.wire) Art.wire(c, this, b.wire, still, t);
    }

    mark(sim) {
      if (!(sim.best > 0)) return;
      const c = this.ctx;
      const y = this.Y(sim.best);
      if (y < -30 || y > this.h + 30) return;
      const done = sim.passed;
      const t = done ? done.t : 0;
      const { x0, x1 } = this.box;
      const gap = 1.25;
      const r = 1.15 * this.k;
      c.fillStyle = rgba(INK.mint);
      for (let x = Math.ceil(x0 / gap) * gap; x < x1; x += gap) {
        let a = 0.55;
        let up = 0;
        let side = 0;
        if (done) {
          const off = x - done.x;
          const wait = Math.abs(off) * 0.03;
          const push = this.still ? 0 : ease.out(clamp((t - wait) / 1.1)) * Math.exp(-Math.abs(off) / 5);
          up = push * 2.4;
          side = Math.sign(off || 1) * push * 2.2;
          a = lerp(0.55 + 0.45 * Math.exp(-Math.abs(off) / 6) * ease.out(clamp((t - wait) / 0.15)), 0, ease.inOut(clamp((t - wait - 0.2) / 1)));
        }
        if (a <= 0.004) continue;
        c.globalAlpha = a;
        c.beginPath();
        c.arc(this.X(x + side), y - up * this.ppm, r, 0, 6.2832);
        c.fill();
      }
      const fade = done ? 1 - ease.inOut(clamp(t / 0.25)) : 1;
      if (fade > 0) {
        c.globalAlpha = 0.9 * fade;
        c.font = `500 11px ${MONO}`;
        c.textAlign = 'left';
        c.textBaseline = 'alphabetic';
        c.fillText(this.words.best, this.ox + 12, y - 8);
      }
      c.globalAlpha = 1;
    }

    loose(sim) {
      const c = this.ctx;
      for (const f of sim.loose) {
        if (this.X(f.x) < -40 || this.X(f.x - f.len) > this.w + 40) continue;
        const tone = TONE[f.tone];
        const pts = [];
        for (let i = 0; i <= 10; i++) pts.push(sim.dangle(f, i / 10));
        Art.poly(c, this, pts, false);
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.strokeStyle = rgba(INK.pink, 0.16);
        c.lineWidth = 6 * this.k;
        c.stroke();
        c.strokeStyle = rgba(INK.rose, 0.9);
        c.lineWidth = 1.2 * this.k;
        c.stroke();
        const a = 0.5 + (this.still ? 0 : Math.sin(f.t * 1.9 + f.seed) * 0.5);
        const cs = Math.cos(a) * 1.35;
        const sn = Math.sin(a) * 1.35;
        const wide = 0.5 + 0.4 * Math.abs(Math.sin(f.t * 0.9 + f.seed));
        const out = [[0, 1], [0.95, 0.2], [0, -1], [-0.95, 0.2]].map(([u, v]) => [f.x + u * wide * cs - v * sn, f.y + u * wide * sn + v * cs]);
        Art.poly(c, this, out, true);
        c.fillStyle = rgba(mix(INK.night, tone.glow, 0.3), 0.92);
        c.fill();
        c.strokeStyle = rgba(tone.glow, 0.2);
        c.lineWidth = 5 * this.k;
        c.stroke();
        c.strokeStyle = rgba(tone.core, 0.9);
        c.lineWidth = 1.4 * this.k;
        c.stroke();
        Art.poly(c, this, [out[0], out[2]], false);
        c.lineWidth = 0.9 * this.k;
        c.stroke();
      }
    }

    curtains() {
      const { win, ox } = this;
      if (win.x < win.w * 0.06) return;
      const c = this.ctx;
      const soft = Math.min(EDGE, win.w * 0.18);
      for (const [x, way] of [[ox, -1], [ox + win.w, 1]]) {
        const g = c.createLinearGradient(x, 0, x - way * soft, 0);
        g.addColorStop(0, 'rgba(8,8,13,.94)');
        g.addColorStop(1, 'rgba(8,8,13,0)');
        c.fillStyle = g;
        c.fillRect(way < 0 ? x : x - soft, 0, soft, this.h);
        c.fillStyle = 'rgba(8,8,13,.94)';
        c.fillRect(way < 0 ? 0 : x, 0, way < 0 ? x : this.w - x, this.h);
      }
    }

    shiver(sim, k) {
      const c = sim.touching;
      if (!c || this.still) return;
      const a = 0.05 * clamp(c.heat / 5);
      const n = this.pts.length / 2 - 1;
      const ex = -Math.sin(k.beta);
      const ey = Math.cos(k.beta);
      for (let i = 1; i < n; i++) {
        const w = a * Math.sin((i / n) * Math.PI) * Math.sin(sim.vt * 58 + i * 1.7);
        this.pts[i * 2] += ex * w;
        this.pts[i * 2 + 1] += ey * w;
      }
    }

    line(sim, k, x, y) {
      if (k.gone || k.state === 'free' || (sim.over && !sim.over.won && !sim.over.draw && k === sim.me && sim.over.kind !== 'wrap')) return;
      const c = this.ctx;
      if (sim.thread) sim.thread(k, x, y, 18, this.pts); else Body.line(k, x, y, 18, this.pts);
      this.shiver(sim, k);
      const thread = THREADS[k.thread];
      const top = sim.touching && (k === sim.me) === sim.touching.over;
      if (top) this.casing(sim.touching);
      Art.string(c, this, this.pts, Art.toneOf(k.tone, k.gold), k.load / Body.limit(k), {
        mine: k === sim.me, scars: k, dim: k.mind && k.mind.dead ? 0.45 : 1, alpha: 1 - clamp((k.leaving || 0) / 2.2),
        coat: sim.mode !== 'climb' && thread.coat && !k.tied ? 1 - thread.coat / k.d : 0
      });
    }

    casing(q) {
      const c = this.ctx;
      const { pts } = this;
      let at = 0;
      let best = Infinity;
      for (let i = 0; i < pts.length / 2; i++) { const d = Math.hypot(pts[i * 2] - q.x, pts[i * 2 + 1] - q.y); if (d < best) { best = d; at = i; } }
      const a = Math.max(0, at - 1);
      const b = Math.min(pts.length / 2 - 1, at + 1);
      const dx = pts[b * 2] - pts[a * 2];
      const dy = pts[b * 2 + 1] - pts[a * 2 + 1];
      const d = Math.hypot(dx, dy) || 1;
      const r = 7 / this.ppm;
      c.beginPath();
      c.moveTo(this.X(q.x - (dx / d) * r), this.Y(q.y - (dy / d) * r));
      c.lineTo(this.X(q.x + (dx / d) * r), this.Y(q.y + (dy / d) * r));
      c.lineCap = 'butt';
      c.strokeStyle = 'rgba(16,15,30,.95)';
      c.lineWidth = 7 * this.k;
      c.stroke();
    }

    contact(sim) {
      const q = sim.touching;
      if (!q) return;
      const c = this.ctx;
      const a = clamp(q.t / 0.08);
      const hot = clamp(q.heat / 6);
      const r = (0.9 + 2 * hot) * this.ppm * this.fat * this.grow;
      const x = this.X(q.x);
      const y = this.Y(q.y);
      c.globalAlpha = a * (0.25 + 0.6 * hot);
      c.drawImage(Art.glow('warm'), x - r, y - r, r * 2, r * 2);
      c.globalAlpha = a * (0.5 + 0.5 * hot);
      c.fillStyle = rgba(mix(INK.amber, INK.white, 0.35 + 0.4 * hot));
      c.beginPath();
      c.arc(x, y, (1.5 + 1.5 * hot) * this.k, 0, 6.2832);
      c.fill();
      c.globalAlpha = 1;
    }

    flyer(sim, k, alpha = 1) {
      const y = k.ay - (sim.mode === 'climb' ? 2.7 : 2.9);
      if (this.X(k.ax) < -60 || this.Y(y) < -60 || this.Y(k.ay) > this.h + 80) return;
      this.ctx.globalAlpha = alpha;
      Art.person(this.ctx, this, k.ax - 0.9, y, k.ax, k.ay, Art.toneOf(k.tone, 0), this.still ? 0 : -k.L * 0.42);
      this.ctx.globalAlpha = 1;
    }

    kite(sim, k, x, y) {
      if (k.gone) return;
      const c = this.ctx;
      const px = this.X(k.x);
      const py = this.Y(k.y);
      c.save();
      c.translate((x - k.x) * this.ppm, -(y - k.y) * this.ppm);
      if (k.basis) {
        const s = k.L < 20 ? 1 : clamp(46 / k.L, 0.66, 1.3);
        c.translate(px, py);
        c.scale(s, s);
        c.translate(-px, -py);
      }
      Art.kite(c, this, k, sim.vt, { alpha: (k.mind && k.mind.dead ? 0.6 : 1) * (1 - clamp((k.leaving || 0) / 2.2)), bridle: k.state !== 'wrap' });
      if (k.state === 'wrap') Art.wraps(c, this, k);
      c.restore();
    }

    choose(sim, t) {
      const { choice } = this;
      if (!choice || !sim.held) return;
      const c = this.ctx;
      const homes = sim.town.filter((b) => b.home);
      const mine = choice === 'up' ? homes[0] : homes[2];
      const other = choice === 'up' ? homes[2] : homes[0];
      for (const [b, a] of [[mine, 1], [other, 0.42]]) {
        const y = this.Y(b.y);
        c.beginPath();
        c.moveTo(this.X(b.x0 - 0.35), y);
        c.lineTo(this.X(b.x1 + 0.35), y);
        c.lineCap = 'round';
        c.strokeStyle = rgba(INK.cyan, 0.24 * a);
        c.lineWidth = 8 * this.k;
        c.stroke();
        c.strokeStyle = rgba(INK.pale, a);
        c.lineWidth = 2 * this.k;
        c.stroke();
      }
      const ghost = { ...sim.me, ax: choice === 'up' ? 8.4 : -sim.far, ay: other.y + 2.9, L: 0 };
      this.flyer(sim, ghost, 0.32);
      const { me } = sim;
      const foe = sim.rival;
      const reach = (ax, ay, deg, L, tone, a) => {
        const b = (deg * Math.PI) / 180;
        c.beginPath();
        c.moveTo(this.X(ax), this.Y(ay));
        c.lineTo(this.X(ax + Math.cos(b) * L), this.Y(ay + Math.sin(b) * L));
        const g = c.createLinearGradient(this.X(ax), this.Y(ay), this.X(ax + Math.cos(b) * L), this.Y(ay + Math.sin(b) * L));
        g.addColorStop(0, rgba(tone, a));
        g.addColorStop(0.72, rgba(tone, a));
        g.addColorStop(1, rgba(tone, 0));
        c.strokeStyle = g;
        c.lineWidth = 1.3;
        c.stroke();
      };
      c.setLineDash([3, 7]);
      c.lineCap = 'round';
      const up = choice === 'up';
      const lines = [() => reach(foe.ax, foe.ay, up ? 66 : 52, up ? 34 : 30, TONE[foe.tone].glow, 0.6), () => reach(me.ax, me.ay, up ? 45 : 76, up ? 44 : 26, INK.cyan, 0.75)];
      for (const draw of up ? lines : lines.reverse()) draw();
      c.setLineDash([]);
      this.wayOf(t);
    }

    wayOf(t) {
      const c = this.ctx;
      const y = this.h * 0.335;
      const drift = this.still ? 0 : Math.sin(t * 1.2) * 3;
      const x = this.ox + this.win.w / 2 + drift;
      c.globalAlpha = 0.85;
      c.fillStyle = c.strokeStyle = rgba(INK.muted);
      c.font = `500 12px ${MONO}`;
      c.textAlign = 'right';
      c.textBaseline = 'alphabetic';
      c.fillText(this.words.wind, x - 6, y + 4);
      c.beginPath();
      c.moveTo(x + 4, y);
      c.lineTo(x + 46, y);
      c.moveTo(x + 40, y - 5);
      c.lineTo(x + 46, y);
      c.lineTo(x + 40, y + 5);
      c.lineWidth = 1.4;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.stroke();
      c.globalAlpha = 1;
    }

    ledge(y, x0, x1, tone, a = 1) {
      const c = this.ctx;
      c.fillStyle = this.wall;
      c.fillRect(this.X(x0), this.Y(y), this.X(x1) - this.X(x0), this.h - this.Y(y) + 2);
      c.beginPath();
      c.moveTo(this.X(x0), this.h + 4);
      c.lineTo(this.X(x0), this.Y(y));
      c.lineTo(this.X(x1), this.Y(y));
      c.lineTo(this.X(x1), this.h + 4);
      c.lineCap = 'round';
      c.strokeStyle = rgba(INK.pink, 0.16 * a);
      c.lineWidth = 6 * this.k;
      c.stroke();
      c.strokeStyle = rgba(mix(INK.pink, ROOF, tone), 0.95 * a);
      c.lineWidth = 1.6 * this.k;
      c.stroke();
    }

    behind(sim, k, scale) {
      const c = this.ctx;
      const x = k.ax;
      const tone = Art.toneOf(k.tone, 0);
      const pull = this.still ? 0 : Math.sin(sim.vt * (k.hold ? 9 : 2)) * (k.hold ? 0.5 : 0.12);
      const P = (px, py) => [this.X(x + px * scale), this.Y(py * scale)];
      const go = (list) => list.forEach(([px, py], i) => { const q = P(px, py); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); });
      c.beginPath();
      go([[-1.5, -11], [-1.35, -8.6], [-1.5, -6.9], [-0.5, -6.1], [0.5, -6.1], [1.5, -6.9], [1.35, -8.6], [1.5, -11]]);
      c.closePath();
      c.fillStyle = 'rgba(14,11,24,.94)';
      c.fill();
      c.beginPath();
      go([[-1.5, -11], [-1.35, -8.6], [-1.5, -6.9], [-0.5, -6.1], [0.5, -6.1], [1.5, -6.9], [1.35, -8.6], [1.5, -11]]);
      go([[-1.45, -6.8], [-2, -4], [-0.2, -0.4 + pull]]);
      go([[1.45, -6.8], [1.75, -4.2], [0.25, -1.7 - pull]]);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.strokeStyle = rgba(tone.glow, 0.16);
      c.lineWidth = 8 * this.k * scale;
      c.stroke();
      c.strokeStyle = rgba(tone.core, 0.95);
      c.lineWidth = Math.max(1.3, 2.3 * this.k * scale);
      c.stroke();
      const head = P(0, -4.5);
      c.beginPath();
      c.arc(head[0], head[1], 0.95 * this.ppm * scale, 0, 6.2832);
      c.fillStyle = rgba(tone.core, 0.95);
      c.fill();
      c.lineWidth = 1.3 * this.k;
      const spool = P(-0.5, -0.7 - pull * 0.4);
      c.strokeRect(spool[0], spool[1], this.ppm * scale, 1.3 * this.ppm * scale);
    }

    rooftop(sim) {
      const { rival, me } = sim;
      const far = rival && sim.upwind;
      const { x0, x1 } = this.box;
      if (far) { this.ledge(-4.2, rival.ax - 5, rival.ax + 5, 0.75, 0.7); this.behind(sim, rival, 0.62); }
      this.ledge(-7.2, x0 - 2, x1 + 2, 0.35);
      this.behind(sim, me, 1);
      this.ledge(-10.9, x0 - 2, x1 + 2, 0.75, 0.6);
      if (rival && !far) this.behind(sim, rival, 1.3);
    }

    ring(sim) {
      const r = sim.ring;
      if (!r) return;
      const c = this.ctx;
      const lit = sim.lit || 0;
      c.beginPath();
      c.setLineDash([5, 6]);
      c.arc(this.X(r.x), this.Y(r.y), r.r * this.ppm, 0, 6.2832);
      c.strokeStyle = rgba(mix(INK.muted, INK.pale, 0.3 + 0.7 * lit), 0.55 + 0.4 * lit);
      c.lineWidth = 1.3;
      c.stroke();
      c.setLineDash([]);
    }

    notes(sim) {
      const c = this.ctx;
      const { win, ox } = this;
      for (const n of sim.notes) {
        const text = this.words[n.key];
        const a = ease.out(clamp(n.t / 0.16)) * (1 - ease.inOut(clamp((n.t - 1.5) / 0.6)));
        if (!text || a <= 0.01) continue;
        const up = this.still ? 0 : 1.6 * ease.out(clamp(n.t / 1.2));
        c.globalAlpha = a;
        c.font = `600 14px ${MONO}`;
        const half = c.measureText(text).width / 2 + 12;
        const x = clamp(this.X(n.x), Math.max(half, ox - 120 + half), Math.max(half, Math.min(this.w, ox + win.w + 120) - half));
        const y = clamp(this.Y(n.y + 2 + up), 150, this.h - 40);
        c.textAlign = 'center';
        c.textBaseline = 'alphabetic';
        c.lineJoin = 'round';
        c.lineWidth = 5;
        c.strokeStyle = '#0d0d18';
        c.strokeText(text, x, y);
        c.fillStyle = rgba(INK.white);
        c.fillText(text, x, y);
      }
      c.globalAlpha = 1;
    }

    readout(sim, a) {
      if (a <= 0.01) return;
      const c = this.ctx;
      const k = sim.me;
      const { words, left } = this;
      const gold = k.gold || 0;
      c.globalAlpha = a;
      c.fillStyle = this.shade;
      c.fillRect(0, 0, this.w, 124);
      c.textBaseline = 'alphabetic';
      c.textAlign = 'left';
      const lesson = sim.mode === 'lesson';
      const climb = sim.mode === 'climb';
      const main = lesson ? `${Math.floor(sim.done)}` : climb ? words.metres.replace('{n}', sim.score) : `${sim.streak + sim.score}`;
      c.font = `600 32px ${MONO}`;
      c.fillStyle = rgba(mix(INK.white, INK.mint, gold));
      c.fillText(main, left, 46);
      const wide = c.measureText(main).width;
      const beside = lesson ? words.goal : climb ? '' : words.streak;
      if (beside) {
        c.font = `500 13px ${MONO}`;
        c.fillStyle = rgba(INK.muted);
        c.fillText(beside, left + wide + 8, 45);
      }
      c.font = `500 12px ${MONO}`;
      c.fillStyle = rgba(gold > 0.5 ? INK.mint : INK.muted);
      const under = gold > 0.5 && !lesson ? words.fresh : words.under;
      if (under) c.fillText(under, left, 67);
      const span = 104;
      const x = this.right - span;
      this.gauge(k, x, 32, span);
      let y = 60;
      if (!climb && !k.tied) { this.reelOf(k, x, y, span); y += 26; }
      this.trace(sim, k, x, y, span);
      c.globalAlpha = 1;
    }

    gauge(k, x, y, span) {
      const c = this.ctx;
      const full = THREADS[k.thread].strength;
      const h = Art.heat(TONE.mine, k.load / Body.limit(k));
      c.font = `500 11px ${MONO}`;
      c.fillStyle = rgba(mix(INK.muted, h.core, h.p));
      c.fillText(k.state === 'free' ? this.words.gone : this.words.string, x, y);
      const by = y + 7;
      c.fillStyle = 'rgba(255,255,255,.14)';
      c.fillRect(x, by, span, 2);
      c.fillStyle = rgba(INK.pink, 0.75);
      c.fillRect(x + span * 0.8 * (1 - k.scar), by, span * 0.2 * (1 - k.scar), 2);
      c.fillStyle = rgba(h.core);
      c.fillRect(x, by - 0.5, span * clamp(k.load / full), 3);
      if (k.scar > 0.03) {
        c.fillStyle = 'rgba(8,8,13,.9)';
        c.fillRect(x + span * (1 - k.scar), by - 1, span * k.scar, 4);
        c.fillStyle = rgba(INK.pink, 0.35);
        for (let q = x + span * (1 - k.scar) + 1; q < x + span; q += 4) c.fillRect(q, by, 1.5, 2);
      }
      if (k.strain > 0.02) {
        c.fillStyle = rgba(INK.pink, 0.9);
        c.fillRect(x + span * (1 - k.strain), by + 5, span * k.strain, 1.5);
      }
    }

    reelOf(k, x, y, span) {
      const c = this.ctx;
      const left = clamp(1 - k.L / k.longest);
      const low = clamp((0.18 - left) / 0.14);
      c.fillStyle = rgba(mix(INK.muted, INK.rose, low));
      c.textAlign = 'left';
      c.fillText(this.words.line, x, y);
      c.textAlign = 'right';
      c.fillText(this.words.metres.replace('{n}', Math.round(left * k.longest)), x + span, y);
      c.textAlign = 'left';
      c.fillStyle = 'rgba(255,255,255,.14)';
      c.fillRect(x, y + 6, span, 2);
      c.fillStyle = rgba(mix(INK.cyan, INK.pink, low), 0.8);
      c.fillRect(x, y + 6, span * left, 2);
    }

    trace(sim, k, x, y, span) {
      const c = this.ctx;
      const W = this.gale || (this.gale = {});
      const now = Math.round((k.wx || 0) * 3.6);
      c.fillStyle = rgba(INK.muted);
      c.textAlign = 'left';
      c.fillText(this.words.wind, x, y);
      c.textAlign = 'right';
      c.fillStyle = rgba(mix(INK.muted, INK.white, 0.6));
      c.fillText(this.words.speed.replace('{n}', now), x + span, y);
      const h = 15;
      const base = y + 7 + h;
      const n = 24;
      const mean = sim.wind.mean(k.y);
      const past = 1.4;
      const ahead = 5.2;
      const px = sim.view === 'rear' ? 0 : k.x;
      const at = (i) => { sim.wind.at(px, k.y, sim.t - past + ((past + ahead) * i) / n, W); return base - clamp(W.x / mean / 1.9) * h; };
      const mid = (past / (past + ahead)) * n;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.beginPath();
      for (let i = 0; i <= n; i++) { const q = x + (span * i) / n; if (i) c.lineTo(q, at(i)); else c.moveTo(q, at(i)); }
      c.strokeStyle = rgba(INK.cyan, 0.55);
      c.lineWidth = 1.2;
      c.stroke();
      c.fillStyle = rgba(INK.pale);
      c.beginPath();
      c.arc(x + (span * mid) / n, at(mid), 2, 0, 6.2832);
      c.fill();
    }

    draw(alpha = 1, dt = 0) {
      const { sim } = this;
      if (!sim || !this.w) return;
      const c = this.ctx;
      this.camera(sim, alpha);
      const t = this.still ? 0 : sim.vt;
      const rear = sim.view === 'rear';
      const climb = sim.mode === 'climb';
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.backdrop(sim, t);
      if (!rear) { this.streaks(sim, dt); this.street(sim, t); }
      if (climb) { this.mark(sim); this.loose(sim); }
      if (this.choice) this.choose(sim, t);

      const { looks } = sim;
      if (looks) for (const s of looks.strands) Art.strand(c, this, s, 1 - ease.inOut(clamp((s.t - 1.3) / 1.2)));
      const spots = sim.kites.map((k) => ({ k, x: lerp(k.px, k.x, alpha), y: lerp(k.py, k.y, alpha) }));
      const top = sim.touching ? sim.touching.over : sim.upwind;
      const order = top ? spots.slice().reverse() : spots;
      for (const q of order) this.line(sim, q.k, q.x, q.y);
      this.contact(sim);
      if (rear) this.rooftop(sim);
      else for (const { k } of spots) if (!(k.leaving > 1.2)) this.flyer(sim, k);
      for (const q of spots) this.kite(sim, q.k, q.x, q.y);
      this.ring(sim);
      if (looks) for (const b of looks.breaks) if (b.t < BREAK + 0.3) Art.shards(c, this, b, this.still);
      if (climb) this.curtains();
      this.notes(sim);
      if (this.hud) this.readout(sim, this.hudAlpha);
      if (this.veil > 0) {
        c.globalAlpha = this.veil;
        c.fillStyle = DARK;
        c.fillRect(0, 0, this.w, this.h);
        c.globalAlpha = 1;
      }
    }
  }

  window.WindView = { View, place };
})();
