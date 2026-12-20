export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const clamp01 = (x) => clamp(x, 0, 1);
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const num = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
export const db = (x) => Math.pow(10, x / 20);
export const lerp = (a, b, t) => a + (b - a) * t;
export const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fillWhite(out, rnd) {
  for (let i = 0; i < out.length; i++) out[i] = rnd() * 2 - 1;
}

function fillPink(out, rnd) {
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < out.length; i++) {
    const w = rnd() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
  }
}

function fillBrown(out, rnd) {
  let last = 0;
  for (let i = 0; i < out.length; i++) {
    last = (last + 0.02 * (rnd() * 2 - 1)) / 1.02;
    out[i] = last;
  }
}

export function loopNoise(n, kind, rnd) {
  const fill = kind === 'white' ? fillWhite : kind === 'brown' ? fillBrown : fillPink;
  const f = Math.round(n * 0.05);
  const raw = new Float32Array(n + f);
  const out = [];
  for (let ch = 0; ch < 2; ch++) {
    fill(raw, rnd);
    let mean = 0;
    for (let i = 0; i < raw.length; i++) mean += raw[i];
    mean /= raw.length;
    let sq = 0;
    for (let i = 0; i < raw.length; i++) { raw[i] -= mean; sq += raw[i] * raw[i]; }
    const k = 0.25 / Math.sqrt(sq / raw.length);
    const d = new Float32Array(n);
    for (let i = 0; i < n; i++) d[i] = raw[i] * k;
    for (let i = 0; i < f; i++) {
      const x = (i / f) * Math.PI / 2;
      d[i] = (raw[i] * Math.sin(x) + raw[n + i] * Math.cos(x)) * k;
    }
    out.push(d);
  }
  return out;
}

export function slowNoise(sr, seconds, rate, rnd) {
  const step = Math.max(1, Math.round(sr / rate)), pts = Math.max(4, Math.round(seconds * rate)), n = pts * step;
  const vals = new Float32Array(pts);
  for (let i = 0; i < pts; i++) { const u = rnd() * 2 - 1; vals[i] = Math.sign(u) * Math.pow(Math.abs(u), 0.75); }
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.floor(i / step), fr = (i - k * step) / step, s = fr * fr * (3 - 2 * fr);
    const a = vals[k % pts], b = vals[(k + 1) % pts];
    d[i] = a + (b - a) * s;
  }
  return [d];
}

export function toBuffer(ctx, chans, rate) {
  const sr = rate || ctx.sampleRate;
  const buf = ctx.createBuffer(chans.length, chans[0].length, sr);
  for (let i = 0; i < chans.length; i++) {
    if (buf.copyToChannel) buf.copyToChannel(chans[i], i);
    else buf.getChannelData(i).set(chans[i]);
  }
  return buf;
}

export function softClipCurve(knee = 0.62, ceiling = 0.93, samples = 4097) {
  const curve = new Float32Array(samples);
  const span = ceiling - knee;
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + span * Math.tanh((a - knee) / span);
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

function comp(ctx, o) {
  const k = ctx.createDynamicsCompressor();
  k.threshold.value = o.threshold;
  k.knee.value = o.knee;
  k.ratio.value = o.ratio;
  k.attack.value = o.attack;
  k.release.value = o.release;
  return k;
}

export function autoMakeupDb(threshold, knee, ratio) {
  const k = knee, t = threshold;
  const x = 0;
  let y;
  if (x <= t - k / 2) y = x;
  else if (x >= t + k / 2 || k <= 0) y = t + (x - t) / ratio;
  else { const d = x - t + k / 2; y = x + (1 / ratio - 1) * d * d / (2 * k); }
  return -0.6 * y;
}

export function reverbImpulse(ctx, rnd, seconds = 2.6, decay = 0.62) {
  return toBuffer(ctx, reverbData(ctx.sampleRate, rnd, seconds, decay));
}

export function reverbData(sr, rnd, seconds = 2.6, decay = 0.62) {
  const n = Math.round(sr * seconds);
  const out = [new Float32Array(n), new Float32Array(n)];
  const early = [[0.019, 0.42], [0.031, 0.33], [0.047, 0.27], [0.066, 0.2], [0.089, 0.16], [0.121, 0.11]];
  let energy = 0;
  for (let ch = 0; ch < 2; ch++) {
    const d = out[ch];
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const on = t < 0.012 ? 0 : Math.min(1, (t - 0.012) / 0.03);
      const k = 0.12 + 0.75 * Math.exp(-t / 0.45);
      lp += k * (rnd() * 2 - 1 - lp);
      d[i] = lp * on * Math.exp(-t * 6.9 / (decay * seconds));
    }
    for (const [et, ea] of early) {
      const at = Math.round((et * (ch ? 1.07 : 1)) * sr);
      if (at < n) d[at] += ea * (rnd() < 0.5 ? -1 : 1);
    }
    for (let i = 0; i < n; i++) energy += d[i] * d[i];
  }
  const k = 1 / Math.sqrt(energy / 2);
  for (const d of out) for (let i = 0; i < n; i++) d[i] *= k;
  const fade = Math.round(sr * 0.08);
  for (const d of out) for (let i = 0; i < fade; i++) d[n - 1 - i] *= i / fade;
  return out;
}

export const CHAIN = Object.freeze({
  glue: { threshold: -16, knee: 10, ratio: 2.5, attack: 0.008, release: 0.22 },
  limiter: { threshold: -3, knee: 0, ratio: 20, attack: 0.001, release: 0.09 },
  clip: { knee: 0.62, ceiling: 0.89 },
  makeupDb: 1.5,
  buses: ['flight', 'fx', 'world', 'music', 'ui']
});

export function createChain(ctx, rnd, ir) {
  const G = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const F = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const top = Math.min(20000, ctx.sampleRate * 0.45);
  const sum = G(1);
  const hp = F('highpass', 24, 0.6);
  const glue = comp(ctx, CHAIN.glue);
  const glueTrim = G(db(CHAIN.makeupDb - autoMakeupDb(CHAIN.glue.threshold, CHAIN.glue.knee, CHAIN.glue.ratio)));
  const limiter = comp(ctx, CHAIN.limiter);
  const limTrim = G(db(-autoMakeupDb(CHAIN.limiter.threshold, CHAIN.limiter.knee, CHAIN.limiter.ratio)));
  const clip = ctx.createWaveShaper();
  clip.curve = softClipCurve(CHAIN.clip.knee, CHAIN.clip.ceiling);
  clip.oversample = '2x';
  const out = G(0);
  sum.connect(hp); hp.connect(glue); glue.connect(glueTrim); glueTrim.connect(limiter); limiter.connect(limTrim); limTrim.connect(clip); clip.connect(out); out.connect(ctx.destination);

  const game = G(1);
  const gameLP = F('lowpass', top, 0.5);
  game.connect(gameLP); gameLP.connect(sum);

  const conv = ctx.createConvolver();
  conv.normalize = false;
  conv.buffer = ir && ir.sr === ctx.sampleRate && ir.data ? toBuffer(ctx, ir.data) : reverbImpulse(ctx, rnd);
  const revIn = G(1);
  const revHP = F('highpass', 180, 0.6);
  const revRet = G(0.32);
  revIn.connect(revHP); revHP.connect(conv); conv.connect(revRet); revRet.connect(sum);
  let revOn = true;
  const revLite = createLiteVerb(ctx, revHP, sum);

  const echoIn = G(1);
  const echoHP = F('highpass', 220, 0.6);
  const echoLP = F('lowpass', 2400, 0.5);
  echoIn.connect(echoHP); echoHP.connect(echoLP);
  const echo = {};
  for (const side of ['l', 'r']) {
    const d = ctx.createDelay(8);
    d.delayTime.value = side === 'l' ? 1.6 : 2.3;
    const fb = G(0.18);
    const lp = F('lowpass', 1800, 0.5);
    const g = G(0.0);
    const p = ctx.createStereoPanner();
    p.pan.value = side === 'l' ? -0.75 : 0.75;
    echoLP.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(g); g.connect(p); p.connect(sum);
    echo[side] = { delay: d, gain: g };
  }

  const buses = {};
  const DEST = { flight: game, fx: game, world: game, music: sum, ui: sum };
  for (const name of CHAIN.buses) {
    const vol = [], duck = [];
    const mk = (target) => { const v = G(1), d = G(1); v.connect(d); d.connect(target); vol.push(v); duck.push(d); return v; };
    const post = G(1);
    post.connect(DEST[name]);
    const input = mk(post);
    const wet = name === 'ui' ? null : mk(revIn);
    const ech = name === 'fx' || name === 'world' ? mk(echoIn) : null;
    buses[name] = { name, input, wet, echo: ech, post, vol, duck, level: 1, duckUntil: 0 };
  }

  const st = { master: 0.7, muted: false, paused: false };
  function applyOut(tau = 0.03) {
    const v = st.muted ? 0 : st.master;
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setTargetAtTime(v, ctx.currentTime, tau);
  }

  return {
    ctx, top, sum, out, glue, limiter, clip, game, gameLP, revIn, revRet, conv, echo, buses,
    revHPOut(on) {
      if (on === revOn) return;
      revOn = on;
      if (on) { revLite.off(); revHP.connect(conv); }
      else { try { revHP.disconnect(conv); } catch (_) {} revLite.on(); }
    },
    insert(name, first, last) {
      const b = buses[name];
      const dest = DEST[name];
      b.post.disconnect();
      b.post.connect(first);
      last.connect(dest);
    },
    setVolume(name, v) {
      const b = buses[name];
      if (!b) return;
      b.level = clamp01(num(v, 1));
      for (const g of b.vol) g.gain.setTargetAtTime(b.level, ctx.currentTime, 0.02);
    },
    setMaster(v) { st.master = clamp01(num(v, st.master)); applyOut(0.03); },
    setMuted(m) { st.muted = !!m; applyOut(0.02); },
    get muted() { return st.muted; },
    get master() { return st.master; },
    duck(name, dB, hold, o = {}) {
      const b = buses[name];
      if (!b) return;
      const lead = o.lead === undefined ? 0.1 : o.lead, att = o.attack || 0.08, rel = o.release || 0.6;
      const now = ctx.currentTime, low = db(-Math.abs(dB));
      const until = now + lead + att + hold;
      if (b.duckUntil > now && b.duckLow !== undefined && b.duckLow <= low && until <= b.duckUntil) return;
      for (const g of b.duck) {
        const p = g.gain;
        if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(now); else { p.cancelScheduledValues(now); p.setValueAtTime(p.value, now); }
        p.setValueAtTime(p.value, now + lead);
        p.linearRampToValueAtTime(low, now + lead + att);
        p.setValueAtTime(low, until);
        p.linearRampToValueAtTime(1, until + rel);
      }
      b.duckUntil = until + rel;
      b.duckLow = low;
    },
    setEcho(l, r, amount) {
      const now = ctx.currentTime;
      echo.l.delay.delayTime.setTargetAtTime(clamp(l, 0.05, 7.5), now, 0.5);
      echo.r.delay.delayTime.setTargetAtTime(clamp(r, 0.05, 7.5), now, 0.5);
      echo.l.gain.gain.setTargetAtTime(amount * clamp(1.8 / Math.max(0.3, l), 0.15, 1), now, 0.4);
      echo.r.gain.gain.setTargetAtTime(amount * clamp(1.8 / Math.max(0.3, r), 0.15, 1), now, 0.4);
    },
    dispose() { try { out.disconnect(); } catch (_) {} }
  };
}

function createLiteVerb(ctx, input, out) {
  const taps = [[0.037, 0.3, -0.6], [0.071, 0.24, 0.5], [0.113, 0.18, -0.3], [0.167, 0.12, 0.7]];
  const nodes = [];
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 3200;
  const g = ctx.createGain(); g.gain.value = 0.3;
  lp.connect(g);
  for (const [d, a, p] of taps) {
    const dl = ctx.createDelay(0.3); dl.delayTime.value = d;
    const ga = ctx.createGain(); ga.gain.value = a;
    const pa = ctx.createStereoPanner(); pa.pan.value = p;
    g.connect(dl); dl.connect(ga); ga.connect(pa); pa.connect(out);
    nodes.push(dl);
  }
  let on = false;
  return {
    on() { if (!on) { input.connect(lp); on = true; } },
    off() { if (on) { try { input.disconnect(lp); } catch (_) {} on = false; } }
  };
}

export function createSetter(ctx) {
  const targets = new Map();
  return function set(param, v, tau) {
    if (!(v === v)) return;
    const prev = targets.get(param);
    if (prev !== undefined && Math.abs(prev - v) <= 1e-5 + Math.abs(v) * 0.004) return;
    targets.set(param, v);
    param.setTargetAtTime(v, ctx.currentTime, tau);
  };
}

export function createVoices(ctx, max = 40) {
  const ends = [];
  const stats = { played: 0, refused: 0, peak: 0 };
  function reap(now) {
    let w = 0;
    for (let i = 0; i < ends.length; i++) if (ends[i] > now) ends[w++] = ends[i];
    ends.length = w;
  }
  return {
    stats,
    take(end, prio = 1) {
      const now = ctx.currentTime;
      reap(now);
      const cap = prio >= 2 ? max + 24 : prio === 1 ? max : Math.round(max * 0.6);
      if (ends.length >= cap) { stats.refused++; return false; }
      ends.push(end);
      stats.played++;
      if (ends.length > stats.peak) stats.peak = ends.length;
      return true;
    },
    get active() { reap(ctx.currentTime); return ends.length; }
  };
}

export function createKit(ctx, chain, rnd, voices) {
  const top = chain.top;
  const cache = new Map(), pending = new Set(), queue = [];
  let pumping = false;
  const later = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 250 }) : setTimeout(fn, 16));
  function pump() {
    if (pumping || !queue.length) return;
    pumping = true;
    later((dl) => {
      pumping = false;
      const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
      while (queue.length) {
        const [key, fn] = queue.shift();
        try { cache.set(key, fn()); } catch (e) { cache.set(key, null); }
        pending.delete(key);
        const used = typeof performance !== 'undefined' ? performance.now() - t0 : 99;
        if (used > 8 || (dl && dl.timeRemaining && dl.timeRemaining() < 4)) break;
      }
      pump();
    });
  }
  const kit = {
    ctx, chain, rnd, voices, top,
    B: {},
    sync: false,
    lazy(key, fn) {
      const b = cache.get(key);
      if (b !== undefined) return b;
      if (kit.sync) { let v = null; try { v = fn(); } catch (e) { v = null; } cache.set(key, v); return v; }
      if (!pending.has(key)) { pending.add(key); queue.push([key, fn]); pump(); }
      return null;
    },
    get queued() { return queue.length; },
    G(v) { const g = ctx.createGain(); g.gain.value = v; return g; },
    F(type, f, q) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = Math.min(f, top); b.Q.value = q; return b; },
    P(v) { const p = ctx.createStereoPanner(); p.pan.value = v; return p; },
    loop(buf, rate = 1, off = rnd()) {
      const s = ctx.createBufferSource();
      s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
      s.start(0, buf.duration * off);
      return s;
    },
    link(...ns) { for (let i = 0; i < ns.length - 1; i++) ns[i].connect(ns[i + 1]); return ns[ns.length - 1]; },
    out(node, o) {
      let n = node;
      if (o.pan !== undefined && o.pan !== 0 || o.pan2 !== undefined) {
        const p = ctx.createStereoPanner();
        p.pan.setValueAtTime(clamp(o.pan || 0, -1, 1), o.t);
        if (o.pan2 !== undefined) p.pan.linearRampToValueAtTime(clamp(o.pan2, -1, 1), o.t + (o.panDur || o.dur || 0.3));
        n.connect(p);
        n = p;
      }
      const bus = chain.buses[o.bus || 'fx'];
      n.connect(o.dest || bus.input);
      if (o.wet && bus.wet) { const s = ctx.createGain(); s.gain.value = o.wet; n.connect(s); s.connect(bus.wet); }
      if (o.echo && bus.echo) { const s = ctx.createGain(); s.gain.value = o.echo; n.connect(s); s.connect(bus.echo); }
      return n;
    },
    play(buf, o = {}) {
      if (!buf) return null;
      const t = Math.max(ctx.currentTime, o.t || 0);
      const rate = o.rate || 1;
      const dur = o.dur || buf.duration / rate;
      if (!voices.take(t + dur + 0.05, o.prio === undefined ? 1 : o.prio)) return null;
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.playbackRate.value = rate;
      if (o.rate2) s.playbackRate.linearRampToValueAtTime(o.rate2, t + dur);
      const g = ctx.createGain();
      g.gain.value = o.gain === undefined ? 1 : o.gain;
      let n = s;
      if (o.lp) { const l = kit.F('lowpass', o.lp, 0.6); n.connect(l); n = l; }
      if (o.hp) { const h = kit.F('highpass', o.hp, 0.6); n.connect(h); n = h; }
      n.connect(g);
      kit.out(g, Object.assign({ dur }, o, { t }));
      s.start(t, o.offset || 0);
      if (o.dur) { g.gain.setValueAtTime(g.gain.value, t + Math.max(0, o.dur - 0.04)); g.gain.linearRampToValueAtTime(0, t + o.dur); s.stop(t + o.dur + 0.01); }
      return s;
    },
    noise(o) {
      const t = Math.max(ctx.currentTime, o.t || 0);
      const a = o.attack === undefined ? 0.005 : o.attack, h = o.hold || 0, d = o.decay === undefined ? 0.08 : o.decay;
      const end = o.curve ? t + o.dur : t + a + h + d * 6;
      if (!voices.take(end, o.prio === undefined ? 1 : o.prio)) return null;
      const buf = kit.B[o.buf || 'pink'];
      const s = ctx.createBufferSource();
      s.buffer = buf; s.loop = true;
      if (o.rate) s.playbackRate.value = o.rate;
      const env = ctx.createGain();
      env.gain.value = 0;
      if (o.curve) {
        const cv = new Float32Array(o.curve.length);
        for (let i = 0; i < cv.length; i++) cv[i] = o.curve[i] * o.gain;
        env.gain.setValueCurveAtTime(cv, t, o.dur);
      } else {
        env.gain.setValueAtTime(0, t);
        env.gain.linearRampToValueAtTime(o.gain, t + a);
        if (h) env.gain.setValueAtTime(o.gain, t + a + h);
        env.gain.setTargetAtTime(0, t + a + h, d);
      }
      const f = ctx.createBiquadFilter();
      f.type = o.type || 'bandpass';
      f.Q.value = o.Q === undefined ? (f.type === 'bandpass' ? 1 : 0.7) : o.Q;
      f.frequency.setValueAtTime(Math.min(o.f, top), t);
      if (o.f2) f.frequency.exponentialRampToValueAtTime(Math.min(o.f2, top), t + (o.glide || o.dur || a + h + d * 3));
      s.connect(f); f.connect(env);
      let n = env;
      if (o.lp) { const l = kit.F('lowpass', o.lp, 0.6); n.connect(l); n = l; }
      kit.out(n, Object.assign({ dur: end - t }, o, { t }));
      s.start(t, rnd() * (buf.duration - 0.5));
      s.stop(end + 0.02);
      return s;
    },
    tone(o) {
      const t = Math.max(ctx.currentTime, o.t || 0);
      const a = o.attack === undefined ? 0.004 : o.attack, h = o.hold || 0, d = o.decay === undefined ? 0.2 : o.decay;
      const end = t + a + h + d * 7;
      if (!voices.take(end, o.prio === undefined ? 1 : o.prio)) return null;
      const osc = ctx.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.f, t);
      if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || 0.1));
      if (o.detune) osc.detune.value = o.detune;
      const env = ctx.createGain();
      env.gain.value = 0;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(o.gain, t + a);
      if (h) env.gain.setValueAtTime(o.gain, t + a + h);
      env.gain.setTargetAtTime(0, t + a + h, d);
      let n = osc;
      if (o.lp) { const l = kit.F('lowpass', o.lp, 0.6); n.connect(l); n = l; }
      n.connect(env);
      kit.out(env, Object.assign({ dur: a + h + d }, o, { t }));
      osc.start(t);
      osc.stop(end + 0.02);
      return osc;
    }
  };
  return kit;
}

export function shapeCurve(dur, fn, rate = 1500) {
  const n = Math.max(8, Math.ceil(dur * rate)), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = fn(i / (n - 1));
  out[0] = 0;
  out[n - 1] = 0;
  return out;
}

export const hump = (x) => Math.sin(Math.PI * x) ** 2;
export const decayShape = (k) => (x) => Math.min(1, x * 60) * Math.exp(-k * x);
export const swell = (a, p = 1.6) => (x) => (x < a ? Math.sin((x / a) * Math.PI / 2) : Math.pow(Math.max(0, 1 - (x - a) / (1 - a)), p));

export function crackle(rnd, dur, grains, o = {}) {
  const n = Math.max(16, Math.ceil(dur * 4000)), out = new Float32Array(n);
  const shape = o.shape || (() => 1);
  const w0 = Math.max(2, Math.round(((o.grain || 0.004) * n) / dur));
  for (let g = 0; g < grains; g++) {
    const x = o.cluster ? Math.pow(rnd(), o.cluster) : rnd();
    const pos = 1 + Math.floor(x * (n - 3));
    const w = Math.max(2, Math.round(w0 * (0.5 + rnd())));
    const a = (0.3 + 0.7 * rnd()) * shape(pos / (n - 1));
    for (let i = 0; i < w && pos + i < n - 1; i++) out[pos + i] += a * Math.exp((-5 * i) / w);
  }
  if (o.bed) for (let i = 1; i < n - 1; i++) out[i] += o.bed * shape(i / (n - 1));
  let m = 0;
  for (let i = 0; i < n; i++) if (out[i] > m) m = out[i];
  if (m > 0) for (let i = 0; i < n; i++) out[i] /= m;
  out[0] = 0;
  out[n - 1] = 0;
  return out;
}

export function flutterCurve(rnd, dur, f0, f1, shape, sharp = 2, jitter = 0.2) {
  const n = Math.max(16, Math.ceil(dur * 2000)), out = new Float32Array(n);
  let ph = rnd() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    const f = f0 * Math.pow(f1 / f0, x) * (1 + jitter * (rnd() * 2 - 1));
    ph += (2 * Math.PI * f * dur) / n;
    const pulse = Math.pow(0.5 + 0.5 * Math.sin(ph), sharp);
    out[i] = shape(x) * (0.25 + 0.75 * pulse);
  }
  out[0] = 0;
  out[n - 1] = 0;
  return out;
}

export function bag(n, rnd) {
  let items = [], last = -1;
  return () => {
    if (!items.length) {
      items = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; }
      if (n > 1 && items[items.length - 1] === last) [items[0], items[items.length - 1]] = [items[items.length - 1], items[0]];
    }
    last = items.pop();
    return last;
  };
}

export function listenerFrame(camera, out) {
  const o = out || { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, rx: 1, ry: 0, rz: 0, ok: false };
  if (!camera || !camera.matrixWorld) { o.ok = false; return o; }
  const e = camera.matrixWorld.elements;
  o.x = e[12]; o.y = e[13]; o.z = e[14];
  o.rx = e[0]; o.ry = e[1]; o.rz = e[2];
  o.fx = -e[8]; o.fy = -e[9]; o.fz = -e[10];
  o.ok = true;
  return o;
}

export function spatial(L, x, y, z, out) {
  const dx = x - L.x, dy = y - L.y, dz = z - L.z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-3;
  const ux = dx / d, uy = dy / d, uz = dz / d;
  out.d = d;
  out.pan = clamp(ux * L.rx + uy * L.ry + uz * L.rz, -1, 1);
  out.front = ux * L.fx + uy * L.fy + uz * L.fz;
  return out;
}

export function distGain(d, ref, roll = 1) {
  return ref / (ref + roll * Math.max(0, d - ref));
}

export function airCut(d, top) {
  return Math.min(top, 17000 / (1 + d / 70) + 400);
}

export function createSleeper(pairs, idleAfter = 2) {
  let awake = true, idle = 0;
  return {
    tick(active, dt) {
      if (active) {
        idle = 0;
        if (!awake) { for (const [a, b] of pairs) a.connect(b); awake = true; }
      } else if (awake) {
        idle += dt;
        if (idle > idleAfter) { for (const [a, b] of pairs) { try { a.disconnect(b); } catch (_) {} } awake = false; }
      }
      return awake;
    },
    get awake() { return awake; }
  };
}
