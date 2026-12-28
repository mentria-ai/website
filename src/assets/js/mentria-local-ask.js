const DIST = '/assets/mentria/dist/';
const CHANNEL_NAME = 'mentria-local-ask';
const TAB = Math.random().toString(36).slice(2);
const IMAGE_MAX_SIDE = 448;
let enginePromise = null;
let engineVision = false;
let queue = Promise.resolve();
let hostGen = null;
let hostBusy = () => false;
let hostTier = '';
let hostVision = false;
const pending = new Map();
const channels = [];
let currentReq = null;
let loadReq = null;

const WAITING = 'waiting for the person to approve a download';
const DECLINED = 'declined';
const ANSWER_MS = 60000;
const QUIET_MS = 60000;
let question = null;
let declinedAt = 0;

function tr(key, fallback) {
  try {
    const I = window.MentriaI18n;
    if (I && I.t) { const v = I.t(key); if (v != null && v !== key) return v; }
  } catch (_) {}
  return fallback;
}

function progress(p) {
  if (!p) return;
  const pct = p.loaded != null && p.total > 0 ? Math.round(Math.min(1, p.loaded / p.total) * 100) : null;
  const message = (p.message || '') + (pct != null ? ' ' + pct + '%' : '');
  const req = currentReq || loadReq || {};
  emit('progress', { source: req.source || '', prompt: req.prompt || '', message: message, pct: pct, stage: p.stage || '', model: loadReq ? loadReq.model : '' });
  if (req.onProgress) { try { req.onProgress(message, pct); } catch (_) {} }
}

async function sizeOf(Tiers, id, vision) {
  const label = await Tiers.missingLabel(id, { vision: !!vision });
  return window.MentriaUI && window.MentriaUI.sizeLabel ? window.MentriaUI.sizeLabel(label) : label;
}

function wordsReady() {
  const I = window.MentriaI18n;
  const loaded = I && typeof I.ready === 'function' ? I.ready() : null;
  return Promise.race([Promise.resolve(loaded).catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
}

function consentError(status) {
  return Object.assign(new Error(status), { consent: status });
}

export function askToDownload(name, size) {
  if (typeof window.mentriaConfirm !== 'function') return Promise.reject(new Error('this page cannot ask the person about a download'));
  if (question && question.name !== name) return Promise.reject(consentError(WAITING));
  if (question) {
    emit('waiting', { source: 'agent' });
    return question.answer;
  }
  if (Date.now() - declinedAt < QUIET_MS) return Promise.reject(consentError(DECLINED));
  const fill = (s) => s.replace('{name}', name).replace('{size}', size);
  const asked = { name: name, at: Date.now() };
  asked.answer = wordsReady().then(() => window.mentriaConfirm(
    fill(tr('webmcp.ask_download', 'An AI agent wants to use the {name} model, and it isn’t on this device yet. Download it once ({size}) and keep it here?')),
    { download: true, ok: fill(tr('tools.model.chooseGet', 'Download {name} · {size}')) }
  )).then((yes) => {
    question = null;
    if (yes) return true;
    declinedAt = Date.now();
    throw consentError(DECLINED);
  });
  asked.answer.catch(() => {});
  question = asked;
  emit('waiting', { source: 'agent' });
  return asked.answer;
}

export async function orStillWaiting(work) {
  const from = Date.now();
  let timer = 0;
  const late = new Promise((_, reject) => {
    timer = setInterval(() => {
      if (question && Date.now() - Math.max(from, question.at) >= ANSWER_MS) reject(consentError(WAITING));
    }, 500);
  });
  try { return await Promise.race([work, late]); } finally { clearInterval(timer); }
}

export function agentResult(err) {
  const status = err && err.consent ? err.consent : 'failed';
  const message = status === DECLINED ? 'The person chose not to download the model. Do not ask again unless they bring it up.'
    : status === WAITING ? 'The question is on the page and nobody has answered it yet' + (document.hidden ? '; the page is in the background' : '') + '. Nothing was downloaded. Tell the person, then try again.'
    : String((err && err.message) || err);
  return { ok: false, status: status, message: message };
}

export async function agentModel() {
  const Tiers = await tiers();
  const kept = await Tiers.effectiveTier({ cachedOnly: true });
  const id = kept || Tiers.SMALL_TIER;
  const state = kept ? 'ready' : question ? WAITING : loadReq ? 'downloading' : Date.now() - declinedAt < QUIET_MS ? DECLINED : 'not downloaded';
  return { tier: id, size: await Tiers.downloadLabel(id), downloaded: !!kept, status: state };
}

async function askSmaller(Tiers, tier, err, vision, req) {
  const agent = req && req.source === 'agent';
  if ((req && req.noOffer) || Tiers.isNetworkError(err) || Tiers.isStorageError(err) || typeof window.mentriaConfirm !== 'function') return null;
  const allowed = new Set([Tiers.SMALL_TIER].concat((await Tiers.decideTier()).eligible || []));
  const cap = Tiers.getTierCap();
  const at = Tiers.TIER_CHAIN.indexOf(tier);
  const next = at < 0 ? null : Tiers.TIER_CHAIN.slice(at + 1).find((id) => allowed.has(id) && (!cap || Tiers.TIERS[id].order <= Tiers.TIERS[cap].order));
  if (!next || await Tiers.isTierCached(next, { vision: !!vision })) return null;
  if (agent) return askToDownload(Tiers.TIERS[next].name, await sizeOf(Tiers, next, vision)).then(() => next);
  const say = (key, fallback, id) => tr('tools.model.' + key, fallback).replace('{name}', Tiers.TIERS[id].name);
  const text = say('failedTitle', '{name} didn’t run on this device', tier) + '. ' + say('failedHint', 'It may need more memory than this device can give it. A smaller model may work.', tier);
  const label = say('chooseGet', 'Download {name} · {size}', next).replace('{size}', await sizeOf(Tiers, next, vision));
  return (await window.mentriaConfirm(text, { download: true, ok: label })) ? next : null;
}

async function chooseTier(Tiers, offer) {
  let current = (await Tiers.effectiveTier()) || Tiers.SMALL_TIER;
  if (current === '27b') return current;
  if (!(await Tiers.isTierCached(current))) {
    const kept = await Tiers.effectiveTier({ cachedOnly: true });
    if (kept) current = kept;
  }
  const decision = await Tiers.decideTier();
  const eligible = new Set([decision.tier].concat(decision.eligible || []));
  const cap = Tiers.getTierCap ? Tiers.getTierCap() : null;
  const capped = cap && Tiers.TIERS[cap] && Tiers.TIERS[cap].order < Tiers.TIERS['27b'].order;
  if (!eligible.has('27b') || capped) return current;
  if (await Tiers.isTierCached('27b')) { try { Tiers.setUserTier('27b'); } catch (_) {} return '27b'; }
  if (!offer || typeof window.mentriaConfirm !== 'function') return current;
  const size = await sizeOf(Tiers, '27b');
  const ok = await window.mentriaConfirm(tr('webmcp.offer_27b', "This site's AI runs best on the 27B on-device model: about {size}, downloaded once and kept on this device (tested on Apple Silicon with 16 GB+ memory and NVIDIA GPUs with 6 GB+). Download it now? Otherwise a smaller model is used.").replace('{size}', size), { download: true, ok: tr('common.download_size', 'Download {size}').replace('{size}', size) });
  if (!ok) return current;
  Tiers.setUserTier('27b');
  return (await Tiers.effectiveTier()) === '27b' ? '27b' : current;
}

export function localAskSupported() {
  return !!navigator.gpu;
}

async function tiers() {
  return import('/assets/js/mentria-tiers.js');
}

export async function modelInfo() {
  const Tiers = await tiers();
  const id = (await Tiers.isTierCached('27b')) ? '27b' : ((await Tiers.effectiveTier({ cachedOnly: true })) || (await Tiers.effectiveTier()) || Tiers.SMALL_TIER);
  const t = Tiers.TIERS[id];
  return { tier: id, sizeLabel: t ? t.sizeLabel : '', cached: await Tiers.isTierCached(id) };
}

export async function isModelCached() {
  return (await modelInfo()).cached;
}

export function debugState() {
  return { tab: TAB, hosting: !!hostGen, hostVision: hostVision, loaded: !!enginePromise, vision: engineVision, pending: pending.size, channels: channels.length };
}

function emit(phase, detail) {
  try {
    window.dispatchEvent(new CustomEvent('mentria:localask', { detail: Object.assign({ phase: phase }, detail) }));
  } catch (_) {}
}

function post(m) {
  for (const ch of channels) {
    try { ch.postMessage(m); } catch (_) {}
  }
}

export function addChannel(ch) {
  if (!ch || typeof ch.postMessage !== 'function' || typeof ch.addEventListener !== 'function') return () => {};
  channels.push(ch);
  ch.addEventListener('message', onMessage);
  if (hostGen) { try { ch.postMessage({ t: 'host', tab: TAB, tier: hostTier, vision: hostVision }); } catch (_) {} }
  return () => {
    const i = channels.indexOf(ch);
    if (i !== -1) channels.splice(i, 1);
    try { ch.removeEventListener('message', onMessage); } catch (_) {}
  };
}

export function hostWith(generate, isBusy, tier, vision) {
  hostGen = generate;
  hostBusy = typeof isBusy === 'function' ? isBusy : () => false;
  hostTier = tier || hostTier || '';
  hostVision = !!vision;
  post({ t: 'host', tab: TAB, tier: hostTier, vision: hostVision });
}

const TIER_RANK = { '0.8b': 0, 'b2-2b': 1, '2b': 1, 'b2-4b': 2, '4b': 2, 'b2-9b': 3, '27b': 4 };

function findHost(timeoutMs, needVision) {
  if (!channels.length) return Promise.resolve(null);
  return new Promise((resolve) => {
    const hosts = [];
    const onMsg = (ev) => {
      const m = ev.data || {};
      if (m.t === 'host' && m.tab !== TAB && (!m.to || m.to === TAB) && (!needVision || m.vision)) hosts.push({ tab: m.tab, rank: TIER_RANK[m.tier] || 0 });
    };
    for (const ch of channels) ch.addEventListener('message', onMsg);
    post({ t: 'who', tab: TAB });
    setTimeout(() => {
      for (const ch of channels) { try { ch.removeEventListener('message', onMsg); } catch (_) {} }
      hosts.sort((a, b) => b.rank - a.rank);
      resolve(hosts.length ? hosts[0].tab : null);
    }, timeoutMs);
  });
}

function askRemote(host, system, user, maxTokens, onToken, image, adapter, sampling) {
  return new Promise((resolve, reject) => {
    const reqId = TAB + '-' + Math.random().toString(36).slice(2);
    let timer = 0;
    const fail = (msg) => { clearTimeout(timer); pending.delete(reqId); reject(new Error(msg)); };
    const arm = (ms, msg) => { clearTimeout(timer); timer = setTimeout(() => fail(msg), ms); };
    pending.set(reqId, {
      host: host,
      ack: () => arm(180000, 'host-gone'),
      token: (m) => {
        arm(120000, 'host-gone');
        if (onToken) { try { onToken(m.token, m.full); } catch (_) {} }
      },
      done: (m) => { clearTimeout(timer); pending.delete(reqId); remoteAdapter = m.adapter == null ? null : String(m.adapter); resolve(m.answer); },
      error: (m) => fail(m.message || 'remote-error'),
      busy: () => fail('host-busy')
    });
    arm(4000, 'host-gone');
    post({ t: 'ask', to: host, from: TAB, reqId: reqId, system: system, user: user, maxTokens: maxTokens, image: image || null, adapter: adapter === undefined ? undefined : adapter, sampling: sampling || null });
  });
}

async function onMessage(ev) {
  const m = ev.data || {};
  if (m.t === 'who') {
    if (hostGen && m.tab !== TAB) post({ t: 'host', tab: TAB, to: m.tab, tier: hostTier, vision: hostVision });
    return;
  }
  if (m.t === 'gone') {
    for (const [id, p] of pending) if (p.host === m.tab) p.error({ message: 'host-gone' });
    return;
  }
  if (m.t === 'ask') {
    if (m.to !== TAB) return;
    if (!hostGen) { post({ t: 'error', reqId: m.reqId, message: 'no-host' }); return; }
    if (m.image && !hostVision) { post({ t: 'error', reqId: m.reqId, message: 'no-vision' }); return; }
    if (hostBusy()) { post({ t: 'busy', reqId: m.reqId }); return; }
    post({ t: 'ack', reqId: m.reqId });
    const run = queue.then(async () => {
      try {
        const answer = await hostGen(m.system, m.user, m.maxTokens, (token, full) => post({ t: 'token', reqId: m.reqId, token: token, full: full }), m.image || null, m.adapter, m.sampling || null);
        post({ t: 'done', reqId: m.reqId, answer: answer, adapter: activeAdapter });
      } catch (e) {
        post({ t: 'error', reqId: m.reqId, message: (e && e.message) || String(e) });
      }
    });
    queue = run.catch(() => {});
    return;
  }
  const p = pending.get(m.reqId);
  if (p && typeof p[m.t] === 'function') p[m.t](m);
}

try {
  addChannel(new BroadcastChannel(CHANNEL_NAME));
} catch (_) {}
window.addEventListener('pagehide', () => {
  if (hostGen) post({ t: 'gone', tab: TAB });
});

export async function imageToRgb(source, maxSide) {
  if (source && source.rgbHwc && source.w && source.h) return { rgbHwc: source.rgbHwc, h: source.h, w: source.w };
  const limit = maxSide || IMAGE_MAX_SIDE;
  const owned = typeof Blob !== 'undefined' && source instanceof Blob;
  const bitmap = owned ? await createImageBitmap(source) : source;
  try {
    const sw = bitmap.videoWidth || bitmap.naturalWidth || bitmap.width;
    const sh = bitmap.videoHeight || bitmap.naturalHeight || bitmap.height;
    if (!sw || !sh) throw new Error('image-empty');
    const scale = Math.min(1, limit / Math.max(sw, sh));
    const w = Math.max(32, Math.round(sw * scale / 32) * 32);
    const h = Math.max(32, Math.round(sh * scale / 32) * 32);
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const rgbHwc = new Uint8Array(w * h * 3);
    for (let i = 0, j = 0; i < data.length; i += 4, j += 3) { rgbHwc[j] = data[i]; rgbHwc[j + 1] = data[i + 1]; rgbHwc[j + 2] = data[i + 2]; }
    return { rgbHwc: rgbHwc, h: h, w: w };
  } finally {
    if (owned && bitmap.close) bitmap.close();
  }
}

function loadLocalModel(needVision) {
  if (enginePromise && needVision && !engineVision) {
    const old = enginePromise;
    enginePromise = null;
    old.then((r) => { try { r.engine.terminate(); } catch (_) {} }).catch(() => {});
  }
  if (!enginePromise) {
    engineVision = !!needVision;
    const req = currentReq;
    const agent = !!req && req.source === 'agent';
    enginePromise = (async () => {
      const [{ MentriaEngine }, Tiers] = await Promise.all([
        import(DIST + 'mentria.mjs'),
        tiers()
      ]);
      const tier = agent
        ? (await Tiers.effectiveTier({ cachedOnly: true, vision: !!needVision })) || Tiers.SMALL_TIER
        : await chooseTier(Tiers, !(req && req.noOffer));
      const cached = await Tiers.isTierCached(tier, { vision: !!needVision });
      if (agent && !cached) {
        await askToDownload(Tiers.TIERS[tier].name, await sizeOf(Tiers, tier, needVision));
        loadReq = { source: 'agent', prompt: req.prompt, model: Tiers.TIERS[tier].name };
      }
      if (window.MentriaUI && window.MentriaUI.toast) window.MentriaUI.toast(tr('webmcp.loading_model', 'Loading the on-device model for a private AI task…'));
      const make = () => {
        const e = new MentriaEngine(DIST + 'worker.mjs');
        if (window.mentriaWrapEngine) window.mentriaWrapEngine(e);
        e.onProgress = progress;
        return e;
      };
      if (!cached && !agent && typeof window.mentriaConfirmHeavyDownload === 'function') {
        const okDl = await Promise.race([window.mentriaConfirmHeavyDownload(await sizeOf(Tiers, tier, needVision)), new Promise((r) => setTimeout(() => r(false), 90000))]);
        if (!okDl) throw new Error('download-postponed');
      }
      try {
        const P2P = await import('/assets/js/mentria-p2p-models.js');
        await Promise.race([
          P2P.prefetchTier(Tiers, tier, { onStatus: (st) => progress({ stage: 'download', loaded: st.loaded, total: st.total }) }),
          new Promise((r) => setTimeout(r, P2P.PREFETCH_MS))
        ]);
        await P2P.stopPrefetch();
      } catch (_) {}
      const load = (id) => Tiers.loadWithFallback(make, id, { vision: !!needVision });
      let res;
      try { res = await load(tier); } catch (err) {
        const smaller = await askSmaller(Tiers, tier, err, needVision, req);
        if (!smaller) throw err;
        if (agent) loadReq = { source: 'agent', prompt: req.prompt, model: Tiers.TIERS[smaller].name };
        res = await load(smaller);
      }
      if (loadReq) emit('loaded', { source: 'agent', model: Tiers.TIERS[res.tier || tier].name, asked: !!currentReq });
      hostWith(localGenerate, () => false, res.tier || tier, !!needVision);
      return { engine: res.engine, maxSeq: res.maxSeq || 2048, tier: res.tier || tier, vision: !!needVision };
    })();
    enginePromise.catch((e) => {
      enginePromise = null;
      if (loadReq && !currentReq) emit('error', { source: 'agent', prompt: loadReq.prompt, message: (e && e.message) || String(e) });
    }).finally(() => { loadReq = null; });
  }
  return enginePromise;
}

async function modelFor(needVision) {
  if (currentReq && currentReq.source === 'agent') return orStillWaiting(loadLocalModel(needVision));
  try { return await loadLocalModel(needVision); } catch (e) {
    if (!e || !e.consent) throw e;
    return loadLocalModel(needVision);
  }
}

let activeAdapter = null;
let remoteAdapter = null;
let validatedEngine = null;
export function activeAdapterName() { return activeAdapter != null ? activeAdapter : remoteAdapter; }
let adapterOp = Promise.resolve();
function ensureAdapter(engine, tier, adapter) {
  const run = adapterOp.then(() => applyAdapter(engine, tier, adapter));
  adapterOp = run.catch(() => {});
  return run;
}
async function applyAdapter(engine, tier, adapter) {
  if (adapter === undefined) return activeAdapter;
  if (adapter === null) {
    if (activeAdapter) { try { await engine.unloadAdapter(activeAdapter); } catch (_) {} activeAdapter = null; }
    return null;
  }
  const name = String(adapter.name || 'adapter');
  if (activeAdapter === name) return activeAdapter;
  const Tiers = await tiers();
  if (Tiers.TIERS[tier] && Tiers.TIERS[tier].family === 'b2') return activeAdapter;
  const base = adapter.base || (Tiers.TIERS[tier] && Tiers.TIERS[tier].base) || '';
  const path = adapter.path ? String(adapter.path).replace(/\/?$/, '/') : '';
  const spec = { name: name, configUrl: adapter.configUrl || (base + path + 'adapter_config.json'), weightsUrl: adapter.weightsUrl || (base + path + 'adapter_model.safetensors') };
  if (activeAdapter && activeAdapter !== name) { try { await engine.unloadAdapter(activeAdapter); } catch (_) {} activeAdapter = null; }
  try {
    await engine.swapAdapter(spec);
  } catch (e) {
    if (!/already loaded/i.test(String(e && e.message || e))) throw e;
    try { await engine.unloadAdapter(name); } catch (_) {}
    await engine.swapAdapter(spec);
  }
  activeAdapter = name;
  return activeAdapter;
}

export function warmLocalModel(opts) {
  const o = opts || {};
  return loadLocalModel(!!o.vision).then(async (r) => {
    let adapter = activeAdapter;
    if (o.adapter !== undefined) { try { adapter = await ensureAdapter(r.engine, r.tier, o.adapter); } catch (e) { adapter = activeAdapter; } }
    return { tier: r.tier, vision: r.vision, maxSeq: r.maxSeq, adapter: adapter };
  });
}

async function localGenerate(system, user, maxTokens, onToken, image, adapter, sampling) {
  const { engine, tier } = await modelFor(!!image);
  await ensureAdapter(engine, tier, adapter);
  let out = '';
  const t = sampling && sampling.temperature > 0 ? Math.min(2, +sampling.temperature) : 0;
  const params = {
    messages: image
      ? [{ role: 'system', content: system }, { role: 'user', content: [{ type: 'image' }, { type: 'text', text: user }] }]
      : [{ role: 'system', content: system }, { role: 'user', content: user }],
    maxTokens: maxTokens || 220,
    temperature: t, topK: t > 0 ? (sampling.topK || 40) : 1, topP: t > 0 ? (sampling.topP || 0.95) : 1, repetitionPenalty: 1.0, enableThinking: false
  };
  if (image) params.images = [image];
  const prefix = !image && sampling && typeof sampling.prefix === 'string' ? sampling.prefix : '';
  if (prefix) params.assistantPrefix = prefix;
  const T = await tiers();
  await engine.generate(params, (ev) => {
    if (typeof ev.token === 'string') {
      if (validatedEngine !== engine) {
        validatedEngine = engine;
        tiers().then((T) => { if (T.setValidatedTier) T.setValidatedTier(tier); }).catch(() => {});
      }
      if (/^<\|[^|]*\|>$/.test(ev.token)) return;
      out += ev.token;
      if (onToken) { try { onToken(ev.token, T.stripThink(out)); } catch (_) {} }
    }
  });
  return T.stripThink(out.replace(/<think>[\s\S]*?<\/think>/g, '')).replace(/<\|[a-z_]+\|>/gi, '').trim();
}

async function viaHost(system, user, maxTokens, onToken, image, adapter, sampling) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const host = await findHost(350, !!image);
    if (!host) return null;
    try {
      return await askRemote(host, system, user, maxTokens, onToken, image, adapter, sampling);
    } catch (e) {
      if (e.message === 'host-gone' || e.message === 'no-vision' || e.message === 'no-host') return null;
      if (e.message !== 'host-busy') throw e;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  throw new Error('host-busy');
}

async function waitHostIdle() {
  for (let i = 0; i < 480 && hostBusy(); i++) await new Promise((r) => setTimeout(r, 250));
  if (hostBusy()) throw new Error('host-busy');
}

export function askLocal(system, user, opts) {
  const o = opts || {};
  const shown = o.display || user;
  const maxTokens = o.maxTokens || 220;
  const run = queue.then(async () => {
    emit('start', { source: o.source || '', prompt: shown });
    currentReq = { source: o.source || '', prompt: shown, onProgress: o.onProgress || null, noOffer: !!o.noOffer };
    try {
      const image = o.image ? await imageToRgb(o.image, o.imageMaxSide) : null;
      let answer = null;
      if (hostGen && !enginePromise && (!image || hostVision)) {
        await waitHostIdle();
        answer = await hostGen(system, user, maxTokens, o.onToken, image, o.adapter, o.sampling || null);
      } else if (!enginePromise || (image && !engineVision)) {
        answer = await viaHost(system, user, maxTokens, o.onToken, image, o.adapter, o.sampling || null);
      }
      if (answer == null) answer = await localGenerate(system, user, maxTokens, o.onToken, image, o.adapter, o.sampling || null);
      emit('answer', { source: o.source || '', prompt: shown, answer: answer });
      return answer;
    } catch (e) {
      emit('error', { source: o.source || '', prompt: shown, message: (e && e.message) || String(e), consent: (e && e.consent) || '' });
      throw e;
    } finally {
      currentReq = null;
    }
  });
  queue = run.catch(() => {});
  return run;
}
