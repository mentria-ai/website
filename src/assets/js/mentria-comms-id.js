import { sigFingerprint, validSpub, verifyLink } from '/assets/js/comms/sign.js';

const NS = 'comms';
const KEYS_KEY = 'idkeys';
const PROFILE_KEY = 'profile';
const CONTACTS_KEY = 'contacts';
const GONE_KEY = 'contacts_gone';
const MAX_SHARED = 500;
const MAX_GONE = 500;
const MAX_REV = 1e6;
const FP_ALPHA = 'abcdefghjkmnpqrstuvwxyz234567890';

const te = new TextEncoder();

const b64uEnc = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const b64uDec = (str) => {
  const b64 = str.replaceAll('-', '+').replaceAll('_', '/');
  const padded = b64 + '='.repeat((4 - b64.length % 4) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};

const store = () => window.MentriaStore;

const wrapKeyFromSecret = async () => {
  const secret = window.MentriaIdentity.getSecret();
  return crypto.subtle.importKey('raw', secret, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
};

export const idState = () => {
  const I = window.MentriaIdentity;
  if (!I || !window.MentriaStore) return 'unavailable';
  if (!I.isSetUp()) return 'none';
  if (!I.isUnlocked()) return 'locked';
  return 'unlocked';
};

export const ensureKeypair = async () => {
  const wrapKey = await wrapKeyFromSecret();
  const stored = store().get(NS, KEYS_KEY);
  if (stored && stored.pub && stored.wrapped) {
    const iv = b64uDec(stored.wrapped.iv);
    const ct = b64uDec(stored.wrapped.ct);
    const pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, wrapKey, ct);
    const privateKey = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    return { publicJwk: stored.pub, privateKey };
  }
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrapKey, pkcs8);
  const saved = store().set(NS, KEYS_KEY, {
    v: 1,
    pub: { kty: publicJwk.kty, crv: publicJwk.crv, x: publicJwk.x, y: publicJwk.y },
    wrapped: { iv: b64uEnc(iv), ct: b64uEnc(new Uint8Array(ct)) }
  });
  if (!saved) throw new Error('storage-full');
  return { publicJwk, privateKey: pair.privateKey };
};

export const ensureSigningKey = async () => {
  const wrapKey = await wrapKeyFromSecret();
  const stored = store().get(NS, KEYS_KEY);
  if (!stored || !stored.pub || !stored.wrapped) throw new Error('no-keys');
  const algo = { name: 'ECDSA', namedCurve: 'P-256' };
  if (stored.sign && stored.sign.pub && stored.sign.wrapped) {
    const pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64uDec(stored.sign.wrapped.iv) }, wrapKey, b64uDec(stored.sign.wrapped.ct));
    const signKey = await crypto.subtle.importKey('pkcs8', pkcs8, algo, false, ['sign']);
    const spub = { x: stored.sign.pub.x, y: stored.sign.pub.y };
    return { spub, signKey, sigFp: await sigFingerprint(spub) };
  }
  const pair = await crypto.subtle.generateKey(algo, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrapKey, pkcs8);
  const next = Object.assign({}, stored, { sign: { pub: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, wrapped: { iv: b64uEnc(iv), ct: b64uEnc(new Uint8Array(ct)) } } });
  if (!store().set(NS, KEYS_KEY, next)) throw new Error('storage-full');
  const signKey = await crypto.subtle.importKey('pkcs8', pkcs8, algo, false, ['sign']);
  const spub = { x: jwk.x, y: jwk.y };
  return { spub, signKey, sigFp: await sigFingerprint(spub) };
};

const fpSymbols = async (pubJwk) => {
  const digest = await crypto.subtle.digest('SHA-256', te.encode('mentria-id-v1|' + pubJwk.x + '|' + pubJwk.y));
  const bytes = new Uint8Array(digest).slice(0, 5);
  const out = [];
  let bits = 0, value = 0;
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i]; bits += 8;
    while (bits >= 5) { out.push((value >>> (bits - 5)) & 0x1f); bits -= 5; }
  }
  return out;
};

const fpFrom = (symbols, legacy) => {
  const s = symbols.map((v) => (legacy && v === 31 ? 'undefined' : FP_ALPHA[v])).join('');
  return s.slice(0, 4) + '-' + s.slice(4, 8);
};

export const fingerprint = async (pubJwk) => fpFrom(await fpSymbols(pubJwk), false);

export const legacyFingerprint = async (pubJwk) => fpFrom(await fpSymbols(pubJwk), true);

const samePub = (a, b) => !!(a && b && a.x === b.x && a.y === b.y);

export const deriveDm = async (privateKey, theirPubJwk) => {
  const theirKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: theirPubJwk.x, y: theirPubJwk.y },
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirKey }, privateKey, 256));
  const nameHash = new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode('mentria-dm-room-v1|' + b64uEnc(bits))));
  const keyHash = new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode('mentria-dm-key-v1|' + b64uEnc(bits))));
  return {
    roomName: 'dm-' + b64uEnc(nameHash.slice(0, 9)),
    b64Key: b64uEnc(keyHash)
  };
};

export const inboxTopic = async (pubJwk) => {
  const digest = await crypto.subtle.digest('SHA-256', te.encode('mentria-inbox-v1|' + pubJwk.x + '|' + pubJwk.y));
  return 'mentria-inbox-v1|' + b64uEnc(new Uint8Array(digest).slice(0, 12));
};

const importPub = (pub) => crypto.subtle.importKey(
  'jwk',
  { kty: 'EC', crv: 'P-256', x: pub.x, y: pub.y },
  { name: 'ECDH', namedCurve: 'P-256' },
  false,
  []
);

const pairProofKey = async (privateKey, theirPubJwk) => {
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: await importPub(theirPubJwk) }, privateKey, 256);
  const base = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: te.encode('mentria-pair-proof'), info: te.encode('mentria-pair-proof-v1') },
    base,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify']
  );
};

export const pairProof = async (privateKey, theirPubJwk, parts) => {
  const key = await pairProofKey(privateKey, theirPubJwk);
  return b64uEnc(new Uint8Array(await crypto.subtle.sign('HMAC', key, te.encode(parts.join('|')))));
};

export const checkPairProof = async (privateKey, theirPubJwk, parts, proof) => {
  if (typeof proof !== 'string' || !proof || proof.length > 100) return false;
  try {
    const key = await pairProofKey(privateKey, theirPubJwk);
    return await crypto.subtle.verify('HMAC', key, b64uDec(proof), te.encode(parts.join('|')));
  } catch (_) {
    return false;
  }
};

const inboxProofParts = async (epkX, senderPub, recipientPub, payload) => [
  'mentria-inbox-proof-v1',
  epkX,
  await fingerprint(senderPub),
  await fingerprint(recipientPub),
  JSON.stringify([String(payload.kind || ''), String(payload.name || ''), String(payload.ring || ''), String(payload.note || ''), Number(payload.ts) || 0])
];

const sealKey = async (bits, epkX) => {
  const base = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: te.encode(epkX), info: te.encode('mentria-inbox-seal-v1') },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
};

export const sealToInbox = async (theirPubJwk, payload, myPrivateKey) => {
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const epk = await crypto.subtle.exportKey('jwk', eph.publicKey);
  const theirKey = await importPub(theirPubJwk);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirKey }, eph.privateKey, 256));
  const key = await sealKey(bits, epk.x);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = Object.assign({}, payload);
  if (myPrivateKey && body.pub) body.proof = await pairProof(myPrivateKey, theirPubJwk, await inboxProofParts(epk.x, body.pub, theirPubJwk, body));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(body)));
  return { v: 1, epk: { x: epk.x, y: epk.y }, iv: b64uEnc(iv), ct: b64uEnc(new Uint8Array(ct)) };
};

export const openInboxEnvelope = async (myPrivateKey, envelope, myPubJwk) => {
  if (!envelope || envelope.v !== 1 || !envelope.epk || !envelope.iv || !envelope.ct) return null;
  try {
    const ephKey = await importPub(envelope.epk);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ephKey }, myPrivateKey, 256));
    const key = await sealKey(bits, envelope.epk.x);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64uDec(envelope.iv) }, key, b64uDec(envelope.ct));
    const payload = JSON.parse(new TextDecoder().decode(pt));
    if (!payload || payload.v !== 1 || !payload.pub || !payload.pub.x || !payload.pub.y) return null;
    payload.verified = !!myPubJwk && await checkPairProof(myPrivateKey, payload.pub, await inboxProofParts(envelope.epk.x, payload.pub, myPubJwk, payload), payload.proof);
    return payload;
  } catch (_) {
    return null;
  }
};

export const getRequests = () => {
  const r = store() && store().get(NS, 'requests');
  return Array.isArray(r) ? r : [];
};

export const saveRequest = async (payload) => {
  const fp = await fingerprint(payload.pub);
  if (getContacts().some((c) => samePub(c.pub, payload.pub))) return null;
  const list = getRequests();
  if (list.some((r) => samePub(r.pub, payload.pub))) return null;
  const linked = validSpub(payload.spub) && await verifyLink(payload.pub, payload.spub, payload.ssig);
  const entry = {
    fp,
    name: String(payload.name || '').slice(0, 32),
    pub: { x: payload.pub.x, y: payload.pub.y },
    ring: payload.ring ? String(payload.ring).slice(0, 64) : undefined,
    note: payload.note ? String(payload.note).slice(0, 140) : undefined,
    spub: linked ? { x: payload.spub.x, y: payload.spub.y } : undefined,
    ssig: linked ? payload.ssig : undefined,
    ts: Date.now()
  };
  list.push(entry);
  if (!store().set(NS, 'requests', list.slice(-20))) return null;
  return entry;
};

export const dropRequest = (fp) => {
  const list = getRequests().filter((r) => r.fp !== fp);
  if (list.length) store().set(NS, 'requests', list);
  else store().remove(NS, 'requests');
};

export const getUnread = () => {
  const u = store() && store().get(NS, 'unread');
  return (u && typeof u === 'object') ? u : {};
};

export const setUnread = (map) => {
  store().set(NS, 'unread', map || {});
};

export const getProfile = () => {
  const p = store() && store().get(NS, PROFILE_KEY);
  return (p && typeof p.name === 'string') ? p : { name: '' };
};

export const setProfile = (profile) => {
  const name = String(profile.name || '').trim().slice(0, 32);
  store().set(NS, PROFILE_KEY, { name });
  return { name };
};

export const getContacts = () => {
  const c = store() && store().get(NS, CONTACTS_KEY);
  return Array.isArray(c) ? c : [];
};

const pubKey = (pub) => pub.x + '|' + pub.y;

const goneMap = () => {
  const g = store() && store().get(NS, GONE_KEY);
  return g && typeof g === 'object' && !Array.isArray(g) ? Object.assign({}, g) : {};
};

const saveGone = (g, opts) => {
  const keys = Object.keys(g).slice(-MAX_GONE);
  store().set(NS, GONE_KEY, Object.fromEntries(keys.map((k) => [k, g[k]])), opts);
};

const okRev = (v) => Number.isInteger(v) && v > 0 && v <= MAX_REV;
const revOf = (c) => (c && okRev(c.rev) ? c.rev : 1);

export const contactByPub = (pub) => getContacts().find((c) => samePub(c.pub, pub)) || null;

export const addContact = async (payload) => {
  if (!payload || !payload.pub || !payload.pub.x || !payload.pub.y) throw new Error('bad contact code');
  const fp = await fingerprint(payload.pub);
  const linked = validSpub(payload.spub) && await verifyLink(payload.pub, payload.spub, payload.ssig);
  const contacts = getContacts();
  let entry = contacts.find((c) => samePub(c.pub, payload.pub));
  if (entry) {
    if (typeof payload.annTs === 'number' && payload.annTs <= (entry.annTs || 0)) return entry;
    entry.name = String(payload.name || entry.name || '').slice(0, 32);
    if (payload.ring) entry.ring = String(payload.ring).slice(0, 64);
    if (linked) { entry.spub = { x: payload.spub.x, y: payload.spub.y }; entry.ssig = payload.ssig; delete entry.keyDiff; }
    if (typeof payload.annTs === 'number') delete entry.waiting;
  } else {
    entry = {
      fp,
      name: String(payload.name || '').slice(0, 32),
      pub: { x: payload.pub.x, y: payload.pub.y },
      ring: payload.ring ? String(payload.ring).slice(0, 64) : undefined,
      spub: linked ? { x: payload.spub.x, y: payload.spub.y } : undefined,
      ssig: linked ? payload.ssig : undefined,
      addedAt: Date.now(),
      rev: (goneMap()[pubKey(payload.pub)] || 0) + 1
    };
    contacts.push(entry);
  }
  if (typeof payload.annTs === 'number' && payload.annTs > (entry.annTs || 0)) entry.annTs = payload.annTs;
  if (!store().set(NS, CONTACTS_KEY, contacts)) throw new Error('storage-full');
  return entry;
};

export const setWaiting = (fp, on) => {
  const contacts = getContacts();
  const c = contacts.find((x) => x.fp === fp);
  if (!c || !!c.waiting === !!on) return false;
  if (on) c.waiting = true;
  else delete c.waiting;
  return store().set(NS, CONTACTS_KEY, contacts) === true;
};

const COORD = /^[A-Za-z0-9_-]{43}$/;
const RING = /^[A-Za-z0-9_-]{20,64}$/;
const okCoords = (p) => !!p && COORD.test(p.x) && COORD.test(p.y);
const stampOf = (v, now) => Math.min(Math.max(Number(v) || 0, 0), now);

export const contactsForDevices = () => ({
  list: getContacts().filter((c) => okCoords(c.pub)).slice(0, MAX_SHARED).map((c) => ({
    name: c.name || '', pub: { x: c.pub.x, y: c.pub.y }, ring: c.ring, spub: c.ssig ? c.spub : undefined, ssig: c.ssig, addedAt: c.addedAt || 0, rev: revOf(c), annTs: c.annTs || 0, waiting: c.waiting ? true : undefined
  })),
  gone: goneMap()
});

const cleanShared = async (raw, now) => {
  if (!raw || typeof raw !== 'object' || !okCoords(raw.pub)) return null;
  const pub = { x: raw.pub.x, y: raw.pub.y };
  const linked = validSpub(raw.spub) && typeof raw.ssig === 'string' && await verifyLink(pub, raw.spub, raw.ssig);
  return {
    fp: await fingerprint(pub),
    name: String(raw.name || '').slice(0, 32),
    pub,
    ring: RING.test(raw.ring) ? raw.ring : undefined,
    spub: linked ? { x: raw.spub.x, y: raw.spub.y } : undefined,
    ssig: linked ? raw.ssig : undefined,
    addedAt: stampOf(raw.addedAt, now),
    rev: revOf(raw),
    annTs: stampOf(raw.annTs, now),
    waiting: raw.waiting === true ? true : undefined
  };
};

const joinContact = (cur, inc) => {
  const newer = inc.annTs > (cur.annTs || 0);
  const pick = (k) => (newer ? inc[k] || cur[k] : cur[k] || inc[k]);
  const out = Object.assign({}, cur, { name: pick('name') || '' });
  const ring = pick('ring');
  if (ring) out.ring = ring;
  if (inc.spub && cur.spub) {
    if (samePub(cur.spub, inc.spub)) { delete out.keyDiff; if (!cur.ssig) out.ssig = inc.ssig; }
    else out.keyDiff = true;
  } else if (inc.spub) {
    out.spub = inc.spub;
    out.ssig = inc.ssig;
  }
  if (revOf(inc) > revOf(cur)) out.rev = revOf(inc);
  if (newer) out.annTs = inc.annTs;
  if (!(cur.waiting && inc.waiting)) delete out.waiting;
  return out;
};

export const takeContacts = async (data) => {
  if (!data || typeof data !== 'object' || !Array.isArray(data.list)) return false;
  const now = Date.now();
  const incoming = [];
  for (const raw of data.list.slice(0, MAX_SHARED)) {
    const c = await cleanShared(raw, now);
    if (c) incoming.push(c);
  }
  const opts = { remote: true, mtime: now };
  const gone = goneMap();
  let goneChanged = false;
  const theirs = data.gone && typeof data.gone === 'object' && !Array.isArray(data.gone) ? data.gone : {};
  for (const k of Object.keys(theirs).slice(0, MAX_GONE)) {
    if (!/^[A-Za-z0-9_-]{43}\|[A-Za-z0-9_-]{43}$/.test(k) || !okRev(theirs[k]) || theirs[k] <= (gone[k] || 0)) continue;
    const rev = theirs[k];
    delete gone[k];
    gone[k] = rev;
    goneChanged = true;
  }
  const before = getContacts();
  const merged = before.slice();
  for (const inc of incoming) {
    const i = merged.findIndex((c) => samePub(c.pub, inc.pub));
    if (i >= 0) merged[i] = joinContact(merged[i], inc);
    else merged.push(JSON.parse(JSON.stringify(inc)));
  }
  const after = merged.filter((c) => !hasPub(c) || revOf(c) > (gone[pubKey(c.pub)] || 0));
  let changed = false;
  if (JSON.stringify(after) !== JSON.stringify(before)) {
    if (!store().set(NS, CONTACTS_KEY, after, opts)) return false;
    changed = true;
  }
  if (goneChanged) saveGone(gone, opts);
  const requests = getRequests();
  const open = requests.filter((r) => !after.some((c) => samePub(c.pub, r.pub)));
  if (open.length !== requests.length) {
    store().set(NS, 'requests', open, opts);
    changed = true;
  }
  return changed;
};

const hasPub = (item) => !!(item && item.pub && item.pub.x && item.pub.y);
const has = (map, k) => Object.prototype.hasOwnProperty.call(map, k);
const maxOf = (a, b, k) => Math.max((a && a[k]) || 0, (b && b[k]) || 0);
const MERGE = {
  unread: (a, b) => ({ n: maxOf(a, b, 'n'), lastTs: maxOf(a, b, 'lastTs') }),
  missed: (a, b) => ({ n: maxOf(a, b, 'n'), ts: maxOf(a, b, 'ts') }),
  sentlog: (a, b) => Array.from(new Set([].concat(Array.isArray(b) ? b : [], Array.isArray(a) ? a : []))).slice(-300)
};

export const migrateFingerprints = async () => {
  const contacts = getContacts();
  const requests = getRequests();
  const fps = new Map();
  for (const item of contacts.concat(requests)) {
    if (!hasPub(item) || fps.has(pubKey(item.pub))) continue;
    const symbols = await fpSymbols(item.pub);
    fps.set(pubKey(item.pub), { fp: fpFrom(symbols, false), old: fpFrom(symbols, true) });
  }
  const moves = new Map();
  const fixList = (list) => {
    const out = [];
    let changed = false;
    for (const item of list) {
      const f = hasPub(item) ? fps.get(pubKey(item.pub)) : null;
      if (!f) { out.push(item); continue; }
      [item.fp, f.old].forEach((from) => { if (typeof from === 'string' && from !== f.fp) moves.set(from, f.fp); });
      const twin = out.find((o) => hasPub(o) && samePub(o.pub, item.pub));
      if (twin) {
        if (!twin.name && item.name) twin.name = item.name;
        if (!twin.ring && item.ring) twin.ring = item.ring;
        changed = true;
        continue;
      }
      if (item.fp !== f.fp) { item.fp = f.fp; changed = true; }
      out.push(item);
    }
    return { out, changed };
  };
  const fixedContacts = fixList(contacts);
  const fixedRequests = fixList(requests);
  if (fixedContacts.changed && !store().set(NS, CONTACTS_KEY, fixedContacts.out)) return;
  if (fixedRequests.changed) store().set(NS, 'requests', fixedRequests.out);
  fixedContacts.out.concat(fixedRequests.out).forEach((item) => { if (item && item.fp) moves.delete(item.fp); });
  if (!moves.size) return;
  for (const key of Object.keys(MERGE)) {
    const map = store().get(NS, key);
    if (!map || typeof map !== 'object' || Array.isArray(map)) continue;
    let changed = false;
    moves.forEach((to, from) => {
      if (!has(map, from)) return;
      map[to] = has(map, to) ? MERGE[key](map[to], map[from]) : map[from];
      delete map[from];
      changed = true;
    });
    if (changed) store().set(NS, key, map);
  }
};

export const removeContact = (fp) => {
  const gone = goneMap();
  for (const c of getContacts()) {
    if (c.fp !== fp || !hasPub(c)) continue;
    const k = pubKey(c.pub);
    const rev = Math.max(revOf(c), gone[k] || 0) + 1;
    delete gone[k];
    gone[k] = rev;
  }
  saveGone(gone);
  const contacts = getContacts().filter((c) => c.fp !== fp);
  if (contacts.length) store().set(NS, CONTACTS_KEY, contacts);
  else store().remove(NS, CONTACTS_KEY);
};

export const encodeContactCode = (profile, pubJwk, ring, link) => {
  const payload = { v: 1, name: profile.name || '', pub: { x: pubJwk.x, y: pubJwk.y } };
  if (ring) payload.ring = ring;
  if (link && validSpub(link.spub) && typeof link.s === 'string') { payload.spub = { x: link.spub.x, y: link.spub.y }; payload.ssig = link.s; }
  return 'MC1.' + b64uEnc(te.encode(JSON.stringify(payload)));
};

export const findContactCode = (text) => {
  const found = String(text == null ? '' : text).match(/MC1\.[A-Za-z0-9_-]*/g) || [];
  return found.reduce((best, x) => (x.length > best.length ? x : best), '');
};

export const contactLink = (origin, code) => String(origin || '').replace(/\/+$/, '') + '/comms/#add=' + code;

export const parseContactLink = (hash) => {
  const m = /^#add=(.+)$/.exec(String(hash || ''));
  if (!m) return null;
  return (findContactCode(m[1]) || m[1]).slice(0, 4000);
};

export const decodeContactCode = (code) => {
  const raw = findContactCode(code);
  if (!raw) throw new Error('not a contact code');
  const json = new TextDecoder().decode(b64uDec(raw.slice(4)));
  const payload = JSON.parse(json);
  const pub = payload && payload.v === 1 ? payload.pub : null;
  if (!pub || typeof pub.x !== 'string' || typeof pub.y !== 'string') throw new Error('bad contact code');
  const out = { v: 1, name: typeof payload.name === 'string' ? payload.name : '', pub: { x: pub.x, y: pub.y } };
  if (typeof payload.ring === 'string') out.ring = payload.ring;
  if (validSpub(payload.spub) && typeof payload.ssig === 'string') { out.spub = { x: payload.spub.x, y: payload.spub.y }; out.ssig = payload.ssig; }
  return out;
};
