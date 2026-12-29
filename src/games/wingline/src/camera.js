import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const MODES = ['chase', 'helmet'];
const RING = Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3)]);
const DEG = Math.PI / 180;
const LOS_STEPS = [6, 8, 10];
const OBS_HIGH = 42;
const END_DELAY = { landed: 0.45, crashed: 0.4 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hyp = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);
const follow = (rate, dt) => 1 - Math.exp(-rate * dt);
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const wrap = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const nz = (t, s) => Math.sin(t * 1.13 + s) * 0.5 + Math.sin(t * 2.71 + s * 1.9) * 0.3 + Math.sin(t * 5.37 + s * 3.1) * 0.2;
const ease5 = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (u * (u * 6 - 15) + 10));
const TAU = Math.PI * 2;
const buzz = (t, a, b, c, s) => Math.sin(TAU * a * t + s) * 0.5 + Math.sin(TAU * b * t + s * 2.3) * 0.32 + Math.sin(TAU * c * t + s * 4.1) * 0.18;
const BUZZ = { top: 0.16, topFrom: 200, topSpan: 100, near: 0.4, nearR: 25, fastFrom: 90, fastSpan: 90, pivot: 0.85, slowFrom: 0.6, slowSpan: 0.3 };
const DOOR = { side: 3, ahead: 4.5, up: 3.5, subjUp: 0.3, sx: 0.1, sy: 0.2, fov: 62, blend: 0 };
const FOV_CURVE = [[90, 62], [130, 67], [160, 71], [200, 76], [250, 81], [300, 85]];
const CHASE = { back: 3.0, backV: 0.008, lift: 0.95, liftV: 0.004, aimUp: 0.5, proxFar: 25, proxFov: 4, lowLift: 0.62, lowAgl: 25, dir: 4.5, dist: 4, roll: 0.32, rollMax: 0.45, rollRate: 5, yawLead: 0.28, spring: 8, look: 10, deploySide: 1.5, deployRate: 12, deploySpring: 6, dropBack: 7, dropLift: 3.5, dropAim: 4, lookBack: 4, canopyDir: 3, canR: 6.3, canClear: 3.8, canSide: 4, canDrop: 1.4, canKeep: 3.5, canHalf: 3.4, bagHalf: 0.8, bagFrom: 0.13, pushIn: 18, pushOut: 2, openHold: 0.6, openBelow: 3.5, openBack: 3, openSide: 2.5, prepLook: 1.4, prepFov: 2.5 };
function fovForKmh(k) {
  if (k <= FOV_CURVE[0][0]) return FOV_CURVE[0][1];
  for (let i = 1; i < FOV_CURVE.length; i++) {
    const [x1, y1] = FOV_CURVE[i], [x0, y0] = FOV_CURVE[i - 1];
    if (k <= x1) return y0 + (y1 - y0) * ease((k - x0) / (x1 - x0));
  }
  return FOV_CURVE[FOV_CURVE.length - 1][1];
}
const INTRO_PASS = new Set(['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock', 'Tab', 'F5', 'F11', 'F12']);

export function losFraction(terrain, a, b, margin = 0.8, steps = 10) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const m = margin * Math.min(1, u * 3);
    if (a.y + dy * u < terrain.getHeight(a.x + dx * u, a.z + dz * u) + m) return (i - 1) / steps;
  }
  return 1;
}

export function clearance(terrain, p, r = 0) {
  let h = terrain.getHeight(p.x, p.z);
  if (r > 0) {
    for (const c of RING) {
      const g = terrain.getHeight(p.x + c[0] * r, p.z + c[1] * r);
      if (g > h) h = g;
    }
  }
  return p.y - h;
}

export function keepOut(terrain, p, anchor, steps = 8, minClear = 1.2) {
  if (anchor) {
    const f = losFraction(terrain, anchor, p, 0.9, steps);
    if (f < 1) {
      const k = Math.max(0.1, f - 0.1);
      p.x = anchor.x + (p.x - anchor.x) * k;
      p.y = anchor.y + (p.y - anchor.y) * k + (1 - k) * 0.8;
      p.z = anchor.z + (p.z - anchor.z) * k;
    }
  }
  const R = 1.1;
  for (let it = 0; it < 3; it++) {
    let px = 0, pz = 0, hits = 0;
    for (const c of RING) {
      if (terrain.getHeight(p.x + c[0] * R, p.z + c[1] * R) > p.y - 0.5) { px -= c[0]; pz -= c[1]; hits++; }
    }
    if (!hits) break;
    const l = hyp(px, pz);
    if (hits >= 5 || l < 0.4) p.y += 0.9;
    else { p.x += (px / l) * R * 0.55; p.z += (pz / l) * R * 0.55; }
  }
  const g = terrain.getHeight(p.x, p.z) + minClear;
  if (p.y < g) p.y = g;
  return p;
}

function mkCap() { return { ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, r: 0 }; }
function setCap(c, ax, ay, az, bx, by, bz, r) { c.ax = ax; c.ay = ay; c.az = az; c.bx = bx; c.by = by; c.bz = bz; c.r = r; return c; }

export function predictCanopy(pose, caps) {
  const m = pose.mode, k = pose.canopy || 0;
  if (k < 0.35 || !(m === 'canopy' || m === 'landed' || m === 'crashed')) return 0;
  const p = pose.pos, h = pose.heading || 0;
  const fx = -Math.sin(h), fz = -Math.cos(h), rx = -fz, rz = fx;
  if (m === 'canopy') {
    setCap(caps[0], p.x - rx * 3.2, p.y + 5.5, p.z - rz * 3.2, p.x + rx * 3.2, p.y + 5.5, p.z + rz * 3.2, 1.9);
    return 1;
  }
  const bx = p.x - fx * 3.3, bz = p.z - fz * 3.3;
  setCap(caps[0], bx - rx * 3.3, p.y + 4.9, bz - rz * 3.3, bx + rx * 3.3, p.y + 4.9, bz + rz * 3.3, 2.3);
  const cx = p.x - fx * 6.2, cz = p.z - fz * 6.2;
  setCap(caps[1], cx - rx * 3.4, p.y + 1.0, cz - rz * 3.4, cx + rx * 3.4, p.y + 1.0, cz + rz * 3.4, 2.1);
  return 2;
}

function segSeg2(px, py, pz, qx, qy, qz, c) {
  const d1x = qx - px, d1y = qy - py, d1z = qz - pz;
  const d2x = c.bx - c.ax, d2y = c.by - c.ay, d2z = c.bz - c.az;
  const rx = px - c.ax, ry = py - c.ay, rz = pz - c.az;
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz;
  let s = 0, t = 0;
  if (a <= 1e-9 && e <= 1e-9) return rx * rx + ry * ry + rz * rz;
  if (a <= 1e-9) t = clamp(f / e, 0, 1);
  else {
    const cc = d1x * rx + d1y * ry + d1z * rz;
    if (e <= 1e-9) s = clamp(-cc / a, 0, 1);
    else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
      s = den > 1e-9 ? clamp((b * f - cc * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-cc / a, 0, 1); }
      else if (t > 1) { t = 1; s = clamp((b - cc) / a, 0, 1); }
    }
  }
  const ex = px + d1x * s - (c.ax + d2x * t), ey = py + d1y * s - (c.ay + d2y * t), ez = pz + d1z * s - (c.az + d2z * t);
  return ex * ex + ey * ey + ez * ez;
}

function crownAt(t, py) {
  const h = t.height || 0;
  if (h <= 0) return -1;
  const u = (py - t.y) / h;
  if (u < -0.02 || u > 1.02) return -1;
  const R = t.radius || h * 0.2, trunk = (t.trunk || 0.3) + 0.1;
  if (t.kind === 'broadleaf') {
    const q = (u - 0.56) / 0.37;
    return q * q < 1 ? Math.max(trunk, R * Math.sqrt(1 - q * q) + 0.15) : u < 0.56 ? trunk : -1;
  }
  if (u < 0.06) return trunk;
  return Math.max(trunk, R * Math.pow(Math.max(0, (1 - u) / 0.93), 0.9) + 0.15);
}

function hitTree(t, ax, ay, az, dx, dy, dz) {
  const R = (t.radius || t.height * 0.2) + 0.45;
  const fx = ax - t.x, fz = az - t.z;
  const A = dx * dx + dz * dz;
  let s0 = 0, s1 = 1;
  if (A < 1e-8) { if (fx * fx + fz * fz > R * R) return false; }
  else {
    const B = 2 * (fx * dx + fz * dz), C = fx * fx + fz * fz - R * R;
    const disc = B * B - 4 * A * C;
    if (disc <= 0) return false;
    const sq = Math.sqrt(disc);
    s0 = (-B - sq) / (2 * A); s1 = (-B + sq) / (2 * A);
    if (s1 < 0 || s0 > 1) return false;
    if (s0 < 0) s0 = 0;
    if (s1 > 1) s1 = 1;
  }
  const top = t.y + t.height;
  if (Math.min(ay + dy * s0, ay + dy * s1) > top || Math.max(ay + dy * s0, ay + dy * s1) < t.y) return false;
  for (let k = 0; k <= 4; k++) {
    const s = s0 + (s1 - s0) * k / 4;
    const px = ax + dx * s, py = ay + dy * s, pz = az + dz * s;
    const rr = crownAt(t, py);
    if (rr < 0) continue;
    const ex = px - t.x, ez = pz - t.z;
    if (ex * ex + ez * ez < rr * rr) return true;
  }
  return false;
}

function rockShape(r) {
  const rad = r.radius != null ? r.radius : (r.size || 2) * 0.55;
  const hgt = r.height != null ? r.height : (r.size || 2) * 0.75;
  return [rad + 0.15, Math.max(0.3, hgt * 0.62) + 0.1, r.y + hgt * 0.4];
}

function hitRock(r, ax, ay, az, dx, dy, dz, pad) {
  const [rad, hy, cy] = rockShape(r);
  const k = rad / hy;
  const ox = ax - r.x, oy = (ay - cy) * k, oz = az - r.z;
  const vx = dx, vy = dy * k, vz = dz;
  const R = rad + pad;
  const A = vx * vx + vy * vy + vz * vz;
  const B = 2 * (ox * vx + oy * vy + oz * vz), C = ox * ox + oy * oy + oz * oz - R * R;
  if (C <= 0) return true;
  if (A < 1e-9) return false;
  const disc = B * B - 4 * A * C;
  if (disc <= 0) return false;
  const sq = Math.sqrt(disc);
  const s0 = (-B - sq) / (2 * A), s1 = (-B + sq) / (2 * A);
  return s1 >= 0 && s0 <= 1;
}

export function createSight(terrain) {
  const hooks = { trees: null, rocks: null, canopy: null, ray: null };
  const trees = [], rocks = [];
  const cache = { x: 0, z: 0, r: -1, at: -1e9 };
  const live = { caps: [mkCap(), mkCap(), mkCap(), mkCap()], n: 0, src: 'none' };
  const skip = { on: false, x: 0, z: 0 };
  const skipped = (t) => skip.on && Math.abs(t.x - skip.x) < 0.6 && Math.abs(t.z - skip.z) < 0.6;
  const hookSphere = new THREE.Sphere();
  const stats = { queries: 0, trees: 0, rocks: 0 };

  function fill(fn, x, z, r, arr) {
    if (!fn) { arr.length = 0; return; }
    let res;
    try { res = fn(x, z, r, arr); } catch (_) { res = null; arr.length = 0; }
    if (Array.isArray(res) && res !== arr) { arr.length = 0; for (const o of res) arr.push(o); }
  }

  function gather(x, z, r) {
    if (!hooks.trees && !hooks.rocks) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (cache.r >= 0 && now - cache.at < 700 && hyp(x - cache.x, z - cache.z) + r <= cache.r) return true;
    const R = Math.max(r, 26) + 8;
    cache.x = x; cache.z = z; cache.r = R; cache.at = now;
    fill(hooks.trees, x, z, R, trees);
    fill(hooks.rocks, x, z, R, rocks);
    stats.queries++; stats.trees = trees.length; stats.rocks = rocks.length;
    return true;
  }

  function capsHit(ax, ay, az, bx, by, bz, cs, n, pad) {
    for (let i = 0; i < n; i++) {
      const c = cs[i], rr = c.r + pad;
      if (segSeg2(ax, ay, az, bx, by, bz, c) < rr * rr) return true;
    }
    return false;
  }

  function obstaclesClear(a, b, cs, n) {
    if (n > 0 && capsHit(a.x, a.y, a.z, b.x, b.y, b.z, cs, n, 0)) return false;
    if (!hooks.trees && !hooks.rocks) return true;
    if (a.y - terrain.getHeight(a.x, a.z) > OBS_HIGH && b.y - terrain.getHeight(b.x, b.z) > OBS_HIGH) return true;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, half = hyp(b.x - a.x, b.z - a.z) / 2;
    gather(mx, mz, half + 6);
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    for (let i = 0; i < trees.length; i++) if (!skipped(trees[i]) && hitTree(trees[i], a.x, a.y, a.z, dx, dy, dz)) return false;
    for (let i = 0; i < rocks.length; i++) if (hitRock(rocks[i], a.x, a.y, a.z, dx, dy, dz, 0.1)) return false;
    return true;
  }

  const sight = {
    trees, rocks, stats, live,
    get hooked() { return !!(hooks.trees || hooks.rocks || hooks.canopy); },
    set(o) {
      o = o || {};
      hooks.trees = typeof o.trees === 'function' ? o.trees : null;
      hooks.rocks = typeof o.rocks === 'function' ? o.rocks : null;
      hooks.canopy = typeof o.canopy === 'function' ? o.canopy : null;
      hooks.ray = typeof o.ray === 'function' ? o.ray : null;
      cache.r = -1;
      trees.length = 0; rocks.length = 0;
    },
    invalidate() { cache.r = -1; },
    ignoreTree(t) {
      if (t && Number.isFinite(t.x)) { skip.on = true; skip.x = t.x; skip.z = t.z; } else skip.on = false;
    },
    setLive(pose) {
      if (hooks.canopy) {
        let r;
        try { r = hooks.canopy(hookSphere); } catch (_) { r = undefined; }
        if (r === null || r === false || (r && r.on === false)) { live.n = 0; live.src = 'hook'; return; }
        if (r && r.center && r.dir && typeof r.radius === 'number' && hyp(r.dir.x, r.dir.z) > 1e-3) {
          const c = r.center, dl = hyp(r.dir.x, r.dir.z);
          if (r.radius <= 0) { live.n = 0; live.src = 'hook'; return; }
          const lx = -r.dir.z / dl, lz = r.dir.x / dl, half = r.radius * 0.8;
          setCap(live.caps[0], c.x - lx * half, c.y, c.z - lz * half, c.x + lx * half, c.y, c.z + lz * half, Math.max(1.2, r.radius * 0.45));
          live.n = 1; live.src = 'hook';
          return;
        }
        if (r && r.center && typeof r.radius === 'number') {
          if (r.radius <= 0) { live.n = 0; live.src = 'hook'; return; }
          const c = r.center;
          setCap(live.caps[0], c.x, c.y, c.z, c.x, c.y, c.z, r.radius);
          live.n = 1; live.src = 'hook';
          return;
        }
        const list = Array.isArray(r) ? r : r && r.a && r.b ? [r] : null;
        if (list) {
          let n = 0;
          for (const q of list) {
            if (n >= live.caps.length || !q || !q.a || !q.b) continue;
            setCap(live.caps[n++], q.a.x, q.a.y, q.a.z, q.b.x, q.b.y, q.b.z, q.r || q.radius || 1);
          }
          live.n = n; live.src = 'hook';
          return;
        }
      }
      live.n = predictCanopy(pose, live.caps);
      live.src = 'predicted';
    },
    terrainClear(a, b, margin = 0.5, steps = 10) {
      if (losFraction(terrain, a, b, margin, steps) < 1) return false;
      if (hooks.ray) { let hit = false; try { hit = !!hooks.ray(a, b); } catch (_) { hit = false; } if (hit) return false; }
      return true;
    },
    clear(a, b, margin = 0.5, steps = 10, caps = null, capsN = 0, terrainToo = true) {
      if (terrainToo && losFraction(terrain, a, b, margin, steps) < 1) return false;
      if (terrainToo && hooks.ray) { let hit = false; try { hit = !!hooks.ray(a, b); } catch (_) { hit = false; } if (hit) return false; }
      return caps ? obstaclesClear(a, b, caps, capsN) : obstaclesClear(a, b, live.caps, live.n);
    },
    free(p, pad = 0.6, caps = null, capsN = 0) {
      const cs = caps || live.caps, n = caps ? capsN : live.n;
      if (n > 0 && capsHit(p.x, p.y, p.z, p.x, p.y, p.z, cs, n, pad)) return false;
      if (!hooks.trees && !hooks.rocks) return true;
      if (p.y - terrain.getHeight(p.x, p.z) > OBS_HIGH) return true;
      gather(p.x, p.z, 8);
      for (let i = 0; i < trees.length; i++) {
        const t = trees[i];
        if (skipped(t)) continue;
        const rr = crownAt(t, p.y);
        if (rr < 0) continue;
        const ex = p.x - t.x, ez = p.z - t.z, q = rr + pad;
        if (ex * ex + ez * ez < q * q) return false;
      }
      for (let i = 0; i < rocks.length; i++) if (hitRock(rocks[i], p.x, p.y, p.z, 0, 0, 0, pad)) return false;
      return true;
    }
  };
  return sight;
}

const CAND = [];
for (const raise of [0, 2.5, 5.5]) for (const a of [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35]) CAND.push([a, raise]);

function tryPlace(terrain, sight, anchor, want, out, steps, i) {
  const a = CAND[i][0], c = Math.cos(a), s = Math.sin(a);
  out.set(anchor.x + want.x * c + want.z * s, anchor.y + want.y + CAND[i][1], anchor.z - want.x * s + want.z * c);
  if (losFraction(terrain, anchor, out, 0.9, steps) < 1 || clearance(terrain, out, 1.1) <= 0.6) return false;
  return !sight || (sight.free(out, 0.5) && sight.clear(anchor, out, 0, 0, null, 0, false));
}

function place(terrain, sight, anchor, want, out, steps, st) {
  let idx = -1;
  if (tryPlace(terrain, sight, anchor, want, out, steps, 0)) idx = 0;
  else if (st.last > 0 && tryPlace(terrain, sight, anchor, want, out, steps, st.last)) idx = st.last;
  else for (let i = 1; i < CAND.length; i++) if (i !== st.last && tryPlace(terrain, sight, anchor, want, out, steps, i)) { idx = i; break; }
  if (idx < 0) { out.copy(anchor).add(want); keepOut(terrain, out, anchor, steps); }
  else { st.last = idx; keepOut(terrain, out, null, steps); }
  return out;
}

function springV(x, v, target, omega, dt) {
  if (dt <= 0) return;
  const f = 1 + 2 * dt * omega, oo = omega * omega, hoo = dt * oo, hhoo = dt * hoo, inv = 1 / (f + hhoo);
  const X = (f * x.x + dt * v.x + hhoo * target.x) * inv; v.x = (v.x + hoo * (target.x - x.x)) * inv; x.x = X;
  const Y = (f * x.y + dt * v.y + hhoo * target.y) * inv; v.y = (v.y + hoo * (target.y - x.y)) * inv; x.y = Y;
  const Z = (f * x.z + dt * v.z + hhoo * target.z) * inv; v.z = (v.z + hoo * (target.z - x.z)) * inv; x.z = Z;
}

const LQ = { m: new THREE.Matrix4(), d: new THREE.Vector3(), r: new THREE.Vector3(), u: new THREE.Vector3() };
function lookQuat(out, eye, target, roll, fallbackRight) {
  const d = LQ.d.subVectors(target, eye);
  if (d.lengthSq() < 1e-8) return out;
  d.normalize();
  const r = LQ.r.crossVectors(d, UP);
  if (r.lengthSq() < 1e-6) r.copy(fallbackRight);
  r.normalize();
  const u = LQ.u.crossVectors(r, d).multiplyScalar(Math.cos(roll)).addScaledVector(r, Math.sin(roll));
  LQ.m.lookAt(eye, target, u);
  return out.setFromRotationMatrix(LQ.m);
}

export function offsetLook(out, eye, subj, sx, sy, fovDeg, aspect) {
  const dx = subj.x - eye.x, dy = subj.y - eye.y, dz = subj.z - eye.z;
  const L = hyp(dx, dy, dz);
  if (L < 1e-4 || (Math.abs(sx) < 1e-4 && Math.abs(sy) < 1e-4)) return out.copy(subj);
  const ux = dx / L, uy = dy / L, uz = dz / L;
  const tv = Math.tan(fovDeg * DEG / 2), th = tv * aspect;
  let yaw = Math.atan2(-ux, -uz) + Math.atan(sx * th);
  let pit = Math.asin(clamp(uy, -1, 1)) - Math.atan(sy * tv);
  for (let k = 0; k < 4; k++) {
    const cp = Math.cos(pit), fx = -Math.sin(yaw) * cp, fy = Math.sin(pit), fz = -Math.cos(yaw) * cp;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const upx = -rz * fy, upy = rz * fx - rx * fz, upz = rx * fy;
    const z = ux * fx + uy * fy + uz * fz;
    if (z < 0.05) break;
    const nx = (ux * rx + uz * rz) / z / th, ny = (ux * upx + uy * upy + uz * upz) / z / tv;
    yaw += Math.atan((sx - nx) * th);
    pit -= Math.atan((sy - ny) * tv);
    pit = clamp(pit, -1.45, 1.45);
  }
  const cp = Math.cos(pit);
  return out.set(eye.x - Math.sin(yaw) * cp * L, eye.y + Math.sin(pit) * L, eye.z - Math.cos(yaw) * cp * L);
}

const FG = { a: new THREE.Vector3(), b: new THREE.Vector3() };
function frameGuard(eye, target, subject, fov, frac) {
  const a = FG.a.subVectors(target, eye), b = FG.b.subVectors(subject, eye);
  const la = a.length(), lb = b.length();
  if (la < 1e-4 || lb < 1e-4) return target;
  a.divideScalar(la); b.divideScalar(lb);
  const ang = Math.acos(clamp(a.dot(b), -1, 1));
  const maxA = fov * DEG * 0.5 * frac;
  if (ang <= maxA) return target;
  const k = 1 - maxA / ang;
  a.lerp(b, k).normalize();
  return target.copy(eye).addScaledVector(a, la);
}

const GS = { c: new THREE.Vector3(), aim: new THREE.Vector3(), best: new THREE.Vector3(), q: new THREE.Vector3() };
function openPenalty(terrain, c, aim) {
  const dx = aim.x - c.x, dy = aim.y - c.y, dz = aim.z - c.z, l = hyp(dx, dy, dz) || 1;
  let p = 0;
  for (const k of [14, 34, 80]) {
    const x = aim.x + dx / l * k, y = aim.y + dy / l * k, z = aim.z + dz / l * k;
    if (terrain.getHeight(x, z) > y) p += 0.06;
  }
  return p;
}

function findGround(terrain, sight, o, out) {
  const P = o.point, aim = GS.aim.copy(P);
  aim.y += o.aimUp;
  const caps = o.caps, capsN = o.capsN || 0;
  let ccx = 0, ccz = 0;
  for (let i = 0; i < capsN; i++) { ccx += (caps[i].ax + caps[i].bx) / 2; ccz += (caps[i].az + caps[i].bz) / 2; }
  if (capsN) { ccx /= capsN; ccz /= capsN; }
  let bestS = -Infinity, found = false;
  for (const a of o.fan) {
    const ca = Math.cos(a), sa = Math.sin(a);
    const dx = o.ref.x * ca + o.ref.z * sa, dz = -o.ref.x * sa + o.ref.z * ca;
    for (const d of o.dists) {
      for (const h of o.heights) {
        const c = GS.c.set(P.x + dx * d, 0, P.z + dz * d);
        const g = terrain.getHeight(c.x, c.z);
        c.y = o.rel ? Math.max(g + 1.6, P.y + h) : g + h;
        if (clearance(terrain, c, 1.0) < 0.8) continue;
        if (sight && !sight.free(c, 0.7, caps, capsN)) continue;
        if (sight ? !sight.clear(aim, c, 0.35, 12, caps, capsN) : losFraction(terrain, aim, c, 0.35, 12) < 1) continue;
        let ok = true;
        if (o.see) {
          for (const s of o.see) {
            if (sight ? !sight.clear(s, c, 0.35, 10, caps, capsN) : losFraction(terrain, s, c, 0.35, 10) < 1) { ok = false; break; }
          }
        }
        if (!ok) continue;
        let sc = o.score ? o.score(a, d, h, dx, dz, c, aim) : 0;
        if (capsN) {
          const vx = P.x - ccx, vz = P.z - ccz, vl = hyp(vx, vz);
          if (vl > 0.5) sc += 0.35 * (dx * vx + dz * vz) / vl;
        }
        sc -= openPenalty(terrain, c, aim);
        if (o.from) sc -= 0.012 * c.distanceTo(o.from);
        if (sc > bestS) { bestS = sc; GS.best.copy(c); found = true; }
      }
    }
  }
  if (!found) return null;
  return out.copy(GS.best);
}

const FAN_FRONT = [0.6, -0.6, 1.0, -1.0, 0.3, -0.3, 1.4, -1.4, 0, 1.85, -1.85];
const FAN_ROUND = [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5, 2.0, -2.0, 2.6, -2.6];

function frontScore(a) {
  const x = Math.abs(a);
  return x >= 0.4 && x <= 1.2 ? 0.3 : x < 0.4 ? 0.18 : x <= 1.6 ? 0.12 : -0.1;
}

function makePose() {
  return { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 66 };
}

function makeChase(terrain, cfg, sight) {
  const dir = new THREE.Vector3(), off = new THREE.Vector3(), offV = new THREE.Vector3(), want = new THREE.Vector3();
  const look = new THREE.Vector3(), lookV = new THREE.Vector3(), lookWant = new THREE.Vector3(), accL = new THREE.Vector3(), tmp = new THREE.Vector3();
  const ps = { last: 0 };
  let init = false, back = 7, lift = 1.8, roll = 0, fov = 66, ahead = 5, lookY = 0.45, punch = 0, punchV = 0, openF = 0, wingWas = 0.75, bias = 0;
  const T5 = [0, 0, 0, 0, 0];
  const put = (a, b, c, d, e) => { T5[0] = a; T5[1] = b; T5[2] = c; T5[3] = d; T5[4] = e; return T5; };
  let latT = 0, lat = 0, latSide = 1, occ = 0;
  const cc = new THREE.Vector3(), seg = new THREE.Vector3(), rel = new THREE.Vector3(), push = new THREE.Vector3(), pushT = new THREE.Vector3();
  function targets(S) {
    latT = 0;
    if (S.mode === 'canopy') {
      latT = 4.6 * (1 - ease((S.canopy - 0.6) / 0.4));
      return put(9.5 + 2 * (1 - S.canopy), 1.8 + 1.2 * (1 - S.canopy), 60, 10, 2.6);
    }
    if (S.mode === 'ready') return put(7.2, 3.4, 66, 18, -9);
    if (S.mode === 'landed') return put(8.5, 2.4, 56, 2, 0.9);
    if (S.mode === 'crashed') return put(10, 3.6, 56, 2, 0.3);
    const sp = Math.min(S.speed, 85);
    const kmh = S.speed * 3.6;
    const along = S.speed > 5 ? (S.accel.x * S.vel.x + S.accel.y * S.vel.y + S.accel.z * S.vel.z) / S.speed : 0;
    const calm = cfg.reduced ? 0.45 : 1;
    const fovT = 62 + (fovForKmh(kmh) - 62 + (S.prox < CHASE.proxFar ? (1 - S.prox / CHASE.proxFar) * CHASE.proxFov : 0) + clamp(along * 0.2, -1, 2)) * calm;
    const comp = Math.pow(Math.tan(31 * DEG) / Math.tan(clamp(fovT, 50, 86) * DEG / 2), 0.6);
    const tuck = clamp((0.4 - S.wing) / 0.3, 0, 1);
    const low = CHASE.lowLift + (1 - CHASE.lowLift) * ease(S.agl / CHASE.lowAgl);
    const dr = ease(S.drop);
    const b0 = (CHASE.back + sp * CHASE.backV) * comp * (1 - 0.12 * tuck), l0 = (CHASE.lift + sp * CHASE.liftV) * comp * low;
    return put(CHASE.dropBack + (b0 - CHASE.dropBack) * dr, CHASE.dropLift + (l0 - CHASE.dropLift) * dr, fovT, 16 + sp * 0.2, CHASE.aimUp - CHASE.dropAim * (1 - dr));
  }
  return {
    shake: 1,
    lens: 0.03,
    reset() { init = false; punch = 0; punchV = 0; openF = 0; lat = 0; push.set(0, 0, 0); occ = 0; },
    kick(deg) { punch += deg * (cfg.reduced ? 0.5 : 1); },
    update(rdt, gdt, S, out) {
      const tg = targets(S);
      const bT = tg[0], lT = tg[1], fT = tg[2], aT = tg[3], yT = tg[4];
      const calm = cfg.reduced ? 0.5 : 1;
      if (S.mode === 'wingsuit') {
        if (S.wing < 0.3 && wingWas >= 0.3) punch += 3 * calm;
        openF += ((S.wing > 0.9 ? -4 * calm : 0) - openF) * follow(1 / 0.16, gdt);
      } else openF += (0 - openF) * follow(6, gdt);
      wingWas = S.wing;
      punch *= Math.exp(-gdt / 0.12);
      bias += ((cfg.fovBias || 0) * calm - bias) * follow(7.5, rdt);
      this.lens = S.mode === 'wingsuit' ? 0.03 + 0.035 * ease((S.speed * 3.6 - 100) / 150) : 0.02;
      if (!init) {
        dir.copy(S.fwd); back = bT; lift = lT; fov = fT; ahead = aT; lookY = yT; roll = 0; accL.set(0, 0, 0);
      } else {
        dir.lerp(S.fwd, follow(S.mode === 'wingsuit' ? CHASE.dir : S.mode === 'canopy' ? CHASE.canopyDir : 1.5, gdt));
        if (dir.lengthSq() < 1e-6) dir.copy(S.fwd);
        dir.normalize();
        const k = follow(S.mode === 'wingsuit' ? CHASE.dist : 1.6, gdt);
        back += (bT - back) * k; lift += (lT - lift) * k; ahead += (aT - ahead) * k; lookY += (yT - lookY) * k;
        fov += (fT - fov) * follow(fT > fov ? 5 : 7, gdt);
        tmp.copy(S.accel).multiplyScalar(-0.05).clampLength(0, 1.4);
        accL.lerp(tmp, follow(3, gdt));
      }
      let fx = dir.x, fz = dir.z;
      const fl = hyp(fx, fz);
      if (fl < 1e-3) { fx = S.flat.x; fz = S.flat.z; } else { fx /= fl; fz /= fl; }
      const dv = S.mode === 'wingsuit' ? ease((Math.max(-dir.y, -S.fwd.y) - 0.55) / 0.4) : 0;
      const wa = 0.55 + 0.35 * dv, wb = 0.45 - 0.35 * dv;
      if (latT > 0.01 && lat < 0.05) {
        const hr = terrain.getHeight(S.pos.x - fz * 8, S.pos.z + fx * 8), hl = terrain.getHeight(S.pos.x + fz * 8, S.pos.z - fx * 8);
        latSide = hr <= hl ? 1 : -1;
      }
      lat = init ? lat + (latT - lat) * follow(latT > lat && lat < CHASE.deploySide && S.canopy < 0.3 ? CHASE.deployRate : 2.5, gdt) : latT;
      want.set(-dir.x * back * wa - fx * back * wb, -dir.y * back * wa + lift, -dir.z * back * wa - fz * back * wb).add(accL);
      if (lat > 0.01) { want.x += -fz * lat * latSide; want.z += fx * lat * latSide; }
      if (S.mode === 'canopy' && S.canopy < 1) {
        const ow = 1 - ease((S.canopy - CHASE.openHold) / (1 - CHASE.openHold));
        cc.set(-S.fwd.x * S.fwd.y, 1 - S.fwd.y * S.fwd.y, -S.fwd.z * S.fwd.y);
        if (cc.lengthSq() < 1e-6) cc.set(-S.flat.x, 0, -S.flat.z);
        cc.normalize();
        rel.set(-cc.x * CHASE.openBelow - S.fwd.x * CHASE.openBack - fz * CHASE.openSide * latSide, -cc.y * CHASE.openBelow - S.fwd.y * CHASE.openBack, -cc.z * CHASE.openBelow - S.fwd.z * CHASE.openBack + fx * CHASE.openSide * latSide);
        want.lerp(rel, ow);
      }
      if (dv > 0) {
        const hz = hyp(want.x, want.z), el = Math.atan2(want.y, hz), minEl = Math.min(1.4, Math.asin(clamp(Math.max(-dir.y, -S.fwd.y), -1, 1)) + 0.47 * dv);
        if (el < minEl && hz > 1e-3) {
          const L = hyp(hz, want.y), k = L * Math.cos(minEl) / hz;
          want.x *= k; want.z *= k; want.y = L * Math.sin(minEl);
        }
      }
      place(terrain, sight, S.anchor, want, tmp, cfg.steps, ps);
      want.copy(tmp).sub(S.pos);
      if (!init) { off.copy(want); offV.set(0, 0, 0); } else springV(off, offV, want, S.mode === 'wingsuit' ? CHASE.spring : S.mode === 'canopy' && S.canopy < 0.3 ? CHASE.deploySpring : 7, gdt);
      const maxD = S.mode === 'wingsuit' ? 6.2 : S.mode === 'canopy' ? 11 : 1e9;
      const offL = off.length();
      out.pos.copy(S.pos).addScaledVector(off, offL > maxD ? maxD / offL : 1);
      let occT = 0;
      if (S.mode === 'canopy' && S.canopy > 0.6) {
        const cb = S.bank, sb = Math.sin(cb), cbc = Math.cos(cb);
        cc.set(S.pos.x + S.right.x * sb * CHASE.canR, S.pos.y + cbc * CHASE.canR, S.pos.z + S.right.z * sb * CHASE.canR);
        seg.set(S.pos.x, S.pos.y + 0.6, S.pos.z).sub(out.pos);
        const L2 = seg.lengthSq();
        rel.subVectors(cc, out.pos);
        const u = L2 > 1e-6 ? clamp(rel.dot(seg) / L2, 0, 1) : 0;
        rel.addScaledVector(seg, -u);
        if (rel.length() < CHASE.canClear) occT = 1;
      }
      occ = init ? occ + (occT - occ) * follow(occT > occ ? 5 : 1.5, gdt) : occT;
      if (occ > 0.001) {
        const away = S.bank >= 0 ? -1 : 1;
        out.pos.x += S.right.x * away * CHASE.canSide * occ;
        out.pos.z += S.right.z * away * CHASE.canSide * occ;
        out.pos.y -= CHASE.canDrop * occ;
      }
      pushT.set(0, 0, 0);
      if (S.mode === 'canopy' && S.canopy >= CHASE.bagFrom * 0.4) {
        const k = S.canopy, sw = k >= 0.6 ? 1 : ease((k - 0.25) / 0.35), keep = CHASE.canKeep * ease((k - CHASE.bagFrom * 0.4) / (0.22 - CHASE.bagFrom * 0.4));
        let half;
        if (k >= 0.6) {
          const sb = Math.sin(S.bank), cbc = Math.cos(S.bank);
          cc.set(S.right.x * sb, cbc, S.right.z * sb);
          seg.set(S.right.x * cbc, -sb, S.right.z * cbc);
          half = CHASE.canHalf;
        } else {
          cc.set(-S.fwd.x * (1 - sw), -S.fwd.y * (1 - sw) + sw, -S.fwd.z * (1 - sw));
          if (cc.lengthSq() < 1e-6) cc.set(0, 1, 0);
          cc.normalize();
          seg.set(S.right.x, 0, S.right.z);
          half = CHASE.bagHalf + (CHASE.canHalf - CHASE.bagHalf) * ease((k - 0.3) / 0.3);
        }
        cc.multiplyScalar(CHASE.canR).add(S.pos);
        rel.subVectors(out.pos, cc);
        const along = clamp(rel.dot(seg), -half, half);
        rel.addScaledVector(seg, -along);
        const d = rel.length();
        if (d < keep) {
          if (d > 1e-4) rel.multiplyScalar(1 / d); else rel.set(-S.fwd.x, -S.fwd.y, -S.fwd.z);
          pushT.copy(rel).multiplyScalar(keep - d);
        }
      }
      if (init && pushT.lengthSq() < push.lengthSq()) push.lerp(pushT, follow(CHASE.pushOut, gdt)); else push.copy(pushT);
      out.pos.add(push);
      keepOut(terrain, out.pos, S.anchor, cfg.steps);
      lookWant.copy(S.fwd).multiplyScalar(ahead);
      if (S.mode === 'wingsuit') lookWant.applyAxisAngle(UP, clamp(S.yawRate, -1.5, 1.5) * CHASE.yawLead);
      lookWant.y += lookY + (S.mode === 'wingsuit' ? S.flipPrep * CHASE.prepLook : 0);
      if (!init) { look.copy(lookWant); lookV.set(0, 0, 0); } else springV(look, lookV, lookWant, S.mode === 'wingsuit' ? CHASE.look : 9, gdt);
      tmp.copy(S.pos).add(look);
      frameGuard(out.pos, tmp, S.pos, fov, 0.55);
      const rollT = S.mode === 'wingsuit' ? clamp(S.bank * CHASE.roll, -CHASE.rollMax, CHASE.rollMax) : S.mode === 'canopy' ? clamp(-S.yawRate * 0.25, -0.15, 0.15) : 0;
      roll = init ? roll + (rollT - roll) * follow(S.mode === 'wingsuit' ? CHASE.rollRate : 3, gdt) : rollT;
      lookQuat(out.quat, out.pos, tmp, roll, S.right);
      out.fov = clamp(fov + punch + openF + bias + (S.mode === 'wingsuit' ? Math.abs(S.flipPrep) * CHASE.prepFov : 0), 40, 92);
      init = true;
    }
  };
}

function makeHelmet(terrain) {
  const eyeOff = new THREE.Vector3(), eyeV = new THREE.Vector3(), want = new THREE.Vector3(), lookDir = new THREE.Vector3(), lookWant = new THREE.Vector3();
  const r = new THREE.Vector3(), u = new THREE.Vector3(), bf = new THREE.Vector3(), bu = new THREE.Vector3(), tmp = new THREE.Vector3(), tgt = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3();
  let init = false, roll = 0, fov = 82, t = 0, headYaw = 0, headPitch = 0, wallT = 0, wallSide = 0;
  return {
    shake: 0,
    shakeScale: 1,
    reduced: false,
    wide: false,
    lens: 0.24,
    reset() { init = false; headYaw = 0; headPitch = 0; wallT = 0; },
    update(rdt, gdt, S, out) {
      t += gdt;
      const calm = this.reduced;
      let rollT = 0, fovT = 80, yawT = 0, pitchT = 0;
      if (S.mode === 'wingsuit') {
        const f = S.fwd;
        r.crossVectors(f, UP);
        if (r.lengthSq() < 1e-6) r.copy(S.right);
        r.normalize();
        u.crossVectors(r, f).normalize();
        const a = S.alpha * 0.6 + S.pitchBody;
        bf.copy(f).multiplyScalar(Math.cos(a)).addScaledVector(u, Math.sin(a));
        bu.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(f, -Math.sin(a));
        const rr = S.bank + S.roll;
        tmp.copy(bu).multiplyScalar(Math.cos(rr)).addScaledVector(r, Math.sin(rr));
        want.copy(bf).multiplyScalar(0.6).addScaledVector(tmp, 0.17);
        lookWant.copy(f).multiplyScalar(0.62).addScaledVector(bf, 0.38);
        lookWant.y -= 0.13;
        lookWant.normalize();
        wallT -= gdt;
        if (wallT <= 0) {
          wallT = 0.15;
          let ws = 0;
          for (const d of [12, 24]) {
            const hr = terrain.getHeight(S.pos.x + r.x * d, S.pos.z + r.z * d), hl = terrain.getHeight(S.pos.x - r.x * d, S.pos.z - r.z * d);
            if (hr > S.pos.y - 6 && hr > hl + 2) { ws = 1; break; }
            if (hl > S.pos.y - 6 && hl > hr + 2) { ws = -1; break; }
          }
          wallSide = ws;
        }
        const near = clamp(1 - S.prox / 28, 0, 1);
        yawT = calm ? 0 : -wallSide * 0.2 * near - clamp(S.bank, -1, 1) * 0.1;
        pitchT = calm ? 0 : -0.05 * near;
        rollT = calm ? S.bank * 0.35 : S.bank * 0.7 + S.roll;
        fovT = 80 + ease((S.speed - 30) / 40) * 6 + (this.wide ? 6 : 0);
      } else if (S.mode === 'canopy') {
        want.set(0, (0.25 + 0.75 * S.canopy) * 1.17, 0).addScaledVector(S.flat, 0.08);
        const pa = 0.33 - clamp(S.pitchBody, -0.6, 0.6) * 0.6;
        lookWant.copy(S.flat).multiplyScalar(Math.cos(pa)).addScaledVector(UP, -Math.sin(pa)).addScaledVector(S.right, clamp(-S.yawRate * 0.25, -0.3, 0.3)).normalize();
        rollT = clamp(-S.yawRate * 0.12 + S.bank * 0.6, -0.35, 0.35) * (calm ? 0.5 : 1);
        yawT = calm ? 0 : clamp(S.yawRate * 0.18, -0.25, 0.25);
        fovT = 76;
      } else if (S.mode === 'ready') {
        want.copy(UP).multiplyScalar(0.62).addScaledVector(S.flat, 0.12);
        lookWant.copy(S.flat).multiplyScalar(Math.cos(0.42)).addScaledVector(UP, -Math.sin(0.42)).normalize();
        fovT = 74;
      } else {
        want.copy(UP).multiplyScalar(S.mode === 'landed' ? 1.3 : 0.5);
        lookWant.copy(S.flat).multiplyScalar(Math.cos(0.2)).addScaledVector(UP, -Math.sin(0.2)).normalize();
        fovT = 72;
      }
      if (!init) { eyeOff.copy(want); eyeV.set(0, 0, 0); lookDir.copy(lookWant); roll = rollT; fov = fovT; headYaw = yawT; headPitch = pitchT; }
      else {
        springV(eyeOff, eyeV, want, 14, gdt);
        lookDir.lerp(lookWant, follow(9, gdt));
        if (lookDir.lengthSq() < 1e-6) lookDir.copy(lookWant);
        lookDir.normalize();
        roll += wrap(rollT - roll) * follow(calm ? 5 : 8, gdt);
        fov += (fovT - fov) * follow(2, gdt);
        headYaw += (yawT - headYaw) * follow(2.2, gdt);
        headPitch += (pitchT - headPitch) * follow(2.2, gdt);
      }
      const sp = clamp((S.speed - 20) / 50, 0, 1);
      const near = clamp(1 - S.prox / 15, 0, 1);
      const fly = S.mode === 'wingsuit' ? 1 : 0.35;
      const hf = calm ? 0 : (0.0008 + 0.0026 * sp * sp + 0.0024 * near * sp) * this.shakeScale * fly;
      const lf = calm ? 0 : 0.0032 * this.shakeScale * (0.4 + 0.6 * fly);
      const yawJ = buzz(t, 11.3, 17.9, 23.1, 1.1) * hf + (Math.sin(TAU * 0.37 * t) * 0.6 + Math.sin(TAU * 0.61 * t + 1.7) * 0.4) * lf;
      const pitchJ = buzz(t, 12.7, 19.3, 26.9, 2.3) * hf + (Math.sin(TAU * 0.29 * t + 0.4) * 0.6 + Math.sin(TAU * 0.53 * t + 2.2) * 0.4) * lf * 0.8;
      const rollJ = buzz(t, 9.1, 15.7, 21.3, 5.7) * hf * 1.4 + Math.sin(TAU * 0.23 * t + 3.1) * lf * 0.6;
      out.pos.copy(S.pos).add(eyeOff);
      const g = terrain.getHeight(out.pos.x, out.pos.z) + 0.25;
      if (out.pos.y < g) out.pos.y = g;
      dir.copy(lookDir).applyAxisAngle(UP, headYaw + yawJ);
      side.crossVectors(dir, UP);
      if (side.lengthSq() < 1e-6) side.copy(S.right);
      side.normalize();
      dir.applyAxisAngle(side, headPitch + pitchJ);
      tgt.copy(out.pos).add(dir);
      lookQuat(out.quat, out.pos, tgt, roll + rollJ, S.right);
      out.fov = fov;
      init = true;
    }
  };
}

function makeDrone(terrain, cfg, sight) {
  const flat = new THREE.Vector3(), off = new THREE.Vector3(), offV = new THREE.Vector3(), want = new THREE.Vector3();
  const look = new THREE.Vector3(), lookV = new THREE.Vector3(), lookWant = new THREE.Vector3(), tmp = new THREE.Vector3();
  const ps = { last: 0 };
  let init = false, side = 1, sideTimer = 0, ang = 1.1, fov = 52, t = 0;
  return {
    shake: 0.2,
    reset() { init = false; },
    update(rdt, gdt, S, out) {
      t += rdt;
      const hl = terrain.getHeight(S.pos.x - S.right.x * 25, S.pos.z - S.right.z * 25);
      const hr = terrain.getHeight(S.pos.x + S.right.x * 25, S.pos.z + S.right.z * 25);
      const pick = hr < hl - 10 ? 1 : hl < hr - 10 ? -1 : side;
      if (!init) { side = pick; sideTimer = 0; }
      else if (pick !== side) { sideTimer += rdt; if (sideTimer > 1.2) { side = pick; sideTimer = 0; } }
      else sideTimer = 0;
      const angT = side * (S.mode === 'canopy' ? 1.25 : 1.1);
      if (!init) { ang = angT; flat.copy(S.flat); }
      else {
        ang += (angT - ang) * follow(0.9, rdt);
        flat.lerp(S.flat, follow(1.4, gdt));
        if (flat.lengthSq() < 1e-6) flat.copy(S.flat);
        flat.normalize();
      }
      const ground = S.mode === 'landed' || S.mode === 'crashed' || S.mode === 'ready';
      const dist = S.mode === 'canopy' ? 15 : ground ? 12 : 10 + Math.min(S.speed, 80) * 0.05;
      const h = S.mode === 'canopy' ? 3 : ground ? 4 : 2.2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      want.set((-flat.x * ca - flat.z * sa) * dist, h, (-flat.z * ca + flat.x * sa) * dist);
      place(terrain, sight, S.anchor, want, tmp, cfg.steps, ps);
      want.copy(tmp).sub(S.pos);
      if (!init) { off.copy(want); offV.set(0, 0, 0); } else springV(off, offV, want, 3.2, gdt);
      out.pos.copy(S.pos).add(off);
      keepOut(terrain, out.pos, S.anchor, cfg.steps, 1.5);
      lookWant.copy(S.fwd).multiplyScalar(2);
      lookWant.y += S.mode === 'canopy' ? 1.6 : 0.2;
      if (!init) { look.copy(lookWant); lookV.set(0, 0, 0); } else springV(look, lookV, lookWant, 6, gdt);
      tmp.copy(S.pos).add(look);
      const fovT = S.mode === 'canopy' ? 50 : 50 + ease((S.speed - 30) / 40) * 6;
      fov = init ? fov + (fovT - fov) * follow(1.5, gdt) : fovT;
      frameGuard(out.pos, tmp, S.pos, fov, 0.5);
      lookQuat(out.quat, out.pos, tmp, nz(t * 0.4, 7.7) * 0.01, S.right);
      out.fov = fov;
      init = true;
    }
  };
}

function makeFixed(terrain, desc) {
  const pos = new THREE.Vector3().copy(desc.pos), look = new THREE.Vector3(), lookV = new THREE.Vector3(), aim = new THREE.Vector3();
  const frame = desc.frame || 3.2, fmin = desc.fovMin || 16, fmax = desc.fovMax || 66, pan = desc.pan || 10;
  let init = false, fov = 50;
  return {
    shake: 0,
    reset() { init = false; pos.copy(desc.pos); },
    update(rdt, gdt, S, out) {
      if (S.mode === 'landed' || S.mode === 'crashed' || (S.mode === 'canopy' && S.agl < 6)) {
        const ex = pos.x - S.pos.x, ez = pos.z - S.pos.z, eh = Math.sqrt(ex * ex + ez * ez);
        if (eh < 4.5 && eh > 0.05) { pos.x = S.pos.x + ex * (4.5 / eh); pos.z = S.pos.z + ez * (4.5 / eh); pos.y = Math.max(pos.y, terrain.getHeight(pos.x, pos.z) + 1.6); }
      }
      out.pos.copy(pos);
      const g = terrain.getHeight(pos.x, pos.z) + 0.8;
      if (out.pos.y < g) out.pos.y = g;
      aim.copy(S.pos).addScaledVector(S.vel, 0.1);
      const air = S.mode === 'canopy' && desc.frameAir;
      const d = Math.max(0.5, out.pos.distanceTo(S.pos));
      aim.y += air ? Math.min(desc.aimAir || 2.2, d * Math.tan(fmax * DEG / 2) * 0.5) : desc.aimUp != null ? desc.aimUp : S.mode === 'canopy' ? 1.6 : S.mode === 'ready' ? 0.4 : S.mode === 'landed' ? 0.6 : 0.2;
      if (!init) { look.copy(aim); lookV.set(0, 0, 0); } else springV(look, lookV, aim, pan, rdt);
      if (init) frameGuard(out.pos, look, S.pos, fov, 0.72);
      const fovT = desc.fov || clamp(2 * Math.atan((air ? desc.frameAir : frame) / d) / DEG, fmin, fmax);
      fov = init ? fov + (fovT - fov) * follow(2.5, rdt) : fovT;
      lookQuat(out.quat, out.pos, look, desc.roll || 0, S.right);
      out.fov = fov;
      init = true;
    }
  };
}

function makeMove(terrain, desc) {
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), aim = new THREE.Vector3();
  const a = new THREE.Vector3().copy(desc.from), b = new THREE.Vector3().copy(desc.to || desc.from);
  const la = new THREE.Vector3().copy(desc.look || desc.from), lb = new THREE.Vector3().copy(desc.lookTo || desc.look || desc.from);
  const dur = desc.dur || 4, f0 = desc.fov || 50, f1 = desc.fovTo || f0, track = desc.track || 0;
  let t = 0, fov = f0;
  return {
    shake: 0,
    lens: 0,
    reset() { t = 0; },
    update(rdt, gdt, S, out) {
      t += rdt;
      const u = desc.linear ? clamp(t / dur, 0, 1) : ease5(t / dur);
      pos.lerpVectors(a, b, u);
      const g = terrain.getHeight(pos.x, pos.z) + 1.5;
      if (pos.y < g) pos.y = g;
      look.lerpVectors(la, lb, u);
      if (track > 0) {
        aim.copy(S.pos);
        aim.y += desc.aimUp != null ? desc.aimUp : 0.3;
        look.lerp(aim, track);
      }
      if (desc.frame) {
        const d = Math.max(1, pos.distanceTo(look));
        fov = clamp(2 * Math.atan(desc.frame / d) / DEG, desc.fovMin || 8, desc.fovMax || 60);
      } else fov = f0 + (f1 - f0) * u;
      if (desc.guard) {
        aim.copy(S.pos);
        aim.y += desc.aimUp != null ? desc.aimUp : 0.3;
        frameGuard(pos, look, aim, fov, desc.guard);
      }
      out.pos.copy(pos);
      lookQuat(out.quat, out.pos, look, desc.roll || 0, S.right);
      out.fov = fov;
    }
  };
}

function makeTrack(terrain, desc, cfg, sight) {
  const flat = new THREE.Vector3(), off = new THREE.Vector3(), offV = new THREE.Vector3(), want = new THREE.Vector3();
  const look = new THREE.Vector3(), lookV = new THREE.Vector3(), lookWant = new THREE.Vector3(), tmp = new THREE.Vector3();
  const side = desc.side || 1, dist = desc.dist || 7, h = desc.height == null ? 0.8 : desc.height, orbit = desc.orbit || 0, stiff = desc.stiff || 5;
  const ps = { last: 0 };
  let ang = desc.angle == null ? 1.4 : desc.angle, init = false, fov = 50, gt = 0;
  return {
    shake: desc.shake == null ? 0.4 : desc.shake,
    reset() { init = false; gt = 0; ang = desc.angle == null ? 1.4 : desc.angle; },
    update(rdt, gdt, S, out) {
      gt += gdt;
      if (init) {
        ang += orbit * rdt;
        flat.lerp(S.flat, follow(2, gdt));
        if (flat.lengthSq() < 1e-6) flat.copy(S.flat);
        flat.normalize();
      } else flat.copy(S.flat);
      const ca = Math.cos(ang), sa = Math.sin(ang) * side;
      want.set((flat.x * ca - flat.z * sa) * dist, h, (flat.z * ca + flat.x * sa) * dist);
      place(terrain, sight, S.anchor, want, tmp, cfg.steps, ps);
      want.copy(tmp).sub(S.pos);
      if (!init) { off.copy(want); offV.set(0, 0, 0); } else springV(off, offV, want, stiff, rdt);
      out.pos.copy(S.pos).add(off);
      keepOut(terrain, out.pos, S.anchor, cfg.steps);
      lookWant.copy(S.vel).multiplyScalar(0.04);
      lookWant.y += desc.aimUp != null ? desc.aimUp + ((desc.aimTo != null ? desc.aimTo : desc.aimUp) - desc.aimUp) * ease(gt / (desc.rise || 1)) : S.mode === 'canopy' ? 1.6 : 0.15;
      if (!init) { look.copy(lookWant); lookV.set(0, 0, 0); } else springV(look, lookV, lookWant, 8, rdt);
      tmp.copy(S.pos).add(look);
      const d = Math.max(0.5, out.pos.distanceTo(S.pos));
      const fovT = desc.fov || clamp(2 * Math.atan((desc.frame || 2.6) / d) / DEG, 20, 70);
      fov = init ? fov + (fovT - fov) * follow(2, rdt) : fovT;
      lookQuat(out.quat, out.pos, tmp, desc.roll || 0, S.right);
      out.fov = fov;
      init = true;
    }
  };
}

function makeEnd(terrain, ctl) {
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), lookV = new THREE.Vector3(), aim = new THREE.Vector3(), tgt = new THREE.Vector3();
  const base = new THREE.Vector3(), anchor = new THREE.Vector3(), drift = new THREE.Vector3(), driftV = new THREE.Vector3(), dWant = new THREE.Vector3();
  let init = false, fov = 30, t = 0, chk = 0, lastPick = 0, kind = 'landed', sx = 0, sy = 0, moveK = 0, bad = 0, picks = 0;
  const keepB = new THREE.Vector3(), keepA = new THREE.Vector3(), keepD = new THREE.Vector3();
  const repick = (S, force) => {
    ctl.pick(S, kind, base, force);
    anchor.copy(S.pos);
    drift.set(0, 0, 0);
    driftV.set(0, 0, 0);
    pos.copy(base);
  };
  const shot = {
    shake: 0,
    pos,
    get kind() { return kind; },
    get offset() { return [sx, sy]; },
    reset() { init = false; },
    update(rdt, gdt, S, out) {
      if (!init) {
        kind = S.mode === 'crashed' ? 'crashed' : 'landed';
        repick(S, false);
        t = 0; chk = 0; lastPick = 0; bad = 0; picks = 0; moveK = clamp(S.speed / 12, 0, 1);
        const av = ctl.avoidTarget(S, pos, fov);
        sx = av.x; sy = av.y;
      }
      t += rdt;
      chk += rdt;
      if (init && kind === 'crashed') {
        dWant.subVectors(S.pos, anchor);
        dWant.x *= 0.7; dWant.z *= 0.7;
        springV(drift, driftV, dWant, 4, rdt);
        pos.addVectors(base, drift);
        const gy = terrain.getHeight(pos.x, pos.z) + 1.2;
        if (pos.y < gy) pos.y = gy;
      }
      if (init && chk > (kind === 'crashed' ? 0.25 : 0.5)) {
        const step = chk;
        chk = 0;
        if (ctl.valid(pos, S, kind)) bad = 0; else bad += step;
        const settled = S.speed < 1.5;
        const wait = kind === 'crashed' ? (settled ? 1.0 : 3.0) : 1.0;
        if (bad >= wait && t - lastPick > 2.5 && picks < 2) {
          keepB.copy(base); keepA.copy(anchor); keepD.copy(drift);
          repick(S, true);
          lastPick = t;
          bad = 0;
          if (ctl.valid(pos, S, kind)) {
            picks++;
            look.copy(S.pos);
            lookV.set(0, 0, 0);
          } else {
            base.copy(keepB); anchor.copy(keepA); drift.copy(keepD);
            pos.addVectors(base, drift);
          }
        }
      }
      const ex = pos.x - S.pos.x, ez = pos.z - S.pos.z, eh = Math.sqrt(ex * ex + ez * ez), minR = kind === 'crashed' ? 4.5 : 5;
      if (eh < minR) {
        if (eh > 0.05) { pos.x = S.pos.x + ex * (minR / eh); pos.z = S.pos.z + ez * (minR / eh); }
        else { pos.x = S.pos.x + S.flat.x * minR; pos.z = S.pos.z + S.flat.z * minR; }
        const gy = terrain.getHeight(pos.x, pos.z) + 1.6;
        if (pos.y < gy) pos.y = gy;
      }
      aim.copy(S.pos);
      aim.y += kind === 'crashed' ? 0.3 : 0.9;
      if (kind === 'crashed') aim.addScaledVector(S.vel, 0.18);
      if (!init) { look.copy(aim); lookV.set(0, 0, 0); } else springV(look, lookV, aim, kind === 'crashed' ? 9 : 3.5, rdt);
      const d = Math.max(1, pos.distanceTo(look));
      if (kind === 'crashed') moveK += (clamp(S.speed / 12, 0, 1) - moveK) * follow(S.speed > 1 ? 6 : 1.2, rdt);
      const half = kind === 'crashed' ? 3.3 + 2.6 * moveK - 0.4 * ease(t / 3) : 2.5;
      const fovT = Math.max(clamp(2 * Math.atan(half / d) / DEG, 18, 62), ctl.stripFov(d, kind === 'crashed' ? 1.15 : 0.75));
      fov = init ? fov + (fovT - fov) * follow(2, rdt) : fovT;
      const av = ctl.avoidTarget(S, pos, fov);
      const k = follow(ctl.hasAvoid() ? 5.5 : 2.4, rdt);
      sx += (av.x - sx) * k;
      sy += (av.y - sy) * k;
      offsetLook(tgt, pos, look, sx, sy, fov, ctl.aspect());
      out.pos.copy(pos);
      lookQuat(out.quat, out.pos, tgt, 0, S.right);
      out.fov = fov;
      init = true;
    }
  };
  return shot;
}

const ATTRACT = { eye: new THREE.Vector3(), look: new THREE.Vector3() };
export function attractPose(camera, t, o = {}) {
  const k = o.reduced ? 0.4 : 1;
  const tt = t * k;
  const E = o.eye || { x: 900, y: 1300, z: -3600 }, L = o.look || { x: 620, y: 1180, z: 3600 }, A = o.drift == null ? 1 : o.drift;
  const e = ATTRACT.eye.set(E.x + Math.sin(tt * 0.05) * 90 * A, E.y + Math.sin(tt * 0.07) * 30 * A, E.z + Math.sin(tt * 0.018) * 260 * A);
  if (o.terrain) { const g = o.terrain.getHeight(e.x, e.z) + (o.clear || 60); if (e.y < g) e.y = g; }
  ATTRACT.look.set(L.x + Math.sin(tt * 0.03) * 40 * A, L.y, L.z);
  camera.up.set(0, 1, 0);
  camera.position.copy(e);
  camera.lookAt(ATTRACT.look);
  camera.fov = o.fov || 60;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}

export function createCameraRig(camera, terrain, opts = {}) {
  const cfg = { steps: LOS_STEPS[1] };
  const sight = createSight(terrain);
  const user = { chase: makeChase(terrain, cfg, sight), helmet: makeHelmet(terrain), drone: makeDrone(terrain, cfg, sight) };
  const S = {
    pos: new THREE.Vector3(), anchor: new THREE.Vector3(), vel: new THREE.Vector3(), fwd: new THREE.Vector3(0, 0, -1), flat: new THREE.Vector3(0, 0, -1), right: new THREE.Vector3(1, 0, 0),
    accel: new THREE.Vector3(), speed: 0, live: true, drop: 1, door: false, flipPrep: 0, mode: 'ready', bank: 0, roll: 0, pitchBody: 0, alpha: 0, wing: 0.75, canopy: 0, prox: 999, agl: 999, heading: 0, yawRate: 0, crash: null, turb: 0
  };
  let post = opts.post || null;
  const intro = { on: false, t: 0, plan: null, idx: -1, card: false, skip: false, desc: null, pads: [] };
  const prevPos = new THREE.Vector3(), prevVel = new THREE.Vector3(), accRaw = new THREE.Vector3();
  const curOut = makePose(), fromOut = makePose(), fin = makePose();
  const shakeQ = new THREE.Quaternion(), shakeE = new THREE.Euler(), shakeV = new THREE.Vector3(), buzzQ = new THREE.Quaternion(), buzzP = new THREE.Vector3();
  const capsTmp = [mkCap(), mkCap(), mkCap(), mkCap()];
  const impact = { at: -1e9, point: new THREE.Vector3(), normal: new THREE.Vector3(), hasNormal: false, vdir: new THREE.Vector3(), speed: 0 };
  const jolt = { t: 9, amp: 0 };
  const endCache = { on: false, kind: '', subject: new THREE.Vector3(), pos: new THREE.Vector3() };
  const avoid = { src: null, rect: null, side: 0, checkT: 0, x: 0, y: 0, out: { x: 0, y: 0 } };
  const tv1 = new THREE.Vector3(), tv2 = new THREE.Vector3(), tv3 = new THREE.Vector3();
  let mode = MODES.includes(opts.mode) ? opts.mode : 'chase';
  let shot = user[mode], shotDesc = null, from = null, blendT = 0, blendDur = 0;
  let havePrev = false, prevHeading = 0, lastNow = 0, shakeT = 0, modeWas = null, groundT = 0, nowS = 0, gateAt = null;
  const stats = { ms: 0 };

  function nowSec() { return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000; }

  function viewport() {
    if (typeof window !== 'undefined' && window.innerWidth) return [window.innerWidth, window.innerHeight];
    return [1920, 1080];
  }

  function readAvoid(dt) {
    avoid.checkT -= dt;
    if (avoid.checkT > 0) return;
    avoid.checkT = 0.1;
    const s = avoid.src;
    let r = null;
    try {
      if (typeof s === 'string') { const el = typeof document !== 'undefined' ? document.querySelector(s) : null; r = el ? el.getBoundingClientRect() : null; }
      else if (typeof s === 'function') r = s();
      else if (s && typeof s.getBoundingClientRect === 'function') r = s.isConnected === false ? null : s.getBoundingClientRect();
      else r = s;
    } catch (_) { r = null; }
    if (r && typeof r.getBoundingClientRect === 'function') r = r.getBoundingClientRect();
    if (!r || !(r.right > r.left) || !(r.bottom > r.top)) { avoid.rect = null; avoid.side = 0; return; }
    const [W, H] = viewport();
    avoid.rect = { x0: r.left / W * 2 - 1, x1: r.right / W * 2 - 1, y0: 1 - r.bottom / H * 2, y1: 1 - r.top / H * 2 };
  }

  const endCtl = {
    aspect() { return camera.aspect || 16 / 9; },
    hasAvoid() { return !!avoid.rect; },
    stripFov(d, ext) {
      const R = avoid.rect;
      if (!R || !avoid.side) return 0;
      const w = avoid.side < 0 ? R.x0 + 1 : 1 - R.x1;
      if (w < 0.12) return 0;
      const tv = ext / (Math.max(1, d) * endCtl.aspect() * 0.42 * w);
      return Math.min(78, 2 * Math.atan(tv) / DEG);
    },
    avoidTarget(Sx, pos, fov) {
      const o = avoid.out;
      o.x = 0; o.y = 0;
      const R = avoid.rect;
      if (!R) { avoid.side = 0; return o; }
      const left = R.x0 + 1, right = 1 - R.x1;
      if (Math.max(left, right) < 0.2) { avoid.side = 0; return o; }
      if (!avoid.side) {
        tv1.subVectors(Sx.pos, pos).setY(0);
        const cr = tv1.lengthSq() > 1e-4 ? tv1.normalize() : tv1.set(0, 0, -1);
        const faceRight = Sx.flat.x * -cr.z + Sx.flat.z * cr.x;
        let side = faceRight > 0.15 ? -1 : faceRight < -0.15 ? 1 : left >= right ? -1 : 1;
        if (side < 0 && left < 0.2) side = 1;
        if (side > 0 && right < 0.2) side = -1;
        avoid.side = side;
      }
      o.x = avoid.side < 0 ? -1 + left * 0.5 : 1 - right * 0.5;
      o.y = clamp(-0.06, R.y0 - 1 + 0.2, R.y1 + 1 - 0.2);
      return o;
    },
    valid(pos, Sx, kind) {
      if (pos.distanceToSquared(Sx.pos) < 20) return false;
      tv1.copy(Sx.pos);
      tv1.y += kind === 'crashed' ? 0.35 : 0.9;
      if (clearance(terrain, pos, 0.8) < 0.5) return false;
      if (!sight.free(pos, 0.4)) return false;
      return sight.clear(tv1, pos, 0.3, 12);
    },
    pick(Sx, kind, out, force) {
      if (!force && endCache.on && endCache.kind === kind && endCache.subject.distanceToSquared(Sx.pos) < 2.25 && endCtl.valid(endCache.pos, Sx, kind)) { out.copy(endCache.pos); return; }
      if (!force && kind === 'landed') {
        const d = fin.pos.distanceTo(Sx.pos);
        tv2.subVectors(fin.pos, Sx.pos).setY(0);
        const ahead = tv2.lengthSq() > 1e-4 ? (tv2.x * Sx.flat.x + tv2.z * Sx.flat.z) / tv2.length() : -1;
        if (havePrev && d > 5 && d < 16 && ahead > -0.2 && fin.pos.y - terrain.getHeight(fin.pos.x, fin.pos.z) < 7 && endCtl.valid(fin.pos, Sx, kind)) { out.copy(fin.pos); remember(kind, Sx.pos, out); return; }
      }
      let got;
      if (kind === 'crashed') {
        const v = Sx.vel.length();
        const ahead = v > 0.5 ? tv2.copy(Sx.pos).addScaledVector(Sx.vel, Math.min(1, 8 / v)) : null;
        if (ahead) ahead.y = Math.max(ahead.y, terrain.getHeight(ahead.x, ahead.z) + 0.4);
        got = crashSpot(Sx.pos, out, force ? out : null, ahead);
      } else got = landSpot(Sx.pos, Sx.heading, out, force ? out : fin.pos, null, true);
      if (!got || out.distanceToSquared(Sx.pos) < 25) got = openSpot(Sx.pos, kind === 'crashed' ? 0.4 : 0.9, kind === 'crashed' ? null : Sx.flat, out);
      if (!got) {
        tv2.set(Sx.flat.x * 9, 3, Sx.flat.z * 9).add(Sx.pos);
        keepOut(terrain, tv2, Sx.anchor, 10, 1.6);
        out.copy(tv2);
      }
      remember(kind, Sx.pos, out);
    }
  };

  function remember(kind, subj, pos) {
    endCache.on = true; endCache.kind = kind; endCache.subject.copy(subj); endCache.pos.copy(pos);
  }

  const endShot = makeEnd(terrain, endCtl);
  const doorShot = (() => {
    const eye = new THREE.Vector3(), aim = new THREE.Vector3(), subj = new THREE.Vector3();
    return {
      shake: 0,
      lens: 0.02,
      reset() {},
      update(rdt, gdt, Sx, out) {
        const fx = Sx.flat.x, fz = Sx.flat.z, rx = -fz, rz = fx;
        subj.copy(Sx.pos);
        subj.y += DOOR.subjUp;
        eye.set(subj.x + rx * DOOR.side + fx * DOOR.ahead, subj.y + DOOR.up, subj.z + rz * DOOR.side + fz * DOOR.ahead);
        keepOut(terrain, eye, Sx.anchor, cfg.steps, 1.2);
        offsetLook(aim, eye, subj, DOOR.sx, DOOR.sy, DOOR.fov, camera.aspect || 16 / 9);
        lookQuat(out.quat, eye, aim, 0, Sx.right);
        out.pos.copy(eye);
        out.fov = DOOR.fov;
      }
    };
  })();

  function landSpot(point, heading, out, fromPos, see, liveOk) {
    const fx = -Math.sin(heading || 0), fz = -Math.cos(heading || 0);
    const n = predictCanopy({ mode: 'landed', canopy: 1, pos: point, heading }, capsTmp);
    const useLive = liveOk && sight.live.src === 'hook';
    return findGround(terrain, sight, {
      point, aimUp: 0.9, ref: { x: fx, z: fz }, fan: FAN_FRONT, dists: [10, 8.5, 12], heights: [1.8, 2.7, 4.0],
      caps: useLive ? sight.live.caps : capsTmp, capsN: useLive ? sight.live.n : n, see, from: fromPos,
      score: (a, d, h, dx, dz, c, aim) => frontScore(a) + (h < 3 ? 0.07 : 0) + (d === 10 ? 0.06 : 0.03) - 0.6 * Math.max(0, Math.atan2(c.y - aim.y, hyp(c.x - aim.x, c.z - aim.z)) - 0.35)
    }, out);
  }

  const OPEN_FAN = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2);
  function openSpot(point, aimUp, pref, out) {
    const aim = tv3.copy(point);
    aim.y += aimUp;
    const c = new THREE.Vector3();
    let bestS = -Infinity, found = false;
    const best = new THREE.Vector3();
    for (const a of OPEN_FAN) {
      const dx = Math.sin(a), dz = Math.cos(a);
      for (const d of [8.5, 10.5, 7]) {
        for (const h of [2.4, 4.2, 6.5]) {
          c.set(point.x + dx * d, 0, point.z + dz * d);
          c.y = Math.max(terrain.getHeight(c.x, c.z) + 1.6, point.y + h);
          if (clearance(terrain, c, 1.0) < 0.8) continue;
          if (!sight.terrainClear(aim, c, 0.35, 12)) continue;
          let sc = -openPenalty(terrain, c, aim) * 2 - 0.04 * Math.abs(d - 8.5) - 0.05 * h;
          if (pref) sc += 0.25 * (dx * pref.x + dz * pref.z);
          if (sight.free(c, 0.5)) sc += 0.15;
          if (sight.clear(aim, c, 0.35, 8)) sc += 0.3;
          if (sc > bestS) { bestS = sc; best.copy(c); found = true; }
        }
      }
    }
    if (!found) return null;
    return out.copy(best);
  }

  function crashSpot(point, out, fromPos, ahead) {
    let rx, rz;
    const fresh = nowS - impact.at < 1.5;
    if (fresh && impact.hasNormal && hyp(impact.normal.x, impact.normal.z) > 0.15) { rx = impact.normal.x; rz = impact.normal.z; }
    else {
      const gx = (terrain.getHeight(point.x + 2, point.z) - terrain.getHeight(point.x - 2, point.z)) / 4;
      const gz = (terrain.getHeight(point.x, point.z + 2) - terrain.getHeight(point.x, point.z - 2)) / 4;
      rx = -gx; rz = -gz;
      if (hyp(rx, rz) < 0.08) { rx = -impact.vdir.x; rz = -impact.vdir.z; }
    }
    const rl = hyp(rx, rz) || 1;
    rx /= rl; rz /= rl;
    const vx = impact.vdir.x, vz = impact.vdir.z;
    const wall = fresh && impact.hasNormal && impact.normal.y < 0.5;
    const see = [tv3.copy(point).add(tv1.set(rx * 3, 0.5, rz * 3)), new THREE.Vector3().copy(point).add(tv1.set(rx * 0.8, -5, rz * 0.8))];
    for (const q of see) q.y = Math.max(q.y, terrain.getHeight(q.x, q.z) + 0.5);
    if (ahead) see.push(ahead);
    return findGround(terrain, sight, {
      point, aimUp: 0.4, ref: { x: rx, z: rz }, fan: FAN_ROUND, dists: [12, 9, 15], heights: [2.5, 4.5, 7], rel: true,
      caps: sight.live.caps, capsN: sight.live.n, see, from: fromPos,
      score: (a, d, h, dx, dz, c, aim) => {
        const el = Math.atan2(c.y - aim.y, hyp(c.x - aim.x, c.z - aim.z));
        return (wall ? 0.2 * Math.cos(a) + 0.2 * Math.sin(Math.abs(a)) : 0.1 * Math.cos(a) + 0.3 * Math.sin(Math.abs(a))) + 0.12 * (1 - Math.abs(dx * vx + dz * vz)) + (d === 12 ? 0.05 : 0) - 0.7 * Math.max(0, el - 0.38) - 0.6 * Math.max(0, -el - 0.15);
      }
    }, out);
  }

  const free = { yaw: 0, pitch: 0, ty: 0, tp: 0, vy: 0, vp: 0, drag: null, pad: false, ok: false, q: new THREE.Quaternion(), e: new THREE.Euler(0, 0, 0, 'YXZ'), off: new THREE.Vector3(), aim: new THREE.Vector3(), ax: new THREE.Vector3() };
  function freeDown(e) {
    if (!free.ok || e.button !== 2 || !e.target || e.target.tagName !== 'CANVAS') return;
    free.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  function freeMove(e) {
    const d = free.drag;
    if (!d || e.pointerId !== d.id) return;
    free.ty = clamp(free.ty - (e.clientX - d.x) * 0.0045, -1.3, 1.3);
    free.tp = clamp(free.tp - (e.clientY - d.y) * 0.0035, -0.6, 0.75);
    d.x = e.clientX; d.y = e.clientY;
  }
  function freeUp(e) { if (free.drag && e.pointerId === free.drag.id) free.drag = null; }
  function freePad() {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const g of pads) {
      if (!g || !g.connected) continue;
      const x = g.axes[2] || 0, y = g.axes[3] || 0;
      const dz = (v) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
      const ax = dz(x), ay = dz(y);
      free.pad = ax !== 0 || ay !== 0;
      if (free.pad) { free.ty = -ax * 2.4; free.tp = -ay * 0.6; }
      return;
    }
    free.pad = false;
  }
  function introKey(e) { if (intro.on && !e.repeat && !INTRO_PASS.has(e.code)) intro.skip = true; }
  const keyTarget = opts.keyTarget || (typeof window !== 'undefined' ? window : null);
  if (keyTarget) {
    keyTarget.addEventListener('keydown', introKey, true);
    keyTarget.addEventListener('pointerdown', freeDown, true);
    keyTarget.addEventListener('pointermove', freeMove, true);
    keyTarget.addEventListener('pointerup', freeUp, true);
    keyTarget.addEventListener('pointercancel', freeUp, true);
    keyTarget.addEventListener('contextmenu', (e) => { if (e.target && e.target.tagName === 'CANVAS') e.preventDefault(); }, true);
  }

  function introPads() {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let hit = false;
    for (let i = 0; i < pads.length; i++) {
      const g = pads[i];
      if (!g || !g.connected) continue;
      const was = intro.pads[i] || [];
      const now = g.buttons.map((b) => !!(b && b.pressed));
      for (let k = 0; k < now.length; k++) if (now[k] && !was[k] && k !== 6 && k !== 7) hit = true;
      intro.pads[i] = now;
    }
    return hit;
  }

  function setCard(on) {
    if (on === intro.card) return;
    intro.card = on;
    const d = intro.desc;
    if (d && typeof d.onCard === 'function') { try { d.onCard(on ? intro.plan.card : null); } catch (_) {} }
  }

  function endIntro(blend) {
    if (!intro.on) return;
    intro.on = false;
    setCard(false);
    shotDesc = null;
    begin(idleShot(), blend);
    if (post && post.setDof) { try { post.setDof(10, 0); } catch (_) {} }
    const d = intro.desc;
    if (d && typeof d.onEnd === 'function') { try { d.onEnd(intro.skip ? 'skip' : 'done'); } catch (_) {} }
  }

  function introCard(d, E) {
    if (d.card) return d.card;
    const bits = ['Exit ' + Math.round(E.y - 1) + ' m'];
    const n = Array.isArray(d.gates) ? d.gates.length : 0;
    if (n) bits.push(n + (n === 1 ? ' gate' : ' gates'));
    if (d.landing && Number.isFinite(d.landing.x)) bits.push((hyp(d.landing.x - E.x, d.landing.z - E.z) / 1000).toFixed(1) + ' km');
    return { kicker: d.kicker || 'Lauterbrunnen', name: d.name || '', sub: bits.join(' · '), season: d.season || null };
  }

  function planIntro(d) {
    const E = new THREE.Vector3(d.pos.x, d.pos.y, d.pos.z);
    const h = d.heading || 0;
    const fx = -Math.sin(h), fz = -Math.cos(h), rx = -fz, rz = fx;
    const g0 = Array.isArray(d.gates) && d.gates.length ? d.gates[0] : null;
    const G = g0 ? new THREE.Vector3(g0.x, g0.y, g0.z) : new THREE.Vector3(E.x + fx * 320, E.y - 140, E.z + fz * 320);
    const pil = E.clone();
    pil.y += 0.7;
    const hl = terrain.getHeight(E.x - rx * 40, E.z - rz * 40), hr = terrain.getHeight(E.x + rx * 40, E.z + rz * 40);
    const s0 = hr < hl ? 1 : -1;
    const calm = !!rig.reduced;
    const ok = (p, r) => clearance(terrain, p, r) > 3 && sight.free(p, 1.0);
    const see = (a, b) => sight.clear(a, b, 0.4, 14);
    const shots = [];
    let t = 0;
    let P = null, bestP = -Infinity;
    for (const s of [s0, -s0]) {
      for (const [L, a, u] of [[48, 8, 8], [60, 2, 14], [38, 14, 4], [70, -6, 22], [32, 20, 10]]) {
        const c0 = new THREE.Vector3(E.x + rx * L * s + fx * a, E.y + u, E.z + rz * L * s + fz * a);
        const c1 = new THREE.Vector3(c0.x + fx * (calm ? 6 : 12), c0.y - (calm ? 1 : 2), c0.z + fz * (calm ? 6 : 12));
        if (clearance(terrain, c0, 8) < 10 || clearance(terrain, c1, 8) < 10 || clearance(terrain, c0, 22) < 5 || clearance(terrain, c1, 22) < 5 || !sight.free(c0, 1.5) || !sight.free(c1, 1.5)) continue;
        if (!see(c0, pil) || !see(c1, pil)) continue;
        const gs = losFraction(terrain, c1, G, 1.0, 18) >= 1;
        const sc = (gs ? 1 : 0) + (s === s0 ? 0.2 : 0) + Math.min(40, clearance(terrain, c1, 8)) * 0.01 - Math.abs(L - 48) * 0.005;
        if (sc > bestP) { bestP = sc; P = { c0, c1, gs }; }
      }
    }
    if (P) {
      const l0 = E.clone().lerp(G, P.gs ? 0.42 : 0.2), l1 = E.clone().lerp(G, P.gs ? 0.3 : 0.12);
      shots.push({ t, name: 'establish', desc: { type: 'move', from: P.c0, to: P.c1, look: l0, lookTo: l1, track: 0.7, aimUp: 0.9, frame: 9, fovMin: 18, fovMax: 50, dur: 2.25, dof: 0, guard: 0.6 } });
      t += 2.0;
    }
    let A = null, bestA = -Infinity;
    if (!P) {
      for (const s of [s0, -s0]) {
        for (const [back, side, up] of [[46, 22, 26], [34, 16, 20], [58, 28, 38], [28, 12, 30], [40, 8, 52], [22, 18, 16]]) {
          const a0 = new THREE.Vector3(E.x - fx * back + rx * side * s, E.y + up, E.z - fz * back + rz * side * s);
          const k = calm ? 0.82 : 0.62;
          const a1 = new THREE.Vector3(E.x - fx * back * k + rx * side * (0.5 + k * 0.4) * s, E.y + up * (0.5 + k * 0.4), E.z - fz * back * k + rz * side * (0.5 + k * 0.4) * s);
          if (!ok(a0, 4) || !ok(a1, 4) || !see(a0, pil) || !see(a1, pil)) continue;
          const gs = losFraction(terrain, a1, G, 1.0, 18) >= 1;
          const sc = (gs ? 1 : 0) + (s === s0 ? 0.15 : 0) - Math.abs(back - 40) * 0.006;
          if (sc > bestA) { bestA = sc; A = { a0, a1, gs }; }
        }
      }
    }
    if (!P && A) {
      const lookA = E.clone().lerp(G, A.gs ? 0.5 : 0.25);
      const lookB = E.clone().lerp(G, A.gs ? 0.22 : 0.1);
      lookB.y = Math.min(lookB.y, pil.y - 2);
      shots.push({ t, name: 'establish', desc: { type: 'move', from: A.a0, to: A.a1, look: lookA, lookTo: lookB, fov: 60, fovTo: 55, dur: 2.25, dof: 0.06, guard: 0.62, aimUp: 0.9 } });
      t += 2.0;
    } else if (!P) {
      for (const [ah, lat, up] of [[150, 90, 30], [120, -80, 40], [200, 60, 10]]) {
        const c = new THREE.Vector3(E.x + fx * ah + rx * lat * s0, E.y + up, E.z + fz * ah + rz * lat * s0);
        if (!ok(c, 8) || !see(c, pil)) continue;
        shots.push({ t, name: 'establish', desc: { type: 'move', from: c, to: c.clone().lerp(E, calm ? 0.06 : 0.14), look: E, lookTo: pil, fov: 34, fovTo: 29, dur: 2.25, dof: 0.05 } });
        t += 2.0;
        break;
      }
    }
    let B = null;
    for (const [ah, lat, up] of [[17, 6, -2.5], [15, -6, -1.5], [20, 4, -4], [13, 8, 0.5], [22, -3, -6], [12, 5, 2]]) {
      const c0 = new THREE.Vector3(E.x + fx * ah + rx * lat * s0, E.y + up, E.z + fz * ah + rz * lat * s0);
      const k = calm ? 0.9 : 0.78;
      const c1 = new THREE.Vector3(E.x + fx * ah * k + rx * lat * (k + 0.07) * s0, E.y + up * k, E.z + fz * ah * k + rz * lat * (k + 0.07) * s0);
      if (clearance(terrain, c0, 5) < 6 || clearance(terrain, c1, 5) < 5 || !sight.free(c0, 0.8) || !sight.free(c1, 0.8) || !see(c0, pil) || !see(c1, pil)) continue;
      B = { c0, c1 };
      break;
    }
    if (B) {
      shots.push({ t, name: 'edge', desc: { type: 'move', from: B.c0, to: B.c1, look: pil, lookTo: pil, track: 1, aimUp: 0.45, frame: 3.1, fovMin: 12, fovMax: 46, dur: 1.8, dof: 0 } });
      t += 1.5;
    }
    if (!shots.length) return null;
    return { shots, end: t, cardOn: 0.2, cardOff: Math.max(1.5, t - 0.4), card: introCard(d, E) };
  }

  function makeShot(desc) {
    if (desc.type === 'chase' || desc.type === 'helmet' || desc.type === 'drone') return user[desc.type];
    if (desc.type === 'end') return endShot;
    if (desc.type === 'fixed') return makeFixed(terrain, desc);
    if (desc.type === 'move') return makeMove(terrain, desc);
    return makeTrack(terrain, desc, cfg, sight);
  }

  function begin(next, blend) {
    if (next === shot) return;
    if (from && next === from && blend > 0) {
      const w = ease(blendT / Math.max(1e-3, blendDur));
      from = shot; shot = next; blendDur = blend; blendT = (1 - w) * blend;
      return;
    }
    if (blend > 0) { from = shot; blendT = 0; blendDur = blend; } else { from = null; if (post && typeof post.resetHistory === 'function') { try { post.resetHistory(); } catch (_) {} } }
    next.reset();
    shot = next;
  }

  const isGround = (m) => m === 'landed' || m === 'crashed';
  function idleShot() {
    return isGround(S.mode) ? endShot : user[mode];
  }

  function readSubject(f, gdt) {
    S.pos.copy(f.pos);
    S.vel.copy(f.vel);
    S.speed = S.vel.length();
    S.mode = f.mode || 'wingsuit';
    S.bank = f.bank || 0;
    S.roll = f.roll || 0;
    S.pitchBody = f.pitchBody || 0;
    S.alpha = f.alpha || 0;
    S.wing = f.wing == null ? 0.75 : f.wing;
    S.canopy = f.canopy || 0;
    S.prox = Number.isFinite(f.proximity) ? f.proximity : 999;
    if (f.near && Number.isFinite(f.near.dist) && f.near.dist < S.prox) S.prox = f.near.dist;
    S.live = !f.replay;
    S.agl = Number.isFinite(f.agl) ? f.agl : 999;
    S.heading = f.heading || 0;
    S.crash = f.crash || null;
    S.turb = Number.isFinite(f.turbulence) ? f.turbulence : 0;
    S.drop = f.drop && Number.isFinite(f.drop.progress) ? f.drop.progress : 1;
    S.door = !!(f.drop && f.drop.door);
    S.flipPrep = Number.isFinite(f.flipPrep) ? f.flipPrep : 0;
    const hx = -Math.sin(S.heading), hz = -Math.cos(S.heading);
    if (S.speed > 2) S.fwd.copy(S.vel).divideScalar(S.speed);
    else S.fwd.set(hx, -0.15, hz).normalize();
    S.flat.set(S.fwd.x, 0, S.fwd.z);
    if (S.flat.lengthSq() < 1e-4 || isGround(S.mode)) S.flat.set(hx, 0, hz);
    S.flat.normalize();
    S.right.set(-S.flat.z, 0, S.flat.x);
    S.anchor.copy(S.pos);
    if (S.mode === 'ready' || isGround(S.mode)) S.anchor.y += 1;
    if (havePrev && gdt > 1e-5) {
      const yr = wrap(S.heading - prevHeading) / gdt;
      S.yawRate += (clamp(yr, -3, 3) - S.yawRate) * follow(6, gdt);
      accRaw.subVectors(S.vel, prevVel).divideScalar(gdt).clampLength(0, 60);
      S.accel.lerp(accRaw, follow(4, gdt));
    } else if (!havePrev) { S.yawRate = 0; S.accel.set(0, 0, 0); }
    prevHeading = S.heading;
    prevVel.copy(S.vel);
  }

  function onMode(prev, next, preSpeed, replayView) {
    groundT = 0;
    if (next === 'crashed' && (prev === 'wingsuit' || prev === 'canopy')) {
      jolt.t = 0;
      jolt.amp = clamp(preSpeed / 42, 0.35, 1.15);
      if (nowS - impact.at > 0.6) {
        impact.at = nowS;
        impact.point.copy(S.pos);
        impact.hasNormal = false;
        impact.speed = preSpeed;
      }
      const cr = S.crash;
      if (cr && cr.point && Number.isFinite(cr.point.x)) {
        impact.point.copy(cr.point);
        if (cr.normal && Number.isFinite(cr.normal.x)) { impact.normal.copy(cr.normal); impact.hasNormal = true; }
      }
      if (prevVel.lengthSq() > 0.25 || impact.vdir.lengthSq() < 0.5) {
        const l = hyp(prevVel.x, prevVel.z);
        if (l > 0.5) impact.vdir.set(prevVel.x / l, 0, prevVel.z / l); else impact.vdir.copy(S.flat);
      }
    }
    if (!replayView && (next === 'ready' || next === 'wingsuit')) endCache.on = false;
  }

  const rig = {
    get mode() { return mode; },
    get shot() { return shotDesc; },
    get blending() { return !!from; },
    get endShot() { return shot === endShot ? { kind: endShot.kind, pos: endShot.pos.clone(), offset: endShot.offset } : null; },
    pose: fin,
    stats,
    sight,
    shakeScale: opts.shake == null ? 1 : opts.shake,
    setMode(m, blend = 0.55) {
      if (!MODES.includes(m)) return mode;
      mode = m;
      if (!shotDesc && shot !== endShot) begin(user[m], blend);
      return mode;
    },
    cycle(blend = 0.55) { return rig.setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length], blend); },
    setShot(desc, blend = 0) {
      shotDesc = desc || null;
      begin(desc ? makeShot(desc) : idleShot(), blend);
    },
    setObstacles(o) { sight.set(o); return rig; },
    setPost(p) { post = p || null; return rig; },
    reduced: !!opts.reduced,
    fovBias: 0,
    kick(deg) { user.chase.kick(deg); },
    lens: 0,
    lensScale: 1,
    get introActive() { return intro.on; },
    get freeLook() { return { yaw: +free.yaw.toFixed(3), pitch: +free.pitch.toFixed(3), active: !!(free.drag || free.pad), mouse: !!free.drag }; },
    get introInfo() { return intro.on ? { t: +intro.t.toFixed(2), end: intro.plan.end, shot: intro.idx >= 0 ? intro.plan.shots[intro.idx].name : null, card: intro.card } : null; },
    intro(d) {
      if (!d || !d.pos) return null;
      if (intro.on) endIntro(0);
      const plan = planIntro(d);
      if (!plan) return null;
      intro.on = true; intro.t = 0; intro.idx = 0; intro.plan = plan; intro.desc = d; intro.skip = false; intro.card = false;
      introPads();
      shotDesc = plan.shots[0].desc;
      from = null;
      begin(makeShot(shotDesc), 0);
      return { dur: +plan.end.toFixed(2), shots: plan.shots.map((x) => x.name), card: plan.card };
    },
    skipIntro() { if (intro.on) { intro.skip = true; endIntro(0.5); } },
    setAvoid(src) { avoid.src = src || null; avoid.checkT = 0; avoid.rect = null; avoid.side = 0; return rig; },
    impact(e) {
      if (!e) return;
      const p = e.point || e.pos || (Number.isFinite(e.x) ? e : null);
      nowS = nowSec();
      impact.at = nowS;
      if (p && Number.isFinite(p.x)) impact.point.set(p.x, p.y, p.z); else impact.point.copy(S.pos);
      const n = e.normal || (Number.isFinite(e.nx) ? { x: e.nx, y: e.ny, z: e.nz } : null);
      impact.hasNormal = !!(n && Number.isFinite(n.x));
      if (impact.hasNormal) impact.normal.set(n.x, n.y, n.z);
      impact.speed = typeof e.speed === 'number' ? e.speed : S.speed;
    },
    groundShot(o = {}) {
      const kind = o.kind || 'landing';
      const P = tv3.set(o.point.x, o.point.y, o.point.z);
      const out = new THREE.Vector3();
      let got;
      if (kind === 'crash') {
        if (o.vdir) impact.vdir.set(o.vdir.x, 0, o.vdir.z).normalize();
        const keep = { at: impact.at, has: impact.hasNormal };
        if (o.normal) { impact.normal.set(o.normal.x, o.normal.y, o.normal.z); impact.hasNormal = true; impact.at = nowSec(); nowS = impact.at; }
        got = crashSpot(P.clone(), out, null);
        if (o.normal) { impact.at = keep.at; impact.hasNormal = keep.has; }
      } else {
        const heading = o.heading != null ? o.heading : o.fwd ? Math.atan2(-o.fwd.x, -o.fwd.z) : 0;
        got = landSpot(P.clone(), heading, out, null, o.see || null);
      }
      if (!got) return null;
      return kind === 'crash' ? { type: 'fixed', pos: out, frame: 4.2, fovMin: 18, fovMax: 62, pan: 8, aimUp: 0.35 } : { type: 'fixed', pos: out, frame: o.frame || 3.0, frameAir: 6.0, aimAir: 3.0, fovMin: 20, fovMax: 62, pan: 8 };
    },
    snap() {
      if (intro.on) endIntro(0);
      from = null;
      for (const s of Object.values(user)) s.reset();
      endShot.reset();
      shot.reset();
      havePrev = false;
    },
    setQuality(level) {
      const l = clamp(level | 0, 0, 2);
      cfg.steps = LOS_STEPS[l];
    },
    update(dt, ctx = {}) {
      const t0 = performance.now();
      const f = ctx.subject || ctx.flyer;
      if (!f || !f.pos) return;
      const now = t0 / 1000;
      nowS = now;
      if (lastNow && now - lastNow > 0.5) rig.snap();
      lastNow = now;
      const paused = ctx.screen === 'pause';
      const rdt = paused ? 0 : Math.min(dt, 0.1);
      const ts = ctx.timeScale == null ? 1 : ctx.timeScale;
      const gdt = rdt * ts;
      if (havePrev && prevPos.distanceToSquared(f.pos) > 3600) rig.snap();
      const preSpeed = havePrev ? prevVel.length() : 0;
      readSubject(f, gdt);
      prevPos.copy(f.pos);
      sight.setLive(S);
      sight.ignoreTree(f.snag && f.snag.tree ? f.snag.tree : null);
      if (S.mode !== modeWas) { if (modeWas !== null) onMode(modeWas, S.mode, preSpeed, !!f.replay); modeWas = S.mode; }
      if (isGround(S.mode)) groundT += rdt;
      if (avoid.src) readAvoid(rdt); else avoid.rect = null;
      if (intro.on) {
        intro.t += rdt;
        if (introPads()) intro.skip = true;
        if (intro.skip || intro.t >= intro.plan.end || S.mode !== 'ready') {
          tv1.set(S.pos.x - S.flat.x * 7, S.pos.y + 3, S.pos.z - S.flat.z * 7);
          const open = losFraction(terrain, fin.pos, tv1, 0.6, 12) >= 1 && losFraction(terrain, fin.pos, S.pos, 0.6, 12) >= 1;
          endIntro(open ? (intro.skip ? 0.5 : 1.15) : 0);
        }
        else {
          const P = intro.plan;
          while (intro.idx + 1 < P.shots.length && P.shots[intro.idx + 1].t <= intro.t) {
            intro.idx++;
            shotDesc = P.shots[intro.idx].desc;
            begin(makeShot(shotDesc), 0);
          }
          setCard(intro.t >= P.cardOn && intro.t < P.cardOff);
        }
      }
      if (!shotDesc && !intro.on) {
        if (S.door && shot !== doorShot) begin(doorShot, 0);
        else if (!S.door && shot === doorShot) begin(user[mode], DOOR.blend);
      }
      if (!shotDesc) {
        if (isGround(S.mode) && shot !== endShot && groundT >= END_DELAY[S.mode]) begin(endShot, 0);
        else if (!isGround(S.mode) && shot === endShot) begin(user[mode], 0);
      }
      shot.update(rdt, gdt, S, curOut);
      let shakeW = shot.shake;
      if (from) {
        blendT += rdt;
        const w = ease(blendT / blendDur);
        if (w >= 1) {
          from = null;
          fin.pos.copy(curOut.pos); fin.quat.copy(curOut.quat); fin.fov = curOut.fov;
        } else {
          from.update(rdt, gdt, S, fromOut);
          if (isGround(S.mode) || (S.mode === 'canopy' && S.agl < 8)) {
            const ax = fromOut.pos.x - S.pos.x, az = fromOut.pos.z - S.pos.z, bx = curOut.pos.x - S.pos.x, bz = curOut.pos.z - S.pos.z;
            const ra = Math.sqrt(ax * ax + az * az), rb = Math.sqrt(bx * bx + bz * bz);
            const aa = Math.atan2(az, ax), ab = Math.atan2(bz, bx);
            const ang = aa + wrap(ab - aa) * w, rad = Math.max(3.5, ra + (rb - ra) * w);
            fin.pos.set(S.pos.x + Math.cos(ang) * rad, fromOut.pos.y + (curOut.pos.y - fromOut.pos.y) * w, S.pos.z + Math.sin(ang) * rad);
          } else fin.pos.lerpVectors(fromOut.pos, curOut.pos, w);
          fin.quat.slerpQuaternions(fromOut.quat, curOut.quat, w);
          fin.fov = fromOut.fov + (curOut.fov - fromOut.fov) * w;
          shakeW = from.shake + (shot.shake - from.shake) * w;
          const gb = isGround(S.mode) || (S.mode === 'canopy' && S.agl < 8);
          keepOut(terrain, fin.pos, gb ? null : S.anchor, cfg.steps, gb ? 1.4 : 0.9);
          if (!intro.on && !shotDesc && (S.mode === 'wingsuit' || S.mode === 'ready')) {
            tv1.set(0, 0, -1).applyQuaternion(fin.quat);
            tv2.subVectors(S.anchor, fin.pos);
            const L = tv2.length();
            if (L > 0.5) {
              tv2.divideScalar(L);
              const ang = Math.acos(clamp(tv1.dot(tv2), -1, 1)), maxA = fin.fov * DEG * 0.5 * 0.75;
              if (ang > maxA) { tv3.copy(tv1).lerp(tv2, 1 - maxA / ang).normalize(); shakeQ.setFromUnitVectors(tv1, tv3); fin.quat.premultiply(shakeQ); }
            }
          }
        }
      } else {
        fin.pos.copy(curOut.pos); fin.quat.copy(curOut.quat); fin.fov = curOut.fov;
      }
      user.helmet.shakeScale = rig.shakeScale;
      user.helmet.reduced = !!rig.reduced;
      user.helmet.wide = !!(post && typeof post.setLens === 'function');
      cfg.reduced = !!rig.reduced;
      cfg.fovBias = rig.fovBias || 0;
      const lg = ctx.run && ctx.run.lastGate;
      if (lg && lg.at !== gateAt) { if (gateAt !== null && lg.ok !== false && !f.replay && S.mode === 'wingsuit') user.chase.kick(3); gateAt = lg.at; }
      shakeT += gdt;
      if (S.mode === 'wingsuit' && shakeW > 0 && rig.shakeScale > 0) {
        const q = clamp((S.speed - 28) / 42, 0, 1);
        const near = clamp(1 - S.prox / 16, 0, 1);
        const amp = (q * q * 0.3 + near * q * 0.9 + clamp(S.turb, 0, 1) * 0.35 * q) * rig.shakeScale * shakeW;
        if (amp > 1e-4) {
          const lx = Math.sin(TAU * 0.83 * shakeT + 1.3) * 0.6 + Math.sin(TAU * 1.37 * shakeT + 0.2) * 0.4;
          const ly = Math.sin(TAU * 0.71 * shakeT + 2.1) * 0.6 + Math.sin(TAU * 1.19 * shakeT + 3.3) * 0.4;
          shakeV.set(lx * 0.012 * amp, ly * 0.01 * amp, 0).applyQuaternion(fin.quat);
          fin.pos.add(shakeV);
          shakeE.set(ly * 0.0012 * amp, lx * 0.001 * amp, 0);
          shakeQ.setFromEuler(shakeE);
          fin.quat.multiply(shakeQ);
        }
        if (S.live && !rig.reduced && rdt > 0) {
          const kmh = S.speed * 3.6;
          const nr = clamp(1 - S.prox / BUZZ.nearR, 0, 1);
          const slowK = ease((gdt / rdt - BUZZ.slowFrom) / BUZZ.slowSpan);
          const deg = (BUZZ.top * ease((kmh - BUZZ.topFrom) / BUZZ.topSpan) + BUZZ.near * nr * nr * ease((kmh - BUZZ.fastFrom) / BUZZ.fastSpan)) * slowK * rig.shakeScale * shakeW;
          if (deg > 0.004) {
            const bt = nowS, gm = 0.7 + 0.3 * Math.sin(TAU * 0.9 * bt) * Math.sin(TAU * 1.7 * bt + 1.1), a = deg * gm * DEG;
            shakeE.set(buzz(bt, 8.9, 13.1, 18.7, 1.9) * a * 0.8, buzz(bt, 7.3, 11.9, 17.1, 0.3) * a, buzz(bt, 6.1, 10.7, 15.3, 3.7) * a * 0.6);
            shakeQ.setFromEuler(shakeE);
            buzzQ.copy(fin.quat).multiply(shakeQ);
            shakeQ.copy(fin.quat).invert();
            buzzQ.multiply(shakeQ);
            buzzP.copy(fin.pos).lerp(S.anchor, BUZZ.pivot);
            shakeV.subVectors(fin.pos, buzzP).applyQuaternion(buzzQ);
            fin.pos.copy(buzzP).add(shakeV);
            fin.quat.premultiply(buzzQ);
          }
        }
      }
      if (jolt.t < 0.7) {
        jolt.t += rdt;
        const k = Math.exp(-jolt.t * 7.5) * jolt.amp * rig.shakeScale;
        if (k > 1e-3) {
          const tt = jolt.t;
          shakeV.set(nz(tt * 31, 8.1) * 0.22 * k, nz(tt * 27, 9.3) * 0.18 * k - 0.08 * k, 0).applyQuaternion(fin.quat);
          fin.pos.add(shakeV);
          shakeE.set(nz(tt * 23, 2.2) * 0.022 * k, nz(tt * 29, 3.4) * 0.018 * k, nz(tt * 19, 4.6) * 0.028 * k);
          shakeQ.setFromEuler(shakeE);
          fin.quat.multiply(shakeQ);
        }
      }
      free.ok = !paused && !shotDesc && !intro.on && !from && (shot === user.chase || shot === user.helmet) && (S.mode === 'wingsuit' || S.mode === 'canopy' || S.mode === 'ready') && ctx.screen === 'play';
      if (free.ok) freePad(); else { free.drag = null; free.pad = false; }
      if (!free.drag && !free.pad) { free.ty = 0; free.tp = 0; }
      if (free.drag || free.pad) {
        const fk = follow(14, rdt);
        free.yaw += (free.ty - free.yaw) * fk;
        free.pitch += (free.tp - free.pitch) * fk;
        free.vy = 0; free.vp = 0;
      } else if (rdt > 0) {
        const inp = ctx.input;
        const steering = !!inp && (Math.abs(inp.roll || 0) > 0.3 || Math.abs(inp.pitch || 0) > 0.3);
        const w = CHASE.lookBack * (steering ? 2 : 1), a = 1 + 2 * rdt * w, h2 = rdt * rdt * w * w, inv = 1 / (a + h2);
        const ny = (a * free.yaw + rdt * free.vy) * inv, np = (a * free.pitch + rdt * free.vp) * inv;
        free.vy = (free.vy - rdt * w * w * free.yaw) * inv; free.vp = (free.vp - rdt * w * w * free.pitch) * inv;
        free.yaw = ny; free.pitch = np;
      }
      if (!free.ok) { free.yaw *= 1 - follow(6, rdt); free.pitch *= 1 - follow(6, rdt); }
      if (Math.abs(free.yaw) > 1e-4 || Math.abs(free.pitch) > 1e-4) {
        if (shot === user.helmet) {
          free.e.set(free.pitch * 0.8, free.yaw * 0.55, 0, 'YXZ');
          free.q.setFromEuler(free.e);
          fin.quat.multiply(free.q);
        } else {
          free.aim.copy(S.pos);
          free.aim.y += 0.6;
          free.off.subVectors(fin.pos, free.aim).applyAxisAngle(UP, free.yaw);
          free.ax.set(1, 0, 0).applyQuaternion(fin.quat).applyAxisAngle(UP, free.yaw);
          free.ax.y = 0;
          if (free.ax.lengthSq() > 1e-6) free.off.applyAxisAngle(free.ax.normalize(), -free.pitch);
          fin.pos.copy(free.aim).add(free.off);
          keepOut(terrain, fin.pos, S.anchor, cfg.steps, 1.0);
          lookQuat(fin.quat, fin.pos, free.aim, 0, S.right);
        }
      }
      if (intro.on && post && post.setDof && shotDesc) { try { post.setDof(Math.max(1, fin.pos.distanceTo(S.pos)), shotDesc.dof || 0); } catch (_) {} }
      const lw = from ? (from.lens || 0) + ((shot.lens || 0) - (from.lens || 0)) * ease(blendT / Math.max(1e-3, blendDur)) : shot.lens || 0;
      rig.lens = lw * rig.lensScale;
      if (post && typeof post.setLens === 'function') { try { post.setLens(rig.lens); } catch (_) {} }
      camera.position.copy(fin.pos);
      camera.quaternion.copy(fin.quat);
      if (Math.abs(camera.fov - fin.fov) > 0.01) { camera.fov = fin.fov; camera.updateProjectionMatrix(); }
      camera.updateMatrixWorld();
      havePrev = true;
      stats.ms = performance.now() - t0;
    }
  };
  return rig;
}
