import { sha256, b64u, canonical, isId, bytesOf } from './hash.js';
import { Opened, draw, throwDice, throwOpening } from './dice.js';
import { signer as realSigner, words, isSignKey, isSealKey } from './seal.js';

export const MAX_SEATS = 4;
export const MOVE = /^[!-?A-~][!-~]{0,39}$/;
const GAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STAMPS_KEPT = 24;
const MOST_KEYS = 400;
const MOST_SIGNERS = 120;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const plainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export const cleanName = (v) => {
  const out = Array.from(String(v == null ? '' : v).normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cn}\p{Cs}]/gu, '').replace(/\s+/g, ' ').trim()).slice(0, 24).join('').trim();
  return out;
};

export const chainLength = (max) => max + 1;

const cleanSeat = (x) => {
  if (!plainObject(x)) return null;
  if (typeof x.n !== 'string' || cleanName(x.n) !== x.n) return null;
  if (x.g === -1) return { n: x.n, g: -1 };
  if (!isInt(x.g, 0, 99) || !isSignKey(x.s) || !isSealKey(x.e) || !bytesOf(x.c, 32)) return null;
  return { n: x.n, g: x.g, s: x.s, e: x.e, c: x.c };
};

export const cleanStart = (raw) => {
  if (!plainObject(raw) || !isId(raw.id) || typeof raw.g !== 'string' || raw.g.length > 40 || !GAME.test(raw.g)) return null;
  if (!isInt(raw.v, 1, 9999) || !isInt(raw.m, 1, 4096) || !plainObject(raw.o) || !Array.isArray(raw.s) || raw.s.length < 2 || raw.s.length > MAX_SEATS) return null;
  if (!isInt(raw.f, -1, raw.s.length - 1) || !isInt(raw.by, 0, raw.s.length - 1) || !isInt(raw.w, 0, 600)) return null;
  const s = raw.s.map(cleanSeat);
  if (s.some((x) => !x) || s[raw.by].g < 0) return null;
  const people = s.filter((x) => x.g >= 0);
  if (new Set(people.map((x) => x.s)).size !== people.length || new Set(people.map((x) => x.c)).size !== people.length || new Set(people.map((x) => x.g)).size < 2) return null;
  let o;
  try {
    const wire = canonical(raw.o);
    if (wire.length > 1024) return null;
    o = JSON.parse(wire);
  } catch (_) { return null; }
  return { id: raw.id, g: raw.g, v: raw.v, m: raw.m, w: raw.w, o, f: raw.f, by: raw.by, s };
};

export const termsOf = (t) => b64u(sha256(`mentria-play-terms-v1|${canonical([t.id, t.g, t.v, t.m, t.w, t.o, t.f, t.by, t.s, t.e, t.c, t.n])}`));

const startTerms = (start) => {
  const h = start.s[start.by];
  return termsOf({ id: start.id, g: start.g, v: start.v, m: start.m, w: start.w, o: start.o, f: start.f, by: start.by, s: h.s, e: h.e, c: h.c, n: h.n });
};

const set = (list, i, v) => { const out = list.slice(); out[i] = v; return out; };

export class Ledger {
  constructor(start, rules, { signer = realSigner } = {}) {
    this.start = start;
    this.rules = rules;
    this.dicey = !!rules.skip;
    this.signer = signer;
    this.opened = new Map();
    this.stamps = new Map();
    this.checked = new Set();
    this.open = null;
    this.terms = startTerms(start);
    this.settledFrom = new WeakMap();
    this.options = null;
    try { this.options = rules.options(JSON.parse(JSON.stringify(start.o))); } catch (_) { this.options = null; }
    const [least, most] = rules.seats;
    this.fault = start.g !== rules.id ? 'game' : start.v > rules.v ? 'newer' : start.v < rules.oldest ? 'older' : start.m !== rules.max || !this.options || start.s.length < least || start.s.length > most ? 'terms' : null;
    const seats = start.s;
    for (const x of seats) if (x.g >= 0) this.opened.set(x.c, new Opened(x.c, chainLength(start.m)));
    this.firm = new Set(this.opened.keys());
    this.seats = new Set(seats.filter((x) => x.g >= 0).map((x) => x.s));
    this.guard = null;
    const fixed = start.f >= 0 && !rules.opening;
    this.root = {
      n: 0, h: b64u(sha256(`mentria-play-start-v1|${canonical(start)}`)), up: null, entry: null, by: -1, auto: false, dice: null,
      seats, state: fixed && !this.fault ? this.begin(start.f) : null, roll: 1, here: seats.map((x) => x.g >= 0), since: seats.map(() => 0), lates: seats.map(() => 0), owes: seats.map(() => false), recent: [], keyFrom: seats.map(() => 0), given: [], end: null
    };
    this.close(this.root);
  }

  begin(first, opening) {
    try {
      const ctx = { v: this.start.v, options: this.options, seats: this.start.s.length, first };
      if (opening) ctx.opening = opening;
      return this.rules.start(ctx);
    } catch (_) { return null; }
  }

  close(w) {
    if (w.end || !w.state) return w;
    let r = null;
    try { r = this.rules.result(w.state); } catch (_) { r = null; }
    if (r) w.end = { winner: r.winner === null || r.winner === undefined ? null : r.winner, reason: String(r.reason) };
    else if (w.n >= this.start.m) w.end = { winner: null, reason: 'length' };
    return w;
  }

  turnOf(w) {
    if (w.end || !w.state) return -1;
    return this.rules.turn(w.state);
  }

  need(w) {
    if (w.end) return 0;
    if (!w.state) return this.rules.opening ? 2 : 1;
    return this.rules.dice(w.state);
  }

  people(w) { return w.seats.map((x, i) => i).filter((i) => w.here[i]); }
  groups(w) { return new Set(this.people(w).map((i) => w.seats[i].g)); }

  valueOf(w, seat, roll) {
    const o = this.opened.get(w.seats[seat].c);
    return o ? o.get(roll) : null;
  }

  values(w) {
    const list = this.people(w).map((i) => this.valueOf(w, i, w.roll));
    return list.length && list.every(Boolean) ? list : null;
  }

  settle(w) {
    if (w.state || w.end || this.fault) return w;
    const kept = this.settledFrom.get(w);
    if (kept) return kept;
    const values = this.values(w);
    if (!values) return w;
    let first = this.start.f;
    let opening;
    if (this.rules.opening) {
      opening = throwOpening(this.start.id, w.roll, values);
      first = opening[0] > opening[1] ? 0 : 1;
    } else [first] = draw(this.start.id, w.roll, values, [this.start.s.length]);
    const state = this.begin(first, opening);
    if (!state) return w;
    const out = this.close({ ...w, state, roll: w.roll + 1, first, opening: opening || null });
    this.settledFrom.set(w, out);
    return out;
  }

  roller(w) { return w.state ? this.turnOf(w) : this.start.by; }

  line(w) {
    const actor = this.roller(w);
    const total = w.seats.length;
    if (actor < 0) return [];
    const busy = w.here[actor] ? w.seats[actor].g : -2;
    const able = (i) => w.here[i] && w.seats[i].g !== busy;
    const out = [];
    const add = (i) => { if (i !== undefined && able(i) && !out.some((j) => w.seats[j].g === w.seats[i].g)) out.push(i); };
    add(w.recent.find((i) => i !== actor && able(i)));
    for (let k = 1; k <= total; k++) add((actor + k) % total);
    return out;
  }

  dice(w) {
    const count = this.need(w);
    if (!count || !w.state) return [];
    const values = this.values(w);
    return values ? throwDice(this.start.id, w.roll, values, count) : null;
  }

  hashAt(w, n) {
    let x = w;
    while (x && x.n > n) x = x.up;
    return x && x.n === n ? x.h : null;
  }

  noteOk(w, seat, kind, n, sig, from, extra) {
    if (!isInt(n, 0, w.n) || n < from || !w.seats[seat] || !w.seats[seat].s) return false;
    return this.sound(words.note(this.start.id, kind, n, this.hashAt(w, n), extra), sig, w.seats[seat].s);
  }

  sound(said, sig, s) {
    if (typeof sig !== 'string' || sig.length > 200) return false;
    const id = `${s}|${sig}|${said}`;
    if (this.checked.has(id)) return true;
    if (!this.signer.verify(said, sig, s)) return false;
    if (this.checked.size > 4000) this.checked.clear();
    this.checked.add(id);
    return true;
  }

  next(w0, entry) {
    if (this.fault || w0.end) return null;
    const early = !w0.state && plainObject(entry) && (entry.k === 'away' || entry.k === 'seat') && entry.r === w0.roll;
    const w = early ? w0 : this.settle(w0);
    if (w.end) return null;
    try {
      if (typeof entry === 'string') return this.nextMove(w, entry, entry, null);
      if (!plainObject(entry) || typeof entry.k !== 'string') return null;
      const make = { m: 'nextMove', a: 'nextAuto', late: 'nextLate', away: 'nextAway', draw: 'nextDraw', resign: 'nextResign', seat: 'nextSeat' }[entry.k];
      if (!make) return null;
      return entry.k === 'm' ? this.nextMove(w, entry, entry.x, entry.b) : this[make](w, entry);
    } catch (_) { return null; }
  }

  grow(w, entry, by, more) {
    return this.close({ ...w, n: w.n + 1, h: b64u(sha256(`mentria-play-step-v1|${w.h}|${canonical(entry)}`)), up: w, entry, by, auto: false, dice: null, opening: null, ...more });
  }

  exact(entry, keys) {
    return Object.keys(entry).every((k) => k === 'k' || keys.includes(k));
  }

  onRoll(w, r) { return this.dicey ? r === w.roll : r === undefined; }

  mayReturn(w, z, n, sig, forgive = false) { return isInt(z, 0, w.seats.length - 1) && w.seats[z].g >= 0 && !w.here[z] && (forgive || !w.owes[z]) && this.noteOk(w, z, 'back', n, sig, w.since[z]); }

  returning(w, back, forgive = false) {
    if (!Array.isArray(back) || !back.length || back.length >= MAX_SEATS) return null;
    let { here } = w;
    for (const b of back) {
      if (!Array.isArray(b) || b.length !== 3 || !this.mayReturn({ ...w, here }, ...b, forgive)) return null;
      here = set(here, b[0], true);
    }
    return here;
  }

  nextMove(w, entry, x, back) {
    const t = this.turnOf(w);
    if (t < 0 || !w.here[t] || typeof x !== 'string' || !MOVE.test(x)) return null;
    if (typeof entry !== 'string' && (!this.exact(entry, ['x', 'b']) || !this.returning(w, back))) return null;
    const dice = this.dice(w);
    if (!dice) return { wait: true };
    const move = this.rules.read(w.state, x, dice);
    if (move === null || move === undefined || this.rules.write(move) !== x) return null;
    const state = this.rules.play(w.state, move, dice);
    let here = w.here;
    let lates = set(w.lates, t, 0);
    let since = w.since;
    if (back) {
      const after = this.rules.turn(state);
      if (after < 0 || after === t) return null;
      here = this.returning(w, back);
      for (const [z] of back) {
        lates = set(lates, z, 0);
        since = set(since, z, w.n + 1);
      }
    }
    return this.grow(w, entry, t, { state, dice, here, lates, since, roll: w.roll + (dice.length ? 1 : 0), recent: [t].concat(w.recent.filter((i) => i !== t)), move });
  }

  autoText(w) {
    const dice = this.dice(w);
    return dice ? this.rules.write(this.rules.auto(w.state, dice)) : null;
  }

  playAuto(w, entry, by, more) {
    const dice = this.dice(w);
    if (!dice) return { wait: true };
    const move = this.rules.auto(w.state, dice);
    if (this.rules.write(move) !== entry.x) return null;
    return this.grow(w, entry, by, { state: this.rules.play(w.state, move, dice), dice, auto: true, roll: w.roll + (dice.length ? 1 : 0), move, ...more });
  }

  nextAuto(w, entry) {
    const t = this.turnOf(w);
    if (t < 0 || w.here[t] || !this.rules.auto || !this.exact(entry, ['x']) || this.groups(w).size < 2) return null;
    const out = this.playAuto(w, entry, t, {});
    if (out && !out.wait && w.owes[t] && this.turnOf(out) !== t) out.owes = set(w.owes, t, false);
    return out;
  }

  timed(w, s) {
    return isInt(s, 0, w.seats.length - 1) && this.groups(w).size >= 3 && this.line(w).includes(s);
  }

  nextLate(w, entry) {
    const t = this.turnOf(w);
    if (t < 0 || !w.here[t] || !this.exact(entry, ['s', 'x']) || !this.timed(w, entry.s) || !this.rules.skip || !this.rules.auto) return null;
    const lates = set(w.lates, t, w.lates[t] + 1);
    const out = { lates };
    if (lates[t] >= 2) {
      out.here = set(w.here, t, false);
      out.since = set(w.since, t, w.n + 1);
      out.lates = set(lates, t, 0);
    }
    if (entry.x !== undefined) return this.playAuto(w, entry, entry.s, out);
    if (!this.need(w)) return null;
    return this.grow(w, entry, entry.s, { ...out, state: this.rules.skip(w.state), roll: w.roll + 1 });
  }

  nextAway(w, entry) {
    const { s, z, p, b, f } = entry;
    const t = this.roller(w);
    const last = w.seats.length - 1;
    if (!this.exact(entry, ['s', 'z', 'p', 'r', 'b', 'f']) || !this.onRoll(w, entry.r) || !isInt(s, 0, last) || !isInt(z, 0, last) || !w.here[z] || w.seats[z].g === w.seats[s].g) return null;
    if (p !== undefined && (!Array.isArray(p) || p.length !== 2 || !this.noteOk(w, z, 'leave', p[0], p[1], w.since[z]))) return null;
    if (w.seats.length < 3) return null;
    const few = this.groups(w).size < 3;
    if (few && p !== undefined) return b === undefined && f === undefined && w.here[s] ? this.grow(w, entry, s, { here: set(w.here, z, false), end: { winner: null, reason: 'left' } }) : null;
    const back = b === undefined ? null : this.returning(w, b, true);
    if (few ? !back : b !== undefined) return null;
    if (!this.timed(back ? { ...w, here: back } : w, s)) return null;
    const need = this.need(w);
    if (p === undefined && (!need || (!back && w.state && z === t))) return null;
    if (f !== undefined && (f !== 1 || !need || !w.state || back || p !== undefined)) return null;
    const out = { here: set(back || w.here, z, false), since: set(w.since, z, w.n + 1), lates: set(w.lates, z, 0), roll: w.roll + (need ? 1 : 0) };
    for (const [i] of b || []) {
      out.since = set(out.since, i, w.n + 1);
      out.lates = set(out.lates, i, 0);
      out.owes = set(out.owes || w.owes, i, false);
    }
    if (!need) return this.grow(w, entry, s, out);
    if (!w.state) {
      if (z === t) {
        out.first = (t + 1) % w.seats.length;
        out.state = this.begin(out.first);
        if (!out.state) return null;
      }
      return this.grow(w, entry, s, out);
    }
    if (back || f || z === t || z === this.line(w)[0]) {
      if (!this.rules.skip) return null;
      out.state = this.rules.skip(w.state);
      if (w.owes[t]) out.owes = set(out.owes || w.owes, t, false);
      if (z !== t && !back) out.owes = set(out.owes || w.owes, z, true);
    }
    return this.grow(w, entry, s, out);
  }

  nextDraw(w, entry) {
    const t = this.turnOf(w);
    if (t < 0 || w.seats.length !== 2 || !this.rules.draws || !this.exact(entry, ['p']) || !this.noteOk(w, 1 - t, 'draw', w.n, entry.p, w.n)) return null;
    return this.grow(w, entry, t, { end: { winner: null, reason: 'agreed' } });
  }

  movedSince(w, seat, n) {
    for (let x = w; x && x.n > n; x = x.up) if (x.by === seat && !x.auto && x.entry.k !== 'resign') return true;
    return false;
  }

  nextResign(w, entry) {
    const t = this.turnOf(w);
    const { z, p } = entry;
    if (t < 0 || w.seats.length !== 2 || !this.exact(entry, ['z', 'p']) || !isInt(z, 0, 1)) return null;
    if (p === undefined ? z !== t : !Array.isArray(p) || p.length !== 2 || !this.noteOk(w, z, 'resign', p[0], p[1], w.keyFrom[z]) || this.movedSince(w, z, p[0])) return null;
    return this.grow(w, entry, p === undefined ? t : 1 - z, { end: { winner: 1 - z, reason: 'resigned' } });
  }

  nextSeat(w, entry) {
    const { s, z, q } = entry;
    const t = this.turnOf(w);
    const two = w.seats.length === 2;
    if (!this.exact(entry, ['s', 'z', 'q', 'b', 'r']) || !this.onRoll(w, entry.r) || !isInt(s, 0, w.seats.length - 1) || !isInt(z, 0, w.seats.length - 1) || s === z || !w.here[s] || w.seats[z].g < 0) return null;
    if (!two && (t !== s || w.here[z])) return null;
    const seat = cleanSeat(q);
    if (!seat || seat.g < 0 || canonical(seat) !== canonical(q)) return null;
    const every = [];
    for (let x = w; x; x = x.up) if (x.entry === null || (x.entry && x.entry.k === 'seat')) every.push(...x.seats);
    if (every.some((x) => x.g === seat.g || x.s === seat.s || x.c === seat.c || x.e === seat.e)) return null;
    if (entry.b !== undefined && (!Array.isArray(entry.b) || entry.b.length !== w.seats.length || !entry.b.every((x) => x === '' || (typeof x === 'string' && x.length <= 1500)))) return null;
    const need = this.need(w);
    const out = { seats: set(w.seats, z, seat), keyFrom: set(w.keyFrom, z, w.n + 1), since: set(w.since, z, w.n + 1), lates: set(w.lates, z, 0), owes: set(w.owes, z, false), recent: w.recent.filter((i) => i !== z), given: w.given.concat({ seat: z, by: s, at: w.n + 1 }) };
    if (two && need) {
      out.roll = w.roll + 1;
      if (w.state && t === s) {
        if (!this.rules.skip) return null;
        out.state = this.rules.skip(w.state);
      }
    }
    this.keysIn([entry]);
    return this.grow(w, entry, s, out);
  }

  keysIn(entries) {
    const out = this.start.s.map((x, seat) => ({ seat, s: x.s, c: x.c, g: x.g }));
    for (const e of Array.isArray(entries) ? entries : []) {
      if (!plainObject(e) || e.k !== 'seat' || !isInt(e.z, 0, this.start.s.length - 1)) continue;
      const q = cleanSeat(e.q);
      if (!q || q.g < 0) continue;
      if (!this.opened.has(q.c)) {
        if (this.opened.size >= MOST_KEYS && !this.spare()) break;
        this.opened.set(q.c, new Opened(q.c, chainLength(this.start.m)));
      }
      out.push({ seat: e.z, s: q.s, c: q.c, g: q.g });
      if (out.length > 60) break;
    }
    return out;
  }

  spare() {
    for (const c of this.opened.keys()) if (!this.firm.has(c)) return this.opened.delete(c);
    return false;
  }

  hold(log) { for (const w of log) if (w.entry && w.entry.k === 'seat') { this.firm.add(w.entry.q.c); this.seats.add(w.entry.q.s); } }

  spareSigner() {
    for (const s of this.stamps.keys()) if (!this.seats.has(s)) return this.stamps.delete(s);
    return false;
  }

  guarded(far, fn) {
    this.guard = { far, left: (this.start.s.length + 4) * chainLength(this.start.m), wrong: new Set() };
    try { return fn(); } finally { this.guard = null; }
  }

  addValue(c, roll, value) {
    const o = this.opened.get(c);
    if (!o || o.has(roll)) return false;
    const g = this.guard;
    if (!g) return o.add(roll, value);
    const cost = roll - (o.newest ? o.newest[0] : 0);
    if (roll > g.far || cost > g.left || g.wrong.has(c)) return false;
    g.left -= cost;
    if (o.add(roll, value)) return true;
    g.wrong.add(c);
    return false;
  }

  addStamp(raw) {
    const { s, n, h, r, v, sig } = raw || {};
    if (!isInt(n, 0, this.start.m) || typeof h !== 'string' || !bytesOf(h, 32) || typeof s !== 'string' || !isInt(r, 0, chainLength(this.start.m)) || typeof v !== 'string' || (r === 0) !== (v === '') || v.length > 43) return false;
    const own = this.stamps.get(s) || new Map();
    const id = `${h}|${r}`;
    if (own.has(id)) return false;
    if (!this.sound(words.step(this.start.id, n, h, r ? [r, v] : null), sig, s)) return false;
    if (!this.stamps.has(s) && this.stamps.size >= MOST_SIGNERS && !this.spareSigner()) return false;
    own.set(id, { s, n, h, r, v, sig });
    this.stamps.set(s, own);
    return true;
  }

  forget(logs) {
    const keep = new Set();
    for (const log of logs) for (const w of log) keep.add(w.h);
    for (const own of this.stamps.values()) {
      if (own.size <= STAMPS_KEPT) continue;
      const newest = new Set();
      for (const log of logs) {
        let best = null;
        const at = new Map(log.map((w) => [w.h, w.n]));
        for (const st of own.values()) if (at.get(st.h) === st.n && (!best || st.n > best.n)) best = st;
        if (best) newest.add(best);
      }
      const old = [...own.entries()].filter(([, st]) => !newest.has(st)).sort((a, b) => a[1].n - b[1].n);
      while (own.size > STAMPS_KEPT && old.length) own.delete(old.shift()[0]);
    }
  }

  setOpen(open) {
    if (!plainObject(open) || typeof open.x !== 'string' || !MOVE.test(open.x)) return false;
    if (!this.sound(words.open(this.terms, open.x), open.sig, this.start.s[this.start.by].s)) return false;
    if (!this.open) this.open = { x: open.x, sig: open.sig };
    return true;
  }

  signs(log) {
    const out = [];
    const seen = new Set();
    const look = (seat, x) => {
      const id = `${seat}|${x.s}`;
      if (x.g < 0 || seen.has(id)) return;
      seen.add(id);
      const own = this.stamps.get(x.s);
      if (!own) return;
      let best = null;
      for (const st of own.values()) {
        const at = log[st.n];
        if (at && at.h === st.h && at.seats[seat].s === x.s && (!best || st.n > best.n)) best = st;
      }
      if (best) out.push({ seat, key: x.s, g: x.g, n: best.n, stamp: best });
    };
    this.start.s.forEach((x, i) => look(i, x));
    for (const w of log) if (w.entry && w.entry.k === 'seat') look(w.entry.z, w.seats[w.entry.z]);
    return out;
  }

  signedAfter(log, k, others = []) {
    const out = new Set();
    for (const known of [log].concat(others)) if (known === log || (known.length > k + 1 && log.length > k + 1 && known[k + 1].h === log[k + 1].h)) for (const x of this.signs(known)) if (x.n > k) out.add(x.g);
    if (k === 0 && this.openedBy(log)) out.add(this.start.s[this.start.by].g);
    return out;
  }

  openedBy(log) {
    return !!this.open && log.length > 1 && log[1].entry === this.open.x && log[1].by === this.start.by;
  }

  signed(log, from) {
    const signs = this.signs(log);
    for (let i = log.length - 1; i > from; i--) {
      const w = log[i];
      if (w.entry.k === 'a') continue;
      const key = w.up.seats[w.by].s;
      if (signs.some((x) => x.key === key && x.seat === w.by && x.n >= i)) continue;
      if (i === 1 && this.openedBy(log)) continue;
      return false;
    }
    return true;
  }

  read(entries, base) {
    if (!Array.isArray(entries) || entries.length > this.start.m) return null;
    let k = 0;
    const from = base || [this.root];
    try {
      while (k < entries.length && k + 1 < from.length && canonical(entries[k]) === canonical(from[k + 1].entry)) k++;
      const log = from.slice(0, k + 1);
      for (let i = k; i < entries.length; i++) {
        const w = this.next(log[i], entries[i]);
        if (!w) return { bad: i, log, k };
        if (w.wait) return { wait: i, log, k };
        log.push(w);
      }
      return { log, k };
    } catch (_) { return null; }
  }

  compare(mine, theirs, others) {
    let k = 0;
    while (k + 1 < mine.length && k + 1 < theirs.length && mine[k + 1].h === theirs[k + 1].h) k++;
    if (k === theirs.length - 1) return { k, take: false, why: k === mine.length - 1 ? 'same' : 'behind' };
    if (k === mine.length - 1) return { k, take: true, why: 'longer' };
    const a = this.signedAfter(mine, k, others);
    const b = this.signedAfter(theirs, k, others);
    const at = this.settle(mine[k]);
    const w = this.line(at)[0];
    const g = w === undefined ? null : at.seats[w].g;
    const tie = a.size === b.size;
    const twice = tie && g !== null && a.has(g) && b.has(g) && [mine, theirs].every((x) => ['late', 'away'].includes(x[k + 1].entry.k));
    const take = b.size > a.size || (tie && g !== null && b.has(g) && !a.has(g)) || (twice && theirs[k + 1].h < mine[k + 1].h);
    const all = this.groups(at);
    const split = !take && tie && a.has(g) === b.has(g) && a.size > 1 && [...all].every((x) => a.has(x) && b.has(x));
    return { k, take, why: take ? 'answered' : 'stay', split };
  }
}

export const entriesOf = (log) => log.slice(1).map((w) => w.entry);

export const pack = (list) => list.map((e) => (typeof e === 'object' && e.k === 'a' ? [e.x] : e));
export const unpack = (list) => (Array.isArray(list) ? list.map((e) => (Array.isArray(e) && e.length === 1 ? { k: 'a', x: e[0] } : e)) : list);
