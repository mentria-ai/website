import { clamp, clamp01, smooth, midiHz, prng } from './core.js';
import { karplus, fm, marimba, chime, kick, tom, shaker, snare } from './synth.js';

const CH = {
  Dmaj9: { bass: 38, pad: [57, 61, 64, 66], tones: [62, 66, 69, 73, 76] },
  Dsus2: { bass: 38, pad: [57, 62, 64, 69], tones: [62, 64, 69, 74, 76] },
  Bm9: { bass: 35, pad: [54, 57, 61, 62], tones: [59, 62, 66, 69, 73] },
  Gmaj9: { bass: 43, pad: [59, 62, 66, 69], tones: [62, 66, 67, 69, 74] },
  Asus4: { bass: 45, pad: [52, 57, 62, 64], tones: [57, 62, 64, 69, 74] },
  A: { bass: 45, pad: [52, 57, 61, 64], tones: [57, 61, 64, 69, 73] },
  Em9: { bass: 40, pad: [55, 59, 62, 66], tones: [59, 62, 66, 67, 71] },
  DF: { bass: 42, pad: [57, 62, 66, 69], tones: [62, 66, 69, 74, 78] },
  F7: { bass: 42, pad: [57, 61, 64, 66], tones: [61, 64, 66, 69, 73] }
};

const SECTIONS = {
  menu: { bpm: 66, bars: 2, prog: ['Dmaj9', 'Gmaj9', 'Bm9', 'Asus4', 'Dmaj9', 'Em9', 'Gmaj9', 'A'] },
  exit: { bpm: 72, bars: 4, prog: ['Dsus2', 'Gmaj9', 'Dsus2', 'Asus4'] },
  flight: { bpm: 92, bars: 1, prog: ['Bm9', 'Gmaj9', 'Dmaj9', 'Asus4', 'Bm9', 'Gmaj9', 'Em9', 'A'] },
  canopy: { bpm: 80, bars: 4, prog: ['Gmaj9', 'Asus4'] },
  landed: { bpm: 72, bars: 4, prog: ['Dmaj9', 'Gmaj9'] },
  crashed: { bpm: 60, bars: 4, prog: ['Bm9', 'Gmaj9'] },
  results: { bpm: 66, bars: 2, prog: ['Dmaj9', 'Gmaj9', 'Bm9', 'Asus4'] }
};

const TIMBRE = {
  summer: { pad: { types: ['sawtooth', 'sawtooth'], detune: 7, lp: 1150, attack: 1.6, gain: 0.05 }, arp: 'guitar', lead: 'flute', send: 0.38, bell: 0.8 },
  autumn: { pad: { types: ['triangle', 'sawtooth'], detune: 5, lp: 780, attack: 2.0, gain: 0.06 }, arp: 'rhodes', lead: 'cello', send: 0.42, bell: 0.6 },
  winter: { pad: { types: ['sine', 'triangle'], detune: 4, lp: 2600, attack: 2.4, gain: 0.07, octave: 12 }, arp: 'celesta', lead: 'choir', send: 0.6, bell: 1.2 },
  spring: { pad: { types: ['sawtooth', 'sawtooth'], detune: 9, lp: 1800, attack: 1.1, gain: 0.045 }, arp: 'marimba', lead: 'whistle', send: 0.36, bell: 1 }
};

const LEVEL = { pad: 0.75, arp: 0.15, bass: 0.12, lead: 0.055, kick: 0.26, snare: 0.09, shaker: 0.04, tom: 0.17, bell: 0.1 };

export function createScore(kit, set) {
  const { ctx, chain, G, F, link, top } = kit;
  const bus = chain.buses.music;
  const sr = ctx.sampleRate;
  const out = G(1), duck = G(1), lp = F('lowpass', top, 0.5);
  link(out, duck, lp, bus.input);
  const send = G(0.4);
  lp.connect(send); send.connect(bus.wet);
  const padBus = G(1), padLP = F('lowpass', 1100, 0.5);
  link(padBus, padLP, out);
  const leadBus = G(1), leadLP = F('lowpass', 3200, 0.5);
  link(leadBus, leadLP, out);

  function inst(name, m) {
    const base = clamp(50 + 12 * Math.round((m - 50) / 12), 38, 86);
    const buf = kit.lazy('inst-' + name + base, () => {
      const f = midiHz(base);
      let d;
      if (name === 'guitar') d = karplus(sr, kit.rnd, f, 2.4, { decay: 0.9965, soft: 0.5, body: 2400 });
      else if (name === 'rhodes') d = fm(sr, kit.rnd, f, 2.4, { ratio: 1, index: 1.3, idecay: 2.4, adecay: 1.3, attack: 0.003, ratio2: 7, index2: 0.12 });
      else if (name === 'celesta') d = fm(sr, kit.rnd, f, 2.2, { ratio: 4, index: 0.9, idecay: 5, adecay: 1.7, attack: 0.001 });
      else if (name === 'marimba') d = marimba(sr, kit.rnd, f, 1.6);
      else d = chime(sr, kit.rnd, f, 2.6, 0.8);
      return kit.toBuf(d);
    });
    return buf ? { buf, rate: Math.pow(2, (m - base) / 12) } : null;
  }
  function drum(name) {
    return kit.lazy('drum-' + name, () => kit.toBuf(name === 'kick' ? kick(sr, kit.rnd) : name === 'tom' ? tom(sr, kit.rnd, 92) : name === 'tomHi' ? tom(sr, kit.rnd, 128) : name === 'snare' ? snare(sr, kit.rnd) : shaker(sr, kit.rnd, name === 'shakerL' ? 0.13 : 0.08)));
  }

  const st = {
    section: 'silent', want: 'silent', season: 'summer', timbre: TIMBRE.summer,
    I: 0, Iwant: 0, prox: 0, step: 0, bar: 0, nextT: 0, stepLen: 60 / 92 / 4, bpm: 92,
    chordIdx: -1, chord: null, pads: [], bassV: null, melody: [], seed: 1, level: 0, cutUntil: 0,
    landedAt: -10, resolved: false, gateN: 0, lastAccent: {}
  };
  let rnd = prng(7);

  function playNote(name, m, t, gain, o = {}) {
    const n = inst(name, m);
    if (!n) return null;
    return kit.play(n.buf, Object.assign({ t, gain, rate: n.rate, bus: 'music', dest: out, prio: 2 }, o));
  }

  function padChord(chord, t, len) {
    const tb = st.timbre.pad;
    for (const v of st.pads) {
      for (const o of v.osc) { try { o.stop(t + 3.2); } catch (_) {} }
      v.g.gain.cancelScheduledValues(t);
      v.g.gain.setTargetAtTime(0, t, 0.9);
    }
    st.pads = [];
    if (!chord) return;
    const lvl = tb.gain * st.level * LEVEL.pad;
    if (lvl <= 0.0005) return;
    for (const m0 of chord.pad) {
      const m = m0 + (tb.octave && m0 > 58 ? tb.octave : 0);
      const g = G(0);
      const osc = [];
      for (let i = 0; i < tb.types.length; i++) {
        const o = ctx.createOscillator();
        o.type = tb.types[i];
        o.frequency.value = midiHz(m);
        o.detune.value = (i === 0 ? -1 : 1) * tb.detune + (rnd() - 0.5) * 3;
        o.connect(g);
        o.start(t);
        o.stop(t + len + 4);
        osc.push(o);
      }
      g.connect(padBus);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(lvl / tb.types.length, t + tb.attack);
      g.gain.setTargetAtTime(0, t + len, 0.9);
      st.pads.push({ g, osc });
      kit.voices.take(t + len + 4, 2);
    }
  }

  function bassNote(chord, t, len, pulse) {
    if (!chord) return;
    const f = midiHz(chord.bass);
    const g = G(0);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    o1.type = 'sine'; o2.type = 'triangle';
    o1.frequency.value = f; o2.frequency.value = f * 2;
    const g2 = G(0.18);
    o1.connect(g); o2.connect(g2); g2.connect(g);
    const l = F('lowpass', 420, 0.7);
    g.connect(l); l.connect(out);
    const a = pulse ? 0.01 : 0.25;
    const lvl = LEVEL.bass * st.level;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(lvl, t + a);
    if (pulse) g.gain.setTargetAtTime(0, t + 0.05, len * 0.35);
    else g.gain.setTargetAtTime(0, t + len - 0.2, 0.35);
    const end = t + len + (pulse ? 0.6 : 1.6);
    o1.start(t); o2.start(t); o1.stop(end); o2.stop(end);
    kit.voices.take(end, 2);
  }

  function leadNote(m, t, len) {
    const kind = st.timbre.lead;
    const lvl = LEVEL.lead * st.level;
    if (lvl < 0.001) return;
    const mm = kind === 'cello' ? m - 12 : kind === 'whistle' ? m + 12 : m;
    const f = midiHz(mm);
    const g = G(0);
    const osc = ctx.createOscillator();
    osc.type = kind === 'flute' ? 'triangle' : kind === 'whistle' ? 'sine' : 'sawtooth';
    osc.frequency.value = f;
    const vib = ctx.createOscillator(); vib.frequency.value = 4.8 + rnd() * 0.8;
    const vg = G(0);
    vib.connect(vg); vg.connect(osc.detune);
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(kind === 'choir' ? 9 : 14, t + 0.5);
    let node = osc;
    if (kind === 'choir') {
      const f1 = F('bandpass', 700, 5), f2 = F('bandpass', 1150, 7), s = G(1);
      osc.connect(f1); osc.connect(f2); f1.connect(s); f2.connect(s);
      node = s;
    } else if (kind === 'cello') {
      const l = F('lowpass', 1300, 1.1);
      osc.connect(l); node = l;
    }
    node.connect(g);
    g.connect(leadBus);
    const a = kind === 'whistle' ? 0.08 : kind === 'flute' ? 0.12 : 0.35;
    const k = kind === 'choir' ? 2.4 : kind === 'cello' ? 0.7 : 1;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(lvl * k, t + a);
    g.gain.setTargetAtTime(lvl * k * 0.75, t + a, 0.4);
    g.gain.setTargetAtTime(0, t + len, 0.25);
    const end = t + len + 1.5;
    osc.start(t); vib.start(t); osc.stop(end); vib.stop(end);
    if (kind === 'flute' || kind === 'whistle') kit.noise({ t, dur: Math.min(len + 0.3, 3), buf: 'white', type: 'bandpass', f: f * 2, Q: 4, attack: a, hold: len, decay: 0.2, gain: lvl * 0.25, bus: 'music', dest: leadBus, prio: 2 });
    kit.voices.take(end, 2);
  }

  function makeMelody(prog) {
    const pent = [62, 64, 66, 69, 71, 74, 76, 78, 81];
    const out = [];
    let cur = 69;
    for (let b = 0; b < prog.length; b++) {
      const ch = CH[prog[b]];
      const bar = [];
      const pattern = rnd() < 0.5 ? [[0, 6], [8, 8]] : rnd() < 0.5 ? [[0, 12], [12, 4]] : [[0, 16]];
      for (const [s, len] of pattern) {
        const cands = pent.filter((m) => Math.abs(m - cur) <= 5);
        let best = cur, bestScore = -1e9;
        for (const m of cands) {
          const inChord = ch.tones.some((t) => (t - m) % 12 === 0) ? 2 : 0;
          const score = inChord - Math.abs(m - cur) * 0.3 + rnd() * 1.5 - (m === cur ? 1 : 0);
          if (score > bestScore) { bestScore = score; best = m; }
        }
        cur = best;
        bar.push({ s, len, m: best });
      }
      out.push(bar);
    }
    return out;
  }

  function enter(name, t) {
    const sec = SECTIONS[name];
    st.section = name;
    if (!sec) { padChord(null, t, 0); return; }
    st.bpm = sec.bpm;
    st.stepLen = 60 / sec.bpm / 4;
    st.bar = 0;
    st.step = 0;
    st.chordIdx = -1;
    st.seed++;
    rnd = prng(st.seed * 7919 + (name.length * 31));
    st.melody = makeMelody(sec.prog);
    st.nextT = Math.max(t, ctx.currentTime + 0.05);
  }

  function levelFor(sec) {
    if (sec === 'menu') return 0.95;
    if (sec === 'results') return 0.85;
    if (sec === 'exit') return 0.2;
    if (sec === 'flight') return 0.45 + 0.3 * st.I;
    if (sec === 'canopy') return 0.45;
    if (sec === 'landed') return 0.65;
    if (sec === 'crashed') return 0.55;
    return 0;
  }

  function stepAt(t) {
    const sec = SECTIONS[st.section];
    if (!sec) return;
    const spb = 16;
    const s = st.step % spb;
    const I = st.I;
    const name = st.section;
    if (s === 0 && st.bar % sec.bars === 0) {
      const ci = Math.floor(st.bar / sec.bars) % sec.prog.length;
      st.chordIdx = ci;
      st.chord = CH[name === 'landed' && st.resolved && st.bar > 0 ? 'Dmaj9' : sec.prog[ci]];
      const len = st.stepLen * spb * sec.bars;
      st.level = levelFor(name);
      padChord(st.chord, t, len);
      if (name === 'flight' ? I > 0.12 : name !== 'exit' || st.bar % 8 === 0) bassNote(st.chord, t, len, false);
    }
    const ch = st.chord;
    if (!ch) return;
    const arp = st.timbre.arp;
    const lv = st.level;
    if (name === 'menu' || name === 'results' || name === 'landed' || name === 'crashed') {
      const dens = name === 'menu' ? 0.2 : name === 'results' ? 0.16 : name === 'crashed' ? 0.05 : 0.12;
      if (s % 4 === 0 && rnd() < dens + (s === 0 ? 0.25 : 0)) {
        const m = ch.tones[Math.floor(rnd() * ch.tones.length)] + (rnd() < 0.3 ? 12 : 0);
        playNote(arp, m, t + (rnd() - 0.5) * 0.02, LEVEL.arp * lv * (0.6 + 0.4 * rnd()));
        if (rnd() < 0.3) playNote(arp, m + (rnd() < 0.5 ? 7 : 5) - 12, t + st.stepLen * 2, LEVEL.arp * lv * 0.5);
      }
      if (name === 'menu' && s === 0 && st.bar % 4 === 2 && rnd() < 0.6) playNote('chime', ch.tones[ch.tones.length - 1] + 12, t, LEVEL.bell * st.timbre.bell * lv * 0.8);
    } else if (name === 'exit') {
      if (s % 8 === 0 && rnd() < 0.18) playNote(rnd() < 0.5 ? 'chime' : arp, ch.tones[Math.floor(rnd() * ch.tones.length)] + 12, t, LEVEL.bell * st.timbre.bell * lv);
    } else if (name === 'canopy') {
      if (s % 8 === 0) {
        const idx = (st.step / 8) % 6;
        const order = [0, 2, 1, 3, 2, 4];
        if (rnd() < (s === 0 ? 0.7 : 0.3)) playNote(arp, ch.tones[order[idx]], t, LEVEL.arp * lv * (s === 0 ? 0.8 : 0.5));
      }
    } else if (name === 'flight') {
      if (I > 0.22) {
        const sixteenth = I > 0.58;
        if (sixteenth || s % 2 === 0) {
          const pat = [0, 2, 1, 3, 2, 4, 3, 1];
          const k = sixteenth ? s : s / 2;
          const m = ch.tones[pat[k % pat.length]] + (k % 8 >= 6 && I > 0.7 ? 12 : 0);
          const acc = s % 4 === 0 ? 1 : 0.62;
          playNote(arp, m, t, LEVEL.arp * lv * acc * (0.55 + 0.45 * smooth(0.22, 0.7, I)) * (sixteenth ? 0.8 : 1));
        }
      }
      if (I > 0.62 && s % 2 === 0 && s !== 0 && s !== 8) bassNote(ch, t, st.stepLen * 2, true);
      if (I > 0.42) {
        if (s === 0 || (s === 8 && I > 0.5) || (s === 10 && I > 0.78)) kit.play(drum('kick'), { t, gain: LEVEL.kick * lv * (s === 0 ? 1 : 0.8), bus: 'music', dest: out, prio: 2 });
        if (I > 0.66 && (s === 4 || s === 12)) kit.play(drum('snare'), { t, gain: LEVEL.snare * lv, bus: 'music', dest: out, prio: 2, wet: 0.2 });
        if ((I > 0.58 ? s % 2 === 1 : s % 4 === 2)) kit.play(drum(s % 4 === 2 ? 'shakerL' : 'shaker'), { t, gain: LEVEL.shaker * lv * (s % 4 === 2 ? 1 : 0.6), bus: 'music', dest: out, prio: 2 });
        if (I > 0.82 && st.bar % 8 === 7 && s >= 12) kit.play(drum(s % 2 ? 'tom' : 'tomHi'), { t, gain: LEVEL.tom * lv * (0.7 + 0.1 * (s - 12)), bus: 'music', dest: out, prio: 2 });
      }
      if (I > 0.68) {
        const bar = st.melody[st.bar % st.melody.length];
        for (const n of bar) if (n.s === s) leadNote(n.m, t, n.len * st.stepLen);
      }
    }
  }

  function update(S, dt) {
    const now = ctx.currentTime;
    let want = 'silent';
    if (S.menu || S.paused) want = 'menu';
    else if (S.results) want = 'results';
    else if (S.replay) want = 'flight';
    else if (S.mode === 'ready') want = 'exit';
    else if (S.mode === 'wingsuit') want = S.time > 2.5 ? 'flight' : 'exit';
    else if (S.mode === 'canopy') want = 'canopy';
    else if (S.mode === 'landed') want = 'landed';
    else if (S.mode === 'crashed') want = 'crashed';
    const sea = S.seasonName && TIMBRE[S.seasonName] ? S.seasonName : 'summer';
    if (sea !== st.season) { st.season = sea; st.timbre = TIMBRE[sea]; prewarm(sea); }
    set(padLP.frequency, Math.min(top, st.timbre.pad.lp * (1 + 0.6 * st.I)), 0.5);
    set(send.gain, st.timbre.send, 1);

    if (dt > 0) {
      const v = S.v;
      const spd = smooth(25, 78, v);
      const p = Number.isFinite(S.proximity) ? S.proximity : 999;
      const close = smooth(48, 8, p);
      st.prox += ((close > st.prox ? close : st.prox * 0.96 + close * 0.04) - st.prox) * (1 - Math.exp(-dt / (close > st.prox ? 0.4 : 3.5)));
      const combo = clamp01(((S.comboMult || 1) - 1) / 4);
      let target = 0;
      if (want === 'flight') target = S.replay ? 0.5 : clamp01(0.14 + 0.32 * spd * smooth(0.5, 3, S.time) + 0.3 * st.prox + 0.32 * combo);
      st.Iwant = target;
      const tau = target > st.I ? 1.4 : 4;
      st.I += (target - st.I) * (1 - Math.exp(-dt / tau));
      if (want !== 'flight') st.I *= Math.exp(-dt / 2);
    }

    if (want !== st.want) {
      const prev = st.want;
      st.want = want;
      if (want === 'crashed') {
        const p = lp.frequency;
        if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(now); else { p.cancelScheduledValues(now); p.setValueAtTime(p.value, now); }
        p.exponentialRampToValueAtTime(260, now + 0.25);
        p.setValueAtTime(220, now + 2.6);
        p.exponentialRampToValueAtTime(top, now + 5);
        const g = out.gain;
        g.cancelScheduledValues(now); g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(0, now + 0.25);
        g.setValueAtTime(0, now + 2.4);
        g.linearRampToValueAtTime(1, now + 4.5);
        padChord(null, now, 0);
        st.cutUntil = now + 2.4;
        enter('crashed', now + 2.4);
        return;
      }
      if (prev === 'crashed' || out.gain.value < 0.99) {
        out.gain.cancelScheduledValues(now); out.gain.setTargetAtTime(1, now, 0.3);
        lp.frequency.cancelScheduledValues(now); lp.frequency.setTargetAtTime(top, now, 0.3);
      }
      if (want === 'landed') { st.landedAt = now; st.resolved = false; cadence(now + 0.55); }
      const urgent = want === 'silent' || prev === 'silent' || want === 'menu' || prev === 'menu' || want === 'results';
      if (urgent) {
        if (want === 'silent') { padChord(null, now, 0); st.section = 'silent'; }
        else enter(want, now + 0.05);
      } else {
        const toBar = ((16 - (st.step % 16)) % 16) * st.stepLen;
        const toBeat = ((4 - (st.step % 4)) % 4) * st.stepLen;
        const live = st.section in SECTIONS;
        enter(want, live ? Math.max(now + 0.05, st.nextT + (toBar <= st.stepLen * 6 ? toBar : toBeat)) : now + 0.05);
      }
    }
    set(duck.gain, (1 - 0.32 * clamp01(S.proxLevel || 0)) * (S.replay ? 0.85 : 1) * (S.slowmo ? 0.8 : 1), 0.25);
    if (st.section === 'silent' || now < st.cutUntil) return;
    const ahead = now + 0.3;
    if (st.nextT < now - 0.5) st.nextT = now + 0.02;
    while (st.nextT < ahead) {
      stepAt(st.nextT);
      st.nextT += st.stepLen;
      st.step++;
      if (st.step % 16 === 0) st.bar++;
    }
  }

  function cadence(t) {
    const tb = st.timbre;
    const notes = [62, 66, 69, 74, 78];
    notes.forEach((m, i) => playNote(tb.arp, m, t + 0.15 + i * 0.11, LEVEL.arp * 0.9 * (1 - i * 0.08), { wet: 0.3 }));
    playNote('chime', 86, t + 0.7, LEVEL.bell * tb.bell, { wet: 0.4 });
    st.resolved = true;
  }

  function chordTone(i) {
    const ch = st.chord || CH.Dmaj9;
    const t = ch.tones;
    return t[i % t.length] + 12 * Math.floor(i / t.length);
  }

  function accent(kind, o = {}) {
    const now = ctx.currentTime + 0.005;
    const last = st.lastAccent[kind] || -10;
    if (now - last < 0.06) return;
    st.lastAccent[kind] = now;
    const tb = st.timbre;
    const b = LEVEL.bell * tb.bell;
    const a = tb.arp;
    if (kind === 'gate') {
      const i = clamp(o.streak || st.gateN, 0, 9);
      st.gateN = i + 1;
      const m = chordTone(i + 2);
      playNote('chime', m, now, b * 1.6, { bus: 'fx', dest: undefined, wet: 0.25 });
      playNote('chime', m + 7, now + 0.07, b * 1.0, { bus: 'fx', dest: undefined, wet: 0.25 });
      if (o.perfect) playNote('chime', m + 12, now + 0.14, b * 0.8, { bus: 'fx', dest: undefined, wet: 0.35 });
    } else if (kind === 'gateMiss') {
      st.gateN = 0;
      playNote(a, 50, now, LEVEL.arp * 1.1, { bus: 'fx', dest: undefined, lp: 1200 });
      playNote(a, 49, now + 0.13, LEVEL.arp * 0.9, { bus: 'fx', dest: undefined, lp: 1000 });
    } else if (kind === 'trick') {
      const c = clamp(Math.round(o.chain || 1), 1, 4);
      const m = [69, 71, 74, 76][c - 1];
      playNote(a, m, now, LEVEL.arp * 1.3, { bus: 'fx', dest: undefined, wet: 0.2 });
      playNote(a, m + 5, now + 0.07, LEVEL.arp * 1.0, { bus: 'fx', dest: undefined, wet: 0.2 });
    } else if (kind === 'combo') {
      const lvl = clamp(Math.round(o.mult || 2), 2, 5);
      const m = [69, 74, 79, 81][lvl - 2];
      playNote('chime', m, now, b * 1.4, { bus: 'fx', dest: undefined, wet: 0.25 });
      playNote(a, m - 12, now, LEVEL.arp * 0.7, { bus: 'fx', dest: undefined });
    } else if (kind === 'bank') {
      const pts = o.pts || 0;
      const base = pts < 100 ? 62 : pts < 400 ? 69 : 74;
      playNote('chime', base, now, b * 1.3, { bus: 'fx', dest: undefined, wet: 0.3 });
      playNote('chime', base + 7, now + 0.09, b * 1.2, { bus: 'fx', dest: undefined, wet: 0.3 });
      if (pts >= 400) playNote('chime', base + 12, now + 0.18, b, { bus: 'fx', dest: undefined, wet: 0.35 });
    } else if (kind === 'comboLost') {
      kit.tone({ t: now, type: 'triangle', f: midiHz(chordTone(1)), f2: midiHz(chordTone(1) - 5), glide: 0.15, attack: 0.006, decay: 0.07, hold: 0.05, gain: 0.05, lp: 1800, bus: 'fx', prio: 2 });
    } else if (kind === 'nearMiss') {
      playNote(a, chordTone(0) + 12, now + 0.05, LEVEL.arp * 0.8, { bus: 'fx', dest: undefined });
    } else if (kind === 'medal') {
      const n = o.medal === 'gold' ? 3 : o.medal === 'silver' ? 2 : o.medal === 'bronze' ? 1 : 0;
      const motif = [74, 78, 81];
      for (let i = 0; i < n; i++) playNote('chime', motif[i], now + i * 0.16, b * 1.4, { bus: 'ui', dest: undefined, wet: 0.4 });
      if (n) playNote(a, 50, now, LEVEL.arp * 0.8, { bus: 'ui', dest: undefined });
    } else if (kind === 'record') {
      for (let i = 0; i < 3; i++) playNote('chime', [86, 90, 93][i], now + i * 0.07, b * 0.9, { bus: 'ui', dest: undefined, wet: 0.45 });
    } else if (kind === 'objective') {
      const motif = [74, 78, 81];
      for (let i = 0; i < 3; i++) playNote('chime', motif[i], now + i * 0.11, b * 1.0, { bus: 'fx', dest: undefined, wet: 0.3 });
    } else if (kind === 'bullseye') {
      playNote('chime', 86, now, b * 1.3, { bus: 'fx', dest: undefined, wet: 0.4 });
      playNote('chime', 93, now + 0.1, b * 0.9, { bus: 'fx', dest: undefined, wet: 0.4 });
    } else if (kind === 'tick') {
      kit.tone({ t: now, f: 2349, attack: 0.001, decay: 0.008, gain: 0.018, bus: 'ui', prio: 2 });
    }
  }

  function prewarm(season) {
    const sea = TIMBRE[season] ? season : st.season;
    for (const m of [62, 74, 86]) inst('chime', m);
    for (const m of [50, 62, 74]) inst(TIMBRE[sea].arp, m);
    for (const d of ['kick', 'shaker', 'shakerL', 'snare', 'tom', 'tomHi']) drum(d);
  }

  return { update, accent, prewarm, chordTone, get state() { return { section: st.section, intensity: st.I, target: st.Iwant, bar: st.bar, season: st.season }; }, nodes: { out, duck, lp } };
}
