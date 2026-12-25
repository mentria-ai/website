(() => {
  'use strict';
  const { clamp, lerp, span, arc, ease, random, calm, Clock, run } = window.TablesFx;
  const Art = window.TablesArt;
  const M = window.DominoesModel;
  const { TILES, wrap } = M;
  const RANK = { stock: 0, wash: 0, seat: 1, line: 2, hand: 3 };
  const flatAt = (a) => Math.abs(Math.cos(a * Math.PI / 180)) > 0.5;
  const rad = (a) => a * Math.PI / 180;

  class Table {
    constructor(host, { hue = true } = {}) {
      this.host = host;
      this.hue = hue;
      this.view = 0;
      this.open = true;
      this.shown = false;
      this.g = null;
      this.tiles = TILES.map((_, t) => ({ t, x: 0, y: 0, a: 90, s: 10, h: 0, face: 0, alpha: 0, glow: 0, dim: 1, z: 0, k: 0, zone: 'stock', busy: false }));
      this.picked = -1;
      this.live = null;
      this.hint = null;
      this.ends = 0;
      this.shut = 0;
      this.pulses = [];
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'tb-paint';
      this.canvas.setAttribute('aria-hidden', 'true');
      host.append(this.canvas);
      this.layout();
    }

    colorOf(n) { return this.hue && n ? Art.PIP[n].glow : '#22d3ee'; }

    layout() {
      const w = this.host.clientWidth;
      const h = this.host.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const cw = Math.round(w * dpr);
      const ch = Math.round(h * dpr);
      if (this.canvas.width !== cw || this.canvas.height !== ch) {
        this.canvas.width = cw;
        this.canvas.height = ch;
        this.canvas.style.width = `${w}px`;
        this.canvas.style.height = `${h}px`;
      }
      Object.assign(this, { dpr, w, h, wrapAt: 0 });
      this.settle();
      if (this.onlayout) this.onlayout();
      Clock.touch(this);
    }

    regions() {
      const { w, h, g } = this;
      const wide = h < 420 && w > h * 1.4;
      const small = w < 560;
      const big = !wide && !small && h > 640;
      const pad = small ? 8 : 14;
      const n = g.hands[this.view].length;
      const seatH = wide ? 48 : small ? (h < 460 ? 50 : 58) : 66;
      const pileW = wide ? 172 : 0;
      const handW = w - pad * 2 - pileW;
      const most = wide ? 32 : big ? 46 : 39;
      let size = Math.min(most, handW / (Math.max(7, n) * 1.17), h < 460 && !wide ? 32 : most);
      let rows = 1;
      if (size < 27 && !wide) {
        rows = 2;
        size = Math.min(29, handW / (Math.ceil(n / 2) * 1.17));
      }
      const handH = Math.max(Math.min(most, h < 460 && !wide ? 32 : most) * 2, rows * size * 2 + (rows - 1) * 6) + (wide ? 12 : 18);
      const railH = wide ? 0 : small ? 46 : 52;
      const seats = g.players - 1;
      const seatW = (w - 16) / seats;
      return {
        wide, small, size, rows, seatH, handH,
        field: { x: pad, y: seatH + 2, w: w - pad * 2, h: h - seatH - handH - railH - 4 },
        hand: { x: pad + pileW, y: h - handH, w: handW, h: handH },
        rail: wide ? { x: pad, y: h - handH, w: pileW, h: handH } : { x: pad, y: h - handH - railH, w: w - pad * 2, h: railH },
        seats: Array.from({ length: seats }, (_, i) => ({ x: 8 + i * seatW, y: 22, w: seatW, h: seatH - 22 })),
        tile: wide ? 34 : small ? 32 : big ? 44 : 36,
        seatTile: small ? 14.5 : 18,
        pileTile: small || wide ? 15 : 17
      };
    }

    order() { return Array.from({ length: this.g ? this.g.players - 1 : 0 }, (_, i) => (this.view + 1 + i) % this.g.players); }

    goals() {
      const { g } = this;
      const R = this.regions();
      const out = new Array(28);
      const { field, hand, rail, size, rows } = R;
      this.area = R;
      if (!this.wrapAt) this.wrapAt = M.widthFor(field.w, field.h, 18, R.tile);
      this.artSize = Math.max(size, R.tile);
      const line = M.snake(g, this.wrapAt);
      const { reach } = line;
      const raw = Math.min(R.tile, field.w / (reach.r - reach.l + 0.5), field.h / (reach.b - reach.t + 0.5));
      const s = raw >= R.tile ? R.tile : Math.floor(raw * 2) / 2;
      const cx = field.x + field.w / 2 - (reach.l + reach.r) / 2 * s;
      const cy = field.y + field.h / 2 - (reach.t + reach.b) / 2 * s;
      this.map = { s, cx, cy, spots: line.spots, at: new Map(line.tiles.map((p) => [p.t, p])) };
      for (const p of line.tiles) out[p.t] = { x: cx + p.x * s, y: cy + p.y * s, a: p.a, s, face: 1, zone: 'line', k: 0, alpha: 1 };
      this.order().forEach((p, i) => {
        const r = R.seats[i];
        const list = g.hands[p];
        const z = Math.max(Math.min(R.seatTile, r.h / 2.15, r.w * 0.94 / (list.length * 1.13)), Math.min(9.5, r.h / 2.15));
        const gap = Math.min(z * 1.13, (r.w * 0.94 - z) / Math.max(1, list.length - 1));
        list.forEach((t, k) => { out[t] = { x: r.x + r.w / 2 + (k - (list.length - 1) / 2) * gap, y: r.y + r.h / 2, a: 90, s: z, face: this.shown ? 1 : 0, zone: 'seat', k, alpha: 1 }; });
      });
      const mine = g.hands[this.view];
      const per = Math.ceil(mine.length / rows);
      const gap = Math.min(size * 1.17, hand.w / Math.max(1, per));
      mine.forEach((t, i) => {
        const row = Math.floor(i / per);
        const count = row === rows - 1 ? mine.length - per * row : per;
        out[t] = { x: hand.x + hand.w / 2 + ((i % per) - (count - 1) / 2) * gap, y: hand.y + hand.h / 2 - 2 + (row - (rows - 1) / 2) * (size * 2 + 6), a: 90, s: size, face: this.open || this.shown ? 1 : 0, zone: 'hand', k: i, alpha: 1 };
      });
      this.pile = { x: rail.x + 26, y: rail.y + rail.h / 2 };
      g.stock.forEach((t, i) => { out[t] = { x: this.pile.x + Math.min(i, 9) * 1.1 - 4, y: this.pile.y - Math.min(i, 9) * 0.9 + 4, a: 90, s: R.pileTile, face: 0, zone: 'stock', k: i, alpha: g.rules === 'block' ? 0.3 : 1 }; });
      return out;
    }

    settle() {
      if (!this.g || !this.w) return;
      this.goal = this.goals();
      this.goal.forEach((q, t) => {
        const p = this.tiles[t];
        if (!p.busy) Object.assign(p, q, { h: 0 });
      });
    }

    seat(view, open) {
      this.view = view;
      this.open = open;
    }

    rest() {
      this.shut = 0;
      this.picked = -1;
      this.live = null;
      this.hint = null;
      this.ends = 0;
      this.pulses = [];
      this.tiles.forEach((p) => Object.assign(p, { busy: false, dim: 1, glow: 0, tint: null, z: 0 }));
    }

    show(g, shown = false) {
      this.g = g;
      this.shown = shown;
      this.wrapAt = 0;
      this.rest();
      this.settle();
      Clock.touch(this);
    }

    relax(ms = 300, { skip = -1, delay = null, lift = 0 } = {}) {
      this.goal = this.goals();
      const token = this.relaxing = {};
      const fades = calm();
      const films = this.goal.map((q, t) => ({ p: this.tiles[t], f: { ...this.tiles[t] }, late: delay && !fades ? delay(t, q) : 0 })).filter(({ p }) => p.t !== skip && !p.busy);
      films.forEach(({ p }) => Object.assign(p, { zone: this.goal[p.t].zone, k: this.goal[p.t].k }));
      const total = fades ? 200 : ms + Math.max(0, ...films.map((o) => o.late));
      if (this.onlayout) this.onlayout();
      return run(this, total, (t) => {
        if (this.relaxing !== token) return;
        for (const { p, f, late } of films) {
          if (p.busy) continue;
          const q = this.goal[p.t];
          const far = Math.abs(f.x - q.x) + Math.abs(f.y - q.y) > (fades ? 2 : 40) || Math.abs(f.face - q.face) > 0.5;
          if (fades) {
            Object.assign(p, { x: q.x, y: q.y, a: q.a, s: q.s, face: q.face, h: 0, alpha: far ? q.alpha * t / 200 : q.alpha });
            continue;
          }
          const raw = span(t, late, late + ms);
          const k = ease.inOut(raw);
          p.x = lerp(f.x, q.x, k);
          p.y = lerp(f.y, q.y, k);
          p.a = raw >= 1 ? q.a : f.a + wrap(q.a - f.a) * k;
          p.s = lerp(f.s, q.s, k);
          p.face = lerp(f.face, q.face, k);
          p.alpha = lerp(f.alpha, q.alpha, Math.min(1, k * 2));
          p.h = lerp(f.h, 0, k) + (far ? lift * arc(raw) : 0);
        }
      }, () => { if (this.relaxing === token) films.forEach(({ p }) => { if (!p.busy) Object.assign(p, this.goal[p.t], { h: 0 }); }); });
    }

    async place(t, end, next, { from = null } = {}) {
      const p = this.tiles[t];
      if (from) Object.assign(p, from);
      const first = this.g.first < 0;
      const spot = first ? null : this.map.spots[end][M.isDouble(t) ? 'two' : 'one'];
      const inner = first ? 0 : this.g.ends[end];
      const token = p.flight = {};
      p.busy = true;
      p.z = 6;
      this.picked = -1;
      this.live = null;
      this.hint = null;
      this.fadeEnds(0);
      this.tiles.forEach((o) => { o.dim = 1; });
      const f = { ...p };
      this.g = next;
      this.relax(320, { skip: t });
      const goal = () => this.goal[t];
      const land = () => { if (p.flight === token) Object.assign(p, goal(), { h: 0, busy: false, z: 0 }); };
      if (calm()) {
        return run(this, 220, (ms) => {
          if (ms > 110) Object.assign(p, goal(), { h: 0 });
          p.alpha = ms > 110 ? span(ms, 110, 220) : 1 - span(ms, 0, 110);
        }, land);
      }
      const way = first ? [0, 0] : [Math.cos(rad(spot.a)), Math.sin(rad(spot.a))];
      const short = () => (first ? 0 : 0.42 * goal().s);
      const dist = Math.hypot(goal().x + way[0] * short() - f.x, goal().y + way[1] * short() - f.y);
      const fly = clamp(210 + dist * 0.42, 240, 420);
      const down = 60;
      const slide = first ? 0 : 105;
      const high = clamp(dist / 260, 0.35, 0.8);
      const whole = await run(this, fly + down + slide, (ms) => {
        const q = goal();
        const k = ease.glide(ms / fly);
        const j = ease.press(span(ms, fly + down * 0.6, fly + down + slide));
        p.x = lerp(f.x, q.x + way[0] * short(), k) - way[0] * short() * j;
        p.y = lerp(f.y, q.y + way[1] * short(), k) - way[1] * short() * j;
        p.a = f.a + wrap(q.a - f.a) * ease.inOut(span(ms, fly * 0.08, fly * 0.86));
        p.s = lerp(f.s, q.s, k);
        p.face = lerp(f.face, 1, ease.inOut(span(ms, 0, fly * 0.6)));
        p.h = lerp(f.h, 0, k) + high * arc(Math.pow(clamp(ms / (fly + down)), 0.9));
      }, land);
      if (whole && !first) this.meet(t, end, inner);
      return whole;
    }

    meet(t, end, n) {
      const arm = end ? this.g.right : this.g.left;
      const pulse = { list: [t, arm.length > 1 ? arm[arm.length - 2].t : this.g.first], color: this.colorOf(n), a: 1 };
      this.pulses.push(pulse);
      run(this, 420, (ms) => { pulse.a = 1 - ease.inOut(ms / 420); }, () => { this.pulses = this.pulses.filter((x) => x !== pulse); });
    }

    async take(next) {
      const p = this.tiles[this.g.stock[this.g.stock.length - 1]];
      p.z = 5;
      this.g = next;
      await this.relax(300, { lift: 0.5 });
      p.z = 0;
    }

    fadeEnds(to) {
      const from = this.ends;
      if (from === to) return;
      const token = this.fading = {};
      run(this, 160, (t) => { if (this.fading === token) this.ends = lerp(from, to, t / 160); });
    }

    turn(live = null) {
      this.live = live;
      this.hint = null;
      const films = this.tiles.map((p) => ({ p, from: p.dim, to: live && p.zone === 'hand' && !live.has(p.t) ? 0.4 : 1 }));
      const token = this.dimming = {};
      run(this, 170, (t) => { if (this.dimming === token) films.forEach(({ p, from, to }) => { p.dim = lerp(from, to, t / 170); }); });
      this.fadeEnds(live && live.size ? 1 : 0);
    }

    pick(t) {
      const was = this.picked;
      this.picked = t;
      for (const x of new Set([was, t])) {
        if (x < 0) continue;
        const p = this.tiles[x];
        const up = x === t;
        const { h, y } = p;
        const token = p.lifting = {};
        run(this, 140, (ms) => {
          if (p.busy || p.lifting !== token || p.zone !== 'hand') return;
          const k = ease.inOut(ms / 140);
          p.h = lerp(h, up ? 0.35 : 0, k);
          p.y = lerp(y, this.goal[x].y - (up ? 7 : 0), k);
        });
      }
      Clock.touch(this);
    }

    wash(seed, ms) {
      const rnd = random(seed);
      const { field, hand, handH } = this.area;
      const box = { x: field.x + 6, y: field.y + 6, w: field.w - 12, h: hand.y - field.y + handH * 0.6 - 12 };
      const s = Math.min(this.artSize, Math.sqrt(box.w * box.h * 0.52 / 56));
      const cols = Math.max(4, Math.round(Math.sqrt(28 * box.w / box.h / 1.1)));
      const rows = Math.ceil(28 / cols);
      const b = Array.from({ length: 28 }, (_, i) => ({
        x: box.x + ((i % cols) + 0.5 + (rnd() - 0.5) * 0.5) * box.w / cols,
        y: box.y + (Math.floor(i / cols) + 0.5 + (rnd() - 0.5) * 0.5) * box.h / rows,
        a: rnd() * 360 - 180, vx: 0, vy: 0, va: 0
      }));
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const rx = box.w * 0.27;
      const ry = box.h * 0.27;
      const dt = 1 / 60;
      const frames = Math.ceil(ms / 1000 / dt);
      const film = [];
      const start = rnd() * Math.PI * 2;
      const palm = Math.max(s * 3.4, Math.min(box.w, box.h) * 0.3);
      const part = () => {
        for (let n = 0; n < 3; n++) {
          for (let i = 0; i < 28; i++) {
            for (let j = i + 1; j < 28; j++) {
              const p = b[i];
              const q = b[j];
              if (Math.abs(p.x - q.x) > s * 2.2 || Math.abs(p.y - q.y) > s * 2.2) continue;
              for (const u of [-0.5, 0.5]) for (const v of [-0.5, 0.5]) {
                const ox = Math.cos(rad(p.a)) * u * s;
                const oy = Math.sin(rad(p.a)) * u * s;
                const kx = Math.cos(rad(q.a)) * v * s;
                const ky = Math.sin(rad(q.a)) * v * s;
                const dx = q.x + kx - p.x - ox;
                const dy = q.y + ky - p.y - oy;
                const d = Math.hypot(dx, dy) || 0.01;
                const over = s * 1.06 - d;
                if (over <= 0) continue;
                const f = over * 0.24;
                const nx = dx / d;
                const ny = dy / d;
                p.x -= nx * f;
                p.y -= ny * f;
                q.x += nx * f;
                q.y += ny * f;
                p.a -= (ox * ny - oy * nx) * f / (s * s) * 60;
                q.a += (kx * ny - ky * nx) * f / (s * s) * 60;
              }
            }
          }
          for (const p of b) {
            p.x = clamp(p.x, box.x + s * 0.8, box.x + box.w - s * 0.8);
            p.y = clamp(p.y, box.y + s * 0.8, box.y + box.h - s * 0.8);
          }
        }
      };
      part();
      part();
      for (let n = 0; n <= frames; n++) {
        film.push(b.map((p) => [p.x, p.y, p.a]));
        const t = n / frames;
        const force = ease.inOut(span(t, 0, 0.2)) * (1 - ease.inOut(span(t, 0.72, 0.95)));
        for (const way of [1, -1]) {
          const w = 7.4;
          const ang = start + (way > 0 ? 0 : Math.PI) + n * dt * w;
          const hx = cx + way * box.w * 0.12 + Math.cos(ang) * rx;
          const hy = cy + Math.sin(ang * way) * ry;
          const hvx = -Math.sin(ang) * rx * w;
          const hvy = Math.cos(ang * way) * way * ry * w;
          for (const p of b) {
            const dx = p.x - hx;
            const dy = p.y - hy;
            const near = 1 - Math.hypot(dx, dy) / palm;
            if (near <= 0) continue;
            const k = Math.min(1, near * 1.6) * force * 0.24;
            p.vx += (hvx * 0.8 - p.vx) * k;
            p.vy += (hvy * 0.8 - p.vy) * k;
            p.va += (dx * hvy - dy * hvx) / (palm * palm) * 28 * k;
          }
        }
        for (const p of b) {
          p.vx *= 0.93;
          p.vy *= 0.93;
          p.va *= 0.92;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.a += p.va * dt * 6;
        }
        part();
      }
      return { film, s };
    }

    async deal(g) {
      const { gen } = this;
      const keep = !!this.g && this.tiles.some((p) => p.alpha > 0.5);
      this.g = g;
      this.shown = false;
      this.wrapAt = 0;
      this.rest();
      this.goal = this.goals();
      if (this.onlayout) this.onlayout();
      if (calm()) {
        this.settle();
        await run(this, 220, (t) => this.tiles.forEach((p) => { p.alpha = this.goal[p.t].alpha * t / 220; }));
        return;
      }
      const time = 1150;
      const { film, s } = this.wash(Math.floor(Math.random() * 1e6), time);
      const from = this.tiles.map((p) => ({ ...p }));
      const gather = keep ? 420 : 220;
      this.tiles.forEach((p) => { p.zone = 'wash'; });
      await run(this, gather, (t) => {
        const k = ease.inOut(t / gather);
        this.tiles.forEach((p, i) => {
          const [x, y, a] = film[0][i];
          const f = from[i];
          if (keep) Object.assign(p, { x: lerp(f.x, x, k), y: lerp(f.y, y, k), a: f.a + wrap(a - f.a) * k, s: lerp(f.s, s, k), face: lerp(f.face, 0, ease.inOut(span(t / gather, 0, 0.7))), alpha: lerp(f.alpha, 1, k), h: 0.25 * arc(t / gather) });
          else Object.assign(p, { x, y, a, s, face: 0, alpha: k, h: 0 });
        });
      });
      if (gen !== this.gen) return;
      await run(this, time, (t) => {
        const f = clamp(t / 1000 * 60, 0, film.length - 1);
        const i = Math.floor(f);
        const j = Math.min(i + 1, film.length - 1);
        this.tiles.forEach((p, n) => {
          p.x = lerp(film[i][n][0], film[j][n][0], f - i);
          p.y = lerp(film[i][n][1], film[j][n][1], f - i);
          p.a = lerp(film[i][n][2], film[j][n][2], f - i);
        });
      });
      if (gen !== this.gen) return;
      const slot = new Array(28).fill(-1);
      let n = 0;
      for (let k = 0; k < g.hands[0].length; k++) for (const hand of g.hands) slot[hand[k]] = n++;
      this.tiles.forEach((p) => Object.assign(p, { a: wrap(p.a), z: slot[p.t] < 0 ? 0 : 1 }));
      await this.relax(340, { delay: (t) => (slot[t] < 0 ? n * 20 : slot[t] * 34), lift: 0.4 });
      if (gen === this.gen) this.tiles.forEach((p) => { p.z = 0; });
    }

    reveal() {
      this.shown = true;
      this.live = null;
      return this.relax(300, { delay: (t, q) => (q.zone === 'seat' || (q.zone === 'hand' && !this.open) ? q.k * 38 : 0), lift: 0.3 });
    }

    close() {
      const closed = new Set(this.g.ends);
      const films = this.tiles.filter((p) => p.zone === 'line').map((p) => ({ p, from: p.dim, lit: TILES[p.t].some((n) => closed.has(n)) }));
      films.forEach(({ p, lit }) => { p.tint = lit ? this.colorOf(TILES[p.t].find((n) => closed.has(n))) : null; });
      return run(this, 420, (t) => {
        const k = ease.inOut(t / 420);
        this.shut = k;
        films.forEach(({ p, from, lit }) => {
          p.dim = lerp(from, lit ? 1 : 0.32, k);
          p.glow = lit ? k * 0.85 : 0;
        });
      });
    }

    outward(end) {
      const arm = end ? this.g.right : this.g.left;
      const last = arm[arm.length - 1];
      const t = last ? last.t : this.g.first;
      const p = this.map.at.get(t);
      let dx = end ? 1 : -1;
      let dy = 0;
      if (last && !M.isDouble(t)) {
        const way = TILES[t][1] === last.outer ? 1 : -1;
        dx = Math.round(Math.cos(rad(p.a))) * way;
        dy = Math.round(Math.sin(rad(p.a))) * way;
      } else if (last) {
        const q = this.map.at.get(arm.length > 1 ? arm[arm.length - 2].t : this.g.first);
        const flat = !flatAt(p.a);
        dx = flat ? Math.sign(p.x - q.x) : 0;
        dy = flat ? 0 : Math.sign(p.y - q.y);
      }
      return { x: p.x, y: p.y, dx, dy, half: (M.isDouble(t) ? 0.5 : 1) + 0.16 };
    }

    endAt(end, t = this.picked) {
      const { s, cx, cy, spots } = this.map;
      const twin = t >= 0 && M.isDouble(t);
      const spot = this.g.first < 0 ? { x: 0, y: 0, a: twin ? 90 : 0 } : twin ? { ...spots[end].two, a: spots[end].two.a + 90 } : spots[end].one;
      return { x: cx + spot.x * s, y: cy + spot.y * s, a: spot.a, s };
    }

    locate(x, y) {
      if (!this.g || !this.goal) return {};
      const R = this.area;
      if (y > R.hand.y - 6 && x > R.hand.x - 6) {
        let tile = -1;
        let near = Infinity;
        for (const t of this.g.hands[this.view]) {
          const q = this.goal[t];
          const d = Math.hypot(x - q.x, (y - q.y) / 2.2);
          if (Math.abs(x - q.x) < R.size * 0.72 && Math.abs(y - q.y) < R.size * 1.3 && d < near) {
            near = d;
            tile = t;
          }
        }
        return { tile };
      }
      if (Math.hypot(x - this.pile.x, y - this.pile.y) < 40) return { pile: true };
      if (y < R.field.y) return {};
      if (this.g.first < 0) return { end: 1 };
      const [a, b] = [this.endAt(0), this.endAt(1)];
      return { end: Math.hypot(x - a.x, y - a.y) < Math.hypot(x - b.x, y - b.y) ? 0 : 1 };
    }

    outline(c, q, color, alpha, fill) {
      const flat = flatAt(q.a);
      const w = (flat ? 1.92 : 0.92) * q.s;
      const h = (flat ? 0.92 : 1.92) * q.s;
      Art.round(c, q.x - w / 2, q.y - h / 2, w, h, 0.17 * q.s);
      c.fillStyle = color;
      c.globalAlpha = alpha * fill;
      c.fill();
      c.strokeStyle = color;
      c.globalAlpha = alpha * 0.22;
      c.lineWidth = 0.16 * q.s;
      c.stroke();
      c.globalAlpha = alpha;
      c.lineWidth = Math.max(1.3, 0.05 * q.s);
      c.stroke();
      c.globalAlpha = 1;
    }

    halo(c, p, color, alpha) {
      if (alpha <= 0.01) return;
      const img = Art.tileGlow(color, Math.round(this.artSize * this.dpr));
      const k = p.s * (1 + p.h * 0.06);
      c.save();
      c.globalAlpha = alpha * p.alpha;
      c.translate(p.x, p.y - p.h * p.s * 0.55);
      c.rotate(rad(p.a));
      c.drawImage(img, -Art.TILE.w * k / 2, -Art.TILE.h * k / 2, Art.TILE.w * k, Art.TILE.h * k);
      c.restore();
    }

    drawEnds(c) {
      const picked = this.picked >= 0;
      const can = picked && this.live ? this.live.get(this.picked) || [] : [0, 1];
      for (const end of this.g.first < 0 ? [1] : [0, 1]) {
        if (picked && !can.includes(end)) continue;
        this.outline(c, this.endAt(end), this.colorOf(this.g.ends ? this.g.ends[end] : 0), this.ends * (picked ? 1 : 0.42), picked ? 0.2 : 0.05);
      }
    }

    drawShut(c) {
      const { s, cx, cy } = this.map;
      c.lineCap = 'round';
      for (const end of [0, 1]) {
        const out = this.outward(end);
        const x = cx + (out.x + out.dx * out.half) * s;
        const y = cy + (out.y + out.dy * out.half) * s;
        const nx = -out.dy * s * 0.62 * this.shut;
        const ny = out.dx * s * 0.62 * this.shut;
        c.strokeStyle = this.colorOf(this.g.ends[end]);
        for (const [w, a] of [[0.3, 0.2], [0.1, 1]]) {
          c.globalAlpha = a * this.shut;
          c.lineWidth = Math.max(w * s, 2);
          c.beginPath();
          c.moveTo(x - nx, y - ny);
          c.lineTo(x + nx, y + ny);
          c.stroke();
        }
      }
      c.globalAlpha = 1;
    }

    paint() {
      if (!this.w) return;
      const c = this.canvas.getContext('2d');
      const { w, h, dpr } = this;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.globalAlpha = 1;
      c.imageSmoothingQuality = 'high';
      c.clearRect(0, 0, w, h);
      if (!this.g || !this.goal) return;
      const { seatH, handH } = this.area;
      c.fillStyle = 'rgba(255,255,255,0.028)';
      c.fillRect(0, 0, w, seatH);
      c.fillRect(0, h - handH, w, handH);
      if (this.ends > 0) this.drawEnds(c);
      const stacked = (p) => p.zone === 'stock' || p.zone === 'seat';
      const list = this.tiles.filter((p) => p.alpha > 0.004).sort((a, b) => a.z - b.z || RANK[a.zone] - RANK[b.zone] || (stacked(a) ? a.k - b.k : 0));
      for (const p of list) Art.drawTile(c, TILES[p.t], { dpr, art: this.artSize, hue: this.hue, x: p.x, y: p.y, px: p.s, a: p.a, h: p.h, face: p.face, alpha: p.alpha * p.dim, glow: p.glow, glowColor: p.tint });
      for (const u of this.pulses) for (const t of u.list) if (!this.tiles[t].busy) this.halo(c, this.tiles[t], u.color, u.a);
      if (this.live && this.picked < 0 && !this.hint) for (const t of this.live.keys()) if (!this.tiles[t].busy && this.tiles[t].zone === 'hand') this.halo(c, this.tiles[t], '#22d3ee', 0.5 * this.ends);
      if (this.picked >= 0 && !this.tiles[this.picked].busy) this.halo(c, this.tiles[this.picked], '#f8fafc', 0.95);
      if (this.hint) {
        this.halo(c, this.tiles[this.hint.t], '#6ef3c5', 1);
        this.outline(c, this.endAt(this.hint.end, this.hint.t), '#6ef3c5', 1, 0.2);
      }
      if (this.shut > 0) this.drawShut(c);
    }

    check(g) {
      const wrong = [];
      if (this.g !== g) wrong.push('another round is on the table');
      if (Clock.busy(this)) return wrong;
      this.goals().forEach((q, t) => {
        const p = this.tiles[t];
        const off = Math.hypot(p.x - q.x, p.y - q.y - (t === this.picked ? 7 : 0) * (p.h > 0.3 ? -1 : 0));
        if (off > 0.6 || Math.abs(p.s - q.s) > 0.01 || Math.abs(wrap(p.a - q.a)) > 0.1 || Math.abs(p.face - q.face) > 0.01 || Math.abs(p.alpha - q.alpha) > 0.01 || p.busy || p.zone !== q.zone) {
          wrong.push(`${TILES[t]} in ${q.zone}: off ${off.toFixed(1)}, size ${p.s} not ${q.s}, face ${p.face} not ${q.face}, alpha ${p.alpha}${p.busy ? ', busy' : ''}`);
        }
      });
      return wrong;
    }
  }

  window.DominoesView = { Table };
})();
