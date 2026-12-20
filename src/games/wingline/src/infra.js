import * as THREE from 'three';
import { ensureSeasonUniforms } from './season.js';

const DATA_URL = new URL('../models/infra/', import.meta.url).href;
const HALF = 7000;
const CHUNK = 500;
const NCH = 28;
const BUCKET = { rope: 14000, big: 7000, rail: 7000, small: 2000, wire: 2000, rails3d: 1000 };
const CELL = 64;

const TIERS = [
  { road: 420, path: 0, rail: 1100, small: 300, wire: 450, rope: 9000, big: 3500, chairs: 0, r3d: 140, budget: 1 },
  { road: 850, path: 380, rail: 1700, small: 620, wire: 900, rope: 12000, big: 5000, chairs: 650, r3d: 260, budget: 2 },
  { road: 1300, path: 620, rail: 2500, small: 950, wire: 1400, rope: 14000, big: 8000, chairs: 1700, r3d: 420, budget: 3 }
];

const LIVERY = {
  schilthorn: [[0.48, 0.035, 0.02], [0.62, 0.63, 0.64]],
  panorama: [[0.55, 0.56, 0.58], [0.05, 0.05, 0.055]],
  grutschalp: [[0.6, 0.61, 0.62], [0.5, 0.04, 0.02]],
  mannlichen: [[0.5, 0.05, 0.025], [0.7, 0.7, 0.7]],
  small: [[0.52, 0.06, 0.02], [0.65, 0.65, 0.65]],
  wab: [[0.02, 0.13, 0.04], [0.74, 0.6, 0.2]],
  blm: [[0.3, 0.05, 0.025], [0.72, 0.64, 0.46]],
  jb: [[0.55, 0.025, 0.02], [0.82, 0.82, 0.8]],
  funi: [[0.6, 0.06, 0.02], [0.82, 0.82, 0.8]],
  bob: [[0.03, 0.07, 0.3], [0.85, 0.85, 0.82]]
};

const CONSIST = {
  wab: { cars: 2, len: 17 },
  blm: { cars: 2, len: 14.5 },
  jb: { cars: 2, len: 16 },
  funi: { cars: 1, len: 9.5 },
  bob: { cars: 3, len: 17.5 }
};

const CLOSED_AUTUMN = ['wm', 'amh'];

const FALLBACK_LIGHT = `
uniform sampler2D shadeMap;
uniform vec2 worldOrigin;
uniform float worldSize;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 skyAmbient;
uniform vec3 groundBounce;
uniform vec3 fogColor;
uniform float fogDensity;
uniform float fogHeight;
vec2 terrainShade(vec3 wp) { return texture2D(shadeMap, (wp.xz - worldOrigin) / worldSize).rg; }
vec3 terrainLightV(vec3 albedo, vec3 n, vec2 s, float ao) {
  vec3 sky = skyAmbient * (0.6 + 0.4 * n.y);
  vec3 bounce = groundBounce * (0.55 - 0.45 * n.y);
  return albedo * (sunColor * max(dot(n, sunDir), 0.0) * s.r * 0.84 + (sky + bounce) * mix(1.0, s.g, 0.8) * ao);
}
vec3 terrainFog(vec3 col, vec3 wp) {
  float d = distance(cameraPosition, wp);
  float h = max(wp.y - fogHeight, 0.0);
  float f = 1.0 - exp(-d * fogDensity * exp(-h * 0.00045));
  return mix(col, fogColor, clamp(f, 0.0, 0.94));
}
`;

const SEASON_DECL = `
uniform float infSnowLine;
uniform float infSnowAmount;
uniform float infSnowSoft;
uniform float infSnowAspect;
uniform float infSnowSlope;
uniform float infAutumn;
uniform float infWetness;
uniform float infFrost;
uniform vec4 infWeights;
float infSnow(vec3 wp, vec3 n, float sunVis, float jitter) {
  float he = wp.y - infSnowAspect * n.z + (1.0 - clamp(sunVis, 0.0, 1.0)) * infSnowAspect * 0.5 + jitter * infSnowSoft;
  float alt = smoothstep(infSnowLine - infSnowSoft, infSnowLine + infSnowSoft, he);
  float c0 = cos(radians(infSnowSlope + 8.0));
  float c1 = cos(radians(infSnowSlope - 8.0));
  return infSnowAmount * alt * smoothstep(c0, c1, n.y);
}
`;

const SEASON_KEYS = { infSnowLine: ['snowLine', 3150], infSnowAmount: ['snowAmount', 0], infSnowSoft: ['snowSoft', 220], infSnowAspect: ['snowAspect', 250], infSnowSlope: ['snowSlope', 42], infAutumn: ['autumn', 0], infWetness: ['wetness', 0.2], infFrost: ['frost', 0] };

const NOISE_GLSL = `
float ihash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float inoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ihash(i), ihash(i + vec2(1.0, 0.0)), f.x), mix(ihash(i + vec2(0.0, 1.0)), ihash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float ifbm(vec2 p) { return inoise(p) * 0.55 + inoise(p * 2.13 + 7.1) * 0.3 + inoise(p * 4.37 + 3.7) * 0.15; }
float iline(float x, float hw, float aa) { return 1.0 - smoothstep(hw - aa, hw + aa, abs(x)); }
`;

const RIBBON_VS = `
attribute vec2 aUv;
attribute vec4 aInfo;
attribute vec3 aMorph;
uniform vec2 uBias;
uniform vec4 uFade;
varying vec3 vWorld;
varying vec3 vN;
varying vec2 vUv;
varying vec4 vInfo;
varying float vFade;
void main() {
  vec3 p0 = position;
  if (aMorph.z > 0.0) p0.y = mix(p0.y, aMorph.x, smoothstep(aMorph.y, aMorph.z, distance(p0, cameraPosition)));
  vec4 wp = modelMatrix * vec4(p0, 1.0);
  vWorld = wp.xyz;
  vN = normal;
  vUv = aUv;
  vInfo = vec4(aInfo.x, aInfo.y / 20.0, aInfo.z / 100.0, aInfo.w / 255.0);
  vec4 mv = viewMatrix * wp;
  float d = max(-mv.z, 0.001);
  float k = aInfo.x;
  float far = k < 2.5 ? uFade.x : (k < 5.5 ? uFade.y : uFade.z);
  vFade = 1.0 - smoothstep(far * 0.7, far, distance(wp.xyz, cameraPosition));
  float b = uBias.x + d * uBias.y;
  mv.xyz *= max(d - b, d * 0.55) / d;
  gl_Position = projectionMatrix * mv;
}`;

const RIBBON_FS = `
varying vec3 vWorld;
varying vec3 vN;
varying vec2 vUv;
varying vec4 vInfo;
varying float vFade;
void main() {
  if (vFade <= 0.001) discard;
  float kind = floor(vInfo.x + 0.5);
  float hw = vInfo.y;
  float x = vUv.x * hw;
  float ax = abs(x);
  float along = vUv.y;
  vec3 wp = vWorld;
  vec3 n = normalize(vN);
  float fw = length(fwidth(wp.xz));
  float det = 1.0 - smoothstep(0.03, 0.22, fw);
  float aa = max(fwidth(x), 0.004);
  vec2 sh = terrainShade(wp);
  float snow = infSnow(wp, n, sh.r, ifbm(wp.xz * 0.05) - 0.5);
  float wet = smoothstep(0.25, 0.7, infWetness) * (1.0 - snow);
  float big = ifbm(wp.xz * 0.21);
  float grain = mix(0.5, ihash(floor(wp.xz * 22.0)), det);
  vec3 snowCol = vec3(0.8, 0.82, 0.87);
  vec3 alb;
  float a = 1.0;
  float gloss = 0.0;
  if (kind < 1.5) {
    vec3 base = kind < 0.5 ? vec3(0.068, 0.066, 0.063) : vec3(0.085, 0.082, 0.077);
    alb = base * (0.78 + 0.44 * big) * (0.84 + 0.32 * grain);
    float lane = hw > 2.0 ? hw * 0.5 : 0.0;
    float oil = iline(ax - lane, 0.28, 0.2);
    float wheel = iline(abs(ax - lane) - 0.8, 0.22, 0.18);
    alb *= (1.0 - 0.13 * oil) * (1.0 + 0.07 * wheel);
    float patchN = inoise(wp.xz * 0.07 + vInfo.w * 13.0);
    alb *= mix(1.0, 0.72, smoothstep(0.74, 0.76, patchN) * 0.8);
    if (kind < 0.5 && hw > 1.9) {
      float dash = 1.0 - smoothstep(0.3333 - 0.02, 0.3333, fract(along / 9.0));
      float mark = iline(x, 0.06, aa) * dash;
      mark *= 0.7 + 0.3 * inoise(wp.xz * 3.0);
      alb = mix(alb, vec3(0.5, 0.5, 0.47), clamp(mark, 0.0, 1.0) * (1.0 - snow * 0.8));
    }
    float e = hw - 0.16 - (kind > 0.5 ? 0.28 * inoise(wp.xz * 1.3) : 0.0);
    a = 1.0 - smoothstep(e, hw, ax);
    alb *= mix(1.0, 0.56, wet);
    gloss = wet * 0.75;
    float pud = smoothstep(0.62, 0.7, ifbm(wp.xz * 0.15 + 3.0)) * wet * (1.0 - smoothstep(hw * 0.55, hw, ax));
    gloss = max(gloss, pud);
    alb *= 1.0 - 0.45 * pud;
    float rs = infSnowAmount * smoothstep(infSnowLine - infSnowSoft * 1.5, infSnowLine + infSnowSoft * 1.5, wp.y);
    if (kind < 0.5) {
      float core = 1.0 - smoothstep(hw * 0.7 - 0.4, hw * 0.7, ax + 0.12 * inoise(wp.xz * 0.8));
      vec3 wetA = vec3(0.041, 0.044, 0.053) * (0.85 + 0.3 * big) * (1.0 + 0.07 * wheel) * (1.0 - 0.1 * oil);
      vec3 bankC = vec3(0.84, 0.87, 0.92) * (0.94 + 0.08 * big);
      alb = mix(alb, mix(bankC, wetA, core), rs);
      gloss = max(gloss, rs * core * 0.55);
    } else {
      float ty = iline(abs(ax - lane) - 0.8, 0.16, 0.14);
      vec3 tyre = vec3(0.67, 0.73, 0.8);
      alb = mix(alb, mix(snowCol * (0.97 + 0.06 * big), tyre, ty * 0.7), rs);
      gloss = max(gloss, rs * ty * 0.2);
    }
  } else if (kind < 2.5) {
    vec3 base = vec3(0.21, 0.195, 0.16);
    alb = base * (0.8 + 0.34 * big) * (0.8 + 0.4 * grain);
    float tr = iline(ax - min(0.8, hw * 0.45), 0.24, 0.12);
    alb *= 1.0 + 0.2 * tr;
    float mid = 1.0 - smoothstep(0.2, 0.42, ax + 0.12 * inoise(wp.xz * 2.0));
    vec3 grass = vec3(0.04, 0.06, 0.022) * (0.7 + 0.6 * big) * mix(vec3(1.0), vec3(1.6, 1.15, 0.6), infAutumn * 0.6);
    alb = mix(alb, grass, mid * 0.75);
    float e = hw - 0.3 - 0.35 * inoise(wp.xz * 1.1);
    a = 1.0 - smoothstep(e, hw, ax);
    alb *= mix(1.0, 0.66, wet);
    float pud = tr * smoothstep(0.64, 0.7, ifbm(wp.xz * 0.3 + 5.0)) * wet;
    gloss = pud;
    alb *= 1.0 - 0.5 * pud;
    alb = mix(alb, snowCol, snow * (1.0 - 0.4 * tr));
  } else if (kind < 5.5) {
    vec3 base = vec3(0.23, 0.205, 0.165);
    alb = base * (0.78 + 0.4 * big) * (0.8 + 0.4 * grain);
    float worn = 1.0 - smoothstep(0.0, hw, ax);
    alb *= 0.9 + 0.25 * worn;
    float stone = step(0.86, ihash(floor(wp.xz * 9.0))) * det;
    alb = mix(alb, vec3(0.2, 0.2, 0.19), stone * 0.55);
    float e = hw * (kind < 3.5 ? 0.72 : 0.58) - hw * 0.35 * inoise(wp.xz * 1.7 + 4.0);
    a = 1.0 - smoothstep(e, hw, ax);
    a *= kind < 3.5 ? 0.95 : (kind < 4.5 ? 0.85 : 0.5 * step(0.35, inoise(vec2(along * 0.15, vInfo.w))));
    float leafP = 0.3 * infAutumn * (1.0 - smoothstep(1500.0, 1900.0, wp.y));
    vec2 lc = floor(wp.xz * 7.0);
    float leaf = step(1.0 - leafP, ihash(lc + 13.0)) * det;
    alb = mix(alb, mix(vec3(0.34, 0.11, 0.02), vec3(0.3, 0.19, 0.03), ihash(lc + 3.0)), leaf);
    alb *= mix(1.0, 0.68, wet);
    a *= 1.0 - smoothstep(0.12, 0.55, snow);
  } else {
    float g = vInfo.z;
    float tx = vInfo.w > 0.5 ? abs(ax - 1.85) : ax;
    float st = mix(0.5, ihash(floor(wp.xz * 14.0)), det);
    alb = vec3(0.12, 0.108, 0.095) * (0.6 + 0.7 * st) * (0.85 + 0.3 * big);
    float fa = max(fwidth(along), 0.01);
    float sleeper = iline((fract(along / 0.62) - 0.5) * 0.62, 0.11, fa) * (1.0 - smoothstep(g * 0.5 + 0.34, g * 0.5 + 0.42, tx));
    alb = mix(alb, vec3(0.15, 0.145, 0.14), sleeper * 0.9);
    float rail = iline(tx - g * 0.5, 0.036, aa);
    float rack = kind > 6.5 ? iline(tx, 0.06, aa) : 0.0;
    alb = mix(alb, vec3(0.2, 0.19, 0.18), rail);
    alb = mix(alb, vec3(0.03, 0.028, 0.026), rack);
    a = 1.0 - smoothstep(hw - 0.5, hw, ax + 0.15 * inoise(wp.xz * 2.0));
    vec2 lc = floor(wp.xz * 6.0);
    float leaf = step(1.0 - 0.18 * infAutumn * (1.0 - smoothstep(1500.0, 1900.0, wp.y)), ihash(lc + 21.0)) * det * (1.0 - rail);
    alb = mix(alb, mix(vec3(0.32, 0.1, 0.02), vec3(0.28, 0.18, 0.03), ihash(lc + 5.0)), leaf);
    alb *= mix(1.0, 0.75, wet);
    gloss = rail * 0.5;
    alb = mix(alb, snowCol, snow * (1.0 - rail) * (0.72 + 0.28 * (1.0 - sleeper)));
  }
  vec3 col = terrainLightV(alb, n, sh, 1.0);
  if (gloss > 0.001) {
    vec3 V = normalize(wp - cameraPosition);
    vec3 R = reflect(V, n);
    float fres = 0.04 + 0.96 * pow(clamp(1.0 - dot(-V, n), 0.0, 1.0), 5.0);
    vec3 skyR = skyAmbient * 1.35 * (0.75 + 0.25 * R.y);
    col = mix(col, skyR, fres * gloss * 0.85);
    col += sunColor * pow(max(dot(R, sunDir), 0.0), 90.0) * gloss * sh.r * 1.6;
  }
  col = terrainFog(col, wp);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * vFade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SOLID_VS = `
attribute vec3 aCol;
attribute vec3 aMat;
#ifdef USE_INSTANCING
attribute vec3 iTint;
attribute vec3 iTint2;
attribute float iSun;
#else
attribute float aSun;
#endif
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vCol;
varying vec3 vMat;
varying float vSun;
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
  n = mat3(instanceMatrix) * n;
  vCol = aMat.x < 0.25 ? aCol : (aMat.x < 0.75 ? iTint : iTint2) * aCol;
  vSun = iSun;
#else
  vCol = aCol;
  vSun = aSun;
#endif
  vec4 w = modelMatrix * p;
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * n);
  vMat = aMat;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SOLID_FS = `
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vCol;
varying vec3 vMat;
varying float vSun;
void main() {
  vec3 n = normalize(vN);
  vec3 V = normalize(vWorld - cameraPosition);
  vec3 alb = vCol;
  float glass = step(0.5, vMat.z);
  float up = smoothstep(0.55, 0.85, n.y);
  float snowAlt = smoothstep(infSnowLine - infSnowSoft - 700.0, infSnowLine + infSnowSoft - 400.0, vWorld.y);
  float snow = infSnowAmount * up * max(snowAlt, infFrost * 0.6) * (1.0 - glass * 0.6);
  float wet = smoothstep(0.25, 0.7, infWetness) * up * (1.0 - snow);
  alb *= 1.0 - 0.22 * wet;
  alb = mix(alb, vec3(0.82, 0.84, 0.88), snow);
  float lam = max(dot(n, sunDir), 0.0);
  vec3 sky = skyAmbient * (0.6 + 0.4 * n.y);
  vec3 bounce = groundBounce * (0.55 - 0.45 * n.y);
  vec3 col = alb * (sunColor * lam * vSun * 0.84 + (sky + bounce));
  float gloss = max(vMat.y, wet * 0.55) * (1.0 - snow);
  vec3 H = normalize(sunDir - V);
  float spec = pow(max(dot(n, H), 0.0), mix(10.0, 120.0, gloss)) * gloss * vSun;
  float fres = pow(clamp(1.0 - dot(n, -V), 0.0, 1.0), 5.0);
  vec3 R = reflect(V, n);
  vec3 skyR = mix(groundBounce * 1.1, skyAmbient * 1.3, smoothstep(-0.25, 0.35, R.y));
  if (glass > 0.5) {
    col = alb * (sky + bounce) * 0.35 + skyR * mix(0.07, 0.55, fres);
    spec *= 2.5;
  }
  col += sunColor * spec * (0.3 + 0.7 * glass);
  col += skyR * fres * gloss * 0.2 * (1.0 - glass);
  col = terrainFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const CABLE_VS = `
attribute vec3 aDir;
attribute vec3 aInfo;
uniform float uPx;
varying vec3 vWorld;
varying float vA;
varying float vSide;
varying vec3 vDir;
varying float vCls;
void main() {
  vec3 p = position;
  vec3 tc = cameraPosition - p;
  float d = length(tc);
  vec3 s = cross(aDir, tc);
  float sl = length(s);
  s = sl > 1e-5 ? s / sl : vec3(0.0, 1.0, 0.0);
  float px = uPx * d;
  float side = mod(aInfo.x, 2.0) * 2.0 - 1.0;
  vCls = floor(aInfo.x / 2.0);
  float rad = aInfo.y / 2000.0;
  float w = max(rad, px * 0.8);
  vA = max(rad / w, aInfo.z / 255.0 * (1.0 - smoothstep(1200.0, 4000.0, d)));
  p += s * side * w;
  vWorld = p;
  vSide = side;
  vDir = aDir;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const CABLE_FS = `
varying vec3 vWorld;
varying float vA;
varying float vSide;
varying vec3 vDir;
varying float vCls;
void main() {
  vec3 T = normalize(vDir);
  vec3 V = normalize(vWorld - cameraPosition);
  float ts = dot(T, sunDir);
  float lam = sqrt(max(1.0 - ts * ts, 0.0));
  vec3 alb = mix(vec3(0.05, 0.05, 0.052), vec3(0.3, 0.31, 0.32), clamp(vCls, 0.0, 1.0));
  float frost = infFrost * smoothstep(infSnowLine - 900.0, infSnowLine, vWorld.y);
  alb = mix(alb, vec3(0.45, 0.47, 0.5), frost * 0.55);
  vec3 col = alb * (sunColor * lam * 0.75 + skyAmbient * 0.95 + groundBounce * 0.45);
  vec3 H = normalize(sunDir - V);
  float th = dot(H, T);
  col += sunColor * pow(max(1.0 - th * th, 0.0), 90.0) * 0.18;
  col = terrainFog(col, vWorld);
  float edge = 1.0 - smoothstep(0.55, 1.0, abs(vSide));
  gl_FragColor = vec4(col, clamp(vA * (0.55 + 0.6 * edge), 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function col(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

const COL = {
  steel: col(0x878c8f),
  steelDark: col(0x3c4044),
  concrete: col(0x8a8984),
  platform: col(0x6e6e6a),
  concreteDark: col(0x6e6c66),
  rail: col(0x5a534c),
  railTop: col(0x9a9894),
  wood: col(0x6b4a2e),
  rubber: col(0x1c1c1c),
  glass: col(0x223038),
  chair: col(0x2a2c30),
  seat: col(0x1f3550),
  white: col(0xd8d8d4)
};
const M_PAINT = [0, 0.12, 0];
const M_METAL = [0, 0.35, 0];
const M_MATTE = [0, 0.0, 0];
const M_GLASS = [0, 0.8, 1];
const M_T1 = [1, 0.2, 0];
const M_T2 = [2, 0.25, 0];

function hyp(a, b, c = 0) {
  return Math.sqrt(a * a + b * b + c * c);
}

function packNormals(N) {
  const out = new Int8Array(N.length);
  for (let i = 0; i < N.length; i++) out[i] = Math.max(-127, Math.min(127, Math.round(N[i] * 127)));
  return out;
}

function packInfo(F) {
  const out = new Uint8Array(F.length);
  for (let i = 0; i < F.length; i += 4) {
    out[i] = Math.round(F[i]);
    out[i + 1] = Math.max(0, Math.min(255, Math.round(F[i + 1] * 20)));
    out[i + 2] = Math.max(0, Math.min(255, Math.round(F[i + 2] * 100)));
    out[i + 3] = Math.max(0, Math.min(255, Math.round(F[i + 3] * 255)));
  }
  return out;
}

function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const NOCAPS = { pz: true, nz: true };

class Geo {
  constructor() {
    this.P = [];
    this.N = [];
    this.C = [];
    this.M = [];
    this.S = [];
    this.I = [];
    this.B = [];
    this.n = 0;
    this.sun = 1;
    this.base = 0;
  }

  v(x, y, z, nx, ny, nz, c, m) {
    this.P.push(x, y, z);
    this.N.push(nx, ny, nz);
    if (m[0] > 0.5) {
      const k = this.ao ? this.ao(y, ny) : 1;
      this.C.push(k, k, k);
    } else this.C.push(c[0], c[1], c[2]);
    this.M.push(m[0], m[1], m[2]);
    this.S.push(typeof this.sun === 'function' ? this.sun(y) : this.sun);
    this.B.push(this.base);
    return this.n++;
  }

  face(cx, cy, cz, N, U, V, c, m) {
    let nx = N[0], ny = N[1], nz = N[2];
    const l = hyp(nx, ny, nz) || 1;
    const ox = cx + nx, oy = cy + ny, oz = cz + nz;
    nx /= l; ny /= l; nz /= l;
    const a = this.v(ox - U[0] - V[0], oy - U[1] - V[1], oz - U[2] - V[2], nx, ny, nz, c, m);
    this.v(ox + U[0] - V[0], oy + U[1] - V[1], oz + U[2] - V[2], nx, ny, nz, c, m);
    this.v(ox + U[0] + V[0], oy + U[1] + V[1], oz + U[2] + V[2], nx, ny, nz, c, m);
    this.v(ox - U[0] + V[0], oy - U[1] + V[1], oz - U[2] + V[2], nx, ny, nz, c, m);
    this.I.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }

  box(cx, cy, cz, X, Y, Z0, c, m, skip) {
    const neg = (a) => [-a[0], -a[1], -a[2]];
    const hx = X[1] * Y[2] - X[2] * Y[1], hy = X[2] * Y[0] - X[0] * Y[2], hz = X[0] * Y[1] - X[1] * Y[0];
    const Z = hx * Z0[0] + hy * Z0[1] + hz * Z0[2] < 0 ? neg(Z0) : Z0;
    if (Z !== Z0 && skip && (skip.pz || skip.nz)) skip = Object.assign({}, skip, { pz: skip.nz, nz: skip.pz });
    if (!skip || !skip.px) this.face(cx, cy, cz, X, Y, Z, c, m);
    if (!skip || !skip.nx) this.face(cx, cy, cz, neg(X), Z, Y, c, m);
    if (!skip || !skip.py) this.face(cx, cy, cz, Y, Z, X, c, m);
    if (!skip || !skip.ny) this.face(cx, cy, cz, neg(Y), X, Z, c, m);
    if (!skip || !skip.pz) this.face(cx, cy, cz, Z, X, Y, c, m);
    if (!skip || !skip.nz) this.face(cx, cy, cz, neg(Z), Y, X, c, m);
  }

  abox(cx, cy, cz, hx, hy, hz, c, m, skip) {
    this.box(cx, cy, cz, [hx, 0, 0], [0, hy, 0], [0, 0, hz], c, m, skip);
  }

  beam(ax, ay, az, bx, by, bz, hw, hh, up, c, m, caps = false) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const L = hyp(dx, dy, dz);
    if (L < 1e-4) return;
    dx /= L; dy /= L; dz /= L;
    let ux = up[0], uy = up[1], uz = up[2];
    if (Math.abs(ux * dx + uy * dy + uz * dz) > 0.98) { ux = 1; uy = 0; uz = 0; if (Math.abs(dx) > 0.9) { ux = 0; uz = 1; } }
    let xx = uy * dz - uz * dy, xy = uz * dx - ux * dz, xz = ux * dy - uy * dx;
    const xl = hyp(xx, xy, xz);
    xx /= xl; xy /= xl; xz /= xl;
    const yx = dy * xz - dz * xy, yy = dz * xx - dx * xz, yz = dx * xy - dy * xx;
    this.box((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, [xx * hw, xy * hw, xz * hw], [yx * hh, yy * hh, yz * hh], [dx * L / 2, dy * L / 2, dz * L / 2], c, m, caps ? null : NOCAPS);
  }

  tube(ax, ay, az, bx, by, bz, r0, r1, seg, c, m) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const L = hyp(dx, dy, dz);
    if (L < 1e-4) return;
    dx /= L; dy /= L; dz /= L;
    let ux = 0, uy = 1, uz = 0;
    if (Math.abs(dy) > 0.95) { ux = 1; uy = 0; }
    let xx = uy * dz - uz * dy, xy = uz * dx - ux * dz, xz = ux * dy - uy * dx;
    const xl = hyp(xx, xy, xz);
    xx /= xl; xy /= xl; xz /= xl;
    const yx = dy * xz - dz * xy, yy = dz * xx - dx * xz, yz = dx * xy - dy * xx;
    const base = this.n;
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      const cs = Math.cos(t), sn = Math.sin(t);
      const nx = xx * cs + yx * sn, ny = xy * cs + yy * sn, nz = xz * cs + yz * sn;
      this.v(ax + nx * r0, ay + ny * r0, az + nz * r0, nx, ny, nz, c, m);
      this.v(bx + nx * r1, by + ny * r1, bz + nz * r1, nx, ny, nz, c, m);
    }
    for (let i = 0; i < seg; i++) {
      const a = base + i * 2;
      this.I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  prism(prof, z0, z1, c, m, caps = true) {
    const n = prof.length;
    for (let i = 0; i < n; i++) {
      const a = prof[i], b = prof[(i + 1) % n];
      let nx = b[1] - a[1], ny = -(b[0] - a[0]);
      const l = hyp(nx, ny) || 1;
      nx /= l; ny /= l;
      const k = this.v(a[0], a[1], z0, nx, ny, 0, c, m);
      this.v(b[0], b[1], z0, nx, ny, 0, c, m);
      this.v(b[0], b[1], z1, nx, ny, 0, c, m);
      this.v(a[0], a[1], z1, nx, ny, 0, c, m);
      this.I.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    if (!caps) return;
    for (const [z, nz] of [[z1, 1], [z0, -1]]) {
      const base = this.n;
      for (const p of prof) this.v(p[0], p[1], z, 0, 0, nz, c, m);
      for (let i = 1; i < n - 1; i++) {
        if (nz > 0) this.I.push(base, base + i, base + i + 1);
        else this.I.push(base, base + i + 1, base + i);
      }
    }
  }

  tri(a, b, c) {
    const P = this.P, N = this.N;
    const e1x = P[b * 3] - P[a * 3], e1y = P[b * 3 + 1] - P[a * 3 + 1], e1z = P[b * 3 + 2] - P[a * 3 + 2];
    const e2x = P[c * 3] - P[a * 3], e2y = P[c * 3 + 1] - P[a * 3 + 1], e2z = P[c * 3 + 2] - P[a * 3 + 2];
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    if (nx * N[a * 3] + ny * N[a * 3 + 1] + nz * N[a * 3 + 2] >= 0) this.I.push(a, b, c);
    else this.I.push(a, c, b);
  }

  build() {
    const g = new THREE.BufferGeometry();
    const n = this.n;
    const N8 = new Int8Array(n * 3), C8 = new Uint8Array(n * 3), M8 = new Uint8Array(n * 3), S8 = new Uint8Array(n);
    const q = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let i = 0; i < n * 3; i++) {
      N8[i] = Math.max(-127, Math.min(127, Math.round(this.N[i] * 127)));
      C8[i] = q(this.C[i]);
    }
    for (let i = 0; i < n; i++) {
      M8[i * 3] = q(this.M[i * 3] / 2);
      M8[i * 3 + 1] = q(this.M[i * 3 + 1]);
      M8[i * 3 + 2] = q(this.M[i * 3 + 2]);
      S8[i] = q(this.S[i]);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N8, 3, true));
    g.setAttribute('aCol', new THREE.BufferAttribute(C8, 3, true));
    g.setAttribute('aMat', new THREE.BufferAttribute(M8, 3, true));
    g.setAttribute('aSun', new THREE.BufferAttribute(S8, 1, true));
    g.setAttribute('aBase', new THREE.Float32BufferAttribute(this.B, 1));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1));
    g.computeBoundingSphere();
    return g;
  }
}

class CableGeo {
  constructor() {
    this.P = [];
    this.D = [];
    this.F = [];
    this.I = [];
    this.n = 0;
  }

  add(pts, radius, minA, cls = 0) {
    const m = pts.length;
    if (m < 2) return;
    for (let i = 0; i < m; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(m - 1, i + 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const l = hyp(dx, dy, dz) || 1;
      dx /= l; dy /= l; dz /= l;
      const p = pts[i];
      for (const s of [-1, 1]) {
        this.P.push(p[0], p[1], p[2]);
        this.D.push(dx, dy, dz);
        this.F.push((s > 0 ? 1 : 0) + 2 * cls, radius, minA);
      }
      if (i < m - 1) {
        const k = this.n + i * 2;
        this.I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    this.n += m * 2;
  }

  build() {
    const g = new THREE.BufferGeometry();
    const n = this.n;
    const D8 = new Int8Array(n * 3), F8 = new Uint8Array(n * 3);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) D8[i * 3 + k] = Math.max(-127, Math.min(127, Math.round(this.D[i * 3 + k] * 127)));
      F8[i * 3] = this.F[i * 3];
      F8[i * 3 + 1] = Math.max(1, Math.min(255, Math.round(this.F[i * 3 + 1] * 2000)));
      F8[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(this.F[i * 3 + 2] * 255)));
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('aDir', new THREE.BufferAttribute(D8, 3, true));
    g.setAttribute('aInfo', new THREE.BufferAttribute(F8, 3, false));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1));
    g.computeBoundingSphere();
    return g;
  }
}

function profile(L, v, a) {
  const ta = v / a;
  if (L <= v * ta) {
    const vp = Math.sqrt(a * L);
    return { L, v: vp, a, ta: vp / a, T: 2 * vp / a, tri: true };
  }
  return { L, v, a, ta, T: L / v + ta, tri: false };
}

function motion(pr, t, out) {
  const { L, v, a, ta, T } = pr;
  if (t <= 0) { out.s = 0; out.v = 0; out.a = 0; return out; }
  if (t >= T) { out.s = L; out.v = 0; out.a = 0; return out; }
  if (t < ta) { out.s = 0.5 * a * t * t; out.v = a * t; out.a = a; return out; }
  if (t > T - ta) { const r = T - t; out.s = L - 0.5 * a * r * r; out.v = a * r; out.a = -a; return out; }
  out.s = 0.5 * a * ta * ta + v * (t - ta);
  out.v = v;
  out.a = 0;
  return out;
}

function segSeg(px, py, pz, qx, qy, qz, ax, ay, az, bx, by, bz, out) {
  const d1x = qx - px, d1y = qy - py, d1z = qz - pz;
  const d2x = bx - ax, d2y = by - ay, d2z = bz - az;
  const rx = px - ax, ry = py - ay, rz = pz - az;
  const A = d1x * d1x + d1y * d1y + d1z * d1z;
  const E = d2x * d2x + d2y * d2y + d2z * d2z;
  const F = d2x * rx + d2y * ry + d2z * rz;
  let s, t;
  if (A <= 1e-9 && E <= 1e-9) { s = 0; t = 0; }
  else if (A <= 1e-9) { s = 0; t = Math.min(1, Math.max(0, F / E)); }
  else {
    const C = d1x * rx + d1y * ry + d1z * rz;
    if (E <= 1e-9) { t = 0; s = Math.min(1, Math.max(0, -C / A)); }
    else {
      const B = d1x * d2x + d1y * d2y + d1z * d2z;
      const den = A * E - B * B;
      s = den > 1e-9 ? Math.min(1, Math.max(0, (B * F - C * E) / den)) : 0;
      t = (B * s + F) / E;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -C / A)); }
      else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (B - C) / A)); }
    }
  }
  const cx = px + d1x * s, cy = py + d1y * s, cz = pz + d1z * s;
  const kx = ax + d2x * t, ky = ay + d2y * t, kz = az + d2z * t;
  out.s = s;
  out.t = t;
  out.d = hyp(cx - kx, cy - ky, cz - kz);
  out.kx = kx; out.ky = ky; out.kz = kz;
  return out;
}

export function createInfra(scene, terrain, env, opts = {}) {
  const group = new THREE.Group();
  group.name = 'infra';
  scene.add(group);
  let quality = Math.max(0, Math.min(2, opts.quality == null ? 1 : opts.quality | 0));
  let tier = TIERS[quality];
  let disposed = false;
  let loaded = false;
  let data = null;

  let su = null;
  try { su = typeof ensureSeasonUniforms === 'function' ? ensureSeasonUniforms(env) : env.season; } catch (_) { su = env.season; }
  su = su || {};
  const season = {};
  for (const [g, [k, d]] of Object.entries(SEASON_KEYS)) season[g] = su[k] && 'value' in su[k] ? su[k] : { value: d };
  season.infWeights = su.weights && su.weights.value ? su.weights : { value: new THREE.Vector4(1, 0, 0, 0) };
  const lightGLSL = typeof terrain.lightingGLSL === 'string' && typeof terrain.shadeUniforms === 'function' ? terrain.lightingGLSL : FALLBACK_LIGHT;
  let shadeU;
  if (lightGLSL !== FALLBACK_LIGHT) shadeU = terrain.shadeUniforms();
  else {
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white.needsUpdate = true;
    shadeU = {
      shadeMap: { value: white }, worldOrigin: { value: new THREE.Vector2(-HALF, -HALF) }, worldSize: { value: HALF * 2 },
      skyAmbient: env.skyAmbient || { value: new THREE.Color(0.6, 0.65, 0.74) }, groundBounce: env.groundBounce || { value: new THREE.Color(0.3, 0.28, 0.22) },
      sunDir: env.sunDir, sunColor: env.sunColor, fogColor: env.fogColor, fogDensity: env.fogDensity, fogHeight: env.fogHeight
    };
  }
  const U = Object.assign({}, shadeU, season, {
    uPx: { value: 0.0013 },
    uFade: { value: new THREE.Vector4(tier.road, tier.path, tier.rail, 0) }
  });
  const head = lightGLSL + SEASON_DECL + NOISE_GLSL;
  const ribbonMat = new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, { uBias: { value: new THREE.Vector2(0.01, 0.00025) } }),
    vertexShader: RIBBON_VS, fragmentShader: head + RIBBON_FS, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8
  });
  const railMat = new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, { uBias: { value: new THREE.Vector2(0.12, 0.0018) } }),
    vertexShader: RIBBON_VS, fragmentShader: head + RIBBON_FS, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8
  });
  const solidMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: SOLID_VS, fragmentShader: head + SOLID_FS });
  const cableMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: CABLE_VS, fragmentShader: head + CABLE_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });

  const buckets = new Map();
  const bucketList = [];
  function bucket(cls, x, z) {
    const size = BUCKET[cls] || 2000;
    const bx = Math.floor((x + HALF) / size), bz = Math.floor((z + HALF) / size);
    const key = cls + ':' + bx + ':' + bz;
    let b = buckets.get(key);
    if (!b) {
      const kind = cls === 'wire' || cls === 'rope' ? 'cable' : cls === 'rail' ? 'ribbon' : 'solid';
      b = { cls, kind, key, x0: -HALF + bx * size, z0: -HALF + bz * size, size, geo: kind === 'cable' ? new CableGeo() : kind === 'ribbon' ? new RibbonGeo() : new Geo(), mesh: null, yLo: Infinity, yHi: -Infinity };
      buckets.set(key, b);
    }
    return b;
  }
  function touch(b, y) {
    if (y < b.yLo) b.yLo = y;
    if (y > b.yHi) b.yHi = y;
  }

  const colliders = [];
  const colNames = [];
  function addCollider(ax, ay, az, bx, by, bz, r0, r1, kind, name) {
    let ni = colNames.indexOf(name);
    if (ni < 0) { ni = colNames.length; colNames.push(name); }
    colliders.push(ax, ay, az, bx, by, bz, r0, r1, kind, ni);
  }
  const KINDS = ['cable', 'tower', 'pylon', 'mast', 'wire', 'cabin', 'train', 'chair', 'bridge'];
  const PAD = 0.1;
  function addChain(pts, r, kind, name) {
    for (let i = 0; i < pts.length - 1; i++) addCollider(pts[i][0], pts[i][1], pts[i][2], pts[i + 1][0], pts[i + 1][1], pts[i + 1][2], r, r, kind, name);
  }
  let grid = null;

  function sunAt(x, y, z) {
    const s = env.sunDir.value;
    let vis = 1;
    const g = terrain.heightCoarse ? terrain.heightCoarse(x, z) : y - 100;
    for (let i = 1; i <= 36; i++) {
      const t = 6 + i * i * 5;
      const px = x + s.x * t, py = y + s.y * t, pz = z + s.z * t;
      if (!terrain.contains(px, pz)) break;
      const h = terrain.heightCoarse(px, pz);
      const k = 3 + t * 0.025;
      vis = Math.min(vis, Math.max(0, Math.min(1, (py - h + k) / (2 * k))));
      if (vis <= 0) break;
    }
    const agl = y - g;
    if (agl < 25 && terrain.sunVisibility) {
      const sv = terrain.sunVisibility(x, z);
      const w = Math.max(0, Math.min(1, (25 - agl) / 20));
      vis = vis * (1 - w) + Math.min(vis, sv) * w;
    }
    return vis;
  }

  function heightAt(x, z) {
    return terrain.getHeight(x, z);
  }

  function specialAt(x, z) {
    if (terrain.patchCount && terrain.patches) {
      for (const p of terrain.patches) if (p.active && p.mesh && x >= p.x0 && z >= p.z0 && x <= p.x0 + p.size && z <= p.z0 + p.size) return true;
    }
    if (terrain.blockCount && terrain.blockAt) {
      const b = terrain.blockAt(x, z);
      if (b && b.shown && b.hts) return true;
    }
    return false;
  }

  function lodHeight(ch, x, z, n) {
    const sp = ch.size / n;
    let fx = (x - ch.x0) / sp, fz = (z - ch.z0) / sp;
    fx = Math.min(Math.max(fx, 0), n - 1e-4);
    fz = Math.min(Math.max(fz, 0), n - 1e-4);
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fx - i, v = fz - j;
    let a, b, c, d;
    if (ch.fine && n >= 64) {
      const f = ch.fine, stride = 256 / n;
      const r0 = j * stride * 257, r1 = (j + 1) * stride * 257, c0 = i * stride, c1 = (i + 1) * stride;
      a = f[r0 + c0]; b = f[r0 + c1]; c = f[r1 + c0]; d = f[r1 + c1];
    } else {
      const x0 = ch.x0 + i * sp, z0 = ch.z0 + j * sp;
      a = terrain.heightCoarse(x0, z0); b = terrain.heightCoarse(x0 + sp, z0); c = terrain.heightCoarse(x0, z0 + sp); d = terrain.heightCoarse(x0 + sp, z0 + sp);
    }
    if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  class RibbonGeo {
    constructor() {
      this.P = [];
      this.N = [];
      this.UV = [];
      this.F = [];
      this.I = [];
      this.n = 0;
    }

    strip(rows, cols, info) {
      const nr = rows.length;
      const nc = cols.length;
      const base = this.n;
      for (let r = 0; r < nr; r++) {
        const R = rows[r];
        for (let c = 0; c < nc; c++) {
          const u = cols[c];
          this.P.push(R.x + R.rx * u * R.w, R.y + (R.dy ? R.dy[c] : 0), R.z + R.rz * u * R.w);
          this.N.push(R.nx, R.ny, R.nz);
          this.UV.push(u, R.v);
          this.F.push(info[0], info[1], info[2], info[3]);
        }
      }
      for (let r = 0; r < nr - 1; r++) {
        for (let c = 0; c < nc - 1; c++) {
          const a = base + r * nc + c, b = a + 1, d = a + nc, e = d + 1;
          this.I.push(a, b, d, b, e, d);
        }
      }
      this.n += nr * nc;
    }

    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(packNormals(this.N), 3, true));
      g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.UV, 2));
      g.setAttribute('aInfo', new THREE.BufferAttribute(packInfo(this.F), 4, false));
      g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1));
      g.computeBoundingSphere();
      return g;
    }
  }

  const lines = [];
  const lifts = [];
  const trains = [];
  const cabinSlots = [];
  const carSlots = [];
  let cabinMesh = null, carriageMesh = null, carMesh = null, chairMesh = null;
  let chairCap = 0;

  function frameOf(S) {
    const a = S[0], b = S[S.length - 1];
    let fx = b.x - a.x, fz = b.z - a.z;
    const l = hyp(fx, fz) || 1;
    fx /= l; fz /= l;
    return { fx, fz, rx: -fz, rz: fx };
  }

  function lineSampler(S, sag) {
    const H = [0];
    for (let i = 1; i < S.length; i++) H.push(H[i - 1] + hyp(S[i].x - S[i - 1].x, S[i].z - S[i - 1].z));
    const L = H[H.length - 1];
    const at = (h, out) => {
      h = Math.min(Math.max(h, 0), L);
      let k = 0;
      while (k < S.length - 2 && H[k + 1] < h) k++;
      const span = Math.max(H[k + 1] - H[k], 1e-3);
      const t = (h - H[k]) / span;
      const A = S[k], B = S[k + 1];
      const f = sag * span;
      out.x = A.x + (B.x - A.x) * t;
      out.z = A.z + (B.z - A.z) * t;
      out.y = A.top + (B.top - A.top) * t - 4 * f * t * (1 - t);
      out.slope = ((B.top - A.top) - 4 * f * (1 - 2 * t)) / span;
      out.k = k;
      return out;
    };
    return { H, L, at };
  }

  function ropePoints(smp, off, dy, step, minSeg = 6) {
    const pts = [];
    const { H, L } = smp;
    const tmp = {};
    const fr = smp.frame;
    for (let k = 0; k < H.length - 1; k++) {
      const span = H[k + 1] - H[k];
      const m = Math.max(minSeg, Math.ceil(span / step));
      for (let i = k === 0 ? 0 : 1; i <= m; i++) {
        smp.at(H[k] + span * i / m, tmp);
        pts.push([tmp.x + fr.rx * off, tmp.y + dy, tmp.z + fr.rz * off]);
      }
    }
    return pts;
  }

  function latticeTower(g, x, z, yb, yt, fr, gauge, bs, ts, color) {
    const h = yt - yb;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const at = (k, s, y) => [x + fr.rx * corners[k][0] * s + fr.fx * corners[k][1] * s, y, z + fr.rz * corners[k][0] * s + fr.fz * corners[k][1] * s];
    const up = [fr.fx, 0, fr.fz];
    const legW = Math.max(0.12, Math.min(0.3, h * 0.006));
    for (let k = 0; k < 4; k++) {
      const a = at(k, bs, yb - 1), b = at(k, ts, yt);
      g.beam(a[0], a[1], a[2], b[0], b[1], b[2], legW, legW, up, color, M_PAINT);
    }
    const nl = Math.max(3, Math.round(h / 4.2));
    const lvl = [];
    for (let i = 0; i <= nl; i++) {
      const t = i / nl;
      lvl.push({ y: yb + h * t, s: bs + (ts - bs) * t });
    }
    const bw = legW * 0.45;
    for (let i = 0; i <= nl; i++) {
      for (let k = 0; k < 4; k++) {
        const a = at(k, lvl[i].s, lvl[i].y), b = at((k + 1) % 4, lvl[i].s, lvl[i].y);
        g.beam(a[0], a[1], a[2], b[0], b[1], b[2], bw, bw, [0, 1, 0], color, M_PAINT);
      }
    }
    for (let i = 0; i < nl; i++) {
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        const flip = (i + k) % 2 === 0;
        const a = at(flip ? k : k2, lvl[i].s, lvl[i].y), b = at(flip ? k2 : k, lvl[i + 1].s, lvl[i + 1].y);
        g.beam(a[0], a[1], a[2], b[0], b[1], b[2], bw * 0.8, bw * 0.8, [0, 1, 0], color, M_PAINT);
      }
    }
    for (let k = 0; k < 4; k++) {
      const a = at(k, bs + 0.4, yb - 1.5);
      g.abox(a[0], yb - 0.6, a[2], 0.9, 1.0, 0.9, COL.concreteDark, M_MATTE);
    }
  }

  function buildTram(cw) {
    const S = cw.supports;
    const fr = frameOf(S);
    const smp = lineSampler(S, cw.sag);
    smp.frame = fr;
    const g2 = cw.gauge / 2;
    const ropeB = bucket('rope', (S[0].x + S[S.length - 1].x) / 2, (S[0].z + S[S.length - 1].z) / 2);
    for (const side of [-1, 1]) {
      for (const o of [-0.34, 0.34]) {
        const pts = ropePoints(smp, side * g2 + o, 0, 18);
        ropeB.geo.add(pts, 0.03, 0.32);
        for (const p of pts) touch(ropeB, p[1]);
        addChain(ropePoints(smp, side * g2 + o, 0, 12), 0.03 + PAD, 0, cw.name);
      }
      const haul = ropePoints(smp, side * g2, -0.75, 22);
      ropeB.geo.add(haul, 0.022, 0.16);
      addChain(ropePoints(smp, side * g2, -0.75, 12), 0.022 + PAD, 0, cw.name);
    }
    for (let k = 0; k < S.length; k++) {
      const s = S[k];
      if (s.role !== 'tower') continue;
      const b = bucket('big', s.x, s.z);
      const h = s.top - s.ground;
      const bs = Math.max(2.0, h * 0.085);
      const ts = 1.0;
      const g = b.geo;
      const sTop = sunAt(s.x, s.top, s.z), sBase = sunAt(s.x, s.ground + 2, s.z);
      g.sun = (y) => sBase + (sTop - sBase) * Math.max(0, Math.min(1, (y - s.ground) / Math.max(h, 1)));
      g.base = s.ground;
      latticeTower(g, s.x, s.z, s.ground, s.top - 1.4, fr, cw.gauge, bs, ts, COL.steel);
      const hy = s.top - 1.0;
      const ex = g2 + 1.6;
      g.beam(s.x - fr.rx * ex, hy, s.z - fr.rz * ex, s.x + fr.rx * ex, hy, s.z + fr.rz * ex, 0.35, 0.55, [0, 1, 0], COL.steel, M_PAINT);
      for (const side of [-1, 1]) {
        const cx = s.x + fr.rx * side * g2, cz = s.z + fr.rz * side * g2;
        g.box(cx, s.top - 0.35, cz, [fr.rx * 0.55, 0, fr.rz * 0.55], [0, 0.25, 0], [fr.fx * 2.4, 0, fr.fz * 2.4], COL.steelDark, M_METAL);
        g.box(cx, s.top - 0.75, cz, [fr.rx * 0.2, 0, fr.rz * 0.2], [0, 0.4, 0], [fr.fx * 0.5, 0, fr.fz * 0.5], COL.steelDark, M_METAL);
      }
      g.sun = 1;
      touch(b, s.ground - 2);
      touch(b, s.top + 1);
      addCollider(s.x, s.ground, s.z, s.x, s.top - 1.4, s.z, bs * 1.25, ts * 1.4, 1, cw.name + ' tower');
      addCollider(s.x - fr.rx * ex, hy, s.z - fr.rz * ex, s.x + fr.rx * ex, hy, s.z + fr.rz * ex, 0.7, 0.7, 1, cw.name + ' tower');
    }
    const liv = LIVERY[cw.cabin] || LIVERY.schilthorn;
    const scale = cw.cabin === 'small' ? 0.55 : cw.cabin === 'grutschalp' ? 1.08 : 1;
    const line = { cw, S, smp, fr, g2, liv, scale, cabins: [], phase: hash1(cw.id.charCodeAt(0) * 7 + cw.id.charCodeAt(1)) };
    const h0 = 7, h1 = smp.L - 7;
    line.h0 = h0;
    line.run = profile(Math.max(1, h1 - h0), cw.speed, 0.55);
    line.dwell = 38;
    line.cycle = 2 * (line.run.T + line.dwell);
    for (const side of [1, -1]) {
      const slot = { line, side, pos: new THREE.Vector3(), swing: 0, swingV: 0, sun: 1, sunT: 0, h: 0, v: 0, acc: 0, slope: 0, idx: cabinSlots.length, kx: [0, 0, 0], ky: [0, 0, 0], kz: [0, 0, 0], half: [1.7 * scale, 1.4 * scale, 3.5 * scale], ctr: new THREE.Vector3() };
      line.cabins.push(slot);
      cabinSlots.push(slot);
    }
    lines.push(line);
  }

  function polePole(g, x, z, yb, yt, fr, gauge, r) {
    g.tube(x, yb - 0.5, z, x, yt - 0.5, z, r * 1.15, r, 8, COL.steel, M_PAINT);
    const ex = gauge / 2 + 0.5;
    g.beam(x - fr.rx * ex, yt - 0.35, z - fr.rz * ex, x + fr.rx * ex, yt - 0.35, z + fr.rz * ex, 0.14, 0.2, [0, 1, 0], COL.steel, M_PAINT);
    for (const side of [-1, 1]) {
      const cx = x + fr.rx * side * gauge / 2, cz = z + fr.rz * side * gauge / 2;
      g.box(cx, yt - 0.05, cz, [fr.rx * 0.12, 0, fr.rz * 0.12], [0, 0.16, 0], [fr.fx * 1.1, 0, fr.fz * 1.1], COL.steelDark, M_METAL);
    }
    g.abox(x, yb - 0.2, z, r * 3, 0.35, r * 3, COL.concrete, M_MATTE);
  }

  function buildLift(cw) {
    const S = cw.supports;
    const fr = frameOf(S);
    const smp = lineSampler(S, cw.kind === 'material' ? 0.03 : 0.012);
    smp.frame = fr;
    const g2 = cw.gauge / 2;
    const ropeB = bucket(cw.kind === 'material' ? 'wire' : 'rope', (S[0].x + S[S.length - 1].x) / 2, (S[0].z + S[S.length - 1].z) / 2);
    const sides = cw.kind === 'material' ? [0] : [-1, 1];
    for (const side of sides) {
      const pts = ropePoints(smp, side * g2, 0, 24, 2);
      ropeB.geo.add(pts, cw.kind === 'material' ? 0.012 : 0.022, cw.kind === 'material' ? 0.08 : 0.14);
      for (const p of pts) touch(ropeB, p[1]);
      addChain(ropePoints(smp, side * g2, 0, 12), (cw.kind === 'material' ? 0.012 : 0.022) + PAD, cw.kind === 'material' ? 4 : 0, cw.name);
    }
    for (let k = 0; k < S.length; k++) {
      const s = S[k];
      if (s.role === 'front') continue;
      const b = bucket('big', s.x, s.z);
      const g = b.geo;
      g.sun = sunAt(s.x, s.ground + 3, s.z);
      g.base = s.ground;
      if (s.role === 'tower') {
        polePole(g, s.x, s.z, s.ground, s.top, fr, cw.kind === 'material' ? 1.2 : cw.gauge, cw.kind === 'material' ? 0.16 : 0.3);
        addCollider(s.x, s.ground, s.z, s.x, s.top, s.z, 0.45, 0.4, 1, cw.name + ' tower');
      } else if (cw.kind !== 'material') {
        const y = s.ground;
        const hh = Math.max(2.5, Math.min(5, s.top - y));
        g.box(s.x, y + hh * 0.5, s.z, [fr.rx * (g2 + 1.4), 0, fr.rz * (g2 + 1.4)], [0, hh * 0.5, 0], [fr.fx * 3.2, 0, fr.fz * 3.2], COL.concreteDark, M_MATTE);
        g.box(s.x, y + hh + 0.4, s.z, [fr.rx * (g2 + 1.8), 0, fr.rz * (g2 + 1.8)], [0, 0.4, 0], [fr.fx * 3.6, 0, fr.fz * 3.6], COL.steel, M_PAINT);
        addCollider(s.x, y, s.z, s.x, y + hh, s.z, g2 + 2, g2 + 2, 1, cw.name + ' station');
      }
      g.sun = 1;
      touch(b, s.ground - 1);
      touch(b, s.top + 1);
    }
    if (cw.kind === 'chair') {
      const lift = { cw, smp, fr, g2, L: smp.L, spacing: 13.5, speed: cw.speed, offset: hash1(lifts.length * 3.7) * 100, cx: (S[0].x + S[S.length - 1].x) / 2, cz: (S[0].z + S[S.length - 1].z) / 2, r: smp.L / 2 + 50, active: false };
      lift.count = Math.floor((2 * lift.L) / lift.spacing);
      lifts.push(lift);
    }
  }

  function buildCableways() {
    for (const cw of data.cableways) {
      if (cw.kind === 'tram') buildTram(cw);
      else if (cw.kind === 'chair' || cw.kind === 'drag' || cw.kind === 'material') buildLift(cw);
    }
  }

  function routeOf(r) {
    const n = r.p.length / 3;
    const P = new Float32Array(r.p);
    const S = new Float32Array(n);
    for (let i = 1; i < n; i++) S[i] = S[i - 1] + hyp(P[i * 3] - P[i * 3 - 3], P[i * 3 + 2] - P[i * 3 - 1]);
    const F = new Uint8Array(r.f);
    return { r, n, P, S, F, L: S[n - 1] };
  }

  function routeAt(R, s, out) {
    s = Math.min(Math.max(s, 0), R.L);
    let lo = 0, hi = R.n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (R.S[m] <= s) lo = m; else hi = m;
    }
    const span = Math.max(R.S[hi] - R.S[lo], 1e-4);
    const t = (s - R.S[lo]) / span;
    const P = R.P;
    out.x = P[lo * 3] + (P[hi * 3] - P[lo * 3]) * t;
    out.y = P[lo * 3 + 1] + (P[hi * 3 + 1] - P[lo * 3 + 1]) * t;
    out.z = P[lo * 3 + 2] + (P[hi * 3 + 2] - P[lo * 3 + 2]) * t;
    let dx = P[hi * 3] - P[lo * 3], dz = P[hi * 3 + 2] - P[lo * 3 + 2];
    const l = hyp(dx, dz) || 1;
    out.dx = dx / l;
    out.dz = dz / l;
    out.f = R.F[lo];
    return out;
  }

  function buildTimetable(R) {
    const stops = R.r.stopS;
    const legs = [];
    const dwellMid = 32, dwellEnd = 80;
    let t = 0;
    for (let i = 0; i < stops.length - 1; i++) {
      const pr = profile(Math.max(1, stops[i + 1] - stops[i]), R.r.speed, 0.45);
      legs.push({ t0: t, s0: stops[i], dir: 1, pr });
      t += pr.T + (i === stops.length - 2 ? dwellEnd : dwellMid);
    }
    for (let i = stops.length - 1; i > 0; i--) {
      const pr = profile(Math.max(1, stops[i] - stops[i - 1]), R.r.speed, 0.45);
      legs.push({ t0: t, s0: stops[i], dir: -1, pr });
      t += pr.T + (i === 1 ? dwellEnd : dwellMid);
    }
    return { legs, cycle: t };
  }

  const mo = { s: 0, v: 0, a: 0 };
  function trainState(tr, T, out) {
    const tt = tr.tt;
    if (closedNow(tr.r.id)) { out.s = tr.r.stopS[0] + tr.cons.len * tr.cons.cars + 2; out.dir = 1; out.v = 0; return out; }
    let t = (T + tr.offset) % tt.cycle;
    if (t < 0) t += tt.cycle;
    let leg = tt.legs[0];
    for (const l of tt.legs) if (l.t0 <= t) leg = l;
    motion(leg.pr, t - leg.t0, mo);
    out.s = leg.s0 + leg.dir * mo.s;
    out.dir = leg.dir;
    out.v = mo.v;
    return out;
  }

  function railRows(pts, flags, hw, dyFn) {
    const rows = [];
    const n = pts.length / 3;
    let v = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let dx = pts[b * 3] - pts[a * 3], dz = pts[b * 3 + 2] - pts[a * 3 + 2];
      const l = hyp(dx, dz) || 1;
      dx /= l; dz /= l;
      if (i > 0) v += hyp(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 2] - pts[i * 3 - 1]);
      rows.push({ x: pts[i * 3], y: pts[i * 3 + 1], z: pts[i * 3 + 2], rx: -dz, rz: dx, fx: dx, fz: dz, w: hw, v, nx: 0, ny: 1, nz: 0, dy: dyFn });
    }
    return rows;
  }

  function densify3(src, step) {
    const out = [src[0], src[1], src[2]];
    const n = src.length / 3;
    for (let i = 1; i < n; i++) {
      const ax = src[i * 3 - 3], ay = src[i * 3 - 2], az = src[i * 3 - 1];
      const bx = src[i * 3], by = src[i * 3 + 1], bz = src[i * 3 + 2];
      const m = Math.max(1, Math.ceil(hyp(bx - ax, bz - az) / step));
      for (let k = 1; k <= m; k++) {
        const t = k / m;
        out.push(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t);
      }
    }
    return out;
  }

  function buildRails() {
    for (const t of data.tracks) {
      const P = densify3(t.p, 3);
      const n = P.length / 3;
      if (n < 2) continue;
      const mid = Math.floor(n / 2);
      const isDouble = !!t.double;
      const gauge = t.rack ? (P[mid * 3] < 5080 ? 0.8 : 1.0) : 1.0;
      const hw = isDouble ? 3.4 : 1.55;
      const lift = t.bridge ? 0.06 : 0.1;
      const dy = isDouble ? [lift - 0.25, lift, lift, lift - 0.25] : [lift - 0.22, lift, lift - 0.22];
      const cols = isDouble ? [-1, -0.45, 0.45, 1] : [-1, 0, 1];
      const chunkLen = 120;
      for (let s0 = 0; s0 < n - 1; s0 += chunkLen) {
        const s1 = Math.min(n - 1, s0 + chunkLen);
        const sub = P.slice(s0 * 3, (s1 + 1) * 3);
        const rows = railRows(sub, null, hw, dy).filter((_, i, a) => i % 2 === 0 || i === a.length - 1);
        const cx = sub[Math.floor(sub.length / 6) * 3], cz = sub[Math.floor(sub.length / 6) * 3 + 2];
        const b = bucket('rail', cx, cz);
        b.geo.strip(rows, cols, [t.rack ? 7 : 6, hw, gauge, isDouble ? 1 : 0]);
        for (const r of rows) touch(b, r.y);
        const rb = bucket('small', cx, cz);
        const g = rb.geo;
        g.base = sub[1];
        g.sun = terrain.sunVisibility ? terrain.sunVisibility(cx, cz) : 1;
        const centres = isDouble ? [-1.85, 1.85] : [0];
        const rows6 = rows;
        for (const c0 of centres) {
          for (const sgn of [-1, 1]) {
            const off = c0 + sgn * gauge / 2;
            railStrip(g, rows6, off, lift + 0.02, lift + 0.17);
          }
          if (t.rack) railStrip(g, rows6, c0, lift + 0.02, lift + 0.12, 0.05);
        }
        g.sun = 1;
        for (const r of rows) touch(rb, r.y);
      }
      if (t.bridge) buildRailBridge(P);
      if (t.gallery) buildGallery(densify3(t.p, 6));
      if (!t.funi) buildCatenary(P, isDouble);
    }
  }

  function railStrip(g, rows, off, y0, y1, hwTop = 0.036, sides = false) {
    const base = g.n;
    const m = rows.length;
    const k = 0.7071;
    for (let i = 0; i < m; i++) {
      const r = rows[i];
      const x = r.x + r.rx * off, z = r.z + r.rz * off;
      g.v(x - r.rx * hwTop, r.y + y1, z - r.rz * hwTop, -r.rx * k, k, -r.rz * k, COL.railTop, M_METAL);
      g.v(x + r.rx * hwTop, r.y + y1, z + r.rz * hwTop, r.rx * k, k, r.rz * k, COL.railTop, M_METAL);
      g.v(x - r.rx * hwTop, r.y + y0, z - r.rz * hwTop, -r.rx, 0, -r.rz, COL.rail, M_PAINT);
      g.v(x + r.rx * hwTop, r.y + y0, z + r.rz * hwTop, r.rx, 0, r.rz, COL.rail, M_PAINT);
    }
    for (let i = 0; i < m - 1; i++) {
      const a = base + i * 4, b = a + 4;
      g.tri(a, b, a + 1); g.tri(a + 1, b, b + 1);
      if (sides) {
        g.tri(a + 2, b + 2, a); g.tri(a, b + 2, b);
        g.tri(a + 1, b + 1, a + 3); g.tri(a + 3, b + 1, b + 3);
      }
    }
  }

  function buildRailBridge(P) {
    const n = P.length / 3;
    for (let i = 0; i < n - 1; i++) {
      const ax = P[i * 3], ay = P[i * 3 + 1], az = P[i * 3 + 2];
      const bx = P[i * 3 + 3], by = P[i * 3 + 4], bz = P[i * 3 + 5];
      const b = bucket('big', ax, az);
      const g = b.geo;
      g.sun = 1;
      g.base = heightAt(ax, az);
      g.beam(ax, ay - 0.45, az, bx, by - 0.45, bz, 2.2, 0.45, [0, 1, 0], COL.concrete, M_MATTE);
      let dx = bx - ax, dz = bz - az;
      const l = hyp(dx, dz) || 1;
      const rx = -dz / l, rz = dx / l;
      for (const s of [-1, 1]) g.beam(ax + rx * s * 2.1, ay + 0.55, az + rz * s * 2.1, bx + rx * s * 2.1, by + 0.55, bz + rz * s * 2.1, 0.04, 0.04, [0, 1, 0], COL.steel, M_PAINT);
      if (i % 5 === 2) {
        const gy = heightAt(ax, az);
        if (ay - gy > 3) {
          g.abox(ax, (ay - 0.9 + gy - 1) / 2, az, 1.2, (ay - 0.9 - gy + 1) / 2, 1.2, COL.concrete, M_MATTE);
          addCollider(ax, gy, az, ax, ay - 0.9, az, 1.5, 1.5, 8, 'rail bridge');
        }
      }
      touch(b, ay - 1);
      touch(b, heightAt(ax, az) - 1);
    }
  }

  function buildGallery(P) {
    const n = P.length / 3;
    for (let i = 0; i < n - 1; i++) {
      const ax = P[i * 3], ay = P[i * 3 + 1], az = P[i * 3 + 2];
      const bx = P[i * 3 + 3], by = P[i * 3 + 4], bz = P[i * 3 + 5];
      let dx = bx - ax, dz = bz - az;
      const l = hyp(dx, dz) || 1;
      const rx = -dz / l, rz = dx / l;
      const hl = heightAt(ax - rx * 7, az - rz * 7), hr = heightAt(ax + rx * 7, az + rz * 7);
      const upS = hr > hl ? 1 : -1;
      const b = bucket('big', ax, az);
      const g = b.geo;
      g.sun = terrain.sunVisibility ? terrain.sunVisibility(ax, az) : 1;
      g.base = ay;
      g.beam(ax, ay + 6.3, az, bx, by + 6.3, bz, 3.8, 0.35, [0, 1, 0], COL.concrete, M_MATTE);
      g.beam(ax + rx * upS * 3.3, ay + 3.0, az + rz * upS * 3.3, bx + rx * upS * 3.3, by + 3.0, bz + rz * upS * 3.3, 0.35, 3.2, [0, 1, 0], COL.concreteDark, M_MATTE);
      const cx = ax - rx * upS * 3.3, cz = az - rz * upS * 3.3;
      g.abox(cx, ay + 3.0, cz, 0.3, 3.1, 0.3, COL.concrete, M_MATTE, { py: true, ny: true });
      g.sun = 1;
      touch(b, ay - 1);
      touch(b, ay + 7);
      addCollider(ax, ay + 3, az, bx, by + 3, bz, 3.8, 3.8, 8, 'avalanche gallery');
    }
  }

  let perronBoxes = null;
  function underRoof(x, z) {
    if (!perronBoxes) {
      perronBoxes = [];
      for (const pr of data.perrons) {
        const r = pr.ring;
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); }
        perronBoxes.push([x0 - 9, x1 + 9, z0 - 9, z1 + 9]);
      }
    }
    for (const b of perronBoxes) if (x > b[0] && x < b[1] && z > b[2] && z < b[3]) return true;
    return false;
  }

  function buildCatenary(P, isDouble) {
    const n = P.length / 3;
    let acc = 0;
    let last = null;
    const wires = [];
    const spacing = 42;
    const sideSign = isDouble ? 0 : 1;
    for (let i = 0; i < n; i++) {
      if (i > 0) acc += hyp(P[i * 3] - P[i * 3 - 3], P[i * 3 + 2] - P[i * 3 - 1]);
      if (i !== 0 && i !== n - 1 && acc < spacing) continue;
      acc = 0;
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let dx = P[b * 3] - P[a * 3], dz = P[b * 3 + 2] - P[a * 3 + 2];
      const l = hyp(dx, dz) || 1;
      dx /= l; dz /= l;
      const rx = -dz, rz = dx;
      const mo = isDouble ? 0 : 2.6 * sideSign;
      const mx = x + rx * mo, mz = z + rz * mo;
      if (underRoof(x, z)) { last = null; continue; }
      const bk = bucket('small', mx, mz);
      const g = bk.geo;
      g.sun = terrain.sunVisibility ? terrain.sunVisibility(mx, mz) : 1;
      g.base = y;
      if (isDouble) {
        for (const s of [-1, 1]) {
          const px = x + rx * s * 4.6, pz = z + rz * s * 4.6;
          g.box(px, y + 3.6, pz, [rx * 0.12, 0, rz * 0.12], [0, 3.8, 0], [dx * 0.16, 0, dz * 0.16], COL.steel, M_PAINT);
          addCollider(px, y, pz, px, y + 7.4, pz, 0.3, 0.3, 3, 'catenary mast');
        }
        g.beam(x - rx * 4.6, y + 7.0, z - rz * 4.6, x + rx * 4.6, y + 7.0, z + rz * 4.6, 0.1, 0.18, [0, 1, 0], COL.steel, M_PAINT);
      } else {
        g.box(mx, y + 3.5, mz, [rx * 0.12, 0, rz * 0.12], [0, 3.7, 0], [dx * 0.17, 0, dz * 0.17], COL.steel, M_PAINT);
        g.beam(mx, y + 6.2, mz, x - rx * 0.2, y + 6.0, z - rz * 0.2, 0.04, 0.04, [0, 1, 0], COL.steelDark, M_METAL);
        g.beam(mx, y + 5.2, mz, x - rx * 0.2, y + 5.45, z - rz * 0.2, 0.035, 0.035, [0, 1, 0], COL.steelDark, M_METAL);
        addCollider(mx, y, mz, mx, y + 7.2, mz, 0.3, 0.3, 3, 'catenary mast');
      }
      g.sun = 1;
      touch(bk, y - 0.5);
      touch(bk, y + 7.5);
      const cur = isDouble ? [[x - rx * 1.85, y + 5.6, z - rz * 1.85], [x + rx * 1.85, y + 5.6, z + rz * 1.85]] : [[x, y + 5.6, z]];
      if (last) {
        for (let w = 0; w < cur.length; w++) {
          const A = last[w], B = cur[w];
          wires.push([A, B]);
        }
      }
      last = cur;
    }
    for (const [A, B] of wires) {
      const wb = bucket('wire', (A[0] + B[0]) / 2, (A[2] + B[2]) / 2);
      const contact = [A, B];
      const mess = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        mess.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t + 1.1 - 4 * 0.35 * t * (1 - t), A[2] + (B[2] - A[2]) * t]);
      }
      wb.geo.add(contact, 0.007, 0.05);
      wb.geo.add(mess, 0.007, 0.05);
      touch(wb, A[1]);
      touch(wb, A[1] + 1.2);
      addChain(contact, 0.007 + PAD, 4, 'catenary wire');
      addChain([mess[0], mess[3], mess[6]], 0.007 + PAD, 4, 'catenary wire');
    }
  }

  function buildPerrons() {
    for (const pr of data.perrons) {
      const ring = pr.ring;
      const m = ring.length / 2;
      if (m < 3) continue;
      const pts2 = [];
      let gMax = -Infinity, gMin = Infinity, cx = 0, cz = 0;
      for (let i = 0; i < m; i++) {
        const x = ring[i * 2], z = ring[i * 2 + 1];
        if (i === m - 1 && hyp(x - ring[0], z - ring[1]) < 0.05) break;
        pts2.push(new THREE.Vector2(x, z));
        const h = heightAt(x, z);
        gMax = Math.max(gMax, h);
        gMin = Math.min(gMin, h);
        cx += x / m;
        cz += z / m;
      }
      const top = Math.max(pr.top + 0.15, gMax + 0.3);
      const b = bucket('big', cx, cz);
      const g = b.geo;
      g.sun = terrain.sunVisibility ? terrain.sunVisibility(cx, cz) : 1;
      g.base = gMin;
      const tris = THREE.ShapeUtils.triangulateShape(pts2, []);
      const pm = pts2.length;
      let area = 0;
      for (let i = 0; i < pm; i++) {
        const a = pts2[i], c = pts2[(i + 1) % pm];
        area += a.x * c.y - c.x * a.y;
      }
      const base = g.n;
      for (const p of pts2) g.v(p.x, top, p.y, 0, 1, 0, COL.platform, M_MATTE);
      for (const t of tris) g.tri(base + t[0], base + t[1], base + t[2]);
      for (let i = 0; i < pm; i++) {
        const a = pts2[i], c = pts2[(i + 1) % pm];
        let nx = c.y - a.y, nz = -(c.x - a.x);
        if (area < 0) { nx = -nx; nz = -nz; }
        const l = hyp(nx, nz) || 1;
        nx /= l; nz /= l;
        const k = g.n;
        g.v(a.x, top, a.y, nx, 0, nz, COL.concreteDark, M_MATTE);
        g.v(c.x, top, c.y, nx, 0, nz, COL.concreteDark, M_MATTE);
        g.v(c.x, gMin - 0.6, c.y, nx, 0, nz, COL.concreteDark, M_MATTE);
        g.v(a.x, gMin - 0.6, a.y, nx, 0, nz, COL.concreteDark, M_MATTE);
        g.tri(k, k + 1, k + 2);
        g.tri(k, k + 2, k + 3);
      }
      g.sun = 1;
      touch(b, gMin - 1);
      touch(b, top + 0.5);
    }
  }

  function buildPower() {
    for (const pl of data.power) {
      const P = pl.pylons;
      const arms = [];
      for (let i = 0; i < P.length; i++) {
        const [x, gy, z, h] = P[i];
        const a = P[Math.max(0, i - 1)], c = P[Math.min(P.length - 1, i + 1)];
        let fx = c[0] - a[0], fz = c[2] - a[2];
        const l = hyp(fx, fz) || 1;
        fx /= l; fz /= l;
        const fr = { fx, fz, rx: -fz, rz: fx };
        const b = bucket('big', x, z);
        const g = b.geo;
        const yt = gy + h;
        g.sun = sunAt(x, gy + h * 0.5, z);
        g.base = gy;
        latticeTower(g, x, z, gy, yt, fr, 0, Math.max(1.6, h * 0.1), 0.6, COL.steel);
        const ya = yt - 3.2;
        g.beam(x - fr.rx * 5.5, ya, z - fr.rz * 5.5, x + fr.rx * 5.5, ya, z + fr.rz * 5.5, 0.25, 0.35, [0, 1, 0], COL.steel, M_PAINT);
        g.beam(x - fr.rx * 3.5, yt - 0.3, z - fr.rz * 3.5, x + fr.rx * 3.5, yt - 0.3, z + fr.rz * 3.5, 0.2, 0.3, [0, 1, 0], COL.steel, M_PAINT);
        for (const s of [-5.2, 5.2, -3.2, 3.2]) {
          const yy = Math.abs(s) > 4 ? ya : yt - 0.3;
          g.tube(x + fr.rx * s, yy - 1.6, z + fr.rz * s, x + fr.rx * s, yy, z + fr.rz * s, 0.12, 0.12, 6, COL.white, M_PAINT);
        }
        g.sun = 1;
        touch(b, gy - 1);
        touch(b, yt + 1);
        addCollider(x, gy, z, x, yt, z, Math.max(1.6, h * 0.1) * 1.3, 1.2, 2, 'power pylon');
        arms.push([[x - fr.rx * 5.2, ya - 1.6, z - fr.rz * 5.2], [x + fr.rx * 5.2, ya - 1.6, z + fr.rz * 5.2], [x - fr.rx * 3.2, yt - 1.9, z - fr.rz * 3.2], [x + fr.rx * 3.2, yt - 1.9, z + fr.rz * 3.2]]);
      }
      for (let i = 0; i < arms.length - 1; i++) {
        for (let w = 0; w < 4; w++) {
          const A = arms[i][w], B = arms[i + 1][w];
          const span = hyp(B[0] - A[0], B[2] - A[2]);
          const f = span * 0.035;
          const pts = [];
          const m = Math.max(8, Math.ceil(span / 12));
          for (let k = 0; k <= m; k++) {
            const t = k / m;
            pts.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - 4 * f * t * (1 - t), A[2] + (B[2] - A[2]) * t]);
          }
          const rb = bucket('rope', (A[0] + B[0]) / 2, (A[2] + B[2]) / 2);
          rb.geo.add(pts, 0.016, 0.1, 1);
          for (const p of pts) touch(rb, p[1]);
          addChain(pts, 0.016 + PAD, 4, 'power line');
        }
      }
    }
  }

  const ways = [];
  let wayTiles = null;
  function parseWays(buf) {
    const dv = new DataView(buf);
    const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
    if (magic !== 'WAYS') return;
    const nt = dv.getUint16(6, true);
    let o = 8;
    wayTiles = [];
    for (let t = 0; t < nt; t++) {
      const cx = dv.getUint8(o), cy = dv.getUint8(o + 1), np = dv.getUint16(o + 2, true);
      o += 4;
      const x0 = -HALF + cx * CHUNK, z0 = HALF - CHUNK - cy * CHUNK;
      const tile = { cx, cy, idx: cy * NCH + cx, x0, z0, polys: [], road: null, path: null, noroad: false, nopath: false, lod: -1, dist: Infinity, queued: false, hasRoad: false, hasPath: false };
      for (let p = 0; p < np; p++) {
        const surf = dv.getUint8(o), w = dv.getUint8(o + 1) / 10, flags = dv.getUint8(o + 2), cnt = dv.getUint16(o + 3, true);
        o += 5;
        const xs = new Float32Array(cnt), zs = new Float32Array(cnt);
        for (let i = 0; i < cnt; i++) {
          xs[i] = x0 + dv.getUint16(o, true) / 10;
          zs[i] = z0 + dv.getUint16(o + 2, true) / 10;
          o += 4;
        }
        let ys = null;
        if (flags & 1) {
          ys = new Float32Array(cnt);
          for (let i = 0; i < cnt; i++) { ys[i] = dv.getUint16(o, true) / 10; o += 2; }
        }
        const poly = { surf, hw: w / 2, flags, xs, zs, ys, seed: hash1(t * 131 + p) };
        tile.polys.push(poly);
        if (surf <= 2) tile.hasRoad = true; else tile.hasPath = true;
        if (ys) ways.push(poly);
      }
      wayTiles.push(tile);
    }
  }

  function buildRoadBridges() {
    for (const poly of ways) {
      const n = poly.xs.length;
      const isPath = poly.surf >= 3;
      const hw = poly.hw + (isPath ? 0.25 : 0.5);
      for (let i = 0; i < n - 1; i++) {
        const ax = poly.xs[i], az = poly.zs[i], ay = poly.ys[i], bx = poly.xs[i + 1], bz = poly.zs[i + 1], by = poly.ys[i + 1];
        const b = bucket('big', ax, az);
        const g = b.geo;
        g.sun = terrain.sunVisibility ? terrain.sunVisibility(ax, az) : 1;
        g.base = heightAt(ax, az);
        const dc = isPath ? COL.wood : COL.concrete;
        g.beam(ax, ay - 0.35, az, bx, by - 0.35, bz, hw, 0.32, [0, 1, 0], dc, M_MATTE);
        let dx = bx - ax, dz = bz - az;
        const l = hyp(dx, dz) || 1;
        const rx = -dz / l, rz = dx / l;
        for (const s of [-1, 1]) {
          const ox = rx * s * (hw - 0.1), oz = rz * s * (hw - 0.1);
          g.beam(ax + ox, ay + 0.95, az + oz, bx + ox, by + 0.95, bz + oz, 0.05, 0.05, [0, 1, 0], isPath ? COL.wood : COL.steel, M_PAINT);
          const sb = bucket('small', ax, az);
          sb.geo.sun = g.sun;
          sb.geo.base = g.base;
          const posts = Math.max(1, Math.floor(l / 4));
          for (let k = 0; k <= posts; k++) {
            const t = k / posts;
            const px = ax + (bx - ax) * t + ox, pz = az + (bz - az) * t + oz, py = ay + (by - ay) * t;
            sb.geo.abox(px, py + 0.47, pz, 0.04, 0.5, 0.04, isPath ? COL.wood : COL.steel, M_PAINT, { py: true, ny: true });
          }
          touch(sb, ay - 1);
          touch(sb, ay + 1.2);
          if (!isPath) g.beam(ax + ox, ay + 0.1, az + oz, bx + ox, by + 0.1, bz + oz, 0.18, 0.2, [0, 1, 0], COL.concreteDark, M_MATTE);
        }
        g.sun = 1;
        touch(b, ay - 1);
        touch(b, ay + 1.2);
      }
    }
  }

  function wayRows(poly, step, ext) {
    const n = poly.xs.length;
    const xs = poly.xs, zs = poly.zs;
    const out = [];
    let v = 0;
    const push = (x, z, tx, tz, y, miter, endA) => {
      out.push({ x, z, tx, tz, y, v, miter, endA });
    };
    const seg = (i) => {
      let dx = xs[i + 1] - xs[i], dz = zs[i + 1] - zs[i];
      const l = hyp(dx, dz) || 1;
      return [dx / l, dz / l, l];
    };
    if (n < 2) return out;
    const s0 = seg(0);
    const e = Math.min(ext, poly.hw);
    push(xs[0] - s0[0] * e, zs[0] - s0[1] * e, s0[0], s0[1], poly.ys ? poly.ys[0] : null, 1, 0);
    v += e;
    for (let i = 0; i < n - 1; i++) {
      const [dx, dz, l] = seg(i);
      const m = Math.max(1, Math.ceil(l / step));
      for (let k = 0; k < m; k++) {
        const t = k / m;
        let tx = dx, tz = dz, miter = 1;
        if (k === 0 && i > 0) {
          const p = seg(i - 1);
          tx = p[0] + dx; tz = p[1] + dz;
          const tl = hyp(tx, tz) || 1;
          tx /= tl; tz /= tl;
          miter = 1 / Math.max(0.6, tx * dx + tz * dz);
        }
        const y = poly.ys ? poly.ys[i] + (poly.ys[i + 1] - poly.ys[i]) * t : null;
        push(xs[i] + dx * l * t, zs[i] + dz * l * t, tx, tz, y, miter, 1);
        v += l / m;
      }
    }
    const sl = seg(n - 2);
    push(xs[n - 1], zs[n - 1], sl[0], sl[1], poly.ys ? poly.ys[n - 1] : null, 1, 1);
    v += e;
    push(xs[n - 1] + sl[0] * e, zs[n - 1] + sl[1] * e, sl[0], sl[1], poly.ys ? poly.ys[n - 1] : null, 1, 0);
    return out;
  }

  function fineNormal(ch, x, z) {
    const e = 2.0;
    const hx = terrain.getHeight(x + e, z) - terrain.getHeight(x - e, z);
    const hz = terrain.getHeight(x, z + e) - terrain.getHeight(x, z - e);
    const nx = -hx / (2 * e), nz = -hz / (2 * e);
    const l = hyp(nx, 1, nz);
    return [nx / l, 1 / l, nz / l];
  }

  function buildWayArrays(tile, roads) {
    const P = [], N = [], UV = [], F = [], I = [], XZ = [], FIX = [];
    let nv = 0;
    for (const poly of tile.polys) {
      if ((poly.surf <= 2) !== roads) continue;
      const hw = poly.hw;
      const rows = wayRows(poly, roads ? 2.0 : 2.6, 1.0);
      const cols = hw >= 3 ? [-1, -0.5, 0, 0.5, 1] : hw >= 1.5 ? [-1, 0, 1] : [-1, 1];
      const nc = cols.length;
      const base = nv;
      for (const r of rows) {
        const rx = -r.tz, rz = r.tx;
        const nrm = fineNormal(null, r.x, r.z);
        for (const u of cols) {
          const x = r.x + rx * u * hw * r.miter, z = r.z + rz * u * hw * r.miter;
          XZ.push(x, z);
          FIX.push(r.y == null ? NaN : r.y + 0.04);
          P.push(x, 0, z);
          N.push(nrm[0], nrm[1], nrm[2]);
          UV.push(u, r.v);
          F.push(poly.surf, hw, 0, poly.seed);
          nv++;
        }
      }
      for (let i = 0; i < rows.length - 1; i++) {
        for (let c = 0; c < nc - 1; c++) {
          const a = base + i * nc + c, b = a + 1, d = a + nc, e2 = d + 1;
          I.push(a, b, d, b, e2, d);
        }
      }
    }
    if (!nv) return null;
    return { n: nv, pos: new Float32Array(P), nrm: packNormals(N), uv: new Float32Array(UV), info: packInfo(F), morph: new Float32Array(nv * 3), idx: new Uint32Array(I), xz: new Float32Array(XZ), fix: new Float32Array(FIX), off: -1 };
  }

  function setWayHeights(w, ch, lod) {
    const xz = w.xz, fix = w.fix, pos = w.pos, mo = w.morph;
    const mr = ch.mat && ch.mat.uniforms && ch.mat.uniforms.morphRange ? ch.mat.uniforms.morphRange.value : null;
    const r0 = mr ? mr.x : 0, r1 = mr ? mr.y : 0;
    const drawn = typeof terrain.drawnHeight === 'function';
    for (let i = 0, n = w.n; i < n; i++) {
      const f = fix[i];
      const x = xz[i * 2], z = xz[i * 2 + 1];
      if (f === f) { pos[i * 3 + 1] = f; mo[i * 3] = f; mo[i * 3 + 1] = 0; mo[i * 3 + 2] = 0; continue; }
      if (drawn && specialAt(x, z)) {
        const y = terrain.drawnHeight(x, z);
        pos[i * 3 + 1] = y; mo[i * 3] = y; mo[i * 3 + 1] = 0; mo[i * 3 + 2] = 0;
        continue;
      }
      pos[i * 3 + 1] = lodHeight(ch, x, z, lod);
      if (r1 > 0) { mo[i * 3] = lodHeight(ch, x, z, lod / 2); mo[i * 3 + 1] = r0; mo[i * 3 + 2] = r1; }
      else { mo[i * 3] = pos[i * 3 + 1]; mo[i * 3 + 1] = 0; mo[i * 3 + 2] = 0; }
    }
    w.blockV = terrain.blockVersion || 0;
  }

  function makeMerged(name) {
    const g = new THREE.BufferGeometry();
    const mesh = new THREE.Mesh(g, ribbonMat);
    mesh.name = 'infra-' + name;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 0.7;
    mesh.visible = false;
    group.add(mesh);
    return { name, g, mesh, cap: 0, icap: 0, tiles: new Set(), dirty: false, attrs: null };
  }
  const merged = { road: null, path: null };

  function ensureCap(M, nv, ni) {
    if (nv <= M.cap && ni <= M.icap && M.attrs) return;
    const cap = Math.max(4096, Math.ceil(nv * 1.5));
    const icap = Math.max(8192, Math.ceil(ni * 1.5));
    const A = {
      position: new THREE.BufferAttribute(new Float32Array(cap * 3), 3),
      normal: new THREE.BufferAttribute(new Int8Array(cap * 3), 3, true),
      aUv: new THREE.BufferAttribute(new Float32Array(cap * 2), 2),
      aInfo: new THREE.BufferAttribute(new Uint8Array(cap * 4), 4, false),
      aMorph: new THREE.BufferAttribute(new Float32Array(cap * 3), 3),
      index: new THREE.BufferAttribute(new Uint32Array(icap), 1)
    };
    for (const k of ['position', 'normal', 'aUv', 'aInfo', 'aMorph']) A[k].setUsage(THREE.DynamicDrawUsage);
    A.index.setUsage(THREE.DynamicDrawUsage);
    M.g.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', A.position);
    g.setAttribute('normal', A.normal);
    g.setAttribute('aUv', A.aUv);
    g.setAttribute('aInfo', A.aInfo);
    g.setAttribute('aMorph', A.aMorph);
    g.setIndex(A.index);
    M.g = g;
    M.mesh.geometry = g;
    M.attrs = A;
    M.cap = cap;
    M.icap = icap;
  }

  function rebuildMerged(M) {
    M.dirty = false;
    let nv = 0, ni = 0;
    for (const w of M.tiles) { nv += w.n; ni += w.idx.length; }
    if (!nv) { M.g.setDrawRange(0, 0); M.mesh.visible = false; return; }
    ensureCap(M, nv, ni);
    const A = M.attrs;
    let vo = 0, io = 0;
    const P = A.position.array, N = A.normal.array, UV = A.aUv.array, F = A.aInfo.array, MO = A.aMorph.array, I = A.index.array;
    for (const w of M.tiles) {
      P.set(w.pos, vo * 3);
      MO.set(w.morph, vo * 3);
      N.set(w.nrm, vo * 3);
      UV.set(w.uv, vo * 2);
      F.set(w.info, vo * 4);
      const idx = w.idx;
      for (let k = 0; k < idx.length; k++) I[io + k] = idx[k] + vo;
      w.off = vo;
      vo += w.n;
      io += idx.length;
    }
    for (const k of ['position', 'normal', 'aUv', 'aInfo', 'aMorph']) { A[k].clearUpdateRanges(); A[k].needsUpdate = true; }
    A.index.clearUpdateRanges();
    A.index.needsUpdate = true;
    M.g.setDrawRange(0, io);
    M.mesh.visible = true;
    stat.mergeVerts = nv;
  }

  function pushHeights(M, w) {
    if (w.off < 0 || M.dirty) return;
    for (let kk = 0; kk < 2; kk++) {
      const A = kk ? M.attrs.aMorph : M.attrs.position;
      A.array.set(kk ? w.morph : w.pos, w.off * 3);
      A.addUpdateRange(w.off * 3, w.n * 3);
      A.needsUpdate = true;
    }
  }

  const wayQueue = [];
  let wayBuilt = 0;
  function updateWays(cam) {
    if (!wayTiles || !terrain.chunks) return;
    if (!merged.road) { merged.road = makeMerged('roads'); merged.path = makeMerged('paths'); }
    const R = Math.max(tier.road, tier.path);
    for (const t of wayTiles) {
      const dx = Math.max(t.x0 - cam.x, 0, cam.x - (t.x0 + CHUNK));
      const dz = Math.max(t.z0 - cam.z, 0, cam.z - (t.z0 + CHUNK));
      const ch = terrain.chunks[t.idx];
      const dy = ch ? Math.max(0, ch.hLo - cam.y, cam.y - ch.hHi) : 0;
      t.dist = hyp(dx, dz, dy);
      const fine = ch && ch.fine && ch.fineState === 'ready' && ch.lod >= 64;
      const inRoad = t.hasRoad && (t.road && t.road.on ? t.dist < tier.road + 150 : t.dist < tier.road);
      const inPath = t.hasPath && tier.path > 0 && (t.path && t.path.on ? t.dist < tier.path + 120 : t.dist < tier.path);
      if (!fine || !inRoad) wayOff(merged.road, t, 'road');
      if (!fine || !inPath) wayOff(merged.path, t, 'path');
      if (!fine) {
        if (t.dist > R + 600) { t.road = null; t.path = null; t.lod = -1; }
        continue;
      }
      const bv = terrain.blockVersion || 0;
      const stale = (t.road && t.road.on && t.road.blockV !== bv) || (t.path && t.path.on && t.path.blockV !== bv);
      const need = (inRoad && (!t.road || !t.road.on)) || (inPath && (!t.path || !t.path.on)) || (((t.road && t.road.on) || (t.path && t.path.on)) && (t.lod !== ch.lod || stale));
      if (need && !t.queued) { t.queued = true; wayQueue.push(t); }
    }
    if (wayQueue.length) {
      wayQueue.sort((a, b) => a.dist - b.dist);
      const t0 = performance.now();
      let done = 0;
      while (wayQueue.length && done < tier.budget + 1 && performance.now() - t0 < 2.0) {
        const t = wayQueue.shift();
        t.queued = false;
        const ch = terrain.chunks[t.idx];
        if (!ch || !ch.fine || ch.lod < 64) continue;
        const inRoad = t.hasRoad && t.dist < tier.road + 150;
        const inPath = t.hasPath && tier.path > 0 && t.dist < tier.path + 120;
        for (let kk = 0; kk < 2; kk++) {
          const k = kk ? 'path' : 'road';
          const want = kk ? inPath : inRoad;
          const M = merged[k];
          if (!want) continue;
          if (!t[k]) {
            if (t['no' + k]) continue;
            t[k] = buildWayArrays(t, k === 'road');
            if (!t[k]) { t['no' + k] = true; continue; }
            t[k].on = false;
          }
          const w = t[k];
          setWayHeights(w, ch, ch.lod);
          if (!w.on) { w.on = true; M.tiles.add(w); M.dirty = true; }
          else pushHeights(M, w);
        }
        t.lod = ch.lod;
        done++;
        wayBuilt++;
      }
    }
    if (merged.road.dirty) rebuildMerged(merged.road);
    if (merged.path.dirty) rebuildMerged(merged.path);
  }

  function wayOff(M, t, k) {
    const w = t[k];
    if (w && w.on) { w.on = false; w.off = -1; M.tiles.delete(w); M.dirty = true; }
  }

  function dropTile(t) {
    if (merged.road) wayOff(merged.road, t, 'road');
    if (merged.path) wayOff(merged.path, t, 'path');
    t.road = null;
    t.path = null;
    t.lod = -1;
  }

  function buildVehicles() {
    if (cabinSlots.length) {
      const cg = cabinGeometry();
      const kg = carriageGeometry();
      cabinMesh = instanced(cg, cabinSlots.length);
      carriageMesh = instanced(kg, cabinSlots.length);
      for (const s of cabinSlots) {
        setTint(cabinMesh, s.idx, s.line.liv[0], s.line.liv[1]);
        setTint(carriageMesh, s.idx, COL.steelDark, COL.steelDark);
      }
    }
    for (const r of data.routes) {
      const R = routeOf(r);
      const cons = CONSIST[r.cars] || CONSIST.wab;
      const tt = buildTimetable(R);
      const liv = LIVERY[r.cars] || LIVERY.wab;
      for (let k = 0; k < r.trains; k++) {
        const tr = { R, r, cons, tt, liv, offset: (tt.cycle * k) / r.trains + hash1(r.id.length * 17 + k) * 40, cars: [] };
        for (let c = 0; c < cons.cars; c++) {
          const slot = { idx: carSlots.length, tr, c, pos: new THREE.Vector3(), kx: [0, 0, 0], ky: [0, 0, 0], kz: [0, 0, 0], half: [1.35, 1.9, cons.len / 2], ctr: new THREE.Vector3(), sun: 1, sunT: 0, visible: true };
          tr.cars.push(slot);
          carSlots.push(slot);
        }
        trains.push(tr);
      }
    }
    if (carSlots.length) {
      carMesh = instanced(carGeometry(), carSlots.length);
      for (const s of carSlots) setTint(carMesh, s.idx, s.tr.liv[0], s.tr.liv[1]);
    }
    chairCap = lifts.reduce((a, l) => a + l.count, 0);
    if (lifts.length) {
      chairMesh = instanced(chairGeometry(), Math.min(chairCap, 2600));
      chairMesh.count = 0;
      for (let i = 0; i < chairMesh.instanceMatrix.count; i++) setTint(chairMesh, i, COL.seat, COL.chair);
    }
  }

  function instanced(geo, count) {
    geo.deleteAttribute('aSun');
    geo.deleteAttribute('aBase');
    const m = new THREE.InstancedMesh(geo, solidMat, count);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    const t1 = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    const t2 = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    const sn = new THREE.InstancedBufferAttribute(new Float32Array(count).fill(1), 1);
    sn.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iTint', t1);
    geo.setAttribute('iTint2', t2);
    geo.setAttribute('iSun', sn);
    group.add(m);
    return m;
  }

  function setTint(mesh, i, a, b) {
    const t1 = mesh.geometry.attributes.iTint, t2 = mesh.geometry.attributes.iTint2;
    t1.setXYZ(i, a[0], a[1], a[2]);
    t2.setXYZ(i, b[0], b[1], b[2]);
    t1.needsUpdate = true;
    t2.needsUpdate = true;
  }

  function cabinGeometry() {
    const g = new Geo();
    const W = 1.62, L = 3.45;
    const yB = -7.3, yT = -4.75;
    g.ao = (y, ny) => (0.62 + 0.38 * Math.min(1, Math.max(0, (y - yB) / 1.1))) * (ny < -0.5 ? 0.6 : 1);
    const yW = yB + 1.25;
    g.prism([[-W + 0.5, yB], [W - 0.5, yB], [W, yB + 0.6], [W, yW], [-W, yW], [-W, yB + 0.6]], -L, L, COL.white, M_T1);
    g.prism([[-W + 0.4, yB - 0.08], [W - 0.4, yB - 0.08], [W - 0.4, yB], [-W + 0.4, yB]], -L + 0.5, L - 0.5, COL.rubber, M_MATTE);
    g.prism([[-W, yW], [W, yW], [W, yW + 0.12], [-W, yW + 0.12]], -L - 0.005, L + 0.005, COL.white, M_T2, true);
    const yG0 = yW + 0.12, yG1 = yT - 0.28;
    g.prism([[-W + 0.01, yG0], [W - 0.01, yG0], [W - 0.13, yG1], [-W + 0.13, yG1]], -L + 0.01, L - 0.01, COL.glass, M_GLASS);
    const posts = 6;
    for (let i = 0; i <= posts; i++) {
      const z = Math.max(-L + 0.07, Math.min(L - 0.07, -L + (2 * L * i) / posts));
      g.prism([[W - 0.03, yG0], [W + 0.01, yG0], [W - 0.11, yG1], [W - 0.15, yG1]], z - 0.05, z + 0.05, COL.white, M_T2, false);
      g.prism([[-W - 0.01, yG0], [-W + 0.03, yG0], [-W + 0.15, yG1], [-W + 0.11, yG1]], z - 0.05, z + 0.05, COL.white, M_T2, false);
    }
    for (const sz of [-1, 1]) {
      for (const xx of [-0.55, 0.55]) g.abox(xx, (yG0 + yG1) / 2, sz * (L - 0.005), 0.05, (yG1 - yG0) / 2, 0.02, COL.white, M_T2);
    }
    g.prism([[-W + 0.13, yG1], [W - 0.13, yG1], [W - 0.13, yT - 0.12], [W - 0.4, yT + 0.08], [-W + 0.4, yT + 0.08], [-W + 0.13, yT - 0.12]], -L + 0.02, L - 0.02, COL.white, M_T2);
    g.abox(0, yT + 0.22, -0.7, 0.6, 0.14, 1.1, COL.steelDark, M_METAL);
    g.abox(0, yT + 0.16, 1.4, 0.35, 0.08, 0.5, COL.steelDark, M_METAL);
    for (const sz of [-1, 1]) {
      g.beam(-0.35, yT + 0.1, sz * 1.25, 0, -0.35, sz * 0.5, 0.09, 0.15, [1, 0, 0], COL.steelDark, M_METAL);
      g.beam(0.35, yT + 0.1, sz * 1.25, 0, -0.35, sz * 0.5, 0.09, 0.15, [1, 0, 0], COL.steelDark, M_METAL);
    }
    g.beam(0, -0.6, -0.6, 0, -0.6, 0.6, 0.12, 0.12, [0, 1, 0], COL.steelDark, M_METAL);
    g.beam(-0.35, yT + 0.1, -1.25, -0.35, yT + 0.1, 1.25, 0.06, 0.06, [0, 1, 0], COL.steelDark, M_METAL);
    g.beam(0.35, yT + 0.1, -1.25, 0.35, yT + 0.1, 1.25, 0.06, 0.06, [0, 1, 0], COL.steelDark, M_METAL);
    return g.build();
  }

  function carriageGeometry() {
    const g = new Geo();
    g.abox(0, -0.3, 0, 0.18, 0.14, 2.4, COL.steelDark, M_METAL);
    for (const s of [-1, 1]) {
      g.abox(s * 0.34, 0.02, 0, 0.05, 0.2, 2.6, COL.steel, M_METAL);
      for (const z of [-2.2, -1.3, 1.3, 2.2]) g.tube(s * 0.44, 0.12, z, s * 0.24, 0.12, z, 0.17, 0.17, 6, COL.rubber, M_METAL);
      g.beam(s * 0.34, -0.15, -2.0, 0, -0.32, -0.6, 0.05, 0.05, [0, 1, 0], COL.steelDark, M_METAL);
      g.beam(s * 0.34, -0.15, 2.0, 0, -0.32, 0.6, 0.05, 0.05, [0, 1, 0], COL.steelDark, M_METAL);
    }
    g.tube(0, -0.6, -0.35, 0, -0.6, 0.35, 0.16, 0.16, 10, COL.steelDark, M_METAL);
    return g.build();
  }

  function carGeometry() {
    const g = new Geo();
    const W = 1.32, L = 8.0;
    g.ao = (y, ny) => (0.7 + 0.3 * Math.min(1, Math.max(0, (y - 1.0) / 0.9))) * (ny < -0.5 ? 0.6 : 1);
    g.prism([[-W + 0.15, 0.82], [W - 0.15, 0.82], [W - 0.15, 1.1], [-W + 0.15, 1.1]], -L + 0.4, L - 0.4, COL.rubber, M_MATTE, false);
    g.prism([[-W + 0.08, 1.05], [W - 0.08, 1.05], [W, 1.25], [W, 2.08], [-W, 2.08], [-W, 1.25]], -L, L, COL.white, M_T1);
    g.prism([[-W, 2.08], [W, 2.08], [W - 0.05, 3.02], [-W + 0.05, 3.02]], -L, L, COL.white, M_T2);
    g.prism([[-W + 0.05, 3.02], [W - 0.05, 3.02], [W - 0.28, 3.36], [W - 0.72, 3.52], [-W + 0.72, 3.52], [-W + 0.28, 3.36]], -L + 0.05, L - 0.05, col(0x8d9092), M_PAINT);
    const wl = 1.25, gap = 0.36;
    const count = Math.floor((2 * L - 3.0) / (wl + gap));
    const start = -((count * (wl + gap)) - gap) / 2;
    for (let i = 0; i < count; i++) {
      const z = start + i * (wl + gap) + wl / 2;
      const door = i === 1 || i === count - 2;
      for (const sx of [-1, 1]) {
        const x = sx * (W + 0.006);
        if (door) {
          g.face(0, 1.95, z, [x, 0, 0], sx > 0 ? [0, 0.98, 0] : [0, 0, 0.5], sx > 0 ? [0, 0, 0.5] : [0, 0.98, 0], col(0x2a2a2a), M_PAINT);
          g.face(0, 2.4, z, [sx * (W + 0.012), 0, 0], sx > 0 ? [0, 0.36, 0] : [0, 0, 0.36], sx > 0 ? [0, 0, 0.36] : [0, 0.36, 0], COL.glass, M_GLASS);
        } else {
          g.face(0, 2.52, z, [x, 0, 0], sx > 0 ? [0, 0.36, 0] : [0, 0, wl / 2], sx > 0 ? [0, 0, wl / 2] : [0, 0.36, 0], COL.glass, M_GLASS);
        }
      }
    }
    for (const sz of [-1, 1]) {
      g.face(0, 2.56, sz * (L + 0.005), [0, 0, sz], sz > 0 ? [W - 0.22, 0, 0] : [0, 0.4, 0], sz > 0 ? [0, 0.4, 0] : [W - 0.22, 0, 0], COL.glass, M_GLASS);
      for (const lx of [-0.85, 0.85]) g.abox(lx, 1.5, sz * (L + 0.02), 0.13, 0.08, 0.02, col(0xf4f0dc), M_GLASS);
      g.abox(0, 1.18, sz * (L + 0.05), 0.5, 0.1, 0.06, COL.rubber, M_METAL);
      g.abox(0, 0.62, sz * 5.4, 1.0, 0.3, 1.45, COL.rubber, M_METAL);
      for (const z of [-0.85, 0.85]) g.tube(-0.95, 0.42, sz * 5.4 + z, 0.95, 0.42, sz * 5.4 + z, 0.38, 0.38, 10, COL.steelDark, M_METAL);
    }
    g.beam(-0.55, 3.55, -2.6, 0, 4.35, -2.1, 0.03, 0.03, [0, 0, 1], COL.steelDark, M_METAL);
    g.beam(0.55, 3.55, -2.6, 0, 4.35, -2.1, 0.03, 0.03, [0, 0, 1], COL.steelDark, M_METAL);
    g.beam(-0.55, 3.55, -1.6, 0, 4.35, -2.1, 0.03, 0.03, [0, 0, 1], COL.steelDark, M_METAL);
    g.beam(0.55, 3.55, -1.6, 0, 4.35, -2.1, 0.03, 0.03, [0, 0, 1], COL.steelDark, M_METAL);
    g.abox(0, 4.37, -2.1, 0.8, 0.02, 0.06, COL.steelDark, M_METAL);
    g.abox(0, 3.62, 1.8, 0.5, 0.12, 1.2, COL.steelDark, M_METAL);
    return g.build();
  }

  function chairGeometry() {
    const g = new Geo();
    g.abox(0, -0.15, 0, 0.12, 0.15, 0.3, COL.steelDark, M_METAL, { pz: true, nz: true });
    g.beam(0, -0.25, 0, 0, -2.2, -0.15, 0.04, 0.04, [0, 0, 1], COL.chair, M_METAL);
    g.beam(-1.2, -2.2, -0.15, 1.2, -2.2, -0.15, 0.04, 0.04, [0, 1, 0], COL.chair, M_METAL);
    g.abox(0, -2.65, 0.1, 1.15, 0.06, 0.28, COL.white, M_T1, { nx: true, px: true });
    g.box(0, -2.25, -0.2, [1.15, 0, 0], [0, 0.32, 0.06], [0, -0.02, 0.05], COL.white, M_T1, { nx: true, px: true });
    g.beam(-1.15, -1.95, 0.55, 1.15, -1.95, 0.55, 0.025, 0.025, [0, 1, 0], COL.chair, M_METAL);
    return g.build();
  }

  function finalizeBuckets() {
    for (const b of buckets.values()) {
      if (!b.geo.n) continue;
      const geo = b.geo.build();
      const mat = b.kind === 'cable' ? cableMat : b.kind === 'ribbon' ? railMat : solidMat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'infra-' + b.key;
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = b.kind === 'cable' ? 3 : b.kind === 'ribbon' ? 0.7 : 0;
      group.add(mesh);
      b.mesh = mesh;
      b.tris = geo.index.count / 3;
      b.geo = null;
      bucketList.push(b);
    }
  }

  function bucketMax(b) {
    switch (b.cls) {
      case 'big': return tier.big;
      case 'rope': return tier.rope;
      case 'rail': return tier.rail;
      case 'small': return tier.small;
      case 'rails3d': return tier.r3d;
      case 'wire': return tier.wire;
      default: return tier.big;
    }
  }

  function buildColliders() {
    const n = colliders.length / 10;
    const C = new Float32Array(colliders);
    const cells = new Map();
    for (let i = 0; i < n; i++) {
      const o = i * 10;
      const r = Math.max(C[o + 6], C[o + 7]);
      const x0 = Math.floor((Math.min(C[o], C[o + 3]) - r + HALF) / CELL), x1 = Math.floor((Math.max(C[o], C[o + 3]) + r + HALF) / CELL);
      const z0 = Math.floor((Math.min(C[o + 2], C[o + 5]) - r + HALF) / CELL), z1 = Math.floor((Math.max(C[o + 2], C[o + 5]) + r + HALF) / CELL);
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const k = x * 4096 + z;
          let a = cells.get(k);
          if (!a) { a = []; cells.set(k, a); }
          a.push(i);
        }
      }
    }
    const lists = new Map();
    for (const [k, a] of cells) lists.set(k, Int32Array.from(a));
    grid = { C, n, lists, stamp: new Uint32Array(n), gen: 1, maxR: 6 };
    prims = [];
    for (let i = 0; i < n; i++) {
      const o = i * 10;
      prims.push({ type: 'capsule', ax: C[o], ay: C[o + 1], az: C[o + 2], bx: C[o + 3], by: C[o + 4], bz: C[o + 5], r: Math.max(C[o + 6], C[o + 7]), kind: KINDS[C[o + 8]], name: colNames[C[o + 9]], id: i });
    }
  }
  let prims = [];
  const moverList = [];
  const moverPool = [];
  function moverAt(i) {
    let m = moverPool[i];
    if (!m) {
      m = { type: 'box', x: 0, y: 0, z: 0, hx: 0, hy: 0, hz: 0, basis: [1, 0, 0, 0, 1, 0, 0, 0, 1], vx: 0, vy: 0, vz: 0, kind: 'cabin', id: i, name: '' };
      moverPool[i] = m;
    }
    return m;
  }
  function fillMover(m, s, kind) {
    m.x = s.ctr.x; m.y = s.ctr.y; m.z = s.ctr.z;
    m.hx = s.half[0]; m.hy = s.half[1]; m.hz = s.half[2];
    const b = m.basis;
    b[0] = s.kx[0]; b[1] = s.kx[1]; b[2] = s.kx[2];
    b[3] = s.ky[0]; b[4] = s.ky[1]; b[5] = s.ky[2];
    b[6] = s.kz[0]; b[7] = s.kz[1]; b[8] = s.kz[2];
    m.vx = s.vel ? s.vel.x : 0; m.vy = s.vel ? s.vel.y : 0; m.vz = s.vel ? s.vel.z : 0;
    m.kind = kind;
    m.name = s.name || '';
  }
  const chairNear = [];
  function updateMovers() {
    let n = 0;
    for (const s of cabinSlots) { if (!s.live) continue; const m = moverAt(n); fillMover(m, s, 'cabin'); m.id = 'cabin' + s.idx; moverList[n++] = m; }
    for (const s of carSlots) { if (!s.live) continue; const m = moverAt(n); fillMover(m, s, 'train'); m.id = 'car' + s.idx; moverList[n++] = m; }
    for (const c of chairNear) { const m = moverAt(n); fillMover(m, c, 'chair'); m.id = 'chair' + c.i; moverList[n++] = m; }
    moverList.length = n;
  }

  const hitRes = { s: 0, t: 0, d: 0, kx: 0, ky: 0, kz: 0 };
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();

  function vehicleHit(slots, a, b, radius, kindName, best) {
    for (const s of slots) {
      if (!s.live) continue;
      const cx = s.ctr.x, cy = s.ctr.y, cz = s.ctr.z;
      const hx = s.half[0] + radius, hy = s.half[1] + radius, hz = s.half[2] + radius;
      const rr = hyp(hx, hy, hz);
      const mx = (a.x + b.x) / 2 - cx, my = (a.y + b.y) / 2 - cy, mz = (a.z + b.z) / 2 - cz;
      const sl = a.distanceTo(b) / 2;
      if (mx * mx + my * my + mz * mz > (rr + sl) * (rr + sl)) continue;
      const ax = [s.kx, s.ky, s.kz];
      const pa = [a.x - cx, a.y - cy, a.z - cz], pb = [b.x - cx, b.y - cy, b.z - cz];
      let t0 = 0, t1 = 1, hitAxis = -1, hitSign = 1;
      const hs = [hx, hy, hz];
      let ok = true;
      for (let k = 0; k < 3; k++) {
        const e = ax[k];
        const la = pa[0] * e[0] + pa[1] * e[1] + pa[2] * e[2];
        const lb = pb[0] * e[0] + pb[1] * e[1] + pb[2] * e[2];
        const d = lb - la;
        if (Math.abs(d) < 1e-9) {
          if (la < -hs[k] || la > hs[k]) { ok = false; break; }
          continue;
        }
        let u0 = (-hs[k] - la) / d, u1 = (hs[k] - la) / d;
        let sg = -1;
        if (u0 > u1) { const tt = u0; u0 = u1; u1 = tt; sg = 1; }
        if (u0 > t0) { t0 = u0; hitAxis = k; hitSign = sg * Math.sign(d); }
        if (u1 < t1) t1 = u1;
        if (t0 > t1) { ok = false; break; }
      }
      if (!ok || t0 >= best.t) continue;
      best.t = t0;
      best.kind = kindName;
      best.name = s.name;
      best.point.lerpVectors(a, b, t0);
      if (hitAxis >= 0) {
        const e = ax[hitAxis];
        best.normal.set(-e[0] * hitSign, -e[1] * hitSign, -e[2] * hitSign);
      } else best.normal.copy(a).sub(b).normalize();
      best.velocity = s.vel ? s.vel.clone() : null;
    }
  }

  function hitTest(a, b, radius = 0.35, out) {
    if (!loaded || !grid || !enabled) return null;
    const best = out || { t: Infinity, kind: null, name: null, point: new THREE.Vector3(), normal: new THREE.Vector3(), velocity: null };
    best.t = Infinity;
    best.kind = null;
    const R = radius + grid.maxR;
    const x0 = Math.floor((Math.min(a.x, b.x) - R + HALF) / CELL), x1 = Math.floor((Math.max(a.x, b.x) + R + HALF) / CELL);
    const z0 = Math.floor((Math.min(a.z, b.z) - R + HALF) / CELL), z1 = Math.floor((Math.max(a.z, b.z) + R + HALF) / CELL);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) <= 64) {
      const gen = ++grid.gen;
      const C = grid.C;
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const list = grid.lists.get(x * 4096 + z);
          if (!list) continue;
          for (let q = 0; q < list.length; q++) {
            const i = list[q];
            if (grid.stamp[i] === gen) continue;
            grid.stamp[i] = gen;
            const o = i * 10;
            const ymin = Math.min(C[o + 1], C[o + 4]) - C[o + 6] - radius, ymax = Math.max(C[o + 1], C[o + 4]) + C[o + 6] + radius;
            if (Math.max(a.y, b.y) < ymin || Math.min(a.y, b.y) > ymax) continue;
            segSeg(a.x, a.y, a.z, b.x, b.y, b.z, C[o], C[o + 1], C[o + 2], C[o + 3], C[o + 4], C[o + 5], hitRes);
            const rr = C[o + 6] + (C[o + 7] - C[o + 6]) * hitRes.t + radius;
            if (hitRes.d < rr && hitRes.s < best.t) {
              best.t = hitRes.s;
              best.kind = KINDS[C[o + 8]];
              best.name = colNames[C[o + 9]];
              best.point.set(hitRes.kx, hitRes.ky, hitRes.kz);
              tmpA.set(a.x + (b.x - a.x) * hitRes.s, a.y + (b.y - a.y) * hitRes.s, a.z + (b.z - a.z) * hitRes.s);
              best.normal.copy(tmpA).sub(best.point);
              if (best.normal.lengthSq() < 1e-8) best.normal.copy(a).sub(b);
              best.normal.normalize();
              best.velocity = null;
            }
          }
        }
      }
    }
    vehicleHit(cabinSlots, a, b, radius, 'cabin', best);
    vehicleHit(carSlots, a, b, radius, 'train', best);
    vehicleHit(chairNear, a, b, radius, 'chair', best);
    return best.kind ? best : null;
  }

  function nearest(p, maxR = 60) {
    if (!loaded || !grid || !enabled) return null;
    let bestD = maxR, kind = null, name = null;
    const point = new THREE.Vector3();
    const x0 = Math.floor((p.x - maxR - grid.maxR + HALF) / CELL), x1 = Math.floor((p.x + maxR + grid.maxR + HALF) / CELL);
    const z0 = Math.floor((p.z - maxR - grid.maxR + HALF) / CELL), z1 = Math.floor((p.z + maxR + grid.maxR + HALF) / CELL);
    const gen = ++grid.gen;
    const C = grid.C;
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const list = grid.lists.get(x * 4096 + z);
        if (!list) continue;
        for (let q = 0; q < list.length; q++) {
          const i = list[q];
          if (grid.stamp[i] === gen) continue;
          grid.stamp[i] = gen;
          const o = i * 10;
          segSeg(p.x, p.y, p.z, p.x, p.y, p.z, C[o], C[o + 1], C[o + 2], C[o + 3], C[o + 4], C[o + 5], hitRes);
          const d = hitRes.d - (C[o + 6] + (C[o + 7] - C[o + 6]) * hitRes.t);
          if (d < bestD) { bestD = d; kind = KINDS[C[o + 8]]; name = colNames[C[o + 9]]; point.set(hitRes.kx, hitRes.ky, hitRes.kz); }
        }
      }
    }
    for (const [slots, kn] of [[cabinSlots, 'cabin'], [carSlots, 'train']]) {
      for (const s of slots) {
        if (!s.live) continue;
        const dx = p.x - s.ctr.x, dy = p.y - s.ctr.y, dz = p.z - s.ctr.z;
        const lx = Math.abs(dx * s.kx[0] + dy * s.kx[1] + dz * s.kx[2]) - s.half[0];
        const ly = Math.abs(dx * s.ky[0] + dy * s.ky[1] + dz * s.ky[2]) - s.half[1];
        const lz = Math.abs(dx * s.kz[0] + dy * s.kz[1] + dz * s.kz[2]) - s.half[2];
        const d = hyp(Math.max(lx, 0), Math.max(ly, 0), Math.max(lz, 0));
        if (d < bestD) { bestD = d; kind = kn; name = s.name; point.copy(s.ctr); }
      }
    }
    return kind ? { dist: bestD, kind, name, point } : null;
  }

  let clock = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000 + 3600 * 7;
  let runFlyer = null;
  let runEpoch = 0;
  let lastMode = null;
  let viewClock = clock;

  const mtx = new THREE.Matrix4();
  const vX = new THREE.Vector3(), vY = new THREE.Vector3(), vZ = new THREE.Vector3();
  const tmpS = {};
  const fwd = new THREE.Vector3();
  const cY = new THREE.Vector3(), cZ = new THREE.Vector3();

  function writeBasis(mesh, i, px, py, pz, X, Y, Z, sx, sy, sz) {
    const e = mtx.elements;
    e[0] = X.x * sx; e[1] = X.y * sx; e[2] = X.z * sx; e[3] = 0;
    e[4] = Y.x * sy; e[5] = Y.y * sy; e[6] = Y.z * sy; e[7] = 0;
    e[8] = Z.x * sz; e[9] = Z.y * sz; e[10] = Z.z * sz; e[11] = 0;
    e[12] = px; e[13] = py; e[14] = pz; e[15] = 1;
    mesh.setMatrixAt(i, mtx);
  }

  function closedNow(id) {
    const w = season.infWeights && season.infWeights.value;
    return !!(w && w.y > 0.5 && CLOSED_AUTUMN.includes(id));
  }

  function updateCabins(T, dt) {
    if (!cabinMesh) return;
    const sunA = cabinMesh.geometry.attributes.iSun;
    for (const line of lines) {
      const cyc = line.cycle;
      let t = (T + line.phase * cyc) % cyc;
      if (t < 0) t += cyc;
      const half = line.run.T + line.dwell;
      let dirUp;
      let tt;
      if (t < half) { dirUp = true; tt = t; } else { dirUp = false; tt = t - half; }
      line.closed = closedNow(line.cw.id);
      if (line.closed) { dirUp = false; tt = line.run.T + 1; }
      motion(line.run, tt, mo);
      const sA = dirUp ? mo.s : line.run.L - mo.s;
      const vA = dirUp ? mo.v : -mo.v;
      const aA = tt < line.run.T ? (dirUp ? mo.a : -mo.a) : 0;
      for (const slot of line.cabins) {
        const s = slot.side > 0 ? sA : line.run.L - sA;
        const v = slot.side > 0 ? vA : -vA;
        const acc = slot.side > 0 ? aA : -aA;
        const h = line.h0 + s;
        line.smp.at(h, tmpS);
        const fr = line.fr;
        const off = slot.side * line.g2;
        const px = tmpS.x + fr.rx * off, py = tmpS.y, pz = tmpS.z + fr.rz * off;
        const k = 9.81 / (4.8 * line.scale + 1);
        const target = -acc / 9.81;
        slot.swingV += ((target - slot.swing) * k - slot.swingV * 0.35) * dt;
        slot.swing += slot.swingV * dt;
        if (slot.lastK !== undefined && slot.lastK !== tmpS.k && Math.abs(v) > 1) slot.swingV += 0.025 * Math.sign(v);
        slot.lastK = tmpS.k;
        const sw = slot.swing + Math.sin(T * 0.9 + slot.idx * 1.7) * 0.004;
        vZ.set(fr.fx, 0, fr.fz);
        vX.set(-fr.rx, 0, -fr.rz);
        const cs = Math.cos(sw), sn = Math.sin(sw);
        vY.set(0, cs, 0).addScaledVector(vZ, sn);
        fwd.set(fr.fx * cs, -sn, fr.fz * cs);
        writeBasis(cabinMesh, slot.idx, px, py, pz, vX, vY, fwd, line.scale, line.scale, line.scale);
        const pitch = Math.atan(tmpS.slope);
        const cp = Math.cos(pitch), sp = Math.sin(pitch);
        cY.set(-fr.fx * sp, cp, -fr.fz * sp);
        cZ.set(fr.fx * cp, sp, fr.fz * cp);
        writeBasis(carriageMesh, slot.idx, px, py, pz, vX, cY, cZ, line.scale, line.scale, line.scale);
        const hang = 6.05 * line.scale;
        slot.ctr.set(px - vY.x * hang, py - vY.y * hang, pz - vY.z * hang);
        slot.kx[0] = vX.x; slot.kx[1] = vX.y; slot.kx[2] = vX.z;
        slot.ky[0] = vY.x; slot.ky[1] = vY.y; slot.ky[2] = vY.z;
        slot.kz[0] = fwd.x; slot.kz[1] = fwd.y; slot.kz[2] = fwd.z;
        slot.half[1] = 1.4 * line.scale;
        slot.live = true;
        slot.name = line.cw.name;
        if (!slot.vel) slot.vel = new THREE.Vector3();
        slot.vel.set(fr.fx * v, tmpS.slope * v, fr.fz * v);
        slot.pos.set(px, py, pz);
        slot.sunT -= dt;
        if (slot.sunT <= 0) {
          slot.sunT = 0.4 + (slot.idx % 5) * 0.05;
          const sv = sunAt(slot.ctr.x, slot.ctr.y, slot.ctr.z);
          if (Math.abs(sv - slot.sun) > 0.01) { slot.sun = sv; sunA.setX(slot.idx, sv); sunA.needsUpdate = true; }
        }
      }
    }
    cabinMesh.instanceMatrix.needsUpdate = true;
    carriageMesh.instanceMatrix.needsUpdate = true;
  }

  const ts = { s: 0, dir: 1, v: 0 };
  const pa = {}, pb = {};
  function updateTrains(T, dt) {
    if (!carMesh) return;
    const sunA = carMesh.geometry.attributes.iSun;
    for (const tr of trains) {
      trainState(tr, T, ts);
      const R = tr.R;
      const L = tr.cons.len;
      const span = tr.cons.cars * (L + 0.9) + 1;
      const head = ts.dir > 0 ? Math.min(Math.max(ts.s, span), R.L) : Math.max(Math.min(ts.s, R.L - span), 0);
      for (const slot of tr.cars) {
        const centre = head - ts.dir * (slot.c * (L + 0.9) + L / 2);
        const sF = centre + ts.dir * (L / 2 - 2.6), sB = centre - ts.dir * (L / 2 - 2.6);
        routeAt(R, sF, pa);
        routeAt(R, sB, pb);
        let side = 0;
        if (pa.f & 8) side = -1.85;
        const ox = side ? -pa.dz * side * ts.dir : 0, oz = side ? pa.dx * side * ts.dir : 0;
        vZ.set(pa.x - pb.x, pa.y - pb.y, pa.z - pb.z);
        const lz = vZ.length();
        if (lz < 0.5) { slot.live = false; continue; }
        vZ.multiplyScalar(1 / lz);
        vX.set(vZ.z, 0, -vZ.x).normalize();
        vY.crossVectors(vZ, vX);
        if (vY.y < 0) { vX.negate(); vY.negate(); }
        const px = (pa.x + pb.x) / 2 + ox, py = (pa.y + pb.y) / 2 + 0.29, pz = (pa.z + pb.z) / 2 + oz;
        const tunnel = (pa.f & 1) && (pb.f & 1);
        const edge = Math.max(Math.abs(px), Math.abs(pz)) > HALF - 120;
        if (edge) {
          writeBasis(carMesh, slot.idx, px, py - 50, pz, vX, vY, vZ, 0, 0, 0);
          slot.live = false;
          continue;
        }
        writeBasis(carMesh, slot.idx, px, py, pz, vX, vY, vZ, 1, 1, L / 16);
        slot.ctr.set(px + vY.x * 2.1, py + vY.y * 2.1, pz + vY.z * 2.1);
        slot.kx[0] = vX.x; slot.kx[1] = vX.y; slot.kx[2] = vX.z;
        slot.ky[0] = vY.x; slot.ky[1] = vY.y; slot.ky[2] = vY.z;
        slot.kz[0] = vZ.x; slot.kz[1] = vZ.y; slot.kz[2] = vZ.z;
        slot.live = !tunnel;
        slot.name = tr.r.name;
        if (!slot.vel) slot.vel = new THREE.Vector3();
        slot.vel.copy(vZ).multiplyScalar(ts.v * ts.dir);
        slot.sunT -= dt;
        if (slot.sunT <= 0) {
          slot.sunT = 0.5 + (slot.idx % 7) * 0.05;
          const sv = terrain.sunVisibility ? terrain.sunVisibility(px, pz) : 1;
          if (Math.abs(sv - slot.sun) > 0.01) { slot.sun = sv; sunA.setX(slot.idx, sv); sunA.needsUpdate = true; }
        }
      }
    }
    carMesh.instanceMatrix.needsUpdate = true;
  }

  let chairAcc = 0;
  const chairSlots = [];
  function updateChairs(T, cam, dt) {
    if (!chairMesh) return;
    chairAcc += dt;
    if (chairAcc < 1 / 40 && chairMesh.count > 0) return;
    chairAcc = 0;
    let n = 0;
    chairNear.length = 0;
    const cap = chairMesh.instanceMatrix.count;
    const R = tier.chairs;
    if (R > 0) {
      for (const lift of lifts) {
        const d = hyp(cam.x - lift.cx, cam.z - lift.cz) - lift.r;
        if (d > R) continue;
        const fr = lift.fr;
        const loop = 2 * lift.L;
        const w = season.infWeights.value;
        const running = w.z > 0.5;
        const base = ((running ? T * lift.speed : 0) + lift.offset) % lift.spacing;
        for (let i = 0; i < lift.count && n < cap; i++) {
          let h = (base + i * lift.spacing) % loop;
          let side = 1;
          if (h > lift.L) { h = loop - h; side = -1; }
          lift.smp.at(h, tmpS);
          const off = side * lift.g2;
          const px = tmpS.x + fr.rx * off, py = tmpS.y, pz = tmpS.z + fr.rz * off;
          if (Math.abs(px - cam.x) > R + 200 || Math.abs(pz - cam.z) > R + 200) continue;
          vZ.set(fr.fx * side, 0, fr.fz * side);
          vX.set(-fr.rx * side, 0, -fr.rz * side);
          vY.set(0, 1, 0);
          writeBasis(chairMesh, n, px, py, pz, vX, vY, vZ, 1, 1, 1);
          if (Math.abs(px - cam.x) < 260 && Math.abs(pz - cam.z) < 260 && Math.abs(py - cam.y) < 260) {
            let cs = chairSlots[chairNear.length];
            if (!cs) { cs = { ctr: new THREE.Vector3(), half: [1.25, 1.6, 0.6], kx: [0, 0, 0], ky: [0, 1, 0], kz: [0, 0, 0], vel: new THREE.Vector3(), name: '', i: 0 }; chairSlots[chairNear.length] = cs; }
            cs.ctr.set(px, py - 1.9, pz);
            cs.kx[0] = vX.x; cs.kx[1] = 0; cs.kx[2] = vX.z;
            cs.kz[0] = vZ.x; cs.kz[1] = 0; cs.kz[2] = vZ.z;
            cs.vel.set(running ? vZ.x * lift.speed : 0, 0, running ? vZ.z * lift.speed : 0);
            cs.name = lift.cw.name;
            cs.i = n;
            cs.live = true;
            chairNear.push(cs);
          }
          n++;
        }
      }
    }
    chairMesh.count = n;
    chairMesh.visible = n > 0;
    if (n) chairMesh.instanceMatrix.needsUpdate = true;
  }

  const stat = { draws: 0, tris: 0, buildMs: 0, ways: 0, updateMs: 0 };
  const camPos = new THREE.Vector3();
  const sizeV = new THREE.Vector2();

  let enabled = true;
  function setVisible(on) {
    enabled = !!on;
    group.visible = enabled;
    if (!enabled) moverList.length = 0;
  }

  function update(dt, ctx) {
    if (!loaded || disposed || !enabled) return;
    const t0 = performance.now();
    const cam = ctx && ctx.camera ? ctx.camera : null;
    const ts1 = ctx && Number.isFinite(ctx.timeScale) ? Math.max(0, Math.min(1, ctx.timeScale)) : 1;
    clock += Math.max(0, Math.min(0.1, dt || 0)) * ts1;
    const f = ctx && ctx.flyer;
    let T = clock;
    if (f) {
      if (f.mode === 'wingsuit' && lastMode === 'ready' && f.time != null) { runFlyer = f; runEpoch = clock - f.time; }
      lastMode = f.mode;
      if (runFlyer && f !== runFlyer && Number.isFinite(f.time)) T = runEpoch + f.time;
    }
    viewClock = T;
    const vdt = Math.max(0, Math.min(0.1, (dt || 0) * ts1));
    if (cam) {
      camPos.copy(cam.position);
      if (ctx.renderer) {
        ctx.renderer.getDrawingBufferSize(sizeV);
        U.uPx.value = (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / Math.max(1, sizeV.y);
      }
    }
    updateCabins(T, vdt);
    updateTrains(T, vdt);
    if (cam) {
      updateChairs(T, camPos, vdt);
      updateMovers();
      updateAudio();
      updateWays(camPos);
      for (const b of bucketList) {
        const dx = Math.max(b.x0 - camPos.x, 0, camPos.x - (b.x0 + b.size));
        const dz = Math.max(b.z0 - camPos.z, 0, camPos.z - (b.z0 + b.size));
        const dy = Math.max(0, b.yLo - camPos.y, camPos.y - b.yHi);
        b.mesh.visible = hyp(dx, dz, dy) < bucketMax(b);
      }
    }
    stat.updateMs = stat.updateMs * 0.9 + (performance.now() - t0) * 0.1;
  }

  function setQuality(q) {
    quality = Math.max(0, Math.min(2, q | 0));
    tier = TIERS[quality];
    U.uFade.value.set(tier.road, Math.max(1, tier.path), tier.rail, 0);
    if (wayTiles) for (const t of wayTiles) if (t.dist > Math.max(tier.road, tier.path)) dropTile(t);
  }

  function stats() {
    let draws = 0, tris = 0;
    group.traverse((o) => {
      if (!o.visible || !(o.isMesh)) return;
      if (o.parent && !o.parent.visible) return;
      draws++;
      const g = o.geometry;
      const n = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      tris += o.isInstancedMesh ? n * o.count : n;
    });
    stat.draws = draws;
    stat.tris = tris;
    stat.ways = wayBuilt;
    stat.colliders = grid ? grid.n : 0;
    return Object.assign({}, stat);
  }

  function dispose() {
    disposed = true;
    scene.remove(group);
    group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of [ribbonMat, railMat, solidMat, cableMat]) m.dispose();
  }

  const cabinOut = [];
  const trainOut = [];
  let towerOut = null;
  function updateAudio() {
    for (let i = 0; i < cabinSlots.length; i++) {
      const s = cabinSlots[i];
      let o = cabinOut[i];
      if (!o) { o = { id: s.line.cw.id, name: s.line.cw.name, side: s.side, x: 0, y: 0, z: 0, speed: 0, centre: new THREE.Vector3(), vel: new THREE.Vector3(), rope: new THREE.Vector3() }; cabinOut[i] = o; }
      o.centre.copy(s.ctr);
      o.rope.copy(s.pos);
      if (s.vel) o.vel.copy(s.vel);
      o.x = s.ctr.x; o.y = s.ctr.y; o.z = s.ctr.z;
      o.speed = s.vel ? s.vel.length() : 0;
    }
    let k = 0;
    for (const tr of trains) {
      const s = tr.cars[0];
      let o = trainOut[k];
      if (!o) { o = { route: tr.r.id, name: tr.r.name, x: 0, y: 0, z: 0, speed: 0, live: true, centre: new THREE.Vector3(), vel: new THREE.Vector3(), dir: [0, 0, 1], cars: tr.cars.length }; trainOut[k] = o; }
      o.centre.copy(s.ctr);
      if (s.vel) o.vel.copy(s.vel);
      o.x = s.ctr.x; o.y = s.ctr.y; o.z = s.ctr.z;
      o.speed = s.vel ? s.vel.length() : 0;
      o.live = s.live;
      o.dir[0] = s.kz[0]; o.dir[1] = s.kz[1]; o.dir[2] = s.kz[2];
      k++;
    }
  }

  function cabinInfo() {
    return cabinOut;
  }

  function trainInfo() {
    return trainOut;
  }

  let clearOut = null;
  function clearings() {
    if (clearOut || !loaded) return clearOut;
    const segs = [];
    const circles = [];
    const tmp = {};
    const corridor = (smp, fr, off, maxAgl, hw) => {
      const step = 10;
      let prev = null;
      for (let h = 0; h <= smp.L; h += step) {
        smp.at(h, tmp);
        const x = tmp.x + fr.rx * off, z = tmp.z + fr.rz * off;
        const low = tmp.y - heightAt(x, z) < maxAgl;
        if (prev && (low || prev.low)) segs.push(prev.x, prev.z, x, z, hw);
        prev = { x, z, low };
      }
    };
    for (const line of lines) {
      for (const side of [-1, 1]) corridor(line.smp, line.fr, side * line.g2, 32, 6);
      for (const sp of line.S) if (sp.role === 'tower') circles.push(sp.x, sp.z, Math.max(2, (sp.top - sp.ground) * 0.085) + 5);
    }
    for (const lift of lifts) for (const side of [-1, 1]) corridor(lift.smp, lift.fr, side * lift.g2, 14, 3.5);
    for (const t of data.tracks) {
      const P = t.p;
      const hw = t.double ? 6.5 : 4.5;
      for (let i = 0; i < P.length / 3 - 1; i++) segs.push(P[i * 3], P[i * 3 + 2], P[i * 3 + 3], P[i * 3 + 5], hw);
    }
    if (wayTiles) {
      for (const tile of wayTiles) {
        for (const poly of tile.polys) {
          if (poly.surf > 2) continue;
          for (let i = 0; i < poly.xs.length - 1; i++) segs.push(poly.xs[i], poly.zs[i], poly.xs[i + 1], poly.zs[i + 1], poly.hw + 1.5);
        }
      }
    }
    for (const pl of data.power) {
      for (let i = 0; i < pl.pylons.length; i++) circles.push(pl.pylons[i][0], pl.pylons[i][2], 6);
    }
    clearOut = { segs: new Float32Array(segs), circles: new Float32Array(circles) };
    return clearOut;
  }

  function towerInfo() {
    if (towerOut) return towerOut;
    towerOut = [];
    for (const line of lines) for (const s of line.S) if (s.role === 'tower') towerOut.push({ x: s.x, y: s.top, z: s.z, ground: s.ground, line: line.cw.id, name: line.cw.name });
    return towerOut;
  }

  {
    const warm = new THREE.Group();
    warm.name = 'infra-warm';
    const rg = new RibbonGeo();
    rg.strip([{ x: 0, y: -9000, z: 0, rx: 1, rz: 0, w: 1, v: 0, nx: 0, ny: 1, nz: 0 }, { x: 0, y: -9000, z: 1, rx: 1, rz: 0, w: 1, v: 1, nx: 0, ny: 1, nz: 0 }], [-1, 1], [0, 1, 0, 0]);
    const sg = new Geo();
    sg.abox(0, -9000, 0, 0.1, 0.1, 0.1, COL.steel, M_PAINT);
    const ig = new Geo();
    ig.abox(0, -9000, 0, 0.1, 0.1, 0.1, COL.white, M_T1);
    const cg = new CableGeo();
    cg.add([[0, -9000, 0], [1, -9000, 0]], 0.02, 0.1);
    const im = instanced(ig.build(), 1);
    group.remove(im);
    for (const m of [new THREE.Mesh(rg.build(), ribbonMat), new THREE.Mesh(rg.build(), railMat), new THREE.Mesh(sg.build(), solidMat), im, new THREE.Mesh(cg.build(), cableMat)]) {
      m.visible = false;
      m.frustumCulled = false;
      warm.add(m);
    }
    group.add(warm);
  }

  const ready = (async () => {
    const [json, bin] = await Promise.all([
      fetch(DATA_URL + 'infra.json').then((r) => { if (!r.ok) throw new Error('infra.json ' + r.status); return r.json(); }),
      fetch(DATA_URL + 'ways.bin').then((r) => { if (!r.ok) throw new Error('ways.bin ' + r.status); return r.arrayBuffer(); })
    ]);
    if (disposed) return false;
    if (terrain.shadeReady && typeof terrain.shadeReady.then === 'function') await Promise.race([terrain.shadeReady.catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
    if (disposed) return false;
    const t0 = performance.now();
    data = json;
    parseWays(bin);
    buildCableways();
    buildRails();
    buildPerrons();
    buildPower();
    buildRoadBridges();
    finalizeBuckets();
    buildColliders();
    buildVehicles();
    merged.road = makeMerged('roads');
    merged.path = makeMerged('paths');
    for (const M of [merged.road, merged.path]) {
      ensureCap(M, 3, 3);
      M.g.setDrawRange(0, 0);
      M.mesh.visible = true;
    }
    stat.buildMs = performance.now() - t0;
    loaded = true;
    return true;
  })().catch((err) => {
    console.warn('infra:', err);
    return false;
  });

  let shadowSys = null;
  function setShadows(sys) {
    if (!sys || typeof sys.addMaskCaster !== 'function' || shadowSys) return false;
    shadowSys = sys;
    const mat = new THREE.ShaderMaterial({
      uniforms: { sunDir: (env && env.sunDir) || { value: new THREE.Vector3(0.52, 0.7, 0.49).normalize() }, wlMaskWin: sys.maskWin || { value: new THREE.Vector4(0, 0, 1, 0) } },
      vertexShader: 'attribute float aBase;\nuniform vec3 sunDir;\nuniform vec4 wlMaskWin;\nvoid main() {\n  vec4 wp = modelMatrix * vec4(position, 1.0);\n  vec2 g = wp.xz - sunDir.xz / max(sunDir.y, 0.05) * max(wp.y - aBase, 0.0);\n  gl_Position = vec4((g - wlMaskWin.xy) / wlMaskWin.z * 2.0 - 1.0, 0.0, 1.0);\n}',
      fragmentShader: 'void main() { gl_FragColor = vec4(0.42, 1.0, 1.0, 1.0); }',
      blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      depthTest: false, depthWrite: false, side: THREE.DoubleSide
    });
    const add = () => {
      let n = 0;
      for (const b of bucketList) {
        if ((b.cls !== 'big' && b.cls !== 'small') || !b.mesh || b.shadowed || !b.mesh.geometry || !b.mesh.geometry.getAttribute('aBase')) continue;
        b.shadowed = true;
        try { sys.addMaskCaster(b.mesh, mat); n++; } catch (e) { console.warn('infra shadows: ' + e.message); }
      }
      return n;
    };
    ready.then(add, () => {});
    add();
    return true;
  }

  return {
    group,
    ready,
    update,
    setShadows,
    setQuality,
    dispose,
    hitTest,
    nearest,
    stats,
    cabins: cabinInfo,
    trains: trainInfo,
    towers: towerInfo,
    clearings,
    colliderPrims: () => (enabled ? prims : []),
    setVisible,
    movers: () => moverList,
    get loaded() { return loaded; },
    get quality() { return quality; },
    get time() { return viewClock; },
    setTime(t) { clock = t; },
    shadowCasters: () => bucketList.filter((b) => b.cls === 'big' || b.cls === 'small').map((b) => b.mesh),
    credit: '©swisstopo swissTLM3D'
  };
}
