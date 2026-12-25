import * as THREE from 'three';

export class Builder {
  constructor() { this.p = []; this.n = []; this.t = []; this.u = []; this.l = []; this.c = []; this.f = []; this.i = []; }
  vert(p, n, t, u, l, c, f) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.t.push(t[0], t[1], t[2]);
    this.u.push(u[0], u[1]); this.l.push(l[0], l[1]); this.c.push(c[0], c[1], c[2], c[3]); this.f.push(f[0], f[1], f[2], f[3]);
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) {
    const P = this.p, N = this.n;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const d = x * (N[a * 3] + N[b * 3] + N[c * 3]) + y * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + z * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (d < 0) this.i.push(a, c, b); else this.i.push(a, b, c);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  get empty() { return this.i.length === 0; }
  geometry() {
    const g = new THREE.BufferGeometry();
    const set = (k, a, s) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), s));
    set('position', this.p, 3); set('normal', this.n, 3); set('aT', this.t, 3); set('uv', this.u, 2); set('aL', this.l, 2); set('aC', this.c, 4); set('aF', this.f, 4);
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1));
    g.computeBoundingSphere();
    return g;
  }
}

const NOL = [1, 0], NOF = [0, 0, 0, 0];

export function addBox(b, c, s, color, opts) {
  const o = opts || {};
  const r = o.r || null;
  const ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const rot = (v) => {
    if (!r) return v;
    const q = r;
    const x = v[0], y = v[1], z = v[2];
    const ix = q.w * x + q.y * z - q.z * y, iy = q.w * y + q.z * x - q.x * z, iz = q.w * z + q.x * y - q.y * x, iw = -q.x * x - q.y * y - q.z * z;
    return [ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z, iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x];
  };
  for (let k = 0; k < 3; k++) for (const g of [-1, 1]) {
    const n = ax[k].map((v) => v * g), u = ax[(k + 1) % 3], v = ax[(k + 2) % 3];
    const su = s[(k + 1) % 3] / 2, sv = s[(k + 2) % 3] / 2, sn = s[k] / 2;
    const ids = [];
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const q = rot([n[0] * sn + u[0] * su * i + v[0] * sv * j, n[1] * sn + u[1] * su * i + v[1] * sv * j, n[2] * sn + u[2] * su * i + v[2] * sv * j]);
      const uv = Math.abs(u[1]) > 0.5 ? [sv * j, su * i] : [su * i, sv * j];
      ids.push(b.vert([c[0] + q[0], c[1] + q[1], c[2] + q[2]], rot(n), rot(u), uv, NOL, color, o.f || NOF));
    }
    b.quad(ids[0], ids[1], ids[2], ids[3]);
  }
}

export function addTube(b, from, to, r0, r1, seg, color, opts) {
  const o = opts || {};
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], L = Math.hypot(...d);
  if (L < 1e-5) return;
  const w = d.map((v) => v / L);
  const h = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let u = [w[1] * h[2] - w[2] * h[1], w[2] * h[0] - w[0] * h[2], w[0] * h[1] - w[1] * h[0]];
  const ul = Math.hypot(...u); u = u.map((v) => v / ul);
  const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  const ring = [], thin = [1, r0 < 0.12 && r1 < 0.12 ? Math.max(r0, r1) : 0];
  for (let i = 0; i <= seg; i++) {
    const a = i / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    const n = [u[0] * ca + v[0] * sa, u[1] * ca + v[1] * sa, u[2] * ca + v[2] * sa];
    const A = b.vert([from[0] + n[0] * r0, from[1] + n[1] * r0, from[2] + n[2] * r0], n, w, [i / seg * r0 * 6.283, 0], thin, color, o.f || NOF);
    const B = b.vert([to[0] + n[0] * r1, to[1] + n[1] * r1, to[2] + n[2] * r1], n, w, [i / seg * r0 * 6.283, L], thin, color, o.f || NOF);
    ring.push([A, B]);
  }
  for (let i = 0; i < seg; i++) b.quad(ring[i][0], ring[i + 1][0], ring[i + 1][1], ring[i][1]);
  if (o.cap !== false) for (const [e, r, s] of [[from, r0, -1], [to, r1, 1]]) {
    if (r < 1e-4) continue;
    const n = w.map((x) => x * s);
    const m = b.vert(e, n, u, [0, 0], NOL, color, o.f || NOF);
    let prev = null;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2, ca = Math.cos(a) * r, sa = Math.sin(a) * r;
      const q = b.vert([e[0] + u[0] * ca + v[0] * sa, e[1] + u[1] * ca + v[1] * sa, e[2] + u[2] * ca + v[2] * sa], n, u, [ca, sa], NOL, color, o.f || NOF);
      if (prev !== null) b.tri(m, prev, q);
      prev = q;
    }
  }
}

export function addSphere(b, c, r, seg, rings, color, opts) {
  const o = opts || {}, rows = [], y0 = o.from === undefined ? 0 : o.from;
  for (let j = 0; j <= rings; j++) {
    const t = y0 + (1 - y0) * j / rings, a = t * Math.PI, y = -Math.cos(a), q = Math.sin(a), row = [];
    for (let i = 0; i <= seg; i++) {
      const p = i / seg * Math.PI * 2, n = [Math.cos(p) * q, y, Math.sin(p) * q];
      row.push(b.vert([c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r], n, [-Math.sin(p), 0, Math.cos(p)], [i / seg * r * 6.283, t * r * 3.1416], NOL, color, o.f || NOF));
    }
    rows.push(row);
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) b.quad(rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]);
}
