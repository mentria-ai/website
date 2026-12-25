export const TONE = `
uniform vec4 uGrade;
uniform float uRaw;
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const mat3 toRec2020 = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956);
const mat3 fromRec2020 = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
const mat3 agxIn = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
const mat3 agxOut = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
vec3 agxCurve(vec3 x) {
  vec3 x2 = x * x, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
vec3 finish(vec3 c, vec2 fc) {
  c = max(c, 0.0);
  if (uRaw > 0.5) return sqrt(c / (1.0 + c));
  c *= uGrade.x;
  float l0 = dot(c, LUMA);
  c *= mix(uShadowTint, uHighTint, smoothstep(0.02, 0.9, l0 / (l0 + 0.25)));
  c = agxIn * (toRec2020 * c);
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  c = agxCurve(c);
  c = pow(max(c, 0.0), vec3(uGrade.z));
  float l = dot(c, LUMA);
  c = l + uGrade.y * (c - l);
  c = agxOut * c;
  c = pow(max(c, 0.0), vec3(2.2));
  c = clamp(fromRec2020 * c, 0.0, 1.0);
  c = c * c / (c + uGrade.w) * (1.0 + uGrade.w);
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  return c + (fract(52.9829189 * fract(dot(fc + 17.0, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}
`;

export const COMMON = `
precision highp sampler2DShadow;
precision highp sampler3D;
#define PI 3.14159265
uniform vec3 uSunDir;
uniform vec3 uSunE;
uniform vec3 uSH[9];
uniform sampler2D tEnv;
uniform sampler2D tNoise;
uniform vec4 uFog;
float sat(float x) { return clamp(x, 0.0, 1.0); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec3 irrSH(vec3 n) {
  return max(uSH[0] * 0.282095 + 0.488603 * (uSH[1] * n.y + uSH[2] * n.z + uSH[3] * n.x)
    + 1.092548 * (uSH[4] * n.x * n.y + uSH[5] * n.y * n.z + uSH[7] * n.x * n.z)
    + uSH[6] * 0.315392 * (3.0 * n.z * n.z - 1.0) + uSH[8] * 0.546274 * (n.x * n.x - n.y * n.y), vec3(0.0));
}
vec2 envUv(vec3 d) {
  return vec2(atan(d.x, -d.z) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
}
vec3 envAt(vec3 d, float rough) {
  float l = rough < 0.3 ? rough / 0.3 : rough < 0.5 ? 1.0 + (rough - 0.3) / 0.2 : rough < 0.75 ? 2.0 + (rough - 0.5) / 0.25 : 3.0 + (rough - 0.75) / 0.25;
  return textureLod(tEnv, envUv(d), clamp(l, 0.0, 4.0)).rgb;
}
vec3 fogColor(vec3 d) {
  vec3 h = normalize(vec3(d.x, max(d.y, 0.0) * 0.6 + 0.045, d.z));
  return envAt(h, 0.4);
}
vec3 applyFog(vec3 c, vec3 wp) {
  vec3 v = wp - cameraPosition;
  float dist = length(v);
  float k = uFog.y * v.y;
  float integ = abs(k) > 1e-4 ? (1.0 - exp(-k)) / k : 1.0 - 0.5 * k;
  float amt = 1.0 - exp(-uFog.x * exp(-uFog.y * max(cameraPosition.y - uFog.z, -4.0)) * dist * integ);
  amt = clamp(amt, 0.0, uFog.w);
  return mix(c, fogColor(v / max(dist, 1e-4)), amt);
}
vec2 envBrdf(float rough, float nv) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}
float ggx(float nh, float a) { float d = (nh * a - nh) * nh + 1.0; return a / (PI * d * d); }
float smithV(float nl, float nv, float a) {
  float gv = nl * sqrt(nv * nv * (1.0 - a) + a), gl = nv * sqrt(nl * nl * (1.0 - a) + a);
  return 0.5 / max(gv + gl, 1e-5);
}
vec3 sunSpec(vec3 n, vec3 v, vec3 f0, float rough) {
  float nl = dot(n, uSunDir);
  if (nl <= 0.0) return vec3(0.0);
  vec3 h = normalize(v + uSunDir);
  float a = max(rough * rough, 0.012); a *= a;
  float nh = sat(dot(n, h)), nv = abs(dot(n, v)) + 1e-4, vh = sat(dot(v, h));
  float fr = exp2((-5.55473 * vh - 6.98316) * vh);
  vec3 F = f0 + (vec3(sat(f0.g * 50.0)) - f0) * fr;
  return F * min(ggx(nh, a) * smithV(nl, nv, a), 40.0) * nl;
}
`;

export const SHADOW = `
uniform sampler2DShadow tShadow;
uniform sampler2D tBlock;
uniform mat4 uShadowMat;
uniform vec4 uShadowInfo;
uniform vec4 uShadowB;
uniform vec4 uTargets[12];
uniform int uTargetN;
#if TIER > 0
vec2 vogel(int i, float n, float r) {
  float a = float(i) * 2.3999632 + r;
  return vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / n);
}
#endif
float sunShadow(vec3 wp, vec3 ng) {
  float nl = dot(ng, uSunDir);
  if (nl <= 0.0) return 0.0;
  vec3 q = wp + ng * uShadowInfo.z * (1.0 + 2.0 * (1.0 - nl));
  vec3 c = (uShadowMat * vec4(q, 1.0)).xyz;
  c.z -= uShadowB.z;
  if (c.x <= 0.0 || c.y <= 0.0 || c.x >= 1.0 || c.y >= 1.0 || c.z >= 1.0) return 1.0;
  float s = 0.0;
#if TIER == 0
  vec2 t = uShadowB.y * 0.85 * uShadowInfo.xy;
  s = (texture(tShadow, vec3(c.xy + t * vec2(-1.0, -0.4), c.z)) + texture(tShadow, vec3(c.xy + t * vec2(0.4, -1.0), c.z)) + texture(tShadow, vec3(c.xy + t * vec2(1.0, 0.4), c.z)) + texture(tShadow, vec3(c.xy + t * vec2(-0.4, 1.0), c.z))) * 0.25;
#else
  float rot = ign(gl_FragCoord.xy) * 0.42;
  float bz = 0.0, bn = 0.0;
  float sr = uShadowInfo.w;
  for (int i = 0; i < BLOCK_TAPS; i++) {
    vec2 o = vogel(i, float(BLOCK_TAPS), 0.0) * sr;
    float d = textureLod(tBlock, c.xy + o * uShadowInfo.xy, 0.0).r;
    if (d < c.z - uShadowB.w) { bz += d; bn += 1.0; }
  }
  {
    float pen = bn < 0.5 ? uShadowB.y * 1.6 : clamp((c.z - bz / bn) * uShadowB.x, uShadowB.y * 1.3, sr * 0.6);
    for (int i = 0; i < PCF_TAPS; i++) {
      vec2 o = vogel(i, float(PCF_TAPS), rot) * pen;
      s += texture(tShadow, vec3(c.xy + o * uShadowInfo.xy, c.z));
    }
    s /= float(PCF_TAPS);
  }
#endif
#if TIER > 0
  for (int i = 0; i < 12; i++) {
    if (i >= uTargetN) break;
    vec3 d = uTargets[i].xyz - wp;
    float t = dot(d, uSunDir);
    if (t <= 0.0 || uTargets[i].w <= 0.0) continue;
    float r = length(d - uSunDir * t);
    s *= smoothstep(-1.0, 1.0, (r - uTargets[i].w) / (0.02 + t * 0.006));
  }
#endif
  return s;
}
`;

export const PROBE = `
uniform sampler3D tProbe;
uniform vec4 uProbeA;
uniform vec4 uProbeB;
uniform vec4 uProbeY;
uniform float uProbeScale;
vec3 probeDir(vec3 g, float dir) {
  float ny = uProbeB.y;
  vec3 c = vec3(g.x, (dir * ny + clamp(g.y, 0.5, ny - 0.5)) / (ny * 6.0), g.z);
  vec3 s = texture(tProbe, c).rgb;
  return s * s * uProbeScale;
}
vec3 irrProbe(vec3 p, vec3 n) {
  vec3 g;
  g.x = ((p.x - uProbeA.x) / uProbeA.z + 0.5) / uProbeB.x;
  g.z = ((p.z - uProbeA.y) / uProbeA.w + 0.5) / uProbeB.z;
  float y = p.y;
  g.y = y < uProbeY.y ? (y - uProbeY.x) / (uProbeY.y - uProbeY.x) : y < uProbeY.z ? 1.0 + (y - uProbeY.y) / (uProbeY.z - uProbeY.y) : 2.0 + (y - uProbeY.z) / (uProbeY.w - uProbeY.z);
  g.y += 0.5;
  vec3 w = n * n;
  return probeDir(g, n.x > 0.0 ? 0.0 : 1.0) * w.x + probeDir(g, n.y > 0.0 ? 2.0 : 3.0) * w.y + probeDir(g, n.z > 0.0 ? 4.0 : 5.0) * w.z;
}
`;

export const LIT = `
uniform vec4 uFlash;
vec3 shade(vec3 wp, vec3 n, vec3 ng, vec3 albedo, float rough, float metal, vec3 E, float cav, float sun) {
  vec3 v = normalize(cameraPosition - wp);
  float nv = abs(dot(n, v)) + 1e-4;
  vec3 f0 = mix(vec3(0.04), albedo, metal);
  vec3 dif = albedo * (1.0 - metal);
  float open = sat(lum(E) / max(lum(irrSH(ng)), 1e-3));
  float nl = sat(dot(n, uSunDir));
  vec3 L = dif / PI * (E * cav + uSunE * nl * sun);
#if TIER > 0 || defined(SHINY)
  vec3 r = reflect(-v, n);
  float hz = sat(1.0 + 1.6 * dot(r, ng));
  vec2 ab = envBrdf(rough, nv);
  vec3 local = E / PI * 0.32;
  float see = sat(open * open * 1.35) * mix(smoothstep(-0.05, 0.42, r.y), 1.0, rough * 0.6);
  vec3 env = mix(local, envAt(r, rough), see) * hz * hz * mix(1.0, cav, 0.7);
  L += env * (f0 * ab.x + ab.y);
#endif
  vec3 glint = uSunE * sunSpec(n, v, f0, rough) * sun;
#ifdef GLINT
  glint /= 1.0 + lum(glint) / GLINT;
#endif
  L += glint;
  if (uFlash.w > 0.001) { vec3 d = uFlash.xyz - wp; float r2 = dot(d, d); L += dif / PI * vec3(1.0, 0.62, 0.3) * uFlash.w * sat(dot(n, d) / sqrt(r2)) / (r2 + 0.25); }
  return L;
}
`;
