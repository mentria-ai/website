import * as THREE from 'three';

const TIERS = [
  { points: 44, smoke: 220, spacing: 1.5, dust: 0, maxPx: 2.6 },
  { points: 76, smoke: 400, spacing: 0.95, dust: 12, maxPx: 3.2 },
  { points: 112, smoke: 640, spacing: 0.62, dust: 16, maxPx: 3.8 }
];
const MAXP = 112;
const MAXS = 640;
const SLIFE = 3.4;
const DLIFE = 2.6;
const W0 = 0.022;
const GROW = 0.1;
const SINK = 0.7;
const SUN = new THREE.Vector3(0.52, 0.7, 0.49).normalize();
const NO_DUST = new Set(['tree', 'cable', 'wire', 'cabin', 'train', 'chair']);

const RIB_VERT = `
attribute vec3 aNext;
attribute vec4 aInfo;
attribute float aSide;
uniform float uTime;
uniform float uLife;
uniform float uSink;
uniform float uW0;
uniform float uGrow;
uniform float uMaxPx;
uniform vec3 uWind;
uniform vec2 uRes;
uniform vec3 uSunW;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
varying float vA;
varying float vS;
varying vec3 vCol;
void main() {
  float age = max(uTime - aInfo.x, 0.0);
  float lifeN = min(age / uLife, 1.0);
  vec3 drift = uWind * age + vec3(0.0, -uSink * age, 0.0);
  vec3 p = position + drift;
  vec3 q = aNext + drift;
  vec4 cp = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vec4 cq = projectionMatrix * viewMatrix * vec4(q, 1.0);
  vS = aSide;
  vCol = vec3(0.0);
  const float WN = 0.2;
  if (cp.w < WN) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
  if (cq.w < WN) cq = mix(cp, cq, (cp.w - WN) / max(cp.w - cq.w, 1e-4));
  vec2 d = (cp.xy / cp.w - cq.xy / cq.w) * uRes * 0.5;
  float dl = length(d);
  vec2 n = dl > 1e-3 ? vec2(-d.y, d.x) / dl : vec2(0.0, 1.0);
  float wm = uW0 + uGrow * age;
  float wpx = wm * uRes.y * 0.5 * projectionMatrix[1][1] / cp.w;
  float k = uRes.y / 1080.0;
  float minPx = 0.85 * k;
  float hw = clamp(wpx, minPx, uMaxPx * k);
  float cover = min(1.0, wpx / minPx);
  cp.xy += n * aSide * hw / (uRes * 0.5) * cp.w;
  gl_Position = cp;
  vec3 toP = p - cameraPosition;
  float dist = length(toP);
  float nearF = smoothstep(1.8, 4.2, dist) * (1.0 - smoothstep(380.0, 900.0, dist));
  float form = smoothstep(0.0, 0.015, age);
  float fadeL = pow(1.0 - lifeN, 1.6);
  float spread = sqrt(uW0 / wm);
  float al = aInfo.w;
  float sd = aInfo.z * 6.2832;
  float tw = 0.8 + 0.2 * sin(al * 1.9 + sd) * sin(al * 0.61 + 2.0 * sd);
  float brk = mix(1.0, smoothstep(0.1, 0.8, 0.5 + 0.5 * sin(al * 0.37 + sd * 3.0) * cos(al * 0.23 + sd)), smoothstep(0.2, 0.85, lifeN));
  vA = aInfo.y * form * fadeL * spread * tw * brk * cover * nearF * step(lifeN, 0.999);
  vec3 vd = toP / max(dist, 1e-3);
  float ph = pow(max(dot(vd, uSunW), 0.0), 8.0);
  vCol = uSkyCol * 0.6 + uSunCol * (0.6 + 1.5 * ph);
}`;
const RIB_FRAG = `
uniform float uOpacity;
varying float vA;
varying float vS;
varying vec3 vCol;
void main() {
  float a = vA * exp(-2.4 * vS * vS) * uOpacity;
  if (!(a >= 0.003)) discard;
  gl_FragColor = vec4(vCol, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SMOKE_VERT = `
attribute vec3 aPos;
attribute vec3 aVel;
attribute vec4 aInfo;
attribute vec4 aShape;
attribute vec4 aPlane;
uniform float uTime;
uniform vec3 uWind;
uniform vec3 uFocusPos;
uniform vec3 uSunW;
varying vec2 vUv;
varying float vA;
varying float vSeed;
varying float vKind;
varying float vPlane;
varying float vRock;
varying float vAgeN;
varying float vPh;
void main() {
  float age = uTime - aInfo.x;
  float life = aInfo.z;
  vPlane = 1e3;
  vRock = 0.0;
  vKind = aInfo.w;
  vSeed = aInfo.y;
  vPh = 0.0;
  vAgeN = 0.0;
  vUv = vec2(0.5);
  vA = 0.0;
  if (age < 0.0 || age > life || life <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float ageN = age / life;
  vAgeN = ageN;
  bool dust = aInfo.w > 0.5;
  float s1 = aInfo.y * 6.2832;
  vec3 turb = vec3(sin(s1 * 3.1 + age * 0.9), 0.5 * sin(s1 * 5.3 + age * 0.7 + 1.7), cos(s1 * 2.3 + age * 0.8)) * (0.16 * age + 0.05 * age * age);
  vec3 c;
  float size;
  float stretch = 0.0;
  vec3 along = vec3(0.0, 1.0, 0.0);
  if (dust) {
    float k = 3.2;
    c = aPos + aVel * (1.0 - exp(-k * age)) / k + uWind * 0.6 * age + vec3(0.0, -0.22 * age * age, 0.0) + turb * 0.6;
    size = aShape.x * (0.4 + 1.1 * sqrt(age) + 0.2 * age);
  } else {
    float k = 3.0;
    c = aPos + aVel * (1.0 - exp(-k * age)) / k + uWind * age + vec3(0.0, 0.05 * age - 0.45 * (1.0 - exp(-2.0 * age)), 0.0) + turb * 1.6;
    size = aShape.x + aShape.y * sqrt(age) + 0.09 * age;
    stretch = aShape.z * (1.0 - smoothstep(0.12, 0.8, age));
    along = aPlane.xyz;
  }
  vec3 toCam = cameraPosition - c;
  float dist = length(toCam);
  float nearF = (dust ? smoothstep(1.5, 5.0, dist) : smoothstep(1.2, 4.2, dist)) * (1.0 - smoothstep(600.0, 1400.0, dist));
  if (nearF <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 view = toCam / dist;
  vec3 fc = uFocusPos - cameraPosition;
  float fd = max(length(fc), 1e-3);
  vec3 fdir = fc / fd;
  vec3 pc = c - cameraPosition;
  float alo = dot(pc, fdir);
  float perp = length(pc - fdir * alo);
  float inFront = (1.0 - smoothstep(fd - 1.4, fd + 0.3, alo)) * step(0.0, alo);
  float los = dust ? 1.0 : mix(1.0, 0.5 + 0.5 * smoothstep(0.15 + 0.3 * size, 0.5 + 0.6 * size, perp), inFront);
  size = min(size, dist * 0.16);
  vec3 axisA = along - view * dot(along, view);
  float la = length(axisA);
  axisA = la > 1e-3 ? axisA / la : normalize(cross(view, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
  vec3 axisB = normalize(cross(view, axisA));
  stretch = min(stretch * la, dist * 0.12);
  vec2 q = position.xy;
  vec3 wp = c + axisB * q.x * size + axisA * q.y * (size + stretch);
  float ang = s1 + age * (0.18 + 0.22 * aInfo.y) * (aInfo.y > 0.5 ? 1.0 : -1.0);
  float ca = cos(ang), sa = sin(ang);
  vUv = vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y) * 0.5 + 0.5;
  float fade = dust
    ? pow(1.0 - ageN, 1.4) * smoothstep(0.0, 0.05, age)
    : aShape.w * pow(1.0 - ageN, 1.3) * smoothstep(0.0, 0.02, age) / (1.0 + 0.9 * age);
  vA = fade * nearF * los;
  vPh = pow(max(dot(-view, uSunW), 0.0), 5.0);
  if (dust && dot(aPlane.xyz, aPlane.xyz) > 0.25) {
    vPlane = (dot(aPlane.xyz, wp) - aPlane.w) / max(0.3, size * 0.7);
    vRock = 1.0 - smoothstep(0.5, 0.8, aPlane.y);
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const SMOKE_FRAG = `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform vec3 uDust;
uniform vec3 uDustRock;
uniform vec3 uSunV;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform float uOpacity;
uniform float uDustOpacity;
varying vec2 vUv;
varying float vA;
varying float vSeed;
varying float vKind;
varying float vPlane;
varying float vRock;
varying float vAgeN;
varying float vPh;
void main() {
  vec4 t = texture2D(uMap, vUv);
  bool dust = vKind > 0.5;
  float a = t.a * vA * (dust ? uDustOpacity * (0.4 + 0.6 * clamp(vKind - 1.0, 0.0, 1.0)) * smoothstep(0.0, 1.0, vPlane) : uOpacity);
  if (!(a >= 0.004)) discard;
  vec2 p = vUv * 2.0 - 1.0;
  vec3 n = normalize(vec3(p * 0.9, 0.6));
  float wrap = clamp(0.5 + 0.5 * dot(n, uSunV), 0.0, 1.0);
  float dens = clamp(t.a * 1.4, 0.0, 1.0);
  vec3 base = dust ? mix(uDust, uDustRock, vRock) : uColor;
  vec3 col;
  if (dust) {
    float shade = 0.15 + 1.05 * wrap * (1.0 - 0.35 * dens) + 0.14 * (t.r - 0.8) + 0.05 * (vSeed - 0.5);
    col = base * (uSkyCol * 0.42 + uSunCol * shade * 0.8);
  } else {
    float light = 0.5 + 0.5 * wrap - 0.18 * dens * (1.0 - vAgeN) + 0.12 * (t.r - 0.8) + 0.04 * (vSeed - 0.5);
    vec3 amb = uSkyCol * 0.72;
    col = base * (amb + uSunCol * light * 0.9);
    col += sqrt(max(base, vec3(0.0))) * uSunCol * vPh * 0.7 * (1.0 - 0.5 * dens);
    vec3 pale = mix(base, vec3(1.0, 0.86, 0.76), 0.6) * (amb + uSunCol * 0.85);
    col = mix(col, pale, 0.2 + 0.35 * vAgeN);
  }
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function puffTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2, r = Math.pow(rnd(), 0.7) * S * 0.26;
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r, rad = S * (0.08 + rnd() * 0.15);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const v = 190 + Math.floor(rnd() * 65);
    gr.addColorStop(0, `rgba(${v},${v},${v},0.32)`);
    gr.addColorStop(0.6, `rgba(${v},${v},${v},0.12)`);
    gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
  }
  const img = g.getImageData(0, 0, S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x - S / 2) / (S / 2), dy = (y - S / 2) / (S / 2);
    const m = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
    const o = (y * S + x) * 4;
    img.data[o + 3] = Math.min(255, img.data[o + 3] * 1.45 * Math.pow(m, 0.8));
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const uval = (u, d) => (u && typeof u.value === 'number' ? u.value : d);

let warmRT = null;
export function warmOverlay(renderer, camera, list) {
  if (!renderer || !camera || typeof renderer.compile !== 'function') return false;
  if (!warmRT) warmRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
  const prev = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(warmRT);
    for (const o of list) {
      if (!o) continue;
      if (typeof renderer.compileAsync === 'function') renderer.compileAsync(o, camera).catch(() => {});
      else renderer.compile(o, camera);
    }
  } catch (_) {
    return false;
  } finally {
    renderer.setRenderTarget(prev);
  }
  return true;
}

const VAPOUR_K = 2.4;
export function vapourAmount(load, airspeed, wing, humid) {
  const v = Math.max(12, airspeed);
  const span = 1.0 + 0.8 * clamp01(wing);
  const dT = 0.34 * load * load * (45 / v) * (45 / v) * (1.6 / span) * (1.6 / span);
  const D = 2.0 * Math.pow(1 - clamp01(humid), 1.3) + 0.2;
  return smooth(0.55 * D * VAPOUR_K, 1.25 * D * VAPOUR_K, dT);
}

export function airHumidity(env) {
  const s = env && env.season;
  if (!s) return 0.2;
  return clamp01(0.15 + 0.6 * uval(s.frost, 0) + 0.35 * uval(s.wetness, 0.1));
}

export function createTrails(scene, source) {
  const group = new THREE.Group();
  group.name = 'trails';
  scene.add(group);
  let tier = TIERS[1];
  let src = source || null;
  let smokeMode = null;
  let dustOn = true;
  let clock = 0;
  let lastLive = -100;

  const rib = [0, 1].map((r) => ({ x: new Float32Array(MAXP), y: new Float32Array(MAXP), z: new Float32Array(MAXP), b: new Float32Array(MAXP), inten: new Float32Array(MAXP), al: new Float32Array(MAXP), count: 0, seed: 0.23 + 0.41 * r }));
  const vcount = MAXP * 2 * 2;
  const rpos = new Float32Array(vcount * 3), rnext = new Float32Array(vcount * 3), rinfo = new Float32Array(vcount * 4), rside = new Float32Array(vcount);
  for (let i = 0; i < vcount; i++) rside[i] = i % 2 === 0 ? -1 : 1;
  const ridx = [];
  for (let r = 0; r < 2; r++) for (let i = 0; i < MAXP - 1; i++) { const a = (r * MAXP + i) * 2; ridx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  const rgeo = new THREE.BufferGeometry();
  const aRPos = new THREE.BufferAttribute(rpos, 3).setUsage(THREE.DynamicDrawUsage);
  const aRNext = new THREE.BufferAttribute(rnext, 3).setUsage(THREE.DynamicDrawUsage);
  const aRInfo = new THREE.BufferAttribute(rinfo, 4).setUsage(THREE.DynamicDrawUsage);
  rgeo.setAttribute('position', aRPos);
  rgeo.setAttribute('aNext', aRNext);
  rgeo.setAttribute('aInfo', aRInfo);
  rgeo.setAttribute('aSide', new THREE.BufferAttribute(rside, 1));
  rgeo.setIndex(ridx);
  const runi = {
    uTime: { value: 0 }, uLife: { value: 1 }, uSink: { value: SINK }, uW0: { value: W0 }, uGrow: { value: GROW }, uMaxPx: { value: tier.maxPx },
    uWind: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2(1920, 1080) }, uSunW: { value: SUN.clone() },
    uSunCol: { value: new THREE.Color(1.0, 0.95, 0.86) }, uSkyCol: { value: new THREE.Color(0.62, 0.7, 0.82) }, uOpacity: { value: 0.8 }
  };
  const rmat = new THREE.ShaderMaterial({ uniforms: runi, vertexShader: RIB_VERT, fragmentShader: RIB_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  rmat.name = 'trails-vapour';
  const ribbons = new THREE.Mesh(rgeo, rmat);
  ribbons.frustumCulled = false;
  ribbons.renderOrder = 4;
  ribbons.name = 'wingtipVapour';
  ribbons.visible = false;
  const rres = new THREE.Vector2();
  ribbons.onBeforeRender = (renderer) => { renderer.getDrawingBufferSize(rres); runi.uRes.value.copy(rres); };
  group.add(ribbons);

  const sgeo = new THREE.InstancedBufferGeometry();
  sgeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  sgeo.setIndex([0, 1, 2, 0, 2, 3]);
  const cpos = new Float32Array(MAXS * 3), cvel = new Float32Array(MAXS * 3), cinfo = new Float32Array(MAXS * 4), cshape = new Float32Array(MAXS * 4), cplane = new Float32Array(MAXS * 4);
  const gpos = new Float32Array(MAXS * 3), gvel = new Float32Array(MAXS * 3), ginfo = new Float32Array(MAXS * 4), gshape = new Float32Array(MAXS * 4), gplane = new Float32Array(MAXS * 4);
  let scount = 0;
  const aPos = new THREE.InstancedBufferAttribute(gpos, 3).setUsage(THREE.DynamicDrawUsage);
  const aVel = new THREE.InstancedBufferAttribute(gvel, 3).setUsage(THREE.DynamicDrawUsage);
  const aInfo = new THREE.InstancedBufferAttribute(ginfo, 4).setUsage(THREE.DynamicDrawUsage);
  const aShape = new THREE.InstancedBufferAttribute(gshape, 4).setUsage(THREE.DynamicDrawUsage);
  const aPlane = new THREE.InstancedBufferAttribute(gplane, 4).setUsage(THREE.DynamicDrawUsage);
  sgeo.setAttribute('aPos', aPos);
  sgeo.setAttribute('aVel', aVel);
  sgeo.setAttribute('aInfo', aInfo);
  sgeo.setAttribute('aShape', aShape);
  sgeo.setAttribute('aPlane', aPlane);
  sgeo.instanceCount = 0;
  const suni = {
    uTime: { value: 0 }, uFocusPos: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3(0.6, 0, 0.3) },
    uMap: { value: puffTexture() }, uColor: { value: new THREE.Color(0xff6a1f) }, uDust: { value: new THREE.Color(0xb3a48c) }, uDustRock: { value: new THREE.Color(0xb4b1aa) },
    uSunV: { value: new THREE.Vector3() }, uSunW: { value: SUN.clone() }, uSunCol: runi.uSunCol, uSkyCol: runi.uSkyCol,
    uOpacity: { value: 0.36 }, uDustOpacity: { value: 0.24 }
  };
  const smat = new THREE.ShaderMaterial({ uniforms: suni, vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  smat.name = 'trails-smoke';
  const smoke = new THREE.Mesh(sgeo, smat);
  smoke.frustumCulled = false;
  smoke.renderOrder = 5;
  smoke.name = 'footSmoke';
  smoke.visible = false;
  group.add(smoke);
  let dirty = false, reversed = false;

  const tips = [new THREE.Vector3(), new THREE.Vector3()];
  const feet = [new THREE.Vector3(), new THREE.Vector3()];
  const lastFoot = [new THREE.Vector3(), new THREE.Vector3()];
  const footAcc = [0, 0];
  let haveFoot = false, smokeT = 0;
  const lastTip = new THREE.Vector3();
  const prevVel = new THREE.Vector3();
  const lastFlyVel = new THREE.Vector3();
  const acc = new THREE.Vector3();
  const tmp = new THREE.Vector3(), tv = new THREE.Vector3(), side = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3(), dir = new THREE.Vector3();
  const bn = new THREE.Vector3(), bt = new THREE.Vector3(), bb = new THREE.Vector3(), bp = new THREE.Vector3();
  let warmed = false;
  let haveTip = false, haveVel = false, load = 1, vint = 0, zone = 0, prevMode = null, prevSubject = null, crashObj = null, lastBounces = 0, humid = 0.2, life = 1;
  const seen = new WeakSet(), ep = new THREE.Vector3(), en = new THREE.Vector3();
  const mWorld = new THREE.Matrix4();

  function resetRibbons() {
    for (const r of rib) { r.count = 0; r.seed = Math.random(); }
    haveTip = false;
    rinfo.fill(0);
    aRInfo.needsUpdate = true;
    ribbons.visible = false;
  }

  function anchors(flyer) {
    const an = src && src.userData ? src.userData.anchors : null;
    if (an && an.valid) {
      src.updateWorldMatrix(true, false);
      mWorld.copy(src.matrixWorld);
      tips[0].copy(an.tipL).applyMatrix4(mWorld);
      tips[1].copy(an.tipR).applyMatrix4(mWorld);
      feet[0].copy(an.footL).applyMatrix4(mWorld);
      feet[1].copy(an.footR).applyMatrix4(mWorld);
      return;
    }
    const v = flyer.vel.length();
    if (v > 1) fwd.copy(flyer.vel).divideScalar(v); else fwd.set(-Math.sin(flyer.heading || 0), 0, -Math.cos(flyer.heading || 0));
    right.set(-fwd.z, 0, fwd.x).normalize();
    tips[0].copy(flyer.pos).addScaledVector(right, -0.85).addScaledVector(fwd, -0.15);
    tips[1].copy(flyer.pos).addScaledVector(right, 0.85).addScaledVector(fwd, -0.15);
    feet[0].copy(flyer.pos).addScaledVector(fwd, -1.0).addScaledVector(right, -0.12);
    feet[1].copy(flyer.pos).addScaledVector(fwd, -1.0).addScaledVector(right, 0.12);
  }

  function pushPoint(R, p, inten) {
    const n = Math.min(tier.points - 1, R.count);
    if (n > 0) { R.x.copyWithin(1, 0, n); R.y.copyWithin(1, 0, n); R.z.copyWithin(1, 0, n); R.b.copyWithin(1, 0, n); R.inten.copyWithin(1, 0, n); R.al.copyWithin(1, 0, n); }
    R.count = Math.min(tier.points, R.count + 1);
    R.x[0] = p.x; R.y[0] = p.y; R.z[0] = p.z; R.b[0] = clock; R.inten[0] = inten; R.al[0] = R.count > 1 ? R.al[1] : 0;
  }

  function stepRibbons(emitting, inten) {
    const interval = Math.max(1 / 90, life / Math.max(8, tier.points - 2));
    let any = false;
    for (let r = 0; r < 2; r++) {
      const R = rib[r];
      while (R.count > 0 && clock - R.b[R.count - 1] > life) R.count--;
      if (emitting) {
        const p = tips[r];
        if (R.count < 2) { R.count = 0; pushPoint(R, p, inten); pushPoint(R, p, inten); R.b[1] = clock - interval * 0.5; }
        else {
          const dx = p.x - R.x[1], dy = p.y - R.y[1], dz = p.z - R.z[1];
          if (clock - R.b[1] >= interval || dx * dx + dy * dy + dz * dz > 1.6 * 1.6) pushPoint(R, p, inten);
          R.x[0] = p.x; R.y[0] = p.y; R.z[0] = p.z; R.b[0] = clock; R.inten[0] = inten;
        }
        R.al[0] = R.al[1] + Math.hypot(R.x[0] - R.x[1], R.y[0] - R.y[1], R.z[0] - R.z[1]);
      } else if (R.count > 0 && clock - R.b[0] > 0) R.inten[0] = Math.min(R.inten[0], R.count > 1 ? R.inten[1] : 0);
      const base = r * MAXP * 2;
      const last = R.count - 1;
      for (let i = 0; i < MAXP; i++) {
        const j = i <= last ? i : last;
        const v0 = base + i * 2;
        const o3 = v0 * 3, o4 = v0 * 4;
        if (j < 0) { rinfo[o4 + 1] = 0; rinfo[o4 + 5] = 0; continue; }
        const px = R.x[j], py = R.y[j], pz = R.z[j];
        let nx, ny, nz;
        if (j + 1 <= last) { nx = R.x[j + 1]; ny = R.y[j + 1]; nz = R.z[j + 1]; }
        else if (j > 0) { nx = 2 * px - R.x[j - 1]; ny = 2 * py - R.y[j - 1]; nz = 2 * pz - R.z[j - 1]; }
        else { nx = px; ny = py + 0.01; nz = pz; }
        rpos[o3] = px; rpos[o3 + 1] = py; rpos[o3 + 2] = pz; rpos[o3 + 3] = px; rpos[o3 + 4] = py; rpos[o3 + 5] = pz;
        rnext[o3] = nx; rnext[o3 + 1] = ny; rnext[o3 + 2] = nz; rnext[o3 + 3] = nx; rnext[o3 + 4] = ny; rnext[o3 + 5] = nz;
        const it = i <= last ? R.inten[j] : 0;
        rinfo[o4] = R.b[j]; rinfo[o4 + 1] = it; rinfo[o4 + 2] = R.seed; rinfo[o4 + 3] = R.al[j];
        rinfo[o4 + 4] = R.b[j]; rinfo[o4 + 5] = it; rinfo[o4 + 6] = R.seed; rinfo[o4 + 7] = R.al[j];
        if (it > 0.004) any = true;
      }
    }
    aRPos.needsUpdate = true;
    aRNext.needsUpdate = true;
    aRInfo.needsUpdate = true;
    ribbons.visible = any;
    if (!any && inten <= 0) for (const R of rib) R.count = 0;
  }

  function insert(n) {
    if (n <= 0) return 0;
    n = Math.min(n, MAXS);
    const keep = Math.min(scount, MAXS - n);
    if (keep > 0) {
      cpos.copyWithin(n * 3, 0, keep * 3); cvel.copyWithin(n * 3, 0, keep * 3);
      cinfo.copyWithin(n * 4, 0, keep * 4); cshape.copyWithin(n * 4, 0, keep * 4); cplane.copyWithin(n * 4, 0, keep * 4);
    }
    scount = Math.min(tier.smoke, keep + n);
    dirty = true;
    return n;
  }

  function emitSmoke(dt, flyer) {
    const v = flyer.vel.length();
    const sp = tier.spacing;
    const ramp = smooth(0.0, 0.6, smokeT);
    if (v > 0.5) dir.copy(flyer.vel).divideScalar(v); else dir.set(0, -1, 0);
    let total = 0;
    const segs = [0, 0];
    for (let f = 0; f < 2; f++) {
      if (!haveFoot) { lastFoot[f].copy(feet[f]); footAcc[f] = sp; continue; }
      const seg = feet[f].distanceTo(lastFoot[f]);
      if (seg > 40) { lastFoot[f].copy(feet[f]); footAcc[f] = 0; continue; }
      footAcc[f] += seg;
      segs[f] = Math.min(28, Math.floor(footAcc[f] / sp));
      total += segs[f];
    }
    if (!haveFoot) { haveFoot = true; return; }
    if (total > 0) {
      insert(total);
      let k = 0;
      for (let f = 0; f < 2; f++) {
        const n = segs[f];
        const seg = Math.max(1e-4, feet[f].distanceTo(lastFoot[f]));
        const spe = n > 0 && footAcc[f] / sp > 28 ? footAcc[f] / n : sp;
        for (let m = 0; m < n; m++) {
          const rem = footAcc[f] - (m + 1) * spe;
          const u = clamp01(1 - rem / seg);
          const i = total - 1 - k;
          k++;
          tmp.copy(lastFoot[f]).lerp(feet[f], u);
          cpos[i * 3] = tmp.x + (Math.random() - 0.5) * 0.04; cpos[i * 3 + 1] = tmp.y + (Math.random() - 0.5) * 0.04; cpos[i * 3 + 2] = tmp.z + (Math.random() - 0.5) * 0.04;
          cvel[i * 3] = flyer.vel.x * 0.04 + (Math.random() - 0.5) * 0.6; cvel[i * 3 + 1] = flyer.vel.y * 0.04 + (Math.random() - 0.5) * 0.6; cvel[i * 3 + 2] = flyer.vel.z * 0.04 + (Math.random() - 0.5) * 0.6;
          const sd = Math.random();
          cinfo[i * 4] = clock - dt * (1 - u); cinfo[i * 4 + 1] = sd; cinfo[i * 4 + 2] = SLIFE * (0.8 + 0.4 * Math.random()); cinfo[i * 4 + 3] = 0;
          cshape[i * 4] = 0.12 + 0.06 * Math.random(); cshape[i * 4 + 1] = (0.5 + 0.3 * Math.random()) * Math.pow(sp / 0.95, 0.35); cshape[i * 4 + 2] = sp * 0.6; cshape[i * 4 + 3] = ramp * (0.55 + 0.45 * Math.random());
          cplane[i * 4] = dir.x; cplane[i * 4 + 1] = dir.y; cplane[i * 4 + 2] = dir.z; cplane[i * 4 + 3] = 0;
        }
        footAcc[f] = Math.max(0, footAcc[f] - n * spe);
        if (footAcc[f] > sp * 2) footAcc[f] = sp;
      }
    }
    for (let f = 0; f < 2; f++) lastFoot[f].copy(feet[f]);
    lastLive = Math.max(lastLive, clock + SLIFE * 1.2);
  }

  function burst(point, normal, bdir, strength) {
    if (!dustOn) return;
    const st = clamp01(strength);
    const count = Math.round(tier.dust * (0.45 + 0.55 * st));
    if (count <= 0) return;
    bn.copy(normal).normalize();
    if (!(bn.lengthSq() > 0.5)) bn.set(0, 1, 0);
    bt.copy(bdir).addScaledVector(bn, -bdir.dot(bn));
    if (bt.lengthSq() < 1e-4) bt.set(1, 0, 0).addScaledVector(bn, -bn.x);
    bt.normalize();
    bb.crossVectors(bn, bt);
    const sp = 2.0 + 4.0 * Math.min(1, strength);
    const pd = bn.x * point.x + bn.y * point.y + bn.z * point.z;
    const n = insert(count);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
      const fwdBias = 0.3 + 0.7 * Math.random();
      bp.copy(point).addScaledVector(bt, Math.cos(a) * r * 0.9).addScaledVector(bb, Math.sin(a) * r * 0.9).addScaledVector(bn, 0.2 + 0.3 * Math.random());
      cpos[i * 3] = bp.x; cpos[i * 3 + 1] = bp.y; cpos[i * 3 + 2] = bp.z;
      tmp.copy(bt).multiplyScalar(Math.cos(a) * sp * r * 0.7 + sp * 0.4 * fwdBias).addScaledVector(bb, Math.sin(a) * sp * r * 0.7).addScaledVector(bn, sp * (0.35 + 0.45 * Math.random()));
      cvel[i * 3] = tmp.x; cvel[i * 3 + 1] = tmp.y; cvel[i * 3 + 2] = tmp.z;
      const sd = Math.random();
      cinfo[i * 4] = clock - Math.random() * 0.08; cinfo[i * 4 + 1] = sd; cinfo[i * 4 + 2] = DLIFE * (0.7 + 0.6 * sd); cinfo[i * 4 + 3] = 1 + st;
      cshape[i * 4] = 0.3 + 0.45 * st * (0.6 + 0.4 * Math.random()); cshape[i * 4 + 1] = 0; cshape[i * 4 + 2] = 0; cshape[i * 4 + 3] = 1;
      cplane[i * 4] = bn.x; cplane[i * 4 + 1] = bn.y; cplane[i * 4 + 2] = bn.z; cplane[i * 4 + 3] = pd;
    }
    lastLive = Math.max(lastLive, clock + DLIFE * 1.3);
  }

  function impact(flyer, kind) {
    const c = flyer.crash || (flyer.result && flyer.result.point ? flyer.result : null);
    const point = c && c.point ? c.point : flyer.pos;
    const normal = c && c.normal ? c.normal : tmp.set(0, 1, 0);
    const n = bp.copy(normal);
    const sp = lastFlyVel.length();
    const d = tv.copy(lastFlyVel);
    if (sp < 0.5) d.set(-Math.sin(flyer.heading || 0), 0, -Math.cos(flyer.heading || 0));
    else d.divideScalar(sp);
    const ground = feet[0].clone().add(feet[1]).multiplyScalar(0.5);
    const at = kind === 'land' ? ground : point;
    const q = flyer.result && flyer.result.quality;
    const strength = kind === 'land' ? (q && q !== 'hard' ? 0 : Math.max(0, Math.min(0.3, (sp - 6) / 14))) : Math.min(1, sp / 30);
    if (kind === 'land' && strength < 0.08) return;
    burst(at, n.clone(), d, strength);
  }

  function upload(cam, flyer) {
    while (scount > 0 && clock - cinfo[(scount - 1) * 4] > cinfo[(scount - 1) * 4 + 2]) scount--;
    const rev = scount > 1 && flyer && flyer.vel && ((cam.position.x - flyer.pos.x) * flyer.vel.x + (cam.position.y - flyer.pos.y) * flyer.vel.y + (cam.position.z - flyer.pos.z) * flyer.vel.z) > 0;
    if (!dirty && rev === reversed) return;
    reversed = rev;
    if (!rev) {
      gpos.set(cpos.subarray(0, scount * 3)); gvel.set(cvel.subarray(0, scount * 3));
      ginfo.set(cinfo.subarray(0, scount * 4)); gshape.set(cshape.subarray(0, scount * 4)); gplane.set(cplane.subarray(0, scount * 4));
    } else {
      for (let i = 0; i < scount; i++) {
        const j = scount - 1 - i;
        gpos[i * 3] = cpos[j * 3]; gpos[i * 3 + 1] = cpos[j * 3 + 1]; gpos[i * 3 + 2] = cpos[j * 3 + 2];
        gvel[i * 3] = cvel[j * 3]; gvel[i * 3 + 1] = cvel[j * 3 + 1]; gvel[i * 3 + 2] = cvel[j * 3 + 2];
        for (let c = 0; c < 4; c++) { ginfo[i * 4 + c] = cinfo[j * 4 + c]; gshape[i * 4 + c] = cshape[j * 4 + c]; gplane[i * 4 + c] = cplane[j * 4 + c]; }
      }
    }
    aPos.clearUpdateRanges(); aVel.clearUpdateRanges(); aInfo.clearUpdateRanges(); aShape.clearUpdateRanges(); aPlane.clearUpdateRanges();
    aPos.addUpdateRange(0, scount * 3); aVel.addUpdateRange(0, scount * 3); aInfo.addUpdateRange(0, scount * 4); aShape.addUpdateRange(0, scount * 4); aPlane.addUpdateRange(0, scount * 4);
    aPos.needsUpdate = true; aVel.needsUpdate = true; aInfo.needsUpdate = true; aShape.needsUpdate = true; aPlane.needsUpdate = true;
    sgeo.instanceCount = scount;
    dirty = false;
  }

  function measureLoad(flyer, dt) {
    if (typeof flyer.gload === 'number' && isFinite(flyer.gload) && !flyer.replay) { load += (Math.min(5, flyer.gload) - load) * Math.min(1, dt * 8); return; }
    if (!haveVel) { haveVel = true; prevVel.copy(flyer.vel); return; }
    acc.copy(flyer.vel).sub(prevVel).divideScalar(Math.max(dt, 1e-3));
    acc.y += 9.81;
    const n = acc.length() / 9.81;
    if (isFinite(n) && n < 8) load += (Math.min(5, n) - load) * Math.min(1, dt * 5);
  }

  const api = {
    group,
    setSource(mesh) { src = mesh || null; },
    setSmoke(on, color) { smokeMode = on === null || on === undefined ? null : !!on; if (color !== undefined && color !== null) suni.uColor.value.set(color); },
    setDust(color) { if (color !== undefined && color !== null) suni.uDust.value.set(color); },
    setDustEnabled(on) { dustOn = !!on; },
    vapour() { return vint; },
    burst(point, normal, strength, bdir) {
      if (!point) return;
      burst(point, normal || tmp.set(0, 1, 0), bdir || side.set(1, 0, 0), strength == null ? 0.6 : strength);
    },
    setQuality(level) {
      tier = TIERS[Math.max(0, Math.min(2, level | 0))];
      scount = Math.min(scount, tier.smoke);
      dirty = true;
      runi.uMaxPx.value = tier.maxPx;
      for (const r of rib) r.count = Math.min(r.count, tier.points);
    },
    clear() {
      resetRibbons();
      scount = 0;
      sgeo.instanceCount = 0;
      dirty = true;
      prevMode = null;
      lastLive = -100;
      haveFoot = false;
      haveVel = false;
      smokeT = 0;
      vint = 0;
      smoke.visible = false;
    },
    hide() { group.visible = false; },
    dispose() { scene.remove(group); rgeo.dispose(); rmat.dispose(); sgeo.dispose(); smat.dispose(); if (suni.uMap.value) suni.uMap.value.dispose(); },
    update(dt, ctx) {
      ctx = ctx || {};
      const flyer = ctx.flyer;
      const cam = ctx.camera;
      if (ctx.flyerMesh && !src) src = ctx.flyerMesh;
      if (!warmed && ctx.renderer && cam) warmed = warmOverlay(ctx.renderer, cam, [group]);
      if (!flyer || !cam || !flyer.vel || !flyer.pos) { group.visible = false; return; }
      const menu = ctx.screen === 'title' || ctx.screen === 'controls';
      group.visible = !menu;
      dt = Math.max(0, Math.min(0.1, dt || 0));
      clock += dt;
      suni.uTime.value = clock;
      runi.uTime.value = clock;
      cam.updateMatrixWorld();
      const env = ctx.env;
      const sd = env && env.sunDir && env.sunDir.value ? env.sunDir.value : SUN;
      suni.uSunW.value.copy(sd);
      runi.uSunW.value.copy(sd);
      suni.uSunV.value.copy(sd).transformDirection(cam.matrixWorldInverse);
      if (env && env.sunColor && env.sunColor.value && env.sunColor.value.isColor) runi.uSunCol.value.copy(env.sunColor.value);
      if (env && env.fogColor && env.fogColor.value && env.fogColor.value.isColor) runi.uSkyCol.value.copy(env.fogColor.value).multiplyScalar(0.92);
      humid += (airHumidity(env) - humid) * Math.min(1, dt * 2);
      const cb = ctx.run && ctx.run.combo;
      const zt = cb && cb.active && cb.mult >= 3 && !flyer.replay ? 1 : 0;
      zone += (zt - zone) * Math.min(1, dt * 3);
      life = (0.7 + 0.9 * humid) * (1 + 0.2 * zone);
      runi.uLife.value = life;
      const wind = flyer.wind && typeof flyer.wind.x === 'number' ? flyer.wind : null;
      if (wind) { suni.uWind.value.copy(wind); runi.uWind.value.copy(wind).multiplyScalar(0.9); }
      suni.uFocusPos.value.copy(flyer.pos);
      if (dt <= 0) { smoke.visible = clock < lastLive && scount > 0; return; }
      anchors(flyer);
      const mid = tmp.copy(tips[0]).add(tips[1]).multiplyScalar(0.5);
      const jumped = haveTip && mid.distanceTo(lastTip) > Math.max(6, flyer.vel.length() * dt * 4 + 2);
      if (jumped) { resetRibbons(); haveFoot = false; haveVel = false; }
      lastTip.copy(mid);
      haveTip = true;
      if (prevSubject !== flyer) { prevSubject = flyer; prevMode = flyer.mode; haveVel = false; }
      const mode = flyer.mode;
      let handled = false;
      if (Array.isArray(flyer.events)) {
        for (const e of flyer.events) {
          if (!e || (e.type !== 'crash' && e.type !== 'bounce') || seen.has(e)) continue;
          seen.add(e);
          if (e.reason === 'out' || NO_DUST.has(e.surface)) { handled = true; continue; }
          const c = flyer.crash || null;
          const p = e.point || (isFinite(e.x) ? ep.set(e.x, e.y, e.z) : c && c.point ? c.point : flyer.pos);
          const n = e.normal || (isFinite(e.nx) ? en.set(e.nx, e.ny, e.nz) : c && c.normal ? c.normal : en.set(0, 1, 0));
          const sp = typeof e.speed === 'number' ? e.speed : lastFlyVel.length();
          const d = side.copy(lastFlyVel.lengthSq() > 0.25 ? lastFlyVel : flyer.vel);
          if (d.lengthSq() < 1e-4) d.set(-Math.sin(flyer.heading || 0), 0, -Math.cos(flyer.heading || 0));
          burst(p, n, d.normalize(), Math.min(1, sp / (e.type === 'bounce' ? 40 : 30)));
          handled = true;
          if (e.type === 'bounce' && c) lastBounces = c.bounces || lastBounces;
        }
      }
      const cr = mode === 'crashed' ? flyer.crash : null;
      if (cr !== crashObj) { crashObj = cr; lastBounces = cr && typeof cr.bounces === 'number' ? cr.bounces : 0; }
      else if (cr && typeof cr.bounces === 'number' && cr.bounces > lastBounces) {
        lastBounces = cr.bounces;
        if (!handled && !NO_DUST.has(cr.surface)) {
          const n = cr.normal || en.set(0, 1, 0);
          ep.copy(flyer.pos).addScaledVector(n, -0.16);
          const d = side.copy(flyer.vel.lengthSq() > 0.25 ? flyer.vel : lastFlyVel);
          if (d.lengthSq() < 1e-4) d.set(1, 0, 0);
          burst(ep, n, d.normalize(), Math.min(1, Math.max(flyer.vel.length(), 6) / 40));
          handled = true;
        }
      }
      if (!jumped && !handled && mode !== prevMode) {
        const tree = flyer.crash && NO_DUST.has(flyer.crash.surface);
        if (mode === 'crashed' && (prevMode === 'wingsuit' || prevMode === 'canopy') && !(flyer.result && flyer.result.out) && !tree) impact(flyer, 'crash');
        else if (mode === 'landed' && prevMode === 'canopy' && !(flyer.result && flyer.result.tree)) impact(flyer, 'land');
      }
      prevMode = mode;
      if (mode === 'wingsuit' || mode === 'canopy') lastFlyVel.copy(flyer.vel);
      const flying = mode === 'wingsuit';
      if (flying) measureLoad(flyer, dt); else { load = 1; haveVel = false; }
      prevVel.copy(flyer.vel);
      const air = typeof flyer.airspeed === 'number' && flyer.airspeed > 0 ? flyer.airspeed : wind ? tv.copy(flyer.vel).sub(wind).length() : flyer.vel.length();
      const wing = typeof flyer.wing === 'number' ? flyer.wing : 0.75;
      const target = flying ? vapourAmount(load, air, wing, humid) * smooth(0.6, 1.4, flyer.time || 3) : 0;
      vint += (target - vint) * Math.min(1, dt * (target > vint ? 8 : 4));
      if (vint < 0.003 && target === 0) vint = 0;
      const emitting = flying && (vint > 0.004 || rib[0].count > 0);
      if (emitting || rib[0].count > 0 || rib[1].count > 0) stepRibbons(flying, vint * (1 + 0.3 * zone));
      else ribbons.visible = false;
      const wantSmoke = smokeMode === null ? ctx.mode === 'free' : smokeMode;
      const smokeOn = wantSmoke && mode === 'wingsuit' && (flyer.time || 0) > 0.5 && !flyer.drop && flyer.vel.length() > 16;
      if (smokeOn) { smokeT += dt; emitSmoke(dt, flyer); } else { haveFoot = false; smokeT = 0; }
      upload(cam, flyer);
      smoke.visible = clock < lastLive && scount > 0;
    }
  };
  group.userData.owner = api;
  group.userData.perf = 'trails';
  return api;
}
