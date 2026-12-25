(() => {
  'use strict';
  const { SIZE, TAU, wrap, random } = window.RingModel;
  const { TONE, toneOf, ease, span, lerp, light, shards } = window.RingArt;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const COAST = 0.21;
  const coast = (t) => COAST * (1 - Math.exp(-t / COAST));

  class Fx {
    constructor(world) {
      this.world = world;
      this.list = [];
      this.seed = 1;
    }

    clear() { this.list = []; }

    add(life, draw, layer = 'over') { this.list.push({ t: 0, life, draw, layer }); }

    advance(dt) {
      if (!this.list.length) return;
      for (const f of this.list) f.t += dt;
      this.list = this.list.filter((f) => f.t < f.life);
    }

    draw(p, layer) {
      for (const f of this.list) if (f.layer === layer) f.draw(p, f.t);
      p.g.globalAlpha = 1;
    }

    glow(x, y, size, color, life, peak = 0.7) {
      const s = light(color);
      this.add(life, (p, t) => {
        p.g.globalAlpha = peak * (1 - ease.out(t / life));
        p.at(x, y, 0);
        p.g.drawImage(s, -size, -size, size * 2, size * 2);
      });
    }

    flash(brick, hold, fade, away) {
      const { ring } = brick;
      const a = ring.a + brick.at;
      const life = hold + fade;
      this.add(life, (p, t) => {
        p.g.globalAlpha = t < hold ? 1 : 1 - ease.out((t - hold) / fade);
        p.brick(p.white(brick), away ? a : ring.a + brick.at, 0);
      }, away ? 'over' : 'under');
    }

    cells(brick, at, o = {}) {
      const { ring } = brick;
      const c = TONE[toneOf(brick)];
      const rnd = random(brick.seed + this.seed++);
      const wide = ring.half * 2 * ring.mid;
      const cols = Math.max(4, Math.round(wide / 2.7));
      const rows = 3;
      const hold = o.hold;
      const spin = this.world.turnOf(ring);
      const way = Math.sign(at.x * at.ball.dy - at.y * at.ball.dx) || 1;
      const list = [];
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const a = ring.a + brick.at - ring.half + (ring.half * 2 * (i + 0.5)) / cols;
          const r = lerp(ring.r0, ring.r1, (j + 0.5) / rows);
          const x = Math.cos(a) * r;
          const y = Math.sin(a) * r;
          const ex = x - at.x;
          const ey = y - at.y;
          const d = Math.hypot(ex, ey) || 1;
          const near = Math.max(0, 1 - d / (wide * 0.75));
          const hit = 26 + 74 * near;
          const out = (18 + rnd() * 30) * (0.5 + near * 0.6);
          list.push({
            x, y, a,
            vx: at.inx * hit + (ex / d) * out - spin * y + (rnd() - 0.5) * 16,
            vy: at.iny * hit + (ey / d) * out + spin * x + (rnd() - 0.5) * 16,
            wait: hold + (d / wide) * 0.06 + rnd() * 0.012,
            turn: (rnd() - 0.5) * 9,
            last: 0.36 + rnd() * 0.3,
            size: lerp(2.15, 2.5, rnd()),
            pale: rnd() < 0.22,
            slice: Math.min(o.parts ? o.parts.length - 1 : 0, Math.floor((i + 0.5) / cols * (o.parts ? o.parts.length : 1)))
          });
        }
      }
      const life = hold + 0.08 + 0.68 + (o.gather ? 0.3 : 0);
      const start = o.parts ? 0.15 : 0;
      this.add(life, (p, t) => {
        const { g } = p;
        if (t < hold + start) return;
        for (const f of list) {
          const s = t - f.wait;
          const run = Math.max(0, s);
          let k = coast(run);
          let x = f.x + f.vx * k;
          let y = f.y + f.vy * k;
          let turn = f.a + f.turn * k;
          if (o.parts) {
            const q = o.parts[f.slice];
            const m = coast(Math.max(0, t - hold));
            const own = coast(Math.max(0, t - hold - start));
            const ca = Math.cos(q.turn * m);
            const sa = Math.sin(q.turn * m);
            const rx = f.x - q.wx;
            const ry = f.y - q.wy;
            x = q.wx + q.vx * m + rx * ca - ry * sa + f.vx * own * 0.55;
            y = q.wy + q.vy * m + rx * sa + ry * ca + f.vy * own * 0.55;
            turn = f.a + q.turn * m + f.turn * own;
          }
          let fade;
          let size;
          const warm = span(run, 0.02, 0.17);
          if (o.gather) {
            const pull = ease.inOut(span(run, 0.02 + f.last * 0.18, 0.34 + f.last * 0.56));
            const bend = way * pull * (0.9 + f.last);
            const cb = Math.cos(bend) * (1 - pull);
            const sb = Math.sin(bend) * (1 - pull);
            const gx = x;
            x = gx * cb - y * sb;
            y = gx * sb + y * cb;
            fade = 1 - span(pull, 0.86, 1);
            size = lerp(f.size, 1.1, span(run, 0, 0.5));
          } else {
            const from = o.parts ? start : 0;
            fade = 1 - ease.inOut(span(run, from + f.last * 0.4, from + f.last));
            size = lerp(f.size, 1.05, ease.inOut(span(run, from, from + f.last)));
            if (o.parts) fade *= span(t - hold, start, start + 0.07);
          }
          if (fade <= 0.01) continue;
          g.globalAlpha = fade;
          g.fillStyle = warm < 0.5 || f.pale ? c.soft : c.line;
          p.at(x, y, turn);
          g.fillRect(-size / 2, -size / 2, size, size);
        }
      });
    }

    pieces(brick, at, hold) {
      const { ring } = brick;
      const c = TONE[toneOf(brick)];
      const a = ring.a + brick.at;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const rnd = random(brick.seed + 5);
      const wide = ring.half * 2 * ring.mid;
      const parts = shards(brick).map((s) => {
        const wx = s.x * ca - s.y * sa;
        const wy = s.x * sa + s.y * ca;
        const ex = wx - at.x;
        const ey = wy - at.y;
        const d = Math.hypot(ex, ey) || 1;
        const near = Math.max(0, 1 - d / wide);
        const side = Math.sign(ex * at.iny - ey * at.inx) || 1;
        return { p: s.p, wx, wy, vx: at.inx * (14 + 44 * near) + (ex / d) * (20 + rnd() * 14), vy: at.iny * (14 + 44 * near) + (ey / d) * (20 + rnd() * 14), turn: -side * (1.6 + rnd() * 3) };
      });
      this.add(hold + 0.36, (p, t) => {
        const { g } = p;
        const s = Math.max(0, t - hold);
        const m = coast(s);
        const go = 1 - ease.inOut(span(s, 0.13, 0.34));
        const hot = ease.out(span(s, 0.02, 0.2));
        if (go <= 0) return;
        g.lineJoin = 'round';
        for (const q of parts) {
          p.at(q.wx + q.vx * m, q.wy + q.vy * m, a + q.turn * m, 0.95);
          g.globalAlpha = go;
          g.fillStyle = c.dark;
          g.fill(q.p);
          g.globalAlpha = go * lerp(0.95, 0.4, hot);
          g.fillStyle = c.line;
          g.fill(q.p);
          g.strokeStyle = c.soft;
          g.lineWidth = 0.55;
          g.globalAlpha = go;
          g.stroke(q.p);
        }
      });
      return parts;
    }

    ghost(brick, hold) {
      const { ring } = brick;
      const c = TONE[toneOf(brick)];
      this.add(hold + 0.42, (p, t) => {
        const q = ease.inOut(span(t, hold, hold + 0.42));
        const { g } = p;
        g.globalAlpha = 0.3 * (1 - q);
        g.strokeStyle = c.line;
        g.lineWidth = Math.max(0.4, 1 / p.scale);
        p.at(0, 0, ring.a + brick.at);
        g.stroke(p.outline(brick));
      }, 'under');
    }

    say(kind, d) {
      const soft = calm.matches;
      if (kind === 'crack') {
        const c = TONE[toneOf(d.brick)];
        this.flash(d.brick, 0.032, soft ? 0.1 : 0.16, false);
        if (soft) return;
        this.glow(d.x, d.y, 13, c.line, 0.24, 0.85);
        this.chips(d, c);
      } else if (kind === 'break') {
        const c = TONE[toneOf(d.brick)];
        const hold = d.last ? 0.12 : 0.032;
        if (soft) {
          this.flash(d.brick, 0.03, 0.14, true);
        } else {
          this.flash(d.brick, hold, 0.05, true);
          const parts = d.brick.max > 1 ? this.pieces(d.brick, d, hold) : null;
          this.cells(d.brick, d, { hold, parts, gather: d.last });
          this.ghost(d.brick, hold);
          this.glow(d.x, d.y, d.brick.max > 1 ? 21 : 16, c.line, hold + 0.26, 0.8);
        }
        if (d.chain > 1 || d.brick.max > 1) this.gain(d, c.soft, hold);
      } else if (kind === 'arc') {
        this.touch(d.a, d.x, d.y);
      } else if (kind === 'lost') {
        this.gone(d);
      } else if (kind === 'take') {
        this.taken(d.token);
      } else if (kind === 'fade') {
        const { token } = d;
        const life = 0.3;
        this.add(life, (p, t) => p.token(token, 1 - ease.out(t / life)));
      } else if (kind === 'split') {
        if (!soft) this.glow(d.x, d.y, 13, TONE.mint.line, 0.3, 0.8);
      }
    }

    gain(d, color, hold) {
      const { ring } = d.brick;
      const a = ring.a + d.brick.at;
      const life = hold + 0.72;
      this.add(life, (p, t) => {
        const s = t - hold;
        if (s < 0) return;
        const r = ring.mid + (calm.matches ? 0 : 3.5 * ease.out(s / 0.6));
        const { g } = p;
        g.globalAlpha = span(s, 0, 0.09) * (1 - ease.inOut(span(s, 0.36, 0.72)));
        g.fillStyle = color;
        g.font = '600 5.8px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        p.at(Math.cos(a) * r, Math.sin(a) * r, 0);
        g.fillText(String(d.gain), 0, 0.3);
      });
    }

    chips(d, c) {
      const rnd = random(d.brick.seed + d.brick.hp * 17 + this.seed++);
      const base = Math.atan2(d.ny, d.nx);
      const list = Array.from({ length: 6 }, () => {
        const a = base + (rnd() - 0.5) * 2.3;
        const v = 34 + rnd() * 62;
        return { vx: Math.cos(a) * v, vy: Math.sin(a) * v, turn: (rnd() - 0.5) * 12, size: 0.9 + rnd() * 0.85, last: 0.26 + rnd() * 0.2 };
      });
      this.add(0.032 + 0.48, (p, t) => {
        const s = t - 0.032;
        if (s < 0) return;
        const k = coast(s);
        for (const f of list) {
          const fade = 1 - ease.inOut(span(s, f.last * 0.45, f.last));
          if (fade <= 0) continue;
          p.g.globalAlpha = fade;
          p.g.fillStyle = c.soft;
          p.at(d.x + f.vx * k, d.y + f.vy * k, f.turn * k);
          p.g.fillRect(-f.size / 2, -f.size / 2, f.size, f.size);
        }
      });
    }

    touch(a, x, y) {
      const { arc } = this.world;
      const off = wrap(a - arc.a);
      const life = 0.26;
      this.add(life, (p, t) => {
        const q = 1 - ease.out(t / life);
        const { g } = p;
        const r = SIZE.face + SIZE.band / 2 + arc.push * 0.9;
        const reach = (arc.half - (SIZE.band / 2) / r);
        const mid = arc.a + off;
        const from = Math.max(arc.a - reach, mid - 0.075);
        const to = Math.min(arc.a + reach, mid + 0.075);
        p.at(0, 0, 0);
        g.lineCap = 'round';
        if (to > from) {
          g.strokeStyle = '#ffffff';
          g.globalAlpha = q;
          g.lineWidth = 3;
          g.beginPath();
          g.arc(0, 0, r, from, to);
          g.stroke();
        }
        if (calm.matches) return;
        g.globalAlpha = 0.8 * q;
        g.drawImage(light(TONE.mint.line), x - 13, y - 13, 26, 26);
      });
    }

    gone(d) {
      const a = d.a;
      const c = TONE.pink;
      const { ball } = d;
      const strong = d.last ? 1 : 0.6;
      this.add(0.75, (p, t) => {
        const { g } = p;
        const q = span(t, 0, 0.05) * (1 - ease.inOut(span(t, 0.16, 0.75)));
        const r = SIZE.face + SIZE.band / 2;
        p.at(0, 0, 0);
        g.lineCap = 'round';
        g.strokeStyle = c.line;
        for (const [w, k, wide] of [[8, 0.04, 0.12], [6.2, 0.05, 0.125], [4.6, 0.07, 0.13], [3.1, 0.1, 0.135], [1.9, 0.18, 0.138], [0.9, 1, 0.14]]) {
          g.globalAlpha = q * k * strong;
          g.lineWidth = w;
          g.beginPath();
          g.arc(0, 0, r, a - wide, a + wide);
          g.stroke();
        }
      }, 'under');
      const coastOut = (t) => 0.05 * (1 - Math.exp(-t / 0.05)) * d.speed;
      const stop = 0.13;
      const rnd = random(31 + this.seed++);
      const bx = ball.x + ball.dx * coastOut(stop);
      const by = ball.y + ball.dy * coastOut(stop);
      const list = Array.from({ length: 21 }, (_, i) => {
        const ring = i < 7 ? 0.9 : 2.2;
        const th = (i / (i < 7 ? 7 : 14)) * TAU + rnd() * 0.4;
        const v = 16 + rnd() * 34;
        return { x: Math.cos(th) * ring, y: Math.sin(th) * ring, vx: Math.cos(th) * v + ball.dx * 26, vy: Math.sin(th) * v + ball.dy * 26, turn: (rnd() - 0.5) * 9, size: 1 + rnd() * 0.75, last: 0.36 + rnd() * 0.34 };
      });
      this.add(0.9, (p, t) => {
        const { g } = p;
        if (t < stop || calm.matches) {
          const k = Math.min(t, stop);
          g.globalAlpha = calm.matches ? 1 - span(t, 0, 0.16) : 1;
          p.ball(ball.x + ball.dx * coastOut(k), ball.y + ball.dy * coastOut(k), 1, span(t, 0.02, 0.12));
          return;
        }
        const s = t - stop;
        const k = coast(s);
        for (const f of list) {
          const fade = 1 - ease.inOut(span(s, f.last * 0.4, f.last));
          if (fade <= 0) continue;
          g.globalAlpha = fade;
          g.fillStyle = s < 0.06 ? c.soft : c.line;
          p.at(bx + f.x + f.vx * k, by + f.y + f.vy * k, f.turn * k);
          g.fillRect(-f.size / 2, -f.size / 2, f.size, f.size);
        }
      });
    }

    taken(token) {
      const { arc } = this.world;
      const life = 0.5;
      const off = wrap(token.a - arc.a);
      this.add(life, (p, t) => {
        const { g } = p;
        const q = ease.out(span(t, 0, 0.2));
        p.token({ ...token, a: arc.a + off, r: lerp(token.r, SIZE.face + SIZE.band / 2, q) }, 1 - q, lerp(1, 0.4, q));
        const r = SIZE.face + SIZE.band / 2;
        const glow = span(t, 0.03, 0.12) * (1 - ease.inOut(span(t, 0.2, life)));
        const reach = arc.half - (SIZE.band / 2) / r;
        p.at(0, 0, 0);
        g.lineCap = 'round';
        g.strokeStyle = TONE.mint.soft;
        g.globalAlpha = glow * 0.75;
        g.lineWidth = 3.1;
        g.beginPath();
        g.arc(0, 0, r, arc.a - reach, arc.a + reach);
        g.stroke();
      });
    }
  }

  window.RingFx = { Fx, calm };
})();
