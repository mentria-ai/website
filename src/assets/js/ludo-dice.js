(() => {
  'use strict';
  const { clamp, lerp, ease, calm, random, Track } = window.LudoFx;
  const { TONE } = window.LudoArt;
  const STEP = 1 / 240;
  const EDGE = 0.13;
  const CORE = 0.5 - EDGE;
  const REACH = CORE * Math.sqrt(3) + EDGE + 0.004;
  const PULL = 84;
  const LONGEST = 360;
  const SLOWEST = 1160;
  const PITCH = 63 * Math.PI / 180;
  const SIN = Math.sin(PITCH);
  const COS = Math.cos(PITCH);
  const LEAN = -0.22;
  const FACES = [
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1], value: 1 },
    { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, -1], value: 6 },
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, -1, 0], value: 3 },
    { n: [-1, 0, 0], u: [0, 0, 1], v: [0, -1, 0], value: 4 },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, -1, 0], value: 2 },
    { n: [0, 0, -1], u: [-1, 0, 0], v: [0, -1, 0], value: 5 }
  ];
  const PIPS = {
    1: [[0, 0]],
    2: [[-1, -1], [1, 1]],
    3: [[-1, -1], [0, 0], [1, 1]],
    4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]]
  };
  const CORNERS = [];
  for (const x of [-CORE, CORE]) for (const y of [-CORE, CORE]) for (const z of [-CORE, CORE]) CORNERS.push([x, y, z]);

  const mul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
  ];
  const unit = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
  const about = (axis, a) => { const s = Math.sin(a / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)]; };
  function matrix([x, y, z, w]) {
    return [
      1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)
    ];
  }
  const turn = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[3] * p[0] + m[4] * p[1] + m[5] * p[2], m[6] * p[0] + m[7] * p[1] + m[8] * p[2]];

  function topOf(q) {
    const m = matrix(q);
    let best = null;
    let most = -2;
    for (const f of FACES) {
      const n = turn(m, f.n);
      if (n[1] > most) { most = n[1]; best = { f, n }; }
    }
    return best;
  }

  function flatten(q) {
    const { n } = topOf(q);
    const axis = [-n[2], 0, n[0]];
    const len = Math.hypot(axis[0], axis[2]);
    if (len < 1e-6) return q;
    return unit(mul(about([axis[0] / len, 0, axis[2] / len], Math.asin(clamp(len))), q));
  }

  function yawOf(q) {
    const m = matrix(q);
    let a = 0;
    let far = 0;
    for (const e of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      const w = turn(m, e);
      const l = Math.hypot(w[0], w[2]);
      if (l > far) { far = l; a = Math.atan2(w[2], w[0]); }
    }
    const quarter = Math.PI / 2;
    a = ((a % quarter) + quarter) % quarter;
    return a > quarter / 2 ? a - quarter : a;
  }

  function pose(value, yaw = 0, spin = 0) {
    const f = FACES.find((o) => o.value === value);
    let q = [0, 0, 0, 1];
    if (f.n[1] < 0) q = about([1, 0, 0], Math.PI);
    else if (f.n[0]) q = about([0, 0, 1], f.n[0] * Math.PI / 2);
    else if (f.n[2]) q = about([1, 0, 0], -f.n[2] * Math.PI / 2);
    return unit(mul(about([0, 1, 0], yaw + spin * Math.PI / 2), q));
  }

  const track = new Float64Array(LONGEST * 7);
  const RX = new Float64Array(8);
  const RY = new Float64Array(8);
  const RZ = new Float64Array(8);
  const PUSH = new Float64Array(8);
  const RISE = new Float64Array(8);

  function toss(from, dir, rnd = Math.random, wall = Infinity, keep = null) {
    let px = from.x;
    let py = 0.5;
    let pz = from.z;
    let [qx, qy, qz, qw] = from.q;
    let vx = dir * lerp(1.6, 5, rnd());
    let vy = lerp(10, 13, rnd());
    let vz = -from.z * 2.4 + (rnd() - 0.5) * 2.4;
    let wx = (rnd() - 0.5) * 36;
    let wy = (rnd() - 0.5) * 12;
    let wz = -dir * lerp(3, 21, rnd());
    let still = 0;
    let turned = 0;
    let n = 0;
    const longest = keep ? Math.ceil(SLOWEST / 1000 / STEP) + 1 : LONGEST;
    for (; n < longest; n++) {
      const o = n * 7;
      track[o] = px; track[o + 1] = py; track[o + 2] = pz; track[o + 3] = qx; track[o + 4] = qy; track[o + 5] = qz; track[o + 6] = qw;
      if (px > wall || px < -wall) return null;
      vy -= PULL * STEP;
      let count = 0;
      if (py < REACH) {
        const m0 = 1 - 2 * (qy * qy + qz * qz);
        const m1 = 2 * (qx * qy - qz * qw);
        const m2 = 2 * (qx * qz + qy * qw);
        const m3 = 2 * (qx * qy + qz * qw);
        const m4 = 1 - 2 * (qx * qx + qz * qz);
        const m5 = 2 * (qy * qz - qx * qw);
        const m6 = 2 * (qx * qz - qy * qw);
        const m7 = 2 * (qy * qz + qx * qw);
        const m8 = 1 - 2 * (qx * qx + qy * qy);
        for (let k = 0; k < 8; k++) {
          const c = CORNERS[k];
          const ry = m3 * c[0] + m4 * c[1] + m5 * c[2];
          if (py + ry - EDGE >= 0.004) continue;
          const rx = m0 * c[0] + m1 * c[1] + m2 * c[2];
          const rz = m6 * c[0] + m7 * c[1] + m8 * c[2];
          RX[count] = rx;
          RY[count] = ry - EDGE;
          RZ[count] = rz;
          PUSH[count] = 0;
          const down = vy + wz * rx - wx * rz;
          RISE[count] = down < -2.2 ? -down * 0.34 : 0;
          count++;
        }
      }
      if (count) {
        for (let pass = 0; pass < 8; pass++) {
          for (let k = 0; k < count; k++) {
            const rx = RX[k];
            const ry = RY[k];
            const rz = RZ[k];
            const un = vy + wz * rx - wx * rz;
            const kn = 1 + 6 * (rx * rx + rz * rz);
            const was = PUSH[k];
            const now = Math.max(0, was + (RISE[k] - un) / kn);
            PUSH[k] = now;
            const j = now - was;
            vy += j;
            wx -= 6 * rz * j;
            wz += 6 * rx * j;
            const ux = vx + wy * rz - wz * ry;
            const uz = vz + wx * ry - wy * rx;
            const slip = Math.sqrt(ux * ux + uz * uz);
            if (slip < 1e-6 || now <= 0) continue;
            const tx = ux / slip;
            const tz = uz / slip;
            const cx = ry * tz;
            const cy = rz * tx - rx * tz;
            const cz = -ry * tx;
            const kt = 1 + 6 * (cx * cx + cy * cy + cz * cz);
            const jt = -Math.min(slip / kt, 0.42 * now);
            vx += tx * jt;
            vz += tz * jt;
            wx += 6 * cx * jt;
            wy += 6 * cy * jt;
            wz += 6 * cz * jt;
          }
        }
      }
      const drag = count > 2 ? 0.95 : count ? 0.992 : 0.9998;
      wx *= drag;
      wy *= drag;
      wz *= drag;
      if (count > 2) { vx *= 0.96; vz *= 0.96; }
      px += vx * STEP;
      py += vy * STEP;
      pz += vz * STEP;
      const spin = Math.sqrt(wx * wx + wy * wy + wz * wz);
      turned += spin * STEP;
      const half = STEP / 2;
      const dx = wx * qw + wy * qz - wz * qy;
      const dy = -wx * qz + wy * qw + wz * qx;
      const dz = wx * qy - wy * qx + wz * qw;
      const dw = -wx * qx - wy * qy - wz * qz;
      qx += dx * half;
      qy += dy * half;
      qz += dz * half;
      qw += dw * half;
      const size = Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
      qx /= size;
      qy /= size;
      qz /= size;
      qw /= size;
      if (py > REACH) { still = 0; continue; }
      const m3 = 2 * (qx * qy + qz * qw);
      const m4 = 1 - 2 * (qx * qx + qz * qz);
      const m5 = 2 * (qy * qz - qx * qw);
      const low = Math.min(1, py - (Math.abs(m3) + Math.abs(m4) + Math.abs(m5)) * CORE - EDGE);
      if (low < 0) py -= low * 0.7;
      const busy = Math.sqrt(vx * vx + vy * vy + vz * vz) + spin * 0.5;
      still = busy < 0.45 && Math.max(Math.abs(m3), Math.abs(m4), Math.abs(m5)) > 0.9995 ? still + 1 : 0;
      if (still > 5) { n++; break; }
    }
    if (still <= 5) return null;
    const flat = flatten([qx, qy, qz, qw]);
    const film = [];
    const thrown = { film, turned, ms: n * STEP * 1000, end: { x: px, z: pz, q: flat }, value: topOf(flat).f.value, yaw: yawOf(flat) };
    if (keep && !keep(thrown)) return null;
    for (let i = 0; i < n; i++) film.push(Array.from(track.subarray(i * 7, i * 7 + 7)));
    const tail = Math.min(18, n);
    for (let i = 0; i < tail; i++) {
      const f = film[n - tail + i];
      const k = ease.inOut((i + 1) / tail);
      f[1] = lerp(f[1], 0.5, k);
      const s = f[3] * flat[0] + f[4] * flat[1] + f[5] * flat[2] + f[6] * flat[3] < 0 ? -1 : 1;
      const b = unit([0, 1, 2, 3].map((a) => lerp(f[3 + a], flat[a] * s, k)));
      for (let a = 0; a < 4; a++) f[3 + a] = b[a];
    }
    return thrown;
  }

  function tumble(from, value) {
    const back = [-from.q[0], -from.q[1], -from.q[2], from.q[3]];
    const goal = pose(value, LEAN);
    let r = mul(goal, back);
    if (r[3] < 0) r = r.map((v) => -v);
    const s = Math.hypot(r[0], r[1], r[2]);
    const axis = s < 1e-6 ? [0, 0, 1] : [r[0] / s, r[1] / s, r[2] / s];
    const angle = 2 * Math.atan2(s, r[3]) + Math.PI * 2;
    const film = [];
    const n = 204;
    for (let i = 0; i < n; i++) {
      const p = i / (n - 1);
      const q = unit(mul(about(axis, angle * ease.inOut(p)), from.q));
      const m = matrix(q);
      const hop = p < 0.6 ? 4 * (p / 0.6) * (1 - p / 0.6) : 0.18 * 4 * ((p - 0.6) / 0.4) * (1 - (p - 0.6) / 0.4);
      const k = ease.inOut(p);
      film.push([lerp(from.x, 0, k), (Math.abs(m[3]) + Math.abs(m[4]) + Math.abs(m[5])) * CORE + EDGE + hop * 0.8, lerp(from.z, 0, k), ...q]);
    }
    return { film, turned: angle, ms: n * STEP * 1000, end: { x: 0, z: 0, q: goal }, value, yaw: LEAN };
  }

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const mix = (a, b, k) => `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], k))).join(',')})`;
  const NIGHT = [8, 11, 13];
  const GLASS = TONE.map((tone) => rgb(tone.fill).map((v, i) => lerp(NIGHT[i], v, 0.55)));
  const FULL = TONE.map((tone) => rgb(tone.fill));
  const LIGHT = (() => { const l = [-0.42, 0.82, 0.38]; const n = Math.hypot(...l); return l.map((v) => v / n); })();

  function hull(points) {
    const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = (list) => {
      const out = [];
      for (const p of list) {
        while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
        out.push(p);
      }
      out.pop();
      return out;
    };
    return half(pts).concat(half(pts.slice().reverse()));
  }

  function outline(c, pts) {
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.closePath();
  }

  function rounded(c, pts, grow) {
    const n = pts.length;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const a = pts[(i + n - 1) % n];
      const b = pts[i];
      const d = pts[(i + 1) % n];
      c.arc(b[0], b[1], grow, Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2, Math.atan2(d[1] - b[1], d[0] - b[0]) - Math.PI / 2);
    }
    c.closePath();
  }

  const pools = new WeakMap();
  function pool(c, color) {
    if (!pools.has(c)) pools.set(c, {});
    const own = pools.get(c);
    if (own[color]) return own[color];
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [at, a] of [[0, 'c0'], [0.45, '8c'], [0.68, '3a'], [0.85, '10'], [1, '00']]) g.addColorStop(at, color + a);
    own[color] = g;
    return g;
  }

  function drawDie(c, p, s, view) {
    const tone = TONE[p];
    const { px, ox, oy, alpha = 1, lit = 1, shade = true } = view;
    const m = matrix(s.q);
    const put = (x, y, z) => [ox + x * px, oy + (z * SIN - (y - 0.5) * COS) * px];
    const high = Math.max(0, s.y - 0.5);
    const g = EDGE * px;
    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    if (shade) {
      const wide = 1.02 + high * 0.55;
      c.save();
      c.translate(...put(s.x + s.y * 0.1, 0, s.z + s.y * 0.06));
      c.scale(wide * px * 1.25, wide * px * 1.1);
      c.globalAlpha = alpha * 0.62 / (1 + high * 1.8);
      c.fillStyle = pool(c, tone.glow);
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    }

    const shape = hull(CORNERS.map((k) => { const r = turn(m, k); return put(r[0] + s.x, r[1] + s.y, r[2] + s.z); }));
    const seen = FACES.map((f) => {
      const n = turn(m, f.n);
      return { f, n, face: n[1] * SIN + n[2] * COS, u: turn(m, f.u), v: turn(m, f.v) };
    }).filter((o) => o.face > 0.015);

    c.strokeStyle = tone.glow;
    for (const [w, a] of [[0.26, 0.05], [0.18, 0.08], [0.11, 0.13], [0.06, 0.22]]) {
      c.globalAlpha = alpha * a;
      c.lineWidth = w * px;
      rounded(c, shape, g);
      c.stroke();
    }
    c.globalAlpha = alpha;
    c.fillStyle = mix(GLASS[p], FULL[p], 0);
    rounded(c, shape, g);
    c.fill();

    c.save();
    rounded(c, shape, g);
    c.clip();
    for (const o of seen) {
      const flat = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => put(s.x + o.n[0] * 0.5 + (o.u[0] * a + o.v[0] * b) * CORE, s.y + o.n[1] * 0.5 + (o.u[1] * a + o.v[1] * b) * CORE, s.z + o.n[2] * 0.5 + (o.u[2] * a + o.v[2] * b) * CORE));
      const shine = Math.max(0, o.n[0] * LIGHT[0] + o.n[1] * LIGHT[1] + o.n[2] * LIGHT[2]);
      c.fillStyle = mix(GLASS[p], FULL[p], 0.2 + shine * 0.8);
      c.strokeStyle = c.fillStyle;
      c.lineWidth = g * 0.95;
      outline(c, flat);
      c.fill();
      c.stroke();
    }
    c.restore();

    for (let i = 0; i < seen.length; i++) {
      for (let j = i + 1; j < seen.length; j++) {
        const a = seen[i];
        const b = seen[j];
        const show = clamp((Math.min(a.face, b.face) - 0.09) * 5);
        if (!show) continue;
        const nx = [a.n[1] * b.n[2] - a.n[2] * b.n[1], a.n[2] * b.n[0] - a.n[0] * b.n[2], a.n[0] * b.n[1] - a.n[1] * b.n[0]];
        const base = [0, 1, 2].map((k) => (a.n[k] + b.n[k]) * (CORE + EDGE * Math.SQRT1_2));
        const ends = [-1, 1].map((way) => put(s.x + base[0] + nx[0] * way * CORE, s.y + base[1] + nx[1] * way * CORE, s.z + base[2] + nx[2] * way * CORE));
        for (const [w, k, color] of [[0.085, 0.2, tone.glow], [0.024, 0.8, tone.core]]) {
          c.globalAlpha = alpha * k * show;
          c.strokeStyle = color;
          c.lineWidth = w * px;
          c.beginPath();
          c.moveTo(...ends[0]);
          c.lineTo(...ends[1]);
          c.stroke();
        }
      }
    }
    c.globalAlpha = alpha;
    c.strokeStyle = tone.core;
    c.lineWidth = Math.max(1.2, 0.034 * px);
    rounded(c, shape, g);
    c.stroke();

    for (const o of seen) {
      const hub = put(s.x + o.n[0] * 0.5, s.y + o.n[1] * 0.5, s.z + o.n[2] * 0.5);
      c.save();
      c.transform(o.u[0] * px, (o.u[2] * SIN - o.u[1] * COS) * px, o.v[0] * px, (o.v[2] * SIN - o.v[1] * COS) * px, hub[0], hub[1]);
      const one = o.f.value === 1 ? 1.35 : 1;
      for (const [a, b] of PIPS[o.f.value]) {
        const x = a * 0.235;
        const y = b * 0.235;
        c.save();
        c.translate(x, y);
        c.scale(0.2 * one, 0.2 * one);
        c.globalAlpha = alpha * 0.75 * lit;
        c.fillStyle = pool(c, tone.glow);
        c.fillRect(-1, -1, 2, 2);
        c.restore();
        c.globalAlpha = alpha * lerp(0.3, 1, lit);
        c.fillStyle = tone.core;
        c.beginPath();
        c.arc(x, y, 0.08 * one, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }
    c.restore();
  }

  class Dice {
    constructor(host, { tone = 0, value = 6, seed = 0 } = {}) {
      this.host = host;
      this.tone = tone;
      this.from = tone;
      this.blend = 1;
      this.lit = 1;
      this.seed = seed;
      this.rand = Math.random;
      this.pool = {};
      this.tracks = new Set();
      this.fallbacks = 0;
      this.tries = 0;
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'die-canvas';
      this.canvas.setAttribute('aria-hidden', 'true');
      host.append(this.canvas);
      this.now = this.lying(value);
      this.value = value;
      new ResizeObserver(() => this.fit()).observe(host);
      this.fit();
    }

    lying(value) { return { x: 0, y: 0.5, z: 0, q: pose(value, LEAN) }; }

    fit() {
      const w = this.host.clientWidth;
      const h = this.host.clientHeight;
      if (!w || !h) return;
      this.px = clamp(Math.min(h * 0.47, w / 3.4), 26, 92);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.above = Math.round(this.px * 0.75);
      this.side = Math.round(this.px * 0.9);
      this.w = w + this.side * 2;
      this.h = h + this.above;
      const cw = Math.round(this.w * this.dpr);
      const ch = Math.round(this.h * this.dpr);
      if (this.canvas.width !== cw || this.canvas.height !== ch) {
        this.canvas.width = cw;
        this.canvas.height = ch;
        this.canvas.style.width = `${this.w}px`;
        this.canvas.style.height = `${this.h}px`;
        this.canvas.style.top = `${-this.above}px`;
        this.canvas.style.left = `${-this.side}px`;
      }
      this.room = Math.min(1.7, w / this.px / 2 - 0.82);
      this.paint();
      if (this.job) this.prepare(true);
    }

    paint() {
      if (!this.px) return;
      const c = this.canvas.getContext('2d');
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.clearRect(0, 0, this.w, this.h);
      let at = this.now;
      let ghost = 0;
      for (const t of this.tracks) {
        if (t.route) at = t.route(t.t);
        if (t.tint) this.blend = ease.inOut(clamp(t.t / t.len));
        if (t.ghost) ghost = 1 - clamp(t.t / t.len);
        if (t.glow) this.lit = lerp(t.glow[0], t.glow[1], clamp(t.t / t.len));
      }
      const view = { px: this.px, ox: this.w / 2, oy: this.above + (this.h - this.above) * 0.52, lit: this.lit };
      if (ghost) drawDie(c, this.tone, { ...at, q: this.was }, { ...view, alpha: ghost });
      if (this.blend < 1) drawDie(c, this.from, at, view);
      drawDie(c, this.tone, at, { ...view, alpha: (this.blend < 1 ? this.blend : 1) * (ghost ? 1 - ghost : 1), shade: this.blend === 1 });
    }

    glow(to) {
      if (this.fade) this.fade.end(false);
      if (this.lit === to) return;
      if (calm()) { this.lit = to; this.paint(); return; }
      const t = new Track(this);
      t.len = 160;
      t.glow = [this.lit, to];
      t.after(() => { this.fade = null; this.lit = to; this.paint(); });
      this.fade = t;
      t.play();
    }

    hue(tone) {
      if (tone === this.tone) return;
      if (this.wash) this.wash.end(false);
      this.from = this.tone;
      this.tone = tone;
      if (calm()) { this.blend = 1; this.paint(); return; }
      this.blend = 0;
      const t = new Track(this);
      t.len = 220;
      t.tint = true;
      t.after(() => { this.wash = null; this.blend = 1; this.paint(); });
      this.wash = t;
      t.play();
    }

    good(t, loose) {
      if (t.ms < 560 || t.ms > SLOWEST || Math.abs(t.end.z) > 0.42) return false;
      return Math.abs(t.end.x) <= this.room + (loose ? 0.25 : 0) && Math.abs(t.yaw) <= (loose ? 0.8 : 0.52) && t.turned >= (loose ? 3 : 5.2);
    }

    find(value, ms, loose) {
      const wall = this.room + (loose ? 0.6 : 0.35);
      const keep = (t) => (!value || t.value === value) && !this.pool[t.value] && this.good(t, loose);
      const until = performance.now() + ms;
      do {
        const way = this.now.x > 0.25 ? -1 : this.now.x < -0.25 ? 1 : (this.tries++ % 2 ? 1 : -1);
        const t = toss(this.now, way, this.rand, wall, keep);
        if (t) return t;
      } while (performance.now() < until);
      return null;
    }

    prepare(again) {
      this.pool = {};
      this.tries = 0;
      if (this.seed) this.rand = random(again ? this.seed : ++this.seed);
      const job = {};
      this.job = job;
      if (calm()) return;
      const look = () => {
        if (this.job !== job) return;
        const until = performance.now() + 4;
        while (performance.now() < until && Object.keys(this.pool).length < 6) this.gather(this.find(0, 1));
        if (Object.keys(this.pool).length < 6) setTimeout(look, 20);
      };
      setTimeout(look, 30);
    }

    gather(t) { if (t) this.pool[t.value] = t; }

    ready(value) {
      const until = performance.now() + (this.seed ? 3000 : 24);
      while (!this.pool[value] && performance.now() < until) this.gather(this.find(0, 1));
      return this.pool[value] || this.find(value, 24, true) || this.lost(value);
    }

    roll(value, { pace = 1 } = {}) {
      this.finish();
      const t = new Track(this);
      if (calm()) {
        this.was = this.now.q;
        this.now = this.lying(value);
        this.value = value;
        this.lit = 1;
        t.len = 200;
        t.ghost = true;
        t.after(() => this.paint());
        return t.play();
      }
      const thrown = this.ready(value);
      this.job = null;
      this.lit = 1;
      const { film } = thrown;
      t.len = thrown.ms / pace;
      t.route = (ms) => {
        const f = clamp(ms * pace / 1000 / STEP, 0, film.length - 1);
        const i = Math.floor(f);
        const a = film[i];
        const b = film[Math.min(i + 1, film.length - 1)];
        const k = f - i;
        return { x: lerp(a[0], b[0], k), y: lerp(a[1], b[1], k), z: lerp(a[2], b[2], k), q: unit([3, 4, 5, 6].map((n) => lerp(a[n], b[n], k))) };
      };
      t.after(() => {
        this.now = { x: thrown.end.x, y: 0.5, z: thrown.end.z, q: thrown.end.q };
        this.value = value;
        this.paint();
      });
      return t.play();
    }

    lost(value) {
      this.fallbacks++;
      return tumble(this.now, value);
    }

    set(value) {
      this.finish();
      this.now = this.lying(value);
      this.value = value;
      this.pool = {};
      this.paint();
    }

    finish() { [...this.tracks].forEach((t) => t.end(false)); }
  }

  window.LudoDice = { STEP, Dice, toss, tumble, pose, topOf, yawOf };
})();
