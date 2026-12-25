import * as THREE from 'three';
import { TONE } from './glsl.js';

const VS = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const PRE = `
uniform sampler2D src; uniform vec2 texel; uniform float threshold; varying vec2 vUv;
float l(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec3 a = min(texture2D(src, vUv + texel * vec2(-1.0, -1.0)).rgb, vec3(24.0)), b = min(texture2D(src, vUv + texel * vec2(1.0, -1.0)).rgb, vec3(24.0));
  vec3 c = min(texture2D(src, vUv + texel * vec2(-1.0, 1.0)).rgb, vec3(24.0)), d = min(texture2D(src, vUv + texel * vec2(1.0, 1.0)).rgb, vec3(24.0));
  float wa = 1.0 / (1.0 + l(a)), wb = 1.0 / (1.0 + l(b)), wc = 1.0 / (1.0 + l(c)), wd = 1.0 / (1.0 + l(d));
  vec3 col = (a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd);
  float br = max(col.r, max(col.g, col.b)), k = threshold * 0.35;
  float rq = clamp(br - threshold + k, 0.0, 2.0 * k); rq = rq * rq / (4.0 * k + 1e-4);
  gl_FragColor = vec4(col * max(rq, br - threshold) / max(br, 1e-4), 1.0);
}`;

const DOWN = `
uniform sampler2D src; uniform vec2 texel; varying vec2 vUv;
vec3 t(float x, float y) { return texture2D(src, vUv + texel * vec2(x, y)).rgb; }
void main() {
  gl_FragColor = vec4((t(-1.0, -1.0) + t(1.0, -1.0) + t(-1.0, 1.0) + t(1.0, 1.0)) * 0.125 + t(0.0, 0.0) * 0.25 + (t(-2.0, 0.0) + t(2.0, 0.0) + t(0.0, -2.0) + t(0.0, 2.0)) * 0.0625, 1.0);
}`;

const UP = `
uniform sampler2D src; uniform vec2 texel; varying vec2 vUv;
vec3 t(float x, float y) { return texture2D(src, vUv + texel * vec2(x, y)).rgb; }
void main() {
  vec3 s = t(-1.0, -1.0) + t(0.0, -1.0) * 2.0 + t(1.0, -1.0) + t(-1.0, 0.0) * 2.0 + t(0.0, 0.0) * 4.0 + t(1.0, 0.0) * 2.0 + t(-1.0, 1.0) + t(0.0, 1.0) * 2.0 + t(1.0, 1.0);
  gl_FragColor = vec4(s * 0.0625 * 0.8, 1.0);
}`;

const AO = `
uniform sampler2D tDepth; uniform vec4 proj; uniform vec2 size; varying vec2 vUv;
float z(vec2 uv) { float d = texture2D(tDepth, uv).r; return d < 0.03 ? 1e5 : proj.z * proj.w / (proj.w - d * (proj.w - proj.z)); }
vec3 at(vec2 uv, float d) { vec2 n = uv * 2.0 - 1.0; return vec3(n * proj.xy * d, -d); }
void main() {
  float z0 = z(vUv);
  if (z0 > 70.0) { gl_FragColor = vec4(1.0, min(z0, 6e4), 0.0, 1.0); return; }
  vec3 P = at(vUv, z0); vec2 px = 1.0 / size;
  float zr = z(vUv + vec2(px.x, 0.0)), zl = z(vUv - vec2(px.x, 0.0)), zu = z(vUv + vec2(0.0, px.y)), zd = z(vUv - vec2(0.0, px.y));
  vec3 dx = abs(zr - z0) < abs(zl - z0) ? at(vUv + vec2(px.x, 0.0), zr) - P : P - at(vUv - vec2(px.x, 0.0), zl);
  vec3 dy = abs(zu - z0) < abs(zd - z0) ? at(vUv + vec2(0.0, px.y), zu) - P : P - at(vUv - vec2(0.0, px.y), zd);
  vec3 N = normalize(cross(dx, dy));
  float R = 0.42;
  float ry = min(R / (2.0 * z0 * proj.y), 0.16), rx = ry * size.y / size.x;
  vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
  float rot = (cell.x * 4.0 + cell.y + 0.5) * 0.3926991, sum = 0.0;
  for (int i = 0; i < 10; i++) {
    float a = rot + float(i) * 2.3999632, rr = sqrt((float(i) + 0.5) / 10.0);
    vec2 su = vUv + vec2(cos(a) * rx, sin(a) * ry) * rr;
    vec3 v = at(su, z(su)) - P; float vv = dot(v, v);
    sum += max(0.0, dot(v, N) - 0.004 * z0 - 0.004) / (vv + 0.02 * R * R) * (1.0 - smoothstep(R * R * 0.6, R * R * 1.6, vv));
  }
  gl_FragColor = vec4(mix(max(1.0 - 0.36 * sum / 10.0, 0.4), 1.0, smoothstep(35.0, 70.0, z0)), z0, 0.0, 1.0);
}`;

const BLUR = `
uniform sampler2D tAo; uniform vec2 size; varying vec2 vUv;
void main() {
  vec2 px = 1.0 / size; vec2 c0 = texture2D(tAo, vUv).rg; float s = 0.0, ws = 0.0;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec2 t = texture2D(tAo, vUv + (vec2(float(x), float(y)) + 0.5) * px).rg;
    float w = exp(-abs(t.g - c0.g) / max(0.04 * c0.g, 0.05)); s += t.r * w; ws += w;
  }
  gl_FragColor = vec4(ws > 1e-4 ? s / ws : c0.r, c0.g, 0.0, 1.0);
}`;

const COMP = `
uniform sampler2D src; uniform sampler2D tBloom; uniform sampler2D tAo; uniform vec2 texel; uniform float bloom; uniform float ao; uniform float sharp; uniform float vig; uniform float aspect;
varying vec2 vUv;
vec3 tm(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 itm(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-4); }
void main() {
  vec3 c = texture2D(src, vUv).rgb;
  if (sharp > 0.001) {
    vec3 e = tm(c), b = tm(texture2D(src, vUv + vec2(0.0, -texel.y)).rgb), d = tm(texture2D(src, vUv + vec2(-texel.x, 0.0)).rgb), f = tm(texture2D(src, vUv + vec2(texel.x, 0.0)).rgb), h = tm(texture2D(src, vUv + vec2(0.0, texel.y)).rgb);
    vec3 mn = min(min(b, d), min(f, h)), mx = max(max(b, d), max(f, h));
    vec3 lo = min(mn, e) / (4.0 * mx + 1e-5), hi = (1.0 - max(mx, e)) / (4.0 * mn - 4.0 - 1e-5), lc = max(-lo, hi);
    float lobe = max(-0.1875, min(max(lc.r, max(lc.g, lc.b)), 0.0)) * sharp;
    c = itm(clamp((lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0), 0.0, 0.9995));
  }
  if (ao > 0.001) c *= mix(1.0, texture2D(tAo, vUv).r, ao);
  c += texture2D(tBloom, vUv).rgb * bloom;
  vec2 q = (vUv - 0.5) * vec2(aspect, 1.0);
  c *= 1.0 - vig * smoothstep(0.45, 1.15, length(q));
  gl_FragColor = vec4(finish(c, gl_FragCoord.xy), 1.0);
}`;

export function createPost(renderer, shared, cfg) {
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false; scene.add(quad);
  const mk = (f, u, o) => new THREE.ShaderMaterial(Object.assign({ vertexShader: VS, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false }, o || {}));
  const v2 = () => ({ value: new THREE.Vector2(1, 1) });
  const pre = mk(PRE, { src: { value: null }, texel: v2(), threshold: { value: cfg.threshold || 2.4 } });
  const down = mk(DOWN, { src: { value: null }, texel: v2() });
  const up = mk(UP, { src: { value: null }, texel: v2() }, { blending: THREE.AdditiveBlending, transparent: true });
  const ao = mk(AO, { tDepth: { value: null }, proj: { value: new THREE.Vector4() }, size: v2() });
  const blur = mk(BLUR, { tAo: { value: null }, size: v2() });
  const comp = mk(TONE + COMP, Object.assign({ src: { value: null }, tBloom: { value: null }, tAo: { value: shared.white }, texel: v2(), bloom: { value: cfg.bloom }, ao: { value: 0 }, sharp: { value: cfg.sharp }, vig: { value: 0.16 }, aspect: { value: 1.6 } }, shared.tone));
  let packed = false;
  try { packed = renderer.extensions.has('EXT_color_buffer_float'); } catch (_) { packed = false; }
  const flat = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  let main = null, blooms = [], aoA = null, aoB = null, w = 0, h = 0;
  function free() {
    if (main) { if (main.depthTexture) main.depthTexture.dispose(); main.dispose(); main = null; }
    blooms.forEach((r) => r.dispose()); blooms = [];
    if (aoA) { aoA.dispose(); aoB.dispose(); aoA = aoB = null; }
  }
  function setSize(nw, nh) {
    if (nw === w && nh === h && main) return;
    w = nw; h = nh; free();
    main = new THREE.WebGLRenderTarget(w, h, { type: packed ? THREE.UnsignedInt101111Type : THREE.HalfFloatType, format: packed ? THREE.RGBFormat : THREE.RGBAFormat, samples: cfg.msaa, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    if (cfg.ao) {
      main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
      const aw = Math.ceil(w / 2), ah = Math.ceil(h / 2);
      aoA = new THREE.WebGLRenderTarget(aw, ah, flat); aoB = new THREE.WebGLRenderTarget(aw, ah, flat);
    }
    let bw = Math.ceil(w / 2), bh = Math.ceil(h / 2);
    for (let i = 0; i < cfg.levels; i++) { blooms.push(new THREE.WebGLRenderTarget(bw, bh, flat)); bw = Math.max(2, Math.ceil(bw / 2)); bh = Math.max(2, Math.ceil(bh / 2)); }
  }
  function pass(m, t) { quad.material = m; renderer.setRenderTarget(t); renderer.render(scene, cam); }
  function finishFrame(camera) {
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    if (cfg.ao) {
      const e = camera.projectionMatrix.elements;
      ao.uniforms.tDepth.value = main.depthTexture; ao.uniforms.proj.value.set(1 / e[0], 1 / e[5], camera.near, camera.far); ao.uniforms.size.value.set(aoA.width, aoA.height);
      pass(ao, aoA); blur.uniforms.tAo.value = aoA.texture; blur.uniforms.size.value.set(aoA.width, aoA.height); pass(blur, aoB);
      comp.uniforms.tAo.value = aoB.texture; comp.uniforms.ao.value = 0.85;
    }
    pre.uniforms.src.value = main.texture; pre.uniforms.texel.value.set(1 / w, 1 / h); pre.uniforms.threshold.value = cfg.threshold / shared.tone.uGrade.value.x; pass(pre, blooms[0]);
    for (let i = 1; i < blooms.length; i++) { down.uniforms.src.value = blooms[i - 1].texture; down.uniforms.texel.value.set(1 / blooms[i - 1].width, 1 / blooms[i - 1].height); pass(down, blooms[i]); }
    for (let i = blooms.length - 1; i > 0; i--) { up.uniforms.src.value = blooms[i].texture; up.uniforms.texel.value.set(1 / blooms[i].width, 1 / blooms[i].height); pass(up, blooms[i - 1]); }
    comp.uniforms.src.value = main.texture; comp.uniforms.tBloom.value = blooms[0].texture; comp.uniforms.texel.value.set(1 / w, 1 / h); comp.uniforms.aspect.value = w / h;
    pass(comp, null);
    renderer.autoClear = auto;
  }
  return { setSize, finishFrame, get target() { return main; }, dispose() { free(); [pre, down, up, ao, blur, comp].forEach((m) => m.dispose()); tri.dispose(); } };
}
