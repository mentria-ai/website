import { clamp, clamp01, num, smooth, distGain, airCut, spatial, bag, shapeCurve, crackle, hump, lerp, createSleeper } from './core.js';
import { cowbell, churchBell, birdCall } from './synth.js';

export const WORLD_LEVELS = {
  air: 0.11, airWh: 0.07, high: 0.1, falls: 0.9, river: 0.4, train: 0.45, cable: 0.3,
  cow: 0.55, bird: 0.2, church: 0.8, insects: 0.03, drip: 0.045, rustle: 0.08
};

const CHURCH = { x: 1015, z: -3222 };
const FALL_SPEC = {
  Staubbach: { ref: 90, low: 0.7, mid: 1, spray: 1, rumble: 0.5 },
  Truemmelbach: { ref: 70, low: 1.2, mid: 0.8, spray: 0.4, rumble: 1.2 },
  Muerrenbach: { ref: 45, low: 0.6, mid: 0.9, spray: 0.8, rumble: 0.4 },
  Spissbach: { ref: 25, low: 0.4, mid: 0.8, spray: 0.7, rumble: 0.2 },
  'Wengen wall': { ref: 22, low: 0.4, mid: 0.8, spray: 0.7, rumble: 0.2 }
};
const FALLBACK_FALLS = [
  { name: 'Staubbach', x: 790, z: -2880 },
  { name: 'Truemmelbach', x: 1320, z: -420 },
  { name: 'Muerrenbach', x: 200, z: 1950 },
  { name: 'Spissbach', x: 680, z: -3330 },
  { name: 'Wengen wall', x: 1590, z: -1200 }
];

function asList(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  if (ArrayBuffer.isView(v)) {
    const out = [];
    for (let i = 0; i + 2 < v.length; i += 3) out.push({ x: v[i], y: v[i + 1], z: v[i + 2] });
    return out;
  }
  return [];
}

function call(fn) {
  try { return typeof fn === 'function' ? fn() : fn; } catch (_) { return null; }
}

function px(p) { return p ? (p.pos ? p.pos : p.position ? p.position : p) : null; }

export function createWorld(kit, set) {
  const { ctx, chain, B, G, F, P, link, top } = kit;
  const W = WORLD_LEVELS;
  const bus = chain.buses.world;
  const sr = ctx.sampleRate;
  const src = { terrain: null, falls: null, river: null, cows: null, birds: null, trains: null, cables: null, church: null, heli: null, towers: null };
  const towerAt = new Map();

  const N = {};
  N.mask = G(1);
  N.muffle = F('lowpass', top, 0.5);
  N.in = G(1);
  link(N.in, N.muffle, N.mask, bus.input);
  const wetIn = G(1);
  link(wetIn, bus.wet);

  N.airF = F('lowpass', 700, 0.6); N.airG = G(0);
  link(kit.loop(B.pinkL, 0.97), N.airF, N.airG, N.in);
  N.gustAM = G(1);
  N.airG.disconnect(); link(N.airG, N.gustAM, N.in);
  N.gustDepth = G(0.4);
  link(kit.loop(B.slow, 0.18, 0.1), N.gustDepth, N.gustAM.gain);
  N.whF = F('bandpass', 720, 8); N.whG = G(0);
  link(kit.loop(B.pinkL, 1.03), N.whF, N.whG, N.gustAM);
  N.highF = F('highpass', 2400, 0.6); N.highLP = F('lowpass', 6500, 0.6); N.highG = G(0);
  link(kit.loop(B.white), N.highF, N.highLP, N.highG, N.gustAM);

  function jit(src) {
    const g = G(0.035);
    link(kit.loop(B.slow, 0.3 + kit.rnd() * 0.2), g, src.playbackRate);
    return src;
  }

  function emitterSlot(kind) {
    const e = { kind, g: G(0), pan: P(0), lp: F('lowpass', top, 0.5), wet: G(0), srcs: [] };
    const lp = (buf, rate, off) => { const x = kit.loop(buf, rate, off); if (buf !== B.slow) e.srcs.push(x); return x; };
    link(e.g, e.lp, e.pan, N.in);
    e.pan.connect(e.wet); e.wet.connect(wetIn);
    if (kind === 'falls') {
      e.low = G(0); e.mid = G(0); e.spray = G(0); e.rum = G(0);
      link(jit(lp(B.brownL)), F('lowpass', 260, 0.7), e.low, e.g);
      link(jit(lp(B.pinkL)), F('bandpass', 900, 0.5), e.mid, e.g);
      link(lp(B.white), F('highpass', 2800, 0.6), F('lowpass', 7500, 0.6), e.spray, e.g);
      const am = G(0.7);
      link(jit(lp(B.brownL, 0.97)), F('lowpass', 110, 0.7), am, e.rum, e.g);
      link(lp(B.slow, 1.4), G(0.3), am.gain);
    } else if (kind === 'river') {
      e.mid = G(0); e.spray = G(0);
      const am = G(0.75);
      link(jit(lp(B.pinkL)), F('bandpass', 650, 0.6), e.mid, e.g);
      link(lp(B.white), F('bandpass', 2600, 0.9), am, e.spray, e.g);
      link(lp(B.slow, 3.2), G(0.25), am.gain);
    } else if (kind === 'train') {
      e.whine = ctx.createOscillator(); e.whine.type = 'sawtooth'; e.whine.frequency.value = 220;
      e.whineG = G(0);
      link(e.whine, F('lowpass', 900, 1.2), F('bandpass', 700, 1.5), e.whineG, e.g);
      e.whine.start(0);
      e.rumG = G(0);
      link(lp(B.brown), F('lowpass', 220, 0.7), e.rumG, e.g);
      e.clat = G(0); e.clatAM = G(0);
      link(lp(B.pink), F('bandpass', 1500, 1.2), e.clatAM, e.clat, e.g);
      e.clatOsc = ctx.createOscillator(); e.clatOsc.type = 'square'; e.clatOsc.frequency.value = 6;
      link(e.clatOsc, G(0.5), e.clatAM.gain);
      e.clatOsc.start(0);
    } else if (kind === 'heli' || kind === 'dropheli') {
      e.rotor = ctx.createOscillator(); e.rotor.type = 'triangle'; e.rotor.frequency.value = kind === 'dropheli' ? 21 : 19.5;
      const am = G(0.45), am2 = G(0.3);
      link(e.rotor, G(0.55), am.gain);
      link(e.rotor, G(0.7), am2.gain);
      e.rotor.start(0);
      e.thump = G(0); e.slap = G(0); e.whine = G(0);
      link(lp(B.pink), F('bandpass', 160, 1.1), am, e.thump, e.g);
      link(lp(B.white), F('bandpass', 900, 1.4), am2, e.slap, e.g);
      e.tw = ctx.createOscillator(); e.tw.type = 'sawtooth'; e.tw.frequency.value = 1150;
      link(e.tw, F('bandpass', 1150, 9), e.whine, e.g);
      e.tw.start(0);
      if (kind === 'dropheli') {
        e.wash = G(0);
        const wam = G(0.8);
        link(lp(B.brownL, 1.02), F('lowpass', 520, 0.6), wam, e.wash, e.g);
        link(e.rotor, G(0.2), wam.gain);
      }
    } else if (kind === 'cable') {
      e.hum = ctx.createOscillator(); e.hum.type = 'triangle'; e.hum.frequency.value = 96;
      e.humG = G(0);
      link(e.hum, F('lowpass', 420, 0.8), e.humG, e.g);
      e.hum.start(0);
      e.sing = G(0);
      link(lp(B.pink), F('bandpass', 380, 6), e.sing, e.g);
    }
    e.sleeper = createSleeper([[e.pan, N.in], [e.pan, e.wet]], 2);
    e.on = false;
    return e;
  }

  const fallSlots = [emitterSlot('falls'), emitterSlot('falls'), emitterSlot('falls')];
  const riverSlot = emitterSlot('river');
  const trainSlots = [emitterSlot('train')];
  const cableSlots = [emitterSlot('cable'), emitterSlot('cable')];
  const heliSlot = emitterSlot('heli');
  const dropSlot = emitterSlot('dropheli');
  let eagleIn = 4;

  const bellTones = [520, 590, 660, 720, 790, 860, 610, 690];
  const bellBuf = (i, strong) => kit.lazy('cowbell' + i + strong, () => kit.toBuf(cowbell(24000, kit.rnd, bellTones[i], strong ? 1 : 0.6), 24000));
  const CHURCH_F = [293.7, 370, 440];
  const churchBuf = (i) => kit.lazy('church' + i, () => kit.toBuf(churchBell(22050, kit.rnd, CHURCH_F[i]), 22050));
  const BIRDS = ['chough', 'trill', 'chirp', 'raven'];
  const birdBuf = (k, i) => kit.lazy('bird-' + k + i, () => kit.toBuf(birdCall(sr, kit.rnd, k)));
  const birdBags = {};
  for (const k of BIRDS) birdBags[k] = bag(4, kit.rnd);
  const SEA_AUDIO = { summer: { birds: 1, cows: 1, insects: 0.6, wind: 0.5 }, autumn: { birds: 0.4, cows: 0.5, insects: 0, wind: 0.6 }, winter: { birds: 0.15, cows: 0, insects: 0, wind: 0.7 }, spring: { birds: 1, cows: 0.6, insects: 0.3, wind: 0.5 } };
  const seaMix = (sea, key) => sea.summer * SEA_AUDIO.summer[key] + sea.autumn * SEA_AUDIO.autumn[key] + sea.winter * SEA_AUDIO.winter[key] + sea.spring * SEA_AUDIO.spring[key];
  function prewarm() {
    for (let i = 0; i < bellTones.length; i++) { bellBuf(i, 0); bellBuf(i, 1); }
    for (const k of BIRDS) for (let i = 0; i < 4; i++) birdBuf(k, i);
    for (let i = 0; i < 3; i++) churchBuf(i);
    insectsBuf();
  }

  const sp = { d: 0, pan: 0, front: 1 };
  const sm = { t: 0, accum: 0, cows: new Map(), birdIn: 3, churchIn: 45 + kit.rnd() * 45, peal: null, echoIn: 0, dripIn: 2, rustleIn: 3, herds: null, herdKey: '', listenerAgl: 100, lastPos: null, speed: 0 };

  function height(x, z) {
    const t = src.terrain;
    if (!t || typeof t.getHeight !== 'function') return 800;
    const h = t.getHeight(x, z);
    return Number.isFinite(h) ? h : 800;
  }

  function place(e, L, x, y, z, gain, ref, roll, wet, extraLp) {
    spatial(L, x, y, z, sp);
    const g = gain * distGain(sp.d, ref, roll);
    e.on = g > 0.0015;
    const behind = clamp01(-sp.front);
    set(e.g.gain, g, 0.25);
    set(e.pan.pan, sp.pan * 0.9, 0.15);
    set(e.lp.frequency, Math.min(top, airCut(sp.d, top) * (1 - 0.35 * behind) * (extraLp || 1)), 0.25);
    set(e.wet.gain, wet * clamp01(sp.d / 400), 0.4);
    if (e.srcs.length && Number.isFinite(L.vx)) {
      const d = sp.d || 1;
      const vt = (L.vx * (x - L.x) + L.vy * (y - L.y) + L.vz * (z - L.z)) / d;
      const rate = clamp((343 + vt) / 343, 0.82, 1.22);
      for (const src of e.srcs) set(src.playbackRate, rate, 0.12);
    }
    return g;
  }

  function silence(e) { set(e.g.gain, 0, 0.4); e.on = false; }

  function fallsList() {
    const fl = asList(call(src.falls));
    const out = [];
    if (fl.length) {
      for (const f of fl) {
        const b = f.base || f;
        if (!b || !Number.isFinite(b.x)) continue;
        out.push({ name: f.name || 'fall', x: b.x, y: Number.isFinite(b.y) ? b.y : height(b.x, b.z), z: b.z });
      }
    }
    if (!out.length) for (const f of FALLBACK_FALLS) out.push({ name: f.name, x: f.x, y: height(f.x, f.z) + 10, z: f.z });
    return out;
  }

  function nearestRiver(L) {
    const path = src.river;
    if (!path || !path.length) return null;
    let best = Infinity, bx = 0, bz = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const ax = a[0], az = a[1], dx = b[0] - ax, dz = b[1] - az;
      const l2 = dx * dx + dz * dz || 1;
      const u = clamp(((L.x - ax) * dx + (L.z - az) * dz) / l2, 0, 1);
      const x = ax + dx * u, z = az + dz * u;
      const d = (x - L.x) * (x - L.x) + (z - L.z) * (z - L.z);
      if (d < best) { best = d; bx = x; bz = z; }
    }
    return { x: bx, z: bz, y: height(bx, bz) + 1 };
  }

  function herdsFor(L) {
    const key = Math.round(L.x / 600) + ',' + Math.round(L.z / 600);
    if (key === sm.herdKey && sm.herds) return sm.herds;
    sm.herdKey = key;
    const out = [];
    let seed = (Math.round(L.x / 600) * 73856093) ^ (Math.round(L.z / 600) * 19349663);
    const r = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let k = 0; k < 14 && out.length < 3; k++) {
      const a = r() * Math.PI * 2, d = 140 + r() * 520;
      const x = L.x + Math.cos(a) * d, z = L.z + Math.sin(a) * d;
      const h = height(x, z);
      const sl = Math.abs(height(x + 8, z) - h) + Math.abs(height(x, z + 8) - h);
      if (h > 780 && h < 2000 && sl < 4.5) for (let c = 0; c < 3 + Math.floor(r() * 4); c++) out.push({ x: x + (r() - 0.5) * 40, y: h + 1, z: z + (r() - 0.5) * 40, herd: true });
    }
    sm.herds = out;
    return out;
  }

  function towerClatter(L, c, now) {
    const tw = asList(call(src.towers));
    if (!tw.length) return;
    const id = c.id !== undefined ? c.id : 'c';
    let near = false;
    for (const t of tw) {
      if (!t || !Number.isFinite(t.x)) continue;
      if (Math.abs(t.x - c.x) < 10 && Math.abs(t.z - c.z) < 10) { near = true; break; }
    }
    const was = towerAt.get(id) || false;
    towerAt.set(id, near);
    if (!near || was) return;
    spatial(L, c.x, c.y + 6, c.z, sp);
    const g = 0.5 * distGain(sp.d, 20, 1);
    if (g < 0.003) return;
    for (let k = 0; k < 6; k++) kit.noise({ t: now + k * (0.07 + kit.rnd() * 0.03), dur: 0.05, buf: 'white', type: 'bandpass', f: 1500 + kit.rnd() * 900, Q: 4, attack: 0.001, decay: 0.012, gain: g * (k < 3 ? 1 : 0.6), pan: sp.pan * 0.9, lp: airCut(sp.d, top), bus: 'world', wet: 0.3, echo: 0.2, prio: 0, dest: N.in });
    kit.noise({ t: now, dur: 0.6, buf: 'brown', type: 'lowpass', f: 180, curve: shapeCurve(0.6, hump), gain: g * 0.8, pan: sp.pan * 0.9, bus: 'world', prio: 0, dest: N.in });
  }

  function rayWall(x, y, z, dx, dz) {
    for (let d = 40; d <= 3000; d += d < 400 ? 25 : 60) if (height(x + dx * d, z + dz * d) > y) return d;
    return 3000;
  }

  function cows(L, S, now, dt, quiet) {
    let list = asList(call(src.cows));
    const winter = S.season.winter;
    if (!list.length && !src.cows && winter < 0.5 && L.ok) list = herdsFor(L);
    const near = [];
    for (const c of list) {
      const p = px(c);
      if (!p || !Number.isFinite(p.x)) continue;
      const dyc = (Number.isFinite(p.y) ? p.y : height(p.x, p.z)) - L.y;
      const d = Math.sqrt((p.x - L.x) ** 2 + dyc * dyc + (p.z - L.z) ** 2);
      if (d < 700) near.push({ p, c, d, id: c.id !== undefined ? c.id : Math.round(p.x * 7 + p.z * 13) });
    }
    near.sort((a, b) => a.d - b.d);
    const keep = new Set();
    for (let i = 0; i < Math.min(10, near.length); i++) {
      const n = near[i];
      keep.add(n.id);
      let st = sm.cows.get(n.id);
      if (!st) { st = { next: now + 0.5 + kit.rnd() * 6, bell: Math.abs(n.id | 0) % bellTones.length, burst: 0 }; sm.cows.set(n.id, st); }
      const act = Number.isFinite(n.c && n.c.bell) ? n.c.bell : 0.5;
      if (now >= st.next) {
        const y = Number.isFinite(n.p.y) ? n.p.y + 0.8 : height(n.p.x, n.p.z) + 0.8;
        spatial(L, n.p.x, y, n.p.z, sp);
        const g = W.cow * distGain(sp.d, 12, 1) * quiet * (src.cows ? 1 : seaMix(S.season, 'cows'));
        if (g > 0.002) {
          const strong = kit.rnd() < 0.35 ? 1 : 0;
          kit.play(bellBuf(st.bell, strong), { t: now, gain: g * (0.6 + 0.4 * kit.rnd()), rate: 0.98 + kit.rnd() * 0.04, pan: sp.pan * 0.85, lp: airCut(sp.d, top), bus: 'world', wet: 0.25, echo: 0.12, prio: 0 });
        }
        if (st.burst > 0) { st.burst--; st.next = now + 0.25 + kit.rnd() * 0.6; }
        else { st.burst = kit.rnd() < 0.3 + 0.5 * act ? 1 + Math.floor(kit.rnd() * 3) : 0; st.next = now + (2.5 + kit.rnd() * 9) / (0.4 + act); }
      }
    }
    for (const id of sm.cows.keys()) if (!keep.has(id)) sm.cows.delete(id);
  }

  function birdsTick(L, S, now, dt, quiet) {
    const sea = S.season;
    const rate = 0.2 + 0.6 * seaMix(sea, 'birds');
    sm.birdIn -= dt * rate;
    if (sm.birdIn > 0) return;
    sm.birdIn = 1.2 + kit.rnd() * 4;
    if (quiet < 0.05) return;
    const flocks = asList(call(src.birds));
    let x, y, z, kind;
    const roll = kit.rnd();
    if (flocks.length && roll < 0.6) {
      const f = px(flocks[Math.floor(kit.rnd() * flocks.length)]);
      if (!f || !Number.isFinite(f.x)) return;
      x = f.x + (kit.rnd() - 0.5) * 20; y = f.y + (kit.rnd() - 0.5) * 10; z = f.z + (kit.rnd() - 0.5) * 20;
      kind = f.kind === 'crow' ? 'raven' : 'chough';
    } else {
      const a = kit.rnd() * Math.PI * 2, d = 30 + kit.rnd() * 220;
      x = L.x + Math.cos(a) * d; z = L.z + Math.sin(a) * d;
      y = Math.max(height(x, z) + 4 + kit.rnd() * 20, L.y - 40 + kit.rnd() * 60);
      const lowland = sm.listenerAgl < 120 ? 1 : 0;
      const w = sea.winter;
      kind = w > 0.5 ? (kit.rnd() < 0.5 ? 'raven' : 'chough') : lowland && kit.rnd() < 0.55 + 0.3 * sea.spring ? (kit.rnd() < 0.6 ? 'trill' : 'chirp') : (kit.rnd() < 0.8 ? 'chough' : 'raven');
    }
    spatial(L, x, y, z, sp);
    const g = W.bird * distGain(sp.d, 15, 1) * quiet * (kind === 'raven' ? 0.8 : 1);
    if (g < 0.002) return;
    const reps = kind === 'chough' ? 1 + Math.floor(kit.rnd() * 3) : kind === 'chirp' ? 2 + Math.floor(kit.rnd() * 4) : 1;
    let t = now;
    for (let i = 0; i < reps; i++) {
      const buf = birdBuf(kind, birdBags[kind]());
      if (!buf) break;
      kit.play(buf, { t, gain: g * (0.7 + 0.3 * kit.rnd()), rate: 0.96 + kit.rnd() * 0.08, pan: sp.pan * 0.9, lp: airCut(sp.d, top), bus: 'world', wet: 0.3, prio: 0 });
      t += buf.duration + 0.08 + kit.rnd() * (kind === 'chirp' ? 0.12 : 0.5);
    }
  }

  function churchTick(L, S, now, dt, slow) {
    if (!sm.peal) {
      if (slow) sm.churchIn -= dt;
      if (sm.churchIn <= 0) {
        sm.churchIn = 140 + kit.rnd() * 160;
        const d = L.ok ? Math.sqrt((L.x - CHURCH.x) ** 2 + (L.z - CHURCH.z) ** 2) : 0;
        if (d < 7000) sm.peal = { until: now + 16 + kit.rnd() * 8, next: [now, now + 0.9, now + 1.6], gap: [2.3, 1.75, 1.35], start: now };
      }
      return;
    }
    const p = sm.peal;
    const cx = src.church ? src.church.x : CHURCH.x, cz = src.church ? src.church.z : CHURCH.z;
    const cy = src.church && Number.isFinite(src.church.y) ? src.church.y : height(cx, cz) + 25;
    spatial(L, cx, cy, cz, sp);
    for (let i = 0; i < 3; i++) {
      if (now >= p.next[i] && p.next[i] < p.until) {
        const cb = churchBuf(i);
        if (!cb) { p.next[i] += 0.5; continue; }
        const age = (now - p.start) / (p.until - p.start);
        const env = Math.min(1, age * 6) * Math.min(1, (1 - age) * 4 + 0.25);
        const g = W.church * distGain(sp.d, 180, 0.55) * env * (0.85 + 0.15 * kit.rnd());
        kit.play(cb, { t: Math.max(now, p.next[i]), gain: g, pan: sp.pan * 0.7, lp: Math.max(900, airCut(sp.d * 0.6, top)), bus: 'world', wet: 0.45, echo: 0.55, prio: 0 });
        p.next[i] += p.gap[i] * (0.97 + kit.rnd() * 0.06);
      }
    }
    if (now > p.until + 3) sm.peal = null;
  }

  function update(S, dt) {
    const now = ctx.currentTime;
    const L = S.listener;
    lastL = L;
    if (!L.ok) return;
    sm.t += dt;
    if (sm.lastPos && dt > 0) {
      const v = Math.sqrt((L.x - sm.lastPos.x) ** 2 + (L.y - sm.lastPos.y) ** 2 + (L.z - sm.lastPos.z) ** 2) / dt;
      sm.speed += (Math.min(v, 120) - sm.speed) * (1 - Math.exp(-dt / 0.3));
      if (v > 400) sm.speed = 0;
    }
    if (!sm.lastPos) sm.lastPos = { x: 0, y: 0, z: 0 };
    sm.lastPos.x = L.x; sm.lastPos.y = L.y; sm.lastPos.z = L.z;
    const sea = S.season;
    const flow = clamp01(sea.waterFlow);
    const ground = height(L.x, L.z);
    sm.listenerAgl = Math.max(0, L.y - ground);
    const groundK = 1 - smooth(25, 320, sm.listenerAgl);
    const speedK = S.flySpeed !== undefined ? S.flySpeed : sm.speed;
    const mask = 1 - 0.55 * smooth(15, 60, speedK);
    const slow = speedK < 25;
    set(N.mask.gain, mask * (S.menu ? 0.85 : 1), 0.3);
    const muffle = sea.winter * (0.55 + 0.45 * groundK) * clamp01(0.4 + sea.snow);
    set(N.muffle.frequency, Math.min(top, lerp(top, 2600, muffle)), 0.6);

    const gustK = 1 + 0.4 * sea.autumn - 0.25 * sea.winter;
    set(N.airG.gain, W.air * (0.85 + 0.15 * groundK) * gustK * (1 - 0.35 * sea.winter), 0.5);
    set(N.airF.frequency, 520 + 260 * gustK - 120 * sea.winter, 0.5);
    set(N.gustDepth.gain, 0.35 + 0.25 * sea.autumn, 0.5);
    set(N.whG.gain, W.airWh * (0.3 * sea.winter + 0.25 * sea.autumn + 0.1) * (1 - groundK * 0.5), 0.5);
    set(N.whF.frequency, 680 + 120 * sea.winter, 0.5);
    set(N.highG.gain, W.high * (1 - groundK) * (0.6 + 0.4 * sea.winter), 0.5);

    sm.accum += dt;
    if (sm.accum >= 1 / 15) {
      const step = sm.accum;
      sm.accum = 0;
      const fl = fallsList().map((f) => { const d = Math.sqrt((f.x - L.x) ** 2 + (f.y - L.y) ** 2 + (f.z - L.z) ** 2); return Object.assign(f, { d }); }).sort((a, b) => a.d - b.d);
      for (let i = 0; i < fallSlots.length; i++) {
        const e = fallSlots[i], f = fl[i];
        if (!f || f.d > 6000 || i > quality) { silence(e); continue; }
        const spec = FALL_SPEC[f.name] || FALL_SPEC.Spissbach;
        const k = W.falls * (0.12 + 0.88 * flow) * (1 - 0.6 * sea.winter);
        place(e, L, f.x, f.y, f.z, k, spec.ref, 1, 0.5);
        const near = clamp01(1 - f.d / 220);
        set(e.low.gain, spec.low * (0.6 + 0.4 * flow), 0.4);
        set(e.mid.gain, spec.mid * 0.6, 0.4);
        set(e.spray.gain, spec.spray * 0.35 * near * (1 - 0.7 * sea.winter), 0.4);
        set(e.rum.gain, spec.rumble * 0.5, 0.4);
      }
      const rp = nearestRiver(L);
      if (rp) {
        const dd = Math.sqrt((rp.x - L.x) ** 2 + (rp.y - L.y) ** 2 + (rp.z - L.z) ** 2);
        place(riverSlot, L, rp.x, rp.y, rp.z, W.river * (0.25 + 0.75 * flow) * (1 - 0.5 * sea.winter) * Math.sqrt(30 / Math.max(30, dd)), 1e6, 1, 0.2);
        set(riverSlot.mid.gain, 0.8, 0.5);
        set(riverSlot.spray.gain, 0.3 * clamp01(1 - dd / 150), 0.5);
      } else silence(riverSlot);
      const trains = asList(call(src.trains)).filter((t) => t && t.live !== false).map(px).filter((p) => p && Number.isFinite(p.x));
      trains.sort((a, b) => Math.sqrt((a.x - L.x) ** 2 + (a.z - L.z) ** 2) - Math.sqrt((b.x - L.x) ** 2 + (b.z - L.z) ** 2));
      for (let i = 0; i < trainSlots.length; i++) {
        const e = trainSlots[i], t = trains[i];
        if (!t) { silence(e); continue; }
        const y = Number.isFinite(t.y) ? t.y : height(t.x, t.z) + 2;
        const spd = Math.abs(Number.isFinite(t.speed) ? t.speed : 8);
        place(e, L, t.x, y + 2, t.z, W.train * clamp01(0.3 + spd / 10), 25, 1, 0.3);
        set(e.whine.frequency, 140 + spd * 18, 0.3);
        set(e.whineG.gain, 0.12 * clamp01(spd / 4), 0.3);
        set(e.rumG.gain, 0.9 * clamp01(spd / 6), 0.3);
        set(e.clat.gain, 0.35 * clamp01(spd / 3), 0.3);
        set(e.clatOsc.frequency, 1.5 + spd * 0.55, 0.3);
      }
      const cabs = asList(call(src.cables)).map(px).filter((p) => p && Number.isFinite(p.x));
      cabs.sort((a, b) => Math.sqrt((a.x - L.x) ** 2 + (a.y - L.y) ** 2 + (a.z - L.z) ** 2) - Math.sqrt((b.x - L.x) ** 2 + (b.y - L.y) ** 2 + (b.z - L.z) ** 2));
      for (let i = 0; i < cableSlots.length; i++) {
        const e = cableSlots[i], c = cabs[i];
        if (!c) { silence(e); continue; }
        const spd = Math.abs(Number.isFinite(c.speed) ? c.speed : 6);
        place(e, L, c.x, Number.isFinite(c.y) ? c.y : height(c.x, c.z) + 20, c.z, W.cable * clamp01(0.2 + spd / 8), 18, 1, 0.3);
        set(e.hum.frequency, 70 + spd * 6, 0.4);
        if (spd > 0.5 && i === 0) towerClatter(L, c, now);
        set(e.humG.gain, 0.5, 0.4);
        set(e.sing.gain, 0.6 * clamp01(spd / 6), 0.4);
      }
      const hl = asList(call(src.heli));
      let heli = null;
      for (const h of hl) {
        const p = px(h);
        if (!p || !Number.isFinite(p.x)) continue;
        if (h.kind === 'eagle') {
          eagleIn -= step;
          if (eagleIn <= 0 && (slow || S.menu)) {
            eagleIn = 7 + kit.rnd() * 12;
            spatial(L, p.x, p.y, p.z, sp);
            const b = birdBuf('chough', birdBags.chough());
            const g = W.bird * 1.2 * distGain(sp.d, 25, 1);
            if (b && g > 0.002) kit.play(b, { t: now, gain: g, rate: 1.25, pan: sp.pan * 0.9, lp: airCut(sp.d, top), bus: 'world', wet: 0.4, prio: 0 });
          }
        } else if (!heli) heli = { x: p.x, y: p.y, z: p.z, speed: h.speed };
      }
      if (heli) {
        place(heliSlot, L, heli.x, heli.y, heli.z, 0.5, 60, 1, 0.4);
        set(heliSlot.thump.gain, 0.9, 0.4);
        set(heliSlot.slap.gain, 0.25 * clamp01(1 - sp.d / 900), 0.4);
        set(heliSlot.whine.gain, 0.04 * clamp01(1 - sp.d / 600), 0.4);
      } else silence(heliSlot);
      const dh = S.dropHeli;
      if (dh && Number.isFinite(dh.x)) {
        const age = Math.max(0, num(dh.age, 0));
        const leave = clamp01((age - 18) / 6);
        const hx = dh.x + num(dh.vx, 0) * leave * leave * 40, hy = dh.y + leave * leave * 60, hz = dh.z + num(dh.vz, 0) * leave * leave * 40;
        place(dropSlot, L, hx, hy, hz, 0.9 * (1 - leave), 14, 1, 0.3);
        spatial(L, hx, hy, hz, sp);
        const near = clamp01(1 - sp.d / 40);
        set(dropSlot.thump.gain, 1.0, 0.3);
        set(dropSlot.slap.gain, 0.35 * clamp01(1 - sp.d / 700), 0.3);
        set(dropSlot.whine.gain, 0.06 * clamp01(1 - sp.d / 400), 0.3);
        set(dropSlot.wash.gain, 0.9 * near * near, 0.25);
      } else silence(dropSlot);
      for (const e of [...fallSlots, riverSlot, ...trainSlots, ...cableSlots, heliSlot, dropSlot]) e.sleeper.tick(e.on, step);
      sm.echoIn -= step;
      if (sm.echoIn <= 0) {
        sm.echoIn = 0.6;
        const y = Math.max(L.y, ground + 30);
        const dE = rayWall(L.x, y, L.z, 1, 0), dW = rayWall(L.x, y, L.z, -1, 0);
        const rightIsEast = L.rx >= 0;
        const dR = rightIsEast ? dE : dW, dL = rightIsEast ? dW : dE;
        const amt = clamp01(1.4 - (dL + dR) / 3000) * (1 - 0.5 * sea.winter);
        chain.setEcho((2 * dL) / 343, (2 * dR) / 343, 0.55 * amt);
      }
    }

    const quiet = (1 - 0.85 * smooth(18, 50, speedK));
    sm.lifeAcc = (sm.lifeAcc || 0) + dt;
    if ((slow || S.menu) && sm.lifeAcc >= 1 / 15) {
      cows(L, S, now, sm.lifeAcc, quiet * (S.menu ? 0.8 : 1));
      birdsTick(L, S, now, sm.lifeAcc, quiet);
      sm.lifeAcc = 0;
    } else if (!(slow || S.menu)) sm.lifeAcc = 0;
    churchTick(L, S, now, dt, slow || S.menu);

    if ((slow || S.menu) && groundK > 0.4) {
      if (sea.spring > 0.3) {
        sm.dripIn -= dt;
        if (sm.dripIn <= 0) {
          sm.dripIn = 0.6 + kit.rnd() * 2.5;
          const f = 1300 + kit.rnd() * 1500;
          kit.tone({ t: now, f, f2: f * 0.55, glide: 0.04, attack: 0.001, decay: 0.03, gain: W.drip * sea.spring * groundK, pan: (kit.rnd() - 0.5) * 1.4, bus: 'world', wet: 0.4, prio: 0, dest: N.in });
        }
      }
      if (sea.autumn > 0.3) {
        sm.rustleIn -= dt;
        if (sm.rustleIn <= 0) {
          sm.rustleIn = 2 + kit.rnd() * 5;
          const d = 0.8 + kit.rnd() * 1.2;
          kit.noise({ t: now, dur: d, buf: 'white', type: 'bandpass', f: 2600, f2: 1800, Q: 0.6, curve: crackle(kit.rnd, d, 50, { shape: hump, grain: 0.004, bed: 0.35 }), gain: W.rustle * sea.autumn * groundK, pan: (kit.rnd() - 0.5) * 1.2, bus: 'world', prio: 0, dest: N.in });
        }
      }
    }
    const insK = seaMix(sea, 'insects');
    if (insK > 0.05 && groundK > 0.2 && quality > 0 && ensureInsects()) set(insects.g.gain, W.insects * insK * groundK * (slow || S.menu ? 1 : 0.2), 0.8);
    else if (insects) set(insects.g.gain, 0, 0.8);
  }

  let insects = null;
  function insectsBuf() {
    return kit.lazy('insects', () => {
      const len = Math.round(sr * 5.3), d = new Float32Array(len);
      for (let c = 0; c < 5; c++) {
        const f = 4300 + kit.rnd() * 900, rate = 2.2 + kit.rnd() * 2.5, pulses = 3 + Math.floor(kit.rnd() * 3), off = kit.rnd();
        const amp = 0.4 + kit.rnd() * 0.6, w = 2 * Math.PI * f / sr, chirpLen = pulses * 0.018;
        let ph = 0;
        for (let i = 0; i < len; i++) {
          ph += w;
          const t = i / sr;
          const cyc = (t * rate + off) % 1;
          if (cyc >= chirpLen * rate) continue;
          const k = ((cyc / rate) % 0.018) / 0.018;
          const e = Math.sin(Math.PI * k);
          d[i] += amp * e * e * Math.sin(ph);
        }
      }
      let m = 0;
      for (let i = 0; i < len; i++) m = Math.max(m, Math.abs(d[i]));
      const fade = Math.round(sr * 0.2);
      for (let i = 0; i < len; i++) d[i] *= 0.8 / (m || 1);
      for (let i = 0; i < fade; i++) { const k = i / fade; d[i] = d[i] * k + d[len - fade + i] * (1 - k); }
      return kit.toBuf(d.subarray(0, len - fade));
    });
  }
  function ensureInsects() {
    if (insects) return insects;
    const buf = insectsBuf();
    if (!buf) return null;
    insects = { g: G(0) };
    link(kit.loop(buf), F('highpass', 2500, 0.6), insects.g, N.in);
    return insects;
  }

  let lastL = null;
  function scatter(e) {
    const L = lastL;
    if (!L || !L.ok || !e || !Number.isFinite(e.x)) return;
    const now = ctx.currentTime;
    spatial(L, e.x, Number.isFinite(e.y) ? e.y : height(e.x, e.z) + 10, e.z, sp);
    const g = distGain(sp.d, 20, 1);
    if (g < 0.02) return;
    const n = clamp(e.n || 8, 3, 30);
    kit.noise({ t: now, dur: 1.1, buf: 'pink', type: 'bandpass', f: 900, f2: 600, Q: 0.8, curve: crackle(kit.rnd, 1.1, Math.round(n * 6), { shape: (x) => Math.pow(1 - x, 1.5), grain: 0.012 }), gain: 0.25 * g, pan: sp.pan * 0.9, lp: airCut(sp.d, top), bus: 'world', prio: 1, dest: N.in });
    for (let i = 0; i < Math.min(4, Math.ceil(n / 5)); i++) {
      const b = birdBuf('chough', birdBags.chough());
      if (b) kit.play(b, { t: now + 0.05 + i * (0.12 + kit.rnd() * 0.2), gain: W.bird * 1.5 * g, rate: 1.04 + kit.rnd() * 0.1, pan: sp.pan * 0.9, lp: airCut(sp.d, top), bus: 'world', wet: 0.3, prio: 1 });
    }
  }

  let quality = 1;
  function setQuality(q) { quality = q; }

  function attach(o) {
    for (const k of Object.keys(src)) if (o[k] !== undefined) src[k] = o[k];
  }

  return { update, attach, prewarm, scatter, setQuality, nodes: N, src, churchNow() { sm.churchIn = 0; } };
}
