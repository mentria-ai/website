(function (global) {
  'use strict';

  const FRAME_MS = 50;
  const WARM_MS = 300;
  const KEEP_MS = 30000;
  const POPS = 3;
  const FLOOR = -100;
  const DEAD = -85;
  const VOICE_MIN = -60;
  const VOICE_OVER = 8;
  const CLIPPED = 0.985;

  const db = (power) => (power > 0 ? Math.max(FLOOR, 10 * Math.log10(power)) : FLOOR);

  function power(samples) {
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
    return samples.length ? sum / samples.length : 0;
  }

  function level(samples) {
    return db(power(samples));
  }

  function create() {
    return { began: null, last: null, frames: [], loudest: FLOOR, now: 0 };
  }

  function add(m, samples, now) {
    const p = power(samples);
    if (m.began === null) {
      m.began = now;
      m.last = now;
    }
    m.now = now;
    if (now - m.began >= WARM_MS && now - m.last >= FRAME_MS - 1) {
      let clipped = 0;
      for (let i = 0; i < samples.length; i++) if (samples[i] >= CLIPPED || samples[i] <= -CLIPPED) clipped++;
      const frame = { at: now, db: db(p), p, clip: samples.length ? clipped / samples.length : 0, ms: Math.min(now - m.last, FRAME_MS * 4) };
      m.last = now;
      m.loudest = Math.max(m.loudest, frame.db);
      m.frames.push(frame);
      while (now - m.frames[0].at > KEEP_MS) m.frames.shift();
    }
    return db(p);
  }

  function skip(m, ms) {
    if (m.began === null) return;
    m.began += ms;
    m.last += ms;
  }

  function facts(m) {
    const seconds = m.began === null ? 0 : (m.now - m.began) / 1000;
    if (!m.frames.length || m.loudest < DEAD) return { silent: true, seconds, heard: 0, voice: null, quiet: null, clip: 0 };
    const middle = (list) => list[Math.floor((list.length - 1) / 2)];
    const sorted = m.frames.map((f) => f.db).sort((a, b) => a - b);
    const from = Math.max(VOICE_MIN, sorted[Math.min(1, sorted.length - 1)] + VOICE_OVER);
    const quiet = middle(sorted.filter((v) => v < from).concat(sorted[0]).sort((a, b) => a - b));
    const voice = m.frames.filter((f) => f.db >= from);
    if (!voice.length) return { silent: false, seconds, heard: 0, voice: null, quiet, clip: 0 };
    const clipped = voice.map((f) => f.clip).sort((a, b) => b - a).slice(POPS).reduce((sum, v) => sum + v, 0);
    return {
      silent: false,
      seconds,
      heard: voice.reduce((sum, f) => sum + f.ms, 0) / 1000,
      voice: db(voice.reduce((sum, f) => sum + f.p, 0) / voice.length),
      quiet,
      clip: clipped / voice.length
    };
  }

  global.MicModel = { FRAME_MS, FLOOR, create, add, skip, facts, level };
})(typeof window !== 'undefined' ? window : globalThis);
