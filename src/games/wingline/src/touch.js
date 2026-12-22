const DEAD = 0.08;
const EXPO = 0.35;
const SWIPE_MIN = 34;
const SWIPE_MAX_MS = 650;
const TAP_MS = 260;
const TAP_MOVE = 14;
const DOUBLE_MS = 320;
const TILT_ROLL = 0.42;
const TILT_PITCH = 0.36;
const TILT_DEAD = 0.06;
const DEG = Math.PI / 180;

const CSS = `
html { touch-action: manipulation; -webkit-text-size-adjust: 100%; }
canvas { touch-action: none; }
.wl-touch { position: fixed; inset: 0; z-index: 40; pointer-events: none; display: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; --tb: clamp(52px, 15vmin, 84px); }
.wl-touch.on { display: block; }
.wl-tz, .wl-tr { position: absolute; top: 0; bottom: 0; pointer-events: auto; touch-action: none; }
.wl-tz { left: 0; width: 50%; }
.wl-tr { left: 50%; right: 0; }
.wl-ts { position: absolute; width: calc(var(--tb) * 1.7); height: calc(var(--tb) * 1.7); margin: calc(var(--tb) * -0.85) 0 0 calc(var(--tb) * -0.85); border-radius: 50%; border: 1.5px solid rgba(244, 241, 234, 0.42); background: rgba(10, 14, 20, 0.18); opacity: 0; transition: opacity 0.15s ease; pointer-events: none; }
.wl-ts.on { opacity: 1; }
.wl-tk { position: absolute; left: 50%; top: 50%; width: calc(var(--tb) * 0.62); height: calc(var(--tb) * 0.62); margin: calc(var(--tb) * -0.31) 0 0 calc(var(--tb) * -0.31); border-radius: 50%; background: rgba(244, 241, 234, 0.55); box-shadow: 0 1px 6px rgba(0, 0, 0, 0.35); }
.wl-tb { position: absolute; pointer-events: auto; touch-action: none; display: grid; place-items: center; box-sizing: border-box; border-radius: 50%; border: 1.5px solid rgba(244, 241, 234, 0.55); background: rgba(10, 14, 20, 0.34); color: #f4f1ea; font: 700 clamp(10px, 2.9vmin, 14px)/1 "Avenir Next Condensed", "Roboto Condensed", system-ui, sans-serif; letter-spacing: 0.08em; text-transform: uppercase; padding: 0; margin: 0; -webkit-tap-highlight-color: transparent; transition: background 0.08s linear, border-color 0.08s linear; }
.wl-tb.held { background: rgba(244, 241, 234, 0.3); border-color: #f4f1ea; }
.wl-tb[data-b="wings"] { width: calc(var(--tb) * 1.25); height: calc(var(--tb) * 1.25); right: calc(env(safe-area-inset-right, 0px) + 3vmin); bottom: calc(env(safe-area-inset-bottom, 0px) + 4vmin); }
.wl-tb[data-b="tuck"] { width: var(--tb); height: var(--tb); right: calc(env(safe-area-inset-right, 0px) + 3vmin + var(--tb) * 1.42); bottom: calc(env(safe-area-inset-bottom, 0px) + 3vmin); }
.wl-tb[data-b="canopy"] { width: calc(var(--tb) * 0.9); height: calc(var(--tb) * 0.9); right: calc(env(safe-area-inset-right, 0px) + 3vmin + var(--tb) * 2.72); bottom: calc(env(safe-area-inset-bottom, 0px) + 3vmin + var(--tb) * 0.55); border-color: rgba(255, 160, 80, 0.85); }
.wl-tb[data-b="pause"], .wl-tb[data-b="camera"] { width: calc(var(--tb) * 0.62); height: calc(var(--tb) * 0.62); top: calc(env(safe-area-inset-top, 0px) + 11vmin); border-radius: 30%; }
.wl-tb[data-b="pause"] { left: calc(env(safe-area-inset-left, 0px) + 3vmin); }
.wl-tb[data-b="camera"] { left: calc(env(safe-area-inset-left, 0px) + 3vmin + var(--tb) * 0.78); }
.wl-tb svg { width: 52%; height: 52%; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.wl-touch.is-ready .wl-tb[data-b="tuck"], .wl-touch.is-ready .wl-tb[data-b="canopy"] { display: none; }
.wl-touch.is-canopy .wl-tb[data-b="wings"], .wl-touch.is-canopy .wl-tb[data-b="tuck"], .wl-touch.is-canopy .wl-tb[data-b="canopy"] { display: none; }
.wl-touch.is-tilt .wl-ts { display: none; }
.wl-rot { position: fixed; inset: 0; z-index: 60; display: none; place-items: center; background: #0b0f14; color: #f4f1ea; font: 600 18px/1.4 "Avenir Next", system-ui, sans-serif; text-align: center; padding: 24px; }
.wl-rot b { display: block; font: 700 26px/1.1 "Avenir Next Condensed", system-ui, sans-serif; letter-spacing: 0.12em; text-transform: uppercase; margin-bottom: 10px; }
@media (orientation: portrait) and (pointer: coarse) { .wl-rot { display: grid; } }
`;

const ICON = {
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M3 8h3l2-3h8l2 3h3v11H3z"/><circle cx="12" cy="13" r="3.6"/></svg>'
};

function curve(v) {
  const a = Math.abs(v);
  if (a < DEAD) return 0;
  const u = Math.min(1, (a - DEAD) / (1 - DEAD));
  return Math.sign(v) * (u * (1 - EXPO) + u * u * u * EXPO);
}

function clamp1(v) { return v < -1 ? -1 : v > 1 ? 1 : v; }

export function createTouch() {
  const st = { active: false, tilt: false, x: 0, y: 0, open: 0, tuck: 0, codes: [], tiltOk: false, cal: null, ori: null, mode: '' };
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'wl-touch';
  root.innerHTML = '<div class="wl-tz"><div class="wl-ts"><div class="wl-tk"></div></div></div><div class="wl-tr"></div>'
    + '<button type="button" class="wl-tb" data-b="wings">Wings</button>'
    + '<button type="button" class="wl-tb" data-b="tuck">Tuck</button>'
    + '<button type="button" class="wl-tb" data-b="canopy">Canopy</button>'
    + '<button type="button" class="wl-tb" data-b="pause" aria-label="Pause">' + ICON.pause + '</button>'
    + '<button type="button" class="wl-tb" data-b="camera" aria-label="Camera">' + ICON.camera + '</button>';
  document.body.appendChild(root);
  const rot = document.createElement('div');
  rot.className = 'wl-rot';
  rot.innerHTML = '<div><b>Turn your phone sideways</b>Wingline flies in landscape.</div>';
  document.body.appendChild(rot);
  const zone = root.querySelector('.wl-tz');
  const ring = root.querySelector('.wl-ts');
  const knob = root.querySelector('.wl-tk');
  const right = root.querySelector('.wl-tr');
  const btn = (b) => root.querySelector('.wl-tb[data-b="' + b + '"]');
  const stick = { id: null, ox: 0, oy: 0 };
  const radius = () => Math.max(40, Math.min(innerWidth, innerHeight) * 0.13);
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };

  const moveStick = (e) => {
    const R = radius();
    let dx = (e.clientX - stick.ox) / R, dy = (e.clientY - stick.oy) / R;
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    st.x = curve(dx);
    st.y = curve(dy);
    knob.style.transform = 'translate(' + (dx * R * 0.62) + 'px,' + (dy * R * 0.62) + 'px)';
  };
  const endStick = () => {
    stick.id = null;
    st.x = 0;
    st.y = 0;
    ring.classList.remove('on');
    knob.style.transform = '';
  };
  zone.addEventListener('pointerdown', (e) => {
    stop(e);
    if (st.tilt || stick.id !== null) return;
    stick.id = e.pointerId;
    stick.ox = e.clientX;
    stick.oy = e.clientY;
    ring.style.left = e.clientX + 'px';
    ring.style.top = e.clientY + 'px';
    ring.classList.add('on');
    try { zone.setPointerCapture(e.pointerId); } catch (_) {}
    moveStick(e);
  });
  zone.addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) { stop(e); moveStick(e); } });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(t, (e) => { if (e.pointerId === stick.id) endStick(); });

  const fingers = new Map();
  let lastTap = 0, multi = false;
  right.addEventListener('pointerdown', (e) => {
    stop(e);
    if (fingers.size >= 1) multi = true;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    try { right.setPointerCapture(e.pointerId); } catch (_) {}
  });
  const endFinger = (e, cancel) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    fingers.delete(e.pointerId);
    if (cancel) { if (!fingers.size) multi = false; return; }
    const dx = e.clientX - f.x, dy = e.clientY - f.y, dt = performance.now() - f.t, d = Math.hypot(dx, dy);
    if (multi) {
      if (!fingers.size) {
        multi = false;
        if (dt < 450 && d < TAP_MOVE * 2) st.codes.push(st.x < -0.3 ? 'SpinLeft' : st.x > 0.3 ? 'SpinRight' : 'Spin');
      }
      return;
    }
    if (d >= SWIPE_MIN && dt <= SWIPE_MAX_MS) {
      if (Math.abs(dx) > Math.abs(dy)) st.codes.push(dx < 0 ? 'RollLeft' : 'RollRight');
      else st.codes.push(dy < 0 ? 'FlipFront' : 'FlipBack');
      lastTap = 0;
      return;
    }
    if (dt <= TAP_MS && d <= TAP_MOVE) {
      const now = performance.now();
      if (now - lastTap <= DOUBLE_MS) { st.codes.push('KeyX'); lastTap = 0; } else lastTap = now;
    }
  };
  right.addEventListener('pointerup', (e) => endFinger(e, false));
  right.addEventListener('pointercancel', (e) => endFinger(e, true));

  const hold = (name, set) => {
    const el = btn(name);
    const ids = new Set();
    el.addEventListener('pointerdown', (e) => { stop(e); ids.add(e.pointerId); try { el.setPointerCapture(e.pointerId); } catch (_) {} el.classList.add('held'); set(1, true); });
    const off = (e) => { if (!ids.delete(e.pointerId)) return; if (!ids.size) { el.classList.remove('held'); set(0, false); } };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, off);
  };
  hold('wings', (v, down) => { st.open = v; if (down) { st.codes.push('Space'); if (st.mode === 'ready' && typeof api.onStart === 'function') api.onStart(); } });
  hold('tuck', (v) => { st.tuck = v; });
  const tapBtn = (name, code) => {
    const el = btn(name);
    el.addEventListener('pointerdown', (e) => { stop(e); el.classList.add('held'); st.codes.push(code); });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(t, () => el.classList.remove('held'));
  };
  tapBtn('canopy', 'KeyE');
  tapBtn('pause', 'Escape');
  tapBtn('camera', 'KeyC');
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  const onOri = (e) => {
    if (e.beta == null || e.gamma == null) return;
    st.ori = { b: e.beta * DEG, g: e.gamma * DEG };
  };
  const angles = () => {
    if (!st.ori) return null;
    const { b, g } = st.ori;
    const dx = Math.sin(g) * Math.cos(b), dy = -Math.sin(b), dz = -Math.cos(g) * Math.cos(b);
    const a = ((screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (typeof window.orientation === 'number' ? window.orientation : 0)) * DEG;
    const sx = dx * Math.cos(a) + dy * Math.sin(a);
    const sy = -dx * Math.sin(a) + dy * Math.cos(a);
    return { roll: -Math.asin(Math.max(-1, Math.min(1, sx))), pitch: Math.atan2(dz, sy) };
  };
  const wrap = (v) => { while (v > Math.PI) v -= 2 * Math.PI; while (v < -Math.PI) v += 2 * Math.PI; return v; };

  const api = {
    el: root,
    state: st,
    get active() { return st.active; },
    setVisible(on, mode) {
      const show = !!on;
      if (show !== st.active) {
        st.active = show;
        root.classList.toggle('on', show);
        if (!show) { endStick(); st.open = 0; st.tuck = 0; st.codes.length = 0; for (const b of root.querySelectorAll('.held')) b.classList.remove('held'); }
      }
      const m = mode || 'wingsuit';
      if (m !== st.mode) {
        st.mode = m;
        root.classList.toggle('is-ready', m === 'ready');
        root.classList.toggle('is-canopy', m === 'canopy');
        btn('wings').textContent = m === 'ready' ? 'Jump' : 'Wings';
      }
    },
    async setTilt(on) {
      if (!on) { st.tilt = false; root.classList.remove('is-tilt'); window.removeEventListener('deviceorientation', onOri); return true; }
      try {
        const D = window.DeviceOrientationEvent;
        if (D && typeof D.requestPermission === 'function') {
          const r = await D.requestPermission();
          if (r !== 'granted') return false;
        }
      } catch (_) { return false; }
      window.addEventListener('deviceorientation', onOri);
      st.tilt = true;
      st.cal = null;
      root.classList.add('is-tilt');
      return true;
    },
    calibrate() { const a = angles(); st.cal = a ? { roll: a.roll, pitch: a.pitch } : null; },
    read() {
      let x = st.x, y = st.y;
      if (st.tilt) {
        const a = angles();
        if (a) {
          if (!st.cal) st.cal = { roll: a.roll, pitch: a.pitch };
          const rx = wrap(a.roll - st.cal.roll) / TILT_ROLL, ry = wrap(a.pitch - st.cal.pitch) / TILT_PITCH;
          x = Math.abs(rx) < TILT_DEAD ? 0 : clamp1(rx);
          y = Math.abs(ry) < TILT_DEAD ? 0 : clamp1(ry);
        } else { x = 0; y = 0; }
      }
      const codes = st.codes.splice(0);
      return { x, y, open: st.open, tuck: st.tuck, codes };
    },
    tiltAngles: angles
  };
  return api;
}
