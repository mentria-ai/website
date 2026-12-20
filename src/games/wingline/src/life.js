import * as THREE from 'three';
import { LINES, FREE_EXITS } from './lines.js';
import { onBrandMark, brandMarkTexture } from './canopy-mesh.js';

const SPOTS_URL = new URL('../models/life/spots.json', import.meta.url).href;

const TIERS = [
  { flocks: 2, flock: 9, crows: 1, crowN: 4, eagles: 1, cowRange: 700, cowCap: 48, cowNear: 70, gliders: 0.5, pilots: 0, birdFar: 1400, smoke: 0.4 },
  { flocks: 3, flock: 13, crows: 2, crowN: 6, eagles: 1, cowRange: 1200, cowCap: 140, cowNear: 140, gliders: 1, pilots: 1, birdFar: 2000, smoke: 1 },
  { flocks: 5, flock: 17, crows: 3, crowN: 7, eagles: 2, cowRange: 1800, cowCap: 260, cowNear: 220, gliders: 1.5, pilots: 2, birdFar: 2800, smoke: 1 }
];

const SEASON_LIFE = {
  summer: { cows: 1, cowMaxAlt: 2000, paragliders: 4, choughs: 1, eagle: 1, smoke: 0 },
  autumn: { cows: 0.6, cowMaxAlt: 1500, paragliders: 3, choughs: 1, eagle: 1, smoke: 4 },
  winter: { cows: 0, cowMaxAlt: 0, paragliders: 2, choughs: 1, eagle: 0.5, smoke: 15 },
  spring: { cows: 0.5, cowMaxAlt: 1000, paragliders: 3, choughs: 1, eagle: 1, smoke: 2 }
};

const SEASON_EXTRA = {
  summer: { pilots: 1, flock: 1, crows: 1, heli: [140, 300], ceiling: 2900, wind: 1.3, low: 0 },
  autumn: { pilots: 1, flock: 1.15, crows: 1, heli: [160, 320], ceiling: 2400, wind: 1.6, low: 0 },
  winter: { pilots: 0, flock: 1.5, crows: 0.6, heli: [110, 240], ceiling: 2100, wind: 0.25, low: 1 },
  spring: { pilots: 0.6, flock: 1, crows: 1.2, heli: [150, 300], ceiling: 2600, wind: 1.4, low: 0 }
};

const BIRD_CAP = 176;
const COW_CAP = 300;
const PEOPLE_CAP = 12;
const SMOKE_PUFFS = 14;
const SMOKE_MAX = 40;
const SMOKE_CAP = SMOKE_MAX * SMOKE_PUFFS;
const SMOKE_FRAC = { summer: 0, autumn: 1 / 8, winter: 1 / 3, spring: 1 / 8 };
const HOUSES_URL = new URL('../models/buildings.json', import.meta.url).href;
const WIND_X = 0.86 * 1.3;
const WIND_Z = 0.51 * 1.3;
const TAU = Math.PI * 2;

const FALLBACK_LIGHT = `
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 skyAmbient;
uniform vec3 fogColor;
uniform float fogDensity;
uniform float fogHeight;
vec2 terrainShade(vec3 wp) { return vec2(1.0); }
vec3 terrainLightL(vec3 albedo, vec3 n, vec2 s, float ao, float lam) {
  float skyLight = 0.55 + 0.45 * n.y;
  return albedo * (sunColor * lam * s.r * 0.8 + vec3(0.62, 0.68, 0.78) * skyLight * 0.85 * ao);
}
vec3 terrainFog(vec3 col, vec3 wp) {
  float d = distance(cameraPosition, wp);
  float h = max(wp.y - fogHeight, 0.0);
  float f = 1.0 - exp(-d * fogDensity * exp(-h * 0.00045));
  return mix(col, fogColor, clamp(f, 0.0, 0.92));
}
`;

const INST_HEAD = `
attribute vec4 iPos;
attribute vec4 iFwd;
attribute vec4 iUp;
attribute vec4 iX;
uniform float uTime;
uniform float uPx;
varying vec3 vWorld;
varying vec3 vN;
vec3 rotX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
vec3 rotY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }
vec3 rotZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
vec2 rot2(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
void placeBasis(vec3 p, vec3 n, float sc, vec3 upRaw) {
  vec3 f = normalize(iFwd.xyz);
  vec3 u = normalize(upRaw - f * dot(upRaw, f));
  vec3 r = cross(u, f);
  vec3 wp = iPos.xyz + (r * p.x + u * p.y + f * p.z) * sc;
  vN = normalize(r * n.x + u * n.y + f * n.z);
  vWorld = wp;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
void placeInstance(vec3 p, vec3 n, float sc) { placeBasis(p, n, sc, iUp.xyz); }
`;

const FRAG_TAIL = `
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const BIRD_VS = INST_HEAD + `
attribute vec4 aA;
varying float vPart;
varying float vSpecies;
void main() {
  vec3 p = position;
  vec3 n = normal;
  float sp = iX.x;
  float spanK = sp > 1.5 ? 1.2 : sp > 0.5 ? 1.08 : 1.0;
  float chordK = sp > 1.5 ? 1.32 : sp > 0.5 ? 1.08 : 1.0;
  if (aA.z > 0.5) {
    float side = p.x < 0.0 ? -1.0 : 1.0;
    float s = abs(p.x);
    float ph = iFwd.w;
    float amp = iUp.w;
    float fold = iX.y;
    float a1 = amp * 0.95 * sin(ph) + iX.z;
    float a2 = amp * 0.6 * sin(ph - 0.8) + iX.z * 0.5;
    float k = spanK * (1.0 - 0.42 * fold);
    vec2 q = vec2((s - 0.03) * k, p.y);
    vec2 nq = rot2(vec2(0.0, 1.0), a1);
    q = rot2(q, a1);
    if (aA.z > 1.5) {
      vec2 e = rot2(vec2(0.17 * k, 0.0), a1);
      q = e + rot2(q - e, a2);
      nq = rot2(nq, a2);
    }
    p.x = side * (0.03 + q.x);
    p.y = q.y;
    p.z = p.z * chordK - fold * s * 0.75;
    n = vec3(side * nq.x, nq.y, 0.0);
  } else if (aA.y > 2.5 && aA.y < 3.5) {
    p.xz *= sp > 1.5 ? vec2(1.35, 1.1) : vec2(1.0);
  }
  float d = distance(iPos.xyz, cameraPosition);
  float boost = clamp(1.7 * uPx * d / (0.8 * iPos.w * spanK), 1.0, 2.4);
  vPart = aA.y;
  vSpecies = sp;
  placeInstance(p, n, iPos.w * boost);
}`;

const BIRD_FS = `
varying vec3 vWorld;
varying vec3 vN;
varying float vPart;
varying float vSpecies;
void main() {
  vec3 n = normalize(vN);
  if (dot(n, vWorld - cameraPosition) > 0.0) n = -n;
  float sp = vSpecies;
  vec3 alb = sp > 1.5 ? vec3(0.062, 0.036, 0.018) : vec3(0.014, 0.014, 0.017);
  if (vPart > 0.5 && vPart < 1.5) alb = sp < 0.5 ? vec3(0.72, 0.48, 0.02) : sp > 1.5 ? vec3(0.42, 0.36, 0.1) : vec3(0.02);
  if (vPart > 1.5 && vPart < 2.5 && sp > 1.5) alb *= 0.5;
  if (vPart > 3.5 && sp > 1.5) alb = vec3(0.3, 0.17, 0.055);
  float lam = max(dot(n, sunDir), 0.0);
  vec3 col = terrainLightL(alb, n, vec2(1.0), 1.0, lam);
  col = terrainFog(col, vWorld);
` + FRAG_TAIL + `
}`;

const COW_VS = INST_HEAD + `
attribute vec4 aA;
varying vec3 vLocal;
varying float vPart;
varying vec2 vBreed;
void main() {
  vec3 p = position;
  vec3 n = normal;
  vLocal = position;
  float part = aA.x;
  float graze = iX.x;
  float breed = iFwd.w;
  bool head = part > 0.5 && part < 1.5 || part > 3.5 && part < 4.5 || part > 8.5 && part < 9.5 || part > 10.5 && part < 11.5;
  if (part > 3.5 && part < 4.5 && breed < 0.5) p = vec3(0.0, 0.5, 0.0);
  float lick = max(-iX.z, 0.0);
  if (part > 10.5 && part < 11.5) {
    vec3 tb = vec3(0.0, 0.937, 1.403);
    float cyc = 0.5 + 0.5 * sin(uTime * 7.2 + iUp.w * 5.0);
    float tout = lick * smoothstep(0.15, 0.75, cyc);
    vec3 q = p - tb;
    q.y += q.z * q.z * 6.0 * tout;
    p = tb + q * tout;
  }
  if (head) {
    vec3 pv = vec3(0.0, 1.24, 1.12);
    float a = -0.42 * graze + 0.05 * sin(uTime * 1.9 + iUp.w * 7.0) * graze + lick * (0.22 * sin(uTime * 7.2 + iUp.w * 5.0 - 0.6) - 0.18);
    p = rotX(p - pv, a) + pv;
    n = rotX(n, a);
  }
  if (aA.y > 0.0) {
    vec3 pv = vec3(0.0, 1.18, 0.6);
    float a = (1.22 * graze - 0.1) * aA.y;
    float yw = iX.w * aA.y;
    p = rotY(rotX(p - pv, a), yw) + pv;
    n = rotY(rotX(n, a), yw);
  }
  float leg = aA.z;
  if (leg > 0.5 && leg < 4.5) {
    float off = leg < 1.5 ? 1.5708 : leg < 2.5 ? 4.7124 : leg < 3.5 ? 0.0 : 3.1416;
    float front = leg < 2.5 ? 1.0 : 0.0;
    float wk = max(iX.z, 0.0);
    float a = sin(iX.y + off) * 0.36 * wk * aA.w;
    vec3 pv = vec3(0.0, front > 0.5 ? 0.84 : 0.9, front > 0.5 ? 0.52 : -0.62);
    p = rotX(p - pv, a) + pv;
    p.y += max(0.0, cos(iX.y + off)) * 0.06 * wk * aA.w * (1.0 - smoothstep(0.0, 0.5, position.y));
    n = rotX(n, a);
  } else if (leg > 4.5) {
    vec3 pv = vec3(0.0, 1.3, -0.9);
    float t = uTime + iUp.w * 40.0;
    float a = (sin(t * 2.3) * 0.6 + sin(t * 0.71) * 0.4) * 0.3 * aA.w * smoothstep(0.2, 0.8, sin(t * 0.23) * 0.5 + 0.5);
    p = rotZ(p - pv, a) + pv;
    n = rotZ(n, a);
  }
  vPart = part;
  vBreed = vec2(breed, iUp.w);
  placeBasis(p, n, iPos.w, normalize(iUp.xyz) * 0.6 + vec3(0.0, 0.4, 0.0));
}`;

const COW_SKIN_VS = INST_HEAD + `
attribute vec4 aNor;
attribute vec4 aCol;
attribute vec4 aSkI;
attribute vec4 aSkW;
uniform highp sampler2D uBones;
uniform mat4 uRest;
uniform vec3 uTongue;
uniform vec3 uHorn;
varying vec3 vLocal;
varying float vMat;
varying vec2 vBreed;
mat4 boneAt(int f, int j) {
  ivec2 q = ivec2(j * 3, f);
  vec4 a = texelFetch(uBones, q, 0);
  vec4 b = texelFetch(uBones, q + ivec2(1, 0), 0);
  vec4 c = texelFetch(uBones, q + ivec2(2, 0), 0);
  return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
}
mat4 frameAt(float pack, float u, int j) {
  int f0 = int(mod(pack, 1024.0) + 0.5);
  int f1 = int(floor(pack / 1024.0 + 0.0001));
  return boneAt(f0, j) * (1.0 - u) + boneAt(f1, j) * u;
}
void main() {
  float mat = aCol.a;
  float breed = floor(iFwd.w + 0.001);
  float tongue = clamp(fract(iFwd.w) / 0.9, 0.0, 1.0);
  vec3 p = position;
  if (abs(mat - 7.0) < 0.5) p = uTongue + (p - uTongue) * tongue;
  if (abs(mat - 6.0) < 0.5 && breed < 0.5) p = uHorn;
  float wB = floor(iX.w + 0.0001) / 100.0;
  float uB = clamp(fract(iX.w) / 0.999, 0.0, 1.0);
  mat4 S = mat4(0.0);
  for (int k = 0; k < 4; k++) {
    float w = aSkW[k];
    if (w <= 0.0) continue;
    int j = int(aSkI[k] + 0.5);
    mat4 m = frameAt(iX.x, iX.y, j);
    if (wB > 0.001) m = m * (1.0 - wB) + frameAt(iX.z, uB, j) * wB;
    S += m * w;
  }
  vec3 sp = (S * vec4(p, 1.0)).xyz;
  vec3 sn = normalize(mat3(S) * aNor.xyz);
  vLocal = (uRest * vec4(position, 1.0)).xyz;
  vMat = mat;
  vBreed = vec2(breed, iUp.w);
  placeBasis(sp, sn, iPos.w, normalize(iUp.xyz) * 0.6 + vec3(0.0, 0.4, 0.0));
}`;

const COW_SKIN_FS = `
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vLocal;
varying float vMat;
varying vec2 vBreed;
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
bool isMat(float a, float b) { return abs(a - b) < 0.5; }
void main() {
  vec3 n = normalize(vN);
  vec3 L = vLocal;
  float breed = vBreed.x, seed = vBreed.y;
  float pn = n3(L * 2.3 + seed * 17.3) * 0.62 + n3(L * 5.5 + seed * 5.1) * 0.38;
  float fur = 0.92 + 0.16 * n3(L * vec3(9.0, 30.0, 9.0) + seed * 3.0);
  vec3 white = vec3(0.5, 0.48, 0.44) * (0.94 + 0.1 * seed);
  bool body = isMat(vMat, 0.0), light = isMat(vMat, 1.0);
  bool face = L.z > 0.95 && abs(L.x) < 0.11;
  vec3 alb;
  if (breed < 0.5) {
    vec3 red = mix(vec3(0.17, 0.058, 0.024), vec3(0.23, 0.09, 0.036), seed);
    float m = smoothstep(0.4, 0.48, pn + 0.14 * smoothstep(0.9, 1.3, L.y)) * smoothstep(0.62, 0.86, L.y);
    if (L.z > 0.95) m = face ? 0.0 : smoothstep(0.45, 0.55, n3(L * 7.0 + seed * 3.0) + 0.25 * step(1.3, L.y));
    alb = body ? mix(white, red, m) : white;
  } else if (breed < 1.5) {
    vec3 brown = mix(vec3(0.12, 0.09, 0.062), vec3(0.18, 0.145, 0.105), smoothstep(0.6, 1.35, L.y)) * (0.9 + 0.2 * seed);
    alb = body ? brown * (0.92 + 0.16 * pn) : vec3(0.34, 0.31, 0.27);
  } else {
    float m = smoothstep(0.46, 0.54, pn) * (0.35 + 0.65 * smoothstep(0.4, 0.7, L.y));
    alb = body ? mix(white, vec3(0.02, 0.019, 0.018), m) : white;
  }
  if (isMat(vMat, 3.0)) alb = L.z < 0.6 ? vec3(0.46, 0.3, 0.27) : breed > 0.5 && breed < 1.5 ? vec3(0.05, 0.043, 0.04) : vec3(0.43, 0.25, 0.21);
  if (isMat(vMat, 2.0)) alb = vec3(0.03, 0.026, 0.022);
  if (isMat(vMat, 6.0)) alb = vec3(0.44, 0.41, 0.33);
  alb *= fur;
  if (isMat(vMat, 4.0)) alb = vec3(0.01);
  if (isMat(vMat, 5.0)) alb = vec3(0.3, 0.28, 0.26);
  if (isMat(vMat, 7.0)) alb = vec3(0.42, 0.16, 0.17);
  float ao = mix(0.5, 1.0, smoothstep(0.25, 1.1, L.y));
  float lam = max(dot(n, sunDir), 0.0);
  vec3 col = terrainLightL(alb, n, terrainShade(vWorld), ao, lam);
  col = terrainFog(col, vWorld);
` + FRAG_TAIL + `
}`;

const COW_FS = `
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vLocal;
varying float vPart;
varying vec2 vBreed;
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
bool near(float p, float v) { return abs(p - v) < 0.5; }
void main() {
  vec3 n = normalize(vN);
  vec3 L = vLocal;
  float part = vPart;
  float breed = vBreed.x;
  float seed = vBreed.y;
  float pn = n3(L * 2.6 + seed * 17.3) * 0.62 + n3(L * 6.1 + seed * 5.1) * 0.38;
  float fur = 0.9 + 0.2 * n3(L * vec3(9.0, 34.0, 9.0) + seed * 3.0);
  vec3 white = vec3(0.45, 0.43, 0.39) * (0.94 + 0.12 * seed);
  bool head = near(part, 1.0);
  bool ear = near(part, 9.0);
  bool leg = near(part, 10.0);
  bool tail = near(part, 8.0);
  vec3 tipP = vec3(0.0, 0.937, 1.486);
  float muzzle = head ? 1.0 - smoothstep(0.1, 0.16, distance(L, tipP)) : 0.0;
  float nose = head ? 1.0 - smoothstep(0.05, 0.075, distance(L, tipP + vec3(0.0, 0.03, 0.02))) : 0.0;
  float eye = head ? 1.0 - smoothstep(0.016, 0.024, distance(vec3(abs(L.x), L.y, L.z), vec3(0.121, 1.236, 1.232))) : 0.0;
  bool tongue = near(part, 11.0);
  float hoof = leg ? (1.0 - smoothstep(0.075, 0.095, L.y)) : 0.0;
  float tuft = tail ? (1.0 - smoothstep(0.64, 0.7, L.y)) : 0.0;
  vec3 alb;
  if (breed < 0.5) {
    vec3 red = mix(vec3(0.24, 0.07, 0.024), vec3(0.3, 0.11, 0.035), seed);
    float m = smoothstep(0.44, 0.5, pn + 0.16 * smoothstep(0.95, 1.35, L.y));
    m *= smoothstep(0.7, 0.86, L.y);
    if (head) m = (1.0 - smoothstep(0.05, 0.1, abs(abs(L.x) - 0.11))) * (1.0 - smoothstep(0.04, 0.1, abs(L.z - 1.25))) * step(1.17, L.y) * 0.9;
    if (ear) m = 1.0;
    if (leg) m = 0.0;
    if (tail) m = 1.0 - tuft;
    alb = mix(white, red, m);
    alb = mix(alb, vec3(0.4, 0.25, 0.21), muzzle);
  } else if (breed < 1.5) {
    vec3 brown = mix(vec3(0.12, 0.085, 0.058), vec3(0.17, 0.13, 0.092), smoothstep(1.0, 1.4, L.y)) * (0.9 + 0.2 * seed);
    if (head || ear) brown *= 0.72;
    if (leg) brown *= mix(1.0, 0.55, (1.0 - smoothstep(0.2, 0.5, L.y)));
    alb = brown * (0.92 + 0.16 * pn);
    alb = mix(alb, vec3(0.38, 0.35, 0.31), muzzle * (1.0 - nose));
    alb = mix(alb, vec3(0.026, 0.022, 0.02), nose);
    if (tail) alb = mix(alb, vec3(0.03, 0.025, 0.02), tuft);
  } else {
    float m = smoothstep(0.47, 0.53, pn);
    if (leg) m *= smoothstep(0.35, 0.55, L.y);
    if (head) m = max(m, 0.7 * (1.0 - smoothstep(0.03, 0.06, abs(L.x))));
    if (tail) m *= 1.0 - tuft;
    alb = mix(white, vec3(0.018, 0.017, 0.016), m);
    alb = mix(alb, vec3(0.2, 0.15, 0.14), muzzle);
  }
  if (head && breed < 0.5) alb = mix(alb, vec3(0.2, 0.12, 0.1), nose);
  alb = mix(alb, vec3(0.012, 0.01, 0.009), eye);
  if (tongue) alb = vec3(0.42, 0.16, 0.17);
  alb = mix(alb, vec3(0.028, 0.024, 0.021), hoof);
  if (near(part, 4.0)) alb = mix(vec3(0.42, 0.39, 0.32), vec3(0.04), smoothstep(1.43, 1.48, L.y));
  if (near(part, 5.0)) alb = breed > 0.5 && breed < 1.5 ? vec3(0.2, 0.14, 0.11) : vec3(0.42, 0.25, 0.21);
  if (near(part, 6.0)) alb = vec3(0.28, 0.19, 0.06);
  if (near(part, 7.0)) alb = vec3(0.045, 0.028, 0.018);
  alb *= fur;
  float ao = mix(0.45, 1.0, smoothstep(0.45, 1.15, L.y));
  if (leg) ao = mix(0.55, 0.9, smoothstep(0.0, 0.7, L.y));
  float lam = max(dot(n, sunDir), 0.0);
  vec3 col = terrainLightL(alb, n, terrainShade(vWorld), ao, lam);
  col = terrainFog(col, vWorld);
` + FRAG_TAIL + `
}`;

const PEOPLE_VS = INST_HEAD + `
attribute vec4 aA;
varying vec4 vA;
varying vec3 vCol0;
varying vec3 vCol1;
varying float vPattern;
const vec3 PAL[12] = vec3[12](vec3(0.72, 0.72, 0.7), vec3(0.58, 0.035, 0.03), vec3(0.78, 0.52, 0.02), vec3(0.025, 0.1, 0.45), vec3(0.82, 0.22, 0.015), vec3(0.32, 0.56, 0.03), vec3(0.02, 0.02, 0.022), vec3(0.02, 0.36, 0.5), vec3(0.45, 0.035, 0.22), vec3(0.012, 0.025, 0.1), vec3(0.18, 0.18, 0.18), vec3(0.02, 0.22, 0.18));
const vec3 DESIGN[10] = vec3[10](vec3(0.0, 1.0, 0.0), vec3(2.0, 3.0, 1.0), vec3(4.0, 0.0, 2.0), vec3(5.0, 6.0, 3.0), vec3(3.0, 0.0, 1.0), vec3(1.0, 6.0, 2.0), vec3(0.0, 7.0, 3.0), vec3(8.0, 0.0, 0.0), vec3(9.0, 2.0, 1.0), vec3(11.0, 0.0, 2.0));
void main() {
  vec3 p = position;
  vec3 n = normal;
  float kind = iFwd.w;
  float part = aA.x;
  bool tandem = iX.w > 9.5;
  bool show = kind > 0.5 && kind < 1.5 ? part > 2.5 && part < 3.5 : part < 2.5 || (part > 3.5 && tandem && kind < 0.5);
  if (part < 1.5) {
    if (iX.x < 0.8 && (part < 0.5 || aA.w > 0.5)) p.z = 0.95 - aA.z * 3.1 - (part < 0.5 ? 0.0 : 0.04);
    float open = kind > 2.5 ? 1.0 : iX.z;
    float sk = iX.x * mix(0.28, 1.0, open);
    float hk = iX.y * mix(0.72, 1.0, open);
    float zk = mix(0.55, 1.0, open) * mix(0.92, 1.0, step(0.8, iX.x));
    float wy = clamp((p.y - 1.45) / 6.2, 0.0, 1.0);
    p.x *= sk;
    p.z *= mix(1.0, zk, part < 0.5 ? 1.0 : wy);
    p.y = 1.45 + (p.y - 1.45) * hk;
    if (part < 0.5) p.y -= (1.0 - open) * abs(aA.y) * 0.8 * hk;
    if (kind > 2.5) {
      float c = 1.0 - iX.z;
      p = rotX(p - vec3(0.0, 1.45, 0.0), -c * 1.5) + vec3(0.0, 1.45 - c * 1.25, -c * 0.6);
      n = rotX(n, -c * 1.5);
    }
  }
  if (!show) p = vec3(0.0);
  vec3 dsn = DESIGN[int(clamp(mod(iX.w, 10.0), 0.0, 9.0))];
  vCol0 = PAL[int(dsn.x)];
  vCol1 = PAL[int(dsn.y)];
  vPattern = dsn.z;
  vA = aA;
  float d = distance(iPos.xyz, cameraPosition);
  float boost = kind > 0.5 && kind < 1.5 ? clamp(2.6 * uPx * d / 1.5, 1.0, 2.6) : 1.0;
  placeInstance(p, n, iPos.w * boost);
}`;

const PEOPLE_FS = `
varying vec3 vWorld;
varying vec3 vN;
varying vec4 vA;
varying vec3 vCol0;
varying vec3 vCol1;
varying float vPattern;
void main() {
  vec3 n = normalize(vN);
  vec3 V = normalize(vWorld - cameraPosition);
  float back = 0.0;
  if (dot(n, V) > 0.0) { n = -n; back = 1.0; }
  float part = vA.x;
  vec3 alb;
  float trans = 0.0;
  if (part < 0.5) {
    float u = vA.y;
    float c = vA.z;
    float au = abs(u);
    float m = 0.0;
    if (vPattern < 0.5) m = step(0.38, au);
    else if (vPattern < 1.5) m = step(0.5, fract(au * 1.1 + c * 0.55));
    else if (vPattern < 2.5) m = step(0.62, fract(au * 2.6 + 0.2));
    else m = max(step(c, 0.28), step(0.8, au));
    alb = mix(vCol0, vCol1, m);
    float cell = abs(fract((u * 0.5 + 0.5) * 38.0) - 0.5) * 2.0;
    alb *= mix(0.82, 1.0, smoothstep(0.0, 0.4, cell));
    float bottom = step(vA.w, 0.0);
    alb *= mix(1.0, 0.78, bottom);
    alb = mix(alb, vec3(0.01), bottom * step(c, 0.035) * step(0.3, fract((u * 0.5 + 0.5) * 38.0)));
    trans = 0.55;
  } else if (part < 1.5) {
    alb = vec3(0.25, 0.25, 0.24);
  } else {
    float sub = vA.y;
    alb = sub < 0.5 ? vec3(0.025, 0.026, 0.03) : sub < 1.5 ? vCol0 * 0.6 + 0.02 : sub < 2.5 ? vCol1 : vec3(0.35, 0.22, 0.16);
    if (part > 2.5 && part < 3.5 && sub > 0.5 && sub < 1.5) alb = mix(vCol0, vCol1, step(0.62, abs(vA.z)));
    if (part > 3.5) alb = sub < 0.5 ? vec3(0.03, 0.035, 0.05) : sub < 1.5 ? vec3(0.08, 0.12, 0.2) : vec3(0.45, 0.45, 0.43);
  }
  float lam = max(dot(n, sunDir), 0.0);
  vec3 col = terrainLightL(alb, n, vec2(1.0), 1.0, lam);
  float glow = pow(max(dot(V, sunDir), 0.0), 3.0) * trans;
  col += alb * sunColor * glow * 0.9;
  col = terrainFog(col, vWorld);
` + FRAG_TAIL + `
}`;

const HELI_VS = `
attribute vec4 aA;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vLocal;
varying float vPart;
varying vec3 vLN;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vLocal = position;
  vLN = normal;
  vPart = aA.x;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const HELI_FS = `
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vLocal;
varying vec3 vLN;
varying float vPart;
float box2(vec2 p, vec2 lo, vec2 hi) { return step(lo.x, p.x) * step(p.x, hi.x) * step(lo.y, p.y) * step(p.y, hi.y); }
void main() {
  vec3 n = normalize(vN);
  vec3 L = vLocal;
  vec3 V = normalize(cameraPosition - vWorld);
  if (dot(n, V) < 0.0) n = -n;
  vec3 white = vec3(0.74, 0.75, 0.76);
  vec3 red = vec3(0.52, 0.03, 0.026);
  vec3 dark = vec3(0.045, 0.047, 0.05);
  float hull = step(vPart, 0.5);
  float belt = 1.2 + 0.32 * smoothstep(-0.4, -2.6, L.z);
  float band = step(abs(L.y - belt), 0.07 + 0.03 * smoothstep(0.5, -2.0, L.z));
  vec3 alb = red;
  alb = mix(alb, white, band * step(L.z, 2.0));
  alb = mix(alb, dark, step(abs(L.y - belt + 0.095), 0.018) * step(-2.3, L.z));
  if (L.z < -5.9 && L.y > 2.45) alb = white;
  if (vPart > 3.5) alb = abs(L.x) > 0.95 ? white : red;
  if (vPart > 4.5) alb = mix(white, red, step(L.y, 2.06));
  if (vPart > 0.5 && vPart < 1.5) alb = dark;
  if (vPart > 1.5 && vPart < 2.5) alb = mix(red, white, band);
  float side = step(0.45, abs(L.x)) * step(abs(vLN.z), 0.75);
  float wind = step(1.3, L.z) * step(0.98 - 0.1 * smoothstep(1.8, 2.3, L.z), L.y);
  float frontW = side * box2(vec2(L.z, L.y), vec2(0.55, 1.3), vec2(1.3, 1.97));
  float rearW = side * box2(vec2(L.z, L.y), vec2(-1.3, 1.32), vec2(0.55, 1.92));
  float roofW = box2(vec2(L.z, L.y), vec2(0.62, 1.99), vec2(1.3, 9.0)) * step(abs(L.x), 0.48);
  float frame = step(abs(L.z - 1.3), 0.04) * step(1.0, L.y) + step(abs(L.z - 0.55), 0.035) * side + step(abs(L.z + 0.45), 0.03) * side + step(abs(L.x), 0.025) * step(1.3, L.z) * step(1.2, L.y);
  float glass = clamp(max(max(wind, frontW), max(rearW, roofW)) - frame, 0.0, 1.0) * hull;
  float door = step(0.45, L.x) * box2(vec2(L.z, L.y), vec2(-0.45, 0.68), vec2(0.55, 1.99)) * hull;
  float panelGlass = step(1.5, vPart) * step(vPart, 2.5) * box2(vec2(L.z, L.y), vec2(-1.45, 1.32), vec2(-0.5, 1.9));
  glass = max(glass, panelGlass);
  float lam = max(dot(n, sunDir), 0.0);
  vec3 col = terrainLightL(alb, n, vec2(1.0), 1.0, lam);
  vec3 R = reflect(-V, n);
  col += sunColor * pow(max(dot(R, sunDir), 0.0), 60.0) * 0.06 * (1.0 - step(0.5, vPart) * step(vPart, 1.5));
  float fres = 0.04 + 0.6 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
  vec3 env = mix(fogColor * 0.22, fogColor * 0.85 + skyAmbient * 0.2, smoothstep(-0.1, 0.35, R.y));
  vec3 gcol = vec3(0.01, 0.013, 0.018) * (skyAmbient + sunColor * lam * 0.3) + env * (0.08 + 0.9 * fres) + sunColor * pow(max(dot(R, sunDir), 0.0), 240.0) * 0.9;
  col = mix(col, gcol, glass);
  vec3 inside = vec3(0.02, 0.021, 0.024) * skyAmbient * 0.6;
  inside += vec3(0.05, 0.05, 0.055) * box2(vec2(L.z, L.y), vec2(-0.35, 0.72), vec2(0.15, 1.3)) * skyAmbient * 0.5;
  col = mix(col, inside, door);
  col = terrainFog(col, vWorld);
` + FRAG_TAIL + `
}`;

const ROTOR_VS = `
attribute vec4 aA;
varying vec3 vWorld;
varying vec3 vR;
varying float vFace;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vR = aA.xyz;
  float a = aA.x * 6.2831853;
  vec3 rn = normalize(mat3(modelMatrix) * vec3(cos(a), 0.0, sin(a)));
  vFace = abs(dot(rn, normalize(cameraPosition - wp.xyz)));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const ROTOR_FS = `
uniform vec2 uSpin;
varying vec3 vWorld;
varying vec3 vR;
varying float vFace;
void main() {
  if (vR.z > 1.5) {
    float v = vR.y;
    float st = fract(vR.x * 37.0 + sin(vR.x * 91.0) * 0.3);
    float flow = fract(v * 3.0 - uSpin.x * 0.035 + st);
    float wash = (1.0 - smoothstep(0.0, 1.0, v)) * smoothstep(0.0, 0.08, v) * (0.5 + 0.5 * smoothstep(0.3, 0.7, flow) * (1.0 - smoothstep(0.7, 1.0, flow)));
    vec3 wc = (skyAmbient * 0.9 + sunColor * 0.25) * 0.55;
    wc = terrainFog(wc, vWorld);
    gl_FragColor = vec4(wc, 0.05 * wash * smoothstep(0.25, 0.9, vFace));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  float r = length(vR.xy);
  float spin = vR.z > 0.5 ? uSpin.y : uSpin.x;
  float blades = vR.z > 0.5 ? 2.0 : 3.0;
  float a = atan(vR.y, vR.x + 1e-5);
  float ph = fract((a - spin) * blades / 6.2831853);
  float streak = exp(-ph * 3.0) + exp(-(1.0 - ph) * 40.0) * 0.6;
  float inner = smoothstep(0.03, 0.08, r);
  float outer = 1.0 - smoothstep(0.975, 0.995, r);
  float bands = 0.93 + 0.07 * sin(r * 55.0);
  float edge = smoothstep(0.94, 0.965, r);
  float cover = (0.27 + 0.08 * (1.0 - r) + streak * (0.38 + 0.25 * (1.0 - r))) * bands + 0.2 * edge;
  float alpha = min(cover, 0.88) * inner * outer;
  vec3 col = vec3(0.032, 0.033, 0.036) * (sunColor * max(sunDir.y, 0.15) * 0.8 + skyAmbient);
  col = terrainFog(col, vWorld);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SMOKE_VS = `
attribute vec4 aA;
attribute vec4 iPos;
attribute vec4 iFwd;
attribute vec4 iUp;
attribute vec4 iX;
uniform float uTime;
varying vec3 vWorld;
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying vec3 vRight;
varying vec3 vUpV;
void main() {
  float life = iFwd.w;
  float age = mod(uTime + iPos.w * life, life);
  float k = age / life;
  float h = iFwd.z * age * (1.0 - 0.15 * k);
  vec3 c = iPos.xyz;
  c.y += h;
  c.xz += iFwd.xy * age;
  c.x += sin(uTime * 0.37 + iPos.w * 40.0) * 0.25 * k;
  c.z += cos(uTime * 0.31 + iPos.w * 31.0) * 0.25 * k;
  float size = mix(0.25, 1.5, smoothstep(0.0, 12.0, h));
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float a = iPos.w * 6.2831 + uTime * 0.05 * (fract(iPos.w * 7.0) - 0.5);
  float ca = cos(a), sa = sin(a);
  vec2 q = vec2(ca * aA.x - sa * aA.y, sa * aA.x + ca * aA.y);
  vec3 wp = c + (right * q.x + up * q.y) * size;
  vAlpha = 0.22 * smoothstep(0.0, 2.0, h) * (1.0 - smoothstep(2.0, 16.5, h)) * iX.x;
  vUv = aA.xy;
  vSeed = iPos.w;
  vRight = right;
  vUpV = up;
  vWorld = wp;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

const SMOKE_FS = `
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying vec3 vRight;
varying vec3 vUpV;
varying vec3 vWorld;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float r = length(vUv);
  float nz = n2(vUv * 2.1 + vSeed * 23.0) * 0.62 + n2(vUv * 4.7 - vSeed * 11.0) * 0.38;
  float a = (1.0 - smoothstep(0.15, 1.0, r + (nz - 0.5) * 0.7)) * vAlpha;
  if (a < 0.004) discard;
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vRight * vUv.x + vUpV * vUv.y + V * 0.8);
  float lam = clamp(dot(n, sunDir) * 0.5 + 0.55, 0.0, 1.0);
  vec3 alb = vec3(0.3, 0.34, 0.4);
  vec3 col = terrainLightL(alb, n, vec2(1.0), 1.0, lam);
  col = terrainFog(col, vWorld);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const COW_SHADOW_VS = `
attribute vec4 aA;
attribute vec4 iPos;
attribute vec4 iFwd;
attribute vec4 iUp;
attribute vec4 iX;
uniform vec3 sunDir;
varying vec2 vQ;
varying vec3 vWorld;
void main() {
  vec3 n = normalize(iUp.xyz);
  vec3 f = normalize(iFwd.xyz - n * dot(iFwd.xyz, n));
  vec3 r = cross(n, f);
  vec3 s = -sunDir / max(sunDir.y, 0.25);
  s -= n * dot(s, n);
  float sc = iPos.w;
  vec3 c = iPos.xyz + n * 0.07 + s * 0.62 * sc + f * 0.12 * sc;
  vec3 sd = normalize(s + f * 0.001);
  float along = 0.9 + 0.55 * abs(dot(sd, r));
  vec3 wp = c + (r * aA.x * 0.62 * along + f * aA.y * 1.2) * sc;
  vQ = aA.xy;
  vWorld = wp;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

const COW_SHADOW_FS = `
varying vec2 vQ;
varying vec3 vWorld;
void main() {
  float r = length(vQ);
  float a = (1.0 - smoothstep(0.3, 1.0, r)) * 0.42 * terrainShade(vWorld).r;
  if (a < 0.003) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`;

function builder() {
  const P = [];
  const A = [];
  const I = [];
  return {
    v(x, y, z, a0 = 0, a1 = 0, a2 = 0, a3 = 0) {
      P.push(x, y, z);
      A.push(a0, a1, a2, a3);
      return P.length / 3 - 1;
    },
    tri(a, b, c) { I.push(a, b, c); },
    quad(a, b, c, d) { I.push(a, b, c, a, c, d); },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4));
      g.setIndex(I);
      g.computeVertexNormals();
      return g;
    }
  };
}

function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm3(a) { const l = len3(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

function loft(b, rings, seg, attr, caps = [true, true]) {
  const ids = [];
  rings.forEach((R, ri) => {
    const row = [];
    const e = R.e || 2;
    for (let k = 0; k < seg; k++) {
      const t = (k / seg) * TAU;
      const ct = Math.cos(t), st = Math.sin(t);
      const px = Math.sign(ct) * Math.pow(Math.abs(ct), 2 / e) * R.rx;
      const py = Math.sign(st) * Math.pow(Math.abs(st), 2 / e) * (st >= 0 ? R.ry : (R.ryb == null ? R.ry : R.ryb));
      const x = R.c[0] + R.u[0] * px + R.w[0] * py;
      const y = R.c[1] + R.u[1] * px + R.w[1] * py;
      const z = R.c[2] + R.u[2] * px + R.w[2] * py;
      const a = attr(ri, x, y, z);
      row.push(b.v(x, y, z, a[0], a[1], a[2], a[3]));
    }
    ids.push(row);
  });
  for (let r = 0; r < rings.length - 1; r++) {
    for (let k = 0; k < seg; k++) {
      const k1 = (k + 1) % seg;
      b.quad(ids[r][k], ids[r][k1], ids[r + 1][k1], ids[r + 1][k]);
    }
  }
  if (caps[0] && rings[0].rx > 1e-4) {
    const R = rings[0];
    const a = attr(0, R.c[0], R.c[1], R.c[2]);
    const c = b.v(R.c[0], R.c[1], R.c[2], a[0], a[1], a[2], a[3]);
    for (let k = 0; k < seg; k++) b.tri(c, ids[0][(k + 1) % seg], ids[0][k]);
  }
  const L = rings.length - 1;
  if (caps[1] && rings[L].rx > 1e-4) {
    const R = rings[L];
    const a = attr(L, R.c[0], R.c[1], R.c[2]);
    const c = b.v(R.c[0], R.c[1], R.c[2], a[0], a[1], a[2], a[3]);
    for (let k = 0; k < seg; k++) b.tri(c, ids[L][k], ids[L][(k + 1) % seg]);
  }
}

const COW_VISIT = { range: 60, max: 2, reach: 1.65, trot: 1.25, walk: 0.7, lick: [7, 4] };
const COW_WALK_V = 0.9;
const COW_WANDER_V = 0.85;
const HERD_URL = new URL('../models/life/cow', import.meta.url).href;
const AX = [1, 0, 0], AY = [0, 1, 0], AZ = [0, 0, 1], ANZ = [0, 0, -1], ANY = [0, -1, 0];

function zRings(list, e) {
  return list.map(([z, y, rx, ry, ryb, x]) => ({ c: [x || 0, y, z], u: AX, w: AY, rx, ry, ryb, e }));
}

function smooth01(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function buildCow(detail) {
  const b = builder();
  const neckW = (z) => smooth01(0.58, 1.08, z);
  const S = detail ? 14 : 6;
  loft(b, zRings([
    [-0.93, 1.13, 0.09, 0.09, 0.1],
    [-0.88, 1.13, 0.24, 0.22, 0.27],
    [-0.72, 1.12, 0.31, 0.29, 0.38],
    [-0.45, 1.08, 0.34, 0.3, 0.44],
    [-0.1, 1.06, 0.37, 0.32, 0.47],
    [0.22, 1.07, 0.36, 0.33, 0.46],
    [0.48, 1.09, 0.31, 0.34, 0.43],
    [0.68, 1.07, 0.24, 0.3, 0.37],
    [0.8, 1.04, 0.12, 0.2, 0.25]
  ], detail ? 2.15 : 2.4), S, () => [0, 0, 0, 0]);
  loft(b, zRings([
    [0.5, 1.18, 0.23, 0.27, 0.36],
    [0.78, 1.2, 0.19, 0.22, 0.33],
    [0.98, 1.23, 0.145, 0.17, 0.25],
    [1.12, 1.26, 0.12, 0.15, 0.16]
  ], 2.2), detail ? 12 : 6, (ri, x, y, z) => [0, neckW(z), 0, 0], [false, false]);
  {
    const hd = norm3([0, -0.72, 0.69]);
    const hw = norm3(cross3(hd, AX));
    const P0 = [0, 1.34, 1.1];
    const HR = detail
      ? [[0.0, 0.085, 0.06, 0.1, 2.4], [0.07, 0.12, 0.07, 0.15, 2.4], [0.17, 0.128, 0.065, 0.17, 2.4], [0.29, 0.105, 0.06, 0.14, 2.5], [0.4, 0.085, 0.055, 0.115, 2.6], [0.49, 0.095, 0.06, 0.105, 2.8], [0.545, 0.09, 0.055, 0.09, 2.8], [0.565, 0.06, 0.035, 0.06, 2.6], [0.575, 0.0, 0.0, 0.0, 2.4]]
      : [[0.0, 0.09, 0.06, 0.1, 2.2], [0.17, 0.125, 0.065, 0.16, 2.2], [0.4, 0.085, 0.055, 0.11, 2.4], [0.55, 0.09, 0.05, 0.085, 2.6], [0.575, 0.0, 0.0, 0.0, 2.4]];
    loft(b, HR.map(([t, rx, ry, ryb, e]) => ({ c: [P0[0] + hd[0] * t, P0[1] + hd[1] * t, P0[2] + hd[2] * t], u: AX, w: hw, rx, ry, ryb, e })), detail ? 12 : 7, () => [1, 1, 0, 0], [true, false]);
    if (detail) {
      const tip = [P0[0] + hd[0] * 0.5, P0[1] + hd[1] * 0.5 - hw[1] * 0.06, P0[2] + hd[2] * 0.5 - hw[2] * 0.06];
      const TG = [[0.0, 0.0, 0.0], [0.02, 0.03, 0.012], [0.09, 0.036, 0.013], [0.15, 0.03, 0.011], [0.19, 0.016, 0.008], [0.2, 0.0, 0.0]];
      loft(b, TG.map(([t, rx, ry]) => ({ c: [tip[0] + hd[0] * t, tip[1] + hd[1] * t, tip[2] + hd[2] * t], u: AX, w: hw, rx, ry, e: 2 })), 6, () => [11, 1, 0, 0], [false, false]);
    }
  }
  const legs = [
    [0.18, 0.52, 1, false], [-0.18, 0.52, 2, false], [0.18, -0.62, 3, true], [-0.18, -0.62, 4, true]
  ];
  for (const [lx, lz, id, back] of legs) {
    const prof = back
      ? [[0.98, 0.0, 0.18], [0.74, 0.05, 0.14], [0.6, -0.04, 0.095], [0.5, -0.12, 0.066], [0.42, -0.11, 0.055], [0.26, -0.08, 0.046], [0.12, -0.06, 0.054], [0.07, -0.03, 0.05], [0.0, 0.0, 0.062]]
      : [[0.92, 0.0, 0.15], [0.7, 0.01, 0.105], [0.52, 0.0, 0.068], [0.43, 0.01, 0.072], [0.33, 0.0, 0.05], [0.24, 0.0, 0.046], [0.12, 0.02, 0.054], [0.07, 0.03, 0.05], [0.0, 0.05, 0.062]];
    const use = detail ? prof : [prof[0], prof[2], prof[5], prof[8]];
    const ix = lx * (back ? 0.92 : 1);
    const rings = use.map(([y, dz, r]) => ({ c: [ix, y, lz + dz], u: AX, w: AZ, rx: r * (y > 0.5 ? 0.85 : 1), ry: r * 1.15, e: 2 }));
    loft(b, rings, detail ? 6 : 4, (ri) => [10, 0, id, ri === 0 ? 0 : 1], [false, true]);
  }
  if (detail) {
    loft(b, zRings([
      [-0.58, 0.64, 0.0, 0.0, 0.0],
      [-0.53, 0.63, 0.09, 0.06, 0.08],
      [-0.43, 0.62, 0.12, 0.07, 0.11],
      [-0.33, 0.63, 0.09, 0.06, 0.08],
      [-0.28, 0.64, 0.0, 0.0, 0.0]
    ], 2), 8, () => [5, 0, 0, 0]);
    const tail = [[1.32, -0.9, 0.035], [1.0, -0.95, 0.024], [0.72, -0.97, 0.02], [0.66, -0.97, 0.045], [0.5, -0.975, 0.035], [0.42, -0.975, 0.0]];
    loft(b, tail.map(([y, z, r]) => ({ c: [0, y, z], u: AX, w: AZ, rx: r, ry: r, e: 2 })), 5, (ri, x, y) => [8, 0, 5, Math.min(1, (1.32 - y) / 0.9)], [false, false]);
    for (const s of [1, -1]) {
      const ear = [[0.075, 1.335, 1.115, 0.03, 0.012], [0.15, 1.315, 1.11, 0.058, 0.016], [0.24, 1.285, 1.1, 0.06, 0.014], [0.3, 1.262, 1.095, 0.035, 0.01], [0.325, 1.255, 1.093, 0.0, 0.0]];
      loft(b, ear.map(([x, y, z, ry, rz]) => ({ c: [x * s, y, z], u: AY, w: s > 0 ? AZ : ANZ, rx: ry, ry: rz, e: 2 })), 6, () => [9, 1, 0, 0], [true, false]);
      const hd = norm3([0.7 * s, 0.55, 0.25]);
      const hu = norm3(cross3(hd, AZ));
      const hw = cross3(hd, hu);
      const hb = [0.085 * s, 1.37, 1.12];
      const horn = [[0, 0.028], [0.09, 0.02], [0.17, 0.0]];
      loft(b, horn.map(([t, r]) => ({ c: [hb[0] + hd[0] * t, hb[1] + hd[1] * t + t * t * 0.9, hb[2] + hd[2] * t], u: hu, w: hw, rx: r, ry: r, e: 2 })), 5, () => [4, 1, 0, 0], [true, false]);
    }
    loft(b, zRings([[0.86, 1.212, 0.185, 0.212, 0.315], [0.93, 1.222, 0.172, 0.2, 0.3]], 2.2), 12, (ri, x, y, z) => [7, neckW(z), 0, 0], [false, false]);
    const bell = [[0.95, 0.036], [0.91, 0.05], [0.82, 0.066], [0.8, 0.0]];
    loft(b, bell.map(([y, r]) => ({ c: [0, y, 0.92], u: AX, w: AZ, rx: r, ry: r * 0.8, e: 2.4 })), 6, (ri, x, y, z) => [6, neckW(z), 0, 0], [true, false]);
  } else {
    const tail = [[1.32, -0.9, 0.04], [0.8, -0.96, 0.025], [0.5, -0.97, 0.0]];
    loft(b, tail.map(([y, z, r]) => ({ c: [0, y, z], u: AX, w: AZ, rx: r, ry: r, e: 2 })), 3, (ri, x, y) => [8, 0, 5, Math.min(1, (1.32 - y) / 0.9)], [false, false]);
  }
  return b.geometry();
}

function buildBird() {
  const b = builder();
  const rings = [
    [-0.15, 0.0, 0.012, 0.01, 0.01, 3],
    [-0.13, 0.0, 0.024, 0.022, 0.02, 0],
    [-0.06, -0.004, 0.044, 0.04, 0.042, 0],
    [0.02, -0.004, 0.048, 0.045, 0.047, 0],
    [0.07, 0.0, 0.03, 0.032, 0.03, 4],
    [0.11, 0.008, 0.034, 0.036, 0.032, 4],
    [0.15, 0.005, 0.026, 0.03, 0.022, 0],
    [0.165, 0.0, 0.012, 0.012, 0.01, 1],
    [0.215, -0.004, 0.0, 0.0, 0.0, 1]
  ];
  loft(b, rings.map(([z, y, rx, ry, ryb]) => ({ c: [0, y, z], u: AX, w: AY, rx, ry, ryb, e: 2 })), 6, (ri) => [0, rings[ri][5], 0, 0]);
  for (const s of [1, -1]) {
    const inner = [[0.03, 0.012, 0.045], [0.2, 0.0, 0.05], [0.2, 0.01, -0.006], [0.03, 0.014, -0.012], [0.2, 0.0, -0.07], [0.03, 0.0, -0.078]];
    const ii = inner.map(([x, y, z]) => b.v(x * s, y, z, 0, 0, 1, s));
    if (s > 0) { b.quad(ii[0], ii[1], ii[2], ii[3]); b.quad(ii[3], ii[2], ii[4], ii[5]); } else { b.quad(ii[0], ii[3], ii[2], ii[1]); b.quad(ii[3], ii[5], ii[4], ii[2]); }
    const outer = [[0.2, 0.05], [0.4, -0.01], [0.418, -0.042], [0.372, -0.05], [0.39, -0.076], [0.332, -0.074], [0.338, -0.098], [0.2, -0.07]];
    const oi = outer.map(([x, z], k) => b.v(x * s, 0, z, 0, k >= 2 && k <= 6 ? 2 : 0, 2, s));
    const oc = b.v(0.285 * s, 0.009, -0.028, 0, 0, 2, s);
    for (let k = 0; k < oi.length; k++) { const k1 = (k + 1) % oi.length; if (s > 0) b.tri(oc, oi[k], oi[k1]); else b.tri(oc, oi[k1], oi[k]); }
  }
  const tail = [[0.018, -0.13], [0.066, -0.25], [0.0, -0.235], [-0.066, -0.25], [-0.018, -0.13]];
  const ti = tail.map(([x, z]) => b.v(x, 0, z, 0, 3, 0, 0));
  b.tri(ti[0], ti[1], ti[2]);
  b.tri(ti[0], ti[2], ti[4]);
  b.tri(ti[4], ti[2], ti[3]);
  return b.geometry();
}

function buildPeople() {
  const b = builder();
  const N = 18, R = 6.4, ARC = 1.72, WY = 7.7;
  const prof = [[0.8, 0.045, -0.01], [0.55, 0.085, -0.025], [0.3, 0.11, -0.04], [0.12, 0.095, -0.045], [0.04, 0.055, -0.03]];
  const rows = [];
  const station = [];
  for (let s = 0; s <= N; s++) {
    const t = (s / N) * 2 - 1;
    const th = t * ARC / 2;
    const cx = R * Math.sin(th), cy = WY - R + R * Math.cos(th);
    const nx = Math.sin(th), ny = Math.cos(th);
    const c = 2.7 * Math.sqrt(Math.max(0.05, 1 - (t * 0.94) * (t * 0.94)));
    const le = 0.3 * 2.7 - 0.25 * t * t;
    const pt = (f, off) => [cx + nx * off * c, cy + ny * off * c, le - f * c];
    const ring = [];
    const add = (f, off, surf) => { const p = pt(f, off); ring.push(b.v(p[0], p[1], p[2], 0, t, f, surf)); };
    add(1, 0, 1);
    for (const [f, top] of prof) add(f, top, 1);
    add(0, 0, 1);
    for (let k = prof.length - 1; k >= 0; k--) add(prof[k][0], prof[k][2], -1);
    rows.push(ring);
    station.push({ t, cx, cy, nx, ny, c, le });
  }
  const M = rows[0].length;
  for (let s = 0; s < N; s++) {
    for (let k = 0; k < M; k++) {
      const k1 = (k + 1) % M;
      b.quad(rows[s][k], rows[s][k1], rows[s + 1][k1], rows[s + 1][k]);
    }
  }
  for (const [s, dir] of [[0, -1], [N, 1]]) {
    const st = station[s];
    const c = b.v(st.cx, st.cy + st.ny * 0.03 * st.c, st.le - 0.4 * st.c, 0, st.t, 0.4, 1);
    for (let k = 0; k < M; k++) {
      const k1 = (k + 1) % M;
      if (dir < 0) b.tri(c, rows[s][k1], rows[s][k]); else b.tri(c, rows[s][k], rows[s][k1]);
    }
  }
  const lineAt = (t, f) => {
    const th = t * ARC / 2;
    const cx = R * Math.sin(th), cy = WY - R + R * Math.cos(th);
    const c = 2.7 * Math.sqrt(Math.max(0.05, 1 - (t * 0.94) * (t * 0.94)));
    const le = 0.3 * 2.7 - 0.25 * t * t;
    return [cx - Math.sin(th) * 0.03 * c, cy - Math.cos(th) * 0.03 * c, le - f * c];
  };
  const W = 0.018;
  for (const side of [1, -1]) {
    for (const t of [0.1, 0.32, 0.55, 0.76, 0.95]) {
      for (const f of [0.12, 0.5, 0.92]) {
        const top = lineAt(t * side, f);
        const bot = f > 0.8 ? [0.3 * side, 1.42, -0.12] : [0.22 * side, 1.5, f < 0.3 ? 0.06 : -0.04];
        for (const [wx, wz] of [[W, 0], [0, W]]) {
          const a = b.v(top[0] - wx, top[1], top[2] - wz, 1, t * side, f, 1);
          const c2 = b.v(top[0] + wx, top[1], top[2] + wz, 1, t * side, f, 1);
          const d = b.v(bot[0] + wx, bot[1], bot[2] + wz, 1, 0, 0, 0);
          const e = b.v(bot[0] - wx, bot[1], bot[2] - wz, 1, 0, 0, 0);
          b.quad(a, c2, d, e);
        }
      }
    }
  }
  const seated = (part, dz, dy, arms) => {
    loft(b, zRings([
      [-0.42, 1.14, 0.0, 0.0, 0.0],
      [-0.36, 1.12, 0.17, 0.2, 0.2],
      [-0.1, 1.05, 0.22, 0.2, 0.22],
      [0.3, 1.0, 0.2, 0.14, 0.16],
      [0.75, 1.02, 0.14, 0.1, 0.12],
      [0.93, 1.04, 0.0, 0.0, 0.0]
    ].map((r) => [r[0] + dz, r[1] + dy, r[2], r[3], r[4]]), 2.4), 8, () => [part, 0, 0, 0]);
    const yr = (list, sub) => loft(b, list.map(([y, rx, rz, z]) => ({ c: [0, y + dy, (z || 0) + dz], u: AZ, w: AX, rx: rz, ry: rx, e: 2 })), 7, () => [part, sub, 0, 0]);
    yr([[1.12, 0.17, 0.12, -0.12], [1.45, 0.19, 0.12, -0.08], [1.58, 0.1, 0.08, -0.05]], 1);
    yr([[1.56, 0.0, 0.0, -0.04], [1.6, 0.11, 0.12, -0.04], [1.7, 0.14, 0.15, -0.04], [1.8, 0.11, 0.12, -0.04], [1.85, 0.0, 0.0, -0.04]], 2);
    if (!arms) return;
    for (const s of [1, -1]) {
      const a0 = [0.18 * s, 1.5 + dy, -0.05 + dz], a1 = [0.3 * s, 1.62 + dy, 0.02 + dz], a2 = [0.3 * s, 1.47 + dy, -0.12 + dz];
      loft(b, [a0, a1, a2].map((c, i) => ({ c, u: AX, w: AZ, rx: i === 2 ? 0.035 : 0.05, ry: 0.05, e: 2 })), 5, () => [part, 1, 0, 0]);
    }
  };
  seated(2, 0, 0, true);
  seated(4, 0.62, -0.14, false);
  loft(b, zRings([
    [-0.92, 0.0, 0.05, 0.04, 0.04],
    [-0.6, 0.0, 0.09, 0.07, 0.07],
    [-0.15, 0.0, 0.15, 0.1, 0.1],
    [0.3, 0.01, 0.2, 0.12, 0.11],
    [0.55, 0.01, 0.16, 0.1, 0.1],
    [0.62, 0.01, 0.07, 0.06, 0.06]
  ], 2.2), 8, (ri, x, y, z) => [3, 1, x, 0], [true, false]);
  loft(b, zRings([[0.6, 0.03, 0.0, 0.0, 0.0], [0.66, 0.04, 0.1, 0.1, 0.09], [0.8, 0.04, 0.12, 0.12, 0.11], [0.93, 0.03, 0.0, 0.0, 0.0]], 2), 7, () => [3, 2, 0, 0]);
  for (const s of [1, -1]) {
    const arm = [[0.15, 0.52], [0.78, 0.25], [0.76, 0.17], [0.18, -0.2]].map(([x, z]) => b.v(x * s, 0.0, z, 3, 1, x * s, 0));
    b.tri(arm[0], arm[1], arm[2]);
    b.tri(arm[0], arm[2], arm[3]);
  }
  const leg = [[0.14, -0.18], [0.28, -0.88], [0.0, -0.8], [-0.28, -0.88], [-0.14, -0.18]].map(([x, z]) => b.v(x, -0.01, z, 3, 1, x, 0));
  b.tri(leg[0], leg[1], leg[2]);
  b.tri(leg[0], leg[2], leg[4]);
  b.tri(leg[4], leg[2], leg[3]);
  return b.geometry();
}

function buildHeli() {
  const b = builder();
  const tube = (pts, r, part) => loft(b, pts.map((p, i) => {
    const q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)];
    const d = norm3([q[0] - o[0], q[1] - o[1], q[2] - o[2]]);
    const u = norm3(cross3(d, Math.abs(d[1]) > 0.9 ? AX : AY));
    const w = cross3(d, u);
    return { c: p, u, w, rx: r, ry: r, e: 2 };
  }), 6, () => [part, 0, 0, 0]);
  loft(b, zRings([
    [-6.72, 1.95, 0.0, 0.0, 0.0],
    [-6.62, 1.95, 0.13, 0.15, 0.14],
    [-6.0, 1.9, 0.16, 0.18, 0.17],
    [-4.5, 1.82, 0.22, 0.24, 0.22],
    [-3.0, 1.74, 0.3, 0.32, 0.28],
    [-2.3, 1.66, 0.46, 0.46, 0.36],
    [-1.8, 1.56, 0.66, 0.6, 0.5],
    [-1.2, 1.46, 0.88, 0.72, 0.72],
    [-0.5, 1.4, 0.95, 0.76, 0.8],
    [0.3, 1.38, 0.96, 0.78, 0.8],
    [1.0, 1.36, 0.93, 0.8, 0.76],
    [1.6, 1.32, 0.83, 0.75, 0.66],
    [2.0, 1.25, 0.63, 0.61, 0.5],
    [2.26, 1.18, 0.36, 0.38, 0.32],
    [2.36, 1.16, 0.0, 0.0, 0.0]
  ], 2.6), 20, () => [0, 0, 0, 0]);
  loft(b, zRings([
    [-2.5, 1.98, 0.0, 0.0, 0.0],
    [-2.3, 2.0, 0.3, 0.22, 0.06],
    [-1.6, 2.08, 0.52, 0.36, 0.08],
    [-0.4, 2.1, 0.56, 0.36, 0.08],
    [0.5, 2.1, 0.38, 0.16, 0.06],
    [0.62, 2.1, 0.0, 0.0, 0.0]
  ], 2.4), 12, () => [5, 0, 0, 0]);
  loft(b, [[2.4, 0.1], [2.95, 0.08]].map(([y, r]) => ({ c: [0, y, -0.25], u: AZ, w: AX, rx: r, ry: r, e: 2 })), 8, () => [1, 0, 0, 0]);
  loft(b, [[2.9, 0.0], [2.92, 0.34], [3.02, 0.3], [3.04, 0.0]].map(([y, r]) => ({ c: [0, y, -0.25], u: AZ, w: AX, rx: r, ry: r, e: 2 })), 10, () => [1, 0, 0, 0], [false, false]);
  for (let k = 0; k < 3; k++) {
    const a = k * TAU / 3 + 0.4, ca = Math.cos(a), sa = Math.sin(a);
    tube([[ca * 0.18, 2.98, -0.25 + sa * 0.18], [ca * 0.36, 2.99, -0.25 + sa * 0.36]], 0.035, 1);
  }
  const plate = (pts, th, axis, part) => {
    const off = axis === 'x' ? [th, 0, 0] : [0, th, 0];
    const top = pts.map(([x, y, z]) => b.v(x + off[0], y + off[1], z + off[2], part));
    const bot = pts.map(([x, y, z]) => b.v(x - off[0], y - off[1], z - off[2], part));
    for (let k = 1; k < pts.length - 1; k++) { b.tri(top[0], top[k], top[k + 1]); b.tri(bot[0], bot[k + 1], bot[k]); }
    for (let k = 0; k < pts.length; k++) { const k1 = (k + 1) % pts.length; b.quad(top[k], bot[k], bot[k1], top[k1]); }
  };
  plate([[0, 1.98, -6.05], [0, 2.05, -6.55], [0, 3.05, -6.95], [0, 3.08, -6.62], [0, 2.3, -6.1]], 0.045, 'x', 0);
  plate([[0, 1.9, -6.1], [0, 1.88, -6.6], [0, 1.3, -6.8], [0, 1.32, -6.55]], 0.04, 'x', 0);
  plate([[-1.15, 1.86, -5.25], [1.15, 1.86, -5.25], [1.15, 1.86, -5.68], [-1.15, 1.86, -5.68]], 0.03, 'y', 4);
  for (const sx of [1, -1]) plate([[1.16 * sx, 1.72, -5.3], [1.16 * sx, 2.08, -5.38], [1.16 * sx, 2.06, -5.7], [1.16 * sx, 1.74, -5.68]], 0.025, 'x', 0);
  loft(b, [[-0.3, 0.1], [-0.05, 0.1]].map(([x, r]) => ({ c: [x, 2.24, -6.45], u: AY, w: AZ, rx: r, ry: r, e: 2 })), 8, () => [1, 0, 0, 0]);
  for (const sx of [1, -1]) {
    tube([[1.08 * sx, 0.05, -1.95], [1.08 * sx, 0.05, 1.25], [1.08 * sx, 0.12, 1.5], [1.08 * sx, 0.3, 1.66]], 0.05, 1);
    for (const z of [0.85, -1.05]) tube([[1.06 * sx, 0.07, z], [0.98 * sx, 0.42, z], [0.66 * sx, 0.62, z]], 0.045, 1);
  }
  for (const z of [0.85, -1.05]) tube([[-0.66, 0.62, z], [0.66, 0.62, z]], 0.045, 1);
  plate([[1.12, 0.16, -0.45], [1.42, 0.16, -0.45], [1.42, 0.16, 0.2], [1.12, 0.16, 0.2]], 0.025, 'y', 1);
  tube([[1.12, 0.07, -0.42], [1.3, 0.16, -0.42]], 0.025, 1);
  tube([[1.12, 0.07, 0.17], [1.3, 0.16, 0.17]], 0.025, 1);
  const hullX = (z) => {
    const t = Math.min(1, Math.max(0, (-z - 0.5) / 0.7));
    return 0.95 + (0.88 - 0.95) * t;
  };
  const panel = [];
  for (let i = 0; i <= 6; i++) {
    const z = -1.52 + (i / 6) * 1.1;
    for (let j = 0; j <= 4; j++) {
      const y = 0.76 + (j / 4) * 1.18;
      const dy = (y - 1.42) / 0.8;
      const x = hullX(z) * Math.sqrt(Math.max(0.05, 1 - Math.pow(Math.abs(dy), 2.6))) + 0.05;
      panel.push(b.v(x, y, z, 2));
    }
  }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
    const a = i * 5 + j, c = a + 5;
    b.quad(a + panel[0], c + panel[0], c + 1 + panel[0], a + 1 + panel[0]);
  }
  return b.geometry();
}

function buildRotors() {
  const b = builder();
  const disc = (cx, cy, cz, r, axis, which) => {
    const seg = 36;
    const c = b.v(cx, cy, cz, 0, 0, which, 0);
    const ids = [];
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      if (axis === 'y') ids.push(b.v(cx + ca * r, cy, cz + sa * r, ca, sa, which, 0));
      else ids.push(b.v(cx, cy + ca * r, cz + sa * r, ca, sa, which, 0));
    }
    for (let k = 0; k < seg; k++) b.tri(c, ids[(k + 1) % seg], ids[k]);
  };
  disc(0, 3.0, -0.25, 5.35, 'y', 0);
  disc(-0.3, 2.24, -6.45, 0.93, 'x', 1);
  const seg = 28, rows = 5;
  const ids = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    const y = 2.9 - v * 9.0, r = 5.0 + v * 2.2;
    const row = [];
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * TAU;
      row.push(b.v(Math.cos(a) * r, y, -0.25 + Math.sin(a) * r, k / seg, v, 2, 0));
    }
    ids.push(row);
  }
  for (let j = 0; j < rows; j++) for (let k = 0; k < seg; k++) b.quad(ids[j][k], ids[j][k + 1], ids[j + 1][k + 1], ids[j + 1][k]);
  return b.geometry();
}

function buildQuad() {
  const b = builder();
  const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => b.v(0, 0, 0, x, y, 0, 0));
  b.quad(q[0], q[1], q[2], q[3]);
  return b.geometry();
}

function instanced(base, cap, mat) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(base.index);
  for (const k of Object.keys(base.attributes)) geo.setAttribute(k, base.attributes[k]);
  const arr = new Float32Array(cap * 16);
  const buf = new THREE.InstancedInterleavedBuffer(arr, 16, 1);
  buf.setUsage(THREE.DynamicDrawUsage);
  ['iPos', 'iFwd', 'iUp', 'iX'].forEach((nm, i) => geo.setAttribute(nm, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  geo.instanceCount = 0;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = true;
  mesh.visible = false;
  return { geo, arr, buf, cap, mesh, n: 0, tris: base.index.count / 3, lo: [0, 0, 0], hi: [0, 0, 0], pad: 2 };
}

function beginWrite(s) {
  s.n = 0;
  s.lo[0] = s.lo[1] = s.lo[2] = Infinity;
  s.hi[0] = s.hi[1] = s.hi[2] = -Infinity;
}

function writeInst(s, x, y, z, sc, fx, fy, fz, fw, ux, uy, uz, uw, a, b2, c, d) {
  if (s.n >= s.cap) return;
  const o = s.n * 16;
  const A = s.arr;
  A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = sc;
  A[o + 4] = fx; A[o + 5] = fy; A[o + 6] = fz; A[o + 7] = fw;
  A[o + 8] = ux; A[o + 9] = uy; A[o + 10] = uz; A[o + 11] = uw;
  A[o + 12] = a; A[o + 13] = b2; A[o + 14] = c; A[o + 15] = d;
  s.n++;
  if (x < s.lo[0]) s.lo[0] = x; if (x > s.hi[0]) s.hi[0] = x;
  if (y < s.lo[1]) s.lo[1] = y; if (y > s.hi[1]) s.hi[1] = y;
  if (z < s.lo[2]) s.lo[2] = z; if (z > s.hi[2]) s.hi[2] = z;
}

function endWrite(s) {
  s.geo.instanceCount = s.n;
  s.mesh.visible = s.n > 0;
  if (!s.n) return;
  const bs = s.geo.boundingSphere;
  bs.center.set((s.lo[0] + s.hi[0]) / 2, (s.lo[1] + s.hi[1]) / 2, (s.lo[2] + s.hi[2]) / 2);
  bs.radius = len3(s.hi[0] - s.lo[0], s.hi[1] - s.lo[1], s.hi[2] - s.lo[2]) / 2 + s.pad;
  if (!Number.isFinite(bs.radius) || !Number.isFinite(bs.center.x + bs.center.y + bs.center.z)) { bs.center.set(0, 0, 0); bs.radius = 1e7; }
  s.buf.clearUpdateRanges();
  s.buf.addUpdateRange(0, s.n * 16);
  s.buf.needsUpdate = true;
}

function len2(x, y) { return Math.sqrt(x * x + y * y); }
function len3(x, y, z) { return Math.sqrt(x * x + y * y + z * z); }

function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

export function createLife(scene, terrain, env, opts = {}) {
  const group = new THREE.Group();
  group.name = 'life';
  scene.add(group);
  let level = clamp(opts.quality == null ? 1 : opts.quality | 0, 0, 2);
  group.visible = true;
  let tier = TIERS[level];
  let enabled = true;
  let disposed = false;
  let ready = false;
  let failed = null;
  let spots = null;
  let seasonCtl = opts.season || null;
  let seasonName = '';
  let SL = Object.assign({}, SEASON_LIFE.summer, SEASON_EXTRA.summer);
  let smokeDirty = true;
  let clock = 0;
  let frameNo = 0;
  let screen = 'title';
  let firstFill = true;
  let rand = mulberry(9137);

  const fallbackSun = { value: new THREE.Vector3(0.52, 0.7, 0.49).normalize() };
  const U = {
    sunDir: env.sunDir || fallbackSun,
    sunColor: env.sunColor || { value: new THREE.Color(1, 0.95, 0.86) },
    fogColor: env.fogColor || { value: new THREE.Color(0.66, 0.74, 0.84) },
    fogDensity: env.fogDensity || { value: 0.000085 },
    fogHeight: env.fogHeight || { value: 600 },
    uTime: { value: 0 },
    uPx: { value: 0.0011 }
  };
  let lightGLSL = FALLBACK_LIGHT;
  if (typeof terrain.lightingGLSL === 'string' && typeof terrain.shadeUniforms === 'function') {
    try { Object.assign(U, terrain.shadeUniforms()); lightGLSL = terrain.lightingGLSL; } catch (_) { lightGLSL = FALLBACK_LIGHT; }
  }
  const rotorU = Object.assign({}, U, { uSpin: { value: new THREE.Vector2() } });
  const birdMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: BIRD_VS, fragmentShader: lightGLSL + BIRD_FS, side: THREE.DoubleSide });
  const cowMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: COW_VS, fragmentShader: lightGLSL + COW_FS });
  const peopleMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: PEOPLE_VS, fragmentShader: lightGLSL + PEOPLE_FS, side: THREE.DoubleSide });
  const heliMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: HELI_VS, fragmentShader: lightGLSL + HELI_FS, side: THREE.DoubleSide });
  const rotorMat = new THREE.ShaderMaterial({ uniforms: rotorU, vertexShader: ROTOR_VS, fragmentShader: lightGLSL + ROTOR_FS, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  const smokeMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: SMOKE_VS, fragmentShader: lightGLSL + SMOKE_FS, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  const geos = { bird: buildBird(), cowNear: buildCow(true), cowFar: buildCow(false), people: buildPeople(), heli: buildHeli(), rotor: buildRotors(), quad: buildQuad() };
  const slots = {
    birds: instanced(geos.bird, BIRD_CAP, birdMat),
    cowNear: instanced(geos.cowNear, 64, cowMat),
    cowFar: instanced(geos.cowFar, COW_CAP, cowMat),
    people: instanced(geos.people, PEOPLE_CAP, peopleMat),
    smoke: instanced(geos.quad, SMOKE_CAP, smokeMat)
  };
  slots.people.pad = 12;
  slots.smoke.pad = 30;
  slots.smoke.mesh.renderOrder = 2;
  const shadowMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: COW_SHADOW_VS, fragmentShader: lightGLSL + COW_SHADOW_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const shadowGeo = new THREE.InstancedBufferGeometry();
  shadowGeo.setIndex(geos.quad.index);
  shadowGeo.setAttribute('position', geos.quad.attributes.position);
  shadowGeo.setAttribute('aA', geos.quad.attributes.aA);
  ['iPos', 'iFwd', 'iUp', 'iX'].forEach((nm, i) => shadowGeo.setAttribute(nm, new THREE.InterleavedBufferAttribute(slots.cowNear.buf, 4, i * 4)));
  shadowGeo.instanceCount = 0;
  shadowGeo.boundingSphere = slots.cowNear.geo.boundingSphere;
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.matrixAutoUpdate = false;
  shadowMesh.visible = false;
  shadowMesh.renderOrder = 1;
  for (const s of Object.values(slots)) group.add(s.mesh);
  const heliMesh = new THREE.Mesh(geos.heli, heliMat);
  const rotorMesh = new THREE.Mesh(geos.rotor, rotorMat);
  const dropMesh = new THREE.Mesh(geos.heli, heliMat);
  const dropRotor = new THREE.Mesh(geos.rotor, rotorMat);
  dropRotor.renderOrder = 3;
  for (const m of [heliMesh, rotorMesh, dropMesh, dropRotor]) { m.matrixAutoUpdate = false; m.visible = false; m.frustumCulled = true; group.add(m); }
  const markMat = new THREE.MeshStandardMaterial({ map: brandMarkTexture(), color: 0xf2f1ec, roughness: 0.6, metalness: 0, transparent: true, alphaTest: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  markMat.name = 'heli-mark';
  const markGeo = new THREE.PlaneGeometry(1.4, 0.35);
  const heliMarks = [];
  for (const host of [heliMesh, dropMesh]) for (const sx of [1, -1]) {
    const mk = new THREE.Mesh(markGeo, markMat);
    mk.position.set(0.283 * sx, 1.77, -3.6);
    mk.rotation.y = sx * (Math.PI / 2 + 0.0528);
    mk.visible = false;
    mk.renderOrder = 2;
    host.add(mk);
    heliMarks.push(mk);
  }
  onBrandMark(() => { for (const mk of heliMarks) mk.visible = true; });
  group.add(shadowMesh);
  const allMeshes = [...Object.values(slots).map((sl) => sl.mesh), shadowMesh, heliMesh, rotorMesh, dropMesh, dropRotor];
  let warm = 3;
  let warmed = false;
  rotorMesh.renderOrder = 3;

  let herd = null;
  Promise.all([fetch(HERD_URL + '.json').then((r) => (r.ok ? r.json() : null)), fetch(HERD_URL + '.bin').then((r) => (r.ok ? r.arrayBuffer() : null))])
    .then(([h, bin]) => { if (h && bin && !disposed) installHerd(h, bin); })
    .catch((err) => console.warn('[life] herd', err));
  function installHerd(h, bin) {
    const TYPES = { Float32Array, Int8Array, Uint8Array, Uint16Array, Uint32Array };
    const part = (i) => new TYPES[h.layout[i][0]](bin, h.offsets[i], h.layout[i][1]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(part(0), 3));
    g.setAttribute('aNor', new THREE.BufferAttribute(part(1), 4, true));
    g.setAttribute('aCol', new THREE.BufferAttribute(part(2), 4, false));
    g.setAttribute('aSkI', new THREE.BufferAttribute(part(3), 4, false));
    g.setAttribute('aSkW', new THREE.BufferAttribute(part(4), 4, true));
    g.setIndex(new THREE.BufferAttribute(part(5), 1));
    const tex = new THREE.DataTexture(part(6), h.joints * 3, h.frames, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    const mat = new THREE.ShaderMaterial({
      uniforms: Object.assign({}, U, { uBones: { value: tex }, uRest: { value: new THREE.Matrix4().fromArray(h.restFix) }, uTongue: { value: new THREE.Vector3().fromArray(h.tongue || [0, 0, 0]) }, uHorn: { value: new THREE.Vector3().fromArray(h.horn || [0, 0, 0]) } }),
      vertexShader: COW_SKIN_VS, fragmentShader: lightGLSL + COW_SKIN_FS
    });
    const slot = slots.cowNear, old = slot.mesh;
    const ns = instanced(g, slot.cap, mat);
    group.remove(old);
    Object.assign(slot, ns);
    group.add(slot.mesh);
    allMeshes[allMeshes.indexOf(old)] = slot.mesh;
    ['iPos', 'iFwd', 'iUp', 'iX'].forEach((nm, i) => shadowGeo.setAttribute(nm, new THREE.InterleavedBufferAttribute(slot.buf, 4, i * 4)));
    shadowGeo.boundingSphere = slot.geo.boundingSphere;
    herd = { clips: h.clips, tex, mat, geo: g, walkV: h.clips.walk && h.clips.walk.v > 0.2 ? h.clips.walk.v : COW_WALK_V };
    cowsDirty = true;
    warm = Math.max(warm, 2);
  }
  function herdPack(name, t, o, k) {
    const cl = herd.clips[name];
    const u = t / cl.dur;
    const f = (u - Math.floor(u)) * cl.n;
    const i0 = Math.floor(f) % cl.n, i1 = (i0 + 1) % cl.n;
    o[k] = cl.start + i0 + (cl.start + i1) * 1024;
    o[k + 1] = f - Math.floor(f);
  }
  function cowClip(c) {
    if (c.state === 'graze') return 'eat';
    if (c.state === 'lick') return c.lie ? 'eat' : 'idle';
    if ((c.state === 'walk' || c.state === 'come') && c.walk > 0.12) return 'walk';
    return c.idleClip || 'idle';
  }
  function animCow(c, dt, v) {
    const clip = cowClip(c);
    if (!c.ca) { c.ca = clip; c.ta = c.seed * 7.3; c.cb = clip; c.tb = 0; c.wb = 0; c.oscK = 0; }
    const rate = clip === 'walk' ? Math.max(0.3, v / herd.walkV) : 0.92 + 0.16 * c.seed;
    if (clip !== c.ca) { c.cb = c.ca; c.tb = c.ta; c.rb = c.ra || 1; c.wb = 1; c.ca = clip; c.ta = clip === 'eat' ? c.seed * 4 : 0; c.oscK = 0; }
    c.ra = rate;
    c.ta += dt * rate;
    if (c.wb > 0) { c.tb += dt * (c.rb || 1); c.wb = Math.max(0, c.wb - dt / 0.4); }
    else if (c.state === 'lick' && !c.lie) c.oscK = Math.min(1, c.oscK + dt * 2.5);
    else c.oscK = Math.max(0, c.oscK - dt * 2.5);
  }
  const _hp = new Float32Array(4);
  function herdInst(c) {
    herdPack(c.ca, c.ta, _hp, 0);
    let w = 0;
    if (c.wb > 0.005) { herdPack(c.cb, c.tb, _hp, 2); w = c.wb * c.wb * (3 - 2 * c.wb); }
    else if (c.oscK > 0.005) {
      const ph = clock * 6.2 + c.seed * 9;
      herdPack('low', c.ta, _hp, 2);
      w = c.oscK * (c.lick || 0) * (0.3 + 0.32 * (0.5 + 0.5 * Math.sin(ph)));
    } else { _hp[2] = _hp[0]; _hp[3] = _hp[1]; }
    const lk = c.lick || 0;
    const tg = lk > 0.01 ? lk * smooth01(0.25, 0.8, 0.5 + 0.5 * Math.sin(clock * 6.2 + c.seed * 9 - 0.9)) : 0;
    c.tongue = tg;
    return Math.round(Math.min(1, w) * 100) + Math.min(0.998, _hp[3]) * 0.999;
  }

  function mulberry(a) {
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const cam = new THREE.Vector3();
  const frustum = new THREE.Frustum();
  const projScreen = new THREE.Matrix4();
  const tmpV = new THREE.Vector3();
  const pilot = { x: 0, y: -1e6, z: 0, vx: 0, vy: 0, vz: 0, speed: 0, mode: 'ready', on: false, heading: 0 };

  const birds = [];
  for (let i = 0; i < BIRD_CAP; i++) {
    birds.push({ sit: false, hdir: 0, hopT: 0, hv: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0, ph: hash1(i) * TAU, amp: 0.5, ampT: 0.5, burst: 0, roll: 0, rollT: 0, fold: 0, gh: -1e6, seed: hash1(i + 50), ex: 0, ey: 0, ez: 0, used: false });
  }
  let freeBirds = birds.slice();
  const flocks = [];
  const eagles = [];

  function takeBird() { const b = freeBirds.pop(); if (b) b.used = true; return b; }
  function giveBird(b) { b.used = false; b.sit = false; freeBirds.push(b); }

  function seasonUniform(k, d) {
    const s = env.season;
    if (s && s[k] && typeof s[k].value === 'number') return s[k].value;
    return d;
  }

  function inferSeason() {
    const s = env.season;
    if (!s) return null;
    if (typeof s.name === 'string') return s.name;
    const snow = seasonUniform('snowAmount', 0), line = seasonUniform('snowLine', 3000), aut = seasonUniform('autumn', 0), green = seasonUniform('green', 0.7), flow = seasonUniform('waterFlow', 0.5);
    if (snow > 0.55 && line < 1500) return 'winter';
    if (aut > 0.5) return 'autumn';
    if (snow > 0.25 || (green > 0.85 && flow > 0.8)) return 'spring';
    return 'summer';
  }

  let seasonHooked = null;
  function resolveSeason(ctx) {
    const s = (ctx && ctx.season) || seasonCtl;
    if (s && typeof s === 'object' && s !== seasonHooked && typeof s.onChange === 'function') {
      seasonHooked = s;
      try { s.onChange(() => { seasonName = ''; }); } catch (_) {}
    }
    let name = null;
    if (typeof s === 'string') name = s;
    else if (s && typeof s.name === 'string') name = s.name;
    if (!name) name = inferSeason();
    if (!SEASON_LIFE[name]) name = 'summer';
    if (name !== seasonName) {
      seasonName = name;
      let lp = null;
      try { lp = s && typeof s === 'object' && s.params && s.params.life ? s.params.life : null; } catch (_) { lp = null; }
      SL = Object.assign({}, SEASON_LIFE[name], lp || {}, SEASON_EXTRA[name]);
      herdDirty = true;
      flockDirty = true;
      smokeDirty = true;
      heli.next = Math.min(heli.next, clock + 30 + rand() * 60);
    }
  }

  function snowAt(y) {
    const amount = seasonUniform('snowAmount', 0);
    if (amount <= 0) return 0;
    const line = seasonUniform('snowLine', 3100), soft = Math.max(1, seasonUniform('snowSoft', 220));
    return amount * smooth01(line - soft, line + soft, y);
  }

  function eagleOn() {
    if (!(SL.eagle < 1)) return SL.eagle > 0;
    return hash1(Math.floor(clock / 150) * 3.1 + 7) < SL.eagle;
  }

  const corridor = { key: '', seg: [] };
  function updateCorridor(ctx) {
    const run = ctx && ctx.run;
    const line = run && run.line;
    let key = '';
    if (line && !line.free && line.exit && line.gates) key = 'line:' + line.id;
    else if (line && line.free) key = 'free:' + line.name;
    if (key === corridor.key) return;
    corridor.key = key;
    corridor.seg.length = 0;
    const pts = [];
    if (key.startsWith('line:')) {
      pts.push([line.exit.x, line.exit.y, line.exit.z]);
      for (const g of line.gates) pts.push([g.x, g.y, g.z]);
      if (line.landing) pts.push([line.landing.x, terrain.getHeight(line.landing.x, line.landing.z) + 20, line.landing.z]);
    } else if (key.startsWith('free:')) {
      const ex = FREE_EXITS.find((e) => e.name === line.name) || FREE_EXITS.find((e) => line.name && line.name.indexOf(e.name) >= 0);
      if (ex) {
        pts.push([ex.x, ex.y, ex.z]);
        pts.push([ex.x - Math.sin(ex.heading) * 1400, ex.y - 520, ex.z - Math.cos(ex.heading) * 1400]);
        pts.push([ex.x - Math.sin(ex.heading) * 2600, ex.y - 900, ex.z - Math.cos(ex.heading) * 2600]);
      }
    }
    for (let i = 0; i < pts.length - 1; i++) corridor.seg.push(pts[i].concat(pts[i + 1]));
  }

  const rep = { x: 0, y: 0, z: 0, m: 0 };
  function segPush(x, y, z, s, R) {
    const dx = s[3] - s[0], dy = s[4] - s[1], dz = s[5] - s[2];
    const l2 = dx * dx + dy * dy + dz * dz;
    let t = l2 > 0 ? ((x - s[0]) * dx + (y - s[1]) * dy + (z - s[2]) * dz) / l2 : 0;
    t = clamp(t, 0, 1);
    const qx = x - (s[0] + dx * t), qy = (y - (s[1] + dy * t)) * 0.5, qz = z - (s[2] + dz * t);
    const d = len3(qx, qy, qz);
    if (d >= R) return;
    const k = (R - d) / R;
    const h = len2(qx, qz) || 1;
    rep.x += (qx / h) * k;
    rep.z += (qz / h) * k;
    rep.y += (qy >= 0 ? 1 : -1) * k * 0.35;
  }
  const pseg = [0, 0, 0, 0, 0, 0];
  function avoid(x, y, z, R) {
    rep.x = rep.y = rep.z = 0;
    for (const s of corridor.seg) segPush(x, y, z, s, R);
    if (pilot.on) {
      pseg[0] = pilot.x; pseg[1] = pilot.y; pseg[2] = pilot.z;
      pseg[3] = pilot.x + pilot.vx * 7; pseg[4] = pilot.y + pilot.vy * 7; pseg[5] = pilot.z + pilot.vz * 7;
      segPush(x, y, z, pseg, R * 1.15);
    }
    rep.m = len3(rep.x, rep.y, rep.z);
    return rep.m;
  }

  function corridorDist(x, z) {
    let best = Infinity;
    for (const s of corridor.seg) {
      const dx = s[3] - s[0], dz = s[5] - s[2];
      const l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? clamp(((x - s[0]) * dx + (z - s[2]) * dz) / l2, 0, 1) : 0;
      best = Math.min(best, len2(x - (s[0] + dx * t), z - (s[2] + dz * t)));
    }
    return best;
  }

  const viewSphere = new THREE.Sphere();
  function inView(x, y, z, r) {
    viewSphere.center.set(x, y, z);
    viewSphere.radius = r;
    return frustum.intersectsSphere(viewSphere);
  }

  function ground(x, z) { return terrain.getHeight(x, z); }
  function groundCoarse(x, z) { return terrain.heightCoarse ? terrain.heightCoarse(x, z) : terrain.getHeight(x, z); }

  let flockDirty = true;
  let flockCheck = 0;

  function makeFlock(kind, anchor, size) {
    const f = { kind, anchor, members: [], mode: 'air', gt: 15 + rand() * 30, lx: anchor.x, ly: anchor.y, lz: anchor.z, par: (rand() * 2) | 0, phase: rand() * TAU, omega: TAU / (38 + rand() * 30), L: kind === 0 ? 110 + rand() * 90 : 70 + rand() * 50, D: 45 + rand() * 35, H: kind === 0 ? 30 : 10, scatter: 0, tx: 0, ty: 0, tz: 0, cx: anchor.x, cy: anchor.y, cz: anchor.z, dist: 0, calls: 0 };
    flockTarget(f);
    for (let i = 0; i < size; i++) {
      const b = takeBird();
      if (!b) break;
      b.x = f.tx + (rand() - 0.5) * 30;
      b.y = f.ty + (rand() - 0.5) * 12;
      b.z = f.tz + (rand() - 0.5) * 30;
      const ha = kind === 0 ? Math.atan2(-(anchor.nz || 0), anchor.nx || 1) : rand() * TAU;
      const sp = kind === 0 ? 10 : 8;
      b.vx = Math.sin(ha) * sp + (rand() - 0.5) * 2;
      b.vy = 0;
      b.vz = Math.cos(ha) * sp + (rand() - 0.5) * 2;
      b.gh = -1e6;
      b.roll = 0; b.rollT = 0; b.fold = 0; b.amp = 0.6; b.burst = 0; b.sit = false;
      f.members.push(b);
    }
    return f;
  }

  function flockTarget(f) {
    const a = f.anchor;
    const w = clock * f.omega + f.phase;
    if (f.kind === 0) {
      const tx = -a.nz, tz = a.nx;
      const along = Math.sin(w) * f.L;
      const out = f.D + Math.sin(w * 2 + 1.3) * 18;
      f.tx = a.x + tx * along + a.nx * out;
      f.tz = a.z + tz * along + a.nz * out;
      f.ty = a.y * 0.35 + a.top * 0.65 - 25 + Math.sin(w * 0.7 + f.phase * 2) * f.H;
    } else {
      f.tx = a.x + Math.cos(w) * f.L;
      f.tz = a.z + Math.sin(w * 0.8) * f.L * 0.8;
      f.ty = a.y + 22 + Math.sin(w * 1.3) * f.H;
    }
  }

  function manageFlocks() {
    if (!spots) return;
    const want = [];
    const nChough = tier.flocks;
    const nCrow = Math.round(tier.crows * SL.crows);
    const size = Math.min(26, Math.round(tier.flock * SL.flock));
    const crowSize = Math.max(3, Math.round(tier.crowN * SL.crows));
    const far = tier.birdFar * 1.25;
    const pick = (list, n, kind) => {
      const scored = [];
      for (const a of list) {
        const d = len3(a.x - cam.x, a.z - cam.z, (a.y - cam.y) * 0.5);
        const low = kind === 0 && SL.low ? Math.max(0, (a.top || a.y) - 1500) * 1.5 : 0;
        if (d < far) scored.push([d + low, a]);
      }
      scored.sort((p, q) => p[0] - q[0]);
      for (let i = 0; i < Math.min(n, scored.length); i++) want.push([kind, scored[i][1]]);
    };
    pick(spots.cliffs, SL.choughs > 0 ? nChough : 0, 0);
    pick(spots.meadows, nCrow, 1);
    for (let i = flocks.length - 1; i >= 0; i--) {
      const f = flocks[i];
      const k = want.findIndex((w) => w[1] === f.anchor && w[0] === f.kind);
      const wantSize = f.kind === 0 ? size : crowSize;
      if (k >= 0 || f.dist < 450) {
        if (k >= 0) want.splice(k, 1);
        while (f.members.length > wantSize) giveBird(f.members.pop());
        while (f.members.length < wantSize) {
          const b = takeBird();
          if (!b) break;
          const o = f.members[0];
          b.x = (o ? o.x : f.tx) + (rand() - 0.5) * 8; b.y = (o ? o.y : f.ty) + (rand() - 0.5) * 4; b.z = (o ? o.z : f.tz) + (rand() - 0.5) * 8;
          b.vx = o ? o.vx : 0; b.vy = 0; b.vz = o ? o.vz : 8; b.gh = -1e6; b.roll = 0; b.rollT = 0; b.fold = 0; b.burst = 0;
          f.members.push(b);
        }
        if (k < 0 && f.dist >= 450) { for (const b of f.members) giveBird(b); flocks.splice(i, 1); }
      } else {
        for (const b of f.members) giveBird(b);
        flocks.splice(i, 1);
      }
    }
    for (const [kind, a] of want) flocks.push(makeFlock(kind, a, kind === 0 ? size : crowSize));
    const nE = tier.eagles;
    while (eagles.length > nE) eagles.pop();
    while (eagles.length < nE) eagles.push({ x: cam.x, y: cam.y + 300, z: cam.z + 900, vx: 0, vy: 0, vz: 0, cx: cam.x, cy: cam.y + 300, cz: cam.z + 900, gx: 0, gy: 0, gz: 0, th: rand() * TAU, r: 70 + rand() * 40, dir: rand() < 0.5 ? -1 : 1, ph: 0, amp: 0, flapT: 8 + rand() * 20, idx: eagles.length, placed: false, bax: 0, bay: 0, baz: 0 });
    flockDirty = false;
  }

  let exitFlock = null;
  function manageExitFlock() {
    if (!(screen === 'play' && pilot.on && pilot.mode === 'ready' && SL.choughs > 0)) return;
    const hx = -Math.sin(pilot.heading), hz = -Math.cos(pilot.heading);
    const ax = pilot.x + hx * 110, az = pilot.z + hz * 110;
    const live = exitFlock && flocks.includes(exitFlock);
    if (live && len2(exitFlock.anchor.x - ax, exitFlock.anchor.z - az) < 30) return;
    if (live) { for (const b of exitFlock.members) giveBird(b); flocks.splice(flocks.indexOf(exitFlock), 1); }
    const anchor = { x: ax, y: pilot.y - 15, z: az, nx: hx, nz: hz, top: pilot.y };
    exitFlock = makeFlock(0, anchor, Math.min(11, Math.max(6, tier.flock - 2)));
    exitFlock.L = 75; exitFlock.D = 18; exitFlock.H = 10;
    flocks.push(exitFlock);
  }

  function stepFlock(f, dt) {
    flockTarget(f);
    const m = f.members;
    const n = m.length;
    if (!n) return;
    let cx = 0, cy = 0, cz = 0, avx = 0, avy = 0, avz = 0;
    for (const b of m) { cx += b.x; cy += b.y; cz += b.z; avx += b.vx; avy += b.vy; avz += b.vz; }
    cx /= n; cy /= n; cz /= n; avx /= n; avy /= n; avz /= n;
    f.cx = cx; f.cy = cy; f.cz = cz;
    f.dist = len3(cx - cam.x, cy - cam.y, cz - cam.z);
    const chough = f.kind === 0;
    if (pilot.on && pilot.speed > 10) {
      const pd = len3(cx - pilot.x, cy - pilot.y, cz - pilot.z);
      const fx2 = pilot.x + pilot.vx * 2.5, fy2 = pilot.y + pilot.vy * 2.5, fz2 = pilot.z + pilot.vz * 2.5;
      const pd2 = len3(cx - fx2, cy - fy2, cz - fz2);
      if (Math.min(pd, pd2) < (chough ? 130 : 90)) {
        if (f.scatter <= 0) {
          f.calls = 1;
          emit('scatter', { x: cx, y: cy, z: cz, n, kind: chough ? 'chough' : 'crow' });
          const ps = pilot.speed || 1;
          const dvx = pilot.vx / ps, dvz = pilot.vz / ps;
          for (const b of m) {
            let qx = b.x - pilot.x, qz = b.z - pilot.z;
            const along = qx * dvx + qz * dvz;
            qx -= dvx * along; qz -= dvz * along;
            const ql = len2(qx, qz) || 1;
            b.ex = qx / ql + (rand() - 0.5) * 0.6;
            b.ez = qz / ql + (rand() - 0.5) * 0.6;
            b.ey = 0.35 + rand() * 0.6;
            b.burst = 1.2 + rand();
            if (chough && rand() < 0.35) b.rollT = (rand() < 0.5 ? -1 : 1) * Math.PI;
          }
          f.phase += 1.7;
        }
        f.scatter = Math.max(f.scatter, 3.5 + rand() * 2);
      }
    }
    if (f.scatter > 0) f.scatter -= dt;
    f.calls = Math.max(0, f.calls - dt * 0.4);
    const scat = f.scatter > 0;
    const vmin = chough ? 7 : 6.5, vmax = scat ? (chough ? 21 : 15) : chough ? 14.5 : 10.5;
    const amax = scat ? 26 : 11;
    const minAgl = chough ? 18 : 6;
    if (!chough) {
      f.gt -= dt;
      const pd = pilot.on ? len3(f.lx - pilot.x, f.ly - pilot.y, f.lz - pilot.z) : 1e9;
      if (f.mode === 'land') {
        if (f.gt <= 0 || scat || pd < 70) {
          f.mode = 'air';
          f.gt = 25 + rand() * 40;
          for (const b of m) { if (b.sit) { b.sit = false; b.vy = 4 + rand() * 2; b.vx = Math.sin(b.hdir) * 3; b.vz = Math.cos(b.hdir) * 3; b.burst = 1.2; b.fold = 0; } }
        }
      } else if (f.gt <= 0 && f.dist < 1500 && !scat) {
        f.mode = 'land';
        f.gt = 18 + rand() * 25;
        f.lx = f.anchor.x + (rand() - 0.5) * 80;
        f.lz = f.anchor.z + (rand() - 0.5) * 80;
        f.ly = ground(f.lx, f.lz);
      }
    }
    for (let i = 0; i < n; i++) {
      const b = m[i];
      if (!chough && f.mode === 'land') {
        if (b.sit) {
          b.hopT -= dt;
          if (b.hopT <= 0) { b.hopT = 1.5 + rand() * 4; b.hv = 0.35; b.hdir += (rand() - 0.5) * 2.2; }
          if (b.hv > 0) { b.hv -= dt; b.x += Math.sin(b.hdir) * 1.4 * dt; b.z += Math.cos(b.hdir) * 1.4 * dt; }
          if (((frameNo + i) & 7) === 0) b.gh = ground(b.x, b.z);
          b.y = b.gh + 0.06 + (b.hv > 0 ? Math.sin(((0.35 - b.hv) / 0.35) * Math.PI) * 0.12 : 0);
          b.vx = Math.sin(b.hdir) * 0.02; b.vz = Math.cos(b.hdir) * 0.02; b.vy = 0;
          b.ax = b.ay = b.az = 0;
          b.amp = b.hv > 0 ? 0.45 : 0;
          b.fold = 2;
          b.roll = 0; b.rollT = 0;
          b.ph += dt * 22;
          continue;
        }
        const tx = f.lx + (b.seed - 0.5) * 16, tz = f.lz + (hash1(b.seed * 7.7) - 0.5) * 16;
        if (((frameNo + i) & 3) === 0 || b.gh < -1e5) b.gh = ground(b.x, b.z);
        const dx = tx - b.x, dz = tz - b.z, dy = b.gh + 0.06 - b.y;
        const dh = len2(dx, dz);
        const sp = Math.min(9, dh * 0.5 + 1.2);
        const dvx = (dx / (dh || 1)) * sp, dvz = (dz / (dh || 1)) * sp, dvy = clamp(dy * 0.6, -5, 3) * (dh < 40 ? 1 : 0.3);
        const k = Math.min(1, dt * 2.5);
        b.vx += (dvx - b.vx) * k; b.vy += (dvy - b.vy) * k; b.vz += (dvz - b.vz) * k;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        b.ax = (dvx - b.vx) * 2; b.ay = 0; b.az = (dvz - b.vz) * 2;
        b.amp += ((dh < 25 ? 1 : 0.7) - b.amp) * Math.min(1, dt * 6);
        b.ph += dt * 25;
        b.fold += (0 - b.fold) * Math.min(1, dt * 4);
        if (dh < 1.5 && b.y - b.gh < 0.8) { b.sit = true; b.hdir = Math.atan2(b.vx, b.vz); b.hopT = rand() * 3; b.hv = 0; }
        continue;
      }
      let fx = (cx - b.x) * 0.05 + (avx - b.vx) * 0.45 + (f.tx - b.x) * 0.035;
      let fy = (cy - b.y) * 0.05 + (avy - b.vy) * 0.45 + (f.ty - b.y) * 0.05;
      let fz = (cz - b.z) * 0.05 + (avz - b.vz) * 0.45 + (f.tz - b.z) * 0.035;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const o = m[j];
        const dx = b.x - o.x, dy = b.y - o.y, dz = b.z - o.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 12 && d2 > 1e-4) { const k = (12 - d2) / (d2 + 0.5) * 0.9; fx += dx * k; fy += dy * k; fz += dz * k; }
      }
      if (((i + frameNo) & 3) === 0 || b.gh < -1e5) b.gh = ground(b.x, b.z);
      const agl = b.y - b.gh;
      if (agl < minAgl * 2) {
        const k = (minAgl * 2 - agl) * 0.9;
        fy += k;
        if (chough) { fx += f.anchor.nx * k * 0.8; fz += f.anchor.nz * k * 0.8; }
      }
      if (pilot.on) {
        const qx = b.x - pilot.x, qy = b.y - pilot.y, qz = b.z - pilot.z;
        const q2 = qx * qx + qy * qy + qz * qz;
        if (q2 < 3600) { const q = Math.sqrt(q2) || 1; const k = (60 - q) * 0.8; fx += (qx / q) * k; fy += (qy / q) * k + k * 0.3; fz += (qz / q) * k; }
      }
      if (scat) { fx += b.ex * 16; fy += b.ey * 16; fz += b.ez * 16; }
      const fa = len3(fx, fy, fz);
      if (fa > amax) { const k = amax / fa; fx *= k; fy *= k; fz *= k; }
      b.vx += fx * dt; b.vy += fy * dt; b.vz += fz * dt;
      let sp = len3(b.vx, b.vy, b.vz);
      if (sp > vmax) { const k = vmax / sp; b.vx *= k; b.vy *= k; b.vz *= k; sp = vmax; }
      else if (sp < vmin && sp > 1e-3) { const k = vmin / sp; b.vx *= k; b.vy *= k; b.vz *= k; sp = vmin; }
      if (b.vy > sp * 0.6) b.vy = sp * 0.6;
      if (b.vy < -sp * 0.75) b.vy = -sp * 0.75;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.x !== b.x || b.y !== b.y || b.z !== b.z) { b.x = f.tx; b.y = f.ty; b.z = f.tz; b.vx = 8; b.vy = 0; b.vz = 0; b.ax = b.ay = b.az = 0; }
      const ka = Math.min(1, dt * 4);
      b.ax += (fx - b.ax) * ka; b.ay += (fy - b.ay) * ka; b.az += (fz - b.az) * ka;
      if (b.burst > 0) b.burst -= dt;
      else if (rand() < dt * (chough ? 0.18 : 0.05)) b.burst = 0.4 + rand() * 0.9;
      const climb = b.vy > 1.2 || sp < vmin + 1.5 || fa > 7;
      b.ampT = chough ? (b.burst > 0 || climb ? 1 : 0.06) : 0.85;
      b.amp += (b.ampT - b.amp) * Math.min(1, dt * 7);
      b.ph += dt * (chough ? 33 : 25) * (0.55 + 0.45 * b.amp);
      if (b.ph > 1000) b.ph -= TAU * 150;
      b.fold += ((chough && b.vy < -sp * 0.45 ? 0.8 : 0) - b.fold) * Math.min(1, dt * 3);
      if (chough && !scat && b.rollT === 0 && rand() < dt * 0.03) b.rollT = (rand() < 0.5 ? -1 : 1) * Math.PI;
      if (b.rollT !== 0) {
        b.roll += Math.sign(b.rollT - b.roll) * dt * 7;
        if (Math.abs(b.rollT - b.roll) < 0.15) { b.roll = 0; b.rollT = 0; }
      }
    }
  }

  function eagleTarget(e) {
    if (e.idx === 0 && screen === 'play' && pilot.mode === 'ready' && pilot.y > -1e5) {
      e.gx = pilot.x - Math.sin(pilot.heading) * 190 + Math.cos(pilot.heading) * 40;
      e.gz = pilot.z - Math.cos(pilot.heading) * 190 - Math.sin(pilot.heading) * 40;
      e.gy = pilot.y - 40;
      e.exit = true;
      return;
    }
    e.exit = false;
    let best = null, bd = Infinity;
    const list = e.idx === 0 ? spots.perches : spots.peaks;
    for (const p of list) {
      const d = len2(p.x - cam.x, p.z - cam.z);
      const dd = e.idx === 0 ? d : Math.abs(d - 1800);
      if (dd < bd && d > 250) { bd = dd; best = p; }
    }
    if (!best) { e.gx = cam.x + 600; e.gz = cam.z; e.gy = cam.y + 200; return; }
    const top = best.top != null ? best.top : best.y;
    e.gx = best.x + (best.nx || 0) * 120;
    e.gz = best.z + (best.nz || 0) * 120;
    e.gy = top + 140 + e.idx * 120;
  }

  function stepEagle(e, dt) {
    if (frameNo % 30 === e.idx * 7 || !e.placed) eagleTarget(e);
    const dg = len3(e.gx - e.cx, e.gz - e.cz, e.gy - e.cy);
    const ed = len3(e.x - cam.x, e.y - cam.y, e.z - cam.z);
    const visible = ed < 700 && inView(e.x, e.y, e.z, 3);
    if (!e.placed || (dg > (e.exit ? 350 : 2500) && !visible)) {
      e.cx = e.gx; e.cy = e.gy; e.cz = e.gz;
      e.x = e.cx + Math.cos(e.th) * e.r; e.z = e.cz + Math.sin(e.th) * e.r; e.y = e.cy;
      e.placed = true;
    } else if (dg > 1) {
      const k = Math.min(1, (dt * 7) / dg);
      e.cx += (e.gx - e.cx) * k; e.cy += (e.gy - e.cy) * k; e.cz += (e.gz - e.cz) * k;
    }
    let gh = groundCoarse(e.x, e.z);
    if (e.cy < gh + 90) e.cy += (gh + 90 - e.cy) * Math.min(1, dt);
    const v = 12.5;
    e.th += (e.dir * v / e.r) * dt;
    const nx = e.cx + Math.cos(e.th) * e.r;
    const nz = e.cz + Math.sin(e.th) * e.r;
    const ny = e.cy + Math.sin(e.th * 0.5) * 9;
    const ox = e.x, oy = e.y, oz = e.z;
    const k = Math.min(1, dt * 1.6);
    e.x += (nx - e.x) * k; e.y += (ny - e.y) * k; e.z += (nz - e.z) * k;
    const id = dt > 1e-5 ? 1 / dt : 0;
    const vx = (e.x - ox) * id, vy = (e.y - oy) * id, vz = (e.z - oz) * id;
    const ka = Math.min(1, dt * 2);
    e.bax += ((vx - e.vx) * id - e.bax) * ka * 0.5;
    e.bay += ((vy - e.vy) * id - e.bay) * ka * 0.5;
    e.baz += ((vz - e.vz) * id - e.baz) * ka * 0.5;
    if (dt > 1e-5) { e.vx = vx; e.vy = vy; e.vz = vz; }
    e.flapT -= dt;
    if (e.flapT < 0) { e.amp += (0.75 - e.amp) * Math.min(1, dt * 6); if (e.flapT < -1.6) e.flapT = 14 + rand() * 25; }
    else e.amp += (0 - e.amp) * Math.min(1, dt * 3);
    e.ph += dt * 15;
  }

  function orientWrite(s, x, y, z, sc, vx, vy, vz, ax, ay, az, roll, ph, amp, species, fold, dihedral, seed) {
    let sp = len3(vx, vy, vz);
    if (sp < 1e-3) { vx = 0; vy = 0; vz = 1; sp = 1; }
    const fx = vx / sp, fy = vy / sp, fz = vz / sp;
    const ad = ax * fx + ay * fy + az * fz;
    let ux = (ax - fx * ad) * 0.7, uy = 9.8 + (ay - fy * ad) * 0.7, uz = (az - fz * ad) * 0.7;
    const ud = ux * fx + uy * fy + uz * fz;
    ux -= fx * ud; uy -= fy * ud; uz -= fz * ud;
    let ul = len3(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    if (roll !== 0) {
      const c = Math.cos(roll), sn = Math.sin(roll);
      const rx = uy * fz - uz * fy, ry = uz * fx - ux * fz, rz = ux * fy - uy * fx;
      ux = ux * c + rx * sn; uy = uy * c + ry * sn; uz = uz * c + rz * sn;
    }
    writeInst(s, x, y, z, sc, fx, fy, fz, ph, ux, uy, uz, amp, species, fold, dihedral, seed);
  }

  function writeBirds() {
    const s = slots.birds;
    beginWrite(s);
    const far2 = tier.birdFar * tier.birdFar;
    for (const f of flocks) {
      if (f.dist > tier.birdFar + 200) continue;
      const species = f.kind === 0 ? 0 : 1;
      const sc = f.kind === 0 ? 1 : 1.18;
      for (const b of f.members) {
        const dx = b.x - cam.x, dy = b.y - cam.y, dz = b.z - cam.z;
        if (dx * dx + dy * dy + dz * dz > far2) continue;
        orientWrite(s, b.x, b.y, b.z, sc, b.vx, b.vy, b.vz, b.ax, b.ay, b.az, b.roll, b.ph, b.amp, species, b.fold, species === 0 ? 0.04 : 0.02, b.seed);
      }
    }
    for (const e of eagles) {
      if (!eagleOn()) break;
      const dx = e.x - cam.x, dy = e.y - cam.y, dz = e.z - cam.z;
      if (dx * dx + dy * dy + dz * dz > far2 * 1.6) continue;
      orientWrite(s, e.x, e.y, e.z, 2.35, e.vx, e.vy, e.vz, e.bax, e.bay, e.baz, 0, e.ph, e.amp, 2, 0, 0.13, 0.5);
    }
    endWrite(s);
  }

  let herdDirty = true;
  let herdCheck = 0;
  let herdCx = 1e9, herdCz = 1e9;
  const cowState = new Map();
  let cowsDirty = true;
  const cowCam = new THREE.Vector3(1e9, 0, 0);
  const writeCam = new THREE.Vector3(1e9, 0, 0);
  const soundCows = [];
  let activeCows = [];
  let activeHerds = [];

  function cowFor(i) {
    let c = cowState.get(i);
    if (c) return c;
    const raw = spots.cows[i];
    const herd = spots.cowHerd[i];
    const hs = hash1(herd * 7.31 + 2);
    const cs = hash1(i * 3.7 + 1);
    let breed = hs < 0.55 ? 0 : hs < 0.9 ? 1 : 2;
    if (cs < 0.15) breed = cs < 0.08 ? 0 : 1;
    c = { i, id: i, x: raw[0], z: raw[1], hx: raw[0], hz: raw[1], y: 0, heading: raw[2], seed: (raw[3] % 1000) / 1000, breed, scale: 0.93 + cs * 0.14, graze: 0.8, grazeT: 1, walk: 0, walkPhase: cs * 6, yaw: 0, yawT: 0, state: 'graze', timer: cs * 8, fine: false, ux: 0, uy: 1, uz: 0, fx: 0, fy: 0, fz: 1, bell: 0, lastGraze: 0.8, turn: 0, nextSnap: 0, dist: 0 };
    c.snapped = false;
    cowState.set(i, c);
    return c;
  }

  function snapCow(c) {
    const h0 = ground(c.x, c.z);
    const hx = ground(c.x + 1.2, c.z) - ground(c.x - 1.2, c.z);
    const hz = ground(c.x, c.z + 1.2) - ground(c.x, c.z - 1.2);
    let nx = -hx / 2.4, ny = 1, nz = -hz / 2.4;
    const nl = len3(nx, ny, nz);
    nx /= nl; ny /= nl; nz /= nl;
    c.ux = nx; c.uy = ny; c.uz = nz;
    let ux = nx * 0.6, uy = ny * 0.6 + 0.4, uz = nz * 0.6;
    const ul = len3(ux, uy, uz);
    ux /= ul; uy /= ul; uz /= ul;
    let fx = Math.sin(c.heading), fz = Math.cos(c.heading);
    let fy = -(ux * fx + uz * fz) / uy;
    const fl = len3(fx, fy, fz);
    c.fx = fx / fl; c.fy = fy / fl; c.fz = fz / fl;
    const slopeDrop = Math.abs(hx) * 0.5 * Math.abs(Math.cos(c.heading)) + Math.abs(hz) * 0.5 * Math.abs(Math.sin(c.heading));
    c.y = h0 - Math.min(0.12, slopeDrop * 0.08);
    const ch = terrain.chunkAt ? terrain.chunkAt(c.x, c.z) : null;
    c.fine = !!(ch && ch.fine);
    c.snapped = true;
    c.snapHeading = c.heading;
    cowsDirty = true;
  }

  function buildingsMod() {
    let b = opts.buildings;
    if (typeof b === 'function') { try { b = b(); } catch (_) { b = null; } }
    return b || (lastCtx && lastCtx.buildings) || null;
  }

  const keepOut = [];
  for (const L of LINES) {
    if (L.landing) keepOut.push([L.landing.x, L.landing.z, (L.landing.r || 30) + 45]);
    if (L.exit) keepOut.push([L.exit.x, L.exit.z, 70]);
  }
  for (const e of FREE_EXITS) keepOut.push([e.x, e.z, 70]);
  const clearCache = new Map();
  const nearB = [];
  let bHooked = null;
  let bLive = null;
  function cowClear(i) {
    const bl = buildingsMod();
    if (bl && bl !== bHooked) {
      bHooked = bl;
      const go = () => { bLive = bl; clearCache.clear(); activeHerds = []; herdDirty = true; };
      if (bl.ready && typeof bl.ready.then === 'function') bl.ready.then(go, () => {}); else go();
    }
    let v = clearCache.get(i);
    if (v !== undefined) return v;
    const raw = spots.cows[i];
    v = true;
    for (const k of keepOut) if (len2(raw[0] - k[0], raw[1] - k[1]) < k[2]) { v = false; break; }
    if (v && bLive && typeof bLive.buildingsNear === 'function') {
      try { if (bLive.buildingsNear(raw[0], raw[1], 9, nearB).length) v = false; } catch (_) {}
    }
    clearCache.set(i, v);
    return v;
  }

  function manageHerds() {
    if (!spots) return;
    const range = tier.cowRange;
    const cand = [];
    const dens = Number.isFinite(SL.cows) ? SL.cows : 1;
    const maxAlt = Number.isFinite(SL.cowMaxAlt) ? SL.cowMaxAlt : 2000;
    for (let h = 0; h < spots.herds.length; h++) {
      const H = spots.herds[h];
      if (!(dens > 0) || hash1(h * 1.37 + 5) > dens) continue;
      if (H[2] > maxAlt) continue;
      if (snowAt(H[2] + 40) > 0.12) continue;
      const d = len2(H[0] - cam.x, H[1] - cam.z);
      if (d < range + 60) cand.push([d, h]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    const next = [];
    let total = 0;
    for (const [, h] of cand) {
      const H = spots.herds[h];
      if (total + H[5] > tier.cowCap) break;
      next.push(h);
      total += H[5];
    }
    const same = next.length === activeHerds.length && next.every((h, i) => h === activeHerds[i]);
    if (!same) {
      activeHerds = next;
      activeCows = [];
      for (const h of next) {
        const H = spots.herds[h];
        for (let k = 0; k < H[5]; k++) {
          const idx = H[4] + k;
          if (!cowClear(idx)) continue;
          activeCows.push(cowFor(idx));
        }
      }
      cowsDirty = true;
    }
    herdDirty = false;
    herdCx = cam.x; herdCz = cam.z;
  }

  function cowPick(c) {
    const r = rand();
    if (c.state === 'walk' || r < 0.62) { c.state = 'graze'; c.timer = 6 + rand() * 14; c.grazeT = 1; c.yawT = (rand() - 0.5) * 0.3; }
    else if (r < 0.84) { c.state = 'look'; c.timer = 2.5 + rand() * 4; c.grazeT = 0.04; c.yawT = (rand() - 0.5) * 1.1; const q = rand(); c.idleClip = q < 0.45 ? 'idle' : q < 0.8 ? 'idle2' : 'low'; }
    else {
      c.state = 'walk';
      c.timer = 2 + rand() * 5;
      c.grazeT = 0.25;
      c.yawT = 0;
      const away = len2(c.x - c.hx, c.z - c.hz);
      if (away > 18) c.heading = Math.atan2(c.hx - c.x, c.hz - c.z) + (rand() - 0.5) * 0.6;
      else c.heading += (rand() - 0.5) * 1.6;
      c.turn = (rand() - 0.5) * 0.25;
    }
  }

  const visit = { on: false, x: 0, z: 0, licked: false, cows: [], side0: 1 };
  function endVisit() {
    for (const c of visit.cows) if (c.state === 'come' || c.state === 'lick') { c.state = 'look'; c.timer = 1 + rand() * 2; c.grazeT = 0.3; c.lickT = 0; }
    visit.on = false; visit.cows.length = 0; visit.licked = false;
  }
  function startVisit() {
    visit.on = true; visit.x = pilot.x; visit.z = pilot.z; visit.licked = false; visit.cows.length = 0;
    const near = [];
    for (const c of activeCows) {
      if (!c.snapped || Math.abs(c.y - pilot.y) > 18) continue;
      const d = len2(c.x - pilot.x, c.z - pilot.z);
      if (d < COW_VISIT.range) near.push([d, c]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const lie = pilot.mode === 'crashed';
    for (let k = 0; k < Math.min(COW_VISIT.max, near.length); k++) {
      const c = near[k][1];
      const fh = pilot.heading + Math.PI;
      const own = wrapAngle(Math.atan2(c.x - pilot.x, c.z - pilot.z) - fh) >= 0 ? 1 : -1;
      const side = k === 0 ? own : -visit.side0;
      if (k === 0) visit.side0 = own;
      const a = fh + side * 0.8;
      const r = lie ? 1.75 : COW_VISIT.reach;
      c.tx = pilot.x + Math.sin(a) * r; c.tz = pilot.z + Math.cos(a) * r;
      c.state = 'come'; c.timer = 120; c.grazeT = 0.12; c.yawT = 0; c.turn = 0;
      c.wait = k * (0.8 + rand() * 0.8) + 0.6 + rand() * 0.6;
      c.lie = lie;
      visit.cows.push(c);
    }
  }
  function stepVisit(c, dt) {
    if (c.wait > 0) { c.wait -= dt; c.yawT = clamp(wrapAngle(Math.atan2(pilot.x - c.x, pilot.z - c.z) - c.heading), -1.1, 1.1); c.grazeT = 0; return 0; }
    if (c.state === 'come') {
      const dx = c.tx - c.x, dz = c.tz - c.z;
      const d = len2(dx, dz);
      const face = Math.atan2(pilot.x - c.x, pilot.z - c.z);
      const want = d > 0.6 ? Math.atan2(dx, dz) : face;
      c.heading += clamp(wrapAngle(want - c.heading), -dt * 1.6, dt * 1.6);
      c.yawT = clamp(wrapAngle(face - c.heading) * 0.6, -0.8, 0.8);
      if (d < 0.35 || (d < 0.9 && Math.abs(wrapAngle(face - c.heading)) < 0.25)) {
        c.state = 'lick'; c.timer = COW_VISIT.lick[0] + rand() * COW_VISIT.lick[1]; c.lickT = 1; c.grazeT = c.lie ? 0.62 : 0.0;
        if (!visit.licked) { visit.licked = true; emit('cow-lick', { x: c.x, z: c.z, n: visit.cows.length, lie: !!c.lie }); }
        return 0;
      }
      const v = d > 9 ? COW_VISIT.trot : COW_VISIT.walk + (COW_VISIT.trot - COW_VISIT.walk) * Math.max(0, (d - 2) / 7);
      return Math.min(v, d / Math.max(dt, 1e-3));
    }
    if (c.state === 'lick') {
      const face = Math.atan2(pilot.x - c.x, pilot.z - c.z);
      c.heading += clamp(wrapAngle(face - c.heading), -dt * 0.8, dt * 0.8);
      c.yawT = clamp(wrapAngle(face - c.heading), -0.6, 0.6);
      if (c.timer <= 0) { c.lickT = 0; c.state = 'look'; c.timer = 3 + rand() * 3; c.grazeT = 0.05; }
    }
    return 0;
  }

  function stepCows(dt) {
    const air = pilot.on && pilot.mode === 'canopy';
    const down = pilot.on && (pilot.mode === 'landed' || pilot.mode === 'crashed');
    if (down && !visit.on && pilot.speed < 0.6) startVisit();
    else if (visit.on && (!down || len2(pilot.x - visit.x, pilot.z - visit.z) > 6)) endVisit();
    const dt0 = dt;
    for (const c of activeCows) {
      dt = dt0;
      const guest = c.state === 'come' || c.state === 'lick';
      if (c.dist > 450 && !guest) { if (((frameNo + c.i) & 3) !== 0) continue; dt = dt0 * 4; }
      c.timer -= dt;
      if (c.timer <= 0 && c.state !== 'lick') cowPick(c);
      let gv = 0;
      if (guest) gv = stepVisit(c, dt);
      else if (air) {
        const dx = pilot.x - c.x, dz = pilot.z - c.z;
        const d = len2(dx, dz);
        if (d < 70 && pilot.y - c.y < 60) {
          if (c.state !== 'look' && c.state !== 'walk') { c.state = 'look'; c.timer = 4 + rand() * 4; c.grazeT = 0; }
          if (c.state === 'look') c.yawT = clamp(wrapAngle(Math.atan2(dx, dz) - c.heading), -1.1, 1.1);
          if (d < 14 && pilot.y - c.y > 4 && c.state !== 'walk') { c.state = 'walk'; c.timer = 2 + rand() * 2; c.grazeT = 0.2; c.heading = Math.atan2(-dx, -dz); c.turn = 0; c.yawT = 0; }
        }
      }
      const g0 = c.graze, y0 = c.yaw, w0 = c.walk, l0 = c.lick || 0;
      c.lick = l0 + ((c.lickT || 0) - l0) * Math.min(1, dt * 3);
      if (Math.abs((c.lickT || 0) - c.lick) < 0.004) c.lick = c.lickT || 0;
      c.graze += (c.grazeT - c.graze) * Math.min(1, dt * 1.1);
      if (Math.abs(c.grazeT - c.graze) < 0.004) c.graze = c.grazeT;
      c.yaw += (c.yawT - c.yaw) * Math.min(1, dt * 1.4);
      if (Math.abs(c.yawT - c.yaw) < 0.004) c.yaw = c.yawT;
      const walking = c.state === 'walk' || (c.state === 'come' && gv > 0);
      c.walk += ((walking ? 1 : 0) - c.walk) * Math.min(1, dt * 2.5);
      if (!walking && c.walk < 0.01) c.walk = 0;
      if (c.graze !== g0 || c.yaw !== y0 || c.walk !== w0 || c.walk > 0 || c.lick !== l0 || c.lick > 0) cowsDirty = true;
      if (herd) animCow(c, dt, (c.state === 'come' ? gv : COW_WANDER_V) * c.walk);
      if (c.walk > 0.02) {
        const v = (c.state === 'come' ? gv : herd ? COW_WANDER_V : 0.55) * c.walk;
        c.heading += c.turn * dt;
        c.x += Math.sin(c.heading) * v * dt;
        c.z += Math.cos(c.heading) * v * dt;
        c.walkPhase += v * dt * (c.state === 'come' ? 3.6 : 4.4);
        if (c.dist < tier.cowNear + 30 || clock > c.nextSnap) { snapCow(c); c.nextSnap = clock + 0.25; }
      } else if (c.heading !== c.snapHeading && c.dist < tier.cowNear + 30) {
        snapCow(c);
      } else if (!c.fine && clock > c.nextSnap) {
        c.nextSnap = clock + 1 + rand();
        const ch = terrain.chunkAt ? terrain.chunkAt(c.x, c.z) : null;
        if (ch && ch.fine) snapCow(c);
      }
      const act = Math.abs(c.graze - g0) / Math.max(dt, 1e-4) * 2 + c.walk * 0.9 + (c.state === 'graze' ? 0.18 : 0.05);
      c.bell += (Math.min(1, act) - c.bell) * Math.min(1, dt * 2);
    }
  }

  function writeCows() {
    let budget = 24;
    for (const c of activeCows) { if (!c.snapped) { snapCow(c); if (--budget <= 0) break; } }
    if (!cowsDirty && !(herd && slots.cowNear.n > 0) && cam.distanceToSquared(cowCam) < 16) return;
    cowsDirty = false;
    cowCam.copy(cam);
    const near = slots.cowNear, far = slots.cowFar;
    beginWrite(near);
    beginWrite(far);
    const nr2 = tier.cowNear * tier.cowNear;
    const fr2 = tier.cowRange * tier.cowRange;
    for (const c of activeCows) {
      const dx = c.x - cam.x, dy = c.y - cam.y, dz = c.z - cam.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      c.dist = Math.sqrt(d2);
      if (d2 > fr2 || !c.snapped) continue;
      const s = d2 < nr2 && near.n < near.cap ? near : far;
      if (herd && s === near) { const wq = herdInst(c); writeInst(s, c.x, c.y, c.z, c.scale, c.fx, c.fy, c.fz, c.breed + c.tongue * 0.9, c.ux, c.uy, c.uz, c.seed, _hp[0], _hp[1], _hp[2], wq); }
      else writeInst(s, c.x, c.y, c.z, c.scale, c.fx, c.fy, c.fz, c.breed, c.ux, c.uy, c.uz, c.seed, c.graze, c.walkPhase, c.lick > 0.01 ? -c.lick : c.walk, c.yaw);
    }
    endWrite(near);
    endWrite(far);
    shadowGeo.instanceCount = near.n;
    shadowMesh.visible = near.n > 0 && level > 0;
  }

  const people = [];
  for (let i = 0; i < PEOPLE_CAP; i++) people.push({ idx: i, tsHold: 0, tsBank: 0, on: false, kind: 0, role: 'glider', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, psi: 0, bank: 0, bankT: 0, pitch: 0, state: '', t: 0, timer: 0, open: 1, design: 0, seed: hash1(i + 900), dir: 1, climb: 0, tx: 0, tz: 0, va: 10.5, sink: 1.1, gh: 0, agl: 100, hs: 0, vsp: 0, life: 0, dist: 0 });
  let nextPilot = 40;

  function activePeople(role) {
    let n = 0;
    for (const p of people) if (p.on && p.role === role) n++;
    return n;
  }

  function freePerson() { return people.find((p) => !p.on) || null; }

  function valleyAt(z) {
    const v = spots.valley;
    const i = clamp(Math.round((z - v[0][2]) / 250), 0, v.length - 1);
    return v[i];
  }

  function spawnGlider(initial) {
    const p = freePerson();
    if (!p) return false;
    for (let tries = 0; tries < 24; tries++) {
      let x, z, y;
      if (initial && tries < 12 && screen === 'title') {
        const d = 700 + rand() * 1600;
        const a = (rand() - 0.5) * 0.9;
        const fwd = tmpV.set(0, 0, -1);
        if (opts.camera) fwd.applyQuaternion(opts.camera.quaternion);
        const h = Math.atan2(fwd.x, fwd.z) + a;
        x = cam.x + Math.sin(h) * d; z = cam.z + Math.cos(h) * d;
        y = cam.y - 100 + rand() * 300;
      } else {
        const zz = clamp(cam.z + (rand() - 0.5) * 6000, -5800, 5200);
        const v = valleyAt(zz);
        x = v[0] + (rand() - 0.5) * 1700;
        z = zz;
        y = v[1] + 450 + rand() * 1100;
      }
      const g = groundCoarse(x, z);
      if (y < g + 220) continue;
      if (corridor.seg.length && corridorDist(x, z) < 380) continue;
      const d = len3(x - cam.x, y - cam.y, z - cam.z);
      if (!initial && d < 2200 && inView(x, y, z, 15)) continue;
      if (d > 5200) continue;
      Object.assign(p, { tsHold: 0, on: true, role: 'glider', kind: 0, x, y, z, psi: rand() * TAU, bank: 0, bankT: 0, state: rand() < 0.5 ? 'thermal' : 'cruise', timer: 20 + rand() * 40, open: 1, design: Math.floor(rand() * 10) + (rand() < 0.4 ? 10 : 0), dir: rand() < 0.5 ? -1 : 1, climb: 1.2 + rand() * 1.4, va: 10 + rand() * 1.5, life: 0, t: 0 });
      const wv = valleyAt(clamp(z + (rand() - 0.5) * 3000, -5800, 5200));
      p.tx = wv[0] + (rand() - 0.5) * 900; p.tz = wv[2];
      return true;
    }
    return false;
  }

  function steer(p, desired, maxBank, gain) {
    const e = wrapAngle(desired - p.psi);
    p.bankT = clamp(e * gain, -maxBank, maxBank);
  }

  function nearestField(x, z) {
    let best = null, bd = Infinity;
    for (const f of spots.fields) { const d = len2(f.x - x, f.z - z); if (d < bd) { bd = d; best = f; } }
    for (const f of spots.meadows) { const d = len2(f.x - x, f.z - z) * 1.25; if (d < bd && corridorDist(f.x, f.z) > 250) { bd = d; best = f; } }
    return best;
  }

  function terrainSteer(p, look) {
    const h0 = groundCoarse(p.x + Math.sin(p.psi) * look, p.z + Math.cos(p.psi) * look);
    if (h0 < p.y - look * 0.45) return false;
    const hl = groundCoarse(p.x + Math.sin(p.psi - 0.8) * look, p.z + Math.cos(p.psi - 0.8) * look);
    const hr = groundCoarse(p.x + Math.sin(p.psi + 0.8) * look, p.z + Math.cos(p.psi + 0.8) * look);
    p.bankT = (hl < hr ? -1 : 1) * 0.5;
    return true;
  }

  function stepGlider(p, dt) {
    p.t += dt;
    p.timer -= dt;
    if ((frameNo + p.seed * 8) % 4 < 1 || p.agl < 60) p.gh = p.agl < 60 ? ground(p.x, p.z) : groundCoarse(p.x, p.z);
    p.agl = p.y - p.gh;
    let lift = 0;
    let va = p.va, sinkBase = 1.15;
    const st = p.state;
    if (st === 'landed') {
      p.vx = p.vy = p.vz = 0;
      p.open = Math.max(0, p.open - dt * 0.5);
      p.y = p.gh;
      if (p.timer <= 0 && (p.dist > 600 || !inView(p.x, p.y + 4, p.z, 8))) p.on = false;
      return;
    }
    if (st === 'thermal') {
      p.bankT = 0.44 * p.dir;
      lift = p.climb;
      if (p.timer <= 0 || p.y > SL.ceiling) { p.state = 'cruise'; p.timer = 25 + rand() * 40; const wv = valleyAt(clamp(p.z + (rand() - 0.5) * 3500, -5800, 5200)); p.tx = wv[0] + (rand() - 0.5) * 900; p.tz = wv[2]; }
    } else if (st === 'cruise') {
      steer(p, Math.atan2(p.tx - p.x, p.tz - p.z), 0.35, 0.8);
      if (len2(p.tx - p.x, p.tz - p.z) < 120 || p.timer <= 0) {
        if (p.agl > 380 && rand() < 0.7) { p.state = 'thermal'; p.timer = 30 + rand() * 50; p.dir = rand() < 0.5 ? -1 : 1; }
        else { const wv = valleyAt(clamp(p.z + (rand() - 0.5) * 3500, -5800, 5200)); p.tx = wv[0] + (rand() - 0.5) * 900; p.tz = wv[2]; p.timer = 25 + rand() * 30; }
      }
    } else if (st === 'approach') {
      const f = p.field || { x: p.x, z: p.z };
      const d = len2(f.x - p.x, f.z - p.z);
      if (d > 140) steer(p, Math.atan2(f.x - p.x, f.z - p.z), 0.35, 0.9);
      else if (p.agl > 60) p.bankT = 0.32 * p.dir;
      else { p.state = 'final'; p.psi = Math.atan2(-WIND_X, -WIND_Z) + (rand() - 0.5) * 0.3; p.bankT = 0; }
    } else if (st === 'final') {
      p.bankT = 0;
      if (p.agl < 4) p.state = 'flare';
    } else if (st === 'flare') {
      p.bankT = 0;
      va = Math.max(3, p.va * clamp(p.agl / 4, 0.3, 1));
      sinkBase = 0.7;
    }
    if (st === 'thermal' || st === 'cruise') {
      if (p.agl < 280) { p.state = 'approach'; p.field = nearestField(p.x, p.z); p.dir = rand() < 0.5 ? -1 : 1; }
    }
    if (st !== 'final' && st !== 'flare') {
      const m = avoid(p.x, p.y, p.z, 300);
      if (m > 0.02) { steer(p, Math.atan2(rep.x, rep.z), 0.5, 1.4); if (st === 'thermal') lift *= 0.3; }
      if (((frameNo + p.idx) & 3) === 0 && (st !== 'approach' || p.agl > 120)) { const b0 = p.bankT; if (terrainSteer(p, 140)) { p.tsHold = 0.6; p.tsBank = p.bankT; } else p.bankT = b0; }
      if (p.tsHold > 0) { p.tsHold -= dt; p.bankT = p.tsBank; }
    }
    p.bank += (p.bankT - p.bank) * Math.min(1, dt * 1.3);
    p.psi = wrapAngle(p.psi + (9.81 * Math.tan(p.bank) / va) * dt);
    const sink = sinkBase / Math.pow(Math.cos(p.bank), 1.5);
    p.vx = Math.sin(p.psi) * va + WIND_X;
    p.vz = Math.cos(p.psi) * va + WIND_Z;
    p.vy = lift - sink;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < p.gh + 0.1 && p.agl < 30) {
      p.gh = ground(p.x, p.z);
      if (p.y < p.gh + 0.1) { p.y = p.gh; p.state = 'landed'; p.timer = 10 + rand() * 6; }
    }
    if (p.dist > 6500) p.on = false;
  }

  function spawnPilot() {
    if (!spots) return false;
    const p = freePerson();
    if (!p) return false;
    const exits = [];
    const cur = corridor.key;
    for (const L of LINES) if (cur !== 'line:' + L.id) exits.push({ x: L.exit.x, y: L.exit.y, z: L.exit.z, heading: L.exit.heading });
    for (const e of FREE_EXITS) if (cur !== 'free:' + e.name) exits.push(e);
    const ok = exits.filter((e) => {
      const dc = len2(e.x - cam.x, e.z - cam.z);
      const dp = pilot.on ? len2(e.x - pilot.x, e.z - pilot.z) : 1e9;
      return dc > 500 && dc < 3200 && dp > 800 && (!corridor.seg.length || corridorDist(e.x, e.z) > 450);
    });
    if (!ok.length) return false;
    const e = ok[Math.floor(rand() * ok.length)];
    const y0 = ground(e.x, e.z) + 1.2;
    Object.assign(p, { on: true, role: 'pilot', kind: 1, x: e.x, y: y0, z: e.z, psi: e.heading + Math.PI, bank: 0, bankT: 0, state: 'fly', t: 0, timer: 32 + rand() * 10, open: 0, design: Math.floor(rand() * 10), hs: 5, vsp: 1.5, life: 0, pitch: -0.5, agl: 1 });
    return true;
  }

  function stepPilot(p, dt) {
    p.t += dt;
    p.gh = p.agl < 80 ? ground(p.x, p.z) : groundCoarse(p.x, p.z);
    p.agl = p.y - p.gh;
    if (p.state === 'fly') {
      const ramp = clamp(p.t / 7, 0, 1);
      p.hs += (6 + 38 * ramp - p.hs) * Math.min(1, dt * 0.9);
      const vt = -(p.t < 3 ? 9.8 * p.t : 30 - 13 * ramp);
      p.vsp += (vt - p.vsp) * Math.min(1, dt * 1.5);
      const look = 260;
      let best = p.psi, bestC = -Infinity;
      for (const da of [-0.6, -0.3, 0, 0.3, 0.6]) {
        const h = p.psi + da;
        const gx = p.x + Math.sin(h) * look, gz = p.z + Math.cos(h) * look;
        const clr = p.y - look * 0.42 - groundCoarse(gx, gz) - Math.abs(da) * 18;
        if (clr > bestC) { bestC = clr; best = h; }
      }
      if (bestC > 140) {
        const v = valleyAt(clamp(p.z + Math.cos(p.psi) * 500, -5800, 5200));
        const toV = Math.atan2(v[0] - p.x, v[2] - p.z);
        best = p.psi + clamp(wrapAngle(toV - p.psi), -0.25, 0.25);
      }
      const m = avoid(p.x, p.y, p.z, 280);
      if (m > 0.05) best = Math.atan2(rep.x, rep.z);
      steer(p, best, 0.75, 1.3);
      if (p.t > 2.5 && (p.agl < 300 || p.t > p.timer)) { p.state = 'open'; p.kind = 2; p.open = 0.05; }
    } else if (p.state === 'open') {
      p.open = Math.min(1, p.open + dt / 2.4);
      p.hs += (11 - p.hs) * Math.min(1, dt * 1.6);
      p.vsp += (-4.6 - p.vsp) * Math.min(1, dt * 2.2);
      p.bankT = 0;
      if (p.open >= 1) { p.state = 'canopy'; p.field = nearestField(p.x, p.z); }
    } else if (p.state === 'canopy') {
      const f = p.field;
      const d = f ? len2(f.x - p.x, f.z - p.z) : 0;
      p.hs += (11 - p.hs) * Math.min(1, dt);
      p.vsp += (-4.4 - p.vsp) * Math.min(1, dt);
      if (f && d > 90 && p.agl > 40) steer(p, Math.atan2(f.x - p.x, f.z - p.z), 0.45, 1.0);
      else if (p.agl > 40) p.bankT = 0.35;
      else steer(p, Math.atan2(-WIND_X, -WIND_Z), 0.3, 0.8);
      if (avoid(p.x, p.y, p.z, 260) > 0.05 && p.agl > 60) steer(p, Math.atan2(rep.x, rep.z), 0.5, 1.2);
      if (p.agl < 5) p.state = 'flare';
    } else if (p.state === 'flare') {
      p.bankT = 0;
      p.hs += (3.5 - p.hs) * Math.min(1, dt * 2.5);
      p.vsp += (-0.9 - p.vsp) * Math.min(1, dt * 3);
    } else if (p.state === 'landed') {
      p.hs = 0; p.vsp = 0; p.y = p.gh;
      p.open = Math.max(0, p.open - dt * 0.6);
      p.timer -= dt;
      if (p.timer <= 0 && (p.dist > 500 || !inView(p.x, p.y + 3, p.z, 6))) p.on = false;
      p.vx = p.vy = p.vz = 0;
      return;
    }
    p.bank += (p.bankT - p.bank) * Math.min(1, dt * (p.kind === 1 ? 2.2 : 1.3));
    const v = Math.max(3, len2(p.hs, p.vsp));
    p.psi = wrapAngle(p.psi + (9.81 * Math.tan(p.bank) / Math.max(4, p.hs)) * dt * (p.kind === 1 ? 1 : 0.8));
    p.vx = Math.sin(p.psi) * p.hs + (p.kind === 2 ? WIND_X : 0);
    p.vz = Math.cos(p.psi) * p.hs + (p.kind === 2 ? WIND_Z : 0);
    p.vy = p.vsp;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.pitch = p.kind === 1 ? Math.atan2(p.vsp, p.hs) * 0.45 : 0;
    if (p.y < p.gh + 0.4) {
      p.gh = ground(p.x, p.z);
      if (p.t < 3.5 && p.kind === 1) {
        if (p.y < p.gh + 0.4) { p.y = p.gh + 0.4; p.vsp = Math.max(p.vsp, 0); }
      } else if (p.y < p.gh + 0.05) {
        p.y = p.gh;
        if (p.kind === 1) { p.state = 'landed'; p.timer = 0; p.on = false; }
        else { p.state = 'landed'; p.timer = 12; }
      }
    }
    if (p.dist > 7000 || v > 200) p.on = false;
  }

  function writePeople() {
    const s = slots.people;
    beginWrite(s);
    for (const p of people) {
      if (!p.on) continue;
      p.dist = len3(p.x - cam.x, p.y - cam.y, p.z - cam.z);
      if (p.dist > 6000) continue;
      const cb = Math.cos(p.bank), sb = Math.sin(p.bank);
      const sp = Math.sin(p.psi), cp = Math.cos(p.psi);
      let fx, fy, fz, ux, uy, uz;
      if (p.kind === 1) {
        const pc = Math.cos(p.pitch), ps = Math.sin(p.pitch);
        fx = sp * pc; fy = ps; fz = cp * pc;
        const rx = cp, rz = -sp;
        const bx = -sp * ps, by = pc, bz = -cp * ps;
        ux = bx * cb + rx * sb; uy = by * cb; uz = bz * cb + rz * sb;
      } else {
        const swing = p.state === 'landed' ? 0 : Math.sin(clock * 0.9 + p.seed * 20) * 0.03;
        fx = sp; fy = swing; fz = cp;
        ux = cp * sb; uy = cb; uz = -sp * sb;
        if (p.state === 'landed') { ux = 0; uy = 1; uz = 0; }
      }
      const span = p.role === 'glider' ? (p.design >= 10 ? 1.1 : 1) : 0.68;
      const hk = p.role === 'glider' ? 1 : 0.62;
      const landed = p.state === 'landed';
      writeInst(s, p.x, p.y + (p.kind === 1 || landed ? 0 : -0.2), p.z, 1, fx, fy, fz, landed ? 3 : p.kind, ux, uy, uz, p.seed, span, hk, p.kind === 1 ? 1 : p.open, p.design);
    }
    endWrite(s);
  }

  const heli = { age: 0, wt: 0, on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, bank: 0, wp: [], wi: 0, hover: 0, next: 60 + Math.random() * 60, spin: 0, ax: 0, az: 0, dist: 1e9, offX: 0, offY: 0, offZ: 0 };
  const heliM = new THREE.Matrix4();
  const hF = new THREE.Vector3(), hU = new THREE.Vector3(), hR = new THREE.Vector3();

  function spawnHeli(force) {
    if (!spots || (heli.on && !force)) return false;
    const side = pilot.on ? (pilot.z < 0 ? 1 : -1) : rand() < 0.5 ? 1 : -1;
    const z0 = clamp(cam.z + side * 3600, -6200, 5600);
    const v0 = valleyAt(z0);
    let hover = null, hb = Infinity;
    for (const c of spots.cliffs) {
      const dc = len2(c.x - cam.x, c.z - cam.z);
      const dp = pilot.on ? len2(c.x - pilot.x, c.z - pilot.z) : 1e9;
      if (dc < 700 || dc > 3000 || dp < 900) continue;
      if (corridor.seg.length && corridorDist(c.x, c.z) < 600) continue;
      const sc = Math.abs(dc - 1500) + rand() * 400;
      if (sc < hb) { hb = sc; hover = c; }
    }
    const wp = [];
    const cruise = (z) => { const v = valleyAt(z); return [v[0], v[1] + 430, z]; };
    wp.push(cruise(z0));
    const hz = hover ? hover.z : cam.z - side * 400;
    const steps = Math.max(1, Math.round(Math.abs(hz - z0) / 1200));
    for (let i = 1; i < steps; i++) wp.push(cruise(z0 + ((hz - z0) * i) / steps));
    if (hover) {
      const hx = hover.x + hover.nx * 80, hz2 = hover.z + hover.nz * 80;
      const hy = Math.max(hover.y + 40, ground(hx, hz2) + 70);
      const ax = hover.x + hover.nx * 380, az = hover.z + hover.nz * 380;
      wp.push([ax, Math.max(hy, groundCoarse(ax, az) + 160), az]);
      wp.push([hx, hy, hz2, 1, Math.atan2(-hover.nx, -hover.nz)]);
      wp.push([ax, Math.max(hy + 60, groundCoarse(ax, az) + 200), az]);
    }
    const z1 = clamp(hz - side * 4200, -6200, 5600);
    const s2 = Math.max(1, Math.round(Math.abs(z1 - hz) / 1200));
    for (let i = 1; i <= s2; i++) wp.push(cruise(hz + ((z1 - hz) * i) / s2));
    Object.assign(heli, { age: 0, wt: 0, on: true, x: wp[0][0], y: wp[0][1], z: wp[0][2], vx: 0, vy: 0, vz: side * -40, yaw: Math.atan2(0, -side), pitch: 0, bank: 0, wp, wi: 1, hover: 0, ax: 0, az: 0, offX: 0, offY: 0, offZ: 0 });
    return true;
  }

  function stepHeli(dt) {
    if (!heli.on) {
      if (clock > heli.next && (screen === 'play' || screen === 'title')) {
        if (!spawnHeli(false)) heli.next = clock + 20;
      }
      return;
    }
    heli.age += dt;
    heli.wt += dt;
    if (heli.wt > 45 && heli.hover === 0) { heli.wi++; heli.wt = 0; }
    if (heli.age > 260 && (heli.dist > 1500 || !inView(heli.x, heli.y, heli.z, 8))) heli.wi = heli.wp.length;
    const w = heli.wp[heli.wi];
    if (!w) { heli.on = false; heli.next = clock + SL.heli[0] + rand() * (SL.heli[1] - SL.heli[0]); return; }
    const m = avoid(heli.x, heli.y, heli.z, 420);
    const ko = Math.min(1, dt * 0.6);
    heli.offX += (rep.x * 380 - heli.offX) * ko;
    heli.offY += (Math.max(0, rep.m) * 140 - heli.offY) * ko;
    heli.offZ += (rep.z * 380 - heli.offZ) * ko;
    const tx = w[0] + heli.offX, ty = w[1] + heli.offY, tz = w[2] + heli.offZ;
    const dx = tx - heli.x, dy = ty - heli.y, dz = tz - heli.z;
    const d = len3(dx, dy, dz);
    const hoverPt = w[3] === 1;
    const last = heli.wi === heli.wp.length - 1;
    const vmax = hoverPt || last ? Math.min(46, Math.sqrt(2 * 2.2 * Math.max(0, d - 5)) + (last ? 30 : 0)) : 46;
    const dvx = d > 0.1 ? (dx / d) * vmax : 0, dvy = d > 0.1 ? clamp(dy * 0.4, -6, 6) : 0, dvz = d > 0.1 ? (dz / d) * vmax : 0;
    const gh = Math.max(groundCoarse(heli.x + heli.vx * 4, heli.z + heli.vz * 4), groundCoarse(heli.x, heli.z));
    const climbFix = heli.y < gh + 110 && !(hoverPt && d < 60) ? 5 : 0;
    const ax = clamp(dvx - heli.vx, -3, 3), az = clamp(dvz - heli.vz, -3, 3), ay = clamp(dvy + climbFix - heli.vy, -2.5, 2.5);
    heli.vx += ax * dt; heli.vy += ay * dt; heli.vz += az * dt;
    heli.x += heli.vx * dt; heli.y += heli.vy * dt; heli.z += heli.vz * dt;
    heli.ax += (ax - heli.ax) * Math.min(1, dt * 2);
    heli.az += (az - heli.az) * Math.min(1, dt * 2);
    const hs = len2(heli.vx, heli.vz);
    if (hoverPt && d < 12) {
      heli.hover += dt;
      const yawT = w[4];
      heli.yaw += wrapAngle(yawT - heli.yaw) * Math.min(1, dt * 0.6);
      if (heli.hover > 22) { heli.wi++; heli.hover = 0; heli.wt = 0; }
    } else {
      if (hs > 4) heli.yaw += wrapAngle(Math.atan2(heli.vx, heli.vz) - heli.yaw) * Math.min(1, dt * 0.9);
      if (!hoverPt && d < 90) { heli.wi++; heli.wt = 0; }
      if (last && d < 200) { heli.on = false; heli.next = clock + SL.heli[0] + rand() * (SL.heli[1] - SL.heli[0]); }
    }
    const fwdX = Math.sin(heli.yaw), fwdZ = Math.cos(heli.yaw);
    const along = heli.ax * fwdX + heli.az * fwdZ;
    const lat = heli.ax * fwdZ - heli.az * fwdX;
    const vAlong = heli.vx * fwdX + heli.vz * fwdZ;
    const pitchT = -clamp(vAlong / 46, -0.3, 1) * 0.12 - clamp(along / 9.8, -0.25, 0.25);
    const bankT = clamp(-lat / 9.8, -0.35, 0.35);
    heli.pitch += (pitchT - heli.pitch) * Math.min(1, dt * 1.5);
    heli.bank += (bankT - heli.bank) * Math.min(1, dt * 1.5);
    if (heli.hover > 0) heli.y += Math.sin(clock * 0.8) * 0.15 * dt;
  }

  function writeHeli() {
    if (!heli.on) { heliMesh.visible = false; rotorMesh.visible = false; return; }
    heli.dist = len3(heli.x - cam.x, heli.y - cam.y, heli.z - cam.z);
    if (heli.dist > 7000) { heliMesh.visible = rotorMesh.visible = false; return; }
    const cy = Math.cos(heli.yaw), sy = Math.sin(heli.yaw);
    const cp = Math.cos(heli.pitch), sp = Math.sin(heli.pitch);
    hF.set(sy * cp, sp, cy * cp);
    const bx = -sy * sp, by = cp, bz = -cy * sp;
    const rx = cy, rz = -sy;
    const cb = Math.cos(heli.bank), sb = Math.sin(heli.bank);
    hU.set(bx * cb + rx * sb, by * cb, bz * cb + rz * sb);
    hR.crossVectors(hU, hF);
    heliM.makeBasis(hR, hU, hF);
    heliM.setPosition(heli.x, heli.y, heli.z);
    for (const m of [heliMesh, rotorMesh]) {
      m.matrix.copy(heliM);
      m.matrixWorldNeedsUpdate = true;
      m.visible = true;
    }
  }

  const drop = { on: false, phase: '', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, bank: 0, t: 0, dist: 1e9, speed: 0 };
  const dropM = new THREE.Matrix4();
  const dF = new THREE.Vector3(), dU = new THREE.Vector3(), dR = new THREE.Vector3();
  const SILL = [1.24, 1.04, 0.28];
  function dropBasis() {
    const cy = Math.cos(drop.yaw), sy = Math.sin(drop.yaw), cp = Math.cos(drop.pitch), sp = Math.sin(drop.pitch);
    dF.set(sy * cp, sp, cy * cp);
    const cb = Math.cos(drop.bank), sb = Math.sin(drop.bank);
    dU.set(-sy * sp * cb + cy * sb, cp * cb, -cy * sp * cb - sy * sb);
    dR.crossVectors(dU, dF);
  }
  function stepDrop(ctx, dt) {
    const f = ctx && ctx.flyer;
    const d = f && f.pos && ctx.screen !== 'title' ? f.drop : null;
    if (d && d.door) {
      const h = Number.isFinite(f.heading) ? f.heading : 0;
      drop.yaw = Math.atan2(Math.cos(h), -Math.sin(h));
      drop.pitch = 0;
      drop.bank = 0.02 * Math.sin(clock * 0.9);
      dropBasis();
      drop.x = f.pos.x - dR.x * SILL[0] - dU.x * SILL[1] - dF.x * SILL[2];
      drop.y = f.pos.y - dR.y * SILL[0] - dU.y * SILL[1] - dF.y * SILL[2];
      drop.z = f.pos.z - dR.z * SILL[0] - dU.z * SILL[1] - dF.z * SILL[2];
      drop.vx = drop.vy = drop.vz = 0;
      drop.on = true; drop.phase = 'door'; drop.t = 0;
    } else if (d && !drop.on && (d.t || 0) < 0.4 && f.time < 1) {
      const h = Number.isFinite(f.heading) ? f.heading : 0;
      drop.yaw = Math.atan2(Math.cos(h), -Math.sin(h));
      drop.pitch = 0; drop.bank = 0;
      dropBasis();
      drop.x = f.pos.x - dR.x * SILL[0]; drop.y = f.pos.y + 1.5; drop.z = f.pos.z - dR.z * SILL[0];
      drop.on = true; drop.phase = 'leave'; drop.t = 0;
    } else if (drop.on && drop.phase === 'door') {
      drop.phase = 'leave'; drop.t = 0;
    }
    if (drop.on && drop.phase === 'leave') {
      drop.t += dt;
      const sp = Math.min(32, drop.t * 7);
      drop.pitch = -0.16 * Math.min(1, drop.t / 1.5);
      drop.bank = -0.1 * Math.min(1, drop.t / 2);
      dropBasis();
      const fx = Math.sin(drop.yaw), fz = Math.cos(drop.yaw);
      drop.vx = fx * sp; drop.vz = fz * sp; drop.vy = Math.min(4, drop.t * 1.5);
      drop.x += drop.vx * dt; drop.y += drop.vy * dt; drop.z += drop.vz * dt;
      drop.yaw += dt * 0.12;
      if (drop.t > 14 || (ctx && ctx.screen === 'title')) drop.on = false;
    }
    drop.speed = len3(drop.vx, drop.vy, drop.vz);
    drop.dist = drop.on ? len3(drop.x - cam.x, drop.y - cam.y, drop.z - cam.z) : 1e9;
    if (!drop.on || drop.dist > 6000) { dropMesh.visible = dropRotor.visible = false; return; }
    dropBasis();
    dropM.makeBasis(dR, dU, dF);
    dropM.setPosition(drop.x, drop.y, drop.z);
    for (const m of [dropMesh, dropRotor]) { m.matrix.copy(dropM); m.matrixWorldNeedsUpdate = true; m.visible = true; }
  }

  function sync(ctx) {
    const f = ctx && ctx.flyer;
    if (f && f.pos) {
      pilot.on = ctx.screen === 'play';
      pilot.x = f.pos.x; pilot.y = f.pos.y; pilot.z = f.pos.z;
      if (f.vel) { pilot.vx = f.vel.x; pilot.vy = f.vel.y; pilot.vz = f.vel.z; pilot.speed = f.vel.length(); }
      else { pilot.vx = pilot.vy = pilot.vz = 0; pilot.speed = 0; }
      pilot.mode = f.mode || 'ready';
      pilot.heading = Number.isFinite(f.heading) ? f.heading : 0;
    } else pilot.on = false;
  }

  function fillPeople(dt) {
    const wantG = Math.round(tier.gliders * (Number.isFinite(SL.paragliders) ? SL.paragliders : 4));
    let g = activePeople('glider');
    let spawned = 0;
    if (g > wantG) {
      for (const p of people) {
        if (g <= wantG) break;
        if (p.on && p.role === 'glider' && (p.dist > 2500 || !inView(p.x, p.y + 4, p.z, 8))) { p.on = false; g--; }
      }
    }
    while (g < wantG && spawned < (firstFill ? wantG : 1)) {
      if (!spawnGlider(firstFill)) break;
      g++;
      spawned++;
    }
    firstFill = false;
    const wantP = Math.round(tier.pilots * SL.pilots * 10) / 10;
    if (wantP > 0 && clock > nextPilot) {
      if (activePeople('pilot') < Math.max(1, Math.floor(wantP)) && (screen === 'play' || screen === 'title')) {
        if (spawnPilot()) nextPilot = clock + (60 + rand() * 90) / Math.max(0.3, SL.pilots);
        else nextPilot = clock + 12;
      } else nextPilot = clock + 10;
    }
  }

  let chimneyList = null;
  let houses = null;
  let housesLoading = false;
  let smokeCheck = 0;
  let smokeKey = '';
  let smokePicked = [];
  let smokeCx = 1e9, smokeCz = 1e9;
  let lastCtx = null;

  function chimneySources() {
    if (chimneyList) return chimneyList;
    const bl = buildingsMod();
    if (bl && typeof bl.chimneys === 'function') {
      try { const l = bl.chimneys(); if (Array.isArray(l) && l.length) return l; } catch (_) {}
    }
    if (!houses && !housesLoading) {
      housesLoading = true;
      fetch(HOUSES_URL).then((r) => (r.ok ? r.json() : null)).then((j) => {
        if (!j || !Array.isArray(j.items)) return;
        houses = j.items.filter((it) => it[2] * it[3] > 40).map((it) => ({ x: it[0] + Math.cos(it[4]) * it[2] * 0.22, z: it[1] - Math.sin(it[4]) * it[2] * 0.22, h: 5.5 + Math.min(4, Math.min(it[2], it[3]) * 0.35) }));
        smokeDirty = true;
      }).catch(() => {});
    }
    return houses || [];
  }

  function manageSmoke() {
    smokeDirty = false;
    smokeCx = cam.x; smokeCz = cam.z;
    const frac = (SL.smoke > 0 ? SMOKE_FRAC[seasonName] : 0) || 0;
    const cap = Math.round(SMOKE_MAX * Math.min(1, tier.smoke) * (level >= 2 ? 1 : 0.75));
    const s = slots.smoke;
    if (frac <= 0 || cap <= 0) { if (s.n) { beginWrite(s); endWrite(s); } smokeKey = ''; smokePicked = []; return; }
    const list = chimneySources();
    const sc = [];
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.z)) continue;
      if (hash1(Math.round(c.x * 3.1) * 0.913 + Math.round(c.z * 2.7) * 0.377) >= frac) continue;
      const d = len2(c.x - cam.x, c.z - cam.z);
      if (d > 1800) continue;
      let ring = false;
      for (const L of LINES) if (L.landing && len2(c.x - L.landing.x, c.z - L.landing.z) < 60) { ring = true; break; }
      if (ring) continue;
      sc.push([d, i]);
    }
    sc.sort((a, b) => a[0] - b[0]);
    const pick = sc.slice(0, cap).map((p) => p[1]).sort((a, b) => a - b);
    const key = seasonName + ':' + level + ':' + pick.join(',');
    if (key === smokeKey) return;
    smokeKey = key;
    smokePicked = pick.map((i) => { const c = list[i]; return { x: c.x, y: Number.isFinite(c.y) ? c.y : ground(c.x, c.z) + (c.h || 7), z: c.z }; });
    const rise = 0.85;
    const lean = seasonName === 'winter' ? 0.14 : 0.36;
    const wl = len2(WIND_X, WIND_Z);
    const wx = (WIND_X / wl) * rise * lean, wz = (WIND_Z / wl) * rise * lean;
    beginWrite(s);
    for (const i of pick) {
      const c = list[i];
      const y = Number.isFinite(c.y) ? c.y : ground(c.x, c.z) + (c.h || 7);
      const strength = 0.75 + 0.25 * hash1(i * 5.3);
      for (let k = 0; k < SMOKE_PUFFS; k++) {
        const seed = (k + hash1(i * 13.1 + k) * 0.6) / SMOKE_PUFFS;
        writeInst(s, c.x, y, c.z, seed, wx, wz, rise, 21, 0, 0, 0, 0, strength, 0, 0, 0);
      }
    }
    endWrite(s);
  }

  const lastCamPos = new THREE.Vector3(1e9, 0, 0);
  function placeTitleGliders(camera) {
    const fwd = tmpV.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const fl = len2(fwd.x, fwd.z) || 1;
    const hx = fwd.x / fl, hz = fwd.z / fl;
    const rx = -hz, rz = hx;
    const gl = people.filter((p) => p.on && p.role === 'glider').sort((a, b) => a.dist - b.dist);
    for (let k = 0; k < 2; k++) {
      const p = gl[k] || freePerson();
      if (!p) break;
      const d = k === 0 ? 560 : 1050;
      const side = k === 0 ? 0.1 : 0.24;
      const x = cam.x + hx * d + rx * d * side, z = cam.z + hz * d + rz * d * side;
      let y = cam.y + (k === 0 ? -25 : 70);
      const g = Math.max(groundCoarse(x, z), groundCoarse(x + rx * 40, z + rz * 40), groundCoarse(x - rx * 40, z - rz * 40));
      if (y < g + 250) y = g + 250;
      const psi = Math.atan2(k === 0 ? rx : -rx, k === 0 ? rz : -rz);
      Object.assign(p, { on: true, role: 'glider', kind: 0, x, y, z, psi, bank: 0, bankT: 0, state: k === 0 ? 'thermal' : 'cruise', timer: 70 + rand() * 30, open: 1, design: Math.floor(rand() * 10) + (k === 0 ? 10 : 0), dir: k === 0 ? -1 : 1, climb: 0.5, va: 10.5, t: 0, tx: x + Math.sin(psi) * 1500, tz: z + Math.cos(psi) * 1500, tsHold: 0, dist: d });
    }
  }

  const loading = fetch(SPOTS_URL).then((r) => { if (!r.ok) throw new Error('life spots ' + r.status); return r.json(); }).then((j) => {
    if (disposed) return;
    const herdOf = new Int32Array(j.cows.length);
    j.herds.forEach((h, hi) => { for (let k = 0; k < h[5]; k++) herdOf[h[4] + k] = hi; });
    spots = {
      herds: j.herds,
      cows: j.cows,
      cowHerd: herdOf,
      cliffs: j.cliffs.map((c) => ({ x: c[0], y: c[1], z: c[2], nx: c[3], nz: c[4], top: c[5], lineDist: c[6] })),
      peaks: j.peaks.map((p) => ({ x: p[0], y: p[1], z: p[2] })),
      meadows: j.meadows.map((m) => ({ x: m[0], y: m[1], z: m[2] })),
      fields: j.fields.map((m) => ({ x: m[0], y: m[1], z: m[2] })),
      valley: j.valley
    };
    spots.perches = spots.peaks.concat(spots.cliffs);
    ready = true;
  }).catch((e) => { failed = e; console.warn('life: ' + (e && e.message)); });

  const perf = { ms: 0, last: 0 };

  function update(dt, ctx) {
    if (disposed || !enabled || !ready) return;
    const t0 = performance.now();
    dt = Math.min(0.1, Math.max(0, dt || 0));
    frameNo++;
    clock += dt;
    U.uTime.value = clock;
    const camera = (ctx && ctx.camera) || opts.camera;
    if (!camera) return;
    opts.camera = camera;
    cam.copy(camera.position);
    const canvasH = ctx && ctx.renderer && ctx.renderer.domElement ? ctx.renderer.domElement.height : 1080;
    U.uPx.value = (camera.fov * Math.PI / 180) / Math.max(200, canvasH);
    projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreen);
    screen = (ctx && ctx.screen) || 'play';
    lastCtx = ctx || null;
    resolveSeason(ctx);
    const cut = cam.distanceToSquared(lastCamPos) > 3600;
    lastCamPos.copy(cam);
    updateCorridor(ctx);
    sync(ctx);
    flockCheck -= dt;
    if (flockDirty || flockCheck <= 0) { manageFlocks(); flockCheck = 0.8; }
    if (frameNo % 15 === 0) manageExitFlock();
    herdCheck -= dt;
    if (herdDirty || herdCheck <= 0 || len2(cam.x - herdCx, cam.z - herdCz) > 150) { manageHerds(); herdCheck = 1.2; }
    smokeCheck -= dt;
    if (smokeDirty || smokeCheck <= 0 || len2(cam.x - smokeCx, cam.z - smokeCz) > 400) { manageSmoke(); smokeCheck = 4; }
    if (cut && screen === 'title') { placeTitleGliders(camera); firstFill = false; }
    if (dt > 0) {
      for (const f of flocks) {
        if (f.dist > 700) { if (((frameNo + f.par) & 1) === 0) stepFlock(f, dt * 2); }
        else stepFlock(f, dt);
      }
      for (const e of eagles) stepEagle(e, dt);
      stepCows(dt);
      for (const p of people) {
        if (!p.on) continue;
        if (p.role === 'glider') stepGlider(p, dt); else stepPilot(p, dt);
      }
      stepHeli(dt);
      heli.spin += 0.014;
      rotorU.uSpin.value.set(heli.spin, heli.spin * 4.7);
      if (frameNo % 20 === 0 || firstFill) fillPeople(dt);
    }
    if (dt > 0 || cam.distanceToSquared(writeCam) > 0.25) {
      writeBirds();
      writePeople();
      writeCam.copy(cam);
    }
    writeCows();
    writeHeli();
    stepDrop(ctx, dt);
    if (warm > 0) {
      warm--;
      for (const m of allMeshes) { m.visible = true; m.frustumCulled = false; }
    } else if (warm === 0) {
      warm = -1;
      warmed = true;
      for (const m of allMeshes) m.frustumCulled = true;
      for (const sl of Object.values(slots)) sl.mesh.visible = sl.n > 0;
      shadowMesh.visible = slots.cowNear.n > 0 && level > 0;
      heliMesh.visible = rotorMesh.visible = heli.on;
      dropMesh.visible = dropRotor.visible = drop.on;
    }
    const ms = performance.now() - t0;
    perf.last = ms;
    perf.ms += (ms - perf.ms) * 0.05;
  }

  function setQuality(l) {
    level = clamp(l | 0, 0, 2);
    tier = TIERS[level];
    group.visible = enabled;
    if (!warmed && warm < 0) warm = 3;
    flockDirty = true;
    herdDirty = true;
    smokeDirty = true;
  }

  function setEnabled(on) {
    enabled = !!on;
    group.visible = enabled;
  }

  const soundPool = [];
  function soundSlot(i) {
    if (!soundPool[i]) soundPool[i] = { kind: '', x: 0, y: 0, z: 0, dist: 0, level: 0, seed: 0, speed: 0 };
    return soundPool[i];
  }

  function sounds(out = [], max = 12) {
    out.length = 0;
    if (!ready || !enabled) return out;
    let n = 0;
    const push = (kind, x, y, z, dist, lvl, seed, speed) => {
      const s = soundSlot(n++);
      s.kind = kind; s.x = x; s.y = y; s.z = z; s.dist = dist; s.level = lvl; s.seed = seed; s.speed = speed || 0;
      out.push(s);
    };
    if (heli.on && heli.dist < 5000) push('heli', heli.x, heli.y, heli.z, heli.dist, 1, 0, len3(heli.vx, heli.vy, heli.vz));
    for (const f of flocks) if (f.dist < 450) push(f.kind === 0 ? 'chough' : 'crow', f.cx, f.cy, f.cz, f.dist, Math.min(1, 0.35 + f.calls + (f.scatter > 0 ? 0.4 : 0)), f.anchor.x, 0);
    if (eagleOn()) for (const e of eagles) { const d = len3(e.x - cam.x, e.y - cam.y, e.z - cam.z); if (d < 350) push('eagle', e.x, e.y, e.z, d, 0.4, e.idx, 0); }
    const cows = soundCows;
    cows.length = 0;
    for (const c of activeCows) if (c.dist < 400 && c.snapped) cows.push(c);
    cows.sort((a, b) => a.dist - b.dist);
    for (let i = 0; i < cows.length && out.length < max; i++) { const c = cows[i]; push('cowbell', c.x, c.y + 0.85, c.z, c.dist, c.bell, c.seed, c.walk * 0.55); }
    return out;
  }

  const listeners = { scatter: new Set(), 'cow-lick': new Set() };
  function on(name, fn) {
    if (!listeners[name] || typeof fn !== 'function') return () => {};
    listeners[name].add(fn);
    return () => listeners[name].delete(fn);
  }
  function emit(name, ev) {
    const set = listeners[name];
    if (!set || !set.size) return;
    for (const fn of set) { try { fn(ev); } catch (err) { console.error(err); } }
  }

  const flockPool = [];
  function flockList(out = []) {
    out.length = 0;
    if (!enabled) return out;
    for (let i = 0; i < flocks.length; i++) {
      const f = flocks[i];
      const o = flockPool[i] || (flockPool[i] = { x: 0, y: 0, z: 0, n: 0, kind: '', scatter: false, dist: 0 });
      o.x = f.cx; o.y = f.cy; o.z = f.cz; o.n = f.members.length; o.kind = f.kind === 0 ? 'chough' : 'crow'; o.scatter = f.scatter > 0; o.dist = f.dist;
      out.push(o);
    }
    return out;
  }

  function cowList(out = []) {
    out.length = 0;
    if (!enabled) return out;
    for (const c of activeCows) out.push(c);
    return out;
  }

  function stats() {
    let draws = 0, tris = 0;
    if (group.visible) for (const s of Object.values(slots)) if (s.mesh.visible) { draws++; tris += s.n * s.tris; }
    if (group.visible && shadowMesh.visible) draws++;
    if (group.visible && heliMesh.visible) { draws += 2; tris += geos.heli.index.count / 3 + geos.rotor.index.count / 3; }
    let birdsN = 0;
    for (const f of flocks) birdsN += f.members.length;
    return {
      ready, failed: failed ? String(failed.message || failed) : null, quality: level, season: seasonName,
      flocks: flocks.length, birds: birdsN, drawnBirds: slots.birds.n, eagles: eagles.length,
      herds: activeHerds.length, cows: activeCows.length, cowsNear: slots.cowNear.n, cowsFar: slots.cowFar.n,
      gliders: activePeople('glider'), pilots: activePeople('pilot'), heli: heli.on, heliDist: heli.on ? Math.round(heli.dist) : null, smoke: slots.smoke.n / SMOKE_PUFFS,
      draws, tris: Math.round(tris), cpuMs: +perf.ms.toFixed(3), lastMs: +perf.last.toFixed(3)
    };
  }

  function dispose() {
    disposed = true;
    scene.remove(group);
    for (const s of Object.values(slots)) {
      for (const k of ['position', 'normal', 'aA']) s.geo.deleteAttribute(k);
      s.geo.setIndex(null);
      s.geo.dispose();
    }
    for (const g of Object.values(geos)) g.dispose();
    for (const m of [birdMat, cowMat, peopleMat, heliMat, rotorMat, smokeMat, shadowMat]) m.dispose();
    shadowGeo.dispose();
    if (herd) { herd.tex.dispose(); herd.mat.dispose(); herd.geo.dispose(); }
    cowState.clear();
    activeCows = [];
  }

  const debug = {
    spawnHeli: () => { heli.on = false; return spawnHeli(true); },
    spawnPilot: () => spawnPilot(),
    spawnGlider: (x, y, z, tandem) => {
      const p = freePerson();
      if (!p) return false;
      Object.assign(p, { tsHold: 0, on: true, role: 'glider', kind: 0, x, y, z, psi: 0, bank: 0, bankT: 0, state: 'cruise', timer: 60, open: 1, design: Math.floor(rand() * 10) + (tandem ? 10 : 0), dir: 1, climb: 1.5, va: 10.5, t: 0, tx: x, tz: z + 2000 });
      return true;
    },
    heli: () => ({ on: heli.on, x: heli.x, y: heli.y, z: heli.z, wi: heli.wi, n: heli.wp.length, hover: heli.hover }),
    people: () => people.filter((p) => p.on).map((p) => ({ role: p.role, kind: p.kind, state: p.state, x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1), agl: +p.agl.toFixed(1), dist: Math.round(p.dist), open: +p.open.toFixed(2) })),
    flocks: () => flocks.map((f) => ({ kind: f.kind, n: f.members.length, x: Math.round(f.cx), y: Math.round(f.cy), z: Math.round(f.cz), dist: Math.round(f.dist), scatter: +f.scatter.toFixed(2) })),
    eagles: () => eagles.map((e) => ({ x: Math.round(e.x), y: Math.round(e.y), z: Math.round(e.z) })),
    cows: () => activeCows.map((c) => ({ x: +c.x.toFixed(1), y: +c.y.toFixed(2), z: +c.z.toFixed(1), d: Math.round(c.dist), state: c.state, breed: c.breed })),
    spots: () => spots,
    setSeason: (n) => { seasonCtl = n; seasonName = ''; },
    corridor: () => corridor.seg.slice(),
    smoke: () => ({ key: smokeKey, n: slots.smoke.n, houses: houses ? houses.length : -1, loading: housesLoading, want: SL.smoke, src: smokePicked.slice() })
  };

  function setChimneys(list) {
    chimneyList = Array.isArray(list) && list.length ? list : null;
    smokeDirty = true;
  }

  return { group, update, setQuality, setEnabled, setChimneys, dispose, sounds, cows: cowList, flocks: flockList, on, stats, debug, loading, dropHeli: drop, get ready() { return ready; } };
}
