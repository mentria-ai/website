import { clamp, clamp01, smooth, shapeCurve, swell, crackle, flutterCurve, decayShape, hump, bag, createSleeper } from './core.js';
import { creak, impact, step, trickle } from './synth.js';

export const DEPLOY_BEATS = { throw: 0.077, pc: 0.176, bag: 0.286, lines: 0.55, snivel: 0.66, crack: 1.232, settle: 2.5 };
export const CANOPY_LEVELS = { wind: 0.2, flap: 0.11, line: 0.04, creak: 0.18, toggle: 0.12 };

export function createCanopy(kit, set, opts = {}) {
  const { ctx, chain, B, G, F, link, top } = kit;
  const W = CANOPY_LEVELS;
  const bus = chain.buses.flight;
  const sr = ctx.sampleRate;
  const N = {};
  N.windF = F('lowpass', 650, 0.6); N.windG = G(0);
  link(kit.loop(B.pink), N.windF, N.windG, bus.input);
  N.flapF = F('bandpass', 420, 0.9); N.flapAM = G(0.5); N.flapG = G(0);
  link(kit.loop(B.pink), N.flapF, N.flapAM, N.flapG, bus.input);
  link(kit.loop(B.slow, 0.5, 0.25), G(0.35), N.flapAM.gain);
  N.flapOsc = ctx.createOscillator(); N.flapOsc.type = 'triangle'; N.flapOsc.frequency.value = 4.2;
  link(N.flapOsc, G(0.14), N.flapAM.gain);
  N.flapOsc.start(0);
  N.lineF = F('bandpass', 610, 22); N.lineG = G(0);
  link(kit.loop(B.white), N.lineF, N.lineG, bus.input);

  const creakLen = [0.2, 0.32, 0.26, 0.42, 0.22, 0.36];
  const creakBag = bag(creakLen.length, kit.rnd);
  const creakBuf = (i) => kit.lazy('creak' + i, () => kit.toBuf(creak(sr, kit.rnd, creakLen[i])));
  const SURF = ['grass', 'snow', 'rock'];
  const stepBags = {};
  for (const s of SURF) stepBags[s] = bag(4, kit.rnd);
  const stepBuf = (s, i) => kit.lazy('step-' + s + i, () => kit.toBuf(step(sr, kit.rnd, s)));
  const impactBuf = (surface) => kit.lazy('impact-' + surface + (kit.rnd() < 0.5 ? 0 : 1), () => kit.toBuf(impact(sr, kit.rnd, surface)));
  const gravelBuf = () => kit.lazy('gravel', () => kit.toBuf(trickle(sr, kit.rnd)));
  function prewarm() {
    for (let i = 0; i < creakLen.length; i++) creakBuf(i);
    for (const s of SURF) for (let i = 0; i < 4; i++) stepBuf(s, i);
    for (const s of ['grass', 'rock', 'snow', 'tree']) { kit.lazy('impact-' + s + '0', () => kit.toBuf(impact(sr, kit.rnd, s))); kit.lazy('impact-' + s + '1', () => kit.toBuf(impact(sr, kit.rnd, s))); }
    gravelBuf();
  }

  const sleeper = createSleeper([[N.windG, bus.input], [N.flapG, bus.input], [N.lineG, bus.input]], 3);
  const beats = Object.assign({}, DEPLOY_BEATS, opts.beats || {});
  const sm = { mode: null, ct: 0, fired: new Set(), creakIn: 1, brakeL: 0, brakeR: 0, toggleAcc: 0, lastToggle: -10, gload: 1, flareFx: false, lastLand: -10, lastCrash: -10, lastBounce: -10 };

  function beat(name, now, S) {
    const k = clamp(S.speedAtDeploy / 45, 0.5, 1.3);
    if (name === 'throw') {
      kit.noise({ t: now, dur: 0.2, buf: 'pink', type: 'bandpass', f: 900, f2: 2200, glide: 0.12, Q: 1, curve: shapeCurve(0.2, swell(0.4)), gain: 0.22, pan: 0.35, bus: 'fx', prio: 2 });
      kit.noise({ t: now + 0.09, dur: 0.12, buf: 'white', type: 'bandpass', f: 1800, Q: 0.8, curve: crackle(kit.rnd, 0.12, 8, { shape: decayShape(6), grain: 0.003 }), gain: 0.16, pan: 0.2, bus: 'fx', prio: 2 });
    } else if (name === 'pc') {
      kit.noise({ t: now, dur: 0.45, buf: 'pink', type: 'bandpass', f: 520, f2: 900, Q: 1.1, curve: flutterCurve(kit.rnd, 0.45, 22, 34, swell(0.3), 2), gain: 0.2 * k, pan: 0.1, bus: 'fx', prio: 2 });
      kit.noise({ t: now + 0.05, dur: 0.3, buf: 'white', type: 'bandpass', f: 2600, f2: 1800, Q: 2.2, curve: shapeCurve(0.3, hump), gain: 0.05, bus: 'fx', prio: 2 });
    } else if (name === 'bag') {
      kit.noise({ t: now, dur: 0.32, buf: 'white', type: 'bandpass', f: 1600, f2: 2400, Q: 0.8, curve: crackle(kit.rnd, 0.32, 40, { shape: (x) => 0.5 + 0.5 * x, grain: 0.0025, bed: 0.1 }), gain: 0.3, bus: 'fx', prio: 2 });
      kit.tone({ t: now + 0.02, f: 3150, attack: 0.001, decay: 0.03, gain: 0.03, bus: 'fx', prio: 2 });
      kit.noise({ t: now + 0.05, dur: 0.4, buf: 'pink', type: 'bandpass', f: 420, Q: 0.9, curve: crackle(kit.rnd, 0.4, 30, { shape: (x) => 0.4 + 0.6 * x, grain: 0.004 }), gain: 0.22, bus: 'fx', prio: 2 });
    } else if (name === 'lines') {
      kit.tone({ t: now, f: 132, f2: 118, glide: 0.25, attack: 0.002, decay: 0.12, gain: 0.07, type: 'triangle', bus: 'fx', prio: 2 });
      kit.tone({ t: now, f: 86, f2: 50, glide: 0.08, attack: 0.002, decay: 0.05, gain: 0.25, bus: 'fx', prio: 2 });
      kit.noise({ t: now, dur: 0.2, buf: 'white', type: 'bandpass', f: 2200, Q: 0.7, curve: shapeCurve(0.2, decayShape(18)), gain: 0.35, bus: 'fx', prio: 2 });
      kit.noise({ t: now, dur: 0.25, buf: 'pink', type: 'bandpass', f: 300, f2: 200, Q: 0.9, attack: 0.002, decay: 0.05, gain: 0.35, bus: 'fx', prio: 2 });
    } else if (name === 'snivel') {
      const d = Math.max(0.3, beats.crack - beats.snivel);
      kit.noise({ t: now, dur: d + 0.1, buf: 'pink', type: 'bandpass', f: 330, f2: 820, Q: 0.8, curve: flutterCurve(kit.rnd, d + 0.1, 16, 34, (x) => Math.pow(x, 0.8), 2), gain: 0.55 * k, bus: 'fx', prio: 2 });
      kit.noise({ t: now + 0.05, dur: d, buf: 'white', type: 'bandpass', f: 1700, f2: 2600, Q: 0.85, curve: crackle(kit.rnd, d, 60, { shape: (x) => 0.3 + 0.7 * x, grain: 0.0025, bed: 0.12 }), gain: 0.28 * k, bus: 'fx', prio: 2 });
    } else if (name === 'crack') {
      const g = clamp(0.6 + 0.5 * (k - 0.5), 0.6, 1.1) * 2.6;
      kit.tone({ t: now, f: 82, f2: 40, glide: 0.3, attack: 0.003, decay: 0.12, gain: 0.3 * g, bus: 'fx', wet: 0.2, prio: 2 });
      kit.noise({ t: now, dur: 0.5, buf: 'brown', type: 'lowpass', f: 700, f2: 160, attack: 0.003, decay: 0.09, gain: 0.35 * g, bus: 'fx', wet: 0.25, echo: 0.6, prio: 2 });
      kit.noise({ t: now, dur: 0.08, buf: 'white', type: 'bandpass', f: 1900, Q: 0.6, attack: 0.0008, decay: 0.02, gain: 1.0 * g, bus: 'fx', wet: 0.3, echo: 0.8, prio: 2 });
      kit.noise({ t: now + 0.004, dur: 0.3, buf: 'pink', type: 'bandpass', f: 480, Q: 0.7, attack: 0.002, decay: 0.1, gain: 0.85 * g, bus: 'fx', prio: 2 });
      kit.noise({ t: now, dur: 0.3, buf: 'pink', type: 'bandpass', f: 230, f2: 150, Q: 0.9, attack: 0.002, decay: 0.07, gain: 0.5 * g, bus: 'fx', prio: 2 });
      kit.noise({ t: now + 0.18, dur: 0.7, buf: 'white', type: 'bandpass', f: 2400, f2: 700, Q: 1.3, curve: crackle(kit.rnd, 0.7, 40, { shape: hump, grain: 0.006, bed: 0.5 }), gain: 0.12, pan: -0.2, pan2: 0.2, bus: 'fx', prio: 2 });
      kit.noise({ t: now + 0.1, dur: 1.3, buf: 'pink', type: 'bandpass', f: 400, f2: 330, Q: 0.9, curve: flutterCurve(kit.rnd, 1.3, 10, 4.5, decayShape(2.2), 1.5), gain: 0.18, bus: 'fx', prio: 2 });
    } else if (name === 'settle') {
      playCreak(now, 0.9, 0.85);
      playCreak(now + 0.22, 0.7, 1.1);
    }
  }

  function playCreak(t, g, rate = 1, pan) {
    kit.play(creakBuf(creakBag()), { t, gain: W.creak * g, rate: rate * (0.94 + kit.rnd() * 0.12), pan: pan === undefined ? (kit.rnd() - 0.5) * 0.6 : pan, bus: 'fx', prio: 1 });
  }

  function toggle(t, side, depth) {
    kit.noise({ t, dur: 0.14, buf: 'white', type: 'bandpass', f: 2600 + kit.rnd() * 600, f2: 1800, Q: 2.5, curve: shapeCurve(0.14, swell(0.3)), gain: W.toggle * depth, pan: side * 0.45, bus: 'fx', prio: 1 });
    kit.noise({ t: t + 0.03, dur: 0.18, buf: 'pink', type: 'bandpass', f: 700, Q: 1, curve: crackle(kit.rnd, 0.18, 10, { shape: decayShape(5), grain: 0.004 }), gain: W.toggle * 0.8 * depth, pan: side * 0.3, bus: 'fx', prio: 1 });
  }

  function splash(now, g) {
    kit.noise({ t: now, dur: 0.5, buf: 'pink', type: 'bandpass', f: 500, f2: 2200, glide: 0.12, Q: 0.7, curve: shapeCurve(0.5, decayShape(4)), gain: 0.42 * g, bus: 'fx', wet: 0.15, prio: 2 });
    kit.noise({ t: now + 0.03, dur: 1.1, buf: 'white', type: 'bandpass', f: 3200, f2: 1800, Q: 0.6, curve: crackle(kit.rnd, 1.1, 70, { shape: decayShape(2.6), grain: 0.004, bed: 0.35 }), gain: 0.22 * g, bus: 'fx', prio: 2 });
    kit.noise({ t: now, dur: 0.35, buf: 'brown', type: 'lowpass', f: 240, f2: 90, curve: shapeCurve(0.35, decayShape(6)), gain: 0.6 * g, bus: 'fx', prio: 2 });
    for (let i = 0; i < 5; i++) kit.tone({ t: now + 0.15 + i * (0.07 + kit.rnd() * 0.09), f: 500 + kit.rnd() * 500, f2: 900 + kit.rnd() * 700, glide: 0.04, attack: 0.003, decay: 0.03, gain: 0.03 * g, bus: 'fx', prio: 1 });
  }

  function land(e, now, surface) {
    if (now - sm.lastLand < 0.5) return;
    sm.lastLand = now;
    const q = e.quality || 'ok';
    const hs = clamp(e.hs === undefined ? 4 : e.hs, 0, 14);
    if (surface === 'water') {
      splash(now, q === 'hard' ? 1.2 : 1);
      for (let i = 0; i < 3; i++) kit.noise({ t: now + 0.6 + i * 0.42, dur: 0.3, buf: 'pink', type: 'bandpass', f: 900, f2: 500, Q: 0.8, curve: shapeCurve(0.3, swell(0.3)), gain: 0.14, pan: i % 2 ? 0.15 : -0.15, bus: 'fx', prio: 1 });
      kit.noise({ t: now + 0.5, dur: 1.6, buf: 'pink', type: 'bandpass', f: 800, f2: 380, Q: 0.7, curve: flutterCurve(kit.rnd, 1.6, 7, 2.5, hump, 1.3), gain: 0.1, bus: 'fx', prio: 1 });
      return;
    }
    if (surface === 'gravel') kit.play(gravelBuf(), { t: now + 0.04, gain: 0.32, rate: 1.1, bus: 'fx', prio: 1 });
    if (surface === 'roof') {
      kit.tone({ t: now, f: 130, f2: 85, glide: 0.08, attack: 0.002, decay: 0.07, gain: 0.3, bus: 'fx', prio: 2 });
      kit.noise({ t: now, dur: 0.25, buf: 'pink', type: 'bandpass', f: 420, Q: 1.4, curve: shapeCurve(0.25, decayShape(9)), gain: 0.35, bus: 'fx', wet: 0.1, prio: 2 });
    }
    const sf = SURF.includes(surface) ? surface : surface === 'gravel' || surface === 'roof' ? 'rock' : 'grass';
    const bagS = stepBags[sf];
    const pick = () => stepBuf(sf, bagS());
    if (q === 'tree') {
      kit.play(impactBuf('tree'), { t: now, gain: 0.5, bus: 'fx', wet: 0.15, prio: 2 });
      kit.noise({ t: now + 0.05, dur: 1.4, buf: 'pink', type: 'bandpass', f: 2600, f2: 1200, Q: 0.6, curve: crackle(kit.rnd, 1.4, 70, { shape: decayShape(2.2), grain: 0.005, bed: 0.25 }), gain: 0.16, bus: 'fx', prio: 2 });
      for (let i = 0; i < 3; i++) playCreak(now + 0.4 + i * 0.5, 0.8, 0.8);
      return;
    }
    const sea = sm.sea || {};
    if (sf === 'snow') {
      for (let i = 0; i < 2; i++) kit.tone({ t: now + 0.03 + i * 0.09, f: 1300 + kit.rnd() * 500, f2: 1700 + kit.rnd() * 400, glide: 0.05, attack: 0.004, decay: 0.03, gain: 0.025, type: 'triangle', bus: 'fx', prio: 1 });
      kit.noise({ t: now, dur: 0.6, buf: 'white', type: 'bandpass', f: 2600, f2: 1200, Q: 0.6, curve: shapeCurve(0.6, decayShape(5)), gain: 0.12, bus: 'fx', prio: 1 });
    } else if ((sea.autumn || 0) > 0.4) {
      kit.noise({ t: now + 0.02, dur: 0.7, buf: 'white', type: 'bandpass', f: 2400, f2: 1500, Q: 0.6, curve: crackle(kit.rnd, 0.7, 50, { shape: decayShape(3), grain: 0.004, bed: 0.15 }), gain: 0.14 * sea.autumn, bus: 'fx', prio: 1 });
    } else if ((sea.spring || 0) > 0.4) {
      kit.noise({ t: now + 0.01, dur: 0.3, buf: 'brown', type: 'lowpass', f: 600, f2: 250, curve: shapeCurve(0.3, decayShape(7)), gain: 0.25 * sea.spring, bus: 'fx', prio: 1 });
    }
    const hard = q === 'hard' ? 1 : 0;
    const g0 = q === 'soft' ? 0.8 : q === 'ok' ? 1.0 : 1.2;
    kit.play(impactBuf(sf), { t: now, gain: (0.4 + 0.45 * hard) * (surface === 'roof' ? 0.6 : 1), bus: 'fx', prio: 2, lp: hard ? 6000 : 3000 });
    kit.play(pick(), { t: now + 0.005, gain: g0, bus: 'fx', prio: 2 });
    kit.play(pick(), { t: now + 0.07, gain: g0 * 0.8, bus: 'fx', prio: 2, pan: 0.15 });
    const n = hard ? 2 : clamp(Math.round(hs / 1.4), 1, 6);
    let t = now + 0.32;
    for (let i = 0; i < n; i++) {
      const g = g0 * 0.75 * (1 - i / (n + 1));
      kit.play(pick(), { t, gain: g, rate: 0.95 + kit.rnd() * 0.1, pan: (i % 2 ? 0.12 : -0.12), bus: 'fx', prio: 1 });
      t += 0.27 + i * 0.03 + kit.rnd() * 0.03;
    }
    if (hard) kit.noise({ t: now + 0.06, dur: 0.7, buf: 'pink', type: 'bandpass', f: 900, f2: 400, Q: 0.6, curve: shapeCurve(0.7, decayShape(3.5)), gain: 0.2, bus: 'fx', prio: 2 });
    kit.noise({ t: now + 0.5, dur: 1.6, buf: 'pink', type: 'bandpass', f: 800, f2: 380, Q: 0.7, curve: flutterCurve(kit.rnd, 1.6, 7, 2.5, hump, 1.3), gain: 0.12, pan: 0.2, pan2: -0.1, panDur: 1.6, bus: 'fx', prio: 1 });
    kit.noise({ t: now + 0.8, dur: 1.2, buf: 'white', type: 'bandpass', f: 1900, f2: 1100, Q: 0.8, curve: crackle(kit.rnd, 1.2, 50, { shape: hump, grain: 0.004, bed: 0.2 }), gain: 0.08, pan: -0.1, bus: 'fx', prio: 1 });
  }

  function crash(e, now, surface) {
    if (now - sm.lastCrash < 0.5) return;
    sm.lastCrash = now;
    const sp = clamp((e.speed === undefined ? 40 : e.speed) / 60, 0.3, 1.4);
    const g = clamp(0.55 + 0.35 * sp, 0.6, 1) * 2.8;
    if (surface === 'water') splash(now, 1.4);
    const isf = surface === 'water' ? 'snow' : surface === 'gravel' || surface === 'roof' ? 'rock' : surface;
    kit.play(impactBuf(isf), { t: now, gain: g * (surface === 'water' ? 0.5 : 1), bus: 'fx', wet: 0.25, echo: 0.35, prio: 2 });
    kit.noise({ t: now, dur: 0.6, buf: 'brown', type: 'lowpass', f: 900, f2: 140, glide: 0.5, attack: 0.002, decay: 0.12, gain: 0.35 * g, bus: 'fx', wet: 0.3, prio: 2 });
    if (surface === 'snow') kit.noise({ t: now + 0.02, dur: 1.4, buf: 'white', type: 'bandpass', f: 3000, f2: 900, Q: 0.5, curve: shapeCurve(1.4, decayShape(2.5)), gain: 0.12, bus: 'fx', prio: 2 });
    else if (surface === 'rock') kit.play(gravelBuf(), { t: now + 0.25, gain: 0.35, bus: 'fx', prio: 1, wet: 0.2 });
    else if (surface === 'tree') kit.noise({ t: now + 0.05, dur: 1.4, buf: 'pink', type: 'bandpass', f: 2600, f2: 1100, Q: 0.6, curve: crackle(kit.rnd, 1.4, 80, { shape: decayShape(2), grain: 0.005, bed: 0.25 }), gain: 0.18, bus: 'fx', prio: 2 });
    else kit.noise({ t: now + 0.05, dur: 0.6, buf: 'pink', type: 'bandpass', f: 1100, f2: 500, Q: 0.6, curve: shapeCurve(0.6, decayShape(4)), gain: 0.18, bus: 'fx', prio: 2 });
    kit.noise({ t: now + 0.12, dur: 0.8, buf: 'pink', type: 'bandpass', f: 700, f2: 300, Q: 0.7, curve: crackle(kit.rnd, 0.8, 30, { shape: decayShape(3), grain: 0.006 }), gain: 0.2, bus: 'fx', prio: 2 });
  }

  function bounce(e, now, surface) {
    if (now - sm.lastBounce < 0.15) return;
    sm.lastBounce = now;
    if (surface === 'water') { splash(now, 0.6); return; }
    kit.play(impactBuf(surface === 'gravel' || surface === 'roof' ? 'rock' : surface), { t: now, gain: 0.32, rate: 1.1 + kit.rnd() * 0.15, bus: 'fx', prio: 1, lp: 3500 });
    kit.noise({ t: now, dur: 0.35, buf: 'pink', type: 'bandpass', f: 1300, f2: 600, Q: 0.7, curve: crackle(kit.rnd, 0.35, 16, { shape: decayShape(5), grain: 0.004 }), gain: 0.12, bus: 'fx', prio: 1 });
  }

  function rest(now, surface) {
    if (surface === 'rock' || surface === 'grass') kit.play(gravelBuf(), { t: now, gain: 0.18, rate: 0.9, bus: 'fx', prio: 1 });
  }

  function update(S, dt) {
    const now = ctx.currentTime;
    sm.sea = S.season;
    const can = S.mode === 'canopy';
    if (S.mode !== sm.mode) {
      if (S.mode === 'canopy' && !S.cut) { sm.fired.clear(); sm.ct = S.canopyT; S.speedAtDeploy = S.v; sm.speed = S.v; }
      if (S.mode === 'canopy' && S.cut) { sm.fired = new Set(Object.keys(beats).filter((b) => beats[b] <= S.canopyT)); sm.speed = S.v; }
      sm.mode = S.mode;
    }
    if (can) {
      S.speedAtDeploy = sm.speed || S.v;
      const ct = S.canopyT;
      if (!S.cut) {
        for (const [name, at] of Object.entries(beats)) {
          if (!sm.fired.has(name) && ct >= at && sm.ct <= at + 0.25) { sm.fired.add(name); beat(name, now, S); }
          else if (!sm.fired.has(name) && ct >= at) sm.fired.add(name);
        }
      }
      sm.ct = ct;
    }
    if (!sleeper.tick(can, dt)) { sm.brakeL = S.brakeL; sm.brakeR = S.brakeR; sm.gload = S.gload; return; }
    const open = can ? smooth(0.55, 1, S.canopy) : 0;
    const v = S.v;
    const gust = clamp(S.gust || 0, -2, 2);
    const flare = can ? clamp01(S.flare) : 0;
    const muteFar = clamp01((S.pilotDist - 8) / 40);
    const k = 1 - 0.85 * muteFar;
    set(N.windG.gain, W.wind * open * k * (0.35 + 0.65 * Math.min(1, v / 12)) * (1 + 0.25 * gust + 0.4 * flare), 0.15);
    set(N.windF.frequency, 380 + 30 * Math.min(v, 30) - 120 * flare, 0.2);
    set(N.flapG.gain, W.flap * open * k * (0.7 + 0.3 * clamp(gust, -1, 2) + 0.8 * flare + 1.2 * clamp01(S.stall)), 0.2);
    set(N.flapOsc.frequency, 3.2 + 0.15 * Math.min(v, 20) + 2.5 * flare + 3 * clamp01(S.stall), 0.4);
    set(N.lineG.gain, W.line * open * k * Math.min(1, v / 10) * (1 + 0.6 * flare), 0.3);
    if (can && open > 0.5 && !S.cut && dt > 0) {
      const dl = Math.abs(S.brakeL - sm.brakeL), dr = Math.abs(S.brakeR - sm.brakeR);
      sm.toggleAcc += dl + dr;
      if (sm.toggleAcc > 0.22 && now - sm.lastToggle > 0.28) {
        sm.lastToggle = now;
        toggle(now, S.brakeR - sm.brakeR > S.brakeL - sm.brakeL ? 1 : -1, clamp(sm.toggleAcc * 2, 0.5, 1));
        sm.toggleAcc = 0;
      }
      sm.toggleAcc *= Math.exp(-dt / 0.6);
      const dg = Math.abs(S.gload - sm.gload) / dt;
      sm.creakIn -= dt * (1 + 1.5 * clamp01(dg / 2) + 2 * Math.abs(S.brakeR - S.brakeL) + 2.5 * flare + 1.5 * clamp01(S.turb));
      if (sm.creakIn <= 0) {
        sm.creakIn = 1.6 + kit.rnd() * 3.2;
        playCreak(now, (0.5 + 0.5 * kit.rnd()) * k * (1 + 0.4 * flare), flare > 0.5 ? 0.8 : 1);
      }
      if (flare > 0.75 && !sm.flareFx) {
        sm.flareFx = true;
        kit.noise({ t: now, dur: 1.1, buf: 'pink', type: 'bandpass', f: 520, f2: 260, Q: 0.8, curve: shapeCurve(1.1, swell(0.35, 1.2)), gain: 0.16 * k, bus: 'fx', prio: 1 });
        playCreak(now + 0.05, 1, 0.7);
      } else if (flare < 0.3) sm.flareFx = false;
    }
    sm.brakeL = S.brakeL; sm.brakeR = S.brakeR; sm.gload = S.gload;
  }

  function footstep(t, surface, g, pan = 0) {
    const sf = SURF.includes(surface) ? surface : surface === 'gravel' || surface === 'roof' ? 'rock' : 'grass';
    kit.play(stepBuf(sf, stepBags[sf]()), { t, gain: g, rate: 0.95 + kit.rnd() * 0.1, pan, bus: 'fx', prio: 2 });
  }

  function setBeats(b) {
    if (!b || typeof b !== 'object') return;
    for (const k of Object.keys(DEPLOY_BEATS)) if (Number.isFinite(b[k])) beats[k] = b[k];
  }

  return { update, land, crash, bounce, rest, beat, beats, setBeats, footstep, prewarm, nodes: N };
}
