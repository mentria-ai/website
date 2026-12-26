import * as Classic from './renderer-classic.js';
import { GFX_CLASSIC, defaultGraphics as pickDefault } from './fx.js';

export const REALISTIC = 'realistic';
export const CLASSIC = GFX_CLASSIC;

const LOOK_URL = './look/renderer.js';
const SLOW_MS = 15000;
const SETTLE_MS = 350;
const DETAILS = ['low', 'medium', 'high'];

export function createRenderer(canvas) {
  const lostCbs = [], restoredCbs = [];
  let want = CLASSIC, choice = 'auto', status = null, playing = false;
  let classic = null, classicWorld = null;
  let world = null, worldId = '';
  let look = null, gpu = null, real = null, layer = null, realId = '', tier = -1, scale = 1;
  let phase = 'idle', progress = 0, token = 0, startedAt = 0, settle = 0, slow = false, shown = false, drop = false, weak = false, losses = 0, broken = false, pace = 0, probe = 0;

  canvas.addEventListener('webglcontextlost', () => { if (!shown) tell(lostCbs); });
  canvas.addEventListener('webglcontextrestored', () => { classicWorld = null; setTimeout(() => { if (!shown) tell(restoredCbs); }, 0); });

  function tell(list) { for (const f of list) { try { f(); } catch (_) {} } }
  function now() { return performance.now(); }
  function emit() { if (status) { try { status(state()); } catch (_) {} } }
  function state() {
    const busy = want === REALISTIC && phase === 'loading' && !slow;
    return { mode: want, phase, busy, progress, choice, tier: tier < 0 ? '' : DETAILS[tier], weak };
  }

  function useClassic() {
    if (!classic) {
      classic = Classic.createRenderer(canvas);
      if (classic && typeof classic.setGraphics === 'function') classic.setGraphics(GFX_CLASSIC);
    }
    if (classic && classicWorld !== world) { classicWorld = world; classic.compileWorld(world); }
    return classic;
  }

  function show(on) {
    shown = on;
    if (layer) layer.style.opacity = on ? '1' : '0';
  }

  function close() {
    if (real) real.dispose();
    if (layer) layer.remove();
    real = layer = null;
    realId = '';
    shown = false;
  }

  function fail(err) {
    try { console.warn('[phosphor] the realistic look could not start, using classic', err); } catch (_) {}
    close();
    phase = 'failed';
    useClassic();
    emit();
  }

  function pickTier() {
    if (choice === 'auto') { if (tier < 0) { tier = gpu.tier; scale = gpu.scale; } return; }
    tier = Math.max(0, DETAILS.indexOf(choice)); scale = 1;
  }

  async function start() {
    const mine = ++token;
    clearTimeout(settle);
    if (want !== REALISTIC || !world) return;
    phase = 'loading'; progress = 0; slow = false; startedAt = now();
    emit();
    try {
      if (!look) look = await import(LOOK_URL);
      if (mine !== token) return;
      if (!look.knows(worldId)) throw new Error('no realistic look for ' + worldId);
      if (!gpu) gpu = look.detectGpu();
      pickTier();
      if (real && (real.tier !== tier || real.lost)) close();
      if (!real) {
        layer = document.createElement('canvas');
        layer.className = 'ph-canvas ph-canvas--look';
        layer.setAttribute('aria-hidden', 'true');
        canvas.insertAdjacentElement('afterend', layer);
        layer.addEventListener('webglcontextlost', onLost);
        try { real = look.createReal(layer, tier); } catch (err) { broken = true; throw err; }
      }
      show(false);
      real.setScale(scale);
      const id = worldId, r = real;
      const ok = await r.load(id, world, (v) => { if (mine === token) { progress = v; emit(); } });
      if (mine !== token || real !== r) return;
      if (!ok) throw new Error('load stopped');
      realId = id;
      phase = 'ready';
      progress = 1;
      if (!(slow && playing)) show(true);
      emit();
      setTimeout(checkPace, 900);
    } catch (err) {
      if (mine === token) fail(err);
    }
  }

  function onLost(e) {
    if (!real || e.target !== layer) return;
    const was = shown;
    token++;
    phase = 'loading'; progress = 0;
    if (was) tell(lostCbs);
    if (++losses > 3) { broken = true; fail(new Error('graphics context lost')); tell(restoredCbs); return; }
    setTimeout(() => {
      close();
      start().then(() => { if (phase === 'ready' || phase === 'failed') tell(restoredCbs); });
    }, 600);
  }

  function compileWorld(def, id) {
    const same = def === world && id === worldId;
    world = def || null;
    worldId = id || '';
    if (want === REALISTIC && (phase !== 'failed' || (!same && !broken))) {
      if (same && (phase === 'loading' || (phase === 'ready' && realId === worldId))) return;
      clearTimeout(settle);
      token++;
      phase = 'loading'; progress = 0; slow = false; startedAt = now();
      show(false);
      emit();
      if (real) settle = setTimeout(start, SETTLE_MS); else start();
      return;
    }
    if (classic) useClassic();
  }

  function checkPace() {
    if (probe || playing || !real || choice !== 'auto') return;
    const gaps = [];
    let last = 0;
    const tick = (t) => {
      if (playing || !real) { probe = 0; return; }
      if (last) gaps.push(t - last);
      last = t;
      if (gaps.length < 18) { probe = requestAnimationFrame(tick); return; }
      probe = 0;
      gaps.sort((a, b) => a - b);
      pace = gaps[4];
    };
    probe = requestAnimationFrame(tick);
  }

  function govern() {
    if (choice !== 'auto' || !gpu || playing === drop) return;
    const d = drop ? { tier: -1 } : real.meter.decide(scale, gpu.scale, pace);
    if (!d) return;
    if (d.scale) { scale = d.scale; real.setScale(scale); return; }
    if (tier === 0) { if (real.mirror) real.setMirror(false); else if (!weak) { weak = true; emit(); } return; }
    drop = true;
    if (playing) return;
    drop = false;
    tier--; scale = 1;
    start();
  }

  function render(sc, dt) {
    if (want === REALISTIC && phase === 'ready' && real) {
      if (!shown && !playing) show(true);
      if (shown) { if (!probe || playing) real.render(sc, dt); govern(); return; }
    }
    if (want === REALISTIC && phase === 'loading' && !slow) {
      if (now() - startedAt < SLOW_MS) return;
      slow = true;
      emit();
    }
    const c = useClassic();
    if (c) c.render(sc, dt);
  }

  function setGraphics(next) {
    const mode = next === REALISTIC ? REALISTIC : CLASSIC;
    if (mode === want && phase !== 'failed') return want;
    want = mode;
    token++;
    clearTimeout(settle);
    if (mode === CLASSIC) { close(); phase = 'idle'; useClassic(); emit(); return want; }
    phase = 'idle'; weak = false; losses = 0; broken = false;
    if (world) start();
    return want;
  }

  function setDetail(next) {
    const v = DETAILS.indexOf(next) >= 0 ? next : 'auto';
    if (v === choice) return choice;
    choice = v; drop = false; weak = false;
    const before = tier;
    tier = -1;
    if (gpu) pickTier();
    if (want !== REALISTIC || !world || phase === 'failed') { emit(); return choice; }
    if (real && phase === 'ready' && tier === before) { real.setScale(scale); real.meter.reset(); emit(); return choice; }
    start();
    return choice;
  }

  function defaultGraphics() {
    let gl = null;
    try {
      if (navigator.connection && navigator.connection.saveData) return CLASSIC;
      gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return CLASSIC;
      const pick = pickDefault(gl), lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return pick === GFX_CLASSIC ? CLASSIC : REALISTIC;
    } catch (_) {
      return CLASSIC;
    }
  }

  function keep() {
    if (want !== REALISTIC || phase !== 'ready' || !look) return;
    look.keepOffline(worldId, tier);
  }

  return {
    compileWorld, render, setGraphics, setDetail, defaultGraphics, keep, state,
    resize() { if (classic) classic.resize(); },
    getGraphics: () => want === REALISTIC && phase !== 'failed' ? REALISTIC : CLASSIC,
    setPlaying(on) { playing = !!on; if (on && real) real.meter.clear(); else setTimeout(checkPace, 900); },
    onStatus(f) { status = typeof f === 'function' ? f : null; },
    onContextLost(f) { if (typeof f === 'function') lostCbs.push(f); },
    onContextRestored(f) { if (typeof f === 'function') restoredCbs.push(f); },
    muzzle() { const r = shown ? real : classic; return r && r.muzzle ? r.muzzle() : null; },
    real: () => real,
    pace: () => pace
  };
}
