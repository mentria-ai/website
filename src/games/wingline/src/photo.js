import * as THREE from 'three';

const STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16];
const STOP_K = [1, 0.8, 0.6, 0.42, 0.28, 0.17, 0.08, 0];
const GRADES = [
  { id: 'natural', label: 'Natural', sat: 1, con: 1, vig: 0 },
  { id: 'vivid', label: 'Vivid', sat: 1.18, con: 1.07, vig: 0.1 },
  { id: 'soft', label: 'Soft', sat: 0.84, con: 0.91, vig: 0.06 },
  { id: 'mono', label: 'Mono', sat: 0, con: 1.14, vig: 0.24 },
  { id: 'summer', label: 'Summer', sat: 1, con: 1, vig: 0, season: 'summer' },
  { id: 'autumn', label: 'Autumn', sat: 1, con: 1, vig: 0, season: 'autumn' },
  { id: 'winter', label: 'Winter', sat: 1, con: 1, vig: 0, season: 'winter' },
  { id: 'spring', label: 'Spring', sat: 1, con: 1, vig: 0, season: 'spring' }
];
const SEASON_LIST = ['summer', 'autumn', 'winter', 'spring'];
const MOVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'KeyZ', 'KeyX', 'Comma', 'Period', 'AltLeft', 'AltRight']);
const FOV_MIN = 6.9, FOV_MAX = 90;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const focalOf = (fov) => 12 / Math.tan((fov * Math.PI) / 360);
const fovOf = (mm) => (Math.atan(12 / mm) * 360) / Math.PI;

const CSS = `
.wlp{position:fixed;inset:0;pointer-events:none;z-index:30;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;--u:var(--m,1px);--disp:var(--display,"Bahnschrift","Avenir Next Condensed","Roboto Condensed","Arial Narrow",system-ui)}
.wlp-top b,.wlp-cell i,.wlp-row b,.wlp-save i{font-family:var(--disp)}
.wlp.off{display:none}
.wlp-top{position:absolute;left:calc(var(--u)*28);top:calc(var(--u)*24);display:flex;align-items:baseline;gap:calc(var(--u)*12);text-shadow:0 1px 3px rgba(0,0,0,.45);transition:opacity .3s}
.wlp-top b{font-weight:700;font-size:calc(var(--u)*12);letter-spacing:.22em;text-transform:uppercase}
.wlp-top span{font-size:calc(var(--u)*12);letter-spacing:.12em;text-transform:uppercase;opacity:.75}
.wlp-dock{position:absolute;left:50%;bottom:calc(var(--u)*22);transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*8);transition:opacity .3s}
.wlp-bar{display:flex;gap:1px;background:rgba(255,255,255,.08);border-radius:calc(var(--u)*6);overflow:hidden;pointer-events:auto;box-shadow:0 calc(var(--u)*6) calc(var(--u)*24) rgba(0,0,0,.25)}
.wlp-cell{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:calc(var(--u)*108);padding:calc(var(--u)*8) calc(var(--u)*8) calc(var(--u)*7);background:rgba(12,16,22,.62);user-select:none}
.wlp-cell i{font-style:normal;font-size:calc(var(--u)*10);letter-spacing:.2em;text-transform:uppercase;opacity:.62}
.wlp-row{display:flex;align-items:center;gap:calc(var(--u)*4);margin-top:calc(var(--u)*3)}
.wlp-row b{font-weight:600;font-size:calc(var(--u)*15);min-width:calc(var(--u)*72);text-align:center;font-variant-numeric:tabular-nums}
.wlp-row button{all:unset;cursor:pointer;width:calc(var(--u)*18);height:calc(var(--u)*18);line-height:calc(var(--u)*18);text-align:center;border-radius:calc(var(--u)*4);font-size:calc(var(--u)*13);opacity:.55}
.wlp-row button:hover{opacity:1;background:rgba(255,255,255,.12)}
.wlp-cell kbd{margin-top:calc(var(--u)*4);font:inherit;font-size:calc(var(--u)*10);letter-spacing:.06em;opacity:.5}
.wlp-cell.dim{opacity:.45}
.wlp-save{all:unset;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:calc(var(--u)*104);padding:0 calc(var(--u)*12);background:rgba(255,255,255,.9);color:#10151c}
.wlp-save i{font-style:normal;font-weight:700;font-size:calc(var(--u)*12);letter-spacing:.18em;text-transform:uppercase}
.wlp-save kbd{font:inherit;font-size:calc(var(--u)*10);opacity:.6;margin-top:calc(var(--u)*3)}
.wlp-save:hover{background:#fff}
.wlp-help{font-size:calc(var(--u)*11);letter-spacing:.08em;opacity:.7;text-shadow:0 1px 3px rgba(0,0,0,.5);white-space:nowrap}
.wlp-toast{position:absolute;left:50%;top:calc(var(--u)*26);transform:translateX(-50%);padding:calc(var(--u)*7) calc(var(--u)*14);border-radius:calc(var(--u)*5);background:rgba(12,16,22,.7);font-size:calc(var(--u)*12);letter-spacing:.08em;opacity:0;transition:opacity .35s}
.wlp-toast.on{opacity:1}
.wlp-shut{position:absolute;inset:0;background:#000;opacity:0}
.wlp-shut.go{animation:wlpShut .26s ease-out}
@keyframes wlpShut{0%{opacity:.38}100%{opacity:0}}
.wlp-ret{position:absolute;width:calc(var(--u)*44);height:calc(var(--u)*44);margin:calc(var(--u)*-22) 0 0 calc(var(--u)*-22);opacity:0;transition:opacity .25s;background:
linear-gradient(#fff,#fff) 0 0/10px 1px no-repeat,linear-gradient(#fff,#fff) 0 0/1px 10px no-repeat,
linear-gradient(#fff,#fff) 100% 0/10px 1px no-repeat,linear-gradient(#fff,#fff) 100% 0/1px 10px no-repeat,
linear-gradient(#fff,#fff) 0 100%/10px 1px no-repeat,linear-gradient(#fff,#fff) 0 100%/1px 10px no-repeat,
linear-gradient(#fff,#fff) 100% 100%/10px 1px no-repeat,linear-gradient(#fff,#fff) 100% 100%/1px 10px no-repeat}
.wlp-ret.on{opacity:.9}
.wlp.clean .wlp-dock,.wlp.clean .wlp-top{opacity:0}
.wlp.clean .wlp-bar{pointer-events:none}
html.wl-photo #hud,html.wl-photo #msg,html.wl-photo [data-photo-hide]{visibility:hidden!important}
html.wl-photo canvas{cursor:grab}
html.wl-photo.wl-photo-drag canvas{cursor:grabbing}
`;

function makePanel(doc) {
  if (!doc || !doc.body) return null;
  if (!doc.getElementById('wlp-style')) {
    const s = doc.createElement('style');
    s.id = 'wlp-style';
    s.textContent = CSS;
    doc.head.appendChild(s);
  }
  const root = doc.createElement('div');
  root.className = 'wlp off';
  root.setAttribute('data-photo-ui', '');
  root.innerHTML = '<div class="wlp-shut"></div><div class="wlp-ret"></div><div class="wlp-top"><b>Photo mode</b><span></span></div><div class="wlp-toast"></div>'
    + '<div class="wlp-dock"><div class="wlp-bar">'
    + cell('lens', 'Lens', 'Wheel · Z X')
    + cell('focus', 'Focus', 'Click · F auto')
    + cell('aperture', 'Aperture', '[ ]')
    + cell('exposure', 'Exposure', '− =')
    + cell('grade', 'Grade', 'G')
    + cell('season', 'Season', 'N')
    + '<button class="wlp-save" data-act="save"><i>Save PNG</i><kbd>Enter</kbd></button>'
    + '</div><div class="wlp-help">WASD move · Q E down / up · Shift fast · drag or arrows look · , . roll · R reset · H hide · Esc back</div></div>';
  doc.body.appendChild(root);
  const q = (s) => root.querySelector(s);
  const vals = {};
  for (const k of ['lens', 'focus', 'aperture', 'exposure', 'grade', 'season']) vals[k] = q('[data-k="' + k + '"] b');
  return { root, vals, cells: (k) => q('[data-k="' + k + '"]'), top: q('.wlp-top span'), toast: q('.wlp-toast'), shut: q('.wlp-shut'), ret: q('.wlp-ret'), bar: q('.wlp-bar') };
}

function cell(k, label, keys) {
  return '<div class="wlp-cell" data-k="' + k + '"><i>' + label + '</i><div class="wlp-row"><button data-act="' + k + '" data-d="-1">‹</button><b>–</b><button data-act="' + k + '" data-d="1">›</button></div><kbd>' + keys + '</kbd></div>';
}

export function createPhotoMode(opts = {}) {
  const camera = opts.camera;
  const renderer = opts.renderer;
  const post = opts.post || null;
  const terrain = opts.terrain || null;
  const input = opts.input || null;
  const replay = opts.replay || null;
  const sight = opts.sight || null;
  const doc = typeof document !== 'undefined' ? document : null;
  const canvas = opts.canvas || (renderer && renderer.domElement) || null;
  const keyTarget = opts.keyTarget || (typeof window !== 'undefined' ? window : null);
  let radius = opts.radius || 40;
  const gradeFn = () => (post && typeof post.setGrade === 'function' ? post.setGrade : post && typeof post.setSeason === 'function' ? post.setSeason : null);
  const grades = () => (gradeFn() ? GRADES : GRADES.filter((g) => !g.season));
  const enterKey = opts.key || 'KeyO';
  const panel = makePanel(doc);

  const st = {
    active: false, req: null, t: 0, center: new THREE.Vector3(), aim: new THREE.Vector3(), pos: new THREE.Vector3(), vel: new THREE.Vector3(),
    yaw: 0, pitch: 0, roll: 0, ty: 0, tp: 0, tr: 0, fov: 60, tfov: 60,
    focusAuto: true, focus: 10, stop: 5, ev: 0, shooting: false, grade: 0, seasonIdx: -1, seasonStart: null, clean: false,
    home: { pos: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, fov: 60 },
    look: null, held: new Set(), drag: null, cap: null, toastT: 0, retT: 0, paintT: 0, padPrev: [], lastSaved: null, name: ''
  };
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), wish = new THREE.Vector3(), tmp = new THREE.Vector3(), prevPos = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function seasonApi(ctx) {
    const s = typeof opts.season === 'function' ? opts.season() : opts.season || (ctx && ctx.season && typeof ctx.season.set === 'function' ? ctx.season : null);
    return s && typeof s.set === 'function' ? s : null;
  }
  function seasonNames(s) {
    const l = (opts.seasons && opts.seasons.length ? opts.seasons : s && Array.isArray(s.list) ? s.list : SEASON_LIST);
    return l;
  }
  let lastCtx = null;

  function canEnter() {
    if (typeof opts.canEnter === 'function') { try { return !!opts.canEnter(); } catch (_) { return false; } }
    return true;
  }

  function readCamera() {
    euler.setFromQuaternion(camera.quaternion, 'YXZ');
    st.yaw = st.ty = euler.y;
    st.pitch = st.tp = clamp(euler.x, -1.5, 1.5);
    st.roll = st.tr = clamp(euler.z, -0.6, 0.6);
    st.fov = st.tfov = clamp(camera.fov, FOV_MIN, FOV_MAX);
    st.pos.copy(camera.position);
    st.vel.set(0, 0, 0);
  }

  function doEnter(ctx) {
    const f = ctx && (ctx.flyer || ctx.subject);
    readCamera();
    if (f && f.pos) st.center.copy(f.pos); else st.center.copy(camera.position);
    st.aim.copy(st.center);
    st.aim.y += 0.25;
    st.home.pos.copy(st.pos); st.home.yaw = st.yaw; st.home.pitch = st.pitch; st.home.roll = st.roll; st.home.fov = st.fov;
    st.focusAuto = true;
    st.focus = st.pos.distanceTo(st.aim);
    st.ev = 0;
    st.grade = 0;
    st.stop = 5;
    st.t = 0;
    st.held.clear();
    st.clean = false;
    if (post && post.look) st.look = { exposure: post.look.exposure, saturation: post.look.saturation, contrast: post.look.contrast, vignette: post.look.vignette };
    const s = seasonApi(ctx);
    st.seasonStart = s ? s.name : null;
    st.seasonIdx = s ? Math.max(0, seasonNames(s).indexOf(s.name)) : -1;
    st.name = typeof opts.title === 'function' ? String(opts.title() || '') : opts.title || '';
    st.active = true;
    if (replay) replay.suspended = true;
    if (doc) doc.documentElement.classList.add('wl-photo');
    if (panel) { panel.root.classList.remove('off'); panel.root.classList.remove('clean'); }
    paint(true);
    if (typeof opts.onEnter === 'function') { try { opts.onEnter(); } catch (_) {} }
  }

  function restoreLook() {
    if (post && post.look && st.look) Object.assign(post.look, st.look);
    const gf = gradeFn();
    if (gf && st.gradeSeason) { try { gf.call(post, null); } catch (_) {} }
    st.gradeSeason = null;
  }

  function doExit() {
    if (st.cap) finishCapture();
    st.active = false;
    st.held.clear();
    st.drag = null;
    restoreLook();
    const s = seasonApi(lastCtx);
    if (s && st.seasonStart && s.name !== st.seasonStart) { try { s.set(st.seasonStart); } catch (_) {} }
    if (post) { try { if (post.setDof) post.setDof(10, 0); if (post.setMotion) post.setMotion(opts.motionDefault ? opts.motionDefault() : null); } catch (_) {} }
    if (replay) replay.suspended = false;
    if (doc) doc.documentElement.classList.remove('wl-photo', 'wl-photo-drag');
    if (panel) panel.root.classList.add('off');
    if (input && typeof input.clearPressed === 'function') input.clearPressed();
    if (typeof opts.onExit === 'function') { try { opts.onExit(); } catch (_) {} }
  }

  function stepStop(d) { st.stop = clamp(st.stop + d, 0, STOPS.length - 1); paint(true); }
  function stepEv(d) { st.ev = clamp(Math.round((st.ev + d) * 10) / 10, -2, 2); paint(true); }
  function stepGrade(d) { const n = grades().length; st.grade = (st.grade + d + n) % n; paint(true); }
  function stepSeason(d) {
    const s = seasonApi(lastCtx);
    if (!s) return;
    const names = seasonNames(s);
    st.seasonIdx = (Math.max(0, st.seasonIdx) + d + names.length) % names.length;
    try { s.set(names[st.seasonIdx]); } catch (_) {}
    paint(true);
  }
  function stepZoom(d) {
    st.tfov = clamp(fovOf(clamp(focalOf(st.tfov) * Math.pow(1.12, d), focalOf(FOV_MAX), focalOf(FOV_MIN))), FOV_MIN, FOV_MAX);
  }
  function resetCam() {
    st.pos.copy(st.home.pos); st.vel.set(0, 0, 0);
    st.ty = st.home.yaw; st.tp = st.home.pitch; st.tr = st.home.roll; st.tfov = st.home.fov;
    st.focusAuto = true;
    paint(true);
  }
  function toggleClean() {
    st.clean = !st.clean;
    if (panel) panel.root.classList.toggle('clean', st.clean);
  }

  function onDown(e) {
    if (!st.active) {
      if (e.code === enterKey && !e.repeat && !e.metaKey && !e.ctrlKey && canEnter()) st.req = 'enter';
      return;
    }
    if (e.metaKey || e.ctrlKey) return;
    const c = e.code;
    if (MOVE.has(c)) { st.held.add(c); e.preventDefault(); return; }
    if (e.repeat && c !== 'Minus' && c !== 'Equal' && c !== 'BracketLeft' && c !== 'BracketRight') { e.preventDefault(); return; }
    let used = true;
    if (c === 'Escape' || c === enterKey || c === 'Backspace') st.req = 'exit';
    else if (c === 'Enter' || c === 'NumpadEnter') st.capReq = true;
    else if (c === 'KeyH') toggleClean();
    else if (c === 'KeyF') { st.focusAuto = true; paint(true); }
    else if (c === 'BracketLeft') stepStop(-1);
    else if (c === 'BracketRight') stepStop(1);
    else if (c === 'Minus' || c === 'NumpadSubtract') stepEv(-0.1);
    else if (c === 'Equal' || c === 'NumpadAdd') stepEv(0.1);
    else if (c === 'KeyG') stepGrade(1);
    else if (c === 'KeyN') stepSeason(1);
    else if (c === 'KeyR') resetCam();
    else used = false;
    if (used || c === 'Tab') e.preventDefault();
  }
  function onUp(e) { st.held.delete(e.code); }
  function onBlur() { st.held.clear(); st.drag = null; }

  function inPanel(t) { return !!(panel && t && t.closest && t.closest('.wlp-bar')); }

  function onPointerDown(e) {
    if (!st.active || inPanel(e.target) || e.button > 2) return;
    st.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: 0 };
    if (doc) doc.documentElement.classList.add('wl-photo-drag');
    if (canvas && canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (_) {} }
    e.preventDefault();
  }
  function onPointerMove(e) {
    const d = st.drag;
    if (!st.active || !d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    d.moved += Math.abs(dx) + Math.abs(dy);
    const k = 0.0026 * (st.fov / 60);
    st.ty -= dx * k;
    st.tp = clamp(st.tp - dy * k, -1.5, 1.5);
  }
  function onPointerUp(e) {
    const d = st.drag;
    if (!d || e.pointerId !== d.id) return;
    st.drag = null;
    if (doc) doc.documentElement.classList.remove('wl-photo-drag');
    if (st.active && d.moved < 5) focusAt(e.clientX, e.clientY);
  }
  function onWheel(e) {
    if (!st.active || inPanel(e.target)) return;
    e.preventDefault();
    stepZoom(e.deltaY > 0 ? -1 : 1);
  }
  function onPanelClick(e) {
    const b = e.target.closest && e.target.closest('button[data-act]');
    if (!b || !st.active) return;
    e.preventDefault();
    e.stopPropagation();
    const d = Number(b.dataset.d || 1);
    const a = b.dataset.act;
    if (a === 'save') st.capReq = true;
    else if (a === 'lens') stepZoom(d);
    else if (a === 'focus') { if (st.focusAuto) { st.focusAuto = false; st.focus = clamp(st.focus * (d > 0 ? 1.25 : 0.8), 0.6, 4000); } else st.focus = clamp(st.focus * (d > 0 ? 1.25 : 0.8), 0.6, 4000); paint(true); }
    else if (a === 'aperture') stepStop(d);
    else if (a === 'exposure') stepEv(d * 0.1);
    else if (a === 'grade') stepGrade(d);
    else if (a === 'season') stepSeason(d);
  }

  if (keyTarget) {
    keyTarget.addEventListener('keydown', onDown, true);
    keyTarget.addEventListener('keyup', onUp, true);
    keyTarget.addEventListener('blur', onBlur);
    keyTarget.addEventListener('pointerdown', onPointerDown, true);
    keyTarget.addEventListener('pointermove', onPointerMove, true);
    keyTarget.addEventListener('pointerup', onPointerUp, true);
    keyTarget.addEventListener('pointercancel', onPointerUp, true);
    keyTarget.addEventListener('wheel', onWheel, { passive: false, capture: true });
  }
  if (panel) panel.bar.addEventListener('click', onPanelClick);

  function terrainHit(o, d, maxT) {
    if (!terrain) return Infinity;
    let t0 = 0, t = 0.5, step = 0.5;
    const below = (tt) => o.y + d.y * tt < terrain.getHeight(o.x + d.x * tt, o.z + d.z * tt);
    if (below(0.05)) return 0.05;
    while (t < maxT) {
      if (below(t)) {
        let a = t0, b = t;
        for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (below(m)) b = m; else a = m; }
        return (a + b) / 2;
      }
      t0 = t;
      step = Math.min(40, step * 1.15 + 0.05);
      t += step;
    }
    return Infinity;
  }

  function focusAt(cx, cy) {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1920, h = typeof window !== 'undefined' ? window.innerHeight : 1080;
    ndc.set((cx / w) * 2 - 1, -(cy / h) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    let best = terrainHit(o, d, 6000);
    tmp.copy(st.center).sub(o);
    const along = tmp.dot(d);
    if (along > 0) {
      const off = Math.sqrt(Math.max(0, tmp.lengthSq() - along * along));
      if (off < 1.3 && along < best) best = along;
    }
    if (!Number.isFinite(best)) best = 3000;
    st.focusAuto = false;
    st.focus = clamp(best, 0.6, 4000);
    st.retT = 0.9;
    if (panel) { panel.ret.style.left = cx + 'px'; panel.ret.style.top = cy + 'px'; panel.ret.classList.add('on'); }
    paint(true);
  }

  function pollPad(dt) {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < pads.length; i++) {
      const g = pads[i];
      if (!g || !g.connected) continue;
      const was = st.padPrev[i] || [];
      const now = g.buttons.map((b) => !!(b && b.pressed));
      const hit = (k) => now[k] && !was[k];
      st.padPrev[i] = now;
      if (!st.active) { if (hit(11) && canEnter()) st.req = 'enter'; return null; }
      if (hit(1) || hit(11)) st.req = 'exit';
      if (hit(0)) st.capReq = true;
      if (hit(2)) toggleClean();
      if (hit(3)) stepSeason(1);
      if (hit(10)) { st.focusAuto = true; paint(true); }
      if (hit(12)) stepEv(0.1);
      if (hit(13)) stepEv(-0.1);
      if (hit(14)) stepStop(-1);
      if (hit(15)) stepStop(1);
      const dz = (v) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);
      const lt = g.buttons[6] ? g.buttons[6].value || 0 : 0, rt = g.buttons[7] ? g.buttons[7].value || 0 : 0;
      if (lt > 0.05 || rt > 0.05) st.tfov = clamp(fovOf(clamp(focalOf(st.tfov) * Math.pow(1.9, (rt - lt) * dt), focalOf(FOV_MAX), focalOf(FOV_MIN))), FOV_MIN, FOV_MAX);
      return { mx: dz(g.axes[0] || 0), mz: dz(g.axes[1] || 0), lx: dz(g.axes[2] || 0), ly: dz(g.axes[3] || 0), my: (now[5] ? 1 : 0) - (now[4] ? 1 : 0) };
    }
    return null;
  }

  function constrain(p) {
    tmp.subVectors(p, st.center);
    const L = tmp.length();
    if (L > radius) p.copy(st.center).addScaledVector(tmp, radius / L);
    else if (L < 0.9 && L > 1e-4) p.copy(st.center).addScaledVector(tmp, 0.9 / L);
    if (terrain) {
      let g = terrain.getHeight(p.x, p.z);
      for (const [ox, oz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) g = Math.max(g, terrain.getHeight(p.x + ox, p.z + oz) - 0.25);
      if (p.y < g + 0.7) p.y = g + 0.7;
    }
    if (sight && typeof sight.free === 'function' && !sight.free(p, 0.35)) return false;
    return true;
  }

  function strength() {
    const base = STOP_K[st.stop];
    const mm = focalOf(st.fov);
    return clamp(base * clamp(Math.pow(mm / 35, 0.8), 0.35, 1.8), 0, 1);
  }

  function applyLook() {
    if (!post) return;
    if (post.setMotion) post.setMotion(0);
    if (post.setLens) post.setLens(0);
    if (post.setDof) post.setDof(st.focus, strength());
    const g = grades()[st.grade] || GRADES[0];
    const gf = gradeFn();
    if (gf && (g.season || null) !== (st.gradeSeason || null)) { st.gradeSeason = g.season || null; try { gf.call(post, st.gradeSeason); } catch (_) {} }
    if (post.look && st.look) {
      post.look.exposure = st.look.exposure * Math.pow(2, st.ev);
      post.look.saturation = st.look.saturation * g.sat;
      post.look.contrast = st.look.contrast * g.con;
      post.look.vignette = Math.max(st.look.vignette, g.vig);
    }
  }

  function paint(force) {
    if (!panel || !st.active) return;
    if (!force && st.paintT > 0) return;
    st.paintT = 0.1;
    const v = panel.vals;
    v.lens.textContent = Math.round(focalOf(st.fov)) + ' mm';
    v.focus.textContent = st.focusAuto ? 'Auto' : st.focus < 10 ? st.focus.toFixed(1) + ' m' : st.focus < 1000 ? Math.round(st.focus) + ' m' : '∞';
    v.aperture.textContent = 'f/' + STOPS[st.stop];
    v.exposure.textContent = (st.ev > 0 ? '+' : st.ev < 0 ? '−' : '') + Math.abs(st.ev).toFixed(1) + ' EV';
    const gr = grades()[st.grade] || GRADES[0];
    v.grade.textContent = gr.season ? gr.label + ' grade' : gr.label;
    const s = seasonApi(lastCtx);
    panel.cells('season').style.display = s ? '' : 'none';
    if (s) v.season.textContent = cap(s.name);
    const noDof = !post || !post.setDof || post.quality === 0;
    panel.cells('aperture').classList.toggle('dim', noDof);
    panel.cells('focus').classList.toggle('dim', noDof);
    panel.top.textContent = [st.name, s ? cap(s.name) : ''].filter(Boolean).join(' · ');
  }

  function toast(text) {
    if (!panel) return;
    panel.toast.textContent = text;
    panel.toast.classList.add('on');
    st.toastT = 2.6;
  }

  function fileName() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const slug = (st.name || 'wingline').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'wingline';
    return 'wingline-' + slug + '-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.png';
  }

  function winSize() { return typeof window !== 'undefined' ? [window.innerWidth || 1920, window.innerHeight || 1080] : [1920, 1080]; }

  function beginCapture() {
    const [w, h] = winSize();
    const pr = renderer.getPixelRatio();
    const size = st.capSize;
    st.capSize = null;
    const scale = post && typeof post.scale === 'number' ? post.scale : 1;
    if (size) {
      st.cap = { pr, scale, frames: 0, changed: true, size, aspect: camera.aspect };
      renderer.setPixelRatio(1);
      renderer.setSize(size.w, size.h, false);
      camera.aspect = size.w / size.h;
      camera.updateProjectionMatrix();
      if (post && post.setScale) post.setScale(1);
      if (post && post.setSize) post.setSize(size.w, size.h);
      return;
    }
    const want = clamp(Math.max(1, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1), 1, Math.max(1, 3840 / Math.max(1, w)));
    st.cap = { pr, scale, frames: 0, changed: Math.abs(want - pr) > 1e-3 || scale < 0.999, size: null };
    if (st.cap.changed) {
      renderer.setPixelRatio(want);
      if (post && post.setScale) post.setScale(1);
      if (post && post.setSize) post.setSize(w, h);
    }
  }

  function finishCapture() {
    const c = st.cap;
    st.cap = null;
    if (!c || !c.changed) return;
    const [w, h] = winSize();
    renderer.setPixelRatio(c.pr);
    if (c.size) {
      renderer.setSize(w, h, false);
      camera.aspect = c.aspect || w / h;
      camera.updateProjectionMatrix();
    }
    if (post && post.setScale) post.setScale(c.scale);
    if (post && post.setSize) post.setSize(w, h);
  }

  function shoot(ctx) {
    const name = fileName();
    const pending = st.capWaiters || [];
    st.capWaiters = [];
    st.shooting = true;
    try {
      if (post && post.render) post.render(1 / 60, ctx); else if (renderer && opts.scene) renderer.render(opts.scene, camera);
    } catch (_) {}
    st.shooting = false;
    const cw = canvas.width, ch = canvas.height;
    const silent = !!st.capSilent;
    st.capSilent = false;
    const done = (blob) => {
      st.lastSaved = blob ? { name, size: blob.size, width: cw, height: ch } : null;
      for (const r of pending) { try { r(blob ? { blob, name, width: st.lastSaved.width, height: st.lastSaved.height } : null); } catch (_) {} }
      if (!blob) { toast('Could not save the photo'); return; }
      if (typeof opts.onCapture === 'function') { try { opts.onCapture({ name, width: cw, height: ch, size: blob.size }); } catch (_) {} }
      if (opts.download !== false && !silent && doc) {
        const url = URL.createObjectURL(blob);
        const a = doc.createElement('a');
        a.href = url;
        a.download = name;
        a.style.display = 'none';
        doc.body.appendChild(a);
        try { a.click(); } catch (_) {}
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 15000);
      }
      toast('Saved ' + name);
    };
    try { canvas.toBlob(done, 'image/png'); } catch (_) { done(null); }
    finishCapture();
    if (panel) { panel.shut.classList.remove('go'); void panel.shut.offsetWidth; panel.shut.classList.add('go'); }
  }

  const api = {
    get active() { return st.active; },
    get busy() { return st.active || st.req === 'enter'; },
    get lastSaved() { return st.lastSaved; },
    get state() {
      return { pos: st.pos.toArray().map((n) => +n.toFixed(2)), yaw: +st.yaw.toFixed(3), pitch: +st.pitch.toFixed(3), roll: +st.roll.toFixed(3), fov: +st.fov.toFixed(2), focal: Math.round(focalOf(st.fov)), focus: +st.focus.toFixed(2), auto: st.focusAuto, stop: STOPS[st.stop], dof: +strength().toFixed(3), ev: st.ev, grade: (grades()[st.grade] || GRADES[0]).id, clean: st.clean, center: st.center.toArray().map((n) => +n.toFixed(2)), dist: +st.pos.distanceTo(st.center).toFixed(2) };
    },
    enter() { if (!st.active) st.req = 'enter'; return true; },
    exit() { if (st.active) st.req = 'exit'; },
    toggle() { st.req = st.active ? 'exit' : 'enter'; },
    capture(o = {}) {
      return new Promise((res) => {
        if (!st.active) { res(null); return; }
        (st.capWaiters || (st.capWaiters = [])).push(res);
        st.capSize = o.width && o.height ? { w: Math.round(o.width), h: Math.round(o.height) } : null;
        st.capSilent = o.download === false;
        st.capReq = true;
      });
    },
    set(o = {}) {
      if (o.fov != null) st.tfov = st.fov = clamp(o.fov, FOV_MIN, FOV_MAX);
      if (o.focal != null) st.tfov = st.fov = clamp(fovOf(o.focal), FOV_MIN, FOV_MAX);
      if (o.stop != null) { const i = STOPS.indexOf(o.stop); if (i >= 0) st.stop = i; }
      if (o.ev != null) st.ev = clamp(o.ev, -2, 2);
      if (o.grade != null) { const i = grades().findIndex((g) => g.id === o.grade); if (i >= 0) st.grade = i; }
      if (o.radius != null) radius = Math.max(5, Number(o.radius) || 40);
      if (o.focus === 'auto') st.focusAuto = true; else if (typeof o.focus === 'number') { st.focusAuto = false; st.focus = clamp(o.focus, 0.6, 4000); }
      const vec = (v) => (Array.isArray(v) ? { x: v[0], y: v[1], z: v[2] } : v);
      if (o.target && !o.lookAt) o.lookAt = o.target;
      if (o.pos) { const q = vec(o.pos); st.pos.set(q.x, q.y, q.z); constrain(st.pos); st.vel.set(0, 0, 0); }
      if (o.yaw != null) st.yaw = st.ty = o.yaw;
      if (o.pitch != null) st.pitch = st.tp = clamp(o.pitch, -1.5, 1.5);
      if (o.roll != null) st.roll = st.tr = clamp(o.roll, -0.6, 0.6);
      if (o.lookAt) {
        const q = vec(o.lookAt);
        tmp.set(q.x, q.y, q.z).sub(st.pos);
        if (tmp.lengthSq() > 1e-6) { tmp.normalize(); st.yaw = st.ty = Math.atan2(-tmp.x, -tmp.z); st.pitch = st.tp = Math.asin(clamp(tmp.y, -1, 1)); }
      }
      if (o.clean != null && !!o.clean !== st.clean) toggleClean();
      if (o.season) { const s = seasonApi(lastCtx); if (s) { try { s.set(o.season); st.seasonIdx = seasonNames(s).indexOf(o.season); } catch (_) {} } }
      paint(true);
      return api.state;
    },
    focusAt,
    setQuality() {},
    update(dt, ctx) {
      if (st.shooting) return st.active;
      lastCtx = ctx || lastCtx;
      const rdt = clamp(dt || 0, 0, 0.1);
      const pad = pollPad(rdt);
      if (st.req === 'enter' && !st.active) doEnter(ctx);
      else if (st.req === 'exit' && st.active) doExit();
      st.req = null;
      if (!st.active) return false;
      st.t += rdt;
      st.paintT -= rdt;
      if (st.toastT > 0) { st.toastT -= rdt; if (st.toastT <= 0 && panel) panel.toast.classList.remove('on'); }
      if (st.retT > 0) { st.retT -= rdt; if (st.retT <= 0 && panel) panel.ret.classList.remove('on'); }
      const h = st.held;
      const lookRate = 1.1 * (st.fov / 60);
      if (h.has('ArrowLeft')) st.ty += lookRate * rdt;
      if (h.has('ArrowRight')) st.ty -= lookRate * rdt;
      if (h.has('ArrowUp')) st.tp = clamp(st.tp + lookRate * rdt, -1.5, 1.5);
      if (h.has('ArrowDown')) st.tp = clamp(st.tp - lookRate * rdt, -1.5, 1.5);
      if (h.has('Comma')) st.tr = clamp(st.tr + 0.6 * rdt, -0.6, 0.6);
      if (h.has('Period')) st.tr = clamp(st.tr - 0.6 * rdt, -0.6, 0.6);
      if (h.has('KeyZ')) stepZoom(-rdt * 6);
      if (h.has('KeyX')) stepZoom(rdt * 6);
      if (pad) {
        st.ty -= pad.lx * lookRate * 1.6 * rdt;
        st.tp = clamp(st.tp - pad.ly * lookRate * 1.6 * rdt, -1.5, 1.5);
      }
      const kr = damp(st.drag ? 22 : 14, rdt);
      st.yaw += (st.ty - st.yaw) * kr;
      st.pitch += (st.tp - st.pitch) * kr;
      st.roll += (st.tr - st.roll) * damp(8, rdt);
      st.fov += (st.tfov - st.fov) * damp(10, rdt);
      euler.set(st.pitch, st.yaw, st.roll, 'YXZ');
      camera.quaternion.setFromEuler(euler);
      fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      up.set(0, 1, 0);
      wish.set(0, 0, 0);
      if (h.has('KeyW')) wish.add(fwd);
      if (h.has('KeyS')) wish.sub(fwd);
      if (h.has('KeyD')) wish.add(right);
      if (h.has('KeyA')) wish.sub(right);
      if (h.has('KeyE')) wish.add(up);
      if (h.has('KeyQ')) wish.sub(up);
      if (pad) { wish.addScaledVector(right, pad.mx).addScaledVector(fwd, -pad.mz).addScaledVector(up, pad.my); }
      if (wish.lengthSq() > 1) wish.normalize();
      const fast = h.has('ShiftLeft') || h.has('ShiftRight') ? 3.2 : h.has('AltLeft') || h.has('AltRight') ? 0.3 : 1;
      wish.multiplyScalar(5.5 * fast);
      st.vel.lerp(wish, damp(wish.lengthSq() > 0 ? 6 : 9, rdt));
      tmp.copy(st.pos).addScaledVector(st.vel, rdt);
      prevPos.copy(st.pos);
      st.pos.copy(tmp);
      if (!constrain(st.pos)) { st.pos.copy(prevPos); st.vel.multiplyScalar(0.2); }
      camera.position.copy(st.pos);
      if (Math.abs(camera.fov - st.fov) > 1e-3) { camera.fov = st.fov; camera.updateProjectionMatrix(); }
      camera.updateMatrixWorld();
      if (st.focusAuto) st.focus = Math.max(0.6, st.pos.distanceTo(st.aim));
      applyLook();
      paint(false);
      if (st.capReq && !st.cap && st.t > 0.45) { st.capReq = false; beginCapture(); }
      if (st.cap) {
        st.cap.frames++;
        if (st.cap.frames >= (st.cap.changed ? 16 : 8)) shoot(ctx);
      }
      return true;
    },
    dispose() {
      if (st.active) doExit();
      if (keyTarget) {
        keyTarget.removeEventListener('keydown', onDown, true);
        keyTarget.removeEventListener('keyup', onUp, true);
        keyTarget.removeEventListener('blur', onBlur);
        keyTarget.removeEventListener('pointerdown', onPointerDown, true);
        keyTarget.removeEventListener('pointermove', onPointerMove, true);
        keyTarget.removeEventListener('pointerup', onPointerUp, true);
        keyTarget.removeEventListener('pointercancel', onPointerUp, true);
        keyTarget.removeEventListener('wheel', onWheel, { capture: true });
      }
      if (panel && panel.root.parentNode) panel.root.parentNode.removeChild(panel.root);
    }
  };
  return api;
}
