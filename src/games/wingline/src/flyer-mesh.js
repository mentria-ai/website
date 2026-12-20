import * as THREE from 'three';
import { createCanopyMesh, updateCanopyMesh, canopySwing, canopyFlight, canopyGround, canopyAnchor, DEPLOY, onBrandMark, brandMarkTexture } from './canopy-mesh.js';
import * as canopyMod from './canopy-mesh.js';

const D2R = Math.PI / 180;
const COL = {
  orange: new THREE.Color(0xff5a1f),
  orangeDark: new THREE.Color(0xcf4512),
  charcoal: new THREE.Color(0x2a3037),
  charcoalDark: new THREE.Color(0x1a1d21),
  grey: new THREE.Color(0x4a525b),
  white: new THREE.Color(0xeeebe4),
  black: new THREE.Color(0x0c0d0f),
  helmet: new THREE.Color(0xecebe6),
  glove: new THREE.Color(0x1b1e22),
  sole: new THREE.Color(0x6a6864),
  lens: new THREE.Color(0x040507),
  bootie: new THREE.Color(0xff5a1f)
};

const AXIAL = [
  ['root', null, [0, 0, 0]],
  ['pelvis', 'root', [0, 0, 0.05]],
  ['spine', 'root', [0, 0, -0.03]],
  ['chest', 'spine', [0, 0, -0.22]],
  ['neck', 'chest', [0, 0.005, -0.47]],
  ['head', 'neck', [0, 0, -0.55]]
];
const LIMBS = [
  ['thigh', 'pelvis', [0.095, -0.005, 0.09]],
  ['shin', 'thigh', [0.095, -0.005, 0.53]],
  ['foot', 'shin', [0.095, 0, 0.955]],
  ['clav', 'chest', [0.03, 0, -0.42]],
  ['arm', 'clav', [0.185, 0.02, -0.445]],
  ['fore', 'arm', [0.475, 0.02, -0.445]],
  ['hand', 'fore', [0.745, 0.02, -0.445]]
];
const TAIL = { root: [0, 0, 0.001], pelvis: [0, 0, 0.14], spine: [0, 0, -0.21], chest: [0, 0, -0.45], neck: [0, 0.003, -0.55], head: [0, -0.01, -0.79], hand: [0.95, 0.012, -0.447], foot: [0.098, -0.17, 1.005] };

const POSES = {
  open: { spine: [3, 0, 0], chest: [4, 0, 0], neck: [30, 0, 0], head: [30, 0, 0], clav: [0, 0, 3], arm: [0, -26, 5], fore: [0, -6, 0], hand: [0, -4, -4], thigh: [-6, 10, 0], shin: [-5, 0, 0], foot: [-76, 0, 0] },
  tuck: { spine: [1, 0, 0], chest: [2, 0, 0], neck: [34, 0, 0], head: [32, 0, 0], clav: [0, 0, 4], arm: [0, -79, 9], fore: [0, -3, 0], hand: [0, 4, -4], thigh: [-3, -3.5, 0], shin: [-3, 0, 0], foot: [-80, 0, 0] },
  flare: { spine: [-2, 0, 0], chest: [-3, 0, 0], neck: [40, 0, 0], head: [34, 0, 0], clav: [0, 0, -2], arm: [0, -14, -14], fore: [0, -4, -6], hand: [0, 0, -10], thigh: [18, 11, 0], shin: [-14, 0, 0], foot: [-45, 0, 0] },
  stand: { spine: [0, 0, 0], chest: [-1, 0, 0], neck: [-4, 0, 0], head: [-8, 0, 0], clav: [0, 0, -4], arm: [0, -82, -9], fore: [0, -6, -16], hand: [0, 4, 0], thigh: [3, 0.5, 0], shin: [-7, 0, 0], foot: [4, 0, 0] },
  push: { spine: [4, 0, 0], chest: [6, 0, 0], neck: [22, 0, 0], head: [14, 0, 0], clav: [0, 0, 8], arm: [0, 55, -28], fore: [0, 8, -10], hand: [0, 0, 0], thigh: [-4, 1, 0], shin: [-2, 0, 0], foot: [-40, 0, 0] },
  spread: { spine: [4, 0, 0], chest: [5, 0, 0], neck: [32, 0, 0], head: [30, 0, 0], clav: [0, 0, 6], arm: [0, -10, 10], fore: [0, -4, 0], hand: [0, 0, -4], thigh: [-8, 2, 0], shin: [-4, 0, 0], foot: [-76, 0, 0] },
  wait: { spine: [-4, 0, 0], chest: [-4, 0, 0], neck: [18, 0, 0], head: [18, 0, 0], clav: [0, 0, 6], arm: [0, -52, -6], fore: [0, -38, -10], hand: [0, 0, 0], thigh: [12, 1, 0], shin: [-14, 0, 0], foot: [-30, 0, 0] },
  hang: { spine: [0, 0, 0], chest: [0, 0, 0], neck: [-6, 0, 0], head: [-10, 0, 0], clav: [0, 0, 8], arm: [0, 18, -42], fore: [0, 30, -45], hand: [0, 0, 0], thigh: [16, 2, 0], shin: [-18, 0, 0], foot: [10, 0, 0] },
  land: { spine: [6, 0, 0], chest: [6, 0, 0], neck: [-10, 0, 0], head: [-6, 0, 0], clav: [0, 0, 0], arm: [0, -66, -26], fore: [0, -10, -34], hand: [0, 0, 0], thigh: [44, 2, 0], shin: [-66, 0, 0], foot: [26, 0, 0] },
  crash: { spine: [-6, 0, 4], chest: [-8, 0, 6], neck: [-20, 0, 18], head: [-10, 0, 10], clav: [0, 0, 0], arm: [0, -40, -20], fore: [0, -50, -10], hand: [0, 10, 0], thigh: [30, 14, 0], shin: [-50, 0, 0], foot: [10, 0, 0] },
  crouch: { spine: [-12, 0, 0], chest: [-8, 0, 0], neck: [14, 0, 0], head: [12, 0, 0], clav: [0, 0, 6], arm: [0, -68, 30], fore: [0, -18, 0], hand: [0, 0, 0], thigh: [40, 1.5, 0], shin: [-58, 0, 0], foot: [22, 0, 0] },
  launch: { spine: [10, 0, 0], chest: [8, 0, 0], neck: [20, 0, 0], head: [16, 0, 0], clav: [0, 0, 6], arm: [0, -62, 26], fore: [0, -8, 0], hand: [0, 0, -6], thigh: [-10, 1, 0], shin: [-6, 0, 0], foot: [-40, 0, 0] },
  prone: { spine: [6, 0, 0], chest: [4, 0, 0], neck: [18, 38, 0], head: [6, 24, 0], clav: [0, 0, 2], arm: [0, 28, -6], fore: [0, 78, 0], hand: [0, 0, 0], thigh: [2, 8, 0], shin: [-8, 0, 0], foot: [-70, 0, 0] },
  supine: { spine: [-4, 0, 0], chest: [-6, 0, 0], neck: [-6, 22, 0], head: [-4, 16, 0], clav: [0, 0, 4], arm: [0, -32, 16], fore: [0, -26, 0], hand: [0, 0, 0], thigh: [22, 10, 0], shin: [-40, 0, 0], foot: [-20, 0, 0] },
  kneel: { spine: [-14, 0, 0], chest: [-10, 0, 0], neck: [6, 0, 0], head: [4, 0, 0], clav: [0, 0, 4], arm: [0, -60, -28], fore: [0, -30, -20], hand: [0, 0, 0], thigh: [70, 4, 0], shin: [-105, 0, 0], foot: [30, 0, 0] },
  delta: { spine: [5, 0, 0], chest: [5, 0, 0], neck: [26, 0, 0], head: [24, 0, 0], clav: [0, 0, 2], arm: [0, -52, 4], fore: [0, -6, 0], hand: [0, 0, -6], thigh: [-4, 2, 0], shin: [-4, 0, 0], foot: [-74, 0, 0] },
  backfly: { spine: [-8, 0, 0], chest: [-10, 0, 0], neck: [-6, 0, 0], head: [-14, 0, 0], clav: [0, 0, -4], arm: [0, -14, -12], fore: [0, -10, 0], hand: [0, 0, 0], thigh: [16, 8, 0], shin: [-30, 0, 0], foot: [-40, 0, 0] }
};

const TORSO = [
  [0.205, 0, 0.035, 0.03, 2],
  [0.19, -0.002, 0.1, 0.075, 2.2],
  [0.16, -0.004, 0.14, 0.098, 2.3],
  [0.12, 0, 0.165, 0.112, 2.4],
  [0.07, 0.005, 0.178, 0.118, 2.5],
  [0.01, 0, 0.17, 0.112, 2.5],
  [-0.06, -0.005, 0.157, 0.106, 2.4],
  [-0.13, -0.01, 0.163, 0.11, 2.4],
  [-0.21, -0.014, 0.176, 0.12, 2.5],
  [-0.29, -0.016, 0.188, 0.126, 2.6],
  [-0.36, -0.012, 0.198, 0.122, 2.7],
  [-0.415, -0.004, 0.2, 0.112, 2.8],
  [-0.455, 0.004, 0.17, 0.095, 2.4],
  [-0.485, 0.006, 0.115, 0.085, 2.1],
  [-0.505, 0.006, 0.088, 0.078, 2],
  [-0.53, 0.006, 0.082, 0.075, 2],
  [-0.56, 0.006, 0.07, 0.066, 2],
  [-0.6, 0.006, 0.058, 0.056, 2]
];
const ARM = [[0.1, 0.07, 0.075], [0.16, 0.072, 0.075], [0.21, 0.07, 0.068], [0.29, 0.06, 0.06], [0.38, 0.054, 0.056], [0.46, 0.05, 0.052], [0.5, 0.05, 0.053], [0.58, 0.048, 0.05], [0.66, 0.042, 0.045], [0.71, 0.037, 0.04], [0.735, 0.039, 0.042], [0.755, 0.037, 0.04]];
const LEG = [[0.03, 0.09, 0, 0.088, 0.1], [0.105, 0.095, 0, 0.092, 0.098], [0.108, 0.095, 0, 0.099, 0.105, 1], [0.148, 0.096, -0.002, 0.097, 0.101, 1], [0.151, 0.096, -0.002, 0.09, 0.094], [0.2, 0.097, -0.004, 0.085, 0.088], [0.31, 0.097, -0.006, 0.076, 0.078], [0.42, 0.096, -0.006, 0.066, 0.066], [0.5, 0.095, -0.006, 0.058, 0.058], [0.55, 0.095, -0.004, 0.056, 0.058], [0.62, 0.095, 0.006, 0.056, 0.064], [0.7, 0.095, 0.008, 0.052, 0.058], [0.8, 0.095, 0.004, 0.044, 0.046], [0.9, 0.095, 0, 0.037, 0.039], [0.958, 0.095, 0, 0.036, 0.038]];
const GLOVE = [[0.733, 0.02, -0.445, 0.045, 0.048, 2], [0.765, 0.02, -0.445, 0.043, 0.046, 2], [0.787, 0.018, -0.445, 0.027, 0.041, 2.4], [0.83, 0.016, -0.447, 0.024, 0.047, 2.8], [0.875, 0.013, -0.448, 0.021, 0.046, 3], [0.91, 0.007, -0.448, 0.017, 0.043, 3], [0.943, -0.001, -0.448, 0.014, 0.04, 3], [0.966, -0.009, -0.447, 0.011, 0.033, 2.6], [0.977, -0.015, -0.447, 0.006, 0.019, 2]];
const SHOE = [[0.07, 0.095, 0.03, 0.03, 2], [0.06, 0.095, 0.041, 0.043, 2.1], [0.04, 0.095, 0.045, 0.05, 2.2], [0.01, 0.096, 0.046, 0.051, 2.2], [-0.03, 0.097, 0.047, 0.046, 2.3], [-0.07, 0.098, 0.048, 0.041, 2.3], [-0.11, 0.099, 0.049, 0.035, 2.3], [-0.15, 0.1, 0.046, 0.029, 2.2], [-0.18, 0.1, 0.04, 0.023, 2.1], [-0.2, 0.1, 0.03, 0.018, 2], [-0.213, 0.1, 0.018, 0.012, 2], [-0.219, 0.1, 0.006, 0.005, 2]].map(([y, x, rx, ry, p]) => [y, x, 1.035 - ry, rx, ry, p]);
const PACK = [[0.105, 0.168, 0.06, 0.02, 2], [0.095, 0.17, 0.13, 0.045, 3], [0.075, 0.172, 0.15, 0.058, 4], [-0.05, 0.174, 0.156, 0.062, 4.5], [-0.2, 0.176, 0.158, 0.064, 4.5], [-0.33, 0.174, 0.158, 0.062, 4.5], [-0.4, 0.168, 0.15, 0.056, 4], [-0.425, 0.162, 0.13, 0.04, 3], [-0.437, 0.158, 0.06, 0.02, 2]];

const HARNESS = new THREE.Vector3(0, 0.07, -0.44);
const FLAIL = [['armR', new THREE.Vector3(0, 0, 1), 0, 7.3], ['armL', new THREE.Vector3(0, 0, 1), 1.9, 6.1], ['foreR', new THREE.Vector3(0, 1, 0), 0.7, 8.9], ['foreL', new THREE.Vector3(0, 1, 0), 2.6, 7.7], ['thighR', new THREE.Vector3(1, 0, 0), 1.2, 5.3], ['thighL', new THREE.Vector3(1, 0, 0), 3.1, 5.9], ['shinR', new THREE.Vector3(1, 0, 0), 0.4, 6.7], ['shinL', new THREE.Vector3(1, 0, 0), 2.2, 7.1]];
const BOC = new THREE.Vector3(0.06, 0.2, 0.1);
const LEG_BONES = ['thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL'];
const TW_SIGN = 1;
const FLAIL2 = [['armR', 0.25, 0.55, 0.6, 2.7, 1], ['armL', 0.25, 0.55, 0.6, 2.5, 2], ['foreR', 0, 0.7, 0.3, 3.4, 3], ['foreL', 0, 0.7, 0.3, 3.1, 4], ['thighR', 0.45, 0.25, 0, 2.2, 5], ['thighL', 0.45, 0.25, 0, 2.4, 6], ['shinR', 0.6, 0, 0, 2.9, 7], ['shinL', 0.6, 0, 0, 3.2, 8], ['neck', 0.25, 0.35, 0.15, 1.7, 9], ['chest', 0.1, 0.12, 0.15, 1.5, 10]];
function landedPose(ud, flyer, pose, work, mt, t, dt, offset) {
  const st = ud.st, rig = ud.rig, P = ud.poses, A = st.anim;
  const res = flyer.result || {};
  const q = res.quality || 'ok';
  const hard = q === 'hard' || !st.fromCanopy;
  const hs = Math.min(6, num(res.hs, 0));
  const run = flyer.vel ? Math.sqrt(flyer.vel.x * flyer.vel.x + flyer.vel.z * flyer.vel.z) : 0;
  if (!A.land || A.land.t0 !== st.modeT) { A.land = { t0: st.modeT, dist: 0, steps: hard ? 0 : Math.min(3, Math.round(hs / 1.6)) }; A.hardJ = { x: 0, v: hard ? -(5 + Math.min(4, num(res.vs, 4) * 0.6)) : 0 }; A.hardS = hard && Math.sin(st.modeT * 12.9898) > 0 ? 1 : -1; }
  const L = A.land;
  offset.y = 0.59;
  A.plf = null;
  st.landHand = 0;
  if (res.suit && clipsFor(rig)) { landClip(ud, flyer, pose, mt, t, dt, offset, q, run, true); return; }
  if (hard && st.fromCanopy) {
    plfPose(ud, pose, mt, t, dt, offset, A);
    return;
  }
  if (hard) {
    copyPose(pose, P.land);
    const kneel = smooth(0.03, 0.26, mt) * (1 - smooth(1.5, 2.4, mt));
    towardPose(pose, P.kneel, kneel);
    addRot(pose, rig, 'thighR', 0.35 * kneel, 0, 0);
    addRot(pose, rig, 'shinR', -0.35 * kneel, 0, 0);
    addRot(pose, rig, 'thighL', -0.15 * kneel, 0, 0);
    addRot(pose, rig, 'shinL', 0.35 * kneel, 0, 0);
    addRot(pose, rig, 'spine', -0.3 * kneel, 0, 0.06 * kneel);
    towardPose(pose, P.stand, smooth(1.6, 2.6, mt));
    offset.y = 0.59 - 0.4 * kneel;
    addRot(pose, rig, 'chest', -0.12 * kneel - 0.2 * kneel * Math.exp(-mt * 2), 0, 0);
    addRot(pose, rig, 'neck', 0.25 * kneel * smooth(0.6, 1.0, mt), 0, 0);
    const hj = spr(A.hardJ || (A.hardJ = { x: 0, v: 0 }), 0, 9.5, 0.32, dt);
    const hside = A.hardS || 1;
    offset.y += 0.11 * hj;
    addRot(pose, rig, 'spine', 0.5 * hj, 0, 0.12 * hj * hside);
    addRot(pose, rig, 'chest', 0.35 * hj, 0, 0);
    addRot(pose, rig, 'neck', 0.9 * hj, 0.15 * hj * hside, 0);
    addRot(pose, rig, 'head', 0.4 * hj, 0, 0.1 * hj * hside);
    addRot(pose, rig, 'armL', 0, -0.5 * hj, 0.6 * hj);
    addRot(pose, rig, 'armR', 0, -0.3 * hj, 0.3 * hj);
    addRot(pose, rig, 'thighR', -0.3 * hj, 0, 0);
    addRot(pose, rig, 'thighL', -0.3 * hj, 0, 0);
    const shake = smooth(2.35, 2.5, mt) * (1 - smooth(2.9, 3.2, mt));
    if (shake > 0) {
      addRot(pose, rig, 'neck', 0, 0.16 * shake * Math.sin(mt * 17), 0);
      addRot(pose, rig, 'head', 0, 0.12 * shake * Math.sin(mt * 17 - 0.6), 0);
      addRot(pose, rig, 'clavR', 0, 0, 0.08 * shake * Math.sin(mt * 8.5));
      addRot(pose, rig, 'clavL', 0, 0, -0.08 * shake * Math.sin(mt * 8.5));
    }
    idleLayer(pose, rig, t, smooth(2.3, 3.2, mt), 0);
    st.landHand = smooth(0.1, 0.3, mt) * (1 - smooth(1.2, 1.7, mt));
    st.landRelease = 0;
    return;
  }
  if (clipsFor(rig)) { landClip(ud, flyer, pose, mt, t, dt, offset, q, run, false); return; }
  copyPose(pose, P.land);
  const absorb = smooth(0, 0.08, mt) * (1 - smooth(0.12, 0.5, mt));
  towardPose(pose, P.stand, smooth(0.12, 0.6, mt) * (1 - 0.6 * absorb));
  offset.y = 0.59 - 0.12 * absorb;
  const moving = run > 0.25;
  if (moving) L.moved = true;
  if (L.moved && !moving && L.endT === undefined) L.endT = mt;
  const ro = L.moved || !!flyer.runout;
  const runT = ro ? (L.endT !== undefined ? L.endT : mt + 0.3) : (L.steps > 0 ? 0.34 * L.steps : 0);
  if (!A.runK) A.runK = { x: 0, v: 0 };
  const rk = spr(A.runK, ro ? clamp01(run / 1.4) : 0, 12, 1, dt);
  if (ro ? rk > 0.01 : runT > 0 && mt < runT + 0.3) {
    if (ro) L.dist += run * dt;
    const ph = ro ? 0.35 + L.dist / 0.7 : mt / 0.34;
    const k = ro ? rk * smooth(0.02, 0.1, mt) : 0.55 * smooth(0.05, 0.15, mt) * (1 - smooth(runT - 0.1, runT + 0.3, mt));
    const sR = Math.sin(ph * Math.PI), sL = -sR;
    const liftR = Math.max(0, sR), liftL = Math.max(0, sL);
    addRot(pose, rig, 'thighR', (0.45 * sR + 0.2 * liftR) * k, 0, 0);
    addRot(pose, rig, 'thighL', (0.45 * sL + 0.2 * liftL) * k, 0, 0);
    addRot(pose, rig, 'shinR', -0.9 * liftR * k, 0, 0);
    addRot(pose, rig, 'shinL', -0.9 * liftL * k, 0, 0);
    addRot(pose, rig, 'spine', -0.18 * k, 0, 0.04 * sR * k);
    addRot(pose, rig, 'armR', 0, 0, -0.35 * sL * k);
    addRot(pose, rig, 'armL', 0, 0, -0.35 * sR * k);
    addRot(pose, rig, 'foreR', 0, 0, -0.6 * k);
    addRot(pose, rig, 'foreL', 0, 0, -0.6 * k);
    offset.y -= 0.03 * Math.abs(Math.cos(ph * Math.PI)) * k;
  }
  st.landRelease = runT;
  const lookBack = smooth(1.3 + runT, 1.9 + runT, mt) * (1 - smooth(3.2 + runT, 4.0 + runT, mt));
  const psi = st.collapsePsi || 0;
  const side = Math.abs(psi) < 0.2 ? 1 : Math.sign(Math.sin(psi + Math.PI));
  idleLayer(pose, rig, t, smooth(1.0 + runT, 2.2 + runT, mt), side * 0.55 * lookBack);
  addRot(pose, rig, 'chest', 0, side * 0.25 * lookBack, 0);
  if (q === 'soft' && st.medalNod !== st.modeT) {
    const pump = smooth(0.9 + runT, 1.15 + runT, mt) * (1 - smooth(1.45 + runT, 1.8 + runT, mt));
    if (pump > 0) { addRot(pose, rig, 'armR', 0, 0.3 * pump, -1.0 * pump); addRot(pose, rig, 'foreR', 0, 0, -1.7 * pump); }
  }
}
function landTouch(land) { if (land.touch === undefined) { let i = 0; while (i < land.n - 1 && land.o[i * 4 + 3] > 0.03) i++; land.touch = i / land.fps; } return land.touch; }
function getUpClip(st, rig, pose, mt, t, offset, from, to) {
  const L = clipsFor(rig);
  if (!L) return;
  const g = smooth(from, to, mt);
  if (g <= 0) return;
  if (g > 0.6) st.feetCont = FEET_BOTH;
  const C = L.clips, land = C.jumpLand;
  const tl = landTouch(land) + 0.14 + Math.max(0, mt - to) * 0.8;
  const up = scratch(_lcR, rig.n), idle = scratch(_lcI, rig.n);
  clipPose(up, rig, 'jumpLand', tl, _lcOff2);
  clipPose(idle, rig, 'idle', t / C.idle.dur, _lcOff);
  const toIdle = smooth(land.dur - 0.4, land.dur, tl);
  for (let i = 0; i < rig.n; i++) { up[i].slerp(idle[i], toIdle); pose[i].slerp(up[i], g); }
  const dy = _lcOff2.y + (_lcOff.y - _lcOff2.y) * toIdle;
  offset.y += (0.59 + dy - offset.y) * g;
  offset.x *= 1 - g;
}
const _lcI = [], _lcR = [], _lcOff = new THREE.Vector4(), _lcOff2 = new THREE.Vector4();
const FEET_BOTH = { L: 1, R: 1 }, _gCt = { L: 0, R: 0 }, _lcS = [];
function landClip(ud, flyer, pose, mt, t, dt, offset, q, run, suit) {
  const st = ud.st, rig = ud.rig, A = st.anim, L = A.land;
  const C = clipsFor(rig).clips, land = C.jumpLand;
  landTouch(land);
  const idle = scratch(_lcI, rig.n);
  clipPose(idle, rig, 'idle', t / C.idle.dur, _lcOff);
  const lt = land.touch + mt;
  clipPose(pose, rig, 'jumpLand', lt, _lcOff2);
  const depth = q === 'soft' ? 0.55 : q === 'ok' ? 0.8 : 1;
  const wl = depth * (1 - smooth(land.dur - 0.45, land.dur, lt));
  for (let i = 0; i < rig.n; i++) pose[i].slerpQuaternions(idle[i], pose[i], wl);
  let dy = _lcOff.y + (_lcOff2.y - _lcOff.y) * wl;
  const acc = gaitAccel(A, run, dt);
  const cont = A.landCont || (A.landCont = { L: 1, R: 1 });
  cont.L = 1; cont.R = 1;
  let slideW = 0;
  if (suit) {
    slideW = smooth(5.0, 6.6, run) * smooth(0.04, 0.3, mt);
    if (slideW > 0.001) {
      const sp = scratch(_lcS, rig.n);
      clipPose(sp, rig, 'jumpLand', land.touch + 0.24, _lcOff2);
      for (let i = 0; i < rig.n; i++) sp[i].slerp(idle[i], 0.4);
      addRot(sp, rig, 'thighR', 0.34, 0, 0);
      addRot(sp, rig, 'shinR', -0.12, 0, 0);
      addRot(sp, rig, 'thighL', -0.2, 0, 0);
      addRot(sp, rig, 'shinL', -0.18, 0, 0);
      addRot(sp, rig, 'armR', 0, 0.55, 0.15);
      addRot(sp, rig, 'armL', 0, 0.55, 0.15);
      addRot(sp, rig, 'foreR', 0, 0, -0.3);
      addRot(sp, rig, 'foreL', 0, 0, -0.3);
      addRot(sp, rig, 'spine', 0, 0, 0.05 * Math.sin(t * 6.3));
      for (let i = 0; i < rig.n; i++) pose[i].slerp(sp[i], slideW);
      dy += (_lcOff2.y * 0.6 - dy) * slideW;
      leanFix(pose, rig, (leanTarget(acc, run) - 0.25) * 0.8 * slideW);
    }
  }
  const moving = run > 0.25;
  if (moving) L.moved = true;
  if (!A.runK) A.runK = { x: 0, v: 0 };
  const rkT = L.moved || flyer.runout ? clamp01(run / 1.2) : 0;
  if (!L.ph && rkT > 0) A.runK.x = rkT;
  const rk = spr(A.runK, rkT, 12, 1, dt) * (1 - slideW);
  if (rk > 0.01) {
    const loco = scratch(_lcR, rig.n);
    if (!L.ph) { L.ph = 1; A.locoPh = 0; }
    const gl = gaitPose(loco, rig, A, run, acc, dt, _lcOff, _gCt);
    const w = rk * smooth(0, 0.08, mt);
    for (let i = 0; i < rig.n; i++) pose[i].slerp(loco[i], w);
    dy += (_lcOff.y - dy) * w;
    const wc = clamp01(rk * 1.6);
    cont.L += (_gCt.L - cont.L) * wc;
    cont.R += (_gCt.R - cont.R) * wc;
    leanFix(pose, rig, (leanTarget(acc, run) - gl) * w);
  }
  if (!A.dip || A.dip.t0 !== st.modeT) A.dip = { t0: st.modeT, x: 0, v: -Math.min(4, 0.8 + num((flyer.result || {}).vs, 2) * 0.6) };
  dy += 0.08 * spr(A.dip, 0, 11, 0.55, dt);
  if (L.moved && !moving && L.endT === undefined) L.endT = mt;
  const runT = L.endT !== undefined ? L.endT : L.moved ? mt + 0.3 : 0;
  offset.y = 0.59 + dy;
  st.feetCont = cont;
  st.feetSlide = slideW > 0.5;
  st.landRelease = runT;
  const settle = Math.max(L.moved ? runT + 0.4 : 0, land.dur - land.touch - 0.2);
  const lookBack = suit ? 0 : smooth(0.6 + settle, 1.2 + settle, mt) * (1 - smooth(2.6 + settle, 3.4 + settle, mt));
  const psi = st.collapsePsi || 0;
  const side = Math.abs(psi) < 0.2 ? 1 : Math.sign(Math.sin(psi + Math.PI));
  idleLayer(pose, rig, t, 0.35 * smooth(settle, settle + 0.8, mt), side * 0.55 * lookBack);
  addRot(pose, rig, 'chest', 0, side * 0.25 * lookBack, 0);
  if (q === 'soft' && st.medalNod !== st.modeT) {
    const pump = smooth(0.5 + settle, 0.75 + settle, mt) * (1 - smooth(1.05 + settle, 1.4 + settle, mt));
    if (pump > 0) { addRot(pose, rig, 'armR', 0, 0.3 * pump, -1.0 * pump); addRot(pose, rig, 'foreR', 0, 0, -1.7 * pump); }
  }
}
const _plfQ = new THREE.Quaternion(), _plfA = new THREE.Quaternion(), _plfX = new THREE.Vector3(1, 0, 0), _plfZ = new THREE.Vector3(0, 0, 1);
function plfPose(ud, pose, mt, t, dt, offset, A) {
  const rig = ud.rig, P = ud.poses, st = ud.st;
  const s = A.hardS || 1;
  const comp = smooth(0, 0.08, mt) * (1 - smooth(0.2, 0.45, mt));
  const fallE = smooth(0.05, 0.42, mt);
  const fallK = fallE * fallE * (1 - 0.4 * smooth(1.45, 1.95, mt)) * (1 - smooth(1.95, 2.55, mt));
  const roll = smooth(0.3, 0.72, mt) * (1 - smooth(1.3, 1.75, mt));
  const legs = smooth(0.38, 0.62, mt) * (1 - smooth(0.85, 1.25, mt));
  const lie = smooth(0.7, 0.9, mt) * (1 - smooth(1.3, 1.6, mt));
  const kneel = smooth(1.45, 1.9, mt) * (1 - smooth(2.75, 3.35, mt));
  const stand = smooth(2.8, 3.45, mt);
  copyPose(pose, P.land);
  towardPose(pose, P.crouch, 0.6 * smooth(0, 0.1, mt) * (1 - smooth(0.5, 0.9, mt)));
  addRot(pose, rig, 'thighR', 0.25 * comp, 0, 0);
  addRot(pose, rig, 'thighL', 0.25 * comp, 0, 0);
  addRot(pose, rig, 'shinR', -0.35 * comp, 0, 0);
  addRot(pose, rig, 'shinL', -0.35 * comp, 0, 0);
  const tucked = smooth(0.05, 0.3, mt) * (1 - smooth(1.4, 2.0, mt));
  addRot(pose, rig, 'armR', 0, -0.3 * tucked, -0.6 * tucked);
  addRot(pose, rig, 'armL', 0, -0.3 * tucked, -0.6 * tucked);
  addRot(pose, rig, 'foreR', 0, 0, -1.2 * tucked);
  addRot(pose, rig, 'foreL', 0, 0, -1.2 * tucked);
  addRot(pose, rig, 'neck', -0.35 * tucked, 0.25 * s * roll, 0);
  addRot(pose, rig, 'spine', -0.18 * tucked, 0, 0.1 * s * fallK);
  addRot(pose, rig, 'thighR', 0.95 * legs, 0, 0);
  addRot(pose, rig, 'thighL', 0.95 * legs, 0, 0);
  addRot(pose, rig, 'shinR', -1.1 * legs, 0, 0);
  addRot(pose, rig, 'shinL', -1.1 * legs, 0, 0);
  if (lie > 0.01) { const br = Math.sin(t * 2.1) * 0.03 * lie; addRot(pose, rig, 'chest', br, 0, 0); }
  towardPose(pose, P.kneel, kneel);
  towardPose(pose, P.stand, stand);
  _plfQ.setFromAxisAngle(_plfZ, -s * 1.45 * fallK);
  _plfA.setFromAxisAngle(_plfX, 1.25 * roll);
  _plfQ.premultiply(_plfA);
  A.plf = _plfQ;
  const down = Math.sin(Math.min(1, fallK) * Math.PI / 2);
  offset.y = 0.59 - 0.12 * comp - 0.84 * down + 0.22 * roll * down - 0.3 * kneel * (1 - down);
  offset.x = s * 0.62 * down * (1 - 0.35 * roll);
  st.landHand = 0;
  st.landRelease = 0;
  if (kneel > 0.01) { addRot(pose, rig, 'thighR', 0.3 * kneel, 0, 0); addRot(pose, rig, 'shinR', -0.3 * kneel, 0, 0); addRot(pose, rig, 'neck', -0.2 * kneel * (1 - stand), 0, 0); }
  getUpClip(st, rig, pose, mt, t, offset, 1.5, 2.2);
  idleLayer(pose, rig, t, (clipsFor(rig) ? 0.35 : 1) * smooth(3.3, 4.0, mt), 0);
  const shake = smooth(3.5, 3.65, mt) * (1 - smooth(4.0, 4.3, mt));
  if (shake > 0) {
    addRot(pose, rig, 'neck', 0, 0.15 * shake * Math.sin(mt * 17), 0);
    addRot(pose, rig, 'head', 0, 0.12 * shake * Math.sin(mt * 17 - 0.6), 0);
  }
}
function runLayer(pose, rig, ph, k, sp) {
  if (k <= 0) return;
  const a = ph * Math.PI, sR = Math.sin(a), sL = -sR;
  const lean = (0.12 + 0.2 * sp) * k;
  addRot(pose, rig, 'spine', -lean * 0.6, 0.06 * sR * k, 0);
  addRot(pose, rig, 'chest', -lean * 0.4, 0.08 * sR * k, 0);
  addRot(pose, rig, 'neck', lean * 0.7, -0.05 * sR * k, 0);
  addRot(pose, rig, 'thighR', (0.55 * sR + 0.25) * k * (0.6 + 0.4 * sp), 0, 0);
  addRot(pose, rig, 'thighL', (0.55 * sL + 0.25) * k * (0.6 + 0.4 * sp), 0, 0);
  addRot(pose, rig, 'shinR', -(0.25 + 1.1 * Math.max(0, Math.sin(a + 0.9))) * k, 0, 0);
  addRot(pose, rig, 'shinL', -(0.25 + 1.1 * Math.max(0, Math.sin(a + 0.9 + Math.PI))) * k, 0, 0);
  addRot(pose, rig, 'footR', 0.3 * Math.max(0, -sR) * k, 0, 0);
  addRot(pose, rig, 'footL', 0.3 * Math.max(0, -sL) * k, 0, 0);
  addRot(pose, rig, 'armR', 0, 0.08 * k, -0.55 * sL * k);
  addRot(pose, rig, 'armL', 0, 0.08 * k, -0.55 * sR * k);
  addRot(pose, rig, 'foreR', 0, 0, -1.1 * k);
  addRot(pose, rig, 'foreL', 0, 0, -1.1 * k);
}
function idleLayer(pose, rig, t, w, look) {
  if (w <= 0) return;
  const br = Math.sin(t * 1.55) * 0.018 * w;
  addRot(pose, rig, 'chest', -br, 0, 0);
  addRot(pose, rig, 'spine', br * 0.5, 0, 0);
  addRot(pose, rig, 'clavR', 0, 0, br * 0.6);
  addRot(pose, rig, 'clavL', 0, 0, br * 0.6);
  const cyc = (t % 11) / 11;
  const down = smooth(0.08, 0.16, cyc) * (1 - smooth(0.3, 0.4, cyc));
  const yaw = (0.32 * vnoise(t * 0.23, 31) + 0.1 * vnoise(t * 0.71, 32)) * (1 - down);
  addRot(pose, rig, 'neck', (-0.2 * down + 0.03 * vnoise(t * 0.4, 33)) * w, yaw * 0.4 * w + look * 0.3, 0);
  addRot(pose, rig, 'head', (-0.25 * down) * w, yaw * 0.6 * w + look * 0.5, 0.04 * vnoise(t * 0.3, 34) * w);
  const shift = vnoise(t * 0.18, 35) * w;
  addRot(pose, rig, 'thighR', 0.05 * Math.max(0, shift), 0, 0);
  addRot(pose, rig, 'thighL', 0.05 * Math.max(0, -shift), 0, 0);
  addRot(pose, rig, 'shinR', -0.09 * Math.max(0, shift), 0, 0);
  addRot(pose, rig, 'shinL', -0.09 * Math.max(0, -shift), 0, 0);
  addRot(pose, rig, 'spine', 0, 0, 0.025 * shift);
  const sh = (t % 9.3) / 9.3, shake = smooth(0.6, 0.63, sh) * (1 - smooth(0.7, 0.74, sh));
  addRot(pose, rig, 'armR', 0, 0.04 * vnoise(t * 0.5, 36) * w, (0.03 * vnoise(t * 0.37, 37) + 0.08 * shake * Math.sin(t * 19)) * w);
  addRot(pose, rig, 'armL', 0, 0.04 * vnoise(t * 0.5, 38) * w, (0.03 * vnoise(t * 0.41, 39) + 0.08 * shake * Math.sin(t * 19 + 1.3)) * w);
  addRot(pose, rig, 'foreR', 0, -0.06 * w, 0);
  addRot(pose, rig, 'foreL', 0, -0.06 * w, 0);
}
const RISER_BOT = [[-0.15, 0.06, -0.445], [-0.15, 0.1, -0.43], [0.15, 0.06, -0.445], [0.15, 0.1, -0.43]];

function hash1(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function vnoise(t, seed) { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return (hash1(i + seed * 57.31) * (1 - u) + hash1(i + 1 + seed * 57.31) * u) * 2 - 1; }
function spr(sp, target, w, z, dt) {
  const n = dt > 1 / 60 ? Math.ceil(dt * 60) : 1, h = dt / n;
  for (let i = 0; i < n; i++) { sp.v += (w * w * (target - sp.x) - 2 * z * w * sp.v) * h; sp.x += sp.v * h; }
  return sp.x;
}
const _re = new THREE.Euler(), _rq = new THREE.Quaternion();
function addRot(pose, rig, name, x, y, z) {
  const i = rig.index[name];
  if (i === undefined) return;
  const d = rig.defs[i], m = d.side < 0;
  _re.set(x, m ? -y : y, m ? -z : z, d.order);
  pose[i].multiply(_rq.setFromEuler(_re));
}
let PCLIPS = null;
let pclipsLoading = null;
export function loadPilotClips(url) {
  if (PCLIPS) return Promise.resolve(true);
  if (pclipsLoading) return pclipsLoading;
  pclipsLoading = fetch(url).then((r) => (r.ok ? r.json() : null)).then((j) => { PCLIPS = j ? decodeClips(j) : null; return !!PCLIPS; }).catch(() => false);
  return pclipsLoading;
}
function decodeClips(j) {
  const clips = {};
  for (const k of Object.keys(j.clips)) {
    const c = j.clips[k];
    const bin = atob(c.q);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const i16 = new Int16Array(u8.buffer);
    const q = new Float32Array(i16.length);
    for (let i = 0; i < i16.length; i++) q[i] = i16[i] / 32767;
    const ct = new Uint8Array(c.n);
    if (typeof c.contact === 'string') for (let i = 0; i < c.n; i++) ct[i] = c.contact.charCodeAt(i) - 48;
    const B = j.bones.length, mean = new Float32Array(B * 4);
    for (let b = 0; b < B; b++) {
      let x = 0, y = 0, z = 0, w = 0;
      const r0 = b * 4;
      for (let f = 0; f < c.n; f++) {
        const o = (f * B + b) * 4;
        const sg = q[o] * q[r0] + q[o + 1] * q[r0 + 1] + q[o + 2] * q[r0 + 2] + q[o + 3] * q[r0 + 3] < 0 ? -1 : 1;
        x += sg * q[o]; y += sg * q[o + 1]; z += sg * q[o + 2]; w += sg * q[o + 3];
      }
      const l = Math.hypot(x, y, z, w) || 1;
      mean[b * 4] = x / l; mean[b * 4 + 1] = y / l; mean[b * 4 + 2] = z / l; mean[b * 4 + 3] = w / l;
    }
    clips[k] = { n: c.n, loop: !!c.loop, dur: c.dur, fps: j.fps, stride: c.stride || 0, v: c.v || 0, strike: c.strike || 0, lean: c.lean || 0, contact: ct, mean, q, o: Float32Array.from(c.o) };
  }
  return { B: j.bones.length, bones: j.bones, clips, ok: null };
}
function clipsFor(rig) {
  if (!PCLIPS) return null;
  if (PCLIPS.ok === null) PCLIPS.ok = PCLIPS.B === rig.n && PCLIPS.bones.every((b, i) => rig.defs[i].name === b);
  return PCLIPS.ok ? PCLIPS : null;
}
const _cq = new Float32Array(4);
function clipPose(out, rig, key, x, off) {
  const L = clipsFor(rig), c = L && L.clips[key];
  if (!c) return false;
  const n = c.n, B = L.B;
  let f;
  if (c.loop) { const u = x - Math.floor(x); f = u * n; } else f = Math.max(0, Math.min(n - 1, x * c.fps));
  const a = Math.floor(f), u = f - a;
  const i0 = c.loop ? a % n : a, i1 = c.loop ? (a + 1) % n : Math.min(n - 1, a + 1);
  for (let b = 0; b < B; b++) { THREE.Quaternion.slerpFlat(_cq, 0, c.q, (i0 * B + b) * 4, c.q, (i1 * B + b) * 4, u); out[b].set(_cq[0], _cq[1], _cq[2], _cq[3]).normalize(); }
  if (off) { const o = c.o; off.set(o[i0 * 4] * (1 - u) + o[i1 * 4] * u, o[i0 * 4 + 1] * (1 - u) + o[i1 * 4 + 1] * u, o[i0 * 4 + 2] * (1 - u) + o[i1 * 4 + 2] * u, o[i0 * 4 + 3] * (1 - u) + o[i1 * 4 + 3] * u); }
  return true;
}
function clipDur(rig, key) { const L = clipsFor(rig), c = L && L.clips[key]; return c ? c.dur : 0; }
const _lpA = [], _lpB = [], _loA = new THREE.Vector4(), _loB = new THREE.Vector4();
function scratch(arr, n) { while (arr.length < n) arr.push(new THREE.Quaternion()); return arr; }
function clipContact(c, x, out) {
  const n = c.n;
  let f;
  if (c.loop) { const u = x - Math.floor(x); f = u * n; } else f = Math.max(0, Math.min(n - 1, x * c.fps));
  const i0 = Math.floor(f) % n, i1 = c.loop ? (i0 + 1) % n : Math.min(n - 1, i0 + 1), u = f - Math.floor(f);
  const a = c.contact[i0], b = c.contact[i1];
  out.L = (a & 1) * (1 - u) + (b & 1) * u;
  out.R = ((a >> 1) & 1) * (1 - u) + ((b >> 1) & 1) * u;
  return out;
}
const WARP_BONES = ['thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL', 'armR', 'armL', 'foreR', 'foreL'];
const _gA = [], _gB = [], _gO = new THREE.Vector4(), _gC = { L: 0, R: 0 }, _wq = new THREE.Quaternion();
function gaitClip(out, rig, c, key, ph, k, off, cont) {
  clipPose(out, rig, key, ph + c.strike, off);
  clipContact(c, ph + c.strike, cont);
  if (k < 0.999) {
    for (const nm of WARP_BONES) { const i = rig.index[nm]; out[i].slerp(_wq.fromArray(c.mean, i * 4), 1 - k); }
    if (off) off.y *= k;
  }
}
function gaitPose(out, rig, A, v, acc, dt, off, cont) {
  const L = clipsFor(rig);
  const W = L.clips.walk, J = L.clips.jog, S = L.clips.sprint;
  const wj = smooth(1.5, 2.1, v);
  const ws = smooth(2.0, 5.0, acc) * smooth(2.2, 3.4, v);
  const kOf = (c, cad) => Math.max(0.3, Math.min(1, v / Math.max(1e-3, cad * c.stride)));
  const kW = kOf(W, Math.max(0.6, 0.55 + 0.25 * v)), kJ = kOf(J, 1.15 + 0.08 * v), kS = kOf(S, 1.3 + 0.08 * v);
  const rate = (c, k) => v / Math.max(0.05, k * c.stride);
  let r = rate(W, kW) * (1 - wj) + rate(J, kJ) * wj;
  r = r * (1 - ws) + rate(S, kS) * ws;
  if (v > 0.02) A.locoPh = (A.locoPh || 0) + r * dt;
  const ph = A.locoPh || 0;
  const pa = scratch(_gA, rig.n), pb = scratch(_gB, rig.n);
  scratch(out, rig.n);
  const dom = ws > 0.5 ? 2 : wj > 0.5 ? 1 : 0;
  gaitClip(pa, rig, W, 'walk', ph, kW, off, cont);
  if (wj > 0.001) {
    gaitClip(pb, rig, J, 'jog', ph, kJ, _gO, _gC);
    for (let i = 0; i < rig.n; i++) pa[i].slerp(pb[i], wj);
    if (off) off.lerp(_gO, wj);
    if (dom >= 1) { cont.L = _gC.L; cont.R = _gC.R; }
  }
  if (ws > 0.001) {
    gaitClip(pb, rig, S, 'sprint', ph, kS, _gO, _gC);
    for (let i = 0; i < rig.n; i++) pa[i].slerp(pb[i], ws);
    if (off) off.lerp(_gO, ws);
    if (dom === 2) { cont.L = _gC.L; cont.R = _gC.R; }
  }
  for (let i = 0; i < rig.n; i++) out[i].copy(pa[i]);
  if (v < 0.05) { cont.L = 1; cont.R = 1; }
  return (W.lean * (1 - wj) + J.lean * wj) * (1 - ws) + S.lean * ws;
}
function gaitAccel(A, v, dt) {
  if (A.gv === undefined || dt <= 0) { A.gv = v; A.gacc = 0; return 0; }
  const a = (v - A.gv) / dt;
  A.gv = v;
  A.gacc += (Math.max(-12, Math.min(12, a)) - A.gacc) * (1 - Math.exp(-dt / 0.12));
  return A.gacc;
}
function leanFix(pose, rig, corr) {
  if (Math.abs(corr) < 1e-4) return;
  addRot(pose, rig, 'spine', -0.5 * corr, 0, 0);
  addRot(pose, rig, 'chest', -0.38 * corr, 0, 0);
  addRot(pose, rig, 'neck', 0.3 * corr, 0, 0);
}
function leanTarget(acc, v) { return 0.72 * Math.atan(Math.max(-0.9, Math.min(0.95, acc / 9.81))) + 0.06 * smooth(1, 5, v); }
const SOLE = new THREE.Vector3(0.095, 0.03, 0.99), SOLE_H = 0.02;
const _pf = { M: new THREE.Matrix4(), Mp: new THREE.Matrix4(), Mi: new THREE.Matrix4(), one: new THREE.Vector3(1, 1, 1), up: new THREE.Vector3(), upM: new THREE.Vector3(), qi: new THREE.Quaternion(), sole: [new THREE.Vector3(), new THREE.Vector3()], w: new THREE.Vector3(), tgt: [new THREE.Vector3(), new THREE.Vector3()], d: new THREE.Vector3(), e: new THREE.Vector3(), f: new THREE.Vector3(), kn: new THREE.Vector3(), q1: new THREE.Quaternion(), q2: new THREE.Quaternion(), q3: new THREE.Quaternion(), qa: new THREE.Quaternion(), qb: new THREE.Quaternion() };
function soleRig(rig, qm, pm, fi, out) { const d = rig.defs[fi]; return out.set(d.side > 0 ? SOLE.x : -SOLE.x, SOLE.y, SOLE.z).sub(d.head).applyQuaternion(qm[fi]).add(pm[fi]); }
function legIK(rig, ql, qm, pm, side, target) {
  const tag = side > 0 ? 'R' : 'L';
  const it = rig.index['thigh' + tag], is = rig.index['shin' + tag], iF = rig.index['foot' + tag], ip = rig.defs[it].pi;
  const H = pm[it], K = pm[is], Af = pm[iF];
  const L1 = rig.defs[is].local.length(), L2 = rig.defs[iF].local.length();
  const dir = _pf.d.subVectors(target, H);
  let d = dir.length();
  if (d < 1e-5) return;
  dir.divideScalar(d);
  d = Math.max(Math.abs(L1 - L2) + 0.002, Math.min(L1 + L2 - 0.0005, d));
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const kb = _pf.e.subVectors(K, H);
  kb.addScaledVector(dir, -kb.dot(dir));
  if (kb.lengthSq() < 1e-8) { kb.set(0, -1, 0); kb.addScaledVector(dir, -kb.dot(dir)); }
  kb.normalize();
  const Kn = _pf.kn.copy(H).addScaledVector(dir, a).addScaledVector(kb, h);
  _pf.f.subVectors(K, H).normalize();
  _pf.w.subVectors(Kn, H).normalize();
  _pf.q1.setFromUnitVectors(_pf.f, _pf.w);
  const qT = _pf.qa.copy(_pf.q1).multiply(qm[it]);
  _pf.f.subVectors(Af, K).applyQuaternion(_pf.q1).normalize();
  _pf.w.copy(H).addScaledVector(dir, d).sub(Kn).normalize();
  _pf.q2.setFromUnitVectors(_pf.f, _pf.w);
  const qS = _pf.qb.copy(_pf.q2).multiply(_pf.q1).multiply(qm[is]);
  ql[it].copy(_pf.q3.copy(qm[ip]).invert().multiply(qT));
  ql[is].copy(_pf.q3.copy(qT).invert().multiply(qS));
  ql[iF].copy(_pf.q3.copy(qS).invert().multiply(qm[iF]));
}
function plantFeet(ud, mesh, flyer, offset, inner, cont, dt, slide) {
  const T = ud.terrain;
  if (!T || !flyer.pos || ud.ghost) return;
  const rig = ud.rig, ql = ud.ql, qm = ud.qm, pm = ud.pm, A = ud.st.anim;
  orientFlyerMesh(mesh, flyer);
  const M = _pf.M.compose(flyer.pos, mesh.quaternion, _pf.one).multiply(_pf.Mp.compose(offset, inner, _pf.one));
  const Mi = _pf.Mi.copy(M).invert();
  const up = _pf.up.set(0, 1, 0).transformDirection(Mi);
  const feet = A.feet || (A.feet = [{ on: false, block: false, w: 0, x: 0, z: 0, settle: undefined, sx: 0, sz: 0 }, { on: false, block: false, w: 0, x: 0, z: 0, settle: undefined, sx: 0, sz: 0 }]);
  let need = 0;
  for (let k = 0; k < 2; k++) {
    const tag = k === 0 ? 'L' : 'R';
    const fi = rig.index['foot' + tag], ti = rig.index['thigh' + tag];
    const sr = soleRig(rig, qm, pm, fi, _pf.sole[k]);
    const w = _pf.w.copy(sr).applyMatrix4(M);
    const gw = T.getHeight(w.x, w.z) + SOLE_H;
    const c = Math.max(clamp01(k === 0 ? cont.L : cont.R), clamp01((0.07 - (w.y - gw)) / 0.04));
    const F = feet[k];
    if (c < 0.5) F.block = false;
    if (F.on && Math.hypot(F.x - w.x, F.z - w.z) > 0.45) F.block = true;
    const still = flyer.vel ? Math.hypot(flyer.vel.x, flyer.vel.z) < 0.08 : true;
    if (F.on && still && F.settle === undefined && !feet[1 - k].settle && Math.hypot(F.x - w.x, F.z - w.z) > 0.2) { F.settle = 0; F.sx = F.x; F.sz = F.z; }
    const lock = c > 0.5 && !slide && !F.block;
    if (lock && !F.on) { F.x = w.x; F.z = w.z; }
    F.on = lock;
    F.w = lock ? 1 : Math.max(0, F.w - dt / 0.12);
    let tx = w.x, tz = w.z, lift = 0;
    if (F.settle !== undefined) {
      F.settle = Math.min(1, F.settle + dt / 0.38);
      const e = smooth(0, 1, F.settle);
      F.x = F.sx + (w.x - F.sx) * e; F.z = F.sz + (w.z - F.sz) * e;
      lift = 0.09 * Math.sin(Math.PI * F.settle);
      if (F.settle >= 1) F.settle = undefined;
    }
    if (F.w > 0) { tx += (F.x - tx) * F.w; tz += (F.z - tz) * F.w; }
    const g = T.getHeight(tx, tz) + SOLE_H;
    const ty = Math.max(w.y, g) + (g - Math.max(w.y, g)) * (slide ? 1 : c) + lift;
    const t = _pf.tgt[k].set(tx, ty, tz).applyMatrix4(Mi).sub(sr).add(pm[fi]);
    const reach = (rig.defs[rig.index['shin' + tag]].local.length() + rig.defs[fi].local.length()) * 0.985;
    if (c > 0.35) {
      const D = _pf.d.subVectors(pm[ti], t);
      const b = D.dot(up), q = D.lengthSq() - reach * reach;
      if (q > 0) { const disc = b * b - q; need = Math.max(need, disc >= 0 ? b - Math.sqrt(disc) : b); }
    }
  }
  need = Math.max(0, Math.min(0.2, need));
  A.pdrop = A.pdrop === undefined ? need : A.pdrop + (need - A.pdrop) * (1 - Math.exp(-dt * (need > A.pdrop ? 30 : 8)));
  if (A.pdrop > 1e-4) {
    for (let k = 0; k < 2; k++) _pf.tgt[k].addScaledVector(up, A.pdrop);
    _pf.upM.set(0, 1, 0).applyQuaternion(_pf.qi.copy(mesh.quaternion).invert());
    offset.addScaledVector(_pf.upM, -A.pdrop);
  }
  legIK(rig, ql, qm, pm, -1, _pf.tgt[0]);
  legIK(rig, ql, qm, pm, 1, _pf.tgt[1]);
  fk(rig, ql, qm, pm);
}
function resetFeet(A) { if (A) { A.feet = null; A.pdrop = undefined; A.gv = undefined; } }
function poseLerpTo(out, src, w) { if (w <= 0) return; if (w >= 1) { copyPose(out, src); return; } for (let i = 0; i < out.length; i++) out[i].slerp(src[i], w); }

function newAnim() {
  const S = () => ({ x: 0, v: 0 });
  return { pBank: 0, bankRate: 0, look: S(), lookP: S(), roll: S(), g: S(), flail: S(), br: S(), brDir: 0, bf: S(), dive: S(), headLag: S(), legLag: S(), wingK: S(), turb: 0 };
}
function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
function v3(a) { return new THREE.Vector3(a[0], a[1], a[2]); }

function orderFor(base) {
  if (base === 'clav' || base === 'arm' || base === 'fore' || base === 'hand') return 'YZX';
  if (base === 'thigh' || base === 'shin' || base === 'foot') return 'YXZ';
  return 'XYZ';
}

function makeRig() {
  const defs = [];
  AXIAL.forEach(([name, parent, head]) => defs.push({ name, base: name, parent, head: v3(head), side: 0 }));
  for (const side of [1, -1]) {
    const tag = side > 0 ? 'R' : 'L';
    LIMBS.forEach(([name, parent, head]) => defs.push({ name: name + tag, base: name, parent: AXIAL.some((a) => a[0] === parent) ? parent : parent + tag, head: new THREE.Vector3(head[0] * side, head[1], head[2]), side }));
  }
  const index = {};
  defs.forEach((d, i) => { index[d.name] = i; d.pi = d.parent ? index[d.parent] : -1; d.order = orderFor(d.base); });
  defs.forEach((d, i) => {
    if (TAIL[d.base]) { const t = TAIL[d.base]; d.tail = new THREE.Vector3(t[0] * (d.side < 0 ? -1 : 1), t[1], t[2]); }
    else { const kid = defs.find((k) => k.pi === i); d.tail = kid ? kid.head.clone() : d.head.clone(); }
    d.local = d.head.clone().sub(d.pi >= 0 ? defs[d.pi].head : new THREE.Vector3());
  });
  return { defs, index, n: defs.length };
}

const _sd = new THREE.Vector3(), _sd2 = new THREE.Vector3();
function segDist(p, a, b) {
  _sd.subVectors(b, a);
  const l2 = _sd.lengthSq();
  const t = l2 > 1e-12 ? Math.min(1, Math.max(0, _sd2.subVectors(p, a).dot(_sd) / l2)) : 0;
  return _sd2.copy(a).addScaledVector(_sd, t).distanceTo(p);
}

function weigh(rig, names, p) {
  if (names.length === 1) return [[rig.index[names[0]], 1]];
  const ws = names.map((n) => { const d = rig.defs[rig.index[n]]; const dist = segDist(p, d.head, d.tail); return [rig.index[n], 1 / (Math.pow(dist, 4) + 1e-10)]; });
  ws.sort((a, b) => b[1] - a[1]);
  const top = ws.slice(0, 4);
  const s = top.reduce((a, e) => a + e[1], 0);
  return top.map(([i, w]) => [i, w / s]);
}

class Builder {
  constructor(groups) { this.p = []; this.n = []; this.uv = []; this.c = []; this.pk = []; this.si = []; this.sw = []; this.idx = Array.from({ length: groups }, () => []); this.count = 0; }
  add(p, n, u, v, c, w) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(u, v); this.c.push(c.r, c.g, c.b); this.pk.push(PANEL_INDEX.has(c) ? PANEL_INDEX.get(c) : 2);
    for (let k = 0; k < 4; k++) { const e = w && w[k]; this.si.push(e ? e[0] : 0); this.sw.push(e ? e[1] : 0); }
    return this.count++;
  }
  geometry(skinned) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('panel', new THREE.Float32BufferAttribute(this.pk, 1));
    g.setAttribute('pw', new THREE.Float32BufferAttribute(new Float32Array(this.count), 1));
    if (skinned) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    }
    const all = [];
    let start = 0;
    this.idx.forEach((list, gi) => {
      if (!list.length) return;
      g.addGroup(start, list.length, gi);
      start += list.length;
      for (let i = 0; i < list.length; i++) all.push(list[i]);
    });
    g.setIndex(all);
    return g;
  }
}

function gridInto(bd, P, o) {
  const nr = P.length, nc = P[0].length, wrap = !!o.wrap;
  const du = new THREE.Vector3(), dv = new THREE.Vector3(), n = new THREE.Vector3(), r = new THREE.Vector3();
  const ids = [];
  const vacc = new Array(nc).fill(0);
  for (let i = 0; i < nr; i++) {
    const row = [];
    let uacc = 0;
    for (let j = 0; j < nc; j++) {
      if (j > 0) uacc += P[i][j].distanceTo(P[i][j - 1]);
      if (i > 0) vacc[j] += P[i][j].distanceTo(P[i - 1][j]);
      const jm = j > 0 ? j - 1 : (wrap ? nc - 2 : 0), jp = j < nc - 1 ? j + 1 : (wrap ? 1 : nc - 1);
      const im = Math.max(0, i - 1), ip = Math.min(nr - 1, i + 1);
      du.subVectors(P[i][jp], P[i][jm]);
      dv.subVectors(P[ip][j], P[im][j]);
      n.crossVectors(du, dv);
      o.ref(i, j, r);
      r.subVectors(P[i][j], r);
      if (n.lengthSq() < 1e-14) n.copy(r);
      n.normalize();
      if (n.dot(r) < 0) n.negate();
      row.push(bd.add(P[i][j], n, uacc, vacc[j], o.paint(i, j, P[i][j]), o.weigh(P[i][j])));
    }
    ids.push(row);
  }
  const g = bd.idx[o.group];
  const mi = Math.floor((nr - 1) / 2), mj = Math.floor((nc - 1) / 2);
  const a0 = P[mi][mj], b0 = P[mi][mj + 1], c0 = P[mi + 1][mj + 1];
  du.subVectors(b0, a0); dv.subVectors(c0, a0); n.crossVectors(du, dv);
  o.ref(mi, mj, r);
  r.subVectors(a0, r);
  const flip = n.dot(r) < 0;
  for (let i = 0; i < nr - 1; i++) {
    for (let j = 0; j < nc - 1; j++) {
      const a = ids[i][j], b = ids[i][j + 1], c = ids[i + 1][j + 1], d = ids[i + 1][j];
      if (flip) g.push(a, c, b, a, d, c); else g.push(a, b, c, a, c, d);
    }
  }
}

function loft(bd, rings, segs, o) {
  const P = [];
  const A = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3();
  const phase = o.phase || 0;
  for (const r of rings) {
    A.copy(r.a).normalize();
    const ud = r.u.dot(A);
    U.copy(r.u).addScaledVector(A, -ud).normalize();
    V.crossVectors(U, A);
    const row = [];
    const e = 2 / (r.p || 2);
    for (let k = 0; k <= segs; k++) {
      const t = phase + (k / segs) * Math.PI * 2;
      const c = Math.cos(t), s = Math.sin(t);
      const cx = Math.sign(c) * Math.pow(Math.abs(c), e), cy = Math.sign(s) * Math.pow(Math.abs(s), e);
      row.push(r.c.clone().addScaledVector(V, r.rx * cx).addScaledVector(U, r.ry * cy));
    }
    P.push(row);
  }
  gridInto(bd, P, { wrap: true, group: o.group, ref: (i, j, out) => out.copy(rings[i].c), paint: (i, j, p) => o.paint(i, j, p, rings[i]), weigh: o.weigh });
}

function box(bd, c, ax, ay, az, sx, sy, sz, col, w, group) {
  const faces = [[ax, ay, az, sx, sy, sz], [ax.clone().negate(), ay, az.clone().negate(), sx, sy, sz], [ay, az, ax, sy, sz, sx], [ay.clone().negate(), az, ax.clone().negate(), sy, sz, sx], [az, ax, ay, sz, sx, sy], [az.clone().negate(), ax, ay.clone().negate(), sz, sx, sy]];
  for (const [n, t, b, sn, st, sb] of faces) {
    const base = c.clone().addScaledVector(n, sn / 2);
    const ids = [];
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) ids.push(bd.add(base.clone().addScaledVector(t, i * st / 2).addScaledVector(b, j * sb / 2), n, i * st, j * sb, col, w));
    const cr = new THREE.Vector3().crossVectors(t, b);
    if (cr.dot(n) > 0) bd.idx[group].push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    else bd.idx[group].push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
  }
}

const _tr = [0, 0, 0, 0];
function torsoAt(z) {
  for (let i = 0; i < TORSO.length - 1; i++) {
    const a = TORSO[i], b = TORSO[i + 1];
    if (z <= a[0] && z >= b[0]) { const t = (a[0] - z) / (a[0] - b[0]); _tr[0] = a[1] + (b[1] - a[1]) * t; _tr[1] = a[2] + (b[2] - a[2]) * t; _tr[2] = a[3] + (b[3] - a[3]) * t; _tr[3] = a[4] + (b[4] - a[4]) * t; return _tr; }
  }
  const e = z > TORSO[0][0] ? TORSO[0] : TORSO[TORSO.length - 1];
  _tr[0] = e[1]; _tr[1] = e[2]; _tr[2] = e[3]; _tr[3] = e[4];
  return _tr;
}
function pushOut(x, y, z, side, m) {
  const tr = torsoAt(z);
  const dy = Math.abs(y - tr[0]) / (tr[2] + m);
  if (dy >= 1) return x;
  const lim = (tr[1] + m) * Math.pow(1 - Math.pow(dy, tr[3]), 1 / tr[3]);
  return Math.abs(x) < lim ? side * lim : x;
}
function pushOutAt(a, o, side, m) {
  const x = a[o], y = a[o + 1], z = a[o + 2];
  const tr = torsoAt(z);
  const dy = Math.abs(y - tr[0]) / (tr[2] + m);
  if (dy >= 1) return;
  const lim = (tr[1] + m) * Math.pow(1 - Math.pow(dy, tr[3]), 1 / tr[3]);
  if (Math.abs(x) < lim) a[o] = side * lim;
}
function bellyY(x, z) {
  const tr = torsoAt(z), yc = tr[0], rx = tr[1], ry = tr[2], p = tr[3];
  const q = Math.min(0.999, Math.pow(Math.abs(x) / rx, p));
  return yc - ry * Math.pow(1 - q, 1 / p);
}

function buildBody(rig) {
  const bd = new Builder(4);
  const W = (names) => (p) => weigh(rig, names, p);
  const torsoSet = W(['pelvis', 'spine', 'chest', 'neck', 'head', 'clavR', 'clavL', 'thighR', 'thighL']);
  loft(bd, TORSO.map(([z, yc, rx, ry, p]) => ({ c: new THREE.Vector3(0, yc, z), a: new THREE.Vector3(0, 0, -1), u: new THREE.Vector3(0, 1, 0), rx, ry, p })), 24, {
    group: 0, phase: Math.PI, weigh: torsoSet,
    paint: (i, j, p, r) => {
      if (r.c.z < -0.49) return COL.charcoalDark;
      const side = Math.abs(p.x) / r.rx;
      if (side > 0.9 && r.c.z > -0.44 && r.c.z < 0.14) return COL.orangeDark;
      if (p.y < r.c.y - r.ry * 0.4 && Math.abs(p.x) < 0.07 && r.c.z < -0.08 && r.c.z > -0.44) return COL.grey;
      if (p.y < r.c.y - r.ry * 0.4 && side > 0.55 && side < 0.66 && r.c.z < 0.1 && r.c.z > -0.44) return COL.grey;
      return COL.charcoal;
    }
  });
  for (const s of [1, -1]) {
    const t = s > 0 ? 'R' : 'L';
    loft(bd, ARM.map(([x, ry, rx]) => ({ c: new THREE.Vector3(x * s, 0.02, -0.445), a: new THREE.Vector3(s, 0, 0), u: new THREE.Vector3(0, 1, 0), rx, ry, p: 2 })), 16, {
      group: 0, phase: Math.PI * 1.5, weigh: W(['chest', 'clav' + t, 'arm' + t, 'fore' + t, 'hand' + t]),
      paint: (i, j, p, r) => (Math.abs(r.c.x) > 0.7 && Math.abs(r.c.x) < 0.75 ? COL.white : (p.y > 0.035 && Math.abs(r.c.x) < 0.7 ? COL.orangeDark : COL.charcoal))
    });
    loft(bd, LEG.map(([z, x, yc, rx, ry]) => ({ c: new THREE.Vector3(x * s, yc, z), a: new THREE.Vector3(0, 0, 1), u: new THREE.Vector3(0, 1, 0), rx, ry, p: 2 })), 16, {
      group: 0, phase: s > 0 ? Math.PI : 0, weigh: W(['pelvis', 'thigh' + t, 'shin' + t, 'foot' + t]),
      paint: (i, j, p, r) => (LEG[i][5] ? COL.black : ((p.x - r.c.x) * s > r.rx * 0.8 && LEG[i][0] > 0.2 && LEG[i][0] < 0.9 ? COL.orangeDark : (p.y < r.c.y - r.ry * 0.7 && LEG[i][0] > 0.45 && LEG[i][0] < 0.6 ? COL.grey : COL.charcoal)))
    });
    const FIST = [[0.733, 0.02, 0.045, 0.048, 2], [0.765, 0.02, 0.043, 0.046, 2], [0.8, 0.016, 0.031, 0.045, 2.6], [0.84, 0.014, 0.029, 0.047, 3], [0.872, 0.012, 0.027, 0.046, 3]].map(([x, yc, ry, rx, p]) => ({ c: new THREE.Vector3(x * s, yc, -0.447), a: new THREE.Vector3(s, 0, 0), u: new THREE.Vector3(0, 1, 0), rx, ry, p }));
    FIST.push({ c: new THREE.Vector3(0.884 * s, 0.006, -0.447), a: new THREE.Vector3(s, -0.4, 0), u: new THREE.Vector3(0.4 * s, 1, 0), rx: 0.04, ry: 0.02, p: 3 });
    loft(bd, FIST, 16, {
      group: 1, phase: Math.PI * 1.5, weigh: W(['hand' + t]),
      paint: (i) => (i < 2 ? COL.charcoalDark : COL.glove)
    });
    for (const [dz, len, rr] of [[-0.031, 0.85, 0.0088], [-0.0105, 1, 0.0095], [0.0105, 0.95, 0.0093], [0.03, 0.78, 0.0082]]) {
      const R = 0.024 * len, rings = [];
      for (const th of [0, 0.5, 1.0, 1.5, 2.0, 2.45, 2.7]) {
        const tip = th >= 2.6;
        rings.push({ c: new THREE.Vector3((0.874 + R * Math.sin(th)) * s, 0.0 - R + R * Math.cos(th), -0.447 + dz), a: new THREE.Vector3(Math.cos(th) * s, -Math.sin(th), 0), u: new THREE.Vector3(Math.sin(th) * s, Math.cos(th), 0), rx: tip ? rr * 0.45 : rr, ry: tip ? rr * 0.4 : rr * 0.92, p: 2 });
      }
      loft(bd, rings, 8, { group: 1, weigh: W(['hand' + t]), paint: (i) => (i === 1 ? COL.grey : COL.glove) });
    }
    const tb = new THREE.Vector3(0.795 * s, 0.002, -0.474), tt = new THREE.Vector3(0.872 * s, -0.03, -0.476);
    const td = tt.clone().sub(tb).normalize();
    loft(bd, [[0, 0.015], [0.35, 0.014], [0.75, 0.012], [1, 0.006]].map(([f, r]) => ({ c: tb.clone().lerp(tt, f), a: td, u: new THREE.Vector3(0, 1, 0), rx: r, ry: r * 0.85, p: 2 })), 10, {
      group: 1, weigh: W(['hand' + t]), paint: () => COL.glove
    });
    loft(bd, SHOE.map(([y, x, z, rx, ry, p]) => ({ c: new THREE.Vector3(x * s, y, z), a: new THREE.Vector3(0, -1, 0), u: new THREE.Vector3(0, 0, -1), rx, ry, p })), 18, {
      group: 1, weigh: W(['foot' + t]),
      paint: (i, j, p, r) => (p.z > r.c.z + r.ry * 0.6 ? COL.sole : p.y < -0.165 ? COL.charcoalDark : p.y > 0.045 ? COL.charcoalDark : (Math.abs(p.y + 0.06) < 0.012 && p.z < r.c.z - r.ry * 0.4 ? COL.grey : COL.bootie))
    });
    loft(bd, SHOE.slice(1, -1).map(([y, x, z, rx, ry]) => ({ c: new THREE.Vector3(x * s, y, z + ry + 0.002), a: new THREE.Vector3(0, -1, 0), u: new THREE.Vector3(0, 0, -1), rx: rx * 1.04, ry: 0.006, p: 3 })), 12, {
      group: 1, weigh: W(['foot' + t]), paint: () => COL.sole
    });
    const mlw = [[0.104, -0.44], [0.11, -0.33], [0.117, -0.2], [0.127, -0.07], [0.138, 0.05], [0.148, 0.11]].map(([x, z]) => new THREE.Vector3(x * s, bellyY(x, z) - 0.004, z));
    loft(bd, mlw.map((c, i) => ({ c, a: mlw[Math.min(mlw.length - 1, i + 1)].clone().sub(mlw[Math.max(0, i - 1)]), u: new THREE.Vector3(0, -1, 0), rx: 0.021, ry: 0.004, p: 6 })), 8, {
      group: 0, weigh: torsoSet, paint: () => COL.black
    });
  }
  const chest = [-0.13, -0.065, 0, 0.065, 0.13].map((x) => new THREE.Vector3(x, bellyY(x, -0.3) - 0.008, -0.3));
  loft(bd, chest.map((c) => ({ c, a: new THREE.Vector3(1, 0, 0), u: new THREE.Vector3(0, -1, 0), rx: 0.018, ry: 0.004, p: 6 })), 8, {
    group: 0, weigh: torsoSet, paint: () => COL.black
  });
  const PK = [];
  for (let i = 0; i < PACK.length - 1; i++) { const m = i > 1 && i < PACK.length - 3 ? 7 : 1; for (let k = 0; k < m; k++) { const f = k / m; PK.push(PACK[i].map((v, n) => v + (PACK[i + 1][n] - v) * f)); } }
  PK.push(PACK[PACK.length - 1]);
  loft(bd, PK.map(([z, yc, rx, ry, p]) => ({ c: new THREE.Vector3(0, yc, z), a: new THREE.Vector3(0, 0, -1), u: new THREE.Vector3(0, 1, 0), rx, ry, p })), 44, {
    group: 0, phase: Math.PI * 1.5, weigh: W(['spine', 'chest']),
    paint: (i, j, p, r) => {
      const z = r.c.z, top = p.y > r.c.y + r.ry * 0.55, ax = Math.abs(p.x);
      if (!top) return ax > r.rx * 0.9 ? COL.black : COL.charcoalDark;
      if (ax > 0.118 && ax < 0.134) return COL.black;
      if (z < 0.075 && z > -0.415 && Math.abs(z + 0.2) < 0.008) return COL.black;
      if (z > 0.06 || z < -0.405) return COL.black;
      if (z < -0.2 && z > -0.405 && ax < 0.085 && Math.abs(z + 0.345 - ax * 0.75) < 0.011) return COL.orange;
      if (z < -0.2 && z > -0.405 && ax < 0.118) return COL.charcoal;
      if (z > -0.2 && z < 0.06 && ax < 0.118) return Math.abs(p.x - 0.06) < 0.012 && z > 0.02 ? COL.orangeDark : COL.charcoalDark;
      return COL.charcoalDark;
    }
  });
  loft(bd, [[-0.012, 0.004], [-0.008, 0.02], [0.006, 0.022], [0.012, 0.004]].map(([o, r]) => ({ c: BOC.clone().add(new THREE.Vector3(0, o, 0)), a: new THREE.Vector3(0, 1, 0), u: new THREE.Vector3(0, 0, 1), rx: r, ry: r, p: 2 })), 10, {
    group: 2, weigh: W(['spine']), paint: () => COL.orange
  });
  const hc = new THREE.Vector3(0, -0.008, -0.672);
  const NR = 15, NC = 32;
  const hp = (ti, phi, scale, out) => {
    const tmax = 2.28 + 0.22 * Math.pow(Math.max(0, Math.cos(phi)), 2);
    const th = Math.max(0.03, ti * tmax);
    const ry = Math.cos(phi) > 0 ? 0.141 : 0.151;
    out.set(0.13 * Math.sin(th) * Math.sin(phi), -ry * Math.sin(th) * Math.cos(phi), -0.146 * Math.cos(th));
    if (th > 1.75 && Math.cos(phi) > 0) out.y -= 0.016 * Math.pow(Math.cos(phi), 2) * smooth(1.75, 2.3, th);
    return out.multiplyScalar(scale).add(hc);
  };
  const HP = [];
  for (let i = 0; i <= NR; i++) { const row = []; for (let j = 0; j <= NC; j++) row.push(hp(i / NR, (j / NC) * Math.PI * 2, 1, new THREE.Vector3())); HP.push(row); }
  const headOnly = [[rig.index.head, 1]];
  const headW = () => headOnly;
  gridInto(bd, HP, {
    wrap: true, group: 2, ref: (i, j, out) => out.copy(hc), weigh: headW,
    paint: (i, j, p) => {
      if (i >= NR - 1) return COL.charcoalDark;
      if (i >= NR - 3) return COL.charcoal;
      const ax = Math.abs(p.x);
      if (i < 10 && p.y > hc.y - 0.07) { if (ax < 0.011) return COL.charcoal; if (ax < 0.03) return COL.orange; }
      if (i >= 6 && i <= 9 && ax > 0.06 && p.y > hc.y) return COL.orange;
      return COL.helmet;
    }
  });
  const VR = 9, VC = 16, VP = [];
  for (let i = 0; i <= VR; i++) {
    const row = [];
    const fi = i / VR;
    const ti = 0.41 + 0.34 * fi;
    const span = 1.18 * (1 - 0.22 * Math.pow(2 * fi - 1, 4));
    for (let j = 0; j <= VC; j++) row.push(hp(ti, -span + (2 * span * j) / VC, 1.028, new THREE.Vector3()));
    VP.push(row);
  }
  gridInto(bd, VP, { group: 3, ref: (i, j, out) => out.copy(hc), weigh: headW, paint: () => COL.white });
  const camDir = new THREE.Vector3(0, -Math.sin(0.5), -Math.cos(0.5));
  const camFwd = new THREE.Vector3(0, -Math.cos(0.5), Math.sin(0.5));
  const camC = hc.clone().addScaledVector(camDir, 0.168);
  box(bd, camC, new THREE.Vector3(1, 0, 0), camDir, camFwd, 0.062, 0.042, 0.034, COL.charcoalDark, headOnly, 2);
  box(bd, hc.clone().addScaledVector(camDir, 0.146), new THREE.Vector3(1, 0, 0), camDir, camFwd, 0.024, 0.012, 0.024, COL.black, headOnly, 2);
  const lc = camC.clone().addScaledVector(camFwd, 0.017).add(new THREE.Vector3(0.013, 0, 0));
  loft(bd, [[0, 0.013], [0.006, 0.013], [0.008, 0.009], [0.009, 0.002]].map(([o, r]) => ({ c: lc.clone().addScaledVector(camFwd, o), a: camFwd, u: camDir, rx: r, ry: r, p: 2 })), 12, {
    group: 2, weigh: headW, paint: (i) => (i < 2 ? COL.grey : COL.lens)
  });
  return bd.geometry(true);
}

let fabricCache = null;
function fabricMaps() {
  if (fabricCache) return fabricCache;
  const N = 256;
  const H = new Float32Array(N * N);
  const lat = (period, seed) => {
    const g = new Float32Array(period * period);
    let s = seed;
    for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
    return (x, y) => {
      const fx = (x / N) * period, fy = (y / N) * period;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = g[(y0 % period) * period + (x0 % period)], b = g[(y0 % period) * period + ((x0 + 1) % period)];
      const c = g[((y0 + 1) % period) * period + (x0 % period)], d = g[((y0 + 1) % period) * period + ((x0 + 1) % period)];
      return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    };
  };
  const n1 = lat(4, 7), n2 = lat(8, 101), n3 = lat(16, 999);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const gx = x % 16, gy = y % 16;
      const thread = (gx < 2 ? 0.5 : 0) + (gy < 2 ? 0.5 : 0);
      const weave = ((x >> 1) + (y >> 1)) & 1 ? 0.05 : 0;
      const wr = Math.abs(n1(x, y) - 0.5) * 1.2 + n2(x, y) * 0.5 + n3(x, y) * 0.2;
      H[y * N + x] = thread * 0.5 + weave + wr * 1.6;
    }
  }
  const nd = new Uint8Array(N * N * 4), rd = new Uint8Array(N * N * 4);
  const k = 2.2;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const l = H[y * N + ((x + N - 1) % N)], r = H[y * N + ((x + 1) % N)], u = H[((y + N - 1) % N) * N + x], d = H[((y + 1) % N) * N + x];
      const nx = (l - r) * k, ny = (u - d) * k;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const o = (y * N + x) * 4;
      nd[o] = Math.round((nx * inv * 0.5 + 0.5) * 255); nd[o + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255); nd[o + 2] = Math.round((inv * 0.5 + 0.5) * 255); nd[o + 3] = 255;
      const gx = x % 16, gy = y % 16;
      const rv = 0.86 + (gx < 2 || gy < 2 ? -0.06 : 0) + (n2(x, y) - 0.5) * 0.18;
      rd[o] = 255; rd[o + 1] = Math.round(Math.min(1, Math.max(0, rv)) * 255); rd[o + 2] = 255; rd[o + 3] = 255;
    }
  }
  const mk = (data) => {
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 4);
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  fabricCache = { normal: mk(nd), rough: mk(rd) };
  return fabricCache;
}

let envCache = null;
function hardEnv() {
  if (envCache) return envCache;
  const S = 32;
  const sky = [0.32, 0.52, 0.82], haze = [0.78, 0.82, 0.88], ground = [0.3, 0.28, 0.24], zen = [0.22, 0.42, 0.78];
  const face = (fn) => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const col = fn(x / (S - 1), y / (S - 1));
      const o = (y * S + x) * 4;
      img.data[o] = col[0] * 255; img.data[o + 1] = col[1] * 255; img.data[o + 2] = col[2] * 255; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  };
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const side = (u, v) => (v < 0.5 ? mix(sky, haze, Math.pow(v / 0.5, 1.6)) : mix(haze, ground, Math.min(1, (v - 0.5) / 0.18)));
  const tex = new THREE.CubeTexture([face(side), face(side), face(() => zen), face(() => ground), face(side), face(side)]);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  envCache = tex;
  return tex;
}

const PANEL_KEYS = ['orange', 'orangeDark', 'charcoal', 'charcoalDark', 'grey', 'white', 'black', 'helmet', 'glove', 'sole', 'lens', 'bootie'];
const PANEL_ROLE = ['accent', 'panel', 'base', 'dark', 'zip', 'stripe', 'strap', 'helmet', 'glove', 'sole', 'lens', 'wing'];
const PANEL_INDEX = new Map(PANEL_KEYS.map((k, i) => [COL[k], i]));
const PRINT_KIND = { none: 0, camo: 1, alpine: 1, digital: 1, splinter: 1, hex: 2, contour: 3 };

export const SUITS = [
  { id: 'ember', name: 'Ember', pal: { visor: 0x3a2a18, base: 0x3a4149, dark: 0x272c33, panel: 0xcf4512, accent: 0xff5a1f, zip: 0x4a525b, stripe: 0xeeebe4, strap: 0x0c0d0f, helmet: 0xecebe6, glove: 0x1b1e22, sole: 0x4d4843, lens: 0x040507, wing: 0xff5a1f, wingB: 0xcf4512, trim: 0x2a3037 }, stripes: [0.8, 0.05, 0, 0], chevron: [0.53, 0.05, 0.5], print: { kind: 'hex', scale: 34, colors: [0xff8350, 0xe85a22, 0xd84d18], amount: { wing: 0.3, wingB: 0.15, panel: 0.25 } } },
  { id: 'schwarzmoench', name: 'Schwarzm\u00f6nch', pal: { visor: 0x161a1f, base: 0x2c3238, dark: 0x1f2328, panel: 0x2b3137, accent: 0xff6a1a, zip: 0x3c434a, stripe: 0xff6a1a, strap: 0x0b0c0d, helmet: 0x25292e, glove: 0x15171a, sole: 0x4d4843, lens: 0x040507, wing: 0x2a3036, wingB: 0x1e2226, trim: 0x131518 }, lead: [0xff6a1a, 0.13], legTrim: 0xff6a1a, stripes: [0.86, 0.022, 0.81, 0.012], chevron: [0.6, 0.025, 0.55], print: { kind: 'hex', scale: 26, colors: [0x48505a, 0x353b42, 0x181b1e], amount: { wing: 1, wingB: 0.8, base: 0.9, panel: 1, dark: 0.5, helmet: 0.6 } } },
  { id: 'jungfrau', name: 'Jungfrau', pal: { visor: 0x1b3550, base: 0xdfe1df, dark: 0x27355a, panel: 0xc8102e, accent: 0xc8102e, zip: 0x8a9095, stripe: 0xc8102e, strap: 0x1a1c1e, helmet: 0xf1f1ee, glove: 0x2a2d30, sole: 0x4d4843, lens: 0x040507, wing: 0xe4e6e3, wingB: 0xcfd2d2, trim: 0x1f2a44 }, lead: [0xc8102e, 0.09], stripes: [0.79, 0.04, 0, 0], chevron: [0.5, 0.13, 0.45], print: { kind: 'alpine', scale: 1.25, colors: [0xb4b9bd, 0x7d838a, 0x343a40], amount: { wing: 1, wingB: 1, base: 1, helmet: 0 } } },
  { id: 'larch', name: 'Larch', pal: { visor: 0x24281a, base: 0x525840, dark: 0x30342a, panel: 0x5d6140, accent: 0xf07a22, zip: 0x6d6a58, stripe: 0xf07a22, strap: 0x15160f, helmet: 0x575b3e, glove: 0x222419, sole: 0x4d4843, lens: 0x040507, wing: 0x6c6b46, wingB: 0x52553a, trim: 0x25281c }, lead: [0xf07a22, 0.12], stripes: [0.8, 0.025, 0, 0], chevron: [0.55, 0.06, 0.5], print: { kind: 'camo', scale: 1.1, colors: [0x3e4b2b, 0x8c6a2f, 0x1d1e17], amount: { wing: 1, wingB: 1, base: 1, panel: 1, helmet: 1, dark: 0.4 } } },
  { id: 'lutschine', name: 'L\u00fctschine', pal: { visor: 0x16405e, base: 0x26374a, dark: 0x1a2533, panel: 0x2f6fa8, accent: 0x8fd8ff, zip: 0x5d6b7a, stripe: 0xeef4f8, strap: 0x0d1117, helmet: 0xeef2f5, glove: 0x18202a, sole: 0x4d4843, lens: 0x040507, wing: 0x2f6fa8, wingB: 0x245888, trim: 0x111923 }, lead: [0xeef4f8, 0.06], stripes: [0.72, 0.035, 0.8, 0.018], chevron: [0.48, 0.05, 0.6], print: { kind: 'splinter', scale: 1.6, colors: [0x4f8fc8, 0x1f4c7c, 0xa6cce6], amount: { wing: 0.85, wingB: 0.6, panel: 0.8, base: 0.25 } } },
  { id: 'contour', name: 'Contour', motif: 0, pal: { visor: 0x3b2c1a, base: 0x3c3934, dark: 0x2a2825, panel: 0xe8e2d4, accent: 0xe34234, zip: 0x6b6457, stripe: 0xe34234, strap: 0x111110, helmet: 0xe8e2d4, glove: 0x1d1c1a, sole: 0x4d4843, lens: 0x040507, wing: 0xe8e2d4, wingB: 0xd6cfbf, trim: 0x2b2925 }, lead: [0xe34234, 0.1], stripes: [0.9, 0.012, 0.87, 0.012], chevron: [0.6, 0.05, 0.5], print: { kind: 'contour', scale: 0.9, colors: [0x4a3524, 0x2e2116, 0xe2c896], amount: { wing: 1, wingB: 0.7, panel: 1, helmet: 0.7 } } },
  { id: 'kestrel', name: 'Kestrel', pal: { visor: 0x3a2414, base: 0x4a3328, dark: 0x2e2019, panel: 0xa5532a, accent: 0xefe3c8, zip: 0x6a584c, stripe: 0xefe3c8, strap: 0x17110d, helmet: 0xefe3c8, glove: 0x2a1d16, sole: 0x4d4843, lens: 0x040507, wing: 0xa5532a, wingB: 0x8a4424, trim: 0x2a1d16 }, lead: [0, 0], stripes: [0.5, 0.025, 0, 0], chevron: [0, 0, 0], tip: [0xefe3c8, 0.6, 0.35, 0.66, 0.8], print: { kind: 'splinter', scale: 1.4, colors: [0xb8643a, 0x8e4522, 0xc98a5a], amount: { wing: 0.3, wingB: 0.25, panel: 0.25 } } },
  { id: 'firn', name: 'Firn', pal: { visor: 0x1f4a66, base: 0xe4eaee, dark: 0x2b3a4a, panel: 0x9fd3ea, accent: 0x4fb0dc, zip: 0x8a97a3, stripe: 0xffffff, strap: 0x1a2028, helmet: 0xf4f7f9, glove: 0x26313c, sole: 0x4d4843, lens: 0x040507, wing: 0xedf2f5, wingB: 0xcde1eb, trim: 0x24323f }, lead: [0x4fb0dc, 0.08], stripes: [0.8, 0.03, 0.76, 0.012], chevron: [0.52, 0.05, 0.5], tip: [0x4fb0dc, 0.62, 0.3, 0, 0.7], print: { kind: 'alpine', scale: 1.3, colors: [0xbcd9e8, 0x8cbfd8, 0x4f86a8], amount: { wing: 0.55, wingB: 0.5, base: 0.4 } } },
  { id: 'granite', name: 'Granite', pal: { visor: 0x4a4a10, base: 0x4c5055, dark: 0x2c2f33, panel: 0x6a6f75, accent: 0xe8e021, zip: 0x7a7f85, stripe: 0xe8e021, strap: 0x141516, helmet: 0xe8e021, glove: 0x1f2124, sole: 0x4d4843, lens: 0x040507, wing: 0x62676d, wingB: 0x4c5055, trim: 0x1f2124 }, lead: [0, 0], stripes: [0, 0, 0, 0], chevron: [0, 0, 0], tip: [0xe8e021, 0.58, 0.4, 0.6, 1], print: { kind: 'splinter', scale: 1.8, colors: [0x70757b, 0x55595e, 0x868b91], amount: { wing: 0.5, wingB: 0.4, panel: 0.5, base: 0.3 } } },
  { id: 'gentian', name: 'Gentian', pal: { visor: 0x4a3a12, base: 0x1b2a6a, dark: 0x111a42, panel: 0x2747b8, accent: 0xf2c230, zip: 0x3a4a7a, stripe: 0xf2c230, strap: 0x0c1024, helmet: 0x1f3a9e, glove: 0x121a3a, sole: 0x4d4843, lens: 0x040507, wing: 0x1f3a9e, wingB: 0x172e82, trim: 0x0e1530 }, lead: [0xf2c230, 0.1], stripes: [0.82, 0.04, 0, 0], chevron: [0, 0, 0], tip: [0xf2c230, 0, 0.5, 0.6, 0.8], print: { kind: 'hex', scale: 30, colors: [0x2a4cc0, 0x1c3592, 0x14286e], amount: { wing: 0.35, wingB: 0.3, panel: 0.3 } } },
  { id: 'vapour', name: 'Vapour', pal: { visor: 0x2a3a10, base: 0x22262a, dark: 0x16191c, panel: 0x9be22d, accent: 0x9be22d, zip: 0x3a3f44, stripe: 0xf2f5ee, strap: 0x0e1012, helmet: 0x9be22d, glove: 0x16191c, sole: 0x4d4843, lens: 0x040507, wing: 0x9be22d, wingB: 0x6fa820, trim: 0x16191c }, lead: [0, 0], stripes: [0.3, 0.02, 0, 0], chevron: [0, 0, 0], tip: [0x22262a, 0.45, 0.5, 0.55, 1], print: { kind: 'none', amount: {} } },
  { id: 'alpenglow', name: 'Alpenglow', pal: { visor: 0x5a2a4a, base: 0x3a2c48, dark: 0x271f34, panel: 0xf09a6a, accent: 0xffc29a, zip: 0x6a5a78, stripe: 0xffe2c8, strap: 0x1a1422, helmet: 0xf2d8e0, glove: 0x2a2034, sole: 0x4d4843, lens: 0x040507, wing: 0xe8735a, wingB: 0x8a4fa0, trim: 0x2a1f35 }, lead: [0xffc29a, 0.08], stripes: [0.78, 0.03, 0.82, 0.015], chevron: [0, 0, 0], tip: [0x7a4a9a, 0.55, 0.4, 0.58, 1], print: { kind: 'splinter', scale: 1.5, colors: [0xf08a62, 0xc0608a, 0x7a4a9a], amount: { wing: 0.45, wingB: 0.4, panel: 0.3 } } },
  { id: 'nordwand', name: 'Nordwand', pal: { visor: 0x3a1418, base: 0x2a2d31, dark: 0x1a1c1f, panel: 0x3a3e43, accent: 0xd81e2c, zip: 0x4a4e53, stripe: 0xf2f2ef, strap: 0x0d0e10, helmet: 0xf2f2ef, glove: 0x1a1c1f, sole: 0x4d4843, lens: 0x040507, wing: 0x2e3135, wingB: 0x24272a, trim: 0x16181a }, lead: [0, 0], stripes: [0.58, 0.022, 0.64, 0.01], chevron: [0, 0, 0], tip: [0xd81e2c, 0.66, 0, 0.66, 0.9], print: { kind: 'contour', scale: 0.9, colors: [0x3a3d42, 0x24272b, 0x4a4e54], amount: { wing: 0.35, wingB: 0.3, panel: 0.35 } } },
  { id: 'summit', name: 'Summit', pal: { visor: 0x9a7420, base: 0x16171b, dark: 0x0d0e10, panel: 0x1e2025, accent: 0xd4a63a, zip: 0x3a3c42, stripe: 0xd4a63a, strap: 0x0a0a0c, helmet: 0x121316, glove: 0x0f1013, sole: 0x4d4843, lens: 0x040507, wing: 0x17181c, wingB: 0x101115, trim: 0x0a0b0d }, lead: [0xd4a63a, 0.06], stripes: [0.8, 0.03, 0.77, 0.012], chevron: [0.56, 0.04, 0.5], tip: [0xd4a63a, 0.78, 0, 0, 0.6], print: { kind: 'hex', scale: 26, colors: [0x26282e, 0x1c1e22, 0x111215], amount: { wing: 0.6, wingB: 0.5, panel: 0.5, base: 0.4 } } }
];
for (const s of SUITS) s.colors = [s.pal.wing, s.pal.base, s.pal.accent].map((c) => '#' + c.toString(16).padStart(6, '0'));

function periodicNoise(period, seed) {
  const g = new Float32Array(period * period);
  let s = seed;
  for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const xa = ((x0 % period) + period) % period, ya = ((y0 % period) + period) % period;
    const xb = (xa + 1) % period, yb = (ya + 1) % period;
    const a = g[ya * period + xa], b = g[ya * period + xb], c = g[yb * period + xa], d = g[yb * period + xb];
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  };
}

const PRINT_FILES = { contour: 'contour.png' };
let printBase = null;
try { printBase = new URL('../textures/suits/', import.meta.url).href; } catch (_) { printBase = './textures/suits/'; }
function printKindCode(kind) { return kind === 'contour' ? 3 : PRINT_FILES[kind] ? 1 : PRINT_KIND[kind] || 0; }
const printCache = new Map();
function printTexture(kind) {
  if (printCache.has(kind)) return printCache.get(kind);
  if (PRINT_FILES[kind]) {
    const ft = new THREE.TextureLoader().load(printBase + PRINT_FILES[kind]);
    ft.wrapS = ft.wrapT = kind === 'contour' ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
    ft.colorSpace = THREE.NoColorSpace;
    ft.anisotropy = 8;
    printCache.set(kind, ft);
    return ft;
  }
  const N = kind === 'none' || kind === 'hex' ? 4 : 512;
  const data = new Uint8Array(N * N * 4);
  const seedOf = { camo: 11, alpine: 37, digital: 57, splinter: 71, contour: 93 }[kind] || 1;
  if (N > 4) {
    const oct = [4, 8, 16, 32].map((p, i) => periodicNoise(p, seedOf * 131 + i * 977));
    const warp = [periodicNoise(4, seedOf + 5), periodicNoise(4, seedOf + 9)];
    const fbm = (u, v, off) => { let a = 0, w = 0.5, t = 0; for (let i = 0; i < 4; i++) { const p = [4, 8, 16, 32][i]; a += w * oct[i](u * p + off * 1.7, v * p - off * 2.3); t += w; w *= 0.5; } return a / t; };
    const sites = [];
    if (kind === 'splinter') { let s = seedOf; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 70; i++) sites.push([r(), r(), Math.floor(r() * 4), 0.4 + r() * 2.2]); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let u = x / N, v = y / N;
      if (kind === 'digital') { u = Math.floor(x / 10) * 10 / N; v = Math.floor(y / 10) * 10 / N; }
      const o = (y * N + x) * 4;
      if (kind === 'splinter') {
        let best = 1e9, sec = 1e9, lay = 0;
        for (const [sx, sy, l, an] of sites) {
          let dx = u - sx, dy = v - sy;
          dx -= Math.round(dx); dy -= Math.round(dy);
          const ca = Math.cos(an), sa = Math.sin(an);
          const px = dx * ca + dy * sa, py = -dx * sa + dy * ca;
          const d = Math.max(Math.abs(px) * 0.55, Math.abs(py) * 1.6) + Math.abs(px + py) * 0.2;
          if (d < best) { sec = best; best = d; lay = l; } else if (d < sec) sec = d;
        }
        data[o] = lay === 1 ? 255 : 0; data[o + 1] = lay === 2 ? 255 : 0; data[o + 2] = lay === 3 ? 255 : 0; data[o + 3] = 255;
        continue;
      }
      const wu = u + 0.08 * (warp[0](u * 4, v * 4) - 0.5), wv = v + 0.08 * (warp[1](u * 4, v * 4) - 0.5);
      if (kind === 'contour') {
        const h = fbm(wu, wv, 0.3);
        const hv = Math.round(Math.min(1, Math.max(0, (h - 0.2) / 0.6)) * 255);
        data[o] = hv; data[o + 1] = hv; data[o + 2] = hv; data[o + 3] = 255;
        continue;
      }
      const th = kind === 'alpine' ? [0.53, 0.56, 0.6] : [0.5, 0.53, 0.58];
      const f = (k) => { const n = fbm(wu, wv, k * 3.1 + 0.5); return n > th[k] ? 1 : 0; };
      const l1 = f(0), l2 = f(1), l3 = f(2);
      data[o] = l1 * 255; data[o + 1] = l2 * 255; data[o + 2] = l3 * 255; data[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  printCache.set(kind, t);
  return t;
}

const PRINT_GLSL = `
uniform sampler2D tPrint;
uniform vec3 pCol0;
uniform vec3 pCol1;
uniform vec3 pCol2;
uniform vec4 pParam;
float printHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 applyPrint(vec3 c, vec2 uvm, float w) {
  if (w <= 0.001 || pParam.y < 0.5 || pParam.z < 0.5) return c;
  vec2 p = uvm * pParam.x;
  if (pParam.y < 1.5) {
    vec4 m = texture2D(tPrint, p);
    c = mix(c, pCol0, m.r * w);
    c = mix(c, pCol1, m.g * w);
    c = mix(c, pCol2, m.b * w);
  } else if (pParam.y < 2.5) {
    const vec2 s = vec2(1.0, 1.7320508);
    vec4 hc = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
    vec4 h = vec4(p - hc.xy * s, p - (hc.zw + 0.5) * s);
    bool first = dot(h.xy, h.xy) < dot(h.zw, h.zw);
    vec2 q = abs(first ? h.xy : h.zw);
    vec2 id = first ? hc.xy : hc.zw + 0.5;
    float e = 0.5 - max(dot(q, s * 0.5), q.x);
    float aa = fwidth(p.x) * 1.2;
    float fade = 1.0 - smoothstep(0.15, 0.5, aa);
    float line = 1.0 - smoothstep(0.03, 0.05 + aa, e);
    float r = printHash(id);
    float big = printHash(floor(id / 3.0) + 17.0);
    c = mix(c, pCol1, step(0.8, r) * step(0.45, big) * 0.8 * w * fade);
    c = mix(c, pCol2, step(r, 0.08) * step(0.5, big) * 0.6 * w * fade);
    c = mix(c, pCol0, line * w * fade);
  } else {
    float hgt = texture2D(tPrint, p).r * 12.0;
    float aa = fwidth(hgt);
    float d = 0.5 - abs(fract(hgt) - 0.5);
    float major = mod(floor(hgt + 0.5), 5.0) < 0.5 ? 1.0 : 0.0;
    float perM = aa / max(max(fwidth(uvm.x), fwidth(uvm.y)), 1e-5);
    float lw = min(mix(0.0035, 0.006, major) * perM, 0.3);
    float line = 1.0 - smoothstep(lw, lw + aa, d);
    float fade = 1.0 - smoothstep(0.35, 0.9, aa);
    c = mix(c, mix(pCol0, pCol1, major), line * w * fade);
  }
  return c;
}
`;

const WING_GLSL = `
varying vec4 vWuv;
varying vec2 vSuitUv;
uniform vec3 wTop;
uniform vec3 wBot;
uniform vec3 wTrim;
uniform vec3 wStripe;
uniform vec4 wStripes;
uniform vec4 wLeg;
uniform vec4 wMisc;
uniform vec4 wLead;
uniform vec4 wLegTE;
uniform vec4 wTip;
uniform vec4 wTipK;
uniform sampler2D tMotif;
uniform vec4 wMotif;
float wBand(float x, float c, float hw, float aa) { return hw <= 0.0 ? 0.0 : 1.0 - smoothstep(hw - aa, hw + aa, abs(x - c)); }
float wingCells(vec4 w) { return mix(6.0, 4.0, step(0.5, w.w)); }
float wingHeight(vec4 w) {
  float cu = w.x * wingCells(w);
  float cf = fract(cu);
  float crown = pow(max(sin(3.14159 * cf), 0.0), 0.65);
  float env = smoothstep(0.02, 0.22, w.y) * (1.0 - smoothstep(0.78, 0.98, w.y));
  return wMisc.x * 0.014 * crown * env * mix(1.0, 0.45, w.z);
}
vec3 wingColor(vec4 w, vec2 uvm) {
  float pu = w.x, pv = w.y, bot = w.z, leg = w.w;
  vec3 c = mix(wTop, wBot, bot);
  float fu = fwidth(pu) * 0.75, fv = fwidth(pv) * 0.75;
  float trim = max(smoothstep(0.885 - fv, 0.885 + fv, pv), (1.0 - leg) * smoothstep(0.935 - fu, 0.935 + fu, pu));
  float st = (1.0 - leg) * max(wBand(pu, wStripes.x, wStripes.y, fu), wBand(pu, wStripes.z, wStripes.w, fu));
  float chev = leg * wBand(pv + abs(pu - 0.5) * wLeg.z, wLeg.x, wLeg.y, fv * 1.5);
  c = mix(c, wStripe, max(st, chev) * (1.0 - trim));
  float lead = (1.0 - bot) * (1.0 - leg) * (1.0 - smoothstep(wLead.w - fv, wLead.w + fv, pv)) * step(0.001, wLead.w);
  c = mix(c, wLead.rgb, lead * (1.0 - trim));
  float tipArm = (1.0 - leg) * step(0.001, wTip.w) * smoothstep(wTip.w - fu * 1.5, wTip.w + fu * 1.5, pu - (pv - 0.5) * wTipK.x);
  float tipLeg = leg * step(0.001, wTipK.y) * smoothstep(wTipK.y - fv * 1.5, wTipK.y + fv * 1.5, pv - abs(pu - 0.5) * wTipK.x * 0.6);
  float tip = max(tipArm, tipLeg) * mix(1.0, wTipK.z, bot);
  c = mix(c, wTip.rgb, tip * (1.0 - trim));
  c = mix(c, mix(wTrim, wLegTE.rgb, leg * wLegTE.w), trim);
  c = applyPrint(c, uvm, mix(wMisc.z, wMisc.w, bot) * (1.0 - trim) * (1.0 - max(max(st, chev), max(lead, tip))));
  if (wMotif.x > 0.001 && wMisc.y > 0.5) {
    float mh = texture2D(tMotif, uvm * wMotif.y).r * 16.0;
    float ma = fwidth(mh);
    float md = 0.5 - abs(fract(mh) - 0.5);
    float mw = min(0.003 * ma / max(max(fwidth(uvm.x), fwidth(uvm.y)), 1e-5), 0.3);
    float ml = (1.0 - smoothstep(mw, mw + ma, md)) * (1.0 - smoothstep(0.35, 0.9, ma));
    c *= 1.0 - wMotif.x * ml * (1.0 - trim);
  }
  float cells = wingCells(w);
  float cu = pu * cells;
  float cf = fract(cu);
  float d = min(cf, 1.0 - cf);
  float aa = fwidth(cu);
  float ribFade = 1.0 - smoothstep(0.12, 0.35, aa);
  float rib = (1.0 - smoothstep(0.03, 0.03 + aa * 1.2, d)) * ribFade * step(0.03, pv);
  float crown = sin(3.14159 * cf);
  c *= (1.0 - 0.38 * rib) * (0.8 + 0.2 * mix(1.0, sqrt(crown), ribFade));
  float te = smoothstep(0.93, 1.0, pv);
  c *= 1.0 - 0.18 * te;
  float mouthU = (1.0 - leg) * (step(0.06, pu) * step(pu, 0.62)) + leg * step(0.2, pu) * step(pu, 0.8);
  float mouth = bot * mouthU * smoothstep(0.035, 0.045, pv) * (1.0 - smoothstep(0.1, 0.11, pv)) * smoothstep(0.08, 0.12, d);
  vec2 mg = vec2(pu * cells * 14.0, pv * 160.0);
  float mf = 1.0 - smoothstep(0.2, 0.5, max(fwidth(mg.x), fwidth(mg.y)));
  float mesh = max(1.0 - smoothstep(0.08, 0.2, abs(fract(mg.x) - 0.5) * 2.0 - 0.8), 1.0 - smoothstep(0.08, 0.2, abs(fract(mg.y) - 0.5) * 2.0 - 0.8)) * mf;
  c = mix(c, vec3(0.008) + 0.05 * mesh, mouth * 0.94);
  return c;
}
`;

function suitUniforms() {
  return {
    tPrint: { value: printTexture('none') },
    pCol0: { value: new THREE.Color() }, pCol1: { value: new THREE.Color() }, pCol2: { value: new THREE.Color() },
    pParam: { value: new THREE.Vector4(1, 0, 1, 0) },
    wTop: { value: new THREE.Color() }, wBot: { value: new THREE.Color() }, wTrim: { value: new THREE.Color() }, wStripe: { value: new THREE.Color() },
    wStripes: { value: new THREE.Vector4() }, wLeg: { value: new THREE.Vector4() }, wMisc: { value: new THREE.Vector4(0.6, 1, 0, 0) }, wLead: { value: new THREE.Vector4() }, wLegTE: { value: new THREE.Vector4() }, wTip: { value: new THREE.Vector4() }, wTipK: { value: new THREE.Vector4() },
    tMotif: { value: printTexture('contour') }, wMotif: { value: new THREE.Vector4(0, 1.0, 0, 0) }
  };
}

function bodyShader(m, U, seamM, gloss) {
  m.onBeforeCompile = (sh) => {
    for (const k of ['tPrint', 'pCol0', 'pCol1', 'pCol2', 'pParam']) sh.uniforms[k] = U[k];
    sh.uniforms.seamP = { value: new THREE.Vector2(1 / seamM, gloss) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float pw;\nvarying float vPw;\nvarying vec2 vSuitUv;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvSuitUv = uv;\nvPw = pw;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPw;\nvarying vec2 vSuitUv;\nuniform vec2 seamP;\n' + PRINT_GLSL).replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb = applyPrint(diffuseColor.rgb, vSuitUv, vPw);
  float su = fract(vSuitUv.x * seamP.x);
  float sd = min(su, 1.0 - su) / seamP.x;
  float sw = fwidth(vSuitUv.x);
  float sFade = (1.0 - smoothstep(0.004, 0.012, sw)) * step(0.001, seamP.x);
  float seam = (1.0 - smoothstep(0.0012, 0.0035 + sw, sd)) * sFade;
  diffuseColor.rgb *= 1.0 - 0.4 * seam;`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor + 0.06 * seam, 0.04, 1.0);`);
  };
  m.customProgramCacheKey = () => 'pilot-body-' + seamM + '-' + gloss;
}

function wingShader(m, U) {
  m.onBeforeCompile = (sh) => {
    for (const k of Object.keys(U)) sh.uniforms[k] = U[k];
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 wuv;\nvarying vec4 vWuv;\nvarying vec2 vSuitUv;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvWuv = wuv;\nvSuitUv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PRINT_GLSL + WING_GLSL).replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb = wingColor(vWuv, vSuitUv);`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (wMisc.y > 0.5) {
    float wh = wingHeight(vWuv);
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
    float dhx = dFdx(wh), dhy = dFdy(wh);
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
    normal = normalize(abs(det) * normal - grad);
  }`);
  };
  m.customProgramCacheKey = () => 'pilot-wing-4';
}

function makeMaterials(opts) {
  const maps = fabricMaps();
  if (opts.ghost) {
    const tint = new THREE.Color(opts.ghostColor || 0x9fd8ff);
    const g = new THREE.MeshStandardMaterial({ color: tint, emissive: tint.clone().multiplyScalar(0.2), roughness: 0.55, metalness: 0, transparent: true, opacity: opts.ghostOpacity || 0.35, depthWrite: false });
    const g2 = g.clone();
    g2.side = THREE.DoubleSide;
    const depth = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, transparent: true });
    const depth2 = depth.clone();
    depth2.side = THREE.DoubleSide;
    const line = new THREE.LineBasicMaterial({ color: tint, transparent: true, opacity: 0.25, depthWrite: false });
    return { ghost: true, body: g, wing: g2, canopy: g2, rig: g2, line, depth, depth2, envMats: [] };
  }
  const env = hardEnv();
  const U = suitUniforms();
  const fabric = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0, normalMap: maps.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: maps.rough, envMapIntensity: 0.75 });
  const leather = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, normalMap: maps.normal, normalScale: new THREE.Vector2(0.18, 0.18), envMapIntensity: 0.7 });
  const hard = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0, envMapIntensity: 0.85 });
  const visor = new THREE.MeshStandardMaterial({ color: 0x1a2733, roughness: 0.05, metalness: 0.9, envMapIntensity: 1.25 });
  const wing = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0, side: THREE.DoubleSide, normalMap: maps.normal, normalScale: new THREE.Vector2(0.32, 0.32), roughnessMap: maps.rough, envMapIntensity: 0.75 });
  const canopy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0, side: THREE.DoubleSide, normalMap: maps.normal, normalScale: new THREE.Vector2(0.28, 0.28), roughnessMap: maps.rough, envMapIntensity: 0.8 });
  const rig = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.7 });
  const line = new THREE.LineBasicMaterial({ color: 0x1d1e21, transparent: true, opacity: 0.8, depthWrite: false });
  bodyShader(fabric, U, 0.2, 1);
  bodyShader(leather, U, 0, 0.4);
  bodyShader(hard, U, 0, 0.2);
  wingShader(wing, U);
  return { ghost: false, body: [fabric, leather, hard, visor], wing, canopy, rig, line, envMats: [fabric, leather, hard, visor, wing, canopy, rig], env, normalMats: [fabric, leather, wing, canopy], U };
}

const _sc = new THREE.Color();
function suitById(id) { return SUITS.find((s) => s.id === id) || SUITS[0]; }
function applySuit(ud, id) {
  const suit = suitById(id);
  ud.suit = suit.id;
  if (ud.ghost) return suit;
  const pal = suit.pal, pr = suit.print || { kind: 'none', amount: {} }, amt = pr.amount || {};
  const g = ud.body.geometry, pk = g.attributes.panel.array, col = g.attributes.color.array, pw = g.attributes.pw.array;
  const lin = PANEL_ROLE.map((r) => _sc.setHex(pal[r] !== undefined ? pal[r] : 0x808080, THREE.SRGBColorSpace).toArray([]));
  const w = PANEL_ROLE.map((r) => amt[r] || 0);
  for (let i = 0; i < pk.length; i++) { const k = pk[i] | 0, c = lin[k]; col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; pw[i] = w[k]; }
  g.attributes.color.needsUpdate = true;
  g.attributes.pw.needsUpdate = true;
  const U = ud.mats.U;
  U.wTop.value.setHex(pal.wing, THREE.SRGBColorSpace);
  U.wBot.value.setHex(pal.wingB, THREE.SRGBColorSpace);
  U.wTrim.value.setHex(pal.trim, THREE.SRGBColorSpace);
  U.wStripe.value.setHex(pal.stripe, THREE.SRGBColorSpace);
  const sp = suit.stripes || [0, 0, 0, 0], ch = suit.chevron || [0, 0, 0];
  U.wStripes.value.set(sp[0], sp[1], sp[2], sp[3]);
  U.wLeg.value.set(ch[0], ch[1], ch[2], 0);
  const ld = suit.lead || [0, 0];
  _sc.setHex(ld[0], THREE.SRGBColorSpace);
  U.wLead.value.set(_sc.r, _sc.g, _sc.b, ld[1]);
  _sc.setHex(suit.legTrim !== undefined ? suit.legTrim : 0, THREE.SRGBColorSpace);
  U.wLegTE.value.set(_sc.r, _sc.g, _sc.b, suit.legTrim !== undefined ? 1 : 0);
  const tp = suit.tip || [0, 0, 0, 0, 0];
  _sc.setHex(tp[0], THREE.SRGBColorSpace);
  U.wTip.value.set(_sc.r, _sc.g, _sc.b, tp[1]);
  U.wTipK.value.set(tp[2] || 0, tp[3] || 0, tp[4] !== undefined ? tp[4] : 1, 0);
  if (canopyMod.setCanopySuit && ud.can) { try { canopyMod.setCanopySuit(ud.can, suit); } catch (_) {} }
  U.wMotif.value.set(suit.motif !== undefined ? suit.motif : 0.18, 1.0, 0, 0);
  U.wMisc.value.z = amt.wing || 0;
  U.wMisc.value.w = amt.wingB || 0;
  const pc = pr.colors || [0, 0, 0];
  U.pCol0.value.setHex(pc[0], THREE.SRGBColorSpace);
  U.pCol1.value.setHex(pc[1], THREE.SRGBColorSpace);
  U.pCol2.value.setHex(pc[2], THREE.SRGBColorSpace);
  U.pParam.value.set(pr.scale || 1, printKindCode(pr.kind), ud.st && ud.st.quality === 0 ? 0 : 1, 0);
  U.tPrint.value = printTexture(pr.kind || 'none');
  if (ud.mats.body && ud.mats.body[3]) ud.mats.body[3].color.setHex(pal.visor !== undefined ? pal.visor : 0x1a2733, THREE.SRGBColorSpace);
  return suit;
}

const SEASON_SUIT = { summer: 'ember', spring: 'ember', autumn: 'jungfrau', winter: 'ember' };
export function defaultSuitFor(season) { return SEASON_SUIT[season] || 'ember'; }

export function setFlyerSuit(mesh, id) {
  const ud = mesh && mesh.userData;
  if (!ud || !ud.st) return null;
  const s = applySuit(ud, id);
  return s ? s.id : null;
}

function catmullA(pts, n, t, arr, o) {
  const f = t * (n - 1);
  let i = Math.floor(f);
  if (i > n - 2) i = n - 2;
  if (i < 0) i = 0;
  const s = f - i, s2 = s * s, s3 = s2 * s;
  const p0 = pts[i > 0 ? i - 1 : 0], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2 < n ? i + 2 : n - 1];
  const a = -0.5 * s3 + s2 - 0.5 * s, b = 1.5 * s3 - 2.5 * s2 + 1, c = -1.5 * s3 + 2 * s2 + 0.5 * s, d = 0.5 * s3 - 0.5 * s2;
  arr[o] = p0.x * a + p1.x * b + p2.x * c + p3.x * d;
  arr[o + 1] = p0.y * a + p1.y * b + p2.y * c + p3.y * d;
  arr[o + 2] = p0.z * a + p1.z * b + p2.z * c + p3.z * d;
}

function catmull(pts, n, t, out) {
  const f = t * (n - 1);
  let i = Math.floor(f);
  if (i > n - 2) i = n - 2;
  if (i < 0) i = 0;
  const s = f - i, s2 = s * s, s3 = s2 * s;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
  const a = -0.5 * s3 + s2 - 0.5 * s, b = 1.5 * s3 - 2.5 * s2 + 1, c = -1.5 * s3 + 2 * s2 + 0.5 * s, d = 0.5 * s3 - 0.5 * s2;
  return out.set(p0.x * a + p1.x * b + p2.x * c + p3.x * d, p0.y * a + p1.y * b + p2.y * c + p3.y * d, p0.z * a + p1.z * b + p2.z * c + p3.z * d);
}

function cp(rig, names, x, y, z) { const p = new THREE.Vector3(x, y, z); return { p, w: weigh(rig, names, p), m: new THREE.Vector3() }; }

function wingDefs(rig) {
  const out = [];
  for (const s of [1, -1]) {
    const t = s > 0 ? 'R' : 'L';
    const armSet = ['chest', 'clav' + t, 'arm' + t, 'fore' + t, 'hand' + t];
    const pit = cp(rig, ['chest', 'clav' + t, 'arm' + t], 0.165 * s, 0.012, -0.425);
    const wrist = cp(rig, ['fore' + t, 'hand' + t], 0.745 * s, 0.02, -0.445);
    const tipT = cp(rig, ['fore' + t, 'hand' + t], 0.742 * s, 0.014, -0.335);
    const hip = cp(rig, ['pelvis', 'thigh' + t], 0.13 * s, 0, 0.2);
    const le = [pit];
    for (const x of [0.25, 0.33, 0.41, 0.475, 0.55, 0.63, 0.7]) le.push(cp(rig, armSet, x * s, 0.02, -0.445));
    le.push(wrist);
    const root = [pit];
    for (const [x, z] of [[0.155, -0.32], [0.148, -0.18], [0.138, -0.04], [0.142, 0.08]]) root.push(cp(rig, ['chest', 'spine', 'pelvis', 'thigh' + t], x * s, 0, z));
    root.push(hip);
    out.push({ kind: 'arm', side: s, nu: 36, nv: 14, ribs: [6, 12, 18, 24, 30], le, root, tip: [wrist, tipT], trail: [hip, tipT], sgn: s > 0 ? -1 : 1, thick: 0.066, scallop: 0.04 });
  }
  const lt = cp(rig, ['pelvis', 'thighL'], -0.09, -0.005, 0.17), rt = cp(rig, ['pelvis', 'thighR'], 0.09, -0.005, 0.17);
  const la = cp(rig, ['shinL', 'footL'], -0.095, 0, 0.94), ra = cp(rig, ['shinR', 'footR'], 0.095, 0, 0.94);
  const crotch = cp(rig, ['pelvis'], 0, -0.004, 0.16);
  const legL = [lt], legR = [rt];
  for (const z of [0.35, 0.53, 0.74]) { legL.push(cp(rig, ['pelvis', 'thighL', 'shinL'], -0.095, -0.004, z)); legR.push(cp(rig, ['pelvis', 'thighR', 'shinR'], 0.095, -0.004, z)); }
  legL.push(la); legR.push(ra);
  out.push({ kind: 'leg', side: 0, nu: 16, nv: 14, ribs: [4, 8, 12], le: [lt, crotch, rt], root: legL, tip: legR, trail: [la, ra], sgn: -1, thick: 0.056, scallop: 0.09 });
  return out;
}

const _w = { a: new THREE.Vector3(), b: new THREE.Vector3() };

function skinCp(rig, c, qm, pm) {
  c.m.set(0, 0, 0);
  const cw = c.w;
  for (let k = 0; k < cw.length; k++) {
    const bi = cw[k][0];
    _w.a.copy(c.p).sub(rig.defs[bi].head).applyQuaternion(qm[bi]).add(pm[bi]);
    c.m.addScaledVector(_w.a, cw[k][1]);
  }
}

function setupWing(def) {
  const NU = def.nu + 1, NV = def.nv + 1, n = NU * NV;
  def.L = new Float64Array(NU * 3);
  def.T = new Float64Array(NU * 3);
  def.R = new Float64Array(NV * 3);
  def.K = new Float64Array(NV * 3);
  def.base = new Float32Array(n * 3);
  def.bn = new Float32Array(n * 3);
  def.NU = NU; def.NV = NV; def.n = n;
  def.leM = def.le.map((c) => c.m);
  def.rootM = def.root.map((c) => c.m);
  def.tipM = def.tip.map((c) => c.m);
  def.all = [...new Set([...def.le, ...def.root, ...def.tip])];
  def.ribMask = new Float32Array(NU).fill(1);
  const cl = def.nu / (def.ribs.length + 1);
  for (let i = 0; i < NU; i++) { const f = (i % cl) / cl; def.ribMask[i] = 0.4 + 0.6 * Math.pow(Math.sin(Math.PI * f), 0.55); }
}

const _uz = new THREE.Vector3();
function wingBase(rig, def, qm, pm) {
  const uz = def.uz || 0;
  for (const c of def.all) {
    if (uz > 0 && def.qm2) { skinCp(rig, c, def.qm2, def.pm2); _uz.copy(c.m); skinCp(rig, c, qm, pm); c.m.lerp(_uz, uz); }
    else skinCp(rig, c, qm, pm);
  }
  const { NU, NV, nu, nv } = def;
  const T0 = def.trail[0].m, T1 = def.trail[1].m;
  const L = def.L, T = def.T, R = def.R, K = def.K;
  for (let i = 0; i < NU; i++) {
    const u = i / nu, o = i * 3;
    catmullA(def.leM, def.leM.length, u, L, o);
    T[o] = T0.x + (T1.x - T0.x) * u; T[o + 1] = T0.y + (T1.y - T0.y) * u; T[o + 2] = T0.z + (T1.z - T0.z) * u;
  }
  const tipM = def.tipM;
  for (let j = 0; j < NV; j++) {
    const v = j / nv, o = j * 3;
    catmullA(def.rootM, def.rootM.length, v, R, o);
    if (tipM.length > 2) catmullA(tipM, tipM.length, v, K, o);
    else { const a = tipM[0], c = tipM[1]; K[o] = a.x + (c.x - a.x) * v; K[o + 1] = a.y + (c.y - a.y) * v; K[o + 2] = a.z + (c.z - a.z) * v; }
  }
  const tl = T0.distanceTo(T1);
  def.trailLen = tl;
  const taut = def.restT ? clamp01(tl / def.restT) : 1;
  const cl = nu / (def.ribs.length + 1);
  for (let i = 1; i < nu; i++) {
    const u = i / nu, o = i * 3;
    const cf = (i % cl) / cl;
    const sc = def.scallop * Math.sin(Math.PI * u) * (0.35 + 0.65 * taut * taut) + 0.014 * Math.sin(Math.PI * cf) * taut;
    const bx = L[o] - T[o], by = L[o + 1] - T[o + 1], bz = L[o + 2] - T[o + 2];
    const bl = Math.sqrt(bx * bx + by * by + bz * bz);
    if (bl > 1e-5) { const k = Math.min(sc, bl * 0.4) / bl; T[o] += bx * k; T[o + 1] += by * k; T[o + 2] += bz * k; }
  }
  const on = nu * 3;
  const p00x = L[0], p00y = L[1], p00z = L[2], p10x = L[on], p10y = L[on + 1], p10z = L[on + 2];
  const p01x = T[0], p01y = T[1], p01z = T[2], p11x = T[on], p11y = T[on + 1], p11z = T[on + 2];
  const b = def.base;
  for (let j = 0; j < NV; j++) {
    const v = j / nv, jo = j * 3;
    const rx = R[jo], ry = R[jo + 1], rz = R[jo + 2], kx = K[jo], ky = K[jo + 1], kz = K[jo + 2];
    for (let i = 0; i < NU; i++) {
      const u = i / nu, io = i * 3;
      const o = (j * NU + i) * 3;
      const c00 = (1 - u) * (1 - v), c10 = u * (1 - v), c01 = (1 - u) * v, c11 = u * v;
      b[o] = (1 - v) * L[io] + v * T[io] + (1 - u) * rx + u * kx - (c00 * p00x + c10 * p10x + c01 * p01x + c11 * p11x);
      b[o + 1] = (1 - v) * L[io + 1] + v * T[io + 1] + (1 - u) * ry + u * ky - (c00 * p00y + c10 * p10y + c01 * p01y + c11 * p11y);
      b[o + 2] = (1 - v) * L[io + 2] + v * T[io + 2] + (1 - u) * rz + u * kz - (c00 * p00z + c10 * p10z + c01 * p01z + c11 * p11z);
    }
  }
  surfNormals(b, def.bn, 0, NU, NV, def.sgn);
}

function surfNormals(p, out, start, NU, NV, sgn) {
  for (let j = 0; j < NV; j++) {
    const jm = Math.max(0, j - 1), jp = Math.min(NV - 1, j + 1);
    for (let i = 0; i < NU; i++) {
      const im = Math.max(0, i - 1), ip = Math.min(NU - 1, i + 1);
      const a = (start + j * NU + ip) * 3, b = (start + j * NU + im) * 3, c = (start + jp * NU + i) * 3, d = (start + jm * NU + i) * 3;
      const ux = p[a] - p[b], uy = p[a + 1] - p[b + 1], uz = p[a + 2] - p[b + 2];
      const vx = p[c] - p[d], vy = p[c + 1] - p[d + 1], vz = p[c + 2] - p[d + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1) * sgn;
      const o = (start + j * NU + i) * 3;
      out[o] = nx / l; out[o + 1] = ny / l; out[o + 2] = nz / l;
    }
  }
}

function buildWings(rig, defs, qm, pm) {
  let total = 0;
  for (const d of defs) { setupWing(d); d.offset = total; total += d.n * 2; }
  const pos = new Float32Array(total * 3), nrm = new Float32Array(total * 3), uv = new Float32Array(total * 2), col = new Float32Array(total * 3), wuv = new Float32Array(total * 4);
  const idx = [];
  for (const d of defs) {
    wingBase(rig, d, qm, pm);
    d.restT = d.trailLen;
    const { NU, NV, nu, nv } = d;
    const ua = new Float32Array(d.n), va = new Float32Array(d.n);
    const b = d.base;
    for (let j = 0; j < NV; j++) for (let i = 1; i < NU; i++) { const o = j * NU + i, p = o - 1; ua[o] = ua[p] + Math.hypot(b[o * 3] - b[p * 3], b[o * 3 + 1] - b[p * 3 + 1], b[o * 3 + 2] - b[p * 3 + 2]); }
    for (let i = 0; i < NU; i++) for (let j = 1; j < NV; j++) { const o = j * NU + i, p = o - NU; va[o] = va[p] + Math.hypot(b[o * 3] - b[p * 3], b[o * 3 + 1] - b[p * 3 + 1], b[o * 3 + 2] - b[p * 3 + 2]); }
    for (let s = 0; s < 2; s++) {
      const base = d.offset + s * d.n;
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
        const k = j * NU + i, o = base + k;
        uv[o * 2] = ua[k]; uv[o * 2 + 1] = va[k];
        const u = i / nu, v = j / nv;
        wuv[o * 4] = u; wuv[o * 4 + 1] = v; wuv[o * 4 + 2] = s; wuv[o * 4 + 3] = d.kind === 'leg' ? 1 : 0;
        let c;
        if (d.kind === 'arm') {
          if (s === 0) c = v > 0.88 ? COL.charcoal : u > 0.93 ? COL.charcoal : (u > 0.77 && u < 0.83) ? COL.white : (d.ribMask[i] < 0.5 ? COL.orangeDark : COL.orange);
          else c = (u > 0.77 && u < 0.83) ? COL.white : (v > 0.88 || u > 0.93 ? COL.charcoal : COL.orangeDark);
        } else {
          if (s === 0) c = v > 0.88 ? COL.charcoal : (Math.abs(u - 0.5) < 0.05 + v * 0.06 && v > 0.45 && v < 0.62) ? COL.white : (d.ribMask[i] < 0.5 ? COL.orangeDark : COL.orange);
          else c = v > 0.88 ? COL.charcoal : COL.orangeDark;
        }
        col[o * 3] = c.r; col[o * 3 + 1] = c.g; col[o * 3 + 2] = c.b;
      }
      const flip = (d.sgn < 0) !== (s === 1);
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = base + j * NU + i, bb = a + 1, c = a + NU + 1, dd = a + NU;
        if (flip) idx.push(a, c, bb, a, dd, c); else idx.push(a, bb, c, a, c, dd);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('wuv', new THREE.BufferAttribute(wuv, 4));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0.1), 1.5);
  return geo;
}

function wingTables(d) {
  const { NU, NV, nu, nv } = d;
  const arm = d.kind === 'arm';
  const T = d.tab = { edgeU: new Float32Array(NU), roU: new Float32Array(NU), thU: new Float32Array(NU), spU: new Float32Array(NU), envU: new Float32Array(NU), leV: new Float32Array(NV), hump: new Float32Array(NV), spV: new Float32Array(NV), flV: new Float32Array(NV), crV: new Float32Array(NV), sA: new Float32Array(d.n), cA: new Float32Array(d.n), sB: new Float32Array(d.n), cB: new Float32Array(d.n), wr: new Float32Array(d.n) };
  for (let i = 0; i < NU; i++) {
    const u = i / nu;
    if (arm) {
      T.edgeU[i] = (0.066 - 0.028 * u) * 0.9;
      T.roU[i] = 0.072 * Math.sqrt(clamp01(1 - u / 0.06));
      T.thU[i] = (1 - 0.72 * u) * (1 - Math.pow(u, 6));
      T.spU[i] = Math.pow(Math.sin(Math.PI * u), 0.7);
      T.envU[i] = Math.sin(Math.PI * Math.min(1, u * 1.1));
    } else {
      T.edgeU[i] = 0.9 * Math.sqrt(clamp01(1 - Math.min(u, 1 - u) / 0.11));
      T.roU[i] = 0;
      T.thU[i] = Math.pow(Math.sin(Math.PI * u), 0.6);
      T.spU[i] = Math.pow(Math.sin(Math.PI * u), 0.8);
      T.envU[i] = Math.sin(Math.PI * u);
    }
  }
  for (let j = 0; j < NV; j++) {
    const v = j / nv;
    T.hump[j] = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.62)), 1.1);
    T.spV[j] = Math.pow(v, arm ? 1.25 : 1.3);
    T.flV[j] = Math.pow(v, 1.6);
    T.leV[j] = arm ? Math.sqrt(clamp01(1 - v / 0.15)) : 0.085 - 0.048 * v;
    T.crV[j] = arm ? 0 : 0.055 * Math.sqrt(clamp01(1 - v / 0.1));
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const u = i / nu, v = j / nv, k = j * NU + i;
    const ph = arm ? u * 4.1 : u * 5.3;
    T.sA[k] = Math.sin(v * 17 + ph); T.cA[k] = Math.cos(v * 17 + ph);
    T.sB[k] = Math.sin(v * 9 + ph * 1.7 + 1.3); T.cB[k] = Math.cos(v * 9 + ph * 1.7 + 1.3);
    T.wr[k] = 0.012 * Math.sin(u * 40 + v * 7) * Math.sin(v * 3.1);
  }
}

function updateWings(rig, defs, geo, qm, pm, ws) {
  const pos = geo.attributes.position.array, nrm = geo.attributes.normal.array;
  const dr = ws.drape, time = ws.time;
  const p1 = ws.ph1 !== undefined ? ws.ph1 : time * 23, p2 = ws.ph2 !== undefined ? ws.ph2 : time * 15;
  const sa = Math.sin(p1), ca = Math.cos(p1), sb = Math.sin(p2), cb = Math.cos(p2);
  const collide = !!ws.collide;
  for (let di = 0; di < defs.length; di++) {
    const d = defs[di];
    if (!d.tab) wingTables(d);
    const T = d.tab;
    wingBase(rig, d, qm, pm);
    const { NU, NV, base: b, bn } = d;
    const arm = d.kind === 'arm';
    const tl = d.trailLen;
    const slack = clamp01(1 - tl / d.restT);
    const sag = 0.5 * Math.sqrt(Math.max(0, d.restT * d.restT - tl * tl)) * (0.55 + 0.45 * ws.loose);
    const infl = ws.pressure * (0.25 + 0.75 * (1 - slack)) * d.thick;
    const flut = ws.flutter * (0.35 + 1.6 * slack);
    const top = d.offset, bot = d.offset + d.n;
    const dx = dr.x * sag, dy = dr.y * sag, dz = dr.z * sag;
    for (let j = 0; j < NV; j++) {
      const hump = T.hump[j] * infl, spV = T.spV[j], flV = T.flV[j] * flut, leV = T.leV[j], crV = T.crV[j];
      for (let i = 0; i < NU; i++) {
        const k = j * NU + i, o = k * 3;
        const edge = arm ? Math.max(T.edgeU[i] * leV, T.roU[i]) : Math.max(leV * T.edgeU[i], crV);
        const th = hump * T.thU[i];
        const sp = T.spU[i] * spV;
        const f = flV > 0 ? flV * T.envU[i] * ((T.sA[k] * ca - T.cA[k] * sa) * 0.6 + (T.sB[k] * cb - T.cB[k] * sb) * 0.4) : 0;
        const wr = slack * T.wr[k];
        const nx = bn[o], ny = bn[o + 1], nz = bn[o + 2];
        const bx = b[o] + dx * sp, by = b[o + 1] + dy * sp, bz = b[o + 2] + dz * sp;
        const ht = edge + th * d.ribMask[i] + f + wr, hb = edge + th * 0.32 - f - wr;
        const ot = (top + k) * 3, ob = (bot + k) * 3;
        pos[ot] = bx + nx * ht; pos[ot + 1] = by + ny * ht; pos[ot + 2] = bz + nz * ht;
        pos[ob] = bx - nx * hb; pos[ob + 1] = by - ny * hb; pos[ob + 2] = bz - nz * hb;
        if (arm && collide && i > 2) {
          if (pos[ot] < 0.23 && pos[ot] > -0.23) pushOutAt(pos, ot, d.side, 0.012);
          if (pos[ob] < 0.23 && pos[ob] > -0.23) pushOutAt(pos, ob, d.side, 0.008);
        }
      }
    }
    surfNormals(pos, nrm, top, NU, NV, d.sgn);
    surfNormals(pos, nrm, bot, NU, NV, -d.sgn);
  }
  geo.attributes.position.needsUpdate = true;
  geo.attributes.normal.needsUpdate = true;
}

function compilePoses(rig) {
  const out = {};
  const e = new THREE.Euler();
  for (const key of Object.keys(POSES)) {
    const def = POSES[key];
    out[key] = rig.defs.map((d) => {
      const q = new THREE.Quaternion();
      const a = def[d.base];
      if (!a) return q;
      const m = d.side < 0;
      e.set(a[0] * D2R, (m ? -a[1] : a[1]) * D2R, (m ? -a[2] : a[2]) * D2R, d.order);
      return q.setFromEuler(e);
    });
  }
  return out;
}

function mixPose(out, a, b, t) { for (let i = 0; i < out.length; i++) out[i].slerpQuaternions(a[i], b[i], t); }
function towardPose(out, b, t) { if (t <= 0) return; for (let i = 0; i < out.length; i++) out[i].slerp(b[i], Math.min(1, t)); }
function copyPose(out, a) { for (let i = 0; i < out.length; i++) out[i].copy(a[i]); }

function fk(rig, ql, qm, pm) {
  const defs = rig.defs;
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i];
    if (d.pi < 0) { qm[i].copy(ql[i]); pm[i].copy(d.local); }
    else { qm[i].multiplyQuaternions(qm[d.pi], ql[i]); pm[i].copy(d.local).applyQuaternion(qm[d.pi]).add(pm[d.pi]); }
  }
}

const _ik = { dir: new THREE.Vector3(), pn: new THREE.Vector3(), e: new THREE.Vector3(), x: new THREE.Vector3(), f: new THREE.Vector3(), b: new THREE.Vector3(), nb: new THREE.Vector3(), z: new THREE.Vector3(), nz: new THREE.Vector3(), nx: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion(), qi: new THREE.Quaternion(), qz: new THREE.Quaternion(), zAxis: new THREE.Vector3(0, 0, 1) };

function solveArm(rig, ql, qm, pm, side, target, pole, weight) {
  if (weight <= 0) return;
  const tag = side > 0 ? 'R' : 'L';
  const ia = rig.index['arm' + tag], ifo = rig.index['fore' + tag], ic = rig.index['clav' + tag];
  const S = pm[ia];
  const L1 = 0.29, L2 = 0.27;
  const dir = _ik.dir.subVectors(target, S);
  let d = dir.length();
  if (d < 1e-5) return;
  dir.divideScalar(d);
  d = Math.min(L1 + L2 - 0.002, Math.max(0.06, d));
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const pn = _ik.pn.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (pn.lengthSq() < 1e-8) pn.set(0, 1, 0).addScaledVector(dir, -dir.y);
  pn.normalize();
  const E = _ik.e.copy(S).addScaledVector(dir, a).addScaledVector(pn, h);
  const x = _ik.x.subVectors(E, S).normalize();
  const f = _ik.f.copy(S).addScaledVector(dir, d).sub(E).normalize();
  const b = _ik.b.copy(f).addScaledVector(x, -f.dot(x));
  if (b.lengthSq() < 1e-8) b.copy(pn).negate();
  b.normalize();
  const flex = Math.acos(Math.max(-1, Math.min(1, x.dot(f))));
  const z = _ik.z.crossVectors(x, b);
  _ik.nb.copy(b).negate();
  if (side > 0) _ik.m.makeBasis(x, _ik.nb, _ik.nz.copy(z).negate());
  else _ik.m.makeBasis(_ik.nx.copy(x).negate(), _ik.nb, z);
  _ik.q.setFromRotationMatrix(_ik.m);
  _ik.qi.copy(qm[ic]).invert().multiply(_ik.q);
  ql[ia].slerp(_ik.qi, weight);
  _ik.qz.setFromAxisAngle(_ik.zAxis, -flex * side);
  ql[ifo].slerp(_ik.qz, weight);
}

const _t = {
  qa: new THREE.Quaternion(), qb: new THREE.Quaternion(), qc: new THREE.Quaternion(), qr: new THREE.Quaternion(), qh: new THREE.Quaternion(),
  va: new THREE.Vector3(), vb: new THREE.Vector3(), vd: new THREE.Vector3(), ve: new THREE.Vector3(), zero: new THREE.Vector3(),
  poleL: new THREE.Vector3(), poleR: new THREE.Vector3(), drape: new THREE.Vector3(), grav: new THREE.Vector3(),
  X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 1, 0), Z: new THREE.Vector3(0, 0, 1)
};

export function createFlyerMesh(opts = {}) {
  const rig = makeRig();
  const mats = makeMaterials(opts);
  const root = new THREE.Group();
  root.name = 'flyer';
  const pilot = new THREE.Group();
  pilot.name = 'pilot';
  root.add(pilot);
  const bodyGeo = buildBody(rig);
  const body = new THREE.SkinnedMesh(bodyGeo, mats.body);
  body.name = 'pilotBody';
  const bones = rig.defs.map((d) => { const b = new THREE.Bone(); b.name = d.name; b.position.copy(d.local); return b; });
  rig.defs.forEach((d, i) => { if (d.pi >= 0) bones[d.pi].add(bones[i]); });
  body.add(bones[0]);
  body.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  body.bind(skeleton);
  body.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0.1), 1.4);
  pilot.add(body);
  body.onBeforeRender = (r, sc, cam) => { const e = body.matrixWorld.elements, c = cam.matrixWorld.elements; const dx = e[12] - c[12], dy = e[13] - c[13], dz = e[14] - c[14]; root.userData.st.camDist = Math.sqrt(dx * dx + dy * dy + dz * dz); };
  const poses = compilePoses(rig);
  const ql = rig.defs.map(() => new THREE.Quaternion());
  const qm = rig.defs.map(() => new THREE.Quaternion());
  const pm = rig.defs.map(() => new THREE.Vector3());
  copyPose(ql, poses.open);
  fk(rig, ql, qm, pm);
  const wdefs = wingDefs(rig);
  const wingGeo = buildWings(rig, wdefs, qm, pm);
  const wings = new THREE.Mesh(wingGeo, mats.wing);
  wings.name = 'pilotWings';
  pilot.add(wings);
  if (!mats.ghost) {
    const sb = bones[rig.index.spine];
    if (sb) {
      const dg = new THREE.PlaneGeometry(0.2, 0.05);
      dg.rotateX(-Math.PI / 2);
      const dm = new THREE.MeshStandardMaterial({ map: brandMarkTexture(), color: 0xb9bdb9, roughness: 0.85, metalness: 0, transparent: true, alphaTest: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const decal = new THREE.Mesh(dg, dm);
      decal.name = 'pilotMark';
      decal.visible = false;
      decal.renderOrder = 1;
      decal.position.copy(sb.worldToLocal(new THREE.Vector3(0, 0.244, -0.13)));
      sb.add(decal);
      onBrandMark(() => { decal.visible = true; });
    }
  }
  const can = createCanopyMesh(mats);
  const blob = opts.ghost ? null : makeBlob(root);
  can.group.visible = false;
  root.add(can.group);
  if (mats.ghost) {
    body.renderOrder = 2;
    wings.renderOrder = 2;
    const bd = new THREE.SkinnedMesh(bodyGeo, mats.depth);
    bd.bind(skeleton, body.bindMatrix);
    bd.boundingSphere = body.boundingSphere;
    bd.renderOrder = 1;
    pilot.add(bd);
    const wd = new THREE.Mesh(wingGeo, mats.depth2);
    wd.renderOrder = 1;
    pilot.add(wd);
  }
  const st = {
    mode: null, lastT: null, modeT: 0, wing: 0.75, wingV: 0, wingL: 0.75, wingLV: 0, q0: new THREE.Quaternion(), prevInner: new THREE.Quaternion(), landInner: new THREE.Quaternion(),
    wind: new THREE.Vector3(0, 0.45, 0.9), omega: 0, turnBank: 0, prevHeading: null, brakeL: 0, brakeR: 0, fromCanopy: false,
    canTheta: -0.04, envCheck: 0, quality: 2, frame: 0, camDist: 0, snowK: -1, snowT: 0,
    lastVel: new THREE.Vector3(), landBank: 0, collapsePsi: 0, windOverride: null, grid: null, gridPos: new THREE.Vector3(), gridDl: new THREE.Vector3(), tree: null, crash: null
  };
  const anchors = {
    tipL: new THREE.Vector3(), tipR: new THREE.Vector3(), footL: new THREE.Vector3(), footR: new THREE.Vector3(), head: new THREE.Vector3(), mode: 'ready', valid: false,
    canopy: { on: false, dir: new THREE.Vector3(0, 0, 1), center: new THREE.Vector3(), radius: 0, k: 0 }
  };
  root.userData = {
    rig, mats, pilot, body, bones, skeleton, poses, ql, qm, pm, wingDefs: wdefs, wingGeo, wings, can, st, anchors, ghost: !!opts.ghost,
    suitGroup: pilot, canopy: can.group, blob,
    canopyState: can.state,
    pose: rig.defs.map(() => new THREE.Quaternion()), work: rig.defs.map(() => new THREE.Quaternion())
  };
  applySuit(root.userData, opts.suit || 'ember');
  return root;
}

export function setFlyerQuality(mesh, level) {
  const ud = mesh && mesh.userData;
  if (!ud || !ud.st) return;
  const l = Math.max(0, Math.min(2, level | 0));
  ud.st.quality = l;
  if (ud.mats.U) { ud.mats.U.pParam.value.z = l > 0 ? 1 : 0; ud.mats.U.wMisc.value.y = l > 0 ? 1 : 0; }
  if (ud.mats.normalMats) for (const m of ud.mats.normalMats) {
    if (!m.userData.ns) m.userData.ns = m.normalScale.x;
    m.normalScale.setScalar(l > 0 ? m.userData.ns : 0);
  }
}

const SUN_DEFAULT = new THREE.Vector3(0.52, 0.7, 0.49).normalize();
export function setFlyerContactShadow(mesh, on) {
  const ud = mesh && mesh.userData;
  if (ud && ud.st) { ud.st.blobOff = on === false; if (ud.blob && ud.st.blobOff) ud.blob.visible = false; }
}

export function setFlyerEnv(mesh, env) {
  const ud = mesh && mesh.userData;
  if (ud && ud.st) ud.env = env && env.sunDir ? env : null;
}

let blobTex = null;
function makeBlob(root) {
  if (!blobTex) {
    const W = 64, H = 128, data = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W * 2 - 1, v = (y + 0.5) / H;
      const wv = 1 - 0.45 * v;
      const r = Math.hypot(u / wv, (v - 0.5) * 2);
      const core = Math.exp(-Math.pow(Math.hypot(u * 1.4, (v - 0.12) * 4.2), 2) * 1.6);
      const a = Math.max(0, Math.min(1, Math.pow(Math.max(0, 1 - r * r), 1.6) * (0.55 + 0.45 * (1 - v)) + 0.55 * core));
      const o = (y * W + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255; data[o + 3] = Math.round(a * 255);
    }
    blobTex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    blobTex.generateMipmaps = true;
    blobTex.minFilter = THREE.LinearMipmapLinearFilter;
    blobTex.magFilter = THREE.LinearFilter;
    blobTex.needsUpdate = true;
  }
  const g = new THREE.PlaneGeometry(1, 1);
  g.translate(0, 0.5, 0);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x0c1322, map: blobTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: true }));
  m.name = 'pilotContactShadow';
  m.userData.noShadow = true;
  m.matrixAutoUpdate = false;
  m.frustumCulled = false;
  m.renderOrder = 1;
  m.visible = false;
  m.userData.world = new THREE.Matrix4();
  m.onBeforeRender = () => { m.matrixWorld.copy(m.userData.world); };
  root.add(m);
  return m;
}

const _b = { c: new THREE.Vector3(), d: new THREE.Vector3(), n: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), f: new THREE.Vector3(), m: new THREE.Matrix4() };
function updateBlob(ud, mesh, flyer, mode, dt) {
  const blob = ud.blob, st = ud.st, A = st.anim;
  if (!blob || !ud.terrain || !flyer.pos) { if (blob) blob.visible = false; return; }
  const agl = num(flyer.agl, 99);
  let w = 0, lying = false;
  if (mode === 'ready' || (mode === 'landed' && !st.tree)) w = 1;
  else if (mode === 'crashed') { w = agl < 2.5 ? 1 : 0; lying = true; }
  else if (mode === 'canopy') w = smooth(5, 1.2, agl);
  else if (mode === 'wingsuit') w = flyer.runup ? 1 : smooth(3, 1.1, agl) * 0.7;
  if (!A.blobW) A.blobW = { x: 0, v: 0 };
  const k = spr(A.blobW, w, 10, 1, dt);
  if (k < 0.01) { blob.visible = false; return; }
  const sun = ud.env && ud.env.sunDir ? ud.env.sunDir.value : SUN_DEFAULT;
  const an = ud.anchors;
  _b.f.copy(an.footL).add(an.footR).multiplyScalar(0.5);
  if (lying) _b.f.set(0, 0, 0);
  _b.f.applyQuaternion(mesh.quaternion).add(flyer.pos);
  const T = ud.terrain, x = _b.f.x, z = _b.f.z;
  const gy = T.getHeight(x, z);
  if (!isFinite(gy)) { blob.visible = false; return; }
  const gx = (T.getHeight(x + 0.6, z) - T.getHeight(x - 0.6, z)) / 1.2, gz = (T.getHeight(x, z + 0.6) - T.getHeight(x, z - 0.6)) / 1.2;
  _b.n.set(isFinite(gx) ? -gx : 0, 1, isFinite(gz) ? -gz : 0).normalize();
  const elev = Math.asin(Math.max(0.2, Math.min(0.98, sun.y)));
  const h = lying ? 0.45 : mode === 'canopy' || mode === 'wingsuit' ? 1.2 : 1.75;
  const L = Math.min(3, h / Math.tan(elev)) + (lying ? 1.2 : 0.35);
  const wd = lying ? 0.9 : 0.62;
  _b.d.set(-sun.x, 0, -sun.z);
  if (_b.d.lengthSq() < 1e-6) _b.d.set(0, 0, 1);
  _b.d.addScaledVector(_b.n, -_b.d.dot(_b.n)).normalize();
  _b.x.crossVectors(_b.d, _b.n).normalize();
  _b.c.set(x, gy, z).addScaledVector(_b.n, 0.03).addScaledVector(_b.d, lying ? -0.6 : -0.12);
  const fade = 1 - smooth(1.5, 4.5, Math.max(0, _b.f.y - gy - (mode === 'ready' || mode === 'landed' ? 0.2 : 0)));
  blob.userData.world.makeBasis(_b.x.multiplyScalar(wd), _b.y.copy(_b.d).multiplyScalar(L), _b.n).setPosition(_b.c);
  blob.material.opacity = 0.4 * k * Math.max(0.25, fade);
  blob.visible = true;
}

export function setFlyerSeason(mesh, season) {
  const ud = mesh && mesh.userData;
  if (ud && ud.st) { ud.season = season && typeof season.snowAt === 'function' ? season : null; ud.st.snowK = -1; }
}

function snowSink(ud, flyer, t) {
  const st = ud.st;
  if (!ud.season || !flyer.pos) return 0;
  if (st.snowK < 0 || t - st.snowT > 1) {
    st.snowT = t;
    const n = groundNormal(ud, flyer, _k.n);
    let v = 0;
    try { v = +ud.season.snowAt(flyer.pos.y - 1, n.x, n.y, n.z, 1, 0); } catch (_) { v = 0; }
    st.snowK = isFinite(v) ? clamp01(v) : 0;
  }
  return 0.15 * st.snowK;
}

export function setFlyerTerrain(mesh, terrain) {
  const ud = mesh && mesh.userData;
  if (ud && ud.st) ud.terrain = terrain && typeof terrain.getHeight === 'function' ? terrain : null;
}

export function setCanopyWind(mesh, dir) {
  const ud = mesh && mesh.userData;
  if (!ud || !ud.st) return;
  if (!dir || !(Math.hypot(dir.x, dir.z) > 1e-4)) { ud.st.windOverride = null; return; }
  ud.st.windOverride = new THREE.Vector3(dir.x, 0, dir.z).normalize();
}

export function canopyBounds(mesh, out) {
  const ud = mesh && mesh.userData;
  const c = ud && ud.anchors ? ud.anchors.canopy : null;
  if (!c || !c.on || !(mesh.visible !== false)) return null;
  out = out || new THREE.Sphere();
  out.center.copy(c.center);
  out.radius = c.radius;
  return out;
}

const _o = { fwd: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3(), body: new THREE.Vector3(), bodyUp: new THREE.Vector3(), rUp: new THREE.Vector3(), rRight: new THREE.Vector3(), nb: new THREE.Vector3(), m: new THREE.Matrix4(), e: new THREE.Euler(), Y: new THREE.Vector3(0, 1, 0) };

export function orientFlyerMesh(mesh, flyer) {
  const o = _o, h = num(flyer.heading, 0);
  const mode = flyer.mode || 'ready';
  if (mode === 'crashed') {
    const ud = mesh.userData, st = ud && ud.st;
    const q = st && !st.fromCanopy ? (flyer.crash && flyer.crash.quat ? flyer.crash.quat : st.crash ? st.crash.q : null) : null;
    if (q) return mesh.quaternion.copy(q).normalize();
    mesh.quaternion.setFromAxisAngle(o.Y, h);
    return mesh.quaternion;
  }
  if (mode === 'canopy' || mode === 'landed') { mesh.quaternion.setFromAxisAngle(o.Y, h); return mesh.quaternion; }
  if (mode === 'ready') { mesh.quaternion.setFromEuler(o.e.set((Math.PI / 2) * 0.92, h, 0, 'YXZ')); return mesh.quaternion; }
  const v = flyer.vel ? flyer.vel.length() : 0;
  if (v > 1) o.fwd.copy(flyer.vel).divideScalar(v); else o.fwd.set(-Math.sin(h), 0, -Math.cos(h));
  o.up.set(0, 1, 0).addScaledVector(o.fwd, -o.fwd.y);
  if (o.up.lengthSq() < 1e-6) o.up.set(Math.sin(h), 0, Math.cos(h));
  o.up.normalize();
  o.right.crossVectors(o.fwd, o.up).normalize();
  o.body.copy(o.fwd).applyAxisAngle(o.right, num(flyer.alpha, 0.3) * 0.6 + num(flyer.pitchBody, 0));
  o.bodyUp.crossVectors(o.right, o.body).normalize();
  const yb = num(flyer.yawBody, 0);
  if (yb !== 0) o.body.applyAxisAngle(o.bodyUp, yb);
  o.rUp.copy(o.bodyUp).applyAxisAngle(o.body, num(flyer.bank, 0) + num(flyer.roll, 0));
  o.rRight.crossVectors(o.body, o.rUp).normalize();
  o.m.makeBasis(o.rRight, o.rUp, o.nb.copy(o.body).negate());
  return mesh.quaternion.setFromRotationMatrix(o.m);
}

export function flyerAnchors(mesh) {
  return mesh && mesh.userData ? mesh.userData.anchors : null;
}

function crownTop(tree, wx, wz) {
  const d = Math.hypot(wx - tree.x, wz - tree.z), r = Math.max(0.5, num(tree.radius, 2)), H = Math.max(2, num(tree.height, 12)), y0 = num(tree.y, 0);
  if (tree.kind === 'broadleaf') { if (d >= r) return -Infinity; return y0 + 0.56 * H + 0.37 * H * Math.sqrt(1 - (d / r) * (d / r)); }
  const u = 1 - 0.93 * Math.pow(d / r, 1 / 0.9);
  return u < 0.06 ? -Infinity : y0 + H * u;
}

function sampleGround(ud, flyer, heading) {
  const T = ud.terrain, st = ud.st;
  const snag = flyer.mode === 'landed' && flyer.snag && flyer.snag.tree && (!flyer.result || flyer.result.tree) ? flyer.snag : null;
  st.tree = null;
  if (!flyer.pos || (!T && !snag)) { st.grid = null; return; }
  const G = snag ? { n: 21, d: 0.8, ox: -8, oz: -8 } : { n: 13, d: 2, ox: -12, oz: -12 };
  G.h = new Float32Array(G.n * G.n);
  const c = Math.cos(heading), s = Math.sin(heading), px = flyer.pos.x, py = flyer.pos.y, pz = flyer.pos.z;
  let cx = 0, cz = 0;
  if (snag) {
    const dx = num(snag.x, px) - px, dz = num(snag.z, pz) - pz;
    cx = dx * c - dz * s;
    cz = dx * s + dz * c;
    G.ox = cx - 8;
    G.oz = cz - 8;
  }
  const sy = snag ? num(snag.y, py + 5) : 0, sxw = snag ? num(snag.x, px) : 0, szw = snag ? num(snag.z, pz) : 0;
  const maxDrop = snag ? Math.min(3.6, Math.max(1.2, 0.5 * Math.hypot(sxw - px, sy - py, szw - pz) + 0.6)) : 0;
  for (let j = 0; j < G.n; j++) for (let i = 0; i < G.n; i++) {
    const x = G.ox + i * G.d, z = G.oz + j * G.d;
    const wx = px + x * c + z * s, wz = pz - x * s + z * c;
    let h = T ? T.getHeight(wx, wz) : py - 30;
    if (snag) h = Math.max(isFinite(h) ? h : py - 30, crownTop(snag.tree, wx, wz) - 0.15, sy - Math.min(maxDrop, 0.4 + 0.6 * Math.hypot(wx - sxw, wz - szw)));
    G.h[j * G.n + i] = isFinite(h) ? h - py : -0.4;
  }
  if (snag) st.tree = { x: cx, y: num(snag.y, py) - py, z: cz };
  st.grid = G;
  st.gridPos.copy(flyer.pos);
}

const _k = { n: new THREE.Vector3(), v: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion() };

function groundNormal(ud, flyer, out) {
  const c = flyer.crash || flyer.result || null;
  const pn = c && c.normal;
  if (pn && isFinite(pn.x) && Math.hypot(pn.x, pn.y, pn.z) > 0.5) return out.set(pn.x, pn.y, pn.z).normalize();
  const T = ud.terrain;
  if (T && flyer.pos) {
    const x = flyer.pos.x, z = flyer.pos.z;
    const gx = (T.getHeight(x + 0.8, z) - T.getHeight(x - 0.8, z)) / 1.6, gz = (T.getHeight(x, z + 0.8) - T.getHeight(x, z - 0.8)) / 1.6;
    if (isFinite(gx) && isFinite(gz)) return out.set(-gx, 1, -gz).normalize();
  }
  return out.set(0, 1, 0);
}

function initCrash(ud, mesh, flyer, t) {
  const st = ud.st;
  const cr = st.crash || (st.crash = { q: new THREE.Quaternion(), rest: new THREE.Quaternion(), n: new THREE.Vector3(0, 1, 0), axis: new THREE.Vector3(1, 0, 0), t0: 0, spin: 0, moved: false, still: 0, lie: 0 });
  cr.t0 = t;
  cr.moved = false;
  cr.still = 0;
  cr.lie = 0;
  cr.q.copy(mesh.quaternion).multiply(st.prevInner).normalize();
  groundNormal(ud, flyer, cr.n);
  const v = _k.v.copy(st.lastVel);
  const sp = v.length();
  cr.axis.crossVectors(cr.n, v);
  if (cr.axis.lengthSq() < 1e-6) cr.axis.set(1, 0, 0).applyQuaternion(cr.q);
  cr.axis.normalize();
  const vt = Math.sqrt(Math.max(0, sp * sp - Math.pow(v.dot(cr.n), 2)));
  cr.spin = Math.min(8.5, Math.max(2.2, (0.35 * sp + 0.65 * vt) / 0.95)) * (st.fromCanopy ? 0.45 : 1);
  return cr;
}

function restQuat(cr, out) {
  const up = _k.a.set(0, 1, 0).applyQuaternion(cr.q);
  const Y = _k.b.copy(cr.n).multiplyScalar(up.dot(cr.n) >= 0 ? 1 : -1);
  const f = _k.c.set(0, 0, -1).applyQuaternion(cr.q);
  f.addScaledVector(Y, -f.dot(Y));
  if (f.lengthSq() < 1e-5) f.set(1, 0, 0).applyQuaternion(cr.q).addScaledVector(Y, -_k.c.dot(Y));
  if (f.lengthSq() < 1e-5) f.set(Y.y, -Y.x, 0);
  f.normalize();
  const Z = f.negate();
  const X = _k.a.crossVectors(Y, Z).normalize();
  _k.m.makeBasis(X, Y, Z);
  return out.setFromRotationMatrix(_k.m);
}

const _rp = { t: 0, v: 0, dist: 0, set(t, v, d) { this.t = t; this.v = v; this.dist = d; return this; } };
const _cg2 = { mt: 0, tree: null, dl: null, theta: 0, psi: 0, landBank: 0 };
const _ws = { drape: null, time: 0, ph1: 0, ph2: 0, pressure: 0, flutter: 0, loose: 0, collide: true };
export function animateFlyerMesh(mesh, flyer, time) {
  const ud = mesh.userData;
  if (!ud || !ud.st) return;
  const st = ud.st, rig = ud.rig, P = ud.poses, ql = ud.ql, qm = ud.qm, pm = ud.pm;
  const t = typeof time === 'number' && isFinite(time) ? time : performance.now() / 1000;
  let dt = st.lastT === null ? 1 / 60 : t - st.lastT;
  st.lastT = t;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;
  st.frame++;
  const mode = flyer.mode || 'ready';
  const vel = flyer.vel || _t.zero;
  const speed = vel.length();
  const heading = num(flyer.heading, 0);
  if (mode !== st.mode) {
    const prev = st.mode;
    if (mode === 'canopy') {
      st.openV = speed;
      _t.qa.setFromAxisAngle(_t.Y, -heading);
      if (prev === 'wingsuit') st.q0.copy(_t.qa).multiply(mesh.quaternion).multiply(st.prevInner);
      else st.q0.identity();
      if (speed > 1) st.wind.copy(vel).multiplyScalar(-1 / speed).applyAxisAngle(_t.Y, -heading);
      else st.wind.set(0, 0.45, 0.9);
      st.wind.y = Math.max(0.45, st.wind.y + 0.3);
      st.wind.normalize();
    }
    if (mode === 'landed' || mode === 'crashed') {
      st.fromCanopy = prev === 'canopy';
      st.landBank = prev === 'canopy' ? st.turnBank : 0;
      sampleGround(ud, flyer, heading);
      let psi = 0;
      if (st.windOverride) {
        const w = st.windOverride, c = Math.cos(heading), s = Math.sin(heading);
        psi = Math.atan2(w.x * c - w.z * s, w.x * s + w.z * c);
      }
      st.collapsePsi = psi;
    }
    if (mode === 'crashed') initCrash(ud, mesh, flyer, t);
    st.snowK = -1;
    if (mode === 'ready' || mode === 'wingsuit') st.fromCanopy = false;
    if (mode === 'wingsuit' && st.anim) { st.anim.launchAt = 0; st.anim.ran = false; st.anim.drop = false; }
    if (st.anim) { st.anim.shockAt = undefined; st.anim.prevP = undefined; }
    st.landInner.copy(st.prevInner);
    if (!st.fromPose) st.fromPose = rig.defs.map(() => new THREE.Quaternion());
    for (let i = 0; i < ql.length; i++) st.fromPose[i].copy(ql[i]);
    st.blendDur = prev === null ? 0 : prev === 'ready' && mode === 'wingsuit' ? 0.12 : mode === 'crashed' ? 0.1 : mode === 'canopy' ? 0.3 : 0.18;
    st.mode = mode;
    st.modeT = t;
    resetFeet(st.anim);
    st.prevHeading = heading;
  }
  const mt = t - st.modeT;
  if (mode === 'landed' && !st.tree && flyer.snag && flyer.snag.tree && (!flyer.result || flyer.result.tree)) sampleGround(ud, flyer, heading);
  if (st.grid && flyer.pos) st.gridDl.copy(flyer.pos).sub(st.gridPos).applyAxisAngle(_t.Y, -heading); else st.gridDl.set(0, 0, 0);
  const wingTarget = clamp01(num(flyer.wing, 0.75));
  const closing = wingTarget < st.wing;
  const kk = closing ? 230 : 120, cc = 2 * Math.sqrt(kk) * (closing ? 0.72 : 0.62);
  st.wingV += (kk * (wingTarget - st.wing) - cc * st.wingV) * dt;
  st.wing += st.wingV * dt;
  const kl = 85, cl2 = 2 * Math.sqrt(kl) * 0.7;
  st.wingLV += (kl * (st.wing - st.wingL) - cl2 * st.wingLV) * dt;
  st.wingL += st.wingLV * dt;
  const wingVis = clamp01(st.wing), wingLeg = clamp01(st.wingL);
  if (st.prevHeading === null) st.prevHeading = heading;
  let dh = heading - st.prevHeading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  st.prevHeading = heading;
  if (dt > 0) st.omega += (dh / dt - st.omega) * (1 - Math.exp(-dt * 4));
  const pose = ud.pose, work = ud.work;
  const inner = _t.qh.identity();
  const offset = _t.ve.set(0, 0, 0);
  const cstate = ud.canopyState;
  let canopyOn = false, ikL = 0, ikR = 0;
  const tgL = _t.va, tgR = _t.vb, poleL = _t.poleL, poleR = _t.poleR;
  const tflight = num(flyer.time, mt);
  let canopyP = 1, flutterAmt = 0, pressure = 0, loose = 0, unzip = 0;
  const A = st.anim || (st.anim = newAnim());
  st.feetCont = null;
  st.feetSlide = false;
  if (mode === 'ready') {
    const dbg = ud.debugClip;
    const ra = (Math.PI / 2) * 0.92;
    if (dbg && clipsFor(rig)) {
      clipPose(pose, rig, dbg.key, dbg.x, _cOff);
      offset.y += Math.cos(ra) * _cOff.y; offset.z -= Math.sin(ra) * _cOff.y;
      offset.x += _cOff.x; offset.y += Math.sin(ra) * _cOff.z; offset.z += Math.cos(ra) * _cOff.z;
    } else if (clipPose(pose, rig, 'idle', t / Math.max(0.5, clipDur(rig, 'idle')), _cOff)) {
      idleLayer(pose, rig, t, 0.35, 0);
      offset.y += Math.cos(ra) * _cOff.y; offset.z -= Math.sin(ra) * _cOff.y;
      st.feetCont = FEET_BOTH;
    } else {
      copyPose(pose, P.stand);
      idleLayer(pose, rig, t, 1, 0);
    }
    inner.setFromAxisAngle(_t.X, Math.PI / 2 - (Math.PI / 2) * 0.92);
    loose = 1;
  } else if (mode === 'wingsuit') {
    const alpha = num(flyer.alpha, 0.3);
    mixPose(pose, P.tuck, P.open, wingVis);
    for (let li = 0; li < LEG_BONES.length; li++) { const bi = rig.index[LEG_BONES[li]]; if (bi !== undefined) pose[bi].slerpQuaternions(P.tuck[bi], P.open[bi], wingLeg); }
    towardPose(pose, P.flare, smooth(0.36, 0.54, alpha) * 0.8);
    const bank = num(flyer.bank, 0), gl = num(flyer.gload, 1), turb = clamp01(num(flyer.turbulence, 0));
    if (dt > 0) { const br = (bank - A.pBank) / dt; A.bankRate += (Math.max(-6, Math.min(6, br)) - A.bankRate) * (1 - Math.exp(-dt * 10)); }
    A.pBank = bank;
    const look = spr(A.look, Math.max(-1, Math.min(1, bank * 0.9 + A.bankRate * 0.1)), 6.5, 0.85, dt);
    const rl = spr(A.roll, Math.max(-0.5, Math.min(0.5, A.bankRate * 0.2)), 13, 0.65, dt);
    const gf = spr(A.g, Math.max(-0.12, Math.min(0.26, (gl - 1) * 0.085)), 15, 0.38, dt);
    const dv = spr(A.dive, Math.max(-1, Math.min(1, (0.3 - alpha) / 0.22)), 5, 1, dt);
    const tr = flyer.trick;
    const roll = num(flyer.roll, 0);
    if (dt > 0) { const rr = (roll - (A.pRoll === undefined ? roll : A.pRoll)) / dt; A.rollRate = (A.rollRate || 0) + (Math.max(-12, Math.min(12, rr)) - (A.rollRate || 0)) * (1 - Math.exp(-dt * 14)); }
    A.pRoll = roll;
    let rollW = 0, rollU = A.rollU || 0, backW = 0;
    if (tr && tr.name === 'barrel-roll') { rollW = 1; rollU = clamp01(num(tr.progress, 0)); A.brDir = tr.dir || 1; }
    else if (tr && tr.name === 'back-fly') { const pr = num(tr.progress, 0); backW = tr.phase === 'in' ? smooth(0, 0.25, pr) : tr.phase === 'hold' ? 1 : 1 - smooth(0.75, 1, pr); }
    else if (!tr) {
      const ar = Math.abs(A.rollRate || 0);
      const fr = roll / (Math.PI * 2);
      if (ar > 3 && Math.abs(num(flyer.spin, 0)) < 0.6) { rollW = smooth(3, 5, ar); A.brDir = Math.sign(A.rollRate); rollU = A.brDir > 0 ? fr - Math.floor(fr) : Math.ceil(fr) - fr; }
      else backW = ar < 1.5 ? smooth(0.5, 0.95, -Math.cos(roll)) : 0;
    }
    A.rollU = rollU;
    const rw = spr(A.br, rollW, 14, 1, dt), bw = spr(A.bf, backW, 7, 1, dt);
    const axRate = Math.max(-9, Math.min(9, (A.rollRate || 0) + 0.6 * A.bankRate));
    const twLead = spr(A.twLead || (A.twLead = { x: 0, v: 0 }), axRate * 0.045, 15, 0.55, dt);
    const twLag = spr(A.twLag || (A.twLag = { x: 0, v: 0 }), -axRate * 0.05, 8.5, 0.3, dt);
    const armLag = spr(A.armLag || (A.armLag = { x: 0, v: 0 }), -axRate * 0.035, 10, 0.35, dt);
    const stallAmt = clamp01(smooth(0.04, 0.5, num(flyer.stall, 0)) + Math.min(1, Math.abs(num(flyer.spin, 0)) / 2.8) * 0.7);
    const fw = spr(A.flail, stallAmt, 6, 1, dt);
    if (bw > 0.001) towardPose(pose, P.backfly, bw);
    let exitPitch = 0;
    const hsp = Math.sqrt(vel.x * vel.x + vel.z * vel.z);
    const ru = flyer.runup || (flyer.replay && tflight < 0.75 && Math.abs(vel.y) < 0.25 && hsp < 5 && num(flyer.agl, 9) < 1.4 ? _rp.set(tflight, hsp, (A.rpDist = (tflight < 0.05 ? 0 : A.rpDist || 0) + hsp * dt)) : null);
    if (ru) {
      A.launchAt = tflight;
      A.ran = true;
    }
    const dr = flyer.drop;
    if (dr && typeof dr === 'object') A.drop = true;
    const dropT = dr && typeof dr === 'object' ? num(dr.t, 0) : null;
    const lt = tflight - (A.launchAt || 0);
    if (A.drop && !ru && (dropT === null ? lt < 3.2 : true) && (dropT === null || dropT < 3.2)) {
      const dt0 = dropT !== null ? dropT : lt;
      copyPose(work, P.stand);
      const seat = dt0 < 0 ? 1 : 1 - smooth(0.04, 0.34, dt0);
      addRot(work, rig, 'thighR', 1.45 * seat, 0.06 * seat, 0);
      addRot(work, rig, 'thighL', 1.45 * seat, 0.06 * seat, 0);
      addRot(work, rig, 'shinR', -1.35 * seat + 0.25 * seat * Math.max(0, Math.sin(t * 1.3)), 0, 0);
      addRot(work, rig, 'shinL', -1.35 * seat + 0.25 * seat * Math.max(0, Math.sin(t * 1.3 + 2.1)), 0, 0);
      addRot(work, rig, 'spine', -0.12 * seat, 0, 0);
      addRot(work, rig, 'neck', -0.3 * seat + 0.08 * seat * vnoise(t * 0.4, 94), 0.2 * seat * vnoise(t * 0.25, 95), 0);
      addRot(work, rig, 'armR', 0, 0.12 * seat, 0.25 * seat);
      addRot(work, rig, 'armL', 0, 0.12 * seat, 0.25 * seat);
      addRot(work, rig, 'foreR', 0, 0, -0.35 * seat);
      addRot(work, rig, 'foreL', 0, 0, -0.35 * seat);
      const push = dt0 < 0 ? 0 : smooth(0, 0.08, dt0) * (1 - smooth(0.18, 0.4, dt0));
      addRot(work, rig, 'armR', 0, -0.35 * push, 0.5 * push);
      addRot(work, rig, 'armL', 0, -0.35 * push, 0.5 * push);
      addRot(work, rig, 'foreR', 0, 0, 0.35 * push);
      addRot(work, rig, 'foreL', 0, 0, 0.35 * push);
      const box = dt0 < 0 ? 0 : smooth(0.06, 0.42, dt0);
      towardPose(work, P.spread, 0.85 * box);
      addRot(work, rig, 'armR', 0, 0.35 * box * (1 - smooth(0.9, 1.6, dt0)), -0.25 * box);
      addRot(work, rig, 'armL', 0, 0.35 * box * (1 - smooth(0.9, 1.6, dt0)), -0.25 * box);
      addRot(work, rig, 'foreR', 0, 0, -0.55 * box * (1 - smooth(0.9, 1.6, dt0)));
      addRot(work, rig, 'foreL', 0, 0, -0.55 * box * (1 - smooth(0.9, 1.6, dt0)));
      addRot(work, rig, 'shinR', -0.6 * box * (1 - smooth(1.0, 1.8, dt0)), 0, 0);
      addRot(work, rig, 'shinL', -0.6 * box * (1 - smooth(1.0, 1.8, dt0)), 0, 0);
      addRot(work, rig, 'spine', 0.18 * box, 0, 0);
      addRot(work, rig, 'neck', 0.3 * box, 0, 0);
      const tr2 = dt0 < 0 ? 0 : Math.sin(Math.PI * smooth(0.03, 0.5, dt0));
      addRot(work, rig, 'thighR', 0.45 * tr2, 0, 0);
      addRot(work, rig, 'thighL', 0.45 * tr2, 0, 0);
      addRot(work, rig, 'shinR', -0.7 * tr2, 0, 0);
      addRot(work, rig, 'shinL', -0.7 * tr2, 0, 0);
      const wob = dt0 < 0 ? 0 : smooth(0.3, 0.6, dt0) * (1 - smooth(1.3, 2.4, dt0));
      addRot(work, rig, 'armR', 0, 0.05 * wob * Math.sin(dt0 * 6.3), 0.06 * wob * Math.sin(dt0 * 5.1));
      addRot(work, rig, 'armL', 0, 0.05 * wob * Math.sin(dt0 * 5.9 + 1.7), 0.06 * wob * Math.sin(dt0 * 4.7 + 2.2));
      const e2 = dt0 < 0 ? 0 : Math.max(smooth(1.1, 2.9, dt0), smooth(16, 36, speed) * smooth(0.6, 1.2, dt0));
      towardPose(work, pose, e2); copyPose(pose, work);
      const hs = Math.sqrt(vel.x * vel.x + vel.z * vel.z);
      const phi = speed > 1 ? Math.atan2(vel.y, hs) + alpha * 0.6 : 0;
      const upright = Math.max(0, Math.PI / 2 - phi);
      const s1 = smooth(0.05, 0.55, dt0), flat = Math.max(0, -phi) * 0.9 * (1 - smooth(1.0, 2.8, dt0));
      exitPitch = dt0 < 0 ? upright : upright * (1 - s1) + flat * s1;
      A.launchAt = tflight - dt0;
    } else if (ru) {
      const sp = clamp01(num(ru.v, 0) / 4.5);
      inner.setFromAxisAngle(_t.X, Math.PI / 2 - alpha * 0.6);
      if (clipsFor(rig)) {
        if (num(ru.t, 0) < 0.03 || A.runStart !== st.modeT) { A.locoPh = 0; A.runStart = st.modeT; A.gv = undefined; }
        const rv = num(ru.v, 0);
        const acc = gaitAccel(A, rv, dt);
        const gl = gaitPose(pose, rig, A, rv, acc, dt, _cOff, _gCt);
        leanFix(pose, rig, leanTarget(acc, rv) - gl);
        offset.y = _cOff.y;
        st.feetCont = _gCt;
      } else {
        copyPose(pose, P.stand);
        runLayer(pose, rig, num(ru.dist, 0) / 0.62 + 0.5, smooth(0, 0.12, num(ru.t, 0)), sp);
        offset.y = -0.04 * sp * Math.abs(Math.cos((num(ru.dist, 0) / 0.62 + 0.5) * Math.PI));
      }
      A.runPh = num(ru.dist, 0) / 0.62 + 0.5;
    } else if (lt < 3.2) {
      copyPose(work, P.stand);
      if (A.ran && clipsFor(rig)) { const k = 1 - smooth(0, 0.14, lt); if (k > 0) { const gl = gaitPose(_lcS, rig, A, 5, 0, dt, null, _gCt); leanFix(_lcS, rig, leanTarget(4, 5) - gl); poseLerpTo(work, _lcS, k); } }
      else if (A.ran) runLayer(work, rig, A.runPh || 0, 1 - smooth(0, 0.1, lt), 1);
      else idleLayer(work, rig, t, 1 - smooth(0, 0.05, lt), 0);
      if (!A.ran) towardPose(work, P.crouch, smooth(0, 0.07, lt) * (1 - smooth(0.07, 0.2, lt)));
      const push = smooth(A.ran ? 0 : 0.07, A.ran ? 0.09 : 0.19, lt) * (1 - smooth(0.2, 0.55, lt));
      towardPose(work, P.launch, push);
      if (A.pushSide === undefined || lt < 0.02) A.pushSide = Math.sin((A.runPh || 0) * Math.PI) >= 0 ? 1 : -1;
      const ps = A.pushSide, drive = push * (A.ran ? 1 : 0.6);
      addRot(work, rig, ps > 0 ? 'thighR' : 'thighL', -0.42 * drive, 0, 0);
      addRot(work, rig, ps > 0 ? 'shinR' : 'shinL', 0.05 * drive, 0, 0);
      addRot(work, rig, ps > 0 ? 'footR' : 'footL', -0.5 * drive, 0, 0);
      addRot(work, rig, ps > 0 ? 'thighL' : 'thighR', 0.75 * drive, 0, 0);
      addRot(work, rig, ps > 0 ? 'shinL' : 'shinR', -1.05 * drive, 0, 0);
      const sweep = smooth(0.04, 0.3, lt) * (1 - smooth(0.25, 0.6, lt));
      addRot(work, rig, 'armR', 0, 0.35 * sweep, -0.25 * sweep);
      addRot(work, rig, 'armL', 0, 0.35 * sweep, -0.25 * sweep);
      towardPose(work, P.delta, smooth(0.22, 0.62, lt));
      const arch = smooth(0.12, 0.42, lt) * (1 - smooth(1.1, 2.4, lt));
      addRot(work, rig, 'spine', 0.14 * arch, 0, 0);
      addRot(work, rig, 'chest', 0.12 * arch, 0, 0);
      addRot(work, rig, 'neck', 0.3 * arch, 0, 0);
      addRot(work, rig, 'head', 0.12 * arch, 0, 0);
      const trail = smooth(0.2, 0.5, lt) * (1 - smooth(0.7, 1.6, lt));
      addRot(work, rig, 'thighR', -0.12 * trail, 0, 0);
      addRot(work, rig, 'thighL', -0.12 * trail, 0, 0);
      addRot(work, rig, 'shinR', -0.4 * trail, 0, 0);
      addRot(work, rig, 'shinL', -0.32 * trail, 0, 0);
      const wob = smooth(0.35, 0.7, lt) * (1 - smooth(1.4, 2.6, lt)) * (A.ran ? 1 : 0.6);
      addRot(work, rig, 'armR', 0, 0.06 * wob * Math.sin(lt * 7.1), 0.08 * wob * Math.sin(lt * 5.3 + 0.7));
      addRot(work, rig, 'armL', 0, 0.06 * wob * Math.sin(lt * 6.7 + 1.9), 0.08 * wob * Math.sin(lt * 5.9 + 2.4));
      const e2 = Math.max(smooth(1.0, 2.8, lt), smooth(14, 34, speed) * smooth(0.5, 1.0, lt));
      towardPose(work, pose, e2); copyPose(pose, work);
      const hs = Math.sqrt(vel.x * vel.x + vel.z * vel.z);
      const phi = speed > 1 ? Math.atan2(vel.y, hs) + alpha * 0.6 : 0;
      const lean = (A.ran ? 0.42 : 0.3) * smooth(0, 0.28, lt);
      exitPitch = Math.max(0, Math.PI / 2 - phi - lean) * (1 - smooth(0.1, 1.05, lt));
    }
    if (!ru) inner.setFromAxisAngle(_t.X, exitPitch);
    const fly = ru ? 0 : smooth(0.6, 1.6, lt);
    if (ud.terrain && flyer.pos && !ud.ghost && fly > 0 && st.frame % 4 === 0) {
      const rx = Math.cos(heading), rz = -Math.sin(heading), py = flyer.pos.y, T = ud.terrain;
      let sl = 0, sr = 0;
      for (let k = 0; k < 2; k++) {
        const d = k === 0 ? 9 : 18, w = 1 - d / 30;
        const hr = T.getHeight(flyer.pos.x + rx * d, flyer.pos.z + rz * d), hl = T.getHeight(flyer.pos.x - rx * d, flyer.pos.z - rz * d);
        if (hr === hr) sr = Math.max(sr, smooth(-9, 3, hr - py) * w);
        if (hl === hl) sl = Math.max(sl, smooth(-9, 3, hl - py) * w);
      }
      A.glanceT = sr - sl;
    }
    const glc = spr(A.glance || (A.glance = { x: 0, v: 0 }), A.glanceT || 0, 4.5, 0.9, dt) * fly * (1 - fw);
    const lk = look * fly * (1 - 0.6 * fw) + 0.9 * glc;
    addRot(pose, rig, 'neck', -0.1 * Math.abs(lk) - 0.12 * dv * fly, -0.18 * lk, 0.05 * lk);
    addRot(pose, rig, 'head', -0.12 * dv * fly, -0.3 * lk, 0.1 * lk);
    addRot(pose, rig, 'chest', 0, -0.05 * lk, -0.1 * lk - 0.18 * rl * fly);
    addRot(pose, rig, 'pelvis', 0, 0.06 * lk, 0.06 * rl * fly);
    const ra = rl * fly;
    addRot(pose, rig, 'armR', 0, -0.1 * lk - 0.1 * ra, gf - 0.3 * ra);
    addRot(pose, rig, 'armL', 0, 0.1 * lk + 0.1 * ra, gf + 0.3 * ra);
    addRot(pose, rig, 'foreR', 0, 0, 0.3 * gf);
    addRot(pose, rig, 'foreL', 0, 0, 0.3 * gf);
    addRot(pose, rig, 'thighR', -0.5 * gf + 0.08 * ra, 0.05 * dv * fly, 0);
    addRot(pose, rig, 'thighL', -0.5 * gf - 0.08 * ra, 0.05 * dv * fly, 0);
    addRot(pose, rig, 'armR', 0, -0.12 * dv * fly, -0.05 * dv * fly);
    addRot(pose, rig, 'armL', 0, -0.12 * dv * fly, -0.05 * dv * fly);
    if (rw > 0.001) {
      const u = rollU, dir = A.brDir || 1;
      const entry = smooth(0, 0.18, u) * (1 - smooth(0.55, 0.85, u)) * rw;
      const tuckIn = Math.sin(Math.PI * Math.min(1, u * 1.15)) * rw * (0.25 + 0.75 * smooth(0.15, 0.6, wingVis));
      const catchK = smooth(0.72, 0.92, u) * (1 - smooth(0.96, 1, u)) * rw * smooth(0.2, 0.6, wingVis);
      const inR = dir > 0 ? 1 : 0, inL = 1 - inR;
      addRot(pose, rig, 'armR', 0, -0.3 * tuckIn - 0.22 * entry * inR + 0.12 * catchK, 0.18 * entry * (inR - inL) * 0.8 - 0.1 * catchK * dir);
      addRot(pose, rig, 'armL', 0, -0.3 * tuckIn - 0.22 * entry * inL + 0.12 * catchK, 0.18 * entry * (inL - inR) * 0.8 + 0.1 * catchK * dir);
      addRot(pose, rig, 'foreR', 0, 0, 0.2 * tuckIn);
      addRot(pose, rig, 'foreL', 0, 0, 0.2 * tuckIn);
      addRot(pose, rig, 'thighR', 0, -0.07 * tuckIn, 0);
      addRot(pose, rig, 'thighL', 0, -0.07 * tuckIn, 0);
      addRot(pose, rig, 'shinR', -0.18 * tuckIn, 0, 0);
      addRot(pose, rig, 'shinL', -0.18 * tuckIn, 0, 0);
      addRot(pose, rig, 'neck', -0.1 * tuckIn + 0.12 * catchK, -0.32 * dir * entry, 0.1 * dir * entry);
      addRot(pose, rig, 'head', -0.06 * tuckIn, -0.38 * dir * entry, 0.2 * dir * entry);
    }
    const fp = tr ? 0 : Math.max(-1, Math.min(1, num(flyer.flipPrep, 0)));
    const wu = !tr && Math.abs(fp) > 0.01 ? { name: fp < 0 ? 'front-flip' : 'back-flip', k: Math.abs(fp), t: 0.15 } : flyer.windup && typeof flyer.windup === 'object' && !tr ? flyer.windup : null;
    if (wu) { A.wuName = wu.name; }
    const wuk = spr(A.wuK || (A.wuK = { x: 0, v: 0 }), wu ? (wu.k !== undefined ? num(wu.k, 0) : smooth(0, 0.15, num(wu.t, 0.2))) : 0, wu ? 22 : 13, 1, dt) * fly;
    if (wuk > 0.005) {
      if (A.wuName === 'back-flip') {
        addRot(pose, rig, 'neck', 0.3 * wuk, 0, 0);
        addRot(pose, rig, 'head', 0.15 * wuk, 0, 0);
        addRot(pose, rig, 'chest', 0.12 * wuk, 0, 0);
        addRot(pose, rig, 'armR', 0, 0.2 * wuk, -0.1 * wuk);
        addRot(pose, rig, 'armL', 0, 0.2 * wuk, -0.1 * wuk);
        addRot(pose, rig, 'shinR', -0.4 * wuk, 0, 0);
        addRot(pose, rig, 'shinL', -0.4 * wuk, 0, 0);
      } else {
        addRot(pose, rig, 'neck', -0.4 * wuk, 0, 0);
        addRot(pose, rig, 'head', -0.15 * wuk, 0, 0);
        addRot(pose, rig, 'spine', -0.1 * wuk, 0, 0);
        addRot(pose, rig, 'chest', -0.1 * wuk, 0, 0);
        addRot(pose, rig, 'clavR', 0, 0, 0.12 * wuk);
        addRot(pose, rig, 'clavL', 0, 0, 0.12 * wuk);
        addRot(pose, rig, 'armR', 0, -0.25 * wuk, 0.2 * wuk);
        addRot(pose, rig, 'armL', 0, -0.25 * wuk, 0.2 * wuk);
        addRot(pose, rig, 'thighR', 0.25 * wuk, 0, 0);
        addRot(pose, rig, 'thighL', 0.25 * wuk, 0, 0);
        addRot(pose, rig, 'shinR', -0.35 * wuk, 0, 0);
        addRot(pose, rig, 'shinL', -0.35 * wuk, 0, 0);
      }
    }
    const tnm = tr ? tr.name : null;
    const isFlip = tnm === 'front-flip' || tnm === 'back-flip', isSpin = tnm === 'flat-spin';
    if (isFlip || isSpin) { A.tkName = tnm; A.tkU = clamp01(num(tr.progress, 0)); A.tkDir = tr.dir || 1; }
    const fpw = spr(A.fpw || (A.fpw = { x: 0, v: 0 }), isFlip ? 1 : 0, 16, 1, dt), spw = spr(A.spw || (A.spw = { x: 0, v: 0 }), isSpin ? 1 : 0, 16, 1, dt);
    if (fpw > 0.002 && (A.tkName === 'front-flip' || A.tkName === 'back-flip')) {
      const u = A.tkU || 0;
      if (A.tkName === 'front-flip') {
        const k = smooth(0, 0.18, u) * (1 - smooth(0.62, 0.9, u)) * fpw;
        const open = smooth(0.66, 0.86, u) * (1 - smooth(0.88, 1, u)) * fpw;
        towardPose(pose, P.tuck, 0.85 * k);
        addRot(pose, rig, 'spine', -0.32 * k + 0.1 * open, 0, 0);
        addRot(pose, rig, 'chest', -0.28 * k + 0.08 * open, 0, 0);
        addRot(pose, rig, 'neck', -0.75 * k + 0.2 * open, 0, 0);
        addRot(pose, rig, 'head', -0.3 * k, 0, 0);
        addRot(pose, rig, 'thighR', 1.15 * k, 0.04 * k, 0);
        addRot(pose, rig, 'thighL', 1.15 * k, 0.04 * k, 0);
        addRot(pose, rig, 'shinR', -1.55 * k, 0, 0);
        addRot(pose, rig, 'shinL', -1.55 * k, 0, 0);
        addRot(pose, rig, 'footR', 0.35 * k, 0, 0);
        addRot(pose, rig, 'footL', 0.35 * k, 0, 0);
        addRot(pose, rig, 'armR', 0, -0.25 * k + 0.22 * open, 0.35 * k);
        addRot(pose, rig, 'armL', 0, -0.25 * k + 0.22 * open, 0.35 * k);
        addRot(pose, rig, 'foreR', 0, 0, -0.5 * k);
        addRot(pose, rig, 'foreL', 0, 0, -0.5 * k);
      } else {
        const a = smooth(0, 0.22, u) * (1 - smooth(0.4, 0.62, u)) * fpw;
        const k = smooth(0.32, 0.52, u) * (1 - smooth(0.68, 0.9, u)) * fpw;
        const open = smooth(0.74, 0.9, u) * (1 - smooth(0.92, 1, u)) * fpw;
        addRot(pose, rig, 'neck', 0.55 * a - 0.2 * k, 0, 0);
        addRot(pose, rig, 'head', 0.35 * a, 0, 0);
        addRot(pose, rig, 'spine', 0.3 * a - 0.25 * k + 0.06 * open, 0, 0);
        addRot(pose, rig, 'chest', 0.25 * a - 0.2 * k, 0, 0);
        addRot(pose, rig, 'armR', 0, 0.55 * a - 0.2 * k + 0.15 * open, -0.2 * a + 0.3 * k);
        addRot(pose, rig, 'armL', 0, 0.55 * a - 0.2 * k + 0.15 * open, -0.2 * a + 0.3 * k);
        addRot(pose, rig, 'thighR', -0.22 * a + 1.0 * k, 0.05 * a, 0);
        addRot(pose, rig, 'thighL', -0.22 * a + 1.0 * k, 0.05 * a, 0);
        addRot(pose, rig, 'shinR', -0.95 * a - 1.35 * k, 0, 0);
        addRot(pose, rig, 'shinL', -0.95 * a - 1.35 * k, 0, 0);
        if (k > 0.01) towardPose(pose, P.tuck, 0.5 * k);
      }
    }
    if (spw > 0.002 && A.tkName === 'flat-spin') {
      const u = A.tkU || 0, d = A.tkDir || 1;
      const w = Math.sin(Math.PI * u) * spw;
      const lagH = u < 0.55 ? smooth(0, 0.45, u) : 1 - 2 * smooth(0.55, 0.72, u);
      const spot = lagH * (1 - smooth(0.78, 1, u)) * spw;
      towardPose(pose, P.open, 0.6 * w);
      addRot(pose, rig, 'armR', 0, 0.28 * d * w, 0.12 * w);
      addRot(pose, rig, 'armL', 0, -0.28 * d * w, 0.12 * w);
      addRot(pose, rig, 'thighR', -0.08 * w, 0.18 * w, 0.1 * d * w);
      addRot(pose, rig, 'thighL', -0.08 * w, 0.18 * w, 0.1 * d * w);
      addRot(pose, rig, 'shinR', -0.2 * w, 0, 0);
      addRot(pose, rig, 'shinL', -0.2 * w, 0, 0);
      addRot(pose, rig, 'pelvis', 0, 0.12 * d * w, 0);
      addRot(pose, rig, 'chest', 0, -0.1 * d * w, 0);
      addRot(pose, rig, 'neck', 0.08 * w, -0.45 * d * spot, 0);
      addRot(pose, rig, 'head', 0, -0.4 * d * spot, 0.08 * d * spot);
    }
    const pbr = num(flyer.pitchBody, 0);
    if (dt > 0) { let d2 = pbr - (A.pPb === undefined ? pbr : A.pPb); d2 -= Math.round(d2 / (Math.PI * 2)) * Math.PI * 2; const r2 = d2 / dt; A.pbRate = (A.pbRate || 0) + (Math.max(-12, Math.min(12, r2)) - (A.pbRate || 0)) * (1 - Math.exp(-dt * 12)); }
    A.pPb = pbr;
    const pLag = spr(A.pLag || (A.pLag = { x: 0, v: 0 }), -(A.pbRate || 0) * 0.035, 9, 0.35, dt) * fly;
    if (Math.abs(pLag) > 0.003) {
      addRot(pose, rig, 'thighR', pLag, 0, 0);
      addRot(pose, rig, 'thighL', pLag, 0, 0);
      addRot(pose, rig, 'neck', 0.4 * pLag, 0, 0);
    }
    if (Math.abs(twLead) + Math.abs(twLag) + Math.abs(armLag) > 0.002) {
      addRot(pose, rig, 'chest', 0, 0, TW_SIGN * twLead);
      addRot(pose, rig, 'spine', 0, 0, TW_SIGN * twLead * 0.4);
      addRot(pose, rig, 'pelvis', 0, 0, TW_SIGN * twLag * 0.6);
      addRot(pose, rig, 'thighR', 0, 0, TW_SIGN * twLag * 0.5);
      addRot(pose, rig, 'thighL', 0, 0, TW_SIGN * twLag * 0.5);
      const aw = 0.3 + 0.7 * smooth(0.2, 0.6, wingVis);
      addRot(pose, rig, 'armR', 0, -TW_SIGN * armLag * aw, 0);
      addRot(pose, rig, 'armL', 0, TW_SIGN * armLag * aw, 0);
      addRot(pose, rig, 'head', 0, 0, -TW_SIGN * twLead * 0.8);
    }
    const tk = 1 - smooth(0.15, 0.45, wingVis), sp2 = smooth(0.82, 1, wingVis);
    if (tk > 0.01 || sp2 > 0.01) {
      const f2 = fly;
      addRot(pose, rig, 'neck', (-0.16 * tk + 0.08 * sp2) * f2, 0, 0);
      addRot(pose, rig, 'head', (-0.1 * tk + 0.06 * sp2) * f2, 0, 0);
      addRot(pose, rig, 'clavR', 0, 0, 0.12 * tk * f2);
      addRot(pose, rig, 'clavL', 0, 0, 0.12 * tk * f2);
      addRot(pose, rig, 'chest', (0.05 * sp2 - 0.03 * tk) * f2, 0, 0);
      addRot(pose, rig, 'armR', 0, 0, -0.08 * sp2 * f2);
      addRot(pose, rig, 'armL', 0, 0, -0.08 * sp2 * f2);
      addRot(pose, rig, 'footR', -0.12 * tk * f2, 0, 0);
      addRot(pose, rig, 'footL', -0.12 * tk * f2, 0, 0);
    }
    const brk = spr(A.brake || (A.brake = { x: 0, v: 0 }), smooth(0.85, 1, wingTarget) * smooth(28, 44, speed), 6, 0.85, dt) * fly * (1 - fw);
    if (brk > 0.01) {
      addRot(pose, rig, 'armR', 0, 0.12 * brk, -0.06 * brk);
      addRot(pose, rig, 'armL', 0, 0.12 * brk, -0.06 * brk);
      addRot(pose, rig, 'thighR', 0.04 * brk, 0.07 * brk, 0);
      addRot(pose, rig, 'thighL', 0.04 * brk, 0.07 * brk, 0);
      addRot(pose, rig, 'shinR', -0.12 * brk, 0, 0);
      addRot(pose, rig, 'shinL', -0.12 * brk, 0, 0);
      addRot(pose, rig, 'neck', 0.08 * brk, 0, 0);
      addRot(pose, rig, 'armR', 0, 0.025 * brk * vnoise(t * 10.3, 72), 0.035 * brk * vnoise(t * 12.1, 73));
      addRot(pose, rig, 'armL', 0, 0.025 * brk * vnoise(t * 10.9, 74), 0.035 * brk * vnoise(t * 11.6, 75));
    }
    const cv = spr(A.carve || (A.carve = { x: 0, v: 0 }), Math.max(-1, Math.min(1, num(flyer.carve, 0) / 3)), 7, 0.8, dt) * fly * (1 - fw);
    if (Math.abs(cv) > 0.01) {
      const ca = Math.abs(cv), cs = Math.sign(cv);
      addRot(pose, rig, 'neck', 0.06 * ca, -0.22 * cv, 0.08 * cv);
      addRot(pose, rig, 'head', 0, -0.25 * cv, 0.12 * cv);
      addRot(pose, rig, 'chest', 0.04 * ca, 0, -0.12 * cv);
      addRot(pose, rig, 'armR', 0, 0.1 * ca * (cs > 0 ? 1 : -0.5), 0.12 * ca);
      addRot(pose, rig, 'armL', 0, 0.1 * ca * (cs < 0 ? 1 : -0.5), 0.12 * ca);
      addRot(pose, rig, 'thighR', -0.1 * ca, 0, 0.06 * cv);
      addRot(pose, rig, 'thighL', -0.1 * ca, 0, 0.06 * cv);
      addRot(pose, rig, 'shinR', -0.12 * ca, 0, 0);
      addRot(pose, rig, 'shinL', -0.12 * ca, 0, 0);
    }
    const prox = num(flyer.proximity, 99);
    if (dt > 0) { const dp = A.pProx === undefined ? 0 : (prox - A.pProx) / dt; A.proxRate = (A.proxRate || 0) + (Math.max(-80, Math.min(80, dp)) - (A.proxRate || 0)) * (1 - Math.exp(-dt * 10)); }
    A.pProx = prox;
    const flinch = spr(A.flinch || (A.flinch = { x: 0, v: 0 }), smooth(6, 2, prox) * smooth(-6, -22, A.proxRate || 0), 14, 0.55, dt) * fly * (ud.ghost ? 0 : 1);
    if (flinch > 0.01) {
      addRot(pose, rig, 'clavR', 0, 0, 0.16 * flinch);
      addRot(pose, rig, 'clavL', 0, 0, 0.16 * flinch);
      addRot(pose, rig, 'neck', -0.2 * flinch, 0, 0);
      addRot(pose, rig, 'head', -0.12 * flinch, 0, 0);
      addRot(pose, rig, 'armR', 0, -0.12 * flinch, 0.08 * flinch);
      addRot(pose, rig, 'armL', 0, -0.12 * flinch, 0.08 * flinch);
      addRot(pose, rig, 'shinR', -0.15 * flinch, 0, 0);
      addRot(pose, rig, 'shinL', -0.15 * flinch, 0, 0);
    }
    const lf = fly * (1 - fw) * (1 - 0.8 * rw) * (ud.ghost ? 0 : 1);
    if (lf > 0.01) {
      addRot(pose, rig, 'armR', 0, 0.012 * lf * vnoise(t * 0.53, 81), 0.022 * lf * vnoise(t * 0.71, 82));
      addRot(pose, rig, 'armL', 0, 0.012 * lf * vnoise(t * 0.57, 83), 0.022 * lf * vnoise(t * 0.67, 84));
      addRot(pose, rig, 'thighR', 0.014 * lf * vnoise(t * 0.43, 85), 0, 0);
      addRot(pose, rig, 'thighL', 0.014 * lf * vnoise(t * 0.47, 86), 0, 0);
      addRot(pose, rig, 'neck', 0.03 * lf * vnoise(t * 0.29, 87), 0.05 * lf * vnoise(t * 0.23, 88), 0);
      addRot(pose, rig, 'head', 0.02 * lf * vnoise(t * 0.37, 89), 0.04 * lf * vnoise(t * 0.31, 90), 0.02 * lf * vnoise(t * 0.41, 91));
    }
    const qd = smooth(48, 95, speed) * fly * (1 - 0.7 * fw);
    if (qd > 0.01) {
      const bf = qd * (st.quality === 0 ? 0.6 : 1);
      addRot(pose, rig, 'armR', 0, 0.018 * bf * vnoise(t * 9.3, 61), 0.03 * bf * vnoise(t * 11.7, 62));
      addRot(pose, rig, 'armL', 0, 0.018 * bf * vnoise(t * 9.7, 63), 0.03 * bf * vnoise(t * 11.1, 64));
      addRot(pose, rig, 'foreR', 0, 0.02 * bf * vnoise(t * 13.1, 65), 0);
      addRot(pose, rig, 'foreL', 0, 0.02 * bf * vnoise(t * 12.7, 66), 0);
      addRot(pose, rig, 'shinR', 0.025 * bf * vnoise(t * 8.9, 67), 0, 0);
      addRot(pose, rig, 'shinL', 0.025 * bf * vnoise(t * 9.4, 68), 0, 0);
      addRot(pose, rig, 'head', 0.02 * bf * vnoise(t * 7.3, 69), 0.025 * bf * vnoise(t * 6.1, 70), 0.015 * bf * vnoise(t * 8.3, 71));
    }
    if (turb > 0.01) {
      const ta = turb * fly;
      addRot(pose, rig, 'armR', 0, 0.02 * ta * vnoise(t * 3.1, 1), 0.07 * ta * vnoise(t * 4.3, 2));
      addRot(pose, rig, 'armL', 0, 0.02 * ta * vnoise(t * 3.3, 3), 0.07 * ta * vnoise(t * 4.1, 4));
      addRot(pose, rig, 'thighR', 0.05 * ta * vnoise(t * 3.7, 5), 0, 0);
      addRot(pose, rig, 'thighL', 0.05 * ta * vnoise(t * 3.9, 6), 0, 0);
      addRot(pose, rig, 'head', 0.04 * ta * vnoise(t * 2.3, 7), 0.05 * ta * vnoise(t * 1.9, 8), 0);
    }
    if (fw > 0.01) {
      const f = fw * fly;
      for (let q = 0; q < FLAIL2.length; q++) { const F = FLAIL2[q]; addRot(pose, rig, F[0], F[1] * f * vnoise(t * F[4], F[5]), F[2] * f * vnoise(t * F[4] * 1.13, F[5] + 11), F[3] * f * vnoise(t * F[4] * 0.91, F[5] + 23)); }
    }
    pressure = smooth(6, 30, speed) * smooth(0.2, 1.4, tflight) * (1 - 0.55 * fw);
    flutterAmt = Math.min(1.4, Math.pow(speed / 55, 2)) * 0.02 * (1 + 2.5 * fw + 0.8 * (A.brake ? A.brake.x : 0)) + 0.012 * turb;
    loose = 1 - smooth(4, 25, speed);
  } else if (mode === 'canopy') {
    canopyOn = true;
    canopyP = clamp01(num(flyer.canopy, 1));
    const swing = canopySwing(ud.can, st, flyer, dt, canopyP, _t.qr);
    _t.qb.copy(_t.qr).multiply(_t.qa.setFromAxisAngle(_t.X, Math.PI / 2));
    inner.slerpQuaternions(st.q0, _t.qb, clamp01(swing));
    if (swing > 1) inner.multiply(_t.qa.setFromAxisAngle(_t.X, (swing - 1) * 0.6));
    const agl = num(flyer.agl, 50);
    offset.y = Math.max(0, 0.99 - agl);
    mixPose(pose, P.tuck, P.open, wingVis * 0.85);
    const dls = num(DEPLOY.lineStretch, 0.42), dsh = num(DEPLOY.shock, 0.97);
    towardPose(pose, P.wait, smooth(num(DEPLOY.release, 0.13) * 0.8, dls, canopyP));
    towardPose(pose, P.hang, smooth(dls, Math.min(0.95, dsh + 0.12), canopyP));
    const near = agl < 8 ? smooth(8, 1.5, agl) : 0;
    if (near > 0) towardPose(pose, P.stand, near * 0.6);
    const reachW = canopyP < DEPLOY.release ? smooth(DEPLOY.reach[0], DEPLOY.reach[1], canopyP) * (1 - smooth(DEPLOY.throw[1], DEPLOY.release, canopyP)) : 0;
    if (reachW > 0) {
      const thr = smooth(DEPLOY.throw[0], DEPLOY.throw[1], canopyP);
      tgR.set(BOC.x + 0.05, BOC.y + 0.05, BOC.z - 0.02).lerp(_t.vd.set(0.82, 0.26, -0.1), thr);
      poleR.set(0.6, 0.5, -0.25);
      ikR = reachW;
      addRot(pose, rig, 'armL', 0, 0.35 * reachW, 0.12 * reachW);
      addRot(pose, rig, 'neck', 0, -0.12 * reachW * (1 - thr), 0);
    }
    const ls = num(DEPLOY.lineStretch, 0.42), sh = num(DEPLOY.shock, 0.97);
    const snatch = smooth(ls - 0.02, ls + 0.08, canopyP) * (1 - smooth(ls + 0.2, ls + 0.38, canopyP));
    const lookUp = smooth(ls + 0.02, ls + 0.16, canopyP) * (1 - smooth(0.88, 1, canopyP) * 0.85);
    if (canopyP >= sh && A.prevP !== undefined && A.prevP < sh && A.shockAt === undefined) A.shockAt = t;
    A.prevP = canopyP;
    const jolt = A.shockAt !== undefined ? Math.exp(-(t - A.shockAt) * 3.5) * Math.sin((t - A.shockAt) * 11) * Math.min(1.45, Math.max(0.7, num(st.openV, 40) / 40)) : 0;
    addRot(pose, rig, 'neck', -0.22 * jolt, 0, 0);
    addRot(pose, rig, 'spine', -0.08 * jolt, 0, 0);
    const diff = st.brakeR - st.brakeL;
    const cl = spr(A.look, Math.max(-1, Math.min(1, diff * 1.4 + st.turnBank * 0.6)), 5, 0.9, dt);
    addRot(pose, rig, 'neck', 0.45 * lookUp - 0.25 * near, -0.2 * cl, 0);
    addRot(pose, rig, 'head', 0.35 * lookUp - 0.15 * near, -0.35 * cl, 0.06 * cl);
    const scan = smooth(0.95, 1, canopyP) * (1 - near) * (1 - 0.7 * Math.min(1, Math.abs(cl) * 2)) * (ud.ghost ? 0 : 1);
    if (scan > 0.01) {
      const cy = (t % 9.5) / 9.5, dn = smooth(0.2, 0.3, cy) * (1 - smooth(0.5, 0.62, cy));
      addRot(pose, rig, 'neck', -0.3 * dn * scan, 0.22 * scan * vnoise(t * 0.17, 92) * (1 - dn), 0);
      addRot(pose, rig, 'head', -0.25 * dn * scan, 0.3 * scan * vnoise(t * 0.17, 92) * (1 - dn), 0.03 * scan * vnoise(t * 0.3, 93));
    }
    const legSwing = spr(A.legLag, Math.max(-0.5, Math.min(0.5, -st.turnBank * 0.6)), 3.2, 0.35, dt);
    const kick = 0.22 * snatch * Math.sin((canopyP - ls) * 30) + 0.3 * jolt;
    const fl = 0.5 * (st.brakeL + st.brakeR);
    addRot(pose, rig, 'thighR', kick + 0.25 * fl * (1 - near) + 0.05 * vnoise(t * 0.6, 41), 0, 0.5 * legSwing);
    addRot(pose, rig, 'thighL', kick + 0.25 * fl * (1 - near) + 0.05 * vnoise(t * 0.6, 42), 0, -0.5 * legSwing);
    addRot(pose, rig, 'shinR', -0.15 * fl - 0.2 * near, 0, 0);
    addRot(pose, rig, 'shinL', -0.15 * fl - 0.2 * near, 0, 0);
    const ikw = smooth(DEPLOY.toggles[0], DEPLOY.toggles[1], canopyP);
    if (ikw > 0) {
      tgL.set(-0.215, 0.11, -0.83).lerp(_t.vd.set(-0.3, -0.04, -0.06), st.brakeL);
      tgR.set(0.215, 0.11, -0.83).lerp(_t.vd.set(0.3, -0.04, -0.06), st.brakeR);
      poleL.set(-0.8, 0.35, 0.2);
      poleR.set(0.8, 0.35, 0.2);
      ikL = ikw;
      ikR = ikw;
      const hd = ud.can.handles, rsw = smooth(0.15, 0.6, clamp01(num(flyer.riser, 0)));
      if (hd && rsw > 0) {
        _k.q.copy(inner).invert();
        tgL.lerp(_k.a.copy(hd.frontL).sub(offset).applyQuaternion(_k.q), rsw);
        tgR.lerp(_k.b.copy(hd.frontR).sub(offset).applyQuaternion(_k.q), rsw);
      }
    }
    const swp = spr(A.swoop || (A.swoop = { x: 0, v: 0 }), smooth(0.15, 0.6, clamp01(num(flyer.riser, 0))) * smooth(0.9, 1, canopyP) * (1 - near), 5, 0.75, dt);
    if (swp > 0.01) {
      addRot(pose, rig, 'spine', -0.1 * swp, 0, 0);
      addRot(pose, rig, 'chest', -0.08 * swp, 0, 0);
      addRot(pose, rig, 'neck', 0.18 * swp, 0, 0);
      addRot(pose, rig, 'thighR', -0.14 * swp, 0, 0);
      addRot(pose, rig, 'thighL', -0.14 * swp, 0, 0);
      addRot(pose, rig, 'shinR', 0.08 * swp, 0, 0);
      addRot(pose, rig, 'shinL', 0.08 * swp, 0, 0);
      addRot(pose, rig, 'footR', -0.25 * swp, 0, 0);
      addRot(pose, rig, 'footL', -0.25 * swp, 0, 0);
    }
    const flr = spr(A.flareK || (A.flareK = { x: 0, v: 0 }), clamp01(num(flyer.flare, 0)) * smooth(0.95, 1, canopyP), 7, 0.8, dt);
    if (flr > 0.01) {
      addRot(pose, rig, 'thighR', 0.3 * flr, -0.04 * flr, 0);
      addRot(pose, rig, 'thighL', 0.3 * flr, -0.04 * flr, 0);
      addRot(pose, rig, 'shinR', -0.28 * flr, 0, 0);
      addRot(pose, rig, 'shinL', -0.28 * flr, 0, 0);
      addRot(pose, rig, 'footR', 0.2 * flr, 0, 0);
      addRot(pose, rig, 'footL', 0.2 * flr, 0, 0);
      addRot(pose, rig, 'spine', 0.06 * flr, 0, 0);
      addRot(pose, rig, 'neck', -0.15 * flr, 0, 0);
    }
    unzip = smooth(0.55, 0.95, canopyP);
    pressure = 0.12 * (1 - unzip);
    flutterAmt = 0.002 + 0.01 * unzip * smooth(4, 14, speed);
    loose = 0.6 + 0.4 * unzip;
    canopyFlight(ud.can, canopyP, st.brakeL, st.brakeR);
  } else if (mode === 'landed' && (st.tree || (flyer.replay && num(flyer.agl, 0) > 1.6))) {
    copyPose(pose, P.hang);
    const sway = 0.14 * Math.exp(-mt * 1.5) * Math.sin(mt * 3.4);
    _t.qb.setFromAxisAngle(_t.X, Math.PI / 2 - 0.04 + sway + 0.025 * vnoise(t * 0.35, 51));
    _t.qb.multiply(_t.qa.setFromAxisAngle(_t.Z, 0.03 * vnoise(t * 0.29, 52)));
    inner.slerpQuaternions(st.landInner, _t.qb, smooth(0, 0.5, mt));
    tgL.set(-0.17, 0.12, -0.8);
    tgR.set(0.17, 0.12, -0.8);
    poleL.set(-0.8, 0.35, 0.2);
    poleR.set(0.8, 0.35, 0.2);
    ikL = ikR = smooth(0.1, 0.6, mt);
    const cyc = (t % 8) / 8, down = smooth(0.1, 0.2, cyc) * (1 - smooth(0.45, 0.55, cyc));
    addRot(pose, rig, 'neck', -0.35 * down + 0.1, 0.3 * vnoise(t * 0.25, 53) * (1 - down), 0);
    addRot(pose, rig, 'head', -0.3 * down, 0.35 * vnoise(t * 0.25, 53) * (1 - down), 0);
    const dangle = Math.exp(-mt * 0.9) * Math.sin(mt * 4.1) * 0.25;
    addRot(pose, rig, 'thighR', 0.08 + dangle + 0.04 * vnoise(t * 0.5, 54), 0, 0);
    addRot(pose, rig, 'thighL', 0.02 + dangle * 0.8 + 0.04 * vnoise(t * 0.5, 55), 0, 0);
    addRot(pose, rig, 'shinR', -0.2, 0, 0);
    canopyOn = st.fromCanopy;
    unzip = 1;
    loose = 1;
  } else if (mode === 'landed') {
    landedPose(ud, flyer, pose, work, mt, t, dt, offset);
    _t.qb.setFromAxisAngle(_t.X, Math.PI / 2);
    inner.slerpQuaternions(st.landInner, _t.qb, smooth(0, 0.3, mt));
    if (A.plf) inner.premultiply(A.plf);
    const lr = st.landRelease || 0;
    if (st.landHand > 0.001) {
      tgR.set(0.26, -0.34, 0.37 + offset.y);
      poleR.set(0.8, 0.4, -0.2);
      ikR = st.landHand;
    }
    if (mt < 1.0 && st.fromCanopy) {
      const rel = 1 - smooth(0.25 + lr, 0.9 + lr, mt);
      tgL.set(-0.3, -0.04, -0.06);
      if (!(st.landHand > 0.001)) tgR.set(0.3, -0.04, -0.06);
      poleL.set(-0.8, 0.35, 0.2);
      poleR.set(0.8, 0.35, 0.2);
      ikL = rel;
      ikR = Math.max(rel, ikR);
    }
    canopyOn = st.fromCanopy;
    unzip = st.fromCanopy ? 1 : 0;
    loose = 1;
  } else {
    const cr = st.crash || initCrash(ud, mesh, flyer, t);
    const ct = Math.max(0, t - cr.t0);
    const pc = flyer.crash && flyer.crash.quat ? flyer.crash : null;
    copyPose(pose, P.crash);
    canopyOn = st.fromCanopy;
    unzip = st.fromCanopy ? 1 : 0;
    loose = 1;
    let fl = 0;
    if (pc) {
      cr.q.copy(pc.quat).normalize();
      if (pc.normal) cr.n.copy(pc.normal);
      fl = Math.min(1, num(pc.spin, 0) / 9 + speed / 12);
      cr.lie += ((pc.rest ? 1 : 0) - cr.lie) * (1 - Math.exp(-dt * 3));
    } else {
      if (speed > 0.4 && ud.terrain) groundNormal(ud, flyer, cr.n);
      if (speed > 0.4) {
        _k.a.crossVectors(cr.n, vel);
        const l = _k.a.length();
        if (l > 1e-4 && dt > 0) { _k.q.setFromAxisAngle(_k.a.divideScalar(l), Math.min(speed / 0.42, 16) * dt); cr.q.premultiply(_k.q); }
        cr.moved = true;
        cr.still = 0;
        fl = Math.min(1, speed / 7);
      } else {
        if (!cr.moved && ct < 0.9 && dt > 0) { _k.q.setFromAxisAngle(cr.axis, cr.spin * Math.exp(-ct * 4.2) * dt); cr.q.premultiply(_k.q); }
        cr.still += dt;
        fl = cr.moved ? 0 : Math.exp(-ct * 3.2) * 0.9;
      }
      const settleK = cr.still > (cr.moved ? 0.1 : 0.35) ? 1 - Math.exp(-dt * 3.4) : 0;
      if (settleK > 0) { restQuat(cr, cr.rest); cr.q.slerp(cr.rest, settleK); }
      cr.lie += ((cr.still > 0.2 ? 1 : 0) - cr.lie) * (1 - Math.exp(-dt * 3));
      cr.q.normalize();
    }
    const spinW = clamp01((pc ? num(pc.spin, 0) : cr.spin * Math.exp(-ct * 3)) / 6);
    towardPose(pose, P.spread, Math.min(0.85, 0.25 + spinW) * (1 - cr.lie));
    if (flyer.events) for (const e of flyer.events) if ((e.type === 'bounce' || e.type === 'crash') && e.t !== A.lastHit) { A.lastHit = e.t; A.headLag.v += Math.min(14, num(e.speed, 4)) * 0.9; }
    const whip = spr(A.headLag, 0, 8.5, 0.28, dt);
    const fa = Math.min(1.2, fl * 1.25);
    if (fa > 0.02) for (let q = 0; q < FLAIL2.length; q++) { const F = FLAIL2[q]; addRot(pose, rig, F[0], F[1] * fa * vnoise(t * F[4] * 1.6, F[5] + 40), F[2] * fa * vnoise(t * F[4] * 1.7, F[5] + 51), F[3] * fa * vnoise(t * F[4] * 1.5, F[5] + 63)); }
    if (Math.abs(whip) > 0.002) {
      addRot(pose, rig, 'neck', 0.35 * whip, 0, 0.15 * whip);
      addRot(pose, rig, 'armR', 0, 0.2 * whip, 0.5 * whip);
      addRot(pose, rig, 'armL', 0, -0.15 * whip, 0.45 * whip);
      addRot(pose, rig, 'thighR', -0.35 * whip, 0, 0);
      addRot(pose, rig, 'thighL', -0.25 * whip, 0, 0);
    }
    if (cr.lie > 0.001) {
      _k.c.set(0, 1, 0).applyQuaternion(cr.q);
      const sup = _k.c.dot(cr.n) < 0;
      if (cr.supine === undefined || cr.lie < 0.05) cr.supine = sup;
      towardPose(pose, cr.supine ? P.supine : P.prone, cr.lie);
      const rt = pc && pc.restAt !== null && pc.restAt !== undefined ? Math.max(0, num(pc.age, 0) - pc.restAt) : cr.still;
      const stir = smooth(1.4, 1.9, rt) * (1 - smooth(2.6, 3.4, rt));
      addRot(pose, rig, 'neck', (cr.supine ? -0.25 : 0.3) * stir, 0.15 * stir, 0);
      addRot(pose, rig, 'armR', 0, 0.25 * stir, (cr.supine ? -0.2 : 0.2) * stir);
      addRot(pose, rig, 'thighL', 0.2 * stir, 0, 0);
      addRot(pose, rig, 'shinL', -0.35 * stir, 0, 0);
      const br = Math.sin(t * 1.9) * 0.02 * smooth(0.5, 1.5, rt);
      addRot(pose, rig, 'chest', br, 0, 0);
    }
    if (st.fromCanopy) inner.setFromAxisAngle(_t.Y, -heading).multiply(cr.q);
    if (!flyer.crash && !flyer.replay) {
      const nl = _k.b.copy(cr.n);
      if (st.fromCanopy) nl.applyAxisAngle(_t.Y, -heading);
      else nl.applyQuaternion(_k.q.copy(cr.q).invert());
      offset.copy(nl).multiplyScalar((0.15 - 0.4 * Math.max(0.2, cr.n.y)) * cr.lie);
    }
  }
  cstate.groundOn = false;
  if ((mode === 'landed' || mode === 'crashed') && canopyOn) {
    const g = _cg2; g.mt = mt; g.tree = mode === 'landed' ? st.tree : null; g.dl = st.gridDl; g.theta = st.canTheta; g.psi = st.collapsePsi; g.landBank = st.landBank;
    canopyGround(ud.can, g, _t.qr);
    canopyP = 1;
  }
  if (st.blendDur > 0 && mt < st.blendDur) { const k = smooth(0, st.blendDur, mt); for (let i = 0; i < ql.length; i++) ql[i].slerpQuaternions(st.fromPose[i], pose[i], k); }
  else for (let i = 0; i < ql.length; i++) ql[i].copy(pose[i]);
  fk(rig, ql, qm, pm);
  if (ikL > 0 || ikR > 0) {
    if (ikR > 0) solveArm(rig, ql, qm, pm, 1, tgR, poleR, ikR);
    if (ikL > 0) solveArm(rig, ql, qm, pm, -1, tgL, poleL, ikL);
    fk(rig, ql, qm, pm);
  }
  if (st.feetCont && !flyer.replay) plantFeet(ud, mesh, flyer, offset, inner, st.feetCont, dt, st.feetSlide);
  A.unzip = spr(A.wingK, unzip, 4, 1, dt);
  if (A.unzip > 0.002) {
    const q2 = ud.ql2 || (ud.ql2 = rig.defs.map(() => new THREE.Quaternion()));
    const m2 = ud.qm2 || (ud.qm2 = rig.defs.map(() => new THREE.Quaternion()));
    const p2 = ud.pm2 || (ud.pm2 = rig.defs.map(() => new THREE.Vector3()));
    for (let i = 0; i < ql.length; i++) q2[i].copy(rig.defs[i].base === 'clav' || rig.defs[i].base === 'arm' || rig.defs[i].base === 'fore' || rig.defs[i].base === 'hand' ? P.tuck[i] : ql[i]);
    fk(rig, q2, m2, p2);
  }
  for (const d of ud.wingDefs) { d.uz = d.kind === 'arm' ? clamp01(A.unzip) : 0; d.qm2 = ud.qm2; d.pm2 = ud.pm2; }
  for (let i = 0; i < ql.length; i++) ud.bones[i].quaternion.copy(ql[i]);
  if (mode === 'ready') { const sk = snowSink(ud, flyer, t); const a = (Math.PI / 2) * 0.92; offset.y -= Math.cos(a) * sk; offset.z += Math.sin(a) * sk; }
  else if (mode === 'landed' && !st.tree) offset.y -= snowSink(ud, flyer, t);
  ud.pilot.quaternion.copy(inner);
  ud.pilot.position.copy(offset);
  st.prevInner.copy(inner);
  const qw = _t.qc.copy(mesh.quaternion).multiply(inner).invert();
  const drape = _t.drape;
  const g = _t.grav.set(0, -1, 0).applyQuaternion(qw);
  if (speed > 0.5) {
    drape.copy(vel).multiplyScalar(-1 / speed).applyQuaternion(qw);
    const wk = smooth(2, 22, speed);
    drape.multiplyScalar(wk).addScaledVector(g, 1 - wk).normalize();
  } else drape.copy(g);
  if (ud.mats.U) ud.mats.U.wMisc.value.x = 0.3 + 0.7 * clamp01(pressure * 1.6);
  st.ph1 = ((st.ph1 || 0) + (28 + Math.min(70, speed) * 1.0) * dt) % 6283.185;
  st.ph2 = ((st.ph2 || 0) + (20 + Math.min(70, speed) * 0.7) * dt) % 6283.185;
  const far = st.camDist > 60 ? 4 : st.camDist > 24 || st.quality === 0 ? 2 : 1;
  const every = ud.ghost ? Math.max(2, far) : far;
  if (every === 1 || st.frame % every === 0) {
    const ws = _ws; ws.drape = drape; ws.time = t; ws.ph1 = st.ph1; ws.ph2 = st.ph2; ws.pressure = pressure; ws.flutter = st.quality > 0 && !ud.ghost && far < 4 ? flutterAmt : 0; ws.loose = loose; ws.collide = mode !== 'crashed';
    updateWings(rig, ud.wingDefs, ud.wingGeo, qm, pm, ws);
  }
  ud.pilot.updateMatrix();
  const pmat = ud.pilot.matrix;
  const an = ud.anchors, wd = ud.wingDefs;
  an.tipR.copy(wd[0].tip[1].m).applyMatrix4(pmat);
  an.tipL.copy(wd[1].tip[1].m).applyMatrix4(pmat);
  const fr = rig.index.footR, fl = rig.index.footL;
  an.footR.set(0.095, 0.03, 0.99).sub(rig.defs[fr].head).applyQuaternion(qm[fr]).add(pm[fr]).applyMatrix4(pmat);
  an.footL.set(-0.095, 0.03, 0.99).sub(rig.defs[fl].head).applyQuaternion(qm[fl]).add(pm[fl]).applyMatrix4(pmat);
  an.head.copy(pm[rig.index.head]).applyMatrix4(pmat);
  an.mode = mode;
  if (ud.blob && !st.blobOff) updateBlob(ud, mesh, flyer, mode, dt);
  an.valid = true;
  ud.can.group.visible = canopyOn;
  if (canopyOn) updateCanopyMesh(ud.can, canopyInput(ud, t, canopyP, pmat));
  an.canopy.on = canopyOn;
  canopyAnchor(ud.can, an.canopy, heading, flyer.pos);
  if (mode === 'wingsuit' || mode === 'canopy') st.lastVel.copy(vel);
  if (!ud.ghost && ud.mats.envMats.length && ++st.envCheck % 60 === 1) {
    let s = mesh;
    while (s.parent) s = s.parent;
    const want = s.isScene && s.environment ? null : ud.mats.env;
    for (const m of ud.mats.envMats) if (m.envMap !== want) { m.envMap = want; m.needsUpdate = true; }
  }
}

const _cOff = new THREE.Vector4();
const _ci = { t: 0, p: 0, frame: 0, quality: 2, ghost: false, harness: new THREE.Vector3(), boc: new THREE.Vector3(), hands: [new THREE.Vector3(), new THREE.Vector3()], riserBot: Array.from({ length: 4 }, () => new THREE.Vector3()), qr: null, wind: null, grid: null, gridDl: null, tree: null };

function canopyInput(ud, t, p, pmat) {
  const st = ud.st, rig = ud.rig, qm = ud.qm, pm = ud.pm, ci = _ci;
  ci.t = t; ci.p = p; ci.frame = st.frame; ci.quality = st.quality; ci.ghost = !!ud.ghost;
  ci.harness.copy(HARNESS).applyMatrix4(pmat);
  ci.boc.copy(BOC).applyMatrix4(pmat);
  for (let s = 0; s < 2; s++) {
    const side = s === 0 ? -1 : 1;
    const ih = rig.index[side > 0 ? 'handR' : 'handL'];
    ci.hands[s].set(0.82 * side, 0, -0.445).sub(rig.defs[ih].head).applyQuaternion(qm[ih]).add(pm[ih]).applyMatrix4(pmat);
  }
  for (let i = 0; i < 4; i++) ci.riserBot[i].set(RISER_BOT[i][0], RISER_BOT[i][1], RISER_BOT[i][2]).applyMatrix4(pmat);
  ci.qr = _t.qr; ci.wind = st.wind; ci.grid = st.grid; ci.gridDl = st.gridDl; ci.tree = st.tree;
  return ci;
}
