import { SEASON_PARAMS } from '../season.js';

export const SEASON_ORDER = ['summer', 'autumn', 'winter', 'spring'];

export const GRADES = {
  summer: { exposure: 1, saturation: 1, contrast: 1, warmth: 0, greenShift: 0.04, hueSat: [0.08, 0.12, 0.04], shadowTint: [1, 1, 1], highTint: [1.015, 1.0, 0.98] },
  autumn: { exposure: 1, saturation: 1.06, contrast: 1.03, warmth: 0.04, greenShift: 0.16, hueSat: [-0.06, 0.08, 0.12], shadowTint: [1, 0.995, 0.98], highTint: [1.02, 1.0, 0.95] },
  winter: { exposure: 0.86, saturation: 0.96, contrast: 1, warmth: 0, greenShift: -0.03, hueSat: [-0.12, 0.14, -0.04], shadowTint: [0.99, 0.995, 1.02], highTint: [1, 1, 1] },
  spring: { exposure: 1, saturation: 1.05, contrast: 1, warmth: 0, greenShift: 0.05, hueSat: [0.12, 0.08, 0.04], shadowTint: [1, 1, 1], highTint: [1.01, 1.01, 0.985] }
};

const SCALARS = ['exposure', 'saturation', 'contrast', 'warmth', 'greenShift'];
const VECS = ['hueSat', 'shadowTint', 'highTint'];

function presetFor(name) {
  const base = GRADES[name];
  const sp = SEASON_PARAMS && SEASON_PARAMS[name] && SEASON_PARAMS[name].post;
  const p = JSON.parse(JSON.stringify(base));
  if (sp) for (const k of ['exposure', 'saturation', 'contrast', 'warmth']) if (Number.isFinite(sp[k])) p[k] = sp[k];
  return p;
}

export function createGrade() {
  const presets = {};
  for (const k of SEASON_ORDER) presets[k] = presetFor(k);
  const out = { exposure: 1, saturation: 1, contrast: 1, warmth: 0, greenShift: 0, hueSat: [0, 0, 0], shadowTint: [1, 1, 1], highTint: [1, 1, 1], wb: [1, 1, 1] };
  const w = [1, 0, 0, 0];

  function weightsFrom(env, forced) {
    w[0] = w[1] = w[2] = w[3] = 0;
    if (forced && SEASON_ORDER.includes(forced)) { w[SEASON_ORDER.indexOf(forced)] = 1; return w; }
    const v = env && env.season && env.season.weights && env.season.weights.value;
    if (v && Number.isFinite(v.x)) { w[0] = Math.max(0, v.x); w[1] = Math.max(0, v.y); w[2] = Math.max(0, v.z); w[3] = Math.max(0, v.w); }
    const sum = w[0] + w[1] + w[2] + w[3];
    if (!(sum > 1e-4)) { w[0] = 1; return w; }
    for (let i = 0; i < 4; i++) w[i] /= sum;
    return w;
  }

  function update(env, forced) {
    weightsFrom(env, forced);
    for (const k of SCALARS) {
      let v = 0;
      for (let i = 0; i < 4; i++) if (w[i]) v += presets[SEASON_ORDER[i]][k] * w[i];
      out[k] = v;
    }
    for (const k of VECS) {
      const o = out[k];
      o[0] = o[1] = o[2] = 0;
      for (let i = 0; i < 4; i++) {
        if (!w[i]) continue;
        const p = presets[SEASON_ORDER[i]][k];
        o[0] += p[0] * w[i]; o[1] += p[1] * w[i]; o[2] += p[2] * w[i];
      }
    }
    out.wb[0] = 1 + out.warmth;
    out.wb[1] = 1;
    out.wb[2] = 1 - out.warmth;
    return out;
  }

  function refresh() { for (const k of SEASON_ORDER) presets[k] = presetFor(k); }

  return { presets, out, weights: w, update, refresh };
}
