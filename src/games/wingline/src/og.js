export const META_KEYS = { label: 'string', mode: 'string', level: 'string', character: 'string', duration_ms: 'number', accuracy: 'number', combo: 'number' };
const STORE_KEY = 'wl.og';
const FORMATS = ['number', 'integer', 'duration_ms', 'duration_s', 'percent', 'distance_m'];
const SEASON_NAMES = ['summer', 'autumn', 'winter', 'spring'];

export function boardKey(lineId, metric) {
  const id = String(lineId || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return ((metric === 'time' ? 'time_' : 'line_') + id).slice(0, 48);
}

export function manifestBoards(leaderboards) {
  return (leaderboards || []).filter((b) => b && typeof b.key === 'string').map((b) => {
    const out = { key: b.key, order: b.order === 'asc' ? 'asc' : 'desc' };
    if (b.label) out.label = String(b.label).slice(0, 60);
    if (Number.isFinite(b.min)) out.min = b.min;
    if (Number.isFinite(b.max)) out.max = b.max;
    const time = b.metric === 'time' || /^time_/.test(b.key);
    out.scoreLabel = String(b.scoreLabel || (time ? 'Time' : 'Score')).slice(0, 24);
    out.format = FORMATS.includes(b.format) ? b.format : time ? 'duration_s' : 'integer';
    return out;
  });
}

export function manifestAchievements(achievements) {
  return (achievements || []).filter((a) => a && typeof a.id === 'string').map((a) => {
    const out = { id: a.id, title: String(a.title || a.id) };
    if (a.description) out.description = String(a.description);
    return out;
  });
}

export function manifestFor(leaderboards, achievements) {
  return { leaderboards: manifestBoards(leaderboards), achievements: manifestAchievements(achievements) };
}

export function cleanMeta(meta, extra) {
  const src = Object.assign({}, extra || {}, meta || {});
  if (typeof src.season === 'string' && src.mode == null) src.mode = src.season;
  const out = {};
  let n = 0;
  for (const [k, type] of Object.entries(META_KEYS)) {
    const v = src[k];
    if (type === 'string' && typeof v === 'string' && v) { out[k] = v.slice(0, 24); n++; }
    else if (type === 'number' && Number.isFinite(v)) { out[k] = Math.round(v * 1000) / 1000; n++; }
  }
  return n ? out : undefined;
}

function readStore() {
  let s = null;
  try { s = JSON.parse(globalThis.localStorage.getItem(STORE_KEY) || 'null'); } catch (_) { s = null; }
  if (!s || typeof s !== 'object') s = {};
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  return { earned: obj(s.earned), sent: obj(s.sent) };
}

function sdkClient() {
  try {
    const g = globalThis.OpenGame;
    const og = g && g.og ? g.og : g;
    return og && typeof og.init === 'function' ? og : null;
  } catch (_) { return null; }
}

function safe(fn, fallback) {
  try { return fn(); } catch (_) { return fallback; }
}

export function createOg(opts = {}) {
  const sdk = opts.sdk === undefined ? sdkClient() : opts.sdk;
  const lines = (opts.lines || []).filter((l) => l && l.id && !l.free);
  const boardsDef = Array.isArray(opts.leaderboards) ? opts.leaderboards.slice() : lines.filter((l) => l.kind !== 'tutorial').map((l) => ({ key: boardKey(l.id), lineId: l.id, metric: 'score', order: 'desc', label: String(l.name || l.id), min: 0, max: 20000 }));
  const achDef = Array.isArray(opts.achievements) ? opts.achievements.slice() : [];
  const IDS = new Set(achDef.map((a) => a.id));
  const unlockedFn = typeof opts.unlocked === 'function' ? opts.unlocked : null;
  const localBest = typeof opts.localBest === 'function' ? opts.localBest : null;
  const store = readStore();
  const embedded = safe(() => globalThis.parent && globalThis.parent !== globalThis, false);
  const listeners = { pause: new Set(), mute: new Set(), player: new Set(), achievement: new Set(), board: new Set() };
  const offs = [];
  const sessionBest = {};
  const lastBoard = {};
  const errors = [];
  let hostPaused = false;
  let hostMuted = !!(sdk && embedded);
  let player = { name: null, signedIn: false };
  let initDone = false;
  let readySent = false;
  let disposed = false;
  let flushing = null;

  function emit(kind, v) {
    for (const fn of [...listeners[kind]]) { try { fn(v); } catch (_) {} }
  }
  function on(kind, fn) {
    if (typeof fn !== 'function') return () => {};
    listeners[kind].add(fn);
    return () => listeners[kind].delete(fn);
  }
  function save() {
    try { globalThis.localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (_) {}
  }
  function noteError(where, r) {
    if (r && r.ok === false) {
      errors.push({ where, error: r.error || 'error', reason: r.reason || null });
      if (errors.length > 20) errors.shift();
    }
  }
  function env() {
    return safe(() => sdk.env, null) || { embedded: false, connected: false, preview: false, capabilities: [] };
  }
  function caps() {
    return safe(() => sdk.capabilities, null) || env().capabilities || [];
  }
  function can(cap) { return !!sdk && initDone && caps().includes(cap); }
  function canAchieve() { const e = env(); return !!sdk && initDone && !!e.connected && !e.preview; }
  function boardDef(key) { return boardsDef.find((b) => b.key === key) || null; }
  const KEY_RE = /^[a-z][a-z0-9_]{0,47}$/;
  const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
  function learnBoard(b) {
    if (Array.isArray(opts.leaderboards) || !b || typeof b.key !== 'string' || !KEY_RE.test(b.key) || boardDef(b.key)) return;
    const time = b.metric === 'time' || /^time_/.test(b.key);
    boardsDef.push({ key: b.key, lineId: b.lineId || null, season: b.season || null, metric: time ? 'time' : 'score', order: b.order === 'asc' || time ? 'asc' : 'desc' });
  }
  function learnAchievement(a) {
    if (Array.isArray(opts.achievements) || !a || typeof a.id !== 'string' || !ID_RE.test(a.id) || IDS.has(a.id)) return;
    achDef.push({ id: a.id, title: String(a.title || a.id), description: String(a.description || '') });
    IDS.add(a.id);
  }

  const manifest = manifestFor(boardsDef, achDef);
  const started = sdk
    ? Promise.resolve(safe(() => sdk.init({ manifest }), null)).catch(() => null).then(() => { initDone = true; })
    : Promise.resolve();

  if (sdk) {
    safe(() => offs.push(sdk.onPause((p) => { const v = !!p; if (v !== hostPaused) { hostPaused = v; emit('pause', v); } })));
    safe(() => offs.push(sdk.player.onChange((p) => setPlayer(p))));
    started.then(() => {
      if (disposed) return;
      const off = safe(() => sdk.audio.onHostMute((m) => { const v = !!m; if (v !== hostMuted) { hostMuted = v; emit('mute', v); } }), null);
      if (off) offs.push(off);
      else if (hostMuted) { hostMuted = false; emit('mute', false); }
      if (!env().connected && hostMuted) { hostMuted = false; emit('mute', false); }
      setPlayer(safe(() => sdk.player, null));
      flush();
    });
  }

  function setPlayer(p) {
    const name = p && typeof p.handle === 'string' && p.handle ? p.handle.slice(0, 20) : null;
    const signedIn = !!(p && p.signedIn);
    if (name === player.name && signedIn === player.signedIn) return;
    const wasSigned = player.signedIn;
    player = { name, signedIn };
    emit('player', Object.assign({}, player));
    if (signedIn && !wasSigned && initDone) { flush(); resubmitBests(); }
  }

  function earnedIds() {
    const ids = new Set(Object.keys(store.earned).filter((id) => IDS.has(id)));
    if (unlockedFn) for (const id of safe(() => unlockedFn(), []) || []) if (IDS.has(id)) ids.add(id);
    return [...ids];
  }

  function earn(id, silent) {
    if (!IDS.has(id) || disposed) return false;
    const fresh = !store.earned[id];
    if (fresh) { store.earned[id] = Date.now(); save(); }
    if (fresh && !silent) {
      const a = achDef.find((x) => x.id === id);
      emit('achievement', { id: a.id, title: a.title, description: a.description || '' });
    }
    flush();
    return fresh;
  }

  function flush() {
    if (flushing || !canAchieve()) return flushing;
    const todo = earnedIds().filter((id) => !store.sent[id]);
    if (!todo.length) return null;
    flushing = (async () => {
      for (const id of todo) {
        if (disposed) break;
        let r = null;
        try { r = await sdk.achievements.unlock(id); } catch (_) { r = { ok: false, error: 'exception' }; }
        if (r && r.ok) { store.sent[id] = 1; save(); }
        else {
          noteError('achievement:' + id, r);
          if (r && r.error === 'invalid_achievement') { store.sent[id] = -1; save(); continue; }
          if (r && (r.error === 'unavailable_in_preview' || r.error === 'unavailable' || r.error === 'disposed')) break;
        }
      }
    })().finally(() => { flushing = null; });
    return flushing;
  }

  function better(key, value) {
    const d = boardDef(key);
    const prev = sessionBest[key];
    if (prev == null) return true;
    return d && d.order === 'asc' ? value < prev : value > prev;
  }

  async function submit(key, value, meta) {
    const d = boardDef(key);
    if (!d || !can('leaderboards') || !Number.isFinite(value)) return null;
    let v = value;
    if (Number.isFinite(d.max)) v = Math.min(d.max, v);
    if (Number.isFinite(d.min) && v < d.min) return null;
    if (!better(key, v)) return null;
    const prev = sessionBest[key];
    sessionBest[key] = v;
    let r = null;
    try { r = await sdk.leaderboard(key).submit(v, cleanMeta(meta)); } catch (_) { r = { ok: false, error: 'exception' }; }
    noteError('submit:' + key, r);
    const out = { key, lineId: d.lineId || null, season: d.season || null, metric: d.metric || (key.startsWith('time_') ? 'time' : 'score'), ok: !!(r && r.ok), score: v, best: !!(r && r.ok && r.value && r.value.best), rank: null, preview: !!(r && r.ok && r.value && r.value.preview), error: r && !r.ok ? r.error : null };
    if (!out.ok) { if (prev == null) delete sessionBest[key]; else sessionBest[key] = prev; }
    if (out.ok) {
      let m = null;
      try { m = await sdk.leaderboard(key).me(); } catch (_) { m = null; }
      if (m && m.ok && m.value && Number.isFinite(m.value.rank)) out.rank = m.value.rank;
    }
    lastBoard[key] = out;
    emit('board', out);
    return out;
  }

  function resubmitBests() {
    if (!localBest) return;
    for (const d of boardsDef) {
      if (d.metric === 'time' || !d.lineId) continue;
      const b = safe(() => Number(localBest(d.lineId, d.season || null)) || 0, 0);
      if (b > 0) submit(d.key, b, d.season ? { mode: d.season } : null);
    }
  }

  function seasonName(ctx, s) {
    if (s && typeof s.season === 'string') return s.season;
    const x = (ctx && ctx.season) || opts.season || null;
    const n = typeof x === 'string' ? x : x && typeof x.name === 'string' ? x.name : null;
    return SEASON_NAMES.includes(n) ? n : null;
  }

  function runEnd(s, ctx) {
    if (!s || disposed) return;
    for (const a of Array.isArray(s.achievements) ? s.achievements : []) learnAchievement(a);
    for (const b of Array.isArray(s.boards) ? s.boards : []) learnBoard(b);
    for (const a of Array.isArray(s.achievements) ? s.achievements : []) if (a && a.id) earn(a.id, true);
    for (const a of Array.isArray(s.achievements) ? s.achievements : []) if (a && a.id && IDS.has(a.id)) emit('achievement', { id: a.id, title: a.title || a.id, description: a.description || '' });
    const season = seasonName(ctx, s);
    const extra = { duration_ms: Math.max(0, Math.round((s.time || 0) * 1000)) };
    if (season) extra.mode = season;
    if (s.medal) extra.label = s.medal;
    if (s.bestMult > 1) extra.combo = s.bestMult;
    if (Array.isArray(s.boards)) {
      for (const b of s.boards) if (b && b.key) submit(b.key, Number(b.value), Object.assign({}, extra, cleanMeta(b.meta) || {}));
    } else if (!s.free && !s.crashed && s.qualified !== false && s.total > 0 && s.lineId) {
      submit(boardKey(s.lineId), s.total, extra);
    }
    track('round_end', {
      result: s.crashed ? 'failed' : 'completed',
      score: Math.max(0, Math.round(s.total || 0)),
      mode: s.free ? 'free' : 'line',
      level: s.lineId || 'free',
      duration_ms: extra.duration_ms
    });
  }

  function note(name) {
    if (IDS.has(name)) return earn(name, false);
    return false;
  }

  function track(name, props) {
    if (!sdk || disposed) return null;
    return safe(() => sdk.track(name, props), null);
  }

  async function board(lineId, o = {}) {
    if (!can('leaderboards')) return null;
    const metric = o.metric === 'time' ? 'time' : 'score';
    const season = o.season || seasonName(null, null);
    const d = boardsDef.find((b) => b.lineId === lineId && (b.metric || 'score') === metric && (!b.season || !season || b.season === season)) || null;
    const key = d ? d.key : boardKey(lineId, metric);
    const limit = Math.max(1, Math.min(100, (o.limit | 0) || 5));
    let top = null, me = null;
    try { top = await sdk.leaderboard(key).top({ limit }); } catch (_) { top = null; }
    if (!top || !top.ok) { noteError('top:' + key, top); return null; }
    try { me = await sdk.leaderboard(key).me(); } catch (_) { me = null; }
    const entries = (top.value.entries || []).map((e) => ({ rank: e.rank, name: e.name || 'Guest', score: e.score, isMe: !!e.isMe }));
    return { key, metric, season: d && d.season ? d.season : null, order: d ? d.order : 'desc', entries, me: me && me.ok && me.value ? { rank: me.value.rank, score: me.value.score, name: me.value.name || player.name || 'You' } : null, total: top.value.total != null ? top.value.total : null, preview: !!top.value.preview };
  }

  function achievements() {
    const got = new Set(earnedIds());
    return achDef.map((a) => ({ id: a.id, title: a.title, description: a.description || '', earned: got.has(a.id), synced: !!store.sent[a.id] }));
  }

  function ready() {
    if (readySent || disposed) return;
    readySent = true;
    if (sdk) safe(() => sdk.ready());
  }

  function signIn() {
    if (!can('identity') || player.signedIn) return false;
    safe(() => sdk.player.requestSignIn());
    return true;
  }

  function status() {
    const e = env();
    const earned = earnedIds();
    return {
      sdk: !!sdk,
      initDone,
      ready: readySent,
      embedded: !!e.embedded,
      connected: !!e.connected,
      preview: !!e.preview,
      capabilities: caps().slice(),
      paused: hostPaused,
      muted: hostMuted,
      player: Object.assign({}, player),
      boards: boardsDef.map((b) => b.key),
      achievementsDeclared: achDef.length,
      earned,
      pending: earned.filter((id) => !store.sent[id]),
      lastBoard: Object.assign({}, lastBoard),
      errors: errors.slice(-5)
    };
  }

  function dispose() {
    disposed = true;
    for (const off of offs) { if (typeof off === 'function') safe(() => off()); }
    offs.length = 0;
    for (const k of Object.keys(listeners)) listeners[k].clear();
  }

  function goFull() {
    const e = env();
    if (!sdk || !e.embedded) return false;
    return safe(() => { const fs = sdk.fullscreen; if (fs && typeof fs.request === 'function' && !fs.active) { fs.request(); return true; } return !!(fs && fs.active); }, false);
  }

  return {
    goFull,
    sdk,
    started,
    ready,
    get paused() { return hostPaused; },
    get muted() { return hostMuted; },
    get playerName() { return player.name; },
    get signedIn() { return player.signedIn; },
    get canSignIn() { return can('identity') && !player.signedIn; },
    get hasBoards() { return can('leaderboards'); },
    onPause: (fn) => { const off = on('pause', fn); safe(() => fn(hostPaused)); return off; },
    onMute: (fn) => { const off = on('mute', fn); safe(() => fn(hostMuted)); return off; },
    onPlayer: (fn) => { const off = on('player', fn); safe(() => fn(Object.assign({}, player))); return off; },
    onAchievement: (fn) => on('achievement', fn),
    earn: (id) => earn(id, false),
    onBoard: (fn) => on('board', fn),
    signIn,
    runEnd,
    submit,
    note,
    track,
    board,
    lastBoard: (key) => lastBoard[key] || null,
    achievements,
    boardKey,
    status,
    attach(o = {}) { if (o && o.season) opts.season = o.season; },
    update() {},
    setQuality() {},
    dispose
  };
}
