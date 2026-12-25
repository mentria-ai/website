export const TIER_CONFIG = [
  { name: 'Low', dpr: 1.25, msaa: 0, post: false, ao: false, levels: 0, bloom: 0, sharp: 0, threshold: 2.4, shadow: 2048, block: 0, aniso: 2, mirror: 0.45 },
  { name: 'Medium', dpr: 1.25, msaa: 4, post: true, ao: false, levels: 4, bloom: 0.5, sharp: 0.25, threshold: 2.4, shadow: 3072, block: 1024, aniso: 8, mirror: 0.4 },
  { name: 'High', dpr: 1.5, msaa: 4, post: true, ao: true, levels: 5, bloom: 0.5, sharp: 0.3, threshold: 2.4, shadow: 4096, block: 1536, aniso: 16, mirror: 0.5 }
];

const RULES = [
  [/swiftshader|llvmpipe|softpipe|software|microsoft basic render/i, 'software', 0, 1],
  [/mali|adreno|powervr|sgx|videocore|immortalis|xclipse/i, 'phone or tablet', 0, 1],
  [/apple m\d+ (pro|max|ultra)/i, 'fast Mac', 1, 1],
  [/apple m\d+/i, 'Mac', 1, 1],
  [/apple gpu|apple a\d/i, 'Apple', 1, 0.875],
  [/rtx ?[2-9]\d{3}|rtx ?a\d|geforce rtx|radeon rx ?[5-9]\d{3}|radeon pro w|arc\(tm\) [ab]\d|arc [ab]\d/i, 'graphics card', 2, 1],
  [/gtx ?(9[5-9]0|10[5-8]0|16[5-6]0)|quadro (p|t|rtx)|radeon rx ?(4[6-9]0|5[5-7]0)|radeon pro [45]\d{2}/i, 'older graphics card', 1, 1],
  [/intel|iris|uhd|hd graphics|radeon|vega|geforce/i, 'built-in graphics', 0, 1]
];

export function rate(name, at) {
  const apple = /apple/i.test(name);
  if ((at.touch && (at.small || apple)) || (at.coarse && at.small)) return { name, kind: 'phone or tablet', tier: 0, scale: apple ? 1.2 : 1 };
  for (const [re, kind, tier, scale] of RULES) if (re.test(name)) return { name, kind, tier, scale };
  return { name, kind: 'unknown', tier: 0, scale: 1 };
}

export function detectGpu() {
  let name = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2'), ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
  } catch (_) {}
  return rate(name, {
    touch: navigator.maxTouchPoints > 1,
    small: Math.min(screen.width, screen.height) <= 540,
    coarse: matchMedia('(hover: none) and (pointer: coarse)').matches
  });
}

const LEVELS = [0.625, 0.75, 0.875, 1, 1.2];

const BUDGET = 14.4;

export function createGovernor() {
  let over = 0, under = 0, cuts = [], settled = false;
  function step(s, scale, ceiling, timer) {
    if (settled) return null;
    const g = timer && s.gpu !== null ? s.gpu : null;
    over = (g !== null ? g > BUDGET : s.frame > 20) ? over + 1 : 0;
    under = g !== null && s.gpu95 < BUDGET * 0.42 && s.frame < 18.6 ? under + 1 : 0;
    const i = LEVELS.reduce((b, v, k) => Math.abs(v - scale) < Math.abs(LEVELS[b] - scale) ? k : b, 0);
    if (over >= 2) {
      over = under = 0;
      if (g === null && cuts.length >= 2 && s.frame > cuts[0].frame * 0.92) { settled = true; return { scale: cuts[0].scale }; }
      cuts.push({ frame: s.frame, scale });
      return i > 0 ? { scale: LEVELS[i - 1] } : { tier: -1 };
    }
    if (under >= 4 && i < LEVELS.length - 1 && LEVELS[i + 1] <= ceiling) { over = under = 0; return { scale: LEVELS[i + 1] }; }
    return null;
  }
  return { step, reset() { over = under = 0; cuts = []; settled = false; } };
}

export function createMeter(renderer) {
  const gl = renderer.getContext();
  let ext = null;
  try { ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); } catch (_) { ext = null; }
  const N = 180, gpu = [], cpu = [], gap = [], pending = [];
  let open = null, t0 = 0, last = 0, winT = 0, since = 0;
  const governor = createGovernor();
  const push = (a, v) => { a.push(v); if (a.length > N) a.shift(); };
  const pct = (a, p) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  function begin() {
    t0 = performance.now();
    if (ext && !open && pending.length < 5) { open = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, open); }
  }
  function end() {
    if (open) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push({ q: open, n: 0 }); open = null; }
    const now = performance.now();
    push(cpu, now - t0);
    if (last && now - last < 1000) push(gap, now - last);
    last = now;
    while (pending.length) {
      const p = pending[0];
      if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) { if (++p.n > 120) { gl.deleteQuery(p.q); pending.shift(); } break; }
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) push(gpu, gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(p.q); pending.shift();
    }
  }
  function stats() { return { gpu: pct(gpu, 0.5), gpu95: pct(gpu, 0.95), cpu: pct(cpu, 0.5), cpu95: pct(cpu, 0.95), frame: pct(gap, 0.5), frame95: pct(gap, 0.95), n: gap.length }; }
  function clear() { gpu.length = cpu.length = gap.length = 0; since = 0; last = 0; }
  function reset() { clear(); governor.reset(); }
  function decide(scale, ceiling) {
    const now = performance.now(), dt = winT ? now - winT : 0;
    if (dt && dt < 1000) return null;
    winT = now; since += Math.min(dt, 1500);
    if (since < 1500 || gap.length < 30) return null;
    const s = stats(), timer = !!ext && gpu.length > 20 && s.gpu < s.frame * 2 + 4;
    const d = governor.step(s, scale, ceiling || 1, timer);
    if (d) clear();
    return d;
  }
  return { begin, end, stats, reset, clear, decide, supported: !!ext };
}
