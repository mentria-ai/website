import { holdAwake } from './mentria-wake.js';
import { savePieces, clearMirrorStore } from './mentria-model-cache.js';

const CACHE = 'mentria-models';
const TRACKER = 'wss://relay.mentria.ai/tracker';
const PEERS_KEY = 'mentria-p2p-peers';

export function peersEnabled() {
  try { return localStorage.getItem(PEERS_KEY) === 'on'; } catch (_) { return false; }
}
export function setPeersEnabled(on) {
  try { localStorage.setItem(PEERS_KEY, on ? 'on' : 'off'); } catch (_) {}
}
const STALL_MS = 45000;
export const PREFETCH_MS = 480000;

let client = null;
let manifestPromise = null;
const active = new Map();
const BUSY_LOCK = 'mentria-mirror-busy';

function markBusy() {
  let free = () => {};
  if (!navigator.locks) return Promise.resolve(free);
  const until = new Promise((resolve) => { free = resolve; });
  return new Promise((resolve) => {
    navigator.locks.request(BUSY_LOCK, { mode: 'shared' }, () => { resolve(free); return until; }).catch(() => resolve(() => {}));
  });
}

export async function clearLeftovers() {
  if (!navigator.locks) return;
  try { await navigator.locks.request(BUSY_LOCK, { ifAvailable: true }, (lock) => (lock ? clearMirrorStore() : null)); } catch (_) {}
}

let fetching = null;
let halted = false;

export function stopPrefetch() {
  halted = true;
  const torrent = fetching;
  fetching = null;
  if (torrent) { try { torrent.destroy({ destroyStore: true }); } catch (_) {} }
  return Promise.allSettled(Array.from(active.values()));
}

function loadManifest() {
  if (!manifestPromise) {
    manifestPromise = fetch('/assets/models-manifest.json')
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}));
  }
  return manifestPromise;
}

const TURN_CRED_URL = 'https://relay.mentria.ai/turn-cred';
const FALLBACK_ICE = [{ urls: 'stun:turn.mentria.ai:3478' }];

async function iceServers() {
  try {
    const r = await fetch(TURN_CRED_URL, { cache: 'no-store' });
    if (!r.ok) throw new Error('status ' + r.status);
    const data = await r.json();
    return data.iceServers || FALLBACK_ICE;
  } catch (_) {
    return FALLBACK_ICE;
  }
}

async function getClient() {
  if (!client) {
    const [mod, ice] = await Promise.all([import('/assets/js/webtorrent.min.js'), iceServers()]);
    const WT = mod.default || window.WebTorrent;
    client = new WT({ tracker: { rtcConfig: { iceServers: ice } } });
  }
  return client;
}

function baseName(url) {
  try { return decodeURIComponent(new URL(url, location.href).pathname.split('/').pop()); }
  catch (_) { return String(url).split('/').pop(); }
}

export async function entryFor(url) {
  const man = await loadManifest();
  return man[baseName(url)] || null;
}

export function canTorrent(bytes) {
  if (typeof RTCPeerConnection === 'undefined') return false;
  if (navigator.connection && navigator.connection.saveData) return false;
  return memoryAllows(bytes);
}

export async function shardCached(url) {
  try {
    const c = await caches.open(CACHE);
    const sep = url.includes('?') ? '&' : '?';
    if (await c.match(url + sep + 'mentria_seg=meta')) return true;
    if (await c.match(url)) return true;
  } catch (_) {}
  return false;
}

export async function sha256Hex(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function memoryAllows(bytes) {
  return bytes <= Math.min(2 * 1024 * 1024 * 1024, (navigator.deviceMemory || 4) * 0.30 * 1e9);
}

async function saveDownload(torrent, entry, url, cancelled) {
  const file = torrent.files[0];
  if (entry.sha256 && memoryAllows(file.length)) {
    if ((await sha256Hex(await file.arrayBuffer())) !== entry.sha256) {
      throw Object.assign(new Error('p2p integrity check failed: sha256 mismatch'), { mismatch: true });
    }
  }
  await savePieces(url, file.length, (from, to) => file.arrayBuffer({ start: from, end: to - 1 }), { cancelled });
}

function drop(torrent, destroyStore) {
  return new Promise((resolve) => {
    setTimeout(resolve, 4000);
    try { torrent.destroy({ destroyStore }, () => resolve()); } catch (_) { resolve(); }
  });
}

async function shareSaved(cl, entry, url) {
  const [{ blobs, totalBytes }, tbuf] = await Promise.all([
    segmentBlobs(url),
    fetch(entry.torrent).then((r) => r.arrayBuffer())
  ]);
  const torrent = await new Promise((resolve, reject) => {
    const t = cl.add(new Uint8Array(tbuf), { announce: [TRACKER], store: makeCacheStore(blobs, totalBytes), skipVerify: true });
    t.on('ready', () => resolve(t));
    t.on('error', reject);
  });
  torrent.mentriaPath = entry.torrent;
  torrent.mentriaFromCache = true;
  return torrent;
}

async function addTorrent(torrentPath, withPeers) {
  const cl = await getClient();
  const existing = cl.torrents.find((t) => t.mentriaPath === torrentPath);
  if (existing) return existing;
  const tbuf = new Uint8Array(await (await fetch(torrentPath)).arrayBuffer());
  const opts = withPeers ? { announce: [TRACKER] } : {};
  const torrent = await new Promise((resolve, reject) => {
    const t = cl.add(tbuf, opts);
    t.on('ready', () => resolve(t));
    t.on('error', reject);
  });
  torrent.mentriaPath = torrentPath;
  return torrent;
}

export function ensureShardViaP2P(url, onStatus) {
  if (active.has(url)) return active.get(url);
  const run = (async () => {
    const entry = await entryFor(url);
    if (!entry) return { skipped: 'no-torrent' };
    if (!peersEnabled()) return { skipped: 'private-mode' };
    if (!canTorrent(entry.bytes)) return { skipped: 'gated' };
    if (await shardCached(url)) return { skipped: 'cached' };
    const free = await markBusy();
    try { return await fetchShard(url, entry, onStatus); } finally { free(); }
  })();
  active.set(url, run);
  run.catch(() => {}).finally(() => { if (active.get(url) === run) active.delete(url); });
  return run;
}

async function fetchShard(url, entry, onStatus) {
  const torrent = await addTorrent(entry.torrent, peersEnabled());
  if (halted) { try { torrent.destroy(); } catch (_) {} return { skipped: 'stopped' }; }
  fetching = torrent;
  let lastBytes = 0;
  let lastMove = Date.now();
  const finished = new Promise((resolve, reject) => {
    if (torrent.done) resolve();
    torrent.on('done', resolve);
    torrent.on('error', reject);
    torrent.on('close', () => reject(new Error('closed')));
    const iv = setInterval(() => {
      if (torrent.downloaded > lastBytes) { lastBytes = torrent.downloaded; lastMove = Date.now(); }
      else if (Date.now() - lastMove > STALL_MS) { clearInterval(iv); reject(new Error('stalled')); return; }
      if (onStatus) onStatus({ progress: torrent.progress, peers: torrent.numPeers, downSpeed: torrent.downloadSpeed, upBytes: torrent.uploaded, done: torrent.done });
      if (torrent.done) clearInterval(iv);
    }, 1000);
  });
  try { await finished; }
  catch (err) {
    await drop(torrent, true);
    return { skipped: 'stalled' };
  } finally {
    if (fetching === torrent) fetching = null;
  }
  const bytes = torrent.files[0].length;
  try {
    await saveDownload(torrent, entry, url, () => halted);
  } catch (err) {
    await drop(torrent, true);
    throw err;
  }
  if (onStatus) onStatus({ progress: 1, peers: torrent.numPeers, upBytes: torrent.uploaded, done: true });
  await drop(torrent, true);
  if (halted) return { p2p: true, bytes, seeding: false };
  const seeding = await shareSaved(await getClient(), entry, url).then(() => true, () => false);
  return { p2p: true, bytes, seeding };
}

export async function prefetchTier(Tiers, tierId, opts) {
  const release = holdAwake();
  try {
    return await fetchTier(Tiers, tierId, opts);
  } finally {
    release();
  }
}

async function fetchTier(Tiers, tierId, opts) {
  const o = typeof opts === 'function' ? { onStatus: opts } : (opts || {});
  const t = Tiers.TIERS[tierId];
  if (!t) return { skipped: 'unknown-tier' };
  if (!peersEnabled()) return { skipped: 'private-mode' };
  const base = await Tiers.resolveBase(t);
  const files = t.shards.slice();
  if (o.vision && t.visionShards) files.push(...t.visionShards);
  const out = [];
  halted = false;
  for (const [i, shard] of files.entries()) {
    if (halted) break;
    const pictures = i >= t.shards.length;
    const at = pictures ? i - t.shards.length : i;
    const total = pictures ? files.length - t.shards.length : t.shards.length;
    out.push(await ensureShardViaP2P(base + shard, o.onStatus && ((st) => o.onStatus(Object.assign({}, st, { pictures, loaded: at + (st.progress || 0), total })))));
  }
  return { base, results: out };
}

const HF_BASE = 'https://huggingface.co/mentriaai/';
const CDN_BASE = 'https://cdn.mentria.ai/models/';

export async function findCachedUrl(name) {
  const man = await loadManifest();
  const entry = man[name];
  if (!entry) return null;
  const candidates = [];
  for (const repo of [entry.repo].concat(entry.also || [])) candidates.push(CDN_BASE + repo + '/' + name, HF_BASE + repo + '/resolve/main/' + name);
  try {
    const c = await caches.open(CACHE);
    for (const u of candidates) {
      const sep = u.includes('?') ? '&' : '?';
      if (await c.match(u + sep + 'mentria_seg=meta')) return u;
    }
  } catch (_) {}
  return null;
}

async function homeFor(name, man) {
  const repo = man[name].repo;
  const bases = [CDN_BASE + repo + '/', HF_BASE + repo + '/resolve/main/'];
  const siblings = Object.keys(man).filter((n) => n !== name && man[n].repo === repo);
  for (const base of bases) for (const s of siblings) if (await shardCached(base + s)) return base + name;
  return bases[0] + name;
}

async function segmentBlobs(url) {
  const c = await caches.open(CACHE);
  const sep = url.includes('?') ? '&' : '?';
  const meta = await (await c.match(url + sep + 'mentria_seg=meta')).json();
  const blobs = [];
  for (let k = 0; k < meta.segments; k++) {
    const res = await c.match(url + sep + 'mentria_seg=' + k);
    if (!res) throw new Error('missing segment ' + k);
    blobs.push(await res.blob());
  }
  return { blobs, totalBytes: meta.totalBytes };
}

function makeCacheStore(blobs, totalBytes) {
  return class CacheBackedStore {
    constructor(chunkLength) {
      this.chunkLength = chunkLength;
      this.length = totalBytes;
      this.overlay = new Map();
    }
    get(index, opts, cb) {
      if (typeof opts === 'function') { cb = opts; opts = null; }
      const start = index * this.chunkLength + ((opts && opts.offset) || 0);
      const wanted = (opts && opts.length) || Math.min(this.chunkLength, this.length - index * this.chunkLength) - ((opts && opts.offset) || 0);
      if (this.overlay.has(index)) {
        const buf = this.overlay.get(index);
        cb(null, buf.subarray(((opts && opts.offset) || 0), ((opts && opts.offset) || 0) + wanted));
        return;
      }
      const parts = [];
      for (let k = 0, at = 0; k < blobs.length && at < start + wanted; at += blobs[k].size, k++) {
        const a = Math.max(start, at), b = Math.min(start + wanted, at + blobs[k].size);
        if (b > a) parts.push(blobs[k].slice(a - at, b - at));
      }
      if (!parts.length) { cb(new Error('segment out of range')); return; }
      new Blob(parts).arrayBuffer().then(
        (ab) => cb(null, new Uint8Array(ab)),
        (err) => cb(err)
      );
    }
    put(index, buf, cb) { this.overlay.set(index, buf); if (cb) cb(null); }
    close(cb) { if (cb) cb(null); }
    destroy(cb) { this.overlay.clear(); if (cb) cb(null); }
  };
}

export async function seedShard(name, onStatus) {
  const man = await loadManifest();
  const entry = man[name];
  if (!entry) throw new Error('unknown shard: ' + name);
  const cl = await getClient();
  let torrent = cl.torrents.find((t) => t.mentriaPath === entry.torrent);
  let saved = !!(torrent && torrent.mentriaFromCache);
  let failed = null;
  let stopped = false;
  let free = () => {};
  if (!torrent) {
    const cachedUrl = await findCachedUrl(name);
    if (cachedUrl) {
      torrent = await shareSaved(cl, entry, cachedUrl);
      saved = true;
    } else {
      free = await markBusy();
      try { torrent = await addTorrent(entry.torrent, true); } catch (err) { free(); throw err; }
    }
  }
  const report = () => {
    if (!onStatus || stopped) return;
    onStatus({ progress: torrent.progress, peers: torrent.numPeers, downSpeed: torrent.downloadSpeed, upSpeed: torrent.uploadSpeed, upBytes: torrent.uploaded, done: torrent.done, saved, failed });
  };
  const keep = async () => {
    if (stopped || saved) return;
    const release = holdAwake();
    try {
      const url = await homeFor(name, man);
      await saveDownload(torrent, entry, url, () => stopped);
      saved = true;
      if (stopped) return;
      const first = torrent;
      await drop(first, true);
      free();
      const again = await shareSaved(cl, entry, url);
      if (stopped) drop(again, false);
      else torrent = again;
    } catch (err) {
      if (err && err.cancelled) return;
      console.warn('[mentria-p2p] could not keep ' + name, err);
      if (!saved) failed = err && err.mismatch ? 'mismatch' : 'unsaved';
      if (err && err.mismatch) { await drop(torrent, true); }
    } finally {
      release();
      report();
    }
  };
  if (!saved) {
    if (torrent.done) keep();
    else torrent.on('done', keep);
  }
  const iv = setInterval(report, 1000);
  return { stop: () => { stopped = true; clearInterval(iv); drop(torrent, failed === 'unsaved').then(free); } };
}

if (typeof window !== 'undefined') window.MentriaP2PModels = { ensureShardViaP2P, prefetchTier, seedShard, shardCached, entryFor, canTorrent, peersEnabled, setPeersEnabled };
