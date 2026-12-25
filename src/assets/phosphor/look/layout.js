export const FACES = ['py', 'ny', 'px', 'nx', 'pz', 'nz', 'slope', 'tria', 'trib'];

export function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function readPrims(def, look) {
  const out = [];
  const raw = (def && def.prims) || [];
  const pal = look.boxes;
  raw.forEach((p, i) => {
    if (!p || !p.min || !p.max) return;
    const min = p.min.slice(0, 3), max = p.max.slice(0, 3);
    const d = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    const dir = p.dir || '+x';
    const o = { i, type: p.type === 'ramp' ? 'ramp' : 'box', min, max, d, mat: p.mat || 'concrete', axis: dir.indexOf('z') >= 0 ? 2 : 0, sign: dir.indexOf('-') >= 0 ? -1 : 1, role: 'block', seed: hash(i + 1) };
    const thin = Math.min(d[0], d[2]), long = Math.max(d[0], d[2]);
    const near = (a, b) => Math.abs(a - b) < 0.06;
    if (o.mat === 'concrete') {
      if (min[1] < 0 && d[0] * d[2] > 600) o.role = 'floor';
      else if (long > 12 && d[1] > 2.2) o.role = 'wall';
      else o.role = 'block';
    } else if (o.type === 'ramp') o.role = 'deck';
    else if (long > 20 && d[1] > 3) o.role = 'sheet';
    else if (near(d[0], 2.4) && near(d[1], 2.6) && near(d[2], 6)) o.role = 'container';
    else if (thin < 0.9 && d[1] > 1.5) o.role = 'post';
    else if (thin < 0.9 && d[1] < 1) o.role = 'rail';
    else if (d[1] <= 0.45) o.role = 'deck';
    else o.role = 'crate';
    if (o.role === 'container') o.tint = pal[(i * 5 + Math.floor(i / 3)) % pal.length];
    else if (o.role === 'crate') o.tint = pal[i % 2];
    else if (o.role === 'deck' || o.role === 'rail' || o.role === 'post') o.tint = ((o.role === 'rail' && look.rail) || look.steel).slice();
    else if (o.role === 'sheet') o.tint = look.sheet.slice();
    else o.tint = [1, 1, 1];
    o.albedo = o.role === 'floor' ? look.floor.albedo : o.role === 'wall' ? look.wall.albedo : o.role === 'block' ? look.block.albedo : o.tint.slice();
    out.push(o);
  });
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const o of out) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], o.min[k]); mx[k] = Math.max(mx[k], o.max[k]); }
  const floor = out.find((o) => o.role === 'floor');
  return { prims: out, min: mn, max: mx, floor, play: floor ? [floor.min[0], floor.min[2], floor.max[0], floor.max[2]] : [mn[0], mn[2], mx[0], mx[2]] };
}

export function rampHeight(p, x, z) {
  const v = p.axis === 0 ? x : z;
  let t = (v - p.min[p.axis]) / (p.max[p.axis] - p.min[p.axis]);
  if (p.sign < 0) t = 1 - t;
  t = Math.max(0, Math.min(1, t));
  return p.min[1] + (p.max[1] - p.min[1]) * t;
}

export function inside(p, x, y, z, e) {
  if (x < p.min[0] + e || x > p.max[0] - e || y < p.min[1] + e || y > p.max[1] - e || z < p.min[2] + e || z > p.max[2] - e) return false;
  return p.type !== 'ramp' || y < rampHeight(p, x, z) - e;
}

export function topAt(W, x, z, limit) {
  let best = -1e9, who = null;
  for (const p of W.prims) {
    if (x < p.min[0] || x > p.max[0] || z < p.min[2] || z > p.max[2]) continue;
    const h = p.type === 'ramp' ? rampHeight(p, x, z) : p.max[1];
    if (h <= limit && h > best) { best = h; who = p; }
  }
  return who ? { y: best, p: who } : null;
}

function faceList(p) {
  const [x0, y0, z0] = p.min, [x1, y1, z1] = p.max;
  const f = [];
  const add = (kind, o, u, v, w, h, n, tri) => f.push({ prim: p.i, kind, o, u, v, w, h, n, tri: tri || 0 });
  if (p.type === 'ramp') {
    const span = p.max[p.axis] - p.min[p.axis], hh = y1 - y0, L = Math.hypot(span, hh);
    if (p.axis === 0) {
      if (p.sign > 0) add('slope', [x0, y0, z1], [span / L, hh / L, 0], [0, 0, -1], L, z1 - z0, [-hh / L, span / L, 0]);
      else add('slope', [x1, y0, z0], [-span / L, hh / L, 0], [0, 0, 1], L, z1 - z0, [hh / L, span / L, 0]);
      if (p.sign > 0) add('px', [x1, y0, z1], [0, 0, -1], [0, 1, 0], z1 - z0, hh, [1, 0, 0]);
      else add('nx', [x0, y0, z0], [0, 0, 1], [0, 1, 0], z1 - z0, hh, [-1, 0, 0]);
      add('pz', [x0, y0, z1], [1, 0, 0], [0, 1, 0], span, hh, [0, 0, 1], p.sign > 0 ? 1 : 2);
      add('nz', [x1, y0, z0], [-1, 0, 0], [0, 1, 0], span, hh, [0, 0, -1], p.sign > 0 ? 2 : 1);
    } else {
      if (p.sign > 0) add('slope', [x0, y0, z0], [0, hh / L, span / L], [1, 0, 0], L, x1 - x0, [0, span / L, -hh / L]);
      else add('slope', [x1, y0, z1], [0, hh / L, -span / L], [-1, 0, 0], L, x1 - x0, [0, span / L, hh / L]);
      if (p.sign > 0) add('pz', [x0, y0, z1], [1, 0, 0], [0, 1, 0], x1 - x0, hh, [0, 0, 1]);
      else add('nz', [x1, y0, z0], [-1, 0, 0], [0, 1, 0], x1 - x0, hh, [0, 0, -1]);
      add('px', [x1, y0, z1], [0, 0, -1], [0, 1, 0], span, hh, [1, 0, 0], p.sign > 0 ? 2 : 1);
      add('nx', [x0, y0, z0], [0, 0, 1], [0, 1, 0], span, hh, [-1, 0, 0], p.sign > 0 ? 1 : 2);
    }
    add('ny', [x0, y0, z0], [1, 0, 0], [0, 0, 1], x1 - x0, z1 - z0, [0, -1, 0]);
    return f;
  }
  add('py', [x0, y1, z1], [1, 0, 0], [0, 0, -1], x1 - x0, z1 - z0, [0, 1, 0]);
  add('ny', [x0, y0, z0], [1, 0, 0], [0, 0, 1], x1 - x0, z1 - z0, [0, -1, 0]);
  add('px', [x1, y0, z1], [0, 0, -1], [0, 1, 0], z1 - z0, y1 - y0, [1, 0, 0]);
  add('nx', [x0, y0, z0], [0, 0, 1], [0, 1, 0], z1 - z0, y1 - y0, [-1, 0, 0]);
  add('pz', [x0, y0, z1], [1, 0, 0], [0, 1, 0], x1 - x0, y1 - y0, [0, 0, 1]);
  add('nz', [x1, y0, z0], [-1, 0, 0], [0, 1, 0], x1 - x0, y1 - y0, [0, 0, -1]);
  return f;
}

export function pointOn(f, a, b, off) {
  const o = off || 0;
  return [f.o[0] + f.u[0] * a + f.v[0] * b + f.n[0] * o, f.o[1] + f.u[1] * a + f.v[1] * b + f.n[1] * o, f.o[2] + f.u[2] * a + f.v[2] * b + f.n[2] * o];
}

function hidden(W, f) {
  const N = 9;
  const [px0, pz0, px1, pz1] = W.play;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const a = f.w * (0.02 + 0.96 * i / (N - 1)), b = f.h * (0.02 + 0.96 * j / (N - 1));
    if (f.tri === 1 && b / f.h > a / f.w) continue;
    if (f.tri === 2 && b / f.h > 1 - a / f.w) continue;
    const q = pointOn(f, a, b, 0.012);
    if (q[1] < 0 || q[0] < px0 || q[0] > px1 || q[2] < pz0 || q[2] > pz1) continue;
    let covered = false;
    for (const p of W.prims) if (p.i !== f.prim && inside(p, q[0], q[1], q[2], 0)) { covered = true; break; }
    if (!covered) return false;
  }
  return true;
}

export function buildFaces(W) {
  const faces = [];
  for (const p of W.prims) {
    for (const f of faceList(p)) {
      if (p.role === 'floor' && f.kind !== 'py') continue;
      if (hidden(W, f)) continue;
      f.role = p.role;
      const big = f.w * f.h > 700;
      const d = Math.min(big ? 8 : 10, 1000 / Math.max(f.w, f.h));
      f.cw = Math.max(3, Math.ceil(f.w * d) + 1);
      f.ch = Math.max(3, Math.ceil(f.h * d) + 1);
      f.rot = false;
      faces.push(f);
    }
  }
  const order = faces.map((f, i) => i).sort((a, b) => {
    const A = faces[a], B = faces[b];
    const ha = Math.min(A.cw, A.ch), hb = Math.min(B.cw, B.ch);
    return hb - ha || a - b;
  });
  const AW = 1024;
  let x = 1, y = 1, row = 0;
  for (const i of order) {
    const f = faces[i];
    f.rot = f.ch > f.cw;
    const w = f.rot ? f.ch : f.cw, h = f.rot ? f.cw : f.ch;
    if (x + w + 1 > AW) { x = 1; y += row + 2; row = 0; }
    f.cx = x; f.cy = y;
    x += w + 2;
    row = Math.max(row, h);
  }
  const need = y + row + 1;
  const AH = Math.ceil(need / 4) * 4;
  return { faces, width: AW, height: AH };
}

export function lightmapUv(f, atlas, a, b) {
  const s = f.w > 0 ? a / f.w : 0, t = f.h > 0 ? b / f.h : 0;
  const i = 0.5 + s * (f.cw - 1), j = 0.5 + t * (f.ch - 1);
  return f.rot ? [(f.cx + j) / atlas.width, (f.cy + i) / atlas.height] : [(f.cx + i) / atlas.width, (f.cy + j) / atlas.height];
}

export function projectStrips(W, strips) {
  const runs = [];
  for (const s of strips || []) {
    if (!s || !s.from || !s.to) continue;
    const a = s.from, b = s.to;
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const limit = Math.max(a[1], b[1]) + 0.06;
    const color = s.color || [0.43, 0.95, 0.77];
    if (len < 0.01) continue;
    const n = Math.max(2, Math.ceil(len / 0.02));
    let cur = null;
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t];
    const hx = (b[0] - a[0]) / len, hz = (b[2] - a[2]) / len;
    for (let i = 0; i <= n; i++) {
      const [x, z] = at(i / n);
      const hit = topAt(W, x, z, limit);
      if (!hit) { cur = null; continue; }
      if (cur && cur.p === hit.p) { cur.to = [x, hit.y, z]; continue; }
      if (cur && Math.abs(cur.to[1] - hit.y) > 0.02) {
        const up = hit.y > cur.to[1];
        const box = up ? hit.p : cur.p;
        let q = [x, z];
        const [qx, qz] = at((i - 1) / n);
        for (let k = 0; k < 8; k++) {
          const mx = (q[0] + qx) / 2, mz = (q[1] + qz) / 2;
          const inBox = mx >= box.min[0] && mx <= box.max[0] && mz >= box.min[2] && mz <= box.max[2];
          if (inBox === up) q = [mx, mz]; else break;
        }
        const ex = [Math.abs(q[0] - box.min[0]), Math.abs(q[0] - box.max[0]), Math.abs(q[1] - box.min[2]), Math.abs(q[1] - box.max[2])];
        const m = ex.indexOf(Math.min(...ex));
        const nn = m === 0 ? [-1, 0, 0] : m === 1 ? [1, 0, 0] : m === 2 ? [0, 0, -1] : [0, 0, 1];
        const vx = m === 0 ? box.min[0] : m === 1 ? box.max[0] : q[0], vz = m === 2 ? box.min[2] : m === 3 ? box.max[2] : q[1];
        const lo = Math.max(box.min[1], Math.min(cur.to[1], hit.y)), hi = Math.max(cur.to[1], hit.y);
        cur.to = [vx, cur.to[1], vz];
        runs.push({ from: [vx, lo, vz], to: [vx, hi, vz], n: nn, color, vertical: true, p: box });
        cur = { from: [vx, hit.y, vz], to: [x, hit.y, z], p: hit.p, color };
        runs.push(cur);
        continue;
      }
      cur = { from: [x, hit.y, z], to: [x, hit.y, z], p: hit.p, color, hx, hz };
      runs.push(cur);
    }
  }
  const out = [];
  for (const r of runs) {
    const L = Math.hypot(r.to[0] - r.from[0], r.to[1] - r.from[1], r.to[2] - r.from[2]);
    if (L < 0.04) continue;
    if (!r.n) {
      if (r.p.type === 'ramp') {
        const span = r.p.max[r.p.axis] - r.p.min[r.p.axis], hh = r.p.max[1] - r.p.min[1], l = Math.hypot(span, hh);
        const g = -hh / l * r.p.sign;
        r.n = [r.p.axis === 0 ? g : 0, span / l, r.p.axis === 2 ? g : 0];
      } else r.n = [0, 1, 0];
    }
    r.len = L;
    r.role = r.p.role;
    out.push(r);
  }
  return out;
}

export function lampList(def, look) {
  const out = (look.lights || []).map((l) => ({ pos: l.pos, color: l.color, power: l.power }));
  for (const l of (def && def.lights) || []) {
    if (!l || !l.pos) continue;
    const c = l.color || [1, 0.9, 0.75];
    out.push({ pos: l.pos.slice(0, 3), color: c.slice(0, 3), power: (l.intensity || 6) * 0.62 * look.lamp });
  }
  return out;
}

export function probeGrid(W, look) {
  const [x0, z0, x1, z1] = W.play;
  const nx = Math.max(2, Math.round((x1 - x0) / 2.4)), nz = Math.max(2, Math.round((z1 - z0) / 2.4)), ys = look.ys;
  return { x0: x0 + 0.5, z0: z0 + 0.5, dx: (x1 - x0 - 1) / (nx - 1), dz: (z1 - z0 - 1) / (nz - 1), nx, nz, ys };
}
