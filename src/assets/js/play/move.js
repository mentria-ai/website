import { bytesOf, random, isId, newId } from './hash.js';
import { RECORD_KIND, codeKeys, seatKeys, isSealKey, sealFor, openFrom, sealTo, openTo, eventFor } from './seal.js';
import { cleanStart } from './log.js';
import { handCode, cleanCode, readAt, CODE_MINUTES } from './invite.js';

const put = async (channel, K, chan, body) => {
  const at = channel.secs();
  const content = await sealFor(chan, K.s, body);
  return content ? channel.deliver(eventFor(K.sk, K.s, chan, { at, until: at + CODE_MINUTES * 60, content })) : { ok: false };
};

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

const seatOk = (k) => !!k && typeof k === 'object' && k.v === 1 && isId(k.id) && typeof k.g === 'string' && !!bytesOf(k.sec, 32) && (k.start ? !!cleanStart(k.start) : !!k.a || !!k.lobby);

export const takeOver = async (hub) => {
  const { channel } = hub;
  const me = seatKeys(random(32));
  const code = await handCode(me.e);
  const K = await codeKeys(code);
  const until = channel.secs() + CODE_MINUTES * 60;
  channel.open();
  const wait = once(channel, K, K.reply, CODE_MINUTES * 60000, async (body) => { const got = await openTo(me.ek, me.e, `hand|${K.mark}`, body.box); return got && seatOk(got.k) && isId(got.r) ? got : null; });
  const sent = await put(channel, K, K.ask, { v: 1, e: me.e, until });
  if (!sent.ok) { wait.stop(); throw Object.assign(new Error('offline'), { code: 'offline' }); }
  const done = wait.done.then(async (got) => {
    const old = got && hub.get('k', got.k.id);
    if (!got || (old && old.sec !== got.k.sec && !hub.gone(old))) throw Object.assign(new Error('gone'), { code: 'gone' });
    hub.keep(got.k, got.l && typeof got.l === 'object' ? { t: got.l.t, m: got.l.m, op: got.l.op, now: got.l.now } : {});
    await put(channel, K, K.ack, { v: 1, ok: got.r });
    hub.tell('tables', { id: got.k.id });
    return { game: got.k.g, id: got.k.id };
  });
  return { code, until: until * 1000, done, stop: wait.stop };
};

export const handOver = async (table, raw) => {
  const code = cleanCode(raw);
  if (!code) return { ok: false, reason: 'bad' };
  const { hub } = table;
  const { channel } = hub;
  const K = await codeKeys(code);
  const ask = await readAt(channel, K, K.ask);
  if (ask.status !== 'found' || !isSealKey(ask.body.e) || (await handCode(ask.body.e)) !== code || !(ask.body.until > channel.secs())) return { ok: false, reason: ask.status === 'offline' ? 'offline' : 'gone' };
  if (table.core) table.core.store();
  const { t, m, op, now } = table.l;
  const r = newId();
  const box = await sealTo(ask.body.e, `hand|${K.mark}`, { k: table.k, l: { t, m, op, now }, r });
  if (!box) return { ok: false, reason: 'large' };
  const wait = once(channel, K, K.ack, 60000, (body) => body.ok === r);
  if (!(await put(channel, K, K.reply, { v: 1, box })).ok) { wait.stop(); return { ok: false, reason: 'offline' }; }
  if (!(await wait.done)) return { ok: false, reason: 'gone' };
  table.close();
  hub.drop('k', table.id);
  hub.drop('l', table.id);
  hub.tell('tables', { id: table.id });
  return { ok: true };
};

