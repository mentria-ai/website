import * as THREE from 'three';

const G = 9.81;
const hyp = (a, b, c) => (c === undefined ? Math.sqrt(a * a + b * b) : Math.sqrt(a * a + b * b + c * c));
const MASS = 85;
const RHO = 1.05;
const WEIGHT = MASS * G;
const MAX_STEP = 1 / 120;
const CLEAR = 0.4;
const SWEEP = 0.08;
const ALPHA_TRIM = 0.3;
const WING_NORMAL = 0.75;
const TAU = Math.PI * 2;
const MAX_EVENTS = 64;
const BODY_R = 0.16;
const BODY_EXT = 0.6;
const K_AIR = 0.004;
const MU = 0.55;
const ROLL_R = 0.45;
const SPIN_MAX = 9;
const TUMBLE_SETTLE = 1.1;
const TUMBLE_MAX = 2.8;
const TUMBLE_CAP = 30;
const SLIDE_NY = 0.6;
const SLIDE_DAMP = 0.5;
const OBS_R = 24;
const OBS_MOVE = 10;
const OBS_AGE = 0.25;
const OBS_AGL = 60;
const CAN_R = 6.3;
const CAN_TIP = [3.35, 5.4];

const WING = {
  area: [0.65, 1.2, 1.45],
  cl0: [0.05, 0.1, 0.16],
  cla: [2.6, 3.2, 3.4],
  cd0: [0.33, 0.21, 0.2],
  k: [0.36, 0.115, 0.095],
  stall: [0.42, 0.5, 0.52],
  trim: [0.19, 0.177, 0.28],
  cruise: [60, 42.8, 30.7],
  glideAngle: [-0.64, -0.37, -0.28],
  dive: [0.02, 0.031, 0.1],
  rollRate: [5.5, 4.6, 3.8],
  maxG: [3.2, 5, 5],
  rollTime: [0.55, 0.62, 0.75],
  carve: [1.0, 2.2, 2.3],
  brake: [0, 0, 1.2]
};

export const FEEL = { bankMax: 1.25, bankGain: 12, tilt: 0.55, carveDrag: 0.08, pull: 1.0, alphaRate: 14, lag: 0.15, push: 0.2, pushFrom: -0.9, pushSpan: 0.5, brakeFrom: 32, brakeSpan: 12, wingRate: 14, wingMax: 4.5, gCap: 4.5, rollDip: 0.3, rollLift: 0.15, kFast: 0.3, kFrom: 40, kSpan: 25, hold: 0.2, holdMax: 0.6, gOver: 1.1, pushG: 0.8, brakeG: 1.3, exitK: 1.5, exitEnd: 12, exitPitch: -0.2, gTotal: 6 };

const WIND = { x: 0, z: 0, speed: 0, ux: 0, uz: 0, up: 1, down: 0.7, reach: 50, sight: 0.5, margin: 3, steep: 1.2, low: 0.5, lowAgl: 40, block: 0.6, shadow: 0.4, lee: 0 };
const WIND_RAY = [8, 16, 28, 44, 64, 90, 125, 170, 230];

const OPEN_EASE = 0.4;
const OPEN_DRAG = 0.3;
const OPEN_DRAG_T = 1.0;
export const CANOPY = { area: 17, cl: 0.58, clBrake: 1.2, clRiser: 0.25, cd: 0.224, cdBrake: 0.35, cdRiser: 0.05, cdTurn: 0.25, pilot: 0.35, turn: 1.9, inflate: 1.8, stallRate: 0.8, stallSpeed: 11, stallHold: 3.5, brakeRate: 2, lateRate: 5, lateAgl: 6, toggleRate: 2.6, yawLag: 0.32, riserRate: 5, flareCap: 1.25, gMax: 4.5, lowTurn: 0.15, lowFrom: 2, lowSpan: 18, damp: 0.5, unstowAt: 0.7, unstow: 1.0, bankMax: 1.05, openSettle: 0.7 };

const UP = new THREE.Vector3(0, 1, 0);
const AX_X = new THREE.Vector3(1, 0, 0);
const AX_Y = new THREE.Vector3(0, 1, 0);
const AX_Z = new THREE.Vector3(0, 0, 1);
const P = {};
const A = { cl: 0, cd: 0 };
const TRICK = { liftMul: 1, dragMul: 1, liftRoll: 0 };
const tmp = {
  vHat: new THREE.Vector3(), liftUp: new THREE.Vector3(), right: new THREE.Vector3(), lift: new THREE.Vector3(),
  aero: new THREE.Vector3(), up2: new THREE.Vector3(), side: new THREE.Vector3(), dir: new THREE.Vector3(),
  n: new THREE.Vector3(), p: new THREE.Vector3(), vt: new THREE.Vector3(), ax: new THREE.Vector3(), za: new THREE.Vector3(), ya: new THREE.Vector3(),
  nb: new THREE.Vector3(), cp: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(),
  va: new THREE.Vector3(), cn: new THREE.Vector3(), sn: new THREE.Vector3(), sp: new THREE.Vector3(), bp: new THREE.Vector3()
};
const AIR = new THREE.Vector3();

export const FLARE = { cueTime: 1.25, softTime: [0.75, 1.2], soft: [3.2, 5.2], ok: [2.7, 7], cue: 5.4, minAgl: 1.2, maxAgl: 15 };

export function flareCue(f) {
  if (!f || f.mode !== 'canopy' || !(f.canopy > 0.95)) return false;
  const sink = -f.vel.y;
  if (!(sink > 1) || !(f.agl > FLARE.minAgl) || !(f.agl < FLARE.maxAgl)) return false;
  const close = Math.max(1, sink + (f.track && Number.isFinite(f.track.rise) ? f.track.rise : 0));
  return f.agl / close <= FLARE.cueTime;
}

let obstacleQuery = null;

let surfaceQuery = null;

export function setSurfaceQuery(fn) {
  surfaceQuery = typeof fn === 'function' ? fn : null;
}

function surfaceAt(x, z) {
  if (!surfaceQuery) return 'terrain';
  try { return surfaceQuery(x, z) === 'water' ? 'water' : 'terrain'; } catch (_) { return 'terrain'; }
}

export function setObstacleQuery(fn) {
  obstacleQuery = typeof fn === 'function' ? fn : null;
}

const BODY_HIT = 0.3;
const TIP_HIT = 0.12;
const FABRIC_HIT = 0.25;
const TUMBLE_HIT = 0.16;
const NEAR_MAX = 40;
const ROOF_LAND = 0.9;
const TREE_STEP = 0.2;
const KIND_OF = { box: 'building', roof: 'roof', capsule: 'cable', cylinder: 'pylon' };
const LANDABLE = new Set(['roof', 'building', 'bridge']);
const THIN = new Set(['cable', 'wire', 'gondola', 'cabin', 'train', 'chair']);

const providers = new Map();
let provList = [];
const newHit = () => ({ t: 2, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, kind: '', id: -1, vx: 0, vy: 0, vz: 0, part: '' });
const HIT = newHit(), HIT2 = newHit(), BEST = newHit(), PH = newHit();
const NEARQ = { kind: '', id: -1, dist: Infinity };
const LOC = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, c: 1, s: 0, b: null };
const TREE = { t: 2, tr: null, hit: 0, k: 0, x: 0, y: 0, z: 0 };
const TREE_CAND = [];
let stepDt = MAX_STEP;

export function setColliders(name, provider) {
  const key = String(name);
  if (provider && typeof provider.hitTest === 'function') providers.set(key, provider);
  else providers.delete(key);
  provList = Array.from(providers.values());
}

export function colliderNames() {
  return Array.from(providers.keys());
}

function copyHit(a, b) {
  b.t = a.t; b.x = a.x; b.y = a.y; b.z = a.z;
  b.nx = a.nx; b.ny = a.ny; b.nz = a.nz;
  b.kind = a.kind; b.id = a.id; b.vx = a.vx; b.vy = a.vy; b.vz = a.vz; b.part = a.part;
  return b;
}

function hitAll(ax, ay, az, bx, by, bz, r, out, skipThin) {
  out.t = 2;
  for (let i = 0; i < provList.length; i++) {
    const h = HIT;
    h.t = 2; h.kind = ''; h.id = -1; h.vx = 0; h.vy = 0; h.vz = 0; h.x = NaN; h.y = NaN; h.z = NaN;
    let ok = false;
    try { ok = !!provList[i].hitTest(ax, ay, az, bx, by, bz, r, h, stepDt); } catch (_) { ok = false; }
    if (!ok || !(h.t >= 0 && h.t <= 1) || h.t >= out.t) continue;
    const nl = hyp(h.nx, h.ny, h.nz);
    if (!(nl > 1e-6)) continue;
    h.nx /= nl; h.ny /= nl; h.nz /= nl;
    if (!h.kind) h.kind = 'building';
    if (skipThin && THIN.has(h.kind)) continue;
    if (!Number.isFinite(h.x + h.y + h.z)) {
      h.x = ax + (bx - ax) * h.t - h.nx * r;
      h.y = ay + (by - ay) * h.t - h.ny * r;
      h.z = az + (bz - az) * h.t - h.nz * r;
    }
    if (!Number.isFinite(h.vx + h.vy + h.vz)) { h.vx = 0; h.vy = 0; h.vz = 0; }
    copyHit(h, out);
  }
  return out.t <= 1;
}

function hullPlanes(pr) {
  const key = pr.hx + pr.hz * 7.31 + (pr.type === 'box' ? pr.hy * 53.7 : pr.h * 97.3 + 0.5);
  if (pr._pl && pr._plk === key) return pr._pl;
  pr._plk = key;
  if (pr.type === 'box') {
    const hx = pr.hx, hy = pr.hy, hz = pr.hz;
    pr._pl = Float64Array.of(1, 0, 0, hx, -1, 0, 0, hx, 0, 1, 0, hy, 0, -1, 0, hy, 0, 0, 1, hz, 0, 0, -1, hz);
  } else {
    const k = pr.h / pr.hz, L = hyp(1, k);
    pr._pl = Float64Array.of(1, 0, 0, pr.hx, -1, 0, 0, pr.hx, 0, -1, 0, 0, 0, 0, 1, pr.hz, 0, 0, -1, pr.hz, 0, 1 / L, k / L, pr.h / L, 0, 1 / L, -k / L, pr.h / L);
  }
  return pr._pl;
}

function localSeg(pr, ax, ay, az, bx, by, bz) {
  const ox = ax - pr.x, oy = ay - pr.y, oz = az - pr.z, ex = bx - ax, ey = by - ay, ez = bz - az;
  const B = pr.basis;
  if (B) {
    LOC.b = B;
    LOC.x = B[0] * ox + B[1] * oy + B[2] * oz; LOC.y = B[3] * ox + B[4] * oy + B[5] * oz; LOC.z = B[6] * ox + B[7] * oy + B[8] * oz;
    LOC.dx = B[0] * ex + B[1] * ey + B[2] * ez; LOC.dy = B[3] * ex + B[4] * ey + B[5] * ez; LOC.dz = B[6] * ex + B[7] * ey + B[8] * ez;
    return;
  }
  const yaw = pr.yaw || 0;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  LOC.b = null; LOC.c = c; LOC.s = s;
  LOC.x = c * ox - s * oz; LOC.y = oy; LOC.z = s * ox + c * oz;
  LOC.dx = c * ex - s * ez; LOC.dy = ey; LOC.dz = s * ex + c * ez;
}

function hullSweep(pl, ax, ay, az, dx, dy, dz, r, out) {
  let tE = -Infinity, tL = Infinity, eI = -1, pen = -Infinity, pI = 0;
  for (let o = 0; o < pl.length; o += 4) {
    const nx = pl[o], ny = pl[o + 1], nz = pl[o + 2];
    const dist = nx * ax + ny * ay + nz * az - pl[o + 3] - r;
    const den = nx * dx + ny * dy + nz * dz;
    if (dist > pen) { pen = dist; pI = o; }
    if (den > -1e-12 && den < 1e-12) { if (dist > 0) return false; continue; }
    const t = -dist / den;
    if (den < 0) { if (t > tE) { tE = t; eI = o; } }
    else if (t < tL) tL = t;
    if (tE > tL) return false;
  }
  if (tE > 1 || tL < 0) return false;
  const o = tE > 0 ? eI : pI;
  out.t = tE > 0 ? tE : 0;
  out.nx = pl[o]; out.ny = pl[o + 1]; out.nz = pl[o + 2];
  return true;
}

function finishHit(pr, ax, ay, az, bx, by, bz, r, out) {
  const t = out.t;
  out.x = ax + (bx - ax) * t - out.nx * r;
  out.y = ay + (by - ay) * t - out.ny * r;
  out.z = az + (bz - az) * t - out.nz * r;
  out.kind = pr.kind || KIND_OF[pr.type] || 'building';
  out.id = pr.id != null ? pr.id : -1;
  out.vx = pr.vx || 0; out.vy = pr.vy || 0; out.vz = pr.vz || 0;
  return true;
}

function sweepHull(pr, ax, ay, az, bx, by, bz, r, out) {
  localSeg(pr, ax, ay, az, bx, by, bz);
  if (!hullSweep(hullPlanes(pr), LOC.x, LOC.y, LOC.z, LOC.dx, LOC.dy, LOC.dz, r, out)) return false;
  const lx = out.nx, ly = out.ny, lz = out.nz, B = LOC.b;
  if (B) {
    out.nx = B[0] * lx + B[3] * ly + B[6] * lz;
    out.ny = B[1] * lx + B[4] * ly + B[7] * lz;
    out.nz = B[2] * lx + B[5] * ly + B[8] * lz;
  } else {
    out.nx = LOC.c * lx + LOC.s * lz;
    out.nz = -LOC.s * lx + LOC.c * lz;
  }
  return finishHit(pr, ax, ay, az, bx, by, bz, r, out);
}

function setNormal(out, x, y, z, fx, fy, fz) {
  let l = hyp(x, y, z);
  if (l < 1e-9) { x = -fx; y = -fy; z = -fz; l = hyp(x, y, z); }
  if (l < 1e-9) { x = 0; y = 1; z = 0; l = 1; }
  out.nx = x / l; out.ny = y / l; out.nz = z / l;
}

function sweepCapsule(pr, ax, ay, az, bx, by, bz, r, out) {
  const R = (pr.r || 0) + r, RR = R * R;
  const ux = pr.bx - pr.ax, uy = pr.by - pr.ay, uz = pr.bz - pr.az;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const ox = ax - pr.ax, oy = ay - pr.ay, oz = az - pr.az;
  const uu = ux * ux + uy * uy + uz * uz, ud = ux * dx + uy * dy + uz * dz, uo = ux * ox + uy * oy + uz * oz;
  const dd = dx * dx + dy * dy + dz * dz, dO = dx * ox + dy * oy + dz * oz, oo = ox * ox + oy * oy + oz * oz;
  const s0 = uu > 1e-12 ? clamp01(uo / uu) : 0;
  const qx = ox - ux * s0, qy = oy - uy * s0, qz = oz - uz * s0;
  if (qx * qx + qy * qy + qz * qz <= RR) {
    out.t = 0;
    setNormal(out, qx, qy, qz, dx, dy, dz);
    return finishHit(pr, ax, ay, az, bx, by, bz, r, out);
  }
  let tb = 2, sb = 0;
  const k2 = uu * dd - ud * ud;
  if (k2 > 1e-9 * uu * dd) {
    const k1 = uu * dO - uo * ud;
    const k0 = uu * oo - uo * uo - RR * uu;
    const h = k1 * k1 - k2 * k0;
    if (h >= 0) {
      const t = (-k1 - Math.sqrt(h)) / k2;
      const y = uo + t * ud;
      if (t >= 0 && t <= 1 && y > 0 && y < uu) { tb = t; sb = y / uu; }
    }
  }
  if (dd > 1e-12) {
    for (let e = 0; e < 2; e++) {
      const cx = e ? ox - ux : ox, cy = e ? oy - uy : oy, cz = e ? oz - uz : oz;
      const b2 = dx * cx + dy * cy + dz * cz;
      const c2 = cx * cx + cy * cy + cz * cz - RR;
      const h = b2 * b2 - dd * c2;
      if (h < 0) continue;
      const t = (-b2 - Math.sqrt(h)) / dd;
      if (t >= 0 && t <= 1 && t < tb) { tb = t; sb = e; }
    }
  }
  if (tb > 1) return false;
  out.t = tb;
  setNormal(out, ox + dx * tb - ux * sb, oy + dy * tb - uy * sb, oz + dz * tb - uz * sb, dx, dy, dz);
  return finishHit(pr, ax, ay, az, bx, by, bz, r, out);
}

function sweepCylinder(pr, ax, ay, az, bx, by, bz, r, out) {
  const R = (pr.r || 0) + r, RR = R * R, lo = pr.y0 - r, hi = pr.y1 + r;
  const ox = ax - pr.x, oz = az - pr.z;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const in2 = ox * ox + oz * oz;
  if (in2 <= RR && ay >= lo && ay <= hi) {
    out.t = 0;
    const dTop = hi - ay, dBot = ay - lo, dSide = R - Math.sqrt(in2);
    if (dTop <= dSide && dTop <= dBot) { out.nx = 0; out.ny = 1; out.nz = 0; }
    else if (dBot <= dSide) { out.nx = 0; out.ny = -1; out.nz = 0; }
    else setNormal(out, ox, 0, oz, dx, 0, dz);
    return finishHit(pr, ax, ay, az, bx, by, bz, r, out);
  }
  let tb = 2, nx = 0, ny = 0, nz = 0;
  const A = dx * dx + dz * dz;
  if (A > 1e-12) {
    const B = ox * dx + oz * dz, C = in2 - RR;
    const h = B * B - A * C;
    if (h >= 0) {
      const t = (-B - Math.sqrt(h)) / A;
      if (t >= 0 && t <= 1) {
        const y = ay + dy * t;
        if (y >= lo && y <= hi) { tb = t; nx = ox + dx * t; nz = oz + dz * t; ny = 0; }
      }
    }
  }
  if (dy < 0 && ay > hi) {
    const t = (hi - ay) / dy;
    if (t <= 1 && t < tb) { const x = ox + dx * t, z = oz + dz * t; if (x * x + z * z <= RR) { tb = t; nx = 0; ny = 1; nz = 0; } }
  }
  if (dy > 0 && ay < lo) {
    const t = (lo - ay) / dy;
    if (t <= 1 && t < tb) { const x = ox + dx * t, z = oz + dz * t; if (x * x + z * z <= RR) { tb = t; nx = 0; ny = -1; nz = 0; } }
  }
  if (tb > 1) return false;
  out.t = tb;
  setNormal(out, nx, ny, nz, dx, dy, dz);
  return finishHit(pr, ax, ay, az, bx, by, bz, r, out);
}

function basisOk(B) {
  if (!B) return true;
  for (let k = 0; k < 9; k += 3) {
    const l = B[k] * B[k] + B[k + 1] * B[k + 1] + B[k + 2] * B[k + 2];
    if (!(l > 0.25 && l < 2.25)) return false;
  }
  return true;
}

function primOk(pr) {
  if (!basisOk(pr.basis)) return false;
  switch (pr.type) {
    case 'box': return Number.isFinite(pr.x + pr.y + pr.z + pr.hx + pr.hy + pr.hz) && pr.hx > 0 && pr.hy > 0 && pr.hz > 0;
    case 'roof': return Number.isFinite(pr.x + pr.y + pr.z + pr.hx + pr.hz + pr.h) && pr.hx > 0 && pr.hz > 0 && pr.h > 0;
    case 'capsule': return Number.isFinite(pr.ax + pr.ay + pr.az + pr.bx + pr.by + pr.bz + (pr.r || 0));
    case 'cylinder': return Number.isFinite(pr.x + pr.z + pr.y0 + pr.y1 + pr.r);
  }
  return false;
}

export function sweepPrim(pr, ax, ay, az, bx, by, bz, r, out, dt) {
  if (!pr || !out || !primOk(pr) || !Number.isFinite(ax + ay + az + bx + by + bz + r)) return false;
  const k = dt > 0 ? dt : 0;
  const mx = (pr.vx || 0) * k, my = (pr.vy || 0) * k, mz = (pr.vz || 0) * k;
  const ex = bx - mx, ey = by - my, ez = bz - mz;
  let ok = false;
  switch (pr.type) {
    case 'box':
    case 'roof': ok = sweepHull(pr, ax, ay, az, ex, ey, ez, r, out); break;
    case 'capsule': ok = sweepCapsule(pr, ax, ay, az, ex, ey, ez, r, out); break;
    case 'cylinder': ok = sweepCylinder(pr, ax, ay, az, ex, ey, ez, r, out); break;
  }
  if (ok && (mx || my || mz)) { out.x += mx * out.t; out.y += my * out.t; out.z += mz * out.t; }
  return ok;
}

function primAabb(pr, o) {
  if ((pr.type === 'box' || pr.type === 'roof') && pr.basis) {
    const B = pr.basis, hy = pr.type === 'box' ? pr.hy : pr.h, cy = pr.type === 'box' ? 0 : pr.h / 2, hh = pr.type === 'box' ? pr.hy : pr.h / 2;
    for (let k = 0; k < 3; k++) {
      const e = Math.abs(B[k]) * pr.hx + Math.abs(B[3 + k]) * hh + Math.abs(B[6 + k]) * pr.hz;
      const c = [pr.x, pr.y, pr.z][k] + B[3 + k] * cy;
      o[k] = c - e; o[k + 3] = c + e;
    }
    if (!(hy > 0)) return false;
  } else if (pr.type === 'box' || pr.type === 'roof') {
    const c = Math.abs(Math.cos(pr.yaw || 0)), s = Math.abs(Math.sin(pr.yaw || 0));
    const ex = c * pr.hx + s * pr.hz, ez = s * pr.hx + c * pr.hz;
    o[0] = pr.x - ex; o[3] = pr.x + ex; o[2] = pr.z - ez; o[5] = pr.z + ez;
    if (pr.type === 'box') { o[1] = pr.y - pr.hy; o[4] = pr.y + pr.hy; } else { o[1] = pr.y; o[4] = pr.y + pr.h; }
  } else if (pr.type === 'capsule') {
    const r = pr.r || 0;
    o[0] = Math.min(pr.ax, pr.bx) - r; o[3] = Math.max(pr.ax, pr.bx) + r;
    o[1] = Math.min(pr.ay, pr.by) - r; o[4] = Math.max(pr.ay, pr.by) + r;
    o[2] = Math.min(pr.az, pr.bz) - r; o[5] = Math.max(pr.az, pr.bz) + r;
  } else if (pr.type === 'cylinder') {
    o[0] = pr.x - pr.r; o[3] = pr.x + pr.r; o[1] = pr.y0; o[4] = pr.y1; o[2] = pr.z - pr.r; o[5] = pr.z + pr.r;
  } else return false;
  for (let i = 0; i < 6; i++) if (!Number.isFinite(o[i])) return false;
  return o[0] <= o[3] && o[1] <= o[4] && o[2] <= o[5];
}

function primDist(pr, x, y, z) {
  if (pr.type === 'box' || pr.type === 'roof') {
    localSeg(pr, x, y, z, x, y, z);
    const lx = LOC.x, ly = LOC.y, lz = LOC.z;
    const cy = pr.type === 'box' ? 0 : pr.h / 2, hy = pr.type === 'box' ? pr.hy : pr.h / 2;
    const qx = Math.max(0, Math.abs(lx) - pr.hx), qy = Math.max(0, Math.abs(ly - cy) - hy), qz = Math.max(0, Math.abs(lz) - pr.hz);
    let d = hyp(qx, qy, qz);
    if (pr.type === 'roof') {
      const pl = hullPlanes(pr);
      for (let o = 0; o < pl.length; o += 4) d = Math.max(d, pl[o] * lx + pl[o + 1] * ly + pl[o + 2] * lz - pl[o + 3]);
    }
    return Math.max(0, d);
  }
  if (pr.type === 'capsule') {
    const ux = pr.bx - pr.ax, uy = pr.by - pr.ay, uz = pr.bz - pr.az;
    const ox = x - pr.ax, oy = y - pr.ay, oz = z - pr.az;
    const uu = ux * ux + uy * uy + uz * uz;
    const s = uu > 1e-12 ? clamp01((ux * ox + uy * oy + uz * oz) / uu) : 0;
    return Math.max(0, hyp(ox - ux * s, oy - uy * s, oz - uz * s) - (pr.r || 0));
  }
  if (pr.type === 'cylinder') {
    const rad = Math.max(0, hyp(x - pr.x, z - pr.z) - pr.r);
    const ver = Math.max(0, pr.y0 - y, y - pr.y1);
    return hyp(rad, ver);
  }
  return Infinity;
}

export function createMoverSet(getList) {
  const listOf = () => { try { const a = typeof getList === 'function' ? getList() : getList; return Array.isArray(a) ? a : null; } catch (_) { return null; } };
  return {
    hitTest(ax, ay, az, bx, by, bz, r, out, dt) {
      const list = listOf();
      if (!list || !list.length) return false;
      const k = dt > 0 ? dt : 0;
      const mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2, half = hyp(bx - ax, by - ay, bz - az) / 2;
      let found = false;
      out.t = 2;
      for (let i = 0; i < list.length; i++) {
        const pr = list[i];
        if (!pr || pr.live === false || !KIND_OF[pr.type] || !primOk(pr)) continue;
        const reach = pr.type === 'capsule' ? hyp(pr.bx - pr.ax, pr.by - pr.ay, pr.bz - pr.az) / 2 + (pr.r || 0) : pr.type === 'cylinder' ? hyp(pr.r, (pr.y1 - pr.y0) / 2) : hyp(pr.hx, pr.type === 'box' ? pr.hy : pr.h, pr.hz);
        const cx = pr.type === 'capsule' ? (pr.ax + pr.bx) / 2 : pr.x, cy = pr.type === 'capsule' ? (pr.ay + pr.by) / 2 : pr.type === 'cylinder' ? (pr.y0 + pr.y1) / 2 : pr.y, cz = pr.type === 'capsule' ? (pr.az + pr.bz) / 2 : pr.z;
        const R = reach + r + half + hyp(pr.vx || 0, pr.vy || 0, pr.vz || 0) * k + 0.5;
        const dx = mx - cx, dy = my - cy, dz = mz - cz;
        if (!(dx * dx + dy * dy + dz * dz <= R * R)) continue;
        if (sweepPrim(pr, ax, ay, az, bx, by, bz, r, PH, k) && PH.t < out.t) { copyHit(PH, out); if (out.id < 0) out.id = i; found = true; }
      }
      return found;
    },
    clearance(x, y, z, maxD, out) {
      const list = listOf();
      if (!list || !list.length) return Infinity;
      let best = maxD > 0 ? maxD : NEAR_MAX, bk = -1;
      for (let i = 0; i < list.length; i++) {
        const pr = list[i];
        if (!pr || pr.live === false || !KIND_OF[pr.type] || !primOk(pr)) continue;
        const d = primDist(pr, x, y, z);
        if (d < best) { best = d; bk = i; }
      }
      if (bk < 0) return Infinity;
      if (out) { const pr = list[bk]; out.kind = pr.kind || KIND_OF[pr.type]; out.id = pr.id != null ? pr.id : bk; out.dist = best; }
      return best;
    }
  };
}

export function buildingPrims(list) {
  const out = [];
  for (const b of list || []) {
    if (!b || !(b.hx > 0) || !(b.hz > 0)) continue;
    const base = (Number.isFinite(b.y) ? b.y : 0) - 8;
    const eave = Number.isFinite(b.eave) ? b.eave : b.top;
    const top = Number.isFinite(b.top) ? b.top : eave;
    if (!Number.isFinite(eave) || eave <= base) continue;
    const yaw = -(b.angle || 0);
    const id = b.id != null ? b.id : out.length;
    out.push({ type: 'box', x: b.x, y: (base + eave) / 2, z: b.z, hx: b.hx, hy: (eave - base) / 2, hz: b.hz, yaw, kind: 'building', id });
    if (top - eave > 0.2) {
      const along = b.hx >= b.hz;
      out.push({ type: 'roof', x: b.x, y: eave, z: b.z, hx: along ? b.hx : b.hz, hz: along ? b.hz : b.hx, h: top - eave, yaw: along ? yaw : yaw - Math.PI / 2, kind: 'roof', id });
    }
  }
  return out;
}

export function createColliderSet(prims, opts) {
  const cell = (opts && opts.cell) || 32;
  const list = [];
  const box = [];
  const o = [0, 0, 0, 0, 0, 0];
  for (const pr of prims || []) {
    if (!pr || !KIND_OF[pr.type] || !primOk(pr)) continue;
    if (!primAabb(pr, o)) continue;
    list.push(pr);
    box.push(o[0], o[1], o[2], o[3], o[4], o[5]);
  }
  const n = list.length;
  const bb = Float64Array.from(box);
  const key = (i, j) => (i + 32768) * 65536 + (j + 32768);
  const cells = new Map();
  for (let k = 0; k < n; k++) {
    const i0 = Math.floor(bb[k * 6] / cell), i1 = Math.floor(bb[k * 6 + 3] / cell);
    const j0 = Math.floor(bb[k * 6 + 2] / cell), j1 = Math.floor(bb[k * 6 + 5] / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const kk = key(i, j);
      let a = cells.get(kk);
      if (!a) { a = []; cells.set(kk, a); }
      a.push(k);
    }
  }
  const grid = new Map();
  for (const [kk, a] of cells) grid.set(kk, Int32Array.from(a));
  const stamp = new Uint32Array(n);
  let mark = 0;
  const next = () => { mark = (mark + 1) >>> 0; if (mark === 0) { stamp.fill(0); mark = 1; } return mark; };
  return {
    count: n,
    prims: list,
    cell,
    hitTest(ax, ay, az, bx, by, bz, r, out, dt) {
      if (!n) return false;
      const m = next();
      const x0 = Math.min(ax, bx) - r, x1 = Math.max(ax, bx) + r;
      const y0 = Math.min(ay, by) - r, y1 = Math.max(ay, by) + r;
      const z0 = Math.min(az, bz) - r, z1 = Math.max(az, bz) + r;
      const i0 = Math.floor(x0 / cell), i1 = Math.floor(x1 / cell), j0 = Math.floor(z0 / cell), j1 = Math.floor(z1 / cell);
      let found = false;
      out.t = 2;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const a = grid.get(key(i, j));
        if (!a) continue;
        for (let q = 0; q < a.length; q++) {
          const k = a[q];
          if (stamp[k] === m) continue;
          stamp[k] = m;
          const b = k * 6;
          if (bb[b] > x1 || bb[b + 3] < x0 || bb[b + 1] > y1 || bb[b + 4] < y0 || bb[b + 2] > z1 || bb[b + 5] < z0) continue;
          if (sweepPrim(list[k], ax, ay, az, bx, by, bz, r, PH, dt) && PH.t < out.t) {
            copyHit(PH, out);
            if (out.id < 0) out.id = k;
            found = true;
          }
        }
      }
      return found;
    },
    clearance(x, y, z, maxD, out) {
      if (!n) return Infinity;
      const m = next();
      const D = maxD > 0 ? maxD : NEAR_MAX;
      const i0 = Math.floor((x - D) / cell), i1 = Math.floor((x + D) / cell), j0 = Math.floor((z - D) / cell), j1 = Math.floor((z + D) / cell);
      let best = D, bk = -1;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const a = grid.get(key(i, j));
        if (!a) continue;
        for (let q = 0; q < a.length; q++) {
          const k = a[q];
          if (stamp[k] === m) continue;
          stamp[k] = m;
          const b = k * 6;
          const ex = Math.max(bb[b] - x, 0, x - bb[b + 3]), ey = Math.max(bb[b + 1] - y, 0, y - bb[b + 4]), ez = Math.max(bb[b + 2] - z, 0, z - bb[b + 5]);
          if (ex * ex + ey * ey + ez * ez >= best * best) continue;
          const d = primDist(list[k], x, y, z);
          if (d < best) { best = d; bk = k; }
        }
      }
      if (bk < 0) return Infinity;
      if (out) { const pr = list[bk]; out.kind = pr.kind || KIND_OF[pr.type]; out.id = pr.id != null ? pr.id : bk; out.dist = best; }
      return best;
    }
  };
}

export const WIND_SEASON = { winter: 1, autumn: 2, summer: 4, spring: 6 };
export const AIR_SEASON = { summer: 1.0, spring: 1.02, autumn: 1.03, winter: 1.065 };
const AIRD = { on: false, k: 1, ref: 1300, scale: 10100, season: null };

export function setSeason(name) {
  const k = AIR_SEASON[name];
  if (k == null) { AIRD.on = false; AIRD.k = 1; AIRD.season = null; return; }
  AIRD.on = true;
  AIRD.k = k;
  AIRD.season = name;
}

export function airDensity(y) {
  return AIRD.on ? RHO * AIRD.k * Math.exp(-((Number.isFinite(y) ? y : AIRD.ref) - AIRD.ref) / AIRD.scale) : RHO;
}

export function setWind(x, z) {
  WIND.x = Number.isFinite(x) ? x : 0;
  WIND.z = Number.isFinite(z) ? z : 0;
  WIND.speed = hyp(WIND.x, WIND.z);
  WIND.ux = WIND.speed > 0 ? WIND.x / WIND.speed : 0;
  WIND.uz = WIND.speed > 0 ? WIND.z / WIND.speed : 0;
}

export function getWind() {
  return { x: WIND.x, z: WIND.z, speed: WIND.speed };
}

const windGround = (terrain, x, z) => (typeof terrain.heightCoarse === 'function' ? terrain.heightCoarse(x, z) : terrain.getHeight(x, z));

function windBlock(terrain, x, y, z, ux, uz, ground) {
  const top = y - WIND.margin;
  let dp = 0, hp = ground;
  if (ground - top >= 0) return 0;
  for (let i = 0; i < WIND_RAY.length; i++) {
    const d = WIND_RAY[i];
    const h = windGround(terrain, x + ux * d, z + uz * d);
    if (h - top + WIND.sight * d >= 0) {
      let lo = dp, hi = d, hLo = hp, hHi = h;
      for (let k = 0; k < 3; k++) {
        const m = (lo + hi) / 2;
        const hm = windGround(terrain, x + ux * m, z + uz * m);
        if (hm - top + WIND.sight * m >= 0) { hi = m; hHi = hm; } else { lo = m; hLo = hm; }
      }
      const steep = clamp01((hHi - hLo) / (hi - lo) / WIND.steep);
      const r = hi / WIND.reach;
      return steep / (1 + r * r);
    }
    dp = d;
    hp = h;
  }
  return 0;
}

export const THERMAL = { peak: 3.0, cell: 380, cover: 0.05, edge: 0.45, face: 0.72, faceSpan: 0.24, floor: 0.4, base: 35, top: 520, fade: 380, sun: [0.52, 0.7, 0.49], season: { summer: 1, spring: 0.85, autumn: 0.5, winter: 0.2 } };
const LIFT = { ridge: 0, thermal: 0, total: 0 };
const SUN = new THREE.Vector3().fromArray(THERMAL.sun).normalize();

export function setThermalSun(dir) {
  if (dir && Number.isFinite(dir.x + dir.y + dir.z) && dir.y > 0.05) SUN.set(dir.x, dir.y, dir.z).normalize();
}

function thermalAt(terrain, x, z, agl) {
  if (!(agl > 0) || agl > THERMAL.top + THERMAL.fade) return 0;
  const k = THERMAL.season[AIRD.season] != null ? THERMAL.season[AIRD.season] : 0.7;
  const c = noise3(x / THERMAL.cell, 3.7, z / THERMAL.cell);
  const cell = smooth((c - THERMAL.cover) / THERMAL.edge);
  if (!(cell > 0)) return 0;
  const hx = windGround(terrain, x + 6, z) - windGround(terrain, x - 6, z), hz = windGround(terrain, x, z + 6) - windGround(terrain, x, z - 6);
  const il = 1 / Math.sqrt(hx * hx + 144 + hz * hz);
  const face = (-hx * SUN.x + 12 * SUN.y - hz * SUN.z) * il;
  const heat = THERMAL.floor + (1 - THERMAL.floor) * smooth((face - THERMAL.face) / THERMAL.faceSpan);
  const prof = smooth(agl / THERMAL.base) * (1 - smooth((agl - THERMAL.top) / THERMAL.fade));
  return THERMAL.peak * k * cell * heat * prof;
}

export function liftAt(terrain, x, y, z) {
  const v = windAt(terrain, x, y, z, tmp.va);
  LIFT.total = v.y;
  return LIFT;
}

export function windAt(terrain, x, y, z, out) {
  const o = out || new THREE.Vector3();
  WIND.lee = 0;
  LIFT.ridge = 0; LIFT.thermal = 0; LIFT.total = 0;
  if (!(WIND.speed > 0) || !terrain) return o.set(0, 0, 0);
  const ground = windGround(terrain, x, z);
  const ahead = windBlock(terrain, x, y, z, WIND.ux, WIND.uz, ground);
  const behind = windBlock(terrain, x, y, z, -WIND.ux, -WIND.uz, ground);
  const shear = WIND.low + (1 - WIND.low) * smooth(Math.max(0, y - ground) / WIND.lowAgl);
  const flat = shear * Math.max(0.2, 1 - WIND.block * ahead - WIND.shadow * behind);
  WIND.lee = behind;
  LIFT.ridge = WIND.speed * (WIND.up * ahead - WIND.down * behind);
  LIFT.thermal = thermalAt(terrain, x, z, y - ground) * (1 - 0.6 * behind);
  LIFT.total = LIFT.ridge + LIFT.thermal;
  return o.set(WIND.x * flat, LIFT.total, WIND.z * flat);
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const approach = (x, target, step) => (x < target ? Math.min(target, x + step) : Math.max(target, x - step));
const round2 = (x) => Math.round(x * 100) / 100;

function hash3(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440670441)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const a = hash3(xi, yi, zi), b = hash3(xi + 1, yi, zi), c = hash3(xi, yi + 1, zi), d = hash3(xi + 1, yi + 1, zi);
  const e = hash3(xi, yi, zi + 1), f = hash3(xi + 1, yi, zi + 1), g = hash3(xi, yi + 1, zi + 1), h = hash3(xi + 1, yi + 1, zi + 1);
  const x1 = a + (b - a) * u, x2 = c + (d - c) * u, x3 = e + (f - e) * u, x4 = g + (h - g) * u;
  const y1 = x1 + (x2 - x1) * v, y2 = x3 + (x4 - x3) * v;
  return (y1 + (y2 - y1) * w) * 2 - 1;
}

function wingParams(w, out) {
  const hi = w > WING_NORMAL;
  const t = hi ? (w - WING_NORMAL) / (1 - WING_NORMAL) : w / WING_NORMAL;
  const lo = hi ? 1 : 0;
  for (const key in WING) {
    const a = WING[key];
    out[key] = a[lo] + (a[lo + 1] - a[lo]) * t;
  }
  return out;
}

function aero(alpha, p, out) {
  if (alpha <= p.stall) {
    out.cl = p.cl0 + p.cla * alpha;
    out.cd = p.cd0 + p.k * out.cl * out.cl;
  } else {
    const clMax = p.cl0 + p.cla * p.stall;
    const e = alpha - p.stall;
    out.cl = clMax * Math.max(0.4, 1 - e * 2.6);
    out.cd = p.cd0 + p.k * clMax * clMax + e * 1.8;
  }
  return out;
}

export function coefficients(alpha, wing = WING_NORMAL) {
  const p = wingParams(clamp01(wing), {});
  const r = aero(alpha, p, { cl: 0, cd: 0 });
  return { cl: r.cl, cd: r.cd, area: p.area, stall: p.stall };
}

function freshTrack() {
  return {
    gamma: 0, gammaSet: false, stalled: false, stallTime: 0, dropDir: 1, deep: 0, spinning: false,
    tuckTime: 0, tuckMax: 0, climbing: false, lowY: 0, apexY: 0, entrySpeed: 0,
    cstall: 0, deepTime: 0, sym: 0, diff: 0, yaw: 0, turbRoll: 0, bankVel: 0, pitchVel: 0, prevSpeed: 0, slope: 0, lee: 0, stallRef: 0, proxT: null, ground: null, gx: 0, gz: 0, pops: 0, popMax: 0, exitY: null, glideHold: 0, holdY: 0, holdT: 0, started: false,
    obs: { list: null, x: 0, z: 0, t: -1 }
  };
}

export function createFlyer() {
  return {
    mode: 'ready',
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    heading: 0,
    alpha: ALPHA_TRIM,
    bank: 0,
    canopy: 0,
    canopyTime: 0,
    flare: 0,
    agl: 0,
    proximity: Infinity,
    glide: 0,
    time: 0,
    result: null,
    wing: WING_NORMAL,
    roll: 0,
    pitchBody: 0,
    yawBody: 0,
    flipPrep: 0,
    events: [],
    trick: null,
    stall: 0,
    spin: 0,
    gload: 1,
    turbulence: 0,
    airspeed: 0,
    brakeL: 0,
    brakeR: 0,
    riser: 0,
    crash: null,
    snag: null,
    near: null,
    nearInfo: { kind: '', id: -1, dist: Infinity },
    runup: null,
    drop: null,
    runout: null,
    start: null,
    deployLoss: 0,
    ahead: { t: -1, kind: '' },
    wind: new THREE.Vector3(),
    lift: 0,
    ridge: 0,
    thermal: 0,
    carve: 0,
    track: freshTrack()
  };
}

export function placeFlyer(f, x, y, z, heading) {
  f.mode = 'ready';
  f.pos.set(x, y, z);
  f.vel.set(0, 0, 0);
  f.heading = heading;
  f.alpha = ALPHA_TRIM;
  f.bank = 0;
  f.canopy = 0;
  f.canopyTime = 0;
  f.flare = 0;
  f.time = 0;
  f.result = null;
  f.wing = WING_NORMAL;
  f.roll = 0;
  f.pitchBody = 0;
  f.yawBody = 0;
  f.flipPrep = 0;
  if (f.events) f.events.length = 0; else f.events = [];
  f.trick = null;
  f.stall = 0;
  f.spin = 0;
  f.gload = 1;
  f.turbulence = 0;
  f.airspeed = 0;
  f.brakeL = 0;
  f.brakeR = 0;
  f.riser = 0;
  f.glide = 0;
  f.agl = 0;
  f.proximity = Infinity;
  f.crash = null;
  f.snag = null;
  f.near = null;
  f.runup = null;
  f.drop = null;
  f.runout = null;
  f.start = null;
  f.deployLoss = 0;
  if (f.ahead) { f.ahead.t = -1; f.ahead.kind = ''; } else f.ahead = { t: -1, kind: '' };
  if (f.wind) f.wind.set(0, 0, 0); else f.wind = new THREE.Vector3();
  f.lift = 0;
  f.ridge = 0;
  f.thermal = 0;
  f.carve = 0;
  f.track = freshTrack();
}

function emit(f, e) {
  if (!f.events) f.events = [];
  e.t = round2(f.time);
  f.events.push(e);
  if (f.events.length > MAX_EVENTS) f.events.splice(0, f.events.length - MAX_EVENTS);
}

export const RUNUP = { time: 0.85, speed: 5.0, max: 1.6, drop: 0.6, launch: 6.5, up: 2.0 };

export const SWOOP = { speed: 15, within: 8, low: 5 };

export const DROP = { speed: 4, dur: 1.6, lock: 0.5, wait: 30, trickWait: 2, agl: 500, clear: 250, reach: 700, look: 1500, bearings: 16 };

export function dropFlyer(f, x, y, z, heading, opts) {
  const o = opts || {};
  placeFlyer(f, x, y, z, heading);
  f.mode = 'wingsuit';
  f.track.exitY = y;
  f.track.glideHold = 0;
  f.track.started = false;
  f.drop = { t: 0, dur: DROP.dur, progress: 0, door: !!o.door, speed: Number.isFinite(o.speed) ? o.speed : DROP.speed, x, y, z };
  if (f.drop.door) { f.drop.t = -(Number.isFinite(o.wait) && o.wait > 0 ? o.wait : DROP.wait); return; }
  stepOff(f);
}

export function startAirborne(f, o) {
  const p = o || {};
  dropFlyer(f, p.x, p.y, p.z, Number.isFinite(p.heading) ? p.heading : 0, p);
}

function stepOff(f) {
  const d = f.drop;
  f.track.dropped = true;
  d.door = false;
  d.t = 0;
  f.vel.set(-Math.sin(f.heading) * d.speed, 0, -Math.cos(f.heading) * d.speed);
  emit(f, { type: 'drop', x: round2(f.pos.x), y: round2(f.pos.y), z: round2(f.pos.z), heading: round2(f.heading) });
}

function doorStep(f, input, h) {
  const d = f.drop;
  d.t += h;
  f.pos.set(d.x, d.y, d.z);
  f.vel.set(0, 0, 0);
  f.time = 0;
  const go = input && (input.open || (typeof input.wing === 'number' && input.wing > 0.9));
  if (go || d.t >= 0) stepOff(f);
}

export function dropSpot(terrain, x, z, opts) {
  const o = opts || {};
  const inside = (px, pz) => (typeof terrain.contains === 'function' ? terrain.contains(px, pz) : true);
  const g0 = terrain.getHeight(x, z);
  let heading = Number.isFinite(o.heading) ? o.heading : null;
  if (heading == null) {
    let best = Infinity;
    for (let i = 0; i < DROP.bearings; i++) {
      const h = (i / DROP.bearings) * TAU, dx = -Math.sin(h), dz = -Math.cos(h);
      let sum = 0, n = 0;
      for (let d = 100; d <= DROP.look; d += 100) {
        const px = x + dx * d, pz = z + dz * d;
        sum += inside(px, pz) ? terrain.getHeight(px, pz) : g0 + 3000;
        n++;
      }
      if (sum / n < best) { best = sum / n; heading = h; }
    }
  }
  const dx = -Math.sin(heading), dz = -Math.cos(heading);
  let y = g0 + (Number.isFinite(o.agl) ? o.agl : DROP.agl);
  for (let d = 50; d <= DROP.reach; d += 50) {
    const px = x + dx * d, pz = z + dz * d;
    if (inside(px, pz)) y = Math.max(y, terrain.getHeight(px, pz) + DROP.clear);
  }
  return { x, y: round2(y), z, heading: round2(heading), agl: round2(y - g0) };
}

export function jump(f, opts) {
  if (f.mode !== 'ready') return;
  f.mode = 'wingsuit';
  f.runout = null;
  f.start = null;
  if (!f.track) f.track = freshTrack();
  f.track.exitY = f.pos.y;
  f.track.glideHold = 0;
  f.track.started = false;
  if (opts && opts.runup) {
    f.vel.set(0, 0, 0);
    f.runup = { t: 0, dur: RUNUP.time, v: 0, dist: 0, ground: NaN, lift: 1 };
    emit(f, { type: 'jump', runup: true });
    return;
  }
  f.runup = null;
  f.vel.set(-Math.sin(f.heading) * RUNUP.launch, RUNUP.up, -Math.cos(f.heading) * RUNUP.launch);
  emit(f, { type: 'jump' });
}

function runupStep(f, terrain, h) {
  const r = f.runup;
  const fx = -Math.sin(f.heading), fz = -Math.cos(f.heading);
  if (!Number.isFinite(r.ground)) { r.ground = terrain.getHeight(f.pos.x, f.pos.z); r.lift = clamp(f.pos.y - r.ground, 0.5, 1.5); }
  r.t += h;
  const u = Math.min(1, r.t / r.dur);
  const sp = RUNUP.speed * u;
  const nx = f.pos.x + fx * sp * h, nz = f.pos.z + fz * sp * h;
  const g = terrain.getHeight(nx, nz);
  const ahead = terrain.getHeight(nx + fx * 0.3, nz + fz * 0.3);
  r.v = sp;
  if (r.t >= RUNUP.max || ahead < r.ground - RUNUP.drop || g < r.ground - RUNUP.drop * 0.5) {
    f.pos.set(nx, Math.max(f.pos.y, g + r.lift), nz);
    f.vel.set(fx * RUNUP.launch, RUNUP.up, fz * RUNUP.launch);
    emit(f, { type: 'launch', dist: round2(r.dist), t0: round2(r.t) });
    f.runup = null;
    return;
  }
  r.dist += sp * h;
  r.ground = Math.max(r.ground, g);
  f.pos.set(nx, g + r.lift, nz);
  f.vel.set(fx * sp, 0, fz * sp);
  f.agl = r.lift;
}

export function openCanopy(f) {
  if (f.mode !== 'wingsuit') return;
  f.mode = 'canopy';
  f.drop = null;
  f.flipPrep = 0;
  f.canopyTime = 0;
  f.trick = null;
  f.roll = 0;
  f.yawBody = 0;
  f.carve = 0;
  f.pitchBody = 0;
  f.spin = 0;
  f.stall = 0;
  f.brakeL = f.brakeR = f.riser = 0;
  f.track.bankVel = 0;
  f.track.turbRoll = 0;
  f.track.pitchVel = 0;
  f.track.cstall = 0;
  f.track.openG = 0;
  f.track.deepTime = 0;
  f.track.sym = 0;
  f.track.diff = 0;
  f.track.yaw = 0;
  f.track.gammaSet = false;
  f.track.prevSpeed = f.vel.length();
  emit(f, { type: 'canopy', speed: round2(f.vel.length()) });
}

function takePress(input, code) {
  if (!input) return false;
  if (typeof input.take === 'function') return !!input.take(code);
  if (input.pressed && typeof input.pressed.has === 'function' && input.pressed.has(code)) { input.pressed.delete(code); return true; }
  return false;
}

let TERR = null;

function flipRoom(f) {
  let c = Math.min(f.agl, f.proximity);
  if (TERR) for (const s of TRICKS.flipLook) { const px = f.pos.x + f.vel.x * s, pz = f.pos.z + f.vel.z * s; c = Math.min(c, f.pos.y + f.vel.y * s - TERR.getHeight(px, pz)); }
  return c;
}

export const TRICKS = { flipClear: 35, flipLook: [0.5, 1], prepRate: 16, prepFall: 6, prepPitch: 0.2, queue: 0.4, slowBelow: 25, slow: 1.3, flip: 1.0, backFlip: 1.1, spin: 0.9, carveBank: 0.78, carveKeep: 0.8, flipDip: 0.8, flipDrag: 0.3, backPop: 0.6, backPopEnd: 0.3, backDip: 0.85, backDrag: 1.5, spinDip: 0.5, spinDrag: 2.5 };

function readTricks(f, input) {
  const rl = takePress(input, 'RollLeft'), rr = takePress(input, 'RollRight');
  const ff = takePress(input, 'FlipFront'), fb = takePress(input, 'FlipBack');
  const sl = takePress(input, 'SpinLeft'), sr = takePress(input, 'SpinRight'), sp = takePress(input, 'Spin');
  const x = takePress(input, 'KeyX');
  if (f.mode !== 'wingsuit' || f.drop || (f.track.dropped && f.time < DROP.trickWait)) return;
  const tr = f.trick;
  if (x) {
    if (!tr && Math.abs(f.spin) < 0.6) startBackFly(f);
    else if (tr && tr.name === 'back-fly' && tr.phase === 'hold') { tr.phase = 'out'; tr.t = 0; }
  }
  let name = null, dir = 1;
  if (rl || rr) { name = 'barrel-roll'; dir = rr && !rl ? 1 : rl && !rr ? -1 : (f.bank >= 0 ? 1 : -1); }
  else if (ff || fb) name = ff ? 'front-flip' : 'back-flip';
  else if (sl || sr || sp) { name = 'flat-spin'; dir = sr && !sl ? 1 : sl && !sr ? -1 : (f.bank < -0.05 ? -1 : 1); }
  if (!name) return;
  if (!tr) { if (Math.abs(f.spin) < 0.6) startMove(f, name, dir, 1); }
  else if (tr.name !== 'back-fly' && tr.t >= tr.dur - TRICKS.queue) tr.queued = { name, dir };
}

function startMove(f, name, dir, chain) {
  if (name === 'front-flip' || name === 'back-flip') {
    const room = flipRoom(f);
    if (room < TRICKS.flipClear) { emit(f, { type: 'trick-blocked', name, clear: round2(room) }); if (f.trick && f.trick.queued) f.trick = null; return; }
  }
  f.flipPrep = 0;
  const slow = f.airspeed < TRICKS.slowBelow ? TRICKS.slow : 1;
  const dur = (name === 'barrel-roll' ? P.rollTime : name === 'front-flip' ? TRICKS.flip : name === 'back-flip' ? TRICKS.backFlip : TRICKS.spin) * slow;
  const T = f.track;
  const carve = name === 'barrel-roll' && (T.bankPeak || 0) > TRICKS.carveBank;
  if (carve) f.bank = (T.bankSign || 1) * Math.max(Math.abs(f.bank), T.bankPeak);
  const base = name === 'barrel-roll' ? f.roll : name === 'flat-spin' ? f.yawBody || 0 : f.pitchBody;
  f.trick = { name, dir, t: 0, dur, base, chain, queued: null, startBank: f.bank, startSpeed: f.airspeed, startHeading: f.heading, startY: f.pos.y, stalled: false, progress: 0, carve };
  const e = { type: 'trick-start', name, dir, chain, dur: round2(dur) };
  if (carve) e.carve = true;
  emit(f, e);
}

function finishMove(f, tr) {
  const qb = tr.carve || tr.name === 'flat-spin' ? 1 : clamp(1 - Math.max(0, Math.abs(tr.startBank) - 0.3) / 0.8, 0.4, 1);
  const qs = clamp((tr.startSpeed - 15) / 15, 0.3, 1);
  const e = { type: 'trick', name: tr.name, dir: tr.dir, quality: round2(qb * qs * (tr.stalled ? 0.5 : 1)), chain: tr.chain, speed: round2(tr.startSpeed), drop: round2(tr.startY - f.pos.y) };
  if (tr.carve) { let d = f.heading - tr.startHeading; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; e.carve = true; e.turned = Math.round(Math.abs(d) * 180 / Math.PI); }
  emit(f, e);
  if (tr.queued) startMove(f, tr.queued.name, tr.queued.dir, tr.chain + 1);
  else f.trick = null;
}

function startBackFly(f) {
  f.trick = { name: 'back-fly', dir: f.bank >= 0 ? 1 : -1, t: 0, dur: 0.55, base: f.roll, phase: 'in', hold: 0, stalled: false, progress: 0 };
  emit(f, { type: 'trick-start', name: 'back-fly', dir: f.trick.dir, chain: 1, dur: 0.55 });
}

function updateTrick(f, dt, out) {
  out.liftMul = 1;
  out.dragMul = 1;
  out.liftRoll = 0;
  const tr = f.trick;
  if (!tr) return out;
  if (f.stall > 0.3) tr.stalled = true;
  tr.t += dt;
  if (tr.name === 'barrel-roll') {
    const u = Math.min(1, tr.t / tr.dur);
    const ease = 0.5 * u + 0.5 * (u - Math.sin(TAU * u) / TAU);
    const ang = tr.dir * TAU * ease;
    const s = Math.sin(Math.PI * u);
    f.roll = tr.base + ang;
    tr.progress = u;
    out.liftMul = 1 - FEEL.rollDip * s;
    out.dragMul = 1 + 0.12 * s;
    out.liftRoll = ang;
    if (u >= 1) {
      f.roll = tr.base + tr.dir * TAU;
      finishMove(f, tr);
    }
    return out;
  }
  if (tr.name === 'front-flip' || tr.name === 'back-flip') {
    const u = Math.min(1, tr.t / tr.dur);
    const ease = 0.5 * u + 0.5 * (u - Math.sin(TAU * u) / TAU);
    const s = Math.sin(Math.PI * u);
    f.pitchBody = tr.base + (tr.name === 'front-flip' ? -TAU : TAU) * ease;
    tr.progress = u;
    if (tr.name === 'front-flip') {
      out.liftMul = 1 - TRICKS.flipDip * s;
      out.dragMul = 1 + TRICKS.flipDrag * s;
    } else {
      const k = TRICKS.backPopEnd;
      const pop = u < k ? Math.sin(Math.PI * u / k) : 0, dip = u >= k ? Math.sin(Math.PI * (u - k) / (1 - k)) : 0;
      out.liftMul = 1 + TRICKS.backPop * pop - TRICKS.backDip * dip;
      out.dragMul = 1 + TRICKS.backDrag * s;
    }
    if (u >= 1) {
      f.pitchBody = tr.base;
      finishMove(f, tr);
    }
    return out;
  }
  if (tr.name === 'flat-spin') {
    const u = Math.min(1, tr.t / tr.dur);
    const ease = 0.5 * u + 0.5 * (u - Math.sin(TAU * u) / TAU);
    const s = Math.sin(Math.PI * u);
    f.yawBody = tr.base + tr.dir * TAU * ease;
    tr.progress = u;
    out.liftMul = 1 - TRICKS.spinDip * s;
    out.dragMul = 1 + TRICKS.spinDrag * s;
    if (u >= 1) {
      f.yawBody = 0;
      finishMove(f, tr);
    }
    return out;
  }
  if (tr.name === 'back-fly') {
    if (tr.phase === 'in') {
      const u = Math.min(1, tr.t / tr.dur);
      const e = smooth(u);
      f.roll = tr.base + tr.dir * Math.PI * e;
      tr.progress = u * 0.25;
      out.liftMul = 1 - 0.4 * e - 0.25 * Math.sin(Math.PI * u);
      out.dragMul = 1 + 0.15 * e;
      if (u >= 1) { tr.phase = 'hold'; tr.t = 0; }
    } else if (tr.phase === 'hold') {
      tr.hold += dt;
      f.roll = tr.base + tr.dir * Math.PI;
      tr.progress = 0.25 + 0.5 * Math.min(1, tr.hold / 4);
      out.liftMul = 0.6;
      out.dragMul = 1.15;
      if (tr.hold > 20) { tr.phase = 'out'; tr.t = 0; }
    } else {
      const u = Math.min(1, tr.t / tr.dur);
      const e = smooth(u);
      f.roll = tr.base + tr.dir * Math.PI * (1 + e);
      tr.progress = 0.75 + 0.25 * u;
      out.liftMul = 0.6 + 0.4 * e - 0.25 * Math.sin(Math.PI * u);
      out.dragMul = 1.15 - 0.15 * e;
      if (u >= 1) {
        f.roll = tr.base + tr.dir * TAU;
        emit(f, { type: 'trick', name: 'back-fly', dir: tr.dir, quality: round2(clamp(tr.hold / 4, 0.2, 1) * (tr.stalled ? 0.5 : 1)), duration: round2(tr.hold), speed: round2(f.airspeed) });
        f.trick = null;
      }
    }
  }
  return out;
}

function turbulence(f) {
  const T = f.track;
  const near = clamp01(1 - (T.proxT != null ? T.proxT : f.proximity) / 45);
  let I = near * near * (0.35 + 0.65 * clamp01(T.slope / 1.5)) * smooth((f.time - 2) / 2) * clamp01(f.airspeed / 40);
  if (T.lee > 0) I = Math.max(I, 0.45 * T.lee * clamp01(WIND.speed / 6) * smooth((f.time - 2) / 2));
  f.turbulence = I;
  return I;
}

function wingsuitStep(f, input, dt) {
  const T = f.track;
  const wingTarget = clamp01(input && typeof input.wing === 'number' ? input.wing : WING_NORMAL);
  f.wing += clamp((wingTarget - f.wing) * Math.min(1, dt * FEEL.wingRate), -dt * FEEL.wingMax, dt * FEEL.wingMax);
  const p = wingParams(f.wing, P);
  if (p.stall < T.stallRef && !T.stalled) f.alpha = Math.min(f.alpha, Math.max(p.stall - 0.02, f.alpha - (T.stallRef - p.stall)));
  T.stallRef = p.stall;
  const va = tmp.va.copy(f.vel).sub(AIR);
  const v = va.length();
  f.airspeed = v;
  const vHat = tmp.vHat;
  if (v < 0.5) vHat.set(-Math.sin(f.heading), 0, -Math.cos(f.heading));
  else vHat.copy(va).divideScalar(v);
  const gamma = Math.asin(clamp(vHat.y, -1, 1));
  const dGamma = T.gammaSet ? gamma - T.gamma : 0;
  T.gamma = gamma;
  T.gammaSet = true;

  const ctl = f.drop ? smooth((f.drop.t - DROP.lock) / (f.drop.dur - DROP.lock)) : 1;
  const pitch = clamp((input && input.pitch) || 0, -1, 1) * ctl;
  const rollIn = clamp((input && input.roll) || 0, -1, 1) * ctl;
  const aMax = p.stall - 0.02;
  const aDive = p.dive - FEEL.push * smooth((gamma - FEEL.pushFrom) / FEEL.pushSpan);
  const trim = Math.min(aMax - 0.04, p.trim + FEEL.hold * clamp((v - p.cruise) / p.cruise, 0, FEEL.holdMax));
  let ac = pitch >= 0 ? trim + (aMax - trim) * pitch : trim + (trim - aDive) * pitch;
  if (!T.started && f.time < FEEL.exitEnd && pitch > FEEL.exitPitch && !f.trick) ac = Math.max(ac, Math.min(aMax, trim + FEEL.exitK * (p.glideAngle - gamma)));
  if (!f.trick || f.trick.carve) {
    const cb = Math.max(0.3, Math.cos(f.bank * FEEL.tilt));
    const pull = (1 / cb - 1) * FEEL.pull * (p.cl0 + p.cla * ac) / p.cla;
    if (ac < aMax) ac = Math.min(aMax, ac + pull);
  }
  const q = 0.5 * (AIRD.on ? airDensity(f.pos.y) : RHO) * v * v;
  const qS = q * p.area;
  if (qS > 1) {
    const aLim = (p.maxG * WEIGHT / qS - p.cl0) / p.cla;
    if (ac > aLim) ac = Math.max(aDive, aLim);
  }
  const lag = smooth((f.time - 1) / 2) * (f.trick ? 0.3 : FEEL.lag);
  f.alpha += (ac - f.alpha) * Math.min(1, dt * FEEL.alphaRate) - clamp(dGamma, -dt * 2, dt * 2) * lag;
  f.alpha = clamp(f.alpha, -0.25, 1.0);
  if (pitch <= 0.5 && !T.stalled && f.alpha > p.stall) f.alpha = p.stall;

  const depth = clamp01((f.alpha - p.stall) / 0.15);
  f.stall = depth;
  if (!T.stalled && f.alpha > p.stall + 0.01 && f.time > 1.5) {
    T.stalled = true;
    T.stallTime = 0;
    T.dropDir = Math.abs(f.bank) > 0.08 ? Math.sign(f.bank) : (hash3(Math.floor(f.pos.x), Math.floor(f.pos.z), 7) > 0.5 ? 1 : -1);
    emit(f, { type: 'stall', dir: T.dropDir, speed: round2(v) });
  }
  if (T.stalled) {
    T.stallTime += dt;
    if (f.alpha < p.stall - 0.02) {
      T.stalled = false;
      if (T.spinning) { T.spinning = false; emit(f, { type: 'recover', speed: round2(v) }); }
    }
  }

  const I = turbulence(f);
  const n1 = I > 0 ? noise3(f.pos.x / 11, f.pos.y / 11, f.pos.z / 11) : 0;
  const n2 = I > 0 ? noise3(f.pos.x / 11 + 31.7, f.pos.y / 11, f.pos.z / 11 - 12.3) : 0;
  const n3 = I > 0 ? noise3(f.pos.x / 11 - 57.1, f.pos.y / 11 + 9.4, f.pos.z / 11) : 0;

  const authority = 1 - 0.7 * depth;
  const rollRate = p.rollRate * clamp(v / 30, 0.5, 1.15) * authority;
  let base = f.bank - T.turbRoll;
  const hold = f.trick && f.trick.carve;
  if (!hold && f.trick && f.trick.name !== 'back-fly') base -= base * Math.min(1, dt * 1.5);
  else if (!hold) base += clamp((rollIn * FEEL.bankMax - base) * FEEL.bankGain, -rollRate, rollRate) * dt;
  if (T.stalled) base += T.dropDir * (0.7 + 1.5 * depth) * dt;
  base = clamp(base, -1.35, 1.35);
  T.bankPeak = Math.max(Math.abs(base), (T.bankPeak || 0) - dt * 2);
  if (Math.abs(base) > 0.3) T.bankSign = Math.sign(base);
  T.turbRoll = n2 * I * 0.07;
  f.bank = base + T.turbRoll;

  if (depth > 0.35) T.deep += dt; else T.deep = Math.max(0, T.deep - dt * 2);
  if (T.stalled && T.deep > 0.5) {
    f.spin = clamp(f.spin + T.dropDir * 2.5 * dt, -2.8, 2.8);
    if (!T.spinning && Math.abs(f.spin) > 1.2) { T.spinning = true; emit(f, { type: 'spin', dir: T.dropDir, speed: round2(v) }); }
  } else {
    f.spin = approach(f.spin, 0, dt * 2.2);
    if (T.spinning && !T.stalled && Math.abs(f.spin) < 0.2) { T.spinning = false; emit(f, { type: 'recover', speed: round2(v) }); }
  }

  const tk = updateTrick(f, dt, TRICK);
  if (!f.trick) {
    if (Math.abs(f.spin) > 0.01) f.roll += f.spin * dt;
    else {
      const level = Math.round(f.roll / TAU) * TAU;
      if (f.roll !== level) f.roll = approach(f.roll, level, dt * 2.5);
    }
  }

  p.k *= 1 - FEEL.kFast * smooth((v - FEEL.kFrom) / FEEL.kSpan);
  aero(f.alpha + n3 * I * 0.02, p, A);
  const spinAmt = Math.abs(f.spin) / 2.8;
  const cl = A.cl * (1 - 0.35 * spinAmt) * tk.liftMul;
  const brake = p.brake > 0 ? p.brake * smooth((v - FEEL.brakeFrom) / FEEL.brakeSpan) * clamp01((aMax - f.alpha) / Math.max(0.05, aMax - p.trim)) : 0;
  const cd = (A.cd + 0.25 * spinAmt) * tk.dragMul;
  const Db = Math.min(qS * brake, FEEL.brakeG * WEIGHT) * tk.dragMul;
  const liftUp = tmp.liftUp.copy(UP).addScaledVector(vHat, -vHat.y);
  if (liftUp.lengthSq() < 1e-6) liftUp.set(Math.sin(f.heading), 0, Math.cos(f.heading));
  liftUp.normalize();
  const right = tmp.right.crossVectors(vHat, liftUp).normalize();
  const phi = f.bank * FEEL.tilt + tk.liftRoll * FEEL.rollLift;
  const lift = tmp.lift.copy(liftUp).multiplyScalar(Math.cos(phi)).addScaledVector(right, Math.sin(phi));
  const Lm = clamp(qS * cl, -FEEL.pushG * WEIGHT, p.maxG * FEEL.gOver * WEIGHT);
  const force = tmp.aero.copy(lift).multiplyScalar(Lm).addScaledVector(vHat, -qS * cd - Db);
  let carve = 0;
  if ((!f.trick || f.trick.carve) && v > 1) {
    carve = qS * p.carve * Math.sin(f.bank) * authority * (1 - spinAmt) * (f.trick ? TRICKS.carveKeep : 1);
    const room = Math.max(0, FEEL.gCap * WEIGHT - Math.abs(Lm * Math.sin(phi)));
    if (Math.abs(carve) > room) carve = Math.sign(carve) * room;
    force.addScaledVector(right, carve).addScaledVector(vHat, -Math.abs(carve) * FEEL.carveDrag);
  }
  f.carve = carve / WEIGHT;
  const fa = force.length();
  if (fa > FEEL.gTotal * WEIGHT) force.multiplyScalar(FEEL.gTotal * WEIGHT / fa);
  f.gload = force.length() / WEIGHT;
  force.y += n1 * I * MASS * 2.2 - WEIGHT;
  f.vel.addScaledVector(force, dt / MASS);
  if (Math.abs(f.spin) > 0.01) f.vel.applyAxisAngle(UP, -f.spin * 0.35 * dt);
  if (hyp(f.vel.x, f.vel.z) > 1) f.heading = Math.atan2(-f.vel.x, -f.vel.z);

  const prepT = input && !f.trick && !f.drop ? (input.flipPrep === 'FlipFront' ? -1 : input.flipPrep === 'FlipBack' ? 1 : 0) : 0;
  f.flipPrep = approach(f.flipPrep || 0, prepT, dt * (prepT !== 0 ? TRICKS.prepRate : TRICKS.prepFall));
  let pb = f.flipPrep * TRICKS.prepPitch;
  if (f.wing < 0.45) pb -= (0.45 - f.wing) * 0.55;
  pb += depth * 0.12;
  if (!f.trick || (f.trick.name !== 'front-flip' && f.trick.name !== 'back-flip')) f.pitchBody += (pb - f.pitchBody) * Math.min(1, dt * (Math.abs(f.flipPrep) > 0.01 ? 20 : 4));

  if (f.wing < 0.25 && v > 63.9 && f.vel.y < 0) { T.tuckTime += dt; T.tuckMax = Math.max(T.tuckMax, v); }
  else if (T.tuckTime > 0) {
    if (T.tuckTime >= 1.2) emit(f, { type: 'trick', name: 'tuck-dive', dir: 0, quality: round2(clamp((T.tuckMax - 64) / 16, 0.1, 1)), duration: round2(T.tuckTime), speed: round2(T.tuckMax) });
    T.tuckTime = 0;
    T.tuckMax = 0;
  }

  const vy = f.vel.y;
  if (T.climbing) {
    T.apexY = Math.max(T.apexY, f.pos.y);
    if (vy < -0.3) {
      const gain = T.apexY - T.lowY;
      T.climbing = false;
      if (gain >= 4) emit(f, { type: 'trick', name: 'flare-climb', dir: 0, quality: round2(clamp(gain / 50, 0.1, 1)), gain: round2(gain), speed: round2(T.entrySpeed) });
      T.lowY = f.pos.y;
    }
  } else if (vy <= 0) { T.lowY = f.pos.y; T.entrySpeed = f.vel.length(); }
  else if (vy > 0.8 && f.time > 3 && T.entrySpeed > 40) { T.climbing = true; T.apexY = f.pos.y; }
}

function canopyStep(f, input, dt) {
  const T = f.track;
  const C = CANOPY;
  f.canopyTime += dt;
  const was = f.canopy;
  f.canopy = Math.min(1, f.canopyTime / C.inflate);
  const open = smooth(f.canopy);
  const pitch = clamp((input && input.pitch) || 0, -1, 1);
  const rollIn = clamp((input && input.roll) || 0, -1, 1);
  const bRate = pitch > T.sym ? C.brakeRate + (C.lateRate - C.brakeRate) * smooth(1 - f.agl / C.lateAgl) : C.brakeRate;
  T.sym = approach(T.sym, Math.max(0, pitch), dt * bRate);
  const unstow = smooth((f.canopyTime - C.inflate * C.unstowAt) / C.unstow);
  T.diff = approach(T.diff, rollIn * unstow, dt * C.toggleRate);
  f.brakeL = clamp01(Math.max(T.sym, -T.diff));
  f.brakeR = clamp01(Math.max(T.sym, T.diff));
  f.riser = approach(f.riser, Math.max(0, -pitch), dt * C.riserRate);
  const b = (f.brakeL + f.brakeR) / 2, d = f.brakeR - f.brakeL;
  f.flare = T.sym;
  if (f.riser > 0.6 && f.canopy >= 1) { T.swoopPeak = Math.max(T.swoopPeak || 0, f.airspeed || 0); T.swoopAt = f.canopyTime; }
  if (f.agl < SWOOP.low && T.lowX == null) { T.lowX = f.pos.x; T.lowZ = f.pos.z; T.lowT = f.canopyTime; }
  const va = tmp.va.copy(f.vel).sub(AIR);
  const v = va.length();
  f.airspeed = v;
  const vHat = tmp.vHat;
  if (v < 0.5) vHat.set(-Math.sin(f.heading), 0, -Math.cos(f.heading));
  else vHat.copy(va).divideScalar(v);
  const gamma = Math.asin(clamp(vHat.y, -1, 1));
  const gRate = T.gammaSet ? (gamma - T.gamma) / dt : 0;
  T.gamma = gamma;
  T.gammaSet = true;
  if (b > 0.9) T.deepTime += dt; else if (b < 0.7) T.deepTime = 0;
  if (T.deepTime > C.stallHold && v < C.stallSpeed && f.canopy >= 1) T.cstall = Math.min(1, T.cstall + dt * C.stallRate);
  else T.cstall = Math.max(0, T.cstall - dt * 1.2);
  f.stall = T.cstall;
  const cl = (C.cl + C.clBrake * b - C.clRiser * f.riser - C.damp * clamp(gRate, -0.5, 0.5) * open) * (1 - 0.5 * T.cstall);
  const cd = C.cd + C.cdBrake * b * b - C.cdRiser * f.riser + C.cdTurn * Math.abs(d) + 0.3 * T.cstall;
  const q = 0.5 * (AIRD.on ? airDensity(f.pos.y) : RHO) * v * v;
  let L = q * C.area * cl * open * open * open;
  if (b > 0.2) L = Math.min(L, WEIGHT * (1 + (C.flareCap - 1) * Math.min(1, (b - 0.2) / 0.3)));
  const ease = smooth((f.canopyTime - C.inflate) / OPEN_EASE);
  if (ease < 1) { const lim = WEIGHT * Math.max(0, -vHat.y) * 0.9 + WEIGHT * 0.25; if (L > lim) L = lim + (L - lim) * ease; }
  const D = q * (C.area * (cd * open * open + OPEN_DRAG * open * (1 - smooth((f.canopyTime - C.inflate) / OPEN_DRAG_T))) + C.pilot);
  const omegaT = C.turn * d * clamp(v / 11, 0.4, 1.2) * (1 - 0.45 * b) * open * (C.lowTurn + (1 - C.lowTurn) * smooth((f.agl - C.lowFrom) / C.lowSpan));
  T.yaw = (T.yaw || 0) + (omegaT - (T.yaw || 0)) * (1 - Math.exp(-dt / C.yawLag));
  const omega = T.yaw;
  const phi = clamp(Math.atan(v * omega / G), -C.bankMax, C.bankMax);
  const liftUp = tmp.liftUp.copy(UP).addScaledVector(vHat, -vHat.y);
  if (liftUp.lengthSq() < 1e-6) liftUp.set(Math.sin(f.heading), 0, Math.cos(f.heading));
  liftUp.normalize();
  const force = tmp.aero.copy(liftUp).multiplyScalar(L * Math.cos(phi)).addScaledVector(vHat, -D);
  const I = turbulence(f);
  if (I > 0) force.y += noise3(f.pos.x / 9, f.pos.y / 9, f.pos.z / 9) * I * MASS * 0.8;
  {
    const a = force.length() / MASS;
    const cap = Math.min(3.5 * G * (1 + 2 * ease), C.gMax * G);
    if (a > cap) force.multiplyScalar(cap / a);
  }
  f.gload = force.length() / WEIGHT;
  if (ease < 1) T.openG = Math.max(T.openG || 0, f.gload);
  if (was < 1 && f.canopy >= 1) emit(f, { type: 'opened', g: round2(T.openG || f.gload), speed: round2(v) });
  force.y -= WEIGHT;
  f.vel.addScaledVector(force, dt / MASS);
  if (omega !== 0) f.vel.sub(AIR).applyAxisAngle(UP, -omega * dt).add(AIR);
  const hx = f.vel.x - AIR.x, hz = f.vel.z - AIR.z;
  if (hyp(hx, hz) > 0.5) f.heading = Math.atan2(-hx, -hz);
  else f.heading -= omega * dt;
  const bk = 5 + 7 * smooth((f.canopyTime - C.inflate) / C.openSettle);
  T.bankVel += ((phi - f.bank) * bk - T.bankVel * (3.2 + 0.8 * bk / 12)) * dt;
  f.bank += T.bankVel * dt;
  const v2 = f.vel.length();
  const aLong = (v2 - T.prevSpeed) / dt;
  T.prevSpeed = v2;
  const pbT = clamp(-aLong * 0.06, -0.45, 0.45);
  T.pitchVel += ((pbT - f.pitchBody) * 12 - T.pitchVel * 3.5) * dt;
  f.pitchBody += T.pitchVel * dt;
  f.alpha = ALPHA_TRIM;
}

function normalAt(terrain, x, z, out) {
  const hx = terrain.getHeight(x + 1, z) - terrain.getHeight(x - 1, z);
  const hz = terrain.getHeight(x, z + 1) - terrain.getHeight(x, z - 1);
  return out.set(-hx / 2, 1, -hz / 2).normalize();
}

function bodyQuat(f, out) {
  const h = f.heading || 0;
  if (f.mode === 'canopy' || f.mode === 'landed') return out.setFromAxisAngle(UP, h).multiply(tmp.q2.setFromAxisAngle(AX_X, Math.PI / 2));
  const fwd = tmp.dir, up = tmp.up2, right = tmp.side;
  const v = f.vel.length();
  if (v > 1) fwd.copy(f.vel).divideScalar(v); else fwd.set(-Math.sin(h), 0, -Math.cos(h));
  up.set(0, 1, 0).addScaledVector(fwd, -fwd.y);
  if (up.lengthSq() < 1e-6) up.set(Math.sin(h), 0, Math.cos(h));
  up.normalize();
  right.crossVectors(fwd, up).normalize();
  const body = tmp.nb.copy(fwd).applyAxisAngle(right, (f.alpha || 0) * 0.6 + (f.pitchBody || 0));
  const bodyUp = tmp.ya.crossVectors(right, body).normalize().applyAxisAngle(body, (f.bank || 0) + (f.roll || 0));
  const rRight = tmp.za.crossVectors(body, bodyUp).normalize();
  tmp.m.makeBasis(rRight, bodyUp, body.negate());
  return out.setFromRotationMatrix(tmp.m);
}

function restQuat(q, n, out) {
  const y = tmp.ya.copy(AX_Y).applyQuaternion(q);
  const z = tmp.za.copy(AX_Z).applyQuaternion(q);
  const s = y.dot(n) >= 0 ? 1 : -1;
  y.copy(n).multiplyScalar(s);
  z.addScaledVector(y, -z.dot(y));
  if (z.lengthSq() < 0.01) z.set(1, 0, 0).addScaledVector(y, -y.x);
  z.normalize();
  const x = tmp.ax.crossVectors(y, z).normalize();
  tmp.m.makeBasis(x, y, z);
  return out.setFromRotationMatrix(tmp.m);
}

function bodyExtent(q, n) {
  const z = tmp.za.copy(AX_Z).applyQuaternion(q);
  return BODY_R + BODY_EXT * Math.abs(z.dot(n));
}

const clockOf = (f) => f.time + (f.crash ? f.crash.age : 0) + (f.snag ? f.snag.age : 0);

function nearObstacles(f) {
  if (!obstacleQuery || !(f.agl < OBS_AGL)) return null;
  const o = f.track.obs || (f.track.obs = { list: null, x: 0, z: 0, t: -1 });
  const now = clockOf(f);
  const dx = f.pos.x - o.x, dz = f.pos.z - o.z;
  if (!o.list || dx * dx + dz * dz > OBS_MOVE * OBS_MOVE || Math.abs(now - o.t) > OBS_AGE) {
    let list = null;
    try { list = obstacleQuery(f.pos.x, f.pos.z, OBS_R); } catch (_) { list = null; }
    o.list = Array.isArray(list) ? list : [];
    o.x = f.pos.x;
    o.z = f.pos.z;
    o.t = now;
  }
  return o.list;
}

const isBroad = (tr) => (tr.kind ? tr.kind === 'broadleaf' : tr.radius / tr.height > 0.3);

function crownRadius(tr, y) {
  const H = tr.height, R = tr.radius;
  if (!(H > 0) || !(R > 0)) return -1;
  const hy = (y - tr.y) / H;
  if (hy < 0 || hy > 1) return -1;
  if (isBroad(tr)) {
    const u = (hy - 0.56) / 0.37;
    return Math.abs(u) >= 1 ? -1 : R * Math.sqrt(1 - u * u);
  }
  if (hy < 0.06) return -1;
  return R * Math.pow((1 - hy) / 0.94, 0.9);
}

const trunkRadius = (tr) => (tr.trunk > 0 ? tr.trunk : Math.max(0.15, 0.013 * tr.height));
const trunkTop = (tr) => tr.y + tr.height * (isBroad(tr) ? 0.6 : 0.85);

function treeHit(tr, x, y, z, pad, crownK) {
  if (y < tr.y - 0.5 || y > tr.y + tr.height + pad) return 0;
  const d = hyp(x - tr.x, z - tr.z);
  if (d > tr.radius + trunkRadius(tr) + pad + 0.5) return 0;
  if (y <= trunkTop(tr) && d < trunkRadius(tr) + pad) return 2;
  const cr = crownRadius(tr, y);
  if (cr > 0 && d < cr * crownK + pad * 0.5) return 1;
  return 0;
}

const treeInfo = (tr) => ({ x: tr.x, y: tr.y, z: tr.z, height: tr.height, radius: tr.radius, kind: tr.kind || (isBroad(tr) ? 'broadleaf' : 'conifer'), trunk: trunkRadius(tr) });

function startCrash(f, terrain, reason, surface, point, normal, vin, body) {
  const speed = vin.length();
  const hs = hyp(vin.x, vin.z), vs = -vin.y;
  const quat = bodyQuat(f, new THREE.Quaternion());
  const from = f.mode;
  f.mode = 'crashed';
  f.result = { ok: false, speed, vs: round2(vs), sink: round2(vs), hs: round2(hs), reason };
  if (reason === 'out') f.result.out = true;
  const c = {
    reason, surface, from, t: f.time, age: 0, point: point.clone(), normal: normal.clone(), speed: round2(speed),
    quat, omega: new THREE.Vector3(), spin: 0, bounces: 0, rest: false, restAt: null, still: 0, settled: false, travel: 0, wall: 0, wallN: new THREE.Vector3(),
    onColl: false, supN: new THREE.Vector3(0, 1, 0)
  };
  if (surface !== 'tree' && normal.y < 0.6) { c.wall = 0.45; c.wallN.set(normal.x, 0, normal.z).normalize(); }
  f.crash = c;
  f.near = null;
  emit(f, { type: 'crash', reason, speed: round2(speed), surface, x: round2(point.x), y: round2(point.y), z: round2(point.z), nx: round2(normal.x), ny: round2(normal.y), nz: round2(normal.z) });
  f.trick = null;
  f.spin = 0;
  f.stall = 0;
  f.gload = 1;
  f.glide = 0;
  f.turbulence = 0;
  f.flare = 0;
  f.brakeL = f.brakeR = f.riser = 0;
  if (reason === 'out') {
    f.vel.set(0, 0, 0);
    c.rest = true;
    c.settled = true;
    c.restAt = 0;
    return;
  }
  const n = normal;
  const vn = vin.dot(n);
  const vt = tmp.vt.copy(vin).addScaledVector(n, -vn);
  const hard = Math.max(0, -vn);
  const steep = surface === 'tree' ? 0 : smooth((0.75 - n.y) / 0.45);
  let tm = vt.length();
  let out;
  if (surface === 'tree') {
    out = Math.min(hard * 0.15, 2.5);
    tm = Math.min(tm * 0.3, 7);
  } else {
    const e = 0.3 - 0.24 * steep;
    out = Math.min(hard * e, 5.5 * (1 - steep) * (1 - steep) + 0.4);
    tm = Math.min((tm - Math.min(tm, MU * (1 + e) * hard)) * 0.6, 11);
  }
  if (vt.lengthSq() > 1e-6) vt.setLength(tm); else vt.set(0, 0, 0);
  f.vel.copy(vt).addScaledVector(n, out);
  const om = c.omega.crossVectors(n, vt).multiplyScalar(1 / ROLL_R);
  const side = hash3(Math.floor(point.x * 3), Math.floor(point.y * 3), Math.floor(point.z * 3)) > 0.5 ? 1 : -1;
  const sgn = Math.abs(f.bank + f.roll) > 0.2 ? Math.sign(f.bank + f.roll) : side;
  if (tm > 0.5) om.addScaledVector(vt, (sgn * (1.6 + 0.05 * speed)) / tm);
  else om.addScaledVector(n, sgn * (1.5 + 0.04 * speed));
  om.addScaledVector(tmp.ax.copy(AX_X).applyQuaternion(quat), Math.min(6, 0.2 * hard));
  if (om.length() > SPIN_MAX) om.setLength(SPIN_MAX);
  c.spin = round2(om.length());
  const ext = bodyExtent(quat, n);
  if (body) f.pos.copy(body).addScaledVector(n, 0.02);
  else f.pos.copy(point).addScaledVector(n, ext + 0.02);
  if (surface !== 'tree') {
    const g = terrain.getHeight(f.pos.x, f.pos.z);
    f.agl = f.pos.y - g;
  }
  f.proximity = Math.min(f.agl, ext);
}

function tumbleObstacles(f, dt) {
  const list = nearObstacles(f);
  if (!list || !list.length) return;
  const p = f.pos;
  for (let i = 0; i < list.length; i++) {
    const tr = list[i];
    const hit = treeHit(tr, p.x, p.y, p.z, 0.2, 0.9);
    if (hit === 1) {
      const k = Math.exp(-2.4 * dt);
      f.vel.multiplyScalar(k);
      f.crash.omega.multiplyScalar(Math.exp(-1.2 * dt));
    } else if (hit === 2) {
      const dx = p.x - tr.x, dz = p.z - tr.z, d = hyp(dx, dz) || 1;
      const nx = dx / d, nz = dz / d;
      const r = trunkRadius(tr) + 0.2;
      p.x = tr.x + nx * r;
      p.z = tr.z + nz * r;
      const vn = f.vel.x * nx + f.vel.z * nz;
      if (vn < 0) {
        f.vel.x -= 1.2 * vn * nx;
        f.vel.z -= 1.2 * vn * nz;
        f.vel.x *= 0.6;
        f.vel.z *= 0.6;
        if (-vn > 2) {
          f.crash.bounces++;
          emit(f, { type: 'bounce', x: round2(p.x), y: round2(p.y), z: round2(p.z), nx: round2(nx), ny: 0, nz: round2(nz), speed: round2(-vn), surface: 'tree' });
        }
      }
    }
  }
}

function tumbleStep(f, terrain, dt) {
  const c = f.crash;
  c.age += dt;
  const v = f.vel, p = f.pos, q = c.quat, om = c.omega;
  if (c.rest) {
    if (!c.settled) {
      const n = c.onColl ? tmp.n.copy(c.supN) : normalAt(terrain, p.x, p.z, tmp.n);
      const target = restQuat(q, n, tmp.q);
      const ang = q.angleTo(target);
      q.slerp(target, Math.min(1, dt * 5));
      let drop = 0;
      if (!c.onColl) {
        const g = terrain.getHeight(p.x, p.z);
        const ext = bodyExtent(q, n);
        const want = g + Math.min(2.5, ext / Math.max(n.y, 0.2));
        const floor = g + Math.min(1.2, ext / Math.max(n.y, 0.6)) + 0.4;
        if (n.y > 0.5 && p.y < want) p.y += (want - p.y) * Math.min(1, dt * 5);
        else if (p.y > floor && c.surface !== 'tree' && !c.tree) { drop = p.y - floor; p.y -= drop * Math.min(1, dt * 5); }
      }
      if (ang < 0.01 && drop < 0.05) c.settled = true;
    }
    return;
  }
  v.y -= G * dt;
  const sp = v.length();
  if (sp > 0) v.multiplyScalar(1 / (1 + K_AIR * sp * dt));
  tumbleObstacles(f, dt);
  const w = om.length();
  if (w > 1e-4) {
    tmp.ax.copy(om).divideScalar(w);
    q.premultiply(tmp.q2.setFromAxisAngle(tmp.ax, w * dt)).normalize();
  }
  const dist = v.length() * dt;
  const nSub = Math.max(1, Math.ceil(dist / 0.1));
  const h = dt / nSub;
  let contact = false, steep = 0, sheer = false;
  const n = tmp.n, sn = tmp.sn;
  for (let s = 0; s < nSub; s++) {
    const sx = p.x, sy = p.y, sz = p.z;
    p.addScaledVector(v, h);
    c.travel += v.length() * h;
    const g = terrain.getHeight(p.x, p.z);
    normalAt(terrain, p.x, p.z, n);
    const ext = bodyExtent(q, n);
    const cv = Math.min(2.5, ext / Math.max(n.y, 0.2));
    const gap = p.y - g - cv;
    if (gap * Math.max(n.y, 0.02) < 0.08) {
      contact = true;
      steep = smooth((0.75 - n.y) / 0.45);
      sn.copy(n);
      c.onColl = false;
      if (steep > 0.5 && n.y >= SLIDE_NY) { c.wall = 0.45; c.wallN.set(n.x, 0, n.z).normalize(); }
    }
    if (gap < 0) {
      p.addScaledVector(n, -gap * Math.max(n.y, 0.2));
      const g2 = terrain.getHeight(p.x, p.z);
      if (p.y < g2 + cv * 0.5) p.y = g2 + cv * 0.5;
      const vn = v.dot(n);
      if (vn < 0) {
        const hard = -vn;
        const vt = tmp.vt.copy(v).addScaledVector(n, -vn);
        const e = hard > 2.5 ? (0.32 - 0.26 * steep) * Math.pow(0.7, c.bounces) : 0;
        const out = Math.min(hard * e, 5 * (1 - steep) * (1 - steep) + 0.3);
        const tm = vt.length();
        const fr = Math.min(tm, MU * (1 + e) * hard);
        if (tm > 1e-6) vt.multiplyScalar((tm - fr) / tm);
        v.copy(vt).addScaledVector(n, out);
        if (hard > 2) {
          c.bounces++;
          tmp.ax.crossVectors(n, vt).multiplyScalar(1 / ROLL_R);
          om.lerp(tmp.ax, 0.55);
          if (om.length() > SPIN_MAX) om.setLength(SPIN_MAX);
          emit(f, { type: 'bounce', x: round2(p.x), y: round2(g), z: round2(p.z), nx: round2(n.x), ny: round2(n.y), nz: round2(n.z), speed: round2(hard), surface: 'terrain' });
        }
      }
    }
    if (provList.length && hitAll(sx, sy, sz, p.x, p.y, p.z, TUMBLE_HIT, HIT2, true)) {
      const cn = tmp.cn.set(HIT2.nx, HIT2.ny, HIT2.nz);
      const ht = HIT2.t;
      p.set(sx + (p.x - sx) * ht + cn.x * 0.005, sy + (p.y - sy) * ht + cn.y * 0.005, sz + (p.z - sz) * ht + cn.z * 0.005);
      const st = smooth((0.75 - cn.y) / 0.45);
      const vn = v.dot(cn);
      if (vn < 0) {
        const hard = -vn;
        const vt = tmp.vt.copy(v).addScaledVector(cn, -vn);
        const e = hard > 2.5 ? (0.32 - 0.26 * st) * Math.pow(0.7, c.bounces) : 0;
        const out = Math.min(hard * e, 5 * (1 - st) * (1 - st) + 0.3);
        const tm = vt.length();
        const fr = Math.min(tm, MU * (1 + e) * hard);
        if (tm > 1e-6) vt.multiplyScalar((tm - fr) / tm);
        v.copy(vt).addScaledVector(cn, out);
        if (hard > 2) {
          c.bounces++;
          tmp.ax.crossVectors(cn, vt).multiplyScalar(1 / ROLL_R);
          om.lerp(tmp.ax, 0.55);
          if (om.length() > SPIN_MAX) om.setLength(SPIN_MAX);
          emit(f, { type: 'bounce', x: round2(HIT2.x), y: round2(HIT2.y), z: round2(HIT2.z), nx: round2(cn.x), ny: round2(cn.y), nz: round2(cn.z), speed: round2(hard), surface: HIT2.kind });
        }
      }
      if (cn.y > 0.3) {
        contact = true;
        steep = st;
        sn.copy(cn);
        c.onColl = true;
        c.supN.copy(cn);
      } else {
        c.wall = 0.45;
        c.wallN.set(cn.x, 0, cn.z).normalize();
      }
    }
  }
  const g = terrain.getHeight(p.x, p.z);
  f.agl = p.y - g;
  f.proximity = Math.max(0, f.agl);
  if (!c.onColl) sn.copy(n);
  if (contact) {
    sheer = sn.y < SLIDE_NY;
    const late = !sheer && c.age > TUMBLE_SETTLE ? 3 * (c.age - TUMBLE_SETTLE) : 0;
    const k = sheer ? SLIDE_DAMP : Math.min(10, 1.4 + 3.6 * steep + late);
    v.multiplyScalar(Math.exp(-k * dt));
    tmp.ax.crossVectors(sn, v).multiplyScalar(0.6 / ROLL_R);
    om.lerp(tmp.ax, 1 - Math.exp(-dt * (sheer ? 1.5 : 2 + 3 * steep + late)));
    const vs = v.length();
    if (vs < 2.5) {
      const target = restQuat(q, sn, tmp.q);
      q.slerp(target, Math.min(1, dt * (1.5 + (2.5 - vs) * 1.6)));
    }
    if (vs < 0.7 && !sheer) c.still += dt; else c.still = 0;
  } else {
    om.multiplyScalar(Math.exp(-0.3 * dt));
    c.still = 0;
    if (c.wall > 0) {
      c.wall -= dt;
      v.addScaledVector(c.wallN, -3 * dt);
      v.multiplyScalar(Math.exp(-2 * dt));
    }
  }
  c.spin = round2(om.length());
  if ((contact && !sheer && (c.still > 0.2 || c.age > TUMBLE_MAX)) || c.age > TUMBLE_CAP) {
    v.set(0, 0, 0);
    om.set(0, 0, 0);
    c.spin = 0;
    c.rest = true;
    c.restAt = round2(c.age);
    if (p.y < g + BODY_R) p.y = g + BODY_R;
    emit(f, { type: 'rest', x: round2(p.x), y: round2(p.y), z: round2(p.z) });
  }
}

function treeLanding(f, terrain, tr, at, pilotHit) {
  const g = terrain.getHeight(f.pos.x, f.pos.z);
  const hs = hyp(f.vel.x, f.vel.z), vs = -f.vel.y, speed = f.vel.length();
  const hangY = Math.max(g + CLEAR, pilotHit ? f.pos.y - 1.2 : Math.min(f.pos.y - 0.6, at.y - 6));
  const hang = round2(Math.max(0, hangY - g - CLEAR));
  f.mode = 'landed';
  f.result = { ok: true, soft: false, quality: 'tree', tree: true, vs: round2(vs), sink: round2(vs), hs: round2(hs), speed: round2(speed), flare: round2(f.flare), hang };
  f.snag = { x: at.x, y: at.y, z: at.z, tree: treeInfo(tr), hang, targetY: hangY, age: 0, rest: false, restAt: null };
  emit(f, { type: 'land', quality: 'tree', vs: round2(vs), hs: round2(hs), x: round2(at.x), y: round2(at.y), z: round2(at.z), hang });
  f.trick = null;
  f.spin = 0;
  f.stall = 0;
  f.gload = 1;
  f.glide = 0;
  f.turbulence = 0;
  f.track.bankVel *= 0.5;
}

function snagStep(f, terrain, dt) {
  const s = f.snag;
  s.age += dt;
  if (s.rest) return;
  const v = f.vel, p = f.pos;
  const kh = Math.exp(-5 * dt);
  v.x *= kh;
  v.z *= kh;
  v.y += (18 * (s.targetY - p.y) - 2 * 0.45 * Math.sqrt(18) * v.y) * dt;
  p.addScaledVector(v, dt);
  const g = terrain.getHeight(p.x, p.z);
  if (p.y < g + CLEAR) { p.y = g + CLEAR; if (v.y < 0) v.y = 0; }
  f.agl = p.y - g;
  f.proximity = f.agl;
  const T = f.track;
  T.bankVel += ((0 - f.bank) * 10 - T.bankVel * 3) * dt;
  f.bank += T.bankVel * dt;
  T.pitchVel += ((0 - f.pitchBody) * 10 - T.pitchVel * 3) * dt;
  f.pitchBody += T.pitchVel * dt;
  if ((s.age > 0.6 && v.length() < 0.15) || s.age > 3) {
    v.set(0, 0, 0);
    s.rest = true;
    s.restAt = round2(s.age);
  }
}

const CANOPY_PTS = [[0, 0], [0, CAN_R], [-1.9, 6.0], [1.9, 6.0], [-CAN_TIP[0], CAN_TIP[1]], [CAN_TIP[0], CAN_TIP[1]]];

function treeAt(f, list, px, py, pz) {
  if (f.mode === 'wingsuit') {
    for (let i = 0; i < list.length; i++) {
      const tr = list[i];
      const hit = treeHit(tr, px, py, pz, 0.25, 0.8);
      if (!hit) continue;
      TREE.tr = tr; TREE.hit = hit; TREE.k = 0; TREE.x = px; TREE.y = py; TREE.z = pz;
      return true;
    }
    return false;
  }
  const s = 0.4 + 0.6 * smooth(f.canopy);
  const rx = Math.cos(f.heading), rz = -Math.sin(f.heading);
  const cb = Math.cos(f.bank), sb = Math.sin(f.bank);
  for (let i = 0; i < list.length; i++) {
    const tr = list[i];
    if (py + CAN_R * s + 1 < tr.y || py - 1 > tr.y + tr.height) continue;
    if (hyp(px - tr.x, pz - tr.z) > tr.radius + CAN_TIP[0] * s + 2) continue;
    for (let k = 0; k < CANOPY_PTS.length; k++) {
      const lx = CANOPY_PTS[k][0] * s, ly = CANOPY_PTS[k][1] * s;
      const x = px + rx * lx * cb + sb * rx * ly;
      const y = py + cb * ly - sb * lx;
      const z = pz + rz * lx * cb + sb * rz * ly;
      const hit = k === 0 ? treeHit(tr, x, y, z, 0.2, 0.75) : (f.canopy > 0.35 ? treeHit(tr, x, y, z, 0.1, 0.75) : 0);
      if (!hit) continue;
      TREE.tr = tr; TREE.hit = hit; TREE.k = k; TREE.x = x; TREE.y = y; TREE.z = z;
      return true;
    }
  }
  return false;
}

function sweepTrees(f, x0, y0, z0, dx, dy, dz) {
  const list = nearObstacles(f);
  if (!list || !list.length) return 2;
  const len = hyp(dx, dy, dz);
  const reach = len / 2 + (f.mode === 'canopy' ? CAN_TIP[0] + 2.5 : 1);
  const mx = x0 + dx / 2, mz = z0 + dz / 2;
  const cand = TREE_CAND;
  cand.length = 0;
  for (let i = 0; i < list.length; i++) {
    const tr = list[i];
    if (hyp(tr.x - mx, tr.z - mz) <= tr.radius + trunkRadius(tr) + reach) cand.push(tr);
  }
  if (!cand.length) return 2;
  const n = Math.max(1, Math.ceil(len / TREE_STEP));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    if (treeAt(f, cand, x0 + dx * t, y0 + dy * t, z0 + dz * t)) { TREE.t = t; cand.length = 0; return t; }
  }
  cand.length = 0;
  return 2;
}

function hitTree(f, terrain) {
  const tr = TREE.tr, p = f.pos;
  if (f.mode === 'wingsuit') {
    const n = tmp.n.set(p.x - tr.x, 0, p.z - tr.z);
    if (n.lengthSq() < 1e-4) n.set(-f.vel.x, 0, -f.vel.z);
    if (n.lengthSq() < 1e-6) n.set(1, 0, 0);
    n.normalize();
    const at = tmp.cp.copy(p);
    if (TREE.hit === 2) at.set(tr.x + n.x * trunkRadius(tr), p.y, tr.z + n.z * trunkRadius(tr));
    startCrash(f, terrain, 'tree', 'tree', at, n, tmp.p.copy(f.vel));
    f.crash.tree = treeInfo(tr);
    return;
  }
  treeLanding(f, terrain, tr, tmp.cp.set(TREE.x, TREE.y, TREE.z), TREE.k === 0);
}

function spanDir(f, out) {
  const v = f.vel.length();
  const fwd = tmp.dir;
  if (v > 1) fwd.copy(f.vel).divideScalar(v); else fwd.set(-Math.sin(f.heading), 0, -Math.cos(f.heading));
  const up = tmp.up2.set(0, 1, 0).addScaledVector(fwd, -fwd.y);
  if (up.lengthSq() < 1e-6) up.set(Math.sin(f.heading), 0, Math.cos(f.heading));
  up.normalize();
  out.crossVectors(fwd, up).normalize();
  const phi = (f.bank || 0) + (f.roll || 0);
  return out.multiplyScalar(Math.cos(phi)).addScaledVector(up, -Math.sin(phi));
}

export function wingSpan(wing) {
  return 0.35 + 0.75 * clamp01(Number.isFinite(wing) ? wing : WING_NORMAL);
}

const SPAN_N = 4;
const HEAD_AT = 0.55;
const HEAD_HIT = 0.2;
const CAN_ARC = Math.atan2(CAN_TIP[0], CAN_TIP[1]);
const CAN_ARC_N = 6;
const LINE_PTS = [];
for (let y = 0.6; y < 5.9; y += 0.4) LINE_PTS.push(y);
const LINE_HIT = 0.22;

function sweepPoint(x0, y0, z0, x1, y1, z1, ox, oy, oz, r, part, best) {
  if (hitAll(x0 + ox, y0 + oy, z0 + oz, x1 + ox, y1 + oy, z1 + oz, r, HIT2) && HIT2.t < best.t) { copyHit(HIT2, best); best.part = part; }
}

function sweepFlyer(f, x0, y0, z0, dx, dy, dz) {
  const best = BEST;
  best.t = 2;
  const x1 = x0 + dx, y1 = y0 + dy, z1 = z0 + dz;
  if (f.mode === 'wingsuit') {
    const half = wingSpan(f.wing);
    if (!hitAll(x0, y0, z0, x1, y1, z1, Math.max(half + TIP_HIT, HEAD_AT + HEAD_HIT), HIT2)) return 2;
    sweepPoint(x0, y0, z0, x1, y1, z1, 0, 0, 0, BODY_HIT, 'body', best);
    const v = f.vel.length();
    if (v > 1) { const k = HEAD_AT / v; sweepPoint(x0, y0, z0, x1, y1, z1, f.vel.x * k, f.vel.y * k, f.vel.z * k, HEAD_HIT, 'head', best); }
    const sp = spanDir(f, tmp.sp);
    for (let k = 1; k <= SPAN_N; k++) {
      const u = half * k / SPAN_N;
      const part = k === SPAN_N ? 'tip' : 'wing';
      sweepPoint(x0, y0, z0, x1, y1, z1, -sp.x * u, -sp.y * u, -sp.z * u, TIP_HIT, part + 'L', best);
      sweepPoint(x0, y0, z0, x1, y1, z1, sp.x * u, sp.y * u, sp.z * u, TIP_HIT, part + 'R', best);
    }
    return best.t <= 1 ? best.t : 2;
  }
  if (f.mode !== 'canopy') return 2;
  const s = 0.4 + 0.6 * smooth(f.canopy);
  const reach = f.canopy > 0.35 ? CAN_R * s + FABRIC_HIT : BODY_HIT;
  const cb = Math.cos(f.bank), sb = Math.sin(f.bank);
  const rx = Math.cos(f.heading), rz = -Math.sin(f.heading);
  const ux = sb * rx, uy = cb, uz = sb * rz;
  const mx = ux * reach * 0.5, my = uy * reach * 0.5, mz = uz * reach * 0.5;
  if (!hitAll(x0 + mx, y0 + my, z0 + mz, x1 + mx, y1 + my, z1 + mz, reach * 0.5 + CAN_TIP[0] * s + FABRIC_HIT, HIT2)) return 2;
  sweepPoint(x0, y0, z0, x1, y1, z1, 0, 0, 0, BODY_HIT, 'body', best);
  if (f.canopy > 0.35) {
    for (let k = 0; k < LINE_PTS.length; k++) {
      const ly = LINE_PTS[k] * s;
      sweepPoint(x0, y0, z0, x1, y1, z1, ux * ly, uy * ly, uz * ly, LINE_HIT, 'lines', best);
    }
    const R = CAN_R * s;
    for (let k = -CAN_ARC_N; k <= CAN_ARC_N; k++) {
      const a = (k / CAN_ARC_N) * CAN_ARC;
      const lx = Math.sin(a) * R, ly = Math.cos(a) * R;
      sweepPoint(x0, y0, z0, x1, y1, z1, rx * lx * cb + ux * ly, cb * ly - sb * lx, rz * lx * cb + uz * ly, FABRIC_HIT + 0.05, 'canopy', best);
    }
  }
  return best.t <= 1 ? best.t : 2;
}

export const LAND_HARD = 10.0;
export const SUIT_LAND = { minTime: 8, slopeMax: 1.0, impact: [1.8, 3.0, 5.0], along: [14, 20, 26], downK: 25, slideMax: 22, decel: 6 };
export const DEPLOY = { base: 40.17, sink: 1.94, speed: -0.7, min: 0 };

export function deployLoss(speed, sink) {
  const v = Number.isFinite(speed) ? speed : 0, w = Number.isFinite(sink) ? sink : 0;
  return Math.max(DEPLOY.min, DEPLOY.base + DEPLOY.sink * w + DEPLOY.speed * v);
}

function grade(impact, along) {
  if (impact < 2.1 && along < 10) return 'soft';
  if (impact < 3.0 && along < 12) return 'ok';
  if (impact < LAND_HARD && along < 14.5) return 'hard';
  return null;
}

function suitGrade(impact, along, down) {
  const L = SUIT_LAND, ex = L.downK * down;
  for (let i = 0; i < 3; i++) if (impact < L.impact[i] && along < L.along[i] + ex) return i === 0 ? 'soft' : i === 1 ? 'ok' : 'hard';
  return null;
}

function land(f, terrain, quality, impact, surface, rvx, rvy, rvz, suit) {
  const hs = hyp(rvx, rvz), vs = -rvy, speed = hyp(rvx, rvy, rvz);
  const g = terrain.getHeight(f.pos.x, f.pos.z);
  if (surface === 'terrain' || surface === 'water') { f.pos.y = g + CLEAR; f.agl = CLEAR; } else f.agl = f.pos.y - g;
  f.proximity = CLEAR;
  f.mode = 'landed';
  f.result = { ok: true, soft: quality === 'soft', quality, vs: round2(vs), sink: round2(vs), hs: round2(hs), speed: round2(speed), flare: round2(f.flare), impact: round2(impact), surface };
  emit(f, { type: 'land', quality, vs: round2(vs), hs: round2(hs), impact: round2(impact), surface });
  const T = f.track;
  if (T && T.swoopPeak >= SWOOP.speed && f.canopyTime - (T.swoopAt || 0) <= SWOOP.within && T.lowX != null) {
    const plane = Math.hypot(f.pos.x - T.lowX, f.pos.z - T.lowZ);
    f.result.swoop = { peak: round2(T.swoopPeak), plane: round2(plane), time: round2(f.canopyTime - T.lowT) };
    emit(f, { type: 'swoop', peak: round2(T.swoopPeak), plane: round2(plane), time: round2(f.canopyTime - T.lowT), quality });
  }
  f.vel.set(0, 0, 0);
  if (suit) {
    f.result.suit = true;
    emit(f, { type: 'suit-landing', quality, impact: round2(impact), speed: round2(speed) });
    if (surface === 'terrain') startRunout(f, terrain, rvx, rvy, rvz, SUIT_LAND.slideMax, SUIT_LAND.decel);
  } else if (surface === 'terrain' && (quality === 'soft' || quality === 'ok')) startRunout(f, terrain, rvx, rvy, rvz);
  f.trick = null;
  f.spin = 0;
  f.stall = 0;
  f.gload = 1;
  f.glide = 0;
  f.turbulence = 0;
  f.near = null;
}

function touch(f, terrain) {
  const vs = -f.vel.y, speed = f.vel.length();
  let quality = null, impact = vs;
  if (f.mode === 'canopy' && f.canopy > 0.95) {
    const sx = (terrain.getHeight(f.pos.x + 1.5, f.pos.z) - terrain.getHeight(f.pos.x - 1.5, f.pos.z)) / 3;
    const sz = (terrain.getHeight(f.pos.x, f.pos.z + 1.5) - terrain.getHeight(f.pos.x, f.pos.z - 1.5)) / 3;
    if (hyp(sx, sz) < 0.84) {
      impact = Math.max(0, (f.vel.x * sx - f.vel.y + f.vel.z * sz) / hyp(sx, sz, 1));
      const along = Math.sqrt(Math.max(0, speed * speed - impact * impact));
      quality = grade(impact, along);
    }
  }
  if (quality) { land(f, terrain, quality, impact, surfaceAt(f.pos.x, f.pos.z), f.vel.x, f.vel.y, f.vel.z); return; }
  if (f.mode === 'wingsuit' && !f.drop && !f.runup && ((f.track && f.track.started) || f.time > SUIT_LAND.minTime) && surfaceAt(f.pos.x, f.pos.z) !== 'water') {
    const sx = (terrain.getHeight(f.pos.x + 1.5, f.pos.z) - terrain.getHeight(f.pos.x - 1.5, f.pos.z)) / 3;
    const sz = (terrain.getHeight(f.pos.x, f.pos.z + 1.5) - terrain.getHeight(f.pos.x, f.pos.z - 1.5)) / 3;
    if (hyp(sx, sz) < SUIT_LAND.slopeMax) {
      const imp = Math.max(0, (f.vel.x * sx - f.vel.y + f.vel.z * sz) / hyp(sx, sz, 1));
      const along = Math.sqrt(Math.max(0, speed * speed - imp * imp));
      const hs = hyp(f.vel.x, f.vel.z);
      const down = hs > 1 ? clamp(-(f.vel.x * sx + f.vel.z * sz) / hs, 0, 1) : 0;
      const q = suitGrade(imp, along, down);
      if (q) { land(f, terrain, q, imp, 'terrain', f.vel.x, f.vel.y, f.vel.z, true); return; }
    }
  }
  const g = terrain.getHeight(f.pos.x, f.pos.z);
  const n = normalAt(terrain, f.pos.x, f.pos.z, tmp.n);
  const d = (f.pos.y - g) * n.y;
  const point = tmp.p.copy(f.pos).addScaledVector(n, -d);
  startCrash(f, terrain, f.mode === 'canopy' ? 'canopy' : 'impact', 'terrain', point, n, tmp.vt.copy(f.vel));
}

function hitCollider(f, terrain, cx, cy, cz) {
  const h = BEST;
  const kind = h.kind || 'building';
  const n = tmp.n.set(h.nx, h.ny, h.nz);
  f.pos.set(cx, cy, cz);
  if (f.mode === 'canopy' && h.part === 'body' && f.canopy > 0.95 && n.y >= ROOF_LAND && LANDABLE.has(kind)) {
    const rvx = f.vel.x - h.vx, rvy = f.vel.y - h.vy, rvz = f.vel.z - h.vz;
    const impact = Math.max(0, -(rvx * n.x + rvy * n.y + rvz * n.z));
    const along = Math.sqrt(Math.max(0, rvx * rvx + rvy * rvy + rvz * rvz - impact * impact));
    const quality = grade(impact, along);
    if (quality) {
      f.pos.set(h.x + n.x * CLEAR, h.y + n.y * CLEAR, h.z + n.z * CLEAR);
      land(f, terrain, quality, impact, 'roof', rvx, rvy, rvz);
      f.result.roof = kind;
      return;
    }
  }
  const vin = tmp.vt.set(f.vel.x - h.vx, f.vel.y - h.vy, f.vel.z - h.vz);
  const point = tmp.cp.set(h.x, h.y, h.z);
  const body = h.part === 'body' || h.part === 'head' ? null : tmp.bp.set(cx, cy, cz);
  startCrash(f, terrain, kind, kind, point, n, vin, body);
  f.crash.part = h.part;
  f.crash.id = h.id;
  if (h.vx || h.vy || h.vz) f.vel.add(tmp.cn.set(h.vx, h.vy, h.vz));
}

export const START = { glide: 2, hold: 0.5, speed: 20 };

function startCheck(f, T, dt) {
  if (f.vel.y < -0.5 && f.glide >= START.glide && f.airspeed > START.speed && !f.runup) {
    if (T.glideHold === 0) { T.holdY = f.pos.y; T.holdT = f.time; }
    T.glideHold += dt;
    if (T.glideHold >= START.hold - 1e-9) {
      T.started = true;
      f.start = { drop: round2(T.exitY - T.holdY), time: round2(T.holdT) };
      emit(f, { type: 'start', drop: f.start.drop, time: f.start.time });
    }
  } else T.glideHold = 0;
}

export const AHEAD = { seconds: 3.5, piece: 0.5, r: 3, canopySeconds: 4.5, canopyR: 4, canopyLift: 3 };

export function pathHit(f, seconds, r) {
  const o = f.ahead || (f.ahead = { t: -1, kind: '' });
  o.t = -1;
  o.kind = '';
  const can = f.mode === 'canopy' && f.canopy > 0.95;
  if (!provList.length || (f.mode !== 'wingsuit' && !can) || f.runup) return o;
  const S = seconds > 0 ? seconds : can ? AHEAD.canopySeconds : AHEAD.seconds, R = r > 0 ? r : can ? AHEAD.canopyR : AHEAD.r;
  const n = Math.max(1, Math.ceil(S / AHEAD.piece)), h = S / n, keep = stepDt;
  stepDt = h;
  let ax = f.pos.x, ay = f.pos.y + (can ? AHEAD.canopyLift : 0), az = f.pos.z;
  for (let i = 0; i < n; i++) {
    const bx = ax + f.vel.x * h, by = ay + f.vel.y * h, bz = az + f.vel.z * h;
    if (hitAll(ax, ay, az, bx, by, bz, R, HIT2, false)) { o.t = round2((i + HIT2.t) * h); o.kind = HIT2.kind; break; }
    ax = bx; ay = by; az = bz;
  }
  stepDt = keep;
  return o;
}

function nearColliders(f) {
  let best = Infinity, kind = '', id = -1;
  for (let i = 0; i < provList.length; i++) {
    const p = provList[i];
    if (typeof p.clearance !== 'function') continue;
    NEARQ.kind = ''; NEARQ.id = -1;
    let d = Infinity;
    try { d = p.clearance(f.pos.x, f.pos.y, f.pos.z, NEAR_MAX, NEARQ); } catch (_) { d = Infinity; }
    if (d < best) { best = d; kind = NEARQ.kind || 'building'; id = NEARQ.id; }
  }
  if (!(best < NEAR_MAX)) { f.near = null; return; }
  const o = f.nearInfo || (f.nearInfo = { kind: '', id: -1, dist: Infinity });
  o.kind = kind; o.id = id; o.dist = round2(best);
  f.near = o;
  if (o.dist < f.proximity) f.proximity = o.dist;
}

function nearTrees(f) {
  const list = nearObstacles(f);
  if (!list || !list.length) return;
  let best = f.near ? f.near.dist : NEAR_MAX, pick = null;
  const x = f.pos.x, y = f.pos.y, z = f.pos.z;
  for (let i = 0; i < list.length; i++) {
    const tr = list[i];
    if (!(tr.height > 0)) continue;
    const top = tr.y + tr.height, hd = hyp(x - tr.x, z - tr.z), cr = crownRadius(tr, y);
    let d;
    if (cr > 0) d = hd - cr;
    else if (y > tr.y + tr.height * 0.5) d = hyp(Math.max(0, hd - tr.radius * 0.5), Math.max(0, y - top));
    else d = hd - trunkRadius(tr);
    if (d < best) { best = Math.max(0, d); pick = tr; }
  }
  if (!pick) return;
  const o = f.nearInfo || (f.nearInfo = { kind: '', id: -1, dist: Infinity });
  o.kind = 'tree';
  o.id = Number.isFinite(pick.id) ? pick.id : Math.round(pick.x) * 7919 + Math.round(pick.z);
  o.dist = round2(best);
  f.near = o;
}

function move(f, dt, terrain) {
  stepDt = dt;
  const T = f.track;
  if (T.ground != null && Math.abs(T.gx - f.pos.x) < 1e-3 && Math.abs(T.gz - f.pos.z) < 1e-3) {
    let g0 = terrain.getHeight(f.pos.x, f.pos.z);
    if (g0 - T.ground > 0.01 && f.pos.y - g0 < CLEAR + 0.05) {
      const rise = g0 - T.ground, y0 = f.pos.y;
      for (let k = 0; k < 6 && f.pos.y - g0 < CLEAR + 0.05; k++) {
        const pn = normalAt(terrain, f.pos.x, f.pos.z, tmp.n);
        f.pos.addScaledVector(pn, (g0 + CLEAR + 0.05 - f.pos.y) * Math.max(pn.y, 0.05) + 0.1);
        g0 = terrain.getHeight(f.pos.x, f.pos.z);
      }
      if (f.pos.y - g0 < CLEAR + 0.05) f.pos.y = g0 + CLEAR + 0.05;
      T.pops++;
      T.popMax = Math.max(T.popMax, round2(rise));
      T.popLift = round2(Math.max(T.popLift || 0, f.pos.y - y0));
    }
  }
  const x0 = f.pos.x, y0 = f.pos.y, z0 = f.pos.z;
  const dx = f.vel.x * dt, dy = f.vel.y * dt, dz = f.vel.z * dt;
  let tT = 2;
  const n = Math.max(1, Math.ceil(hyp(dx, dy, dz) / SWEEP));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    if (y0 + dy * t - terrain.getHeight(x0 + dx * t, z0 + dz * t) < CLEAR) {
      let lo = (i - 1) / n, hi = t;
      for (let k = 0; k < 5; k++) {
        const m = (lo + hi) / 2;
        if (y0 + dy * m - terrain.getHeight(x0 + dx * m, z0 + dz * m) < CLEAR) hi = m; else lo = m;
      }
      tT = hi;
      break;
    }
  }
  const tC = provList.length ? sweepFlyer(f, x0, y0, z0, dx, dy, dz) : 2;
  const tR = obstacleQuery ? sweepTrees(f, x0, y0, z0, dx, dy, dz) : 2;
  if (tC <= 1 && tC <= tT && tC <= tR) { hitCollider(f, terrain, x0 + dx * tC, y0 + dy * tC, z0 + dz * tC); return; }
  if (tR <= 1 && tR <= tT) { f.pos.set(x0 + dx * tR, y0 + dy * tR, z0 + dz * tR); hitTree(f, terrain); return; }
  if (tT <= 1) { f.pos.set(x0 + dx * tT, y0 + dy * tT, z0 + dz * tT); touch(f, terrain); return; }
  f.pos.set(x0 + dx, y0 + dy, z0 + dz);
  const ground = terrain.getHeight(f.pos.x, f.pos.z);
  T.ground = ground;
  T.gx = f.pos.x;
  T.gz = f.pos.z;
  f.agl = f.pos.y - ground;
  const sx = (terrain.getHeight(f.pos.x + 2, f.pos.z) - ground) / 2;
  const sz = (terrain.getHeight(f.pos.x, f.pos.z + 2) - ground) / 2;
  f.track.slope = hyp(sx, sz);
  f.track.rise = f.vel.x * sx + f.vel.z * sz;
  const hs = hyp(f.vel.x, f.vel.z);
  f.glide = f.vel.y < -0.5 ? hs / -f.vel.y : 99;
  if (f.mode === 'wingsuit' && !T.started && T.exitY != null) startCheck(f, T, dt);
  f.proximity = proximity(f, terrain);
  f.track.proxT = f.proximity;
  if (provList.length) nearColliders(f); else f.near = null;
  if (obstacleQuery) nearTrees(f);
  if (!terrain.contains(f.pos.x, f.pos.z)) startCrash(f, terrain, 'out', 'terrain', tmp.p.copy(f.pos), tmp.n.set(0, 1, 0), tmp.vt.copy(f.vel));
}

const RAY_D = [1.5, 3, 4.5, 6, 8, 10, 12.5, 15, 18, 22, 26, 31, 37, 44, 52, 60];
const RAY_COS = [], RAY_SIN = [], RAY_FWD = [];
for (const a of [0, 0.6, -0.6, 1.1, -1.1, Math.PI / 2, -Math.PI / 2]) { RAY_COS.push(Math.cos(a)); RAY_SIN.push(Math.sin(a)); RAY_FWD.push(0); }
for (const t of [0.7, -0.7]) for (const a of [0, 1.0, -1.0, Math.PI / 2, -Math.PI / 2]) { RAY_COS.push(Math.cos(a) * Math.cos(t)); RAY_SIN.push(Math.sin(a) * Math.cos(t)); RAY_FWD.push(Math.sin(t)); }

function proximity(f, terrain) {
  let best = f.agl;
  if (best <= CLEAR) return best;
  const v = f.vel.length();
  const fwd = tmp.dir;
  if (v > 1) fwd.copy(f.vel).divideScalar(v); else fwd.set(-Math.sin(f.heading), 0, -Math.cos(f.heading));
  const side = tmp.side.set(-fwd.z, 0, fwd.x);
  if (side.lengthSq() < 1e-6) side.set(Math.cos(f.heading), 0, -Math.sin(f.heading));
  side.normalize();
  const up = tmp.up2.crossVectors(side, fwd).normalize();
  if (up.y < 0) up.negate();
  const px = f.pos.x, py = f.pos.y, pz = f.pos.z;
  for (let r = 0; r < RAY_COS.length; r++) {
    const c = RAY_COS[r], s = RAY_SIN[r], w = RAY_FWD[r];
    const dx = -up.x * c + side.x * s + fwd.x * w, dy = -up.y * c + side.y * s + fwd.y * w, dz = -up.z * c + side.z * s + fwd.z * w;
    let prev = 0;
    for (let i = 0; i < RAY_D.length; i++) {
      const d = RAY_D[i];
      if (d >= best) break;
      if (terrain.getHeight(px + dx * d, pz + dz * d) >= py + dy * d) {
        let lo = prev, hi = d;
        for (let k = 0; k < 4; k++) {
          const m = (lo + hi) / 2;
          if (terrain.getHeight(px + dx * m, pz + dz * m) >= py + dy * m) hi = m; else lo = m;
        }
        if (hi < best) best = hi;
        break;
      }
      prev = d;
    }
  }
  return best;
}

export const RUNOUT = { max: 6, decel: 3, time: 0.9 };

function startRunout(f, terrain, vx, vy, vz, max = RUNOUT.max, decel = null) {
  const n = normalAt(terrain, f.pos.x, f.pos.z, tmp.n);
  const v = tmp.va.set(vx, vy, vz);
  const vn = v.dot(n);
  v.addScaledVector(n, -vn);
  v.y = 0;
  const sp = v.length();
  if (!(sp > 0.3)) { f.vel.set(0, 0, 0); return; }
  if (sp > max) v.multiplyScalar(max / sp);
  f.vel.copy(v);
  f.runout = { v0: round2(Math.min(sp, max)), t: 0, dist: 0, done: false, restAt: null, decel };
}

function runoutStep(f, terrain, h) {
  const r = f.runout;
  r.t += h;
  const sp = hyp(f.vel.x, f.vel.z);
  const ns = Math.max(0, sp - (r.decel != null ? r.decel : Math.max(RUNOUT.decel, r.v0 / RUNOUT.time)) * h);
  let stop = ns <= 0;
  if (!stop) {
    const k = ns / sp;
    const nx = f.pos.x + f.vel.x * k * h, nz = f.pos.z + f.vel.z * k * h;
    const g = terrain.getHeight(nx, nz);
    const sx = (terrain.getHeight(nx + 1, nz) - terrain.getHeight(nx - 1, nz)) / 2, sz = (terrain.getHeight(nx, nz + 1) - terrain.getHeight(nx, nz - 1)) / 2;
    if (hyp(sx, sz) > 0.84 || surfaceAt(nx, nz) === 'water' || (provList.length && hitAll(f.pos.x, f.pos.y, f.pos.z, nx, g + CLEAR, nz, BODY_HIT, HIT2, true))) stop = true;
    if (!stop && obstacleQuery) {
      const list = nearObstacles(f);
      if (list) for (let i = 0; i < list.length; i++) if (treeHit(list[i], nx, g + 1, nz, 0.25, 0) === 2) { stop = true; break; }
    }
    if (!stop) {
      r.dist += hyp(nx - f.pos.x, nz - f.pos.z);
      f.pos.set(nx, g + CLEAR, nz);
      f.vel.x *= k;
      f.vel.z *= k;
      f.vel.y = 0;
      f.agl = CLEAR;
    }
  }
  if (stop) {
    f.vel.set(0, 0, 0);
    r.done = true;
    r.restAt = round2(r.t);
    r.dist = round2(r.dist);
    emit(f, { type: 'stop', dist: r.dist, x: round2(f.pos.x), z: round2(f.pos.z) });
  }
}

function settleStep(f, terrain, dt) {
  const n = Math.max(1, Math.ceil(dt / MAX_STEP - 1e-6));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    if (f.mode === 'crashed' && f.crash) tumbleStep(f, terrain, h);
    else if (f.mode === 'landed' && f.snag) snagStep(f, terrain, h);
    else if (f.mode === 'landed' && f.runout && !f.runout.done) runoutStep(f, terrain, h);
  }
}

export function stepFlyer(f, input, dt, terrain) {
  if (f.mode === 'ready' || f.mode === 'landed' || f.mode === 'crashed') {
    takePress(input, 'RollLeft');
    takePress(input, 'RollRight');
    takePress(input, 'KeyX');
    if (dt > 0 && terrain && ((f.mode === 'crashed' && f.crash && !f.crash.settled) || (f.mode === 'landed' && ((f.snag && !f.snag.rest) || (f.runout && !f.runout.done))))) {
      if (!f.events) f.events = [];
      if (!f.track) f.track = freshTrack();
      settleStep(f, terrain, dt);
    }
    return;
  }
  if (!(dt > 0)) return;
  if (!f.events) f.events = [];
  if (!f.track) f.track = freshTrack();
  wingParams(f.wing, P);
  TERR = terrain;
  readTricks(f, input);
  const n = Math.max(1, Math.ceil(dt / MAX_STEP - 1e-6));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    if (f.mode !== 'wingsuit' && f.mode !== 'canopy') break;
    f.time += h;
    if (WIND.speed > 0) {
      windAt(terrain, f.pos.x, f.pos.y, f.pos.z, AIR);
      f.track.lee = WIND.lee;
    } else { AIR.set(0, 0, 0); f.track.lee = 0; }
    if (f.wind) f.wind.copy(AIR);
    f.lift = AIR.y;
    f.ridge = LIFT.ridge;
    f.thermal = LIFT.thermal;
    if (f.runup) { runupStep(f, terrain, h); continue; }
    if (f.drop && f.drop.door) { doorStep(f, input, h); continue; }
    if (f.drop) { f.drop.t += h; f.drop.progress = Math.min(1, f.drop.t / f.drop.dur); if (f.drop.t >= f.drop.dur) f.drop = null; }
    if (f.mode === 'wingsuit') wingsuitStep(f, input, h);
    else canopyStep(f, input, h);
    move(f, h, terrain);
  }
  f.deployLoss = f.mode === 'wingsuit' ? round2(deployLoss(f.vel.length(), -f.vel.y)) : 0;
  pathHit(f);
}
