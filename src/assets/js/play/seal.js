import * as secp from '../../vendor/noble-secp256k1-3.3.0/index.js';
import { sha256, hmac, hkdf, concat, utf8, text, b64u, unb64u, bytesOf, hex, unhex, random, same } from './hash.js';

secp.hashes.sha256 = sha256;
secp.hashes.hmacSha256 = hmac;

export const RECORD_KIND = 33838;
export const LIVE_KIND = 23838;
export const DAY = 86400;
export const KEEP = 7 * DAY;
export const MAX_SEALED = 32768;
const SIZES = [1024, 2048, 4096, 8192, 16384, MAX_SEALED];
const SALT = 'mentria-play-v1';
const HEAD = 12;
const FRAME = HEAD + 16 + 4;
export const MAX_PLAIN = MAX_SEALED - FRAME;
export const MAX_CONTENT = Math.ceil(MAX_SEALED * 4 / 3);

const derive = (secret, info, length) => hkdf(secret, SALT, info, length);
const scalar = (secret, info) => secp.utils.randomSecretKey(derive(secret, info, 48));

export const seatKeys = (secret) => {
  const sk = scalar(secret, 'sign');
  const ek = scalar(secret, 'seal');
  return { sk, ek, s: b64u(secp.schnorr.getPublicKey(sk)), e: b64u(secp.getPublicKey(ek, true)), dice: derive(secret, 'dice', 32) };
};

export const isSignKey = (s) => {
  const b = bytesOf(s, 32);
  if (!b) return false;
  try { return secp.utils.isValidPublicKey(concat(new Uint8Array([2]), b), true); } catch (_) { return false; }
};

export const isSealKey = (e) => {
  const b = bytesOf(e, 33);
  if (!b) return false;
  try { return secp.utils.isValidPublicKey(b, true); } catch (_) { return false; }
};

export const signer = {
  sign: (words, sk) => b64u(secp.schnorr.sign(sha256(words), sk)),
  verify: (words, sig, s) => {
    const a = bytesOf(sig, 64);
    const p = bytesOf(s, 32);
    if (!a || !p) return false;
    try { return secp.schnorr.verify(a, sha256(words), p); } catch (_) { return false; }
  }
};

export const words = {
  step: (id, n, h, roll) => `mentria-play-log-v1|${id}|${n}|${h}|${roll ? `${roll[0]}:${roll[1]}` : ''}`,
  note: (id, kind, n, h, extra) => `mentria-play-note-v1|${id}|${kind}|${n}|${h}|${extra || ''}`,
  open: (terms, move) => `mentria-play-open-v1|${terms}|${move}`,
  claim: (invite, body) => `mentria-play-claim-v1|${invite}|${body}`
};

export const shared = (ek, e, info) => {
  const b = bytesOf(e, 33);
  if (!b) return null;
  try { return derive(secp.getSharedSecret(ek, b, true), info, 32); } catch (_) { return null; }
};

const aes = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
const boundTo = (kind, topic, who) => utf8(`${SALT}|${kind}|${topic}|${who}`);

export const channelKey = async (secret, name, kind) => ({ kind, topic: b64u(derive(secret, `topic|${name}`, 32)), key: await aes(derive(secret, `key|${name}`, 32)) });

const { Point, etc: maths } = secp;
const ORDER = Point.CURVE().n;
const numberOf = (bytes) => BigInt(`0x${hex(bytes)}`);
const step = (secret, s) => maths.secretKeyToScalar(scalar(secret, `author|${s}`));

export const authorFor = (secret, s) => b64u(Point.fromBytes(concat(new Uint8Array([2]), bytesOf(s, 32))).add(Point.BASE.multiply(step(secret, s))).toBytes(true).subarray(1));

export const authorKey = (secret, sk, s) => {
  const d = numberOf(sk);
  const even = secp.getPublicKey(sk, true)[0] === 2 ? d : ORDER - d;
  return maths.numberToBytesBE((even + step(secret, s)) % ORDER);
};

export const tableKeys = async (secret) => {
  const [record, live] = await Promise.all([channelKey(secret, 'record', RECORD_KIND), channelKey(secret, 'live', LIVE_KIND)]);
  const known = new Map();
  const once = (id, make) => { if (!known.has(id)) known.set(id, make()); return known.get(id); };
  return { record, live, author: (s) => once(s, () => authorFor(secret, s)), signer: ({ sk, s }) => once(`${s}|sk`, () => ({ sk: authorKey(secret, sk, s), s: authorFor(secret, s) })) };
};

export const sealBytes = async (key, ad, value) => {
  const plain = utf8(JSON.stringify(value));
  const size = SIZES.find((n) => plain.length + FRAME <= n);
  if (!size) return null;
  const framed = new Uint8Array(size - HEAD - 16);
  new DataView(framed.buffer).setUint32(0, plain.length);
  framed.set(plain, 4);
  const iv = random(HEAD);
  return concat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: ad }, key, framed)));
};

export const openBytes = async (key, ad, bytes) => {
  if (!bytes || bytes.length < FRAME || bytes.length > MAX_SEALED) return null;
  try {
    const framed = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, HEAD), additionalData: ad }, key, bytes.subarray(HEAD)));
    const n = new DataView(framed.buffer).getUint32(0);
    if (n > framed.length - 4) return null;
    const value = JSON.parse(text(framed.subarray(4, 4 + n)));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch (_) { return null; }
};

export const sealFor = async (chan, s, value) => {
  const bytes = await sealBytes(chan.key, boundTo(chan.kind, chan.topic, s), value);
  return bytes && b64u(bytes);
};

export const openFrom = (chan, s, content) => (typeof content === 'string' && content.length <= MAX_CONTENT ? openBytes(chan.key, boundTo(chan.kind, chan.topic, s), unb64u(content)) : Promise.resolve(null));

export const sealTo = async (e, info, value) => {
  const mine = secp.utils.randomSecretKey(random(48));
  const pub = secp.getPublicKey(mine, true);
  const raw = shared(mine, e, `box|${info}|${b64u(pub)}|${e}`);
  if (!raw) return null;
  const bytes = await sealBytes(await aes(raw), utf8(info), value);
  return bytes && b64u(concat(pub, bytes));
};

export const openTo = async (ek, e, info, content) => {
  const all = typeof content === 'string' && content.length <= MAX_CONTENT + 44 ? unb64u(content) : null;
  if (!all || all.length < 33 + FRAME) return null;
  const pub = b64u(all.subarray(0, 33));
  const raw = shared(ek, pub, `box|${info}|${pub}|${e}`);
  return raw ? openBytes(await aes(raw), utf8(info), all.subarray(33)) : null;
};

const idOf = (ev) => sha256(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]));

export const makeEvent = (sk, s, { kind, at, tags, content }) => {
  const ev = { kind, created_at: at, tags, content, pubkey: hex(bytesOf(s, 32)) };
  const id = idOf(ev);
  return { ...ev, id: hex(id), sig: hex(secp.schnorr.sign(id, sk)) };
};

const HEX64 = /^[0-9a-f]{64}$/;

export const eventShape = (ev) => !!ev && typeof ev === 'object' && Number.isInteger(ev.kind) && Number.isSafeInteger(ev.created_at) && ev.created_at > 0
  && typeof ev.content === 'string' && ev.content.length <= MAX_CONTENT + 44 && typeof ev.pubkey === 'string' && HEX64.test(ev.pubkey) && typeof ev.id === 'string' && HEX64.test(ev.id) && typeof ev.sig === 'string' && ev.sig.length === 128
  && Array.isArray(ev.tags) && ev.tags.length <= 8 && ev.tags.every((t) => Array.isArray(t) && t.length <= 4 && t.every((x) => typeof x === 'string' && x.length <= 128));

export const eventSigned = (ev) => {
  const id = idOf(ev);
  const sig = unhex(ev.sig, 64);
  if (hex(id) !== ev.id || !sig) return false;
  try { return secp.schnorr.verify(sig, id, unhex(ev.pubkey, 32)); } catch (_) { return false; }
};

export const authorOf = (ev) => b64u(unhex(ev.pubkey, 32));
export const authorHex = (s) => hex(bytesOf(s, 32));
export const tagOf = (ev, name) => { const t = ev.tags.find((x) => x[0] === name); return t ? t[1] : ''; };
export const eventFor = (sk, s, chan, { at, until, d, content }) => makeEvent(sk, s, {
  kind: chan.kind, at, content,
  tags: (chan.kind === RECORD_KIND ? [['d', d || chan.topic]] : []).concat([['x', chan.topic], ['expiration', String(until)]])
});

export const linkKeys = async (raw) => {
  const sk = scalar(raw, 'claims');
  const [invite, claim] = await Promise.all([channelKey(raw, 'invite', RECORD_KIND), channelKey(raw, 'claim', RECORD_KIND)]);
  return { invite, claim, sk, s: b64u(secp.schnorr.getPublicKey(sk)) };
};

const slow = async (said, salt) => {
  const base = await crypto.subtle.importKey('raw', utf8(said), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: utf8(salt), iterations: 300000 }, base, 256));
};

export const handBytes = (e) => slow(e, 'mentria-play-hand-v1');

export const codeKeys = async (code) => {
  const raw = await slow(code, 'mentria-play-code-v1');
  const sk = scalar(raw, 'code');
  const [ask, reply, ack] = await Promise.all([channelKey(raw, 'code-ask', RECORD_KIND), channelKey(raw, 'code-reply', RECORD_KIND), channelKey(raw, 'code-ack', RECORD_KIND)]);
  return { ask, reply, ack, sk, s: b64u(secp.schnorr.getPublicKey(sk)), mark: b64u(derive(raw, 'mark', 16)) };
};

export const mark = (secret, said) => {
  const key = bytesOf(secret, 32);
  return key && b64u(hmac(key, utf8(said)));
};

export const marked = (secret, said, value) => {
  const real = mark(secret, said);
  return !!real && same(bytesOf(value, 32), bytesOf(real, 32));
};
