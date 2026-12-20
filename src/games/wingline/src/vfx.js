import * as THREE from 'three';
import * as seasonMod from './season.js';
import * as streaksMod from './streaks.js';
import * as waterMod from './water.js';

const TIERS = [
  { off: true, near: 0, far: 0, per: 0, chips: 0, wisps: 0, plume: 0, drift: false, soft: false },
  { near: 900, far: 360, per: 18, chips: 18, wisps: 36, plume: 44, drift: true, soft: true },
  { near: 1400, far: 600, per: 26, chips: 28, wisps: 64, plume: 72, drift: true, soft: true }
];
const MAXB = 16;
const MAXF = 2;
const MAXE = 5;
const NEAR_BOX = 11;
const FAR_BOX = 46;
const SOFT_SCALE = 0.5;
const SUN_FALLBACK = new THREE.Vector3(0.52, 0.7, 0.49).normalize();
const K_ROCK = 0, K_MEADOW = 1, K_SNOW = 2, K_TREE = 3, K_WATER = 4, K_POLLEN = 5;
const LIFE = [2.6, 2.4, 2.8, 2.6, 1.3, 4.5];
const SEASON_ORDER = ['summer', 'autumn', 'winter', 'spring'];
const VFX_KEYS = ['pollen', 'seeds', 'leaves', 'snowfall', 'spindrift', 'diamondDust', 'sprucePollen', 'snowLoad'];
const VFX_DEFAULT = {
  summer: { pollen: 0.5, seeds: 0.4, leaves: 0, snowfall: 0, spindrift: 0, diamondDust: 0, sprucePollen: 0, snowLoad: 0 },
  autumn: { pollen: 0, seeds: 0.1, leaves: 1, snowfall: 0, spindrift: 0.2, diamondDust: 0, sprucePollen: 0, snowLoad: 0.15 },
  winter: { pollen: 0, seeds: 0, leaves: 0, snowfall: 0, spindrift: 1, diamondDust: 0.3, sprucePollen: 0, snowLoad: 1 },
  spring: { pollen: 0.3, seeds: 0.8, leaves: 0, snowfall: 0, spindrift: 0, diamondDust: 0, sprucePollen: 0.6, snowLoad: 0 }
};
const NM_STEPS = [2, 3.5, 5, 7, 9];
const SNOW_DUST = [0.72, 0.76, 0.82];
const SNOW_CHIP = [0.88, 0.91, 0.97];
const NO_DUST = new Set(['cable', 'wire', 'cabin', 'train', 'chair', 'gondola', 'pylon']);
const WISP_BAND = [[1950, 2750, 0], [1060, 1380, 0.6], [1600, 2400, 0.25], [1750, 2600, 0.45]];

const COMMON = `
uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
vec4 rnd4(uint id) {
  uint a = pcg(id);
  uint b = pcg(a ^ 0x68bc21ebu);
  uint c = pcg(b ^ 0x02e5be93u);
  uint d = pcg(c ^ 0x967a889bu);
  return vec4(uvec4(a, b, c, d) >> 8u) / 16777215.0;
}
float fogExt(float dist, float y) {
  float h = max(0.5 * (cameraPosition.y + y) - uFogHeight, 0.0);
  return max(exp(-uFogDensity * dist * exp(-0.00045 * h)), 0.06);
}
`;

const BURST_UNI = `
uniform float uTime;
uniform vec3 uWind;
uniform vec2 uRes;
uniform vec3 uCamVel;
uniform float uShutter;
uniform vec4 uB0[${MAXB}];
uniform vec4 uB1[${MAXB}];
uniform vec4 uB2[${MAXB}];
uniform vec4 uB3[${MAXB}];
uniform vec4 uB4[${MAXB}];
uniform vec4 uB5[${MAXB}];
uniform vec4 uB6[${MAXB}];
`;

const LIGHT_UNI = `
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSky;
uniform float uSunVis;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uFogHeight;
`;

const DOT_VARY = `
varying vec2 vQ;
varying float vLen;
varying float vR;
varying vec3 vCol;
varying float vA;
varying float vKind;
`;

const FIELD_VERT = `
uniform float uTime;
uniform vec3 uWind;
uniform vec3 uWindOff;
uniform vec3 uCamVel;
uniform vec2 uBox;
uniform int uNearN;
uniform vec2 uRes;
uniform float uShutter;
uniform vec4 uSN0;
uniform vec4 uSN1;
uniform vec4 uSF0;
uniform vec4 uSF1;
uniform vec4 uD0;
uniform vec4 uD1;
${LIGHT_UNI}
${DOT_VARY}
${COMMON}
float pickKind(vec4 s0, vec4 s1, float x) {
  float c = s0.x; if (x < c) return 0.0;
  c += s0.y; if (x < c) return 1.0;
  c += s0.z; if (x < c) return 2.0;
  c += s0.w; if (x < c) return 3.0;
  c += s1.x; if (x < c) return 4.0;
  c += s1.y; if (x < c) return 5.0;
  return 6.0;
}
float densOf(float k) {
  if (k < 0.5) return uD0.x;
  if (k < 1.5) return uD0.y;
  if (k < 2.5) return uD0.z;
  if (k < 3.5) return uD0.w;
  if (k < 4.5) return uD1.x;
  if (k < 5.5) return uD1.y;
  return uD1.z;
}
vec3 leafColor(float r) {
  return r < 0.34 ? vec3(0.62, 0.36, 0.035) : r < 0.58 ? vec3(0.55, 0.16, 0.03) : r < 0.8 ? vec3(0.27, 0.13, 0.04) : vec3(0.7, 0.5, 0.09);
}
void cull() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vQ = vec2(0.0); vLen = 0.0; vR = 1.0; vCol = vec3(0.0); vKind = 0.0; }
void main() {
  int id = gl_InstanceID;
  bool far = id >= uNearN;
  vec4 r0 = rnd4(uint(id) * 2u + 11u);
  vec4 r1 = rnd4(uint(id) * 2u + 12u);
  float kind = far ? pickKind(uSF0, uSF1, r0.w) : pickKind(uSN0, uSN1, r0.w);
  float show = smoothstep(r1.w, r1.w + 0.12, densOf(kind) * 1.12);
  if (!(show > 0.0)) { cull(); return; }
  float sz = 0.006; float fall = 0.0; float wob = 0.2; float trans = 0.5; float baseA = 0.4; float ws = 1.0;
  vec3 alb = vec3(0.8);
  if (kind < 0.5) { sz = mix(0.004, 0.009, r1.x); fall = 0.02; wob = 0.25; alb = vec3(0.7, 0.66, 0.58); trans = 0.7; baseA = 0.36; }
  else if (kind < 1.5) { sz = mix(0.006, 0.015, r1.x); fall = 0.25; wob = 0.08; alb = r1.z > 0.7 ? vec3(0.5, 0.46, 0.4) : vec3(0.12, 0.1, 0.08); trans = 0.05; baseA = 0.72; }
  else if (kind < 2.5) { sz = mix(0.006, 0.013, r1.x); fall = mix(0.7, 1.45, r1.y); wob = 0.32; alb = vec3(0.88, 0.9, 0.95); trans = 0.55; baseA = 0.85; }
  else if (kind < 3.5) { sz = mix(0.0025, 0.005, r1.x); fall = mix(-0.05, 0.08, r1.y); wob = 0.45; alb = vec3(0.95, 0.83, 0.42); trans = 1.1; baseA = 0.55; }
  else if (kind < 4.5) { sz = mix(0.008, 0.016, r1.x); fall = mix(0.06, 0.22, r1.y); wob = 0.55; alb = vec3(0.9, 0.9, 0.86); trans = 1.5; baseA = 0.5; }
  else if (kind < 5.5) { sz = mix(0.022, 0.042, r1.x); fall = mix(0.9, 1.7, r1.y); wob = 0.85; alb = leafColor(r1.z); trans = 1.0; baseA = 0.95; ws = 0.8; }
  else { sz = mix(0.002, 0.0035, r1.x); fall = 0.05; wob = 0.12; alb = vec3(0.92, 0.95, 1.0); trans = 1.3; baseA = 0.55; ws = 0.6; }
  float B = far ? uBox.y : uBox.x;
  if (far) { sz *= 2.4; baseA *= 0.8; }
  vec3 pvel = uWind * ws - vec3(0.0, fall, 0.0);
  vec3 rel = mod(r0.xyz * 2.0 * B + uWindOff * ws - vec3(0.0, fall * uTime, 0.0) - cameraPosition + B, 2.0 * B) - B;
  float ph = r1.y * 6.2832;
  float wf = 0.45 + r1.z * 1.1;
  rel += vec3(sin(uTime * wf + ph), 0.35 * sin(uTime * wf * 1.37 + ph * 1.9), cos(uTime * wf * 0.83 + ph * 2.7)) * wob;
  float dist = length(rel);
  float edge = 1.0 - smoothstep(0.62 * B, 0.97 * B, dist);
  float nearF = far ? smoothstep(2.5, 7.0, dist) : smoothstep(0.22, 0.85, dist);
  mat3 R = mat3(viewMatrix);
  vec3 vp = R * rel;
  if (!(vp.z < -0.15) || !(edge * nearF > 0.0)) { cull(); return; }
  vec4 ch = projectionMatrix * vec4(vp, 1.0);
  vec3 relVel = pvel - uCamVel;
  vec4 ct = projectionMatrix * vec4(R * (rel - relVel * (uShutter * 0.125)), 1.0);
  vec2 sh = ch.xy / ch.w;
  vec2 dpx = ct.w > 0.05 ? (ct.xy / ct.w - sh) * 4.0 * uRes : vec2(0.0);
  float ppm = projectionMatrix[1][1] / ch.w * uRes.y * 0.5;
  float rpx = sz * ppm;
  bool leaf = kind > 4.5 && kind < 5.5;
  float cap = uRes.y * (leaf ? 0.02 : kind > 1.5 && kind < 2.5 ? 0.003 : kind > 3.5 && kind < 4.5 ? 0.0022 : 0.0014);
  float a = baseA * edge * nearF * show;
  if (rpx > cap) { a *= cap / rpx; rpx = cap; }
  if (rpx < 0.7) { a *= rpx * rpx / 0.49; rpx = 0.7; }
  float dl = length(dpx);
  float len = leaf ? 0.0 : min(dl, uRes.y * 0.07);
  a *= max(0.3, (2.0 * rpx) / (2.0 * rpx + 0.6 * len));
  vec3 wp = cameraPosition + rel;
  if (kind > 1.5 && kind < 2.5) {
    float pt = sin(wp.x * 0.021 + uTime * 0.13) * sin(wp.z * 0.017 - uTime * 0.11) * sin(wp.y * 0.031 + 1.3);
    a *= mix(1.0, smoothstep(-0.7, 0.75, pt), 0.6);
  }
  vec2 off;
  float fl = 1.0;
  if (leaf) {
    float spin = r1.z * 6.2832 + uTime * (1.2 + 2.2 * r1.w) * (r1.y > 0.5 ? 1.0 : -1.0);
    fl = 0.2 + 0.8 * abs(cos(uTime * (1.8 + 2.6 * r1.x) + ph));
    vec2 q = vec2(position.x * 2.0 - 1.0, position.y);
    vec2 cs = vec2(cos(spin), sin(spin));
    vec2 lq = vec2(q.x * rpx, q.y * rpx * fl);
    off = vec2(cs.x * lq.x - cs.y * lq.y, cs.y * lq.x + cs.x * lq.y);
    vQ = q;
    vLen = 0.0;
    vR = 1.0;
  } else {
    vec2 ax = dl > 1e-3 ? dpx / dl : vec2(1.0, 0.0);
    vec2 nx = vec2(-ax.y, ax.x);
    float along = mix(-rpx, len + rpx, position.x);
    off = ax * along + nx * (position.y * rpx);
    vQ = vec2(along, position.y * rpx);
    vLen = len;
    vR = rpx;
  }
  gl_Position = vec4((sh + off * 2.0 / uRes) * ch.w, ch.z, ch.w);
  vec3 V = rel / dist;
  float mu = dot(V, uSunDir);
  float fwd = pow(max(mu, 0.0), 6.0);
  vec3 sunL = uSunCol * uSunVis;
  float diff = leaf ? 0.3 + 0.6 * fl : 0.55;
  vec3 col = alb * (uSky * 0.8 + sunL * (diff + trans * fwd * 1.6));
  if (kind > 5.5) {
    float g = pow(max(sin(uTime * (2.0 + 4.0 * r1.w) + r1.z * 40.0), 0.0), 30.0);
    col += uSunCol * max(uSunVis, 0.35) * g * (0.3 + 2.0 * fwd);
    a *= 0.35 + 0.65 * g;
  }
  float ext = fogExt(dist, wp.y);
  vCol = col * ext + uFogColor * (1.0 - ext);
  vA = a;
  vKind = leaf ? 5.0 : 0.0;
}`;

const DOT_FRAG = `
${DOT_VARY}
void main() {
  float a;
  vec3 col = vCol;
  if (vKind > 4.5) {
    vec2 q = vQ;
    float w = 0.46 * pow(max(1.0 - q.x * q.x, 0.0), 0.65) * (1.0 + 0.2 * q.x);
    a = 1.0 - smoothstep(-0.12, 0.02, abs(q.y) - w);
    float stem = (1.0 - smoothstep(0.02, 0.08, abs(q.y))) * step(q.x, -0.75);
    a = max(a, stem);
    col *= 0.8 + 0.2 * smoothstep(0.0, 0.1, abs(q.y));
  } else {
    float d = length(vec2(vQ.x - clamp(vQ.x, 0.0, vLen), vQ.y)) / vR;
    a = 1.0 - smoothstep(0.3, 1.0, d);
  }
  a *= vA;
  if (!(a >= 0.004) || !(dot(col, vec3(1.0)) < 1.0e4)) discard;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const CHIP_VERT = `
uniform int uPerC;
${BURST_UNI}
${LIGHT_UNI}
${DOT_VARY}
${COMMON}
void cull() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vQ = vec2(0.0); vLen = 0.0; vR = 1.0; vCol = vec3(0.0); vKind = 0.0; }
void main() {
  int id = gl_InstanceID;
  int b = id / uPerC;
  int j = id - b * uPerC;
  vec4 B0 = uB0[b]; vec4 B1 = uB1[b]; vec4 B2 = uB2[b]; vec4 B3 = uB3[b]; vec4 B4 = uB4[b]; vec4 B5 = uB5[b]; vec4 B6 = uB6[b];
  float fj = (float(j) + 0.5) / float(uPerC);
  vec4 r = rnd4(uint(id) * 5u + uint(B4.z * 4096.0) * 173u + 9u);
  float kind = B3.w;
  float st = B1.w;
  float slide = B2.w;
  float age = uTime - B0.w - r.x * slide * 0.035;
  float life = (kind > 3.5 ? 1.1 : kind < 0.5 ? 1.5 : 2.0) * (0.5 + 0.7 * r.z) * (0.7 + 0.5 * st);
  if (fj > B5.w || age <= 0.0 || age >= life) { cull(); return; }
  vec3 n = B1.xyz;
  vec3 t = B2.xyz;
  vec3 bb = cross(n, t);
  float ang = r.y * 6.2832;
  float rr = sqrt(r.z);
  vec3 radial = t * cos(ang) + bb * sin(ang);
  vec3 p0 = B0.xyz + t * (slide * r.x) + radial * rr * (0.25 + 0.5 * st) + n * 0.06;
  float sp = (1.6 + 8.0 * st) * (0.35 + 0.65 * r.w);
  float upk = 0.5 + 0.8 * r.y;
  float k = 0.4; float sz = mix(0.012, 0.035, r.w); float aspect = 0.7; float spin = 6.0;
  if (kind > 0.5 && kind < 1.5) { k = 3.2; sz = mix(0.018, 0.04, r.w); aspect = 0.16; spin = 9.0; }
  else if (kind > 1.5 && kind < 2.5) { k = 1.6; sz = mix(0.02, 0.05, r.w); aspect = 1.0; sp *= 0.8; }
  else if (kind > 2.5 && kind < 3.5) { k = 4.0; sz = mix(0.014, 0.03, r.w); aspect = 0.12; spin = 11.0; upk = 0.15 + 0.4 * r.y; sp *= 0.5; }
  else if (kind > 4.5) { k = 2.2; sz = mix(0.005, 0.012, r.w); aspect = 1.0; sp *= 0.5; upk = 0.2 * (r.y - 0.5); }
  else if (kind > 3.5) { k = 0.9; sz = mix(0.007, 0.018, r.w); aspect = 1.0; sp *= 1.3; upk += 0.6; }
  vec3 v0 = (radial * rr * 0.9 + t * (0.35 + 0.5 * r.y)) * sp + n * sp * upk + t * (B6.y * (0.6 + 0.4 * r.x));
  vec3 vT = (kind > 4.5 ? vec3(0.0) : vec3(0.0, -9.81 / k, 0.0)) + uWind;
  float ek = exp(-k * age);
  vec3 p = p0 + vT * age + (v0 - vT) * (1.0 - ek) / k;
  vec3 v = vT + (v0 - vT) * ek;
  float pd = dot(n, p - B0.xyz);
  if (pd < 0.0) { p -= n * pd; v = vec3(0.0); }
  float a = (1.0 - smoothstep(0.55 * life, life, age)) * smoothstep(0.0, 0.03, age);
  vec3 rel = p - cameraPosition;
  float dist = length(rel);
  a *= smoothstep(0.3, 1.0, dist) * (1.0 - smoothstep(160.0, 260.0, dist));
  mat3 R = mat3(viewMatrix);
  vec3 vp = R * rel;
  if (!(vp.z < -0.2) || !(a > 0.0)) { cull(); return; }
  vec4 ch = projectionMatrix * vec4(vp, 1.0);
  vec4 ct = projectionMatrix * vec4(R * (rel - (v - uCamVel) * (uShutter * 0.125)), 1.0);
  vec2 sh = ch.xy / ch.w;
  vec2 dpx = ct.w > 0.05 ? (ct.xy / ct.w - sh) * 4.0 * uRes : vec2(0.0);
  float ppm = projectionMatrix[1][1] / ch.w * uRes.y * 0.5;
  float rpx = sz * ppm * mix(1.0, 0.45, 1.0 - aspect);
  float cap = uRes.y * 0.006;
  if (rpx > cap) { a *= cap / rpx; rpx = cap; }
  if (rpx < 0.6) { a *= rpx * rpx / 0.36; rpx = 0.6; }
  float tum = age * spin * (0.6 + 0.8 * r.x) + ang;
  vec2 sax = vec2(cos(tum * 0.7 + r.z * 6.0), sin(tum * 0.7 + r.z * 6.0));
  float slen = sz * ppm * (1.0 / max(aspect, 0.12) - 1.0) * abs(cos(tum)) * 0.6;
  float dl = length(dpx);
  vec2 ax = dl > slen && dl > 1e-3 ? dpx / dl : sax;
  float len = min(max(dl, slen), uRes.y * 0.05);
  a *= (2.0 * rpx + slen) / (2.0 * rpx + 0.7 * len + slen);
  vec2 nx = vec2(-ax.y, ax.x);
  float along = mix(-rpx, len + rpx, position.x);
  vec2 off = ax * along + nx * (position.y * rpx);
  gl_Position = vec4((sh + off * 2.0 / uRes) * ch.w, ch.z, ch.w);
  vQ = vec2(along, position.y * rpx);
  vLen = len;
  vR = rpx;
  float flick = 0.55 + 0.45 * abs(sin(tum));
  float mu = dot(rel / dist, uSunDir);
  float fwd = pow(max(mu, 0.0), 6.0) * (kind > 1.5 ? 1.2 : 0.2);
  vec3 col = B5.rgb * (uSky * 0.75 + uSunCol * B4.x * (0.6 * flick + fwd));
  float ext = fogExt(dist, p.y);
  vCol = col * ext + uFogColor * (1.0 - ext);
  vA = a * (kind > 3.5 ? 0.7 : 0.95);
  vKind = 0.0;
}`;

const SPRITE_VARY = `
varying vec2 vUv;
varying vec2 vLoc;
varying vec3 vAlb;
varying float vA;
varying float vViewZ;
varying float vSoft;
varying float vPlane;
varying float vSunVis;
varying float vFwd;
`;

const SPRITE_CULL = `void cull() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vUv = vec2(0.0); vLoc = vec2(0.0); vAlb = vec3(0.0); vViewZ = 1.0; vSoft = 1.0; vPlane = 1.0; vSunVis = 1.0; vFwd = 0.0; }`;

const PUFF_VERT = `
uniform int uPer;
uniform vec3 uFocus;
uniform float uFogDensity;
uniform float uFogHeight;
${BURST_UNI}
${SPRITE_VARY}
${COMMON}
${SPRITE_CULL}
void main() {
  int id = gl_InstanceID;
  int b = id / uPer;
  int j = id - b * uPer;
  vec4 B0 = uB0[b]; vec4 B1 = uB1[b]; vec4 B2 = uB2[b]; vec4 B3 = uB3[b]; vec4 B4 = uB4[b]; vec4 B6 = uB6[b];
  float fj = (float(j) + 0.5) / float(uPer);
  vec4 r = rnd4(uint(id) * 7u + uint(B4.z * 4096.0) * 131u + 3u);
  float kind = B3.w;
  float st = B1.w;
  float slide = B2.w;
  float age = uTime - B0.w - r.x * slide * 0.035;
  float life = B4.w * (0.7 + 0.6 * r.z);
  if (fj > B4.y || age <= 0.0 || age >= life) { cull(); return; }
  vec3 n = B1.xyz;
  vec3 t = B2.xyz;
  vec3 bb = cross(n, t);
  float ang = r.y * 6.2832;
  float rr = sqrt(r.z);
  vec3 radial = t * cos(ang) + bb * sin(ang);
  vec3 p0 = B0.xyz + t * (slide * r.x) + radial * rr * (0.3 + 0.8 * st) + n * (0.1 + 0.3 * r.w);
  float sp = 1.0 + 4.2 * st;
  float up = 0.3 + 0.5 * r.y; float k = 2.6; float buoy = 0.16; float settle = 0.05; float sizeK = 1.0; float aK = 1.0; float fwd = 0.25; float tall = 0.0;
  if (kind > 1.5 && kind < 2.5) { sp *= 1.2; up += 0.25; k = 1.8; buoy = 0.02; settle = 0.14; sizeK = 1.15; fwd = 1.1; aK = 0.7; }
  else if (kind > 2.5 && kind < 3.5) { sp *= 0.3; up = -0.2; k = 1.2; buoy = -0.9; settle = 0.05; sizeK = 0.85; aK = 0.6; fwd = 0.8; tall = 1.0; p0 -= n * (r.x * 2.6); }
  else if (kind > 3.5 && kind < 4.5) { sp *= 1.3; up += 0.5; k = 2.4; buoy = -0.3; settle = 0.35; sizeK = 0.85; fwd = 1.4; aK = 0.75; }
  else if (kind > 4.5) { sp *= 0.35; up = 0.1; k = 1.0; buoy = 0.05; settle = 0.0; sizeK = 1.4; fwd = 0.7; aK = 0.6; }
  else if (kind < 0.5) { sp *= 0.9; sizeK = 0.9; }
  vec3 v0 = (radial * rr * 0.8 + t * (0.2 + 0.6 * r.w)) * sp + n * sp * up + t * (B6.y * (0.5 + 0.5 * r.x));
  float e = (1.0 - exp(-k * age)) / k;
  vec3 p = p0 + v0 * e + uWind * age * 0.7 + vec3(0.0, buoy * age - settle * age * age, 0.0);
  float size = (0.28 + 0.5 * st) * sizeK * B6.x * (0.45 + 1.1 * sqrt(age) + 0.22 * age) * (0.75 + 0.5 * r.w);
  float a = pow(1.0 - age / life, 1.5) * smoothstep(0.0, 0.07, age) * (0.6 + 0.4 * r.w) * aK * B6.z * (0.6 + 0.4 * st);
  vec3 rel = p - cameraPosition;
  float dist = length(rel);
  a *= smoothstep(0.7, 2.6, dist);
  vec3 fc = uFocus - cameraPosition;
  float fd = max(length(fc), 1e-3);
  vec3 fdir = fc / fd;
  float al = dot(rel, fdir);
  float perp = length(rel - fdir * al);
  float inFront = (1.0 - smoothstep(fd - 1.5, fd + 0.3, al)) * step(0.0, al);
  a *= mix(1.0, 0.3 + 0.7 * smoothstep(0.3 + 0.3 * size, 0.8 + 0.7 * size, perp), inFront);
  mat3 R = mat3(viewMatrix);
  vec3 vp = R * rel;
  if (!(vp.z < -0.3) || !(a > 0.002)) { cull(); return; }
  float ppm = projectionMatrix[1][1] / -vp.z * uRes.y * 0.5;
  a *= 1.0 - smoothstep(0.2, 0.5, size * ppm / uRes.y);
  float rot = tall > 0.5 ? (r.x - 0.5) * 0.3 : ang + age * (0.25 + 0.45 * r.x) * (r.y > 0.5 ? 1.0 : -1.0);
  vec2 q = position.xy;
  vec2 qs = tall > 0.5 ? q * vec2(0.6, 1.5) : q;
  vec2 cs = vec2(cos(rot), sin(rot));
  vec2 rq = vec2(cs.x * qs.x - cs.y * qs.y, cs.y * qs.x + cs.x * qs.y);
  vec3 cv = vp + vec3(rq * size, 0.0);
  gl_Position = projectionMatrix * vec4(cv, 1.0);
  vUv = tall > 0.5 ? (vec2(2.0 + floor(r.w * 1.999), 0.0) + q * 0.48 + 0.5) / vec2(4.0, 2.0) : (vec2(floor(r.w * 3.999), 1.0) + q * 0.48 + 0.5) / vec2(4.0, 2.0);
  vLoc = rq;
  float ext = fogExt(dist, p.y);
  vAlb = B3.rgb;
  vA = a * ext;
  vViewZ = -vp.z;
  vSoft = max(0.35, size * 0.8);
  vec3 cw = cameraPosition + transpose(R) * cv;
  vPlane = kind > 2.5 && kind < 3.5 || kind > 4.5 ? 10.0 : dot(n, cw - B0.xyz) / max(0.3, size * 0.7);
  vSunVis = B4.x;
  vFwd = fwd;
}`;

const SPRITE_FRAG = `
uniform sampler2D uAtlas;
uniform vec3 uSunView;
uniform vec3 uSunCol;
uniform vec3 uSky;
uniform float uMode;
#ifdef SOFT
uniform sampler2D uDepth;
uniform vec2 uRtSize;
uniform vec2 uDepthScale;
uniform float uNear;
uniform float uFar;
#endif
${SPRITE_VARY}
void main() {
  vec4 t = texture2D(uAtlas, vUv);
  float a = t.r * vA;
  if (!(a >= 0.003)) discard;
#ifdef SOFT
  vec2 suv = gl_FragCoord.xy / uRtSize * uDepthScale;
  vec2 dts = 0.5 / vec2(textureSize(uDepth, 0));
  float d = min(min(texture2D(uDepth, suv + vec2(-dts.x, -dts.y)).r, texture2D(uDepth, suv + vec2(dts.x, -dts.y)).r), min(texture2D(uDepth, suv + vec2(-dts.x, dts.y)).r, texture2D(uDepth, suv + vec2(dts.x, dts.y)).r));
  float z = d * 2.0 - 1.0;
  float sz = 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
  a *= clamp((sz - vViewZ) / vSoft, 0.0, 1.0);
#else
  a *= clamp(vPlane, 0.0, 1.0);
#endif
  if (!(a >= 0.003)) discard;
  vec3 col;
  if (uMode < 0.5) {
    vec3 nrm = normalize(vec3(vLoc, 0.75));
    float diff = 0.5 + 0.5 * dot(nrm, uSunView);
    float fwd = pow(max(-uSunView.z, 0.0), 6.0) * vFwd;
    col = vAlb * (uSky * 0.7 + uSunCol * vSunVis * ((0.15 + 0.85 * diff) * mix(0.55, 1.0, t.g) + fwd));
  } else {
    col = vAlb * mix(0.72, 1.05, t.g);
  }
  if (!(dot(col, vec3(1.0)) < 1.0e4)) discard;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const WISP_VERT = `
uniform float uTime;
uniform vec3 uWind;
uniform vec2 uRes;
uniform vec3 uBoxW;
uniform vec3 uWindOff;
uniform vec2 uBand;
uniform float uWispA;
uniform vec3 uCamVel;
${LIGHT_UNI}
${SPRITE_VARY}
${COMMON}
${SPRITE_CULL}
void main() {
  int id = gl_InstanceID;
  vec4 r0 = rnd4(uint(id) * 3u + 101u);
  vec4 r1 = rnd4(uint(id) * 3u + 102u);
  vec3 B = uBoxW;
  vec3 rel = mod(r0.xyz * 2.0 * B + uWindOff * 1.6 - cameraPosition + B, 2.0 * B) - B;
  vec3 wp = cameraPosition + rel;
  float band = smoothstep(uBand.x, uBand.x + 60.0, wp.y) * (1.0 - smoothstep(uBand.y - 80.0, uBand.y, wp.y));
  float edge = 1.0 - smoothstep(0.55, 0.95, length(rel / B));
  float L = mix(6.0, 18.0, r1.x);
  float T = L * mix(0.18, 0.4, r1.y);
  vec3 mv = uWind - uCamVel;
  float wa = atan(mv.z, mv.x + 1e-4) + (r1.z - 0.5) * 0.7;
  vec3 A = normalize(vec3(cos(wa), (r1.w - 0.5) * 0.2, sin(wa)));
  float dist = length(rel);
  vec3 view = rel / max(dist, 1e-3);
  vec3 Bx = cross(view, A);
  float bl = length(Bx);
  if (band * edge <= 0.0 || bl < 0.05 || dist < 1.0) { cull(); return; }
  Bx /= bl;
  vec2 q = position.xy;
  vec3 crel = rel + A * (q.x * L * 0.5) + Bx * (q.y * T * 0.5);
  mat3 R = mat3(viewMatrix);
  vec3 vp = R * crel;
  vec3 vc = R * rel;
  if (!(vc.z < -1.5)) { cull(); return; }
  gl_Position = projectionMatrix * vec4(vp, 1.0);
  float a = uWispA * band * edge * (0.45 + 0.55 * r0.w) * smoothstep(0.05, 0.35, bl);
  a *= smoothstep(2.5, 12.0, dist);
  float ppm = projectionMatrix[1][1] / max(-vc.z, 1.0) * uRes.y * 0.5;
  a *= 1.0 - smoothstep(0.35, 0.9, T * ppm / uRes.y);
  float mu = dot(view, uSunDir);
  vec3 col = (uSky * 1.05 + uSunCol * uSunVis * (0.55 + 1.7 * pow(max(mu, 0.0), 5.0))) * 0.9;
  float ext = fogExt(dist, wp.y);
  vAlb = col * ext + uFogColor * (1.0 - ext);
  vA = a;
  float cell = floor(r0.w * 1.999);
  vUv = (vec2(cell, 0.0) + q * 0.48 + 0.5) / vec2(4.0, 2.0);
  vLoc = q;
  vViewZ = -vp.z;
  vSoft = max(1.5, T * 0.45);
  vPlane = 1.0;
  vSunVis = uSunVis;
  vFwd = 0.0;
}`;

const PLUME_VERT = `
uniform float uTime;
uniform vec3 uWind;
uniform vec2 uRes;
uniform int uPerM;
uniform float uMistA;
uniform float uDriftA;
uniform vec4 uFA[${MAXE}];
uniform vec4 uFB[${MAXE}];
${LIGHT_UNI}
${SPRITE_VARY}
${COMMON}
${SPRITE_CULL}
void main() {
  int id = gl_InstanceID;
  int e = id / uPerM;
  vec4 FA = uFA[e];
  vec4 FB = uFB[e];
  if (FB.w < 0.5) { cull(); return; }
  bool drift = FB.w > 1.5;
  vec4 r = rnd4(uint(id) * 13u + 7u);
  float life = drift ? 7.0 + 6.0 * r.x : 5.0 + 5.0 * r.x;
  float age = fract(uTime / life + r.y) * life;
  float u = age / life;
  vec3 dir = vec3(FB.x, 0.0, FB.y);
  vec3 side = vec3(-FB.y, 0.0, FB.x);
  float W = FA.w;
  vec3 p;
  float size;
  float a;
  if (drift) {
    vec3 p0 = FA.xyz + side * ((r.z - 0.5) * W * 0.5) + vec3(0.0, r.w * W * 0.08, 0.0);
    p = p0 + dir * (W * (0.1 + 0.08 * r.w) * age) + vec3(0.0, W * 0.012 * age, 0.0) + side * ((r.z - 0.5) * age * W * 0.015);
    size = W * (0.1 + 0.5 * u) * (0.7 + 0.6 * r.w);
    a = uDriftA * FB.z * pow(sin(3.14159 * u), 1.5) * (0.4 + 0.6 * r.y);
  } else {
    vec3 p0 = FA.xyz + side * ((r.z - 0.5) * W * 0.9) + dir * (W * 0.06) + vec3(0.0, 1.0 + r.w * 3.0, 0.0);
    float sp = 1.5 + 4.0 * r.w;
    p = p0 + dir * (sp * (1.0 - exp(-0.5 * age)) / 0.5) + vec3(0.0, (0.5 + 0.9 * r.x) * age, 0.0) + uWind * (age * 0.8) + side * ((r.z - 0.5) * age * 0.8);
    size = W * (0.14 + 0.36 * u) * (0.75 + 0.5 * r.w);
    a = uMistA * FB.z * pow(sin(3.14159 * u), 1.3) * (0.5 + 0.5 * r.y);
  }
  vec3 rel = p - cameraPosition;
  float dist = length(rel);
  a *= drift ? smoothstep(80.0, 400.0, dist) * (1.0 - smoothstep(10000.0, 13000.0, dist)) : smoothstep(1.5, 14.0, dist) * (1.0 - smoothstep(420.0, 620.0, dist));
  vec3 view = rel / max(dist, 1e-3);
  if (!drift) a *= 1.0 - smoothstep(0.5, 0.8, abs(view.y));
  vec3 A = drift ? dir : vec3(0.0, 1.0, 0.0);
  vec3 Bx = cross(view, A);
  float bl = length(Bx);
  if (a <= 0.002 || bl < 0.05) { cull(); return; }
  Bx /= bl;
  vec2 q = position.xy;
  vec3 crel = drift ? rel + A * (q.x * size * 0.8) + Bx * (q.y * size * 0.32) : rel + Bx * (q.x * size * 0.34) + A * (q.y * size * 1.05 + size * 0.45);
  mat3 R = mat3(viewMatrix);
  vec3 vp = R * crel;
  vec3 vc = R * rel;
  if (!(vc.z < -1.0)) { cull(); return; }
  gl_Position = projectionMatrix * vec4(vp, 1.0);
  float ppm = projectionMatrix[1][1] / max(-vc.z, 1.0) * uRes.y * 0.5;
  a *= 1.0 - smoothstep(0.45, 1.1, size * ppm / uRes.y);
  float mu = dot(view, uSunDir);
  vec3 col = (uSky * 1.0 + uSunCol * (drift ? 1.0 : uSunVis) * (0.5 + 1.6 * pow(max(mu, 0.0), 5.0))) * 0.88;
  float ext = fogExt(dist, p.y);
  vAlb = col * ext + uFogColor * (1.0 - ext);
  vA = a;
  float cell = drift ? floor(r.w * 1.999) : 2.0 + floor(r.w * 1.999);
  vUv = (vec2(cell, 0.0) + q * 0.48 + 0.5) / vec2(4.0, 2.0);
  vLoc = q;
  vViewZ = -vp.z;
  vSoft = drift ? max(4.0, size * 0.3) : max(1.0, size * 0.4);
  vPlane = drift ? 1.0 : (cameraPosition.y + crel.y - FA.y) / max(0.5, size * 0.35);
  vSunVis = uSunVis;
  vFwd = 0.0;
}`;

const BAKE_VERT = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const BAKE_FRAG = `
varying vec2 vUv;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) { s += a * vn(p); p = p * 2.03 + vec2(17.1, 9.7); a *= 0.5; }
  return s;
}
float box(vec2 q) { return 1.0 - smoothstep(0.88, 0.985, max(abs(q.x), abs(q.y))); }
float puff(vec2 q, float s) {
  float r = length(q);
  float n = fbm(q * 2.2 + s * 11.0) - 0.5;
  float m = fbm(q * 5.5 + s * 5.0) - 0.5;
  float d = 1.0 - smoothstep(0.1, 0.92, r + n * 0.85 + m * 0.35);
  d = pow(d, 0.8);
  return d * (1.0 - smoothstep(0.84, 0.98, r));
}
float wisp(vec2 q, float s) {
  float n = fbm(vec2(q.x * 1.8, q.y * 7.0) + s * 7.0) - 0.5;
  float m = fbm(q * vec2(3.0, 13.0) + s * 3.0);
  float d = 1.0 - smoothstep(0.1, 1.0, length(q * vec2(1.0, 2.4)) + n * 0.9);
  return clamp(d * (0.45 + 0.75 * m), 0.0, 1.0) * box(q);
}
float mist(vec2 q, float s) {
  float n = fbm(vec2(q.x * 5.5, q.y * 1.4) + s * 9.0) - 0.5;
  float m = fbm(vec2(q.x * 15.0, q.y * 2.2) + s * 2.0);
  float d = 1.0 - smoothstep(0.15, 1.0, length(q * vec2(1.5, 1.0)) + n * 0.8);
  return clamp(d * (0.45 + 0.75 * m), 0.0, 1.0) * box(q);
}
void main() {
  vec2 g = vUv * vec2(4.0, 2.0);
  vec2 cell = floor(g);
  vec2 q = fract(g) * 2.0 - 1.0;
  float c = cell.x + (1.0 - cell.y) * 4.0;
  float s = c * 0.137 + 0.21;
  vec2 L = vec2(-0.14, 0.14);
  float d, dl;
  if (c < 3.5) { d = puff(q, s); dl = puff(q + L, s); }
  else if (c < 5.5) { d = wisp(q, s); dl = wisp(q + L, s); }
  else { d = mist(q, s); dl = mist(q + L, s); }
  float lit = clamp(0.72 + (d - dl) * 2.6, 0.08, 1.0);
  gl_FragColor = vec4(d, lit, fbm(q * 9.0 + s), 1.0);
}`;

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function val(u, d) { return u && typeof u.value === 'number' && Number.isFinite(u.value) ? u.value : d; }
function fin3(v) { return !!v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z); }
function finC(c) { return !!c && Number.isFinite(c.r) && Number.isFinite(c.g) && Number.isFinite(c.b); }
function lin(c) { return Math.pow(c / 255, 2.2); }

function quad(fieldStyle) {
  const g = new THREE.InstancedBufferGeometry();
  const p = fieldStyle ? [0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0] : [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = 0;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  return g;
}

function seasonTable(name) {
  const P = seasonMod.SEASON_PARAMS && seasonMod.SEASON_PARAMS[name];
  const d = VFX_DEFAULT[name];
  const out = {};
  for (const k of VFX_KEYS) {
    let v = P && P.vfx && typeof P.vfx[k] === 'number' ? P.vfx[k] : d[k];
    if (k === 'snowLoad') v = P && P.trees && typeof P.trees.snowLoad === 'number' ? P.trees.snowLoad : d[k];
    out[k] = v;
  }
  return out;
}

export function createVfx(scene, env, opts = {}) {
  env = env || {};
  const season = seasonMod.seasonUniforms(env);
  const tables = SEASON_ORDER.map(seasonTable);
  const group = new THREE.Group();
  group.name = 'vfx';
  scene.add(group);
  const softScene = new THREE.Scene();
  softScene.name = 'vfx-soft';
  let tierIdx = 1;
  let tier = TIERS[1];
  let terrain = opts.terrain || null;
  let vegetation = opts.vegetation || null;
  let sky = opts.sky || null;
  let fallSource = opts.water || null;
  let fallList = [];
  let fallPoll = 0;
  let crests = null;
  let clock = 0;
  let frame = 0;
  let lastSoft = -100;
  let softMode = false;
  let atlasRT = null;
  let softRT = null;
  let disposed = false;

  const res = new THREE.Vector2(1920, 1080);
  const baseWind = new THREE.Vector3(1.3, 0, 0.78);
  const clearTmp = new THREE.Color();
  const sunDir = env.sunDir || { value: SUN_FALLBACK.clone() };
  const sunCol = { value: new THREE.Color(1, 0.95, 0.86) };
  const skyCol = { value: new THREE.Color(0.52, 0.65, 0.9) };
  const sunVis = { value: 1 };
  const fogColor = env.fogColor || { value: new THREE.Color(0.8, 0.9, 1.0) };
  const fogDensity = env.fogDensity || { value: 0.00008 };
  const fogHeight = env.fogHeight || { value: 700 };
  const time = { value: 0 };
  const btime = { value: 0 };
  const wind = { value: new THREE.Vector3(1.3, 0, 0.78) };
  const camVel = { value: new THREE.Vector3() };
  const windOff = { value: new THREE.Vector3() };
  const depthScale = { value: new THREE.Vector2(1, 1) };
  const shutter = { value: 1 / 45 };
  const resU = { value: res };
  const atlas = { value: null };
  const sunView = { value: new THREE.Vector3(0, 0, 1) };
  const focus = { value: new THREE.Vector3() };
  const depthU = { value: null };
  const rtSize = { value: new THREE.Vector2(1, 1) };
  const nearU = { value: 0.5 };
  const farU = { value: 40000 };
  const light = { uSunDir: sunDir, uSunCol: sunCol, uSky: skyCol, uSunVis: sunVis, uFogColor: fogColor, uFogDensity: fogDensity, uFogHeight: fogHeight };
  const mkB = () => ({ value: Array.from({ length: MAXB }, () => new THREE.Vector4()) });
  const B = { uB0: mkB(), uB1: mkB(), uB2: mkB(), uB3: mkB(), uB4: mkB(), uB5: mkB(), uB6: mkB() };
  for (const v of B.uB0.value) v.w = -1e4;
  const burstUni = Object.assign({ uTime: btime, uWind: wind, uRes: resU, uCamVel: camVel, uShutter: shutter }, B);

  const fieldUni = Object.assign({
    uTime: time, uWind: wind, uWindOff: windOff, uCamVel: camVel, uBox: { value: new THREE.Vector2(NEAR_BOX, FAR_BOX) },
    uNearN: { value: tier.near }, uRes: resU, uShutter: shutter,
    uSN0: { value: new THREE.Vector4() }, uSN1: { value: new THREE.Vector4() }, uSF0: { value: new THREE.Vector4() }, uSF1: { value: new THREE.Vector4() },
    uD0: { value: new THREE.Vector4() }, uD1: { value: new THREE.Vector4() }
  }, light);
  const mat = (vs, fs, uniforms, soft) => new THREE.ShaderMaterial({
    vertexShader: vs,
    fragmentShader: fs,
    uniforms,
    defines: soft ? { SOFT: 1 } : {},
    transparent: true,
    depthWrite: false,
    depthTest: !soft,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending
  });
  const mesh = (geo, m, name, order) => {
    m.name = name;
    const o = new THREE.Mesh(geo, m);
    o.name = name;
    o.frustumCulled = false;
    o.renderOrder = order;
    o.visible = false;
    return o;
  };
  const fieldMat = mat(FIELD_VERT, DOT_FRAG, fieldUni, false);
  const fieldGeo = quad(true);
  const field = mesh(fieldGeo, fieldMat, 'vfx-field', 6);

  const chipUni = Object.assign({ uPerC: { value: tier.chips } }, burstUni, light);
  const chipMat = mat(CHIP_VERT, DOT_FRAG, chipUni, false);
  const chipGeo = quad(true);
  const chips = mesh(chipGeo, chipMat, 'vfx-chips', 6);

  const spriteFrag = { uAtlas: atlas, uSunView: sunView, uSunCol: sunCol, uSky: skyCol };
  const softFrag = { uDepth: depthU, uRtSize: rtSize, uNear: nearU, uFar: farU, uDepthScale: depthScale };
  const puffUni = Object.assign({ uPer: { value: tier.per }, uFocus: focus, uMode: { value: 0 }, uFogDensity: fogDensity, uFogHeight: fogHeight }, burstUni, spriteFrag);
  const puffHard = mat(PUFF_VERT, SPRITE_FRAG, puffUni, false);
  const puffSoft = mat(PUFF_VERT, SPRITE_FRAG, Object.assign({}, puffUni, softFrag), true);
  puffSoft.name = 'vfx-soft-puffs';
  const puffGeo = quad(false);
  const puffs = mesh(puffGeo, puffHard, 'vfx-puffs', 7);

  const wispUni = Object.assign({
    uTime: time, uWind: wind, uWindOff: windOff, uRes: resU, uCamVel: camVel, uBoxW: { value: new THREE.Vector3(70, 32, 70) }, uBand: { value: new THREE.Vector2(1950, 2750) }, uWispA: { value: 0 }, uMode: { value: 1 }
  }, light, spriteFrag);
  const wispHard = mat(WISP_VERT, SPRITE_FRAG, wispUni, false);
  const wispSoft = mat(WISP_VERT, SPRITE_FRAG, Object.assign({}, wispUni, softFrag), true);
  wispSoft.name = 'vfx-soft-wisps';
  const wispGeo = quad(false);
  const wisps = mesh(wispGeo, wispHard, 'vfx-wisps', 7);

  const plumeUni = Object.assign({
    uTime: time, uWind: wind, uRes: resU, uPerM: { value: tier.plume }, uMistA: { value: 0.26 }, uDriftA: { value: 0.3 },
    uFA: { value: Array.from({ length: MAXE }, () => new THREE.Vector4()) }, uFB: { value: Array.from({ length: MAXE }, () => new THREE.Vector4()) }, uMode: { value: 1 }
  }, light, spriteFrag);
  const plumeHard = mat(PLUME_VERT, SPRITE_FRAG, plumeUni, false);
  const plumeSoft = mat(PLUME_VERT, SPRITE_FRAG, Object.assign({}, plumeUni, softFrag), true);
  plumeSoft.name = 'vfx-soft-plumes';
  const plumeGeo = quad(false);
  const plumes = mesh(plumeGeo, plumeHard, 'vfx-plumes', 7);

  const sprites = [[puffs, puffHard, puffSoft], [wisps, wispHard, wispSoft], [plumes, plumeHard, plumeSoft]];
  const all = [field, chips, puffs, wisps, plumes];
  const readRes = (renderer) => {
    const rt = renderer.getRenderTarget();
    if (rt) res.set(rt.width, rt.height); else renderer.getDrawingBufferSize(res);
  };
  for (const m of all) { m.onBeforeRender = readRes; group.add(m); }

  const bakeMat = new THREE.ShaderMaterial({ vertexShader: BAKE_VERT, fragmentShader: BAKE_FRAG, depthTest: false, depthWrite: false });
  const bakeGeo = new THREE.BufferGeometry();
  bakeGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const bakeMesh = new THREE.Mesh(bakeGeo, bakeMat);
  bakeMesh.frustumCulled = false;
  const bakeScene = new THREE.Scene();
  bakeScene.add(bakeMesh);
  const bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  function bake(renderer) {
    if (atlasRT || !renderer) return;
    atlasRT = new THREE.WebGLRenderTarget(1024, 512, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    atlasRT.texture.name = 'vfx-atlas';
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(atlasRT);
    renderer.render(bakeScene, bakeCam);
    renderer.setRenderTarget(prev);
    atlas.value = atlasRT.texture;
  }

  const bursts = Array.from({ length: MAXB }, () => ({ end: -1, low: false, t0: -1e4 }));
  let burstEnd = -1;
  let seedN = 1;
  const tb = new THREE.Vector3(), tn = new THREE.Vector3(), tt = new THREE.Vector3();

  function pickSlot(low) {
    let best = -1, bestScore = Infinity;
    for (let i = 0; i < MAXB; i++) {
      const s = bursts[i];
      const score = s.end < btime.value ? -1e6 + s.end : (s.low ? s.t0 : s.t0 + 1e5);
      if (score < bestScore) { bestScore = score; best = i; }
    }
    if (low && bursts[best].end >= btime.value && !bursts[best].low) return -1;
    return best;
  }

  function spawn(point, normal, dir, strength, look, o) {
    o = o || {};
    if (!fin3(point) || !fin3(normal) || (dir && !fin3(dir)) || !Number.isFinite(strength)) return -1;
    const i = pickSlot(!!o.low);
    if (i < 0) return -1;
    const st = Math.min(1, Math.max(0, strength));
    tn.copy(normal);
    if (!(tn.lengthSq() > 0.25)) tn.set(0, 1, 0);
    tn.normalize();
    tt.copy(dir || tb.set(1, 0, 0)).addScaledVector(tn, -(dir ? dir.dot(tn) : tn.x));
    if (tt.lengthSq() < 1e-4) tt.set(1, 0, 0).addScaledVector(tn, -tn.x);
    if (tt.lengthSq() < 1e-4) tt.set(0, 0, 1).addScaledVector(tn, -tn.z);
    tt.normalize();
    const frac = Math.min(1, o.frac == null ? 1 : o.frac);
    const life = (o.life || LIFE[look.kind]) * (0.75 + 0.5 * st);
    const t0 = btime.value;
    seedN = (seedN * 1103515245 + 12345) % 2147483648;
    B.uB0.value[i].set(point.x, point.y, point.z, t0);
    B.uB1.value[i].set(tn.x, tn.y, tn.z, st);
    B.uB2.value[i].set(tt.x, tt.y, tt.z, Math.max(0, o.slide || 0));
    B.uB3.value[i].set(look.dust[0], look.dust[1], look.dust[2], look.kind);
    B.uB4.value[i].set(o.sunVis == null ? 1 : o.sunVis, frac, seedN / 2147483648, life);
    B.uB5.value[i].set(look.chip[0], look.chip[1], look.chip[2], Math.min(1, o.chipFrac == null ? frac * (look.chipK == null ? 1 : look.chipK) : o.chipFrac));
    B.uB6.value[i].set(o.size == null ? 1 : o.size, o.drag || 0, o.alpha == null ? 1 : o.alpha, 0);
    bursts[i].t0 = t0;
    bursts[i].end = t0 + life * 1.35 + 0.8 + Math.max(0, o.slide || 0) * 0.035;
    bursts[i].low = !!o.low;
    burstEnd = Math.max(burstEnd, bursts[i].end);
    return i;
  }

  const probe = { cv: null, g: null };
  const lookN = new THREE.Vector3();
  const photoCache = new Map();
  function photoAt(x, z, coarse) {
    if (!terrain || typeof terrain.chunkAt !== 'function') return null;
    const g = coarse ? 30 : 6;
    const key = g + ':' + Math.round(x / g) + ',' + Math.round(z / g);
    if (photoCache.has(key)) return photoCache.get(key);
    let out = null;
    try {
      const ch = terrain.chunkAt(x, z);
      const tex = ch && ch.fineTex;
      const img = tex && tex.image;
      if (img && img.width && ch.size) {
        if (!probe.cv) {
          probe.cv = document.createElement('canvas');
          probe.cv.width = probe.cv.height = 2;
          probe.g = probe.cv.getContext('2d', { willReadFrequently: true });
        }
        const u = (x - ch.x0) / ch.size, v = (z - ch.z0) / ch.size;
        const W = img.width, H = img.height;
        const px = Math.min(W - 6, Math.max(0, u * W - 3));
        const py = Math.min(H - 6, Math.max(0, (tex.flipY ? v : 1 - v) * H - 3));
        probe.g.clearRect(0, 0, 2, 2);
        probe.g.drawImage(img, px, py, 6, 6, 0, 0, 2, 2);
        const d = probe.g.getImageData(0, 0, 2, 2).data;
        let r = 0, g = 0, b = 0;
        for (let k = 0; k < 16; k += 4) { r += lin(d[k]); g += lin(d[k + 1]); b += lin(d[k + 2]); }
        out = [r / 4, g / 4, b / 4];
      }
    } catch (_) { out = null; }
    if (photoCache.size > 400) photoCache.clear();
    photoCache.set(key, out);
    return out;
  }

  function snowAt(y, n, sv) {
    if (typeof seasonMod.seasonSnowAt === 'function') {
      try { const c = seasonMod.seasonSnowAt(env.season, y, n.x, n.y, n.z, sv == null ? 1 : sv, 0); if (Number.isFinite(c)) return c; } catch (_) {}
    }
    const amt = val(season.seasonSnowAmount, 0);
    if (amt <= 0) return 0;
    const line = val(season.seasonSnowLine, 3150), soft = val(season.seasonSnowSoft, 220), asp = val(season.seasonSnowAspect, 250), slope = val(season.seasonSnowSlope, 42);
    const alt = smooth(line - soft, line + soft, y - asp * n.z);
    const c0 = Math.cos((slope + 8) * Math.PI / 180), c1 = Math.cos((slope - 8) * Math.PI / 180);
    return amt * alt * smooth(c0, c1, n.y);
  }

  function nearRiver(x, z) {
    const path = waterMod && waterMod.RIVER_PATH;
    if (!Array.isArray(path) || path.length < 2) return Infinity;
    let best = Infinity;
    for (let i = 0; i < path.length - 1; i++) {
      const ax = path[i][0], az = path[i][1], bx = path[i + 1][0], bz = path[i + 1][1];
      if (Math.min(ax, bx) - x > 60 || x - Math.max(ax, bx) > 60 || Math.min(az, bz) - z > 60 || z - Math.max(az, bz) > 60) continue;
      const dx = bx - ax, dz = bz - az;
      const L = dx * dx + dz * dz;
      const t = L > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / L)) : 0;
      const ex = ax + dx * t - x, ez = az + dz * t - z;
      const d = ex * ex + ez * ez;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  function groundY(x, z) {
    if (!terrain || typeof terrain.getHeight !== 'function') return null;
    try { const h = terrain.getHeight(x, z); return Number.isFinite(h) ? h : null; } catch (_) { return null; }
  }

  function groundNormal(x, z, out) {
    const h0 = groundY(x - 1.5, z), h1 = groundY(x + 1.5, z), h2 = groundY(x, z - 1.5), h3 = groundY(x, z + 1.5);
    if (h0 == null || h1 == null || h2 == null || h3 == null) return out.set(0, 1, 0);
    return out.set(h0 - h1, 3, h2 - h3).normalize();
  }

  function sunVisAt(x, z, y) {
    if (!terrain || typeof terrain.sunVisibility !== 'function') return 1;
    try {
      const g = terrain.sunVisibility(x, z);
      if (!Number.isFinite(g)) return 1;
      const h = groundY(x, z);
      const up = h == null || !Number.isFinite(y) ? 0 : smooth(40, 500, y - h);
      return Math.min(1, Math.max(0.15, g + (1 - g) * up));
    } catch (_) { return 1; }
  }

  function look(x, y, z, n, surface, coarse) {
    const autumn = val(season.seasonAutumn, 0), green = val(season.seasonGreen, 0.75), wet = val(season.seasonWetness, 0.2), amt = val(season.seasonSnowAmount, 0);
    const dry = Math.min(1, autumn + val(season.seasonFrost, 0) * 0.6 + amt * 0.5);
    const grass = [0.11 + 0.32 * dry, 0.2 + 0.08 * (green - 0.75) + 0.12 * dry, 0.04 + 0.1 * dry];
    if (surface === 'tree') {
      const line = val(season.seasonSnowLine, 3150), soft = val(season.seasonSnowSoft, 220);
      const treeSnow = amt * smooth(line - soft * 2, line, y) * (1 - 0.6 * autumn * (1 - val(season.seasonFrost, 0)));
      if (treeSnow > 0.45) return { kind: K_TREE, dust: [0.7, 0.74, 0.8], chip: [0.85, 0.88, 0.94], chipK: 0.6 };
      const needle = autumn > 0.5 && val(season.seasonBare, 0) < 0.9 ? [0.5, 0.33, 0.06] : [0.07, 0.11, 0.04];
      return { kind: K_TREE, dust: [0.3, 0.26, 0.19], chip: needle, chipK: 1 };
    }
    if (nearRiver(x, z) < 7) {
      const hy = groundY(x, z);
      if (hy == null || Math.abs(y - hy) < 3) return { kind: K_WATER, dust: [0.7, 0.75, 0.8], chip: [0.85, 0.9, 0.96], chipK: 1 };
    }
    const gn = groundNormal(x, z, lookN);
    const sv = sunVisAt(x, z, y + 1);
    const cover = amt > 0 ? Math.max(snowAt(y, gn, sv), n.y > 0.3 ? snowAt(y, n, sv) : 0) : 0;
    if (cover > 0.3) return { kind: K_SNOW, dust: [0.72, 0.76, 0.82], chip: [0.88, 0.91, 0.97], chipK: 0.8 };
    const patchy = smooth(0.08, 0.3, cover);
    const res = lookGround(x, z, n, coarse, autumn, wet, grass);
    if (patchy > 0) {
      for (let k = 0; k < 3; k++) { res.dust[k] += (SNOW_DUST[k] - res.dust[k]) * patchy; res.chip[k] += (SNOW_CHIP[k] - res.chip[k]) * patchy; }
    }
    return res;
  }

  function lookGround(x, z, n, coarse, autumn, wet, grass) {
    const photo = photoAt(x, z, coarse);
    const p = photo || [0.2, 0.2, 0.15];
    const lum = 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
    const sat = Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]);
    const rocky = n.y < 0.72 || (lum > 0.18 && sat < 0.06);
    const dustK = 1 - 0.45 * wet;
    if (rocky) {
      const d = [0.62 * 0.75 + p[0] * 0.25, 0.57 * 0.75 + p[1] * 0.25, 0.5 * 0.75 + p[2] * 0.25];
      return { kind: K_ROCK, dust: d.map((c) => c * (0.85 + 0.15 * dustK)), chip: [0.36, 0.34, 0.31], chipK: 1 };
    }
    if (photo && lum < 0.045 && p[1] >= p[0]) return { kind: K_TREE, dust: [0.3, 0.26, 0.19], chip: autumn > 0.5 ? [0.45, 0.3, 0.06] : [0.07, 0.11, 0.04], chipK: 0.7 };
    const soil = [0.5 - 0.12 * wet, 0.43 - 0.1 * wet, 0.33 - 0.08 * wet];
    const d = [soil[0] * 0.78 + p[0] * 0.22, soil[1] * 0.78 + p[1] * 0.22, soil[2] * 0.78 + p[2] * 0.22];
    return { kind: K_MEADOW, dust: d.map((c) => c * (0.75 + 0.25 * dustK)), chip: grass, chipK: 1 };
  }

  function impact(point, normal, dir, strength, surface, o) {
    const lk = look(point.x, point.y, point.z, normal, surface);
    const sv = sunVisAt(point.x, point.z, point.y);
    return spawn(point, normal, dir, strength, lk, Object.assign({ sunVis: sv }, o || {}));
  }

  const seen = new WeakSet();
  let prevSubject = null, prevMode = null, prevCrash = null, prevBounces = 0;
  const lastPos = new THREE.Vector3();
  const lastFlyVel = new THREE.Vector3();
  const ep = new THREE.Vector3(), en = new THREE.Vector3(), ed = new THREE.Vector3();
  let wakeAcc = 0;

  function flightDir(f, out) {
    if (lastFlyVel.lengthSq() > 0.25) return out.copy(lastFlyVel).normalize();
    if (f.vel && f.vel.lengthSq() > 0.25) return out.copy(f.vel).normalize();
    return out.set(-Math.sin(f.heading || 0), 0, -Math.cos(f.heading || 0));
  }

  function events(f, dt) {
    const mode = f.mode;
    const teleport = prevSubject !== f || (f.pos && lastPos.distanceToSquared(f.pos) > 40 * 40);
    if (f.pos) lastPos.copy(f.pos);
    if (teleport) { prevSubject = f; prevMode = mode; prevCrash = f.crash || null; prevBounces = f.crash && f.crash.bounces ? f.crash.bounces : 0; wakeAcc = 0; return; }
    let handled = false;
    if (Array.isArray(f.events)) {
      for (const e of f.events) {
        if (!e || seen.has(e)) continue;
        if (e.type === 'nearmiss') { seen.add(e); nmTimer = 0; nearMiss(f, true); continue; }
        if (e.type === 'gate') { seen.add(e); if (e.ok !== false) gateMotes(f); continue; }
        if (e.type === 'opened') { seen.add(e); openedSeen = true; openPuff(f, Number.isFinite(e.g) ? e.g : 2); continue; }
        if (e.type !== 'crash' && e.type !== 'bounce') continue;
        seen.add(e);
        handled = true;
        if (e.reason === 'out' || NO_DUST.has(e.surface)) continue;
        const c = f.crash || null;
        const p = e.point || (Number.isFinite(e.x) ? ep.set(e.x, e.y, e.z) : c && c.point ? c.point : f.pos);
        const n = e.normal || (Number.isFinite(e.nx) ? en.set(e.nx, e.ny, e.nz) : c && c.normal ? c.normal : en.set(0, 1, 0));
        const sp = typeof e.speed === 'number' ? e.speed : lastFlyVel.length();
        const tree = e.surface === 'tree';
        const st = Math.min(1, sp / (e.type === 'bounce' ? 40 : 30)) * (e.type === 'bounce' ? 0.75 : 1);
        impact(p, tree ? en.set(0, 1, 0) : n, flightDir(f, ed), st, tree ? 'tree' : 'terrain', { slide: e.type === 'crash' && !tree ? Math.min(10, sp * 0.22) : 0 });
      }
    }
    const cr = mode === 'crashed' ? f.crash : null;
    if (cr !== prevCrash) { prevCrash = cr; prevBounces = cr && typeof cr.bounces === 'number' ? cr.bounces : 0; }
    else if (cr && typeof cr.bounces === 'number' && cr.bounces > prevBounces) {
      prevBounces = cr.bounces;
      if (!handled && cr.surface !== 'tree') {
        const n = cr.normal || en.set(0, 1, 0);
        ep.copy(f.pos).addScaledVector(n, -0.16);
        const d = ed.copy(f.vel && f.vel.lengthSq() > 0.25 ? f.vel : lastFlyVel);
        if (d.lengthSq() < 1e-4) d.set(1, 0, 0);
        impact(ep, n, d.normalize(), Math.min(1, Math.max(f.vel ? f.vel.length() : 0, 6) / 40) * 0.75, 'terrain');
        handled = true;
      }
    }
    if (!handled && mode !== prevMode) {
      const tree = (f.crash && f.crash.surface === 'tree') || (f.result && f.result.tree);
      if (mode === 'crashed' && (prevMode === 'wingsuit' || prevMode === 'canopy') && !(f.result && f.result.out) && !(f.crash && NO_DUST.has(f.crash.surface))) {
        const c = f.crash;
        const p = c && c.point ? c.point : f.pos;
        const n = tree ? en.set(0, 1, 0) : c && c.normal ? c.normal : en.set(0, 1, 0);
        const sp = c && typeof c.speed === 'number' ? c.speed : lastFlyVel.length();
        impact(p, n, flightDir(f, ed), Math.min(1, sp / 30), tree ? 'tree' : 'terrain', { slide: tree ? 0 : Math.min(10, sp * 0.22) });
      } else if (mode === 'landed' && prevMode === 'canopy') {
        const q = f.result && f.result.quality;
        const hs = Math.hypot(lastFlyVel.x, lastFlyVel.z);
        const st = q === 'hard' ? 0.42 : q === 'firm' ? 0.3 : q === 'ok' ? 0.22 : 0.15;
        const puffN = q === 'hard' ? 16 : q === 'firm' ? 11 : q === 'ok' ? 7 : 4;
        const gx = f.pos.x, gz = f.pos.z;
        const gy = groundY(gx, gz);
        ep.set(gx, gy == null ? f.pos.y - 1 : gy + 0.05, gz);
        groundNormal(gx, gz, en);
        impact(ep, en, flightDir(f, ed), tree ? 0.3 : st, tree ? 'tree' : 'terrain', { slide: tree ? 0 : Math.min(4, hs * 0.3), frac: tree ? 0.6 : Math.min(1, puffN / Math.max(1, tier.per) * 1.001), chipFrac: tree ? 0.6 : 0.3 + st });
      } else if (mode === 'canopy' && prevMode === 'wingsuit' && !openedSeen) openPuff(f, 2);
    }
    prevMode = mode;
    if (mode === 'wingsuit' || mode === 'canopy') lastFlyVel.copy(f.vel);
    wake(f, dt);
    nmTimer -= dt;
    if (f.mode === 'wingsuit' && f.proximity < 7) nearMiss(f, false);
    breath(f, dt);
  }

  let nmTimer = 0, breathTimer = 2, openedSeen = false;
  function openPuff(f, g) {
    if (!f.pos) return;
    const sp = f.vel ? f.vel.length() : 0;
    ed.copy(f.vel && f.vel.lengthSq() > 1e-4 ? f.vel : ed.set(0, -1, 0)).normalize();
    ep.copy(f.pos).addScaledVector(ed, -1.2);
    ep.y += openedSeen ? 4.5 : 2.2;
    en.set(0, 1, 0);
    const st = Math.min(0.4, 0.12 + 0.05 * g);
    spawn(ep, en, ed, st, { kind: K_POLLEN, dust: [0.66, 0.66, 0.64], chip: [0.7, 0.7, 0.68], chipK: 0 }, { frac: Math.min(1, 8 / Math.max(1, tier.per)), life: 1.5, size: 0.8, alpha: 0.55, drag: sp * 0.35, sunVis: sunVisAt(ep.x, ep.z, ep.y) });
  }
  const nr = new THREE.Vector3(), nf = new THREE.Vector3(), np = new THREE.Vector3(), nn = new THREE.Vector3();
  function nearMiss(f, forced) {
    if (!fin3(f.vel) || !fin3(f.pos) || nmTimer > 0) return;
    const sp = f.vel.length();
    if (sp < 22) return;
    nmTimer = forced ? 0.35 : 0.5;
    nf.copy(f.vel).divideScalar(sp);
    nr.set(-nf.z, 0, nf.x);
    if (nr.lengthSq() < 1e-4) nr.set(1, 0, 0);
    nr.normalize();
    let best = Infinity;
    const gy = groundY(f.pos.x, f.pos.z);
    if (gy != null && f.pos.y - gy < 12) {
      best = f.pos.y - gy;
      np.set(f.pos.x - f.vel.x * 0.08, 0, f.pos.z - f.vel.z * 0.08);
      np.y = (groundY(np.x, np.z) || gy) + 0.05;
      groundNormal(np.x, np.z, nn);
    }
    for (let si = 0; si < 2; si++) {
      const side = si === 0 ? -1 : 1;
      for (let di = 0; di < NM_STEPS.length; di++) {
        const d = NM_STEPS[di];
        if (d >= best) break;
        const x = f.pos.x + nr.x * side * d, z = f.pos.z + nr.z * side * d;
        const h = groundY(x, z);
        if (h != null && h > f.pos.y - 0.5) {
          best = d;
          np.set(x - f.vel.x * 0.08, f.pos.y, z - f.vel.z * 0.08);
          nn.copy(nr).multiplyScalar(-side);
          break;
        }
      }
    }
    if (!(best < 9.5)) return;
    const lk = look(np.x, np.y, np.z, nn, 'terrain', true);
    if (lk.kind === K_WATER) return;
    spawn(np, nn, nf, 0.32, lk, { low: true, frac: Math.min(1, 6 / Math.max(1, tier.per)), chipFrac: 1, life: 1.4, drag: sp * 0.45, sunVis: sunVisAt(np.x, np.z, np.y) });
  }

  function gateMotes(f) {
    if (!f.vel || !f.pos) return;
    const sp = f.vel.length();
    if (sp < 5) return;
    nf.copy(f.vel).divideScalar(sp);
    np.copy(f.pos).addScaledVector(nf, -2.5);
    nn.set(0, 1, 0);
    spawn(np, nn, nf, 0.2, { kind: K_POLLEN, dust: [0.75, 0.73, 0.68], chip: [0.82, 0.8, 0.74], chipK: 0 }, { low: true, frac: 0, chipFrac: 0.7, life: 0.9, drag: sp * 0.55, sunVis: sunVisAt(np.x, np.z, np.y) });
  }

  function breath(f, dt) {
    const cold = val(season.seasonFrost, 0) * (weights[2] + 0.4 * weights[1]);
    if (cold < 0.25 || (f.mode !== 'ready' && f.mode !== 'landed') || !f.pos) { breathTimer = Math.min(breathTimer, 1.5); return; }
    breathTimer -= dt;
    if (breathTimer > 0) return;
    breathTimer = 3.1 + Math.random() * 1.1;
    const h = f.heading || 0;
    nf.set(-Math.sin(h), 0.15, -Math.cos(h)).normalize();
    np.copy(f.pos).addScaledVector(nf, 0.28);
    np.y += f.mode === 'ready' ? 0.62 : 0.55;
    nn.set(0, 1, 0);
    spawn(np, nn, nf, 0.0, { kind: K_POLLEN, dust: [0.86, 0.89, 0.93], chip: [0.9, 0.9, 0.9], chipK: 0 }, { low: true, frac: Math.min(1, 3 / Math.max(1, tier.per)), life: 1.5, size: 0.38, alpha: 0.35 * Math.min(1, cold), drag: 0.7, sunVis: sunVisAt(np.x, np.z, np.y) });
  }

  function wake(f, dt) {
    if (f.mode !== 'wingsuit' || !fin3(f.vel) || !fin3(f.pos) || dt <= 0) { wakeAcc = 0; return; }
    const sp = f.vel.length();
    const agl = Number.isFinite(f.agl) ? f.agl : Infinity;
    if (sp < 24 || agl > 12) { wakeAcc = 0; return; }
    wakeAcc += dt;
    const every = 0.11;
    if (wakeAcc < every) return;
    wakeAcc = Math.min(wakeAcc - every, every);
    const st = Math.pow(1 - agl / 12, 2) * smooth(24, 62, sp) * 0.5;
    if (st < 0.03) return;
    const gx = f.pos.x - f.vel.x * 0.14, gz = f.pos.z - f.vel.z * 0.14;
    const gy = groundY(gx, gz);
    if (gy == null || f.pos.y - gy > 14) return;
    groundNormal(gx, gz, en);
    if (en.y < 0.72) return;
    ep.set(gx, gy + 0.05, gz);
    const lk = look(gx, gy, gz, en, 'terrain', true);
    if (lk.kind === K_TREE || lk.kind === K_ROCK) return;
    ed.copy(f.vel).normalize();
    spawn(ep, en, ed, st, lk, { low: true, frac: 0.25 + 0.45 * st, slide: sp * 0.06, life: LIFE[lk.kind] * 0.8, sunVis: sunVisAt(gx, gz, gy) });
  }

  const treeTmp = [];
  let leafTimer = 0, leafTarget = 0, leafNear = 0, treePuffTimer = 1.5;
  const camFwd = new THREE.Vector3();
  function treeLife(dt, cam, P, lowGround) {
    if (!vegetation || typeof vegetation.treesNear !== 'function') { leafNear = lowGround * 0.5; return; }
    leafTimer -= dt;
    if (leafTimer <= 0) {
      leafTimer = 0.3;
      let n = 0;
      if (P.leaves > 0.01) {
        try { vegetation.treesNear(cam.position.x, cam.position.z, 32, treeTmp, false); } catch (_) { treeTmp.length = 0; }
        for (const t of treeTmp) if (t.kind === 'broadleaf') n++;
      }
      leafTarget = Math.min(1, n / 3);
    }
    leafNear += (leafTarget - leafNear) * (1 - Math.exp(-dt * 1.5));
    const rate = P.snowLoad * 0.7 + P.sprucePollen * 0.6;
    if (rate < 0.02 || gust < 1.08) return;
    treePuffTimer -= dt * rate;
    if (treePuffTimer > 0) return;
    treePuffTimer = 0.9 + Math.random() * 1.6;
    cam.getWorldDirection(camFwd);
    camFwd.y = 0;
    if (camFwd.lengthSq() < 1e-4) return;
    camFwd.normalize();
    try { vegetation.treesNear(cam.position.x + camFwd.x * 90, cam.position.z + camFwd.z * 90, 80, treeTmp, false); } catch (_) { treeTmp.length = 0; }
    const pick = [];
    for (const t of treeTmp) {
      if (t.kind !== 'conifer') continue;
      const dx = t.x - cam.position.x, dz = t.z - cam.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 25 || d > 170 || (dx * camFwd.x + dz * camFwd.z) / d < 0.55) continue;
      pick.push(t);
    }
    if (!pick.length) return;
    const t = pick[Math.floor(Math.random() * pick.length)];
    ep.set(t.x, t.y + t.height * 0.8, t.z);
    en.set(0, 1, 0);
    ed.copy(baseWind).normalize();
    const snowy = P.snowLoad * val(season.seasonSnowAmount, 0) > P.sprucePollen;
    const lk = snowy ? { kind: K_TREE, dust: [0.7, 0.74, 0.8], chip: [0.88, 0.91, 0.97], chipK: 0.5 } : { kind: K_POLLEN, dust: [0.62, 0.52, 0.13], chip: [0.6, 0.5, 0.1], chipK: 0 };
    spawn(ep, en, ed, snowy ? 0.6 : 0.7, lk, { low: true, frac: 0.75, life: snowy ? 3.4 : 5, sunVis: sunVisAt(t.x, t.z, ep.y) });
  }

  function findCrests() {
    if (!terrain || typeof terrain.heightCoarse !== 'function' || !terrain.meta) return null;
    const half = terrain.half || 7000;
    const step = 200;
    const n = Math.floor((2 * half) / step) - 1;
    const H = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = terrain.heightCoarse(-half + (i + 1) * step, -half + (j + 1) * step);
    const cand = [];
    for (let j = 2; j < n - 2; j++) {
      for (let i = 2; i < n - 2; i++) {
        const h = H[j * n + i];
        if (h < 2400) continue;
        let top = true;
        for (let b = -2; b <= 2 && top; b++) for (let a = -2; a <= 2; a++) if ((a || b) && H[(j + b) * n + i + a] > h) { top = false; break; }
        if (!top) continue;
        const x = -half + (i + 1) * step, z = -half + (j + 1) * step;
        const d = Math.hypot(x - 800, z);
        if (d > 8500) continue;
        cand.push({ x, z, y: h, score: h - 0.12 * d });
      }
    }
    cand.sort((a, b) => b.score - a.score);
    const out = [];
    for (const c of cand) {
      if (out.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 1800)) continue;
      const vx = c.x - 800, vz = c.z;
      const l = Math.hypot(vx, vz) || 1;
      let dx = -vz / l, dz = vx / l;
      if (dx < 0) { dx = -dx; dz = -dz; }
      out.push({ x: c.x, y: c.y + 20, z: c.z, dx, dz });
      if (out.length >= 3) break;
    }
    return out;
  }

  function setFallsFrom(list) {
    if (!Array.isArray(list)) return;
    fallList = list.map((f) => {
      const base = f.base || (Number.isFinite(f.x) ? new THREE.Vector3(f.x, f.y || 0, f.z) : null);
      const w = Number.isFinite(f.width) ? f.width : Number.isFinite(f.w1) ? f.w1 : 24;
      let dx = f.dir && Number.isFinite(f.dir.x) ? f.dir.x : Number.isFinite(f.ox) ? f.ox : 1;
      let dz = f.dir && Number.isFinite(f.dir.z) ? f.dir.z : Number.isFinite(f.oz) ? f.oz : 0;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      const kindK = f.kind === 'gorge' ? 0.7 : f.kind === 'face' ? 0.75 : 1;
      const ice = Number.isFinite(f.ice) ? f.ice : 0;
      return { name: f.name, base, width: Math.max(4, w), dx, dz, flow: (Number.isFinite(f.flow) ? f.flow : 1) * kindK * (1 - 0.75 * ice), seasonal: Number.isFinite(f.flow) };
    }).filter((f) => fin3(f.base) && Number.isFinite(f.width) && Number.isFinite(f.flow));
  }

  const weights = [1, 0, 0, 0];
  const P = {};
  const sn = new Array(7), sf = new Array(7);
  function seasonState() {
    const w = season.seasonWeights && season.seasonWeights.value;
    weights[0] = w ? w.x : 1; weights[1] = w ? w.y : 0; weights[2] = w ? w.z : 0; weights[3] = w ? w.w : 0;
    for (const k of VFX_KEYS) {
      let v = 0;
      for (let s = 0; s < 4; s++) v += tables[s][k] * weights[s];
      P[k] = v;
    }
    const flurry = Math.max(P.snowfall, 0.6 * weights[2] * skyCloud);
    sn[0] = 0.25; sn[1] = 0.25; sn[2] = 0.7 * flurry; sn[3] = 0.35 * (P.pollen + 0.5 * P.sprucePollen); sn[4] = 0.35 * P.seeds; sn[5] = 0.5 * P.leaves; sn[6] = 0.35 * P.diamondDust;
    sf[0] = 0.08; sf[1] = 0; sf[2] = 0.9 * flurry; sf[3] = 0.2 * (P.pollen + 0.5 * P.sprucePollen); sf[4] = 0.5 * P.seeds; sf[5] = 0.35 * P.leaves; sf[6] = 0.2 * P.diamondDust;
    const tn = sn.reduce((x, y) => x + y, 0) || 1, tf = sf.reduce((x, y) => x + y, 0) || 1;
    fieldUni.uSN0.value.set(sn[0] / tn, sn[1] / tn, sn[2] / tn, sn[3] / tn);
    fieldUni.uSN1.value.set(sn[4] / tn, sn[5] / tn, sn[6] / tn, 0);
    fieldUni.uSF0.value.set(sf[0] / tf, sf[1] / tf, sf[2] / tf, sf[3] / tf);
    fieldUni.uSF1.value.set(sf[4] / tf, sf[5] / tf, sf[6] / tf, 0);
  }

  function setSoftMode(on) {
    if (on === softMode) return;
    softMode = on;
    for (const [m, hard, soft] of sprites) {
      m.material = on ? soft : hard;
      m.removeFromParent();
      (on ? softScene : group).add(m);
    }
  }

  const lastCam = new THREE.Vector3();
  const tv = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const airWind = new THREE.Vector3();
  let haveCam = false;
  let wispOverride = null;
  let gust = 1;
  let cloudK = 0;
  let cloudPoll = 0;
  let cloudSample = 0;
  let skyCloud = 0;
  const stats = { field: 0, chips: 0, puffs: 0, wisps: 0, plumes: 0, soft: false, bursts: 0, falls: 0, crests: 0 };

  function hideAll() { for (const m of all) m.visible = false; }

  function cloudAmount(cam, dt) {
    let target = 0;
    if (wispOverride) {
      wispUni.uBand.value.set(wispOverride[0], wispOverride[1]);
      target = wispOverride[2];
    } else if (sky && (typeof sky.cloudAt === 'function' || Number.isFinite(sky.inCloud))) {
      cloudPoll -= dt;
      if (cloudPoll <= 0) {
        cloudPoll = 0.1;
        let c = Number.isFinite(sky.inCloud) ? sky.inCloud : 0;
        if (typeof sky.cloudAt === 'function') {
          try {
            ahead.copy(cam.position).addScaledVector(camVel.value, 1.2);
            const a = sky.cloudAt(cam.position.x, cam.position.y, cam.position.z), b = sky.cloudAt(ahead.x, ahead.y, ahead.z);
            c = Math.max(c, Number.isFinite(a) ? a : 0, Number.isFinite(b) ? b : 0);
          } catch (_) {}
        }
        cloudSample = c;
      }
      target = smooth(0.02, 0.45, cloudSample);
      wispUni.uBand.value.set(-1e5, 1e5);
    } else {
      let lo = 0, hi = 0, amt = 0;
      for (let s = 0; s < 4; s++) { lo += WISP_BAND[s][0] * weights[s]; hi += WISP_BAND[s][1] * weights[s]; amt += WISP_BAND[s][2] * weights[s]; }
      wispUni.uBand.value.set(lo, hi);
      target = cam.position.y > lo - 60 && cam.position.y < hi + 60 ? amt : 0;
    }
    cloudK += (target - cloudK) * (1 - Math.exp(-dt * 2.5));
    skyCloud = sky && !wispOverride && (typeof sky.cloudAt === 'function' || Number.isFinite(sky.inCloud)) ? cloudK : 0;
    return cloudK;
  }

  const api = {
    group,
    softScene,
    update(dt, ctx) {
      if (disposed) return;
      frame++;
      ctx = ctx || {};
      const cam = ctx.camera;
      if (ctx.terrain && !terrain) terrain = ctx.terrain;
      if (!cam || tier.off || !fin3(cam.position)) { hideAll(); if (tier.off) { haveCam = false; setSoftMode(false); } return; }
      if (!atlasRT && ctx.renderer) bake(ctx.renderer);
      setSoftMode(tier.soft && frame - lastSoft <= 2);
      dt = Math.max(0, Math.min(0.1, Number(dt) || 0));
      clock += dt;
      time.value = clock % 3600;
      btime.value = clock;
      const rdt = Number.isFinite(ctx.realDt) ? Math.max(0, Math.min(0.1, ctx.realDt)) : dt;
      if (haveCam && rdt > 1e-4) {
        tv.subVectors(cam.position, lastCam).divideScalar(rdt);
        if (tv.lengthSq() > 160 * 160) tv.set(0, 0, 0);
        if (!fin3(tv)) tv.set(0, 0, 0);
        camVel.value.lerp(tv, 1 - Math.exp(-rdt * 16));
      } else if (!haveCam) camVel.value.set(0, 0, 0);
      lastCam.copy(cam.position);
      haveCam = true;
      const S = streaksMod && streaksMod.STREAK_SHARED;
      const su = S && S.uniforms && S.uniforms.uShutter;
      shutter.value = su && Number.isFinite(su.value) && su.value > 0 ? su.value : 1 / 45;

      const camSpeed = camVel.value.length();
      const f = ctx.flyer || null;
      const play = ctx.screen === 'play' || ctx.screen === 'pause';
      const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
      const gy = groundY(cx, cz);
      const camAgl = gy == null ? 300 : cy - gy;
      const prox = f && play && Number.isFinite(f.proximity) ? 1 - smooth(5, 45, f.proximity) : 0;

      if (env.sunColor && finC(env.sunColor.value)) sunCol.value.copy(env.sunColor.value);
      if (env.skyAmbient && finC(env.skyAmbient.value)) skyCol.value.copy(env.skyAmbient.value);
      sunVis.value = sunVisAt(cx, cz, cy);
      cam.updateMatrixWorld();
      sunView.value.copy(sunDir.value).transformDirection(cam.matrixWorldInverse);
      if (f && fin3(f.pos)) focus.value.copy(f.pos); else focus.value.set(0, -1e5, 0);

      gust = 1 + 0.28 * Math.sin(clock * 0.37) * Math.sin(clock * 0.13 + 1.1);
      wind.value.copy(baseWind).multiplyScalar(gust);
      if (f && fin3(f.wind) && f.mode !== 'crashed') {
        tv.copy(f.wind);
        if (tv.lengthSq() > 900) tv.setLength(30);
        airWind.lerp(tv, 1 - Math.exp(-rdt * 3));
      } else airWind.multiplyScalar(Math.exp(-rdt * 3));
      wind.value.add(airWind);
      if (!fin3(wind.value)) wind.value.copy(baseWind);
      windOff.value.addScaledVector(wind.value, dt);
      if (!fin3(windOff.value) || windOff.value.lengthSq() > 1e10) windOff.value.set(0, 0, 0);

      seasonState();
      const wet = val(season.seasonWetness, 0.2);
      const ground = 1 - smooth(140, 520, camAgl);
      const lowGround = 1 - smooth(90, 260, camAgl);
      treeLife(rdt, cam, P, lowGround);
      const sp2 = Math.pow(Math.min(1, Math.max(0, (camSpeed - 30.5) / 33.5)), 2);
      const near40 = f && play && Number.isFinite(f.proximity) ? 1 - smooth(32, 48, f.proximity) : 0;
      fieldUni.uD0.value.set(
        Math.min(1, (0.16 + 0.34 * sp2) * (1 + near40)) * (1 - 0.45 * wet),
        Math.min(1, (0.05 + 0.45 * sp2) * (1 + near40 + prox)),
        Math.min(1, Math.max(P.snowfall, 0.6 * weights[2] * skyCloud)),
        Math.min(1, 0.05 + ground)
      );
      fieldUni.uD1.value.set(ground, Math.min(1, leafNear * lowGround * (1 - smooth(1900, 2250, cy))), lowGround * (0.6 + 0.4 * (1 - sunVis.value)), 0);
      const d0 = fieldUni.uD0.value, d1 = fieldUni.uD1.value;
      const dmax = Math.max(d0.x * (sn[0] + sf[0]), d0.y * (sn[1] + sf[1]), d0.z * (sn[2] + sf[2]), d0.w * (sn[3] + sf[3]), d1.x * (sn[4] + sf[4]), d1.y * (sn[5] + sf[5]), d1.z * (sn[6] + sf[6]));
      const menuHidden = ctx.screen === 'controls';
      field.visible = !menuHidden && dmax > 0.002;
      fieldGeo.instanceCount = field.visible ? tier.near + tier.far : 0;
      stats.field = fieldGeo.instanceCount;

      if (f && fin3(f.pos) && !menuHidden && (play || f.replay)) events(f, dt);
      else if (f) { prevSubject = f; prevMode = f.mode; prevCrash = f.crash || null; if (f.pos) lastPos.copy(f.pos); }
      const anyBurst = burstEnd > btime.value;
      puffs.visible = anyBurst && tier.per > 0;
      chips.visible = anyBurst && tier.chips > 0;
      puffGeo.instanceCount = puffs.visible ? MAXB * tier.per : 0;
      chipGeo.instanceCount = chips.visible ? MAXB * tier.chips : 0;
      stats.puffs = puffGeo.instanceCount;
      stats.chips = chipGeo.instanceCount;
      let alive = 0;
      for (const b of bursts) if (b.end > btime.value) alive++;
      stats.bursts = alive;

      const wa = cloudAmount(cam, rdt);
      wispUni.uWispA.value = 0.15 * wa;
      wisps.visible = tier.wisps > 0 && wa > 0.01 && !menuHidden;
      wispGeo.instanceCount = wisps.visible ? tier.wisps : 0;
      stats.wisps = wispGeo.instanceCount;

      fallPoll -= rdt;
      if (fallPoll <= 0) {
        fallPoll = 1;
        let list = null;
        const src = fallSource;
        try { list = typeof src === 'function' ? src() : src && typeof src.falls === 'function' ? src.falls() : Array.isArray(src) ? src : null; } catch (_) { list = null; }
        if (list) setFallsFrom(list);
        if (!crests && terrain && terrain.meta) crests = findCrests() || null;
      }
      const flowS = val(season.seasonWaterFlow, 0.75) / 0.75;
      let nf = 0, nc = 0;
      const FA = plumeUni.uFA.value, FB = plumeUni.uFB.value;
      for (const v of FB) v.w = 0;
      if (tier.plume > 0 && !menuHidden) {
        let i1 = -1, i2 = -1, d1 = 720, d2 = 720;
        for (let i = 0; i < fallList.length; i++) {
          const fl = fallList[i];
          const d = Math.hypot(fl.base.x - cx, fl.base.z - cz);
          if (d < d1) { i2 = i1; d2 = d1; i1 = i; d1 = d; } else if (d < d2) { i2 = i; d2 = d; }
        }
        for (let k = 0; k < 2; k++) {
          const idx = k === 0 ? i1 : i2;
          if (idx < 0) continue;
          const fl = fallList[idx];
          const amt = Math.min(1.5, fl.flow * (fl.seasonal ? 1 : flowS));
          if (amt < 0.02) continue;
          FA[nf].set(fl.base.x, fl.base.y, fl.base.z, fl.width);
          FB[nf].set(fl.dx, fl.dz, amt, 1);
          nf++;
        }
        let skyDrift = false;
        try { skyDrift = !!(sky && Array.isArray(sky.crests) && sky.crests.length); } catch (_) { skyDrift = false; }
        if (tier.drift && crests && P.spindrift > 0.02 && !skyDrift) {
          const cnt = Math.min(crests.length, Math.max(1, Math.round(P.spindrift * 3)));
          for (let i = 0; i < cnt; i++) {
            const c = crests[i];
            FA[MAXF + i].set(c.x, c.y, c.z, 320);
            FB[MAXF + i].set(c.dx, c.dz, Math.min(1, P.spindrift * (i === 0 ? 1 : 0.8)), 2);
            nc++;
          }
        }
      }
      const slots = nc > 0 ? MAXF + nc : nf;
      plumes.visible = slots > 0;
      plumeUni.uPerM.value = tier.plume;
      plumeGeo.instanceCount = plumes.visible ? slots * tier.plume : 0;
      stats.plumes = plumeGeo.instanceCount;
      stats.falls = nf;
      stats.crests = nc;
      stats.soft = softMode;
    },
    renderSoft(renderer, depthTexture, camera, w, h) {
      lastSoft = frame;
      if (disposed || tier.off || !softMode || !depthTexture || !renderer || !camera) return null;
      if (!puffs.visible && !wisps.visible && !plumes.visible) return null;
      const rw = Math.max(1, Math.round((w || 1) * SOFT_SCALE)), rh = Math.max(1, Math.round((h || 1) * SOFT_SCALE));
      if (!softRT) {
        softRT = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
        softRT.texture.name = 'vfx-soft';
      } else if (softRT.width !== rw || softRT.height !== rh) softRT.setSize(rw, rh);
      depthU.value = depthTexture;
      rtSize.value.set(rw, rh);
      const di = depthTexture.image;
      depthScale.value.set(di && di.width ? Math.min(1, (w || 1) / di.width) : 1, di && di.height ? Math.min(1, (h || 1) / di.height) : 1);
      nearU.value = camera.near;
      farU.value = camera.far;
      const prev = renderer.getRenderTarget();
      const prevAuto = renderer.autoClear;
      renderer.getClearColor(clearTmp);
      const prevA = renderer.getClearAlpha();
      renderer.setRenderTarget(softRT);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.autoClear = false;
      renderer.render(softScene, camera);
      renderer.autoClear = prevAuto;
      renderer.setClearColor(clearTmp, prevA);
      renderer.setRenderTarget(prev);
      return softRT.texture;
    },
    burst(point, normal, strength, dir, surface) {
      if (!point) return -1;
      return impact(point, normal || en.set(0, 1, 0), dir || ed.set(1, 0, 0), strength == null ? 0.6 : strength, surface || 'terrain', { slide: 0 });
    },
    setWind(x, z, strength) {
      const k = Number.isFinite(strength) ? strength : 1;
      baseWind.set((Number(x) || 0) * k, 0, (Number(z) || 0) * k);
      if (baseWind.lengthSq() < 0.04) baseWind.set(0.3, 0, 0.18);
    },
    setFalls(src) { fallSource = src || null; fallPoll = 0; },
    setTerrain(t) { terrain = t || null; photoCache.clear(); crests = null; },
    setVegetation(v) { vegetation = v || null; },
    setSky(s) { sky = s || null; },
    setWispBand(lo, hi, amount) { wispOverride = Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi, Number.isFinite(amount) ? amount : 1] : null; },
    setQuality(level) {
      tierIdx = Math.max(0, Math.min(2, level | 0));
      tier = TIERS[tierIdx];
      fieldUni.uNearN.value = tier.near;
      puffUni.uPer.value = tier.per;
      chipUni.uPerC.value = tier.chips;
      plumeUni.uPerM.value = tier.plume;
      if (!tier.soft) setSoftMode(false);
      if (tier.off) { hideAll(); for (const b of bursts) { b.end = -1; b.low = false; } burstEnd = -1; }
    },
    clear() {
      for (const b of bursts) { b.end = -1; b.low = false; b.t0 = -1e4; }
      for (const v of B.uB0.value) v.w = -1e4;
      burstEnd = -1;
      prevSubject = null;
    },
    async prewarm(renderer, camera) {
      if (!renderer || !camera) return;
      bake(renderer);
      const tmp = new THREE.Scene();
      const meshes = [];
      const add = (m, fieldStyle) => {
        const g = quad(fieldStyle);
        g.instanceCount = 1;
        const mm = new THREE.Mesh(g, m);
        mm.frustumCulled = false;
        meshes.push(mm);
        tmp.add(mm);
      };
      for (const [, hard, soft] of sprites) { add(hard, false); add(soft, false); }
      add(fieldMat, true);
      add(chipMat, true);
      try {
        if (!softRT) {
          const sz = new THREE.Vector2();
          renderer.getDrawingBufferSize(sz);
          softRT = new THREE.WebGLRenderTarget(Math.max(1, Math.round(sz.x * SOFT_SCALE)), Math.max(1, Math.round(sz.y * SOFT_SCALE)), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
          softRT.texture.name = 'vfx-soft';
          if (typeof renderer.initRenderTarget === 'function') renderer.initRenderTarget(softRT);
        }
        const prev = renderer.getRenderTarget();
        renderer.setRenderTarget(softRT);
        const p = renderer.compileAsync ? renderer.compileAsync(tmp, camera) : Promise.resolve(renderer.compile(tmp, camera));
        renderer.setRenderTarget(prev);
        await p;
      } catch (_) {}
      for (const m of meshes) m.geometry.dispose();
    },
    stats() { return Object.assign({}, stats); },
    crests() { return crests ? crests.map((c) => ({ x: c.x, y: c.y, z: c.z })) : []; },
    get quality() { return tierIdx; },
    get softActive() { return softMode; },
    dispose() {
      disposed = true;
      scene.remove(group);
      for (const [m] of sprites) m.removeFromParent();
      for (const g of [fieldGeo, chipGeo, puffGeo, wispGeo, plumeGeo, bakeGeo]) g.dispose();
      for (const m of [fieldMat, chipMat, puffHard, puffSoft, wispHard, wispSoft, plumeHard, plumeSoft, bakeMat]) m.dispose();
      if (atlasRT) atlasRT.dispose();
      if (softRT) softRT.dispose();
      atlasRT = softRT = null;
    }
  };
  api.setQuality(opts.quality == null ? 1 : opts.quality);
  return api;
}
