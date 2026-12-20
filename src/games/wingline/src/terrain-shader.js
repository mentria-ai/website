import * as THREE from 'three';
import { SEASON_GLSL, seasonUniforms } from './season.js';
import * as WATER from './water.js';
import { SHADOW_GLSL, shadowUniforms } from './shadows.js';
import { createCompressor, compressedArrayTexture } from './perf.js';

const WET_STUB = `
const float wetIce = 0.0;
float waterWet(vec3 wp, vec3 n) { return 0.0; }
`;
const WET_SRC = typeof WATER.WET_GLSL === 'string' && typeof WATER.wetUniforms === 'function' ? WATER.WET_GLSL : WET_STUB;

export const VERT = `
uniform vec2 uvOrigin;
uniform float uvSize;
uniform float uDisp;
uniform float uWallW;
attribute float skirt;
attribute vec3 disp;
attribute vec3 wallN;
attribute float wallW;
attribute vec2 occ;
attribute float morphY;
uniform vec2 morphRange;
varying vec3 vWorld;
varying vec3 vRel;
varying vec2 vUv;
varying float vSkirt;
varying vec4 vWall;
varying float vRecess;
varying vec2 vOcc;
#ifdef FAR
uniform sampler2D farMask;
uniform vec3 farGrid;
float farCell(vec2 c) { return texture2D(farMask, (c + 0.5) / farGrid.z).r; }
#endif
void main() {
  vec3 p = position + disp * uDisp;
  if (morphRange.y > 0.0) p.y = mix(p.y, morphY, smoothstep(morphRange.x, morphRange.y, distance(p, cameraPosition)));
#ifdef FAR
  vec2 g = vec2(p.x + farGrid.x, farGrid.x - p.z) / farGrid.y;
  vec2 lo = floor(g - 0.01), hi = floor(g + 0.01);
  float cov = min(min(farCell(lo), farCell(hi)), min(farCell(vec2(lo.x, hi.y)), farCell(vec2(hi.x, lo.y))));
  if (cov > 0.5) p.y -= 3000.0;
#endif
  vRecess = length(disp) * uDisp;
  vWorld = p;
  vRel = p - cameraPosition;
  vSkirt = skirt;
  vWall = vec4(wallN, wallW * uWallW);
  vOcc = occ * uWallW;
  vUv = (p.xz - uvOrigin) / uvSize;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const LIGHT_GLSL = `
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
#ifdef TS_FOG_RAMP
uniform vec2 fogRamp;
uniform float fogShade;
#endif
vec2 terrainShade(vec3 wp) {
  return texture2D(shadeMap, (wp.xz - worldOrigin) / worldSize).rg;
}
vec3 terrainLightL(vec3 albedo, vec3 n, vec2 s, float ao, float lam) {
  vec3 sky = skyAmbient * (0.6 + 0.4 * n.y);
  vec3 bounce = groundBounce * (0.55 - 0.45 * n.y);
  float aoW = 0.8 - 0.3 * smoothstep(0.5, 0.9, 1.0 - n.y);
  return albedo * (sunColor * lam * s.r * 0.84 + (sky + bounce) * mix(1.0, s.g, aoW) * ao);
}
vec3 terrainRockLight(vec3 albedo, vec3 n, vec2 s, float ao, float lam, float rk) {
  float la = dot(skyAmbient, vec3(0.2126, 0.7152, 0.0722));
  vec3 sky = mix(skyAmbient, vec3(la), 0.3 * rk) * mix(0.6 + 0.4 * n.y, 0.5 + 0.5 * n.y, rk);
  vec3 bounce = groundBounce * mix(0.55 - 0.45 * n.y, 1.3 * (0.62 - 0.38 * n.y), rk);
  float aoW = 0.8 - 0.3 * smoothstep(0.5, 0.9, 1.0 - n.y);
  return albedo * (sunColor * lam * s.r * 0.84 + (sky + bounce) * mix(1.0, s.g, aoW) * ao);
}
vec3 terrainLightV(vec3 albedo, vec3 n, vec2 s, float ao) {
  return terrainLightL(albedo, n, s, ao, max(dot(n, sunDir), 0.0));
}
vec3 terrainLight(vec3 albedo, vec3 n, vec3 wp, float ao) {
  return terrainLightV(albedo, n, terrainShade(wp), ao);
}
vec3 terrainFogS(vec3 col, vec3 wp, float sunVis) {
  vec3 toCam = wp - cameraPosition;
  float d = length(toCam);
  vec3 V = toCam / max(d, 0.001);
  float hc = max(cameraPosition.y - fogHeight, 0.0);
  float hp = max(wp.y - fogHeight, 0.0);
  float kH = 0.00045;
  float dh = hp - hc;
  float fall = abs(dh) > 1.0 ? (exp(-kH * hc) - exp(-kH * hp)) / (kH * dh) : exp(-kH * hc);
#ifdef TS_FOG_RAMP
  float dEff = d * smoothstep(fogRamp.x, fogRamp.y, d);
#else
  float dEff = d;
#endif
  vec3 ext = max(exp(-fogDensity * dEff * fall * vec3(0.8, 1.0, 1.26)), vec3(0.06));
  float glow = pow(max(dot(V, sunDir), 0.0), 6.0);
  vec3 inscat = mix(fogColor, fogColor * 0.65 + sunColor * 0.45, glow * 0.45);
#ifdef TS_FOG_RAMP
  inscat *= mix(fogShade, 1.0, clamp(sunVis, 0.0, 1.0));
#endif
  return col * ext + inscat * (1.0 - ext);
}
vec3 terrainFog(vec3 col, vec3 wp) {
  return terrainFogS(col, wp, 1.0);
}
`;

export const TERRAIN_SNOW_GLSL = `
#ifndef TS_NOISE
uniform sampler2D tsNoiseMap;
uniform sampler2D tsCurvMap;
uniform vec3 tsWorld;
#define TS_NOISE tsNoiseMap
#define TS_CURV tsCurvMap
#define TS_WORLD tsWorld
#endif
float terrainSnowCoarse(vec3 wp, vec3 n, float sunVis, vec4 nA, vec4 nB, vec2 cv) {
  float jitter = (nA.r - 0.5) * 1.4 + (nB.g - 0.5) * 0.6;
  float base = seasonSnow(wp, n, sunVis, jitter);
  return base * clamp(1.0 - cv.x * 0.55 - cv.y * 0.3, 0.62, 1.3);
}
float terrainSnowEdge(float coarse, float hd, vec4 nB) {
  float thin = 1.0 - smoothstep(0.55, 0.95, seasonSnowAmount);
  float x = coarse + hd * 0.8 + (nB.b - 0.5) * 0.36 - (1.0 - seasonSnowAmount) * 0.12;
  return smoothstep(0.36 + thin * 0.14, 0.52 + thin * 0.1, x) * (1.0 - thin * 0.3);
}
float terrainSnowAt(vec3 wp, vec3 n, float sunVis) {
  if (seasonSnowAmount <= 0.0) return 0.0;
  vec4 cvm = texture(TS_CURV, (wp.xz - TS_WORLD.xy) / TS_WORLD.z);
  vec4 nA = vec4(cvm.ba, 1.0 - cvm.ab);
  vec4 nB = texture(TS_NOISE, wp.xz * 0.021 + vec2(0.11, 0.53));
  vec2 cv = cvm.rg * 2.0 - 1.0;
  float en = (texture(TS_NOISE, wp.xz * 0.11 + vec2(0.7, 0.3)).r - 0.5) * 0.22;
  return terrainSnowEdge(terrainSnowCoarse(wp, n, sunVis, nA, nB, cv), en, nB);
}
`;

export const TERRAIN_GROUND_GLSL = `
void terrainClassify(vec3 photoLinear, float smoothness, out float veg, out float forest, out float meadow, out float lightCrown) {
  vec3 c = sqrt(max(photoLinear, vec3(0.0)));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  veg = smoothstep(-0.005, 0.045, c.g - max(c.r, c.b * 1.04));
  forest = veg * (1.0 - smoothstep(0.17, 0.26, l)) * (1.0 - clamp(smoothness, 0.0, 1.0));
  meadow = veg - forest;
  lightCrown = forest * smoothstep(0.12, 0.16, l) * step(c.b, c.r);
}
vec3 terrainGroundAlbedo(vec3 a, float meadow, float forest, float lightCrown) {
  float fresh = clamp((seasonGreen - 0.75) * 4.0, 0.0, 1.0);
  float l = dot(a, vec3(0.2126, 0.7152, 0.0722));
  float au = clamp(seasonAutumn, 0.0, 1.0);
  vec3 mf = a * mix(vec3(1.16, 1.05, 0.68), vec3(1.04, 1.0, 0.94), au);
  mf *= l / max(dot(mf, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  mf = mix(mf, seasonRecolor(a, vec3(0.3, 0.42, 0.11)), 0.35 * (1.0 - au)) * 1.2;
  vec3 ff = seasonRecolor(a, vec3(0.14, 0.18, 0.085)) * 0.8;
  a = mix(a, mf, meadow * (0.75 + 0.25 * fresh));
  a = mix(a, ff, (forest - lightCrown * 0.6) * 0.65);
  float floorL = mix(0.045, 0.07, meadow) * (1.0 - forest * 0.6);
  return a * max(1.0, floorL / max(dot(a, vec3(0.2126, 0.7152, 0.0722)), 1e-4));
}
`;

export const FRAG = LIGHT_GLSL + SEASON_GLSL + TERRAIN_GROUND_GLSL + `
uniform sampler2D map;
uniform sampler2D nmap;
uniform sampler2D relief;
uniform sampler2D rockMacroC;
uniform sampler2D rockMacroN;
uniform sampler2D rockLedgeC;
uniform sampler2D rockLedgeN;
uniform sampler2D rockCloseC;
uniform sampler2D rockCloseN;
uniform sampler2D noiseMap;
uniform sampler2D curvMap;
uniform sampler2D meadowMask;
uniform sampler2DArray groundC;
uniform sampler2DArray groundN;
uniform vec4 groundMean[7];
uniform float groundChroma[7];
uniform float groundGain[7];
uniform float patchOn;
uniform float wetNear;
uniform vec3 exitPt;
#ifdef SUN_SHADOW
${SHADOW_GLSL}
#elif defined(CLOUD_SHADOW)
uniform sampler2D cloudShadow;
uniform float cloudShadowAmt;
#endif
uniform vec4 groundTile;
uniform vec2 groundTile2;
uniform vec2 groundRange;
uniform vec4 rockScale;
uniform vec3 limeGrey;
uniform vec3 limeWarm;
uniform vec3 limeStreak;
uniform float reliefOn;
uniform float nCount;
uniform float nTex;
uniform float detailGain;
uniform float uvSize;
varying vec3 vWorld;
varying vec3 vRel;
varying vec2 vUv;
varying float vSkirt;
varying vec4 vWall;
varying float vRecess;
varying vec2 vOcc;
#define TS_NOISE noiseMap
#define TS_CURV curvMap
#define TS_WORLD vec3(worldOrigin, worldSize)
` + TERRAIN_SNOW_GLSL + WET_SRC + `
#ifdef TS_FAR
#define TS_MID 1
#endif
#if defined(TS_MID) && (QUALITY < 2 || defined(TS_FAR))
#define TS_NOGN 1
#endif
const mat2 RL = mat2(0.9903, 0.1392, -0.1392, 0.9903);
const mat2 RC = mat2(0.8660, -0.5, 0.5, 0.8660);
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
float p4(float x) { x *= x; return x * x; }
vec3 nDec(vec4 t) { vec2 xz = t.rg * 2.0 - 1.0; return normalize(vec3(xz.x, sqrt(max(1.0 - dot(xz, xz), 0.0025)), xz.y)); }
vec3 terrainSurfaceLight(vec3 albedo, vec3 n, vec2 s, float ao, float lam, float rk, float snow) {
  float la = dot(skyAmbient, vec3(0.2126, 0.7152, 0.0722));
  vec3 sky = mix(skyAmbient, vec3(la), 0.3 * rk) * mix(0.6 + 0.4 * n.y, 0.5 + 0.5 * n.y, rk);
  vec3 bounce = groundBounce * mix(0.55 - 0.45 * n.y, 1.3 * (0.62 - 0.38 * n.y), rk) * (1.0 - 0.85 * snow);
  float aoW = 0.8 - 0.3 * smoothstep(0.5, 0.9, 1.0 - n.y);
  return albedo * (sunColor * lam * s.r * 0.84 + (sky + bounce) * mix(1.0, s.g, aoW) * ao);
}
vec3 hash32(vec2 p) {
  uvec2 q = uvec2(ivec2(p) + 1048576);
  uint h = (q.x * 1597334677u) ^ (q.y * 3812015801u);
  h = (h ^ (h >> 16u)) * 0x45d9f3bu;
  h = (h ^ (h >> 16u)) * 0x45d9f3bu;
  h ^= h >> 16u;
  uvec3 r = uvec3(h, h * 16807u, h * 48271u) >> uvec3(8u);
  return vec3(r & uvec3(0xffffu)) / 65535.0;
}
vec4 gTex(float layer, vec2 uv, out vec2 gn) {
  vec3 c = texture(groundC, vec3(uv, layer)).rgb;
  vec3 t = texture(groundN, vec3(uv, layer)).rgb;
  int li = int(layer + 0.5);
  vec4 m = groundMean[li];
  gn = t.rg * 2.0 - 1.0;
  vec3 rel = mix(vec3(dot(c, LUMA) / max(dot(m.rgb, LUMA), 1e-4)), c / max(m.rgb, vec3(1e-4)), groundChroma[li]);
  return vec4(1.0 + (rel - 1.0) * groundGain[li], t.b - m.a + 0.5);
}
vec3 gPerturb(vec2 g, float side, vec3 an, vec3 n) {
  return side > 0.5 ? (an.x > an.z ? vec3(0.0, g.y, g.x * sign(n.x)) : vec3(-g.x * sign(n.z), g.y, 0.0)) : vec3(g.x, 0.0, g.y);
}
float rockBeds(float yy, float fw, out float under) {
  float bi = floor(yy * (1.0 / 58.0));
  float h0 = fract(bi * 0.6180339 + 0.13), h1 = fract(bi * 0.7548777 + 0.41), h2 = fract(bi * 0.5698403 + 0.77);
  float th = mix(2.4, 6.0, h2);
  float t = yy - (bi + 0.25 + 0.5 * h0) * 58.0;
  float tw = max(th, fw);
  float k = step(0.42, h1) * th / tw;
  under = (smoothstep(-tw * 4.0, -tw * 0.6, t) - smoothstep(-tw * 0.6, 0.0, t)) * k;
  return (1.0 - smoothstep(0.0, tw, abs(t - th * 0.5))) * k;
}
vec4 rockLayer(vec2 uv, vec2 wp, vec2 sunT, vec3 vt, float nearW, float flow, out vec2 pn, out float occ, float midW, out float stk, float stkW) {
  vec4 nz = texture2D(noiseMap, uv * vec2(0.0083, 0.0071) + 0.13);
  vec2 um = uv * rockScale.x + vec2(wp.x * 2.2, wp.y * 1.4);
  vec2 ul = RL * uv * rockScale.y + vec2(0.31, 0.57) + wp.yx * 1.3;
  vec3 cM = texture2D(rockMacroC, um).rgb;
  vec3 cL = texture2D(rockLedgeC, ul).rgb;
#if QUALITY > 0
  vec3 nM = texture2D(rockMacroN, um).rgb;
#else
  vec3 nM = vec3(0.5, 0.5, clamp(dot(cM, vec3(0.8)), 0.0, 1.0));
#endif
#if QUALITY > 1
  vec3 nL = texture2D(rockLedgeN, ul).rgb;
#else
  vec3 nL = vec3(0.5, 0.5, clamp(dot(cL, vec3(0.8)), 0.0, 1.0));
#endif
  float bl = smoothstep(0.42, 0.58, nz.g + (nL.b - nM.b) * 0.35);
  occ = 1.0;
#if QUALITY > 1
  if (nearW > 0.02) {
    vec2 st = sunT * rockScale.x;
    float h0 = nM.b;
    float h1 = texture2D(rockMacroN, um + st * 0.25).b;
    float h2 = texture2D(rockMacroN, um + st * 0.7).b;
    occ = 1.0 - clamp(max((h1 - h0) * 6.0 - 0.15, (h2 - h0) * 3.0 - 0.15), 0.0, 1.0) * 0.7 * nearW * (1.0 - bl * 0.5);
  }
#endif
  vec3 c = mix(cM, cL, bl) * (1.0 / 0.214);
  float h = mix(nM.b, nL.b, bl);
  pn = mix(nM.rg * 2.0 - 1.0, (nL.rg * 2.0 - 1.0) * RL, bl);
#if QUALITY > 0
  if (nearW > 0.02) {
    vec2 uc = RC * uv * rockScale.z + vec2(0.17, 0.43) + (nz.ba - 0.5) * 0.7 + (vec2(nM.b, cL.g * 2.2) - 0.5) * vec2(0.34, 0.26);
    vec3 cC = texture2D(rockCloseC, uc).rgb * (1.0 / 0.214);
    vec3 nC = texture2D(rockCloseN, uc).rgb;
    c *= mix(vec3(1.0), cC * cC * 0.88, nearW * 0.7);
    pn += ((nC.rg * 2.0 - 1.0) * RC) * nearW * 0.85;
    h = mix(h, h * 0.6 + nC.b * 0.4, nearW);
  }
#endif
  float lc = dot(c, LUMA);
  c = mix(vec3(lc), c, 0.35);
  c = mix(vec3(1.0), c, 0.8);
  vec4 sn = texture2D(noiseMap, vec2(uv.x * 0.0237 + (nz.b - 0.5) * 0.2 + (nz.g - 0.5) * 0.1, uv.y * 0.0021) + 0.41);
  float seg = mix(0.3, 1.0, smoothstep(0.34, 0.6, sn.g + (nz.r - 0.5) * 0.3));
  float streak = clamp((smoothstep(0.6, 0.86, sn.b) * (0.6 + 0.4 * flow) + smoothstep(0.74, 0.92, sn.a) * (0.25 + 0.25 * flow) * smoothstep(0.35, 0.6, nz.b)) * seg, 0.0, 1.0) * stkW;
  if (midW > 0.01) {
    vec4 tn = texture2D(noiseMap, uv * vec2(0.12, 0.0072) + vec2(0.37, 0.71));
    streak = max(streak, smoothstep(0.63, 0.77, tn.r) * smoothstep(0.4, 0.6, tn.b + (nz.b - 0.5) * 0.4) * midW * (0.55 + 0.45 * flow) * stkW);
  }
  stk = streak;
  vec3 base = mix(limeGrey, limeWarm, smoothstep(0.42, 0.82, nz.r)) * (0.88 + 0.24 * nz.a);
  base *= mix(vec3(1.0), limeStreak, streak);
  float jt = 0.0;
  if (midW > 0.01) {
    jt = max((1.0 - smoothstep(0.0, 0.009, abs(sn.r - 0.47))) * 0.7 * seg, 1.0 - smoothstep(0.0, 0.007, abs(sn.r - 0.53)));
    jt *= midW * midW * smoothstep(0.3, 0.55, nz.g + 0.15) * stkW;
    jt *= 0.75 * smoothstep(0.42, 0.68, sn.g * 0.55 + nz.b * 0.45);
    base *= 1.0 - jt * 0.45;
  }
  return vec4(base * c, max(h * (1.0 - streak * 0.3) - jt * 0.3, 0.0));
}
void main() {
  vec3 toCam = vRel;
  float d = length(toCam);
  vec3 V = toCam / max(d, 0.001);
#ifdef TS_FLAT
  gl_FragColor = vec4(vec3(0.3) * (0.5 + 0.5 * fract(d * 0.01)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  return;
#endif
  vec2 nuv = (vUv * (nCount - 1.0) + 0.5) / nTex;
  vec4 nt = texture2D(nmap, nuv);
  vec3 n = nDec(nt);
  float wallTop = step(0.5, vWall.w) * (1.0 - smoothstep(0.5, 0.62, n.y));
  if (vWall.w > 0.004) n = normalize(mix(n, normalize(vWall.xyz + vec3(0.0, 0.0001, 0.0)), clamp(vWall.w, 0.0, 1.0)));
  vec3 dpx = dFdx(vRel);
  vec3 dpy = dFdy(vRel);
  vec3 ng = normalize(cross(dpx, dpy));
  if (vSkirt > 0.01) {
    vec3 hz = normalize(vec3(ng.x, 0.0, ng.z) + vec3(0.0001));
    if (dot(hz, V) > 0.0) hz = -hz;
    n = normalize(hz + vec3(0.0, 0.05, 0.0));
  }
  float cavity = nt.b * 2.0 - 1.0;
  float slope = 1.0 - n.y;
  float steep = smoothstep(0.42, 0.78, slope);
  float cw = smoothstep(0.52, 0.9, slope);
  vec2 puv = vec2(vUv.x, 1.0 - vUv.y);
  vec3 photo = texture2D(map, puv).rgb;
#if QUALITY > 0
  vec3 soft = d < 1500.0 ? texture2D(map, puv, 2.2).rgb : photo;
#ifdef TS_FAR
  float smoothP = 0.0;
#else
  float smoothP = (1.0 - smoothstep(0.018, 0.05, length(sqrt(max(photo, vec3(0.0))) - sqrt(max(soft, vec3(0.0)))))) * (1.0 - smoothstep(120.0, 350.0, d));
#endif
  photo = mix(photo, soft, steep * 0.6);
  vec3 photoC = photo;
#ifndef TS_MID
  float kc = 1.0 - smoothstep(60.0, 150.0, d);
  if (kc > 0.01) {
    vec2 po = vec2(2.4, 1.4) / uvSize;
    photoC = mix(photo, (texture2D(map, puv + po, 4.0).rgb + texture2D(map, puv - po, 4.0).rgb + soft) / 3.0, kc);
  }
#endif
#else
  float smoothP = 0.0;
  vec3 photoC = photo;
#ifndef TS_MID
  float kc0 = 1.0 - smoothstep(60.0, 150.0, d);
  if (kc0 > 0.01) {
    vec2 po0 = vec2(2.4, 1.4) / uvSize;
    photoC = mix(photo, (texture2D(map, puv + po0, 4.0).rgb + texture2D(map, puv - po0, 4.0).rgb + photo) / 3.0, kc0);
  }
#endif
#endif
  vec3 c = sqrt(max(photoC, vec3(0.0)));
  float lum = dot(c, LUMA);
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float sat = (mx - mn) / (mx + 0.03);
  float veg, forest, meadow, lightCrown;
  terrainClassify(photoC, smoothP, veg, forest, meadow, lightCrown);
  float snowP = smoothstep(0.64, 0.8, lum) * (1.0 - smoothstep(0.1, 0.24, sat)) * smoothstep(1900.0, 2300.0, vWorld.y) * (1.0 - smoothstep(0.35, 0.55, slope));
  snowP = max(snowP, smoothstep(0.46, 0.66, lum) * (1.0 - smoothstep(0.12, 0.26, sat)) * smoothstep(2550.0, 2850.0, vWorld.y) * (1.0 - smoothstep(0.45, 0.66, slope)));
  float rocky = max(1.0 - veg - snowP, 0.0);
  float steepN = 0.0;
#if QUALITY > 0 && !defined(TS_FAR)
  steepN = smoothstep(0.38, 0.5, slope) * (1.0 - smoothstep(150.0, 250.0, d));
  float pf = max(steepN, (1.0 - smoothstep(40.0, 90.0, d)) * 0.8);
  if (pf > 0.01) {
    float lb = dot(photoC, LUMA);
    vec3 pc = mix(photo, photoC, pf);
    float lp = dot(pc, LUMA);
    photo = lp < 0.75 * lb ? pc * (0.75 * lb / max(lp, 1e-4)) : pc;
  }
#endif
  vec2 suv = (vWorld.xz - worldOrigin) / worldSize;
  vec2 shade = texture2D(shadeMap, suv).rg;
  if (cw > 0.001) shade = mix(shade, texture2D(shadeMap, suv, 3.5).rg, cw);
  vec4 cvm = texture2D(curvMap, suv);
  vec2 cv = cvm.rg * 2.0 - 1.0;
  vec4 nA = vec4(cvm.ba, 1.0 - cvm.ab);
  vec3 an = abs(n);
  float sideP = step(0.5, smoothstep(0.5, 0.8, slope + (nA.r - 0.5) * 0.18));
  vec2 sideUv = an.x > an.z ? vec2(vWorld.z * sign(n.x), vWorld.y) : vec2(-vWorld.x * sign(n.z), vWorld.y);
  vec4 nB = texture2D(noiseMap, mix(vWorld.xz, sideUv * vec2(1.0, 0.6), sideP) * 0.021 + vec2(0.11, 0.53));
  float driftH = nB.a * 0.28 + nB.b * 0.4;
  float drW = 0.0;
#if QUALITY > 0 && !defined(TS_MID)
  if (seasonSnowAmount > 0.01) {
    drW = texture2D(noiseMap, mat2(0.8, 0.6, -0.6, 0.8) * vWorld.xz * vec2(0.0055, 0.017) + vec2(0.31, 0.77)).g;
    driftH += drW * 0.55;
  }
#endif
  float dhx = dFdx(driftH);
  float dhy = dFdy(driftH);
  float flow = seasonWaterFlow / 0.7;
  float wet = clamp((seasonWetness - 0.15) / 0.5, 0.0, 1.0);
  float fresh = clamp((seasonGreen - 0.75) * 4.0, 0.0, 1.0);
#ifdef TS_NO_SEASON
  bool seasonOn = false;
#else
  bool seasonOn = seasonAutumn + fresh + seasonSnowAmount + seasonFrost > 0.001;
#endif
  float gNear = (1.0 - smoothstep(groundRange.x * 0.45, groundRange.x, d)) * groundRange.y;
  float hd = 0.0;
  vec3 dn = vec3(0.0);
  vec3 albedo = photo;
  albedo.b = mix(albedo.b, min(albedo.b, albedo.g * 1.02), smoothstep(0.25, 0.45, slope));
  if (veg > 0.004) albedo = terrainGroundAlbedo(albedo, meadow, forest, lightCrown);
  else albedo *= max(1.0, 0.04 / max(dot(albedo, LUMA), 1e-4));
#ifdef TS_FAR
  float liftN = 0.0;
#else
  float floorNear = (1.0 - smoothstep(160.0, 420.0, d)) * forest * (1.0 - lightCrown * 0.5);
  if (floorNear > 0.004) albedo = mix(albedo, vec3(0.085, 0.06, 0.038) * (0.85 + 0.3 * nB.r), floorNear * 0.75);
  float liftN = 1.0 - smoothstep(150.0, 450.0, d);
#endif
  float la0 = dot(albedo, LUMA);
  float lfl = mix(0.04, mix(0.1, 0.075, forest), liftN);
  if (la0 < lfl) {
    vec3 tgt = mix(vec3(0.135, 0.12, 0.1), vec3(0.1, 0.13, 0.05), meadow);
    albedo = mix(albedo * (lfl / max(la0, 1e-4)), tgt * (lfl / dot(tgt, LUMA)), (1.0 - la0 / lfl) * 0.6);
  }
  float pin = exitPt.z * (1.0 - smoothstep(14.0, 30.0, length(vWorld.xz - exitPt.xy) + (nB.g - 0.5) * 8.0));
  if (pin > 0.004) {
    vec3 tg = mix(vec3(0.27, 0.25, 0.215), vec3(0.08, 0.105, 0.04), smoothstep(0.05, 0.35, veg)) * (0.85 + 0.3 * nB.r);
    float tl = dot(tg, LUMA);
    float la1 = dot(albedo, LUMA);
    if (la1 < tl) albedo = mix(albedo, tg, pin * (1.0 - la1 / tl));
  }
  float slopeR = slope;
  if (d < 700.0 && slope > 0.12 && slope < 0.62) {
    float slopeS = 1.0 - nDec(texture2D(nmap, nuv, 2.5)).y;
    slopeR = mix(slope, slopeS, 0.55) + (nB.r - 0.5) * 0.14;
  }
  float rk = max(smoothstep(0.3, 0.46, slopeR) * (1.0 - veg * (1.0 - smoothstep(0.56, 0.76, slopeR))), max(max(smoothstep(0.62, 0.8, 1.0 - abs(mix(ng.y, n.y, clamp(vWall.w, 0.0, 1.0)))), wallTop), step(0.01, vSkirt)));
  float slab = rocky * smoothstep(0.16, 0.28, slopeR + (nB.a - 0.5) * 0.12) * smoothstep(-0.12, 0.08, cv.y + patchOn * 0.2);
  rk = max(rk, max(slab, pin * (1.0 - smoothstep(0.05, 0.3, veg)) * 0.9));
  float rockAo = 1.0;
  float microOcc = 1.0;
  float gloss = 0.0;
  float ledgeM = 0.0;
  vec2 wUv = mix(vWorld.xz, sideUv, sideP) + (nB.rg - 0.5) * 1.7;
  float gk = 1.0 - rk;
  float fieldF = (1.0 - smoothstep(0.08, 0.2, slope)) * (1.0 - smoothstep(1250.0, 1450.0, vWorld.y)) * (1.0 - patchOn);
  float warmT = smoothstep(0.005, 0.045, c.r - c.b) * (1.0 - smoothstep(0.42, 0.56, lum));
  float hayW = rocky * gk * fieldF * warmT;
#if QUALITY > 0 && !defined(TS_NO_GROUND) && !defined(TS_NOGN)
  if (gNear > 0.003) {
    float dirtT = smoothstep(0.03, 0.1, c.r - c.b) * (1.0 - smoothstep(0.5, 0.7, lum));
    float worn = meadow * gk * patchOn * smoothstep(0.2, 0.55, cavity + (nB.b - 0.5) * 0.3);
    float wM = meadow * gk - worn;
    float wF = forest * gk;
    float wS = rocky * gk * (1.0 - dirtT) + worn * 0.4;
    float wD = rocky * gk * dirtT + worn * 0.6;
    float fieldK = fieldF * warmT;
    float wY = (wS + wD) * fieldK;
    wS *= 1.0 - fieldK;
    wD *= 1.0 - fieldK;
    float w2nd = max(min(max(wM, wF), max(wS, max(wD, wY))), max(min(wM, wF), min(wS, max(wD, wY))));
    wM *= step(w2nd, wM); wF *= step(w2nd, wF); wS *= step(w2nd, wS); wD *= step(w2nd, wD); wY *= step(w2nd, wY);
    albedo = mix(albedo, vec3(0.2, 0.165, 0.12), worn * 0.65);
    float mL = seasonAutumn > 0.5 ? 5.0 : 0.0;
    vec4 acc = vec4(0.0);
    vec2 accN = vec2(0.0);
    float ws = 0.0;
    vec2 gn;
    vec4 s;
    float k;
    if (wM > 0.02) { s = gTex(mL, wUv * groundTile.x, gn); k = wM * p4(0.45 + s.a); acc += s * k; accN += gn * k; ws += k; }
    if (wF > 0.02) { s = gTex(1.0, wUv * groundTile.y, gn); k = wF * p4(0.45 + s.a); acc += s * k; accN += gn * k; ws += k; }
    if (wS > 0.02) { s = gTex(2.0, wUv * groundTile.z, gn); k = wS * p4(0.45 + s.a); acc += s * k; accN += gn * k; ws += k; }
    if (wD > 0.02) { s = gTex(3.0, wUv * groundTile.w, gn); k = wD * p4(0.45 + s.a); acc += s * k; accN += gn * k; ws += k; }
    if (wY > 0.02) { s = gTex(5.0, wUv * groundTile2.y, gn); k = wY * p4(0.45 + s.a); acc += s * k; accN += gn * k; ws += k; }
    if (ws > 0.0) {
      acc /= ws;
      accN /= ws;
      float gsh = (wM + wY) / max(wM + wF + wS + wD + wY, 1e-3);
      float farG = smoothstep(25.0, 70.0, d) * gsh;
      acc.rgb = 1.0 + (acc.rgb - 1.0) * (1.0 - 0.25 * farG);
      accN *= 1.0 - 0.65 * smoothstep(10.0, 40.0, d) * gsh;
      acc.a = 0.5 + (acc.a - 0.5) * (1.0 - 0.4 * farG);
      float gw = gNear * smoothstep(0.0, 0.3, wM + wF + wS + wD + wY);
      albedo *= mix(vec3(1.0), clamp(acc.rgb, vec3(0.2), vec3(2.6)), gw * 0.9);
      dn += gPerturb(accN * gw, sideP, an, n);
      hd = (acc.a - 0.5) * gw;
    }
  }
#endif
  float crevS = 1.0;
  float stkR = 0.0;
  if (rk > 0.001) {
    float wy = smoothstep(0.62, 0.84, n.y);
    vec3 gNy = vec3(0.0);
    vec2 w2 = abs(n.xz) + 0.001;
    w2 *= w2;
    w2 *= w2 * w2;
    w2 /= (w2.x + w2.y);
    w2 = max(w2 - mix(0.06, 0.2, smoothstep(90.0, 160.0, d)), 0.0);
    w2 /= (w2.x + w2.y);
#ifdef TS_FAR
    w2 = vec2(step(w2.y, w2.x), step(w2.x, w2.y));
    wy = step(0.5, wy);
#endif
#ifdef TS_MID
    float nearW = 0.0;
#else
    float nearW = 1.0 - smoothstep(rockScale.w * mix(0.45, 0.7, patchOn), rockScale.w * mix(1.0, 1.3, patchOn), d);
#endif
    vec4 rx = vec4(0.0);
    vec4 rz = vec4(0.0);
    vec2 px = vec2(0.0);
    vec2 pz = vec2(0.0);
    float ox = 1.0;
    float oz = 1.0;
    vec2 wpw = cvm.ba - 0.5;
    float farR = smoothstep(1800.0, 2600.0, d);
    float sx = 0.0;
    float sz = 0.0;
#if QUALITY > 0 && !defined(TS_FAR)
    float midW = 1.0 - smoothstep(220.0, 360.0, d);
#else
    float midW = 0.0;
#endif
    float nearC = 1.0 - smoothstep(200.0, 700.0, d);
    vec4 r = vec4(mix(limeGrey, limeWarm, 0.45 + 0.3 * (nA.r - 0.5)) * mix(1.0, 0.86, 0.25 + 0.2 * flow), 0.5);
    if (farR < 0.999) {
      if (wy < 0.99) {
        float vert = 1.0 - smoothstep(0.28, 0.52, n.y);
        if (w2.x > 0.0) rx = rockLayer(vec2(vWorld.z, vWorld.y), wpw, vec2(sunDir.z, sunDir.y), vec3(V.z, V.y, V.x * sign(n.x)), nearW, flow, px, ox, midW, sx, vert);
        if (w2.y > 0.0) rz = rockLayer(vec2(vWorld.x, vWorld.y), wpw, vec2(sunDir.x, sunDir.y), vec3(V.x, V.y, V.z * sign(n.z)), nearW, flow, pz, oz, midW, sz, vert);
      }
      vec4 rxz = rx * w2.x + rz * w2.y;
      float sxz = sx * w2.x + sz * w2.y;
      if (wy > 0.01) {
        vec2 py;
        float oy, sy;
        vec4 ry = rockLayer(vWorld.xz, wpw, sunDir.xz, vec3(V.x, V.z, V.y), nearW, flow, py, oy, midW, sy, 0.0);
        rxz = mix(rxz, ry, wy);
        sxz *= 1.0 - wy;
        ox = mix(ox, oy, wy); oz = mix(oz, oy, wy);
        gNy = vec3(py.x, 0.0, py.y) * wy;
      }
      r = mix(rxz, r, farR);
      stkR = sxz * (1.0 - farR);
      px *= 1.0 - farR;
      pz *= 1.0 - farR;
    }
    microOcc = mix(1.0, ox * w2.x + oz * w2.y, rk);
    vec3 gN = (w2.x * vec3(0.0, px.y, px.x) + w2.y * vec3(pz.x, pz.y, 0.0)) * (1.0 - wy) + gNy * (1.0 - farR);
    float texM = uvSize / float(textureSize(map, 0).x);
    vec3 pl = d < 1500.0 ? textureLod(map, puv, max(log2(4.0 / texM), 0.0)).rgb : photo;
    vec3 pr = textureLod(map, puv, max(log2(56.0 / texM), 0.0)).rgb;
    float tone = clamp(dot(pl, LUMA) / max(dot(pr, LUMA), 0.01), 0.72, 1.32);
    vec3 cl = sqrt(max(pl, vec3(0.0)));
    float vegL = smoothstep(0.0, 0.05, cl.g - max(cl.r, cl.b * 1.04));
    vec3 rock = r.rgb * mix(1.0, tone, 0.6 * (1.0 - smoothstep(0.42, 0.55, slope)) * (1.0 - nearW * 0.6) * (1.0 - steepN * 0.8));
    float bed = 0.0, bedU = 0.0;
    float bedK = smoothstep(0.42, 0.62, slope) * smoothstep(90.0, 260.0, d);
    if (bedK > 0.01) {
      bed = rockBeds(vWorld.y + (nA.g - 0.5) * 34.0 + dot(vWorld.xz, vec2(0.021, 0.028)), d * 0.0012, bedU) * bedK * smoothstep(0.3, 0.55, nB.a);
      bedU *= bedK;
      rock *= (1.0 + 0.3 * bed) * (1.0 - 0.4 * bedU);
    }
#if QUALITY > 0 && !defined(TS_FAR)
    float sK = smoothstep(0.1, 0.28, slope) * (1.0 - smoothstep(260.0, 430.0, d));
    if (sK > 0.01) {
      float yy = vWorld.y + (nA.g - 0.5) * 9.0 + (texture2D(noiseMap, vWorld.xz * 0.0021 + 0.61).r - 0.5) * 7.0 + dot(vWorld.xz, vec2(0.012, -0.009));
      float fy = fwidth(yy);
      float iA = floor(yy * 0.303), tA = fract(yy * 0.303);
      float hA = fract(sin(iA * 12.9898 + 4.1) * 43758.5453);
      float iB = floor(yy * 0.82), hB = fract(sin(iB * 7.233 + 1.7) * 24634.6345);
      float aa = 1.0 - smoothstep(0.08, 0.2, fy * 0.303);
      float seam = 1.0 - smoothstep(0.0, max(0.05, fy * 0.45), min(tA, 1.0 - tA));
      float sub = 1.0 - smoothstep(0.0, max(0.06, fy * 1.2), min(fract(yy * 0.82), 1.0 - fract(yy * 0.82)));
      float hc = an.x > an.z ? vWorld.z : vWorld.x;
      float jx = fract((hc + hA * 37.0) / mix(2.6, 6.5, hA));
      float joint = (1.0 - smoothstep(0.0, max(0.035, fwidth(hc) * 0.35), min(jx, 1.0 - jx))) * smoothstep(0.42, 0.7, slope) * step(0.35, hB);
      float sk = sK * aa;
      rock *= (1.0 + ((hA - 0.5) * 0.24 + (hB - 0.5) * 0.1) * sk) * (1.0 - (0.34 * seam + 0.1 * sub + 0.26 * joint) * sk);
    }
#endif
    float crev = smoothstep(0.05, 0.42, r.a);
    rock *= mix(mix(0.82, 0.64, nearC), 1.03, crev);
    rock *= mix(1.0, 0.86 * mix(0.55, 1.04, smoothstep(0.18, 0.78, r.a)), nearC);
    crevS = mix(1.0, crev, nearC);
    float gully = (1.0 - smoothstep(-0.4, 0.02, cavity + cv.x * 0.25)) * smoothstep(0.35, 0.65, nB.b + 0.2) * (1.0 - 0.6 * smoothstep(0.5, 0.7, slope) * smoothstep(300.0, 900.0, d));
    rock *= mix(1.0, 0.55, gully * (0.3 + 0.45 * flow) * (1.0 - steep * 0.2));
    vec2 wuv = an.x > an.z ? vWorld.zy : vWorld.xy;
    float north = smoothstep(-0.15, 0.55, -n.z) * (0.55 + 0.45 * (1.0 - shade.r));
#if QUALITY > 0 && !defined(TS_NOGN)
    if (stkR > 0.05 && gNear > 0.003) {
      vec2 wgn;
      vec4 wt = gTex(6.0, wuv * vec2(0.33, 0.2) + vec2(nB.g * 0.5, 0.0), wgn);
      float wk = stkR * gNear;
      rock *= mix(vec3(1.0), clamp(wt.rgb, vec3(0.6), vec3(1.6)), wk * 0.85);
      gN += (an.x > an.z ? vec3(0.0, wgn.y, wgn.x) : vec3(wgn.x, wgn.y, 0.0)) * wk * 0.5;
    }
#endif
#if QUALITY > 0 && !defined(TS_NO_ROCKX)
    vec4 nl = vec4(0.5);
    if (d < 1100.0) {
      nl = texture2D(noiseMap, wuv * vec2(0.043, 0.031) + vec2(0.29, 0.83));
      float crust = smoothstep(0.56, 0.7, nl.r + (r.a - 0.5) * 0.25) * north * (1.0 - smoothstep(700.0, 1100.0, d));
      rock = mix(rock, vec3(0.085, 0.087, 0.078) * (0.8 + 0.5 * r.a), crust * 0.5);
    }
#ifndef TS_MID
    float lf = 1.0 - smoothstep(12.0, 25.0, d);
    if (lf > 0.01) {
      float dry = shade.r * (1.0 - north) * (1.0 - gully) * (1.0 - stkR) * smoothstep(0.45, 0.62, nl.b) * lf;
      vec2 cp = wuv * 12.0;
      vec3 hh = hash32(floor(cp));
      float rd = length(fract(cp) - 0.25 - hh.xy * 0.5);
      float dotM = step(0.62, hh.z) * (1.0 - smoothstep(0.08 + 0.16 * hh.x, 0.12 + 0.18 * hh.x, rd)) * dry;
      vec3 lc = mix(vec3(0.51, 0.26, 0.045), vec3(0.38, 0.4, 0.3), step(0.5, hh.y));
      rock = mix(rock, lc * (0.8 + 0.4 * hh.x), dotM * 0.6);
    }
#endif
#endif
    float ochN = nB.a;
#if QUALITY > 0 && !defined(TS_NO_ROCKX)
    ochN = mix(nB.a, nl.g, 0.5);
#endif
    rock *= mix(vec3(1.0), vec3(1.06, 0.97, 0.86), smoothstep(0.52, 0.64, ochN) * (1.0 - north * 0.8) * (1.0 - gully) * (1.0 - stkR));
    vec3 nFine = normalize(n + gN);
    float ledgeUp = mix(smoothstep(0.5, 0.62, nFine.y), 1.0, 1.0 - smoothstep(0.36, 0.45, slope));
    float vg = smoothstep(0.5, 0.58, (vegL * 1.1 + (0.5 - r.a) * 0.9 * nearC) * ledgeUp) * (1.0 - nearW * 0.35 * (1.0 - smoothstep(0.35, 0.6, slope)));
    vg = max(vg, bed * smoothstep(0.35, 0.6, nA.r + (nB.g - 0.5) * 0.5) * 0.85);
    rock *= 1.0 - 0.28 * (1.0 - smoothstep(-0.38, -0.06, nFine.y));
    rock *= mix(vec3(1.0), vec3(1.12, 1.09, 1.02), smoothstep(0.55, 0.8, nFine.y) * (1.0 - stkR));
    if (vg > 0.01) {
      vec3 moss = max(pl, vec3(0.045, 0.06, 0.025));
      moss = seasonRecolor(moss, vec3(0.2, 0.26, 0.08)) * 1.1;
      if (seasonOn) moss = mix(moss, seasonGrass(moss, vWorld.y, nB.r), 0.7);
      moss = mix(vec3(dot(moss, LUMA)), moss, 0.72);
#if QUALITY > 0 && !defined(TS_NOGN)
      if (vg > 0.05 && gNear > 0.003) {
        vec2 lgn;
        vec4 ls = gTex(seasonAutumn > 0.5 ? 5.0 : 0.0, vWorld.xz * groundTile.x + (nB.rg - 0.5) * 1.7, lgn);
        moss *= mix(1.0, dot(ls.rgb, LUMA), gNear * 0.9);
        gN = mix(gN, vec3(lgn.x, 0.0, lgn.y) * 0.8, vg * gNear);
      }
#endif
      rock = mix(rock, moss * (0.6 + 0.8 * r.a), vg * 0.85);
    }
    ledgeM = max(max(vg, smoothstep(0.62, 0.86, n.y + gN.y)) * smoothstep(0.2, 0.42, (r.a - 0.5) * 0.6 + nB.a), bed * smoothstep(0.4, 0.7, nB.g + (nA.r - 0.5) * 0.4));
    float band = rk * (1.0 - rk) * 4.0;
#ifdef TS_NO_ROCKX
    float jag = 0.0;
#else
    float jag = nB.r - 0.5;
#endif
    rk = clamp(rk + ((r.a - 0.5 - hd) * 1.6 + jag * 1.4) * band, 0.0, 1.0);
    rk = mix(rk, smoothstep(0.3, 0.7, rk), band);
    float ledgeK = (1.0 - smoothstep(0.68, 0.8, shade.g)) * smoothstep(860.0, 930.0, vWorld.y);
    float shrubW = max(smoothstep(0.46, 0.66, slope), ledgeK);
    float steepG = shrubW * (1.0 - rk);
    if (steepG > 0.005) {
      vec2 cq = vWorld.xz + vec2(vWorld.y * 0.7, -vWorld.y * 0.5);
      float ck = 1.0 - smoothstep(220.0, 650.0, d);
      vec4 cqn = texture2D(noiseMap, cq * 0.07 + vec2(0.13, 0.57));
      float clump = cqn.r * 0.55 + cqn.b * 0.45;
      float bush = smoothstep(0.36, 0.68, clump);
      vec3 shrub = albedo * vec3(0.5, 0.56, 0.46) * mix(1.0, 0.45 + 0.9 * bush, ck);
      albedo = mix(albedo, shrub, shrubW);
      rk = mix(rk, max(rk, 1.0 - smoothstep(0.26, 0.48, clump)), shrubW * ck);
    }
    albedo = mix(albedo, rock, rk);
    dn = mix(dn, gN * (0.9 + 0.45 * clamp(shade.r, 0.0, 1.0) * nearC), rk);
    rockAo *= mix(1.0, mix(0.6, 1.06, crev), rk);
    hd = mix(hd, (r.a - 0.5) * 0.8, rk);
    float streakWet = gully * rk;
    albedo *= 1.0 - streakWet * wet * 0.25;
    gloss = streakWet * wet;
  }
  vec3 summerAlb = albedo;
  float soil = gk * meadow;
  float mowM = soil * (1.0 - smoothstep(0.08, 0.16, slope)) * (1.0 - smoothstep(1250.0, 1450.0, vWorld.y)) * clamp(seasonWeights.x + seasonWeights.w * 0.5, 0.0, 1.0) * (1.0 - smoothstep(1200.0, 2200.0, d)) * smoothstep(60.0, 110.0, d);
  if (mowM > 0.01) {
    vec3 hc = hash32(floor((vWorld.xz + (nA.rg - 0.5) * 60.0) / 70.0));
    float ang = hc.x * 3.14159;
    float band = sin(dot(vWorld.xz, vec2(cos(ang), sin(ang))) * 6.2832 / (12.0 + 10.0 * hc.y));
    albedo *= 1.0 + (smoothstep(-0.3, 0.3, band) - 0.5) * 0.12 * mowM * step(0.35, hc.z);
  }
  if (seasonOn && soil > 0.004) albedo = mix(albedo, seasonGrass(albedo, vWorld.y, nB.r), soil);
  if (soil > 0.004) {
    float amx = max(albedo.r, max(albedo.g, albedo.b));
    float asat = (amx - min(albedo.r, min(albedo.g, albedo.b))) / max(amx, 1e-4);
    albedo = mix(albedo, mix(vec3(dot(albedo, LUMA)), albedo, (0.6 + 0.1 * seasonWeights.w) / max(asat, 0.6 + 0.1 * seasonWeights.w)), soil);
  }
#if QUALITY > 0
  if (hayW > 0.004) {
    vec3 hT = vec3(0.27, 0.3, 0.12) * seasonWeights.x + vec3(0.2, 0.3, 0.09) * seasonWeights.w + vec3(0.25, 0.24, 0.12) * (seasonWeights.y + seasonWeights.z);
    albedo = mix(albedo, seasonRecolor(albedo, hT), hayW * 0.8);
  }
#endif
  float ledgeV = (1.0 - smoothstep(0.68, 0.8, shade.g)) * smoothstep(860.0, 930.0, vWorld.y) * soil * (1.0 - seasonWeights.z);
  if (ledgeV > 0.01) {
    vec2 lq = vWorld.xz + vec2(vWorld.y * 0.7, -vWorld.y * 0.5);
    float lk = 1.0 - smoothstep(220.0, 650.0, d);
    vec4 lqn = texture2D(noiseMap, lq * 0.07 + vec2(0.13, 0.57));
    float lc = lqn.r * 0.55 + lqn.b * 0.45;
    float lb = smoothstep(0.36, 0.68, lc);
    vec3 shrubC = mix(vec3(0.03, 0.045, 0.022), vec3(0.075, 0.1, 0.04), lb * lk + (1.0 - lk) * 0.45);
    shrubC = mix(shrubC, shrubC * vec3(1.5, 1.1, 0.7), seasonAutumn * 0.6);
    albedo = mix(albedo, shrubC, ledgeV * 0.88);
  }
#if QUALITY > 0 && !defined(TS_MID)
  float lawn = clamp(soil + hayW, 0.0, 1.0) * (1.0 - smoothstep(80.0, 125.0, d)) * (1.0 - snowP) * (1.0 - seasonWeights.z);
  if (lawn > 0.01) {
    vec4 mm = texture2D(meadowMask, vWorld.xz * 0.001953125);
    float tuft = (texture2D(noiseMap, vWorld.xz * 0.043 + vec2(0.23, 0.61)).g - 0.5) * (1.0 - smoothstep(20.0, 80.0, d));
    float uncut = mm.g * fieldF * (1.0 - hayW);
    float wetS = smoothstep(-0.05, -0.3, cavity) * smoothstep(0.5, 0.72, mm.r) * (0.4 + 0.6 * clamp(seasonWetness / 0.65, 0.0, 1.0)) * fieldF;
    float grz = (1.0 - smoothstep(0.15, 0.6, abs(V.y))) * (0.4 + 0.6 * seasonWeights.x) * (1.0 - 0.4 * seasonWeights.w);
    vec3 F = mix(vec3(0.95, 1.0, 1.08), vec3(1.05, 1.0, 0.88), mm.r) * (1.0 + tuft * (0.14 + 0.1 * uncut) + (mm.r - 0.5) * 0.3);
    F *= mix(vec3(1.0), mix(vec3(0.78, 0.85, 0.83), vec3(0.95, 0.98, 0.87), grz), uncut);
    float cutK = fieldF * (1.0 - uncut) * (1.0 - smoothstep(0.6, 1.8, max(length(dpx), length(dpy))));
    F *= 1.0 + (mm.a - 0.5) * 0.11 * cutK * (1.0 - hayW) * (seasonWeights.x + 0.6 * seasonWeights.w + 0.5 * seasonWeights.y);
    F *= mix(vec3(1.0), vec3(0.94, 0.92, 0.76), smoothstep(0.82, 0.97, mm.a) * cutK * hayW * seasonWeights.x * 0.55);
    F *= mix(vec3(1.0), vec3(0.6, 0.74, 0.66), wetS * 0.8);
    float pd = mm.b * 4.0 + tuft * 0.5;
    float pK = fieldF * (1.0 - smoothstep(60.0, 110.0, d)) * (1.0 - wetS);
    float pathC = (1.0 - smoothstep(0.42, 0.75, pd)) * pK * (1.0 - 0.6 * uncut);
    F *= 1.0 + vec3(0.07, 0.06, 0.0) * (1.0 - smoothstep(0.75, 1.8, pd)) * pK;
    albedo = mix(albedo, albedo * F, lawn);
    albedo = mix(albedo, vec3(0.15, 0.125, 0.09) * (0.9 + tuft * 0.6), pathC * lawn * 0.7);
    gloss = max(gloss, smoothstep(0.75, 0.95, wetS) * seasonWeights.w * (1.0 - smoothstep(30.0, 90.0, d)) * 0.8 * lawn);
    hd -= 0.15 * pathC * lawn;
  }
#endif
  if (seasonAutumn > 0.001) {
    float heath = smoothstep(1750.0, 1900.0, vWorld.y + (nA.g - 0.5) * 200.0) * smoothstep(0.5, 0.65, nB.a);
    albedo = mix(albedo, seasonRecolor(summerAlb, vec3(0.26, 0.09, 0.045)), seasonAutumn * soil * heath * 0.8);
#if QUALITY > 0 && !defined(TS_FAR)
    if (d < 400.0 && vWorld.y < 1400.0) {
      float tm = uvSize / float(textureSize(map, 0).x);
      vec3 pb = sqrt(max(textureLod(map, puv, max(log2(14.0 / tm), 0.0)).rgb, vec3(0.0)));
      float lb = dot(pb, LUMA);
      float nearB = smoothstep(0.0, 0.03, pb.g - max(pb.r, pb.b * 1.04)) * smoothstep(0.12, 0.15, lb) * (1.0 - smoothstep(0.2, 0.23, lb)) * step(pb.b, pb.r) * (1.0 - smoothstep(1150.0, 1300.0, vWorld.y));
      float lr = texture2D(noiseMap, vWorld.xz * 0.93 + vec2(0.4, 0.2)).g;
      albedo = mix(albedo, seasonLitter(albedo, nearB * smoothstep(0.35, 0.65, lr + 0.1), lr), (soil + rocky * gk * 0.6) * (1.0 - smoothstep(250.0, 400.0, d)));
    }
#endif
  }
  if (lightCrown > 0.001) {
    float bl = 1.0 - smoothstep(1250.0, 1350.0, vWorld.y);
    float lr = smoothstep(1380.0, 1450.0, vWorld.y) * (1.0 - smoothstep(2000.0, 2150.0, vWorld.y)) * smoothstep(0.5, 0.62, nB.b);
    vec3 crown = mix(albedo, seasonBroadleaf(albedo, nB.g), bl);
    crown = mix(crown, seasonLarch(crown, nB.g), lr);
    albedo = mix(albedo, crown, lightCrown * gk);
  }
  if (fresh > 0.001 && seasonFlowers > 0.001) {
    float floorM = 1.0 - smoothstep(1150.0, 1400.0, vWorld.y);
    float dand = smoothstep(0.5, 0.82, nB.r * 0.6 + texture2D(noiseMap, vWorld.xz * 0.19 + 0.5).g * 0.4);
    albedo = mix(albedo, seasonRecolor(albedo, vec3(0.5, 0.46, 0.06)) * 1.12, soil * floorM * dand * fresh * seasonFlowers * 0.3);
  }
  if (seasonFrost > 0.001) {
    float fr = seasonFrost * (soil + rocky * gk * 0.5) * (1.0 - shade.r * 0.6) * smoothstep(0.25, 0.75, n.y) * smoothstep(1200.0, 1500.0, vWorld.y + 300.0 * seasonSnowAmount);
    fr *= smoothstep(0.25, 0.6, nB.g + hd * 1.5 + 0.15);
    albedo = mix(albedo, vec3(0.55, 0.58, 0.62) * (0.85 + 0.4 * hd), clamp(fr, 0.0, 0.7));
    albedo = mix(albedo, albedo * 0.9 + vec3(0.06, 0.066, 0.075), seasonFrost * rk * (1.0 - shade.r) * 0.1);
  }
  albedo *= 1.0 - wet * (0.06 + 0.08 * rocky * gk);
#if QUALITY > 0 && !defined(TS_NO_WET)
  float wW = (d < 1800.0 && ((rk > 0.04 && wetNear > 0.5) || (d < 450.0 && wetNear > 1.5))) ? clamp(waterWet(vWorld, n), 0.0, 1.0) : 0.0;
#else
  float wW = 0.0;
#endif
  float wR = smoothstep(0.0, 0.55, wW) * rk * (1.0 - wetIce);
  albedo *= mix(1.0, 0.52, wW) * mix(1.0, 0.4, wR);
  albedo = mix(albedo, vec3(0.05, 0.068, 0.03), wW * 0.3 * smoothstep(0.4, 0.6, nB.r) * (1.0 - wetIce) * (1.0 - rk));
  albedo = mix(albedo, vec3(0.026, 0.027, 0.013) * (0.8 + 0.4 * nB.g), wR * clamp(wW * (1.0 - wW) * 4.0, 0.0, 1.0) * smoothstep(0.3, 0.6, nB.r + (crevS - 0.5) * 0.4) * 0.6);
  albedo = mix(albedo, vec3(0.7, 0.78, 0.84), wW * wetIce * 0.8);
  float cover = snowP;
  vec3 nS = normalize(n + dn * mix(0.2, 0.75, rk));
  if (vWorld.y > 2450.0) {
    float permH = vWorld.y + ((nA.r - 0.5) * 1.4 + (nB.g - 0.5) * 0.6) * 160.0 - (1.0 - clamp(shade.r, 0.0, 1.0)) * 140.0;
    float perm = smoothstep(2650.0, 2900.0, permH) * smoothstep(cos(radians(64.0)), cos(radians(50.0)), nS.y);
    perm = terrainSnowEdge(perm, (texture2D(noiseMap, vWorld.xz * 0.11 + vec2(0.7, 0.3)).r - 0.5) * 0.22, nB);
    cover = max(cover, perm);
  }
  if (seasonOn && seasonSnowAmount > 0.001) {
    float he = vWorld.y - seasonSnowAspect * nS.z + (1.0 - clamp(shade.r, 0.0, 1.0)) * seasonSnowAspect * 0.5 + ((nA.r - 0.5) * 1.4 + (nB.g - 0.5) * 0.6) * seasonSnowSoft;
    float altS = seasonSnowAmount * smoothstep(seasonSnowLine - seasonSnowSoft, seasonSnowLine + seasonSnowSoft, he) * clamp(1.0 - cv.x * 0.55 - cv.y * 0.3, 0.62, 1.3);
    float coarse = altS * smoothstep(cos(radians(seasonSnowSlope + 8.0)), cos(radians(seasonSnowSlope - 8.0)), nS.y);
    float cov = terrainSnowEdge(coarse, (texture2D(noiseMap, vWorld.xz * 0.11 + vec2(0.7, 0.3)).r - 0.5) * 0.22 + hd * 0.08, nB);
    float crownSnow = smoothstep(0.1, 0.26, lum) * (0.4 + 0.35 * seasonFrost) * smoothstep(0.42, 0.62, nB.a + (lum - 0.2));
    float floorSnow = 1.0 - smoothstep(1100.0, 1700.0, d);
    cov *= mix(1.0, mix(crownSnow, 0.92, floorSnow), forest * gk);
    float aval = (1.0 - fresh * 0.0) * (1.0 - smoothstep(-0.35, -0.05, cv.y)) * smoothstep(0.12, 0.3, slope) * (1.0 - smoothstep(0.5, 0.62, slope)) * smoothstep(1150.0, 1350.0, vWorld.y) * step(0.5, seasonWeights.w) * smoothstep(0.45, 0.6, nA.b);
    cov = max(cov, aval * seasonSnowAmount * 0.9);
    if (ledgeM > 0.01) cov = max(cov, smoothstep(0.25, 0.6, altS) * smoothstep(0.3, 0.6, ledgeM) * rk);
    cover = max(cover, cov);
  }
  if (cover > 0.002) {
    float snowSun = clamp(shade.r, 0.0, 1.0) * smoothstep(0.04, 0.3, dot(n, sunDir));
    vec3 snowCol = seasonSnowAlbedo(0.5 + (nB.r - 0.5) * 0.3) * mix(vec3(0.97, 0.99, 1.0), vec3(1.0), snowSun);
    vec3 sdn = vec3(0.0);
#if QUALITY > 0 && !defined(TS_NOGN)
    if (gNear > 0.003) {
      vec2 gn = texture(groundN, vec3(wUv * groundTile2.x, 4.0)).rg * 2.0 - 1.0;
      float rip = 0.0;
#ifndef TS_MID
      rip = (1.0 - smoothstep(25.0, 90.0, d)) * (1.0 - rk) * (1.0 - smoothstep(0.2, 0.45, slope));
      if (rip > 0.01) {
        vec2 gn2 = texture(groundN, vec3(RC * wUv * (groundTile2.x * 0.37) + vec2(0.37, 0.11), 4.0)).rg * 2.0 - 1.0;
        gn = mix(gn, gn2 * RC, smoothstep(0.3, 0.7, nA.g * 0.5 + nB.b * 0.5));
      }
#endif
      sdn = gPerturb(gn * gNear * mix(0.2, 0.36, rip), sideP, an, n);
    }
#endif
    snowCol *= mix(1.0, 0.95, seasonWeights.w * smoothstep(0.4, 0.7, nB.g));
    snowCol *= 0.955 + 0.05 * nB.b + 0.08 * smoothstep(0.2, 0.8, drW);
    snowCol = mix(snowCol, snowCol * vec3(0.93, 0.96, 1.02), smoothstep(-0.05, -0.3, cavity) * 0.6);
#ifndef TS_MID
    if (d < 80.0 && rk < 0.6) {
      vec2 wdir = vec2(0.86, 0.51);
      vec2 wp2 = vWorld.xz;
      float ph = dot(wp2, wdir) * 5.2 + (texture2D(noiseMap, wp2 * 0.045 + 0.13).r - 0.5) * 7.0 + (texture2D(noiseMap, wp2 * 0.19 + 0.71).g - 0.5) * 1.6;
      float amp = (1.0 - smoothstep(0.6, 1.5, fwidth(ph))) * (1.0 - smoothstep(40.0, 80.0, d)) * smoothstep(0.32, 0.62, texture2D(noiseMap, wp2 * 0.021 + 0.4).b) * (1.0 - smoothstep(0.18, 0.4, slope)) * (1.0 - rk);
      amp *= smoothstep(0.25, 0.75, texture2D(noiseMap, wp2 * 0.083 + vec2(0.52, 0.17)).a);
      if (amp > 0.01) {
        float g = (cos(ph) + 0.45 * cos(2.0 * ph)) * 0.1 * amp;
        sdn -= vec3(wdir.x * g, 0.0, wdir.y * g);
        snowCol *= 1.0 + (sin(ph) + 0.3 * sin(2.0 * ph)) * 0.012 * amp;
      }
    }
    if (d < 140.0) {
      vec3 r1 = cross(dpy, n);
      vec3 r2 = cross(n, dpx);
      float det = dot(dpx, r1);
      sdn -= sign(det) * (dhx * r1 + dhy * r2) / max(abs(det), 1e-6) * (1.0 - smoothstep(50.0, 140.0, d)) * (1.0 - rk);
    }
#endif
    float melt = smoothstep(0.05, 0.4, cover) * (1.0 - smoothstep(0.4, 0.9, cover));
    albedo *= 1.0 - melt * 0.1 * (1.0 - snowP);
    albedo = mix(albedo, snowCol, cover);
    dn = mix(dn, dn * 0.1 + sdn, cover);
    rockAo = mix(rockAo, 1.0, cover * 0.7);
    rk *= 1.0 - cover;
  }
#if QUALITY > 0 && !defined(TS_MID)
  if (cover > 0.2 && d < 150.0) {
    vec3 nbl = nDec(texture2D(nmap, nuv, 2.5));
    n = normalize(mix(n, nbl, 0.6 * cover * (1.0 - clamp(vWall.w, 0.0, 1.0)) * (1.0 - smoothstep(100.0, 150.0, d))));
  }
#endif
  vec3 nf = normalize(n + dn);
  rockAo *= 1.0 - 0.22 * smoothstep(0.3, 2.8, vRecess);
  rockAo *= mix(1.0, pow(clamp(dot(nf, n), 0.0, 1.0), 1.5), rk * 0.7);
  float ao = clamp(1.0 + cavity * 0.6 * (1.0 - 0.7 * cw) * (1.0 - cover * 0.6), 0.5, 1.12) * clamp(1.0 + hd * 0.9 * (1.0 - rk), 0.62, 1.14) * rockAo;
  shade.r = mix(shade.r, 1.0, smoothstep(0.55, 0.85, slope));
  shade.r *= 1.0 - vOcc.x;
  ao *= 1.0 - vOcc.y;
  shade.g = max(shade.g, mix(0.45, 0.9, pin));
  ao = max(ao, mix(mix(0.5, 0.4, rk), 0.85, pin));
#ifdef SUN_SHADOW
  shade.r *= sunShadow(vWorld, n.y);
#elif defined(CLOUD_SHADOW)
  shade.r *= mix(1.0, texture2D(cloudShadow, suv).r, cloudShadowAmt);
#endif
  float lam = max(dot(nf, sunDir), 0.0) * mix(microOcc, 1.0, cover);
  if (reliefOn > 0.5) lam = mix(clamp(texture2D(relief, puv).r + dot(nf - n, sunDir), 0.0, 1.0), lam, smoothstep(0.42, 0.7, slope));
  lam *= mix(1.0, mix(0.62, 1.0, crevS), rk);
  float navy = (1.0 - clamp(shade.r, 0.0, 1.0)) * gk * (1.0 - cover) * max(forest, veg * (1.0 - smoothstep(0.04, 0.12, dot(albedo, LUMA))));
  albedo *= mix(vec3(1.0), vec3(1.0, 1.06, 0.6), navy);
  vec3 col = terrainSurfaceLight(albedo, nf, shade, ao, lam, rk, cover);
  if (cover + wW + gloss > 0.002) {
    vec3 R = reflect(V, nf);
    float rs = max(dot(R, sunDir), 0.0);
    float r2 = rs * rs, r4 = r2 * r2, r8 = r4 * r4, r16 = r8 * r8;
    float spec = r16 * r2 * 0.05 * cover + (r16 * r16 * r8 * 0.3 * max(wW, gloss * 0.7) + r8 * 0.05 * wR) * (1.0 - cover);
#if QUALITY > 0 && !defined(TS_MID)
    if (cover > 0.3 && d < 120.0) {
      vec4 sp = texture2D(noiseMap, vWorld.xz * 1.9 + vec2(0.3, 0.9));
      spec += step(0.996, sp.r) * r4 * 1.2 * cover * (1.0 - smoothstep(40.0, 120.0, d));
    }
#endif
    col += sunColor * spec * shade.r;
  }
  col = terrainFogS(col, vWorld, shade.r);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const GROUND_LAYERS = ['meadow', 'forest', 'scree', 'dirt', 'snow', 'dry', 'wet'];
const GROUND_TILE = [2.0, 2.2, 3.0, 2.0, 3.2, 2.0, 3.0];
const GROUND_FAR = [0, 140, 320];
const PALETTE = { grey: [0.362, 0.345, 0.315], warm: [0.404, 0.37, 0.323], streak: [0.42, 0.405, 0.385] };
const GROUND_CHROMA = [0.5, 0.7, 0.3, 0.5, 0, 0.6, 0.4];
const GROUND_GAIN = [1.3, 1.0, 1.1, 1.0, 1.0, 1.2, 1.1];

const state = { shared: null, flat: false, loaded: false };

function dropAfterUpload(t) {
  t.onUpdate = () => {
    t.onUpdate = null;
    if (t.image && t.image.data) t.image = { data: null, width: t.image.width, height: t.image.height, depth: t.image.depth };
  };
  return t;
}

function blankMask() {
  const t = new THREE.DataTexture(new Uint8Array([128, 0, 255, 128]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.needsUpdate = true;
  return t;
}

function blankArray(layers, v) {
  const t = new THREE.DataArrayTexture(new Uint8Array(4 * layers).fill(v), 1, 1, layers);
  t.needsUpdate = true;
  return t;
}

function sharedUniforms() {
  if (state.shared) return state.shared;
  const curv = new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  curv.needsUpdate = true;
  state.shared = {
    groundC: { value: blankArray(GROUND_LAYERS.length, 128) },
    groundN: { value: blankArray(GROUND_LAYERS.length, 128) },
    groundMean: { value: GROUND_LAYERS.map(() => new THREE.Vector4(0.21, 0.21, 0.21, 0.5)) },
    groundChroma: { value: GROUND_CHROMA.slice() },
    groundGain: { value: GROUND_GAIN.slice() },
    groundTile: { value: new THREE.Vector4(1 / GROUND_TILE[0], 1 / GROUND_TILE[1], 1 / GROUND_TILE[2], 1 / GROUND_TILE[3]) },
    groundTile2: { value: new THREE.Vector2(1 / GROUND_TILE[4], 1 / GROUND_TILE[5]) },
    groundRange: { value: new THREE.Vector2(GROUND_FAR[1], 0) },
    curvMap: { value: curv },
    meadowMask: { value: blankMask() },
    tsWorld: { value: new THREE.Vector3(-7000, -7000, 14000) }
  };
  return state.shared;
}

function exitPoint(terrain, ox, oz, size) {
  const list = size < 400 && terrain.meta && Array.isArray(terrain.meta.exits) ? terrain.meta.exits : [];
  const e = list.find((x) => x && Array.isArray(x.exit) && Math.abs(x.x0 - ox) < 0.5 && Math.abs(x.z0 - oz) < 0.5);
  return e ? new THREE.Vector3(e.exit[0], e.exit[1], 1) : new THREE.Vector3(0, 0, 0);
}

export function createTerrainMaterial(terrain, map, nmap, nCount, ox, oz, size) {
  const sh = sharedUniforms();
  const defines = { QUALITY: terrain.quality };
  if (state.flat) defines.TS_FLAT = 1;
  const env = terrain.env || {};
  const cloud = shadowUniforms(env);
  defines.SUN_SHADOW = 1;
  const fog = terrain.env ? { fogRamp: env.fogRamp || (env.fogRamp = { value: new THREE.Vector2(150, 600) }), fogShade: env.fogShade || (env.fogShade = { value: 0.45 }) } : null;
  if (fog) defines.TS_FOG_RAMP = 1;
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines,
    uniforms: Object.assign(terrain.shadeUniforms(), seasonUniforms(terrain.env), WET_SRC === WET_STUB ? {} : WATER.wetUniforms(terrain.env), cloud || {}, fog || {}, {
      map: { value: map },
      nmap: { value: nmap },
      nCount: { value: nCount },
      nTex: { value: (nmap && ((nmap.userData && nmap.userData.w) || (nmap.image && nmap.image.width))) || nCount },
      uvOrigin: { value: new THREE.Vector2(ox, oz) },
      uvSize: { value: size },
      detailGain: terrain.shared.detailGain,
      relief: { value: terrain.blankRelief },
      reliefOn: { value: 0 },
      uDisp: { value: 0 },
      uWallW: { value: 0 },
      morphRange: { value: new THREE.Vector2(0, 0) },
      rockMacroC: terrain.rock.macroC,
      rockMacroN: terrain.rock.macroN,
      rockLedgeC: terrain.rock.ledgeC,
      rockLedgeN: terrain.rock.ledgeN,
      rockCloseC: terrain.rock.closeC,
      rockCloseN: terrain.rock.closeN,
      rockScale: terrain.shared.rockScale,
      limeGrey: terrain.shared.limeGrey,
      limeWarm: terrain.shared.limeWarm,
      limeStreak: terrain.shared.limeStreak,
      noiseMap: terrain.shared.noiseMap,
      groundC: sh.groundC,
      groundN: sh.groundN,
      groundMean: sh.groundMean,
      groundChroma: sh.groundChroma,
      groundGain: sh.groundGain,
      patchOn: { value: size < 400 ? 1 : 0 },
      wetNear: { value: 2 },
      exitPt: { value: exitPoint(terrain, ox, oz, size) },
      groundTile: sh.groundTile,
      groundTile2: sh.groundTile2,
      groundRange: sh.groundRange,
      curvMap: sh.curvMap,
      meadowMask: sh.meadowMask
    }, terrain.shared.detailMap ? { detailMap: terrain.shared.detailMap } : {})
  });
}

export function terrainMeadowMask() {
  return sharedUniforms().meadowMask;
}

export function terrainSnowUniforms(terrain) {
  const sh = sharedUniforms();
  return { tsNoiseMap: terrain.shared.noiseMap, tsCurvMap: sh.curvMap, tsWorld: sh.tsWorld };
}

function canvas2d(w, h) {
  const cv = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  return cv.getContext('2d', { willReadFrequently: true });
}

async function decodeLayer(url, size) {
  const r = await fetch(url, { priority: 'low' });
  if (!r.ok) throw new Error('missing ' + url);
  const blob = await r.blob();
  const ctx = canvas2d(size, size);
  let bmp = null;
  if (typeof createImageBitmap === 'function') {
    try { bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' }); } catch (_) { bmp = null; }
  }
  if (bmp) {
    ctx.drawImage(bmp, 0, 0, size, size);
    if (bmp.close) bmp.close();
  } else {
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    await img.decode();
    ctx.translate(0, size);
    ctx.scale(1, -1);
    ctx.drawImage(img, 0, 0, size, size);
    URL.revokeObjectURL(img.src);
  }
  return ctx.getImageData(0, 0, size, size).data;
}

async function loadArray(root, suffix, size, srgb, aniso, renderer) {
  const n = GROUND_LAYERS.length;
  const data = new Uint8Array(size * size * 4 * n);
  const means = [];
  await Promise.all(GROUND_LAYERS.map(async (name, i) => {
    let px = null;
    try { px = await decodeLayer(root + 'g_' + name + '_' + suffix + '.webp', size); } catch (_) { px = null; }
    const off = i * size * size * 4;
    if (!px) {
      data.fill(128, off, off + size * size * 4);
      means[i] = [0.21, 0.21, 0.21, 0.5];
      return;
    }
    data.set(px, off);
    let r = 0, g = 0, b = 0, c = 0;
    const f = srgb ? (v) => Math.pow(v / 255, 2.2) : (v) => v / 255;
    for (let k = 0; k < px.length; k += 4 * 7) { r += f(px[k]); g += f(px[k + 1]); b += f(px[k + 2]); c++; }
    means[i] = [r / c, g / c, b / c, b / c];
  }));
  if (renderer) {
    let c = null;
    try {
      c = createCompressor({ workers: 1 });
      if (c.supported(renderer)) {
        const layers = [];
        const k = size * size * 4;
        for (let i = 0; i < n; i++) layers.push({ data: data.slice(i * k, (i + 1) * k), width: size, height: size });
        const res = await c.compressLayers(layers, { srgb, quality: 0, transfer: true });
        if (res && res.mipmaps && res.mipmaps.length && res.depth === n) {
          c.dispose();
          return { tex: compressedArrayTexture(THREE, res, { srgb, anisotropy: aniso }), means };
        }
      }
    } catch (_) {}
    if (c) c.dispose();
  }
  const t = new THREE.DataArrayTexture(data, size, size, n);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return { tex: dropAfterUpload(t), means };
}

function boxBlur(src, n, r) {
  const tmp = new Float32Array(n * n);
  const out = new Float32Array(n * n);
  const span = 2 * r + 1;
  for (let j = 0; j < n; j++) {
    const row = j * n;
    let s = 0;
    for (let k = -r; k <= r; k++) s += src[row + Math.min(n - 1, Math.max(0, k))];
    for (let i = 0; i < n; i++) {
      tmp[row + i] = s / span;
      s += src[row + Math.min(n - 1, i + r + 1)] - src[row + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[Math.min(n - 1, Math.max(0, k)) * n + i];
    for (let j = 0; j < n; j++) {
      out[j * n + i] = s / span;
      s += tmp[Math.min(n - 1, j + r + 1) * n + i] - tmp[Math.max(0, j - r) * n + i];
    }
  }
  return out;
}

function lowNoise(n, seed) {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = new Float32Array(n * n);
  for (const [cell, amp] of [[52, 1], [26, 0.5], [13, 0.25]]) {
    const g = Math.ceil(n / cell) + 2;
    const lat = new Float32Array(g * g);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    for (let y = 0; y < n; y++) {
      const fy = y / cell, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < n; x++) {
        const fx = x / cell, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
        const v00 = lat[iy * g + ix], v10 = lat[iy * g + ix + 1], v01 = lat[(iy + 1) * g + ix], v11 = lat[(iy + 1) * g + ix + 1];
        const top = v00 + (v10 - v00) * sx, bot = v01 + (v11 - v01) * sx;
        out[y * n + x] += (top + (bot - top) * sy) * amp;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, 0.5 + (out[i] / 1.75 - 0.5) * 2.2));
  return out;
}

export function buildCurvature(terrain) {
  const n = terrain.coarseN, h = terrain.coarseH;
  if (!n || !h) return null;
  const b1 = boxBlur(h, n, 3);
  const b2 = boxBlur(h, n, 10);
  const q1 = lowNoise(n, 911), q2 = lowNoise(n, 4242);
  const out = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    out[4 * i] = Math.max(0, Math.min(255, Math.round(128 + (h[i] - b1[i]) * 4)));
    out[4 * i + 1] = Math.max(0, Math.min(255, Math.round(128 + (h[i] - b2[i]) * 1.2)));
    out[4 * i + 2] = Math.round(q1[i] * 255);
    out[4 * i + 3] = Math.round(q2[i] * 255);
  }
  if (terrain.bc1 && terrain.worker && typeof terrain.post === 'function') {
    const m = (n + 3) & ~3;
    const rs = new Uint8Array(m * m * 4);
    for (let j = 0; j < m; j++) {
      const fy = Math.min(n - 1, Math.max(0, (j + 0.5) * n / m - 0.5)), y0 = Math.floor(fy), y1 = Math.min(n - 1, y0 + 1), ty = fy - y0;
      for (let i = 0; i < m; i++) {
        const fx = Math.min(n - 1, Math.max(0, (i + 0.5) * n / m - 0.5)), x0 = Math.floor(fx), x1 = Math.min(n - 1, x0 + 1), tx = fx - x0;
        for (let k = 0; k < 4; k++) {
          const a = out[(y0 * n + x0) * 4 + k], b = out[(y0 * n + x1) * 4 + k], c = out[(y1 * n + x0) * 4 + k], e = out[(y1 * n + x1) * 4 + k];
          rs[(j * m + i) * 4 + k] = Math.round((a + (b - a) * tx) * (1 - ty) + (c + (e - c) * tx) * ty);
        }
      }
    }
    terrain.post({ type: 'bc3', data: rs, n: m }, [rs.buffer], (r) => {
      if (!r || !r.mips || !r.mips.length) return;
      const c = new THREE.CompressedTexture(r.mips, m, m, THREE.RGBA_S3TC_DXT5_Format, THREE.UnsignedByteType);
      c.colorSpace = THREE.NoColorSpace;
      c.minFilter = THREE.LinearMipmapLinearFilter;
      c.magFilter = THREE.LinearFilter;
      c.generateMipmaps = false;
      c.wrapS = c.wrapT = THREE.ClampToEdgeWrapping;
      c.flipY = false;
      c.needsUpdate = true;
      const sh = sharedUniforms();
      const old = sh.curvMap.value;
      if (state.renderer) state.renderer.initTexture(c);
      sh.curvMap.value = c;
      if (old && old !== c && old.dispose) old.dispose();
    });
  }
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.unpackAlignment = 1;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return dropAfterUpload(t);
}

export async function initTerrainShader(terrain, renderer) {
  const sh = sharedUniforms();
  const p = PALETTE;
  terrain.shared.limeGrey.value.setRGB(p.grey[0], p.grey[1], p.grey[2]);
  terrain.shared.limeWarm.value.setRGB(p.warm[0], p.warm[1], p.warm[2]);
  terrain.shared.limeStreak.value.setRGB(p.streak[0], p.streak[1], p.streak[2]);
  if (terrain.shared.worldOrigin) sh.tsWorld.value.set(terrain.shared.worldOrigin.value.x, terrain.shared.worldOrigin.value.y, terrain.shared.worldSize.value);
  try {
    const curv = buildCurvature(terrain);
    if (curv) {
      sh.curvMap.value = curv;
      if (renderer) renderer.initTexture(curv);
    }
  } catch (_) {}
  state.terrain = terrain;
  state.renderer = renderer;
  await afterTitle();
  state.titleReady = true;
  if (terrain.quality > 0) await ensureGround();
  return true;
}

function afterTitle() {
  if (typeof window === 'undefined') return Promise.resolve();
  const t0 = Date.now();
  return new Promise((res) => {
    const tick = () => {
      if (window.__wingsuit || Date.now() - t0 > 20000) res();
      else setTimeout(tick, 250);
    };
    tick();
  });
}

function ensureGround() {
  if (state.groundJob) return state.groundJob;
  const terrain = state.terrain, renderer = state.renderer;
  if (!terrain) return Promise.resolve(false);
  const sh = sharedUniforms();
  const root = terrain.base.replace(/terrain\/[^/]+\/$/, 'textures/terrain/');
  const aniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  state.groundJob = Promise.all([loadArray(root, 'c', 1024, true, aniso, renderer), loadArray(root, 'n', 512, false, aniso, renderer)]).then(([col, nrm]) => {
    sh.groundC.value = col.tex;
    sh.groundN.value = nrm.tex;
    col.means.forEach((m, i) => sh.groundMean.value[i].set(m[0], m[1], m[2], nrm.means[i][3]));
    if (renderer) { renderer.initTexture(col.tex); renderer.initTexture(nrm.tex); }
    state.loaded = true;
    if (terrain.worker && typeof terrain.post === 'function') {
      terrain.post({ type: 'meadow', n: 512 }, null, (r) => {
        if (!r || !r.data) return;
        const t = new THREE.DataTexture(r.data, r.n, r.n, THREE.RGBAFormat, THREE.UnsignedByteType);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.magFilter = THREE.LinearFilter;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.generateMipmaps = true;
        t.anisotropy = 4;
        t.colorSpace = THREE.NoColorSpace;
        t.needsUpdate = true;
        dropAfterUpload(t);
        if (renderer) renderer.initTexture(t);
        const old = sh.meadowMask.value;
        sh.meadowMask.value = t;
        if (old && old !== t && old.dispose) old.dispose();
      });
    }
    sh.groundRange.value.y = terrain.quality > 0 ? 1 : 0;
    return true;
  }).catch(() => {
    sh.groundRange.value.y = 0;
    return false;
  });
  return state.groundJob;
}

export function terrainShaderQuality(terrain, q) {
  const sh = sharedUniforms();
  sh.groundRange.value.x = GROUND_FAR[q] || GROUND_FAR[1];
  sh.groundRange.value.y = state.loaded && q > 0 ? 1 : 0;
  if (q > 0 && state.titleReady && !state.groundJob) ensureGround();
}

export function setTerrainFlat(terrain, on) {
  state.flat = !!on;
  if (!terrain || !terrain.materials) return;
  for (const m of terrain.materials) {
    if (on) m.defines.TS_FLAT = 1; else delete m.defines.TS_FLAT;
    m.needsUpdate = true;
  }
}

const VARIANT_DEFS = { flat: 'TS_FLAT', nog: 'TS_NO_GROUND', nos: 'TS_NO_SEASON', nor: 'TS_NO_ROCKX', nowet: 'TS_NO_WET' };

export function terrainShaderVariant(terrain, v) {
  if (!terrain || !terrain.materials) return;
  for (const m of terrain.materials) {
    let changed = false;
    for (const [k, def] of Object.entries(VARIANT_DEFS)) {
      const on = k === v;
      if (on && !(def in m.defines)) { m.defines[def] = 1; changed = true; }
      if (!on && def in m.defines) { delete m.defines[def]; changed = true; }
    }
    if (changed) m.needsUpdate = true;
  }
}
