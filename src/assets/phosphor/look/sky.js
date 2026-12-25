import * as THREE from 'three';
import { COMMON, TONE } from './glsl.js';

export function createSky(shared, imgs, info, sunSize) {
  const direct = shared.tier === 0;
  const mat = new THREE.ShaderMaterial({
    name: 'real-sky', defines: direct ? { DIRECT: '' } : {},
    uniforms: Object.assign({}, shared.uniforms, { t0: { value: imgs[0] }, t1: { value: imgs[1] }, uScale: { value: info.scale }, uDisc: { value: sunSize } }),
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: COMMON + (direct ? TONE : '') + `
uniform sampler2D t0; uniform sampler2D t1; uniform float uScale; uniform float uDisc;
varying vec3 vD;
void main() {
  vec3 d = normalize(vD);
  float u = atan(d.x, -d.z) * 0.15915494 + 0.5;
  float v = clamp(asin(clamp(d.y, -1.0, 1.0)) * 0.63661977, 0.0006, 0.999);
  float s = u * 2.0;
  vec2 a = vec2(clamp(s, 0.00025, 0.99975), v), b = vec2(clamp(s - 1.0, 0.00025, 0.99975), v);
  vec3 e = s < 1.0 ? textureLod(t0, a, 0.0).rgb : textureLod(t1, b, 0.0).rgb;
  e = min(pow(e, vec3(2.2)), vec3(0.97));
  vec3 c = e * uScale / (1.0 - e) ;
  float cd = dot(d, uSunDir);
  float ang = acos(clamp(cd, -1.0, 1.0));
  float disc = 1.0 - smoothstep(0.0043, 0.0056, ang);
  c += uSunE * (disc * 60.0 + 1.6 * exp(-ang * 95.0) + 0.16 * exp(-ang * 16.0)) * uDisc * step(0.0, d.y);
  c = mix(fogColor(d), c, smoothstep(-0.004, 0.05, d.y));
#ifdef DIRECT
  c = finish(c, gl_FragCoord.xy);
#endif
  gl_FragColor = vec4(c, 1.0);
}`, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth, toneMapped: false, fog: false
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 50;
  return mesh;
}

export function createHills(shared, look) {
  const seg = 420, rings = 7, pos = [], idx = [], H = look.hills;
  const n1 = (x, s) => { const i = Math.floor(x), f = x - i, h = (k) => { const v = Math.sin((((k % s) + s) % s) * 91.7 + s * 13.1) * 43758.5453; return v - Math.floor(v); }, u = f * f * (3 - 2 * f); return h(i) * (1 - u) + h(i + 1) * u; };
  const amp = H.amp, mesa = (e) => { const s = 95, q = e / s, i = Math.floor(q), f = q - i; return (i + Math.min(1, Math.max(0, (f - 0.62) / 0.2))) * s + f * 14; };
  const ridge = (a) => { let v = 0, k = 1, t = 0; for (const s of [7, 16, 37, 83, 190, 420]) { v += Math.abs(n1(a * s, s) * 2 - 1) * k; t += k; k *= 0.52; } return Math.pow(1 - v / t, 2.2); };
  for (let r = 0; r <= rings; r++) for (let i = 0; i <= seg; i++) {
    const a = i / seg, t = r / rings, R = 2600 + 2600 * t, e0 = ridge(a) * 620 * amp * Math.pow(t, 0.8), e = (H.step ? mesa(e0 * 1.15) : e0) + (n1(a * 190 + r * 7, 190) - 0.5) * (H.step ? 14 : 50) * t * amp;
    pos.push(Math.sin(a * Math.PI * 2) * R, e - 30, Math.cos(a * Math.PI * 2) * R);
  }
  for (let r = 0; r < rings; r++) for (let i = 0; i < seg; i++) { const a = r * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const direct = shared.tier === 0;
  const m = new THREE.ShaderMaterial({
    name: 'real-hills', defines: direct ? { DIRECT: '' } : {}, uniforms: Object.assign({}, shared.uniforms, { uHa: { value: new THREE.Vector3(...H.a) }, uHb: { value: new THREE.Vector3(...H.b) }, uHaze: { value: H.haze } }),
    vertexShader: 'varying vec3 vP; varying vec3 vN; void main() { vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: COMMON + (direct ? TONE : '') + `
varying vec3 vP; varying vec3 vN; uniform vec3 uHa; uniform vec3 uHb; uniform float uHaze;
void main() {
  vec3 n = normalize(vN); if (n.y < 0.0) n = -n;
  vec4 a = texture2D(tNoise, vP.xz * 0.0011), b = texture2D(tNoise, vP.xz * 0.006 + vP.y * 0.004);
  vec3 alb = mix(uHa, uHb, smoothstep(0.42, 0.66, a.r * 0.6 + b.g * 0.4 + (1.0 - n.y) * 0.5));
  vec3 c = alb / PI * (irrSH(n) + uSunE * max(dot(n, uSunDir), 0.0)) * (0.7 + 0.6 * b.r);
  vec3 v = normalize(vP - cameraPosition);
  c = mix(c, fogColor(v), 0.62 + uHaze + 0.2 * smoothstep(2600.0, 5200.0, length(vP.xz)) + 0.14 * (1.0 - smoothstep(0.0, 160.0, vP.y)));
#ifdef DIRECT
  c = finish(c, gl_FragCoord.xy);
#endif
  gl_FragColor = vec4(c, 1.0);
}`, side: THREE.DoubleSide, toneMapped: false, fog: false
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}
