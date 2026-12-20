import * as THREE from 'three';

export function halton(i, b) {
  let f = 1, r = 0;
  while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); }
  return r;
}

export function createTemporal() {
  const u = {
    jitter: { value: new THREE.Vector2() },
    proj: { value: new THREE.Vector4(1, 1, 0.5, 40000) },
    projOff: { value: new THREE.Vector2() },
    rel: { value: new THREE.Matrix4() },
    prevProj: { value: new THREE.Matrix4() },
    dynLocal0: { value: new THREE.Matrix4() },
    dynRel0: { value: new THREE.Matrix4() },
    dynMin0: { value: new THREE.Vector3() },
    dynMax0: { value: new THREE.Vector3() },
    dynSphere0: { value: new THREE.Vector4() },
    dynLocal1: { value: new THREE.Matrix4() },
    dynRel1: { value: new THREE.Matrix4() },
    dynMin1: { value: new THREE.Vector3() },
    dynMax1: { value: new THREE.Vector3() },
    dynSphere1: { value: new THREE.Vector4() },
    dynLocal2: { value: new THREE.Matrix4() },
    dynRel2: { value: new THREE.Matrix4() },
    dynMin2: { value: new THREE.Vector3() },
    dynMax2: { value: new THREE.Vector3() },
    dynSphere2: { value: new THREE.Vector4() },
    dynCount: { value: 0 },
    reset: { value: 1 }
  };
  const frameU = { value: 0 };
  const jitterNdc = { value: new THREE.Vector2() };
  const prevView = new THREE.Matrix4();
  const prevProjM = new THREE.Matrix4();
  const curProj = new THREE.Matrix4();
  const prevPos = new THREE.Vector3();
  const prevQuat = new THREE.Quaternion();
  const tmpM = new THREE.Matrix4();
  const tmpI = new THREE.Matrix4();
  const tmpB = new THREE.Box3();
  const tmpV = new THREE.Vector3();
  const tmpS = new THREE.Vector3();
  const dyn = [];
  let have = false;
  let forceReset = true;
  let frame = 0;
  let saved8 = 0, saved9 = 0, applied = false;
  let lastCut = 0;
  const cut = { dist: 12, angle: 0.45 };

  function setDynamic(list) {
    dyn.length = 0;
    for (const item of (Array.isArray(list) ? list : [list])) {
      if (!item) continue;
      const obj = item.isObject3D ? item : item.object;
      if (!obj || !obj.isObject3D) continue;
      dyn.push({ obj, margin: Number.isFinite(item.margin) ? item.margin : 0.35, fixed: item.box || null, prev: new THREE.Matrix4(), have: false, box: new THREE.Box3(), meshes: null, scan: 0, sig: -1, age: 0 });
      if (dyn.length >= 3) break;
    }
  }

  function phasesFor(scale) {
    return scale >= 0.95 ? 8 : Math.min(32, Math.max(8, Math.round(8 / (scale * scale) / 4) * 4));
  }

  function begin(cam, sw, sh, scale) {
    const n = phasesFor(scale);
    const i = (frame % n) + 1;
    const jx = halton(i, 2) - 0.5, jy = halton(i, 3) - 0.5;
    u.jitter.value.set(jx, jy);
    jitterNdc.value.set(2 * jx / sw, 2 * jy / sh);
    const e = cam.projectionMatrix.elements;
    curProj.copy(cam.projectionMatrix);
    saved8 = e[8]; saved9 = e[9];
    e[8] += 2 * jx / sw;
    e[9] += 2 * jy / sh;
    applied = true;
  }

  function restore(cam) {
    if (!applied) return;
    const e = cam.projectionMatrix.elements;
    e[8] = saved8; e[9] = saved9;
    applied = false;
  }

  function localBox(d) {
    if (d.fixed) { d.box.copy(d.fixed); return d.box; }
    const root = d.obj;
    if (!d.meshes || ++d.scan > 120) {
      d.scan = 0;
      d.meshes = [];
      root.traverse((o) => { if ((o.isMesh || o.isSkinnedMesh) && o.geometry && o.geometry.attributes && o.geometry.attributes.position) d.meshes.push(o); });
    }
    let sig = 0;
    for (let i = 0; i < d.meshes.length; i++) {
      let vis = true;
      for (let o = d.meshes[i]; o && o !== root; o = o.parent) if (!o.visible) { vis = false; break; }
      if (vis) sig = (sig * 31 + i + 1) | 0;
    }
    if (d.sig === sig && d.age < 10) { d.age++; return d.box; }
    d.sig = sig;
    d.age = 0;
    tmpI.copy(root.matrixWorld).invert();
    d.box.makeEmpty();
    for (const m of d.meshes) {
      let vis = true;
      for (let o = m; o && o !== root; o = o.parent) if (!o.visible) { vis = false; break; }
      if (!vis) continue;
      const g = m.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      tmpB.copy(g.boundingBox).applyMatrix4(tmpM.multiplyMatrices(tmpI, m.matrixWorld));
      d.box.union(tmpB);
    }
    if (d.box.isEmpty()) d.box.set(tmpV.set(-1, -1, -1), tmpS.set(1, 1, 1));
    d.box.expandByScalar(d.margin);
    return d.box;
  }

  function end(cam) {
    const view = cam.matrixWorldInverse;
    const e = curProj.elements;
    u.proj.value.set(1 / e[0], 1 / e[5], cam.near, cam.far);
    u.projOff.value.set(e[8], e[9]);
    let reset = forceReset || !have;
    if (have) {
      const dp = cam.position.distanceTo(prevPos);
      const dq = Math.min(1, Math.abs(cam.quaternion.dot(prevQuat)));
      if (dp > cut.dist || 2 * Math.acos(dq) > cut.angle) { reset = true; lastCut = frame; }
    }
    if (reset) {
      u.rel.value.identity();
      u.prevProj.value.copy(curProj);
    } else {
      u.rel.value.multiplyMatrices(prevView, cam.matrixWorld);
      u.prevProj.value.copy(prevProjM);
    }
    u.reset.value = reset ? 1 : 0;
    let n = 0;
    for (const d of dyn) {
      const o = d.obj;
      let vis = o.visible;
      for (let p = o.parent; vis && p; p = p.parent) if (!p.visible) vis = false;
      if (!vis) { d.have = false; continue; }
      const box = localBox(d);
      const L = u['dynLocal' + n].value, R = u['dynRel' + n].value;
      tmpI.copy(o.matrixWorld).invert();
      L.multiplyMatrices(tmpI, cam.matrixWorld);
      if (reset || !d.have) R.identity();
      else R.multiplyMatrices(prevView, d.prev).multiply(L);
      u['dynMin' + n].value.copy(box.min);
      u['dynMax' + n].value.copy(box.max);
      box.getCenter(tmpV).applyMatrix4(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
      const rad = box.getSize(tmpS).length() * 0.5 * Math.max(o.matrixWorld.getMaxScaleOnAxis(), 1e-3) + 0.5;
      u['dynSphere' + n].value.set(tmpV.x, tmpV.y, tmpV.z, rad * rad);
      n++;
    }
    u.dynCount.value = n;
  }

  function commit(cam) {
    prevView.copy(cam.matrixWorldInverse);
    prevProjM.copy(curProj);
    prevPos.copy(cam.position);
    prevQuat.copy(cam.quaternion);
    for (const d of dyn) { d.prev.copy(d.obj.matrixWorld); d.have = true; }
    have = true;
    forceReset = false;
    frame++;
    frameU.value = frame & 1023;
  }

  return {
    uniforms: u,
    frameUniform: frameU,
    jitterNdc,
    cut,
    setDynamic,
    begin,
    restore,
    end,
    commit,
    reset() { forceReset = true; },
    invalidate() { have = false; },
    get frame() { return frame; },
    get lastCut() { return lastCut; },
    get dynamic() { return dyn.map((d) => d.obj); },
    phasesFor
  };
}
