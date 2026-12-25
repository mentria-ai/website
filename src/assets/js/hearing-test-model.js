(function (global) {
  'use strict';

  const PITCHES = [8000, 10000, 12000, 13000, 14000, 15000, 16000, 17000, 18000, 19000, 20000];
  const FIRST = [8000, 12000, 14000, 16000, 18000];
  const TEST_DB = -12;
  const VOLUME_DB = -30;
  const HISS_DB = -58;
  const HISS_TOP = 4700;
  const HISS_TAPS = 129;
  const LEAD_MS = 400;
  const BOX_MS = 600;
  const GAP_MS = 250;
  const TAIL_MS = 200;
  const EDGE_MS = 50;
  const ROOM_MS = 2000;
  const HEADROOM = 1500;
  const PRACTICE = 2;
  const GUESS = 1 / 3;
  const SLIP = 0.05;
  const NOTHING = 0.3;
  const SURE = 0.92;
  const ENOUGH = 0.75;
  const FEWEST = 8;
  const MOST = 20;
  const GROUPS = { 8000: 'any', 10000: 'any', 12000: 'any', 13000: 'any', 14000: '50', 15000: '50', 16000: '40', 17000: '30', 18000: '30', 19000: '30', 20000: '30' };

  const sound = () => global.MentriaAudio.render;

  function noise(seed) {
    let a = seed | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const starts = () => [0, 1, 2].map((k) => LEAD_MS + k * (BOX_MS + GAP_MS));
  const LENGTH_MS = LEAD_MS + 3 * BOX_MS + 2 * GAP_MS + TAIL_MS;

  const hisses = new Map();
  function hiss(rate) {
    if (hisses.has(rate)) return hisses.get(rate);
    const { amp, peak } = sound();
    const n = Math.round(rate * LENGTH_MS / 1000);
    const next = noise(20261225);
    const raw = Float32Array.from({ length: n + HISS_TAPS }, () => next() * 2 - 1);
    const mid = (HISS_TAPS - 1) / 2;
    const taps = Float64Array.from({ length: HISS_TAPS }, (_, i) => {
      const x = i - mid;
      const w = 0.42 - 0.5 * Math.cos(2 * Math.PI * i / (HISS_TAPS - 1)) + 0.08 * Math.cos(4 * Math.PI * i / (HISS_TAPS - 1));
      return w * (x === 0 ? 2 * HISS_TOP / rate : Math.sin(2 * Math.PI * HISS_TOP / rate * x) / (Math.PI * x));
    });
    const out = new Float32Array(n);
    let power = 0;
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (let k = 0; k < HISS_TAPS; k++) v += raw[i + k] * taps[k];
      out[i] = v;
      power += v * v;
    }
    const level = amp(HISS_DB) / Math.sqrt(power / n);
    const edge = Math.round(rate * EDGE_MS * 2 / 1000);
    for (let i = 0; i < n; i++) {
      const j = Math.min(i, n - 1 - i);
      out[i] *= level * (j < edge ? 0.5 - 0.5 * Math.cos(Math.PI * j / edge) : 1);
    }
    const made = { samples: out, peak: peak(out) };
    hisses.set(rate, made);
    return made;
  }

  function question({ rate, hz, slot }) {
    const { amp, tone } = sound();
    const bed = hiss(rate);
    const out = Float32Array.from(bed.samples);
    const top = amp(TEST_DB) - bed.peak;
    const beep = tone({ rate, hz, db: 20 * Math.log10(top), ms: BOX_MS, ramp: EDGE_MS });
    const from = Math.round(rate * starts()[slot] / 1000);
    for (let i = 0; i < beep.length; i++) out[from + i] += beep[i];
    return out;
  }

  function volumeTone(rate) {
    const on = sound().tone({ rate, hz: 1000, db: VOLUME_DB, ms: 1000, ramp: EDGE_MS });
    const out = new Float32Array(on.length * 2);
    out.set(on);
    return out;
  }

  const roomTone = (rate, hz) => sound().tone({ rate, hz, db: TEST_DB, ms: ROOM_MS, ramp: EDGE_MS });

  const pitchesFor = (rate) => PITCHES.filter((hz) => hz <= rate / 2 - HEADROOM);

  function create({ seed, pitches = PITCHES, practice = true }) {
    return { seed: seed >>> 0, pitches: Array.from(pitches), warmed: practice ? 0 : PRACTICE, draws: 0, answers: [] };
  }

  const slotOf = (t, n) => Math.floor(noise(t.seed ^ Math.imul(n + 1, 0x9e3779b1) ^ Math.imul(t.draws, 0x85ebca6b))() * 3);
  const redraw = (t) => ({ ...t, draws: t.draws + 1 });

  function weigh(t) {
    const n = t.pitches.length;
    let odds = Array.from({ length: n + 1 }, (_, k) => (k ? (1 - NOTHING) / n : NOTHING));
    t.answers.forEach(([i, right]) => {
      odds = odds.map((p, k) => {
        const hit = k > i ? 1 - SLIP : GUESS;
        return p * (right ? hit : 1 - hit);
      });
      const all = odds.reduce((a, b) => a + b, 0);
      odds = odds.map((p) => p / all);
    });
    return odds;
  }

  const hears = (odds, i) => odds.slice(i + 1).reduce((a, b) => a + b, 0);

  function pick(t) {
    const first = FIRST.map((hz) => t.pitches.indexOf(hz)).filter((i) => i >= 0);
    if (t.answers.length < first.length && t.answers.every(([, right]) => right)) return first[t.answers.length];
    const odds = weigh(t);
    if (t.answers.length >= MOST || (t.answers.length >= FEWEST && Math.max(...odds) >= SURE)) return -1;
    let i = t.pitches.length - 1;
    while (i > 0 && hears(odds, i) < 0.5) i--;
    if (i + 1 < t.pitches.length && hears(odds, i + 1) > 1 - hears(odds, i)) return i + 1;
    return i;
  }

  function next(t) {
    if (!t.pitches.length) return null;
    if (t.warmed < PRACTICE) return { practice: true, n: t.warmed + 1, hz: t.pitches[0], slot: slotOf(t, t.warmed) };
    const i = pick(t);
    if (i < 0) return null;
    return { practice: false, n: t.answers.length + 1, hz: t.pitches[i], slot: slotOf(t, PRACTICE + t.answers.length) };
  }

  function answer(t, choice) {
    const q = next(t);
    if (!q) return t;
    if (q.practice) return { ...t, warmed: t.warmed + 1 };
    return { ...t, answers: t.answers.concat([[t.pitches.indexOf(q.hz), choice === q.slot]]) };
  }

  function result(t) {
    const odds = weigh(t);
    let i = t.answers.length ? t.pitches.length - 1 : -1;
    while (i >= 0 && hears(odds, i) < ENOUGH) i--;
    const top = i >= 0 && i === t.pitches.length - 1;
    return { hz: i < 0 ? null : t.pitches[i], top, cut: top && t.pitches.length < PITCHES.length };
  }

  const about = (n) => (n <= 10 ? 12 : n <= 14 ? 16 : MOST);
  const group = (hz) => (Object.prototype.hasOwnProperty.call(GROUPS, hz) ? GROUPS[hz] : null);

  global.HearingModel = { PITCHES, TEST_DB, VOLUME_DB, LEAD_MS, BOX_MS, GAP_MS, PRACTICE, starts, pitchesFor, create, next, answer, redraw, result, about, group, question, volumeTone, roomTone };
})(window);
