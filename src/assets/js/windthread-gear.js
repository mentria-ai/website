(() => {
  'use strict';
  const KITES = {
    diamond: { area: 0.29, aspect: 2.3, mass: 0.026, tow: 0.33, steady: 0.8, flick: 1.15, flex: 34, tail: 0 },
    streamer: { area: 0.15, aspect: 0.95, mass: 0.012, tow: 0.33, steady: 1.5, flick: 0.75, flex: 40, tail: 3 },
    square: { area: 0.16, aspect: 2, mass: 0.011, tow: 0.322, steady: 0.65, flick: 1.4, flex: 28, tail: 0 },
    feather: { area: 0.38, aspect: 2.4, mass: 0.034, tow: 0.33, steady: 0.75, flick: 1.2, flex: 30, tail: 0 },
    small: { area: 0.13, aspect: 2.4, mass: 0.014, tow: 0.322, steady: 0.65, flick: 1.45, flex: 30, tail: 0 },
    large: { area: 0.75, aspect: 2.3, mass: 0.058, tow: 0.342, steady: 1.3, flick: 0.75, flex: 48, tail: 0 },
    broad: { area: 0.42, aspect: 3.2, mass: 0.034, tow: 0.342, steady: 0.9, flick: 0.9, flex: 26, tail: 0 },
    bowed: { area: 0.46, aspect: 2.5, mass: 0.044, tow: 0.33, steady: 1.1, flick: 0.85, flex: 38, tail: 0 },
    hexagon: { area: 0.64, aspect: 1, mass: 0.11, tow: 0.342, steady: 2.2, flick: 0.25, flex: 55, tail: 0 },
    stiff: { area: 0.2, aspect: 1.6, mass: 0.04, tow: 0.342, steady: 1.5, flick: 0.7, flex: 60, tail: 0 }
  };

  const THREADS = {
    plain: { strength: 16, cut: 0.3, guard: 0.8, weight: 0.00019, drag: 0.0003, stiff: 10, coat: 0 },
    nine: { strength: 16, cut: 1, guard: 1, weight: 0.00025, drag: 0.00034, stiff: 10, coat: 38 },
    six: { strength: 12.5, cut: 1.15, guard: 0.85, weight: 0.00016, drag: 0.00027, stiff: 8, coat: 38 },
    twelve: { strength: 20, cut: 0.9, guard: 1.25, weight: 0.00033, drag: 0.00039, stiff: 13, coat: 42 },
    sixteen: { strength: 25, cut: 0.85, guard: 1.5, weight: 0.00044, drag: 0.00045, stiff: 16, coat: 46 },
    coarse: { strength: 16, cut: 1.25, guard: 1, weight: 0.00026, drag: 0.00036, stiff: 10, coat: 38, bestOn: 'pull' },
    fineglass: { strength: 16, cut: 1.15, guard: 1, weight: 0.00025, drag: 0.00034, stiff: 10, coat: 38, bestOn: 'release' },
    quartz: { strength: 16, cut: 1.6, guard: 0.9, weight: 0.00025, drag: 0.00034, stiff: 10, coat: 34, dulls: 2.4 },
    synthetic: { strength: 26, cut: 1.1, guard: 1.6, weight: 0.00012, drag: 0.00022, stiff: 12, coat: 38, melts: 0.4 }
  };

  const SEASONS = {
    winter: { wind: 4.5, shear: 0.18, gust: 0.6, lull: 0.35, every: [6, 12], rough: 0.9, lift: 0 },
    early: { wind: 3.4, shear: 0.16, gust: 0.9, lull: 0.55, every: [4, 8], rough: 0.9, lift: 0.05 },
    dry: { wind: 4.8, shear: 0.17, gust: 1, lull: 0.4, every: [4, 8], rough: 1, lift: 0.12 },
    hill: { wind: 4.2, shear: 0.1, gust: 0.8, lull: 0.4, every: [5, 9], rough: 0.6, lift: 0.15, slope: true },
    strong: { wind: 6.8, shear: 0.2, gust: 1.2, lull: 0.34, every: [3, 7], rough: 1.4, lift: 0 },
    cold: { wind: 5, shear: 0.2, gust: 1.1, lull: 0.4, every: [3, 7], rough: 1.2, lift: 0, air: 1.04 },
    river: { wind: 5, from: 1.9, grows: 110, shear: 0.16, gust: 0.7, lull: 0.5, every: [5, 10], rough: 0.7, lift: 0 }
  };

  const STYLES = {
    learner: { tone: 'amber', kite: 'streamer', thread: 'plain', side: 'down', L: 43, move: 'none', stalk: [99, 99], frail: 2.6, patience: 110, shy: true, skill: [0.6, 0.6] },
    floater: { tone: 'amber', kite: 'bowed', thread: 'twelve', side: 'up', L: 40, move: 'settle', stalk: [6, 3.2], skill: [1.3, 0.8] },
    sawyer: { tone: 'pink', kite: 'diamond', thread: 'nine', side: 'down', L: 45, move: 'rise', stalk: [5, 2.6], pulse: [0.9, 0.7], skill: [2.4, 0.7] },
    swooper: { tone: 'violet', kite: 'feather', thread: 'six', side: 'up', L: 45, move: 'dive', stalk: [6, 3], skill: [1.6, 0.65] },
    riser: { tone: 'pink', kite: 'small', thread: 'coarse', side: 'down', L: 47, move: 'rise', stalk: [6, 3], pause: 1.2, skill: [2.2, 0.55] },
    waiter: { tone: 'violet', kite: 'square', thread: 'fineglass', side: 'up', L: 44, move: 'late', stalk: [8, 4.5], skill: [1.3, 0.48] },
    tipper: { tone: 'amber', kite: 'hexagon', thread: 'plain', side: 'up', L: 42, move: 'settle', stalk: [6, 3.4], tips: true, heave: 2, frail: 0.62, skill: [3, 1.8] },
    trickster: { tone: 'pink', kite: 'diamond', thread: 'nine', side: 'up', L: 42, move: 'dead', stalk: [5, 3], skill: [1.6, 0.8] }
  };
  const ORDER = Object.keys(STYLES);

  const LESSONS = ['up', 'hold', 'turn', 'save', 'touch', 'pull', 'release', 'alive'];
  const CUTS = ['pull', 'release', 'saw'];

  const NEEDS = {
    kite: { streamer: ['lesson', 'up'], square: ['lesson', 'turn'], feather: ['lesson', 'save'], small: ['pull', 2], large: ['release', 2], broad: ['lesson', 'hold'], bowed: ['beat', 'floater'], hexagon: ['beat', 'tipper'], stiff: ['wins', 12] },
    thread: { nine: ['cotton', 1], six: ['lesson', 'touch'], twelve: ['lesson', 'alive'], sixteen: ['wins', 6], coarse: ['lesson', 'pull'], fineglass: ['lesson', 'release'], quartz: ['streak', 4], synthetic: ['streak', 6] },
    season: { early: ['wins', 2], dry: ['wins', 4], hill: ['climb', 60], strong: ['wins', 8], cold: ['wins', 10], river: ['styles', ORDER.length] }
  };
  const SETS = { kite: KITES, thread: THREADS, season: SEASONS };
  const KINDS = Object.keys(SETS);
  const START = { kite: 'diamond', thread: 'plain', season: 'winter' };

  const whole = (v, most = 1e6) => (Number.isFinite(v) && v > 0 ? Math.min(most, Math.floor(v)) : 0);
  const has = (set, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(set, key);
  const from = (raw, keys) => Object.fromEntries(keys.map((k) => [k, whole(raw && raw[k])]));

  function read(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const next = r.next && typeof r.next === 'object' && has(STYLES, r.next.style) ? { seed: Number.isInteger(r.next.seed) ? r.next.seed | 0 : 1, style: r.next.style } : null;
    const streak = whole(r.streak);
    return {
      v: 1, best: Math.max(whole(r.best), streak), streak, wins: Math.max(whole(r.wins), streak), fails: whole(r.fails, 9), cotton: whole(r.cotton), met: whole(r.met, 1), pardon: whole(r.pardon, 1),
      cuts: from(r.cuts, CUTS), beat: from(r.beat, ORDER), lessons: from(r.lessons, LESSONS), climb: whole(r.climb), next,
      news: Array.isArray(r.news) ? r.news.filter((n) => typeof n === 'string' && KINDS.some((k) => n.startsWith(`${k}.`) && has(SETS[k], n.slice(k.length + 1)))).slice(0, 40) : []
    };
  }

  function merge(p, raw) {
    const q = read(raw);
    for (const k of ['best', 'wins', 'cotton', 'climb']) p[k] = Math.max(p[k], q[k]);
    for (const k of ['cuts', 'beat', 'lessons']) for (const id of Object.keys(p[k])) p[k][id] = Math.max(p[k][id], q[k][id]);
    return p;
  }

  const beaten = (p) => ORDER.filter((s) => p.beat[s] > 0).length;

  function need(p, kind, id) {
    const rule = NEEDS[kind][id];
    if (!rule) return null;
    const [type, what] = rule;
    const n = typeof what === 'number' ? what : 1;
    const have = { lesson: () => p.lessons[what], beat: () => p.beat[what], wins: () => p.wins, streak: () => p.best, cotton: () => p.cotton, climb: () => p.climb, styles: () => beaten(p), pull: () => p.cuts.pull, release: () => p.cuts.release }[type]();
    return { type, what: typeof what === 'string' ? what : '', n, have: Math.min(n, have) };
  }

  function open(p, kind, id) {
    if (!has(SETS[kind], id)) return false;
    const q = need(p, kind, id);
    return !q || q.have >= q.n;
  }

  const all = (p) => KINDS.flatMap((kind) => Object.keys(SETS[kind]).filter((id) => open(p, kind, id)).map((id) => `${kind}.${id}`));

  function after(p, change) {
    const was = new Set(all(p));
    change();
    const now = all(p).filter((k) => !was.has(k));
    p.news = [...new Set([...p.news, ...now])];
    return now;
  }

  const won = (p, { style, hand, thread }) => after(p, () => {
    p.wins++;
    p.streak++;
    p.fails = 0;
    p.met = 0;
    p.best = Math.max(p.best, p.streak);
    if (hand) p.cuts[hand]++;
    p.beat[style]++;
    if (thread === 'plain') p.cotton++;
  });
  const lost = (p) => { p.streak = p.met = p.pardon = 0; p.fails = Math.min(9, p.fails + 1); };
  const met = (p) => { p.met = 1; };
  function left(p) {
    if (!p.met) return '';
    p.met = 0;
    if (p.streak && !p.pardon) { p.pardon = 1; return 'kept'; }
    lost(p);
    return 'lost';
  }
  const taught = (p, id) => after(p, () => { p.lessons[id]++; });
  const climbed = (p, m) => after(p, () => { p.climb = Math.max(p.climb, whole(m)); });

  function rival(p, seed) {
    const first = ORDER.find((s) => !p.beat[s]);
    if (first) return first;
    const rest = ORDER.filter((s, i) => i && (!p.next || s !== p.next.style));
    return rest[(seed >>> 0) % rest.length];
  }
  const hard = (p) => Math.min(1, Math.max(0, (Math.max(beaten(p), p.streak) - 1) / 10 - p.fails * 0.12));

  function kit(p, raw) {
    const out = {};
    for (const kind of KINDS) out[kind] = raw && open(p, kind, raw[kind]) ? raw[kind] : START[kind];
    return out;
  }

  window.WindGear = { KITES, THREADS, SEASONS, STYLES, ORDER, LESSONS, CUTS, NEEDS, SETS, KINDS, START, read, merge, need, open, won, lost, met, left, taught, climbed, rival, hard, kit, beaten };
})();
