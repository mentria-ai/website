import { clamp, clamp01, smooth, num, prng, loopNoise, slowNoise, reverbData, toBuffer, createChain, createSetter, createVoices, createKit, shapeCurve, crackle, flutterCurve, decayShape, swell, spatial } from './core.js';
import { createFlight } from './flight.js';
import { createCanopy } from './canopy.js';
import { createWorld } from './world.js';
import { createScore } from './score.js';
import { createVoice } from './voice.js';
import { createVario } from './vario.js';

const MODES = new Set(['ready', 'wingsuit', 'canopy', 'landed', 'crashed']);
const MENU_SCREENS = new Set(['title', 'controls', 'settings', 'credits', 'pause', 'loading', 'menu', 'lines', 'seasons']);
const RAY_STEPS = [2, 4, 7, 11, 16, 22, 30, 40, 52, 66, 80];
const SEASON_KEYS = ['summer', 'autumn', 'winter', 'spring'];
const FAR = 80;

export function createAudio(options = {}) {
  let ctx = null, offline = false, resumePending = false, autoSuspended = false, createPending = null;
  let chain = null, kit = null, set = null, voices = null;
  let flight = null, canopy = null, world = null, score = null, voice = null, vario = null;
  const rnd = prng(options.seed || 0x2f6b1d37);
  const vols = { master: 0.7, music: 0.8, effects: 1, ambience: 1, ui: 1 };
  let muted = false, paused = false;
  const attached = { terrain: null, water: null, life: null, infra: null, season: null, run: null, tricks: null, camRig: null, hud: null };
  const unsubs = [];
  const pending = [];
  const log = [];
  const stats = { refusals: 0, resumes: 0, updates: 0, updateMs: 0, updateMsMax: 0, rays: 0 };
  let raw = null;

  const PREP = [
    (r) => { r.white = loopNoise(240000, 'white', rnd); },
    (r) => { r.pink = loopNoise(288000, 'pink', rnd); },
    (r) => { r.brown = loopNoise(288000, 'brown', rnd); },
    (r) => { r.pinkL = [loopNoise(661000, 'pink', rnd)[0]]; },
    (r) => { r.brownL = [loopNoise(661000, 'brown', rnd)[0]]; },
    (r) => { r.slow = slowNoise(3000, 61, 12, rnd); },
    (r) => { r.ir = { sr: 48000, data: reverbData(48000, rnd) }; }
  ];
  let prepStep = 0, prepRaw = {};
  function prepare() {
    if (raw) return;
    while (prepStep < PREP.length) PREP[prepStep++](prepRaw);
    raw = prepRaw;
  }
  function prepareSlice(dl) {
    if (raw) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    while (prepStep < PREP.length) {
      PREP[prepStep++](prepRaw);
      const used = typeof performance !== 'undefined' ? performance.now() - t0 : 99;
      if (used > 6 || (dl && dl.timeRemaining && dl.timeRemaining() < 4)) break;
    }
    if (prepStep >= PREP.length) { raw = prepRaw; return; }
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(prepareSlice, { timeout: 1500 });
    else setTimeout(prepareSlice, 30);
  }
  if (!options.context && typeof window !== 'undefined') {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(prepareSlice, { timeout: 2000 });
    else setTimeout(prepareSlice, 200);
  }

  const L = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, rx: 1, ry: 0, rz: 0, ok: false, vx: 0, vy: 0, vz: 0, px: 0, py: 0, pz: 0, init: false };
  const S = {
    screen: 'title', menu: true, results: false, paused: false, replay: false, cut: false, slowmo: 0, timeScale: 1,
    mode: 'ready', v: 0, alpha: 0.3, wing: 0.75, bank: 0, roll: 0, stall: 0, spin: 0, spinPhase: 0, gload: 1, turb: 0,
    canopy: 0, canopyT: 0, brakeL: 0, brakeR: 0, flare: 0, agl: 1000, proximity: Infinity, time: 0,
    prox: { l: FAR, r: FAR, c: FAR }, proxPan: { l: -0.85, r: 0.85 }, proxLevel: 0,
    pilotDist: 3, pilotPan: 0, pilotDop: 1, helmet: 0, listener: L,
    season: { summer: 1, autumn: 0, winter: 0, spring: 0, waterFlow: 0.75, snow: 0 }, seasonName: 'summer',
    comboMult: 1, flySpeed: 0, gust: 0
  };
  const sm = { mode: null, time: 0, crashAt: -100, jumpAt: -100, landAt: -100, bounces: 0, rest: false, stall: false, slowmo: false, prevView: null, rayFrame: 0, helm: 0, pilot: { x: 0, y: 0, z: 0, ok: false }, lastPause: false, menuSince: 0 };
  const hit = { l: null, r: null, c: null };
  const hitPool = { l: { x: 0, y: 0, z: 0 }, r: { x: 0, y: 0, z: 0 }, c: { x: 0, y: 0, z: 0 } };
  const RAY_DIRS = Array.from({ length: 8 }, () => [null, 0, 0, 0]);
  const setD = (i, side, x, y, z) => { const r = RAY_DIRS[i]; r[0] = side; r[1] = x; r[2] = y; r[3] = z; };

  function logEvent(kind, detail) {
    if (log.length > 400) log.shift();
    log.push({ t: ctx ? ctx.currentTime : 0, kind, detail });
  }

  function build() {
    prepare();
    chain = createChain(ctx, rnd, raw.ir);
    voices = createVoices(ctx, 64);
    kit = createKit(ctx, chain, rnd, voices);
    kit.sync = offline;
    kit.toBuf = (d, rate) => toBuffer(ctx, [d], rate);
    kit.B.white = toBuffer(ctx, raw.white);
    kit.B.pink = toBuffer(ctx, raw.pink);
    kit.B.brown = toBuffer(ctx, raw.brown);
    kit.B.pinkL = toBuffer(ctx, raw.pinkL);
    kit.B.brownL = toBuffer(ctx, raw.brownL);
    kit.B.slow = toBuffer(ctx, raw.slow, 3000);
    raw = null;
    set = createSetter(ctx);
    flight = createFlight(kit, set);
    canopy = createCanopy(kit, set, { beats: options.deployBeats || attached.deployBeats });
    world = createWorld(kit, set);
    score = createScore(kit, set);
    voice = createVoice(kit, { base: options.voiceBase });
    vario = createVario(kit);
    if (options.voice !== false) voice.load();
    score.prewarm(S.seasonName);
    canopy.prewarm();
    world.prewarm();
    applyVolumes();
    chain.setMaster(vols.master);
    chain.setMuted(muted);
    setQuality(quality);
    attachSources();
  }

  function applyVolumes() {
    if (!chain) return;
    chain.setVolume('flight', vols.effects);
    chain.setVolume('fx', vols.effects);
    chain.setVolume('world', vols.ambience);
    chain.setVolume('music', vols.music);
    chain.setVolume('ui', vols.ui);
  }

  const pools = { cows: [], flocks: [], sounds: [], heli: [] };
  function pooled(fn, key, max) {
    return () => {
      const out = pools[key];
      out.length = 0;
      const r = fn(out, max);
      return Array.isArray(r) ? r : out;
    };
  }
  function attachSources() {
    if (!world) return;
    const w = attached.water, li = attached.life, inf = attached.infra;
    const lifeSounds = li && typeof li.sounds === 'function' ? pooled((o, m) => li.sounds(o, m), 'sounds', 16) : null;
    world.attach({
      terrain: attached.terrain,
      falls: w && typeof w.falls === 'function' ? () => w.falls() : null,
      river: w && w.riverPath ? w.riverPath : null,
      cows: li && typeof li.cows === 'function' ? pooled((o) => li.cows(o), 'cows') : null,
      birds: li && typeof li.flocks === 'function' ? pooled((o) => li.flocks(o), 'flocks') : null,
      heli: lifeSounds ? () => { const h = pools.heli; h.length = 0; for (const x of lifeSounds()) if (x && (x.kind === 'heli' || x.kind === 'eagle')) h.push(x); return h; } : null,
      trains: inf && typeof inf.trains === 'function' ? () => inf.trains() : null,
      cables: inf && typeof inf.cabins === 'function' ? () => inf.cabins() : inf && typeof inf.gondolas === 'function' ? () => inf.gondolas() : null,
      towers: inf && typeof inf.towers === 'function' ? () => inf.towers() : null,
      church: attached.church || null
    });
  }

  function attach(o = {}) {
    for (const k of Object.keys(o)) attached[k] = o[k];
    if (o.run && typeof o.run.on === 'function') {
      unsubs.push(o.run.on((e) => runEvent(e)));
    }
    if (o.tricks && typeof o.tricks.onEvent === 'function') {
      unsubs.push(o.tricks.onEvent((e) => trickEvent(e)));
    } else if (o.tricks && typeof o.tricks.on === 'function') {
      unsubs.push(o.tricks.on((e) => trickEvent(e)));
    }
    if (o.deployBeats && canopy) canopy.setBeats(o.deployBeats);
    if (o.life && typeof o.life.on === 'function') {
      try { const u = o.life.on('scatter', (e) => { if (live() && world) world.scatter(e); }); if (typeof u === 'function') unsubs.push(u); } catch (_) {}
    }
    attachSources();
  }

  function live() {
    return !!ctx && !!chain && (offline || ctx.state === 'running');
  }
  const early = [];
  function flushEarly() {
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    while (early.length) { const e = early.shift(); if (now - e.at < 400) trigger(e.name, e.data); }
  }

  function reward(db = 3) { chain.duck('flight', db, 0.15, { lead: 0.02, attack: 0.03, release: 0.25 }); }

  function runEvent(e) {
    if (!live() || !e || S.replay) return;
    const t = e.type;
    if (t === 'gate') {
      if (e.ok) {
        reward(3);
        kit.noise({ t: ctx.currentTime, dur: 0.38, buf: 'pink', type: 'bandpass', f: 700, f2: 2800, glide: 0.22, Q: 1.2, curve: shapeCurve(0.38, swell(0.3)), gain: 0.16, pan: -0.6, pan2: 0.6, panDur: 0.38, bus: 'fx', prio: 2 });
        score.accent('gate', { streak: e.streak, perfect: e.perfect });
      } else score.accent('gateMiss');
      logEvent('gate', e.ok ? 'ok' : 'miss');
    } else if (t === 'combo-level') { reward(3); score.accent('combo', { mult: e.mult }); }
    else if (t === 'bank') { reward(3); score.accent('bank', { mult: e.mult, pts: e.pts }); }
    else if (t === 'combo-lost') score.accent('comboLost');
    else if (t === 'near-miss') {
      const k = clamp01((7 - num(e.dist, 5)) / 6);
      const side = S.prox.l < S.prox.r ? -1 : S.prox.r < S.prox.l ? 1 : 0;
      const now = ctx.currentTime;
      reward(4);
      kit.noise({ t: now, dur: 0.17, buf: 'pink', type: 'bandpass', f: 2400, f2: 900, Q: 1.1, curve: shapeCurve(0.17, swell(0.25, 1.3)), gain: 0.35 + 0.35 * k, pan: side * 0.5, pan2: side * 0.95, panDur: 0.17, bus: 'fx', prio: 2 });
      kit.tone({ t: now, f: 62, f2: 44, glide: 0.12, attack: 0.002, decay: 0.07, gain: 0.25 + 0.3 * k, bus: 'fx', prio: 2 });
      score.accent('nearMiss');
      voice.cue('close', now, { dist: e.dist });
      logEvent('near-miss', e.dist);
    } else if (t === 'objective') { reward(3); score.accent('objective'); }
    else if (t === 'land' && e.bullseye) { sm.bullAt = ctx.currentTime; score.accent('bullseye'); }
    else if (t === 'close-pass') voice.cue('close', ctx.currentTime, { dist: e.dist });
    else if (t === 'poi' || t === 'pass' || t === 'discover') voice.cue('place', ctx.currentTime, e);
    else if (t === 'challenge' && e.state === 'done') voice.cue('challenge', ctx.currentTime, e);
    else if (t === 'flow' && e.on) voice.cue('flow', ctx.currentTime, e);
    else if (t === 'achievement' || t === 'tutor-done' || t === 'suit') { reward(3); score.accent('objective'); }
    else if (t === 'tutor') kit.tone({ t: ctx.currentTime + 0.01, f: 1318.5, attack: 0.002, decay: 0.05, gain: 0.035, bus: 'ui', prio: 2, wet: 0.15 });
    else if (t === 'speed') { reward(2); kit.noise({ t: ctx.currentTime, dur: 0.5, buf: 'pink', type: 'bandpass', f: 1200, f2: 2600, Q: 1.2, curve: shapeCurve(0.5, swell(0.4)), gain: 0.08, bus: 'fx', prio: 2 }); score.accent('nearMiss'); }
  }

  const cue = { name: null, next: 0, urgency: 0 };
  const DEPLOY_REARM = 6;
  function setCue(name, urgency = 0) {
    if (name && typeof name === 'object') { urgency = name.urgency; name = name.name; }
    const n = name === 'deploy' || name === 'canopy' ? 'deploy' : name === 'pullup' ? 'pullup' : null;
    if (n !== cue.name && ctx) {
      cue.next = ctx.currentTime + 0.02;
      if (n === 'deploy') { cue.urgentDone = false; cue.played = ctx.currentTime - (cue.lastDeploy == null ? -99 : cue.lastDeploy) < DEPLOY_REARM; }
    }
    cue.name = n;
    cue.urgency = clamp01(num(urgency, 0));
  }
  function cueTick(now) {
    if (!cue.name || S.replay || S.menu || S.paused || !(S.mode === 'wingsuit')) return;
    if (now < cue.next - 0.02) return;
    const t = Math.max(now, cue.next);
    if (cue.name === 'deploy') {
      const urgentNow = cue.urgency > 0.5;
      if (cue.played && (!urgentNow || cue.urgentDone)) { cue.next = t + 0.1; return; }
      if (cue.played) cue.urgentDone = true;
      if (!cue.played && urgentNow) cue.urgentDone = true;
      cue.played = true;
      cue.lastDeploy = t;
      kit.tone({ t, type: 'triangle', f: urgentNow ? 1046 : 880, attack: 0.004, hold: 0.05, decay: 0.012, gain: 0.07, lp: 3000, bus: 'ui', prio: 2 });
      cue.next = t + 0.1;
      chain.duck('flight', 4, 0.6, { lead: 0, attack: 0.05, release: 0.4 });
    } else {
      kit.tone({ t, type: 'square', f: 988, attack: 0.003, hold: 0.06, decay: 0.012, gain: 0.035, lp: 2600, bus: 'ui', prio: 2 });
      kit.tone({ t: t + 0.09, type: 'square', f: 740, attack: 0.003, hold: 0.06, decay: 0.012, gain: 0.035, lp: 2600, bus: 'ui', prio: 2 });
      cue.next = t + 0.333;
      chain.duck('flight', 4, 0.5, { lead: 0, attack: 0.05, release: 0.4 });
    }
  }

  function trickEvent(e) {
    if (!live() || !e || S.replay) return;
    if (e.type && e.type !== 'trick') {
      if (e.type === 'close-pass') voice.cue('close', ctx.currentTime, { dist: e.dist });
      else if (e.type === 'trick-start') flight.trickStart(e, ctx.currentTime);
      return;
    }
    voice.cue('trick', ctx.currentTime, e);
    reward(3);
    flight.trick({ name: e.name, dir: e.dir, quality: clamp01((e.chainMult || 1) * 0.6) }, ctx.currentTime);
    score.accent('trick', { chain: e.chain || 1 });
    logEvent('trick', e.name);
  }

  function surfaceAt(f) {
    const c = f && f.crash;
    if (c && c.surface === 'tree') return 'tree';
    const rs = f && f.result && f.result.surface;
    if (rs === 'water' || (c && c.surface === 'water')) return 'water';
    if (rs === 'roof' || rs === 'building' || rs === 'bridge' || (c && (c.surface === 'roof' || c.surface === 'building'))) return 'roof';
    const winter = S.season.winter > 0.5 || (S.season.snow > 0.5 && f && f.pos && f.pos.y > 1500);
    if (c && c.normal && c.normal.y < 0.75) return winter && c.normal.y > 0.5 ? 'snow' : 'rock';
    const t = attached.terrain;
    if (f && f.pos && t && t.getHeight) {
      const h = t.getHeight(f.pos.x, f.pos.z);
      const s = Math.abs(t.getHeight(f.pos.x + 2, f.pos.z) - h) + Math.abs(t.getHeight(f.pos.x, f.pos.z + 2) - h);
      if (s > 2.2) return winter ? 'snow' : 'rock';
      if (s > 1.1 && !winter) return 'gravel';
    }
    return winter ? 'snow' : 'grass';
  }

  const EV = {
    jump(t) { sm.jumpReq = t; },
    pushOff(t) {
      sm.jumpAt = t;
      voice.cue('jump', t, { agl: 300 });
      kit.noise({ t, dur: 0.18, buf: 'pink', type: 'bandpass', f: 2300, f2: 1300, Q: 0.9, curve: crackle(rnd, 0.18, 16, { shape: decayShape(5), grain: 0.003 }), gain: 0.4, bus: 'fx', wet: 0.1, prio: 2 });
      kit.tone({ t, f: 96, f2: 52, glide: 0.08, attack: 0.003, decay: 0.045, gain: 0.22, bus: 'fx', prio: 2 });
      kit.noise({ t, dur: 0.15, buf: 'pink', type: 'bandpass', f: 300, f2: 200, Q: 0.9, attack: 0.003, decay: 0.035, gain: 0.28, bus: 'fx', prio: 2 });
      kit.noise({ t: t + 0.03, dur: 0.4, buf: 'pink', type: 'bandpass', f: 1600, f2: 3400, Q: 0.7, attack: 0.06, decay: 0.09, gain: 0.14, bus: 'fx', prio: 2 });
      kit.noise({ t: t + 0.3, dur: 0.8, buf: 'pink', type: 'bandpass', f: 240, f2: 700, Q: 0.9, curve: flutterCurve(rnd, 0.8, 24, 9, swell(0.35), 2.5), gain: 0.5, bus: 'fx', prio: 2 });
      kit.noise({ t: t + 0.42, dur: 0.5, buf: 'brown', type: 'lowpass', f: 320, f2: 160, attack: 0.07, decay: 0.12, gain: 0.28, bus: 'fx', prio: 2 });
    },
    uiHover(t) {
      kit.tone({ t, f: 1760, attack: 0.001, decay: 0.012, gain: 0.03, bus: 'ui', prio: 2 });
      kit.noise({ t, dur: 0.02, buf: 'white', type: 'bandpass', f: 3600, Q: 1.4, attack: 0.0006, decay: 0.004, gain: 0.03, bus: 'ui', prio: 2 });
    },
    uiClick(t) {
      kit.noise({ t, dur: 0.02, buf: 'white', type: 'bandpass', f: 2600, Q: 1, attack: 0.0005, decay: 0.0035, gain: 0.07, bus: 'ui', prio: 2 });
      kit.tone({ t, type: 'triangle', f: 1174.7, attack: 0.002, decay: 0.035, gain: 0.06, lp: 4500, bus: 'ui', prio: 2 });
      kit.tone({ t: t + 0.04, f: 1760, attack: 0.002, decay: 0.06, gain: 0.05, bus: 'ui', prio: 2, wet: 0.15 });
    },
    uiBack(t) {
      kit.tone({ t, f: 880, f2: 587.3, glide: 0.07, attack: 0.002, decay: 0.05, gain: 0.06, lp: 3200, bus: 'ui', prio: 2 });
      kit.noise({ t, dur: 0.02, buf: 'white', type: 'bandpass', f: 3000, Q: 1, attack: 0.0006, decay: 0.004, gain: 0.03, bus: 'ui', prio: 2 });
    },
    uiSlide(t, d) {
      const v = clamp01(num(d && d.value, 0.5));
      kit.tone({ t, f: 880 * Math.pow(2, v), attack: 0.001, decay: 0.018, gain: 0.04, bus: 'ui', prio: 2 });
    },
    uiToggle(t, d) {
      const on = !(d && d.on === false);
      kit.tone({ t, f: on ? 1174.7 : 1760, attack: 0.001, decay: 0.03, gain: 0.05, bus: 'ui', prio: 2 });
      kit.tone({ t: t + 0.05, f: on ? 1760 : 1174.7, attack: 0.001, decay: 0.04, gain: 0.045, bus: 'ui', prio: 2 });
    },
    uiStart(t) {
      kit.noise({ t, dur: 0.9, buf: 'pink', type: 'bandpass', f: 400, f2: 1800, Q: 0.8, curve: shapeCurve(0.9, swell(0.7, 2)), gain: 0.1, bus: 'ui', prio: 2, wet: 0.2 });
      [62, 69, 74].forEach((m, i) => kit.tone({ t: t + 0.05 + i * 0.06, f: 440 * Math.pow(2, (m - 69) / 12), attack: 0.003, decay: 0.4, gain: 0.04, bus: 'ui', prio: 2, wet: 0.3 }));
    },
    pause(t) { kit.tone({ t, f: 740, f2: 587.3, glide: 0.12, attack: 0.004, decay: 0.12, gain: 0.05, bus: 'ui', prio: 2, wet: 0.2 }); },
    resume(t) { kit.tone({ t, f: 587.3, f2: 740, glide: 0.12, attack: 0.004, decay: 0.12, gain: 0.05, bus: 'ui', prio: 2, wet: 0.2 }); },
    slowmoIn(t) { kit.noise({ t, dur: 0.7, buf: 'brown', type: 'lowpass', f: 900, f2: 180, curve: shapeCurve(0.7, swell(0.15, 1.3)), gain: 0.22, bus: 'fx', prio: 2, wet: 0.2 }); },
    slowmoOut(t) { kit.noise({ t, dur: 0.5, buf: 'pink', type: 'bandpass', f: 300, f2: 1500, Q: 0.8, curve: shapeCurve(0.5, swell(0.7, 2)), gain: 0.12, bus: 'fx', prio: 2 }); },
    results(t) { kit.noise({ t, dur: 1.2, buf: 'pink', type: 'lowpass', f: 500, f2: 1600, curve: shapeCurve(1.2, swell(0.5)), gain: 0.06, bus: 'ui', prio: 2, wet: 0.4 }); },
    medal(t, d) { score.accent('medal', { medal: d && d.medal }); },
    countTick(t) { score.accent('tick'); },
    deployCue(t, d) { setCue(d && d.on === false ? null : 'deploy', d && d.urgency); },
    pullUpCue(t, d) { setCue(d && d.on === false ? null : 'pullup'); },
    record(t) { score.accent('record'); },
    gate(t) { score.accent('gate', {}); },
    gateMiss(t) { score.accent('gateMiss'); },
    canopy(t) { logEvent('deploy', null); },
    land(t) { pending.push('land'); },
    crash(t) { pending.push('crash'); }
  };

  function trigger(name, data) {
    if (!live()) {
      if ((createPending || (ctx && (resumePending || !chain))) && early.length < 4) early.push({ name, data, at: typeof performance !== 'undefined' ? performance.now() : 0 });
      else if (ctx && ctx.state === 'suspended' && !autoSuspended) stats.refusals++;
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(EV, name)) return;
    const now = ctx.currentTime;
    const gap = name === 'uiHover' || name === 'uiSlide' || name === 'countTick' ? 0.03 : name === 'deployCue' || name === 'pullUpCue' ? 0 : 0.08;
    const prev = sm['ev_' + name];
    if (prev !== undefined && now >= prev && now - prev < gap) return;
    sm['ev_' + name] = now;
    logEvent(name, data);
    EV[name](now + 0.005, data);
  }

  function listenerFrom(cam, dt) {
    if (!cam) { L.ok = false; return; }
    const p = cam.position, q = cam.quaternion;
    if (!p || !q) { L.ok = false; return; }
    const x = q.x, y = q.y, z = q.z, w = q.w;
    L.rx = 1 - 2 * (y * y + z * z); L.ry = 2 * (x * y + w * z); L.rz = 2 * (x * z - w * y);
    L.fx = -(2 * (x * z + w * y)); L.fy = -(2 * (y * z - w * x)); L.fz = -(1 - 2 * (x * x + y * y));
    if (L.init && dt > 0) {
      const k = 1 - Math.exp(-dt / 0.12);
      const vx = (p.x - L.x) / dt, vy = (p.y - L.y) / dt, vz = (p.z - L.z) / dt;
      if (Math.sqrt(vx * vx + vy * vy + vz * vz) < 300) { L.vx += (vx - L.vx) * k; L.vy += (vy - L.vy) * k; L.vz += (vz - L.vz) * k; }
      else { L.vx = L.vy = L.vz = 0; }
    }
    L.x = p.x; L.y = p.y; L.z = p.z; L.ok = true; L.init = true;
  }

  function castRays(f, terrain) {
    S.prox.l = S.prox.r = S.prox.c = FAR;
    hit.l = hit.r = hit.c = null;
    const pool = hitPool;
    if (!terrain || typeof terrain.getHeight !== 'function' || !f || !f.pos) return;
    const v = f.vel ? f.vel.length() : 0;
    let fx, fy, fz;
    if (v > 1) { fx = f.vel.x / v; fy = f.vel.y / v; fz = f.vel.z / v; }
    else { const h = num(f.heading, 0); fx = -Math.sin(h); fy = 0; fz = -Math.cos(h); }
    let sx = -fz, sz = fx;
    const sl = Math.sqrt(sx * sx + sz * sz) || 1;
    sx /= sl; sz /= sl;
    let ux = -sz * fy, uy = sz * fx - sx * fz, uz = sx * fy;
    const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    if (uy < 0) { ux = -ux; uy = -uy; uz = -uz; }
    const px = f.pos.x, py = f.pos.y, pz = f.pos.z;
    const D = RAY_DIRS;
    setD(0, 'l', -sx, 0, -sz); setD(1, 'l', -sx * 0.7 - ux * 0.7, -uy * 0.7, -sz * 0.7 - uz * 0.7); setD(2, 'l', fx * 0.55 - sx * 0.83, fy * 0.55, fz * 0.55 - sz * 0.83);
    setD(3, 'r', sx, 0, sz); setD(4, 'r', sx * 0.7 - ux * 0.7, -uy * 0.7, sz * 0.7 - uz * 0.7); setD(5, 'r', fx * 0.55 + sx * 0.83, fy * 0.55, fz * 0.55 + sz * 0.83);
    setD(6, 'c', -ux, -uy, -uz); setD(7, 'c', fx * 0.6 - ux * 0.8, fy * 0.6 - uy * 0.8, fz * 0.6 - uz * 0.8);
    for (let ri = 0; ri < 8; ri++) {
      const side = D[ri][0], dx = D[ri][1], dy = D[ri][2], dz = D[ri][3];
      let prev = 0;
      const best = S.prox[side];
      for (let i = 0; i < RAY_STEPS.length; i++) {
        const d = RAY_STEPS[i];
        if (d >= best) break;
        stats.rays++;
        if (terrain.getHeight(px + dx * d, pz + dz * d) >= py + dy * d) {
          let lo = prev, hi = d;
          for (let k = 0; k < 3; k++) {
            const m = (lo + hi) / 2;
            if (terrain.getHeight(px + dx * m, pz + dz * m) >= py + dy * m) hi = m; else lo = m;
          }
          if (hi < S.prox[side]) { S.prox[side] = hi; const o = pool[side]; o.x = px + dx * hi; o.y = py + dy * hi; o.z = pz + dz * hi; hit[side] = o; }
          break;
        }
        prev = d;
      }
    }
    if (f.agl !== undefined && Number.isFinite(f.agl) && f.agl < S.prox.c) { S.prox.c = Math.max(0, f.agl); const o = pool.c; o.x = px; o.y = py - f.agl; o.z = pz; hit.c = o; }
  }

  function readSeason() {
    const se = attached.season;
    const u = se && se.uniforms ? se.uniforms : attached.env && attached.env.season ? attached.env.season : null;
    if (u && u.weights && u.weights.value) {
      const w = u.weights.value;
      const sum = (w.x + w.y + w.z + w.w) || 1;
      S.season.summer = w.x / sum; S.season.autumn = w.y / sum; S.season.winter = w.z / sum; S.season.spring = w.w / sum;
    } else if (se && se.name) {
      for (const k of SEASON_KEYS) S.season[k] = k === se.name ? 1 : 0;
    }
    if (u && u.waterFlow) S.season.waterFlow = num(u.waterFlow.value, 0.75);
    if (u && u.snowAmount) S.season.snow = num(u.snowAmount.value, 0);
    let best = 'summer', bw = -1;
    for (const k of SEASON_KEYS) if (S.season[k] > bw) { bw = S.season[k]; best = k; }
    S.seasonName = se && se.name ? se.name : best;
  }

  function update(state, dt, view) {
    if (!state && !view) return;
    if (!live()) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const now = ctx.currentTime;
    dt = clamp(num(dt, 1 / 60), 0, 0.1);
    const st = state || {};
    const f = view && view.flyer ? view.flyer : null;
    const scr = view && view.screen ? view.screen : st.screen || 'play';
    S.screen = scr;
    S.paused = paused || scr === 'pause';
    S.menu = MENU_SCREENS.has(scr) && scr !== 'pause';
    S.results = !!(st.results || (attached.hud && attached.hud.resultsOpen));
    S.replay = !!(f && f.replay);
    S.timeScale = view && Number.isFinite(view.timeScale) ? view.timeScale : 1;
    S.slowmo = clamp01((1 - S.timeScale) / 0.6) * (S.paused ? 0 : 1);
    const mode = S.menu ? 'ready' : MODES.has(f ? f.mode : st.mode) ? (f ? f.mode : st.mode) : 'ready';
    S.mode = mode;
    S.free = !!(view && view.mode === 'free');
    S.lift = f ? num(f.lift, 0) : 0;
    if (f) {
      S.v = f.airspeed > 0 && !S.replay ? f.airspeed : f.vel ? f.vel.length() : num(f.speed, 0);
      S.alpha = num(f.alpha, 0.3); S.wing = num(f.wing, 0.75); S.bank = num(f.bank, 0); S.roll = num(f.roll, 0);
      S.stall = num(f.stall, 0); S.spin = num(f.spin, 0); S.gload = num(f.gload, 1); S.turb = num(f.turbulence, 0);
      S.canopy = num(f.canopy, 0);
      const cpT = num(f.canopyTime, S.canopy * 2.2);
      if (S.canopy >= 1) { if (sm.canFullT === undefined) sm.canFullT = cpT; } else sm.canFullT = undefined;
      S.canopyT = S.canopy < 1 ? S.canopy * 2.2 : 2.2 + Math.max(0, cpT - sm.canFullT);
      S.nearKind = f.near && f.near.kind ? f.near.kind : null;
      S.nearDist = f.near && Number.isFinite(f.near.dist) ? f.near.dist : Infinity;
    S.nearId = f.near && f.near.id !== undefined ? f.near.id : null;
      S.pitchBody = num(f.pitchBody, 0); S.yawBody = num(f.yawBody, 0); S.flipPrep = num(f.flipPrep, 0);
      S.brakeL = num(f.brakeL, 0); S.brakeR = num(f.brakeR, 0); S.flare = num(f.flare, 0);
      S.agl = num(f.agl, 1000); S.proximity = Number.isFinite(f.proximity) ? f.proximity : Infinity;
      const tNow = num(f.time, 0);
      S.cut = S.replay && (Math.abs(tNow - sm.time) > 0.6 || (sm.prevView !== null && sm.prevView !== S.replay));
      S.time = tNow;
      sm.time = tNow;
    } else {
      S.v = Math.max(0, num(st.speed, 0)); S.alpha = num(st.alpha, 0.3); S.wing = num(st.wing, 0.75); S.bank = num(st.bank, 0);
      S.canopy = clamp01(num(st.canopyOpen, 0)); S.canopyT = S.canopy * 2.2; S.agl = num(st.agl, 1000);
      S.proximity = Number.isFinite(st.proximity) ? st.proximity : Infinity; S.stall = 0; S.spin = 0; S.gload = 1; S.turb = 0; S.roll = 0;
      S.cut = false;
      S.time += dt;
    }
    if (S.menu) { S.v = 0; S.proximity = Infinity; }
    if (S.paused) S.v *= 0.6;
    sm.prevView = S.replay;
    if (S.spin) S.spinPhase = (S.spinPhase || 0) + S.spin * dt;
    if (attached.run && attached.run.combo) S.comboMult = num(attached.run.combo.mult, 1) * (attached.run.combo.active ? 1 : 0.6) || 1;
    readSeason();

    listenerFrom(view && view.camera, dt);
    const flying = !S.menu && (mode === 'wingsuit' || mode === 'canopy');
    if (f && f.pos && L.ok) {
      const dx = f.pos.x - L.x, dy = f.pos.y - L.y, dz = f.pos.z - L.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-3;
      S.pilotDist = d;
      S.pilotPan = clamp((dx * L.rx + dy * L.ry + dz * L.rz) / d, -1, 1);
      const vs = f.vel ? -(f.vel.x * dx + f.vel.y * dy + f.vel.z * dz) / d : 0;
      const vl = (L.vx * dx + L.vy * dy + L.vz * dz) / d;
      S.pilotDop = d > 6 ? clamp((343 + vl) / Math.max(150, 343 - vs), 0.75, 1.35) : 1;
    } else { S.pilotDist = 3; S.pilotPan = 0; S.pilotDop = 1; }
    S.pilotDop *= 1 - 0.28 * S.slowmo;
    S.flySpeed = flying ? S.v : 0;
    const rig = attached.camRig;
    const helmWant = !S.replay && !S.menu && rig && rig.mode === 'helmet' && mode === 'wingsuit' ? 1 : 0;
    sm.helm += (helmWant - sm.helm) * (1 - Math.exp(-dt / 0.15));
    S.helmet = sm.helm;

    if (flying && f) {
      sm.rayFrame++;
      if (sm.rayFrame % 2 === 0 || S.cut) castRays(f, attached.terrain);
      if (!attached.terrain) { S.prox.c = clamp(S.proximity, 0, FAR); }
      for (const side of ['l', 'r']) {
        const h = hit[side];
        if (h && L.ok) {
          const dx = h.x - L.x, dy = h.y - L.y, dz = h.z - L.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
          S.proxPan[side] = clamp((dx * L.rx + dy * L.ry + dz * L.rz) / d * 1.3, -1, 1);
        } else S.proxPan[side] = side === 'l' ? -0.85 : 0.85;
      }
      const m = Math.min(S.prox.l, S.prox.r, S.prox.c);
      S.proxLevel = smooth(40, 6, m) * smooth(14, 48, S.v);
    } else if (sm.mode === 'wingsuit' || sm.mode === 'canopy' || S.prox.c !== FAR) {
      S.prox.l = S.prox.r = S.prox.c = FAR; S.proxLevel = 0;
    }

    if (st.cue !== undefined) setCue(st.cue, st.cueUrgency);
    else if (attached.hud && 'cue' in attached.hud) setCue(attached.hud.cue);
    if (mode !== 'wingsuit' && cue.name) cue.name = null;
    cueTick(now);
    transitions(f, now);
    dropTick(f, now);
    voice.update(S, dt, now);
    vario.update(S, dt, now);
    flight.update(S, dt);
    canopy.update(S, dt);
    world.update(S, dt);
    score.update(S, dt);
    if (!attached.run && st.gateJustPassed === true) trigger('gate');
    else if (!attached.run && st.gateJustPassed === false) trigger('gateMiss');

    const pauseNow = S.paused;
    if (pauseNow !== sm.lastPause) {
      sm.lastPause = pauseNow;
      const lpF = chain.gameLP.frequency, g = chain.game.gain;
      lpF.cancelScheduledValues(now); g.cancelScheduledValues(now);
      lpF.setTargetAtTime(pauseNow ? 650 : chain.top, now, pauseNow ? 0.08 : 0.2);
      g.setTargetAtTime(pauseNow ? 0.3 : 1, now, pauseNow ? 0.08 : 0.2);
    }
    if (S.slowmo > 0.5 !== sm.slowmo && !S.replay && !S.menu) {
      sm.slowmo = S.slowmo > 0.5;
      trigger(sm.slowmo ? 'slowmoIn' : 'slowmoOut');
    } else if (S.replay || S.menu) sm.slowmo = S.slowmo > 0.5;

    if (t0) {
      const ms = performance.now() - t0;
      stats.updates++;
      stats.updateMs += (ms - stats.updateMs) * 0.02;
      if (ms > stats.updateMsMax) stats.updateMsMax = ms;
    }
  }

  function transitions(f, now) {
    const mode = S.mode;
    const prev = sm.mode;
    if (mode !== prev) {
      if (prev === 'ready' && mode === 'wingsuit' && !S.cut && !S.menu && !(f && f.runup) && !(f && f.drop) && now - sm.jumpAt > 0.4) EV.pushOff(now + 0.005);
      if (mode === 'crashed' && !S.cut) {
        sm.crashAt = now; sm.bounces = f && f.crash ? f.crash.bounces || 0 : 0; sm.rest = false;
        if (!pending.includes('crash')) pending.push('crash');
      }
      if (mode === 'landed' && !S.cut && !pending.includes('land')) pending.push('land');
      if (mode === 'ready') { flight.reset(); voice.reset(); sm.bounces = 0; sm.rest = false; }
      sm.mode = mode;
    }
    while (pending.length) {
      const p = pending.shift();
      if (p === 'crash' && now - sm.landAt > 0.3) {
        sm.landAt = now;
        canopy.crash({ speed: f && f.crash ? f.crash.speed : S.v }, now + 0.005, surfaceAt(f));
        voice.cue('crash', now + 0.005);
        crashMuffle(now);
        logEvent('crash', surfaceAt(f));
      } else if (p === 'land' && now - sm.landAt > 0.3) {
        sm.landAt = now;
        const r = f && f.result ? f.result : {};
        canopy.land({ quality: r.quality || (r.tree ? 'tree' : r.soft ? 'soft' : 'ok'), hs: r.hs, vs: r.vs }, now + 0.005, surfaceAt(f));
        voice.cue('land', now + 0.005, { quality: r.quality || (r.tree ? 'tree' : r.soft ? 'soft' : 'ok'), bullseye: now - (sm.bullAt || -100) < 1.5 });
        logEvent('land', r.quality);
      }
    }
    if (mode === 'crashed' && f && f.crash && !S.cut) {
      const b = f.crash.bounces || 0;
      if (b > sm.bounces) { sm.bounces = b; canopy.bounce({}, now + 0.005, surfaceAt(f)); }
      if (f.crash.rest && !sm.rest) { sm.rest = true; canopy.rest(now + 0.005, surfaceAt(f)); voice.cue('rest', now + 0.005); }
    }
    if (f && f.runup && mode === 'wingsuit' && !S.cut) {
      if (!sm.runup) { sm.runup = true; sm.stepNext = now; sm.jumpReq = 0; voice.cue('runup', now + 0.005); }
      if (now >= sm.stepNext) {
        canopy.footstep(now + 0.005, surfaceAt(f), 0.55 + 0.25 * clamp01(num(f.runup.v, 0) / 4.5), sm.stepSide = -(sm.stepSide || 0.12));
        sm.stepNext = now + Math.max(0.15, 0.3 - 0.03 * num(f.runup.v, 0));
      }
    } else if (sm.runup) {
      sm.runup = false;
      if (mode === 'wingsuit') EV.pushOff(now + 0.005);
    }
    if (sm.jumpReq && !(f && f.runup)) {
      if (now - sm.jumpReq < 0.3 && now - sm.jumpAt > 0.4) EV.pushOff(now + 0.005);
      sm.jumpReq = 0;
    }
    const stalled = mode === 'wingsuit' && S.stall > 0.35;
    if (stalled && !sm.stall && !S.cut) { flight.stall(now + 0.005); voice.cue('stall', now + 0.005); }
    sm.stall = stalled;
  }

  function dropTick(f, now) {
    const dr = f && f.drop && typeof f.drop === 'object' ? f.drop : null;
    const ext = attached.dropHeli;
    if (dr && !S.replay && !S.menu) {
      const dt0 = num(dr.t, 0);
      if (!sm.drop) {
        sm.drop = true;
        sm.dropWait = dt0 < 0;
        const h = num(f.heading, 0);
        sm.heli = { x: f.pos.x + Math.sin(h) * 1.5, y: f.pos.y + 3.2, z: f.pos.z + Math.cos(h) * 1.5, vx: -Math.sin(h), vz: -Math.cos(h), t0: now };
        if (!sm.dropWait) dropGo(now);
      } else if (sm.dropWait && dt0 >= 0) { sm.dropWait = false; dropGo(now); }
    } else sm.drop = false;
    let H = null;
    if (ext) { const p = typeof ext === 'function' ? ext() : ext; if (p && Number.isFinite(p.x)) H = p; }
    if (H) { S.dropHeli = S.dropHeli || {}; S.dropHeli.x = H.x; S.dropHeli.y = H.y; S.dropHeli.z = H.z; S.dropHeli.vx = 0; S.dropHeli.vz = 0; S.dropHeli.age = 0; }
    else if (sm.heli && !S.menu && S.mode !== 'ready' && now - sm.heli.t0 < 26) {
      S.dropHeli = S.dropHeli || {};
      S.dropHeli.x = sm.heli.x; S.dropHeli.y = sm.heli.y; S.dropHeli.z = sm.heli.z; S.dropHeli.vx = sm.heli.vx; S.dropHeli.vz = sm.heli.vz; S.dropHeli.age = now - sm.heli.t0;
    } else { S.dropHeli = null; if (sm.heli && (S.menu || S.mode === 'ready' || now - sm.heli.t0 >= 26)) sm.heli = null; }
  }
  function dropGo(now) {
    sm.jumpAt = now;
    voice.cue('jump', now + 0.05, { agl: 500 });
    kit.noise({ t: now, dur: 0.6, buf: 'pink', type: 'bandpass', f: 500, f2: 1600, Q: 0.8, curve: shapeCurve(0.6, swell(0.4, 1.6)), gain: 0.22, bus: 'fx', prio: 2 });
    logEvent('drop', null);
  }

  function crashMuffle(now) {
    if (S.paused) return;
    const fq = chain.gameLP.frequency;
    if (fq.cancelAndHoldAtTime) fq.cancelAndHoldAtTime(now); else { fq.cancelScheduledValues(now); fq.setValueAtTime(chain.top, now); }
    fq.setValueAtTime(chain.top, now + 0.3);
    fq.exponentialRampToValueAtTime(1500, now + 0.5);
    fq.setValueAtTime(1500, now + 1.0);
    fq.exponentialRampToValueAtTime(chain.top, now + 3.6);
  }

  function onVisibility() {
    if (!ctx || offline) return;
    if (document.hidden) {
      if (ctx.state === 'running') { autoSuspended = true; ctx.suspend().catch(() => {}); }
    } else if (autoSuspended) {
      autoSuspended = false;
      ctx.resume().then(() => { stats.resumes++; }, () => { stats.refusals++; });
    }
  }

  function createCtx() {
    if (options.context) ctx = options.context;
    else {
      const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
      if (!AC) return false;
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) {
        try { ctx = new AC(); } catch (e2) { ctx = null; return false; }
      }
    }
    offline = typeof ctx.startRendering === 'function';
    if (offline) build();
    else setTimeout(() => { if (!chain) { build(); if (ctx.state === 'running') flushEarly(); } }, 0);
    if (!offline && typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    return true;
  }

  function unlock() {
    if (!ctx) {
      const later = !options.context && typeof requestAnimationFrame === 'function' && typeof setTimeout === 'function';
      if (!later) { if (!createCtx()) return Promise.resolve(false); }
      else {
        if (!createPending) createPending = new Promise((res) => requestAnimationFrame(() => setTimeout(() => { const ok = createCtx(); createPending = null; res(ok ? unlock() : false); }, 0)));
        return createPending;
      }
    }
    if (!offline && ctx.state === 'suspended' && !(typeof document !== 'undefined' && document.hidden)) {
      autoSuspended = false;
      resumePending = true;
      return ctx.resume().then(() => { resumePending = false; stats.resumes++; if (!chain) build(); flushEarly(); return true; }, () => { resumePending = false; stats.refusals++; return false; });
    }
    return Promise.resolve(ctx.state !== 'closed');
  }

  function setVolume(v) { vols.master = clamp01(num(v, vols.master)); if (chain) chain.setMaster(vols.master); }
  function setVolumes(o = {}) {
    for (const k of Object.keys(vols)) if (typeof o[k] === 'number') vols[k] = clamp01(o[k]);
    if (typeof o.effects === 'number' && typeof o.ui !== 'number') vols.ui = clamp01(0.5 + 0.5 * o.effects);
    if (chain) { chain.setMaster(vols.master); applyVolumes(); }
  }
  let quality = 1;
  function setQuality(q) {
    quality = clamp(Math.round(num(q, 1)), 0, 2);
    if (!chain) return;
    try { chain.revHPOut(quality > 0); } catch (_) {}
    if (world) world.setQuality(quality);
  }
  function setMuted(m) { muted = !!m; if (chain) chain.setMuted(muted); }
  function setPaused(p) { paused = !!p; }

  const tap = { node: null, chunks: [], on: false };
  async function startTap() {
    if (!ctx || tap.on || typeof AudioWorkletNode === 'undefined') return false;
    const code = "class T extends AudioWorkletProcessor{process(i){const a=i[0];if(a&&a.length){this.port.postMessage([a[0].slice(),(a[1]||a[0]).slice()]);}else{this.port.postMessage([new Float32Array(128),new Float32Array(128)]);}return true}}registerProcessor('wl-tap',T);";
    const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(url);
    tap.node = new AudioWorkletNode(ctx, 'wl-tap', { channelCount: 2, channelCountMode: 'explicit', outputChannelCount: [2] });
    tap.chunks = [];
    tap.start = ctx.currentTime;
    tap.node.port.onmessage = (e) => tap.chunks.push(e.data);
    const silent = ctx.createGain(); silent.gain.value = 0;
    chain.out.connect(tap.node); tap.node.connect(silent); silent.connect(ctx.destination);
    tap.silent = silent;
    tap.on = true;
    return true;
  }
  function stopTap() {
    if (!tap.on) return null;
    try { chain.out.disconnect(tap.node); tap.node.disconnect(); tap.silent.disconnect(); } catch (_) {}
    tap.on = false;
    const n = tap.chunks.length * 128;
    const l = new Float32Array(n), r = new Float32Array(n);
    tap.chunks.forEach((c, i) => { l.set(c[0], i * 128); r.set(c[1], i * 128); });
    tap.chunks = [];
    return { l, r, sampleRate: ctx.sampleRate, start: tap.start };
  }

  function guard(fn, name) {
    return function () {
      try { return fn.apply(null, arguments); } catch (e) {
        stats.errors = (stats.errors || 0) + 1;
        if (stats.errors < 4 && typeof console !== 'undefined') console.warn('audio.' + name, e);
        return undefined;
      }
    };
  }

  return {
    unlock: guard(unlock, 'unlock'),
    update: guard(update, 'update'),
    event: guard(trigger, 'event'),
    attach: guard(attach, 'attach'),
    setVolume,
    setVolumes,
    setMuted,
    setPaused,
    setCue,
    setQuality,
    get volumes() { return Object.assign({}, vols); },
    get context() { return ctx; },
    get voice() { return voice; },
    get vario() { return vario; },
    get output() { return chain ? chain.out : null; },
    get state() { return { section: score ? score.state : null, mode: S.mode, screen: S.screen, prox: Object.assign({}, S.prox), proxPan: Object.assign({}, S.proxPan), helmet: S.helmet, season: S.seasonName, voices: voices ? voices.active : 0, ctxState: ctx ? ctx.state : 'none' }; },
    stats() { return Object.assign({}, stats, { voice: voice ? voice.stats : null, voices: voices ? Object.assign({ active: voices.active }, voices.stats) : null, baseLatency: ctx && ctx.baseLatency, outputLatency: ctx && ctx.outputLatency }); },
    debug: { log, startTap, stopTap, churchNow() { if (world) world.churchNow(); }, get chain() { return chain; }, get kit() { return kit; }, get S() { return S; } }
  };
}
