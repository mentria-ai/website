(() => {
  'use strict';
  const { clamp, lerp } = window.TablesFx;
  const { TONE, mix } = window.TablesArt;

  function tossing() {
    const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
    const lerp = (a, b, p) => a + (b - a) * p;
    const smooth = (x) => x * x * (3 - 2 * x);
    const STEP = 1 / 240;
    const SOFT = 0.13;
    const CORE = 0.5 - SOFT;
    const PULL = 84;
    const FACES = [
      { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1], value: 1 },
      { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, -1], value: 6 },
      { n: [1, 0, 0], u: [0, 0, -1], v: [0, -1, 0], value: 3 },
      { n: [-1, 0, 0], u: [0, 0, 1], v: [0, -1, 0], value: 4 },
      { n: [0, 0, 1], u: [1, 0, 0], v: [0, -1, 0], value: 2 },
      { n: [0, 0, -1], u: [-1, 0, 0], v: [0, -1, 0], value: 5 }
    ];
    const CORNERS = [];
    for (const x of [-CORE, CORE]) for (const y of [-CORE, CORE]) for (const z of [-CORE, CORE]) CORNERS.push([x, y, z]);

    const mul = (a, b) => [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
    ];
    const unit = (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
    const about = (axis, a) => { const s = Math.sin(a / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)]; };
    const matrix = ([x, y, z, w]) => [
      1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)
    ];
    const turn = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[3] * p[0] + m[4] * p[1] + m[5] * p[2], m[6] * p[0] + m[7] * p[1] + m[8] * p[2]];

    function slerp(a, b, k) {
      const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
      return unit([0, 1, 2, 3].map((i) => lerp(a[i], b[i] * s, k)));
    }

    function topOf(q) {
      const m = matrix(q);
      let best = null;
      let most = -2;
      for (const f of FACES) {
        const n = turn(m, f.n);
        if (n[1] > most) { most = n[1]; best = { f, n, up: n[1] }; }
      }
      return best;
    }

    function flatten(q) {
      const { n } = topOf(q);
      const len = Math.hypot(n[0], n[2]);
      if (len < 1e-6) return q;
      return unit(mul(about([-n[2] / len, 0, n[0] / len], Math.asin(clamp(len))), q));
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

    function align(from, to) {
      const dot = from[0] * to[0] + from[1] * to[1] + from[2] * to[2];
      if (dot > 0.99) return [0, 0, 0, 1];
      if (dot < -0.99) return about(Math.abs(from[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0], Math.PI);
      return about([from[1] * to[2] - from[2] * to[1], from[2] * to[0] - from[0] * to[2], from[0] * to[1] - from[1] * to[0]], Math.PI / 2);
    }

    const faceOf = (value) => FACES.find((f) => f.value === value).n;
    const pose = (value, yaw = 0) => unit(mul(about([0, 1, 0], yaw), align(faceOf(value), [0, 1, 0])));
    const relabel = (q, value, spin) => mul(align(faceOf(value), topOf(q).f.n), about(faceOf(value), spin * Math.PI / 2));

    function bounce(d, r, n, rise) {
      const { v, w } = d;
      const ux = v[0] + w[1] * r[2] - w[2] * r[1];
      const uy = v[1] + w[2] * r[0] - w[0] * r[2];
      const uz = v[2] + w[0] * r[1] - w[1] * r[0];
      const un = ux * n[0] + uy * n[1] + uz * n[2];
      const cx = r[1] * n[2] - r[2] * n[1];
      const cy = r[2] * n[0] - r[0] * n[2];
      const cz = r[0] * n[1] - r[1] * n[0];
      const j = (rise - un) / (1 + 6 * (cx * cx + cy * cy + cz * cz));
      return { j, cx, cy, cz };
    }

    function push(d, r, n, j) {
      d.v[0] += n[0] * j; d.v[1] += n[1] * j; d.v[2] += n[2] * j;
      d.w[0] += 6 * (r[1] * n[2] - r[2] * n[1]) * j;
      d.w[1] += 6 * (r[2] * n[0] - r[0] * n[2]) * j;
      d.w[2] += 6 * (r[0] * n[1] - r[1] * n[0]) * j;
    }

    function throwPair(room, rnd) {
      const dice = [0, 1].map((i) => ({
        p: [room.x + 1.4 + i * 0.5 + rnd() * 0.5, 1.7 + rnd() * 0.7 + i * 0.35, (i ? -0.55 : 0.6) + (rnd() - 0.5) * 0.5 + room.z * 0.25],
        v: [-lerp(9, 14.5, rnd()), lerp(0.5, 3, rnd()), (rnd() - 0.5) * 2.4],
        w: [(rnd() - 0.5) * 22, (rnd() - 0.5) * 9, lerp(8, 24, rnd())],
        q: unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]),
        film: [], still: 0
      }));
      let n = 0;
      for (; n < 330; n++) {
        for (const d of dice) {
          d.film.push([d.p[0], d.p[1], d.p[2], d.q[0], d.q[1], d.q[2], d.q[3]]);
          if (d.still > 8) continue;
          d.v[1] -= PULL * STEP;
          const m = matrix(d.q);
          const touch = [];
          for (const c of CORNERS) {
            const r = turn(m, c);
            if (d.p[1] + r[1] - SOFT < 0.004) {
              r[1] -= SOFT;
              const down = d.v[1] + d.w[2] * r[0] - d.w[0] * r[2];
              touch.push({ r, sum: 0, rise: down < -2.4 ? -down * 0.28 : 0 });
            }
          }
          for (let k = 0; k < 8; k++) {
            for (const c of touch) {
              const r = c.r;
              const un = d.v[1] + d.w[2] * r[0] - d.w[0] * r[2];
              const was = c.sum;
              c.sum = Math.max(0, was + (c.rise - un) / (1 + 6 * (r[0] * r[0] + r[2] * r[2])));
              push(d, r, [0, 1, 0], c.sum - was);
              const ux = d.v[0] + d.w[1] * r[2] - d.w[2] * r[1];
              const uz = d.v[2] + d.w[0] * r[1] - d.w[1] * r[0];
              const slip = Math.hypot(ux, uz);
              if (slip < 1e-6 || c.sum <= 0) continue;
              const t = [ux / slip, 0, uz / slip];
              const cx = r[1] * t[2];
              const cy = r[2] * t[0] - r[0] * t[2];
              const cz = -r[1] * t[0];
              push(d, r, t, -Math.min(slip / (1 + 6 * (cx * cx + cy * cy + cz * cz)), 0.46 * c.sum));
            }
          }
          const walls = [];
          if (d.p[0] < -room.x + 0.62 && d.v[0] < 0) walls.push([1, 0, 0]);
          if (d.p[0] > room.x - 0.62 && d.v[0] > 0) walls.push([-1, 0, 0]);
          if (d.p[2] < -room.z + 0.62 && d.v[2] < 0) walls.push([0, 0, 1]);
          if (d.p[2] > room.z - 0.62 && d.v[2] > 0) walls.push([0, 0, -1]);
          for (const w of walls) {
            const r = [-w[0] * 0.5, 0.15, -w[2] * 0.5];
            const { j } = bounce(d, r, w, -(d.v[0] * w[0] + d.v[2] * w[2]) * 0.3);
            if (j > 0) push(d, r, w, j);
          }
        }
        const [a, b] = dice;
        const gap = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]];
        const dist = Math.hypot(...gap) || 1;
        if (dist < 1.26) {
          const nrm = gap.map((v) => v / dist);
          const close = (b.v[0] - a.v[0]) * nrm[0] + (b.v[1] - a.v[1]) * nrm[1] + (b.v[2] - a.v[2]) * nrm[2];
          if (close < 0) {
            const j = -close * 0.62;
            for (let k = 0; k < 3; k++) { a.v[k] -= nrm[k] * j; b.v[k] += nrm[k] * j; }
            a.w[1] += j * 1.6;
            b.w[1] -= j * 1.2;
            a.still = 0;
            b.still = 0;
          }
          for (let k = 0; k < 3; k += 2) { a.p[k] -= nrm[k] * (1.26 - dist) * 0.3; b.p[k] += nrm[k] * (1.26 - dist) * 0.3; }
        }
        for (const d of dice) {
          if (d.still > 8) continue;
          let on = 0;
          const m = matrix(d.q);
          for (const c of CORNERS) if (d.p[1] + turn(m, c)[1] - SOFT < 0.01) on++;
          const drag = on > 2 ? 0.945 : on ? 0.99 : 0.9998;
          for (let k = 0; k < 3; k++) {
            d.w[k] *= drag;
            if (k !== 1 && on > 2) d.v[k] *= 0.955;
            d.p[k] += d.v[k] * STEP;
          }
          const dq = mul([d.w[0], d.w[1], d.w[2], 0], d.q);
          d.q = unit(d.q.map((o, k) => o + dq[k] * STEP / 2));
          const after = matrix(d.q);
          let low = 1;
          for (const c of CORNERS) low = Math.min(low, d.p[1] + turn(after, c)[1] - SOFT);
          if (low < 0) d.p[1] -= low * 0.7;
          const busy = Math.hypot(...d.v) + Math.hypot(...d.w) * 0.5;
          d.still = busy < 0.6 && topOf(d.q).up > 0.9993 ? d.still + 1 : 0;
        }
        if (dice.every((d) => d.still > 8)) break;
      }
      if (n >= 330) return null;
      const [a, b] = dice;
      if (Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) < 1.5) return null;
      for (const d of dice) {
        if (Math.abs(d.p[0]) > room.x - 0.66 || Math.abs(d.p[2]) > room.z - 0.6) return null;
        const flat = flatten(d.q);
        if (Math.abs(yawOf(flat)) > 0.66) return null;
        const tail = Math.min(20, d.film.length);
        for (let i = 0; i < tail; i++) {
          const f = d.film[d.film.length - tail + i];
          const k = smooth((i + 1) / tail);
          f[1] = lerp(f[1], 0.5, k);
          const s = slerp([f[3], f[4], f[5], f[6]], flat, k);
          for (let j = 0; j < 4; j++) f[3 + j] = s[j];
        }
        d.end = { x: d.p[0], y: 0.5, z: d.p[2], q: flat };
      }
      return { films: dice.map((d) => d.film), ends: dice.map((d) => d.end), ms: n * STEP * 1000 };
    }

    function toss(room, rnd = Math.random) {
      let spare = null;
      for (let i = 0; i < 90; i++) {
        const t = throwPair(room, rnd);
        if (!t) continue;
        if (t.ms > 520 && t.ms < 1150) return t;
        spare = spare || t;
        if (i > 50) break;
      }
      return spare;
    }
    return { STEP, SOFT, CORE, FACES, CORNERS, mul, unit, about, matrix, turn, slerp, topOf, yawOf, pose, relabel, toss };
  }

  const kit = tossing();
  const { STEP, SOFT, CORE, FACES, CORNERS, mul, about, matrix, turn, slerp, topOf, yawOf, pose, relabel, toss } = kit;
  const TILT = 63 * Math.PI / 180;
  const SIN = Math.sin(TILT);
  const COS = Math.cos(TILT);
  const SPOTS = {
    1: [[0, 0]],
    2: [[-1, -1], [1, 1]],
    3: [[-1, -1], [0, 0], [1, 1]],
    4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]]
  };

  function frameOf(film, ms) {
    const f = clamp(ms / 1000 / STEP, 0, film.length - 1);
    const i = Math.floor(f);
    const a = film[i];
    const b = film[Math.min(i + 1, film.length - 1)];
    const k = f - i;
    return { x: lerp(a[0], b[0], k), y: lerp(a[1], b[1], k), z: lerp(a[2], b[2], k), q: slerp([a[3], a[4], a[5], a[6]], [b[3], b[4], b[5], b[6]], k) };
  }

  const SUN = (() => { const l = [-0.42, 0.82, 0.38]; const n = Math.hypot(...l); return l.map((v) => v / n); })();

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

  function trace(c, pts, grow = 0) {
    c.beginPath();
    if (!grow) {
      pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    } else {
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[(i + n - 1) % n];
        const b = pts[i];
        const d = pts[(i + 1) % n];
        c.arc(b[0], b[1], grow, Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2, Math.atan2(d[1] - b[1], d[0] - b[0]) - Math.PI / 2);
      }
    }
    c.closePath();
  }

  const BASE = TONE.map((t) => mix('#080b0d', t.fill, 0.55));

  function draw(c, seat, s, view) {
    const tone = TONE[seat];
    const { px, ox, oy } = view;
    const alpha = view.alpha ?? 1;
    const lit = view.lit ?? 1;
    if (alpha <= 0.004) return;
    const m = matrix(s.q);
    const put = (x, y, z) => [ox + x * px, oy + (z * SIN - (y - 0.5) * COS) * px];
    const corners = CORNERS.map((k) => {
      const r = turn(m, k);
      return [r[0] + s.x, r[1] + s.y, r[2] + s.z];
    });
    const high = Math.max(0, s.y - 0.5);
    const g = SOFT * px;
    const dim = lerp(0.42, 1, lit);

    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const ground = hull(corners.map(([x, y, z]) => put(x + y * 0.2, 0, z + y * 0.12)));
    for (const [w, a] of [[1.4, 0.143], [0.7, 0.22], [0.1, 0.374]]) {
      c.globalAlpha = alpha * a / (1 + high * 1.5);
      c.fillStyle = '#000';
      trace(c, ground, g * (1 + w * (1 + high)));
      c.fill();
    }

    const shape = hull(corners.map((k) => put(...k)));
    const seen = FACES.map((f) => {
      const n = turn(m, f.n);
      return { f, n, face: n[1] * SIN + n[2] * COS, u: turn(m, f.u), v: turn(m, f.v) };
    }).filter((o) => o.face > 0.015);

    c.strokeStyle = tone.glow;
    for (const [w, a] of [[0.17, 0.1], [0.09, 0.24]]) {
      c.globalAlpha = alpha * a * lit;
      c.lineWidth = w * px;
      trace(c, shape, g);
      c.stroke();
    }
    c.globalAlpha = alpha;
    c.fillStyle = BASE[seat];
    trace(c, shape, g);
    c.fill();

    for (const o of seen) {
      const flat = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => put(...[s.x, s.y, s.z].map((v, k) => v + o.n[k] * 0.5 + (o.u[k] * a + o.v[k] * b) * CORE)));
      const sun = Math.max(0, o.n[0] * SUN[0] + o.n[1] * SUN[1] + o.n[2] * SUN[2]);
      c.fillStyle = mix(BASE[seat], tone.fill, 0.2 + sun * 0.8);
      c.strokeStyle = c.fillStyle;
      c.lineWidth = g * 0.95;
      trace(c, flat);
      c.fill();
      c.stroke();
    }

    c.strokeStyle = tone.core;
    c.lineWidth = Math.max(0.9, 0.024 * px);
    seen.forEach((a, i) => seen.slice(i + 1).forEach((b) => {
      const e = [a.n[1] * b.n[2] - a.n[2] * b.n[1], a.n[2] * b.n[0] - a.n[0] * b.n[2], a.n[0] * b.n[1] - a.n[1] * b.n[0]];
      const mid = [0, 1, 2].map((k) => (a.n[k] + b.n[k]) * (CORE + SOFT * Math.SQRT1_2));
      const ends = [-1, 1].map((way) => put(s.x + mid[0] + e[0] * way * CORE, s.y + mid[1] + e[1] * way * CORE, s.z + mid[2] + e[2] * way * CORE));
      c.globalAlpha = alpha * 0.8 * dim * clamp(Math.min(a.face, b.face) * 5);
      c.beginPath();
      c.moveTo(...ends[0]);
      c.lineTo(...ends[1]);
      c.stroke();
    }));
    c.globalAlpha = alpha * dim;
    c.lineWidth = Math.max(1.2, 0.036 * px);
    trace(c, shape, g);
    c.stroke();

    for (const o of seen) {
      const hub = put(s.x + o.n[0] * 0.5, s.y + o.n[1] * 0.5, s.z + o.n[2] * 0.5);
      c.save();
      c.transform(o.u[0] * px, (o.u[2] * SIN - o.u[1] * COS) * px, o.v[0] * px, (o.v[2] * SIN - o.v[1] * COS) * px, hub[0], hub[1]);
      const big = o.f.value === 1 ? 1.35 : 1;
      for (const [a, b] of SPOTS[o.f.value]) {
        for (const [r, color, k] of [[0.155, tone.glow, 0.16 * lit], [0.118, tone.glow, 0.26 * lit], [0.082, tone.core, lerp(0.32, 1, lit)]]) {
          c.globalAlpha = alpha * k;
          c.fillStyle = color;
          c.beginPath();
          c.arc(a * 0.235, b * 0.235, r * big, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.restore();
    }
    c.restore();
  }

  window.TablesDice = { toss, frameOf, relabel, mul, pose, slerp, yawOf, topOf, draw, about, SIN, source: () => `jobs.toss = (${tossing})().toss;` };
})();
