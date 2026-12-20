import { clamp, clamp01, smooth, num, shapeCurve, swell, crackle, flutterCurve, decayShape, hump, createSleeper } from './core.js';

const VREF = 250 / 3.6;
const FAR = 80;
const SIDES = ['l', 'r', 'c'];

export const FLIGHT_LEVELS = {
  rumble: 0.54, body: 1.08, hiss: 0.11, whistle: 0.2, spread: 0.34, flutter: 0.2, helmet: 0.34,
  prox: 2.4, proxLow: 1.1, refl: 0.8, swirl: 0.14, passby: 0.55
};

export function createFlight(kit, set) {
  const { ctx, chain, B, G, F, P, loop, link, top } = kit;
  const W = FLIGHT_LEVELS;
  const bus = chain.buses.flight;
  const N = {};
  const srcs = [];
  const L = (buf, rate, off) => { const s = loop(buf, rate, off); srcs.push(s); return s; };

  N.bundle = G(1);
  N.ls = F('lowshelf', 220, 0.7); N.ls.gain.value = 0;
  N.hs = F('highshelf', 3400, 0.7); N.hs.gain.value = 0;
  N.pk = F('peaking', 950, 0.9); N.pk.gain.value = 0;
  N.lp = F('lowpass', top, 0.5);
  N.pan = P(0);
  N.level = G(1);
  link(N.bundle, N.ls, N.hs, N.pk, N.lp, N.pan, N.level, bus.input);
  N.wet = G(0);
  N.level.connect(N.wet); N.wet.connect(bus.wet);

  N.buffet = G(1);
  N.buffet.connect(N.bundle);
  N.buffetDepth = G(0);
  const slowA = loop(B.slow, 1, 0), slowB = loop(B.slow, 0.61, 0.4), slowC = loop(B.slow, 1.7, 0.7);
  link(slowA, N.buffetDepth, N.buffet.gain);

  const brown = L(B.brown, 1), pink = L(B.pink, 1), white = L(B.white, 1), pinkW = L(B.pink, 0.97), brownS = L(B.brown, 0.93), pinkF = L(B.pink, 1.03), brownH = L(B.brown, 1.05);
  N.rumbleF = F('lowpass', 100, 0.6); N.rumbleG = G(0);
  link(brown, N.rumbleF, N.rumbleG, N.buffet);
  N.bodyF = F('bandpass', 400, 0.6); N.bodyG = G(0);
  link(pink, N.bodyF, N.bodyG, N.buffet);
  N.hissHP = F('highpass', 2000, 0.6); N.hissLP = F('lowpass', 8000, 0.6); N.hissG = G(0);
  link(white, N.hissHP, N.hissLP, N.hissG, N.bundle);
  N.whF1 = F('bandpass', 1100, 16); N.whF2 = F('bandpass', 1650, 20); N.whG = G(0);
  link(pinkW, N.whF1, N.whG); link(pinkW, N.whF2, N.whG); N.whG.connect(N.bundle);
  N.spreadF = F('bandpass', 150, 1.1); N.spreadAM = G(0.7); N.spreadG = G(0);
  link(brownS, N.spreadF, N.spreadAM, N.spreadG, N.buffet);
  link(slowB, G(0.3), N.spreadAM.gain);
  N.flF = F('bandpass', 300, 1.2); N.flAM = G(0.5); N.flG = G(0);
  link(pinkF, N.flF, N.flAM, N.flG, N.bundle);
  N.flOsc = ctx.createOscillator(); N.flOsc.type = 'triangle'; N.flOsc.frequency.value = 20;
  link(N.flOsc, G(0.5), N.flAM.gain);
  link(slowC, G(3), N.flOsc.frequency);
  N.flOsc.start(0);
  N.helmF = F('lowpass', 150, 0.7); N.helmAM = G(0.6); N.helmG = G(0);
  link(brownH, N.helmF, N.helmAM, N.helmG, N.bundle);
  N.helmDepth = G(0);
  link(slowC, N.helmDepth, N.helmAM.gain);

  N.swirlF = F('bandpass', 700, 1.4); N.swirlG = G(0); N.swirlPan = P(0);
  link(L(B.pink, 1.01), N.swirlF, N.swirlG, N.swirlPan, bus.input);

  const prox = {};
  for (const side of SIDES) {
    const p = { pan: P(side === 'l' ? -0.85 : side === 'r' ? 0.85 : 0) };
    p.f = F('bandpass', 900, 1.0); p.g = G(0);
    link(L(B.pink, 1), p.f, p.g, p.pan);
    p.lowF = F('lowpass', 220, 0.7); p.lowG = G(0);
    link(L(B.brown, 1), p.lowF, p.lowG, p.pan);
    p.pan.connect(bus.input);
    p.reflIn = G(0);
    p.delay = ctx.createDelay(0.5);
    p.delay.delayTime.value = 0.2;
    p.reflPan = P(side === 'l' ? -0.7 : side === 'r' ? 0.7 : 0);
    N.bodyG.connect(p.reflIn); N.hissG.connect(p.reflIn); N.rumbleG.connect(p.reflIn);
    link(p.reflIn, p.delay, p.reflPan, bus.input);
    p.d = FAR; p.dPrev = FAR; p.close = 0; p.delayT = 0.2; p.trend = 0; p.lastPass = -10; p.min = FAR; p.max = FAR; p.armed = true;
    prox[side] = p;
  }

  const sleeper = createSleeper([[N.level, bus.input], [N.swirlPan, bus.input], ...SIDES.map((k) => [prox[k].pan, bus.input]), ...SIDES.map((k) => [prox[k].reflPan, bus.input])], 2.5);
  const sm = { gust: 0, gust2: 0, roll: 0, rollRate: 0, pb: 0, yb: 0, angRate: 0, wing: 0.75, lastWingFx: -10, prevMode: null, obs: null, obsLast: -10, lastSnap: -10, prep: 0, prepLast: -10, vNow: 0 };
  const HARD = new Set(['building', 'roof', 'bridge', 'cabin', 'train', 'gondola', 'chair']);
  const THIN = new Set(['cable', 'wire']);

  function snap(now, g, pan) {
    if (now - sm.lastSnap < 0.12) return;
    sm.lastSnap = now;
    g *= 3.4 * (0.5 + 0.7 * smooth(25, 85, sm.vNow || 0));
    kit.noise({ t: now, dur: 0.04, buf: 'white', type: 'bandpass', f: 1800 + kit.rnd() * 500, Q: 0.8, curve: shapeCurve(0.04, decayShape(4)), gain: 0.45 * g, pan: pan || 0, bus: 'fx', prio: 1 });
    kit.noise({ t: now, dur: 0.07, buf: 'white', type: 'bandpass', f: 2300 + kit.rnd() * 500, Q: 1.3, curve: crackle(kit.rnd, 0.07, 5, { shape: decayShape(3.5), grain: 0.003 }), gain: 0.55 * g, pan: pan || 0, bus: 'fx', prio: 1 });
    kit.noise({ t: now + 0.004, dur: 0.12, buf: 'brown', type: 'lowpass', f: 380, f2: 160, curve: shapeCurve(0.12, decayShape(10)), gain: 0.22 * g, pan: pan || 0, bus: 'fx', prio: 1 });
  }

  function obsPass(kind, dmin, v, now) {
    const near = clamp01(1 - dmin / 14);
    const k = clamp(v / VREF, 0.5, 1.3);
    const g = W.passby * Math.pow(near, 1.1) * smooth(18, 50, v);
    if (g < 0.01) return;
    const dur = clamp(0.5 - 0.22 * near, 0.26, 0.5);
    const sw = kit.rnd() < 0.5 ? -1 : 1;
    kit.noise({ t: now, dur, buf: 'pink', type: 'bandpass', f: 2300 * k, f2: 480 * k, glide: dur, Q: 1.1, curve: shapeCurve(dur, swell(0.4, 1.4)), gain: g, pan: 0.25 * sw, pan2: -0.35 * sw, panDur: dur, bus: 'flight', prio: 1 });
    if (HARD.has(kind) || kind === 'pylon') {
      const d = clamp(dmin, 1, 14);
      kit.noise({ t: now + (2 * d) / 343, dur: 0.09, buf: 'white', type: 'bandpass', f: 1800, f2: 1200, Q: 1, curve: shapeCurve(0.09, decayShape(8)), gain: 0.55 * g, pan: -0.2 * sw, bus: 'flight', wet: 0.15, prio: 1 });
      if (dmin < 6) kit.noise({ t: now + 0.01, dur: 0.3, buf: 'brown', type: 'lowpass', f: 300, f2: 120, curve: shapeCurve(0.3, decayShape(7)), gain: 1.1 * g, bus: 'flight', prio: 1 });
      if (kind === 'pylon') kit.tone({ t: now + 0.02, f: 1120, attack: 0.002, decay: 0.09, gain: 0.03 * near, bus: 'flight', prio: 1 });
    } else if (THIN.has(kind)) {
      kit.tone({ t: now, f: 2400 * k, f2: 1350 * k, glide: 0.28, attack: 0.01, decay: 0.06, gain: 0.05 * near, bus: 'flight', prio: 1 });
      kit.tone({ t: now, f: 140, attack: 0.02, decay: 0.12, gain: 0.06 * near, bus: 'flight', prio: 1 });
    } else if (kind === 'tree') {
      kit.noise({ t: now + 0.02, dur: 0.45, buf: 'white', type: 'bandpass', f: 3200, f2: 2200, Q: 0.8, curve: crackle(kit.rnd, 0.45, 26, { shape: hump, grain: 0.004, bed: 0.3 }), gain: 0.5 * g, pan: 0.2 * sw, bus: 'flight', prio: 1 });
    }
  }
  const gauss = () => { let u = 0; while (u === 0) u = kit.rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * kit.rnd()); };

  function passby(side, dmin, v, now) {
    const near = clamp01(1 - dmin / 24);
    const k = clamp(v / VREF, 0.5, 1.3);
    const g = W.passby * Math.pow(near, 1.2) * smooth(22, 55, v);
    if (g < 0.01) return;
    const sgn = side === 'l' ? -1 : side === 'r' ? 1 : 0;
    const dur = clamp(0.55 - 0.25 * near, 0.28, 0.55);
    kit.noise({ t: now, dur, buf: 'pink', type: 'bandpass', f: 2100 * k, f2: 520 * k, glide: dur, Q: 1.1, curve: shapeCurve(dur, swell(0.38, 1.4)), gain: g, pan: sgn * 0.45, pan2: sgn * 0.95, panDur: dur, bus: 'flight', prio: 1 });
    if (dmin < 7) kit.noise({ t: now + 0.02, dur: 0.4, buf: 'brown', type: 'lowpass', f: 260, f2: 110, curve: shapeCurve(0.4, decayShape(7)), gain: g * 1.4, pan: sgn * 0.6, bus: 'flight', prio: 1 });
  }

  function wingFx(open, rate, now) {
    if (now - sm.lastWingFx < 0.35) return;
    sm.lastWingFx = now;
    const k = clamp(rate / 3, 0.4, 1);
    if (open) {
      kit.noise({ t: now, dur: 0.32, buf: 'brown', type: 'lowpass', f: 180, f2: 90, curve: shapeCurve(0.32, decayShape(9)), gain: 0.5 * k, bus: 'fx', prio: 1 });
      kit.noise({ t: now + 0.01, dur: 0.22, buf: 'white', type: 'bandpass', f: 1500, f2: 900, Q: 0.8, curve: crackle(kit.rnd, 0.22, 14, { shape: decayShape(5), grain: 0.003 }), gain: 0.18 * k, bus: 'fx', prio: 1 });
    } else {
      kit.noise({ t: now, dur: 0.3, buf: 'pink', type: 'bandpass', f: 1300, f2: 600, Q: 0.9, curve: shapeCurve(0.3, swell(0.25)), gain: 0.16 * k, bus: 'fx', prio: 1 });
    }
  }

  function update(S, dt) {
    const now = ctx.currentTime;
    const flying = S.mode === 'wingsuit';
    if (!sleeper.tick(flying || S.mode === 'canopy' || S.v > 2, dt)) return;
    const suit = flying ? 1 : S.mode === 'canopy' ? clamp01(1 - S.canopy * 1.6) : 0;
    if (dt > 0) {
      sm.gust += (-sm.gust * dt) / 2.4 + Math.sqrt((2 * dt) / 2.4) * gauss();
      sm.gust2 += (-sm.gust2 * dt) / 0.5 + Math.sqrt((2 * dt) / 0.5) * gauss();
    }
    const gust = clamp(sm.gust, -2.5, 2.5);
    const v = S.v;
    sm.vNow = v;
    const prep = flying ? Math.abs(num(S.flipPrep, 0)) : 0;
    if (prep > 0.45 && sm.prep <= 0.45 && now - sm.prepLast > 0.6) {
      sm.prepLast = now;
      const sg = 0.55 * smooth(10, 40, v);
      if (sg > 0.02) {
        kit.noise({ t: now, dur: 0.18, buf: 'white', type: 'bandpass', f: 1700, f2: 1000, glide: 0.18, Q: 1.3, curve: shapeCurve(0.18, swell(0.35, 1.6)), gain: 2.4 * sg * (0.6 + 0.6 * smooth(25, 85, v)), bus: 'fx', prio: 1 });
        snap(now + 0.05, 0.45 * sg, 0);
      }
    }
    sm.prep = prep;
    const s = Math.min(v / VREF, 1.35);
    const se = s * (1 + 0.05 * gust) * suit;
    const w = S.wing;
    const fold = clamp01((0.5 - w) / 0.42);
    const spread = clamp01((w - 0.8) / 0.18);
    const hiA = clamp01((S.alpha - 0.33) / 0.2) * suit;
    const loA = clamp01((0.28 - S.alpha) / 0.24) * suit;
    const st = clamp01(S.stall) * suit;
    const ab = Math.min(1, Math.abs(S.bank) / 1.2) * suit;
    const helm = S.helmet;
    const T = 0.06;
    const tone = 1 + 0.12 * fold - 0.15 * spread;

    set(N.rumbleG.gain, W.rumble * Math.pow(se, 2.1) * (1 + 0.35 * hiA + 0.3 * spread - 0.35 * fold - 0.3 * st), T);
    set(N.rumbleF.frequency, (70 + 230 * se + 80 * hiA) * tone, 0.12);
    set(N.bodyG.gain, W.body * Math.pow(se, 1.9) * (1 + 0.15 * hiA - 0.2 * fold), T);
    set(N.bodyF.frequency, (280 + 1000 * Math.pow(se, 1.1)) * (1 - 0.15 * hiA + 0.12 * loA) * tone, 0.12);
    set(N.hissG.gain, W.hiss * Math.pow(se, 2.1) * (1 + 0.7 * loA + 0.5 * fold - 0.3 * hiA) * (1 - 0.5 * helm), T);
    set(N.hissHP.frequency, (1500 + 2400 * Math.min(1.2, se)) * tone, 0.12);
    set(N.hissLP.frequency, Math.min(top, 6000 + 4500 * Math.min(1, se)), T);
    const wf = (700 + 1150 * Math.min(1.25, se)) * (1 + 0.06 * clamp(sm.gust2, -2, 2)) + 160 * S.bank * suit;
    set(N.whF1.frequency, Math.max(300, wf), 0.12);
    set(N.whF2.frequency, Math.max(450, wf * 1.5), 0.12);
    set(N.whG.gain, W.whistle * Math.pow(se, 2) * (0.12 + 0.88 * fold + 0.25 * ab) * (1 + 0.3 * loA) * (1 - 0.6 * st), 0.1);
    set(N.spreadG.gain, W.spread * Math.pow(se, 2.2) * spread * (1 + 0.3 * hiA), 0.1);
    set(N.spreadF.frequency, 110 + 130 * Math.min(1.2, se), 0.1);
    set(N.flG.gain, W.flutter * smooth(0.3, 1.2, se) * (0.45 + 0.35 * hiA + 0.35 * spread + 0.45 * st) * (1 - 0.55 * fold), 0.08);
    set(N.flF.frequency, 210 + 260 * Math.min(1.2, se), T);
    set(N.flOsc.frequency, st > 0.2 ? 6 + 4 * se : 12 + 26 * Math.min(1.2, se), 0.15);
    const bd = 0.42 * smooth(0.25, 1, se) * (0.5 + 0.6 * hiA + 0.9 * st + 0.3 * ab) + 0.25 * clamp01(S.turb) * se + 0.05 * Math.max(0, gust) * se;
    set(N.buffetDepth.gain, Math.min(0.62, bd), 0.1);
    set(slowA.playbackRate, 0.7 + 1.7 * Math.min(1.2, se) + 1.2 * st, 0.2);
    set(N.helmG.gain, W.helmet * helm * Math.pow(se, 1.4) * (1 + 0.5 * hiA + 0.6 * st), 0.08);
    set(N.helmDepth.gain, 0.5 * helm, 0.2);
    set(slowC.playbackRate, 1.3 + 2.5 * Math.min(1.2, se), 0.2);
    set(N.ls.gain, 6 * helm, 0.15);
    set(N.hs.gain, -7 * helm, 0.15);
    set(N.pk.gain, 2.5 * helm, 0.15);

    const dop = clamp(S.pilotDop, 0.6, 1.6);
    for (const sN of srcs) set(sN.playbackRate, dop, 0.05);
    const far = clamp01((S.pilotDist - 5) / 60);
    set(N.level.gain, 1.3 * (1 - 0.35 * S.slowmo) * (far > 0 ? Math.pow(6 / Math.max(6, S.pilotDist), 0.85) : 1), 0.06);
    set(N.pan.pan, clamp(S.pilotPan * clamp01((S.pilotDist - 2) / 6) + 0.35 * Math.sin(S.spinPhase || 0) * clamp01(Math.abs(S.spin) / 2) * suit, -1, 1), 0.05);
    set(N.lp.frequency, Math.min(top, (far > 0 ? 17000 / (1 + S.pilotDist / 90) + 500 : top) * (1 - 0.6 * S.slowmo) + 300), 0.08);
    set(N.wet.gain, 0.35 * far, 0.2);

    if (dt > 0) {
      const r = num0(S.roll);
      let dr = r - sm.roll;
      if (dr > Math.PI) dr -= 2 * Math.PI; else if (dr < -Math.PI) dr += 2 * Math.PI;
      sm.roll = r;
      sm.rollRate += (clamp(dr / dt, -12, 12) - sm.rollRate) * (1 - Math.exp(-dt / 0.08));
      let dpb = num0(S.pitchBody) - sm.pb, dyb = num0(S.yawBody) - sm.yb;
      dpb -= Math.round(dpb / (2 * Math.PI)) * 2 * Math.PI; dyb -= Math.round(dyb / (2 * Math.PI)) * 2 * Math.PI;
      sm.pb = num0(S.pitchBody); sm.yb = num0(S.yawBody);
      const ang = Math.sqrt(sm.rollRate * sm.rollRate + Math.pow(clamp(dpb / dt, -12, 12), 2) + Math.pow(clamp(dyb / dt, -12, 12), 2) * 0.7);
      sm.angRate += (ang - sm.angRate) * (1 - Math.exp(-dt / 0.08));
      const rr = clamp01(sm.angRate / 5.5) * suit;
      set(N.swirlG.gain, W.swirl * rr * (0.4 + 0.6 * Math.min(1, s)) * (1 - 0.6 * far), 0.05);
      set(N.swirlF.frequency, 500 + 900 * rr * Math.min(1.2, s), 0.05);
      set(N.swirlPan.pan, clamp(Math.sin(r) * 0.8, -1, 1), 0.03);

      const dw = (w - sm.wing) / dt;
      if (flying && S.time > 0.6 && !S.cut) {
        if (dw > 1.6 && sm.wing < 0.72 && w >= 0.72) wingFx(true, dw, now);
        else if (dw < -1.6 && sm.wing > 0.45 && w <= 0.45) wingFx(false, -dw, now);
      }
      sm.wing = w;
    }

    const pv = smooth(14, 48, v) * (flying ? 1 : S.mode === 'canopy' ? 0.3 * suit + 0.12 : 0);
    const sc = Math.min(1, s);
    for (const side of SIDES) {
      const p = prox[side];
      const raw = side === 'c' ? clamp(Math.min(S.prox[side], Number.isFinite(S.nearDist) ? S.nearDist + (S.nearKind === 'tree' ? 4 : 1.5) : FAR), 0, FAR) : clamp(S.prox[side], 0, FAR);
      const prev = p.d;
      if (S.cut) { p.d = raw; p.close = 0; p.min = raw; p.armed = true; }
      else if (dt > 0) {
        p.d += (raw - p.d) * (1 - Math.exp(-dt / 0.07));
        p.close += ((prev - p.d) / dt - p.close) * (1 - Math.exp(-dt / 0.15));
      }
      const d = p.d;
      const near = clamp01(1 - d / 42), tight = clamp01(1 - d / 12);
      const ap = 1 + 0.3 * clamp01(p.close / 30);
      const lvl = (Math.pow(near, 1.4) * 0.7 + tight * tight * 0.8) * pv * ap;
      const dp = clamp(1 + p.close / 60, 0.75, 1.4) * dop;
      const sideK = side === 'c' ? 0.8 : 1;
      set(p.g.gain, W.prox * sideK * lvl * (0.55 + 0.45 * sc), 0.05);
      set(p.f.frequency, Math.min(top, (550 + 1500 * sc) * dp * (1 + 0.45 * tight)), 0.05);
      set(p.lowG.gain, W.proxLow * lvl * sc * (side === 'c' ? 1.2 : 0.8), 0.05);
      set(p.lowF.frequency, 140 + 120 * dp, 0.08);
      const pan = side === 'c' ? 0 : clamp(S.proxPan[side], -1, 1);
      set(p.pan.pan, pan, 0.06);
      set(p.reflPan.pan, pan * 0.8, 0.08);
      set(p.reflIn.gain, W.refl * Math.pow(near, 1.4) * pv * (side === 'c' ? 0.8 : 0.6), 0.06);
      const want = clamp((2 * d) / 343, 0.003, 0.24);
      p.delayT += clamp(want - p.delayT, -0.25 * dt, 0.25 * dt);
      set(p.delay.delayTime, p.delayT, 0.05);
      if (!S.cut && dt > 0 && flying && side !== 'c') {
        if (p.armed) {
          if (raw < p.min) p.min = raw;
          if (raw > p.min + 2.5 && p.min < 24) {
            if (now - p.lastPass > 0.35) { p.lastPass = now; passby(side, p.min, v, now); }
            p.armed = false;
            p.max = raw;
          }
        } else {
          if (raw > p.max) p.max = raw;
          if (raw < p.max - 4 || raw > 30) { p.armed = true; p.min = raw; }
        }
      }
    }
    const nd = Number.isFinite(S.nearDist) ? S.nearDist : Infinity;
    const nid = S.nearId === undefined ? null : S.nearId;
    const endObs = () => {
      const tree = sm.obs.kind === 'tree';
      if (sm.obs.min < (tree ? 7 : 12) && now - sm.obsLast > (tree ? 1.1 : 0.5) && flying) { sm.obsLast = now; obsPass(sm.obs.kind, sm.obs.min, v, now); }
      sm.obs = null;
    };
    if (sm.obs && nd < 16 && nid !== null && sm.obs.id !== null && nid !== sm.obs.id) endObs();
    if (!S.cut && flying && nd < 16) {
      if (!sm.obs) sm.obs = { min: nd, kind: S.nearKind, id: nid };
      else if (nd < sm.obs.min) { sm.obs.min = nd; sm.obs.kind = S.nearKind || sm.obs.kind; }
    }
    if (sm.obs && (!(nd < 16) || nd > sm.obs.min + 2.5)) endObs();
  }

  function trickStart(e, now) {
    const nm = String(e.name || '');
    const dur = clamp(Number.isFinite(e.dur) ? e.dur : 0.7, 0.3, 1.4);
    const d = e.dir || 1;
    if (nm === 'barrel-roll') {
      snap(now, 0.8, -0.4 * d);
      kit.noise({ t: now + 0.03, dur, buf: 'pink', type: 'bandpass', f: 800, f2: 1800, glide: dur * 0.5, Q: 1.2, curve: shapeCurve(dur, hump), gain: 0.13, pan: -0.6 * d, pan2: 0.6 * d, panDur: dur, bus: 'fx', prio: 1 });
    } else if (nm === 'front-flip' || nm === 'back-flip') {
      snap(now, 1.35, 0);
      kit.noise({ t: now + 0.03, dur, buf: 'pink', type: 'bandpass', f: nm === 'front-flip' ? 1500 : 650, f2: nm === 'front-flip' ? 600 : 1500, glide: dur, Q: 1.1, curve: shapeCurve(dur, swell(0.45, 1.3)), gain: 0.15, bus: 'fx', prio: 1 });
      kit.noise({ t: now + 0.05, dur: dur * 0.8, buf: 'brown', type: 'lowpass', f: 260, f2: 160, curve: shapeCurve(dur * 0.8, hump), gain: 0.25, bus: 'fx', prio: 1 });
    } else if (nm === 'flat-spin') {
      snap(now, 0.9, 0.5 * d);
      kit.noise({ t: now + 0.02, dur, buf: 'pink', type: 'bandpass', f: 1100, f2: 1400, Q: 1.3, curve: flutterCurve(kit.rnd, dur, 7, 5, hump, 1.6), gain: 0.14, pan: 0.8 * d, pan2: -0.8 * d, panDur: dur * 0.5, bus: 'fx', prio: 1 });
    } else if (nm === 'back-fly') snap(now, 0.6, 0);
  }

  function trick(e, now) {
    const q = clamp(e.quality === undefined ? 0.7 : e.quality, 0.2, 1);
    if (e.name === 'barrel-roll' || e.name === 'front-flip' || e.name === 'back-flip' || e.name === 'flat-spin') {
      snap(now, 0.55 + 0.35 * q, 0);
    } else if (e.name === 'back-fly') {
      kit.noise({ t: now, dur: 0.7, buf: 'pink', type: 'bandpass', f: 600, f2: 1200, Q: 1, curve: shapeCurve(0.7, swell(0.4)), gain: 0.1 * q, bus: 'fx', prio: 1 });
    } else if (e.name === 'flare-climb') {
      kit.noise({ t: now, dur: 1.0, buf: 'pink', type: 'bandpass', f: 1400, f2: 420, Q: 0.9, curve: shapeCurve(1, swell(0.2, 1.2)), gain: 0.12 * q, bus: 'fx', prio: 1 });
    } else if (e.name === 'tuck-dive') {
      kit.noise({ t: now, dur: 0.6, buf: 'white', type: 'bandpass', f: 2400, f2: 3400, Q: 3, curve: shapeCurve(0.6, swell(0.3)), gain: 0.05 * q, bus: 'fx', prio: 1 });
    }
  }

  function stall(now) {
    kit.noise({ t: now, dur: 0.9, buf: 'pink', type: 'bandpass', f: 380, f2: 260, Q: 0.9, curve: flutterCurve(kit.rnd, 0.9, 9, 5, swell(0.2, 1.3), 2.5), gain: 0.2, bus: 'fx', prio: 1 });
  }

  function reset() {
    for (const side of SIDES) { const p = prox[side]; p.d = FAR; p.close = 0; p.min = FAR; p.armed = true; }
    sm.rollRate = 0;
  }

  return { update, trick, trickStart, stall, reset, nodes: N };
}

function num0(x) { return typeof x === 'number' && Number.isFinite(x) ? x : 0; }
