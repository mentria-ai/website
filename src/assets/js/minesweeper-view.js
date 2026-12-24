(() => {
  'use strict';
  const SLIP = 10;
  const HOLD = 350;
  const MOST = 52;
  const ROOMY = 46;
  const RIM = 2;
  const SLACK = 10;
  const GLIDE = 200;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const soft = (p) => p * p * (3 - 2 * p);

  function fit(rows, cols, boxW, boxH, portraitPhone, dpr = 1) {
    const transposed = !!portraitPhone && cols > rows;
    const across = transposed ? rows : cols;
    const down = transposed ? cols : rows;
    const tile = Math.floor(Math.min(boxW / across, boxH / down) * dpr) / dpr;
    return { tile, transposed, w: tile * across, h: tile * down };
  }

  const feel = (hold = HOLD, slip = SLIP) => ({ kind: '', hold, slip, down: new Set(), id: null, x: 0, y: 0, t: 0 });

  function feed(g, e) {
    if (e.type === 'down') {
      g.down.add(e.id);
      if (g.down.size > 1) g.kind = 'pinch';
      else if (g.id === null) Object.assign(g, { id: e.id, x: e.x, y: e.y, t: e.t });
      return g.kind;
    }
    if (!g.down.has(e.id)) return g.kind;
    if (!g.kind) {
      if (e.type === 'cancel') g.kind = 'none';
      else if (e.t - g.t >= g.hold) g.kind = 'hold';
      else if (Math.hypot(e.x - g.x, e.y - g.y) > g.slip) g.kind = 'pan';
      else if (e.type === 'up') g.kind = 'tap';
    }
    if (e.type !== 'move') g.down.delete(e.id);
    return g.kind;
  }

  function classify(events) {
    const g = feel();
    events.forEach((e) => feed(g, e));
    return g.kind || 'none';
  }

  function create(o) {
    const { stage, board } = o;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const dpr = () => window.devicePixelRatio || 1;
    const ready = o.ready || (() => true);
    let rows = 0;
    let cols = 0;
    let turned = false;
    let across = 0;
    let down = 0;
    let whole = 0;
    let px = 0;
    let k = 1;
    let x = 0;
    let y = 0;
    let near = false;
    let glide = 0;
    let landed = null;

    board.style.transformOrigin = '0 0';
    const tile = () => px * k;
    const most = () => Math.max(MOST, whole);
    const snap = (v) => Math.floor(v * dpr() + 0.001) / dpr();

    function size(v) {
      if (v === px) return;
      px = v;
      board.style.setProperty('--s', `${v}px`);
    }

    function hold() {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      const bw = across * tile();
      const bh = down * tile();
      x = w - bw >= RIM * 2 ? (w - bw) / 2 : clamp(x, w - bw - RIM, RIM);
      y = h - bh >= RIM * 2 ? (h - bh) / 2 : clamp(y, h - bh - RIM, RIM);
    }

    function place() { board.style.transform = `translate(${x}px, ${y}px)${k === 1 ? '' : ` scale(${k})`}`; }

    function flag() {
      const now = tile() > whole * 1.03;
      if (now === near) return;
      near = now;
      if (o.onZoom) o.onZoom(near ? tile() / whole : 1);
    }

    function settle() {
      if (!glide) return;
      cancelAnimationFrame(glide);
      glide = 0;
      landed();
    }

    function rest(to) {
      settle();
      board.style.willChange = '';
      const ratio = tile() ? to / tile() : 1;
      const cx = stage.clientWidth / 2;
      const cy = stage.clientHeight / 2;
      x = cx - (cx - x) * ratio;
      y = cy - (cy - y) * ratio;
      size(to);
      k = 1;
      hold();
      x = snap(x);
      y = snap(y);
      place();
      flag();
    }

    function layout(keep) {
      const box = o.room ? o.room() : { w: stage.clientWidth, h: stage.clientHeight };
      if (!rows || box.w <= RIM * 2 || box.h <= RIM * 2) return;
      const f = fit(rows, cols, box.w - RIM * 2, box.h - RIM * 2, o.portrait ? o.portrait() : false, dpr());
      const turn = f.transposed !== turned || !across;
      if (turn) {
        turned = f.transposed;
        across = turned ? rows : cols;
        down = turned ? cols : rows;
        board.style.setProperty('--c', across);
        board.style.setProperty('--r', down);
        if (o.onTurn) o.onTurn(turned);
      }
      const had = keep && near && !turn ? tile() : 0;
      whole = Math.min(f.tile, ROOMY);
      if (o.onFit) o.onFit(whole, down);
      rest(had > whole * 1.03 ? snap(Math.min(had, most())) : whole);
    }

    function setBoard(r, c) {
      rows = r;
      cols = c;
      across = 0;
      reset();
      layout(false);
    }

    function lift() {
      settle();
      const base = snap(Math.sqrt(whole * most()));
      const now = tile();
      board.style.willChange = 'transform';
      if (Math.abs(px - base) < 0.5) return;
      size(base);
      k = now / base;
      place();
    }

    function pin(cx, cy) {
      const r = stage.getBoundingClientRect();
      return { bx: (cx - r.left - x) / tile(), by: (cy - r.top - y) / tile() };
    }

    function zoom(cx, cy, to, at) {
      const r = stage.getBoundingClientRect();
      const next = clamp(to, whole, most());
      k = next / px;
      x = cx - r.left - at.bx * next;
      y = cy - r.top - at.by * next;
      hold();
      place();
      flag();
    }

    function pan(dx, dy) {
      x += dx;
      y += dy;
      hold();
      place();
    }

    function commit() {
      if (tile() < whole * 1.05) { rest(whole); return; }
      if (Math.abs(tile() - px) >= 0.01) { rest(snap(tile())); return; }
      board.style.willChange = '';
      x = snap(x);
      y = snap(y);
      place();
    }

    function fitNow(animate) {
      const turning = wheel;
      clearTimeout(wheel);
      wheel = 0;
      if (!near) {
        if (turning) rest(whole);
        return Promise.resolve();
      }
      if (!animate || calm.matches || document.hidden) { rest(whole); return Promise.resolve(); }
      lift();
      const from = { tile: tile(), x, y };
      const end = { x: (stage.clientWidth - across * whole) / 2, y: (stage.clientHeight - down * whole) / 2 };
      near = false;
      if (o.onZoom) o.onZoom(1);
      const start = performance.now();
      return new Promise((done) => {
        landed = done;
        const step = (now) => {
          const p = soft(clamp((now - start) / GLIDE, 0, 1));
          k = lerp(from.tile, whole, p) / px;
          x = lerp(from.x, end.x, p);
          y = lerp(from.y, end.y, p);
          place();
          if (p < 1) glide = requestAnimationFrame(step);
          else rest(whole);
        };
        glide = requestAnimationFrame(step);
      });
    }

    const spot = (i) => { const r = Math.floor(i / cols); const c = i % cols; return turned ? { x: r, y: c } : { x: c, y: r }; };
    const at = (cx, cy) => (cx < 0 || cy < 0 || cx >= across || cy >= down ? -1 : turned ? cx * cols + cy : cy * cols + cx);

    function reveal(i) {
      if (!near) return;
      const c = spot(i);
      const s = tile();
      const left = x + c.x * s;
      const top = y + c.y * s;
      const dx = Math.max(0, s - left) - Math.max(0, left + s * 2 - stage.clientWidth);
      const dy = Math.max(0, s - top) - Math.max(0, top + s * 2 - stage.clientHeight);
      if (dx || dy) pan(dx, dy);
    }

    function toCell(clientX, clientY) {
      if (!across) return -1;
      const r = stage.getBoundingClientRect();
      const s = tile();
      const bx = clientX - r.left - x;
      const by = clientY - r.top - y;
      if (bx < -SLACK || by < -SLACK || bx > across * s + SLACK || by > down * s + SLACK) return -1;
      return at(clamp(Math.floor(bx / s), 0, across - 1), clamp(Math.floor(by / s), 0, down - 1));
    }

    const live = new Map();
    const guard = { held: false, until: 0 };
    let g = null;
    let pointer = '';
    let grip = null;
    let pressed = -1;
    let timer = 0;
    let glowing = [];
    let shut = false;

    function drop() {
      clearTimeout(timer);
      glowing.forEach((el) => el.classList.remove('is-press'));
      glowing = [];
      pressed = -1;
    }

    function reset() {
      drop();
      live.clear();
      g = null;
      clearTimeout(wheel);
      wheel = 0;
    }

    function held() {
      const i = pressed;
      if (i < 0 || !ready()) { drop(); return; }
      if (o.onHold(i) === false) {
        g.kind = '';
        g.hold = Infinity;
        return;
      }
      drop();
      guard.held = true;
      if (navigator.vibrate) navigator.vibrate(15);
    }

    function press(e) {
      if (glide) { rest(whole); return; }
      const i = toCell(e.clientX, e.clientY);
      if (i < 0 || !ready()) return;
      pressed = i;
      glowing = o.lit ? o.lit(i) : [];
      glowing.forEach((el) => el.classList.add('is-press'));
      if (g.hold === Infinity) return;
      timer = setTimeout(() => {
        if (!g || g.kind) return;
        g.kind = 'hold';
        held();
      }, HOLD);
    }

    const pair = () => {
      const [a, b] = [...live.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)) };
    };
    function hug() {
      const now = pair();
      grip = { d: now.d, tile: tile(), pin: pin(now.x, now.y) };
    }
    function grab(id) { try { stage.setPointerCapture(id); } catch (err) { return; } }
    const event = (type, e) => ({ type, id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp });

    stage.addEventListener('pointerdown', (e) => {
      pointer = e.pointerType;
      shut = !ready();
      guard.held = false;
      guard.until = 0;
      const mouse = e.pointerType === 'mouse';
      if (mouse && e.button) return;
      if (e.isPrimary) { drop(); live.clear(); g = null; }
      if (!g) g = feel(mouse ? Infinity : HOLD, mouse && !near ? Infinity : SLIP);
      live.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (feed(g, event('down', e)) === 'pinch') {
        drop();
        if (live.size === 2) { lift(); hug(); }
        return;
      }
      if (mouse) grab(e.pointerId);
      press(e);
    });

    stage.addEventListener('pointermove', (e) => {
      const p = live.get(e.pointerId);
      if (!p || !g) return;
      const was = g.kind;
      const kind = feed(g, event('move', e));
      if (!kind && g.slip === Infinity && glowing.length) {
        const on = toCell(e.clientX, e.clientY) === pressed;
        glowing.forEach((el) => el.classList.toggle('is-press', on));
      }
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (!kind) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (kind === 'pinch' && live.size > 1) {
        const now = pair();
        grip.tile = clamp(grip.tile * now.d / grip.d, whole, most());
        grip.d = now.d;
        zoom(now.x, now.y, grip.tile, grip.pin);
      } else if (kind === 'pinch' || (kind === 'pan' && was === 'pan')) {
        if (near) pan(dx, dy);
      } else if (kind === 'pan') {
        drop();
        if (near) board.style.willChange = 'transform';
      } else if (kind === 'hold' && was !== 'hold') held();
    });

    function leave(e) {
      if (!live.delete(e.pointerId) || !g) return;
      const was = g.kind;
      feed(g, event(e.type === 'pointerup' ? 'up' : 'cancel', e));
      guard.until = performance.now() + 700;
      if (g.kind === 'hold' && was !== 'hold') {
        held();
        if (!g.kind) g.kind = 'tap';
      }
      if (live.size) {
        if (live.size > 1) hug();
        return;
      }
      const { kind } = g;
      const i = g.slip === Infinity && toCell(e.clientX, e.clientY) !== pressed ? -1 : pressed;
      drop();
      g = null;
      if (kind === 'pan' || kind === 'pinch') commit();
      if (kind === 'tap' && i >= 0 && ready()) o.onTap(i);
    }
    stage.addEventListener('pointerup', leave);
    stage.addEventListener('pointercancel', leave);

    stage.addEventListener('click', (e) => {
      if (!guard.held && performance.now() > guard.until) return;
      guard.held = false;
      guard.until = 0;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    stage.addEventListener('click', (e) => {
      const el = e.target.closest('[data-idx]');
      if (el && ready()) o.onTap(Number(el.dataset.idx));
    });

    ['contextmenu', 'selectstart', 'dragstart'].forEach((type) => stage.addEventListener(type, (e) => e.preventDefault(), true));
    stage.addEventListener('contextmenu', (e) => {
      if ((e.pointerType || pointer || 'mouse') !== 'mouse') return;
      drop();
      if (g && !g.kind) g.kind = 'none';
      const i = toCell(e.clientX, e.clientY);
      if (i >= 0 && !shut && ready()) (o.onMenu || o.onHold)(i);
    });
    stage.addEventListener('mousedown', (e) => { if (shut) e.preventDefault(); });
    stage.addEventListener('keydown', () => { shut = false; });

    stage.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    stage.addEventListener('touchend', (e) => { if (guard.held && e.cancelable) e.preventDefault(); }, { passive: false });
    stage.addEventListener('dblclick', (e) => e.preventDefault());

    let wheel = 0;
    let hover = null;
    const later = () => { clearTimeout(wheel); wheel = setTimeout(() => { wheel = 0; if (!live.size) commit(); }, 160); };
    stage.addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (live.size || glide) return;
      if (!wheel) lift();
      if (!wheel || Math.hypot(e.clientX - hover.x, e.clientY - hover.y) > 4) hover = { x: e.clientX, y: e.clientY, pin: pin(e.clientX, e.clientY) };
      const by = clamp(e.deltaY * (e.deltaMode ? 16 : 1), -24, 24);
      zoom(e.clientX, e.clientY, tile() * Math.exp(-by * 0.0105), hover.pin);
      later();
    }, { passive: false });

    let base = 0;
    stage.addEventListener('gesturestart', (e) => {
      e.preventDefault();
      if (live.size) return;
      lift();
      base = tile();
      hover = { x: e.clientX, y: e.clientY, pin: pin(e.clientX, e.clientY) };
    });
    stage.addEventListener('gesturechange', (e) => {
      e.preventDefault();
      if (live.size || !base || glide) return;
      zoom(e.clientX, e.clientY, base * e.scale, hover.pin);
      later();
    });
    stage.addEventListener('gestureend', (e) => { e.preventDefault(); base = 0; });

    return { setBoard, layout, fitNow, reveal, toCell, spot, at, reset, zoomed: () => near, turned: () => turned, size: () => ({ cols: across, rows: down, px, tile: tile() }) };
  }

  window.MinesView = { SLIP, HOLD, MOST, GLIDE, fit, classify, create };
})();
