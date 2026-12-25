(() => {
  'use strict';
  const { KITES, THREADS, SEASONS } = window.WindGear;
  const DT = 1 / 120;
  const TAU = Math.PI * 2;

  function exact() {
    const wide = new Float64Array(1);
    const part = new Uint32Array(wide.buffer);
    const TWO = new Float64Array(2046);
    TWO[1022] = 1;
    for (let i = 1023; i < 2046; i++) TWO[i] = TWO[i - 1] * 2;
    for (let i = 1021; i >= 0; i--) TWO[i] = TWO[i + 1] / 2;
    const HALF = 1.57079632673412561417;
    const REST = 6.07710050650619224932e-11;
    const LN = 6.93147180369123816490e-1;
    const LOW = 1.90821492927058770002e-10;
    const A = [3.33333333333329318027e-1, -1.99999999998764832476e-1, 1.42857142725034663711e-1, -1.11111104054623557880e-1, 9.09088713343650656196e-2, -7.69187620504482999495e-2, 6.66107313738753120669e-2, -5.83357013379057348645e-2, 4.97687799461593236017e-2, -3.65315727442169155270e-2, 1.62858201153657823623e-2];
    const AT = [[0.4636476090008061, 2.26987774529616870924e-17], [0.7853981633974483, 3.06161699786838301793e-17], [0.982793723247329, 1.39033110312309984516e-17], [1.5707963267948966, 6.12323399573676603587e-17]];

    const wave = (r) => { const z = r * r; return r + r * z * (-1.66666666666666324348e-1 + z * (8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 + z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10))))); };
    const crest = (r) => { const z = r * r; const h = 0.5 * z; const w = 1 - h; return w + ((1 - w) - h + z * z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 + z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 + z * -1.13596475577881948265e-11)))))); };
    const about = (x, quarter) => {
      const n = Math.round(x / 1.5707963267948966);
      const r = x - n * HALF - n * REST;
      const q = (((n + quarter) % 4) + 4) % 4;
      const v = q % 2 ? crest(r) : wave(r);
      return q > 1 ? -v : v;
    };
    const sin = (x) => about(x, 0);
    const cos = (x) => about(x, 1);

    const exp = (x) => {
      if (x < -700) return 0;
      if (x > 700) return Infinity;
      const n = Math.round(x * 1.44269504088896338700);
      const hi = x - n * LN;
      const lo = n * LOW;
      const r = hi - lo;
      const t = r * r;
      const c = r - t * (1.66666666666666019037e-1 + t * (-2.77777777770155933842e-3 + t * (6.61375632143793436117e-5 + t * (-1.65339022054652515390e-6 + t * 4.13813679705723846039e-8))));
      return (1 - ((lo - (r * c) / (2 - c)) - hi)) * TWO[n + 1022];
    };

    const log = (x) => {
      if (x <= 0) return -Infinity;
      wide[0] = x;
      let n = (part[1] >>> 20) - 1023;
      part[1] = (part[1] & 0xfffff) | 0x3ff00000;
      let m = wide[0];
      if (m > 1.4142135623730951) { m /= 2; n++; }
      const f = m - 1;
      const s = f / (2 + f);
      const z = s * s;
      const w = z * z;
      const R = w * (3.999999999940941908e-1 + w * (2.222219843214978396e-1 + w * 1.531383769920937332e-1)) + z * (6.666666666666735130e-1 + w * (2.857142874366239149e-1 + w * (1.818357216161805012e-1 + w * 1.479819860511658591e-1)));
      const h = 0.5 * f * f;
      return n * LN - ((h - (s * (h + R) + n * LOW)) - f);
    };

    const pow = (a, b) => (a <= 0 ? 0 : exp(b * log(a)));
    const cbrt = (x) => {
      if (x === 0) return 0;
      const a = Math.abs(x);
      const y = exp(log(a) / 3);
      const z = y - (y - a / (y * y)) / 3;
      return x < 0 ? -z : z;
    };
    const tanh = (x) => {
      const a = Math.abs(x);
      if (a > 22) return x < 0 ? -1 : 1;
      if (a < 0.0002) return x - (x * x * x) / 3;
      const e = exp(-2 * a);
      const v = (1 - e) / (1 + e);
      return x < 0 ? -v : v;
    };

    const flat = (x) => {
      const a = Math.abs(x);
      let id = -1;
      let r = a;
      if (a >= 2.4375) { id = 3; r = -1 / a; } else if (a >= 1.1875) { id = 2; r = (a - 1.5) / (1 + 1.5 * a); } else if (a >= 0.6875) { id = 1; r = (a - 1) / (a + 1); } else if (a >= 0.4375) { id = 0; r = (2 * a - 1) / (2 + a); }
      const z = r * r;
      const w = z * z;
      const s = z * (A[0] + w * (A[2] + w * (A[4] + w * (A[6] + w * (A[8] + w * A[10]))))) + w * (A[1] + w * (A[3] + w * (A[5] + w * (A[7] + w * A[9]))));
      const v = id < 0 ? r - r * s : AT[id][0] - ((r * s - AT[id][1]) - r);
      return x < 0 ? -v : v;
    };
    const atan2 = (y, x) => {
      if (x === 0) return y === 0 ? 0 : y > 0 ? Math.PI / 2 : -Math.PI / 2;
      const v = flat(y / x);
      return x > 0 ? v : y < 0 ? v - Math.PI : v + Math.PI;
    };
    const asin = (x) => (Math.abs(x) >= 1 ? (x > 0 ? Math.PI / 2 : -Math.PI / 2) : atan2(x, Math.sqrt((1 - x) * (1 + x))));
    const hypot = (x, y) => Math.sqrt(x * x + y * y);
    return { sin, cos, exp, log, pow, cbrt, tanh, atan2, asin, hypot };
  }

  const M = exact();
  const { sin, cos, exp, pow, cbrt, tanh, atan2, asin, hypot } = M;

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const smooth = (p) => p * p * (3 - 2 * p);
  const near = (dt, tau) => 1 - exp(-dt / tau);
  const turn = (a) => a - TAU * Math.round(a / TAU);

  function bezier(x1, y1, x2, y2) {
    const f = (a, b, s) => 3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s;
    const table = new Float64Array(65);
    for (let k = 1; k < 64; k++) {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (f(x1, x2, mid) < k / 64) lo = mid; else hi = mid;
      }
      table[k] = f(y1, y2, (lo + hi) / 2);
    }
    table[64] = 1;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      const i = Math.floor(x * 64);
      return lerp(table[i], table[i + 1], x * 64 - i);
    };
  }
  const ease = { out: bezier(0.18, 0.75, 0.3, 1), inOut: bezier(0.4, 0, 0.2, 1) };

  function random(seed) {
    let a = seed | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function seedOf(text) {
    let h = 2166136261;
    for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return h | 0;
  }

  function lattice(seed, i) {
    let h = Math.imul(i | 0, 374761393) ^ Math.imul(seed | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
  }

  function noise(seed, x) {
    const i = Math.floor(x);
    const u = x - i;
    const a = lattice(seed, i);
    const b = lattice(seed, i + 1);
    return a + (b - a) * u * u * u * (u * (u * 6 - 15) + 10);
  }

  const CARRY = 2.4;

  class Wind {
    constructor({ seed = 1, start = 8, script = null, rough = 1, ground = null, build = 0, season = 'winter' } = {}) {
      this.seed = seed;
      this.season = season;
      this.script = script;
      this.rough = rough;
      this.ground = ground;
      this.build = build;
      this.next = random(seed ^ 0x51ed27);
      this.list = script ? script.map((e) => ({ ...e })) : [];
      this.until = script ? Infinity : start;
    }

    get air() { return SEASONS[this.season]; }
    get base() { return this.air.wind; }
    get density() { return this.air.air || 1.2; }

    grown(t) {
      const a = this.air;
      return a.from ? lerp(a.from / a.wind, 1, clamp(t / a.grows)) : 1;
    }

    extend(to) {
      const a = this.air;
      while (this.until < to + 24) {
        const r = this.next;
        const grown = 1 + this.build * clamp(this.until / 180);
        const lull = r() < a.lull;
        const at = this.until + lerp(a.every[0], a.every[1], r()) / grown;
        const len = lull ? lerp(3.8, 6.2, r()) : lerp(3.4, 6, r());
        const size = (lull ? -lerp(0.42, 0.72, r()) : lerp(0.3, 0.5, r())) * lerp(1, grown, 0.45);
        this.list.push({ at, len, size: clamp(size, -0.86, 0.85) });
        this.until = at + len;
      }
    }

    swell(when) {
      this.extend(when);
      let sum = 0;
      for (let i = this.list.length - 1; i >= 0; i--) {
        const e = this.list[i];
        if (when > e.at + e.len) { if (i < this.list.length - 8) break; continue; }
        if (when <= e.at) continue;
        const u = (when - e.at) / e.len;
        const s = sin(Math.PI * clamp(Math.min(u / 0.62, 1) * 0.5 + clamp((u - 0.62) / 0.38) * 0.5));
        sum += e.size * s * s;
      }
      return sum;
    }

    mean(h) { return this.base * pow(clamp(h, 1.5, 2000) / 10, this.air.shear); }

    at(x, y, t, out) {
      const a = this.air;
      const base = this.mean(y) * this.grown(t);
      const lag = t - x / (this.base * CARRY);
      const size = this.script ? 1 : a.gust;
      const gust = Math.max(-0.92, this.swell(lag) * size);
      const h = Math.max(0, y - (this.ground ? this.ground(x) : 0));
      const rough = exp(-h / 7) * this.rough * a.rough;
      const s = this.seed;
      const airy = (0.07 * noise(s + 11, lag * 0.4) + 0.035 * noise(s + 23, lag * 1.15)) * this.rough * (0.4 + 0.6 * size);
      out.x = base * (1 + gust + airy + rough * 0.26 * noise(s + 37, lag * 1.55 + y * 0.11));
      out.y = base * (0.035 * noise(s + 53, lag * 0.45 + y * 0.03) * this.rough + rough * 0.2 * noise(s + 71, lag * 1.3 + y * 0.17) + a.lift * (a.slope ? 0.8 : Math.max(0, noise(s + 83, lag * 0.22)) * 1.6) * clamp(h / 10));
      out.gust = gust;
      out.rough = rough;
      return out;
    }
  }


  const CELL = 0.5;
  const CELLS = 260;

  const G = 9.81;
  const HAND = { reelIn: 3, tug: 4.2, fade: 0.37, reelOut: 5, brake: 0.22, give: 0.22, grab: 14 };
  const AIR = { skin: 0.03, ribbon: 0.0016, fill: 1.8, spill: 0.28, flutter: 0.23, centre: 0.46, added: 0.02, inertia: 0.0013, slope: 2.6, shortest: 5 };
  const NOSE = 0.2;
  const FLICK = 0.46;

  function cable(L, d, load, stiff) {
    const soft = stiff * Math.max(L, 10);
    const e = (L - d) / L;
    const w = (load * L * load * L) / 24;
    let T = Math.max(-e, 0) * soft + cbrt(w * soft);
    for (let i = 0; i < 7; i++) {
      const f = T * T * (T / soft + e) - w;
      const g = T * (3 * T / soft + 2 * e);
      if (g < 1e-10) break;
      T = Math.max(0, T - f / g);
    }
    return T;
  }

  function fresh({ ax = 0, ay = 0, L = 24, beta = 62, vx = 0, vy = 0, tone = 'mine', kite = 'diamond', thread = 'nine', longest = 4000, seed = 1, ribbon = 0 } = {}) {
    const b = (beta * Math.PI) / 180;
    return {
      ax, ay, tone, kite, thread, longest, seed, ribbon,
      x: ax + cos(b) * L * 0.995, y: ay + sin(b) * L * 0.995, vx, vy,
      pitch: b + 0.14, spin: 0, roll: 0, turn: 0,
      L, reel: 0, T: 0, load: 0, strain: 0, over: 0,
      beta: b, alpha: 0.3, air: 0, d: L, sagx: 0, sagy: 0,
      hold: false, held: 9, idle: 9, rest: 9, slack: 0, full: 1, flicked: 0,
      line: new Float32Array(CELLS), scar: 0, scarAt: 0,
      state: 'fly', since: 0, wx: 0, wy: 0, gust: 0, dive: 0
    };
  }

  const limit = (k) => THREADS[k.thread].strength * (1 - k.scar);

  function hurt(k, q, amount) {
    const at = clamp(q / CELL, 0, CELLS - 2);
    const i = Math.floor(at);
    const f = at - i;
    k.line[i] += amount * (1 - f);
    k.line[i + 1] += amount * f;
    const worst = Math.max(k.line[i], k.line[i + 1]);
    if (worst > k.scar) { k.scar = Math.min(0.97, worst); k.scarAt = (k.line[i] > k.line[i + 1] ? i : i + 1) * CELL; }
    return worst;
  }

  function mar(k, q, depth) {
    const i = Math.round(clamp(q / CELL, 0, CELLS - 1));
    k.line[i] = Math.max(k.line[i], depth);
    if (k.line[i] > k.scar) { k.scar = Math.min(0.97, k.line[i]); k.scarAt = i * CELL; }
    return k.line[i];
  }

  function wornAt(k, q) {
    const at = clamp(q / CELL, 0, CELLS - 2);
    const i = Math.floor(at);
    return Math.max(k.line[i], k.line[i + 1]);
  }
  const tailOf = (k) => KITES[k.kite].tail + k.ribbon;
  const W = { x: 0, y: 0, gust: 0, rough: 0 };

  function step(k, hold, wind, t, dt) {
    k.since += dt;
    wind.at(k.x, k.y, t, W);
    k.wx = W.x;
    k.wy = W.y;
    k.gust = W.gust;
    if (k.state === 'free') return drift(k, dt);
    if (k.state === 'wrap') return tumble(k, dt);

    const S = KITES[k.kite];
    const N = THREADS[k.thread];
    const long = tailOf(k);
    const mass = S.mass + long * 0.0016;
    const chord = 1.5 * Math.sqrt(S.area / S.aspect);
    const body = mass + AIR.added * (S.area / 0.29);
    const heavy = AIR.inertia * pow(S.area / 0.29, 1.5) * (0.6 + 0.4 * (mass / 0.026));
    const slope = AIR.slope * Math.max(0.8, (S.aspect / (S.aspect + 2)) * 1.87);
    const steady = S.steady + long * 0.16;

    const rx = k.x - k.ax;
    const ry = k.y - k.ay;
    const d = hypot(rx, ry) || 0.001;
    const ux = rx / d;
    const uy = ry / d;
    const beta = atan2(ry, rx);
    const ex = -uy;
    const ey = ux;

    const ax = W.x - k.vx;
    const ay = W.y - k.vy;
    const V = hypot(ax, ay) + 0.001;
    const c = cos(k.roll);
    const over = smooth(clamp((0.35 - c) / 0.7));
    const lean = turn(k.pitch - beta);
    const tilt = lean + (NOSE - lean) * over;
    const cs = cos(tilt);
    const sn = sin(tilt) * c;
    const nx = -cs * ux - sn * ex;
    const ny = -cs * uy - sn * ey;
    const sa = clamp(-(ax * nx + ay * ny) / V, -1, 1);
    k.full += (smooth(clamp(k.T / AIR.fill)) - k.full) * near(dt, 0.09);
    const limp = 1 - k.full;
    const cn = ((sa > 0 ? 1.25 * tanh(slope * sa) : 0.28 * tanh(3 * sa)) * (1 - AIR.spill * limp)) / (1 + k.load / S.flex);
    const q = 0.5 * wind.density * V * V;
    const lift = q * S.area * cn;
    const cloth = AIR.ribbon * long;
    const rub = (q * (S.area * (AIR.skin + AIR.flutter * limp) + cloth)) / V;

    let fx = -nx * lift + ax * rub;
    let fy = -ny * lift + ay * rub - mass * G;

    if (hold && !k.hold) { k.rest = k.idle; k.held = 0; if (k.idle < 1.1 && c < 0.5) k.dive = 0.001; }
    if (!hold && k.hold) {
      if (k.held < FLICK && k.rest > 1 && !k.calm) { k.turn += (7.4 * S.flick * clamp(k.T / 2, 0.45, 1) * (k.turn < -0.3 ? -1 : 1)) / pow(1 + long * 0.12, 0.8); k.flicked = t; }
      k.idle = 0;
    }
    k.hold = hold;
    if (hold) k.held += dt; else k.idle += dt;
    if (c > 0.7) k.dive = 0;

    const grab = Math.min(HAND.grab, N.strength);
    let want;
    if (hold) want = -(HAND.reelIn + HAND.tug * exp(-k.held / HAND.fade)) * clamp((1.15 - k.T / grab) * 1.6) * (k.longest > 200 ? clamp((k.L - 16) / 26, 0.12, 1.5) : clamp(pow(clamp((k.L - 15) / 27, 0, 3), 1.5), 0.08, 1.45));
    else want = Math.min(HAND.reelOut, Math.max(0, k.T - HAND.brake) / HAND.give) * (k.longest > 200 ? 1 : clamp(1.1 - (k.L - 44) / 40, 0.4, 1.3));
    if (k.fixed || k.pinch) want = 0;
    k.reel += (want - k.reel) * near(dt, want < 0 ? 0.14 : 0.18);
    k.L += k.reel * dt;
    if (k.L < AIR.shortest) { k.L = AIR.shortest; k.reel = Math.max(0, k.reel); }
    if (k.L > k.longest) { k.L = k.longest; k.reel = Math.min(0, k.reel); }

    const push = N.drag * W.x * W.x * 0.8;
    const pull = -N.weight * G;
    const cross = Math.abs(push * ex + pull * ey);
    let T = cable(k.L, d, cross, N.stiff);
    const run = k.vx * ux + k.vy * uy - k.reel;
    T = Math.max(0, T + (0.95 * run * T) / (T + 0.7));
    fx += -T * ux + 0.5 * k.L * push;
    fy += -T * uy + 0.5 * k.L * pull;
    k.sagx = push;
    k.sagy = pull;

    k.vx += (fx / body) * dt;
    k.vy += (fy / body) * dt;
    k.x += k.vx * dt;
    k.y += k.vy * dt;

    const cp = 0.25 + 0.3 * sa;
    const arm = -lift * chord * (S.tow - cp);
    const rear = q * cloth * sa * (1 - S.tow) * chord;
    const sit = -mass * G * (AIR.centre - S.tow) * chord * sin(k.pitch) * clamp(T / 0.6);
    const damp = 0.3 * V * S.area * chord * chord + 0.004;
    k.spin += ((arm + rear + sit) / heavy) * (1 - over) * dt;
    k.spin *= exp(-(damp / heavy) * dt);
    k.pitch += k.spin * dt;
    if (over > 0) k.pitch += turn(beta + NOSE - k.pitch) * over * near(dt, 0.14);

    const flow = -(ax * ex + ay * ey);
    k.dive = k.dive > 0 && hold ? k.dive + dt : 0;
    const locked = k.dive > 0 ? clamp((T - 0.5) / 1.7) * clamp((3.4 - k.dive) / 0.5) : 0;
    const upright = ((hold ? 2 : 7.5) + (3.75 * clamp(flow, 0, 10) * V) / 18) * steady;
    const round = Math.max(0, -cos(k.roll)) * (k.turn < 0 ? -1 : 1);
    const wobble = (noise(k.seed + 5, t * 0.45) * 0.8 + noise(k.seed + 9, t * 1.35) * 2.2 * W.rough) / Math.sqrt(steady);
    k.turn += (-upright * (1 - 0.86 * locked) * (sin(k.roll) - 0.7 * round) + wobble) * dt;
    k.turn *= exp(-(0.7 + 0.1 * V * steady + 2.5 * locked) * dt);
    k.roll = turn(k.roll + k.turn * dt);

    k.air = V;
    k.alpha = asin(sa);
    k.beta = beta;
    k.d = d;
    k.T = T;
    k.load += (T - k.load) * near(dt, 0.13);
    const part = T / limit(k);
    k.strain = clamp(k.strain + (part > 0.8 ? (part - 0.8) * 1.9 : -0.5) * dt);
    const loose = k.alpha < 0.03 || T < 0.1;
    k.slack = loose ? k.slack + dt : Math.max(0, k.slack - dt * 3);
    k.over = clamp(k.over + (beta > 1.4 ? 1 / 1.7 : -0.75) * dt);
    if (k.strain >= 1 || part > 1.6) { k.state = 'free'; k.why = 'snap'; k.since = 0; }
    else if (k.over >= 1 || beta > 1.66 || (beta > 1.36 && k.slack > 1.5)) { k.state = 'wrap'; k.why = 'wrap'; k.since = 0; }
    return k;
  }

  function drift(k, dt) {
    k.vx += (k.wx * 0.8 - k.vx) * near(dt, 1);
    k.vy += (-1.7 + sin(k.since * 2.6) * 0.9 - k.vy) * near(dt, 0.8);
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    k.turn += ((k.turn < 0 ? -1 : 1) * 1.8 - k.turn) * near(dt, 1);
    k.roll = turn(k.roll + k.turn * dt);
    k.pitch += (1.1 + sin(k.since * 3.05) * 0.55 - k.pitch) * near(dt, 0.4);
    k.T = 0;
    k.load *= exp(-dt / 0.1);
    k.strain = 0;
    return k;
  }

  function tumble(k, dt) {
    k.vx += (k.wx * 0.12 + cos(k.since * 3.5) * 1.3 - k.vx) * near(dt, 0.7);
    k.vy += (-4.2 - k.vy) * near(dt, 1.1);
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    k.turn += (3.7 - k.turn) * near(dt, 0.5);
    k.roll = turn(k.roll + k.turn * dt);
    k.pitch += (0.9 - k.pitch) * near(dt, 0.6);
    const d = hypot(k.x - k.ax, k.y - k.ay);
    k.L += (d * 1.012 - k.L) * near(dt, 0.4);
    k.d = d;
    k.beta = atan2(k.y - k.ay, k.x - k.ax);
    k.T = 0.08;
    k.load += (0.08 - k.load) * near(dt, 0.2);
    k.strain = 0;
    return k;
  }

  function line(k, x, y, n = 14, out = []) {
    out.length = 0;
    const dx = x - k.ax;
    const dy = y - k.ay;
    const d = hypot(dx, dy) || 0.001;
    const ex = -dy / d;
    const ey = dx / d;
    const load = k.sagx * ex + k.sagy * ey;
    const deep = Math.max(0, k.L - d);
    const most = Math.sqrt((3 * d * (deep + (0.0006 + 0.007 * clamp(1 - k.T / 0.8)) * k.L)) / 8);
    const sag = clamp((load * d * d) / (8 * Math.max(k.T, 0.03)), -most, most);
    const f = deep > 0.02 * k.L ? -Math.max(Math.abs(sag), Math.sqrt((3 * d * deep) / 8)) : sag;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const s = 4 * f * u * (1 - u);
      out.push(k.ax + dx * u + ex * s, k.ay + dy * u + ey * s);
    }
    return out;
  }

  function snap(k) { k.state = 'free'; k.why = 'cut'; k.since = 0; }

  function rise(k, t, dt, wind, now, { L, beta, len }) {
    const p = ease.inOut(clamp(t / len));
    const b = ((34 + (beta - 34) * ease.out(clamp(t / (len * 0.8)))) * Math.PI) / 180;
    k.L = 3 + (L - 3) * p;
    const x = k.ax + cos(b) * k.L * 0.997;
    const y = k.ay + sin(b) * k.L * 0.997;
    if (t > 0) { k.vx = clamp((x - k.x) / dt, -20, 20); k.vy = clamp((y - k.y) / dt, -20, 20); }
    k.x = x;
    k.y = y;
    k.d = k.L * 0.997;
    k.beta = b;
    k.reel = 0;
    k.T = 3;
    k.load += (3 - k.load) * near(dt, 0.4);
    k.full = 0.92;
    k.pitch = 1.24 + 0.08 * sin(t * 1.5);
    k.roll = 0.14 * sin(t * 1.2);
    k.spin = 0;
    k.turn = 0;
    wind.at(x, y, now, W);
    k.wx = W.x;
    k.wy = W.y;
    return t >= len;
  }

  const Body = { HAND, fresh, step, line, snap, rise, limit, tailOf, hurt, mar, wornAt };
  window.WindCore = { M, DT, TAU, clamp, lerp, smooth, near, turn, ease, random, seedOf, noise, Wind, Body };
})();
