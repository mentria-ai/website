import * as FX from './fx.js';

const MAT_ID = { concrete: 0, metal: 1, paint: 2, emissive: 3 };
const SHADOW_SIZE = 2048;
const MAX_LIGHTS = 16;
const CHUNK_LIGHTS = 8;
const MAX_TRACERS = 96;
const MAX_SPARKS = 384;
const CELL_SIZE = 24;
const TESS_TARGET = 1.5;
const TESS_MAX = 24;
const MINT = [0.431, 0.953, 0.773];
const AMBER = [0.969, 0.690, 0.082];
const VSTRIDE = 12;
const VBYTES = 48;
const STRIP_MAX = 40;
const STRIP_WIDTH = 0.06;
const PROP_MAX = 12;
const TRAIL_MAX = 26;
const TRAIL_LIFE = 0.7;
const TRAIL_STEP = 0.028;
const SPEC_HEADROOM = 0.32;
const LDR_SCALE = 0.58;
const DECAL_CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1];

const GLSL_NOISE = `
float h21(vec2 p){ vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float h11(float n){ return fract(sin(n * 91.3458) * 47453.5453); }
float n2(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = h21(i); float b = h21(i + vec2(1.0, 0.0)); float c = h21(i + vec2(0.0, 1.0)); float d = h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float triNoise(vec3 p, vec3 w, float s){ return n2(p.yz * s) * w.x + n2(p.xz * s) * w.y + n2(p.xy * s) * w.z; }
`;

const GLSL_FOG = `
uniform vec3 uFogColor;
uniform vec3 uFogParam;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
vec3 applyFog(vec3 col, vec3 wpos, vec3 campos){
  vec3 d = wpos - campos;
  float dist = length(d);
  if (dist < 0.0001) return col;
  vec3 rd = d / dist;
  float hf = uFogParam.y;
  float dy = wpos.y - campos.y;
  float ha = exp(-clamp((campos.y - uFogParam.z) * hf, -12.0, 12.0));
  float hb = exp(-clamp((wpos.y - uFogParam.z) * hf, -12.0, 12.0));
  float optical = (abs(dy) > 0.001 && hf > 0.0001) ? dist * (ha - hb) / (dy * hf) : dist * ha;
  float f = 1.0 - exp(-uFogParam.x * max(optical, 0.0));
  vec3 fc = mix(uFogColor, uSunColor * 0.85, pow(max(dot(rd, -uSunDir), 0.0), 9.0) * 0.30);
  return mix(col, fc, clamp(f, 0.0, 1.0));
}
`;

const VS_WORLD = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in float aAO;
layout(location=3) in vec3 aTint;
layout(location=4) in vec2 aDetail;
uniform mat4 uViewProj;
uniform mat4 uShadowMat;
out vec3 vPos;
out vec3 vNormal;
out float vAO;
out vec3 vTint;
out vec2 vDetail;
out vec4 vShadow;
void main(){
  vPos = aPos;
  vNormal = aNormal;
  vAO = aAO;
  vTint = aTint;
  vDetail = aDetail;
  vShadow = uShadowMat * vec4(aPos + aNormal * 0.04, 1.0);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const FS_WORLD = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vPos;
in vec3 vNormal;
in float vAO;
in vec3 vTint;
in vec2 vDetail;
in vec4 vShadow;
uniform vec3 uCamPos;
uniform vec3 uAmbient;
uniform int uMat;
uniform sampler2DShadow uShadow;
uniform vec2 uShadowTexel;
uniform int uLightCount;
uniform vec3 uLightPos[8];
uniform vec3 uLightColor[8];
uniform float uLightRadius[8];
uniform vec4 uMuzzle;
uniform vec3 uMuzzleColor;
uniform float uPreExpose;
uniform float uSpecCap;
out vec4 oColor;
${GLSL_NOISE}
${GLSL_FOG}
float shadowAt(){
  if (vShadow.w <= 0.0) return 1.0;
  vec3 pc = vShadow.xyz / vShadow.w;
  if (pc.x < 0.002 || pc.x > 0.998 || pc.y < 0.002 || pc.y > 0.998 || pc.z > 1.0) return 1.0;
  float d = pc.z - 0.0018;
  float s = 0.0;
  for (int y = -1; y <= 1; y++){
    for (int x = -1; x <= 1; x++){
      s += texture(uShadow, vec3(pc.xy + vec2(float(x), float(y)) * uShadowTexel, d));
    }
  }
  return s * 0.11111;
}
void main(){
  vec3 n = normalize(vNormal);
  if (uMat == 3){
    float core = clamp(vDetail.y, 0.0, 1.0);
    vec3 e = vTint * (1.95 + 0.66 * core * (2.0 - core));
    oColor = vec4(applyFog(e, vPos, uCamPos) * uPreExpose, 1.0);
    return;
  }
  vec3 vd = uCamPos - vPos;
  float dcam = length(vd);
  vec3 v = dcam > 0.0001 ? vd / dcam : vec3(0.0, 0.0, 1.0);
  float dNear = 1.0 - smoothstep(16.0, 42.0, dcam);
  vec3 w = abs(n);
  w = w / max(w.x + w.y + w.z, 0.0001);
  float nA = triNoise(vPos, w, 1.7);
  float nB = triNoise(vPos, w, 7.9);
  float nC = triNoise(vPos, w, 0.155);
  vec2 puv = w.y > 0.5 ? vPos.xz : (w.x > w.z ? vPos.zy : vPos.xy);
  vec3 albedo;
  float specK;
  float gloss;
  float aniso = 1.0;
  if (uMat == 1){
    float streak = n2(vec2(vPos.y * 26.0, (vPos.x + vPos.z) * 1.3));
    float g = 0.185 + (nB - 0.5) * 0.05 + (streak - 0.5) * 0.055 + (nC - 0.5) * 0.05;
    float seam = 0.0;
    if (dNear > 0.0){
      float pl = n2(puv * 0.55);
      seam = (smoothstep(0.468, 0.497, pl) - smoothstep(0.503, 0.532, pl)) * dNear;
    }
    g *= 1.0 - seam * 0.44;
    vec3 temp = mix(vec3(0.92, 0.97, 1.10), vec3(1.09, 1.00, 0.90), smoothstep(0.36, 0.72, nC));
    albedo = vec3(g) * temp;
    specK = (0.30 + (nA - 0.5) * 0.14) * (1.0 - seam * 0.6);
    gloss = 54.0;
    vec3 bt = normalize(cross(n, vec3(0.0, 1.0, 0.0)) + vec3(0.0001, 0.0, 0.0));
    vec3 shv = normalize(-uSunDir + v);
    aniso = 0.55 + 1.10 * pow(1.0 - abs(dot(shv, bt)), 3.0);
  } else if (uMat == 2){
    float g = 0.355 + (nC - 0.5) * 0.034;
    albedo = vec3(g, g * 0.99, g * 0.96);
    float chip = clamp(smoothstep(0.66, 0.30, vAO) * smoothstep(0.52, 0.82, nB) * (1.0 - vDetail.y * 0.7), 0.0, 1.0);
    albedo = mix(albedo, vec3(0.166, 0.162, 0.157), chip * 0.78);
    specK = 0.10 - chip * 0.05;
    gloss = 26.0;
  } else {
    float g = 0.300 + (nC - 0.5) * 0.105 + (nA - 0.5) * 0.045 + (nB - 0.5) * 0.026;
    if (dNear > 0.0){
      float vert = clamp(1.0 - abs(n.y) * 1.6, 0.0, 1.0);
      float grain = n2(puv * 31.0);
      float sk = n2(vec2(puv.x * 4.2, puv.y * 0.20));
      float run = smoothstep(0.52, 0.94, sk) * exp(-max(vDetail.x, 0.0) * 0.85) * vert;
      g += ((grain - 0.5) * 0.055 - run * 0.115) * dNear;
    }
    albedo = vec3(g, g * 0.995, g * 0.965);
    specK = 0.035;
    gloss = 13.0;
  }
  albedo *= vTint;
  float sh = shadowAt();
  float ndl = max(dot(n, -uSunDir), 0.0);
  vec3 hv = normalize(-uSunDir + v);
  float spec = pow(max(dot(n, hv), 0.0), gloss) * specK * ndl * sh * aniso;
  spec = spec * uSpecCap / (uSpecCap + spec);
  float sky = 0.62 + 0.38 * n.y;
  vec3 col = albedo * (uAmbient * sky * vAO * (0.55 + 0.45 * vAO) + uSunColor * ndl * sh) + uSunColor * spec;
  for (int i = 0; i < 8; i++){
    if (i >= uLightCount) break;
    vec3 ld = uLightPos[i] - vPos;
    float dl = length(ld);
    float att = clamp(1.0 - dl / max(uLightRadius[i], 0.001), 0.0, 1.0);
    att *= att;
    if (att <= 0.0) continue;
    vec3 l = ld / max(dl, 0.0001);
    float nl = max(dot(n, l), 0.0);
    vec3 hl = normalize(l + v);
    float sp = pow(max(dot(n, hl), 0.0), gloss) * specK;
    col += uLightColor[i] * att * (albedo * nl + sp * nl) * vAO;
  }
  if (uMuzzle.w > 0.001){
    vec3 ld = uMuzzle.xyz - vPos;
    float dl = length(ld);
    float att = clamp(1.0 - dl / 11.0, 0.0, 1.0);
    att *= att * uMuzzle.w;
    if (att > 0.0){
      vec3 l = ld / max(dl, 0.0001);
      float nl = max(dot(n, l), 0.0);
      vec3 hl = normalize(l + v);
      col += uMuzzleColor * att * (albedo * nl + pow(max(dot(n, hl), 0.0), gloss) * specK * nl) * 2.2;
    }
  }
  oColor = vec4(applyFog(col, vPos, uCamPos) * uPreExpose, 1.0);
}`;

const VS_SHADOW = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uLightMat;
void main(){ gl_Position = uLightMat * vec4(aPos, 1.0); }`;

const FS_SHADOW = `#version 300 es
precision highp float;
void main(){}`;

const VS_FULL = `#version 300 es
out vec2 vUv;
void main(){
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vUv = (p + 1.0) * 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const VS_SKY = `#version 300 es
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uFwd;
uniform vec2 uTanFov;
out vec3 vRay;
void main(){
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vRay = uFwd + uRight * (p.x * uTanFov.x) + uUp * (p.y * uTanFov.y);
  gl_Position = vec4(p, 1.0, 1.0);
}`;

const FS_SKY = `#version 300 es
precision highp float;
in vec3 vRay;
uniform vec3 uZenith;
uniform vec3 uGround;
uniform float uPreExpose;
out vec4 oColor;
${GLSL_NOISE}
${GLSL_FOG}
void main(){
  vec3 rd = normalize(vRay);
  float up = clamp(rd.y, 0.0, 1.0);
  float sd = max(dot(rd, -uSunDir), 0.0);
  float sunUp = clamp(-uSunDir.y, -1.0, 1.0);
  float day = smoothstep(-0.09, 0.06, sunUp);
  vec3 col = mix(uFogColor, uZenith, pow(up, 0.55));
  col = mix(col, uZenith * 0.34 + vec3(0.003, 0.006, 0.018), pow(up, 2.6) * 0.5);
  float hazeA = exp(-abs(rd.y) * 17.0);
  float hazeB = exp(-abs(rd.y) * 4.4);
  float hazeC = exp(-abs(rd.y) * 1.5);
  vec3 warm = mix(uFogColor, uSunColor, 0.55);
  float lowSun = mix(0.62, 1.0, smoothstep(0.04, 0.34, sunUp));
  float toward = 0.24 + 0.76 * pow(sd * 0.5 + 0.5, 4.5);
  col += warm * (hazeA * 0.42 + hazeB * 0.15 + hazeC * 0.05) * toward * day * lowSun;
  float band = n2(rd.xz * 3.0 + rd.y * 2.0) - 0.5;
  col *= 1.0 + band * 0.05;
  col = mix(col, uGround, clamp(-rd.y * 3.2, 0.0, 1.0));
  float disc = smoothstep(0.99988, 0.99997, sd);
  col += uSunColor * (disc * 5.5 + pow(sd, 260.0) * 0.85 + (pow(sd, 34.0) * 0.26 + pow(sd, 7.0) * 0.045) * lowSun) * day;
  oColor = vec4(col * uPreExpose, 1.0);
}`;

const VS_TARGET = `#version 300 es
layout(location=0) in vec2 aCorner;
uniform mat4 uViewProj;
uniform vec3 uCenter;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uRadius;
out vec2 vUv;
out vec3 vPos;
void main(){
  vUv = aCorner;
  vPos = uCenter + uRight * (aCorner.x * uRadius) + uUp * (aCorner.y * uRadius);
  gl_Position = uViewProj * vec4(vPos, 1.0);
}`;

const FS_TARGET = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vPos;
uniform vec3 uCamPos;
uniform vec3 uAmbient;
uniform vec3 uMint;
uniform vec3 uAmberC;
uniform float uDown;
uniform float uDownAge;
uniform float uSeed;
uniform float uTime;
uniform float uPreExpose;
out vec4 oColor;
${GLSL_NOISE}
${GLSL_FOG}
void main(){
  float sq = max(abs(vUv.x), abs(vUv.y));
  float rd = length(vUv);
  vec3 w = vec3(0.0, 0.0, 1.0);
  float grain = triNoise(vPos * 3.0, w, 4.0);
  vec3 plate = vec3(0.085, 0.090, 0.098) * (0.86 + grain * 0.28);
  plate *= mix(0.55, 1.0, smoothstep(0.995, 0.90, sq));
  plate *= 1.0 - 0.28 * (smoothstep(0.62, 0.665, rd) - smoothstep(0.695, 0.735, rd));
  vec3 col = plate * (uAmbient * 3.2 + vec3(0.10));
  float ring = smoothstep(0.735, 0.756, rd) * (1.0 - smoothstep(0.844, 0.866, rd));
  float ang = atan(vUv.y, vUv.x);
  float tk = abs(fract(ang * 1.9098593 + 0.5) - 0.5) * 2.0;
  float tick = (1.0 - smoothstep(0.16, 0.30, tk)) * smoothstep(0.560, 0.578, rd) * (1.0 - smoothstep(0.668, 0.688, rd));
  float pulse = 0.86 + 0.14 * sin(uTime * 3.1415927 + uSeed);
  float core = (1.0 - smoothstep(0.215, 0.268, rd)) * pulse;
  float coreRing = smoothstep(0.300, 0.316, rd) * (1.0 - smoothstep(0.336, 0.354, rd));
  float halo = pow(max(0.0, 1.0 - rd * 0.80), 3.6) * 0.26;
  vec3 emis = uMint * (ring * 3.0 + tick * 2.1 + coreRing * 1.1 + halo) + uAmberC * core * 2.5;
  float flick = step(0.58, h11(floor(uTime * 21.0) + uSeed * 13.0)) * max(0.0, 1.0 - uDownAge) * uDown;
  col += emis * (1.0 - uDown * 0.96);
  col += uMint * (ring + tick * 0.7 + core * 0.5) * flick * 0.85;
  col *= mix(1.0, 0.30, uDown);
  oColor = vec4(applyFog(col, vPos, uCamPos) * uPreExpose, 1.0);
}`;

const VS_TRACER = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in float aSide;
layout(location=2) in float aFade;
uniform mat4 uViewProj;
out float vSide;
out float vFade;
void main(){
  vSide = aSide;
  vFade = aFade;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const FS_TRACER = `#version 300 es
precision highp float;
in float vSide;
in float vFade;
uniform float uPreExpose;
out vec4 oColor;
void main(){
  float p = 1.0 - abs(vSide);
  float i = p * p * vFade;
  vec3 c = mix(vec3(1.0, 0.80, 0.45), vec3(0.55, 1.0, 0.85), 0.35) * i * 2.4;
  oColor = vec4(c * uPreExpose, 1.0);
}`;

const VS_SPARK = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec3 aIPos;
layout(location=2) in float aIAge;
uniform mat4 uViewProj;
uniform vec3 uRight;
uniform vec3 uUp;
out vec2 vUv;
out float vAge;
void main(){
  vUv = aCorner;
  vAge = aIAge;
  float s = mix(0.055, 0.012, aIAge);
  vec3 p = aIPos + vec3(0.0, aIAge * 0.55, 0.0) + uRight * (aCorner.x * s) + uUp * (aCorner.y * s);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const FS_SPARK = `#version 300 es
precision highp float;
in vec2 vUv;
in float vAge;
uniform float uPreExpose;
out vec4 oColor;
void main(){
  float r = length(vUv);
  float a = max(0.0, 1.0 - r);
  float f = 1.0 - vAge;
  vec3 c = mix(vec3(1.0, 0.82, 0.42), vec3(0.85, 0.35, 0.14), vAge);
  oColor = vec4(c * pow(a, 2.4) * f * f * 3.0 * uPreExpose, 1.0);
}`;

const VS_FLASH = `#version 300 es
layout(location=0) in vec2 aCorner;
uniform mat4 uProj;
uniform vec3 uCenter;
uniform float uSize;
out vec2 vUv;
void main(){
  vUv = aCorner;
  gl_Position = uProj * vec4(uCenter + vec3(aCorner * uSize, 0.0), 1.0);
}`;

const FS_FLASH = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uIntensity;
uniform float uPreExpose;
out vec4 oColor;
void main(){
  float r = length(vUv);
  float core = pow(max(0.0, 1.0 - r), 2.6);
  float bx = pow(max(0.0, 1.0 - abs(vUv.x)) * max(0.0, 1.0 - abs(vUv.y) * 5.5), 3.0);
  float by = pow(max(0.0, 1.0 - abs(vUv.y)) * max(0.0, 1.0 - abs(vUv.x) * 5.5), 3.0);
  float s = core + (bx + by) * 0.55;
  oColor = vec4(vec3(1.0, 0.80, 0.46) * s * uIntensity * 4.0 * uPreExpose, 1.0);
}`;

const VS_VIEWMODEL = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in float aAO;
layout(location=3) in vec3 aTint;
uniform mat4 uProj;
uniform mat4 uModel;
out vec3 vNormal;
out vec3 vTint;
out float vAO;
out vec3 vLocal;
out vec3 vView;
void main(){
  vNormal = mat3(uModel) * aNormal;
  vTint = aTint;
  vAO = aAO;
  vLocal = aPos;
  vec4 cp = uModel * vec4(aPos, 1.0);
  vView = cp.xyz;
  gl_Position = uProj * cp;
}`;

const FS_VIEWMODEL = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vTint;
in float vAO;
in vec3 vLocal;
in vec3 vView;
uniform int uMat;
uniform vec3 uSunCam;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform float uFlash;
uniform vec3 uFlashPos;
uniform float uPreExpose;
uniform float uSpecCap;
out vec4 oColor;
${GLSL_NOISE}
void main(){
  vec3 n = normalize(vNormal);
  vec3 v = normalize(-vView);
  float wear = n2(vLocal.xz * 120.0) * 0.5 + n2(vLocal.yz * 95.0) * 0.5;
  vec3 albedo = vTint * (0.90 + wear * 0.18);
  float specK = uMat == 1 ? 0.42 : 0.09;
  float gloss = uMat == 1 ? 58.0 : 20.0;
  float key = max(dot(n, -uSunCam), 0.0);
  float fill = max(dot(n, normalize(vec3(0.45, 0.55, 0.70))), 0.0);
  vec3 hv = normalize(-uSunCam + v);
  float spec = pow(max(dot(n, hv), 0.0), gloss) * specK;
  spec = spec * uSpecCap / (uSpecCap + spec);
  vec3 col = albedo * (uAmbient * 1.7 * vAO + uSunColor * key * 0.85 + vec3(0.20, 0.24, 0.31) * fill * 0.6) + uSunColor * spec;
  vec3 fd = vView - uFlashPos;
  float fl = uFlash / (1.0 + dot(fd, fd) * 14.0);
  col += albedo * vec3(1.0, 0.74, 0.38) * fl * 3.4;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  col += vec3(0.30, 0.40, 0.50) * rim * 0.14;
  oColor = vec4(col * uPreExpose, 1.0);
}`;

const VS_GHOST = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform vec3 uPart;
out vec3 vNormal;
out vec3 vPos;
out float vLocalY;
void main(){
  vec3 lp = vec3(aPos.x * uPart.z, aPos.y * uPart.x + uPart.y, aPos.z * uPart.z);
  vNormal = mat3(uModel) * aNormal;
  vec4 wp = uModel * vec4(lp, 1.0);
  vPos = wp.xyz;
  vLocalY = lp.y;
  gl_Position = uViewProj * wp;
}`;

const FS_GHOST = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vPos;
in float vLocalY;
uniform vec3 uCamPos;
uniform vec3 uMint;
uniform float uTime;
uniform float uAlpha;
uniform float uPreExpose;
out vec4 oColor;
void main(){
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uCamPos - vPos);
  float f = 1.0 - abs(dot(n, v));
  float rim = pow(f, 2.4);
  float edge = smoothstep(0.62, 0.98, f);
  float scan = 0.5 + 0.5 * sin(vLocalY * 52.0 - uTime * 6.0);
  float band = 0.72 + 0.28 * scan;
  float body = (0.22 + 0.70 * rim) * band + edge * 0.68;
  oColor = vec4(uMint * body * uAlpha * uPreExpose, 1.0);
}`;

const VS_TRAIL = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec3 aIPos;
layout(location=2) in float aIAge;
uniform mat4 uViewProj;
uniform vec3 uRight;
uniform vec3 uUp;
out vec2 vUv;
out float vAge;
void main(){
  vUv = aCorner;
  vAge = aIAge;
  float s = mix(0.155, 0.045, aIAge);
  vec3 p = aIPos + uRight * (aCorner.x * s) + uUp * (aCorner.y * s);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

const FS_TRAIL = `#version 300 es
precision highp float;
in vec2 vUv;
in float vAge;
uniform vec3 uMint;
uniform float uAlpha;
uniform float uPreExpose;
out vec4 oColor;
void main(){
  float r = length(vUv);
  float a = max(0.0, 1.0 - r);
  float f = 1.0 - vAge;
  oColor = vec4(uMint * pow(a, 2.2) * f * f * 0.95 * uAlpha * uPreExpose, 1.0);
}`;

const FS_BRIGHT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform float uThreshold;
uniform float uKnee;
out vec4 oColor;
void main(){
  vec3 c = texture(uScene, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float k = smoothstep(uThreshold, uThreshold + uKnee, l);
  oColor = vec4(c * k, 1.0);
}`;

const FS_BLUR = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uStep;
out vec4 oColor;
void main(){
  vec3 c = texture(uSrc, vUv).rgb * 0.2270270;
  vec2 o1 = uStep * 1.3846153;
  vec2 o2 = uStep * 3.2307692;
  c += (texture(uSrc, vUv + o1).rgb + texture(uSrc, vUv - o1).rgb) * 0.3162162;
  c += (texture(uSrc, vUv + o2).rgb + texture(uSrc, vUv - o2).rgb) * 0.0702702;
  oColor = vec4(c, 1.0);
}`;

const FS_COMPOSITE = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uExposure;
uniform float uBloomStrength;
uniform float uGrain;
uniform float uTime;
uniform vec2 uRes;
uniform float uAspect;
uniform float uGlitch;
out vec4 oColor;
${GLSL_NOISE}
vec3 aces(vec3 x){
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main(){
  vec2 uv = vUv;
  vec3 c;
#ifdef GLITCH
  float g = clamp(uGlitch, 0.0, 1.0);
  float row = floor(uv.y * uRes.y / 3.0);
  float pick = step(0.74, h11(row * 1.7 + floor(uTime * 13.0)));
  float tear = (h11(row + floor(uTime * 24.0)) - 0.5) * 0.075 * g * pick;
  uv.x = clamp(uv.x + tear, 0.0, 1.0);
  float sp = 0.009 * g;
  c.r = texture(uScene, vec2(clamp(uv.x + sp, 0.0, 1.0), uv.y)).r;
  c.g = texture(uScene, uv).g;
  c.b = texture(uScene, vec2(clamp(uv.x - sp, 0.0, 1.0), uv.y)).b;
  c *= uExposure;
  c += texture(uBloom, uv).rgb * uBloomStrength;
#else
  c = texture(uScene, uv).rgb * uExposure;
  c += texture(uBloom, uv).rgb * uBloomStrength;
#endif
  c = aces(c);
  c = pow(max(c, vec3(0.0)), vec3(0.4545454));
  vec2 vd = (uv - 0.5) * vec2(uAspect, 1.0) * 2.0;
  float vig = 1.0 - smoothstep(0.75, 1.85, length(vd)) * 0.42;
  c *= vig;
  c += (h21(uv * uRes + uTime * 60.0) - 0.5) * uGrain;
#ifdef GLITCH
  float edge = smoothstep(0.30, 1.05, length(vd));
  c += (h21(uv * uRes * 1.7 + uTime * 91.0) - 0.5) * edge * g * 0.75;
  c *= 1.0 - 0.16 * g * step(0.5, fract(uv.y * uRes.y * 0.5));
  c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))), g * 0.25);
#endif
  oColor = vec4(max(c, vec3(0.0)), 1.0);
}`;

function clamp(v, lo, hi){ return v < lo ? lo : (v > hi ? hi : v); }

function m4Identity(o){
  o[0] = 1; o[1] = 0; o[2] = 0; o[3] = 0;
  o[4] = 0; o[5] = 1; o[6] = 0; o[7] = 0;
  o[8] = 0; o[9] = 0; o[10] = 1; o[11] = 0;
  o[12] = 0; o[13] = 0; o[14] = 0; o[15] = 1;
  return o;
}

function m4Perspective(o, fovy, aspect, near, far){
  const f = 1 / Math.tan(fovy * 0.5);
  const nf = 1 / (near - far);
  o[0] = f / aspect; o[1] = 0; o[2] = 0; o[3] = 0;
  o[4] = 0; o[5] = f; o[6] = 0; o[7] = 0;
  o[8] = 0; o[9] = 0; o[10] = (far + near) * nf; o[11] = -1;
  o[12] = 0; o[13] = 0; o[14] = 2 * far * near * nf; o[15] = 0;
  return o;
}

function m4Ortho(o, l, r, b, t, n, f){
  o[0] = 2 / (r - l); o[1] = 0; o[2] = 0; o[3] = 0;
  o[4] = 0; o[5] = 2 / (t - b); o[6] = 0; o[7] = 0;
  o[8] = 0; o[9] = 0; o[10] = -2 / (f - n); o[11] = 0;
  o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
  return o;
}

function m4LookAt(o, ex, ey, ez, tx, ty, tz, ux, uy, uz){
  let zx = ex - tx, zy = ey - ty, zz = ez - tz;
  let li = 1 / Math.max(Math.sqrt(zx * zx + zy * zy + zz * zz), 1e-6);
  zx *= li; zy *= li; zz *= li;
  let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
  li = Math.sqrt(xx * xx + xy * xy + xz * xz);
  if (li < 1e-6){ xx = 1; xy = 0; xz = 0; } else { li = 1 / li; xx *= li; xy *= li; xz *= li; }
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
  o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
  o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
  o[12] = -(xx * ex + xy * ey + xz * ez);
  o[13] = -(yx * ex + yy * ey + yz * ez);
  o[14] = -(zx * ex + zy * ey + zz * ez);
  o[15] = 1;
  return o;
}

function m4Mul(o, a, b){
  for (let c = 0; c < 4; c++){
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return o;
}

function m4TR(o, px, py, pz, rx, ry, rz){
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  o[0] = cy * cz + sy * sx * sz;
  o[1] = cx * sz;
  o[2] = -sy * cz + cy * sx * sz;
  o[3] = 0;
  o[4] = -cy * sz + sy * sx * cz;
  o[5] = cx * cz;
  o[6] = sy * sz + cy * sx * cz;
  o[7] = 0;
  o[8] = sy * cx;
  o[9] = -sx;
  o[10] = cy * cx;
  o[11] = 0;
  o[12] = px; o[13] = py; o[14] = pz; o[15] = 1;
  return o;
}

function m4Point(out, m, x, y, z){
  out[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
  out[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
  out[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  return out;
}

function frustumFrom(planes, m){
  const r00 = m[0], r01 = m[4], r02 = m[8], r03 = m[12];
  const r10 = m[1], r11 = m[5], r12 = m[9], r13 = m[13];
  const r20 = m[2], r21 = m[6], r22 = m[10], r23 = m[14];
  const r30 = m[3], r31 = m[7], r32 = m[11], r33 = m[15];
  planes[0] = r30 + r00; planes[1] = r31 + r01; planes[2] = r32 + r02; planes[3] = r33 + r03;
  planes[4] = r30 - r00; planes[5] = r31 - r01; planes[6] = r32 - r02; planes[7] = r33 - r03;
  planes[8] = r30 + r10; planes[9] = r31 + r11; planes[10] = r32 + r12; planes[11] = r33 + r13;
  planes[12] = r30 - r10; planes[13] = r31 - r11; planes[14] = r32 - r12; planes[15] = r33 - r13;
  planes[16] = r30 + r20; planes[17] = r31 + r21; planes[18] = r32 + r22; planes[19] = r33 + r23;
  planes[20] = r30 - r20; planes[21] = r31 - r21; planes[22] = r32 - r22; planes[23] = r33 - r23;
}

function aabbVisible(planes, mnx, mny, mnz, mxx, mxy, mxz){
  for (let i = 0; i < 24; i += 4){
    const a = planes[i], b = planes[i + 1], c = planes[i + 2], d = planes[i + 3];
    const px = a > 0 ? mxx : mnx;
    const py = b > 0 ? mxy : mny;
    const pz = c > 0 ? mxz : mnz;
    if (a * px + b * py + c * pz + d < 0) return false;
  }
  return true;
}

function sphereVisible(planes, x, y, z, r){
  for (let i = 0; i < 24; i += 4){
    const a = planes[i], b = planes[i + 1], c = planes[i + 2], d = planes[i + 3];
    const len = Math.sqrt(a * a + b * b + c * c) || 1;
    if ((a * x + b * y + c * z + d) / len < -r) return false;
  }
  return true;
}

const PROBE_DIRS = new Float32Array([
  0.76, 0.0, 0.65, -0.76, 0.0, 0.65, 0.0, 0.76, 0.65, 0.0, -0.76, 0.65,
  0.55, 0.55, 0.63, -0.55, 0.55, 0.63, 0.55, -0.55, 0.63, -0.55, -0.55, 0.63
]);
const PROBE_DIST = [0.22, 0.60];
const PROBE_WEIGHT = [0.68, 0.32];

function numOr(v, d){ return typeof v === 'number' && isFinite(v) ? v : d; }

function rgbOr(c, dr, dg, db){
  if (!c || c.length < 3) return [dr, dg, db];
  return [
    Math.max(0, numOr(c[0], dr)),
    Math.max(0, numOr(c[1], dg)),
    Math.max(0, numOr(c[2], db))
  ];
}

function primNormalized(p){
  const mn = p && p.min, mx = p && p.max;
  if (!mn || !mx || mn.length < 3 || mx.length < 3) return null;
  const o = {
    type: p.type === 'ramp' ? 'ramp' : 'box',
    min: [Math.min(mn[0], mx[0]), Math.min(mn[1], mx[1]), Math.min(mn[2], mx[2])],
    max: [Math.max(mn[0], mx[0]), Math.max(mn[1], mx[1]), Math.max(mn[2], mx[2])],
    mat: typeof p.mat === 'string' && MAT_ID[p.mat] !== undefined ? p.mat : 'concrete',
    axis: 0,
    sign: 1,
    emissive: p.emissive && p.emissive.length >= 3 ? p.emissive : null,
    tint: rgbOr(p.tint, 1, 1, 1)
  };
  const d = typeof p.dir === 'string' ? p.dir : '+x';
  o.axis = d.indexOf('z') >= 0 ? 2 : 0;
  o.sign = d.indexOf('-') >= 0 ? -1 : 1;
  if (o.max[0] - o.min[0] < 1e-4) o.max[0] = o.min[0] + 1e-4;
  if (o.max[1] - o.min[1] < 1e-4) o.max[1] = o.min[1] + 1e-4;
  if (o.max[2] - o.min[2] < 1e-4) o.max[2] = o.min[2] + 1e-4;
  return o;
}

function insidePrim(p, x, y, z, eps){
  if (x < p.min[0] + eps || x > p.max[0] - eps) return false;
  if (y < p.min[1] + eps || y > p.max[1] - eps) return false;
  if (z < p.min[2] + eps || z > p.max[2] - eps) return false;
  if (p.type !== 'ramp') return true;
  const a = p.axis;
  const span = p.max[a] - p.min[a];
  const v = a === 0 ? x : z;
  let t = (v - p.min[a]) / span;
  if (p.sign < 0) t = 1 - t;
  return y <= p.min[1] + (p.max[1] - p.min[1]) * t - eps;
}

function buildNeighbors(prims, pad){
  const out = [];
  for (let i = 0; i < prims.length; i++){
    const a = prims[i];
    const list = [];
    for (let j = 0; j < prims.length; j++){
      if (j === i) continue;
      const b = prims[j];
      if (b.max[0] + pad < a.min[0] - pad || b.min[0] - pad > a.max[0] + pad) continue;
      if (b.max[1] + pad < a.min[1] - pad || b.min[1] - pad > a.max[1] + pad) continue;
      if (b.max[2] + pad < a.min[2] - pad || b.min[2] - pad > a.max[2] + pad) continue;
      list.push(b);
    }
    out.push(list);
  }
  return out;
}

function occlusionAt(nbrs, x, y, z, nx, ny, nz){
  if (nbrs.length === 0) return 0;
  let ax = 0, ay = 1, az = 0;
  if (Math.abs(ny) > 0.9){ ax = 1; ay = 0; az = 0; }
  let t1x = ay * nz - az * ny, t1y = az * nx - ax * nz, t1z = ax * ny - ay * nx;
  let li = Math.sqrt(t1x * t1x + t1y * t1y + t1z * t1z);
  if (li < 1e-5){ t1x = 1; t1y = 0; t1z = 0; } else { li = 1 / li; t1x *= li; t1y *= li; t1z *= li; }
  const t2x = ny * t1z - nz * t1y, t2y = nz * t1x - nx * t1z, t2z = nx * t1y - ny * t1x;
  let occ = 0, wsum = 0;
  for (let p = 0; p < 8; p++){
    const a = PROBE_DIRS[p * 3], b = PROBE_DIRS[p * 3 + 1], c = PROBE_DIRS[p * 3 + 2];
    const dx = t1x * a + t2x * b + nx * c;
    const dy = t1y * a + t2y * b + ny * c;
    const dz = t1z * a + t2z * b + nz * c;
    for (let s = 0; s < 2; s++){
      const dist = PROBE_DIST[s];
      const wt = PROBE_WEIGHT[s];
      wsum += wt;
      const sx = x + dx * dist, sy = y + dy * dist, sz = z + dz * dist;
      for (let k = 0; k < nbrs.length; k++){
        if (insidePrim(nbrs[k], sx, sy, sz, 0.004)){ occ += wt; break; }
      }
    }
  }
  return wsum > 0 ? occ / wsum : 0;
}

function aoValue(nbrs, x, y, z, nx, ny, nz, borderDist){
  const occ = occlusionAt(nbrs, x, y, z, nx, ny, nz);
  let ao = 1 - occ * 0.78;
  const edge = 0.86 + 0.14 * Math.min(1, borderDist / 0.30);
  ao *= edge;
  return clamp(ao, 0.16, 1);
}

function newMesh(){ return { v: [], i: [] }; }

function pushVert(m, x, y, z, nx, ny, nz, ao, tr, tg, tb, td, bd){
  m.v.push(x, y, z, nx, ny, nz, ao, tr, tg, tb, td, bd);
}

function pushQuadGrid(m, ax, ay, az, e1x, e1y, e1z, e2x, e2y, e2z, nx, ny, nz, tr, tg, tb, nbrs){
  let cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
  if (cx * nx + cy * ny + cz * nz < 0){
    const sx = e1x, sy = e1y, sz = e1z;
    e1x = e2x; e1y = e2y; e1z = e2z;
    e2x = sx; e2y = sy; e2z = sz;
  }
  const w = Math.sqrt(e1x * e1x + e1y * e1y + e1z * e1z);
  const h = Math.sqrt(e2x * e2x + e2y * e2y + e2z * e2z);
  const nu = clamp(Math.round(w / TESS_TARGET), 1, TESS_MAX);
  const nv = clamp(Math.round(h / TESS_TARGET), 1, TESS_MAX);
  const topY = ay + Math.max(0, e1y) + Math.max(0, e2y);
  const base = m.v.length / VSTRIDE;
  for (let j = 0; j <= nv; j++){
    const fv = j / nv;
    for (let i = 0; i <= nu; i++){
      const fu = i / nu;
      const x = ax + e1x * fu + e2x * fv;
      const y = ay + e1y * fu + e2y * fv;
      const z = az + e1z * fu + e2z * fv;
      const bd = Math.min(fu * w, (1 - fu) * w, fv * h, (1 - fv) * h);
      pushVert(m, x, y, z, nx, ny, nz, aoValue(nbrs, x, y, z, nx, ny, nz, bd), tr, tg, tb,
        clamp(topY - y, 0, 8), clamp(bd / 0.35, 0, 1));
    }
  }
  const row = nu + 1;
  for (let j = 0; j < nv; j++){
    for (let i = 0; i < nu; i++){
      const v00 = base + j * row + i;
      const v10 = v00 + 1;
      const v01 = v00 + row;
      const v11 = v01 + 1;
      m.i.push(v00, v10, v11, v00, v11, v01);
    }
  }
}

function pushTri(m, ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, tr, tg, tb, nbrs){
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = cx - ax, vy = cy - ay, vz = cz - az;
  const kx = uy * vz - uz * vy, ky = uz * vx - ux * vz, kz = ux * vy - uy * vx;
  let p1x = bx, p1y = by, p1z = bz, p2x = cx, p2y = cy, p2z = cz;
  if (kx * nx + ky * ny + kz * nz < 0){
    p1x = cx; p1y = cy; p1z = cz;
    p2x = bx; p2y = by; p2z = bz;
  }
  const topY = Math.max(ay, Math.max(p1y, p2y));
  const base = m.v.length / VSTRIDE;
  pushVert(m, ax, ay, az, nx, ny, nz, aoValue(nbrs, ax, ay, az, nx, ny, nz, 0.02), tr, tg, tb, clamp(topY - ay, 0, 8), 1);
  pushVert(m, p1x, p1y, p1z, nx, ny, nz, aoValue(nbrs, p1x, p1y, p1z, nx, ny, nz, 0.02), tr, tg, tb, clamp(topY - p1y, 0, 8), 1);
  pushVert(m, p2x, p2y, p2z, nx, ny, nz, aoValue(nbrs, p2x, p2y, p2z, nx, ny, nz, 0.02), tr, tg, tb, clamp(topY - p2y, 0, 8), 1);
  m.i.push(base, base + 1, base + 2);
}

function pushFlatQuad(m, ax, ay, az, e1x, e1y, e1z, e2x, e2y, e2z, nx, ny, nz, ao, tr, tg, tb){
  let cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
  if (cx * nx + cy * ny + cz * nz < 0){
    const sx = e1x, sy = e1y, sz = e1z;
    e1x = e2x; e1y = e2y; e1z = e2z;
    e2x = sx; e2y = sy; e2z = sz;
  }
  const base = m.v.length / VSTRIDE;
  pushVert(m, ax, ay, az, nx, ny, nz, ao, tr, tg, tb, 0, 1);
  pushVert(m, ax + e1x, ay + e1y, az + e1z, nx, ny, nz, ao, tr, tg, tb, 0, 1);
  pushVert(m, ax + e2x, ay + e2y, az + e2z, nx, ny, nz, ao, tr, tg, tb, 0, 1);
  pushVert(m, ax + e1x + e2x, ay + e1y + e2y, az + e1z + e2z, nx, ny, nz, ao, tr, tg, tb, 0, 1);
  m.i.push(base, base + 1, base + 3, base, base + 3, base + 2);
}

function pushPlainBox(m, x0, y0, z0, x1, y1, z1, tr, tg, tb){
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  pushFlatQuad(m, x1, y0, z0, 0, h, 0, 0, 0, d, 1, 0, 0, 0.74, tr, tg, tb);
  pushFlatQuad(m, x0, y0, z0, 0, h, 0, 0, 0, d, -1, 0, 0, 0.70, tr, tg, tb);
  pushFlatQuad(m, x0, y1, z0, w, 0, 0, 0, 0, d, 0, 1, 0, 0.94, tr, tg, tb);
  pushFlatQuad(m, x0, y0, z0, w, 0, 0, 0, 0, d, 0, -1, 0, 0.46, tr, tg, tb);
  pushFlatQuad(m, x0, y0, z1, w, 0, 0, 0, h, 0, 0, 0, 1, 0.74, tr, tg, tb);
  pushFlatQuad(m, x0, y0, z0, w, 0, 0, 0, h, 0, 0, 0, -1, 0.70, tr, tg, tb);
}

function stripNormalized(s){
  const a = s && s.from, b = s && s.to;
  if (!a || !b || a.length < 3 || b.length < 3) return null;
  const ax = numOr(a[0], 0), ay = numOr(a[1], 0), az = numOr(a[2], 0);
  const bx = numOr(b[0], 0), by = numOr(b[1], 0), bz = numOr(b[2], 0);
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (len < 1e-4) return null;
  const c = rgbOr(s.color, MINT[0], MINT[1], MINT[2]);
  const wid = typeof s.width === 'number' && s.width > 0.004 && isFinite(s.width) ? Math.min(s.width, 1.5) : STRIP_WIDTH;
  return { ax: ax, ay: ay, az: az, dx: dx, dy: dy, dz: dz, len: len, r: c[0], g: c[1], b: c[2], w: wid };
}

function emitStrip(m, s){
  const ux = s.dx / s.len, uy = s.dy / s.len, uz = s.dz / s.len;
  let sx, sy, sz, nx, ny, nz;
  if (Math.abs(uy) < 0.7){
    nx = 0; ny = 1; nz = 0;
    sx = ny * uz - nz * uy; sy = nz * ux - nx * uz; sz = nx * uy - ny * ux;
  } else {
    const rx = Math.abs(uz) < 0.9 ? 0 : 1;
    const rz = Math.abs(uz) < 0.9 ? 1 : 0;
    sx = uy * rz - uz * 0; sy = uz * rx - ux * rz; sz = ux * 0 - uy * rx;
    nx = sy * uz - sz * uy; ny = sz * ux - sx * uz; nz = sx * uy - sy * ux;
  }
  let sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
  if (sl < 1e-5) return;
  sl = 1 / sl;
  sx *= sl; sy *= sl; sz *= sl;
  let nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (nl < 1e-5) return;
  nl = 1 / nl;
  nx *= nl; ny *= nl; nz *= nl;
  const hw = s.w * 0.5;
  const ox = s.ax - sx * hw, oy = s.ay - sy * hw, oz = s.az - sz * hw;
  const tr = s.r * 1.35, tg = s.g * 1.35, tb = s.b * 1.35;
  pushFlatQuad(m, ox, oy, oz, s.dx, s.dy, s.dz, sx * s.w, sy * s.w, sz * s.w, nx, ny, nz, 1, tr, tg, tb);
  pushFlatQuad(m, ox, oy, oz, s.dx, s.dy, s.dz, sx * s.w, sy * s.w, sz * s.w, -nx, -ny, -nz, 1, tr, tg, tb);
}

function emitLampLens(m, x, y, z, cr, cg, cb){
  pushPlainBox(m, x - 0.105, y - 0.030, z - 0.050, x + 0.105, y + 0.030, z + 0.050, cr * 1.25, cg * 1.25, cb * 1.25);
}

function emitLampBody(m, x, y, z){
  const g = 0.82;
  pushPlainBox(m, x - 0.128, y + 0.030, z - 0.064, x + 0.128, y + 0.076, z + 0.064, g, g, g);
  pushPlainBox(m, x - 0.018, y + 0.076, z - 0.018, x + 0.018, y + 0.146, z + 0.018, g * 0.9, g * 0.9, g * 0.9);
  pushPlainBox(m, x - 0.128, y - 0.040, z - 0.064, x - 0.110, y + 0.030, z + 0.064, g * 0.8, g * 0.8, g * 0.8);
  pushPlainBox(m, x + 0.110, y - 0.040, z - 0.064, x + 0.128, y + 0.030, z + 0.064, g * 0.8, g * 0.8, g * 0.8);
}

function emitBoxFace(m, p, face, tr, tg, tb, nbrs){
  const x0 = p.min[0], y0 = p.min[1], z0 = p.min[2];
  const x1 = p.max[0], y1 = p.max[1], z1 = p.max[2];
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  if (face === 0) pushQuadGrid(m, x1, y0, z0, 0, h, 0, 0, 0, d, 1, 0, 0, tr, tg, tb, nbrs);
  else if (face === 1) pushQuadGrid(m, x0, y0, z0, 0, h, 0, 0, 0, d, -1, 0, 0, tr, tg, tb, nbrs);
  else if (face === 2) pushQuadGrid(m, x0, y1, z0, w, 0, 0, 0, 0, d, 0, 1, 0, tr, tg, tb, nbrs);
  else if (face === 3) pushQuadGrid(m, x0, y0, z0, w, 0, 0, 0, 0, d, 0, -1, 0, tr, tg, tb, nbrs);
  else if (face === 4) pushQuadGrid(m, x0, y0, z1, w, 0, 0, 0, h, 0, 0, 0, 1, tr, tg, tb, nbrs);
  else pushQuadGrid(m, x0, y0, z0, w, 0, 0, 0, h, 0, 0, 0, -1, tr, tg, tb, nbrs);
}

function emitPrim(m, p, tr, tg, tb, nbrs){
  if (p.type !== 'ramp'){
    for (let f = 0; f < 6; f++) emitBoxFace(m, p, f, tr, tg, tb, nbrs);
    return;
  }
  const x0 = p.min[0], y0 = p.min[1], z0 = p.min[2];
  const x1 = p.max[0], y1 = p.max[1], z1 = p.max[2];
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  emitBoxFace(m, p, 3, tr, tg, tb, nbrs);
  if (p.axis === 0){
    if (p.sign > 0){
      emitBoxFace(m, p, 0, tr, tg, tb, nbrs);
      let nl = Math.sqrt(h * h + w * w);
      pushQuadGrid(m, x0, y0, z0, 0, 0, d, w, h, 0, -h / nl, w / nl, 0, tr, tg, tb, nbrs);
      pushTri(m, x0, y0, z1, x1, y0, z1, x1, y1, z1, 0, 0, 1, tr, tg, tb, nbrs);
      pushTri(m, x0, y0, z0, x1, y0, z0, x1, y1, z0, 0, 0, -1, tr, tg, tb, nbrs);
    } else {
      emitBoxFace(m, p, 1, tr, tg, tb, nbrs);
      let nl = Math.sqrt(h * h + w * w);
      pushQuadGrid(m, x0, y1, z0, 0, 0, d, w, -h, 0, h / nl, w / nl, 0, tr, tg, tb, nbrs);
      pushTri(m, x1, y0, z1, x0, y0, z1, x0, y1, z1, 0, 0, 1, tr, tg, tb, nbrs);
      pushTri(m, x1, y0, z0, x0, y0, z0, x0, y1, z0, 0, 0, -1, tr, tg, tb, nbrs);
    }
  } else {
    if (p.sign > 0){
      emitBoxFace(m, p, 4, tr, tg, tb, nbrs);
      let nl = Math.sqrt(h * h + d * d);
      pushQuadGrid(m, x0, y0, z0, 0, h, d, w, 0, 0, 0, d / nl, -h / nl, tr, tg, tb, nbrs);
      pushTri(m, x1, y0, z0, x1, y0, z1, x1, y1, z1, 1, 0, 0, tr, tg, tb, nbrs);
      pushTri(m, x0, y0, z0, x0, y0, z1, x0, y1, z1, -1, 0, 0, tr, tg, tb, nbrs);
    } else {
      emitBoxFace(m, p, 5, tr, tg, tb, nbrs);
      let nl = Math.sqrt(h * h + d * d);
      pushQuadGrid(m, x0, y1, z0, 0, -h, d, w, 0, 0, 0, d / nl, h / nl, tr, tg, tb, nbrs);
      pushTri(m, x1, y0, z1, x1, y0, z0, x1, y1, z0, 1, 0, 0, tr, tg, tb, nbrs);
      pushTri(m, x0, y0, z1, x0, y0, z0, x0, y1, z0, -1, 0, 0, tr, tg, tb, nbrs);
    }
  }
}

function vmAO(ny, ay, lo, hi){
  const t = hi > lo ? (ay - lo) / (hi - lo) : 0.5;
  return clamp(0.42 + 0.34 * (0.5 + 0.5 * ny) + 0.24 * clamp(t, 0, 1), 0.2, 1);
}

function vmQuad(m, ax, ay, az, e1x, e1y, e1z, e2x, e2y, e2z, nx, ny, nz, tr, tg, tb, lo, hi){
  let cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
  if (cx * nx + cy * ny + cz * nz < 0){
    const sx = e1x, sy = e1y, sz = e1z;
    e1x = e2x; e1y = e2y; e1z = e2z;
    e2x = sx; e2y = sy; e2z = sz;
  }
  const base = m.v.length / VSTRIDE;
  for (let j = 0; j < 2; j++){
    for (let i = 0; i < 2; i++){
      const x = ax + e1x * i + e2x * j;
      const y = ay + e1y * i + e2y * j;
      const z = az + e1z * i + e2z * j;
      pushVert(m, x, y, z, nx, ny, nz, vmAO(ny, y, lo, hi), tr, tg, tb, 0, 1);
    }
  }
  m.i.push(base, base + 1, base + 3, base, base + 3, base + 2);
}

function vmBox(m, x0, y0, z0, x1, y1, z1, tr, tg, tb){
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  vmQuad(m, x1, y0, z0, 0, h, 0, 0, 0, d, 1, 0, 0, tr, tg, tb, y0, y1);
  vmQuad(m, x0, y0, z0, 0, h, 0, 0, 0, d, -1, 0, 0, tr, tg, tb, y0, y1);
  vmQuad(m, x0, y1, z0, w, 0, 0, 0, 0, d, 0, 1, 0, tr, tg, tb, y0, y1);
  vmQuad(m, x0, y0, z0, w, 0, 0, 0, 0, d, 0, -1, 0, tr, tg, tb, y0, y1);
  vmQuad(m, x0, y0, z1, w, 0, 0, 0, h, 0, 0, 0, 1, tr, tg, tb, y0, y1);
  vmQuad(m, x0, y0, z0, w, 0, 0, 0, h, 0, 0, 0, -1, tr, tg, tb, y0, y1);
}

function vmCyl(m, cx, cy, za, zb, r, segs, tr, tg, tb){
  const base = m.v.length / VSTRIDE;
  for (let i = 0; i <= segs; i++){
    const a = (i / segs) * Math.PI * 2;
    const nx = Math.cos(a), ny = Math.sin(a);
    const px = cx + nx * r, py = cy + ny * r;
    pushVert(m, px, py, za, nx, ny, 0, vmAO(ny, py, cy - r, cy + r), tr, tg, tb, 0, 1);
    pushVert(m, px, py, zb, nx, ny, 0, vmAO(ny, py, cy - r, cy + r), tr, tg, tb, 0, 1);
  }
  for (let i = 0; i < segs; i++){
    const a0 = base + i * 2, a1 = a0 + 1, b0 = a0 + 2, b1 = a0 + 3;
    m.i.push(a0, b0, b1, a0, b1, a1);
  }
  for (let s = 0; s < 2; s++){
    const z = s === 0 ? zb : za;
    const nz = s === 0 ? 1 : -1;
    const c = m.v.length / VSTRIDE;
    pushVert(m, cx, cy, z, 0, 0, nz, 0.72, tr, tg, tb, 0, 1);
    for (let i = 0; i <= segs; i++){
      const a = (i / segs) * Math.PI * 2;
      pushVert(m, cx + Math.cos(a) * r, cy + Math.sin(a) * r, z, 0, 0, nz, 0.66, tr, tg, tb, 0, 1);
    }
    for (let i = 0; i < segs; i++){
      if (nz > 0) m.i.push(c, c + 1 + i, c + 2 + i);
      else m.i.push(c, c + 2 + i, c + 1 + i);
    }
  }
}

function rotateRangeX(m, fromVert, angle, pivotY, pivotZ){
  const c = Math.cos(angle), s = Math.sin(angle);
  for (let i = fromVert; i < m.v.length / VSTRIDE; i++){
    const o = i * VSTRIDE;
    const y = m.v[o + 1] - pivotY, z = m.v[o + 2] - pivotZ;
    m.v[o + 1] = pivotY + y * c - z * s;
    m.v[o + 2] = pivotZ + y * s + z * c;
    const ny = m.v[o + 4], nz = m.v[o + 5];
    m.v[o + 4] = ny * c - nz * s;
    m.v[o + 5] = ny * s + nz * c;
  }
}

function buildViewmodel(){
  const m = newMesh();
  const parts = [];
  const gunMetal = [0.115, 0.120, 0.130];
  const polymer = [0.145, 0.150, 0.152];
  const dark = [0.075, 0.078, 0.082];
  function begin(){ return m.i.length; }
  function end(start, mat, dyn){ parts.push({ start: start, count: m.i.length - start, mat: mat, dyn: dyn ? 1 : 0 }); }

  let s = begin();
  vmBox(m, -0.029, -0.030, -0.205, 0.029, 0.041, 0.165, gunMetal[0], gunMetal[1], gunMetal[2]);
  vmBox(m, -0.031, 0.041, -0.115, 0.031, 0.053, 0.105, dark[0], dark[1], dark[2]);
  end(s, 1, false);

  s = begin();
  vmBox(m, -0.025, -0.024, -0.425, 0.025, 0.022, -0.205, polymer[0], polymer[1], polymer[2]);
  vmBox(m, -0.026, 0.022, -0.400, 0.026, 0.031, -0.230, dark[0], dark[1], dark[2]);
  end(s, 2, false);

  s = begin();
  vmCyl(m, 0.0, 0.004, -0.620, -0.400, 0.0115, 10, gunMetal[0] * 0.9, gunMetal[1] * 0.9, gunMetal[2] * 0.95);
  vmCyl(m, 0.0, 0.004, -0.672, -0.620, 0.0180, 10, dark[0], dark[1], dark[2]);
  end(s, 1, false);

  s = begin();
  vmBox(m, -0.004, 0.053, -0.412, 0.004, 0.092, -0.396, dark[0], dark[1], dark[2]);
  vmBox(m, -0.014, 0.053, 0.020, -0.008, 0.086, 0.036, dark[0], dark[1], dark[2]);
  vmBox(m, 0.008, 0.053, 0.020, 0.014, 0.086, 0.036, dark[0], dark[1], dark[2]);
  end(s, 1, false);

  s = begin();
  let v0 = m.v.length / VSTRIDE;
  vmBox(m, -0.021, -0.150, 0.010, 0.021, -0.026, 0.098, polymer[0] * 0.9, polymer[1] * 0.9, polymer[2] * 0.9);
  rotateRangeX(m, v0, -0.30, -0.026, 0.055);
  end(s, 2, false);

  s = begin();
  vmBox(m, -0.024, -0.008, 0.165, 0.024, 0.044, 0.238, polymer[0], polymer[1], polymer[2]);
  vmBox(m, -0.031, -0.020, 0.238, 0.031, 0.058, 0.300, polymer[0] * 0.95, polymer[1] * 0.95, polymer[2] * 0.95);
  end(s, 2, false);

  s = begin();
  v0 = m.v.length / VSTRIDE;
  vmBox(m, -0.020, -0.168, -0.108, 0.020, -0.028, -0.010, dark[0] * 1.15, dark[1] * 1.15, dark[2] * 1.15);
  rotateRangeX(m, v0, 0.14, -0.028, -0.060);
  end(s, 2, true);

  return {
    verts: new Float32Array(m.v),
    idx: new Uint32Array(m.i),
    parts: parts,
    muzzle: [0, 0.004, -0.678]
  };
}

function ghostCapsule(m, cx, cz, y0, y1, r, segs, rings){
  const base = m.v.length / 6;
  for (let j = 0; j <= rings; j++){
    const a = -Math.PI * 0.5 + (j / rings) * Math.PI;
    const ca = Math.cos(a), sa = Math.sin(a);
    const cy = j * 2 < rings ? y0 : y1;
    for (let i = 0; i <= segs; i++){
      const t = (i / segs) * Math.PI * 2;
      const nx = Math.cos(t) * ca, nz = Math.sin(t) * ca;
      m.v.push(cx + nx * r, cy + sa * r, cz + nz * r, nx, sa, nz);
    }
  }
  const row = segs + 1;
  for (let j = 0; j < rings; j++){
    for (let i = 0; i < segs; i++){
      const v00 = base + j * row + i;
      const v10 = v00 + 1;
      const v01 = v00 + row;
      const v11 = v01 + 1;
      m.i.push(v00, v01, v11, v00, v11, v10);
    }
  }
}

function buildGhost(){
  const m = { v: [], i: [] };
  const parts = [];
  let s = m.i.length;
  ghostCapsule(m, -0.095, 0, 0.20, 0.62, 0.098, 9, 6);
  ghostCapsule(m, 0.095, 0, 0.20, 0.62, 0.098, 9, 6);
  parts.push({ start: s, count: m.i.length - s, tuck: 1 });
  s = m.i.length;
  ghostCapsule(m, 0, 0, 0.95, 1.36, 0.195, 11, 7);
  ghostCapsule(m, -0.245, 0, 1.03, 1.30, 0.058, 7, 5);
  ghostCapsule(m, 0.245, 0, 1.03, 1.30, 0.058, 7, 5);
  parts.push({ start: s, count: m.i.length - s, tuck: 0 });
  s = m.i.length;
  ghostCapsule(m, 0, 0, 1.655, 1.665, 0.118, 11, 8);
  parts.push({ start: s, count: m.i.length - s, tuck: 0 });
  return { verts: new Float32Array(m.v), idx: new Uint32Array(m.i), parts: parts };
}

function makeProgram(gl, vsSrc, fsSrc){
  const vs = gl.createShader(gl.VERTEX_SHADER);
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(fs, fsSrc);
  gl.compileShader(fs);
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  const ok = gl.getProgramParameter(p, gl.LINK_STATUS);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!ok){
    const log = gl.getProgramInfoLog(p) || '';
    gl.deleteProgram(p);
    throw 'phosphor renderer: shader link failed ' + log;
  }
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++){
    const info = gl.getActiveUniform(p, i);
    if (!info) continue;
    let name = info.name;
    const br = name.indexOf('[');
    if (br >= 0) name = name.slice(0, br);
    u[name] = gl.getUniformLocation(p, info.name);
  }
  return { p: p, u: u };
}

export function createRenderer(canvas){
  if (!canvas || typeof canvas.getContext !== 'function') throw 'phosphor renderer: no canvas';
  let gl = canvas.getContext('webgl2', {
    alpha: false,
    depth: true,
    stencil: false,
    antialias: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
    failIfMajorPerformanceCaveat: false
  });
  if (!gl) throw 'phosphor renderer: WebGL2 unavailable';

  const lostCbs = [];
  const restoredCbs = [];
  let contextLost = false;
  let worldDef = null;
  let world = null;
  let vm = buildViewmodel();
  let gm = buildGhost();
  let gfxOn = false;
  let E = null;
  let enhancedFailed = false;
  const particles = FX.createParticles(900);
  const motion = FX.createMotion();
  const recoilFx = FX.createRecoilSpring();
  let seenSparks = new WeakMap();
  let lastMuzzle = 0;
  let shotFrame = false;
  let flashSpin = 0;
  const texSrc = { panel: null, floor: null, voidImg: null, voidHorizon: -1, procPanel: null, procFloor: null };
  let texLoadStarted = false;

  const P = {};
  const GLB = {
    staticVAO: null, staticVBO: null, staticIBO: null,
    vmVAO: null, vmVBO: null, vmIBO: null,
    quadVBO: null, quadVAO: null, sparkVAO: null, sparkVBO: null,
    tracerVAO: null, tracerVBO: null, tracerIBO: null,
    ghostVAO: null, ghostVBO: null, ghostIBO: null,
    trailVAO: null, trailVBO: null,
    emptyVAO: null,
    shadowFB: null, shadowTex: null,
    scene: null, bloomA: null, bloomB: null,
    sceneW: 0, sceneH: 0, bloomW: 0, bloomH: 0
  };
  let hdr = false;

  const mProj = new Float32Array(16);
  const mView = new Float32Array(16);
  const mVP = new Float32Array(16);
  const mLightView = new Float32Array(16);
  const mLightProj = new Float32Array(16);
  const mLightVP = new Float32Array(16);
  const mShadow = new Float32Array(16);
  const mBias = new Float32Array([0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1]);
  const mGunProj = new Float32Array(16);
  const mGun = new Float32Array(16);
  const mMagLocal = new Float32Array(16);
  const mMag = new Float32Array(16);
  const mTmpA = new Float32Array(16);
  const planes = new Float32Array(24);
  const tmp3 = new Float32Array(3);
  const tmp3b = new Float32Array(3);
  let tip = null;
  const sunCam = new Float32Array(3);
  const tracerData = new Float32Array(MAX_TRACERS * 4 * 5);
  const sparkData = new Float32Array(MAX_SPARKS * 4);
  const trailData = new Float32Array(TRAIL_MAX * 4);
  const trailHist = new Float32Array(TRAIL_MAX * 4);
  const mGhost = new Float32Array(16);
  const QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);

  let trailHead = -1;
  let trailCount = 0;
  let time = 0;
  let qScale = 1;
  let drawW = 1;
  let drawH = 1;
  let lastClientW = -1;
  let lastClientH = -1;
  let sizeDirty = true;

  function s1i(pr, n, v){ const l = pr.u[n]; if (l) gl.uniform1i(l, v); }
  function s1f(pr, n, v){ const l = pr.u[n]; if (l) gl.uniform1f(l, v); }
  function s2f(pr, n, a, b){ const l = pr.u[n]; if (l) gl.uniform2f(l, a, b); }
  function s3f(pr, n, a, b, c){ const l = pr.u[n]; if (l) gl.uniform3f(l, a, b, c); }
  function s3v(pr, n, v){ const l = pr.u[n]; if (l) gl.uniform3fv(l, v); }
  function s4f(pr, n, a, b, c, d){ const l = pr.u[n]; if (l) gl.uniform4f(l, a, b, c, d); }
  function s1fv(pr, n, v){ const l = pr.u[n]; if (l) gl.uniform1fv(l, v); }
  function sm4(pr, n, v){ const l = pr.u[n]; if (l) gl.uniformMatrix4fv(l, false, v); }

  function meshVAO(vbo, ibo){
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VBYTES, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, VBYTES, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, VBYTES, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, VBYTES, 28);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, VBYTES, 40);
    gl.bindVertexArray(null);
    return vao;
  }

  function makeTarget(w, h, float, depth){
    const t = { fb: gl.createFramebuffer(), tex: gl.createTexture(), depth: null, w: w, h: h };
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    if (float && hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    if (depth){
      t.depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, t.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.depth);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return t;
  }

  function dropTarget(t){
    if (!t) return;
    if (t.depth) gl.deleteRenderbuffer(t.depth);
    if (t.tex) gl.deleteTexture(t.tex);
    if (t.fb) gl.deleteFramebuffer(t.fb);
  }

  function initGL(){
    hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    P.world = makeProgram(gl, VS_WORLD, FS_WORLD);
    P.shadow = makeProgram(gl, VS_SHADOW, FS_SHADOW);
    P.sky = makeProgram(gl, VS_SKY, FS_SKY);
    P.target = makeProgram(gl, VS_TARGET, FS_TARGET);
    P.tracer = makeProgram(gl, VS_TRACER, FS_TRACER);
    P.spark = makeProgram(gl, VS_SPARK, FS_SPARK);
    P.flash = makeProgram(gl, VS_FLASH, FS_FLASH);
    P.viewmodel = makeProgram(gl, VS_VIEWMODEL, FS_VIEWMODEL);
    P.ghost = makeProgram(gl, VS_GHOST, FS_GHOST);
    P.trail = makeProgram(gl, VS_TRAIL, FS_TRAIL);
    P.bright = makeProgram(gl, VS_FULL, FS_BRIGHT);
    P.blur = makeProgram(gl, VS_FULL, FS_BLUR);
    P.composite = makeProgram(gl, VS_FULL, FS_COMPOSITE);
    P.glitch = makeProgram(gl, VS_FULL, '#version 300 es\n#define GLITCH 1\n' + FS_COMPOSITE.slice(FS_COMPOSITE.indexOf('\n') + 1));

    GLB.emptyVAO = gl.createVertexArray();

    GLB.quadVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.quadVBO);
    gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);

    GLB.quadVAO = gl.createVertexArray();
    gl.bindVertexArray(GLB.quadVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.quadVBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);

    GLB.sparkVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.sparkVBO);
    gl.bufferData(gl.ARRAY_BUFFER, sparkData.byteLength, gl.DYNAMIC_DRAW);
    GLB.sparkVAO = gl.createVertexArray();
    gl.bindVertexArray(GLB.sparkVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.quadVBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.sparkVBO);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 16, 12);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);

    GLB.tracerVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.tracerVBO);
    gl.bufferData(gl.ARRAY_BUFFER, tracerData.byteLength, gl.DYNAMIC_DRAW);
    const tidx = new Uint32Array(MAX_TRACERS * 6);
    for (let i = 0; i < MAX_TRACERS; i++){
      const b = i * 4;
      tidx[i * 6] = b; tidx[i * 6 + 1] = b + 1; tidx[i * 6 + 2] = b + 2;
      tidx[i * 6 + 3] = b; tidx[i * 6 + 4] = b + 2; tidx[i * 6 + 5] = b + 3;
    }
    GLB.tracerIBO = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, GLB.tracerIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tidx, gl.STATIC_DRAW);
    GLB.tracerVAO = gl.createVertexArray();
    gl.bindVertexArray(GLB.tracerVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.tracerVBO);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, GLB.tracerIBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 16);
    gl.bindVertexArray(null);

    GLB.trailVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.trailVBO);
    gl.bufferData(gl.ARRAY_BUFFER, trailData.byteLength, gl.DYNAMIC_DRAW);
    GLB.trailVAO = gl.createVertexArray();
    gl.bindVertexArray(GLB.trailVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.quadVBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.trailVBO);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 16, 12);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);

    GLB.ghostVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.ghostVBO);
    gl.bufferData(gl.ARRAY_BUFFER, gm.verts, gl.STATIC_DRAW);
    GLB.ghostIBO = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, GLB.ghostIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, gm.idx, gl.STATIC_DRAW);
    GLB.ghostVAO = gl.createVertexArray();
    gl.bindVertexArray(GLB.ghostVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.ghostVBO);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, GLB.ghostIBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);

    GLB.vmVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.vmVBO);
    gl.bufferData(gl.ARRAY_BUFFER, vm.verts, gl.STATIC_DRAW);
    GLB.vmIBO = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, GLB.vmIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, vm.idx, gl.STATIC_DRAW);
    GLB.vmVAO = meshVAO(GLB.vmVBO, GLB.vmIBO);

    GLB.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, GLB.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    GLB.shadowFB = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, GLB.shadowFB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, GLB.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.clearDepth(1);
    gl.depthFunc(gl.LEQUAL);
    gl.frontFace(gl.CCW);
    gl.cullFace(gl.BACK);
    gl.disable(gl.DITHER);
    sizeDirty = true;
  }

  function onLost(e){
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    contextLost = true;
    for (let i = 0; i < lostCbs.length; i++) lostCbs[i]();
  }

  function onRestored(){
    contextLost = false;
    GLB.sceneW = 0;
    GLB.sceneH = 0;
    GLB.scene = null;
    GLB.bloomA = null;
    GLB.bloomB = null;
    GLB.staticVAO = null;
    GLB.staticVBO = null;
    GLB.staticIBO = null;
    initGL();
    E = null;
    if (gfxOn && !initEnhanced()) gfxOn = false;
    const def = worldDef;
    world = null;
    if (def) compileWorld(def);
    resize();
    for (let i = 0; i < restoredCbs.length; i++) restoredCbs[i]();
  }

  canvas.addEventListener('webglcontextlost', onLost, false);
  canvas.addEventListener('webglcontextrestored', onRestored, false);
  initGL();

  function hash01(i){
    const x = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
    return x - Math.floor(x);
  }

  function releaseStatic(){
    if (GLB.staticVAO){ gl.deleteVertexArray(GLB.staticVAO); GLB.staticVAO = null; }
    if (GLB.staticVBO){ gl.deleteBuffer(GLB.staticVBO); GLB.staticVBO = null; }
    if (GLB.staticIBO){ gl.deleteBuffer(GLB.staticIBO); GLB.staticIBO = null; }
  }

  function chunkLights(lights, mnx, mny, mnz, mxx, mxy, mxz){
    const sel = [];
    for (let li = 0; li < lights.length; li++){
      const l = lights[li];
      const qx = l.x < mnx ? mnx : (l.x > mxx ? mxx : l.x);
      const qy = l.y < mny ? mny : (l.y > mxy ? mxy : l.y);
      const qz = l.z < mnz ? mnz : (l.z > mxz ? mxz : l.z);
      const dx = l.x - qx, dy = l.y - qy, dz = l.z - qz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < l.radius * l.radius) sel.push({ i: li, d: d2 });
    }
    sel.sort(function(a, b){ return a.d - b.d; });
    const n = Math.min(sel.length, CHUNK_LIGHTS);
    const lp = new Float32Array(n * 3);
    const lc = new Float32Array(n * 3);
    const lr = new Float32Array(n);
    for (let k = 0; k < n; k++){
      const l = lights[sel[k].i];
      lp[k * 3] = l.x; lp[k * 3 + 1] = l.y; lp[k * 3 + 2] = l.z;
      lc[k * 3] = l.r; lc[k * 3 + 1] = l.g; lc[k * 3 + 2] = l.b;
      lr[k] = l.radius;
    }
    return { lightCount: n, lp: lp, lc: lc, lr: lr };
  }

  function compileWorld(def){
    worldDef = def || null;
    trailCount = 0;
    trailHead = -1;
    if (contextLost) return;
    if (!def){ releaseStatic(); world = null; return; }
    const rawPrims = Array.isArray(def.prims) ? def.prims : [];
    const prims = [];
    for (let i = 0; i < rawPrims.length; i++){
      const np = primNormalized(rawPrims[i]);
      if (np) prims.push(np);
    }
    const nbrs = buildNeighbors(prims, 0.8);

    const rawLights = Array.isArray(def.lights) ? def.lights : [];
    const lights = [];
    for (let i = 0; i < rawLights.length && lights.length < MAX_LIGHTS; i++){
      const l = rawLights[i];
      if (!l || !l.pos || l.pos.length < 3) continue;
      const c = l.color && l.color.length >= 3 ? l.color : [1, 0.92, 0.78];
      const inten = typeof l.intensity === 'number' ? l.intensity : 1;
      lights.push({
        x: l.pos[0], y: l.pos[1], z: l.pos[2],
        r: c[0] * inten, g: c[1] * inten, b: c[2] * inten,
        radius: typeof l.radius === 'number' && l.radius > 0.01 ? l.radius : 8
      });
    }

    const groups = new Map();
    for (let i = 0; i < prims.length; i++){
      const p = prims[i];
      const cx = Math.floor((p.min[0] + p.max[0]) * 0.5 / CELL_SIZE);
      const cz = Math.floor((p.min[2] + p.max[2]) * 0.5 / CELL_SIZE);
      const key = p.mat + '|' + cx + '|' + cz;
      let g = groups.get(key);
      if (!g){ g = { mat: MAT_ID[p.mat], items: [] }; groups.set(key, g); }
      g.items.push(i);
    }

    const mesh = newMesh();
    const chunks = [];
    groups.forEach(function(g){
      const start = mesh.i.length;
      let mnx = Infinity, mny = Infinity, mnz = Infinity;
      let mxx = -Infinity, mxy = -Infinity, mxz = -Infinity;
      for (let k = 0; k < g.items.length; k++){
        const idx = g.items[k];
        const p = prims[idx];
        let tr = 1, tg = 1, tb = 1;
        if (g.mat === 3){
          const e = p.emissive || MINT;
          tr = e[0]; tg = e[1]; tb = e[2];
        } else {
          const j = 0.955 + hash01(idx + 1) * 0.09;
          tr = j; tg = j; tb = j;
        }
        tr *= p.tint[0]; tg *= p.tint[1]; tb *= p.tint[2];
        emitPrim(mesh, p, tr, tg, tb, nbrs[idx]);
        if (p.min[0] < mnx) mnx = p.min[0];
        if (p.min[1] < mny) mny = p.min[1];
        if (p.min[2] < mnz) mnz = p.min[2];
        if (p.max[0] > mxx) mxx = p.max[0];
        if (p.max[1] > mxy) mxy = p.max[1];
        if (p.max[2] > mxz) mxz = p.max[2];
      }
      const count = mesh.i.length - start;
      if (count === 0) return;
      const cl = chunkLights(lights, mnx, mny, mnz, mxx, mxy, mxz);
      chunks.push({
        mat: g.mat, start: start * 4, count: count,
        mnx: mnx - 0.02, mny: mny - 0.02, mnz: mnz - 0.02,
        mxx: mxx + 0.02, mxy: mxy + 0.02, mxz: mxz + 0.02,
        lightCount: cl.lightCount, lp: cl.lp, lc: cl.lc, lr: cl.lr
      });
    });

    const shadowCount = mesh.i.length;

    const rawStrips = Array.isArray(def.strips) ? def.strips : [];
    const rawProps = Array.isArray(def.props) ? def.props : [];
    const props = [];
    for (let i = 0; i < rawProps.length && props.length < PROP_MAX; i++){
      const pr = rawProps[i];
      if (!pr || !pr.pos || pr.pos.length < 3) continue;
      if (pr.type !== undefined && pr.type !== 'lamp') continue;
      const c = rgbOr(pr.color, 1, 0.86, 0.62);
      props.push({
        x: numOr(pr.pos[0], 0), y: numOr(pr.pos[1], 0), z: numOr(pr.pos[2], 0),
        r: c[0], g: c[1], b: c[2]
      });
    }

    let gstart = mesh.i.length;
    let gmnx = Infinity, gmny = Infinity, gmnz = Infinity;
    let gmxx = -Infinity, gmxy = -Infinity, gmxz = -Infinity;
    function growGlow(x, y, z, pad){
      if (x - pad < gmnx) gmnx = x - pad;
      if (y - pad < gmny) gmny = y - pad;
      if (z - pad < gmnz) gmnz = z - pad;
      if (x + pad > gmxx) gmxx = x + pad;
      if (y + pad > gmxy) gmxy = y + pad;
      if (z + pad > gmxz) gmxz = z + pad;
    }
    let stripCount = 0;
    for (let i = 0; i < rawStrips.length && stripCount < STRIP_MAX; i++){
      const st = stripNormalized(rawStrips[i]);
      if (!st) continue;
      emitStrip(mesh, st);
      growGlow(st.ax, st.ay, st.az, st.w);
      growGlow(st.ax + st.dx, st.ay + st.dy, st.az + st.dz, st.w);
      stripCount++;
    }
    for (let i = 0; i < props.length; i++){
      const pr = props[i];
      emitLampLens(mesh, pr.x, pr.y, pr.z, pr.r, pr.g, pr.b);
      growGlow(pr.x, pr.y, pr.z, 0.16);
    }
    if (mesh.i.length > gstart){
      chunks.push({
        mat: 3, start: gstart * 4, count: mesh.i.length - gstart,
        mnx: gmnx, mny: gmny, mnz: gmnz, mxx: gmxx, mxy: gmxy, mxz: gmxz,
        lightCount: 0, lp: null, lc: null, lr: null
      });
    }

    gstart = mesh.i.length;
    let pmnx = Infinity, pmny = Infinity, pmnz = Infinity;
    let pmxx = -Infinity, pmxy = -Infinity, pmxz = -Infinity;
    for (let i = 0; i < props.length; i++){
      const pr = props[i];
      emitLampBody(mesh, pr.x, pr.y, pr.z);
      if (pr.x - 0.14 < pmnx) pmnx = pr.x - 0.14;
      if (pr.y - 0.06 < pmny) pmny = pr.y - 0.06;
      if (pr.z - 0.08 < pmnz) pmnz = pr.z - 0.08;
      if (pr.x + 0.14 > pmxx) pmxx = pr.x + 0.14;
      if (pr.y + 0.16 > pmxy) pmxy = pr.y + 0.16;
      if (pr.z + 0.08 > pmxz) pmxz = pr.z + 0.08;
    }
    if (mesh.i.length > gstart){
      const cl = chunkLights(lights, pmnx, pmny, pmnz, pmxx, pmxy, pmxz);
      chunks.push({
        mat: 1, start: gstart * 4, count: mesh.i.length - gstart,
        mnx: pmnx, mny: pmny, mnz: pmnz, mxx: pmxx, mxy: pmxy, mxz: pmxz,
        lightCount: cl.lightCount, lp: cl.lp, lc: cl.lc, lr: cl.lr
      });
    }

    releaseStatic();
    GLB.staticVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.staticVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.v), gl.STATIC_DRAW);
    GLB.staticIBO = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, GLB.staticIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mesh.i), gl.STATIC_DRAW);
    GLB.staticVAO = meshVAO(GLB.staticVBO, GLB.staticIBO);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);

    const rawTargets = Array.isArray(def.targets) ? def.targets : [];
    const targets = [];
    for (let i = 0; i < rawTargets.length; i++){
      const t = rawTargets[i];
      if (!t || !t.pos || t.pos.length < 3) continue;
      targets.push({
        id: typeof t.id === 'string' ? t.id : 't' + i,
        x: t.pos[0], y: t.pos[1], z: t.pos[2],
        radius: typeof t.radius === 'number' && t.radius > 0.02 ? t.radius : 0.5,
        phase: hash01(i + 7) * Math.PI * 2,
        bobRate: 0.9 + hash01(i + 19) * 0.5,
        seed: hash01(i + 31) * 6.283,
        downAt: -1,
        hitAt: -9,
        spawnAt: -9
      });
    }

    const sun = def.sun || null;
    let sx = sun && sun.dir && sun.dir.length >= 3 ? sun.dir[0] : 0.42;
    let sy = sun && sun.dir && sun.dir.length >= 3 ? sun.dir[1] : -0.62;
    let sz = sun && sun.dir && sun.dir.length >= 3 ? sun.dir[2] : 0.66;
    let sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
    if (sl < 1e-5){ sx = 0.42; sy = -0.62; sz = 0.66; sl = 1; }
    sx /= sl; sy /= sl; sz /= sl;
    const sunI = sun && typeof sun.intensity === 'number' ? sun.intensity : 1;
    const sunC = sun && sun.color && sun.color.length >= 3 ? sun.color : [1, 0.86, 0.68];
    const sunR = sunC[0] * sunI, sunG = sunC[1] * sunI, sunB = sunC[2] * sunI;
    const amb = def.ambient && def.ambient.length >= 3 ? def.ambient : [0.10, 0.125, 0.17];
    const fog = def.fog || null;
    const fogC = fog && fog.color && fog.color.length >= 3 ? fog.color : [0.055, 0.068, 0.088];

    world = {
      chunks: chunks,
      indexCount: mesh.i.length,
      shadowCount: shadowCount,
      targets: targets,
      sunX: sx, sunY: sy, sunZ: sz,
      sunR: sunR, sunG: sunG, sunB: sunB,
      ambR: amb[0], ambG: amb[1], ambB: amb[2],
      fogR: fogC[0], fogG: fogC[1], fogB: fogC[2],
      fogDensity: fog && typeof fog.density === 'number' ? fog.density : 0.014,
      fogFalloff: fog && typeof fog.heightFalloff === 'number' ? fog.heightFalloff : 0.07,
      fogRef: fog && typeof fog.heightRef === 'number' ? fog.heightRef : 0,
      zenR: fogC[0] * 0.18 + 0.006, zenG: fogC[1] * 0.18 + 0.012, zenB: fogC[2] * 0.20 + 0.032,
      grdR: fogC[0] * 0.45, grdG: fogC[1] * 0.45, grdB: fogC[2] * 0.45,
      exposure: typeof def.exposure === 'number' && def.exposure > 0 ? def.exposure : 1.05,
      specCap: SPEC_HEADROOM / Math.max(0.2126 * sunR + 0.7152 * sunG + 0.0722 * sunB, 0.001),
      fxPrims: prims,
      fxLights: lights,
      fxLamps: lampFloors(props, prims),
      stars: 0.22 + 0.78 * clamp((sunC[2] - sunC[0]) / 0.15, 0, 1)
    };
    particles.clear();
    motion.reset();
    recoilFx.reset();
    seenSparks = new WeakMap();
    decals.length = 0;
    decalHead = 0;

    let amnx = Infinity, amny = Infinity, amnz = Infinity;
    let amxx = -Infinity, amxy = -Infinity, amxz = -Infinity;
    for (let i = 0; i < prims.length; i++){
      const p = prims[i];
      if (p.min[0] < amnx) amnx = p.min[0];
      if (p.min[1] < amny) amny = p.min[1];
      if (p.min[2] < amnz) amnz = p.min[2];
      if (p.max[0] > amxx) amxx = p.max[0];
      if (p.max[1] > amxy) amxy = p.max[1];
      if (p.max[2] > amxz) amxz = p.max[2];
    }
    if (!isFinite(amnx)){ amnx = -20; amny = -2; amnz = -20; amxx = 20; amxy = 12; amxz = 20; }
    const ccx = (amnx + amxx) * 0.5, ccy = (amny + amxy) * 0.5, ccz = (amnz + amxz) * 0.5;
    const rad = Math.max(3, 0.5 * Math.sqrt(
      (amxx - amnx) * (amxx - amnx) + (amxy - amny) * (amxy - amny) + (amxz - amnz) * (amxz - amnz)
    )) + 1.5;
    const dist = rad * 2.2;
    const upY = Math.abs(sy) > 0.985 ? 0 : 1;
    const upZ = Math.abs(sy) > 0.985 ? 1 : 0;
    m4LookAt(mLightView, ccx - sx * dist, ccy - sy * dist, ccz - sz * dist, ccx, ccy, ccz, 0, upY, upZ);
    m4Point(tmp3, mLightView, ccx, ccy, ccz);
    const texel = (rad * 2) / SHADOW_SIZE;
    const snapX = tmp3[0] - Math.round(tmp3[0] / texel) * texel;
    const snapY = tmp3[1] - Math.round(tmp3[1] / texel) * texel;
    m4Ortho(mLightProj, -rad + snapX, rad + snapX, -rad + snapY, rad + snapY, 0.05, dist + rad * 2);
    m4Mul(mLightVP, mLightProj, mLightView);
    m4Mul(mShadow, mBias, mLightVP);
    renderShadowMap();
  }

  function lampFloors(props, prims){
    const out = [];
    for (let i = 0; i < props.length; i++){
      const pr = props[i];
      let fy = 0;
      for (let k = 0; k < prims.length; k++){
        const p = prims[k];
        if (pr.x < p.min[0] || pr.x > p.max[0] || pr.z < p.min[2] || pr.z > p.max[2]) continue;
        let top = p.max[1];
        if (p.type === 'ramp'){
          const a = p.axis;
          let t = ((a === 0 ? pr.x : pr.z) - p.min[a]) / Math.max(p.max[a] - p.min[a], 1e-4);
          if (p.sign < 0) t = 1 - t;
          top = p.min[1] + (p.max[1] - p.min[1]) * clamp(t, 0, 1);
        }
        if (top <= pr.y - 0.2 && top > fy) fy = top;
      }
      out.push({ x: pr.x, y: pr.y, z: pr.z, r: pr.r, g: pr.g, b: pr.b, floor: fy });
    }
    return out;
  }

  function renderShadowMap(){
    if (!world || contextLost) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, GLB.shadowFB);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.6, 4.0);
    gl.useProgram(P.shadow.p);
    sm4(P.shadow, 'uLightMat', mLightVP);
    gl.bindVertexArray(GLB.staticVAO);
    gl.drawElements(gl.TRIANGLES, world.shadowCount, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(0, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, drawW, drawH);
  }

  function resize(){
    const dpr = Math.max(1, Math.min(typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1, 3));
    lastClientW = canvas.clientWidth;
    lastClientH = canvas.clientHeight;
    const cw = Math.max(1, lastClientW || canvas.width || 1);
    const ch = Math.max(1, lastClientH || canvas.height || 1);
    const w = Math.max(2, Math.round(cw * dpr * qScale));
    const h = Math.max(2, Math.round(ch * dpr * qScale));
    sizeDirty = false;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    drawW = w;
    drawH = h;
    if (contextLost) return;
    if (GLB.scene && GLB.sceneW === w && GLB.sceneH === h) return;
    dropTarget(GLB.scene);
    dropTarget(GLB.bloomA);
    dropTarget(GLB.bloomB);
    GLB.sceneW = w;
    GLB.sceneH = h;
    GLB.bloomW = Math.max(2, w >> 1);
    GLB.bloomH = Math.max(2, h >> 1);
    GLB.scene = makeTarget(w, h, true, true);
    GLB.bloomA = makeTarget(GLB.bloomW, GLB.bloomH, true, false);
    GLB.bloomB = makeTarget(GLB.bloomW, GLB.bloomH, true, false);
    gl.viewport(0, 0, w, h);
  }

  function render(scene, dt){
    if (contextLost || !scene) return;
    if (gl.isContextLost && gl.isContextLost()){ contextLost = true; return; }
    const step = typeof dt === 'number' && isFinite(dt) && dt > 0 && dt < 0.5 ? dt : 0.0166;
    time += step;
    const qs = scene.quality && typeof scene.quality.scale === 'number' && isFinite(scene.quality.scale)
      ? clamp(scene.quality.scale, 0.35, 1) : 1;
    if (Math.abs(qs - qScale) > 0.002){ qScale = qs; sizeDirty = true; }
    if (canvas.clientWidth !== lastClientW || canvas.clientHeight !== lastClientH) sizeDirty = true;
    if (sizeDirty) resize();
    if (!GLB.scene) return;

    const cam = scene.camera || null;
    const cpos = cam && cam.pos && cam.pos.length >= 3 ? cam.pos : null;
    const px = cpos ? fnum(cpos[0], 0) : 0;
    let py = cpos ? fnum(cpos[1], 1.62) : 1.62;
    const pz = cpos ? fnum(cpos[2], 0) : 0;
    const yaw = cam ? fnum(cam.yaw, 0) : 0;
    const pitch = clamp(cam ? fnum(cam.pitch, 0) : 0, -1.55, 1.55);
    const fovY = clamp(cam ? fnum(cam.fovY, 1.745) : 1.745, 0.35, 2.6);
    const cpit = Math.cos(pitch), spit = Math.sin(pitch);
    const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
    const fx = -syaw * cpit, fy = spit, fz = -cyaw * cpit;
    let rx = cyaw, ry = 0, rz = -syaw;
    let ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    const aspect = drawW / drawH;
    const enh = gfxOn && E !== null && world !== null;
    if (enh){
      motion.update(px, py, pz, rx, rz, step, time);
      const calm = reducedMotion();
      if (!calm) py -= motion.state.dip;
      const rl = calm ? 0 : motion.state.roll;
      if (rl !== 0){
        const cr = Math.cos(rl), sr = Math.sin(rl);
        const nrx = rx * cr + ux * sr, nry = ry * cr + uy * sr, nrz = rz * cr + uz * sr;
        const nux = ux * cr - rx * sr, nuy = uy * cr - ry * sr, nuz = uz * cr - rz * sr;
        rx = nrx; ry = nry; rz = nrz;
        ux = nux; uy = nuy; uz = nuz;
      }
    }

    m4Perspective(mProj, fovY, aspect, 0.045, 420);
    m4LookAt(mView, px, py, pz, px + fx, py + fy, pz + fz, ux, uy, uz);
    m4Mul(mVP, mProj, mView);
    frustumFrom(planes, mVP);

    if (!world){
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, drawW, drawH);
      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      return;
    }

    const muzzle = clamp(fnum(scene.muzzle, 0), 0, 1);
    const glitch = clamp(fnum(scene.glitch, 0), 0, 1);
    const preExpose = hdr ? 1 : world.exposure * LDR_SCALE;
    const postExpose = hdr ? world.exposure : 1 / LDR_SCALE;
    const mzx = px + fx * 0.5 + rx * 0.12;
    const mzy = py + fy * 0.5 + ry * 0.12 - 0.06;
    const mzz = pz + fz * 0.5 + rz * 0.12;

    gl.bindFramebuffer(gl.FRAMEBUFFER, GLB.scene.fb);
    gl.viewport(0, 0, drawW, drawH);
    gl.depthMask(true);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    const PS = enh ? E.P.sky : P.sky;
    gl.useProgram(PS.p);
    gl.bindVertexArray(GLB.emptyVAO);
    const tanH = Math.tan(fovY * 0.5);
    s3f(PS, 'uRight', rx, ry, rz);
    s3f(PS, 'uUp', ux, uy, uz);
    s3f(PS, 'uFwd', fx, fy, fz);
    s2f(PS, 'uTanFov', tanH * aspect, tanH);
    s3f(PS, 'uZenith', world.zenR, world.zenG, world.zenB);
    s3f(PS, 'uGround', world.grdR, world.grdG, world.grdB);
    s3f(PS, 'uFogColor', world.fogR, world.fogG, world.fogB);
    s3f(PS, 'uFogParam', world.fogDensity, world.fogFalloff, world.fogRef);
    s3f(PS, 'uSunDir', world.sunX, world.sunY, world.sunZ);
    s3f(PS, 'uSunColor', world.sunR, world.sunG, world.sunB);
    s1f(PS, 'uPreExpose', preExpose);
    if (enh) skyExtras(PS);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    const PW = enh ? E.P.world : P.world;
    gl.useProgram(PW.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, GLB.shadowTex);
    s1i(PW, 'uShadow', 0);
    s2f(PW, 'uShadowTexel', 1 / SHADOW_SIZE, 1 / SHADOW_SIZE);
    sm4(PW, 'uViewProj', mVP);
    sm4(PW, 'uShadowMat', mShadow);
    s3f(PW, 'uCamPos', px, py, pz);
    s3f(PW, 'uSunDir', world.sunX, world.sunY, world.sunZ);
    s3f(PW, 'uSunColor', world.sunR, world.sunG, world.sunB);
    s3f(PW, 'uAmbient', world.ambR, world.ambG, world.ambB);
    s3f(PW, 'uFogColor', world.fogR, world.fogG, world.fogB);
    s3f(PW, 'uFogParam', world.fogDensity, world.fogFalloff, world.fogRef);
    s4f(PW, 'uMuzzle', mzx, mzy, mzz, muzzle);
    s3f(PW, 'uMuzzleColor', 1.0, 0.76, 0.42);
    s1f(PW, 'uPreExpose', preExpose);
    s1f(PW, 'uSpecCap', world.specCap);
    if (enh) worldExtras(PW);
    gl.bindVertexArray(GLB.staticVAO);
    const chunks = world.chunks;
    for (let i = 0; i < chunks.length; i++){
      const c = chunks[i];
      if (!aabbVisible(planes, c.mnx, c.mny, c.mnz, c.mxx, c.mxy, c.mxz)) continue;
      s1i(PW, 'uMat', c.mat);
      s1i(PW, 'uLightCount', c.lightCount);
      if (c.lightCount > 0){
        s3v(PW, 'uLightPos', c.lp);
        s3v(PW, 'uLightColor', c.lc);
        s1fv(PW, 'uLightRadius', c.lr);
      }
      gl.drawElements(gl.TRIANGLES, c.count, gl.UNSIGNED_INT, c.start);
    }

    const targets = world.targets;
    if (targets.length > 0){
      const down = scene.targetsDown || null;
      gl.disable(gl.CULL_FACE);
      const PT = enh ? E.P.target : P.target;
      gl.useProgram(PT.p);
      gl.bindVertexArray(GLB.quadVAO);
      sm4(PT, 'uViewProj', mVP);
      s3f(PT, 'uCamPos', px, py, pz);
      s3f(PT, 'uAmbient', world.ambR, world.ambG, world.ambB);
      s3f(PT, 'uMint', MINT[0], MINT[1], MINT[2]);
      s3f(PT, 'uAmberC', AMBER[0], AMBER[1], AMBER[2]);
      s3f(PT, 'uFogColor', world.fogR, world.fogG, world.fogB);
      s3f(PT, 'uFogParam', world.fogDensity, world.fogFalloff, world.fogRef);
      s3f(PT, 'uSunDir', world.sunX, world.sunY, world.sunZ);
      s3f(PT, 'uSunColor', world.sunR, world.sunG, world.sunB);
      s1f(PT, 'uPreExpose', preExpose);
      s1f(PT, 'uTime', time);
      s3f(PT, 'uRight', rx, ry, rz);
      s3f(PT, 'uUp', ux, uy, uz);
      for (let i = 0; i < targets.length; i++){
        const t = targets[i];
        const isDown = down && down[t.id] ? 1 : 0;
        const wasDown = t.downAt >= 0;
        if (isDown){
          if (t.downAt < 0) t.downAt = time;
        } else if (t.downAt >= 0) t.downAt = -1;
        let by = t.y + Math.sin(time * t.bobRate + t.phase) * 0.055;
        if (enh){
          if (isDown && !wasDown) particles.burst([t.x, by, t.z], t.radius, [rx, ry, rz], [ux, uy, uz], MINT, AMBER);
          if (!isDown && wasDown) t.spawnAt = time;
          if (isDown){
            const age = time - t.downAt;
            if (age > 0.66) continue;
            by -= 0.9 * age * age;
            const tilt = Math.min(1.25, age * age * 5.5);
            const ct = Math.cos(tilt), st = Math.sin(tilt);
            s3f(PT, 'uUp', ux * ct + fx * st, uy * ct + fy * st, uz * ct + fz * st);
          } else s3f(PT, 'uUp', ux, uy, uz);
          s1f(PT, 'uHit', Math.max(0, 1 - (time - t.hitAt) / 0.12));
          s1f(PT, 'uSpawn', clamp((time - t.spawnAt) / 0.4, 0, 1));
        }
        if (!sphereVisible(planes, t.x, by, t.z, t.radius * 1.5)) continue;
        s3f(PT, 'uCenter', t.x, by, t.z);
        s1f(PT, 'uRadius', t.radius);
        s1f(PT, 'uDown', isDown);
        s1f(PT, 'uDownAge', isDown ? time - t.downAt : 0);
        s1f(PT, 'uSeed', t.seed);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }

    drawGhost(scene, px, py, pz, rx, ry, rz, ux, uy, uz, preExpose);

    let tc = 0;
    const tracers = enh ? null : scene.tracers;
    if (tracers && tracers.length > 0){
      for (let i = 0; i < tracers.length && tc < MAX_TRACERS; i++){
        const t = tracers[i];
        if (!t || !t.from || !t.to || t.from.length < 3 || t.to.length < 3) continue;
        const a01 = clamp(fnum(t.age01, 0), 0, 1);
        const fade = (1 - a01) * (1 - a01);
        if (fade < 0.003) continue;
        const ax = t.from[0], ay = t.from[1], az = t.from[2];
        const bx = t.to[0], by2 = t.to[1], bz = t.to[2];
        const dx = bx - ax, dy = by2 - ay, dz = bz - az;
        const vx = (ax + bx) * 0.5 - px, vy = (ay + by2) * 0.5 - py, vz = (az + bz) * 0.5 - pz;
        let sxv = dy * vz - dz * vy, syv = dz * vx - dx * vz, szv = dx * vy - dy * vx;
        const sl = Math.sqrt(sxv * sxv + syv * syv + szv * szv);
        if (sl < 1e-7) continue;
        const hw = 0.026 / sl;
        sxv *= hw; syv *= hw; szv *= hw;
        const o = tc * 20;
        tracerData[o] = ax - sxv; tracerData[o + 1] = ay - syv; tracerData[o + 2] = az - szv;
        tracerData[o + 3] = -1; tracerData[o + 4] = fade * 0.28;
        tracerData[o + 5] = ax + sxv; tracerData[o + 6] = ay + syv; tracerData[o + 7] = az + szv;
        tracerData[o + 8] = 1; tracerData[o + 9] = fade * 0.28;
        tracerData[o + 10] = bx + sxv; tracerData[o + 11] = by2 + syv; tracerData[o + 12] = bz + szv;
        tracerData[o + 13] = 1; tracerData[o + 14] = fade;
        tracerData[o + 15] = bx - sxv; tracerData[o + 16] = by2 - syv; tracerData[o + 17] = bz - szv;
        tracerData[o + 18] = -1; tracerData[o + 19] = fade;
        tc++;
      }
    }
    let sc = 0;
    const sparks = enh ? null : scene.sparks;
    if (sparks && sparks.length > 0){
      for (let i = 0; i < sparks.length && sc < MAX_SPARKS; i++){
        const s = sparks[i];
        if (!s || !s.pos || s.pos.length < 3) continue;
        const a01 = clamp(fnum(s.age01, 0), 0, 1);
        if (a01 >= 0.999) continue;
        const o = sc * 4;
        sparkData[o] = s.pos[0];
        sparkData[o + 1] = s.pos[1];
        sparkData[o + 2] = s.pos[2];
        sparkData[o + 3] = a01;
        sc++;
      }
    }

    if (tc > 0 || sc > 0){
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      if (tc > 0){
        gl.bindVertexArray(GLB.tracerVAO);
        gl.bindBuffer(gl.ARRAY_BUFFER, GLB.tracerVBO);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, tracerData, 0, tc * 20);
        gl.useProgram(P.tracer.p);
        sm4(P.tracer, 'uViewProj', mVP);
        s1f(P.tracer, 'uPreExpose', preExpose);
        gl.drawElements(gl.TRIANGLES, tc * 6, gl.UNSIGNED_INT, 0);
      }
      if (sc > 0){
        gl.bindVertexArray(GLB.sparkVAO);
        gl.bindBuffer(gl.ARRAY_BUFFER, GLB.sparkVBO);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, sparkData, 0, sc * 4);
        gl.useProgram(P.spark.p);
        sm4(P.spark, 'uViewProj', mVP);
        s3f(P.spark, 'uRight', rx, ry, rz);
        s3f(P.spark, 'uUp', ux, uy, uz);
        s1f(P.spark, 'uPreExpose', preExpose);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sc);
      }
      gl.disable(gl.BLEND);
    }

    if (enh) transparentE(scene, step, px, py, pz, fx, fy, fz, rx, ry, rz, ux, uy, uz, preExpose, muzzle);
    drawViewmodel(scene, aspect, muzzle, preExpose, enh, step);
    if (enh) postProcessE(postExpose, glitch, aspect, preExpose, fx, fy, fz);
    else postProcess(postExpose, glitch, aspect);
  }

  function fnum(v, d){ return typeof v === 'number' && isFinite(v) ? v : d; }

  function sstep(t){
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  }

  function seg(v, a, b){ return b > a ? sstep((v - a) / (b - a)) : (v >= b ? 1 : 0); }

  function trailPush(gx, gy, gz){
    if (trailCount === 0){
      trailHead = 0;
      trailCount = 1;
      trailHist[0] = gx; trailHist[1] = gy; trailHist[2] = gz; trailHist[3] = time;
      return;
    }
    const o = trailHead * 4;
    const dx = gx - trailHist[o], dy = gy - trailHist[o + 1], dz = gz - trailHist[o + 2];
    if (dx * dx + dy * dy + dz * dz > 25){
      trailHead = 0;
      trailCount = 1;
      trailHist[0] = gx; trailHist[1] = gy; trailHist[2] = gz; trailHist[3] = time;
      return;
    }
    if (time - trailHist[o + 3] < TRAIL_STEP) return;
    trailHead = trailHead + 1 >= TRAIL_MAX ? 0 : trailHead + 1;
    const n = trailHead * 4;
    trailHist[n] = gx; trailHist[n + 1] = gy; trailHist[n + 2] = gz; trailHist[n + 3] = time;
    if (trailCount < TRAIL_MAX) trailCount++;
  }

  function drawGhost(scene, px, py, pz, rx, ry, rz, ux, uy, uz, preExpose){
    const g = scene.ghost;
    if (!g || !g.active || !g.pos || g.pos.length < 3){
      trailCount = 0;
      trailHead = -1;
      return;
    }
    const gx = fnum(g.pos[0], 0), gy = fnum(g.pos[1], 0), gz = fnum(g.pos[2], 0);
    trailPush(gx, gy, gz);
    if (!sphereVisible(planes, gx, gy + 0.9, gz, 8)) return;
    const flags = fnum(g.flags, 0) | 0;
    const slide = (flags & 2) !== 0;
    const crouch = (flags & 1) !== 0;
    const air = (flags & 4) !== 0;
    let squash = 1;
    let tilt = 0;
    if (slide){ squash = 0.52; tilt = -0.58; }
    else if (crouch){ squash = 0.68; tilt = -0.09; }
    const dxc = gx - px, dyc = gy + 0.9 - py, dzc = gz - pz;
    const dist = Math.sqrt(dxc * dxc + dyc * dyc + dzc * dzc);
    const alpha = clamp(dist * 0.45, 0.12, 1);
    m4TR(mGhost, gx, gy, gz, tilt, fnum(g.yaw, 0), 0);

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(P.ghost.p);
    gl.bindVertexArray(GLB.ghostVAO);
    sm4(P.ghost, 'uViewProj', mVP);
    sm4(P.ghost, 'uModel', mGhost);
    s3f(P.ghost, 'uCamPos', px, py, pz);
    s3f(P.ghost, 'uMint', MINT[0], MINT[1], MINT[2]);
    s1f(P.ghost, 'uTime', time);
    s1f(P.ghost, 'uAlpha', alpha);
    s1f(P.ghost, 'uPreExpose', preExpose);
    const parts = gm.parts;
    for (let i = 0; i < parts.length; i++){
      const pt = parts[i];
      const tuck = pt.tuck && air;
      s3f(P.ghost, 'uPart', squash * (tuck ? 0.58 : 1), squash * (tuck ? 0.19 : 0), tuck ? 1.1 : 1);
      gl.drawElements(gl.TRIANGLES, pt.count, gl.UNSIGNED_INT, pt.start * 4);
    }

    let n = 0;
    for (let i = 0; i < trailCount; i++){
      const o = i * 4;
      const age = (time - trailHist[o + 3]) / TRAIL_LIFE;
      if (age < 0 || age >= 1) continue;
      const d = n * 4;
      trailData[d] = trailHist[o];
      trailData[d + 1] = trailHist[o + 1] + 0.95;
      trailData[d + 2] = trailHist[o + 2];
      trailData[d + 3] = age;
      n++;
    }
    if (n > 0){
      gl.bindVertexArray(GLB.trailVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, GLB.trailVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, trailData, 0, n * 4);
      gl.useProgram(P.trail.p);
      sm4(P.trail, 'uViewProj', mVP);
      s3f(P.trail, 'uRight', rx, ry, rz);
      s3f(P.trail, 'uUp', ux, uy, uz);
      s3f(P.trail, 'uMint', MINT[0], MINT[1], MINT[2]);
      s1f(P.trail, 'uAlpha', alpha);
      s1f(P.trail, 'uPreExpose', preExpose);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }

  function drawViewmodel(scene, aspect, muzzle, preExpose, enh, step){
    const vs = scene.viewmodel || null;
    const ads = clamp(vs ? fnum(vs.adsBlend, 0) : 0, 0, 1);
    const recoil = clamp(vs ? fnum(vs.recoil, 0) : 0, 0, 1);
    const bobPhase = vs ? fnum(vs.bobPhase, 0) : 0;
    const sprint = clamp(vs ? fnum(vs.sprintBlend, 0) : 0, 0, 1);
    const swayX = vs && vs.sway && vs.sway.length >= 2 ? clamp(fnum(vs.sway[0], 0), -3, 3) : 0;
    const swayY = vs && vs.sway && vs.sway.length >= 2 ? clamp(fnum(vs.sway[1], 0), -3, 3) : 0;
    const reload = vs && typeof vs.reloadPhase === 'number' && isFinite(vs.reloadPhase)
      ? clamp(vs.reloadPhase, 0, 1) : -1;

    const e = sstep(ads);
    const hip = 1 - e;
    let gx = 0.148 + (0.0 - 0.148) * e;
    let gy = -0.128 + (-0.092 + 0.128) * e;
    let gz = -0.315 + (-0.175 + 0.315) * e;
    let grx = 0, gry = 0, grz = 0;

    const bobAmp = 0.016 * hip;
    gx += Math.sin(bobPhase) * bobAmp;
    gy += Math.sin(bobPhase * 2) * bobAmp * 0.55;
    grz += Math.sin(bobPhase) * 0.022 * hip;

    const swayMul = 0.34 + 0.66 * hip;
    gx -= swayX * 0.05 * swayMul;
    gy -= swayY * 0.05 * swayMul;
    gry -= swayX * 0.09 * swayMul;
    grx += swayY * 0.09 * swayMul;

    const spB = sprint * hip;
    gx += 0.022 * spB;
    gy -= 0.058 * spB;
    gz += 0.010 * spB;
    grz -= 0.42 * spB;
    gry += 0.22 * spB;
    grx -= 0.12 * spB;

    gz += recoil * 0.052 * (1 - 0.3 * e);
    gy += recoil * 0.011;
    grx += recoil * 0.13;
    grz += Math.sin(time * 41) * recoil * 0.018;

    let magOut = 0;
    if (reload >= 0){
      const bw = Math.pow(Math.sin(Math.PI * reload), 0.75);
      grz += 0.62 * bw;
      gry += 0.30 * bw;
      grx += 0.12 * bw;
      gy -= 0.105 * bw;
      gx += 0.018 * bw;
      gz += 0.022 * bw;
      magOut = clamp(seg(reload, 0.08, 0.30) - seg(reload, 0.50, 0.78), 0, 1);
    }

    if (enh){
      if (shotFrame) recoilFx.shot(particles.rnd);
      recoilFx.update(step);
      const ms = motion.state;
      const rs = recoilFx.state;
      gy -= ms.gunDip * 0.30 + ms.dip * 0.35;
      grx -= ms.gunDip * 0.9;
      grz += ms.roll * 1.8;
      gx -= ms.lat * 0.0016 * hip;
      grx += rs.rot * 0.30;
      gz += rs.back * 1.0;
      grz += rs.roll * 0.25;
      if (reload >= 0){
        const seat = Math.exp(-Math.pow((reload - 0.60) / 0.035, 2));
        gy += 0.012 * seat;
        grx += 0.06 * seat;
        const pull = seg(reload, 0.80, 0.87) - seg(reload, 0.87, 0.95);
        gz += 0.028 * pull;
        grz -= 0.10 * pull;
        gry -= 0.06 * pull;
      }
    }

    m4TR(mGun, gx, gy, gz, grx, gry, grz);
    m4TR(mMagLocal, 0, -0.30 * magOut, 0.03 * magOut, -0.55 * magOut, 0, 0.22 * magOut);
    m4Mul(mMag, mGun, mMagLocal);
    m4Perspective(mGunProj, clamp(1.02 - 0.14 * e, 0.4, 1.6), aspect, 0.006, 8);
    m4Point(tmp3, mGun, vm.muzzle[0], vm.muzzle[1], vm.muzzle[2]);
    tip = [-tmp3[0] * mGunProj[0] / tmp3[2], -tmp3[1] * mGunProj[5] / tmp3[2]];

    sunCam[0] = mView[0] * world.sunX + mView[4] * world.sunY + mView[8] * world.sunZ;
    sunCam[1] = mView[1] * world.sunX + mView[5] * world.sunY + mView[9] * world.sunZ;
    sunCam[2] = mView[2] * world.sunX + mView[6] * world.sunY + mView[10] * world.sunZ;

    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.disable(gl.BLEND);
    const PV = enh ? E.P.viewmodel : P.viewmodel;
    gl.useProgram(PV.p);
    gl.bindVertexArray(GLB.vmVAO);
    sm4(PV, 'uProj', mGunProj);
    s3v(PV, 'uSunCam', sunCam);
    s3f(PV, 'uSunColor', world.sunR, world.sunG, world.sunB);
    s3f(PV, 'uAmbient', world.ambR, world.ambG, world.ambB);
    s1f(PV, 'uFlash', muzzle);
    s3v(PV, 'uFlashPos', tmp3);
    s1f(PV, 'uPreExpose', preExpose);
    s1f(PV, 'uSpecCap', world.specCap);
    if (enh){
      s1f(PV, 'uTime', time);
      s3f(PV, 'uRimColor', MINT[0] * 0.18 + world.fogR * 0.6, MINT[1] * 0.18 + world.fogG * 0.6, MINT[2] * 0.18 + world.fogB * 0.6);
    }
    const parts = vm.parts;
    let boundMag = -1;
    for (let i = 0; i < parts.length; i++){
      const pt = parts[i];
      if (pt.dyn !== boundMag){
        sm4(PV, 'uModel', pt.dyn ? mMag : mGun);
        boundMag = pt.dyn;
      }
      s1i(PV, 'uMat', pt.mat);
      gl.drawElements(gl.TRIANGLES, pt.count, gl.UNSIGNED_INT, pt.start * 4);
    }
    if (enh && E.vmx){
      gl.bindVertexArray(E.vmx.vao);
      sm4(PV, 'uModel', mMag);
      s1i(PV, 'uMat', 2);
      gl.drawElements(gl.TRIANGLES, E.vmx.magCount, gl.UNSIGNED_INT, E.vmx.magStart * 4);
      sm4(PV, 'uModel', mGun);
      s1i(PV, 'uMat', 1);
      gl.drawElements(gl.TRIANGLES, E.vmx.plainCount, gl.UNSIGNED_INT, 0);
      s1i(PV, 'uMat', 3);
      gl.drawElements(gl.TRIANGLES, E.vmx.glowCount, gl.UNSIGNED_INT, E.vmx.glowStart * 4);
    }

    if (muzzle > 0.003){
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      const PF = enh ? E.P.flash : P.flash;
      gl.useProgram(PF.p);
      gl.bindVertexArray(GLB.quadVAO);
      sm4(PF, 'uProj', mGunProj);
      s3v(PF, 'uCenter', tmp3);
      s1f(PF, 'uSize', enh ? 0.10 + 0.10 * muzzle : 0.085 + 0.075 * muzzle);
      s1f(PF, 'uIntensity', muzzle);
      s1f(PF, 'uPreExpose', preExpose);
      if (enh) s1f(PF, 'uSpin', flashSpin);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
    }
  }

  function postProcess(exposure, glitch, aspect){
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.bindVertexArray(GLB.emptyVAO);

    gl.bindFramebuffer(gl.FRAMEBUFFER, GLB.bloomA.fb);
    gl.viewport(0, 0, GLB.bloomW, GLB.bloomH);
    gl.useProgram(P.bright.p);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, GLB.scene.tex);
    s1i(P.bright, 'uScene', 1);
    s1f(P.bright, 'uThreshold', hdr ? 1.20 : 0.80);
    s1f(P.bright, 'uKnee', hdr ? 0.55 : 0.16);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(P.blur.p);
    s1i(P.blur, 'uSrc', 2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, GLB.bloomB.fb);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, GLB.bloomA.tex);
    s2f(P.blur, 'uStep', 1 / GLB.bloomW, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, GLB.bloomA.fb);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, GLB.bloomB.tex);
    s2f(P.blur, 'uStep', 0, 1 / GLB.bloomH);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, drawW, drawH);
    const prog = glitch > 0.002 ? P.glitch : P.composite;
    gl.useProgram(prog.p);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, GLB.scene.tex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, GLB.bloomA.tex);
    s1i(prog, 'uScene', 1);
    s1i(prog, 'uBloom', 2);
    s1f(prog, 'uExposure', exposure);
    s1f(prog, 'uBloomStrength', hdr ? 0.52 : 0.52 / LDR_SCALE);
    s1f(prog, 'uGrain', 0.024);
    s1f(prog, 'uTime', time);
    s2f(prog, 'uRes', drawW, drawH);
    s1f(prog, 'uAspect', aspect);
    s1f(prog, 'uGlitch', glitch);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
    gl.depthMask(true);
  }

  function makeTex(data, size, wrapS, wrapT){
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS || gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT || gl.REPEAT);
    if (E && E.aniso) gl.texParameterf(gl.TEXTURE_2D, E.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, E.anisoMax));
    gl.bindTexture(gl.TEXTURE_2D, null);
    return t;
  }

  function setSurface(name, src){
    if (!E) return;
    const slot = E.tex[name];
    if (slot){
      gl.deleteTexture(slot.a);
      gl.deleteTexture(slot.n);
    }
    E.tex[name] = { a: makeTex(src.albedo, src.size), n: makeTex(src.normal, src.size), avg: src.avg };
  }

  function setVoid(img){
    if (!E || !img) return;
    if (E.tex.void){ gl.deleteTexture(E.tex.void); E.tex.void = null; }
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (!(w > 0 && h > 0)) return;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    const span = (Math.PI * 2) * (h / w);
    const rep = clamp(Math.round(span / 0.5), 1, 6);
    const range = span / rep;
    const hv = texSrc.voidHorizon >= 0 ? texSrc.voidHorizon : (texSrc.voidHorizon = FX.horizonOf(img));
    const hi = 0.012 + hv * range;
    E.tex.void = t;
    E.voidBand = [hi - range, hi, rep];
  }

  function startTextureLoads(){
    if (texLoadStarted) return;
    texLoadStarted = true;
    FX.loadImage(FX.TEXTURE_URLS.panel).then((img) => {
      const t = img ? FX.textureFromImage(img, 768) : null;
      if (!t) return;
      texSrc.panel = t;
      if (E && !contextLost) setSurface('metal', t);
    });
    FX.loadImage(FX.TEXTURE_URLS.floor).then((img) => {
      const t = img ? FX.textureFromImage(img, 768) : null;
      if (!t) return;
      texSrc.floor = t;
      if (E && !contextLost) setSurface('plate', t);
    });
    FX.loadImage(FX.TEXTURE_URLS.void).then((img) => {
      if (!img) return;
      texSrc.voidImg = img;
      if (E && !contextLost) setVoid(img);
    });
  }

  function buildVmExtras(){
    const m = newMesh();
    const dark = 0.055;
    vmBox(m, -0.0155, 0.053, -0.112, 0.0155, 0.0552, 0.012, dark, dark * 1.03, dark * 1.1);
    for (let z = -0.108; z < 0.008; z += 0.0125) vmBox(m, -0.0155, 0.0552, z, 0.0155, 0.0578, z + 0.0062, dark, dark * 1.03, dark * 1.1);
    for (let k = 0; k < 5; k++){
      const z0 = -0.392 + k * 0.031;
      vmBox(m, -0.0257, -0.017, z0, -0.0249, -0.009, z0 + 0.018, 0.03, 0.031, 0.034);
    }
    vmCyl(m, 0.0, 0.004, -0.656, -0.651, 0.0194, 10, 0.035, 0.036, 0.04);
    vmCyl(m, 0.0, 0.004, -0.638, -0.633, 0.0194, 10, 0.035, 0.036, 0.04);
    vmBox(m, -0.012, 0.041, 0.150, 0.012, 0.048, 0.174, dark * 1.2, dark * 1.2, dark * 1.3);
    const plain = m.i.length;
    const v0 = m.v.length / VSTRIDE;
    for (let k = 0; k < 5; k++){
      const y0 = -0.152 + k * 0.022;
      vmBox(m, -0.0208, y0, -0.103, -0.0199, y0 + 0.0045, -0.015, 0.07, 0.072, 0.075);
    }
    rotateRangeX(m, v0, 0.14, -0.028, -0.060);
    const magEnd = m.i.length;
    vmBox(m, -0.0262, -0.004, -0.392, -0.0250, 0.002, -0.240, MINT[0], MINT[1], MINT[2]);
    vmBox(m, -0.0300, 0.019, -0.150, -0.0289, 0.0225, -0.030, MINT[0], MINT[1], MINT[2]);
    vmBox(m, -0.0026, 0.067, 0.025, 0.0026, 0.0722, 0.030, MINT[0], MINT[1], MINT[2]);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.i), gl.STATIC_DRAW);
    const vao = meshVAO(vbo, ibo);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    return { vao: vao, vbo: vbo, ibo: ibo, plainCount: plain, magStart: plain, magCount: magEnd - plain,
      glowStart: magEnd, glowCount: m.i.length - magEnd };
  }

  function partVAO(){
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, particles.max * FX.PART_FLOATS * 4, gl.DYNAMIC_DRAW);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, GLB.quadVBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const stride = FX.PART_FLOATS * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 12);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, stride, 24);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, stride, 36);
    gl.vertexAttribDivisor(4, 1);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    return { vao: vao, vbo: vbo };
  }

  function initEnhanced(){
    if (E) return true;
    if (contextLost) return false;
    try {
      const e = { P: {}, tex: {}, rt: null, rtW: 0, rtH: 0, aniso: null, anisoMax: 1, voidBand: [-0.03, 0.3, 1] };
      e.P.world = makeProgram(gl, VS_WORLD, FX.FS_WORLD_E);
      e.P.sky = makeProgram(gl, VS_SKY, FX.FS_SKY_E);
      e.P.target = makeProgram(gl, VS_TARGET, FX.FS_TARGET_E);
      e.P.viewmodel = makeProgram(gl, VS_VIEWMODEL, FX.FS_VIEWMODEL_E);
      e.P.flash = makeProgram(gl, VS_FLASH, FX.FS_FLASH_E);
      e.P.tracer = makeProgram(gl, VS_TRACER, FX.FS_TRACER_E);
      e.P.part = makeProgram(gl, FX.VS_PART, FX.FS_PART);
      e.P.decal = makeProgram(gl, FX.VS_DECAL, FX.FS_DECAL);
      e.P.down = makeProgram(gl, VS_FULL, FX.FS_DOWN);
      e.P.up = makeProgram(gl, VS_FULL, FX.FS_UP);
      e.P.rays = makeProgram(gl, VS_FULL, FX.FS_RAYS);
      e.P.composite = makeProgram(gl, VS_FULL, FX.FS_COMPOSITE_E);
      e.P.glitch = makeProgram(gl, VS_FULL, '#version 300 es\n#define GLITCH 1\n' + FX.FS_COMPOSITE_E.slice(FX.FS_COMPOSITE_E.indexOf('\n') + 1));
      e.aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      if (e.aniso) e.anisoMax = gl.getParameter(e.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
      E = e;
      if (!texSrc.procPanel) texSrc.procPanel = FX.makePanelTexture(512);
      if (!texSrc.procFloor) texSrc.procFloor = FX.makeFloorTexture(512);
      setSurface('panel', texSrc.procPanel);
      setSurface('floor', texSrc.procFloor);
      if (texSrc.panel) setSurface('metal', texSrc.panel);
      if (texSrc.floor) setSurface('plate', texSrc.floor);
      E.tex.blank = makeTex(new Uint8Array([0, 0, 0, 0]), 1);
      if (texSrc.voidImg) setVoid(texSrc.voidImg);
      E.vmx = buildVmExtras();
      E.partA = partVAO();
      E.partB = partVAO();
      E.decal = decalVAO();
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      startTextureLoads();
      return true;
    } catch (err) {
      E = null;
      enhancedFailed = true;
      try { console.error('[phosphor] enhanced graphics unavailable', err); } catch (_) {}
      return false;
    }
  }

  function setGraphics(mode){
    const want = mode === FX.GFX_ENHANCED;
    if (want && !E && (enhancedFailed || !initEnhanced())){
      gfxOn = false;
      return FX.GFX_CLASSIC;
    }
    if (want !== gfxOn){
      gfxOn = want;
      particles.clear();
      motion.reset();
      recoilFx.reset();
      seenSparks = new WeakMap();
      decals.length = 0;
      decalHead = 0;
      if (world){
        for (let i = 0; i < world.targets.length; i++){ world.targets[i].hitAt = -9; world.targets[i].spawnAt = -9; }
      }
    }
    return gfxOn ? FX.GFX_ENHANCED : FX.GFX_CLASSIC;
  }

  function getGraphics(){ return gfxOn ? FX.GFX_ENHANCED : FX.GFX_CLASSIC; }

  let motionQuery = null;
  function reducedMotion(){
    if (motionQuery === null){
      try {
        motionQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : false;
      } catch (_) {
        motionQuery = false;
      }
    }
    return !!(motionQuery && motionQuery.matches);
  }

  function defaultGraphics(){ return FX.defaultGraphics(contextLost ? null : gl); }

  function skyExtras(PS){
    s1f(PS, 'uTime', time);
    s1f(PS, 'uStars', world.stars);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, E.tex.void || E.tex.blank);
    s1i(PS, 'uVoid', 7);
    s1f(PS, 'uVoidOn', E.tex.void ? 1 : 0);
    s3f(PS, 'uVoidBand', E.voidBand[0], E.voidBand[1], E.voidBand[2]);
    gl.activeTexture(gl.TEXTURE0);
  }

  function worldExtras(PW){
    const tp = E.tex.panel, tf = E.tex.floor;
    const tm = E.tex.metal || tp, tl = E.tex.plate || tp;
    const sets = [tp, tf, tm, tl];
    const names = ['uPanel', 'uFloor', 'uMetal', 'uPlate'];
    for (let i = 0; i < 4; i++){
      const t = sets[i];
      gl.activeTexture(gl.TEXTURE3 + i * 2);
      gl.bindTexture(gl.TEXTURE_2D, t.a);
      gl.activeTexture(gl.TEXTURE4 + i * 2);
      gl.bindTexture(gl.TEXTURE_2D, t.n);
      s1i(PW, names[i] + 'A', 3 + i * 2);
      s1i(PW, names[i] + 'N', 4 + i * 2);
      s3f(PW, names[i] + 'Avg', t.avg[0], t.avg[1], t.avg[2]);
    }
    gl.activeTexture(gl.TEXTURE0);
    s2f(PW, 'uGen', E.tex.metal ? 1 : 0, E.tex.plate ? 1 : 0);
    s3f(PW, 'uZenith', world.zenR, world.zenG, world.zenB);
    s1f(PW, 'uTime', time);
  }

  const impactDir = [0, 0, -1];
  const impactLight = [1, 1, 1];

  function spawnImpact(s, fx, fy, fz){
    const x = s.pos[0], y = s.pos[1], z = s.pos[2];
    impactDir[0] = fx; impactDir[1] = fy; impactDir[2] = fz;
    const trs = currentTracers;
    if (trs){
      for (let i = 0; i < trs.length; i++){
        const t = trs[i];
        if (!t || !t.to || !t.from) continue;
        const dx = t.to[0] - x, dy = t.to[1] - y, dz = t.to[2] - z;
        if (dx * dx + dy * dy + dz * dz > 1e-4) continue;
        const ax = t.to[0] - t.from[0], ay = t.to[1] - t.from[1], az = t.to[2] - t.from[2];
        const l = Math.sqrt(ax * ax + ay * ay + az * az);
        if (l > 1e-4){ impactDir[0] = ax / l; impactDir[1] = ay / l; impactDir[2] = az / l; }
        break;
      }
    }
    const tg = world.targets;
    for (let i = 0; i < tg.length; i++){
      const t = tg[i];
      const dx = x - t.x, dy = y - t.y, dz = z - t.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d <= t.radius * 1.15 && d > 1e-4){
        t.hitAt = time;
        particles.impact(s.pos, [dx / d, dy / d, dz / d], impactDir, 'target', null);
        return;
      }
    }
    const surf = FX.surfaceAt(world.fxPrims, x, y, z);
    const n = surf ? surf.n : [-impactDir[0], -impactDir[1], -impactDir[2]];
    if (surf) addDecal(x, y, z, n);
    impactLight[0] = clamp(world.ambR * 3.0 + world.sunR * 0.10, 0.25, 1.4);
    impactLight[1] = clamp(world.ambG * 3.0 + world.sunG * 0.10, 0.25, 1.4);
    impactLight[2] = clamp(world.ambB * 3.0 + world.sunB * 0.10, 0.25, 1.4);
    particles.impact(s.pos, n, impactDir, surf ? surf.mat : 'concrete', impactLight);
  }

  const DECAL_MAX = 64;
  const DECAL_LIFE = 14;
  const decals = [];
  let decalHead = 0;
  const decalData = new Float32Array(DECAL_MAX * 4 * 7);

  function addDecal(x, y, z, n){
    let d;
    if (decals.length < DECAL_MAX){ d = {}; decals.push(d); }
    else { d = decals[decalHead]; decalHead = (decalHead + 1) % DECAL_MAX; }
    d.x = x + n[0] * 0.004; d.y = y + n[1] * 0.004; d.z = z + n[2] * 0.004;
    d.nx = n[0]; d.ny = n[1]; d.nz = n[2];
    d.rot = particles.rnd() * Math.PI * 2;
    d.size = 0.075 + particles.rnd() * 0.035;
    d.born = time;
  }

  function fillDecals(){
    let k = 0;
    for (let i = 0; i < decals.length; i++){
      const d = decals[i];
      const age = time - d.born;
      if (age < 0 || age > DECAL_LIFE) continue;
      const alpha = Math.min(1, (DECAL_LIFE - age) / 3);
      const heat = Math.exp(-age * 5.5);
      let ax = 0, ay = 1, az = 0;
      if (Math.abs(d.ny) > 0.9){ ax = 1; ay = 0; az = 0; }
      let tx = ay * d.nz - az * d.ny, ty = az * d.nx - ax * d.nz, tz = ax * d.ny - ay * d.nx;
      const tl = 1 / Math.max(Math.sqrt(tx * tx + ty * ty + tz * tz), 1e-6);
      tx *= tl; ty *= tl; tz *= tl;
      const bx = d.ny * tz - d.nz * ty, by = d.nz * tx - d.nx * tz, bz = d.nx * ty - d.ny * tx;
      const c = Math.cos(d.rot) * d.size, s = Math.sin(d.rot) * d.size;
      const ux1 = tx * c + bx * s, uy1 = ty * c + by * s, uz1 = tz * c + bz * s;
      const vx1 = bx * c - tx * s, vy1 = by * c - ty * s, vz1 = bz * c - tz * s;
      const o = k * 28;
      for (let v = 0; v < 4; v++){
        const cu = DECAL_CORNERS[v * 2], cv = DECAL_CORNERS[v * 2 + 1];
        const q = o + v * 7;
        decalData[q] = d.x + ux1 * cu + vx1 * cv;
        decalData[q + 1] = d.y + uy1 * cu + vy1 * cv;
        decalData[q + 2] = d.z + uz1 * cu + vz1 * cv;
        decalData[q + 3] = cu; decalData[q + 4] = cv;
        decalData[q + 5] = alpha; decalData[q + 6] = heat;
      }
      k++;
    }
    return k;
  }

  function decalVAO(){
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, decalData.byteLength, gl.DYNAMIC_DRAW);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, GLB.tracerIBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 20);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 28, 24);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    return { vao: vao, vbo: vbo };
  }

  let currentTracers = null;
  const mzPos = [0, 0, 0];
  const casePos = [0, 0, 0];
  const vF = [0, 0, -1];
  const vR = [1, 0, 0];
  const vU = [0, 1, 0];

  function transparentE(scene, step, px, py, pz, fx, fy, fz, rx, ry, rz, ux, uy, uz, preExpose, muzzle){
    shotFrame = muzzle > lastMuzzle + 0.4;
    lastMuzzle = muzzle;
    vF[0] = fx; vF[1] = fy; vF[2] = fz;
    vR[0] = rx; vR[1] = ry; vR[2] = rz;
    vU[0] = ux; vU[1] = uy; vU[2] = uz;
    if (shotFrame){
      flashSpin = particles.rnd() * Math.PI * 2;
      const ads = scene.viewmodel ? clamp(fnum(scene.viewmodel.adsBlend, 0), 0, 1) : 0;
      const lat = 0.13 * (1 - ads);
      mzPos[0] = px + fx * 0.62 + rx * lat - ux * 0.08;
      mzPos[1] = py + fy * 0.62 + ry * lat - uy * 0.08;
      mzPos[2] = pz + fz * 0.62 + rz * lat - uz * 0.08;
      const lit = clamp(world.ambG * 4 + 0.35, 0.4, 1.2);
      particles.muzzle(mzPos, vF, vR, vU, lit);
      casePos[0] = px + fx * 0.30 + rx * (0.12 + lat * 0.5) - ux * 0.08;
      casePos[1] = py + fy * 0.30 + ry * (0.12 + lat * 0.5) - uy * 0.08;
      casePos[2] = pz + fz * 0.30 + rz * (0.12 + lat * 0.5) - uz * 0.08;
      particles.casing(casePos, vF, vR, vU, lit * 1.6);
    }
    currentTracers = scene.tracers || null;
    const sparks = scene.sparks;
    if (sparks && sparks.length > 0){
      for (let i = 0; i < sparks.length; i++){
        const s = sparks[i];
        if (!s || !s.pos || s.pos.length < 3) continue;
        const a01 = fnum(s.age01, 0);
        const prev = seenSparks.get(s);
        if (prev === undefined || a01 < prev) spawnImpact(s, fx, fy, fz);
        seenSparks.set(s, a01);
      }
    }
    const lights = world.fxLights;
    for (let i = 0; i < lights.length; i++){
      const l = lights[i];
      const dx = l.x - px, dz = l.z - pz;
      if (dx * dx + dz * dz > 900) continue;
      if (particles.rnd() > step * 1.6) continue;
      const a = particles.rnd() * Math.PI * 2, r = Math.sqrt(particles.rnd()) * Math.min(2.6, l.radius * 0.3);
      const y = 0.3 + particles.rnd() * Math.max(0.4, l.y - 0.5);
      const m = Math.max(l.r, l.g, l.b, 0.001);
      particles.mote(l.x + Math.cos(a) * r, y, l.z + Math.sin(a) * r, l.r / m * 0.9, l.g / m * 0.9, l.b / m * 0.9);
    }
    particles.update(step);

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);

    const dc = decals.length > 0 ? fillDecals() : 0;
    if (dc > 0){
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const PDc = E.P.decal;
      gl.useProgram(PDc.p);
      sm4(PDc, 'uViewProj', mVP);
      s3f(PDc, 'uCamPos', px, py, pz);
      s1f(PDc, 'uPreExpose', preExpose);
      s3f(PDc, 'uTint', 0.068, 0.064, 0.060);
      s3f(PDc, 'uFogColor', world.fogR, world.fogG, world.fogB);
      s3f(PDc, 'uFogParam', world.fogDensity, world.fogFalloff, world.fogRef);
      s3f(PDc, 'uSunDir', world.sunX, world.sunY, world.sunZ);
      s3f(PDc, 'uSunColor', world.sunR, world.sunG, world.sunB);
      s1f(PDc, 'uTime', time);
      gl.bindVertexArray(E.decal.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, E.decal.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, decalData, 0, dc * 28);
      gl.drawElements(gl.TRIANGLES, dc * 6, gl.UNSIGNED_INT, 0);
    }

    let tc = 0;
    const tracers = currentTracers;
    if (tracers && tracers.length > 0){
      for (let i = 0; i < tracers.length && tc < MAX_TRACERS - 1; i++){
        const t = tracers[i];
        if (!t || !t.from || !t.to || t.from.length < 3 || t.to.length < 3) continue;
        const a01 = clamp(fnum(t.age01, 0), 0, 1);
        const fade = (1 - a01) * (1 - a01);
        if (fade < 0.003) continue;
        const ax = t.from[0], ay = t.from[1], az = t.from[2];
        const dx = t.to[0] - ax, dy = t.to[1] - ay, dz = t.to[2] - az;
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (len < 1e-4) continue;
        const head = Math.min(1, a01 * 2.6 + 0.08);
        const tail = Math.max(0, head - 4.0 / len);
        tc = pushTracer(tc, ax, ay, az, dx, dy, dz, 0, 1, fade * 0.10, fade * 0.16, px, py, pz, 0.020);
        tc = pushTracer(tc, ax, ay, az, dx, dy, dz, tail, head, fade * 0.15, fade * 1.15, px, py, pz, 0.030);
      }
    }
    if (tc > 0){
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(GLB.tracerVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, GLB.tracerVBO);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, tracerData, 0, tc * 20);
      gl.useProgram(E.P.tracer.p);
      sm4(E.P.tracer, 'uViewProj', mVP);
      s1f(E.P.tracer, 'uPreExpose', preExpose);
      gl.drawElements(gl.TRIANGLES, tc * 6, gl.UNSIGNED_INT, 0);
    }

    const pf = particles.fill();
    const lamps = world.fxLamps;
    for (let i = 0; i < lamps.length && pf.addCount < particles.max - 2; i++){
      const lp = lamps[i];
      const dx = lp.x - px, dz = lp.z - pz;
      if (dx * dx + dz * dz > 3600) continue;
      const L = lp.y - lp.floor - 0.05;
      const flick = 0.94 + 0.06 * Math.sin(time * 7.3 + i * 1.7) * Math.sin(time * 2.1 + i);
      let o = pf.addCount * FX.PART_FLOATS;
      const A = pf.add;
      A[o] = lp.x; A[o + 1] = lp.y; A[o + 2] = lp.z;
      A[o + 3] = 0; A[o + 4] = 0; A[o + 5] = 0;
      A[o + 6] = 0.55; A[o + 7] = 0; A[o + 8] = 0;
      A[o + 9] = lp.r * 0.55 * flick; A[o + 10] = lp.g * 0.55 * flick; A[o + 11] = lp.b * 0.55 * flick; A[o + 12] = 0;
      pf.addCount++;
      if (L > 0.4){
        o = pf.addCount * FX.PART_FLOATS;
        A[o] = lp.x; A[o + 1] = lp.floor + 0.05; A[o + 2] = lp.z;
        A[o + 3] = 0; A[o + 4] = -L; A[o + 5] = 0;
        A[o + 6] = 0.55 + L * 0.28; A[o + 7] = 1; A[o + 8] = 4;
        A[o + 9] = lp.r * 0.15 * flick; A[o + 10] = lp.g * 0.15 * flick; A[o + 11] = lp.b * 0.15 * flick; A[o + 12] = 0;
        pf.addCount++;
      }
    }
    if (pf.alphaCount > 0 || pf.addCount > 0){
      const PP = E.P.part;
      gl.useProgram(PP.p);
      sm4(PP, 'uViewProj', mVP);
      s3f(PP, 'uCamPos', px, py, pz);
      s3f(PP, 'uRight', rx, ry, rz);
      s3f(PP, 'uUp', ux, uy, uz);
      s1f(PP, 'uPreExpose', preExpose);
      if (pf.alphaCount > 0){
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(E.partA.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, E.partA.vbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, pf.alpha, 0, pf.alphaCount * FX.PART_FLOATS);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pf.alphaCount);
      }
      if (pf.addCount > 0){
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.bindVertexArray(E.partB.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, E.partB.vbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, pf.add, 0, pf.addCount * FX.PART_FLOATS);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pf.addCount);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }

  function pushTracer(tc, ax, ay, az, dx, dy, dz, t0, t1, f0, f1, px, py, pz, width){
    if (tc >= MAX_TRACERS || t1 <= t0) return tc;
    const sx0 = ax + dx * t0, sy0 = ay + dy * t0, sz0 = az + dz * t0;
    const sx1 = ax + dx * t1, sy1 = ay + dy * t1, sz1 = az + dz * t1;
    const vx = (sx0 + sx1) * 0.5 - px, vy = (sy0 + sy1) * 0.5 - py, vz = (sz0 + sz1) * 0.5 - pz;
    let wx = dy * vz - dz * vy, wy = dz * vx - dx * vz, wz = dx * vy - dy * vx;
    const wl = Math.sqrt(wx * wx + wy * wy + wz * wz);
    if (wl < 1e-7) return tc;
    const hw = width / wl;
    wx *= hw; wy *= hw; wz *= hw;
    const o = tc * 20;
    tracerData[o] = sx0 - wx; tracerData[o + 1] = sy0 - wy; tracerData[o + 2] = sz0 - wz;
    tracerData[o + 3] = -1; tracerData[o + 4] = f0;
    tracerData[o + 5] = sx0 + wx; tracerData[o + 6] = sy0 + wy; tracerData[o + 7] = sz0 + wz;
    tracerData[o + 8] = 1; tracerData[o + 9] = f0;
    tracerData[o + 10] = sx1 + wx; tracerData[o + 11] = sy1 + wy; tracerData[o + 12] = sz1 + wz;
    tracerData[o + 13] = 1; tracerData[o + 14] = f1;
    tracerData[o + 15] = sx1 - wx; tracerData[o + 16] = sy1 - wy; tracerData[o + 17] = sz1 - wz;
    tracerData[o + 18] = -1; tracerData[o + 19] = f1;
    return tc + 1;
  }

  function ensureETargets(){
    if (E.rt && E.rtW === drawW && E.rtH === drawH) return;
    if (E.rt){
      for (let i = 0; i < E.rt.down.length; i++) dropTarget(E.rt.down[i]);
      for (let i = 0; i < E.rt.up.length; i++) dropTarget(E.rt.up[i]);
      dropTarget(E.rt.rays);
    }
    const down = [], up = [];
    for (let i = 0; i < 5; i++){
      const w = Math.max(2, drawW >> (i + 1)), h = Math.max(2, drawH >> (i + 1));
      down.push(makeTarget(w, h, true, false));
      if (i < 4) up.push(makeTarget(w, h, true, false));
    }
    const rays = makeTarget(Math.max(2, drawW >> 2), Math.max(2, drawH >> 2), true, false);
    E.rt = { down: down, up: up, rays: rays };
    E.rtW = drawW;
    E.rtH = drawH;
  }

  function postProcessE(exposure, glitch, aspect, preExpose, fx, fy, fz){
    ensureETargets();
    const rt = E.rt;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.bindVertexArray(GLB.emptyVAO);

    const d0 = rt.down[0];
    gl.bindFramebuffer(gl.FRAMEBUFFER, d0.fb);
    gl.viewport(0, 0, d0.w, d0.h);
    gl.useProgram(P.bright.p);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, GLB.scene.tex);
    s1i(P.bright, 'uScene', 1);
    s1f(P.bright, 'uThreshold', hdr ? 1.0 : 0.74);
    s1f(P.bright, 'uKnee', hdr ? 0.75 : 0.22);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const PD = E.P.down;
    gl.useProgram(PD.p);
    s1i(PD, 'uSrc', 2);
    gl.activeTexture(gl.TEXTURE2);
    for (let i = 1; i < 5; i++){
      const src = rt.down[i - 1], dst = rt.down[i];
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      s2f(PD, 'uTexel', 1 / src.w, 1 / src.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const PU = E.P.up;
    gl.useProgram(PU.p);
    s1i(PU, 'uSrc', 2);
    s1i(PU, 'uBase', 3);
    s1f(PU, 'uScatter', 0.62);
    for (let i = 3; i >= 0; i--){
      const src = i === 3 ? rt.down[4] : rt.up[i + 1];
      const base = rt.down[i], dst = rt.up[i];
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, base.tex);
      s2f(PU, 'uTexel', 1 / src.w, 1 / src.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const sdx = -world.sunX, sdy = -world.sunY, sdz = -world.sunZ;
    const facing = fx * sdx + fy * sdy + fz * sdz;
    let rayK = 0, sunU = 0.5, sunV = 0.5;
    if (facing > 0.08){
      const wx = mVP[0] * sdx + mVP[4] * sdy + mVP[8] * sdz;
      const wy = mVP[1] * sdx + mVP[5] * sdy + mVP[9] * sdz;
      const ww = mVP[3] * sdx + mVP[7] * sdy + mVP[11] * sdz;
      if (ww > 1e-4){
        sunU = (wx / ww) * 0.5 + 0.5;
        sunV = (wy / ww) * 0.5 + 0.5;
        const off = Math.max(Math.abs(sunU - 0.5), Math.abs(sunV - 0.5));
        rayK = sstep((facing - 0.08) / 0.5) * (1 - sstep((off - 0.6) / 0.6));
      }
    }
    const rays = rt.rays;
    if (rayK > 0.002){
      gl.bindFramebuffer(gl.FRAMEBUFFER, rays.fb);
      gl.viewport(0, 0, rays.w, rays.h);
      const PR = E.P.rays;
      gl.useProgram(PR.p);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, GLB.scene.tex);
      s1i(PR, 'uScene', 1);
      s2f(PR, 'uSun', sunU, sunV);
      s1f(PR, 'uThreshold', 1.15 * preExpose);
      s1f(PR, 'uAspect', aspect);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, drawW, drawH);
    const prog = glitch > 0.002 ? E.P.glitch : E.P.composite;
    gl.useProgram(prog.p);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, GLB.scene.tex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, rt.up[0].tex);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, rayK > 0.002 ? rays.tex : E.tex.blank);
    s1i(prog, 'uScene', 1);
    s1i(prog, 'uBloom', 2);
    s1i(prog, 'uRays', 3);
    s1f(prog, 'uExposure', exposure);
    s1f(prog, 'uBloomStrength', hdr ? 0.34 : 0.34 / LDR_SCALE);
    s1f(prog, 'uGrain', 0.020);
    s1f(prog, 'uTime', time);
    s2f(prog, 'uRes', drawW, drawH);
    s1f(prog, 'uAspect', aspect);
    s1f(prog, 'uGlitch', glitch);
    const sm = Math.max(world.sunR, world.sunG, world.sunB, 0.001);
    s3f(prog, 'uRayColor', world.sunR / sm, world.sunG / sm * 0.95, world.sunB / sm * 0.9);
    s1f(prog, 'uRayStrength', rayK * (hdr ? 1.0 : 1.0 / LDR_SCALE) * 0.6);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(null);
    gl.depthMask(true);
  }

  function onContextLost(cb){ if (typeof cb === 'function') lostCbs.push(cb); }

  function onContextRestored(cb){ if (typeof cb === 'function') restoredCbs.push(cb); }

  return {
    compileWorld: compileWorld,
    render: render,
    resize: resize,
    onContextLost: onContextLost,
    onContextRestored: onContextRestored,
    setGraphics: setGraphics,
    getGraphics: getGraphics,
    muzzle: function(){ return tip; },
    defaultGraphics: defaultGraphics
  };
}

