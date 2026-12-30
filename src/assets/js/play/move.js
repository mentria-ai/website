import { b64u, bytesOf, random, sha256, isId, newId } from './hash.js';
import { RECORD_KIND, codeKeys, seatKeys, isSealKey, isSignKey, sealFor, openFrom, sealTo, openTo, eventFor } from './seal.js';
import { cleanStart, MOVE } from './log.js';
import { handCode, cleanCode, readAt, cleanTerms, makeToken, nameOk, pubOk, TOKEN, CODE_MINUTES, CLOCK_SLACK } from './invite.js';

const put = (channel, K, chan, body) => channel.insist(async (at) => {
  const until = at + CODE_MINUTES * 60;
  return eventFor(K.sk, K.s, chan, { at, until, content: await sealFor(chan, K.s, body(until)) });
});

const once = (channel, K, chan, wait, take) => {
  const id = `move|${chan.topic}`;
  let timer;
  const done = new Promise((resolve) => {
    timer = channel.env.later(wait, () => { channel.unfollow(id); resolve(null); });
    channel.follow(id, { kind: RECORD_KIND, topic: chan.topic, authors: [K.s], onEvent: async (ev) => {
      const body = await openFrom(chan, K.s, ev.content);
      const got = body && body.v === 1 ? await take(body) : null;
      if (!got) return;
      channel.env.cancel(timer);
      channel.unfollow(id);
      resolve(got);
    } });
  });
  return { done, stop: () => { channel.env.cancel(timer); channel.unfollow(id); } };
};

const MOVED = 'l_moved';
const markOf = (tk) => b64u(sha256(`mentria-play-moved-v1|${tk}`)).slice(0, 16);
const notes = (store) => { const v = store.get('play', MOVED); return Array.isArray(v) ? v.filter((x) => x && Array.isArray(x.t)) : []; };
const noteMoved = ({ store }, id, k) => {
  const old = notes(store);
  const rest = old.filter((x) => x.id !== id);
  const t = k ? [k.tk, k.claim && k.claim.u].filter(Boolean).map(markOf) : [];
  if (t.length || rest.length !== old.length) store.set('play', MOVED, t.length ? rest.concat({ id, t }).slice(-50) : rest);
};
export const movedAway = (store, tk) => notes(store).some((x) => x.t.includes(markOf(tk)));

const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const whole = (v, lo, hi = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const need = (ok) => { if (!ok) throw new Error('odd'); };
const seatOf = (x) => { need(plain(x) && isSignKey(x.s) && isSealKey(x.e)); return { s: x.s, e: x.e }; };
const seatsOf = (v, size) => { need(Array.isArray(v) && v.length === size); return v.map((x) => (x === null ? null : seatOf(x))); };
const linkOf = (v) => { need(plain(v) && bytesOf(v.k, 16) && whole(v.until, 1)); return { k: v.k, until: v.until }; };

const gameOf = (k) => {
  need(plain(k) && k.v === 1 && isId(k.id) && !k.lost && ['host', 'guest'].includes(k.role) && bytesOf(k.sec, 32) && whole(k.at, 0) && (k.n === undefined || nameOk(k.n)));
  const mine = seatKeys(bytesOf(k.sec, 32));
  const out = { v: 1, g: k.g, id: k.id, at: k.at, role: k.role, sec: k.sec, me: [], n: k.n || '', sat: k.sat === true || undefined };
  if (k.claim !== undefined) {
    const { u, d, ev, until } = plain(k.claim) ? k.claim : {};
    need(TOKEN.test(u) && isId(d) && whole(until, 1) && (ev === undefined || /^[0-9a-f]{64}$/.test(ev)));
    out.claim = { u, d, ev, until };
  }
  if (k.inv !== undefined) { out.inv = linkOf(k.inv); out.tk = makeToken(bytesOf(out.inv.k, 16), mine.s); }
  if (k.start) {
    out.start = cleanStart(k.start);
    need(out.start && out.start.id === k.id && out.start.g === k.g && Array.isArray(k.me) && k.me.length === 1 && whole(k.me[0], 0, out.start.s.length - 1));
    const [me] = k.me;
    if (k.now !== undefined) out.now = seatsOf(k.now, out.start.s.length);
    need([out.start.s[me], out.now && out.now[me]].some((x) => x && x.s === mine.s && x.e === mine.e));
    out.me = [me];
  } else if (k.role === 'host') {
    need(Array.isArray(k.plan) && k.plan.every((x) => plain(x) && ['me', 'open', 'computer'].includes(x.kind) && nameOk(x.name)) && k.plan.some((x) => x.kind === 'open') && out.inv);
    out.a = cleanTerms(k.a, k.plan.length);
    need(out.a && out.a.id === k.id && out.a.g === k.g && k.plan.every((x, i) => (x.kind === 'me') === (i === out.a.by)));
    out.plan = k.plan.map((x) => ({ kind: x.kind, name: x.name }));
    out.me = [out.a.by];
  } else {
    const b = plain(k.lobby) ? k.lobby : {};
    const a = cleanTerms(b.a, b.size);
    need(a && a.id === k.id && a.g === k.g && nameOk(b.n) && out.claim && (b.seat === true || pubOk(b.h)));
    out.lobby = { a, n: b.n, h: { ...seatOf(b.h), ...(b.seat === true ? {} : { c: b.h.c }) }, size: b.size, seat: b.seat === true };
  }
  if (k.key !== undefined) { need(bytesOf(k.key, 32)); out.key = k.key; }
  if (k.keys !== undefined) { need(plain(k.keys) && Object.entries(k.keys).every(([n, x]) => /^\d{1,4}$/.test(n) && bytesOf(x, 32))); out.keys = { ...k.keys }; }
  if (k.re !== undefined) { need(out.start && plain(k.re) && whole(k.re.z, 0, out.start.s.length - 1) && bytesOf(k.re.sec, 32)); out.re = { ...linkOf(k.re), sec: k.re.sec, z: k.re.z, n: whole(k.re.n, 0) ? k.re.n : undefined, gone: k.re.gone === true || undefined, off: k.re.off === true || undefined }; }
  if (k.next !== undefined) {
    need(plain(k.next) && bytesOf(k.next.sec, 32) && bytesOf(k.next.c, 32));
    const next = seatKeys(bytesOf(k.next.sec, 32));
    out.next = { sec: k.next.sec, s: next.s, e: next.e, c: k.next.c };
  }
  if (k.then !== undefined) { need(isId(k.then)); out.then = k.then; }
  if (k.sc !== undefined) { need(plain(k.sc) && Array.isArray(k.sc.w) && k.sc.w.length === 2 && k.sc.w.every((x) => whole(x, 0, 9999)) && whole(k.sc.d, 0, 9999)); out.sc = { w: k.sc.w.slice(), d: k.sc.d }; }
  return out;
};

export const cleanGame = (raw) => { try { return gameOf(raw); } catch (_) { return null; } };

const list = (v) => (Array.isArray(v) ? v : []);
const time = (v) => (Number.isFinite(v) && v > 0 ? v : undefined);

export const cleanLog = (raw, size) => {
  const l = plain(raw) ? raw : {};
  const out = {};
  const { t, op } = l;
  if (plain(t) && plain(t.p) && Array.isArray(t.p.l)) {
    const { p } = t;
    out.t = {
      v: 1, p: { l: p.l, e: list(p.e), r: list(p.r), w: list(p.w).filter(Array.isArray), ...(plain(p.o) ? { o: p.o } : {}) }, at: time(t.at), moved: time(t.moved), copy: time(t.copy), seen: time(t.seen),
      stop: ['split', 'unfinished'].includes(t.stop) ? t.stop : undefined, unsent: !!t.unsent || undefined, due: !!t.due || undefined, step: whole(t.step, 0) ? t.step : undefined, wants: list(t.wants).filter(Array.isArray)
    };
  }
  if (plain(op) && typeof op.x === 'string' && MOVE.test(op.x) && typeof op.sig === 'string' && op.sig.length < 200) { out.op = { x: op.x, sig: op.sig }; if (l.opDue) out.opDue = true; }
  try { if (l.now !== undefined) out.now = seatsOf(l.now, size); } catch (_) { return out; }
  return out;
};

export const takeOver = async (hub) => {
  const { channel } = hub;
  const me = seatKeys(random(32));
  const code = await handCode(me.e);
  const K = await codeKeys(code);
  let end = 0;
  channel.open();
  const wait = once(channel, K, K.reply, CODE_MINUTES * 60000, async (body) => { const got = await openTo(me.ek, me.e, `hand|${K.mark}`, body.box); if (!got) return null; const k = isId(got.r) ? cleanGame(got.k) : null; return k ? { k, r: got.r, l: cleanLog(got.l, k.start ? k.start.s.length : 0) } : { odd: true }; });
  const sent = await put(channel, K, K.ask, (until) => { end = until; return { v: 1, e: me.e, until }; });
  if (!sent.ok) { wait.stop(); throw Object.assign(new Error('offline'), { code: 'offline' }); }
  const done = wait.done.then(async (got) => {
    if (!got) throw Object.assign(new Error('code'), { code: 'code' });
    const old = got.k && hub.get('k', got.k.id);
    if (got.odd || (old && old.sec !== got.k.sec && !hub.gone(old))) throw Object.assign(new Error('refused'), { code: 'refused' });
    hub.keep(got.k, got.l);
    noteMoved(hub, got.k.id);
    await put(channel, K, K.ack, () => ({ v: 1, ok: got.r }));
    hub.tell('tables', { id: got.k.id });
    return { game: got.k.g, id: got.k.id };
  });
  return { code, until: end * 1000, done, stop: wait.stop };
};

export const handOver = async (table, raw) => {
  const code = cleanCode(raw);
  if (!code) return { ok: false, reason: 'bad' };
  const { hub } = table;
  const { channel } = hub;
  const K = await codeKeys(code);
  const ask = await readAt(channel, K, K.ask);
  if (ask.status !== 'found' || !isSealKey(ask.body.e) || (await handCode(ask.body.e)) !== code || !(ask.body.until + CLOCK_SLACK > channel.secs())) return { ok: false, reason: ask.status === 'offline' ? 'offline' : 'gone' };
  if (table.core) table.core.store();
  const { t, op, opDue, now } = table.l;
  const r = newId();
  const box = await sealTo(ask.body.e, `hand|${K.mark}`, { k: { ...table.k, con: undefined }, l: { t, op, opDue, now }, r });
  if (!box) return { ok: false, reason: 'large' };
  const wait = once(channel, K, K.ack, 60000, (body) => body.ok === r);
  if (!(await put(channel, K, K.reply, () => ({ v: 1, box }))).ok) { wait.stop(); return { ok: false, reason: 'offline' }; }
  if (!(await wait.done)) return { ok: false, reason: 'gone' };
  table.close();
  noteMoved(hub, table.id, table.k);
  hub.drop('k', table.id);
  hub.drop('l', table.id);
  hub.tell('tables', { id: table.id });
  return { ok: true };
};

