(() => {
  'use strict';
  const LEVEL = 0.3;
  const APART = 0.028;
  const MOST = 10;
  const STEPS = [523.25, 587.33, 659.25, 783.99, 880];
  const Context = window.AudioContext || window.webkitAudioContext;
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const hiss = new WeakMap();

  function hissOf(ctx) {
    let b = hiss.get(ctx);
    if (b) return b;
    b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.2), ctx.sampleRate);
    const d = b.getChannelData(0);
    let seed = 9;
    for (let i = 0; i < d.length; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      d[i] = seed / 0x3fffffff - 1;
    }
    hiss.set(ctx, b);
    return b;
  }

  function shape(ctx, out, t, rise, fall, level) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, t + rise + fall);
    g.connect(out);
    return g;
  }

  function tone(ctx, out, t, o) {
    const end = t + (o.rise || 0.004) + o.fall;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.from, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || o.fall));
    osc.connect(shape(ctx, out, t, o.rise || 0.004, o.fall, o.level));
    osc.start(t);
    osc.stop(end + 0.01);
    return end;
  }

  function puff(ctx, out, t, o) {
    const src = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    src.buffer = hissOf(ctx);
    f.type = o.type;
    f.frequency.value = o.at;
    f.Q.value = o.q || 0.7;
    src.connect(f);
    f.connect(shape(ctx, out, t, 0.002, o.fall, o.level));
    src.start(t);
    src.stop(t + o.fall + 0.012);
    return t + o.fall;
  }

  const SOUNDS = {
    arc(ctx, out, t, d) {
      const up = 1 + 0.09 * Math.abs(d.u || 0);
      tone(ctx, out, t, { from: 250 * up, to: 196 * up, fall: 0.085, level: 0.42 });
      return tone(ctx, out, t, { type: 'triangle', from: 500 * up, to: 392 * up, fall: 0.045, level: 0.1 });
    },
    break(ctx, out, t, d) {
      const f = STEPS[Math.min(STEPS.length, Math.max(1, d.chain || 1)) - 1];
      puff(ctx, out, t, { type: 'highpass', at: 3600, fall: 0.03, level: 0.09 });
      tone(ctx, out, t, { from: f * 2, fall: 0.05, level: 0.06 });
      return tone(ctx, out, t, { type: 'triangle', from: f, to: f * 0.985, fall: 0.12, level: 0.3 });
    },
    shatter(ctx, out, t, d) {
      const f = STEPS[Math.min(STEPS.length, Math.max(1, d.chain || 1)) - 1] / 2;
      puff(ctx, out, t, { type: 'bandpass', at: 1500, fall: 0.07, level: 0.3 });
      tone(ctx, out, t, { from: 150, to: 98, fall: 0.12, level: 0.28 });
      return tone(ctx, out, t, { type: 'triangle', from: f, fall: 0.17, level: 0.26 });
    },
    crack(ctx, out, t) {
      puff(ctx, out, t, { type: 'bandpass', at: 1050, q: 1.1, fall: 0.045, level: 0.42 });
      return tone(ctx, out, t, { from: 185, to: 139, fall: 0.07, level: 0.36 });
    },
    take(ctx, out, t) {
      tone(ctx, out, t, { from: 523.25, fall: 0.12, level: 0.26, rise: 0.008 });
      return tone(ctx, out, t + 0.075, { from: 783.99, fall: 0.2, level: 0.28, rise: 0.008 });
    },
    lost(ctx, out, t, d) {
      if (!d.last) return tone(ctx, out, t, { from: 262, to: 165, fall: 0.18, level: 0.24, rise: 0.008 });
      tone(ctx, out, t, { type: 'triangle', from: 294, to: 98, glide: 0.4, fall: 0.46, level: 0.16, rise: 0.01 });
      return tone(ctx, out, t, { from: 294, to: 98, glide: 0.4, fall: 0.5, level: 0.4, rise: 0.01 });
    },
    clear(ctx, out, t) {
      let end = t;
      [523.25, 659.25, 783.99].forEach((f, i) => {
        tone(ctx, out, t + i * 0.085, { type: 'triangle', from: f * 2, fall: 0.14, level: 0.035, rise: 0.008 });
        end = tone(ctx, out, t + i * 0.085, { from: f, fall: i === 2 ? 0.42 : 0.2, level: 0.27, rise: 0.008 });
      });
      return end;
    }
  };

  function mixWithOthers() {
    const session = navigator.audioSession;
    try { if (session && session.type === 'auto') session.type = 'ambient'; } catch (e) { return; }
  }

  const pick = (kind, d) => (kind === 'break' && d.brick && d.brick.max > 1 ? 'shatter' : kind);

  function sound(ctx, out, t, kind, d) {
    let to = out;
    if (ctx.createStereoPanner && Number.isFinite(d.x)) {
      to = ctx.createStereoPanner();
      to.pan.value = Math.max(-0.35, Math.min(0.35, d.x / 270));
      to.connect(out);
    }
    return SOUNDS[kind](ctx, to, t, d);
  }

  function create(o = {}) {
    let ctx = null;
    let out = null;
    let on = o.on !== false;
    let resting = false;
    const last = {};
    let ends = [];

    const wake = () => {
      if (!ctx || !on || resting || ctx.state === 'running') return;
      const p = ctx.resume();
      if (p && p.catch) p.catch(() => {});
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
        }
        wake();
      },
      set(v) {
        on = v;
        if (on) this.unlock();
        else if (ctx) ctx.suspend();
      },
      rest(v) {
        if (v === resting) return;
        resting = v;
        if (!ctx) return;
        if (resting) ctx.suspend(); else wake();
      },
      play(what, d = {}) {
        const kind = pick(what, d);
        if (!on || resting || !ctx || ctx.state !== 'running' || !SOUNDS[kind]) return false;
        const t = ctx.currentTime;
        if (t - (last[kind] ?? -1) < APART) return false;
        ends = ends.filter((e) => e > t);
        if (ends.length >= MOST) return false;
        last[kind] = t;
        ends.push(sound(ctx, out, t, kind, d));
        return true;
      },
      state: () => ({ on, resting, context: ctx ? ctx.state : 'none', playing: ctx ? ends.filter((e) => e > ctx.currentTime).length : 0 })
    };
  }

  async function render(what, d = {}, seconds = 1) {
    const ctx = new Offline(2, Math.ceil(48000 * seconds), 48000);
    const out = ctx.createGain();
    out.gain.value = LEVEL;
    out.connect(ctx.destination);
    sound(ctx, out, 0, pick(what, d), d);
    const b = await ctx.startRendering();
    return [b.getChannelData(0), b.getChannelData(1)];
  }

  window.RingSound = { create, render, KINDS: Object.keys(SOUNDS) };
})();
