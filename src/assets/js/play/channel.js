import { RECORD_KIND, LIVE_KIND, eventShape, eventSigned, authorOf, authorHex, tagOf } from './seal.js';
import { bytesOf } from './hash.js';

export const RELAY = 'wss://relay.mentria.ai';
export const WAITS = [1000, 2000, 4000, 8000, 15000];
const ANSWER = 6000;
const PROBE = 3000;
const AHEAD = 600000;
const BEHIND = 900000;
const PER_SECOND = { [RECORD_KIND]: 4, [LIVE_KIND]: 12 };
const NOTE_AGE = 1200;
const NOTES_HELD = 60;
const UNSURE = 10000;
const CUT = 3000;
const KINDS = [RECORD_KIND, LIVE_KIND];
const NAMES = { [RECORD_KIND]: 'r', [LIVE_KIND]: 'l' };

export const pageEnv = () => ({ now: () => Date.now(), later: (ms, fn) => setTimeout(fn, ms), cancel: (t) => clearTimeout(t), random: () => Math.random() });

export const ask = (kind, feeds) => {
  const out = [];
  for (const tags of [false, true]) {
    const some = feeds.filter((f) => !!f.tags === tags);
    const topics = [...new Set(some.map((f) => f.topic))].sort();
    const authors = [...new Set(some.flatMap((f) => [...f.authors].map(authorHex)))].sort();
    if (!topics.length || !authors.length) continue;
    const filter = { kinds: [kind], '#x': topics, authors };
    if (kind === LIVE_KIND) filter.limit = 20;
    else if (tags) filter.limit = 200;
    else filter['#d'] = topics;
    out.push(filter);
  }
  return out;
};

export class Channel {
  constructor({ url = RELAY, connect = (u) => new WebSocket(u), env = pageEnv(), time = null } = {}) {
    Object.assign(this, { url, connect, env, time });
    this.feeds = new Map();
    this.subs = new Map();
    this.waiting = new Map();
    this.asks = new Map();
    this.rates = new Map();
    this.states = new Set();
    this.state = 'connecting';
    this.cut = false;
    this.down = false;
    this.since = null;
    this.tries = 0;
    this.serial = 0;
    this.offset = 0;
    this.low = this.high = null;
    this.stride = 1;
    this.sure = false;
    this.early = [];
    this.closed = false;
    this.ws = null;
    this.stats = { refused: 0, held: 0 };
  }

  now() { return this.env.now() + this.offset; }
  secs() { return Math.floor(this.now() / 1000); }

  onState(fn) { this.states.add(fn); return () => this.states.delete(fn); }

  setState(state) {
    if (this.state === state) return;
    this.state = state;
    this.env.cancel(this.cutting);
    if (state === 'on') this.down = false;
    if (state === 'lost' && this.since === null) this.since = this.env.now();
    const left = state === 'lost' ? Math.min(CUT, CUT - (this.env.now() - this.since)) : 0;
    this.cut = state === 'lost' && (this.down || left <= 0);
    if (left > 0 && !this.cut) this.cutting = this.env.later(left, () => { if (this.closed || this.cut || this.state !== 'lost') return; this.cut = true; this.tellState(); });
    this.tellState();
  }

  tellState() { for (const fn of [...this.states]) fn(this.state); }

  sleep() {
    if (this.closed || this.down) return;
    this.down = true;
    const was = this.state;
    if (this.ws) this.drop();
    if (was === 'lost') { this.cut = true; this.tellState(); }
  }

  back() {
    if (this.down) { this.down = false; if (this.cut) this.tellState(); }
    this.wake();
  }

  open() {
    if (this.closed || this.ws) return;
    this.env.cancel(this.retry);
    let ws;
    try { ws = this.connect(this.url); } catch (_) { this.lost(null); return; }
    this.ws = ws;
    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this.tries = 0;
      this.subs.clear();
      this.askTime();
      this.setState('on');
      this.subscribe();
      for (const ask of this.asks.values()) this.send(['REQ', ask.sub, ...ask.filters]);
    });
    ws.addEventListener('message', (e) => { if (this.ws === ws) this.message(e.data); });
    ws.addEventListener('close', () => this.lost(ws));
    ws.addEventListener('error', () => this.drop(ws));
    this.env.cancel(this.giveUp);
    this.giveUp = this.env.later(12000, () => { if (this.ws === ws && ws.readyState !== 1) this.drop(ws); });
  }

  askTime() {
    if (!this.time) return;
    const at = this.env.now();
    Promise.resolve().then(() => this.time()).then((now) => {
      const back = this.env.now();
      if (Number.isFinite(now) && back - at < 5000) this.offset = Math.round(now - (at + back) / 2);
    }, () => {});
  }

  drop(ws = this.ws) {
    if (!ws) return;
    try { ws.close(); } catch (_) { return this.lost(ws); }
    return this.lost(ws);
  }

  lost(ws) {
    if (ws !== this.ws && ws !== null) return;
    this.ws = null;
    this.subs.clear();
    for (const [id] of [...this.waiting]) this.answer(id, { ok: false, reason: 'offline', tried: true });
    this.setState('lost');
    if (this.closed) return;
    const base = WAITS[Math.min(this.tries++, WAITS.length - 1)];
    this.env.cancel(this.retry);
    this.retry = this.env.later(base * (0.8 + this.env.random() * 0.4), () => this.open());
  }

  dead() { return !!this.ws && this.ws.readyState > 1; }

  wake() {
    if (this.closed) return;
    if (this.dead()) this.drop();
    if (!this.ws) { this.tries = 0; this.open(); return; }
    if (this.ws.readyState === 1) this.probe();
  }

  probe() {
    const ws = this.ws;
    if (!ws || ws.readyState !== 1 || this.probing) return;
    this.probing = true;
    const sub = `p${++this.serial}`;
    const filters = this.filters(RECORD_KIND);
    const timer = this.env.later(PROBE, () => { this.probing = false; this.subs.delete(sub); if (this.ws === ws) this.drop(ws); });
    this.subs.set(sub, { kind: RECORD_KIND, stored: true, done: () => { this.env.cancel(timer); this.probing = false; this.subs.delete(sub); this.send(['CLOSE', sub]); } });
    this.send(['REQ', sub, ...(filters.length ? filters : [{ kinds: [RECORD_KIND], authors: ['0'.repeat(64)], limit: 1 }])]);
  }

  send(msg) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    try { this.ws.send(JSON.stringify(msg)); return true; } catch (_) { return false; }
  }

  follow(id, feed) {
    this.feeds.set(id, { ...feed, authors: new Set(feed.authors), caught: false, seen: new Set() });
    this.later();
    this.open();
  }

  unfollow(id) { if (this.feeds.delete(id)) this.later(); }

  later() {
    if (this.pending) return;
    this.pending = true;
    this.env.later(0, () => { this.pending = false; if (!this.closed) this.subscribe(); });
  }

  filters(kind) {
    return ask(kind, [...this.feeds.values()].filter((f) => f.kind === kind));
  }

  subscribe() {
    if (this.state !== 'on') return;
    for (const kind of KINDS) {
      const filters = this.filters(kind);
      const wire = JSON.stringify(filters);
      const old = [...this.subs].find(([, s]) => s.kind === kind && s.standing);
      if (old && old[1].wire === wire && ![...this.feeds.values()].some((f) => f.kind === kind && !f.asked)) continue;
      if (filters.length) {
        const sub = `${NAMES[kind]}${++this.serial}`;
        const feeds = [...this.feeds].filter(([, f]) => f.kind === kind);
        for (const [, f] of feeds) { f.caught = false; f.asked = true; }
        this.subs.set(sub, { kind, wire, standing: true, stored: true, done: () => { for (const [id, f] of feeds) if (this.feeds.get(id) === f && !f.caught) { f.caught = true; if (f.onCaught) f.onCaught(); } } });
        this.send(['REQ', sub, ...filters]);
      }
      if (old) { this.subs.delete(old[0]); this.send(['CLOSE', old[0]]); }
    }
  }

  ask(filters, wait = 8000) {
    return new Promise((resolve) => {
      const sub = `a${++this.serial}`;
      const events = [];
      const finish = (v) => { if (!this.asks.delete(sub)) return; this.env.cancel(timer); this.send(['CLOSE', sub]); resolve(v); };
      const timer = this.env.later(wait, () => finish(null));
      this.asks.set(sub, { sub, filters, take: (ev) => { if (events.length < 200) events.push(ev); }, end: () => finish(events) });
      if (!this.send(['REQ', sub, ...filters])) this.open();
    });
  }

  message(data) {
    let m;
    if (typeof data !== 'string' || data.length > 70000) return;
    try { m = JSON.parse(data); } catch (_) { return; }
    if (!Array.isArray(m)) return;
    this.since = null;
    if (m[0] === 'OK') { this.answered(m); return; }
    if (m[0] === 'EVENT') {
      const ask = this.asks.get(m[1]);
      if (ask) { if (this.good(m[2])) ask.take(m[2]); return; }
      const sub = this.subs.get(m[1]);
      if (sub) this.event(m[2], sub);
      return;
    }
    if (m[0] === 'EOSE') {
      const ask = this.asks.get(m[1]);
      if (ask) { ask.end(); return; }
      const sub = this.subs.get(m[1]);
      if (sub) { sub.stored = false; if (sub.done) { const done = sub.done; sub.done = null; done(); } }
      return;
    }
    if (m[0] === 'CLOSED' && this.subs.has(m[1])) { this.subs.delete(m[1]); this.env.later(WAITS[2], () => this.subscribe()); }
  }

  good(ev) { return eventShape(ev) && eventSigned(ev); }

  event(ev, sub) {
    if (!ev || typeof ev !== 'object' || ev.kind !== sub.kind || !eventShape(ev)) { this.stats.refused++; return; }
    const s = authorOf(ev);
    const feeds = this.wanting(ev, s);
    if (!feeds.length) { this.stats.refused++; return; }
    if (!feeds.some((f) => this.fresh(f, ev))) return;
    if (!sub.stored && !this.allowed(ev, s, sub)) return;
    if (!eventSigned(ev)) { this.stats.refused++; return; }
    if (ev.kind === LIVE_KIND && !this.sure) {
      if (this.early.length < NOTES_HELD && !this.early.some((x) => x.ev.id === ev.id)) this.early.push({ ev, s, stored: sub.stored });
      if (!this.waitingClock) this.waitingClock = this.env.later(UNSURE, () => this.settled());
      return;
    }
    this.hand(ev, s, sub.stored);
  }

  wanting(ev, s) {
    const topic = tagOf(ev, 'x');
    return [...this.feeds.values()].filter((f) => f.kind === ev.kind && f.topic === topic && f.authors.has(s) && (ev.kind === LIVE_KIND || f.tags || tagOf(ev, 'd') === topic));
  }

  fresh(f, ev) { return !f.seen.has(ev.id) && !(f.most && f.seen.size >= f.most); }

  settled() {
    this.sure = true;
    this.env.cancel(this.waitingClock);
    this.waitingClock = null;
    if (!this.closed) for (const x of this.early.splice(0)) this.hand(x.ev, x.s, x.stored);
  }

  hand(ev, s, stored) {
    if (ev.kind === LIVE_KIND && Math.abs(ev.created_at - this.secs()) > NOTE_AGE) { this.stats.refused++; return; }
    const fresh = this.wanting(ev, s).filter((f) => this.fresh(f, ev));
    for (const f of fresh) { f.seen.add(ev.id); if (f.seen.size > 1000) f.seen = new Set([...f.seen].slice(-500)); }
    for (const f of fresh) f.onEvent(ev, s, { stored: stored && ev.kind === LIVE_KIND });
  }

  allowed(ev, s, sub) {
    const id = `${ev.kind}|${s}`;
    const now = this.env.now();
    const most = PER_SECOND[ev.kind];
    const r = this.rates.get(id) || { at: now, left: most, next: null };
    this.rates.set(id, r);
    r.left = Math.min(most, r.left + (now - r.at) * most / 1000);
    r.at = now;
    if (r.left >= 1 && !r.next) { r.left--; return true; }
    this.stats.held++;
    if (ev.kind !== RECORD_KIND) return false;
    if (!r.next) this.env.later(1000 / most, () => { const last = r.next; r.next = null; r.left = Math.max(r.left, 1); if (last && !this.closed) this.event(last, { ...sub, stored: false }); });
    if (!r.next || ev.created_at >= r.next.created_at) r.next = ev;
    return false;
  }

  publish(ev) {
    if (this.dead()) this.drop();
    if (!this.ws || this.ws.readyState !== 1) return Promise.resolve({ ok: false, reason: 'offline' });
    const ws = this.ws;
    return new Promise((resolve) => {
      const timer = this.env.later(ANSWER, () => { this.answer(ev.id, { ok: false, reason: 'offline', tried: true }); if (this.ws === ws) this.probe(); });
      this.waiting.set(ev.id, { resolve, timer, offset: this.offset });
      if (!this.send(['EVENT', ev])) this.answer(ev.id, { ok: false, reason: 'offline' });
    });
  }

  ready(wait = 9000) {
    if (this.ws && this.ws.readyState === 1) return Promise.resolve(true);
    this.open();
    return new Promise((resolve) => {
      const end = (v) => { off(); this.env.cancel(timer); resolve(v); };
      const off = this.onState((s) => { if (s === 'on') end(true); });
      const timer = this.env.later(wait, () => end(false));
    });
  }

  async deliver(ev, wait) { return (await this.ready(wait)) ? this.publish(ev) : { ok: false, reason: 'offline' }; }

  setClock(way) {
    if (way === 0) return;
    if (!way) { this.low = this.high = null; this.stride = 1; return; }
    if (way > 0) this.low = this.offset; else this.high = this.offset;
    if (this.low !== null && this.high !== null && this.high - this.low > 60000) { this.offset = Math.round((this.low + this.high) / 2); return; }
    if (this.low !== null && this.high !== null) { this.low = this.high = null; this.stride = 1; }
    this.offset += (way > 0 ? AHEAD : -BEHIND) * this.stride;
    this.stride *= 2;
  }

  async insist(make, tries = 24) {
    let r = { ok: false, reason: 'offline' };
    for (let i = 0, after = 0; i < tries; i++) {
      r = await this.deliver(await make(this.secs() + after));
      if (r.reason === 'newer') after += 60;
      else if (r.reason !== 'clock') break;
    }
    return r;
  }

  answered(m) {
    const why = String(m[3] || '');
    const w = this.waiting.get(m[1]);
    if (w && w.offset === this.offset) this.setClock(m[2] !== true && (/too early|event expired/.test(why) ? 1 : /too late/.test(why) ? -1 : 0));
    if (m[2] === true && w && !this.sure) this.settled();
    if (m[2] === true || /^duplicate/.test(why)) this.answer(m[1], { ok: true });
    else this.answer(m[1], { ok: false, reason: /have newer event/.test(why) ? 'newer' : /too late|too early|event expired/.test(why) ? 'clock' : 'refused', message: why.slice(0, 200) });
  }

  answer(id, result) {
    const w = this.waiting.get(id);
    if (!w) return;
    this.waiting.delete(id);
    this.env.cancel(w.timer);
    w.resolve(result);
  }

  close() {
    this.closed = true;
    this.env.cancel(this.retry);
    this.env.cancel(this.giveUp);
    this.env.cancel(this.cutting);
    this.feeds.clear();
    for (const ask of [...this.asks.values()]) ask.end();
    const ws = this.ws;
    this.lost(ws);
    try { if (ws) ws.close(); } catch (_) { this.ws = null; }
  }
}

export const isAuthor = (s) => !!bytesOf(s, 32);
