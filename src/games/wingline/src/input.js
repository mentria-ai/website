const WING_NORMAL = 0.75;
const NO_DEFAULT = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace', 'Tab'];
const REPEAT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyS', 'KeyA', 'KeyD']);
const PAD_PLAY = [[0, 'Space'], [1, 'Backspace'], [2, 'KeyE'], [3, 'KeyC'], [4, 'RollLeft'], [5, 'RollRight'], [8, 'Tab'], [9, 'Escape'], [10, 'KeyX'], [12, 'FlipFront'], [13, 'FlipBack'], [14, 'SpinLeft'], [15, 'SpinRight']];
const PAD_MENU = [[0, 'Space'], [1, 'Backspace'], [2, 'KeyX'], [3, 'KeyC'], [4, 'KeyQ'], [5, 'KeyE'], [8, 'Tab'], [9, 'Escape']];
const ROLL_KEYS = { KeyA: 'RollLeft', ArrowLeft: 'RollLeft', KeyD: 'RollRight', ArrowRight: 'RollRight' };
const FLIP_KEYS = { KeyW: 'FlipFront', ArrowUp: 'FlipFront', KeyS: 'FlipBack', ArrowDown: 'FlipBack' };
const SHIFTS = ['ShiftLeft', 'ShiftRight'];
const COMBO = 0.3;
const ROLL_WINDOW = 0.35;
const TUCK_DELAY = 0.1;
const TAP = 0.25;
const PRESS_LIFE = 1000;
const PRESS_MAX = 8;
const PAD_REPEAT_DELAY = 0.42;
const PAD_REPEAT_EVERY = 0.11;
const PAD_DEAD = 0.1;
const PAD_OUTER = 0.05;
const PAD_EXPO = 0.4;
const KEY_ATTACK = 0.06;
const KEY_RELEASE = 0.05;
const TRIG_DEAD = 0.06;

export const CONTROLS = {
  keys: { pitch: 'W / S', turn: 'A / D', jump: 'Space', open: 'Space (hold)', tuck: 'Shift (hold)', rollLeft: 'Shift + A', rollRight: 'Shift + D', frontFlip: 'Shift + W (tap)', backFlip: 'Shift + S (tap)', flatSpin: 'Q', carveRoll: 'Shift while turning', canopy: 'E', backFly: 'X', look: 'Right mouse drag', camera: 'C', restart: 'R', pause: 'Esc / P' },
  pad: { pitch: 'Left stick', turn: 'Left stick', jump: 'A', open: 'A (hold) / RT', tuck: 'LT', rollLeft: 'LB', rollRight: 'RB', frontFlip: 'D-pad up', backFlip: 'D-pad down', flatSpin: 'D-pad left / right', carveRoll: 'LB / RB while banked', canopy: 'X', backFly: 'L3', look: 'Right stick', camera: 'Y', restart: 'R', pause: 'Menu' }
};

const STICK = { x: 0, y: 0 };
function stick(ax, ay) {
  const m = Math.sqrt(ax * ax + ay * ay);
  STICK.x = 0; STICK.y = 0;
  if (!(m > PAD_DEAD)) return STICK;
  const t = Math.min(1, (m - PAD_DEAD) / (1 - PAD_DEAD - PAD_OUTER));
  const k = ((1 - PAD_EXPO) * t + PAD_EXPO * t * t * t) / m;
  STICK.x = Math.max(-1, Math.min(1, ax * k));
  STICK.y = Math.max(-1, Math.min(1, ay * k));
  return STICK;
}

function trigger(b) {
  if (!b) return 0;
  const v = typeof b.value === 'number' && b.value > 0 ? b.value : b.pressed ? 1 : 0;
  return v <= TRIG_DEAD ? 0 : Math.min(1, (v - TRIG_DEAD) / (1 - TRIG_DEAD));
}

function ramp(cur, target, dt) {
  if (cur === target) return cur;
  const out = Math.abs(target) < Math.abs(cur) || target * cur < 0;
  const step = (dt || 0) / (out ? KEY_RELEASE : KEY_ATTACK);
  return cur < target ? Math.min(target, cur + step) : Math.max(target, cur - step);
}

const clock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

function createPresses() {
  const m = new Map();
  const live = (code) => {
    const a = m.get(code);
    if (!a) return null;
    const t = clock();
    while (a.length && t - a[0] > PRESS_LIFE) a.shift();
    if (!a.length) { m.delete(code); return null; }
    return a;
  };
  const codes = () => Array.from(m.keys()).filter((k) => live(k));
  return {
    add(code) {
      let a = m.get(code);
      if (!a) { a = []; m.set(code, a); }
      if (a.length < PRESS_MAX) a.push(clock());
      return this;
    },
    has(code) { return !!live(code); },
    delete(code) {
      const a = live(code);
      if (!a) return false;
      a.shift();
      if (!a.length) m.delete(code);
      return true;
    },
    count(code) { const a = live(code); return a ? a.length : 0; },
    clear() { m.clear(); },
    get size() { return codes().reduce((n, k) => n + m.get(k).length, 0); },
    keys() { return codes()[Symbol.iterator](); },
    values() { return codes()[Symbol.iterator](); },
    forEach(fn) { for (const k of codes()) fn(k, k, this); },
    [Symbol.iterator]() { return codes()[Symbol.iterator](); }
  };
}

const FLOW = { every: 0.1, hold: 140, topFrom: 170, topSpan: 130, top: 0.12, nearR: 22, fastFrom: 90, fastSpan: 90, nearWeak: 0.3, nearStrong: 0.22 };
const fe = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

export function flowRumble(kmh, prox) {
  const nr = Math.max(0, Math.min(1, 1 - prox / FLOW.nearR)), fast = fe((kmh - FLOW.fastFrom) / FLOW.fastSpan);
  return { strong: +(FLOW.nearStrong * nr * nr * fast).toFixed(3), weak: +(FLOW.top * fe((kmh - FLOW.topFrom) / FLOW.topSpan) + FLOW.nearWeak * nr * fast).toFixed(3) };
}

export function createInput(target) {
  const keys = new Set();
  const padHeld = new Set();
  const shift = { at: 0, combo: false };
  const tap = { code: '', at: 0 };
  const state = { pitch: 0, roll: 0, wing: WING_NORMAL, pressed: createPresses(), gamepad: false, menuRepeat: false, padNav: 0, padNavT: 0, invertPitch: false, padSteer: false, open: false, tuck: false, flipPrep: '', raw: { pitch: 0, roll: 0, wing: WING_NORMAL } };
  const shiftDown = () => keys.has('ShiftLeft') || keys.has('ShiftRight');
  const down = (e) => {
    if (NO_DEFAULT.includes(e.code)) e.preventDefault();
    if (e.repeat) {
      if (state.menuRepeat && REPEAT.has(e.code)) state.pressed.add(e.code);
      return;
    }
    if (SHIFTS.includes(e.code) && !shiftDown()) {
      shift.at = clock();
      shift.combo = false;
      const l = keys.has('KeyA') || keys.has('ArrowLeft'), r = keys.has('KeyD') || keys.has('ArrowRight');
      if (l !== r) { state.pressed.add(l ? 'RollLeft' : 'RollRight'); shift.combo = true; }
    }
    keys.add(e.code);
    state.pressed.add(e.code);
    const roll = ROLL_KEYS[e.code];
    if (roll && (shiftDown() || e.shiftKey) && clock() - shift.at < ROLL_WINDOW * 1000) {
      state.pressed.add(roll);
      shift.combo = true;
    }
    if (FLIP_KEYS[e.code] && (shiftDown() || e.shiftKey) && clock() - shift.at < COMBO * 1000) { tap.code = e.code; tap.at = clock(); state.flipPrep = FLIP_KEYS[e.code]; }
    if (e.code === 'KeyQ') {
      const l = keys.has('KeyA') || keys.has('ArrowLeft'), r = keys.has('KeyD') || keys.has('ArrowRight');
      state.pressed.add(l && !r ? 'SpinLeft' : r && !l ? 'SpinRight' : 'Spin');
    }
  };
  const up = (e) => {
    keys.delete(e.code);
    if (tap.code === e.code) {
      if (clock() - tap.at < TAP * 1000 && (shiftDown() || e.shiftKey || clock() - shift.at < (COMBO + TAP) * 1000)) { state.pressed.add(FLIP_KEYS[e.code]); shift.combo = true; }
      tap.code = '';
      state.flipPrep = '';
    }
    if (SHIFTS.includes(e.code) && !shiftDown()) shift.combo = false;
  };
  const clearKeys = () => { keys.clear(); shift.combo = false; tap.code = ''; state.flipPrep = ''; };
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('blur', clearKeys);
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => { if (document.hidden) clearKeys(); });
  state.update = (dt) => {
    if (state.flipPrep && (!tap.code || clock() - tap.at > TAP * 1000)) state.flipPrep = '';
    let kp = 0, kr = 0;
    if (keys.has('KeyS') || keys.has('ArrowDown')) kp += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) kp -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) kr += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) kr -= 1;
    let pp = 0, pr = 0, open = 0, tuck = 0;
    const keySteer = kp !== 0 || kr !== 0;
    let padStick = false;
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    state.gamepad = false;
    const map = state.menuRepeat ? PAD_MENU : PAD_PLAY;
    for (const g of pads) {
      if (!g || !g.connected) continue;
      state.gamepad = true;
      const ax = g.axes[0] || 0, ay = g.axes[1] || 0;
      const st = stick(ax, ay);
      pr = st.x;
      pp = st.y;
      if (pr !== 0 || pp !== 0) padStick = true;
      for (const [i, code] of map) {
        const b = g.buttons[i];
        if (b && b.pressed) { if (!padHeld.has(i)) state.pressed.add(code); padHeld.add(i); } else padHeld.delete(i);
      }
      tuck = trigger(g.buttons[6]);
      open = Math.max(trigger(g.buttons[7]), g.buttons[0] && g.buttons[0].pressed ? 1 : 0);
      const navY = ay > 0.6 ? 1 : ay < -0.6 ? -1 : 0;
      if (navY !== state.padNav) {
        if (navY !== 0) state.pressed.add(navY > 0 ? 'ArrowDown' : 'ArrowUp');
        state.padNavT = 0;
      } else if (navY !== 0 && state.menuRepeat) {
        const t0 = state.padNavT;
        state.padNavT += dt || 0;
        if (state.padNavT >= PAD_REPEAT_DELAY && Math.floor((state.padNavT - PAD_REPEAT_DELAY) / PAD_REPEAT_EVERY) !== Math.floor((t0 - PAD_REPEAT_DELAY) / PAD_REPEAT_EVERY)) state.pressed.add(navY > 0 ? 'ArrowDown' : 'ArrowUp');
      }
      state.padNav = navY;
      break;
    }
    const T = state.touch;
    if (T && T.active) {
      const a = T.read();
      if (a.x !== 0 || a.y !== 0) { pr = a.x; pp = a.y; padStick = true; }
      if (a.open > open) open = a.open;
      if (a.tuck > tuck) tuck = a.tuck;
      for (const c of a.codes) state.pressed.add(c);
    }
    if (shiftDown() && !shift.combo && clock() - shift.at >= TUCK_DELAY * 1000) tuck = 1;
    if (keys.has('Space')) open = 1;
    const wing = open > 0 && open >= tuck ? WING_NORMAL + (1 - WING_NORMAL) * open : WING_NORMAL - WING_NORMAL * tuck;
    state.wing = wing;
    state.open = open > 0.5 && open >= tuck;
    state.tuck = tuck > 0.5 && tuck > open;
    if (padStick) state.padSteer = true;
    else if (keySteer) state.padSteer = false;
    let p = kp + pp, r = kr + pr;
    if (state.invertPitch) p = -p;
    p = Math.max(-1, Math.min(1, p));
    r = Math.max(-1, Math.min(1, r));
    state.raw.pitch = p;
    state.raw.roll = r;
    state.raw.wing = wing;
    if (state.padSteer) {
      state.pitch = p;
      state.roll = r;
    } else {
      state.pitch = ramp(state.pitch, p, dt);
      state.roll = ramp(state.roll, r, dt);
    }
    if (Math.abs(state.pitch) < 1e-4) state.pitch = 0;
    if (Math.abs(state.roll) < 1e-4) state.roll = 0;
  };
  state.rumbleOn = true;
  state.rumbleLevel = { strong: 0, weak: 0 };
  let evUntil = 0, flowT = 0, flowOn = false;
  const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  state.rumble = (ms, strong, weak, flow) => {
    if (!state.rumbleOn || typeof navigator === 'undefined' || !navigator.getGamepads) return false;
    if (!flow) evUntil = clock() + Math.max(10, Math.min(1000, ms || 0));
    const pads = navigator.getGamepads();
    for (const g of pads) {
      if (!g || !g.connected) continue;
      const act = g.vibrationActuator;
      if (!act || typeof act.playEffect !== 'function') return false;
      const s = Math.max(0, Math.min(1, strong || 0)), w = Math.max(0, Math.min(1, weak == null ? s : weak));
      try { const p = act.playEffect('dual-rumble', { startDelay: 0, duration: Math.max(10, Math.min(1000, ms || 0)), strongMagnitude: s, weakMagnitude: w }); if (p && p.catch) p.catch(() => {}); } catch (_) { return false; }
      return true;
    }
    return false;
  };
  state.rumbleFlow = (f, dt) => {
    const L = state.rumbleLevel;
    if (!f || f.mode !== 'wingsuit' || f.replay || !f.vel) { L.strong = 0; L.weak = 0; }
    else {
      const lv = flowRumble(f.vel.length() * 3.6, Math.min(Number.isFinite(f.proximity) ? f.proximity : 999, f.near && Number.isFinite(f.near.dist) ? f.near.dist : 999));
      L.strong = lv.strong; L.weak = lv.weak;
    }
    if (!state.rumbleOn || !state.gamepad) { flowOn = false; return; }
    flowT -= dt || 0;
    const on = L.strong + L.weak > 0.02;
    if (!on) { if (flowOn && clock() >= evUntil) state.rumble(10, 0, 0, true); flowOn = false; return; }
    if (flowT > 0 || clock() < evUntil) return;
    flowT = FLOW.every;
    flowOn = state.rumble(FLOW.hold, L.strong, L.weak, true);
  };
  state.rumbleEvents = (events) => {
    if (!state.rumbleOn || !state.gamepad || !events || !events.length) return;
    let ms = 0, strong = 0, weak = 0;
    const add = (m, s, w) => { if (m > ms) ms = m; if (s > strong) strong = s; if (w > weak) weak = w; };
    for (const e of events) {
      if (!e) continue;
      if (e.type === 'gate' && e.ok) add(40, 0, 0.3);
      else if (e.type === 'nearmiss') add(90, 0.15, 0.55);
      else if (e.type === 'trick-start' && e.name !== 'back-fly') add(e.name === 'barrel-roll' ? 60 : 90, e.name === 'barrel-roll' ? 0 : 0.15, 0.35);
      else if (e.type === 'opened') add(160, Math.min(1, 0.25 + 0.2 * (e.g || 1)), 0.4);
      else if (e.type === 'land') { const k = Math.min(1, (e.impact != null ? e.impact : e.vs || 2) / 7); add(80 + 120 * k, 0.2 + 0.6 * k, 0.3 + 0.4 * k); }
      else if (e.type === 'crash') add(300, 1, 0.8);
      else if (e.type === 'bounce') add(60, Math.min(1, (e.speed || 0) / 12), 0.3);
      else if (e.type === 'stall') add(120, 0.3, 0.2);
    }
    if (ms > 0) state.rumble(ms, strong, weak);
  };
  state.take = (code) => state.pressed.delete(code);
  state.count = (code) => state.pressed.count(code);
  state.clearPressed = () => state.pressed.clear();
  state.held = (code) => keys.has(code);
  return state;
}
