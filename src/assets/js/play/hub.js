import { b64u, bytesOf, random, sha256, canonical, isId, newId } from './hash.js';
import { DAY, KEEP, eventFor, seatKeys, shared, signer, words, sealTo, openTo, openFrom, linkKeys, tagOf, tableKeys, RECORD_KIND } from './seal.js';
import '../mentria-play.js';
import { Ledger, cleanStart, cleanName, termsOf, MOVE, entriesOf } from './log.js';
import { Table } from './table.js';
import { Line, blankCopy, lastCopy } from './line.js';
import { ask } from './channel.js';
import { INVITE_DAYS, makeToken, readToken, inviteLink, newSeat, cleanInvite, peek, makeClaim, readClaim, hostMark, hostSure, seatMark, readSeat, newestOf, inviteEvent, newCode, putCode, hexOf, inviteIn, readCode, refusalId, cleanWho } from './invite.js';

export const NS = 'play';
export const MOST_OPEN = 20;
export const MOST_DONE = 20;
export const MOST_RESULTS = 100;
const MOST_CLAIMS = 80;
const root = () => globalThis.MentriaPlay;
const CORE_EVENTS = ['sync', 'move', 'roll', 'seats', 'link', 'offer', 'say', 'problem'];
const fault = (code) => Object.assign(new Error(code), { code });
const infoFor = (root, a, b) => `table|${root}|${a.s}|${b.s}`;

class Events {
  constructor() { this.fns = new Map(); }
  on(type, fn) { const set = this.fns.get(type) || new Set(); set.add(fn); this.fns.set(type, set); return () => set.delete(fn); }
  tell(type, detail) { for (const fn of [...(this.fns.get(type) || [])]) { try { fn(detail); } catch (e) { setTimeout(() => { throw e; }); } } }
}

export class Hub extends Events {
  constructor({ store, channel, env, device, locks, origin, name, contact, alerts, times }) {
    super();
    Object.assign(this, { store, channel, env, device, locks, origin, times });
    this.myName = name || (() => '');
    this.contactOf = contact || (() => null);
    this.alerts = alerts || null;
    this.open = new Map();
    this.visible = true;
    this.beat = () => { for (const t of [...this.open.values()]) { if (t.core && !t.closed) t.core.tick(); if (t.quiet && t.leaving && !t.closed && !t.held && this.env.now() > t.leaving && !this.asksFor(t)) t.close(); } this.timer = this.env.later(1000, this.beat); };
    this.timer = env.later(1000, this.beat);
  }

  asksFor(t) { const next = t.k.then && this.open.get(t.k.then); return !!next && !next.quiet && next.phase === 'lobby' && next.k.role === 'host'; }

  get(kind, id) { const v = this.store.get(NS, `${kind}_${id}`); return v && typeof v === 'object' ? v : null; }
  set(kind, id, value) { return this.store.set(NS, `${kind}_${id}`, value); }
  drop(kind, id) { this.store.remove(NS, `${kind}_${id}`, { remote: true }); }
  ids() { return this.store.list(NS).filter((k) => /^k_[A-Za-z0-9_-]{22}$/.test(k)).map((k) => k.slice(2)); }

  list(game) {
    const out = [];
    for (const id of this.ids()) {
      const k = this.get('k', id);
      if (!k || k.lost || (game && k.g !== game)) continue;
      try { out.push(this.info(id, k)); } catch (_) { continue; }
    }
    return root().order(out);
  }

  info(id, k = this.get('k', id)) { return root().describe(id, k, this.get('l', id), this.env.now(), this.contactOf); }

  results(game) { return this.store.list(NS).filter((x) => x.startsWith('r_')).map((x) => ({ id: x.slice(2), ...this.store.get(NS, x) })).filter((r) => !game || r.g === game).sort((a, b) => b.at - a.at); }

  room() {
    this.tidy();
    if (this.list().filter((t) => !t.over && !t.stale).length >= MOST_OPEN) throw fault('many');
  }

  tidy() {
    const done = this.list().filter((t) => t.over && !this.open.has(t.id)).sort((a, b) => b.at - a.at);
    for (const t of done.slice(MOST_DONE)) { this.drop('k', t.id); this.drop('l', t.id); }
    for (const r of this.results().slice(MOST_RESULTS)) this.drop('r', r.id);
    for (const id of this.ids()) { const k = this.get('k', id); if (k && k.lost && !this.open.has(id) && this.env.now() - k.at > 8 * DAY * 1000) this.release(id); }
  }

  keep(k, l) {
    if (!this.set('k', k.id, k)) throw fault('full');
    if (!this.set('l', k.id, { v: 1, dev: this.device, ...l })) { this.drop('k', k.id); throw fault('full'); }
  }

  async host(rules, { seats = [{ kind: 'me' }, { kind: 'open' }], options, first = 0, name, wait = 60, contact } = {}) {
    this.room();
    const o = rules.options(options === undefined ? undefined : JSON.parse(JSON.stringify(options)));
    const by = seats.findIndex((x) => x.kind === 'me');
    const open = seats.filter((x) => x.kind === 'open').length;
    if (!o || by < 0 || !open || seats.length < rules.seats[0] || seats.length > rules.seats[1] || seats.some((x) => x.kind === 'local' || (x.kind === 'computer' && seats.length === 2)) || !Number.isInteger(wait) || wait < (seats.length > 2 ? 30 : 0) || wait > 600) throw fault('options');
    const secret = random(32);
    const me = await newSeat(secret, rules.max);
    const id = newId();
    const link = random(16);
    const now = this.env.now();
    const k = { v: 1, g: rules.id, id, at: now, role: 'host', sec: b64u(secret), me: [by], n: cleanName(name === undefined ? this.myName() : name), a: { id, g: rules.id, v: rules.v, m: rules.max, w: wait, o, f: first === 'random' ? -1 : first, by }, plan: seats.map((x) => ({ kind: x.kind, name: x.name ? cleanName(x.name) : '' })), inv: { k: b64u(link), until: Math.floor(now / 1000) + INVITE_DAYS * DAY }, tk: makeToken(link, me.pub.s) };
    if (contact) k.con = { fp: contact.fp, S: await contact.secret(await linkKeys(link)), sure: false };
    this.keep(k, {});
    const t = new PlayTable(this, rules, k, me);
    this.open.set(id, t);
    await t.begin();
    return t;
  }

  peek(token) { return peek(this.channel, token); }

  own(token) {
    const t = readToken(token);
    return (t && this.ids().map((id) => this.get('k', id)).find((k) => k && !k.lost && (k.tk === token || (k.claim && k.claim.u === token) || (k.re && k.re.k === b64u(t.link))))) || null;
  }

  last(id) {
    const seen = new Set();
    let at = id;
    for (let k = this.get('k', at); k && k.then && !seen.has(k.then); k = this.get('k', at)) {
      const next = this.get('k', k.then);
      if (!next || next.lost) break;
      seen.add(at);
      at = k.then;
    }
    return at;
  }

  async find(text) {
    const got = inviteIn(text);
    if (!got || got.old) return { no: got ? 'old' : 'bad' };
    let { token } = got;
    if (!token) {
      const read = await readCode(this.channel, got.code);
      if (read.status !== 'found') return { no: read.status === 'offline' ? 'offline' : 'code' };
      token = read.token;
    }
    const mine = this.own(token);
    if (mine) return { id: mine.id, game: mine.g };
    const seen = await this.peek(token);
    return seen.status === 'found' ? { token, game: seen.invite.a.g } : { no: seen.status, ...(seen.group ? { group: seen.group } : {}) };
  }

  async claim(token, { name, contact } = {}) {
    const again = this.ids().map((id) => this.get('k', id)).find((k) => k && k.claim && k.claim.u === token && !k.lost);
    if (again) return { id: again.id, game: again.g };
    const own = this.ids().map((id) => this.get('k', id)).find((k) => k && k.role === 'host' && k.tk === token);
    if (own) return { id: own.id, game: own.g, own: true };
    this.room();
    const got = await this.peek(token);
    if (got.status !== 'found') throw Object.assign(fault(got.status), { group: got.group });
    const inv = got.invite;
    const secret = random(32);
    const seat = await newSeat(secret, inv.a.m);
    const n = cleanName(name === undefined ? this.myName() : name);
    const d = newId();
    const S = contact ? await contact.secret(got.keys) : null;
    const sign = (at) => makeClaim(got.keys, inv, { d, seats: [{ seat, name: n }], at, contact: S });
    const ev = await sign(this.channel.secs());
    const k = { v: 1, g: inv.a.g, id: inv.a.id, at: this.env.now(), role: 'guest', sec: b64u(secret), n, claim: { u: token, d, ev: ev.id, until: inv.until } };
    const old = this.get('k', k.id);
    if (old && !this.gone(old)) return { id: old.id, game: old.g, own: true };
    if (old) this.release(k.id);
    if (S) k.con = { fp: contact.fp, S, sure: hostSure(S, inv) };
    const l = {};
    if (inv.al) l.to = { [inv.h.s]: inv.al };
    if (inv.al && !inv.op) l.hello = inv.h.s;
    if (inv.t === 'new' && inv.size === 2) {
      const mine = 1 - inv.a.by;
      k.start = cleanStart({ ...inv.a, s: [0, 1].map((i) => (i === mine ? { n, g: 1, ...seat.pub } : { n: inv.n, g: 0, ...inv.h })) });
      k.me = [mine];
      if (inv.op) l.op = inv.op;
    } else {
      k.lobby = { a: inv.a, n: inv.n, h: inv.h, size: inv.size, seat: inv.t === 'seat' };
      k.me = [];
    }
    this.keep(k, l);
    let sent = await this.channel.deliver(ev);
    if (sent.reason === 'clock') sent = await this.channel.insist(async (at) => { const next = await sign(at); k.claim = { ...k.claim, ev: next.id }; this.set('k', k.id, k); return next; });
    if (sent.tried) throw fault('offline');
    if (!sent.ok) { this.drop('k', k.id); this.drop('l', k.id); throw fault('offline'); }
    return { id: k.id, game: k.g };
  }

  gone(k) { const l = this.get('l', k.id); return !!k.lost || !!(l && l.m && l.m.given); }

  release(id) {
    const t = this.open.get(id);
    if (t) { t.holding = false; t.close(); }
    this.drop('k', id);
    this.drop('l', id);
  }

  async refuse(token, contact) {
    const got = await this.peek(token);
    if (got.status !== 'found') return false;
    const S = await contact.secret(got.keys);
    const d = refusalId(got.keys);
    return (await this.channel.insist((at) => makeClaim(got.keys, got.invite, { d, seats: [], at, contact: S, no: true }))).ok;
  }

  seatKeysOf(k) { const kept = this.keyCache || (this.keyCache = new Map()); if (!kept.has(k.sec)) kept.set(k.sec, this.keysFrom(bytesOf(k.sec, 32))); return kept.get(k.sec); }
  keysFrom(secret) { return seatKeys(secret); }

  async load(rules, id, { quiet = false } = {}) {
    const have = this.open.get(id);
    if (have && have.k.lost) throw fault(have.k.lost);
    if (have) { if (!quiet && have.quiet) have.wake(); return have; }
    const k = this.get('k', id);
    if (!k || k.g !== rules.id) throw fault('gone');
    if (k.lost) throw fault(k.lost);
    const secret = bytesOf(k.sec, 32);
    const max = k.start ? k.start.m : (k.a || k.lobby.a).m;
    const t = new PlayTable(this, rules, k, await newSeat(secret, max));
    if (this.open.get(id)) return this.load(rules, id, { quiet });
    t.quiet = quiet;
    this.open.set(id, t);
    await t.begin();
    return t;
  }

  async friendHasAll(chans, me, others, k, l) {
    const got = await this.channel.ask(ask(RECORD_KIND, [{ topic: chans.record.topic, authors: [me.s, ...others].map(chans.author) }]));
    if (!got) return false;
    const read = async (s) => {
      const name = chans.author(s);
      const ev = newestOf(got.filter((e) => e.pubkey === hexOf(name) && tagOf(e, 'x') === chans.record.topic && tagOf(e, 'd') === chans.record.topic));
      const p = ev && await openFrom(chans.record, name, ev.content);
      return p && p.v === 1 && Array.isArray(p.l) && Array.isArray(p.e) && Array.isArray(p.w) ? p : null;
    };
    const own = await read(me.s);
    if (!own || own.w.length) return false;
    const steps = own.l.length;
    const m = l && l.m;
    if (m && !m.owed && steps <= m.steps) return true;
    const keys = k.start.s.map((x) => x.s).concat(own.l.filter((e) => e && e.k === 'seat' && e.q).map((e) => e.q.s));
    const said = canonical(own.l);
    for (const s of others) {
      if (own.e.some((e) => Array.isArray(e) && keys[e[0]] === s && e[1] >= steps)) continue;
      const p = await read(s);
      if (!p || p.l.length < steps || canonical(p.l.slice(0, steps)) !== said) return false;
    }
    return true;
  }

  running(id, k) { const t = k && k.start && k.sat && k.start.s.length === 2 ? this.info(id, k) : null; return !!t && !t.over; }

  copyEnds(at) { return Math.floor((at + this.channel.offset) / 1000) + KEEP; }

  async lastWords(chans, me, l) {
    const m = l.m || {};
    const p = (l.t && l.t.p) || { l: [], e: [], r: [], w: [] };
    const name = chans.author(me.s);
    const got = await this.channel.ask(ask(RECORD_KIND, [{ topic: chans.record.topic, authors: [name] }]));
    const ev = got && newestOf(got.filter((e) => e.pubkey === hexOf(name) && tagOf(e, 'x') === chans.record.topic && tagOf(e, 'd') === chans.record.topic));
    const kept = ev && await openFrom(chans.record, name, ev.content);
    if (kept && kept.v === 1 && Array.isArray(kept.l) && kept.l.length >= p.l.length) return { p: kept, until: Number(tagOf(ev, 'expiration')) };
    return { p: { ...p, v: 1, t: Number.isInteger(m.turn) ? m.turn : -1 }, until: this.copyEnds((l.t && l.t.copy) || 0) };
  }

  async blank(k, l, { sure = false, own = !!l, bye = null } = {}) {
    const me = this.seatKeysOf(k);
    const { channel } = this;
    if (own && k.claim && !k.sat && !k.lost) {
      const L = await linkKeys(readToken(k.claim.u).link);
      await channel.insist((now) => eventFor(L.sk, L.s, L.claim, { at: now + 1, until: now + 61, d: k.claim.d, content: 'x' }));
    }
    const m = (l && l.m) || {};
    const secret = k.start && !k.lost && !m.given && (bye || !(sure && m.owed)) ? Hub.tableSecret(k, me, l) : null;
    const chans = secret && await tableKeys(secret.key);
    const all = !!chans && (sure ? !m.owed : await this.friendHasAll(chans, me, secret.others, k, l));
    if (chans && bye) { const last = all ? { p: { v: 0 } } : bye === true ? await this.lastWords(chans, me, l || {}) : bye; await lastCopy(channel, chans, me, { ...last.p, bye: 1 }, last.until); }
    else if (all) await blankCopy(channel, chans, me);
    const inv = own && (k.re || (k.role === 'host' && !k.start ? k.inv : null));
    if (!inv) return false;
    const keys = await linkKeys(bytesOf(inv.k, 16));
    return (await channel.insist((now) => inviteEvent(keys, k.re ? this.seatKeysOf(k.re) : me, { v: 1, done: [] }, now + 1, Math.max(inv.until, now + 61)))).ok;
  }

  unlink(k) {
    const old = k && k.from ? this.get('k', k.from) : null;
    if (!old || old.then !== k.id) return;
    const next = { ...old, then: undefined, thenBy: undefined };
    this.set('k', old.id, next);
    const t = this.open.get(old.id);
    if (t) t.k = { ...t.k, then: undefined, thenBy: undefined };
  }

  async remove(id) {
    const t = this.open.get(id);
    if (t) { await t.forget(); return; }
    const k = this.get('k', id);
    if (k && !k.start) this.unlink(k);
    const l = this.get('l', id);
    const bye = this.running(id, k);
    for (const kind of 'klr') this.drop(kind, id);
    this.tell('tables', { id });
    if (this.alerts && l && l.al) await this.alerts.withdraw(l.al.tag);
    if (k) await this.blank(k, l, bye ? { bye } : {});
  }

  vanished(id) {
    const t = this.open.get(id);
    if (!t || this.get('k', id)) return;
    t.holding = false;
    t.close();
    t.tell('problem', { code: 'removed', n: 0 });
    this.tell('tables', { id });
  }

  show(on) { if (!on && this.alerts) this.alerts.hurry(); this.visible = on; for (const t of this.open.values()) if (t.core && !t.quiet) t.core.show_(on); if (on) this.channel.wake(); }

  regain() {
    for (const t of [...this.open.values()]) {
      if (!this.get('k', t.id)) this.vanished(t.id);
      else if (!t.holding && !t.quiet) t.here(false);
    }
  }

  async catchUp(rules, except) {
    for (const t of this.list(rules.id)) {
      const k = this.get('k', t.id);
      const go = (t.again && k.next) || (t.news && !k.start && k.role === 'guest') || t.due || t.opening || t.claimed;
      if (t.id === except || this.open.has(t.id) || !(root().sends(t) || go)) continue;
      try { this.leave(await this.load(rules, t.id, { quiet: true }), go ? 20000 : 3000); } catch (_) { continue; }
    }
  }

  leave(t, ms) { if (t.quiet) t.leaving = this.env.now() + ms; }

  async targets() {
    const want = [];
    for (const t of this.list()) {
      if (this.open.has(t.id)) continue;
      try { want.push(...await this.targetsOf(t)); } catch (_) { continue; }
    }
    return want;
  }

  async targetsOf({ id, over, recent }) {
    const want = [];
    const k = this.get('k', id);
    const l = this.get('l', id) || {};
    if (!k || (over && (!recent || !k.start || k.then || (l.m && l.m.given)))) return want;
    if (k.claim && !k.sat) {
      const t = readToken(k.claim.u);
      const L = await linkKeys(t.link);
      const mine = seatMark(this.seatKeysOf(k).s);
      want.push({ id, topic: L.invite.topic, authors: [t.s], take: async (ev, s) => {
        const body = cleanInvite(await openFrom(L.invite, s, ev.content), s, this.channel.secs());
        if (!body || !body.done) return null;
        if (!body.done.some(([d, m]) => d === k.claim.d && m === mine)) return { lost: body.done.length ? 'seat-taken' : 'gone' };
        return k.start ? null : { n: 0, t: null, joined: true };
      } });
    }
    if (!k.start) {
      if (k.role !== 'host') return want;
      const L = await linkKeys(bytesOf(k.inv.k, 16));
      const mine = this.seatKeysOf(k);
      want.push({ id, topic: L.claim.topic, tags: true, authors: [L.s], take: async (ev) => { const c = await readClaim(L, mine, ev, { open: 1, contact: k.con && k.con.S }); return c ? { n: 0, t: null, ...(c.no ? { declined: true } : { joined: true }) } : null; } });
      return want;
    }
    if (!over && k.re && !k.re.off && k.start.s.length === 2 && k.re.until > this.channel.secs()) {
      const L = await linkKeys(bytesOf(k.re.k, 16));
      const mine = this.seatKeysOf(k.re);
      want.push({ id, topic: L.claim.topic, tags: true, authors: [L.s], take: async (ev) => ((await readClaim(L, mine, ev, { open: 1 })) ? { claimed: true } : null) });
    }
    const secret = Hub.tableSecret(k, this.seatKeysOf(k), l);
    if (!secret) return want;
    const { record, author } = await tableKeys(secret.key);
    const steps = (l.m && l.m.steps) || 0;
    want.push({ id, topic: record.topic, authors: secret.others.map(author), take: async (ev, s) => { const p = await openFrom(record, s, ev.content); return p && p.v === 1 && Array.isArray(p.l) && p.l.length <= 4096 ? hintOf(p, steps, k, l, over) : p && p.v === 0 && !over ? hintOf({ l: [], bye: 1 }, steps, k, l, over) : null; } });
    return want;
  }

  take(w, ev, hint) {
    if (!hint || this.open.has(w.id)) return false;
    const k = this.get('k', w.id);
    if (hint.lost) return !!k && !k.lost && this.set('k', w.id, { ...k, lost: hint.lost });
    const l = this.get('l', w.id) || { v: 1, dev: this.device, blank: (!!k && !!k.start) || undefined };
    if (hint.claimed) return !l.claimed && this.set('l', w.id, { ...l, claimed: { at: ev.created_at * 1000 } });
    const old = l.hint;
    if (old ? !newer(old, hint) : hint.idle) return false;
    return this.set('l', w.id, { ...l, hint: { ...hint, at: ev.created_at * 1000 } });
  }

  async watch() {
    const turn = this.watching = (this.watching || 0) + 1;
    const want = await this.targets();
    if (turn !== this.watching) return;
    for (const id of this.watched || []) this.channel.unfollow(id);
    const name = (w) => `${w.id}|w|${w.topic}`;
    this.watched = want.map(name);
    for (const w of want) this.channel.follow(name(w), { kind: RECORD_KIND, topic: w.topic, tags: w.tags, authors: w.authors, onEvent: async (ev, s) => { if (this.take(w, ev, await w.take(ev, s))) this.tell('tables', { id: w.id }); } });
  }

  async news() {
    const want = await this.targets();
    if (!want.length) return true;
    const got = await this.channel.ask(ask(RECORD_KIND, want));
    if (!got) return false;
    let any = false;
    for (const w of want) {
      for (const ev of got) {
        if (tagOf(ev, 'x') !== w.topic || (!w.tags && tagOf(ev, 'd') !== w.topic)) continue;
        const from = w.authors.find((x) => hexOf(x) === ev.pubkey);
        if (from && this.take(w, ev, await w.take(ev, from))) any = true;
      }
    }
    if (any) this.tell('tables', {});
    return true;
  }

  close() { this.closed = true; this.env.cancel(this.timer); for (const t of [...this.open.values()]) t.close(); this.channel.close(); }
}

const seatOf = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
const newer = (old, hint) => {
  if (hint.joined || hint.declined) return !old.joined && !(old.declined && hint.declined);
  if (!!old.again !== !!hint.again) return true;
  if (!!old.left !== !!hint.left) return hint.n >= old.n;
  return hint.n > old.n || (hint.n === old.n && seatOf(old.t) === null && (seatOf(hint.t) !== null || (!!hint.opening && !old.opening)));
};

const hintOf = (p, steps, k, l, over) => {
  const longer = p.l.length > steps;
  const { turn } = l.m || {};
  if (!over && !longer) {
    const left = p.bye === 1 && k.start.s.length === 2;
    const t = p.l.length === steps ? seatOf(p.t) : null;
    const opening = p.l.length === steps && t === null && Array.isArray(p.r) && p.r.length > 0 && (k.me || []).includes(k.start.by);
    if (seatOf(turn) === null && (t !== null || opening)) return { n: steps, t, opening: opening || undefined, left: left || undefined };
    return left || (l.hint && l.hint.left) || (l.m && l.m.left) ? { n: steps, t: seatOf(turn), left: left || undefined } : null;
  }
  const said = ((l.t && l.t.p && l.t.p.w) || []).filter((x) => x[0] === 'no').map((x) => x[4]);
  const again = over && Array.isArray(p.w) && p.w.some((x) => Array.isArray(x) && x[0] === 'again' && !said.includes(`again|${x[3]}`));
  return { n: p.l.length, t: Number.isInteger(p.t) ? p.t : null, left: (!over && p.bye === 1 && k.start.s.length === 2) || undefined, given: lostSeat(p.l, k.me) || undefined, again: again || undefined, idle: (!longer && !again) || undefined };
};

const lostSeat = (entries, mine) => { const e = entries[entries.length - 1]; return !!e && e.k === 'seat' && Array.isArray(mine) && mine.includes(e.z); };

Hub.tableSecret = (k, me, l) => {
  const now = (l && l.now) || k.now || k.start.s;
  if (k.key) {
    const at = Math.max(-1, ...Object.keys(k.keys || {}).map(Number));
    const key = at < 0 ? k.key : k.keys[at];
    return { name: key, key: bytesOf(key, 32), others: now.filter((x) => x && x.s && x.s !== me.s).map((x) => x.s) };
  }
  const root = new Ledger(k.start, { id: k.start.g, v: k.start.v, oldest: 1, max: k.start.m, seats: [2, 4], options: () => null }).root.h;
  const other = now.find((x) => x.s !== me.s);
  const key = other && shared(me.ek, other.e, infoFor(root, now[0], now[1]));
  return key ? { name: `${now[0].s}${now[1].s}`, key, others: [other.s] } : null;
};

export class PlayTable extends Events {
  constructor(hub, rules, k, seat) {
    super();
    Object.assign(this, { hub, rules, k, seat, id: k.id });
    const kept = hub.get('l', k.id);
    this.lone = !kept && !!k.start;
    this.l = kept || {};
    if (this.l.dev !== hub.device) this.l = { ...this.l, dev: hub.device, al: undefined };
    this.core = null;
    this.closed = false;
    this.holding = false;
    this.guests = [];
    this.found = [];
    this.linkState = hub.channel.state === 'on' ? 'on' : 'connecting';
    this.offState = hub.channel.onState((s) => { const same = s === this.linkState; this.linkState = s; if (!this.core || same) this.tell('link', { link: s, unsent: this.unsent }); });
  }

  save() { return !this.holding || this.hub.set('l', this.id, { v: 1, ...this.l, dev: this.hub.device }); }
  saveKeys() { return !this.closed && this.hub.set('k', this.id, this.k); }

  async begin() {
    this.holding = await this.hub.locks.hold(this.id, false, () => this.stolen());
    if (this.closed) return;
    this.hub.channel.open();
    if (this.k.start) this.build();
    else if (this.k.role === 'host') await this.wait();
    if (this.k.role === 'guest' && !this.k.sat) await this.follow();
    if (this.k.go) this.sendGo();
    if (this.k.start && this.k.re) await this.listenAgain();
    if (this.phase === 'lobby' && this.k.role === 'host' && this.k.from && !this.quiet) this.hub.load(this.rules, this.k.from, { quiet: true }).then((t) => this.hub.leave(t, 20000), () => {});
    if (!this.holding) await this.stolen();
  }

  letGo() {
    if (this.closed || !this.holding || !(this.held || this.k.thenBy !== undefined)) { this.close(); return; }
    this.quiet = true;
    this.hub.leave(this, this.k.thenBy === undefined ? 1000 : 20000);
    if (this.core) this.core.show_(false);
  }

  wake() {
    this.quiet = false;
    this.leaving = 0;
    if (this.core) { this.core.show_(this.hub.visible); if (this.holding) this.core.takeSeat(); }
  }

  async stolen() {
    this.holding = false;
    if (this.core) this.core.acting = false;
    if (this.quiet) { this.close(); return; }
    if (this.closed || (await this.here(false)) || this.closed || this.holding) return;
    if (this.core) this.core.lostTab(); else this.tell('problem', { code: 'other-tab', n: 0 });
  }

  async here(steal = true) {
    if (!this.holding) {
      if (!(await this.hub.locks.hold(this.id, steal, () => this.stolen())) || this.closed) return false;
      this.holding = true;
      this.k = this.hub.get('k', this.id) || this.k;
      this.l = this.hub.get('l', this.id) || this.l;
      if (this.core) { const old = this.core; const line = this.line; this.core = null; line.close(); old.close(); }
      if (this.k.start) { this.build(); this.tell('sync', { state: this.state, log: this.log, from: 0, why: 'caught-up' }); if (this.k.re) await this.listenAgain(); }
      else if (!this.link_) await this.wait();
    }
    if (this.core) this.core.takeSeat();
    this.tell('seats', { seats: this.seats });
    return true;
  }

  build() {
    const { hub } = this;
    let saved = this.l.t || null;
    if (!saved && this.l.op) saved = { v: 1, p: { l: [this.l.op.x], o: this.l.op, e: [], r: [], w: [] }, at: this.k.at, moved: this.k.at, unsent: this.k.role === 'host' };
    if (!saved && (this.l.blank || this.lone)) saved = { v: 1 };
    const core = new Table({
      start: this.k.start, rules: this.rules, mine: [{ keys: this.seat.keys, chain: this.seat.chain }], saved, env: hub.env, device: b64u(sha256(`${hub.device}|${this.id}`)).slice(0, 12), times: hub.times,
      save: (t, meta) => {
        const now = this.core && this.core.top.given.length ? this.core.top.seats.map((x) => ({ s: x.s, e: x.e })) : this.l.now;
        const next = { ...this.l, t, m: meta, blank: undefined, hint: undefined, opDue: undefined, now };
        if (this.holding && !hub.set('l', this.id, { v: 1, ...next, dev: hub.device })) return false;
        this.l = next;
        return true;
      },
      port: { publish: () => this.line.publish(), live: (m) => { this.line.say(m); }, reread: () => this.line.reread() }
    });
    this.core = core;
    for (const type of CORE_EVENTS) core.on(type, (d) => this.pass(type, d));
    core.on('over', (d) => this.finished(d));
    core.on('sent', (d) => { if (hub.alerts) hub.alerts.sent(this, d.n, d.wish); });
    core.on('got', (d) => { if (hub.alerts) hub.alerts.got(this, d.seat, d.n); });
    core.visible = hub.visible && !this.quiet;
    this.line = new Line({ table: core, channel: hub.channel, env: hub.env, secretFor: () => this.secret(), farewells: () => this.farewells(), onGone: () => {}, stays: () => !!hub.get('k', this.id), extra: hub.alerts ? () => hub.alerts.extra(this) : null, onExtra: hub.alerts ? (s, x) => hub.alerts.take(this, s, x) : null });
    if (this.holding && !this.quiet) core.takeSeat();
    this.line.start();
    if (hub.alerts) hub.alerts.seated(this);
    if (this.k.next) this.tryAgain();
  }

  secret() {
    const top = this.core.top;
    if (this.k.now && !this.core.has) {
      const others = this.k.now.filter((x) => x && x.s !== this.seat.keys.s);
      const authors = others.map((x) => x.s).concat(this.seat.keys.s);
      if (top.seats.length > 2) return this.k.key ? { name: this.k.key, key: bytesOf(this.k.key, 32), authors } : null;
      const [a, b] = this.k.now;
      return { name: `${a.s}${b.s}`, key: shared(this.seat.keys.ek, others[0].e, infoFor(this.core.led.root.h, a, b)), authors };
    }
    if (this.k.key || top.seats.length > 2) {
      const last = top.given.length ? top.given[top.given.length - 1] : null;
      if (last && (!this.k.keys || !this.k.keys[last.at])) this.newKey(last);
      const key = last ? this.k.keys && this.k.keys[last.at] : this.k.key;
      return key ? { name: key, key: bytesOf(key, 32) } : null;
    }
    const [a, b] = top.seats;
    const other = a.s === this.seat.keys.s ? b : a;
    const key = shared(this.seat.keys.ek, other.e, infoFor(this.core.led.root.h, a, b));
    return key ? { name: `${a.s}${b.s}`, key } : null;
  }

  farewells() {
    const { core, k } = this;
    const told = this.l.told || [];
    const out = [];
    core.top.given.forEach((g, i, all) => {
      const w = core.log_[g.at];
      if (!w || told.includes(w.h) || !core.keys.has(w.up.seats[g.by].s)) return;
      const [a, b] = w.up.seats;
      const before = i ? k.keys && k.keys[all[i - 1].at] : k.key;
      const key = w.up.seats.length > 2 ? before && bytesOf(before, 32) : shared(this.seat.keys.ek, w.up.seats[g.seat].e, infoFor(core.led.root.h, a, b));
      if (key) out.push({ key, n: g.at, done: () => { const now = core.top.given.map((x) => core.log_[x.at] && core.log_[x.at].h); this.l = { ...this.l, told: (this.l.told || []).filter((h) => now.includes(h)).concat(w.h) }; this.save(); } });
    });
    return out;
  }

  newKey(given) {
    let w = this.core.tip;
    while (w && w.n > given.at) w = w.up;
    const box = w && w.entry && w.entry.b && w.entry.b[this.mine[0]];
    if (!box || this.unsealing === box) return;
    this.unsealing = box;
    openTo(this.seat.keys.ek, this.seat.keys.e, `key|${this.id}|${given.seat}`, box).then((x) => {
      if (!x || !bytesOf(x.k, 32)) return;
      this.k.keys = { ...(this.k.keys || {}), [given.at]: x.k };
      this.saveKeys();
      this.line.listen();
    });
  }

  pass(type, detail) {
    if (type === 'problem' && detail.code === 'found') { this.tell('sync', { state: this.state, log: this.log, from: 0, why: 'caught-up' }); return; }
    if (type === 'move' || type === 'sync') { this.settled(); this.recount(); }
    if (type === 'seats' && this.k.re && !this.k.re.gone && !this.core.seats[this.k.re.z].here) { this.k = { ...this.k, re: { ...this.k.re, gone: true } }; this.saveKeys(); }
    if (['move', 'sync', 'seats'].includes(type) && this.rejoined) this.closeAgain();
    if (this.heldClaim && ['move', 'sync', 'seats'].includes(type)) this.hub.env.later(0, () => { if (!this.closed) this.giveHeld(); });
    if (type === 'offer' && detail.declined && detail.kind === 'again' && this.size > 2) { const next = this.k.then && this.hub.open.get(this.k.then); if (next) next.heardNo(detail.by, this.seats[detail.by].name); return; }
    this.tell(type, type === 'seats' ? { seats: this.seats } : detail);
    if (type === 'offer' && detail.kind === 'again') { this.tryAgain(); this.betterAgain(); }
    this.hub.tell('tables', { id: this.id });
  }

  heardNo(seat, name) {
    const noes = this.k.noes || [];
    if (this.phase !== 'lobby' || noes.some(([s]) => s === seat)) return;
    this.k = { ...this.k, noes: noes.concat([[seat, name]]) };
    this.saveKeys();
    this.tell('seats', { seats: this.seats });
    this.tell('offer', { kind: 'again', declined: true, on: true, name });
  }
  get refusals() { return (this.k.noes || []).map(([, name]) => name); }
  get unanswered() {
    const came = this.guests.map((g) => g.seats[0].n);
    return (this.k.asked || []).filter(([seat]) => !(this.k.noes || []).some(([s]) => s === seat)).map(([, name]) => name).filter((name) => { const i = came.indexOf(name); if (i >= 0) came.splice(i, 1); return i < 0; });
  }

  recount() {
    const kept = this.hub.get('r', this.id);
    if (!kept) return;
    const r = this.result;
    if (!r) this.hub.drop('r', this.id);
    else if (kept.winner !== r.winner || kept.reason !== r.reason) this.hub.set('r', this.id, { ...kept, winner: r.winner, reason: r.reason, steps: this.core.log.length });
  }

  settled() {
    if (this.k.sat || !this.core) return;
    const heard = this.core.led.signs(this.core.log_).some((x) => x.key !== this.seat.keys.s) && (this.k.role === 'host' || !this.core.led.openedBy(this.core.log_) || this.core.log_.length > 2);
    if (!heard) return;
    this.k.sat = true;
    this.saveKeys();
  }

  finished(detail) {
    const r = this.givenAway ? null : this.core.result;
    if (!this.hub.get('r', this.id) && r) this.hub.set('r', this.id, { g: this.k.g, at: this.hub.env.now(), names: this.k.start.s.map((x) => x.n), mine: this.mine, winner: r.winner, reason: r.reason, steps: this.core.log.length });
    this.tell('over', { result: detail.result || r });
    this.hub.tidy();
    this.hub.tell('tables', { id: this.id });
  }

  get phase() { return this.k.lost ? 'lost' : this.core ? (this.core.over ? 'over' : 'playing') : (this.k.role === 'host' ? this.k.plan.length : this.k.lobby && !this.k.lobby.seat ? this.k.lobby.size : 2) > 2 ? 'lobby' : 'waiting'; }
  get terms() { return this.k.start || this.k.a || (this.k.lobby && this.k.lobby.a) || null; }
  get version() { return this.terms ? this.terms.v : 0; }
  get options() { return this.terms ? this.rules.options(this.terms.o) : null; }
  get size() { return this.k.start ? this.k.start.s.length : this.k.plan ? this.k.plan.length : this.k.lobby ? this.k.lobby.size : 2; }
  get opening() { let w = this.core && this.core.top; while (w && !w.opening) w = w.up; return w ? w.opening : null; }
  stateAt(n) { const { log_, top } = this.core; return n < log_.length - 1 ? log_[n + 1].up.state : top.state; }
  markAt(n) { const w = this.core && this.core.log_[n]; return w ? w.h : ''; }
  get clock() {
    if (!this.core || this.core.over || !this.core.top.state || this.core.since === null) return null;
    const w = this.core.top;
    if (this.core.few || !w.here[this.core.turn]) return null;
    const thrown = !this.core.led.need(w) || this.core.opened(w, this.core.turn);
    return { limit: this.core.limit - (thrown ? 0 : this.core.T.open), since: this.core.since };
  }
  get mine() { return this.core ? this.core.mine : this.k.me; }
  get waitsFor() { return this.core ? this.core.waitsFor : []; }
  get standing() { return this.core ? this.core.standing : []; }
  get few() { return !!this.core && this.core.few; }
  get quit() { return !!this.core && this.core.quit; }
  get left() { return !!this.core && this.core.left; }
  get reopened() { const { re } = this.k; return this.core && !this.core.over && re && !re.off && re.until > this.hub.channel.secs() ? { seat: re.z, url: inviteLink(this.hub.origin, this.k.g, this.token), until: re.until * 1000 } : null; }
  get link() { return this.core ? this.core.link : this.linkState; }
  get invited() { const c = this.k.con && !this.k.start ? this.hub.contactOf(this.k.con.fp) : null; return (c && c.name) || ''; }
  get nameless() { return !!this.core && this.k.start.s.length === 2 && this.seats.some((x) => x.kind === 'friend' && !x.name && x.given === undefined); }
  nameFriend(name) {
    const nick = cleanName(name);
    if (!nick) return false;
    this.k = { ...this.k, nick };
    if (!this.saveKeys()) return false;
    this.tell('seats', { seats: this.seats });
    this.hub.tell('tables', { id: this.id });
    return true;
  }
  get cut() { const { cut, down } = this.hub.channel; return !cut ? '' : down ? 'offline' : 'lost'; }
  get due() { return this.core ? this.core.version > this.core.sentVersion : this.unsent; }
  get unsent() { return this.core ? this.core.unsent : !!this.l.opDue; }
  get held() { return !!this.k.go || (this.core ? this.core.held : !!this.l.opDue); }
  get result() { return this.k.lost ? { winner: null, reason: this.k.lost } : this.core ? this.core.result : null; }
  get dice() { return this.core ? this.core.dice : null; }
  get elsewhere() { return this.core ? this.core.elsewhere : this.holding ? null : 'tab'; }
  get fault() { return this.core ? this.core.fault : null; }
  get inviter() { return this.k.re ? this.hub.seatKeysOf(this.k.re) : this.seat.keys; }
  get token() { const inv = this.k.re || this.k.inv; return inv ? makeToken(bytesOf(inv.k, 16), this.inviter.s) : null; }
  get score() { return this.k.sc || null; }
  get quietFor() { return this.core ? this.core.quietFor : 0; }
  get givenAway() { return !!this.core && this.core.has && !this.core.mine.length; }
  get missing() { return !!this.core && !this.core.has; }

  first() {
    const a = this.k.a;
    if (this.first_ !== undefined || !a) return this.first_ || null;
    this.first_ = a.f >= 0 && !this.rules.opening && this.k.plan.length === 2 ? this.rules.start({ v: a.v, options: this.rules.options(a.o), seats: 2, first: a.f }) : null;
    return this.first_;
  }

  waiting() {
    let state = this.first();
    const move = state && this.l.op && this.rules.read(state, this.l.op.x, []);
    if (move) state = this.rules.play(state, move, []);
    return state;
  }

  get state() { return this.core ? this.core.state : this.k.role === 'host' ? this.waiting() : null; }
  get turn() { if (this.core) return this.core.turn; const s = this.state; return s ? this.rules.turn(s) : -1; }
  get myTurn() { return this.k.lost ? false : this.core ? this.core.myTurn && this.core.acting && this.core.has : this.holding && this.k.role === 'host' && !this.l.op && this.k.me.includes(this.turn); }

  get log() {
    if (this.core) return this.core.log;
    if (!this.l.op || this.k.role !== 'host') return [];
    return [{ n: 1, kind: 'move', seat: this.k.me[0], by: this.k.me[0], text: this.l.op.x, move: this.rules.read(this.first(), this.l.op.x, []) }];
  }

  get seats() {
    if (this.core) {
      return this.core.seats.map(({ key, ...x }) => {
        const con = this.k.con && x.kind === 'friend' && x.given === undefined && (this.size === 2 || x.seat === this.k.start.by) ? this.k.con : null;
        const who = con && con.sure ? this.hub.contactOf(con.fp) : null;
        return { ...x, name: (who && who.name) || x.name || (x.kind === 'friend' && x.given === undefined && this.k.nick) || '', verified: !!(con && con.sure), ...(con ? { contact: con.fp } : {}) };
      });
    }
    if (this.k.lobby && !this.k.lobby.seat) {
      const { a, n, size, who } = this.k.lobby;
      const own = seatMark(this.seat.keys.s);
      const more = who ? who.g.filter(([, m]) => m !== own).map(([name]) => ({ name, kind: 'friend' })).concat(Array.from({ length: who.c }, () => ({ name: '', kind: 'computer' }))) : [];
      const rest = [{ name: this.k.n, kind: 'me' }].concat(more);
      let at = 0;
      return Array.from({ length: size }, (_, seat) => { const x = seat === a.by ? { name: n, kind: 'friend' } : rest[at++] || { name: '', kind: 'open' }; return { seat, ...x, here: x.kind === 'me', away: false, verified: false, unsure: seat !== a.by }; });
    }
    const plan = this.k.plan || Array.from({ length: this.k.lobby ? this.k.lobby.size : 2 }, () => ({ kind: 'open' }));
    let g = 0;
    return plan.map((p, seat) => {
      if (p.kind === 'me') return { seat, name: this.k.n, kind: 'me', here: true, away: false, verified: false };
      if (p.kind === 'computer') return { seat, name: '', kind: 'computer', here: true, away: false, verified: false };
      const guest = p.kind === 'open' ? this.guests[g++] : null;
      return { seat, name: guest ? guest.seats[0].n : '', kind: guest ? 'friend' : 'open', here: false, away: false, verified: false };
    });
  }

  async wait() {
    const inv = this.k.inv;
    this.link_ = await linkKeys(bytesOf(inv.k, 16));
    const { channel, env } = this.hub;
    const secs = Math.floor(env.now() / 1000);
    this.late = inv.until <= secs;
    channel.follow(`${this.id}|c`, { kind: RECORD_KIND, topic: this.link_.claim.topic, authors: [this.link_.s], tags: true, most: MOST_CLAIMS, onEvent: (ev) => { this.found.push(ev); if (this.heardAll) this.sort(); }, onCaught: () => { this.heardAll = true; this.sort(); } });
    if (this.late) return;
    this.there = false;
    channel.follow(`${this.id}|i`, { kind: RECORD_KIND, topic: this.link_.invite.topic, authors: [this.seat.keys.s], onEvent: (ev) => { this.there = true; this.invAt = Math.max(this.invAt || 0, ev.created_at); }, onCaught: () => { if (!this.there || this.l.opDue) this.offerInvite(); } });
  }

  who() { return { g: this.guests.map((c) => [c.seats[0].n, seatMark(c.seats[0].s)]), c: this.k.plan.filter((x) => x.kind === 'computer').length }; }

  async whoFor(keys) {
    const who = this.who();
    this.toldWho = JSON.stringify(who);
    const out = {};
    for (const c of this.guests.slice()) out[c.d] = await sealTo(c.seats[0].e, `who|${keys.invite.topic}`, who);
    return out;
  }

  inviteBody() {
    const { k } = this;
    const inv = k.re || k.inv;
    const pub = this.seat.pub;
    const body = { v: 1, until: inv.until, n: k.n || '', h: pub };
    if (k.con && k.con.S && !k.re) body.ch = hostMark(k.con.S, pub.s);
    if (k.re) { const { id, g, v, m, w, o, f, by, s } = k.start; const me = this.inviter; return { ...body, h: { s: me.s, e: me.e }, t: 'seat', open: 1, size: s.length, a: { id, g, v, m, w, o, f, by } }; }
    body.t = 'new';
    body.a = k.a;
    body.size = k.plan.length;
    body.open = Math.min(3, k.plan.filter((x) => x.kind === 'open').length);
    if (this.l.op) body.op = this.l.op;
    const al = this.hub.alerts ? this.hub.alerts.guestToken(this) : '';
    if (al) body.al = al;
    return body;
  }

  async post(keys, body, until, me = this.inviter, tries = 24) {
    const { channel } = this.hub;
    const at = Math.max(channel.secs(), (this.invAt || 0) + 1);
    const ev = await inviteEvent(keys, me, body, at, Math.max(until, at + 60));
    if (!ev) return false;
    this.invAt = at;
    const r = await channel.deliver(ev);
    if (r.reason === 'newer' && tries) { this.invAt = at + 60; return this.post(keys, body, until, me, tries - 1); }
    if (r.reason === 'clock' && tries) { this.invAt = 0; return this.post(keys, body, until, me, tries - 1); }
    return r.ok;
  }

  offerInvite() {
    if (this.posting) { this.repost = true; return this.posting; }
    const op = this.l.op;
    const keys = this.k.re ? this.reLink : this.link_;
    const send = async () => { const body = this.inviteBody(); if (!this.k.re && this.k.plan.length > 2) body.who = await this.whoFor(keys); return this.post(keys, body, (this.k.re || this.k.inv).until); };
    this.posting = send().then((ok) => {
      this.posting = null;
      this.there = ok;
      if (ok && op && this.l.opDue) { this.l = { ...this.l, opDue: undefined }; this.save(); }
      this.tell('link', { link: this.link, unsent: this.unsent });
      if (this.repost) { this.repost = false; return this.offerInvite(); }
      return ok;
    }, () => { this.posting = null; return false; });
    return this.posting;
  }

  async sort() {
    if (this.sorting || this.closed) { this.resort = true; return; }
    this.sorting = true;
    const re = !!this.k.re;
    const events = this.found.splice(0).sort((a, b) => a.created_at - b.created_at || (a.id < b.id ? -1 : 1));
    const claims = await Promise.all(events.map((ev) => readClaim(re ? this.reLink : this.link_, this.inviter, ev, { open: 1, contact: !re && this.k.con && this.k.con.S })));
    events.forEach((ev, i) => {
      const gone = claims[i] || re || this.k.start ? -1 : this.guests.findIndex((g) => g.d === tagOf(ev, 'd') && ev.created_at >= g.at);
      if (gone >= 0) { this.guests.splice(gone, 1); this.tell('seats', { seats: this.seats }); }
    });
    const open = re ? 1 : this.k.plan.filter((x) => x.kind === 'open').length;
    for (const c of claims.filter(Boolean).sort((a, b) => !!b.sure - !!a.sure)) {
      if (this.closed || (!re && this.k.start) || (re && !this.k.re)) break;
      if (!c.no && c.at > (re ? this.k.re : this.k.inv).until + 60) continue;
      if (c.no) { this.tell('problem', { code: 'declined', n: 0 }); continue; }
      if (c.seats.some((x) => x.s === this.seat.keys.s)) continue;
      if (re) { await this.replace(c); break; }
      if (this.guests.some((g) => g.d === c.d || g.seats[0].s === c.seats[0].s) || this.guests.length >= open) continue;
      this.guests.push(c);
      if (this.k.plan.length === 2) { await this.seatTwo(c); break; }
      this.tell('seats', { seats: this.seats });
    }
    if (!re && !this.k.start && !this.closed && !this.late && this.k.plan.length > 2 && (this.guests.length || this.toldWho) && JSON.stringify(this.who()) !== this.toldWho) this.offerInvite();
    this.sorting = false;
    if (this.resort) { this.resort = false; this.sort(); return; }
    if (this.late && !this.k.start && !this.guests.length && !this.expired && !this.closed) { this.expired = true; this.tell('problem', { code: 'expired', n: 0 }); }
  }

  async seatTwo(c) {
    const a = this.k.a;
    const start = cleanStart({ ...a, s: [0, 1].map((i) => (i === a.by ? { n: this.k.n, g: 0, ...this.seat.pub } : { ...c.seats[0], g: 1 })) });
    if (!start) return;
    const k = { ...this.k, start, sat: true };
    if (k.con) k.con = { ...k.con, sure: c.sure };
    if (this.holding && !this.hub.set('k', this.id, k)) { this.tell('problem', { code: 'full', n: 0 }); return; }
    this.k = k;
    if (c.al && this.hub.alerts) this.hub.alerts.hold(this, c.seats[0].s, c.al);
    this.build();
    this.tell('seats', { seats: this.seats });
    this.tell('sync', { state: this.state, log: this.log, from: this.log.length, why: 'joined' });
    this.hub.tell('tables', { id: this.id });
    await this.shut(this.link_, [c], this.k.inv.until);
  }

  async shut(keys, taken, until, boxes, me = this.inviter, more = {}) {
    const done = taken.map((c) => [c.d, seatMark(c.seats[0].s)]);
    this.hub.channel.unfollow(`${this.id}|c`);
    this.hub.channel.unfollow(`${this.id}|i`);
    if (this.posting) await this.posting;
    return this.post(keys, boxes ? { v: 1, done, boxes, ...more } : { v: 1, done }, Math.max(until, this.hub.channel.secs() + INVITE_DAYS * DAY), me);
  }

  async start() {
    const { k } = this;
    if (this.core || k.role !== 'host' || k.plan.length < 3 || !this.guests.length) throw fault('seats');
    const key = random(32);
    let g = 0;
    const taken = [];
    const s = k.plan.map((p, i) => {
      if (p.kind === 'me') return { n: k.n, g: 0, ...this.seat.pub };
      const c = p.kind === 'open' ? this.guests[g] : null;
      if (!c) return { n: '', g: -1 };
      g++;
      taken.push([c, i]);
      return { ...c.seats[0], g };
    });
    const start = cleanStart({ ...k.a, s });
    if (!start) throw fault('seats');
    const next = { ...k, start, key: b64u(key), sat: true, go: taken.map(([c, z]) => [c.d, z]) };
    if (!this.hub.set('k', this.id, next)) throw fault('full');
    this.k = next;
    this.build();
    this.tell('seats', { seats: this.seats });
    this.tell('sync', { state: this.state, log: this.log, from: 0, why: 'joined' });
    this.hub.tell('tables', { id: this.id });
    await this.sendGo();
  }

  async sendGo() {
    const { k, hub } = this;
    if (!k.go || this.going || this.closed) return;
    this.going = true;
    let ok = false;
    try {
      const link = this.link_ || await linkKeys(bytesOf(k.inv.k, 16));
      const boxes = {};
      for (const [d, z] of k.go) boxes[d] = await sealTo(k.start.s[z].e, `go|${link.invite.topic}`, { k: k.key, start: k.start, z });
      ok = await this.shut(link, k.go.map(([d, z]) => ({ d, seats: [k.start.s[z]] })), k.inv.until, boxes, this.seat.keys, { n: k.n || '', size: k.start.s.length });
    } catch (_) { ok = false; }
    this.going = false;
    if (this.closed) return;
    if (!ok) { hub.env.later(3000, () => this.sendGo()); return; }
    this.k = { ...this.k, go: undefined };
    this.saveKeys();
  }

  async follow() {
    const t = readToken(this.k.claim.u);
    const L = await linkKeys(t.link);
    const { channel } = this.hub;
    const look = async (ev) => {
      const body = cleanInvite(await openFrom(L.invite, t.s, ev.content), t.s, channel.secs());
      if (!body || this.closed || this.k.sat || this.k.lost) return;
      if (!body.done) { if (body.op && this.core && !this.l.op) this.takeOpening(body.op); this.askedFor = true; await this.meet(body.who, L); return; }
      this.askedFor = false;
      if (!body.done.some(([d, m]) => d === this.k.claim.d && m === seatMark(this.seat.keys.s))) { this.lose(body.done.length ? 'seat-taken' : 'gone'); return; }
      if (this.k.lobby && !this.core) {
        const x = readSeat(body.boxes && await openTo(this.seat.keys.ek, this.seat.keys.e, `go|${L.invite.topic}`, body.boxes[this.k.claim.d]), this.k.lobby, this.seat.pub);
        if (!x || this.closed) return;
        this.k = { ...this.k, start: x.start, me: [x.z], sat: true, now: x.now, ...(x.key ? { key: x.key } : {}), ...(x.now && x.key ? { keys: { [x.at]: x.key } } : {}) };
        if (x.now) this.l = { ...this.l, blank: true };
        this.save();
        this.saveKeys();
        this.build();
        this.tell('sync', { state: this.state, log: this.log, from: 0, why: x.now ? 'caught-up' : 'joined' });
      } else { this.k.sat = true; this.saveKeys(); }
      channel.unfollow(`${this.id}|f`);
      this.tell('seats', { seats: this.seats });
    };
    channel.follow(`${this.id}|f`, { kind: RECORD_KIND, topic: L.invite.topic, authors: [t.s], onEvent: (ev) => { this.looking = (this.looking || Promise.resolve()).then(() => look(ev)); }, onCaught: () => this.stillThere(L) });
  }

  async meet(boxes, L) {
    const box = boxes && this.k.lobby && boxes[this.k.claim.d];
    const who = box ? cleanWho(await openTo(this.seat.keys.ek, this.seat.keys.e, `who|${L.invite.topic}`, box), this.k.lobby.size) : null;
    if (!who || this.closed || this.core || this.k.lost || canonical(who) === canonical(this.k.lobby.who || null)) return;
    this.k = { ...this.k, lobby: { ...this.k.lobby, who } };
    this.saveKeys();
    this.tell('seats', { seats: this.seats });
  }

  takeOpening(op) {
    if (!this.core.led.setOpen(op) || this.core.log_.length > 1) return;
    this.l.op = op;
    this.core.during(() => { this.core.hold([op.x]); this.core.review(); this.core.settleUp(); });
  }

  async stillThere(L) {
    if (this.k.sat || this.k.lost || this.closed) return;
    await this.looking;
    const { channel } = this.hub;
    const got = await channel.ask([{ kinds: [L.claim.kind], '#x': [L.claim.topic], '#d': [this.k.claim.d], authors: [hexOf(L.s)], limit: 1 }]);
    if (!got || this.closed || this.k.sat || !this.askedFor) return;
    const there = got.find((e) => tagOf(e, 'd') === this.k.claim.d);
    if (there && (there.id === this.k.claim.ev || there.created_at > channel.secs() + 600)) return;
    const now = await this.hub.peek(this.k.claim.u);
    if (now.status !== 'found' && now.status !== 'answered') return;
    if (!now.invite) return;
    const at = Math.max(channel.secs(), there ? there.created_at + 1 : 0);
    const ev = await makeClaim(L, now.invite, { d: this.k.claim.d, seats: [{ seat: this.seat, name: this.k.n }], at, contact: this.k.con && this.k.con.S });
    if (!(await channel.deliver(ev)).ok || this.k.lost) return;
    this.k.claim = { ...this.k.claim, ev: ev.id };
    this.saveKeys();
  }

  lose(why) {
    this.k = { ...this.k, lost: why };
    this.saveKeys();
    this.hub.channel.unfollow(`${this.id}|f`);
    this.tell('problem', { code: why, n: 0 });
    this.tell('over', { result: this.result });
  }

  listenAgain() {
    const { re } = this.k;
    if (re.off) return this.closeAgain();
    if (!re.gone || !Number.isInteger(re.n)) { this.k = { ...this.k, re: { ...re, n: Number.isInteger(re.n) ? re.n : this.core.log_.length - 1, gone: true } }; this.saveKeys(); }
    return this.waitSeat();
  }

  get rejoined() {
    const { re } = this.k;
    if (!this.core || !re || re.off || !Number.isInteger(re.n)) return false;
    const { s } = this.core.top.seats[re.z];
    return (!!re.gone && this.core.seats[re.z].here) || this.core.led.signs(this.core.log_).some((x) => x.key === s && x.n > re.n);
  }

  async closeAgain() {
    const { re } = this.k;
    if (!re || this.shutting || this.closed) return;
    this.shutting = true;
    this.heldClaim = null;
    if (!re.off) { this.k = { ...this.k, re: { ...re, off: true } }; this.saveKeys(); this.tell('seats', { seats: this.seats }); }
    let ok = false;
    try { ok = await this.shut(await linkKeys(bytesOf(re.k, 16)), [], re.until, undefined, this.hub.seatKeysOf(re)); } catch (_) { ok = false; }
    this.shutting = false;
    if (this.closed || !this.k.re || this.k.re.k !== re.k) return;
    if (!ok) { this.hub.env.later(5000, () => this.closeAgain()); return; }
    this.k = { ...this.k, re: undefined };
    this.reLink = null;
    this.saveKeys();
  }

  async waitSeat() {
    if (this.l.claimed) { this.l = { ...this.l, claimed: { ...this.l.claimed, tried: true } }; this.save(); }
    this.reLink = await linkKeys(bytesOf(this.k.re.k, 16));
    this.heardAll = false;
    this.hub.channel.follow(`${this.id}|c`, { kind: RECORD_KIND, topic: this.reLink.claim.topic, authors: [this.reLink.s], tags: true, most: MOST_CLAIMS, onEvent: (ev) => { this.found.push(ev); if (this.heardAll) this.sort(); }, onCaught: () => { this.heardAll = true; this.sort(); } });
  }

  async invite(seat) {
    if (!this.core) {
      if (!this.k.inv || this.late) throw fault('expired');
      if (!this.there && !(await this.offerInvite())) throw fault('offline');
      return { url: inviteLink(this.hub.origin, this.k.g, this.token), until: this.k.inv.until * 1000 };
    }
    const z = seat === undefined ? this.core.top.seats.findIndex((x) => x.g >= 0 && !this.core.keys.has(x.s)) : seat;
    if (this.core.over || this.core.mine.includes(z) || !this.core.top.seats[z] || this.core.top.seats[z].g < 0) throw fault('seats');
    if (this.k.re && this.k.re.off) { await this.closeAgain(); if (this.k.re) throw fault('offline'); }
    if (!this.k.re || this.k.re.z !== z || this.k.re.until <= this.hub.channel.secs()) {
      this.k = { ...this.k, re: { k: b64u(random(16)), sec: b64u(random(32)), z, n: this.core.log_.length - 1, gone: !this.core.seats[z].here || undefined, until: this.hub.channel.secs() + INVITE_DAYS * DAY } };
      if (!this.saveKeys()) throw fault('full');
      this.lone = false;
      this.l = { ...this.l, claimed: undefined };
      this.save();
      this.invAt = 0;
      await this.waitSeat();
    } else if (!this.reLink) await this.waitSeat();
    if (!(await this.offerInvite())) throw fault('offline');
    return { url: inviteLink(this.hub.origin, this.k.g, this.token), until: this.k.re.until * 1000 };
  }

  get mayGive() { const w = this.core.top; return this.core.settled && (w.seats.length === 2 || (this.core.myTurn && !!this.k.re && !w.here[this.k.re.z])); }

  giveHeld() {
    if (this.rejoined) { this.closeAgain(); return; }
    if (!this.heldClaim || !this.k.re || this.k.re.off || this.core.over || !this.mayGive) return;
    const c = this.heldClaim;
    this.heldClaim = null;
    this.replace(c);
  }

  async replace(c) {
    if (this.k.re.off) return;
    if (this.rejoined) { this.closeAgain(); return; }
    if (!this.mayGive) { this.heldClaim = c; return; }
    const { z, until } = this.k.re;
    const who = { ...c.seats[0], g: this.core.freeGroup() };
    let boxes;
    let key = null;
    const seats = this.core.top.seats;
    if (seats.length > 2) {
      key = random(32);
      boxes = await Promise.all(seats.map((x, i) => (i === z ? sealTo(who.e, `key|${this.id}|${z}`, { k: b64u(key) }) : x.e ? sealTo(x.e, `key|${this.id}|${z}`, { k: b64u(key) }) : '')));
    }
    const at = this.core.giveSeat(z, who, boxes);
    if (!at) { if (seats.length > 2) this.heldClaim = c; else this.tell('problem', { code: 'seat', n: 0 }); return; }
    const link = this.reLink;
    const me = this.inviter;
    if (this.hub.alerts) this.hub.alerts.seated(this);
    this.k = { ...this.k, re: undefined, con: undefined };
    if (key) this.k.keys = { ...(this.k.keys || {}), [at]: b64u(key) };
    this.saveKeys();
    await this.line.listen();
    this.tell('seats', { seats: this.seats });
    const now = this.core.top.seats.map((x) => (x.s ? { s: x.s, e: x.e } : null));
    await this.shut(link, [c], until, { [c.d]: await sealTo(who.e, `go|${link.invite.topic}`, { start: this.k.start, z, now, ...(key ? { k: b64u(key), at } : {}) }) }, me);
  }

  async code() {
    if (!this.token) throw fault('seats');
    if (!this.there && !(await this.offerInvite())) throw fault('offline');
    const code = newCode();
    const r = await putCode(this.hub.channel, code, this.token);
    if (!r.ok) throw fault('offline');
    return { code, until: r.until * 1000 };
  }

  async inviteContact(bond) {
    if (this.core || !this.k.inv || this.k.plan.length !== 2 || this.late) throw fault('seats');
    if (!this.k.con || this.k.con.fp !== bond.fp) {
      const k = { ...this.k, con: { fp: bond.fp, S: await bond.secret(this.link_), sure: false } };
      if (!this.hub.set('k', this.id, k)) throw fault('full');
      this.k = k;
      this.there = false;
    }
    if (!this.there && !(await this.offerInvite())) throw fault('offline');
    return { game: this.k.g, token: this.token, url: inviteLink(this.hub.origin, this.k.g, this.token) };
  }

  play(move) {
    if (this.core) return this.core.play(move);
    if (!this.holding) return { ok: false, reason: 'elsewhere' };
    if (!this.myTurn) return { ok: false, reason: 'turn' };
    const state = this.first();
    if (this.rules.dice(state)) return { ok: false, reason: 'dice' };
    let x;
    try { x = this.rules.write(move); } catch (_) { return { ok: false, reason: 'illegal' }; }
    if (typeof x !== 'string' || !MOVE.test(x) || !this.rules.read(state, x, [])) return { ok: false, reason: 'illegal' };
    const p = this.seat.pub;
    const terms = termsOf({ ...this.k.a, s: p.s, e: p.e, c: p.c, n: this.k.n });
    const was = this.l;
    this.l = { ...this.l, op: { x, sig: signer.sign(words.open(terms, x), this.seat.keys.sk) }, opDue: true };
    if (!this.save()) { this.l = was; return { ok: false, reason: 'full' }; }
    this.tell('link', { link: this.link, unsent: true });
    if (this.link_) this.offerInvite();
    return { ok: true, entry: this.log[0] };
  }

  roll() { return this.core ? this.core.roll() : Promise.reject(fault('turn')); }
  say(text) { return this.core ? this.core.say(text) : false; }
  async resign() { return !!this.core && this.core.resign(); }
  async leave() { return !!this.core && this.core.leave(); }
  back() { if (this.core) this.core.back(); }
  end() { return !!this.core && this.core.end(); }
  async alerts(on) { const A = this.hub.alerts; return A ? (on ? A.enable(this) : A.disable(this)) : 'unsupported'; }
  async nudge() { return this.hub.alerts ? this.hub.alerts.nudge(this) : false; }
  async handOver(code) { return (await import('./move.js')).handOver(this, code); }

  offered(kind) { return this.core ? this.core.offered(kind, this.l.dead) : -1; }
  asked(kind) { return this.core ? this.core.asked(kind) && (this.size === 2 || kind !== 'again' || !!this.k.then) : false; }

  async offer(kind, accept = false) {
    if (!this.core) return false;
    if (kind !== 'again') return this.core.offer(kind);
    if (!this.core.top.end) return false;
    if (this.core.top.seats.length > 2) return this.againAll(accept);
    if (!this.k.next) {
      const secret = random(32);
      const seat = await newSeat(secret, this.rules.max);
      if (!this.k.next) { this.k = { ...this.k, next: { sec: b64u(secret), s: seat.pub.s, e: seat.pub.e, c: seat.pub.c } }; if (!this.saveKeys()) throw fault('full'); }
    }
    const { s, e, c } = this.k.next;
    const ok = this.core.offer('again', canonical({ s, e, c, v: this.rules.v }));
    if (ok) this.tryAgain();
    return ok;
  }

  async answer(kind, yes) {
    if (!this.core) return false;
    if (!yes) return this.core.decline(kind, this.l.dead);
    return this.offer(kind, true);
  }

  async againAll(accept) {
    if (this.k.then || this.againDone) return false;
    this.againDone = true;
    try {
      let table = null;
      let by = this.mine[0];
      while (!table) {
        const from = this.offered('again');
        if (from < 0) { table = await this.hostAgain(); break; }
        try { table = await this.joinAgain(from); by = from; } catch (e) { if (!this.deadOffer(from, e)) throw e; if (accept && e.code === 'answered' && this.offered('again') < 0) throw e.group && e.group.started ? Object.assign(fault('again-started'), { group: undefined }) : e; }
      }
      this.movedTo(table, by);
      this.tell('again', { table });
      this.hub.tell('tables', { id: this.id });
      return true;
    } finally { this.againDone = false; }
  }

  deadOffer(seat, e) {
    const x = this.core.wishes.get(`again|${seat}`);
    if (!x || !['gone', 'answered'].includes(e.code)) return false;
    this.l = { ...this.l, dead: (this.l.dead || []).concat(x.sig).slice(-8) };
    this.save();
    return true;
  }

  movedTo(table, by) {
    this.k = { ...this.k, then: table.id, thenBy: by };
    this.saveKeys();
    table.k = { ...table.k, from: this.id };
    table.saveKeys();
  }

  async betterAgain() {
    const from = this.offered('again');
    const now = this.k.then && this.hub.open.get(this.k.then);
    if (from < 0 || !now || this.k.thenBy === undefined || from >= this.k.thenBy || now.phase !== 'lobby' || this.againDone) return;
    this.againDone = true;
    try {
      const table = await this.joinAgain(from);
      if (now.phase !== 'lobby') { await table.forget(); return; }
      this.movedTo(table, from);
      now.tell('again', { table });
      now.k = { ...now.k, from: undefined };
      await now.forget();
    } catch (e) { this.deadOffer(from, e); } finally { this.againDone = false; }
  }

  async hostAgain() {
    const { start, n } = this.k;
    const me = this.mine[0];
    const seats = start.s.map((x, i) => ({ kind: i === me ? 'me' : x.g < 0 ? 'computer' : 'open' }));
    const table = await this.hub.host(this.rules, { seats, options: start.o, first: 'random', wait: start.w, name: n });
    try { await table.invite(); } catch (e) { await table.forget(); throw e; }
    table.k = { ...table.k, asked: start.s.map((x, i) => [i, x.n, x.g]).filter(([i, , g]) => g >= 0 && i !== me).map(([i, name]) => [i, name]) };
    table.saveKeys();
    this.core.offer('again', table.token);
    return table;
  }

  async joinAgain(seat) {
    const token = this.core.wishes.get(`again|${seat}`).extra;
    if (!readToken(token)) throw fault('gone');
    const { id } = await this.hub.claim(token, { name: this.k.n });
    return this.hub.load(this.rules, id);
  }

  async tryAgain() {
    if (this.againDone || this.k.then || !this.core || !this.k.next || this.core.top.seats.length !== 2) return;
    const w = this.core.top;
    const list = [0, 1].map((i) => this.core.wishes.get(`again|${i}`));
    if (!w.end || !list.every((x, i) => x && x.s === w.seats[i].s)) return;
    let keys;
    try { keys = list.map((x) => JSON.parse(x.extra)); } catch (_) { return; }
    const v = Math.min(...keys.map((x) => (Number.isInteger(x.v) ? x.v : 0)));
    if (v < this.rules.oldest || v > this.rules.v) return;
    this.againDone = true;
    const old = this.k.start;
    const began = w.first !== undefined ? w.first : old.f;
    const id = b64u(sha256(`mentria-play-again-v1|${old.id}|${this.core.tip.h}`).subarray(0, 16));
    const start = cleanStart({ ...old, id, v, m: this.rules.max, f: this.rules.opening ? old.f : 1 - began, s: keys.map((x, i) => ({ n: w.seats[i].n, g: w.seats[i].g, s: x.s, e: x.e, c: x.c })) });
    const me = this.mine[0];
    if (!start || start.s[me].s !== this.k.next.s) { this.againDone = false; return; }
    const sc = this.k.sc ? { w: this.k.sc.w.slice(), d: this.k.sc.d } : { w: [0, 0], d: 0 };
    if (w.end.winner === null) sc.d++; else sc.w[w.end.winner]++;
    const k = { v: 1, g: this.k.g, id, at: this.hub.env.now(), role: this.k.role, sec: this.k.next.sec, n: this.k.n, me: this.mine, start, sat: true, sc };
    if (this.k.con) k.con = { ...this.k.con };
    if (this.k.nick) k.nick = this.k.nick;
    try { if (!this.hub.get('k', id)) this.hub.keep(k, {}); } catch (_) { this.againDone = false; this.tell('problem', { code: 'full', n: 0 }); return; }
    this.k = { ...this.k, then: id };
    this.saveKeys();
    const { quiet } = this;
    const table = await this.hub.load(this.rules, id, { quiet });
    if (quiet) this.hub.leave(table, 10000);
    this.tell('again', { table });
  }

  async forget() {
    const { k, l, hub } = this;
    if (!k.start) hub.unlink(k);
    if (this.core && this.holding) this.core.store();
    const { m } = this.l;
    const sure = !!this.core && this.core.has && this.core.ready;
    const bye = hub.running(this.id, k) && (sure ? { p: this.core.payload(), until: hub.copyEnds(this.core.copyAt) } : true);
    this.holding = false;
    this.close();
    for (const kind of 'klr') hub.drop(kind, this.id);
    if (hub.alerts && l.al) hub.alerts.withdraw(l.al.tag);
    hub.blank(k, { ...l, m }, { sure, own: !this.lone, bye });
    this.hub.tell('tables', { id: this.id });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.offState();
    for (const x of ['c', 'i', 'f']) this.hub.channel.unfollow(`${this.id}|${x}`);
    if (this.core) { this.core.show_(false); if (this.holding) this.core.store(); this.line.close(); this.core.close(); }
    this.hub.locks.free(this.id);
    if (this.hub.open.get(this.id) === this) this.hub.open.delete(this.id);
    if (this.hub.watched && !this.hub.closed) this.hub.watch();
  }
}

export { entriesOf, isId };
