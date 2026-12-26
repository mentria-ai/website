import * as Tiers from '/assets/js/mentria-tiers.js';
import { createActivityStrip, tierInfo } from '/assets/js/mentria-activity.js';

const IS_MOBILE = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const PROBE_TIMEOUT = IS_MOBILE ? 120000 : 60000;
const PROBE_STILL_MS = 20000;
const READY_LINGER = 900;
const RUN_KEY = 'mentria-model-loading';
const PAGE_RUN = Math.random().toString(36).slice(2);
let liveEngine = null;
let parked = false;

function markLoading(on) {
  try {
    if (on) sessionStorage.setItem(RUN_KEY, JSON.stringify({ run: PAGE_RUN, path: location.pathname, at: Date.now() }));
    else sessionStorage.removeItem(RUN_KEY);
  } catch (_) {}
}

function loadWasCut() {
  try {
    const v = JSON.parse(sessionStorage.getItem(RUN_KEY) || 'null');
    if (!v || v.run === PAGE_RUN) return false;
    sessionStorage.removeItem(RUN_KEY);
    return v.path === location.pathname && Date.now() - v.at < 180000;
  } catch (_) { return false; }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', (e) => {
    markLoading(false);
    if (!e.persisted) return;
    const engines = new Set([window.__mentriaEngine, liveEngine].filter(Boolean));
    if (!engines.size) return;
    parked = true;
    window.__mentriaEngine = null;
    liveEngine = null;
    for (const eng of engines) { try { eng.terminate(); } catch (_) {} }
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && parked) location.reload();
  });
}

const DEFAULT_COPY = {
  downloading: 'Downloading the {name} model',
  keepOpen: 'Keep this page open. If you leave or press Stop, the download starts again.',
  checking: 'Checking your device…',
  testing: 'Testing the {name} model…',
  still: 'Still working — the first run compiles shaders and can take a minute or two on phones.',
  ready: '✓ {name} ready',
  degrade: '{from} isn’t supported on this device — using {to}',
  failed: 'Couldn’t run an on-device model on this device.',
  chooseTitle: 'Choose your AI model',
  chooseHint: 'The number is the model’s size. Bigger ones answer better but take longer to download. This device can run all of these, and you can switch later in AI Chat.',
  chooseTitleOne: 'Download the AI model?',
  chooseHintOne: 'The {name} model is the one that fits this device.',
  choosePitch: 'Runs on your device — free, works offline after the one-time download, and your data stays private.',
  descSmall: 'The smallest and quickest to start. Good for short questions, drafts and simple pictures.',
  descMid: 'A step up: clearer answers and fewer mistakes, for a longer download.',
  descLarge: 'Strong at longer and harder questions. Best on a recent computer.',
  descTop: 'The most capable one. Needs a computer with a strong graphics chip and 16 GB of memory or more.',
  chooseStart: 'Start here',
  chooseSaved: 'On this device',
  chooseGet: 'Download {name} · {size}',
  chooseUse: 'Use {name}',
  wordSmall: 'quick',
  wordMid: 'better',
  wordLarge: 'strong',
  wordTop: 'strongest',
  chooseNotNow: 'Not now',
  continueBg: 'Continue in background',
  stop: 'Stop',
  visionPart: 'That includes {size} for the part that reads pictures, which comes last.',
  stopAsk: 'Stop downloading the {name} model? It isn’t finished, so next time the download starts again.',
  stopYes: 'Stop the download',
  stopNo: 'Keep downloading',
  stoppedTitle: 'Stopped',
  stoppedHintLater: 'You can start again later.',
  cutTitle: 'Download stopped',
  cutHint: 'The {name} model wasn’t finished, so the download starts again from the beginning.',
  cutKept: 'The finished part of the {name} model is saved. {size} is left to download.',
  startAgain: 'Start {name} again',
  close: 'Close',
  getSmaller: 'Download the smaller {name} model',
  failedTitle: '{name} didn’t run on this device',
  failedHint: 'It may need more memory than this device can give it. A smaller model may work.',
  failedHintLater: 'You can skip for now and try again later.',
  cancel: 'Cancel',
  offlineTitle: 'You’re offline',
  offlineHint: 'The {name} model needs a connection to download. Try again when you’re back online.',
  interruptedTitle: 'Download interrupted',
  interruptedHint: 'The connection dropped while the {name} model was downloading. Your device is fine.',
  damagedTitle: 'The saved model is incomplete',
  damagedHint: 'Part of the {name} model on this device was missing, so it was removed. Your device is fine; download it again to use it.',
  tryAgain: 'Try again',
  upgradeText: 'A better {name} model is ready · {size}',
  upgradeGo: 'Download'
};

function i18nReady(ms) {
  try {
    const r = window.MentriaI18n && typeof window.MentriaI18n.ready === 'function' ? window.MentriaI18n.ready() : null;
    if (!r) return Promise.resolve();
    return Promise.race([r, new Promise((res) => setTimeout(res, ms))]);
  } catch (_) {
    return Promise.resolve();
  }
}

function say(key, vars) {
  let s = DEFAULT_COPY[key];
  try {
    if (window.MentriaI18n && window.MentriaI18n.t) {
      const v = window.MentriaI18n.t('tools.model.' + key);
      if (v != null) s = v;
    }
  } catch (_) {}
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m)) : s;
}

const SAID = new Map();
const SIZES = new Map();

function t(key, vars) {
  const out = say(key, vars && vars.size ? Object.assign({}, vars, { size: sizeText(vars.size) }) : vars);
  SAID.set(out, { key, vars });
  return out;
}

function sizeText(raw) {
  const UI = typeof window !== 'undefined' ? window.MentriaUI : null;
  const out = UI && UI.sizeLabel ? UI.sizeLabel(raw) : raw;
  SIZES.set(out, raw);
  return out;
}

function relabel() {
  const el = document.getElementById('mm-gate');
  if (!el) return;
  el.querySelectorAll('*').forEach((n) => {
    if (n.children.length) return;
    const spec = SAID.get(n.textContent);
    if (spec) n.textContent = t(spec.key, spec.vars);
    else if (SIZES.has(n.textContent)) n.textContent = sizeText(SIZES.get(n.textContent));
  });
}

if (typeof document !== 'undefined') document.addEventListener('mentria:localechange', relabel);

export const stripThink = Tiers.stripThink;

export class NoWebGpuError extends Error {
  constructor() { super('no-webgpu'); this.name = 'NoWebGpuError'; }
}

function offline() { return typeof navigator !== 'undefined' && navigator.onLine === false; }

function troubleKey(e) {
  if (Tiers.isStorageError(e)) return 'damaged';
  if (Tiers.isNetworkError(e)) return offline() ? 'offline' : 'interrupted';
  return '';
}

function plainTrouble(e) {
  const key = troubleKey(e);
  if (!key || e.name === 'ModelDownloadError') return e;
  const err = new Error(say(key + 'Title'));
  err.name = 'ModelDownloadError';
  err[key === 'damaged' ? 'storage' : 'network'] = true;
  err.cause = e;
  return err;
}

function tierName(id) { return (Tiers.TIERS[id] && Tiers.TIERS[id].name) || id; }
function tierSay(id, kind) {
  const slot = ['Top', 'Large', 'Mid', 'Small'][Tiers.TIER_CHAIN.indexOf(id)];
  return slot ? t(kind + slot) : '';
}

function ensureOverlayStyle() {
  if (document.getElementById('mm-gate-style')) return;
  const st = document.createElement('style');
  st.id = 'mm-gate-style';
  st.textContent = '.mm-gate{position:fixed;inset:0;z-index:10001;display:flex;align-items:center;justify-content:center;padding:1rem;background:rgba(0,0,0,.55);backdrop-filter:blur(4px);font-family:var(--font-mono,monospace)}.mm-gate[hidden]{display:none}.mm-gate__card{position:relative;background:var(--term-bg-raised,#0d1014);border:1px solid var(--term-border-strong,#2a3138);border-radius:var(--radius-md,10px);padding:1.1rem 1.25rem 1.15rem;width:100%;max-width:24rem;max-height:100%;overflow-y:auto;display:flex;flex-direction:column;gap:.7rem}.mm-gate__title{font-size:.9rem;color:var(--accent,#6ef3c5)}.mm-gate__strip{display:flex;flex-direction:column}.mm-gate__strip:empty{display:none}.mm-gate__strip .es{border-bottom:0;padding:.2rem 0 .3rem}.mm-gate__detail{font-size:.75rem;color:var(--term-muted,#9ba6b1);display:flex;flex-direction:column;gap:.45rem}.mm-gate__detail:empty{display:none}.mm-gate__hint-line{font-size:.72rem;color:var(--term-subtle,var(--term-muted,#9ba6b1));line-height:1.5}.mm-gate__hint-line[hidden]{display:none}.mm-gate__actions{display:flex;flex-direction:column;gap:.5rem;margin-top:.2rem}.mm-gate__actions[hidden]{display:none}.mm-gate__actions--row{flex-direction:row;align-items:stretch}.mm-gate__actions--row .mm-gate__btn{flex:1 1 auto;align-items:center;justify-content:center;text-align:center;line-height:1.35;padding:.55rem .7rem}.mm-gate__actions--row .mm-gate__btn--stop{flex:0 0 auto;min-width:5.5rem}.mm-gate__btn{font:inherit;font-size:.8rem;text-align:left;background:var(--term-bg,#0a0d10);border:1px solid var(--term-border-strong,#2a3138);color:var(--term-fg-strong,#e6edf3);padding:.6rem .8rem;border-radius:var(--radius-sm,8px);cursor:pointer;display:flex;justify-content:space-between;gap:1rem}.mm-gate__btn:hover{border-color:var(--accent,#6ef3c5);color:var(--accent,#6ef3c5)}.mm-gate__btn-size{color:var(--term-muted,#9ba6b1);font-size:.78rem;white-space:nowrap}.mm-gate__btn--tier{flex-wrap:wrap;gap:.2rem 1rem}.mm-gate__btn-desc{flex:1 0 100%;font-size:.72rem;line-height:1.45;color:var(--term-muted,#9ba6b1)}.mm-gate__tiers{display:flex;flex-direction:column;gap:.4rem}.mm-gate__tier{align-items:baseline;gap:.2rem .5rem}.mm-gate__tier .mm-gate__btn-size{margin-left:auto}.mm-gate__tier .mm-gate__btn-desc{padding-left:1.35rem}.mm-gate__dot{flex:0 0 auto;align-self:center;box-sizing:border-box;width:.85rem;height:.85rem;border:1.5px solid var(--term-muted,#9ba6b1);border-radius:50%}.mm-gate__tier[aria-checked=true]{border-color:var(--accent,#6ef3c5);background:rgba(110,243,197,.07);color:var(--term-fg-strong,#e6edf3)}.mm-gate__tier[aria-checked=true] .mm-gate__dot{border:.27rem solid var(--accent,#6ef3c5)}.mm-gate__tier--one{cursor:default}.mm-gate__tier--one:hover{border-color:var(--term-border-strong,#2a3138);color:var(--term-fg-strong,#e6edf3)}.mm-gate__tier--one .mm-gate__btn-desc{padding-left:0}.mm-gate__word{color:var(--term-muted,#9ba6b1)}.mm-gate__start{font-size:.66rem;line-height:1.3;padding:.1rem .45rem;border-radius:999px;background:var(--accent,#6ef3c5);color:#062018;font-weight:600;white-space:nowrap}.mm-gate__btn--go{justify-content:center;text-align:center;font-weight:600;background:var(--accent,#6ef3c5);border-color:var(--accent,#6ef3c5);color:#062018}.mm-gate__btn--go:hover{color:#062018;background:#8ff7d3}.mm-gate__foot{position:sticky;bottom:-1.15rem;display:flex;flex-direction:column;gap:.5rem;margin:0 -1.25rem -1.15rem;padding:.35rem 1.25rem 1.15rem;background:var(--term-bg-raised,#0d1014)}.mm-gate__btn--stop{color:var(--syn-pink,#f472b6);border-color:rgba(244,114,182,.5)}.mm-gate__btn--stop:hover{border-color:var(--syn-pink,#f472b6);color:var(--syn-pink,#f472b6)}.mm-gate__pitch{color:var(--term-fg-strong,#e6edf3)}.mm-gate__hint{color:var(--term-muted,#9ba6b1)}.mm-gate__btn--ghost{justify-content:center;color:var(--term-muted,#9ba6b1);border-style:dashed}.mm-gate__btn:focus{outline:2px solid var(--accent,#6ef3c5);outline-offset:2px}';
  document.head.appendChild(st);
}

let gateStrip = null;

function overlay() {
  let el = document.getElementById('mm-gate');
  if (el) return el;
  ensureOverlayStyle();
  el = document.createElement('div');
  el.id = 'mm-gate';
  el.className = 'mm-gate';
  el.hidden = true;
  const card = document.createElement('div');
  card.className = 'mm-gate__card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'mm-gate-title');
  const title = document.createElement('div');
  title.className = 'mm-gate__title';
  title.id = 'mm-gate-title';
  title.setAttribute('role', 'heading');
  title.setAttribute('aria-level', '2');
  const strip = document.createElement('div');
  strip.className = 'mm-gate__strip';
  const detail = document.createElement('div');
  detail.className = 'mm-gate__detail';
  detail.setAttribute('role', 'status');
  detail.setAttribute('aria-live', 'polite');
  const hint = document.createElement('div');
  hint.className = 'mm-gate__hint-line';
  hint.hidden = true;
  const actions = document.createElement('div');
  actions.className = 'mm-gate__actions';
  actions.hidden = true;
  card.append(title, strip, detail, hint, actions);
  el.appendChild(card);
  document.body.appendChild(el);
  gateStrip = createActivityStrip(strip, { panel: false, announce: false });
  return el;
}

function setTitle(el, title) { el.querySelector('.mm-gate__title').textContent = title; }
function setDetail(el, text) {
  const d = el.querySelector('.mm-gate__detail');
  d.textContent = text || '';
}
function setHint(el, text) {
  const h = el.querySelector('.mm-gate__hint-line');
  h.textContent = text || '';
  h.hidden = !text;
}
function clearActions(el) {
  const a = el.querySelector('.mm-gate__actions');
  a.innerHTML = '';
  a.hidden = true;
  a.classList.remove('mm-gate__actions--row');
  return a;
}
function button(label, cls, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'mm-gate__btn' + (cls ? ' ' + cls : '');
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

function trapFocus(el, actions, onDismiss) {
  const prevFocus = document.activeElement;
  const inerted = Array.prototype.slice.call(document.body.children).filter((c) => c !== el && !c.hasAttribute('inert'));
  inerted.forEach((c) => c.setAttribute('inert', ''));
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onDismiss(); return; }
    if (e.key === 'Tab') {
      const btns = Array.prototype.slice.call(actions.querySelectorAll('button')).filter((b) => b.tabIndex >= 0);
      if (!btns.length) return;
      const first = btns[0], last = btns[btns.length - 1];
      if (!actions.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  const onBackdrop = (e) => { if (e.target === el) onDismiss(); };
  document.addEventListener('keydown', onKey);
  el.addEventListener('click', onBackdrop);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    document.removeEventListener('keydown', onKey);
    el.removeEventListener('click', onBackdrop);
    inerted.forEach((c) => c.removeAttribute('inert'));
    if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (_) {} }
  };
}

function sayStage(id, saved) {
  const el = overlay();
  const vars = { name: tierName(id) };
  setTitle(el, saved ? t('checking') : t('downloading', vars));
  setDetail(el, saved ? t('testing', vars) : t('keepOpen'));
}

function holdPage(e) {
  e.preventDefault();
  e.returnValue = '';
}

function guardLeaving(on) {
  window.removeEventListener('beforeunload', holdPage);
  if (on) window.addEventListener('beforeunload', holdPage);
}

function showCheck(candidate, ctl, info) {
  const el = overlay();
  sayStage(candidate, info.visionCached);
  setHint(el, '');
  gateStrip.setTier(info);
  gateStrip.phase('testing', { name: tierName(candidate) });
  const actions = clearActions(el);
  actions.classList.add('mm-gate__actions--row');
  actions.hidden = false;
  const dismiss = () => { ctl.background(); };
  const primary = button(t('continueBg'), 'mm-gate__btn--ghost', dismiss);
  actions.appendChild(primary);
  actions.appendChild(button(t('stop'), 'mm-gate__btn--stop', () => ctl.stop()));
  el.hidden = false;
  const release = trapFocus(el, actions, dismiss);
  primary.focus();
  return release;
}

async function sizesOf(ids, vision) {
  const out = {};
  await Promise.all(ids.map(async (id) => { out[id] = await Tiers.missingLabel(id, { vision }); }));
  return out;
}

const PRESS_GUARD_MS = 500;

function deliberate(run) {
  const from = performance.now() + PRESS_GUARD_MS;
  return () => { if (performance.now() >= from) run(); };
}

function pickTier(choices, sizes, titleText, detailNodes, startId) {
  const el = openChoice(titleText, detailNodes);
  const actions = clearActions(el);
  actions.hidden = false;
  el.hidden = false;
  const one = choices.length === 1;
  return new Promise((resolve) => {
    let done = false;
    let picked = startId;
    const finish = (id) => {
      if (done) return;
      done = true;
      actions.hidden = true;
      release();
      resolve(id);
    };
    const release = trapFocus(el, actions, () => finish('postpone'));
    const list = document.createElement('div');
    list.className = 'mm-gate__tiers';
    if (!one) {
      list.setAttribute('role', 'radiogroup');
      list.setAttribute('aria-labelledby', 'mm-gate-title');
    }
    const go = button('', 'mm-gate__btn--go', deliberate(() => finish(picked)));
    const rows = choices.map((id) => {
      const row = document.createElement(one ? 'div' : 'button');
      row.className = 'mm-gate__btn mm-gate__btn--tier mm-gate__tier' + (one ? ' mm-gate__tier--one' : '');
      if (!one) {
        row.type = 'button';
        row.setAttribute('role', 'radio');
        row.append(span('mm-gate__dot', ''));
      }
      row.append(span('mm-gate__name', tierName(id)), span('mm-gate__word', tierSay(id, 'word')));
      if (!one && id === Tiers.SMALL_TIER) row.append(span('mm-gate__start', t('chooseStart')));
      row.append(span('mm-gate__btn-size', sizes[id] ? sizeText(sizes[id]) : t('chooseSaved')), span('mm-gate__btn-desc', tierSay(id, 'desc')));
      return row;
    });
    const choose = (at, focus) => {
      picked = choices[at];
      rows.forEach((row, i) => {
        if (one) return;
        row.setAttribute('aria-checked', String(i === at));
        row.tabIndex = i === at ? 0 : -1;
      });
      go.textContent = sizes[picked] ? t('chooseGet', { name: tierName(picked), size: sizes[picked] }) : t('chooseUse', { name: tierName(picked) });
      if (focus) rows[at].focus();
    };
    rows.forEach((row, i) => {
      if (one) return;
      row.addEventListener('click', () => choose(i));
      row.addEventListener('keydown', (e) => {
        const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        choose((i + step + rows.length) % rows.length, true);
      });
    });
    list.append(...rows);
    const later = button(t('chooseNotNow'), 'mm-gate__btn--ghost', () => finish('postpone'));
    const foot = document.createElement('div');
    foot.className = 'mm-gate__foot';
    foot.append(go, later);
    actions.append(list, foot);
    const at = Math.max(0, choices.indexOf(startId));
    choose(at);
    (one ? later : rows[at]).focus();
  });
}

function openChoice(titleText, detailNodes) {
  const el = overlay();
  setTitle(el, titleText);
  setHint(el, '');
  gateStrip.hide();
  const detail = el.querySelector('.mm-gate__detail');
  detail.textContent = '';
  detailNodes.forEach((n) => detail.appendChild(n));
  return el;
}

function offerChoice(choices, sizes, titleText, detailNodes, labelFor, closeText) {
  const el = openChoice(titleText, detailNodes);
  const actions = clearActions(el);
  actions.hidden = false;
  el.hidden = false;
  return new Promise((resolve) => {
    let done = false;
    let release = null;
    const finish = (id) => {
      if (done) return;
      done = true;
      actions.hidden = true;
      if (release) release();
      resolve(id);
    };
    release = trapFocus(el, actions, () => finish('postpone'));
    choices.forEach((id) => {
      const b = button('', '', deliberate(() => finish(id)));
      b.append(span('', labelFor(id)), span('mm-gate__btn-size', sizes[id] ? sizeText(sizes[id]) : t('chooseSaved')));
      actions.appendChild(b);
    });
    const later = button(closeText || t('chooseNotNow'), 'mm-gate__btn--ghost', () => finish('postpone'));
    actions.appendChild(later);
    later.focus();
  });
}

function span(cls, text) { const s = document.createElement('span'); s.className = cls; s.textContent = text; return s; }

const UPGRADE_NOW = 'mm-upgrade-now';
const UPGRADE_LATER = 'mm-upgrade-later';
let upgradeAsked = null;

function upgradeRequested() {
  if (upgradeAsked === null) {
    try { upgradeAsked = sessionStorage.getItem(UPGRADE_NOW) === '1'; sessionStorage.removeItem(UPGRADE_NOW); } catch (_) { upgradeAsked = false; }
  }
  return upgradeAsked;
}

async function offerUpgradeBar(id, vision) {
  try { if (sessionStorage.getItem(UPGRADE_LATER)) return; } catch (_) {}
  if (document.getElementById('mm-upgrade') || document.querySelector('.m-ubar')) return;
  const size = (await sizesOf([id], vision))[id];
  const text = span('m-update__text', '');
  const go = button('', '', () => {
    try { sessionStorage.setItem(UPGRADE_NOW, '1'); } catch (_) {}
    location.reload();
  });
  go.className = 'm-update__btn';
  const x = button('×', '', () => {
    try { sessionStorage.setItem(UPGRADE_LATER, '1'); } catch (_) {}
    document.removeEventListener('mentria:localechange', paint);
    root.remove();
  });
  x.className = 'm-update__x';
  const root = document.createElement('div');
  root.id = 'mm-upgrade';
  root.className = 'm-update m-ubar';
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  root.append(text, go, x);
  function paint() {
    text.textContent = say('upgradeText', { name: tierName(id), size: sizeText(size) }).replace(/ ·/g, ' ·');
    go.textContent = say('upgradeGo');
    x.setAttribute('aria-label', say('chooseNotNow'));
    x.title = say('chooseNotNow');
  }
  paint();
  document.addEventListener('mentria:localechange', paint);
  document.body.appendChild(root);
}

async function offerTiers(choices, vision) {
  const pref = Tiers.getUserTier();
  const one = choices.length === 1;
  const smallestFirst = choices.slice().reverse();
  const cap = Tiers.getTierCap();
  const usable = choices.indexOf(pref) >= 0 && (!cap || Tiers.TIERS[pref].order <= Tiers.TIERS[cap].order);
  return pickTier(smallestFirst, await sizesOf(choices, vision), t(one ? 'chooseTitleOne' : 'chooseTitle'), [
    span('mm-gate__pitch', t('choosePitch')),
    span('mm-gate__hint', t(one ? 'chooseHintOne' : 'chooseHint', { name: tierName(choices[0]) }))
  ], usable ? pref : smallestFirst[0]);
}

async function tierChoices() {
  const d = await Tiers.decideTier();
  if (!d.tier) return [];
  const set = new Set([d.tier].concat(d.eligible || []));
  set.add(Tiers.SMALL_TIER);
  return Tiers.TIER_CHAIN.filter((id) => set.has(id));
}

async function smallerChoices(candidate) {
  const all = await tierChoices();
  const idx = Tiers.TIER_CHAIN.indexOf(candidate);
  return all.filter((id) => Tiers.TIER_CHAIN.indexOf(id) > idx);
}

function hide() {
  const el = document.getElementById('mm-gate');
  if (el) el.hidden = true;
  if (gateStrip) gateStrip.hide();
}

async function probeOnce(engine, candidate) {
  let timer;
  let stillTimer;
  let firstToken;
  const alive = new Promise((res) => { firstToken = res; });
  if (gateStrip) gateStrip.phase('testing', { name: tierName(candidate) });
  const run = engine.generate({ messages: [{ role: 'user', content: 'hi' }], maxTokens: 2, temperature: 0, enableThinking: false }, () => { firstToken(); });
  const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('validation timeout')), PROBE_TIMEOUT); });
  stillTimer = setTimeout(() => {
    const el = document.getElementById('mm-gate');
    if (el && !el.hidden) setHint(el, t('still'));
  }, PROBE_STILL_MS);
  try { await Promise.race([run, alive, timeout]); } finally { clearTimeout(timer); clearTimeout(stillTimer); }
}

async function validateRun(engine, candidate) {
  try {
    await probeOnce(engine, candidate);
  } catch (e) {
    if (!e || e.message !== 'validation timeout') throw e;
    await probeOnce(engine, candidate);
  }
}

async function adapterCached(url) {
  try {
    const c = await caches.open('mentria-models');
    const sep = url.indexOf('?') >= 0 ? '&' : '?';
    return !!((await c.match(url + sep + 'mentria_seg=meta')) || (await c.match(url)));
  } catch (_) { return false; }
}

function trackAdapters(engine) {
  if (!engine || typeof engine.swapAdapter !== 'function') return () => null;
  const swapAdapter = engine.swapAdapter.bind(engine);
  let current = null;
  engine.swapAdapter = async (spec) => {
    if (!spec || !spec.weightsUrl) return swapAdapter(spec);
    const tag = { name: spec.name || '', cached: await adapterCached(String(spec.weightsUrl)) };
    current = tag;
    try { return await swapAdapter(spec); } finally { if (current === tag) current = null; }
  };
  return () => current;
}

function requestPersistentStorage() {
  try {
    if (window.MentriaStore && window.MentriaStore.requestPersist) { window.MentriaStore.requestPersist(); return; }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (_) {}
}

export async function hostModels() {
  if (typeof navigator === 'undefined' || !navigator.gpu) return [];
  let d = null;
  try { d = await Tiers.decideTier(); } catch (_) { return []; }
  if (!d || !d.tier || (d.signals && d.signals.ios)) return [];
  const allowed = new Set([Tiers.SMALL_TIER].concat(d.eligible || []));
  const out = [];
  for (const id of Tiers.TIER_CHAIN) {
    if (!allowed.has(id) || Tiers.isLegacyTier(id)) continue;
    if (await Tiers.isTierCached(id)) out.push({ tier: id, state: 'cached' });
  }
  return out;
}

export async function ensureModel(engineFactory, opts) {
  opts = opts || {};
  if (opts.guardReload && loadWasCut()) throw new Error('load-cut-short');
  markLoading(true);
  try {
    return await loadModelFor(engineFactory, opts);
  } catch (e) {
    throw plainTrouble(e);
  } finally {
    markLoading(false);
  }
}

async function loadModelFor(engineFactory, opts) {
  const vision = !!opts.vision;
  const onProgress = opts.onProgress || null;
  const onDeviceLost = opts.onDeviceLost || null;
  const onTier = typeof opts.onTier === 'function' ? opts.onTier : null;
  const labels = {};
  const infoFor = async (id) => {
    const [cached, visionCached, sizes] = await Promise.all([Tiers.isTierCached(id), Tiers.isTierCached(id, { vision }), Tiers.fileSizes(id, { vision })]);
    return Object.assign(tierInfo(Tiers.TIERS[id], id), sizes, { cached, visionCached }, labels[id] ? { sizeLabel: labels[id] } : {});
  };
  const tellTier = async (id) => {
    const info = await infoFor(id);
    if (onTier) { try { onTier(info, id); } catch (_) {} }
    return info;
  };
  const offerUpgrade = !!opts.offerUpgrade;
  const choose = !!opts.choose;
  const cachedOnly = !!opts.cachedOnly;

  if (typeof navigator === 'undefined' || !navigator.gpu) throw new NoWebGpuError();
  await i18nReady(2500);
  await Promise.all(Tiers.TIER_CHAIN.map(async (id) => { labels[id] = await Tiers.downloadLabel(id, { vision }); }));

  let stopped = false;
  let lastEngine = null;
  const makeEngine = () => {
    if (stopped) throw new Error('stopped');
    const e = engineFactory();
    lastEngine = e;
    liveEngine = e;
    const swapping = trackAdapters(e);
    e.onProgress = (p) => {
      const tag = p && (p.stage === 'download' || p.stage === 'upload') ? swapping() : null;
      if (tag) p = Object.assign({}, p, { adapter: tag });
      else if (gateStrip) gateStrip.onProgress(p);
      if (onProgress) onProgress(p);
    };
    return e;
  };

  const attachDeviceLost = (engine, tier) => {
    engine.mentriaTier = tier;
    engine.onDeviceLost = (info) => {
      try {
        const idx = Tiers.TIER_CHAIN.indexOf(tier);
        const lower = idx >= 0 ? Tiers.TIER_CHAIN[idx + 1] : null;
        if (lower) Tiers.setTierCap(lower);
        Tiers.clearValidatedTier();
      } catch (_) {}
      if (onDeviceLost) onDeviceLost(info);
    };
    window.__mentriaEngine = engine;
    return engine;
  };

  const loadCached = async (c) => {
    await tellTier(c);
    const res = await Tiers.loadWithFallback(makeEngine, c, { vision, onFallback: (from, to) => { tellTier(to); } });
    return { engine: attachDeviceLost(res.engine, res.tier), tier: res.tier, maxSeq: res.maxSeq, decodeRoute: res.decodeRoute || null };
  };

  if (cachedOnly) {
    const asked = typeof opts.tier === 'string' && Tiers.TIERS[opts.tier] ? opts.tier : null;
    const c = opts.tier ? (asked && await Tiers.isTierCached(asked, { vision }) ? asked : null) : await Tiers.effectiveTier({ cachedOnly: true, vision });
    if (!c) throw new Error('model-not-cached');
    return loadCached(c);
  }

  const auto = !!opts.auto && !choose && !upgradeRequested();
  let candidate = null;
  if (auto) {
    const want = await Tiers.effectiveTier();
    if (!want) throw new NoWebGpuError();
    candidate = (await Tiers.isTierCached(want, { vision })) ? want : await Tiers.effectiveTier({ cachedOnly: true, vision });
    if (!candidate) throw new Error('download-postponed');
    if (Tiers.isLegacyTier(candidate)) {
      const res = await loadCached(candidate);
      offerUpgradeBar(want, vision);
      return res;
    }
  } else if (!choose && !upgradeRequested()) {
    const want = await Tiers.effectiveTier();
    if (want && !(await Tiers.isTierCached(want))) {
      const old = await Tiers.effectiveTier({ cachedOnly: true, vision });
      if (old && Tiers.isLegacyTier(old)) {
        const res = await loadCached(old);
        offerUpgradeBar(want, vision);
        return res;
      }
    }
  }

  const picked = opts.picked === true || upgradeRequested();
  let ask = choose;
  if (!auto && !choose && !picked && offerUpgrade) {
    const want = await Tiers.effectiveTier();
    if (want && !(await Tiers.isTierCached(want, { vision }))) {
      candidate = await Tiers.effectiveTier({ cachedOnly: true, vision });
      if (candidate && Tiers.isLegacyTier(candidate)) candidate = null;
      ask = !candidate;
    }
  }

  if (!auto && offerUpgrade && !candidate && (ask || (!picked && !Tiers.getUserTier()))) {
    const choices = await tierChoices();
    if (choices.length > 1 || (choices.length === 1 && !(await Tiers.isTierCached(choices[0], { vision })))) {
      const pick = await offerTiers(choices, vision);
      if (pick === 'postpone') { Tiers.holdDownloads(); hide(); throw new Error('download-postponed'); }
      if (pick) Tiers.setUserTier(pick);
    }
  }

  const only = Tiers.TIERS[opts.only] ? opts.only : null;
  if (!candidate) candidate = only || await Tiers.effectiveTier();
  if (!candidate) throw new NoWebGpuError();

  const validated = Tiers.getValidatedTier();
  const proven = validated && Tiers.TIERS[candidate].order <= Tiers.TIERS[validated].order;
  const info = await tellTier(candidate);
  const cached = info.visionCached;
  let tried = candidate;
  const nextTry = (to) => { if (!Tiers.isLegacyTier(to)) tried = to; };
  const askNext = async (choices, sizes, title, nodes, labelFor, closeText, onClose) => {
    const pick = await offerChoice(choices, sizes, title, nodes, labelFor, closeText);
    hide();
    if (pick === 'postpone') {
      if (choices.length) Tiers.holdDownloads();
      throw onClose;
    }
    if (!only) Tiers.setUserTier(pick);
    return ensureModel(engineFactory, Object.assign({}, opts, { choose: false, auto: false, picked: true }));
  };
  const smallerLabel = (sizes) => (id) => t(sizes[id] ? 'getSmaller' : 'chooseUse', { name: tierName(id) });
  const askSmaller = async (e) => {
    const smaller = only ? [] : await smallerChoices(tried);
    const sizes = await sizesOf(smaller, vision);
    const some = smaller.length > 0;
    return askNext(smaller, sizes, t('failedTitle', { name: tierName(tried) }), [
      span('mm-gate__pitch', t(some ? 'failedHint' : 'failedHintLater')),
      span('mm-gate__hint', String(e && e.message || t('failed')))
    ], smallerLabel(sizes), t(some ? 'cancel' : 'close'), some ? new Error('download-postponed') : e);
  };

  if (proven && cached) {
    hide();
    requestPersistentStorage();
    let res;
    try {
      res = await Tiers.loadWithFallback(makeEngine, candidate, { vision, only: !!only, onFallback: (from, to) => { nextTry(to); tellTier(to); } });
    } catch (e) {
      if (auto || troubleKey(e)) throw e;
      return askSmaller(e);
    }
    if (res.tier !== candidate) Tiers.clearValidatedTier();
    return { engine: attachDeviceLost(res.engine, res.tier), tier: res.tier, maxSeq: res.maxSeq, decodeRoute: res.decodeRoute || null };
  }

  let stopReject = null;
  let peers = null;
  const stopSignal = new Promise((_, rej) => { stopReject = rej; });
  stopSignal.catch(() => {});
  let release = () => {};
  let fetching = !cached;
  let current = candidate;
  const setStop = (fn) => { if (typeof opts.onStop === 'function') { try { opts.onStop(fn); } catch (_) {} } };
  const settle = () => { fetching = false; guardLeaving(false); setStop(null); };
  const ctl = {
    background: () => {
      const el = document.getElementById('mm-gate');
      if (el) el.hidden = true;
      release();
      const told = typeof opts.onBackground === 'function' && opts.onBackground();
      if (fetching && !told && window.MentriaUI && MentriaUI.toast) MentriaUI.toast(t('keepOpen'), { duration: 7000 });
    },
    ask: async () => {
      if (fetching && typeof window.mentriaConfirm === 'function') {
        const sure = await window.mentriaConfirm(t('stopAsk', { name: tierName(current) }), { ok: t('stopYes'), cancel: t('stopNo'), danger: true });
        if (!sure || !fetching) return;
      }
      ctl.stop();
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      Tiers.holdDownloads();
      if (peers) peers.stopPrefetch();
      try { lastEngine && lastEngine.terminate && lastEngine.terminate(); } catch (_) {}
      stopReject(new Error('stopped'));
    }
  };
  if (!cached && typeof window.mentriaConfirmHeavyDownload === 'function') {
    const ok = await window.mentriaConfirmHeavyDownload(sizeText(await Tiers.missingLabel(candidate, { vision })));
    if (!ok) { Tiers.holdDownloads(); hide(); throw new Error('download-postponed'); }
  }
  release = showCheck(candidate, ctl, info);
  guardLeaving(fetching);
  setStop(ctl.ask);
  if (vision && !info.cached) {
    const more = await Tiers.visionLabel(candidate);
    const el = document.getElementById('mm-gate');
    if (more && el) setHint(el, t('visionPart', { size: more }));
  }
  requestPersistentStorage();
  try {
    const P2P = await import('/assets/js/mentria-p2p-models.js');
    peers = P2P;
    if (stopped) throw new Error('stopped');
    await Promise.race([
      P2P.prefetchTier(Tiers, candidate, { vision, onStatus: (st) => {
        const p = { stage: st.pictures ? 'download-vision' : 'download', loaded: st.loaded, total: st.total, downSpeed: st.downSpeed };
        if (gateStrip) gateStrip.onProgress(p);
        if (onProgress) onProgress(p);
      } }),
      new Promise((r) => setTimeout(r, P2P.PREFETCH_MS)),
      stopSignal
    ]);
  } catch (_) {}
  if (peers) await Promise.race([peers.stopPrefetch(), stopSignal.catch(() => {})]);
  if (!cached && !stopped) {
    const now = await tellTier(candidate);
    gateStrip.setTier(now);
    fetching = !now.visionCached;
    guardLeaving(fetching);
  }
  try {
    if (stopped) throw new Error('stopped');
    if (offline() && !cached) throw Object.assign(new Error('offline'), { network: true });
    const res = await Promise.race([
      Tiers.loadWithFallback(makeEngine, candidate, {
        vision,
        only: !!only,
        aborted: () => stopped,
        validate: (engine, id) => {
          fetching = false;
          guardLeaving(false);
          sayStage(id, true);
          setHint(overlay(), '');
          return validateRun(engine, id);
        },
        onFallback: (from, to) => {
          const el = document.getElementById('mm-gate');
          current = to;
          nextTry(to);
          fetching = false;
          guardLeaving(false);
          tellTier(to).then((next) => {
            gateStrip.setTier(next);
            if (stopped || current !== to) return;
            sayStage(to, true);
            if (el) setHint(el, t('degrade', { from: tierName(from), to: tierName(to) }));
          });
          if (gateStrip) gateStrip.phase('testing', { name: tierName(to) });
        }
      }),
      stopSignal
    ]);
    Tiers.setValidatedTier(res.tier);
    settle();
    release();
    const el = document.getElementById('mm-gate');
    if (el && !el.hidden) {
      clearActions(el);
      setDetail(el, t('ready', { name: tierName(res.tier) }));
      setHint(el, '');
      gateStrip.done({ prime: t('ready', { name: tierName(res.tier) }), linger: READY_LINGER });
      await new Promise((r) => setTimeout(r, READY_LINGER));
    } else if (gateStrip) gateStrip.hide();
    hide();
    return { engine: attachDeviceLost(res.engine, res.tier), tier: res.tier, maxSeq: res.maxSeq, decodeRoute: res.decodeRoute || null };
  } catch (e) {
    const cut = fetching;
    settle();
    release();
    try { lastEngine && lastEngine.terminate && lastEngine.terminate(); } catch (_) {}
    const wasStopped = stopped || (e && e.message === 'stopped');
    const trouble = wasStopped ? '' : troubleKey(e);
    if (trouble) {
      const at = Tiers.TIERS[e.tier] ? e.tier : candidate;
      const again = await offerChoice([at], await sizesOf([at], vision), t(trouble + 'Title'), [
        span('mm-gate__pitch', t(trouble + 'Hint', { name: tierName(at) }))
      ], () => t('tryAgain'));
      hide();
      if (again !== 'postpone' && !only) Tiers.setUserTier(again);
      if (again !== 'postpone') return ensureModel(engineFactory, Object.assign({}, opts, { choose: false, auto: false, picked: true }));
      Tiers.holdDownloads();
      throw new Error('download-postponed');
    }
    if (!wasStopped) return askSmaller(e);
    const choices = [current].concat(only ? [] : await smallerChoices(current));
    const sizes = await sizesOf(choices, vision);
    const name = tierName(current);
    const size = sizes[current];
    const kept = cut && size !== (await Tiers.downloadLabel(current, { vision }));
    const smallerText = smallerLabel(sizes);
    return askNext(choices, sizes, t(cut ? 'cutTitle' : 'stoppedTitle'), [
      span('mm-gate__pitch', cut ? t(kept ? 'cutKept' : 'cutHint', { name, size }) : t('stoppedHintLater'))
    ], (id) => (id === current ? t('startAgain', { name }) : smallerText(id)), t('close'), new Error('download-postponed'));
  }
}
