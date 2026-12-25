import * as THREE from 'three';
import { readPrims, buildFaces, inside } from './layout.js';
import { buildWorld } from './world.js';
import { buildDressing, markAtlas } from './dressing.js';
import { buildAround, stackSpots, stackContainer, towerMaterial } from './around.js';
import { surface, depthMaterial, glowMaterial, KIND } from './surface.js';
import { createAssets, sizeOf, pathOf, STORE } from './assets.js';
import { FILES, SKIES, BAKES } from './files.js';
import { createPost } from './post.js';
import { createSky, createHills } from './sky.js';
import { createActors } from './actors.js';
import { createGun, readHands } from './gun.js';
import { createMeter, detectGpu, TIER_CONFIG } from './tiers.js';
import { LOOKS } from './looks.js';
import { Builder, addBox } from './mesh.js';
import { createMotion } from '../fx.js';

const COMMON_SETS = ['dirty_concrete', 'concrete_layers_02', 'concrete_wall_007', 'green_metal_rust', 'metal_plate', 'corrugated_iron_02'];

export function filesFor(id, tier) {
  const look = LOOKS[id], out = [];
  if (!look) return out;
  const sets = new Set(COMMON_SETS.concat(look.floor.main, look.floor.second || []));
  for (const n of sets) out.push(n + '_a', n + '_n');
  out.push('rusty_metal_02_a', 'env_' + look.sky, 'sky_' + look.sky + '_0', 'sky_' + look.sky + '_1', 'light_' + id, 'probes_' + id);
  out.push(tier === 0 ? 'gun_low' : 'gun', tier === 0 ? 'hands_low' : 'hands');
  return out;
}

const CODE = ['renderer', 'layout', 'world', 'mesh', 'dressing', 'around', 'surface', 'glsl', 'assets', 'files', 'post', 'sky', 'actors', 'gun', 'tiers', 'looks'].map((n) => '/assets/phosphor/look/' + n + '.js')
  .concat('/assets/vendor/three-0.186.0/build/three.module.min.js', '/assets/vendor/three-0.186.0/build/three.core.min.js');
const kept = new Set();

export async function keepOffline(id, tier) {
  const key = id + tier;
  if (kept.has(key) || typeof caches === 'undefined') return;
  kept.add(key);
  try {
    const cache = await caches.open(STORE), known = new Set(CODE.concat(Object.keys(FILES).map(pathOf)));
    for (const r of await cache.keys()) if (!known.has(new URL(r.url).pathname)) await cache.delete(r);
    if (!kept.has('code')) {
      kept.add('code');
      await Promise.all(CODE.map(async (u) => { const r = await fetch(u); if (r.ok) await cache.put(u, r); }));
    }
    for (const n of filesFor(id, tier)) { const u = pathOf(n); if (!(await cache.match(u))) await cache.add(u); }
  } catch (_) {
    kept.delete(key); kept.delete('code');
  }
}

export { detectGpu };

export const knows = (id) => !!(LOOKS[id] && BAKES[id]);

const IDLE = { camera: { pos: [0, 1.6, 6], yaw: 0, pitch: -0.05, fovY: 1.2 }, viewmodel: {}, muzzle: 0.5, targetsDown: {}, sparks: [], tracers: [] };

export function createReal(canvas, tier) {
  const cfg = TIER_CONFIG[tier];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !cfg.post, powerPreference: 'high-performance', alpha: false, stencil: false, depth: true });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = false;
  renderer.info.autoReset = false;
  const scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = true;
  const camera = new THREE.PerspectiveCamera(70, 1.6, 0.12, 9000);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  const assets = createAssets(renderer, cfg);
  const white = assets.solid(255, 255, 255, 255), flat = assets.solid(128, 128, 128, 255), black = assets.solid(0, 0, 0, 255);
  const tone = { uRaw: { value: 0 }, uGrade: { value: new THREE.Vector4(1, 1.2, 1.2, 0.01) }, uShadowTint: { value: new THREE.Vector3(1, 1, 1) }, uHighTint: { value: new THREE.Vector3(1, 1, 1) } };
  const V4 = () => ({ value: new THREE.Vector4() });
  const uniforms = Object.assign({
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunE: { value: new THREE.Vector3() }, uSH: { value: Array.from({ length: 9 }, () => new THREE.Vector3()) },
    tEnv: { value: null }, tNoise: { value: assets.noise() }, uFog: V4(), tShadow: { value: null }, tBlock: { value: black }, uShadowMat: { value: new THREE.Matrix4() },
    uShadowInfo: V4(), uShadowB: V4(), uTargets: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) }, uTargetN: { value: 0 },
    tProbe: { value: null }, uProbeA: V4(), uProbeB: V4(), uProbeY: V4(), uProbeScale: { value: 6 }, uGunSun: { value: 1 }, uAmbSat: { value: 0.72 }, uFlash: V4(), uView: { value: new THREE.Vector2(1, 1) },
    tLight: { value: white }, uLightScale: { value: 1 }, uWet: { value: 0 }, tMirror: { value: black }, uMirror: V4(), uSoft: { value: new THREE.Vector2() }
  }, tone);
  const shared = { tier, uniforms, tone, white, flat };
  const post = cfg.post ? createPost(renderer, shared, cfg) : null;
  const meter = createMeter(renderer);
  const motion = createMotion(), calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const depthMat = depthMaterial();
  let W = null, look = null, group = null, actors = null, gun = null, shadowRT = null, blockRT = null, mirrorRT = null, floor = null, hideInMirror = [], casters = [], spare = [];
  let mirrorOn = true, shadowDirty = true, ready = false, lost = false, scale = 1, cw = 0, ch = 0, time = 0, sunSeen = 1, seq = 0, dead = false, warm = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });

  function drop() {
    if (group) { scene.remove(group); group.traverse((o) => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m && m.dispose) m.dispose(); }); group = null; }
    for (const o of spare) o.dispose();
    casters = []; hideInMirror = []; spare = []; floor = null;
  }

  async function load(id, def, onProgress) {
    const mine = ++seq;
    ready = false;
    const names = filesFor(id, tier), bake = BAKES[id];
    drop();
    look = LOOKS[id];
    const wet = look.wet > 0, info = SKIES[look.sky], F = look.floor, second = F.second || 'dirty_concrete';
    assets.keepOnly(new Set(names));
    const total = names.reduce((a, n) => a + (assets.has(n) ? 0 : sizeOf(n)), 0);
    let done = 0;
    assets.hear((n) => { done += n; if (onProgress && mine === seq) onProgress(Math.min(1, done / Math.max(1, total))); });
    const flat2 = { clamp: true, flat: true };
    const tex = assets.tex, set = async (n) => { const [a, b] = await Promise.all([tex(n + '_a'), tex(n + '_n')]); return { a, n: b }; };
    const either = (n) => { const two = tier === 0 ? [n + '_low', n] : [n, n + '_low']; return assets.bytes(two[0]).catch((err) => { if (mine !== seq || dead) throw err; return assets.bytes(two[1]); }); };
    const parts = await Promise.all([
      assets.env('env_' + look.sky, info), tex('sky_' + look.sky + '_0', flat2), tex('sky_' + look.sky + '_1', flat2),
      tex('light_' + id, { clamp: true, flat: true, raw: true }), assets.probes('probes_' + id, bake.grid), set(F.main), set(second), set('concrete_layers_02'), set('concrete_wall_007'),
      set('green_metal_rust'), tex('rusty_metal_02_a'), set('metal_plate'), set('corrugated_iron_02'), either('gun'), either('hands')
    ]).catch((err) => { if (mine !== seq || dead) return null; throw err; });
    if (!parts || mine !== seq || dead) return false;
    const [env, s0, s1, light, probe, fl, dirty, wallT, oldT, paintT, rustA, treadT, sheetT, gunB, handsB] = parts;
    const U = uniforms;
    U.uSunDir.value.fromArray(info.sunDir); U.uSunE.value.fromArray(info.sunE);
    for (let i = 0; i < 9; i++) U.uSH.value[i].fromArray(info.sh, i * 3);
    U.tEnv.value = env; U.uFog.value.fromArray(look.fog); U.tLight.value = light; U.uLightScale.value = bake.scale; U.uWet.value = look.wet; U.uAmbSat.value = look.ambient;
    const g = bake.grid;
    U.tProbe.value = probe; U.uProbeA.value.set(g.x0, g.z0, g.dx, g.dz); U.uProbeB.value.set(g.nx, g.ys.length, g.nz, 0); U.uProbeY.value.fromArray(g.ys); U.uProbeScale.value = bake.probeScale;
    tone.uGrade.value.set(look.exposure, look.saturation, look.contrast, look.toe); tone.uShadowTint.value.fromArray(look.shadowTint); tone.uHighTint.value.fromArray(look.highTint);

    W = readPrims(def, look);
    const atlas = buildFaces(W);
    if (atlas.faces.length !== bake.faces || atlas.height !== bake.height) throw new Error('The baked light does not match this course');
    const world = buildWorld(W, atlas, look), marks = markAtlas();
    const dress = buildDressing(W, atlas, def, world, look, marks);
    marks.done();
    const out = buildAround(W, look);
    group = new THREE.Group();
    scene.add(group);
    const LM = { LIGHTMAP: '' }, WET = wet ? { WET: '' } : {};
    const add = (b, m, cast) => { if (b.empty) return null; const mesh = new THREE.Mesh(b.geometry(), m); mesh.matrixAutoUpdate = false; group.add(mesh); if (cast) casters.push(mesh); return mesh; };
    const B = world.builders;
    const wl = look.wall, bl = look.block, two = tier > 0;
    floor = add(B.floor, surface(shared, KIND.floor, { a: fl.a, n: fl.n, texA: F.texA, a2: dirty.a, n2: dirty.n, texB: F.texB, mat: F.mat, bump: F.bump, defines: Object.assign({}, LM, WET) }), false);
    add(B.wall, surface(shared, KIND.wall, { a: wallT.a, n: wallT.n, texA: [1 / 2.2, 1.42, 0, 0], a2: two ? oldT.a : null, n2: oldT.n, texB: [1 / 2.2, 1.12, 0.52, 0.75], tintA: wl.tintA, tintB: wl.tintB, mat: [wl.lift, 0, 0, 0], bump: 1, defines: Object.assign({}, LM) }), true);
    add(B.block, surface(shared, KIND.block, { a: oldT.a, n: oldT.n, texA: [1 / 1.9, 1.2, 0, 0], a2: two ? wallT.a : null, n2: wallT.n, texB: [1 / 1.7, 1.45, 0.48, 0.85], tintA: bl.tintA, tintB: bl.tintB, mat: [0, 0, 0, 1], bump: 1, defines: Object.assign({}, LM) }), true);
    add(B.paint, surface(shared, KIND.paint, { a: paintT.a, n: paintT.n, texA: [1 / 1.3, 1, 0, 0], a2: rustA, texB: [1 / 1.1, 1, 0, 0], mat: [look.paint[0], look.paint[1], look.paint[2], 0], bump: 0.7, defines: Object.assign({ SHINY: '', GLINT: '2.5' }, LM, WET) }), true);
    add(B.tread, surface(shared, KIND.tread, { a: treadT.a, n: treadT.n, texA: [1 / 0.62, 1, 0, 0], mat: [1, 0, 0, 0], bump: 1, defines: Object.assign({ SHINY: '' }, LM, WET) }), true);
    add(B.sheet, surface(shared, KIND.sheet, { a: sheetT.a, n: sheetT.n, texA: [1 / 2.7, 1, 0, 0], bump: 1, defines: Object.assign({}, LM) }), true);
    add(B.dark, surface(shared, KIND.steel, { bump: 0 }), true);
    add(dress.steel, surface(shared, KIND.steel, { bump: 0, defines: tier > 0 ? { SHINY: '' } : {} }), true);
    const airy = (extra) => surface(shared, KIND.steel, { bump: 0, transparent: true, depthWrite: true, defines: Object.assign({ AIR: '' }, extra) });
    const thin = [add(dress.air, airy(tier > 0 ? { SHINY: '' } : {}), true), add(dress.wire, airy({}), false)];
    const solid = new Builder();
    for (const p of W.prims) {
      if (p.type === 'ramp' || p.role === 'floor') continue;
      const e = p.role === 'container' ? 0.048 : p.role === 'wall' || p.role === 'sheet' ? 0.045 : 0.03, low = p.min[1] < 0.05 ? 0.5 : -0.02;
      addBox(solid, [(p.min[0] + p.max[0]) / 2, (p.min[1] - low + p.max[1] - 0.03) / 2, (p.min[2] + p.max[2]) / 2], [p.d[0] - e * 2, p.d[1] - 0.03 + low, p.d[2] - e * 2], [1, 1, 1, 0]);
    }
    casters.push({ geometry: solid.geometry() });
    spare.push(casters[casters.length - 1].geometry, marks.tex);
    const mk = add(dress.mark, surface(shared, KIND.mark, { mark: marks.tex, transparent: true, offset: -2, mat: [0.36, 0, 0, 0], bump: 0, defines: Object.assign({}, LM, WET) }), false);
    if (mk) mk.renderOrder = 4;
    const boost = tier === 0 ? 1.45 : 1, ledMat = glowMaterial(shared, new THREE.Color(1, 1, 1), look.led * boost), signMat = glowMaterial(shared, new THREE.Color(1, 1, 1), look.sign);
    ledMat.polygonOffset = true; ledMat.polygonOffsetFactor = -3; ledMat.polygonOffsetUnits = -3;
    ledMat.side = signMat.side = THREE.DoubleSide;
    const led = new THREE.Mesh(dress.glow.geometry(), ledMat), sign = new THREE.Mesh(dress.signs.geometry(), signMat);
    group.add(led, sign);
    const FAR = { FARSIDE: '' }, near = new Set(group.children);
    add(out.sheet, surface(shared, KIND.sheet, { a: sheetT.a, n: sheetT.n, texA: [1 / 2.7, 1, 0, 0], bump: 1.4, side: THREE.DoubleSide, defines: Object.assign({ DOUBLE_SIDED: '' }, FAR) }), false);
    add(out.steel, surface(shared, KIND.steel, { bump: 0, defines: FAR }), false);
    thin.push(add(out.air, airy(FAR), false));
    if (!out.towers.empty) { const m = new THREE.Mesh(out.towers.geometry(), towerMaterial(shared)); m.frustumCulled = false; group.add(m); }
    if (out.red.p.length) group.add(new THREE.Mesh(out.red.geometry(), Object.assign(glowMaterial(shared, new THREE.Color(1, 1, 1), 4), { side: THREE.DoubleSide })));
    if (look.around === 'port') {
      const spots = stackSpots(W, look.boxes), im = new THREE.InstancedMesh(stackContainer(tier === 0), surface(shared, KIND.paint, { a: paintT.a, n: paintT.n, texA: [1 / 1.3, 1, 0, 0], mat: [0.9, 0.4, 0.34, 0], bump: 0.5, defines: Object.assign({}, FAR, WET) }), spots.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
      spots.forEach((s, i) => { q.setFromAxisAngle(up, s.rot * Math.PI / 2); m4.compose(new THREE.Vector3(...s.pos), q, one); im.setMatrixAt(i, m4); im.setColorAt(i, c.setRGB(...s.color, THREE.LinearSRGBColorSpace)); });
      im.frustumCulled = false;
      group.add(im);
    }
    group.add(createHills(shared, look));
    for (const o of group.children) if (!near.has(o)) o.renderOrder = 10;
    group.add(createSky(shared, [s0, s1], info, look.disc === undefined ? 1 : look.disc));
    if (!actors) actors = createActors(shared, scene);
    actors.setTargets(def.targets, W); actors.clear();
    if (!gun) { gun = createGun(shared, camera, gunB); gun.setHands(readHands(handsB)); gun.setAspect(camera.aspect); }
    hideInMirror = [floor, mk, led, sign, ...thin].filter(Boolean);
    fitShadow();
    shadowDirty = true;
    cw = 0;
    resize();
    renderer.setRenderTarget(post ? post.target : null);
    try { await renderer.compileAsync(scene, camera); } catch (_) {}
    renderer.setRenderTarget(null);
    if (mine !== seq || dead) return false;
    ready = true;
    warm = true;
    try { for (let i = 0; i < 2; i++) render(IDLE, 1 / 60, { still: true }); } catch (_) {}
    warm = false;
    actors.clear();
    meter.reset();
    return true;
  }

  const lightCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  function fitShadow() {
    const s = uniforms.uSunDir.value, pts = [], hi = Math.max(...W.prims.map((p) => p.max[1])) + 0.2;
    for (const x of [W.min[0], W.max[0]]) for (const z of [W.min[2], W.max[2]]) for (const y of [-0.05, hi]) pts.push(new THREE.Vector3(x, y, z));
    let best = null;
    const r0 = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), s).normalize(), u0 = new THREE.Vector3().crossVectors(s, r0);
    for (let k = 0; k < 90; k++) {
      const a = k / 90 * Math.PI, r = r0.clone().multiplyScalar(Math.cos(a)).addScaledVector(u0, Math.sin(a)), u = new THREE.Vector3().crossVectors(s, r);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const p of pts) { const x = p.dot(r), y = p.dot(u), z = p.dot(s); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const worst = Math.max(x1 - x0, y1 - y0) * 0.7 + (x1 - x0 + y1 - y0) * 0.3;
      if (!best || worst < best.worst) best = { worst, r, u, x0, x1, y0, y1, z0, z1 };
    }
    const b = best, m = 0.6, zr = b.z1 - b.z0 + 60, w = b.x1 - b.x0 + m * 2, h = b.y1 - b.y0 + m * 2;
    const c = new THREE.Vector3().addScaledVector(b.r, (b.x0 + b.x1) / 2).addScaledVector(b.u, (b.y0 + b.y1) / 2).addScaledVector(s, b.z1 + 50);
    lightCam.left = -w / 2; lightCam.right = w / 2; lightCam.top = h / 2; lightCam.bottom = -h / 2; lightCam.near = 0.5; lightCam.far = zr;
    lightCam.position.copy(c); lightCam.up.copy(b.u); lightCam.lookAt(c.clone().sub(s)); lightCam.updateMatrixWorld(true); lightCam.updateProjectionMatrix();
    const S = cfg.shadow, tm = Math.max(w, h) / S, range = lightCam.far - lightCam.near;
    uniforms.uShadowMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(lightCam.projectionMatrix).multiply(lightCam.matrixWorldInverse);
    uniforms.uShadowInfo.value.set(1 / w, 1 / h, 0.006 + tm * 1.1, 0.42);
    uniforms.uShadowB.value.set(range * 0.0125, tm, (0.004 + tm * 0.6) / range, 0.1 / range);
    if (!shadowRT) {
      shadowRT = new THREE.WebGLRenderTarget(S, S, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      const d = new THREE.DepthTexture(S, S, THREE.UnsignedIntType);
      d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
      shadowRT.depthTexture = d;
      uniforms.tShadow.value = d;
      if (cfg.block) { const f = renderer.extensions.has('EXT_color_buffer_float'); blockRT = new THREE.WebGLRenderTarget(cfg.block, cfg.block, { format: THREE.RedFormat, type: f ? THREE.FloatType : THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); uniforms.tBlock.value = blockRT.texture; }
    }
  }

  const casterScene = new THREE.Scene();
  function renderShadow() {
    shadowDirty = false;
    casterScene.clear();
    for (const m of casters) { const c = new THREE.Mesh(m.geometry, depthMat); c.frustumCulled = false; casterScene.add(c); }
    const col = new THREE.Color(), a = renderer.getClearAlpha(); renderer.getClearColor(col);
    renderer.setClearColor(0xffffff, 1);
    for (const t of [shadowRT, blockRT]) { if (!t) continue; renderer.setRenderTarget(t); renderer.clear(); renderer.render(casterScene, lightCam); }
    renderer.setClearColor(col, a);
    renderer.setRenderTarget(null);
    casterScene.clear();
  }

  const mirrorCam = new THREE.PerspectiveCamera(), flipY = new THREE.Matrix4().makeScale(1, -1, 1);
  mirrorCam.matrixAutoUpdate = false; mirrorCam.matrixWorldAutoUpdate = false;
  function renderMirror(w, h) {
    const mw = Math.max(2, Math.round(w * cfg.mirror)), mh = Math.max(2, Math.round(h * cfg.mirror));
    if (!mirrorRT) mirrorRT = new THREE.WebGLRenderTarget(mw, mh, { type: cfg.post ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: true, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    else if (mirrorRT.width !== mw || mirrorRT.height !== mh) mirrorRT.setSize(mw, mh);
    mirrorCam.matrixWorld.multiplyMatrices(flipY, camera.matrixWorld);
    mirrorCam.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, flipY);
    mirrorCam.projectionMatrix.multiplyMatrices(flipY, camera.projectionMatrix);
    mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();
    const g = gun.visible;
    gun.visible = false; hideInMirror.forEach((m) => { m.visible = false; }); actors.soft.forEach((m) => { m.userData.was = m.visible; m.visible = false; });
    uniforms.tMirror.value = black;
    tone.uRaw.value = 1;
    uniforms.uView.value.set(mw, mh);
    renderer.setRenderTarget(mirrorRT); renderer.clear(); renderer.render(scene, mirrorCam);
    uniforms.uView.value.set(w, h);
    gun.visible = g; hideInMirror.forEach((m) => { m.visible = true; }); actors.soft.forEach((m) => { m.visible = m.userData.was; });
    tone.uRaw.value = 0;
    uniforms.tMirror.value = mirrorRT.texture;
    uniforms.uMirror.value.set(1 / w, 1 / h, 1, 0);
    uniforms.uSoft.value.set(0.75 / mw, 0.75 / mh);
  }

  function resize() {
    const w = Math.max(2, canvas.clientWidth || 2), h = Math.max(2, canvas.clientHeight || 2);
    const pr = Math.min(window.devicePixelRatio || 1, cfg.dpr) * scale;
    if (w === cw && h === ch && Math.abs(renderer.getPixelRatio() - pr) < 1e-4) return;
    cw = w; ch = h;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    if (post) post.setSize(canvas.width, canvas.height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (gun) gun.setAspect(w / h);
  }

  const sunDirs = [[0, 0], [0.012, 0], [-0.012, 0], [0, 0.012], [0, -0.012]];
  function sunAt(p) {
    const s = uniforms.uSunDir.value;
    let open = 0;
    for (const [a, b] of sunDirs) {
      const d = [s.x + a * s.z, s.y + b, s.z - a * s.x];
      let hit = false;
      for (const q of W.prims) {
        let t0 = 0.02, t1 = 400;
        for (let k = 0; k < 3; k++) { const i = 1 / (Math.abs(d[k]) < 1e-6 ? 1e-6 : d[k]), u = (q.min[k] - p[k]) * i, v = (q.max[k] - p[k]) * i; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
        if (t1 > t0) { if (q.type === 'ramp') { const m = (t0 + t1) / 2; if (!inside(q, p[0] + d[0] * m, p[1] + d[1] * m, p[2] + d[2] * m, 0)) continue; } hit = true; break; }
      }
      if (!hit) open += 0.2;
    }
    return open;
  }

  function render(sc, dt, opt) {
    if (!ready || lost || dead || !sc) return false;
    const step = dt > 0 && dt < 0.5 ? dt : 1 / 60;
    time += step;
    resize();
    meter.begin();
    renderer.info.reset();
    const c = sc.camera, p = c.pos;
    let y = p[1], roll = 0;
    if (!(opt && opt.still) && !(calm && calm.matches)) { motion.update(p[0], p[1], p[2], Math.cos(c.yaw), -Math.sin(c.yaw), step, time); y -= motion.state.dip || 0; roll = motion.state.roll || 0; }
    camera.position.set(p[0], y, p[2]);
    camera.rotation.set(Math.max(-1.55, Math.min(1.55, c.pitch)), c.yaw, roll, 'YXZ');
    const f = Math.max(0.35, Math.min(2.6, c.fovY)) * 180 / Math.PI;
    if (Math.abs(camera.fov - f) > 0.01) { camera.fov = f; camera.updateProjectionMatrix(); }
    uniforms.uView.value.set(canvas.width, canvas.height);
    camera.updateMatrixWorld(true);
    const seen = sunAt(p);
    sunSeen += (seen - sunSeen) * (opt && opt.still ? 1 : 1 - Math.exp(-step * 9));
    uniforms.uGunSun.value = sunSeen;
    const mz = Math.max(0, Math.min(1, sc.muzzle || 0)), cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    uniforms.uFlash.value.set(p[0] - sy * 1.0 + cy * 0.12, y - 0.1 + Math.sin(c.pitch), p[2] - cy * 1.0 - sy * 0.12, mz * mz * 5);
    gun.visible = !(opt && opt.noGun);
    gun.update(sc.viewmodel || {}, sc.muzzle, step);
    actors.update(sc, camera, step);
    if (warm) { actors.reveal(); gun.reveal(); }
    if (shadowDirty) renderShadow();
    const w = canvas.width, h = canvas.height;
    if (look.wet > 0 && cfg.mirror > 0 && mirrorOn) renderMirror(w, h); else uniforms.uMirror.value.z = 0;
    renderer.setRenderTarget(post ? post.target : null);
    renderer.clear();
    renderer.render(scene, camera);
    if (post) post.finishFrame(camera);
    renderer.setRenderTarget(null);
    meter.end();
    return true;
  }

  return {
    load, render, tier, cfg, meter,
    get ready() { return ready; },
    get scale() { return scale; },
    setScale(v) { scale = v; },
    get mirror() { return mirrorOn && !!look && look.wet > 0; },
    setMirror(v) { mirrorOn = v; },
    names: (id) => filesFor(id, tier),
    get lost() { return lost; },
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs ? renderer.info.programs.length : 0, width: canvas.width, height: canvas.height }),
    debug: { uniforms, scene, camera, renderer, look: () => look, W: () => W, gun: () => gun },
    dispose() {
      dead = true; seq++;
      drop(); assets.dispose(); if (post) post.dispose();
      for (const t of [shadowRT, blockRT, mirrorRT]) if (t) t.dispose();
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch (_) {}
    }
  };
}
