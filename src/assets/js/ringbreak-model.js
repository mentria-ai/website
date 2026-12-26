(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180;
  const SIZE = { face: 96, band: 4.6, ball: 3, hub: 9, edge: 107, token: 5.6, late: 5 };
  const RULE = {
    speed: 92, speedUp: 4, speedTop: 112, late: 0.3,
    arc: 56, arcDown: 2, arcLeast: 46,
    calm: 11, creep: 1, creepTop: 16, turnUp: 0.02, turnTop: 2.1, toughUp: 0.02, toughTop: 0.36,
    aim: 50, aimLeast: 2.5,
    rally: 0.006, rallyTop: 1.2, soft: 0.55, softUp: 0.09,
    lives: 3, balls: 4,
    wait: 6, aid: 5, aidUp: 3, aidTop: 15, steep: 55,
    wide: 1.45, wideFor: 14,
    holdBrick: 0.032, holdLast: 0.12, holdArc: 0.012,
    drag: 0.35, token: 30, keys: 4.3,
    point: 10, tough: 25, chainTop: 5, clear: 100
  };
  const TIME = { build: 1.15, serve: 0.26, lost: 1.05, clear: 1.75, over: 1.35 };

  const LEVELS = [
    { rings: [
      { r: [46, 54], turn: 9, hue: 'cyan', map: 'oooo.oowo.oooo.' },
      { r: [36, 44], turn: -13, hue: 'pink', map: 'oooooooooooo' },
      { r: [26, 34], turn: 0, hue: 'cyan', map: 'oooooooo' }
    ] },
    { rings: [
      { r: [50, 58], turn: -10, hue: 'pink', map: 'oto.owo.oto.ooo.' },
      { r: [40, 48], turn: 14, hue: 'cyan', map: 'oooooosooooooo' },
      { r: [30, 38], turn: -18, hue: 'pink', map: 'oo.oo.oo.' },
      { r: [20, 28], turn: 0, hue: 'cyan', map: 'tttttt' }
    ] },
    { rings: [
      { r: [52, 60], turn: 17, hue: 'cyan', map: 'oooooosoooooo....' },
      { r: [42, 50], turn: -20, hue: 'pink', map: 'toooowoooot...' },
      { r: [32, 40], turn: 24, hue: 'cyan', map: 'ooosoooo...' },
      { r: [20, 28], turn: -12, hue: 'pink', map: 'tttttt' }
    ] },
    { rings: [
      { r: [54, 62], turn: 22, hue: 'pink', map: 'ooo..oso..owo..ooo..' },
      { r: [42, 50], turn: 0, hue: 'cyan', map: 'to.ot.to.ot.to.' },
      { r: [32, 40], turn: -26, hue: 'pink', map: 'oosoooooooo' },
      { r: [22, 30], turn: 14, hue: 'cyan', map: 'kokoko' }
    ] },
    { rings: [
      { r: [53, 61], turn: -12, hue: 'cyan', map: 'ootosoo...ootowoo...' },
      { r: [43, 51], turn: 18, hue: 'pink', map: 'ooooooo..ooooooo..' },
      { r: [33, 41], turn: -24, hue: 'cyan', map: 'ooosooowoooo' },
      { r: [20, 28], turn: 20, hue: 'pink', map: 'k.k.k.k.' }
    ] },
    { rings: [
      { r: [54, 61], turn: 20, hue: 'pink', map: 'otoo.osoo.otoo.owoo.' },
      { r: [45, 52], turn: -16, hue: 'cyan', map: 'oot.oot.oot.oot.' },
      { r: [36, 43], turn: 26, hue: 'pink', map: 'ooosooo.ooowooo.' },
      { r: [27, 34], turn: -30, hue: 'cyan', map: 'to.to.to.to.' },
      { r: [18, 25], turn: 12, hue: 'pink', map: 'k.k.k.' }
    ] }
  ];

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mod = (a, n) => ((a % n) + n) % n;
  const wrap = (a) => mod(a + Math.PI, TAU) - Math.PI;
  const smooth = (p) => { const q = clamp(p, 0, 1); return q * q * (3 - 2 * q); };

  function random(seed) {
    let a = seed;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const climb = (level) => Math.min(level - 1, 3) + Math.max(0, level - 4) * RULE.late;
  const past = (level) => Math.max(0, level - RULE.calm);
  const speedAt = (level) => Math.min(RULE.speedTop, RULE.speed + RULE.speedUp * climb(level)) + Math.min(RULE.creepTop, past(level) * RULE.creep);
  const arcAt = (level) => Math.max(RULE.arcLeast, RULE.arc - RULE.arcDown * climb(level));
  const tickOn = (mode, level) => mode === 'always' || (mode !== 'never' && level <= 3);

  const KIND = { o: [1, ''], w: [1, 'wide'], s: [1, 'split'], t: [2, ''], k: [3, ''] };

  class World {
    constructor(opts = {}) {
      this.say = opts.say || (() => {});
      this.levels = opts.levels || LEVELS;
      this.rnd = random(opts.seed || 7);
      this.arc = { a: Math.PI / 2, v: 0, w: 0, half: this.wantHalf(1, 0), want: null, owe: 0, dir: 0, push: 0 };
      this.score = 0;
      this.level = 1;
      this.lives = RULE.lives;
      this.idle = 0;
      this.id = 0;
      this.balls = [];
      this.tokens = [];
      this.rings = [];
      this.time = 0;
      this.spin = 0;
      this.wide = 0;
      this.phase = 'idle';
      this.t = 0;
    }

    wantHalf(level = this.level, wide = this.wide) {
      return arcAt(level) * RAD / 2 * (wide > 0 ? RULE.wide : 1);
    }

    turnOf(ring) { return ring.turn * RAD * this.spin; }

    left() { return this.rings.reduce((n, r) => n + r.live, 0); }

    enter(phase) { this.phase = phase; this.t = 0; }

    turnBy(rad) {
      this.arc.want = null;
      this.arc.owe += rad;
    }

    begin(level = 1, gentle = false) {
      this.gentle = gentle;
      this.score = 0;
      this.lives = RULE.lives;
      this.load(level);
      this.say('score', { score: 0 });
      this.say('lives', { lives: this.lives });
    }

    load(level) {
      this.level = level;
      const plan = this.levels[(level - 1) % this.levels.length];
      const lap = Math.floor((level - 1) / this.levels.length);
      const turn = Math.min(RULE.turnTop, 1 + lap * 0.12 + past(level) * RULE.turnUp);
      const extra = Math.min(RULE.toughTop, past(level) * RULE.toughUp);
      this.rings = plan.rings.map((p, k) => {
        const n = p.map.length;
        const slot = TAU / n;
        const mid = (p.r[0] + p.r[1]) / 2;
        const pad = 0.85 / mid;
        const ring = { k, r0: p.r[0], r1: p.r[1], mid, n, slot, pad, half: slot / 2 - pad, turn: p.turn * turn, hue: p.hue, a: p.a ?? -Math.PI / 2 - slot / 2, bricks: [], live: 0 };
        for (let i = 0; i < n; i++) {
          let ch = p.map[i];
          if (ch === 'o' && lap && ((i + k) % Math.max(3, 6 - lap) === 0 || ((i + k * 5) * 0.618034) % 1 < extra)) ch = 't';
          const [hp, gift] = KIND[ch] || [0, ''];
          const b = { i, ring, hp, max: hp, gift, at: (i + 0.5) * slot, seed: 1 + i * 37 + k * 911 + level * 131, hits: [] };
          ring.bricks.push(b);
          if (hp) ring.live++;
        }
        return ring;
      });
      this.balls = [];
      this.tokens = [];
      this.wide = 0;
      this.spin = 0;
      this.chain = 0;
      this.idle = 0;
      this.enter('build');
      this.say('level', { level });
    }

    resume(save) {
      this.score = save.score;
      this.lives = save.lives;
      this.load(save.level);
      if (save.hp) this.rings.forEach((ring, k) => {
        ring.a = save.a[k];
        ring.live = 0;
        ring.bricks.forEach((b, i) => {
          b.hp = Number(save.hp[k][i]) || 0;
          b.hits = Array.from({ length: b.hp ? b.max - b.hp : 0 }, () => ({ off: 0, face: 1, at: -9 }));
          if (b.hp) ring.live++;
        });
      });
      this.say('score', { score: this.score });
      this.say('lives', { lives: this.lives });
      if (save.balls) {
        this.balls = save.balls.map(([x, y, dx, dy, rally]) => ({ x, y, dx, dy, rally, hold: 0, stuck: false, age: 1, id: ++this.id }));
        this.wide = save.wide;
        this.arc.a = save.arc;
        this.arc.half = this.wantHalf();
        this.spin = 1;
        this.enter('play');
      }
      return true;
    }

    serve() {
      this.balls = [{ x: 0, y: 0, dx: 0, dy: -1, hold: 0, rally: 1, soft: this.gentle ? RULE.soft : 1, stuck: true, age: 0, id: ++this.id }];
      this.gentle = false;
      this.chain = 0;
      this.enter('serve');
      this.stick();
      this.say('serve', {});
    }

    stick() {
      const b = this.balls[0];
      const r = SIZE.face - SIZE.ball;
      b.x = Math.cos(this.arc.a) * r;
      b.y = Math.sin(this.arc.a) * r;
    }

    launch(lean) {
      if (this.phase !== 'serve' || this.t < TIME.serve) return false;
      const b = this.balls[0];
      const side = this.arc.v || (this.rnd() < 0.5 ? -1 : 1);
      const tilt = lean ?? clamp(Math.abs(this.arc.v) * 4, 8, 22) * Math.sign(side) * RAD;
      this.send(b, this.arc.a, tilt);
      b.stuck = false;
      b.age = 0;
      this.idle = 0;
      this.enter('play');
      this.say('launch', { ball: b, a: this.arc.a });
      return true;
    }

    send(b, a, tilt) {
      const c = Math.cos(tilt);
      const s = Math.sin(tilt);
      b.dx = -Math.cos(a) * c - Math.sin(a) * s;
      b.dy = -Math.sin(a) * c + Math.cos(a) * s;
    }

    speedOf(b) { return speedAt(this.level) * b.rally * (b.soft || 1) * (0.62 + 0.38 * smooth(b.age / 0.4)); }

    advance(dt) {
      if (!(dt > 0)) return;
      const n = Math.max(1, Math.ceil(dt * 240 - 1e-6));
      for (let i = 0; i < n; i++) this.step(dt / n);
    }

    step(h) {
      this.time += h;
      this.t += h;
      this.steer(h);
      const over = this.phase === 'over';
      const goal = over ? 0 : this.phase === 'build' ? smooth(this.t / TIME.build) : 1;
      this.spin = over ? Math.max(0, (1 - this.t / 1.2)) ** 2 * (this.spinAt ?? 1) : goal;
      for (const ring of this.rings) ring.a = wrap(ring.a + this.turnOf(ring) * h);
      if (this.phase === 'build') {
        if (this.t >= TIME.build) this.serve();
      } else if (this.phase === 'serve') {
        this.balls[0].age += h;
        this.stick();
      } else if (this.phase === 'play') {
        this.idle += h;
        for (const b of [...this.balls]) if (this.phase === 'play') this.move(b, h);
        if (this.wide > 0) {
          this.wide -= h;
          if (this.wide <= 0) this.say('narrow', {});
        }
      } else if (this.phase === 'lost') {
        if (this.t >= TIME.lost) this.serve();
      } else if (this.phase === 'clear') {
        this.home(this.t);
        if (this.t >= TIME.clear) this.load(this.level + 1);
      } else if (over && !this.ended && this.t >= TIME.over) {
        this.ended = true;
        this.say('ended', { score: this.score });
      }
      this.carry(h);
    }

    steer(h) {
      const arc = this.arc;
      const was = arc.a;
      if (this.phase !== 'over') {
        if (arc.dir) {
          arc.want = null;
          arc.owe = 0;
        }
        if (arc.want !== null || arc.owe) {
          const d = arc.want !== null ? wrap(arc.want - arc.a) : arc.owe;
          const by = Math.abs(d) < 1e-5 ? d : clamp(d * (1 - Math.exp(-h * 55)), -20 * h, 20 * h);
          arc.a = wrap(arc.a + by);
          if (arc.want === null) arc.owe -= by;
          arc.w = 0;
        } else {
          arc.w += (arc.dir * RULE.keys - arc.w) * (1 - Math.exp(-h * (arc.dir ? 15 : 26)));
          arc.a = wrap(arc.a + arc.w * h);
        }
      }
      arc.v += (wrap(arc.a - was) / h - arc.v) * (1 - Math.exp(-h * 30));
      if (Math.abs(arc.v) < 0.05) arc.v = 0;
      arc.half += (this.wantHalf() - arc.half) * (1 - Math.exp(-h * 9));
      arc.push *= Math.exp(-h * 22);
    }

    probe(x, y, reach, dx, dy, sp) {
      const r = Math.hypot(x, y);
      const th = Math.atan2(y, x);
      let best = null;
      for (const ring of this.rings) {
        if (!ring.live || r > ring.r1 + reach || r < ring.r0 - reach) continue;
        const local = mod(th - ring.a, TAU);
        const i = Math.floor(local / ring.slot);
        const w = this.turnOf(ring);
        for (let k = i - 1; k <= i + 1; k++) {
          const at = mod(k, ring.n);
          const brick = ring.bricks[at];
          if (!brick.hp) continue;
          const off = wrap(local - brick.at);
          const out = Math.abs(off) - ring.half;
          let nx;
          let ny;
          let d;
          let cr = clamp(r, ring.r0, ring.r1);
          let ca = th;
          const face = r > ring.mid ? 1 : -1;
          if (out > 0) {
            const side = Math.sign(off);
            const next = ring.bricks[mod(at + side, ring.n)];
            if (next.hp && (r > ring.r1 || r < ring.r0)) {
              nx = Math.cos(th) * face;
              ny = Math.sin(th) * face;
              d = r > ring.r1 ? r - ring.r1 : ring.r0 - r;
              if (out > ring.pad) continue;
            } else {
              ca = th - side * out;
              cr = clamp(r * Math.cos(out), ring.r0, ring.r1);
              const ex = x - Math.cos(ca) * cr;
              const ey = y - Math.sin(ca) * cr;
              d = Math.hypot(ex, ey);
              nx = ex / (d || 1);
              ny = ey / (d || 1);
            }
          } else if (cr === r) {
            const lat = -out * r;
            const rad = face > 0 ? ring.r1 - r : r - ring.r0;
            if (lat < rad) {
              const side = Math.sign(off) || 1;
              nx = -Math.sin(th) * side;
              ny = Math.cos(th) * side;
              d = -lat;
            } else {
              nx = Math.cos(th) * face;
              ny = Math.sin(th) * face;
              d = -rad;
            }
          } else {
            nx = Math.cos(th) * face;
            ny = Math.sin(th) * face;
            d = Math.abs(r - cr);
          }
          if (d >= reach || (best && d >= best.d)) continue;
          const cx = Math.cos(ca) * cr;
          const cy = Math.sin(ca) * cr;
          const sx = -w * cy;
          const sy = w * cx;
          if ((dx * sp - sx) * nx + (dy * sp - sy) * ny >= 0) continue;
          best = { ring, brick, d, nx, ny, cx, cy, sx, sy };
        }
      }
      return best;
    }

    move(b, h) {
      if (b.hold > 0) { b.hold -= h; return; }
      b.age += h;
      const sp = this.speedOf(b);
      b.x += b.dx * sp * h;
      b.y += b.dy * sp * h;
      const r = Math.hypot(b.x, b.y);

      if (r < SIZE.hub + SIZE.ball && b.x * b.dx + b.y * b.dy < 0) {
        const nx = b.x / r;
        const ny = b.y / r;
        const k = 2 * (b.dx * nx + b.dy * ny);
        b.dx -= k * nx;
        b.dy -= k * ny;
        b.x = nx * (SIZE.hub + SIZE.ball);
        b.y = ny * (SIZE.hub + SIZE.ball);
        this.say('hub', { x: nx * SIZE.hub, y: ny * SIZE.hub });
        return;
      }

      const hit = this.probe(b.x, b.y, SIZE.ball, b.dx, b.dy, sp);
      if (hit) { this.strike(b, hit, sp); return; }

      if (r + SIZE.ball < SIZE.face || b.x * b.dx + b.y * b.dy <= 0) return;
      const th = Math.atan2(b.y, b.x);
      const off = wrap(th - this.arc.a);
      const soft = (SIZE.ball * 0.9) / SIZE.face + 0.01;
      if (Math.abs(off) <= this.arc.half + soft) { this.bounce(b, th, off); return; }
      if (r > SIZE.face + SIZE.late) this.lose(b, th);
    }

    tilt(u) {
      const a = RULE.aim * (0.62 * u + 0.38 * u * u * u);
      return (u < 0 ? Math.min(a, -RULE.aimLeast) : Math.max(a, RULE.aimLeast)) * RAD;
    }

    aid() {
      return this.idle < RULE.wait ? 0 : Math.min(RULE.aidTop, RULE.aid + RULE.aidUp * (this.idle - RULE.wait)) * RAD;
    }

    help(b, th, tilt) {
      const most = this.aid();
      if (!most) return tilt;
      const ix = -Math.cos(th);
      const iy = -Math.sin(th);
      const sp = this.speedOf(b);
      const toward = (r, a) => {
        const vx = Math.cos(a) * r - b.x;
        const vy = Math.sin(a) * r - b.y;
        return { t: Math.atan2(vx * iy - vy * ix, vx * ix + vy * iy), far: Math.hypot(vx, vy) };
      };
      let best = null;
      for (const ring of this.rings) {
        if (!ring.live) continue;
        const w = this.turnOf(ring);
        for (const brick of ring.bricks) {
          if (!brick.hp) continue;
          let when = SIZE.face / sp;
          let mid;
          for (let i = 0; i < 3; i++) {
            mid = ring.a + brick.at + w * when;
            when = toward(ring.mid, mid).far / sp;
          }
          const one = toward(ring.mid, mid - ring.half * 0.6).t;
          const two = toward(ring.mid, mid + ring.half * 0.6).t;
          const aim = clamp(tilt, Math.min(one, two), Math.max(one, two));
          if (Math.abs(aim) > RULE.steep * RAD) continue;
          if (toward(ring.mid, mid).far > SIZE.face && Math.abs(Math.sin(aim)) * SIZE.face < SIZE.hub + SIZE.ball) continue;
          if (!best || Math.abs(aim - tilt) < Math.abs(best - tilt)) best = aim;
        }
      }
      return best === null ? tilt : tilt + clamp(best - tilt, -most, most);
    }

    bounce(b, th, off) {
      const u = clamp(off / this.arc.half, -1, 1);
      const r = SIZE.face - SIZE.ball;
      b.x = Math.cos(th) * r;
      b.y = Math.sin(th) * r;
      this.send(b, th, this.help(b, th, this.tilt(u)));
      b.rally = Math.min(RULE.rallyTop, b.rally + RULE.rally);
      if (b.soft < 1) b.soft = Math.min(1, b.soft + RULE.softUp);
      b.hold = RULE.holdArc;
      this.arc.push = 1;
      this.chain = 0;
      this.say('arc', { ball: b, a: th, u, x: Math.cos(th) * SIZE.face, y: Math.sin(th) * SIZE.face });
    }

    strike(b, hit, sp) {
      const { brick, ring, nx, ny, sx, sy } = hit;
      const inx = b.dx;
      const iny = b.dy;
      const rx = b.dx * sp - sx;
      const ry = b.dy * sp - sy;
      const k = 2 * (rx * nx + ry * ny);
      const vx = b.dx * sp - k * nx + sx * RULE.drag;
      const vy = b.dy * sp - k * ny + sy * RULE.drag;
      const v = Math.hypot(vx, vy) || 1;
      b.dx = vx / v;
      b.dy = vy / v;
      b.x += nx * (SIZE.ball - hit.d);
      b.y += ny * (SIZE.ball - hit.d);
      b.hold = RULE.holdBrick;
      this.idle = 0;
      const at = { brick, ring, ball: b, x: b.x - nx * SIZE.ball, y: b.y - ny * SIZE.ball, nx, ny, inx, iny };
      brick.hp--;
      if (brick.hp > 0) {
        const local = wrap(Math.atan2(at.y, at.x) - ring.a - brick.at);
        brick.hits.push({ off: local, face: Math.hypot(at.x, at.y) > ring.mid ? 1 : -1, at: this.time });
        this.say('crack', at);
        return;
      }
      ring.live--;
      this.chain = Math.min(RULE.chainTop, this.chain + 1);
      const gain = (brick.max > 1 ? RULE.tough * (brick.max - 1) : RULE.point) * this.chain;
      this.score += gain;
      const last = this.left() === 0;
      this.say('break', { ...at, gain, chain: this.chain, last });
      this.say('score', { score: this.score });
      if (last) { this.finish(at); return; }
      if (brick.gift) {
        const a = ring.a + brick.at;
        this.tokens.push({ kind: brick.gift, r: ring.mid, a, age: 0 });
      }
    }

    finish(at) {
      this.score += RULE.clear * this.level;
      for (const b of this.balls) {
        b.from = { r: Math.hypot(b.x, b.y), a: Math.atan2(b.y, b.x) };
        b.way = Math.sign(b.x * b.dy - b.y * b.dx) || 1;
      }
      const { lives } = this;
      this.lives = Math.min(RULE.lives, lives + 1);
      this.enter('clear');
      if (this.lives > lives) this.say('lives', { lives: this.lives });
      this.say('clear', { level: this.level, bonus: RULE.clear * this.level, at });
      this.say('score', { score: this.score });
    }

    home(t) {
      const p = clamp((t - RULE.holdLast) / 0.62, 0, 1);
      const q = p * p * (3 - 2 * p);
      for (const b of this.balls) {
        const r = b.from.r * (1 - q);
        const a = b.from.a + b.way * 1.5 * q;
        b.x = Math.cos(a) * r;
        b.y = Math.sin(a) * r;
        b.home = p;
      }
      if (p >= 1 && this.balls.length) {
        this.balls = [];
        this.say('home', {});
      }
    }

    lose(b, th) {
      this.balls = this.balls.filter((o) => o !== b);
      const last = !this.balls.length;
      if (last) {
        this.lives--;
        this.wide = 0;
      }
      this.say('lost', { ball: b, a: th, last, lives: this.lives, speed: this.speedOf(b) });
      if (!last) return;
      this.tokens.forEach((t) => this.say('fade', { token: t }));
      this.tokens = [];
      this.say('lives', { lives: this.lives });
      if (this.lives > 0) this.enter('lost');
      else {
        this.spinAt = this.spin;
        this.ended = false;
        this.enter('over');
        this.say('over', { a: th, score: this.score });
      }
    }

    carry(h) {
      for (const t of [...this.tokens]) {
        t.age += h;
        t.r += RULE.token * smooth(t.age / 0.5) * h;
        const off = Math.abs(wrap(t.a - this.arc.a));
        if (this.phase === 'play' && t.r + SIZE.token * 0.6 >= SIZE.face && t.r < SIZE.face + 6 && off <= this.arc.half + 0.05) {
          this.tokens = this.tokens.filter((o) => o !== t);
          this.take(t);
        } else if (t.r > SIZE.face + 8 || this.phase === 'clear') {
          this.tokens = this.tokens.filter((o) => o !== t);
          this.say('fade', { token: t });
        }
      }
    }

    take(t) {
      this.say('take', { token: t });
      if (t.kind === 'wide') {
        this.wide = RULE.wideFor;
        return;
      }
      const spread = 17 * RAD;
      for (const b of [...this.balls]) {
        if (this.balls.length >= RULE.balls) break;
        const a = Math.atan2(b.dy, b.dx);
        const twin = { ...b, id: ++this.id, dx: Math.cos(a + spread), dy: Math.sin(a + spread), hold: 0.05 };
        b.dx = Math.cos(a - spread);
        b.dy = Math.sin(a - spread);
        b.hold = 0.05;
        this.balls.push(twin);
        this.say('split', { ball: b, x: b.x, y: b.y });
      }
    }

    landing(b) {
      if (b.stuck || this.phase !== 'play') return null;
      let x = b.x;
      let y = b.y;
      for (let i = 0; i < 140; i++) {
        x += b.dx * 1.5;
        y += b.dy * 1.5;
        const r = Math.hypot(x, y);
        if (r >= SIZE.face - SIZE.ball) return { a: Math.atan2(y, x), far: i * 1.5 };
        if (r < SIZE.hub + SIZE.ball) return null;
        if (this.probe(x, y, SIZE.ball, b.dx, b.dy, 1e6)) return null;
      }
      return null;
    }
  }

  const MOST = 999;

  const round = (v, k) => Math.round(v * k) / k;

  function pack(world, fresh) {
    if (world.phase === 'idle' || world.phase === 'over') return null;
    let from = world;
    if (world.phase === 'clear' || !world.left()) {
      from = new World();
      from.load(world.level + 1);
    }
    const save = {
      v: 1, level: from.level, score: world.score, lives: world.lives, fresh: !!fresh,
      hp: from.rings.map((ring) => ring.bricks.map((b) => (b.max ? b.hp : '.')).join('')),
      a: from.rings.map((ring) => round(ring.a, 1e4))
    };
    if (world.phase !== 'play') return save;
    save.balls = world.balls.map((b) => [round(b.x, 1e4), round(b.y, 1e4), round(b.dx, 1e6), round(b.dy, 1e6), round(b.rally, 1e4)]);
    save.wide = round(Math.max(0, world.wide), 1e3);
    save.arc = round(world.arc.a, 1e4);
    return save;
  }

  const mark = (save) => JSON.stringify([save.level, save.score, save.lives, save.hp, save.balls || 0, save.wide || 0]);

  const untouched = (world) => world.level === 1 && !world.score && world.lives === RULE.lives
    && world.rings.every((ring) => ring.bricks.every((b) => b.hp === b.max));

  const whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const within = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
  const flies = (b) => Array.isArray(b) && b.length === 5 && b.every(Number.isFinite)
    && Math.hypot(b[0], b[1]) <= SIZE.face + SIZE.late + 1 && Math.abs(Math.hypot(b[2], b[3]) - 1) < 1e-3 && within(b[4], 1, RULE.rallyTop);

  function unpack(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    if (!whole(raw.level, 1, MOST) || !whole(raw.score, 0, 1e9) || !whole(raw.lives, 1, RULE.lives)) return null;
    const { hp, a, balls, wide, arc } = raw;
    const world = new World();
    world.load(raw.level);
    const { rings } = world;
    if (!Array.isArray(hp) || !Array.isArray(a) || hp.length !== rings.length || a.length !== rings.length || !a.every(Number.isFinite)) return null;
    const fits = rings.every((ring, k) => typeof hp[k] === 'string' && hp[k].length === ring.n && ring.bricks.every((b, i) => (b.max ? whole(Number(hp[k][i]), 0, b.max) && hp[k][i] !== '.' : hp[k][i] === '.')));
    if (!fits || !hp.some((row) => /[1-9]/.test(row))) return null;
    const save = { v: 1, level: raw.level, score: raw.score, lives: raw.lives, fresh: raw.fresh === true, hp: [...hp], a: [...a] };
    if (balls === undefined) return save;
    if (!Array.isArray(balls) || !whole(balls.length, 1, RULE.balls) || !balls.every(flies) || !within(wide, 0, RULE.wideFor) || !Number.isFinite(arc)) return null;
    return { ...save, balls: balls.map((b) => [...b]), wide, arc };
  }

  const progress = (raw) => (unpack(raw) ? raw.level * 1e10 + raw.score : -1);

  window.RingModel = { World, SIZE, RULE, TIME, LEVELS, TAU, RAD, clamp, mod, wrap, smooth, random, speedAt, arcAt, tickOn, pack, unpack, mark, untouched, progress };
})();
