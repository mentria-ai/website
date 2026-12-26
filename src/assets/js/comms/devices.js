import { signBody, verifyBody, sigFingerprint, validSpub } from '/assets/js/comms/sign.js';

export const MAX_DEVICES = 32;
const MAX_REMOVED = 256;
const MAX_PARTING = 16;
const INVITE_MS = 15 * 60 * 1000;
export const MAX_JUMP = 64;
const JOIN_KEEP_MS = 7 * 24 * 3600 * 1000;
const MAX_JOINS = 16;

const b64uEnc = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const samePub = (a, b) => validSpub(a) && validSpub(b) && a.x === b.x && a.y === b.y;
const te = new TextEncoder();
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

const bare = (e) => ({
  sigFp: String(e.sigFp),
  spub: { x: e.spub.x, y: e.spub.y },
  dh: { x: e.dh.x, y: e.dh.y },
  name: String(e.name || '').slice(0, 40),
  kind: String(e.kind || '').slice(0, 16),
  added: Number(e.added) || 0
});
const clean = (e) => (typeof e.via === 'string' && e.via ? Object.assign(bare(e), { via: e.via.slice(0, 22) }) : bare(e));

const keyed = async (nonce, text) => {
  const key = await crypto.subtle.importKey('raw', te.encode(nonce), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64uEnc(new Uint8Array(await crypto.subtle.sign('HMAC', key, te.encode(text))));
};
const inviteId = async (nonce) => (await keyed(nonce, 'mentria-devinvite-spent-v1')).slice(0, 22);
const joinTag = (nonce, e) => keyed(nonce, ['mentria-devjoin-v1', e.sigFp, e.spub.x, e.spub.y, e.dh.x, e.dh.y].join('|'));
const tagFits = async (nonce, join) => typeof nonce === 'string' && nonce !== '' && typeof join.tag === 'string' && join.tag === await joinTag(nonce, join.entry);

const okEntry = (e) => isObj(e) && typeof e.sigFp === 'string' && validSpub(e.spub) && validSpub(e.dh);

const order = (devices) => devices.slice().sort((a, b) => (a.added - b.added) || (a.sigFp < b.sigFp ? -1 : a.sigFp > b.sigFp ? 1 : 0));

export const signList = (me, ver, devices, removed) => {
  const body = { v: 1, kind: 'mentria-devices', ver, ts: Date.now(), devices: order(devices), removed: Array.from(new Set(removed)).slice(-MAX_REMOVED), by: me.sign.sigFp };
  return signBody(me.sign.signKey, me.sign.spub, 'devices', 'v' + ver, body);
};

export const trustedFps = (list) => {
  if (!isObj(list) || !Array.isArray(list.devices)) return [];
  const removed = new Set(Array.isArray(list.removed) ? list.removed : []);
  return list.devices.map((d) => d && d.sigFp).filter((fp) => typeof fp === 'string' && !removed.has(fp));
};

const assertTrusted = (list, me) => { if (!trustedFps(list).includes(me.sign.sigFp)) throw new Error('not-trusted'); };

export const makeGenesis = async (me, entry) => {
  if (!okEntry(entry) || entry.sigFp !== me.sign.sigFp) throw new Error('bad-entry');
  return signList(me, 1, [clean(entry)], []);
};

export const withDevice = async (list, me, entry, via) => {
  assertTrusted(list, me);
  if (!okEntry(entry)) throw new Error('bad-entry');
  if ((list.removed || []).includes(entry.sigFp)) throw new Error('removed');
  if (list.devices.some((d) => d.sigFp === entry.sigFp)) return list;
  if (list.devices.length >= MAX_DEVICES) throw new Error('too-many');
  return signList(me, list.ver + 1, list.devices.concat([via ? Object.assign(bare(entry), { via }) : bare(entry)]), list.removed || []);
};

export const withoutDevice = async (list, me, sigFp) => {
  assertTrusted(list, me);
  if (sigFp === me.sign.sigFp) throw new Error('self');
  return signList(me, list.ver + 1, list.devices.filter((d) => d.sigFp !== sigFp), (list.removed || []).concat([sigFp]));
};

export const verifyList = async (list) => {
  try {
    if (!isObj(list) || list.v !== 1 || list.kind !== 'mentria-devices' || !Number.isInteger(list.ver) || list.ver < 1) return false;
    if (!Array.isArray(list.devices) || !list.devices.length || list.devices.length > MAX_DEVICES) return false;
    if (!Array.isArray(list.removed) || list.removed.length > MAX_REMOVED || typeof list.by !== 'string') return false;
    const seen = new Set();
    for (const d of list.devices) {
      if (!okEntry(d) || seen.has(d.sigFp) || list.removed.includes(d.sigFp)) return false;
      if (await sigFingerprint(d.spub) !== d.sigFp) return false;
      seen.add(d.sigFp);
    }
    const signer = list.devices.find((d) => d.sigFp === list.by);
    if (!signer) return false;
    const v = await verifyBody(list, 'devices', 'v' + list.ver);
    return !!v.ok && v.sigFp === list.by && samePub(v.spub, signer.spub);
  } catch (_) { return false; }
};

const signed = (x) => isObj(x) && Number.isInteger(x.ver) && Array.isArray(x.devices) && !x.needsSign && isObj(x.sg) && typeof x.sg.s === 'string';

export const mergeDeviceRecords = (a, b) => {
  if (!signed(a)) return signed(b) ? b : (a || b || null);
  if (!signed(b)) return a;
  if (a.ver !== b.ver) return a.ver > b.ver ? a : b;
  return a.sg.s <= b.sg.s ? a : b;
};

export const makeInvite = async (me, { ttlMs = INVITE_MS } = {}) => {
  const nonce = b64uEnc(crypto.getRandomValues(new Uint8Array(16)));
  return signBody(me.sign.signKey, me.sign.spub, 'devinvite', nonce, { v: 1, nonce, exp: Date.now() + ttlMs, by: me.sign.sigFp });
};

export const mergeInvites = (a, b) => {
  const ok = (x) => isObj(x) && typeof x.nonce === 'string' && Number.isFinite(x.exp);
  if (!ok(a)) return ok(b) ? b : null;
  if (!ok(b)) return a;
  return b.exp > a.exp ? b : a;
};

export const makeJoin = async (entry, nonce, me) => {
  if (!okEntry(entry) || entry.sigFp !== me.sign.sigFp) throw new Error('bad-entry');
  return signBody(me.sign.signKey, me.sign.spub, 'devjoin', entry.sigFp, { v: 1, entry: bare(entry), tag: nonce ? await joinTag(String(nonce), entry) : '', ts: Date.now() });
};

export const mergeJoins = (a, b, now = Date.now()) => {
  const out = {};
  for (const m of [a, b]) {
    if (!isObj(m)) continue;
    for (const [fp, j] of Object.entries(m)) {
      if (!isObj(j) || !isObj(j.entry) || j.entry.sigFp !== fp || !Number.isFinite(j.ts) || now - j.ts > JOIN_KEEP_MS) continue;
      if (!out[fp] || j.ts > out[fp].ts) out[fp] = j;
    }
  }
  const keys = Object.keys(out).sort((x, y) => out[y].ts - out[x].ts).slice(0, MAX_JOINS);
  return Object.fromEntries(keys.map((k) => [k, out[k]]));
};

const inviteOk = async (list, invite, me) => {
  if (!isObj(invite) || typeof invite.nonce !== 'string' || !invite.nonce || !(invite.exp > Date.now()) || invite.exp - Date.now() > INVITE_MS + 5000) return false;
  if (invite.by !== me.sign.sigFp || !trustedFps(list).includes(invite.by)) return false;
  const signer = list.devices.find((d) => d.sigFp === invite.by);
  const v = await verifyBody(invite, 'devinvite', invite.nonce);
  return !!v.ok && v.sigFp === invite.by && !!signer && samePub(v.spub, signer.spub);
};

const readJoin = async (list, join) => {
  if (!isObj(join) || !okEntry(join.entry)) return null;
  const entry = join.entry;
  const v = await verifyBody(join, 'devjoin', entry.sigFp);
  if (!v.ok || !samePub(v.spub, entry.spub) || v.sigFp !== entry.sigFp) return null;
  if ((list.removed || []).includes(entry.sigFp) || list.devices.some((d) => d.sigFp === entry.sigFp)) return null;
  return bare(entry);
};

export const admitJoins = async (list, joins, invite, me, spent = []) => {
  const none = { list: null, added: null, spent: false, asks: [] };
  try {
    const id = isObj(invite) && invite.nonce ? await inviteId(String(invite.nonce)) : '';
    const used = (Array.isArray(spent) ? spent : []).map((x) => x && x.nonce).filter((n) => typeof n === 'string' && n);
    if (id && list.devices.some((d) => d.via === id)) used.push(invite.nonce);
    const live = !!id && !used.includes(invite.nonce) && await inviteOk(list, invite, me);
    const claims = [];
    const asks = [];
    for (const join of Object.values(joins || {})) {
      const entry = await readJoin(list, join).catch(() => null);
      if (!entry) continue;
      if (live && await tagFits(invite.nonce, join)) { claims.push(entry); continue; }
      let again = false;
      for (const nonce of used) if (await tagFits(nonce, join)) again = true;
      asks.push({ entry, contested: again, coded: !!join.tag });
    }
    if (claims.length === 1) return { list: await withDevice(list, me, claims[0], id), added: claims[0], spent: true, asks };
    return { list: null, added: null, spent: claims.length > 1, asks: claims.map((entry) => ({ entry, contested: true, coded: true })).concat(asks) };
  } catch (_) { return none; }
};

const freshInvite = (invite, myFp) => isObj(invite) && !!invite.nonce && invite.by !== myFp && invite.exp > Date.now();

export const needsJoin = (family, joins, invite, myFp) => {
  if (trustedFps(family).includes(myFp) || (isObj(family) && (family.removed || []).includes(myFp))) return false;
  return !(isObj(joins) && joins[myFp]) || freshInvite(invite, myFp);
};

export const openJoins = (joins, trust, myFp) => {
  const inList = trustedFps(trust);
  const settled = (fp) => (fp === myFp && trust.devices.length <= 1 ? false : inList.includes(fp) || (trust.removed || []).includes(fp));
  return Object.fromEntries(Object.entries(isObj(joins) ? joins : {}).filter(([fp]) => !settled(fp)));
};

export const handleJoin = async (list, join, invite, me) => {
  const r = await admitJoins(list, [join], invite, me);
  if (r.list) return { list: r.list, consumed: true };
  return r.asks.length ? { ask: r.asks[0].entry } : {};
};

const keepsRemovals = (current, candidate) => {
  const was = new Set(current.removed || []);
  for (const fp of was) if (!(candidate.removed || []).includes(fp)) return false;
  return !candidate.devices.some((d) => was.has(d.sigFp));
};

export const keepParting = (kept, was, next) => {
  const removed = isObj(next) && Array.isArray(next.removed) ? next.removed : [];
  const before = isObj(was) && Array.isArray(was.removed) ? was.removed : [];
  const old = Object.entries(isObj(kept) ? kept : {}).filter(([fp]) => removed.includes(fp));
  const fresh = removed.filter((fp) => !before.includes(fp) && !old.some(([x]) => x === fp)).map((fp) => [fp, next]);
  return Object.fromEntries(old.concat(fresh).slice(-MAX_PARTING));
};

export const acceptList = async (current, candidate) => {
  if (!isObj(current) || !(await verifyList(candidate))) return false;
  if (candidate.ver <= current.ver || candidate.ver > current.ver + MAX_JUMP) return false;
  if (!trustedFps(current).includes(candidate.by)) return false;
  return keepsRemovals(current, candidate);
};

export const foldLists = async (current, other, me) => {
  if (!isObj(current) || !trustedFps(current).includes(me.sign.sigFp)) return null;
  if (!(await verifyList(other)) || !trustedFps(current).includes(other.by)) return null;
  if (other.ver > current.ver + MAX_JUMP) return null;
  const removed = new Set([].concat(current.removed || [], other.removed || []));
  if (removed.has(me.sign.sigFp)) return null;
  const byFp = new Map();
  for (const d of [].concat(current.devices, other.devices)) if (!removed.has(d.sigFp) && !byFp.has(d.sigFp)) byFp.set(d.sigFp, clean(d));
  const list = await signList(me, Math.max(current.ver, other.ver) + 1, Array.from(byFp.values()), Array.from(removed));
  return { list, removed: current.devices.filter((d) => removed.has(d.sigFp)).map(clean) };
};

export const canAdopt = async (current, candidate, myFp) => {
  if (!isObj(current) || current.devices.length !== 1 || current.devices[0].sigFp !== myFp || (current.removed || []).length) return null;
  if (!(await verifyList(candidate)) || candidate.by === myFp || !trustedFps(candidate).includes(myFp)) return null;
  return clean(candidate.devices.find((d) => d.sigFp === candidate.by));
};

const deviceIn = (list, sigFp) => (trustedFps(list).includes(sigFp) ? list.devices.find((d) => d.sigFp === sigFp) : null);
export const hasDevice = (list, spub) => trustedFps(list).some((fp) => samePub(deviceIn(list, fp).spub, spub));
export const isIn = (list, sigFp) => !!deviceIn(list, sigFp);

export const familyOf = async (list, myFp) => (isObj(list) && list.by !== myFp && (await verifyList(list)) ? list : null);

export const asksToJoin = (trust, family, myFp, them) => {
  if (!isIn(trust, myFp) || trust.devices.length !== 1 || (trust.removed || []).length) return false;
  if (family) return !(family.removed || []).includes(myFp) && hasDevice(family, them.spub);
  const mine = trust.devices[0].added;
  const since = Number(them.since) || 0;
  return Number(them.size) > 1 || since < mine || (since === mine && String(them.sigFp) < myFp);
};

export const takesList = async (trust, family, list, myFp, { trusted, spub } = {}) => {
  if (!isIn(trust, myFp) || !(await verifyList(list))) return false;
  if (trusted) return isIn(trust, list.by);
  const signer = await canAdopt(trust, list, myFp);
  return !!signer && samePub(signer.spub, spub) && (!family || hasDevice(family, spub));
};
