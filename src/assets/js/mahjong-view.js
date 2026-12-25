(() => {
  'use strict';
  const Model = window.MahjongModel;
  const Art = window.MahjongArt;
  const { clamp, lerp, span, ease, swell, calm, Clock, TIME, shards } = window.MahjongFx;
  const { FACES, random } = Model;
  const keyOf = (tile) => FACES[tile.face];

  class Board {
    constructor(host) {
      this.host = host;
      this.dress = { look: 'line', marks: null };
      this.tall = 4 / 3;
      this.cam = { x: 0, y: 0, k: 1 };
      this.tiles = [];
      this.byId = new Map();
      this.at = [];
      this.fx = new Set();
      this.W = 0;
      this.ratio = 1;
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'mj-canvas';
      this.canvas.setAttribute('aria-hidden', 'true');
      this.pen = this.canvas.getContext('2d');
      host.prepend(this.canvas);
    }

    load(shape, at, faces) {
      Clock.clear(this);
      this.fx.clear();
      if (this.s !== shape) this.box = null;
      this.s = shape;
      this.at = [...at];
      this.tiles = [];
      this.byId = new Map();
      this.shown = null;
      this.under = null;
      at.forEach((id, slot) => { if (id >= 0) this.add(id, faces[id], slot); });
      Clock.touch(this);
    }

    add(id, face, slot) {
      const [x, y, z] = this.s.slots[slot];
      const tile = { id, face, slot, x, y, z, lift: 0, select: 0, hint: 0, amber: 0, over: 0, cursor: 0, dim: 0, body: 1, ink: 1, alpha: 1 };
      this.tiles.push(tile);
      this.byId.set(id, tile);
      return tile;
    }

    seat(tile, slot) {
      const [x, y, z] = this.s.slots[slot];
      Object.assign(tile, { slot, x, y, z });
    }

    tileAt(slot) { return this.at[slot] >= 0 ? this.byId.get(this.at[slot]) : null; }
    seated() { return this.tiles.filter((t) => this.at[t.slot] === t.id); }
    free(tile) { return Model.isFree(this.s, this.at, tile.slot); }

    bounds(W, tall = this.tall) {
      const { H, T } = Art.measure(W, tall);
      let l = Infinity;
      let t = Infinity;
      let r = -Infinity;
      let b = -Infinity;
      for (const [x, y, z] of this.s.slots) {
        const px = x * W / 2 - z * T;
        const py = y * H / 2 - z * T;
        l = Math.min(l, px);
        t = Math.min(t, py);
        r = Math.max(r, px + W + T);
        b = Math.max(b, py + H + T);
      }
      return { l, t, w: r - l, h: b - t };
    }

    best(w, h, most) {
      let lo = 10;
      let hi = Math.max(10, Math.floor(most / 2) * 2);
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 4) * 2;
        const b = this.bounds(mid, 4 / 3);
        if (b.w <= w && b.h <= h) lo = mid; else hi = mid - 2;
      }
      return lo;
    }

    stretch(W, h, top) {
      let tall = 4 / 3;
      for (let next = tall; next <= top + 0.001; next += 0.01) if (this.bounds(W, next).h <= h) tall = next;
      return tall;
    }

    raster(W) {
      this.W = W;
      this.box = this.bounds(W);
      const { look, marks } = this.dress;
      const letter = Math.round(clamp(540 / (W / this.ratio), 15, 22));
      this.sheet = Art.atlas(look, W, { tall: this.tall, marks, letter });
    }

    surface(w, h, ratio) {
      const cw = Math.round(w * ratio);
      const ch = Math.round(h * ratio);
      this.ratio = ratio;
      if (this.canvas.width !== cw || this.canvas.height !== ch) {
        this.canvas.width = cw;
        this.canvas.height = ch;
        this.canvas.style.width = `${w}px`;
        this.canvas.style.height = `${h}px`;
      }
    }

    wear(dress) {
      this.dress = dress;
      if (this.W && this.s) this.raster(this.W);
      Clock.touch(this);
    }

    spot(tile) {
      const { H, T } = this.sheet;
      const up = tile.lift * T;
      return { x: tile.x * this.W / 2 - tile.z * T - this.box.l - up * 0.45, y: tile.y * H / 2 - tile.z * T - this.box.t - up * 0.85 };
    }

    rect(tile) {
      const p = this.spot(tile);
      const k = this.cam.k / this.ratio;
      return { x: this.cam.x + p.x * k, y: this.cam.y + p.y * k, w: this.W * k, h: this.sheet.H * k, d: this.sheet.T * k };
    }

    sorted() { return this.tiles.sort((a, b) => a.z - b.z || (a.x + a.y) - (b.x + b.y) || a.id - b.id); }

    hit(x, y, assist = 0) {
      let found = null;
      let near = null;
      let gap = Infinity;
      for (const tile of this.sorted()) {
        if (this.at[tile.slot] !== tile.id) continue;
        const r = this.rect(tile);
        if (x >= r.x && y >= r.y && x <= r.x + r.w + r.d * 0.6 && y <= r.y + r.h + r.d * 0.6) found = tile;
        const d = Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
        if (d < gap && this.free(tile)) { gap = d; near = tile; }
      }
      if (found && this.free(found)) return found;
      return near && gap <= assist ? near : found;
    }

    stamp(key, x, y, a, dw = this.sheet.cw, dh = this.sheet.ch) {
      if (a <= 0.004) return;
      const { canvas, pos, cw, ch, M } = this.sheet;
      const p = pos[key];
      this.pen.globalAlpha = a > 1 ? 1 : a;
      this.pen.drawImage(canvas, p.x, p.y, cw, ch, x - M, y - M, dw, dh);
    }

    paint() {
      if (!this.sheet || !this.canvas.width || !this.box) return;
      const g = this.pen;
      const { look } = this.dress;
      const { x, y, k } = this.cam;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.canvas.width, this.canvas.height);
      g.setTransform(k, 0, 0, k, k === 1 ? Math.round(x * this.ratio) : x * this.ratio, k === 1 ? Math.round(y * this.ratio) : y * this.ratio);
      const layers = [[], [], [], [], []];
      for (const tile of this.sorted()) if (tile.alpha > 0) layers[Math.round(clamp(tile.z, 0, 4))].push(tile);
      layers.forEach((list, z) => {
        const shade = Art.shadeOf(look, z);
        const ink = Art.inkOf(look, z);
        for (const tile of list) {
          tile.at = this.spot(tile);
          this.stamp('shade', tile.at.x, tile.at.y, tile.alpha * tile.body * shade);
        }
        for (const tile of list) {
          const { x: px, y: py } = tile.at;
          const a = tile.alpha;
          this.stamp(`body${z}`, px, py, a * tile.body);
          this.stamp('over', px, py, a * tile.over);
          this.stamp('amber', px, py, a * tile.amber);
          this.stamp('hint', px, py, a * tile.hint);
          this.stamp('select', px, py, a * tile.select);
          this.stamp(keyOf(tile), px, py, a * tile.ink * lerp(ink, 1, Math.max(tile.select, tile.hint, tile.amber)));
          this.stamp('dim', px, py, a * tile.body * tile.dim);
        }
      });
      for (const tile of this.tiles) if (tile.cursor && tile.at) this.stamp('cursor', tile.at.x, tile.at.y, tile.alpha);
      for (const f of this.fx) f.draw(g, f.t);
      g.globalAlpha = 1;
    }

    play(len, draw, o = {}) {
      const old = o.id ? [...this.fx].find((f) => f.id === o.id) : null;
      if (old) { this.fx.delete(old); Clock.jobs.delete(old.job); }
      const start = o.back ? (old ? old.t : len) : 0;
      const f = { id: o.id, t: start, draw };
      this.fx.add(f);
      return new Promise((done) => {
        f.job = Clock.run(this, {
          delay: o.delay || 0, ease: o.ease || ease.line, len: o.time || len,
          fn: (p, t) => { f.t = o.back ? start * (1 - p) : t; },
          end: (whole) => { this.fx.delete(f); if (o.end) o.end(whole); done(whole); }
        });
      });
    }

    choose(tile, on) {
      this.settle(tile);
      Clock.tween(this, tile, 'select', on ? 1 : 0, on ? 130 : 160);
      if (!calm.matches) Clock.tween(this, tile, 'lift', on ? 1 : 0, on ? 190 : 200, { ease: on ? ease.out : ease.soft });
    }

    hover(tile) {
      if (tile === this.under) return;
      if (this.under) Clock.tween(this, this.under, 'over', 0, 160);
      this.under = tile;
      if (tile) Clock.tween(this, tile, 'over', 1, 90);
    }

    refuse(tile) {
      const show = (one, top, delay) => Clock.run(this, { id: `${one.id}:amber`, delay, len: 1250, fn: (p, t) => { one.amber = top * swell(t, 150, 520, 580); }, end: () => { one.amber = 0; } });
      this.tiles.forEach((one) => { if (one.amber) Clock.tween(this, one, 'amber', 0, 120); });
      show(tile, 0.92, 0);
      Model.holders(this.s, this.at, tile.slot).forEach((slot) => show(this.tileAt(slot), 0.55, calm.matches ? 0 : 90));
    }

    point(pair) {
      this.unpoint();
      this.shown = pair;
      pair.forEach((tile, i) => Clock.run(this, {
        id: `${tile.id}:hint`, delay: calm.matches ? 0 : i * 130, len: 1900,
        fn: (p, t) => { tile.hint = calm.matches ? span(t, 0, 200) : ease.soft(span(t, 0, 260)) * (1 - 0.55 * Math.sin(Math.PI * span(t, 520, 1500)) ** 2); }
      }));
    }

    unpoint() {
      if (!this.shown) return;
      this.shown.forEach((tile) => Clock.tween(this, tile, 'hint', 0, 180));
      this.shown = null;
    }

    lights(show) {
      this.tiles.forEach((tile) => {
        const want = show && this.at[tile.slot] === tile.id && !this.free(tile) ? 1 : 0;
        if (tile.dim !== want) Clock.tween(this, tile, 'dim', want, 220, { ease: ease.soft });
      });
    }

    burst(tile, mate) {
      const key = keyOf(tile);
      const from = this.spot(tile);
      const { W, sheet } = this;
      const { H, M, canvas, pos } = sheet;
      const { cols, rows } = Art.GRID;
      const q = W / cols;
      const r = H / rows;
      const parts = shards(Art.cells(key, sheet), { W, H, cols, rows, from, to: mate ? this.spot(mate) : from, rnd: random(tile.id * 131 + 7) });
      const cell = pos[key];
      const bloom = `bloom-${Art.tintOf(key)}`;
      const strength = Art.inkOf(this.dress.look, 0) * (this.dress.look === 'line' ? 0.5 : 0.62);
      return (g, t) => {
        if (this.sheet !== sheet) return;
        const b = swell(t, 150, 0, 440);
        if (b > 0) {
          const k = lerp(1, 1.9, ease.out(span(t, 0, 560)));
          const w = sheet.cw * k;
          const h = sheet.ch * k;
          this.stamp(bloom, from.x + W / 2 - w / 2 + M, from.y + H / 2 - h / 2 + M, b * strength, w, h);
        }
        for (const f of parts) {
          const u = t - f.wait;
          const p = ease.out(span(u, 0, f.life));
          const m = ease.soft(span(u, -70, 60));
          const fade = 1 - ease.soft(span(u, f.life * 0.36, f.life));
          if (fade <= 0) continue;
          const x = f.x + f.dx * p;
          const y = f.y + f.dy * p;
          if (m < 1 && !f.c.rim) {
            g.globalAlpha = 1 - m;
            g.drawImage(canvas, cell.x + M + f.c.x * q, cell.y + M + f.c.y * r, q, r, x - q / 2, y - r / 2, q, r);
          }
          if (m > 0) {
            const w = q * lerp(1, f.size, p) * 0.9;
            g.globalAlpha = fade * m * f.c.power;
            g.fillStyle = f.pale ? '#f8fafc' : f.c.color;
            g.fillRect(x - w / 2, y - w / 2, w, w);
          }
        }
      };
    }

    lose(tile) {
      this.tiles = this.tiles.filter((one) => one !== tile);
      if (this.byId.get(tile.id) !== tile) return;
      this.byId.delete(tile.id);
      ['select', 'lift', 'hint', 'over', 'amber', 'dim', 'body', 'ink', 'alpha'].forEach((k) => Clock.drop(this, `${tile.id}:${k}`));
    }

    async match(a, b, delay = 70) {
      this.unpoint();
      if (this.under === a || this.under === b) this.under = null;
      const pair = [a, b];
      pair.forEach((tile) => { this.at[tile.slot] = -1; tile.leaving = true; this.choose(tile, true); });
      const goes = pair.map((tile, i) => {
        const id = `${tile.id}:go`;
        if (calm.matches) return new Promise((done) => Clock.run(this, { id, delay, len: 240, ease: ease.soft, fn: (p) => { tile.alpha = 1 - p; }, end: done }));
        return new Promise((done) => {
          Clock.run(this, {
            id, delay,
            end: (whole) => {
              if (!whole || !tile.leaving) { done(false); return; }
              tile.ink = 0;
              Clock.tween(this, tile, 'select', 0, 220, { ease: ease.soft });
              Clock.tween(this, tile, 'body', 0, 230, { ease: ease.soft });
              this.play(TIME.crack, this.burst(tile, pair[1 - i]), { id: `${tile.id}:fx` }).then(done);
            }
          });
        });
      });
      const whole = await Promise.all(goes);
      pair.forEach((tile) => { if (tile.leaving) this.lose(tile); });
      return whole.every(Boolean);
    }

    async restore(pair, faces) {
      this.unpoint();
      const tiles = pair.map(([slot, id]) => {
        const old = this.byId.get(id);
        if (old) { old.leaving = false; Clock.drop(this, `${id}:go`); this.lose(old); }
        this.at[slot] = id;
        const tile = this.add(id, faces[id], slot);
        if (calm.matches) tile.alpha = 0;
        else Object.assign(tile, { body: 0, ink: 0 });
        return tile;
      });
      if (calm.matches) return Promise.all(tiles.map((tile) => new Promise((done) => Clock.run(this, { id: `${tile.id}:alpha`, len: 240, ease: ease.soft, fn: (p) => { tile.alpha = p; }, end: done }))));
      return Promise.all(tiles.map((tile, i) => {
        Clock.tween(this, tile, 'body', 1, 260, { delay: 200, ease: ease.soft });
        return this.play(TIME.crack, this.burst(tile, tiles[1 - i]), { id: `${tile.id}:fx`, back: true, ease: ease.soft, time: TIME.gather, end: () => { tile.ink = 1; } });
      }));
    }

    async wash(next) {
      this.unpoint();
      this.hover(null);
      const moves = [];
      next.forEach((id, slot) => {
        if (id < 0) return;
        const tile = this.byId.get(id);
        const [x, y, z] = this.s.slots[slot];
        moves.push({ tile, slot, a: { x: tile.x, y: tile.y, z: tile.z }, b: { x, y, z }, still: tile.slot === slot });
      });
      moves.forEach(({ tile }) => this.settle(tile));
      this.at = [...next];
      const fade = (len, value) => Promise.all(moves.map(({ tile }) => new Promise((done) => Clock.run(this, { id: `${tile.id}:alpha`, len, ease: ease.soft, fn: (p) => { tile.alpha = value(p); }, end: done }))));
      if (calm.matches) {
        const whole = await fade(170, (p) => 1 - p);
        moves.forEach(({ tile, slot }) => this.seat(tile, slot));
        return whole.every(Boolean) ? fade(200, (p) => p) : whole;
      }
      const rnd = random(moves.length * 17 + 3);
      return Promise.all(moves.map((m) => {
        m.tile.slot = m.slot;
        if (m.still) return true;
        const dx = m.b.x - m.a.x;
        const dy = m.b.y - m.a.y;
        const bow = 0.34;
        const cx = (m.a.x + m.b.x) / 2 - dy * bow;
        const cy = (m.a.y + m.b.y) / 2 + dx * bow;
        const hop = lerp(0.35, 1.1, rnd());
        const len = clamp(480 + Math.hypot(dx, dy) * 18, 480, 760);
        return new Promise((done) => Clock.run(this, {
          id: `${m.tile.id}:wash`, delay: rnd() * (TIME.mix - 760), len,
          fn: (raw) => {
            const p = ease.glide(raw);
            const q = 1 - p;
            m.tile.x = q * q * m.a.x + 2 * q * p * cx + p * p * m.b.x;
            m.tile.y = q * q * m.a.y + 2 * q * p * cy + p * p * m.b.y;
            m.tile.z = lerp(m.a.z, m.b.z, p) + hop * Math.sin(Math.PI * p);
          },
          end: (whole) => { this.seat(m.tile, m.slot); done(whole); }
        }));
      }));
    }

    deal() {
      const top = Math.max(...this.tiles.map((t) => t.x + t.y));
      return Promise.all(this.tiles.map((tile) => new Promise((done) => {
        const still = calm.matches;
        tile.alpha = 0;
        Clock.run(this, {
          id: `${tile.id}:deal`, delay: still ? 0 : tile.z * 95 + (tile.x + tile.y) / top * 260, len: still ? 220 : 280,
          fn: (p) => { tile.alpha = ease.soft(Math.min(1, p * 1.5)); if (!still) tile.lift = 1.9 * (1 - ease.out(p)); },
          end: (whole) => { tile.alpha = 1; if (!still) tile.lift = 0; done(whole); }
        });
      })));
    }

    settle(tile) {
      if (![...Clock.jobs].some((j) => j.owner === this && j.id === `${tile.id}:deal`)) return;
      Clock.drop(this, `${tile.id}:deal`);
      tile.alpha = 1;
      tile.lift = 0;
    }

    glow(faces, delay = 0) {
      const list = this.s.slots.map(([x, y, z], slot) => ({ x, y, z, key: `ghost-${Art.tintOf(FACES[faces[slot]])}` }));
      return this.play(TIME.win, (g, t) => {
        const { W, box, sheet: { H, T } } = this;
        const leave = ease.soft(span(t, 1350, TIME.win));
        for (const o of list) {
          const px = o.x * W / 2 - o.z * T - box.l;
          const py = o.y * H / 2 - o.z * T - box.t;
          const away = Math.hypot(px + W / 2 - box.w / 2, py + H / 2 - box.h / 2) / Math.hypot(box.w / 2, box.h / 2);
          const wait = calm.matches ? 0 : o.z * 130 + away * 460;
          const up = calm.matches ? 0 : T * 0.9 * o.z * leave;
          this.stamp(o.key, px - up * 0.6, py - up, ease.soft(span(t, wait, wait + 420)) * (1 - leave) * (0.62 + o.z * 0.09));
        }
      }, { delay });
    }

    warm() {
      const { sheet } = this;
      const keys = [...new Set(this.tiles.map(keyOf))];
      const idle = window.requestIdleCallback || ((fn) => setTimeout(() => fn({ timeRemaining: () => 0 }), 40));
      const next = (time) => {
        if (this.sheet !== sheet) return;
        do Art.cells(keys.pop(), sheet); while (keys.length && time.timeRemaining() > 6);
        if (keys.length) idle(next);
      };
      if (keys.length) idle(next);
    }

    busy() { return [...Clock.jobs].some((j) => j.owner === this); }
  }

  const SLIP = 10;
  const ROOMY = 54;
  const EDGE = 8;
  const GLIDE = 240;
  const CLOSER = 1.03;
  const coarse = window.matchMedia('(pointer: coarse)');

  function listen(stage, board, o) {
    const live = new Map();
    let kind = '';
    let start = null;
    let grip = null;
    let whole = 0;
    let near = false;
    let glide = 0;
    let wheel = 0;
    let base = 0;
    let hover = null;
    let side = EDGE;
    let foot = 0;

    const cam = () => board.cam;
    const tile = () => board.W * cam().k / board.ratio;
    const most = () => Math.max(ROOMY, coarse.matches ? whole : whole * 1.6);
    const even = (css) => Math.max(10, Math.round(css * board.ratio / 2) * 2);

    function clip() {
      const c = cam();
      const w = stage.clientWidth;
      const h = stage.clientHeight - foot;
      const bw = board.box.w * c.k / board.ratio;
      const bh = board.box.h * c.k / board.ratio;
      c.x = bw + side * 2 <= w ? (w - bw) / 2 : clamp(c.x, w - bw - side, side);
      c.y = bh + EDGE * 2 <= h ? (h - bh) / 2 : clamp(c.y, h - bh - EDGE, EDGE);
    }

    function tell() {
      const now = tile() > whole * CLOSER;
      if (now === near) return;
      near = now;
      o.zoomed(near);
    }

    function show() { clip(); Clock.touch(board); }

    function settle(css) {
      cancelAnimationFrame(glide);
      glide = 0;
      const c = cam();
      const cx = stage.clientWidth / 2;
      const cy = stage.clientHeight / 2;
      const was = tile();
      board.raster(even(css));
      const by = (board.W / board.ratio) / (was || 1);
      c.x = cx - (cx - c.x) * by;
      c.y = cy - (cy - c.y) * by;
      c.k = 1;
      show();
      tell();
      o.rested();
    }

    function layout(keep) {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      if (!w || !h || !board.s) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 3, Math.max(1, Math.sqrt(2800000 / (w * h))));
      const had = keep && near ? tile() : 0;
      board.surface(w, h, ratio);
      const { most: cap, tall, edge, foot: covered } = o.room();
      side = edge;
      foot = covered;
      const high = (h - foot - EDGE * 2) * ratio;
      const W = board.best((w - side * 2) * ratio, high, cap * ratio);
      board.tall = board.stretch(W, high, tall);
      whole = W / ratio;
      settle(had > whole * CLOSER ? Math.min(had, most()) : whole);
      board.paint();
    }

    function pin(x, y) {
      const c = cam();
      return { u: (x - c.x) / tile(), v: (y - c.y) / tile() };
    }

    function zoom(x, y, to, at) {
      const c = cam();
      const next = clamp(to, whole, most());
      c.k = next * board.ratio / board.W;
      c.x = x - at.u * next;
      c.y = y - at.v * next;
      show();
      tell();
    }

    function commit() { settle(tile() < whole * 1.05 ? whole : tile()); }

    function fit() {
      if (!near) return;
      if (calm.matches) { settle(whole); return; }
      const c = cam();
      const from = { t: tile(), x: c.x, y: c.y };
      const k = whole / board.W;
      const end = { x: (stage.clientWidth - board.box.w * k) / 2, y: (stage.clientHeight - foot - board.box.h * k) / 2 };
      const begun = performance.now();
      const go = (now) => {
        const p = ease.soft(clamp((now - begun) / GLIDE));
        c.k = lerp(from.t, whole, p) * board.ratio / board.W;
        c.x = lerp(from.x, end.x, p);
        c.y = lerp(from.y, end.y, p);
        board.paint();
        if (p < 1) glide = requestAnimationFrame(go);
        else settle(whole);
      };
      cancelAnimationFrame(glide);
      glide = requestAnimationFrame(go);
    }

    function reveal(r) {
      if (!near) return;
      const c = cam();
      const pad = 24;
      c.x += Math.max(0, pad - r.x) - Math.max(0, r.x + r.w + pad - stage.clientWidth);
      c.y += Math.max(0, pad - r.y) - Math.max(0, r.y + r.h + pad - stage.clientHeight);
      show();
      o.rested();
    }

    const local = (e) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const pair = () => {
      const [a, b] = [...live.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)) };
    };
    const hug = () => { const now = pair(); grip = { d: now.d, tile: tile(), at: pin(now.x, now.y) }; };
    const grab = (id) => { try { stage.setPointerCapture(id); } catch (e) { return; } };

    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.mj-float') || (e.pointerType === 'mouse' && e.button)) return;
      if (e.isPrimary) { live.clear(); kind = ''; }
      if (glide) settle(whole);
      const p = local(e);
      live.set(e.pointerId, p);
      grab(e.pointerId);
      if (live.size === 1) start = { ...p, type: e.pointerType, ok: o.ready() };
      else { kind = 'pinch'; if (live.size === 2) hug(); }
    });

    stage.addEventListener('pointermove', (e) => {
      const old = live.get(e.pointerId);
      const p = local(e);
      if (!old) { if (e.pointerType === 'mouse') o.over(p); return; }
      if (kind === 'pinch' && live.size > 1) {
        live.set(e.pointerId, p);
        const now = pair();
        grip.tile = clamp(grip.tile * now.d / grip.d, whole, most());
        grip.d = now.d;
        zoom(now.x, now.y, grip.tile, grip.at);
        return;
      }
      if (!kind && Math.hypot(p.x - start.x, p.y - start.y) > SLIP) kind = 'pan';
      if (kind) {
        if (near) { cam().x += p.x - old.x; cam().y += p.y - old.y; show(); }
        live.set(e.pointerId, p);
      }
    });

    function leave(e) {
      if (!live.delete(e.pointerId)) return;
      if (live.size) { if (live.size > 1) hug(); return; }
      const was = kind;
      kind = '';
      if (was === 'pinch') commit();
      else if (was === 'pan') { if (near) settle(tile()); }
      else if (e.type === 'pointerup' && start.ok) o.tap(start, start.type);
    }
    stage.addEventListener('pointerup', leave);
    stage.addEventListener('pointercancel', leave);
    stage.addEventListener('pointerleave', () => o.over(null));

    stage.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    ['contextmenu', 'selectstart', 'dragstart', 'dblclick'].forEach((type) => stage.addEventListener(type, (e) => e.preventDefault()));

    const later = () => { clearTimeout(wheel); wheel = setTimeout(() => { wheel = 0; if (!live.size) commit(); }, 160); };
    stage.addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (live.size || glide) return;
      const p = local(e);
      if (!wheel || Math.hypot(p.x - hover.x, p.y - hover.y) > 4) hover = { ...p, at: pin(p.x, p.y) };
      const by = clamp(e.deltaY * (e.deltaMode ? 16 : 1), -24, 24);
      zoom(p.x, p.y, tile() * Math.exp(-by * 0.0105), hover.at);
      later();
    }, { passive: false });
    stage.addEventListener('gesturestart', (e) => { e.preventDefault(); if (live.size) return; base = tile(); const p = local(e); hover = { ...p, at: pin(p.x, p.y) }; });
    stage.addEventListener('gesturechange', (e) => { e.preventDefault(); if (live.size || !base) return; const p = local(e); zoom(p.x, p.y, base * e.scale, hover.at); later(); });
    stage.addEventListener('gestureend', (e) => { e.preventDefault(); base = 0; });

    return { layout, fit, reveal, roomy: () => most() > whole * 1.05, zoomed: () => near, whole: () => whole, tile, reset: () => { live.clear(); kind = ''; if (near) settle(whole); } };
  }

  window.MahjongView = { Board, listen };
})();
