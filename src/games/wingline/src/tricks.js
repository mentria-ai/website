const TRICKS = {
  'barrel-roll': { label: 'BARREL ROLL', pts: 120 },
  'tuck-dive': { label: 'TUCK DIVE', pts: 80, perSec: 25, minSec: 1.2, maxSec: 7 },
  'float': { label: 'FLOAT', pts: 80, perSec: 30, minSec: 2, maxSec: 6 },
  'flare-climb': { label: 'FLARE CLIMB', pts: 40, minGain: 12 },
  'back-fly': { label: 'BACK FLY', pts: 200, perSec: 35, maxSec: 6 },
  'carve': { label: 'CARVE', pts: 60, perSec: 20, minSec: 1.5, maxSec: 6 },
  'carve-roll': { label: 'CARVE ROLL', pts: 160 },
  'flat-spin': { label: 'FLAT SPIN', pts: 180 },
  'flip': { label: 'FLIP', pts: 220 },
  'back-flip': { label: 'BACK FLIP', pts: 240 },
  'front-flip': { label: 'FRONT FLIP', pts: 220 },
  'clean-exit': { label: 'CLEAN EXIT', pts: 40 },
  'clean-pull': { label: 'CLEAN PULL', pts: 30 }
};

export const TRICK_LIST = [
  { id: 'barrel-roll', label: 'Barrel roll', how: 'Shift + A or D', text: 'A full roll. Chain a second one before the first ends.' },
  { id: 'front-flip', label: 'Front flip', how: 'tap Shift + W', text: 'Nose down, all the way round. Costs about 10 m.' },
  { id: 'back-flip', label: 'Back flip', how: 'tap Shift + S', text: 'Nose up and over. Needs over 90 km/h, costs speed.' },
  { id: 'flat-spin', label: 'Flat spin', how: 'Q', text: 'A full turn flat on your belly. Costs speed.' },
  { id: 'carve-roll', label: 'Carve roll', how: 'Shift + A or D in a hard turn', text: 'Roll while banked past 45 degrees and keep carving.' },
  { id: 'tuck-dive', label: 'Tuck dive', how: 'hold Shift', text: 'Fold the wings and dive past 230 km/h for over a second.' },
  { id: 'flare-climb', label: 'Flare climb', how: 'S at speed', text: 'Pull up hard from a fast dive and climb 12 m or more.' },
  { id: 'float', label: 'Float', how: 'hold Space', text: 'Wings wide and slow, within 45 m of the terrain, for 2 s.' },
  { id: 'carve', label: 'Carve', how: 'hold A or D', text: 'A hard banked turn within 30 m of the terrain for 1.5 s.' },
  { id: 'back-fly', label: 'Back fly', how: 'X', text: 'Roll onto your back and hold it.' },
  { id: 'close-pass', label: 'Close pass', how: 'fly close', text: 'Pass within 7 m of rock, trees or buildings at speed.' }
];

export const COMBOS = [
  { id: 'corkscrew', label: 'CORKSCREW', pts: 150, text: 'Roll one way, then straight back the other way.' },
  { id: 'swoop', label: 'SWOOP', pts: 200, text: 'Tuck dive, then pull up into a flare climb.' },
  { id: 'rodeo', label: 'RODEO', pts: 180, text: 'Back fly, then a barrel roll.' },
  { id: 'wall-dancer', label: 'WALL DANCER', pts: 160, text: 'A barrel roll within 15 m of the terrain.' },
  { id: 'needle', label: 'THREAD THE NEEDLE', pts: 250, text: 'A close pass under 4 m during a barrel roll.' },
  { id: 'hat-trick', label: 'HAT TRICK', pts: 220, text: 'Three close passes in one chain.' },
  { id: 'full-house', label: 'FULL HOUSE', pts: 400, text: 'Four different tricks in one chain.' },
  { id: 'tornado', label: 'TORNADO', pts: 220, text: 'A flat spin and a barrel roll back to back.' },
  { id: 'mobius', label: 'MOBIUS', pts: 260, text: 'A flip and a roll back to back.' },
  { id: 'cliff-flip', label: 'CLIFF FLIP', pts: 240, text: 'A flip within 20 m of the terrain.' },
  { id: 'whirlwind', label: 'WHIRLWIND', pts: 240, text: 'A carve roll, then a flat spin.' },
  { id: 'grand-slam', label: 'GRAND SLAM', pts: 600, text: 'Five different tricks in one chain.' }
];
const COMBO_DEF = Object.fromEntries(COMBOS.map((c) => [c.id, c]));

const SKILLS = new Set(['clean-exit', 'clean-pull']);
export function isSkill(name) { return SKILLS.has(name); }
export function isCombo(name) { return typeof name === 'string' && name.startsWith('combo-'); }

const ALIASES = {
  'barrelroll': 'barrel-roll', 'roll': 'barrel-roll', 'barrel': 'barrel-roll',
  'tuck': 'tuck-dive', 'tuckdive': 'tuck-dive', 'dive': 'tuck-dive',
  'backfly': 'back-fly', 'back-flying': 'back-fly',
  'backflip': 'back-flip', 'frontflip': 'front-flip', 'back-fly-flip': 'flip', 'flatspin': 'flat-spin', 'carveroll': 'carve-roll',
  'flareclimb': 'flare-climb', 'climb': 'flare-climb'
};

const CHAIN_GAP = 4.5;
const FRESH_GAP = 12;
const CHAIN_STEP = 0.25;
const CHAIN_MAX = 2;
const CHAIN_NEAR = 60;
const SEQ_GAP = 3.2;
const REPEAT_DECAY = 0.5;
const RUN_DECAY = 0.85;
const RUN_DECAY_MIN = 0.15;
const LOW_RANGE = 30;
const LOW_MULT = 1.5;
const FLOAT_WING = 0.92;
const FLOAT_MAX_SPEED = 34;
const FLOAT_NEAR = 45;
const FLOAT_MIN_SPEED = 14;
const TUCK_WING = 0.3;
const TUCK_SPEED = 42;
const CARVE_BANK = 0.95;
const CARVE_SPEED = 32;
const CARVE_NEAR = 30;
const CARVE_G = 2.0;
const CORK_GAP = 2.6;
const SWOOP_GAP = 10;
const RODEO_GAP = 3;
const NEEDLE_DIST = 4;
const NEEDLE_AFTER = 0.4;
const WALL_DANCE = 15;
const CLIFF_FLIP = 20;
const MIX_GAP = 2.2;
const FLIPS = new Set(['front-flip', 'back-flip', 'flip']);
const ROLLS = new Set(['barrel-roll', 'carve-roll']);
const QUEUE_NAMES = { 2: 'DOUBLE', 3: 'TRIPLE' };
const EXIT_GOOD = 105;
const EXIT_MAX = 150;
const EXIT_PTS = 80;
const PULL_SLOW = 30;
const PULL_FAST = 40;
const PULL_PTS = 70;

function normName(n) {
  const k = String(n || '').toLowerCase().trim().replace(/[\s_]+/g, '-');
  return ALIASES[k] || ALIASES[k.replace(/-/g, '')] || k;
}

function labelFor(name) {
  if (isCombo(name)) { const c = COMBO_DEF[name.slice(6)]; return c ? c.label : name.slice(6).replace(/-/g, ' ').toUpperCase(); }
  const d = TRICKS[name];
  return d ? d.label : name.replace(/-/g, ' ').toUpperCase();
}

function round5(v) { return Math.max(0, Math.round(v / 5) * 5); }

export function trickLabel(name) { return labelFor(normName(name)); }

export function createTricks() {
  const seen = new WeakSet();
  const fromPhysics = new Set();
  const out = [];
  const listeners = [];
  const anyListeners = [];
  let queue = [];
  const state = {
    total: 0,
    list: [],
    chain: 0,
    chainNames: [],
    used: {},
    comboUsed: {},
    lastEnd: -1e9,
    lastT: null,
    float: null,
    tuck: null,
    carve: null,
    rollAcc: 0,
    rollIdle: 0,
    lastRoll: null,
    pendingRoll: null,
    rollMinProx: Infinity,
    rollEndT: -1e9,
    rollEndProx: Infinity,
    active: null,
    exit: null,
    lastMode: null,
    seq: [],
    seqT: -1e9,
    recent: [],
    combos: [],
    closePasses: 0,
    holdT: -1e9,
    freshT: -1e9,
    sameRun: 1,
    linkName: null,
    linkT: -1e9
  };

  function broadcast(ev) {
    for (const fn of anyListeners) { try { fn(ev); } catch (_) {} }
  }

  function seqReset() {
    state.seq = [];
    state.comboUsed = {};
    state.chain = 0;
    state.chainNames = [];
  }

  function seqTouch(t) {
    if (!api.onScore && t - state.seqT > SEQ_GAP) seqReset();
    state.seqT = t;
  }

  function award(name, flyer, t, extra) {
    const combo = isCombo(name);
    const def = combo ? (COMBO_DEF[name.slice(6)] || { label: labelFor(name), pts: 150 }) : (TRICKS[name] || { label: labelFor(name), pts: 120 });
    let base = def.pts;
    const dur = extra && extra.duration != null ? extra.duration : null;
    if (def.perSec && dur != null) base += def.perSec * Math.max(0, Math.min(def.maxSec || 8, dur) - (def.minSec || 0));
    if (extra && extra.speedGain > 0) base += Math.min(80, extra.speedGain * 2);
    if (extra && extra.gain > 0) base += Math.min(90, extra.gain * 1.5);
    if (extra && extra.bonus > 0) base += extra.bonus;
    if (extra && typeof extra.quality === 'number') base *= 0.6 + 0.4 * Math.max(0, Math.min(1, extra.quality));
    const skill = SKILLS.has(name);
    if (!skill) seqTouch(t);
    if (!api.onScore && t - state.lastEnd > CHAIN_GAP) { state.chain = 0; state.chainNames = []; }
    const dir = extra && extra.dir ? Math.sign(extra.dir) : 0;
    const key = name + (dir ? (dir > 0 ? '+' : '-') : '');
    const queuedRoll = (ROLLS.has(name) || FLIPS.has(name) || name === 'flat-spin') && extra && extra.queued > 1;
    let reps = 0;
    if (!queuedRoll) for (const k of state.chainNames) {
      if (k === key) reps += 1;
      else if (k.slice(0, -1) === name && dir) reps += 0.5;
    }
    if (queuedRoll) base *= 1 + 0.25 * Math.min(4, extra.queued - 1);
    const fresh = !skill && !combo && !state.seq.some((s) => s.name === name) && !state.recent.some((s) => s.name === name && t - s.t < FRESH_GAP);
    if (!skill) {
      state.chain += 1;
      state.chainNames.push(key);
    }
    state.lastEnd = t;
    const prox = flyer && Number.isFinite(flyer.proximity) ? flyer.proximity : Infinity;
    const chainMult = !api.onScore && prox < CHAIN_NEAR && !skill ? Math.min(CHAIN_MAX, 1 + CHAIN_STEP * (state.chain - 1)) : 1;
    const used = state.used[name] || 0;
    state.used[name] = used + 1;
    const repeat = Math.pow(REPEAT_DECAY, reps) * Math.max(RUN_DECAY_MIN, Math.pow(RUN_DECAY, queuedRoll ? 0 : used));
    const low = prox < LOW_RANGE;
    const pts = round5(base * chainMult * repeat * (low && !api.onScore ? LOW_MULT : 1));
    let label = def.label || labelFor(name);
    const queued = extra && extra.queued > 1 ? extra.queued : 0;
    const same = extra && extra.sameRun > 1 ? extra.sameRun : 0;
    if (queuedRoll && same >= 2) label = (QUEUE_NAMES[same] || same + 'X') + ' ' + label;
    const ev = { type: 'trick', name, label, pts, base: round5(base), chain: skill ? 0 : state.chain, chainMult, repeat, low, dir, duration: dur, t, fresh, combo, skill, prox: Number.isFinite(prox) ? Math.round(prox * 10) / 10 : null, variety: 0 };
    if (combo) ev.comboId = name.slice(6);
    if (!skill && !combo) { state.seq.push({ name, dir, t, prox }); state.recent.push({ name, dir, t }); if (state.recent.length > 12) state.recent.shift(); }
    if (fresh || combo) state.freshT = t;
    ev.variety = distinctInSeq();
    state.total += pts;
    state.list.push(ev);
    out.push(ev);
    queue.push(ev);
    if (queue.length > 48) queue.shift();
    if (combo) state.combos.push(ev.comboId);
    if (api.onScore) { try { api.onScore(ev, flyer); } catch (_) {} }
    for (const fn of listeners) { try { fn(ev); } catch (_) {} }
    broadcast(ev);
    if (!combo && !skill) checkCombos(flyer, t, ev);
    return ev;
  }

  function distinctInSeq() {
    const s = new Set();
    for (const e of state.seq) if (e.name !== 'close-pass') s.add(e.name);
    return s.size;
  }

  function giveCombo(id, flyer, t) {
    const n = state.comboUsed[id] || 0;
    if (n >= (id === 'full-house' || id === 'hat-trick' || id === 'grand-slam' ? 1 : 2)) return;
    state.comboUsed[id] = n + 1;
    award('combo-' + id, flyer, t, null);
  }

  function checkCombos(flyer, t, ev) {
    const seq = state.seq;
    const last = seq[seq.length - 1];
    const prev = seq.length > 1 ? seq[seq.length - 2] : null;
    if (last && prev && last.name === 'barrel-roll' && prev.name === 'barrel-roll' && last.dir && prev.dir && last.dir !== prev.dir && last.t - prev.t <= CORK_GAP && !last.cork) {
      last.cork = true;
      giveCombo('corkscrew', flyer, t);
    }
    if (last && last.name === 'flare-climb') {
      const rec = state.recent;
      for (let i = rec.length - 2; i >= 0; i--) {
        const s = rec[i];
        if (t - s.t > SWOOP_GAP) break;
        if (s.name === 'tuck-dive' && !s.swoop) { s.swoop = true; giveCombo('swoop', flyer, t); break; }
      }
    }
    if (last && prev && last.name === 'barrel-roll' && prev.name === 'back-fly' && last.t - prev.t <= RODEO_GAP + 1.2 && !prev.rodeo) {
      prev.rodeo = true;
      giveCombo('rodeo', flyer, t);
    }
    if (ev && ROLLS.has(ev.name)) {
      const mp = Math.min(state.rollMinProx, Number.isFinite(ev.prox) ? ev.prox : Infinity);
      if (mp < WALL_DANCE) giveCombo('wall-dancer', flyer, t);
    }
    if (ev && FLIPS.has(ev.name)) {
      const mp = Math.min(state.rollMinProx, Number.isFinite(ev.prox) ? ev.prox : Infinity);
      if (mp < CLIFF_FLIP) giveCombo('cliff-flip', flyer, t);
    }
    if (last && prev && last.name === 'flat-spin' && prev.name === 'carve-roll' && last.t - prev.t <= MIX_GAP + 0.3 && !last.mix) { last.mix = true; giveCombo('whirlwind', flyer, t); }
    if (last && prev && last.t - prev.t <= MIX_GAP && !last.mix) {
      const pair = (a, b) => (a(last.name) && b(prev.name)) || (a(prev.name) && b(last.name));
      const isRoll = (n) => ROLLS.has(n), isFlip = (n) => FLIPS.has(n), isSpin = (n) => n === 'flat-spin';
      if (pair(isSpin, isRoll)) { last.mix = true; giveCombo('tornado', flyer, t); }
      else if (pair(isFlip, isRoll)) { last.mix = true; giveCombo('mobius', flyer, t); }
    }
    if (distinctInSeq() >= 4) giveCombo('full-house', flyer, t);
    if (distinctInSeq() >= 5) giveCombo('grand-slam', flyer, t);
  }

  function closePass(flyer, t, dist) {
    seqTouch(t);
    const rolling = !!(flyer && flyer.trick && flyer.trick.name === 'barrel-roll') || t - state.rollEndT <= NEEDLE_AFTER;
    state.seq.push({ name: 'close-pass', dir: 0, t, prox: dist, rolling });
    state.closePasses += 1;
    const ev = { type: 'close-pass', dist, rolling, t };
    queue.push(ev);
    if (queue.length > 48) queue.shift();
    broadcast(ev);
    if (rolling && dist < NEEDLE_DIST) giveCombo('needle', flyer, t);
    if (state.seq.filter((s) => s.name === 'close-pass').length >= 3) giveCombo('hat-trick', flyer, t);
  }

  function detectFloat(flyer, t, dt) {
    if (fromPhysics.has('float') || flyer.wing == null) return;
    const v = flyer.vel.length();
    const sink = -flyer.vel.y;
    const prox = Number.isFinite(flyer.proximity) ? flyer.proximity : Infinity;
    const ok = flyer.mode === 'wingsuit' && flyer.wing >= FLOAT_WING && v < FLOAT_MAX_SPEED && v > FLOAT_MIN_SPEED && sink < 12 && prox < FLOAT_NEAR && !(flyer.stall > 0.3);
    const f = state.float;
    if (ok) {
      if (!f) state.float = { start: t, bad: 0 };
      else { f.bad = 0; if (t - f.start >= TRICKS.float.maxSec) { state.float = { start: t, bad: 0 }; award('float', flyer, t, { duration: t - f.start }); } }
    } else if (f) {
      f.bad += dt;
      if (f.bad > 0.35 || flyer.mode !== 'wingsuit') {
        const dur = t - f.bad - f.start;
        state.float = null;
        if (dur >= TRICKS.float.minSec && flyer.mode === 'wingsuit') award('float', flyer, t, { duration: dur });
      }
    }
  }

  function detectTuck(flyer, t, dt) {
    if (fromPhysics.has('tuck-dive') || flyer.wing == null || Array.isArray(flyer.events)) return;
    const v = flyer.vel.length();
    const ok = flyer.mode === 'wingsuit' && flyer.wing <= TUCK_WING && v > TUCK_SPEED && flyer.vel.y < -12;
    const k = state.tuck;
    if (ok) {
      if (!k) state.tuck = { start: t, v0: v, bad: 0 };
      else k.bad = 0;
    } else if (k) {
      k.bad += dt;
      const released = flyer.wing > 0.45 || flyer.mode !== 'wingsuit' || k.bad > 0.4;
      if (released) {
        const dur = t - k.bad - k.start;
        state.tuck = null;
        if (dur >= TRICKS['tuck-dive'].minSec && flyer.mode === 'wingsuit') award('tuck-dive', flyer, t, { duration: dur, speedGain: Math.max(0, v - k.v0) });
      }
    }
  }

  function detectCarve(flyer, t, dt) {
    if (fromPhysics.has('carve') || typeof flyer.bank !== 'number') return;
    const v = flyer.vel.length();
    const prox = Number.isFinite(flyer.proximity) ? flyer.proximity : Infinity;
    const load = typeof flyer.carve === 'number' ? flyer.carve : null;
    const hard = load != null ? Math.abs(load) >= CARVE_G : Math.abs(flyer.bank) >= CARVE_BANK;
    const sd = Math.sign(load != null && load !== 0 ? load : flyer.bank);
    const ok = flyer.mode === 'wingsuit' && !flyer.trick && hard && v > CARVE_SPEED && prox < CARVE_NEAR && !(flyer.stall > 0.3) && !(Math.abs(flyer.spin || 0) > 0.6);
    const c = state.carve;
    if (ok) {
      if (!c) state.carve = { start: t, bad: 0, dir: sd };
      else if (sd !== c.dir) { const dur = t - c.start, d0 = c.dir; state.carve = { start: t, bad: 0, dir: sd }; if (dur >= TRICKS.carve.minSec) award('carve', flyer, t, { duration: dur, dir: d0 }); }
      else { c.bad = 0; if (t - c.start >= TRICKS.carve.maxSec) { state.carve = { start: t, bad: 0, dir: sd }; award('carve', flyer, t, { duration: t - c.start, dir: sd }); } }
    } else if (c) {
      c.bad += dt;
      if (c.bad > 0.3 || flyer.mode !== 'wingsuit') {
        const dur = t - c.bad - c.start;
        state.carve = null;
        if (dur >= TRICKS.carve.minSec && flyer.mode === 'wingsuit') award('carve', flyer, t, { duration: dur, dir: c.dir });
      }
    }
  }

  function trackRoll(flyer, t) {
    const rolling = flyer.mode === 'wingsuit' && flyer.trick && flyer.trick.name !== 'back-fly';
    const prox = Number.isFinite(flyer.proximity) ? flyer.proximity : Infinity;
    if (rolling) {
      if (!state.rollOn) { state.rollOn = true; state.rollMinProx = prox; }
      else if (prox < state.rollMinProx) state.rollMinProx = prox;
    } else if (state.rollOn) {
      state.rollOn = false;
      state.rollEndT = t;
      state.rollEndProx = state.rollMinProx;
    }
  }

  function detectRoll(flyer, t, dt) {
    if (fromPhysics.has('barrel-roll') || typeof flyer.roll !== 'number' || Array.isArray(flyer.events)) { state.lastRoll = null; state.pendingRoll = null; return; }
    if (state.pendingRoll && t >= state.pendingRoll.at) {
      const p = state.pendingRoll;
      state.pendingRoll = null;
      if (flyer.mode === 'wingsuit') award('barrel-roll', flyer, t, { dir: p.dir });
    }
    if (flyer.mode !== 'wingsuit') { state.lastRoll = null; state.rollAcc = 0; return; }
    if (state.lastRoll == null) { state.lastRoll = flyer.roll; return; }
    let d = flyer.roll - state.lastRoll;
    state.lastRoll = flyer.roll;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) < 0.002) {
      state.rollIdle += dt;
      if (state.rollIdle > 0.8) state.rollAcc = 0;
    } else {
      state.rollIdle = 0;
      state.rollAcc += d;
    }
    if (Math.abs(state.rollAcc) >= Math.PI * 2 * 0.92) {
      state.pendingRoll = { at: t + 0.35, dir: Math.sign(state.rollAcc) };
      state.rollAcc = 0;
    }
  }

  function detectExit(flyer, t) {
    const mode = flyer.mode;
    if (mode === 'wingsuit' && state.lastMode !== 'wingsuit' && (state.lastMode === 'ready' || t < 0.3)) state.exit = { y0: flyer.pos.y, done: false };
    if (mode !== state.lastMode && (mode === 'canopy' || mode === 'crashed' || mode === 'landed')) seqReset();
    state.lastMode = mode;
    const ex = state.exit;
    if (ex && !ex.done && mode !== 'wingsuit') ex.done = true;
  }

  function readEvents(flyer, t) {
    const evs = flyer.events;
    if (!evs || !evs.length) return;
    for (const e of evs) {
      if (!e || typeof e !== 'object' || seen.has(e)) continue;
      seen.add(e);
      if (e.type === 'start' && !state.exitAwarded && typeof e.drop === 'number') {
        state.exitAwarded = true;
        if (state.exit) state.exit.done = true;
        if (e.drop <= EXIT_MAX) award('clean-exit', flyer, t, { drop: e.drop, bonus: EXIT_PTS * Math.max(0, Math.min(1, (EXIT_MAX - e.drop) / (EXIT_MAX - EXIT_GOOD))) });
        continue;
      }
      if (e.type === 'canopy' && typeof e.speed === 'number') {
        if (e.speed <= PULL_FAST && flyer.time > 3) award('clean-pull', flyer, t, { speed: e.speed, bonus: PULL_PTS * Math.max(0, Math.min(1, (PULL_FAST - e.speed) / (PULL_FAST - PULL_SLOW))) });
        continue;
      }
      if (e.type === 'nearmiss' && typeof e.dist === 'number') {
        if (flyer.mode === 'wingsuit') closePass(flyer, t, e.dist);
        continue;
      }
      if (e.type === 'trick-start' && e.name) {
        const ev = { type: 'trick-start', name: normName(e.name), dir: e.dir || 0, chain: e.chain || 1, dur: e.dur || null, t };
        queue.push(ev);
        if (queue.length > 48) queue.shift();
        broadcast(ev);
        continue;
      }
      if (e.type === 'trick-blocked' && e.name) {
        const ev = { type: 'trick-blocked', name: normName(e.name), clear: Number.isFinite(e.clear) ? e.clear : null, t };
        queue.push(ev);
        if (queue.length > 48) queue.shift();
        broadcast(ev);
        continue;
      }
      if (e.type !== 'trick') continue;
      let name = normName(e.name);
      if (!name) continue;
      fromPhysics.add(name);
      if (name === 'barrel-roll' && e.carve) name = 'carve-roll';
      if (ROLLS.has(name) || FLIPS.has(name) || name === 'flat-spin') { state.pendingRoll = null; trackRoll(flyer, t); }
      if (name === 'float') state.float = null;
      if (name === 'tuck-dive') state.tuck = null;
      if (name === 'carve') state.carve = null;
      if (flyer.mode !== 'wingsuit' && flyer.mode !== 'canopy') continue;
      if (flyer.mode === 'canopy') continue;
      const def = TRICKS[name];
      if (def && def.minGain && !((e.gain || 0) >= def.minGain)) continue;
      const linked = e.chain > 1 && t - state.linkT < 1.6;
      state.sameRun = linked && state.linkName === name ? state.sameRun + 1 : 1;
      state.linkName = name;
      state.linkT = t;
      award(name, flyer, t, { dir: e.dir, duration: e.duration != null ? e.duration : e.dur, speedGain: e.speedGain, gain: e.gain, quality: e.quality, queued: e.chain, sameRun: state.sameRun });
    }
  }

  function update(flyer, dt) {
    out.length = 0;
    if (!flyer) return out;
    const t = typeof flyer.time === 'number' ? flyer.time : (state.lastT || 0) + (dt || 0);
    let step = state.lastT == null ? 0 : t - state.lastT;
    if (!(step >= 0)) step = 0;
    if (step > 0.25) step = 0.25;
    state.lastT = t;
    detectExit(flyer, t);
    trackRoll(flyer, t);
    readEvents(flyer, t);
    if (flyer.mode === 'wingsuit' || state.float || state.tuck || state.carve) {
      if (step > 0 || flyer.mode !== 'wingsuit') {
        detectFloat(flyer, t, step);
        detectTuck(flyer, t, step);
        detectCarve(flyer, t, step);
      }
    }
    if (step > 0) detectRoll(flyer, t, step);
    if (flyer.mode === 'crashed') { state.float = null; state.tuck = null; state.carve = null; state.pendingRoll = null; }
    const v0 = flyer.vel ? flyer.vel.length() : 0;
    const busy = flyer.mode === 'wingsuit' && ((typeof flyer.wing === 'number' && flyer.wing <= TUCK_WING && v0 > TUCK_SPEED) || (flyer.trick && flyer.trick.name === 'back-fly') || state.float || state.carve || (flyer.vel && flyer.vel.y > 1 && t - state.freshT < 6));
    if (busy) state.holdT = t;
    const f = state.float, k = state.tuck, c = state.carve;
    if (f && t - f.start >= 0.8) state.active = { name: 'float', label: TRICKS.float.label, time: t - f.start, ready: t - f.start >= TRICKS.float.minSec };
    else if (k && t - k.start >= 0.5) state.active = { name: 'tuck-dive', label: TRICKS['tuck-dive'].label, time: t - k.start, ready: t - k.start >= TRICKS['tuck-dive'].minSec };
    else if (c && t - c.start >= 0.6) state.active = { name: 'carve', label: TRICKS.carve.label, time: t - c.start, ready: t - c.start >= TRICKS.carve.minSec };
    else state.active = null;
    return out;
  }

  function reset() {
    state.total = 0;
    state.list = [];
    state.chain = 0;
    state.chainNames = [];
    state.used = {};
    state.comboUsed = {};
    state.lastEnd = -1e9;
    state.lastT = null;
    state.float = null;
    state.tuck = null;
    state.carve = null;
    state.rollAcc = 0;
    state.rollIdle = 0;
    state.lastRoll = null;
    state.pendingRoll = null;
    state.rollOn = false;
    state.rollMinProx = Infinity;
    state.rollEndT = -1e9;
    state.rollEndProx = Infinity;
    state.active = null;
    state.exit = null;
    state.exitAwarded = false;
    state.lastMode = null;
    state.seq = [];
    state.seqT = -1e9;
    state.recent = [];
    state.combos = [];
    state.closePasses = 0;
    state.holdT = -1e9;
    state.freshT = -1e9;
    state.sameRun = 1;
    state.linkName = null;
    state.linkT = -1e9;
    out.length = 0;
    queue = [];
  }

  function takeEvents() {
    const q = queue;
    queue = [];
    return q;
  }

  const api = {
    update,
    reset,
    takeEvents,
    chainEnd() { seqReset(); },
    on(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    onEvent(fn) { anyListeners.push(fn); return () => { const i = anyListeners.indexOf(fn); if (i >= 0) anyListeners.splice(i, 1); }; },
    onScore: null,
    get total() { return state.total; },
    get list() { return state.list; },
    get count() { return state.list.filter((e) => !e.skill && !e.combo).length; },
    get distinct() { return new Set(state.list.filter((e) => !e.skill && !e.combo).map((e) => e.name)).size; },
    get best() { return state.list.reduce((b, e) => (!e.skill && (!b || e.pts > b.pts) ? e : b), null); },
    get chain() { return state.chain; },
    get active() { return state.active; },
    get combos() { return state.combos.slice(); },
    get closePasses() { return state.closePasses; },
    get sequence() { return state.seq.map((s) => ({ name: s.name, dir: s.dir, t: s.t })); },
    get variety() { return distinctInSeq(); },
    get holding() { return state.lastT != null && state.lastT - state.holdT < 0.05; },
    setQuality() {}
  };
  return api;
}
