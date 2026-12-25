import * as THREE from 'three';
import { Builder, addBox, addTube as tube, addSphere } from './mesh.js';
import { GlowBuilder } from './dressing.js';
import { hash } from './layout.js';
import { COMMON, TONE } from './glsl.js';

const PAINTED = [0.48, 0, 0, 0], GALV = [0.46, 0.75, 0, 0], RUBBER = [0.8, 0, 0, 0];
const DARK = [0.045, 0.048, 0.052, 0], ZINC = [0.42, 0.43, 0.44, 0], GREY = [0.17, 0.18, 0.185, 0];

function tower(b, x, z, w, l, y0, y1, rot, seed) {
  const c = Math.cos(rot), s = Math.sin(rot), at = (a, y, d) => [x + a * c + d * s, y, z - a * s + d * c], dir = (a, d) => [a * c + d * s, 0, -a * s + d * c], h = y1 - y0;
  for (const [n, u, half, len] of [[[0, 1], [1, 0], l / 2, w], [[0, -1], [-1, 0], l / 2, w], [[1, 0], [0, -1], w / 2, l], [[-1, 0], [0, 1], w / 2, l]]) {
    const nn = dir(...n), uu = dir(...u), side = seed + n[0] * 0.13 + n[1] * 0.29;
    const v = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([a, t]) => b.vert(at(n[0] * half + u[0] * a * len / 2, y0 + h * t, n[1] * half + u[1] * a * len / 2), nn, uu, [(a + 1) / 2 * len, h * t], [0, 0], [side, seed, 0, 0], [len, h, 0, 0]));
    b.quad(v[0], v[1], v[2], v[3]);
  }
  const r = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, d]) => b.vert(at(a * w / 2, y1, d * l / 2), [0, 1, 0], [1, 0, 0], [0, 0], [0, 0], [seed, 2, 0, 0], [1, 1, 0, 0]));
  b.quad(r[0], r[1], r[2], r[3]);
}

export function towerMaterial(shared) {
  const direct = shared.tier === 0;
  return new THREE.ShaderMaterial({
    name: 'real-tower', defines: direct ? { DIRECT: '' } : {}, uniforms: shared.uniforms,
    vertexShader: 'attribute vec4 aC; attribute vec4 aF; varying vec3 vP; varying vec3 vN; varying vec2 vU; varying vec4 vC; varying vec4 vF; void main() { vP = position; vN = normal; vU = uv; vC = aC; vF = aF; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: COMMON + (direct ? TONE : '') + `
varying vec3 vP; varying vec3 vN; varying vec2 vU; varying vec4 vC; varying vec4 vF;
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 n = normalize(vN), v = normalize(cameraPosition - vP);
  vec4 nz = texture2D(tNoise, vU * 0.004 + vC.x);
  float kind = fract(vC.y * 7.13);
  vec3 wall = mix(vec3(0.16, 0.15, 0.14), mix(vec3(0.09, 0.075, 0.07), vec3(0.2, 0.19, 0.185), fract(kind * 5.0)), step(0.4, kind)) * (0.8 + 0.4 * nz.r);
  vec3 E = irrSH(n);
  vec3 c = wall / PI * (E + uSunE * max(dot(n, uSunDir), 0.0));
  if (n.y < 0.5 && vC.y < 1.9) {
    float bay = mix(1.5, 2.3, fract(kind * 3.0)), n1 = max(1.0, floor(vF.x / bay)), n2 = max(1.0, floor(vF.y / 3.5));
    vec2 q = vec2(vU.x / vF.x * n1, vU.y / vF.y * n2), id = floor(q), f = fract(q), w = fwidth(q) + 1e-4;
    vec2 lo = mix(vec2(0.1, 0.24), vec2(0.03, 0.1), step(0.55, kind)), hi = 1.0 - vec2(lo.x, lo.y * 0.5);
    vec2 a = smoothstep(lo - w, lo + w, f) * (1.0 - smoothstep(hi - w, hi + w, f));
    float far = smoothstep(0.45, 1.3, max(w.x, w.y)), win = mix(a.x * a.y, 0.62, far);
    vec3 r = reflect(-v, n);
    float fr = 0.05 + 0.95 * pow(1.0 - sat(dot(n, v)), 5.0);
    vec3 glass = envAt(vec3(r.x, max(r.y, 0.03), r.z), 0.25) * (0.1 + fr * 0.8) * (0.75 + 0.5 * h1(id + vC.x));
    float suite = h1(vec2(floor(id.x / 4.0), id.y) + vC.x * 31.0), on = step(mix(0.93, 0.3, step(0.76, suite)), h1(id * 1.31 + vC.x * 17.0));
    vec3 tint = mix(vec3(1.0, 0.62, 0.3), vec3(0.86, 0.93, 1.0), step(0.72, h1(id.yy + vC.x * 5.0)) * 0.8);
    vec3 lamp = tint * (0.35 + 1.1 * h1(id * 2.7 + 3.0) * h1(id.yx + 7.0)) * mix(on, 0.24, far) * 1.25;
    lamp *= mix(0.72 + 0.28 * smoothstep(0.0, 0.7, f.y), 1.0, far);
    c = mix(c, glass + lamp, win);
  }
  c = mix(c, fogColor(-v), 1.0 - exp(-length(vP - cameraPosition) * 0.0017));
#ifdef DIRECT
  c = finish(c, gl_FragCoord.xy);
#endif
  gl_FragColor = vec4(c, 1.0);
}`, toneMapped: false, fog: false
  });
}

export function buildAround(W, look) {
  const sheet = new Builder(), steel = new Builder(), air = new Builder(), towers = new Builder(), red = new GlowBuilder();
  const addTube = (b, from, to, r0, r1, seg, color, opts) => tube(r0 < 0.12 && r1 < 0.12 ? air : b, from, to, r0, r1, seg, color, opts);
  const [x0, z0, x1, z1] = W.play;
  const G = -0.6;
  const panel = (b, q, n, u, tint, seed, f) => {
    const o = q[0];
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const ids = q.map((p) => { const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; return b.vert(p, n, u, [d[0] * u[0] + d[1] * u[1] + d[2] * u[2], d[0] * v[0] + d[1] * v[1] + d[2] * v[2]], [0, 0], [tint[0], tint[1], tint[2], seed], f || [0, 0, 0, 0]); });
    b.quad(ids[0], ids[1], ids[2], ids[3]);
  };
  const mast = (x, z, h, w, col) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) addTube(steel, [x + a * w, G, z + b * w], [x + a * w * 0.55, h, z + b * w * 0.55], 0.07, 0.05, 6, col, { f: GALV, cap: false });
    const k = Math.round(h / (w * 2.4));
    for (let i = 0; i < k; i++) {
      const a = i / k, c = (i + 1) / k, wa = w * (1 - 0.45 * a), wc = w * (1 - 0.45 * c), ya = G + (h - G) * a, yc = G + (h - G) * c;
      for (const [p, q] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) {
        const s = i % 2 ? [p, q] : [q, p];
        addTube(steel, [x + s[0][0] * wa, ya, z + s[0][1] * wa], [x + s[1][0] * wc, yc, z + s[1][1] * wc], 0.03, 0.03, 4, col, { f: GALV, cap: false });
        addTube(steel, [x + p[0] * wc, yc, z + p[1] * wc], [x + q[0] * wc, yc, z + q[1] * wc], 0.025, 0.025, 4, col, { f: GALV, cap: false });
      }
    }
  };
  const flood = (x, z, h, tx, tz) => {
    addTube(steel, [x, G, z], [x, h, z], 0.24, 0.13, 10, ZINC, { f: GALV });
    const a = Math.atan2(tx - x, tz - z), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);
    addBox(steel, [x, h, z], [3.2, 0.12, 0.12], ZINC, { f: GALV, r: q });
    addBox(steel, [x, h + 0.7, z], [3.2, 0.1, 0.1], ZINC, { f: GALV, r: q });
    for (let i = 0; i < 8; i++) {
      const s = (i % 4 - 1.5) * 0.8, y = h + (i < 4 ? 0.28 : 0.98);
      const c = [x + Math.cos(a) * s + Math.sin(a) * 0.16, y, z - Math.sin(a) * s + Math.cos(a) * 0.16];
      const t = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.5));
      addBox(steel, c, [0.5, 0.42, 0.18], DARK, { f: PAINTED, r: t });
    }
  };
  if (look.around === 'depot') {
    const shed = (cx, cz, w, l, eave, ridge, tint, roof, seed) => {
      const a = cx - w / 2, b = cx + w / 2, c = cz - l / 2, d = cz + l / 2, s = Math.hypot(w / 2, ridge - eave), nx = (ridge - eave) / s, ny = w / 2 / s;
      panel(sheet, [[a, G, d], [a, eave, d], [a, eave, c], [a, G, c]].map((q) => q), [-1, 0, 0], [0, 0, 1], tint, seed);
      panel(sheet, [[b, G, c], [b, eave, c], [b, eave, d], [b, G, d]], [1, 0, 0], [0, 0, 1], tint, seed);
      for (const [z, n] of [[c, -1], [d, 1]]) { panel(sheet, [[a, G, z], [b, G, z], [b, eave, z], [a, eave, z]], [0, 0, n], [1, 0, 0], tint, seed); panel(sheet, [[a, eave, z], [b, eave, z], [cx, ridge, z], [cx, ridge, z]], [0, 0, n], [1, 0, 0], tint, seed); }
      const o = 0.5;
      panel(sheet, [[a - o, eave - o * nx / ny, c - o], [a - o, eave - o * nx / ny, d + o], [cx, ridge + 0.1, d + o], [cx, ridge + 0.1, c - o]], [-nx, ny, 0], [0, 0, 1], roof, seed + 0.3);
      panel(sheet, [[b + o, eave - o * nx / ny, c - o], [b + o, eave - o * nx / ny, d + o], [cx, ridge + 0.1, d + o], [cx, ridge + 0.1, c - o]], [nx, ny, 0], [0, 0, 1], roof, seed + 0.6);
      for (let z = c + 5; z < d - 2; z += 9) { addTube(steel, [cx, ridge - 0.1, z], [cx, ridge + 0.9, z], 0.5, 0.5, 12, ZINC, { f: GALV }); addTube(steel, [cx, ridge + 0.9, z], [cx, ridge + 1.25, z], 0.75, 0.2, 12, ZINC, { f: GALV }); }
      for (let z = c + 3; z < d; z += 6) for (const x of [a - 0.05, b + 0.05]) addBox(steel, [x, eave / 2, z], [0.12, eave - G, 0.28], GREY, { f: PAINTED });
      for (const x of [a - 0.45, b + 0.45]) addBox(steel, [x, eave - 0.25, cz], [0.22, 0.2, l + 1], GREY, { f: PAINTED });
    };
    shed(x0 - 22, -8, 24, 44, 11, 15.5, [0.3, 0.31, 0.3], [0.2, 0.21, 0.215], 0.13);
    shed(x0 - 26, -66, 28, 50, 13, 18.5, [0.19, 0.24, 0.21], [0.24, 0.24, 0.235], 0.51);
    shed(x1 + 44, -74, 26, 46, 10, 14, [0.28, 0.27, 0.24], [0.17, 0.175, 0.18], 0.77);
    shed(x0 + 2, z0 - 46, 34, 40, 11, 16, [0.26, 0.265, 0.26], [0.19, 0.2, 0.2], 0.3);
    mast(x1 + 16, z0 - 24, 44, 1.1, [0.5, 0.16, 0.1, 0]);
    for (const y of [15, 30, 44.4]) red.disc([x1 + 16, y, z0 - 24], 0.3, [0, 1, 0], [1, 0.04, 0.02]);
    const wx = x1 + 34, wz = -26;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) addTube(steel, [wx + a * 3.4, G, wz + b * 3.4], [wx + a * 2.6, 17, wz + b * 2.6], 0.2, 0.16, 8, ZINC, { f: GALV });
    addTube(steel, [wx, 17, wz], [wx, 23, wz], 4.4, 4.4, 30, [0.4, 0.41, 0.4, 0], { f: PAINTED });
    addTube(steel, [wx, 23, wz], [wx, 25, wz], 4.7, 0.3, 30, [0.34, 0.35, 0.35, 0], { f: PAINTED });
    for (const y of [6, 11.5]) for (const s of [-1, 1]) { addTube(steel, [wx - 3, y, wz + s * 3], [wx + 3, y, wz + s * 3], 0.07, 0.07, 6, ZINC, { f: GALV }); addTube(steel, [wx + s * 3, y, wz - 3], [wx + s * 3, y, wz + 3], 0.07, 0.07, 6, ZINC, { f: GALV }); }
    for (const [x, z] of [[x0 - 5, z1 + 5], [x1 + 5, z1 + 4], [x1 + 5, -48], [x0 - 5, -38], [x0 - 5, z0 - 5], [x1 + 5, z0 - 5]]) flood(x, z, 17, 0, z);
  } else if (look.around === 'port') {
    for (const [x, z] of [[x0 - 6, z1 + 6], [x1 + 6, z1 + 6], [x1 + 6, z0 - 6], [x0 - 6, z0 - 6], [x1 + 6, -28], [x0 - 6, -30]]) flood(x, z, 24, 0, -28);
    const crane = (cx, cz, h, span, col, ang) => {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang), v = (x, y, z) => { const p = new THREE.Vector3(x, 0, z).applyQuaternion(q); return [cx + p.x, y, cz + p.z]; };
      const bx = (x, y, z, sx, sy, sz) => addBox(steel, v(x, y, z), [sx, sy, sz], col, { f: PAINTED, r: q });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { bx(sx * 9, h / 2, sz * 8, 1.4, h, 1.1); addTube(steel, v(sx * 9, h * 0.34, sz * 8), v(-sx * 9, h * 0.34, sz * 8), 0.45, 0.45, 8, col, { f: PAINTED }); }
      for (const sz of [-1, 1]) {
        bx(0, h, sz * 8, 20, 1.6, 1.1); bx(0, h * 0.34, sz * 8, 18, 1.4, 1);
        addTube(steel, v(-9, h * 0.36, sz * 8), v(9, h * 0.98, sz * 8), 0.35, 0.35, 8, col, { f: PAINTED });
        bx(-span * 0.32, h + 1, sz * 2.6, span, 1.7, 0.7);
        for (let i = 0; i < 12; i++) bx(-span * 0.82 + i * span / 11.5, h + 1, 0, 0.35, 0.8, 5.2);
      }
      bx(9, h + 7, 0, 1.2, 14, 1.2); bx(6, h + 7, 7, 0.9, 14, 0.9); bx(6, h + 7, -7, 0.9, 14, 0.9);
      for (const sz of [-1, 1]) { addTube(steel, v(8, h + 14, 0), v(-span * 0.8, h + 1.8, sz * 2.6), 0.13, 0.13, 6, col, { f: PAINTED }); addTube(steel, v(8, h + 14, 0), v(-span * 0.4, h + 1.8, sz * 2.6), 0.13, 0.13, 6, col, { f: PAINTED }); }
      bx(3, h + 3.4, 0, 9, 3.6, 6); bx(-span * 0.3, h - 1.6, 0, 2.6, 2.4, 2.4);
      red.disc(v(8, h + 14.4, 0), 0.5, [0, 1, 0], [1, 0.04, 0.02]);
    };
    crane(24, z0 - 78, 42, 62, [0.05, 0.13, 0.26, 0], 0.25);
    crane(-46, z0 - 92, 42, 62, [0.05, 0.13, 0.26, 0], 0.25);
    crane(92, -54, 40, 58, [0.36, 0.37, 0.36, 0], -1.2);
  } else if (look.around === 'plant') {
    for (const [x, z] of [[x0 - 5, z1 + 5], [x1 + 5, z1 + 5], [x1 + 5, z0 - 5], [x0 - 5, z0 - 5], [x1 + 5, -22], [x0 - 5, -26]]) flood(x, z, 19, 0, -22);
    const CONC = [0.34, 0.3, 0.25, 0], OCHRE = [0.4, 0.22, 0.05, 0], TIN = [0.3, 0.3, 0.29, 0], R9 = [0.88, 0, 0, 0];
    const silo = (x, z, r, h, c) => {
      addTube(steel, [x, G, z], [x, h, z], r, r, 34, c, { f: R9, cap: false });
      addTube(steel, [x, h, z], [x, h + r * 0.42, z], r + 0.2, 0.7, 34, TIN, { f: GALV });
      for (let y = 3; y < h; y += 3.4) addTube(steel, [x, y, z], [x, y + 0.14, z], r + 0.05, r + 0.05, 34, TIN, { f: GALV, cap: false });
      for (let i = 0; i < 24; i++) { const a = i / 24 * 6.28319; addTube(steel, [x + Math.cos(a) * r, h, z + Math.sin(a) * r], [x + Math.cos(a) * r, h + 1.1, z + Math.sin(a) * r], 0.03, 0.03, 4, OCHRE, { f: PAINTED, cap: false }); }
      for (let i = 0; i < 24; i++) { const a = i / 24 * 6.28319, b = (i + 1) / 24 * 6.28319; for (const y of [0.55, 1.1]) addTube(steel, [x + Math.cos(a) * r, h + y, z + Math.sin(a) * r], [x + Math.cos(b) * r, h + y, z + Math.sin(b) * r], 0.03, 0.03, 4, OCHRE, { f: PAINTED, cap: false }); }
    };
    const belt = (a, b, w) => {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.round(Math.hypot(...d) / 3), flat = Math.hypot(d[0], d[2]), s = [-d[2] / flat * w, d[0] / flat * w], P = (t, k, y) => [a[0] + d[0] * t + s[0] * k, a[1] + d[1] * t + y, a[2] + d[2] * t + s[1] * k];
      for (const k of [-1, 1]) for (const y of [0, 2.2]) addTube(steel, P(0, k, y), P(1, k, y), 0.09, 0.09, 6, OCHRE, { f: PAINTED });
      for (let i = 0; i < n; i++) for (const k of [-1, 1]) { addTube(steel, P(i / n, k, 0), P((i + 1) / n, k, 2.2), 0.05, 0.05, 5, OCHRE, { f: PAINTED, cap: false }); addTube(steel, P(i / n, k, 0), P(i / n, k, 2.2), 0.05, 0.05, 5, OCHRE, { f: PAINTED, cap: false }); }
      const q = [P(0, -0.9, 2.25), P(1, -0.9, 2.25), P(1, 0.9, 2.25), P(0, 0.9, 2.25)], u = d.map((v) => v / Math.hypot(...d));
      panel(sheet, q, [0, 1, 0], u, TIN, 0.4);
      const q2 = [P(0, -0.8, 0.3), P(1, -0.8, 0.3), P(1, 0.8, 0.3), P(0, 0.8, 0.3)];
      panel(sheet, q2, [0, 1, 0], u, [0.06, 0.06, 0.06], 0.2);
      for (const t of [0.3, 0.62, 0.9]) { const g = P(t, 0, 0); if (g[1] < 4) continue; for (const k of [-1, 1]) addTube(steel, [P(t, k * 1.8, 0)[0], G, P(t, k * 1.8, 0)[2]], P(t, k * 0.8, 0), 0.2, 0.14, 7, OCHRE, { f: PAINTED }); }
    };
    [[-19, 0], [-10, 0], [-1, 0], [-14.5, 8.4], [-5.5, 8.4]].forEach(([x, z], i) => silo(x, z0 - 20 - z, 4.4, 27 + (i > 2 ? 2 : 0), CONC));
    addBox(steel, [-10, 33.5, z0 - 24], [26, 5, 6.4], TIN, { f: GALV });
    for (let i = 0; i < 9; i++) addBox(steel, [-22 + i * 3, 33.5, z0 - 20.7], [0.16, 4.8, 0.16], GREY, { f: PAINTED });
    belt([46, 2, z0 - 40], [2, 33, z0 - 24], 1.5);
    belt([x0 - 44, 3, -52], [x0 - 14, 21, -30], 1.3);
    silo(x0 - 13, -28, 3.6, 19, [0.4, 0.38, 0.34, 0]); silo(x0 - 13, -19.6, 3.6, 19, [0.4, 0.38, 0.34, 0]);
    addBox(steel, [x0 - 13, 23.4, -24], [5, 3.4, 12], TIN, { f: GALV });
    for (const [x, z, r, h] of [[54, z0 - 44, 19, 13], [x0 - 50, -56, 16, 12], [30, z0 - 60, 24, 17]]) addTube(steel, [x, G, z], [x, h, z], r, 0.6, 40, [0.34, 0.24, 0.14, 0], { f: [0.95, 0, 0, 0] });
    const arms = (x, z) => { mast(x, z, 40, 2.2, [0.33, 0.34, 0.34, 0]); for (const [y, w] of [[27, 7.5], [32.5, 6], [38, 4.6]]) for (const s of [-1, 1]) { addTube(steel, [x, y + 1.4, z], [x, y, z + s * w], 0.09, 0.05, 5, ZINC, { f: GALV }); addTube(steel, [x, y - 0.5, z], [x, y, z + s * w], 0.09, 0.05, 5, ZINC, { f: GALV }); addTube(steel, [x, y, z + s * w], [x, y - 1.8, z + s * w], 0.09, 0.09, 6, [0.1, 0.05, 0.03, 0], { f: RUBBER }); } };
    const px = [-150, -52, 46, 144];
    px.forEach((x) => arms(x, z1 + 46));
    for (let i = 0; i < px.length - 1; i++) for (const [y, w] of [[25.2, 7.5], [30.7, 6], [36.2, 4.6]]) for (const s of [-1, 1]) for (let k = 0; k < 12; k++) { const f = (t) => [px[i] + (px[i + 1] - px[i]) * t, y - 5 * (1 - (2 * t - 1) ** 2), z1 + 46 + s * w]; addTube(steel, f(k / 12), f((k + 1) / 12), 0.045, 0.045, 4, DARK, { f: GALV, cap: false }); }
    for (const y of [28.5, 30.5]) red.disc([-14.5, y + 7.8, z0 - 28.4], 0.3, [0, 1, 0], [1, 0.04, 0.02]);
  } else if (look.around === 'cold') {
    for (const [x, z] of [[x0 - 5, z1 + 5], [x1 + 5, z1 + 5], [x1 + 5, z0 - 5], [x0 - 5, z0 - 5], [x1 + 5, -34], [x0 - 5, -46], [x1 + 5, -78]]) flood(x, z, 17, 0, z);
    const WHITE = [0.5, 0.52, 0.53, 0], R5 = [0.42, 0, 0, 0];
    const sphere = (x, z, r, h) => {
      addSphere(steel, [x, h, z], r, 40, 22, WHITE, { f: R5 });
      for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28319, c = Math.cos(a) * r * 0.97, s = Math.sin(a) * r * 0.97; addTube(steel, [x + c, G, z + s], [x + c, h, z + s], 0.36, 0.36, 10, WHITE, { f: R5 }); const b = (i + 1) / 10 * 6.28319; for (const [p, q] of [[1, h * 0.72], [h * 0.72, 1]]) addTube(steel, [x + c, p, z + s], [x + Math.cos(b) * r * 0.97, q, z + Math.sin(b) * r * 0.97], 0.07, 0.07, 5, ZINC, { f: GALV, cap: false }); }
      let prev = null;
      for (let i = 0; i <= 36; i++) { const t = i / 36, e = -0.9 + t * 2.3, a = t * 4.4, p = [x + Math.cos(a) * Math.cos(e) * (r + 0.45), h + Math.sin(e) * (r + 0.45), z + Math.sin(a) * Math.cos(e) * (r + 0.45)]; if (prev) { addTube(steel, prev, p, 0.12, 0.12, 5, ZINC, { f: GALV, cap: false }); addTube(steel, [prev[0], prev[1] + 1.1, prev[2]], [p[0], p[1] + 1.1, p[2]], 0.05, 0.05, 4, ZINC, { f: GALV, cap: false }); } prev = p; }
      addTube(steel, [x, h + r - 0.1, z], [x, h + r + 0.9, z], 1.1, 1.1, 16, ZINC, { f: GALV });
      addBox(steel, [x, h + r + 1.0, z], [3.6, 0.12, 3.6], ZINC, { f: GALV });
    };
    sphere(x0 - 17, -26, 9, 14); sphere(x0 - 17, -50, 9, 14); sphere(x1 + 20, -66, 10.5, 15.5); sphere(x1 + 20, -94, 10.5, 15.5);
    const stack = (x, z, h, r) => { addTube(steel, [x, G, z], [x, h * 0.72, z], r, r * 0.8, 24, [0.4, 0.41, 0.41, 0], { f: [0.85, 0, 0, 0], cap: false }); for (let i = 0; i < 4; i++) { const a = h * (0.72 + i * 0.07), b = h * (0.72 + (i + 1) * 0.07), k = (y) => r * (1 - 0.278 * y / h); addTube(steel, [x, a, z], [x, b, z], k(a), k(b), 24, i % 2 ? [0.45, 0.45, 0.45, 0] : [0.42, 0.05, 0.035, 0], { f: [0.6, 0, 0, 0], cap: i === 3 }); } for (const y of [h * 0.5, h * 0.7]) { addTube(steel, [x, y, z], [x, y + 0.1, z], r + 1.1, r + 1.1, 24, GREY, { f: PAINTED }); } red.disc([x + r, h * 0.7 + 1, z], 0.35, [0, 1, 0], [1, 0.04, 0.02]); red.disc([x, h + 0.4, z], 0.35, [0, 1, 0], [1, 0.04, 0.02]); };
    stack(-9, z0 - 46, 62, 3.2); stack(8, z0 - 52, 54, 2.8);
    const store = (cx, cz, w, l, h, tint, seed) => {
      const a = cx - w / 2, b = cx + w / 2, c = cz - l / 2, d = cz + l / 2;
      panel(sheet, [[a, G, d], [a, h, d], [a, h, c], [a, G, c]], [-1, 0, 0], [0, 0, 1], tint, seed); panel(sheet, [[b, G, c], [b, h, c], [b, h, d], [b, G, d]], [1, 0, 0], [0, 0, 1], tint, seed + 0.1);
      panel(sheet, [[a, G, c], [b, G, c], [b, h, c], [a, h, c]], [0, 0, -1], [1, 0, 0], tint, seed + 0.2); panel(sheet, [[a, G, d], [b, G, d], [b, h, d], [a, h, d]], [0, 0, 1], [1, 0, 0], tint, seed + 0.3);
      panel(sheet, [[a, h, c], [b, h, c], [b, h, d], [a, h, d]], [0, 1, 0], [1, 0, 0], tint, seed + 0.4);
      addBox(steel, [cx, h + 0.15, d + 0.05], [w + 0.4, 0.7, 0.3], [0.03, 0.12, 0.2, 0], { f: PAINTED });
      addBox(steel, [cx < 0 ? b + 0.05 : a - 0.05, h + 0.15, cz], [0.3, 0.7, l + 0.4], [0.03, 0.12, 0.2, 0], { f: PAINTED });
      for (let i = 0; i < 5; i++) for (const s of [-0.25, 0.2]) { const x = a + w * (i + 0.7) / 5.4, z = cz + s * l; addBox(steel, [x, h + 1.1, z], [w * 0.13, 2.2, 5], ZINC, { f: GALV }); addTube(steel, [x, h + 2.2, z - 1.2], [x, h + 2.6, z - 1.2], 0.9, 0.9, 16, DARK, { f: PAINTED }); addTube(steel, [x, h + 2.2, z + 1.2], [x, h + 2.6, z + 1.2], 0.9, 0.9, 16, DARK, { f: PAINTED }); }
    };
    store(2, z0 - 26, 74, 34, 15, [0.36, 0.39, 0.41], 0.2); store(x1 + 34, -14, 44, 46, 13, [0.36, 0.39, 0.41], 0.6); store(x0 - 40, -92, 40, 52, 14, [0.36, 0.39, 0.41], 0.4);
    for (const s of [0, 1]) for (let z = z1 + 2; z > z0 - 6; z -= 9) { const x = s ? x1 + 5.5 : x0 - 5.5; for (const k of [-1.3, 1.3]) addTube(steel, [x + k, G, z], [x + k, 9.4, z], 0.15, 0.15, 7, GREY, { f: PAINTED, cap: false }); for (const y of [6.8, 9.2]) addBox(steel, [x, y, z], [3, 0.22, 0.2], GREY, { f: PAINTED }); }
    for (const s of [0, 1]) [[-0.8, 7.25, 0.34, WHITE], [0.05, 7.15, 0.24, [0.12, 0.28, 0.34, 0]], [0.8, 7.2, 0.28, ZINC], [-0.5, 9.6, 0.26, ZINC], [0.55, 9.68, 0.34, WHITE]].forEach(([k, y, r, c]) => { const x = (s ? x1 + 5.5 : x0 - 5.5) + k; addTube(steel, [x, y, z1 + 4], [x, y, z0 - 8], r, r, 12, c, { f: [0.4, 0.3, 0, 0] }); });
  } else if (look.around === 'city') {
    for (const [x, z] of [[x0 - 7, z1 + 7], [x1 + 7, z1 + 7], [x1 + 7, z0 - 7], [x0 - 7, z0 - 7], [x1 + 7, -40], [x0 - 7, -40]]) flood(x, z, 25, 0, -40);
    let k = 0;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let ringN = 0; ringN < 4; ringN++) for (let i = 0; i < [16, 22, 28, 34][ringN]; i++) {
      const a = (i + hash(++k * 1.7) * 0.7) / [16, 22, 28, 34][ringN] * 6.28319, dist = [118, 180, 262, 370][ringN] + hash(k * 2.9) * 44, ahead = Math.max(0, -Math.cos(a));
      const w = 17 + hash(k * 3.3) * 20, l = 17 + hash(k * 4.1) * 20, h = (24 + 62 * hash(k * 5.7) ** 1.7 + ringN * 13) * (1 + ahead * 0.75);
      const bx = cx + Math.sin(a) * dist, bz = cz + Math.cos(a) * dist * 1.12, rot = Math.round(hash(k * 6.1) * 4) * 0.39, s2 = hash(k * 7.7);
      tower(towers, bx, bz, w, l, G, h, rot, s2);
      if (h > 70) { tower(towers, bx, bz, w * 0.66, l * 0.66, h, h * 1.18, rot, s2 + 0.31); tower(towers, bx, bz, w * 0.3, l * 0.3, h * 1.18, h * 1.24, rot, 2); if (hash(k * 8.3) > 0.45) { addTube(steel, [bx, h * 1.24, bz], [bx, h * 1.24 + 17, bz], 0.45, 0.12, 6, GREY, { f: PAINTED }); red.disc([bx, h * 1.24 + 17.4, bz], 0.9, [0, 1, 0], [1, 0.05, 0.03]); red.strip([bx - 0.8, h * 1.24 + 17, bz], [bx + 0.8, h * 1.24 + 17, bz], [0, 1, 0], 0.7, [0, 0, 1], [1, 0.05, 0.03]); } }
      else { tower(towers, bx + w * 0.12, bz, w * 0.36, l * 0.3, h, h + 4.2, rot, 2); if (hash(k * 9.1) > 0.7) red.strip([bx - 0.7, h + 4.8, bz], [bx + 0.7, h + 4.8, bz], [0, 1, 0], 0.6, [0, 0, 1], [1, 0.05, 0.03]); }
    }
  }
  return { sheet, steel, air, red, towers };
}

export function stackSpots(W, pal) {
  const [x0, z0, x1, z1] = W.play, out = [];
  let k = 0;
  const col = (x, z, rot, n) => { for (let i = 0; i < n; i++) out.push({ pos: [x, -0.6 + i * 2.6, z], rot, color: pal[Math.floor(hash(++k * 3.1) * pal.length)] }); };
  for (let z = z0 + 4; z < z1; z += 6.35) {
    for (let r = 0; r < 3; r++) { const h = hash(z * 1.7 + r); if (h > 0.2) col(x1 + 3.2 + r * 2.55, z, 0, 3 + Math.floor(h * 2.6)); }
    for (let r = 0; r < 2; r++) { const h = hash(z * 2.3 + r + 9); if (h > 0.32) col(x0 - 3.2 - r * 2.55, z, 0, 3 + Math.floor(h * 1.7)); }
  }
  for (let x = x0 + 4; x < x1; x += 6.35) for (let r = 0; r < 2; r++) { const h = hash(x * 1.3 + r + 31); if (h > 0.25) col(x, z0 - 4 - r * 2.55, 1, 3 + Math.floor(h * 2.4)); }
  return out;
}

export function stackContainer(light) {
  const b = new Builder(), w = 2.4, h = 2.58, l = 6, C = [1, 1, 1, 0.2];
  const F = [0.5, 0.5, 1, 1];
  const side = (o, u, n, len) => {
    const at = (a, y, d) => [o[0] + u[0] * a + n[0] * d, o[1] + y, o[2] + u[2] * a + n[2] * d];
    const q = (a0, y0, a1, y1, d0, d1, nn) => { const ids = [[a0, y0, d0], [a1, y0, d1], [a1, y1, d1], [a0, y1, d0]].map(([a, y, d]) => b.vert(at(a, y, d), nn, u, [a, y], [0, 0], C, [a, y, len, h])); b.quad(ids[0], ids[1], ids[2], ids[3]); };
    q(0, 0, 0.16, h, 0, 0, n); q(len - 0.16, 0, len, h, 0, 0, n); q(0.16, 0, len - 0.16, 0.16, 0, 0, n); q(0.16, h - 0.1, len - 0.16, h, 0, 0, n);
    for (const [y, s] of [[0.16, 1], [h - 0.1, -1]]) { const nn = [0, s, 0], ids = [[0.16, 0], [len - 0.16, 0], [len - 0.16, -0.047], [0.16, -0.047]].map(([a, d]) => b.vert(at(a, y, d), nn, u, [a, y], [0, 0], C, [a, y, len, h])); b.quad(ids[0], ids[1], ids[2], ids[3]); }
    const k = Math.round((len - 0.32) / (light ? 0.52 : 0.278)), pw = (len - 0.32) / k;
    for (let i = 0; i < k; i++) for (const [s0, s1, d0, d1] of [[0, 0.27, -0.01, -0.01], [0.27, 0.5, -0.01, -0.046], [0.5, 0.77, -0.046, -0.046], [0.77, 1, -0.046, -0.01]]) {
      const a0 = 0.16 + (i + s0) * pw, a1 = 0.16 + (i + s1) * pw, dx = a1 - a0, dd = d1 - d0, L = Math.hypot(dx, dd);
      q(a0, 0.16, a1, h - 0.1, d0, d1, [u[0] * -dd / L + n[0] * dx / L, 0, u[2] * -dd / L + n[2] * dx / L]);
    }
  };
  side([w / 2, 0, l / 2], [0, 0, -1], [1, 0, 0], l); side([-w / 2, 0, -l / 2], [0, 0, 1], [-1, 0, 0], l);
  side([-w / 2, 0, l / 2], [1, 0, 0], [0, 0, 1], w); side([w / 2, 0, -l / 2], [-1, 0, 0], [0, 0, -1], w);
  const t = [[-w / 2, h, l / 2], [w / 2, h, l / 2], [w / 2, h, -l / 2], [-w / 2, h, -l / 2]].map((p) => b.vert(p, [0, 1, 0], [1, 0, 0], [p[0], p[2]], [0, 0], C, F));
  b.quad(t[0], t[1], t[2], t[3]);
  return b.geometry();
}
