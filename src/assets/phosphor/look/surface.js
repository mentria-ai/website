import * as THREE from 'three';
import { TONE, COMMON, SHADOW, PROBE, LIT } from './glsl.js';

export const KIND = { floor: 0, wall: 1, block: 2, paint: 3, tread: 4, sheet: 5, steel: 6, mark: 7, gun: 8 };

export const RIBBON = `
uniform vec2 uView;
vec4 ribbon(vec3 p, vec3 side, vec3 n, float h, float least, out float cover) {
  mat4 m = projectionMatrix * viewMatrix;
  vec4 c = m * vec4(p, 1.0), e = m * vec4(p + side * h, 1.0);
  cover = 1.0;
  if (c.w < 0.4 || e.w < 0.2) return e;
  vec2 hv = uView * 0.5;
  vec4 t = m * vec4(cross(n, side), 0.0), s = m * vec4(side, 0.0);
  vec2 along = (t.xy * c.w - c.xy * t.w) * hv, off = (s.xy * c.w - c.xy * s.w) / (c.w * c.w) * hv * h;
  float len = length(along);
  if (len < 1e-5) return e;
  vec2 q = vec2(-along.y, along.x) / len;
  if (q.y < 0.0) q = -q;
  float d = dot(off, q), half0 = abs(d);
  if (half0 * 2.0 >= least) return e;
  cover = half0 * 2.0 / least;
  float left = least * 0.5 - half0, dir = d < 0.0 ? -1.0 : 1.0, up = 0.0;
  if (n.y > 0.5) up = min(1.0, q.y * 4.0);
  else {
    float grow = min(least * 0.5 / max(half0, 1e-6), 0.004 * c.w / h);
    e = m * vec4(p + side * h * max(grow, 1.0), 1.0);
    left = least * 0.5 - half0 * max(grow, 1.0);
    if (left < 0.02 || e.w < 0.2) return e;
  }
  vec2 at = e.xy / e.w + q * dir * left * (1.0 + dir * up) / hv;
  return vec4(at * e.w, e.z, e.w);
}
`;

const VERT = RIBBON + `
attribute vec3 aT;
attribute vec2 aL;
attribute vec4 aC;
attribute vec4 aF;
varying vec3 vP;
varying vec3 vN;
varying vec3 vT;
varying vec2 vU;
varying vec2 vL;
varying vec4 vC;
varying vec4 vF;
#if KIND == 8
uniform mat4 uGunProj;
uniform mat4 uGunWorld;
uniform float uGunDepth;
varying vec3 vO;
varying vec3 vON;
#endif
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal, t = aT;
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
  mat3 im = mat3(instanceMatrix);
  vec3 sc = vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]));
  n = im * (n / sc);
  t = im * t;
#endif
  mat3 nm = mat3(modelMatrix);
  vec4 w = modelMatrix * p;
  vP = w.xyz;
  vN = nm * n;
  vT = nm * t;
  vU = uv;
  vL = aL;
  vC = aC;
#ifdef USE_INSTANCING_COLOR
  vC.rgb *= instanceColor;
#endif
  vF = aF;
#if KIND == 8
  vO = position;
  vON = normal;
  vec4 cp = uGunProj * viewMatrix * w;
  cp.z = (cp.z / cp.w * uGunDepth - (1.0 - uGunDepth)) * cp.w;
  gl_Position = cp;
#elif KIND == 7
  gl_Position = projectionMatrix * viewMatrix * w;
  if (aF.w > 0.0) { float k; gl_Position = ribbon(w.xyz - aF.xyz * aF.w, aF.xyz, n, aF.w, 1.4, k); vC.a *= k; }
#elif KIND == 6
  if (aL.y > 0.0) {
    float want = distance(w.xyz, cameraPosition) * 1.4 / (projectionMatrix[1][1] * uView.y);
    if (want > aL.y) { w.xyz += normalize(vN) * (want - aL.y); vL.x = aL.y / want; }
  }
  gl_Position = projectionMatrix * viewMatrix * w;
#else
  gl_Position = projectionMatrix * viewMatrix * w;
#endif
}`;

const FRAG = `
uniform sampler2D tA;
uniform sampler2D tN;
uniform vec4 uTexA;
#ifdef TWO
uniform sampler2D tA2;
uniform sampler2D tN2;
uniform vec4 uTexB;
#endif
uniform sampler2D tLight;
uniform float uLightScale;
uniform float uWet;
uniform sampler2D tMirror;
uniform vec4 uMirror;
uniform vec2 uSoft;
uniform sampler2D tMark;
uniform vec4 uMat;
uniform float uGloss;
uniform vec3 uTintA;
uniform vec3 uTintB;
varying vec3 vP;
varying vec3 vN;
varying vec3 vT;
varying vec2 vU;
varying vec2 vL;
varying vec4 vC;
varying vec4 vF;
#if KIND == 8
varying vec3 vO;
varying vec3 vON;
#endif
struct Tex { vec3 c; float r; vec2 n; float h; };
vec3 sq(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
Tex readA(sampler2D a, sampler2D b, vec2 u) {
  vec4 x = texture2D(a, u);
  vec3 y = texture2D(b, u).rgb;
  Tex t;
  t.c = sq(x.rgb); t.r = clamp(x.a * 2.0 - 1.0, 0.02, 1.0); t.n = y.xy * 2.0 - 1.0; t.h = y.z;
  return t;
}
Tex mixT(Tex a, Tex b, float k) {
  a.c = mix(a.c, b.c, k); a.r = mix(a.r, b.r, k); a.n = mix(a.n, b.n, k); a.h = mix(a.h, b.h, k);
  return a;
}
Tex readTiled(sampler2D a, sampler2D b, vec2 u) {
  Tex t = readA(a, b, u);
#if TIER > 0
  float m = texture2D(tNoise, u * 0.137 + 0.31).g;
  Tex s = readA(a, b, vec2(-u.y, u.x) * 0.87 + vec2(0.37, 0.71));
  s.n = vec2(s.n.y, -s.n.x);
  t = mixT(t, s, smoothstep(0.46, 0.56, m + (s.h - t.h) * 0.14));
#endif
  return t;
}
float box(vec2 p, vec2 c, vec2 h) { vec2 d = abs(p - c) - h; return max(d.x, d.y); }
float aa(float d, float w) { return 1.0 - smoothstep(-w, w, d); }
void main() {
  vec3 ng = normalize(vN);
#ifdef DOUBLE_SIDED
  if (!gl_FrontFacing) ng = -ng;
#endif
  vec3 tg = vT - ng * dot(ng, vT);
  if (dot(tg, tg) < 1e-3) tg = abs(ng.y) > 0.7 ? vec3(1.0, 0.0, 0.0) : vec3(-ng.z, 0.0, ng.x);
  tg = normalize(tg);
  vec3 bt = cross(ng, tg);
  vec2 nxy = vec2(0.0);
  vec3 alb = vec3(0.2);
  float rough = 0.8, metal = 0.0, cav = 1.0, water = 0.0, alpha = 1.0;
  vec2 fa = vF.xy, fs = vF.zw;
  float pw = max(fwidth(vU.x), fwidth(vU.y)) * 0.75 + 1e-4;
  vec4 nz = texture2D(tNoise, vU * 0.043 + vC.a * 7.3);
#if KIND == 0
  vec4 nf = texture2D(tNoise, vP.xz * 0.0213);
  vec4 nm = texture2D(tNoise, vP.zx * 0.09 + 0.4);
  Tex t = readTiled(tA, tN, vU * uTexA.x);
  t.c *= uTexA.y;
#ifdef TWO
  Tex s = readA(tA2, tN2, vU.yx * uTexB.x + 0.2);
  s.n = s.n.yx;
  s.c *= uTexB.y;
  float mk = smoothstep(uTexB.z, uTexB.z + 0.16, nf.r * 0.65 + nm.g * 0.35 + (s.h - 0.5) * 0.12);
  t = mixT(t, s, mk * uTexB.w);
#endif
  alb = t.c; rough = t.r; nxy = t.n; cav = 0.72 + 0.28 * smoothstep(0.1, 0.6, t.h);
  vec2 jp = vP.xz / uMat.x;
  vec2 cell = floor(jp);
  float sv = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
  alb *= 0.9 + 0.2 * sv;
  alb *= 0.78 + 0.44 * nf.r;
  alb = mix(alb, alb * vec3(1.05, 0.98, 0.88), smoothstep(0.45, 0.75, nf.b) * 0.7);
  vec2 jd = (0.5 - abs(fract(jp) - 0.5)) * uMat.x;
  float jn = (nm.a - 0.5) * 0.006;
  float jw = min(jd.x, jd.y) + jn;
  float jf = 1.0 - smoothstep(0.0, 1.0, pw * 14.0);
  float joint = aa(jw - 0.006, pw + 0.002);
  float jedge = aa(jw - 0.05 * nm.g, 0.03 + pw);
  alb *= 1.0 - joint * 0.62 * mix(0.45, 1.0, jf);
  alb *= 1.0 - jedge * 0.14;
  cav *= 1.0 - joint * 0.6;
  float dirt = smoothstep(0.52, 0.72, nm.r * 0.6 + nf.g * 0.5);
  alb = mix(alb, alb * vec3(0.72, 0.68, 0.62), dirt * 0.55);
  float du = smoothstep(0.4, 0.78, nf.b * 0.55 + nm.r * 0.35 + (0.5 - t.h) * 0.2) * uMat.w;
  alb = mix(alb, vec3(0.36, 0.265, 0.165) * (0.78 + 0.44 * nm.g), du * 0.8);
  rough = mix(rough, 0.95, du); nxy *= 1.0 - du * 0.6;
  float oil = smoothstep(0.7, 0.78, texture2D(tNoise, vP.xz * 0.031 + 0.7).g) * smoothstep(0.45, 0.6, nm.g);
  alb *= 1.0 - oil * 0.5;
  rough = mix(rough, 0.55, oil * 0.5);
#ifdef WET
  float low = nf.r * 0.5 + nf.g * 0.18 + nm.r * 0.32 + uMat.z;
  float pud = smoothstep(uMat.y, uMat.y + 0.1, low + (0.5 - t.h) * 0.07);
  float damp = smoothstep(uMat.y - 0.2, uMat.y + 0.02, low);
  water = pud * uWet;
  float dw = mix(0.35, 1.0, damp) * uWet;
  alb *= mix(1.0, 0.52, dw);
  rough = mix(rough, 0.34, dw * 0.8);
  rough = mix(rough, 0.04, smoothstep(0.25, 0.8, water));
  nxy *= 1.0 - smoothstep(0.15, 0.75, water) * 0.985;
  cav = mix(cav, 1.0, water);
#endif
#elif KIND == 1 || KIND == 2
  vec2 wu = vU * uTexA.x + vC.a * vec2(3.7, 1.9);
  Tex t = readA(tA, tN, wu);
  t.c *= uTexA.y * uTintA;
#ifdef TWO
  vec4 nw = texture2D(tNoise, vU * 0.031 + vC.a * 1.7);
  Tex s = readA(tA2, tN2, vU * uTexB.x + vC.a * 5.0);
  s.c *= uTexB.y * uTintB;
  t = mixT(t, s, smoothstep(uTexB.z, uTexB.z + 0.14, nw.r * 0.6 + nw.g * 0.4 + (s.h - 0.5) * 0.14) * uTexB.w);
#endif
  alb = t.c * vC.rgb; rough = max(t.r, 0.58); nxy = t.n; cav = 0.74 + 0.26 * smoothstep(0.05, 0.55, t.h);
  alb *= 0.86 + 0.28 * nz.r;
  float up = step(0.6, ng.y);
  float ys = fs.y;
  float run = texture2D(tNoise, vec2(vU.x * 0.31 + vC.a, fa.y * 0.018 + vC.a * 3.0)).g;
  float run2 = texture2D(tNoise, vec2(vU.x * 1.13 + vC.a, fa.y * 0.03)).r;
  float top = 1.0 - sat((ys - fa.y) / (1.1 + 3.2 * run2));
  float streak = smoothstep(0.5, 0.78, run * 0.62 + run2 * 0.38 + top * 0.22 - 0.1) * smoothstep(0.0, 0.7, top) * (1.0 - up);
  alb *= 1.0 - streak * vec3(0.46, 0.5, 0.56);
  float base = (1.0 - sat(fa.y / (0.28 + 0.75 * nz.g))) * (1.0 - up);
  alb = mix(alb, alb * vec3(0.55, 0.49, 0.41), base * 0.8);
#if KIND == 1
  if (up < 0.5 && ys > 2.0) {
    float ly = fa.y, lh = ys;
    if (uMat.x > 0.5) {
      float li = floor(fa.y / uMat.x);
      ly = fa.y - li * uMat.x; lh = uMat.x;
      alb *= 0.9 + 0.2 * fract(sin(li * 12.9 + vC.a * 78.2) * 43758.5);
      float lj = min(ly, lh - ly) * step(0.5, li + step(lh * 0.5, ly)) * step(0.3, ys - fa.y) + step(ys - fa.y, 0.3);
      float lk = aa(lj - 0.009, pw + 0.003);
      alb *= 1.0 - lk * 0.55; cav *= 1.0 - lk * 0.5;
      float lt = 1.0 - sat(ly / (0.4 + 0.5 * run2));
      alb *= 1.0 - 0.1 * smoothstep(0.3, 1.0, 1.0 - (lh - ly) / (0.35 + 1.1 * run2)) - 0.05 * lt;
    }
    vec2 pc = vec2(abs(fa.x - fs.x * 0.5), ly);
    float hole = min(length(pc - vec2(fs.x * 0.29, lh * 0.79)), length(pc - vec2(fs.x * 0.29, lh * 0.24)));
    float hr = aa(hole - 0.032, pw + 0.002);
    alb *= 1.0 - hr * 0.82; cav *= 1.0 - hr * 0.6;
    alb *= 1.0 - aa(hole - 0.06, 0.03) * 0.16;
    float drip = aa(abs(pc.x - fs.x * 0.29) - 0.018 - 0.02 * nz.g, 0.02) * smoothstep(1.3, 0.0, lh * 0.79 - ly) * step(ly, lh * 0.79);
    alb = mix(alb, alb * vec3(0.72, 0.56, 0.42), drip * 0.55);
  }
#else
  float edge = min(min(fa.x, fs.x - fa.x), min(fa.y, fs.y - fa.y));
  float chip = smoothstep(0.05, 0.0, edge - 0.035 * nz.g) ;
  alb = mix(alb, alb * 1.28, chip * 0.6);
  float band = up < 0.5 ? step(fs.y - 0.155, fa.y) * step(fa.y, fs.y - 0.045) * step(0.6, fs.y) : 0.0;
  if (band > 0.5 && uMat.w > 0.5) {
    float d = fract((vU.x + fa.y) / 0.34);
    float bk = smoothstep(0.5 - pw * 3.0, 0.5 + pw * 3.0, abs(d - 0.5) * 2.0);
    vec3 pc = mix(vec3(0.62, 0.31, 0.02), vec3(0.02), bk);
    float wear = smoothstep(0.34, 0.52, t.h * 0.55 + nz.g * 0.55);
    alb = mix(alb, pc, 0.9 * wear); rough = mix(rough, 0.62, wear);
  }
#endif
#elif KIND == 3
  Tex t = readA(tA, tN, vU * uTexA.x + vC.a * vec2(5.3, 2.1));
  float paint = t.h;
  float g = lum(t.c) / 0.058;
  vec3 pc = vC.rgb * clamp(0.55 + 0.45 * g, 0.4, 1.7);
  alb = mix(t.c * 1.4, pc, paint);
  rough = mix(0.85, clamp(t.r * 0.95, 0.34, 0.7), paint);
  nxy = t.n;
  vec4 nw = texture2D(tNoise, vU * 0.12 + vC.a * 3.0);
  vec4 nq = texture2D(tNoise, vU * 0.71 + vC.a);
  float edge = min(min(fa.x, fs.x - fa.x), min(fa.y, fs.y - fa.y));
  float drop = texture2D(tNoise, vec2(vU.x * 1.4 + vC.a, vU.y * 0.06)).g;
  float bottom = 1.0 - sat(fa.y / 0.5);
  float rs = nq.r * 0.5 + nw.g * 0.34 + smoothstep(0.09, 0.0, edge) * 0.2 + bottom * 0.13 * step(0.5, 1.0 - abs(ng.y));
  float rust = smoothstep(0.66, 0.78, rs) * uMat.x;
#ifdef TWO
  vec4 rt = texture2D(tA2, vU * uTexB.x + vC.a);
  vec3 rc = mix(vec3(0.17, 0.066, 0.026), sq(rt.rgb), 0.55) * 0.82;
#else
  vec3 rc = vec3(0.17, 0.066, 0.026);
#endif
  alb = mix(alb, rc * (0.6 + 0.8 * nq.g), rust);
  rough = mix(rough, 0.9, rust);
  alb *= 1.0 - smoothstep(0.52, 0.74, drop) * uMat.z * (1.0 - abs(ng.y));
  alb = mix(alb, alb * vec3(0.62, 0.56, 0.48) + vec3(0.012, 0.01, 0.008), (bottom * 0.55 + 0.18) * nw.r);
  float fadeP = smoothstep(0.35, 0.8, nw.r);
  alb = mix(alb, alb * 1.16 + 0.012, fadeP * 0.5 * (1.0 - rust));
  float wr = smoothstep(0.02, 0.0, edge - 0.012 * nq.g) * smoothstep(0.42, 0.6, nw.g);
  alb = mix(alb, vec3(0.2, 0.19, 0.18), wr * 0.7 * uMat.y);
  metal = wr * 0.7 * uMat.y;
  rough = mix(rough, 0.42, wr * uMat.y);
#ifdef WET
  float sh = uWet * (0.35 + 0.65 * smoothstep(0.3, 0.7, drop)) * (1.0 - rust * 0.7);
  rough = mix(rough, 0.24, sh * 0.6);
  alb *= 1.0 - 0.16 * uWet;
#endif
#elif KIND == 4
  Tex t = readA(tA, tN, vU * uTexA.x);
  float g = lum(t.c) / 0.042;
  vec4 nw = texture2D(tNoise, vU * 0.09);
  float bump = smoothstep(0.5, 0.85, t.h);
  alb = mix(vec3(0.085, 0.083, 0.08), vec3(0.17, 0.165, 0.158), bump) * clamp(0.78 + 0.22 * g, 0.6, 1.3) * (0.8 + 0.4 * nw.r);
  float rust = smoothstep(0.52, 0.8, nw.g * 0.75 + texture2D(tNoise, vU * 0.37).r * 0.25) * (1.0 - bump * 0.7);
  alb = mix(alb, vec3(0.13, 0.078, 0.05) * (0.7 + 0.4 * g), rust * 0.2 * uMat.x);
  rough = mix(mix(0.62, 0.42, bump), 0.82, rust);
  metal = mix(0.55, 0.8, bump) * (1.0 - rust * 0.8);
  alb = mix(alb, alb * 1.7, metal * 0.8);
  nxy = t.n * 0.9; cav = 0.7 + 0.3 * bump;
#ifdef WET
  rough = mix(rough, 0.2, uWet * 0.55);
  alb *= 1.0 - 0.25 * uWet;
#endif
#elif KIND == 5
  Tex t = readA(tA, tN, vU * uTexA.x + vC.a);
  float g = lum(t.c) / 0.095;
  vec4 nw = texture2D(tNoise, vU * 0.05 + vC.a);
  alb = vC.rgb * clamp(0.5 + 0.5 * g, 0.5, 1.5) * (0.84 + 0.32 * nw.r);
  rough = clamp(0.42 + 0.3 * nw.g, 0.42, 0.75); metal = 0.35;
  float run = texture2D(tNoise, vec2(vU.x * 0.9, vU.y * 0.02 + 0.3)).g;
  float rust = smoothstep(0.62, 0.78, run * 0.7 + nw.g * 0.4);
  alb = mix(alb, vec3(0.16, 0.075, 0.035), rust * 0.65); metal *= 1.0 - rust; rough = mix(rough, 0.88, rust);
  nxy = t.n * 0.35;
#elif KIND == 6
  vec4 nw = texture2D(tNoise, vP.xz * 0.21 + vP.y * 0.13);
  alb = vC.rgb * (0.82 + 0.36 * nw.r);
  rough = clamp(vF.x + 0.18 * (nw.g - 0.5), 0.12, 0.95);
  metal = vF.y;
#ifdef AIR
  alpha = vL.x;
#endif
#elif KIND == 7
  vec4 mk = texture2D(tMark, vU);
  vec4 nw = texture2D(tNoise, vP.xz * 0.7 + vP.y * 0.53);
  vec4 nq = texture2D(tNoise, vP.zx * 0.11 + vP.y * 0.07);
  float wear = smoothstep(uMat.x - 0.12, uMat.x + 0.1, nw.r * 0.45 + nw.g * 0.3 + nq.g * 0.35);
  alpha = mk.a * vC.a * wear;
  alb = mk.rgb * vC.rgb * (0.82 + 0.36 * nq.r); rough = 0.62;
#ifdef WET
  rough = mix(rough, 0.3, uWet * 0.7);
  alb *= 1.0 - 0.25 * uWet;
#endif
#elif KIND == 8
  vec3 ao = abs(vON);
  vec2 gu = ao.x > ao.y && ao.x > ao.z ? vO.zy : ao.y > ao.z ? vO.xz : vO.xy;
  vec4 g1 = texture2D(tNoise, gu * 7.0);
  vec4 g2 = texture2D(tNoise, gu * vec2(5.3, 13.0));
  float px = max(fwidth(gu.x), fwidth(gu.y));
  alb = vC.rgb * (0.86 + 0.28 * g1.r) * mix(0.62, 1.0, vL.x);
  cav = vL.x;
  rough = vF.x + (g1.g - 0.5) * 0.16;
  metal = vF.y;
  if (vF.z > 1.5) {
    vec2 wv = gu * 3300.0;
    float wf = 1.0 - smoothstep(0.0003, 0.0011, px);
    float ck = sin(wv.x) * sin(wv.y);
    alb *= 1.0 + 0.3 * ck * wf;
    float wash = texture2D(tNoise, gu * 2.3 + 0.3).g;
    alb *= 0.72 + 0.56 * wash;
    alb = mix(alb, alb * vec3(1.25, 1.12, 0.92) + 0.006, smoothstep(0.55, 0.8, g1.g) * 0.5);
    nxy = vec2(cos(wv.x) * sin(wv.y), sin(wv.x) * cos(wv.y)) * 0.32 * wf + (vec2(g1.r, g1.g) - 0.5) * 0.3;
  } else {
    float sf = 1.0 - smoothstep(0.0002, 0.0009, px);
    vec4 g3 = texture2D(tNoise, gu * 31.0);
    nxy = (vec2(g3.g, g3.b) - 0.5) * vF.z * 0.34 * sf;
    rough += (g3.r - 0.5) * vF.z * 0.16 * sf;
    float ew = smoothstep(0.4, 1.0, vC.a) * smoothstep(0.46, 0.8, g1.r * 0.4 + g2.g * 0.6) * vF.w * vL.x * 0.8;
    float sc = smoothstep(0.8, 0.84, g2.r) * smoothstep(0.62, 0.74, g1.b) * vF.w * 0.28;
    ew = max(ew, sc);
    alb = mix(alb, vec3(0.2, 0.195, 0.19), ew); metal = mix(metal, 0.85, ew); rough = mix(rough, 0.36, ew);
    alb = mix(alb, vec3(0.1, 0.09, 0.075), smoothstep(0.62, 0.85, g1.g) * 0.12);
  }
#endif
  vec3 n = normalize(ng + (tg * nxy.x + bt * nxy.y) * uMat2);
#if TIER == 0
  n = normalize(mix(n, ng, 0.25));
#endif
#ifdef LIGHTMAP
  vec3 lm = texture2D(tLight, vL).rgb;
  vec3 E = lm * lm * uLightScale;
  E = mix(vec3(lum(E)), E, uAmbSat);
  vec3 nd = n;
  float r0 = lum(irrSH(ng)) + 0.05;
  E *= clamp((irrSH(nd) + 0.05) / r0, vec3(0.55), vec3(1.5));
#elif defined(FARSIDE)
  vec3 E = irrSH(n);
  E = mix(vec3(lum(E)), E, uAmbSat);
#else
  vec3 E = irrProbe(vP + ng * 0.12, n);
  E = mix(vec3(lum(E)), E, uAmbSat);
#endif
#ifdef FARSIDE
  float sun = 1.0;
#elif KIND == 8
  float sun = uGunSun;
#else
  float sun = sunShadow(vP, ng);
#endif
#if KIND == 8
  E = E * 1.9 + irrSH(n) * 0.14;
#endif
#ifdef WET
  vec3 cAlb = mix(alb, alb * 0.75, water);
  vec3 col = shade(vP, n, ng, cAlb, mix(rough, 0.3, water), metal, E, cav, sun);
#else
  vec3 col = shade(vP, n, ng, alb, rough, metal, E, cav, sun);
#endif
#if defined(WET) && KIND == 0
  vec3 v = normalize(cameraPosition - vP);
  float fr = 0.02 + 0.98 * pow(1.0 - sat(dot(n, v)), 5.0);
  vec3 rr = reflect(-v, n);
  vec3 sky = envAt(vec3(rr.x, max(rr.y, 0.01), rr.z), 0.08);
  if (uMirror.z > 0.5) {
    vec2 mu = vec2(gl_FragCoord.x * uMirror.x, 1.0 - gl_FragCoord.y * uMirror.y) + n.xz * 0.06;
    vec2 so = vec2(uSoft.x, -uSoft.y);
    sky = (texture2D(tMirror, mu + uSoft).rgb + texture2D(tMirror, mu - uSoft).rgb + texture2D(tMirror, mu + so).rgb + texture2D(tMirror, mu - so).rgb) * 0.25;
#ifdef DIRECT
    sky = min(sky * sky, vec3(0.97));
    sky = sky / (1.0 - sky);
#endif
  } else sky = mix(E / PI * 0.4, sky, sat(lum(E) / max(lum(irrSH(ng)), 1e-3) * 1.2 - 0.25) * smoothstep(0.02, 0.5, rr.y));
  col = mix(col, sky + uSunE * sunSpec(n, v, vec3(1.0), 0.05) * sun * 0.4, fr * smoothstep(0.2, 0.85, water));
#endif
#ifdef GLOW
  col += vC.rgb * uGloss;
#endif
#ifndef NOFOG
  col = applyFog(col, vP);
#endif
#ifdef DIRECT
  col = finish(col, gl_FragCoord.xy);
#endif
  gl_FragColor = vec4(col, alpha);
}`;

const BLOCK_TAPS = [0, 6, 10], PCF_TAPS = [4, 11, 20];

export function surface(shared, kind, opts) {
  const o = opts || {};
  const tier = shared.tier;
  const defines = Object.assign({ KIND: kind, TIER: tier, BLOCK_TAPS: BLOCK_TAPS[tier], PCF_TAPS: PCF_TAPS[tier] }, o.defines || {});
  if (tier === 0) defines.DIRECT = '';
  const uniforms = Object.assign({}, shared.uniforms, {
    tA: { value: o.a || shared.white }, tN: { value: o.n || shared.flat }, uTexA: { value: new THREE.Vector4(...(o.texA || [1, 1, 0, 0])) },
    uMat: { value: new THREE.Vector4(...(o.mat || [0, 0, 0, 0])) }, uMat2: { value: o.bump === undefined ? 1 : o.bump }, uGloss: { value: o.glow || 0 }, uTintA: { value: new THREE.Vector3(...(o.tintA || [1, 1, 1])) }, uTintB: { value: new THREE.Vector3(...(o.tintB || [1, 1, 1])) },
    tMark: { value: o.mark || shared.white }
  }, o.uniforms || {});
  if (o.a2) {
    defines.TWO = '';
    uniforms.tA2 = { value: o.a2 };
    uniforms.tN2 = { value: o.n2 || shared.flat };
    uniforms.uTexB = { value: new THREE.Vector4(...(o.texB || [1, 1, 0.5, 1])) };
  }
  const head = COMMON + (defines.DIRECT === undefined ? '' : TONE) + SHADOW + (defines.LIGHTMAP === undefined ? PROBE : '') + 'uniform float uMat2;\nuniform float uAmbSat;\nuniform float uGunSun;\n' + LIT;
  const m = new THREE.ShaderMaterial({
    name: 'real-' + Object.keys(KIND)[kind], defines, uniforms, vertexShader: VERT, fragmentShader: head + FRAG,
    side: o.side === undefined ? THREE.FrontSide : o.side, transparent: !!o.transparent, depthWrite: o.depthWrite === undefined ? !o.transparent : o.depthWrite, toneMapped: false, fog: false
  });
  if (o.offset) { m.polygonOffset = true; m.polygonOffsetFactor = o.offset; m.polygonOffsetUnits = o.offset; }
  return m;
}

export function depthMaterial() {
  return new THREE.ShaderMaterial({
    name: 'real-depth',
    vertexShader: 'void main() { vec4 p = vec4(position, 1.0);\n#ifdef USE_INSTANCING\n p = instanceMatrix * p;\n#endif\n gl_Position = projectionMatrix * viewMatrix * modelMatrix * p; }',
    fragmentShader: 'void main() { gl_FragColor = vec4(gl_FragCoord.z, 0.0, 0.0, 1.0); }',
    side: THREE.DoubleSide, toneMapped: false
  });
}

export function glowMaterial(shared, color, level) {
  const direct = shared.tier === 0;
  return new THREE.ShaderMaterial({
    name: 'real-glow', defines: direct ? { DIRECT: '' } : {},
    uniforms: Object.assign({}, shared.uniforms, { uColor: { value: color.clone() }, uLevel: { value: level } }),
    vertexShader: RIBBON + `
attribute vec3 aGlow;
attribute vec4 aOff;
varying vec3 vP;
varying vec3 vG;
varying vec3 vN;
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
  n = mat3(instanceMatrix) * n;
#endif
  vec4 w = modelMatrix * p;
  vG = aGlow;
  vec3 on = normalize(mat3(modelMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * w;
  if (aOff.w > 0.0) {
    float k;
    vec3 od = mat3(modelMatrix) * aOff.xyz;
#ifdef DIRECT
    gl_Position = ribbon(w.xyz, normalize(od), on, aOff.w, 1.9, k);
    vG *= max(k, 0.7);
#else
    gl_Position = ribbon(w.xyz, normalize(od), on, aOff.w, 1.6, k);
    vG *= max(k, 0.5);
#endif
  }
  vP = w.xyz;
  vN = on;
}`,
    fragmentShader: COMMON + (direct ? TONE : '') + `
uniform vec3 uColor;
uniform float uLevel;
varying vec3 vP;
varying vec3 vG;
varying vec3 vN;
void main() {
  vec3 c = uColor * vG * uLevel;
  c = applyFog(c, vP);
#ifdef DIRECT
  c = finish(c, gl_FragCoord.xy);
#endif
  gl_FragColor = vec4(c, 1.0);
}`, toneMapped: false, fog: false
  });
}
