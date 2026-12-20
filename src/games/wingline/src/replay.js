import * as THREE from 'three';
import { losFraction, clearance, predictCanopy } from './camera.js';

const RATE = 60;
const STEP = 1 / RATE;
const STRIDE = 28;
const RING_S = 30;
const PRE_S = 2;
const TAIL_S = 3.2;
const MAX_RUN_S = 600;
const MODE_CODES = { ready: 0, wingsuit: 1, canopy: 2, landed: 3, crashed: 4 };
const MODE_NAMES = ['ready', 'wingsuit', 'canopy', 'landed', 'crashed'];
const HOLD_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space']);
const HOLD_PADS = new Set([0, 4, 5, 6, 7, 11]);
const MOVE_SET = new Set(['barrel-roll', 'front-flip', 'back-flip', 'flat-spin']);
const KIND_COOLDOWN = { proximity: 25, gate: 14, trick: 22 };
const LIVE_BUDGET = 11;
const UP = new THREE.Vector3(0, 1, 0);
const HL_MIN = 25, HL_MAX = 35, HL_SHORT = 32, HL_LEN = 30;
const RAMP_IN = 0.42, RAMP_OUT = 0.5;
const OVERVIEW_S = 4.2;
const DOF_PROBE = [12, 25, 50, 100, 200, 400];
const RIBBON_MODES = ['speed', 'proximity', 'off'];
const SKIP_HINT = 'T path  ·  any key to skip';
const RIBBON_LABEL = { speed: 'Path · speed', proximity: 'Path · proximity' };
const TRICK_LABEL = { 'barrel-roll': 'Barrel roll', 'back-fly': 'Back fly', 'tuck-dive': 'Tuck dive', 'flare-climb': 'Flare climb', float: 'Float', 'front-flip': 'Front flip', 'back-flip': 'Back flip', 'flat-spin': 'Flat spin', carve: 'Carve' };
const PASS_KEYS = new Set(['KeyT', 'KeyO', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock']);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hyp = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const ease5 = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (u * (u * 6 - 15) + 10));
const wrap = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };

const RIB_VERT = `
attribute vec3 tangent3;
attribute vec4 meta;
uniform float uNow;
uniform float uPx;
uniform float uWidth;
uniform float uMode;
uniform float uFull;
varying vec3 vCol;
varying float vSide;
varying float vA;
vec3 ramp(float u) {
  u = clamp(u, 0.0, 1.0);
  vec3 a = vec3(0.10, 0.30, 0.95), b = vec3(0.06, 0.70, 0.62), c = vec3(0.95, 0.78, 0.16), d = vec3(0.98, 0.22, 0.06);
  return u < 0.34 ? mix(a, b, u / 0.34) : u < 0.67 ? mix(b, c, (u - 0.34) / 0.33) : mix(c, d, (u - 0.67) / 0.33);
}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec3 toCam = cameraPosition - wp.xyz;
  float d = length(toCam);
  vec3 tg = normalize(tangent3);
  vec3 sd = cross(tg, toCam / max(d, 1e-3));
  float sl = length(sd);
  sd = sl > 1e-4 ? sd / sl : vec3(0.0, 1.0, 0.0);
  float w = clamp(uWidth, d * uPx * mix(2.4, 4.2, uFull), d * uPx * 6.0) * 0.5;
  wp.xyz += sd * meta.y * w;
  gl_Position = projectionMatrix * viewMatrix * wp;
  float u = uMode < 0.5 ? (meta.z * 3.6 - 110.0) / 170.0 : 1.0 - (min(meta.w, 200.0) - 3.0) / 57.0;
  vCol = ramp(u) * (1.0 + 0.35 * uFull);
  vSide = meta.y;
  float age = uNow - meta.x;
  float recent = max(uFull, 1.0 - smoothstep(4.0, 12.0, age));
  vA = step(0.0, age) * mix(0.3, 0.88, recent) * smoothstep(0.08, 0.5, age + uFull) * smoothstep(4.0, 26.0, d) * (1.0 - smoothstep(4000.0, 7000.0, d));
}`;

const RIB_FRAG = `
uniform float uOpacity;
varying vec3 vCol;
varying float vSide;
varying float vA;
void main() {
  float e = abs(vSide);
  float a = vA * uOpacity * (1.0 - smoothstep(0.3, 1.0, e));
  if (a < 0.003) discard;
  gl_FragColor = vec4(vCol * (1.0 + 0.6 * (1.0 - smoothstep(0.0, 0.45, e))), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function makeRibbon() {
  const mat = new THREE.ShaderMaterial({
    vertexShader: RIB_VERT, fragmentShader: RIB_FRAG, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    uniforms: { uNow: { value: 0 }, uPx: { value: 0.001 }, uWidth: { value: 0.42 }, uMode: { value: 0 }, uFull: { value: 0 }, uOpacity: { value: 1 } }
  });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.name = 'replay-path';
  mesh.renderOrder = 4;
  mesh.visible = false;
  mesh.frustumCulled = false;
  let src = null;
  return {
    mesh, mat,
    get track() { return src; },
    build(tr) {
      if (src === tr) return true;
      src = tr;
      const d = tr.data, n = tr.n, pick = [];
      for (let i = 0; i < n; i += 2) { if (d[i * STRIDE + 14] === 1) pick.push(i); }
      const old = mesh.geometry;
      if (pick.length < 4) { mesh.geometry = new THREE.BufferGeometry(); old.dispose(); return false; }
      const N = pick.length, V = N * 2;
      const pos = new Float32Array(V * 3), tan = new Float32Array(V * 3), meta = new Float32Array(V * 4);
      for (let k = 0; k < N; k++) {
        const o = pick[k] * STRIDE, a = pick[Math.max(0, k - 1)] * STRIDE, b = pick[Math.min(N - 1, k + 1)] * STRIDE;
        let tx = d[b + 1] - d[a + 1], ty = d[b + 2] - d[a + 2], tz = d[b + 3] - d[a + 3];
        if (tx * tx + ty * ty + tz * tz < 1e-6) { tx = d[o + 8]; ty = d[o + 9]; tz = d[o + 10] - 1e-3; }
        for (let s = 0; s < 2; s++) {
          const v = k * 2 + s;
          pos[v * 3] = d[o + 1]; pos[v * 3 + 1] = d[o + 2]; pos[v * 3 + 2] = d[o + 3];
          tan[v * 3] = tx; tan[v * 3 + 1] = ty; tan[v * 3 + 2] = tz;
          meta[v * 4] = d[o]; meta[v * 4 + 1] = s ? 1 : -1; meta[v * 4 + 2] = d[o + 15]; meta[v * 4 + 3] = Math.min(d[o + 16], 999);
        }
      }
      const idx = V > 65000 ? new Uint32Array((N - 1) * 6) : new Uint16Array((N - 1) * 6);
      for (let k = 0; k < N - 1; k++) {
        const v = k * 2, j = k * 6;
        idx[j] = v; idx[j + 1] = v + 2; idx[j + 2] = v + 1; idx[j + 3] = v + 1; idx[j + 4] = v + 2; idx[j + 5] = v + 3;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('tangent3', new THREE.BufferAttribute(tan, 3));
      g.setAttribute('meta', new THREE.BufferAttribute(meta, 4));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeBoundingSphere();
      if (g.boundingSphere) g.boundingSphere.radius += 2;
      mesh.geometry = g;
      mesh.frustumCulled = true;
      old.dispose();
      return true;
    },
    clear() { src = null; mesh.visible = false; },
    warm(on, at) {
      if (on) {
        if (!src) {
          const g = new THREE.BufferGeometry();
          const p = at ? [at.x, at.y, at.z] : [0, 0, 0];
          g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...p, ...p, p[0] + 1, p[1], p[2], p[0] + 1, p[1], p[2]]), 3));
          g.setAttribute('tangent3', new THREE.BufferAttribute(new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]), 3));
          g.setAttribute('meta', new THREE.BufferAttribute(new Float32Array([1e9, -1, 0, 0, 1e9, 1, 0, 0, 1e9, -1, 0, 0, 1e9, 1, 0, 0]), 4));
          g.setIndex([0, 2, 1, 1, 2, 3]);
          const old = mesh.geometry;
          mesh.geometry = g;
          old.dispose();
          mesh.frustumCulled = false;
        }
        mesh.visible = true;
      } else if (!src) mesh.visible = false;
    },
    dispose() { mesh.geometry.dispose(); mat.dispose(); if (mesh.parent) mesh.parent.remove(mesh); }
  };
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Track {
  constructor(seconds, maxSeconds) {
    this.data = new Float32Array(Math.ceil(seconds * RATE) * STRIDE);
    this.max = Math.ceil(maxSeconds * RATE);
    this.n = 0;
  }
  push(s) {
    if (this.n >= this.max) return false;
    if ((this.n + 1) * STRIDE > this.data.length) {
      const next = new Float32Array(Math.min(this.max * STRIDE, this.data.length * 2));
      next.set(this.data);
      this.data = next;
    }
    this.data.set(s, this.n * STRIDE);
    this.n++;
    return true;
  }
  t(i) { return this.data[i * STRIDE]; }
}

function fillSample(out, f, q, t) {
  out[0] = t;
  out[1] = f.pos.x; out[2] = f.pos.y; out[3] = f.pos.z;
  out[4] = q.x; out[5] = q.y; out[6] = q.z; out[7] = q.w;
  out[8] = f.vel.x; out[9] = f.vel.y; out[10] = f.vel.z;
  out[11] = f.wing == null ? 0.75 : f.wing;
  out[12] = f.roll || 0;
  out[13] = f.canopy || 0;
  out[14] = MODE_CODES[f.mode] == null ? 1 : MODE_CODES[f.mode];
  out[15] = f.vel.length();
  out[16] = Number.isFinite(f.proximity) ? Math.min(f.proximity, 9999) : 9999;
  out[17] = f.bank || 0;
  out[18] = f.alpha || 0;
  out[19] = Number.isFinite(f.agl) ? Math.min(f.agl, 9999) : 9999;
  out[20] = f.heading || 0;
  out[21] = f.pitchBody || 0;
  out[22] = f.flare || 0;
  out[23] = f.time || 0;
  out[24] = f.brakeL || 0;
  out[25] = f.brakeR || 0;
  out[26] = f.riser || 0;
  out[27] = f.stall || 0;
}

function lerpSample(out, a, ao, b, bo, u) {
  for (let k = 0; k < STRIDE; k++) out[k] = a[ao + k] + (b[bo + k] - a[ao + k]) * u;
  THREE.Quaternion.slerpFlat(out, 4, a, ao + 4, b, bo + 4, u);
  out[14] = u < 0.5 ? a[ao + 14] : b[bo + 14];
  out[12] = a[ao + 12] + wrap(b[bo + 12] - a[ao + 12]) * u;
  out[20] = a[ao + 20] + wrap(b[bo + 20] - a[ao + 20]) * u;
  out[21] = a[ao + 21] + wrap(b[bo + 21] - a[ao + 21]) * u;
}

function cr(p0, p1, p2, p3, u) {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
}

function makeView() {
  return {
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), mode: 'wingsuit', wing: 0.75, roll: 0, canopy: 0,
    speed: 0, proximity: Infinity, agl: Infinity, bank: 0, alpha: 0, heading: 0, pitchBody: 0, flare: 0, time: 0, brakeL: 0, brakeR: 0, riser: 0, stall: 0, events: [], result: null, replay: true
  };
}

function toView(v, s) {
  v.pos.set(s[1], s[2], s[3]);
  v.quat.set(s[4], s[5], s[6], s[7]).normalize();
  v.vel.set(s[8], s[9], s[10]);
  v.wing = s[11]; v.roll = s[12]; v.canopy = s[13];
  v.mode = MODE_NAMES[Math.round(s[14])] || 'wingsuit';
  v.speed = s[15];
  v.proximity = s[16] >= 9999 ? Infinity : s[16];
  v.agl = s[19] >= 9999 ? Infinity : s[19];
  v.bank = s[17]; v.alpha = s[18]; v.heading = s[20]; v.pitchBody = s[21]; v.flare = s[22]; v.time = s[23];
  v.brakeL = s[24]; v.brakeR = s[25]; v.riser = s[26]; v.stall = s[27];
  return v;
}

function gateStrength(prec) {
  return prec >= 0.7 ? 0.58 + (prec - 0.7) * 1.4 : 0.3 + prec * 0.2;
}

function segDist(c, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const l2 = dx * dx + dy * dy + dz * dz;
  const u = l2 > 1e-9 ? clamp(((c.x - ax) * dx + (c.y - ay) * dy + (c.z - az) * dz) / l2, 0, 1) : 0;
  return hyp(ax + dx * u - c.x, ay + dy * u - c.y, az + dz * u - c.z);
}

function rateFor(rt, slows) {
  let e = 0, sc = 1;
  for (const w of slows) {
    const k = ease5((rt - (w.a - RAMP_IN)) / RAMP_IN) * (1 - ease5((rt - w.b) / RAMP_OUT));
    if (k > e) { e = k; sc = w.scale; }
  }
  return 1 - (1 - sc) * e;
}

function wallOf(ranges, slows) {
  let wall = 0;
  const h = 1 / 12;
  for (const [a, b] of ranges) for (let t = a; t < b; t += h) { const dt = Math.min(h, b - t); wall += dt / rateFor(t + dt * 0.5, slows); }
  return wall;
}

function labelOf(e) {
  if (e.kind === 'gate') return 'Gate ' + ((e.gate | 0) + 1);
  if (e.kind === 'proximity') return 'Close pass';
  if (e.kind === 'trick') return TRICK_LABEL[e.name] || 'Trick';
  if (e.kind === 'falls') return e.fall && e.fall.name ? e.fall.name : 'Waterfall';
  if (e.kind === 'speed') return 'Top speed' + (e.kmh ? ' ' + e.kmh + ' km/h' : '');
  return '';
}

function makeOverlay(parent) {
  if (typeof document === 'undefined' || !parent) return null;
  const wrapEl = document.createElement('div');
  wrapEl.setAttribute('data-photo-hide', '');
  wrapEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:6;';
  const bar = (edge) => {
    const b = document.createElement('div');
    b.style.cssText = 'position:absolute;left:0;right:0;' + edge + ':0;height:0;background:#000;transition:height .45s cubic-bezier(.3,.7,.3,1);';
    wrapEl.appendChild(b);
    return b;
  };
  const top = bar('top'), bottom = bar('bottom');
  const cap = document.createElement('div');
  cap.style.cssText = 'position:absolute;left:28px;right:28px;bottom:3.6vh;display:flex;justify-content:space-between;font:600 12px/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#fff;opacity:0;transition:opacity .4s;';
  const left = document.createElement('span'), right = document.createElement('span');
  left.style.transition = 'opacity .35s';
  right.style.opacity = '0.7';
  cap.append(left, right);
  wrapEl.appendChild(cap);
  const leg = document.createElement('div');
  leg.style.cssText = 'position:absolute;right:28px;bottom:calc(3.6vh + 26px);display:flex;align-items:center;gap:10px;font:600 11px/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#fff;opacity:0;transition:opacity .4s;text-shadow:0 1px 2px rgba(0,0,0,.5);';
  const legName = document.createElement('span'), legLo = document.createElement('span'), legBar = document.createElement('span'), legHi = document.createElement('span');
  legLo.style.opacity = legHi.style.opacity = '0.75';
  legBar.style.cssText = 'display:inline-block;width:96px;height:4px;border-radius:2px;background:linear-gradient(90deg,#3a6cf0,#22b8a4 34%,#f2c53a 67%,#f5512a);';
  leg.append(legName, legLo, legBar, legHi);
  wrapEl.appendChild(leg);
  parent.appendChild(wrapEl);
  let lastFrac = -1, lastText = null, lastLeg = null;
  return {
    set(frac, a, b) {
      if (frac !== lastFrac) { top.style.height = bottom.style.height = (frac * 100).toFixed(2) + 'vh'; lastFrac = frac; }
      const text = (a || '') + '|' + (b || '');
      if (text !== lastText) { left.textContent = a || ''; right.textContent = b || ''; cap.style.opacity = a || b ? '0.85' : '0'; lastText = text; }
    },
    legend(mode) {
      const m = mode || '';
      if (m === lastLeg) return;
      lastLeg = m;
      if (!m) { leg.style.opacity = '0'; return; }
      legName.textContent = RIBBON_LABEL[m] || '';
      legLo.textContent = m === 'speed' ? '110' : '60 m';
      legHi.textContent = m === 'speed' ? '280 km/h' : '3 m';
      leg.style.opacity = '0.85';
    },
    el: wrapEl
  };
}

export function createReplay(opts = {}) {
  const rig = opts.rig || null;
  const sight = rig && rig.sight ? rig.sight : null;
  const terrain = opts.terrain;
  const mesh = opts.mesh || null;
  const animate = opts.animate || null;
  const input = opts.input || null;
  const post = opts.post || null;
  let postOn = false;
  const fallsSrc = opts.falls || null;
  const overlay = opts.overlay === false ? null : makeOverlay(opts.container || (typeof document !== 'undefined' ? document.body : null));
  const ribbon = makeRibbon();
  let ribbonMode = 'speed';
  try { const m = typeof localStorage !== 'undefined' ? localStorage.getItem('wl.ribbon') : null; if (RIBBON_MODES.includes(m)) ribbonMode = m; } catch (_) {}
  let ribbonQ = 1;
  function ribbonScene() {
    if (ribbon.mesh.parent) return true;
    const sc = opts.scene || (lastCtx && lastCtx.scene && lastCtx.scene.isScene ? lastCtx.scene : null) || (mesh && mesh.parent) || null;
    if (!sc) return false;
    sc.add(ribbon.mesh);
    return true;
  }

  const cur = new Float32Array(STRIDE), prev = new Float32Array(STRIDE), tmpS = new Float32Array(STRIDE), samp = new Float32Array(STRIDE);
  const ring = new Float32Array(RING_S * RATE * STRIDE);
  const ringN = RING_S * RATE;
  const pre = new Float32Array(PRE_S * RATE * STRIDE);
  const preN = PRE_S * RATE;
  let ringHead = 0, ringCount = 0, preHead = 0, preCount = 0;
  let havePrev = false, clock = 0, nextTick = 0, lastFlyerTime = 0, rclock = 0;
  const rec = { state: 'idle', run: null };
  let lastRun = null;
  let lastCtx = null;
  const view = makeView();
  const hl = { nextAny: 0, kindNext: {}, fatigue: 0, count: 0, proxArmed: true, proxClear: 0, landingDone: false, lastNext: -1, seen: new WeakSet(), wall: 0, cuts: 0, trickArmed: true, trickLive: false };
  let slow = null;
  let play = null;
  let skipReq = false;
  let quality = 1;
  let planCache = null;
  const padPrev = [];
  const v3a = new THREE.Vector3(), v3b = new THREE.Vector3(), v3c = new THREE.Vector3();
  const capsT = [{}, {}, {}, {}].map(() => ({ ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, r: 0 }));
  const poseT = { mode: 'wingsuit', canopy: 0, pos: new THREE.Vector3(), heading: 0 };

  function capsFrom(s) {
    poseT.mode = MODE_NAMES[Math.round(s[14])] || 'wingsuit';
    poseT.canopy = s[13];
    poseT.pos.set(s[1], s[2], s[3]);
    poseT.heading = s[20];
    return predictCanopy(poseT, capsT);
  }

  function seeClear(a, c, margin, steps, n) {
    if (losFraction(terrain, a, c, margin, steps) < 1) return false;
    return !sight || sight.clear(a, c, margin, steps, capsT, n || 0, false);
  }

  function spotFree(c, pad) {
    return !sight || sight.free(c, pad, capsT, 0);
  }

  function ringPush(s) {
    ring.set(s, ringHead * STRIDE);
    ringHead = (ringHead + 1) % ringN;
    if (ringCount < ringN) ringCount++;
  }
  function prePush(s) {
    pre.set(s, preHead * STRIDE);
    preHead = (preHead + 1) % preN;
    if (preCount < preN) preCount++;
  }

  function beginRun(s) {
    const run = new Track(90, MAX_RUN_S);
    const lastPre = ((preHead - 1 + preN) % preN) * STRIDE;
    if (preCount && hyp(pre[lastPre + 1] - s[1], pre[lastPre + 2] - s[2], pre[lastPre + 3] - s[3]) < 30) {
      const start = (preHead - preCount + preN) % preN;
      for (let i = 0; i < preCount; i++) {
        const o = ((start + i) % preN) * STRIDE;
        if (s[0] - pre[o] <= PRE_S + 0.05 && hyp(pre[o + 1] - s[1], pre[o + 3] - s[3]) < 4) run.push(pre.subarray(o, o + STRIDE));
      }
    }
    preCount = 0;
    run.tJump = s[0];
    run.tCanopy = null;
    run.tEnd = null;
    run.ended = null;
    run.markers = [];
    run.complete = false;
    const line = lastCtx && lastCtx.run && lastCtx.run.line;
    run.gates = line && Array.isArray(line.gates) ? line.gates.map((g) => ({ x: g.x, y: g.y, z: g.z, r: g.r || 24, normal: g.normal ? new THREE.Vector3().copy(g.normal) : null })) : null;
    run.passed = null;
    rec.run = run;
    rec.state = 'flying';
    hl.count = 0;
    hl.cuts = 0;
    hl.wall = 0;
    hl.trickArmed = true;
    hl.landingDone = false;
    hl.proxArmed = true;
    hl.lastNext = lastCtx && lastCtx.run && typeof lastCtx.run.next === 'number' ? lastCtx.run.next : -1;
  }

  function finish() {
    const run = rec.run;
    if (run) {
      run.complete = !!run.ended;
      const r = lastCtx && lastCtx.run;
      if (r && Array.isArray(r.passed)) run.passed = r.passed.slice();
      if (run.n > RATE) { lastRun = run; planCache = null; }
    }
    rec.run = null;
    rec.state = 'done';
  }

  function emit(s, teleport) {
    ringPush(s);
    const m = s[14];
    if (teleport && (rec.state === 'flying' || rec.state === 'tail')) { finish(); preCount = 0; }
    if (m === 0) {
      if (rec.state === 'flying' || rec.state === 'tail') finish();
      prePush(s);
      rec.state = 'ready';
      return;
    }
    if (m === 1 || m === 2) {
      if (rec.state !== 'flying') {
        if (rec.state === 'tail') finish();
        beginRun(s);
      }
      if (m === 2 && rec.run.tCanopy == null) rec.run.tCanopy = s[0];
      rec.run.push(s);
      return;
    }
    if (rec.state === 'flying') {
      rec.state = 'tail';
      rec.run.tEnd = s[0];
      rec.run.ended = MODE_NAMES[m];
      if (m === 3) addMarker('landing', 1, s[0]);
    }
    if (rec.state === 'tail') {
      rec.run.push(s);
      if (s[0] - rec.run.tEnd >= TAIL_S) finish();
    }
  }

  function addMarker(kind, strength, t, extra) {
    if (!rec.run) return;
    rec.run.markers.push(Object.assign({ kind, strength, t: t == null ? clock : t }, extra || null));
  }

  function record(dt, f, q, ts) {
    let adv = dt * ts;
    const flying = f.mode === 'wingsuit' || f.mode === 'canopy';
    if (flying && f.time > lastFlyerTime && f.time - lastFlyerTime < 0.5) adv = f.time - lastFlyerTime;
    lastFlyerTime = f.time || 0;
    clock += adv;
    fillSample(cur, f, q, clock);
    if (!havePrev) {
      prev.set(cur);
      havePrev = true;
      nextTick = clock;
      emit(cur);
      nextTick += STEP;
      return;
    }
    const jump = hyp(cur[1] - prev[1], cur[2] - prev[2], cur[3] - prev[3]) > 40;
    if (jump) {
      nextTick = clock;
      emit(cur, true);
      nextTick += STEP;
      prev.set(cur);
      return;
    }
    const span = cur[0] - prev[0];
    while (nextTick <= clock + 1e-6) {
      const u = span > 1e-6 ? clamp((nextTick - prev[0]) / span, 0, 1) : 1;
      lerpSample(tmpS, prev, 0, cur, 0, u);
      tmpS[0] = nextTick;
      emit(tmpS);
      nextTick += STEP;
    }
    prev.set(cur);
  }

  function gatePrecision(g, lastGate, detail) {
    if (detail && Number.isFinite(detail.e)) return clamp(1 - detail.e, 0, 1);
    if (lastGate) {
      if (typeof lastGate.precision === 'number') return clamp(lastGate.precision, 0, 1);
      if (typeof lastGate.offset === 'number' && g.r) return clamp(1 - lastGate.offset / g.r, 0, 1);
    }
    const run = rec.run;
    if (!run || run.n < 2) return null;
    const c = v3a.set(g.x, g.y, g.z);
    let best = Infinity;
    const d = run.data;
    for (let i = Math.max(1, run.n - 40); i < run.n; i++) {
      const a = (i - 1) * STRIDE, b = i * STRIDE;
      const dd = segDist(c, d[a + 1], d[a + 2], d[a + 3], d[b + 1], d[b + 2], d[b + 3]);
      if (dd < best) best = dd;
    }
    if (!Number.isFinite(best)) return null;
    return clamp(1 - best / (g.r || 24), 0, 1);
  }

  function openSide(px, py, pz, fx, fz) {
    const rx = -fz, rz = fx;
    let score = 0;
    for (const d of [6, 12, 20, 32]) {
      const hr = terrain.getHeight(px + rx * d, pz + rz * d) - py;
      const hlft = terrain.getHeight(px - rx * d, pz - rz * d) - py;
      score += (hlft - hr) / d;
    }
    return score >= 0 ? 1 : -1;
  }

  function liveShot(kind, f) {
    const sp = f.vel.length();
    let fx = f.vel.x, fz = f.vel.z;
    const fl = hyp(fx, fz);
    if (fl < 0.5) { fx = -Math.sin(f.heading || 0); fz = -Math.cos(f.heading || 0); } else { fx /= fl; fz /= fl; }
    const rx = -fz, rz = fx;
    const side = openSide(f.pos.x, f.pos.y, f.pos.z, fx, fz);
    if (kind === 'landing') {
      const vy = Math.min(-0.5, f.vel.y);
      const tt = clamp((f.agl || 3) / -vy, 0.2, 3);
      const touch = new THREE.Vector3().copy(f.pos).addScaledVector(f.vel, tt);
      touch.x += f.vel.x * 0.6;
      touch.z += f.vel.z * 0.6;
      touch.y = terrain.getHeight(touch.x, touch.z) + 0.4;
      if (rig && typeof rig.groundShot === 'function') {
        const cur = f.pos.clone();
        cur.y += 0.6;
        const mid = cur.clone().lerp(touch, 0.5);
        mid.y += 0.4;
        const d = rig.groundShot({ kind: 'landing', point: touch, heading: Math.atan2(-fx, -fz), see: [cur, mid] });
        if (d) return d;
      }
      touch.y -= 0.4;
      for (const [ahead, lat] of [[12, 7], [16, -6], [9, 9], [-8, 8]]) {
        const c = new THREE.Vector3(touch.x + fx * ahead + rx * lat * side, 0, touch.z + fz * ahead + rz * lat * side);
        c.y = terrain.getHeight(c.x, c.z) + 1.4;
        if (clearance(terrain, c, 1) < 1 || !spotFree(c, 0.6)) continue;
        v3c.copy(touch); v3c.y += 1.2;
        if (!seeClear(f.pos, c, 0.4, 10, 0) || !seeClear(v3c, c, 0.4, 10, 0)) continue;
        return { type: 'fixed', pos: c, frame: 3.2, fovMin: 22, fovMax: 60, pan: 8 };
      }
      return { type: 'track', angle: 1.3, side, dist: 9, height: 0.6, fov: 48 };
    }
    if (kind === 'gate') {
      const ahead = clamp(sp * 0.45, 10, 30);
      for (const [lat, up] of [[5, -1.2], [5, 1.5], [7, 3], [-5, 1]]) {
        const c = new THREE.Vector3(f.pos.x + fx * ahead + rx * lat * side, f.pos.y + up + f.vel.y / Math.max(1, sp) * ahead, f.pos.z + fz * ahead + rz * lat * side);
        if (clearance(terrain, c, 1) < 1.5 || !spotFree(c, 0.6)) continue;
        v3c.copy(f.pos).addScaledVector(f.vel, 0.6);
        if (!seeClear(f.pos, c, 0.4, 10, 0) || !seeClear(v3c, c, 0.4, 10, 0)) continue;
        return { type: 'fixed', pos: c, frame: 2.4, fovMin: 20, fovMax: 70, pan: 9 };
      }
      return { type: 'track', angle: 0.45, side, dist: 7, height: 0.6, fov: 50 };
    }
    if (kind === 'trick') return { type: 'track', angle: 2.2, side, dist: 6, height: 1.2, orbit: -0.7, fov: 52, shake: 0.2 };
    return { type: 'track', angle: 1.75, side, dist: 6.5, height: 2.3, fov: 50, stiff: 6, shake: 0.6 };
  }

  function allowed(kind, strength, f, force) {
    if (play || slow) return false;
    if (force) return true;
    if (!api.autoSlowmo) return false;
    if (!f || (f.mode !== 'wingsuit' && f.mode !== 'canopy')) return false;
    if ((f.time || 0) < 2.5) return false;
    if (rclock < hl.nextAny || rclock < (hl.kindNext[kind] || 0)) return false;
    if (hl.count >= 4 || hl.wall >= LIVE_BUDGET) return false;
    return strength >= 0.55 + hl.fatigue;
  }

  function nextGateT(f, run) {
    const gates = run && run.line && Array.isArray(run.line.gates) ? run.line.gates : null;
    if (!gates || typeof run.next !== 'number' || run.next >= gates.length) return Infinity;
    const g = gates[run.next];
    return hyp(g.x - f.pos.x, g.y - f.pos.y, g.z - f.pos.z) / Math.max(10, f.vel.length());
  }

  function startSlow(kind, strength, f) {
    const landing = kind === 'landing';
    const early = kind === 'trick' && hl.trickLive;
    const run = lastCtx && lastCtx.run;
    const gates = run && run.line && Array.isArray(run.line.gates) ? run.line.gates.length : 0;
    const ahead = nextGateT(f, run);
    const lastGate = kind === 'gate' && gates > 0 && run && run.next >= gates;
    const cut = landing || kind === 'custom' || (!api.landingOnly && hl.cuts < api.liveCuts && (lastGate || (kind !== 'gate' && kind !== 'trick' && ahead > 6 && kind !== 'proximity')));
    if (cut) slow = { kind, strength, cut, t: 0, dur: landing ? 3.0 : early ? 3.4 : 1.5 + 1.5 * clamp(strength, 0, 1), scale: landing ? 0.42 : early ? 0.34 : 0.25, out: false, outT: 0, outDur: 0.5, landedT: null, early, after: 0 };
    else slow = { kind, strength, cut, t: 0, dur: 0.6, scale: 0.4, out: false, outT: 0, outDur: 0.35, landedT: null, early: false, after: 0 };
    if (cut && rig) rig.setShot(liveShot(kind, f), 0);
    if (!cut && rig) rig.fovBias = -4;
    if (cut && !landing) hl.cuts++;
    if (!landing) {
      hl.nextAny = rclock + 12;
      hl.kindNext[kind] = rclock + (KIND_COOLDOWN[kind] || 12);
      hl.fatigue = Math.min(0.4, hl.fatigue + 0.12);
      hl.count++;
    }
    skipReq = false;
    if (overlay && cut) overlay.set(0.05, '', '');
    if (typeof api.onSlowmo === 'function') { try { api.onSlowmo(kind, true); } catch (_) {} }
  }

  const dofV = new THREE.Vector3(), dofD = new THREE.Vector3();
  function updatePost() {
    if (!post) return;
    const want = !!(play || slow);
    if (want) {
      const sd = rig && rig.shot;
      const ty = sd ? sd.type : 'chase';
      const shotName = play && play.idx >= 0 && play.shots[play.idx] ? play.shots[play.idx].name : slow ? slow.kind : '';
      const base = shotName === 'path' ? 0 : ty === 'fixed' || ty === 'move' ? 1 : ty === 'track' ? 0.8 : ty === 'helmet' ? 0 : 0.35;
      const fov = rig && rig.pose ? rig.pose.fov : 50;
      const tele = clamp((60 - fov) / 42, 0, 1);
      const rate = api.timeScale;
      const subj = play ? view : lastCtx && lastCtx.flyer ? lastCtx.flyer : null;
      const sub = subj ? subj.pos : null;
      const cam = rig && rig.pose ? rig.pose.pos : null;
      const focus = sub && cam ? cam.distanceTo(sub) : 10;
      const ground = !subj || subj.mode === 'landed' || subj.mode === 'crashed' || subj.mode === 'ready' || (Number.isFinite(subj.agl) && subj.agl < 6) || shotName === 'landing' || shotName === 'crash';
      let strength = 0;
      if (!ground && base > 0 && sub && cam) {
        dofD.subVectors(sub, cam);
        const L = dofD.length();
        if (L > 1e-3) dofD.divideScalar(L);
        let bg = 400;
        for (const k of DOF_PROBE) {
          dofV.copy(sub).addScaledVector(dofD, k);
          if (terrain.getHeight(dofV.x, dofV.z) > dofV.y) { bg = k; break; }
        }
        const strict = (0.06 * (focus + 25)) / 25;
        strength = (bg >= 150 ? Math.min(0.3, strict * 2.4) : bg >= 50 ? strict * 1.4 : strict) * base * (0.5 + 0.5 * tele);
      }
      const chase = ty === 'chase' || ty === 'drone';
      try { if (post.setDof) post.setDof(focus, clamp(strength, 0, 0.3)); if (post.setMotion) post.setMotion(chase && rate > 0.85 && play ? null : 0); } catch (_) {}
      postOn = true;
    } else if (postOn) {
      try { if (post.setDof) post.setDof(10, 0); if (post.setMotion) post.setMotion(null); } catch (_) {}
      postOn = false;
    }
  }

  function endSlow(fast) {
    if (!slow || slow.out) return;
    slow.out = true;
    slow.outT = 0;
    slow.outDur = fast ? 0.2 : slow.cut ? 0.5 : 0.35;
    if (rig && slow.cut) rig.setShot(null, fast ? 0.2 : 0.7);
    if (rig) rig.fovBias = 0;
    if (overlay && slow.cut) overlay.set(0, '', '');
  }

  function highlight(kind, strength, f, o) {
    const s = clamp(strength == null ? 0.8 : strength, 0, 1);
    addMarker(kind, s, null, o ? { gate: o.gate, name: o.name } : null);
    if (allowed(kind, s, f, o && o.force)) { startSlow(kind, s, f); return true; }
    return false;
  }

  function vec(p) {
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) ? { x: p.x, y: p.y, z: p.z } : null;
  }

  function detect(dt, f, ctx) {
    const speed = f.vel.length();
    const tk = f.trick;
    if (tk && MOVE_SET.has(tk.name)) {
      if (hl.trickArmed && (tk.progress || 0) < 0.3 && f.mode === 'wingsuit') {
        hl.trickArmed = false;
        hl.trickLive = true;
        if (allowed('trick', 0.82, f, false)) startSlow('trick', 0.82, f);
        hl.trickLive = false;
      }
    } else if (!tk) hl.trickArmed = true;
    if (f.mode === 'wingsuit') {
      const p = Number.isFinite(f.proximity) ? f.proximity : 999;
      if (p > 14) { hl.proxClear += dt; if (hl.proxClear > 1.5) hl.proxArmed = true; } else hl.proxClear = 0;
      if (hl.proxArmed && p < 6 && speed > 35 && (f.time || 0) > 2) {
        hl.proxArmed = false;
        highlight('proximity', 0.45 + 0.35 * clamp((6 - p) / 4.5, 0, 1) + 0.2 * clamp((speed - 35) / 25, 0, 1), f);
      }
    }
    const run = ctx.run;
    if (run && run.line && Array.isArray(run.passed) && typeof run.next === 'number' && !hl.gateEvents) {
      if (run.next !== hl.lastNext) {
        if (hl.lastNext >= 0 && run.next === hl.lastNext + 1 && run.passed[run.next - 1] === true) {
          const g = run.line.gates[run.next - 1];
          const prec = g ? gatePrecision(g, run.lastGate, run.gateDetail && run.gateDetail[run.next - 1]) : null;
          if (prec != null) highlight('gate', gateStrength(prec), f, { gate: run.next - 1 });
        }
        hl.lastNext = run.next;
      }
    }
    if (Array.isArray(f.events)) {
      for (const e of f.events) {
        if (!e || typeof e !== 'object' || hl.seen.has(e)) continue;
        hl.seen.add(e);
        const st = typeof e.strength === 'number' ? e.strength : typeof e.quality === 'number' ? e.quality : null;
        if (e.type === 'trick' && MOVE_SET.has(e.name)) addMarker('trick', clamp((st == null ? 0.8 : st) + 0.08 * Math.max(0, (e.chain || 1) - 1), 0, 1), null, { name: e.name });
        else if (e.type === 'trick') highlight('trick', clamp((st == null ? 0.8 : st) + 0.08 * Math.max(0, (e.chain || 1) - 1), 0, 1), f, { name: e.name || 'trick' });
        else if (e.type === 'gate' && typeof e.precision === 'number') {
          hl.gateEvents = true;
          if (e.ok !== false) highlight('gate', gateStrength(e.precision), f, { gate: e.index });
        } else if (e.type === 'nearmiss' || e.type === 'near-miss' || e.type === 'proximity') highlight('proximity', st == null ? 0.8 : st, f);
        else if (e.type === 'crash') {
          if (rig && typeof rig.impact === 'function') { try { rig.impact(e); } catch (_) {} }
          const pt = vec(e.point || e.pos) || (Number.isFinite(e.x) ? { x: e.x, y: e.y, z: e.z } : null);
          const nm = vec(e.normal) || (Number.isFinite(e.nx) ? { x: e.nx, y: e.ny, z: e.nz } : null);
          if (!rec.run || !rec.run.markers.some((m) => m.kind === 'crash')) addMarker('crash', 1, null, { point: pt, normal: nm });
        }
      }
    }
    if (f.mode === 'canopy' && !hl.landingDone && (f.canopy || 0) > 0.9 && f.agl < 6 && f.vel.y < -0.8 && f.agl / -f.vel.y < 0.85 && !(f.proximity < f.agl - 0.5) && flatBelow(f.pos.x + f.vel.x * 0.6, f.pos.z + f.vel.z * 0.6)) {
      hl.landingDone = true;
      if (api.autoSlowmo) highlight('landing', 1, f, { force: true });
    }
  }

  function flatBelow(x, z) {
    const h = terrain.getHeight(x, z);
    return Math.abs(terrain.getHeight(x + 2, z) - h) < 1.3 && Math.abs(terrain.getHeight(x - 2, z) - h) < 1.3 && Math.abs(terrain.getHeight(x, z + 2) - h) < 1.3 && Math.abs(terrain.getHeight(x, z - 2) - h) < 1.3;
  }

  function updateSlow(dt, f) {
    if (!slow) return;
    slow.t += dt;
    if (slow.kind !== 'landing') hl.wall += dt;
    if (!slow.out) {
      if (f && slow.kind === 'landing' && (f.mode === 'landed' || f.mode === 'crashed') && slow.landedT == null) slow.landedT = slow.t;
      const crashed = f && f.mode === 'crashed' && slow.kind !== 'landing';
      const landedDone = slow.landedT != null && slow.t - slow.landedT > 0.9;
      if (slow.early && f && !f.trick) { slow.after += dt * api.timeScale; if (slow.after > 0.3) endSlow(false); }
      if (skipReq || crashed) endSlow(true);
      else if (slow.t >= slow.dur || landedDone || (f && f.mode === 'ready')) endSlow(false);
    }
    let e;
    if (slow.out) {
      slow.outT += dt;
      e = 1 - ease(slow.outT / slow.outDur);
      if (slow.outT >= slow.outDur) {
        const k = slow.kind;
        slow = null;
        api.timeScale = 1;
        skipReq = false;
        if (typeof api.onSlowmo === 'function') { try { api.onSlowmo(k, false); } catch (_) {} }
        return;
      }
    } else e = ease(slow.t / 0.2);
    api.timeScale = 1 - (1 - slow.scale) * e;
  }

  function sampleTrack(tr, t, out) {
    const d = tr.data, n = tr.n;
    const t0 = d[0];
    let i = clamp(Math.floor((t - t0) * RATE), 0, n - 2);
    while (i < n - 2 && d[(i + 1) * STRIDE] <= t) i++;
    while (i > 0 && d[i * STRIDE] > t) i--;
    const a = i * STRIDE, b = (i + 1) * STRIDE;
    const span = d[b] - d[a];
    const u = span > 1e-6 ? clamp((t - d[a]) / span, 0, 1) : 0;
    lerpSample(out, d, a, d, b, u);
    const p0 = Math.max(0, i - 1) * STRIDE, p3 = Math.min(n - 1, i + 2) * STRIDE;
    const jumpA = Math.abs(d[p0 + 1] - d[a + 1]) + Math.abs(d[p0 + 3] - d[a + 3]) > 20;
    const jumpB = Math.abs(d[p3 + 1] - d[b + 1]) + Math.abs(d[p3 + 3] - d[b + 3]) > 20;
    if (!jumpA && !jumpB) {
      for (let k = 1; k <= 3; k++) out[k] = cr(d[p0 + k], d[a + k], d[b + k], d[p3 + k], u);
    }
    out[0] = t;
    return out;
  }

  function posAt(tr, t, v) {
    sampleTrack(tr, t, samp);
    return v.set(samp[1], samp[2], samp[3]);
  }

  function frameAt(tr, t) {
    sampleTrack(tr, t, samp);
    let fx = samp[8], fz = samp[10];
    const fl = hyp(fx, fz);
    if (fl < 0.5) { fx = -Math.sin(samp[20]); fz = -Math.cos(samp[20]); } else { fx /= fl; fz /= fl; }
    return { p: new THREE.Vector3(samp[1], samp[2], samp[3]), v: new THREE.Vector3(samp[8], samp[9], samp[10]), fx, fz, rx: -fz, rz: fx, speed: samp[15], mode: Math.round(samp[14]), prox: samp[16], heading: samp[20] };
  }

  function visible(tr, c, ta, tb, n, lift) {
    if (clearance(terrain, c, 1) < 1.2) return false;
    if (!spotFree(c, 0.6)) return false;
    for (let i = 0; i <= n; i++) {
      const t = ta + (tb - ta) * (i / n);
      sampleTrack(tr, clamp(t, tr.t0, tr.t1), samp);
      v3a.set(samp[1], samp[2] + (lift || 0.2), samp[3]);
      if (!seeClear(v3a, c, 0.5, 12, capsFrom(samp))) return false;
    }
    return true;
  }

  function wallSide(fr) {
    let best = null;
    for (const s of [1, -1]) {
      for (const d of [6, 10, 16, 24, 36]) {
        const h = terrain.getHeight(fr.p.x + fr.rx * d * s, fr.p.z + fr.rz * d * s);
        if (h > fr.p.y - 4) { if (!best || d < best.d) best = { side: s, d }; break; }
      }
    }
    return best;
  }

  function wallFlyby(tr, a, b) {
    const tp = a + (b - a) * 0.68;
    const fr = frameAt(tr, tp);
    if (fr.mode !== 1 && fr.mode !== 2) return null;
    const w = wallSide(fr);
    const tries = [];
    if (w) {
      const lat = clamp(w.d * 0.5, 3, 8);
      tries.push([w.side, lat, -1.5], [w.side, lat, 2], [w.side, lat * 0.6, 3], [-w.side, 6, -1.5]);
    } else tries.push([1, 5, -2], [-1, 5, -2], [1, 7, 2]);
    for (const [s, lat, vert] of tries) {
      const c = new THREE.Vector3(fr.p.x + fr.rx * lat * s, fr.p.y + vert, fr.p.z + fr.rz * lat * s);
      if (visible(tr, c, a, b, 6)) return { type: 'fixed', pos: c, frame: 2.0, fovMin: 6, fovMax: 72, pan: 10 };
    }
    return null;
  }

  function pursuitCam(tr, ev, s0, s1) {
    const ta = Math.max(tr.t0, s0 - 0.5);
    const fr = frameAt(tr, ta);
    if (fr.mode !== 1) return null;
    const w = wallSide(fr);
    const away = w ? -w.side : openSide(fr.p.x, fr.p.y, fr.p.z, fr.fx, fr.fz);
    for (const [up, out, back] of [[2.5, 3, 6], [4, 5, 10], [1.5, 6, 4], [5, 2, 14]]) {
      const c = new THREE.Vector3(fr.p.x - fr.fx * back + fr.rx * out * away, fr.p.y + up, fr.p.z - fr.fz * back + fr.rz * out * away);
      if (!visible(tr, c, s0, s1, 6)) continue;
      return { type: 'fixed', pos: c, frame: 1.9, fovMin: 5, fovMax: 60, pan: 14 };
    }
    return null;
  }

  function gateCam(tr, ev, s0, s1) {
    const g = ev.gateObj;
    if (!g) return null;
    const n = g.normal ? v3b.copy(g.normal) : frameAt(tr, ev.t).v.normalize();
    const nn = n.clone().normalize();
    const side = new THREE.Vector3(-nn.z, 0, nn.x);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    const sp = Math.max(15, frameAt(tr, ev.t).speed);
    for (const [dA, k, vv] of [[28, 0.35, 0.1], [22, -0.4, 0.14], [34, 0.3, 0.06], [16, 0.5, 0.18]]) {
      const c = new THREE.Vector3(g.x, g.y, g.z).addScaledVector(nn, dA).addScaledVector(side, g.r * k).addScaledVector(UP, g.r * vv);
      let from = null;
      const tEnd = Math.min(s1, ev.t + (dA / sp) * 0.7);
      for (let t = s0; t <= tEnd; t += 0.1) {
        sampleTrack(tr, clamp(t, tr.t0, tr.t1), samp);
        if (hyp(samp[1] - c.x, samp[2] - c.y, samp[3] - c.z) < 42) { from = t; break; }
      }
      if (from == null || tEnd - from < 0.9) continue;
      if (visible(tr, c, from, tEnd, 6)) return { type: 'fixed', pos: c, frame: 2.2, fovMin: 7, fovMax: 66, pan: 12, from };
    }
    return null;
  }

  function fallsCam(tr, ev, s0, s1) {
    const fr = frameAt(tr, ev.t);
    const fl = ev.fall;
    const mid = fl.top && fl.base ? new THREE.Vector3((fl.top.x + fl.base.x) / 2, (fl.top.y + fl.base.y) / 2, (fl.top.z + fl.base.z) / 2) : new THREE.Vector3(fl.base.x, fl.base.y + 120, fl.base.z);
    const away = fr.p.clone().sub(mid);
    away.y = 0;
    if (away.lengthSq() < 1) return null;
    away.normalize();
    let best = null, bs = -Infinity;
    for (const [dd, up, sw] of [[28, 2, 0], [22, 4, 0.4], [36, 1, -0.4], [18, 3, 0.8], [45, 3, 0.2], [45, 3, -0.2], [30, 6, -0.7]]) {
      const c = fr.p.clone().addScaledVector(away.clone().applyAxisAngle(UP, sw), dd);
      c.y += up;
      if (!visible(tr, c, s0, s1, 6)) continue;
      const a = v3a.subVectors(fr.p, c).normalize().angleTo(v3b.subVectors(mid, c).normalize()) * 180 / Math.PI;
      const want = clamp(a * 2.3 + 6, 12, 55);
      const fit = (2 * Math.atan(8.3 / dd) * 180) / Math.PI;
      const sc = (a < 22 ? 1 : 0) - a * 0.03 + (want <= fit ? 0.6 : 0) - dd * 0.004 + (losFraction(terrain, c, mid, 2, 12) >= 1 ? 0.5 : 0);
      if (sc > bs) { bs = sc; best = { c }; }
    }
    if (!best) return null;
    let from = null, to = s1;
    for (let t = s0; t <= s1; t += 0.1) {
      sampleTrack(tr, clamp(t, tr.t0, tr.t1), samp);
      const dd = hyp(samp[1] - best.c.x, samp[2] - best.c.y, samp[3] - best.c.z);
      if (from == null && dd < 70) from = t;
      if (from != null && dd > 70) { to = t; break; }
    }
    if (from == null || to - from < 0.9) return null;
    return { type: 'fixed', pos: best.c, frame: 2.6, fovMin: 9, fovMax: 60, pan: 10, from, to };
  }

  function exitCam(tr) {
    const fr = frameAt(tr, tr.tJump - 0.05);
    const h = samp[20];
    const fx = -Math.sin(h), fz = -Math.cos(h), rx = -fz, rz = fx;
    for (const [ah, lat, up] of [[20, 6, -5], [18, -7, -3], [24, 4, -8], [26, -5, -2], [22, 6, 0.5], [26, -6, 2], [18, 8, 3], [30, 0, 1.5], [16, 9, 1]]) {
      const c = new THREE.Vector3(fr.p.x + fx * ah + rx * lat, fr.p.y + up, fr.p.z + fz * ah + rz * lat);
      if (clearance(terrain, c, 10) < 4 || clearance(terrain, c, 20) < 1.5) continue;
      if (visible(tr, c, Math.max(tr.t0, tr.tJump - 0.6), tr.tJump + 2, 5, 0.6)) return { type: 'fixed', pos: c, frame: 1.9, fovMin: 14, fovMax: 50, pan: 9 };
    }
    for (const [ah, lat, up] of [[10, 5, -1], [8, -5, 0.5], [14, 2, -3], [-4, 6, 2.5], [6, 8, 1.5]]) {
      const c = new THREE.Vector3(fr.p.x + fx * ah + rx * lat, fr.p.y + up, fr.p.z + fz * ah + rz * lat);
      if (visible(tr, c, Math.max(tr.t0, tr.tJump - 0.6), tr.tJump + 2, 5, 0.6)) return { type: 'fixed', pos: c, frame: 2.0, fovMin: 22, fovMax: 62, pan: 7 };
    }
    return null;
  }

  function landingCam(tr) {
    const touch = posAt(tr, tr.tEnd, new THREE.Vector3());
    const heading = samp[20];
    const fr = frameAt(tr, Math.max(tr.t0, tr.tEnd - 1.5));
    if (rig && typeof rig.groundShot === 'function') {
      const see = [];
      for (const back of [3.2, 2.1, 1.0]) {
        const p = posAt(tr, Math.max(tr.t0, tr.tEnd - back), new THREE.Vector3());
        p.y += 0.6;
        see.push(p);
      }
      const d = rig.groundShot({ kind: 'landing', point: touch, heading, see });
      if (d) return d;
    }
    const side = openSide(touch.x, touch.y + 3, touch.z, fr.fx, fr.fz);
    for (const [ah, lat] of [[14, 7], [20, -6], [10, 10], [-10, 8], [18, 12]]) {
      const c = new THREE.Vector3(touch.x + fr.fx * ah + fr.rx * lat * side, 0, touch.z + fr.fz * ah + fr.rz * lat * side);
      c.y = terrain.getHeight(c.x, c.z) + 1.4;
      if (visible(tr, c, tr.tEnd - 4, tr.tEnd + 1, 6, 1.0)) return { type: 'fixed', pos: c, frame: 3.4, fovMin: 22, fovMax: 60, pan: 7 };
    }
    return null;
  }

  function crashCam(tr) {
    if (tr.tEnd == null || !rig || typeof rig.groundShot !== 'function') return null;
    const p = posAt(tr, tr.tEnd, new THREE.Vector3());
    const fr = frameAt(tr, Math.max(tr.t0, tr.tEnd - 0.25));
    const m = (tr.markers || []).find((k) => k.kind === 'crash');
    return rig.groundShot({ kind: 'crash', point: m && m.point ? m.point : p, normal: m && m.normal ? m.normal : null, vdir: { x: fr.fx, z: fr.fz } });
  }

  function collectEvents(tr) {
    const evs = [];
    for (const m of tr.markers || []) {
      if (m.kind === 'landing' || m.kind === 'crash') continue;
      evs.push({ kind: m.kind, t: m.t, strength: m.strength, gate: m.gate, name: m.name });
    }
    const d = tr.data;
    let ep = null;
    for (let i = 0; i < tr.n; i++) {
      const o = i * STRIDE;
      const inside = d[o + 14] === 1 && d[o + 16] < 10;
      if (inside) {
        if (!ep) ep = { min: Infinity, t: 0, sp: 0 };
        if (d[o + 16] < ep.min) { ep.min = d[o + 16]; ep.t = d[o]; ep.sp = d[o + 15]; }
      }
      if ((!inside || i === tr.n - 1) && ep) {
        if (ep.min < 7 && ep.sp > 33 && !evs.some((e) => e.kind === 'proximity' && Math.abs(e.t - ep.t) < 1.5)) {
          evs.push({ kind: 'proximity', t: ep.t, strength: 0.45 + 0.35 * clamp((6 - ep.min) / 4.5, 0, 1) + 0.2 * clamp((ep.sp - 35) / 25, 0, 1) });
        }
        ep = null;
      }
    }
    if (tr.gates) {
      tr.gates.forEach((g, gi) => {
        if (tr.passed && tr.passed[gi] === false) return;
        const c = v3c.set(g.x, g.y, g.z);
        let best = null;
        for (let i = 1; i < tr.n; i++) {
          const a = (i - 1) * STRIDE, b = i * STRIDE;
          if (d[b + 14] !== 1 && d[b + 14] !== 2) continue;
          let nx, ny, nz;
          if (g.normal) { nx = g.normal.x; ny = g.normal.y; nz = g.normal.z; }
          else { const l = hyp(d[b + 8], d[b + 9], d[b + 10]) || 1; nx = d[b + 8] / l; ny = d[b + 9] / l; nz = d[b + 10] / l; }
          const sa = (d[a + 1] - c.x) * nx + (d[a + 2] - c.y) * ny + (d[a + 3] - c.z) * nz;
          const sb = (d[b + 1] - c.x) * nx + (d[b + 2] - c.y) * ny + (d[b + 3] - c.z) * nz;
          if (sa < 0 && sb >= 0) {
            const u = sa / (sa - sb);
            const hx = d[a + 1] + (d[b + 1] - d[a + 1]) * u, hy = d[a + 2] + (d[b + 2] - d[a + 2]) * u, hz = d[a + 3] + (d[b + 3] - d[a + 3]) * u;
            const dist = hyp(hx - c.x, hy - c.y, hz - c.z);
            if (dist < g.r * 1.6 && (!best || dist < best.dist)) best = { t: d[a] + (d[b] - d[a]) * u, dist };
          }
        }
        if (!best) return;
        const prec = clamp(1 - best.dist / g.r, 0, 1);
        const existing = evs.find((e) => e.kind === 'gate' && (e.gate === gi || Math.abs(e.t - best.t) < 0.6));
        if (existing) { existing.gateObj = g; existing.t = best.t; existing.gate = gi; existing.strength = Math.max(existing.strength, gateStrength(prec)); }
        else evs.push({ kind: 'gate', t: best.t, gate: gi, gateObj: g, strength: gateStrength(prec) });
      });
    }
    const falls = typeof fallsSrc === 'function' ? (() => { try { return fallsSrc() || []; } catch (_) { return []; } })() : Array.isArray(fallsSrc) ? fallsSrc : [];
    for (const fl of falls) {
      if (!fl || !fl.base) continue;
      if ((typeof fl.flow === 'number' && fl.flow < 0.15) || (typeof fl.ice === 'number' && fl.ice > 0.8)) continue;
      let best = null;
      for (let i = 0; i < tr.n; i += 6) {
        const o = i * STRIDE;
        if (d[o + 14] !== 1 && d[o + 14] !== 2) continue;
        const dist = hyp(d[o + 1] - fl.base.x, d[o + 3] - fl.base.z);
        if (dist < 320 && (!best || dist < best.dist)) best = { t: d[o], dist };
      }
      if (best) evs.push({ kind: 'falls', t: best.t, strength: 0.5, fall: fl });
    }
    evs.sort((a, b) => a.t - b.t);
    const merged = [];
    for (const e of evs) {
      const last = merged[merged.length - 1];
      if (last && e.t - last.t < 2.5) {
        if (e.strength > last.strength || (e.kind === 'gate' && last.kind !== 'gate' && e.strength > last.strength - 0.1)) merged[merged.length - 1] = e;
      } else merged.push(e);
    }
    return merged.filter((e) => e.t > tr.t0 + 0.5 && e.t < tr.t1);
  }

  function eventShot(tr, ev, s0, s1, alt) {
    const mid = frameAt(tr, ev.t);
    const side = openSide(mid.p.x, mid.p.y, mid.p.z, mid.fx, mid.fz);
    if (ev.kind === 'gate') {
      const d = alt.gate++ % 2 === 0 ? gateCam(tr, ev, s0, s1) : null;
      const front = { type: 'track', angle: 0.45, side, dist: 7, height: 0.8, fov: 48 };
      if (d && d.from > s0 + 0.5) return [d, 'gate', { at: d.from, desc: front, name: 'front' }];
      return d ? [d, 'gate'] : [front, 'front'];
    }
    if (ev.kind === 'proximity') {
      const k = alt.prox++ % 3;
      const d = k === 1 ? wallFlyby(tr, s0, s1) : k === 2 ? pursuitCam(tr, ev, s0, s1) : null;
      return d ? [d, k === 1 ? 'wall' : 'tele'] : [{ type: 'track', angle: 1.75, side, dist: 6.5, height: 2.3, fov: 48, stiff: 6 }, 'side'];
    }
    if (ev.kind === 'falls') {
      const d = fallsCam(tr, ev, s0, s1);
      if (d && d.from > s0 + 0.5) return [d, 'falls', { at: d.from, desc: { type: 'track', angle: 1.75, side, dist: 6.5, height: 2.3, fov: 48, stiff: 6 }, name: 'side' }];
      if (d) return [d, 'falls'];
    }
    if (ev.kind === 'trick') return [{ type: 'track', angle: 2.2, side, dist: 6, height: 1.2, orbit: -0.7, fov: 52 }, 'orbit'];
    if (ev.kind === 'speed') return [{ type: 'track', angle: 0.5, side, dist: 7.5, height: 0.7, fov: 48 }, 'front'];
    return [{ type: 'track', angle: 1.4, side, dist: 7, height: 0.8 }, 'side'];
  }

  function plan(tr) {
    const rng = mulberry(Math.round((tr.t1 - tr.t0) * 1000) + tr.n);
    const shots = [];
    const jumps = [];
    let lastName = '';
    const add = (t0, desc, name) => { shots.push({ t0, desc, name }); lastName = name; };
    const evs = collectEvents(tr);
    const flyEnd = tr.tCanopy != null ? tr.tCanopy : tr.tEnd != null ? tr.tEnd : tr.t1;
    let t = tr.t0;
    if (tr.tJump - tr.t0 > 0.6) {
      const d = exitCam(tr);
      if (d) { add(t, d, 'exit'); t = Math.min(flyEnd, tr.tJump + 2.3); }
    }
    const order = ['chase', 'wall', 'helmet', 'front', 'drone', 'side'];
    let fi = 0;
    const alt = { gate: 0, prox: 0 };
    const filler = (a, b) => {
      const mid = frameAt(tr, (a + b) / 2);
      const side = openSide(mid.p.x, mid.p.y, mid.p.z, mid.fx, mid.fz);
      for (let k = 0; k < order.length; k++) {
        const name = order[(fi + k) % order.length];
        if (name === lastName) continue;
        let desc = null;
        if (name === 'chase') desc = { type: 'chase' };
        else if (name === 'helmet') { if (mid.mode === 1 && mid.speed > 25) desc = { type: 'helmet' }; }
        else if (name === 'wall') desc = wallFlyby(tr, a, b);
        else if (name === 'front') desc = { type: 'track', angle: 0.5, side, dist: 7.5, height: 0.7, fov: 48 };
        else if (name === 'drone') desc = { type: 'drone' };
        else if (name === 'side') desc = { type: 'track', angle: 2.0, side, dist: 7, height: 2.8, fov: 50 };
        if (desc) { fi = (fi + k + 1) % order.length; add(a, desc, name); return; }
      }
      add(a, { type: 'chase' }, 'chase');
    };
    let guard = 0;
    while (t < flyEnd - 0.6 && guard++ < 400) {
      const ev = evs.find((e) => !e.used && e.t > t + 0.9 && e.t <= flyEnd + 0.4);
      const lead = ev && ev.kind === 'gate' ? 2.2 : 1.8;
      if (ev && ev.t - t < 6.5) {
        let s0 = ev.t - lead;
        if (s0 - t >= 1.8) filler(t, s0); else s0 = t;
        let s1 = Math.min(flyEnd, ev.t + 1.4);
        if (flyEnd - s1 < 1.2) s1 = flyEnd;
        const [d, name, pre] = eventShot(tr, ev, s0, s1, alt);
        if (pre) { add(s0, pre.desc, pre.name); add(pre.at, d, name); } else add(s0, d, name);
        ev.used = true;
        t = s1;
        continue;
      }
      let s1 = Math.min(flyEnd, t + 3.4 + rng() * 1.6);
      if (ev) s1 = Math.min(s1, Math.max(t + 1.8, ev.t - lead));
      if (flyEnd - s1 < 1.6) s1 = flyEnd;
      filler(t, s1);
      t = s1;
    }
    if (tr.tCanopy != null) {
      const landEnd = tr.tEnd != null ? tr.tEnd : tr.t1;
      const c0 = Math.max(shots.length ? shots[shots.length - 1].t0 + 1 : tr.t0, tr.tCanopy - 0.4);
      const fr = frameAt(tr, Math.min(landEnd, tr.tCanopy + 1));
      const side = openSide(fr.p.x, fr.p.y, fr.p.z, fr.fx, fr.fz);
      add(c0, deployShot(side), 'deploy');
      t = c0 + 3.4;
      const landStart = tr.ended === 'landed' ? landEnd - 4.2 : landEnd;
      if (landStart - tr.tCanopy > 22) {
        const from = tr.tCanopy + 7, to = landStart - 9;
        const fe = evs.find((e) => e.kind === 'falls' && !e.used && e.t > from + 2 && e.t < to - 2);
        if (fe) {
          if (fe.t - 3 - from > 4) jumps.push({ from, to: fe.t - 3 });
          if (to - (fe.t + 3) > 4) jumps.push({ from: fe.t + 3, to });
        } else jumps.push({ from, to });
      }
      let alt2 = 0;
      const canopyOrder = ['drone', 'chase', 'front', 'helmet', 'side', 'wall', 'orbit'];
      while (t < landStart - 1.5 && guard++ < 800) {
        const jp = jumps.find((j) => t >= j.from - 0.5 && t < j.to);
        if (jp) t = jp.to;
        let dur = alt2 % 2 === 0 ? 5 : 4;
        const nj = jumps.find((j) => j.from > t && j.from < t + dur + 1.5);
        if (nj) dur = Math.max(1.5, nj.from - t);
        if (landStart - (t + dur) < 2) dur = landStart - t;
        const fe = evs.find((e) => e.kind === 'falls' && !e.used && e.t > t + 0.5 && e.t < t + dur + 1);
        if (fe) {
          const fd = fallsCam(tr, fe, t, t + dur);
          fe.used = true;
          if (fd) { add(t, fd, 'falls'); alt2++; t += dur; continue; }
        }
        const f2 = frameAt(tr, Math.min(landEnd, t + dur / 2));
        const s2 = openSide(f2.p.x, f2.p.y, f2.p.z, f2.fx, f2.fz);
        let name = canopyOrder[alt2 % canopyOrder.length], desc = null;
        if (name === 'side') desc = { type: 'track', angle: 1.6, side: s2, dist: 11, height: 2, fov: 46 };
        else if (name === 'front') desc = { type: 'track', angle: 0.55, side: s2, dist: 11, height: 1.2, fov: 50 };
        else if (name === 'orbit') desc = { type: 'track', angle: 2.4, side: s2, dist: 12, height: 3, orbit: -0.22, fov: 46, shake: 0 };
        else if (name === 'wall') desc = wallFlyby(tr, t, t + dur);
        else desc = { type: name };
        if (!desc) { name = 'drone'; desc = { type: 'drone' }; }
        add(t, desc, name);
        alt2++;
        t += dur;
      }
      if (tr.ended === 'landed') {
        const d = landingCam(tr) || { type: 'track', angle: 1.3, side, dist: 9, height: 0.6, fov: 48 };
        add(Math.max(t, landStart), d, 'landing');
      }
    }
    if (tr.ended === 'crashed' && tr.t1 > tr.tEnd + 0.4) add(tr.tEnd + 0.12, crashCam(tr) || { type: 'drone' }, 'crash');
    let end = tr.t1;
    const ov = tr.ended && tr.t1 - tr.t0 > 12 ? overviewShot(tr) : null;
    if (ov) { add(tr.t1 - 0.3, ov, 'path'); end = tr.t1 - 0.3 + OVERVIEW_S; }
    shots.sort((a, b) => a.t0 - b.t0);
    const slows = slowWindows(tr, evs).filter((w) => !jumps.some((j) => w.b > j.from && w.a < j.to));
    const ranges = [];
    let ra = tr.t0;
    for (const j of jumps.slice().sort((x, y) => x.from - y.from)) { ranges.push([ra, j.from]); ra = j.to; }
    ranges.push([ra, end]);
    return { cut: 'full', shots, evs, jumps, slows, start: tr.t0, end, caps: ov ? [{ t: tr.t0, text: 'Replay' }, { t: tr.t1 - 0.3, text: 'Flight path' }] : [], segs: [], wall: wallOf(ranges, slows), rateMul: 1 };
  }

  function overviewShot(tr) {
    const d = tr.data;
    let n = 0, cx = 0, cy = 0, cz = 0, first = -1, last = -1;
    for (let i = 0; i < tr.n; i += 6) {
      const o = i * STRIDE, m = d[o + 14];
      if (m !== 1 && m !== 2) continue;
      if (first < 0) first = o;
      last = o;
      cx += d[o + 1]; cy += d[o + 2]; cz += d[o + 3]; n++;
    }
    if (n < 10) return null;
    cx /= n; cy /= n; cz /= n;
    let R = 0;
    for (let i = 0; i < tr.n; i += 6) {
      const o = i * STRIDE, m = d[o + 14];
      if (m === 1 || m === 2) R = Math.max(R, hyp(d[o + 1] - cx, d[o + 2] - cy, d[o + 3] - cz));
    }
    R = Math.max(R, 150);
    let dx = d[last + 1] - d[first + 1], dz = d[last + 3] - d[first + 3];
    const dl = hyp(dx, dz) || 1;
    dx /= dl; dz /= dl;
    const sx = -dz, sz = dx;
    const s0 = terrain.getHeight(cx + sx * R * 1.3, cz + sz * R * 1.3) < terrain.getHeight(cx - sx * R * 1.3, cz - sz * R * 1.3) ? 1 : -1;
    const look = new THREE.Vector3(cx, cy - R * 0.12, cz);
    const dist = R * 2.15;
    for (const [s, lift] of [[s0, 0.5], [s0, 0.75], [-s0, 0.6], [s0, 1.05], [-s0, 1.0], [s0, 1.5], [-s0, 1.5], [s0, 2.4]]) {
      const dir = new THREE.Vector3(sx * s * 0.85 - dx * 0.25, lift, sz * s * 0.85 - dz * 0.25).normalize();
      const from = look.clone().addScaledVector(dir, dist);
      const g = terrain.getHeight(from.x, from.z);
      if (from.y < g + 120) from.y = g + 120;
      if (losFraction(terrain, from, look, 4, 16) < 1) continue;
      const dir2 = dir.clone().applyAxisAngle(UP, -0.14 * s);
      const to = look.clone().addScaledVector(dir2, dist * 0.9);
      const g2 = terrain.getHeight(to.x, to.z);
      if (to.y < g2 + 120) to.y = g2 + 120;
      const fov = clamp((2 * Math.atan((R * 1.08) / dist) * 180) / Math.PI, 18, 55);
      return { type: 'move', from, to, look, lookTo: look, fov, fovTo: fov * 0.96, dur: OVERVIEW_S + 0.4 };
    }
    return null;
  }

  function deploySlow(tr) {
    return { at: tr.tCanopy + 1.0, a: tr.tCanopy + 0.05, b: tr.tCanopy + 2.4, scale: 0.4, kind: 'deploy' };
  }

  function deployShot(side) {
    return { type: 'track', angle: 1.15, side, dist: 13, height: 2, fov: 50, aimUp: 1.0, aimTo: 3.5, rise: 1.5 };
  }

  function slowWindows(tr, evs) {
    const wins = [];
    const cands = evs.filter((e) => e.strength >= 0.62).sort((a, b) => b.strength - a.strength);
    for (const e of cands) {
      if (wins.length >= 5) break;
      if (wins.some((w) => Math.abs(w.at - e.t) < 5)) continue;
      if (e.kind === 'trick') wins.push(MOVE_SET.has(e.name) ? { at: e.t, a: e.t - (e.name === 'barrel-roll' ? 0.95 : 1.35), b: e.t + 0.2, scale: 0.3, kind: e.kind } : { at: e.t, a: e.t - 0.5, b: e.t + 0.45, scale: 0.3, kind: e.kind });
      else wins.push({ at: e.t, a: e.t - 0.35, b: e.t + 0.6, scale: 0.3, kind: e.kind });
    }
    if (tr.tCanopy != null && (tr.tEnd == null || tr.tEnd > tr.tCanopy + 2.6)) wins.push(deploySlow(tr));
    if (tr.ended === 'landed' && tr.tEnd != null) wins.push({ at: tr.tEnd, a: tr.tEnd - 1.1, b: tr.tEnd + 0.3, scale: 0.4, kind: 'landing' });
    if (tr.ended === 'crashed' && tr.tEnd != null) wins.push({ at: tr.tEnd, a: tr.tEnd - 0.45, b: tr.tEnd + 0.25, scale: 0.4, kind: 'crash' });
    return wins.sort((x, y) => x.a - y.a);
  }

  function hlWindow(e, ext, sk) {
    let w;
    if (e.kind === 'gate') w = [2.3, 1.2, 0.4, 0.5, 0.35];
    else if (e.kind === 'proximity') w = [2.2, 1.3, 0.6, 0.5, 0.35];
    else if (e.kind === 'trick') w = MOVE_SET.has(e.name) ? [2.0, 1.0, 1.0, 0.2, 0.4] : [1.8, 1.2, 0.5, 0.45, 0.4];
    else if (e.kind === 'falls') w = [2.6, 2.4, 0, 0, 1];
    else w = [2.0, 1.4, 0.4, 0.4, 0.45];
    const sc = w[4] >= 1 ? 1 : Math.min(0.5, w[4] + sk * 0.06);
    return { a: e.t - w[0] - ext * 0.9, b: e.t + w[1] + ext * 0.3, kind: e.kind, ev: e, label: labelOf(e), slows: sc < 1 ? [{ at: e.t, a: e.t - w[2], b: e.t + w[3], scale: sc, kind: e.kind }] : [] };
  }

  function pickHighlights(evs, lo, hi, n) {
    const pool = evs.filter((e) => e.t > lo && e.t < hi);
    const out = [], cnt = {};
    while (out.length < n) {
      let best = null, bs = -Infinity;
      for (const e of pool) {
        if (out.includes(e) || out.some((q) => Math.abs(q.t - e.t) < 4.2)) continue;
        const s = e.strength + (e.kind === 'trick' ? 0.06 : e.kind === 'proximity' ? 0.05 : e.kind === 'falls' ? -0.12 : e.kind === 'speed' ? -0.08 : 0) - 0.2 * (cnt[e.kind] || 0);
        if (s > bs) { bs = s; best = e; }
      }
      if (!best || best.strength < 0.3) break;
      out.push(best);
      cnt[best.kind] = (cnt[best.kind] || 0) + 1;
    }
    return out.sort((a, b) => a.t - b.t);
  }

  function buildReel(tr, evs, o) {
    const flyEnd = tr.tCanopy != null ? tr.tCanopy : tr.tEnd != null ? tr.tEnd : tr.t1;
    const parts = [];
    const exitA = Math.max(tr.t0, tr.tJump - 0.8);
    const exitB = Math.min(flyEnd, Math.max(exitA + 1.5, tr.tJump + 2.2 + o.ext * 0.8));
    parts.push({ a: exitA, b: exitB, kind: 'exit', label: 'Exit', slows: [] });
    let tail;
    if (tr.ended === 'landed' && tr.tEnd != null) tail = { a: Math.max(tr.t0, tr.tEnd - 3.4 - o.ext * 1.0), b: Math.min(tr.t1, tr.tEnd + 1.1), kind: 'landing', label: 'Landing', slows: [{ at: tr.tEnd, a: tr.tEnd - 1.1, b: tr.tEnd + 0.3, scale: 0.4, kind: 'landing' }] };
    else if (tr.ended === 'crashed' && tr.tEnd != null) tail = { a: Math.max(tr.t0, tr.tEnd - 2.6 - o.ext * 0.8), b: Math.min(tr.t1, tr.tEnd + 2.2), kind: 'crash', label: 'Impact', slows: [{ at: tr.tEnd, a: tr.tEnd - 0.45, b: tr.tEnd + 0.25, scale: 0.4, kind: 'crash' }] };
    else tail = { a: Math.max(tr.t0, tr.t1 - 3), b: tr.t1, kind: 'end', label: '', slows: [] };
    let deploy = null;
    if (tr.tCanopy != null && tr.tCanopy + 2.6 < tail.a - 0.4) deploy = { a: tr.tCanopy - 0.4, b: Math.min(tail.a, tr.tCanopy + 2.9 + o.ext * 0.5), kind: 'deploy', label: 'Canopy', slows: [deploySlow(tr)] };
    else if (tr.tCanopy != null && tr.tCanopy + 1.6 < tail.a - 0.4) deploy = { a: tr.tCanopy - 0.4, b: Math.min(tail.a, tr.tCanopy + 1.6), kind: 'deploy', label: 'Canopy', slows: [] };
    const lo = exitB + 0.4, hi = (deploy ? deploy.a : tail.a) - 0.2;
    const picks = pickHighlights(evs, exitB + 1.0, (deploy ? deploy.a : tail.a) - 0.6, o.n);
    for (const e of picks) {
      const w = hlWindow(e, o.ext, o.sk);
      w.a = Math.max(w.a, lo);
      w.b = Math.min(w.b, hi);
      if (w.b - w.a > 1) parts.push(w);
    }
    if (deploy) parts.push(deploy);
    parts.push(tail);
    parts.sort((x, y) => x.a - y.a);
    const segs = [];
    for (const p of parts) {
      const last = segs[segs.length - 1];
      if (last && p.a <= last.b + 1.0) { last.b = Math.max(last.b, p.b); last.parts.push(p); for (const s of p.slows) last.slows.push(s); }
      else segs.push({ a: p.a, b: p.b, parts: [p], slows: p.slows.slice() });
    }
    const slows = [];
    for (const s of segs) for (const w of s.slows) slows.push(w);
    slows.sort((x, y) => x.a - y.a);
    return { segs, slows, picks: picks.length, n: o.n, ext: o.ext, sk: o.sk, wall: wallOf(segs.map((s) => [s.a, s.b]), slows) };
  }

  function planHighlights(tr) {
    const evs = collectEvents(tr);
    const flyEnd = tr.tCanopy != null ? tr.tCanopy : tr.tEnd != null ? tr.tEnd : tr.t1;
    const d = tr.data;
    let top = null;
    for (let i = 0; i < tr.n; i += 3) {
      const o = i * STRIDE;
      if (d[o + 14] !== 1 || d[o] < tr.tJump + 3 || d[o] > flyEnd - 2) continue;
      if (!top || d[o + 15] > top.sp) top = { t: d[o], sp: d[o + 15] };
    }
    if (top && top.sp > 55 && !evs.some((e) => Math.abs(e.t - top.t) < 2.5)) evs.push({ kind: 'speed', t: top.t, strength: 0.36 + clamp((top.sp - 55) / 25, 0, 0.2), kmh: Math.round(top.sp * 3.6) });
    evs.sort((a, b) => a.t - b.t);
    let reel = null, best = Infinity;
    search: for (const n of [4, 5, 3, 2]) {
      for (const sk of [0, 1, 2]) {
        for (const ext of [0, 1, 2, 3]) {
          const r = buildReel(tr, evs, { n, ext, sk });
          const off = Math.abs(r.wall - HL_LEN);
          const cost = Math.max(0, off - 2.5) * 3 + off * 0.15 - Math.min(r.picks, 4) * 0.5 + ext * 0.12 + sk * 0.1;
          if (cost < best) { best = cost; reel = r; }
          if (off < 1.2 && r.picks >= Math.min(3, n)) break search;
          if (r.wall > HL_LEN + 2.5) break;
        }
      }
    }
    const shots = [], caps = [];
    const add = (t0, desc, name, seg) => shots.push({ t0, desc, name, seg });
    const alt = { gate: 0, prox: 1 };
    reel.segs.forEach((seg, si) => {
      let t = seg.a;
      for (const p of seg.parts) {
        const a = Math.max(t, p.a);
        if (a >= p.b - 0.3) { t = Math.max(t, p.b); continue; }
        if (p.kind === 'exit') {
          const ex = tr.tJump - tr.t0 > 0.3 ? exitCam(tr) : null;
          const endT = Math.min(p.b, tr.tJump + 2.3);
          if (ex && endT - a > 0.8) { add(a, ex, 'exit', si); if (p.b - endT > 0.8) add(endT, { type: 'chase' }, 'chase', si); }
          else add(a, { type: 'chase' }, 'chase', si);
        } else if (p.kind === 'deploy') {
          const fr = frameAt(tr, Math.min(p.b, tr.tCanopy + 1));
          add(a, deployShot(openSide(fr.p.x, fr.p.y, fr.p.z, fr.fx, fr.fz)), 'deploy', si);
        } else if (p.kind === 'landing') {
          const lc = landingCam(tr);
          if (lc && tr.tEnd - a > 5) { add(a, { type: 'track', angle: 0.55, side: 1, dist: 11, height: 1.2, fov: 50 }, 'front', si); add(tr.tEnd - 3.6, lc, 'landing', si); }
          else add(a, lc || { type: 'track', angle: 1.3, side: 1, dist: 9, height: 0.6, fov: 48 }, 'landing', si);
        } else if (p.kind === 'crash') {
          add(a, { type: 'chase' }, 'chase', si);
          if (tr.tEnd + 0.12 < p.b) add(tr.tEnd + 0.12, crashCam(tr) || { type: 'drone' }, 'crash', si);
        } else if (p.kind === 'end') add(a, { type: 'chase' }, 'chase', si);
        else {
          const [dsc, name, pre] = eventShot(tr, p.ev, a, p.b, alt);
          if (pre && pre.at > a + 0.5) { add(a, pre.desc, pre.name, si); add(pre.at, dsc, name, si); } else add(a, dsc, name, si);
        }
        if (p.label) caps.push({ t: a, text: p.label });
        t = Math.max(t, p.b);
      }
    });
    shots.sort((x, y) => x.t0 - y.t0);
    const jumps = [];
    for (let i = 0; i + 1 < reel.segs.length; i++) jumps.push({ from: reel.segs[i].b, to: reel.segs[i + 1].a, cut: true });
    const rateMul = clamp(reel.wall / HL_LEN, 0.8, 1.25);
    return { cut: 'highlights', shots, evs, jumps, slows: reel.slows, start: reel.segs[0].a, end: reel.segs[reel.segs.length - 1].b, caps, segs: reel.segs.map((s) => ({ a: s.a, b: s.b, kinds: s.parts.map((p) => p.kind) })), wall: reel.wall / rateMul, raw: reel.wall, rateMul, picks: reel.picks };
  }

  function planFor(tr, cut) {
    if (planCache && planCache.tr === tr && planCache.cut === cut) return planCache.p;
    let p = null;
    if (cut === 'highlights' && tr.t1 - tr.t0 > HL_SHORT) { try { p = planHighlights(tr); } catch (err) { console.warn(err); p = null; } }
    if (!p) p = plan(tr);
    planCache = { tr, cut, p };
    return p;
  }

  function rateAt(rt) {
    return play ? rateFor(rt, play.slows) : 1;
  }

  function ringTrack(seconds) {
    const n = Math.min(ringCount, Math.round(seconds * RATE));
    if (n < RATE) return null;
    const tr = new Track(n / RATE + 1, n / RATE + 1);
    const start = (ringHead - n + ringN) % ringN;
    for (let i = 0; i < n; i++) {
      const o = ((start + i) % ringN) * STRIDE;
      tr.push(ring.subarray(o, o + STRIDE));
    }
    tr.markers = rec.run ? rec.run.markers.filter((m) => m.t >= tr.t(0)) : [];
    let tj = null, tc = null, te = null, ended = null;
    const d = tr.data;
    for (let i = 0; i < tr.n; i++) {
      const m = d[i * STRIDE + 14];
      if (tj == null && (m === 1 || m === 2)) tj = d[i * STRIDE];
      if (tc == null && m === 2) tc = d[i * STRIDE];
      if (te == null && tj != null && (m === 3 || m === 4)) { te = d[i * STRIDE]; ended = MODE_NAMES[m]; }
    }
    tr.tJump = tj == null ? tr.t(0) : tj;
    tr.tCanopy = tc;
    tr.tEnd = te;
    tr.ended = ended;
    tr.gates = rec.run ? rec.run.gates : lastRun ? lastRun.gates : null;
    tr.passed = null;
    return tr;
  }

  function applyPose(m, s) {
    if (!m) return;
    const v = s instanceof Float32Array ? toView(makeView(), s) : s;
    if (animate) { try { animate(m, v, typeof v.animTime === 'number' ? v.animTime : v.time); } catch (_) {} }
    else if (m.userData && m.userData.suitGroup && m.userData.canopy) {
      m.userData.suitGroup.visible = v.mode !== 'canopy';
      m.userData.canopy.visible = v.mode === 'canopy';
      if (v.mode === 'canopy') m.userData.canopy.scale.setScalar(0.25 + 0.75 * v.canopy);
    }
    m.position.copy(v.pos);
    m.quaternion.copy(v.quat);
  }

  function checkShot(s) {
    if (s.checked || !s.desc || s.desc.type !== 'fixed' || !sight) return s.desc;
    s.checked = true;
    sampleTrack(play.tr, clamp(Math.max(play.rt, s.t0), play.tr.t0, play.tr.t1), samp);
    const sub = new THREE.Vector3(samp[1], samp[2] + 0.6, samp[3]);
    const n = capsFrom(samp);
    const ok = (p) => clearance(terrain, p, 0.8) > 0.6 && sight.free(p, 0.5, capsT, n) && seeClear(sub, p, 0.4, 10, n);
    if (ok(s.desc.pos)) return s.desc;
    for (const up of [2.5, 5]) {
      const p = s.desc.pos.clone();
      p.y += up;
      if (ok(p)) { s.desc = Object.assign({}, s.desc, { pos: p }); return s.desc; }
    }
    s.desc = s.name === 'landing' || s.name === 'crash' ? { type: 'track', angle: 1.2, side: 1, dist: 10, height: 2.2, fov: 46 } : { type: 'chase' };
    return s.desc;
  }

  function pollPads(live) {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let any = false;
    for (let i = 0; i < pads.length; i++) {
      const g = pads[i];
      if (!g || !g.connected) continue;
      const was = padPrev[i] || [];
      const now = g.buttons.map((b) => !!(b && b.pressed));
      for (let k = 0; k < now.length; k++) {
        if (!now[k] || was[k] || k === 6 || k === 7 || k === 11 || (live && HOLD_PADS.has(k))) continue;
        if (k === 3) { if (play && !api.suspended) cycleRibbon(); continue; }
        any = true;
      }
      padPrev[i] = now;
    }
    return any;
  }

  function cycleRibbon() {
    ribbonMode = RIBBON_MODES[(RIBBON_MODES.indexOf(ribbonMode) + 1) % RIBBON_MODES.length];
    try { if (typeof localStorage !== 'undefined') localStorage.setItem('wl.ribbon', ribbonMode); } catch (_) {}
    updateRibbon();
  }

  function updateRibbon() {
    const on = !!play && ribbonMode !== 'off' && quality > 0;
    if (on && ribbon.track !== play.tr) ribbon.build(play.tr);
    if (on && !ribbonScene()) { ribbon.mesh.visible = false; return; }
    ribbon.mesh.visible = on;
    if (overlay) overlay.legend(on ? ribbonMode : '');
    if (!on) return;
    const u = ribbon.mat.uniforms;
    const cam = lastCtx && lastCtx.camera;
    const fov = rig && rig.pose ? rig.pose.fov : cam ? cam.fov : 60;
    const H = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 1080;
    u.uNow.value = play.rt;
    u.uMode.value = ribbonMode === 'proximity' ? 1 : 0;
    u.uPx.value = (2 * Math.tan((fov * Math.PI) / 360)) / H;
    const full = play.idx >= 0 && play.shots[play.idx] && play.shots[play.idx].name === 'path' ? 1 : 0;
    u.uFull.value += (full - u.uFull.value) * 0.08;
    u.uWidth.value = ribbonQ ? 0.42 : 0.5;
  }

  function onKey(e) {
    if (e.repeat || api.suspended) return;
    if (e.code === 'KeyT' && play) { cycleRibbon(); e.preventDefault(); return; }
    if (PASS_KEYS.has(e.code)) return;
    if (play) {
      skipReq = true;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (slow && !slow.out && (slow.cut || !HOLD_KEYS.has(e.code))) skipReq = true;
  }
  function onKeyUp(e) {
    if (api.suspended) return;
    if (slow && slow.cut && !slow.out && HOLD_KEYS.has(e.code)) skipReq = true;
  }
  const keyTarget = opts.keyTarget || (typeof window !== 'undefined' ? window : null);
  if (keyTarget) { keyTarget.addEventListener('keydown', onKey, true); keyTarget.addEventListener('keyup', onKeyUp, true); }

  function captionAt(rt) {
    if (!play || !play.caps.length) return play && play.cut === 'full' ? 'Replay' : '';
    let text = '';
    for (const c of play.caps) { if (c.t <= rt + 1e-3) text = c.text; else break; }
    return text;
  }

  function startReplay(o = {}) {
    if (play) return true;
    if (rec.state === 'tail') finish();
    const tr = o.source === 'ring' ? ringTrack(o.seconds || RING_S) : lastRun;
    if (!tr || tr.n < RATE) return false;
    tr.t0 = tr.t(0);
    tr.t1 = tr.t(tr.n - 1);
    if (o.source === 'ring' && tr.tJump < tr.t0) tr.tJump = tr.t0;
    if (slow) { slow = null; if (rig) { rig.setShot(null, 0); rig.fovBias = 0; } }
    const cut = o.cut === 'full' || o.cut === 'highlights' ? o.cut : o.source === 'ring' ? 'full' : 'highlights';
    const p = o.source === 'ring' ? (cut === 'highlights' && tr.t1 - tr.t0 > HL_SHORT ? planHighlights(tr) : plan(tr)) : planFor(tr, cut);
    for (const s of p.shots) s.checked = false;
    play = { tr, cut: p.cut, shots: p.shots, evs: p.evs, jumps: p.jumps, slows: p.slows, caps: p.caps || [], start: p.start, end: p.end, wall: p.wall, rateMul: p.rateMul || 1, segs: p.segs || [], rt: p.start, idx: -1, animT: performance.now() / 1000, onEnd: o.onEnd || null, wallT: 0, cap: null };
    ribbon.mat.uniforms.uFull.value = 0;
    api.timeScale = 1;
    skipReq = false;
    pollPads();
    if (rig) rig.snap();
    if (overlay) { play.cap = captionAt(play.rt); overlay.set(0.1, play.cap, SKIP_HINT); }
    return true;
  }

  const api = {
    timeScale: 1,
    suspended: false,
    get ribbon() { return ribbonMode; },
    set ribbon(m) { if (RIBBON_MODES.includes(m)) { ribbonMode = m; updateRibbon(); } },
    cycleRibbon,
    warm(on, at) { if (on && !ribbonScene()) return false; ribbon.warm(!!on, at || (mesh ? mesh.position : null)); return true; },
    autoSlowmo: opts.autoSlowmo !== false,
    onEnd: opts.onEnd || null,
    onSlowmo: opts.onSlowmo || null,
    view,
    get sample() { return view; },
    get active() { return !!play; },
    get slowmo() { return !!slow; },
    get slowmoCut() { return !!(slow && slow.cut); },
    liveCuts: opts.liveCuts == null ? 2 : opts.liveCuts,
    landingOnly: false,
    get highlightKind() { return slow ? slow.kind : null; },
    get mode() { return play ? 'full' : slow ? 'slowmo' : 'live'; },
    get cut() { return play ? play.cut : null; },
    get progress() { return play ? clamp((play.rt - play.start) / Math.max(1e-3, play.end - play.start), 0, 1) : 0; },
    get shotName() { return play && play.idx >= 0 ? play.shots[play.idx].name : slow ? slow.kind : null; },
    get recording() { return rec.state; },
    hasRun() { return !!(lastRun || (rec.run && rec.run.n > RATE && rec.state === 'tail')); },
    applyPose,
    triggerHighlight(kind, strength, o) {
      const f = lastCtx && lastCtx.flyer;
      return highlight(kind || 'custom', strength, f, o || null);
    },
    startReplay,
    startFullReplay(o = {}) { return startReplay(o); },
    estimate(cut = 'highlights') {
      if (rec.state === 'tail') finish();
      const tr = lastRun;
      if (!tr || tr.n < RATE) return 0;
      tr.t0 = tr.t(0);
      tr.t1 = tr.t(tr.n - 1);
      const c = cut === 'full' ? 'full' : 'highlights';
      if (planCache && planCache.tr === tr && planCache.cut === c) return Math.round(planCache.p.wall * 10) / 10;
      if (c === 'highlights' && tr.t1 - tr.t0 > HL_SHORT) return HL_LEN;
      if (c === 'full') return Math.round(((tr.t1 - tr.t0) * 1.05 + (tr.ended && tr.t1 - tr.t0 > 12 ? OVERVIEW_S : 0) + 3) * 10) / 10;
      return Math.round(planFor(tr, c).wall * 10) / 10;
    },
    stop() {
      if (slow) { slow = null; api.timeScale = 1; if (rig) { rig.setShot(null, 0.3); rig.fovBias = 0; } if (overlay) overlay.set(0, '', ''); }
      if (!play) return;
      const cb = play.onEnd;
      play = null;
      api.timeScale = 1;
      skipReq = false;
      if (rig) { rig.setShot(null, 0); rig.snap(); }
      if (overlay) { overlay.set(0, '', ''); overlay.legend(''); }
      ribbon.mesh.visible = false;
      updatePost();
      if (input && typeof input.clearPressed === 'function') input.clearPressed();
      if (typeof cb === 'function') { try { cb(); } catch (_) {} }
      if (typeof api.onEnd === 'function') { try { api.onEnd(); } catch (_) {} }
    },
    getPlan() {
      if (!play) return null;
      const z = play.start;
      return {
        cut: play.cut, wall: +(play.wall || 0).toFixed(1), elapsed: +play.wallT.toFixed(2),
        segs: (play.segs || []).length ? play.segs : null,
        jumps: play.jumps.map((j) => [+(j.from - z).toFixed(2), +(j.to - z).toFixed(2)]),
        shots: play.shots.map((s) => ({ t0: +(s.t0 - z).toFixed(2), name: s.name })),
        slows: play.slows.map((w) => ({ at: +(w.at - z).toFixed(2), kind: w.kind, scale: w.scale })),
        caps: play.caps.map((c) => ({ t: +(c.t - z).toFixed(2), text: c.text })),
        evs: play.evs.map((e) => ({ kind: e.kind, t: +(e.t - z).toFixed(2), s: +e.strength.toFixed(2) }))
      };
    },
    exportRun() {
      const r = lastRun;
      if (!r) return null;
      return { rate: RATE, stride: STRIDE, n: r.n, data: r.data.subarray(0, r.n * STRIDE), markers: r.markers.slice(), tJump: r.tJump, tCanopy: r.tCanopy, tEnd: r.tEnd, ended: r.ended };
    },
    setQuality(level) { quality = clamp(level | 0, 0, 2); ribbonQ = quality; },
    get quality() { return quality; },
    dispose() {
      ribbon.dispose();
      if (keyTarget) { keyTarget.removeEventListener('keydown', onKey, true); keyTarget.removeEventListener('keyup', onKeyUp, true); }
      if (overlay && overlay.el.parentNode) overlay.el.parentNode.removeChild(overlay.el);
    },
    update(dt, ctx = {}) {
      lastCtx = ctx;
      if (api.suspended) { pollPads(); return; }
      const playing = ctx.screen == null || ctx.screen === 'play';
      const rdt = Math.min(Math.max(dt, 0), 0.1);
      if (play) {
        if (!playing) return;
        if (pollPads()) skipReq = true;
        if (skipReq) { api.stop(); return; }
        const rate = rateAt(play.rt) * play.rateMul;
        api.timeScale = rate;
        play.rt += rdt * rate;
        play.animT += rdt * rate;
        play.wallT += rdt;
        let cut = false;
        for (const j of play.jumps) if (play.rt >= j.from && play.rt < j.to) { play.rt = j.to; if (j.cut) cut = true; }
        if (play.rt >= play.end) { api.stop(); return; }
        while (play.idx + 1 < play.shots.length && play.shots[play.idx + 1].t0 <= play.rt) {
          play.idx++;
          const s = play.shots[play.idx];
          if (rig) rig.setShot(checkShot(s), s.blend || 0);
        }
        if (cut && rig) rig.snap();
        if (overlay) {
          const c = captionAt(play.rt);
          if (c !== play.cap) { play.cap = c; overlay.set(0.1, c, SKIP_HINT); }
        }
        sampleTrack(play.tr, play.rt, samp);
        toView(view, samp);
        view.time = samp[23];
        view.animTime = play.animT;
        if (mesh) applyPose(mesh, view);
        updatePost();
        updateRibbon();
        return;
      }
      const f = ctx.flyer;
      if (!f || !f.pos || !playing) return;
      rclock += rdt;
      hl.fatigue = Math.max(0, hl.fatigue - rdt * 0.01);
      const q = mesh ? mesh.quaternion : ctx.flyerMesh ? ctx.flyerMesh.quaternion : new THREE.Quaternion();
      record(rdt, f, q, api.timeScale);
      if (slow && pollPads(true)) skipReq = true;
      detect(rdt, f, ctx);
      updateSlow(rdt, f);
      updatePost();
    }
  };
  return api;
}
