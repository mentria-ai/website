(() => {
  'use strict';
  const { clamp, lerp, span, arc, ease, random, calm, Clock, run, wait } = window.TablesFx;
  const Art = window.TablesArt;
  const Dice = window.TablesDice;
  const B = window.BackgammonBoard;
  const { TONE, TAU } = Art;
  const DISC = 0.95;
  const DIE = 1.12;
  const FIELD = 6.14;
  const FONT = '"JetBrains Mono", monospace';
  const INK = [{ line: '#625899', fill: 'rgba(167,139,250,0.085)' }, { line: '#2c8395', fill: 'rgba(34,211,238,0.095)' }];

  function shape(w, h, ends, mirror) {
    const g = { ends, mirror, edge: ends ? 0.16 : 0.3, lip: 0.5, strip: ends ? 1.04 : 0, bar: ends ? 1 : 1.08, tray: ends ? 0 : 1.24 };
    g.w = g.edge * 2 + FIELD * 2 + g.bar + g.tray;
    const base = 2 * (g.lip + g.strip);
    g.reach = 4.8;
    g.gap = 2.35;
    g.u = Math.min(w / g.w, h / (base + g.reach * 2 + g.gap));
    let spare = h / g.u - (base + g.reach * 2 + g.gap);
    const first = clamp(spare, 0, 1.3);
    spare -= first;
    const more = clamp(spare / 2, 0, 0.95);
    g.reach += more;
    g.gap += first + clamp(spare - more * 2, 0, 1.2);
    g.h = base + g.reach * 2 + g.gap;
    g.top = g.strip + g.lip;
    g.bottom = g.h - g.top;
    g.mid = g.h / 2;
    const left = g.edge + (mirror ? g.tray : 0);
    g.fields = [left, left + FIELD + g.bar];
    g.barX = left + FIELD + g.bar / 2;
    g.trayX = mirror ? g.edge + (g.tray - 0.14) / 2 : g.w - g.edge - (g.tray - 0.14) / 2;
    g.fit = Math.max(4, Math.floor((g.reach + 0.12) / DISC));
    return g;
  }

  function geometry(w, h, mirror) {
    const a = shape(w, h, true, mirror);
    const b = shape(w, h, false, mirror);
    return a.u >= b.u ? a : b;
  }

  function column(g, point) {
    const top = point > 12;
    let c = top ? point - 13 : 12 - point;
    if (g.mirror) c = 11 - c;
    return { top, x: (c < 6 ? g.fields[0] : g.fields[1]) + 0.07 + (c % 6) + 0.5 };
  }

  function spot(g, seat, r, slot, n) {
    if (r === B.BAR) {
      const step = Math.min(DISC, (g.reach + 0.2) / Math.max(1, n));
      return { x: g.barX, y: g.mid + (seat ? 1 : -1) * (0.95 + slot * step), e: 0 };
    }
    if (r < 1) {
      if (g.ends) return { x: (g.mirror ? g.edge + 0.34 : g.w - g.edge - 0.34) + (g.mirror ? 1 : -1) * slot * 0.372, y: seat ? g.strip / 2 + 0.04 : g.h - g.strip / 2 - 0.04, e: 1 };
      const pitch = Math.min(0.325, g.reach / 15);
      return { x: g.trayX, y: seat ? g.top + 0.2 + slot * pitch : g.bottom - 0.2 - slot * pitch, e: 1 };
    }
    const { top, x } = column(g, B.abs(seat, r));
    const d = 0.03 + DISC / 2 + slot * (n > g.fit ? (g.fit - 1) * DISC / (n - 1) : DISC);
    return { x, y: top ? g.top + d : g.bottom - d, e: 0 };
  }

  function wedge(c, g, point) {
    const { top, x } = column(g, point);
    const y = top ? g.top : g.bottom;
    c.beginPath();
    c.moveTo(x - 0.45, y);
    c.lineTo(x + 0.45, y);
    c.lineTo(x, y + (top ? 1 : -1) * (g.reach - 0.12));
    c.closePath();
  }

  function paintBoard(c, g, labels) {
    const box = (x, y, w, h, r, fill, line) => {
      Art.round(c, x, y, w, h, r);
      c.fillStyle = fill;
      c.fill();
      if (!line) return;
      c.strokeStyle = line;
      c.stroke();
    };
    c.lineWidth = Math.max(0.03, 1 / g.u);
    box(0.02, 0.02, g.w - 0.04, g.h - 0.04, 0.26, '#0c1114', 'rgba(255,255,255,0.15)');
    if (g.ends) for (const y of [0.1, g.h - g.strip + 0.02]) box(g.edge, y, g.w - g.edge * 2, g.strip - 0.12, 0.14, '#07090b');
    else for (const y of [g.top - 0.02, g.bottom - g.reach - 0.08]) box(g.trayX - 0.55, y, 1.1, g.reach + 0.12, 0.12, '#07090b', 'rgba(255,255,255,0.07)');
    for (const x of g.fields) box(x, g.top - 0.06, FIELD, g.bottom - g.top + 0.12, 0.1, '#070a0c', 'rgba(103,232,249,0.17)');
    c.lineJoin = 'round';
    for (let p = 1; p <= 24; p++) {
      const ink = INK[p % 2];
      wedge(c, g, p);
      c.fillStyle = ink.fill;
      c.fill();
      c.strokeStyle = ink.line;
      c.globalAlpha = 0.16;
      c.lineWidth = 0.13;
      c.stroke();
      c.globalAlpha = 0.95;
      c.lineWidth = Math.max(0.036, 1.1 / g.u);
      c.stroke();
      if (labels) {
        const { top, x } = column(g, p);
        const size = Math.max(0.29, 8.2 / g.u);
        c.fillStyle = '#8a98a8';
        c.globalAlpha = 0.85;
        c.font = `500 ${size}px ${FONT}`;
        c.textAlign = 'center';
        c.textBaseline = 'alphabetic';
        c.fillText(p, x, (top ? g.top - g.lip / 2 - 0.01 : g.bottom + g.lip / 2 + 0.03) + size * 0.36);
      }
      c.globalAlpha = 1;
    }
  }

  const CELLS = [0, 1].map((seat) => {
    const rnd = random(17 + seat);
    const size = 0.119;
    const out = [];
    for (let j = -4; j < 4; j++) {
      for (let i = -4; i < 4; i++) {
        const cx = (i + 0.5) * size;
        const cy = (j + 0.5) * size;
        if (Math.hypot(cx, cy) < 0.47) out.push({ cx, cy, size, a: rnd(), b: rnd(), k: rnd(), bend: (rnd() - 0.5) * 0.6 });
      }
    }
    return out;
  });

  function burst(c, f, u, key) {
    const img = Art.checker(f.seat, key);
    const half = img.width / 2;
    const { t, dur: T } = f;
    const out = ease.out(span(t, 0, T * 0.36));
    for (const p of CELLS[f.seat]) {
      const late = p.a * 0.11;
      const go = ease.inOut(span(t, T * (0.24 + late), T * (0.72 + late)));
      const sx = f.x + p.cx + (f.ux * lerp(0.16, 0.74, p.b) + p.cx * 1.15 + (p.a - 0.5) * 0.36) * out;
      const sy = f.y + p.cy + (f.uy * lerp(0.16, 0.74, p.b) + p.cy * 1.15 + (p.k - 0.5) * 0.36) * out;
      const dx = f.tx + p.cx - sx;
      const dy = f.ty + p.cy - sy;
      const len = Math.hypot(dx, dy) || 1;
      const swing = Math.sin(Math.PI * go) * p.bend;
      const solid = ease.out(span(t, 0, T * 0.12)) * (1 - ease.inOut(span(t, T * 0.8, T * 0.94)));
      const w = p.size * u * lerp(1, lerp(0.84, 1.08, p.k), Math.min(1, solid * 1.2) * (1 - span(go, 0.8, 1)));
      const x = (sx + dx * go - dy / len * swing) * u;
      const y = (sy + dy * go + dx / len * swing) * u;
      if (solid < 1) {
        c.globalAlpha = 1 - solid;
        c.drawImage(img, half + (p.cx - p.size / 2) * key, half + (p.cy - p.size / 2) * key, p.size * key, p.size * key, x - w / 2, y - w / 2, w, w);
      }
      if (solid > 0) {
        c.globalAlpha = solid * lerp(0.7, 1, p.k);
        c.fillStyle = TONE[f.seat].light;
        c.fillRect(x - w * 0.46, y - w * 0.46, w * 0.92, w * 0.92);
      }
    }
    const whole = ease.inOut(span(t, T * 0.86, T));
    if (whole > 0) {
      const w = Art.BOX * u;
      c.globalAlpha = whole;
      c.drawImage(img, f.tx * u - w / 2, f.ty * u - w / 2, w, w);
    }
    c.globalAlpha = 1;
  }

  class Board {
    constructor(host, { labels = true, mirror = false, toss = null } = {}) {
      this.host = host;
      this.labels = labels;
      this.mirror = mirror;
      this.toss = toss || Dice.toss;
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'tb-paint';
      this.canvas.setAttribute('aria-hidden', 'true');
      host.append(this.canvas);
      this.dice = [];
      this.bursts = [];
      this.marks = { can: [], to: [], picked: 0, hint: null, seat: 0 };
      this.markAlpha = 1;
      this.dim = [1, 1];
      this.cube = null;
      this.films = [];
      this.set(B.START);
      this.layout();
    }

    layout() {
      const w = this.host.clientWidth;
      const h = this.host.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      Object.assign(this, { w, h, dpr, g: geometry(w, h, this.mirror) });
      this.ox = (w - this.g.w * this.g.u) / 2;
      this.oy = (h - this.g.h * this.g.u) / 2;
      const cw = Math.round(w * dpr);
      const ch = Math.round(h * dpr);
      if (this.canvas.width !== cw || this.canvas.height !== ch) {
        this.canvas.width = cw;
        this.canvas.height = ch;
        this.canvas.style.width = `${w}px`;
        this.canvas.style.height = `${h}px`;
      }
      this.room = { x: FIELD / 2 / DIE - 0.02, z: Math.min(1.85, (this.g.gap / 2 - 0.7) / DIE / Dice.SIN + 0.6) };
      this.films = [];
      this.under = null;
      this.settle();
      if (this.onlayout) this.onlayout();
      Clock.touch(this);
    }

    backdrop() {
      if (this.under) return this.under;
      const el = document.createElement('canvas');
      el.width = this.canvas.width;
      el.height = this.canvas.height;
      const c = el.getContext('2d');
      const k = this.g.u * this.dpr;
      c.setTransform(k, 0, 0, k, this.ox * this.dpr, this.oy * this.dpr);
      paintBoard(c, this.g, this.labels);
      this.under = el;
      return el;
    }

    refresh() {
      this.under = null;
      Clock.touch(this);
    }

    set(at) {
      this.at = at.slice();
      this.stacks = [new Map(), new Map()];
      this.pieces = [];
      for (const seat of [0, 1]) {
        for (let r = 0; r <= B.BAR; r++) {
          const list = Array.from({ length: Math.max(0, B.count(at, seat, r)) }, () => ({ seat, x: 0, y: 0, h: 0, e: 0, alpha: 1, z: 0 }));
          this.pieces.push(...list);
          this.stacks[seat].set(r, list);
        }
      }
      this.bursts = [];
      this.settle();
      Clock.touch(this);
    }

    homeOf(seat, r, slot, n) { return spot(this.g, seat, r, slot, n); }

    settle() {
      if (!this.g) return;
      for (const seat of [0, 1]) {
        for (const [r, list] of this.stacks[seat]) {
          list.forEach((p, i) => { if (!p.busy) Object.assign(p, this.homeOf(seat, r, i, list.length), { h: 0 }); });
        }
      }
    }

    respace(seat, r, skip) {
      const list = this.stacks[seat].get(r);
      const moves = list.map((p) => ({ p, a: { x: p.x, y: p.y } })).filter(({ p, a }) => {
        const b = this.slotOf(p, seat, r);
        return p !== skip && !p.busy && Math.hypot(a.x - b.x, a.y - b.y) > 0.001;
      });
      if (!moves.length) return;
      run(this, 180, (t) => {
        const k = ease.inOut(t / 180);
        for (const { p, a } of moves) {
          if (p.busy || !list.includes(p)) continue;
          const b = this.slotOf(p, seat, r);
          Object.assign(p, { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });
        }
      }, () => this.rest(seat, r));
    }

    rest(seat, r) {
      const list = this.stacks[seat].get(r);
      list.forEach((p, i) => { if (!p.busy && !p.z) Object.assign(p, this.homeOf(seat, r, i, list.length)); });
    }

    top(seat, r) {
      const list = this.stacks[seat].get(r);
      return list && list[list.length - 1];
    }

    fly(p, goal, { hit = null, slow = 1 } = {}) {
      const a = { x: p.x, y: p.y, h: p.h, e: p.e };
      let to = goal();
      const dist = Math.hypot(to.x - a.x, to.y - a.y);
      const ux = (to.x - a.x) / (dist || 1);
      const uy = (to.y - a.y) / (dist || 1);
      let strike = hit;
      const land = () => {
        if (strike) strike(ux, uy);
        strike = null;
      };
      const flight = p.flight = {};
      const finish = () => {
        land();
        if (p.flight === flight) Object.assign(p, goal(), { h: 0, alpha: 1, busy: false, z: 0 });
      };
      p.busy = true;
      p.z = 5;
      if (calm()) {
        return run(this, 220, (t) => {
          if (p.flight !== flight) return;
          const into = t > 110;
          Object.assign(p, into ? goal() : a, { h: 0, alpha: into ? span(t, 110, 220) : 1 - span(t, 0, 110) });
          if (into) land();
        }, finish);
      }
      const dur = clamp(230 + dist * 20, 240, 430) * slow;
      const high = clamp(0.24 + dist * 0.035, 0.26, 0.5);
      return run(this, dur, (t) => {
        if (p.flight !== flight) return;
        const q = t / dur;
        const k = ease.glide(q);
        to = goal();
        p.x = lerp(a.x, to.x, k);
        p.y = lerp(a.y, to.y, k);
        p.e = lerp(a.e, to.e, ease.inOut(span(q, 0.35, 0.95)));
        p.h = lerp(a.h, 0, k) + high * Math.sin(Math.PI * Math.pow(q, 0.92));
        if (Math.hypot(to.x - p.x, to.y - p.y) < 0.62) land();
      }, finish);
    }

    slotOf(p, seat, r) {
      const list = this.stacks[seat].get(r);
      return this.homeOf(seat, r, Math.max(0, list.indexOf(p)), Math.max(1, list.length));
    }

    move(seat, step, { from = null, slow = 1 } = {}) {
      const p = this.stacks[seat].get(step.from).pop();
      if (from) Object.assign(p, from);
      this.stacks[seat].get(step.to).push(p);
      const foe = 1 - seat;
      let hit = null;
      if (step.hit) {
        const struck = this.stacks[foe].get(25 - step.to).pop();
        this.stacks[foe].get(B.BAR).push(struck);
        struck.busy = true;
        struck.flight = null;
        hit = (ux, uy) => this.shatter(struck, ux, uy);
      }
      B.apply(this.at, seat, step.from, step.to);
      p.busy = true;
      this.respace(seat, step.from, p);
      this.respace(seat, step.to, p);
      return this.fly(p, () => this.slotOf(p, seat, step.to), { hit, slow });
    }

    shatter(p, ux, uy) {
      const flight = p.flight = {};
      const goal = () => this.slotOf(p, p.seat, B.BAR);
      const finish = () => { if (p.flight === flight) Object.assign(p, goal(), { hidden: false, busy: false, h: 0, alpha: 1, z: 0 }); };
      this.respace(p.seat, B.BAR, p);
      if (calm()) {
        const a = { x: p.x, y: p.y };
        run(this, 220, (t) => {
          if (p.flight !== flight) return;
          const into = t > 110;
          Object.assign(p, into ? goal() : a, { h: 0, alpha: into ? span(t, 110, 220) : 1 - span(t, 0, 110) });
        }, finish);
        return;
      }
      const f = { x: p.x, y: p.y, ux, uy, dur: 980, t: 0, seat: p.seat };
      const aim = () => {
        const to = goal();
        f.tx = to.x;
        f.ty = to.y;
      };
      aim();
      p.hidden = true;
      this.bursts.push(f);
      run(this, f.dur, (t) => {
        f.t = t;
        aim();
      }, () => {
        this.bursts = this.bursts.filter((b) => b !== f);
        finish();
      });
    }

    async morph(at) {
      const moved = [];
      for (const seat of [0, 1]) {
        const want = (r) => Math.max(0, B.count(at, seat, r));
        const spare = [];
        for (const [r, list] of this.stacks[seat]) while (list.length > want(r)) spare.push(list.pop());
        for (const [r, list] of this.stacks[seat]) {
          while (list.length < want(r)) {
            const p = spare.pop();
            list.push(p);
            moved.push(p);
          }
        }
      }
      this.at = at.slice();
      this.bursts = [];
      const films = [];
      for (const seat of [0, 1]) for (const [r, list] of this.stacks[seat]) list.forEach((p) => films.push({ p, a: { x: p.x, y: p.y, e: p.e, h: p.h }, goal: () => this.slotOf(p, seat, r) }));
      for (const p of this.pieces) Object.assign(p, { flight: null, busy: true, hidden: false, z: moved.includes(p) ? 5 : 0 });
      const fades = calm();
      await run(this, fades ? 200 : 280, (t) => {
        const q = t / (fades ? 200 : 280);
        const k = fades ? 1 : ease.inOut(q);
        for (const { p, a, goal } of films) {
          const b = goal();
          Object.assign(p, { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), e: lerp(a.e, b.e, k), h: fades ? 0 : lerp(a.h, 0, k) + (p.z ? 0.2 * arc(q) : 0) });
          p.alpha = fades && p.z ? q : lerp(p.alpha, 1, k);
        }
      }, () => films.forEach(({ p, goal }) => Object.assign(p, goal(), { h: 0, alpha: 1, z: 0, busy: false })));
    }

    async ready() {
      if (this.films.length > 1 || this.asking || calm() || !this.room) return;
      const { room } = this;
      this.asking = true;
      const film = await this.toss(room);
      this.asking = false;
      if (!film || room !== this.room) return;
      this.films.push(film);
      this.ready();
    }

    diceView(seat) {
      const { g } = this;
      const right = (seat === 0) !== g.mirror;
      return { px: DIE * g.u, ox: this.ox + ((right ? g.fields[1] : g.fields[0]) + FIELD / 2) * g.u, oy: this.oy + g.mid * g.u, right };
    }

    place(seat, values, alpha = 1) {
      const list = values[0] === values[1] ? [0, 0, 1, 1] : [0, 1];
      const wide = list.length > 2 ? 1.36 : 1.5;
      this.diceSeat = seat;
      this.dice = list.map((k, i) => ({ value: values[k], lit: 1, alpha, s: { x: (i - (list.length - 1) / 2) * wide, y: 0.5, z: 0, q: Dice.pose(values[k], [0.12, -0.16, 0.1, -0.08][i]) } }));
    }

    async roll(seat, values) {
      const { gen } = this;
      this.dice = [];
      this.diceSeat = seat;
      const film = calm() ? null : this.films.pop() || await this.toss(this.room);
      if (gen !== this.gen) return;
      this.ready();
      if (!film) {
        this.place(seat, values, 0);
        const list = this.dice;
        await run(this, 200, (t) => { list.forEach((d) => { d.alpha = t / 200; }); });
        return;
      }
      const { right } = this.diceView(seat);
      const face = (s) => (right ? s : { x: -s.x, y: s.y, z: s.z, q: [s.q[0], -s.q[1], -s.q[2], s.q[3]] });
      const ends = film.ends.map(face);
      const turns = ends.map((e, i) => Dice.relabel(e.q, values[i], Math.floor(Math.random() * 4)));
      const list = values.map((value) => ({ value, lit: 1, alpha: 1, s: null }));
      this.dice = list;
      const show = (t) => list.forEach((d, i) => {
        d.s = face(Dice.frameOf(film.films[i], t));
        d.s.q = Dice.mul(d.s.q, turns[i]);
      });
      const pace = 1.12;
      await run(this, film.ms / pace, (t) => show(t * pace));
      list.forEach((d, i) => { d.s = { x: ends[i].x, y: 0.5, z: ends[i].z, q: Dice.mul(ends[i].q, turns[i]) }; });
      if (values[0] === values[1] && gen === this.gen) await this.split(values[0]);
    }

    async split(value) {
      const { gen } = this;
      await wait(110, this);
      if (gen !== this.gen) return;
      const list = this.dice.slice().sort((a, b) => a.s.x - b.s.x).flatMap((d) => [0, 1].map(() => ({ value, lit: 1, alpha: 1, s: { ...d.s }, from: d.s })));
      const yaw = [-0.09, 0.05, -0.04, 0.08];
      list.forEach((d, i) => { d.goal = { x: (i - 1.5) * 1.37, z: 0, q: Dice.mul(Dice.about([0, 1, 0], Dice.yawOf(d.from.q) - yaw[i]), d.from.q) }; });
      this.dice = list;
      await run(this, 420, (t) => {
        const k = ease.inOut(t / 420);
        list.forEach((d) => { d.s = { x: lerp(d.from.x, d.goal.x, k), y: 0.5, z: lerp(d.from.z, d.goal.z, k), q: Dice.slerp(d.from.q, d.goal.q, k) }; });
      });
    }

    light(left, still) {
      const pool = left.slice();
      const goal = this.dice.map((d) => {
        const i = pool.indexOf(d.value);
        if (i < 0) return 0;
        pool.splice(i, 1);
        return 1;
      }).reverse();
      const list = this.dice.slice().reverse();
      const from = list.map((d) => d.lit);
      if (still) list.forEach((d, i) => { d.lit = goal[i]; });
      else run(this, 200, (t) => list.forEach((d, i) => { d.lit = lerp(from[i], goal[i], ease.inOut(t / 200)); }));
      Clock.touch(this);
    }

    async clearDice() {
      const list = this.dice;
      if (!list.length) return;
      await run(this, 180, (t) => { list.forEach((d) => { d.alpha = 1 - t / 180; }); });
      if (this.dice === list) this.dice = [];
    }

    fade(seat, to, ms = 420) {
      const from = this.dim[seat];
      return run(this, ms, (t) => { this.dim[seat] = lerp(from, to, ease.inOut(t / ms)); });
    }

    mark(next, still) {
      this.marks = { can: [], to: [], picked: 0, hint: null, seat: 0, ...next };
      const token = this.marking = {};
      if (still || calm()) {
        this.markAlpha = 1;
        Clock.touch(this);
        return;
      }
      this.markAlpha = 0;
      run(this, 150, (t) => { if (this.marking === token) this.markAlpha = t / 150; });
    }

    lift(p, on) {
      if (!p || p.busy) return;
      const from = p.h;
      const to = on ? 0.2 : 0;
      p.z = on ? 4 : 0;
      run(this, 130, (t) => { if (!p.busy) p.h = lerp(from, to, ease.inOut(t / 130)); });
    }

    unit(px, py) { return { x: (px - this.ox) / this.g.u, y: (py - this.oy) / this.g.u }; }

    find(px, py, seat, list) {
      const { g } = this;
      const { x, y } = this.unit(px, py);
      const reach = clamp(34 / g.u, 0.5, 1.15);
      let pick = null;
      let gap = Infinity;
      for (const r of list) {
        const a = this.area(seat, r);
        const u = g.u;
        const box = { l: (a.x - this.ox) / u, r: (a.x + a.w - this.ox) / u, t: (a.y - this.oy) / u, b: (a.y + a.h - this.oy) / u };
        const slack = r > 0 && r < B.BAR ? 0.05 : 0.3;
        if (y < box.t - slack || y > box.b + (r > 0 ? 0.6 : 0.3)) continue;
        const inside = x >= box.l && x <= box.r;
        const off = Math.abs(x - (box.l + box.r) / 2) + (inside ? 0 : 10);
        if (!inside && Math.min(Math.abs(x - box.l), Math.abs(x - box.r)) > reach - 0.5) continue;
        if (off < gap) {
          gap = off;
          pick = { r, near: !inside };
        }
      }
      return pick;
    }

    area(seat, r) {
      const { g, ox, oy } = this;
      const { u } = g;
      if (r === B.BAR) return { x: ox + (g.barX - g.bar / 2) * u, y: oy + (seat ? g.mid : g.top) * u, w: g.bar * u, h: (g.mid - g.top) * u };
      if (r === 0) {
        if (g.ends) return { x: ox + g.edge * u, y: oy + (seat ? 0.1 : g.h - g.strip) * u, w: (g.w - g.edge * 2) * u, h: (g.strip - 0.1) * u };
        return { x: ox + (g.trayX - 0.6) * u, y: oy + (seat ? g.top - 0.1 : g.bottom - g.reach - 0.1) * u, w: 1.2 * u, h: (g.reach + 0.2) * u };
      }
      const { top, x } = column(g, B.abs(seat, r));
      return { x: ox + (x - 0.5) * u, y: oy + (top ? g.top : g.mid + 0.05) * u, w: u, h: (g.mid - g.top - 0.05) * u };
    }

    cubeAt() {
      const { g, cube } = this;
      return { x: g.barX, y: cube.owner < 0 ? g.mid : cube.owner ? g.top + 0.62 : g.bottom - 0.62 };
    }
    onCube(px, py) {
      if (!this.cube) return false;
      const p = this.unit(px, py);
      const c = this.cubeAt();
      return Math.abs(p.x - c.x) < 0.5 && Math.abs(p.y - c.y) < 0.5;
    }

    grab(seat, r) {
      const list = this.stacks[seat].get(r);
      const a = this.homeOf(seat, r, 0, list.length);
      const b = this.homeOf(seat, r, Math.max(0, list.length - 1), list.length);
      const { u } = this.g;
      return { x: this.ox + (a.x - 0.5) * u, y: this.oy + (Math.min(a.y, b.y) - 0.5) * u, w: u, h: (Math.abs(a.y - b.y) + 1) * u };
    }

    ghost() {
      const el = this.veil || (this.veil = document.createElement('canvas'));
      if (el.width !== this.canvas.width || el.height !== this.canvas.height) {
        el.width = this.canvas.width;
        el.height = this.canvas.height;
      }
      const d = el.getContext('2d');
      d.setTransform(1, 0, 0, 1, 0, 0);
      d.globalAlpha = 1;
      d.clearRect(0, 0, el.width, el.height);
      d.setTransform(this.dpr, 0, 0, this.dpr, this.ox * this.dpr, this.oy * this.dpr);
      return d;
    }

    drawPiece(c, p) {
      const { g } = this;
      const { u } = g;
      const key = Math.round(u * this.dpr);
      if (p.alpha <= 0.004 || p.hidden) return;
      const x = p.x * u;
      const y = p.y * u;
      if (p.h > 0.01) {
        const shade = Art.cached(`shade${key}`, key * 1.5, key * 1.5, (s, el) => {
          const r = el.width / 2;
          const grd = s.createRadialGradient(r, r, r * 0.3, r, r, r);
          grd.addColorStop(0, 'rgba(0,0,0,0.75)');
          grd.addColorStop(0.55, 'rgba(0,0,0,0.42)');
          grd.addColorStop(1, 'rgba(0,0,0,0)');
          s.fillStyle = grd;
          s.fillRect(0, 0, el.width, el.height);
        });
        const w = (1.26 + p.h * 0.5) * u;
        c.globalAlpha = p.alpha * (1 - p.h * 0.7) * (1 - p.e * 0.7);
        c.drawImage(shade, x + p.h * 0.16 * u - w / 2, y + p.h * 0.4 * u - w / 2, w, w);
      }
      const up = -p.h * 0.5 * u;
      const grow = 1 + p.h * 0.13;
      const flat = 1 - ease.inOut(span(p.e, 0.55, 1));
      if (flat > 0) {
        const w = Art.BOX * u * grow;
        const thin = w * lerp(1, 0.3, ease.inOut(span(p.e, 0, 0.9)));
        const ww = g.ends ? thin : w;
        const hh = g.ends ? w : thin;
        c.globalAlpha = p.alpha * flat;
        c.drawImage(Art.checker(p.seat, key), x - ww / 2, y + up - hh / 2, ww, hh);
      }
      if (flat < 1) {
        const img = Art.rim(p.seat, key, !g.ends);
        const w = img.width / this.dpr * grow;
        const h = img.height / this.dpr * grow;
        c.globalAlpha = p.alpha * (1 - flat);
        c.drawImage(img, x - w / 2, y + up - h / 2, w, h);
      }
      c.globalAlpha = 1;
    }

    ring(c, x, y, r, color, alpha, width) {
      const { u } = this.g;
      c.strokeStyle = color;
      for (const [w, a] of [[width * 3.6 * u, 0.2], [Math.max(width * u, 1.4), 1]]) {
        c.globalAlpha = alpha * a;
        c.lineWidth = w;
        c.beginPath();
        c.arc(x * u, y * u, r * u, 0, TAU);
        c.stroke();
      }
      c.globalAlpha = 1;
    }

    drawMarks(c) {
      const { g, marks: m, markAlpha: a } = this;
      const { u } = g;
      for (const t of m.to) {
        const color = TONE[t.hit ? 1 - m.seat : m.seat].glow;
        c.save();
        if (t.r > 0) {
          c.scale(u, u);
          wedge(c, g, B.abs(m.seat, t.r));
        } else {
          const box = this.area(m.seat, 0);
          Art.round(c, box.x - this.ox, box.y - this.oy, box.w, box.h, 0.14 * u);
          c.scale(u, u);
        }
        c.fillStyle = color;
        c.strokeStyle = color;
        c.lineJoin = 'round';
        c.globalAlpha = a * (t.hit ? 0.2 : 0.17);
        c.fill();
        c.globalAlpha = a * 0.25;
        c.lineWidth = 0.15;
        c.stroke();
        c.globalAlpha = a * 0.95;
        c.lineWidth = Math.max(0.045, 1.4 / u);
        c.stroke();
        c.restore();
      }
    }

    nextSlot(seat, r, hit) {
      const n = this.stacks[seat].get(r).length;
      return this.homeOf(seat, r, hit ? 0 : n, n + 1);
    }

    drawGhosts(c) {
      const { marks: m, markAlpha: a } = this;
      const { u } = this.g;
      for (const t of m.to) {
        if (t.r < 1) continue;
        const s = this.nextSlot(m.seat, t.r, t.hit);
        if (t.hit) {
          this.ring(c, s.x, s.y, 0.49, '#f8fafc', a, 0.05);
          continue;
        }
        c.globalAlpha = a * 0.22;
        c.fillStyle = TONE[m.seat].glow;
        c.beginPath();
        c.arc(s.x * u, s.y * u, 0.42 * u, 0, TAU);
        c.fill();
        this.ring(c, s.x, s.y, 0.42, TONE[m.seat].core, a * 0.95, 0.036);
      }
      if (!m.picked) for (const r of m.can) {
        const p = this.top(m.seat, r);
        if (p && !p.busy) this.ring(c, p.x, p.y, 0.475, '#f8fafc', a * 0.85, 0.04);
      }
      if (!m.hint) return;
      for (const h of m.hint) {
        const p = this.top(m.seat, h.from);
        if (p) this.ring(c, p.x, p.y, 0.5, '#6ef3c5', a, 0.06);
        if (h.to < 1) continue;
        const s = this.nextSlot(m.seat, h.to, h.hit);
        this.ring(c, s.x, s.y, 0.45, '#6ef3c5', a, 0.06);
      }
    }

    text(c, value, x, y, size, color) {
      c.fillStyle = color;
      c.font = `600 ${size}px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      c.fillText(value, x, y + size * 0.36);
    }

    drawCounts(c, seat) {
      const { u, fit } = this.g;
      for (const [r, list] of this.stacks[seat]) {
        if (r < 1 || list.length <= (r === B.BAR ? 4 : fit) || list.some((p) => p.busy)) continue;
        const p = list[list.length - 1];
        if (p.z) continue;
        c.fillStyle = TONE[seat].fill;
        c.beginPath();
        c.arc(p.x * u, p.y * u, 0.33 * u, 0, TAU);
        c.fill();
        this.text(c, list.length, p.x * u, p.y * u, 0.44 * u, TONE[seat].core);
      }
    }

    drawDice(c) {
      if (!this.dice.length) return;
      const v = this.diceView(this.diceSeat);
      const view = { px: v.px, ox: v.ox - this.ox, oy: v.oy - this.oy };
      this.dice.filter((d) => d.s).sort((a, b) => a.s.z - b.s.z).forEach((d) => Dice.draw(c, this.diceSeat, d.s, { ...view, alpha: d.alpha, lit: d.lit }));
    }

    drawCube(c) {
      const { g } = this;
      const { u } = g;
      const { value, owner } = this.cube;
      const at = this.cubeAt();
      const x = at.x * u;
      const y = at.y * u;
      Art.round(c, x - 0.41 * u, y - 0.41 * u, 0.82 * u, 0.82 * u, 0.16 * u);
      c.fillStyle = '#14181b';
      c.fill();
      c.strokeStyle = owner < 0 ? '#dbe6ea' : TONE[owner].core;
      c.lineWidth = Math.max(0.045 * u, 1.3);
      c.stroke();
      this.text(c, value, x, y, 0.42 * u, '#f8fafc');
    }

    paint() {
      const { g } = this;
      if (!g) return;
      const c = this.canvas.getContext('2d');
      const { u } = g;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.clearRect(0, 0, this.canvas.width, this.canvas.height);
      c.drawImage(this.backdrop(), 0, 0);
      c.setTransform(this.dpr, 0, 0, this.dpr, this.ox * this.dpr, this.oy * this.dpr);
      this.drawMarks(c);
      const raised = [];
      for (const seat of [0, 1]) {
        const faint = this.dim[seat] < 1;
        const d = faint ? this.ghost() : c;
        for (const list of this.stacks[seat].values()) for (const p of list) if (p.z && !faint) raised.push(p); else this.drawPiece(d, p);
        this.drawCounts(d, seat);
        if (!faint) continue;
        c.save();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalAlpha = lerp(0.26, 1, this.dim[seat]);
        c.drawImage(d.canvas, 0, 0);
        c.restore();
      }
      this.drawGhosts(c);
      if (this.cube) this.drawCube(c);
      const flying = this.dice.some((d) => d.s && d.s.y > 0.56);
      if (!flying) this.drawDice(c);
      const m = this.marks;
      raised.sort((a, b) => a.z - b.z).forEach((p) => {
        this.drawPiece(c, p);
        if (m.picked && p === this.top(m.seat, m.picked) && !p.busy) this.ring(c, p.x, p.y - p.h * 0.5, 0.49, '#f8fafc', 1, 0.045);
      });
      for (const f of this.bursts) burst(c, f, u, Math.round(u * this.dpr));
      if (flying) this.drawDice(c);
    }

    check(at) {
      const wrong = [];
      if (this.at.join() !== at.join()) wrong.push(`board ${this.at.join()}, game ${at.join()}`);
      let n = 0;
      for (const seat of [0, 1]) {
        for (const [r, list] of this.stacks[seat]) {
          n += list.length;
          if (list.length !== Math.max(0, B.count(at, seat, r))) wrong.push(`${list.length} of seat ${seat} on ${r}`);
          if (Clock.busy(this)) continue;
          list.forEach((p, i) => {
            const s = this.homeOf(seat, r, i, list.length);
            const off = Math.hypot(p.x - s.x, p.y - s.y) + Math.abs(p.e - s.e) + (p.z ? 0 : p.h);
            if (off > 0.01 || p.alpha < 0.99 || p.hidden || p.busy) wrong.push(`seat ${seat} on ${r}, ${i}: off ${off.toFixed(3)}, alpha ${p.alpha}, ${p.hidden ? 'hidden' : ''}${p.busy ? 'busy' : ''}`);
          });
        }
      }
      if (n !== 30) wrong.push(`${n} checkers`);
      return wrong;
    }
  }

  window.BackgammonView = { Board, geometry };
})();
