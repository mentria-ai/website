(() => {
  'use strict';
  const { clamp, lerp, span, arc, ease, Clock, Film, still } = window.ClassicsFx;
  const Art = window.ClassicsArt;
  const Boards = window.ClassicsBoards;
  const FOUR = 'four-in-a-row';
  const EDGE = 0.6;
  const PULL = 72;
  const BREAK = 540;
  const TICKS = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M5 25V5H25M75 5H95V25M95 75V95H75M25 95H5V75"/></svg>';

  class Stage {
    constructor(host, o) {
      this.host = host;
      this.game = o.game;
      this.board = Boards[o.game];
      this.span = o.game === FOUR ? 7 : 8;
      this.labels = !!o.labels;
      this.flip = false;
      this.men = [];
      this.film = null;
      this.held = null;
      this.ghost = null;
      this.lifted = null;
      this.last = -1;
      this.unit = 0;
      host.classList.add('bd', o.game === FOUR ? 'bd--rack' : 'bd--squares');
      host.innerHTML = '<canvas class="bd-base" aria-hidden="true"></canvas><div class="bd-marks" aria-hidden="true"></div><canvas class="bd-top" aria-hidden="true"></canvas>';
      [this.base, this.marksEl, this.top] = host.children;
      this.c = this.top.getContext('2d');
      new ResizeObserver(() => this.size()).observe(host);
      this.size();
    }

    size() {
      const w = this.host.clientWidth;
      if (!w) return;
      const dpr = Math.min(w < 460 ? 3 : 2, window.devicePixelRatio || 1);
      const full = Math.round(w * dpr);
      if (full === this.full) return;
      this.full = full;
      this.unit = full / this.span;
      this.base.width = full;
      this.base.height = full;
      const wide = Math.ceil(this.unit * (this.span + EDGE * 2));
      this.top.width = wide;
      this.top.height = wide;
      const css = w / this.span;
      Object.assign(this.top.style, { width: `${wide / dpr}px`, height: `${wide / dpr}px`, left: `${-EDGE * css}px`, top: `${-EDGE * css}px` });
      this.ground();
      this.paint();
    }

    warm() {
      if (!this.unit) return;
      const kinds = this.game === 'checkers' ? ['man', 'king', 'stack'] : this.game === FOUR ? ['chip', 'lit'] : ['coin'];
      for (const side of [1, -1]) {
        for (const kind of kinds) {
          const s = this.sprite(kind, side);
          if (this.game === 'checkers' && s.light) Art.lamp(s.color);
          if (kind === 'man') Art.pixels(s, { x: 0.7, y: 0.7 });
        }
        if (this.game === FOUR) Art.lamp(Art.TINT[side].light);
      }
    }

    refresh() {
      if (!this.unit) return;
      this.ground();
      this.paint();
    }

    ground() {
      const c = this.base.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, this.full, this.full);
      c.setTransform(this.unit, 0, 0, this.unit, 0, 0);
      const css = this.host.clientWidth / this.span;
      Art.BOARD[this.game](c, { board: this.board, labels: this.labels, flip: this.flip, small: clamp(css * 0.17, 8, 11) / css });
      this.rack = this.game === FOUR ? Art.rack(this.unit) : null;
    }

    spot(i) {
      const v = this.board.cell(i);
      if (this.game === FOUR) return { x: v.x, y: v.y + 1 };
      return this.flip ? { x: 7 - v.x, y: 7 - v.y } : v;
    }

    lay(pos, line) {
      this.pos = pos;
      this.line = line || null;
      this.men = [];
      pos.b.forEach((v, i) => { if (v) this.men.push(this.make(i, v)); });
      this.paint();
    }

    make(i, v) {
      const p = this.spot(i);
      return { i, side: Math.sign(v), king: Math.abs(v) === 2, x: p.x, y: p.y, turnAt: ((i * 37) % 11 - 5) * 0.05 };
    }

    reset(m) {
      m.px = m.x;
      m.py = m.y;
      m.h = 0;
      m.a = m.late ? 0 : 1;
      m.theta = 0;
      m.axis = 0;
      m.z = 0;
      m.lid = null;
      m.mark = 1;
      m.lit = this.line && this.line.includes(m.i) ? 1 : 0;
      m.dim = this.line && !m.lit ? 0.66 : 0;
      m.swap = 0;
      m.crowned = m.king;
      m.spin = m.turnAt;
    }

    sprite(kind, side) { return Art.sprite(kind, side, Math.max(8, Math.round(this.unit))); }

    stamp(c, kind, side) { c.drawImage(this.sprite(kind, side).base, -0.5, -0.5, 1, 1); }

    shade(c, m) {
      if (m.a <= 0 || this.game === FOUR) return;
      const s = Art.shadow();
      const x = m.px + 0.5;
      const y = m.py + 0.5;
      if (this.game === 'checkers') {
        c.globalAlpha = m.a * clamp(0.8 - m.h * 0.45, 0.3, 1);
        const w = 0.42 + m.h * 0.08;
        c.drawImage(s, x - w + m.h * 0.12, y + 0.11 - w * 0.68 + m.h * 0.08, w * 2, w * 1.36);
      } else {
        c.globalAlpha = m.a * clamp(0.75 - m.h * 0.6, 0.25, 1);
        const w = 0.44 + m.h * 0.12;
        c.drawImage(s, x - w + 0.015 + m.h * 0.1, y - w + 0.045 + m.h * 0.24, w * 2, w * 2);
      }
      c.globalAlpha = 1;
    }

    body(c, m) {
      if (m.a <= 0) return;
      c.save();
      c.translate(m.px + 0.5, m.py + 0.5);
      if (this.game === 'checkers') {
        c.translate(0, -m.h);
        const k = 1 + m.h * 0.1;
        c.scale(k, k);
        c.globalAlpha = m.a;
        if (m.lid) {
          this.stamp(c, 'man', m.side);
          c.globalAlpha = m.a * m.lid.a;
          c.translate(0, -Art.MAN.lift - m.lid.h);
          this.stamp(c, 'man', m.side);
        } else if (m.crowned) {
          if (m.mark < 1) this.stamp(c, 'stack', m.side);
          c.globalAlpha = m.a * m.mark;
          this.stamp(c, 'king', m.side);
        } else this.stamp(c, 'man', m.side);
      } else if (this.game === 'reversi') {
        c.translate(0, -m.h * 0.2);
        const k = 1 + m.h * 0.2;
        if (m.theta > 0 && m.theta < Math.PI) Art.coin(c, m.side, m.theta, m.axis, k);
        else {
          c.scale(k, k);
          const now = m.theta >= Math.PI ? -m.side : m.side;
          c.globalAlpha = m.a * (1 - m.swap);
          this.stamp(c, 'coin', now);
          if (m.swap) { c.globalAlpha = m.a * m.swap; this.stamp(c, 'coin', -now); }
        }
      } else {
        c.rotate(m.spin);
        c.globalAlpha = m.a * (1 - m.dim);
        this.stamp(c, 'chip', m.side);
        if (m.lit) { c.globalAlpha = m.lit; this.stamp(c, 'lit', m.side); }
      }
      c.restore();
    }

    paint() {
      if (!this.unit) return;
      const c = this.c;
      const u = this.unit;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, this.top.width, this.top.height);
      c.setTransform(u, 0, 0, u, u * EDGE, u * EDGE);
      for (const m of this.men) this.reset(m);
      if (this.film) this.film.apply();
      if (this.lifted) {
        const m = this.men.find((q) => q.i === this.lifted.i);
        if (m) Object.assign(m, { px: this.lifted.x, py: this.lifted.y, h: this.lifted.h, z: 1 });
      }
      const low = this.men.filter((m) => !m.z).sort((a, b) => a.py - b.py);
      const high = this.men.filter((m) => m.z);
      if (this.film) this.film.draw(c, 'floor');
      for (const m of low) this.shade(c, m);
      if (this.ghost) this.phantom(c);
      for (const m of low) this.body(c, m);
      if (this.film) this.film.draw(c, 'mid');
      for (const m of high) this.shade(c, m);
      for (const m of high) this.body(c, m);
      if (this.rack) {
        c.globalAlpha = 1;
        c.drawImage(this.rack, 0, 0, 7, 7);
      }
      if (this.film) this.film.draw(c, 'over');
      if (this.line) for (const m of this.men) if (m.lit) this.halo(c, m, 1);
      if (this.last >= 0 && !this.film && !this.line) {
        const p = this.spot(this.last);
        c.globalAlpha = 0.85;
        c.strokeStyle = '#6ef3c5';
        c.lineWidth = 0.034;
        c.stroke(Art.oval(p.x + 0.5, p.y + 0.5, Art.CHIP.hole, Art.CHIP.hole));
        c.globalAlpha = 1;
      }
      if (this.held && this.held.a > 0.01) {
        c.save();
        c.translate(this.held.x + 0.5, 0.5);
        c.globalAlpha = this.held.a;
        this.stamp(c, 'chip', this.held.side);
        c.restore();
      }
      c.globalAlpha = 1;
    }

    phantom(c) {
      const g = this.ghost;
      const p = this.spot(g.i);
      c.save();
      c.translate(p.x + 0.5, p.y + 0.5);
      c.globalAlpha = g.a || 0.42;
      this.stamp(c, this.game === FOUR ? 'chip' : this.game === 'reversi' ? 'coin' : 'man', g.side);
      c.restore();
    }

    beat(dt, real) {
      let on = false;
      if (this.held) {
        const h = this.held;
        const k = 1 - Math.exp(-real / 42);
        const aim = h.on ? 1 : 0;
        h.x += (h.to - h.x) * k;
        h.a += (aim - h.a) * k;
        if (Math.abs(h.to - h.x) < 0.004 && Math.abs(aim - h.a) < 0.01) { h.x = h.to; h.a = aim; if (!h.on) this.held = null; } else on = true;
      }
      if (this.film) {
        const f = this.film;
        f.t = Math.min(f.len, f.t + dt);
        f.ring();
        if (f.t >= f.len) this.close(); else on = true;
      }
      this.paint();
      return on || !!this.film;
    }

    close() {
      const f = this.film;
      if (!f) return;
      this.film = null;
      f.t = f.len;
      f.ring();
      if (f.after) f.after();
      f.go();
    }

    run(film, after) {
      this.close();
      film.after = after;
      this.film = film;
      if (document.hidden) { this.close(); this.paint(); return film.done; }
      this.paint();
      Clock.add(this);
      return film.done;
    }

    fade() {
      if (!still() && this.top.animate) this.top.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
    }

    skip() { if (this.film) { this.close(); this.paint(); } }

    freeze(ms) {
      if (!this.film) return false;
      Clock.hold = true;
      this.film.t = clamp(ms, 0, this.film.len);
      this.paint();
      return this.film.len;
    }

    hover(col, side) {
      if (col < 0) { if (this.held) { this.held.on = false; Clock.add(this); } return; }
      if (!this.held) this.held = { x: col, to: col, a: 0, side, on: true };
      Object.assign(this.held, { to: col, side, on: true });
      Clock.add(this);
    }

    mark(list, quiet) {
      const w = 100 / this.span;
      this.marksEl.innerHTML = list.map(([type, i, side]) => {
        const p = this.spot(i);
        const inner = type === 'to' || type === 'sel' || type === 'take' || type === 'must' ? TICKS : type === 'dot' || type === 'turn' ? '<b></b>' : '';
        return `<div class="mk mk-${type}${quiet ? ' still' : ''}${side ? ` mk--${side > 0 ? 'c' : 'p'}` : ''}" style="left:${p.x * w}%;top:${p.y * w}%;width:${w}%;height:${w}%">${inner}</div>`;
      }).join('');
    }

    play(move, side, post, o = {}) {
      const f = new Film();
      if (this.game === 'checkers') this.jumpFilm(f, move, side, o);
      else if (this.game === 'reversi') this.turnFilm(f, move, side, o);
      else this.dropFilm(f, move, side, o);
      return this.run(f, () => this.lay(post, o.line));
    }

    burst(f, at, m, dir, fierce) {
      const p = this.spot(m.i);
      const s = this.sprite(m.king ? 'king' : 'man', m.side);
      const make = fierce ? Art.shards : Art.pixels;
      let draw = null;
      f.part(at, 0, () => { m.a = 0; });
      f.paint(at, 460, 'floor', (c, u) => {
        c.globalAlpha = 0.75 * ease.out(span(u, 0, 0.12)) * (1 - ease.inOut(span(u, 0.15, 1)));
        c.drawImage(Art.lamp(s.color), p.x - 0.35, p.y - 0.3, 1.7, 1.6);
        c.globalAlpha = 1;
      });
      f.paint(at, BREAK, 'mid', (c, u) => {
        draw = draw || make(s, dir, 11 + m.i);
        c.save();
        c.translate(p.x + 0.5, p.y + 0.5);
        draw(c, u);
        c.restore();
      });
    }

    jumpFilm(f, move, side, o) {
      const m = this.men.find((q) => q.i === move.from);
      const pts = [move.from].concat(move.path).map((i) => this.spot(i));
      const hits = move.caps.map((i) => this.men.find((q) => q.i === i));
      const end = pts[pts.length - 1];
      if (still()) {
        f.part(0, 110, (p) => { m.a = 1 - p; hits.forEach((h) => { h.a = 1 - p; }); });
        f.part(110, 130, (p) => { m.px = end.x; m.py = end.y; m.a = p; if (move.crown) m.crowned = true; });
        hits.forEach((h, k) => f.cue(100, () => { if (o.onTaken) o.onTaken(h, k); }));
        return;
      }
      let t = 0;
      if (o.from) pts[0] = o.from;
      for (let k = 0; k + 1 < pts.length; k++) {
        const a = pts[k];
        const b = pts[k + 1];
        const far = Math.hypot(b.x - a.x, b.y - a.y) / Math.SQRT2;
        const hit = hits[k];
        if (!hit) {
          const dur = o.from ? 130 : 230 + Math.max(0, far - 1) * 24;
          const lift = o.from ? o.from.h : 0;
          f.part(t, dur, (p) => {
            const q = o.from ? ease.out(p) : ease.step(p);
            m.px = lerp(a.x, b.x, q);
            m.py = lerp(a.y, b.y, q);
            m.h = o.from ? lerp(lift, 0, q) : 0.1 * arc(p);
            m.z = 1;
          });
          t += dur;
          continue;
        }
        const thrown = k === 0 && o.from;
        const dur = thrown ? 150 : (k ? 285 : 330) + Math.max(0, far - 2) * 26;
        const lift = thrown ? o.from.h : 0;
        const path = k ? (p) => lerp(p, ease.hop(p), 0.4) : ease.hop;
        f.part(t, dur, (p) => {
          const q = thrown ? ease.out(p) : path(p);
          const w = Math.pow(p, 0.94);
          m.px = lerp(a.x, b.x, q);
          m.py = lerp(a.y, b.y, q);
          m.h = thrown ? lerp(lift, 0, q) : 0.62 * 4 * w * (1 - w);
          m.z = 1;
        });
        const v = this.spot(hit.i);
        const part = Math.hypot(v.x - a.x, v.y - a.y) / Math.hypot(b.x - a.x, b.y - a.y);
        let over = 0;
        while (over < 1 && path(over) < part) over += 0.01;
        const at = thrown ? t : t + dur * Math.min(0.9, over + 0.06);
        this.burst(f, at, hit, { x: Math.sign(b.x - a.x) * 0.7, y: Math.sign(b.y - a.y) * 0.7 }, m.king);
        f.cue(at + 120, () => { if (o.onTaken) o.onTaken(hit, k); });
        t += dur + (k + 2 < pts.length ? 45 : 0);
      }
      if (!move.crown) return;
      const start = t + 60;
      const fall = 210;
      f.part(start, fall, (p) => { m.lid = { h: 0.56 * (1 - p * p), a: ease.out(clamp(p / 0.6)) }; });
      f.part(start + fall, 200, (p) => { m.lid = null; m.crowned = true; m.mark = ease.out(p); });
      f.paint(start + fall, 460, 'floor', (c, u) => {
        c.globalAlpha = 0.8 * (1 - ease.inOut(u));
        c.drawImage(Art.lamp(Art.TINT[side].light), end.x - 0.4, end.y - 0.45, 1.8, 1.8);
        c.globalAlpha = 1;
      });
    }

    turnFilm(f, move, side, o) {
      const put = { ...this.make(move.at, side), late: true };
      this.men.push(put);
      const flips = move.flips.map((v) => ({ ...v, m: this.men.find((q) => q.i === v.at) }));
      if (still()) {
        f.part(0, 200, (p) => { put.a = p; flips.forEach((v) => { v.m.swap = p; }); });
        f.cue(120, () => { if (o.onTurn) o.onTurn(flips.length); });
        return;
      }
      const down = 170;
      f.part(0, down, (p) => { put.a = clamp(p / 0.35); put.h = 0.62 * (1 - p * p); put.z = 1; });
      f.part(down, 0, () => { put.z = 0; });
      const beat = 78;
      const dur = 400;
      flips.forEach((v) => {
        const at = down + 24 + (v.step - 1) * beat;
        const axis = Math.atan2(v.dy, v.dx);
        f.part(at, dur, (p) => {
          const q = ease.turn(p);
          v.m.theta = Math.PI * q;
          v.m.axis = axis;
          v.m.h = 0.62 * Math.sin(Math.PI * q);
          v.m.z = p < 1 ? 1 : 0;
        });
        f.cue(at + dur * 0.5, () => { if (o.onTurn) o.onTurn(1); });
      });
    }

    dropFilm(f, move, side, o) {
      const m = { ...this.make(move.at, side), late: true };
      this.men.push(m);
      const row = m.y;
      if (still()) {
        f.part(0, 220, (p) => { m.a = p; });
      } else {
        const wait = o.ready ? 0 : 150;
        const dur = Math.sqrt(2 * row / PULL) * 1000;
        if (wait) f.part(0, wait, (p) => { m.a = ease.out(p); m.py = 0; m.spin = m.turnAt - 0.35; });
        f.part(wait, dur, (p) => { m.a = 1; m.py = row * p * p; m.spin = m.turnAt - 0.35 * (1 - p); });
        const land = wait + dur;
        f.part(land, 0, () => { m.py = row; m.spin = m.turnAt; });
        f.paint(land, 240, 'over', (c, u) => {
          c.save();
          c.globalAlpha = 0.9 * (1 - ease.out(u));
          c.strokeStyle = Art.TINT[side].light;
          c.lineWidth = 0.04;
          c.lineCap = 'round';
          c.beginPath();
          c.arc(m.x + 0.5, row + 0.5, Art.CHIP.hole, Math.PI * 0.2, Math.PI * 0.8);
          c.stroke();
          c.restore();
        });
      }
      if (o.line) this.lineFilm(f, f.len + (still() ? 0 : 60), o.line);
    }

    lineFilm(f, from, line) {
      const won = line.map((i) => this.men.find((q) => q.i === i)).sort((a, b) => a.x - b.x || a.y - b.y);
      const rest = this.men.filter((q) => !won.includes(q));
      const gap = still() ? 0 : 95;
      f.part(from, 380, (p) => rest.forEach((q) => { q.dim = 0.66 * ease.inOut(p); }));
      won.forEach((q, k) => {
        f.part(from + k * gap, 300, (p) => { q.lit = ease.out(p); });
        f.paint(from + k * gap, 1e6, 'over', (c, u, ms) => this.halo(c, q, ease.out(clamp(ms / 300))));
      });
      f.len = from + (won.length - 1) * gap + 340;
    }

    halo(c, q, a) {
      const color = Art.TINT[q.side].light;
      c.globalAlpha = 0.85 * a;
      c.drawImage(Art.lamp(color), q.x - 0.32, q.y - 0.32, 1.64, 1.64);
      c.globalAlpha = a;
      c.strokeStyle = color;
      c.lineWidth = 0.032;
      c.stroke(Art.oval(q.x + 0.5, q.y + 0.5, Art.CHIP.hole, Art.CHIP.hole));
      c.globalAlpha = 1;
    }
  }

  window.ClassicsView = { Stage };
})();
