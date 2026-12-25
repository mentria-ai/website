(() => {
  'use strict';
  const { SIZE, MOUTH, HIGH, KINDS } = window.PivotModel;
  const { Tiles, PIECES, TONES, HUES, WARM, PALE, SLATE, cellsOf, mix, css, sheet } = window.PivotArt;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const soft = (p) => p * p * (3 - 2 * p);
  const out = (p) => 1 - (1 - p) ** 3;

  const MARGIN = 9;
  const QUICK = 200;
  const WIDEST = 620;
  const NAME = 57;
  const REST = { a: [0, 0.4, 0.95, 0.4], w: [0, 0, 0, 0] };

  function frameOf(cell) {
    return { w: cell * SIZE + MARGIN * 2, h: cell * HIGH + MARGIN * 2 };
  }

  function layout({ w, h, mode }) {
    if (mode === 'wide') {
      const cell = Math.max(8, Math.min((h - 6 - MARGIN * 2) / HIGH, (w - 320 - MARGIN * 2) / SIZE));
      const well = frameOf(cell);
      const side = Math.min(230, Math.floor((w - well.w - 32) / 2));
      const dial = Math.floor(Math.min(side * 0.5, (h - 118) / 2));
      return { mode, cell, well, side, dial, mini: side * 0.105, later: side * 0.052, keep: side * 0.09 };
    }
    if (mode === 'desk') {
      const cell = Math.max(16, Math.min(50, (h - 40 - MARGIN * 2) / HIGH, (w - 480 - MARGIN * 2) / SIZE));
      const well = frameOf(cell);
      const snug = well.h < 570 ? 2 : well.h < 690 ? 1 : 0;
      return { mode, cell, well, snug, side: 190, dial: snug > 1 ? 74 : 92, mini: 24, later: 15, keep: 24 };
    }
    const wide = Math.min(w, WIDEST);
    const lap = MARGIN;
    const row = h >= 600 ? 44 : 31;
    const hint = h >= 690 ? 20 : 0;
    const third = Math.min(140, Math.floor((wide - 36) / 3));
    const low = Math.min(h >= 560 ? 70 : 58, third - NAME);
    const least = { acts: h >= 560 ? 50 : 44, gap: 4 };
    const room = h - row - hint - low - least.acts - least.gap * 4 + lap;
    const cell = Math.max(8, Math.min((wide - MARGIN * 2) / SIZE, (room - MARGIN * 2) / HIGH));
    const well = frameOf(cell);
    let spare = Math.max(0, room - well.h);
    const take = (most) => { const n = Math.min(spare, most); spare -= n; return n; };
    const beside = low + spare < third - NAME + 20;
    const band = low + (beside ? 0 : take(third + 20 - low));
    const acts = least.acts + take(72 - least.acts);
    const reads = row + take(h >= 600 ? 12 : 0);
    const more = take(18);
    const dial = beside ? band : band - 20;
    return { mode, reads, hint, cell, well, band, acts: acts + more, gap: least.gap + spare / 4, lap, beside, dial, mini: dial * 0.2, later: dial * 0.118, keep: (acts + more - 14) * 0.36 };
  }

  const SLIP = 11;
  const TAP = 320;
  const FLICK = { speed: 0.55, least: 26, look: 90 };
  const YOUNG = 160;

  class Reader {
    constructor({ step, act, piece }) {
      Object.assign(this, { step, act, piece });
      this.fingers = new Map();
    }
    down(key, x, y, t) {
      this.fingers.set(key, { x, y, x0: x, y0: y, at: t, id: this.piece(), moved: false, wall: 0, far: x, trail: [{ x, y, t }] });
    }
    adopt(f, id, x, y, t) {
      f.id = id;
      f.x = x;
      f.y = y;
      if (t - f.at <= YOUNG) return;
      f.x0 = x;
      f.y0 = y;
      f.trail = [{ x, y, t }];
    }
    move(key, x, y, t) {
      const f = this.fingers.get(key);
      if (!f) return;
      f.trail.push({ x, y, t });
      while (f.trail.length > 2 && t - f.trail[0].t > FLICK.look) f.trail.shift();
      if (Math.hypot(x - f.x0, y - f.y0) > SLIP) f.moved = true;
      const id = this.piece();
      if (!id) {
        f.x = x;
        f.y = y;
        f.wall = 0;
        return;
      }
      if (!f.id) this.adopt(f, id, x, y, t);
      if (f.wall && (x - f.far) * f.wall < 0) {
        f.x = f.far;
        f.wall = 0;
      } else if (f.wall) f.far = x;
      const wide = Math.max(20, this.step() * 0.88);
      const tall = Math.max(20, this.step() * 0.9);
      let dx = x - f.x;
      while (Math.abs(dx) >= wide && Math.abs(dx) > Math.abs(y - f.y) * 0.7) {
        const way = Math.sign(dx);
        if (!this.act(way < 0 ? 'left' : 'right')) {
          f.x = x;
          f.far = x;
          f.wall = way;
          break;
        }
        f.x += way * wide;
        f.y = y;
        dx = x - f.x;
      }
      if (id !== f.id) return;
      let dy = y - f.y;
      while (dy >= tall && dy > Math.abs(x - f.x) * 1.2) {
        f.y += tall;
        f.x = x;
        dy = y - f.y;
        if (!this.act('down')) break;
      }
    }
    up(key, x, y, t) {
      const f = this.fingers.get(key);
      if (!f) return;
      this.fingers.delete(key);
      const id = this.piece();
      if (!f.id && id) this.adopt(f, id, x, y, t);
      if (!f.moved && t - f.at < TAP) {
        this.act('spin');
        return;
      }
      const a = f.trail[0];
      const time = Math.max(8, t - a.t);
      const vy = (y - a.y) / time;
      const vx = Math.abs(x - a.x) / time;
      if (vy > FLICK.speed && vy > vx * 1.5 && y - f.y0 > FLICK.least && id === f.id) this.act('drop');
    }
    cancel(key) {
      this.fingers.delete(key);
    }
    clear() {
      this.fingers.clear();
    }
  }

  class Well {
    constructor(canvas) {
      this.canvas = canvas;
      this.g = canvas.getContext('2d');
      this.px = 0;
      this.cells = [];
      this.stack = sheet(1);
      this.fresh = false;
      this.painter = null;
      this.tracks = new Set();
      this.piece = null;
      this.ghost = -1;
      this.guide = false;
      this.rest = 0;
      this.tw = { x: null, y: null, a: null, in: null };
      this.pose = { a: 0, s: 1 };
      this.hue = HUES[0].slice();
      this.edges = { a: REST.a.slice(), w: REST.w.slice() };
      this.warned = 0;
      this.boost = null;
      this.dim = 0;
      this.gen = 0;
      this.edgeRun = null;
      this.stale = true;
    }

    fit(target) {
      const dpr = window.devicePixelRatio || 1;
      const ratio = Math.min(dpr, 3, Math.sqrt(1700000 / (target * target * SIZE * HIGH)));
      const px = Math.max(4, Math.floor(target * ratio + 0.01));
      if (this.px === px && this.ratio === ratio) return this.cell;
      this.px = px;
      this.ratio = ratio;
      this.cell = px / ratio;
      this.pad = Math.round(MARGIN * ratio);
      this.tiles = new Tiles(px);
      const w = px * SIZE + this.pad * 2;
      const h = px * HIGH + this.pad * 2;
      this.canvas.width = w;
      this.canvas.height = h;
      this.canvas.style.width = `${w / ratio}px`;
      this.canvas.style.height = `${h / ratio}px`;
      this.stack = sheet(w, h);
      this.fresh = false;
      this.paint();
      return this.cell;
    }

    look(hue, dim = 0) {
      this.hue = hue.slice();
      this.dim = dim;
      this.stale = true;
    }

    reset(grid) {
      this.gen++;
      for (const t of [...this.tracks]) this.stop(t);
      this.painter = null;
      this.pose = { a: 0, s: 1 };
      this.edges = { a: REST.a.slice(), w: REST.w.slice() };
      this.warned = 0;
      this.boost = null;
      this.dim = 0;
      this.setPiece(null);
      this.setStack(grid);
    }

    setStack(grid) {
      this.cells = cellsOf(grid);
      this.fresh = false;
      this.stale = true;
    }

    setPiece(piece, ghost = -1, pace = 400) {
      const was = this.piece;
      this.ghost = ghost;
      this.stale = true;
      if (!piece) {
        this.piece = null;
        return;
      }
      if (!was || was.id !== piece.id || was.kind !== piece.kind) {
        this.tw = { x: null, y: null, a: null, in: calm.matches ? null : { t: 0, len: 130 } };
      } else if (!calm.matches) {
        const now = this.shown();
        if (was.x !== piece.x) this.tw.x = { from: now.x - piece.x, t: 0, len: 72 };
        if (was.y !== piece.y) this.tw.y = { from: now.y - piece.y, t: 0, len: clamp(pace * 0.8, 34, 95) };
        if (was.r !== piece.r) {
          const way = (piece.r - was.r + 4) % 4 === 3 ? -1 : 1;
          this.tw.a = { from: now.a - way * Math.PI / 2, t: 0, len: 105 };
        }
      }
      this.piece = { ...piece };
    }

    setRest(rest) {
      if (rest === this.rest) return;
      this.rest = rest;
      this.stale = true;
    }

    setGuide(on) {
      this.guide = on;
      this.stale = true;
    }

    shown() {
      const { tw, piece } = this;
      const off = (t) => (t ? t.from * (1 - out(t.t / t.len)) : 0);
      const born = tw.in ? out(tw.in.t / tw.in.len) : 1;
      return { x: piece.x + off(tw.x), y: piece.y + off(tw.y) - (1 - born) * 0.7, a: off(tw.a), alpha: born };
    }

    run(len, parts) {
      const track = { t: 0, len, ...parts };
      track.done = new Promise((res) => { track.res = res; });
      this.tracks.add(track);
      return track;
    }

    stop(track) {
      if (!this.tracks.delete(track)) return;
      if (track.end) track.end();
      this.stale = true;
      track.res();
    }

    get busy() {
      return this.tracks.size > 0 || Boolean(this.boost);
    }

    frame(dt) {
      let moving = this.busy || this.stale;
      this.stale = false;
      for (const key of ['x', 'y', 'a', 'in']) {
        const t = this.tw[key];
        if (!t) continue;
        moving = true;
        t.t += dt;
        if (t.t >= t.len) this.tw[key] = null;
      }
      if (this.boost) {
        this.boost.t += dt;
        if (this.boost.t >= this.boost.len) this.boost = null;
      }
      for (const t of [...this.tracks]) {
        t.t += dt;
        if (t.tick) t.tick(Math.min(t.t, t.len), dt);
        if (t.t >= t.len) this.stop(t);
      }
      if (moving) this.paint();
    }

    toEdges(goal, len) {
      if (this.edgeRun) this.stop(this.edgeRun);
      const from = { a: this.edges.a.slice(), w: this.edges.w.slice() };
      const time = calm.matches ? QUICK : len;
      this.edgeRun = this.run(time, {
        tick: (t) => {
          const p = soft(t / time);
          for (let i = 0; i < 4; i++) {
            this.edges.a[i] = lerp(from.a[i], goal.a[i], p);
            this.edges.w[i] = lerp(from.w[i], goal.w[i], p);
          }
        }
      });
      return this.edgeRun;
    }

    hint(near) {
      if (this.warned === near) return;
      this.warned = near;
      this.toEdges({ a: [0, near > 0 ? lerp(0.3, 0.95, near) : 0.4, 0.95, 0.4], w: [0, near > 0 ? 1 : 0, 0, 0] }, 420);
    }

    baked() {
      if (this.fresh) return this.stack;
      const g = this.stack.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.stack.width, this.stack.height);
      const { px, pad, tiles } = this;
      for (const c of this.cells) tiles.put(g, c.style || 'block', c, pad + c.x * px, pad + c.y * px);
      this.fresh = true;
      return this.stack;
    }

    paint() {
      const { g, canvas, px, pad, pose } = this;
      if (!px) return;
      const mid = pad + px * SIZE / 2;
      const midY = pad + px * (MOUTH + SIZE / 2);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.clearRect(0, 0, canvas.width, canvas.height);
      if (pose.a || pose.s !== 1) {
        g.translate(mid, midY);
        g.rotate(pose.a);
        g.scale(pose.s, pose.s);
        g.translate(-mid, -midY);
      }
      this.paintNeck();
      this.paintWell();
      for (const t of this.tracks) if (t.under) t.under(g, t.t);
      g.globalAlpha = 1;
      if (this.painter) this.painter(g);
      else g.drawImage(this.baked(), 0, 0);
      g.globalAlpha = 1;
      this.paintEdges();
      if (this.piece) this.paintPiece();
      for (const t of this.tracks) if (t.over) t.over(g, t.t);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      for (const t of this.tracks) if (t.above) t.above(g, t.t);
      g.globalAlpha = 1;
    }

    paintNeck() {
      const { g, px, pad, ratio, edges } = this;
      const alpha = 1 - clamp(edges.a[0] / 0.4);
      if (alpha < 0.02) return;
      const y0 = pad;
      const y1 = pad + px * MOUTH;
      const fade = (tone, a) => {
        const f = g.createLinearGradient(0, y0, 0, y1);
        f.addColorStop(0, css(tone, 0));
        f.addColorStop(1, css(tone, a));
        return f;
      };
      const line = Math.max(1, Math.round(ratio * 0.7));
      g.globalAlpha = alpha;
      g.fillStyle = fade([7, 9, 11], 1);
      g.fillRect(pad, y0, px * SIZE, y1 - y0);
      g.strokeStyle = fade(mix(this.hue, PALE, 0.45), 0.062);
      g.lineWidth = line;
      g.beginPath();
      for (let i = 1; i < SIZE; i++) {
        g.moveTo(pad + i * px, y0);
        g.lineTo(pad + i * px, y1);
      }
      g.stroke();
      const gap = 3 * ratio;
      g.lineCap = 'butt';
      [[pad - gap, 3], [pad + px * SIZE + gap, 1]].forEach(([x, i]) => {
        g.beginPath();
        g.moveTo(x, y0);
        g.lineTo(x, y1);
        const wall = mix(mix(this.hue, WARM, edges.w[i]), SLATE, this.dim);
        const lit = edges.a[i] * (1 - this.dim * 0.55);
        for (const [wide, a] of [[11, 0.07], [6.5, 0.13], [1.9, 1]]) {
          g.strokeStyle = fade(wall, lit * a);
          g.lineWidth = wide * ratio;
          g.stroke();
        }
      });
      g.globalAlpha = 1;
    }

    paintWell() {
      const { g, px, pad } = this;
      const x = pad;
      const y = pad + px * MOUTH;
      const w = px * SIZE;
      g.fillStyle = '#07090b';
      g.fillRect(x, y, w, w);
      g.strokeStyle = css(mix(this.hue, PALE, 0.45), 0.062);
      g.lineWidth = Math.max(1, Math.round(this.ratio * 0.7));
      g.beginPath();
      for (let i = 1; i < SIZE; i++) {
        const q = i * px;
        g.moveTo(x + q, y);
        g.lineTo(x + q, y + w);
        g.moveTo(x, y + q);
        g.lineTo(x + w, y + q);
      }
      g.stroke();
      g.strokeStyle = css(mix(this.hue, PALE, 0.45), 0.2);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + w, y);
      g.stroke();
    }

    paintEdges() {
      const { g, px, pad, ratio, edges, boost } = this;
      const gap = 3 * ratio;
      const x0 = pad - gap;
      const y0 = pad + px * MOUTH - gap;
      const x1 = pad + px * SIZE + gap;
      const y1 = y0 + px * SIZE + gap * 2;
      const lines = [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]];
      const lift = !boost ? 0 : boost.t < 0 ? soft(clamp(1 + boost.t / 90)) : 1 - soft(boost.t / boost.len);
      g.lineCap = 'round';
      lines.forEach(([ax, ay, bx, by], i) => {
        const a = clamp(edges.a[i] + (edges.a[i] > 0.02 ? lift * 0.6 : 0)) * (1 - this.dim * 0.55);
        if (a < 0.02) return;
        let tone = mix(this.hue, WARM, edges.w[i]);
        if (lift) tone = mix(tone, boost.tone, lift * 0.8);
        if (this.dim) tone = mix(tone, SLATE, this.dim);
        const open = edges.a[0] < 0.05;
        const from = open && i === 1 ? ay + gap : ay;
        const to = open && i === 3 ? by + gap : by;
        g.beginPath();
        g.moveTo(ax, from);
        g.lineTo(bx, to);
        for (const [wide, alpha] of [[11, 0.07], [6.5, 0.13], [1.9, 1]]) {
          g.globalAlpha = 1;
          g.strokeStyle = css(tone, a * alpha);
          g.lineWidth = wide * ratio;
          g.stroke();
        }
      });
    }

    paintPiece() {
      const { g, px, pad, tiles, piece } = this;
      const cells = PIECES[piece.kind][piece.r];
      if (this.guide && this.ghost > 0) {
        const born = this.tw.in ? out(this.tw.in.t / this.tw.in.len) : 1;
        g.globalAlpha = born;
        for (const c of cells) tiles.put(g, 'ghost', c, pad + (piece.x + c.x) * px, pad + (piece.y + this.ghost + c.y) * px);
      }
      this.drawPiece(this.shown(), cells, KINDS[piece.kind].box);
      if (this.rest > 0) {
        const full = new Set(this.cells.map((c) => c.y * SIZE + c.x));
        const on = cells.map((c) => ({ x: piece.x + c.x, y: piece.y + c.y, kind: piece.kind })).filter((c) => c.y + 1 >= HIGH || full.has((c.y + 1) * SIZE + c.x));
        if (calm.matches) this.underline(on, 0.8 * this.rest);
        else this.underline(on, 0.8, this.rest);
      }
      g.globalAlpha = 1;
    }

    underline(cells, alpha, grown = 1) {
      const { g, px, pad, ratio } = this;
      const h = 2 * ratio;
      g.globalAlpha = alpha;
      const line = [...cells].sort((a, b) => a.y - b.y || a.x - b.x);
      for (let i = 0; i < line.length; i++) {
        const { x, y, kind } = line[i];
        while (line[i + 1] && line[i + 1].y === y && line[i + 1].x === line[i].x + 1 && line[i + 1].kind === kind) i++;
        const x0 = pad + (x + 0.07) * px;
        const wide = (line[i].x - x + 0.86) * px;
        const top = pad + (y + 1) * px - h / 2;
        g.fillStyle = css(mix(TONES[kind], PALE, 0.6));
        if (grown >= 1) {
          g.fillRect(x0, top, wide, h);
          continue;
        }
        const part = wide * grown / 2;
        g.fillRect(x0, top, part, h);
        g.fillRect(x0 + wide - part, top, part, h);
      }
    }

    drawPiece(now, cells, box) {
      const { g, px, pad, tiles } = this;
      const spinning = Boolean(now.a);
      if (spinning) {
        const cx = pad + (now.x + box / 2) * px;
        const cy = pad + (now.y + box / 2) * px;
        g.save();
        g.translate(cx, cy);
        g.rotate(now.a);
        g.translate(-cx, -cy);
      }
      g.globalAlpha = now.alpha;
      for (const c of cells) tiles.put(g, 'block', c, pad + (now.x + c.x) * px, pad + (now.y + c.y) * px);
      if (spinning) g.restore();
    }
  }

  window.PivotView = { layout, Reader, Well, REST, MARGIN, QUICK, calm, ease: { clamp, lerp, soft, out } };
})();
