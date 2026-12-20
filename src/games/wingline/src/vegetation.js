import * as THREE from 'three';
import * as LINE_DATA from './lines.js';
import { SEASON_GLSL, SEASON_PARAMS, seasonUniforms } from './season.js';
import { bcSupported, compressTexture } from './world-tex.js';

const DATA_URL = new URL('../textures/vegetation/', import.meta.url).href;
const GATE_CLEAR = { reach: 110, below: 9, side: 1.4, pad: 6, spread: 30 };
const CLEAR = { land: 50, landWobble: 0.18, landRamp: 24, approach: 150, approachW: 24, approachRamp: 18, glideLen: 320, glide: 3.2, glideOff: 30, glideSide: 2.5, exitR: 9, exitBack: 13, exitBackR: 5, exitRamp: 6, grassLand: 140, grassExit: 80 };
const STRIDE = 8;
const CHUNK = 500;
const BLOCKS = 8;
const BLOCK = CHUNK / BLOCKS;
const NB = BLOCKS * BLOCKS;
const TREE_GRID = 96;
const ROCK_GRID = 84;
const ELEV = [0, 22, 44, 65, 86];
const NE = ELEV.length;
const TYPES = 5;
const HH = 0.55;
const ATLAS = { cols: 3, rows: 2, tw: 512, th: 768 };
const BARK = { tiles: 5, tw: 256, th: 256, metres: 1.5 };
const SEASON_KEYS = ['summer', 'autumn', 'winter', 'spring'];

const SHADOW_TIERS = [null, { size: 1024, res: 1024, strength: 0.85 }, { size: 1536, res: 2048, strength: 0.9 }];
const TIERS = [
  { near: 85, fade: 16, lod0: 28, lod0Fade: 8, far: 950, farFade: 260, keep: 0.6, thin: 360, minKeep: 0.3, rockR: 170, rockHi: 45, houseR: 900, frame: 128, lod: [12, 28, 0.3] },
  { near: 130, fade: 22, lod0: 55, lod0Fade: 10, far: 1500, farFade: 360, keep: 0.82, thin: 560, minKeep: 0.32, rockR: 280, rockHi: 65, houseR: 1500, frame: 256, lod: [28, 55, 0.16] },
  { near: 200, fade: 28, lod0: 90, lod0Fade: 14, far: 2300, farFade: 460, keep: 1.0, thin: 850, minKeep: 0.36, rockR: 420, rockHi: 95, houseR: 2200, frame: 256, lod: [50, 90, 0.16] }
];

const SPECIES = [
  { name: 'spruce', kind: 'conifer', tint: [1.12, 1.0, 0.72], hMin: 18, hMax: 34, bark: 0 },
  { name: 'fir', kind: 'conifer', tint: [1.1, 1.0, 0.74], hMin: 18, hMax: 32, bark: 1 },
  { name: 'larch', kind: 'conifer', tint: [0.86, 0.8, 0.74], hMin: 15, hMax: 28, bark: 2 },
  { name: 'beech', kind: 'broadleaf', tint: [0.74, 0.66, 0.6], hMin: 14, hMax: 26, bark: 3 },
  { name: 'maple', kind: 'broadleaf', tint: [0.74, 0.66, 0.6], hMin: 12, hMax: 22, bark: 4 }
];

const FALLBACK_LIGHT = `
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 skyAmbient;
uniform vec3 groundBounce;
uniform vec3 fogColor;
uniform float fogDensity;
uniform float fogHeight;
vec2 terrainShade(vec3 wp) { return vec2(1.0); }
vec3 terrainLight(vec3 albedo, vec3 n, vec3 wp, float ao) {
  float lam = max(dot(n, sunDir), 0.0);
  float skyLight = 0.55 + 0.45 * n.y;
  return albedo * (sunColor * lam * 0.78 + vec3(0.72, 0.78, 0.88) * skyLight * 0.82 * ao);
}
vec3 terrainFog(vec3 col, vec3 wp) {
  float d = distance(cameraPosition, wp);
  float h = max(wp.y - fogHeight, 0.0);
  float f = 1.0 - exp(-d * fogDensity * exp(-h * 0.00045));
  return mix(col, fogColor, clamp(f, 0.0, 0.92));
}
`;

const VEG_SEASON = SEASON_GLSL + `
uniform float uBareK;
uniform float uTileBaked[5];
uniform float uSnowLoad;
float vegBaked(float type) {
  int t = int(type);
  return t == 0 ? uTileBaked[0] : t == 1 ? uTileBaked[1] : t == 2 ? uTileBaked[2] : t == 3 ? uTileBaked[3] : uTileBaked[4];
}
float vegSnowAt(vec3 p, float rnd) {
  return seasonSnow(p, vec3(0.0, 1.0, 0.0), 1.0, rnd * 2.0 - 1.0) * uSnowLoad;
}
float vegSnowFace(float ny) {
  return smoothstep(cos(radians(seasonSnowSlope + 14.0)), cos(radians(seasonSnowSlope - 6.0)), ny);
}
vec3 vegSeasonal(vec3 c, float type, float rnd, float flex, float tip) {
  float fresh = clamp((seasonGreen - 0.75) * 4.0, 0.0, 1.0);
  if (type < 1.5) c = mix(c, seasonRecolor(c, vec3(0.305, 0.515, 0.08)), fresh * smoothstep(0.55, 0.95, flex) * step(0.82, tip) * 0.85);
  if (vegBaked(type) > 0.5) {
    if (type < 1.5 || seasonAutumn < 0.01) return c;
    float r = fract(rnd * 3.7);
    vec3 tgt = type < 2.5 ? mix(vec3(0.694, 0.402, 0.048), vec3(0.658, 0.330, 0.040), r) : (r < 0.4 ? vec3(0.658, 0.413, 0.038) : r < 0.7 ? vec3(0.515, 0.171, 0.032) : r < 0.85 ? vec3(0.305, 0.070, 0.026) : vec3(0.156, 0.188, 0.045));
    return mix(c, seasonRecolor(c, tgt), clamp(seasonAutumn, 0.0, 1.0) * (1.0 - seasonBare) * 0.8);
  }
  if (type > 1.5) {
    vec3 o = type > 2.5 ? seasonBroadleaf(c, fract(rnd * 3.7)) : seasonLarch(c, fract(rnd * 3.7));
    return mix(o, seasonRecolor(o, vec3(0.31, 0.5, 0.085)) * 1.25, fresh * (0.55 + 0.2 * fract(rnd * 7.9)));
  }
  return mix(c, c * vec3(0.95, 0.96, 0.9), seasonAutumn * 0.3);
}
float vegSpringThin(float type) {
  return type > 2.5 ? 0.42 * clamp((seasonGreen - 0.75) * 4.0, 0.0, 1.0) : 0.0;
}
float vegSnowExpo(float y, float sun, float rnd) {
  float low = 1.0 - smoothstep(1000.0, 1250.0, y);
  return (1.0 - 0.5 * max(clamp(sun, 0.0, 1.0), low)) * (0.85 + 0.3 * fract(rnd * 41.3));
}
float vegSnowCover(float p, float load, float soft) {
  float th = 1.0 - 0.62 * load;
  return smoothstep(th - soft * 0.6, th + 0.1 + soft, p);
}
vec3 vegInstanceTint(float type, float rnd) {
  float h = fract(rnd * 29.3) - 0.5;
  return vec3(1.0 + 0.1 * h, 1.0, 1.0 - 0.12 * h) * (0.9 + 0.2 * fract(rnd * 13.7));
}
`;

const VEG_WIND = `
uniform float uTime;
uniform vec2 uWind;
uniform float uWindSpeed;
float vegGust(vec2 xz) {
  float a = sin(dot(xz, uWind) * 0.018 - uTime * 0.13);
  float b = sin(dot(xz, vec2(-uWind.y, uWind.x)) * 0.011 + uTime * 0.05) + 0.4 * sin(dot(xz, uWind) * 0.047 - uTime * 0.33);
  return uWindSpeed * (0.4 + 0.6 * smoothstep(-0.3, 1.0, a * 0.62 + b * 0.38));
}
float vegSway(float ph, float g) {
  return g * (0.55 + 0.45 * sin(uTime * 0.9 + ph)) + 0.14 * g * sin(uTime * 2.3 + ph * 1.7);
}
`;

const VEG_COMMON = `
uniform vec3 uShade;
uniform vec3 uFolSky;
uniform float uFolDeep;
uniform float uFolWrap;
uniform float uFolFloor;
uniform float uFolShade;
uniform float uFolDesat;
float vegShade(float lum) { return mix(uShade.z, 1.0, smoothstep(uShade.x, uShade.y, lum)); }
uniform float uFrame;
uniform float uTaa;
float vegJitter() {
  if (uTaa < 0.5) return 0.0;
  vec2 q = gl_FragCoord.xy + 5.588238 * mod(uFrame, 64.0);
  return (fract(52.9829189 * fract(dot(q, vec2(0.06711056, 0.00583715)))) - 0.5) * 0.35;
}
float vegCell(vec2 p) { vec2 c = floor(p); return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
float vegNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vegCell(i), vegCell(i + vec2(1.0, 0.0)), f.x), mix(vegCell(i + vec2(0.0, 1.0)), vegCell(i + vec2(1.0, 1.0)), f.x), f.y);
}
float vegDead(float type, float rnd) { return type < 1.5 && fract(rnd * 97.31) < 0.016 ? 1.0 : 0.0; }
vec3 vegFoliageS(vec3 albedo, vec3 n, vec3 wp, float ao, float trans, float sv, vec2 s) {
  float shadeK = 1.0 - smoothstep(0.08, 0.32, s.r);
  s.r *= sv;
  float nl = dot(n, sunDir);
  float lam = max(nl, 0.0);
  float wrap = clamp((nl + 0.45) / 1.45, 0.0, 1.0);
  vec3 top = skyAmbient * uFolSky;
  vec3 under = groundBounce * vec3(1.13, 1.43, 1.0);
  float upw = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 amb = (top * upw * mix(0.3 + 0.7 * ao, 0.12 + 0.88 * ao * ao, uFolDeep) + under * (1.0 - upw) * (0.45 + 0.55 * ao) + skyAmbient * uFolFloor + skyAmbient * vec3(0.84, 1.0, 0.78) * (uFolShade * shadeK * upw * (0.6 + 0.7 * ao))) * mix(1.0, s.g, 0.6);
  vec3 v = normalize(wp - cameraPosition);
  float back = pow(max(dot(v, sunDir), 0.0), 4.0) * trans;
  vec3 a = albedo * mix(1.0, ao, 0.7);
  a = mix(a, vec3(dot(a, vec3(0.2126, 0.7152, 0.0722))), uFolDesat * shadeK);
  vec3 direct = sunColor * (lam * 0.84 + (wrap - lam) * uFolWrap) * s.r;
  return a * (direct + amb) + a * sunColor * vec3(0.92, 1.0, 0.55) * back * 0.5 * s.r;
}
`;

const TREE_VS = VEG_WIND + VEG_SEASON + `
attribute vec4 iPosH;
attribute vec4 iParam;
attribute vec4 aMat;
uniform vec4 uRange;
uniform vec4 uFocus;
uniform vec3 uTint[5];
uniform float uBakeSnow;
uniform vec3 uLod;
uniform vec2 uLod0;
uniform vec2 uNearK;
uniform float uTwig;
uniform float uBakeCrown;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vWorld;
varying vec4 vInfo;
varying vec4 vTint;
varying vec4 vMeta;
varying float vH;
varying vec3 vLocal;
void main() {
  float h = iPosH.w;
  float w = iParam.x;
  float cr = cos(iParam.y), sr = sin(iParam.y);
  float type = floor(iParam.w);
  float rnd = fract(iParam.w);
  int ti = int(type);
  vec3 p = position;
  vec3 base = iPosH.xyz;
  float flex = aMat.y;
  float wood = step(0.5, aMat.z);
  float attach = -min(aMat.z, 0.0);
  float crownBase = floor(iParam.z) * 0.05;
  float deadB = 0.0;
#ifndef BAKE
  if (wood < 0.5 && type < 2.5 && attach > 0.0 && attach < crownBase) {
    if (attach < crownBase - 0.08 || uTwig < 0.5) p = vec3(0.0, attach, 0.0);
    else { deadB = 1.0; p = vec3(p.x * 0.55, attach + (p.y - attach) * 0.55, p.z * 0.55); }
  }
#else
  if (wood < 0.5 && type < 2.5 && attach > 0.0 && attach < uBakeCrown) p = vec3(0.0, attach, 0.0);
#endif
#ifdef BAKE
  float snow = uBakeSnow;
#else
  float snow = vegSnowAt(base + vec3(0.0, 0.6 * h, 0.0), rnd);
#endif
#ifdef BAKE
  float load = 0.0;
#else
  float load = snow;
#endif
  float cardL = floor(aMat.w) / 4000.0;
  float cardP = fract(aMat.w);
#ifndef BAKE
  if (wood < 0.5 && uLod.z > 0.0) {
    float dl = distance(cameraPosition, base + vec3(0.0, 0.5 * h, 0.0));
    if (cardP < uLod.z * smoothstep(uLod.x, uLod.y, dl)) p = vec3(0.0);
  }
#ifndef MID
  if (wood < 0.5 && cardP < uNearK.y) p = vec3(0.0);
#endif
#endif
  p.y -= load * flex * flex * cardL * 0.11;
  vec3 lp = vec3((cr * p.x - sr * p.z) * w, p.y, (sr * p.x + cr * p.z) * w) * h;
#ifdef BAKE
  vLocal = lp * 25.0;
#else
  vLocal = lp;
#endif
  vec3 n = normal;
  vec3 wn = vec3(cr * n.x - sr * n.z, n.y, sr * n.x + cr * n.z);
#ifndef BAKE
  float ph = rnd * 37.0 + base.x * 0.031 + base.z * 0.027;
  float g = vegGust(base.xz);
  float sway = vegSway(ph, g);
  lp.xz += uWind * (p.y * p.y * h * 0.0085 * sway);
  float cph = ph + p.x * 37.0 + p.z * 23.0 + p.y * 11.0;
  lp.y += flex * sin(uTime * 2.6 + cph) * 0.0032 * h * g;
  if (type > 2.5) lp += wn * flex * sin(uTime * 7.3 + cph * 3.1) * 0.0022 * h * g;
#endif
  vec3 world = base + lp;
  vN = wn;
  vWorld = world;
  vUv = wood > 0.5 ? vec2(uv.x, uv.y * h) : uv;
  vMeta = vec4(type, rnd, flex, fract(cardP * 7.31 + 0.13));
  vH = position.y;
#ifdef BAKE
  vInfo = vec4(aMat.x, 1.0, 0.0, wood);
  vTint = vec4(wood > 0.5 ? vec3(1.0) : uTint[ti], snow);
#else
  float d = distance(cameraPosition, base + vec3(0.0, 0.5 * h, 0.0)) * (0.92 + 0.16 * fract(rnd * 31.7));
  float far = smoothstep(uRange.x - uRange.y, uRange.x, d);
#ifdef MID
  far = max(far, 1.0 - smoothstep(uLod0.x - uLod0.y, uLod0.x, d));
#else
  far = max(far, smoothstep(uLod0.x - uLod0.y, uLod0.x, d));
#endif
  float dc = distance(cameraPosition, world);
  float nearK = 1.0 - smoothstep(1.2, 4.2, dc);
  float see = 0.0;
  if (uFocus.w > 0.5) {
    vec3 ca = uFocus.xyz - cameraPosition;
    float t = dot(world - cameraPosition, ca) / max(dot(ca, ca), 1.0);
    if (t > 0.0 && t < 1.0) see = 1.0 - smoothstep(1.4, 3.4, distance(world, cameraPosition + ca * t));
  }
  if (far >= 0.999) {
    gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
    return;
  }
  vInfo = vec4(aMat.x, fract(iParam.z), max(far, max(nearK, see)), wood > 0.5 ? 1.0 : -deadB);
  vTint = vec4((wood > 0.5 ? vec3(1.0) : uTint[ti]) * vegInstanceTint(type, rnd), snow);
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const TREE_FS = VEG_SEASON + `
uniform vec2 uNearK;
uniform float uBakeBoost;
uniform float uTwigThin;
uniform sampler2D uAtlas;
uniform sampler2D uBark;
uniform float uBakeMode;
uniform float uBarkM;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vWorld;
varying vec4 vInfo;
varying vec4 vTint;
varying vec4 vMeta;
varying float vH;
varying vec3 vLocal;
void main() {
  float type = vMeta.x;
  bool wood = vInfo.w > 0.5;
  bool deadB = vInfo.w < -0.5;
  vec3 dpx = dFdx(vWorld), dpy = dFdy(vWorld);
  vec3 gn = normalize(cross(dpx, dpy));
  if (dot(gn, cameraPosition - vWorld) < 0.0) gn = -gn;
  vec4 tex;
  float a, cover = 1.0, twig = 0.0;
  vec2 auv = vec2(0.0);
  if (wood) {
    float bt = type;
    vec2 buv = vec2((bt + clamp(fract(vUv.x), 0.03, 0.97)) / ${BARK.tiles.toFixed(1)}, vUv.y / uBarkM);
    tex = texture2D(uBark, buv);
    a = 1.0;
  } else {
    float tile = deadB ? 5.0 : type;
    vec2 off = vec2(mod(tile, ${ATLAS.cols.toFixed(1)}), ${(ATLAS.rows - 1).toFixed(1)} - floor(tile / ${ATLAS.cols.toFixed(1)}));
    auv = (off + clamp(vUv, 0.004, 0.996)) / vec2(${ATLAS.cols.toFixed(1)}, ${ATLAS.rows.toFixed(1)});
    tex = texture2D(uAtlas, auv);
    vec2 gx = dFdx(vUv * ${ATLAS.tw.toFixed(1)}), gy = dFdy(vUv * ${ATLAS.th.toFixed(1)});
    float lod = max(0.0, 0.5 * log2(max(dot(gx, gx), dot(gy, gy))));
    twig = deadB ? 1.0 : (type > 1.5 ? vegBaked(type) * seasonWeights.z : 0.0);
#ifdef BAKE
    a = tex.a * (1.0 + lod * (uBakeBoost + 0.3 * twig));
#else
    a = tex.a * (1.0 + lod * (0.32 + 0.3 * twig));
#endif
    if (vTint.a > 0.002) cover = texture2D(uAtlas, auv, 3.0).a;
  }
  float bh = wood ? dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722)) * 0.05 : 0.0;
  float bdx = dFdx(bh), bdy = dFdy(bh);
  float sp = 0.0;
  if (vTint.a > 0.002) {
    float gate = wood ? smoothstep(0.55, 0.9, normalize(vN).y) : smoothstep(0.17, 0.52, gn.y) * smoothstep(0.18, 0.42, vInfo.x) * smoothstep(0.12, 0.4, cover);
    if (gate > 0.005) {
      float cl = 0.62 * vegNoise(vLocal.xz * 2.2 + vLocal.y * 0.9 + vMeta.y * 31.0) + 0.38 * vegNoise(vLocal.zy * 5.3 + vLocal.x * 1.7 + vMeta.y * 17.0);
      float clump = smoothstep(0.3, 0.7, cl);
      sp = gate * (wood ? 0.5 + 0.5 * clump : clump);
    }
  }
#ifdef BAKE
  float sn = 0.0;
#else
  vec2 ts = terrainShade(vWorld);
  float sn = 0.0;
  if (sp > 0.0) {
    float load = vTint.a * vegSnowExpo(vWorld.y, ts.r, vMeta.y) * (type > 1.5 && !wood ? 1.0 - 0.6 * seasonBare : 1.0);
    sn = vegSnowCover(sp, load, 0.0);
    if (!wood && type < 1.5) sn *= 1.0 - 0.55 * vegBaked(type) * seasonWeights.z;
  }
#endif
#ifdef BAKE
  float bk = 0.0;
#else
  float bk = !wood && type > 1.5 ? uBareK * (1.0 - vegBaked(type)) : 0.0;
#endif
  if (!wood && !deadB) bk = max(bk, twig * uTwigThin);
  float bkCards = bk;
#ifndef BAKE
  if (!wood) bkCards = max(bk, vegSpringThin(type) * (1.0 - vegBaked(type)));
#endif
  if (vMeta.w < bkCards * 0.85) a = 0.0;
  a -= bk * 0.2;
  float dead = vegDead(type, vMeta.y);
  if (!wood) a -= dead * 0.4;
  float thr = vInfo.z > 0.001 ? 0.5 + vInfo.z * 0.53 * (0.25 + 0.75 * vegNoise(vUv * (wood ? vec2(5.0, 2.0) : vec2(22.0, 33.0)) + vMeta.y * 17.0)) : 0.5;
#ifdef BAKE
  if (a < 0.5) discard;
#else
  if (a < thr + (wood ? 0.0 : vegJitter())) discard;
#endif
  vec3 n = normalize(vN);
  if (wood) {
    vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (bdx * r1 + bdy * r2);
    n = normalize(abs(det) * n - grad);
  }
  vec3 albedo = tex.rgb;
  if (!wood) albedo *= type > 2.5 ? 0.86 + 0.28 * fract(vMeta.w * 13.17) : 0.94 + 0.12 * fract(vMeta.w * 13.17);
#ifndef BAKE
  if (!wood) albedo = vegSeasonal(albedo, type, vMeta.y, vMeta.z, vMeta.w);
  albedo = mix(albedo, vec3(0.15, 0.13, 0.11), dead * (wood ? 0.5 : 1.0));
  albedo *= vTint.rgb;
  float fl = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
  albedo = mix(albedo, vec3(0.74, 0.78, 0.84) * (0.6 + fl), seasonFrost * 0.025 * (wood ? 0.3 : 1.0));
#else
  albedo *= vTint.rgb;
#endif
#ifdef BAKE
  if (uBakeMode < 0.5) gl_FragColor = vec4(max(albedo, 0.0), 1.0);
  else {
    vec3 vn = normalize(mat3(viewMatrix) * n);
    gl_FragColor = vec4(vn.xy * 0.5 + 0.5, sp, vInfo.x);
  }
#else
  vec3 ln = normalize(mix(n, vec3(0.0, 1.0, 0.0), sn * 0.6));
  float sv = mix(1.0, treeShadowAt(vWorld), (1.0 - smoothstep(0.12, 0.6, vH)) * 0.65);
  vec3 snowAlb = seasonSnowAlbedo(fract(vMeta.y * 5.3)) * mix(vec3(0.8, 0.9, 1.12), vec3(1.0), clamp(ts.r * sv, 0.0, 1.0) * smoothstep(0.04, 0.3, dot(ln, sunDir)));
  float aoN = vInfo.x;
#ifndef MID
  if (!wood && uNearK.x > 1.001) {
    aoN = pow(vInfo.x, uNearK.x);
    albedo *= 0.86 + 0.28 * vMeta.w;
  }
#endif
  albedo = mix(albedo * vegShade(vInfo.y), snowAlb, sn);
  vec3 col = vegFoliageS(albedo, ln, vWorld, mix(aoN, 1.0, sn * 0.5), wood ? 0.0 : 0.35 * (1.0 - sn), sv, ts);
#ifdef TS_FOG_RAMP
  col = terrainFogS(col, vWorld, ts.r);
#else
  col = terrainFog(col, vWorld);
#endif
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
#endif
}`;

const IMP_VS = VEG_WIND + VEG_SEASON + `
attribute vec4 iPosH;
attribute vec4 iParam;
uniform vec4 uRange;
uniform vec3 uThin;
uniform float uHalfW[5];
uniform vec3 uTint[5];
varying vec2 vUv0;
varying vec2 vUv1;
varying float vT;
varying vec3 vRight;
varying vec3 vUp;
varying vec3 vToCam;
varying vec3 vWorld;
varying vec4 vInfo;
varying vec4 vTint;
varying float vH;
void main() {
  float h = iPosH.w;
  float type = floor(iParam.w);
  float rnd = fract(iParam.w);
  vec3 center = iPosH.xyz + vec3(0.0, 0.5 * h, 0.0);
  vec3 tc = cameraPosition - center;
  float d = length(tc);
  vec3 toCam = tc / max(d, 0.001);
  float dj = d * (0.92 + 0.16 * fract(rnd * 31.7));
  float fadeIn = smoothstep(uRange.x - uRange.y, uRange.x, dj);
  float fadeOut = 1.0 - smoothstep(uRange.z - uRange.w, uRange.z, d);
  float kf = clamp(uThin.x * uThin.x / max(d * d, 1.0), uThin.y, 1.0);
  if (fadeIn <= 0.0 || fadeOut <= 0.0 || rnd > kf * uThin.z) {
    gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
    return;
  }
  float grow = pow(1.0 / kf, 0.15);
  vec3 right = cross(vec3(0.0, 1.0, 0.0), toCam);
  float rl = length(right);
  right = rl > 0.001 ? right / rl : vec3(1.0, 0.0, 0.0);
  vec3 up = cross(toCam, right);
  float el = degrees(asin(clamp(toCam.y, 0.0, 1.0)));
  vH = mix(position.y * 0.5 + 0.5, 0.9, smoothstep(10.0, 60.0, el));
  float ef = el < ${ELEV[1].toFixed(1)} ? el / ${(ELEV[1] - ELEV[0]).toFixed(1)} : (el < ${ELEV[2].toFixed(1)} ? 1.0 + (el - ${ELEV[1].toFixed(1)}) / ${(ELEV[2] - ELEV[1]).toFixed(1)} : (el < ${ELEV[3].toFixed(1)} ? 2.0 + (el - ${ELEV[2].toFixed(1)}) / ${(ELEV[3] - ELEV[2]).toFixed(1)} : 3.0 + min((el - ${ELEV[3].toFixed(1)}) / ${(ELEV[4] - ELEV[3]).toFixed(1)}, 1.0)));
  float f0 = floor(min(ef, ${(NE - 1.001).toFixed(3)}));
  vT = ef - f0;
  float hw = uHalfW[int(type)] * iParam.x * h * grow;
  float hh = ${HH.toFixed(3)} * h * grow;
  vec3 pos = center + right * (position.x * hw) + up * (position.y * hh);
  float ph = rnd * 37.0 + iPosH.x * 0.031 + iPosH.z * 0.027;
  float sway = vegSway(ph, vegGust(iPosH.xz));
  float ty = position.y * 0.5 + 0.5;
  pos.xz += uWind * (ty * ty * h * 0.0085 * sway);
  float mirror = fract(rnd * 7.31) > 0.5 ? -1.0 : 1.0;
  float u = mirror > 0.0 ? position.x * 0.5 + 0.5 : 0.5 - position.x * 0.5;
  float v = position.y * 0.5 + 0.5;
  vUv0 = vec2((f0 + u) / ${NE.toFixed(1)}, (type + v) / ${TYPES.toFixed(1)});
  vUv1 = vec2((f0 + 1.0 + u) / ${NE.toFixed(1)}, (type + v) / ${TYPES.toFixed(1)});
  vRight = right * mirror;
  vUp = up;
  vToCam = toCam;
  vWorld = pos;
  vInfo = vec4(fract(iParam.z), fadeIn, fadeOut, vegSnowAt(iPosH.xyz + vec3(0.0, 0.6 * h, 0.0), rnd));
  vTint = vec4(vegInstanceTint(type, rnd), type + rnd * 0.99);
  gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
}`;

const IMP_FS = VEG_SEASON + `
uniform float uImpGain;
uniform float uImpSnowSoft;
uniform float uImpSnowLoad;
uniform float uImpBoost;
uniform sampler2D uAlb;
uniform sampler2D uNor;
uniform vec2 uAtlasSize;
varying vec2 vUv0;
varying vec2 vUv1;
varying float vT;
varying vec3 vRight;
varying vec3 vUp;
varying vec3 vToCam;
varying vec3 vWorld;
varying vec4 vInfo;
varying vec4 vTint;
varying float vH;
void main() {
  vec4 alb = vT < 0.04 ? texture2D(uAlb, vUv0) : (vT > 0.96 ? texture2D(uAlb, vUv1) : mix(texture2D(uAlb, vUv0), texture2D(uAlb, vUv1), vT));
  vec2 gx = dFdx(vUv0 * uAtlasSize), gy = dFdy(vUv0 * uAtlasSize);
  float lod = max(0.0, 0.5 * log2(max(dot(gx, gx), dot(gy, gy))));
  float itype = floor(vTint.a), irnd = fract(vTint.a);
  float a = alb.a * (1.0 + lod * (uImpBoost + 0.3 * (itype > 1.5 ? vegBaked(itype) * seasonWeights.z : 0.0)));
  float fade = max(1.0 - vInfo.y, 1.0 - vInfo.z);
  float nz = fade > 0.001 ? vegNoise(vUv0 * uAtlasSize * 0.12) : 0.0;
  float bk = itype > 1.5 ? max(uBareK, vegSpringThin(itype)) * (1.0 - vegBaked(itype)) : 0.0;
  a -= vegDead(itype, irnd) * 0.4;
  if (bk > 0.001 || fade > 0.001) nz = vegNoise(vUv0 * uAtlasSize * 0.12);
  if (a < 0.5 + vegJitter() + fade * 0.53 * (0.25 + 0.75 * nz) + bk * 0.62 * (0.35 + 0.65 * nz)) discard;
  vec4 nm = vT < 0.04 ? texture2D(uNor, vUv0) : (vT > 0.96 ? texture2D(uNor, vUv1) : mix(texture2D(uNor, vUv0), texture2D(uNor, vUv1), vT));
  vec2 nxy = nm.xy * 2.0 - 1.0;
  vec3 nv = vec3(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.0)));
  vec3 n = normalize(vRight * nv.x + vUp * nv.y + vToCam * nv.z);
  vec2 ts = terrainShade(vWorld);
  float sn = 0.0;
  if (vInfo.w > 0.002 && nm.b > 0.004) sn = vegSnowCover(nm.b, uImpSnowLoad * vInfo.w * vegSnowExpo(vWorld.y, ts.r, irnd) * (itype > 1.5 ? 1.0 - 0.6 * seasonBare : 1.0), uImpSnowSoft);
  vec3 albedo = vegSeasonal(alb.rgb, itype, irnd, 0.6, 0.0) * vTint.rgb * uImpGain;
  albedo = mix(albedo, vec3(0.15, 0.13, 0.11), vegDead(itype, irnd));
  float fl = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
  albedo = mix(albedo, vec3(0.74, 0.78, 0.84) * (0.6 + fl), seasonFrost * 0.025);
  vec3 ln = normalize(mix(n, vec3(0.0, 1.0, 0.0), sn * 0.6));
  float sv = mix(1.0, treeShadowAt(vWorld), (1.0 - smoothstep(0.12, 0.6, vH)) * 0.65);
  vec3 snowAlb = seasonSnowAlbedo(fract(irnd * 5.3)) * mix(vec3(0.8, 0.9, 1.12), vec3(1.0), clamp(ts.r * sv, 0.0, 1.0) * smoothstep(0.04, 0.3, dot(ln, sunDir)));
  albedo = mix(albedo * vegShade(vInfo.x), snowAlb, sn);
  vec3 col = vegFoliageS(albedo, ln, vWorld, mix(nm.a, 1.0, sn * 0.5), 0.35 * (1.0 - sn), sv, ts);
#ifdef TS_FOG_RAMP
  col = terrainFogS(col, vWorld, ts.r);
#else
  col = terrainFog(col, vWorld);
#endif
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const TREE_SHADOW_GLSL = `
uniform sampler2D treeShadow;
uniform vec4 treeShadowWin;
float treeShadowAt(vec3 wp) {
  if (treeShadowWin.w <= 0.0) return 1.0;
  vec2 uv = (wp.xz - treeShadowWin.xy) / treeShadowWin.z;
  float e = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y));
  if (e <= 0.0) return 1.0;
  return mix(1.0, texture2D(treeShadow, uv).r, treeShadowWin.w * smoothstep(0.0, 0.08, e));
}
`;

const SHADOW_VS = `
attribute vec4 iPosH;
attribute vec4 iParam;
uniform vec3 sunDir;
uniform vec4 uWin;
uniform float uHalfW[5];
varying vec2 vL;
varying vec4 vS;
void main() {
  float h = iPosH.w;
  float type = floor(iParam.w);
  float R = uHalfW[int(type)] * iParam.x * h;
  vec2 hz = sunDir.xz;
  float hl = max(length(hz), 0.05);
  vec2 d = -hz / hl;
  float tanE = max(sunDir.y, 0.05) / hl;
  float len = h / tanE;
  float a = mix(-R * 1.25, len + R * 0.5, position.y * 0.5 + 0.5);
  float c = position.x * R * 1.2;
  vec2 p = iPosH.xz + d * a + vec2(-d.y, d.x) * c;
  vL = vec2(a, c);
  vS = vec4(h, R, tanE, iParam.w);
  gl_Position = vec4((p - uWin.xy) / uWin.z * 2.0 - 1.0, 0.0, 1.0);
}`;

const SHADOW_FS = `
uniform float uBareK;
varying vec2 vL;
varying vec4 vS;
void main() {
  float h = vS.x, R = vS.y, tanE = vS.z;
  float type = floor(vS.w);
  float rnd = fract(vS.w);
  float a = vL.x, c = abs(vL.y);
  float sh;
  if (type < 2.5) {
    float base = 0.06 * h / tanE;
    float u = clamp(a * tanE / h, 0.0, 1.0);
    float r = R * pow(max(0.0, (1.0 - u) / 0.94), 0.9);
    float inside = a < base ? R - length(vec2(a - base, c)) : r - c;
    sh = smoothstep(-0.8, 0.9, inside);
  } else {
    float a0 = 0.56 * h / tanE;
    float ra = R + 0.33 * h / tanE;
    float q = length(vec2((a - a0) / ra, c / R));
    sh = 1.0 - smoothstep(0.82, 1.06, q);
  }
  float dens = type < 1.5 ? 0.78 : (type < 2.5 ? 0.55 * (1.0 - 0.65 * uBareK) : 0.66 * (1.0 - 0.75 * uBareK));
  if (type < 1.5 && fract(rnd * 97.31) < 0.016) dens *= 0.4;
  gl_FragColor = vec4(1.0 - sh * dens, 1.0, 1.0, 1.0);
}`;

const ROCK_VS = `
attribute vec4 iPosH;
attribute vec4 iParam;
uniform float uRockR;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vLocal;
varying vec2 vInfo;
void main() {
  float s = iPosH.w;
  if (distance(cameraPosition, iPosH.xyz) > uRockR * (0.3 + 0.7 * min(1.0, s / 2.5))) {
    gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
    return;
  }
  float cr = cos(iParam.y), sr = sin(iParam.y);
  float rnd = fract(iParam.w);
  float slab = floor(iParam.z);
  vec3 sc = vec3(iParam.x, (0.7 + 0.45 * fract(rnd * 5.3)) * (1.0 - 0.11 * slab), 0.75 + 0.5 * fract(rnd * 9.1)) * s;
  vec3 p = position * sc;
  vec3 lp = vec3(cr * p.x - sr * p.z, p.y, sr * p.x + cr * p.z);
  vec3 n = normal / sc;
  vN = vec3(cr * n.x - sr * n.z, n.y, sr * n.x + cr * n.z);
  vWorld = iPosH.xyz + lp;
  vLocal = position;
  vInfo = vec2(fract(iParam.z), rnd);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const ROCK_FS = SEASON_GLSL + `
uniform sampler2D rockMap;
uniform sampler2D rockC;
uniform sampler2D rockN;
uniform sampler2D rockM;
uniform vec4 rockTile;
uniform vec3 rockGrey;
uniform vec3 rockWarm;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vLocal;
varying vec2 vInfo;
vec3 rockNrm(vec2 uv) {
  vec3 t = texture2D(rockN, uv).rgb;
  vec2 xy = t.xy * 2.0 - 1.0;
  return vec3(xy, sqrt(max(1.0 - dot(xy, xy), 0.0)));
}
void main() {
  vec3 n = normalize(vN);
  vec3 w = pow(abs(n), vec3(4.0));
  w /= (w.x + w.y + w.z);
  float photo = clamp(vInfo.x, 0.2, 0.66);
  float pl = max(pow(photo, 2.2) * 1.3, 0.11);
  vec3 tint = mix(vec3(1.03, 0.99, 0.92), vec3(0.98, 0.98, 0.96), fract(vInfo.y * 3.7));
  vec3 base = vec3(1.0, 0.96, 0.89) * pl * tint * (0.86 + 0.28 * fract(vInfo.y * 7.9));
  vec3 albedo;
  if (rockTile.y > 0.5) {
    float ra = vInfo.y * 6.2831;
    mat2 R = mat2(cos(ra), sin(ra), -sin(ra), cos(ra));
    vec3 p = vWorld * rockTile.x + vInfo.y * 17.0;
    vec2 ux = R * p.zy, uy = R * p.xz, uz = R * p.xy;
    vec3 c = texture2D(rockC, ux).rgb * w.x + texture2D(rockC, uy).rgb * w.y + texture2D(rockC, uz).rgb * w.z;
    vec3 tx = rockNrm(ux), ty = rockNrm(uy), tz = rockNrm(uz);
    tx.xy = tx.xy * R; ty.xy = ty.xy * R; tz.xy = tz.xy * R;
    n = normalize(n + (vec3(0.0, tx.y, tx.x) * w.x + vec3(ty.x, 0.0, ty.y) * w.y + vec3(tz.x, tz.y, 0.0) * w.z) * 0.9);
    vec3 cc = mix(vec3(1.0), clamp(c / 0.214, vec3(0.3), vec3(2.2)), 0.62);
    if (rockTile.w > 0.5) {
      vec3 pm = vWorld * rockTile.z + vInfo.y * 5.0;
      vec3 m = texture2D(rockM, R * pm.zy).rgb * w.x + texture2D(rockM, R * pm.xz).rgb * w.y + texture2D(rockM, R * pm.xy).rgb * w.z;
      cc *= mix(vec3(1.0), clamp(m / 0.214, vec3(0.45), vec3(1.7)), 0.75);
    }
    vec3 pal = mix(rockGrey, rockWarm, fract(vInfo.y * 7.9) * 0.7);
    float palL = max(dot(pal, vec3(0.2126, 0.7152, 0.0722)), 0.02);
    float bl = dot(base, vec3(0.2126, 0.7152, 0.0722));
    albedo = pal * mix(1.0, bl / palL, 0.7) * cc;
  } else {
    vec3 p = vWorld * 0.45 + vInfo.y * 17.0;
    vec3 tex = texture2D(rockMap, p.zy).rgb * w.x + texture2D(rockMap, p.xz).rgb * w.y + texture2D(rockMap, p.xy).rgb * w.z;
    vec3 p2 = vWorld * 0.11 + vInfo.y * 5.0;
    vec3 tex2 = texture2D(rockMap, p2.zy).rgb * w.x + texture2D(rockMap, p2.xz).rgb * w.y + texture2D(rockMap, p2.xy).rgb * w.z;
    vec3 mean = textureLod(rockMap, vec2(0.5), 14.0).rgb;
    float ml = max(dot(mean, vec3(0.2126, 0.7152, 0.0722)), 0.02);
    vec3 dtl = (tex * 0.6 + tex2 * 0.4) / ml;
    float dl = dot(dtl, vec3(0.2126, 0.7152, 0.0722));
    vec3 detail = clamp(mix(vec3(dl), dtl, 0.3), vec3(0.4), vec3(1.7));
    albedo = base * mix(vec3(1.0), detail, 0.85);
  }
  float facet = 0.93 + 0.14 * fract(sin(dot(floor(normalize(vN) * 3.0 + 0.5), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  albedo *= facet;
  float moss = smoothstep(0.6, 0.95, n.y) * (0.15 + 0.4 * fract(vInfo.y * 11.3));
  albedo = mix(albedo, albedo * mix(vec3(0.8, 0.9, 0.66), vec3(0.92, 0.84, 0.64), seasonAutumn), moss);
  float sr = seasonSnowCover(vWorld, n, fract(vInfo.y * 17.3) * 2.0 - 1.0);
  sr = smoothstep(0.2, 0.6, sr + 0.25 * (fract(vInfo.y * 23.1) - 0.5) * sr);
  albedo = mix(albedo, vec3(0.8, 0.83, 0.88), sr);
  float ao = 0.62 + 0.38 * smoothstep(-0.3, 0.55, vLocal.y);
  vec3 col = terrainLight(albedo * mix(1.0, ao, 0.45), n, vWorld, ao);
  col = terrainFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const HOUSE_VS = `
attribute vec4 iPosH;
attribute vec4 iParam;
attribute vec2 aKind;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vLocal;
varying vec3 vObjN;
varying vec4 vInfo;
void main() {
  float len = iPosH.w, wid = iParam.x;
  float eave = floor(iParam.w);
  float rnd = fract(iParam.w);
  float ridge = eave + wid * 0.36;
  float k = aKind.x;
  float over = aKind.y > 0.5 ? 0.7 : 0.0;
  float y = k < 0.5 ? -3.0 : (k < 1.5 ? eave : (k < 2.5 ? eave - over * 0.72 : ridge));
  vec3 lp = vec3(position.x * (len + 2.0 * over), y, position.z * (wid + 2.0 * over));
  float cr = cos(iParam.y), sr = sin(iParam.y);
  vec3 wp = vec3(cr * lp.x - sr * lp.z, lp.y, sr * lp.x + cr * lp.z);
  vWorld = iPosH.xyz + wp;
  vN = vec3(cr * normal.x - sr * normal.z, normal.y, sr * normal.x + cr * normal.z);
  vObjN = normal;
  vLocal = lp;
  float c = iParam.z;
  vInfo = vec4(floor(c / 65536.0), floor(mod(c, 65536.0) / 256.0), mod(c, 256.0), rnd + aKind.y * 2.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const SOCK_VS = `
attribute vec4 iPosH;
attribute vec4 iParam;
attribute vec3 aSock;
uniform float uTime;
uniform vec2 uWind;
uniform float uWindSpeed;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vSock;
void main() {
  vec3 p = position;
  vec3 n = normal;
  if (aSock.x > 0.5) {
    float u = aSock.y;
    float ext = clamp(uWindSpeed, 0.0, 1.0);
    float droop = (1.0 - ext) * 1.3 + 0.08;
    float fl = sin(uTime * 7.3 - u * 7.0 + iParam.w * 9.0) * (0.03 + 0.05 * ext) * u;
    float sw = sin(uTime * 1.3 + iParam.w * 4.0) * 0.12 * (1.0 - 0.5 * ext);
    vec2 dir = normalize(uWind + vec2(-uWind.y, uWind.x) * sw);
    float L = p.x;
    float ang = droop * u;
    vec3 axis = vec3(dir.x * cos(ang), -sin(ang), dir.y * cos(ang));
    vec3 side = normalize(vec3(-dir.y, 0.0, dir.x));
    vec3 up = cross(side, axis);
    p = vec3(0.0, 6.0, 0.0) + axis * L + side * (p.z + fl) + up * (p.y + fl * 0.6);
    n = normalize(side * n.z + up * n.y + axis * n.x);
  }
  vWorld = iPosH.xyz + p;
  vN = n;
  vSock = aSock;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const SOCK_FS = `
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vSock;
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 albedo;
  if (vSock.x > 0.5) albedo = mod(floor(vSock.y * 5.0), 2.0) < 0.5 ? vec3(0.62, 0.13, 0.025) : vec3(0.7, 0.7, 0.68);
  else albedo = vec3(0.45, 0.45, 0.44);
  vec3 col = terrainLight(albedo, n, vWorld, 1.0);
  col = terrainFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const HOUSE_FS = `
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vLocal;
varying vec3 vObjN;
varying vec4 vInfo;
void main() {
  vec3 n = normalize(vN);
  float rnd = fract(vInfo.w);
  float roof = step(1.5, vInfo.w);
  vec3 albedo;
  float ao = 1.0;
  if (roof > 0.5) {
    vec3 rc = pow(vInfo.rgb / 255.0, vec3(2.2));
    float stripe = smoothstep(0.75, 0.95, fract(abs(vLocal.z) * 3.2));
    albedo = rc * (0.92 - 0.18 * stripe);
  } else {
    float h = vLocal.y;
    float split = 2.4 + rnd * 1.6;
    vec3 plaster = vec3(0.58, 0.56, 0.52) * (0.9 + 0.2 * fract(rnd * 7.3));
    vec3 wood = mix(vec3(0.13, 0.075, 0.045), vec3(0.22, 0.14, 0.08), fract(rnd * 3.1));
    albedo = (h < split && rnd < 0.75) ? plaster : wood;
    float u = abs(vObjN.z) > 0.5 ? vLocal.x : vLocal.z;
    float fu = fract(u / 2.4 + 0.5), fv = fract(h / 2.7);
    float win = step(0.36, fu) * step(fu, 0.64) * step(0.32, fv) * step(fv, 0.74) * step(0.6, h);
    albedo = mix(albedo, vec3(0.025, 0.03, 0.035), win * 0.92 * (1.0 - step(0.5, abs(vObjN.x)) * step(fract(rnd * 5.7), 0.4)));
    float board = step(0.1, fract(u * 3.3 + rnd * 7.0));
    albedo *= (h < split && rnd < 0.75) ? 1.0 : 0.82 + 0.18 * board;
    float side = step(0.5, abs(vObjN.z));
    float bh = h - split;
    float bal = side * step(0.15, bh) * step(bh, 1.05);
    float slat = step(0.45, fract(u * 6.0 + 0.25));
    float rail = step(0.9, bh) + step(bh, 0.24);
    vec3 balc = vec3(0.09, 0.055, 0.035) * (0.75 + 0.25 * max(slat, rail));
    albedo = mix(albedo, balc, bal * 0.95);
    ao = 0.55 + 0.45 * smoothstep(-0.5, 1.5, h);
    ao *= 1.0 - 0.35 * side * smoothstep(-0.6, 0.0, bh) * (1.0 - smoothstep(0.0, 0.15, bh));
  }
  vec3 col = terrainLight(albedo * mix(1.0, ao, 0.6), n, vWorld, ao);
  col = terrainFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const GRASS_TIERS = [null, { r: 26, dens: 2.2, cell: 8, perFrame: 10 }, { r: 38, dens: 2.8, cell: 8, perFrame: 14 }];

const GRASS_VS = SEASON_GLSL + `
attribute vec4 iPosH;
attribute vec4 iParam;
attribute vec3 aMat;
uniform float uTime;
uniform vec2 uWind;
uniform vec3 uGrass;
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vCol;
varying float vT;
void main() {
  vec3 base = iPosH.xyz;
  float rnd = iParam.w;
  float d = distance(cameraPosition, base);
  float dEnd = uGrass.x * (1.0 - 0.7 * rnd);
  float fade = (1.0 - smoothstep(dEnd * 0.72, dEnd, d)) * smoothstep(0.5, 1.6, d);
  fade *= 1.0 - smoothstep(0.25, 0.6, seasonSnowCover(base, vec3(0.0, 1.0, 0.0), rnd * 2.0 - 1.0));
  if (fade <= 0.002) {
    gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
    return;
  }
  float h = iPosH.w * fade;
  float cr = cos(iParam.y), sr = sin(iParam.y);
  vec3 p = position;
  float t = aMat.x;
  vec3 lp = vec3((cr * p.x - sr * p.z) * iParam.x, p.y, (sr * p.x + cr * p.z) * iParam.x) * h;
  float ph = aMat.y * 6.2831 + base.x * 0.37 + base.z * 0.29;
  float gust = 0.55 + 0.45 * sin(uTime * 0.8 + base.x * 0.045 + base.z * 0.035);
  float sway = (sin(uTime * 2.3 + ph) * 0.5 + sin(uTime * 4.1 + ph * 1.7) * 0.18 + 0.32) * gust;
  lp.xz += uWind * (t * t * h * 0.3 * sway);
  lp.y -= t * t * h * 0.06 * abs(sway);
  vec3 n = normal;
  vN = vec3(cr * n.x - sr * n.z, n.y, sr * n.x + cr * n.z);
  vWorld = base + lp;
  vT = t;
  float c = iParam.z;
  vec3 srgb = vec3(floor(c / 65536.0), floor(mod(c, 65536.0) / 256.0), mod(c, 256.0)) / 255.0;
  vCol = pow(srgb, vec3(2.2));
  vCol = seasonGrass(vCol, base.y, rnd);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const GRASS_FS = `
varying vec3 vWorld;
varying vec3 vN;
varying vec3 vCol;
varying float vT;
void main() {
  vec3 bn = normalize(vN);
  if (!gl_FrontFacing) bn = -bn;
  vec3 n = normalize(mix(bn, vec3(0.0, 1.0, 0.0), 0.62));
  float ao = mix(0.52, 1.0, smoothstep(0.0, 0.7, vT));
  vec3 albedo = vCol * mix(0.82, 1.2, vT) * mix(vec3(1.0), vec3(1.05, 1.03, 0.86), vT * vT);
  vec3 col = terrainLight(albedo * ao, n, vWorld, ao);
  vec2 s = terrainShade(vWorld);
  vec3 v = normalize(vWorld - cameraPosition);
  float back = pow(max(dot(v, sunDir), 0.0), 3.0) * vT;
  col += albedo * sunColor * back * 0.3 * s.r;
  col = terrainFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function mulberry32(a) {
  const st = new Int32Array([a | 0]);
  return function () {
    st[0] = (st[0] + 0x6D2B79F5) | 0;
    const a = st[0];
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hyp2(a, b) {
  return Math.sqrt(a * a + b * b);
}

function copy8(dst, di, src, si) {
  for (let c = 0; c < 8; c++) dst[di + c] = src[si + c];
}

function copyRange(dst, di, src, si, n) {
  for (let c = 0; c < n; c++) dst[di + c] = src[si + c];
}

function hash2(i, j) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function hash3(i, j, k) {
  return hash2(i + Math.imul(k, 1013), j - Math.imul(k, 7919));
}

function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z);
  const u = x - i, v = z - j;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}

function vnoise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const u = x - i, v = y - j, w = z - k;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v), sw = w * w * (3 - 2 * w);
  const l = (a, b, t) => a + (b - a) * t;
  const c00 = l(hash3(i, j, k), hash3(i + 1, j, k), su), c10 = l(hash3(i, j + 1, k), hash3(i + 1, j + 1, k), su);
  const c01 = l(hash3(i, j, k + 1), hash3(i + 1, j, k + 1), su), c11 = l(hash3(i, j + 1, k + 1), hash3(i + 1, j + 1, k + 1), su);
  return l(l(c00, c10, sv), l(c01, c11, sv), sw);
}

function smooth(a, b, x) {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function norm3(x, y, z) {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function builder() {
  const P = [], N = [], UV = [], M = [], I = [], PR = [];
  let prio = 2;
  return {
    prio(v) { prio = v; },
    v(p, n, uv, m) {
      P.push(p[0], p[1], p[2]);
      N.push(n[0], n[1], n[2]);
      UV.push(uv[0], uv[1]);
      M.push(m[0], m[1], m[2], m[3] || 0);
      return P.length / 3 - 1;
    },
    tri(a, b, c) { I.push(a, b, c); PR.push(prio); },
    quad(a, b, c, d) { I.push(a, b, c, a, c, d); PR.push(prio, prio); },
    build() {
      const order = PR.map((p, i) => i).sort((x, y) => PR[y] - PR[x] || x - y);
      const SI = new Array(I.length);
      order.forEach((t, k) => { SI[k * 3] = I[t * 3]; SI[k * 3 + 1] = I[t * 3 + 1]; SI[k * 3 + 2] = I[t * 3 + 2]; });
      const sorted = order.map((t) => PR[t]);
      const fixed = sorted.filter((p) => p >= 1).length;
      const lodCount = (f) => (fixed + Math.round((sorted.length - fixed) * f)) * 3;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
      g.setAttribute('aMat', new THREE.Float32BufferAttribute(M, 4));
      g.setIndex(SI);
      g.userData.lod = [lodCount(0.55), lodCount(1)];
      let r = 0, top = 0;
      for (let i = 0; i < P.length; i += 3) { r = Math.max(r, Math.hypot(P[i], P[i + 2])); top = Math.max(top, P[i + 1]); }
      g.userData.radius = r;
      g.userData.top = top;
      return g;
    }
  };
}

function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function woodTube(b, p0, p1, r0, r1, sides, segs, v0, ao0, ao1, flex0, flex1) {
  const ax = norm3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  const e1 = Math.abs(ax[1]) < 0.9 ? norm3(-ax[2], 0, ax[0]) : [1, 0, 0];
  const e2 = cross3(ax, e1);
  const rows = [];
  for (let j = 0; j <= segs; j++) {
    const s = j / segs;
    const c = [p0[0] + (p1[0] - p0[0]) * s, p0[1] + (p1[1] - p0[1]) * s, p0[2] + (p1[2] - p0[2]) * s];
    const r = r0 + (r1 - r0) * s;
    const row = [];
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const n = [e1[0] * ca + e2[0] * sa, e1[1] * ca + e2[1] * sa, e1[2] * ca + e2[2] * sa];
      row.push(b.v([c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r], n, [k / sides, v0 + s * len], [ao0 + (ao1 - ao0) * s, flex0 + (flex1 - flex0) * s, 1, 0]));
    }
    rows.push(row);
  }
  for (let j = 0; j < segs; j++) for (let k = 0; k < sides; k++) b.quad(rows[j][k], rows[j][k + 1], rows[j + 1][k + 1], rows[j + 1][k]);
  return v0 + len;
}

function coneEnv(u, R) {
  return u < 0.06 ? R : R * Math.pow(Math.max(0, (1 - u) / 0.94), 0.9);
}

function branchCard(b, yA, a, L, W, o, rng, t, rTrunk, prio) {
  const pr = prio == null ? 0.2 + 0.79 * rng() : prio;
  b.prio(pr);
  const packed = Math.floor(L * 4000) + Math.min(pr, 0.999);
  const ca = Math.cos(a), sa = Math.sin(a);
  const side = [-sa, 0, ca];
  const roll = (rng() - 0.5) * o.roll;
  const droop = o.droop * (1 - 0.65 * t) * (0.8 + 0.4 * rng());
  const rise = o.rise + o.riseTop * t * t;
  const lift = o.lift * (0.7 + 0.6 * rng());
  const segs = o.segs || (L > 0.07 ? 3 : 2);
  const hw = W * 0.5;
  const cone = norm3(ca, o.R / 0.94 + 0.42, sa);
  const rows = [];
  const pt = (s) => {
    const r = rTrunk + s * L;
    const y = yA + rise * L * s - droop * L * Math.pow(s, 1.6) + lift * L * Math.pow(s, 3);
    return [ca * r, y, sa * r];
  };
  for (let j = 0; j <= segs; j++) {
    const s = j / segs;
    const c = pt(s);
    const c2 = pt(Math.min(1, s + 0.05)), c1 = pt(Math.max(0, s - 0.05));
    const T = norm3(c2[0] - c1[0], c2[1] - c1[1], c2[2] - c1[2]);
    let up = cross3(T, side);
    if (up[1] < 0) up = [-up[0], -up[1], -up[2]];
    up = norm3(up[0], up[1], up[2]);
    const sr = [side[0] * Math.cos(roll) + up[0] * Math.sin(roll), side[1] * Math.cos(roll) + up[1] * Math.sin(roll), side[2] * Math.cos(roll) + up[2] * Math.sin(roll)];
    const ur = norm3(up[0] * Math.cos(roll) - side[0] * Math.sin(roll), up[1] * Math.cos(roll) - side[1] * Math.sin(roll), up[2] * Math.cos(roll) - side[2] * Math.sin(roll));
    const f = o.fold * hw;
    const w = hw * (s < 0.12 ? 0.55 + 3.75 * s : 1);
    const ao0 = (0.36 + 0.64 * Math.pow(s, 0.7)) * (0.6 + 0.4 * t);
    const ao = o.aoLift ? ao0 + (1 - ao0) * o.aoLift : ao0;
    const ids = [];
    for (const [u, k] of (o.flat ? [[0, -1], [1, 1]] : [[0, -1], [0.5, 0], [1, 1]])) {
      const lift2 = o.flat ? 0 : (k === 0 ? f * 0.5 : -f * 0.5);
      const p = [c[0] + sr[0] * w * k + ur[0] * lift2, c[1] + sr[1] * w * k + ur[1] * lift2, c[2] + sr[2] * w * k + ur[2] * lift2];
      const n = norm3(ur[0] * 0.38 + cone[0] * 0.62 + sr[0] * k * 0.18, ur[1] * 0.38 + cone[1] * 0.62 + 0.08, ur[2] * 0.38 + cone[2] * 0.62 + sr[2] * k * 0.18);
      ids.push(b.v(p, n, [u, s], [ao, s, -Math.max(0.001, yA), packed]));
    }
    rows.push(ids);
  }
  for (let j = 0; j < segs; j++) {
    b.quad(rows[j][0], rows[j][1], rows[j + 1][1], rows[j + 1][0]);
    if (!o.flat) b.quad(rows[j][1], rows[j][2], rows[j + 1][2], rows[j + 1][1]);
  }
}

function buildConiferTree(seed, o) {
  const rng = mulberry32(seed);
  const b = builder();
  if (o.flat) {
    woodTube(b, [0, -0.03, 0], [0, 0.8, 0], o.trunk, o.trunk * 0.1, 4, 1, 0, 0.5, 0.3, 0, 0);
  } else {
    woodTube(b, [0, -0.03, 0], [0, 0.35, 0], o.trunk, o.trunk * 0.72, 7, 2, 0, 0.55, 0.5, 0, 0);
    woodTube(b, [0, 0.35, 0], [0, 0.9, 0], o.trunk * 0.72, o.trunk * 0.03, 5, 3, 0.38, 0.42, 0.26, 0, 0.1);
  }
  let a0 = rng() * Math.PI * 2;
  for (let i = 0; i < o.whorls; i++) {
    const t = i / (o.whorls - 1);
    const yA = o.base + (o.top - o.base) * Math.pow(t, o.spacing) + (rng() - 0.5) * o.jitter;
    const nb = Math.max(3, Math.round(o.per - (o.per - o.perTop) * t));
    a0 += 2.39996;
    const rT = o.trunk * (1 - yA) * 0.9;
    for (let k = 0; k < nb; k++) {
      if (rng() < o.skip * (1 - 0.6 * t)) continue;
      const a = a0 + (k / nb) * Math.PI * 2 + (rng() - 0.5) * 0.55;
      let L = coneEnv(yA, o.R) * (o.lenMin + (1 - o.lenMin) * rng());
      const drop = o.droop * (1 - 0.65 * t) * L;
      L = Math.min(L, coneEnv(Math.max(0.06, yA - drop * 0.7), o.R) * 0.97);
      if (L < 0.008) continue;
      branchCard(b, yA, a, L, L * o.width * (0.85 + 0.3 * rng()), o, rng, t, rT);
    }
    if (o.inner && t < 0.85) {
      const a = a0 + Math.PI / nb;
      const L = coneEnv(yA, o.R) * 0.5;
      if (L > 0.01) branchCard(b, yA + 0.01, a, L, L * o.width * 1.2, Object.assign({}, o, { roll: 0.2 }), rng, t, rT, 0.15 * rng());
    }
  }
  if (o.core) {
    b.prio(2);
    const y0 = o.base, y1 = o.top + 0.04;
    const w0 = coneEnv(y0 + 0.06, o.R) * o.core, w1 = o.R * 0.02;
    for (let k = 0; k < 3; k++) {
      const a = a0 + (k / 3) * Math.PI;
      const ca = Math.cos(a), sa = Math.sin(a);
      const n = norm3(-sa * 0.4, 0.7, ca * 0.4);
      const m = [0.68, 0, -0.95, 0.999];
      const q0 = b.v([-ca * w0, y0, -sa * w0], n, [0, 0], m), q1 = b.v([ca * w0, y0, sa * w0], n, [1, 0], m);
      const q2 = b.v([ca * w1, y1, sa * w1], n, [1, 1], m), q3 = b.v([-ca * w1, y1, -sa * w1], n, [0, 1], m);
      b.quad(q0, q1, q2, q3);
    }
  }
  const tipL = o.R * 0.33;
  for (let k = 0; k < (o.core ? 0 : 3); k++) {
    const a = a0 + (k / 3) * Math.PI * 2;
    branchCard(b, 0.955, a, tipL * 0.45, tipL * 0.4, Object.assign({}, o, { droop: 0, rise: 1.9, riseTop: 0, lift: 0, roll: 0.3 }), rng, 1, 0.001, 0.999);
  }
  b.prio(2);
  return b.build();
}

function buildBroadleafTree(seed, o) {
  const rng = mulberry32(seed);
  const b = builder();
  const C = [0, 0.56, 0];
  const Ry = 0.37 - o.card * 0.45;
  const Rr = o.R;
  let v = woodTube(b, [0, -0.03, 0], [0, o.split, 0], o.trunk, o.trunk * 0.78, o.flat ? 4 : 7, o.flat ? 1 : 2, 0, 0.55, 0.6, 0, 0);
  const limbTips = [];
  for (let k = 0; k < o.limbs; k++) {
    const a = (k / o.limbs) * Math.PI * 2 + (rng() - 0.5) * 0.7;
    const reach = 0.42 + 0.2 * rng();
    const end = [Math.cos(a) * Rr * reach, o.split + (0.86 - o.split) * (0.62 + 0.3 * rng()), Math.sin(a) * Rr * reach];
    const mid = [end[0] * 0.45, o.split + (end[1] - o.split) * 0.5, end[2] * 0.45];
    const v1 = woodTube(b, [0, o.split - 0.02, 0], mid, o.trunk * 0.62, o.trunk * 0.42, 5, 1, v, 0.48, 0.44, 0, 0.1);
    woodTube(b, mid, end, o.trunk * 0.42, o.trunk * 0.16, 5, 1, v1, 0.44, 0.4, 0.1, 0.25);
    limbTips.push(end, mid);
    for (let j = 0; j < 2; j++) {
      const from = j === 0 ? mid : end;
      const ang = a + (rng() - 0.5) * 1.8;
      const d = norm3(Math.cos(ang), 0.35 + rng() * 0.8, Math.sin(ang));
      const to = [C[0] + d[0] * Rr * 0.72, C[1] + d[1] * Ry * 0.72, C[2] + d[2] * Rr * 0.72];
      woodTube(b, from, to, o.trunk * 0.3, o.trunk * 0.11, 4, 1, v1, 0.4, 0.36, 0.2, 0.45);
    }
  }
  const lumps = [];
  for (let k = 0; k < o.lumps; k++) {
    let dx, dy, dz;
    do { dx = rng() * 2 - 1; dy = rng() * 2 - 1; dz = rng() * 2 - 1; } while (dx * dx + dy * dy + dz * dz > 1 || dx * dx + dy * dy + dz * dz < 0.1 || dy < -0.55);
    const d = norm3(dx, dy, dz);
    const q = 0.62 + 0.2 * rng();
    lumps.push({ c: [C[0] + d[0] * Rr * q, C[1] + d[1] * Ry * q, C[2] + d[2] * Rr * q], r: o.lump * (0.8 + 0.45 * rng()), d });
  }
  const total = o.cards + (o.shell || 0);
  for (let k = 0; k < total; k++) {
    const shell = k >= o.cards;
    const L = lumps[k % lumps.length];
    let dx, dy, dz;
    do { dx = rng() * 2 - 1; dy = rng() * 2 - 1; dz = rng() * 2 - 1; } while (dx * dx + dy * dy + dz * dz > 1 || dy < -0.7);
    const dl = norm3(dx, dy, dz);
    const qq = shell ? 1.0 + 0.18 * rng() : 0.45 + 0.55 * Math.sqrt(rng());
    const P = [L.c[0] + dl[0] * L.r * qq, L.c[1] + dl[1] * L.r * qq * 0.8, L.c[2] + dl[2] * L.r * qq];
    const rel = [(P[0] - C[0]) / Rr, (P[1] - C[1]) / Ry, (P[2] - C[2]) / Rr];
    const rl = Math.hypot(rel[0], rel[1], rel[2]);
    if (rl > 1) { P[0] = C[0] + rel[0] / rl * Rr; P[1] = C[1] + rel[1] / rl * Ry; P[2] = C[2] + rel[2] / rl * Rr; }
    const q = Math.min(1, rl);
    const ne = norm3(L.d[0] * 0.5 + dl[0] * 0.5, L.d[1] * 0.5 + dl[1] * 0.5, L.d[2] * 0.5 + dl[2] * 0.5);
    const nc = norm3(ne[0] + (rng() - 0.5) * 1.2, ne[1] + (rng() - 0.5) * 1.2 + 0.3, ne[2] + (rng() - 0.5) * 1.2);
    let vax = [0 - nc[0] * nc[1], 1 - nc[1] * nc[1], 0 - nc[2] * nc[1]];
    if (Math.hypot(vax[0], vax[1], vax[2]) < 0.2) vax = cross3(nc, [1, 0, 0]);
    vax = norm3(vax[0], vax[1], vax[2]);
    let uax = cross3(vax, nc);
    const rot = (rng() - 0.5) * 2.4;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const va = norm3(vax[0] * cr + uax[0] * sr, vax[1] * cr + uax[1] * sr, vax[2] * cr + uax[2] * sr);
    uax = cross3(va, nc);
    const sz = (shell ? o.shellCard : o.card) * (0.75 + 0.5 * rng());
    const pr = qq < 0.62 ? 0.13 * rng() : 0.2 + 0.78 * rng();
    b.prio(pr);
    const hs = Math.floor(sz * 0.5 * 4000) + pr;
    const ao = (0.38 + 0.62 * Math.pow(q, 1.5)) * (0.55 + 0.45 * qq) * (0.8 + 0.2 * (L.d[1] * 0.5 + 0.5));
    const sh = norm3(ne[0] * 0.55 + L.d[0] * 0.25 + nc[0] * 0.2, ne[1] * 0.55 + L.d[1] * 0.25 + nc[1] * 0.2 + 0.12, ne[2] * 0.55 + L.d[2] * 0.25 + nc[2] * 0.2);
    const flex = 0.5 + 0.5 * q;
    const ids = [];
    for (const [u, w] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const ox = (u - 0.5) * sz * 0.82, oy = (w - 0.35) * sz;
      ids.push(b.v([P[0] + uax[0] * ox + va[0] * oy, P[1] + uax[1] * ox + va[1] * oy, P[2] + uax[2] * ox + va[2] * oy], sh, [u, w], [ao, flex * (0.4 + 0.6 * w), 0, hs]));
    }
    b.quad(ids[0], ids[1], ids[2], ids[3]);
  }
  return b.build();
}

const TREE_OPTS = [
  { whorls: 23, per: 7, perTop: 4, base: 0.07, top: 0.94, spacing: 1.0, jitter: 0.006, R: 0.18, droop: 0.5, lift: 0.26, rise: 0.04, riseTop: 0.55, width: 0.82, fold: 0.3, roll: 0.5, lenMin: 0.84, skip: 0.03, trunk: 0.0125, inner: true },
  { whorls: 19, per: 6, perTop: 4, base: 0.1, top: 0.93, spacing: 0.95, jitter: 0.006, R: 0.19, droop: 0.14, lift: 0.1, rise: 0.02, riseTop: 0.4, width: 0.9, fold: 0.16, roll: 0.3, lenMin: 0.85, skip: 0.03, trunk: 0.013, inner: true },
  { whorls: 19, per: 8, perTop: 4, base: 0.12, top: 0.93, spacing: 1.0, jitter: 0.012, R: 0.2, droop: 0.42, lift: 0.4, rise: 0.08, riseTop: 0.5, width: 0.62, fold: 0.26, roll: 1.1, lenMin: 0.66, skip: 0.08, trunk: 0.012, inner: true },
  { R: 0.29, card: 0.12, cards: 280, lumps: 7, lump: 0.15, split: 0.42, limbs: 4, trunk: 0.02 },
  { R: 0.31, card: 0.13, cards: 240, lumps: 6, lump: 0.16, split: 0.38, limbs: 5, trunk: 0.021 }
];
const MID_OPTS = [
  { whorls: 10, per: 5, perTop: 3, segs: 1, flat: true, width: 1.75, inner: false, droop: 0.52, lift: 0, rise: 0, riseTop: 0.08, roll: 0.45, lenMin: 0.92, skip: 0, core: 0.5, aoLift: 0.4 },
  { whorls: 9, per: 5, perTop: 3, segs: 1, flat: true, width: 1.8, inner: false, droop: 0.42, lift: 0, rise: 0, riseTop: 0.06, roll: 0.4, lenMin: 0.92, skip: 0, core: 0.5, aoLift: 0.4 },
  { whorls: 9, per: 5, perTop: 3, segs: 1, flat: true, width: 1.45, inner: false, droop: 0.62, lift: 0.05, rise: 0, riseTop: 0.2, roll: 0.3, lenMin: 0.8, skip: 0.04, core: 0.4, aoLift: 0.4 },
  { cards: 64, card: 0.2, flat: true, shell: 18, shellCard: 0.1 },
  { cards: 58, card: 0.21, flat: true, shell: 18, shellCard: 0.1 }
];
const TREE_SHAPES = TREE_OPTS.map((o, i) => (s, mid) => (i < 3 ? buildConiferTree : buildBroadleafTree)(s, mid ? Object.assign({}, o, MID_OPTS[i]) : o));

function buildRock(detail, seed) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const rng = mulberry32(Math.floor(seed * 1000));
  const cuts = [];
  for (let k = 0; k < 6; k++) {
    const n = norm3(rng() * 2 - 1, (rng() * 2 - 1) * 0.6, rng() * 2 - 1);
    cuts.push([n, 0.54 + 0.3 * rng(), 0.78 + 0.22 * rng()]);
  }
  cuts.push([[0, 1, 0], 0.55 + 0.17 * rng(), 0.94]);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = vnoise3(x * 1.3 + seed, y * 1.3 + seed * 0.7, z * 1.3 - seed) * 0.62 + vnoise3(x * 3.1 - seed, y * 3.1, z * 3.1 + seed) * 0.26 + vnoise3(x * 6.7 + seed, y * 6.7 - seed, z * 6.7) * 0.12;
    const r = 0.78 + 0.46 * n;
    x *= r; y *= r; z *= r;
    for (const [cn, d, k] of cuts) {
      const t = x * cn[0] + y * cn[1] + z * cn[2] - d;
      if (t > 0) { x -= cn[0] * t * k; y -= cn[1] * t * k; z -= cn[2] * t * k; }
    }
    y *= 0.78;
    if (y < -0.3) y = -0.3 + (y + 0.3) * 0.2;
    p.setXYZ(i, x, y, z);
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

function buildGrass(seed, blades) {
  const rng = mulberry32(seed);
  const P = [], N = [], M = [], I = [];
  const levels = [0, 0.36, 0.7, 1];
  for (let b = 0; b < blades; b++) {
    const a = rng() * Math.PI * 2;
    const off = Math.sqrt(rng()) * 0.42;
    const bx = Math.cos(a) * off, bz = Math.sin(a) * off;
    const la = a + (rng() - 0.5) * 1.4;
    const lx = Math.cos(la), lz = Math.sin(la);
    const lean = 0.18 + 0.5 * rng();
    const hgt = 0.55 + 0.45 * rng();
    const w = 0.03 + 0.022 * rng();
    const wx = -lz, wz = lx;
    const phase = rng();
    const ids = [];
    for (const t of levels) {
      const bend = lean * t * t * hgt;
      const cx = bx + lx * bend, cz = bz + lz * bend, cy = hgt * t * (1 - 0.18 * lean * t);
      const tx = lx * 2 * lean * t * hgt, ty = hgt, tz = lz * 2 * lean * t * hgt;
      const n = norm3(-wz * ty, wz * tx - wx * tz, wx * ty);
      const hw = w * (1 - Math.pow(t, 1.5)) * hgt;
      if (t < 1) {
        P.push(cx - wx * hw, cy, cz - wz * hw, cx + wx * hw, cy, cz + wz * hw);
        N.push(n[0], n[1], n[2], n[0], n[1], n[2]);
        M.push(t, phase, 0, t, phase, 0);
        ids.push([P.length / 3 - 2, P.length / 3 - 1]);
      } else {
        P.push(cx, cy, cz);
        N.push(n[0], n[1], n[2]);
        M.push(1, phase, 0);
        ids.push([P.length / 3 - 1]);
      }
    }
    for (let k = 0; k < 2; k++) I.push(ids[k][0], ids[k][1], ids[k + 1][1], ids[k][0], ids[k + 1][1], ids[k + 1][0]);
    I.push(ids[2][0], ids[2][1], ids[3][0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aMat', new THREE.Float32BufferAttribute(M, 3));
  g.setIndex(I);
  return g;
}

function grassiness(r, g, b) {
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const exg = 2 * g - r - b;
  return smooth(0.035, 0.1, exg) * smooth(0.15, 0.22, lum) * (1 - smooth(0.56, 0.7, lum));
}

function buildWindsock() {
  const P = [], N = [], S = [], I = [];
  const sides = 8;
  const ring = (y0, y1, r0, r1, part, dark) => {
    const base = P.length / 3;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      P.push(c * r0, y0, sn * r0, c * r1, y1, sn * r1);
      N.push(c, 0, sn, c, 0, sn);
      S.push(part, 0, dark, part, 0, dark);
    }
    for (let k = 0; k < sides; k++) { const a = base + k * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  };
  ring(-0.4, 6.15, 0.045, 0.035, 0, 0);
  const segs = 10, len = 2.4;
  const base = P.length / 3;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, r = 0.38 - 0.24 * u;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      P.push(u * len, c * r, sn * r);
      N.push(0, c, sn);
      S.push(1, u, 0);
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let k = 0; k < sides; k++) {
      const a = base + i * (sides + 1) + k, b = a + sides + 1;
      I.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aSock', new THREE.Float32BufferAttribute(S, 3));
  g.setIndex(I);
  return g;
}

function buildHouse() {
  const P = [], N = [], K = [], I = [];
  const v = (x, z, k, part, n) => { P.push(x, 0, z); N.push(n[0], n[1], n[2]); K.push(k, part); return P.length / 3 - 1; };
  const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
  quad(v(-0.5, 0.5, 0, 0, [0, 0, 1]), v(0.5, 0.5, 0, 0, [0, 0, 1]), v(0.5, 0.5, 1, 0, [0, 0, 1]), v(-0.5, 0.5, 1, 0, [0, 0, 1]));
  quad(v(0.5, -0.5, 0, 0, [0, 0, -1]), v(-0.5, -0.5, 0, 0, [0, 0, -1]), v(-0.5, -0.5, 1, 0, [0, 0, -1]), v(0.5, -0.5, 1, 0, [0, 0, -1]));
  quad(v(-0.5, -0.5, 0, 0, [-1, 0, 0]), v(-0.5, 0.5, 0, 0, [-1, 0, 0]), v(-0.5, 0.5, 1, 0, [-1, 0, 0]), v(-0.5, -0.5, 1, 0, [-1, 0, 0]));
  quad(v(0.5, 0.5, 0, 0, [1, 0, 0]), v(0.5, -0.5, 0, 0, [1, 0, 0]), v(0.5, -0.5, 1, 0, [1, 0, 0]), v(0.5, 0.5, 1, 0, [1, 0, 0]));
  for (const sx of [-0.5, 0.5]) {
    const n = [Math.sign(sx), 0, 0];
    I.push(v(sx, -0.5, 1, 0, n), v(sx, 0.5, 1, 0, n), v(sx, 0, 3, 0, n));
  }
  for (const sz of [0.5, -0.5]) {
    const n = norm3(0, 1, Math.sign(sz) * 0.72);
    quad(v(-0.5, sz, 2, 1, n), v(0.5, sz, 2, 1, n), v(0.5, 0, 3, 1, n), v(-0.5, 0, 3, 1, n));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(K, 2));
  g.setIndex(I);
  return g;
}

function rgb(c, f) {
  return 'rgb(' + Math.min(255, Math.round(c[0] * f)) + ',' + Math.min(255, Math.round(c[1] * f)) + ',' + Math.min(255, Math.round(c[2] * f)) + ')';
}

function strokeSet(g, segs, color, width) {
  if (!segs.length) return;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  for (let k = 0; k < segs.length; k += 4) { g.moveTo(segs[k], segs[k + 1]); g.lineTo(segs[k + 2], segs[k + 3]); }
  g.stroke();
}

const SPRAY = {
  spruce: { col: [50, 76, 42], twig: [70, 56, 40], len: 10, gap: 3.2, shoot: 0.48, step: 0.026, mode: 0 },
  fir: { col: [44, 76, 46], twig: [78, 70, 54], len: 12, gap: 3.0, shoot: 0.5, step: 0.03, mode: 1 },
  larch: { col: [96, 136, 62], twig: [96, 80, 64], len: 14, gap: 13, shoot: 0.48, step: 0.035, mode: 2 },
  dead: { col: [92, 84, 74], twig: [96, 88, 78], len: 0, gap: 6, shoot: 0.4, step: 0.05, mode: 3 }
};

function drawSpray(g, ox, oy, W, H, rng, sp) {
  g.save();
  g.translate(ox, oy);
  g.beginPath();
  g.rect(0, 0, W, H);
  g.clip();
  g.lineCap = 'round';
  const shades = [0.62, 0.74, 0.86, 0.98, 1.1, 1.24];
  const buckets = shades.map(() => []);
  const twigs = [];
  const bend = (rng() - 0.5) * W * 0.08;
  const axis = (s) => [W / 2 + bend * s * s, H - 2 - s * (H * 0.95)];
  for (let s = 0; s < 0.96; s += 0.02) {
    const a = axis(s), b = axis(s + 0.02);
    twigs.push([a[0], a[1], b[0], b[1], 7 - 5 * s]);
  }
  const needle = (x, y, ang, len, light) => {
    const bi = Math.max(0, Math.min(5, Math.floor(rng() * 3 + light * 3)));
    buckets[bi].push(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
  };
  const shoot = (x0, y0, dir, len, depth, s0) => {
    let x = x0, y = y0;
    const steps = Math.max(3, Math.floor(len / 6));
    const curve = (rng() - 0.5) * 0.5;
    for (let i = 0; i < steps; i++) {
      const f = i / steps;
      const d = dir + curve * f;
      const nx = x + Math.cos(d) * (len / steps), ny = y + Math.sin(d) * (len / steps);
      twigs.push([x, y, nx, ny, Math.max(0.8, (depth ? 1.6 : 2.6) * (1 - f))]);
      const light = 0.25 + 0.55 * f + 0.2 * s0;
      if (sp.mode === 0) {
        for (let n = 0; n < 4; n++) needle(nx, ny, d + (rng() < 0.5 ? 1 : -1) * (0.5 + rng() * 1.1) - 0.2, sp.len * (0.7 + 0.5 * rng()), light);
      } else if (sp.mode === 1) {
        for (const sd of [-1, 1]) needle(nx, ny, d + sd * (1.35 + rng() * 0.2), sp.len * (0.85 + 0.3 * rng()), light);
      } else if (sp.mode === 2) {
        const tuft = 16;
        for (let n = 0; n < tuft; n++) needle(nx, ny, (n / tuft) * Math.PI * 2 + rng() * 0.4, sp.len * (0.6 + 0.5 * rng()), light);
      }
      if (!depth && i > 1 && i < steps - 1 && rng() < (sp.mode === 2 ? 0.3 : 0.42)) shoot(nx, ny, d + (rng() < 0.5 ? 0.8 : -0.8), len * 0.35 * (1 - f), 1, s0);
      x = nx; y = ny;
    }
  };
  for (let s = 0.05; s < 0.95; s += sp.step + rng() * sp.step * 0.4) {
    const a = axis(s);
    for (const sd of [-1, 1]) {
      const len = W * sp.shoot * Math.pow(Math.sin(Math.PI * Math.min(1, 0.25 + s * 0.9)), 0.6) * (0.75 + 0.4 * rng());
      const dir = -Math.PI / 2 + sd * (0.8 + rng() * 0.35);
      shoot(a[0], a[1], dir, len, 0, s);
    }
    if (sp.mode === 0) for (let n = 0; n < 6; n++) needle(a[0], a[1], rng() * Math.PI * 2, sp.len, 0.3);
  }
  g.strokeStyle = rgb(sp.twig, 1);
  for (const [a, b, c, d, w] of twigs) {
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(a, b);
    g.lineTo(c, d);
    g.stroke();
  }
  shades.forEach((f, i) => strokeSet(g, buckets[i], rgb(sp.col, f), sp.mode === 2 ? 1.3 : 2.1));
  g.restore();
}

function drawLeaves(g, ox, oy, W, H, rng, maple) {
  g.save();
  g.translate(ox, oy);
  g.beginPath();
  g.rect(0, 0, W, H);
  g.clip();
  g.lineCap = 'round';
  const base = maple ? [70, 104, 44] : [66, 98, 40];
  const twig = [78, 66, 52];
  const tips = [];
  const branch = (x, y, dir, len, w, depth) => {
    const nx = x + Math.cos(dir) * len, ny = y + Math.sin(dir) * len;
    g.strokeStyle = rgb(twig, 1);
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo((x + nx) / 2 + (rng() - 0.5) * len * 0.2, (y + ny) / 2, nx, ny);
    g.stroke();
    for (let f = 0.15; f <= 1.0; f += maple ? 0.14 : 0.07) tips.push([x + (nx - x) * f, y + (ny - y) * f, dir]);
    if (depth < 3) {
      const n = depth === 0 ? 4 : 2;
      for (let k = 0; k < n; k++) {
        const f = 0.3 + 0.6 * (k / n) + rng() * 0.1;
        const bx = x + (nx - x) * f, by = y + (ny - y) * f;
        branch(bx, by, dir + (k % 2 ? 1 : -1) * (0.5 + rng() * 0.5), len * (0.45 + 0.2 * rng()), w * 0.6, depth + 1);
      }
    }
  };
  branch(W / 2, H - 2, -Math.PI / 2 + (rng() - 0.5) * 0.2, H * 0.62, 6, 0);
  const shades = [0.66, 0.78, 0.9, 1.02, 1.14];
  tips.sort(() => rng() - 0.5);
  for (const [x, y, dir] of tips) {
    const k = maple ? 2 : 3;
    for (let n = 0; n < k; n++) {
      const ang = dir + (rng() - 0.5) * 2.4;
      const sz = maple ? 26 + rng() * 14 : 15 + rng() * 9;
      const cx = x + Math.cos(ang) * sz * 0.9, cy = y + Math.sin(ang) * sz * 0.9;
      if (cx < sz || cy < sz || cx > W - sz || cy > H - sz) continue;
      g.fillStyle = rgb(base, shades[Math.floor(rng() * shades.length)]);
      g.beginPath();
      if (maple) {
        for (let p = 0; p <= 10; p++) {
          const pa = ang + (p / 10) * Math.PI * 2;
          const pr = sz * (p % 2 === 0 ? 1.0 : 0.48) * (p === 5 ? 0.6 : 1);
          if (p === 0) g.moveTo(cx + Math.cos(pa) * pr, cy + Math.sin(pa) * pr); else g.lineTo(cx + Math.cos(pa) * pr, cy + Math.sin(pa) * pr);
        }
      } else g.ellipse(cx, cy, sz, sz * 0.56, ang, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = rgb(base, 0.62);
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(cx - Math.cos(ang) * sz * 0.9, cy - Math.sin(ang) * sz * 0.9);
      g.lineTo(cx + Math.cos(ang) * sz * 0.9, cy + Math.sin(ang) * sz * 0.9);
      g.stroke();
    }
  }
  g.restore();
}

function drawBark(g, ox, oy, W, H, rng, kind) {
  g.save();
  g.translate(ox, oy);
  g.beginPath();
  g.rect(0, 0, W, H);
  g.clip();
  const pal = [[86, 70, 58], [104, 100, 94], [92, 64, 50], [120, 118, 112], [96, 88, 78]][kind];
  g.fillStyle = rgb(pal, 1);
  g.fillRect(0, 0, W, H);
  const n = kind === 3 ? 160 : 700;
  for (let k = 0; k < n; k++) {
    const x = rng() * W, y = rng() * H;
    const f = 0.62 + rng() * 0.6;
    g.fillStyle = rgb(pal, f);
    if (kind === 3) { g.fillRect(x, y, 4 + rng() * 18, 1 + rng() * 2); continue; }
    const w = kind === 2 ? 6 + rng() * 14 : 3 + rng() * 9, h = kind === 2 ? 20 + rng() * 60 : 6 + rng() * 22;
    for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) g.fillRect(x + dx, y + dy, w, h);
  }
  g.restore();
}

function bleedTiles(px, S, Wt, Ht, cols, rows) {
  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      let r = 0, gg = 0, bb = 0, n = 0;
      for (let y = ty * Ht; y < ty * Ht + Ht; y += 2) for (let x = tx * Wt; x < tx * Wt + Wt; x += 2) {
        const k = (y * S + x) * 4;
        if (px[k + 3] > 160) { r += px[k]; gg += px[k + 1]; bb += px[k + 2]; n++; }
      }
      n = Math.max(n, 1);
      for (let y = ty * Ht; y < ty * Ht + Ht; y++) for (let x = tx * Wt; x < tx * Wt + Wt; x++) {
        const k = (y * S + x) * 4;
        if (px[k + 3] < 12) { px[k] = r / n; px[k + 1] = gg / n; px[k + 2] = bb / n; px[k + 3] = 0; }
      }
    }
  }
}

function canvasTexture(cv, srgb, repeatT) {
  const w = cv.width, h = cv.height;
  const src = cv.getContext('2d').getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) data.set(src.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapT = repeatT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeFallbackAtlas() {
  const W = ATLAS.tw * ATLAS.cols, H = ATLAS.th * ATLAS.rows;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const rng = mulberry32(1307);
  const at = (i) => [(i % ATLAS.cols) * ATLAS.tw, Math.floor(i / ATLAS.cols) * ATLAS.th];
  drawSpray(g, ...at(0), ATLAS.tw, ATLAS.th, rng, SPRAY.spruce);
  drawSpray(g, ...at(1), ATLAS.tw, ATLAS.th, rng, SPRAY.fir);
  drawSpray(g, ...at(2), ATLAS.tw, ATLAS.th, rng, SPRAY.larch);
  drawLeaves(g, ...at(3), ATLAS.tw, ATLAS.th, rng, false);
  drawLeaves(g, ...at(4), ATLAS.tw, ATLAS.th, rng, true);
  drawSpray(g, ...at(5), ATLAS.tw, ATLAS.th, rng, SPRAY.dead);
  const img = g.getImageData(0, 0, W, H);
  bleedTiles(img.data, W, ATLAS.tw, ATLAS.th, ATLAS.cols, ATLAS.rows);
  g.putImageData(img, 0, 0);
  const tex = canvasTexture(cv, true, false);
  tex.userData.means = atlasMeans(cv, false);
  return tex;
}

function makeFallbackBark() {
  const cv = document.createElement('canvas');
  cv.width = BARK.tw * BARK.tiles;
  cv.height = BARK.th;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const rng = mulberry32(911);
  for (let i = 0; i < BARK.tiles; i++) drawBark(g, i * BARK.tw, 0, BARK.tw, BARK.th, rng, i);
  return canvasTexture(cv, true, true);
}

function atlasMeans(img, flip) {
  const w = ATLAS.cols * 24, h = ATLAS.rows * 36;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  return SPECIES.map((_, t) => {
    const c = t % ATLAS.cols, r = Math.floor(t / ATLAS.cols);
    const rr = flip ? ATLAS.rows - 1 - r : r;
    let a = 0, b = 0, d = 0, n = 0;
    for (let y = rr * 36; y < rr * 36 + 36; y++) for (let x = c * 24; x < c * 24 + 24; x++) {
      const k = (y * w + x) * 4;
      if (px[k + 3] > 140) { a += px[k]; b += px[k + 1]; d += px[k + 2]; n++; }
    }
    n = Math.max(1, n);
    return [srgbToLinear(a / n / 255), srgbToLinear(b / n / 255), srgbToLinear(d / n / 255)];
  });
}

async function loadTexture(url, srgb, repeatT, opt) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('missing ' + url);
  const bmp = await createImageBitmap(await res.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const means = opt && opt.means ? atlasMeans(bmp, true) : null;
  const renderer = opt && opt.bc ? await opt.bc : null;
  if (renderer && bcSupported(renderer)) {
    try {
      const ct = await compressTexture(bmp, { alpha: !!opt.alpha, srgb, wrapT: repeatT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, anisotropy: 4, quality: 1 });
      if (means) ct.userData.means = means;
      return ct;
    } catch (e) {
      return loadTexture(url, srgb, repeatT, opt && opt.means ? { means: true } : null);
    }
  }
  const tex = new THREE.Texture(bmp);
  if (means) tex.userData.means = means;
  tex.flipY = false;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapT = repeatT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

async function loadPixels(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('missing ' + url);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const w = bmp.width, h = bmp.height;
  let cv;
  if (typeof OffscreenCanvas !== 'undefined') cv = new OffscreenCanvas(w, h);
  else { cv = document.createElement('canvas'); cv.width = w; cv.height = h; }
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  if (bmp.close) bmp.close();
  return { w, h, px: g.getImageData(0, 0, w, h).data };
}

function channel(px, n, c) {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = px[i * 4 + c];
  return out;
}

function makeSampler(arr, n, cell, half) {
  return (x, z) => {
    let fx = (x + half) / cell - 0.5, fz = (z + half) / cell - 0.5;
    if (fx < 0) fx = 0; else if (fx > n - 1.001) fx = n - 1.001;
    if (fz < 0) fz = 0; else if (fz > n - 1.001) fz = n - 1.001;
    const i = fx | 0, j = fz | 0;
    const u = fx - i, v = fz - j;
    const k = j * n + i;
    const a = arr[k], b = arr[k + 1], c = arr[k + n], d = arr[k + n + 1];
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) / 255;
  };
}

function makeInstanced(base, cap) {
  const geo = new THREE.InstancedBufferGeometry();
  if (base.index) geo.setIndex(base.index);
  for (const k of Object.keys(base.attributes)) geo.setAttribute(k, base.attributes[k]);
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * STRIDE), STRIDE, 1);
  buf.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPosH', new THREE.InterleavedBufferAttribute(buf, 4, 0));
  geo.setAttribute('iParam', new THREE.InterleavedBufferAttribute(buf, 4, 4));
  geo.instanceCount = 0;
  return { geo, buf, cap, base };
}

function releaseInstanced(slot) {
  const g = slot.geo;
  for (const k of Object.keys(slot.base.attributes)) g.deleteAttribute(k);
  g.setIndex(null);
  g.dispose();
}

export function createVegetation(scene, terrain, env, opts = {}) {
  const group = new THREE.Group();
  group.name = 'vegetation';
  scene.add(group);
  let level = Math.min(2, Math.max(0, opts.quality == null ? 1 : opts.quality | 0));
  let tier = TIERS[level];
  let disposed = false;
  let bcRenderer = opts.renderer || null;
  let bcResolve = null;
  const bcReady = new Promise((r) => { bcResolve = r; });
  if (bcRenderer) bcResolve(bcRenderer);
  setTimeout(() => bcResolve(null), 6000);
  let ready = false;
  let failed = null;
  let baked = 0;
  let maps = null;
  let half = 7000;
  let clock = 0;
  let fallbackAtlas = null;
  const getFallback = () => fallbackAtlas || (fallbackAtlas = makeFallbackAtlas());
  const blankAtlas = new THREE.DataTexture(new Uint8Array([60, 80, 50, 0]), 1, 1, THREE.RGBAFormat);
  blankAtlas.needsUpdate = true;
  const fallbackBark = makeFallbackBark();
  const seasonU = seasonUniforms(env);
  const tintArr = SPECIES.map((s) => new THREE.Vector3(s.tint[0], s.tint[1], s.tint[2]));
  const fallbackSun = { value: new THREE.Vector3(0.52, 0.7, 0.49).normalize() };
  const U = {
    sunDir: env.sunDir || fallbackSun,
    sunColor: env.sunColor || { value: new THREE.Color(1, 0.95, 0.86) },
    fogColor: env.fogColor || { value: new THREE.Color(0.66, 0.74, 0.84) },
    fogDensity: env.fogDensity || { value: 0.000085 },
    fogHeight: env.fogHeight || { value: 600 },
    rockMap: env.rockMap || { value: null },
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector2(0.86, 0.51) },
    uWindSpeed: { value: 0.72 },
    uRange: { value: new THREE.Vector4() },
    uThin: { value: new THREE.Vector3() },
    uShade: { value: new THREE.Vector3(0.03, 0.1, 0.8) },
    uTint: { value: tintArr },
    uHalfW: { value: [0.17, 0.19, 0.18, 0.3, 0.32] },
    uAtlas: { value: blankAtlas },
    uBark: { value: fallbackBark },
    uBarkM: { value: BARK.metres },
    uTileBaked: { value: [0, 0, 0, 0, 0] },
    uBareK: { value: 0 },
    uRockR: { value: 280 },
    uSnowLoad: { value: 0 },
    skyAmbient: env.skyAmbient || { value: new THREE.Color(0.6, 0.65, 0.74) },
    groundBounce: env.groundBounce || { value: new THREE.Color(0.3, 0.28, 0.22) },
    uFrame: { value: 0 },
    uTaa: { value: 0 },
    uBakeSnow: { value: 0 },
    uLod: { value: new THREE.Vector3(0, 1, 0) },
    uLod0: { value: new THREE.Vector2(55, 10) },
    uTwig: { value: 1 },
    uAlb: { value: null },
    uNor: { value: null },
    uAtlasSize: { value: new THREE.Vector2(512, 1280) },
    uBakeMode: { value: 0 },
    uImpGain: { value: 1.0 },
    uImpSnowSoft: { value: 0.12 },
    uImpBoost: { value: 0.12 },
    uImpSnowLoad: { value: 1.45 },
    uBakeBoost: { value: 0.22 },
    uTwigThin: { value: 0.45 },
    uBakeCrown: { value: 0.2 },
    uFolSky: { value: new THREE.Vector3(0.98, 1.06, 0.82) },
    uFolDeep: { value: 1 },
    uFolWrap: { value: 0.18 },
    uFolFloor: { value: 0.07 },
    uFolShade: { value: 1.0 },
    uNearK: { value: new THREE.Vector2(1, 0) },
    uFolDesat: { value: 0.6 },
    uFocus: { value: new THREE.Vector4(0, -1e5, 0, 0) },
    uGrass: { value: new THREE.Vector3(26, 0, 0) },
    rockC: { value: null },
    rockN: { value: null },
    rockM: { value: null },
    rockTile: { value: new THREE.Vector4(0.4, 0, 0.16, 0) },
    rockGrey: { value: new THREE.Color(0.36, 0.35, 0.33) },
    rockWarm: { value: new THREE.Color(0.42, 0.37, 0.3) }
  };
  Object.assign(U, seasonU);
  const shadowU = { treeShadow: { value: null }, treeShadowWin: { value: new THREE.Vector4(0, 0, 1, 0) } };
  Object.assign(U, shadowU);
  let lightGLSL = FALLBACK_LIGHT;
  if (typeof terrain.lightingGLSL === 'string' && typeof terrain.shadeUniforms === 'function') {
    try {
      Object.assign(U, terrain.shadeUniforms());
      lightGLSL = terrain.lightingGLSL;
    } catch (_) { lightGLSL = FALLBACK_LIGHT; }
  }
  const fsHead = lightGLSL + TREE_SHADOW_GLSL + VEG_COMMON;
  const fogDefs = {};
  if (lightGLSL.indexOf('terrainFogS') >= 0 && lightGLSL.indexOf('TS_FOG_RAMP') >= 0 && env.fogRamp && env.fogShade) {
    U.fogRamp = env.fogRamp;
    U.fogShade = env.fogShade;
    fogDefs.TS_FOG_RAMP = 1;
  }
  const treeMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: TREE_VS, fragmentShader: fsHead + TREE_FS, side: THREE.DoubleSide, defines: Object.assign({}, fogDefs) });
  const bakeMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: TREE_VS, fragmentShader: fsHead + TREE_FS, side: THREE.DoubleSide, defines: { BAKE: '' } });
  const treeMidMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: TREE_VS, fragmentShader: fsHead + TREE_FS, side: THREE.DoubleSide, defines: Object.assign({ MID: '' }, fogDefs) });
  const impMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: IMP_VS, fragmentShader: fsHead + IMP_FS, side: THREE.DoubleSide, defines: Object.assign({}, fogDefs) });
  const rockMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: ROCK_VS, fragmentShader: lightGLSL + ROCK_FS });
  const houseMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: HOUSE_VS, fragmentShader: lightGLSL + HOUSE_FS, side: THREE.DoubleSide });
  const houseGeo = buildHouse();
  const grassMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: GRASS_VS, fragmentShader: fsHead + GRASS_FS, side: THREE.DoubleSide });
  const grassGeo = buildGrass(4242, 12);
  const grassTris = grassGeo.index.count / 3;
  const sockMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: SOCK_VS, fragmentShader: lightGLSL + SOCK_FS, side: THREE.DoubleSide });
  const sockGeo = buildWindsock();

  const baseGeos = TREE_SHAPES.map((f, i) => f(101 + i * 17));
  const halfW = baseGeos.map((g) => g.userData.radius * 1.04);
  const midGeos = TREE_SHAPES.map((f, i) => f(101 + i * 17, true));
  U.uHalfW.value = halfW;
  const rockGeos = [buildRock(2, 3.1), buildRock(0, 5.7)];
  const rockExt = { top: 0, rad: 0 };
  for (const g of rockGeos) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { rockExt.top = Math.max(rockExt.top, p.getY(i)); rockExt.rad = Math.max(rockExt.rad, Math.hypot(p.getX(i), p.getZ(i))); }
  }
  const quadGeo = new THREE.BufferGeometry();
  quadGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  quadGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const slots = {
    trees: baseGeos.map((g) => makeInstanced(g, 4096)),
    mid: midGeos.map((g) => makeInstanced(g, 8192)),
    rocks: rockGeos.map((g) => makeInstanced(g, 4096)),
    imp: makeInstanced(quadGeo, 65536),
    houses: makeInstanced(houseGeo, 1024),
    socks: makeInstanced(sockGeo, 16),
    grass: makeInstanced(grassGeo, 8192)
  };
  const meshes = {
    trees: slots.trees.map((s) => new THREE.Mesh(s.geo, treeMat)),
    mid: slots.mid.map((s) => new THREE.Mesh(s.geo, treeMidMat)),
    rocks: slots.rocks.map((s) => new THREE.Mesh(s.geo, rockMat)),
    imp: new THREE.Mesh(slots.imp.geo, impMat),
    houses: new THREE.Mesh(slots.houses.geo, houseMat),
    grass: new THREE.Mesh(slots.grass.geo, grassMat),
    socks: new THREE.Mesh(slots.socks.geo, sockMat)
  };
  for (const m of [...meshes.trees, ...meshes.mid, ...meshes.rocks, meshes.imp, meshes.houses, meshes.grass, meshes.socks]) {
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.visible = false;
    m.renderOrder = m === meshes.imp ? 2 : 1;
    group.add(m);
  }

  function applyLod() {
    slots.trees.forEach((sl, i) => sl.geo.setDrawRange(0, level === 0 ? baseGeos[i].userData.lod[0] : Infinity));
  }
  applyLod();
  const chunks = new Map();
  const order = [];
  const layers = { near: true, impostors: true, rocks: true, houses: opts.houses === true, grass: true, socks: true };
  const houseBuckets = new Map();
  let queue = [];
  let impDirty = true;
  let lastRebuild = -1;
  const counts = { near: new Array(TYPES).fill(0), mid: new Array(TYPES).fill(0), rocks: [0, 0], imp: 0, houses: 0, grass: 0, grassCells: 0, gen: 0, genMs: 0, genMax: 0 };
  const frustum = new THREE.Frustum();
  const projScreen = new THREE.Matrix4();
  const box = new THREE.Box3();
  const scratch = { key: new Float64Array(TREE_GRID * TREE_GRID), idx: new Uint32Array(TREE_GRID * TREE_GRID), blk: new Uint8Array(TREE_GRID * TREE_GRID), fill: new Int32Array(NB) };

  const spots = new Map();
  let zones = [];
  let grassZones = [];
  let zoneSig = '';
  let zoneCheckAt = 0;
  let exitSpots = [];

  function exitList() {
    const out = [];
    const lines = Array.isArray(LINE_DATA.LINES) ? LINE_DATA.LINES : [];
    for (const L of lines) if (L && L.exit && Number.isFinite(L.exit.x) && Number.isFinite(L.exit.z)) out.push({ id: L.id, x: L.exit.x, z: L.exit.z, heading: L.exit.heading });
    const extra = LINE_DATA.FREE_EXITS || LINE_DATA.EXITS;
    if (Array.isArray(extra)) extra.forEach((e, i) => { if (e && Number.isFinite(e.x) && Number.isFinite(e.z)) out.push({ id: 'free' + i, x: e.x, z: e.z, heading: e.heading }); });
    return out;
  }

  function lineSignature() {
    const lines = Array.isArray(LINE_DATA.LINES) ? LINE_DATA.LINES : [];
    let s = '';
    for (const L of lines) {
      if (!L) continue;
      const g = L.gates && L.gates.length ? L.gates[L.gates.length - 1] : null;
      s += (L.landing ? L.landing.x + ',' + L.landing.z + ',' + (L.landing.r || 0) : '-') + '|' + (g ? g.x + ',' + g.z : '-') + '|' + (L.exit ? L.exit.x + ',' + L.exit.z + ',' + L.exit.heading : '-') + '|' + (Array.isArray(L.gates) ? L.gates.map((q) => q.x + ',' + q.y + ',' + q.z).join('/') : '') + ';';
    }
    for (const e of exitList()) s += e.x + ',' + e.z + ',' + e.heading + ';';
    for (const [k, list] of spots) s += k + ':' + list.map((p) => p.x.toFixed(1) + ',' + p.z.toFixed(1) + ',' + p.r).join('/') + ';';
    return s;
  }

  function zone(id, kind, ax, az, bx, bz, ra, rb, ramp, wobble, trees, rocks, glide, ceil) {
    const reach = Math.max(ra, rb) * (1 + wobble) + ramp + (glide ? 40 : 0) + (ceil ? GATE_CLEAR.spread : 0);
    return { id, kind, ax, az, bx, bz, ra, rb, ramp, wobble, glide: glide || null, ceil: ceil || null, len: Math.hypot(bx - ax, bz - az), seed: (hash2(Math.round(ax), Math.round(az)) * 97) % 97, trees, rocks, minX: Math.min(ax, bx) - reach, maxX: Math.max(ax, bx) + reach, minZ: Math.min(az, bz) - reach, maxZ: Math.max(az, bz) + reach };
  }

  function gateZones(L, out) {
    const gates = Array.isArray(L.gates) ? L.gates.filter((g) => g && Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.z)) : [];
    const pts = [];
    if (L.exit && Number.isFinite(L.exit.x) && Number.isFinite(L.exit.y)) pts.push({ x: L.exit.x, y: L.exit.y + 30, z: L.exit.z, r: 0, gate: false });
    for (const g of gates) pts.push({ x: g.x, y: g.y, z: g.z, r: g.r || 24, gate: true });
    const floor = (p) => p.y - p.r - GATE_CLEAR.below;
    pts.forEach((g, i) => {
      if (!g.gate) return;
      for (const j of [i - 1, i + 1]) {
        const o = pts[j];
        if (!o) continue;
        const dx = o.x - g.x, dz = o.z - g.z, dl = Math.hypot(dx, dz);
        if (dl < 1) continue;
        const len = Math.min(GATE_CLEAR.reach, dl);
        const k = len / dl;
        const ya = floor(g), yb = ya + (floor(o) - ya) * k;
        const rad = g.r + GATE_CLEAR.pad;
        out.push(zone(L.id + ':gate' + i + ':' + j, 'gate', g.x, g.z, g.x + dx * k, g.z + dz * k, rad, rad * 0.7, 1, 0, true, false, null, { ya, yb, side: GATE_CLEAR.side }));
      }
    });
  }

  function rebuildZones() {
    const out = [], grass = [];
    const lines = Array.isArray(LINE_DATA.LINES) ? LINE_DATA.LINES : [];
    for (const L of lines) {
      if (L) gateZones(L, out);
      if (!L || !L.landing || !Number.isFinite(L.landing.x) || !Number.isFinite(L.landing.z)) continue;
      const lx = L.landing.x, lz = L.landing.z;
      const R = Math.max(CLEAR.land, (L.landing.r || 0) + 18);
      out.push(zone(L.id + ':landing', 'landing', lx, lz, lx, lz, R, R, CLEAR.landRamp, CLEAR.landWobble, true, true));
      grass.push({ id: L.id + ':landing', x: lx, z: lz, r: CLEAR.grassLand, mown: L.landing.r || 30 });
      const g = L.gates && L.gates.length ? L.gates[L.gates.length - 1] : null;
      if (g && Number.isFinite(g.x)) {
        const dx = g.x - lx, dz = g.z - lz, dl = Math.hypot(dx, dz);
        if (dl > 5) {
          const ux = dx / dl, uz = dz / dl;
          const len = Math.min(CLEAR.approach, dl);
          out.push(zone(L.id + ':approach', 'approach', lx, lz, lx + ux * len, lz + uz * len, R * 0.8, CLEAR.approachW, CLEAR.approachRamp, 0.15, true, false));
          const gl = Math.min(CLEAR.glideLen, dl + 40);
          out.push(zone(L.id + ':glide', 'glide', lx, lz, lx + ux * gl, lz + uz * gl, CLEAR.approachW, CLEAR.approachW * 1.5, CLEAR.approachRamp, 0, true, false, { off: CLEAR.glideOff, slope: CLEAR.glide, side: CLEAR.glideSide }));
        }
      }
    }
    for (const e of exitList()) {
      const h = Number.isFinite(e.heading) ? e.heading : 0;
      const fx = -Math.sin(h), fz = -Math.cos(h);
      out.push(zone(e.id + ':exit', 'exit', e.x, e.z, e.x, e.z, CLEAR.exitR, CLEAR.exitR, CLEAR.exitRamp, 0.1, true, true));
      out.push(zone(e.id + ':exitcam', 'exit', e.x, e.z, e.x - fx * CLEAR.exitBack, e.z - fz * CLEAR.exitBack, CLEAR.exitBackR, CLEAR.exitBackR, 3, 0, true, true));
      grass.push({ id: e.id + ':exit', x: e.x, z: e.z, r: CLEAR.grassExit });
    }
    for (const [key, list] of spots) {
      list.forEach((p, i) => {
        out.push(zone(key + ':' + i, 'spot', p.x, p.z, p.x2 == null ? p.x : p.x2, p.z2 == null ? p.z : p.z2, p.r, p.r, p.ramp == null ? 3 : p.ramp, 0, p.trees !== false, p.rocks !== false));
        if (p.grass) grass.push({ id: key + ':' + i, x: p.x, z: p.z, r: p.grass });
      });
    }
    const old = zones;
    zones = out;
    grassZones = grass;
    exitSpots = exitList();
    zoneSig = lineSignature();
    return old;
  }

  function zonesForRect(x0, z0, x1, z1, list) {
    const res = [];
    for (const zn of list || zones) if (zn.maxX >= x0 && zn.minX <= x1 && zn.maxZ >= z0 && zn.minZ <= z1) res.push(zn);
    return res;
  }

  let zoneCap = Infinity;
  function zoneKeep(x, z, list, rocks, gy) {
    let k = 1;
    zoneCap = Infinity;
    for (let i = 0; i < list.length; i++) {
      const zn = list[i];
      if (rocks ? !zn.rocks : !zn.trees) continue;
      if (x < zn.minX || x > zn.maxX || z < zn.minZ || z > zn.maxZ) continue;
      const dx = zn.bx - zn.ax, dz = zn.bz - zn.az;
      const L2 = dx * dx + dz * dz;
      let t = L2 > 0 ? ((x - zn.ax) * dx + (z - zn.az) * dz) / L2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = hyp2(x - zn.ax - dx * t, z - zn.az - dz * t);
      let r = zn.ra + (zn.rb - zn.ra) * t;
      if (zn.wobble > 0) r *= 1 + zn.wobble * vnoise(x * 0.045 + zn.seed, z * 0.045 - zn.seed);
      if (zn.ceil) {
        if (rocks || gy == null) continue;
        const cap = zn.ceil.ya + (zn.ceil.yb - zn.ceil.ya) * t + Math.max(0, d - r) * zn.ceil.side - gy;
        if (cap < zoneCap) zoneCap = cap;
        continue;
      }
      if (zn.glide) {
        if (rocks) continue;
        const cap = (t * zn.len - zn.glide.off) / zn.glide.slope + Math.max(0, d - r) * zn.glide.side;
        if (cap < zoneCap) zoneCap = cap;
        continue;
      }
      const e = (d - r) / zn.ramp;
      if (e <= 0) return 0;
      if (e < k) k = e;
    }
    return k;
  }

  function regenZones(list) {
    if (!maps || !list.length) return 0;
    let n = 0;
    for (const [key, ch] of qcache) if (zonesForRect(ch.x0, ch.z0, ch.x0 + CHUNK, ch.z0 + CHUNK, list).length) qcache.delete(key);
    for (const ch of chunks.values()) {
      if (ch.state !== 'ready') continue;
      if (!zonesForRect(ch.x0, ch.z0, ch.x0 + CHUNK, ch.z0 + CHUNK, list).length) continue;
      ch.regen = true;
      n++;
    }
    return n;
  }

  let lastHeightVersion = terrain.heightVersion;
  function heightsChanged() {
    let rects = null;
    try { rects = typeof terrain.patchRects === 'function' ? terrain.patchRects() : null; } catch (_) { rects = null; }
    grass.cells.clear();
    if (!rects || !rects.length) return;
    const hit = (x0, z0, size) => rects.some((r) => r && x0 < r.x0 + r.size && x0 + size > r.x0 && z0 < r.z0 + r.size && z0 + size > r.z0);
    for (const ch of chunks.values()) {
      if (ch.state !== 'ready' || !hit(ch.x0, ch.z0, CHUNK)) continue;
      ch.regen = true;
    }
    for (const [key, ch] of qcache) if (hit(ch.x0, ch.z0, CHUNK)) qcache.delete(key);
  }

  function zoneKey(zn) {
    return [zn.id, zn.ax, zn.az, zn.bx, zn.bz, zn.ra, zn.rb, zn.ramp, zn.trees, zn.rocks].join(',');
  }

  function checkZones(force) {
    const sig = lineSignature();
    if (!force && sig === zoneSig) return 0;
    const old = rebuildZones();
    const a = new Set(old.map(zoneKey)), b = new Set(zones.map(zoneKey));
    const changed = old.filter((zn) => !b.has(zoneKey(zn))).concat(zones.filter((zn) => !a.has(zoneKey(zn))));
    return regenZones(changed);
  }
  rebuildZones();

  const loading = (async () => {
    const info = await (await fetch(DATA_URL + 'vegetation.json')).json();
    atlasInfo = info.atlas || null;
    if (atlasInfo && atlasInfo.bark) loadTexture(DATA_URL + atlasInfo.bark, true, true, { bc: bcReady }).then((t) => { if (disposed) { t.dispose(); return; } barkTex = t; U.uBark.value = t; }).catch((e) => console.warn('vegetation: ' + e.message));
    const [f, a] = await Promise.all([loadPixels(DATA_URL + 'forest.webp'), loadPixels(DATA_URL + 'attrs.webp')]);
    if (disposed) return;
    const n = info.size, na = info.attrSize;
    half = (info.size * info.cellM) / 2;
    const cellA = (info.size * info.cellM) / na;
    maps = {
      forest: makeSampler(channel(f.px, n * n, 0), n, info.cellM, half),
      broad: makeSampler(channel(a.px, na * na, 0), na, cellA, half),
      rock: makeSampler(channel(a.px, na * na, 1), na, cellA, half),
      lum: makeSampler(channel(a.px, na * na, 2), na, cellA, half)
    };
    try {
      const hres = await fetch(new URL('../models/buildings.json', import.meta.url).href);
      if (hres.ok) {
        const hj = await hres.json();
        const nc = Math.round((half * 2) / CHUNK);
        for (const it of hj.items || []) {
          const ix = Math.floor((it[0] + half) / CHUNK), iz = Math.floor((it[1] + half) / CHUNK);
          if (ix < 0 || iz < 0 || ix >= nc || iz >= nc) continue;
          const key = iz * nc + ix;
          if (!houseBuckets.has(key)) houseBuckets.set(key, []);
          houseBuckets.get(key).push(it);
        }
      }
    } catch (_) {}
    ready = true;
  })().catch((e) => { failed = e; console.warn('vegetation: ' + e.message); });

  function fineRef(x, z) {
    if (typeof terrain.chunkAt !== 'function') return null;
    const tc = terrain.chunkAt(x, z);
    return tc ? (tc.fine || null) : null;
  }

  function sortInto(src, count, x0, z0) {
    const key = scratch.key, idx = scratch.idx, blk = scratch.blk, fill = scratch.fill;
    const starts = new Int32Array(NB + 1);
    for (let i = 0; i < count; i++) {
      const o = i * STRIDE;
      const bx = Math.min(BLOCKS - 1, Math.max(0, Math.floor((src[o] - x0) / BLOCK)));
      const bz = Math.min(BLOCKS - 1, Math.max(0, Math.floor((src[o + 2] - z0) / BLOCK)));
      const b = bz * BLOCKS + bx;
      blk[i] = b;
      key[i] = src[o + 7] % 1;
      starts[b + 1]++;
    }
    for (let b = 0; b < NB; b++) starts[b + 1] += starts[b];
    for (let b = 0; b < NB; b++) fill[b] = starts[b];
    for (let i = 0; i < count; i++) idx[fill[blk[i]]++] = i;
    for (let b = 0; b < NB; b++) {
      for (let i = starts[b] + 1, e = starts[b + 1]; i < e; i++) {
        const v = idx[i], kv = key[v];
        let j = i - 1;
        while (j >= starts[b] && key[idx[j]] > kv) { idx[j + 1] = idx[j]; j--; }
        idx[j + 1] = v;
      }
    }
    const out = new Float32Array(count * STRIDE);
    const ys = new Float32Array(NB * 2);
    for (let b = 0; b < NB; b++) {
      let lo = 1e9, hi = -1e9;
      for (let i = starts[b]; i < starts[b + 1]; i++) {
        const s = idx[i] * STRIDE;
        copy8(out, i * STRIDE, src, s);
        const y = src[s + 1];
        if (y < lo) lo = y;
        if (y + src[s + 3] > hi) hi = y + src[s + 3];
      }
      ys[b * 2] = lo; ys[b * 2 + 1] = hi;
    }
    return { data: out, starts, ys, count };
  }

  let bld = null;
  function setBuildings(b) {
    bld = b && typeof b.nearAny === 'function' ? b : null;
    const regen = () => { if (disposed) return; for (const ch of chunks.values()) if (ch.state === 'ready') ch.regen = true; qcache.clear(); };
    if (bld && bld.ready && typeof bld.ready.then === 'function') bld.ready.then(regen, () => {}); else regen();
  }
  let clearSegs = null, clearCircles = null;
  const clearBuckets = new Map();
  function clearList(ch) {
    if (!clearSegs && !clearCircles) return null;
    const b = clearBuckets.get(ch.key);
    return b && (b.s.length || b.c.length) ? b : null;
  }
  function inClear(b, x, z, pad) {
    const S = b.s;
    for (let k = 0; k < S.length; k += 5) {
      const ax = S[k], az = S[k + 1], bx = S[k + 2], bz = S[k + 3], hw = S[k + 4] + pad;
      if (x < Math.min(ax, bx) - hw || x > Math.max(ax, bx) + hw || z < Math.min(az, bz) - hw || z > Math.max(az, bz) + hw) continue;
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - ax - dx * t, ez = z - az - dz * t;
      if (ex * ex + ez * ez < hw * hw) return true;
    }
    const C = b.c;
    for (let k = 0; k < C.length; k += 3) {
      const r = C[k + 2] + pad, ex = x - C[k], ez = z - C[k + 1];
      if (ex * ex + ez * ez < r * r) return true;
    }
    return false;
  }
  function setClearings(data) {
    clearBuckets.clear();
    clearSegs = data && data.segs && data.segs.length ? data.segs : null;
    clearCircles = data && data.circles && data.circles.length ? data.circles : null;
    const n = Math.round((half * 2) / CHUNK);
    const bucket = (key) => { let b = clearBuckets.get(key); if (!b) { b = { s: [], c: [] }; clearBuckets.set(key, b); } return b; };
    const span = (lo, hi, fn) => {
      const i0 = Math.max(0, Math.floor((lo[0] + half) / CHUNK)), i1 = Math.min(n - 1, Math.floor((hi[0] + half) / CHUNK));
      const j0 = Math.max(0, Math.floor((lo[1] + half) / CHUNK)), j1 = Math.min(n - 1, Math.floor((hi[1] + half) / CHUNK));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * n + i);
    };
    if (clearSegs) for (let k = 0; k + 4 < clearSegs.length; k += 5) {
      const ax = clearSegs[k], az = clearSegs[k + 1], bx = clearSegs[k + 2], bz = clearSegs[k + 3], hw = clearSegs[k + 4] + 8;
      span([Math.min(ax, bx) - hw, Math.min(az, bz) - hw], [Math.max(ax, bx) + hw, Math.max(az, bz) + hw], (key) => bucket(key).s.push(ax, az, bx, bz, clearSegs[k + 4]));
    }
    if (clearCircles) for (let k = 0; k + 2 < clearCircles.length; k += 3) {
      const x = clearCircles[k], z = clearCircles[k + 1], r = clearCircles[k + 2] + 8;
      span([x - r, z - r], [x + r, z + r], (key) => bucket(key).c.push(x, z, clearCircles[k + 2]));
    }
    for (const ch of chunks.values()) if (ch.state === 'ready' && clearBuckets.has(ch.key)) ch.regen = true;
    for (const [key] of qcache) if (clearBuckets.has(key)) qcache.delete(key);
    return clearBuckets.size;
  }

  function genChunk(ch, deadline) {
    const t0 = performance.now();
    let g = ch.gen;
    if (!g) {
      g = ch.gen = { rng: mulberry32(((ch.ix + 1) * 92821) ^ ((ch.iz + 1) * 68917) ^ 0x5bd1e995), tree: new Float32Array(TREE_GRID * TREE_GRID * STRIDE), rock: new Float32Array(ROCK_GRID * ROCK_GRID * STRIDE), nt: 0, nr: 0, j: 0, phase: 0, cz: zonesForRect(ch.x0, ch.z0, ch.x0 + CHUNK, ch.z0 + CHUNK), clr: clearList(ch), ms: 0 };
    }
    const lim = deadline == null ? Infinity : deadline;
    const rng = g.rng, tree = g.tree, rock = g.rock, cz = g.cz, clr = g.clr;
    let nt = g.nt, nr = g.nr;
    if (g.phase === 0) {
      const sp = CHUNK / TREE_GRID;
      for (let j = g.j; j < TREE_GRID; j++) {
        if (j > g.j && performance.now() > lim) { g.j = j; g.nt = nt; g.ms += performance.now() - t0; return false; }
        for (let i = 0; i < TREE_GRID; i++) {
          const x = ch.x0 + (i + 0.1 + 0.8 * rng()) * sp;
          const z = ch.z0 + (j + 0.1 + 0.8 * rng()) * sp;
          const r1 = rng();
          const f = maps.forest(x, z);
          let lone = false;
          if (f < 0.04) {
            if (r1 > 0.0009) continue;
            lone = true;
          } else {
            const p = f * (0.72 + 0.56 * vnoise(x * 0.035, z * 0.035));
            if (r1 > p) continue;
          }
          const y = terrain.getHeight(x, z);
          if (lone) {
            if (y > 1950 || maps.rock(x, z) > 0.15 || maps.lum(x, z) > 0.62) continue;
            const sx = terrain.getHeight(x + 4, z) - terrain.getHeight(x - 4, z);
            const sz = terrain.getHeight(x, z + 4) - terrain.getHeight(x, z - 4);
            const sl = Math.hypot(sx, sz) / 8;
            if (sl > 0.7 || sl < 0.12) continue;
          }
          const fr = maps.broad(x, z);
          let type;
          const h1 = hash2(Math.round(x * 7.3), Math.round(z * 7.3)), h2 = hash2(Math.round(z * 5.1), Math.round(x * 5.1));
          if (rng() < fr) {
            const maple = h1 < 0.34 + 0.2 * smooth(1000, 760, y) ? 4 : 3;
            type = y < 1250 ? maple : y > 1500 ? 2 : (rng() < (y - 1250) / 250 ? 2 : maple);
          } else {
            type = y < 1450 && rng() < 0.35 ? 1 : 0;
            if (type === 0 && y > 1400 && h2 < 0.78 && vnoise(x * 0.011 + 31, z * 0.011 - 17) > 1 - 1.6 * (0.1 + 0.12 * smooth(1400, 1900, y))) type = 2;
          }
          const sp2 = SPECIES[type];
          const elev = 1 - 0.5 * smooth(1550, 2100, y);
          const edge = lone ? 0.95 : 0.72 + 0.28 * Math.min(1, f * 1.4);
          let hgt = (sp2.hMin + (sp2.hMax - sp2.hMin) * (0.1 + 0.9 * Math.pow(rng(), 0.8))) * elev * edge;
          const tw = (type === 1 ? 0.95 : type === 2 ? 0.8 : 0.86) + 0.3 * rng();
          const trot = rng() * Math.PI * 2;
          const trnd = Math.min(0.999, rng());
          if (cz.length) {
            const k = zoneKeep(x, z, cz, false, y);
            if (k < 1) {
              if (k <= 0 || hash2(Math.round(x * 4), Math.round(z * 4)) > 0.45 + 0.55 * k) continue;
              hgt *= 0.32 + 0.68 * k;
            }
            if (hgt > zoneCap) {
              if (zoneCap < 4) continue;
              hgt = zoneCap * (0.82 + 0.18 * hash2(Math.round(z * 4), Math.round(x * 4)));
            }
          }
          if (clr && inClear(clr, x, z, 1.2)) continue;
          if (bld && bld.nearAny(x, z, hgt * halfW[type] * tw * 0.8 + 1.5)) continue;
          const o = nt * STRIDE;
          tree[o] = x; tree[o + 1] = y - 0.6; tree[o + 2] = z; tree[o + 3] = hgt;
          tree[o + 4] = tw;
          tree[o + 5] = trot;
          tree[o + 6] = maps.lum(x, z) * 0.5 + (type < 3 ? Math.round(20 * (lone ? 0.04 : (0.05 + 0.27 * smooth(0.45, 0.92, f) * (type === 2 ? 0.7 : 1)) * (0.8 + 0.4 * hash2(Math.round(x * 3.1), Math.round(z * 2.7))))) : 0);
          tree[o + 7] = type + trnd;
          nt++;
        }
      }
      g.phase = 1;
      g.j = 0;
      g.nt = nt;
      if (performance.now() > lim) { g.ms += performance.now() - t0; return false; }
    }
    if (g.phase === 1) {
      const rs = CHUNK / ROCK_GRID;
      for (let j = g.j; j < ROCK_GRID; j++) {
        if (j > g.j && performance.now() > lim) { g.j = j; g.nr = nr; g.ms += performance.now() - t0; return false; }
        for (let i = 0; i < ROCK_GRID; i++) {
          const x = ch.x0 + (i + 0.1 + 0.8 * rng()) * rs;
          const z = ch.z0 + (j + 0.1 + 0.8 * rng()) * rs;
          const r1 = rng();
          const b = maps.rock(x, z);
          if (b < 0.03 || r1 > b * 0.8) continue;
          const r2 = rng();
          let size = 0.55 + 2.4 * r2 * r2 * r2;
          if (rng() < 0.03 * b) size = 2.5 + 4.5 * rng();
          const rw = 0.7 + 0.6 * rng();
          const rrot = rng() * Math.PI * 2;
          const rrnd = Math.min(0.999, rng());
          if (cz.length && zoneKeep(x, z, cz, true) < 0.5 + 0.5 * hash2(Math.round(x * 5), Math.round(z * 5))) continue;
          if (clr && inClear(clr, x, z, size)) continue;
          if (bld && bld.nearAny(x, z, size + 0.5)) continue;
          const y = terrain.getHeight(x, z);
          const o = nr * STRIDE;
          rock[o] = x; rock[o + 1] = y - 0.28 * size; rock[o + 2] = z; rock[o + 3] = size;
          rock[o + 4] = rw;
          rock[o + 5] = rrot;
          rock[o + 6] = maps.lum(x, z) * 0.5;
          rock[o + 7] = rrnd;
          nr++;
        }
      }
      g.phase = 2;
      g.nr = nr;
    }
    if (g.phase === 2) {
      if (performance.now() > lim) { g.ms += performance.now() - t0; return false; }
      const spotZones = cz.filter((zn) => zn.kind === 'spot');
      const nr0 = nr;
      for (const e of exitSpots) {
        if (e.x < ch.x0 - 16 || e.x > ch.x0 + CHUNK + 16 || e.z < ch.z0 - 16 || e.z > ch.z0 + CHUNK + 16) continue;
        exitRocks(e, (x, y, z, size, w, rot, flat, rnd) => {
          if (x < ch.x0 || x >= ch.x0 + CHUNK || z < ch.z0 || z >= ch.z0 + CHUNK || nr >= ROCK_GRID * ROCK_GRID) return;
          if (spotZones.length && zoneKeep(x, z, spotZones, true) < 1) return;
          const o = nr * STRIDE;
          rock[o] = x; rock[o + 1] = y - (flat ? 0.12 : 0.28) * size; rock[o + 2] = z; rock[o + 3] = size;
          rock[o + 4] = w; rock[o + 5] = rot; rock[o + 6] = flat + maps.lum(x, z) * 0.5; rock[o + 7] = rnd;
          nr++;
        });
      }
      g.ledge = nr - nr0;
      g.rocks = sortInto(rock, nr, ch.x0, ch.z0);
      const hs = houseBuckets.get(ch.key) || [];
      const hdata = new Float32Array(Math.max(1, hs.length) * STRIDE);
      for (let i = 0; i < hs.length; i++) {
        const it = hs[i], o = i * STRIDE;
        const len = Math.min(34, Math.max(4.5, it[2])), wid = Math.min(18, Math.max(4, it[3]));
        const rr = hash2(Math.round(it[0] * 10), Math.round(it[1] * 10));
        const eave = Math.round(5 + rr * 3 + (len * wid > 180 ? 3 : 0));
        hdata[o] = it[0]; hdata[o + 2] = it[1]; hdata[o + 3] = len;
        hdata[o + 4] = wid; hdata[o + 5] = it[4];
        hdata[o + 6] = it[5] * 65536 + it[6] * 256 + it[7];
        hdata[o + 7] = eave + Math.min(0.999, hash2(Math.round(it[1] * 10), Math.round(it[0] * 10)));
        hdata[o + 1] = houseBase(hdata, o);
      }
      g.houses = sortInto(hdata, hs.length, ch.x0, ch.z0);
      g.phase = 3;
    }
    if (performance.now() > lim) { g.ms += performance.now() - t0; return false; }
    ch.ledge = g.ledge;
    ch.rocks = g.rocks;
    ch.houses = g.houses;
    ch.fine = fineRef(ch.x0 + CHUNK / 2, ch.z0 + CHUNK / 2);
    ch.trees = sortInto(tree, nt, ch.x0, ch.z0);
    ch.state = 'ready';
    ch.urgent = false;
    if (ch.inImp) impDirty = true;
    ch.gen = null;
    ch.regen = false;
    dataVer++;
    counts.gen++;
    counts.genMs = g.ms + performance.now() - t0;
    if (counts.genMs > counts.genMax) counts.genMax = counts.genMs;
    return true;
  }

  function exitRocks(e, emit) {
    const rng = mulberry32((Math.imul(Math.round(e.x * 10), 7919) ^ Math.imul(Math.round(e.z * 10), 104729) ^ 0x51ed) | 0);
    const h = Number.isFinite(e.heading) ? e.heading : 0;
    const fx = -Math.sin(h), fz = -Math.cos(h), rx = -fz, rz = fx;
    const g0 = terrain.getHeight(e.x, e.z);
    let placed = 0;
    for (let k = 0; k < 48 && placed < 14; k++) {
      const ang = ((55 + rng() * 250) * Math.PI) / 180;
      const dist = 2.3 + Math.pow(rng(), 0.75) * 10.5;
      const r1 = rng(), r2 = rng(), r3 = rng(), r4 = rng();
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const x = e.x + (fx * ca + rx * sa) * dist, z = e.z + (fz * ca + rz * sa) * dist;
      const fwd = (x - e.x) * fx + (z - e.z) * fz, lat = (x - e.x) * rx + (z - e.z) * rz;
      if (fwd < 0.5 && fwd > -16 && Math.abs(lat) < 3.4) continue;
      if (fwd >= 0.5 && Math.abs(lat) < 2.4) continue;
      const y = terrain.getHeight(x, z);
      if (y < g0 - 4 || y > g0 + 6) continue;
      const sx = terrain.getHeight(x + 1, z) - terrain.getHeight(x - 1, z), sz = terrain.getHeight(x, z + 1) - terrain.getHeight(x, z - 1);
      if (sx * sx + sz * sz > 4) continue;
      const size = 0.35 + 1.05 * r1 * r1 + (dist > 7 && r2 < 0.3 ? 0.8 * r4 + 0.4 : 0);
      const flat = r3 < 0.5 ? 3 + Math.floor(r4 * 4) : 0;
      emit(x, y, z, size, 0.8 + 0.5 * r2, r4 * Math.PI * 2, flat, Math.min(0.999, (r1 * 0.37 + r3 * 0.61) % 1));
      placed++;
    }
  }

  function houseBase(d, o) {
    const x = d[o], z = d[o + 2], hl = d[o + 3] * 0.5, hw = d[o + 4] * 0.5;
    const c = Math.cos(d[o + 5]), sn = Math.sin(d[o + 5]);
    let m = terrain.getHeight(x, z);
    for (const [u, v] of [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]]) m = Math.min(m, terrain.getHeight(x + c * u - sn * v, z + sn * u + c * v));
    return m - 0.2;
  }

  function refreshY(ch, deadline) {
    const r = ch.ry || (ch.ry = { set: 0, b: 0 });
    if (r.set === 0 && r.b === 0 && ch.houses) {
      const hsd = ch.houses;
      for (let b = 0; b < NB; b++) { hsd.ys[b * 2] = 1e9; hsd.ys[b * 2 + 1] = -1e9; }
      for (let b = 0; b < NB; b++) {
        for (let i = hsd.starts[b]; i < hsd.starts[b + 1]; i++) {
          const o = i * STRIDE;
          hsd.data[o + 1] = houseBase(hsd.data, o);
          hsd.ys[b * 2] = Math.min(hsd.ys[b * 2], hsd.data[o + 1] - 3);
          hsd.ys[b * 2 + 1] = Math.max(hsd.ys[b * 2 + 1], hsd.data[o + 1] + 20);
        }
      }
    }
    while (r.set < 2) {
      const set = r.set === 0 ? ch.trees : ch.rocks;
      const d = set.data;
      const isRock = r.set === 1;
      while (r.b < NB) {
        const b = r.b++;
        let lo = 1e9, hi = -1e9;
        for (let i = set.starts[b]; i < set.starts[b + 1]; i++) {
          const o = i * STRIDE;
          const y = terrain.getHeight(d[o], d[o + 2]) - (isRock ? (d[o + 6] >= 1 ? 0.12 : 0.28) * d[o + 3] : 0.6);
          d[o + 1] = y;
          if (y < lo) lo = y;
          if (y + d[o + 3] > hi) hi = y + d[o + 3];
        }
        set.ys[b * 2] = lo; set.ys[b * 2 + 1] = hi;
        if (deadline != null && performance.now() > deadline && (r.b < NB || r.set === 0)) { dataVer++; return false; }
      }
      r.set++;
      r.b = 0;
    }
    ch.ry = null;
    dataVer++;
    return true;
  }

  function rectDist(ch, x, z) {
    const dx = Math.max(ch.x0 - x, 0, x - (ch.x0 + CHUNK));
    const dz = Math.max(ch.z0 - z, 0, z - (ch.z0 + CHUNK));
    return Math.sqrt(dx * dx + dz * dz);
  }

  function stream(cp, budgetMs) {
    const n = Math.round((half * 2) / CHUNK);
    const reach = tier.far + 450;
    const i0 = Math.max(0, Math.floor((cp.x - reach + half) / CHUNK)), i1 = Math.min(n - 1, Math.floor((cp.x + reach + half) / CHUNK));
    const j0 = Math.max(0, Math.floor((cp.z - reach + half) / CHUNK)), j1 = Math.min(n - 1, Math.floor((cp.z + reach + half) / CHUNK));
    queue.length = 0;
    for (let iz = j0; iz <= j1; iz++) {
      for (let ix = i0; ix <= i1; ix++) {
        const key = iz * n + ix;
        let ch = chunks.get(key);
        if (!ch) {
          ch = qcache.get(key) || { key, ix, iz, x0: -half + ix * CHUNK, z0: -half + iz * CHUNK, state: 'none', trees: null, rocks: null, fine: null, inImp: false, dist: 0 };
          const d = rectDist(ch, cp.x, cp.z);
          if (d > reach) continue;
          qcache.delete(key);
          chunks.set(key, ch);
        }
      }
    }
    let refreshed = false;
    for (const ch of chunks.values()) {
      const d = rectDist(ch, cp.x, cp.z);
      ch.dist = d;
      if (d > tier.far + 900) {
        if (ch.inImp) impDirty = true;
        chunks.delete(ch.key);
        continue;
      }
      if ((ch.state === 'none' || ch.regen) && d < reach) queue.push(ch);
      const inImp = ch.state === 'ready' && d < tier.far + 60;
      if (inImp !== ch.inImp) { ch.inImp = inImp; impDirty = true; }
      if (!refreshed && ch.state === 'ready' && d < 1900) {
        const ref = fineRef(ch.x0 + CHUNK / 2, ch.z0 + CHUNK / 2);
        if (ref !== ch.fine || ch.ry) {
          if (ref !== ch.fine && exitSpots.some((e) => e.x >= ch.x0 - 16 && e.x <= ch.x0 + CHUNK + 16 && e.z >= ch.z0 - 16 && e.z <= ch.z0 + CHUNK + 16)) ch.regen = true;
          else {
            if (ref !== ch.fine) { ch.fine = ref; ch.ry = null; }
            if (refreshY(ch, performance.now() + 1.0) && ch.inImp) impDirty = true;
          }
          refreshed = true;
        }
      }
    }
    if (queue.length) {
      queue.sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || (a.gen ? -1 : 0) - (b.gen ? -1 : 0) || a.dist - b.dist);
      const deadline = performance.now() + budgetMs;
      for (const ch of queue) {
        genChunk(ch, deadline);
        if (performance.now() > deadline) break;
      }
    }
  }

  function ensure(slot, need) {
    if (need <= slot.cap) return slot;
    let cap = slot.cap;
    while (cap < need) cap *= 2;
    const fresh = makeInstanced(slot.base, cap);
    releaseInstanced(slot);
    return fresh;
  }

  const lastCam = new THREE.Vector3(1e9, 0, 0);
  let impJob = null;
  function rebuildImpostors(cp, deadline) {
    if (!impJob) {
      let total = 0;
      const list = [];
      for (const ch of chunks.values()) if (ch.inImp && ch.trees) list.push(ch);
      list.sort((a, b) => a.dist - b.dist);
      for (const ch of list) total += ch.trees.count;
      let cap = slots.imp.cap;
      while (cap < total) cap *= 2;
      impJob = { list, i: 0, n: 0, target: cap > slots.imp.cap ? makeInstanced(quadGeo, cap) : slots.imp, cx: cp.x, cy: cp.y, cz: cp.z };
      lastCam.copy(cp);
      impDirty = false;
    }
    const J = impJob;
    const keep = tier.keep;
    const margin = 170;
    const t2 = tier.thin * tier.thin;
    const out = J.target.buf.array;
    const cap = J.target.cap;
    while (J.i < J.list.length) {
      const ch = J.list[J.i++];
      const t = ch.trees;
      if (!t) continue;
      for (let b = 0; b < NB; b++) {
        const s0 = t.starts[b], e = t.starts[b + 1];
        if (e === s0) continue;
        const bx0 = ch.x0 + (b % BLOCKS) * BLOCK, bz0 = ch.z0 + Math.floor(b / BLOCKS) * BLOCK;
        const dx = Math.max(bx0 - J.cx, 0, J.cx - (bx0 + BLOCK)), dz = Math.max(bz0 - J.cz, 0, J.cz - (bz0 + BLOCK));
        const dy = Math.max(t.ys[b * 2] - J.cy, 0, J.cy - t.ys[b * 2 + 1]);
        const d = Math.max(0, Math.sqrt(dx * dx + dz * dz + dy * dy) - margin);
        if (d > tier.far) continue;
        const lim = Math.min(1, Math.max(tier.minKeep, t2 / Math.max(d * d, 1))) * keep;
        let k = s0;
        while (k < e && t.data[k * STRIDE + 7] % 1 < lim) k++;
        k = Math.min(k, s0 + cap - J.n);
        if (k > s0) { copyRange(out, J.n * STRIDE, t.data, s0 * STRIDE, (k - s0) * STRIDE); J.n += k - s0; }
      }
      if (deadline != null && performance.now() > deadline && J.i < J.list.length) return false;
    }
    if (J.target !== slots.imp) {
      releaseInstanced(slots.imp);
      slots.imp = J.target;
      meshes.imp.geometry = J.target.geo;
    }
    const buf = slots.imp.buf;
    buf.clearUpdateRanges();
    buf.addUpdateRange(0, Math.max(1, J.n) * STRIDE);
    buf.needsUpdate = true;
    slots.imp.geo.instanceCount = J.n;
    meshes.imp.visible = J.n > 0 && baked > 0 && layers.impostors;
    counts.imp = J.n;
    impJob = null;
    return true;
  }

  let gatherSig = '';
  let dataVer = 0;
  let qSpent = 0, lenient = true;
  const prof = { update: 0, stream: 0, gather: 0, shadow: 0, grass: 0, imp: 0, bake: 0, query: 0, frames: 0 };
  const gl = { tb: [], mb: [], rb: [], hb: [] };
  const sigMix = (s, v) => Math.imul(s ^ v, 16777619) >>> 0;
  function gather(cp) {
    const keep = tier.keep;
    const R = tier.near, R2 = (R + 30) * (R + 30);
    const L0 = tier.lod0, L02 = (L0 + 25) * (L0 + 25), LIN = Math.max(0, L0 - tier.lod0Fade - 25);
    const RR = tier.rockR, RR2 = RR * RR, hi2 = tier.rockHi * tier.rockHi;
    const HR = tier.houseR, HR2 = HR * HR;
    const tb = gl.tb, mb = gl.mb, rb = gl.rb, hb = gl.hb;
    tb.length = 0; mb.length = 0; rb.length = 0; hb.length = 0;
    let s1 = 2166136261, s2 = 2166136261, s3 = 2166136261, s4 = 2166136261;
    order.length = 0;
    for (const ch of chunks.values()) if (ch.state === 'ready' && (ch.dist < R + 30 || ch.dist < RR || ch.dist < HR)) order.push(ch);
    for (const ch of order) {
      const doTrees = ch.dist < R + 30, doRocks = ch.dist < RR;
      if (ch.dist < HR && layers.houses && ch.houses && ch.houses.count) {
        const d = ch.houses.data;
        for (let i = 0; i < ch.houses.count; i++) {
          const o = i * STRIDE;
          const ex = d[o] - cp.x, ey = d[o + 1] - cp.y, ez = d[o + 2] - cp.z;
          if (ex * ex + ey * ey + ez * ez >= HR2) continue;
          box.min.set(d[o] - d[o + 3], d[o + 1] - 3, d[o + 2] - d[o + 3]);
          box.max.set(d[o] + d[o + 3], d[o + 1] + 22, d[o + 2] + d[o + 3]);
          if (!frustum.intersectsBox(box)) continue;
          hb.push(ch, i);
          s3 = sigMix(s3, ch.key * 4096 + i);
        }
      }
      if (!doTrees && !doRocks) continue;
      for (let b = 0; b < NB; b++) {
        const bx0 = ch.x0 + (b % BLOCKS) * BLOCK, bz0 = ch.z0 + Math.floor(b / BLOCKS) * BLOCK;
        const dx = Math.max(bx0 - cp.x, 0, cp.x - (bx0 + BLOCK)), dz = Math.max(bz0 - cp.z, 0, cp.z - (bz0 + BLOCK));
        const bd2 = dx * dx + dz * dz;
        if (doTrees && layers.near && bd2 < R2) {
          const t = ch.trees;
          if (t.starts[b + 1] > t.starts[b]) {
            const ylo = t.ys[b * 2], yhi = t.ys[b * 2 + 1];
            const dy = Math.max(ylo - cp.y, 0, cp.y - yhi);
            const bd3 = bd2 + dy * dy;
            box.min.set(bx0 - 8, ylo, bz0 - 8);
            box.max.set(bx0 + BLOCK + 8, yhi, bz0 + BLOCK + 8);
            if (bd3 < R2 && frustum.intersectsBox(box)) {
              if (bd3 < L02) { tb.push(ch, b); s1 = sigMix(s1, ch.key * 64 + b); }
              const fx = Math.max(Math.abs(cp.x - bx0), Math.abs(cp.x - bx0 - BLOCK)), fz = Math.max(Math.abs(cp.z - bz0), Math.abs(cp.z - bz0 - BLOCK)), fy = Math.max(Math.abs(cp.y - ylo), Math.abs(cp.y - yhi));
              if (fx * fx + fz * fz + fy * fy > LIN * LIN) { mb.push(ch, b); s4 = sigMix(s4, ch.key * 64 + b); }
            }
          }
        }
        if (doRocks && layers.rocks && bd2 < RR2) {
          const r = ch.rocks;
          if (r.starts[b + 1] > r.starts[b]) {
            box.min.set(bx0 - 6, r.ys[b * 2] - 2, bz0 - 6);
            box.max.set(bx0 + BLOCK + 6, r.ys[b * 2 + 1] + 2, bz0 + BLOCK + 6);
            if (frustum.intersectsBox(box)) {
              const gi = bd2 < hi2 ? 0 : 1;
              rb.push(ch, b, gi);
              s2 = sigMix(s2, (ch.key * 64 + b) * 2 + gi);
            }
          }
        }
      }
    }
    const sig = s1 + ':' + s2 + ':' + s3 + ':' + s4 + ':' + dataVer + ':' + level + ':' + keep + ':' + R + ':' + (U.rockMap.value ? 1 : 0);
    if (sig === gatherSig) return;
    gatherSig = sig;
    const outs = slots.trees.map((s) => s.buf.array);
    const n = new Array(TYPES).fill(0);
    const caps = slots.trees.map((s) => s.cap);
    const mOuts = slots.mid.map((s) => s.buf.array);
    const mn = new Array(TYPES).fill(0);
    const mCaps = slots.mid.map((s) => s.cap);
    const rOuts = slots.rocks.map((s) => s.buf.array);
    const rn = [0, 0];
    const rCaps = slots.rocks.map((s) => s.cap);
    let overflow = false;
    const hOut = slots.houses.buf.array;
    let hn = 0;
    for (let k = 0; k < hb.length; k += 2) {
      const d = hb[k].houses.data, o = hb[k + 1] * STRIDE;
      if (hn >= slots.houses.cap) { overflow = true; break; }
      copy8(hOut, hn * STRIDE, d, o);
      hn++;
    }
    for (let k = 0; k < tb.length; k += 2) {
      const t = tb[k].trees, b = tb[k + 1], d = t.data;
      for (let i = t.starts[b], e = t.starts[b + 1]; i < e; i++) {
        const o = i * STRIDE;
        const pk = d[o + 7];
        if (pk % 1 >= keep) break;
        const gi = pk | 0;
        if (n[gi] >= caps[gi]) { overflow = true; continue; }
        copy8(outs[gi], n[gi] * STRIDE, d, o);
        n[gi]++;
      }
    }
    for (let k = 0; k < mb.length; k += 2) {
      const t = mb[k].trees, b = mb[k + 1], d = t.data;
      for (let i = t.starts[b], e = t.starts[b + 1]; i < e; i++) {
        const o = i * STRIDE;
        const pk = d[o + 7];
        if (pk % 1 >= keep) break;
        const gi = pk | 0;
        if (mn[gi] >= mCaps[gi]) { overflow = true; continue; }
        copy8(mOuts[gi], mn[gi] * STRIDE, d, o);
        mn[gi]++;
      }
    }
    for (let k = 0; k < rb.length; k += 3) {
      const r = rb[k].rocks, b = rb[k + 1], gi = rb[k + 2], d = r.data;
      const s = r.starts[b], e = r.starts[b + 1];
      const cnt = Math.min(e - s, rCaps[gi] - rn[gi]);
      if (cnt < e - s) overflow = true;
      if (cnt > 0) { copyRange(rOuts[gi], rn[gi] * STRIDE, d, s * STRIDE, cnt * STRIDE); rn[gi] += cnt; }
    }
    for (let g = 0; g < TYPES; g++) {
      const s = slots.trees[g];
      s.buf.clearUpdateRanges();
      s.buf.addUpdateRange(0, Math.max(1, n[g]) * STRIDE);
      s.buf.needsUpdate = true;
      s.geo.instanceCount = n[g];
      meshes.trees[g].visible = n[g] > 0 && layers.near;
      counts.near[g] = n[g];
      const m = slots.mid[g];
      m.buf.clearUpdateRanges();
      m.buf.addUpdateRange(0, Math.max(1, mn[g]) * STRIDE);
      m.buf.needsUpdate = true;
      m.geo.instanceCount = mn[g];
      meshes.mid[g].visible = mn[g] > 0 && layers.near;
      counts.mid[g] = mn[g];
    }
    for (let g = 0; g < 2; g++) {
      const s = slots.rocks[g];
      s.buf.clearUpdateRanges();
      s.buf.addUpdateRange(0, Math.max(1, rn[g]) * STRIDE);
      s.buf.needsUpdate = true;
      s.geo.instanceCount = rn[g];
      meshes.rocks[g].visible = rn[g] > 0 && !!U.rockMap.value && layers.rocks;
      counts.rocks[g] = rn[g];
    }
    {
      const s = slots.houses;
      s.buf.clearUpdateRanges();
      s.buf.addUpdateRange(0, Math.max(1, hn) * STRIDE);
      s.buf.needsUpdate = true;
      s.geo.instanceCount = hn;
      meshes.houses.visible = hn > 0 && layers.houses;
      counts.houses = hn;
    }
    if (overflow) {
      gatherSig = '';
      if (hn >= slots.houses.cap) { slots.houses = ensure(slots.houses, slots.houses.cap * 2); meshes.houses.geometry = slots.houses.geo; }
      for (let g = 0; g < TYPES; g++) if (n[g] >= slots.trees[g].cap) { slots.trees[g] = ensure(slots.trees[g], slots.trees[g].cap * 2); meshes.trees[g].geometry = slots.trees[g].geo; }
      for (let g = 0; g < TYPES; g++) if (mn[g] >= slots.mid[g].cap) { slots.mid[g] = ensure(slots.mid[g], slots.mid[g].cap * 2); meshes.mid[g].geometry = slots.mid[g].geo; }
      applyLod();
      for (let g = 0; g < 2; g++) if (rn[g] >= slots.rocks[g].cap) { slots.rocks[g] = ensure(slots.rocks[g], slots.rocks[g].cap * 2); meshes.rocks[g].geometry = slots.rocks[g].geo; }
    }
  }

  let rtA = null, rtN = null;
  let means = SPECIES.map(() => [0.03, 0.06, 0.025]);
  function bake(renderer) {
    const fh = tier.frame, fw = fh / 2;
    const W = fw * NE, H = fh * TYPES;
    if (!rtA || rtA.width !== W || rtA.height !== H) {
      if (rtA) { rtA.dispose(); rtN.dispose(); }
      const o = { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: true };
      rtA = new THREE.WebGLRenderTarget(W, H, Object.assign({ type: THREE.HalfFloatType }, o));
      rtN = new THREE.WebGLRenderTarget(W, H, o);
    }
    const bakeScene = new THREE.Scene();
    const one = baseGeos.map((g) => makeInstanced(g, 1));
    const bm = one.map((s) => { const m = new THREE.Mesh(s.geo, bakeMat); m.frustumCulled = false; bakeScene.add(m); return m; });
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 30);
    const prevRT = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    const prevColor = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    const prevXr = renderer.xr && renderer.xr.enabled;
    if (renderer.xr) renderer.xr.enabled = false;
    renderer.autoClear = false;
    const clearN = new THREE.Color(0.5, 0.74, 0.0);
    for (const [rt, mode] of [[rtA, 0], [rtN, 1]]) {
      U.uBakeMode.value = mode;
      U.uBakeSnow.value = mode;
      for (let t = 0; t < TYPES; t++) {
        for (let g = 0; g < TYPES; g++) {
          bm[g].visible = g === t;
          const a = one[g].buf.array;
          a.set([0, 0, 0, 1, 1, 0, 1, t + 0.5]);
          one[g].buf.needsUpdate = true;
          one[g].geo.instanceCount = 1;
        }
        const m = means[t];
        const clearA = new THREE.Color(m[0] * SPECIES[t].tint[0], m[1] * SPECIES[t].tint[1], m[2] * SPECIES[t].tint[2]);
        const hw = halfW[t];
        cam.left = -hw; cam.right = hw; cam.top = HH; cam.bottom = -HH;
        cam.updateProjectionMatrix();
        for (let e = 0; e < NE; e++) {
          const th = (ELEV[e] * Math.PI) / 180;
          cam.position.set(0, 0.5 + Math.sin(th) * 10, Math.cos(th) * 10);
          cam.up.set(0, 1, 0);
          cam.lookAt(0, 0.5, 0);
          cam.updateMatrixWorld();
          rt.viewport.set(e * fw, t * fh, fw, fh);
          rt.scissor.set(e * fw, t * fh, fw, fh);
          rt.scissorTest = true;
          renderer.setRenderTarget(rt);
          renderer.setClearColor(mode ? clearN : clearA, mode ? 0.7 : 0);
          renderer.clear(true, true, false);
          renderer.render(bakeScene, cam);
        }
      }
    }
    U.uBakeSnow.value = 0;
    renderer.setRenderTarget(prevRT);
    renderer.autoClear = prevAuto;
    renderer.setClearColor(prevColor, prevAlpha);
    if (renderer.xr) renderer.xr.enabled = prevXr;
    for (const s of one) releaseInstanced(s);
    U.uAlb.value = rtA.texture;
    U.uNor.value = rtN.texture;
    U.uAtlasSize.value.set(W, H);
    baked = fh;
    bakeKey = seasonKey();
  }

  let rockTexState = 0;
  let ownRock = null;
  let rockPollAt = 0;
  let palette = null;
  function useRock(c, n, tileM, macro) {
    U.rockC.value = c;
    U.rockN.value = n;
    U.rockTile.value.x = 1 / Math.max(0.8, Math.min(3, (tileM || 4.5) * 0.5));
    U.rockTile.value.y = 1;
    if (macro && macro.c) {
      U.rockM.value = macro.c;
      U.rockTile.value.z = 1 / 6;
      U.rockTile.value.w = 1;
    }
  }
  let rockWaitHooked = false, rockWaitDone = false;
  function pollRockTextures() {
    if (palette) {
      if (palette.grey && palette.grey.value) U.rockGrey.value.copy(palette.grey.value);
      if (palette.warm && palette.warm.value) U.rockWarm.value.copy(palette.warm.value);
    }
    if (rockTexState >= 3) return;
    const now = performance.now();
    if (now - rockPollAt < 1000) return;
    rockPollAt = now;
    if (typeof terrain.rockTextures === 'function') {
      try {
        const t = terrain.rockTextures();
        const set = t && (t.close || t.ledge);
        if (set && set.c && set.n) {
          useRock(set.c, set.n, set.tileM || set.sizeM, t.macro);
          palette = t.palette || null;
          if (ownRock) { for (const x of ownRock) x.dispose(); ownRock = null; }
          rockTexState = 3;
          return;
        }
      } catch (_) {}
    }
    if (terrain.rockReady && typeof terrain.rockReady.then === 'function' && !rockWaitDone) {
      if (!rockWaitHooked) { rockWaitHooked = true; terrain.rockReady.then(() => { rockWaitDone = true; rockPollAt = 0; }, () => { rockWaitDone = true; }); }
      return;
    }
    const meta = terrain.meta && terrain.meta.rock ? terrain.meta.rock.close || terrain.meta.rock.ledge : null;
    if (rockTexState === 0 && meta && meta.c && meta.n && typeof terrain.base === 'string') {
      rockTexState = 1;
      const root = terrain.base.replace(/terrain\/[^/]+\/$/, 'textures/terrain/');
      const loader = new THREE.TextureLoader();
      Promise.all([meta.c, meta.n].map((f) => loader.loadAsync(root + f))).then(([c, n]) => {
        if (disposed || rockTexState >= 3) { c.dispose(); n.dispose(); return; }
        c.colorSpace = THREE.SRGBColorSpace;
        n.colorSpace = THREE.NoColorSpace;
        for (const t of [c, n]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; }
        ownRock = [c, n];
        useRock(c, n, meta.sizeM);
        rockTexState = 2;
      }).catch(() => { rockTexState = 2; });
    }
  }

  function applyTier() {
    U.uRange.value.set(tier.near, tier.fade, tier.far, tier.farFade);
    U.uLod.value.set(tier.lod ? tier.lod[0] : 0, tier.lod ? tier.lod[1] : 1, tier.lod ? tier.lod[2] : 0);
    U.uLod0.value.set(tier.lod0, tier.lod0Fade);
    U.uNearK.value.set(level > 0 ? 1.55 : 1, level > 0 ? 0.07 : 0);
    U.uRockR.value = tier.rockR;
    U.uThin.value.set(tier.thin, tier.minKeep, tier.keep);
    if (GRASS_TIERS[level]) U.uGrass.value.x = GRASS_TIERS[level].r;
  }
  applyTier();

  const atlasCache = {};
  let barkTex = null;
  let atlasName = 'none';
  let seasonName = 'summer';
  let debugName = null;
  let bakeKey = '';
  let lastBake = 0;
  let atlasInfo = null;
  let atlasReq = 0;
  function seasonKey() {
    return atlasName + '|' + (U.uBark.value ? U.uBark.value.id : 0);
  }
  function currentSeason(ctx) {
    if (debugName) return debugName;
    const s = (ctx && ctx.season) || null;
    if (s && typeof s.name === 'string') return s.name;
    return 'summer';
  }
  function useAtlas(name, tex, baked) {
    U.uAtlas.value = tex;
    const graded = tex !== fallbackAtlas && atlasInfo && atlasInfo.graded;
    U.uTwig.value = tex === fallbackAtlas || (atlasInfo && atlasInfo.twig) ? 1 : 0;
    U.uTint.value.forEach((v, i) => (graded ? v.set(1, 1, 1) : v.set(SPECIES[i].tint[0], SPECIES[i].tint[1], SPECIES[i].tint[2])));
    const flags = baked && atlasInfo && atlasInfo.baked && atlasInfo.baked[name];
    U.uTileBaked.value = SPECIES.map((_, i) => (flags ? (flags[i] ? 1 : 0) : (baked && name === 'summer' ? 1 : 0)));
    atlasName = name;
    if (tex && tex.userData && tex.userData.means) means = tex.userData.means;
  }
  function atlasFile(name) {
    const set = atlasInfo && (level === 0 && atlasInfo.lo ? atlasInfo.lo : atlasInfo.foliage);
    const own = set && set[name];
    return { file: own || (set && set.summer) || null, key: (own ? name : 'summer') + (level === 0 ? '-lo' : ''), own: !!own };
  }
  function loadAtlas(name) {
    const { file, key, own } = atlasFile(name);
    if (!file) { useAtlas('fallback', getFallback(), false); return Promise.resolve(name); }
    if (atlasCache[key]) { useAtlas(own ? name : 'summer', atlasCache[key], own); return Promise.resolve(name); }
    const req = ++atlasReq;
    return loadTexture(DATA_URL + file, true, false, { bc: bcReady, alpha: true, means: true }).then((tex) => {
      if (disposed) { tex.dispose(); return name; }
      if (!tex.userData.means) tex.userData.means = atlasMeans(tex.image, true);
      atlasCache[key] = tex;
      for (const k of Object.keys(atlasCache)) if (k !== key && k !== 'summer' && atlasCache[k]) { atlasCache[k].dispose(); delete atlasCache[k]; }
      if (req === atlasReq && seasonName === name) useAtlas(own ? name : 'summer', tex, own);
      return name;
    }).catch((e) => { console.warn('vegetation: ' + e.message); if (atlasName === 'none') useAtlas('fallback', getFallback(), false); return name; });
  }
  let seasonHooked = null;
  let atlasPending = null;
  function hookSeason(season) {
    if (!season || seasonHooked === season || typeof season.onChange !== 'function') return;
    seasonHooked = season;
    season.onChange((name) => {
      seasonName = name;
      atlasPending = loadAtlas(name);
      return atlasPending;
    });
  }
  if (opts.season) hookSeason(opts.season);
  function syncSeason(ctx) {
    if (ctx && ctx.season) hookSeason(ctx.season);
    const name = currentSeason(ctx);
    if (name !== seasonName || (atlasName === 'none' && !atlasReq)) {
      seasonName = name;
      loadAtlas(name);
    }
  }
  function debugSeason(name, params) {
    debugName = SEASON_KEYS.includes(name) ? name : null;
    const p = params || (debugName ? SEASON_PARAMS[debugName] : null);
    if (p && env.season) {
      for (const k of Object.keys(env.season)) if (Number.isFinite(p[k]) && env.season[k] && typeof env.season[k].value === 'number') env.season[k].value = p[k];
      const i = SEASON_KEYS.indexOf(debugName);
      if (env.season.weights && env.season.weights.value && i >= 0) env.season.weights.value.set(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0, i === 3 ? 1 : 0);
    }
    return debugName;
  }

  const shadowMat = new THREE.ShaderMaterial({ uniforms: { sunDir: U.sunDir, uWin: { value: new THREE.Vector4() }, uHalfW: U.uHalfW, uBareK: U.uBareK }, vertexShader: SHADOW_VS, fragmentShader: SHADOW_FS, blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  let shadowSlot = makeInstanced(quadGeo, 16384);
  const shadowMesh = new THREE.Mesh(shadowSlot.geo, shadowMat);
  shadowMesh.frustumCulled = false;
  const shadowScene = new THREE.Scene();
  shadowScene.add(shadowMesh);
  const shadowCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let shadowRT = null;
  const shadowState = { x: 1e9, z: 1e9, gen: -1, bare: -1, at: 0, dirty: true, count: 0, ms: 0 };
  const shadowFwd = new THREE.Vector3();
  function renderShadow(renderer, cx, cz) {
    const T = SHADOW_TIERS[level];
    if (!T) { shadowU.treeShadowWin.value.w = 0; return; }
    const t0 = performance.now();
    if (!shadowRT || shadowRT.width !== T.res) {
      if (shadowRT) shadowRT.dispose();
      shadowRT = new THREE.WebGLRenderTarget(T.res, T.res, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    }
    const x0 = cx - T.size / 2, z0 = cz - T.size / 2;
    let total = 0;
    const list = [];
    for (const ch of chunks.values()) {
      if (ch.state !== 'ready' || !ch.trees) continue;
      if (ch.x0 > x0 + T.size + 60 || ch.x0 + CHUNK < x0 - 60 || ch.z0 > z0 + T.size + 60 || ch.z0 + CHUNK < z0 - 60) continue;
      list.push(ch);
      total += ch.trees.count;
    }
    if (total > shadowSlot.cap) { shadowSlot = ensure(shadowSlot, total); shadowMesh.geometry = shadowSlot.geo; }
    const out = shadowSlot.buf.array;
    let n = 0;
    for (const ch of list) {
      const d = ch.trees.data;
      for (let i = 0; i < ch.trees.count; i++) {
        const o = i * STRIDE;
        if (d[o + 7] % 1 >= tier.keep) continue;
        const x = d[o], z = d[o + 2];
        if (x < x0 - 40 || x > x0 + T.size + 40 || z < z0 - 40 || z > z0 + T.size + 40) continue;
        copy8(out, n * STRIDE, d, o);
        n++;
      }
    }
    shadowSlot.buf.clearUpdateRanges();
    shadowSlot.buf.addUpdateRange(0, Math.max(1, n) * STRIDE);
    shadowSlot.buf.needsUpdate = true;
    shadowSlot.geo.instanceCount = n;
    shadowMat.uniforms.uWin.value.set(x0, z0, T.size, 0);
    const prevRT = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    const prevColor = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    renderer.autoClear = false;
    renderer.setRenderTarget(shadowRT);
    renderer.setClearColor(0xffffff, 1);
    renderer.clear(true, false, false);
    if (n) renderer.render(shadowScene, shadowCam);
    renderer.setRenderTarget(prevRT);
    renderer.autoClear = prevAuto;
    renderer.setClearColor(prevColor, prevAlpha);
    shadowU.treeShadow.value = shadowRT.texture;
    shadowU.treeShadowWin.value.set(x0, z0, T.size, layers.shadows === false ? 0 : T.strength);
    shadowState.count = n;
    shadowState.ms = performance.now() - t0;
  }
  function updateShadow(renderer, cam) {
    const T = SHADOW_TIERS[level];
    if (!T || !renderer) { shadowU.treeShadowWin.value.w = 0; return; }
    const cp = cam.position;
    shadowFwd.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const fl = hyp2(shadowFwd.x, shadowFwd.z) || 1;
    const snap = T.size / 16;
    const cx = Math.round((cp.x + (shadowFwd.x / fl) * T.size * 0.22) / snap) * snap;
    const cz = Math.round((cp.z + (shadowFwd.z / fl) * T.size * 0.22) / snap) * snap;
    const now = performance.now();
    const moved = hyp2(cx - shadowState.x, cz - shadowState.z) >= T.size * 0.18;
    const bare = Math.round(U.uBareK.value * 20);
    if (moved || shadowState.dirty || (counts.gen !== shadowState.gen && now - shadowState.at > 700) || bare !== shadowState.bare) {
      renderShadow(renderer, cx, cz);
      shadowState.x = cx; shadowState.z = cz; shadowState.gen = counts.gen; shadowState.bare = bare; shadowState.at = now; shadowState.dirty = false;
    }
  }

  function update(dt, ctx) {
    if (!bcRenderer && ctx && ctx.renderer) { bcRenderer = ctx.renderer; bcResolve(bcRenderer); }
    if (disposed || !ready) return;
    const cam = ctx && ctx.camera;
    if (!cam || !terrain.meta) return;
    const p0 = performance.now();
    if (qSpent > prof.query) prof.query = qSpent;
    qSpent = 0;
    lenient = !ctx.screen || (ctx.screen !== 'play' && ctx.screen !== 'pause');
    syncSeason(ctx);
    const taa = env.taaFrame && typeof env.taaFrame.value === 'number';
    U.uTaa.value = taa && level > 0 ? 1 : 0;
    if (taa) U.uFrame.value = env.taaFrame.value;
    U.uBareK.value = env.season && env.season.bare ? env.season.bare.value : 0;
    const wv = env.season && env.season.weights ? env.season.weights.value : null;
    U.uSnowLoad.value = wv ? wv.x * SEASON_PARAMS.summer.trees.snowLoad + wv.y * SEASON_PARAMS.autumn.trees.snowLoad + wv.z * SEASON_PARAMS.winter.trees.snowLoad + wv.w * SEASON_PARAMS.spring.trees.snowLoad : 0;
    const wallNow = performance.now();
    if (ctx.renderer && (baked !== tier.frame || (seasonKey() !== bakeKey && wallNow - lastBake > 400))) { const nb = baked !== tier.frame; bake(ctx.renderer); lastBake = wallNow; if (nb) impDirty = true; prof.bake = Math.max(prof.bake, performance.now() - wallNow); }
    pollRockTextures();
    clock += Math.min(dt || 0, 0.1) * (typeof ctx.timeScale === 'number' ? ctx.timeScale : 1);
    U.uTime.value = clock;
    const fl = ctx.flyer;
    if (fl && fl.pos && (ctx.screen === 'play' || ctx.screen === 'pause')) U.uFocus.value.set(fl.pos.x, fl.pos.y + 0.6, fl.pos.z, 1);
    else U.uFocus.value.w = 0;
    cam.updateMatrixWorld();
    projScreen.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreen);
    const cp = cam.position;
    const wall = performance.now();
    if (wall - zoneCheckAt > 1000) { zoneCheckAt = wall; checkZones(false); }
    if (terrain.heightVersion !== lastHeightVersion) { lastHeightVersion = terrain.heightVersion; heightsChanged(); }
    const frameEnd = p0 + (lenient ? 14 : 3);
    stream(cp, ctx.genBudgetMs || (lenient ? 6 : 1.5));
    const p1 = performance.now();
    gather(cp);
    const p2 = performance.now();
    if (lenient || p2 < frameEnd - 1.1 || shadowState.dirty) updateShadow(ctx.renderer, cam);
    const p3 = performance.now();
    updateGrass(cp);
    updateSocks(cp, wall);
    const p4 = performance.now();
    const now = p4 / 1000;
    if (!impDirty && cp.distanceToSquared(lastCam) > 110 * 110) impDirty = true;
    if ((impJob || (impDirty && now - lastRebuild > 0.25)) && (lenient || p4 < frameEnd - 0.4)) { if (!impJob) lastRebuild = now; rebuildImpostors(cp, Math.min(p4 + (lenient ? 6 : 1.2), frameEnd)); }
    const p5 = performance.now();
    prof.stream = Math.max(prof.stream, p1 - wall);
    prof.gather = Math.max(prof.gather, p2 - p1);
    prof.shadow = Math.max(prof.shadow, p3 - p2);
    prof.grass = Math.max(prof.grass, p4 - p3);
    prof.imp = Math.max(prof.imp, p5 - p4);
    prof.update = Math.max(prof.update, p5 - p0);
    prof.frames++;
  }
  function profile(reset) {
    const o = {};
    for (const k of Object.keys(prof)) o[k] = k === 'frames' ? prof[k] : +prof[k].toFixed(2);
    if (reset) for (const k of Object.keys(prof)) prof[k] = 0;
    return o;
  }


  const grass = { cells: new Map(), masks: new Map(), list: [], box: new THREE.Box3() };
  const gcol = [0, 0, 0];

  function maskFor(tch) {
    if (!tch) return null;
    let m = grass.masks.get(tch.name);
    if (m) {
      grass.masks.delete(tch.name);
      grass.masks.set(tch.name, m);
      return m;
    }
    m = { state: 'loading', w: 0, px: null, meadow: [0.29, 0.34, 0.24], x0: tch.x0, z0: tch.z0, size: tch.size || CHUNK };
    grass.masks.set(tch.name, m);
    const base = typeof terrain.base === 'string' ? terrain.base : './terrain/lauterbrunnen/';
    const S = tch.hasHi ? 512 : 256;
    const url = base + (tch.hasHi ? 'img_hi/' : 'img/') + tch.name + '.webp';
    (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error('missing ' + url);
      const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', resizeWidth: S, resizeHeight: S, resizeQuality: 'medium' });
      let cv;
      if (typeof OffscreenCanvas !== 'undefined') cv = new OffscreenCanvas(S, S);
      else { cv = document.createElement('canvas'); cv.width = cv.height = S; }
      const g = cv.getContext('2d', { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();
      m.px = g.getImageData(0, 0, S, S).data;
      m.w = S;
      let sr = 0, sg = 0, sb = 0, n = 0;
      for (let k = 0; k < S * S * 4; k += 36) {
        const r = m.px[k] / 255, gg = m.px[k + 1] / 255, b = m.px[k + 2] / 255;
        if (grassiness(r, gg, b) > 0.7) { sr += r; sg += gg; sb += b; n++; }
      }
      if (n > 40) m.meadow = [sr / n, sg / n, sb / n];
      m.state = 'ready';
    })().catch(() => { m.state = 'failed'; });
    for (const [k, v] of grass.masks) {
      if (grass.masks.size <= 8) break;
      if (v.state !== 'loading') grass.masks.delete(k);
    }
    return m;
  }

  function maskSample(m, x, z, out) {
    const S = m.w;
    let i = Math.floor(((x - m.x0) / m.size) * S), j = Math.floor(((z - m.z0) / m.size) * S);
    i = i < 0 ? 0 : i >= S ? S - 1 : i;
    j = j < 0 ? 0 : j >= S ? S - 1 : j;
    const k = (j * S + i) * 4;
    out[0] = m.px[k] / 255; out[1] = m.px[k + 1] / 255; out[2] = m.px[k + 2] / 255;
  }

  function genGrassCell(c, G) {
    const cs = G.cell, x0 = c.x0, z0 = c.z0;
    const gz = [];
    for (const g of grassZones) {
      const dx = Math.max(x0 - g.x, 0, g.x - (x0 + cs)), dz = Math.max(z0 - g.z, 0, g.z - (z0 + cs));
      if (dx * dx + dz * dz < g.r * g.r) gz.push(g);
    }
    const tch0 = typeof terrain.chunkAt === 'function' ? terrain.chunkAt(x0 + cs / 2, z0 + cs / 2) : null;
    c.tch = tch0;
    c.fine = tch0 ? tch0.fine : null;
    if (!gz.length || !tch0) { c.n = 0; c.state = 'ready'; return; }
    const tz = zonesForRect(x0, z0, x0 + cs, z0 + cs);
    const n = Math.round(G.dens * cs * cs);
    const rng = mulberry32((Math.imul(c.ci, 73856093) ^ Math.imul(c.cj, 19349663) ^ 0x2f6b1d) | 0);
    const data = new Float32Array(Math.max(1, n) * STRIDE);
    let m = 0, ylo = 1e9, yhi = -1e9;
    for (let k = 0; k < n; k++) {
      const x = x0 + rng() * cs, z = z0 + rng() * cs;
      const pr = rng(), rh = rng(), rw = rng(), rot = rng() * Math.PI * 2, rnd = Math.min(0.999, rng());
      let zf = 0, mown = false;
      for (const g of gz) {
        const d = hyp2(x - g.x, z - g.z);
        if (d < g.r) { zf = Math.max(zf, 1 - smooth(g.r * 0.7, g.r, d)); if (g.mown && d < g.mown) mown = true; }
      }
      if (zf <= 0 || pr > zf) continue;
      const mk = maskFor(terrain.chunkAt(x, z));
      if (!mk || mk.state === 'loading') { c.state = 'pending'; return; }
      if (mk.state !== 'ready') continue;
      maskSample(mk, x, z, gcol);
      let cr = gcol[0], cg = gcol[1], cb = gcol[2];
      let gr = grassiness(cr, cg, cb);
      if (gr < 0.6 && tz.length) {
        const lum = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
        if (lum < 0.26 && 2 * cg - cr - cb > -0.01 && zoneKeep(x, z, tz, false) < 0.35) {
          gr = 0.9;
          const v = 0.88 + 0.24 * rw;
          cr = mk.meadow[0] * v; cg = mk.meadow[1] * v; cb = mk.meadow[2] * v;
        }
      }
      if (pr > gr * zf) continue;
      const h0 = terrain.getHeight(x, z);
      const sx = terrain.getHeight(x + 0.8, z) - h0, sz = terrain.getHeight(x, z + 0.8) - h0;
      if (sx * sx + sz * sz > 0.6) continue;
      const hgt = (0.22 + 0.38 * rh) * (mown ? 0.55 : 1) * (1 - 0.35 * smooth(1700, 2300, h0));
      const lum = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
      cr = lum + (cr - lum) * 1.15; cg = lum + (cg - lum) * 1.15; cb = lum + (cb - lum) * 1.15;
      const q = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
      const o = m * STRIDE;
      data[o] = x; data[o + 1] = h0 - 0.03; data[o + 2] = z; data[o + 3] = hgt;
      data[o + 4] = 0.8 + 0.45 * rw; data[o + 5] = rot; data[o + 6] = q(cr) * 65536 + q(cg) * 256 + q(cb); data[o + 7] = rnd;
      if (h0 < ylo) ylo = h0;
      if (h0 > yhi) yhi = h0;
      m++;
    }
    c.data = data;
    c.n = m;
    c.ylo = ylo;
    c.yhi = yhi;
    c.state = 'ready';
  }

  let sockAt = -1e9;
  function sockSpots() {
    const out = [];
    const lines = Array.isArray(LINE_DATA.LINES) ? LINE_DATA.LINES : [];
    for (const L of lines) {
      if (!L || !L.landing || !Number.isFinite(L.landing.x)) continue;
      const lx = L.landing.x, lz = L.landing.z;
      const g = L.gates && L.gates.length ? L.gates[L.gates.length - 1] : null;
      let ux = 1, uz = 0;
      if (g) { const dl = Math.hypot(g.x - lx, g.z - lz) || 1; ux = (g.x - lx) / dl; uz = (g.z - lz) / dl; }
      const d = (L.landing.r || 30) + 12;
      let best = null;
      for (const sd of [1, -1]) {
        const x = lx - uz * d * sd, z = lz + ux * d * sd;
        const sl = Math.abs(terrain.getHeight(x + 2, z) - terrain.getHeight(x - 2, z)) + Math.abs(terrain.getHeight(x, z + 2) - terrain.getHeight(x, z - 2));
        if (!best || sl < best[2]) best = [x, z, sl];
      }
      out.push(best);
    }
    return out;
  }

  function updateSocks(cp, wall) {
    if (!layers.socks) { meshes.socks.visible = false; return; }
    if (wall - sockAt > 1000) {
      sockAt = wall;
      const spots = sockSpots();
      const a = slots.socks.buf.array;
      let n = 0;
      for (const [x, z] of spots) {
        if (n >= slots.socks.cap) break;
        const o = n * STRIDE;
        a[o] = x; a[o + 1] = terrain.getHeight(x, z); a[o + 2] = z; a[o + 3] = 1;
        a[o + 4] = 1; a[o + 5] = 0; a[o + 6] = 0; a[o + 7] = hash2(Math.round(x), Math.round(z));
        n++;
      }
      slots.socks.buf.clearUpdateRanges();
      slots.socks.buf.addUpdateRange(0, Math.max(1, n) * STRIDE);
      slots.socks.buf.needsUpdate = true;
      slots.socks.geo.instanceCount = n;
    }
    let near = false;
    const a = slots.socks.buf.array;
    for (let i = 0; i < slots.socks.geo.instanceCount; i++) if (hyp2(a[i * STRIDE] - cp.x, a[i * STRIDE + 2] - cp.z) < 2500) near = true;
    meshes.socks.visible = near;
  }

  function setWind(x, z, speed) {
    const l = Math.hypot(x || 0, z || 0);
    if (l > 1e-4) U.uWind.value.set(x / l, z / l);
    if (Number.isFinite(speed)) U.uWindSpeed.value = Math.max(0, Math.min(1, speed));
  }

  function hideGrass() {
    meshes.grass.visible = false;
    slots.grass.geo.instanceCount = 0;
    counts.grass = 0;
  }

  function updateGrass(cp) {
    const G = GRASS_TIERS[level];
    if (!G || !layers.grass || !grassZones.length) { hideGrass(); return; }
    let near = false;
    for (const g of grassZones) if (hyp2(cp.x - g.x, cp.z - g.z) < g.r + G.r) { near = true; break; }
    if (!near || cp.y - terrain.getHeight(cp.x, cp.z) > 70) { hideGrass(); return; }
    const cs = G.cell, R = G.r + 2;
    for (const [key, c] of grass.cells) {
      const dx = Math.max(c.x0 - cp.x, 0, cp.x - (c.x0 + cs)), dz = Math.max(c.z0 - cp.z, 0, cp.z - (c.z0 + cs));
      if (dx * dx + dz * dz > (R + cs) * (R + cs)) grass.cells.delete(key);
    }
    const i0 = Math.floor((cp.x - R) / cs), i1 = Math.floor((cp.x + R) / cs);
    const j0 = Math.floor((cp.z - R) / cs), j1 = Math.floor((cp.z + R) / cs);
    const todo = grass.list;
    todo.length = 0;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x0 = i * cs, z0 = j * cs;
        const dx = Math.max(x0 - cp.x, 0, cp.x - (x0 + cs)), dz = Math.max(z0 - cp.z, 0, cp.z - (z0 + cs));
        const d2 = dx * dx + dz * dz;
        if (d2 > R * R) continue;
        const key = (i + 32768) * 65536 + (j + 32768);
        let c = grass.cells.get(key);
        if (!c) { c = { ci: i, cj: j, x0, z0, state: 'new', n: 0, data: null, tch: null, fine: null, ylo: 0, yhi: 0, d2 }; grass.cells.set(key, c); }
        c.d2 = d2;
        if (c.state === 'ready' && c.tch && c.tch.fine !== c.fine) c.state = 'new';
        if (c.state !== 'ready') todo.push(c);
      }
    }
    if (todo.length) {
      todo.sort((a, b) => a.d2 - b.d2);
      const t0 = performance.now();
      for (let k = 0; k < todo.length && k < G.perFrame; k++) {
        genGrassCell(todo[k], G);
        if (performance.now() - t0 > 2) break;
      }
    }
    let total = 0;
    for (const c of grass.cells.values()) total += c.n;
    if (total > slots.grass.cap) { slots.grass = ensure(slots.grass, total); meshes.grass.geometry = slots.grass.geo; }
    const out = slots.grass.buf.array;
    let n = 0;
    const box = grass.box;
    for (const c of grass.cells.values()) {
      if (!c.n || c.state === 'new') continue;
      box.min.set(c.x0 - 1, c.ylo - 1, c.z0 - 1);
      box.max.set(c.x0 + cs + 1, c.yhi + 1.2, c.z0 + cs + 1);
      if (!frustum.intersectsBox(box)) continue;
      const d = c.data;
      for (let k = 0; k < c.n; k++) {
        const o = k * STRIDE;
        const ex = d[o] - cp.x, ey = d[o + 1] - cp.y, ez = d[o + 2] - cp.z;
        const dEnd = G.r * (1 - 0.7 * d[o + 7]) + 1;
        if (ex * ex + ey * ey + ez * ez > dEnd * dEnd) continue;
        copy8(out, n * STRIDE, d, o);
        n++;
      }
    }
    const buf = slots.grass.buf;
    buf.clearUpdateRanges();
    buf.addUpdateRange(0, Math.max(1, n) * STRIDE);
    buf.needsUpdate = true;
    slots.grass.geo.instanceCount = n;
    meshes.grass.visible = n > 0;
    counts.grass = n;
    counts.grassCells = grass.cells.size;
  }

  function setQuality(l) {
    const nl = Math.min(2, Math.max(0, l | 0));
    if (nl === level) return;
    const was = level;
    level = nl;
    applyLod();
    if ((was === 0) !== (nl === 0) && atlasInfo && atlasInfo.lo) loadAtlas(seasonName);
    shadowState.dirty = true;
    tier = TIERS[level];
    applyTier();
    grass.cells.clear();
    impDirty = true;
    for (const ch of chunks.values()) ch.inImp = false;
  }

  function tune(over) {
    if (over && Number.isFinite(over.folShade)) U.uFolShade.value = over.folShade;
    if (over && Number.isFinite(over.folDesat)) U.uFolDesat.value = over.folDesat;
    if (over && Number.isFinite(over.impGain)) U.uImpGain.value = over.impGain;
    if (over && Number.isFinite(over.impSnowSoft)) U.uImpSnowSoft.value = over.impSnowSoft;
    if (over && Number.isFinite(over.impBoost)) U.uImpBoost.value = over.impBoost;
    if (over && Number.isFinite(over.impSnowLoad)) U.uImpSnowLoad.value = over.impSnowLoad;
    if (over && Number.isFinite(over.twigThin) && over.twigThin !== U.uTwigThin.value) { U.uTwigThin.value = over.twigThin; baked = 0; }
    if (over && Number.isFinite(over.bakeCrown) && over.bakeCrown !== U.uBakeCrown.value) { U.uBakeCrown.value = over.bakeCrown; baked = 0; }
    if (over && Number.isFinite(over.bakeBoost) && over.bakeBoost !== U.uBakeBoost.value) { U.uBakeBoost.value = over.bakeBoost; baked = 0; }
    if (over && Number.isFinite(over.folDeep)) U.uFolDeep.value = over.folDeep;
    if (over && Number.isFinite(over.folWrap)) U.uFolWrap.value = over.folWrap;
    if (over && Number.isFinite(over.folFloor)) U.uFolFloor.value = over.folFloor;
    if (over && Array.isArray(over.folSky)) U.uFolSky.value.fromArray(over.folSky);
    tier = over ? Object.assign({}, tier, over) : TIERS[level];
    dataVer++;
    applyTier();
    impDirty = true;
  }

  function canopyAt(x, z, raw) {
    if (!maps) return 0;
    const f = maps.forest(x, z);
    if (f < 0.25) return 0;
    const k = raw ? 1 : zoneKeep(x, z, zones, false);
    if (k <= 0) return 0;
    const c = 24 * smooth(0.25, 0.7, f) * (1 - 0.5 * smooth(1550, 2100, terrain.getHeight(x, z))) * (k < 1 ? 0.32 + 0.68 * k : 1);
    return raw ? c : Math.min(c, zoneCap < 4 ? 0 : zoneCap);
  }

  const qcache = new Map();
  function chunkFor(ix, iz, gen) {
    const n = Math.round((half * 2) / CHUNK);
    if (ix < 0 || iz < 0 || ix >= n || iz >= n) return null;
    const key = iz * n + ix;
    let ch = chunks.get(key);
    if (ch && ch.state === 'ready') return ch;
    if (ch) {
      if (!gen || !maps || disposed) return null;
      if (lenient) { genChunk(ch); return ch.state === 'ready' ? ch : null; }
      ch.urgent = true;
      if (qSpent < 3) {
        const t = performance.now();
        const done = genChunk(ch, t + Math.min(2, 3 - qSpent));
        qSpent += performance.now() - t;
        if (done) return ch;
      }
      return null;
    }
    ch = qcache.get(key);
    if (ch) { qcache.delete(key); qcache.set(key, ch); return ch; }
    if (!gen || !maps || disposed) return null;
    ch = { key, ix, iz, x0: -half + ix * CHUNK, z0: -half + iz * CHUNK, state: 'none', trees: null, rocks: null, fine: null, inImp: false, dist: 1e9 };
    const tq = performance.now();
    genChunk(ch);
    qSpent += performance.now() - tq;
    qcache.set(key, ch);
    while (qcache.size > 24) qcache.delete(qcache.keys().next().value);
    return ch;
  }

  function eachChunk(x, z, r, gen, fn) {
    const i0 = Math.floor((x - r + half) / CHUNK), i1 = Math.floor((x + r + half) / CHUNK);
    const j0 = Math.floor((z - r + half) / CHUNK), j1 = Math.floor((z + r + half) / CHUNK);
    for (let iz = j0; iz <= j1; iz++) for (let ix = i0; ix <= i1; ix++) { const ch = chunkFor(ix, iz, gen); if (ch) fn(ch); }
  }

  function treesNear(x, z, r, out = [], gen = true) {
    out.length = 0;
    if (!maps) return out;
    const r2 = r * r;
    eachChunk(x, z, r, gen, (ch) => {
      const t = ch.trees, d = t.data;
      for (let b = 0; b < NB; b++) {
        if (t.starts[b + 1] === t.starts[b]) continue;
        const bx0 = ch.x0 + (b % BLOCKS) * BLOCK, bz0 = ch.z0 + Math.floor(b / BLOCKS) * BLOCK;
        const dx = Math.max(bx0 - x, 0, x - (bx0 + BLOCK)), dz = Math.max(bz0 - z, 0, z - (bz0 + BLOCK));
        if (dx * dx + dz * dz > r2) continue;
        for (let i = t.starts[b]; i < t.starts[b + 1]; i++) {
          const o = i * STRIDE;
          if (d[o + 7] % 1 >= tier.keep) break;
          const ex = d[o] - x, ez = d[o + 2] - z;
          if (ex * ex + ez * ez < r2) {
            const type = d[o + 7] | 0, broad = SPECIES[type].kind === 'broadleaf';
            out.push({ x: d[o], y: d[o + 1], z: d[o + 2], height: d[o + 3], radius: d[o + 3] * halfW[type] * d[o + 4], trunk: d[o + 3] * d[o + 4] * (broad ? 0.02 : 0.0125), kind: broad ? 'broadleaf' : 'conifer', species: SPECIES[type].name });
          }
        }
      }
    });
    return out;
  }

  function rocksNear(x, z, r, out = [], gen = true) {
    out.length = 0;
    if (!maps) return out;
    const r2 = (r + 8) * (r + 8);
    eachChunk(x, z, r + 8, gen, (ch) => {
      const t = ch.rocks, d = t.data;
      for (let b = 0; b < NB; b++) {
        if (t.starts[b + 1] === t.starts[b]) continue;
        const bx0 = ch.x0 + (b % BLOCKS) * BLOCK, bz0 = ch.z0 + Math.floor(b / BLOCKS) * BLOCK;
        const dx = Math.max(bx0 - x, 0, x - (bx0 + BLOCK)), dz = Math.max(bz0 - z, 0, z - (bz0 + BLOCK));
        if (dx * dx + dz * dz > r2) continue;
        for (let i = t.starts[b]; i < t.starts[b + 1]; i++) {
          const o = i * STRIDE;
          const s = d[o + 3], rnd = d[o + 7] % 1, flat = Math.floor(d[o + 6]);
          const sx = d[o + 4] * s, sy = (0.7 + 0.45 * ((rnd * 5.3) % 1)) * (1 - 0.11 * flat) * s, sz = (0.75 + 0.5 * ((rnd * 9.1) % 1)) * s;
          const rad = rockExt.rad * Math.max(sx, sz);
          const ex = d[o] - x, ez = d[o + 2] - z;
          if (hyp2(ex, ez) - rad > r) continue;
          const ground = d[o + 1] + (flat ? 0.12 : 0.28) * s;
          const top = d[o + 1] + rockExt.top * sy;
          out.push({ x: d[o], y: ground, z: d[o + 2], radius: rad, height: Math.max(0.1, top - ground), top, size: s });
        }
      }
    });
    return out;
  }

  function treeRadiusAt(t, y) {
    const u = (y - t.y) / t.height;
    if (u < 0 || u > 1) return 0;
    if (t.kind === 'broadleaf') {
      const q = (u - 0.56) / 0.37;
      const c = q * q < 1 ? t.radius * Math.sqrt(1 - q * q) : 0;
      return Math.max(c, u < 0.62 ? t.trunk : 0);
    }
    if (u < 0.06) return t.trunk;
    return Math.max(t.radius * Math.pow(Math.min(1, (1 - u) / 0.93), 0.9), t.trunk);
  }

  function rockInside(k, x, y, z, pad) {
    const cy = k.y + k.height * 0.4;
    const hr = k.radius + pad, vr = k.height * 0.62 + pad;
    const dx = x - k.x, dy = y - cy, dz = z - k.z;
    return (dx * dx + dz * dz) / (hr * hr) + (dy * dy) / (vr * vr) < 1;
  }

  const qTrees = [], qRocks = [];
  function segmentHit(a, b, pad = 0.3, opts = {}) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-3) return obstacleAt(a.x, a.y, a.z, pad, opts) ? 0 : 1;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    const hl = hyp2(dx, dz) / 2;
    const crown = opts.crown == null ? 0.8 : opts.crown;
    let best = 1;
    const step = Math.min(0.35, 0.5 / len);
    const lx = dx, lz = dz, l2 = lx * lx + lz * lz;
    const scan = (cx, cz, reach, test) => {
      let t0 = 0, t1 = 1;
      if (l2 > 1e-6) {
        const tc = ((cx - a.x) * lx + (cz - a.z) * lz) / l2;
        const px = a.x + lx * tc - cx, pz = a.z + lz * tc - cz;
        const h2 = reach * reach - (px * px + pz * pz);
        if (h2 < 0) return;
        const w = Math.sqrt(h2 / l2);
        t0 = Math.max(0, tc - w); t1 = Math.min(1, tc + w);
      } else if (hyp2(a.x - cx, a.z - cz) > reach) return;
      if (t0 > t1 || t0 >= best) return;
      for (let t = t0; t <= t1 && t < best; t += step) if (test(a.x + dx * t, a.y + dy * t, a.z + dz * t)) { best = t; return; }
    };
    if (opts.trees !== false) {
      treesNear(mx, mz, hl + 12, qTrees);
      for (const tr of qTrees) {
        if (Math.max(a.y, b.y) < tr.y - pad || Math.min(a.y, b.y) > tr.y + tr.height + pad) continue;
        scan(tr.x, tr.z, tr.radius + pad, (x, y, z) => hyp2(x - tr.x, z - tr.z) < Math.max(tr.trunk, treeRadiusAt(tr, y) * crown) + pad);
      }
    }
    if (opts.rocks !== false) {
      rocksNear(mx, mz, hl + 2, qRocks);
      for (const k of qRocks) {
        if (Math.max(a.y, b.y) < k.y - pad || Math.min(a.y, b.y) > k.top + pad) continue;
        scan(k.x, k.z, k.radius + pad, (x, y, z) => rockInside(k, x, y, z, pad));
      }
    }
    return best;
  }

  function obstacleAt(x, y, z, r = 0, opts = {}) {
    const crown = opts.crown == null ? 0.8 : opts.crown;
    let hit = null;
    if (opts.trees !== false) {
      treesNear(x, z, r + 12, qTrees);
      for (const tr of qTrees) {
        const dxz = hyp2(x - tr.x, z - tr.z);
        const trunkHit = dxz < tr.trunk + r && y >= tr.y - r && y <= tr.y + tr.height * 0.98 + r;
        const cr = treeRadiusAt(tr, y) * crown;
        const depth = Math.max(trunkHit ? tr.trunk + r - dxz : -1, cr + r - dxz);
        if (depth > 0 && (!hit || depth > hit.depth)) {
          const inv = dxz > 1e-4 ? 1 / dxz : 0;
          hit = { kind: 'tree', part: trunkHit && dxz < tr.trunk + r ? 'trunk' : 'crown', x: tr.x, y: tr.y, z: tr.z, height: tr.height, radius: tr.radius, top: tr.y + tr.height, dist: dxz, depth, nx: (x - tr.x) * inv, nz: (z - tr.z) * inv, tree: tr };
        }
      }
    }
    if (opts.rocks !== false) {
      rocksNear(x, z, r + 2, qRocks);
      for (const k of qRocks) {
        if (!rockInside(k, x, y, z, r)) continue;
        const dxz = hyp2(x - k.x, z - k.z);
        const depth = k.radius + r - dxz;
        if (!hit || depth > hit.depth) {
          const inv = dxz > 1e-4 ? 1 / dxz : 0;
          hit = { kind: 'rock', part: 'rock', x: k.x, y: k.y, z: k.z, height: k.height, radius: k.radius, top: k.top, dist: dxz, depth, nx: (x - k.x) * inv, nz: (z - k.z) * inv };
        }
      }
    }
    return hit;
  }

  function chunkInfo(x, z) {
    const n = Math.round((half * 2) / CHUNK);
    const ix = Math.floor((x + half) / CHUNK), iz = Math.floor((z + half) / CHUNK);
    const key = iz * n + ix;
    const ch = chunks.get(key) || qcache.get(key);
    if (!ch) return null;
    return { ix, iz, x0: ch.x0, z0: ch.z0, state: ch.state, streamed: chunks.has(key), trees: ch.trees ? ch.trees.count : 0, rocks: ch.rocks ? ch.rocks.count : 0, ledge: ch.ledge || 0, exits: exitSpots.filter((e) => e.x >= ch.x0 - 16 && e.x <= ch.x0 + CHUNK + 16 && e.z >= ch.z0 - 16 && e.z <= ch.z0 + CHUNK + 16).map((e) => e.id) };
  }

  function clearAt(x, z, what) {
    const k = zoneKeep(x, z, zones, what === 'rocks');
    return what === 'cap' ? zoneCap : k;
  }

  function clearings() {
    return zones.map((zn) => ({ id: zn.id, kind: zn.kind, ax: zn.ax, az: zn.az, bx: zn.bx, bz: zn.bz, ra: zn.ra, rb: zn.rb, ramp: zn.ramp, trees: zn.trees, rocks: zn.rocks }));
  }

  function keepClear(key, list) {
    const k = String(key || 'spot');
    const arr = (Array.isArray(list) ? list : list ? [list] : []).filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.z)).map((p) => ({ x: +p.x, z: +p.z, x2: p.x2, z2: p.z2, r: Math.max(0.5, +p.r || 4), ramp: p.ramp, trees: p.trees, rocks: p.rocks, grass: p.grass }));
    if (arr.length) spots.set(k, arr); else spots.delete(k);
    return checkZones(false);
  }

  function siteInfo(x, z, r = 50) {
    const res = { forest: 0, canopy: canopyAt(x, z), boulder: 0, houses: 0, nearestHouse: null, slope: 0, trees: null, nearestTree: null };
    if (!maps) return res;
    for (let j = -r; j <= r; j += 4) {
      for (let i = -r; i <= r; i += 4) {
        if (i * i + j * j > r * r) continue;
        res.forest = Math.max(res.forest, maps.forest(x + i, z + j));
        res.boulder = Math.max(res.boulder, maps.rock(x + i, z + j));
      }
    }
    const sx = terrain.getHeight(x + 5, z) - terrain.getHeight(x - 5, z), sz = terrain.getHeight(x, z + 5) - terrain.getHeight(x, z - 5);
    res.slope = +(Math.atan(Math.hypot(sx, sz) / 10) * 180 / Math.PI).toFixed(1);
    const nc = Math.round((half * 2) / CHUNK);
    const ix = Math.floor((x + half) / CHUNK), iz = Math.floor((z + half) / CHUNK);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const it of houseBuckets.get((iz + dz) * nc + ix + dx) || []) {
          const d = Math.hypot(it[0] - x, it[1] - z) - Math.max(it[2], it[3]) / 2;
          if (d < r) res.houses++;
          if (res.nearestHouse == null || d < res.nearestHouse) res.nearestHouse = +d.toFixed(1);
        }
      }
    }
    const tr = treesNear(x, z, r);
    res.trees = tr.length;
    for (const t of tr) { const d = Math.hypot(t.x - x, t.z - z); if (res.nearestTree == null || d < res.nearestTree) res.nearestTree = +d.toFixed(1); }
    return res;
  }

  function stats() {
    const tris = baseGeos.map((g) => g.index.count / 3);
    const rockTris = rockGeos.map((g) => g.attributes.position.count / 3);
    let drawCalls = 0;
    for (const m of [...meshes.trees, ...meshes.mid, ...meshes.rocks, meshes.imp, meshes.houses, meshes.grass, meshes.socks]) if (m.visible) drawCalls++;
    const near = counts.near.reduce((a, b) => a + b, 0);
    return {
      ready, failed: failed ? String(failed.message || failed) : null, quality: level, chunks: chunks.size,
      near, nearByGeo: counts.near.slice(), rocks: counts.rocks.slice(), impostors: counts.imp,
      mid: counts.mid.reduce((a, b) => a + b, 0), midByGeo: counts.mid.slice(),
      nearTris: counts.near.reduce((a, c, i) => a + c * (level === 0 ? baseGeos[i].userData.lod[0] / 3 : tris[i]), 0) + counts.mid.reduce((a, c, i) => a + c * midGeos[i].index.count / 3, 0),
      rockTris: counts.rocks[0] * rockTris[0] + counts.rocks[1] * rockTris[1],
      impostorTrisMax: counts.imp * 2, houses: counts.houses, houseTris: counts.houses * 14, grass: counts.grass, grassTris: counts.grass * grassTris, grassCells: counts.grassCells, drawCalls, generated: counts.gen, lastGenMs: +counts.genMs.toFixed(2), maxGenMs: +counts.genMax.toFixed(2), shadowTrees: shadowState.count, shadowMs: +shadowState.ms.toFixed(2),
      ledgeRocks: [...chunks.values()].reduce((a, c) => a + (c.ledge || 0), 0), exits: exitSpots.length,
      lighting: lightGLSL === FALLBACK_LIGHT ? 'fallback' : 'terrain'
    };
  }

  function setLayers(o) {
    Object.assign(layers, o || {});
    dataVer++;
    shadowState.dirty = true;
    meshes.imp.visible = meshes.imp.visible && layers.impostors;
    if (!layers.grass) hideGrass();
    impDirty = true;
  }

  function setPhotoShade(lo, hi, min) {
    U.uShade.value.set(lo, hi, min);
  }

  function dispose() {
    disposed = true;
    scene.remove(group);
    for (const s of [...slots.trees, ...slots.mid, ...slots.rocks, slots.imp, slots.houses, slots.grass, slots.socks]) releaseInstanced(s);
    for (const g of [...baseGeos, ...midGeos, ...rockGeos, quadGeo, houseGeo, grassGeo, sockGeo]) g.dispose();
    treeMidMat.dispose();
    for (const m of [treeMat, bakeMat, impMat, rockMat, houseMat, grassMat, sockMat]) m.dispose();
    if (fallbackAtlas) fallbackAtlas.dispose();
    blankAtlas.dispose();
    fallbackBark.dispose();
    for (const t of Object.values(atlasCache)) if (t && t.dispose) t.dispose();
    if (barkTex) barkTex.dispose();
    if (impJob && impJob.target !== slots.imp) releaseInstanced(impJob.target);
    impJob = null;
    if (shadowRT) shadowRT.dispose();
    releaseInstanced(shadowSlot);
    shadowMat.dispose();
    if (rtA) { rtA.dispose(); rtN.dispose(); }
    chunks.clear();
    qcache.clear();
    if (ownRock) for (const t of ownRock) t.dispose();
    grass.cells.clear();
    grass.masks.clear();
  }

  return { group, update, profile, setQuality, tune, setLayers, dispose, stats, canopyAt, treesNear, rocksNear, segmentHit, obstacleAt, clearAt, clearings, keepClear, siteInfo, chunkInfo, setWind, windsocks: () => sockSpots().map(([x, z]) => ({ x, y: terrain.getHeight(x, z), z, top: terrain.getHeight(x, z) + 6 })), setPhotoShade, impostorTargets: () => ({ albedo: rtA, normal: rtN, atlas: U.uAtlas.value, bark: U.uBark.value }), setSeason: debugSeason, setClearings, setBuildings, treeShadow: () => ({ glsl: TREE_SHADOW_GLSL, uniforms: shadowU, count: shadowState.count, ms: +shadowState.ms.toFixed(2) }), seasonState: () => ({ name: seasonName, baked: U.uTileBaked.value.slice(), bareK: U.uBareK.value, atlas: atlasName, snowLine: U.seasonSnowLine.value, snowAmount: U.seasonSnowAmount.value, autumn: U.seasonAutumn.value, green: U.seasonGreen.value }), loaded: loading, get ready() { return ready; } };
}
