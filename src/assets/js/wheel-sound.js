(() => {
  'use strict';
  const LEVEL = 0.4;
  const APART = 0.028;
  const MOST = 10;
  const Context = window.AudioContext || window.webkitAudioContext;
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;

  function tone(ctx, out, t, { type = 'sine', from, to = from, rise = 0.003, fall, level }) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + rise + fall);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, t + rise + fall);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + rise + fall + 0.01);
    return t + rise + fall;
  }

  const SOUNDS = {
    tick(ctx, out, t) {
      tone(ctx, out, t, { type: 'triangle', from: 1480, to: 980, fall: 0.018, level: 0.11 });
      return tone(ctx, out, t, { from: 330, to: 220, fall: 0.03, level: 0.2 });
    },
    done(ctx, out, t) {
      tone(ctx, out, t, { from: 523.25, rise: 0.008, fall: 0.16, level: 0.26 });
      return tone(ctx, out, t + 0.1, { from: 783.99, rise: 0.008, fall: 0.34, level: 0.28 });
    }
  };

  function mixWithOthers() {
    const session = navigator.audioSession;
    try { if (session && session.type === 'auto') session.type = 'ambient'; } catch (e) { return; }
  }

  function create({ on = true } = {}) {
    let ctx = null;
    let out = null;
    let live = on;
    let resting = false;
    const last = {};
    let ends = [];
    const wake = () => {
      if (!ctx || !live || resting || ctx.state === 'running') return;
      const p = ctx.resume();
      if (p && p.catch) p.catch(() => {});
    };
    return {
      unlock() {
        if (!live || !Context) return;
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
        live = v;
        if (live) this.unlock();
        else if (ctx) ctx.suspend();
      },
      rest(v) {
        if (v === resting) return;
        resting = v;
        if (!ctx) return;
        if (resting) ctx.suspend(); else wake();
      },
      play(kind) {
        if (!live || resting || !ctx || ctx.state !== 'running') return false;
        const t = ctx.currentTime;
        if (t - (last[kind] ?? -1) < APART) return false;
        ends = ends.filter((e) => e > t);
        if (ends.length >= MOST) return false;
        last[kind] = t;
        ends.push(SOUNDS[kind](ctx, out, t));
        return true;
      },
      state: () => ({ on: live, resting, context: ctx ? ctx.state : 'none' })
    };
  }

  async function render(kind, seconds = 0.6) {
    const ctx = new Offline(1, Math.ceil(48000 * seconds), 48000);
    const out = ctx.createGain();
    out.gain.value = LEVEL;
    out.connect(ctx.destination);
    SOUNDS[kind](ctx, out, 0);
    return (await ctx.startRendering()).getChannelData(0);
  }

  window.WheelSound = { create, render, KINDS: Object.keys(SOUNDS) };
})();
