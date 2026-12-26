import * as THREE from 'three';
import { Builder, addTube } from './mesh.js';
import { surface, KIND } from './surface.js';
import { TONE } from './glsl.js';

const OY = 0.077;
const PAINT = [
  { c: [0.018, 0.019, 0.021], f: [0.45, 0.12, 0.5, 0.7] },
  { c: [0.15, 0.106, 0.064], f: [0.6, 0, 0.8, 0.5] },
  { c: [0.045, 0.045, 0.047], f: [0.36, 0.6, 0.35, 0.7] },
  { c: [0.0155, 0.016, 0.017], f: [0.64, 0, 1, 0.12] },
  { c: [0.013, 0.013, 0.014], f: [0.84, 0, 0.7, 0] },
  { c: [0.004, 0.004, 0.005], f: [0.9, 0, 0, 0] },
  { c: [0.62, 0.4, 0.14], f: [0.28, 1, 0, 0] },
  { c: [0.5, 0.5, 0.48], f: [0.6, 0, 0, 0] },
  { c: [0.06, 0.62, 0.36], f: [0.4, 0, 0, 0] }
];

function readGun(buf) {
  const n = new Uint32Array(buf, 0, 1)[0], h = new Uint32Array(buf, 4, n * 2), out = [];
  let at = 4 + n * 8;
  for (let k = 0; k < n; k++) {
    const nv = h[k * 2], ni = h[k * 2 + 1], pos = new Int16Array(buf, at, nv * 3);
    at += nv * 6; at += (4 - at % 4) % 4;
    const nor = new Int8Array(buf, at, nv * 4); at += nv * 4;
    const kind = new Uint8Array(buf, at, nv * 4); at += nv * 4;
    const index = nv > 65535 ? new Uint32Array(buf, at, ni) : new Uint16Array(buf, at, ni);
    at += ni * index.BYTES_PER_ELEMENT; at += (4 - at % 4) % 4;
    const g = new THREE.BufferGeometry(), P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), T = new Float32Array(nv * 3), C = new Float32Array(nv * 4), F = new Float32Array(nv * 4), A = new Float32Array(nv * 2), Z = new Float32Array(nv * 2);
    for (let i = 0; i < nv; i++) {
      const m = PAINT[kind[i * 4]];
      for (let j = 0; j < 3; j++) { P[i * 3 + j] = pos[i * 3 + j] / 32767 * 0.8; N[i * 3 + j] = nor[i * 4 + j] / 127; C[i * 4 + j] = m.c[j]; }
      for (let j = 0; j < 4; j++) F[i * 4 + j] = m.f[j];
      T[i * 3 + 2] = 1; C[i * 4 + 3] = kind[i * 4 + 1] / 255; A[i * 2] = kind[i * 4 + 2] / 255;
    }
    const set = (name, a, s) => g.setAttribute(name, new THREE.BufferAttribute(a, s));
    set('position', P, 3); set('normal', N, 3); set('aT', T, 3); set('uv', Z, 2); set('aL', A, 2); set('aC', C, 4); set('aF', F, 4);
    g.setIndex(new THREE.BufferAttribute(index.slice(), 1));
    out.push(g);
  }
  return out;
}

export function readHands(buf) {
  const h = new Uint32Array(buf, 0, 6);
  const out = [];
  let at = 24;
  for (let k = 0; k < h[0]; k++) {
    const nv = h[1 + k * 2], ni = h[2 + k * 2];
    const q = new Int16Array(buf, at, nv * 3); at += nv * 6; at += (4 - at % 4) % 4;
    const n = new Int8Array(buf, at, nv * 4); at += nv * 4;
    const c = new Uint8Array(buf, at, nv * 4); at += nv * 4;
    const ix = new Uint16Array(buf, at, ni); at += ni * 2; at += (4 - at % 4) % 4;
    const g = new THREE.BufferGeometry(), P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), T = new Float32Array(nv * 3), C = new Float32Array(nv * 4), F = new Float32Array(nv * 4), Z = new Float32Array(nv * 2), W = new Float32Array(nv * 2);
    for (let i = 0; i < nv; i++) {
      for (let j = 0; j < 3; j++) { P[i * 3 + j] = q[i * 3 + j] / 32767 * 0.8; N[i * 3 + j] = n[i * 4 + j] / 127; }
      T[i * 3 + 2] = 1; W[i * 2] = 1;
      const m = c[i * 4 + 3], ao = c[i * 4 + 2] / 255;
      const base = m === 0 ? [0.03, 0.031, 0.029] : m === 1 ? [0.074, 0.073, 0.056] : m === 2 ? [0.016, 0.017, 0.018] : [0.066, 0.064, 0.05];
      for (let j = 0; j < 3; j++) C[i * 4 + j] = base[j] * (0.25 + 0.75 * ao);
      C[i * 4 + 3] = 0; F[i * 4] = m === 2 ? 0.55 : 0.86; F[i * 4 + 1] = 0; F[i * 4 + 2] = m === 2 ? 0.6 : 2.4; F[i * 4 + 3] = 0;
    }
    const set = (n2, a, s) => g.setAttribute(n2, new THREE.BufferAttribute(a, s));
    set('position', P, 3); set('normal', N, 3); set('aT', T, 3); set('uv', Z, 2); set('aL', W, 2); set('aC', C, 4); set('aF', F, 4);
    g.setIndex(new THREE.BufferAttribute(ix.slice(), 1));
    out.push(g);
  }
  return out;
}

export function createGun(shared, camera, data) {
  const root = new THREE.Group(), gun = new THREE.Group();
  root.add(gun);
  camera.add(root);
  const U = { uGunProj: { value: new THREE.Matrix4() }, uGunDepth: { value: 0.02 } };
  const mat = surface(shared, KIND.gun, { uniforms: U, bump: 0.55, defines: { SHINY: '', NOFOG: '', GLINT: '0.42' } });
  const add = (g) => { const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = -20; gun.add(m); return m; };
  const [body, magazine, carrier] = readGun(data);
  add(body);
  const mag = add(magazine), bolt = add(carrier);
  const hands = [];
  const direct = shared.tier === 0;
  const vs = `uniform mat4 uGunProj; uniform float uGunDepth; varying vec2 vU; void main() { vU = uv; vec4 c = uGunProj * viewMatrix * modelMatrix * vec4(position, 1.0); c.z = (c.z / c.w * uGunDepth - (1.0 - uGunDepth)) * c.w; gl_Position = c; }`;
  const mk = (fs, u, o) => new THREE.ShaderMaterial(Object.assign({ defines: direct ? { DIRECT: '' } : {}, uniforms: Object.assign({}, shared.uniforms, U, u), vertexShader: vs, fragmentShader: (direct ? TONE : '') + fs, transparent: true, depthWrite: false, toneMapped: false }, o || {}));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.0388, 0.032), mk('varying vec2 vU; uniform float uA; void main() { vec2 q = abs(vU * 2.0 - 1.0); float r = max(q.x, q.y); float rim = smoothstep(0.72, 1.0, r); gl_FragColor = vec4(vec3(0.05, 0.11, 0.12) * (0.5 + rim), 0.13 + 0.25 * rim); }', {}));
  glass.position.set(0, OY, -0.141); glass.renderOrder = 70;
  const dotU = { uA: { value: 0 } };
  const dot = new THREE.Mesh(new THREE.PlaneGeometry(0.0062, 0.0062), mk('varying vec2 vU; uniform float uA; void main() { float r = length(vU * 2.0 - 1.0); float a = smoothstep(0.24, 0.13, r) + 0.55 * smoothstep(0.075, 0.03, abs(r - 0.86)); vec3 c = vec3(0.3, 4.2, 2.4) * uA;\n#ifdef DIRECT\n c = min(c, vec3(1.0));\n#endif\n gl_FragColor = vec4(c, a * uA); }', dotU));
  dot.position.set(0, OY, -0.12); dot.renderOrder = 71;
  const flU = { uA: { value: 0 }, uS: { value: 0 } };
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), mk('varying vec2 vU; uniform float uA; uniform float uS; void main() { vec2 q = vU * 2.0 - 1.0; float r = length(q), a = atan(q.y, q.x) + uS; float ray = pow(abs(cos(a * 2.5)), 7.0) * 0.7 + pow(abs(cos(a * 1.5 + 1.0)), 12.0) * 0.6; float c = smoothstep(0.3, 0.0, r) * 1.6 + ray * smoothstep(0.95, 0.05, r) * 0.8; vec3 col = mix(vec3(6.0, 2.2, 0.5), vec3(9.0, 6.4, 3.4), smoothstep(0.35, 0.0, r)) * c * uA;\n#ifdef DIRECT\n col = min(col, vec3(1.0));\n#endif\n gl_FragColor = vec4(col, 1.0); }', flU, { blending: THREE.AdditiveBlending }));
  flash.position.set(0, 0, -0.67); flash.renderOrder = 72;
  for (const m of [glass, dot, flash]) { m.frustumCulled = false; gun.add(m); }
  const cb = new Builder(), brass = PAINT[6];
  addTube(cb, [0, -0.011, 0], [0, 0.006, 0], 0.0028, 0.0028, 9, [...brass.c, 0], { f: brass.f }); addTube(cb, [0, 0.006, 0], [0, 0.011, 0], 0.0028, 0.0018, 9, [...brass.c, 0], { f: brass.f });
  const cg = cb.geometry(), cases = [];
  for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(cg, mat); m.visible = false; m.frustumCulled = false; root.add(m); cases.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 1 }); }
  let cc = 0, last = 0, tilt = 0, fov = 49, aspect = 1.6;
  const HIP = new THREE.Vector3(0.118, -0.148, -0.36), ADS = new THREE.Vector3(0, -OY, -0.085), pos = new THREE.Vector3(), tip = new THREE.Vector3();
  function project() {
    const f = aspect < 1 ? 74 : fov, t = 0.01 * Math.tan(f * Math.PI / 360);
    U.uGunProj.value.makePerspective(-t * aspect, t * aspect, t, -t, 0.01, 6);
  }
  function setHands(list) { for (const g of list || []) hands.push(add(g)); }
  function update(vm, muzzle, dt) {
    const c1 = (v) => Math.max(0, Math.min(1, v || 0));
    const ads = c1(vm.adsBlend), sp = c1(vm.sprintBlend) * (1 - ads), rc = c1(vm.recoil), ph = vm.bobPhase || 0, sw = vm.sway || [0, 0], rl = typeof vm.reloadPhase === 'number' ? c1(vm.reloadPhase) : null;
    pos.copy(HIP).lerp(ADS, ads);
    if (aspect < 1) pos.x -= 0.052 * (1 - ads);
    const amp = 1 - ads * 0.88;
    pos.x += Math.sin(ph) * 0.0045 * amp + sw[0] * 0.05 * amp; pos.y += -Math.abs(Math.cos(ph)) * 0.0055 * amp + sw[1] * 0.05 * amp;
    pos.x += sp * 0.012; pos.y -= sp * 0.018; pos.z += rc * 0.032 * (1 - ads * 0.45);
    const goal = rl === null ? 0 : Math.sin(rl * Math.PI);
    tilt += (goal - tilt) * Math.min(1, dt * 13);
    pos.y -= tilt * 0.028;
    gun.position.copy(pos);
    gun.rotation.set(rc * 0.05 * (1 - ads * 0.6) - sp * 0.26 + tilt * 0.16 + sw[1] * 0.35 * amp, sp * 0.52 + (1 - ads) * 0.035 - sw[0] * 0.4 * amp, sp * 0.24 - tilt * 0.4, 'YXZ');
    if (rl !== null) { const o = c1((rl - 0.12) / 0.2), k = c1((rl - 0.5) / 0.26), d = o * (1 - k); mag.position.set(-d * 0.02, -d * 0.3, d * 0.03); mag.rotation.x = -d * 0.35; if (hands[0]) { const g = c1(rl / 0.12) * (1 - c1((rl - 0.82) / 0.16)), e = g * g * (3 - 2 * g); hands[0].position.set(0.012 * e - d * 0.02, -0.105 * e - d * 0.3, 0.2 * e + d * 0.03); } } else { mag.position.set(0, 0, 0); mag.rotation.x = 0; if (hands[0]) hands[0].position.set(0, 0, 0); }
    bolt.position.z = rc * 0.046;
    dotU.uA.value = 0.25 + 0.75 * ads;
    const m = c1(muzzle);
    if (m > last + 0.05) {
      flU.uS.value = Math.random() * 6.28;
      const c = cases[cc]; cc = (cc + 1) % cases.length;
      c.m.position.set(0.02, 0.012, -0.12).applyEuler(gun.rotation).add(gun.position); c.v.set(1 + Math.random() * 0.5, 0.75 + Math.random() * 0.4, 0.25 + Math.random() * 0.3); c.w.set(Math.random() * 30 - 15, Math.random() * 30 - 15, Math.random() * 30 - 15); c.t = 0; c.m.visible = true;
    }
    last = m;
    flU.uA.value = m * m * m * (1 - 0.6 * ads); flash.visible = m > 0.12; flash.scale.setScalar(1 - 0.5 * ads);
    for (const c of cases) { if (!c.m.visible) continue; c.t += dt; if (c.t > 0.55) { c.m.visible = false; continue; } c.v.y -= 7 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.w.x * dt; c.m.rotation.y += c.w.y * dt; c.m.rotation.z += c.w.z * dt; }
  }
  function muzzle() {
    const t = Math.tan((aspect < 1 ? 74 : fov) * Math.PI / 360);
    tip.copy(flash.position).applyQuaternion(gun.quaternion).add(gun.position);
    return [-tip.x / (tip.z * t * aspect), -tip.y / (tip.z * t)];
  }
  function reveal() { flash.visible = true; for (const c of cases) c.m.visible = true; }
  return { root, update, muzzle, reveal, setHands, setAspect(a) { aspect = a; project(); }, get visible() { return root.visible; }, set visible(v) { root.visible = v; } };
}
