(() => {
  'use strict';
  const { clamp, random } = window.WindCore;
  const LEVEL = 0.3;
  const APART = 0.12;
  const LOOP = 3.5;
  const REST = 320;
  const Context = window.AudioContext || window.webkitAudioContext;
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const stores = new WeakMap();

  function kept(ctx, key, make) {
    let s = stores.get(ctx);
    if (!s) stores.set(ctx, (s = {}));
    return s[key] || (s[key] = make());
  }

  function dry(ctx) {
    return kept(ctx, 'dry', () => {
      const n = Math.ceil(ctx.sampleRate * LOOP);
      const b = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = b.getChannelData(0);
      const rnd = random(41);
      for (let i = 0; i < n; i++) d[i] = rnd() * 2 - 1;
      return b;
    });
  }

  function grit(ctx) {
    return kept(ctx, 'grit', () => {
      const rate = ctx.sampleRate;
      const n = Math.ceil(rate * LOOP);
      const b = ctx.createBuffer(1, n, rate);
      const d = b.getChannelData(0);
      const rnd = random(97);
      const step = Math.round(rate / 46);
      const knots = Array.from({ length: Math.ceil(n / step) }, () => 0.25 + 0.75 * rnd() * rnd());
      for (let i = 0; i < n; i++) {
        const at = i / step;
        const k = Math.floor(at);
        const u = at - k;
        d[i] = knots[k] + (knots[(k + 1) % knots.length] - knots[k]) * u * u * (3 - 2 * u);
      }
      return b;
    });
  }

  function string(ctx, hz, seconds, soft) {
    return kept(ctx, `string${hz}`, () => {
      const rate = ctx.sampleRate;
      const n = Math.ceil(rate * seconds);
      const b = ctx.createBuffer(1, n, rate);
      const d = b.getChannelData(0);
      const size = Math.round(rate / hz);
      const ring = new Float32Array(size);
      const rnd = random(hz);
      let low = 0;
      for (let i = 0; i < size; i++) {
        low += (rnd() * 2 - 1 - low) * soft;
        ring[i] = low * Math.sin((Math.PI * i) / size);
      }
      let last = 0;
      let top = 0;
      for (let i = 0; i < n; i++) {
        const at = i % size;
        const v = ring[at];
        ring[at] = (v + last) * 0.4975;
        last = v;
        const t = i / n;
        d[i] = v * Math.min(1, i / (rate * 0.002)) * (1 - t) * (1 - t);
        top = Math.max(top, Math.abs(d[i]));
      }
      for (let i = 0; i < n; i++) d[i] /= top;
      return b;
    });
  }

  function loop(ctx, buffer) {
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.start();
    return s;
  }

  function rig(ctx, out) {
    const hum = ctx.createGain();
    const warm = ctx.createBiquadFilter();
    const low = ctx.createOscillator();
    const high = ctx.createOscillator();
    const edge = ctx.createGain();
    const air = ctx.createBiquadFilter();
    const breath = ctx.createGain();
    hum.gain.value = 0;
    warm.type = 'lowpass';
    warm.Q.value = 0.4;
    warm.frequency.value = 500;
    low.type = 'triangle';
    high.type = 'sine';
    edge.gain.value = 0.22;
    air.type = 'bandpass';
    air.Q.value = 3;
    breath.gain.value = 0.32;
    low.connect(warm);
    high.connect(edge);
    edge.connect(warm);
    loop(ctx, dry(ctx)).connect(air);
    air.connect(breath);
    breath.connect(warm);
    warm.connect(hum);
    hum.connect(out);
    low.start();
    high.start();

    const rasp = ctx.createGain();
    const band = ctx.createBiquadFilter();
    const bite = ctx.createGain();
    rasp.gain.value = 0;
    band.type = 'bandpass';
    band.Q.value = 0.9;
    bite.gain.value = 0;
    loop(ctx, dry(ctx)).connect(band);
    band.connect(bite);
    loop(ctx, grit(ctx)).connect(bite.gain);
    bite.connect(rasp);
    rasp.connect(out);

    return {
      set(tension, rub, tau) {
        const t = ctx.currentTime;
        const p = clamp(tension, 0, 1.1);
        const hz = 92 + 128 * Math.pow(p, 0.8);
        hum.gain.setTargetAtTime(tension > 0 ? 0.03 + 0.17 * Math.pow(p, 1.3) : 0, t, tau);
        low.frequency.setTargetAtTime(hz, t, 0.07);
        high.frequency.setTargetAtTime(hz * 3.01, t, 0.07);
        warm.frequency.setTargetAtTime(320 + 900 * p, t, 0.1);
        air.frequency.setTargetAtTime(hz * 4, t, 0.1);
        rasp.gain.setTargetAtTime(rub > 0 ? 0.1 + 0.56 * Math.pow(clamp(rub), 0.8) : 0, t, rub > 0 ? 0.03 : 0.05);
        band.frequency.setTargetAtTime(2300 + 1500 * clamp(rub), t, 0.06);
      },
      levels: () => ({ hum: hum.gain.value, rasp: rasp.gain.value })
    };
  }

  function pluck(ctx, out, t, { hz, long, soft, level, fall }) {
    const s = ctx.createBufferSource();
    const g = ctx.createGain();
    s.buffer = string(ctx, hz, long, soft);
    g.gain.value = level;
    s.playbackRate.setValueAtTime(1.06, t);
    s.playbackRate.exponentialRampToValueAtTime(fall, t + long * 0.8);
    s.connect(g);
    g.connect(out);
    s.start(t);
  }

  const SOUNDS = {
    cut: (ctx, out, t) => pluck(ctx, out, t, { hz: 294, long: 1.2, soft: 0.55, level: 0.6, fall: 0.94 }),
    lost: (ctx, out, t) => pluck(ctx, out, t, { hz: 131, long: 1.1, soft: 0.3, level: 0.6, fall: 0.8 })
  };

  function mixWithOthers() {
    const session = navigator.audioSession;
    try { if (session && session.type === 'auto') session.type = 'ambient'; } catch (e) { return; }
  }

  function create(o = {}) {
    let ctx = null;
    let out = null;
    let line = null;
    let on = o.on !== false;
    let resting = false;
    let sleep = 0;
    let set = -1;
    const last = {};

    const wake = () => {
      clearTimeout(sleep);
      if (!ctx || !on || resting || ctx.state === 'running') return;
      const p = ctx.resume();
      if (p && p.catch) p.catch(() => {});
    };
    const hush = () => {
      if (!ctx) return;
      line.set(0, 0, 0.05);
      set = -2;
      clearTimeout(sleep);
      sleep = setTimeout(() => { if (resting || !on) ctx.suspend(); }, REST);
    };

    return {
      unlock() {
        if (!on || !Context) return;
        if (!ctx) {
          mixWithOthers();
          try { ctx = new Context({ latencyHint: 'interactive' }); } catch (e) { return; }
          out = ctx.createGain();
          out.gain.value = LEVEL;
          out.connect(ctx.destination);
          line = rig(ctx, out);
        }
        wake();
      },
      set(v) {
        on = v;
        if (on) this.unlock(); else hush();
      },
      rest(v) {
        if (v === resting) return;
        resting = v;
        if (resting) hush(); else wake();
      },
      line(tension, rub) {
        if (!on || resting || !ctx) return;
        const t = ctx.currentTime;
        const quiet = tension <= 0 && rub <= 0;
        if (quiet ? set === -2 : t - set < 0.03) return;
        set = quiet ? -2 : t;
        line.set(tension, rub, quiet ? 0.06 : 0.08);
      },
      play(kind) {
        if (!on || resting || !ctx || ctx.state !== 'running') return false;
        const t = ctx.currentTime;
        if (t - (last[kind] ?? -9) < APART) return false;
        last[kind] = t;
        SOUNDS[kind](ctx, out, t);
        return true;
      },
      state: () => ({ on, resting, context: ctx ? ctx.state : 'none', ...(line ? line.levels() : { hum: 0, rasp: 0 }) })
    };
  }

  async function render(what, seconds) {
    const ctx = new Offline(1, Math.ceil(48000 * seconds), 48000);
    const out = ctx.createGain();
    out.gain.value = LEVEL;
    out.connect(ctx.destination);
    if (typeof what === 'string') SOUNDS[what](ctx, out, 0); else rig(ctx, out).set(what.tension, what.rub, 0.02);
    return (await ctx.startRendering()).getChannelData(0);
  }

  window.WindSound = { create, render };
})();
