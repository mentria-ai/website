import * as THREE from 'three';
import { createFlyerMesh, animateFlyerMesh } from './flyer-mesh.js';
import { createTrails, warmOverlay } from './trails.js';

const RATE = 20;
const AHEAD = 120;
const BEHIND = 16;
const PATHN = AHEAD + BEHIND + 1;
const AHEAD_M = 150;
const BEHIND_M = 30;
const GHOST_TINT = 0xd6ecff;
const GUIDE_TINT = 0xffe6c2;
const GUIDE_HEAD = 1.2;
const SUN = new THREE.Vector3(0.52, 0.7, 0.49).normalize();

const PATH_VERT = `
attribute vec3 aNext;
attribute float aW;
attribute float aSide;
uniform vec2 uRes;
uniform float uPx;
varying float vA;
varying float vS;
void main() {
  vec4 cp = projectionMatrix * viewMatrix * vec4(position, 1.0);
  vec4 cq = projectionMatrix * viewMatrix * vec4(aNext, 1.0);
  vS = aSide;
  const float WN = 0.3;
  if (cp.w < WN) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
  if (cq.w < WN) cq = mix(cp, cq, (cp.w - WN) / max(cp.w - cq.w, 1e-4));
  vec2 d = (cp.xy / cp.w - cq.xy / cq.w) * uRes * 0.5;
  float dl = length(d);
  vec2 n = dl > 1e-3 ? vec2(-d.y, d.x) / dl : vec2(0.0, 1.0);
  cp.xy += n * aSide * uPx * (uRes.y / 1080.0) / (uRes * 0.5) * cp.w;
  gl_Position = cp;
  float dist = length(position - cameraPosition);
  vA = aW * smoothstep(5.0, 16.0, dist) * (1.0 - smoothstep(700.0, 1600.0, dist));
}`;
const PATH_FRAG = `
uniform vec3 uColor;
uniform float uOpacity;
varying float vA;
varying float vS;
void main() {
  float s = 1.0 - vS * vS;
  float a = vA * s * uOpacity;
  if (!(a >= 0.003)) discard;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

function ghostMaterial(side, uni, tint, key) {
  const m = new THREE.MeshBasicMaterial({ color: tint, transparent: true, depthWrite: false, side, fog: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGhostA = uni.uGhostA;
    sh.uniforms.uRim = uni.uRim;
    sh.uniforms.uSunV = uni.uSunV;
    sh.uniforms.uCore = uni.uCore;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGN;\nvarying vec3 vGV;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  #ifdef USE_SKINNING
  vGN = normalMatrix * objectNormal;
  #else
  vGN = normalMatrix * normal;
  #endif
  vGV = -mvPosition.xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGhostA;\nuniform float uCore;\nuniform vec3 uRim;\nuniform vec3 uSunV;\nvarying vec3 vGN;\nvarying vec3 vGV;')
      .replace('#include <opaque_fragment>', `
  float gVl = length(vGV);
  vec3 gV = gVl > 1e-5 ? vGV / gVl : vec3(0.0, 0.0, 1.0);
  float gNl = length(vGN);
  vec3 gN = gNl > 1e-5 ? vGN / gNl : gV;
  if (dot(gN, gV) < 0.0) gN = -gN;
  float gRim = pow(clamp(1.0 - dot(gN, gV), 0.0, 1.0), 2.4);
  float gSun = 0.5 + 0.5 * max(dot(gN, uSunV), 0.0);
  outgoingLight = mix(diffuseColor.rgb * gSun * 0.7, uRim, gRim * 0.75);
  diffuseColor.a = uGhostA * (uCore + (1.0 - uCore) * gRim);
  #include <opaque_fragment>`);
  };
  m.name = key.replace(/-\d+[sm]$/, '') + '-body';
  m.customProgramCacheKey = () => 'wl-ghost-basic-' + key + '-' + side;
  return m;
}

function dotTexture() {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,0.95)');
  gr.addColorStop(0.32, 'rgba(255,255,255,0.75)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.18)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function fmtDelta(d) {
  const a = Math.abs(d);
  const s = a >= 10 ? a.toFixed(0) : a.toFixed(1);
  return (d > 0.05 ? '+' : d < -0.05 ? '−' : '±') + s + ' s';
}

function createTrack(samples) {
  const n = samples.length;
  const cum = new Float32Array(n);
  for (let i = 1; i < n; i++) {
    const a = samples[i - 1], b = samples[i];
    cum[i] = cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const ares = { i: 0, u: 0 }, mres = { t: 0, s: 0, dist: 0 };
  let hint = 0;
  const vAt = (i, k) => {
    const lo = samples[Math.max(0, i - 1)], hi = samples[Math.min(n - 1, i + 1)];
    const span = Math.min(n - 1, i + 1) - Math.max(0, i - 1);
    return span > 0 ? (hi[k] - lo[k]) * RATE / span : 0;
  };
  return {
    samples, n, cum,
    duration: (n - 1) / RATE,
    resetMatch(i) { hint = Math.max(0, Math.min(n - 2, i | 0)); },
    at(t, st, quat) {
      const f = Math.max(0, Math.min(n - 1.0001, t * RATE));
      const i = Math.floor(f), u = f - i;
      const a = samples[i], b = samples[i + 1];
      st.pos.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
      st.vel.set(vAt(i, 0) + (vAt(i + 1, 0) - vAt(i, 0)) * u, vAt(i, 1) + (vAt(i + 1, 1) - vAt(i, 1)) * u, vAt(i, 2) + (vAt(i + 1, 2) - vAt(i, 2)) * u);
      if (Math.hypot(st.vel.x, st.vel.z) > 1) st.heading = Math.atan2(-st.vel.x, -st.vel.z);
      st.mode = a[7] === 1 ? 'canopy' : 'wingsuit';
      st.wing = typeof a[8] === 'number' ? a[8] + ((typeof b[8] === 'number' ? b[8] : a[8]) - a[8]) * u : 0.75;
      st.canopy = typeof a[9] === 'number' ? a[9] + ((typeof b[9] === 'number' ? b[9] : a[9]) - a[9]) * u : 1;
      if (quat) { qa.set(a[3], a[4], a[5], a[6]); qb.set(b[3], b[4], b[5], b[6]); quat.slerpQuaternions(qa, qb, u); }
      ares.i = i; ares.u = u;
      return ares;
    },
    sAt(t) {
      const f = Math.max(0, Math.min(n - 1.0001, t * RATE));
      const i = Math.floor(f);
      return cum[i] + (cum[i + 1] - cum[i]) * (f - i);
    },
    match(pos, t) {
      if (typeof t === 'number' && Math.abs(t * RATE - hint) > 80) hint = Math.max(0, Math.min(n - 2, Math.floor(t * RATE)));
      const lo = Math.max(0, hint - 12), hi = Math.min(n - 2, hint + 90);
      let best = Infinity, bi = -1, bu = 0;
      for (let i = lo; i <= hi; i++) {
        const a = samples[i], b = samples[i + 1];
        const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
        const apx = pos.x - a[0], apy = pos.y - a[1], apz = pos.z - a[2];
        const L2 = abx * abx + aby * aby + abz * abz;
        const u = L2 > 1e-6 ? Math.min(1, Math.max(0, (apx * abx + apy * aby + apz * abz) / L2)) : 0;
        const dx = apx - abx * u, dy = apy - aby * u, dz = apz - abz * u;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < best) { best = d2; bi = i; bu = u; }
      }
      if (bi < 0) return null;
      hint = bi;
      const dist = Math.sqrt(best);
      if (dist > 140 || (bi >= n - 2 && bu >= 0.999)) return null;
      mres.t = (bi + bu) / RATE; mres.s = cum[bi] + (cum[bi + 1] - cum[bi]) * bu; mres.dist = dist;
      return mres;
    }
  };
}

function createVisual(scene, opts) {
  const tint = opts.tint;
  const mesh = createFlyerMesh({ ghost: true, ghostColor: tint });
  mesh.visible = false;
  mesh.name = opts.name;
  mesh.userData.perf = 'trails';
  scene.add(mesh);
  const uni = { uGhostA: { value: 0.5 }, uCore: { value: opts.core || 0.12 }, uRim: { value: new THREE.Color().copy(opts.rim) }, uSunV: { value: new THREE.Vector3(0, 1, 0) } };
  const bodyMats = new Map();
  const bodyMat = (side, skinned) => {
    const k = side + (skinned ? 's' : 'm');
    if (!bodyMats.has(k)) bodyMats.set(k, ghostMaterial(side, uni, tint, opts.name + '-' + k));
    return bodyMats.get(k);
  };
  const lineMat = new THREE.LineBasicMaterial({ color: tint, transparent: true, opacity: 0.12, depthWrite: false, fog: false });
  mesh.traverse((o) => {
    if (o.isLine || o.isLineSegments) { o.material = lineMat; return; }
    if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
    if (o.material.colorWrite === false || o.name === 'pilotContactShadow') return;
    o.material = bodyMat(o.material.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.FrontSide, !!o.isSkinnedMesh);
  });

  const pgeo = new THREE.BufferGeometry();
  const ppos = new Float32Array(PATHN * 2 * 3), pnext = new Float32Array(PATHN * 2 * 3), pw = new Float32Array(PATHN * 2), pside = new Float32Array(PATHN * 2);
  for (let i = 0; i < PATHN * 2; i++) pside[i] = i % 2 ? 1 : -1;
  const pidx = [];
  for (let i = 0; i < PATHN - 1; i++) { const a = i * 2; pidx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  const aPP = new THREE.BufferAttribute(ppos, 3).setUsage(THREE.DynamicDrawUsage);
  const aPN = new THREE.BufferAttribute(pnext, 3).setUsage(THREE.DynamicDrawUsage);
  const aPW = new THREE.BufferAttribute(pw, 1).setUsage(THREE.DynamicDrawUsage);
  pgeo.setAttribute('position', aPP);
  pgeo.setAttribute('aNext', aPN);
  pgeo.setAttribute('aW', aPW);
  pgeo.setAttribute('aSide', new THREE.BufferAttribute(pside, 1));
  pgeo.setIndex(pidx);
  const puni = { uRes: { value: new THREE.Vector2(1920, 1080) }, uPx: { value: 0.9 }, uColor: { value: new THREE.Color().copy(opts.rim).multiplyScalar(0.95) }, uOpacity: { value: 0 } };
  const pmat = new THREE.ShaderMaterial({ uniforms: puni, vertexShader: PATH_VERT, fragmentShader: PATH_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  pmat.name = opts.name + '-path';
  const path = new THREE.Mesh(pgeo, pmat);
  path.name = opts.name + 'Path';
  path.frustumCulled = false;
  path.renderOrder = 3;
  path.visible = false;
  const pres = new THREE.Vector2();
  path.onBeforeRender = (r) => { r.getDrawingBufferSize(pres); puni.uRes.value.copy(pres); };
  path.userData.perf = 'trails';
  scene.add(path);

  const dotMat = new THREE.SpriteMaterial({ map: dotTexture(), color: tint, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: false, fog: false });
  const dot = new THREE.Sprite(dotMat);
  dot.name = opts.name + 'Marker';
  dot.scale.set(opts.dot || 0.011, opts.dot || 0.011, 1);
  dot.renderOrder = 6;
  dot.visible = false;
  dot.userData.perf = 'trails';
  scene.add(dot);

  const tagCanvas = document.createElement('canvas');
  tagCanvas.width = 256; tagCanvas.height = 64;
  const tagTex = new THREE.CanvasTexture(tagCanvas);
  tagTex.colorSpace = THREE.SRGBColorSpace;
  const tagMat = new THREE.SpriteMaterial({ map: tagTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, sizeAttenuation: false, fog: false });
  const tag = new THREE.Sprite(tagMat);
  tag.name = opts.name + 'Tag';
  tag.center.set(0.5, -0.35);
  tag.scale.set(0.13, 0.0325, 1);
  tag.renderOrder = 7;
  tag.visible = false;
  tag.userData.perf = 'trails';
  scene.add(tag);

  let tagText = '', tagAt = -1, frame = 0, lastMode = null;
  const pv = new THREE.Vector3(), tmp = new THREE.Vector3();
  const V = {
    mesh, path, dot, tag, uni, quality: 1, fade: 0,
    drawTag(text, color) {
      if (text === tagText) return;
      const now = performance.now();
      if (now - tagAt < 120 && tagText) return;
      tagText = text; tagAt = now;
      const g = tagCanvas.getContext('2d');
      g.clearRect(0, 0, 256, 64);
      g.font = '600 34px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.shadowColor = 'rgba(0,0,0,0.55)';
      g.shadowBlur = 7;
      g.fillStyle = color;
      g.fillText(text, 128, 34);
      tagTex.needsUpdate = true;
    },
    sun(env, cam) {
      const sd = env && env.sunDir && env.sunDir.value ? env.sunDir.value : SUN;
      uni.uSunV.value.copy(sd);
      if (cam && cam.matrixWorldInverse) uni.uSunV.value.transformDirection(cam.matrixWorldInverse);
    },
    pose(st, quat, t, cam) {
      mesh.position.copy(st.pos);
      frame++;
      let every = 1;
      if (cam) {
        const dc = cam.position.distanceTo(st.pos);
        pv.copy(st.pos).project(cam);
        const off = pv.z > 1 || Math.abs(pv.x) > 1.4 || Math.abs(pv.y) > 1.4;
        every = off ? 8 : dc > 80 ? 4 : dc > 25 ? 2 : 1;
      }
      if (frame % every === 0 || st.mode !== lastMode) animateFlyerMesh(mesh, st, t);
      lastMode = st.mode;
      mesh.quaternion.copy(quat);
    },
    onScreen(pos, cam) {
      pv.copy(pos).project(cam);
      return pv.z < 1 && Math.abs(pv.x) < 0.92 && Math.abs(pv.y) < 0.9;
    },
    path3(track, i, u, pos) {
      const S = track.samples, n = track.n;
      let dAhead = 0, dBehind = 0;
      let px = pos.x, py = pos.y, pz = pos.z;
      for (let k = BEHIND; k < PATHN; k++) {
        const s = i + (k - BEHIND);
        let x, y, z;
        if (k === BEHIND) { x = pos.x; y = pos.y; z = pos.z; }
        else { const a = S[Math.min(n - 1, s)]; x = a[0]; y = a[1]; z = a[2]; dAhead += Math.hypot(x - px, y - py, z - pz); }
        const valid = s <= n - 1;
        const w = !valid ? 0 : Math.pow(Math.max(0, 1 - dAhead / AHEAD_M), 1.2) * Math.min(1, 0.3 + dAhead / 14);
        const o = k * 2 * 3;
        ppos[o] = x; ppos[o + 1] = y; ppos[o + 2] = z; ppos[o + 3] = x; ppos[o + 4] = y; ppos[o + 5] = z;
        pw[k * 2] = w; pw[k * 2 + 1] = w;
        px = x; py = y; pz = z;
      }
      px = pos.x; py = pos.y; pz = pos.z;
      for (let k = BEHIND - 1; k >= 0; k--) {
        const s = i - (BEHIND - 1 - k);
        const a = S[Math.max(0, s)];
        const x = a[0], y = a[1], z = a[2];
        dBehind += Math.hypot(x - px, y - py, z - pz);
        const w = s < 0 ? 0 : Math.pow(Math.max(0, 1 - dBehind / BEHIND_M), 1.5);
        const o = k * 2 * 3;
        ppos[o] = x; ppos[o + 1] = y; ppos[o + 2] = z; ppos[o + 3] = x; ppos[o + 4] = y; ppos[o + 5] = z;
        pw[k * 2] = w; pw[k * 2 + 1] = w;
        px = x; py = y; pz = z;
      }
      for (let k = 0; k < PATHN; k++) {
        const o = k * 2 * 3;
        let nx, ny, nz;
        if (k < PATHN - 1) { const q = (k + 1) * 2 * 3; nx = ppos[q]; ny = ppos[q + 1]; nz = ppos[q + 2]; }
        else { const q = (k - 1) * 2 * 3; nx = 2 * ppos[o] - ppos[q]; ny = 2 * ppos[o + 1] - ppos[q + 1]; nz = 2 * ppos[o + 2] - ppos[q + 2]; }
        if (Math.abs(nx - ppos[o]) + Math.abs(ny - ppos[o + 1]) + Math.abs(nz - ppos[o + 2]) < 1e-4) { nx += 0.01; }
        pnext[o] = nx; pnext[o + 1] = ny; pnext[o + 2] = nz; pnext[o + 3] = nx; pnext[o + 4] = ny; pnext[o + 5] = nz;
      }
      aPP.needsUpdate = true; aPN.needsUpdate = true; aPW.needsUpdate = true;
    },
    show(st, cam, a, pathA, tagA, track, iu) {
      V.fade = a;
      V.uni.uGhostA.value = (opts.alpha || 0.55) * a;
      lineMat.opacity = 0.12 * a;
      mesh.visible = a > 0.01;
      const dCam = cam ? cam.position.distanceTo(st.pos) : 30;
      const far = smooth(opts.farNear || 45, opts.farFar || 95, dCam);
      path.visible = V.quality > 0 && pathA > 0.01 && st.mode === 'wingsuit' && !!track;
      if (path.visible) { V.path3(track, iu.i, iu.u, st.pos); puni.uOpacity.value = 0.2 * pathA * (0.6 + 0.4 * far); }
      dotMat.opacity = (opts.dotA || 0.55) * far * Math.min(1, a * 3);
      dot.visible = dotMat.opacity > 0.01;
      if (dot.visible) dot.position.copy(st.pos);
      tagMat.opacity += (tagA - tagMat.opacity) * 0.15;
      tag.visible = tagMat.opacity > 0.02;
      if (tag.visible) tag.position.copy(st.pos).add(tmp.set(0, 0.9, 0));
    },
    warm(ctx) { if (!V.warmed && ctx && ctx.renderer && ctx.camera) V.warmed = warmOverlay(ctx.renderer, ctx.camera, [path, dot, tag]); },
    hideAll() { mesh.visible = false; path.visible = false; dot.visible = false; tag.visible = false; tagMat.opacity = 0; V.fade = 0; },
    dispose() {
      scene.remove(mesh, path, dot, tag);
      pgeo.dispose(); pmat.dispose(); for (const m of bodyMats.values()) m.dispose(); lineMat.dispose();
      dotMat.map.dispose(); dotMat.dispose(); tagTex.dispose(); tagMat.dispose();
    }
  };
  return V;
}

export function createGhost(scene) {
  const V = createVisual(scene, { name: 'ghost', tint: GHOST_TINT, rim: new THREE.Color(0.95, 1.05, 1.2), alpha: 0.66, core: 0.22 });
  const mesh = V.mesh;
  let rec = [];
  let recT = 0;
  let track = null;
  let live = null;
  let delta = null, deltaS = null, gap = Infinity, fadeA = 0, tagOn = true;
  const quat = new THREE.Quaternion();
  const state = { mode: 'wingsuit', pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0, alpha: 0.3, bank: 0, canopy: 1, agl: 60, time: 0, wing: 0.75, roll: 0, pitchBody: 0, flare: 0 };
  const r2 = (v) => Math.round(v * 100) / 100;

  function hideAll() { V.hideAll(); fadeA = 0; }

  const api = {
    mesh,
    path: V.path,
    overlay: [V.path, V.dot, V.tag],
    startRecording() { rec = []; recT = 0; },
    record(flyer, q, dt) {
      if (flyer.mode !== 'wingsuit' && flyer.mode !== 'canopy') return;
      live = flyer;
      recT += dt;
      if (rec.length && recT < rec.length / RATE) return;
      const wing = typeof flyer.wing === 'number' ? flyer.wing : 0.75;
      const canopy = typeof flyer.canopy === 'number' ? flyer.canopy : 1;
      rec.push([Math.round(flyer.pos.x * 10) / 10, Math.round(flyer.pos.y * 10) / 10, Math.round(flyer.pos.z * 10) / 10, +q.x.toFixed(3), +q.y.toFixed(3), +q.z.toFixed(3), +q.w.toFixed(3), flyer.mode === 'canopy' ? 1 : 0, r2(wing), r2(canopy)]);
    },
    save(key) { try { localStorage.setItem(key, JSON.stringify(rec)); } catch (_) {} },
    load(key) {
      let play = null;
      try { const v = JSON.parse(localStorage.getItem(key) || 'null'); play = Array.isArray(v) && v.length > 10 && Array.isArray(v[0]) ? v : null; } catch (_) { play = null; }
      track = play ? createTrack(play) : null;
      delta = null; deltaS = null; gap = Infinity;
      hideAll();
      return !!track;
    },
    info() { return { active: !!track && mesh.visible, delta: deltaS, gap }; },
    get delta() { return deltaS; },
    setTag(on) { tagOn = !!on; },
    setQuality(level) { V.quality = Math.max(0, Math.min(2, level | 0)); },
    update(t, ctx) {
      V.warm(ctx);
      if (!track || !(t > 0) || t >= track.duration) { hideAll(); return; }
      const iu = track.at(t, state, quat);
      state.time = t;
      const cam = ctx && ctx.camera ? ctx.camera : null;
      V.sun(ctx && ctx.env, cam);
      V.pose(state, quat, t, cam);
      const subj = ctx && ctx.flyer ? ctx.flyer : live && Math.abs((live.time || 0) - t) < 0.25 ? live : null;
      const dt = ctx && typeof ctx.realDt === 'number' ? ctx.realDt : 1 / 60;
      if (subj && subj.pos && (subj.mode === 'wingsuit' || subj.mode === 'canopy')) {
        const m = track.match(subj.pos, t);
        delta = m ? t - m.t : null;
        gap = subj.pos.distanceTo(state.pos);
      } else { delta = null; gap = subj && subj.pos ? subj.pos.distanceTo(state.pos) : Infinity; }
      if (delta === null) deltaS = null;
      else deltaS = deltaS === null ? delta : deltaS + (delta - deltaS) * Math.min(1, dt * 5);
      const dCam = cam ? cam.position.distanceTo(state.pos) : 30;
      const endF = smooth(0, 1.2, track.duration - t);
      const target = smooth(2.2, 7, dCam) * (0.3 + 0.7 * smooth(1.2, 5, gap)) * endF * smooth(0.15, 0.7, t);
      fadeA += (target - fadeA) * Math.min(1, dt * 6);
      let tagA = 0;
      if (tagOn && cam && deltaS !== null && t > 1.5 && dCam > 4 && dCam < 260 && V.onScreen(state.pos, cam)) tagA = 0.9 * smooth(4, 8, dCam) * smooth(2, 5, gap) * (1 - smooth(200, 260, dCam)) * endF;
      if (tagA > 0) V.drawTag(fmtDelta(deltaS), deltaS < -0.05 ? '#a6f2c4' : deltaS > 0.05 ? '#ffc58a' : '#f2f6fa');
      V.show(state, cam, fadeA, fadeA * endF * smooth(0.3, 1.2, t), tagA, track, iu);
    },
    hide() { hideAll(); },
    dispose() { V.dispose(); }
  };
  mesh.userData.owner = api;
  return api;
}

export function createGuide(scene) {
  const V = createVisual(scene, { name: 'guide', tint: GUIDE_TINT, rim: new THREE.Color(1.15, 1.02, 0.86), dot: 0.015, dotA: 0.85, alpha: 0.85, core: 0.32, farNear: 28, farFar: 70 });
  const mesh = V.mesh;
  const trails = createTrails(scene, mesh);
  trails.setSmoke(false);
  trails.setDustEnabled(false);
  trails.group.name = 'guideTrails';
  let track = null, gt = 0, started = false, since = 0, fadeA = 0, gap = 0, rate = 1, token = 0, pathOn = false, trailsWarm = false;
  const quat = new THREE.Quaternion();
  const state = { mode: 'wingsuit', pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0, alpha: 0.3, bank: 0, canopy: 1, agl: 60, time: 0, wing: 0.75, roll: 0, pitchBody: 0, flare: 0 };
  const fake = { mode: 'wingsuit', pos: state.pos, vel: new THREE.Vector3(), wing: 0.75, time: 0, heading: 0, gload: 1, airspeed: 0, events: [] };
  const sa = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0 }, sb = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: 0 }, acc = new THREE.Vector3();
  const tctx = { flyer: fake, camera: null, env: null, screen: 'play', mode: 'line', realDt: 0 };

  function hideAll() { V.hideAll(); trails.group.visible = false; fadeA = 0; }
  function setSamples(v) {
    track = Array.isArray(v) && v.length > 10 && Array.isArray(v[0]) ? createTrack(v) : null;
    started = false; gt = GUIDE_HEAD; since = 0;
    trails.clear();
    hideAll();
    return !!track;
  }

  const api = {
    mesh,
    path: V.path,
    trails,
    overlay: [V.path, V.dot, V.tag, trails.group],
    load(src) {
      const my = ++token;
      if (!src) return Promise.resolve(setSamples(null));
      if (Array.isArray(src)) return Promise.resolve(setSamples(src));
      setSamples(null);
      return fetch(src).then((r) => (r.ok ? r.json() : null)).then((v) => (my === token ? setSamples(v) : false)).catch(() => false);
    },
    reset() { started = false; gt = GUIDE_HEAD; since = 0; trails.clear(); hideAll(); },
    info() { return { active: !!track && started, gap, rate, t: gt }; },
    setPath(on) { pathOn = !!on; },
    setQuality(level) { V.quality = Math.max(0, Math.min(2, level | 0)); trails.setQuality(V.quality); if (V.quality === 0) trails.group.visible = false; },
    update(dt, ctx) {
      V.warm(ctx);
      if (!trailsWarm && ctx && ctx.renderer && ctx.camera) trailsWarm = warmOverlay(ctx.renderer, ctx.camera, [trails.group]);
      const f = ctx && ctx.flyer;
      const menu = !ctx || ctx.screen === 'title' || ctx.screen === 'controls';
      if (!track || !f || menu) { hideAll(); return; }
      dt = Math.max(0, Math.min(0.1, dt || 0));
      if (f.mode === 'ready') { if (started) api.reset(); hideAll(); return; }
      if (!started) { started = true; gt = GUIDE_HEAD; since = 0; trails.clear(); }
      const m = track.match(f.pos, Math.max(0, (f.time || 0)));
      const sG = track.sAt(gt);
      gap = m ? sG - m.s : 90;
      const flying = f.mode === 'wingsuit' || f.mode === 'canopy';
      rate = m && flying ? Math.min(1.5, Math.max(0.6, 1 + (90 - gap) / 90)) : 1;
      gt += dt * rate;
      since += dt;
      if (gt >= track.duration) { hideAll(); return; }
      const iu = track.at(gt, state, quat);
      state.time = gt;
      const cam = ctx.camera || null;
      V.sun(ctx.env, cam);
      V.pose(state, quat, gt, cam);
      const dP = f.pos.distanceTo(state.pos);
      const dCam = cam ? cam.position.distanceTo(state.pos) : 30;
      const endF = smooth(0, 1.2, track.duration - gt);
      const target = smooth(0, 0.4, since) * smooth(12, 25, dP) * smooth(2.2, 7, dCam) * endF;
      const rdt = typeof ctx.realDt === 'number' ? ctx.realDt : 1 / 60;
      fadeA += (target - fadeA) * Math.min(1, rdt * 6);
      let tagA = 0;
      if (since < 3) tagA = cam && dCam > 6 && V.onScreen(state.pos, cam) ? 0.85 * (1 - smooth(2.4, 3, since)) * Math.min(1, fadeA * 2) : 0;
      if (tagA > 0) V.drawTag('GUIDE', '#ffe6c2');
      V.show(state, cam, fadeA, pathOn ? fadeA * endF : 0, tagA, track, iu);
      if (V.quality > 0 && fadeA > 0.02) {
        fake.mode = state.mode; fake.wing = state.wing; fake.time = gt; fake.heading = state.heading;
        fake.vel.copy(state.vel).multiplyScalar(rate);
        track.at(Math.max(0, gt - 0.15), sa, null);
        track.at(Math.min(track.duration, gt + 0.15), sb, null);
        acc.copy(sb.vel).sub(sa.vel).divideScalar(0.3);
        acc.y += 9.81;
        fake.gload = Math.min(4, acc.length() / 9.81);
        fake.airspeed = state.vel.length();
        tctx.camera = cam; tctx.env = ctx.env || null; tctx.screen = ctx.screen; tctx.realDt = rdt;
        trails.update(dt * rate, tctx);
        trails.group.visible = true;
      } else trails.group.visible = false;
    },
    hide() { hideAll(); },
    dispose() { V.dispose(); trails.dispose(); }
  };
  mesh.userData.owner = api;
  return api;
}
