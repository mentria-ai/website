(() => {
  'use strict';
  const { SIZE, RULE, TIME, TAU, wrap, clamp } = window.RingModel;
  const { TONE, toneOf, ease, span, lerp, sector, glyph, brickSprite, whiteSprite, light, cuts, sheet } = window.RingArt;
  const { calm } = window.RingFx;

  const GLOW = [[9, 0.014], [8, 0.016], [7, 0.02], [6, 0.024], [5, 0.028], [4.1, 0.034], [3.2, 0.042], [2.4, 0.054], [1.6, 0.07], [0.8, 0.1]];

  const RATE = Math.PI / 250;
  const TAP = { slip: 10, long: 500 };

  function place(w, h, thumb) {
    const tall = thumb && h > w;
    const reach = Math.min(w, h) / 2;
    const scale = reach / (SIZE.edge + (tall ? 0 : 5));
    const cy = tall ? reach + Math.min((h - w) * 0.16, 44) : h / 2;
    return { scale, cx: w / 2, cy, spare: h - cy - reach };
  }

  class Slide {
    constructor({ turn, tap }) {
      this.turn = turn;
      this.tap = tap;
      this.fingers = new Map();
    }

    held() { return this.fingers.size > 0; }

    clear() { this.fingers.clear(); }

    down(id, x, y, t) { this.fingers.set(id, { x, x0: x, y0: y, t, far: 0 }); }

    move(id, x, y) {
      const f = this.fingers.get(id);
      if (!f) return;
      const dx = x - f.x;
      f.x = x;
      f.far = Math.max(f.far, Math.hypot(x - f.x0, y - f.y0));
      if (dx && id === [...this.fingers.keys()].pop()) this.turn(-dx * RATE);
    }

    up(id, x, y, t) {
      const f = this.fingers.get(id);
      if (!f) return;
      this.move(id, x, y);
      this.fingers.delete(id);
      if (f.far < TAP.slip && t - f.t < TAP.long) this.tap();
    }

    drop(id) { this.fingers.delete(id); }
  }

  class Painter {
    constructor(canvas, words) {
      this.canvas = canvas;
      this.g = canvas.getContext('2d', { alpha: false });
      this.words = words;
      this.sprites = new Map();
      this.marks = new Map();
      this.w = 0;
      this.h = 0;
      this.hub = 0;
      this.word = null;
      this.lamps = [1, 1, 1];
      this.showLanding = true;
      this.arcDim = 1;
    }

    reset() {
      Object.assign(this, { word: null, next: null, after: false, hub: 0, arcDim: 1, lamps: [1, 1, 1] });
      this.marks.clear();
    }

    size(w, h, thumb) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (!w || !h || (w === this.w && h === this.h && dpr === this.dpr && thumb === this.thumb)) return false;
      this.w = w;
      this.h = h;
      this.dpr = dpr;
      this.thumb = thumb;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      Object.assign(this, place(w, h, thumb));
      this.px = this.scale * dpr;
      this.ox = this.cx * dpr;
      this.oy = this.cy * dpr;
      this.bake = this.scale * Math.max(dpr, 2);
      this.sprites.clear();
      this.g.imageSmoothingQuality = 'high';
      this.back = this.ground();
      return true;
    }

    ground() {
      const s = sheet(this.canvas.width, this.canvas.height);
      const g = s.getContext('2d', { alpha: false });
      g.fillStyle = '#070809';
      g.fillRect(0, 0, s.width, s.height);
      g.setTransform(this.px, 0, 0, this.px, this.ox, this.oy);
      const f = g.createRadialGradient(0, 0, 0, 0, 0, SIZE.face + SIZE.band);
      f.addColorStop(0, '#0e1216');
      f.addColorStop(0.7, '#0a0d0f');
      f.addColorStop(1, '#08090b');
      g.fillStyle = f;
      g.beginPath();
      g.arc(0, 0, SIZE.face + SIZE.band, 0, TAU);
      g.fill();
      const hair = 1 / this.scale;
      g.strokeStyle = '#e2f4ff';
      g.lineWidth = hair;
      for (const [r, a] of [[127, 0.05], [152, 0.036], [182, 0.026], [217, 0.018], [257, 0.012]]) {
        g.globalAlpha = a;
        g.beginPath();
        g.arc(0, 0, r, 0, TAU);
        g.stroke();
      }
      g.globalAlpha = 0.13;
      g.beginPath();
      g.arc(0, 0, SIZE.face + SIZE.band / 2, 0, TAU);
      g.stroke();
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * TAU;
        const far = i % 6 === 0;
        g.globalAlpha = far ? 0.2 : 0.1;
        g.beginPath();
        g.moveTo(Math.cos(a) * 104.4, Math.sin(a) * 104.4);
        g.lineTo(Math.cos(a) * (far ? 106.4 : 105.4), Math.sin(a) * (far ? 106.4 : 105.4));
        g.stroke();
      }
      return s;
    }

    at(x, y, a, k = 1) {
      const c = Math.cos(a) * this.px * k;
      const s = Math.sin(a) * this.px * k;
      this.g.setTransform(c, s, -s, c, this.ox + x * this.px, this.oy + y * this.px);
    }

    sprite(brick, tone) {
      const { ring } = brick;
      const key = `${ring.r0}.${ring.r1}.${ring.n}.${tone}.${brick.max}.${brick.gift}`;
      let s = this.sprites.get(key);
      if (!s) this.sprites.set(key, (s = brickSprite(brick, tone, this.bake)));
      return s;
    }

    white(brick) {
      const { ring } = brick;
      const key = `${ring.r0}.${ring.r1}.${ring.n}.${toneOf(brick)}.white`;
      let s = this.sprites.get(key);
      if (!s) this.sprites.set(key, (s = whiteSprite(brick, this.bake)));
      return s;
    }

    outline(brick) {
      const { ring } = brick;
      const key = `${ring.r0}.${ring.r1}.${ring.n}.line`;
      let p = this.sprites.get(key);
      if (!p) this.sprites.set(key, (p = sector(new Path2D(), ring.r0 + 0.4, ring.r1 - 0.4, -ring.half, ring.half, 1.7)));
      return p;
    }

    warm(world) {
      for (const ring of world.rings) for (const b of ring.bricks) if (b.max) { this.sprite(b, toneOf(b)); this.white(b); this.sprite(b, 'grey'); }
    }

    brick(s, a, shift) {
      this.at(0, 0, a);
      this.g.drawImage(s.c, s.x + shift, s.y, s.w, s.h);
    }

    ball(x, y, k = 1, pink = 0) {
      const { g } = this;
      const keep = g.globalAlpha;
      this.at(x, y, 0);
      g.globalAlpha = keep * 0.62 * k;
      g.drawImage(light(pink > 0.5 ? TONE.pink.line : TONE.mint.line), -9.5, -9.5, 19, 19);
      g.globalAlpha = keep;
      g.fillStyle = pink > 0.5 ? TONE.pink.soft : '#f8fafc';
      g.beginPath();
      g.arc(0, 0, SIZE.ball * k, 0, TAU);
      g.fill();
    }

    token(t, alpha = 1, k = 1) {
      const { g } = this;
      const x = Math.cos(t.a) * t.r;
      const y = Math.sin(t.a) * t.r;
      const born = ease.out(span(t.age, 0, 0.24));
      this.at(x, y, 0, k * lerp(0.5, 1, born));
      const keep = alpha * born;
      const c = TONE.mint;
      g.globalAlpha = keep * 0.34;
      g.drawImage(light(c.line), -11, -11, 22, 22);
      g.globalAlpha = keep;
      g.fillStyle = c.dark;
      g.strokeStyle = c.line;
      g.lineWidth = 0.8;
      g.beginPath();
      g.arc(0, 0, SIZE.token, 0, TAU);
      g.fill();
      g.stroke();
      glyph(g, t.kind, 0, 0, 1.12, c.soft);
    }

    cracks(world, brick, a) {
      const { g } = this;
      const { list, twig } = cuts(brick);
      const { r0, r1 } = brick.ring;
      const first = brick.hits[0];
      const order = list.map((pts, i) => ({ pts, twig: twig[i], d: Math.abs(pts[1][1] - first.off) })).sort((p, q) => p.d - q.d);
      const show = brick.max > 2 ? [Math.ceil(order.length / 2), order.length] : [order.length];
      this.at(0, 0, a);
      const path = new Path2D();
      let from = 0;
      brick.hits.forEach((hit, h) => {
        const age = calm.matches ? 9 : world.time - hit.at;
        const to = show[Math.min(h, show.length - 1)];
        for (let i = from; i < to; i++) {
          const q = ease.out(span(age, 0.02 + (i - from) * 0.022, 0.13 + (i - from) * 0.022));
          if (q <= 0) continue;
          const pts = hit.face > 0 ? [...order[i].pts].reverse() : order[i].pts;
          const end = q * (pts.length - 1);
          pts.forEach(([r, th], k) => {
            if (k && k - 1 >= end) return;
            let rr = r;
            let tt = th;
            if (k && k > end) {
              const [pr, pt] = pts[k - 1];
              rr = lerp(pr, r, end - k + 1);
              tt = lerp(pt, th, end - k + 1);
            }
            const x = Math.cos(tt) * clamp(rr, r0 + 0.4, r1 - 0.4);
            const y = Math.sin(tt) * clamp(rr, r0 + 0.4, r1 - 0.4);
            if (k) path.lineTo(x, y); else path.moveTo(x, y);
          });
          if (q > 0.6) {
            const [p1, p2] = order[i].twig;
            const w = span(q, 0.6, 1);
            path.moveTo(Math.cos(p1[1]) * p1[0], Math.sin(p1[1]) * p1[0]);
            const rr = lerp(p1[0], p2[0], w);
            const tt = lerp(p1[1], p2[1], w);
            path.lineTo(Math.cos(tt) * rr, Math.sin(tt) * rr);
          }
        }
        from = to;
      });
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.strokeStyle = '#050607';
      g.globalAlpha = 0.95;
      g.lineWidth = 1.15;
      g.stroke(path);
      g.strokeStyle = TONE.amber.soft;
      g.globalAlpha = 0.9;
      g.lineWidth = 0.34;
      g.stroke(path);
    }

    bricks(world) {
      const { g } = this;
      const build = world.phase === 'build';
      const over = world.phase === 'over';
      const from = over ? { x: Math.cos(this.overAt || 0) * SIZE.face, y: Math.sin(this.overAt || 0) * SIZE.face } : null;
      const count = world.rings.length;
      for (const ring of world.rings) {
        for (const b of ring.bricks) {
          if (!b.hp) continue;
          const a = ring.a + b.at;
          let shift = 0;
          let alpha = 1;
          if (build) {
            const wait = (this.after ? 0.24 : 0.08) + (count - 1 - ring.k) * 0.075 + Math.abs(wrap(b.at + ring.half - Math.PI)) / Math.PI * 0.24;
            const p = ease.out(span(world.t, wait, wait + 0.36));
            if (p <= 0) continue;
            alpha = p;
            if (!calm.matches) shift = -8 * (1 - p);
          }
          const s = this.sprite(b, toneOf(b));
          if (b.hits.length) alpha *= 0.8;
          if (over) {
            const far = Math.hypot(Math.cos(a) * ring.mid - from.x, Math.sin(a) * ring.mid - from.y);
            const q = ease.inOut(span(world.t, calm.matches ? 0 : 0.1 + far / 170 * 0.6, calm.matches ? 0.2 : 0.42 + far / 170 * 0.6));
            if (q > 0) {
              g.globalAlpha = alpha * q;
              this.brick(this.sprite(b, 'grey'), a, shift);
              alpha *= 1 - q;
            }
          }
          if (alpha > 0.005) {
            g.globalAlpha = alpha;
            this.brick(s, a, shift);
          }
          if (b.hits.length && !over) this.cracks(world, b, a);
        }
      }
      g.globalAlpha = 1;
    }

    core(world, dt) {
      const { g } = this;
      const goal = world.phase === 'clear' && !world.balls.length ? 1 : 0;
      this.hub = goal ? Math.min(1, this.hub + dt * 7) : this.hub * Math.exp(-dt * 7);
      let show = 1;
      if (world.phase === 'clear') show = 1 - ease.inOut(span(world.t, 0.86, 1.08));
      if (world.phase === 'build' && this.after) show = ease.inOut(span(world.t, 0.36, 0.7));
      const dead = world.phase === 'over' ? ease.inOut(span(world.t, 0.1, 0.7)) : 0;
      this.at(0, 0, 0);
      if (show > 0) {
        const lit = this.hub * (1 - dead);
        if (lit > 0.02) {
          g.globalAlpha = lit * 0.75 * show;
          g.drawImage(light(TONE.mint.line), -24, -24, 48, 48);
        }
        g.globalAlpha = show;
        g.fillStyle = '#0c1113';
        g.beginPath();
        g.arc(0, 0, SIZE.hub - 0.35, 0, TAU);
        g.fill();
        g.lineWidth = 0.7;
        g.strokeStyle = '#8fa6b5';
        g.globalAlpha = show * lerp(0.5, 0.9, lit);
        g.stroke();
        g.lineCap = 'round';
        for (let i = 0; i < RULE.lives; i++) {
          const want = i < world.lives ? 1 : 0;
          const v = this.lamps[i] += (want - this.lamps[i]) * (1 - Math.exp(-dt * 9));
          const mid = -Math.PI / 2 + (i * TAU) / RULE.lives;
          g.beginPath();
          g.arc(0, 0, 5.3, mid - 0.78, mid + 0.78);
          g.strokeStyle = TONE.grey.line;
          g.globalAlpha = show * 0.55;
          g.lineWidth = 1.1;
          g.stroke();
          if (v > 0.02) {
            g.strokeStyle = TONE.mint.line;
            g.globalAlpha = show * v * 0.2;
            g.lineWidth = 3.4;
            g.stroke();
            g.globalAlpha = show * v;
            g.lineWidth = 1.25;
            g.stroke();
          }
        }
      }
      if (this.word) {
        const t = this.word.t += dt;
        const q = ease.out(span(t, 0, 0.26)) * (1 - ease.inOut(span(t, 0.95, 1.18)));
        if (t > 1.2) this.word = null;
        else if (q > 0) {
          const rise = calm.matches ? 0 : 2.5 * (1 - ease.out(span(t, 0, 0.26)));
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.globalAlpha = q;
          g.fillStyle = '#f8fafc';
          g.font = '600 12.5px "JetBrains Mono", monospace';
          g.fillText(this.word.text, 0, rise - (this.word.sub ? 3.5 : 0));
          if (this.word.sub) {
            g.fillStyle = TONE.mint.line;
            g.font = '500 6.4px "JetBrains Mono", monospace';
            g.fillText(this.word.sub, 0, rise + 7.6);
          }
        }
      }
      g.globalAlpha = 1;
    }

    landing(world, dt) {
      const seen = new Set();
      if (this.showLanding) {
        for (const b of world.balls) {
          const l = world.landing(b);
          if (!l) continue;
          seen.add(b.id);
          const m = this.marks.get(b.id);
          if (!m || Math.abs(wrap(m.a - l.a)) > 0.03) this.marks.set(b.id, { a: l.a, v: 0, far: l.far });
          else { m.a = l.a; m.far = l.far; }
        }
      }
      const { g } = this;
      this.at(0, 0, 0);
      g.lineCap = 'round';
      g.strokeStyle = '#e2f4ff';
      g.lineWidth = 1.15;
      for (const [id, m] of this.marks) {
        m.v += ((seen.has(id) ? 1 : 0) - m.v) * (1 - Math.exp(-dt * (seen.has(id) ? 24 : 16)));
        if (m.v < 0.02) { if (!seen.has(id)) this.marks.delete(id); continue; }
        g.globalAlpha = m.v * lerp(0.9, 0.4, clamp(m.far / 130, 0, 1));
        g.beginPath();
        g.arc(0, 0, SIZE.face + SIZE.band + 2.9, m.a - 0.036, m.a + 0.036);
        g.stroke();
      }
      g.globalAlpha = 1;
    }

    paddle(world, dt) {
      const { g } = this;
      const { arc } = world;
      const c = TONE.mint;
      const goal = world.phase === 'lost' && world.t < 0.55 ? 0.35 : world.phase === 'over' ? 0.16 : 1;
      this.arcDim += (goal - this.arcDim) * (1 - Math.exp(-dt * 9));
      const dim = this.arcDim;
      const r = SIZE.face + SIZE.band / 2 + (calm.matches ? 0 : arc.push * 0.9);
      const reach = arc.half - (SIZE.band / 2) / r;
      const line = Math.max(0.62, 1.25 / this.scale);
      const run = (w, color, alpha, k = 1) => {
        g.lineWidth = w;
        g.strokeStyle = color;
        g.globalAlpha = alpha;
        g.beginPath();
        g.arc(0, 0, r, arc.a - reach * k, arc.a + reach * k);
        g.stroke();
      };
      this.at(0, 0, 0);
      g.lineCap = 'round';
      for (const [w, k] of GLOW) run(SIZE.band + w, c.line, k * dim);
      run(SIZE.band, c.line, 1);
      if (dim < 0.99) run(SIZE.band, '#26332f', 1 - dim);
      run(SIZE.band - line * 2, c.dark, 1);
      run(SIZE.band - line * 2, c.line, 0.2 * dim);
      if (world.wide > 0) run(0.75, c.soft, 0.95 * dim, clamp(world.wide / RULE.wideFor, 0.02, 1));
      g.strokeStyle = c.soft;
      g.lineWidth = 0.8;
      g.globalAlpha = 0.9 * dim;
      const ca = Math.cos(arc.a);
      const sa = Math.sin(arc.a);
      g.beginPath();
      g.moveTo(ca * (r - 0.95), sa * (r - 0.95));
      g.lineTo(ca * (r + 0.95), sa * (r + 0.95));
      g.stroke();
      g.globalAlpha = 1;
    }

    guides(world) {
      const { g } = this;
      this.at(0, 0, 0);
      g.strokeStyle = '#e2f4ff';
      g.lineWidth = 1 / this.scale;
      g.globalAlpha = 0.045;
      for (const ring of world.rings) {
        g.beginPath();
        g.arc(0, 0, ring.mid, 0, TAU);
        g.stroke();
      }
      g.globalAlpha = 1;
    }

    say(kind, d) {
      if (kind === 'hub') this.hub = Math.max(this.hub, 0.7);
      if (kind === 'over') this.overAt = d.a;
      if (kind === 'level') this.marks.clear();
      if (kind === 'serve') this.after = false;
      if (kind === 'clear') this.after = true;
      if (kind === 'clear') this.next = { text: this.words.level(d.level + 1), sub: `+${this.words.number(d.bonus)}` };
      if (kind === 'home' && this.next) { this.word = { ...this.next, t: -0.18 }; this.next = null; }
    }

    draw(world, fx, dt = 0) {
      const { g } = this;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.drawImage(this.back, 0, 0);
      this.guides(world);
      this.bricks(world);
      this.core(world, dt);
      fx.draw(this, 'under');
      for (const t of world.tokens) this.token(t);
      this.landing(world, dt);
      this.paddle(world, dt);
      for (const b of world.balls) {
        let k = 1;
        if (b.stuck) k = calm.matches ? 1 : ease.out(span(world.t, 0, TIME.serve));
        g.globalAlpha = 1;
        if (b.home !== undefined && calm.matches) {
          g.globalAlpha = 1 - span(b.home, 0, 0.25);
          this.ball(Math.cos(b.from.a) * b.from.r, Math.sin(b.from.a) * b.from.r);
          continue;
        }
        if (b.home !== undefined) k = 1 - 0.55 * ease.in(span(b.home, 0.6, 1));
        this.ball(b.x, b.y, k);
      }
      fx.draw(this, 'over');
      g.globalAlpha = 1;
    }
  }

  window.RingView = { Painter, Slide, place, RATE };
})();
