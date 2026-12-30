import { RECORD_KIND, LIVE_KIND, KEEP, sealFor, openFrom, eventFor, tableKeys, tagOf } from './seal.js';

const LIVE_KEEP = 300;
const BLANK_KEEP = 60;

export const blankCopy = async (channel, chans, keys) => {
  const as = chans.signer(keys);
  const content = await sealFor(chans.record, as.s, { v: 0 });
  return (await channel.insist((now) => eventFor(as.sk, as.s, chans.record, { at: now + 1, until: now + 1 + BLANK_KEEP, content }))).ok;
};

export const lastCopy = async (channel, chans, keys, payload, until = 0) => {
  const as = chans.signer(keys);
  const content = await sealFor(chans.record, as.s, payload);
  return !!content && (await channel.insist((now) => eventFor(as.sk, as.s, chans.record, { at: now + 1, until: until ? Math.max(now + 3600, until) : now + 1 + KEEP, content }))).ok;
};

export class Line {
  constructor({ table, channel, env, secretFor, farewells, onGone, extra, onExtra, stays }) {
    Object.assign(this, { table, channel, env, secretFor, extra, onExtra, stays: stays || (() => true), farewells: farewells || (() => []), onGone: onGone || (() => {}) });
    this.id = `${table.id}|${Math.floor(env.random() * 1e9)}`;
    this.ownAt = new Map();
    this.newest = new Map();
    this.chans = null;
    this.old = [];
    this.busy = false;
    this.again = false;
    this.blanked = false;
    this.fails = 0;
    this.closed = false;
    this.mineThere = false;
    this.know = new Set();
    this.working = Promise.resolve();
    this.offState = channel.onState((state) => { this.table.linkIs(state === 'on' ? 'on' : state); });
  }

  seatOf(s) { return this.table.top.seats.findIndex((x) => x.s === s); }
  get me() { const i = this.table.mine[0]; return i === undefined ? null : this.table.keys.get(this.table.top.seats[i].s); }

  get seated() { return this.table.top.seats.map((x) => x.s || '').join(); }
  get stale() { return !this.chans || this.chansFor !== this.seated; }

  async start() {
    if (this.channel.state === 'on') this.table.linkIs('on');
    this.channel.open();
    await this.listen();
  }

  async listen() {
    const secret = this.secretFor(this.table);
    if (!secret || this.closed) return;
    const { seated } = this;
    const authors = secret.authors ? secret.authors : this.table.top.seats.filter((x) => x.s).map((x) => x.s);
    const mark = `${secret.name}|${authors.join()}`;
    if (mark !== this.mark) this.coming = this.follow(secret, authors, mark);
    await this.coming;
    if (this.closed || this.mark !== mark) return;
    this.chansFor = seated;
    if (this.pub) this.publish();
  }

  async follow(secret, authors, mark) {
    this.mark = mark;
    const chans = await tableKeys(secret.key);
    if (this.closed || this.mark !== mark) return;
    if (this.chans && this.name !== secret.name) this.old = [this.chans].concat(this.old).slice(0, 1);
    this.name = secret.name;
    this.chans = chans;
    this.former = new Set([...(this.former || []), ...authors]);
    const names = (c, list) => new Map(list.map((s) => [c.author(s), s]));
    const now = names(chans, authors);
    this.channel.follow(`${this.id}|r`, { kind: RECORD_KIND, topic: chans.record.topic, authors: [...now.keys()], onEvent: (ev, a) => this.record(ev, now.get(a), a, chans.record), onCaught: () => this.caught() });
    this.channel.follow(`${this.id}|l`, { kind: LIVE_KIND, topic: chans.live.topic, authors: [...now.keys()], onEvent: (ev, a, info) => this.live(ev, now.get(a), a, info, chans.live) });
    const [old] = this.old;
    const then = old && names(old, [...this.former]);
    if (old) this.channel.follow(`${this.id}|o`, { kind: RECORD_KIND, topic: old.record.topic, authors: [...then.keys()], onEvent: (ev, a) => this.record(ev, then.get(a), a, old.record) });
  }

  after(fn) { this.working = this.working.then(fn, fn).catch((e) => { setTimeout(() => { throw e; }); }); return this.working; }

  caught() {
    this.after(() => {
      if (this.closed) return;
      if (this.table.finished) for (const x of this.others()) if (!this.newest.has(`${x.s}|${this.chans.record.topic}`)) this.know.add(x.s);
      this.table.caughtUp({ mineThere: this.mineThere });
      this.clear();
    });
  }

  others() { return this.table.top.seats.filter((x) => x.s && !this.table.keys.has(x.s)); }

  clear() { if (this.mineThere && this.done_) this.publish(); }

  get done_() { return this.table.finished && !this.table.waitingOn() && this.others().every((x) => this.know.has(x.s)); }

  record(ev, s, author, chan) {
    const seat = this.seatOf(s);
    const own = this.table.keys.has(s);
    if (own) { this.mineThere = true; this.ownAt.set(chan.topic, Math.max(this.ownAt.get(chan.topic) || 0, ev.created_at)); }
    const old = this.newest.get(`${s}|${chan.topic}`);
    if (old && (ev.created_at < old.at || (ev.created_at === old.at && ev.id >= old.id))) return;
    this.newest.set(`${s}|${chan.topic}`, { at: ev.created_at, id: ev.id });
    if (own && this.sentIds && this.sentIds.has(ev.id)) return;
    this.after(async () => {
      const p = await openFrom(chan, author, ev.content);
      if (!p || this.closed) return;
      if (own ? p.bye === 1 && this.stays() : p.bye === 1 || (p.v === 0 && !this.table.over)) this.table.goodbye(seat, own);
      if (own && p.v === 1) this.table.copied((Number(tagOf(ev, 'expiration')) - KEEP) * 1000 - this.channel.offset);
      if (p.v === 0) { this.know.add(s); this.clear(); return; }
      if (p.x && !own && this.onExtra) this.onExtra(s, p.x);
      this.table.fromRecord(seat < 0 ? this.table.start.s.findIndex((x) => x.s === s) : seat, p, own, seat >= 0);
      const steps = this.table.log_.length - 1;
      if (!own && this.table.finished && Array.isArray(p.l) && p.l.length === steps && new Set(p.e.filter((e) => e[1] === steps).map((e) => e[0])).size >= this.others().length + 1) { this.know.add(s); this.clear(); }
      await this.listen();
    });
  }

  live(ev, s, author, info, chan) {
    const own = this.table.keys.has(s);
    if (own && this.sentIds && this.sentIds.has(ev.id)) return;
    const seat = this.seatOf(s);
    if (seat < 0) return;
    this.after(async () => {
      const m = await openFrom(chan, author, ev.content);
      if (!m || this.closed || (info.stored && m.t !== 'v')) return;
      this.table.fromLive(seat, m, own, !!info.stored);
    });
  }

  remember(id) {
    if (!this.sentIds) this.sentIds = new Set();
    this.sentIds.add(id);
    if (this.sentIds.size > 200) this.sentIds.delete(this.sentIds.values().next().value);
  }

  async say(m) {
    const me = this.me;
    if (!me || this.stale || this.channel.state !== 'on' || this.closed) return false;
    const chan = this.chans.live;
    const as = this.chans.signer(me.keys);
    const content = await sealFor(chan, as.s, m);
    if (!content || (this.closed && m.t !== 'g')) return false;
    const sign = (at) => { const ev = eventFor(as.sk, as.s, chan, { at, until: at + LIVE_KEEP, content }); this.remember(ev.id); return ev; };
    const r = await this.channel.publish(sign(this.channel.secs()));
    return r.reason === 'clock' && !this.closed ? (await this.channel.insist(sign)).ok : r.ok;
  }

  publish() {
    if (this.busy) { this.again = true; return; }
    if (!this.chans) { this.pub = true; return; }
    this.busy = true;
    this.pub = false;
    this.env.later(0, () => { this.send().then((r) => this.done(r), () => this.done({ ok: false, reason: 'error' })); });
  }

  async send() {
    const t = this.table;
    if (this.stale) await this.listen();
    const me = this.me;
    if (this.closed || !me || !t.ready || this.channel.state !== 'on') return { ok: false, reason: 'offline', quiet: true };
    if (this.stale) { this.pub = true; return { ok: false, reason: 'key', quiet: true }; }
    const version = t.version;
    const step = t.log_.length - 1;
    const blank = this.done_;
    if (blank && !this.mineThere) return { ok: true, version, step, blank };
    const payload = blank ? { v: 0 } : t.payload();
    const extra = blank || !this.extra ? null : await this.extra();
    if (extra) payload.x = extra;
    const { chans } = this;
    const told = await this.sayGoodbye(me);
    if (!told.ok) return told;
    const r = await this.put(chans, me, payload, blank ? BLANK_KEEP : 0);
    if (r.ok) this.mineThere = !blank;
    return { ...r, version, step, blank };
  }

  async put({ record: chan, signer }, me, payload, keep) {
    const as = signer(me.keys);
    const content = await sealFor(chan, as.s, payload);
    if (!content) return { ok: false, reason: 'large', quiet: true };
    const at = Math.max(this.channel.secs(), (this.ownAt.get(chan.topic) || 0) + 1);
    const until = keep ? at + keep : Math.max(at + 3600, Math.floor((this.table.copyAt + this.channel.offset) / 1000) + KEEP);
    const ev = eventFor(as.sk, as.s, chan, { at, until, content });
    this.remember(ev.id);
    const r = await this.channel.publish(ev);
    if (r.ok) this.ownAt.set(chan.topic, at);
    else if (r.reason === 'newer') this.ownAt.set(chan.topic, at + 30);
    return r;
  }

  async sayGoodbye(me) {
    for (const f of this.farewells()) {
      const r = await this.put(await tableKeys(f.key), me, this.table.upTo(f.n), 0);
      if (!r.ok) return r;
      f.done();
    }
    return { ok: true };
  }

  done(r) {
    this.busy = false;
    if (this.closed) return;
    if (r.ok) {
      this.fails = 0;
      this.table.sent(r.version, r.step);
      if (r.blank) this.onGone();
    } else {
      this.table.notSent();
      if (r.reason === 'newer') this.reread();
      if (!r.quiet) {
        this.fails++;
        this.env.cancel(this.retry);
        this.retry = this.env.later(Math.min(30000, 1000 * 2 ** Math.min(this.fails, 5)), () => { if (this.table.version > this.table.sentVersion && this.table.ready) this.publish(); });
      }
    }
    if (this.again || (r.ok && this.table.version > this.table.sentVersion && this.table.ready)) { this.again = false; this.publish(); }
  }

  reread() {
    for (const k of [...this.newest.keys()]) this.newest.delete(k);
    this.channel.probe();
  }

  close() {
    this.closed = true;
    this.offState();
    this.env.cancel(this.retry);
    for (const x of ['r', 'l', 'o']) this.channel.unfollow(`${this.id}|${x}`);
  }
}
