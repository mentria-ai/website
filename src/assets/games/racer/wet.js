import * as THREE from 'three';

const WET_COMMON = `
uniform float uWet;
uniform float uRain;
uniform float uTime;
uniform sampler2D uMirror;
uniform mat4 uMirrorMat;
uniform float uMirrorGain;
uniform float uMirrorBias;
varying vec4 vWetMirror;
float wtHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float wtNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wtHash(i), wtHash(i + vec2(1.0, 0.0)), f.x), mix(wtHash(i + vec2(0.0, 1.0)), wtHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec2 wtRipple(vec2 p, float t) {
  vec2 cell = floor(p);
  vec2 g = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 c = cell + vec2(float(i), float(j));
      float h = wtHash(c);
      vec2 ctr = c + vec2(wtHash(c + 3.1), wtHash(c + 7.7));
      float ph = fract(t * (0.9 + h * 0.6) + h * 13.0);
      vec2 d = p - ctr;
      float r = length(d);
      float ring = ph * 0.9;
      float w = sin((r - ring) * 26.0) * (1.0 - ph) * (1.0 - smoothstep(0.0, 0.18, abs(r - ring)));
      g += (r > 0.0001 ? d / r : vec2(0.0)) * w;
    }
  }
  return g;
}
`;

const WET_ALBEDO = `
float wtPuddle = 0.0;
vec2 wtGrad = vec2(0.0);
{
  vec2 wp = vRdP;
  float n1 = wtNoise(wp * vec2(0.32, 0.075));
  float n2 = wtNoise(wp * vec2(1.05, 0.34) + 3.7);
  float n3 = wtNoise(wp * vec2(3.1, 1.3) + 9.2);
  float pm = n1 * 0.62 + n2 * 0.28 + n3 * 0.1;
  float edgeWet = smoothstep(max(vRdHalf, 1.0) - 1.6, max(vRdHalf, 1.0) - 0.2, abs(wp.x));
  wtPuddle = clamp(smoothstep(0.5, 0.62, pm + edgeWet * 0.2), 0.0, 1.0) * uWet;
  diffuseColor.rgb *= mix(1.0, 0.5, uWet) * mix(1.0, 0.55, wtPuddle);
}
#include <alphamap_fragment>`;

export function wetRoad(material, opts = {}) {
  const uniforms = {
    uWet: { value: opts.wet ?? 1 },
    uRain: { value: opts.rain ?? 1 },
    uTime: { value: 0 },
    uMirror: { value: null },
    uMirrorMat: { value: new THREE.Matrix4() },
    uMirrorGain: { value: opts.mirrorGain ?? 1 },
    uMirrorBias: { value: 1.6 },
  };
  const mirror = !!opts.mirror;
  const ripples = opts.ripples !== false;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prev === 'function') prev(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uMirrorMat;\nvarying vec4 vWetMirror;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWetMirror = uMirrorMat * modelMatrix * vec4(transformed, 1.0);');
    let frag = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WET_COMMON)
      .replace('#include <alphamap_fragment>', WET_ALBEDO)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nroughnessFactor = mix(roughnessFactor, mix(0.3, 0.04, wtPuddle / max(uWet, 0.001)), uWet);');
    if (ripples) {
      frag = frag.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (uRain > 0.0 && wtPuddle > 0.01) {
  wtGrad = wtRipple(vRdP * 1.7, uTime) * uRain * wtPuddle;
  normal = normalize(normal + (viewMatrix * vec4(wtGrad.x, 0.0, wtGrad.y, 0.0)).xyz * 0.22);
}`);
    }
    if (mirror) {
      frag = frag.replace('#include <opaque_fragment>', `{
  vec3 wtV = normalize(vViewPosition);
  float wtCos = clamp(dot(normal, wtV), 0.0, 1.0);
  float wtF = 0.04 + 0.96 * pow(1.0 - wtCos, 5.0);
  vec2 wtUv = vWetMirror.xy / vWetMirror.w + wtGrad * 0.012 + (vec2(wtNoise(vRdP * 2.1), wtNoise(vRdP * 2.1 + 5.3)) - 0.5) * 0.006;
  vec3 wtR = texture(uMirror, wtUv, mix(uMirrorBias, 0.4, wtPuddle / max(uWet, 0.001))).rgb;
  float wtAmt = wtF * mix(0.35, 1.0, wtPuddle / max(uWet, 0.001)) * uWet * uMirrorGain;
  outgoingLight = outgoingLight * (1.0 - wtAmt * 0.5) + wtR * wtAmt;
}
#include <opaque_fragment>`);
    }
    shader.fragmentShader = frag;
  };
  const prevKey = material.customProgramCacheKey ? material.customProgramCacheKey.bind(material) : null;
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|wet' + (mirror ? 'm' : '') + (ripples ? 'r' : '');
  material.needsUpdate = true;
  return {
    uniforms,
    setMirror(texture, matrix) {
      uniforms.uMirror.value = texture;
      if (matrix) uniforms.uMirrorMat.value.copy(matrix);
    },
    update(t) {
      uniforms.uTime.value = t;
    },
  };
}

export function mirrorSurface(material, opts = {}) {
  const uniforms = {
    uMirror: { value: null },
    uMirrorMat: { value: new THREE.Matrix4() },
    uMirrorGain: { value: opts.gain ?? 1 },
    uMirrorBias: { value: opts.bias ?? 1.5 },
  };
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prev === 'function') prev(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uMirrorMat;\nvarying vec4 vMsMirror;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMsMirror = uMirrorMat * modelMatrix * vec4(transformed, 1.0);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uMirror;\nuniform float uMirrorGain;\nuniform float uMirrorBias;\nvarying vec4 vMsMirror;')
      .replace('#include <opaque_fragment>', `{
  vec3 msV = normalize(vViewPosition);
  float msF = 0.06 + 0.94 * pow(1.0 - clamp(dot(normal, msV), 0.0, 1.0), 4.0);
  vec3 msR = texture(uMirror, vMsMirror.xy / vMsMirror.w, uMirrorBias).rgb;
  outgoingLight += msR * msF * uMirrorGain;
}
#include <opaque_fragment>`);
  };
  const prevKey = material.customProgramCacheKey ? material.customProgramCacheKey.bind(material) : null;
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|mirror-surface';
  material.needsUpdate = true;
  return {
    uniforms,
    setMirror(texture, matrix) {
      uniforms.uMirror.value = texture;
      if (matrix) uniforms.uMirrorMat.value.copy(matrix);
    },
  };
}

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export function createMirror(renderer, opts = {}) {
  const scale = opts.scale ?? 0.5;
  const clipBias = opts.clipBias ?? 0.02;
  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  const target = new THREE.WebGLRenderTarget(Math.max(2, Math.round(size.x * scale)), Math.max(2, Math.round(size.y * scale)), {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  target.texture.name = 'nr-road-mirror';
  const cam = new THREE.PerspectiveCamera();
  const matrix = new THREE.Matrix4();
  const normal = new THREE.Vector3(0, 1, 0);
  const point = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const view = new THREE.Vector3();
  const look = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const rot = new THREE.Matrix4();
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const q = new THREE.Vector4();
  let valid = false;

  function resize() {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(2, Math.round(size.x * scale));
    const h = Math.max(2, Math.round(size.y * scale));
    if (w !== target.width || h !== target.height) target.setSize(w, h);
  }

  function render(scene, camera, planeY, hide) {
    resize();
    camPos.setFromMatrixPosition(camera.matrixWorld);
    point.set(camPos.x, planeY, camPos.z);
    view.subVectors(point, camPos);
    if (view.dot(normal) > 0) { valid = false; return false; }
    view.reflect(normal).negate().add(point);
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(camPos);
    aim.subVectors(point, look).reflect(normal).negate().add(point);
    cam.position.copy(view);
    cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal);
    cam.lookAt(aim);
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    matrix.copy(BIAS).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    plane.setFromNormalAndCoplanarPoint(normal, point).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = cam.projectionMatrix.elements;
    q.x = (Math.sign(clip.x) + e[8]) / e[0];
    q.y = (Math.sign(clip.y) + e[9]) / e[5];
    q.z = -1;
    q.w = (1 + e[10]) / e[14];
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1 - clipBias;
    e[14] = clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const prevTarget = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    for (let i = 0; i < hide.length; i++) if (hide[i]) { hide[i].userData.__mv = hide[i].visible; hide[i].visible = false; }
    renderer.setRenderTarget(target);
    renderer.clear(true, true, false);
    renderer.render(scene, cam);
    renderer.setRenderTarget(prevTarget);
    for (let i = 0; i < hide.length; i++) if (hide[i]) hide[i].visible = hide[i].userData.__mv !== false;
    renderer.shadowMap.autoUpdate = prevShadow;
    valid = true;
    return true;
  }

  return {
    target,
    matrix,
    get valid() { return valid; },
    render,
    dispose() { target.dispose(); },
  };
}

const STREAK_VERT = `
attribute vec3 iPos;
attribute vec3 iCol;
attribute vec2 iSize;
uniform vec3 uCam;
uniform float uGround;
uniform float uGain;
varying vec2 vUv;
varying vec3 vCol;
void main() {
  vec2 base = iPos.xz;
  vec2 toCam = uCam.xz - base;
  float dist = max(length(toCam), 0.001);
  vec2 dir = toCam / dist;
  float h = max(iPos.y - uGround, 0.25);
  float c = max(uCam.y - uGround, 0.4);
  float centre = dist * h / (h + c);
  float v0 = max(0.0, 1.0 - iSize.x * 2.2);
  float v1 = min(1.0 + iSize.x * 0.9, dist * 0.97 / max(centre, 0.001));
  float v = mix(v0, v1, position.y + 0.5);
  float wid = iSize.y * (0.45 + min(h, 12.0) * 0.03) * (1.0 + centre * 0.008);
  vec2 side = vec2(-dir.y, dir.x);
  vec2 p = base + side * position.x * wid + dir * v * centre;
  vUv = vec2(position.x + 0.5, (v - 1.0) / max(iSize.x, 0.01));
  vCol = iCol * uGain * (1.0 - smoothstep(140.0, 260.0, dist));
  gl_Position = projectionMatrix * viewMatrix * vec4(p.x, uGround + 0.05, p.y, 1.0);
}
`;

const STREAK_FRAG = `
varying vec2 vUv;
varying vec3 vCol;
void main() {
  float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
  across = across * across;
  float d = vUv.y;
  float a = exp(-d * d / (d < 0.0 ? 1.1 : 0.35)) * across;
  gl_FragColor = vec4(vCol * a, 1.0);
}
`;

export function createStreaks(capacity, opts = {}) {
  const geo = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(1, 1);
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  const iPos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const iCol = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  const iSize = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
  iPos.setUsage(THREE.DynamicDrawUsage);
  iCol.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', iPos);
  geo.setAttribute('iCol', iCol);
  geo.setAttribute('iSize', iSize);
  geo.instanceCount = 0;
  const uniforms = { uCam: { value: new THREE.Vector3() }, uGround: { value: 0 }, uGain: { value: opts.gain ?? 1 } };
  const mat = new THREE.ShaderMaterial({
    vertexShader: STREAK_VERT,
    fragmentShader: STREAK_FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'nr-wet-streaks';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  let fixed = 0;
  let count = 0;
  const color = new THREE.Color();

  function write(i, x, y, z, hex, strength, lenK, width) {
    if (i >= capacity) return;
    iPos.array[i * 3] = x; iPos.array[i * 3 + 1] = y; iPos.array[i * 3 + 2] = z;
    if (hex != null) {
      color.set(hex);
      iCol.array[i * 3] = color.r * strength; iCol.array[i * 3 + 1] = color.g * strength; iCol.array[i * 3 + 2] = color.b * strength;
    } else {
      iCol.array[i * 3] = 0; iCol.array[i * 3 + 1] = 0; iCol.array[i * 3 + 2] = 0;
    }
    iSize.array[i * 2] = lenK; iSize.array[i * 2 + 1] = width;
  }

  return {
    mesh,
    uniforms,
    setStatic(items) {
      fixed = Math.min(capacity, items.length);
      for (let i = 0; i < fixed; i++) {
        const it = items[i];
        write(i, it.x, it.y, it.z, it.color, it.strength ?? 1, it.len ?? 0.35, it.width ?? 0.9);
      }
      count = fixed;
      iPos.needsUpdate = iCol.needsUpdate = iSize.needsUpdate = true;
      geo.instanceCount = count;
    },
    setDynamic(k, x, y, z, hex, strength, lenK, width) {
      const i = fixed + k;
      write(i, x, y, z, hex, strength, lenK ?? 0.25, width ?? 0.45);
      if (i + 1 > count) { count = i + 1; geo.instanceCount = count; iSize.needsUpdate = true; }
    },
    flush() {
      iPos.needsUpdate = true;
      iCol.needsUpdate = true;
      iSize.needsUpdate = true;
    },
    update(camera, groundY) {
      uniforms.uCam.value.setFromMatrixPosition(camera.matrixWorld);
      uniforms.uGround.value = groundY;
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      base.dispose();
      mat.dispose();
    },
  };
}

export function captureCity(renderer, scene, points, opts = {}) {
  const res = opts.size ?? 256;
  const out = [];
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cubeRT = new THREE.WebGLCubeRenderTarget(res, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.5, opts.far ?? 700, cubeRT);
  const hide = opts.hide || [];
  for (let i = 0; i < hide.length; i++) if (hide[i]) { hide[i].userData.__cv = hide[i].visible; hide[i].visible = false; }
  for (const p of points) {
    cubeCam.position.set(p.x, p.y, p.z);
    cubeCam.update(renderer, scene);
    const rt = pmrem.fromCubemap(cubeRT.texture);
    rt.texture.name = 'nr-city-env';
    out.push({ x: p.x, z: p.z, target: rt, texture: rt.texture });
  }
  for (let i = 0; i < hide.length; i++) if (hide[i]) hide[i].visible = hide[i].userData.__cv !== false;
  cubeRT.dispose();
  pmrem.dispose();
  return {
    probes: out,
    nearest(x, z) {
      let best = null;
      let bd = Infinity;
      for (const p of out) {
        const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
        if (d < bd) { bd = d; best = p; }
      }
      return best ? best.texture : null;
    },
    dispose() { for (const p of out) p.target.dispose(); },
  };
}
