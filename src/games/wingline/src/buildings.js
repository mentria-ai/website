import * as THREE from 'three';
import { seasonUniforms, SEASON_GLSL } from './season.js';
import { bcSupported, compressTexture } from './world-tex.js';

const TIERS = [
  { far: 3500, mid: 0, near: 0, near2: 0, detail: 0, load: 0 },
  { far: 6500, mid: 800, near: 420, near2: 170, detail: 1, load: 1300 },
  { far: 9000, mid: 1400, near: 800, near2: 350, detail: 2, load: 2000 }
];
const ROOF_T = 0.22;
const PART = { wall: 0, roof: 1, under: 2, fascia: 3, slab: 4, rail: 5 };
const MAX_LOADS = 3;

const CASTER_VS = `
attribute vec4 aPos;
attribute vec4 aNrm;
attribute vec4 aFac;
uniform vec3 sunDir;
uniform vec4 wlMaskWin;
void main() {
  vec3 wp = (modelMatrix * vec4(aPos.xyz, 1.0)).xyz;
  float part = floor(aNrm.w * 127.0 + 0.5);
  vec4 fac = aFac / 32.0;
  float rel = part < 0.5 ? fac.y : (part > 4.5 && part < 5.5) || (part > 6.5 && part < 7.5) ? 0.0 : fac.w;
  float base = wp.y - rel;
  vec2 g = wp.xz - sunDir.xz / max(sunDir.y, 0.05) * max(wp.y - base, 0.0);
  gl_Position = vec4((g - wlMaskWin.xy) / wlMaskWin.z * 2.0 - 1.0, 0.0, 1.0);
}`;

const FALLBACK_LIGHT = `
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 fogColor;
uniform float fogDensity;
uniform float fogHeight;
vec2 terrainShade(vec3 wp) { return vec2(1.0, 1.0); }
vec3 terrainLightL(vec3 albedo, vec3 n, vec2 s, float ao, float lam) {
  vec3 sky = vec3(0.32, 0.38, 0.5) * (0.6 + 0.4 * n.y);
  return albedo * (sunColor * lam * s.r * 0.84 + sky * ao);
}
vec3 terrainFog(vec3 col, vec3 wp) {
  float d = length(wp - cameraPosition);
  float f = 1.0 - exp(-fogDensity * d);
  return mix(col, fogColor, f);
}
`;

const VS = `
attribute vec4 aPos;
attribute vec4 aNrm;
attribute vec4 aFac;
attribute vec4 aMat;
uniform vec3 uFade;
uniform float uRoofSnow;
#ifdef FAR_LOD
uniform sampler2D uCellMask;
#endif
varying vec3 vWorld;
varying vec3 vN;
varying vec4 vFac;
varying vec4 vMat;
varying float vPart;
varying float vSnowD;
float roofPitchMask(float ny) {
  return smoothstep(0.78, 0.85, ny);
}
void main() {
  vec3 wp = (modelMatrix * vec4(aPos.xyz, 1.0)).xyz;
  float part = floor(aNrm.w * 127.0 + 0.5);
  vec4 fac = aFac / 32.0;
  float rel = part < 0.5 ? fac.y : fac.w;
  float seed = aMat.z;
  vSnowD = 0.0;
  bool roofish = part > 0.5 && part < 1.5 || part > 7.5 && part < 8.5;
  if (uRoofSnow > 0.001 && (roofish || part > 2.5 && part < 3.5)) {
    vec3 rn = roofish ? aNrm.xyz : vec3(fac.x / 30.0, 0.0, fac.z / 30.0);
    if (!roofish) rn.y = sqrt(max(0.0, 1.0 - rn.x * rn.x - rn.z * rn.z));
    float cover = seasonSnow(wp, rn, 1.0, 0.0) * roofPitchMask(rn.y);
    float dd = uRoofSnow * smoothstep(0.35, 0.8, cover);
    vSnowD = dd;
    if (roofish || fac.y < 0.01) wp.y += dd;
  }
  if (part > 6.5 && part < 7.5) {
    float ice = clamp(seasonWeights.z, 0.0, 1.0) * smoothstep(0.2, 0.8, seasonFrost);
    if (fac.y > 0.5) wp.y += fac.x * (1.0 - ice);
    rel = 0.0;
  }
  float d = length(wp.xz - cameraPosition.xz);
  float far = uFade.x * (0.9 + 0.1 * fract(seed * 7.31 + aPos.w * 0.137));
  float k = 1.0 - smoothstep(far * 0.84, far, d);
  wp.y -= (rel + 1.0) * (1.0 - k);
  vWorld = wp;
  vN = aNrm.xyz;
  vFac = fac;
  vMat = aMat;
  vPart = part;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
#ifdef FAR_LOD
  float ci = aPos.w;
  float mk = texelFetch(uCellMask, ivec2(int(floor(ci / 16.0)), int(mod(ci, 16.0))), 0).r;
  if (mk > 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
#endif
}`;

const FS = `
uniform float uDetail;
uniform sampler2DArray uTex;
uniform float uTexOn;
uniform float uTile[13];
uniform vec3 uMean[13];
uniform int uLayers;
int lay(int want, int fb) {
  return want < uLayers ? want : fb;
}
uniform float uBump;
uniform sampler2DArray uWin;
uniform float uWinOn;
uniform vec3 skyHorizon;
uniform vec4 uWinBox[9];
varying vec3 vWorld;
varying vec3 vN;
varying vec4 vFac;
varying vec4 vMat;
varying float vPart;
varying float vSnowD;
#ifdef CLOUD_SHADOW
uniform sampler2D cloudShadow;
uniform float cloudShadowAmt;
#endif
float bh21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float bnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = bh21(i), b = bh21(i + vec2(1.0, 0.0)), c = bh21(i + vec2(0.0, 1.0)), d = bh21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float bfbm(vec2 p) {
  return bnoise(p) * 0.55 + bnoise(p * 2.13 + 7.1) * 0.3 + bnoise(p * 4.37 + 3.3) * 0.15;
}
float aaStep(float e, float x, float w) {
  w = max(w, 1e-4);
  return smoothstep(e - w, e + w, x);
}
float boxMask(vec2 p, vec2 lo, vec2 hi, vec2 w) {
  w = max(w, vec2(1e-4));
  vec2 a = smoothstep(lo - w, lo + w, p) * (1.0 - smoothstep(hi - w, hi + w, p));
  return a.x * a.y;
}
vec4 layerGrad(int L, vec2 uv, vec2 du, vec2 dv) {
  float t = uTile[L];
  vec4 c = textureGrad(uTex, vec3(uv / t, float(L)), du / t, dv / t);
  vec3 lw = vec3(0.2126, 0.7152, 0.0722);
  float r = clamp(dot(c.rgb, lw) / max(dot(uMean[L], lw), 1e-3), 0.0, 3.0);
  vec3 chroma = clamp(c.rgb / max(uMean[L], vec3(0.04)), 0.0, 3.0);
  return vec4(mix(vec3(r), chroma * (r / max(dot(chroma, lw), 1e-3)), 0.25), (c.a - 0.5) * 2.0);
}
vec3 geraniums(vec2 q, float seed, float fw) {
  vec2 cs = vec2(0.075, 0.068);
  vec2 cid = floor(q / cs);
  vec2 f = fract(q / cs) - 0.5;
  float r1 = bh21(cid + seed * 13.0);
  vec2 off = vec2(bh21(cid + 7.1), bh21(cid + 3.7)) - 0.5;
  float d = length((f - off * 0.45) * cs);
  float blob = (1.0 - smoothstep(0.02, 0.03 + fw, d)) * step(0.18, r1);
  vec3 leaf = vec3(0.03, 0.075, 0.02) * (0.75 + 0.5 * r1);
  vec3 petal = r1 > 0.42 ? vec3(0.62, 0.025, 0.03) : vec3(0.52, 0.05, 0.19);
  float detail = 1.0 - smoothstep(0.02, 0.07, fw);
  return mix(mix(leaf, vec3(0.6, 0.03, 0.05), 0.42), mix(leaf, petal, blob), detail);
}
vec3 timberCol(float variant, float seed, float sunFace) {
  vec3 dark = vec3(0.04, 0.029, 0.021);
  vec3 mid = vec3(0.068, 0.046, 0.03);
  vec3 honey = vec3(0.125, 0.078, 0.042);
  vec3 c = variant < 1.5 ? mix(dark, mid, 0.4 + 0.5 * seed) : variant < 5.5 ? mix(dark, mid, seed) : mix(mid, honey, 0.5 * seed);
  return c * (1.12 - 0.3 * sunFace);
}
vec3 barnCol(float seed, float sunFace) {
  vec3 grey = vec3(0.14, 0.125, 0.105);
  vec3 brown = vec3(0.1, 0.065, 0.04);
  return mix(grey, brown, 0.3 + 0.5 * seed) * (1.1 - 0.25 * sunFace);
}
vec3 planks(vec3 base, vec2 uv, float pitch, float seed, float fw, bool vertical) {
  vec2 q = vertical ? uv.yx : uv;
  float row = floor(q.y / pitch);
  float fy = fract(q.y / pitch);
  float r = bh21(vec2(row, seed * 97.0 + 3.0));
  vec3 c = base * (0.82 + 0.36 * r);
  float grain = bnoise(vec2(q.x * 1.3 + r * 9.0, q.y * 38.0));
  float detail = 1.0 - smoothstep(0.015, 0.07, fw);
  c *= mix(1.0, 0.86 + 0.28 * grain, detail);
  float gw = max(fw / pitch, 0.02);
  float groove = 1.0 - smoothstep(0.0, 0.07 + gw, fy) * (1.0 - smoothstep(0.93 - gw, 1.0, fy));
  c *= 1.0 - groove * 0.55 * (1.0 - smoothstep(0.04, 0.16, fw));
  return c;
}
vec3 plasterBase(float seed) {
  return mix(vec3(0.7, 0.68, 0.62), vec3(0.62, 0.58, 0.49), seed * seed);
}
vec3 stoneBase(float seed) {
  return mix(vec3(0.21, 0.2, 0.18), vec3(0.3, 0.28, 0.25), seed);
}
vec3 plasterProc(vec2 uv, float seed, float fw) {
  vec3 c = plasterBase(seed);
  c *= 0.9 + 0.14 * bfbm(uv * 0.9 + seed * 17.0);
  c *= mix(1.0, 0.95 + 0.07 * bnoise(uv * 9.0), 1.0 - smoothstep(0.02, 0.1, fw));
  return c;
}
vec3 stoneProc(vec2 uv, float seed, float fw) {
  float rowH = 0.3;
  float row = floor(uv.y / rowH);
  float off = bh21(vec2(row * 7.1, seed * 13.0));
  float bw = 0.42 + 0.3 * bh21(vec2(row * 3.7, 1.3));
  float cu = uv.x / bw + off;
  vec2 f = vec2(fract(cu) * bw, fract(uv.y / rowH) * rowH);
  float r = bh21(vec2(floor(cu), row) + seed * 5.0);
  vec3 c = mix(vec3(0.19, 0.18, 0.165), vec3(0.36, 0.34, 0.3), r);
  float e = min(min(f.x, bw - f.x), min(f.y, rowH - f.y));
  float mortar = 1.0 - smoothstep(0.012, 0.035 + fw, e);
  return mix(c, vec3(0.42, 0.4, 0.36), mortar * 0.7 * (1.0 - smoothstep(0.03, 0.12, fw)));
}
vec3 roofProc(float rmat, vec3 tint, vec2 uv, float seed, float fw) {
  vec3 c = tint;
  float detail = 1.0 - smoothstep(0.03, 0.14, fw);
  if (rmat < 0.5 || rmat > 1.5 && rmat < 2.5) {
    float rowH = rmat < 0.5 ? 0.21 : 0.13;
    float row = floor(uv.y / rowH);
    float w = rmat < 0.5 ? 0.32 : 0.1 + 0.06 * bh21(vec2(row, 2.0));
    float cu = uv.x / w + 0.5 * mod(row, 2.0) + (rmat < 0.5 ? 0.0 : bh21(vec2(row, 5.0)));
    vec2 f = vec2(fract(cu), fract(uv.y / rowH));
    float r = bh21(vec2(floor(cu), row) + seed * 3.0);
    c *= mix(1.0, 0.8 + 0.34 * r, detail);
    c *= 1.0 - (1.0 - smoothstep(0.0, 0.14 + fw * 5.0, f.y)) * 0.5 * detail;
  } else if (rmat < 1.5) {
    vec2 f = vec2(fract(uv.x / 0.21), fract(uv.y / 0.33));
    float r = bh21(vec2(floor(uv.x / 0.21), floor(uv.y / 0.33)) + seed * 3.0);
    c *= mix(1.0, (0.78 + 0.3 * r) * (0.72 + 0.38 * sin(f.x * 3.14159)), detail);
    c *= 1.0 - (1.0 - smoothstep(0.0, 0.14 + fw * 4.0, f.y)) * 0.5 * detail;
  } else {
    float sm = fract(uv.x / 0.55);
    c *= 0.92 + 0.12 * bnoise(vec2(uv.x * 0.6, uv.y * 0.08) + seed * 7.0);
    c *= 1.0 + (1.0 - smoothstep(0.0, 0.025 + fw * 2.0, abs(sm - 0.5))) * 0.25 * detail;
  }
  return c;
}
vec3 bumpN(vec3 n, vec3 dpx, vec3 dpy, float dhx, float dhy, float k) {
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dhx * r1 + dhy * r2);
  vec3 o = abs(det) * n - g * k;
  float l = length(o);
  return l > 1e-8 ? o / l : n;
}
void main() {
  vec3 n = normalize(vN);
  float part = vPart;
  float sb = floor(vMat.w * 255.0 + 0.5);
  float style = floor(sb / 32.0);
  float rmat = floor(mod(sb, 32.0) / 8.0);
  float variant = mod(sb, 8.0);
  float seed = vMat.z;
  vec2 shade = terrainShade(vWorld);
#ifdef CLOUD_SHADOW
  shade.r *= mix(1.0, texture2D(cloudShadow, (vWorld.xz + 7000.0) / 14000.0).r, cloudShadowAmt);
#endif
  vec3 V = normalize(cameraPosition - vWorld);
  float dist = length(cameraPosition - vWorld);
  float sunFace = clamp(dot(normalize(vec2(n.x, n.z) + 1e-4), vec2(-0.4785, 0.8781)), 0.0, 1.0);
  float geranium = clamp(dot(seasonWeights, vec4(1.0, 0.3, 0.0, 0.6)), 0.0, 1.0);
  float bumpK = uBump * (1.0 - smoothstep(18.0, 70.0, dist));
  bool useTex = uTexOn > 0.5 && uDetail > 0.5;
  vec3 albedo = vec3(0.3);
  float ao = 1.0;
  float sunMask = 1.0;
  float glass = 0.0;
  float paneV = 1.0;
  float lit = 0.0;
  float snow = 0.0;
  float hgt = 0.0;
  if (part < 0.5) {
    float u = vFac.x, v = vFac.y, w = vFac.z, e = vFac.w;
    vec2 wuv = vec2(u, v);
    vec2 du = dFdx(wuv), dv = dFdy(wuv);
    float fw = max(length(vec2(du.x, dv.x)), length(vec2(du.y, dv.y)));
    float ridgeD = vMat.x * 255.0 / 8.0;
    int bits = int(vMat.y * 255.0 + 0.5);
    int pc = bits & 7;
    bool hasBalc = (bits & 8) != 0;
    int shut = (bits >> 4) & 3;
    if (shut == 2 && fract(seed * 7.13) > 0.18) shut = 1;
    bool chevron = (bits & 64) != 0 && fract(seed * 3.71) > 0.75;
    bool whiteFrame = (bits & 128) != 0;
    float plinth = pc == 0 ? 0.0 : pc == 1 ? 0.7 : pc == 2 ? 0.9 : pc == 3 ? 2.7 : pc == 4 ? 3.0 : pc == 5 ? 5.4 : 99.0;
    float halfW = max(w * 0.5, 0.01);
    float topU = e + ridgeD * max(0.0, 1.0 - abs(u - halfW) / halfW);
    bool isBarn = style > 0.5 && style < 1.5;
    bool plasterAll = (style > 1.5 && style < 2.5) || (style > 3.5 && style < 4.5) || (style > 2.5 && style < 3.5 && plinth > 50.0);
    vec2 off = vec2(seed * 7.31, seed * 3.17) * 4.0;
    vec3 timber = isBarn ? barnCol(seed, sunFace) : timberCol(variant, seed, sunFace);
    float stoneTop = isBarn || plinth < 1.5 ? plinth : min(plinth, 0.55);
    int zone = v < 0.0 ? 2 : plasterAll ? (v < 0.45 && style < 4.5 ? 2 : 1) : v < stoneTop ? 2 : v < plinth ? 1 : 0;
    if (style > 4.5 && style < 5.5) zone = 1;
    if (style > 5.5 && style < 6.5) zone = 2;
    if (useTex) {
      vec4 t;
      if (zone == 0) { t = layerGrad(isBarn ? (variant > 3.5 ? lay(9, 1) : 1) : (variant < 1.5 || variant > 5.5 ? lay(8, 0) : 0), wuv + off, du, dv); albedo = timber * t.rgb; }
      else if (zone == 1) { t = layerGrad(seed > 0.62 ? lay(10, 2) : 2, wuv + off, du, dv); albedo = plasterBase(seed) * t.rgb; }
      else { t = layerGrad(3, wuv + off, du, dv); albedo = stoneBase(seed) * t.rgb; }
      hgt = t.a;
      ao *= 0.82 + 0.18 * t.a;
    } else {
      if (zone == 0) albedo = planks(timber, wuv, isBarn ? 0.16 : 0.18, seed, fw, isBarn && variant > 3.5);
      else if (zone == 1) albedo = plasterProc(wuv, seed, fw);
      else albedo = stoneProc(wuv, seed, fw);
    }
    if (style > 4.5 && style < 5.5) albedo *= vec3(0.62, 0.64, 0.66);
    if (style > 4.5 && style < 5.5 && variant > 6.5) {
      float seamU = fract(u / 0.62);
      float sw = max(fw / 0.62, 0.02);
      float seam = 1.0 - smoothstep(0.0, 0.06 + sw, seamU) * (1.0 - smoothstep(0.94 - sw, 1.0, seamU));
      float band = 1.0 - smoothstep(0.0, 0.03 + fw, abs(fract(v / 2.4) - 0.5) - 0.47);
      albedo = vec3(0.2, 0.21, 0.2) * (0.85 + 0.25 * bfbm(vec2(u * 0.3, v * 0.08) + seed * 5.0));
      albedo *= 1.0 - 0.3 * max(seam, band * 0.6) * (1.0 - smoothstep(0.05, 0.25, fw));
      albedo *= 1.0 - 0.25 * (1.0 - smoothstep(-0.2, 1.0, v));
    }
    float corner = (1.0 - smoothstep(0.12, 0.22, u)) + smoothstep(w - 0.22, w - 0.12, u);
    if (zone == 0) albedo *= 1.0 - 0.22 * clamp(corner, 0.0, 1.0) * (1.0 - smoothstep(0.05, 0.2, fw));
    float grime = 1.0 - smoothstep(-0.2, 1.4, v);
    albedo *= 1.0 - 0.3 * grime;
    if (zone == 1) albedo *= 1.0 - 0.12 * smoothstep(0.6, 0.9, bnoise(vec2(u * 2.0, v * 0.25) + seed * 11.0)) * (1.0 - smoothstep(0.0, 4.0, v));
    bool timberZone = zone == 0;
    float floorH = style > 1.5 && style < 4.5 ? 3.0 : 2.65;
    float spacing = isBarn ? 3.6 : style > 2.5 && style < 3.5 ? 2.5 : style > 3.5 && style < 4.5 ? 3.6 : 2.35;
    float winW = isBarn ? 0.5 : style > 3.5 && style < 4.5 ? 1.1 : 0.95;
    float winH = isBarn ? 0.5 : style > 3.5 && style < 4.5 ? 2.6 : 1.3;
    float sill = isBarn ? 1.5 : 0.95;
    float nCols = floor((w - 0.5) / spacing);
    bool noWin = style > 4.5 || w < 1.6;
    if (!noWin && nCols >= 1.0 && v > 0.2) {
      float margin = (w - nCols * spacing) * 0.5;
      float cu = u - margin;
      float col = floor(cu / spacing);
      float fu = cu - (col + 0.5) * spacing;
      float k = floor(v / floorH);
      float fv = v - k * floorH;
      float present = step(0.0, col) * step(col, nCols - 1.0);
      float rnd = bh21(vec2(col + seed * 31.0, k + w * 3.1));
      present *= step(isBarn ? 0.6 : 0.12, rnd);
      float winTop = v - fv + sill + winH;
      present *= step(winTop, topU - 0.45);
      float shutW = shut > 0 && !isBarn ? 0.48 : 0.0;
      float ext = winW * 0.5 + shutW;
      float coverage = present * (winW * winH + shutW * 2.0 * winH) / (spacing * floorH);
      vec3 frameCol = whiteFrame ? vec3(0.58, 0.57, 0.53) : vec3(0.2, 0.12, 0.065);
      vec3 shutCol = shut == 1 ? vec3(0.035, 0.12, 0.045) : shut == 2 ? vec3(0.22, 0.028, 0.02) : vec3(0.075, 0.042, 0.022);
      vec3 glassCol = vec3(0.018, 0.022, 0.027);
      vec3 avg = mix(glassCol, frameCol, 0.22);
      if (shutW > 0.0) avg = mix(avg, shutCol, 0.45);
      float detail = uDetail > 0.5 ? 1.0 - smoothstep(0.12, 0.4, fw) : 0.0;
      vec3 farC = mix(albedo, avg, coverage * 0.85);
      vec3 nearC = albedo;
      float aw = fw * 0.75;
      bool atlas = uWinOn > 0.5 && fw < 0.25 && uDetail > 0.5;
      float cellW = 0.0;
      int cell = 3;
      if (atlas) {
        bool flower = !isBarn && timberZone && geranium > 0.3 && bh21(vec2(col + 4.0, k + seed * 7.0)) < 0.6 * geranium;
        cell = isBarn ? 6 : shut == 1 ? 0 : shut == 3 ? 1 : shut == 2 ? 2 : flower ? 4 : style > 2.5 && style < 3.5 ? 5 : 3;
        vec4 bx = uWinBox[cell];
        float hh = winH * bx.w;
        cellW = hh * bx.z;
        ext = max(ext, cellW * 0.5);
      }
      if (atlas && present > 0.5 && abs(fu) < cellW * 0.5 && fv > sill - winH * (uWinBox[cell].w - 1.0) * 0.5 - 0.02 && fv < sill + winH + winH * (uWinBox[cell].w - 1.0) * 0.5 + 0.02) {
        vec4 bx = uWinBox[cell];
        float hh = winH * bx.w;
        float y0 = sill - (hh - winH) * 0.5;
        vec2 wuv2 = vec2(fu / cellW + 0.5, (fv - y0) / hh);
        vec2 gdx = dFdx(wuv2), gdy = dFdy(wuv2);
        vec4 ws = textureGrad(uWin, vec3(wuv2, float(cell)), gdx, gdy);
        vec4 ww = textureGrad(uWin, vec3(wuv2, float(cell + 9)), gdx, gdy);
        vec4 wt = mix(ws, ww, clamp(seasonWeights.z, 0.0, 1.0));
        nearC = mix(nearC, wt.rgb * 0.9, wt.a);
        float lum = dot(wt.rgb, vec3(0.2126, 0.7152, 0.0722));
        float wmx = max(wt.r, max(wt.g, wt.b));
        float wsat = (wmx - min(wt.r, min(wt.g, wt.b))) / max(wmx, 0.004);
        float gl = wt.a * (1.0 - smoothstep(0.012, 0.035, lum)) * (1.0 - smoothstep(0.15, 0.35, wsat));
        glass = gl * detail;
        paneV = 0.55 + 0.9 * bh21(floor(wuv2 * vec2(2.0, 2.0)) + vec2(col * 1.3 + seed * 7.0, k * 2.1));
        hgt = mix(hgt, -0.4, wt.a);
        lit = gl * step(0.95, bh21(vec2(col * 3.1 + seed * 5.0, k * 1.7 + w))) * seasonWeights.z;
      } else if (!atlas && present > 0.5 && abs(fu) < ext + 0.05 && fv > sill - 0.34 && fv < sill + winH + 0.12) {
        vec2 p = vec2(fu, fv - sill);
        float inWin = boxMask(p, vec2(-winW * 0.5, 0.0), vec2(winW * 0.5, winH), vec2(aw));
        float inGlass = boxMask(p, vec2(-winW * 0.5 + 0.075, 0.075), vec2(winW * 0.5 - 0.075, winH - 0.075), vec2(aw));
        float mull = (1.0 - aaStep(0.035, abs(p.x), aw)) + (1.0 - aaStep(0.03, abs(p.y - winH * 0.62), aw));
        inGlass *= 1.0 - clamp(mull, 0.0, 1.0) * (isBarn ? 0.0 : 1.0);
        float sills = boxMask(p, vec2(-winW * 0.5 - 0.06, -0.09), vec2(winW * 0.5 + 0.06, 0.0), vec2(aw));
        nearC = mix(nearC, frameCol, max(inWin, sills));
        float h2 = bh21(vec2(col * 1.7 + seed, k * 2.3));
        float curtain = step(0.55, h2) * smoothstep(winH * 0.55, winH * 0.9, p.y) * 0.5;
        nearC = mix(nearC, mix(glassCol, vec3(0.32, 0.3, 0.26), curtain), inGlass);
        glass = inGlass * detail;
        lit = inGlass * step(0.95, bh21(vec2(col * 3.1 + seed * 5.0, k * 1.7 + w))) * seasonWeights.z;
        if (shutW > 0.0) {
          float sx = abs(p.x) - winW * 0.5 - 0.02;
          float inShut = boxMask(vec2(sx, p.y), vec2(0.0, 0.0), vec2(shutW - 0.04, winH), vec2(aw));
          float louv = 0.8 + 0.2 * aaStep(0.5, fract(p.y * 11.0), 0.15 + fw * 11.0);
          vec3 sc = shutCol * louv;
          if (chevron) {
            float st = fract((sx * (p.x > 0.0 ? 1.0 : -1.0) + p.y) * 2.6);
            sc = mix(vec3(0.24, 0.025, 0.018), vec3(0.62, 0.6, 0.56), aaStep(0.5, st, 0.08 + fw * 2.6)) * louv;
          }
          nearC = mix(nearC, sc, inShut);
        }
        if (!isBarn && timberZone && geranium > 0.01 && bh21(vec2(col + 4.0, k + seed * 7.0)) < 0.6 * geranium + 0.05) {
          float bx = boxMask(p, vec2(-winW * 0.5 - 0.04, -0.32), vec2(winW * 0.5 + 0.04, -0.09), vec2(aw));
          nearC = mix(nearC, vec3(0.09, 0.05, 0.03), bx);
          float bush = boxMask(p, vec2(-winW * 0.5 - 0.02, -0.12), vec2(winW * 0.5 + 0.02, 0.1 + 0.08 * bnoise(vec2(p.x * 5.0, seed * 9.0))), vec2(aw));
          nearC = mix(nearC, geraniums(p + vec2(seed * 3.0, 0.0), seed, fw), bush * geranium);
        }
        if (inWin > 0.01) hgt = mix(hgt, -0.6, inGlass) ;
      }
      farC = mix(farC, mix(farC, vec3(0.62, 0.03, 0.03), 0.18 * geranium), timberZone && !isBarn ? coverage : 0.0);
      albedo = mix(farC, nearC, detail);
    }
    if (!noWin && !isBarn && style < 4.5 && w > 3.0 && v > -0.1 && v < 2.3) {
      float dpos = floor(bh21(vec2(seed * 13.0, w)) * max(1.0, floor(w / 2.0))) * 2.0 + 1.4;
      if (dpos + 0.6 < w - 0.4 && bh21(vec2(w * 1.3, seed * 3.0)) < 0.35) {
        float dm = boxMask(vec2(u, v), vec2(dpos - 0.5, -0.05), vec2(dpos + 0.5, 2.1), vec2(fw * 0.75));
        vec3 dc = planks(vec3(0.14, 0.075, 0.035), vec2(v, u), 0.12, seed + 1.0, fw, false);
        albedo = mix(albedo, dc, dm * (1.0 - smoothstep(0.15, 0.4, fw)));
      }
    }
    if (timberZone && !isBarn && seasonWeights.y > 0.01 && w > 4.0 && v > -0.2 && v < 1.7 && bh21(vec2(seed * 3.3, w * 0.7)) < 0.3) {
      float wx0 = 0.6 + bh21(vec2(w, seed)) * max(0.0, w - 3.2);
      float wm = boxMask(vec2(u, v), vec2(wx0, -0.2), vec2(wx0 + 1.8, 1.55), vec2(fw));
      vec2 lc = vec2(u - wx0, v) / 0.16;
      vec2 cell = floor(lc + vec2(0.5 * mod(floor(lc.y), 2.0), 0.0));
      vec2 fc = fract(lc + vec2(0.5 * mod(floor(lc.y), 2.0), 0.0)) - 0.5;
      float ring = length(fc);
      vec3 logEnd = mix(vec3(0.36, 0.24, 0.12), vec3(0.22, 0.14, 0.07), bh21(cell)) * (1.0 - 0.6 * smoothstep(0.36, 0.5, ring));
      albedo = mix(albedo, logEnd, wm * seasonWeights.y * (1.0 - smoothstep(0.05, 0.2, fw)));
    }
    vec3 sd = normalize(sunDir);
    float sn = dot(sd, n);
    float band = 1.15 * sd.y / max(sn, 0.06);
    sunMask *= 1.0 - smoothstep(topU - band - 0.12, topU - band + 0.12, v);
    ao *= 0.6 + 0.4 * smoothstep(-0.3, 1.4, v);
    ao *= 1.0 - 0.35 * smoothstep(topU - 1.6, topU - 0.1, v);
    if (hasBalc) {
      float bm = 0.45 + 0.3 * fract(seed * 7.13);
      float bd = 1.05 + 0.35 * fract(seed * 3.71);
      if (u > bm && u < w - bm && v > 2.0) {
        float fl0 = style > 2.5 && style < 3.5 ? 3.0 : 2.7;
        float fls = style > 2.5 && style < 3.5 ? 3.0 : 2.65;
        float k2 = floor((v - fl0) / fls + 1.0);
        float fl = fl0 + k2 * fls;
        if (fl + 1.05 < e + 0.15 && v < fl) {
          float bb = bd * sd.y / max(sn, 0.06);
          sunMask *= 1.0 - smoothstep(fl - bb - 0.15, fl - bb + 0.15, v);
          ao *= 1.0 - 0.3 * smoothstep(fl - 0.9, fl, v);
        }
      }
    }
  } else if (part < 1.5) {
    vec2 ruv = vFac.xy;
    vec2 du = dFdx(ruv), dv = dFdy(ruv);
    float fw = max(length(vec2(du.x, dv.x)), length(vec2(du.y, dv.y)));
    vec3 tint = vMat.rgb * vMat.rgb * 0.92;
    if (rmat > 0.5 && rmat < 1.5) tint = mix(vec3(dot(tint, vec3(0.3, 0.55, 0.15))), tint, 0.65) * vec3(0.8, 0.7, 0.66);
    float tl = dot(tint, vec3(0.2126, 0.7152, 0.0722));
    tint *= min(1.0, (rmat > 2.5 ? 0.3 : 0.11) / max(tl, 1e-3));
    if (useTex) {
      int L = rmat < 0.5 ? 4 : rmat < 1.5 ? (vMat.r - vMat.b > 0.09 ? 5 : lay(11, 5)) : rmat < 2.5 ? 7 : 6;
      vec4 t = layerGrad(L, ruv, du, dv);
      albedo = tint * t.rgb;
      hgt = t.a;
      ao *= 0.8 + 0.2 * t.a;
    } else {
      albedo = roofProc(rmat, tint, ruv, seed, fw);
    }
    float streak = bnoise(vec2(ruv.x * 2.7 + seed * 11.0, ruv.y * 0.22));
    albedo *= 0.9 + 0.16 * streak;
    albedo *= 0.88 + 0.24 * bh21(floor(vMat.rg * 255.0 + vMat.b * 31.0) * 0.137);
    if (rmat < 2.5) {
      float rowP = rmat < 0.5 ? 0.62 : rmat < 1.5 ? 0.66 : 0.5;
      float rf = fract(ruv.y / rowP);
      float rw = max(fw / rowP, 0.02);
      float rowLine = 1.0 - smoothstep(0.0, 0.16 + rw * 1.5, rf) * (1.0 - smoothstep(0.92 - rw, 1.0, rf));
      float rowVis = 1.0 - smoothstep(0.08, 0.35, fw);
      albedo *= 1.0 - 0.24 * rowLine * rowVis;
      ao *= 1.0 - 0.12 * rowLine * rowVis;
    }
    float ridgeBand = 1.0 - smoothstep(0.12, 0.3 + fw, vFac.z);
    albedo = mix(albedo, albedo * vec3(0.55, 0.53, 0.52), ridgeBand * step(0.001, vFac.z + 0.001) * (rmat > 2.5 ? 0.4 : 1.0));
    float damp = smoothstep(0.62, 0.8, bfbm(ruv * 0.25 + seed * 5.0)) * (seasonWeights.y * 0.8 + seasonWetness * 0.4);
    albedo *= 1.0 - 0.3 * clamp(damp, 0.0, 1.0);
    albedo *= 1.0 - 0.18 * seasonWetness;
    float j = (bnoise(vWorld.xz * 0.045) - 0.5) * 0.8 + (bnoise(vWorld.xz * 0.25) - 0.5) * 0.3;
    snow = seasonSnow(vWorld, n, shade.r, j) * smoothstep(0.78, 0.85, n.y);
    snow = smoothstep(0.2, 0.6, snow + (bnoise(ruv * 1.7) - 0.5) * 0.3 * snow);
    snow = max(snow, clamp(vSnowD / 0.3, 0.0, 1.0));
  } else if (part < 2.5) {
    vec2 q = vFac.xy;
    float fw = length(vec2(dFdx(q.y), dFdy(q.y)));
    albedo = planks(vec3(0.1, 0.06, 0.034) * (0.9 + 0.2 * seed), vec2(q.y, q.x), 0.14, seed, fw, false);
    ao = 0.7;
    float rs = 0.9;
    float rx = fract(q.x / rs) * rs;
    float rw = 0.13;
    float raft = aaStep(0.0, rx, fw) * (1.0 - aaStep(rw, rx, fw + 0.004));
    float rEdge = smoothstep(rw + 0.07, rw, rx) * step(rw, rx);
    albedo = mix(albedo, timberCol(variant, seed, sunFace) * 1.35, raft);
    ao *= mix(1.0, 0.55, rEdge * (1.0 - raft));
    ao = mix(ao, 0.95, raft);
  } else if (part < 3.5) {
    float fw = length(vec2(dFdx(vFac.y), dFdy(vFac.y)));
    albedo = vec3(0.085, 0.052, 0.03) * (0.9 + 0.2 * seed);
    float frac = vSnowD / (vSnowD + 0.22);
    snow = (1.0 - aaStep(frac * 0.22, vFac.y, fw + 0.004)) * step(0.01, vSnowD);
    ao *= mix(1.0, 0.8, snow * smoothstep(frac * 0.5, frac, vFac.y / 0.22));
  } else if (part < 4.5) {
    vec2 q = vFac.xy;
    float fw = max(length(vec2(dFdx(q.x), dFdy(q.x))), length(vec2(dFdx(q.y), dFdy(q.y))));
    albedo = planks(timberCol(variant, seed, sunFace) * 1.1, q, 0.14, seed + 2.0, fw, false);
    if (n.y > 0.8) {
      float j = (bnoise(vWorld.xz * 0.5) - 0.5) * 0.6;
      snow = smoothstep(0.2, 0.6, seasonSnow(vWorld, n, shade.r, j));
    }
  } else if (part < 5.5 && vFac.w > 1.5) {
    vec2 q = vFac.xy;
    float key = floor((vWorld.y - q.y * 0.75) / 2.6);
    if (uWinOn < 0.5 || geranium < 0.02 || bh21(vec2(seed * 9.0, key)) > 0.65 * geranium + 0.05) discard;
    float tw = 1.15;
    vec4 acc = vec4(0.0);
    for (int j = 0; j < 2; j++) {
      float sx = q.x / tw + float(j) * 0.5;
      float ti = floor(sx);
      float fx = fract(sx);
      float hr = bh21(vec2(ti * 1.7 + float(j) * 5.3, seed * 11.0 + key));
      if (hr > 0.5) fx = 1.0 - fx;
      vec2 fuv = vec2(mix(0.07, 0.93, fx), mix(0.0, 0.43, q.y + (hr - 0.5) * 0.05));
      vec2 gx = dFdx(fuv), gy = dFdy(fuv);
      vec4 t = textureGrad(uWin, vec3(fuv, 18.0), gx, gy);
      float edge = smoothstep(0.0, 0.12, fx) * smoothstep(1.0, 0.88, fx);
      float keep = step(0.24, bh21(vec2(ti * 3.1 + float(j) * 1.9, seed * 5.0 + key * 1.3)));
      t.a *= edge * keep;
      float plant = max(step(1.6 * max(t.g, t.b), t.r) * step(0.04, t.r), step(max(t.r, t.b) * 1.05, t.g));
      t.a *= mix(1.0, plant, smoothstep(0.2, 0.3, fuv.y));
      t.rgb *= 0.85 + 0.3 * hr;
      if (t.a > acc.a) acc = t;
    }
    if (acc.a < 0.45) discard;
    albedo = acc.rgb * 0.9;
    ao = 0.8 + 0.2 * q.y;
  } else if (part < 5.5) {
    vec2 q = vFac.xy;
    float fw = max(length(vec2(dFdx(q.x), dFdy(q.x))), length(vec2(dFdx(q.y), dFdy(q.y))));
    vec3 tc = timberCol(variant, seed, sunFace);
    float pw = 0.115;
    float pi = floor(q.x / pw);
    float fx = fract(q.x / pw);
    vec3 c = tc * (0.85 + 0.3 * bh21(vec2(pi, seed * 17.0)));
    float slit = 1.0 - aaStep(0.06, fx, fw / pw + 0.02) * (1.0 - aaStep(0.94, fx, fw / pw + 0.02));
    vec2 cp = vec2((fx - 0.5) * pw, q.y - 0.55);
    float hole = 1.0 - smoothstep(0.03, 0.035 + fw, length(cp * vec2(1.0, 0.75)));
    hole *= step(0.5, mod(pi, 2.0));
    float detail = 1.0 - smoothstep(0.02, 0.1, fw);
    c *= 1.0 - max(slit * 0.45, hole * 0.85) * detail;
    c = mix(c, tc * 0.8, aaStep(0.93, q.y, fw));
    albedo = c;
    if (uWinOn < 0.5 && vFac.w < 0.5 && geranium > 0.01 && bh21(vec2(seed * 9.0, floor(vWorld.y / 2.6))) < 0.65 * geranium + 0.05) {
      float bush = smoothstep(0.72, 0.78, q.y + 0.08 * bnoise(vec2(q.x * 4.0, seed * 9.0))) * (1.0 - smoothstep(1.08, 1.14, q.y));
      albedo = mix(albedo, geraniums(q, seed + 0.5, fw), bush * geranium);
    }
    ao = 0.85;
  } else if (part > 8.5) {
    vec2 q = vFac.xy;
    float fw = max(length(vec2(dFdx(q.x), dFdy(q.x))), length(vec2(dFdx(q.y), dFdy(q.y))));
    if (vFac.z > 0.5) {
      float row = floor(q.y / 0.165);
      vec2 cq = vec2(q.x / 0.18 + mod(row, 2.0) * 0.5, q.y / 0.165);
      vec2 ci = floor(cq);
      vec2 f = (fract(cq) - 0.5) * vec2(0.18, 0.165);
      float r = 0.07 + 0.022 * bh21(ci + seed * 13.0);
      float dl = length(f + (vec2(bh21(ci + 1.7), bh21(ci + 4.3)) - 0.5) * 0.02);
      float inLog = 1.0 - smoothstep(r - 0.006 - fw, r + fw, dl);
      float rim = smoothstep(r - 0.022 - fw, r - 0.006, dl);
      vec3 endC = mix(vec3(0.5, 0.36, 0.2), vec3(0.42, 0.38, 0.33), bh21(ci + 3.1) * 0.8) * (0.9 + 0.1 * sin(dl * 140.0));
      endC = mix(endC, vec3(0.16, 0.1, 0.06), rim);
      albedo = mix(vec3(0.025, 0.018, 0.012), endC, inLog);
    } else {
      albedo = vec3(0.13, 0.085, 0.05) * (0.75 + 0.5 * bnoise(vec2(q.x * 0.8, q.y * 14.0) + seed * 5.0));
      if (n.y > 0.8) {
        float j = (bnoise(vWorld.xz * 0.5) - 0.5) * 0.6;
        snow = smoothstep(0.2, 0.6, seasonSnow(vWorld, n, shade.r, j));
      }
    }
    ao = 0.82;
  } else if (part > 7.5) {
    vec3 tint = vMat.rgb * vMat.rgb * 0.92;
    albedo = tint * vec3(0.55, 0.52, 0.5) * (0.85 + 0.3 * bnoise(vec2(vFac.x * 3.0, seed * 7.0)));
    float j = (bnoise(vWorld.xz * 0.045) - 0.5) * 0.8;
    snow = smoothstep(0.2, 0.6, seasonSnow(vWorld, n, shade.r, j) * smoothstep(0.6, 0.8, n.y));
    snow = max(snow, clamp(vSnowD / 0.3, 0.0, 1.0));
  } else if (part > 6.5) {
    albedo = vec3(0.62, 0.7, 0.78);
    float fres = pow(max(1.0 - clamp(abs(dot(V, n)), 0.0, 1.0), 0.0), 2.0);
    albedo = mix(albedo, vec3(0.85, 0.9, 0.95), fres);
    ao = 0.9;
  } else {
    float fw = length(vec2(dFdx(vFac.y), dFdy(vFac.y)));
    albedo = plasterBase(0.4) * (0.9 + 0.1 * bnoise(vFac.xy * 6.0));
    albedo *= 1.0 - 0.75 * smoothstep(-0.45, -0.05, vFac.y);
    if (n.y > 0.8) {
      albedo = vec3(0.05);
      snow = smoothstep(0.2, 0.6, seasonSnow(vWorld, n, shade.r, 0.0));
    }
  }
  albedo = max(albedo, vec3(0.012));
  float sn1 = bnoise(vWorld.xz * 1.7 + vWorld.y * 0.3), sn2 = bnoise(vWorld.xz * 5.3 - vWorld.y);
  hgt = mix(hgt, (sn1 * 0.7 + sn2 * 0.3) * 1.2 - 0.6, snow);
  vec3 dpx = dFdx(vWorld), dpy = dFdy(vWorld);
  float dhx = dFdx(hgt), dhy = dFdy(hgt);
  float bk = bumpK * (1.0 - 0.55 * snow);
  if (bk > 0.0) n = bumpN(n, dpx, dpy, dhx, dhy, bk);
  vec3 snowAlb = vec3(0.86, 0.88, 0.91) * (0.95 + 0.06 * sn1 + 0.03 * sn2);
  albedo = mix(albedo, snowAlb, snow);
  float lam = max(dot(n, normalize(sunDir)), 0.0) * sunMask;
  vec3 col = terrainLightL(albedo, n, shade, ao, lam);
  if (glass > 0.0) {
    float fres = 0.05 + 0.5 * pow(max(1.0 - clamp(dot(V, n), 0.0, 1.0), 0.0), 5.0);
    float ry = reflect(-V, n).y;
    vec3 refl = mix(skyHorizon * vec3(0.16, 0.2, 0.17), skyHorizon * 1.1, smoothstep(-0.25, 0.3, ry)) * (0.6 + 0.4 * shade.g) * paneV;
    fres = min(1.0, fres * (1.0 + 1.6 * smoothstep(-0.1, 0.4, ry)));
    col = mix(col, refl, fres * glass);
    col += vec3(0.55, 0.32, 0.12) * 0.22 * lit;
  }
#ifdef TS_FOG_RAMP
  col = terrainFogS(col, vWorld, shade.r);
#else
  col = terrainFog(col, vWorld);
#endif
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function decodeCell(rec, buf) {
  const nv = rec.verts;
  const pos = new Uint16Array(buf, 0, nv * 4);
  const nrm = new Int8Array(buf, nv * 8, nv * 4);
  const fac = new Int16Array(buf, nv * 12, nv * 4);
  const mat = new Uint8Array(buf, nv * 20, nv * 4);
  const ibBytes = rec.idx * (rec.u32 ? 4 : 2);
  const idx = rec.u32 ? new Uint32Array(buf, nv * 24, rec.idx) : new Uint16Array(buf, nv * 24, rec.idx);
  const balcOff = nv * 24 + ibBytes + (ibBytes % 4 ? 4 - (ibBytes % 4) : 0);
  const balc = new Uint32Array(buf, balcOff, rec.balc || 0);
  return { nv, pos, nrm, fac, mat, idx, balc };
}

function buildExtras(rec, d, opt) {
  const [ox, oy, oz] = rec.o;
  const [sx, sy, sz] = rec.s;
  const P = [], N = [], F = [], M = [], I = [], I2 = [];
  let nv = d.nv;
  const qx = (x) => Math.max(0, Math.min(65535, Math.round((x - ox) / sx)));
  const qy = (y) => Math.max(0, Math.min(65535, Math.round((y - oy) / sy)));
  const qz = (z) => Math.max(0, Math.min(65535, Math.round((z - oz) / sz)));
  const q16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32)));
  const wx = (i) => ox + d.pos[i * 4] * sx, wy = (i) => oy + d.pos[i * 4 + 1] * sy, wz = (i) => oz + d.pos[i * 4 + 2] * sz;
  const vert = (x, y, z, n, part, f, mat, bidx) => {
    P.push(qx(x), qy(y), qz(z), bidx);
    N.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), part);
    F.push(q16(f[0]), q16(f[1]), q16(f[2]), q16(f[3]));
    M.push(mat[0], mat[1], mat[2], mat[3]);
    return nv++;
  };
  const partOf = (i) => d.nrm[i * 4 + 3];
  const under = new Int32Array(d.nv).fill(-1);
  const edges = new Map();
  const roofTri = [];
  for (let t = 0; t < d.idx.length; t += 3) {
    const a = d.idx[t], b = d.idx[t + 1], c = d.idx[t + 2];
    if (partOf(a) !== PART.roof) continue;
    const st = d.mat[a * 4 + 3];
    const style = st >> 5;
    if (style === 5 && d.nrm[a * 4 + 1] > 125) continue;
    roofTri.push(a, b, c);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = p < q ? p + ',' + q : q + ',' + p;
      const e = edges.get(k);
      if (e) e.n++;
      else edges.set(k, { n: 1, a: p, b: q, c: p === a ? (q === b ? c : b) : p === b ? (q === c ? a : c) : (q === a ? b : a) });
    }
  }
  const pkey = (i) => d.pos[i * 4] + ':' + d.pos[i * 4 + 1] + ':' + d.pos[i * 4 + 2];
  const bound = [];
  const posPairs = new Map();
  for (const e of edges.values()) {
    if (e.n !== 1) continue;
    bound.push(e);
    const k = pkey(e.a) + '|' + pkey(e.b);
    posPairs.set(k, e);
  }
  const nrmOf = (i) => [d.nrm[i * 4] / 127, d.nrm[i * 4 + 1] / 127, d.nrm[i * 4 + 2] / 127];
  const facOf = (i) => [d.fac[i * 4] / 32, d.fac[i * 4 + 1] / 32, d.fac[i * 4 + 2] / 32, d.fac[i * 4 + 3] / 32];
  const matOf = (i) => [d.mat[i * 4], d.mat[i * 4 + 1], d.mat[i * 4 + 2], d.mat[i * 4 + 3]];
  const extOf = (st) => st === 0 ? 1.0 : st === 1 ? 0.8 : st === 3 ? 0.6 : st === 2 ? 0.45 : st === 4 ? 0.25 : st === 6 ? 0.3 : 0;
  const pdir = new Map();
  for (const e of bound) {
    if (posPairs.has(pkey(e.b) + '|' + pkey(e.a))) continue;
    const n = nrmOf(e.a);
    if (n[1] < 0.3 || n[1] > 0.96) continue;
    const ext = extOf(d.mat[e.a * 4 + 3] >> 5);
    if (ext <= 0) continue;
    const A = [wx(e.a), wy(e.a), wz(e.a)], B = [wx(e.b), wy(e.b), wz(e.b)], C = [wx(e.c), wy(e.c), wz(e.c)];
    const dir = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    let ox = dir[1] * n[2] - dir[2] * n[1], oz = dir[0] * n[1] - dir[1] * n[0];
    const ol = Math.hypot(ox, oz);
    if (ol < 1e-6) continue;
    ox /= ol; oz /= ol;
    if ((C[0] - (A[0] + B[0]) / 2) * ox + (C[2] - (A[2] + B[2]) / 2) * oz > 0) { ox = -ox; oz = -oz; }
    const amt = ext * (0.8 + 0.4 * ((d.mat[e.a * 4 + 2] / 255 * 7.31) % 1));
    for (const i of [e.a, e.b]) {
      const k = pkey(i);
      let L = pdir.get(k);
      if (!L) { L = { ids: new Set(), dirs: [] }; pdir.set(k, L); }
      L.ids.add(i);
      if (!L.dirs.some((q) => q[0] * ox + q[1] * oz > 0.9)) L.dirs.push([ox, oz, amt]);
    }
  }
  for (const L of pdir.values()) {
    let dx = 0, dz = 0;
    for (const q of L.dirs) { dx += q[0] * q[2]; dz += q[1] * q[2]; }
    for (const i of L.ids) {
      const n = nrmOf(i);
      if (n[1] < 0.3) continue;
      const dy = -(n[0] * dx + n[2] * dz) / n[1];
      const x = wx(i) + dx, y = wy(i) + dy, z = wz(i) + dz;
      d.pos[i * 4] = qx(x); d.pos[i * 4 + 1] = qy(y); d.pos[i * 4 + 2] = qz(z);
    }
  }
  if (pdir.size) {
    posPairs.clear();
    for (const e of bound) posPairs.set(pkey(e.a) + '|' + pkey(e.b), e);
  }
  const capDone = new Set();
  for (const e of bound) {
    const rk = pkey(e.b) + '|' + pkey(e.a);
    const o = posPairs.get(rk);
    if (!o) continue;
    const key = pkey(e.a) < pkey(e.b) ? pkey(e.a) + '|' + pkey(e.b) : rk;
    if (capDone.has(key)) continue;
    capDone.add(key);
    const A = [wx(e.a), wy(e.a), wz(e.a)], B = [wx(e.b), wy(e.b), wz(e.b)];
    const n1 = [d.nrm[e.a * 4] / 127, d.nrm[e.a * 4 + 1] / 127, d.nrm[e.a * 4 + 2] / 127];
    const n2 = [d.nrm[o.a * 4] / 127, d.nrm[o.a * 4 + 1] / 127, d.nrm[o.a * 4 + 2] / 127];
    const C1 = [wx(e.c), wy(e.c), wz(e.c)];
    const M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
    if ((C1[0] - M[0]) * n2[0] + (C1[1] - M[1]) * n2[1] + (C1[2] - M[2]) * n2[2] > -0.05) continue;
    const dir = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const el = Math.hypot(dir[0], dir[1], dir[2]);
    if (el < 0.4) continue;
    const m = [d.mat[e.a * 4], d.mat[e.a * 4 + 1], d.mat[e.a * 4 + 2], d.mat[e.a * 4 + 3]], bi = d.pos[e.a * 4 + 3];
    const C2 = [wx(o.c), wy(o.c), wz(o.c)];
    for (const [nn, CC] of [[n1, C1], [n2, C2]]) {
      let side = [nn[1] * dir[2] - nn[2] * dir[1], nn[2] * dir[0] - nn[0] * dir[2], nn[0] * dir[1] - nn[1] * dir[0]];
      const sl = Math.hypot(side[0], side[1], side[2]) || 1;
      side = [side[0] / sl, side[1] / sl, side[2] / sl];
      if ((CC[0] - M[0]) * side[0] + (CC[1] - M[1]) * side[1] + (CC[2] - M[2]) * side[2] < 0) side = [-side[0], -side[1], -side[2]];
      const w = 0.2, h = 0.07;
      const up = [nn[0] * h, nn[1] * h, nn[2] * h];
      const P0 = [A[0] + up[0], A[1] + up[1], A[2] + up[2]], P1 = [B[0] + up[0], B[1] + up[1], B[2] + up[2]];
      const P2 = [B[0] + side[0] * w + up[0] * 0.3, B[1] + side[1] * w + up[1] * 0.3, B[2] + side[2] * w + up[2] * 0.3];
      const P3 = [A[0] + side[0] * w + up[0] * 0.3, A[1] + side[1] * w + up[1] * 0.3, A[2] + side[2] * w + up[2] * 0.3];
      const fa = facOf(e.a), fb = facOf(e.b);
      const i0 = vert(P0[0], P0[1], P0[2], nn, 8, [0, 0, el, fa[3] + h], m, bi);
      const i1 = vert(P1[0], P1[1], P1[2], nn, 8, [el, 0, el, fb[3] + h], m, bi);
      const i2 = vert(P2[0], P2[1], P2[2], nn, 8, [el, w, el, fb[3]], m, bi);
      const i3 = vert(P3[0], P3[1], P3[2], nn, 8, [0, w, el, fa[3]], m, bi);
      const ux = P1[0] - P0[0], uy = P1[1] - P0[1], uz = P1[2] - P0[2], vx = P2[0] - P0[0], vy = P2[1] - P0[1], vz = P2[2] - P0[2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      if (cx * nn[0] + cy * nn[1] + cz * nn[2] >= 0) I.push(i0, i1, i2, i0, i2, i3); else I.push(i0, i2, i1, i0, i3, i2);
    }
  }
  const underOf = (i) => {
    if (under[i] >= 0) return under[i];
    const n = nrmOf(i);
    const f = facOf(i);
    under[i] = vert(wx(i) - n[0] * ROOF_T, wy(i) - n[1] * ROOF_T, wz(i) - n[2] * ROOF_T, [-n[0], -n[1], -n[2]], PART.under, [f[0], f[1], 0, f[3] - ROOF_T], matOf(i), d.pos[i * 4 + 3]);
    return under[i];
  };
  for (let t = 0; t < roofTri.length; t += 3) {
    const a = underOf(roofTri[t]), b = underOf(roofTri[t + 1]), c = underOf(roofTri[t + 2]);
    I2.push(a, c, b);
  }
  for (const e of bound) {
    const rk = pkey(e.b) + '|' + pkey(e.a);
    if (posPairs.has(rk)) continue;
    const A = [wx(e.a), wy(e.a), wz(e.a)], B = [wx(e.b), wy(e.b), wz(e.b)];
    const n = nrmOf(e.a);
    const dir = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const el = Math.hypot(dir[0], dir[1], dir[2]);
    if (el < 0.05) continue;
    let o = [dir[1] * n[2] - dir[2] * n[1], dir[2] * n[0] - dir[0] * n[2], dir[0] * n[1] - dir[1] * n[0]];
    const ol = Math.hypot(o[0], o[1], o[2]) || 1;
    o = [o[0] / ol, o[1] / ol, o[2] / ol];
    const fA = facOf(e.a), fB = facOf(e.b);
    const m = matOf(e.a), bi = d.pos[e.a * 4 + 3];
    const off = [-n[0] * ROOF_T, -n[1] * ROOF_T, -n[2] * ROOF_T];
    const rx = n[0] * 30, rz = n[2] * 30;
    const ia = vert(A[0], A[1], A[2], o, PART.fascia, [rx, 0, rz, fA[3]], m, bi);
    const ib = vert(B[0], B[1], B[2], o, PART.fascia, [rx, 0, rz, fB[3]], m, bi);
    const ia2 = vert(A[0] + off[0], A[1] + off[1], A[2] + off[2], o, PART.fascia, [rx, ROOF_T, rz, fA[3] - ROOF_T], m, bi);
    const ib2 = vert(B[0] + off[0], B[1] + off[1], B[2] + off[2], o, PART.fascia, [rx, ROOF_T, rz, fB[3] - ROOF_T], m, bi);
    I.push(ia, ib2, ib, ia, ia2, ib2);
    const style = m[3] >> 5;
    if (opt && opt.icicles && o[2] < -0.55 && Math.abs(B[1] - A[1]) < 0.12 * el && el > 1.5 && (style === 0 || style === 2 || style === 3)) {
      let hs = ((Math.round(A[0] * 13.1) * 73856093) ^ (Math.round(A[2] * 7.7) * 19349663)) >>> 0;
      const rnd = () => { hs ^= hs << 13; hs >>>= 0; hs ^= hs >> 17; hs ^= hs << 5; hs >>>= 0; return hs / 4294967296; };
      if (rnd() < 0.65) {
        const ex = dir[0] / el, ez = dir[2] / el;
        for (let t = 0.15; t < el - 0.15; t += 0.2) {
          if (rnd() > 0.6) continue;
          const L = 0.06 + 0.5 * rnd() * rnd();
          const w = 0.025 + 0.025 * rnd();
          const cx = A[0] + off[0] + ex * t + o[0] * 0.02, cy = A[1] + off[1] + (dir[1] / el) * t, cz = A[2] + off[2] + ez * t + o[2] * 0.02;
          const i0 = vert(cx - ex * w, cy, cz - ez * w, o, 7, [L, 0, 0, 0], m, bi);
          const i1 = vert(cx + ex * w, cy, cz + ez * w, o, 7, [L, 0, 0, 0], m, bi);
          const i2 = vert(cx + o[0] * 0.01, cy - L, cz + o[2] * 0.01, o, 7, [L, 1, 0, 0], m, bi);
          const fx = ez * L, fz = -ex * L;
          if (fx * o[0] + fz * o[2] >= 0) I2.push(i0, i1, i2); else I2.push(i0, i2, i1);
        }
      }
    }
  }
  for (let k = 0; k < d.balc.length; k++) {
    const i = d.balc[k];
    if (i >= d.nv) continue;
    const n = nrmOf(i);
    const hl = Math.hypot(n[0], n[2]) || 1;
    const nx = n[0] / hl, nz = n[2] / hl;
    const e1 = [nz, -nx];
    const f = facOf(i);
    const u = f[0], v = f[1], w = f[2], e = f[3];
    const m = matOf(i), bi = d.pos[i * 4 + 3];
    const seed = m[2] / 255;
    const g0 = wy(i) - v;
    const W0x = wx(i) - e1[0] * u, W0z = wz(i) - e1[1] * u;
    const margin = 0.45 + 0.3 * ((seed * 7.13) % 1);
    const D = 1.05 + 0.35 * ((seed * 3.71) % 1);
    const u0 = margin, u1 = w - margin, W = u1 - u0;
    if (W < 2) continue;
    const mat = [0, 0, m[2], m[3]];
    const at = (uu, out, y) => [W0x + e1[0] * uu + nx * out, g0 + y, W0z + e1[1] * uu + nz * out];
    const quad = (a, b, c, dd, nrm, part, fa, fb, fc, fd) => {
      const ia = vert(a[0], a[1], a[2], nrm, part, fa, mat, bi), ib = vert(b[0], b[1], b[2], nrm, part, fb, mat, bi);
      const ic = vert(c[0], c[1], c[2], nrm, part, fc, mat, bi), id = vert(dd[0], dd[1], dd[2], nrm, part, fd, mat, bi);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      if (cx * nrm[0] + cy * nrm[1] + cz * nrm[2] >= 0) I2.push(ia, ib, ic, ia, ic, id);
      else I2.push(ia, ic, ib, ia, id, ic);
    };
    const nn = [nx, 0, nz], nb = [-nx, 0, -nz], up = [0, 1, 0], dn = [0, -1, 0], sR = [e1[0], 0, e1[1]], sL = [-e1[0], 0, -e1[1]];
    const hotel = (m[3] >> 5) === 3;
    const fl0 = hotel ? 3.0 : 2.7, flStep = hotel ? 3.0 : 2.65;
    for (let fl = fl0; fl + 1.05 < e + 0.15; fl += flStep) {
      const yb = fl - 0.16, yt = fl, ry1 = fl + 1.0, rt = 0.05;
      const h = (y) => y;
      quad(at(u0, 0.02, yt), at(u0, D, yt), at(u1, D, yt), at(u1, 0.02, yt), up, PART.slab, [0, 0, W, h(yt)], [0, D, W, h(yt)], [W, D, W, h(yt)], [W, 0, W, h(yt)]);
      quad(at(u0, 0.02, yb), at(u1, 0.02, yb), at(u1, D, yb), at(u0, D, yb), dn, PART.slab, [0, 0, W, h(yb)], [W, 0, W, h(yb)], [W, D, W, h(yb)], [0, D, W, h(yb)]);
      quad(at(u0, D, yb), at(u1, D, yb), at(u1, D, yt), at(u0, D, yt), nn, PART.slab, [0, 0, W, h(yb)], [W, 0, W, h(yb)], [W, 0.16, W, h(yt)], [0, 0.16, W, h(yt)]);
      quad(at(u0, D, yt), at(u1, D, yt), at(u1, D, ry1), at(u0, D, ry1), nn, PART.rail, [0, 0, W, 0], [W, 0, W, 0], [W, 1, W, 0], [0, 1, W, 0]);
      quad(at(u1, D - rt, yt), at(u0, D - rt, yt), at(u0, D - rt, ry1), at(u1, D - rt, ry1), nb, PART.rail, [W, 0, W, 1], [0, 0, W, 1], [0, 1, W, 1], [W, 1, W, 1]);
      if (!hotel || ((seed * 5.31) % 1) < 0.5) quad(at(u0, D + 0.07, ry1 - 0.42), at(u1, D + 0.07, ry1 - 0.42), at(u1, D + 0.07, ry1 + 0.33), at(u0, D + 0.07, ry1 + 0.33), nn, PART.rail, [0, 0, W, 2], [W, 0, W, 2], [W, 1, W, 2], [0, 1, W, 2]);
      quad(at(u0, D - rt, ry1), at(u0, D + 0.02, ry1 + 0.02), at(u1, D + 0.02, ry1 + 0.02), at(u1, D - rt, ry1), up, PART.slab, [0, 0, W, h(ry1)], [0, 0.07, W, h(ry1)], [W, 0.07, W, h(ry1)], [W, 0, W, h(ry1)]);
      quad(at(u0, 0.02, yt), at(u0, 0.02, ry1), at(u0, D, ry1), at(u0, D, yt), sL, PART.rail, [0, 0, D, 0], [0, 1, D, 0], [D, 1, D, 0], [D, 0, D, 0]);
      quad(at(u0 + rt, D, yt), at(u0 + rt, D, ry1), at(u0 + rt, 0.02, ry1), at(u0 + rt, 0.02, yt), sR, PART.rail, [D, 0, D, 1], [D, 1, D, 1], [0, 1, D, 1], [0, 0, D, 1]);
      quad(at(u1, D, yt), at(u1, D, ry1), at(u1, 0.02, ry1), at(u1, 0.02, yt), sR, PART.rail, [0, 0, D, 0], [0, 1, D, 0], [D, 1, D, 0], [D, 0, D, 0]);
      quad(at(u1 - rt, 0.02, yt), at(u1 - rt, 0.02, ry1), at(u1 - rt, D, ry1), at(u1 - rt, D, yt), sL, PART.rail, [D, 0, D, 1], [D, 1, D, 1], [0, 1, D, 1], [0, 0, D, 1]);
      quad(at(u0, 0.02, yb), at(u0, D, yb), at(u0, D, yt), at(u0, 0.02, yt), sL, PART.slab, [0, 0, D, h(yb)], [D, 0, D, h(yb)], [D, 0.16, D, h(yt)], [0, 0.16, D, h(yt)]);
      quad(at(u1, D, yb), at(u1, 0.02, yb), at(u1, 0.02, yt), at(u1, D, yt), sR, PART.slab, [0, 0, D, h(yb)], [D, 0, D, h(yb)], [D, 0.16, D, h(yt)], [0, 0.16, D, h(yt)]);
    }
  }
  const pq = (a, b, c, dd, nrm, part, fa, fb, fc, fd, mat, bi) => {
    const ia = vert(a[0], a[1], a[2], nrm, part, fa, mat, bi), ib = vert(b[0], b[1], b[2], nrm, part, fb, mat, bi);
    const ic = vert(c[0], c[1], c[2], nrm, part, fc, mat, bi), id = vert(dd[0], dd[1], dd[2], nrm, part, fd, mat, bi);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * nrm[0] + cy * nrm[1] + cz * nrm[2] >= 0) I2.push(ia, ib, ic, ia, ic, id);
    else I2.push(ia, ic, ib, ia, id, ic);
  };
  const walls = new Map();
  for (let t = 0; t < d.idx.length; t += 3) {
    const tri = [d.idx[t], d.idx[t + 1], d.idx[t + 2]];
    if (partOf(tri[0]) !== PART.wall) continue;
    for (let k = 0; k < 3; k++) {
      const p = tri[k], q = tri[(k + 1) % 3];
      const vp = d.fac[p * 4 + 1] / 32, vq = d.fac[q * 4 + 1] / 32;
      if (vp > 0.3 || vq > 0.3) continue;
      const n = nrmOf(p);
      if (Math.abs(n[1]) > 0.3) continue;
      const A = [wx(p), wy(p) - vp, wz(p)], B = [wx(q), wy(q) - vq, wz(q)];
      const el = Math.hypot(B[0] - A[0], B[2] - A[2]);
      if (el < 3.2) continue;
      const st = d.mat[p * 4 + 3] >> 5;
      if (st > 2) continue;
      const bi = d.pos[p * 4 + 3];
      let L = walls.get(bi);
      if (!L) { L = []; walls.set(bi, L); }
      L.push({ A, B, el, n, m: matOf(p), st });
    }
  }
  for (const [bi, L] of walls) {
    L.sort((a, b) => b.el - a.el);
    let hs = (Math.imul(bi + 1, 2654435761) ^ Math.round(L[0].A[0] * 31 + L[0].A[2] * 17)) >>> 0;
    const rnd = () => { hs ^= hs << 13; hs >>>= 0; hs ^= hs >> 17; hs ^= hs << 5; hs >>>= 0; return hs / 4294967296; };
    const frame = (E) => {
      const ex = (E.B[0] - E.A[0]) / E.el, ez = (E.B[2] - E.A[2]) / E.el;
      const hl = Math.hypot(E.n[0], E.n[2]) || 1;
      const nx = E.n[0] / hl, nz = E.n[2] / hl;
      const y0 = Math.min(E.A[1], E.B[1]);
      return { ex, ez, nx, nz, y0, at: (u, o, y) => [E.A[0] + ex * u + nx * o, y0 + y, E.A[2] + ez * u + nz * o] };
    };
    const used = new Set();
    const st0 = L[0].st;
    if (rnd() < (st0 === 2 ? 0.25 : 0.7)) {
      const wi = L.length > 1 ? 1 + Math.floor(rnd() * (L.length - 1)) : 0;
      const E = L[wi];
      used.add(wi);
      const F = frame(E), m = [0, 0, E.m[2], E.m[3]];
      const len = Math.min(E.el - 1.0, 1.6 + 2.4 * rnd()), hgt = 1.0 + 0.75 * rnd(), dep = 0.38 + 0.12 * rnd();
      const u0 = 0.5 + rnd() * Math.max(0, E.el - len - 1.0), u1 = u0 + len, o0 = 0.04, o1 = o0 + dep, b0 = -0.12, b1 = hgt;
      const nn = [F.nx, 0, F.nz], up = [0, 1, 0], sL = [-F.ex, 0, -F.ez], sR = [F.ex, 0, F.ez];
      pq(F.at(u0, o1, b0), F.at(u1, o1, b0), F.at(u1, o1, b1), F.at(u0, o1, b1), nn, 9, [0, b0, 1, b0], [len, b0, 1, b0], [len, b1, 1, b1], [0, b1, 1, b1], m, bi);
      pq(F.at(u0, o0, b1), F.at(u1, o0, b1), F.at(u1, o1, b1), F.at(u0, o1, b1), up, 9, [0, 0, 0, b1], [len, 0, 0, b1], [len, dep, 0, b1], [0, dep, 0, b1], m, bi);
      pq(F.at(u0, o0, b0), F.at(u0, o1, b0), F.at(u0, o1, b1), F.at(u0, o0, b1), sL, 9, [0, b0, 0, b0], [dep, b0, 0, b0], [dep, b1, 0, b1], [0, b1, 0, b1], m, bi);
      pq(F.at(u1, o1, b0), F.at(u1, o0, b0), F.at(u1, o0, b1), F.at(u1, o1, b1), sR, 9, [0, b0, 0, b0], [dep, b0, 0, b0], [dep, b1, 0, b1], [0, b1, 0, b1], m, bi);
    }
    if (st0 !== 1 && rnd() < 0.5 && !used.has(0)) {
      const E = L[0];
      const F = frame(E), m = [0, 0, E.m[2], E.m[3]];
      const len = 1.5, uc = E.el * (0.3 + 0.4 * rnd()), u0 = uc - len / 2, u1 = uc + len / 2;
      const nn = [F.nx, 0, F.nz], up = [0, 1, 0], dn = [0, -1, 0], sL = [-F.ex, 0, -F.ez], sR = [F.ex, 0, F.ez];
      const slab = (ua, ub, oa, ob, ya, yb) => {
        const w = ub - ua, dd = ob - oa;
        pq(F.at(ua, oa, yb), F.at(ub, oa, yb), F.at(ub, ob, yb), F.at(ua, ob, yb), up, 4, [0, 0, w, yb], [w, 0, w, yb], [w, dd, w, yb], [0, dd, w, yb], m, bi);
        pq(F.at(ua, ob, ya), F.at(ub, ob, ya), F.at(ub, ob, yb), F.at(ua, ob, yb), nn, 4, [0, ya, w, ya], [w, ya, w, ya], [w, yb, w, yb], [0, yb, w, yb], m, bi);
        pq(F.at(ua, oa, ya), F.at(ua, ob, ya), F.at(ua, ob, yb), F.at(ua, oa, yb), sL, 4, [0, ya, dd, ya], [dd, ya, dd, ya], [dd, yb, dd, yb], [0, yb, dd, yb], m, bi);
        pq(F.at(ub, ob, ya), F.at(ub, oa, ya), F.at(ub, oa, yb), F.at(ub, ob, yb), sR, 4, [0, ya, dd, ya], [dd, ya, dd, ya], [dd, yb, dd, yb], [0, yb, dd, yb], m, bi);
      };
      slab(u0, u1, 0.08, 0.48, 0.42, 0.47);
      slab(u0 + 0.1, u0 + 0.17, 0.12, 0.44, -0.1, 0.42);
      slab(u1 - 0.17, u1 - 0.1, 0.12, 0.44, -0.1, 0.42);
      slab(u0, u1, 0.04, 0.09, 0.47, 0.88);
    }
  }
  const ch = rec.chim || [];
  for (let k = 0; k + 5 < ch.length; k += 6) {
    const x = ch[k], y = ch[k + 1], z = ch[k + 2], ang = ch[k + 3], g0 = ch[k + 5];
    const c = Math.cos(ang), s = Math.sin(ang);
    const hw = 0.31, y0 = y - 1.3, y1 = y + 0.95;
    const mat = [0, 0, 128, 0];
    const corner = (a, b) => [x + c * a - s * b, z + s * a + c * b];
    const P4 = [corner(-hw, -hw), corner(hw, -hw), corner(hw, hw), corner(-hw, hw)];
    for (let i = 0; i < 4; i++) {
      const A = P4[i], B = P4[(i + 1) % 4];
      let nx = B[1] - A[1], nz = -(B[0] - A[0]);
      const l = Math.hypot(nx, nz) || 1;
      nx /= l; nz /= l;
      const cx = (A[0] + B[0]) / 2 - x, cz = (A[1] + B[1]) / 2 - z;
      if (nx * cx + nz * cz < 0) { nx = -nx; nz = -nz; }
      const nrm = [nx, 0, nz];
      const a0 = vert(A[0], y0, A[1], nrm, 6, [0, y0 - y1, 0.62, y0 - g0], mat, 0);
      const b0 = vert(B[0], y0, B[1], nrm, 6, [0.62, y0 - y1, 0.62, y0 - g0], mat, 0);
      const b1 = vert(B[0], y1, B[1], nrm, 6, [0.62, 0, 0.62, y1 - g0], mat, 0);
      const a1 = vert(A[0], y1, A[1], nrm, 6, [0, 0, 0.62, y1 - g0], mat, 0);
      const ux = B[0] - A[0], uz = B[1] - A[1];
      const crs = [-(uz * (y1 - y0)), 0, ux * (y1 - y0)];
      if (crs[0] * nx + crs[2] * nz >= 0) I.push(a0, b0, b1, a0, b1, a1);
      else I.push(a0, b1, b0, a0, a1, b1);
    }
    const t = P4.map((q) => vert(q[0], y1, q[1], [0, 1, 0], 6, [0, 0, 0.62, y1 - g0], mat, 0));
    I.push(t[0], t[2], t[1], t[0], t[3], t[2]);
  }
  return { P, N, F, M, I, I2, nv };
}

async function gunzip(buf) {
  const b = new Uint8Array(buf);
  if (b.length < 2 || b[0] !== 0x1f || b[1] !== 0x8b) return buf;
  const ds = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(ds).arrayBuffer();
}

function packCell(rec, buf, opt) {
  const d = decodeCell(rec, buf);
  const ex = buildExtras(rec, d, opt);
  const nv = ex.nv;
  const pos = new Uint16Array(nv * 4), nrm = new Int8Array(nv * 4), fac = new Int16Array(nv * 4), mat = new Uint8Array(nv * 4);
  pos.set(d.pos); nrm.set(d.nrm); fac.set(d.fac); mat.set(d.mat);
  pos.set(ex.P, d.nv * 4); nrm.set(ex.N, d.nv * 4); fac.set(ex.F, d.nv * 4); mat.set(ex.M, d.nv * 4);
  const nIdx = d.idx.length + ex.I.length + ex.I2.length;
  const idx = nv > 65535 ? new Uint32Array(nIdx) : new Uint16Array(nIdx);
  idx.set(d.idx, 0);
  idx.set(ex.I, d.idx.length);
  idx.set(ex.I2, d.idx.length + ex.I.length);
  return { pos, nrm, fac, mat, idx, lod1: d.idx.length, lodMid: d.idx.length + ex.I.length, lod0: nIdx, nv };
}

function releaseAfterUpload() {
  this.array = null;
}

function makeGeometry(pk) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('aPos', new THREE.BufferAttribute(pk.pos, 4, false).onUpload(releaseAfterUpload));
  geo.setAttribute('aNrm', new THREE.BufferAttribute(pk.nrm, 4, true).onUpload(releaseAfterUpload));
  geo.setAttribute('aFac', new THREE.BufferAttribute(pk.fac, 4, false).onUpload(releaseAfterUpload));
  geo.setAttribute('aMat', new THREE.BufferAttribute(pk.mat, 4, true).onUpload(releaseAfterUpload));
  geo.setIndex(new THREE.BufferAttribute(pk.idx, 1).onUpload(releaseAfterUpload));
  return { geo, lod1: pk.lod1, lodMid: pk.lodMid, lod0: pk.lod0, bytes: pk.nv * 24 + pk.idx.byteLength };
}

function buildFarArrays(obst, F) {
  const n = obst.length / F;
  const P = [], N = [], Fa = [], M = [], I = [];
  const OX = -7100, OY = 400, OZ = -7100, SX = 14200 / 65535, SY = 4400 / 65535, SZ = 14200 / 65535;
  let nv = 0;
  const q16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32)));
  const vert = (x, y, z, nx, ny, nz, part, f0, f1, f2, f3, m0, m1, m2, m3, cell) => {
    P.push(Math.max(0, Math.min(65535, Math.round((x - OX) / SX))), Math.max(0, Math.min(65535, Math.round((y - OY) / SY))), Math.max(0, Math.min(65535, Math.round((z - OZ) / SZ))), cell);
    const l = Math.hypot(nx, ny, nz) || 1;
    N.push(Math.round(nx / l * 127), Math.round(ny / l * 127), Math.round(nz / l * 127), part);
    Fa.push(q16(f0), q16(f1), q16(f2), q16(f3));
    M.push(m0, m1, m2, m3);
    return nv++;
  };
  for (let i = 0; i < n; i++) {
    const o = i * F;
    const cx = obst[o], cz = obst[o + 1], hx = obst[o + 2], hz = obst[o + 3], a = obst[o + 4];
    const g = obst[o + 5], top = obst[o + 6], eave0 = obst[o + 7], style = obst[o + 8];
    const rgb = obst[o + 9], sb = obst[o + 10], bits = obst[o + 11], seed = obst[o + 12], cell = obst[o + 13], flatR = obst[o + 14];
    const c = Math.cos(a), s = Math.sin(a);
    const W = (u, v) => [cx + u * c - v * s, cz + u * s + v * c];
    const ridgeU = hx >= hz;
    const L = ridgeU ? hx : hz, A = ridgeU ? hz : hx;
    const inset = Math.min(0.8, 0.22 * A);
    const wl = Math.max(0.8, L - inset), wa = Math.max(0.8, A - inset);
    const eave = Math.min(top, Math.max(g + 1.5, eave0));
    const flat = flatR > 0.5 || top - eave < 0.4;
    const ridgeD = flat ? 0 : top - eave;
    const tr = (rgb >> 16) & 255, tg = (rgb >> 8) & 255, tb = rgb & 255;
    const y0 = F > 15 ? Math.min(g - 6, obst[o + 15]) : g - 6;
    const loc = (al, ac) => (ridgeU ? W(al, ac) : W(ac, al));
    const dirAl = ridgeU ? [c, s] : [-s, c], dirAc = ridgeU ? [-s, c] : [c, s];
    if (style !== 7) {
      for (const sg of [1, -1]) {
        const p0 = loc(-wl * sg, wa * sg), p1 = loc(wl * sg, wa * sg);
        const nx = dirAc[0] * sg, nz = dirAc[1] * sg;
        const w2 = 2 * wl;
        const v0 = vert(p0[0], y0, p0[1], nx, 0, nz, 0, 0, y0 - g, w2, eave - g, 0, bits, seed, sb, cell);
        const v1 = vert(p1[0], y0, p1[1], nx, 0, nz, 0, w2, y0 - g, w2, eave - g, 0, bits, seed, sb, cell);
        const v2 = vert(p1[0], eave, p1[1], nx, 0, nz, 0, w2, eave - g, w2, eave - g, 0, bits, seed, sb, cell);
        const v3 = vert(p0[0], eave, p0[1], nx, 0, nz, 0, 0, eave - g, w2, eave - g, 0, bits, seed, sb, cell);
        if (-(p1[1] - p0[1]) * nx + (p1[0] - p0[0]) * nz >= 0) I.push(v0, v1, v2, v0, v2, v3); else I.push(v0, v2, v1, v0, v3, v2);
      }
      for (const sg of [1, -1]) {
        const p0 = loc(wl * sg, wa * sg), p1 = loc(wl * sg, -wa * sg), pm = loc(wl * sg, 0);
        const nx = dirAl[0] * sg, nz = dirAl[1] * sg;
        const w2 = 2 * wa;
        const rd = Math.min(255, Math.round(ridgeD * 8));
        const v0 = vert(p0[0], y0, p0[1], nx, 0, nz, 0, 0, y0 - g, w2, eave - g, rd, bits, seed, sb, cell);
        const v1 = vert(p1[0], y0, p1[1], nx, 0, nz, 0, w2, y0 - g, w2, eave - g, rd, bits, seed, sb, cell);
        const v2 = vert(p1[0], eave, p1[1], nx, 0, nz, 0, w2, eave - g, w2, eave - g, rd, bits, seed, sb, cell);
        const v3 = vert(p0[0], eave, p0[1], nx, 0, nz, 0, 0, eave - g, w2, eave - g, rd, bits, seed, sb, cell);
        const ok = -(p1[1] - p0[1]) * nx + (p1[0] - p0[0]) * nz >= 0;
        if (ok) I.push(v0, v1, v2, v0, v2, v3); else I.push(v0, v2, v1, v0, v3, v2);
        if (!flat) {
          const v4 = vert(pm[0], top, pm[1], nx, 0, nz, 0, wa, top - g, w2, eave - g, rd, bits, seed, sb, cell);
          if (ok) I.push(v3, v2, v4); else I.push(v3, v4, v2);
        }
      }
    }
    const ov = style === 7 ? 0.1 : 0.7;
    if (flat) {
      const q = [loc(-(wl + ov), -(wa + ov)), loc(wl + ov, -(wa + ov)), loc(wl + ov, wa + ov), loc(-(wl + ov), wa + ov)];
      const ids = q.map((p) => vert(p[0], top, p[1], 0, 1, 0, 1, (p[0] - cx), (p[1] - cz), 0, top - g, tr, tg, tb, sb, cell));
      const cy = (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]);
      if (cy >= 0) I.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]); else I.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
    } else {
      const slope = ridgeD / wa;
      const ye = eave - ov * slope;
      for (const sg of [1, -1]) {
        const r0 = loc(-(wl + ov), 0), r1 = loc(wl + ov, 0), e1 = loc(wl + ov, (wa + ov) * sg), e0 = loc(-(wl + ov), (wa + ov) * sg);
        const run = wa + ov, len = Math.hypot(run, top - ye);
        const nx = dirAc[0] * sg * (top - ye) / len, ny = run / len, nz = dirAc[1] * sg * (top - ye) / len;
        const ids = [[r0, top, -(wl + ov), 0], [r1, top, wl + ov, 0], [e1, ye, wl + ov, len], [e0, ye, -(wl + ov), len]].map(([p, y, al, t]) => vert(p[0], y, p[1], nx, ny, nz, 1, al, t, top - y, y - g, tr, tg, tb, sb, cell));
        const ux = e1[0] - r0[0], uz = e1[1] - r0[1];
        const crossY = (r1[1] - r0[1]) * ux - (r1[0] - r0[0]) * uz;
        if (crossY >= 0) I.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
        else I.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
      }
    }
  }
  return {
    pos: new Uint16Array(P), nrm: new Int8Array(N), fac: new Int16Array(Fa), mat: new Uint8Array(M),
    idx: nv > 65535 ? new Uint32Array(I) : new Uint16Array(I), nv, origin: [OX, OY, OZ], scale: [SX, SY, SZ]
  };
}

function makeWorker() {
  if (typeof Worker !== 'function' || typeof Blob !== 'function') return null;
  try {
    const src = [
      'const ROOF_T = ' + ROOF_T + ';',
      'const PART = ' + JSON.stringify(PART) + ';',
      gunzip.toString(), decodeCell.toString(), buildExtras.toString(), packCell.toString(), buildFarArrays.toString(),
      'onmessage = async (e) => { const { id, rec, buf, opt, far, F } = e.data; try { const t0 = performance.now(); const pk = far ? buildFarArrays(far, F) : packCell(rec, await gunzip(buf), opt); pk.ms = performance.now() - t0; postMessage({ id, pk }, [pk.pos.buffer, pk.nrm.buffer, pk.fac.buffer, pk.mat.buffer, pk.idx.buffer]); } catch (err) { postMessage({ id, error: String(err && err.message || err) }); } };'
    ].join('\n');
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const w = new Worker(url);
    URL.revokeObjectURL(url);
    return w;
  } catch (_) {
    return null;
  }
}

export function createBuildings(scene, terrain, env = {}, opts = {}) {
  const base = opts.base || new URL('../models/buildings/', import.meta.url).href;
  const group = new THREE.Group();
  group.name = 'buildings';
  scene.add(group);
  let quality = opts.quality != null ? opts.quality : 1;
  let tier = TIERS[quality] || TIERS[1];
  const U = {
    sunDir: env.sunDir || { value: new THREE.Vector3(-0.3, 0.78, 0.55).normalize() },
    sunColor: env.sunColor || { value: new THREE.Color(1, 0.95, 0.86) },
    fogColor: env.fogColor || { value: new THREE.Color(0.66, 0.74, 0.84) },
    fogDensity: env.fogDensity || { value: 0.000085 },
    fogHeight: env.fogHeight || { value: 600 },
    skyHorizon: env.skyHorizon || { value: new THREE.Color(0.9, 1.05, 1.4) },
    uFade: { value: new THREE.Vector3(tier.far, 0, 0) },
    uDetail: { value: tier.detail },
    uRoofSnow: { value: 0 },
    uTex: { value: null },
    uTexOn: { value: 0 },
    uTile: { value: [2, 1, 2.23, 1.52, 3, 2.5, 2.7, 1.5, 2.2, 2.2, 2, 2.5, 2] },
    uMean: { value: Array.from({ length: 13 }, () => new THREE.Vector3(0.5, 0.5, 0.5)) },
    uLayers: { value: 8 },
    uBump: { value: tier.detail > 0 ? 0.03 : 0 },
    uWin: { value: null },
    uWinOn: { value: 0 },
    uWinBox: { value: Array.from({ length: 9 }, () => new THREE.Vector4(0, 0, 1.5, 1.2)) }
  };
  let lightGLSL = FALLBACK_LIGHT;
  if (terrain && typeof terrain.lightingGLSL === 'string' && typeof terrain.shadeUniforms === 'function') {
    try { Object.assign(U, terrain.shadeUniforms()); lightGLSL = terrain.lightingGLSL; } catch (_) { lightGLSL = FALLBACK_LIGHT; }
  }
  Object.assign(U, seasonUniforms(env));
  const seasonU = env.season || null;
  const blank = new THREE.DataArrayTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, 1);
  blank.needsUpdate = true;
  U.uTex.value = blank;
  U.uWin.value = blank;
  const shadowDefs = {};
  if (lightGLSL.indexOf('terrainFogS') >= 0 && lightGLSL.indexOf('TS_FOG_RAMP') >= 0 && env.fogRamp && env.fogShade) {
    U.fogRamp = env.fogRamp;
    U.fogShade = env.fogShade;
    shadowDefs.TS_FOG_RAMP = 1;
  }
  if (env.cloudShadow && env.cloudShadowAmt) {
    U.cloudShadow = env.cloudShadow;
    U.cloudShadowAmt = env.cloudShadowAmt;
    shadowDefs.CLOUD_SHADOW = 1;
  }
  const material = new THREE.ShaderMaterial({ uniforms: U, vertexShader: SEASON_GLSL + VS, fragmentShader: SEASON_GLSL + lightGLSL + FS, side: THREE.FrontSide, defines: Object.assign({}, shadowDefs) });
  const maskData = new Uint8Array(256);
  const cellMask = new THREE.DataTexture(maskData, 16, 16, THREE.RedFormat, THREE.UnsignedByteType);
  cellMask.minFilter = cellMask.magFilter = THREE.NearestFilter;
  cellMask.needsUpdate = true;
  U.uCellMask = { value: cellMask };
  const farMaterial = new THREE.ShaderMaterial({ uniforms: U, vertexShader: SEASON_GLSL + VS, fragmentShader: SEASON_GLSL + lightGLSL + FS, side: THREE.FrontSide, defines: Object.assign({ FAR_LOD: 1 }, shadowDefs) });
  let farMesh = null, farTris = 0;
  let texture = null;
  const texBase = opts.textures || new URL('../textures/buildings/', import.meta.url).href;
  let kick = null;
  let facadeMeta = null;
  const started = new Promise((res) => { kick = res; });
  const startDelay = opts.startDelay != null ? opts.startDelay : 1200;
  let startArmed = false;
  function arm() {
    if (startArmed) return;
    startArmed = true;
    if (startDelay <= 0) kick(); else setTimeout(kick, startDelay);
  }
  if (opts.start === true) arm();
  if (quality > 0) Promise.resolve().then(() => texKick && texKick());
  let texKick = null;
  const texWanted = new Promise((res) => { texKick = res; });
  const texReady = (async () => {
    await started;
    await texWanted;
    const meta = await (await fetch(texBase + 'facades.json')).json();
    facadeMeta = meta;
    const blob = await (await fetch(texBase + 'facades.webp')).blob();
    let bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const S = meta.size, N = meta.layers.length;
    const aniso = opts.renderer && opts.renderer.capabilities ? Math.min(8, opts.renderer.capabilities.getMaxAnisotropy()) : 4;
    let ct = null;
    if (bcSupported(opts.renderer)) {
      try { ct = await compressTexture(bmp, { width: S, height: S, layers: N, array: true, alpha: true, coverage: false, flipLayers: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso, quality: 1 }); } catch (_) { ct = null; bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
    }
    const t = ct || (() => {
    const cv = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(S, S * N) : Object.assign(document.createElement('canvas'), { width: S, height: S * N });
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0);
    const px = cx.getImageData(0, 0, S, S * N).data;
    if (bmp.close) bmp.close();
    const data = new Uint8Array(S * S * N * 4);
    const row = S * 4;
    for (let l = 0; l < N; l++) {
      for (let y = 0; y < S; y++) {
        const src = (l * S + (S - 1 - y)) * row;
        data.set(px.subarray(src, src + row), (l * S + y) * row);
      }
    }
    const t = new THREE.DataArrayTexture(data, S, S, N);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = aniso;
    t.onUpdate = () => { if (t.image) t.image.data = null; };
    t.needsUpdate = true;
    return t;
    })();
    if (disposed) { t.dispose(); return; }
    texture = t;
    meta.layers.forEach((L, i) => {
      if (i >= 13) return;
      U.uTile.value[i] = L.metres;
      U.uMean.value[i].set(Math.max(0.01, L.mean[0]), Math.max(0.01, L.mean[1]), Math.max(0.01, L.mean[2]));
    });
    U.uTex.value = t;
    U.uLayers.value = Math.min(13, N);
    U.uTexOn.value = 1;
  })().catch((e) => { console.warn('buildings textures: ' + e.message); });
  let winTexture = null;
  const winReady = (async () => {
    await texReady;
    if (!facadeMeta || !facadeMeta.windows) return;
    const mres = await fetch(texBase + facadeMeta.windows);
    if (!mres.ok) return;
    const meta = await mres.json();
    const blob = await (await fetch(texBase + meta.file)).blob();
    let bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const S = meta.size, N = meta.layers;
    let ct = null;
    if (bcSupported(opts.renderer)) {
      try { ct = await compressTexture(bmp, { width: S, height: S, layers: N, array: true, alpha: true, flipLayers: true, quality: 1 }); } catch (_) { ct = null; bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
    }
    const t = ct || (() => {
    const cv = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(S, S * N) : Object.assign(document.createElement('canvas'), { width: S, height: S * N });
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0);
    const px = cx.getImageData(0, 0, S, S * N).data;
    if (bmp.close) bmp.close();
    const data = new Uint8Array(S * S * N * 4);
    const row = S * 4;
    for (let l = 0; l < N; l++) for (let y = 0; y < S; y++) {
      const src = (l * S + (S - 1 - y)) * row;
      data.set(px.subarray(src, src + row), (l * S + y) * row);
    }
    const t = new THREE.DataArrayTexture(data, S, S, N);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.onUpdate = () => { if (t.image) t.image.data = null; };
    t.needsUpdate = true;
    return t;
    })();
    if (disposed) { t.dispose(); return; }
    winTexture = t;
    (meta.boxes || []).forEach((b, i) => { if (i < 9) U.uWinBox.value[i].set(0, 0, b.aspect, b.scale); });
    U.uWin.value = t;
    U.uWinOn.value = N >= 18 ? 1 : 0;
  })().catch((e) => { console.warn('buildings windows: ' + e.message); });

  const warmGeo = new THREE.BufferGeometry();
  warmGeo.setAttribute('aPos', new THREE.BufferAttribute(new Uint16Array(12), 4, false));
  warmGeo.setAttribute('aNrm', new THREE.BufferAttribute(new Int8Array([0, 127, 0, 0, 0, 127, 0, 0, 0, 127, 0, 0]), 4, true));
  warmGeo.setAttribute('aFac', new THREE.BufferAttribute(new Int16Array(12), 4, false));
  warmGeo.setAttribute('aMat', new THREE.BufferAttribute(new Uint8Array(12), 4, true));
  warmGeo.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1));
  const warm = new THREE.Mesh(warmGeo, material);
  warm.frustumCulled = false;
  warm.name = 'buildings-warm';
  warm.position.set(0, -20000, 0);
  warm.updateMatrix();
  warm.matrixAutoUpdate = false;
  group.add(warm);
  const warmFar = new THREE.Mesh(warmGeo, farMaterial);
  warmFar.frustumCulled = false;
  warmFar.position.set(0, -20000, 0);
  warmFar.updateMatrix();
  warmFar.matrixAutoUpdate = false;
  group.add(warmFar);
  const cells = [];
  let index = null;
  let obst = null;
  let grid = null;
  let stamp = new Uint32Array(0);
  let cosA = new Float32Array(0), sinA = new Float32Array(0);
  let stampN = 0;
  let loading = 0;
  let disposed = false;
  let failed = null;
  const counts = { visible: 0, tris: 0, draws: 0, loaded: 0, bytes: 0, buildMs: 0, farMs: 0 };
  const frustum = new THREE.Frustum();
  const projView = new THREE.Matrix4();
  const camPos = new THREE.Vector3();
  const wantList = [];

  const ready = (async () => {
    await started;
    const res = await fetch(base + 'index.json');
    if (!res.ok) throw new Error('buildings index ' + res.status);
    index = await res.json();
    if (disposed) return;
    for (const rec of index.cells) {
      const [kx, kz] = rec.key.split('_').map(Number);
      cells.push({ rec, ix: kx, iz: kz, state: 'none', mesh: null, geo: null, lod0: 0, lod1: 0, dist: Infinity, box: new THREE.Box3(new THREE.Vector3(rec.box[0], rec.box[1], rec.box[2]), new THREE.Vector3(rec.box[3], rec.box[4], rec.box[5])) });
    }
    const F = index.obstacleFields ? index.obstacleFields.length : 9;
    const n = index.obstacles.length / F;
    obst = new Float32Array(index.obstacles.length);
    obst.set(index.obstacles);
    grid = new Map();
    for (let i = 0; i < n; i++) {
      const o = i * F;
      const r = Math.hypot(obst[o + 2], obst[o + 3]) + 25;
      const gx0 = Math.floor((obst[o] - r) / 50), gx1 = Math.floor((obst[o] + r) / 50);
      const gz0 = Math.floor((obst[o + 1] - r) / 50), gz1 = Math.floor((obst[o + 1] + r) / 50);
      for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
        const k = gx * 4096 + gz;
        let a = grid.get(k);
        if (!a) { a = []; grid.set(k, a); }
        a.push(i);
      }
    }
    index.F = F;
    stamp = new Uint32Array(n);
    cosA = new Float32Array(n);
    sinA = new Float32Array(n);
    for (let i = 0; i < n; i++) { cosA[i] = Math.cos(obst[i * F + 4]); sinA[i] = Math.sin(obst[i * F + 4]); }
    if (F >= 15) {
      await new Promise((r) => setTimeout(r, 0));
      if (disposed) return;
      const t0 = performance.now();
      const fa = await packFar(obst, F);
      if (disposed) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('aPos', new THREE.BufferAttribute(fa.pos, 4, false).onUpload(releaseAfterUpload));
      geo.setAttribute('aNrm', new THREE.BufferAttribute(fa.nrm, 4, true).onUpload(releaseAfterUpload));
      geo.setAttribute('aFac', new THREE.BufferAttribute(fa.fac, 4, false).onUpload(releaseAfterUpload));
      geo.setAttribute('aMat', new THREE.BufferAttribute(fa.mat, 4, true).onUpload(releaseAfterUpload));
      geo.setIndex(new THREE.BufferAttribute(fa.idx, 1).onUpload(releaseAfterUpload));
      farMesh = new THREE.Mesh(geo, farMaterial);
      farMesh.position.set(fa.origin[0], fa.origin[1], fa.origin[2]);
      farMesh.scale.set(fa.scale[0], fa.scale[1], fa.scale[2]);
      farMesh.updateMatrix();
      farMesh.matrixAutoUpdate = false;
      farMesh.frustumCulled = false;
      farMesh.renderOrder = 1;
      farMesh.name = 'buildings-far';
      group.add(farMesh);
      group.remove(warmFar);
      group.remove(warm);
      farTris = fa.idx.length / 3;
      castFar();
      counts.farMs = performance.now() - t0;
      counts.bytes += fa.nv * 24 + fa.idx.byteLength;
    }
  })().catch((e) => { failed = e; console.warn('buildings: ' + e.message); });

  let worker = opts.worker === false ? null : makeWorker();
  let jobId = 0;
  const jobs = new Map();
  if (worker) {
    worker.onmessage = (e) => {
      const j = jobs.get(e.data.id);
      if (!j) return;
      jobs.delete(e.data.id);
      if (e.data.error) j.reject(new Error(e.data.error)); else j.resolve(e.data.pk);
    };
    worker.onerror = () => {
      for (const j of jobs.values()) j.reject(new Error('worker failed'));
      jobs.clear();
      worker = null;
    };
  }
  function packFar(ob, F) {
    if (!worker) return Promise.resolve(buildFarArrays(ob, F));
    const id = ++jobId;
    return new Promise((resolve, reject) => {
      jobs.set(id, { resolve, reject });
      worker.postMessage({ id, far: ob.slice(0), F });
    }).catch(() => buildFarArrays(ob, F));
  }
  async function packInline(rec, buf, opt) {
    return packCell(rec, await gunzip(buf), opt);
  }
  function pack(rec, buf) {
    const opt = { icicles: quality >= 2 };
    if (!worker) return packInline(rec, buf, opt);
    const id = ++jobId;
    const copy = buf.slice(0);
    return new Promise((resolve, reject) => {
      jobs.set(id, { resolve, reject });
      worker.postMessage({ id, rec, buf, opt }, [buf]);
    }).catch(() => packInline(rec, copy, opt));
  }

  async function loadCell(c) {
    c.state = 'loading';
    loading++;
    try {
      const res = await fetch(base + c.rec.file);
      if (!res.ok) throw new Error(c.rec.file + ' ' + res.status);
      const buf = await res.arrayBuffer();
      if (disposed || c.state !== 'loading') return;
      const t0 = performance.now();
      const pk = await pack(c.rec, buf);
      if (disposed || c.state !== 'loading') return;
      const g = makeGeometry(pk);
      counts.buildMs = pk.ms != null ? pk.ms : performance.now() - t0;
      c.geo = g.geo;
      c.lod0 = g.lod0;
      c.lod1 = g.lod1;
      c.lodMid = g.lodMid;
      c.tris0 = g.lod0 / 3;
      c.tris1 = g.lod1 / 3;
      const mesh = new THREE.Mesh(g.geo, material);
      mesh.position.set(c.rec.o[0], c.rec.o[1], c.rec.o[2]);
      mesh.scale.set(c.rec.s[0], c.rec.s[1], c.rec.s[2]);
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 1;
      mesh.name = 'buildings-' + c.rec.key;
      group.add(mesh);
      c.mesh = mesh;
      c.state = 'ready';
      castCell(c);
      if (warm.parent) group.remove(warm);
      counts.loaded++;
      c.bytes = g.bytes;
      counts.bytes += g.bytes;
    } catch (e) {
      c.state = 'failed';
      console.warn('buildings: ' + e.message);
    } finally {
      loading--;
    }
  }

  let shadowSys = null, casterMat = null;
  const emptyGeo = new THREE.BufferGeometry();
  function castCell(c) {
    if (!shadowSys || !casterMat || !c.mesh) return;
    if (!c.shadowSrc) {
      c.shadowSrc = { geometry: c.geo, matrixWorld: c.mesh.matrixWorld, visible: true };
      try { shadowSys.addMaskCaster(c.shadowSrc, casterMat); } catch (e) { console.warn('buildings shadows: ' + e.message); }
    } else {
      c.shadowSrc.geometry = c.geo;
      c.shadowSrc.matrixWorld = c.mesh.matrixWorld;
      c.shadowSrc.visible = true;
    }
  }
  function setShadows(sys) {
    if (!sys || typeof sys.addMaskCaster !== 'function' || shadowSys) return false;
    shadowSys = sys;
    casterMat = new THREE.ShaderMaterial({
      uniforms: { sunDir: U.sunDir, wlMaskWin: sys.maskWin || { value: new THREE.Vector4(0, 0, 1, 0) } },
      vertexShader: CASTER_VS,
      fragmentShader: 'void main() { gl_FragColor = vec4(0.3, 1.0, 1.0, 1.0); }',
      blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      depthTest: false, depthWrite: false, side: THREE.DoubleSide
    });
    for (const c of cells) if (c.state === 'ready') castCell(c);
    castFar();
    return true;
  }
  let farCast = false;
  function castFar() {
    if (!shadowSys || !casterMat || !farMesh || farCast) return;
    farCast = true;
    try { shadowSys.addMaskCaster(farMesh, casterMat); } catch (e) { console.warn('buildings shadows: ' + e.message); }
  }

  function dropCell(c) {
    if (c.shadowSrc) { c.shadowSrc.geometry = emptyGeo; c.shadowSrc.visible = false; }
    if (c.mesh) { group.remove(c.mesh); c.mesh = null; }
    if (c.geo) { counts.bytes -= c.bytes || 0; c.geo.dispose(); c.geo = null; }
    c.state = 'none';
    counts.loaded = Math.max(0, counts.loaded - 1);
  }

  function update(dt, ctx) {
    if (!startArmed) arm();
    if (!index || disposed) return;
    const cam = (ctx && ctx.camera) || opts.camera;
    if (!cam) return;
    cam.updateMatrixWorld();
    camPos.setFromMatrixPosition(cam.matrixWorld);
    projView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projView);
    if (seasonU && seasonU.snowAmount) {
      const a = seasonU.snowAmount.value;
      const k = Math.min(1, Math.max(0, (a - 0.5) / 0.5));
      U.uRoofSnow.value = 0.4 * k * k * (3 - 2 * k);
    }
    const far = tier.far, near = tier.near, mid = tier.mid;
    let vis = 0, tris = 0, draws = 0, maskDirty = false;
    const want = wantList;
    want.length = 0;
    for (const c of cells) {
      const d = c.box.distanceToPoint(camPos);
      c.dist = d;
      if (c.state === 'none' && d < tier.load) want.push(c);
      else if (c.state === 'ready' && d > tier.load + 900) dropCell(c);
      const own = c.state === 'ready' && (d < mid || (c.own && d < mid + 120));
      c.own = own;
      const mi = (c.iz != null ? c.iz : 0) * 16 + (c.ix != null ? c.ix : 0);
      const mv = own ? 255 : 0;
      if (maskData[mi] !== mv) { maskData[mi] = mv; maskDirty = true; }
      if (c.state !== 'ready') continue;
      const show = own && frustum.intersectsBox(c.box);
      c.mesh.visible = show;
      if (!show) continue;
      const lod = d < tier.near2 ? c.lod0 : d < near ? c.lodMid : c.lod1;
      c.geo.setDrawRange(0, lod);
      vis++;
      draws++;
      tris += lod / 3;
    }
    if (maskDirty) cellMask.needsUpdate = true;
    if (farMesh) { draws++; tris += farTris; }
    if (want.length && loading < MAX_LOADS) {
      want.sort((a, b) => a.dist - b.dist);
      for (const c of want) {
        if (loading >= MAX_LOADS) break;
        loadCell(c);
      }
    }
    counts.visible = vis;
    counts.tris = tris;
    counts.draws = draws;
  }

  function setQuality(q) {
    quality = Math.max(0, Math.min(2, q | 0));
    if (quality > 0 && texKick) texKick();
    tier = TIERS[quality];
    U.uFade.value.x = tier.far;
    U.uDetail.value = tier.detail;
    U.uBump.value = tier.detail > 0 ? 0.03 : 0;
  }

  function each(x, z, r, fn) {
    if (!grid) return;
    const F = index.F;
    const gx0 = Math.floor((x - r) / 50), gx1 = Math.floor((x + r) / 50);
    const gz0 = Math.floor((z - r) / 50), gz1 = Math.floor((z + r) / 50);
    if (++stampN > 4e9) { stamp.fill(0); stampN = 1; }
    for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
      const a = grid.get(gx * 4096 + gz);
      if (!a) continue;
      for (let k = 0; k < a.length; k++) {
        const i = a[k];
        if (stamp[i] === stampN) continue;
        stamp[i] = stampN;
        fn(i, i * F);
      }
    }
  }

  function boxOf(o) {
    return { x: obst[o], z: obst[o + 1], hx: obst[o + 2], hz: obst[o + 3], angle: obst[o + 4], y: obst[o + 5], top: obst[o + 6], eave: obst[o + 7], style: obst[o + 8], radius: Math.hypot(obst[o + 2], obst[o + 3]), bottom: index.F > 15 ? obst[o + 15] : obst[o + 5] - 6 };
  }

  function localDist(o, x, z) {
    const i = o / index.F;
    const c = cosA[i], s = sinA[i];
    const dx = x - obst[o], dz = z - obst[o + 1];
    const u = dx * c + dz * s, v = -dx * s + dz * c;
    const qx = Math.abs(u) - obst[o + 2], qz = Math.abs(v) - obst[o + 3];
    return { d: Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0), u, v, c, s };
  }

  function buildingsNear(x, z, r, out = []) {
    out.length = 0;
    each(x, z, r, (i, o) => {
      const L = localDist(o, x, z);
      if (L.d <= r) out.push(Object.assign(boxOf(o), { dist: Math.max(0, L.d) }));
    });
    return out;
  }

  function nearAny(x, z, r = 0) {
    if (!grid) return false;
    const a = grid.get(Math.floor(x / 50) * 4096 + Math.floor(z / 50));
    if (r <= 25) {
      if (!a) return false;
      for (let k = 0; k < a.length; k++) {
        const i = a[k], o = i * index.F;
        const c = cosA[i], s = sinA[i];
        const dx = x - obst[o], dz = z - obst[o + 1];
        const qx = Math.abs(dx * c + dz * s) - obst[o + 2], qz = Math.abs(-dx * s + dz * c) - obst[o + 3];
        const ex = qx > 0 ? qx : 0, ez = qz > 0 ? qz : 0;
        const inside = qx > qz ? qx : qz;
        if ((ex > 0 || ez > 0 ? Math.sqrt(ex * ex + ez * ez) : inside) <= r) return true;
      }
      return false;
    }
    let hit = false;
    each(x, z, r, (i, o) => { if (!hit && localDist(o, x, z).d <= r) hit = true; });
    return hit;
  }

  function heightAtBox(o, u, v) {
    const hx = obst[o + 2], hz = obst[o + 3], top = obst[o + 6], eave = obst[o + 7];
    const along = hx >= hz ? Math.abs(v) / Math.max(hz, 0.1) : Math.abs(u) / Math.max(hx, 0.1);
    return eave + (top - eave) * Math.max(0, 1 - along);
  }

  function obstacleAt(x, y, z, r = 0) {
    let hit = null;
    each(x, z, r, (i, o) => {
      const L = localDist(o, x, z);
      if (L.d > r) return;
      if (y < obst[o + 5] - 8 - r) return;
      const roof = heightAtBox(o, L.u, L.v);
      if (y > roof + r) return;
      const depth = Math.min(r - L.d, roof + r - y);
      if (!hit || depth > hit.depth) {
        const qx = Math.abs(L.u) - obst[o + 2], qz = Math.abs(L.v) - obst[o + 3];
        let nx, nz;
        if (qx > qz) { nx = Math.sign(L.u) * L.c; nz = Math.sign(L.u) * L.s; } else { nx = -Math.sign(L.v) * L.s; nz = Math.sign(L.v) * L.c; }
        hit = Object.assign(boxOf(o), { kind: 'building', depth, dist: Math.max(0, L.d), nx, nz, roofY: roof });
      }
    });
    return hit;
  }

  function segmentHit(a, b, pad = 0.3) {
    if (!grid) return 1;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const hl = Math.hypot(dx, dz);
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    let best = 1;
    each(mx, mz, hl / 2 + pad, (i, o) => {
      const R = Math.hypot(obst[o + 2], obst[o + 3]) + pad;
      const ex = obst[o] - a.x, ez = obst[o + 1] - a.z;
      const l2 = dx * dx + dz * dz;
      const tc = l2 > 1e-9 ? Math.max(0, Math.min(1, (ex * dx + ez * dz) / l2)) : 0;
      const px = a.x + dx * tc - obst[o], pz = a.z + dz * tc - obst[o + 1];
      if (px * px + pz * pz > R * R) return;
      const c = cosA[i], s = sinA[i];
      const ax = a.x - obst[o], az = a.z - obst[o + 1];
      const u0 = ax * c + az * s, v0 = -ax * s + az * c;
      const du = dx * c + dz * s, dv = -dx * s + dz * c;
      const hx = obst[o + 2] + pad, hz = obst[o + 3] + pad;
      let t0 = 0, t1 = best;
      for (const [p0, d, h] of [[u0, du, hx], [v0, dv, hz]]) {
        if (Math.abs(d) < 1e-9) { if (Math.abs(p0) > h) return; continue; }
        let ta = (-h - p0) / d, tb = (h - p0) / d;
        if (ta > tb) { const tt = ta; ta = tb; tb = tt; }
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) return;
      }
      const g = obst[o + 5] - 8, top = obst[o + 6], eave = obst[o + 7];
      const ridgeU = obst[o + 2] >= obst[o + 3];
      const span = ridgeU ? obst[o + 3] : obst[o + 2];
      const N = 6;
      for (let k = 0; k <= N; k++) {
        const t = t0 + (t1 - t0) * k / N;
        const y = a.y + dy * t;
        const uu = u0 + du * t, vv = v0 + dv * t;
        const along = Math.abs(ridgeU ? vv : uu) / Math.max(span, 0.1);
        const roof = eave + (top - eave) * Math.max(0, 1 - along) + pad;
        if (y <= roof && y >= g) { if (t < best) best = t; return; }
      }
    });
    return best;
  }

  function blocks(a, b, pad = 0.25) {
    return segmentHit(a, b, pad) < 1;
  }

  function setVisible(v) { group.visible = !!v; }

  function obstacles() {
    const out = [];
    if (!obst || !index) return out;
    const F = index.F;
    for (let i = 0, o = 0; o < obst.length; i++, o += F) out.push(Object.assign(boxOf(o), { id: i }));
    return out;
  }

  function chimneys() {
    const out = [];
    if (!index) return out;
    for (const rec of index.cells) {
      const ch = rec.chim || [];
      for (let k = 0; k + 5 < ch.length; k += 6) out.push({ x: ch[k], y: ch[k + 1] + 0.95, z: ch[k + 2], ground: ch[k + 5], style: ch[k + 4], cell: rec.key });
    }
    const rank = (c) => Math.imul((Math.round(c.x * 10) ^ Math.round(c.z * 37)) >>> 0, 2654435761) >>> 0;
    out.sort((a, b) => rank(a) - rank(b));
    return out;
  }

  function stats() {
    let ready = 0;
    for (const c of cells) if (c.state === 'ready') ready++;
    return { quality, cells: cells.length, ready, loading, visible: counts.visible, draws: counts.draws, tris: Math.round(counts.tris), farTris, farMs: +counts.farMs.toFixed(1), far: tier.far, mid: tier.mid, near: tier.near, lastBuildMs: +counts.buildMs.toFixed(2), gpuMB: +(counts.bytes / 1e6).toFixed(2), buildings: obst && index ? obst.length / index.F : 0, failed: failed ? failed.message : null };
  }

  function dispose() {
    disposed = true;
    for (const c of cells) if (c.geo) c.geo.dispose();
    if (texture) texture.dispose();
    if (winTexture) winTexture.dispose();
    warmGeo.dispose();
    if (farMesh) farMesh.geometry.dispose();
    farMaterial.dispose();
    cellMask.dispose();
    emptyGeo.dispose();
    if (casterMat) casterMat.dispose();
    if (worker) { worker.terminate(); worker = null; }
    blank.dispose();
    material.dispose();
    scene.remove(group);
  }

  return { group, update, setQuality, dispose, stats, buildingsNear, nearAny, obstacleAt, segmentHit, blocks, obstacles, chimneys, setShadows, setVisible, ready, textures: texReady, start: arm, material, get cells() { return cells; } };
}
