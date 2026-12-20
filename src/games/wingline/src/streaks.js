import * as THREE from 'three';
import { warmOverlay } from './trails.js';

const COUNTS = [80, 170, 250];
const BOX = 20;
const SHUTTER = 1 / 24;

export const STREAK_SHARED = {
  uniforms: {
    uShutter: { value: SHUTTER },
    uRelVel: { value: new THREE.Vector3() },
    uSpeed: { value: 0 },
    uSpeedK: { value: 0 },
    uProx: { value: 0 },
    uPilot: { value: new THREE.Vector4(0, -0.3, 0.2, 16 / 9) },
    uEdge: { value: new THREE.Vector2(0.55, 0.95) }
  },
  glsl: {
    maskChunk: `
float streakMask(vec2 ndc) {
  float e = length(ndc * vec2(1.0, 1.1));
  float m = smoothstep(uEdge.x, uEdge.y, e);
  vec2 d = vec2((ndc.x - uPilot.x) * uPilot.w, ndc.y - uPilot.y);
  return m * smoothstep(uPilot.z, uPilot.z * 1.6 + 1e-3, length(d));
}`,
    stretchChunk: `
vec3 streakTail(vec3 worldPos, vec3 relVel) {
  return worldPos + relVel * uShutter;
}`
  }
};

const VERT = `
attribute vec4 seed;
uniform vec3 uCam;
uniform float uBox;
uniform float uWidth;
uniform vec2 uRes;
uniform float uDensity;
uniform vec4 uWall;
uniform float uShutter;
uniform vec3 uRelVel;
uniform float uSpeedK;
uniform float uProx;
uniform vec4 uPilot;
uniform vec2 uEdge;
uniform float uLenK;
uniform float uTime;
varying float vA;
varying float vS;
varying float vT;
varying float vMote;
varying vec3 vTint;
varying vec4 vClip;
${STREAK_SHARED.glsl.maskChunk}
float h1(float x) { return fract(sin(x * 91.3458) * 47453.5453); }
void main() {
  float r1 = h1(seed.x * 13.1 + seed.y * 7.7);
  float r2 = h1(seed.z * 17.3 + seed.w * 3.9);
  float r3 = h1(seed.y * 23.9 + seed.z * 5.3);
  float r4 = h1(seed.w * 29.1 + seed.x * 11.7);
  vec3 drift = vec3(sin(uTime * (0.6 + 0.9 * r1) + r2 * 6.2832), sin(uTime * (0.5 + 0.8 * r3) + r4 * 6.2832) * 0.6, cos(uTime * (0.7 + 0.7 * r2) + r1 * 6.2832)) * (0.25 + 0.55 * r3);
  vec3 rel = mod(seed.xyz * 2.0 * uBox - uCam + uBox, 2.0 * uBox) - uBox + drift;
  vec3 head = uCam + rel;
  float mote = step(0.68, r4);
  float lenR = 0.25 + 1.45 * pow(r1, 1.6);
  float lenK = mix(lenR, 0.06 + 0.1 * r2, mote) * (1.0 + 0.45 * uProx) * uLenK;
  vec3 tail = head + uRelVel * uShutter * lenK;
  vec4 ch = projectionMatrix * viewMatrix * vec4(head, 1.0);
  vec4 ct = projectionMatrix * viewMatrix * vec4(tail, 1.0);
  const float WN = 0.3;
  if (ch.w < WN) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vS = 0.0; vT = 0.0; vMote = 0.0; vTint = vec3(1.0); return; }
  if (ct.w < WN) ct = mix(ch, ct, (ch.w - WN) / max(ch.w - ct.w, 1e-4));
  vec2 hs = ch.xy / ch.w * uRes * 0.5;
  vec2 ts = ct.xy / ct.w * uRes * 0.5;
  vec2 d = hs - ts;
  float dl = length(d);
  vec2 n = dl > 1e-3 ? vec2(-d.y, d.x) / dl : vec2(0.0, 1.0);
  float dist = length(rel);
  float nearW = mix(2.2, 0.75, smoothstep(2.5, 14.0, dist));
  float w = uWidth * (0.4 + 1.3 * pow(r2, 1.8)) * nearW * mix(1.0, 1.8, mote);
  float t = position.x;
  vec4 cp = mix(ch, ct, t);
  vec2 dir = dl > 1e-3 ? d / dl : vec2(1.0, 0.0);
  cp.xy += (n * w * position.y + dir * w * mote * (t * 2.0 - 1.0)) / (uRes * 0.5) * cp.w;
  gl_Position = cp;
  vClip = cp;
  float boxF = 1.0 - smoothstep(0.62 * uBox, uBox, max(max(abs(rel.x), abs(rel.y)), abs(rel.z)));
  float nearF = smoothstep(0.9, 2.8, dist);
  float pick = 1.0 - smoothstep(uDensity - 0.14, uDensity, fract(seed.w * 7.31 + seed.x * 3.71 + seed.z * 1.93));
  float wall = clamp(1.0 + uWall.w * dot(rel / max(dist, 1e-3), uWall.xyz), 0.0, 2.2);
  float lenF = mix(smoothstep(3.0, 18.0, dl), 1.0, mote);
  float mask = step(0.001, max(streakMask(ch.xy / ch.w), streakMask(ct.xy / ct.w)));
  float bright = 0.12 + 0.88 * pow(r3, 2.4);
  float soft = mix(1.0, 0.55, 1.0 - smoothstep(2.5, 8.0, dist));
  vT = t;
  vMote = mote;
  vTint = mix(vec3(1.0), vec3(0.86, 0.9, 0.97), r1) * mix(1.0, 0.92, r4);
  vA = boxF * nearF * pick * wall * lenF * mask * bright * soft * mix(1.0, 0.7, mote);
  vS = position.y;
}`;

const FRAG = `
uniform float uOpacity;
uniform vec3 uColor;
uniform vec4 uPilot;
uniform vec2 uEdge;
varying float vA;
varying float vS;
varying float vT;
varying float vMote;
varying vec3 vTint;
varying vec4 vClip;
${STREAK_SHARED.glsl.maskChunk}
void main() {
  float t = clamp(vT, 0.0, 1.0);
  float s = exp(-vS * vS * 2.6);
  float prof = mix(smoothstep(0.0, 0.1, t) * pow(1.0 - t, 1.6), exp(-pow(t * 2.0 - 1.0, 2.0) * 2.6), vMote);
  float a = vA * prof * s * uOpacity * streakMask(vClip.xy / vClip.w);
  if (!(a >= 0.002)) discard;
  gl_FragColor = vec4(uColor * vTint, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

export function createStreaks(scene, count = COUNTS[1]) {
  const max = COUNTS[2];
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, 1, 0, 1, -1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(max * 4);
  let s = 1234567;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < seeds.length; i++) seeds[i] = rnd();
  geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  geo.instanceCount = Math.min(max, count);
  const sh = STREAK_SHARED.uniforms;
  const uniforms = {
    uCam: { value: new THREE.Vector3() },
    uBox: { value: BOX },
    uWidth: { value: 1.0 },
    uRes: { value: new THREE.Vector2(1920, 1080) },
    uDensity: { value: 0.5 },
    uWall: { value: new THREE.Vector4(1, 0, 0, 0) },
    uOpacity: { value: 0 },
    uColor: { value: new THREE.Color(1.25, 1.28, 1.34) },
    uLenK: { value: 1 },
    uTime: { value: 0 },
    uShutter: sh.uShutter, uRelVel: sh.uRelVel, uSpeedK: sh.uSpeedK, uProx: sh.uProx, uPilot: sh.uPilot, uEdge: sh.uEdge
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide });
  mat.name = 'trails-streaks';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.visible = false;
  mesh.name = 'speedStreaks';
  const res = new THREE.Vector2();
  mesh.onBeforeRender = (renderer) => {
    renderer.getDrawingBufferSize(res);
    uniforms.uRes.value.copy(res);
    uniforms.uWidth.value = Math.max(0.85, res.y / 1080) * 1.0;
  };
  scene.add(mesh);
  let fade = 0, haveCam = false, k = 0, prox = 0, wallK = 0, warmed = false, base = geo.instanceCount, low = 0;
  const lastCam = new THREE.Vector3(), camVel = new THREE.Vector3(), inst = new THREE.Vector3(), tmp = new THREE.Vector3(), right = new THREE.Vector3(), wall = new THREE.Vector3(1, 0, 0), pv = new THREE.Vector4();
  const api = {
    mesh,
    shared: STREAK_SHARED,
    update(a, b, c) {
      let ctx, dt;
      if (typeof a === 'number') { dt = a; ctx = b || {}; }
      else { dt = c; ctx = { camera: { position: a }, flyer: { vel: b, mode: 'wingsuit', pos: a } }; }
      const cam = ctx.camera, f = ctx.flyer;
      if (!warmed && ctx.renderer && cam && cam.isCamera) warmed = warmOverlay(ctx.renderer, cam, [mesh]);
      if (!cam || !f || !f.pos) { api.hide(); return; }
      const rdt = Math.max(1e-4, typeof ctx.realDt === 'number' && ctx.realDt > 0 ? ctx.realDt : dt || 1 / 60);
      const cp = cam.position;
      if (haveCam) {
        inst.copy(cp).sub(lastCam).divideScalar(rdt);
        const fv = f.vel ? f.vel.length() : 0;
        const cut = inst.length() > Math.max(25, fv * 1.8 + 15);
        if (!cut) camVel.lerp(inst, Math.min(1, rdt * 14));
      } else camVel.set(0, 0, 0);
      lastCam.copy(cp);
      haveCam = true;
      const play = !ctx.screen || ctx.screen === 'play';
      if (!play || f.replay === true) { api.hide(); return; }
      const show = !ctx.veil && f.mode === 'wingsuit';
      const v = camVel.length();
      const wind = f.wind && typeof f.wind.x === 'number' ? f.wind : null;
      sh.uRelVel.value.copy(camVel);
      if (wind) sh.uRelVel.value.sub(wind);
      const rv = sh.uRelVel.value.length();
      const kt = show ? Math.max(smooth(44, 74, rv), 0.6 * prox * smooth(28, 44, rv)) : 0;
      k += (kt - k) * Math.min(1, rdt * 3.5);
      const pr = typeof f.proximity === 'number' && isFinite(f.proximity) ? 1 - smooth(6, 48, f.proximity) : 0;
      prox += (pr - prox) * Math.min(1, rdt * 3);
      fade += ((show ? 1 : 0) - fade) * Math.min(1, rdt * 4);
      const on = fade * k;
      sh.uSpeed.value = rv;
      sh.uSpeedK.value = on;
      sh.uProx.value = prox;
      const hi = smooth(72, 84, rv);
      const lw = show && typeof f.proximity === 'number' && isFinite(f.proximity) ? 1 - smooth(8, 16, f.proximity) : 0;
      low += (lw - low) * Math.min(1, rdt * 3);
      uniforms.uTime.value = (uniforms.uTime.value + rdt) % 3600;
      uniforms.uOpacity.value = fade * k * (0.22 + 0.07 * k + 0.07 * prox + 0.12 * hi);
      uniforms.uLenK.value = 1 + 0.25 * hi;
      uniforms.uDensity.value = Math.min(1, 0.3 + 0.4 * k + 0.4 * prox);
      geo.instanceCount = base > COUNTS[0] ? Math.round(base + (max - base) * low) : base;
      mesh.visible = on > 0.01;
      if (!mesh.visible) return;
      uniforms.uCam.value.copy(cp);
      if (cam.isCamera && cam.projectionMatrix) {
        cam.updateMatrixWorld();
        pv.set(f.pos.x, f.pos.y, f.pos.z, 1).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix);
        const w = Math.max(0.3, pv.w);
        const aspect = cam.aspect || 16 / 9;
        if (pv.w > 0.3) sh.uPilot.value.set(pv.x / w, pv.y / w, Math.min(1.0, 1.0 * cam.projectionMatrix.elements[5] / w), aspect);
        else sh.uPilot.value.set(0, -2, 0, aspect);
      }
      if (ctx.terrain && typeof ctx.terrain.getHeight === 'function' && rv > 5 && prox > 0.02) {
        right.set(-sh.uRelVel.value.z, 0, sh.uRelVel.value.x);
        const rl = right.length();
        if (rl > 1e-3) {
          right.divideScalar(rl);
          const T = ctx.terrain, px = f.pos.x, pz = f.pos.z, py = f.pos.y;
          const hr = T.getHeight(px + right.x * 18, pz + right.z * 18) - py;
          const hl = T.getHeight(px - right.x * 18, pz - right.z * 18) - py;
          const hd = T.getHeight(px, pz) - py;
          tmp.set(0, 0, 0).addScaledVector(right, Math.tanh((hr - hl) / 25));
          tmp.y -= Math.max(0, Math.min(1, (hd + 40) / 40));
          if (tmp.lengthSq() > 1e-4) { tmp.normalize(); wall.lerp(tmp, Math.min(1, rdt * 3)).normalize(); }
          wallK += (Math.min(1, Math.abs(hr - hl) / 30 + Math.max(0, (hd + 30) / 30)) - wallK) * Math.min(1, rdt * 3);
        }
      } else wallK += (0 - wallK) * Math.min(1, rdt * 3);
      uniforms.uWall.value.set(wall.x, wall.y, wall.z, 0.9 * prox * wallK);
    },
    hide() { fade = 0; k = 0; uniforms.uOpacity.value = 0; sh.uSpeedK.value = 0; mesh.visible = false; },
    setQuality(level) { base = COUNTS[Math.max(0, Math.min(2, level | 0))]; geo.instanceCount = base; },
    dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); }
  };
  mesh.userData.owner = api;
  mesh.userData.perf = 'trails';
  return api;
}
