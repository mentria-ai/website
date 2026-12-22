const state = { kind: 'kb', family: 'xbox', changedAt: 0 };
const subs = new Set();
let lastPoll = 0;
let bound = false;

const NAMES = {
  touch: { flipF: 'Swipe ↑', flipB: 'Swipe ↓', spin: '2-finger tap', pull: 'Stick ↓', dive: 'Stick ↑', confirm: 'Tap', back: 'Back', jump: 'Jump', canopy: 'Canopy', fold: 'Tuck', open: 'Wings', tuck: 'Tuck', roll: 'Swipe ←→', rollL: 'Swipe ←', rollR: 'Swipe →', flip: 'Double-tap', camera: 'Camera', look: 'Camera', pause: 'Pause', prev: '‹', next: '›', retry: 'Retry', replay: 'Highlights', replayFull: 'Full replay', nextLine: 'Next line', menu: 'Menu', exit: 'Menu', steer: 'Stick ←→', steerL: 'Stick ←', steerR: 'Stick →', pitch: 'Stick ↑↓', brake: 'Stick ↓', flare: 'Stick ↓', restart: 'Pause' },
  kb: { flipF: 'Shift+W', flipB: 'Shift+S', spin: 'Q', pull: 'S', dive: 'W', confirm: 'Enter', back: 'Esc', jump: 'Space', canopy: 'E', fold: 'Shift', open: 'Space', tuck: 'Shift', roll: 'Shift+A D', rollL: 'Shift+A', rollR: 'Shift+D', flip: 'X', camera: 'C', look: 'Right-drag', pause: 'Esc', prev: '←', next: '→', retry: 'R', replay: 'V', replayFull: 'F', nextLine: 'N', menu: 'Esc', exit: 'Tab', steer: 'A D', steerL: 'A', steerR: 'D', pitch: 'W S', brake: 'S', flare: 'S', restart: 'R' },
  xbox: { flipF: 'D-pad ↑', flipB: 'D-pad ↓', spin: 'D-pad ←→', pull: 'LS ↓', dive: 'LS ↑', confirm: 'A', back: 'B', jump: 'A', canopy: 'X', fold: 'LT', open: 'A', tuck: 'LT', roll: 'LB RB', rollL: 'LB', rollR: 'RB', flip: 'L3', camera: 'Y', look: 'RS', pause: 'Menu', prev: 'LB', next: 'RB', retry: 'A', replay: 'A', replayFull: 'A', nextLine: 'A', menu: 'B', exit: 'View', steer: 'LS', steerL: 'LS ←', steerR: 'LS →', pitch: 'LS', brake: 'LS', flare: 'LS', restart: 'Menu' },
  ps: { flipF: 'D-pad ↑', flipB: 'D-pad ↓', spin: 'D-pad ←→', pull: 'L ↓', dive: 'L ↑', confirm: '✕', back: '○', jump: '✕', canopy: '□', fold: 'L2', open: '✕', tuck: 'L2', roll: 'L1 R1', rollL: 'L1', rollR: 'R1', flip: 'L3', camera: '△', look: 'R', pause: 'Options', prev: 'L1', next: 'R1', retry: '✕', replay: '✕', replayFull: '✕', nextLine: '✕', menu: '○', exit: 'Create', steer: 'L', steerL: 'L ←', steerR: 'L →', pitch: 'L', brake: 'L', flare: 'L', restart: 'Options' },
  nin: { flipF: 'D-pad ↑', flipB: 'D-pad ↓', spin: 'D-pad ←→', pull: 'L ↓', dive: 'L ↑', confirm: 'B', back: 'A', jump: 'B', canopy: 'Y', fold: 'ZL', open: 'B', tuck: 'ZL', roll: 'L R', rollL: 'L', rollR: 'R', flip: 'LS', camera: 'X', look: 'R', pause: '+', prev: 'L', next: 'R', retry: 'B', replay: 'B', replayFull: 'B', nextLine: 'B', menu: 'A', exit: '−', steer: 'L', steerL: 'L ←', steerR: 'L →', pitch: 'L', brake: 'L', flare: 'L', restart: '+' }
};

function familyOf(id) {
  const s = String(id || '').toLowerCase();
  if (/045e|xbox|xinput/.test(s)) return 'xbox';
  if (/054c|dualsense|dualshock|playstation/.test(s)) return 'ps';
  if (/057e|nintendo|pro controller|joy-con/.test(s)) return 'nin';
  if (/wireless controller/.test(s)) return 'ps';
  return 'xbox';
}

function set(kind, family) {
  if (state.kind === kind && (!family || state.family === family)) return;
  state.kind = kind;
  if (family) state.family = family;
  state.changedAt = performance.now();
  try { document.documentElement.dataset.input = kind === 'pad' ? 'pad-' + state.family : kind; } catch (_) {}
  for (const f of subs) { try { f(state); } catch (_) {} }
}

function bind() {
  if (bound || typeof window === 'undefined') return;
  bound = true;
  window.addEventListener('keydown', () => set('kb'), true);
  window.addEventListener('pointerdown', (e) => set(e.pointerType === 'touch' ? 'touch' : 'kb'), true);
  window.addEventListener('mousemove', (e) => { if (Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) > 4) set('kb'); }, true);
  window.addEventListener('gamepadconnected', (e) => { if (e.gamepad) state.family = familyOf(e.gamepad.id); });
  try { document.documentElement.dataset.input = 'kb'; } catch (_) {}
}

export function pollDevice(now) {
  bind();
  if (now - lastPoll < 120) return state;
  lastPoll = now;
  const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
  for (const g of pads) {
    if (!g || !g.connected) continue;
    let active = false;
    for (let i = 0; i < g.buttons.length && !active; i++) { const b = g.buttons[i]; if (b && (b.pressed || b.value > 0.4)) active = true; }
    for (let i = 0; i < g.axes.length && !active; i++) if (Math.abs(g.axes[i] || 0) > 0.5) active = true;
    if (active) { set('pad', familyOf(g.id)); break; }
  }
  return state;
}

export function device() {
  bind();
  return state;
}

export function onDevice(fn) {
  bind();
  subs.add(fn);
  return () => subs.delete(fn);
}

let tiltOn = false;
export function setTouchTilt(on) { tiltOn = !!on; }

export function keyName(action) {
  const t = state.kind === 'pad' ? NAMES[state.family] || NAMES.xbox : state.kind === 'touch' ? NAMES.touch : NAMES.kb;
  const n = t[action] || NAMES.kb[action] || action;
  return state.kind === 'touch' && tiltOn ? String(n).replace('Stick', 'Tilt') : n;
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

export function chip(n, pad) {
  const round = pad && n.length <= 1;
  return '<kbd class="wl-k' + (pad ? ' pad' : '') + (round ? ' round' : '') + '">' + esc(n) + '</kbd>';
}

export function glyphOf(name, pad) {
  return String(name).split(' ').map((tok) => tok.split(/(?<=[^+])\+(?=[^+])/).map((n) => chip(n, pad)).join('<i class="wl-plus">+</i>')).join('');
}

export function glyph(action) {
  return glyphOf(keyName(action), state.kind !== 'kb');
}

export function hold(action) {
  return glyph(action) + '<i class="wl-hold">hold</i>';
}

export const GLYPH_CSS = `
.wl-k { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-width: 1.9em; height: 1.55em; padding: 0 0.45em; margin: 0 0.12em; border: 1px solid rgba(244, 241, 234, 0.62); border-radius: 0.28em; font: 600 max(11px, 0.78em)/1 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; letter-spacing: 0.02em; color: inherit; vertical-align: 0.08em; background: rgba(8, 12, 16, 0.5); white-space: nowrap; }
.wl-k.pad { border-radius: 0.5em; }
.wl-k.round { min-width: 1.55em; padding: 0; border-radius: 50%; }
.wl-plus { font-style: normal; font-weight: 700; opacity: 0.8; margin: 0 0.05em; }
.wl-hold { font-style: normal; font-size: max(10.5px, 0.74em); font-weight: 650; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.75; margin: 0 0.25em 0 0.1em; }
`;
