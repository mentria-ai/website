import * as THREE from 'three';
import * as LINE_DATA from './lines.js';
import { seasonUniforms, SEASON_GLSL } from './season.js';
import { SHADOW_GLSL, shadowUniforms } from './shadows.js';
import { RIVER_PATH } from './water.js';
import { bcSupported, compressTexture } from './world-tex.js';

const KINDS = ['grass0', 'grass1', 'flower', 'shrub', 'pebble', 'snow', 'leaf'];
const NL = KINDS.length;
const NCLEAR = 8;

const TIERS = [
  {
    win: 256, ws: 0.5,
    grass0: { s: 0.4, out: [6.5, 10], blades: 6, segs: 3, H: 0.27, W: 0.02, R: 0.17 },
    grass1: { s: 0.95, in: [6.5, 10], out: [16, 22], blades: 4, segs: 2, H: 0.3, W: 0.034, R: 0.36 },
    flower: { s: 1.0, out: [8, 12] },
    shrub: { s: 2.0, out: [16, 22] },
    pebble: { s: 0.75, out: [8, 12] },
    snow: { s: 1.5, out: [18, 26] },
    leaf: { s: 0.7, out: [5, 8] }
  },
  {
    win: 512, ws: 0.5,
    grass0: { s: 0.31, out: [8.5, 12.5], blades: 6, segs: 3, H: 0.26, W: 0.019, R: 0.11 },
    grass1: { s: 0.66, in: [8.5, 12.5], out: [32, 46], blades: 3, segs: 1, H: 0.26, W: 0.05, R: 0.3 },
    flower: { s: 0.8, out: [13, 19] },
    shrub: { s: 1.7, out: [24, 32] },
    pebble: { s: 0.7, out: [12, 17] },
    snow: { s: 1.2, out: [30, 40] },
    leaf: { s: 0.5, out: [9, 14] }
  },
  {
    win: 512, ws: 0.5,
    grass0: { s: 0.29, out: [11, 16], blades: 8, segs: 4, H: 0.27, W: 0.017, R: 0.12 },
    grass1: { s: 0.6, in: [11, 16], out: [38, 52], blades: 4, segs: 1, H: 0.27, W: 0.046, R: 0.3 },
    flower: { s: 0.78, out: [17, 25] },
    shrub: { s: 1.6, out: [32, 44] },
    pebble: { s: 0.62, out: [16, 22] },
    snow: { s: 1.2, out: [36, 48] },
    leaf: { s: 0.5, out: [11, 16] }
  }
];

const FLOWER_STEM = [0.05, 0.04, 0.32, 0.1, 0.35, 0.3, 0.38, 0.25, 0.07, 0.16, 0.25, 0.08, 0.18, 0.3, 0.1, 0.07, 0.18, 0.12];
const FLOWER_HEAD = [0.055, 0.03, 0.09, 0.06, 0.045, 0.07, 0.055, 0.035, 0.045, 0.045, 0.045, 0.025, 0.03, 0.03, 0.055, 0.025, 0.035, 0.04];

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
vec2 terrainShade(vec3 wp) {
  return texture2D(shadeMap, (wp.xz - worldOrigin) / worldSize).rg;
}
vec3 terrainLightL(vec3 albedo, vec3 n, vec2 s, float ao, float lam) {
  vec3 sky = skyAmbient * (0.6 + 0.4 * n.y);
  vec3 bounce = groundBounce * (0.55 - 0.45 * n.y);
  float aoW = 0.8 - 0.3 * smoothstep(0.5, 0.9, 1.0 - n.y);
  return albedo * (sunColor * lam * s.r * 0.84 + (sky + bounce) * mix(1.0, s.g, aoW) * ao);
}
vec3 terrainFog(vec3 col, vec3 wp) {
  vec3 toCam = wp - cameraPosition;
  float d = length(toCam);
  vec3 V = toCam / max(d, 0.001);
  float hc = max(cameraPosition.y - fogHeight, 0.0);
  float hp = max(wp.y - fogHeight, 0.0);
  float kH = 0.00045;
  float dh = hp - hc;
  float fall = abs(dh) > 1.0 ? (exp(-kH * hc) - exp(-kH * hp)) / (kH * dh) : exp(-kH * hc);
  vec3 ext = max(exp(-fogDensity * d * fall * vec3(0.8, 1.0, 1.26)), vec3(0.06));
  float glow = pow(max(dot(V, sunDir), 0.0), 6.0);
  vec3 inscat = mix(fogColor, fogColor * 0.65 + sunColor * 0.45, glow * 0.45);
  return col * ext + inscat * (1.0 - ext);
}
`;

const PASS_VS = `
precision highp float;
in vec3 position;
uniform vec4 uRect;
uniform vec4 uView;
out vec2 vXZ;
void main() {
  vec2 xz = uRect.xy + position.xy * uRect.zw;
  vXZ = xz;
  gl_Position = vec4((xz - uView.xy) / uView.zw * 2.0 - 1.0, 0.0, 1.0);
}`;

const WIN_FS = `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uH;
uniform sampler2D uPhoto;
uniform vec4 uSrc;
uniform vec3 uMode;
uniform vec3 uPR;
in vec2 vXZ;
out vec4 o0;
float hAt(ivec2 p) { return texelFetch(uH, clamp(p, ivec2(0), ivec2(int(uSrc.w))), 0).r; }
void main() {
  if (uMode.x > 0.5) { o0 = vec4(-100000.0, 0.0, 0.0, 0.0); return; }
  float n = uSrc.w;
  float st = uMode.y;
  vec2 g = (vXZ - uSrc.xy) / uSrc.z * n;
  vec2 gs = clamp(g / st, vec2(0.0), vec2(n / st - 0.001));
  vec2 i = floor(gs);
  vec2 f = gs - i;
  int s = int(st + 0.5);
  ivec2 a = ivec2(i) * s;
  float ha = hAt(a), hb = hAt(a + ivec2(s, 0)), hc = hAt(a + ivec2(0, s)), hd = hAt(a + ivec2(s, s));
  float h = (f.x + f.y <= 1.0) ? ha + (hb - ha) * f.x + (hc - ha) * f.y : hd + (hc - hd) * (1.0 - f.x) + (hb - hd) * (1.0 - f.y);
  vec2 uv = (vXZ - uPR.xy) / uPR.z;
  vec3 col = textureLod(uPhoto, vec2(uv.x, 1.0 - uv.y), uMode.z).rgb;
  o0 = vec4(h, col);
}`;

const PLACE_HEAD = `
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const PLACE_FS = `
uniform sampler2D uWin;
uniform vec4 uWinR;
uniform sampler2D uShadeMap;
uniform vec2 uWorldO;
uniform float uWorldS;
uniform vec4 uL[${NL}];
uniform float uLY[${NL}];
uniform vec4 uClear[${NCLEAR}];
uniform vec4 uExit[${NCLEAR}];
uniform vec4 uRiv[16];
uniform float uRivN;
uniform vec4 uDens;
uniform vec4 uDens2;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;

uvec4 pcg4(uvec4 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return v;
}
vec4 hash4(vec2 c, float s) {
  return vec4(pcg4(uvec4(uint(int(c.x) + 32768), uint(int(c.y) + 32768), uint(int(s)), 911u))) * (1.0 / 4294967295.0);
}
float vnoise(vec2 p, float s) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash4(i, s).x, b = hash4(i + vec2(1.0, 0.0), s).x, c = hash4(i + vec2(0.0, 1.0), s).x, d = hash4(i + vec2(1.0, 1.0), s).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
vec4 winAt(ivec2 t) { return texelFetch(uWin, clamp(t, ivec2(0), ivec2(int(uWinR.w) - 1)), 0); }
bool sampleWin(vec2 xz, out float h, out vec3 col, out vec3 n, out vec3 ns) {
  vec2 g = (xz - uWinR.xy) / uWinR.z * uWinR.w - 0.5;
  if (g.x < 3.0 || g.y < 3.0 || g.x > uWinR.w - 4.0 || g.y > uWinR.w - 4.0) return false;
  ivec2 i = ivec2(floor(g));
  vec2 f = g - floor(g);
  vec4 a = winAt(i), b = winAt(i + ivec2(1, 0)), c = winAt(i + ivec2(0, 1)), d = winAt(i + ivec2(1, 1));
  float hl = winAt(i + ivec2(-2, 0)).x, hr = winAt(i + ivec2(3, 0)).x, hd = winAt(i + ivec2(0, -2)).x, hu = winAt(i + ivec2(0, 3)).x;
  if (min(min(min(a.x, b.x), min(c.x, d.x)), min(min(hl, hr), min(hd, hu))) < -9000.0) return false;
  h = mix(mix(a.x, b.x, f.x), mix(c.x, d.x, f.x), f.y);
  col = mix(mix(a.yzw, b.yzw, f.x), mix(c.yzw, d.yzw, f.x), f.y);
  float ws = uWinR.z / uWinR.w;
  float dx = mix(b.x - a.x, d.x - c.x, f.y) / ws;
  float dz = mix(c.x - a.x, d.x - b.x, f.x) / ws;
  n = normalize(vec3(-dx, 1.0, -dz));
  ns = normalize(vec3(-(hr - hl) / (5.0 * ws), 1.0, -(hu - hd) / (5.0 * ws)));
  return true;
}
float packCol(vec3 c) {
  vec3 s = floor(sqrt(clamp(c, 0.0, 1.0)) * 255.0 + 0.5);
  return s.r * 65536.0 + s.g * 256.0 + s.b;
}
vec3 groundAlbedo(vec3 photo, float meadow, float forest, float lum, vec3 pc) {
  vec3 L3 = vec3(0.2126, 0.7152, 0.0722);
  vec3 alb = photo;
  float lumP = dot(alb, L3);
  vec3 mf = alb * vec3(1.16, 1.05, 0.68);
  mf *= lumP / max(dot(mf, L3), 1e-4);
  mf = mix(mf, seasonRecolor(alb, vec3(0.3, 0.42, 0.11)), 0.35) * 1.2;
  float fresh = clamp((seasonGreen - 0.75) * 4.0, 0.0, 1.0);
  alb = mix(alb, mf, meadow * (0.75 + 0.25 * fresh));
  float crown = forest * smoothstep(0.14, 0.2, lum) * step(pc.b, pc.r);
  alb = mix(alb, seasonRecolor(alb, vec3(0.14, 0.18, 0.085)) * 0.8, (forest - crown * 0.6) * 0.65);
  float fl = mix(0.03, 0.07, meadow) * (1.0 - forest * 0.6);
  return alb * max(1.0, fl / max(dot(alb, L3), 1e-4));
}
vec3 groundCol(vec3 photo, float meadow, float forest, float lum, vec3 pc) {
#ifdef USE_TG
  return terrainGroundAlbedo(photo, meadow, forest, forest * smoothstep(0.14, 0.2, lum) * step(pc.b, pc.r));
#else
  return groundAlbedo(photo, meadow, forest, lum, pc);
#endif
}
vec3 satClamp(vec3 c, float m) {
  vec3 s = sqrt(max(c, vec3(0.0)));
  float mx = max(s.r, max(s.g, s.b));
  float mn = min(s.r, min(s.g, s.b));
  float sat = (mx - mn) / max(mx, 1e-4);
  if (sat > m) {
    float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
    s = mix(vec3(l), s, m / sat);
  }
  return s * s;
}
float coverAt(vec3 wp, vec3 n, float sunVis, float jit) {
#ifdef USE_TS
  return terrainSnowAt(wp, n, sunVis);
#else
  return seasonSnow(wp, n, sunVis, jit);
#endif
}
float clearing(vec2 xz, out float mown) {
  float k = 1.0;
  mown = 1.0;
  for (int i = 0; i < ${NCLEAR}; i++) {
    vec4 c = uClear[i];
    if (c.z <= 0.0) continue;
    float d = distance(xz, c.xy);
    mown = min(mown, mix(0.6, 1.0, smoothstep(c.z, c.z * 1.4, d)));
    k = min(k, smoothstep(c.w * 0.7, c.w, d));
  }
  return k;
}

void main() {
  ivec2 fc = ivec2(gl_FragCoord.xy);
  int k = -1;
  vec4 L = vec4(0.0);
  float y0 = 0.0;
  for (int i = 0; i < ${NL}; i++) {
    if (float(fc.y) >= uLY[i] && float(fc.y) < uLY[i] + uL[i].z) { k = i; L = uL[i]; y0 = uLY[i]; }
  }
  o0 = vec4(0.0);
  o1 = vec4(0.0);
  if (k < 0 || float(fc.x) >= L.z) return;
  float N = L.z;
  vec2 t = vec2(float(fc.x), float(fc.y) - y0);
  vec2 base = L.xy - floor(N * 0.5);
  vec2 c = base + mod(t - base, N);
  vec4 r = hash4(c, float(k) * 131.0 + 17.0);
  vec4 r2 = hash4(c, float(k) * 131.0 + 71.0);
  vec2 xz = (c + 0.06 + 0.88 * r.xy) * L.w;
  float h;
  vec3 photo, n, ns;
  if (!sampleWin(xz, h, photo, n, ns)) return;
  vec3 wp = vec3(xz.x, h, xz.y);
  vec3 pc = sqrt(max(photo, vec3(0.0)));
  float lum = dot(pc, vec3(0.2126, 0.7152, 0.0722));
  float mx = max(pc.r, max(pc.g, pc.b));
  float mn = min(pc.r, min(pc.g, pc.b));
  float sat = (mx - mn) / (mx + 0.03);
  float veg = smoothstep(-0.005, 0.045, pc.g - max(pc.r, pc.b * 1.04));
  float olive = smoothstep(-0.03, 0.01, pc.g - pc.b) * smoothstep(0.03, 0.12, pc.r - pc.b * 0.9) * (1.0 - smoothstep(0.42, 0.6, lum)) * (1.0 - veg);
  float psnow = smoothstep(0.62, 0.78, lum) * (1.0 - smoothstep(0.1, 0.24, sat));
  float forest = veg * (1.0 - smoothstep(0.2, 0.33, lum));
  float meadow = max(veg - forest, 0.0);
  float rocky = max(1.0 - veg - psnow, 0.0);
#ifdef USE_TG
  float lcT;
  terrainClassify(photo, 0.0, veg, forest, meadow, lcT);
  rocky = max(1.0 - veg - psnow, 0.0);
#endif
  float water = smoothstep(0.015, 0.05, pc.b - pc.r) * smoothstep(-0.02, 0.02, pc.b - pc.g) * (1.0 - veg);
  for (int i = 0; i < 15; i++) {
    if (float(i) + 1.0 >= uRivN) break;
    vec2 a = uRiv[i].xy, b = uRiv[i + 1].xy;
    vec2 ab = b - a;
    float tt = clamp(dot(xz - a, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
    float rd = distance(xz, a + ab * tt);
    float hw = mix(uRiv[i].z, uRiv[i + 1].z, tt);
    water = max(water, 1.0 - smoothstep(hw + 1.5, hw + 4.0, rd));
  }
  float slope = 1.0 - ns.y;
  float slopeL = 1.0 - n.y;
  vec2 sh = texture(uShadeMap, (xz - uWorldO) / uWorldS).rg;
  float jit = (vnoise(xz / 22.0, 5.0) - 0.5) * 1.5 + (vnoise(xz / 4.0, 6.0) - 0.5) * 0.5;
  float snow = clamp(coverAt(wp, ns, sh.r, jit) + psnow, 0.0, 1.0);
  float mown;
  float clr = clearing(xz, mown);
  vec4 w = seasonWeights;
  float alt = h;
  float edge = clamp(forest * (1.0 - forest) * 4.0, 0.0, 1.0) * smoothstep(0.15, 0.3, forest + meadow * 0.2);
  float pale0 = smoothstep(0.26, 0.42, lum) * (1.0 - smoothstep(0.16, 0.36, sat));
  float exitT = 0.0;
  for (int i = 0; i < ${NCLEAR}; i++) {
    vec4 e = uExit[i];
    if (e.z <= 0.0) continue;
    exitT = max(exitT, 1.0 - smoothstep(e.z * 0.55, e.z, distance(xz, e.xy)));
  }
  float rockFace = rocky * (1.0 - veg) * smoothstep(0.08, 0.18, slope) * (1.0 - 0.8 * exitT);
  float grassy = clamp(meadow + olive * 0.75 * (1.0 - rockFace) + forest * 0.7, 0.0, 1.0) * (1.0 - water) * (1.0 - 0.92 * rockFace);
  grassy = max(grassy, exitT * 0.75 * (1.0 - psnow) * (1.0 - smoothstep(0.45, 0.7, slope)));
  float keep = 0.0;
  float scale = 0.0;
  float variant = 0.0;
  vec3 col = vec3(0.0);

  if (k <= 1) {
    float g = grassy * (1.0 - smoothstep(0.42, 0.66, slope)) * (1.0 - smoothstep(0.35, 0.6, slopeL));
    g *= 1.0 - smoothstep(0.55, 0.85, snow);
    g *= mix(0.85, 1.0, vnoise(xz * 0.35, 9.0));
    float lowG = 1.0 - smoothstep(1150.0, 1450.0, alt);
    float thaw = seasonSnowAmount * smoothstep(seasonSnowLine - 2.2 * seasonSnowSoft, seasonSnowLine - 0.5 * seasonSnowSoft, alt + jit * seasonSnowSoft);
    g *= mix(1.0, 1.1 * mix(1.0, 0.4, thaw) , w.w) * mix(1.0, 0.85, w.y);
    keep = g * uDens.x;
    float hm = (0.62 + 0.62 * r.w) * (1.0 - 0.45 * smoothstep(1700.0, 2500.0, alt)) * (1.0 + 0.15 * (1.0 - smoothstep(950.0, 1300.0, alt)));
    hm *= mix(1.0, 0.45, smoothstep(0.1, 0.55, snow));
    hm *= mix(1.0, 0.6, w.z);
    hm *= mix(1.0, 0.8, forest) * (1.0 - 0.5 * rocky) * mix(0.55, 1.45, r2.z);
    hm *= 0.62 + 0.76 * vnoise(xz * 0.14, 8.0);
    float field = smoothstep(0.38, 0.62, vnoise(xz * 0.028, 13.0));
    float fa = vnoise(floor(xz / 90.0), 14.0) * 3.1416;
    float stripe = step(0.5, fract(dot(xz, vec2(cos(fa), sin(fa))) / 20.0));
    hm *= mix(1.0, mix(0.75, 1.5, field) * mix(0.72, 1.0, stripe), lowG * meadow * w.x);
    hm *= mown;
    float floorM = lowG * smoothstep(0.3, 0.6, meadow);
    float capH = mix(0.7, 0.45, floorM);
    float dead = 0.0;
    if (keep < 0.02 && snow > 0.6 && w.z + w.w > 0.3) {
      float near0 = smoothstep(0.08, 0.3, rocky + pale0) + (1.0 - smoothstep(0.85, 0.95, snow));
      keep = 0.11 * clamp(near0, 0.25, 1.0) * smoothstep(0.35, 0.7, vnoise(xz * 0.4, 19.0)) * (1.0 - water) * uDens.x;
      dead = 1.0;
      hm = 0.5 + 0.5 * r.w;
      capH = 0.3;
    }
    scale = min(hm, 3.9) + floor(capH * 100.0) * 4.0;
    variant = dead;
    vec3 gc = seasonGrass(groundCol(photo, meadow, forest, lum, pc), alt, r2.x);
    gc = mix(gc, gc * vec3(0.78, 0.7, 0.55) + vec3(0.03, 0.025, 0.012), smoothstep(0.1, 0.45, snow) * (1.0 - w.y));
    float pv = vnoise(xz * 0.36, 17.0) * 0.7 + vnoise(xz * 1.3, 20.0) * 0.3;
    float ph = vnoise(xz * 0.33, 18.0);
    gc *= 0.7 + 0.6 * pv;
    gc = mix(gc, gc * vec3(1.08, 1.04, 0.86), smoothstep(0.5, 0.85, ph) * 0.65 * (1.0 - w.z));
    gc = mix(gc, gc * vec3(0.94, 1.0, 1.06), smoothstep(0.5, 0.15, ph) * 0.4);
    gc = satClamp(gc, 0.42);
    float dandeG = smoothstep(0.35, 0.6, vnoise(xz * 0.05, 15.0) * 0.7 + vnoise(xz * 0.4, 16.0) * 0.3) * lowG * w.w * meadow;
    gc = mix(gc, seasonRecolor(gc, vec3(0.42, 0.37, 0.07)), dandeG * 0.26);
    float gl = dot(gc, vec3(0.2126, 0.7152, 0.0722));
    gc *= max(1.0, 0.07 / max(gl, 0.001));
    col = gc * (0.88 + 0.24 * r2.y);
  } else if (k == 2) {
    float patchN = vnoise(xz * 0.13, 11.0) * 0.6 + vnoise(xz * 0.55, 12.0) * 0.4;
    float f = meadow * (1.0 - smoothstep(0.32, 0.55, slope)) * (1.0 - smoothstep(0.15, 0.4, snow)) * smoothstep(0.42, 0.78, patchN);
    float edgeSnow = smoothstep(0.0, 0.15, seasonSnow(wp, ns, sh.r, jit + 0.12)) * (1.0 - smoothstep(0.2, 0.4, snow));
    f = max(f, meadow * edgeSnow * w.w * 0.9);
    float dens = max(seasonFlowers, 0.12 * w.y) * 0.62;
    float lowF = 1.0 - smoothstep(1150.0, 1400.0, alt);
    float dande = meadow * smoothstep(0.35, 0.6, vnoise(xz * 0.05, 15.0) * 0.7 + vnoise(xz * 0.4, 16.0) * 0.3) * lowF * w.w;
    f = max(f, dande * 1.6);
    keep = f * dens * uDens.y * clr;
    float low = 1.0 - smoothstep(1200.0, 1500.0, alt);
    float high = smoothstep(1500.0, 1800.0, alt);
    float heath = smoothstep(1650.0, 1800.0, alt) * (1.0 - smoothstep(2250.0, 2450.0, alt));
    float wsum = w.x + w.w + w.y + 0.0001;
    float S = w.x / wsum, P = w.w / wsum, A = w.y / wsum;
    float wt[18];
    wt[0] = S * (0.14 * high + 0.02) + A * 0.15 + P * 0.1 * high;
    wt[1] = P * 0.25 * (0.3 + high);
    wt[2] = S * 0.12 * heath;
    wt[3] = S * 0.05 * high * smoothstep(0.12, 0.3, rocky + olive * 0.5) * smoothstep(1700.0, 1950.0, alt);
    wt[4] = S * (0.1 * high + 0.06 * low);
    wt[5] = S * 0.12 * high;
    wt[6] = S * (0.14 * low + 0.05 * high);
    wt[7] = S * (0.08 * low + 0.14 * high) + A * 0.1;
    wt[8] = P * (0.45 * high + 0.05) + P * edgeSnow * 0.8;
    wt[9] = P * (0.55 * low + 2.5 * dande) + S * 0.06 * low;
    wt[10] = P * 0.14 * low + A * 0.05 * low;
    wt[11] = S * (0.16 * low + 0.08 * high) + P * 0.05 * low;
    wt[12] = S * 0.08 * low;
    wt[13] = S * (0.34 * low + 0.08 * high) + P * 0.08 * low;
    wt[14] = A * 0.7;
    wt[15] = P * 0.2 * high + P * edgeSnow * 0.4;
    wt[16] = S * (0.03 * low + 0.06 * high) + P * 0.08 * low;
    wt[17] = S * 0.1 * high;
    float tot = 0.0;
    for (int i = 0; i < 18; i++) tot += wt[i];
    float sel = fract(vnoise(xz * 0.07, 21.0) * 1.9 + r.w * 0.42) * tot;
    float acc = 0.0;
    variant = 17.0;
    for (int i = 0; i < 18; i++) {
      acc += wt[i];
      if (sel < acc) { variant = float(i); break; }
    }
    if (tot < 0.0001) keep = 0.0;
    scale = 0.8 + 0.4 * r2.x;
    col = seasonGrass(groundCol(photo, meadow, forest, lum, pc), alt, r2.y) * 0.8;
  } else if (k == 3) {
    float cl = smoothstep(0.38, 0.72, vnoise(xz * 0.085, 31.0) * 0.7 + vnoise(xz * 0.3, 32.0) * 0.3);
    float heathZ = smoothstep(1550.0, 1750.0, alt) * (1.0 - smoothstep(2300.0, 2500.0, alt));
    float sv = (edge * 0.55 + meadow * 0.12 * heathZ + forest * 0.18 * smoothstep(0.4, 0.7, forest) + (olive + rocky * veg) * 0.25 * heathZ) * cl;
    sv *= (1.0 - smoothstep(0.5, 0.75, slope)) * (1.0 - water) * (1.0 - psnow);
    sv *= 1.0 - smoothstep(0.3, 0.65, snow);
    keep = sv * uDens.z * clr;
    float sp = r2.x;
    float jun = smoothstep(1300.0, 1600.0, alt) * (0.4 + rocky);
    float bil = 0.6 * (0.3 + forest + edge);
    float ros = heathZ * 1.2;
    float fern = (1.0 - smoothstep(1200.0, 1500.0, alt)) * (0.3 + forest * 1.5);
    float st = jun + bil + ros + fern;
    float s0 = sp * st;
    variant = s0 < jun ? 0.0 : s0 < jun + bil ? 1.0 : s0 < jun + bil + ros ? 2.0 : 3.0;
    scale = (0.42 + 0.5 * r2.y) * (variant == 3.0 ? 0.9 : variant == 1.0 ? 0.7 : 1.0) * mix(1.0, 0.6, smoothstep(0.2, 0.6, snow));
    col = vec3(snow, 0.0, 0.0);
  } else if (k == 4) {
    float cl = vnoise(xz * 0.32, 41.0);
    float pale = smoothstep(0.26, 0.42, lum) * (1.0 - smoothstep(0.16, 0.36, sat));
    float scree = rocky * pale * (1.0 - psnow) * (1.0 - smoothstep(0.55, 0.78, slope)) * (0.3 + 0.7 * cl);
    float path = smoothstep(0.42, 0.6, lum) * (1.0 - smoothstep(0.12, 0.3, sat)) * (1.0 - psnow) * smoothstep(0.05, 0.3, meadow + olive) * 0.45;
    float stones = (meadow + olive + forest) * 0.02 * smoothstep(1400.0, 2000.0, alt) * smoothstep(0.5, 0.8, cl);
    float road = (1.0 - smoothstep(0.03, 0.08, slope)) * (1.0 - smoothstep(1050.0, 1250.0, alt)) * (1.0 - smoothstep(0.15, 0.3, sat));
    float p = (scree + path + stones + rocky * (1.0 - pale) * 0.05) * (1.0 - 0.85 * road) * (1.0 - water * 0.5);
    p *= 1.0 - smoothstep(0.6, 0.95, snow) * 0.8;
    p *= 1.0 - smoothstep(0.3, 0.5, slopeL);
    keep = p * uDens.w * mix(0.35, 1.0, clr);
    float sz = r2.x;
    float big = smoothstep(0.25, 0.75, scree);
    variant = sz < 0.86 ? 0.0 : sz < 0.985 ? 1.0 : 2.0;
    if (variant == 2.0 && big < 0.5) variant = 1.0;
    if (variant >= 1.0 && scree < 0.2) variant = 0.0;
    scale = variant == 0.0 ? 0.025 + 0.1 * r2.y * r2.y : variant == 1.0 ? 0.13 + 0.17 * r2.y : 0.32 + 0.38 * r2.y;
    scale *= mix(1.0, 0.7, smoothstep(0.2, 0.6, path));
    vec3 lime = vec3(0.42, 0.40, 0.36);
    vec3 pt = mix(photo / max(dot(photo, vec3(0.2126, 0.7152, 0.0722)), 0.02) * 0.38, lime, 0.55);
    pt.b = min(pt.b, pt.r * 0.98);
    col = max(pt * (0.8 + 0.4 * r2.z), vec3(0.13));
  } else if (k == 5) {
    float band = smoothstep(0.25, 0.35, snow) * (1.0 - smoothstep(0.75, 0.88, snow));
    float full = smoothstep(0.86, 1.0, snow);
    float pn = vnoise(xz * 0.2, 51.0);
    float s5 = band * 0.75 * smoothstep(0.3, 0.6, pn);
    s5 *= (1.0 - smoothstep(0.55, 0.8, slope)) * (1.0 - water);
    keep = s5 * uDens2.x * step(0.001, seasonSnowAmount + psnow);
    variant = full > 0.5 ? 1.0 : 0.0;
    scale = mix(0.55, 1.6, r2.x) * mix(1.0, 1.6, full);
    col = vec3(0.9);
  } else {
    float cl6 = smoothstep(0.3, 0.7, vnoise(xz * 0.25, 61.0));
    float bnear = 0.0;
    float lnear = 0.0;
    for (int i = 0; i < 6; i++) {
      float a = float(i) * 1.0472 + r.w;
      vec2 o = xz + vec2(cos(a), sin(a)) * (4.0 + 7.0 * float(i % 2));
      vec2 gq = (o - uWinR.xy) / uWinR.z * uWinR.w;
      vec4 tq = winAt(ivec2(gq));
      vec3 cq = sqrt(max(tq.yzw, vec3(0.0)));
      float lq = dot(cq, vec3(0.2126, 0.7152, 0.0722));
      float crown = smoothstep(0.13, 0.17, lq) * (1.0 - smoothstep(0.24, 0.3, lq)) * step(cq.b, cq.r) * smoothstep(-0.01, 0.03, cq.g - cq.b);
      bnear = max(bnear, crown * (1.0 - smoothstep(1250.0, 1350.0, tq.x)));
      lnear = max(lnear, crown * smoothstep(1350.0, 1450.0, tq.x));
    }
    float open = (1.0 - smoothstep(0.5, 0.8, slope)) * (1.0 - water) * (1.0 - smoothstep(0.2, 0.45, snow));
    float A6 = clamp(seasonAutumn * (1.0 - w.z), 0.0, 1.0);
    float litter = max(bnear, lnear * 0.8) * (0.4 + 0.6 * cl6) * A6;
    float ros = (meadow * 0.55 + olive * 0.3) * (1.0 - A6 * 0.7) * (1.0 - w.z) * smoothstep(0.25, 0.6, vnoise(xz * 0.5, 62.0)) * mix(1.0, 1.6, 1.0 - mown);
    float floorL = forest * 0.5 * (1.0 - w.z) * cl6;
    float tot6 = litter + ros + floorL + 0.0001;
    keep = clamp(tot6, 0.0, 1.0) * open * uDens2.y;
    float pick = r2.z * tot6;
    float s6 = r2.x;
    if (pick < litter) {
      if (bnear >= lnear) variant = s6 < 0.4 ? 1.0 : s6 < 0.65 ? 2.0 : s6 < 0.82 ? 3.0 : s6 < 0.92 ? 4.0 : 5.0;
      else variant = s6 < 0.7 ? 0.0 : s6 < 0.85 ? 8.0 : 5.0;
      scale = 0.75 + 0.5 * r2.y;
    } else if (pick < litter + ros) {
      col = seasonGrass(groundCol(photo, meadow, forest, lum, pc), alt, r2.y);
      variant = s6 < 0.34 ? 9.0 : s6 < 0.56 ? 10.0 : s6 < 0.74 ? 11.0 : s6 < 0.88 ? 12.0 : 13.0;
      if (A6 > 0.5 && s6 > 0.6) variant = 7.0;
      scale = (variant == 9.0 ? 1.5 : variant == 11.0 ? 1.8 : variant == 13.0 ? 2.6 : 2.0) * (0.75 + 0.5 * r2.y);
    } else {
      variant = s6 < 0.6 ? 14.0 : 15.0;
      scale = 2.4 * (0.7 + 0.6 * r2.y);
      col = groundCol(photo, meadow, forest, lum, pc) * (variant > 14.5 ? vec3(1.3, 0.95, 0.7) : vec3(1.0));
    }
    if (variant < 8.5) col = photo;
  }
  keep *= 1.0 - water;
  if (r.z >= keep || scale <= 0.0) return;
  o0 = vec4(xz.x, h, xz.y, scale);
  o1 = vec4(packCol(col), variant + r2.w * 0.998, n.x, n.z);
}`;

const COMMON_VS = `
uniform sampler2D uP0;
uniform sampler2D uP1;
uniform vec4 uLay;
uniform vec4 uFade;
uniform vec4 uWind;
uniform vec4 uFocus;
uniform vec4 uFocus2;
uniform float uPx;
uniform vec3 sunDir;
#define sunDirV sunDir
uniform sampler2D shadeMap;
uniform vec2 worldOrigin;
uniform float worldSize;
attribute vec2 iOff;
const vec4 OFF = vec4(2.0, 2.0, 2.0, 1.0);
ivec2 cellTex(vec2 c) {
  vec2 m = mod(c, uLay.z);
  return ivec2(int(m.x + 0.5), int(m.y + uLay.w + 0.5));
}
float layerFade(float d, float r) {
  float o = 1.0;
  float i = 1.0;
  if (uFade.w > 0.0) {
    float b = 0.18 * (uFade.w - uFade.z) + 0.6;
    float D = mix(uFade.z + b, uFade.w, r);
    o = 1.0 - smoothstep(D - b, D, d);
  }
  if (uFade.y > 0.0) {
    float b = 0.18 * (uFade.y - uFade.x) + 0.6;
    float D = mix(uFade.x + b, uFade.y, r);
    i = smoothstep(D - b, D, d);
  }
  return o * i;
}
vec3 unpackCol(float c) {
  vec3 s = vec3(floor(c / 65536.0), mod(floor(c / 256.0), 256.0), mod(c, 256.0)) / 255.0;
  return s * s;
}
bool culled(vec3 p, float rad) {
  vec4 q = projectionMatrix * viewMatrix * vec4(p, 1.0);
  if (q.w < -rad) return true;
  return abs(q.x) > q.w + rad * projectionMatrix[0][0] * 1.2 || abs(q.y) > q.w + rad * projectionMatrix[1][1] * 1.2;
}
vec3 groundN(vec4 p1) {
  return normalize(vec3(p1.z, sqrt(max(1.0 - p1.z * p1.z - p1.w * p1.w, 0.04)), p1.w));
}
float gustAt(vec2 xz) {
  vec2 wd = uWind.xy;
  float tW = uWind.w;
  float a = dot(xz, wd) * 0.32 - tW * 2.4 + sin(dot(xz, vec2(-wd.y, wd.x)) * 0.09 + tW * 0.31) * 1.8;
  float b = dot(xz, wd) * 0.071 - tW * 0.9 + sin(xz.x * 0.013 + xz.y * 0.017) * 2.0;
  return clamp(0.5 + 0.32 * sin(a) + 0.28 * sin(b), 0.0, 1.0);
}
float pressAt(vec3 p, out vec2 dir) {
  vec2 d1 = p.xz - uFocus.xz;
  float l1 = length(d1);
  float a1 = uFocus.w * (1.0 - smoothstep(0.2, 0.95, l1)) * (1.0 - smoothstep(1.5, 3.0, abs(p.y - uFocus.y)));
  vec2 d2 = p.xz - uFocus2.xy;
  float l2 = length(d2);
  float a2 = uFocus2.w > 0.0 ? uFocus2.w * (1.0 - smoothstep(uFocus2.z * 0.45, uFocus2.z, l2)) : 0.0;
  dir = a1 >= a2 ? d1 / max(l1, 0.05) : d2 / max(l2, 0.05);
  return max(a1, a2);
}
`;

const BLADE_VS = `
uniform vec4 uBlade;
attribute vec4 aBlade;
attribute vec2 aT;
varying vec3 vW;
varying vec3 vN;
varying vec3 vGN;
varying vec3 vCol;
varying vec2 vS;
varying float vT;
varying vec2 vTS;
void main() {
  vec2 c = uLay.xy + iOff;
  ivec2 tc = cellTex(c);
  vec4 p0 = texelFetch(uP0, tc, 0);
  if (p0.w <= 0.0) { gl_Position = OFF; return; }
  vec4 p1 = texelFetch(uP1, tc, 0);
  float rnd = fract(p1.y);
  float dead = floor(p1.y);
  vec3 base = p0.xyz;
  float d = distance(cameraPosition, base);
  float capH = floor(p0.w / 4.0) / 100.0;
  float s = mod(p0.w, 4.0) * layerFade(d, rnd);
  float H = uBlade.x * s;
  if (s < 0.04 || (dead > 0.5 && aBlade.w < 0.55) || culled(base + vec3(0.0, H * 0.5, 0.0), H + uBlade.z)) { gl_Position = OFF; return; }
  vec3 gn = groundN(p1);
  float rot = rnd * 6.2832;
  float cr = cos(rot), sr = sin(rot);
  float spread = uBlade.z * (0.7 + 0.3 * min(s, 1.4));
  vec2 o = vec2(cr * aBlade.x - sr * aBlade.y, sr * aBlade.x + cr * aBlade.y) * spread;
  vec3 root = base + vec3(o.x, -(gn.x * o.x + gn.z * o.y) / gn.y - 0.02, o.y);
  vec3 up = normalize(mix(gn, vec3(0.0, 1.0, 0.0), 0.7));
  float ang = aBlade.z + rot;
  vec3 side = vec3(cos(ang), 0.0, sin(ang));
  vec3 face = normalize(cross(side, up) + vec3(0.0, 1e-5, 0.0));
  float br = aBlade.w;
  float h = H * (0.5 + 0.75 * br);
  float seedP = 0.07 + 0.07 * seasonWeights.y + 0.03 * seasonWeights.x + 0.22 * smoothstep(0.9, 1.7, s) * (seasonWeights.x + seasonWeights.y);
  float seed = step(1.0 - seedP, fract(br * 23.17 + rnd * 3.1)) * (1.0 - seasonWeights.z);
  seed = max(seed, dead);
  h *= 1.0 + 0.5 * seed;
  float cap = capH > 0.05 ? capH : 0.7;
  float k0 = 0.6 * cap;
  h = h < k0 ? h : k0 + (cap - k0) * (1.0 - exp(-(h - k0) / (cap - k0)));
  float gust = gustAt(root.xz);
  float tW = uWind.w;
  float flutter = sin(tW * 6.3 + br * 37.0 + root.x * 1.7 + root.z * 1.3) * 0.06 + sin(tW * 10.7 + br * 17.0) * 0.03;
  float leanS = 0.16 + 0.42 * fract(br * 7.31) + uBlade.w * 8.0;
  vec3 bend = face * leanS + vec3(uWind.x, 0.0, uWind.y) * uWind.z * (0.05 + 0.3 * gust) + side * flutter * uWind.z;
  vec2 pd;
  float pr = pressAt(root, pd);
  bend += vec3(pd.x, 0.0, pd.y) * pr * 1.6;
  h *= 1.0 - 0.4 * pr;
  float t = aT.x;
  float lb = length(bend);
  float upk = 1.0 / sqrt(1.0 + lb * lb * 0.9);
  vec3 spine = root + up * (h * t * upk) + bend * (h * t * t);
  vec3 tang = normalize(up * upk + bend * (2.0 * t));
  float w = uBlade.y * (0.65 + 0.7 * fract(br * 13.1)) * min(s * 1.2, 1.3);
  w = min(w, uBlade.w) * mix(1.0, 0.6, dead);
  w = max(w, d * uPx * 1.25);
  float wt = w * (1.0 - t * t * 0.35) * (t > 0.999 ? 0.0 : 1.0) * mix(1.0, 0.25, smoothstep(0.75, 1.0, t));
  wt = mix(wt, w * (t < 0.6 ? 0.3 : 0.95) * (t > 0.999 ? 0.0 : 1.0), seed);
  vec3 p = spine + side * (aT.y * 0.5 * wt);
  vec3 nb = normalize(cross(side, tang) + vec3(0.0, 1e-5, 0.0));
  vN = normalize(nb + side * (aT.y * 0.55));
  vGN = gn;
  vW = p;
  vT = t;
  vec3 bc = unpackCol(p1.x) * (0.76 + 0.48 * br) * (0.9 + 0.2 * fract(rnd * 17.3));
  float bl = dot(bc, vec3(0.2126, 0.7152, 0.0722));
  bc = mix(bc, bc * vec3(1.1, 1.05, 0.86), step(0.8, fract(br * 5.31)) * 0.75);
  bc = mix(bc, vec3(bl) * vec3(1.2, 1.04, 0.72), step(0.94, fract(br * 11.7 + rnd)) * 0.7);
  vec3 seedC = mix(vec3(1.3, 1.08, 0.72), vec3(1.1, 0.9, 0.92), step(0.6, fract(rnd * 7.7 + br)));
  bc = mix(bc, vec3(max(bl, 0.08)) * seedC, seed * 0.8);
  bc = mix(bc, vec3(0.2, 0.15, 0.075) * (0.8 + 0.4 * br), dead);
  vCol = bc;
  vS = texture2D(shadeMap, (root.xz - worldOrigin) / worldSize).rg;
  vS.r *= sunShadow(p, 1.0);
  vec3 Vv = normalize(p - cameraPosition);
  float trv = pow(max(dot(Vv, sunDirV), 0.0), 3.0);
  float spv = pow(max(dot(reflect(Vv, nb), sunDirV), max(dot(reflect(Vv, -nb), sunDirV), 0.0)), 14.0);
  vTS = vec2(trv, spv);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const BLADE_FS = `
varying vec3 vW;
varying vec3 vN;
varying vec3 vGN;
varying vec3 vCol;
varying vec2 vS;
varying float vT;
varying vec2 vTS;
void main() {
#ifdef SHADE_GROUND
  vec2 sh = terrainShadeGround(vW);
#else
  vec2 sh = vS;
#endif
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 nl = normalize(mix(n, vGN, 0.55));
  float lam = clamp((dot(nl, sunDir) + 0.3) / 1.3, 0.0, 1.0);
  float ao = mix(0.38, 1.0, smoothstep(0.0, 0.8, vT));
  vec3 alb = vCol * mix(0.68, 1.3, vT * vT * (3.0 - 2.0 * vT));
  alb = mix(alb, alb * vec3(1.08, 1.06, 0.96) + vec3(0.016, 0.015, 0.008), vT * vT * 0.7);
  float fr = seasonFrost * (0.35 + 0.65 * (1.0 - sh.r)) * smoothstep(0.3, 1.0, vT);
  alb = mix(alb, vec3(0.6, 0.64, 0.7), fr * 0.6);
  alb *= 1.0 - seasonWetness * 0.18;
  vec3 col = terrainLightL(alb, nl, sh, ao, lam);
  float shadeK = 1.0 - smoothstep(0.08, 0.4, sh.r);
  vec3 shadeC = alb * skyAmbient * mix(0.6, 1.0, vT) * mix(1.0, sh.g, 0.3) + skyAmbient * vec3(0.016, 0.027, 0.008);
  col = mix(col, max(col, shadeC), shadeK);
  col += alb * sunColor * vTS.x * (0.2 + 0.8 * vT) * 0.6 * sh.r;
  col += sunColor * vTS.y * 0.05 * vT * sh.r * (1.0 + seasonWetness * 0.5);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const CARD_VS = `
uniform vec4 uCard;
uniform vec4 uAtlasGrid;
uniform float uStem[18];
uniform float uHead[18];
attribute vec4 aC;
varying vec3 vW;
varying vec3 vN;
varying vec3 vCol;
varying vec2 vS;
varying vec2 vUv;
varying float vT;
varying float vPart;
vec2 tileUv(float tile, vec2 l) {
  float cols = uAtlasGrid.x, rows = uAtlasGrid.y;
  float col = mod(tile, cols);
  float row = floor(tile / cols);
  return vec2((col + l.x) / cols, 1.0 - (row + 1.0 - l.y) / rows);
}
float seasonRow(float r) {
  vec4 w = seasonWeights;
  return r < w.x ? 0.0 : r < w.x + w.y ? 1.0 : r < w.x + w.y + w.z ? 2.0 : 3.0;
}
void main() {
  vec2 c = uLay.xy + iOff;
  ivec2 tc = cellTex(c);
  vec4 p0 = texelFetch(uP0, tc, 0);
  if (p0.w <= 0.0) { gl_Position = OFF; return; }
  vec4 p1 = texelFetch(uP1, tc, 0);
  float var = floor(p1.y);
  float rnd = fract(p1.y);
  vec3 base = p0.xyz;
  float d = distance(cameraPosition, base);
  float f = layerFade(d, rnd);
  float s = p0.w * f;
  vec3 gn = groundN(p1);
  vec3 up = normalize(mix(gn, vec3(0.0, 1.0, 0.0), 0.8));
  float rot = rnd * 6.2832;
  vec3 dx = vec3(cos(rot), 0.0, sin(rot));
  vec3 p;
  vec3 nrm = up;
  float gust = gustAt(base.xz);
  float tW = uWind.w;
  vec3 wv = vec3(uWind.x, 0.0, uWind.y) * uWind.z;
  vec2 pd;
  float pr = pressAt(base, pd);
  vCol = unpackCol(p1.x);
  vPart = aC.z;
#if KIND == 2
  int si = int(var + 0.5);
  float fi = aC.w;
  float fr = fract(rnd * (3.7 + fi * 5.1));
  if (fi > 2.5 && fr > 0.55) { gl_Position = OFF; return; }
  float fa = rnd * 6.2832 + fi * 2.4;
  base += (vec3(cos(fa), 0.0, sin(fa)) * (fi > 0.5 ? 0.06 + 0.2 * fr : 0.0)) * min(s, 1.2);
  float la = fract(rnd * 9.7 + fi * 0.61) * 6.2832;
  up = normalize(up + vec3(cos(la), 0.0, sin(la)) * (0.09 + 0.27 * fract(rnd * 4.1 + fi * 0.29)));
  float stemH = uStem[si] * s * (0.6 + 0.8 * fract(rnd * 2.3 + fi * 0.37)) * (1.0 - 0.6 * pr);
  float nf = smoothstep(1.2, 3.0, d);
  stemH *= nf;
  float hs = uHead[si] * s * (0.85 + 0.3 * fr) * uCard.x * nf;
  if (f < 0.03 || s < 0.05 || culled(base + up * stemH, stemH + hs + 0.3)) { gl_Position = OFF; return; }
  if (aC.z < 0.5 && d > 9.0) { gl_Position = OFF; return; }
  float sw = stemH * (0.05 + 0.2 * gust) + 0.012 * sin(tW * 3.1 + rnd * 40.0) * stemH / 0.2;
  vec3 sway = wv * sw + vec3(pd.x, 0.0, pd.y) * pr * stemH * 0.8;
  vec3 headC = base + up * stemH + sway;
  if (aC.z < 0.5) {
    float t = aC.y;
    vec3 sp = base + up * stemH * t + sway * t * t;
    vec3 toCam = normalize(cameraPosition - sp);
    vec3 side = normalize(cross(up, toCam) + vec3(1e-4, 0.0, 1e-4));
    float w = max(0.005 * s, d * uPx * 0.9);
    p = sp + side * aC.x * w;
    nrm = normalize(cross(side, up) + vec3(0.0, 1e-5, 0.0));
    vUv = vec2(-1.0);
    vT = t * 0.8;
    vCol = vCol * 0.85;
  } else {
    vec3 cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float hsz = max(hs, d * uPx * 2.6);
    float spin = (rnd - 0.5) * 0.25;
    vec2 q = vec2(cos(spin) * aC.x - sin(spin) * (aC.y - 0.5), sin(spin) * aC.x + cos(spin) * (aC.y - 0.5));
    p = headC + (cr * q.x + cu * q.y) * hsz;
    nrm = normalize(mix(up, -normalize(headC - cameraPosition), 0.5));
    vUv = tileUv(var, vec2(aC.x + 0.5, aC.y));
    vT = 1.0;
    vCol = vec3((1.0 - step(0.1, abs(var - 2.0))) * 0.28 + (1.0 - step(0.1, abs(var - 12.0))) * 0.25, 0.0, 0.0);
  }
#elif KIND == 3
  float sz = s * uCard.x;
  if (f < 0.03 || sz < 0.06 || culled(base + up * sz * 0.4, sz)) { gl_Position = OFF; return; }
  float row = seasonRow(fract(rnd * 13.7));
  float tile = row * uAtlasGrid.x + var;
  if (aC.z < 2.5) {
    float a = rot + aC.z * 1.0472;
    vec3 dirA = vec3(cos(a), 0.0, sin(a));
    float yy = aC.y * sz * 0.85;
    vec3 sway = (wv * (0.02 + 0.08 * gust) + vec3(pd.x, 0.0, pd.y) * pr * 0.3) * aC.y * aC.y * sz;
    p = base + dirA * (aC.x * sz) + up * (yy - 0.04 * sz) + sway;
    nrm = normalize(dirA * aC.x * 1.6 + up * (aC.y * 1.2 - 0.15) + normalize(cameraPosition - base) * 0.35);
    vT = aC.y;
  } else {
    vec3 dz = vec3(-dx.z, 0.0, dx.x);
    p = base + up * sz * 0.5 + (dx * aC.x + dz * (aC.y - 0.5)) * sz * 0.85;
    nrm = up;
    vT = 0.9;
  }
  vUv = aC.z < 2.5 ? tileUv(tile, vec2(aC.x + 0.5, aC.y)) : tileUv(tile, vec2(0.2 + 0.6 * (aC.x + 0.5), 0.38 + 0.5 * aC.y));
#else
  float sz = s * uCard.x * (0.75 + 0.5 * fract(rnd * 5.7));
  if (f < 0.03 || sz < 0.01 || culled(base, sz)) { gl_Position = OFF; return; }
  vec3 tx = normalize(dx - gn * dot(dx, gn));
  vec3 tz = cross(gn, tx);
  float curl = (aC.x * aC.x + (aC.y - 0.5) * (aC.y - 0.5)) * 0.25 * sz * fract(rnd * 3.3);
  p = base + (tx * aC.x + tz * (aC.y - 0.5)) * sz + gn * (0.012 + curl + step(8.5, var) * 0.035);
  nrm = gn;
  vUv = tileUv(var, vec2(aC.x + 0.5, aC.y));
  vT = 1.0;
  vPart = var > 8.5 ? 3.0 : 2.0;
#endif
  vN = nrm;
  vW = p;
  vS = texture2D(shadeMap, (base.xz - worldOrigin) / worldSize).rg;
  vS.r *= sunShadow(p, 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const CARD_FS = `
uniform sampler2D uAtlas;
uniform float uFrame;
uniform float uJit;
uniform vec4 uAtlasGrid;
varying vec3 vW;
varying vec3 vN;
varying vec3 vCol;
varying vec2 vS;
varying vec2 vUv;
varying float vT;
varying float vPart;
void main() {
#ifdef SHADE_GROUND
  vec2 sh = terrainShadeGround(vW);
#else
  vec2 sh = vS;
#endif
  vec3 n = normalize(vN);
#if KIND != 3
  if (!gl_FrontFacing) n = -n;
#endif
  vec3 alb;
  float a = 1.0;
  if (vUv.x < -0.5) {
    alb = vCol;
  } else {
    vec4 tx = texture2D(uAtlas, vUv);
    a = tx.a;
    alb = tx.rgb / max(tx.a, 0.004);
    vec2 sz = uAtlasGrid.zw;
    float lodS = max(length(fwidth(vUv * sz)), 1.0);
    a = clamp(a * (1.0 + 0.22 * log2(lodS)), 0.0, 1.0);
#if KIND == 3
    if (vPart > 2.5) {
      vec2 lt = fract(vUv * uAtlasGrid.xy);
      vec2 q = (lt - vec2(0.5, 0.63)) / vec2(0.3, 0.25);
      a *= 1.0 - smoothstep(0.35, 0.95, length(q) + (tx.g / max(tx.a, 0.004) - 0.25) * 0.6);
      alb = min(alb * 2.3, vec3(1.0));
    }
#endif
  }
  vec2 fp = gl_FragCoord.xy + 5.588238 * mod(uFrame, 64.0);
  float ign = fract(52.9829189 * fract(dot(fp, vec2(0.06711056, 0.00583715))));
  if (a < 0.5 + (ign - 0.5) * 0.35 * uJit) discard;
#if KIND == 2
  if (vUv.x > -0.5) alb = mix(vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), alb, 1.0 - vCol.r);
#endif
#if KIND == 3
  alb *= mix(0.74, 1.04, smoothstep(0.0, 0.85, vT));
  float snc = sqrt(vCol.r) * smoothstep(0.45, 0.9, n.y) * smoothstep(0.35, 0.8, vT);
  alb = mix(alb, seasonSnowAlbedo(0.5), clamp(snc, 0.0, 1.0) * 0.85);
#endif
#if KIND == 6
  alb *= 1.0 - seasonWetness * 0.25;
  if (vPart > 2.5) {
    float lt = dot(alb, vec3(0.2126, 0.7152, 0.0722));
    float lg = dot(vCol, vec3(0.2126, 0.7152, 0.0722));
    alb = mix(alb / max(lt, 0.005) * lg * 0.92, vCol * 0.92, 0.45);
  }
#endif
  vec3 V = normalize(vW - cameraPosition);
  float lam = clamp((dot(n, sunDir) + 0.25) / 1.25, 0.0, 1.0);
  float ao = mix(0.55, 1.0, vT);
  vec3 col = terrainLightL(alb, normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.35)), sh, ao, lam);
  float shadeK = 1.0 - smoothstep(0.08, 0.4, sh.r);
  vec3 shadeC = alb * skyAmbient * mix(0.6, 1.0, vT) * mix(1.0, sh.g, 0.3) + skyAmbient * vec3(0.016, 0.027, 0.008);
  col = mix(col, max(col, shadeC), shadeK);
  float tr = pow(max(dot(V, sunDir), 0.0), 4.0);
  col += alb * sunColor * tr * 0.35 * sh.r * step(0.5, vPart);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const ROCK_VS = `
uniform vec4 uRock;
varying vec3 vW;
varying vec3 vN;
varying vec3 vO;
varying vec3 vCol;
varying vec2 vS;
varying float vSnow;
varying float vY;
void main() {
  vec2 c = uLay.xy + iOff;
  ivec2 tc = cellTex(c);
  vec4 p0 = texelFetch(uP0, tc, 0);
  if (p0.w <= 0.0) { gl_Position = OFF; return; }
  vec4 p1 = texelFetch(uP1, tc, 0);
  float rnd = fract(p1.y);
  vec3 base = p0.xyz;
  float d = distance(cameraPosition, base);
  float f = layerFade(d, rnd);
  float sz = p0.w * mix(0.25, 1.0, f);
  if (f < 0.03 || culled(base, sz * 1.3)) { gl_Position = OFF; return; }
  sz *= smoothstep(0.03, 0.35, f);
  vec3 gn = groundN(p1);
  float rot = rnd * 6.2832;
  vec3 dx = vec3(cos(rot), 0.0, sin(rot));
  vec3 tx = normalize(dx - gn * dot(dx, gn));
  vec3 tz = cross(tx, gn);
  vec3 sc = vec3(0.75 + 0.5 * fract(rnd * 7.1), 0.42 + 0.35 * fract(rnd * 3.9), 0.75 + 0.5 * fract(rnd * 5.3)) * sz;
  vec3 lp = position * sc;
  vec3 up2 = normalize(mix(gn, vec3(0.0, 1.0, 0.0), 0.3));
  vec3 p = base + tx * lp.x + up2 * (lp.y - sc.y * 0.28) + tz * lp.z;
  vec3 ln = normalize(mix(normal, normalize(position), 0.4)) / sc;
  vec3 wn = normalize(tx * ln.x + up2 * ln.y + tz * ln.z);
  vN = wn;
  vO = position * 1.7 + rnd * 9.0;
  vW = p;
  vY = position.y;
  vCol = unpackCol(p1.x);
  vS = texture2D(shadeMap, (base.xz - worldOrigin) / worldSize).rg;
  vSnow = seasonSnow(p, vec3(0.0, 1.0, 0.0), vS.r, 0.0);
  vS.r *= sunShadow(p, 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const ROCK_FS = `
uniform sampler2D uRockC;
uniform vec4 uRock;
varying vec3 vW;
varying vec3 vN;
varying vec3 vO;
varying vec3 vCol;
varying vec2 vS;
varying float vSnow;
varying float vY;
void main() {
#ifdef SHADE_GROUND
  vec2 sh = terrainShadeGround(vW);
#else
  vec2 sh = vS;
#endif
  vec3 n = normalize(vN);
  vec3 w = pow(abs(n), vec3(4.0));
  w /= w.x + w.y + w.z;
  float k = uRock.x;
  vec3 tx = texture2D(uRockC, vO.zy * k).rgb * w.x + texture2D(uRockC, vO.xz * k).rgb * w.y + texture2D(uRockC, vO.xy * k).rgb * w.z;
  vec3 t = tx * (1.0 / 0.214);
  float tl = dot(t, vec3(0.2126, 0.7152, 0.0722));
  vec3 alb = vCol * mix(vec3(tl), t, 0.35);
  alb = max(alb, vec3(0.12));
  float ao = mix(0.45, 1.0, smoothstep(-0.35, 0.45, vY));
  float sn = smoothstep(0.25, 0.75, vSnow) * smoothstep(0.2, 0.75, n.y);
  alb = mix(alb, vec3(0.88, 0.9, 0.93), sn);
  alb *= 1.0 - seasonWetness * 0.2 * (1.0 - sn);
  float lam = max(dot(n, sunDir), 0.0);
  vec3 col = terrainLightL(alb, n, sh, ao, lam);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const MOUND_VS = `
uniform vec4 uMound;
varying vec3 vW;
varying vec3 vN;
varying vec2 vS;
varying float vR;
varying float vE;
void main() {
  vec2 c = uLay.xy + iOff;
  ivec2 tc = cellTex(c);
  vec4 p0 = texelFetch(uP0, tc, 0);
  if (p0.w <= 0.0) { gl_Position = OFF; return; }
  vec4 p1 = texelFetch(uP1, tc, 0);
  float rnd = fract(p1.y);
  float var = floor(p1.y);
  vec3 base = p0.xyz;
  float d = distance(cameraPosition, base);
  float f = layerFade(d, rnd);
  float sz = p0.w * uMound.x;
  if (f < 0.03 || culled(base, sz * 1.6)) { gl_Position = OFF; return; }
  vec3 gn = groundN(p1);
  float rot = rnd * 6.2832;
  vec3 dx = vec3(cos(rot), 0.0, sin(rot));
  vec3 tx = normalize(dx - gn * dot(dx, gn));
  vec3 tz = cross(tx, gn);
  float ripple = 0.0;
  vec3 sc = vec3(sz * (0.9 + 0.6 * fract(rnd * 7.1)) * mix(1.0, 1.8, ripple), sz * (0.05 + 0.1 * fract(rnd * 3.9)) * mix(1.0, 0.45, ripple) * smoothstep(0.03, 0.4, f), sz * (0.55 + 0.4 * fract(rnd * 5.3)) * mix(1.0, 0.5, ripple));
  vec3 lp = position * sc;
  vec3 p = base + tx * lp.x + gn * (lp.y - 0.025) + tz * lp.z;
  vec3 ln = normal / max(sc, vec3(0.001));
  vN = normalize(tx * ln.x + gn * ln.y + tz * ln.z);
  vW = p;
  vR = length(position.xz);
  vE = position.y;
  vS = texture2D(shadeMap, (base.xz - worldOrigin) / worldSize).rg;
  vS.r *= sunShadow(p, 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const MOUND_FS = `
varying vec3 vW;
varying vec3 vN;
varying vec2 vS;
varying float vR;
varying float vE;
void main() {
#ifdef SHADE_GROUND
  vec2 sh = terrainShadeGround(vW);
#else
  vec2 sh = vS;
#endif
  vec3 n = normalize(vN);
  vec3 alb = seasonSnowAlbedo(fract(vW.x * 0.37 + vW.z * 0.23));
  float lam = max(dot(n, sunDir), 0.0);
  float ao = mix(0.78, 1.0, smoothstep(-0.05, 0.4, vE));
  vec3 col = alb * (sunColor * lam * sh.r * 0.84 + skyAmbient * mix(1.0, sh.g, 0.6) * (0.8 + 0.2 * n.y) * ao);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildBlades(blades, segs, seed) {
  const rng = makeRng(seed);
  const rows = segs + 1;
  const nv = blades * rows * 2;
  const aBlade = new Float32Array(nv * 4);
  const aT = new Float32Array(nv * 2);
  const pos = new Float32Array(nv * 3);
  const idx = [];
  let v = 0;
  for (let b = 0; b < blades; b++) {
    const r = b === 0 ? 0 : Math.sqrt(rng()) * 1.0;
    const a = rng() * Math.PI * 2;
    const ox = Math.cos(a) * r, oz = Math.sin(a) * r;
    const ang = b === 0 ? rng() * Math.PI * 2 : a - Math.PI / 2 + (rng() - 0.5) * 0.6;
    const br = rng();
    const start = v;
    for (let k = 0; k < rows; k++) {
      const t = k / segs;
      for (const side of [-1, 1]) {
        aBlade.set([ox, oz, ang, br], v * 4);
        aT.set([t, side], v * 2);
        v++;
      }
    }
    for (let k = 0; k < segs; k++) {
      const i0 = start + k * 2;
      idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aBlade', new THREE.BufferAttribute(aBlade, 4));
  g.setAttribute('aT', new THREE.BufferAttribute(aT, 2));
  g.setIndex(idx);
  return g;
}

function buildFlowerGeo() {
  const aC = [];
  const idx = [];
  for (let f = 0; f < 5; f++) {
    const b = aC.length / 4;
    for (let k = 0; k <= 2; k++) for (const x of [-0.5, 0.5]) aC.push(x, k / 2, 0, f);
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4, b + 3, b + 5, b + 4);
    const h = b + 6;
    for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) aC.push(x, y, 1, f);
    idx.push(h, h + 1, h + 2, h, h + 2, h + 3);
  }
  return cardGeo(aC, idx);
}

function buildShrubGeo() {
  const aC = [];
  const idx = [];
  for (let q = 0; q < 4; q++) {
    const b = q * 4;
    for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) aC.push(x, y, q, 0);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return cardGeo(aC, idx);
}

function buildLeafGeo() {
  const aC = [];
  for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) aC.push(x, y, 2, 0);
  return cardGeo(aC, [0, 1, 2, 0, 2, 3]);
}

function cardGeo(aC, idx) {
  const n = aC.length / 4;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(aC), 4));
  g.setIndex(idx);
  return g;
}

function buildPebbleGeo(seed) {
  const rng = makeRng(seed);
  const t = (1 + Math.sqrt(5)) / 2;
  const vs = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => {
    const l = Math.hypot(v[0], v[1], v[2]);
    const k = (0.72 + rng() * 0.45) / l;
    return [v[0] * k, v[1] * k, v[2] * k];
  });
  const faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const pos = [];
  const nor = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (const f of faces) {
    a.fromArray(vs[f[0]]); b.fromArray(vs[f[1]]); c.fromArray(vs[f[2]]);
    e1.subVectors(b, a); e2.subVectors(c, a);
    const nn = e1.cross(e2).normalize();
    for (const p of [a, b, c]) { pos.push(p.x, p.y, p.z); nor.push(nn.x, nn.y, nn.z); }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  return g;
}

function buildMoundGeo(seed) {
  const rng = makeRng(seed);
  const rings = [0, 0.3, 0.58, 0.82, 1.0, 1.12];
  const seg = 12;
  const pos = [];
  const jit = [];
  for (let s = 0; s < seg; s++) jit.push(0.85 + rng() * 0.3);
  pos.push(0, 1, 0);
  for (let r = 1; r < rings.length; r++) {
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const rr = rings[r] * jit[s];
      const y = rings[r] <= 1 ? Math.pow(1 - rings[r] * rings[r], 1.25) * (0.92 + 0.16 * rng()) : -0.2;
      pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
    }
  }
  const idx = [];
  for (let s = 0; s < seg; s++) idx.push(0, 1 + ((s + 1) % seg), 1 + s);
  for (let r = 1; r < rings.length - 1; r++) {
    const o0 = 1 + (r - 1) * seg, o1 = 1 + r * seg;
    for (let s = 0; s < seg; s++) {
      const s1 = (s + 1) % seg;
      idx.push(o0 + s, o0 + s1, o1 + s, o0 + s1, o1 + s1, o1 + s);
    }
  }
  const tmp = new THREE.BufferGeometry();
  tmp.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  tmp.setIndex(idx);
  tmp.computeVertexNormals();
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', tmp.attributes.position);
  g.setAttribute('normal', tmp.attributes.normal);
  g.setIndex(idx);
  return g;
}

function canvas2d(w, h) {
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(w, h);
  cv.width = w;
  cv.height = h;
  return cv;
}

function petalRing(g, cx, cy, n, len, wid, color, rot = 0, tilt = 1) {
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    g.save();
    g.translate(cx, cy);
    g.scale(1, tilt);
    g.rotate(a);
    const gr = g.createLinearGradient(0, 0, len, 0);
    gr.addColorStop(0, color[0]);
    gr.addColorStop(1, color[1]);
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(len * 0.5, 0, len * 0.5, wid * 0.5, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

function dot(g, x, y, r, c) {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

function drawFlower(g, i, x0, y0, T, rng) {
  const cx = x0 + T / 2, cy = y0 + T / 2, R = T * 0.42;
  switch (i) {
    case 0: {
      g.fillStyle = '#16307e';
      g.beginPath(); g.ellipse(cx, cy + R * 0.25, R * 0.42, R * 0.6, 0, 0, Math.PI * 2); g.fill();
      petalRing(g, cx, cy - R * 0.1, 5, R * 0.62, R * 0.5, ['#14287a', '#2f58d8'], 0.3, 0.7);
      dot(g, cx, cy - R * 0.1, R * 0.22, '#0c1a4a');
      dot(g, cx, cy - R * 0.1, R * 0.08, '#c9d26a');
      break;
    }
    case 1: petalRing(g, cx, cy, 5, R * 0.9, R * 0.55, ['#1d3fae', '#2f62f0'], 0.2); dot(g, cx, cy, R * 0.16, '#f4f4f0'); break;
    case 2: for (let k = 0; k < 9; k++) { const a = rng() * 6.28, r = rng() * R * 0.55; const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r * 0.8; g.fillStyle = k % 2 ? '#b0244e' : '#d8406e'; g.beginPath(); g.ellipse(px, py, R * 0.2, R * 0.28, a, 0, Math.PI * 2); g.fill(); dot(g, px, py - R * 0.08, R * 0.06, '#f08aa8'); } break;
    case 3: petalRing(g, cx, cy, 9, R * 0.95, R * 0.34, ['#d8d6c8', '#f2f0e6'], 0.1); petalRing(g, cx, cy, 6, R * 0.5, R * 0.3, ['#e6e4d8', '#fbfaf2'], 0.5); for (let k = 0; k < 7; k++) dot(g, cx + (rng() - 0.5) * R * 0.3, cy + (rng() - 0.5) * R * 0.3, R * 0.07, '#d4c88a'); break;
    case 4: { const gr = g.createRadialGradient(cx - R * 0.2, cy - R * 0.2, R * 0.1, cx, cy, R * 0.75); gr.addColorStop(0, '#fff07a'); gr.addColorStop(1, '#d8a810'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R * 0.72, 0, Math.PI * 2); g.fill(); petalRing(g, cx, cy, 7, R * 0.4, R * 0.5, ['#e8c020', '#f8e050'], 0.4, 0.9); break; }
    case 5: petalRing(g, cx, cy, 13, R * 0.95, R * 0.22, ['#e88a10', '#f4b428'], rng()); dot(g, cx, cy, R * 0.28, '#c86a08'); break;
    case 6: petalRing(g, cx, cy, 18, R * 0.95, R * 0.18, ['#e8e8e2', '#ffffff'], rng()); dot(g, cx, cy, R * 0.26, '#e8b81a'); break;
    case 7: { g.fillStyle = '#5a3aa8'; g.beginPath(); g.moveTo(cx - R * 0.5, cy - R * 0.5); g.quadraticCurveTo(cx - R * 0.6, cy + R * 0.5, cx, cy + R * 0.7); g.quadraticCurveTo(cx + R * 0.6, cy + R * 0.5, cx + R * 0.5, cy - R * 0.5); g.closePath(); g.fill(); petalRing(g, cx, cy + R * 0.55, 5, R * 0.35, R * 0.3, ['#6a48c0', '#8a68e0'], 0, 0.5); break; }
    case 8: { const gr = g.createLinearGradient(cx, cy - R, cx, cy + R); gr.addColorStop(0, '#e6dcf8'); gr.addColorStop(1, '#9a7ad0'); g.fillStyle = gr; for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(cx + Math.cos(k) * R * 0.18, cy, R * 0.26, R * 0.75, (k - 2.5) * 0.25, 0, Math.PI * 2); g.fill(); } dot(g, cx, cy - R * 0.2, R * 0.12, '#f0a020'); break; }
    case 9: petalRing(g, cx, cy, 30, R * 0.92, R * 0.14, ['#e8b80a', '#ffd82a'], rng()); petalRing(g, cx, cy, 16, R * 0.5, R * 0.14, ['#e0a808', '#f8cc18'], rng()); break;
    case 10: { for (let k = 0; k < 70; k++) { const a = rng() * 6.28; g.strokeStyle = 'rgba(245,245,240,0.85)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R * 0.85, cy + Math.sin(a) * R * 0.85); g.stroke(); dot(g, cx + Math.cos(a) * R * 0.85, cy + Math.sin(a) * R * 0.85, 1.6, 'rgba(250,250,248,0.9)'); } dot(g, cx, cy, R * 0.12, '#b8a888'); break; }
    case 11: for (let k = 0; k < 26; k++) { const a = rng() * 6.28, r = Math.sqrt(rng()) * R * 0.6; dot(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r, R * 0.16, k % 3 ? '#f4f2ea' : '#e2dccc'); } break;
    case 12: for (let k = 0; k < 26; k++) { const a = rng() * 6.28, r = Math.sqrt(rng()) * R * 0.6; dot(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r * 1.1, R * 0.16, k % 3 ? '#c8306a' : '#e05a8a'); } break;
    case 13: petalRing(g, cx, cy, 5, R * 0.85, R * 0.75, ['#e8c008', '#fff040'], rng()); dot(g, cx, cy, R * 0.18, '#c89a08'); break;
    case 14: { const gr = g.createLinearGradient(cx, cy - R, cx, cy + R); gr.addColorStop(0, '#f0d0ec'); gr.addColorStop(1, '#b880c8'); g.fillStyle = gr; for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(cx + Math.cos(k) * R * 0.2, cy, R * 0.28, R * 0.8, (k - 2.5) * 0.3, 0, Math.PI * 2); g.fill(); } break; }
    case 15: { g.fillStyle = '#7048b8'; g.beginPath(); g.moveTo(cx - R * 0.55, cy + R * 0.4); g.quadraticCurveTo(cx, cy - R * 0.9, cx + R * 0.55, cy + R * 0.4); g.closePath(); g.fill(); for (let k = 0; k < 9; k++) { g.strokeStyle = '#8a64d0'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - R * 0.55 + k * R * 0.137, cy + R * 0.4); g.lineTo(cx - R * 0.55 + k * R * 0.137, cy + R * 0.7); g.stroke(); } break; }
    case 16: for (let k = 0; k < 7; k++) { const a = rng() * 6.28, r = Math.sqrt(rng()) * R * 0.55; const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r; petalRing(g, px, py, 5, R * 0.22, R * 0.2, ['#5a9ae8', '#8ac0f8'], rng()); dot(g, px, py, R * 0.05, '#f8e040'); } break;
    default: petalRing(g, cx, cy, 22, R * 0.92, R * 0.15, ['#7a4ab8', '#a070d8'], rng()); dot(g, cx, cy, R * 0.24, '#f0c020'); break;
  }
}

function drawLeafShape(g, cx, cy, L, W, a, c0, c1, lobes) {
  g.save();
  g.translate(cx, cy);
  g.rotate(a);
  const gr = g.createLinearGradient(-L / 2, 0, L / 2, 0);
  gr.addColorStop(0, c0);
  gr.addColorStop(1, c1);
  g.fillStyle = gr;
  g.beginPath();
  if (lobes) {
    for (let k = 0; k <= 40; k++) {
      const t = k / 40, ang = t * Math.PI * 2;
      const rr = (0.6 + 0.4 * Math.abs(Math.cos(ang * lobes / 2))) * 0.5;
      const x = Math.cos(ang) * L * rr, y = Math.sin(ang) * W * rr;
      if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
  } else g.ellipse(0, 0, L / 2, W / 2, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(60,30,10,0.45)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(-L / 2, 0);
  g.lineTo(L / 2, 0);
  g.stroke();
  g.restore();
}

function makeFlowerAtlas(S = 128) {
  const T = 128;
  const cv = canvas2d(S * 6, S * 3);
  const g = cv.getContext('2d');
  g.scale(S / T, S / T);
  const rng = makeRng(77);
  for (let i = 0; i < 18; i++) drawFlower(g, i, (i % 6) * T, Math.floor(i / 6) * T, T, rng);
  return cv;
}

function makeShrubAtlas(S = 128) {
  const T = 128;
  const cv = canvas2d(S * 4, S * 4);
  const g = cv.getContext('2d');
  g.scale(S / T, S / T);
  const rng = makeRng(91);
  const pal = [
    [['#34523a', '#456a4a', '#557a56'], ['#30503a', '#41644a', '#507252'], ['#2e4a38', '#3e5e46', '#4c6a52'], ['#3e6440', '#50804e', '#609058']],
    [['#3e6230', '#527c38', '#669242'], ['#7c4430', '#94543a', '#7a6a3a'], ['#4e5a40', '#5e6a48', '#6e7650'], ['#5e8c34', '#76a63e', '#8cba48']],
    [['#2c4a32', '#3a5e40', '#486c4c'], ['#304c36', '#3e6044', '#4c6e50'], ['#2c4432', '#3a563e', '#48644a'], ['#3a663e', '#4a8048', '#5a9054']],
    [['#4e7030', '#628a3a', '#76a044'], ['#8a6234', '#a0763e', '#86743e'], ['#6e6046', '#7e6e50', '#8c7a5a'], ['#6e9c34', '#86b63e', '#9cca4a']]
  ];
  for (let row = 0; row < 4; row++) {
    for (let sp = 0; sp < 4; sp++) {
      const x0 = sp * T, y0 = row * T;
      const cols = row === 1 ? pal[sp][1] : row === 3 ? pal[sp][3] : row === 2 ? pal[sp][2] : pal[sp][0];
      const n = sp === 3 ? 0 : 220;
      for (let k = 0; k < n; k++) {
        const u = rng(), v = rng();
        const px = x0 + T * 0.5 + (u - 0.5) * T * 0.9 * Math.sqrt(1 - Math.pow(v * 0.9, 2));
        const py = y0 + T - v * T * 0.85 * (0.6 + 0.4 * Math.cos((u - 0.5) * 3));
        const shade = cols[Math.min(2, Math.floor(rng() * 3 * (1 - v * 0.3) + v * 1.5))];
        if (sp === 0) {
          g.strokeStyle = shade; g.lineWidth = 2; g.beginPath(); g.moveTo(px, py); g.lineTo(px + (rng() - 0.5) * 8, py - 6 - rng() * 5); g.stroke();
        } else {
          g.fillStyle = shade; g.beginPath(); g.ellipse(px, py, sp === 1 ? 3.2 : 4.4, sp === 1 ? 2.2 : 2.4, rng() * 3.14, 0, Math.PI * 2); g.fill();
        }
      }
      if (sp === 3) {
        for (let f = 0; f < 7; f++) {
          const a = -Math.PI / 2 + (f - 3) * 0.32;
          const bx = x0 + T * 0.5, by = y0 + T;
          const L = T * (0.55 + rng() * 0.3);
          for (let k = 0; k < 18; k++) {
            const t = k / 18;
            const px = bx + Math.cos(a) * L * t, py = by + Math.sin(a) * L * t + t * t * 18;
            const lw = (1 - t) * 9 + 2;
            g.strokeStyle = cols[k % 3]; g.lineWidth = 2;
            g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a + 1.4) * lw, py + Math.sin(a + 1.4) * lw); g.stroke();
            g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a - 1.4) * lw, py + Math.sin(a - 1.4) * lw); g.stroke();
          }
        }
      }
      if (sp === 2 && row === 0) for (let k = 0; k < 9; k++) dot(g, x0 + T * (0.25 + rng() * 0.5), y0 + T * (0.2 + rng() * 0.35), 4.5, rng() < 0.5 ? '#c8305e' : '#e04a78');
      if (sp === 2 && row === 3) for (let k = 0; k < 6; k++) dot(g, x0 + T * (0.25 + rng() * 0.5), y0 + T * (0.25 + rng() * 0.3), 3, '#a03a50');
      if (sp === 1 && row === 0) for (let k = 0; k < 10; k++) dot(g, x0 + T * (0.2 + rng() * 0.6), y0 + T * (0.35 + rng() * 0.5), 2.2, '#2a2a5a');
      if (row === 2) {
        for (let k = 0; k < 60; k++) {
          const u = rng();
          const px = x0 + T * (0.12 + u * 0.76);
          const top = y0 + T * (0.18 + 0.25 * Math.pow(Math.abs(u - 0.5) * 2, 1.6));
          g.fillStyle = k % 3 ? 'rgba(240,244,250,0.95)' : 'rgba(214,222,236,0.95)';
          g.beginPath(); g.ellipse(px, top + rng() * 10, 7 + rng() * 6, 4 + rng() * 3, 0, 0, Math.PI * 2); g.fill();
        }
      }
    }
  }
  return cv;
}

function makeLeafAtlas(S = 128) {
  const T = 128;
  const cv = canvas2d(S * 4, S * 4);
  const g = cv.getContext('2d');
  g.scale(S / T, S / T);
  const rng = makeRng(55);
  const C = (i) => [((i % 4) + 0.5) * T, (Math.floor(i / 4) + 0.5) * T];
  {
    const [cx, cy] = C(0);
    for (let k = 0; k < 26; k++) { const a = -Math.PI / 2 + (rng() - 0.5) * 1.6; g.strokeStyle = k % 2 ? '#d89a20' : '#c07a10'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy + 20); g.lineTo(cx + Math.cos(a) * 46, cy + 20 + Math.sin(a) * 46); g.stroke(); }
  }
  drawLeafShape(g, ...C(1), 90, 52, rng(), '#c86a18', '#e89030', 0);
  drawLeafShape(g, ...C(2), 96, 96, rng(), '#c8401a', '#e86a20', 5);
  drawLeafShape(g, ...C(3), 74, 60, rng(), '#d8b020', '#f0d040', 0);
  drawLeafShape(g, ...C(4), 96, 54, rng(), '#7a5228', '#9a6a34', 7);
  drawLeafShape(g, ...C(5), 80, 40, rng(), '#5a3a1c', '#7a5028', 0);
  {
    const [cx, cy] = C(6);
    for (let k = 0; k < 9; k++) { g.strokeStyle = k % 2 ? '#c8a860' : '#b09048'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx - 50, cy + (k - 4) * 3); g.lineTo(cx + 50, cy + (k - 4) * 4 + (rng() - 0.5) * 10); g.stroke(); }
  }
  {
    const [cx, cy] = C(7);
    for (let k = 0; k < 4; k++) drawLeafShape(g, cx + (rng() - 0.5) * 40, cy + (rng() - 0.5) * 40, 34, 22, rng() * 6, '#9a1a1a', '#c83a20', 0);
  }
  drawLeafShape(g, ...C(8), 96, 90, rng(), '#b8a028', '#d0b838', 5);
  {
    const [cx, cy] = C(9);
    for (let k = 0; k < 7; k++) {
      const px = cx + (rng() - 0.5) * 70, py = cy + (rng() - 0.5) * 70, a0 = rng() * 6.28;
      for (let j = 0; j < 3; j++) {
        const a = a0 + j * 2.094;
        g.save(); g.translate(px + Math.cos(a) * 8, py + Math.sin(a) * 8); g.rotate(a);
        g.fillStyle = k % 2 ? '#2f6a22' : '#3a7a2a'; g.beginPath(); g.ellipse(0, 0, 9, 7.5, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(200,220,170,0.55)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-3, -4); g.lineTo(1, 0); g.lineTo(-3, 4); g.stroke();
        g.restore();
      }
    }
  }
  {
    const [cx, cy] = C(10);
    for (let k = 0; k < 7; k++) {
      const a = k * 0.9 + rng() * 0.3;
      g.save(); g.translate(cx, cy); g.rotate(a);
      g.fillStyle = k % 2 ? '#3c6a26' : '#2e5a1e'; g.beginPath(); g.ellipse(26, 0, 27, 9, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(170,200,130,0.5)'; g.lineWidth = 1;
      for (const o of [-4, 0, 4]) { g.beginPath(); g.moveTo(2, o * 0.4); g.quadraticCurveTo(26, o * 1.4, 50, o * 0.2); g.stroke(); }
      g.restore();
    }
  }
  {
    const [cx, cy] = C(11);
    for (let k = 0; k < 2; k++) {
      const px = cx + (k ? 14 : -12), py = cy + (k ? 10 : -8), R = k ? 30 : 36;
      g.fillStyle = k ? '#5a8a3a' : '#4e7e32';
      g.beginPath();
      for (let j = 0; j <= 54; j++) { const a = (j / 54) * Math.PI * 2; const rr = R * (0.88 + 0.12 * Math.abs(Math.sin(a * 4.5))); if (j === 0) g.moveTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); else g.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); }
      g.fill();
      g.strokeStyle = 'rgba(190,215,160,0.45)'; g.lineWidth = 1;
      for (let j = 0; j < 9; j++) { const a = j * 0.698; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * R * 0.85, py + Math.sin(a) * R * 0.85); g.stroke(); }
    }
  }
  {
    const [cx, cy] = C(12);
    for (let k = 0; k < 8; k++) {
      const a = k * 0.785 + rng() * 0.3;
      g.save(); g.translate(cx, cy); g.rotate(a);
      g.fillStyle = k % 2 ? '#3a6a24' : '#467a2c';
      g.beginPath(); g.moveTo(0, 0);
      for (let j = 0; j <= 6; j++) { const x = j * 8.5, w = 7 * Math.sin((j / 6) * Math.PI) + 2; g.lineTo(x, -w - (j % 2) * 4); }
      for (let j = 6; j >= 0; j--) { const x = j * 8.5, w = 7 * Math.sin((j / 6) * Math.PI) + 2; g.lineTo(x, w + (j % 2) * 4); }
      g.closePath(); g.fill();
      g.restore();
    }
  }
  drawLeafShape(g, ...C(13), 104, 46, rng(), '#24461a', '#36602a', 0);
  {
    const [cx, cy] = C(14);
    for (let k = 0; k < 260; k++) { const a = rng() * 6.28, r = Math.sqrt(rng()) * 50; dot(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.85, 2.4 + rng() * 2, k % 3 ? '#3a5a1e' : '#4e7028'); }
  }
  {
    const [cx, cy] = C(15);
    for (let k = 0; k < 60; k++) { const a = rng() * 6.28, r = rng() * 46; const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r; const b = rng() * 6.28; g.strokeStyle = k % 2 ? '#6a4a2a' : '#7e5a32'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * 12, py + Math.sin(b) * 12); g.stroke(); }
    g.fillStyle = '#5a3a1e'; g.beginPath(); g.ellipse(cx + 8, cy - 4, 9, 20, 0.6, 0, Math.PI * 2); g.fill();
  }
  return cv;
}

function canvasTexture(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.premultiplyAlpha = true;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

function discOffsets(spacing, rIn, rOut, N) {
  const lim = Math.floor(N / 2) - 1;
  const out = [];
  const r0 = Math.max(0, rIn - spacing * 1.5);
  const r1 = rOut + spacing * 1.5;
  for (let dz = -lim; dz <= lim; dz++) {
    for (let dx = -lim; dx <= lim; dx++) {
      const x = (Math.abs(dx + 0.5) - 0.5) * spacing, z = (Math.abs(dz + 0.5) - 0.5) * spacing;
      const r = Math.hypot(Math.max(0, Math.abs(dx) - 1) * spacing, Math.max(0, Math.abs(dz) - 1) * spacing);
      const rf = Math.hypot((Math.abs(dx) + 1) * spacing, (Math.abs(dz) + 1) * spacing);
      if (r > r1 || rf < r0) continue;
      out.push([dx, dz, r, Math.hypot(x, z)]);
    }
  }
  out.sort((a, b) => a[2] - b[2] || a[3] - b[3]);
  const arr = new Float32Array(out.length * 2);
  const radii = new Float32Array(out.length);
  out.forEach((o, i) => { arr[i * 2] = o[0]; arr[i * 2 + 1] = o[1]; radii[i] = o[2]; });
  return { arr, radii };
}

function upperBound(a, v) {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] <= v) lo = m + 1; else hi = m;
  }
  return lo;
}

export function createGroundcover(scene, terrain, env, opts = {}) {
  const group = new THREE.Group();
  group.name = 'groundcover';
  scene.add(group);
  let renderer = opts.renderer || null;
  let quality = Number.isFinite(opts.quality) ? Math.max(0, Math.min(2, opts.quality | 0)) : 1;
  let disposed = false;
  let enabled = true;
  let floatOk = null;
  let clock = 0;
  let pressUser = false;

  const SU = seasonUniforms(env);
  const S = env.season;
  let lightGLSL = FALLBACK_LIGHT;
  const LU = {};
  if (typeof terrain.lightingGLSL === 'string' && terrain.lightingGLSL.indexOf('terrainLightL') >= 0 && typeof terrain.shadeUniforms === 'function') {
    try { Object.assign(LU, terrain.shadeUniforms()); lightGLSL = terrain.lightingGLSL; } catch (_) { lightGLSL = FALLBACK_LIGHT; }
  }
  Object.assign(LU, shadowUniforms(env));
  const ownShade = !LU.shadeMap;
  if (ownShade) {
    Object.assign(LU, {
      shadeMap: { value: null }, worldOrigin: { value: new THREE.Vector2(-7000, -7000) }, worldSize: { value: 14000 },
      skyAmbient: env.skyAmbient || { value: new THREE.Color(0.6, 0.65, 0.74) }, groundBounce: env.groundBounce || { value: new THREE.Color(0.3, 0.28, 0.22) },
      sunDir: env.sunDir, sunColor: env.sunColor, fogColor: env.fogColor, fogDensity: env.fogDensity, fogHeight: env.fogHeight
    });
  }
  const seasonGLSL = lightGLSL.indexOf('seasonSnowLine') >= 0 ? '' : SEASON_GLSL;
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  white.needsUpdate = true;
  const grey = new THREE.DataTexture(new Uint8Array([110, 108, 102, 255]), 1, 1, THREE.RGBAFormat);
  grey.colorSpace = THREE.SRGBColorSpace;
  grey.needsUpdate = true;
  if (ownShade || !LU.shadeMap.value) LU.shadeMap = { value: LU.shadeMap.value || white };

  const shared = Object.assign({}, LU, SU, {
    uWind: { value: new THREE.Vector4(0.86, 0.51, 0.72, 0) },
    uFocus: { value: new THREE.Vector4(0, -1e5, 0, 0) },
    uFocus2: { value: new THREE.Vector4(0, 0, 0, 0) },
    uPx: { value: 0.001 },
    uFrame: { value: 0 },
    uJit: { value: 0 }
  });

  const atlases = {
    flower: { tex: canvasTexture(makeFlowerAtlas()), grid: [6, 3] },
    shrub: { tex: canvasTexture(makeShrubAtlas()), grid: [4, 4] },
    leaf: { tex: canvasTexture(makeLeafAtlas()), grid: [4, 4] }
  };
  const texBase = (() => { try { return new URL('../textures/groundcover/', import.meta.url).href; } catch (_) { return './textures/groundcover/'; } })();
  const MAKERS = { flower: makeFlowerAtlas, shrub: makeShrubAtlas, leaf: makeLeafAtlas };
  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  }
  async function composeAtlas(k, spec) {
    const img = await loadImage(texBase + spec.file);
    if (disposed) return false;
    const [gx, gy] = atlases[k].grid;
    const T = Math.max(64, Math.min(512, Math.round(img.width / gx)));
    const cv = MAKERS[k](T);
    const g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (const i of spec.tiles || []) {
      const x = (i % gx) * T, y = Math.floor(i / gx) * T;
      g.clearRect(x, y, T, T);
      g.drawImage(img, (i % gx) * (img.width / gx), Math.floor(i / gx) * (img.height / gy), img.width / gx, img.height / gy, x, y, T, T);
    }
    useAtlas(k, await packAtlas(cv));
    return true;
  }
  async function packAtlas(cv) {
    if (!bcSupported(renderer)) return canvasTexture(cv);
    try {
      const w = cv.width, h = cv.height;
      const px = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
      const t = await compressTexture({ data: new Uint8Array(px.buffer) }, { width: w, height: h, alpha: true, coverage: false, premul: true, flipLayers: true, anisotropy: 4, quality: 1, transfer: true });
      t.image.width = w;
      t.image.height = h;
      return t;
    } catch (_) { return canvasTexture(cv); }
  }
  function useAtlas(k, t) {
    if (disposed) { t.dispose(); return; }
    const old = atlases[k].tex;
    atlases[k].tex = t;
    for (const L of layers) {
      if (L.atlas !== k) continue;
      L.mat.uniforms.uAtlas.value = t;
      L.mat.uniforms.uAtlasGrid.value.z = t.image.width / atlases[k].grid[0];
      L.mat.uniforms.uAtlasGrid.value.w = t.image.height / atlases[k].grid[1];
    }
    old.dispose();
  }
  let resolveLoaded = null;
  const loaded = new Promise((res) => { resolveLoaded = res; });
  let atlasStarted = false;
  function startAtlases() {
    if (atlasStarted) return;
    atlasStarted = true;
    fetch(texBase + 'atlas.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((list) => Promise.all(Object.keys(MAKERS).map((k) => (list && list[k] && list[k].file ? composeAtlas(k, list[k]) : bcSupported(renderer) ? packAtlas(atlases[k].tex.image).then((t) => { useAtlas(k, t); return false; }) : false).catch(() => false)))).then((r) => resolveLoaded(r), () => resolveLoaded([]));
  }

  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const passCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const winMat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: PASS_VS, fragmentShader: WIN_FS, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uRect: { value: new THREE.Vector4() }, uView: { value: new THREE.Vector4() }, uH: { value: null }, uPhoto: { value: null }, uSrc: { value: new THREE.Vector4() }, uMode: { value: new THREE.Vector3() }, uPR: { value: new THREE.Vector3() } }
  });
  winMat.name = 'groundcover-window';
  const winScene = new THREE.Scene();
  const winMesh = new THREE.Mesh(quad, winMat);
  winMesh.frustumCulled = false;
  winMesh.userData.perf = 'groundcover';
  winScene.add(winMesh);
  const placeU = Object.assign({}, SU, {
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uView: { value: new THREE.Vector4(0, 0, 1, 1) },
    uWin: { value: null }, uWinR: { value: new THREE.Vector4() },
    uShadeMap: LU.shadeMap, uWorldO: LU.worldOrigin, uWorldS: LU.worldSize,
    uL: { value: Array.from({ length: NL }, () => new THREE.Vector4()) },
    uLY: { value: new Array(NL).fill(0) },
    uClear: { value: Array.from({ length: NCLEAR }, () => new THREE.Vector4()) },
    uExit: { value: Array.from({ length: NCLEAR }, () => new THREE.Vector4()) },
    uRiv: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) },
    uRivN: { value: 0 },
    uDens: { value: new THREE.Vector4(1, 1, 1, 1) },
    uDens2: { value: new THREE.Vector4(1, 1, 0, 0) }
  });
  const placeMat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: PASS_VS, fragmentShader: PLACE_HEAD + SEASON_GLSL + PLACE_FS, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: placeU });
  placeMat.name = 'groundcover-place';
  const terrainSrc = { snow: null, ground: null };
  function rebuildPlace() {
    let head = PLACE_HEAD + SEASON_GLSL;
    const sn = terrainSrc.snow, gr = terrainSrc.ground;
    if (sn) { Object.assign(placeU, sn.uniforms || {}); head += '#define USE_TS 1\n' + sn.glsl; }
    if (gr) head += '#define USE_TG 1\n' + gr.glsl;
    placeMat.fragmentShader = head + PLACE_FS;
    placeMat.needsUpdate = true;
    placeDirty = true;
  }
  function setTerrainSource(src = {}) {
    if ('snow' in src) terrainSrc.snow = src.snow && typeof src.snow.glsl === 'string' && src.snow.glsl.indexOf('terrainSnowAt') >= 0 ? src.snow : null;
    if ('ground' in src) terrainSrc.ground = src.ground && typeof src.ground.glsl === 'string' && src.ground.glsl.indexOf('terrainGroundAlbedo') >= 0 && src.ground.glsl.indexOf('terrainSnowAt') < 0 ? src.ground : null;
    rebuildPlace();
  }
  function setSnowSource(src) { setTerrainSource({ snow: src }); }
  const placeScene = new THREE.Scene();
  const placeMesh = new THREE.Mesh(quad, placeMat);
  placeMesh.frustumCulled = false;
  placeMesh.userData.perf = 'groundcover';
  placeScene.add(placeMesh);

  const win = { rt: null, n: 0, ws: 0.5, x0: 0, z0: 0, valid: false, sig: -1, srcs: [] };
  const hcache = new Map();
  let placeRT = null;
  let placeDirty = true;
  const lastSeason = new Float32Array(10).fill(-1);
  const stats = { layers: {}, window: 0, place: 0, near: Infinity, visible: false, instances: 0 };

  {
    const list = Array.isArray(LINE_DATA.LINES) ? LINE_DATA.LINES : [];
    let i = 0;
    for (const L of list) {
      if (i >= NCLEAR) break;
      if (L && L.landing && Number.isFinite(L.landing.x)) placeU.uClear.value[i++].set(L.landing.x, L.landing.z, (L.landing.r || 30) * 0.42, 0);
    }
    const ex = [];
    for (const L of list) if (L && L.exit && Number.isFinite(L.exit.x)) ex.push(L.exit);
    for (const e of Array.isArray(LINE_DATA.FREE_EXITS) ? LINE_DATA.FREE_EXITS : []) if (e && Number.isFinite(e.x)) ex.push(e);
    ex.slice(0, NCLEAR).forEach((e, k) => placeU.uExit.value[k].set(e.x, e.z, 22, 1));
  }

  const layers = [];
  const geoCache = {};

  function makeLayerMat(kind) {
    const k = KINDS.indexOf(kind);
    const per = { uLay: { value: new THREE.Vector4() }, uFade: { value: new THREE.Vector4() }, uP0: { value: null }, uP1: { value: null } };
    let vs, fs, defines = { KIND: k };
    if (k <= 1) { per.uBlade = { value: new THREE.Vector4() }; vs = BLADE_VS; fs = BLADE_FS; }
    else if (k === 4) { per.uRock = { value: new THREE.Vector4(1.6, 0, 0, 0) }; per.uRockC = { value: grey }; vs = ROCK_VS; fs = ROCK_FS; }
    else if (k === 5) { per.uMound = { value: new THREE.Vector4(1, 0, 0, 0) }; vs = MOUND_VS; fs = MOUND_FS; }
    else {
      const at = k === 2 ? 'flower' : k === 3 ? 'shrub' : 'leaf';
      const A = atlases[at];
      per.uCard = { value: new THREE.Vector4(k === 2 ? 1.28 : k === 3 ? 1 : 0.1, 0, 0, 0) };
      per.uAtlas = { value: A.tex };
      per.uAtlasGrid = { value: new THREE.Vector4(A.grid[0], A.grid[1], 128, 128) };
      per.uStem = { value: FLOWER_STEM.slice() };
      per.uHead = { value: FLOWER_HEAD.slice() };
      vs = CARD_VS; fs = CARD_FS;
    }
    const vsHead = SEASON_GLSL + SHADOW_GLSL + COMMON_VS;
    if (lightGLSL.indexOf('terrainShadeGround') >= 0) defines.SHADE_GROUND = 1;
    const fsHead = lightGLSL + seasonGLSL;
    const mat = new THREE.ShaderMaterial({
      uniforms: Object.assign({}, shared, per),
      vertexShader: vsHead + vs,
      fragmentShader: fsHead + fs,
      defines,
      side: k === 4 || k === 5 ? THREE.FrontSide : THREE.DoubleSide
    });
    return mat;
  }

  for (const kind of KINDS) {
    const k = KINDS.indexOf(kind);
    const mat = makeLayerMat(kind);
    const mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), mat);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    mesh.renderOrder = k <= 1 ? -0.5 : 0.6;
    mesh.name = 'groundcover-' + kind;
    group.add(mesh);
    layers.push({ kind, k, mat, mesh, cfg: null, N: 0, y0: 0, cell: [NaN, NaN], active: false, count: 0, atlas: k === 2 ? 'flower' : k === 3 ? 'shrub' : k === 6 ? 'leaf' : null });
  }

  function geometryFor(L, cfg) {
    const key = L.kind + ':' + quality;
    if (geoCache[key]) return geoCache[key];
    let g;
    if (L.k <= 1) g = buildBlades(cfg.blades, cfg.segs, 1000 + L.k * 77 + quality);
    else if (L.k === 2) g = buildFlowerGeo();
    else if (L.k === 3) g = buildShrubGeo();
    else if (L.k === 4) g = buildPebbleGeo(4242);
    else if (L.k === 5) g = buildMoundGeo(5151);
    else g = buildLeafGeo();
    geoCache[key] = g;
    return g;
  }

  function configure() {
    const T = TIERS[quality];
    let y = 0;
    let wmax = 0;
    for (const L of layers) {
      const cfg = T[L.kind];
      L.cfg = cfg;
      const rOut = cfg.out[1];
      const N = 2 * Math.ceil((rOut + cfg.s * 2) / cfg.s) + 4;
      L.N = N;
      L.y0 = y;
      y += N;
      wmax = Math.max(wmax, N);
      const base = geometryFor(L, cfg);
      const g = new THREE.InstancedBufferGeometry();
      for (const [name, attr] of Object.entries(base.attributes)) g.setAttribute(name, attr);
      if (base.index) g.setIndex(base.index);
      const offs = discOffsets(cfg.s, cfg.in ? cfg.in[0] : 0, rOut, N);
      g.setAttribute('iOff', new THREE.InstancedBufferAttribute(offs.arr, 2));
      g.instanceCount = offs.radii.length;
      L.count = g.instanceCount;
      L.radii = offs.radii;
      if (L.mesh.geometry) L.mesh.geometry.dispose();
      L.mesh.geometry = g;
      const u = L.mat.uniforms;
      u.uFade.value.set(cfg.in ? cfg.in[0] : 0, cfg.in ? cfg.in[1] : 0, cfg.out[0], cfg.out[1]);
      if (u.uBlade) u.uBlade.value.set(cfg.H, cfg.W, cfg.R, L.k === 0 ? 0.024 : 0.052);
      L.cell[0] = NaN;
      placeU.uLY.value[L.k] = L.y0;
      placeU.uL.value[L.k].z = N;
      placeU.uL.value[L.k].w = cfg.s;
    }
    if (placeRT) placeRT.dispose();
    placeRT = new THREE.WebGLRenderTarget(wmax, y, { count: 2, type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
    for (const L of layers) {
      L.mat.uniforms.uP0.value = placeRT.textures[0];
      L.mat.uniforms.uP1.value = placeRT.textures[1];
    }
    placeU.uView.value.set(0, 0, 1, 1);
    placeU.uRect.value.set(0, 0, 1, 1);
    if (!win.rt || win.n !== T.win || win.ws !== T.ws) {
      if (win.rt) win.rt.dispose();
      win.n = T.win;
      win.ws = T.ws;
      win.rt = new THREE.WebGLRenderTarget(win.n, win.n, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
      win.valid = false;
    }
    placeU.uWin.value = win.rt.texture;
    win.reach = Math.max(...layers.map((L) => L.cfg.out[1]));
    placeDirty = true;
  }

  function heightTex(owner, data, n) {
    let e = hcache.get(owner);
    if (e && e.data === data) { e.used = clock; return e.tex; }
    if (e) e.tex.dispose();
    const tex = new THREE.DataTexture(data, n + 1, n + 1, THREE.RedFormat, THREE.FloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    e = { tex, data, used: clock };
    hcache.set(owner, e);
    return tex;
  }

  function photoLod(tex, size) {
    const w = tex && tex.image && tex.image.width ? tex.image.width : 256;
    return Math.max(0, Math.log2((w / size) * 0.9));
  }

  function collect(x0, z0, size) {
    const out = [];
    const meta = terrain.meta;
    if (!meta || !terrain.chunks) return out;
    const cs = meta.chunkM, half = meta.sizeM / 2, n = meta.chunks;
    const cx0 = Math.max(0, Math.floor((x0 + half) / cs)), cx1 = Math.min(n - 1, Math.floor((x0 + size + half) / cs));
    const cy0 = Math.max(0, Math.floor((half - (z0 + size)) / cs)), cy1 = Math.min(n - 1, Math.floor((half - z0) / cs));
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const ch = terrain.chunks[cy * n + cx];
        if (!ch || !ch.fine || ch.fineState !== 'ready') continue;
        const photo = ch.mat && ch.mat.uniforms && ch.mat.uniforms.map ? ch.mat.uniforms.map.value : ch.fineTex;
        if (!photo) continue;
        const step = ch.lod >= 64 ? 256 / ch.lod : 1;
        out.push({ owner: ch, data: ch.fine, n: 256, x0: ch.x0, z0: ch.z0, size: ch.size, photo, step, id: cy * n + cx, px: ch.x0, pz: ch.z0, ps: ch.size });
      }
    }
    const bl = terrain.blocks || [];
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i];
      if (!b.shown || !b.hts || b.state !== 'ready' || !b.ch || !b.ch.mat) continue;
      if (b.x0 > x0 + size || b.x0 + b.size < x0 || b.z0 > z0 + size || b.z0 + b.size < z0) continue;
      const photo = b.ch.mat.uniforms.map ? b.ch.mat.uniforms.map.value : b.ch.fineTex;
      if (!photo) continue;
      const step = b.showKey ? Math.max(1, b.showKey.charCodeAt(0) - 48) : 4;
      out.push({ owner: b, data: b.hts, n: b.n, x0: b.x0, z0: b.z0, size: b.size, photo, step, id: 50000 + i, px: b.ch.x0, pz: b.ch.z0, ps: b.ch.size });
    }
    for (const p of terrain.patches || []) {
      if (!p.active || !p.hts || !p.tex) continue;
      if (p.x0 > x0 + size || p.x0 + p.size < x0 || p.z0 > z0 + size || p.z0 + p.size < z0) continue;
      const photo = p.mat && p.mat.uniforms && p.mat.uniforms.map ? p.mat.uniforms.map.value : p.tex;
      out.push({ owner: p, data: p.hts, n: p.n, x0: p.x0, z0: p.z0, size: p.size, photo, step: p.step || 1, id: 100000 + (terrain.patches.indexOf(p)), px: p.x0, pz: p.z0, ps: p.size });
    }
    return out;
  }

  function mix32(h, v) { return (Math.imul(h ^ v, 2654435761) + 1013904223) >>> 0; }
  function scanSig(x0, z0, size) {
    const meta = terrain.meta;
    if (!meta || !terrain.chunks) return 0;
    const cs = meta.chunkM, half = meta.sizeM / 2, n = meta.chunks;
    const cx0 = Math.max(0, Math.floor((x0 + half) / cs)), cx1 = Math.min(n - 1, Math.floor((x0 + size + half) / cs));
    const cy0 = Math.max(0, Math.floor((half - (z0 + size)) / cs)), cy1 = Math.min(n - 1, Math.floor((half - z0) / cs));
    let h = 977;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const ch = terrain.chunks[cy * n + cx];
        if (!ch || !ch.fine || ch.fineState !== 'ready') continue;
        const photo = ch.mat && ch.mat.uniforms && ch.mat.uniforms.map ? ch.mat.uniforms.map.value : ch.fineTex;
        if (!photo) continue;
        h = mix32(h, (cy * n + cx) * 31 + (ch.lod >= 64 ? 256 / ch.lod : 1) * 7 + (photo.id || 0) * 131);
      }
    }
    const bl = terrain.blocks || [];
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i];
      if (!b.shown || !b.hts || b.state !== 'ready' || !b.ch || !b.ch.mat) continue;
      if (b.x0 > x0 + size || b.x0 + b.size < x0 || b.z0 > z0 + size || b.z0 + b.size < z0) continue;
      const ph = b.ch.mat.uniforms.map ? b.ch.mat.uniforms.map.value : null;
      h = mix32(h, (50000 + i) * 31 + (b.showKey ? b.showKey.charCodeAt(0) - 48 : 4) * 7 + ((ph && ph.id) || 0) * 131);
    }
    const ps = terrain.patches || [];
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (!p.active || !p.hts || !p.tex) continue;
      if (p.x0 > x0 + size || p.x0 + p.size < x0 || p.z0 > z0 + size || p.z0 + p.size < z0) continue;
      h = mix32(h, (100000 + i) * 31 + (p.step || 1) * 7 + (p.tex.id || 0) * 131);
    }
    return h;
  }

  function withTarget(rt, fn) {
    const prevRT = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    const prevXr = renderer.xr && renderer.xr.enabled;
    if (renderer.xr) renderer.xr.enabled = false;
    renderer.autoClear = false;
    renderer.setRenderTarget(rt);
    try { fn(); } finally {
      renderer.setRenderTarget(prevRT);
      renderer.autoClear = prevAuto;
      if (renderer.xr) renderer.xr.enabled = prevXr;
    }
  }

  const RIV = Array.isArray(RIVER_PATH) ? RIVER_PATH : [];
  function riverHalf(z) { return z > 2250 ? 5.5 : z < -4200 ? 8 : 7; }
  function riverWindow(x0, z0, size) {
    const m = 30;
    let first = -1, last = -1;
    for (let i = 0; i + 1 < RIV.length; i++) {
      const a = RIV[i], b = RIV[i + 1];
      if (Math.max(a[0], b[0]) < x0 - m || Math.min(a[0], b[0]) > x0 + size + m || Math.max(a[1], b[1]) < z0 - m || Math.min(a[1], b[1]) > z0 + size + m) continue;
      if (first < 0) first = i;
      last = i + 1;
    }
    const arr = placeU.uRiv.value;
    let n = 0;
    if (first >= 0) for (let i = first; i <= last && n < 16; i++, n++) arr[n].set(RIV[i][0], RIV[i][1], riverHalf(RIV[i][1]) + 2, 1);
    placeU.uRivN.value = n;
  }

  function renderWindow(srcs) {
    const size = win.n * win.ws;
    riverWindow(win.x0, win.z0, size);
    const u = winMat.uniforms;
    u.uView.value.set(win.x0, win.z0, size, size);
    withTarget(win.rt, () => {
      u.uMode.value.set(1, 1, 0);
      u.uRect.value.set(win.x0, win.z0, size, size);
      renderer.render(winScene, passCam);
      for (const s of srcs) {
        u.uH.value = heightTex(s.owner, s.data, s.n);
        u.uPhoto.value = s.photo;
        u.uSrc.value.set(s.x0, s.z0, s.size, s.n);
        u.uMode.value.set(0, s.step, photoLod(s.photo, s.ps));
        u.uPR.value.set(s.px, s.pz, s.ps);
        u.uRect.value.set(s.x0, s.z0, s.size, s.size);
        renderer.render(winScene, passCam);
      }
    });
    placeU.uWinR.value.set(win.x0, win.z0, size, win.n);
    stats.window++;
    for (const [owner, e] of hcache) {
      if (clock - e.used > 20 && !srcs.some((s) => s.owner === owner)) { e.tex.dispose(); hcache.delete(owner); }
    }
  }

  function ensureWindow(cp) {
    const size = win.n * win.ws;
    const half = size / 2;
    const margin = half - win.reach - 6;
    let recentre = !win.valid || Math.abs(cp.x - (win.x0 + half)) > margin || Math.abs(cp.z - (win.z0 + half)) > margin;
    let x0 = win.x0, z0 = win.z0;
    if (recentre) {
      x0 = Math.round((cp.x - half) / win.ws) * win.ws;
      z0 = Math.round((cp.z - half) / win.ws) * win.ws;
    }
    const sig = scanSig(x0, z0, size);
    if (recentre || sig !== win.sig) {
      win.x0 = x0;
      win.z0 = z0;
      win.sig = sig;
      win.valid = true;
      renderWindow(collect(x0, z0, size));
      placeDirty = true;
    }
  }

  const SAMPLES = [[0, 0]];
  for (const r of [0.35, 0.75]) for (let i = 0; i < 8; i++) SAMPLES.push([Math.cos(i * Math.PI / 4) * r, Math.sin(i * Math.PI / 4) * r]);
  const gd = { near: Infinity, vmin: Infinity };
  function groundDistance(p, R) {
    let best = Infinity, vmin = Infinity;
    for (const [ox, oz] of SAMPLES) {
      const x = p.x + ox * R, z = p.z + oz * R;
      const h = terrain.getHeight(x, z);
      const v = p.y - h;
      const d = Math.hypot(ox * R, Math.max(0, v), oz * R);
      if (d < best) best = d;
      if (v < vmin) vmin = v;
    }
    gd.near = best;
    gd.vmin = vmin;
    return best;
  }

  const seasonNow = new Float32Array(10);
  function seasonChanged() {
    const w = S.weights.value;
    const v = seasonNow;
    v[0] = S.snowLine.value; v[1] = S.snowAmount.value; v[2] = S.snowSoft.value; v[3] = S.autumn.value; v[4] = S.green.value;
    v[5] = S.flowers.value; v[6] = w.x; v[7] = w.y; v[8] = w.z; v[9] = w.w;
    let ch = false;
    for (let i = 0; i < 10; i++) if (Math.abs(v[i] - lastSeason[i]) > 1e-4) { ch = true; lastSeason[i] = v[i]; }
    return ch;
  }

  function runPlacement() {
    withTarget(placeRT, () => { renderer.render(placeScene, passCam); });
    stats.place++;
    placeDirty = false;
  }

  function hideAll() {
    for (const L of layers) L.mesh.visible = false;
    stats.visible = false;
  }

  let rockBound = false;
  function bindRock() {
    if (rockBound || typeof terrain.rockTextures !== 'function') return;
    try {
      const rt = terrain.rockTextures();
      const t = rt && rt.close && rt.close.c;
      if (t) {
        layers[4].mat.uniforms.uRockC.value = t;
        rockBound = true;
      }
    } catch (_) {}
  }

  function init() {
    if (floatOk !== null || !renderer) return;
    try { floatOk = !!(renderer.capabilities.isWebGL2 !== false && renderer.extensions.has('EXT_color_buffer_float')); } catch (_) { floatOk = false; }
    if (!floatOk) return;
    configure();
    for (const L of layers) L.mesh.visible = true;
    try { withTarget(win.rt, () => renderer.compile(winScene, passCam)); withTarget(placeRT, () => renderer.compile(placeScene, passCam)); } catch (_) {}
  }

  function update(dt, ctx) {
    if (disposed || !ctx || !ctx.camera || !terrain.meta) return;
    if (ctx.renderer) renderer = ctx.renderer;
    if (!renderer) return;
    init();
    startAtlases();
    if (!floatOk || !enabled || quality === 0) { hideAll(); return; }
    clock += Math.min(Math.max(dt || 0, 0), 0.1);
    shared.uWind.value.w = clock;
    const taa = env.taaFrame;
    shared.uFrame.value = taa && typeof taa.value === 'number' ? taa.value : 0;
    shared.uJit.value = taa && quality > 0 ? 1 : 0;
    const cam = ctx.camera;
    const cp = cam.position;
    const fl = ctx.flyer;
    const fu = shared.uFocus.value;
    if (fl && fl.pos && ctx.screen !== 'title' && (fl.mode === 'ready' || fl.mode === 'landed' || fl.mode === 'crashed' || (fl.mode === 'canopy' && fl.agl < 3))) fu.set(fl.pos.x, fl.pos.y - 0.6, fl.pos.z, 1);
    else fu.w = 0;
    if (!pressUser) {
      const f2 = shared.uFocus2.value;
      const v = fl && fl.vel ? Math.hypot(fl.vel.x, fl.vel.z) : 0;
      if (fl && fl.pos && fl.mode === 'wingsuit' && fl.agl < 7 && v > 12) f2.set(fl.pos.x, fl.pos.z, 2 + v * 0.05, (1 - fl.agl / 7) * Math.min(1, v / 40) * 0.6);
      else f2.w = 0;
    }
    const near = groundDistance(cp, win.reach || 30);
    stats.near = near;
    if (near > (win.reach || 30) + 2) { hideAll(); return; }
    bindRock();
    const fov = (cam.fov || 70) * Math.PI / 180;
    const H = (ctx.renderer && ctx.renderer.domElement && ctx.renderer.domElement.height) || 1080;
    shared.uPx.value = (2 * Math.tan(fov / 2)) / Math.max(1, H);
    ensureWindow(cp);
    if (seasonChanged()) placeDirty = true;
    let total = 0;
    for (const L of layers) {
      const cfg = L.cfg;
      let on = near < cfg.out[1] + 1;
      if (on && L.k === 5) on = S.snowAmount.value > 0.001 || S.weights.value.z + S.weights.value.w > 0.01;
      if (on && L.k === 6) on = S.weights.value.z < 0.99;
      if (on && L.k === 2) on = S.flowers.value > 0.01 || S.weights.value.y > 0.05;
      const vm = Math.max(0, gd.vmin - 4);
      const rmax = Math.sqrt(Math.max(0, cfg.out[1] * cfg.out[1] - vm * vm)) + cfg.s * 2 + 1;
      const n = on ? upperBound(L.radii, rmax) : 0;
      if (n === 0) on = false;
      L.active = on;
      L.mesh.visible = on;
      if (!on) continue;
      L.mesh.geometry.instanceCount = n;
      total += n;
      const cx = Math.floor(cp.x / cfg.s), cz = Math.floor(cp.z / cfg.s);
      if (cx !== L.cell[0] || cz !== L.cell[1]) {
        L.cell[0] = cx; L.cell[1] = cz;
        placeU.uL.value[L.k].x = cx;
        placeU.uL.value[L.k].y = cz;
        placeDirty = true;
      }
      L.mat.uniforms.uLay.value.set(L.cell[0], L.cell[1], L.N, L.y0);
    }
    for (const L of layers) if (!L.active) { placeU.uL.value[L.k].x = L.cell[0] = 1e6; placeU.uL.value[L.k].y = L.cell[1] = 1e6; }
    stats.instances = total;
    stats.visible = total > 0;
    if (placeDirty && total > 0) runPlacement();
  }

  function setQuality(q) {
    const nq = Math.max(0, Math.min(2, Math.round(Number(q) || 0)));
    if (nq === quality && placeRT) return;
    quality = nq;
    if (floatOk) configure();
  }

  function setWind(x, z, strength) {
    const l = Math.hypot(x || 0, z || 0);
    if (l > 1e-4) shared.uWind.value.set(x / l, z / l, shared.uWind.value.z, shared.uWind.value.w);
    if (Number.isFinite(strength)) shared.uWind.value.z = Math.max(0, Math.min(1.5, strength));
  }

  function setPress(x, z, r) {
    pressUser = Number.isFinite(x) && r > 0;
    if (pressUser) shared.uFocus2.value.set(x, z, r, 1);
    else shared.uFocus2.value.w = 0;
  }

  function setClearings(list) {
    const arr = placeU.uClear.value;
    for (let i = 0; i < NCLEAR; i++) {
      const c = list && list[i];
      if (c && Number.isFinite(c.x)) arr[i].set(c.x, c.z, c.mown || c.r || 0, c.clear || 0);
      else arr[i].set(0, 0, 0, 0);
    }
    placeDirty = true;
  }

  function setDensity(o = {}) {
    const d = placeU.uDens.value, d2 = placeU.uDens2.value;
    if (Number.isFinite(o.grass)) d.x = o.grass;
    if (Number.isFinite(o.flowers)) d.y = o.flowers;
    if (Number.isFinite(o.shrubs)) d.z = o.shrubs;
    if (Number.isFinite(o.pebbles)) d.w = o.pebbles;
    if (Number.isFinite(o.snow)) d2.x = o.snow;
    if (Number.isFinite(o.leaves)) d2.y = o.leaves;
    placeDirty = true;
  }

  function setEnabled(on) {
    enabled = !!on;
    if (!enabled) hideAll();
  }

  function dispose() {
    disposed = true;
    scene.remove(group);
    for (const L of layers) { L.mesh.geometry.dispose(); L.mat.dispose(); }
    for (const g of Object.values(geoCache)) g.dispose();
    for (const a of Object.values(atlases)) a.tex.dispose();
    for (const e of hcache.values()) e.tex.dispose();
    hcache.clear();
    if (placeRT) placeRT.dispose();
    if (win.rt) win.rt.dispose();
    quad.dispose();
    winMat.dispose();
    placeMat.dispose();
    white.dispose();
    grey.dispose();
  }

  function info() {
    const out = { quality, near: +stats.near.toFixed(1), visible: stats.visible, instances: stats.instances, windowRenders: stats.window, placements: stats.place, layers: {} };
    for (const L of layers) out.layers[L.kind] = { on: L.active, count: L.count, N: L.N };
    return out;
  }

  if (opts.snow || opts.ground) setTerrainSource({ snow: opts.snow || null, ground: opts.ground || null });
  init();

  return { group, update, setQuality, setWind, setPress, setClearings, setDensity, setEnabled, setSnowSource, setTerrainSource, dispose, stats: info, loaded, get quality() { return quality; }, debug: { win, layers, winScene, placeScene, get placeRT() { return placeRT; } } };
}
