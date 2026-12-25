(function (global) {
  'use strict';

  const EDGE = 20;
  const TURN = Math.PI * 2;
  const FADE = 60;
  const WAIT = 1500;
  const SOON = 0.03;
  const LATEST = 0.5;
  const WARM = 300;
  const QUIET = 300;
  const TAIL = 128;
  const SETTLE = 1000;
  const REFUSED = {
    NotAllowedError: 'denied', SecurityError: 'denied',
    NotFoundError: 'none', OverconstrainedError: 'none',
    NotReadableError: 'busy', AbortError: 'busy'
  };

  const amp = (db) => Math.pow(10, db / 20);

  function plan({ rate, ms, db }) {
    if (!(rate > 0 && rate < Infinity)) throw new RangeError('rate');
    if (!(ms > 0 && ms < Infinity)) throw new RangeError('length');
    if (!(db > -Infinity && db <= 0)) throw new RangeError('level');
    return Math.max(2, Math.round(rate * ms / 1000));
  }

  function pitched(rate, hz) {
    if (!(hz > 0 && hz < rate / 2)) throw new RangeError('pitch');
  }

  function shape(out, rate, level, fadeIn, fadeOut) {
    const n = out.length;
    const half = Math.floor(n / 2);
    const up = Math.min(half, Math.max(EDGE, fadeIn || 0) * rate / 1000);
    const down = Math.min(half, Math.max(EDGE, fadeOut || 0) * rate / 1000);
    for (let i = 0; i < n; i++) {
      const j = n - 1 - i;
      let g = level;
      if (i < up) g *= 0.5 - 0.5 * Math.cos(Math.PI * i / up);
      if (j < down) g *= 0.5 - 0.5 * Math.cos(Math.PI * j / down);
      out[i] *= g;
    }
    return out;
  }

  function tone({ rate, hz, db, ms, ramp }) {
    const n = plan({ rate, ms, db });
    pitched(rate, hz);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = Math.sin(TURN * ((i * hz / rate) % 1));
    return shape(out, rate, amp(db), ramp, ramp);
  }

  function sweepAt({ from, to, cycle }, ms) {
    return from + (to - from) * (0.5 - 0.5 * Math.cos(TURN * ms / cycle));
  }

  function sweep({ rate, from, to, cycle, ms, db, fadeIn, fadeOut }) {
    const n = plan({ rate, ms, db });
    pitched(rate, from);
    pitched(rate, to);
    if (!(cycle > 0 && cycle < Infinity)) throw new RangeError('cycle');
    const out = new Float32Array(n);
    const mid = (from + to) / 2;
    const swing = (to - from) / 2;
    const s = cycle / 1000;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      out[i] = Math.sin(TURN * ((mid * t - swing * s / TURN * Math.sin(TURN * t / s)) % 1));
    }
    return shape(out, rate, amp(db), fadeIn, fadeOut);
  }

  function peak(samples) {
    let top = 0;
    for (let i = 0; i < samples.length; i++) {
      const v = Math.abs(samples[i]);
      if (v > top) top = v;
    }
    return top;
  }

  function hold(samples, ceiling) {
    let clean = true;
    for (let i = 0; i < samples.length && clean; i++) clean = Number.isFinite(samples[i]);
    if (!clean) samples = Float32Array.from(samples, (v) => (Number.isFinite(v) ? v : 0));
    const top = peak(samples);
    if (top <= ceiling) return samples;
    const k = ceiling / top;
    return Float32Array.from(samples, (v) => Math.max(-ceiling, Math.min(ceiling, v * k)));
  }

  const render = { amp, tone, sweep, sweepAt, peak, hold };

  const fail = (code) => Object.assign(new Error(code), { name: 'AudioError', code });

  function create({ ceiling = -6 } = {}) {
    const most = Math.min(0, ceiling);
    const heard = {};
    let ctx = null;
    let out = null;
    let voice = null;
    let clear = 0;
    let volume = 1;
    let wired = false;
    let away = false;
    let resting = 0;
    let route = '';

    function emit(type, detail) {
      (heard[type] || []).slice().forEach((fn) => {
        try { fn(detail); } catch (e) { setTimeout(() => { throw e; }, 0); }
      });
    }

    function on(type, fn) {
      (heard[type] = heard[type] || []).push(fn);
      return () => { heard[type] = heard[type].filter((f) => f !== fn); };
    }

    function session(type) {
      if (route === type || !global.navigator || !navigator.audioSession) return;
      route = type;
      try { navigator.audioSession.type = type; } catch (_) {}
    }

    function rest() {
      clearTimeout(resting);
      resting = setTimeout(() => {
        if (!voice && ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
      }, FADE + 20);
    }

    function drop() {
      const old = ctx;
      ctx = null;
      out = null;
      clear = 0;
      if (!old || old.state === 'closed') return Promise.resolve();
      return new Promise((done) => {
        setTimeout(() => old.close().then(done, done), FADE + 20);
      });
    }

    function leave() {
      if (away || !wired) return;
      away = true;
      const playing = !!voice || mic.live;
      stop();
      mic.close();
      session('auto');
      rest();
      emit('interrupted', { reason: 'hidden', playing });
    }

    function rerouted() {
      if (mic.opening || Date.now() - mic.since < SETTLE) return;
      const playing = !!voice || mic.live;
      stop();
      mic.close();
      drop();
      emit('interrupted', { reason: 'output', playing });
    }

    function wire() {
      if (wired) return;
      wired = true;
      document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
      global.addEventListener('pagehide', leave);
      const devices = navigator.mediaDevices;
      if (devices && devices.addEventListener) devices.addEventListener('devicechange', rerouted);
    }

    function make(Context) {
      const own = new Context();
      ctx = own;
      out = own.createGain();
      out.gain.value = volume;
      out.connect(own.destination);
      own.addEventListener('statechange', () => {
        if (own !== ctx || own.state === 'running' || !voice) return;
        end(voice, false);
        emit('interrupted', { reason: 'system', playing: true });
      });
    }

    async function unlock({ capture = false } = {}) {
      const Context = global.AudioContext || global.webkitAudioContext;
      if (!Context) throw fail('unsupported');
      wire();
      away = false;
      clearTimeout(resting);
      session(capture || mic.live || mic.opening ? 'play-and-record' : 'playback');
      if (!ctx || ctx.state === 'closed') make(Context);
      const own = ctx;
      if (own.state === 'running') return;
      await new Promise((done, no) => {
        const timer = setTimeout(() => finish(), WAIT);
        const finish = () => {
          clearTimeout(timer);
          own.removeEventListener('statechange', check);
          if (own.state === 'running') done();
          else no(fail('suspended'));
        };
        const check = () => { if (own.state === 'running') finish(); };
        own.addEventListener('statechange', check);
        Promise.resolve(own.resume()).then(check, () => {});
      });
    }

    function end(v, natural) {
      if (voice === v) voice = null;
      if (v.over) return;
      v.over = true;
      v.done(natural);
      emit('ended', { natural });
    }

    function stop(ms = FADE) {
      const v = voice;
      if (!v) return;
      const now = ctx.currentTime;
      if (v.at > now) {
        v.src.stop();
      } else {
        const last = now + Math.max(EDGE, ms) / 1000;
        v.gain.gain.setValueAtTime(1, now);
        v.gain.gain.linearRampToValueAtTime(0, last);
        v.src.stop(last + 0.005);
        clear = last + 0.005;
      }
      end(v, false);
    }

    function play(samples, { loop = false } = {}) {
      if (!ctx || ctx.state !== 'running') throw fail('suspended');
      const own = ctx;
      const safe = hold(samples, amp(most));
      const buffer = own.createBuffer(1, safe.length, own.sampleRate);
      buffer.getChannelData(0).set(safe);
      stop();
      const src = own.createBufferSource();
      const gain = own.createGain();
      src.buffer = buffer;
      src.loop = loop;
      src.connect(gain);
      gain.connect(out);
      const v = { src, gain, at: Math.max(own.currentTime + SOON, clear), over: false };
      const ended = new Promise((done) => { v.done = done; });
      const ms = safe.length / own.sampleRate * 1000;
      src.onended = () => { gain.disconnect(); end(v, true); };
      src.start(v.at);
      voice = v;
      let seen = 0;
      const elapsed = () => {
        if (!v.over && own.state === 'running') {
          const late = Math.min(LATEST, own.outputLatency || own.baseLatency || 0);
          const t = (own.currentTime - v.at - late) * 1000;
          seen = Math.max(seen, loop ? t : Math.min(ms, t));
        }
        return seen;
      };
      return { ms, ended, elapsed };
    }

    const ready = () => { if (!ctx || ctx.state !== 'running') throw fail('suspended'); return ctx.sampleRate; };

    function level(x) {
      volume = Math.max(0, Math.min(1, Number(x) || 0));
      if (!out) return volume;
      const now = ctx.currentTime;
      out.gain.cancelScheduledValues(now);
      if (voice || now < clear) out.gain.setTargetAtTime(volume, now, 0.015);
      else out.gain.setValueAtTime(volume, now);
      return volume;
    }

    const mic = (() => {
      let turn = 0;
      let live = null;

      function close() {
        turn++;
        api.opening = false;
        if (!live) return;
        const old = live;
        live = null;
        old.stream.getTracks().forEach((t) => t.stop());
        try { old.source.disconnect(); } catch (_) {}
        if (!away) session('playback');
      }

      async function open({ processing = false, deviceId } = {}) {
        if (!global.isSecureContext) throw fail('insecure');
        const devices = navigator.mediaDevices;
        if (!devices || !devices.getUserMedia) throw fail('unsupported');
        close();
        const mine = turn;
        api.opening = true;
        let stream = null;
        try {
          const first = unlock({ capture: true }).catch(() => {});
          const audio = { echoCancellation: processing, noiseSuppression: processing, autoGainControl: processing };
          if (deviceId) audio.deviceId = { exact: deviceId };
          stream = await devices.getUserMedia({ audio });
          await first;
          if (mine === turn) await unlock({ capture: true });
          if (mine !== turn) throw fail('closed');
          listen(stream);
        } catch (e) {
          if (stream) stream.getTracks().forEach((t) => t.stop());
          if (mine === turn) {
            api.opening = false;
            session('playback');
          }
          throw e && e.code && e.name === 'AudioError' ? e : fail(REFUSED[e && e.name] || 'busy');
        }
      }

      function listen(stream) {
        const track = stream.getAudioTracks()[0];
        const source = ctx.createMediaStreamSource(stream);
        const ear = ctx.createAnalyser();
        ear.smoothingTimeConstant = 0;
        source.connect(ear);
        const own = { stream, track, source, ear, rate: ctx.sampleRate, muted: !!track.muted, heardAt: 0, quietAt: 0 };
        live = own;
        api.opening = false;
        api.since = Date.now();
        track.addEventListener('mute', () => { if (live === own) { own.muted = true; emit('muted'); } });
        track.addEventListener('unmute', () => { if (live === own) { own.muted = false; own.heardAt = 0; emit('unmuted'); } });
        track.addEventListener('ended', () => {
          if (live !== own) return;
          close();
          emit('interrupted', { reason: 'mic', playing: true });
        });
      }

      function read(buffer) {
        if (!live || live.muted) return false;
        let size = 32;
        while (size < buffer.length && size < 32768) size *= 2;
        if (live.ear.fftSize !== size) live.ear.fftSize = size;
        live.ear.getFloatTimeDomainData(buffer);
        const now = performance.now();
        let sound = false;
        for (let i = Math.max(0, buffer.length - TAIL); i < buffer.length && !sound; i++) sound = buffer[i] !== 0;
        if (!sound) {
          if (!live.quietAt) live.quietAt = now;
          if (now - live.quietAt >= QUIET) live.heardAt = 0;
          return false;
        }
        live.quietAt = 0;
        if (!live.heardAt) live.heardAt = now;
        return now - live.heardAt >= WARM;
      }

      const api = {
        open, close, read,
        opening: false,
        since: 0,
        settings: () => (live ? live.track.getSettings() : null),
        get live() { return !!live; },
        get stream() { return live ? live.stream : null; },
        get rate() { return live ? live.rate : 0; }
      };
      return api;
    })();

    return {
      ceiling: most,
      unlock, play, stop, level, on, mic,
      tone: (o) => play(tone({ ...o, rate: ready(), db: Math.min(most, o.db) })),
      sweep: (o) => play(sweep({ ...o, rate: ready(), db: Math.min(most, o.db) })),
      close() {
        stop();
        mic.close();
        session('auto');
        return drop();
      },
      get playing() { return !!voice; },
      get rate() { return ctx ? ctx.sampleRate : 0; }
    };
  }

  global.MentriaAudio = { render, create };
})(window);
