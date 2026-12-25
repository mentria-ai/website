import * as THREE from 'three';
import { Builder, addBox, addTube as tube } from './mesh.js';
import { lightmapUv, projectStrips, hash } from './layout.js';

const PAINTED = [0.48, 0, 0, 0], GALV = [0.46, 0.75, 0, 0], RUBBER = [0.8, 0, 0, 0];
const DARK = [0.045, 0.048, 0.052, 0], ZINC = [0.42, 0.43, 0.44, 0], GREY = [0.17, 0.18, 0.185, 0];
export const MINT = [0.16, 0.9, 0.56], AMBER = [0.95, 0.42, 0.02];

export function routeColor(c) { return c[0] > c[2] ? AMBER : c[2] > 0.95 ? [0.13, 0.5, 1] : MINT; }

export class GlowBuilder {
  constructor() { this.p = []; this.n = []; this.g = []; this.o = []; this.i = []; }
  strip(a, b, s, h, n, c) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), parts = Math.max(1, Math.ceil(L / 2.5)), at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    if (parts > 1) { for (let i = 0; i < parts; i++) this.strip(at(i / parts), at((i + 1) / parts - 1e-6), s, h, n, c); return; }
    const k = this.p.length / 3;
    for (const [q, g] of [[a, -1], [a, 1], [b, 1], [b, -1]]) { this.p.push(...q); this.n.push(...n); this.g.push(...c); this.o.push(s[0] * g, s[1] * g, s[2] * g, h); }
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  quad(q, n, c) {
    const k = this.p.length / 3;
    for (const v of q) { this.p.push(...v); this.n.push(...n); this.g.push(...c); this.o.push(0, 0, 0, 0); }
    const a = q[0], b = q[1], d = q[2];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const s = (u[1] * w[2] - u[2] * w[1]) * n[0] + (u[2] * w[0] - u[0] * w[2]) * n[1] + (u[0] * w[1] - u[1] * w[0]) * n[2];
    if (s >= 0) this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); else this.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
  }
  ring(r, h, z, col) {
    const seg = 64, k = this.p.length / 3;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
      for (const g of [-1, 1]) { this.p.push(x * r, y * r, z); this.n.push(0, 0, 1); this.g.push(...col); this.o.push(x * g, y * g, 0, h); }
      if (i) this.i.push(k + i * 2 - 2, k + i * 2 - 1, k + i * 2 + 1, k + i * 2 - 2, k + i * 2 + 1, k + i * 2);
    }
  }
  disc(c, r, n, col, core) {
    const seg = 18, k = this.p.length / 3;
    this.p.push(...c); this.n.push(...n); this.g.push(...(core || col)); this.o.push(0, 0, 0, 0);
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2;
      this.p.push(c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r); this.n.push(...n); this.g.push(...col); this.o.push(0, 0, 0, 0);
      if (i) { if (n[1] > 0) this.i.push(k, k + i + 1, k + i); else this.i.push(k, k + i, k + i + 1); }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('aOff', new THREE.BufferAttribute(new Float32Array(this.o), 4));
    g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(this.g), 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}

export function markAtlas() {
  const S = 1024, H = 1536, c = document.createElement('canvas');
  c.width = S; c.height = H;
  const g = c.getContext('2d');
  g.clearRect(0, 0, S, H);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 64, 64);
  const rects = { solid: [16 / S, 1 - 48 / H, 48 / S, 1 - 16 / H] };
  g.fillStyle = '#060606';
  g.beginPath(); g.ellipse(112, 32, 22, 13, 0, 0, 7); g.fill();
  rects.hole = [80 / S, 1 - 64 / H, 144 / S, 1];
  g.fillStyle = '#fff';
  let x = 0, y = 72, row = 0;
  function text(key, str, px, font, stencil) {
    g.font = (font || '700 ') + px + 'px "Helvetica Neue", Arial, sans-serif';
    g.textBaseline = 'middle';
    const lines = str.split('\n');
    const w = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 12, h = Math.ceil(px * 1.12 * lines.length) + 8;
    if (x + w > S) { x = 0; y += row + 4; row = 0; }
    lines.forEach((l, i) => g.fillText(l, x + 6, y + 4 + px * 1.12 * (i + 0.52)));
    if (stencil) {
      g.globalCompositeOperation = 'destination-out';
      for (let q = px * 0.46; q < w; q += px * 0.62) g.fillRect(x + q, y, Math.max(3, px * 0.045), h);
      g.globalCompositeOperation = 'source-over';
    }
    rects[key] = [x / S, 1 - (y + h) / H, (x + w) / S, 1 - y / H];
    rects[key].aspect = w / h;
    x += w + 6; row = Math.max(row, h);
    return rects[key];
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.premultiplyAlpha = false;
  return { tex, rects, text, done() { tex.needsUpdate = true; } };
}

export function buildDressing(W, atlas, def, world, look, marks) {
  const steel = new Builder(), air = new Builder(), wire = new Builder(), mark = new Builder(), glow = new GlowBuilder(), signs = new GlowBuilder();
  const addTube = (b, from, to, r0, r1, seg, color, opts) => tube(r0 < 0.12 && r1 < 0.12 ? air : b, from, to, r0, r1, seg, color, opts);
  const byPrim = new Map();
  for (const f of atlas.faces) { if (!byPrim.has(f.prim)) byPrim.set(f.prim, new Map()); byPrim.get(f.prim).set(f.kind, f); }
  const on = (f, q) => { const d = [q[0] - f.o[0], q[1] - f.o[1], q[2] - f.o[2]]; return [d[0] * f.u[0] + d[1] * f.u[1] + d[2] * f.u[2], d[0] * f.v[0] + d[1] * f.v[1] + d[2] * f.v[2]]; };
  function markQuad(f, pts, uvs, tint, a, lift, edge) {
    const ids = pts.map(([x, y], i) => {
      const p = world.P(f, x, y, lift === undefined ? 0.003 : lift);
      return mark.vert(p, f.n, f.u, uvs[i], lightmapUv(f, atlas, Math.max(0, Math.min(f.w, x)), Math.max(0, Math.min(f.h, y))), [tint[0], tint[1], tint[2], a === undefined ? 1 : a], edge ? edge(i) : [0, 0, 0, 0]);
    });
    mark.quad(ids[0], ids[1], ids[2], ids[3]);
  }
  function markRect(f, a0, b0, a1, b1, r, tint, a, lift) {
    markQuad(f, [[a0, b0], [a1, b0], [a1, b1], [a0, b1]], [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]], tint, a, lift);
  }
  const solid = marks.rects.solid, mid = [(solid[0] + solid[2]) / 2, (solid[1] + solid[3]) / 2];
  const flat4 = [mid, mid, mid, mid];
  function line(f, p0, p1, w, tint, a) {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2;
    markQuad(f, [[p0[0] - nx, p0[1] - ny], [p1[0] - nx, p1[1] - ny], [p1[0] + nx, p1[1] + ny], [p0[0] + nx, p0[1] + ny]], flat4, tint, a, undefined, (i) => { const k = (i < 2 ? -2 : 2) / w; return [0, 1, 2].map((j) => (f.u[j] * nx + f.v[j] * ny) * k).concat(w / 2); });
  }

  const strips = projectStrips(W, def.strips);
  for (const r of strips) {
    const faces = byPrim.get(r.p.i);
    if (!faces) continue;
    let f = null;
    for (const g of faces.values()) if (g.n[0] * r.n[0] + g.n[1] * r.n[1] + g.n[2] * r.n[2] > 0.99) f = g;
    if (!f) continue;
    const col = routeColor(r.color), a = on(f, r.from), b = on(f, r.to);
    const paint = col === MINT ? [0.1, 0.5, 0.32] : col === AMBER ? [0.7, 0.32, 0.02] : [0.1, 0.32, 0.6];
    line(f, a, b, 0.17, paint, 0.94);
    const d = [r.to[0] - r.from[0], r.to[1] - r.from[1], r.to[2] - r.from[2]], n = r.n;
    let s = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]];
    const sl = Math.hypot(...s) || 1; s = s.map((v) => v / sl);
    const lift = (q) => [q[0] + n[0] * 0.007, q[1] + n[1] * 0.007, q[2] + n[2] * 0.007];
    glow.strip(lift(r.from), lift(r.to), s, 0.016, n, col);
  }

  for (const p of W.prims) {
    const faces = byPrim.get(p.i);
    if (!faces) continue;
    const cx = (p.min[0] + p.max[0]) / 2, cz = (p.min[2] + p.max[2]) / 2;
    if (p.role === 'wall' || p.role === 'sheet') {
      addBox(steel, [cx, p.max[1] + 0.045, cz], [p.d[0] + 0.09, 0.09, p.d[2] + 0.09], GREY, { f: PAINTED });
      addBox(steel, [cx, p.max[1] - 0.05, cz], [p.d[0] + 0.05, 0.1, p.d[2] + 0.05], GREY, { f: PAINTED });
      if (p.d[1] >= 3.2) for (const f of faces.values()) {
        if (Math.abs(f.n[1]) > 0.5 || f.w < 3) continue;
        const y = f.h > 7 ? 4.4 : f.h - 0.42;
        const q = (x, yy, d) => world.P(f, x, yy, d);
        const m = q(f.w / 2, y + 0.02, 0.012), sz = [Math.abs(f.u[0]) * f.w + Math.abs(f.n[0]) * 0.024, 0.09, Math.abs(f.u[2]) * f.w + Math.abs(f.n[2]) * 0.024];
        addBox(steel, m, sz, DARK, { f: PAINTED });
        signs.strip(q(0, y + 0.014, 0.0265), q(f.w, y + 0.014, 0.0265), [0, 1, 0], 0.014, f.n, MINT);
      }
    }
  }

  let n = 0;
  const walled = [];
  const labels = ['A-01', 'A-02', 'B-03', 'B-04', 'C-05', 'C-06', 'D-07', 'D-08', 'E-09', 'E-10', 'F-11', 'F-12'];
  labels.forEach((l) => marks.text(l, l, 118, '800 ', true));
  for (const p of W.prims) {
    if (p.role !== 'wall') continue;
    for (const f of (byPrim.get(p.i) || new Map()).values()) {
      if (Math.abs(f.n[1]) > 0.5 || f.w < 14) continue;
      const k = Math.max(1, Math.floor(f.w / 34));
      for (let i = 0; i < k; i++) {
        const r = marks.rects[labels[n++ % labels.length]];
        const slot = f.w / Math.max(1, Math.round(f.w / 3)), bay = look.trim === 'ribs' && Math.abs(f.n[0]) > 0.5 ? f.w / Math.round(f.w / 9) : slot, at = (Math.floor((i + 0.5) / k * f.w / bay) + 0.5) * bay, h = Math.min(0.85, f.h * 0.24), w = Math.min(slot * 0.86, h * r.aspect);
        const y = Math.min(1.7, f.h * 0.5), spot = [at - w / 2, y, at + w / 2, y + w / r.aspect];
        markRect(f, ...spot, r, [0.68, 0.68, 0.65], 0.9);
        walled.push({ f, spot });
      }
    }
  }

  const floor = W.floor && byPrim.get(W.floor.i) && byPrim.get(W.floor.i).get('py');
  if (floor) {
    const g = (x, z) => on(floor, [x, W.floor.max[1], z]);
    const white = [0.55, 0.55, 0.52], yellow = [0.55, 0.36, 0.06];
    const [x0, z0, x1, z1] = W.play;
    const L2 = (a, b, c, d, t, col, o) => line(floor, g(a, b), g(c, d), t, col, o);
    const frame = (a, b, c, d, t, col, o) => { L2(a, b, c, b, t, col, o); L2(c, b, c, d, t, col, o); L2(c, d, a, d, t, col, o); L2(a, d, a, b, t, col, o); };
    const around = (role, e, t, o) => { for (const p of W.prims) if (role(p) && p.min[1] < 0.1) frame(Math.max(x0 + 0.1, p.min[0] - e), p.min[2] - e, Math.min(x1 - 0.1, p.max[0] + e), p.max[2] + e, t, hash(p.i) > 0.5 ? white : yellow, o); };
    const hatch = (a, b, c, d, step, t, col, o) => {
      const w = c - a, h = d - b;
      for (let s = step; s < w + h; s += step) L2(a + Math.min(s, w), b + Math.max(0, s - w), a + Math.max(0, s - h), b + Math.min(s, h), t, col, o);
    };
    const dashes = (x, a, b, on2, gap, t, col, o) => { for (let z = a; z > b; z -= on2 + gap) L2(x, z, x, Math.max(b, z - on2), t, col, o); };
    const ring = (cx, cz, r, t, col, o) => { const n = 40; for (let i = 0; i < n; i++) { const p = i / n * 6.28319, q = (i + 1) / n * 6.28319; L2(cx + Math.cos(p) * r, cz + Math.sin(p) * r, cx + Math.cos(q) * r, cz + Math.sin(q) * r, t, col, o); } };
    const number = (str, cx, cz, h, col, o) => { const r = marks.text('fl' + str, str, 150, '800 ', true), c = g(cx, cz), w = h * r.aspect; markRect(floor, c[0] - w / 2, c[1] - h / 2, c[0] + w / 2, c[1] + h / 2, r, col, o); };
    const isBox = (p) => p.role === 'crate' || p.role === 'block';
    if (look.marks === 'bays') {
      around((p) => p.role === 'container', 0.3, 0.1, 0.72);
      L2(-25, 2, 25, 2, 0.16, yellow, 0.7);
    } else if (look.marks === 'lanes') {
      for (const x of [x0 + 0.8, x1 - 0.8]) L2(x, z0 + 0.8, x, z1 - 0.8, 0.12, white, 0.6);
      for (let i = 0; i < 9; i++) L2(-11 + i, 1.2, -10.3 + i, 2.4, 0.24, white, 0.75);
      for (let i = 0; i < 12; i++) L2(7, z0 + 14 + i * 7.5, 7, z0 + 17 + i * 7.5, 0.12, white, 0.5);
    } else if (look.marks === 'tower') {
      frame(-7.4, -21.4, 7.4, -0.6, 0.14, yellow, 0.75);
      hatch(-7.4, -0.6, 7.4, 0.8, 0.9, 0.16, yellow, 0.7);
      hatch(-7.4, -22.8, 7.4, -21.4, 0.9, 0.16, yellow, 0.7);
      for (const x of [x0 + 0.9, x1 - 0.9]) L2(x, z0 + 0.9, x, z1 - 0.9, 0.12, white, 0.55);
      for (let i = 0; i < 9; i++) { L2(x0 + 0.9, 8 - i * 6.5, x0 + 6, 8 - i * 6.5, 0.12, white, 0.5); L2(x1 - 0.9, 8 - i * 6.5, x1 - 4.4, 8 - i * 6.5, 0.12, white, 0.45); }
      number('2', -14, 3, 3.6, white, 0.55); number('4', 13, -14, 3.6, white, 0.5);
      around(isBox, 0.35, 0.1, 0.6);
    } else if (look.marks === 'gates') {
      for (const x of [x0 + 0.9, x1 - 0.9]) L2(x, z0 + 0.9, x, z1 - 0.9, 0.14, white, 0.6);
      [-9, -25, -41, -57, -73, -93].forEach((z, i) => {
        for (const d of [-1.9, 1.9]) L2(x0 + 0.9, z + d, x1 - 0.9, z + d, 0.12, i % 2 ? white : yellow, 0.55);
        number(String(i + 1), i % 2 ? -7 : 7, z, 2.7, white, 0.62);
      });
      dashes(0, 8, z0 + 4, 3, 4.5, 0.14, white, 0.45);
      around(isBox, 0.3, 0.1, 0.6);
    } else {
      around(isBox, 0.35, 0.1, 0.62);
      for (const x of [x0 + 0.9, x1 - 0.9]) L2(x, z0 + 0.9, x, z1 - 0.9, 0.14, white, 0.5);
      ring(-1, -56, 5.2, 0.2, yellow, 0.7); ring(-1, -56, 4.4, 0.1, white, 0.6); number('5', -1, -56, 4.6, white, 0.6);
      hatch(12, -46.4, 25.4, -44.6, 0.9, 0.16, yellow, 0.7);
      hatch(-22.6, -28.2, -15.4, -26.4, 0.9, 0.16, yellow, 0.65);
      dashes(6, 14, -30, 3, 4.5, 0.14, white, 0.4); dashes(10, -48, z0 + 3, 3, 4.5, 0.14, white, 0.4); dashes(-15, 14, z0 + 3, 3, 4.5, 0.14, white, 0.4);
    }
  }

  world.doors.forEach(({ f, p, bo, tp, pl }, i) => {
    const mid2 = f.w / 2, y0 = bo - 0.02, y1 = f.h - tp + 0.02;
    for (const x of [pl + 0.26, mid2 - 0.2, mid2 + 0.2, f.w - pl - 0.26]) {
      addTube(steel, world.P(f, x, y0, -0.021), world.P(f, x, y1, -0.021), 0.017, 0.017, 7, ZINC, { f: GALV, cap: false });
      for (const y of [y0 + 0.06, 0.95, 1.5, y1 - 0.06]) addBox(steel, world.P(f, x, y, -0.03), [Math.abs(f.u[0]) * 0.09 + Math.abs(f.n[0]) * 0.05, 0.05, Math.abs(f.u[2]) * 0.09 + Math.abs(f.n[2]) * 0.05], ZINC, { f: GALV });
      const s = x < mid2 ? 1 : -1;
      addTube(steel, world.P(f, x, 1.12, -0.012), world.P(f, x + s * (x === mid2 - 0.2 || x === mid2 + 0.2 ? -0.3 : 0.3), 1.1, -0.012), 0.011, 0.011, 5, ZINC, { f: GALV });
    }
    addBox(steel, world.P(f, mid2, f.h / 2, -0.04), [Math.abs(f.u[0]) * 0.03 + Math.abs(f.n[0]) * 0.02, f.h - bo - tp - 0.04, Math.abs(f.u[2]) * 0.03 + Math.abs(f.n[2]) * 0.02], [0.02, 0.02, 0.02, 0], { f: RUBBER });
  });
  const codes = ['MTRU 204417 3', 'MTRU 771052 8', 'PHLU 310886 0', 'PHLU 562209 5', 'YRDU 118740 2', 'YRDU 930461 7'];
  if (world.sides.length) {
    codes.forEach((c) => marks.text(c, c, 44, '700 '));
    marks.text('22G1', '22G1', 40, '700 ');
    marks.text('tare', 'MAX GROSS   30 480 KG\nTARE              2 230 KG\nNET            28 250 KG\nCU CAP       33.2 CU M', 20, '600 ');
    for (let i = 0; i < 10; i++) marks.text('bay' + i, String(i), 150, '800 ');
  }
  const ink = (p) => p.tint[0] + p.tint[1] + p.tint[2] > 0.85 ? [0.03, 0.03, 0.035] : [0.62, 0.62, 0.6];
  const fit = (f, key, x, y, h, p, a, lift) => { const r = marks.rects[key], w = h * r.aspect; markRect(f, x - w, y, x, y + h, r, ink(p), a, lift); return w; };
  world.sides.forEach(({ f, p }) => {
    const c = codes[p.i % codes.length];
    fit(f, c, f.w - 0.36, f.h - 0.5, 0.2, p, 0.92, -0.006);
    fit(f, '22G1', f.w - 0.36, f.h - 0.72, 0.17, p, 0.92, -0.006);
    const num = String(10 + p.i % 80), h = 1.05;
    let x = 1.0 + h * 1.3;
    const r1 = marks.rects['bay' + num[1]], r0 = marks.rects['bay' + num[0]];
    markRect(f, x - h * r1.aspect, 0.86, x, 0.86 + h, r1, ink(p), 0.62, -0.006);
    x -= h * r1.aspect * 0.86;
    markRect(f, x - h * r0.aspect, 0.86, x, 0.86 + h, r0, ink(p), 0.62, -0.006);
  });
  world.doors.forEach(({ f, p }) => {
    const c = codes[p.i % codes.length];
    fit(f, c, f.w - 0.34, f.h - 0.42, 0.115, p, 0.95, -0.042);
    fit(f, 'tare', f.w - 0.42, f.h - 0.95, 0.4, p, 0.9, -0.042);
  });
  if (world.crates.length) {
    const units = ['U-104', 'U-117', 'U-120', 'U-133', 'U-146', 'U-159'], caution = [0.62, 0.4, 0.03];
    units.forEach((c) => marks.text(c, c, 60, '800 '));
    marks.text('volt', 'DANGER\n400 V', 54, '800 ');
    for (const { f, p, a0, a1, open, i, d } of world.crates) {
      const w = a1 - a0, out = (x, y) => world.P(f, x, y, -d + 0.02);
      if (i === 0 && f.h > 0.8) { const r = marks.rects[units[p.i % units.length]], h = Math.min(0.17, w * 0.2); markRect(f, a0 + 0.07, f.h - 0.07 - h, a0 + 0.07 + h * r.aspect, f.h - 0.07, r, ink(p), 0.85, -d + 0.003); }
      if (!open && i % 2 && f.h > 1) { const r = marks.rects.volt, h = 0.2; markRect(f, a1 - 0.1 - h * r.aspect, f.h * 0.6, a1 - 0.1, f.h * 0.6 + h, r, caution, 0.9, -d + 0.003); }
      const x = a1 - 0.08, y = Math.min(1.05, f.h * 0.5);
      addBox(steel, out(x, y), [Math.abs(f.u[0]) * 0.035 + Math.abs(f.n[0]) * 0.03, 0.2, Math.abs(f.u[2]) * 0.035 + Math.abs(f.n[2]) * 0.03], DARK, { f: PAINTED });
      for (const t of [0.2, 0.8]) addBox(steel, world.P(f, a0 + 0.02, f.h * t, -d + 0.012), [Math.abs(f.u[0]) * 0.03 + Math.abs(f.n[0]) * 0.02, 0.11, Math.abs(f.u[2]) * 0.03 + Math.abs(f.n[2]) * 0.02], ZINC, { f: GALV });
    }
  }
  for (const { f, p } of world.sides.concat(world.doors)) {
    const r = marks.rects.hole;
    for (const x of [0.085, f.w - 0.085]) for (const y of [0.06, f.h - 0.06]) markRect(f, x - 0.07, y - 0.055, x + 0.07, y + 0.055, r, [1, 1, 1], 1, 0.002);
  }

  const props = (def.props || []).filter((q) => q && q.type === 'lamp' && q.pos);
  let top = 0;
  for (const p of W.prims) top = Math.max(top, p.max[1]);
  const H = top + 4.2, placed = [], hung = [];
  for (const q of props) {
    const [x, y, z] = q.pos;
    let roof = null;
    for (const p of W.prims) if (p.type !== 'ramp' && x > p.min[0] && x < p.max[0] && z > p.min[2] && z < p.max[2] && p.min[1] > y + 0.2 && (roof === null || p.min[1] < roof)) roof = p.min[1];
    hung.push(roof);
    if (roof === null && !placed.some((b) => Math.abs(b - z) < 4)) placed.push(z);
  }
  const x0 = W.min[0] - 1.1, x1 = W.max[0] + 1.1, deep = 0.9;
  const lineAt = new Map();
  placed.forEach((z, n2) => {
    const kind = look.over === 'bridge' ? (n2 % 3 === 1 ? 'bridge' : 'cable') : look.over;
    if (kind === 'truss') {
      lineAt.set(z, () => H);
      for (const [dy, dz] of [[0, 0], [deep, -0.4], [deep, 0.4]]) addTube(steel, [x0, H + dy, z + dz], [x1, H + dy, z + dz], 0.05, 0.05, 7, GREY, { f: PAINTED, cap: false });
      const k = Math.round((x1 - x0) / 1.5), w = (x1 - x0) / k;
      for (let i = 0; i < k; i++) {
        const a = x0 + i * w, b = a + w / 2, c = a + w;
        for (const s of [-0.4, 0.4]) { addTube(steel, [a, H + deep, z + s], [b, H, z], 0.022, 0.022, 5, GREY, { f: PAINTED, cap: false }); addTube(steel, [b, H, z], [c, H + deep, z + s], 0.022, 0.022, 5, GREY, { f: PAINTED, cap: false }); }
        addTube(steel, [a, H + deep, z - 0.4], [a, H + deep, z + 0.4], 0.02, 0.02, 5, GREY, { f: PAINTED, cap: false });
      }
      for (const x of [x0, x1]) for (const s of [-0.4, 0.4]) addBox(steel, [x, (H + deep) / 2 - 0.3, z + s], [0.16, H + deep + 0.6, 0.16], GREY, { f: PAINTED });
    } else if (kind === 'cable') {
      const h = top + 2.6, sag = (x1 - x0) * 0.03, at = (x) => { const t = (x - x0) / (x1 - x0) * 2 - 1; return h - sag * (1 - t * t); };
      lineAt.set(z, at);
      for (let i = 0; i < 18; i++) { const a = x0 + (x1 - x0) * i / 18, b = x0 + (x1 - x0) * (i + 1) / 18; tube(wire, [a, at(a), z], [b, at(b), z], 0.018, 0.018, 5, DARK, { f: GALV, cap: false }); }
      for (const [x, s] of [[x0 + 0.8, -1], [x1 - 0.8, 1]]) {
        addTube(steel, [x, top, z], [x, h + 0.25, z], 0.085, 0.065, 9, ZINC, { f: GALV });
        addBox(steel, [x, top + 0.02, z], [0.4, 0.05, 0.4], GREY, { f: PAINTED });
        addTube(steel, [x + s * 0.02, h, z], [x + s * 0.5, top + 0.1, z], 0.014, 0.014, 5, DARK, { f: GALV, cap: false });
      }
    } else {
      const h = top + 2.4;
      lineAt.set(z, () => h);
      for (const x of [x0 - 0.2, x1 + 0.2]) for (const s of [-1.1, 1.1]) addBox(steel, [x, h / 2 - 0.2, z + s], [0.26, h + 0.6, 0.26], GREY, { f: PAINTED });
      for (const s of [-1.1, 1.1]) for (const y of [0, 1.5]) addBox(steel, [(x0 + x1) / 2, h + y, z + s], [x1 - x0 + 0.6, 0.2, 0.14], GREY, { f: PAINTED });
      const k = 12, w = (x1 - x0) / k;
      for (let i = 0; i < k; i++) for (const s of [-1.1, 1.1]) { const a = x0 + i * w; addTube(steel, [a, h, z + s], [a + w, h + 1.5, z + s], 0.045, 0.045, 5, GREY, { f: PAINTED, cap: false }); addBox(steel, [a, h + 0.75, z + s], [0.09, 1.5, 0.09], GREY, { f: PAINTED }); }
      for (let i = 0; i <= k; i++) addBox(steel, [x0 + i * w, h, z], [0.12, 0.12, 2.2], GREY, { f: PAINTED });
      [[-0.68, 0.24, [0.42, 0.44, 0.45, 0]], [-0.08, 0.3, [0.46, 0.47, 0.47, 0]], [0.52, 0.17, [0.13, 0.3, 0.36, 0]], [0.86, 0.1, [0.42, 0.3, 0.06, 0]]].forEach(([dz, r, c]) => {
        addTube(steel, [x0 - 0.6, h + 0.12 + r, z + dz], [x1 + 0.6, h + 0.12 + r, z + dz], r, r, 14, c, { f: [0.38, 0.35, 0, 0], cap: false });
        for (let i = 1; i < 6; i++) addTube(steel, [x0 + (x1 - x0) * i / 6 - 0.05, h + 0.12 + r, z + dz], [x0 + (x1 - x0) * i / 6 + 0.05, h + 0.12 + r, z + dz], r * 1.16, r * 1.16, 14, ZINC, { f: GALV });
      });
    }
  });
  const lamps = [];
  props.forEach((q, i) => {
    const [x, y, z] = q.pos;
    let gz = z, end = hung[i];
    if (end === null) { gz = placed.reduce((a, b) => Math.abs(b - z) < Math.abs(a - z) ? b : a, placed[0]); end = lineAt.get(gz)(x); }
    tube(wire, [x, y + 0.34, z], [x, end, gz], 0.012, 0.012, 5, DARK, { f: RUBBER, cap: false });
    if (hung[i] !== null) addTube(steel, [x, end - 0.04, z], [x, end, z], 0.07, 0.07, 10, DARK, { f: PAINTED });
    addTube(steel, [x, y + 0.12, z], [x, y + 0.34, z], 0.13, 0.09, 14, DARK, { f: PAINTED });
    addTube(steel, [x, y - 0.03, z], [x, y + 0.12, z], 0.26, 0.13, 20, DARK, { f: PAINTED, cap: false });
    const c = routeColor(q.color || MINT);
    signs.disc([x, y - 0.02, z], 0.1, [0, -1, 0], c.map((v) => 0.5 + v * 1.2), c.map((v) => 1.1 + v * 1.6));
    signs.disc([x, y - 0.012, z], 0.235, [0, -1, 0], c.map((v) => 0.05 + v * 0.45), c.map((v) => 0.4 + v * 1.1));
    signs.strip([x - 0.2, y - 0.032, z], [x + 0.2, y - 0.032, z], [0, 1, 0], 0.011, [0, 0, 1], c.map((v) => 0.3 + v * 0.8));
    signs.strip([x, y - 0.032, z - 0.2], [x, y - 0.032, z + 0.2], [0, 1, 0], 0.011, [1, 0, 0], c.map((v) => 0.3 + v * 0.8));
    lamps.push({ pos: [x, y - 0.02, z], color: c });
  });

  const long = W.prims.filter((p) => p.role === 'wall' && p.d[2] > 60 && p.d[0] <= 1);
  for (const p of long) for (const f of (byPrim.get(p.i) || new Map()).values()) {
    if (Math.abs(f.n[0]) < 0.5) continue;
    const left = p.min[0] < 0, box = (a, y, d, w, h, t, c, m) => addBox(steel, world.P(f, a, y, d), [t, h, w], c, { f: m || PAINTED });
    if (look.trim === 'pipes') {
      const y = 3.35;
      for (const [r0, r1] of (left ? [[0.07, 0.517], [0.583, 0.933]] : [[0.05, 0.333], [0.433, 0.9]])) {
        const a0 = r0 * f.w, a1 = r1 * f.w;
        for (const [dy, r] of [[0, 0.03], [0.13, 0.021], [0.22, 0.021]]) addTube(steel, world.P(f, a0, y + dy, 0.055), world.P(f, a1, y + dy, 0.055), r, r, 8, ZINC, { f: GALV });
        for (let a = a0 + 0.8; a < a1; a += 3) box(a, y + 0.1, 0.03, 0.05, 0.36, 0.06, DARK);
        for (const a of [a0, a1]) { box(a, y + 0.02, 0.07, 0.46, 0.62, 0.14, GREY); addTube(steel, world.P(f, a, y + 0.3, 0.05), world.P(f, a, f.h - 0.1, 0.05), 0.022, 0.022, 7, ZINC, { f: GALV }); }
      }
    } else if (look.trim === 'ladders') {
      for (const t of (left ? [0.16, 0.52, 0.84] : [0.3, 0.68])) {
        const a = Math.round(t * f.w / 3) * 3 + 1.5, y0 = 3.1, y1 = f.h + 0.9;
        for (const s of [-0.24, 0.24]) addTube(steel, world.P(f, a + s, y0, 0.2), world.P(f, a + s, y1, 0.2), 0.024, 0.024, 7, ZINC, { f: GALV });
        for (let y = y0 + 0.15; y < y1; y += 0.3) addTube(steel, world.P(f, a - 0.24, y, 0.2), world.P(f, a + 0.24, y, 0.2), 0.013, 0.013, 5, ZINC, { f: GALV, cap: false });
        for (let y = y0 + 0.4; y < f.h; y += 1.8) for (const s of [-0.24, 0.24]) box(a + s, y, 0.1, 0.05, 0.05, 0.2, ZINC, GALV);
        for (let y = y0 + 1.5; y < y1; y += 0.95) { let prev = null; for (let i = 0; i <= 8; i++) { const q = i / 8 * Math.PI, n2 = world.P(f, a - Math.cos(q) * 0.36, y, 0.2 + Math.sin(q) * 0.55); if (prev) addTube(steel, prev, n2, 0.013, 0.013, 4, ZINC, { f: GALV, cap: false }); prev = n2; } }
      }
      const y = 3.0;
      for (const [r0, r1] of [[0.03, 0.97]]) { box((r0 + r1) / 2 * f.w, y, 0.09, (r1 - r0) * f.w, 0.03, 0.18, GREY); for (const d of [0.02, 0.17]) box((r0 + r1) / 2 * f.w, y + 0.05, d, (r1 - r0) * f.w, 0.1, 0.012, GREY); for (const [d, r] of [[0.06, 0.024], [0.11, 0.018]]) addTube(steel, world.P(f, r0 * f.w, y + 0.04, d), world.P(f, r1 * f.w, y + 0.04, d), r, r, 6, DARK, { f: RUBBER, cap: false }); }
    } else if (look.trim === 'ribs') {
      const n2 = Math.round(f.w / 9), w = f.w / n2;
      for (let i = 1; i < n2; i++) { box(i * w, f.h / 2, 0.03, 0.36, f.h, 0.06, [0.085, 0.09, 0.1, 0]); for (const s of [-0.22, 0.22]) box(i * w + s, f.h / 2, 0.008, 0.08, f.h, 0.016, [0.085, 0.09, 0.1, 0]); for (let y = 0.4; y < f.h; y += 1.3) for (const s of [-0.22, 0.22]) box(i * w + s, y, 0.02, 0.03, 0.03, 0.014, ZINC, GALV); }
    }
  }
  for (const q of look.lights || []) {
    const [x, y, z] = q.pos, s = x < 0 ? 1 : -1, wall = x < 0 ? W.play[0] : W.play[2];
    addBox(steel, [(x + wall) / 2, y + 0.14, z], [Math.abs(x - wall) + 0.04, 0.05, 0.07], DARK, { f: PAINTED });
    addBox(steel, [x + s * 0.05, y + 0.1, z], [0.34, 0.12, 0.46], DARK, { f: PAINTED });
    signs.quad([[x - 0.1, y + 0.035, z - 0.2], [x + 0.2 * s, y + 0.035, z - 0.2], [x + 0.2 * s, y + 0.035, z + 0.2], [x - 0.1, y + 0.035, z + 0.2]], [0, -1, 0], q.color.map((v) => v * 3.2));
  }
  return { walled, steel, air, wire, mark, glow, signs, lamps, strips, top: H };
}

