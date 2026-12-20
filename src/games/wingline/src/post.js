import * as THREE from 'three';
import { VERT, TAA, TAA5, PREFILTER, DOWN, UP, COC, BOKEH, COMPOSITE, LEAN, AO, AO_BLUR, EXPO } from './post/shaders.js';
import { createTemporal } from './post/temporal.js';
import { createGrade } from './post/grade.js';

const GPU_RULES = [
  [/swiftshader|llvmpipe|softpipe|software|microsoft basic|mali|adreno|powervr|sgx|videocore/i, 'slow', 0, 0.8],
  [/geforce (gtx|rtx)|rtx \d|quadro|radeon (rx|pro)|arc\(tm\) a\d|arc a\d/i, 'discrete', 2, 1],
  [/apple m\d+ (pro|max|ultra)/i, 'discrete', 2, 1],
  [/apple m\d+/i, 'integrated', 1, 0.85],
  [/iris\(r\) xe|iris xe|arc\(tm\) graphics|intel\(r\) graphics|radeon (6[6-9]|7[4-9]|8\d)0m/i, 'integrated', 1, 0.75],
  [/intel|iris|uhd|hd graphics|radeon\(tm\) graphics|radeon graphics|vega \d|radeon \d{3}m|mx ?\d{3}/i, 'integrated', 0, 1]
];

export function gpuProfile(renderer) {
  let name = '', vendor = '';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    vendor = String(ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR) || '');
  } catch (_) {}
  const s = name + ' ' + vendor;
  for (const [re, kind, tier, scale] of GPU_RULES) if (re.test(s)) return { name, vendor, kind, tier, scale };
  return { name, vendor, kind: 'unknown', tier: 1, scale: 1 };
}

export function createGpuTimer(renderer) {
  let gl = null, ext = null;
  try { gl = renderer.getContext(); ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); } catch (_) { ext = null; }
  const pending = [];
  const samples = [];
  let open = null;
  const timer = {
    supported: !!ext,
    ms: null,
    begin() {
      if (!ext || open || pending.length > 4) return;
      open = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, open);
    },
    end() {
      if (!ext) return;
      if (open) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(open); open = null; }
      while (pending.length) {
        const q = pending[0];
        if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
        pending.shift();
        const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
        const v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(q);
        if (disjoint) continue;
        samples.push(v);
        if (samples.length > 120) samples.shift();
        timer.ms = timer.ms == null ? v : timer.ms + (v - timer.ms) * 0.1;
      }
    },
    median(n = 60) {
      const a = samples.slice(-n).sort((x, y) => x - y);
      return a.length ? a[Math.floor(a.length / 2)] : null;
    },
    reset() { samples.length = 0; timer.ms = null; },
    get count() { return samples.length; }
  };
  return timer;
}

const ONE2 = new THREE.Vector2(1, 1);
const ovClear = new THREE.Color();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createPost(renderer, scene, camera) {
  const tiers = [
    { post: false, lean: null, packed: true },
    { post: true, taa: true, taps: 5, bloom: 0, bloomStart: 2, motionTaps: 4, dofTaps: 12, packed: true, sharp: 0.38, ao: true },
    { post: true, taa: true, taps: 9, bloom: 3, bloomStart: 1, motionTaps: 8, dofTaps: 24, packed: true, sharp: 0.34, ao: true }
  ];
  let quality = 1;
  let scale = 1;
  let sw = 0, sh = 0, w = 0, h = 0;
  let canvasMsaa = true;
  try { const a = renderer.getContext().getContextAttributes(); canvasMsaa = !!(a && a.antialias); } catch (_) { canvasMsaa = true; }
  let packedOk = false;
  try { packedOk = !!(renderer.capabilities.isWebGL2 !== false && renderer.extensions.has('EXT_color_buffer_float')); } catch (_) { packedOk = false; }
  const look = {
    exposure: 0.95, saturation: 1.28, contrast: 1.25, toe: 0.012, vignette: 0, bloom: 0.05, threshold: 3.0, knee: 1.0,
    sharpen: null, motionScale: 1, motionMax: 12, motionCenter: 0.6,
    ao: 0.75, aoRadius: 2.4, aoFar: 520, aoSigma: 2.2, expo: 0.55, expoKey: null, expoKeys: { summer: -2.45, autumn: -2.3, winter: -0.65, spring: -2.45 }, expoMin: -0.6, expoMax: 0.8, expoSpeed: 1.2,
    taaBlend: 0.07, taaMove: 0.35, taaKernel: 3.2, gammaStill: 1.75, gammaMove: 1.1, depthReject: 0.85,
    season: null, bench: 0, direct: false, clearPasses: true, bloomFromScene: true
  };
  let manualMotion = null;
  let motion = 0;
  let dofFocus = 30, dofStrength = 0, dofRange = 0, dofCur = 0;
  let barrel = 0;
  let taaOn = true;
  let innerWas = false;
  let softFn = null;
  const overlays = [];
  const ovVis = [];
  const size = new THREE.Vector2();
  const uvScale = new THREE.Vector2(1, 1);
  const temporal = createTemporal();
  const grade = createGrade();

  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mk = (frag, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false }, extra || {}));
  const T = temporal.uniforms;
  const shared = {};
  for (const k of ['proj', 'projOff', 'rel', 'prevProj', 'dynLocal0', 'dynRel0', 'dynMin0', 'dynMax0', 'dynSphere0', 'dynLocal1', 'dynRel1', 'dynMin1', 'dynMax1', 'dynSphere1', 'dynLocal2', 'dynRel2', 'dynMin2', 'dynMax2', 'dynSphere2', 'dynCount']) shared[k] = T[k];

  const taaUniforms = Object.assign({
    tCur: { value: null }, tDepth: { value: null }, tHist: { value: null },
    inSize: { value: new THREE.Vector2(1, 1) }, texSize: { value: new THREE.Vector2(1, 1) }, outSize: { value: new THREE.Vector2(1, 1) }, histTex: { value: new THREE.Vector2(1, 1) },
    jitter: T.jitter, scale: { value: 1 }, blend: { value: look.taaBlend }, blendMove: { value: look.taaMove },
    gammaStill: { value: look.gammaStill }, gammaMove: { value: look.gammaMove }, reset: T.reset, kernel: { value: look.taaKernel }, depthReject: { value: 0 }
  }, shared);
  const taa9Mat = mk(TAA, taaUniforms);
  const taa5Mat = mk(TAA5, taaUniforms);
  let taaMat = taa5Mat;
  const prefilterMat = mk(PREFILTER, { src: { value: null }, texel: { value: new THREE.Vector2() }, uvScale: { value: new THREE.Vector2(1, 1) }, threshold: { value: look.threshold }, knee: { value: look.knee } });
  const downMat = mk(DOWN, { src: { value: null }, texel: { value: new THREE.Vector2() } });
  const upMat = mk(UP, { src: { value: null }, texel: { value: new THREE.Vector2() }, weight: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  const cocMat = mk(COC, { src: { value: null }, texel: { value: new THREE.Vector2() }, uvScale: { value: new THREE.Vector2(1, 1) }, focus: { value: 30 }, strength: { value: 0 }, range: { value: 0 } });
  const bokehMat = mk(BOKEH, { src: { value: null }, texel: { value: new THREE.Vector2() }, radius: { value: 10 }, taps: { value: 16 } });
  const lookUniforms = () => ({
    exposure: { value: 1.1 }, wb: { value: new THREE.Vector3(1, 1, 1) }, hueSat: { value: new THREE.Vector3() }, greenShift: { value: 0 },
    shadowTint: { value: new THREE.Vector3(1, 1, 1) }, highTint: { value: new THREE.Vector3(1, 1, 1) },
    saturation: { value: 1.28 }, contrast: { value: 1.25 }, toe: { value: 0.012 }
  });
  const aoMat = mk(AO, Object.assign({ tHist: { value: null }, histUv: { value: new THREE.Vector2(1, 1) }, aoSize: { value: new THREE.Vector2(1, 1) }, aoRadius: { value: 1.4 }, aoFar: { value: 420 }, aoSigma: { value: 1.6 } }, shared));
  const aoBlurMat = mk(AO_BLUR, { tAo: { value: null }, aoSize: { value: new THREE.Vector2(1, 1) } });
  const expoMat = mk(EXPO, { tHist: { value: null }, tPrev: { value: null }, histUv: { value: new THREE.Vector2(1, 1) }, adapt: { value: 0.05 }, reset: { value: 1 } });
  const leanMat = mk(LEAN, Object.assign({ tScene: { value: null }, outSize: { value: new THREE.Vector2(1, 1) }, uvScale: { value: uvScale } }, lookUniforms()));
  const compMat = mk(COMPOSITE, Object.assign({
    tHist: { value: null }, tBloom: { value: null }, tDof: { value: null }, tSoft: { value: null }, tOv: { value: null },
    useSoft: { value: 0 }, useOv: { value: 0 }, ovScale: { value: uvScale }, barrel: { value: 0 }, vignette: { value: 0 }, dofRange: { value: 0 },
    outSize: { value: new THREE.Vector2(1, 1) }, histUv: { value: new THREE.Vector2(1, 1) }, sharp: { value: 0.3 }, bloomI: { value: 0.05 }, useBloom: { value: 1 },
    dof: { value: 0 }, focus: { value: 30 }, dofStrength: { value: 0 },
    mbK: { value: 0 }, mbMax: { value: 12 }, mbCenter: { value: 0.6 }, mbTaps: { value: 6 },
    skyDrops: { value: null }, skyWet: { value: 0 }, skyLensTime: { value: 0 }, skyAspect: { value: 16 / 9 },
    tAo: { value: null }, aoK: { value: 0 }, tExpo: { value: null }, expoK: { value: 0 }, expoKey: { value: -1.6 }, expoClamp: { value: new THREE.Vector2(-0.6, 0.8) }
  }, lookUniforms(), shared));

  taa9Mat.name = 'post-taa'; taa5Mat.name = 'post-taa'; prefilterMat.name = 'post-bloom-prefilter'; downMat.name = 'post-bloom-down'; upMat.name = 'post-bloom-up';
  cocMat.name = 'post-dof-coc'; bokehMat.name = 'post-dof-bokeh'; leanMat.name = 'post-lean'; compMat.name = 'post-composite'; aoMat.name = 'post-ao'; aoBlurMat.name = 'post-ao-blur'; expoMat.name = 'post-expo';
  const rtOpts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
  let sceneRT = null;
  let histA = null, histB = null;
  const bloomRTs = [];
  let dofA = null, dofB = null;
  let ovRT = null;
  let aoA = null, aoB = null, expoA = null, expoB = null, expoReset = 1;

  function freeOv() {
    if (ovRT) { ovRT.depthTexture = null; ovRT.dispose(); ovRT = null; }
  }
  function freeScene() {
    freeOv();
    if (sceneRT) { if (sceneRT.depthTexture) sceneRT.depthTexture.dispose(); sceneRT.dispose(); sceneRT = null; }
  }
  function freeOut() {
    if (histA) { histA.dispose(); histB.dispose(); histA = histB = null; }
    bloomRTs.forEach((r) => r.dispose());
    bloomRTs.length = 0;
    if (dofA) { dofA.dispose(); dofB.dispose(); dofA = dofB = null; }
    if (aoA) { aoA.dispose(); aoB.dispose(); aoA = aoB = null; }
    if (expoA) { expoA.dispose(); expoB.dispose(); expoA = expoB = null; }
    freeOv();
  }

  const leanOn = () => quality === 0 && (tiers[0].lean != null ? !!tiers[0].lean : !canvasMsaa);

  function buildScene() {
    freeScene();
    const tr = tiers[quality];
    if ((!tr.post && !leanOn()) || !w || !h) return;
    applyScale();
    const dt = new THREE.DepthTexture(w, h);
    dt.type = THREE.FloatType;
    const packed = !!tr.packed && packedOk;
    sceneRT = new THREE.WebGLRenderTarget(w, h, { type: packed ? THREE.UnsignedInt101111Type : THREE.HalfFloatType, format: packed ? THREE.RGBFormat : THREE.RGBAFormat, depthBuffer: true, depthTexture: dt, samples: 0, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    sceneRT.viewport.set(0, 0, sw, sh);
  }

  function applyScale() {
    sw = Math.max(1, Math.round(w * scale)); sh = Math.max(1, Math.round(h * scale));
    if (sceneRT) sceneRT.viewport.set(0, 0, sw, sh);
    uvScale.set(sw / Math.max(1, w), sh / Math.max(1, h));
  }

  function buildOut() {
    freeOut();
    const tr = tiers[quality];
    if (!tr.post || !w || !h) return;
    histA = new THREE.WebGLRenderTarget(w, h, rtOpts);
    histB = new THREE.WebGLRenderTarget(w, h, rtOpts);
    const d0 = 1 << (tr.bloomStart || 1);
    let bw = Math.max(1, Math.ceil(w / d0)), bh = Math.max(1, Math.ceil(h / d0));
    if (tr.ao) {
      const aw = Math.max(1, Math.ceil(w / 2)), ah = Math.max(1, Math.ceil(h / 2));
      aoA = new THREE.WebGLRenderTarget(aw, ah, rtOpts);
      aoB = new THREE.WebGLRenderTarget(aw, ah, rtOpts);
    }
    const eo = { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
    expoA = new THREE.WebGLRenderTarget(1, 1, eo);
    expoB = new THREE.WebGLRenderTarget(1, 1, eo);
    expoReset = 1;
    for (let i = 0; i < tr.bloom; i++) {
      if (i) { bw = Math.max(1, Math.ceil(bw / 2)); bh = Math.max(1, Math.ceil(bh / 2)); }
      bloomRTs.push(new THREE.WebGLRenderTarget(bw, bh, rtOpts));
    }
    temporal.reset();
  }

  function ensureDof() {
    if (dofA || !w) return;
    const hw = Math.max(1, Math.ceil(w / 2)), hh = Math.max(1, Math.ceil(h / 2));
    dofA = new THREE.WebGLRenderTarget(hw, hh, rtOpts);
    dofB = new THREE.WebGLRenderTarget(hw, hh, rtOpts);
  }

  function ensureOv() {
    if (ovRT || !w || !sceneRT) return;
    ovRT = new THREE.WebGLRenderTarget(w, h, Object.assign({}, rtOpts, { depthBuffer: true, depthTexture: sceneRT.depthTexture, stencilBuffer: false }));
  }

  function build() { buildScene(); buildOut(); }

  function ensureSize() {
    renderer.getDrawingBufferSize(size);
    const nw = Math.max(1, Math.floor(size.x)), nh = Math.max(1, Math.floor(size.y));
    if (nw !== w || nh !== h || (tiers[quality].post && (!sceneRT || !histA))) { w = nw; h = nh; build(); }
  }

  function pass(mat, target, fresh) {
    quad.material = mat;
    renderer.setRenderTarget(target);
    if (fresh && look.clearPasses) renderer.clear(true, fresh === 2, false);
    renderer.render(quadScene, quadCam);
  }

  function autoMotion(ctx) {
    const f = ctx && ctx.flyer;
    if (!f || !f.vel || (ctx.screen && ctx.screen !== 'play') || f.mode !== 'wingsuit') return 0;
    const v = f.vel.length();
    const p = Math.min(Number.isFinite(f.proximity) ? f.proximity : 1e9, Number.isFinite(f.agl) ? f.agl : 1e9);
    const low = 1 - smooth(25, 120, p);
    return smooth(36, 64, v) * (0.12 + 0.88 * low);
  }

  function gradeNow(ctx, mat) {
    const g = grade.update(ctx && ctx.env, look.season);
    const u = (mat || compMat).uniforms;
    u.exposure.value = look.exposure * g.exposure;
    u.saturation.value = look.saturation * g.saturation;
    u.contrast.value = look.contrast * g.contrast;
    u.toe.value = look.toe;
    u.greenShift.value = g.greenShift;
    u.wb.value.fromArray(g.wb);
    u.hueSat.value.fromArray(g.hueSat);
    u.shadowTint.value.fromArray(g.shadowTint);
    u.highTint.value.fromArray(g.highTint);
    if (u.vignette) u.vignette.value = Math.max(0, Math.min(0.6, Number(look.vignette) || 0));
    return u.exposure.value;
  }

  function hideOverlays() {
    ovVis.length = 0;
    let any = false;
    for (let i = 0; i < overlays.length; i++) {
      const o = overlays[i];
      const v = !!(o && o.visible && o.parent);
      ovVis.push(v);
      if (v) { o.visible = false; any = true; }
    }
    return any;
  }
  function showOverlays() {
    for (let i = 0; i < overlays.length; i++) if (ovVis[i]) overlays[i].visible = true;
  }

  function render(dt, ctx) {
    const cam = (ctx && ctx.camera) || camera;
    const env = ctx && ctx.env;
    if (env && !env.taaFrame) { env.taaFrame = temporal.frameUniform; env.taaJitter = temporal.jitterNdc; }
    const tr = tiers[quality];
    const prevAuto = renderer.autoClear;
    if (!tr.post && leanOn() && !look.direct) {
      renderer.getDrawingBufferSize(size);
      const nw = Math.max(1, Math.floor(size.x)), nh = Math.max(1, Math.floor(size.y));
      if (nw !== w || nh !== h || !sceneRT) { w = nw; h = nh; buildScene(); }
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.autoClear = true;
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, cam);
      renderer.autoClear = false;
      leanMat.uniforms.tScene.value = sceneRT.texture;
      leanMat.uniforms.outSize.value.set(w, h);
      gradeNow(ctx, leanMat);
      pass(leanMat, null, 1);
      renderer.autoClear = prevAuto;
      return;
    }
    if (!tr.post || look.direct) {
      const g = grade.update(ctx && ctx.env, look.season);
      renderer.toneMapping = THREE.AgXToneMapping;
      renderer.toneMappingExposure = look.exposure * g.exposure;
      renderer.setRenderTarget(null);
      renderer.render(scene, cam);
      return;
    }
    ensureSize();
    const useTaa = taaOn && tr.taa;
    const anyOv = overlays.length ? hideOverlays() : false;
    renderer.autoClear = true;
    renderer.setRenderTarget(sceneRT);
    if (useTaa) temporal.begin(cam, sw, sh, scale);
    try { renderer.render(scene, cam); } finally { temporal.restore(cam); if (anyOv) showOverlays(); }
    renderer.autoClear = false;
    if (!useTaa) temporal.reset();
    temporal.end(cam);

    taaMat = tr.taps === 9 ? taa9Mat : taa5Mat;
    const inner = useTaa && tr.taps === 5 && tr.inner !== false && sw < w * 0.95;
    if (inner !== innerWas) { innerWas = inner; temporal.reset(); T.reset.value = 1; }
    const tu = taaMat.uniforms;
    tu.tCur.value = sceneRT.texture;
    tu.tDepth.value = sceneRT.depthTexture;
    tu.tHist.value = histA.texture;
    tu.inSize.value.set(sw, sh);
    tu.texSize.value.set(w, h);
    tu.outSize.value.set(inner ? sw : w, inner ? sh : h);
    tu.histTex.value.set(w, h);
    histB.viewport.set(0, 0, inner ? sw : w, inner ? sh : h);
    tu.scale.value = sw / w;
    tu.blend.value = useTaa ? look.taaBlend : 1;
    tu.blendMove.value = useTaa ? look.taaMove : 1;
    tu.kernel.value = look.taaKernel;
    tu.gammaStill.value = look.gammaStill;
    tu.gammaMove.value = look.gammaMove;
    tu.depthReject.value = look.depthReject;
    if (!useTaa) { T.jitter.value.set(0, 0); T.reset.value = 1; }
    pass(taaMat, histB, 1);
    const out = histB;
    const reps = Math.max(0, Math.min(40, look.bench | 0));
    for (let r = 0; r < reps; r++) pass(taaMat, histB, 1);

    let soft = null;
    if (softFn) {
      try { soft = softFn(renderer, sceneRT.depthTexture, cam, sw, sh) || null; } catch (err) { soft = null; console.warn(err); softFn = null; }
      renderer.autoClear = false;
    }
    if (anyOv) {
      ensureOv();
      ovRT.viewport.set(0, 0, sw, sh);
      renderer.setRenderTarget(ovRT);
      const ovA = renderer.getClearAlpha();
      renderer.getClearColor(ovClear);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.setClearColor(ovClear, ovA);
      for (let i = 0; i < overlays.length; i++) if (ovVis[i]) renderer.render(overlays[i], cam);
    }

    const target = manualMotion !== null ? manualMotion : autoMotion(ctx);
    motion += (target - motion) * (1 - Math.exp(-(dt || 0.016) * 4));
    const step = Math.max(1 / 240, Math.min(0.1, (ctx && ctx.realDt) || dt || 1 / 60));
    const expo = gradeNow(ctx);

    const nb = bloomRTs.length;
    if (nb) {
      const fromScene = look.bloomFromScene;
      prefilterMat.uniforms.src.value = fromScene ? sceneRT.texture : out.texture;
      prefilterMat.uniforms.texel.value.set(1 / w, 1 / h);
      prefilterMat.uniforms.uvScale.value.copy(fromScene ? uvScale : ONE2);
      prefilterMat.uniforms.threshold.value = look.threshold / Math.max(0.05, expo);
      prefilterMat.uniforms.knee.value = look.knee / Math.max(0.05, expo);
      pass(prefilterMat, bloomRTs[0], 1);
      for (let i = 1; i < nb; i++) {
        downMat.uniforms.src.value = bloomRTs[i - 1].texture;
        downMat.uniforms.texel.value.set(1 / bloomRTs[i - 1].width, 1 / bloomRTs[i - 1].height);
        pass(downMat, bloomRTs[i], 1);
      }
      for (let i = nb - 1; i > 0; i--) {
        upMat.uniforms.src.value = bloomRTs[i].texture;
        upMat.uniforms.texel.value.set(1 / bloomRTs[i].width, 1 / bloomRTs[i].height);
        upMat.uniforms.weight.value = 1;
        pass(upMat, bloomRTs[i - 1]);
      }
    }

    dofCur += ((dofStrength > 0.001 ? 1 : 0) - dofCur) * Math.min(1, (dt || 0.016) * 6);
    const useDof = dofStrength > 0.001 || dofCur > 0.02;
    if (useDof) {
      ensureDof();
      cocMat.uniforms.src.value = out.texture;
      cocMat.uniforms.uvScale.value.copy(innerWas ? uvScale : ONE2);
      cocMat.uniforms.texel.value.set(1 / w, 1 / h);
      cocMat.uniforms.focus.value = dofFocus;
      cocMat.uniforms.strength.value = dofStrength * dofCur;
      cocMat.uniforms.range.value = dofRange;
      pass(cocMat, dofA, 1);
      bokehMat.uniforms.src.value = dofA.texture;
      bokehMat.uniforms.texel.value.set(1 / dofA.width, 1 / dofA.height);
      bokehMat.uniforms.taps.value = tr.dofTaps;
      bokehMat.uniforms.radius.value = Math.max(3, h / 2 / 70);
      pass(bokehMat, dofB, 1);
    }

    const u = compMat.uniforms;
    const useAo = !!(aoA && tr.ao && look.ao > 0.001);
    if (useAo) {
      const au = aoMat.uniforms;
      au.tHist.value = out.texture;
      au.histUv.value.copy(innerWas ? uvScale : ONE2);
      au.aoSize.value.set(aoA.width, aoA.height);
      au.aoRadius.value = look.aoRadius;
      au.aoFar.value = look.aoFar;
      au.aoSigma.value = look.aoSigma;
      pass(aoMat, aoA, 1);
      aoBlurMat.uniforms.tAo.value = aoA.texture;
      aoBlurMat.uniforms.aoSize.value.set(aoA.width, aoA.height);
      pass(aoBlurMat, aoB, 1);
    }
    u.tAo.value = useAo ? aoB.texture : null;
    u.aoK.value = useAo ? look.ao : 0;
    const useExpo = !!(expoA && look.expo > 0.001);
    if (useExpo) {
      const eu = expoMat.uniforms;
      eu.tHist.value = out.texture;
      eu.tPrev.value = expoB.texture;
      eu.histUv.value.copy(innerWas ? uvScale : ONE2);
      eu.adapt.value = 1 - Math.exp(-step * look.expoSpeed);
      eu.reset.value = expoReset || T.reset.value > 0.5 ? 1 : 0;
      expoReset = 0;
      pass(expoMat, expoA, 1);
      const sw2 = expoA; expoA = expoB; expoB = sw2;
    }
    u.tExpo.value = useExpo ? expoB.texture : null;
    u.expoK.value = useExpo ? look.expo : 0;
    {
      const sea = ctx && ctx.season;
      const ks = look.expoKeys || {};
      let key = Number.isFinite(look.expoKey) ? look.expoKey : NaN;
      const wu = sea && sea.uniforms && sea.uniforms.weights && sea.uniforms.weights.value;
      if (!Number.isFinite(key) && wu) {
        const ws = [wu.x, wu.y, wu.z, wu.w], nm4 = ['summer', 'autumn', 'winter', 'spring'];
        let a = 0, b = 0;
        for (let i = 0; i < 4; i++) { const k = ks[nm4[i]]; if (Number.isFinite(k) && ws[i] > 0) { a += k * ws[i]; b += ws[i]; } }
        if (b > 0) key = a / b;
      }
      if (!Number.isFinite(key)) { const nm = (sea && sea.name) || look.season; key = Number.isFinite(ks[nm]) ? ks[nm] : -2.4; }
      u.expoKey.value = key;
    }
    u.expoClamp.value.set(look.expoMin, look.expoMax);
    u.tHist.value = out.texture;
    u.outSize.value.set(w, h);
    u.histUv.value.copy(innerWas ? uvScale : ONE2);
    u.tBloom.value = nb ? bloomRTs[0].texture : null;
    u.useBloom.value = nb ? 1 : 0;
    u.bloomI.value = look.bloom / Math.max(1, nb * 0.5);
    u.tDof.value = useDof ? dofB.texture : null;
    u.dof.value = useDof ? 1 : 0;
    u.focus.value = dofFocus;
    u.dofStrength.value = dofStrength * dofCur;
    u.dofRange.value = dofRange;
    u.tSoft.value = soft;
    u.useSoft.value = soft ? 1 : 0;
    u.tOv.value = anyOv ? ovRT.texture : null;
    u.useOv.value = anyOv ? 1 : 0;
    u.barrel.value = barrel;
    const baseSharp = look.sharpen != null ? look.sharpen : tr.sharp;
    u.sharp.value = useTaa ? Math.min(0.9, baseSharp + (1 - sw / w) * 0.9) : Math.min(0.6, (1 - sw / w) * 1.2);
    const mb = T.reset.value > 0.5 ? 0 : motion * look.motionScale;
    u.mbK.value = mb > 0.002 ? mb * 0.5 * (1 / 60) / step : 0;
    u.mbMax.value = look.motionMax * (h / 1080) * Math.min(1, motion * 1.5);
    u.mbTaps.value = tr.motionTaps;
    u.mbCenter.value = look.motionCenter;
    pass(compMat, null, 1);
    for (let r = 0; r < reps; r++) {
      if (nb) {
        pass(prefilterMat, bloomRTs[0], 1);
        for (let i = 1; i < nb; i++) { downMat.uniforms.src.value = bloomRTs[i - 1].texture; downMat.uniforms.texel.value.set(1 / bloomRTs[i - 1].width, 1 / bloomRTs[i - 1].height); pass(downMat, bloomRTs[i], 1); }
        for (let i = nb - 1; i > 0; i--) { upMat.uniforms.src.value = bloomRTs[i].texture; upMat.uniforms.texel.value.set(1 / bloomRTs[i].width, 1 / bloomRTs[i].height); pass(upMat, bloomRTs[i - 1]); }
      }
      pass(compMat, null, 1);
    }
    histB = histA; histA = out;
    temporal.commit(cam);
    renderer.autoClear = prevAuto;
  }

  function setSize() { ensureSize(); }

  function setQuality(q) {
    const nq = Math.max(0, Math.min(2, q | 0));
    if (nq === quality && (sceneRT || !tiers[nq].post)) return;
    quality = nq;
    if (tiers[quality].post) renderer.toneMapping = THREE.NoToneMapping;
    else { freeScene(); freeOut(); }
    if (!tiers[quality].post && leanOn()) renderer.toneMapping = THREE.NoToneMapping;
    w = 0; h = 0;
    build();
  }

  function setScale(v) {
    const ns = Math.max(0.5, Math.min(1, Math.round((Number(v) || 1) * 40) / 40));
    if (ns === scale) return scale;
    scale = ns;
    if (w) applyScale();
    if (innerWas) temporal.reset();
    return scale;
  }

  function setDof(focusDistance, strength, range) {
    dofFocus = Math.max(0.5, Number(focusDistance) || 30);
    dofStrength = Math.max(0, Math.min(1, Number(strength) || 0));
    dofRange = Math.max(0, Number(range) || 0);
  }

  function setMotion(amount) {
    manualMotion = amount === null || amount === undefined ? null : Math.max(0, Math.min(1, Number(amount) || 0));
  }

  function setOverlay(list) {
    overlays.length = 0;
    for (const o of (Array.isArray(list) ? list : [list])) if (o && o.isObject3D && !overlays.includes(o)) overlays.push(o);
  }

  function setLook(o) {
    if (o && typeof o === 'object') for (const k of Object.keys(o)) if (k in look) look[k] = o[k];
    return look;
  }

  function warm() {
    const prev = renderer.getRenderTarget();
    const tmp = new THREE.WebGLRenderTarget(4, 4, rtOpts);
    try {
      renderer.setRenderTarget(tmp);
      for (const m of [taa5Mat, taa9Mat, prefilterMat, downMat, upMat, cocMat, bokehMat, aoMat, aoBlurMat, expoMat]) { quad.material = m; renderer.compile(quadScene, quadCam); }
      renderer.setRenderTarget(null);
      for (const m of [compMat, leanMat]) { quad.material = m; renderer.compile(quadScene, quadCam); }
    } catch (_) {}
    renderer.setRenderTarget(prev);
    tmp.dispose();
  }

  setQuality(1);
  warm();

  return {
    render,
    setSize,
    setQuality,
    setScale,
    setDof,
    setMotion,
    setLook,
    setTaa(on) { taaOn = !!on; temporal.reset(); },
    setDynamic: (list) => temporal.setDynamic(list),
    setOverlay,
    setSoftLayer(fn) { softFn = typeof fn === 'function' ? fn : null; },
    setLens(b) { barrel = Math.max(0, Math.min(0.4, Number(b) || 0)); },
    setLensWet(lens) {
      const lu = lens && lens.uniforms;
      if (!lu) return;
      for (const k of ['skyDrops', 'skyWet', 'skyLensTime', 'skyAspect']) if (lu[k] && typeof lu[k] === 'object' && 'value' in lu[k]) compMat.uniforms[k] = lu[k];
      compMat.uniformsNeedUpdate = true;
    },
    setSeason(name) { look.season = name || null; },
    setGrade(name) { look.season = name || null; },
    resetHistory: () => temporal.reset(),
    look,
    tiers,
    grade,
    temporal,
    frameUniform: temporal.frameUniform,
    jitterUniform: temporal.jitterNdc,
    get scale() { return scale; },
    get quality() { return quality; },
    get motion() { return compMat.uniforms.mbK.value > 0 ? motion : 0; },
    get target() { return sceneRT; },
    get lean() { return leanOn(); },
    get output() { return histA; },
    get taa() { return taaOn && tiers[quality].taa === true && tiers[quality].post === true; },
    get internalSize() { return { w: sw, h: sh, outW: w, outH: h }; },
    expoProbe() {
      if (!expoB) return null;
      const px = new Float32Array(4);
      try { renderer.readRenderTargetPixels(expoB, 0, 0, 1, 1, px); } catch (_) { return null; }
      const key = compMat.uniforms.expoKey.value;
      return { adapted: px[0], current: px[1], key, ev: Math.max(look.expoMin, Math.min(look.expoMax, (key - px[0]) * look.expo)) };
    }
  };
}
