import * as THREE from 'three';

export function createTrails(capacity, opts = {}) {
  const P = Math.max(4, opts.points ?? 14);
  const life = opts.life ?? 0.13;
  const width = opts.width ?? 0.042;
  const minStep = opts.step ?? 0.3;
  const trails = [];
  for (let i = 0; i < capacity; i++) {
    trails.push({ pos: new Float32Array(P * 3), age: new Float32Array(P).fill(life + 1), k: new Float32Array(P), head: -1, color: new THREE.Color(opts.color ?? 0xff2a3a) });
  }
  const verts = capacity * P * 2;
  const position = new THREE.BufferAttribute(new Float32Array(verts * 3), 3);
  const color = new THREE.BufferAttribute(new Float32Array(verts * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  color.setUsage(THREE.DynamicDrawUsage);
  const index = [];
  for (let t = 0; t < capacity; t++) {
    const b = t * P * 2;
    for (let j = 0; j < P - 1; j++) {
      const a = b + j * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', position);
  geo.setAttribute('color', color);
  geo.setIndex(index);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'nr-light-trails';
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  const cam = new THREE.Vector3();
  const d = new THREE.Vector3();
  const tc = new THREE.Vector3();
  const side = new THREE.Vector3();

  function push(i, x, y, z, k) {
    const tr = trails[i];
    if (!tr) return;
    if (tr.head >= 0) {
      const o = tr.head * 3;
      const dx = x - tr.pos[o], dy = y - tr.pos[o + 1], dz = z - tr.pos[o + 2];
      if (dx * dx + dy * dy + dz * dz < minStep * minStep && tr.age[tr.head] < 0.03) {
        tr.pos[o] = x; tr.pos[o + 1] = y; tr.pos[o + 2] = z;
        tr.k[tr.head] = k;
        return;
      }
      if (dx * dx + dz * dz > 400) for (let j = 0; j < P; j++) tr.age[j] = life + 1;
    }
    tr.head = (tr.head + 1) % P;
    const o = tr.head * 3;
    tr.pos[o] = x; tr.pos[o + 1] = y; tr.pos[o + 2] = z;
    tr.age[tr.head] = 0;
    tr.k[tr.head] = k;
  }

  function update(camera, dt) {
    cam.setFromMatrixPosition(camera.matrixWorld);
    const pa = position.array;
    const ca = color.array;
    for (let t = 0; t < capacity; t++) {
      const tr = trails[t];
      const base = t * P * 2;
      for (let j = 0; j < P; j++) tr.age[j] += dt;
      for (let n = 0; n < P; n++) {
        const idx = tr.head < 0 ? 0 : ((tr.head - n) % P + P) % P;
        const nxt = ((idx - 1) % P + P) % P;
        const o = idx * 3;
        const a = tr.head < 0 ? 0 : Math.max(0, 1 - tr.age[idx] / life);
        const cd = Math.hypot(cam.x - tr.pos[o], cam.z - tr.pos[o + 2]);
        const fade = a * a * tr.k[idx] * Math.min(1, Math.max(0, (cd - 4) / 8));
        const px = tr.pos[o], py = tr.pos[o + 1], pz = tr.pos[o + 2];
        const q = nxt * 3;
        d.set(px - tr.pos[q], py - tr.pos[q + 1], pz - tr.pos[q + 2]);
        if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
        tc.set(cam.x - px, cam.y - py, cam.z - pz);
        side.crossVectors(d, tc).normalize().multiplyScalar(width * (0.35 + 0.65 * a));
        const v = (base + n * 2) * 3;
        pa[v] = px + side.x; pa[v + 1] = py + side.y; pa[v + 2] = pz + side.z;
        pa[v + 3] = px - side.x; pa[v + 4] = py - side.y; pa[v + 5] = pz - side.z;
        const r = tr.color.r * fade, g = tr.color.g * fade, b = tr.color.b * fade;
        ca[v] = r; ca[v + 1] = g; ca[v + 2] = b;
        ca[v + 3] = r; ca[v + 4] = g; ca[v + 5] = b;
      }
    }
    position.needsUpdate = true;
    color.needsUpdate = true;
  }

  return {
    mesh,
    push,
    update,
    setIntensity(k) { mat.opacity = k; },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      mat.dispose();
    },
  };
}
