import { clamp, clamp01, num, distGain } from './core.js';

export const VOICE_SETS = Object.freeze({
  effort: ['effort-nugh', 'effort-hrk', 'effort-uruh', 'effort-arh'],
  inhale: ['inhale'],
  shout: ['shout-letsgo', 'shout-whoooo', 'shout-whouh', 'shout-wouhouh', 'shout-hellyeah', 'shout-hellyeah2'],
  exhale: ['exhale-1', 'exhale-2', 'exhale-3', 'exhale-4'],
  wow: ['wow-wohoah', 'wow-wowahh', 'wow-wohoh', 'wow-woow', 'wow-wow2', 'wow-wohah', 'wow-whohoaha'],
  whoop: ['shout-whoooo', 'shout-whouh', 'shout-wouhouh', 'shout-hellyeah', 'shout-hellyeah2', 'trick-awesome', 'trick-sweet1', 'trick-sweet2', 'trick-sweet3', 'trick-nice1', 'trick-nice2', 'wow-whohoaha'],
  big: ['shout-hellyeah', 'shout-hellyeah2', 'trick-awesome', 'shout-wouhouh', 'win-thatshow', 'shout-whoooo'],
  yes: ['yes-1', 'yes-2', 'yes-3', 'yes-4', 'yes-5', 'yes-6', 'yes-7', 'yes-8', 'laugh-haha', 'laugh-huh', 'laugh-hu', 'laugh-short', 'win-wedidit'],
  win: ['win-thatshow', 'win-wedidit', 'shout-hellyeah', 'laugh-haha', 'yes-3', 'yes-6', 'shout-yay'],
  relief: ['relief-phew', 'relief-ahhh', 'relief-yeahgood', 'relief-goodgood', 'relief-okaygood', 'relief-finally', 'relief-finally2', 'laugh-short'],
  oof: ['oof-1', 'oof-2', 'oof-3', 'oof-4', 'oof-5'],
  gasp: ['gasp-1', 'gasp-2', 'gasp-3'],
  uhoh: ['uhoh-1', 'uhoh-2', 'uhoh-3'],
  ok: ['ok-alright', 'ok-olright', 'ok-okay', 'ok-ok', 'relief-phew', 'relief-okaygood']
});

export const VOICE_LEVEL = Object.freeze({ effort: 0.4, inhale: 0.2, shout: 0.5, exhale: 0.24, wow: 0.44, whoop: 0.44, big: 0.5, yes: 0.55, win: 0.6, relief: 0.5, oof: 0.55, gasp: 0.46, uhoh: 0.42, ok: 0.42 });

const LOCK = 40;
const GAP = 1.4;

export function createVoice(kit, opts = {}) {
  const ctx = kit.ctx, rnd = kit.rnd;
  let buf = null, clips = null, loading = null, failed = false;
  const lastClip = new Map();
  const bags = new Map();
  const st = { busyUntil: -1, lastLine: -100, jumps: 0, speedT: 0, gPeak: 1, breathAt: -100, stallAt: -100, closeAt: -100, trickAt: -100, openedAt: -100, canopyOpen: false, lines: 0, refused: 0, log: [] };
  let S = null;

  function baseUrl(name) {
    if (opts.base) return opts.base + name;
    try { return new URL('../../audio/' + name, import.meta.url).href; } catch (_) { return 'audio/' + name; }
  }

  async function decodeCompact(ab, table) {
    let dec = null;
    try {
      const OAC = typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : null;
      const rate = num(table.rate, 32000);
      if (OAC) dec = await new OAC(1, 1, rate).decodeAudioData(ab.slice(0));
    } catch (_) { dec = null; }
    if (!dec) dec = await ctx.decodeAudioData(ab);
    const src = dec.getChannelData(0), sr = dec.sampleRate;
    const names = Object.keys(table.clips);
    const lead = 0.01, tail = 0.05, gap = 0.02;
    let total = 0;
    for (const n of names) total += table.clips[n][1] + lead + tail + gap;
    const out = ctx.createBuffer(1, Math.ceil(total * sr) + 16, sr);
    const dst = out.getChannelData(0);
    const map = {};
    let w = 0;
    for (const n of names) {
      const [s, d] = table.clips[n];
      const a = Math.max(0, Math.round((s - lead) * sr)), b = Math.min(src.length, Math.round((s + d + tail) * sr));
      dst.set(src.subarray(a, b), w);
      map[n] = [w / sr, (b - a) / sr];
      w += b - a + Math.round(gap * sr);
    }
    return { buffer: out, map };
  }

  function load() {
    if (loading) return loading;
    if (typeof fetch !== 'function') { failed = true; return (loading = Promise.resolve(false)); }
    loading = (async () => {
      try {
        const tr = await fetch(opts.json || baseUrl('voice.json'));
        if (!tr.ok) throw new Error('voice.json ' + tr.status);
        const table = await tr.json();
        const ar = await fetch(opts.url || baseUrl('voice.mp3'));
        if (!ar.ok) throw new Error('voice.mp3 ' + ar.status);
        const r = await decodeCompact(await ar.arrayBuffer(), table);
        buf = r.buffer; clips = r.map;
        return true;
      } catch (e) {
        failed = true;
        return false;
      }
    })();
    return loading;
  }

  function pick(set) {
    const list = VOICE_SETS[set];
    if (!list || !clips) return null;
    let b = bags.get(set);
    if (!b || !b.items.length) {
      const items = list.filter((n) => clips[n]);
      for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = items[i]; items[i] = items[j]; items[j] = t; }
      const prev = b ? b.last : null;
      if (items.length > 1 && items[items.length - 1] === prev) { const t = items[0]; items[0] = items[items.length - 1]; items[items.length - 1] = t; }
      b = { items, last: prev };
      bags.set(set, b);
    }
    const now = ctx.currentTime;
    let idx = b.items.length - 1;
    for (let i = b.items.length - 1; i >= 0; i--) {
      const t = lastClip.get(b.items[i]);
      if (t === undefined || now - t > LOCK) { idx = i; break; }
    }
    const name = b.items.splice(idx, 1)[0];
    b.last = name;
    return name;
  }

  function place() {
    if (!S) return { gain: 1, pan: 0, lp: 0, wet: 0.05 };
    const d = clamp(num(S.pilotDist, 3), 0.5, 400);
    const helm = clamp01(num(S.helmet, 0));
    const g = (1 - helm) * distGain(d, 5, 0.9) + helm * 1.15;
    const lp = d > 20 && helm < 0.5 ? clamp(17000 / (1 + d / 60) + 600, 1200, 16000) : 0;
    return { gain: g, pan: clamp(num(S.pilotPan, 0), -1, 1) * 0.7 * (1 - helm), lp, wet: 0.04 + 0.08 * clamp01((d - 6) / 60) };
  }

  function quiet() {
    return !S || S.menu || S.paused || S.replay || S.results;
  }

  function say(set, t, o = {}) {
    if (!buf || !clips) return false;
    if (quiet() && !o.anyScreen) { st.refused++; return false; }
    const now = ctx.currentTime;
    t = Math.max(now, num(t, now));
    if (!o.chain && t < st.busyUntil + (o.gap === undefined ? GAP : o.gap)) { st.refused++; return false; }
    if (o.chance !== undefined && rnd() > o.chance) return false;
    const name = pick(set);
    if (!name) return false;
    const [off, dur] = clips[name];
    const p = place();
    const slow = clamp01(num(S && S.slowmo, 0));
    const rate = (1 - 0.1 * slow) * (1 + (rnd() - 0.5) * 0.035);
    const fast = S ? Math.min(1, Math.max(0, (num(S.v, 0) - 40) / 45)) * (S.mode === 'wingsuit' ? 1 : 0) : 0;
    const gain = 1.15 * num(VOICE_LEVEL[set], 0.5) * num(o.gain, 1) * p.gain * (1 + 0.5 * fast) * Math.pow(10, ((rnd() - 0.5) * 1.6) / 20);
    const s = kit.play(buf, { t, offset: off, dur: dur / rate, rate, gain, pan: p.pan, lp: p.lp || undefined, hp: 120, bus: 'fx', prio: 2, wet: p.wet, echo: o.echo || 0 });
    if (!s) { st.refused++; return false; }
    if (kit.chain && set !== 'inhale' && set !== 'exhale') kit.chain.duck('flight', 2 + 2.5 * fast, Math.max(0.1, dur / rate - 0.1), { lead: Math.max(0, t - now) + 0.02, attack: 0.06, release: 0.35 });
    lastClip.set(name, now);
    st.busyUntil = Math.max(st.busyUntil, t + dur / rate);
    st.lastLine = t;
    st.lines++;
    if (st.log.length > 60) st.log.shift();
    st.log.push([+t.toFixed(2), set, name]);
    return true;
  }

  function cue(name, t, d = {}) {
    if (!buf) return false;
    const r = () => rnd();
    switch (name) {
      case 'runup': return say('inhale', t, { chance: 0.6, gap: 0.4 });
      case 'jump': {
        st.jumps++;
        const first = st.jumps === 1;
        say('effort', t, { chain: true });
        const high = num(d.agl, 300) > 60;
        return say('shout', t + 0.42 + r() * 0.25, { chain: true, chance: first ? 1 : 0.7, echo: high ? 0.22 : 0.08 });
      }
      case 'trick': {
        const nm = String(d.name || '');
        if (d.skill) return false;
        if (nm === 'tuck-dive') return say('exhale', t + 0.15, { chance: 0.7, gap: 0.8 });
        if (nm === 'float') return say('wow', t + 0.1, { chance: 0.25 });
        if (nm === 'flare-climb') return say('wow', t + 0.1, { chance: 0.45 });
        if (nm === 'carve') { if (t - st.trickAt < 6) return false; const okc = say('whoop', t + 0.1, { chance: 0.22 }); if (okc) st.trickAt = t; return okc; }
        if (nm.indexOf('flip') >= 0) { if (t - st.trickAt < 3) return false; const okf = say(d.chain > 1 ? 'big' : 'whoop', t + 0.1, { chance: 0.7 }); if (okf) st.trickAt = t; return okf; }
        if (nm === 'flat-spin') { if (t - st.trickAt < 3) return false; const oks = say('wow', t + 0.1, { chance: 0.55 }); if (oks) st.trickAt = t; return oks; }
        const combo = !!d.combo || num(d.chain, 1) >= 3;
        if (t - st.trickAt < (combo ? 1.5 : 3.5)) return false;
        const ch = combo ? 0.9 : d.fresh ? 0.75 : num(d.chain, 1) >= 2 ? 0.55 : 0.4;
        const ok = say(combo ? 'big' : 'whoop', t + 0.12, { chance: ch });
        if (ok) st.trickAt = t;
        return ok;
      }
      case 'close': {
        const dist = num(d.dist, 6);
        if (t - st.closeAt < 5) return false;
        const ch = dist < 3 ? 0.85 : dist < 6 ? 0.55 : 0.2;
        const ok = say(dist < 3 && r() < 0.35 ? 'whoop' : 'wow', t + 0.08, { chance: ch });
        if (ok) st.closeAt = t;
        return ok;
      }
      case 'place': {
        if (t - st.closeAt < 3) return false;
        const ok = say(d.first || d.fresh ? 'wow' : 'whoop', t + 0.1, { chance: d.first || d.fresh ? 0.7 : 0.35 });
        if (ok) st.closeAt = t;
        return ok;
      }
      case 'challenge': return say('big', t + 0.15, { chance: 0.75 });
      case 'flow': return say('whoop', t + 0.1, { chance: 0.55 });
      case 'stall': {
        if (t - st.stallAt < 25) return false;
        st.stallAt = t;
        return say('uhoh', t + 0.15, { chance: 0.55 });
      }
      case 'opened': return say('ok', t + 0.35, { chance: 0.55 });
      case 'land': {
        const q = d.quality;
        if (q === 'hard') {
          const a = say('oof', t + 0.04, { chain: true });
          say('relief', t + 1.5, { chance: 0.35, chain: true, gain: 0.8 });
          return a;
        }
        if (q === 'tree') return say(r() < 0.5 ? 'relief' : 'uhoh', t + 0.6, { chain: true, chance: 0.8 });
        if (d.bullseye) return say('win', t + 0.45, { chain: true });
        if (q === 'soft') return say(r() < 0.75 ? 'yes' : 'relief', t + 0.45, { chain: true });
        return say(r() < 0.6 ? 'relief' : 'yes', t + 0.5, { chain: true, chance: 0.9 });
      }
      case 'crash': return say('gasp', t, { chain: true });
      case 'rest': return say('exhale', t + 0.5, { chance: 0.35, chain: true, gain: 0.9 });
      default: return false;
    }
  }

  function update(state, dt, now) {
    S = state;
    if (!buf || quiet()) { st.speedT = 0; st.gPeak = 1; return; }
    if (S.mode !== 'wingsuit') {
      st.speedT = 0; st.gPeak = 1;
      if (S.mode === 'canopy' && num(S.canopy, 0) >= 0.98 && !st.canopyOpen) { st.canopyOpen = true; cue('opened', now); }
      if (S.mode !== 'canopy') st.canopyOpen = false;
      return;
    }
    st.canopyOpen = false;
    const v = num(S.v, 0);
    st.speedT = v > 58 ? st.speedT + dt : Math.max(0, st.speedT - dt * 2);
    const g = num(S.gload, 1);
    if (g > st.gPeak) st.gPeak = g;
    if (st.gPeak > 2.6 && g < 1.5) {
      st.gPeak = 1;
      if (now - st.breathAt > 12 && now - st.lastLine > 4 && say('exhale', now + 0.05, { chance: 0.4 })) st.breathAt = now;
    } else if (g < 1.2 && st.gPeak > 1.2) st.gPeak = Math.max(1, st.gPeak - dt * 0.5);
    if (st.speedT > 6 && now - st.breathAt > 16 && now - st.lastLine > 5) {
      st.speedT = 3;
      if (say('exhale', now, { chance: 0.4 })) st.breathAt = now;
    }
  }

  function reset() { st.busyUntil = -1; st.speedT = 0; st.gPeak = 1; st.canopyOpen = false; }

  return {
    load, cue, say, update, reset,
    get ready() { return !!buf; },
    get failed() { return failed; },
    get loading() { return loading; },
    get stats() { return { lines: st.lines, refused: st.refused, jumps: st.jumps, ready: !!buf, failed, log: st.log.slice() }; }
  };
}
