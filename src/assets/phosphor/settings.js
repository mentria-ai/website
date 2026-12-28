const STORE = ['tools', 'phosphor_settings'];
const BACKUP_KEY = 'phosphor_settings';
const REPEAT_WAIT = 380;
const REPEAT_EVERY = 70;
const WAIT_MS = 10000;

export const FIELDS = {
  mouse: { min: 0.1, max: 3, step: 0.01, nudge: 0.05, def: 1 },
  pad: { min: 0.1, max: 3, step: 0.01, nudge: 0.05, def: 1 },
  touch: { min: 0.1, max: 3, step: 0.01, nudge: 0.05, def: 1 },
  gyro: { min: 0.1, max: 3, step: 0.01, nudge: 0.05, def: 1 },
  aim: { min: 0.2, max: 1.2, step: 0.01, nudge: 0.05, def: 0.75 },
  fov: { min: 90, max: 110, step: 1, nudge: 1, def: 100 },
  volume: { min: 0, max: 1, step: 0.01, nudge: 0.05, def: 0.8 },
  effects: { min: 0, max: 1, step: 0.01, nudge: 0.05, def: 0.9 },
  ambience: { min: 0, max: 1, step: 0.01, nudge: 0.05, def: 0.5 }
};

const ACTIONS = ['fire', 'aim', 'jump', 'slide', 'sprint', 'reload', 'restart', 'pause'];
const SLOT = { fire: 'fire', aim: 'ads', jump: 'jump', slide: 'crouch', sprint: 'sprint', reload: 'reload', restart: 'restart', pause: 'pause' };
export const PAD_DEFAULTS = { fire: 7, aim: 6, jump: 0, slide: 1, sprint: 10, reload: 2, restart: 3, pause: 9 };
const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'SELECT', 'START', 'L3', 'R3', '↑', '↓', '←', '→'];

const isNum = (v) => typeof v === 'number' && isFinite(v);
const hasAxis = (action) => action === 'fire' || action === 'aim';

export function emptyMap() {
  return { fireB: -1, fireA: -1, adsB: -1, adsA: -1, jumpB: -1, crouchB: -1, sprintB: -1, reloadB: -1, restartB: -1, pauseB: -1, ryAxis: -1 };
}

export function readPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = { sound: src.sound !== false };
  for (const key in FIELDS) {
    const f = FIELDS[key];
    out[key] = isNum(src[key]) ? Math.min(f.max, Math.max(f.min, src[key])) : f.def;
  }
  return out;
}

export function loadPrefs() {
  try {
    if (window.MentriaStore) return readPrefs(window.MentriaStore.get(STORE[0], STORE[1]));
    return readPrefs(JSON.parse(localStorage.getItem(BACKUP_KEY)));
  } catch (_) {
    return readPrefs(null);
  }
}

export function savePrefs(prefs) {
  try {
    if (window.MentriaStore) window.MentriaStore.set(STORE[0], STORE[1], prefs);
    else localStorage.setItem(BACKUP_KEY, JSON.stringify(prefs));
  } catch (_) {}
}

export function bound(map, action, auto) {
  const slot = SLOT[action];
  if (hasAxis(action) && map[slot + 'A'] >= 0) return { kind: 'axis', index: map[slot + 'A'] };
  if (map[slot + 'B'] >= 0) return { kind: 'button', index: map[slot + 'B'] };
  if (hasAxis(action) && auto && auto[slot] >= 0) return { kind: 'axis', index: auto[slot] };
  return { kind: 'button', index: PAD_DEFAULTS[action] };
}

function put(map, action, spot) {
  const slot = SLOT[action];
  if (hasAxis(action)) map[slot + 'A'] = spot.kind === 'axis' ? spot.index : -1;
  map[slot + 'B'] = spot.kind === 'button' ? spot.index : -1;
}

function freeButton(map, spot, auto) {
  const used = ACTIONS.map((a) => bound(map, a, auto)).concat(spot).filter((b) => b.kind === 'button').map((b) => b.index);
  const all = ACTIONS.map((a) => PAD_DEFAULTS[a]);
  return all.concat(4, 5, 8, 11, 12, 13, 14, 15).find((i) => used.indexOf(i) < 0);
}

export function assign(map, action, spot, auto) {
  if (spot.kind === 'axis' && !hasAxis(action)) return false;
  const was = bound(map, action, auto);
  for (let i = 0; i < ACTIONS.length; i++) {
    const other = ACTIONS[i];
    if (other === action) continue;
    const now = bound(map, other, auto);
    if (now.kind !== spot.kind || now.index !== spot.index) continue;
    put(map, other, was.kind === 'axis' && !hasAxis(other) ? { kind: 'button', index: freeButton(map, spot, auto) } : was);
  }
  put(map, action, spot);
  return true;
}

export function spotName(spot, info, copy) {
  if (spot.kind === 'axis') return copy.axis.split('{n}').join(String(spot.index));
  if (info && info.mapping !== 'standard') return copy.button.split('{n}').join(String(spot.index));
  return PAD_NAMES[spot.index] || copy.button.split('{n}').join(String(spot.index));
}

function show(key, v) {
  if (key === 'fov') return Math.round(v) + '°';
  if (key === 'volume' || key === 'effects' || key === 'ambience' || key === 'aim') return Math.round(v * 100) + '%';
  return v.toFixed(2);
}

export function createSettings(o) {
  const root = o.root;
  const copy = o.copy;
  const input = o.input;
  const prefs = o.prefs;
  const map = o.map;
  const q = (sel) => Array.prototype.slice.call(root.querySelectorAll(sel));
  const status = root.querySelector('[data-bind-status]');
  const axisRow = root.querySelector('[data-axis-row]');
  const axisBtn = root.querySelector('[data-axis]');
  let open = false;
  let opener = null;
  let waiting = '';
  let waitTimer = 0;
  let focused = null;
  let up = 2;
  let side = 0;
  let sideAt = 0;
  let back = null;

  const info = () => (input && input.padInfo ? input.padInfo() : null);
  const auto = (i) => (i && i.auto ? i.auto : null);

  function nameOf(action) {
    const i = info();
    return spotName(bound(map, action, auto(i)), i, copy);
  }

  function paintField(el) {
    const key = el.dataset.pref;
    el.value = String(prefs[key]);
    const text = show(key, prefs[key]);
    el.setAttribute('aria-valuetext', text);
    const out = root.querySelector('[data-out="' + key + '"]');
    if (out) out.textContent = text;
  }

  function paintBinds() {
    const i = info();
    q('[data-bind]').forEach((b) => {
      const on = waiting === b.dataset.bind;
      b.classList.toggle('is-waiting', on);
      b.querySelector('kbd').textContent = on ? '…' : spotName(bound(map, b.dataset.bind, auto(i)), i, copy);
    });
    if (axisRow) axisRow.hidden = map.ryAxis < 0 && !(i && i.mapping !== 'standard');
    if (axisBtn) axisBtn.querySelector('kbd').textContent = map.ryAxis < 0 ? copy.auto : copy.axis.split('{n}').join(String(map.ryAxis));
  }

  function say(text) {
    if (status) status.textContent = text;
  }

  function paint() {
    q('[data-pref]').forEach(paintField);
    q('[data-switch]').forEach((el) => {
      el.checked = el.dataset.switch === 'sound' ? prefs.sound : o.gyroFlipped();
    });
    paintBinds();
  }

  function stopWaiting(text) {
    clearTimeout(waitTimer);
    waiting = '';
    if (input) input.capturePadButton(null);
    paintBinds();
    say(text || copy.bindHint);
  }

  function wait(action) {
    if (waiting === action) {
      stopWaiting();
      return;
    }
    clearTimeout(waitTimer);
    waiting = action;
    paintBinds();
    say(info() ? copy.bindWait : copy.bindNone);
    input.capturePadButton((spot) => {
      if (waiting !== action) return;
      const ok = assign(map, action, spot, auto(info()));
      if (ok) o.onMap();
      stopWaiting();
      o.onChange();
    });
    waitTimer = setTimeout(stopWaiting, WAIT_MS);
  }

  function set(key, v) {
    const f = FIELDS[key];
    prefs[key] = Math.round(Math.min(f.max, Math.max(f.min, v)) * 100) / 100;
    savePrefs(prefs);
    o.onChange();
  }

  function stops() {
    return q('input, button').filter((el) => !el.disabled && el.getClientRects().length > 0);
  }

  function focusOn(el) {
    if (focused && focused !== el) focused.classList.remove('is-pad-focus');
    focused = el || null;
    if (!el) return;
    el.classList.add('is-pad-focus');
    try {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'nearest' });
    } catch (_) {}
  }

  function nav(it, now) {
    if (waiting) return;
    const list = stops();
    if (!list.length) return;
    const y = it.menuY;
    if (up === 2) up = y === 0 ? 0 : 2;
    else if (y !== up) {
      up = y;
      if (y !== 0) {
        const at = list.indexOf(focused);
        focusOn(list[at < 0 ? 0 : (at - y + list.length) % list.length]);
      }
    }
    const x = it.menuX;
    const range = focused && focused.type === 'range' ? focused : null;
    if (x !== side) {
      side = x;
      sideAt = now + REPEAT_WAIT;
      if (x !== 0) {
        if (range) nudge(range, x);
        else focusOn(list[(Math.max(0, list.indexOf(focused)) + x + list.length) % list.length]);
      }
    } else if (x !== 0 && range && now >= sideAt) {
      sideAt = now + REPEAT_EVERY;
      nudge(range, x);
    }
    if (it.padA && focused && !range) focused.click();
    else if (it.padB) close();
  }

  function nudge(el, way) {
    const key = el.dataset.pref;
    set(key, prefs[key] + way * FIELDS[key].nudge);
    paintField(el);
  }

  function openUp(from) {
    if (open) return;
    open = true;
    opener = from || null;
    paint();
    say(copy.bindHint);
    root.hidden = false;
    root.scrollTop = 0;
    up = 2;
    side = 2;
    const list = stops();
    const first = list.find((el) => el.dataset.pref) || list[0];
    if (input && input.method() === 'pad') focusOn(first);
    else if (first) first.focus({ preventScroll: true });
    if (o.touch && window.MentriaUI && window.MentriaUI.backDismiss) back = window.MentriaUI.backDismiss(() => { back = null; close(); });
    o.onToggle(true);
  }

  function close() {
    if (!open) return;
    stopWaiting();
    open = false;
    focusOn(null);
    root.hidden = true;
    if (back) back.release();
    back = null;
    o.onToggle(false);
    if (opener) {
      try { opener.focus({ preventScroll: true }); } catch (_) {}
    }
  }

  function onKey(e) {
    if (e.code === 'Escape') {
      e.preventDefault();
      if (waiting) stopWaiting();
      else close();
      return;
    }
    if (e.code !== 'Tab') return;
    const list = stops();
    const at = list.indexOf(document.activeElement);
    const to = e.shiftKey ? at - 1 : at + 1;
    if (at >= 0 && to >= 0 && to < list.length) return;
    e.preventDefault();
    if (list.length) list[e.shiftKey ? list.length - 1 : 0].focus();
  }

  q('[data-pref]').forEach((el) => {
    const f = FIELDS[el.dataset.pref];
    el.min = String(f.min);
    el.max = String(f.max);
    el.step = String(f.step);
    el.addEventListener('input', () => {
      const v = parseFloat(el.value);
      if (isNum(v)) set(el.dataset.pref, v);
      paintField(el);
    });
  });
  q('[data-switch]').forEach((el) => el.addEventListener('change', () => {
    if (el.dataset.switch === 'sound') {
      prefs.sound = el.checked;
      savePrefs(prefs);
      o.onChange();
    } else o.onGyroFlip(el.checked);
  }));
  q('[data-bind]').forEach((b) => b.addEventListener('click', () => wait(b.dataset.bind)));
  if (axisBtn) axisBtn.addEventListener('click', () => {
    map.ryAxis = map.ryAxis >= 5 ? -1 : map.ryAxis < 3 ? 3 : map.ryAxis + 1;
    o.onMap();
    paintBinds();
  });
  const reset = root.querySelector('[data-bind-reset]');
  if (reset) reset.addEventListener('click', () => {
    Object.assign(map, emptyMap());
    o.onMap();
    stopWaiting();
    o.onChange();
  });
  const done = root.querySelector('[data-close]');
  if (done) done.addEventListener('click', close);
  root.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (focused) focusOn(null);
  });

  return { open: openUp, close, onKey, nav, nameOf, isOpen: () => open, waiting: () => waiting };
}
