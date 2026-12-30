import { Ledger, entriesOf, pack, unpack, MOVE } from './log.js';
import { signer as realSigner, words } from './seal.js';
import { canonical } from './hash.js';

export const TIMES = { values: 20000, step: 20000, lost: 6000, glance: 25000, open: 5000, grace: 5000, slack: 5000, here: 10000, gone: 28000, settle: 2500, again: 4000, tick: 1000, end: 7 * 86400000 };
const TOLD = ['resign', 'draw', 'again', 'end', 'no', 'leave'];
const SLOWEST = 120;
const POOL = 8;
const MAX_LOG = 4096;
const CHAT = 200;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const list = (v, max) => (Array.isArray(v) && v.length <= max ? v : []);
const cleanChat = (v) => Array.from(String(v == null ? '' : v).replace(/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/gu, ' ').trim()).slice(0, CHAT).join('');

export class Table {
  constructor({ start, rules, mine, saved, env, port, save, device, signer = realSigner, times }) {
    this.id = start.id;
    this.start = start;
    this.rules = rules;
    this.keys = new Map(mine.map((m) => [m.keys.s, m]));
    this.env = env;
    this.port = port;
    this.keep = save || (() => true);
    this.device = device;
    this.signer = signer;
    this.T = Object.assign({}, TIMES, times);
    this.led = new Ledger(start, rules, { signer });
    this.log_ = [this.led.root];
    this.times = [env.now()];
    this.lows = this.times.slice();
    this.byes = new Set();
    this.resumed = 0;
    this.awayFrom = env.now();
    this.freshTill = 0;
    this.caughtAt = 0;
    this.pool = new Map();
    this.refused = new Set();
    this.noted = new Set();
    this.heard = new Map();
    this.met = new Map();
    this.wishes = new Map();
    this.wants = new Map();
    this.presence = new Map();
    this.readyAt = null;
    this.listeners = new Map();
    this.queue = [];
    this.leaveAt = 0;
    this.depth = 0;
    this.ready = false;
    this.linkState = 'connecting';
    this.lostAt = env.now();
    this.acting = true;
    this.elsewhere = null;
    this.visible = true;
    this.act = 0;
    this.stop = null;
    this.has = true;
    this.version = 0;
    this.sentVersion = 0;
    this.sentStep = 0;
    this.movedAt = env.now();
    this.copyAt = env.now();
    this.rolls = [];
    this.wantRoll = false;
    this.full = null;
    this.tickAt = env.now();
    this.woke = null;
    this.closed = false;
    this.lastCast = 0;
    this.lastHere = 0;
    this.lastAnswer = 0;
    this.lastHelp = 0;
    this.lastAsk = 0;
    this.later = new Map();
    this.idle = false;
    this.topAct = 0;
    this.tookAt = env.now();
    this.shown = 0;
    if (saved) this.load(saved);
    this.shown = this.log_.length - 1;
    this.startTold = !!this.top.state;
    this.storedVersion = this.version;
  }

  load(saved) {
    const p = saved.p && { ...saved.p, l: unpack(saved.p.l) };
    if (!p || !this.learn(p)) { this.has = false; return; }
    const got = this.led.read(p.l, null);
    if (!got || got.bad !== undefined || got.wait !== undefined || !this.led.signed(got.log, 0)) { this.has = false; return; }
    this.log_ = got.log;
    this.led.hold(got.log);
    const at = Number(saved.at) || this.env.now();
    this.times = got.log.map(() => at);
    this.lows = this.times.slice();
    this.movedAt = Number(saved.moved) || at;
    this.copyAt = Number(saved.copy) || this.movedAt;
    this.lostAt = Number(saved.seen) || at;
    this.stop = ['split', 'unfinished'].includes(saved.stop) ? saved.stop : null;
    if (saved.unsent || saved.due) this.version = 1;
    this.sentStep = isInt(saved.step, 0, got.log.length - 1) ? saved.step : saved.unsent ? 0 : got.log.length - 1;
    this.takeWishes(p.w, p.l);
    if (!this.version) for (const x of this.wishes.values()) x.told = true;
    for (const x of list(saved.wants, 8)) if (Array.isArray(x)) this.wants.set(String(x[0]), Number(x[1]) || 0);
    for (const s of list(saved.bye, 4)) if (typeof s === 'string') this.byes.add(s);
    const [id, from] = list(saved.full, 2);
    if (id === this.rollId && from <= this.env.now()) this.full = { id, at: Number(from) || at, low: Number(from) || at };
  }

  get log() {
    return this.log_.slice(1).map((w) => {
      const kind = typeof w.entry === 'string' ? 'move' : { m: 'move', a: 'auto', late: w.auto ? 'auto' : 'pass', away: 'away', draw: 'draw', resign: 'resign', seat: 'seat' }[w.entry.k];
      const seat = kind === 'pass' || (kind === 'auto' && w.entry.k === 'late') ? this.led.turnOf(w.up) : kind === 'away' || kind === 'resign' || kind === 'seat' ? w.entry.z : w.by;
      const out = { n: w.n, kind, seat, by: w.by };
      if (w.move !== undefined && (kind === 'move' || kind === 'auto')) { out.move = w.move; out.text = typeof w.entry === 'string' ? w.entry : w.entry.x; }
      if (w.dice && w.dice.length && out.move !== undefined) out.dice = w.dice;
      if (kind === 'auto') out.auto = true;
      if (w.entry.b && w.entry.k !== 'seat') out.back = w.entry.b.map((b) => b[0]);
      if (kind === 'away' && w.entry.p) out.left = true;
      if (kind === 'away' && this.led.turnOf(w.up) >= 0 && this.led.turnOf(w.up) !== this.led.turnOf(w)) Object.assign(out, { passes: true, turn: this.led.turnOf(w.up) });
      if (w.entry.k === 'late' && !w.here[seat]) out.out = true;
      if (kind === 'seat' && w.state !== w.up.state) out.passed = true;
      return out;
    });
  }

  get limit() { return (this.start.w || SLOWEST) * 1000; }

  get rollId() { const w = this.top; return `${w.h}|${w.roll}`; }

  noteFull() {
    const w = this.top;
    const id = this.rollId;
    if (w.end || !this.led.need(w) || (this.full && this.full.id === id) || !this.contributes(w).every((i) => this.opened(w, i))) return;
    const now = this.env.now();
    this.full = { id, at: this.ready ? now : Math.max(this.times[this.times.length - 1], Math.min(this.lostAt, now)), low: this.contributes(w).some((i) => this.heard.get(`${w.seats[i].s}|${w.h}|${w.roll}`) > this.caughtAt) && this.ready ? now : this.lowest(this.lows[this.lows.length - 1], this.tip.h) };
  }

  get stepAt() { return Math.max(this.times[this.times.length - 1], this.resumed); }

  baseOf(h) {
    const now = this.env.now();
    if (this.woke !== null && this.ready && this.linkState === 'on' && this.met.get(h) > this.woke + 3 * this.T.tick) return now;
    if (this.current_() < now) return this.lostAt;
    const old = !this.met.has(h) || this.met.get(h) <= this.caughtAt;
    return old && (this.readyAt !== null || now <= this.freshTill) ? Math.min(now, this.awayFrom) : now;
  }

  lowest(from, h) { return Math.min(this.env.now(), Math.max(from, this.baseOf(h))); }

  restart() {
    const now = this.env.now();
    const full = this.full && this.full.id === this.rollId ? this.full : null;
    if (now - (full ? full.at : this.stepAt) <= this.limit + this.T.grace + this.T.step) return;
    if (full) full.at = now;
    this.resumed = now;
  }

  get since() {
    const w = this.top;
    if (w.end) return null;
    if (!this.led.need(w)) return this.times[this.times.length - 1];
    this.noteFull();
    return this.full && this.full.id === this.rollId ? this.full.at : null;
  }

  get tip() { return this.log_[this.log_.length - 1]; }
  get top() { return this.led.settle(this.tip); }
  get state() { return this.top.state; }
  get turn() { return this.over ? -1 : this.led.turnOf(this.top); }
  get mine() { return this.top.seats.map((x, i) => i).filter((i) => this.keys.has(this.top.seats[i].s)); }
  get over() { return !!this.top.end || !!this.stop || !!this.led.fault; }
  get link() { return this.linkState; }
  get unsent() {
    if (this.version <= this.sentVersion) return false;
    for (let i = this.log_.length - 1; i > this.sentStep; i--) { const w = this.log_[i]; if (w.by >= 0 && !w.auto && this.keys.has(w.up.seats[w.by].s)) return true; }
    return false;
  }
  get held() { return this.unsent || this.mine.some((i) => this.wants.has(`leave|${i}`) && this.top.here[i] && !this.over && !this.wishes.has(`leave|${i}`)) || (this.version > this.sentVersion && [...this.wishes.entries()].some(([id, x]) => x.own && !x.told && TOLD.includes(x.kind) && this.current(id, x))); }
  get fault() { return this.led.fault; }

  get result() {
    const end = this.top.end;
    if (end) return { winner: end.winner, reason: end.reason };
    if (this.stop) return { winner: null, reason: this.stop };
    if (this.led.fault === 'older') return { winner: null, reason: 'older' };
    const quit = this.mine.find((i) => this.wants.has(`resign|${i}`));
    if (quit !== undefined && this.start.s.length === 2) return { winner: 1 - quit, reason: 'resigned', pending: true };
    return null;
  }

  get myTurn() {
    const w = this.top;
    const t = this.led.turnOf(w);
    return !this.result && t >= 0 && w.here[t] && this.mine.includes(t);
  }

  get dice() {
    const w = this.top;
    if (this.over || !w.state || !this.led.need(w)) return null;
    return this.led.dice(w);
  }

  get seats() {
    const w = this.top;
    const now = this.env.now();
    return w.seats.map((x, seat) => {
      const seen = this.presence.get(seat);
      const here = !!(seen && seen.here && now - seen.at < this.T.gone);
      const mine = this.keys.has(x.s);
      const given = w.given.filter((g) => g.seat === seat).pop();
      const out = { seat, name: x.n, kind: x.g < 0 ? 'computer' : mine ? 'me' : 'friend', here: x.g < 0 || mine || here, gone: x.g >= 0 && !mine && !here && this.ready && (!!seen || this.readyAt === null), away: x.g >= 0 && !w.here[seat], key: x.s };
      if (x.g >= 0 && !this.over && (w.here[seat] ? this.wishing('leave', seat) : this.wishing('back', seat))) out[w.here[seat] ? 'leaving' : 'returning'] = true;
      if (this.byes.has(x.s)) out.left = true;
      if (given) out.given = given.by;
      return out;
    });
  }

  wishing(kind, seat) {
    const w = this.top;
    if (this.keys.has(w.seats[seat].s)) return this.wants.has(`leave|${seat}`) ? kind === 'leave' : kind === 'back' && !this.idle;
    const x = this.wishes.get(`${kind}|${seat}`);
    return !!x && x.s === w.seats[seat].s && x.n >= w.since[seat];
  }

  get waitsFor() {
    const w = this.top;
    if (this.over) return [];
    const t = this.led.turnOf(w);
    if (!this.led.need(w) || this.dice) return t >= 0 && !this.mine.includes(t) ? [t] : [];
    const missing = this.contributes(w).filter((i) => !this.mine.includes(i) && !this.opened(w, i));
    const roller = this.led.roller(w);
    return missing.length ? missing : this.mine.includes(roller) || !w.here[roller] ? [] : [roller];
  }

  get standing() {
    const list = this.seats;
    const lost = this.waitsFor.filter((i) => list[i].gone);
    return lost.length && (this.few || this.led.line(this.top).every((i) => list[i].gone)) ? lost : [];
  }

  get few() { return this.led.groups(this.top).size < 3; }
  get quit() { return this.stop === 'unfinished' && this.mine.some((i) => this.wants.has(`leave|${i}`)); }
  get left() { const w = this.top; return w.seats.length === 2 && !w.end && w.seats.some((x) => this.byes.has(x.s)); }

  on(type, fn) {
    const set = this.listeners.get(type) || new Set();
    set.add(fn);
    this.listeners.set(type, set);
    return () => set.delete(fn);
  }

  tell(type, detail) { this.queue.push([type, detail]); }

  during(fn) {
    this.depth++;
    try { return fn(); } finally {
      this.depth--;
      if (!this.depth) {
        const out = this.queue;
        this.queue = [];
        for (const [type, detail] of out) for (const fn2 of [...(this.listeners.get(type) || [])]) { try { fn2(detail); } catch (e) { setTimeout(() => { throw e; }); } }
      }
    }
  }

  problem(code, n, more) {
    const id = `${code}|${n}|${(more && more.id) || ''}`;
    if (this.noted.has(id)) return;
    this.noted.add(id);
    this.tell('problem', { code, n });
  }

  record(w) {
    const p = { l: pack(entriesOf(this.log_)), e: [], w: [] };
    const keys = this.led.keysIn(p.l);
    const at = new Map(keys.map((k, i) => [k.s, i]));
    for (const x of this.led.signs(this.log_)) p.e.push(this.pack(x.stamp, at));
    const recent = this.log_.length - 13;
    let extra = 0;
    for (const [s, own] of this.led.stamps) {
      if (!at.has(s)) continue;
      for (const st of own.values()) {
        const here = this.log_[st.n];
        if ((here && here.h === st.h) || st.n <= recent || extra >= 12) continue;
        p.e.push(this.pack(st, at));
        extra++;
      }
    }
    p.r = [];
    keys.forEach((k, i) => { const o = k.c && this.led.opened.get(k.c); const v = o && o.newest; if (v) p.r.push([i, v[0], v[1]]); });
    for (const [id, x] of this.wishes) if (x.own && this.current(id, x)) p.w.push([x.kind, at.get(x.s), x.n, x.sig].concat(x.extra ? [x.extra] : []));
    if (this.led.open) p.o = this.led.open;
    if (w) Object.assign(p, { v: 1, d: this.device, a: this.act, t: this.top.end ? -1 : this.turn, rv: this.rules.v });
    return p;
  }

  upTo(n) {
    const log = this.log_.slice(0, n + 1);
    const w = log[n];
    const keys = this.led.keysIn(entriesOf(log));
    const at = new Map(keys.map((k, i) => [k.s, i]));
    const p = { v: 1, l: pack(entriesOf(log)), e: this.led.signs(log).map((x) => this.pack(x.stamp, at)), r: [], w: [], d: this.device, a: this.act, t: this.led.turnOf(w), rv: this.rules.v };
    keys.forEach((k, i) => { const o = k.c && this.led.opened.get(k.c); const r = o && o.newest ? Math.min(o.newest[0], w.roll - 1) : 0; if (r > 0) p.r.push([i, r, o.get(r)]); });
    if (this.led.open) p.o = this.led.open;
    return p;
  }

  pack(st, at) { return [at.get(st.s), st.n, st.h, st.r, st.v, st.sig]; }

  payload() { return this.record(true); }

  store(more) {
    this.owed = this.waitingOn();
    return this.keep({
      v: 1, p: this.has ? this.record(false) : undefined, at: this.times[this.times.length - 1], moved: this.movedAt, copy: this.copyAt, seen: this.current_(), stop: this.stop || undefined,
      unsent: this.unsent || undefined, step: this.sentStep || undefined, due: this.version > this.sentVersion || undefined, wants: this.wants.size ? [...this.wants] : undefined, full: this.full ? [this.full.id, this.full.at] : undefined, bye: this.byes.size ? [...this.byes] : undefined, ...more
    }, { over: this.over || !!this.result, result: this.result, steps: this.log_.length - 1, turn: this.has ? this.turn : -1, mine: this.mine, given: (this.has && !this.mine.length) || undefined, owed: this.owed || undefined, held: this.held || undefined, again: (!!this.top.end && this.offered('again') >= 0) || undefined, left: this.left || undefined });
  }

  current_() { return this.linkState === 'on' && this.ready && this.woke === null ? this.env.now() : this.lostAt; }

  reach(n) { return this.top.roll + Math.max(0, n - this.tip.n) + 4; }

  learn(p) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.l) || p.l.length > MAX_LOG) return false;
    return this.led.guarded(this.reach(p.l.length), () => this.take(p));
  }

  take(p) {
    const keys = this.led.keysIn(p.l);
    if (p.o) this.led.setOpen(p.o);
    for (const r of list(p.r, 70)) {
      if (!Array.isArray(r) || !keys[r[0]] || !keys[r[0]].c) continue;
      this.led.addValue(keys[r[0]].c, r[1], r[2]);
    }
    for (const e of list(p.e, 40)) {
      if (!Array.isArray(e) || !isInt(e[0], 0, keys.length - 1) || !keys[e[0]].s) continue;
      this.stampFrom({ s: keys[e[0]].s, n: e[1], h: e[2], r: e[3], v: e[4], sig: e[5] }, keys[e[0]].c);
    }
    return true;
  }

  stampFrom(st, c) {
    const fresh = this.led.addStamp(st);
    if (fresh && st.r) {
      this.led.addValue(c, st.r, st.v);
      const o = this.led.opened.get(c);
      if (o && o.get(st.r) === st.v) this.heard.set(`${st.s}|${st.h}|${st.r}`, this.env.now());
    }
    return fresh;
  }

  heardBefore(w, seat, when) {
    const at = this.heard.get(`${w.seats[seat].s}|${w.h}|${w.roll}`);
    return at !== undefined && when - at >= this.T.slack;
  }

  current(id, x) {
    if (x.kind === 'draw') return x.n === this.log_.length - 1 && !this.top.end;
    if (x.kind === 'back') return !this.top.here[x.seat];
    if (x.kind === 'leave') return this.top.here[x.seat];
    if (x.kind === 'resign') return !this.top.end && !this.led.movedSince(this.tip, x.seat, x.n);
    if (x.kind === 'no') return x.extra.startsWith('again|') ? !!this.top.end : x.n === this.log_.length - 1;
    if (x.kind === 'end') return x.n === this.log_.length - 1 && !this.top.end;
    return true;
  }

  wishOk(kind, seat, n, sig, extra, log = this.log_) {
    const w = log[log.length - 1];
    return isInt(n, 0, w.n) && this.led.noteOk(w, seat, kind, n, sig, w.keyFrom[seat], extra);
  }

  takeWishes(raw, entries, from) {
    let missed = false;
    const keys = this.led.keysIn(entries);
    for (const x of list(raw, 16)) {
      if (!Array.isArray(x) || !['resign', 'draw', 'back', 'leave', 'again', 'end', 'no'].includes(x[0]) || !isInt(x[1], 0, keys.length - 1) || !Number.isInteger(x[2])) continue;
      const k = keys[x[1]];
      const extra = x[4] === undefined ? '' : x[4];
      if (typeof extra !== 'string' || extra.length > 600) continue;
      const id = `${x[0]}|${k.seat}`;
      const old = this.wishes.get(id);
      if (old && old.s === k.s && (old.n > x[2] || (old.n === x[2] && (x[0] !== 'no' || old.sig === x[3])))) continue;
      if (this.tip.seats[k.seat].s !== k.s || !this.wishOk(x[0], k.seat, x[2], x[3], extra)) { missed = missed || x[2] >= this.log_.length - 1; continue; }
      if (x[0] === 'resign' && this.led.movedSince(this.tip, k.seat, x[2])) continue;
      const own = this.keys.has(k.s);
      this.wishes.set(id, { kind: x[0], seat: k.seat, s: k.s, n: x[2], sig: x[3], extra, own });
      if (this.declined(x[0], x[3], own)) { this.wishes.delete(id); continue; }
      if (own && x[0] === 'resign') this.wants.set(id, x[2]);
      if (!own && x[0] === 'no') this.refusedBy(extra, k.seat);
      if (!own && ['leave', 'back'].includes(x[0])) this.tell('seats', { seats: this.seats });
      if (!own && x[0] === 'again') this.unkept = true;
      if (x[0] === 'draw' && !own && x[2] === this.log_.length - 1) this.tell('offer', { kind: 'draw', seat: k.seat, on: true });
      if (x[0] === 'again' && !own) this.tell('offer', { kind: 'again', seat: k.seat, on: true });
      if (x[0] === 'end' && !own) this.endedBy(k.seat, x[2]);
    }
    if (from !== undefined) { if (missed) this.later.set(from, [raw, entries]); else this.later.delete(from); }
  }

  declined(kind, sig, own) { return (this.start.s.length === 2 || !own) && [...this.wishes.values()].some((x) => x.own !== own && x.kind === 'no' && x.extra === `${kind}|${sig}`); }

  refusedBy(extra, by) {
    const [kind, sig] = extra.split('|');
    const id = this.mine.map((i) => `${kind}|${i}`).find((x) => this.wishes.has(x) && this.wishes.get(x).sig === sig);
    if (!id || !['draw', 'again'].includes(kind)) return;
    if (this.start.s.length > 2) { this.tell('offer', { kind, seat: this.wishSeat(id), by, on: true, declined: true }); return; }
    this.wishes.delete(id);
    this.changed();
    this.tell('offer', { kind, seat: this.wishSeat(id), by, on: false, declined: true });
  }

  endedBy(seat, n) {
    if (this.over || this.log_.length - 1 !== n) return;
    const since = this.env.now() - (this.times[n] || 0);
    if (since < this.T.end - 3600000) return;
    this.stop = 'unfinished';
    this.changed();
    this.tell('over', { result: this.result, by: seat });
  }

  wish(kind, seat, extra = '') {
    const w = this.tip;
    const me = this.keys.get(w.seats[seat].s);
    if (!me) return null;
    const x = { kind, seat, s: me.keys.s, n: w.n, extra, own: true, sig: this.signer.sign(words.note(this.id, kind, w.n, w.h, extra), me.keys.sk) };
    this.wishes.set(`${kind}|${seat}`, x);
    this.copyAt = this.env.now();
    x.since = this.version + 1;
    if (!this.led.signs(this.log_).some((y) => y.key === x.s && y.n === w.n)) this.stamp(seat, 0);
    this.changed();
    return x;
  }

  changed() { this.version++; }

  stamp(seat, roll) {
    const w = this.tip;
    const me = this.keys.get(w.seats[seat].s);
    if (!me) return false;
    const r = roll || 0;
    const v = r ? me.chain.value(r) : '';
    if (r && !v) return false;
    const own = this.led.stamps.get(me.keys.s);
    if (own && own.has(`${w.h}|${r}`)) return false;
    const st = { s: me.keys.s, n: w.n, h: w.h, r, v, sig: this.signer.sign(words.step(this.id, w.n, w.h, r ? [r, v] : null), me.keys.sk) };
    this.stampFrom(st, w.seats[seat].c);
    this.changed();
    return true;
  }

  stamped(seat, roll) {
    const w = this.tip;
    const own = this.led.stamps.get(w.seats[seat].s);
    return !!own && own.has(`${w.h}|${roll || 0}`);
  }

  push(entry, seat) {
    const w = this.led.next(this.tip, entry);
    if (!w || w.wait) return null;
    this.log_ = this.log_.concat(w);
    this.led.hold([w]);
    this.times = this.times.concat(this.env.now());
    this.lows = this.lows.concat(this.env.now());
    this.met.set(w.h, this.env.now());
    if (seat !== undefined) this.stamp(seat, 0);
    if (this.movable(w)) this.movedAt = this.copyAt = this.env.now();
    this.turned(w.up.state === w.state);
    this.changed();
    return w;
  }

  turned(same) {
    if (same) return;
    this.wantRoll = false;
    for (const f of this.rolls.splice(0)) f(null);
  }

  movable(w) { return !!w.entry && w.entry.k !== 'a'; }

  adopt(next, k, why) {
    const old = this.log_;
    const dropped = old.slice(k + 1);
    const fresh = next.slice(k + 1);
    const now = this.env.now();
    this.log_ = next;
    this.led.hold(fresh);
    this.times = this.times.slice(0, k + 1).concat(fresh.map(() => now));
    this.lows = this.lows.slice(0, k + 1);
    for (const w of fresh) this.lows.push(this.lowest(Math.min(now, this.lows[this.lows.length - 1] + (w.entry.k === 'late' ? this.limit : 0)), w.h));
    if (fresh.some((w) => this.movable(w))) this.movedAt = this.copyAt = now;
    this.led.forget([this.log_].concat(this.versions(), dropped.length ? [old] : []));
    this.turned(!dropped.length && fresh.every((w) => w.up.state === w.state));
    if (dropped.length) for (const [id, x] of [...this.wishes]) if ((x.kind === 'back' || x.kind === 'leave') && !this.wishOk(x.kind, x.seat, x.n, x.sig, x.extra)) this.wishes.delete(id);
    this.unkept = true;
    if (this.ready && this.visible && fresh.some((w) => w.entry.k === 'late' && this.mine.includes(this.led.turnOf(w.up)) && !w.here[this.led.turnOf(w.up)])) this.idle = true;
    for (const [id, x] of this.wishes) if (x.kind === 'draw' && x.n !== this.log_.length - 1) { this.wishes.delete(id); if (!x.own) this.tell('offer', { kind: 'draw', seat: x.seat, on: false }); }
    const mineLost = dropped.find((w) => w.by >= 0 && !w.auto && this.keys.has(w.up.seats[w.by].s));
    const lifted = this.lift(fresh);
    const reason = lifted ? 'resumed' : !dropped.length ? null : mineLost && fresh[0].by === mineLost.by && fresh[0].entry.k !== 'late' ? 'moved-elsewhere' : fresh[0].entry.k === 'late' ? 'played-for-you' : 'replaced';
    this.noteFull();
    this.show(reason);
    return why;
  }

  lift(fresh) {
    let lifted = false;
    for (const [id, n] of [...this.wants]) {
      const [kind, seat] = id.split('|');
      if (kind !== 'resign' || !this.led.movedSince(this.tip, Number(seat), n)) continue;
      this.wants.delete(id);
      this.wishes.delete(id);
      lifted = true;
    }
    if (this.stop === 'unfinished' && fresh.some((w) => this.movable(w))) {
      this.stop = null;
      for (const [id, x] of [...this.wishes]) if (x.kind === 'end') this.wishes.delete(id);
      lifted = true;
    }
    if (lifted) { this.overTold = false; this.changed(); }
    return lifted;
  }

  show(why) {
    const top = this.top;
    const last = this.log_.length - 1;
    const one = !why && this.shown === last - 1;
    if (one) this.tell('move', { entry: this.log[last - 1], state: top.state });
    else if (why || this.shown !== last) this.tell('sync', { state: top.state, log: this.log, from: Math.min(this.shown, last), why: why || 'caught-up' });
    this.shown = last;
    for (const w of this.log_.slice(-1)) if (w.entry && w.entry.k === 'seat') this.tell('seats', { seats: this.seats });
    this.ended();
  }

  ended() {
    if (this.overTold) return;
    if (this.top.end || this.stop) { this.overTold = true; this.tell('over', { result: this.result }); }
  }

  timeouts(next, k) {
    const now = this.env.now();
    let owed = 0;
    for (let i = k + 1; i < next.length; i++) {
      const e = next[i].entry;
      if (!e || (e.k !== 'late' && e.k !== 'away') || e.p) continue;
      const w = next[i].up;
      const line = this.led.line(e.b ? { ...w, here: this.led.returning(w, e.b, true) } : w);
      const pos = line.indexOf(e.s);
      const roller = this.led.roller(w);
      const turn = !!w.state && (e.k === 'late' || (!!e.b && e.z === roller));
      const named = e.k === 'away' ? e.z : roller;
      if (this.led.signedAfter(next, i - 1).has(w.seats[named].g)) continue;
      const limit = turn ? this.limit + (e.k === 'late' && e.x !== undefined ? 0 : this.T.grace) + pos * this.T.step : e.k === 'away' && !e.b ? this.patience(w, line, pos, e.z, true) : this.T.values + pos * this.T.step;
      const first = i === k + 1;
      owed += limit;
      const absent = this.mine.includes(named) ? this.baseOf(next[i - 1].h) < now : this.settled && this.lostFor(named, true) >= 0;
      const due = (first ? this.beganAt(w, k, turn, absent) + limit : (absent ? this.baseOf(next[i - 1].h) : now) + owed) - this.T.slack;
      const met = Math.max(due, this.met.has(next[i].h) ? this.met.get(next[i].h) : now);
      if (e.k === 'away') {
        if (!(e.b && turn) && this.heardBefore(w, e.z, met)) return { at: i, never: true };
        if (e.f ? !this.opened(w, line[0]) : w.here[roller] && !e.b && e.z !== line[0] && e.z !== roller && this.heardBefore(w, line[0], met)) return { at: i, never: true };
      } else if (e.x === undefined && this.heardBefore(w, roller, met)) return { at: i, never: true };
      if (turn && first && this.log_[i] && this.log_[i].by === roller && !this.log_[i].auto && met - this.times[i] >= this.T.slack) return { at: i, never: true };
      if (now < due) return { at: i, never: false };
      if (first) owed = 0;
    }
    return null;
  }

  get settled() { return this.ready && this.readyAt === null; }

  beganAt(w, k, turn, absent) {
    const { full } = this;
    const list = absent ? this.lows : this.times;
    if (!turn || !this.led.need(w)) return list[k];
    if (full && full.id === `${w.h}|${w.roll}`) return Math.max(list[k], absent ? full.low : full.at);
    return k === this.log_.length - 1 ? this.env.now() : list[k];
  }

  lostFor(seat, judging) {
    const x = this.presence.get(seat);
    if (!x) return judging && this.settled && !this.mine.includes(seat) ? Infinity : -1;
    const past = this.env.now() - x.at;
    if (x.here && past < this.T.gone) return -1;
    return x.told || judging || past > this.T.gone + this.T.here ? past : -1;
  }

  patience(w, line, pos, z, judging) {
    const gave = (i) => this.heard.has(`${w.seats[i].s}|${w.h}|${w.roll}`);
    if (this.lostFor(z, judging) < this.T.glance - (judging ? this.T.slack : 0) || gave(z) || gave(line[0])) return this.T.values + pos * this.T.step;
    return this.T.lost + line.slice(0, pos).filter((i) => i !== z && this.lostFor(i, judging) < 0).length * this.T.step;
  }

  consider(entries, from, slot) {
    const got = this.led.read(entries, this.log_);
    if (!got) return 'bad';
    if (slot) slot.log = got.log;
    if (got.log) {
      if (this.met.size > 4000) this.met.clear();
      for (let i = got.k + 1; i < Math.min(got.log.length, got.k + 200); i++) if (!this.met.has(got.log[i].h)) this.met.set(got.log[i].h, this.env.now());
    }
    if (this.heard.size > 6000) this.heard.clear();
    if (got.bad !== undefined) {
      if (got.k === this.log_.length - 1 || this.led.signedAfter(got.log, got.k).size > 1) this.problem('illegal', got.bad + 1);
      return 'bad';
    }
    if (got.wait !== undefined) return 'wait';
    const c = this.led.compare(this.log_, got.log, this.versions());
    if (c.why === 'same' || c.why === 'behind') return c.why;
    if (!this.led.signed(got.log, got.k)) return 'wait';
    if (!c.take && from === 'own' && this.unsentFrom(c.k)) { c.take = true; c.why = 'sent-first'; }
    if (!c.take) {
      if (c.split && !this.stop && !this.top.end) this.splitUp();
      return 'other';
    }
    const early = this.timeouts(got.log, c.k);
    if (early && early.never && !this.refused.has(got.log[early.at].h)) { this.refused.add(got.log[early.at].h); this.problem('refused', early.at, { id: got.log[early.at].h }); }
    if (early && !(early.never && this.outvoted(got.log, early.at))) {
      const id = got.log[early.at].h;
      if (!early.never) this.problem('early', early.at, { id });
      if (early.at - 1 > c.k) this.adopt(got.log.slice(0, early.at), c.k, c.why);
      return 'wait';
    }
    this.adopt(got.log, c.k, c.why);
    return 'taken';
  }

  outvoted(next, at) {
    const w = next[at].up;
    const e = next[at].entry;
    const target = w.seats[e.k === 'away' ? e.z : this.led.roller(w)].g;
    const mine = new Set(this.mine.map((i) => w.seats[i].g));
    const others = [...this.led.groups(e.b ? { ...w, here: this.led.returning(w, e.b, true) } : w)].filter((g) => g !== target && !mine.has(g));
    const signed = this.led.signedAfter(next, at - 1);
    return signed.has(target) || (others.length >= 2 && others.every((g) => signed.has(g)));
  }

  unsentFrom(k) { return this.sentStep <= k && this.version > this.sentVersion; }

  splitUp() {
    this.stop = 'split';
    this.changed();
    this.problem('split', this.log_.length - 1);
    this.ended();
  }

  versions() { return [...this.pool.values()].map((x) => x.log).filter(Boolean); }

  hold(entries) {
    let id;
    try { id = canonical(entries); } catch (_) { return; }
    this.pool.delete(id);
    this.pool.set(id, { entries });
    while (this.pool.size > POOL) this.pool.delete(this.pool.keys().next().value);
  }

  review() {
    let moved = true;
    while (moved) {
      moved = false;
      for (const [id, x] of [...this.pool]) {
        const r = this.consider(x.entries, null, x);
        if (r === 'taken') { this.pool.delete(id); moved = true; } else if (r === 'bad' || r === 'same' || r === 'behind') this.pool.delete(id);
      }
    }
  }

  fromRecord(seat, raw, own, present = true) {
    return this.during(() => {
      if (!raw || raw.v !== 1 || this.closed) return;
      const p = { ...raw, l: unpack(raw.l) };
      const was = this.dice;
      if (!this.learn(p)) return;
      this.noteFull();
      if (!own && present) this.byeFrom(seat, raw.bye === 1);
      if (own && typeof p.d === 'string' && p.d !== this.device) this.topAct = Math.max(this.topAct, Number(p.a) || 0);
      if (p.rv > this.rules.v) { const got = this.led.read(p.l, this.log_); if (got && got.bad !== undefined) this.problem('version', 0); }
      const before = this.log_;
      if (!this.has) {
        const got = this.led.read(p.l, null);
        if (got && got.log && got.bad === undefined && got.wait === undefined && this.led.signed(got.log, 0) && (got.log.length > 1 || own)) { this.has = true; this.problem('found', 0); if (got.log.length > 1) this.adopt(got.log, 0, 'longer'); }
      }
      this.hold(p.l);
      if (own) this.consider(p.l, 'own');
      this.review();
      if ([...this.led.stamps.values()].some((x) => x.size > 40)) this.led.forget([this.log_].concat(this.versions()));
      this.takeWishes(p.w, p.l, seat);
      if (!own && present) this.saw(seat, null);
      this.think();
      this.thrown(was, false);
      if (this.log_ !== before && this.visible && this.acting) this.port.live({ t: 'r', n: this.log_.length - 1 });
      this.settleUp();
    });
  }

  fromLive(seat, m, own, stored = false) {
    return this.during(() => {
      if (!m || typeof m !== 'object' || this.closed) return;
      const head = m.t === 'v' ? Math.max(0, ...list(m.e, 12).map((e) => (Array.isArray(e) && isInt(e[1], 0, MAX_LOG) && !this.led.stamps.get(e[0])?.has(`${e[2]}|${e[3]}`) && (e[1] >= this.log_.length || this.log_[e[1]].h !== e[2]) ? e[1] : 0))) : (m.t === 'h' || m.t === 'r') && isInt(m.n, 0, MAX_LOG) && m.n >= this.log_.length ? m.n : 0;
      if (head && this.env.now() - this.lastAsk > 3000) { this.lastAsk = this.env.now(); this.port.reread(); }
      if (m.t === 'h') {
        if (!this.has && m.n === 0 && !m.b) { this.has = true; this.unkept = true; this.problem('found', 0); this.settleUp(); }
        const help = isInt(m.n, 0, MAX_LOG) && m.n < this.log_.length - 1 && this.env.now() - this.lastHelp > 30000;
        if (help) { this.lastHelp = this.env.now(); this.changed(); this.settleUp(); }
        if (own) { if (typeof m.d === 'string' && m.d !== this.device) this.other(m.d, Number(m.a) || 0, Math.max(0, Number(m.o) || 0)); return; }
        const old = this.presence.get(seat);
        const known = !!old && old.here && this.env.now() - old.at < this.T.gone;
        this.saw(seat, true);
        this.byeFrom(seat, false);
        if (m.q && this.visible && this.acting) this.answerHere();
        else if (!known && this.visible && this.acting) { if (this.env.now() - this.lastHere > 1000) this.sayHere(); else this.lastHere = this.env.now() - this.T.here + 500; }
      } else if (m.t === 'g' && !own) this.saw(seat, false);
      else if (m.t === 'r' && !own && isInt(m.n, 0, MAX_LOG)) { this.saw(seat, true); this.tell('got', { seat, n: m.n }); }
      else if (m.t === 'v') {
        const keys = new Map(this.led.keysIn(entriesOf(this.log_)).filter((k) => k.s).map((k) => [k.s, k.c]));
        let fresh = false;
        const was = this.dice;
        this.led.guarded(this.reach(Math.max(0, ...list(m.e, 12).map((e) => (Array.isArray(e) && isInt(e[1], 0, this.start.m) ? e[1] : 0)))), () => { for (const e of list(m.e, 12)) if (Array.isArray(e) && keys.has(e[0])) fresh = this.stampFrom({ s: e[0], n: e[1], h: e[2], r: e[3], v: e[4], sig: e[5] }, keys.get(e[0])) || fresh; });
        if (!own && !stored) this.saw(seat, true);
        if (fresh) { this.review(); this.think(); this.thrown(was, !stored); this.settleUp(); }
      } else if (m.t === 'c' && !own) { const text = cleanChat(m.x); if (text) { this.saw(seat, true); this.tell('say', { seat, text }); } }
      else if (m.t === 'n' && !own && this.start.s.length === 2 && (m.k === 'draw' || m.k === 'again')) {
        const id = this.mine.map((i) => `${m.k}|${i}`).find((x) => this.wishes.has(x));
        if (id) { this.wishes.delete(id); this.tell('offer', { kind: m.k, seat: this.wishSeat(id), by: seat, on: false, declined: true }); this.changed(); this.settleUp(); }
      }
    });
  }

  wishSeat(id) { return Number(id.split('|')[1]); }

  thrown(was, live) {
    const dice = this.dice;
    const t = this.led.turnOf(this.top);
    if (was || !dice || !dice.length || t < 0 || this.mine.includes(t)) return;
    const { since } = this;
    this.tell('roll', { seat: t, dice, auto: (live && !this.few && since !== null && this.env.now() - since > this.limit - this.T.open - 300) || undefined });
  }

  copied(at) { this.during(() => { if (at <= this.copyAt || at > this.env.now()) return; this.copyAt = at; this.unkept = true; this.settleUp(); }); }

  goodbye(seat, own) { this.during(() => { if (own) this.changed(); else this.byeFrom(seat, true); this.settleUp(); }); }

  byeFrom(seat, on) {
    const { s } = this.top.seats[seat] || {};
    if (!s || this.byes.has(s) === on) return;
    if (on) this.byes.add(s); else this.byes.delete(s);
    this.unkept = true;
    this.tell('seats', { seats: this.seats });
  }

  saw(seat, here) {
    const now = this.env.now();
    const old = this.presence.get(seat);
    const was = !!old && old.here && now - old.at < this.T.gone;
    if (here === null) { if (old) old.at = Math.max(old.at, now); return; }
    this.presence.set(seat, { here, at: now, told: !here });
    if (was !== here) this.tell('seats', { seats: this.seats });
  }

  other(device, act, held) {
    this.topAct = Math.max(this.topAct, act);
    if (act < this.act || !this.acting || (act === this.act && device < this.device)) { if (this.acting && this.visible) this.sayHere(); return; }
    if (act > this.act && held > this.env.now() - this.tookAt) { this.act = act + 1; this.sayHere(); return; }
    if (this.elsewhere) return;
    this.elsewhere = 'device';
    this.acting = false;
    this.problem('other-device', this.log_.length - 1, { id: String(act) });
    this.tell('seats', { seats: this.seats });
  }

  lostTab() { this.during(() => { if (this.elsewhere === 'tab') return; this.elsewhere = 'tab'; this.acting = false; this.problem('other-tab', this.env.now()); this.tell('seats', { seats: this.seats }); }); }

  takeSeat() {
    return this.during(() => {
      this.act = Math.max(this.env.now(), this.act + 1, this.topAct + 1);
      this.tookAt = this.env.now();
      this.idle = false;
      this.elsewhere = null;
      this.acting = true;
      this.sayHere();
      this.tell('seats', { seats: this.seats });
      this.think();
      this.settleUp();
    });
  }

  answerHere() {
    const now = this.env.now();
    if (now - this.lastAnswer <= 250) { this.lastHere = now - this.T.here + 500; return; }
    this.lastAnswer = now;
    this.sayHere();
  }

  sayHere(ask) {
    this.lastHere = this.env.now();
    this.port.live({ t: 'h', d: this.device, a: this.act, o: this.env.now() - this.tookAt, n: this.log_.length - 1, b: this.has ? undefined : 1, q: ask ? 1 : undefined });
  }

  show_(on) {
    this.during(() => {
      this.visible = on;
      if (on) this.idle = false;
      if (this.acting) { if (on) this.sayHere(); else this.port.live({ t: 'g' }); }
    });
  }

  linkIs(state) {
    this.during(() => {
      if (state === this.linkState) return;
      if (this.linkState === 'on' && this.ready && this.woke === null) this.lostAt = Math.min(this.env.now(), this.tickAt + 2 * this.T.tick);
      this.woke = null;
      this.linkState = state;
      if (state !== 'on') { this.ready = false; this.presence.clear(); }
      this.tell('link', { link: state, unsent: this.unsent });
    });
  }

  caughtUp({ mineThere = false } = {}) {
    this.during(() => {
      if (!this.ready) { this.readyAt = this.env.now(); this.awayFrom = this.lostAt; this.caughtAt = this.readyAt; this.restart(); }
      this.ready = true;
      if (this.has && !this.top.end) for (const i of this.mine) if (this.tip.by === i && !this.led.signs(this.log_).some((x) => x.key === this.tip.seats[i].s && x.n === this.tip.n)) this.stamp(i, 0);
      if (this.acting && this.topAct >= this.act) this.act = this.topAct + 1;
      if (!mineThere && this.waitingOn()) { this.copyAt = this.env.now(); this.changed(); }
      if (this.visible && this.acting) this.sayHere(true);
      this.review();
      this.think();
      this.settleUp();
    });
  }

  waitingOn() {
    if (!this.has || this.stop) return false;
    const signs = this.led.signs(this.log_);
    const mine = Math.max(-1, ...signs.filter((x) => this.keys.has(x.key)).map((x) => x.n));
    if (mine < 1 && !this.wishes.size && !(mine === 0 && this.led.need(this.top))) return false;
    const w = this.tip;
    const others = w.seats.filter((x) => x.g >= 0 && !this.keys.has(x.s) && !this.byes.has(x.s));
    return [...this.wishes.values()].some((x) => x.own && this.current('', x)) || others.some((x) => !signs.some((y) => y.key === x.s && y.n >= Math.max(mine, 1)));
  }

  get finished() {
    const w = this.tip;
    if (!w.end) return false;
    const signs = this.led.signs(this.log_);
    return w.seats.every((x) => x.g < 0 || signs.some((y) => y.key === x.s && y.n === w.n));
  }

  sent(version, step) {
    this.during(() => {
      const was = this.unsent;
      this.sentVersion = Math.max(this.sentVersion, version);
      if (step > this.sentStep) { this.sentStep = step; this.tell('sent', { n: step }); }
      for (const x of this.wishes.values()) if (x.own && !x.told && (x.since || 0) <= version) { x.told = true; if (['resign', 'draw', 'again'].includes(x.kind)) this.tell('sent', { n: step, wish: x.kind }); }
      this.store();
      if (was !== this.unsent) this.tell('link', { link: this.linkState, unsent: this.unsent });
    });
  }

  notSent() { this.during(() => { if (this.unsent) this.tell('link', { link: this.linkState, unsent: true }); }); }

  settleUp() {
    if (!this.startTold && this.top.state) { this.startTold = this.unkept = true; this.tell('sync', { state: this.top.state, log: this.log, from: 0, why: 'started' }); }
    if (this.unkept || this.version > this.storedVersion || (this.has && !!this.owed !== this.waitingOn())) { this.unkept = false; this.storedVersion = this.version; this.store(); }
    if (this.version > this.sentVersion && this.ready && this.has) this.port.publish();
  }

  contributes(w) {
    const roller = this.led.roller(w);
    const people = this.led.people(w);
    return w.here[roller] ? people.filter((i) => i !== roller) : people;
  }

  opened(w, seat) { return this.led.valueOf(w, seat, w.roll) !== null; }

  think() {
    if (!this.ready || !this.acting || this.closed || !this.has || this.led.fault) return;
    for (let guard = 0; guard < 200; guard++) if (!this.thinkOnce()) return;
  }

  thinkOnce() {
    const w = this.top;
    const mine = this.mine;
    if (w.end) {
      for (const i of mine) if (!this.led.signs(this.log_).some((x) => x.key === w.seats[i].s && x.n === w.n)) this.stamp(i, 0);
      this.ended();
      return false;
    }
    if (this.stop) return false;
    const t = this.led.turnOf(w);
    const line = this.led.line(w);
    if (t >= 0 && mine.length && w.seats.length === 2) {
      const [me] = mine;
      if (t === me && this.wants.has(`resign|${me}`)) return this.wrote(this.push({ k: 'resign', z: me }, me));
      const quit = this.wishes.get(`resign|${1 - me}`);
      if (quit && quit.s === w.seats[1 - me].s && this.wrote(this.push({ k: 'resign', z: 1 - me, p: [quit.n, quit.sig] }, me))) return true;
      const offer = this.wishes.get(`draw|${1 - me}`);
      const mineToo = this.wishes.get(`draw|${me}`);
      if (t === me && offer && mineToo && offer.n === w.n && mineToo.n === w.n && this.wrote(this.push({ k: 'draw', p: offer.sig }, me))) return true;
    }
    const need = this.led.need(w);
    const wit = line[0];
    if (this.letLeave(w, need, line)) return true;
    for (const i of mine) if (this.wants.has(`leave|${i}`) && w.here[i] && !this.wishes.has(`leave|${i}`) && (!need || t === i || this.stamped(i, w.roll) || this.env.now() - this.leaveAt > 3000)) this.wish('leave', i);
    for (const i of mine) if (!w.here[i] && w.seats[i].g >= 0 && !this.idle && !this.wants.has(`leave|${i}`)) { const x = this.wishes.get(`back|${i}`); if (!x || x.n < w.since[i]) this.wish('back', i); }
    if (!need) {
      if (t >= 0 && !w.here[t] && this.led.groups(w).size >= 2) return this.wrote(this.push({ k: 'a', x: this.led.autoText(w) }));
      return false;
    }
    if (this.led.groups(w).size < 2) return false;
    const roller = this.led.roller(w);
    const givers = this.contributes(w);
    for (const i of givers) {
      if (!mine.includes(i) || this.stamped(i, w.roll)) continue;
      if (i === wit && !givers.every((j) => j === i || this.opened(w, j))) continue;
      if (this.stamp(i, w.roll)) this.cast();
    }
    const all = givers.every((i) => this.opened(w, i));
    if (all && w.here[roller] && mine.includes(roller) && !this.opened(w, roller) && (!w.state || this.wantRoll)) {
      if (this.stamp(roller, w.roll)) this.cast();
    }
    if (!w.state) return !!this.top.state;
    if (!w.here[t] && all) return this.wrote(this.push({ k: 'a', x: this.led.autoText(w) }));
    if (this.dice && this.rolls.length) { const dice = this.dice; for (const f of this.rolls.splice(0)) f(dice); }
    return false;
  }

  letLeave(w, need, line) {
    if (w.seats.length < 3) return false;
    const going = [...this.wishes.values()].filter((x) => x.kind === 'leave' && !x.own && w.here[x.seat] && x.s === w.seats[x.seat].s && this.led.noteOk(w, x.seat, 'leave', x.n, x.sig, w.since[x.seat]));
    if (!going.length) return false;
    const few = this.led.groups(w).size < 3;
    const t = this.led.roller(w);
    const s = few ? this.mine.find((i) => w.here[i]) : line.find((i) => !going.some((x) => x.seat === i));
    if (s === undefined || !this.mine.includes(s) || (!few && need && this.opened(w, line[0]))) return false;
    for (const x of going) {
      if (!few && need && x.seat !== t && this.opened(w, x.seat)) continue;
      if (this.wrote(this.push(this.marked({ k: 'away', s, z: x.seat, p: [x.n, x.sig] }, w), s))) return true;
    }
    return false;
  }

  marked(entry, w) { return this.led.dicey ? { ...entry, r: w.roll } : entry; }

  backs(w, forgive) { return [...this.wishes.values()].filter((b) => b.kind === 'back' && b.s === w.seats[b.seat].s && this.led.mayReturn(w, b.seat, b.n, b.sig, forgive)).map((b) => [b.seat, b.n, b.sig]); }

  wrote(w) {
    if (!w) return false;
    this.show();
    return true;
  }

  cast() {
    const w = this.tip;
    this.lastCast = this.env.now();
    const e = [];
    for (const [s, own] of this.led.stamps) for (const st of own.values()) if (st.n === w.n && st.h === w.h && st.r) e.push([s, st.n, st.h, st.r, st.v, st.sig]);
    if (e.length) this.port.live({ t: 'v', e: e.slice(-8) });
  }

  tick() {
    if (this.closed) return;
    this.during(() => {
      const now = this.env.now();
      if (now - this.tickAt > 4 * this.T.tick && this.ready && this.linkState === 'on') { this.lostAt = this.tickAt; this.woke = now; }
      if (this.woke !== null && now - this.woke > this.T.values) this.woke = null;
      this.tickAt = now;
      if (this.ready && this.readyAt !== null && now - this.readyAt >= this.T.settle) { this.readyAt = null; this.freshTill = now + 3 * this.T.tick; this.tell('seats', { seats: this.seats }); }
      this.noteFull();
      if (this.pool.size) this.review();
      for (const [seat, [raw, entries]] of [...this.later]) this.takeWishes(raw, entries, seat);
      for (const x of [...this.wishes.values()]) if (x.kind === 'end' && !x.own) this.endedBy(x.seat, x.n);
      if (this.visible && this.acting && this.linkState === 'on' && now - this.lastHere >= this.T.here) this.sayHere();
      for (const [seat, x] of this.presence) if (x.here && now - x.at >= this.T.gone) { x.here = false; this.tell('seats', { seats: this.seats }); }
      this.think();
      this.clock(now);
      const w = this.top;
      if (this.ready && this.acting && !w.end && this.led.need(w) && now - this.lastCast >= this.T.again) this.cast();
      this.settleUp();
    });
  }

  clock(now) {
    const w = this.top;
    if (!this.ready || !this.acting || w.end || this.stop || !this.has) return;
    if (this.settled && this.leaveAlone()) return;
    const need = this.led.need(w);
    if (this.few) { if (need) this.rescue(w, now); return; }
    const line = this.led.line(w);
    const pos = line.findIndex((i) => this.mine.includes(i));
    const held = now - this.stepAt;
    const roller = this.led.roller(w);
    const t = this.led.turnOf(w);
    const givers = need ? this.contributes(w) : [];
    const missing = givers.filter((i) => !this.mine.includes(i) && !this.opened(w, i));
    const { since } = this;
    const spent = since === null ? 0 : now - since;
    if (need && w.state && since !== null && this.mine.includes(roller) && w.here[roller] && !this.opened(w, roller) && spent > this.limit - this.T.open) {
      if (this.stamp(roller, w.roll)) this.cast();
      if (this.dice) this.tell('roll', { seat: roller, dice: this.dice, auto: true });
      return;
    }
    if (pos < 0) return;
    const me = line[pos];
    const quiet = this.T.values + pos * this.T.step;
    if (missing.length) {
      if (pos === 0 && this.stamped(me, w.roll)) return;
      const z = missing.sort((a, b) => (a === line[0]) - (b === line[0]))[0];
      if (held <= this.patience(w, line, pos, z)) return;
      const out = this.marked({ k: 'away', s: me, z }, w);
      if (w.state && pos > 0 && this.opened(w, line[0])) out.f = 1;
      this.wrote(this.push(out, me));
      this.think();
      return;
    }
    if (since === null) return;
    if (!w.state) {
      if (spent > quiet && w.here[roller] && !this.mine.includes(roller) && this.wrote(this.push(this.marked({ k: 'away', s: me, z: roller }, w), me))) this.think();
      return;
    }
    if (t < 0 || !w.here[t] || this.mine.includes(t)) return;
    const dice = this.led.dice(w);
    if (spent <= this.limit + (dice ? 0 : this.T.grace) + pos * this.T.step) return;
    this.wrote(this.push(dice ? { k: 'late', s: me, x: this.led.autoText(w) } : { k: 'late', s: me }, me));
    this.think();
  }

  rescue(w, now) {
    const back = this.backs(w, true);
    const here = back.length ? this.led.returning(w, back, true) : null;
    if (!here || this.led.groups({ ...w, here }).size < 3) return;
    const roller = this.led.roller(w);
    const missing = this.contributes(w).filter((i) => !this.opened(w, i));
    const { since } = this;
    const z = missing.length ? missing[0] : w.here[roller] ? roller : -1;
    if (z < 0 || this.mine.includes(z) || (!missing.length && since === null)) return;
    const line = this.led.line({ ...w, here });
    const pos = line.findIndex((i) => this.mine.includes(i));
    if (pos < 0) return;
    const from = missing.length ? this.stepAt : since;
    const limit = !missing.length && w.state ? this.limit + this.T.grace : this.T.values;
    if (now - from <= limit + pos * this.T.step) return;
    this.wrote(this.push(this.marked({ k: 'away', s: line[pos], z, b: back }, w), line[pos]));
    this.think();
  }

  why() {
    if (this.over || this.result) return 'over';
    if (!this.acting || !this.has) return 'elsewhere';
    const t = this.led.turnOf(this.top);
    if (t < 0 || !this.mine.includes(t) || !this.top.here[t]) return 'turn';
    return null;
  }

  play(move) {
    return this.during(() => {
      const no = this.why();
      if (no) return { ok: false, reason: no };
      const w = this.top;
      if (this.led.need(w) && !this.led.dice(w)) return { ok: false, reason: 'dice' };
      let x;
      try { x = this.rules.write(move); } catch (_) { return { ok: false, reason: 'illegal' }; }
      if (typeof x !== 'string' || !MOVE.test(x)) return { ok: false, reason: 'illegal' };
      const t = this.led.turnOf(w);
      const back = this.backs(w);
      let entry = back.length ? { k: 'm', x, b: back } : x;
      let next = this.led.next(this.tip, entry);
      if (!next && back.length) { entry = x; next = this.led.next(this.tip, entry); }
      if (!next || next.wait) return { ok: false, reason: 'illegal' };
      const was = { log: this.log_, times: this.times, lows: this.lows, moved: this.movedAt, copy: this.copyAt, version: this.version };
      this.push(entry, t);
      if (!this.store()) {
        this.log_ = was.log;
        this.times = was.times;
        this.lows = was.lows;
        this.movedAt = was.moved;
        this.copyAt = was.copy;
        this.version = was.version;
        return { ok: false, reason: 'full' };
      }
      this.storedVersion = this.version;
      this.shown = this.log_.length - 1;
      for (const [id, d] of [...this.wishes]) if (d.kind === 'draw' && d.n < this.shown) { this.wishes.delete(id); if (!d.own) this.tell('offer', { kind: 'draw', seat: d.seat, on: false }); }
      const made = this.log[this.shown - 1];
      this.think();
      this.ended();
      this.settleUp();
      if (this.unsent) this.tell('link', { link: this.linkState, unsent: true });
      return { ok: true, entry: made };
    });
  }

  roll() {
    const w = this.top;
    if (this.why() || !this.led.need(w)) return Promise.reject(new Error(this.why() || 'dice'));
    if (this.dice) return Promise.resolve(this.dice);
    return new Promise((resolve) => {
      this.rolls.push(resolve);
      this.during(() => { this.wantRoll = true; this.think(); this.settleUp(); });
    });
  }

  say(text) {
    const x = cleanChat(text);
    if (!x || this.linkState !== 'on') return false;
    this.port.live({ t: 'c', x });
    return true;
  }

  resign() {
    return this.during(() => {
      const w = this.top;
      if (w.seats.length !== 2 || this.over || !w.state || !this.acting || !this.has || !this.mine.length) return false;
      const me = this.mine[0];
      this.wants.set(`resign|${me}`, w.n);
      if (this.led.turnOf(w) === me) this.push({ k: 'resign', z: me }, me);
      else this.wish('resign', me);
      this.store();
      this.shown = this.log_.length - 1;
      this.overTold = true;
      this.tell('over', { result: this.result });
      this.settleUp();
      return true;
    });
  }

  leave() {
    return this.during(() => {
      if (this.top.seats.length < 3 || this.over) return false;
      this.leaveAt = this.env.now();
      for (const i of this.mine) { this.wants.set(`leave|${i}`, this.tip.n); this.wishes.delete(`back|${i}`); }
      this.changed();
      this.think();
      if (this.settled) this.leaveAlone();
      this.tell('seats', { seats: this.seats });
      this.settleUp();
      return true;
    });
  }

  leaveAlone() {
    const w = this.top;
    const out = this.mine.filter((i) => this.wants.has(`leave|${i}`));
    if (!out.length || w.end || this.stop || w.seats.length < 3 || this.seats.some((x) => x.kind === 'friend' && x.here && !x.away)) return false;
    for (const i of out) if (w.here[i] && !this.wishes.has(`leave|${i}`)) this.wish('leave', i);
    this.stop = 'unfinished';
    this.changed();
    this.ended();
    return true;
  }

  back() {
    return this.during(() => {
      this.idle = false;
      for (const i of this.mine) { this.wants.delete(`leave|${i}`); this.wishes.delete(`leave|${i}`); }
      this.think();
      this.tell('seats', { seats: this.seats });
      this.settleUp();
    });
  }

  offered(kind, dead = []) {
    const w = this.top;
    const list = [...this.wishes.values()].filter((d) => d.kind === kind && !d.own && d.s === w.seats[d.seat].s && (kind !== 'draw' || d.n === w.n) && !dead.includes(d.sig));
    return list.length ? Math.min(...list.map((d) => d.seat)) : -1;
  }

  asked(kind) {
    return [...this.wishes.values()].some((d) => d.kind === kind && d.own && (kind !== 'draw' || d.n === this.top.n));
  }

  offer(kind, extra) {
    return this.during(() => {
      const w = this.top;
      if ((kind === 'draw' && w.seats.length !== 2) || !this.acting || !this.has || !this.mine.length) return false;
      if (kind === 'draw' ? !this.rules.draws || this.over || this.result || !w.state : kind !== 'again' || !w.end) return false;
      this.wish(kind, this.mine[0], extra);
      this.think();
      this.settleUp();
      return true;
    });
  }

  decline(kind, dead) {
    return this.during(() => {
      const seat = this.offered(kind, dead);
      if (seat < 0) return false;
      const { sig } = this.wishes.get(`${kind}|${seat}`);
      this.wishes.delete(`${kind}|${seat}`);
      this.wish('no', this.mine[0], `${kind}|${sig}`);
      this.port.live({ t: 'n', k: kind });
      this.tell('offer', { kind, seat, on: false });
      this.settleUp();
      return true;
    });
  }

  unoffer(kind) {
    return this.during(() => { for (const i of this.mine) this.wishes.delete(`${kind}|${i}`); this.changed(); this.settleUp(); });
  }

  get quietFor() { return this.over ? 0 : this.env.now() - this.movedAt; }

  end() {
    return this.during(() => {
      if (this.over || this.quietFor < this.T.end) return false;
      if (this.has && this.mine.length) this.wish('end', this.mine[0]);
      this.stop = 'unfinished';
      this.store();
      this.ended();
      this.settleUp();
      return true;
    });
  }

  giveSeat(seat, who, boxes) {
    return this.during(() => {
      const w = this.top;
      const me = this.mine.find((i) => i !== seat);
      if (me === undefined || this.over || !this.acting || !this.has) return false;
      const entry = this.marked({ k: 'seat', s: me, z: seat, q: who }, w);
      if (boxes) entry.b = boxes;
      if (!this.push(entry, me)) return false;
      this.presence.delete(seat);
      if (!this.store()) return false;
      this.tell('seats', { seats: this.seats });
      this.shown = this.log_.length - 1;
      this.think();
      this.settleUp();
      return w.n + 1;
    });
  }

  freeGroup() {
    let most = 0;
    for (const x of this.log_) for (const s of x.seats) most = Math.max(most, s.g);
    return most + 1;
  }

  close() { this.closed = true; this.rolls = []; }
}
