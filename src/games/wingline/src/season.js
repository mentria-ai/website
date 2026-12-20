import * as THREE from 'three';

export const SEASONS = ['summer', 'autumn', 'winter', 'spring'];

export const SEASON_LABELS = { summer: 'Summer', autumn: 'Autumn', winter: 'Winter', spring: 'Spring' };

const SCALAR_KEYS = ['snowLine', 'snowAmount', 'snowSoft', 'autumn', 'green', 'wetness', 'frost', 'waterFlow', 'snowAspect', 'snowSlope', 'bare', 'flowers', 'haze'];

const BASE = {
  summer: {
    label: 'Summer',
    month: 'late July',
    snowLine: 3100, snowAmount: 0, snowSoft: 220, snowAspect: 250, snowSlope: 42,
    autumn: 0, green: 0.75, wetness: 0.15, frost: 0, waterFlow: 0.7,
    bare: 0, flowers: 0.7, haze: 1,
    sunTint: [1, 1, 1], skyPreset: 0,
    sky: { cumulus: 0.22, cloudBase: 3000, cirrus: 0.1, inversionTop: 0, spindrift: 0 },
    post: { exposure: 1, saturation: 1, contrast: 1, warmth: 0 },
    life: { cows: 1, cowMaxAlt: 2000, paragliders: 4, choughs: 1, eagle: 1, smoke: 0 },
    vfx: { pollen: 0.5, seeds: 0.4, leaves: 0, snowfall: 0, spindrift: 0, diamondDust: 0, sprucePollen: 0 },
    water: { staubbachLip: 6, sprayWidth: 45, threadFalls: 3, ice: 0, river: '#9bb8b2' },
    trees: { snowLoad: 0, broadleafMix: [0, 0, 0, 1], bareCrown: 0 },
    buildings: { roofSnow: 0, smoke: 0, geraniums: 1 },
    audio: { birds: 1, cowbells: 1, insects: 0.6, wind: 0.5, stream: 0.7, snowCrunch: 0 }
  },
  autumn: {
    label: 'Autumn',
    month: 'late October',
    snowLine: 2350, snowAmount: 0.6, snowSoft: 260, snowAspect: 300, snowSlope: 42,
    autumn: 1, green: 0.3, wetness: 0.3, frost: 0.25, waterFlow: 0.35,
    bare: 0.25, flowers: 0, haze: 1.33,
    sunTint: [1.04, 0.958, 0.864], skyPreset: 1,
    sky: { cumulus: 0.06, cloudBase: 3200, cirrus: 0.35, inversionTop: 1030, spindrift: 0 },
    post: { exposure: 1, saturation: 1.06, contrast: 1.03, warmth: 0.04 },
    life: { cows: 0.6, cowMaxAlt: 1500, paragliders: 3, choughs: 1, eagle: 1, smoke: 4 },
    vfx: { pollen: 0, seeds: 0.1, leaves: 1, snowfall: 0, spindrift: 0.2, diamondDust: 0, sprucePollen: 0 },
    water: { staubbachLip: 2.5, sprayWidth: 18, threadFalls: 1, ice: 0, river: '#4f7e83' },
    trees: { snowLoad: 0.15, broadleafMix: [0.4, 0.3, 0.15, 0.15], bareCrown: 0.25 },
    buildings: { roofSnow: 0, smoke: 4, geraniums: 0.3 },
    audio: { birds: 0.4, cowbells: 0.5, insects: 0, wind: 0.6, stream: 0.35, snowCrunch: 0 }
  },
  winter: {
    label: 'Winter',
    month: 'late February',
    snowLine: 560, snowAmount: 1, snowSoft: 140, snowAspect: 160, snowSlope: 47,
    autumn: 0.45, green: 0.08, wetness: 0.05, frost: 1, waterFlow: 0.15,
    bare: 1, flowers: 0, haze: 0.56,
    sunTint: [1.0, 1.01, 1.057], skyPreset: 2,
    sky: { cumulus: 0.02, cloudBase: 3000, cirrus: 0.15, inversionTop: 0, spindrift: 1 },
    post: { exposure: 1.25, saturation: 0.96, contrast: 1, warmth: 0 },
    life: { cows: 0, cowMaxAlt: 0, paragliders: 2, choughs: 1, eagle: 0.5, smoke: 15 },
    vfx: { pollen: 0, seeds: 0, leaves: 0, snowfall: 0, spindrift: 1, diamondDust: 0.3, sprucePollen: 0 },
    water: { staubbachLip: 1.5, sprayWidth: 8, threadFalls: 0, ice: 1, river: '#24384a' },
    trees: { snowLoad: 1, broadleafMix: [0, 0, 0, 0], bareCrown: 1 },
    buildings: { roofSnow: 0.4, smoke: 15, geraniums: 0 },
    audio: { birds: 0.15, cowbells: 0, insects: 0, wind: 0.7, stream: 0.15, snowCrunch: 1 }
  },
  spring: {
    label: 'Spring',
    month: 'late May',
    snowLine: 1800, snowAmount: 0.9, snowSoft: 320, snowAspect: 380, snowSlope: 40,
    autumn: 0, green: 1, wetness: 0.65, frost: 0.05, waterFlow: 1,
    bare: 0, flowers: 1, haze: 0.89,
    sunTint: [1.0, 1.02, 1.045], skyPreset: 3,
    sky: { cumulus: 0.38, cloudBase: 2800, cirrus: 0.1, inversionTop: 0, spindrift: 0 },
    post: { exposure: 1, saturation: 1.05, contrast: 1, warmth: 0 },
    life: { cows: 0.5, cowMaxAlt: 1000, paragliders: 3, choughs: 1, eagle: 1, smoke: 2 },
    vfx: { pollen: 0.3, seeds: 0.8, leaves: 0, snowfall: 0, spindrift: 0, diamondDust: 0, sprucePollen: 0.6 },
    water: { staubbachLip: 12, sprayWidth: 80, threadFalls: 8, ice: 0, river: '#99978a' },
    trees: { snowLoad: 0, broadleafMix: [0, 0, 0, 1], bareCrown: 0 },
    buildings: { roofSnow: 0, smoke: 2, geraniums: 0.6 },
    audio: { birds: 1, cowbells: 0.6, insects: 0.3, wind: 0.5, stream: 1, snowCrunch: 0 }
  }
};

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

export const SEASON_PARAMS = deepFreeze(JSON.parse(JSON.stringify(BASE)));

export function paramsFor(name) {
  return SEASON_PARAMS[SEASONS.includes(name) ? name : 'summer'];
}

function seasonFromUrl() {
  try {
    if (typeof location === 'undefined') return null;
    const s = new URLSearchParams(location.search).get('season');
    return s && SEASONS.includes(s) ? s : null;
  } catch (_) {
    return null;
  }
}

function flatten(name) {
  const p = paramsFor(name);
  const v = {};
  for (const k of SCALAR_KEYS) v[k] = p[k];
  v.tr = p.sunTint[0];
  v.tg = p.sunTint[1];
  v.tb = p.sunTint[2];
  const i = SEASONS.indexOf(name);
  v.w0 = i === 0 ? 1 : 0;
  v.w1 = i === 1 ? 1 : 0;
  v.w2 = i === 2 ? 1 : 0;
  v.w3 = i === 3 ? 1 : 0;
  v.sky = p.skyPreset;
  return v;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const ease = (t) => t * t * (3 - 2 * t);

function makeUniforms() {
  const u = {};
  for (const k of SCALAR_KEYS) u[k] = { value: 0 };
  u.sunTint = { value: new THREE.Color(1, 1, 1) };
  u.skyPreset = { value: 0 };
  u.weights = { value: new THREE.Vector4(1, 0, 0, 0) };
  return u;
}

function writeValues(u, v) {
  for (const k of SCALAR_KEYS) u[k].value = v[k];
  u.sunTint.value.setRGB(v.tr, v.tg, v.tb, THREE.LinearSRGBColorSpace);
  u.weights.value.set(v.w0, v.w1, v.w2, v.w3);
  u.skyPreset.value = v.sky;
}

export function ensureSeasonUniforms(env) {
  const target = env || {};
  if (!target.season) {
    target.season = makeUniforms();
    writeValues(target.season, flatten('summer'));
  } else {
    const fresh = makeUniforms();
    const v = flatten('summer');
    writeValues(fresh, v);
    for (const k of Object.keys(fresh)) if (!target.season[k]) target.season[k] = fresh[k];
  }
  return target.season;
}

const GLSL_NAMES = {
  snowLine: 'seasonSnowLine', snowAmount: 'seasonSnowAmount', snowSoft: 'seasonSnowSoft', snowAspect: 'seasonSnowAspect', snowSlope: 'seasonSnowSlope',
  autumn: 'seasonAutumn', green: 'seasonGreen', wetness: 'seasonWetness', frost: 'seasonFrost', waterFlow: 'seasonWaterFlow',
  bare: 'seasonBare', flowers: 'seasonFlowers', haze: 'seasonHaze', sunTint: 'seasonSunTint', skyPreset: 'seasonSkyPreset', weights: 'seasonWeights'
};

export function seasonUniforms(env) {
  const u = ensureSeasonUniforms(env);
  const out = {};
  for (const [k, g] of Object.entries(GLSL_NAMES)) out[g] = u[k];
  return out;
}

export const SEASON_GLSL = `
uniform float seasonSnowLine;
uniform float seasonSnowAmount;
uniform float seasonSnowSoft;
uniform float seasonSnowAspect;
uniform float seasonSnowSlope;
uniform float seasonAutumn;
uniform float seasonGreen;
uniform float seasonWetness;
uniform float seasonFrost;
uniform float seasonWaterFlow;
uniform float seasonBare;
uniform float seasonFlowers;
uniform float seasonHaze;
uniform vec3 seasonSunTint;
uniform int seasonSkyPreset;
uniform vec4 seasonWeights;
float seasonLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 seasonRecolor(vec3 c, vec3 t) {
  return t * clamp(seasonLum(c) / max(seasonLum(t), 1e-4), 0.5, 1.5);
}
float seasonSnow(vec3 wp, vec3 n, float sunVis, float jitter) {
  float he = wp.y - seasonSnowAspect * n.z + (1.0 - clamp(sunVis, 0.0, 1.0)) * seasonSnowAspect * 0.5 + jitter * seasonSnowSoft;
  float alt = smoothstep(seasonSnowLine - seasonSnowSoft, seasonSnowLine + seasonSnowSoft, he);
  float c0 = cos(radians(seasonSnowSlope + 8.0));
  float c1 = cos(radians(seasonSnowSlope - 8.0));
  return seasonSnowAmount * alt * smoothstep(c0, c1, n.y);
}
float seasonSnowCover(vec3 wp, vec3 n, float jitter) {
  return seasonSnow(wp, n, 1.0, jitter);
}
vec3 seasonSatClamp(vec3 c, float m) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float s = (mx - mn) / max(mx, 1e-4);
  float l = seasonLum(c);
  return s > m ? vec3(l) + (c - vec3(l)) * (m / s) : c;
}
vec3 seasonGrass(vec3 c, float h, float rnd) {
  float hi = smoothstep(1300.0, 1700.0, h + (rnd - 0.5) * 240.0);
  vec3 alp = mix(vec3(0.298, 0.262, 0.116), vec3(0.483, 0.354, 0.159), smoothstep(0.3, 0.65, rnd));
  alp = mix(alp, vec3(0.283, 0.110, 0.060), 0.5 * smoothstep(0.72, 0.92, rnd) * smoothstep(1750.0, 1950.0, h));
  vec3 aut = mix(vec3(0.220, 0.204, 0.101), alp, hi);
  aut = mix(aut, vec3(0.294, 0.224, 0.112), clamp(seasonFrost, 0.0, 1.0) * step(0.5, seasonFrost));
  float fresh = clamp((seasonGreen - 0.75) * 4.0, 0.0, 1.0);
  float thaw = seasonSnowAmount * (1.0 - seasonAutumn) * smoothstep(seasonSnowLine - 0.75 * seasonSnowSoft, seasonSnowLine - 0.05 * seasonSnowSoft, h + (rnd - 0.5) * seasonSnowSoft);
  float a = clamp(seasonAutumn, 0.0, 1.0) * 0.85;
  vec3 o = mix(c, seasonRecolor(c, aut), a);
  o = mix(o, seasonRecolor(c, vec3(0.237, 0.300, 0.090)), fresh * 0.8);
  o = mix(o, seasonRecolor(c, vec3(0.295, 0.233, 0.123)), thaw * 0.75);
  o = mix(o, vec3(0.578, 0.644, 0.730) * seasonLum(o) * 2.2, seasonFrost * 0.12);
  float k = clamp(max(max(a, fresh), max(thaw, seasonFrost)), 0.0, 1.0);
  return mix(c, seasonSatClamp(o, 0.75), k);
}
vec3 seasonBroadleaf(vec3 c, float rnd) {
  vec3 a = rnd < 0.4 ? vec3(0.658, 0.413, 0.038) : rnd < 0.7 ? vec3(0.515, 0.171, 0.032) : rnd < 0.85 ? vec3(0.305, 0.070, 0.026) : vec3(0.156, 0.188, 0.045);
  float fresh = clamp((seasonGreen - 0.75) * 4.0, 0.0, 1.0);
  vec3 o = mix(c, seasonRecolor(c, a), clamp(seasonAutumn, 0.0, 1.0) * (1.0 - seasonBare));
  o = mix(o, seasonRecolor(c, vec3(0.376, 0.546, 0.091)), fresh * 0.35);
  return mix(o, vec3(0.141, 0.107, 0.080), seasonBare);
}
vec3 seasonLarch(vec3 c, float rnd) {
  vec3 g = mix(vec3(0.694, 0.402, 0.048), vec3(0.658, 0.330, 0.040), rnd);
  float fresh = clamp((seasonGreen - 0.75) * 4.0, 0.0, 1.0);
  vec3 o = mix(c, seasonRecolor(c, g), clamp(seasonAutumn, 0.0, 1.0) * (1.0 - seasonBare));
  o = mix(o, seasonRecolor(c, vec3(0.305, 0.515, 0.080)), fresh * 0.35);
  return mix(o, vec3(0.141, 0.107, 0.080), seasonBare);
}
vec3 seasonLitter(vec3 ground, float near, float rnd) {
  vec3 leaf = rnd < 0.45 ? vec3(0.560, 0.330, 0.050) : rnd < 0.8 ? vec3(0.420, 0.160, 0.040) : vec3(0.250, 0.120, 0.045);
  float k = clamp(near, 0.0, 1.0) * clamp(seasonAutumn, 0.0, 1.0) * (1.0 - 0.6 * clamp(seasonSnowAmount, 0.0, 1.0) * step(0.5, seasonFrost)) * 0.65;
  return mix(ground, seasonRecolor(ground, leaf), k);
}
vec3 seasonSnowAlbedo(float rnd) {
  vec3 fresh = vec3(0.86, 0.88, 0.92);
  vec3 old = vec3(0.70, 0.70, 0.69);
  return mix(fresh, old, clamp(seasonWeights.w, 0.0, 1.0) * 0.75) * (0.95 + 0.1 * rnd);
}
vec3 seasonSnowColor(float sunVis, vec3 skyAmb) {
  return mix(skyAmb * vec3(0.78, 0.9, 1.12), vec3(0.92, 0.93, 0.95), clamp(sunVis, 0.0, 1.0));
}
`;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function seasonSnowAt(u, y, nx = 0, ny = 1, nz = 0, sunVis = 1, jitter = 0) {
  const s = u || {};
  const v = (k, d) => (s[k] && typeof s[k].value === 'number' ? s[k].value : d);
  const amount = v('snowAmount', 0);
  if (amount <= 0) return 0;
  const line = v('snowLine', 3100), soft = Math.max(1, v('snowSoft', 220)), aspect = v('snowAspect', 250), slope = v('snowSlope', 42);
  const he = y - aspect * nz + (1 - Math.min(1, Math.max(0, sunVis))) * aspect * 0.5 + jitter * soft;
  const alt = smooth(line - soft, line + soft, he);
  const c0 = Math.cos(((slope + 8) * Math.PI) / 180), c1 = Math.cos(((slope - 8) * Math.PI) / 180);
  return amount * alt * smooth(c0, c1, ny);
}

export function createSeason(env, opts = {}) {
  const u = ensureSeasonUniforms(env);
  const start = [opts.initial, seasonFromUrl(), 'summer'].find((s) => SEASONS.includes(s));
  let current = start;
  let tr = null;
  let raf = 0;
  let pending = Promise.resolve();
  const listeners = new Set();

  function write(v) { writeValues(u, v); }

  function read() {
    const v = {};
    for (const k of SCALAR_KEYS) v[k] = u[k].value;
    const c = u.sunTint.value;
    v.tr = c.r; v.tg = c.g; v.tb = c.b;
    const w = u.weights.value;
    v.w0 = w.x; v.w1 = w.y; v.w2 = w.z; v.w3 = w.w;
    v.sky = u.skyPreset.value;
    return v;
  }

  function advance(t) {
    if (!tr) return;
    const k = Math.min(1, Math.max(0, (t - tr.t0) / tr.dur));
    const e = ease(k);
    const v = {};
    for (const key of Object.keys(tr.b)) v[key] = tr.a[key] + (tr.b[key] - tr.a[key]) * e;
    v.sky = k < 0.5 ? tr.a.sky : tr.b.sky;
    write(v);
    tr.k = k;
    if (k >= 1) {
      write(tr.b);
      tr = null;
    }
  }

  function loop() {
    advance(now());
    raf = tr && typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame(loop) : 0;
  }

  function set(name, o = {}) {
    if (!SEASONS.includes(name)) return false;
    const dur = Math.max(0, Number(o.duration) || 0);
    if (name === current && !tr) return false;
    const prev = current;
    current = name;
    const target = flatten(name);
    if (dur <= 0) {
      tr = null;
      write(target);
    } else {
      tr = { a: read(), b: target, t0: now(), dur: dur * 1000, k: 0 };
      if (!raf && typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(loop);
    }
    if (prev !== name) {
      const info = { params: paramsFor(name), duration: dur };
      const waits = [];
      for (const fn of [...listeners]) {
        try {
          const r = fn(name, prev, info);
          if (r && typeof r.then === 'function') waits.push(r.catch((err) => console.error(err)));
        } catch (err) { console.error(err); }
      }
      pending = waits.length ? Promise.all(waits).then(() => {}) : Promise.resolve();
    }
    return true;
  }

  function ready(timeoutMs = 4000) {
    const p = pending;
    return Promise.race([p, new Promise((r) => setTimeout(r, timeoutMs))]).then(() => current);
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  write(flatten(current));

  return {
    get name() { return current; },
    get params() { return paramsFor(current); },
    get blend() { return tr ? tr.k : 1; },
    get transitioning() { return !!tr; },
    uniforms: u,
    set,
    next(o) { return set(SEASONS[(SEASONS.indexOf(current) + 1) % SEASONS.length], o); },
    snowAt(y, nx, ny, nz, sunVis, jitter) { return seasonSnowAt(u, y, nx, ny, nz, sunVis, jitter); },
    onChange,
    ready,
    update() { advance(now()); },
    setQuality() {},
    dispose() {
      if (raf && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(raf);
      raf = 0;
      tr = null;
      listeners.clear();
    }
  };
}
