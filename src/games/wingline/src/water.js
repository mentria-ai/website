import * as THREE from 'three';
import { bcSupported, compressTexture } from './world-tex.js';

const WATER_TEX = new URL('../textures/water/', import.meta.url).href;

const RIVER = [[834,3470],[832,3427],[833,3380],[836,3340],[842,3300],[853,3260],[869,3220],[887,3180],[901,3140],[903,3100],[895,3060],[884,3020],[874,2980],[868,2940],[862,2900],[851,2860],[836,2820],[819,2780],[806,2740],[801,2700],[805,2660],[818,2620],[833,2580],[845,2540],[847,2490],[836,2452],[814,2414],[789,2377],[766,2339],[745,2300],[723,2262],[694,2228],[659,2205],[610,2196],[570,2202],[530,2210],[490,2210],[450,2199],[412,2179],[378,2152],[349,2113],[333,2069],[325,2020],[322,1980],[321,1940],[323,1900],[327,1860],[333,1820],[342,1780],[352,1740],[362,1700],[370,1660],[376,1620],[379,1580],[379,1540],[378,1500],[376,1460],[373,1420],[370,1380],[367,1340],[366,1300],[369,1250],[378,1211],[394,1173],[417,1136],[445,1098],[475,1060],[503,1020],[527,980],[545,940],[559,900],[570,860],[578,820],[584,780],[589,740],[597,700],[611,660],[630,620],[652,580],[669,540],[682,500],[691,460],[696,420],[700,380],[705,340],[714,300],[727,260],[740,220],[752,180],[767,140],[786,100],[806,60],[822,20],[834,-20],[844,-60],[856,-100],[870,-140],[884,-180],[894,-220],[899,-260],[902,-300],[906,-340],[911,-380],[916,-420],[923,-460],[931,-500],[944,-540],[958,-580],[973,-620],[988,-660],[1006,-700],[1025,-740],[1042,-780],[1055,-820],[1063,-860],[1073,-900],[1087,-940],[1106,-980],[1129,-1020],[1152,-1060],[1176,-1100],[1200,-1140],[1225,-1180],[1249,-1220],[1273,-1260],[1293,-1300],[1310,-1340],[1323,-1380],[1331,-1420],[1334,-1460],[1334,-1500],[1332,-1540],[1330,-1580],[1329,-1620],[1327,-1660],[1325,-1700],[1324,-1740],[1325,-1780],[1327,-1820],[1329,-1860],[1329,-1900],[1327,-1940],[1325,-1980],[1322,-2020],[1322,-2060],[1325,-2100],[1331,-2140],[1337,-2180],[1339,-2220],[1337,-2260],[1330,-2300],[1320,-2340],[1309,-2380],[1297,-2420],[1284,-2460],[1272,-2500],[1259,-2540],[1247,-2580],[1238,-2620],[1229,-2660],[1221,-2700],[1211,-2740],[1198,-2780],[1182,-2820],[1165,-2860],[1148,-2900],[1133,-2940],[1118,-2980],[1105,-3020],[1093,-3060],[1084,-3100],[1076,-3140],[1069,-3180],[1060,-3220],[1051,-3260],[1044,-3300],[1044,-3340],[1052,-3380],[1064,-3420],[1074,-3460],[1077,-3500],[1074,-3540],[1067,-3580],[1060,-3620],[1057,-3660],[1058,-3700],[1061,-3740],[1062,-3780],[1062,-3820],[1066,-3860],[1071,-3900],[1068,-3940],[1052,-3980],[1025,-4020],[993,-4060],[962,-4100],[937,-4140],[919,-4180],[908,-4220],[903,-4260],[901,-4300],[900,-4340],[898,-4380],[892,-4420],[881,-4460],[867,-4500],[853,-4540],[840,-4580],[826,-4620],[811,-4660],[798,-4700],[786,-4740],[777,-4780],[768,-4820],[756,-4859],[736,-4896],[706,-4930],[671,-4962],[636,-4995],[607,-5031],[587,-5070],[576,-5110],[571,-5150],[567,-5190],[560,-5230],[548,-5270],[535,-5310],[523,-5350],[517,-5390],[518,-5430],[527,-5470],[542,-5510],[560,-5550],[576,-5590],[585,-5630],[583,-5670],[572,-5710],[557,-5750],[542,-5790],[530,-5830],[524,-5870],[529,-5910],[544,-5950],[565,-5990],[582,-6030],[589,-6070],[584,-6110],[571,-6150],[555,-6190],[542,-6230],[538,-6270],[542,-6310],[553,-6350],[569,-6390],[589,-6430],[610,-6470],[629,-6510],[642,-6550],[648,-6590],[651,-6630],[653,-6670],[655,-6710],[659,-6750],[662,-6790],[665,-6830],[665,-6880],[657,-6927],[643,-6966],[641,-6970]];

export const RIVER_PATH = RIVER;
const RIVER_LIFT = 0.6;

export const FOG_GLSL = `
vec3 envFogExt(vec3 wp, out vec3 inscat) {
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
  inscat = mix(fogColor, fogColor * 0.65 + sunColor * 0.45, glow * 0.45);
  return ext;
}
vec3 envFog(vec3 col, vec3 wp) {
  vec3 inscat;
  vec3 ext = envFogExt(wp, inscat);
  return col * ext + inscat * (1.0 - ext);
}
`;

export const FALL_SITES = [
  { id: 'staubbach', name: 'Staubbach Falls', x: 744, z: -2931, dx: 1, dz: 0.02, w0: 5.5, w1: 40, vol: 1, kind: 'free', v0: 2.8, pool: 1, ice: 1 },
  { id: 'muerrenbach', name: 'Mürrenbach Falls', x: 40, z: 866, dx: 0.93, dz: 0.36, w0: 4, w1: 30, vol: 0.9, kind: 'face', v0: 2.4, pool: 1, ice: 1 },
  { id: 'muerren-south', name: null, x: 48, z: 1443, dx: 0.45, dz: 0.89, w0: 3.5, w1: 22, vol: 0.75, kind: 'face', v0: 2.2, pool: 1, ice: 1 },
  { id: 'spissbach', name: 'Spissbach Falls', x: 641, z: -2195, dx: 0.89, dz: -0.45, w0: 3.5, w1: 20, vol: 0.6, kind: 'free', v0: 2.2, pool: 1, ice: 1 },
  { id: 'spissbach-2', name: null, x: 633, z: -2263, dx: 0.7, dz: -0.71, w0: 2.2, w1: 12, vol: 0.35, kind: 'free', v0: 1.8, pool: 0, ice: 1 },
  { id: 'buchenbach', name: 'Buchenbach Falls', x: 762, z: -1960, dx: 1, dz: 0.08, w0: 3, w1: 24, vol: 0.55, kind: 'free', v0: 2.2, pool: 1, ice: 1 },
  { id: 'hasenbach', name: 'Hasenbach Falls', x: 1745, z: -1970, dx: -1, dz: 0.04, w0: 3.5, w1: 28, vol: 0.7, kind: 'free', v0: 2.4, pool: 1, ice: 1 },
  { id: 'mattenbach', name: 'Mattenbach Falls', x: 1282, z: 1910, dx: -1, dz: 0, w0: 3.5, w1: 18, vol: 0.85, kind: 'face', v0: 2.4, pool: 0, ice: 1 },
  { id: 'mattenbach-2', name: null, x: 1140, z: 1870, dx: -0.96, dz: -0.28, w0: 4, w1: 22, vol: 0.9, kind: 'face', v0: 2.4, pool: 1, ice: 1 },
  { id: 'staldenbach', name: 'Staldenbach Falls', x: 1382, z: 2276, dx: -0.94, dz: 0.34, w0: 4.5, w1: 28, vol: 1, kind: 'face', v0: 2.6, pool: 1, ice: 1 },
  { id: 'maettlibach', name: 'Mättlibach Falls', x: 1728, z: -3636, dx: -0.9, dz: -0.42, w0: 4, w1: 16, vol: 0.9, kind: 'free', v0: 2.4, pool: 1, ice: 1 },
  { id: 'gryfenbach', name: 'Gryfenbach Falls', x: 584, z: -3470, dx: 1, dz: 0, w0: 2.5, w1: 10, vol: 0.5, kind: 'free', v0: 2, pool: 0, ice: 1 },
  { id: 'sefinen', name: 'Sefinen Falls', x: 136, z: 2226, dx: 1, dz: 0, w0: 4, w1: 15, vol: 1, kind: 'face', v0: 3, pool: 1, ice: 1 },
  { id: 'truemmelbach', name: 'Trümmelbach Falls', x: 1424, z: -509, dx: -0.98, dz: -0.17, w0: 3.5, w1: 9, vol: 1, kind: 'gorge', v0: 3.5, pool: 1, ice: 0 }
];

const THREADS = [
  [42, 1240, 0.99, -0.06, 1], [1786, -2330, -0.99, -0.13, 2], [462, -152, 0.9, 0.44, 3], [1338, 1158, -0.96, 0.29, 4],
  [82, 1110, 1, 0, 5], [1168, 1492, -0.95, -0.32, 6], [724, -2751, 0.99, 0.15, 7], [1738, -1800, -1, 0.07, 8],
  [1726, -2160, -0.99, -0.08, 9], [624, -2380, 1, 0, 10], [664, -940, 0.99, -0.14, 11], [1666, -1320, -0.99, -0.09, 12]
];

const MAX_WET = 8;

export const WET_GLSL = `
uniform vec4 wetFall[${MAX_WET}];
uniform vec4 wetDir[${MAX_WET}];
uniform vec4 wetBase[${MAX_WET}];
uniform int wetCount;
uniform float wetIce;
float waterWet(vec3 wp, vec3 n) {
  float w = 0.0;
  for (int i = 0; i < ${MAX_WET}; i++) {
    if (i >= wetCount) break;
    vec4 a = wetFall[i];
    vec4 b = wetDir[i];
    vec4 c = wetBase[i];
    if (wp.y > a.z + 4.0 || wp.y < a.w - 10.0) continue;
    vec2 r = wp.xz - a.xy;
    float along = dot(r, b.xy);
    float lat = dot(r, vec2(-b.y, b.x));
    float reach = length(c.xy - a.xy) + c.z * 1.5;
    float drift = abs(dot(c.xy - a.xy, vec2(-b.y, b.x)));
    if (along < -45.0 || along > reach || abs(lat) > max(b.w * 1.6, c.z * 1.5) + drift + 4.0) continue;
    float t = clamp((a.z - wp.y) / max(a.z - a.w, 1.0), 0.0, 1.0);
    float hw = mix(b.z, b.w, sqrt(t)) * 1.45;
    float latC = dot(wp.xz - mix(a.xy, c.xy, t), vec2(-b.y, b.x));
    float wob = sin(wp.y * 0.11 + latC * 0.35) * 0.16 + sin(wp.y * 0.031 + float(i) * 2.3) * 0.22;
    float la = abs(latC) + wob * hw;
    float streak = 1.0 - smoothstep(hw * 0.35, hw * 1.05, la);
    streak *= 0.8 + 0.2 * sin(latC * 1.9 + sin(wp.y * 0.05) * 1.5);
    streak *= (1.0 - smoothstep(0.78, 0.96, n.y)) * (1.0 - smoothstep(a.z - 1.0, a.z + 2.5, wp.y));
    float spl = 1.0 - smoothstep(c.z * 0.5, c.z * 1.5, distance(wp.xz, c.xy) + wob * c.z * 0.3);
    spl *= 1.0 - smoothstep(a.w + 12.0, a.w + 45.0, wp.y);
    w = max(w, max(streak, spl * 0.8) * c.w);
  }
  return clamp(w, 0.0, 1.0);
}
`;

export function wetUniforms(env) {
  const e = env || {};
  if (!e.waterWet) {
    const arr = () => Array.from({ length: MAX_WET }, () => new THREE.Vector4());
    e.waterWet = { wetFall: { value: arr() }, wetDir: { value: arr() }, wetBase: { value: arr() }, wetCount: { value: 0 }, wetIce: { value: 0 } };
  }
  return e.waterWet;
}

const SEASON_W_GLSL = `
uniform vec4 seasonW;
uniform float flow;
uniform float iceAmt;
uniform float snowAmt;
`;

const LIGHT_GLSL = `
uniform vec3 skyAmb;
uniform vec3 zenith;
uniform vec3 skyHorizon;
uniform sampler2D cloudShadow;
uniform float cloudShadowAmt;
float cloudSun(vec3 wp) {
  return mix(1.0, texture2D(cloudShadow, (wp.xz + 7000.0) / 14000.0).r, cloudShadowAmt);
}
vec3 skyDome(vec3 R) {
  float e = clamp(R.y, 0.0, 1.0);
  return mix(skyHorizon, zenith, smoothstep(0.0, 0.65, e));
}
`;

const RIVER_VERT = `
attribute vec4 rA;
attribute vec4 rB;
attribute vec4 hzA;
attribute vec4 hzB;
attribute vec2 rT;
uniform float drop;
varying vec4 vA;
varying vec4 vB;
varying vec4 vHa;
varying vec4 vHb;
varying vec2 vT;
varying vec3 vW;
void main() {
  vec3 p = position;
  float dr = drop * rB.y;
  p.y -= dr;
  vA = rA;
  vB = vec4(rB.x - dr, rB.y, rB.z, rB.w);
  vHa = hzA;
  vHb = hzB;
  vT = rT;
  vW = p;
  vec3 toCam = cameraPosition - p;
  float d = length(toCam);
  p += toCam / max(d, 1e-3) * min(d * 0.004, 30.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const RIVER_FRAG = `
uniform sampler2D noise;
uniform sampler2D streaks;
uniform sampler2D foamTex;
uniform sampler2D bedTex;
uniform float texOn;
uniform float fogDensity;
uniform float fogHeight;
uniform vec3 fogColor;
uniform vec3 sunDir;
uniform vec3 sunColor;
${FOG_GLSL}
${LIGHT_GLSL}
${SEASON_W_GLSL}
uniform float time;
uniform float detail;
uniform float speedK;
varying vec4 vA;
varying vec4 vB;
varying vec4 vHa;
varying vec4 vHb;
varying vec2 vT;
varying vec3 vW;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float horizonAt(float az) {
  float k = az / 6.2831853 * 8.0;
  k = k < 0.0 ? k + 8.0 : k;
  float i0 = floor(k);
  float f = k - i0;
  float h[8];
  h[0] = vHa.x; h[1] = vHa.y; h[2] = vHa.z; h[3] = vHa.w; h[4] = vHb.x; h[5] = vHb.y; h[6] = vHb.z; h[7] = vHb.w;
  int a = int(mod(i0, 8.0));
  int b = int(mod(i0 + 1.0, 8.0));
  return mix(h[a], h[b], f);
}
void main() {
  float u = vA.x;
  float along = vA.y;
  float hw = vA.z;
  float slope = vA.w;
  float depth = vB.x;
  float vol = vB.y;
  float sunV = vB.z * cloudSun(vW);
  float across = (u - 0.5) * 2.0 * hw;
  float ax = abs(u - 0.5) * 2.0;
  vec4 sw = seasonW / max(seasonW.x + seasonW.y + seasonW.z + seasonW.w, 1e-3);
  float rapid = clamp(slope * 18.0, 0.0, 1.0);
  float speed = (2.2 + slope * 55.0) * speedK;
  float ts = time * speed;
  float warp = texture2D(noise, vec2(across / 47.0, along / 131.0)).a - 0.5;
  float n1 = texture2D(noise, vec2(across / 21.0 + warp * 0.6, (along - ts) / 57.0 + warp * 0.3)).r;
  vec2 q2 = vec2(across / 8.3 + 0.37 + warp * 0.4, (along - ts * 1.12) / 19.0);
  vec2 q3 = vec2(across / 3.3 + 0.71, (along - ts * 1.25) / 6.1);
  float n2 = texture2D(noise, q2).g;
  float n3 = texture2D(noise, q3).b;
  float e = 0.35;
  vec2 g2 = vec2(texture2D(noise, q2 + vec2(e / 8.3, 0.0)).g - n2, texture2D(noise, q2 + vec2(0.0, e / 19.0)).g - n2);
  vec2 g3 = vec2(texture2D(noise, q3 + vec2(e / 3.3, 0.0)).b - n3, texture2D(noise, q3 + vec2(0.0, e / 6.1)).b - n3);
  float rough = (0.55 + rapid * 1.6) * detail * mix(1.0, 0.45, sw.z) * mix(1.0, 0.75, sw.y);
  vec2 g = (g2 * 1.2 + g3 * 0.8) / e * rough;
  vec2 t = normalize(vT);
  vec2 b = vec2(-t.y, t.x);
  vec3 n = normalize(vec3(0.0, 1.0, 0.0) - vec3(b.x, 0.0, b.y) * g.x * 0.9 - vec3(t.x, 0.0, t.y) * g.y * 0.9);
  float expose = dot(sw, vec4(0.16, 0.45, 0.3, 0.03));
  float rock = 0.0, rockTop = 0.0, foamR = 0.0, wake = 0.0;
  if (detail > 0.7) {
    vec2 cs = vec2(4.6, 6.5);
    vec2 ci = floor(vec2(across, along) / cs);
    for (int j = -2; j <= 0; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 c = ci + vec2(float(i), float(j));
        float hsh = hash12(c + 17.0);
        if (hsh > 0.42 + 0.3 * rapid) continue;
        vec2 o = hash22(c);
        vec2 ctr = (c + 0.2 + o * 0.6) * cs;
        float rr = 0.45 + 1.25 * hash12(c + 3.7);
        if (abs(ctr.x) > hw - rr * 0.6) continue;
        vec2 dlt = vec2(across, along) - ctr;
        float ang = atan(dlt.y, dlt.x);
        float lump = 1.0 + 0.22 * sin(ang * 3.0 + hsh * 17.0) + 0.12 * sin(ang * 5.0 + hsh * 31.0);
        float dd = length(dlt * vec2(1.0, 0.85)) / lump;
        float sub = step(expose, hash12(c + 9.1));
        float top = (1.0 - smoothstep(rr * 0.72, rr * 0.98, dd)) * (1.0 - sub);
        rock = max(rock, top);
        rockTop = max(rockTop, top * (1.0 - smoothstep(0.0, rr * 0.9, dd)));
        float ring = (1.0 - smoothstep(rr * 0.9, rr * (1.6 + sub), dd)) * (1.0 - top);
        float dy = dlt.y;
        foamR = max(foamR, ring * mix(0.2, 1.0, smoothstep(0.2, -0.7, dy / rr)));
        if (dy > 0.0) {
          float wd = rr * (0.95 + dy * 0.06);
          float qx = dlt.x / wd;
          float wk = exp(-qx * qx * 1.8) * exp(-dy / (rr * 6.0 + 3.0));
          wake = max(wake, wk);
        } else {
          float pw = (1.0 - smoothstep(0.0, rr * 0.7, -dy)) * (1.0 - smoothstep(rr * 0.6, rr * 1.3, abs(dlt.x)));
          foamR = max(foamR, pw * 0.7 * sub);
        }
      }
    }
  }
  float big = texture2D(noise, vec2(across / 90.0 + 0.11, along / 410.0 + 0.29)).r;
  float camD = length(cameraPosition - vW);
  float tn = texOn * (1.0 - smoothstep(70.0, 320.0, camD));
  vec3 wwC = vec3(0.6);
  vec3 bedC = vec3(0.2);
  if (tn > 0.001) {
    wwC = texture2D(foamTex, vec2((across + warp * 2.0) / 4.2, (along - ts * 0.92) / 9.5)).rgb;
    bedC = texture2D(bedTex, vW.xz / 3.2).rgb;
  }
  float wwL = dot(wwC, vec3(0.2126, 0.7152, 0.0722));
  float sA = texture2D(streaks, vec2(across / 13.0 + warp * 0.12, (along - ts) / 70.0)).r;
  float sB = texture2D(streaks, vec2(across / 5.5 + 0.37, (along - ts * 1.15) / 26.0 + 0.21)).r;
  float sF = sA * 0.62 + sB * 0.38;
  float bank = smoothstep(0.72, 0.98, ax) * (0.3 + 0.7 * rapid) * (0.6 + 0.4 * n1);
  float dens = (0.02 + 0.25 * rapid) * (0.5 + 0.5 * vol) * mix(0.45, 1.0, smoothstep(0.3, 0.7, big)) + bank * 0.36 + wake * 0.8 + foamR * 0.5;
  dens = clamp(dens, 0.0, 0.95);
  float foam = smoothstep(0.66 - 0.4 * dens, 0.92 - 0.3 * dens, sF) * smoothstep(0.02, 0.4, dens);
  foam = max(foam, foamR * smoothstep(0.25, 0.65, sB) * 0.75);
  foam *= dot(sw, vec4(0.85, 0.5, 0.3, 1.1));
  foam = clamp(mix(foam, foam * smoothstep(0.3, 0.8, wwL) * 1.3, tn * 0.6), 0.0, 1.0);
  foam *= mix(0.55, 1.0, foam) * mix(0.7, 1.0, sB);
  vec3 V = cameraPosition - vW;
  float dist = length(V);
  V /= dist;
  vec3 nr = normalize(mix(vec3(0.0, 1.0, 0.0), n, 0.45));
  float cosv = max(dot(nr, V), 0.0);
  float fres = 0.02 + 0.68 * pow(clamp(1.0 - cosv, 0.0, 1.0), 5.0);
  vec3 R = reflect(-V, nr);
  float rEl = asin(clamp(R.y, -1.0, 1.0));
  float hz = horizonAt(atan(R.z, R.x));
  vec3 sky = skyDome(R);
  vec3 wallA = mix(vec3(0.045, 0.06, 0.04), vec3(0.2, 0.19, 0.17), smoothstep(0.05, 0.55, rEl));
  wallA = mix(wallA, vec3(0.17, 0.19, 0.22), clamp(sw.z * smoothstep(0.1, 0.6, rEl) + sw.w * 0.25 * smoothstep(0.3, 0.8, rEl), 0.0, 1.0));
  wallA = mix(wallA, vec3(0.2, 0.14, 0.06), sw.y * (1.0 - smoothstep(0.1, 0.4, rEl)) * 0.6);
  vec3 wall = wallA * (skyAmb * 0.9 + sunColor * 0.55);
  vec3 refl = mix(wall, sky, smoothstep(hz - 0.12, hz + 0.12, rEl));
  vec3 bodyA = vec3(0.056, 0.1, 0.1) * sw.x + vec3(0.035, 0.085, 0.09) * sw.y + vec3(0.006, 0.016, 0.026) * sw.z + vec3(0.11, 0.105, 0.085) * sw.w;
  vec3 light = sunColor * sunV * max(sunDir.y, 0.0) * 0.85 + skyAmb * 0.85;
  vec3 body = bodyA * light;
  float shallowK = tn * (1.0 - smoothstep(0.05, 0.45, depth)) * dot(sw, vec4(0.5, 0.6, 0.7, 0.25));
  body = mix(body, bedC * mix(vec3(0.4, 0.55, 0.55), vec3(0.3, 0.42, 0.5), sw.z) * light * 0.38, shallowK);
  float spec = pow(max(dot(R, sunDir), 0.0), 600.0) * 1.2 * sunV * detail * (1.0 - foam);
  fres *= 1.0 - 0.4 * sw.z;
  vec3 col = mix(body, refl, fres) + sunColor * spec;
  vec3 white = (sunColor * sunV * max(sunDir.y, 0.2) * 0.95 + skyAmb * 0.95) * 0.82;
  col = mix(col, white * mix(vec3(1.0), clamp(wwC / 0.62, 0.7, 1.25), tn), foam * 0.9);
  vec3 rockC = mix(vec3(0.07, 0.072, 0.07), vec3(0.15, 0.145, 0.13), smoothstep(0.0, 0.8, rockTop) * (1.0 - sw.w) * (0.75 + 0.5 * n2)) * (sunColor * sunV * 0.8 + skyAmb * 0.9);
  rockC = mix(rockC, white * 1.05, sw.z * smoothstep(0.45, 0.8, rockTop) * snowAmt * 0.8);
  col = mix(col, rockC, rock);
  float clarity = dot(sw, vec4(0.9, 0.84, 0.95, 0.94));
  float shoreA = smoothstep(-0.05, 0.22, depth);
  float a = mix(clarity, 0.97, smoothstep(0.25, 1.6, depth)) * shoreA;
  a = max(a, (foam * 0.85 + rock) * smoothstep(-0.05, 0.12, depth));
  float wetW = mix(0.56, 1.08, smoothstep(0.1, 0.72, flow)) + (big - 0.5) * 0.2;
  float bar = smoothstep(wetW - 0.06, wetW + 0.06, ax + (n1 - 0.5) * 0.18) * vol * smoothstep(-0.3, 0.05, depth);
  vec3 barA = mix(vec3(0.28, 0.27, 0.25), vec3(0.42, 0.4, 0.37), n3);
  float bedL = dot(bedC, vec3(0.2126, 0.7152, 0.0722));
  barA = mix(barA, mix(vec3(bedL), bedC, 0.35) * 1.65, tn);
  vec3 barC = barA * (sunColor * sunV * max(sunDir.y, 0.2) * 0.85 + skyAmb * 0.9);
  barC = mix(barC, vec3(0.86, 0.88, 0.92) * (sunColor * sunV * max(sunDir.y, 0.2) + skyAmb * 0.95), sw.z * snowAmt);
  float wetEdge = smoothstep(wetW - 0.12, wetW - 0.04, ax) * (1.0 - bar);
  col = mix(col, col * 0.75 + white * 0.12, wetEdge * 0.5);
  col = mix(col, barC, bar);
  a = mix(a, 0.96 * smoothstep(-0.3, 0.05, depth), bar);
  float sx = ax / max(wetW, 0.3);
  float t0 = 0.7 + (n1 - 0.5) * 0.22 + (n2 - 0.5) * 0.08;
  float iceK = sw.z * iceAmt * (1.0 - bar) * smoothstep(-0.4, 0.1, depth);
  float shelf = iceK * smoothstep(t0, t0 + 0.035, sx);
  float rim = iceK * (smoothstep(t0 - 0.05, t0, sx) - smoothstep(t0 + 0.01, t0 + 0.04, sx));
  col *= 1.0 - 0.4 * clamp(rim, 0.0, 1.0);
  vec3 iceC = mix(vec3(0.36, 0.46, 0.54), vec3(0.86, 0.89, 0.93), smoothstep(t0 + 0.02, t0 + 0.2, sx + (n3 - 0.5) * 0.1)) * (sunColor * sunV * max(sunDir.y, 0.2) + skyAmb * 0.95);
  col = mix(col, iceC, shelf);
  a = mix(a, 1.0, shelf);
  col = envFog(col, vW);
  float near = smoothstep(30.0, 400.0, dist);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * mix(0.92, 1.0, near));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const FALL_VERT = `
attribute vec3 aCen;
attribute vec4 aA;
attribute vec4 aB;
attribute vec4 aC;
attribute vec4 aD;
attribute vec3 aN;
attribute float aS;
uniform float time;
uniform float threads;
uniform vec2 wind;
${SEASON_W_GLSL}
varying vec4 vA;
varying vec4 vB;
varying vec3 vW;
varying vec3 vN;
varying float vWid;
varying float vIce;
varying float vTrk;
void main() {
  float t01 = aA.w;
  vec4 sw = seasonW / max(seasonW.x + seasonW.y + seasonW.z + seasonW.w, 1e-3);
  float lipS = dot(sw, vec4(1.0, 0.55, 0.25, 2.0));
  float baseS = dot(sw, vec4(1.0, 0.5, 0.2, 1.78));
  float thr = aB.w < 0.0 ? 1.0 : smoothstep(aB.w - 0.7, aB.w + 0.3, threads);
  float iceVis = aB.w < 6.5 ? 1.0 : 0.0;
  float ice = iceAmt * step(0.25, aD.z);
  float smear = iceAmt * step(0.75, aD.z);
  float vis = max(thr, smear * iceVis);
  if (vis < 0.003 || (aD.w > 0.5 && ice > 0.97)) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
  if (aD.w > 1.5) {
    vec3 c0 = aCen;
    vec3 toC = cameraPosition - c0;
    vec3 hz = normalize(vec3(toC.x, 0.0, toC.z) + vec3(1e-4, 0.0, 0.0));
    vec3 rt = vec3(-hz.z, 0.0, hz.x);
    float drift = sin(time * 0.21 + aB.x * 9.0) * 0.08 + time * 0.0;
    float sR = aD.x * (0.85 + 0.15 * sin(time * 0.17 + aB.x * 5.0));
    float sH = aD.y;
    vec3 sp = c0 + rt * (aA.x * sR) + vec3(0.0, aA.w * sH, 0.0) + vec3(wind.x, 0.0, wind.y) * aA.w * sH * 0.25 + rt * drift * sR * aA.w;
    float mistK = (0.35 + 0.65 * clamp(flow / 0.7, 0.0, 1.4)) * (1.0 - iceAmt * 0.85);
    vA = vec4(aA.x, aA.y, aA.w, 2.0);
    vB = vec4(aB.x, aB.y * vis * mistK, 1.0, aS);
    vWid = sR;
    vIce = 0.0;
    vTrk = 0.0;
    vN = vec3(0.0, 1.0, 0.0);
    vW = sp;
    gl_Position = projectionMatrix * viewMatrix * vec4(sp, 1.0);
    return;
  }
  float g = aD.w > 0.5 ? pow(t01, 0.8) : pow(t01, 1.4);
  float trk = max(0.0, ice - smear);
  float wNow = mix(aD.x * mix(mix(lipS, 0.28, trk), 0.9, smear), aD.y * mix(mix(baseS, 0.12, trk), 0.7, smear), g);
  float wMax = mix(aD.x * 2.0, aD.y * 1.78, g);
  float k = clamp(wNow / max(wMax, 0.01), 0.03, 1.0);
  vec3 p = aCen + (position - aCen) * k;
  float free = 1.0 - aB.z;
  float d = aA.y;
  float veil = aD.w;
  float amp = (0.011 * d + 0.00006 * d * d) * free * (1.0 + veil * 0.6) * (1.0 - ice * 0.85) * (1.0 + max(0.0, 0.7 - flow) * 1.2);
  float ph = time * 0.62 - aA.z * 0.5 + aB.x * 6.28;
  float sw1 = sin(ph) * 0.6 + sin(ph * 0.57 + 1.7) * 0.4;
  float sw2 = 0.5 + 0.5 * sin(ph * 0.73 + 0.9);
  vec3 O = vec3(aC.x, 0.0, aC.y);
  vec3 L = vec3(aC.z, 0.0, aC.w);
  p += L * sw1 * amp * (0.7 + 0.3 * sin(aA.x * 1.3 + time * 0.4)) + O * sw2 * amp * 0.6 + vec3(wind.x, 0.0, wind.y) * amp * 0.35;
  vA = vec4(aA.x, aA.z, t01, veil);
  vB = vec4(aB.x, aB.y * vis, aB.z, aS);
  vWid = wNow;
  vIce = smear;
  vTrk = trk;
  vN = aN;
  vW = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FALL_FRAG = `
uniform sampler2D streaks;
uniform float fogDensity;
uniform float fogHeight;
uniform vec3 fogColor;
uniform vec3 sunDir;
uniform vec3 sunColor;
${FOG_GLSL}
${LIGHT_GLSL}
${SEASON_W_GLSL}
uniform float time;
uniform float rainbow;
varying vec4 vA;
varying vec4 vB;
varying vec3 vW;
varying vec3 vN;
varying float vWid;
varying float vIce;
varying float vTrk;
vec3 spectrum(float x) {
  x = clamp(x, 0.0, 1.0);
  vec3 c = clamp(vec3(abs(x * 6.0 - 3.0) - 1.0, 2.0 - abs(x * 6.0 - 2.0), 2.0 - abs(x * 6.0 - 4.0)), 0.0, 1.0);
  return c.bgr;
}
void main() {
  float across = vA.x;
  float tof = vA.y;
  float t01 = vA.z;
  float veil = vA.w;
  float seed = vB.x;
  float vis = vB.y;
  float contact = vB.z;
  float sunV = vB.w * cloudSun(vW);
  float ax = abs(across);
  float um = across * 0.5 * vWid;
  float brk = mix(smoothstep(0.02, 0.5, t01), 0.85 * smoothstep(0.0, 0.3, t01), contact);
  float wv = texture2D(streaks, vec2(seed * 7.0, tof * 0.045 + seed)).a - 0.5;
  float umw = um + wv * (1.5 + vWid * 0.18) * (0.3 + brk) * (1.0 + contact * 0.8);
  float U = umw / mix(9.0, 20.0, contact) + seed * 5.0;
  float v = tof - time;
  float strands = texture2D(streaks, vec2(U, v * 0.33)).r;
  float clumps = texture2D(streaks, vec2(U * 1.25 + 0.37, v * 1.55 + seed)).g;
  float spr = texture2D(streaks, vec2(U * 0.9 + seed, (tof * 0.6 - time * 0.45) * 1.1)).b;
  float billow = texture2D(streaks, vec2(U * 0.22 + seed, (tof * 0.5 - time * 0.3) * 0.35)).a;
  float u = U;
  float a;
  float farF = smoothstep(350.0, 1600.0, length(cameraPosition - vW));
  float edgeN = texture2D(streaks, vec2(seed * 3.0 + step(0.0, across) * 0.5, tof * 0.9 - time * 0.05)).a;
  if (veil > 1.5) {
    float hy = t01;
    float q1 = texture2D(streaks, vec2(across * 0.22 + seed, hy * 0.35 - time * 0.035)).a;
    float q2 = texture2D(streaks, vec2(across * 0.5 + seed * 3.0 + time * 0.01, hy * 0.8 - time * 0.06)).b;
    float shape = 1.0 - smoothstep(0.2, 1.0, length(vec2(across, (hy - 0.36) * 1.5)) + (q1 - 0.5) * 0.8);
    a = shape * (0.1 + 0.32 * smoothstep(0.3, 0.85, q1 * 0.65 + q2 * 0.45)) * smoothstep(0.0, 0.3, hy);
    a *= vis;
    vec3 Vm = cameraPosition - vW;
    float dm = length(Vm);
    a *= smoothstep(2.0, 14.0, dm) * (1.0 - smoothstep(900.0, 1500.0, dm));
    if (a < 0.004) discard;
    float back = pow(max(dot(-Vm / dm, sunDir), 0.0), 4.0);
    vec3 col = vec3(0.86, 0.88, 0.9) * (sunColor * sunV * (0.55 + 0.35 * max(sunDir.y, 0.0) + back * 0.45) + skyAmb * 0.95);
    if (rainbow > 0.0) {
      float th = degrees(acos(clamp(dot(Vm / dm, sunDir), -1.0, 1.0)));
      float bow = smoothstep(39.8, 41.0, th) * (1.0 - smoothstep(42.0, 43.2, th));
      col += spectrum(1.0 - (th - 40.3) / 2.6) * sunColor * sunV * bow * rainbow * 0.35 * q1;
    }
    col = envFog(col, vW);
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  if (veil < 0.5) {
    float colI = floor(U * 5.0);
    float ph = fract(sin(colI * 12.9898 + seed * 78.233) * 43758.5453);
    float fc = fract((tof - time) * (0.85 + ph * 1.5) + ph * 7.0);
    float cf = fract(U * 5.0);
    float comet = pow(fc, 2.0) * (1.0 - smoothstep(0.88, 0.99, fc)) * smoothstep(0.0, 0.45, cf) * (1.0 - smoothstep(0.55, 1.0, cf));
    float mid = brk * (1.0 - smoothstep(0.6, 0.95, t01));
    float low = smoothstep(0.6, 0.95, t01) * (1.0 - contact);
    float cov = mix(0.86, mix(0.44, 0.4, contact), brk) * (1.0 - low * 0.35);
    float nn = strands * 0.6 + clumps * 0.45 * brk + (1.0 - brk) * 0.22 + (comet - 0.3) * 0.42 * mid * (0.6 + 0.4 * strands);
    float body = smoothstep(1.0 - cov - 0.12, 1.0 - cov + 0.16, nn);
    float fill = brk * (0.26 + 0.34 * billow * (0.6 + 0.8 * spr) + farF * 0.3) * (1.0 - contact * 0.5 * (1.0 - farF));
    float edge = 1.0 - smoothstep(min(0.93, 0.6 - 0.22 * brk + (edgeN - 0.5) * 0.75 * (0.25 + brk)), 1.0, ax);
    a = max(body * mix(0.9, 0.72, brk), fill) * edge;
  } else {
    float edge = 1.0 - smoothstep(0.1, 1.0, ax + (billow - 0.5) * 0.5 + (edgeN - 0.5) * 0.4);
    float low = smoothstep(0.45, 0.9, t01);
    a = (0.16 + 0.6 * smoothstep(0.38, 0.82, billow * 0.62 + spr * 0.5)) * edge * smoothstep(0.2, 0.6, t01) * mix(0.65, 1.0, low) * (1.0 - contact * 0.65);
  }
  a *= smoothstep(0.0, 0.012, t01) * vis * (1.0 - 0.45 * vTrk);
  a *= 1.0 - smoothstep(0.9, 1.0, t01) * (1.0 - contact) * 0.7;
  vec3 V = cameraPosition - vW;
  float dist = length(V);
  V /= dist;
  a *= smoothstep(1.5, 12.0, dist);
  float iceK = vIce * contact;
  float rib = 0.5;
  if (veil < 0.5 && iceK > 0.01) {
    rib = texture2D(streaks, vec2(u * 0.6, tof * 0.05 + seed)).r;
    float ia = (1.0 - smoothstep(0.55 + 0.3 * rib, 1.0, ax)) * smoothstep(0.0, 0.02, t01);
    a = mix(a, ia * 0.96, iceK);
  }
  if (a < 0.004) discard;
  vec3 N = normalize(vN);
  N *= sign(dot(N, V) + 1e-4);
  float ndl = max(dot(N, sunDir), 0.0);
  float wrap = 0.35 + 0.65 * ndl;
  float back = pow(max(dot(-V, sunDir), 0.0), 4.0);
  vec3 alb = vec3(0.84, 0.86, 0.88);
  vec3 col = alb * (sunColor * sunV * (wrap * 0.84 + back * 0.3) + skyAmb * 0.92);
  col *= mix(0.72, 1.0, smoothstep(0.0, 0.07, t01));
  col *= mix(0.86, 1.05, strands * (1.0 - veil)) * mix(1.0, 0.9, veil);
  if (iceK > 0.01) {
    float face = abs(dot(N, V));
    vec3 iceA = mix(vec3(0.7, 0.78, 0.85), vec3(0.26, 0.42, 0.48), face * face * 0.5 * (0.5 + 0.5 * rib));
    iceA *= 0.8 + 0.35 * rib;
    vec3 iceCol = iceA * (sunColor * sunV * (0.25 + 0.6 * ndl) + skyAmb * 0.95);
    iceCol += sunColor * sunV * pow(max(dot(reflect(-V, N), sunDir), 0.0), 40.0) * 0.08;
    col = mix(col, iceCol, iceK);
  }
  if (rainbow > 0.0) {
    float th = degrees(acos(clamp(dot(V, sunDir), -1.0, 1.0)));
    float bow = smoothstep(39.8, 41.0, th) * (1.0 - smoothstep(42.0, 43.2, th));
    col += spectrum(1.0 - (th - 40.3) / 2.6) * sunColor * sunV * bow * rainbow * (veil > 0.5 ? 0.32 * billow : 0.05 * brk) * (1.0 - iceK);
  }
  col = envFog(col, vW);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const POOL_VERT = `
attribute vec4 pA;
attribute vec2 pC;
varying vec4 vP;
varying vec2 vC;
varying vec3 vW;
void main() {
  vP = pA;
  vC = pC;
  vW = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const POOL_FRAG = `
uniform sampler2D noise;
uniform sampler2D poolTex;
uniform float texOn;
uniform float fogDensity;
uniform float fogHeight;
uniform vec3 fogColor;
uniform vec3 sunDir;
uniform vec3 sunColor;
${FOG_GLSL}
${LIGHT_GLSL}
${SEASON_W_GLSL}
uniform float time;
varying vec4 vP;
varying vec2 vC;
varying vec3 vW;
void main() {
  float r = vP.x;
  float depth = vP.y;
  float sunV = vP.z * cloudSun(vW);
  float strength = vP.w;
  vec2 d = vW.xz - vC;
  float ang = atan(d.y, d.x);
  float ring = texture2D(noise, vec2(r * 1.6 - time * 0.23, ang * 0.48)).r;
  float fine = texture2D(noise, vec2(vW.x * 0.21 + time * 0.05, vW.z * 0.21 - time * 0.07)).g;
  float splash = (1.0 - smoothstep(0.12, 0.55, r)) * strength;
  float foam = clamp(splash * (0.7 + 0.5 * fine) + smoothstep(0.55, 0.85, ring * 0.7 + fine * 0.5) * (1.0 - smoothstep(0.3, 1.0, r)) * strength, 0.0, 1.0);
  foam *= mix(1.0, 0.5, iceAmt) * mix(0.55, 1.0, flow);
  float camD = length(cameraPosition - vW);
  float tn = texOn * (1.0 - smoothstep(60.0, 300.0, camD));
  vec3 wwC = vec3(0.6);
  if (tn > 0.001) {
    vec2 rr = vec2(cos(ang), sin(ang)) * (r * 9.0 + time * 0.35);
    wwC = texture2D(poolTex, (vW.xz + rr) / 4.5).rgb;
    float wwL = dot(wwC, vec3(0.2126, 0.7152, 0.0722));
    foam = clamp(mix(foam, foam * smoothstep(0.3, 0.7, wwL) * 1.5, tn * 0.8), 0.0, 1.0);
  }
  vec3 V = normalize(cameraPosition - vW);
  vec3 n = normalize(vec3((fine - 0.5) * 0.25, 1.0, (ring - 0.5) * 0.25));
  float fres = 0.02 + 0.98 * pow(clamp(1.0 - dot(n, V), 0.0, 1.0), 5.0);
  vec3 R = reflect(-V, n);
  vec3 light = sunColor * sunV * max(sunDir.y, 0.2) + skyAmb;
  vec3 body = vec3(0.05, 0.09, 0.085) * light;
  vec3 col = mix(body, skyDome(R) * 0.7, fres);
  vec3 white = light * 0.8 * mix(vec3(1.0), clamp(wwC / 0.62, 0.7, 1.25), tn);
  col = mix(col, white, clamp(foam + 1.0 - smoothstep(-0.05, 0.25, depth), 0.0, 1.0));
  vec3 iceC = mix(vec3(0.66, 0.72, 0.78), vec3(0.88, 0.9, 0.93), fine) * light * 0.95;
  col = mix(col, iceC, iceAmt);
  float wetA = smoothstep(-0.05, 0.25, depth) * mix(0.9, 1.0, foam);
  float dryA = foam * 0.55 * smoothstep(0.3, 0.75, fine * 0.7 + ring * 0.5) * (1.0 - smoothstep(0.3, 0.6, r));
  float a = max(wetA, dryA * (1.0 - iceAmt * 0.6)) * (1.0 - smoothstep(0.75, 1.0, r));
  if (a < 0.004) discard;
  col = envFog(col, vW);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const ICE_VERT = `
attribute vec3 iAnc;
attribute vec2 iG;
attribute vec3 iN;
uniform float iceAmt;
varying vec3 vW;
varying vec3 vN;
varying float vR;
void main() {
  float grow = smoothstep(iG.x * 0.85, iG.x * 0.85 + 0.15, iceAmt);
  vec3 p = iAnc + (position - iAnc) * grow;
  vW = p;
  vN = iN;
  vR = iG.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const ICE_FRAG = `
uniform sampler2D streaks;
uniform sampler2D iceTex;
uniform float texOn;
uniform float fogDensity;
uniform float fogHeight;
uniform vec3 fogColor;
uniform vec3 sunDir;
uniform vec3 sunColor;
${FOG_GLSL}
${LIGHT_GLSL}
varying vec3 vW;
varying vec3 vN;
varying float vR;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  vec3 N0 = normalize(vN);
  vec2 rq = vec2(vW.x * 0.21 + vW.z * 0.21, vW.y * 0.018);
  float rib = texture2D(streaks, rq).r;
  float rib2 = texture2D(streaks, rq * 2.7 + 0.31).r;
  vec3 tg = normalize(vec3(-N0.z, 0.0, N0.x) + 1e-4);
  vec3 N = normalize(N0 + tg * ((rib - 0.5) * 0.9 + (rib2 - 0.5) * 0.5));
  float face = abs(dot(N, V));
  float core = face * face * face * (0.35 + 0.65 * rib);
  vec3 alb = mix(vec3(0.74, 0.82, 0.88), vec3(0.3, 0.46, 0.52), core * 0.6);
  alb = mix(alb, vec3(0.86, 0.9, 0.93), (1.0 - face) * 0.5);
  alb *= 0.82 + 0.3 * rib2;
  if (texOn > 0.5) {
    vec3 it = texture2D(iceTex, vec2((vW.x + vW.z) / 7.0, vW.y / 9.0)).rgb;
    alb = mix(alb, it * vec3(0.94, 0.96, 0.98), 0.55 * (1.0 - smoothstep(80.0, 400.0, length(cameraPosition - vW))));
  }
  float ndl = max(dot(N, sunDir), 0.0);
  float sv = vR * cloudSun(vW);
  vec3 col = alb * (sunColor * (0.12 + 0.55 * ndl) * sv + skyAmb * 1.0);
  col += sunColor * sv * pow(max(dot(reflect(-V, N), sunDir), 0.0), 60.0) * 0.12 * (0.5 + rib2);
  col = envFog(col, vW);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

function periodicNoise(px, py, seed) {
  const g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = hash(i * 1.37 + seed * 91.1);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
    const a = g[y0 * px + x0], b = g[y0 * px + x1], c = g[y1 * px + x0], d = g[y1 * px + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function fbmField(N, oct, seed) {
  const fns = oct.map(([px, py], k) => [periodicNoise(px, py, seed * 7 + k), px, py]);
  const amps = oct.map((_, k) => Math.pow(0.55, k));
  const tot = amps.reduce((s, a) => s + a, 0);
  const out = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let v = 0;
    for (let k = 0; k < fns.length; k++) { const f = fns[k]; v += f[0]((i / N) * f[1], (j / N) * f[2]) * amps[k]; }
    out[j * N + i] = v / tot;
  }
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < out.length; i++) { const v = out[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / Math.max(1e-6, hi - lo);
  return out;
}

function dataTex(chans, N, aniso) {
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 4; c++) data[i * 4 + c] = Math.round(Math.max(0, Math.min(1, chans[c][i])) * 255);
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

function buildNoise() {
  const N = 128;
  return dataTex([
    fbmField(N, [[4, 4], [8, 8], [16, 16], [32, 32]], 1),
    fbmField(N, [[8, 8], [16, 16], [32, 32], [64, 64]], 2),
    fbmField(N, [[16, 16], [32, 32], [64, 64], [128, 128]], 3),
    fbmField(N, [[2, 2], [4, 4], [8, 8], [16, 16]], 4)
  ], N, 4);
}

function buildStreaks() {
  const N = 256;
  const g0 = fbmField(N, [[6, 6], [12, 12], [24, 24]], 12);
  const cl = g0.map((v) => Math.max(0, Math.min(1, (v - 0.42) * 2.4)));
  return dataTex([
    fbmField(N, [[8, 1], [16, 2], [32, 3], [64, 4]], 11),
    cl,
    fbmField(N, [[16, 16], [32, 32], [64, 64], [128, 128]], 13),
    fbmField(N, [[3, 3], [6, 6], [12, 12]], 14)
  ], N, 4);
}

function catmull(pts, spacing) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(1, Math.round(len / spacing));
    for (let s = 0; s < n; s++) {
      const t = s / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}

function envU(env, key, v) { return env && env[key] ? env[key] : { value: v }; }

const ACROSS = [0, 0.18, 0.5, 0.82, 1];
const AZ = 8;

export function createWater(scene, terrain, env) {
  const fogColor = envU(env, 'fogColor', new THREE.Color(0.7, 0.78, 0.88));
  const sunColor = envU(env, 'sunColor', new THREE.Color(1, 0.96, 0.9));
  const sunDir = envU(env, 'sunDir', new THREE.Vector3(0.52, 0.7, 0.49).normalize());
  const fogDensity = envU(env, 'fogDensity', 0.00008);
  const fogHeight = envU(env, 'fogHeight', 700);
  const zenith = envU(env, 'skyZenith', new THREE.Color(0.16, 0.32, 0.72));
  const skyHorizon = envU(env, 'skyHorizon', new THREE.Color(0.9, 1.05, 1.4));
  const skyAmb = envU(env, 'skyAmbient', new THREE.Color(0.42, 0.5, 0.66));
  const wet = wetUniforms(env);
  const time = { value: 0 };
  const seasonW = { value: new THREE.Vector4(1, 0, 0, 0) };
  const flow = { value: 0.7 };
  const iceAmt = { value: 0 };
  const snowAmt = { value: 0 };
  const threads = { value: 3 };
  const wind = { value: new THREE.Vector2(0.4, 1) };
  const noise = buildNoise();
  const streakTex = buildStreaks();
  const group = new THREE.Group();
  group.name = 'water';
  scene.add(group);
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  white.needsUpdate = true;
  const cloudShadow = { value: white };
  const cloudShadowAmt = { value: 0 };
  const grey = new THREE.DataTexture(new Uint8Array([150, 156, 158, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  grey.needsUpdate = true;
  const texU = { foamTex: { value: grey }, bedTex: { value: grey }, poolTex: { value: grey }, iceTex: { value: grey }, texOn: { value: 0 } };
  const common = { time, sunDir, sunColor, fogColor, zenith, skyHorizon, fogDensity, fogHeight, skyAmb, seasonW, flow, iceAmt, snowAmt, cloudShadow, cloudShadowAmt, foamTex: texU.foamTex, bedTex: texU.bedTex, poolTex: texU.poolTex, texOn: texU.texOn };

  const riverMat = new THREE.ShaderMaterial({
    vertexShader: RIVER_VERT,
    fragmentShader: RIVER_FRAG,
    transparent: true,
    depthWrite: false,
    uniforms: Object.assign({ noise: { value: noise }, streaks: { value: streakTex }, detail: { value: 1 }, drop: { value: 0 }, speedK: { value: 1 } }, common)
  });
  const fallMat = new THREE.ShaderMaterial({
    vertexShader: FALL_VERT,
    fragmentShader: FALL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: Object.assign({ streaks: { value: streakTex }, threads, wind, rainbow: { value: 1 } }, common)
  });
  const poolMat = new THREE.ShaderMaterial({
    vertexShader: POOL_VERT,
    fragmentShader: POOL_FRAG,
    transparent: true,
    depthWrite: false,
    uniforms: Object.assign({ noise: { value: noise } }, common)
  });
  const iceMat = new THREE.ShaderMaterial({
    vertexShader: ICE_VERT,
    fragmentShader: ICE_FRAG,
    uniforms: { streaks: { value: streakTex }, iceTex: texU.iceTex, texOn: texU.texOn, iceAmt, sunDir, sunColor, fogColor, fogDensity, fogHeight, skyAmb, zenith, skyHorizon, cloudShadow, cloudShadowAmt }
  });

  const river = { pts: null, mesh: null, chunks: [], probe: 0, tan: [], half: [] };
  const sites = FALL_SITES.map((s) => Object.assign({ rank: -1, main: true }, s));
  THREADS.forEach(([x, z, dx, dz, rank], i) => {
    const l = Math.hypot(dx, dz) || 1;
    sites.push({ id: 'thread-' + rank, name: null, x: x - (dx / l) * 2, z: z - (dz / l) * 2, dx: dx / l, dz: dz / l, w0: 1.3, w1: 7 + hash(i * 3.3) * 5, vol: 0.3, kind: 'face', v0: 1.6, pool: 0, ice: 1, rank, main: false });
  });
  const falls = sites.map((s) => Object.assign({ path: null, fine: false, base: null, top: null, drop: 0, ox: s.dx, oz: s.dz }, s));
  let fallMesh = null, poolMesh = null, iceMesh = null, iceSeen = false, iceDirty = true;
  const queue = [];
  let assembleAt = -1;
  let fallsVersion = 0;
  let wetOn = true;
  let built = false;
  let quality = 1;
  let checkTimer = 0;
  let coreIndexCount = 0;
  let sunKey = '';
  const camPos = new THREE.Vector3();

  const H = (x, z) => terrain.getHeight(x, z);
  const HC = (x, z) => (terrain.heightCoarse ? terrain.heightCoarse(x, z) : terrain.getHeight(x, z));

  function sunVisAt(x, y, z) {
    const sd = sunDir.value;
    let s = 2.5;
    for (let i = 0; i < 70; i++) {
      const px = x + sd.x * s, py = y + sd.y * s, pz = z + sd.z * s;
      if (py > 4300) return 1;
      const h = s < 120 ? H(px, pz) : HC(px, pz);
      if (h > py + 0.4) return 0;
      s = s * 1.09 + 1.5;
    }
    return 1;
  }

  function horizonFor(x, y, z) {
    const out = new Float32Array(AZ);
    for (let a = 0; a < AZ; a++) {
      const ang = (a / AZ) * Math.PI * 2;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      let best = 0, r = 25;
      for (let k = 0; k < 22; k++) {
        const h = HC(x + dx * r, z + dz * r);
        const e = Math.atan2(h - y, r);
        if (e > best) best = e;
        r *= 1.24;
        if (r > 4500) break;
      }
      out[a] = best;
    }
    return out;
  }

  function buildRiver() {
    river.pts = catmull(RIVER, 7);
    const p = river.pts, n = p.length, m = ACROSS.length;
    const pos = new Float32Array(n * m * 3), rA = new Float32Array(n * m * 4), rB = new Float32Array(n * m * 4), hzA = new Float32Array(n * m * 4), hzB = new Float32Array(n * m * 4), rT = new Float32Array(n * m * 2);
    let along = 0;
    for (let i = 0; i < n; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      if (i > 0) along += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      const z = p[i][1];
      const half = (z > 2250 ? 5.5 : z < -4200 ? 8 : 7) + 1.5 * hash(Math.floor(i / 9) * 0.37 + 3) - 0.75;
      river.tan.push([tx, tz]);
      river.half.push(half);
      for (let s = 0; s < m; s++) {
        const k = i * m + s, off = (ACROSS[s] - 0.5) * 2 * half;
        pos[k * 3] = p[i][0] - tz * off;
        pos[k * 3 + 2] = p[i][1] + tx * off;
        rA[k * 4] = ACROSS[s];
        rA[k * 4 + 1] = along;
        rA[k * 4 + 2] = half;
        rT[k * 2] = tx;
        rT[k * 2 + 1] = tz;
        rB[k * 4 + 1] = 1;
        rB[k * 4 + 2] = 1;
      }
    }
    const idx = [];
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < m - 1; s++) {
      const a = i * m + s, b = a + 1, c = a + m, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('rA', new THREE.BufferAttribute(rA, 4));
    g.setAttribute('rB', new THREE.BufferAttribute(rB, 4));
    g.setAttribute('hzA', new THREE.BufferAttribute(hzA, 4));
    g.setAttribute('hzB', new THREE.BufferAttribute(hzB, 4));
    g.setAttribute('rT', new THREE.BufferAttribute(rT, 2));
    g.setIndex(idx);
    river.mesh = new THREE.Mesh(g, riverMat);
    river.mesh.frustumCulled = false;
    river.mesh.renderOrder = -700;
    river.mesh.name = 'river';
    group.add(river.mesh);
    river.ptChunk = p.map((q) => (terrain.chunkAt ? terrain.chunkAt(q[0], q[1]) : null));
    river.chunks = [...new Set(river.ptChunk.filter(Boolean))];
    river.chunkState = new Map(river.chunks.map((c) => [c, c.fineState === 'ready']));
    updateRiverHeights(true, 0, n - 1);
  }

  function updateRiverHeights(withHorizon, i0, i1) {
    const p = river.pts, n = p.length, m = ACROSS.length;
    const a0 = Math.max(0, i0 - 12), a1 = Math.min(n - 1, i1 + 12);
    const raw = new Float32Array(a1 - a0 + 1);
    for (let i = a0; i <= a1; i++) raw[i - a0] = H(p[i][0], p[i][1]);
    const L = raw.length;
    const med = new Float32Array(L), hs = new Float32Array(L);
    const w = new Float32Array(9);
    for (let i = 0; i < L; i++) {
      for (let k = -4; k <= 4; k++) w[k + 4] = raw[Math.min(L - 1, Math.max(0, i + k))];
      w.sort();
      med[i] = w[4];
    }
    for (let i = 0; i < L; i++) {
      let sum = 0;
      for (let k = -3; k <= 3; k++) sum += med[Math.min(L - 1, Math.max(0, i + k))];
      hs[i] = sum / 7;
    }
    const g = river.mesh.geometry;
    const pos = g.attributes.position.array, rA = g.attributes.rA.array, rB = g.attributes.rB.array;
    const hzA = g.attributes.hzA.array, hzB = g.attributes.hzB.array;
    let hz = null;
    for (let i = i0; i <= i1; i++) {
      const j = i - a0;
      const hc = raw[j];
      const ja = Math.max(0, j - 4), jb = Math.min(L - 1, j + 4);
      const sl = Math.max(0, (hs[ja] - hs[jb]) / (Math.max(1, jb - ja) * 7));
      const level = Math.min(Math.max(hs[j] + 0.4, hc + 0.12), hc + RIVER_LIFT);
      if (withHorizon && (i % 3 === 0 || !hz)) hz = horizonFor(p[i][0], level, p[i][1]);
      const sunV = withHorizon && terrain.sunVisibility ? Math.min(1, Math.max(0.15, terrain.sunVisibility(p[i][0], p[i][1]))) : null;
      for (let s2 = 0; s2 < m; s2++) {
        const k = i * m + s2;
        const he = H(pos[k * 3], pos[k * 3 + 2]);
        pos[k * 3 + 1] = Math.min(level, he + RIVER_LIFT);
        if (river.baseY) river.baseY[k] = pos[k * 3 + 1];
        rA[k * 4 + 3] = Math.min(0.08, sl);
        rB[k * 4] = level - he;
        if (sunV != null) rB[k * 4 + 2] = sunV;
        if (withHorizon) for (let a = 0; a < 4; a++) { hzA[k * 4 + a] = hz[a]; hzB[k * 4 + a] = hz[a + 4]; }
      }
    }
    if (g.attributes.position.clearUpdateRanges) g.attributes.position.clearUpdateRanges();
    g.attributes.position.needsUpdate = true;
    lift.cur = -1;
    lift.t = 0;
    g.attributes.rA.needsUpdate = true;
    g.attributes.rB.needsUpdate = true;
    if (withHorizon) { g.attributes.hzA.needsUpdate = true; g.attributes.hzB.needsUpdate = true; }
    if (i0 === 0 && i1 === n - 1) g.computeBoundingSphere();
  }

  function riverChunkChanges() {
    const changed = [];
    for (const c of river.chunks) {
      const st = c.fineState === 'ready';
      if (river.chunkState.get(c) !== st) { river.chunkState.set(c, st); changed.push(c); }
    }
    if (!changed.length) return false;
    const set = new Set(changed);
    const p = river.ptChunk;
    let i = 0;
    while (i < p.length) {
      if (!set.has(p[i])) { i++; continue; }
      let j = i;
      while (j + 1 < p.length && set.has(p[j + 1])) j++;
      updateRiverHeights(false, Math.max(0, i - 2), Math.min(p.length - 1, j + 2));
      i = j + 1;
    }
    return true;
  }

  const lift = { cur: -1, x: 1e9, z: 1e9, t: 0, lo: 0, hi: 0 };
  function liftRiver(dt) {
    if (!river.mesh || typeof terrain.drawnHeight !== 'function') return;
    const g = river.mesh.geometry, pos = g.attributes.position.array, nv = pos.length / 3, m = ACROSS.length;
    if (!river.baseY) { river.baseY = new Float32Array(nv); for (let k = 0; k < nv; k++) river.baseY[k] = pos[k * 3 + 1]; }
    lift.t -= dt;
    if (lift.cur < 0) {
      if (lift.t > 0 && Math.hypot(camPos.x - lift.x, camPos.z - lift.z) < 70) return;
      lift.cur = 0; lift.x = camPos.x; lift.z = camPos.z; lift.t = 1.5; lift.lo = nv; lift.hi = -1;
    }
    const by = river.baseY, R2 = 1600 * 1600;
    const end = Math.min(nv, lift.cur + 700);
    for (let k = lift.cur; k < end; k++) {
      const x = pos[k * 3], z = pos[k * 3 + 2];
      let y = by[k];
      const s2 = k % m;
      if (s2 > 0 && s2 < m - 1 && (x - lift.x) * (x - lift.x) + (z - lift.z) * (z - lift.z) < R2) {
        const d = terrain.drawnHeight(x, z) + 0.15;
        if (d > y) y = Math.min(d, y + 1.2);
      }
      if (y !== pos[k * 3 + 1]) { pos[k * 3 + 1] = y; if (k < lift.lo) lift.lo = k; if (k > lift.hi) lift.hi = k; }
    }
    lift.cur = end;
    if (end >= nv) {
      lift.cur = -1;
      if (lift.hi >= lift.lo) {
        const a = g.attributes.position;
        if (a.addUpdateRange) { a.clearUpdateRanges(); a.addUpdateRange(lift.lo * 3, (lift.hi - lift.lo + 1) * 3); }
        a.needsUpdate = true;
      }
    }
  }

  function riverDrifted() {
    const pos = river.mesh.geometry.attributes.position.array;
    const nv = pos.length / 3;
    for (let k = 0; k < 64; k++) {
      river.probe = (river.probe + 37) % nv;
      const j = river.probe * 3;
      if ((river.baseY ? river.baseY[river.probe] : pos[j + 1]) - H(pos[j], pos[j + 2]) > RIVER_LIFT + 0.4) return true;
    }
    return false;
  }

  function riverNear(x, z) {
    const p = river.pts;
    let best = Infinity, bi = 0;
    for (let i = 0; i < p.length; i += 6) { const d = (p[i][0] - x) ** 2 + (p[i][1] - z) ** 2; if (d < best) { best = d; bi = i; } }
    for (let i = Math.max(0, bi - 6); i < Math.min(p.length, bi + 7); i++) { const d = (p[i][0] - x) ** 2 + (p[i][1] - z) ** 2; if (d < best) { best = d; bi = i; } }
    return { d: Math.sqrt(best) - river.half[bi], x: p[bi][0], z: p[bi][1] };
  }

  function traceBrook(x0, z0, dx0, dz0) {
    const pts = [[x0, z0]];
    let x = x0, z = z0, dx = dx0, dz = dz0;
    for (let i = 0; i < 380; i++) {
      const rv = riverNear(x, z);
      if (rv.d < 2) return { pts, reached: true };
      const rl = Math.hypot(rv.x - x, rv.z - z) || 1, rx = (rv.x - x) / rl, rz = (rv.z - z) / rl;
      const h0 = H(x, z);
      let best = null;
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
        const fw = cx * dx + cz * dz;
        if (fw < 0.35) continue;
        const sc = H(x + cx * 4, z + cz * 4) - h0 - fw * 0.1 - (cx * rx + cz * rz) * 0.12;
        if (!best || sc < best.s) best = { s: sc, cx, cz };
      }
      if (!best) break;
      dx = dx * 0.45 + best.cx * 0.55; dz = dz * 0.45 + best.cz * 0.55;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      x += dx * 4; z += dz * 4;
      pts.push([x, z]);
    }
    return pts.length > 4 ? { pts, reached: false } : null;
  }

  function brookPart(f) {
    if (!river.pts || !f.path || !f.pool || !f.base || !f.main) return null;
    const m = ACROSS.length;
    const R = Math.max(7, f.w1 * 0.42);
    const tr = traceBrook(f.base.x + f.ox * R * 0.3, f.base.z + f.oz * R * 0.3, f.ox, f.oz);
    if (!tr) return null;
    const pts = catmull(tr.pts, 4);
    const n = pts.length;
    if (n < 4) return null;
    const raw = pts.map((q) => H(q[0], q[1]));
    const lv = raw.map((_, i) => { const w = []; for (let k = -2; k <= 2; k++) w.push(raw[Math.min(n - 1, Math.max(0, i + k))]); w.sort((a, b) => a - b); return w[2]; });
    for (let i = 1; i < n; i++) lv[i] = Math.min(lv[i], lv[i - 1]);
    const half0 = 1.1 + 1.1 * f.vol;
    const P = new Float32Array(n * m * 3), RA = new Float32Array(n * m * 4), RB = new Float32Array(n * m * 4), HA = new Float32Array(n * m * 4), HB = new Float32Array(n * m * 4), RT = new Float32Array(n * m * 2);
    let along = 0, hz = null, v = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      if (i > 0) along += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const ia = Math.max(0, i - 3), ib = Math.min(n - 1, i + 3);
      const sl = Math.max(0, (lv[ia] - lv[ib]) / Math.max(1, (ib - ia) * 4));
      const half = half0 * (0.85 + 0.3 * hash(i * 0.21 + f.x));
      const level = lv[i] + 0.2;
      if (i % 4 === 0 || !hz) hz = horizonFor(pts[i][0], level, pts[i][1]);
      const sun = terrain.sunVisibility ? Math.min(1, Math.max(0.15, terrain.sunVisibility(pts[i][0], pts[i][1]))) : 1;
      const endFade = tr.reached ? 1 : Math.min(1, (n - 1 - i) / 6);
      const startFade = Math.min(1, i / 3);
      for (let s2 = 0; s2 < m; s2++) {
        const off = (ACROSS[s2] - 0.5) * 2 * half;
        const x = pts[i][0] - tz * off, z = pts[i][1] + tx * off;
        const he = H(x, z);
        P.set([x, Math.min(level, he + 0.35), z], v * 3);
        RA.set([ACROSS[s2], along + f.x, half, Math.min(0.08, sl)], v * 4);
        RB.set([(level - he) * endFade * Math.max(0.5, startFade) - (1 - endFade) * 0.4, 0.45, sun, 0], v * 4);
        HA.set([hz[0], hz[1], hz[2], hz[3]], v * 4);
        HB.set([hz[4], hz[5], hz[6], hz[7]], v * 4);
        RT.set([tx, tz], v * 2);
        v++;
      }
    }
    const idx = [];
    for (let i = 0; i < n - 1; i++) for (let s2 = 0; s2 < m - 1; s2++) {
      const a = i * m + s2, b = a + 1, c = a + m, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    return { count: v, idx, a: { position: P, rA: RA, rB: RB, hzA: HA, hzB: HB, rT: RT } };
  }

  const BROOK_ATTRS = [['position', 3], ['rA', 4], ['rB', 4], ['hzA', 4], ['hzB', 4], ['rT', 2]];
  const FALL_ATTRS = [['position', 3], ['aCen', 3], ['aA', 4], ['aB', 4], ['aC', 4], ['aD', 4], ['aN', 3], ['aS', 1]];

  function mergeParts(parts, names) {
    let nv = 0, ni = 0;
    for (const q of parts) { nv += q.count; ni += q.idx.length; }
    if (!nv) return null;
    const arrays = {};
    for (const [name, size] of names) arrays[name] = new Float32Array(nv * size);
    const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let vo = 0, io = 0;
    for (const q of parts) {
      for (const [name, size] of names) arrays[name].set(q.a[name], vo * size);
      for (let k = 0; k < q.idx.length; k++) index[io + k] = q.idx[k] + vo;
      vo += q.count; io += q.idx.length;
    }
    const g = new THREE.BufferGeometry();
    for (const [name, size] of names) g.setAttribute(name, new THREE.BufferAttribute(arrays[name], size));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    return g;
  }

  let brookMesh = null;
  function buildBrooks() {
    if (brookMesh) { group.remove(brookMesh); brookMesh.geometry.dispose(); brookMesh = null; }
    const g = mergeParts(falls.map((f) => f.brookPart).filter(Boolean), BROOK_ATTRS);
    if (!g) return;
    g.computeBoundingSphere();
    brookMesh = new THREE.Mesh(g, riverMat);
    brookMesh.frustumCulled = false;
    brookMesh.renderOrder = -690;
    brookMesh.name = 'brooks';
    group.add(brookMesh);
  }

  function simulate(f) {
    const free = f.kind === 'free';
    const leave = free ? 1.25 : 3.4;
    let x = f.x - f.dx * 5, z = f.z - f.dz * 5;
    let y = H(x, z) + 0.3;
    const y0 = y;
    let vx = f.dx * f.v0, vz = f.dz * f.v0, vy = 0;
    const dt = 0.02, g = 9.81, kd = g / (46 * 46);
    const pts = [];
    let t = 0, arc = 0, lastArc = -1e9, contactS = 1, flatRun = 0, ox = f.dx, oz = f.dz, freeRun = 0;
    for (let it = 0; it < 4000; it++) {
      const e = 1.0;
      const hx = (H(x + e, z) - H(x - e, z)) / (2 * e), hz = (H(x, z + e) - H(x, z - e)) / (2 * e);
      const slope = Math.hypot(hx, hz);
      const ground = H(x, z);
      const fallen = y0 - y;
      const clr = free ? Math.min(7, 0.9 + 0.026 * fallen) : 0.4 + Math.min(0.5, fallen * 0.002);
      let contact = false;
      let nX = 0, nY = 1, nZ = 0;
      if (y < ground + clr) {
        if (slope > leave && fallen > 1.5) {
          let nx = -hx / slope, nz = -hz / slope;
          if (free) { const gx = nx, gz = nz; nx = f.dx * 0.85 + gx * 0.15; nz = f.dz * 0.85 + gz * 0.15; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl; }
          let k = 0;
          while (H(x, z) > y - clr && k < 60) { x += nx * 0.35; z += nz * 0.35; k++; }
          const vh = vx * nx + vz * nz;
          if (vh < 0) { vx -= vh * nx; vz -= vh * nz; }
          if (!free) { ox += (nx - ox) * 0.3; oz += (nz - oz) * 0.3; }
        } else {
          contact = true;
          y = ground + clr;
          const inv = 1 / Math.sqrt(1 + hx * hx + hz * hz);
          nX = -hx * inv; nY = inv; nZ = -hz * inv;
          const vn = vx * nX + vy * nY + vz * nZ;
          if (vn < 0) { vx -= vn * nX; vy -= vn * nY; vz -= vn * nZ; }
          vx += g * nY * nX * dt; vy += (-g + g * nY * nY) * dt; vz += g * nY * nZ * dt;
          const damp = Math.exp(-0.5 * dt);
          vx *= damp; vy *= damp; vz *= damp;
          const sh = Math.hypot(vx, vz);
          if (sh < 1.4) { const dl = Math.hypot(ox, oz) || 1; vx += (ox / dl) * (1.4 - sh); vz += (oz / dl) * (1.4 - sh); }
          if (slope > 0.25) { ox += (-hx / slope - ox) * 0.15; oz += (-hz / slope - oz) * 0.15; }
        }
      }
      if (!contact) {
        vy -= g * dt;
        const sp0 = Math.hypot(vx, vy, vz);
        vx -= vx * sp0 * kd * dt; vy -= vy * sp0 * kd * dt; vz -= vz * sp0 * kd * dt;
        const hd = Math.exp(-0.32 * dt);
        vx *= hd; vz *= hd;
      }
      x += vx * dt; y += vy * dt; z += vz * dt; t += dt;
      const sp = Math.hypot(vx, vy, vz) || 1e-3;
      arc += sp * dt;
      contactS += ((contact ? 1 : 0) - contactS) * Math.min(1, dt * 5);
      const seg = fallen < 8 ? 1.5 : 3;
      if (arc - lastArc >= seg) {
        lastArc = arc;
        const ol = Math.hypot(ox, oz) || 1;
        pts.push({ x, y, z, d: Math.max(0, fallen), t, contact: contactS, ox: free ? f.dx : ox / ol, oz: free ? f.dz : oz / ol, nx: nX, ny: nY, nz: nZ, ct: contact && !free });
      }
      if (free && contact && fallen > 40 && freeRun > 25) break;
      if (!contact) freeRun += Math.abs(vy) * dt;
      if (contact && fallen > 22) {
        const sx = (H(x + 3, z) - H(x - 3, z)) / 6, sz = (H(x, z + 3) - H(x, z - 3)) / 6;
        if (Math.hypot(sx, sz) < 0.66) { flatRun += sp * dt; if (flatRun > 5) break; } else flatRun = Math.max(0, flatRun - sp * dt * 0.4);
      }
      if (pts.length > 170 || t > 45 || y < 640) break;
    }
    if (pts.length < 4) return null;
    let first = 0;
    for (let i = 0; i < pts.length; i++) if (pts[i].d > 0.6) { first = Math.max(0, i - 2); break; }
    const out = pts.slice(first);
    const t0 = out[0].t;
    const top = out[0].y, bottom = out[out.length - 1].y;
    const drop = Math.max(1, top - bottom);
    for (const q of out) { q.t -= t0; q.d = top - q.y; q.t01 = Math.min(1, Math.max(0, q.d / drop)); }
    return { pts: out, top, bottom, drop };
  }

  function frames(pts) {
    let pl = null;
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i];
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let fx = b.x - a.x, fy = b.y - a.y, fz = b.z - a.z;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;
      let lx, ly, lz;
      if (q.ct) { lx = fy * q.nz - fz * q.ny; ly = fz * q.nx - fx * q.nz; lz = fx * q.ny - fy * q.nx; }
      else { lx = -q.oz; ly = 0; lz = q.ox; }
      let ll = Math.hypot(lx, ly, lz);
      if (ll < 1e-3) { lx = -q.oz; ly = 0; lz = q.ox; ll = 1; }
      lx /= ll; ly /= ll; lz /= ll;
      if (pl && lx * pl[0] + ly * pl[1] + lz * pl[2] < 0) { lx = -lx; ly = -ly; lz = -lz; }
      if (pl) { lx = pl[0] * 0.5 + lx * 0.5; ly = pl[1] * 0.5 + ly * 0.5; lz = pl[2] * 0.5 + lz * 0.5; const l2 = Math.hypot(lx, ly, lz) || 1; lx /= l2; ly /= l2; lz /= l2; }
      pl = [lx, ly, lz];
      const nx = ly * fz - lz * fy, ny = lz * fx - lx * fz, nz = lx * fy - ly * fx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      q.L = [lx, ly, lz];
      q.N = [nx / nl, ny / nl, nz / nl];
    }
  }

  function simFall(f) {
    const r = simulate(f);
    f.path = null;
    if (!r || r.drop < 12) return;
    frames(r.pts);
    const pts = r.pts;
    const raw = pts.map((q) => sunVisAt(q.x + q.ox * 1.5, q.y + 1, q.z + q.oz * 1.5));
    for (let i = 0; i < pts.length; i++) {
      let s = 0, c = 0;
      for (let k = -2; k <= 2; k++) { const j = i + k; if (j >= 0 && j < pts.length) { s += raw[j]; c++; } }
      pts[i].sun = 0.12 + 0.88 * (s / c);
    }
    f.path = pts;
    f.drop = r.drop;
    const last = pts[pts.length - 1];
    f.base = new THREE.Vector3(last.x, H(last.x, last.z), last.z);
    f.top = new THREE.Vector3(pts[0].x, pts[0].y, pts[0].z);
    const mid = pts[Math.floor(pts.length * 0.5)];
    f.ox = mid.ox; f.oz = mid.oz;
  }

  function stripPart(f, layer, cols, wmul) {
    const pts = f.path;
    const n = pts.length;
    const nv = n * cols;
    const a = { position: new Float32Array(nv * 3), aCen: new Float32Array(nv * 3), aA: new Float32Array(nv * 4), aB: new Float32Array(nv * 4), aC: new Float32Array(nv * 4), aD: new Float32Array(nv * 4), aN: new Float32Array(nv * 3), aS: new Float32Array(nv) };
    const seed = hash(f.x * 0.37 + f.z * 0.11 + layer * 7.7);
    const isFree = f.kind === 'free';
    const w0 = f.w0 * wmul + (layer ? 4 : 0), w1 = f.w1 * wmul + (layer ? 14 : 0);
    let v = 0;
    for (let i = 0; i < n; i++) {
      const q = pts[i];
      const g = layer ? Math.pow(q.t01, 0.8) : Math.pow(q.t01, 1.4);
      const wMax = w0 * 2 + (w1 * 1.78 - w0 * 2) * g;
      for (let c = 0; c < cols; c++) {
        const ac = (c / (cols - 1)) * 2 - 1;
        let x = q.x + q.L[0] * ac * wMax * 0.5, y = q.y + q.L[1] * ac * wMax * 0.5, z = q.z + q.L[2] * ac * wMax * 0.5;
        if (q.contact > 0.5 && !isFree) {
          const h = H(x, z);
          if (y < h + 0.35) y = h + 0.35;
        } else {
          let k = 0;
          while (H(x, z) > y - 0.6 && k < 30) { x += q.ox * 0.4; z += q.oz * 0.4; k++; }
        }
        a.position[v * 3] = x; a.position[v * 3 + 1] = y; a.position[v * 3 + 2] = z;
        a.aCen[v * 3] = q.x; a.aCen[v * 3 + 1] = q.y; a.aCen[v * 3 + 2] = q.z;
        a.aA.set([ac, q.d, q.t, q.t01], v * 4);
        a.aB.set([seed, f.vol, Math.min(1, q.contact * (isFree ? 0.6 : 1)), f.rank], v * 4);
        a.aC.set([q.ox, q.oz, q.L[0], q.L[2]], v * 4);
        a.aD.set([w0, w1, f.ice ? (isFree ? 0.5 : 1) : 0, layer], v * 4);
        a.aN.set(q.N, v * 3);
        a.aS[v] = q.sun;
        v++;
      }
    }
    const idx = [];
    for (let i = 0; i < n - 1; i++) for (let c = 0; c < cols - 1; c++) {
      const i0 = i * cols + c, i1 = i0 + 1, i2 = i0 + cols, i3 = i2 + 1;
      idx.push(i0, i2, i1, i1, i2, i3);
    }
    return { count: v, idx, a };
  }

  function skirtPart(f) {
    const n = 3;
    const a = { position: new Float32Array(n * 4 * 3), aCen: new Float32Array(n * 4 * 3), aA: new Float32Array(n * 16), aB: new Float32Array(n * 16), aC: new Float32Array(n * 16), aD: new Float32Array(n * 16), aN: new Float32Array(n * 4 * 3), aS: new Float32Array(n * 4) };
    const idx = [];
    const free = f.kind === 'free';
    const W = f.w1 * (free ? 1.05 : 0.8) * Math.min(1.3, 0.55 + f.vol * 0.6);
    const sun = f.path[f.path.length - 1].sun;
    let v = 0;
    for (let k = 0; k < n; k++) {
      const seed = hash(f.x * 0.71 + f.z * 0.13 + k * 3.1);
      const off = (k - 1) * 0.35 * W;
      const cx = f.base.x + f.ox * (W * (0.15 + 0.25 * k)), cz = f.base.z + f.oz * (W * (0.15 + 0.25 * k));
      const lx = -f.oz, lz = f.ox;
      const px = cx + lx * off * 0.6, pz = cz + lz * off * 0.6;
      const py = H(px, pz) - 1;
      const R = W * (0.75 - 0.12 * k), Hh = W * (0.9 - 0.15 * k);
      for (const [ac, hy] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        a.position.set([px, py, pz], v * 3);
        a.aCen.set([px, py, pz], v * 3);
        a.aA.set([ac, k, 0, hy], v * 4);
        a.aB.set([seed, f.vol, 1, f.rank], v * 4);
        a.aC.set([f.ox, f.oz, lx, lz], v * 4);
        a.aD.set([R, Hh, 0, 2], v * 4);
        a.aN.set([0, 1, 0], v * 3);
        a.aS[v] = sun;
        v++;
      }
      const b = k * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    return { count: v, idx, a };
  }

  function fallParts(f) {
    if (!f.path) return null;
    return { core: stripPart(f, 0, f.main ? 5 : 3, 1), skirt: f.main && f.base ? skirtPart(f) : null, veil: f.main && f.kind !== 'gorge' ? stripPart(f, 1, 4, 1.25) : null };
  }

  function buildFallMesh() {
    if (fallMesh) { group.remove(fallMesh); fallMesh.geometry.dispose(); fallMesh = null; }
    const core = [], veil = [];
    for (const f of falls) if (f.parts) { core.push(f.parts.core); if (f.parts.skirt) core.push(f.parts.skirt); if (f.parts.veil) veil.push(f.parts.veil); }
    const g = mergeParts(core.concat(veil), FALL_ATTRS);
    if (!g) return;
    coreIndexCount = core.reduce((sum, q) => sum + q.idx.length, 0);
    g.computeBoundingSphere();
    fallMesh = new THREE.Mesh(g, fallMat);
    fallMesh.frustumCulled = false;
    fallMesh.renderOrder = -600;
    fallMesh.name = 'falls';
    group.add(fallMesh);
    applyDrawRange();
  }

  function applyDrawRange() {
    if (!fallMesh) return;
    const total = fallMesh.geometry.index.count;
    fallMesh.geometry.setDrawRange(0, quality === 0 ? coreIndexCount : total);
  }

  function buildPools() {
    if (poolMesh) { group.remove(poolMesh); poolMesh.geometry.dispose(); poolMesh = null; }
    const P = [], A = [], Cn = [], idx = [];
    let base = 0;
    for (const f of falls) {
      if (!f.path || !f.pool || !f.base) continue;
      const R = Math.max(7, f.w1 * 0.42);
      const cx = f.base.x + f.ox * R * 0.15, cz = f.base.z + f.oz * R * 0.15;
      let lvl = H(cx, cz);
      for (let a = 0; a < 8; a++) { const an = (a / 8) * Math.PI * 2; lvl = Math.min(lvl, H(cx + Math.cos(an) * R * 0.35, cz + Math.sin(an) * R * 0.35)); }
      lvl += 0.35;
      const sun = 0.15 + 0.85 * sunVisAt(cx, lvl + 1, cz);
      const rings = 7, segs = 24;
      P.push(cx, Math.max(lvl, H(cx, cz) + 0.14), cz); A.push(0, lvl - H(cx, cz), sun, f.vol); Cn.push(cx, cz);
      for (let r = 1; r <= rings; r++) for (let s = 0; s < segs; s++) {
        const rr = (r / rings) * R, an = (s / segs) * Math.PI * 2;
        const x = cx + Math.cos(an) * rr, z = cz + Math.sin(an) * rr;
        const hg = H(x, z);
        P.push(x, Math.max(lvl, hg + 0.14), z);
        A.push(r / rings, lvl - hg, sun, f.vol);
        Cn.push(cx, cz);
      }
      for (let s = 0; s < segs; s++) idx.push(base, base + 1 + ((s + 1) % segs), base + 1 + s);
      for (let r = 1; r < rings; r++) for (let s = 0; s < segs; s++) {
        const a = base + 1 + (r - 1) * segs + s, b = base + 1 + (r - 1) * segs + ((s + 1) % segs), c = a + segs, d = b + segs;
        idx.push(a, b, c, b, d, c);
      }
      base += 1 + rings * segs;
    }
    if (!base) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('pA', new THREE.Float32BufferAttribute(A, 4));
    g.setAttribute('pC', new THREE.Float32BufferAttribute(Cn, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    poolMesh = new THREE.Mesh(g, poolMat);
    poolMesh.frustumCulled = false;
    poolMesh.renderOrder = -650;
    poolMesh.name = 'pools';
    group.add(poolMesh);
  }

  function buildIce() {
    if (iceMesh) { group.remove(iceMesh); iceMesh.geometry.dispose(); iceMesh = null; }
    const P = [], ANC = [], G = [], NN = [], idx = [];
    let vc = 0;
    const cone = (ax, ay, az, len, rad, grow, sun, segs, wob) => {
      const rings = [0, 0.3, 0.65, 1];
      const start = vc;
      for (let r = 0; r < rings.length; r++) {
        const t = rings[r];
        const rr = rad * Math.pow(1 - t, 0.85) * (1 + (hash(ax * 0.7 + r * 3.1) - 0.5) * wob);
        for (let s = 0; s < segs; s++) {
          const an = (s / segs) * Math.PI * 2;
          const ca = Math.cos(an), sa = Math.sin(an);
          P.push(ax + ca * rr, ay - len * t, az + sa * rr);
          ANC.push(ax, ay, az);
          G.push(grow, sun);
          NN.push(ca, 0.12, sa);
          vc++;
        }
      }
      for (let r = 0; r < rings.length - 1; r++) for (let s = 0; s < segs; s++) {
        const a = start + r * segs + s, b = start + r * segs + ((s + 1) % segs), c = a + segs, d = b + segs;
        idx.push(a, c, b, b, c, d);
      }
    };
    const mound = (cx, cz, R, hgt, grow, sun) => {
      const rings = 6, segs = 18;
      const start = vc;
      const h0 = H(cx, cz);
      for (let r = 0; r <= rings; r++) {
        const t = r / rings;
        for (let s = 0; s < segs; s++) {
          const an = (s / segs) * Math.PI * 2;
          const wob = 1 + (hash(s * 1.7 + r * 5.3 + cx) - 0.5) * 0.35;
          const rr = R * t * wob;
          const x = cx + Math.cos(an) * rr, z = cz + Math.sin(an) * rr;
          const y = Math.max(H(x, z) - 0.5, h0 + hgt * Math.pow(1 - t, 1.6) - 1.2 * t);
          P.push(x, y, z);
          ANC.push(cx, h0 - 1, cz);
          G.push(grow, sun);
          NN.push(Math.cos(an) * (0.4 + t), 1.2 - t * 0.6, Math.sin(an) * (0.4 + t));
          vc++;
        }
      }
      for (let r = 0; r < rings; r++) for (let s = 0; s < segs; s++) {
        const a = start + r * segs + s, b = start + r * segs + ((s + 1) % segs), c = a + segs, d = b + segs;
        idx.push(a, b, c, b, d, c);
      }
    };
    for (const f of falls) {
      if (!f.path || !f.ice || !f.main) continue;
      const pts = f.path;
      const lip = pts.find((q) => q.d > 2) || pts[0];
      const nIc = Math.round(8 + f.w0 * 2.5);
      for (let i = 0; i < nIc; i++) {
        const a = (hash(i * 1.31 + f.x) - 0.5) * 2;
        const lat = a * (f.w0 * 1.4 + 3);
        let x = lip.x + lip.L[0] * lat, z = lip.z + lip.L[2] * lat;
        const y = lip.y + 0.6 + hash(i * 2.7 + f.z) * 1.2;
        let k = 0;
        while (H(x, z) < y - 0.4 && k < 25) { x -= lip.ox * 0.35; z -= lip.oz * 0.35; k++; }
        const r1 = hash(i * 3.9 + f.x * 0.1);
        const len = 1.5 + r1 * r1 * (f.kind === 'free' ? 16 : 7);
        cone(x + lip.ox * 0.3, y, z + lip.oz * 0.3, len, 0.12 + len * 0.07, hash(i * 5.1) * 0.6, lip.sun, 6, 0.25);
      }
      if (f.kind === 'free') {
        const atT = (tr) => { let j = 0; while (j < pts.length - 1 && pts[j].t01 < tr) j++; return pts[j]; };
        const rows = [0.17, 0.34, 0.52, 0.7];
        for (let ri = 0; ri < rows.length; ri++) {
          const q = atT(rows[ri] + (hash(ri * 3.7 + f.x) - 0.5) * 0.06);
          const span = f.w0 + 6 + ri * 3;
          const n = Math.round(8 + span * 0.7);
          for (let c = 0; c < n; c++) {
            const lat = ((c + hash(c * 1.9 + ri * 7.1 + f.x) * 0.8) / n - 0.5) * 2 * span;
            let x = q.x + q.L[0] * lat, z = q.z + q.L[2] * lat;
            const y = q.y + (hash(c * 3.1 + ri * 1.3) - 0.5) * 3.5;
            let k = 0;
            while (H(x, z) < y - 0.4 && k < 50) { x -= q.ox * 0.4; z -= q.oz * 0.4; k++; }
            const r1 = hash(c * 5.3 + ri * 2.1 + f.z);
            const len = 1.2 + r1 * r1 * r1 * 13;
            cone(x + q.ox * 0.25, y, z + q.oz * 0.25, len, 0.1 + len * 0.075, ri * 0.12 + hash(c * 7.7 + ri) * 0.45, q.sun, 5, 0.3);
          }
        }
        for (let i = 0; i < 2; i++) {
          const q = atT(0.08 + hash(i * 7.7 + f.x) * 0.2);
          const lat = (hash(i * 4.3 + f.z) - 0.5) * (f.w0 * 1.6 + 4);
          let x = q.x + q.L[0] * lat, z = q.z + q.L[2] * lat;
          let k = 0;
          while (H(x, z) < q.y - 0.5 && k < 50) { x -= q.ox * 0.4; z -= q.oz * 0.4; k++; }
          const len = 16 + hash(i * 9.1) * Math.min(28, f.drop * 0.12);
          cone(x + q.ox * 0.4, q.y, z + q.oz * 0.4, len, 0.4 + len * 0.022, 0.25 + hash(i * 2.2) * 0.5, q.sun, 10, 0.2);
        }
        const R = Math.min(20, Math.max(8, f.w1 * 0.35));
        const b = pts[pts.length - 1];
        const bx = f.base.x + f.ox * R * 0.2, bz = f.base.z + f.oz * R * 0.2;
        const gs = Math.hypot(H(bx + 3, bz) - H(bx - 3, bz), H(bx, bz + 3) - H(bx, bz - 3)) / 6;
        if (gs < 0.7) mound(bx, bz, R, R * 0.75, 0.1, b.sun);
      }
    }
    if (!vc) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('iAnc', new THREE.Float32BufferAttribute(ANC, 3));
    g.setAttribute('iG', new THREE.Float32BufferAttribute(G, 2));
    g.setAttribute('iN', new THREE.Float32BufferAttribute(NN, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    iceMesh = new THREE.Mesh(g, iceMat);
    iceMesh.frustumCulled = false;
    iceMesh.name = 'ice';
    iceMesh.onAfterRender = () => { iceSeen = true; };
    iceMesh.visible = iceAmt.value > 0.005 || !iceSeen;
    group.add(iceMesh);
  }

  function refreshFall(f) {
    simFall(f);
    f.parts = fallParts(f);
    f.brookPart = brookPart(f);
  }

  function rebuildFalls() {
    fallsVersion++;
    buildFallMesh();
    buildPools();
    buildBrooks();
    iceDirty = true;
    if (iceAmt.value > 0.005) { buildIce(); iceDirty = false; }
  }

  function build() {
    if (!terrain || !terrain.meta || !terrain.chunks) return;
    sunKey = sunDir.value.toArray().map((v) => v.toFixed(3)).join(',');
    buildRiver();
    for (const f of falls) { f.fine = chunkReady(f.x, f.z) && chunkReady(f.x + f.dx * 80, f.z + f.dz * 80); refreshFall(f); }
    rebuildFalls();
    buildIce();
    iceDirty = false;
    built = true;
  }

  function chunkReady(x, z) {
    const ch = terrain.chunkAt && terrain.chunkAt(x, z);
    return !!(ch && (ch.fineState === 'ready' || ch.fineState === 'failed'));
  }

  function readSky() {
    if (env && env.cloudShadow && env.cloudShadow.value && env.cloudShadowAmt) {
      cloudShadow.value = env.cloudShadow.value;
      cloudShadowAmt.value = env.cloudShadowAmt.value;
    } else {
      cloudShadow.value = white;
      cloudShadowAmt.value = 0;
    }
  }

  function readSeason() {
    const S = env && env.season;
    if (!S) return;
    if (S.weights && S.weights.value) seasonW.value.copy(S.weights.value);
    if (S.waterFlow) flow.value = S.waterFlow.value;
    if (S.snowAmount) snowAmt.value = S.snowAmount.value;
    const w = seasonW.value;
    const sum = Math.max(1e-3, w.x + w.y + w.z + w.w);
    threads.value = (w.x * 3 + w.y * 1 + w.w * 8) / sum;
    const frost = S.frost ? S.frost.value : 0;
    iceAmt.value = Math.max(0, Math.min(1, (frost - 0.45) / 0.5));
    riverMat.uniforms.drop.value = 0;
    riverMat.uniforms.speedK.value = (w.x * 1 + w.y * 0.6 + w.z * 0.3 + w.w * 1.3) / sum;
  }

  function updateWet() {
    const list = [];
    for (const f of falls) {
      if (!f.path || !f.top || !f.base) continue;
      const vis = f.rank < 0 ? 1 : Math.max(0.45, Math.min(1, threads.value - f.rank + 0.6));
      const dx = f.top.x - camPos.x, dz = f.top.z - camPos.z;
      list.push({ f, d: dx * dx + dz * dz, s: vis * (f.main ? 1 : 0.75) });
    }
    list.sort((a, b) => a.d - b.d);
    const n = Math.min(MAX_WET, list.length);
    for (let i = 0; i < n; i++) {
      const { f, s } = list[i];
      const hl = Math.hypot(f.ox, f.oz) || 1;
      wet.wetFall.value[i].set(f.top.x, f.top.z, f.top.y, f.base.y);
      const iw = 1 - 0.25 * iceAmt.value;
      wet.wetDir.value[i].set(f.ox / hl, f.oz / hl, f.w0 * 0.9 * Math.max(0.6, Math.sqrt(flow.value / 0.7)) * iw, f.w1 * 0.62 * iw);
      wet.wetBase.value[i].set(f.base.x, f.base.z, Math.max(6, f.w1 * 0.55), s);
    }
    wet.wetCount.value = wetOn ? n : 0;
    wet.wetIce.value = iceAmt.value;
  }

  let texState = 0;
  function loadTextures(renderer) {
    texState = 1;
    const one = async (file, key) => {
      const blob = await (await fetch(WATER_TEX + file)).blob();
      let t = null;
      if (bcSupported(renderer)) {
        try { t = await compressTexture(await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), { srgb: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4, quality: 1 }); } catch (_) { t = null; }
      }
      if (!t) {
        t = new THREE.Texture(await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4;
        t.needsUpdate = true;
      }
      if (texState === 3) { t.dispose(); return; }
      texU[key].value = t;
    };
    Promise.all([one('whitewater_202.webp', 'foamTex'), one('shallows.webp', 'bedTex'), one('whitewater_101.webp', 'poolTex'), one('ice_wall_4201.webp', 'iceTex')])
      .then(() => { if (texState !== 3) { texState = 2; texU.texOn.value = quality > 0 ? 1 : 0; } }, (e) => { console.warn('water textures: ' + (e && e.message)); });
  }

  function update(dt, ctx) {
    time.value += dt || 0;
    if (!texState && ctx && ctx.renderer) loadTextures(ctx.renderer);
    if (!built) { build(); if (!built) return; }
    readSeason();
    readSky();
    if (ctx && ctx.camera) camPos.copy(ctx.camera.position);
    liftRiver((ctx && Number.isFinite(ctx.realDt) ? ctx.realDt : dt) || 0);
    if (iceDirty && iceAmt.value > 0.005) { buildIce(); iceDirty = false; }
    if (iceMesh) iceMesh.visible = iceAmt.value > 0.005 || !iceSeen;
    const t = time.value;
    wind.value.set(0.35 + 0.25 * Math.sin(t * 0.07), 0.9 + 0.3 * Math.sin(t * 0.05 + 1.3));
    const rdt = (ctx && Number.isFinite(ctx.realDt) ? ctx.realDt : dt) || 0;
    if (queue.length) {
      refreshFall(queue.shift());
      assembleAt = 0.25;
    } else if (assembleAt >= 0) {
      assembleAt -= rdt;
      if (assembleAt <= 0) { assembleAt = -1; rebuildFalls(); }
    }
    checkTimer -= rdt;
    if (checkTimer <= 0) {
      checkTimer = 0.5;
      updateWet();
      const key = sunDir.value.toArray().map((v) => v.toFixed(3)).join(',');
      const sunChanged = key !== sunKey;
      sunKey = key;
      if (sunChanged) {
        updateRiverHeights(true, 0, river.pts.length - 1);
        for (const f of falls) if (!queue.includes(f)) queue.push(f);
      } else if (!riverChunkChanges() && riverDrifted()) updateRiverHeights(false, 0, river.pts.length - 1);
      for (const f of falls) {
        if (f.fine || queue.includes(f)) continue;
        if (chunkReady(f.x, f.z) && chunkReady(f.x + f.dx * 80, f.z + f.dz * 80)) { f.fine = true; queue.push(f); }
      }
    }
  }

  function setQuality(q) {
    quality = Math.max(0, Math.min(2, q | 0));
    riverMat.uniforms.detail.value = quality === 0 ? 0.6 : 1;
    fallMat.uniforms.rainbow.value = quality === 0 ? 0 : 1;
    texU.texOn.value = quality > 0 && texState === 2 ? 1 : 0;
    applyDrawRange();
  }

  function riverStats() {
    if (!river.mesh) return null;
    const pos = river.mesh.geometry.attributes.position.array;
    let maxLift = -Infinity, over2 = 0, buried = 0;
    for (let j = 0; j < pos.length; j += 3) {
      const d = pos[j + 1] - H(pos[j], pos[j + 2]);
      if (d > maxLift) maxLift = d;
      if (d > 2) over2++;
      if (d < -0.5) buried++;
    }
    return { vertices: pos.length / 3, maxLift, over2, buried };
  }

  const riverOut = { dist: 0, flow: 0, rapid: 0, x: 0, z: 0 };
  function riverAt(x, z) {
    if (!river.pts) return null;
    const p = river.pts;
    let best = Infinity, bi = 0;
    for (let i = 0; i < p.length; i += 3) { const dx = p[i][0] - x, dz = p[i][1] - z, d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } }
    for (let i = Math.max(0, bi - 3); i < Math.min(p.length, bi + 4); i++) { const dx = p[i][0] - x, dz = p[i][1] - z, d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } }
    const sl = river.mesh.geometry.attributes.rA.array[bi * ACROSS.length * 4 + 3];
    const o = riverOut;
    o.dist = Math.max(0, Math.sqrt(best) - river.half[bi]); o.flow = flow.value; o.rapid = Math.min(1, sl * 18); o.x = p[bi][0]; o.z = p[bi][1];
    return o;
  }

  function fallInfo(f) {
    const w = seasonW.value;
    const sum = Math.max(1e-3, w.x + w.y + w.z + w.w);
    const baseS = (w.x * 1 + w.y * 0.5 + w.z * 0.2 + w.w * 1.78) / sum;
    return {
      id: f.id,
      name: f.name,
      base: f.base.clone(),
      top: f.top.clone(),
      width: f.w1 * baseS,
      dir: { x: f.ox, z: f.oz },
      flow: Math.max(0, Math.min(1, f.vol * flow.value)),
      drop: f.drop,
      kind: f.kind,
      ice: f.ice ? iceAmt.value : 0,
      wind: { x: wind.value.x, z: wind.value.y }
    };
  }

  const infoCache = { k: new Float64Array(8).fill(NaN), main: [], all: [] };
  function infoList(mainOnly) {
    const w = seasonW.value, k = infoCache.k;
    const tick = Math.floor(time.value * 2);
    if (k[0] !== w.x || k[1] !== w.y || k[2] !== w.z || k[3] !== w.w || k[4] !== flow.value || k[5] !== iceAmt.value || k[6] !== fallsVersion || k[7] !== tick) {
      k[0] = w.x; k[1] = w.y; k[2] = w.z; k[3] = w.w; k[4] = flow.value; k[5] = iceAmt.value; k[6] = fallsVersion; k[7] = tick;
      const live = falls.filter((f) => f.path && f.base);
      infoCache.all = live.map(fallInfo);
      infoCache.main = infoCache.all.filter((_, i) => live[i].main);
    }
    return mainOnly ? infoCache.main : infoCache.all;
  }

  function dispose() {
    for (const m of [river.mesh, brookMesh, fallMesh, poolMesh, iceMesh]) if (m) { group.remove(m); m.geometry.dispose(); }
    riverMat.dispose(); fallMat.dispose(); poolMat.dispose(); iceMat.dispose();
    noise.dispose(); streakTex.dispose(); white.dispose(); grey.dispose();
    texState = 3;
    for (const k of ['foamTex', 'bedTex', 'poolTex', 'iceTex']) if (texU[k].value !== grey) texU[k].value.dispose();
    scene.remove(group);
    wet.wetCount.value = 0;
  }

  return {
    update,
    setQuality,
    dispose,
    riverStats,
    riverAt,
    group,
    falls: () => infoList(true),
    allFalls: () => infoList(false),
    setWet(on) { wetOn = !!on; if (!wetOn) wet.wetCount.value = 0; },
    stats: () => ({ falls: falls.filter((f) => f.path).length, fallVerts: fallMesh ? fallMesh.geometry.attributes.position.count : 0, poolVerts: poolMesh ? poolMesh.geometry.attributes.position.count : 0, iceVerts: iceMesh ? iceMesh.geometry.attributes.position.count : 0, riverVerts: river.mesh ? river.mesh.geometry.attributes.position.count : 0, ice: iceAmt.value, flow: flow.value, threads: threads.value, wet: wet.wetCount.value }),
    riverPath: RIVER
  };
}
