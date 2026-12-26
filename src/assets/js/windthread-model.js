(() => {
  'use strict';
  const { M, DT, clamp, lerp, near, smooth, ease, random, noise, turn, Wind, Body } = window.WindCore;
  const { KITES, THREADS, STYLES } = window.WindGear;
  const { sin, cos, exp, pow, atan2, hypot } = M;

  const PACE = 2.8;
  const SLOW = 2;
  const RAD = Math.PI / 180;
  const WINDOW = { side: [37, 76], climb: [27, 58], rear: [46, 74] };
  const SIZE = 2.3;
  const BITE = 0.09;
  const STILL = 0.9;
  const SHORT = 26;
  const OVERHEAD = 1.34;
  const BAND = { far: [67, 46], end: [70, 66], steep: [1.3, 1.12], low: [0.66, 0.72], short: [36, 48], near: [SHORT, 34] };
  const WEARS = 0.02;
  const ASKS = ['climb', 'pull', 'line', 'get_under'];
  const TURN = 0.6;
  const RAW = 3;
  const STROKE = 0.35;
  const CLIMB = 30;
  const RISE = 5.6;
  const HAND_UP = 2.9;
  const big = (kite) => SIZE * pow(KITES[kite].area / 0.29, 0.22);

  class Sim {
    constructor({ seed = 1, script = null, rough = 1, start = 8, build = 0, guide = null, season = 'winter', clock = PACE, looks = null } = {}) {
      this.seed = seed;
      this.season = season;
      this.rnd = random(seed ^ 0x2f6b);
      this.weather = () => new Wind({ seed, script, rough, start, build, season, ground: (x) => this.ground(x) });
      this.wind = this.weather();
      this.n = 0;
      this.t = 0;
      this.acc = 0;
      this.queue = [];
      this.hold = false;
      this.guide = guide;
      this.tell = null;
      this.heard = [];
      this.kites = [];
      this.notes = [];
      this.over = null;
      this.pace = clock;
      this.looks = looks;
      this.town = [];
      this.held = false;
      this.rest = 0.17;
      this.cam = { x: 0, y: 0, z: 1 };
      this.was = { x: 0, y: 0, z: 1 };
    }

    get vt() { return this.t / SLOW; }

    ground() { return 0; }

    say(type, data) {
      this.heard.push({ type, t: this.t, data });
      if (this.tell) this.tell(type, data);
    }

    input(hold, at = this.t, pinch = false) { this.queue.push({ hold, at, pinch }); }

    advance(real) {
      this.acc += Math.min(real, 0.12) * this.pace;
      while (this.acc >= DT) { this.step(); this.acc -= DT; }
      return this.acc / DT;
    }

    feed() {
      while (this.queue.length && this.queue[0].at <= this.t + 1e-9) {
        const q = this.queue.shift();
        this.hold = q.hold;
        this.me.pinch = q.pinch;
      }
      if (this.guide) this.hold = !!this.guide(this);
    }

    tick() {
      this.feed();
      this.n++;
      this.t = this.n * DT;
      this.was.x = this.cam.x;
      this.was.y = this.cam.y;
      this.was.z = this.cam.z;
      for (const k of this.kites) { k.px = k.x; k.py = k.y; }
    }

    add(k, size) {
      k.size = size;
      k.px = k.x;
      k.py = k.y;
      k.gold = 0;
      this.kites.push(k);
      if (this.looks) this.looks.add(this, k);
      return k;
    }

    note(key, x, y) { this.notes.push({ key, x, y, t: 0 }); }

    dress() {
      const v = DT / SLOW;
      for (const n of this.notes) n.t += v;
      if (this.notes.length && this.notes[0].t > 3.4) this.notes.shift();
      if (this.looks) this.looks.step(this, v);
    }

    shatter(k, hit = null) {
      if (k.gone) return;
      k.gone = true;
      if (this.looks) this.looks.shatter(this, k, hit);
    }

    part(k, u) { if (this.looks) this.looks.part(this, k, u); }

    waitInHand(k, late = 0) {
      const v = this.vt + late;
      const W = this.gale || (this.gale = {});
      this.wind.at(k.x, k.y, this.t, W);
      k.wx = W.x;
      k.wy = W.y;
      k.x = k.ax + 1.9 + sin(v * 1.7) * 0.1;
      k.y = k.ay + 2.3 + sin(v * 2.3 + 1) * 0.12;
      k.pitch = 1.1 + sin(v * 2) * 0.05;
      k.roll = sin(v * 1.3) * 0.12;
      k.load = 1;
      k.full = 0.75 + 0.25 * sin(v * 1.1);
      k.beta = 0.88;
      k.L = 3;
      k.T = 1.1;
    }

    go() {
      if (!this.held) return;
      this.held = false;
      this.hold = false;
      this.queue.length = 0;
      this.n = 0;
      this.t = 0;
      this.acc = 0;
      this.wind = this.weather();
      this.lift = 0;
      for (const e of this.wind.list) if (e.at < this.t + 9) e.size *= 0.35;
    }

    get air() { return this.held ? 0 : this.t / this.pace; }

    nosedive(k) { return cos(k.roll) < 0 && k.y < 30; }

    warn(k) { return k.strain > 0.16 || k.load > Body.limit(k) * 0.9 ? 'strain' : this.hold && this.nosedive(k) ? 'dive' : ''; }

    urgent(key) { return key === 'strain' || (key === 'high' && this.me.beta > OVERHEAD); }

    advice(green = true) {
      const k = this.me;
      if (this.held || this.over || k.state !== 'fly') return '';
      if (this.lift !== undefined) return green ? 'how' : '';
      const next = this.warn(k) || this.hint(k, green);
      return this.view === 'side' && !this.touching && ASKS.includes(next) && this.nosedive(k) ? 'wait' : next;
    }

    shine(k) {
      if (!this.passed) return;
      this.passed.t += DT / SLOW;
      const g = this.passed.t < 1.7 ? 1 : 0;
      k.gold += (g - k.gold) * near(DT, g ? 0.24 : 0.8);
    }

    hash() {
      let h = 2166136261;
      const wide = new Float64Array(1);
      const part = new Uint32Array(wide.buffer);
      const eat = (v) => {
        wide[0] = Number(v) || 0;
        h = Math.imul(h ^ part[0], 16777619) >>> 0;
        h = Math.imul(h ^ part[1], 16777619) >>> 0;
      };
      for (const k of this.kites) for (const key of ['x', 'y', 'vx', 'vy', 'pitch', 'spin', 'roll', 'turn', 'h', 'w', 'v', 'L', 'reel', 'T', 'strain', 'scar']) eat(k[key]);
      eat(this.n);
      eat(this.score);
      eat(this.done);
      return h.toString(16).padStart(8, '0');
    }
  }

  const PATH = 0.84;
  const PROPS = ['antenna', 'tank', 'tree', 'wire', 'antenna', 'tree', 'plain'];

  class Climb extends Sim {
    constructor(o = {}) {
      super({ build: 0.7, ...o });
      this.mode = 'climb';
      this.view = 'side';
      this.span = WINDOW.climb;
      this.loose = [];
      this.nextLoose = 48;
      this.raise();
      const { kite, thread } = o.kit || { kite: 'diamond', thread: 'nine' };
      this.me = this.add(Body.fresh({ ax: 0, ay: 2.7, L: 22, beta: 50, seed: this.seed, kite, thread }), 1.95);
      this.top = 0;
      this.score = 0;
      this.best = o.best || 0;
      this.passed = null;
      this.held = true;
      this.waitInHand(this.me);
      this.aim(1);
      Object.assign(this.was, this.cam);
    }

    ground(x) {
      const b = this.under(x);
      return b ? b.y : -6;
    }

    under(x) {
      const { town } = this;
      for (let i = town.length - 1; i >= 0; i--) if (x >= town[i].x0) return x <= town[i].x1 ? town[i] : null;
      return town[0];
    }

    raise() {
      this.town.push({ x0: -14, x1: 7.5, y: 0, prop: null, seed: 3, home: true });
      let x = 7.5;
      const r = random(this.seed ^ 0x77a1);
      this.more = () => {
        const last = this.town[this.town.length - 1];
        const x0 = x;
        const x1 = x + lerp(8, 13, r());
        const mid = (x0 + x1) / 2;
        const gap = lerp(12.5, 15.5, r()) + mid * 0.022 + 5 * exp(-mid / 26);
        let y = PATH * mid - gap;
        if (mid < 18) y = Math.min(y, -2.5);
        y = Math.round(y / 1.4) * 1.4;
        const kind = mid < 16 ? 'plain' : PROPS[Math.floor(r() * PROPS.length)];
        const at = lerp(x0 + 2.6, x1 - 2.6, r());
        const grow = 1 + clamp(mid / 400) * 0.45;
        let prop = null;
        if (kind === 'antenna') prop = { kind, x: at, h: lerp(5.4, 8.2, r()) * grow, w: lerp(2, 2.8, r()) };
        if (kind === 'tank') prop = { kind, x: at, h: lerp(5, 6.4, r()) * grow, w: lerp(3.8, 4.8, r()) };
        if (kind === 'tree') prop = { kind, x: at, h: lerp(5.6, 7.4, r()) * grow, w: lerp(2.5, 3.1, r()) };
        if (kind === 'wire' && !last.home && !last.wire) last.wire = { a: [last.x0 + 1.2, last.y, lerp(6.5, 8.5, r())], b: [x1 - 1.2, y, lerp(6, 7.6, r())], sag: lerp(1, 1.8, r()) };
        this.town.push({ x0, x1, y, prop, seed: Math.floor(r() * 1e6) });
        x = x1;
      };
      while (x < 90) this.more();
      this.edge = () => x;
    }

    wireAt(w, u) {
      return [lerp(w.a[0], w.b[0], u), lerp(w.a[1] + w.a[2], w.b[1] + w.b[2], u) - 4 * w.sag * u * (1 - u)];
    }

    aim(snap) {
      const k = this.me;
      const [w, h] = this.span;
      const x = Math.max(-5.4, k.x + clamp(k.vx * 0.32, -2.2, 2.6) - w * 0.52);
      this.rest += ((this.held ? 0.42 : 0.16) - this.rest) * Math.min(1, snap * 0.5);
      const y = Math.max(-h * this.rest, k.y + clamp(k.vy * 0.4, -3, 3) - h * 0.52);
      this.cam.x += (x - this.cam.x) * snap;
      this.cam.y += (y - this.cam.y) * snap;
    }

    step() {
      this.tick();
      const k = this.me;
      if (this.held) this.waitInHand(k);
      else if (!k.gone) {
        if (this.lift !== undefined) {
          this.lift += DT;
          if (Body.rise(k, this.lift, DT, this.wind, this.t, { L: 24, beta: 52, len: 5 })) this.lift = undefined;
        } else Body.step(k, this.hold && !this.over, this.wind, this.t, DT);
      }
      this.dress();
      if (this.over) this.after(k);
      else if (!this.held) this.watch(k);
      if (!k.gone || !this.over) this.aim(near(DT, this.held ? 0.6 : 0.32));
    }

    watch(k) {
      if (k.x > this.edge() - 70) this.more();
      if (this.town.length > 60) this.town.splice(1, 20);
      if (k.y > this.top) { this.top = k.y; this.score = Math.floor(k.y); }
      if (this.best > 0 && !this.passed && k.y >= this.best) {
        this.passed = { x: k.x, t: 0 };
        this.say('best');
      }
      this.shine(k);
      if (k.state !== 'fly') { this.end(k.why, null); return; }
      const hit = this.touch(k);
      if (hit) { this.end(hit.kind, hit); return; }
      this.float(k);
    }

    hint(k) {
      this.steep = k.beta > BAND.steep[this.steep ? 1 : 0];
      return this.steep ? 'high' : '';
    }

    float(k) {
      if (this.t > this.nextLoose) {
        const r = this.rnd;
        this.nextLoose = this.t + lerp(18, 34, r()) / (1 + 0.5 * clamp(this.t / 240));
        const len = lerp(10, 14, r());
        this.loose.push({ x: k.x - 19, y: k.y + lerp(3, 8.5, r()) + len * 0.78, seed: Math.floor(r() * 1e6), tone: ['amber', 'violet', 'pink'][Math.floor(r() * 3)], len, t: 0 });
      }
      for (const f of this.loose) this.blow(f);
      if (this.loose.length && this.loose[0].x > k.x + 45) this.loose.shift();
      for (const f of this.loose) {
        for (let i = 0; i < 12; i++) {
          const p = this.dangle(f, i / 11);
          if (hypot(p[0] - k.x, p[1] - k.y) < 1.05) { this.end('line', { kind: 'line', x: p[0], y: p[1] }); return; }
        }
      }
    }

    blow(f) {
      f.t += DT / SLOW;
      f.x += this.wind.mean(f.y) * 0.95 * DT;
      f.y += (-0.35 + sin(f.t * 1.6 + f.seed) * 0.75) * DT;
    }

    dangle(f, u) {
      const s = f.t * 2.1 + f.seed;
      return [f.x - f.len * (0.55 * u + 0.12 * u * u) + sin(s + u * 5) * 0.5 * u, f.y - f.len * (0.42 * u + 0.36 * u * u) + sin(s * 0.8 + u * 4) * 0.4 * u];
    }

    touch(k) {
      if (this.lift < 1.6) return null;
      const r = 1.05;
      const { x, y } = k;
      for (const b of this.town) {
        if (b.x1 < x - 16 || b.x0 > x + 6) continue;
        if (x > b.x0 - r && x < b.x1 + r && y < (b.home ? b.y + 0.4 : b.y) + (x > b.x0 && x < b.x1 ? r : 0.3)) return { kind: 'roof', x, y: Math.min(y, b.y) };
        const p = b.prop;
        if (p) {
          const top = b.y + p.h;
          const dx = Math.abs(x - p.x);
          if (p.kind === 'antenna' && ((dx < r && y < top) || (dx < p.w / 2 + r * 0.8 && Math.abs(y - (top - 1.1)) < 0.9 + r * 0.7))) return { kind: 'antenna', x: p.x, y: Math.min(y, top) };
          if (p.kind === 'tank' && dx < p.w / 2 + r * 0.8 && y < top + r * 0.7) return { kind: 'tank', x: clamp(x, p.x - p.w / 2, p.x + p.w / 2), y: Math.min(y, top) };
          if (p.kind === 'tree') {
            const cy = b.y + p.h - p.w;
            const d = hypot(x - p.x, y - cy);
            if (d < p.w + r * 0.65) return { kind: 'tree', x: p.x + ((x - p.x) / d) * p.w, y: cy + ((y - cy) / d) * p.w };
          }
        }
        if (b.wire && x > b.wire.a[0] - 0.6 && x < b.wire.b[0] + 0.6) {
          const w = b.wire;
          const q = this.wireAt(w, clamp((x - w.a[0]) / (w.b[0] - w.a[0])));
          if (Math.abs(y - q[1]) < r * 0.8) return { kind: 'wire', x: q[0], y: q[1] };
          if ((Math.abs(x - w.a[0]) < r * 0.8 && y < w.a[1] + w.a[2]) || (Math.abs(x - w.b[0]) < r * 0.8 && y < w.b[1] + w.b[2])) return { kind: 'wire', x, y };
        }
      }
      return null;
    }

    end(kind, hit) {
      const k = this.me;
      this.over = { won: false, kind, why: kind, hit, t: 0 };
      if (kind === 'snap') this.part(k, 0.62);
      else if (kind !== 'wrap') { this.part(k, 0.9); this.shatter(k, hit); }
      this.say('end', this.over);
    }

    after(k) {
      this.over.t += DT / SLOW;
      for (const f of this.loose) this.blow(f);
      this.shine(k);
      if (k.gone) return;
      const roof = this.ground(k.x);
      if (this.over.t > (this.over.kind === 'snap' ? 1.9 : 2.1) || k.y < roof + 1) {
        if (this.over.kind === 'wrap') this.part(k, 0.9);
        this.shatter(k, k.y < roof + 1 ? { x: k.x, y: roof } : null);
      }
    }
  }

  const beyond = (k, o) => Math.abs((k.x - o.ax) * sin(o.beta) - (k.y - o.ay) * cos(o.beta));

  function street(seed, far) {
    const r = random(seed ^ 0x1f83);
    const list = [];
    const fill = (x0, x1, lo, hi) => {
      let x = x0;
      while (x < x1 - 0.1) {
        const w = Math.min(x1 - x, lerp(4.2, 9, r()));
        const end = x1 - x - w < 2.6 ? x1 : x + w;
        list.push({ x0: x, x1: end, y: lerp(lo, hi, r()), prop: null, seed: Math.floor(r() * 9e4) });
        x = end;
      }
    };
    fill(-far - 34, -far - 5.4, -3.4, 0.4);
    list.push({ x0: -far - 5.4, x1: -far + 3.4, y: 1, prop: null, seed: 3, home: true });
    fill(-far + 3.4, -3.2, -5, -2);
    list.push({ x0: -3.2, x1: 2.9, y: 0, prop: null, seed: 23, home: true });
    fill(2.9, 5.4, -5, -3);
    list.push({ x0: 5.4, x1: 13.2, y: 0.6, prop: null, seed: 35, home: true });
    fill(13.2, 88, -3.4, 0.8);
    return list;
  }

  function nameCut(w) {
    const both = Math.min(w.pull, w.run) > 0.3 * Math.max(w.pull, w.run);
    const hand = w.pulls >= 4 && both ? 'saw' : w.pull > w.run ? 'pull' : 'release';
    if (w.t < 1.1) return { how: 'touch', hand };
    if (w.dive > (w.pull + w.run) * 0.5) return { how: 'swoop', hand: 'pull' };
    if (w.t > 26) return { how: 'tangle', hand };
    if (hand === 'release' && w.over && w.tight > 1.4) return { how: 'late', hand };
    return { how: hand, hand };
  }

  function nameLoss(c, k, thread, hold) {
    if (thread.coat && c.pa > thread.coat) return 'plain';
    if (k.L > k.longest - 0.6 && !hold) return 'spent';
    if (!c.over && k.L < SHORT && Math.abs(k.reel) < STILL) return 'short';
    if (c.wrong > c.right) return c.over ? 'top' : 'under';
    if (Math.abs(k.reel) < STILL) return 'still';
    return 'worn';
  }

  class Fight extends Sim {
    constructor(o = {}) {
      super({ build: 0.35, start: 12, ...o });
      this.mode = 'fight';
      this.kit = o.kit || { kite: 'diamond', thread: 'nine' };
      this.roof = o.roof || 'up';
      this.style = o.style || 'learner';
      this.hard = o.hard || 0;
      this.streak = o.streak || 0;
      this.best = o.best || 0;
      this.score = 0;
      this.passed = null;
      this.touching = null;
      this.work = { t: 0, pull: 0, run: 0, dive: 0, pulls: 0, tight: 0, over: this.roof === 'up' };
      this.strokes = 0;
      this.held = !o.crossed;
      this.set(o);
      this.aim(1);
      Object.assign(this.was, this.cam);
    }

    get upwind() { return this.roof === 'up'; }

    get view() { return 'side'; }

    get might() { return 1; }

    get edge() { return 1.15; }

    get snag() { return 7; }

    set(o) {
      const far = this.far = 10.6 + 4.4 * random(this.seed ^ 0x5bd1)();
      this.span = WINDOW.side;
      this.town = street(this.seed, far);
      const { upwind } = this;
      const mine = o.crossed ? (upwind ? { L: 44, beta: 49 } : { L: 56, beta: 47 }) : { L: 40, beta: 56 };
      this.me = this.add(Body.fresh({ ax: upwind ? -far : 8.4, ay: (upwind ? 1 : 0.6) + HAND_UP, ...mine, longest: 74, seed: this.seed, ...this.kit, ...(o.air || {}) }), big(this.kit.kite));
      this.goal = o.goal || (this.shy(o.foe) ? { L: 38, beta: 52, len: 5 } : { L: 42, beta: 54, len: RISE });
      if (this.held) this.waitInHand(this.me);
      this.rival = null;
      if (o.foe !== null) this.enter(o.foe || {}, !!o.crossed);
    }

    shy(foe) { return foe !== null && ((foe || {}).shy ?? STYLES[(foe || {}).style || this.style].shy) === true; }

    enter(foe, crossed = false) {
      const s = STYLES[foe.style || this.style];
      const { upwind } = this;
      const seat = { L: foe.L || (crossed ? (upwind ? 43 : 52) : s.L), beta: foe.beta || (crossed ? (upwind ? 60 : 46) : upwind ? 56 : s.move === 'none' ? 51 : 62) };
      const kite = foe.kite || s.kite;
      this.rival = this.add(Body.fresh({ ax: 0, ay: HAND_UP, ...seat, longest: 74, tone: s.tone, kite, thread: foe.thread || s.thread, seed: this.seed + 91 }), big(kite));
      this.brief(s, foe, { ...seat, len: RISE }, crossed);
      if (!crossed) this.waitInHand(this.rival, 2.1);
    }

    brief(s, foe, goal, crossed) {
      const r = this.rnd;
      const m = this.rival.mind = {
        ...s, shy: this.shy(foe), waited: 0, hard: foe.hard ?? this.hard, own: foe.move || s.move, natural: s.side === 'down' ? 1 : -1, rest: s.pause || 0, skills: s.skill, t: crossed ? 0 : -0.8, since: 0, plan: crossed ? 'stalk' : 'rise',
        on: false, sway: r() * 9, guide: foe.guide || null, lead: 12, turn: lerp(0.7, 1.15, r())
      };
      m.feigns = m.own === 'dead';
      if (foe.stalk) m.stalk = foe.stalk;
      this.side(m, this.first(m));
      this.rival.goal = goal;
    }

    first() { return this.upwind ? 1 : -1; }

    side(m, side) {
      const suits = m.own === 'none' || side === m.natural;
      m.side = side;
      m.skill = m.skills[side > 0 ? 0 : 1];
      m.move = suits ? m.own : side > 0 ? 'rise' : 'settle';
      m.pause = suits ? m.rest : 0;
    }

    above() { return this.upwind; }

    ground(x) {
      for (const b of this.town) if (x <= b.x1) return b.y;
      return -2;
    }

    aim(snap) {
      const { me, rival } = this;
      const [w, h] = this.span;
      const { far } = this;
      let right = me.gone ? me.ax + 24 : me.x;
      let high = me.gone ? 36 : me.y;
      let left = me.ax - 5.4;
      if (rival && !rival.gone && rival.state === 'fly') { right = Math.max(right, rival.x); high = Math.max(high, rival.y); left = Math.min(left, rival.ax - 3.4); }
      if (rival && !rival.gone && rival.state !== 'fly') { right = Math.max(right, Math.min(rival.x, me.ax + 62)); high = Math.max(high, rival.y); }
      if (this.ring) right = Math.max(right, this.ring.x + this.ring.r - 2);
      let z = clamp(Math.max((right + 5.5 - left) / w, (high + 7) / (h * 0.72)), 0.92, 1.8);
      if (this.held) { left = -far - 6.4; z = Math.max(0.8, (far + 6.4 + 14) / w); }
      this.cam.z += (z - this.cam.z) * (z > this.cam.z ? Math.min(1, snap * 2.4) : snap);
      this.cam.x += (left - this.cam.x) * snap;
      this.rest += ((this.held ? 0.44 : 0.17) - this.rest) * Math.min(1, snap * 1.4);
      this.cam.y = -h * this.cam.z * this.rest;
    }

    go() {
      if (!this.held) return;
      super.go();
      this.say('rival', this.style);
    }

    pilot(k) {
      if (k.gone) return;
      if (this.lift !== undefined) {
        this.lift += DT;
        if (this.raise(k, this.lift, this.goal)) this.lift = undefined;
        return;
      }
      this.move(k, this.over ? (this.over.won || this.over.draw) && this.idle(k) : this.hold);
      if (!k.hold) k.counted = false;
      else if (!k.counted && k.held > STROKE) { k.counted = true; this.strokes++; }
    }

    waiting(k) { return k.mind.shy && (this.strokes < 2 || this.me.y - this.me.ay < CLIMB); }

    raise(k, t, goal) { return Body.rise(k, t, DT, this.wind, this.t, goal); }

    move(k, hold) { Body.step(k, hold, this.wind, this.t, DT); }

    idle(k) {
      k.pinch = false;
      const b = k.beta / RAD;
      if (k.load > Body.limit(k) * 0.6 || b > 62) return (k.auto = false);
      return (k.auto = k.auto ? b < 56 : b < 46 || k.y < 16);
    }

    drive(k) {
      if (k.state === 'fly' && k.mind.plan === 'rise') {
        if (k.mind.t < 0 && this.waiting(k)) { k.mind.waited += DT; this.me.calm = true; this.waitInHand(k, 2.1); return; }
        if (k.mind.shy) k.mind.shy = this.me.calm = false;
        k.mind.t += DT;
        if (k.mind.t < 0) this.waitInHand(k, 2.1);
        else if (this.raise(k, k.mind.t, k.goal)) this.plan(k.mind, 'stalk');
        return;
      }
      this.move(k, k.state === 'fly' ? this.firm(k, this.think(k)) : false);
    }

    firm(k, want) {
      const m = k.mind;
      const meant = m.plan === 'strike' && m.move === 'dive';
      if (meant || m.dove || m.guide) return want;
      if (cos(k.roll) < 0.3 && k.y > 7) return false;
      return want || (k.hold && k.held < 0.5 && k.load < Body.limit(k) * 0.8);
    }

    plan(m, name) { m.plan = name; m.since = 0; }

    lean(k) {
      const a = this.me;
      return k.x - (a.ax + ((k.y - a.ay) / (sin(a.beta) || 0.01)) * cos(a.beta));
    }

    think(k) {
      const m = k.mind;
      m.t += DT;
      m.since += DT;
      if (m.guide) return m.guide(this, k, m);
      const b = k.beta / RAD;
      const c = this.touching;
      const of = (pair) => lerp(pair[0], pair[1], m.hard);
      const off = this.lean(k) * m.side;
      m.lead += (off - m.lead) * near(DT, 0.25);
      const soon = off + (off - m.lead) * 1.6;
      const press = m.side > 0;
      k.fixed = false;
      if (k.load > Body.limit(k) * 0.72 || k.strain > 0.4) return (m.on = false);
      if (m.dove && k.y < 23) { this.plan(m, 'back'); m.dove = false; return (m.on = false); }
      if (b < 38 || k.y < 13) return (m.on = true);
      if (b > 77) return (m.on = false);
      if (m.move === 'none') return this.novice(k, m, b, c);

      if (c && m.plan !== 'fight' && m.plan !== 'back') { this.plan(m, 'fight'); m.hit = m.dove; }
      if (!c && m.plan === 'fight' && m.since > 0.5) this.plan(m, 'back');

      if (m.plan === 'fight') {
        const lazy = m.dove || m.struck ? 0 : lerp(1.5, 0.35, m.hard);
        if (m.since < lazy) { k.fixed = true; return (m.on = false); }
        const { coat } = THREADS[k.thread];
        const spent = k.L > 68 || (c && coat > 0 && c.pb > coat - 2) || off < -13 || m.since > 11;
        if (spent) { this.plan(m, 'back'); return (m.on = !press); }
        if (m.dove) { if (m.since > 1.6) this.plan(m, 'back'); return (m.on = true); }
        if (m.pulse) {
          const at = (m.since - lazy) % (m.pulse[0] + m.pulse[1]);
          k.fixed = at >= m.pulse[0];
          if (!press) return (m.on = false);
          if (b < 76) return (m.on = at < m.pulse[0]);
        }
        if (!press) return (m.on = false);
        if (b > 76) { this.plan(m, 'back'); return (m.on = false); }
        if (m.since > 3.4) { k.fixed = true; if (m.since > 4.6) this.plan(m, 'back'); return (m.on = false); }
        return (m.on = true);
      }

      if (m.plan === 'strike') {
        m.struck = true;
        if (m.since > 5) this.plan(m, 'back');
        if (m.move === 'dive') {
          const d = m.since;
          m.dove = d > 0.72;
          if (d > 2.6) this.plan(m, 'back');
          return (m.on = d < 0.3 || (d > 0.72 && d < 0.72 + lerp(0.8, 1.2, m.hard)));
        }
        if (m.move === 'rise') {
          if (m.pause && m.since < m.pause) { k.fixed = true; return (m.on = false); }
          return (m.on = true);
        }
        return (m.on = false);
      }

      m.struck = false;
      m.dove = false;
      if (m.plan === 'back') {
        if (soon > 5 && m.since > 0.9) this.plan(m, 'stalk');
        return (m.on = press ? false : b < 74);
      }
      const ready = m.since > of(m.stalk) * m.turn && off < 13 && (m.move !== 'dive' || k.y > 28);
      if (ready && (m.move !== 'late' || off < 6 || m.since > of(m.stalk) * 1.8)) {
        m.turn = lerp(0.7, 1.35, this.rnd());
        this.plan(m, 'strike');
      }
      m.dead = m.feigns && m.since > 1.5 && m.plan === 'stalk';
      const want = m.move === 'late' ? 6.5 : m.move === 'rise' && m.pause ? 6 : m.dead ? 5 : 8 + noise(this.seed + 31, m.t * 0.17 + m.sway) * 3;
      const pull = press ? soon > want : soon < want;
      const calm = Math.abs(soon - want) < (m.move === 'late' ? 2.4 : 1.6);
      if (b > 73) return (m.on = false);
      if (k.L < 30) { k.fixed = b > 50 && b < 60; return (m.on = b < 50); }
      if (k.L > 62 && !pull) { k.fixed = true; return (m.on = false); }
      if (m.dead) return (m.on = false);
      k.fixed = calm;
      return (m.on = pull && !calm);
    }

    novice(k, m, b, c) {
      const [lo, hi] = m.side > 0 ? [54, 74] : [44, 56];
      m.on = !c && (m.on ? b < lo + 4 : b < lo);
      k.fixed = !m.on && (!!c || b < hi || k.L > 56);
      return m.on;
    }

    step() {
      this.tick();
      const { me, rival } = this;
      if (this.held) {
        this.waitInHand(me);
        if (rival) this.waitInHand(rival, 2.1);
      } else {
        this.pilot(me);
        if (rival && !rival.gone) this.drive(rival);
        this.meet();
        if (this.touching) this.saw(me, rival);
      }
      this.dress();
      this.shine(me);
      if (this.over) this.after(me, rival);
      else if (!this.held) this.watch(me, rival);
      this.aim(near(DT, 1.1));
    }

    thread(k, x, y, n, out) { return Body.line(k, x, y, n, out); }

    cross() {
      const a = this.me;
      const b = this.rival;
      const p = Body.line(a, a.x, a.y, 10, this.la || (this.la = []));
      const q = Body.line(b, b.x, b.y, 10, this.lb || (this.lb = []));
      for (let i = 10; i > 0; i--) {
        const x1 = p[i * 2 - 2];
        const y1 = p[i * 2 - 1];
        const dx1 = p[i * 2] - x1;
        const dy1 = p[i * 2 + 1] - y1;
        const low = Math.min(y1, y1 + dy1) - 0.001;
        const top = Math.max(y1, y1 + dy1) + 0.001;
        for (let j = 10; j > 0; j--) {
          const y2 = q[j * 2 - 1];
          const end = q[j * 2 + 1];
          if ((y2 < low && end < low) || (y2 > top && end > top)) continue;
          const x2 = q[j * 2 - 2];
          const dx2 = q[j * 2] - x2;
          const dy2 = end - y2;
          const det = dx1 * dy2 - dy1 * dx2;
          if (Math.abs(det) < 1e-9) continue;
          const f = ((x2 - x1) * dy2 - (y2 - y1) * dx2) / det;
          const g = ((x2 - x1) * dy1 - (y2 - y1) * dx1) / det;
          if (f < 0 || f > 1 || g < 0 || g > 1) continue;
          return { x: x1 + dx1 * f, y: y1 + dy1 * f, u: (i - 1 + f) / 10, v: (j - 1 + g) / 10 };
        }
      }
      return null;
    }

    apart() {
      const { me: a, rival: b } = this;
      return !b || a.gone || b.gone || a.state !== 'fly' || b.state !== 'fly' || this.over || this.lift !== undefined || b.mind.plan === 'rise' || b.leaving;
    }

    meet() {
      const a = this.me;
      const b = this.rival;
      const was = this.touching;
      this.touching = null;
      if (this.apart()) return;
      const p = this.cross();
      if (!p) { if (was) this.say('clear', was); return; }
      const qa = (1 - p.u) * a.d;
      const qb = (1 - p.v) * b.d;
      const c = was || { t: 0, heat: 0, sweep: 0, right: 0, wrong: 0, off: 9, ran: false, sign: 0, flip: 0, over: was ? was.over : this.above(), N: 0, slip: 0, depth: 0, fa: 0.68, fb: 0.68, pa: qa, pb: qb };
      if (was) c.sweep += (clamp(Math.abs(qa - c.qa) / DT, 0, 9) - c.sweep) * near(DT, 0.2);
      Object.assign(c, p, { qa, qb });
      this.touching = c;
      if (was) return;
      this.work.over = c.over;
      this.side(b.mind, c.over ? 1 : -1);
      this.say('cross', c.over ? 'over' : 'under');
    }

    count(c, a) {
      const w = this.work;
      c.t += DT;
      w.t += DT;
      if (a.reel > 0.4) c.ran = true;
      if (!c.ran) w.tight = Math.max(w.tight, c.t);
      if (this.hold && c.off > 0.15) w.pulls++;
      c.off = this.hold ? 0 : c.off + DT;
      if (Math.abs(a.reel) > 0.6) { if (this.pressing(a, c.over)) c.right += DT; else c.wrong += DT; }
    }

    turned(c, k) {
      const way = k.reel > 0.4 ? 1 : k.reel < -0.4 ? -1 : 0;
      c.flip -= DT;
      if (way && c.sign && way !== c.sign && c.over) c.flip = TURN;
      if (way) c.sign = way;
      return c.flip > 0;
    }

    dives(k) { return k.reel < 0 && cos(k.roll) < 0.2 && !(k.tipped > this.t); }

    pressing(k, top) { return top ? k.reel > 0 || this.dives(k) : k.reel < 0; }

    hint(k, green) {
      const c = this.touching;
      const s = this.told || (this.told = {});
      const { coat } = THREADS[k.thread];
      const side = this.view === 'side';
      const past = (key, v) => (s[key] = v > BAND[key][s[key] ? 1 : 0]);
      const below = (key, v) => (s[key] = v < BAND[key][s[key] ? 1 : 0]);
      past('far', k.L);
      past('steep', side ? k.beta : 0);
      if (c && !c.over) return !side && below('near', k.L) ? 'near' : s.steep ? 'high' : 'under';
      if (c) {
        s.clear = !!coat && c.pa > coat - (s.clear ? 14 : 4);
        if (s.clear || past('end', k.L)) return coat ? 'coat' : 'line';
        return 'top';
      }
      s.clear = s.near = s.end = false;
      if (s.steep) return 'high';
      if (s.far) return 'line';
      if (this.rival && this.rival.mind.plan === 'rise' && this.waiting(this.rival)) {
        s.slack = side && (k.L < (s.slack ? 42 : 35) || k.beta > (s.slack ? 0.95 : 1.1));
        return s.slack ? 'give' : 'climb';
      }
      if (!green) return '';
      if (!side) return this.air <= 3 ? '' : this.upwind ? 'cross_high' : 'cross_low';
      if (below('low', k.beta) || k.y < 15) return 'pull';
      if (this.upwind) return 'get_over';
      return below('short', k.L) ? 'give' : 'get_under';
    }

    saw(a, b) {
      const c = this.touching;
      const A = THREADS[a.thread];
      const B = THREADS[b.thread];
      this.count(c, a);
      c.depth = this.push(a, b);
      if (this.slide(c, a, b)) return;
      const stiff = (T, d, q, belly = 0) => (T + 1.2 + belly) * (1 / Math.max(1.5, d - q) + 1 / Math.max(1.5, q));
      const lean = (k, top) => (Math.abs(k.reel) < 0.6 ? 1 : this.pressing(k, top) ? 1.2 : 0.45);
      const ease = (now, want) => now + (want - now) * near(DT, want < now ? 0.14 : 0.3);
      const moving = (k) => 0.02 + clamp((Math.abs(k.reel) - 0.35) / 0.9) * 0.98;
      const bites = (f) => clamp((f - 0.5) / 0.5);
      const loose = this.turned(c, a) && Math.abs(b.reel) >= STILL;
      c.fa = ease(c.fa, lean(a, c.over));
      c.fb = ease(c.fb, lean(b, !c.over));
      const N = c.fa * c.fb * Math.min(6, c.depth / (1 / Math.max(0.02, stiff(a.T, a.d, c.qa, c.over && a.reel > 1 ? 2.2 : 0)) + 1 / Math.max(0.02, stiff(b.T, b.d, c.qb, !c.over && b.reel > 1 ? 1.4 : 0))));
      c.N += (N - c.N) * near(DT, 0.05);
      c.slip = Math.min(8, Math.abs(a.reel - b.reel) + 0.15 * Math.min(c.sweep, 3));
      const heat = c.N * c.slip;
      c.heat += (heat - c.heat) * near(DT, 0.1);
      const bite = (T, k, q) => {
        const bare = T.coat && q > T.coat;
        const way = T.bestOn ? ((T.bestOn === 'pull') === (k.reel < 0) ? 1 : 0.64) : 1;
        const dull = T.dulls ? clamp(1 - Body.wornAt(k, q) * T.dulls, 0.3, 1) : 1;
        return (bare ? 0.3 : T.cut) * way * dull;
      };
      const guard = (T, k, q) => (T.coat && q > T.coat ? 0.8 : T.guard) * (T.melts && Math.abs(k.reel) < 0.6 ? T.melts : 1);
      const m = b.mind || {};
      const skill = this.might * (m.skill || 1) * lerp(0.42, 1.1, m.hard || 0) * (1 + 2.5 * clamp(((m.t || 0) - 60) / 110));
      const wound = (k, key, q, amount) => {
        if (Math.abs(k.reel) > STILL) { c[key] = 0; return Body.hurt(k, q, amount); }
        c[key] = Math.max(c[key] || 0, Body.wornAt(k, q)) + amount;
        return Body.mar(k, q, c[key]);
      };
      const taken = ((BITE * heat * bite(B, b, c.pb)) / guard(A, a, c.pa)) * skill * bites(c.fb) * moving(b) * (loose ? RAW : 1) * DT;
      const wa = wound(a, 'da', c.pa, taken);
      const deal = loose || (m.heave && a.reel < 0 && a.held < m.heave) ? 0 : ((BITE * heat * bite(A, a, c.pa)) / guard(B, b, c.pb)) * this.edge * (m.frail || 1) * bites(c.fa) * moving(a) * DT;
      const wb = wound(b, 'db', c.pb, deal);
      if (taken + deal > WEARS * DT) m.last = m.t;
      if (a.reel < 0) this.work.pull += deal; else this.work.run += deal;
      if (this.dives(a)) this.work.dive += deal;
      this.shove(a, b, c);
      if (m.tips && c.qa < this.snag) { a.tipped = this.t + 1.5; this.tip(a); }
      if (wb >= 0.95 || (wb > 0.2 && b.T > B.strength * (1 - wb))) { this.cut(b, c); return; }
      if (wa >= 0.95 || (wa > 0.2 && a.T > A.strength * (1 - wa))) {
        const why = nameLoss(c, a, A, this.hold);
        this.part(a, c.u);
        Body.snap(a);
        this.finish({ won: false, kind: 'cut', why, over: c.over });
      }
    }

    slide(c, a, b) {
      const creep = (p, q, k) => {
        const runs = Math.abs(k.reel) > STILL;
        return clamp(p + (runs ? k.reel * DT : 0) + (q - p) * near(DT, runs ? 1.2 : 0.5), 0, 125);
      };
      c.pa = creep(c.pa, c.qa, a);
      c.pb = creep(c.pb, c.qb, b);
      return false;
    }

    push(a, b) { return Math.min(beyond(a, b), beyond(b, a)); }

    shove(a, b, c) {
      const way = c.over ? 1 : -1;
      const lift = 0.35 * c.N * DT * way;
      const ex = -sin(a.beta);
      const ey = cos(a.beta);
      const press = -((a.vx - b.vx) * ex + (a.vy - b.vy) * ey) * way;
      const grip = press > 0 ? (1 - exp(-(1.2 + 1.6 * c.N) * DT)) * press * way * 0.5 : 0;
      a.vx += (lift * c.u + grip) * ex;
      a.vy += (lift * c.u + grip) * ey;
      b.vx -= (lift * c.v + grip) * ex;
      b.vy -= (lift * c.v + grip) * ey;
    }

    tip(k) { k.turn += 5.5 * DT; }

    cut(b, c) {
      this.part(b, c.v);
      Body.snap(b);
      b.vx += 1.2;
      const name = nameCut(this.work);
      this.note(`how_${name.how}`, c.x, c.y);
      this.finish({ won: true, kind: 'cut', over: c.over, ...name });
    }

    finish(result) {
      if (this.over) return;
      this.over = { ...result, t: 0 };
      this.touching = null;
      if (result.won) {
        this.score = 1;
        if (this.best > 0 && this.streak + 1 > this.best) this.passed = { t: 0 };
      }
      this.say('end', this.over);
    }

    watch(k, r) {
      if (k.state !== 'fly') {
        if (k.why === 'snap') this.part(k, k.scar > 0.1 ? 1 - k.scarAt / k.d : 0.62);
        this.finish({ won: false, kind: k.why, why: k.why === 'snap' && k.scar > 0.25 ? 'scar' : k.why });
        return;
      }
      if (!(this.lift < 2) && this.fallen(k)) {
        this.part(k, 0.9);
        this.shatter(k, { x: k.x, y: this.floor(k) });
        this.finish({ won: false, kind: 'roof', why: 'roof' });
        return;
      }
      if (r) this.other(r);
    }

    fallen(k) { return k.y < this.floor(k) + 1.2; }

    other(r) {
      const m = r.mind;
      if (r.state === 'fly' && m.plan !== 'rise' && r.y < 2) { r.state = 'free'; r.why = 'roof'; r.since = 0; }
      if (r.state !== 'fly' && r.why === 'snap' && r.scar > 0.25) {
        const name = nameCut(this.work);
        this.part(r, 1 - r.scarAt / r.d);
        this.note(`how_${name.how}`, r.x, r.y - 5);
        this.finish({ won: true, kind: 'cut', over: this.work.over, late: true, ...name });
        return;
      }
      if (r.state !== 'fly') {
        this.part(r, r.why === 'snap' && r.scar > 0.1 ? 1 - r.scarAt / r.d : 0.6);
        this.note(`fell_${r.why}`, r.x, r.y);
        this.finish({ won: true, kind: r.why, how: '', hand: '' });
        return;
      }
      if (m.waited > 100) { this.finish({ won: false, draw: true, kind: 'left', why: 'idle' }); return; }
      if (m.plan !== 'rise' && !m.guide && m.t - (m.last || 0) > (m.t > (m.patience || 270) ? 5 : 84)) r.leaving = DT;
      if (r.leaving) this.finish({ won: false, draw: true, kind: 'left', why: 'left' });
    }

    floor(k) { return this.ground(k.x); }

    after(k, r) {
      this.over.t += DT / SLOW;
      if (r && r.leaving && !r.gone) { r.leaving += DT; if (r.leaving > 2.4) r.gone = true; }
      if (r && r.state !== 'fly' && !r.gone && (r.since > 3.4 || r.y < 0)) this.shatter(r);
      if (this.over.won || k.gone || this.over.draw) return;
      if (this.over.t > 1.9 || k.y < this.floor(k) + 1) {
        if (this.over.kind === 'wrap') this.part(k, 0.9);
        this.shatter(k);
      }
    }
  }

  const REACH = 50;
  const WIDE = 18;
  const NEAR = 46;
  const SEAT = 26;
  const APART = 12;

  class Rear extends Fight {
    get view() { return 'rear'; }

    get snag() { return 16; }

    get edge() { return this.style === 'learner' ? 1.8 : 1.15; }

    get might() { return this.touching && this.touching.over ? 0.28 : 0.55; }

    first(m) { return m.natural; }

    above() { return this.me.y >= this.rival.y; }

    nosedive(k) { return k.vy < -3 && k.y < 26; }

    dives(k) { return k.reel < 0 && k.vy < -4 && k.held < 0.95 && !(k.tipped > this.t) && k.y > (k === this.me ? this.rival : this.me).y; }

    set(o) {
      const r = random(this.seed ^ 0x5bd1);
      this.far = 10.6 + 4.4 * r();
      this.free = 0;
      this.way = r() < 0.5 ? -1 : 1;
      this.span = WINDOW.rear;
      this.me = this.flyer({ ...this.kit, seed: this.seed }, 0, [-this.way * 6, SEAT + (this.upwind ? 9 : -1)], o.crossed ? [this.way * 14, this.upwind ? 33 : 27] : null, 44);
      this.goal = this.me.goal;
      this.rival = null;
      if (o.foe !== null) this.enter(o.foe || {}, !!o.crossed);
    }

    enter(foe, crossed = false) {
      const s = STYLES[foe.style || this.style];
      const hand = this.way * APART;
      const seat = foe.seat || [hand + this.way * 2, SEAT + 4];
      this.rival = this.flyer({ kite: foe.kite || s.kite, thread: foe.thread || s.thread, tone: s.tone, seed: this.seed + 91 }, hand, seat, crossed ? [hand - this.way * 5, 30] : null, 43);
      this.brief(s, foe, { len: RISE }, crossed);
    }

    flyer(kit, hand, seat, at, L) {
      const k = this.add({ ...Body.fresh({ ...kit, ax: hand, ay: 0, L: 3, longest: 74 }), h: 0, v: 0, w: 0, dir: 1, seat, basis: { c: [0, 1], s: [1, 0], n: [0, -0.3] } }, big(kit.kite) * 1.15);
      k.L = L;
      k.goal = { len: RISE };
      if (at) { k.x = at[0]; k.y = at[1]; k.v = 1; this.face(k); } else this.waitInHand(k, hand ? 2.1 : 0);
      k.px = k.x;
      k.py = k.y;
      return k;
    }

    aim(snap) {
      const [w, h] = this.span;
      this.cam.x += (clamp(this.me.x * 0.3, -6, 6) - w / 2 - this.cam.x) * Math.min(1, snap);
      this.rest += ((this.held ? 0.56 : 0.18) - this.rest) * Math.min(1, snap * 1.2);
      this.cam.y = -h * this.rest;
    }

    waitInHand(k, late = 0) {
      const v = this.vt + late;
      k.x = k.ax + 1.6;
      k.y = 4.6 + sin(v * 2) * 0.12;
      k.h = 0.12 * sin(v * 1.4);
      k.load = 1;
      this.breeze(k);
      this.face(k);
    }

    breeze(k) {
      const W = this.gale || (this.gale = {});
      this.wind.at(0, Math.max(3, k.y), this.t, W);
      k.wx = W.x;
      k.gust = W.gust;
      return W.x;
    }

    face(k) {
      const c = cos(k.h);
      const s = sin(k.h);
      k.basis.c = [s, c];
      k.basis.s = [c, -s];
      k.roll = k.h;
      k.beta = atan2(k.y - k.ay, k.x - k.ax);
      k.d = k.L * 0.985;
    }

    raise(k, t, goal) {
      const p = ease.inOut(clamp(t / goal.len));
      const x = k.ax + 1.6;
      k.x = lerp(x, k.seat[0], p);
      k.y = lerp(4.6, k.seat[1], p);
      k.h = 0.1 * sin(this.vt * 2.2 + k.ax);
      k.load += (3 - k.load) * near(DT, 0.4);
      k.T = 3;
      k.full = 1;
      this.breeze(k);
      this.face(k);
      if (t < goal.len) return false;
      k.v = 1;
      return true;
    }

    move(k, hold) {
      k.since += DT;
      const wind = this.breeze(k);
      if (k.state !== 'fly') { this.fall(k); return; }
      const S = KITES[k.kite];
      const N = THREADS[k.thread];
      const dx = k.x - k.ax;
      const rho = clamp((dx * dx + k.y * k.y) / (REACH * REACH));
      const power = Math.sqrt(1 - rho) * (rho > 0.9 ? 1 - (rho - 0.9) * 8 : 1);
      const taut = hold || k.pinch || k.fixed;
      if (hold && !k.hold) k.held = 0;
      if (!taut && k.taut) {
        const side = dx > 2 ? -1 : dx < -2 ? 1 : -k.dir;
        k.dir = Math.abs(k.h) > 0.35 ? -Math.sign(k.h) : side;
        k.idle = 0;
      }
      k.hold = hold;
      k.taut = taut;
      if (hold) k.held += DT;
      if (!taut) k.idle += DT;

      const { HAND } = Body;
      const grab = Math.min(HAND.grab, N.strength);
      const reach = clamp((k.L - 15) / 27, 0, 3);
      let want = 0;
      if (hold) want = -(HAND.reelIn + HAND.tug * exp(-k.held / HAND.fade)) * clamp((1.15 - k.T / grab) * 1.6) * clamp(pow(reach, 1.5), 0.08, 1.45);
      else if (!taut) want = Math.min(HAND.reelOut, Math.max(0, k.T - HAND.brake) / HAND.give) * clamp(1.1 - (k.L - 44) / 40, 0.4, 1.3) * lerp(clamp((52 - k.L) / 8, 0.15, 1), 1, smooth(clamp((k.idle - 0.35) / 0.8)));
      k.reel += (want - k.reel) * near(DT, want < 0 ? 0.14 : 0.18);
      if (!k.tied) {
        k.L += k.reel * DT;
        if (k.L < 8) { k.L = 8; k.reel = Math.max(0, k.reel); }
        if (k.L > k.longest) { k.L = k.longest; k.reel = Math.min(0, k.reel); }
      }

      const nimble = k.nimble = pow(S.flick / Math.sqrt(S.steady + Body.tailOf(k) * 0.12) / 1.286, 0.45);
      const inn = Math.max(0, -k.reel);
      const run = Math.max(0, k.reel);
      const vr = Math.max(0, wind * power - run) * (taut ? 1 : 0.4) + inn;
      k.full += ((taut ? 1 : 0.08) - k.full) * near(DT, taut ? 0.09 : 0.16);
      const down = Math.max(0, -cos(k.h));
      const goal = taut ? 1.55 * vr * clamp(power * 1.6) + 2 * down : 1.1 + 1.6 * down;
      k.v += (goal - k.v) * near(DT, taut ? 0.32 : 0.42);
      const loaded = k.tied || taut ? 0 : smooth(clamp((k.idle * nimble - 1) / 0.9)) * (k.L > k.longest - 0.5 ? 1 : clamp(k.reel / 0.6));
      const spin = 3.2 * nimble * (1 - k.full) * k.dir * (1 - loaded);
      const settle = taut ? -(0.35 * clamp(1 - k.full) + 0.25 * Math.max(0, S.steady - 0.8)) * sin(k.h) : -1.6 * sin(k.h) * loaded;
      k.w += (spin + settle + noise(k.seed + 3, this.t * 0.8) * 0.12 - k.w) * near(DT, 0.12);
      k.h = turn(k.h + k.w * DT);
      const sink = (taut ? 0.25 : lerp(1.05, 0.55, loaded)) + (rho > 0.92 ? 3 : 0);
      const scale = NEAR / Math.max(18, k.L);
      k.vx = k.v * sin(k.h) * scale - Math.sign(k.x) * Math.max(0, Math.abs(k.x) - WIDE) * 1.1;
      k.vy = (k.v * cos(k.h) - sink) * scale;
      k.x += k.vx * DT;
      k.y += k.vy * DT;

      const air = wind * power + inn - run;
      const cloth = 0.73 / (1 + k.load / S.flex);
      const pull = 0.5 * this.wind.density * S.area * cloth * (air * air + (taut ? 0.5 * k.v * k.v : 0));
      k.T += (pull - k.T) * near(DT, 0.08);
      k.load += (k.T - k.load) * near(DT, 0.13);
      const part = k.T / Body.limit(k);
      k.strain = clamp(k.strain + (part > 0.8 ? (part - 0.8) * 1.9 : -0.5) * DT);
      if (k.strain >= 1 || part > 1.6) { k.state = 'free'; k.why = 'snap'; k.since = 0; }
      this.face(k);
    }

    fall(k) {
      k.vx += (this.way * 1.2 + sin(k.since * 2.1) * 2.2 - k.vx) * near(DT, 1);
      k.vy += (-1.9 + sin(k.since * 2.6) * 0.9 - k.vy) * near(DT, 0.8);
      k.x += k.vx * DT;
      k.y += k.vy * DT;
      k.w += ((k.w < 0 ? -1 : 1) * 1.8 - k.w) * near(DT, 1);
      k.h = turn(k.h + k.w * DT);
      k.T = 0;
      k.load *= exp(-DT / 0.1);
      k.strain = 0;
      k.full = 0.4;
      this.face(k);
    }

    steer(k, x, y, wide = 0.45) {
      if (Math.abs(turn(atan2(x - k.x, y - k.y) - k.h - k.w * 0.25)) < wide) return true;
      if (k.tug > this.t) return true;
      if (k.taut || k.idle * k.nimble < 1.15) return false;
      k.tug = this.t + 0.4;
      return true;
    }

    idle(k) {
      k.pinch = false;
      return k.load < Body.limit(k) * 0.6 && this.steer(k, k.seat[0], k.seat[1], 0.7);
    }

    think(k) {
      const m = k.mind;
      const a = this.me;
      m.t += DT;
      m.since += DT;
      if (m.guide) return m.guide(this, k, m);
      const c = this.touching;
      const of = (pair) => lerp(pair[0], pair[1], m.hard);
      const press = m.side > 0;
      k.fixed = false;
      if (k.load > Body.limit(k) * 0.72 || k.strain > 0.4) return false;
      if (k.y < 14) return this.steer(k, k.x * 0.8, 40, 0.8);
      if (k.y < 21 && cos(k.h) < -0.1 && !m.dove) return false;
      const seat = [k.seat[0] + (m.move === 'late' ? this.way * 5 : 0) + 2.4 * noise(this.seed + 31, m.t * 0.17 + m.sway), k.seat[1] + (m.move === 'dive' ? 8 : m.pause ? -5 : 0) + 2 * noise(this.seed + 37, m.t * 0.21)];
      if (m.move === 'none') { if (c) { k.fixed = true; return false; } return this.steer(k, seat[0], seat[1], 0.6); }

      if (c && m.plan !== 'fight' && m.plan !== 'back') { this.plan(m, 'fight'); m.dove = m.move === 'dive' && cos(k.h) < 0; }
      if (!c && m.plan === 'fight' && m.since > 0.5) this.plan(m, 'back');

      if (m.plan === 'fight') {
        const lazy = m.dove || m.struck ? 0 : lerp(1.5, 0.35, m.hard);
        if (m.since < lazy) { k.fixed = true; return false; }
        const { coat } = THREADS[k.thread];
        if (k.L > 68 || k.L < 26 || (c && coat > 0 && c.pb > coat - 2) || m.since > (press ? 4.4 : 11)) { this.plan(m, 'back'); return false; }
        if (m.dove) { if (k.y < 17) this.plan(m, 'back'); return k.y >= 17; }
        if (!press) return false;
        if ((a.x - k.x) * this.way > 13) { this.plan(m, 'back'); return false; }
        if (k.y < 15 && cos(k.h) < 0) return false;
        if (m.pulse) { const at = (m.since - lazy) % (m.pulse[0] + m.pulse[1]); k.fixed = at >= m.pulse[0]; return at < m.pulse[0]; }
        return true;
      }

      if (m.plan === 'strike') {
        m.struck = true;
        if (m.since > 8) this.plan(m, 'back');
        if (m.pause && m.since < m.pause) { k.fixed = true; return false; }
        return this.steer(k, a.x - this.way * 7, m.natural < 0 ? a.y + 5 : Math.max(16, a.y - 7), 0.45);
      }

      m.struck = false;
      m.dove = false;
      if (m.plan === 'back') {
        if (!c && m.since > 1.8) this.plan(m, 'stalk');
        return this.steer(k, k.ax + this.way * 10, SEAT, 0.6);
      }
      if (m.since > of(m.stalk) * m.turn && k.y > (m.move === 'dive' ? 28 : 16)) {
        m.turn = lerp(0.7, 1.35, this.rnd());
        this.plan(m, 'strike');
      }
      m.dead = m.feigns && m.since > 1.5 && m.plan === 'stalk' && k.y > 20;
      if (m.dead) return false;
      return this.steer(k, seat[0], seat[1], 0.6);
    }

    firm(k, want) { return want; }

    thread(k, x, y, n, out = []) {
      out.length = 0;
      const c = this.touching;
      const at = c ? (k === this.me ? c.u : c.v) : 1;
      const px = c ? c.x : x;
      const py = c ? c.y : y;
      const bow = (0.6 + 2.2 * (1 - k.full)) * (c ? 0.3 : 1);
      const lean = (x > k.ax ? 1 : -1) * bow * 1.4;
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const low = u <= at;
        const p = low ? u / at : (u - at) / (1 - at);
        const sag = p * (1 - p) * (low ? at : 1 - at);
        out.push((low ? lerp(k.ax, px, p) : lerp(px, x, p)) + lean * sag, (low ? py * p : lerp(py, y, p)) - bow * 2 * sag);
      }
      return out;
    }

    cross() {
      if (this.t < this.free) return null;
      const { me: a, rival: b } = this;
      const h = b.ax - a.ax;
      const ax = a.x - a.ax;
      const bx = b.x - b.ax;
      const det = ax * b.y - a.y * bx;
      if (Math.abs(det) < 1e-9) return null;
      const u = (h * b.y) / det;
      const v = (h * a.y) / det;
      if (u < 0.04 || u > 1 || v < 0.04 || v > 1) return null;
      return { x: a.ax + ax * u, y: a.y * u, u, v };
    }

    slide(c, a, b) {
      const creep = (p, q, was, u, k) => clamp(p + k.reel * DT - (u - was) * k.L + (q - p) * near(DT, 6), 0, 125);
      c.pa = creep(c.pa, c.qa, c.ua ?? c.u, c.u, a);
      c.pb = creep(c.pb, c.qb, c.ub ?? c.v, c.v, b);
      c.ua = c.u;
      c.ub = c.v;
      if (c.pa > 0.2 && c.pb > 0.2) return false;
      this.touching = null;
      this.free = this.t + 1.4;
      this.say('clear', c);
      return true;
    }

    push(a, b) { return Math.min(5, beyond(a, b), beyond(b, a)); }

    shove() { return this; }

    tip(k) {
      k.w += 5.5 * DT;
      k.y -= 2.6 * DT;
    }

    floor() { return 0; }

    fallen(k) { return k.y < 2.2; }
  }

  const PLANS = {
    up: { goal: 32, unit: 'm', roof: 'up', kit: { kite: 'diamond', thread: 'plain', ribbon: 2.5 }, rise: { L: 13, beta: 46, len: 3.6 }, alone: true },
    hold: { goal: 10, unit: 's', roof: 'up', kit: { kite: 'diamond', thread: 'nine', ribbon: 2 }, alone: true, ring: { x: 23, y: 33, r: 8.5 } },
    turn: { goal: 3, rear: true, alone: true },
    save: { goal: 3, roof: 'up', alone: true },
    touch: { goal: 4, rear: true },
    pull: { goal: 2, roof: 'down', foe: { style: 'learner', shy: false } },
    release: { goal: 2, roof: 'up', foe: { style: 'learner', shy: false } },
    alive: { goal: 4, roof: 'down', foe: { style: 'floater', kite: 'diamond', thread: 'plain', hard: 0.1, stalk: [3, 3] } }
  };
  const LENT = { kite: 'diamond', thread: 'nine' };

  const lesson = (Base) => class extends Base {
    constructor(o) {
      const p = PLANS[o.lesson];
      const { ribbon = 0, ...kit } = p.kit || LENT;
      super({ rough: Base === Rear ? 0.5 : 1, ...o, build: 0, season: 'winter', roof: p.roof || 'up', kit, hard: 0, foe: p.alone ? null : p.foe || { shy: false }, goal: p.rise, best: 0 });
      this.mode = 'lesson';
      this.lesson = o.lesson;
      this.goalOf = p;
      this.done = 0;
      this.lit = 0;
      this.calm = 0;
      this.next = 4.2;
      this.wait = 0;
      this.me.ribbon = ribbon;
      this.me.calm = o.lesson === 'hold' || o.lesson === 'alive' || o.lesson === 'up';
      if (p.ring) this.ring = { ...p.ring, x: p.ring.x + this.me.ax, y: p.ring.y + this.me.ay - HAND_UP };
      this.start();
    }

    get edge() { return 1.9; }

    start() { return this; }

    gain(n = 1) {
      if (this.over) return;
      this.done += n;
      if (this.done >= this.goalOf.goal - 1e-6) {
        this.done = this.goalOf.goal;
        this.ring = null;
        this.call = '';
        this.finish({ won: true, kind: 'lesson', how: '', hand: '' });
        this.passed = { t: 0 };
      }
    }

    cut(b, c) {
      const { how } = nameCut(this.work);
      this.part(b, c.v);
      Body.snap(b);
      this.note(`how_${how}`, c.x, c.y);
      this.touching = null;
      if (this.lesson !== 'alive' || this.done >= 3) this.gain();
      this.wait = 2.6;
    }

    other(r) {
      if (r.state === 'fly') { if (r.mind.plan !== 'rise' && r.y < 2) { r.state = 'free'; r.why = 'roof'; r.since = 0; this.wait = 2.6; } return; }
      if (!r.gone && (r.since > 3.4 || r.y < 0)) this.shatter(r);
      this.wait -= DT;
      if (this.wait > 0 || !r.gone) return;
      this.kites = this.kites.filter((k) => k !== r);
      Object.assign(this.work, { t: 0, pull: 0, run: 0, dive: 0, pulls: 0, tight: 0 });
      this.enter({ ...this.goalOf.foe, L: clamp(this.me.L + 3, 32, 45) });
    }
  };

  class Lesson extends lesson(Fight) {
    start() { this.long = this.pace < 2 ? 16 : 28; }

    go() {
      super.go();
      if (this.lesson !== 'hold') return;
      const { len } = this.goal;
      this.wind.list = [{ at: len + this.long * 0.2, len: 6, size: 0.32 }, { at: len + this.long * 0.58, len: 6, size: -0.36 }];
      this.wind.until = Infinity;
    }

    watch(k, r) {
      super.watch(k, r);
      if (this.over || this.lift !== undefined) return;
      if (this.lesson === 'up') {
        k.longest = this.strokes > 2 ? 74 : 16 + 9 * this.strokes;
        if (k.y - k.ay > this.done) this.gain(k.y - k.ay - this.done);
      }
      if (this.lesson === 'hold') {
        const { ring } = this;
        const inside = hypot(k.x - ring.x, k.y - ring.y) < ring.r;
        this.lit += ((inside ? 1 : 0) - this.lit) * near(DT, 0.3);
        if (inside) this.gain((DT * this.goalOf.goal) / this.long);
      }
      if (this.lesson === 'save') this.plunge(k);
    }

    plunge(k) {
      const flat = cos(k.roll);
      if (!this.diving) {
        this.calm = flat > 0.8 && k.y > 31 ? this.calm + DT : 0;
        if (this.calm > this.next) {
          this.next = lerp(2.6, 8, this.rnd());
          this.diving = { t: 0, pulled: 0, held: this.hold, len: lerp(0.4, 1, this.rnd()) * this.pace };
          this.calm = 0;
          k.roll = 2.75;
          k.turn = 0.4;
          k.vy -= 1.2;
          k.vx += 1.5;
          this.note('nose_down', k.x, k.y + 2);
          this.say('dive');
        }
        return;
      }
      const d = this.diving;
      d.t += DT;
      if (d.t < d.len) { k.turn = 0; k.roll += (2.75 - k.roll) * near(DT, 0.1); }
      const press = this.hold && !d.held;
      d.held = this.hold;
      if (this.hold && flat < 0.3) {
        k.turn *= exp(-6 * DT);
        d.pulled += DT;
        if ((press && d.t > 0) || d.pulled > 0.4 * this.pace) d.spoilt = true;
      }
      if (d.t > 0.8 && flat > 0.75 && press) d.up = true;
      if (d.up && this.hold && k.vy > 0) {
        this.diving = null;
        this.note(d.spoilt ? 'spoilt' : 'saved', k.x, k.y + 3);
        if (d.spoilt) this.done = 0; else this.gain();
      }
    }

    say(type, data) {
      super.say(type, data);
      if (type === 'clear' && this.lesson === 'alive' && data.t > 0.7 && !this.over && this.done < 3) {
        this.gain();
        this.note('clear', this.me.x, this.me.y + 3);
      }
    }
  }

  class RearLesson extends lesson(Rear) {
    start() {
      this.me.tied = true;
      this.me.L = NEAR;
      this.me.seat = [this.lesson === 'touch' ? -9 : 0, SEAT];
      this.goal.len = 5;
      this.marks = [[-16, 25, 'left'], [16, 25, 'right'], [0, 39, 'up']];
      this.seats = [[4, 24], [9, 29], [2, 27], [7, 23], [5, 30]];
      this.spot = 0;
      this.quiet = 9;
      this.mark();
    }

    set(o) {
      super.set(o);
      this.way = 1;
      if (this.rival) { this.kites = [this.me]; this.enter({ style: 'learner', shy: false, seat: [4, 24] }); }
    }

    go() {
      super.go();
      if (this.rival) this.rival.mind.t = 0;
    }

    mark() {
      const m = this.lesson === 'turn' ? this.marks[this.done] : null;
      this.ring = m ? { x: m[0], y: m[1], r: 5 } : null;
      this.call = m ? `go_${m[2]}` : this.lesson === 'touch' ? `touch_${this.spot % 2 ? 'under' : 'top'}` : '';
    }

    drive(r) {
      if (r.mind.plan === 'rise') {
        r.mind.t += DT;
        if (this.raise(r, r.mind.t, { len: 5 })) this.plan(r.mind, 'stalk');
        return;
      }
      const [x, y] = this.seats[this.spot % this.seats.length];
      const p = near(DT, 1.6);
      r.x += (x + 1.4 * noise(5, this.t * 0.2) - r.x) * p;
      r.y += (y + 1.1 * noise(9, this.t * 0.24) - r.y) * p;
      r.h = 0.16 * noise(13, this.t * 0.4);
      r.load = 2.6;
      this.breeze(r);
      this.face(r);
    }

    meet() {
      const r = this.rival;
      if (!r || this.over || this.lift !== undefined || this.me.gone) { this.touching = null; return; }
      const was = this.touching;
      const c = this.cross();
      if (!c) { this.touching = null; this.quiet = was ? 0 : this.quiet + DT; return; }
      this.touching = { ...c, t: was ? was.t + DT : 0, heat: 2, N: 0.6, slip: 0, over: this.me.y >= r.y };
      if (was || this.quiet < 1.2) return;
      const top = this.touching.over;
      const right = top === (this.call === 'touch_top');
      this.note(`${right ? 'hit' : 'was'}_${top ? 'top' : 'under'}`, c.x, c.y);
      this.say('cross', top ? 'over' : 'under');
      if (right) { this.spot++; this.gain(); if (!this.over) this.mark(); }
    }

    saw() { return this; }

    other() { return this; }

    watch(k, r) {
      super.watch(k, r);
      const { ring } = this;
      if (this.over || this.lift !== undefined || !ring || hypot(k.x - ring.x, k.y - ring.y) >= ring.r) return;
      this.note(`got_${this.marks[this.done][2]}`, ring.x, ring.y);
      this.gain();
      if (!this.over) this.mark();
    }
  }

  function make(o = {}) {
    if (o.climb) return new Climb(o);
    if (o.lesson) return PLANS[o.lesson].rear ? new RearLesson(o) : new Lesson(o);
    return o.view === 'rear' ? new Rear(o) : new Fight(o);
  }

  function steadyHint() {
    let shown = '';
    let left = 0;
    return {
      clear() { shown = ''; left = 0; },
      say(text, real, rush, hold) {
        left -= real;
        if (text !== shown && (rush || left <= 0)) { shown = text; left = text ? hold : 0; }
        return shown;
      }
    };
  }

  window.WindModel = { PACE, DT, WINDOW, PLANS, Fight, Rear, Climb, make, steadyHint, nameCut, nameLoss };
})();
