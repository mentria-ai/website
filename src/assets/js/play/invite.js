import { b64u, bytesOf, random, canonical, isId, newId, sha256, hmac, concat, utf8 } from './hash.js';
import { DAY, seatKeys, linkKeys, codeKeys, sealFor, openFrom, sealTo, openTo, eventFor, tagOf, handBytes, signer, words, isSignKey, isSealKey, mark, marked } from './seal.js';
import { chainSlow } from './dice.js';
import { cleanStart, cleanName, chainLength, termsOf, MOVE } from './log.js';

export const INVITE_DAYS = 7;
export const CODE_MINUTES = 15;
export const CLOCK_SLACK = 900;
export const TOKEN = /^[A-Za-z0-9_-]{64}$/;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const plainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export const makeToken = (link, s) => { const out = new Uint8Array(48); out.set(link); out.set(bytesOf(s, 32), 16); return b64u(out); };
export const readToken = (token) => {
  const b = typeof token === 'string' && TOKEN.test(token) ? bytesOf(token, 48) : null;
  if (!b) return null;
  const s = b64u(b.subarray(16));
  return isSignKey(s) ? { link: b.slice(0, 16), s } : null;
};
export const tokenIn = (text) => { const m = /(?:#|^|\s)p1\.([A-Za-z0-9_-]{64})(?![A-Za-z0-9_-])/.exec(String(text || '').slice(0, 2000)); return m ? m[1] : null; };
export const inviteLink = (origin, game, token) => `${String(origin).replace(/\/+$/, '')}/play/${game}/#p1.${token}`;

const spell = (bytes) => Array.from(bytes.subarray(0, 10), (b) => LETTERS[b & 31]).join('');
export const newCode = () => spell(random(10));
export const handCode = async (e) => spell(await handBytes(e));
export const cleanCode = (v) => {
  const s = String(v == null ? '' : v).toUpperCase().replace(/[\s-]/g, '');
  return s.length === 10 && [...s].every((c) => LETTERS.includes(c)) ? s : null;
};

const OLD_LINK = /\/tools\/[a-z0-9-]+\/\?(?:[^#\s]*&)?room=[A-Za-z0-9]/;
export const inviteIn = (text, { link = false } = {}) => {
  const s = String(text == null ? '' : text).slice(0, 2000);
  const token = tokenIn(s);
  if (token) return { token };
  if (OLD_LINK.test(s)) return { old: true };
  if (link) return null;
  const code = cleanCode(s);
  if (code) return { code };
  return /^[A-Za-z0-9]{8}$/.test(s.replace(/[\s-]/g, '')) ? { old: true } : null;
};

export const newSeat = async (secret, max) => {
  const keys = seatKeys(secret);
  const chain = await chainSlow(keys.dice, chainLength(max));
  return { keys, chain, secret, pub: { s: keys.s, e: keys.e, c: chain.commit } };
};

export const seatMark = (s) => b64u(sha256(`mentria-play-seat-v1|${s}`).subarray(0, 16));

const noTail = (keys, head) => hmac(keys.sk, utf8(`mentria-play-no-v1|${b64u(head)}`)).subarray(0, 8);
export const refusalId = (keys) => { const head = random(8); return b64u(concat(head, noTail(keys, head))); };
export const isRefusal = (keys, d) => { const b = bytesOf(d, 16); return !!b && b64u(b.subarray(8)) === b64u(noTail(keys, b.subarray(0, 8))); };

export const pubOk = (k) => plainObject(k) && isSignKey(k.s) && isSealKey(k.e) && !!bytesOf(k.c, 32);
export const nameOk = (n) => typeof n === 'string' && cleanName(n) === n;

const cleanWho = (raw, size) => {
  if (!plainObject(raw) || !Array.isArray(raw.g)) return null;
  const g = raw.g.filter((x) => Array.isArray(x) && nameOk(x[0]) && isId(x[1])).slice(0, size - 1).map((x) => [x[0], x[1]]);
  return { g, c: Number.isInteger(raw.c) && raw.c > 0 ? Math.min(raw.c, size - 1 - g.length) : 0 };
};

export const cleanInvite = (raw, s, nowS) => {
  if (!plainObject(raw) || raw.v !== 1) return null;
  if (Array.isArray(raw.done)) return { done: raw.done.filter((x) => Array.isArray(x) && isId(x[0]) && isId(x[1])).slice(0, 4), boxes: plainObject(raw.boxes) ? raw.boxes : null, n: nameOk(raw.n) ? raw.n : '', size: Number.isInteger(raw.size) && raw.size <= 4 ? raw.size : 0 };
  if (!Number.isSafeInteger(raw.until) || raw.until <= nowS || !nameOk(raw.n) || !plainObject(raw.h) || raw.h.s !== s || !plainObject(raw.a)) return null;
  const again = raw.t === 'seat';
  if (!pubOk(again ? { ...raw.h, c: spareC } : raw.h)) return null;
  const out = { v: 1, until: raw.until, n: raw.n, h: again ? { s: raw.h.s, e: raw.h.e } : { s: raw.h.s, e: raw.h.e, c: raw.h.c }, open: Number.isInteger(raw.open) && raw.open >= 1 && raw.open <= 3 ? raw.open : 1, ch: typeof raw.ch === 'string' ? raw.ch.slice(0, 60) : '', al: isId(raw.al) ? raw.al : '' };
  const terms = cleanTerms(raw.a, raw.size);
  if (!terms) return null;
  const inv = { ...out, t: again ? 'seat' : 'new', a: terms, size: raw.size };
  const who = !again && raw.size > 2 ? cleanWho(raw.who, raw.size) : null;
  if (who) inv.who = who;
  if (raw.op !== undefined) {
    if (again || !plainObject(raw.op) || typeof raw.op.x !== 'string' || !MOVE.test(raw.op.x) || raw.size !== 2 || !signer.verify(words.open(termsOf({ ...terms, ...out.h, n: raw.n }), raw.op.x), raw.op.sig, s)) return null;
    inv.op = { x: raw.op.x, sig: raw.op.sig };
  }
  return inv;
};

const sameTerms = (x, y) => canonical([x.id, x.g, x.v, x.m, x.w, x.o, x.f, x.by]) === canonical([y.id, y.g, y.v, y.m, y.w, y.o, y.f, y.by]);

export const readSeat = (raw, { a, h, size, seat }, mine) => {
  const start = plainObject(raw) ? cleanStart(raw.start) : null;
  if (!start || !sameTerms(start, a) || start.s.length !== size || !Number.isInteger(raw.z) || !start.s[raw.z] || start.s[raw.z].g < 0) return null;
  const two = size === 2;
  if (two && seat ? raw.k !== undefined : !bytesOf(raw.k, 32)) return null;
  const same = (x, y) => x.s === y.s && x.e === y.e;
  if (!seat) return same(start.s[raw.z], mine) && start.s[raw.z].c === mine.c && same(start.s[a.by], h) && start.s[a.by].c === h.c ? { start, z: raw.z, key: raw.k } : null;
  if (!Array.isArray(raw.now) || raw.now.length !== size || !raw.now.every((x, i) => (start.s[i].g < 0 ? x === null : plainObject(x) && isSignKey(x.s) && isSealKey(x.e)))) return null;
  if (!same(raw.now[raw.z], mine) || (!two && !Number.isInteger(raw.at))) return null;
  return { start, z: raw.z, now: raw.now.map((x) => x && { s: x.s, e: x.e }), key: raw.k, at: raw.at };
};

const spareC = b64u(new Uint8Array(32).fill(2));
const stands = [7, 8].map((n) => { const k = seatKeys(new Uint8Array(32).fill(n)); return { s: k.s, e: k.e, c: b64u(new Uint8Array(32).fill(n)) }; });

export const cleanTerms = (a, size) => {
  if (!plainObject(a) || !Number.isInteger(size) || size < 2 || size > 4) return null;
  const p = cleanStart({ ...a, s: Array.from({ length: size }, (_, i) => (i === a.by ? { n: 'x', g: 0, ...stands[0] } : i === (a.by === 0 ? 1 : 0) ? { n: 'x', g: 1, ...stands[1] } : { n: '', g: -1 })) });
  return p && { id: p.id, g: p.g, v: p.v, m: p.m, w: p.w, o: p.o, f: p.f, by: p.by };
};

export const newestOf = (events) => events.reduce((a, b) => (!a || b.created_at > a.created_at || (b.created_at === a.created_at && b.id < a.id) ? b : a), null);

export const peek = async (channel, token) => {
  const t = readToken(token);
  if (!t) return { status: 'gone' };
  const L = await linkKeys(t.link);
  const [invites, claims] = await Promise.all([
    channel.ask([{ kinds: [L.invite.kind], '#x': [L.invite.topic], authors: [hexOf(t.s)], limit: 5 }]),
    channel.ask([{ kinds: [L.claim.kind], '#x': [L.claim.topic], authors: [hexOf(L.s)], limit: 40 }])
  ]);
  if (!invites || !claims) return { status: 'offline' };
  const ev = newestOf(invites.filter((e) => tagOf(e, 'x') === L.invite.topic && hexOf(t.s) === e.pubkey));
  if (!ev) return { status: 'gone' };
  const invite = cleanInvite(await openFrom(L.invite, t.s, ev.content), t.s, channel.secs());
  if (!invite) return { status: 'gone' };
  if (invite.done) return { status: invite.done.length ? 'answered' : 'gone', done: invite.done, boxes: invite.boxes, group: invite.done.length && invite.size > 2 ? { name: invite.n, started: true } : undefined, keys: L, host: t.s };
  const taken = claims.filter((e) => tagOf(e, 'x') === L.claim.topic && e.pubkey === hexOf(L.s) && !isRefusal(L, tagOf(e, 'd'))).length;
  return { status: taken >= invite.open ? 'answered' : 'found', invite, group: invite.t === 'new' && invite.size > 2 ? { name: invite.n, started: false } : undefined, keys: L, host: t.s, taken: claims.map((e) => tagOf(e, 'd')) };
};

const hexOf = (s) => Array.from(bytesOf(s, 32), (b) => b.toString(16).padStart(2, '0')).join('');
export { hexOf };

const claimBody = (seats) => canonical(seats.map((x) => [x.n, x.s, x.e, x.c]));

export const makeClaim = async (keys, invite, { d, seats, at, contact, alert, no }) => {
  const list = seats.map((x) => ({ n: x.name, s: x.seat.pub.s, e: x.seat.pub.e, c: x.seat.pub.c, p: '' }));
  const said = claimBody(list);
  list.forEach((x, i) => { x.p = signer.sign(words.claim(keys.invite.topic, said), seats[i].seat.keys.sk); });
  const body = no ? { v: 1, no: 1 } : { v: 1, k: list };
  if (contact) body.ch = mark(contact, `claim|${no ? 'no' : said}`);
  if (alert) body.al = alert;
  const content = await sealTo(invite.h.e, `claim|${keys.invite.topic}`, body);
  return eventFor(keys.sk, keys.s, keys.claim, { at, until: at + INVITE_DAYS * DAY, d, content });
};

export const readClaim = async (keys, host, ev, { open, contact }) => {
  const d = tagOf(ev, 'd');
  if (!isId(d)) return null;
  const body = await openTo(host.ek, host.e, `claim|${keys.invite.topic}`, ev.content);
  if (!body || body.v !== 1) return null;
  if (body.no === 1) return marked(contact, 'claim|no', body.ch) ? { d, no: true } : null;
  if (!Array.isArray(body.k) || !body.k.length || body.k.length > open || !body.k.every((x) => pubOk(x) && nameOk(x.n) && typeof x.p === 'string')) return null;
  const said = claimBody(body.k);
  if (!body.k.every((x) => signer.verify(words.claim(keys.invite.topic, said), x.p, x.s))) return null;
  return { d, at: ev.created_at, seats: body.k.map((x) => ({ n: x.n, s: x.s, e: x.e, c: x.c })), al: isId(body.al) ? body.al : '', sure: marked(contact, `claim|${said}`, body.ch) };
};

export const hostMark = (contact, s) => mark(contact, `host|${s}`);
export const hostSure = (contact, invite) => marked(contact, `host|${invite.h.s}`, invite.ch);

export const inviteEvent = async (keys, me, body, at, until) => {
  const content = await sealFor(keys.invite, me.s, body);
  return content && eventFor(me.sk, me.s, keys.invite, { at, until, content });
};

export const putCode = async (channel, code, token) => {
  const K = await codeKeys(code);
  let until = 0;
  const r = await channel.insist(async (at) => { until = at + CODE_MINUTES * 60; return eventFor(K.sk, K.s, K.ask, { at, until, content: await sealFor(K.ask, K.s, { v: 1, u: token, until }) }); });
  return { ...r, until };
};

export const readAt = async (channel, K, chan) => {
  const got = await channel.ask([{ kinds: [chan.kind], '#x': [chan.topic], authors: [hexOf(K.s)], limit: 3 }]);
  if (!got) return { status: 'offline' };
  const ev = newestOf(got.filter((e) => tagOf(e, 'x') === chan.topic && e.pubkey === hexOf(K.s)));
  const body = ev && await openFrom(chan, K.s, ev.content);
  return body && body.v === 1 ? { status: 'found', body } : { status: 'gone' };
};

export const readCode = async (channel, raw) => {
  const code = cleanCode(raw);
  if (!code) return { status: 'bad' };
  const K = await codeKeys(code);
  const got = await readAt(channel, K, K.ask);
  if (got.status !== 'found') return got;
  return TOKEN.test(got.body.u) && got.body.until + CLOCK_SLACK > channel.secs() ? { status: 'found', token: got.body.u } : { status: 'gone' };
};

export { newId };
