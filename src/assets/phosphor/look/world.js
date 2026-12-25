import { Builder } from './mesh.js';
import { lightmapUv } from './layout.js';

export function buildWorld(W, atlas, look) {
  const B = { floor: new Builder(), wall: new Builder(), block: new Builder(), paint: new Builder(), tread: new Builder(), sheet: new Builder(), dark: new Builder(), plate: new Builder() };
  const byPrim = new Map();
  for (const f of atlas.faces) {
    if (!byPrim.has(f.prim)) byPrim.set(f.prim, new Map());
    byPrim.get(f.prim).set(f.kind, f);
  }

  const P = (f, a, b, d) => [f.o[0] + f.u[0] * a + f.v[0] * b + f.n[0] * d, f.o[1] + f.u[1] * a + f.v[1] * b + f.n[1] * d, f.o[2] + f.u[2] * a + f.v[2] * b + f.n[2] * d];
  const worldU = (f, a) => f.u[0] !== 0 ? (f.o[0] + f.u[0] * a) * Math.sign(f.u[0]) : (f.o[2] + f.u[2] * a) * Math.sign(f.u[2] || 1);
  function vert(b, f, a, c, d, n, tint, seed, frame, uoff) {
    const fr = frame || [a, c, f.w, f.h];
    const uv = f.kind === 'py' ? [f.o[0] + f.u[0] * a, -(f.o[2] + f.v[2] * c)] : [worldU(f, a) + (uoff || 0), f.kind === 'slope' ? c : f.o[1] + c];
    return b.vert(P(f, a, c, d), n || f.n, f.u, uv, lightmapUv(f, atlas, Math.max(0, Math.min(f.w, a)), Math.max(0, Math.min(f.h, c))), [tint[0], tint[1], tint[2], seed], fr);
  }
  function rect(b, f, a0, b0, a1, b1, d, tint, seed, frame) {
    const fr = (a, c) => frame ? [a - frame[0], c - frame[1], frame[2] - frame[0], frame[3] - frame[1]] : null;
    const q = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, c]) => vert(b, f, a, c, d, null, tint, seed, fr(a, c)));
    b.quad(q[0], q[1], q[2], q[3]);
  }
  function slant(b, f, p0, p1, p2, p3, n, tint, seed) {
    const l = Math.hypot(...n), nn = n.map((v) => v / l);
    const w = [0, 1, 2].map((k) => f.u[k] * nn[0] + f.v[k] * nn[1] + f.n[k] * nn[2]);
    const q = [p0, p1, p2, p3].map(([a, c, d]) => vert(b, f, a, c, d, w, tint, seed));
    b.quad(q[0], q[1], q[2], q[3]);
  }

  const NAMES = [['nx', 'px'], ['ny', 'py'], ['nz', 'pz']];
  function chamfered(b, p, c, tint, seed) {
    const faces = byPrim.get(p.i);
    if (!faces) return;
    const has = (ax, s) => faces.has(NAMES[ax][s > 0 ? 1 : 0]);
    const at = (ax, s) => s > 0 ? p.max[ax] : p.min[ax];
    const coord = (f, q) => {
      const d = [q[0] - f.o[0], q[1] - f.o[1], q[2] - f.o[2]];
      return [Math.max(0, Math.min(f.w, d[0] * f.u[0] + d[1] * f.u[1] + d[2] * f.u[2])), Math.max(0, Math.min(f.h, d[0] * f.v[0] + d[1] * f.v[1] + d[2] * f.v[2]))];
    };
    const put = (q, n, f) => {
      const [x, y] = coord(f, q);
      const uv = f.kind === 'py' ? [q[0] * f.u[0], -q[2]] : [worldU(f, x), q[1]];
      return b.vert(q, n, f.u, uv, lightmapUv(f, atlas, x, y), [tint[0], tint[1], tint[2], seed], [x, y, f.w, f.h]);
    };
    for (const f of faces.values()) {
      const g = (v, s) => { const k = v.findIndex((x) => Math.abs(x) > 0.5); return has(k, v[k] * s) ? c : 0; };
      rect(b, f, g(f.u, -1), g(f.v, -1), f.w - g(f.u, 1), f.h - g(f.v, 1), 0, tint, seed);
    }
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
      const k = 3 - i - j;
      for (const si of [-1, 1]) for (const sj of [-1, 1]) {
        if (!has(i, si) || !has(j, sj)) continue;
        const fa = faces.get(NAMES[i][si > 0 ? 1 : 0]), ids = [];
        const k0 = p.min[k] + (has(k, -1) ? c : 0), k1 = p.max[k] - (has(k, 1) ? c : 0);
        for (const kk of [k0, k1]) {
          const q = [0, 0, 0], r = [0, 0, 0], ni = [0, 0, 0], nj = [0, 0, 0];
          q[i] = at(i, si); q[j] = at(j, sj) - sj * c; q[k] = kk;
          r[i] = at(i, si) - si * c; r[j] = at(j, sj); r[k] = kk;
          ni[i] = si; nj[j] = sj;
          ids.push(put(q, ni, fa), put(r, nj, fa));
        }
        b.quad(ids[0], ids[2], ids[3], ids[1]);
      }
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      if (!has(0, sx) || !has(1, sy) || !has(2, sz)) continue;
      const f = faces.get(NAMES[0][sx > 0 ? 1 : 0]), x = at(0, sx), y = at(1, sy), z = at(2, sz);
      b.tri(put([x, y - sy * c, z - sz * c], [sx, 0, 0], f), put([x - sx * c, y, z - sz * c], [0, sy, 0], f), put([x - sx * c, y - sy * c, z], [0, 0, sz], f));
    }
  }

  function wallFace(b, f, p) {
    const n = Math.max(1, Math.round(f.w / 3)), w = f.w / n, g = 0.022, dp = 0.016;
    for (let i = 0; i < n; i++) {
      const a0 = i * w, a1 = a0 + w, seed = ((p.seed * 97 + i * 0.618) % 1);
      const tone = 0.93 + 0.14 * ((seed * 7.77) % 1);
      const tint = [tone, tone, tone * (0.985 + 0.02 * ((seed * 3.3) % 1))];
      rect(b, f, a0 + g, 0, a1 - g, f.h, 0, tint, seed, [a0, 0, a1, f.h]);
      const fr = [0.012, 1, w, f.h];
      for (const [x0, x1, s] of [[a0, a0 + g, -1], [a1 - g, a1, 1]]) {
        const nn = [s * 0.6, 0, 0.8], l = 1;
        const wn = [0, 1, 2].map((k) => (f.u[k] * nn[0] + f.n[k] * nn[2]) / l);
        const d0 = s < 0 ? -dp : 0, d1 = s < 0 ? 0 : -dp;
        const dk = tint.map((v) => v * 0.8);
        const q = [vert(b, f, x0, 0, d0, wn, dk, seed, fr), vert(b, f, x1, 0, d1, wn, dk, seed, fr), vert(b, f, x1, f.h, d1, wn, dk, seed, fr), vert(b, f, x0, f.h, d0, wn, dk, seed, fr)];
        b.quad(q[0], q[1], q[2], q[3]);
      }
    }
  }

  function corrugate(b, f, a0, b0, a1, b1, front, depth, period, tint, seed, frame) {
    const n = Math.max(1, Math.round((a1 - a0) / period)), w = (a1 - a0) / n;
    const prof = [[0, 0], [0.27, 0], [0.5, -depth], [0.77, -depth], [1, 0]];
    const fr = (a, c) => [a - frame[0], c - frame[1], frame[2] - frame[0], frame[3] - frame[1]];
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
      const x0 = a0 + (i + prof[k][0]) * w, x1 = a0 + (i + prof[k + 1][0]) * w, d0 = front + prof[k][1], d1 = front + prof[k + 1][1];
      const dx = x1 - x0, dd = d1 - d0, l = Math.hypot(dx, dd);
      const wn = [0, 1, 2].map((q) => f.u[q] * (-dd / l) + f.n[q] * (dx / l));
      const v = [vert(b, f, x0, b0, d0, wn, tint, seed, fr(x0, b0)), vert(b, f, x1, b0, d1, wn, tint, seed, fr(x1, b0)), vert(b, f, x1, b1, d1, wn, tint, seed, fr(x1, b1)), vert(b, f, x0, b1, d0, wn, tint, seed, fr(x0, b1))];
      b.quad(v[0], v[1], v[2], v[3]);
    }
  }

  function lips(b, f, a0, b0, a1, b1, d, tint, seed) {
    slant(b, f, [a0, b0, 0], [a1, b0, 0], [a1, b0, -d], [a0, b0, -d], [0, 1, 0], tint, seed);
    slant(b, f, [a0, b1, 0], [a1, b1, 0], [a1, b1, -d], [a0, b1, -d], [0, -1, 0], tint, seed);
    slant(b, f, [a0, b0, 0], [a0, b1, 0], [a0, b1, -d], [a0, b0, -d], [1, 0, 0], tint, seed);
    slant(b, f, [a1, b0, 0], [a1, b1, 0], [a1, b1, -d], [a1, b0, -d], [-1, 0, 0], tint, seed);
  }

  function frameRects(b, f, l, bo, r, t, tint, seed) {
    rect(b, f, 0, 0, l, f.h, 0, tint, seed, [0, 0, f.w, f.h]);
    rect(b, f, f.w - r, 0, f.w, f.h, 0, tint, seed, [0, 0, f.w, f.h]);
    rect(b, f, l, 0, f.w - r, bo, 0, tint, seed, [0, 0, f.w, f.h]);
    rect(b, f, l, f.h - t, f.w - r, f.h, 0, tint, seed, [0, 0, f.w, f.h]);
  }

  const doors = [], sides = [];
  function container(p) {
    const faces = byPrim.get(p.i), b = B.paint, seed = p.seed, tint = p.tint;
    const frame = tint.map((v) => v * 0.86);
    for (const [k, f] of faces) {
      if (k === 'ny') { rect(B.dark, f, 0, 0, f.w, f.h, 0, [0.05, 0.05, 0.05], seed); continue; }
      if (k === 'py') {
        rect(b, f, 0, 0, 0.09, f.h, 0, frame, seed, [0, 0, f.w, f.h]); rect(b, f, f.w - 0.09, 0, f.w, f.h, 0, frame, seed, [0, 0, f.w, f.h]);
        rect(b, f, 0.09, 0, f.w - 0.09, 0.12, 0, frame, seed, [0, 0, f.w, f.h]); rect(b, f, 0.09, f.h - 0.12, f.w - 0.09, f.h, 0, frame, seed, [0, 0, f.w, f.h]);
        const n = 20, h = (f.h - 0.24) / n;
        for (let i = 0; i < n; i++) for (const [t0, t1, d0, d1] of [[0, 0.4, -0.004, -0.004], [0.4, 0.55, -0.004, -0.022], [0.55, 0.85, -0.022, -0.022], [0.85, 1, -0.022, -0.004]]) {
          const y0 = 0.12 + (i + t0) * h, y1 = 0.12 + (i + t1) * h, dy = y1 - y0, dd = d1 - d0;
          slant(b, f, [0.09, y0, d0], [f.w - 0.09, y0, d0], [f.w - 0.09, y1, d1], [0.09, y1, d1], [0, -dd, dy], tint, seed);
        }
        continue;
      }
      const end = f.w < 3;
      const pl = end ? 0.13 : 0.16, bo = 0.17, tp = end ? 0.13 : 0.09;
      frameRects(b, f, pl, bo, pl, tp, frame, seed);
      if (!end) {
        lips(b, f, pl, bo, f.w - pl, f.h - tp, 0.046, frame, seed);
        corrugate(b, f, pl, bo, f.w - pl, f.h - tp, -0.01, 0.036, 0.278, tint, seed, [0, 0, f.w, f.h]);
        sides.push({ f, p });
      } else if ((k === 'pz') !== (seed > 0.5)) {
        lips(b, f, pl, bo, f.w - pl, f.h - tp, 0.05, frame, seed);
        corrugate(b, f, pl, bo, f.w - pl, f.h - tp, -0.012, 0.036, 0.27, tint, seed, [0, 0, f.w, f.h]);
      } else {
        lips(b, f, pl, bo, f.w - pl, f.h - tp, 0.06, frame, seed);
        const mid = f.w / 2;
        for (const [x0, x1] of [[pl + 0.01, mid - 0.006], [mid + 0.006, f.w - pl - 0.01]]) {
          rect(b, f, x0, bo + 0.01, x1, bo + 0.1, -0.045, tint, seed, [0, 0, f.w, f.h]);
          rect(b, f, x0, f.h - tp - 0.1, x1, f.h - tp - 0.01, -0.045, tint, seed, [0, 0, f.w, f.h]);
          rect(b, f, x0, bo + 0.1, x0 + 0.07, f.h - tp - 0.1, -0.045, tint, seed, [0, 0, f.w, f.h]);
          rect(b, f, x1 - 0.07, bo + 0.1, x1, f.h - tp - 0.1, -0.045, tint, seed, [0, 0, f.w, f.h]);
          corrugate(b, f, x0 + 0.07, bo + 0.1, x1 - 0.07, f.h - tp - 0.1, -0.045, 0.02, 0.29, tint, seed, [0, 0, f.w, f.h]);
        }
        doors.push({ f, p, bo, tp, pl });
      }
    }
  }

  function framedPanel(b, f, fw, d, pitch, tint, seed) {
    const n = Math.max(1, Math.round(f.w / pitch)), dk = tint.map((v) => v * 0.94), F = [0, 0, f.w, f.h];
    rect(b, f, 0, 0, f.w, fw, 0, dk, seed, F); rect(b, f, 0, f.h - fw, f.w, f.h, 0, dk, seed, F);
    for (let i = 0; i <= n; i++) {
      const a = i === 0 ? 0 : i === n ? f.w - fw : i / n * f.w - fw / 2;
      rect(b, f, a, fw, a + fw, f.h - fw, 0, dk, seed, F);
    }
    for (let i = 0; i < n; i++) {
      const a0 = i === 0 ? fw : i / n * f.w + fw / 2, a1 = i === n - 1 ? f.w - fw : (i + 1) / n * f.w - fw / 2;
      lips(b, f, a0, fw, a1, f.h - fw, d, dk, seed);
      rect(b, f, a0, fw, a1, f.h - fw, -d, tint, seed, F);
    }
  }

  const crates = [];
  function louvre(b, f, a0, b0, a1, b1, d, tint, seed) {
    const n = Math.max(3, Math.round((b1 - b0) / 0.075)), h = (b1 - b0) / n, F = [0, 0, f.w, f.h], dk = tint.map((v) => v * 0.9);
    rect(B.dark, f, a0, b0, a1, b1, -d - 0.03, [0.02, 0.02, 0.02], seed, F);
    for (let i = 0; i < n; i++) { const y = b0 + i * h; slant(b, f, [a0, y, -d + 0.012], [a1, y, -d + 0.012], [a1, y + h * 0.9, -d - 0.022], [a0, y + h * 0.9, -d - 0.022], [0, 0.42, 0.9], dk, seed); }
    rect(b, f, a0 - 0.025, b0 - 0.025, a0, b1 + 0.02, -d + 0.013, tint, seed, F); rect(b, f, a1, b0 - 0.025, a1 + 0.025, b1 + 0.02, -d + 0.013, tint, seed, F);
  }

  function cabinet(b, f, p) {
    const n = Math.max(1, Math.round(f.w / 1.05)), fw = 0.05, d = 0.026, w = f.w / n, tint = p.tint, seed = p.seed, dk = tint.map((v) => v * 0.93), F = [0, 0, f.w, f.h], y0 = 0.12;
    rect(b, f, 0, 0, f.w, y0, 0, tint.map((v) => v * 0.45), seed, F); rect(b, f, 0, f.h - fw, f.w, f.h, 0, dk, seed, F);
    for (let i = 0; i <= n; i++) { const a = i === 0 ? 0 : i === n ? f.w - fw : i * w - fw / 2; rect(b, f, a, y0, a + fw, f.h - fw, 0, dk, seed, F); }
    for (let i = 0; i < n; i++) {
      const a0 = i === 0 ? fw : i * w + fw / 2, a1 = i === n - 1 ? f.w - fw : (i + 1) * w - fw / 2, open = f.h > 1.3 && (i + Math.floor(seed * 7)) % 2 === 0;
      lips(b, f, a0, y0, a1, f.h - fw, d, dk, seed);
      if (open) {
        const l0 = f.h * 0.56, l1 = f.h - fw - 0.16;
        rect(b, f, a0, y0, a1, l0, -d, tint, seed, F); rect(b, f, a0, l1, a1, f.h - fw, -d, tint, seed, F);
        rect(b, f, a0, l0, a0 + 0.1, l1, -d, tint, seed, F); rect(b, f, a1 - 0.1, l0, a1, l1, -d, tint, seed, F);
        louvre(b, f, a0 + 0.1, l0, a1 - 0.1, l1, d, tint, seed);
      } else rect(b, f, a0, y0, a1, f.h - fw, -d, tint, seed, F);
      crates.push({ f, p, a0, a1, open, i, d });
    }
  }

  function channel(b, f, tint, seed) {
    const t = Math.min(0.07, f.h * 0.24), d = 0.045, F = [0, 0, f.w, f.h];
    rect(b, f, 0, 0, f.w, t, 0, tint, seed, F); rect(b, f, 0, f.h - t, f.w, f.h, 0, tint, seed, F);
    slant(b, f, [0, t, 0], [f.w, t, 0], [f.w, t, -d], [0, t, -d], [0, 1, 0], tint, seed);
    slant(b, f, [0, f.h - t, 0], [f.w, f.h - t, 0], [f.w, f.h - t, -d], [0, f.h - t, -d], [0, -1, 0], tint, seed);
    rect(b, f, 0, t, f.w, f.h - t, -d, tint, seed, F);
  }

  for (const p of W.prims) {
    const faces = byPrim.get(p.i);
    if (!faces) continue;
    if (p.role === 'floor') { for (const f of faces.values()) rect(B.floor, f, 0, 0, f.w, f.h, 0, [1, 1, 1], p.seed); }
    else if (p.role === 'wall') {
      for (const [k, f] of faces) {
        if (k === 'py' || k === 'ny') rect(B.wall, f, 0, 0, f.w, f.h, 0, [0.95, 0.95, 0.95], p.seed);
        else wallFace(B.wall, f, p);
      }
    } else if (p.role === 'block') chamfered(B.block, p, 0.03, [1, 1, 1], p.seed);
    else if (p.role === 'container') container(p);
    else if (p.role === 'sheet') {
      for (const [k, f] of faces) {
        if (k === 'py' || k === 'ny') rect(B.sheet, f, 0, 0, f.w, f.h, 0, p.tint, p.seed);
        else corrugate(B.sheet, f, 0, 0, f.w, f.h, 0, 0.034, 0.25, p.tint, p.seed, [0, 0, f.w, f.h]);
      }
    } else if (p.role === 'deck') {
      for (const [k, f] of faces) {
        if (k === 'py' || k === 'slope') rect(B.tread, f, 0, 0, f.w, f.h, 0, [1, 1, 1], p.seed);
        else if (k === 'ny') rect(B.paint, f, 0, 0, f.w, f.h, 0, p.tint.map((v) => v * 0.7), p.seed);
        else if (f.tri) {
          const hi = f.tri === 1 ? [f.w, f.h] : [0, f.h], v = [[0, 0], [f.w, 0], hi].map(([a, c]) => vert(B.paint, f, a, c, 0, null, p.tint, p.seed));
          B.paint.tri(v[0], v[1], v[2]);
        } else channel(B.paint, f, p.tint, p.seed);
      }
    } else if (p.role === 'crate') {
      for (const [k, f] of faces) {
        if (k === 'py') { rect(B.tread, f, 0.05, 0.05, f.w - 0.05, f.h - 0.05, -0.004, [1, 1, 1], p.seed); frameRects(B.paint, f, 0.05, 0.05, 0.05, 0.05, p.tint, p.seed); }
        else if (k === 'ny') rect(B.dark, f, 0, 0, f.w, f.h, 0, [0.05, 0.05, 0.05], p.seed);
        else if (look.cabinets) cabinet(B.paint, f, p);
        else framedPanel(B.paint, f, 0.07, 0.035, 0.95, p.tint, p.seed);
      }
    } else chamfered(B.paint, p, 0.014, p.tint, p.seed);
  }
  return { builders: B, doors, sides, crates, vert, P };
}
