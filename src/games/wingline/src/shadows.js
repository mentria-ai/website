import * as THREE from 'three';

export const SHADOW_LAYER = 5;

export const HERO_FRAGMENT = `
varying float vDepth;
void main() {
  gl_FragColor = vec4(0.0, clamp(vDepth, 0.0, 1.0), 0.0, 1.0);
}`;

export const SHADOW_GLSL = `
uniform sampler2D wlShadowAtlas;
uniform vec4 wlAtlasInfo;
uniform vec4 wlTreeWin;
uniform vec4 wlCloudInfo;
uniform mat4 wlHeroMat;
uniform vec4 wlHeroInfo;
vec4 wlAtlasTap(vec2 px) { return texture2D(wlShadowAtlas, px * wlAtlasInfo.xy); }
float wlTreeShadow(vec3 wp) {
  if (wlTreeWin.w <= 0.0) return 1.0;
  vec2 uv = (wp.xz - wlTreeWin.xy) / wlTreeWin.z;
  vec2 e = min(uv, 1.0 - uv);
  float edge = smoothstep(0.0, 0.07, min(e.x, e.y));
  if (edge <= 0.0) return 1.0;
  vec2 px = clamp(uv * wlAtlasInfo.z, vec2(0.5), vec2(wlAtlasInfo.z - 0.5));
  return mix(1.0, wlAtlasTap(px).r, wlTreeWin.w * edge);
}
float wlCloudShadow(vec3 wp) {
  if (wlCloudInfo.x <= 0.0) return 1.0;
  vec2 uv = (wp.xz + wlCloudInfo.y) / (2.0 * wlCloudInfo.y);
  if (uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return 1.0;
  vec2 px = vec2(wlAtlasInfo.z, 0.0) + clamp(uv * wlCloudInfo.z, vec2(0.5), vec2(wlCloudInfo.z - 0.5));
  return mix(1.0, wlAtlasTap(px).r, wlCloudInfo.x);
}
float wlHeroDepth(vec2 px) { return wlAtlasTap(floor(px) + 0.5).g; }
float wlHeroShadow(vec3 wp) {
  if (wlHeroInfo.z <= 0.0) return 0.0;
  vec3 c = (wlHeroMat * vec4(wp, 1.0)).xyz;
  vec2 e = min(c.xy, 1.0 - c.xy);
  float edge = smoothstep(0.0, 0.1, min(e.x, e.y));
  if (edge <= 0.0 || c.z <= 0.0) return 0.0;
  vec2 o0 = vec2(wlAtlasInfo.z, wlCloudInfo.z);
  vec2 lo = o0 + 0.5, hi = o0 + wlHeroInfo.x - 0.5;
  vec2 p = o0 + c.xy * wlHeroInfo.x;
  float dMin = wlHeroDepth(clamp(p, lo, hi));
  dMin = min(dMin, min(min(wlHeroDepth(clamp(p + vec2(3.0, 1.2), lo, hi)), wlHeroDepth(clamp(p + vec2(-1.2, 3.0), lo, hi))), min(wlHeroDepth(clamp(p + vec2(-3.0, -1.2), lo, hi)), wlHeroDepth(clamp(p + vec2(1.2, -3.0), lo, hi)))));
  if (dMin > 0.998) return 0.0;
  float dz = (c.z - dMin) * wlHeroInfo.y;
  if (dz < 0.12) return 0.0;
  float want = dz * 0.0047 * wlHeroInfo.x / wlHeroInfo.w;
  float r = clamp(want, 0.75, 3.2);
  float s = 8.0 - (wlAtlasTap(clamp(p + r * vec2(0.19121, 0.16105), lo, hi)).r + wlAtlasTap(clamp(p + r * vec2(-0.43264, 0.01802), lo, hi)).r + wlAtlasTap(clamp(p + r * vec2(0.39613, -0.39444), lo, hi)).r + wlAtlasTap(clamp(p + r * vec2(-0.03035, 0.66074), lo, hi)).r)
    - (wlAtlasTap(clamp(p + r * vec2(-0.48071, -0.57569), lo, hi)).r + wlAtlasTap(clamp(p + r * vec2(0.82179, 0.11031), lo, hi)).r + wlAtlasTap(clamp(p + r * vec2(-0.73975, 0.51505), lo, hi)).r + wlAtlasTap(clamp(p + r * vec2(0.21221, -0.94471), lo, hi)).r);
  float soft = clamp(want / 3.2, 1.0, 6.0);
  return s * 0.125 / soft * (1.0 - smoothstep(30.0, 170.0, dz)) * edge * wlHeroInfo.z;
}
float sunShadow(vec3 wp, float upness) {
  float tree = mix(1.0, wlTreeShadow(wp), smoothstep(0.45, 0.72, upness));
  return tree * (1.0 - wlHeroShadow(wp)) * wlCloudShadow(wp);
}
float sunShadowSoft(vec3 wp) {
  return wlCloudShadow(wp);
}
`;

const HERO_VS = `
#include <common>
#include <skinning_pars_vertex>
varying float vDepth;
void main() {
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  vDepth = gl_Position.z * 0.5 + 0.5;
}`;
const HERO_FS = HERO_FRAGMENT;
const COPY_VS = `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const COPY_FS = `
uniform sampler2D src;
uniform float full;
varying vec2 vUv;
void main() { vec4 t = texture2D(src, vUv); gl_FragColor = full > 0.5 ? t : vec4(t.r, 1.0, 1.0, 1.0); }`;

const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
white.needsUpdate = true;

export function shadowUniforms(env) {
  const host = env || {};
  if (!host.shadow) {
    host.shadow = {
      wlShadowAtlas: { value: white },
      wlAtlasInfo: { value: new THREE.Vector4(1, 1, 1, 1) },
      wlTreeWin: { value: new THREE.Vector4(0, 0, 1, 0) },
      wlCloudInfo: { value: new THREE.Vector4(0, 7000, 1, 0) },
      wlHeroMat: { value: new THREE.Matrix4() },
      wlHeroInfo: { value: new THREE.Vector4(1, 1, 0, 14) }
    };
  }
  return host.shadow;
}

const LOW_HERO = { tree: 4, hero: 128, cloud: 4 };
const TIERS = [
  { tree: 0, hero: 0, cloud: 0 },
  { tree: 1024, hero: 256, cloud: 256 },
  { tree: 2048, hero: 512, cloud: 256 }
];

export function createShadows(renderer, scene, env, opts = {}) {
  const U = shadowUniforms(env);
  const sunU = env && env.sunDir && env.sunDir.value ? env.sunDir.value : new THREE.Vector3(0.52, 0.7, 0.49);
  const sun = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const HERO_SIZE = opts.heroSize || 14;
  const HERO_RANGE = opts.heroRange || 20;
  const HALF = opts.half || 7000;
  let quality = -1;
  let tier = TIERS[0];
  let rt = null;
  const strength = { hero: opts.heroStrength == null ? 0.92 : opts.heroStrength };
  const heroCam = new THREE.OrthographicCamera(-HERO_SIZE / 2, HERO_SIZE / 2, HERO_SIZE / 2, -HERO_SIZE / 2, 0, HERO_RANGE);
  heroCam.layers.set(SHADOW_LAYER);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const copyMat = new THREE.ShaderMaterial({ uniforms: { src: { value: white }, full: { value: 0 } }, vertexShader: COPY_VS, fragmentShader: COPY_FS, depthTest: false, depthWrite: false, toneMapped: false });
  const copyScene = new THREE.Scene();
  const copyMesh = new THREE.Mesh(tri, copyMat);
  copyMesh.frustumCulled = false;
  copyScene.add(copyMesh);
  const maskScene = new THREE.Scene();
  const maskCasters = [];
  const heroMat = new THREE.ShaderMaterial({ vertexShader: HERO_VS, fragmentShader: HERO_FS, side: THREE.DoubleSide, toneMapped: false });
  function heroState(m) {
    if (m.userData.wlHero) return m;
    m.blending = THREE.CustomBlending;
    m.blendEquation = THREE.MinEquation;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneFactor;
    m.blendEquationAlpha = THREE.MinEquation;
    m.blendSrcAlpha = THREE.OneFactor;
    m.blendDstAlpha = THREE.OneFactor;
    m.depthTest = false;
    m.depthWrite = false;
    m.transparent = false;
    m.userData.wlHero = true;
    return m;
  }
  const tmp = new THREE.Vector3();
  const lastSun = new THREE.Vector3();
  const clearCol = new THREE.Color();
  const prevCol = new THREE.Color();
  const stats = { heroDraws: 0, heroTris: 0, heroRenders: 0, treeCopies: 0, cloudCopies: 0, maskDraws: 0 };
  let treeSource = null, cloudSource = null;
  let treeKey = '', frame = 0, cloudTex = null;
  const maskWin = { value: new THREE.Vector4(0, 0, 1, 0) };

  function basis() {
    sun.copy(sunU).normalize();
    if (sun.distanceToSquared(lastSun) < 1e-10) return;
    lastSun.copy(sun);
    right.crossVectors(tmp.set(0, 1, 0), sun).normalize();
    up.crossVectors(sun, right).normalize();
  }

  function region(x, y, n, sc, cam, override, r, g, b, target) {
    const dst = target || rt;
    const prevRT = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    const prevOverride = sc.overrideMaterial;
    const prevAlpha = renderer.getClearAlpha();
    renderer.getClearColor(prevCol);
    dst.viewport.set(x, y, n, n);
    dst.scissor.set(x, y, n, n);
    renderer.autoClear = r !== undefined;
    if (r !== undefined) renderer.setClearColor(clearCol.setRGB(r, g, b, THREE.LinearSRGBColorSpace), 1);
    sc.overrideMaterial = override || null;
    renderer.setRenderTarget(dst);
    const c0 = renderer.info.render.calls, t0 = renderer.info.render.triangles;
    renderer.render(sc, cam);
    const out = [renderer.info.render.calls - c0, renderer.info.render.triangles - t0];
    sc.overrideMaterial = prevOverride;
    renderer.setRenderTarget(prevRT);
    renderer.setClearColor(prevCol, prevAlpha);
    renderer.autoClear = prevAuto;
    return out;
  }

  function setQuality(q) {
    const nq = Math.max(0, Math.min(2, q | 0));
    if (nq === quality) return;
    quality = nq;
    tier = quality === 0 && opts.lowHero ? LOW_HERO : TIERS[quality];
    if (rt) { rt.dispose(); rt = null; }
    treeKey = '';
    cloudTex = null;
    if (tier.tree) {
      const side = Math.max(tier.cloud, tier.hero);
      const w = tier.tree + side, h = Math.max(tier.tree, tier.cloud + tier.hero);
      rt = new THREE.WebGLRenderTarget(w, h, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
      rt.texture.colorSpace = THREE.NoColorSpace;
      rt.scissorTest = true;
      U.wlShadowAtlas.value = rt.texture;
      U.wlAtlasInfo.value.set(1 / w, 1 / h, tier.tree, tier.hero);
      U.wlCloudInfo.value.set(0, HALF, tier.cloud, 0);
      U.wlHeroInfo.value.set(tier.hero, HERO_RANGE, 0, HERO_SIZE);
      U.wlTreeWin.value.set(0, 0, 1, 0);
      const prev = renderer.getRenderTarget();
      const prevAlpha = renderer.getClearAlpha();
      renderer.getClearColor(prevCol);
      rt.viewport.set(0, 0, w, h);
      rt.scissor.set(0, 0, w, h);
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear(true, false, false);
      renderer.setClearColor(prevCol, prevAlpha);
      renderer.setRenderTarget(prev);
    } else {
      U.wlShadowAtlas.value = white;
      U.wlTreeWin.value.w = 0;
      U.wlCloudInfo.value.x = 0;
      U.wlHeroInfo.value.z = 0;
    }
  }

  const heroRoots = [];
  const swapped = [];
  let warmed = false;
  function addHero(object) {
    if (object && !heroRoots.includes(object)) { heroRoots.push(object); warmed = false; }
  }
  function prewarm() {
    if (!rt || !heroRoots.length) return false;
    warmed = true;
    const prev = renderer.getRenderTarget();
    const held = [];
    for (const root of heroRoots) {
      root.traverse((o) => {
        if (!o.material) return;
        held.push(o, o.material);
        o.material = heroState(o.isMesh && !o.userData.noShadow && o.userData.heroMaterial ? o.userData.heroMaterial : heroMat);
      });
    }
    try {
      renderer.setRenderTarget(rt);
      for (const root of heroRoots) renderer.compile(root, heroCam, scene);
    } finally {
      for (let i = 0; i < held.length; i += 2) held[i].material = held[i + 1];
      renderer.setRenderTarget(prev);
    }
    return true;
  }
  function heroSwap() {
    swapped.length = 0;
    for (const root of heroRoots) {
      root.traverse((o) => {
        if (!o.isMesh || o.userData.noShadow) return;
        o.layers.enable(SHADOW_LAYER);
        swapped.push(o, o.material);
        o.material = heroState(o.userData.heroMaterial || heroMat);
      });
    }
  }
  function heroRestore() {
    for (let i = 0; i < swapped.length; i += 2) swapped[i].material = swapped[i + 1];
    swapped.length = 0;
  }

  function addMaskCaster(source, material) {
    const proxy = new THREE.Mesh(source.geometry, material);
    proxy.frustumCulled = false;
    proxy.matrixAutoUpdate = false;
    proxy.matrixWorldAutoUpdate = false;
    maskScene.add(proxy);
    maskCasters.push({ source, proxy });
    treeKey = '';
    return proxy;
  }

  function update(ctx) {
    if (!rt) return;
    basis();
    frame++;
    if (!warmed) prewarm();
    const ts = treeSource ? treeSource() : null;
    if (ts && ts.texture && ts.win && ts.win.w > 0 && tier.tree > 8) {
      let key = ts.win.x + ',' + ts.win.y + ',' + ts.win.z + ',' + (ts.version || 0) + ',' + ts.texture.uuid;
      for (const c of maskCasters) key += ',' + (c.source.geometry.instanceCount === undefined ? 1 : c.source.geometry.instanceCount) + (c.source.visible ? 'v' : 'h');
      if (key !== treeKey || frame % 90 === 0) {
        treeKey = key;
        copyMat.uniforms.src.value = ts.texture;
        copyMat.uniforms.full.value = 0;
        region(0, 0, tier.tree, copyScene, quadCam, null);
        stats.treeCopies++;
        if (maskCasters.length) {
          maskWin.value.set(ts.win.x, ts.win.y, ts.win.z, 1);
          for (const c of maskCasters) { c.proxy.geometry = c.source.geometry; c.proxy.matrixWorld.copy(c.source.matrixWorld); c.proxy.visible = c.source.visible !== false; }
          stats.maskDraws = region(0, 0, tier.tree, maskScene, quadCam, null)[0];
        }
      }
      U.wlTreeWin.value.copy(ts.win);
    } else U.wlTreeWin.value.w = 0;
    const cs = cloudSource ? cloudSource() : null;
    if (cs && cs.texture && cs.amount > 0 && tier.cloud > 8) {
      if (cs.texture !== cloudTex || frame % (opts.cloudEvery || 8) === 1) {
        cloudTex = cs.texture;
        copyMat.uniforms.src.value = cs.texture;
        copyMat.uniforms.full.value = 0;
        region(tier.tree, 0, tier.cloud, copyScene, quadCam, null);
        stats.cloudCopies++;
      }
      U.wlCloudInfo.value.x = cs.amount;
    } else U.wlCloudInfo.value.x = 0;
    const f = ctx.flyer;
    const heroOn = !!(f && f.pos && ctx.heroVisible !== false && (!Number.isFinite(f.agl) || f.agl < 240));
    if (heroOn) {
      tmp.copy(ctx.heroCentre || f.pos);
      heroCam.position.copy(tmp).addScaledVector(sun, HERO_RANGE * 0.5);
      heroCam.up.copy(up);
      heroCam.lookAt(tmp);
      heroCam.updateMatrixWorld(true);
      U.wlHeroMat.value.multiplyMatrices(heroCam.projectionMatrix, heroCam.matrixWorldInverse).premultiply(bias);
      const bg = scene.background;
      scene.background = null;
      heroSwap();
      let r;
      try { r = region(tier.tree, tier.cloud, tier.hero, scene, heroCam, null, 1, 1, 1); } finally { heroRestore(); }
      scene.background = bg;
      stats.heroDraws = r[0]; stats.heroTris = r[1]; stats.heroRenders++;
      U.wlHeroInfo.value.z = strength.hero;
    } else U.wlHeroInfo.value.z = 0;
  }

  function dispose() {
    if (rt) rt.dispose();
    heroMat.dispose();
    copyMat.dispose();
    tri.dispose();
  }

  basis();
  setQuality(opts.quality == null ? 1 : opts.quality);

  return {
    uniforms: U,
    maskWin,
    update,
    setQuality,
    addHero,
    prewarm,
    addMaskCaster,
    setTreeSource(fn) { treeSource = typeof fn === 'function' ? fn : null; treeKey = ''; },
    setCloudSource(fn) { cloudSource = typeof fn === 'function' ? fn : null; cloudTex = null; },
    dispose,
    stats,
    strength,
    get target() { return rt; },
    get quality() { return quality; }
  };
}

export function sunVisibleAt(terrain, p, sun) {
  let vis = 1;
  for (let i = 1; i <= 24; i++) {
    const t = 10 * i * (1 + i * 0.14);
    const h = terrain.heightCoarse(p.x + sun.x * t, p.z + sun.z * t);
    const v = (p.y + sun.y * t - h) / (0.025 * t + 2) + 0.5;
    if (v < vis) vis = v;
    if (vis <= 0) return 0;
  }
  return vis > 1 ? 1 : vis;
}
