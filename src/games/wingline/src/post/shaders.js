import * as SKY from '../sky.js';

const LENS_FALLBACK = `
uniform sampler2D skyDrops;
uniform float skyWet;
uniform float skyLensTime;
uniform float skyAspect;
vec2 skyLensUv(vec2 uv) { return uv; }
`;
const LENS = typeof SKY.LENS_GLSL === 'string' && SKY.LENS_GLSL.includes('skyLensUv') ? SKY.LENS_GLSL : LENS_FALLBACK;

export const VERT = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const REPROJECT = `
uniform vec4 proj;
uniform vec2 projOff;
uniform mat4 rel;
uniform mat4 prevProj;
uniform mat4 dynLocal0;
uniform mat4 dynRel0;
uniform vec3 dynMin0;
uniform vec3 dynMax0;
uniform mat4 dynLocal1;
uniform mat4 dynRel1;
uniform vec3 dynMin1;
uniform vec3 dynMax1;
uniform mat4 dynLocal2;
uniform mat4 dynRel2;
uniform vec3 dynMin2;
uniform vec3 dynMax2;
uniform vec4 dynSphere0;
uniform vec4 dynSphere1;
uniform vec4 dynSphere2;
uniform int dynCount;
float linZ(float d) { return proj.z * proj.w / (proj.z + (1.0 - d) * (proj.w - proj.z)); }
vec3 viewAt(vec2 uv, float z) {
  vec2 n = uv * 2.0 - 1.0;
  return vec3((n.x + projOff.x) * z * proj.x, (n.y + projOff.y) * z * proj.y, -z);
}
float rpZ;
vec2 reproject(vec2 uv, float z, out float moving) {
  vec3 vp = viewAt(uv, z);
  vec4 h = vec4(vp, 1.0);
  vec4 pv = z >= proj.w * 0.999 ? vec4(mat3(rel) * vp, 1.0) : rel * h;
  moving = 0.0;
  if (dynCount > 0) {
    vec3 dv = vp - dynSphere0.xyz;
    if (dot(dv, dv) < dynSphere0.w) {
      vec3 l = (dynLocal0 * h).xyz;
      if (all(greaterThanEqual(l, dynMin0)) && all(lessThanEqual(l, dynMax0))) { pv = dynRel0 * h; moving = 1.0; }
    }
    if (dynCount > 1) {
      vec3 dw = vp - dynSphere1.xyz;
      if (dot(dw, dw) < dynSphere1.w) {
        vec3 l1 = (dynLocal1 * h).xyz;
        if (all(greaterThanEqual(l1, dynMin1)) && all(lessThanEqual(l1, dynMax1))) { pv = dynRel1 * h; moving = 1.0; }
      }
    }
    if (dynCount > 2) {
      vec3 dx = vp - dynSphere2.xyz;
      if (dot(dx, dx) < dynSphere2.w) {
        vec3 l2 = (dynLocal2 * h).xyz;
        if (all(greaterThanEqual(l2, dynMin2)) && all(lessThanEqual(l2, dynMax2))) { pv = dynRel2 * h; moving = 1.0; }
      }
    }
  }
  rpZ = -pv.z;
  vec4 pc = prevProj * pv;
  return pc.w > 1e-4 ? pc.xy / pc.w * 0.5 + 0.5 : vec2(-9.0);
}
`;

const TONE = `
float mx3(vec3 c) { return max(c.r, max(c.g, c.b)); }
vec3 tm(vec3 c) { return c / (1.0 + mx3(c)); }
vec3 safe(vec3 c) { return (any(isnan(c)) || any(isinf(c))) ? vec3(0.0) : min(max(c, 0.0), vec3(6e4)); }
vec3 itm(vec3 c) { return c / max(1.0 - mx3(c), 1e-4); }
vec3 toYC(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 fromYC(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
`;

const LOOK = `
uniform float exposure;
uniform vec3 wb;
uniform vec3 hueSat;
uniform float greenShift;
uniform vec3 shadowTint;
uniform vec3 highTint;
uniform float saturation;
uniform float contrast;
uniform float toe;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const mat3 toRec2020 = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956);
const mat3 fromRec2020 = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
const mat3 agxIn = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
const mat3 agxOut = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
vec3 agxCurve(vec3 x) {
  vec3 x2 = x * x, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
vec3 agx(vec3 c) {
  c = agxIn * (toRec2020 * c);
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  c = agxCurve(c);
  c = pow(max(c, 0.0), vec3(contrast));
  float l = dot(c, LUMA);
  c = l + saturation * (c - l);
  c = agxOut * c;
  c = pow(max(c, 0.0), vec3(2.2));
  c = fromRec2020 * c;
  return clamp(c, 0.0, 1.0);
}
vec3 grade(vec3 c) {
  c *= wb;
  float m = max(mx3(c), 1e-5);
  float gw = clamp((c.g - max(c.r, c.b)) / m * 4.0, 0.0, 1.0);
  float bw = clamp((c.b - max(c.r, c.g)) / m * 4.0, 0.0, 1.0);
  float ww = clamp((c.r - c.b) / m * 2.5, 0.0, 1.0) * (1.0 - gw);
  c.r += greenShift * gw * c.g;
  c.b -= greenShift * gw * c.b * 0.5;
  float l = dot(c, LUMA);
  c = max(l + (c - l) * (1.0 + hueSat.x * gw + hueSat.y * bw + hueSat.z * ww), 0.0);
  float t = smoothstep(0.02, 0.9, l / (l + 0.25));
  return c * mix(shadowTint, highTint, t);
}
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec3 finish(vec3 c, vec2 fc) {
  c = agx(grade(c * exposure));
  c = c * c / (c + toe) * (1.0 + toe);
  c = toSRGB(clamp(c, 0.0, 1.0));
  return c + (ign(fc + 17.0) - 0.5) / 255.0;
}
`;

export const TAA = `
uniform sampler2D tCur;
uniform sampler2D tDepth;
uniform sampler2D tHist;
uniform vec2 inSize;
uniform vec2 texSize;
uniform vec2 outSize;
uniform vec2 jitter;
uniform float scale;
uniform float blend;
uniform float blendMove;
uniform float gammaStill;
uniform float gammaMove;
uniform float reset;
uniform float kernel;
uniform float depthReject;
varying vec2 vUv;
${REPROJECT}
${TONE}
float hMinZ;
vec3 histCR(vec2 uv) {
  vec2 pos = uv * outSize;
  vec2 c = floor(pos - 0.5) + 0.5;
  vec2 f = pos - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 p0 = (c - 1.0) / outSize;
  vec2 p3 = (c + 2.0) / outSize;
  vec2 p12 = (c + w2 / w12) / outSize;
  float a = w12.x * w0.y, b = w0.x * w12.y, m = w12.x * w12.y, d = w3.x * w12.y, e = w12.x * w3.y;
  vec4 s0 = texture2D(tHist, vec2(p12.x, p0.y)), s1 = texture2D(tHist, vec2(p0.x, p12.y)), s2 = texture2D(tHist, p12), s3 = texture2D(tHist, vec2(p3.x, p12.y)), s4 = texture2D(tHist, vec2(p12.x, p3.y));
  hMinZ = min(min(min(s0.a, s1.a), min(s2.a, s3.a)), s4.a);
  vec3 r = s0.rgb * a + s1.rgb * b + s2.rgb * m + s3.rgb * d + s4.rgb * e;
  return max(r / (a + b + m + d + e), 0.0);
}
vec3 clipBox(vec3 mn, vec3 mxv, vec3 h) {
  vec3 c = 0.5 * (mxv + mn);
  vec3 e = 0.5 * (mxv - mn) + 1e-5;
  vec3 v = h - c;
  vec3 a = abs(v / e);
  float m = max(a.x, max(a.y, a.z));
  return m > 1.0 ? c + v / m : h;
}
void main() {
  vec2 ip = vUv * inSize;
  vec2 base = floor(ip - jitter);
  ivec2 ib = ivec2(base);
  ivec2 lim = ivec2(inSize) - 1;
  vec3 m1 = vec3(0.0), m2 = vec3(0.0), acc = vec3(0.0);
  vec3 lo = vec3(1e5), hi = vec3(-1e5);
  float ws = 0.0, dMin = 1.0, dC = 1.0;
  vec3 c0 = tm(min(max(texture2D(tCur, (base + 0.5) / texSize).rgb, 0.0), vec3(6e4)));
  vec3 c1 = tm(min(max(texture2D(tCur, (vec2(clamp(ib + ivec2(-1, 0), ivec2(0), lim)) + 0.5) / texSize).rgb, 0.0), vec3(6e4)));
  vec3 c2 = tm(min(max(texture2D(tCur, (vec2(clamp(ib + ivec2(1, 0), ivec2(0), lim)) + 0.5) / texSize).rgb, 0.0), vec3(6e4)));
  vec3 c3 = tm(min(max(texture2D(tCur, (vec2(clamp(ib + ivec2(0, -1), ivec2(0), lim)) + 0.5) / texSize).rgb, 0.0), vec3(6e4)));
  vec3 c4 = tm(min(max(texture2D(tCur, (vec2(clamp(ib + ivec2(0, 1), ivec2(0), lim)) + 0.5) / texSize).rgb, 0.0), vec3(6e4)));
  vec3 c5 = tm(min(max(texture2D(tCur, (vec2(clamp(ib + ivec2(-1, -1), ivec2(0), lim)) + 0.5) / texSize).rgb, 0.0), vec3(6e4)));
  vec3 c6 = tm(min(max(texture2D(tCur, (vec2(clamp(ib + ivec2(1, -1), ivec2(0), lim)) + 0.5) / texSize).rgb, 0.0), vec3(6e4)));
  vec3 c7 = tm(min(max(texture2D(tCur, (vec2(clamp(ib + ivec2(-1, 1), ivec2(0), lim)) + 0.5) / texSize).rgb, 0.0), vec3(6e4)));
  vec3 c8 = tm(min(max(texture2D(tCur, (vec2(clamp(ib + ivec2(1, 1), ivec2(0), lim)) + 0.5) / texSize).rgb, 0.0), vec3(6e4)));
  dC = texture2D(tDepth, (base + 0.5) / texSize).r;
  dMin = dC;
  vec2 dd = base + 0.5 + jitter - ip;
  float k3 = kernel * 0.3;
  float q0 = max(1.0 - k3 * dot(dd, dd), 0.0);
  vec2 e1 = dd + vec2(-1.0, 0.0);
  float q1 = max(1.0 - k3 * dot(e1, e1), 0.0);
  vec2 e2 = dd + vec2(1.0, 0.0);
  float q2 = max(1.0 - k3 * dot(e2, e2), 0.0);
  vec2 e3 = dd + vec2(0.0, -1.0);
  float q3 = max(1.0 - k3 * dot(e3, e3), 0.0);
  vec2 e4 = dd + vec2(0.0, 1.0);
  float q4 = max(1.0 - k3 * dot(e4, e4), 0.0);
  vec2 e5 = dd + vec2(-1.0, -1.0);
  float q5 = max(1.0 - k3 * dot(e5, e5), 0.0);
  vec2 e6 = dd + vec2(1.0, -1.0);
  float q6 = max(1.0 - k3 * dot(e6, e6), 0.0);
  vec2 e7 = dd + vec2(-1.0, 1.0);
  float q7 = max(1.0 - k3 * dot(e7, e7), 0.0);
  vec2 e8 = dd + vec2(1.0, 1.0);
  float q8 = max(1.0 - k3 * dot(e8, e8), 0.0);
  q0 *= q0; q1 *= q1; q2 *= q2; q3 *= q3; q4 *= q4; q5 *= q5; q6 *= q6; q7 *= q7; q8 *= q8;
  acc = c0 * q0 + c1 * q1 + c2 * q2 + c3 * q3 + c4 * q4 + c5 * q5 + c6 * q6 + c7 * q7 + c8 * q8;
  ws = q0 + q1 + q2 + q3 + q4 + q5 + q6 + q7 + q8 + 1e-5;
  vec3 y0 = toYC(c0), y1 = toYC(c1), y2 = toYC(c2), y3 = toYC(c3), y4 = toYC(c4), y5 = toYC(c5), y6 = toYC(c6), y7 = toYC(c7), y8 = toYC(c8);
  m1 = y0 + y1 + y2 + y3 + y4 + y5 + y6 + y7 + y8;
  m2 = y0 * y0 + y1 * y1 + y2 * y2 + y3 * y3 + y4 * y4 + y5 * y5 + y6 * y6 + y7 * y7 + y8 * y8;
  lo = min(min(min(min(y0, y1), min(y2, y3)), min(min(y4, y5), min(y6, y7))), y8);
  hi = max(max(max(max(y0, y1), max(y2, y3)), max(max(y4, y5), max(y6, y7))), y8);
  vec3 cur = acc / ws;
  vec2 d0 = base + 0.5 + jitter - ip;
  float cq = max(1.0 - kernel * 0.3 * dot(d0, d0) / (scale * scale), 0.0);
  float conf = cq * cq;
  float zc = linZ(dMin);
  float moving;
  vec2 puv = reproject(vUv, linZ(dC), moving);
  vec2 vpx = (vUv - puv) * outSize;
  float speed = length(vpx);
  float off = (puv.x < 0.0 || puv.y < 0.0 || puv.x > 1.0 || puv.y > 1.0) ? 1.0 : 0.0;
  vec3 h = tm(histCR(clamp(puv, vec2(0.0), vec2(1.0))));
  vec3 mean = m1 * (1.0 / 9.0);
  vec3 sd = sqrt(max(m2 * (1.0 / 9.0) - mean * mean, 0.0));
  float mv = clamp(speed / 6.0, 0.0, 1.0);
  float g = mix(gammaStill, gammaMove, max(mv, moving * 0.5));
  vec3 bmin = max(mean - g * sd, lo), bmax = min(mean + g * sd, hi);
  vec3 hy = clipBox(bmin, bmax, toYC(h));
  h = fromYC(hy);
  float a = blend * mix(0.45, 1.0, conf);
  a = mix(a, blendMove, clamp(speed / 24.0, 0.0, 1.0));
  if (depthReject > 0.0 && off < 0.5 && reset < 0.5) {
    float occ = (hMinZ - rpZ) / max(rpZ, 0.5);
    a = max(a, depthReject * smoothstep(0.04, 0.12, occ - 1.5 / max(rpZ, 0.5)));
  }
  a = max(a, max(reset, off));
  vec3 r = a >= 0.999 ? cur : mix(h, cur, a);
  gl_FragColor = vec4(safe(itm(clamp(r, 0.0, 0.9995))), zc);
}`;

export const TAA5 = `
uniform sampler2D tCur;
uniform sampler2D tDepth;
uniform sampler2D tHist;
uniform vec2 inSize;
uniform vec2 texSize;
uniform vec2 outSize;
uniform vec2 histTex;
uniform vec2 jitter;
uniform float scale;
uniform float blend;
uniform float blendMove;
uniform float gammaStill;
uniform float gammaMove;
uniform float reset;
uniform float kernel;
uniform float depthReject;
varying vec2 vUv;
${REPROJECT}
${TONE}
float hMinZ;
vec3 histCR(vec2 uv) {
  vec2 pos = uv * outSize;
  vec2 c = floor(pos - 0.5) + 0.5;
  vec2 f = pos - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 p0 = max(c - 1.0, vec2(0.5)) / histTex;
  vec2 p3 = min(c + 2.0, outSize - 0.5) / histTex;
  vec2 p12 = (c + w2 / w12) / histTex;
  float a = w12.x * w0.y, b = w0.x * w12.y, m = w12.x * w12.y, d = w3.x * w12.y, e = w12.x * w3.y;
  vec4 s0 = texture2D(tHist, vec2(p12.x, p0.y)), s1 = texture2D(tHist, vec2(p0.x, p12.y)), s2 = texture2D(tHist, p12), s3 = texture2D(tHist, vec2(p3.x, p12.y)), s4 = texture2D(tHist, vec2(p12.x, p3.y));
  hMinZ = min(min(min(s0.a, s1.a), min(s2.a, s3.a)), s4.a);
  vec3 r = s0.rgb * a + s1.rgb * b + s2.rgb * m + s3.rgb * d + s4.rgb * e;
  return max(r / (a + b + m + d + e), 0.0);
}
vec3 clipBox(vec3 mn, vec3 mxv, vec3 h) {
  vec3 c = 0.5 * (mxv + mn);
  vec3 e = 0.5 * (mxv - mn) + 1e-5;
  vec3 v = h - c;
  vec3 a = abs(v / e);
  float m = max(a.x, max(a.y, a.z));
  return m > 1.0 ? c + v / m : h;
}
void main() {
  vec2 ip = vUv * inSize;
  vec2 base = floor(ip - jitter);
  ivec2 ib = ivec2(base);
  ivec2 lim = ivec2(inSize) - 1;
  vec3 m1 = vec3(0.0), m2 = vec3(0.0), acc = vec3(0.0);
  vec3 lo = vec3(1e5), hi = vec3(-1e5);
  float ws = 0.0, dMin = 1.0, dC = 1.0;
  ivec2 ic = clamp(ib, ivec2(0), lim);
  vec3 c0 = tm(min(max(texelFetch(tCur, ic, 0).rgb, 0.0), vec3(6e4)));
  vec3 c1 = tm(min(max(texelFetch(tCur, max(ic + ivec2(-1, 0), ivec2(0)), 0).rgb, 0.0), vec3(6e4)));
  vec3 c2 = tm(min(max(texelFetch(tCur, min(ic + ivec2(1, 0), lim), 0).rgb, 0.0), vec3(6e4)));
  vec3 c3 = tm(min(max(texelFetch(tCur, max(ic + ivec2(0, -1), ivec2(0)), 0).rgb, 0.0), vec3(6e4)));
  vec3 c4 = tm(min(max(texelFetch(tCur, min(ic + ivec2(0, 1), lim), 0).rgb, 0.0), vec3(6e4)));
  dC = texelFetch(tDepth, ic, 0).r;
  dMin = dC;
  vec2 dd = base + 0.5 + jitter - ip;
  float k3 = kernel * 0.3;
  float q0 = max(1.0 - k3 * dot(dd, dd), 0.0);
  vec2 e1 = dd + vec2(-1.0, 0.0);
  float q1 = max(1.0 - k3 * dot(e1, e1), 0.0);
  vec2 e2 = dd + vec2(1.0, 0.0);
  float q2 = max(1.0 - k3 * dot(e2, e2), 0.0);
  vec2 e3 = dd + vec2(0.0, -1.0);
  float q3 = max(1.0 - k3 * dot(e3, e3), 0.0);
  vec2 e4 = dd + vec2(0.0, 1.0);
  float q4 = max(1.0 - k3 * dot(e4, e4), 0.0);
  q0 *= q0; q1 *= q1; q2 *= q2; q3 *= q3; q4 *= q4;
  acc = c0 * q0 + c1 * q1 + c2 * q2 + c3 * q3 + c4 * q4;
  ws = q0 + q1 + q2 + q3 + q4 + 1e-5;
  vec3 y0 = toYC(c0), y1 = toYC(c1), y2 = toYC(c2), y3 = toYC(c3), y4 = toYC(c4);
  m1 = y0 + y1 + y2 + y3 + y4;
  m2 = y0 * y0 + y1 * y1 + y2 * y2 + y3 * y3 + y4 * y4;
  lo = min(min(min(y0, y1), min(y2, y3)), y4);
  hi = max(max(max(y0, y1), max(y2, y3)), y4);
  vec3 cur = acc / ws;
  vec2 d0 = base + 0.5 + jitter - ip;
  float cq = max(1.0 - kernel * 0.3 * dot(d0, d0) / (scale * scale), 0.0);
  float conf = cq * cq;
  float zc = linZ(dMin);
  float moving;
  vec2 puv = reproject(vUv, linZ(dC), moving);
  vec2 vpx = (vUv - puv) * outSize;
  float speed = length(vpx);
  float off = (puv.x < 0.0 || puv.y < 0.0 || puv.x > 1.0 || puv.y > 1.0) ? 1.0 : 0.0;
  vec3 h = tm(histCR(clamp(puv, vec2(0.0), vec2(1.0))));
  vec3 mean = m1 * 0.2;
  vec3 sd = sqrt(max(m2 * 0.2 - mean * mean, 0.0));
  float mv = clamp(speed / 6.0, 0.0, 1.0);
  float g = mix(gammaStill, gammaMove, max(mv, moving * 0.5));
  vec3 bmin = max(mean - g * sd, lo), bmax = min(mean + g * sd, hi);
  vec3 hy = clipBox(bmin, bmax, toYC(h));
  h = fromYC(hy);
  float a = blend * mix(0.45, 1.0, conf);
  a = mix(a, blendMove, clamp(speed / 24.0, 0.0, 1.0));
  if (depthReject > 0.0 && off < 0.5 && reset < 0.5) {
    float occ = (hMinZ - rpZ) / max(rpZ, 0.5);
    a = max(a, depthReject * smoothstep(0.04, 0.12, occ - 1.5 / max(rpZ, 0.5)));
  }
  a = max(a, max(reset, off));
  vec3 r = a >= 0.999 ? cur : mix(h, cur, a);
  gl_FragColor = vec4(safe(itm(clamp(r, 0.0, 0.9995))), zc);
}`;

export const PREFILTER = `
uniform sampler2D src;
uniform vec2 texel;
uniform vec2 uvScale;
uniform float threshold;
uniform float knee;
varying vec2 vUv;
float l(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec2 uv = vUv * uvScale;
  vec3 a = texture2D(src, uv + texel * vec2(-1.0, -1.0)).rgb;
  vec3 b = texture2D(src, uv + texel * vec2(1.0, -1.0)).rgb;
  vec3 c = texture2D(src, uv + texel * vec2(-1.0, 1.0)).rgb;
  vec3 d = texture2D(src, uv + texel * vec2(1.0, 1.0)).rgb;
  float wa = 1.0 / (1.0 + l(a)), wb = 1.0 / (1.0 + l(b)), wc = 1.0 / (1.0 + l(c)), wd = 1.0 / (1.0 + l(d));
  vec3 col = (a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd);
  float br = max(col.r, max(col.g, col.b));
  float rq = clamp(br - threshold + knee, 0.0, 2.0 * knee);
  rq = rq * rq / (4.0 * knee + 1e-4);
  float w = max(rq, br - threshold) / max(br, 1e-4);
  gl_FragColor = vec4(min(col * w, vec3(60.0)), 1.0);
}`;

export const DOWN = `
uniform sampler2D src;
uniform vec2 texel;
varying vec2 vUv;
vec3 t(float x, float y) { return texture2D(src, vUv + texel * vec2(x, y)).rgb; }
void main() {
  vec3 A = t(-2.0, -2.0), B = t(0.0, -2.0), C = t(2.0, -2.0);
  vec3 D = t(-1.0, -1.0), E = t(1.0, -1.0);
  vec3 F = t(-2.0, 0.0), G = t(0.0, 0.0), H = t(2.0, 0.0);
  vec3 I = t(-1.0, 1.0), J = t(1.0, 1.0);
  vec3 K = t(-2.0, 2.0), L = t(0.0, 2.0), M = t(2.0, 2.0);
  vec3 r = (D + E + I + J) * 0.125 + (A + B + G + F) * 0.03125 + (B + C + H + G) * 0.03125 + (F + G + L + K) * 0.03125 + (G + H + M + L) * 0.03125;
  gl_FragColor = vec4(r, 1.0);
}`;

export const UP = `
uniform sampler2D src;
uniform vec2 texel;
uniform float weight;
varying vec2 vUv;
vec3 t(float x, float y) { return texture2D(src, vUv + texel * vec2(x, y)).rgb; }
void main() {
  vec3 s = t(-1.0, -1.0) + t(0.0, -1.0) * 2.0 + t(1.0, -1.0) + t(-1.0, 0.0) * 2.0 + t(0.0, 0.0) * 4.0 + t(1.0, 0.0) * 2.0 + t(-1.0, 1.0) + t(0.0, 1.0) * 2.0 + t(1.0, 1.0);
  gl_FragColor = vec4(s * (weight / 16.0), 1.0);
}`;

export const COPYDEPTH = `
uniform sampler2D tDepth;
uniform vec2 uvScale;
varying vec2 vUv;
void main() {
  gl_FragDepth = texture2D(tDepth, vUv * uvScale).r;
  gl_FragColor = vec4(0.0);
}`;

export const COC = `
uniform sampler2D src;
uniform vec2 texel;
uniform vec2 uvScale;
uniform float focus;
uniform float strength;
uniform float range;
varying vec2 vUv;
void main() {
  vec2 su = vUv * uvScale;
  vec4 s = texture2D(src, su);
  float z = s.a;
  float coc = clamp(max(abs(z - focus) - range * 0.5, 0.0) / max(z, 0.01) * strength, 0.0, 1.0);
  vec3 c = s.rgb;
  c += texture2D(src, su + texel * vec2(0.5, 0.5)).rgb;
  c += texture2D(src, su - texel * vec2(0.5, 0.5)).rgb;
  gl_FragColor = vec4(c / 3.0, coc);
}`;

export const BOKEH = `
uniform sampler2D src;
uniform vec2 texel;
uniform float radius;
uniform int taps;
varying vec2 vUv;
vec4 bk(vec2 off, float r, float r0) {
  vec4 s = texture2D(src, vUv + off * radius * texel);
  float w = clamp(1.0 + min(s.a * radius, r0 + 1.0) - r * radius, 0.0, 1.0);
  return vec4(s.rgb * w, w);
}
void main() {
  vec4 c0 = texture2D(src, vUv);
  float r0 = c0.a * radius;
  vec4 a = vec4(c0.rgb, 1.0);
  a += bk(vec2(-0.19707, 0.18053), 0.26726, r0);
  a += bk(vec2(0.03304, -0.37652), 0.37796, r0);
  a += bk(vec2(0.28165, 0.36737), 0.46291, r0);
  a += bk(vec2(-0.52635, -0.09310), 0.53452, r0);
  a += bk(vec2(0.50424, -0.32076), 0.59761, r0);
  a += bk(vec2(-0.16995, 0.63221), 0.65465, r0);
  a += bk(vec2(-0.32591, -0.62752), 0.70711, r0);
  a += bk(vec2(0.71006, 0.25931), 0.75593, r0);
  a += bk(vec2(-0.74113, 0.30593), 0.80178, r0);
  a += bk(vec2(0.35822, -0.76549), 0.84515, r0);
  a += bk(vec2(0.26529, 0.84578), 0.88641, r0);
  a += bk(vec2(-0.80103, -0.46421), 0.92582, r0);
  a += bk(vec2(0.94115, -0.20691), 0.96362, r0);
  gl_FragColor = vec4(a.rgb / a.a, c0.a);
}`;

export const COMPOSITE = `
uniform sampler2D tHist;
uniform sampler2D tBloom;
uniform sampler2D tDof;
uniform sampler2D tSoft;
uniform sampler2D tOv;
uniform int useSoft;
uniform int useOv;
uniform vec2 ovScale;
uniform float barrel;
uniform float vignette;
uniform float dofRange;
uniform vec2 outSize;
uniform vec2 histUv;
uniform float sharp;
uniform float bloomI;
uniform int useBloom;
uniform float dof;
uniform float focus;
uniform float dofStrength;
uniform float mbK;
uniform float mbMax;
uniform float mbCenter;
uniform int mbTaps;
uniform sampler2D tAo;
uniform float aoK;
uniform sampler2D tExpo;
uniform float expoK;
uniform float expoKey;
uniform vec2 expoClamp;
varying vec2 vUv;
${REPROJECT}
${TONE}
${LOOK}
${LENS}
vec3 hs(vec2 uv) { return tm(texture2D(tHist, uv).rgb); }
void main() {
  vec2 uv = vUv;
  float aspect = outSize.x / outSize.y;
  if (barrel > 0.0005) {
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    float rc = 0.25 * (aspect * aspect + 1.0);
    uv = p * (1.0 + barrel * dot(p, p)) / (1.0 + barrel * rc) / vec2(aspect, 1.0) + 0.5;
  }
  uv = skyLensUv(uv);
  vec2 hu = uv * histUv;
  vec2 px = 1.0 / outSize;
  vec4 s0 = texture2D(tHist, hu);
  vec3 c = s0.rgb;
  float z0 = s0.a;
  if (sharp > 0.001) {
    vec3 e = tm(c);
    vec3 b = hs(hu + vec2(0.0, -px.y)), d = hs(hu + vec2(-px.x, 0.0)), f = hs(hu + vec2(px.x, 0.0)), h = hs(hu + vec2(0.0, px.y));
    vec3 mn4 = min(min(b, d), min(f, h));
    vec3 mx4 = max(max(b, d), max(f, h));
    vec3 hitMin = min(mn4, e) / (4.0 * mx4 + 1e-5);
    vec3 hitMax = (1.0 - max(mx4, e)) / (4.0 * mn4 - 4.0 - 1e-5);
    vec3 lobeC = max(-hitMin, hitMax);
    float lobe = max(-0.1875, min(max(lobeC.r, max(lobeC.g, lobeC.b)), 0.0)) * sharp;
    vec3 r = (lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0);
    c = itm(clamp(r, 0.0, 0.9995));
  }
  if (mbK > 0.001) {
    float mov;
    vec2 puv = reproject(uv, z0, mov);
    vec2 v = (uv - puv) * mbK * smoothstep(mbCenter, 1.05, length((vUv - 0.5) * vec2(2.0, 1.5)));
    float len = length(v * outSize);
    if (len > mbMax) { v *= mbMax / len; len = mbMax; }
    if (len > 0.75 && puv.x > -8.0 && mov < 0.5) {
      float j = ign(gl_FragCoord.xy) / 6.0;
      vec2 hv = v * histUv;
      vec4 s1 = texture2D(tHist, hu + hv * (j - 0.5));
      vec4 s2 = texture2D(tHist, hu + hv * (j - 0.3333));
      vec4 s3 = texture2D(tHist, hu + hv * (j - 0.1667));
      vec4 s4 = texture2D(tHist, hu + hv * (j + 0.0));
      vec4 s5 = texture2D(tHist, hu + hv * (j + 0.1667));
      vec4 s6 = texture2D(tHist, hu + hv * (j + 0.3333));
      float zr = z0 * 0.7;
      float w1 = step(zr, s1.a), w2 = step(zr, s2.a), w3 = step(zr, s3.a), w4 = step(zr, s4.a), w5 = step(zr, s5.a), w6 = step(zr, s6.a);
      c = (c + s1.rgb * w1 + s2.rgb * w2 + s3.rgb * w3 + s4.rgb * w4 + s5.rgb * w5 + s6.rgb * w6) / (1.0 + w1 + w2 + w3 + w4 + w5 + w6);
    }
  }
  if (dof > 0.5) {
    float coc = clamp(max(abs(z0 - focus) - dofRange * 0.5, 0.0) / max(z0, 0.01) * dofStrength, 0.0, 1.0);
    vec4 b = texture2D(tDof, uv);
    c = mix(c, b.rgb, smoothstep(0.04, 0.35, max(coc, b.a * 0.8)));
  }
  if (aoK > 0.001) c *= mix(1.0, texture2D(tAo, uv).r, aoK);
  if (expoK > 0.001) c *= exp2(clamp((expoKey - texture2D(tExpo, vec2(0.5)).r) * expoK, expoClamp.x, expoClamp.y));
  if (useSoft == 1) { vec4 sf = texture2D(tSoft, uv); c = c * (1.0 - clamp(sf.a, 0.0, 1.0)) + max(sf.rgb, 0.0); }
  if (useOv == 1) { vec4 ov = texture2D(tOv, uv * ovScale); c = c * (1.0 - clamp(ov.a, 0.0, 1.0)) + max(ov.rgb, 0.0); }
  if (useBloom == 1) c += texture2D(tBloom, uv).rgb * bloomI;
  if (vignette > 0.0005) {
    vec2 q = (vUv - 0.5) * vec2(aspect, 1.0);
    c *= 1.0 - vignette * smoothstep(0.35, 1.05, length(q));
  }
  gl_FragColor = vec4(finish(c, gl_FragCoord.xy), 1.0);
}`;

export const AO = `
uniform sampler2D tHist;
uniform vec2 histUv;
uniform vec2 aoSize;
uniform float aoRadius;
uniform float aoFar;
uniform float aoSigma;
varying vec2 vUv;
${REPROJECT}
float zAt(vec2 uv) { return texture2D(tHist, uv * histUv).a; }
void main() {
  vec2 uv = vUv;
  float z = zAt(uv);
  if (!(z > 0.05) || z > aoFar || z >= proj.w * 0.999) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
  vec3 P = viewAt(uv, z);
  vec2 px = 1.0 / aoSize;
  float zr = zAt(uv + vec2(px.x, 0.0)), zl = zAt(uv - vec2(px.x, 0.0)), zu = zAt(uv + vec2(0.0, px.y)), zd = zAt(uv - vec2(0.0, px.y));
  vec3 dx = abs(zr - z) < abs(zl - z) ? viewAt(uv + vec2(px.x, 0.0), zr) - P : P - viewAt(uv - vec2(px.x, 0.0), zl);
  vec3 dy = abs(zu - z) < abs(zd - z) ? viewAt(uv + vec2(0.0, px.y), zu) - P : P - viewAt(uv - vec2(0.0, px.y), zd);
  vec3 N = normalize(cross(dx, dy));
  if (dot(N, -P) < 0.0) N = -N;
  float R = aoRadius * mix(1.0, 6.0, smoothstep(6.0, 260.0, z));
  float ry = min(R / (2.0 * z * proj.y), 0.09);
  float rx = ry * aoSize.y / aoSize.x;
  vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
  float rot = (cell.x * 4.0 + cell.y + 0.5) * 0.3926991;
  float sum = 0.0;
  for (int i = 0; i < 10; i++) {
    float a = rot + float(i) * 2.3999632;
    float rr = sqrt((float(i) + 0.5) / 10.0);
    vec2 su = uv + vec2(cos(a) * rx, sin(a) * ry) * rr;
    if (su.x < 0.0 || su.y < 0.0 || su.x > 1.0 || su.y > 1.0) continue;
    float sz = zAt(su);
    vec3 v = viewAt(su, sz) - P;
    float vv = dot(v, v);
    float range = 1.0 - smoothstep(R * R * 0.6, R * R * 1.6, vv);
    sum += max(0.0, dot(v, N) - 0.004 * z) / (vv + 0.02 * R * R) * range;
  }
  float ao = max(0.0, 1.0 - aoSigma * sum / 10.0);
  ao = max(ao, 0.42);
  ao = mix(ao, 1.0, smoothstep(aoFar * 0.55, aoFar, z));
  gl_FragColor = vec4(ao, z, 0.0, 1.0);
}`;

export const AO_BLUR = `
uniform sampler2D tAo;
uniform vec2 aoSize;
varying vec2 vUv;
void main() {
  vec2 px = 1.0 / aoSize;
  vec2 c0 = texture2D(tAo, vUv).rg;
  float z = c0.g;
  float s = 0.0, ws = 0.0;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec2 t = texture2D(tAo, vUv + (vec2(float(x), float(y)) + 0.5) * px).rg;
    float w = exp(-abs(t.g - z) / max(0.04 * z, 0.05));
    s += t.r * w; ws += w;
  }
  gl_FragColor = vec4(ws > 1e-4 ? s / ws : c0.r, z, 0.0, 1.0);
}`;

export const EXPO = `
uniform sampler2D tHist;
uniform sampler2D tPrev;
uniform vec2 histUv;
uniform float adapt;
uniform float reset;
varying vec2 vUv;
void main() {
  float sum = 0.0, ws = 0.0;
  for (int y = 0; y < 18; y++) for (int x = 0; x < 32; x++) {
    vec2 uv = (vec2(float(x), float(y)) + 0.5) / vec2(32.0, 18.0);
    float w = max(0.15, 1.0 - 1.1 * length((uv - vec2(0.5, 0.45)) * vec2(1.0, 1.3)));
    vec3 c = texture2D(tHist, uv * histUv).rgb;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    sum += w * log2(max(l, 1e-3));
    ws += w;
  }
  float cur = sum / ws;
  float prev = texture2D(tPrev, vec2(0.5)).r;
  float v = reset > 0.5 || !(prev == prev) ? cur : mix(prev, cur, adapt);
  gl_FragColor = vec4(v, cur, 0.0, 1.0);
}`;

export const LEAN = `
uniform sampler2D tScene;
uniform vec2 outSize;
uniform vec2 uvScale;
varying vec2 vUv;
${TONE}
${LOOK}
float lumaT(vec3 c) { float l = dot(c, vec3(0.299, 0.587, 0.114)); return l / (1.0 + l); }
vec3 fxaa(vec2 uv, vec2 px) {
  vec3 m = texture2D(tScene, uv).rgb;
  vec3 nw = texture2D(tScene, uv + vec2(-1.0, -1.0) * px).rgb;
  vec3 ne = texture2D(tScene, uv + vec2(1.0, -1.0) * px).rgb;
  vec3 sw = texture2D(tScene, uv + vec2(-1.0, 1.0) * px).rgb;
  vec3 se = texture2D(tScene, uv + vec2(1.0, 1.0) * px).rgb;
  float lm = lumaT(m), lnw = lumaT(nw), lne = lumaT(ne), lsw = lumaT(sw), lse = lumaT(se);
  float lmin = min(lm, min(min(lnw, lne), min(lsw, lse)));
  float lmax = max(lm, max(max(lnw, lne), max(lsw, lse)));
  if (lmax - lmin < max(0.0312, lmax * 0.125)) return m;
  vec2 dir = vec2(-((lnw + lne) - (lsw + lse)), (lnw + lsw) - (lne + lse));
  float red = max((lnw + lne + lsw + lse) * 0.03125, 1.0 / 128.0);
  float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + red);
  dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * px;
  vec3 a = 0.5 * (texture2D(tScene, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tScene, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 b = a * 0.5 + 0.25 * (texture2D(tScene, uv - dir * 0.5).rgb + texture2D(tScene, uv + dir * 0.5).rgb);
  float lb = lumaT(b);
  return (lb < lmin || lb > lmax) ? a : b;
}
void main() {
  vec3 c = safe(fxaa(vUv * uvScale, 1.0 / outSize));
  gl_FragColor = vec4(finish(c, gl_FragCoord.xy), 1.0);
}`;
