import * as THREE from 'three';
import { Builder, addBox, addTube } from './mesh.js';
import { GlowBuilder, MINT, AMBER } from './dressing.js';
import { topAt } from './layout.js';
import { surface, KIND, glowMaterial } from './surface.js';
import { COMMON, TONE } from './glsl.js';

const STEEL = [0.5, 0, 0, 0], GALV = [0.45, 0.75, 0, 0];

function faceGeometry() {
  const b = new Builder(), seg = 56, z = 0.018;
  const ring = (r0, r1, col, f, zz) => {
    let prev = null;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = [0, 0, 1], t = [1, 0, 0];
      const A = b.vert([c * r0, s * r0, zz], n, t, [c * r0, s * r0], [0, 0], [...col, 0], f), B = b.vert([c * r1, s * r1, zz], n, t, [c * r1, s * r1], [0, 0], [...col, 0], f);
      if (prev) b.quad(prev[0], prev[1], B, A);
      prev = [A, B];
    }
  };
  const white = [0.62, 0.61, 0.58], dark = [0.035, 0.037, 0.04], or = [0.75, 0.2, 0.02];
  ring(0, 0.2, or, STEEL, z); ring(0.25, 0.5, white, STEEL, z); ring(0.5, 0.74, dark, STEEL, z); ring(0.74, 0.84, white, STEEL, z); ring(0.84, 1, dark, STEEL, z);
  ring(0.2, 0.25, dark, STEEL, z);
  addTube(b, [0, 0, -0.03], [0, 0, z - 0.0005], 1, 1, seg, [0.05, 0.052, 0.055, 0], { f: STEEL });
  addTube(b, [0, 0, -0.14], [0, 0, -0.03], 0.26, 0.34, 18, [0.05, 0.052, 0.055, 0], { f: STEEL });
  for (const s of [-1, 1]) addBox(b, [s * 0.52, 0, -0.05], [0.09, 1.5, 0.06], [0.14, 0.145, 0.15, 0], { f: GALV });
  return b.geometry();
}

function ledGeometry(r) {
  const g = new GlowBuilder();
  g.ring(r * 0.955, 0.013, 0.031, MINT);
  g.ring(r * 0.225, 0.007, 0.031, AMBER);
  return g.geometry();
}

export function createActors(shared, scene) {
  const group = new THREE.Group();
  scene.add(group);
  const headMat = surface(shared, KIND.steel, { bump: 0 }), postMat = surface(shared, KIND.steel, { bump: 0 });
  const headGeo = faceGeometry(), rim = shared.tier === 0 ? 4.6 : 3.8;
  let list = [], W = null;
  const zero = new THREE.Vector4(0, 0, 0, 0);

  function setTargets(defs, world) {
    W = world;
    for (const t of list) { group.remove(t.root); t.root.traverse((o) => { if (o.geometry && o.geometry !== headGeo) o.geometry.dispose(); }); t.led.dispose(); }
    list = [];
    (defs || []).slice(0, 12).forEach((d) => {
      const r = d.radius || 0.45, root = new THREE.Group(), head = new THREE.Group(), led = glowMaterial(shared, new THREE.Color(1, 1, 1), rim);
      led.side = THREE.DoubleSide;
      const m = new THREE.Mesh(headGeo, headMat), l = new THREE.Mesh(ledGeometry(r), led);
      m.scale.set(r, r, 1);
      m.position.y = l.position.y = r;
      head.add(m, l); head.position.y = -r;
      root.add(head);
      const under = topAt(W, d.pos[0], d.pos[2], d.pos[1] - r), y = under ? under.y : 0, b = new Builder();
      addTube(b, [0, y - d.pos[1], 0], [0, -r - 0.02, 0], 0.034, 0.026, 10, [0.2, 0.205, 0.21, 0], { f: GALV });
      addBox(b, [0, y - d.pos[1] + 0.012, 0], [0.34, 0.024, 0.34], [0.12, 0.125, 0.13, 0], { f: STEEL });
      addBox(b, [0, -r - 0.03, 0], [0.16, 0.09, 0.12], [0.05, 0.052, 0.055, 0], { f: STEEL });
      addBox(b, [0, y - d.pos[1] + 0.09, 0], [0.09, 0.15, 0.09], [0.7, 0.33, 0.03, 0], { f: STEEL });
      const post = new THREE.Mesh(b.geometry(), postMat);
      root.add(post);
      root.position.set(d.pos[0], d.pos[1], d.pos[2]);
      group.add(root);
      list.push({ id: d.id, r, root, head, led, down: false, k: 0, v: 0, yaw: 0 });
    });
  }

  function updateTargets(down, cam, dt) {
    const T = shared.uniforms.uTargets.value;
    list.forEach((t, i) => {
      const is = !!(down && down[t.id]), p = t.root.position;
      if (is && !t.down) fall(t, cam);
      t.down = is;
      const goal = is ? 1 : 0;
      if (is) { t.v += (goal - t.k) * 420 * dt; t.v *= Math.exp(-dt * 11); t.k = Math.min(1.06, t.k + t.v * dt); if (t.k > 1) { t.k = 1; t.v *= -0.22; } }
      else { t.k += (0 - t.k) * (1 - Math.exp(-dt * 9)); t.v = 0; }
      if (!is) t.yaw = Math.atan2(cam.position.x - p.x, cam.position.z - p.z);
      t.root.rotation.y = t.yaw;
      const dist = Math.hypot(cam.position.x - p.x, cam.position.z - p.z), pitch = is ? 0 : -Math.max(-0.5, Math.min(0.5, Math.atan2(cam.position.y - p.y, dist) * 0.35));
      t.head.rotation.x = pitch - t.k * 1.5;
      t.led.uniforms.uLevel.value = is ? 0.03 : rim;
      if (T[i]) T[i].set(p.x, p.y, p.z, is ? 0 : t.r);
    });
    for (let i = list.length; i < T.length; i++) T[i].copy(zero);
    shared.uniforms.uTargetN.value = list.length;
  }

  const MAXP = 160, pg = new THREE.InstancedBufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  pg.setIndex([0, 1, 2, 0, 2, 3]);
  const iA = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4), iB = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4), iC = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4);
  for (const a of [iA, iB, iC]) a.setUsage(THREE.DynamicDrawUsage);
  pg.setAttribute('iA', iA); pg.setAttribute('iB', iB); pg.setAttribute('iC', iC);
  pg.instanceCount = 0;
  const direct = shared.tier === 0;
  const pm = new THREE.ShaderMaterial({
    name: 'real-dust', defines: direct ? { DIRECT: '' } : {}, uniforms: shared.uniforms,
    vertexShader: `
attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; varying vec2 vU; varying vec4 vC; varying vec3 vP; varying float vK;
void main() {
  vec4 c = viewMatrix * vec4(iA.xyz, 1.0);
  vec2 q = position.xy;
  if (iB.w > 0.5) {
    vec3 vv = mat3(viewMatrix) * iB.xyz; vec2 d = vv.xy; float l = length(d); d = l > 1e-3 ? d / l : vec2(0.0, 1.0);
    q = d * q.y * (iA.w + l * 0.006) + vec2(d.y, -d.x) * q.x * iA.w * 0.5;
  } else { float a = iB.x, s = sin(a), k = cos(a); q = vec2(q.x * k - q.y * s, q.x * s + q.y * k) * iA.w; }
  c.xy += q; vU = position.xy; vC = iC; vP = iA.xyz; vK = iB.w; gl_Position = projectionMatrix * c;
}`,
    fragmentShader: COMMON + (direct ? TONE : '') + `
varying vec2 vU; varying vec4 vC; varying vec3 vP; varying float vK;
void main() {
  float r = dot(vU, vU); if (r > 1.0) discard;
  float a = vC.a, k = (1.0 - r); vec3 c = vC.rgb;
  if (vK < 0.5) { float n = texture2D(tNoise, vU * 0.16 + vP.xz).r; a *= k * smoothstep(0.1, 0.75, n + k * 0.45); c *= (irrSH(vec3(0.0, 1.0, 0.0)) * 0.6 + uSunE * 0.35) / PI; }
  else a *= k;
  c = applyFog(c, vP);
#ifdef DIRECT
  c = finish(c, gl_FragCoord.xy);
#endif
  gl_FragColor = vec4(c, a);
}`, transparent: true, depthWrite: false, toneMapped: false, fog: false
  });
  const dust = new THREE.Mesh(pg, pm);
  dust.frustumCulled = false; dust.renderOrder = 60;
  scene.add(dust);
  const ps = [];
  function puff(p, n, col, size, speed, life, a) { if (ps.length < MAXP) ps.push({ p: p.slice(), v: [n[0] * speed + (Math.random() - 0.5) * speed * 0.7, n[1] * speed + Math.random() * speed * 0.4, n[2] * speed + (Math.random() - 0.5) * speed * 0.7], s: size, g: size * 3.2, t: 0, life, col, a, k: 0, r: Math.random() * 6 }); }
  function chip(p, n, col, speed, life, size) { if (ps.length < MAXP) ps.push({ p: p.slice(), v: [n[0] * speed + (Math.random() - 0.5) * speed, n[1] * speed + (Math.random() - 0.2) * speed, n[2] * speed + (Math.random() - 0.5) * speed], s: size, g: 0, t: 0, life, col, a: 1, k: 1, r: 0 }); }
  function fall(t, cam) {
    const p = t.root.position, d = [cam.position.x - p.x, cam.position.y - p.y, cam.position.z - p.z], l = Math.hypot(...d) || 1, n = d.map((v) => v / l);
    for (let i = 0; i < 5; i++) puff([p.x, p.y, p.z], n, [0.5, 0.48, 0.45], 0.07, 1.4, 0.5, 0.35);
    for (let i = 0; i < 9; i++) chip([p.x, p.y, p.z], n, [5, 2.6, 0.9], 3.2, 0.22, 0.007);
  }

  const MAXD = 48, holeC = document.createElement('canvas');
  holeC.width = holeC.height = 128;
  const hg = holeC.getContext('2d');
  let gr = hg.createRadialGradient(64, 64, 4, 64, 64, 60);
  gr.addColorStop(0, 'rgba(210,205,195,0.95)'); gr.addColorStop(0.5, 'rgba(190,185,175,0.75)'); gr.addColorStop(1, 'rgba(190,185,175,0)');
  hg.fillStyle = gr; hg.beginPath();
  for (let i = 0; i <= 22; i++) { const a = i / 22 * 6.2832, r = 34 + 24 * Math.abs(Math.sin(i * 4.7) * Math.cos(i * 1.9)); hg.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
  hg.fill();
  gr = hg.createRadialGradient(64, 64, 2, 64, 64, 20);
  gr.addColorStop(0, 'rgba(8,8,8,1)'); gr.addColorStop(0.7, 'rgba(18,17,16,0.95)'); gr.addColorStop(1, 'rgba(30,28,26,0)');
  hg.fillStyle = gr; hg.fillRect(40, 40, 48, 48);
  const holeT = new THREE.CanvasTexture(holeC);
  holeT.colorSpace = THREE.NoColorSpace;
  const dB = new Builder();
  for (let i = 0; i < MAXD; i++) { const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => dB.vert([x, y, 0], [0, 0, 1], [1, 0, 0], [(x + 1) / 2, (y + 1) / 2], [0, 0], [0.5, 0.49, 0.46, 0], [0, 0, 1, 1])); dB.quad(v[0], v[1], v[2], v[3]); }
  const dGeo = dB.geometry(), decals = new THREE.Mesh(dGeo, surface(shared, KIND.mark, { mark: holeT, transparent: true, offset: -4, mat: [-1, 0, 0, 0], bump: 0 }));
  decals.frustumCulled = false; decals.renderOrder = 5; decals.visible = false;
  scene.add(decals);
  let cur = 0;
  const seen = new WeakMap();
  function hole(p, n, metal) {
    const s = metal ? 0.024 : 0.05, h = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], a = Math.random() * 6.28;
    let u = [h[1] * n[2] - h[2] * n[1], h[2] * n[0] - h[0] * n[2], h[0] * n[1] - h[1] * n[0]]; const l = Math.hypot(...u); u = u.map((v) => v / l);
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], P = dGeo.attributes.position, N = dGeo.attributes.normal, C = dGeo.attributes.aC, k = cur * 4;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], i) => { const cx = (x * Math.cos(a) - y * Math.sin(a)) * s, cy = (x * Math.sin(a) + y * Math.cos(a)) * s; P.setXYZ(k + i, p[0] + u[0] * cx + v[0] * cy + n[0] * 0.004, p[1] + u[1] * cx + v[1] * cy + n[1] * 0.004, p[2] + u[2] * cx + v[2] * cy + n[2] * 0.004); N.setXYZ(k + i, n[0], n[1], n[2]); C.setXYZW(k + i, 0.5, 0.49, 0.46, 1); });
    P.needsUpdate = N.needsUpdate = C.needsUpdate = true; cur = (cur + 1) % MAXD; decals.visible = true;
  }
  function impact(p) {
    let best = 0.12, hit = null;
    for (const q of W.prims) for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
      const at = s > 0 ? q.max[k] : q.min[k], d = Math.abs(p[k] - at), i = (k + 1) % 3, j = (k + 2) % 3;
      if (d < best && p[i] > q.min[i] - 0.02 && p[i] < q.max[i] + 0.02 && p[j] > q.min[j] - 0.02 && p[j] < q.max[j] + 0.02) { best = d; const n = [0, 0, 0]; n[k] = s; hit = { n, q }; }
    }
    const metal = hit && hit.q.mat !== 'concrete', n = hit ? hit.n : [0, 1, 0];
    if (hit) hole(p, n, metal);
    if (metal) { for (let i = 0; i < 6; i++) chip(p, n, [6, 3.2, 1.1], 3.4, 0.16, 0.0055); puff(p, n, [0.4, 0.4, 0.4], 0.035, 0.7, 0.32, 0.22); }
    else { for (let i = 0; i < 3; i++) puff(p, n, [0.62, 0.58, 0.52], 0.05, 1.5, 0.6, 0.42); for (let i = 0; i < 4; i++) chip(p, n, [0.2, 0.19, 0.17], 2.4, 0.4, 0.007); }
  }

  const tGeo = new THREE.BufferGeometry(), TN = 16;
  tGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TN * 12), 3).setUsage(THREE.DynamicDrawUsage));
  tGeo.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(TN * 12), 3).setUsage(THREE.DynamicDrawUsage));
  const ti = []; for (let i = 0; i < TN; i++) ti.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  tGeo.setIndex(ti);
  const tMat = new THREE.ShaderMaterial({ name: 'real-tracer', defines: direct ? { DIRECT: '' } : {}, uniforms: shared.uniforms, vertexShader: 'attribute vec3 aS; varying vec3 vS; void main() { vS = aS; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: (direct ? TONE : '') + 'varying vec3 vS; void main() { float a = (1.0 - vS.x * vS.x) * vS.z * smoothstep(0.0, 0.5, vS.y); vec3 c = vec3(6.0, 4.4, 2.4) * a;\n#ifdef DIRECT\n c = min(c, vec3(1.0));\n#endif\n gl_FragColor = vec4(c, 1.0); }', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const tracers = new THREE.Mesh(tGeo, tMat);
  tracers.frustumCulled = false; tracers.renderOrder = 61;
  scene.add(tracers);

  const ghostMat = new THREE.ShaderMaterial({
    name: 'real-ghost', uniforms: { uF: { value: 1 } }, vertexShader: 'varying vec3 vN; varying vec3 vV; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vN = mat3(modelMatrix) * normal; vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform float uF; varying vec3 vN; varying vec3 vV; void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0); gl_FragColor = vec4(vec3(0.16, 0.9, 0.56) * (0.35 + 1.5 * f), (0.12 + 0.6 * f) * uF); }', transparent: true, depthWrite: false, toneMapped: false
  });
  const ghost = new THREE.Group();
  for (const [x, a, b, r] of [[-0.1, 0.12, 0.82, 0.085], [0.1, 0.12, 0.82, 0.085], [0, 0.95, 1.36, 0.19], [-0.25, 0.98, 1.36, 0.058], [0.25, 0.98, 1.36, 0.058]]) { const g = new THREE.CapsuleGeometry(r, b - a, 6, 12); g.translate(x, (a + b) / 2, 0); ghost.add(new THREE.Mesh(g, ghostMat)); }
  const hd = new THREE.SphereGeometry(0.12, 16, 12); hd.translate(0, 1.68, 0); ghost.add(new THREE.Mesh(hd, ghostMat));
  ghost.visible = false; ghost.traverse((o) => { o.renderOrder = 59; });
  scene.add(ghost);

  const A = new THREE.Vector3(), Bv = new THREE.Vector3(), D = new THREE.Vector3(), S = new THREE.Vector3();
  function update(sc, cam, dt) {
    updateTargets(sc.targetsDown, cam, dt);
    for (const s of sc.sparks || []) { if (!s || !s.pos) continue; const prev = seen.get(s); if (prev === undefined || s.age01 < prev - 1e-6) impact(s.pos); seen.set(s, s.age01); }
    let n = 0;
    for (let i = ps.length - 1; i >= 0; i--) {
      const q = ps[i]; q.t += dt; const k = q.t / q.life;
      if (k >= 1) { ps.splice(i, 1); continue; }
      const dr = Math.exp(-dt * (q.k ? 1.2 : 4)); for (let j = 0; j < 3; j++) { q.v[j] *= dr; q.p[j] += q.v[j] * dt; } if (q.k) q.v[1] -= 9.8 * dt;
      iA.setXYZW(n, q.p[0], q.p[1], q.p[2], q.s + q.g * Math.sqrt(k)); iB.setXYZW(n, q.k ? q.v[0] : q.r + k, q.v[1], q.v[2], q.k); iC.setXYZW(n, q.col[0], q.col[1], q.col[2], q.a * (q.k ? 1 : (1 - k) * (1 - k))); n++;
    }
    pg.instanceCount = n; dust.visible = n > 0; iA.needsUpdate = iB.needsUpdate = iC.needsUpdate = true;
    const P = tGeo.attributes.position, Q = tGeo.attributes.aS;
    let live = 0;
    for (let i = 0; i < TN; i++) {
      const t = sc.tracers && sc.tracers[i];
      let ok = false;
      if (t && t.from && t.to) {
        A.fromArray(t.from); Bv.fromArray(t.to); D.subVectors(Bv, A); const len = D.length();
        if (len > 2) {
          D.divideScalar(len); const h = Math.min(len, 1.2 + (len - 1.2) * Math.min(1, 0.2 + t.age01 * 1.1)), seg = Math.min(h - 0.9, 1.8 + len * 0.05);
          if (seg > 0.1) {
            const e = A.clone().addScaledVector(D, h), b = A.clone().addScaledVector(D, h - seg); S.subVectors(cam.position, b).cross(D).normalize().multiplyScalar(0.0045 + 0.0004 * cam.position.distanceTo(e)); const a = 0.8 * (1 - t.age01);
            [[b, -1, 0], [b, 1, 0], [e, 1, 1], [e, -1, 1]].forEach(([p, x, y], j) => { P.setXYZ(i * 4 + j, p.x + S.x * x, p.y + S.y * x, p.z + S.z * x); Q.setXYZ(i * 4 + j, x, y, a); }); ok = true; live++;
          }
        }
      }
      if (!ok) for (let j = 0; j < 4; j++) P.setXYZ(i * 4 + j, 0, -50, 0);
    }
    P.needsUpdate = Q.needsUpdate = true; tracers.visible = live > 0;
    const g = sc.ghost;
    ghost.visible = !!(g && g.active);
    if (ghost.visible) { ghost.position.set(g.pos[0], g.pos[1], g.pos[2]); ghost.rotation.y = g.yaw || 0; ghost.scale.y = g.flags & 3 ? 0.66 : 1; ghostMat.uniforms.uF.value = Math.min(1, Math.max(0.1, (cam.position.distanceTo(ghost.position) - 0.8) / 2.5)); }
  }
  function clear() { ps.length = 0; decals.visible = false; cur = 0; const P = dGeo.attributes.position; for (let i = 0; i < P.count; i++) P.setXYZ(i, 0, -50, 0); P.needsUpdate = true; }
  clear();
  function reveal() { dust.visible = tracers.visible = ghost.visible = decals.visible = true; pg.instanceCount = 1; }
  return { setTargets, update, clear, reveal, group, soft: [dust, tracers, ghost] };
}
