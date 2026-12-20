import * as THREE from 'three';

export const CANOPY = { cells: 7, ra: 6.3, span: 6.8, arc: 9.6, chord: 3.2, thick: 0.48, inc: 0.08, puff: 0.085, inflateTime: 2.2 };
const CAN = CANOPY;
const LINE_C = [0.12, 0.36, 0.6, 0.84];
const RISER_TOP = [[-0.17, 0.52, -0.07], [-0.17, 0.52, 0.07], [0.17, 0.52, -0.07], [0.17, 0.52, 0.07]];
export const DEPLOY = {
  reach: [0, 0.03], grab: 0.03, throw: [0.035, 0.065], letGo: 0.065, release: 0.09, pcOpen: [0.065, 0.12],
  bridle: 0.13, bagOut: [0.13, 0.17], risersOut: [0.18, 0.25], visible: 0.25, lineStretch: 0.25, bagOff: [0.25, 0.31], snivel: [0.3, 0.5],
  endCells: [0.42, 0.58], sliderDown: [0.3, 0.75], shock: 0.56, inflated: 0.6, toggles: [0.68, 0.84], opened: 1
};
const beat = (p) => +(p * CAN.inflateTime).toFixed(3);
export const DEPLOY_BEATS = {
  throw: beat(DEPLOY.throw[0]), pc: beat(DEPLOY.pcOpen[0] + 0.015), bag: beat(DEPLOY.bagOut[0]), lines: beat(DEPLOY.lineStretch),
  snivel: beat(DEPLOY.snivel[0]), crack: beat(DEPLOY.shock), settle: beat(1) + 0.3
};

const NC = CAN.cells;
const PI = Math.PI;
const SPAN = CAN.span;
const HALF = CAN.span / 2 / CAN.arc;
const BRAKE_RIBS = [[0, 1, 2], [NC - 2, NC - 1, NC]];
const BRAKE_LIST = BRAKE_RIBS[0].concat(BRAKE_RIBS[1]);
const SLIDER_W = 0.84, SLIDER_UP = CAN.ra - 0.55, SLIDER_DOWN = 0.64;
const BRIDLE = 2.7;
const BAG_CORNERS = [[-0.16, -0.09, -0.07], [0.16, -0.09, -0.07], [0.16, -0.09, 0.07], [-0.16, -0.09, 0.07], [-0.128, 0.09, -0.056], [0.128, 0.09, -0.056], [0.128, 0.09, 0.056], [-0.128, 0.09, 0.056]];
const SLIDER_CORNERS = [[-0.42, -0.36], [-0.42, 0.36], [0.42, -0.36], [0.42, 0.36]];
const GROUND_SLIDER = [[-0.15, -0.12], [-0.15, 0.12], [0.15, -0.12], [0.15, 0.12]];
const PAL_DEFAULT = [0xff5a1f, 0x262b31, 0xeeebe4, 0xc8400f];
const PC_SKIRT = new THREE.Color(0x5d656e);
const BRIDLE_C = new THREE.Color(0x4f555c);

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
function naca(c) {
  if (c <= 0) return 0;
  return (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c * c * c - 0.1036 * c * c * c * c) / 0.1;
}
function stabDepth(c) {
  return 0.4 * smooth(0.08, 0.2, c) * (1 - smooth(0.5, 0.86, c));
}

function makeShape() {
  const gridData = new Float32Array(4);
  const gridTex = new THREE.DataTexture(gridData, 2, 2, THREE.RedFormat, THREE.FloatType);
  gridTex.minFilter = gridTex.magFilter = THREE.NearestFilter;
  gridTex.generateMipmaps = false;
  gridTex.needsUpdate = true;
  return {
    beta: new Float32Array(NC + 1), ribQ: new Float32Array(NC + 1), cellQ: new Float32Array(NC),
    s0: new THREE.Vector4(1, 0, 0, 1), s1: new THREE.Vector4(0, 0, 0, 0), s2: new THREE.Vector4(0, 1, 0, 0), s3: new THREE.Vector4(0, 0, 0, 0),
    rot: new THREE.Matrix3(), o: new THREE.Vector3(),
    g0: new THREE.Vector4(0, 0, 0, 0), g1: new THREE.Vector4(0, 1, 0, 0), g2: new THREE.Vector4(0, 0, 0, 0), grid: new THREE.Vector4(2, 1, 0, 0),
    gridTex, gridRef: null, gridArr: null
  };
}

const _lb = new THREE.Vector3();

function localPoint(S, r, c, layer, out) {
  let cell = Math.floor(r);
  if (cell > NC - 1) cell = NC - 1;
  if (cell < 0) cell = 0;
  const f = r - cell;
  const beta = S.beta[cell] + f * (S.beta[cell + 1] - S.beta[cell]);
  const q = S.ribQ[cell] + f * (S.ribQ[cell + 1] - S.ribQ[cell]);
  const qc = S.cellQ[cell];
  const r2 = r * 2;
  const fh = r2 - Math.floor(r2);
  const bul = Math.sin(PI * fh);
  const inflate = S.s0.x, time = S.s1.x, pop = S.s2.w;
  const thick = CAN.thick * (0.22 + 0.78 * q) * inflate * (1 + 0.025 * Math.sin(time * 1.7 + r * 0.9) + 0.05 * pop);
  const nc = naca(c);
  const te = 1 - smooth(0.82, 1, c);
  let h;
  if (layer === 0) h = thick * nc + CAN.puff * qc * inflate * bul * (0.3 + 0.7 * Math.min(1, nc * 1.2)) * te;
  else h = -thick * 0.1 * Math.sin(PI * c) - CAN.puff * 0.3 * qc * inflate * bul * te;
  const s = r / (NC / 2) - 1;
  if (c > 0.6) {
    const br = s < 0 ? S.s0.y : S.s0.z;
    const u = (c - 0.6) / 0.4;
    h -= br * u * u * 0.62 * (0.3 + 0.7 * Math.abs(s));
  }
  if (c < 0.45) { const u = 1 - c / 0.45; h -= S.s2.x * u * u * 0.09; }
  const fl = S.s0.w;
  if (c > 0.8 && fl > 0) {
    const u = (c - 0.8) / 0.2;
    h += fl * u * (0.014 * Math.sin(time * 11 + r * 2.1) + 0.006 * Math.sin(time * 17.3 + r * 3.7 + c * 9));
  }
  const flag = S.s2.z * (1 - qc);
  if (flag > 0 && c > 0.3) {
    const u = (c - 0.3) / 0.7;
    h += flag * 0.4 * Math.sin(time * 7.5 + r * 1.4 + c * 5) * Math.pow(u, 1.5);
  }
  const chord = CAN.chord * S.s2.y * (0.55 + 0.45 * smooth(0.05, 0.9, qc)) * (1 + 0.02 * pop);
  const zc = (c - 0.36) * chord;
  const rr = CAN.arc + h - zc * CAN.inc;
  return out.set(Math.sin(beta) * rr, CAN.ra - CAN.arc + Math.cos(beta) * rr, zc);
}

function gridH(S, x, z) {
  const G = S.grid, h = S.gridArr;
  if (!h) return -1e4;
  const n = G.x, d = G.y;
  let fx = (x - G.z) / d, fz = (z - G.w) / d;
  fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
  fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const a = h[j * n + i], b = h[j * n + i + 1], c = h[(j + 1) * n + i], e = h[(j + 1) * n + i + 1];
  return (a + (b - a) * u) * (1 - v) + (c + (e - c) * u) * v;
}

function floorAtS(S, x, z) { return gridH(S, x + S.g2.x, z + S.g2.z) - S.g2.y; }

function shapePoint(S, r, c, kind, t, out) {
  if (kind === 2) {
    localPoint(S, r, c, 1, _lb);
    localPoint(S, r, c, 0, out);
    out.lerp(_lb, 1 - t);
  } else if (kind === 3) {
    localPoint(S, r, c, 1, out);
    const oy = out.y - (CAN.ra - CAN.arc);
    const l = Math.hypot(out.x, oy) || 1;
    const dp = stabDepth(c) * t * (0.35 + 0.65 * S.cellQ[r < 1 ? 0 : NC - 1]);
    out.x -= (out.x / l) * dp;
    out.y -= (oy / l) * dp;
  } else localPoint(S, r, c, kind, out);
  let cell = Math.floor(r);
  if (cell > NC - 1) cell = NC - 1;
  if (cell < 0) cell = 0;
  const cr = S.s1.y * (1 - S.cellQ[cell] * (1 - S.s1.z));
  if (cr > 0) {
    const tw = S.s1.x * 5.5;
    const nx = Math.sin(r * 1.9 + c * 4.7 + tw * 0.6) * 0.55 + Math.sin(r * 3.7 - c * 2.3 + 1.1 + tw * 0.4) * 0.3 + Math.sin(r * 7.3 + c * 11.1) * 0.07;
    const ny = Math.sin(r * 2.6 + c * 3.1 + 2.3 + tw * 0.5) * 0.5 + Math.sin(r * 5.1 + c * 6.3 + 0.4) * 0.25 + Math.sin(r * 9.7 - c * 8.3 + 1.7) * 0.06;
    const nz = Math.sin(r * 1.3 - c * 5.9 + 0.7 + tw * 0.7) * 0.5 + Math.sin(r * 4.3 + c * 1.7 + 2.9) * 0.3 + Math.sin(r * 6.1 + c * 13.7 + 0.3) * 0.07;
    out.x += nx * cr * 0.42;
    out.y += ny * cr * 0.36 - S.s1.w * cr;
    out.z += nz * cr * 0.48;
  }
  const pk = S.s3.x;
  if (pk > 0) {
    const px = 0, py = CAN.ra + 0.2, pz = -0.15;
    out.x += (px + (out.x - px) * S.s3.y - out.x) * pk;
    out.y += (py + (out.y - py) * S.s3.y - out.y) * pk;
    out.z += (pz + (out.z - pz) * S.s3.y - out.z) * pk;
  }
  out.applyMatrix3(S.rot).add(S.o);
  if (S.g0.x > 0.5) {
    const k = S.g0.y;
    const sl = S.g0.z * (0.6 + 0.4 * c);
    out.x += S.g1.x * sl + S.g1.z * k - S.g2.x * S.g2.w;
    out.z += S.g1.y * sl + S.g1.w * k - S.g2.z * S.g2.w;
    out.y += S.s3.z * k;
    const fl = floorAtS(S, out.x, out.z) + 0.04 + 0.05 * (1 + Math.sin(r * 2.9 + c * 7.1)) * (1 - k * 0.5) + S.g0.w * Math.sin(S.s1.x * 1.3 + r * 1.7 + c * 4.1) * k;
    out.y = Math.max(fl, out.y + (fl - out.y) * k * k);
  }
  return out;
}

const SHAPE_GLSL = `
uniform float uBeta[${NC + 1}];
uniform float uRibQ[${NC + 1}];
uniform float uCellQ[${NC}];
uniform vec4 uS0;
uniform vec4 uS1;
uniform vec4 uS2;
uniform vec4 uS3;
uniform mat3 uRot;
uniform vec3 uO;
uniform vec4 uG0;
uniform vec4 uG1;
uniform vec4 uG2;
uniform vec4 uGrid;
uniform sampler2D uGridTex;
attribute vec4 aCan;
varying vec4 vCan;
varying float vQ;
float canNaca(float c) {
  if (c <= 0.0) return 0.0;
  return (0.2969 * sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c * c * c - 0.1036 * c * c * c * c) / 0.1;
}
float canStab(float c) {
  return 0.4 * smoothstep(0.08, 0.2, c) * (1.0 - smoothstep(0.5, 0.86, c));
}
vec3 canLocal(float r, float c, float layer) {
  int cell = int(clamp(floor(r), 0.0, ${NC - 1}.0));
  float f = r - float(cell);
  float beta = mix(uBeta[cell], uBeta[cell + 1], f);
  float q = mix(uRibQ[cell], uRibQ[cell + 1], f);
  float qc = uCellQ[cell];
  float fh = fract(r * 2.0);
  float bul = sin(3.14159265 * fh);
  float time = uS1.x;
  float thick = ${CAN.thick.toFixed(4)} * (0.22 + 0.78 * q) * uS0.x * (1.0 + 0.025 * sin(time * 1.7 + r * 0.9) + 0.05 * uS2.w);
  float nc = canNaca(c);
  float te = 1.0 - smoothstep(0.82, 1.0, c);
  float h;
  if (layer < 0.5) h = thick * nc + ${CAN.puff.toFixed(4)} * qc * uS0.x * bul * (0.3 + 0.7 * min(1.0, nc * 1.2)) * te;
  else h = -thick * 0.1 * sin(3.14159265 * c) - ${CAN.puff.toFixed(4)} * 0.3 * qc * uS0.x * bul * te;
  float s = r / ${(NC / 2).toFixed(4)} - 1.0;
  if (c > 0.6) {
    float br = s < 0.0 ? uS0.y : uS0.z;
    float u = (c - 0.6) / 0.4;
    h -= br * u * u * 0.62 * (0.3 + 0.7 * abs(s));
  }
  if (c < 0.45) { float u = 1.0 - c / 0.45; h -= uS2.x * u * u * 0.09; }
  if (c > 0.8 && uS0.w > 0.0) {
    float u = (c - 0.8) / 0.2;
    h += uS0.w * u * (0.014 * sin(time * 11.0 + r * 2.1) + 0.006 * sin(time * 17.3 + r * 3.7 + c * 9.0));
  }
  float flag = uS2.z * (1.0 - qc);
  if (flag > 0.0 && c > 0.3) {
    float u = (c - 0.3) / 0.7;
    h += flag * 0.4 * sin(time * 7.5 + r * 1.4 + c * 5.0) * pow(u, 1.5);
  }
  float chord = ${CAN.chord.toFixed(4)} * uS2.y * (0.55 + 0.45 * smoothstep(0.05, 0.9, qc)) * (1.0 + 0.02 * uS2.w);
  float zc = (c - 0.36) * chord;
  float rr = ${CAN.arc.toFixed(4)} + h - zc * ${CAN.inc.toFixed(4)};
  return vec3(sin(beta) * rr, ${(CAN.ra - CAN.arc).toFixed(4)} + cos(beta) * rr, zc);
}
float canGridH(float x, float z) {
  float n = uGrid.x, d = uGrid.y;
  float fx = clamp((x - uGrid.z) / d, 0.0, n - 1.001);
  float fz = clamp((z - uGrid.w) / d, 0.0, n - 1.001);
  ivec2 i = ivec2(floor(fx), floor(fz));
  float u = fx - float(i.x), v = fz - float(i.y);
  float a = texelFetch(uGridTex, i, 0).r;
  float b = texelFetch(uGridTex, i + ivec2(1, 0), 0).r;
  float c = texelFetch(uGridTex, i + ivec2(0, 1), 0).r;
  float e = texelFetch(uGridTex, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, u), mix(c, e, u), v);
}
vec3 canPoint(float r, float c, float kind, float t) {
  vec3 p;
  if (kind > 1.5 && kind < 2.5) {
    p = mix(canLocal(r, c, 1.0), canLocal(r, c, 0.0), t);
  } else if (kind > 2.5) {
    p = canLocal(r, c, 1.0);
    vec2 pr = vec2(p.x, p.y - ${(CAN.ra - CAN.arc).toFixed(4)});
    float l = max(length(pr), 1e-4);
    float dp = canStab(c) * t * (0.35 + 0.65 * (r < 1.0 ? uCellQ[0] : uCellQ[${NC - 1}]));
    p.xy -= (pr / l) * dp;
  } else p = canLocal(r, c, kind);
  int cell = int(clamp(floor(r), 0.0, ${NC - 1}.0));
  float cr = uS1.y * (1.0 - uCellQ[cell] * (1.0 - uS1.z));
  if (cr > 0.0) {
    float tw = uS1.x * 5.5;
    float nx = sin(r * 1.9 + c * 4.7 + tw * 0.6) * 0.55 + sin(r * 3.7 - c * 2.3 + 1.1 + tw * 0.4) * 0.3 + sin(r * 7.3 + c * 11.1) * 0.07;
    float ny = sin(r * 2.6 + c * 3.1 + 2.3 + tw * 0.5) * 0.5 + sin(r * 5.1 + c * 6.3 + 0.4) * 0.25 + sin(r * 9.7 - c * 8.3 + 1.7) * 0.06;
    float nz = sin(r * 1.3 - c * 5.9 + 0.7 + tw * 0.7) * 0.5 + sin(r * 4.3 + c * 1.7 + 2.9) * 0.3 + sin(r * 6.1 + c * 13.7 + 0.3) * 0.07;
    p += vec3(nx * cr * 0.42, ny * cr * 0.36 - uS1.w * cr, nz * cr * 0.48);
  }
  if (uS3.x > 0.0) {
    vec3 pc = vec3(0.0, ${(CAN.ra + 0.2).toFixed(4)}, -0.15);
    p = mix(p, pc + (p - pc) * uS3.y, uS3.x);
  }
  p = uRot * p + uO;
  if (uG0.x > 0.5) {
    float k = uG0.y;
    float sl = uG0.z * (0.6 + 0.4 * c);
    p.x += uG1.x * sl + uG1.z * k - uG2.x * uG2.w;
    p.z += uG1.y * sl + uG1.w * k - uG2.z * uG2.w;
    p.y += uS3.z * k;
    float fl = canGridH(p.x + uG2.x, p.z + uG2.z) - uG2.y + 0.04 + 0.05 * (1.0 + sin(r * 2.9 + c * 7.1)) * (1.0 - k * 0.5) + uG0.w * sin(uS1.x * 1.3 + r * 1.7 + c * 4.1) * k;
    p.y = max(fl, p.y + (fl - p.y) * k * k);
  }
  return p;
}
`;

const SHAPE_MAIN = `
  float cK = aCan.x, cR = aCan.y, cC = aCan.z, cT = aCan.w;
  vec3 canP = canPoint(cR, cC, cK, cT);
  float pa = cK < 1.5 ? cR : cC;
  float pb = cK < 1.5 ? cC : cT;
  float aMax = cK < 1.5 ? ${NC}.0 : 1.0;
  float ea = cK < 1.5 ? 0.012 : 0.008;
  float eb = 0.008;
  float a0 = max(pa - ea, 0.0), a1 = min(pa + ea, aMax);
  float b0 = max(pb - eb, 0.0), b1 = min(pb + eb, 1.0);
  vec3 pA0 = cK < 1.5 ? canPoint(a0, cC, cK, cT) : canPoint(cR, a0, cK, cT);
  vec3 pA1 = cK < 1.5 ? canPoint(a1, cC, cK, cT) : canPoint(cR, a1, cK, cT);
  vec3 pB0 = cK < 1.5 ? canPoint(cR, b0, cK, cT) : canPoint(cR, cC, cK, b0);
  vec3 pB1 = cK < 1.5 ? canPoint(cR, b1, cK, cT) : canPoint(cR, cC, cK, b1);
  vec3 canN = cross((pA1 - pA0) / max(a1 - a0, 1e-5), (pB1 - pB0) / max(b1 - b0, 1e-5));
  float nl = length(canN);
  canN = nl > 1e-8 ? canN / nl : vec3(0.0, 1.0, 0.0);
  vCan = aCan;
  int qcell = int(clamp(floor(cR), 0.0, ${NC - 1}.0));
  vQ = uCellQ[qcell] * uS0.x;
  vec3 objectNormal = canN;
#ifdef USE_TANGENT
  vec3 objectTangent = vec3(1.0, 0.0, 0.0);
#endif
`;

const FRAG_GLSL = `
uniform vec3 uPal[4];
uniform sampler2D uPrint;
uniform float uPrintOn;
uniform sampler2D uMark;
uniform float uMarkOn;
uniform vec4 uLook;
uniform sampler2D uContour;
varying vec4 vCan;
varying float vQ;
float canTri(float x) { return abs(fract(x) - 0.5) * 2.0; }
vec4 canMask(float r, float c) {
  if (uPrintOn > 0.5) return texture2D(uPrint, vec2(r / ${NC}.0, 1.0 - c));
  vec4 m = vec4(1.0, 0.0, 0.0, 0.0);
  float sx = abs(r - ${(NC / 2).toFixed(3)}) / ${(NC / 2).toFixed(3)};
  float cellI = floor(r);
  if (uLook.y < 0.5) {
    if (r < 1.0 || r > ${NC - 1}.0) m = vec4(0.0, 1.0, 0.0, 0.0);
    else if (cellI == ${Math.floor(NC / 2)}.0) m = vec4(0.0, 0.0, 1.0, 0.0);
    float chev = abs(c - 0.16 - 0.22 * sx);
    if (chev < 0.035 && r >= 1.0 && r <= ${NC - 1}.0) m = vec4(0.0, 0.0, 0.0, 1.0);
  } else if (uLook.y < 1.5) {
    float b = c * 0.8 + sx * 1.1;
    if (b > 0.62 && b < 0.86) m = vec4(0.0, 1.0, 0.0, 0.0);
    else if (b > 0.9 && b < 0.97) m = vec4(0.0, 0.0, 1.0, 0.0);
    else if (b > 1.18) m = vec4(0.0, 0.0, 0.0, 1.0);
  } else {
    float ridge = 0.5 - 0.16 * canTri(r * 0.55 + 0.25) - 0.07 * canTri(r * 1.7 + 0.1) - 0.03 * canTri(r * 4.3);
    if (c > ridge) m = vec4(0.0, 1.0, 0.0, 0.0);
    if (abs(c - ridge) < 0.018) m = vec4(0.0, 0.0, 1.0, 0.0);
    float cl = fract((c - ridge) * 9.0);
    if (c < ridge - 0.05 && cl < 0.12 && c > 0.06) m = vec4(0.0, 0.0, 0.0, 1.0);
  }
  if (c > 0.978) m = vec4(0.0, 1.0, 0.0, 0.0);
  return m;
}
`;

const FRAG_COLOR = `
  float fk = vCan.x;
  float fr = vCan.y, fc = vCan.z;
  vec4 mk = canMask(fr, fc);
  vec3 alb;
  if (uPrintOn > 0.5) {
    vec3 tx = mk.rgb;
    float wR = clamp((tx.r - max(tx.g, tx.b)) * 2.0, 0.0, 1.0);
    float wG = clamp((tx.g - max(tx.r, tx.b)) * 2.0, 0.0, 1.0);
    float wB = clamp((tx.b - max(tx.r, tx.g)) * 2.0, 0.0, 1.0);
    float wW = clamp(1.0 - wR - wG - wB, 0.0, 1.0);
    alb = uPal[0] * wW + uPal[2] * wR + uPal[3] * wG + uPal[1] * wB;
  } else alb = uPal[0] * mk.x + uPal[1] * mk.y + uPal[2] * mk.z + uPal[3] * mk.w;
  float fh = fract(fr * 2.0);
  float hw = ${(SPAN / (NC * 2)).toFixed(4)};
  float dr = min(fh, 1.0 - fh) * hw;
  float fwr = fwidth(fr) * hw * 2.0;
  float seamA = 1.0 - smoothstep(0.0, 1.0, fwr / 0.02);
  float seam = (1.0 - smoothstep(0.006, 0.014 + fwr, dr)) * seamA;
  float valley = (1.0 - smoothstep(0.0, 0.16, dr)) * vQ;
  float pc = fc * ${CAN.chord.toFixed(3)};
  float pd = min(min(abs(pc - 0.55), abs(pc - 1.2)), abs(pc - 1.9));
  float fwc = fwidth(pc);
  float pseam = (1.0 - smoothstep(0.004, 0.009 + fwc, pd)) * (1.0 - smoothstep(0.0, 1.0, fwc / 0.02));
  if (fk < 0.5) {
    if (uLook.z > 0.5) {
      float cw = 1.0 - smoothstep(1.2, 1.9, abs(fr - ${(NC / 2).toFixed(3)}));
      float hz = sin(fr * 1.31 + sin(fc * 3.1 + 0.4) * 1.3) + 0.6 * sin(fc * 4.3 + fr * 0.73 + 1.1) + 0.3 * sin((fr + fc * 2.0) * 2.1);
      float hv = uLook.w > 0.5 ? texture2D(uContour, vec2(0.3 + fr * ${(0.4 / NC).toFixed(5)}, 0.62 - fc * 0.22)).r * 15.0 : hz * 2.6;
      float fwz = fwidth(hv);
      float iso = abs(fract(hv) - 0.5) * 2.0;
      float cl = (1.0 - smoothstep(0.0, 1.0, (1.0 - iso) / max(fwz * 1.6, 1e-4))) * (1.0 - smoothstep(0.08, 0.3, fwz)) * cw;
      float major = step(0.5, fract(floor(hv) * 0.2 + 0.05));
      alb = mix(alb, mix(alb * 0.55, uPal[2], 0.25), cl * (0.45 + 0.3 * major));
    }
    if (uMarkOn > 0.5) {
      vec2 mu = vec2((fr - ${(NC / 2 - 1.9).toFixed(3)}) / 3.8, (fc - 0.32) / 0.27);
      if (mu.x > 0.0 && mu.x < 1.0 && mu.y > 0.0 && mu.y < 1.0) {
        vec4 mk = texture2D(uMark, mu);
        float ma = mk.a;
        float lum = dot(alb, vec3(0.2126, 0.7152, 0.0722));
        vec3 ink = lum > 0.35 ? vec3(0.035, 0.04, 0.045) : vec3(0.86, 0.88, 0.86);
        vec3 inkAi = lum > 0.35 ? vec3(0.1, 0.42, 0.012) : vec3(0.32, 0.98, 0.012);
        alb = mix(alb, mix(ink, inkAi, step(0.25, mk.g - mk.r)), ma * 0.9);
      }
    }
    alb *= (1.0 - 0.32 * seam) * (1.0 - 0.13 * valley) * (1.0 - 0.18 * pseam);
    alb *= 1.0 - 0.08 * (1.0 - smoothstep(0.0, 0.035, fc));
  } else if (fk < 1.5) {
    alb = mix(alb, uPal[0], 0.35) * 0.74 * (1.0 - 0.25 * seam) * (1.0 - 0.08 * valley);
    if (uMarkOn > 0.5) {
      vec2 mb = vec2(1.0 - (fr - ${(NC / 2 - 1.9).toFixed(3)}) / 3.8, 1.0 - (fc - 0.34) / 0.27);
      if (mb.x > 0.0 && mb.x < 1.0 && mb.y > 0.0 && mb.y < 1.0) {
        vec4 mkb = texture2D(uMark, mb);
        float mab = mkb.a;
        float lb = dot(alb, vec3(0.2126, 0.7152, 0.0722));
        vec3 inkb = lb > 0.3 ? vec3(0.03, 0.035, 0.04) : vec3(0.8, 0.82, 0.8);
        vec3 inkbAi = lb > 0.3 ? vec3(0.09, 0.38, 0.01) : vec3(0.3, 0.9, 0.012);
        alb = mix(alb, mix(inkb, inkbAi, step(0.25, mkb.g - mkb.r)), mab * 0.85);
      }
    }
  } else if (fk < 2.5) {
    alb = mix(alb, uPal[0], 0.35) * 0.7;
  } else {
    alb = mix(uPal[1], uPal[0], 0.18);
  }
  diffuseColor.rgb = alb;
`;

const FRAG_LIGHT = `
  {
    bool inside = fk < 0.5 ? gl_FrontFacing : fk < 1.5 ? !gl_FrontFacing : fk < 2.5 ? (fr < 0.01 ? !gl_FrontFacing : fr > ${NC}.0 - 0.01 ? gl_FrontFacing : true) : false;
    if (inside) {
      reflectedLight.indirectSpecular *= 0.08;
      reflectedLight.directSpecular *= 0.08;
      reflectedLight.indirectDiffuse *= 0.4;
      reflectedLight.directDiffuse *= 0.45;
    }
  }
#if NUM_DIR_LIGHTS > 0
  {
    float tl = max(0.0, -dot(normal, directionalLights[0].direction));
    float ribBlock = 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.06, dr)) * vQ;
    float thin = fk > 2.5 ? 0.6 : fk > 1.5 ? 0.7 : 1.0;
    vec3 tcol = diffuseColor.rgb * (0.55 + 0.45 * diffuseColor.rgb);
    reflectedLight.directDiffuse += tcol * directionalLights[0].color * (uLook.x * tl * ribBlock * thin);
  }
#endif
`;

let ripCache = null;
function ripstopMaps() {
  if (ripCache) return ripCache;
  const N = 128;
  const H = new Float32Array(N * N);
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const gx = x % 16, gy = y % 16;
    const grid = (gx < 2 ? 1 : 0) + (gy < 2 ? 1 : 0);
    const weave = ((x + y) & 1) * 0.25 + ((x & 1) ^ (y & 1)) * 0.15;
    H[y * N + x] = grid * 0.9 + weave + rnd() * 0.12;
  }
  const nd = new Uint8Array(N * N * 4), rd = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const l = H[y * N + ((x + N - 1) % N)], r = H[y * N + ((x + 1) % N)], u = H[((y + N - 1) % N) * N + x], d = H[((y + 1) % N) * N + x];
    const nx = (l - r) * 1.6, ny = (u - d) * 1.6;
    const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
    const o = (y * N + x) * 4;
    nd[o] = Math.round((nx * inv * 0.5 + 0.5) * 255); nd[o + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255); nd[o + 2] = Math.round((inv * 0.5 + 0.5) * 255); nd[o + 3] = 255;
    const gx = x % 16, gy = y % 16;
    rd[o] = 255; rd[o + 1] = Math.round((0.9 + (gx < 2 || gy < 2 ? 0.06 : 0) + (rnd() - 0.5) * 0.06) * 255); rd[o + 2] = 255; rd[o + 3] = 255;
  }
  const mk = (data) => {
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    t.repeat.set(14, 14);
    t.needsUpdate = true;
    return t;
  };
  ripCache = { normal: mk(nd), rough: mk(rd) };
  return ripCache;
}

const NEAR_V = 'varying float vNearD;';
const NEAR_VMAIN = '#include <project_vertex>\n  vNearD = length(mvPosition.xyz);';
const NEAR_FMAIN = '#include <clipping_planes_fragment>\n  {\n    float nearA = smoothstep(0.9, 3.2, vNearD);\n    if (nearA < 0.999) { float nz = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (nz > nearA) discard; }\n  }';
function nearFade(sh) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + NEAR_V).replace('#include <project_vertex>', NEAR_VMAIN);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + NEAR_V).replace('#include <clipping_planes_fragment>', NEAR_FMAIN);
}

function fabricMaterial(cs, opts) {
  const ghost = !!opts.ghost;
  const maps = ripstopMaps();
  const m = ghost
    ? new THREE.MeshStandardMaterial({ color: new THREE.Color(opts.ghostColor || 0x9fd8ff), roughness: 0.55, metalness: 0, transparent: true, opacity: opts.ghostOpacity || 0.35, depthWrite: false, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0, side: THREE.DoubleSide, normalMap: maps.normal, normalScale: new THREE.Vector2(0.2, 0.2), roughnessMap: maps.rough, envMapIntensity: 0.55 });
  if (opts.env) m.envMap = opts.env;
  const U = cs.uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + SHAPE_GLSL)
      .replace('#include <beginnormal_vertex>', SHAPE_MAIN)
      .replace('#include <begin_vertex>', 'vec3 transformed = canP;');
    if (!ghost) {
      nearFade(sh);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG_GLSL)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG_LIGHT);
    }
  };
  m.customProgramCacheKey = () => (ghost ? 'canopy-fabric-ghost-4' : 'canopy-fabric-5');
  return m;
}

function heroMaterial(cs) {
  const m = new THREE.ShaderMaterial({
    uniforms: cs.uniforms,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: '#include <common>\n' + SHAPE_GLSL + '\nvarying float vDepth;\nvoid main() {\n  vec3 canP = canPoint(aCan.y, aCan.z, aCan.x, aCan.w);\n  vCan = aCan;\n  vQ = 1.0;\n  vec4 mvPosition = modelViewMatrix * vec4(canP, 1.0);\n  gl_Position = projectionMatrix * mvPosition;\n  vDepth = gl_Position.z * 0.5 + 0.5;\n}',
    fragmentShader: 'varying float vDepth;\nvoid main() {\n  float d = clamp(vDepth, 0.0, 0.99999) * 255.0;\n  gl_FragColor = vec4(1.0, floor(d) / 255.0, fract(d), 1.0);\n}'
  });
  return m;
}

function lineMaterial(cs, opts) {
  const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: opts.ghost ? 0.25 : 1, depthWrite: false });
  const U = cs.lineU;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uPx;\nuniform float uLineW;\nvarying float vCov;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  float lz = max(0.05, -mvPosition.z);\n  vCov = clamp(1.5 * uLineW * uPx / lz, 0.22 * clamp(28.0 / lz, 0.0, 1.0), 0.55);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCov;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a *= vCov;');
  };
  m.customProgramCacheKey = () => 'canopy-lines-2';
  return m;
}

const RES = [
  { top: 2, topR: 11, bot: 1, botR: 7, botHalf: false, ribs: 1, ribR: 6, ribT: 1, stabC: 6, stabT: 1 },
  { top: 4, topR: 16, bot: 1, botR: 9, botHalf: true, ribs: 2, ribR: 8, ribT: 1, stabC: 7, stabT: 2 },
  { top: 6, topR: 22, bot: 2, botR: 12, botHalf: true, ribs: 2, ribR: 11, ribT: 2, stabC: 9, stabT: 2 }
];

function buildFabricGeometry(level) {
  const R = RES[level];
  const can = [], uv = [], idx = [];
  let count = 0;
  const add = (kind, r, c, t) => { can.push(kind, r, c, t); uv.push(r * (SPAN / NC), c * CAN.chord); return count++; };
  const grid = (rows, cols, fn) => {
    const ids = [];
    for (let i = 0; i < rows; i++) { const row = []; for (let j = 0; j < cols; j++) row.push(fn(i, j)); ids.push(row); }
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = ids[i][j], b = ids[i][j + 1], c = ids[i + 1][j + 1], d = ids[i + 1][j]; idx.push(a, b, c, a, c, d); }
  };
  const topCols = NC * 2 * R.top + 1;
  grid(R.topR, topCols, (i, j) => add(0, j / (2 * R.top), (1 - Math.cos((PI * i) / (R.topR - 1))) / 2, 0));
  const botPer = R.botHalf ? 2 * R.bot : R.bot;
  grid(R.botR, NC * botPer + 1, (i, j) => add(1, j / botPer, 0.07 + (0.93 * (1 - Math.cos((PI * i) / (R.botR - 1)))) / 2, 0));
  const ribStep = R.ribs === 2 ? 0.5 : 1;
  for (let r = 0; r <= NC + 1e-6; r += ribStep) {
    grid(R.ribT + 1, R.ribR, (i, j) => add(2, r, (1 - Math.cos((PI * j) / (R.ribR - 1))) / 2 * 0.995 + 0.002, i / R.ribT));
  }
  for (const r of [0, NC]) grid(R.stabT + 1, R.stabC, (i, j) => add(3, r, 0.08 + (0.84 * j) / (R.stabC - 1), i / R.stabT));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aCan', new THREE.Float32BufferAttribute(can, 4));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, CAN.ra, 0), 6);
  return geo;
}

function pcTemplate() {
  const LAT = 9, LON = 16, p = [], c = [], ix = [], kind = [];
  const top = new THREE.Color(PAL_DEFAULT[0]), apex = new THREE.Color(PAL_DEFAULT[0]).multiplyScalar(0.78);
  const R = 0.5;
  for (let i = 0; i <= LAT; i++) for (let j = 0; j <= LON; j++) {
    const ph = (j / LON) * PI * 2;
    let rr, y;
    if (i <= 6) {
      const th = (i / 6) * 1.32;
      const gore = 1 - 0.035 * Math.abs(Math.cos(ph * 4)) * smooth(0.2, 1, i / 6);
      rr = R * Math.sin(th) * gore;
      y = R * Math.cos(th) * 0.66 - (i === 0 ? 0.05 : i === 1 ? 0.012 : 0);
    } else { const u = (i - 6) / 3; rr = R * Math.sin(1.32) * (1 - u) + 0.04 * u; y = R * Math.cos(1.32) * 0.66 - 0.48 * u; }
    p.push(rr * Math.cos(ph), y, rr * Math.sin(ph));
    const k = i >= 7 ? 2 : i <= 1 ? 0 : 1;
    kind.push(k);
    const cc = k === 2 ? PC_SKIRT : k === 0 ? apex : top;
    c.push(cc.r, cc.g, cc.b);
  }
  for (let i = 0; i < LAT; i++) for (let j = 0; j < LON; j++) { const a = i * (LON + 1) + j; ix.push(a, a + LON + 1, a + 1, a + 1, a + LON + 1, a + LON + 2); }
  return { p, c, ix, kind, n: p.length / 3 };
}

function buildRig(opts) {
  const parts = {};
  const pos = [], col = [], idx = [];
  let n = 0;
  const reserve = (name, count, color) => { parts[name] = { start: n, count }; for (let i = 0; i < count; i++) { pos.push(0, 0, 0); col.push(color.r, color.g, color.b); } n += count; return parts[name]; };
  const quadIdx = (s) => idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
  const web = new THREE.Color(0x1d2024), tog = new THREE.Color(PAL_DEFAULT[0]), slid = new THREE.Color(PAL_DEFAULT[1]), bagC = new THREE.Color(0x202328), brid = BRIDLE_C;
  const ri = reserve('risers', 32, web);
  for (let q = 0; q < 8; q++) quadIdx(ri.start + q * 4);
  const tg = reserve('toggles', 16, tog);
  for (let q = 0; q < 4; q++) quadIdx(tg.start + q * 4);
  const SL = 5;
  const sl = reserve('slider', SL * SL, slid);
  for (let i = 0; i < SL - 1; i++) for (let j = 0; j < SL - 1; j++) { const a = sl.start + i * SL + j; idx.push(a, a + 1, a + SL + 1, a, a + SL + 1, a + SL); }
  for (const k of [0, SL - 1, SL * (SL - 1), SL * SL - 1]) { const o = (sl.start + k) * 3; col[o] = 0.55; col[o + 1] = 0.56; col[o + 2] = 0.58; }
  const bg = reserve('bag', 8, bagC);
  [[0, 1, 2, 0, 2, 3], [4, 6, 5, 4, 7, 6], [0, 4, 5, 0, 5, 1], [1, 5, 6, 1, 6, 2], [2, 6, 7, 2, 7, 3], [3, 7, 4, 3, 4, 0]].forEach((f) => f.forEach((v) => idx.push(bg.start + v)));
  const PT = pcTemplate();
  const pc = reserve('pc', PT.n, slid);
  for (let i = 0; i < PT.n; i++) { col[(pc.start + i) * 3] = PT.c[i * 3]; col[(pc.start + i) * 3 + 1] = PT.c[i * 3 + 1]; col[(pc.start + i) * 3 + 2] = PT.c[i * 3 + 2]; }
  PT.ix.forEach((v) => idx.push(pc.start + v));
  const BR = 7;
  const br = reserve('bridle', BR * 4, brid);
  for (let s = 0; s < 2; s++) for (let i = 0; i < BR - 1; i++) { const a = br.start + s * BR * 2 + i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 12);
  const mat = opts.ghost
    ? new THREE.MeshStandardMaterial({ color: new THREE.Color(opts.ghostColor || 0x9fd8ff), roughness: 0.55, metalness: 0, transparent: true, opacity: opts.ghostOpacity || 0.35, depthWrite: false, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.7 });
  if (opts.env) mat.envMap = opts.env;
  if (!opts.ghost) {
    mat.onBeforeCompile = (sh) => nearFade(sh);
    mat.customProgramCacheKey = () => 'canopy-rig-1';
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'canopyRig';
  return { mesh, geo, parts, PT, SL, BR };
}

const MARK = { tex: { value: null }, on: { value: 0 }, wait: [], canvas: null };
if (typeof document !== 'undefined') {
  MARK.canvas = document.createElement('canvas');
  MARK.canvas.width = 1024; MARK.canvas.height = 256;
  const t0 = new THREE.CanvasTexture(MARK.canvas);
  t0.anisotropy = 4;
  t0.colorSpace = THREE.NoColorSpace;
  MARK.tex.value = t0;
}
export function brandMarkTexture() { return MARK.tex.value; }
export function onBrandMark(fn) { if (MARK.on.value) fn(MARK.tex.value); else MARK.wait.push(fn); }
let markBase = './textures/ui/';
try { markBase = new URL('../textures/ui/', import.meta.url).href; } catch (_) {}
export function loadBrandFont() {
  if (loadBrandFont.p) return loadBrandFont.p;
  loadBrandFont.p = (typeof FontFace === 'function' && typeof document !== 'undefined')
    ? new FontFace('mentrialogo', 'url(' + markBase + 'mentrialogofont.woff2)').load().then((f) => { document.fonts.add(f); return true; }).catch(() => false)
    : Promise.resolve(false);
  return loadBrandFont.p;
}
function makeMark() {
  loadBrandFont().then((ok) => {
    if (!ok || !MARK.canvas) return;
    const c = MARK.canvas;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 1024, 256);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = '800 170px mentrialogo';
    let wm = g.measureText('MENTRIA').width, wa = g.measureText('AI').width;
    if (wm + wa > 960) { g.font = '800 ' + Math.floor(170 * 960 / (wm + wa)) + 'px mentrialogo'; wm = g.measureText('MENTRIA').width; wa = g.measureText('AI').width; }
    const x0 = 512 - (wm + wa) / 2;
    g.fillStyle = '#fff';
    g.fillText('MENTRIA', x0, 134);
    g.fillStyle = '#99fe1a';
    g.fillText('AI', x0 + wm, 134);
    const t = MARK.tex.value;
    t.needsUpdate = true;
    MARK.on.value = 1;
    for (const fn of MARK.wait.splice(0)) { try { fn(t); } catch (_) {} }
  });
}
if (typeof document !== 'undefined') makeMark();
const PRINT_FILES = ['print1.webp', 'print2.webp', 'print3.webp'];
const SUIT_LOOK = { ember: 1, schwarzmoench: 0, jungfrau: 2, larch: 0, lutschine: 1, contour: 2, hex: 0, alpine: 2, woodland: 0, glacier: 1 };
let printBase = './textures/canopy/';
try { printBase = new URL('../textures/canopy/', import.meta.url).href; } catch (_) {}
const printCache = {};
function printTex(i, onReady) {
  const f = PRINT_FILES[i];
  if (!f || typeof document === 'undefined') return null;
  let t = printCache[f];
  if (!t) {
    t = new THREE.TextureLoader().load(printBase + f, () => { t.userData.ok = true; for (const fn of t.userData.wait) fn(t); t.userData.wait.length = 0; }, undefined, () => {});
    t.userData = { ok: false, wait: [] };
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    printCache[f] = t;
  }
  if (t.userData.ok) onReady(t); else t.userData.wait.push(onReady);
  return t;
}

let contourCache = null;
function contourTex() {
  if (contourCache) return contourCache;
  let url = './textures/suits/contour.png';
  try { url = new URL('../textures/suits/contour.png', import.meta.url).href; } catch (_) {}
  const t = typeof document === 'undefined' ? new THREE.Texture() : new THREE.TextureLoader().load(url, () => { t.userData.ok = true; for (const v of t.userData.wait) v.w = 1; t.userData.wait.length = 0; }, undefined, () => {});
  t.userData = { ok: false, wait: [] };
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
  t.anisotropy = 4;
  contourCache = t;
  return t;
}

export function setCanopyContour(tex) {
  const t = contourTex();
  if (!tex || !tex.image) return;
  t.image = tex.image;
  t.needsUpdate = true;
  t.userData.ok = true;
  for (const v of t.userData.wait) v.w = 1;
  t.userData.wait.length = 0;
}

export function createCanopyMesh(mats = {}) {
  const ghost = !!mats.ghost;
  const gm = ghost && mats.canopy ? mats.canopy : null;
  const opts = { ghost, ghostColor: gm && gm.color ? gm.color.getHex() : 0x9fd8ff, ghostOpacity: gm ? gm.opacity : 0.35, env: mats.env || null };
  const group = new THREE.Group();
  group.name = 'canopy';
  const S = makeShape();
  const uniforms = {
    uBeta: { value: S.beta }, uRibQ: { value: S.ribQ }, uCellQ: { value: S.cellQ },
    uS0: { value: S.s0 }, uS1: { value: S.s1 }, uS2: { value: S.s2 }, uS3: { value: S.s3 },
    uRot: { value: S.rot }, uO: { value: S.o },
    uG0: { value: S.g0 }, uG1: { value: S.g1 }, uG2: { value: S.g2 }, uGrid: { value: S.grid }, uGridTex: { value: S.gridTex },
    uPal: { value: PAL_DEFAULT.map((c) => new THREE.Color(c)) }, uPrint: { value: null }, uPrintOn: { value: 0 }, uMark: MARK.tex, uMarkOn: MARK.on,
    uLook: { value: new THREE.Vector4(0.42, 0, 1, 0) }, uContour: { value: null }
  };
  if (!ghost) {
    const ct = contourTex();
    uniforms.uContour.value = ct;
    if (ct.userData.ok) uniforms.uLook.value.w = 1;
    else ct.userData.wait.push(uniforms.uLook.value);
  }
  const cs = { group, S, uniforms, lineU: { uPx: { value: 900 }, uLineW: { value: 0.0028 } }, ghost, level: -1, throwRel: new THREE.Vector3(), throwOk: false, treeTop: null, treeRef: null };
  cs.state = { deploy: 1, spread: 1, inflate: 1, deflate: 0, crumple: 0, brakeL: 0, brakeR: 0, riser: 0, stall: 0, flutter: 1, time: 0, liftOff: 0, groundOn: false, groundK: 0, groundY: -0.4, psi: 0, tx: 0, tz: 0, sliderY: SLIDER_DOWN, tree: null, dl: null, mt: 0 };
  cs.fabricMat = fabricMaterial(cs, opts);
  cs.level = ghost ? 0 : 1;
  cs.mesh = new THREE.Mesh(buildFabricGeometry(cs.level), cs.fabricMat);
  cs.mesh.name = 'canopyFabric';
  if (!ghost) {
    cs.mesh.userData.heroMaterial = heroMaterial(cs);
    const warm = new THREE.Mesh(cs.mesh.geometry, cs.mesh.userData.heroMaterial);
    warm.name = 'canopyShadowWarm';
    warm.visible = false;
    warm.frustumCulled = false;
    warm.userData.heroMaterial = cs.mesh.userData.heroMaterial;
    group.add(warm);
    cs.warm = warm;
  }
  cs.geo = cs.mesh.geometry;
  group.add(cs.mesh);
  const rig = buildRig(opts);
  cs.rig = rig;
  cs.rigMesh = rig.mesh;
  cs.rigGeo = rig.geo;
  group.add(rig.mesh);
  cs.MAXSEG = 240;
  cs.linePos = new Float32Array(cs.MAXSEG * 6);
  cs.lineCol = new Float32Array(cs.MAXSEG * 6);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(cs.linePos, 3).setUsage(THREE.DynamicDrawUsage));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(cs.lineCol, 3).setUsage(THREE.DynamicDrawUsage));
  lineGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 12);
  cs.lineGeo = lineGeo;
  cs.lines = new THREE.LineSegments(lineGeo, lineMaterial(cs, opts));
  cs.lines.name = 'canopyLines';
  const lu = cs.lineU;
  const sz = new THREE.Vector2();
  cs.lines.onBeforeRender = (renderer, scene, camera) => {
    const rt = renderer.getRenderTarget();
    const h = rt ? rt.height : renderer.getDrawingBufferSize(sz).y;
    const fov = camera.isPerspectiveCamera ? camera.fov : 50;
    lu.uPx.value = h / (2 * Math.tan((fov * PI) / 360));
  };
  group.add(cs.lines);
  if (ghost) for (const m of [cs.mesh, rig.mesh, cs.lines]) m.renderOrder = 2;
  cs.attach = Array.from({ length: (NC + 1) * 4 }, () => new THREE.Vector3());
  cs.brakeAt = Array.from({ length: 6 }, () => new THREE.Vector3());
  cs.topCenter = new THREE.Vector3();
  cs.tmp = new THREE.Vector3();
  cs.qt = new THREE.Quaternion();
  cs.handles = { frontL: new THREE.Vector3(), frontR: new THREE.Vector3(), ringL: new THREE.Vector3(), ringR: new THREE.Vector3() };
  return cs;
}

function setLevel(cs, level) {
  if (cs.ghost) return;
  const l = Math.max(0, Math.min(2, level | 0));
  if (l === cs.level) return;
  const old = cs.mesh.geometry;
  cs.mesh.geometry = buildFabricGeometry(l);
  cs.geo = cs.mesh.geometry;
  if (cs.warm) cs.warm.geometry = cs.geo;
  cs.level = l;
  old.dispose();
  const ns = l > 0 ? 0.2 : 0;
  cs.fabricMat.normalScale.set(ns, ns);
  cs.uniforms.uLook.value.z = l > 0 ? 1 : 0;
}

export function setCanopyPalette(cs, colors) {
  if (!cs || !colors || cs.ghost) return;
  const pal = cs.uniforms.uPal.value;
  for (let i = 0; i < 4 && i < colors.length; i++) pal[i].set(colors[i]);
  const rp = cs.rigGeo.attributes.color;
  const P = cs.rig.parts, SL = cs.rig.SL;
  for (let i = 0; i < P.toggles.count; i++) rp.setXYZ(P.toggles.start + i, pal[0].r, pal[0].g, pal[0].b);
  for (let i = 0; i < P.slider.count; i++) {
    const corner = i === 0 || i === SL - 1 || i === SL * (SL - 1) || i === SL * SL - 1;
    if (!corner) rp.setXYZ(P.slider.start + i, pal[1].r, pal[1].g, pal[1].b);
  }
  for (let i = 0; i < P.bridle.count; i++) rp.setXYZ(P.bridle.start + i, BRIDLE_C.r * 0.7 + pal[1].r * 0.3, BRIDLE_C.g * 0.7 + pal[1].g * 0.3, BRIDLE_C.b * 0.7 + pal[1].b * 0.3);
  const PK = cs.rig.PT.kind;
  for (let i = 0; i < P.pc.count; i++) {
    const c = PK[i] === 2 ? null : pal[0];
    const k = PK[i] === 0 ? 0.78 : 1;
    if (c) rp.setXYZ(P.pc.start + i, c.r * k, c.g * k, c.b * k);
  }
  rp.needsUpdate = true;
}

export function setCanopyPrint(cs, print) {
  if (!cs || cs.ghost) return;
  const U = cs.uniforms;
  if (typeof print === 'number') {
    U.uLook.value.y = [1, 0, 2][print % 3];
    U.uPrintOn.value = 0;
    U.uPrint.value = null;
    cs.printWant = print;
    printTex(print, (t) => { if (cs.printWant === print) { U.uPrint.value = t; U.uPrintOn.value = 1; } });
    return;
  }
  cs.printWant = -1;
  U.uPrint.value = print || null;
  U.uPrintOn.value = print ? 1 : 0;
}

export function setCanopySuit(cs, suit) {
  if (!cs || !suit || cs.ghost) return;
  const p = suit.pal || {};
  let main = p.wing != null ? p.wing : p.accent != null ? p.accent : PAL_DEFAULT[0];
  const dark = p.trim != null ? p.trim : p.dark != null ? p.dark : 0x262b31;
  let light = p.stripe != null ? p.stripe : 0xeeebe4;
  let second = p.accent != null && p.accent !== main ? p.accent : p.wingB != null ? p.wingB : main;
  const lum = (h) => 0.2126 * ((h >> 16) & 255) + 0.7152 * ((h >> 8) & 255) + 0.0722 * (h & 255);
  if (lum(main) < 70 && p.accent != null) { second = main; main = p.accent; }
  if (Math.abs(lum(light) - lum(main)) < 40) light = lum(main) > 128 ? (p.helmet != null && lum(p.helmet) < 128 ? p.helmet : dark) : 0xeeebe4;
  setCanopyPalette(cs, [main, dark, light, second]);
  setCanopyPrint(cs, SUIT_LOOK[suit.id] != null ? SUIT_LOOK[suit.id] : 0);
}

function deployShape(cs, cst, p, t, quality) {
  const S = cs.S;
  const ground = cst.groundOn;
  const d = clamp01((p - DEPLOY.lineStretch) / (DEPLOY.inflated - DEPLOY.lineStretch));
  let squeeze = 1, packK = 0, crumple = 0, flag = 0, pop = 0, inflate = 1, deflate = 0, lift = 0, spread = 1;
  if (ground) {
    inflate = num(cst.inflate, 1);
    deflate = num(cst.deflate, 0);
    crumple = num(cst.crumple, 0);
    spread = num(cst.spread, 1);
    lift = num(cst.liftOff, 0);
    for (let j = 0; j < NC; j++) {
      const a = Math.abs(j - (NC - 1) / 2) / ((NC - 1) / 2);
      S.cellQ[j] = 1 - smooth(0, 1, (deflate - 0.3 * (1 - a)) / 0.7);
    }
  } else {
    const sd = Math.pow(smooth(0.22, 0.97, d), 1.5);
    const ysl = SLIDER_UP + (SLIDER_DOWN - SLIDER_UP) * sd;
    squeeze = Math.min(1, (SLIDER_W + 1.36 * (CAN.ra - ysl)) / SPAN);
    for (let j = 0; j < NC; j++) {
      const a = Math.abs(j - (NC - 1) / 2) / ((NC - 1) / 2);
      const delay = 0.05 + 0.5 * Math.pow(a, 1.2);
      S.cellQ[j] = p >= 1 ? 1 : smooth(delay, delay + 0.42, d);
    }
    packK = 1 - smooth(0, 0.16, d);
    crumple = 0.62 * (1 - smooth(0.0, 0.88, d));
    flag = 1 - smooth(0.35, 0.95, d);
    pop = Math.sin(PI * clamp01((p - DEPLOY.shock + 0.06) / 0.12));
    inflate = 0.97 + 0.03 * smooth(DEPLOY.inflated, 1, p);
    const stall = cst.stall || 0;
    if (stall > 0.01) { inflate *= 1 - 0.35 * stall; crumple += 0.22 * stall; flag = Math.max(flag, 0.55 * stall); for (let j = 0; j < NC; j++) S.cellQ[j] *= 1 - 0.4 * stall * Math.abs(j - (NC - 1) / 2) / ((NC - 1) / 2); }
    cst.sliderY = ysl;
  }
  const w0 = (2 * HALF) / NC;
  let total = 0;
  for (let j = 0; j < NC; j++) total += (0.3 + 0.7 * S.cellQ[j] * spread) * w0;
  const lim = squeeze * 2 * HALF;
  const ks = total > lim ? lim / total : 1;
  let acc = -(total * ks) / 2;
  for (let k = 0; k <= NC; k++) {
    S.beta[k] = acc;
    if (k < NC) acc += (0.3 + 0.7 * S.cellQ[k] * spread) * w0 * ks;
    S.ribQ[k] = k === 0 ? S.cellQ[0] : k === NC ? S.cellQ[NC - 1] : (S.cellQ[k - 1] + S.cellQ[k]) / 2;
  }
  S.s0.set(inflate, cst.brakeL || 0, cst.brakeR || 0, quality > 0 && !cs.ghost ? 1 : 0);
  S.s1.set(t, crumple, deflate, lift);
  S.s2.set(ground ? 0 : cst.riser || 0, 1, flag, pop);
  S.s3.set(packK, 0.06 + 0.94 * smooth(0, 0.16, d), ground && cst.tree ? cst.ty || 0 : 0, 0);
}

function syncGrid(cs, G) {
  const S = cs.S;
  if (!G || !G.h) { S.gridArr = null; S.gridRef = null; return; }
  if (S.gridRef === G) return;
  S.gridRef = G;
  S.gridArr = G.h;
  S.grid.set(G.n, G.d, G.ox, G.oz);
  if (S.gridTex.image.width !== G.n) {
    S.gridTex.dispose();
    const tex = new THREE.DataTexture(new Float32Array(G.n * G.n), G.n, G.n, THREE.RedFormat, THREE.FloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    S.gridTex = tex;
    cs.uniforms.uGridTex.value = tex;
  }
  S.gridTex.image.data.set(G.h);
  S.gridTex.needsUpdate = true;
  cs.treeRef = null;
}

function gridMaxNear(S, x, z, r) {
  const G = S.grid, h = S.gridArr;
  if (!h) return null;
  const n = G.x, d = G.y;
  const i0 = Math.max(0, Math.floor((x - r - G.z) / d)), i1 = Math.min(n - 1, Math.ceil((x + r - G.z) / d));
  const j0 = Math.max(0, Math.floor((z - r - G.w) / d)), j1 = Math.min(n - 1, Math.ceil((z + r - G.w) / d));
  let m = -Infinity;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (h[j * n + i] > m) m = h[j * n + i];
  return isFinite(m) ? m : null;
}

const _f = { qa: new THREE.Quaternion(), qb: new THREE.Quaternion(), X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 1, 0), Z: new THREE.Vector3(0, 0, 1), a: new THREE.Vector3(), b: new THREE.Vector3(), q: new THREE.Quaternion() };
const swingEnv = (x) => Math.exp(-3 * x) * Math.cos(4.2 * x) - Math.exp(-3) * Math.cos(4.2) * x;

export function canopySwing(cs, st, flyer, dt, p, qr) {
  const vel = flyer.vel || _f.a.set(0, 0, 0);
  const px = clamp01((p - DEPLOY.visible) / (1 - DEPLOY.visible));
  const swing = px <= 0 ? 0 : 1 - swingEnv(px);
  const flare = clamp01(num(flyer.flare, 0));
  let bL = num(flyer.toggleL, num(flyer.brakeL, NaN)), bR = num(flyer.toggleR, num(flyer.brakeR, NaN));
  if (!isFinite(bL) || !isFinite(bR)) { bL = Math.max(flare, clamp01(st.omega / 0.6)); bR = Math.max(flare, clamp01(-st.omega / 0.6)); }
  const kb = 1 - Math.exp(-dt * 6);
  st.brakeL += (clamp01(bL) - st.brakeL) * kb;
  st.brakeR += (clamp01(bR) - st.brakeR) * kb;
  const physSwing = typeof flyer.brakeL === 'number';
  let bankT;
  if (physSwing) bankT = -num(flyer.bank, 0);
  else { const hsp = Math.hypot(vel.x, vel.z); bankT = Math.max(-0.7, Math.min(0.7, Math.atan((hsp * st.omega) / 9.81))); }
  bankT *= Math.min(1, swing);
  st.turnBank += (bankT - st.turnBank) * (1 - Math.exp(-dt * (physSwing ? 12 : 2.5)));
  const theta0 = Math.atan2(st.wind.z, st.wind.y);
  const riser = clamp01(num(flyer.riser, 0));
  const thetaHang = -0.04 + (physSwing ? num(flyer.pitchBody, 0) * Math.min(1, swing) - 0.12 * riser : 0.13 * (st.brakeL + st.brakeR) * 0.5);
  const theta = px <= 0 ? theta0 : thetaHang + (theta0 - thetaHang) * swingEnv(px);
  qr.setFromAxisAngle(_f.Z, st.turnBank).multiply(_f.qa.setFromAxisAngle(_f.X, theta));
  st.canTheta = theta;
  if (cs && cs.state) {
    cs.state.riser += (riser - cs.state.riser) * (1 - Math.exp(-dt * 8));
    cs.state.stall += (clamp01(num(flyer.stall, 0)) - (cs.state.stall || 0)) * (1 - Math.exp(-dt * 5));
  }
  return swing;
}

export function canopyFlight(cs, p, brakeL, brakeR) {
  const cst = cs.state;
  cst.deploy = clamp01((p - DEPLOY.visible) / 0.5);
  cst.spread = 1;
  cst.inflate = 1;
  cst.deflate = 0;
  cst.crumple = 0;
  cst.brakeL = brakeL;
  cst.brakeR = brakeR;
  cst.liftOff = 0;
  cst.groundOn = false;
  cst.tree = null;
}

export function canopyGround(cs, g, qr) {
  const cst = cs.state, mt = num(g.mt, 0), tree = g.tree || null;
  const k = tree ? 0.82 * smooth(0.05, 1.4, mt) : smooth(0.12, 2.6, mt);
  const th0 = num(g.theta, -0.04);
  const psi = tree ? 0 : g.psi || 0;
  const surge = tree ? 0 : -0.16 * Math.sin(PI * clamp01(mt / 0.7)) * (1 - k);
  qr.setFromAxisAngle(_f.Y, psi * smooth(0, 0.6, k)).multiply(_f.qa.setFromAxisAngle(_f.Z, num(g.landBank, 0) * (1 - smooth(0, 0.5, k)))).multiply(_f.qb.setFromAxisAngle(_f.X, th0 + surge + (tree ? 0 : 1.25 * k)));
  cst.tree = tree;
  cst.dl = g.dl || null;
  cst.tx = 0;
  cst.tz = 0;
  cst.deploy = 1;
  cst.spread = tree ? 0.95 - 0.4 * smooth(0.1, 1.2, mt) : 0.95 - 0.4 * smooth(0.4, 2.4, mt);
  cst.inflate = 1 - (tree ? 0.6 : 0.72) * smooth(0.15, tree ? 1.1 : 1.8, mt);
  cst.deflate = (tree ? 0.7 : 1) * smooth(0.15, tree ? 1.3 : 2.2, mt);
  cst.crumple = (tree ? 0.55 : 0.5) * smooth(0.25, tree ? 1.3 : 2.2, mt);
  cst.liftOff = 0;
  cst.brakeL = 0.3 * (1 - k);
  cst.brakeR = 0.3 * (1 - k);
  cst.riser = 0;
  cst.groundOn = true;
  cst.groundK = k;
  cst.groundY = -0.4;
  cst.psi = psi;
  cst.mt = mt;
}

export function canopyAnchor(cs, ac, heading, pos) {
  ac.on = !!ac.on && cs.mesh.visible;
  const cst = cs.state;
  if (ac.on) {
    const bs = cs.geo.boundingSphere;
    ac.center.copy(bs.center).applyAxisAngle(_f.Y, heading);
    if (pos) ac.center.add(pos);
    ac.radius = bs.radius;
    const psi = cst.groundOn ? cst.psi || 0 : 0;
    ac.dir.set(Math.sin(psi), 0, Math.cos(psi)).applyAxisAngle(_f.Y, heading);
    ac.k = cst.groundOn ? cst.groundK : 0;
  } else ac.k = 0;
  return ac;
}

const _c = {
  O: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(), e: new THREE.Vector3(), f: new THREE.Vector3(), g: new THREE.Vector3(),
  risers: Array.from({ length: 4 }, () => new THREE.Vector3()), riserB: Array.from({ length: 4 }, () => new THREE.Vector3()),
  ring: Array.from({ length: 2 }, () => new THREE.Vector3()),
  slider: Array.from({ length: 4 }, () => new THREE.Vector3()), hands: [new THREE.Vector3(), new THREE.Vector3()],
  casc: [new THREE.Vector3(), new THREE.Vector3()], pcPos: new THREE.Vector3(), bagPos: new THREE.Vector3(), top: new THREE.Vector3(), trail: new THREE.Vector3(),
  side: new THREE.Vector3(), fwd: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), wind: new THREE.Vector3(), boc: new THREE.Vector3(), q: new THREE.Quaternion(), m: new THREE.Matrix4(),
  cAB: new THREE.Vector3(), cCD: new THREE.Vector3(), pcd: new THREE.Vector3(), throwP: new THREE.Vector3(), lat: new THREE.Vector3(), bri: Array.from({ length: 7 }, () => new THREE.Vector3()), zero: new THREE.Vector3()
};

const LS = { lp: null, lc: null, rp: null, n: 0, max: 0, S: null, O: null, col: new Float32Array(3) };
function lcol(r, g, b) { LS.col[0] = r; LS.col[1] = g; LS.col[2] = b; }
function seg(a, b) {
  if (LS.n >= LS.max) return;
  const o = LS.n * 6, lp = LS.lp, lc = LS.lc, c = LS.col;
  lp[o] = a.x; lp[o + 1] = a.y; lp[o + 2] = a.z; lp[o + 3] = b.x; lp[o + 4] = b.y; lp[o + 5] = b.z;
  lc[o] = lc[o + 3] = c[0]; lc[o + 1] = lc[o + 4] = c[1]; lc[o + 2] = lc[o + 5] = c[2];
  LS.n++;
}
function sagSeg(a, b, sag, nseg, onFloor) {
  const S = LS.S;
  _c.g.copy(a);
  for (let i = 1; i <= nseg; i++) {
    const u = i / nseg;
    _c.f.copy(_c.g);
    _c.g.copy(a).lerp(b, u);
    if (i < nseg) {
      _c.g.y -= sag * 4 * u * (1 - u);
      if (onFloor && S.gridArr) _c.g.y = Math.max(_c.g.y, floorAtS(S, _c.g.x, _c.g.z) + 0.03);
    }
    seg(_c.f, _c.g);
  }
}
function put(i, v) { const o = i * 3, rp = LS.rp; rp[o] = v.x; rp[o + 1] = v.y; rp[o + 2] = v.z; }
function hidePart(part) { for (let i = 0; i < part.count; i++) put(part.start + i, LS.O); }
function quad(s0, a, b, wv) {
  put(s0, _c.f.copy(a).sub(wv)); put(s0 + 1, _c.f.copy(a).add(wv)); put(s0 + 2, _c.f.copy(b).add(wv)); put(s0 + 3, _c.f.copy(b).sub(wv));
}
function rigNormals(geo) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index.array;
  N.fill(0);
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    N[a] += nx; N[a + 1] += ny; N[a + 2] += nz; N[b] += nx; N[b + 1] += ny; N[b + 2] += nz; N[c] += nx; N[c + 1] += ny; N[c + 2] += nz;
  }
  for (let k = 0; k < N.length; k += 3) {
    const l = Math.sqrt(N[k] * N[k] + N[k + 1] * N[k + 1] + N[k + 2] * N[k + 2]);
    if (l > 1e-12) { N[k] /= l; N[k + 1] /= l; N[k + 2] /= l; } else N[k + 1] = 1;
  }
  geo.attributes.normal.needsUpdate = true;
}

export function updateCanopyMesh(cs, ci) {
  const cst = cs.state, S = cs.S;
  const t = num(ci.t, 0), p = clamp01(num(ci.p, 1));
  const quality = cs.ghost ? 0 : Math.max(0, Math.min(2, ci.quality | 0));
  setLevel(cs, quality);
  cst.time = t;
  cst.flutter = quality > 0 && !cs.ghost ? 1 : 0;
  const O = _c.O.copy(ci.harness);
  const ground = !!cst.groundOn;
  const dl = ci.gridDl || cst.dl || _c.zero;
  let qr = ci.qr || cs.qt;
  if (ground) {
    syncGrid(cs, ci.grid);
    const tree = cst.tree;
    if (tree && S.gridArr) {
      if (cs.treeRef !== tree) { cs.treeRef = tree; cs.treeTop = gridMaxNear(S, tree.x, tree.z, 1.2); }
      const top = cs.treeTop != null ? cs.treeTop : num(tree.y, 6);
      _f.a.set(tree.x - dl.x - O.x, top - dl.y - O.y, tree.z - dl.z - O.z);
      _f.a.y = Math.max(_f.a.y, 2.2 * Math.hypot(_f.a.x, _f.a.z), 1.5);
      const da = _f.a.length();
      if (da > 0.5) {
        _f.a.divideScalar(da);
        _f.q.setFromUnitVectors(_f.Y, _f.a);
        qr = cs.qt.copy(qr).slerp(_f.q, smooth(0, 0.7, cst.groundK));
        _f.b.set(0, CAN.ra * 0.97, (0.5 - 0.36) * CAN.chord).applyQuaternion(_f.q);
        cst.tx = tree.x - dl.x - (O.x + _f.b.x);
        cst.tz = tree.z - dl.z - (O.z + _f.b.z);
        cst.ty = Math.max(0, Math.min(2.5, top - dl.y - (O.y + _f.b.y) + 0.4));
      }
    }
    S.g0.set(S.gridArr ? 1 : 0, cst.groundK, tree ? 0 : 2.4 * cst.groundK, quality >= 1 ? 0.025 : 0);
    S.g1.set(Math.sin(cst.psi || 0), Math.cos(cst.psi || 0), cst.tx || 0, cst.tz || 0);
    S.g2.set(dl.x, dl.y, dl.z, tree ? 0 : smooth(0.3, 1, cst.groundK));
  } else S.g0.set(0, 0, 0, 0);
  S.rot.setFromMatrix4(_c.m.makeRotationFromQuaternion(qr));
  S.o.copy(O);
  deployShape(cs, cst, ground ? 1 : p, t, quality);
  const showCanopy = ground || p >= DEPLOY.visible;
  cs.mesh.visible = showCanopy;
  const tmp = cs.tmp;
  if (showCanopy) {
    for (let k = 0; k <= NC; k++) for (let a = 0; a < 4; a++) {
      const end = k === 0 || k === NC;
      if (end) shapePoint(S, k, LINE_C[a], 3, 1, cs.attach[k * 4 + a]);
      else shapePoint(S, k, LINE_C[a], 1, 0, cs.attach[k * 4 + a]);
    }
    for (let i = 0; i < BRAKE_LIST.length; i++) shapePoint(S, BRAKE_LIST[i], 0.995, 1, 0, cs.brakeAt[i]);
    shapePoint(S, NC / 2, 0.38, 0, 0, cs.topCenter);
    const bs = cs.geo.boundingSphere;
    shapePoint(S, NC / 2, 0.45, 1, 0, bs.center);
    shapePoint(S, 0, 0.5, 1, 0, tmp);
    const r1 = tmp.distanceTo(bs.center);
    shapePoint(S, NC, 0.5, 1, 0, tmp);
    bs.radius = Math.max(r1, tmp.distanceTo(bs.center), 1.5) + 1.6;
    const bb = cs.geo.boundingBox || (cs.geo.boundingBox = new THREE.Box3());
    bb.min.copy(bs.center).subScalar(bs.radius);
    bb.max.copy(bs.center).addScalar(bs.radius);
  }
  const ext = ground ? 1 : smooth(DEPLOY.risersOut[0], DEPLOY.risersOut[1], p);
  const pull = cst.riser || 0;
  for (let i = 0; i < 4; i++) {
    _c.riserB[i].copy(ci.riserBot[i]);
    const front = i === 0 || i === 2;
    _c.risers[i].set(RISER_TOP[i][0], RISER_TOP[i][1] * ext - (front ? 0.13 * pull : 0), RISER_TOP[i][2]).applyQuaternion(qr).add(O);
  }
  for (let s = 0; s < 2; s++) _c.ring[s].copy(_c.riserB[s * 2 + 1]).lerp(_c.risers[s * 2 + 1], 0.72);
  cs.handles.frontL.copy(_c.riserB[0]).lerp(_c.risers[0], 0.8);
  cs.handles.frontR.copy(_c.riserB[2]).lerp(_c.risers[2], 0.8);
  cs.handles.ringL.copy(_c.ring[0]);
  cs.handles.ringR.copy(_c.ring[1]);
  _c.hands[0].copy(ci.hands[0]);
  _c.hands[1].copy(ci.hands[1]);
  const wind = _c.wind.copy(ci.wind || _c.up);
  const boc = _c.boc.copy(ci.boc);
  const sl = _c.slider;
  let ys;
  if (ground) ys = 0.66;
  else if (p < DEPLOY.visible) ys = 0;
  else ys = num(cst.sliderY, SLIDER_DOWN);
  LS.lp = cs.linePos; LS.lc = cs.lineCol; LS.n = 0; LS.max = cs.MAXSEG; LS.S = S;
  lcol(0.12, 0.125, 0.135);
  if (p < DEPLOY.letGo) { cs.throwRel.copy(_c.hands[1]).sub(O); cs.throwOk = true; }
  const throwTo = _c.throwP;
  if (cs.throwOk) throwTo.copy(O).add(cs.throwRel);
  else throwTo.copy(boc).addScaledVector(_c.side.set(1, 0, 0), 0.7);
  const pcScale0 = 0.22;
  let pcScale = pcScale0 + (1 - pcScale0) * smooth(DEPLOY.pcOpen[0] + 0.01, DEPLOY.pcOpen[1], p);
  let pcFlat = 1;
  const pcVis = ground || p >= DEPLOY.grab, bagVis = ground || p >= DEPLOY.bagOut[0];
  const pcDir = _c.pcd.copy(wind);
  const bagTo = _c.e.copy(O).addScaledVector(wind, CAN.ra + 0.25);
  if (!ground) {
    if (p < DEPLOY.letGo) {
      _c.pcPos.copy(_c.hands[1]);
    } else if (p < DEPLOY.bridle) {
      const u = smooth(DEPLOY.letGo, DEPLOY.bridle, p);
      _c.lat.copy(throwTo).sub(boc);
      _c.pcPos.copy(throwTo).lerp(_c.a.copy(boc).addScaledVector(wind, BRIDLE + 0.15), u * u * (1.6 - 0.6 * u));
      _c.pcPos.addScaledVector(_c.lat, 0.35 * Math.sin(PI * u) * (1 - u));
    } else if (p < DEPLOY.visible) {
      const u = smooth(DEPLOY.bagOut[0], DEPLOY.bagOut[1], p);
      const v = smooth(DEPLOY.bagOut[1], DEPLOY.visible, p);
      _c.bagPos.copy(boc).addScaledVector(wind, 0.06 + 0.3 * u);
      _c.bagPos.lerp(bagTo, v * v * (2 - v));
      _c.pcPos.copy(_c.bagPos).addScaledVector(wind, BRIDLE);
    }
  }
  if (showCanopy) {
    _c.top.copy(cs.topCenter);
    if (ground) {
      const k = cst.groundK;
      _c.trail.set(S.g1.x * (0.3 + k), 1 - k, S.g1.y * (0.3 + k)).normalize();
      _c.bagPos.copy(_c.top).addScaledVector(_c.trail, 0.4);
      _c.pcPos.copy(_c.top).addScaledVector(_c.trail, 2.5 - 1.1 * k);
      pcDir.copy(_c.trail).lerp(_c.up, smooth(0.3, 1, k)).normalize();
      if (S.gridArr) {
        _c.pcPos.y = Math.max(floorAtS(S, _c.pcPos.x, _c.pcPos.z) + 0.14, _c.pcPos.y - 1.6 * k * k);
        _c.bagPos.y = Math.max(floorAtS(S, _c.bagPos.x, _c.bagPos.z) + 0.09, _c.bagPos.y);
      }
      pcFlat = 1 - 0.82 * k;
    } else {
      const off = smooth(DEPLOY.bagOff[0], DEPLOY.bagOff[1], p);
      _c.trail.set(wind.x * 0.6, 0.45 + wind.y * 0.2, wind.z * 0.6 + 0.6).normalize().lerp(wind, 1 - off).normalize();
      const wob = quality > 0 ? 1 : 0;
      _c.side.set(1, 0, 0).applyQuaternion(qr);
      _c.bagPos.copy(_c.top).addScaledVector(_c.trail, 0.2 + 0.6 * off);
      if (off < 1) _c.bagPos.lerp(_c.a.copy(O).addScaledVector(wind, CAN.ra + 0.25), 1 - off);
      _c.pcPos.copy(_c.bagPos).addScaledVector(_c.trail, BRIDLE * (0.85 + 0.15 * off)).addScaledVector(_c.side, wob * 0.22 * Math.sin(t * 2.3) * off);
      pcDir.copy(_c.trail);
      pcFlat = 1 - 0.35 * smooth(DEPLOY.inflated, 0.8, p);
    }
    pcScale = 1;
  }
  if (!ground && p < DEPLOY.letGo) pcScale = pcScale0;
  if (!ground && p >= DEPLOY.bridle && p < DEPLOY.visible) pcScale = 1 + 0.04 * Math.sin(t * 7.1);
  LS.rp = cs.rigGeo.attributes.position.array;
  LS.O = O;
  const P = cs.rig.parts;
  if (pcVis) {
    _c.q.setFromUnitVectors(_c.up, pcDir.lengthSq() > 1e-6 ? pcDir.normalize() : _c.up);
    const wob = p >= DEPLOY.letGo && quality > 0 ? 0.12 * Math.sin(t * 6.3) * (ground ? 0.2 : p < 1 ? 1 : 0.6) : 0;
    const qw = _c.m.makeRotationAxis(_c.c.set(0, 0, 1), wob);
    const T = cs.rig.PT.p;
    for (let i = 0; i < P.pc.count; i++) {
      _c.a.set(T[i * 3] * pcScale, T[i * 3 + 1] * pcScale * pcFlat, T[i * 3 + 2] * pcScale).applyMatrix4(qw).applyQuaternion(_c.q).add(_c.pcPos);
      put(P.pc.start + i, _c.a);
    }
  } else hidePart(P.pc);
  if (bagVis) {
    _c.q.setFromUnitVectors(_c.up, _c.d.copy(_c.pcPos).sub(_c.bagPos).normalize());
    const corners = BAG_CORNERS;
    for (let i = 0; i < 8; i++) { _c.a.set(corners[i][0], corners[i][1], corners[i][2]).applyQuaternion(_c.q).add(_c.bagPos); put(P.bag.start + i, _c.a); }
  } else hidePart(P.bag);
  const bri = _c.bri;
  let briA = null, briB = null;
  if (!ground && p >= DEPLOY.letGo && p < DEPLOY.bridle) { briA = boc; briB = _c.pcPos; }
  else if (!ground && p >= DEPLOY.bridle && p < DEPLOY.visible) { briA = _c.bagPos; briB = _c.pcPos; }
  else if (showCanopy) { briA = _c.top; briB = _c.pcPos; }
  if (briA) {
    const L = briA.distanceTo(briB);
    const full = !ground && p < DEPLOY.bridle ? BRIDLE : showCanopy ? BRIDLE + 0.55 : BRIDLE;
    const slack = Math.max(0, 1 - L / full);
    _c.lat.set(1, 0, 0).applyQuaternion(qr);
    for (let i = 0; i < 7; i++) {
      const u = i / 6;
      bri[i].copy(briA).lerp(briB, u);
      const w = Math.sin(PI * u);
      bri[i].addScaledVector(_c.lat, slack * 0.5 * w * Math.sin(u * 7 + t * 9)).y -= slack * 0.4 * w;
      if (showCanopy && !ground && i > 0 && i < 6 && quality > 0) bri[i].addScaledVector(_c.lat, 0.05 * w * Math.sin(t * 5.1 + u * 4));
      if (ground && S.gridArr) bri[i].y = Math.max(bri[i].y, floorAtS(S, bri[i].x, bri[i].z) + 0.04);
    }
    _c.side.set(0.013, 0, 0).applyQuaternion(qr);
    _c.fwd.set(0, 0, 0.013).applyQuaternion(qr);
    for (let s = 0; s < 2; s++) {
      const wv = s === 0 ? _c.side : _c.fwd;
      for (let i = 0; i < 7; i++) {
        put(P.bridle.start + s * 14 + i * 2, _c.a.copy(bri[i]).sub(wv));
        put(P.bridle.start + s * 14 + i * 2 + 1, _c.a.copy(bri[i]).add(wv));
      }
    }
  } else hidePart(P.bridle);
  if (showCanopy) {
    const sdK = ground ? 0 : smooth(DEPLOY.inflated, DEPLOY.sliderDown[1], p);
    const flap = ground ? 0 : (1 - smooth(DEPLOY.shock, DEPLOY.sliderDown[1], p)) * 0.05;
    _c.e.set(0, 1, 0).applyQuaternion(qr);
    for (let i = 0; i < 4; i++) {
      const x = SLIDER_CORNERS[i][0], z = SLIDER_CORNERS[i][1];
      sl[i].set(x * (ground ? 0.5 : 1), ys + flap * Math.sin(t * 8 + i), z * (ground ? 0.5 : 1) + (ground ? 0.12 : 0)).applyQuaternion(qr).add(O);
      if (sdK > 0) sl[i].lerp(_c.a.copy(_c.risers[i]).addScaledVector(_c.e, 0.04), sdK);
    }
    if (ground && S.gridArr) {
      const kd = smooth(0.0, 0.4, cst.groundK);
      const gx = O.x + S.g1.x * 1.5, gz = O.z + S.g1.y * 1.5, gy = floorAtS(S, gx, gz) + 0.07;
      const cps = Math.cos(cst.psi || 0), sps = Math.sin(cst.psi || 0);
      for (let i = 0; i < 4; i++) { const x = GROUND_SLIDER[i][0], z = GROUND_SLIDER[i][1]; sl[i].lerp(_c.c.set(gx + x * cps + z * sps, gy + 0.02 * i, gz - x * sps + z * cps), kd); }
    }
    const SL = cs.rig.SL;
    _c.d.set(0, 0, 1).applyQuaternion(qr);
    const billow = ground ? 0 : 0.12 * (1 - sdK) + 0.1 * sdK;
    const back = ground ? 0 : 0.26 * sdK;
    const fq = quality > 0 ? 1 : 0;
    for (let i = 0; i < SL; i++) for (let j = 0; j < SL; j++) {
      const fx = i / (SL - 1), fz = j / (SL - 1);
      const b = Math.sin(PI * fx) * Math.sin(PI * fz);
      const bz = Math.sin(PI * fx) * (0.35 + 0.65 * fz);
      _c.a.copy(sl[0]).lerp(sl[2], fx);
      _c.b.copy(sl[1]).lerp(sl[3], fx);
      _c.a.lerp(_c.b, fz).addScaledVector(_c.e, b * billow + fq * b * (0.02 + 0.05 * sdK) * Math.sin(t * 9.3 + fx * 5 + fz * 3));
      _c.a.addScaledVector(_c.d, bz * back * (1 + fq * 0.18 * Math.sin(t * 7.1 + fx * 4)));
      put(P.slider.start + i * SL + j, _c.a);
    }
  } else hidePart(P.slider);
  if (!ground && p >= DEPLOY.letGo && p < DEPLOY.bridle) { lcol(0.17, 0.18, 0.2); }
  if (!ground && p >= DEPLOY.bagOut[0] && p < DEPLOY.visible) {
    const v = smooth(DEPLOY.bagOut[1], DEPLOY.visible, p);
    lcol(0.3, 0.28, 0.25);
    _c.lat.set(1, 0, 0).applyQuaternion(qr);
    for (let i = 0; i < 4; i++) {
      _c.a.copy(ext < 0.05 ? boc : _c.risers[i]);
      _c.b.copy(_c.bagPos).addScaledVector(_c.lat, i < 2 ? -0.05 : 0.05);
      sagSeg(_c.a, _c.b, (1 - v) * 0.35 * (0.8 + 0.2 * i), 3, false);
    }
  }
  if (showCanopy) {
    const att = _c.b;
    const groundLines = ground && cst.groundK > 0.05;
    for (let k = 0; k <= NC; k++) {
      const left = k < NC / 2;
      const riF = left ? 0 : 2, riR = left ? 1 : 3;
      const gF = sl[riF], gR = sl[riR];
      _c.cAB.copy(cs.attach[k * 4]).add(cs.attach[k * 4 + 1]).multiplyScalar(0.5).lerp(_c.risers[riF], 0.3);
      _c.cCD.copy(cs.attach[k * 4 + 2]).add(cs.attach[k * 4 + 3]).multiplyScalar(0.5).lerp(_c.risers[riR], 0.3);
      if (groundLines && S.gridArr) {
        _c.cAB.y = Math.max(floorAtS(S, _c.cAB.x, _c.cAB.z) + 0.05, _c.cAB.y - 0.6 * cst.groundK);
        _c.cCD.y = Math.max(floorAtS(S, _c.cCD.x, _c.cCD.z) + 0.05, _c.cCD.y - 0.6 * cst.groundK);
      }
      const wA = ys > 1.2 ? smooth(0, 0.6, (ys - 1.2) / 1.5) : 0;
      if (wA > 0) { _c.cAB.lerp(gF, wA); _c.cCD.lerp(gR, wA); }
      lcol(0.33, 0.31, 0.27);
      for (let a = 0; a < 4; a++) {
        att.copy(cs.attach[k * 4 + a]);
        if (groundLines) sagSeg(att, a < 2 ? _c.cAB : _c.cCD, 0.3 * cst.groundK, 2, true);
        else seg(att, a < 2 ? _c.cAB : _c.cCD);
      }
      lcol(0.2, 0.19, 0.17);
      for (let s = 0; s < 2; s++) {
        const cpt = s === 0 ? _c.cAB : _c.cCD;
        const g = s === 0 ? gF : gR, rk = s === 0 ? riF : riR;
        if (ys > 1.2 && wA < 1) seg(cpt, g);
        if (groundLines) sagSeg(cpt, _c.risers[rk], 0.25 * cst.groundK * cpt.distanceTo(_c.risers[rk]) * 0.3, 3, true);
        else if (k === 0 || k === NC || k === (NC >> 1) || k === (NC >> 1) + 1 || quality >= 1) seg(ys > 1.2 ? g : cpt, _c.risers[rk]);
      }
    }
    for (let s = 0; s < 2; s++) {
      const cas = _c.casc[s].set(0, 0, 0);
      for (let i = 0; i < 3; i++) cas.add(cs.brakeAt[s * 3 + i]);
      cas.multiplyScalar(1 / 3);
      const ri = s === 0 ? 1 : 3;
      cas.lerp(_c.risers[ri], ground ? 0.25 : 0.3);
      if (groundLines && S.gridArr) cas.y = Math.max(floorAtS(S, cas.x, cas.z) + 0.05, cas.y - 0.5 * cst.groundK);
      lcol(0.42, 0.24, 0.11);
      for (let i = 0; i < 3; i++) { if (groundLines) sagSeg(cs.brakeAt[s * 3 + i], cas, 0.3 * cst.groundK, 2, true); else seg(cs.brakeAt[s * 3 + i], cas); }
      const hold = !ground && p > DEPLOY.toggles[1] - 0.02;
      if (ys > 1.2) { seg(cas, sl[ri]); seg(sl[ri], _c.ring[s]); }
      else if (groundLines) sagSeg(cas, _c.ring[s], 0.25 * cst.groundK, 3, true);
      else seg(cas, _c.ring[s]);
      if (hold) seg(_c.ring[s], _c.hands[s]);
    }
  }
  cs.lineGeo.setDrawRange(0, LS.n * 2);
  cs.lineGeo.attributes.position.needsUpdate = true;
  cs.lineGeo.attributes.color.needsUpdate = true;
  cs.lineGeo.boundingSphere.center.copy(O).lerp(showCanopy ? cs.geo.boundingSphere.center : _c.pcPos, 0.5);
  cs.lineGeo.boundingSphere.radius = 9;
  _c.side.set(0.0125, 0, 0).applyQuaternion(qr);
  _c.fwd.set(0, 0, 0.0035).applyQuaternion(qr);
  for (let i = 0; i < 4; i++) {
    if (ext <= 0.001) { for (let k = 0; k < 8; k++) put(P.risers.start + i * 8 + k, O); continue; }
    quad(P.risers.start + i * 8, _c.riserB[i], _c.risers[i], _c.side);
    quad(P.risers.start + i * 8 + 4, _c.riserB[i], _c.risers[i], _c.fwd);
  }
  const hold = !ground && p > DEPLOY.toggles[1] - 0.02;
  for (let s = 0; s < 2; s++) {
    const h = hold ? _c.hands[s] : _c.ring[s];
    _c.a.copy(h).addScaledVector(_c.up, -0.055);
    _c.b.copy(h).addScaledVector(_c.up, 0.055);
    const ts = P.toggles.start + s * 8;
    _c.e.set(0.016, 0, 0).applyQuaternion(qr);
    put(ts, _c.f.copy(_c.a).sub(_c.e)); put(ts + 1, _c.f.copy(_c.a).add(_c.e)); put(ts + 2, _c.f.copy(_c.b).add(_c.e)); put(ts + 3, _c.f.copy(_c.b).sub(_c.e));
    _c.e.set(0, 0, 0.016).applyQuaternion(qr);
    put(ts + 4, _c.f.copy(_c.a).sub(_c.e)); put(ts + 5, _c.f.copy(_c.a).add(_c.e)); put(ts + 6, _c.f.copy(_c.b).add(_c.e)); put(ts + 7, _c.f.copy(_c.b).sub(_c.e));
  }
  if (!ground && p < DEPLOY.risersOut[0]) hidePart(P.toggles);
  cs.rigGeo.attributes.position.needsUpdate = true;
  rigNormals(cs.rigGeo);
  cs.rigGeo.boundingSphere.center.copy(O).lerp(showCanopy ? cs.geo.boundingSphere.center : _c.pcPos, 0.5);
  cs.rigGeo.boundingSphere.radius = 9;
  const rb = cs.rigGeo.boundingBox || (cs.rigGeo.boundingBox = new THREE.Box3());
  rb.min.copy(cs.rigGeo.boundingSphere.center).subScalar(9);
  rb.max.copy(cs.rigGeo.boundingSphere.center).addScalar(9);
}

export function disposeCanopyMesh(cs) {
  if (!cs) return;
  cs.mesh.geometry.dispose();
  cs.fabricMat.dispose();
  if (cs.mesh.userData.heroMaterial) cs.mesh.userData.heroMaterial.dispose();
  cs.rigGeo.dispose();
  cs.rigMesh.material.dispose();
  cs.lineGeo.dispose();
  cs.lines.material.dispose();
  cs.S.gridTex.dispose();
}
