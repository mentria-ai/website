(() => {
  'use strict';
  const Art = window.MinesArt;
  const DUR = { digMin: 170, digMax: 190, floodMax: 900, lossMax: 1500, win: 1400, fit: 200, reduced: 180 };
  const OUT = 'cubic-bezier(0.18, 0.75, 0.3, 1)';
  const SOFT = 'cubic-bezier(0.4, 0, 0.2, 1)';
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const span = (t, a, b) => clamp((t - a) / (b - a));
  const soft = (p) => p * p * (3 - 2 * p);
  const out = (p) => 1 - (1 - p) ** 3;
  const gap = (cols, a, b) => Math.hypot(Math.floor(a / cols) - Math.floor(b / cols), (a % cols) - (b % cols));

  function rippleDelays(opened, origin, cols) {
    const away = opened.map((i) => gap(cols, origin, i));
    const far = Math.max(1, ...away);
    const reach = Math.min(far * 46, 600);
    return away.map((d) => reach * Math.pow(d / far, 1.18));
  }

  function lossDelays(mines, hit, cols) {
    const away = mines.map((i) => gap(cols, hit, i));
    const far = Math.max(1, ...away);
    const reach = Math.min(far * 70, 850);
    return mines.map((i, k) => (i === hit ? 0 : 260 + reach * Math.pow(away[k] / far, 1.1)));
  }

  function winDelays(n) {
    const step = Math.min(85, 760 / Math.max(1, n - 1));
    return Array.from({ length: n }, (_, k) => 40 + k * step);
  }

  function random(seed) {
    let a = seed;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  let layer = null;
  let ring = null;
  let grid = null;
  let spotOf = null;
  let pen = null;
  let inked = false;
  const tracks = new Set();
  let frame = 0;
  let last = 0;

  function tick(now) {
    const step = Math.max(0, now - last);
    last = now;
    for (const t of [...tracks]) {
      t.t = t.t < 0 ? 0 : t.t + step;
      if (t.t >= t.len) t.end(true);
    }
    ink();
    frame = tracks.size ? requestAnimationFrame(tick) : 0;
  }

  class Track {
    constructor() {
      this.anims = [];
      this.draws = [];
      this.tidy = [];
      this.t = -1;
      this.len = 1;
      this.over = false;
      this.done = new Promise((res) => { this.res = res; });
    }
    move(el, frames, delay, duration, easing = OUT, pseudoElement) {
      if (!el) return;
      let list = frames;
      if (calm.matches) {
        list = frames.filter((f) => 'opacity' in f).map((f) => ({ opacity: f.opacity }));
        if (list.length < 2 || list.every((f) => f.opacity === list[0].opacity)) return;
        delay = 0;
        duration = DUR.reduced;
      }
      const options = { delay, duration, easing, fill: 'backwards' };
      if (pseudoElement) options.pseudoElement = pseudoElement;
      this.anims.push(el.animate(list, options));
      this.len = Math.max(this.len, delay + duration);
    }
    draw(until, fn) {
      if (calm.matches) return;
      this.draws.push(fn);
      this.len = Math.max(this.len, until);
    }
    play() {
      if (document.hidden) { this.end(false); return this.done; }
      tracks.add(this);
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
      return this.done;
    }
    end(whole) {
      if (this.over) return;
      this.over = true;
      tracks.delete(this);
      this.anims.forEach((a) => a.cancel());
      this.tidy.forEach((fn) => fn());
      this.res(whole);
    }
  }

  function cancelAll() {
    for (const t of [...tracks]) t.end(false);
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    ink();
  }

  function ink() {
    if (!layer) return;
    const jobs = [...tracks].filter((t) => t.draws.length);
    if (!jobs.length) {
      if (!inked) return;
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, layer.width, layer.height);
      layer.style.display = 'none';
      inked = false;
      return;
    }
    const { cols, rows, px } = grid();
    const w = px * cols;
    const h = px * rows;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1600000 / (w * h)));
    const cw = Math.round(w * ratio);
    const ch = Math.round(h * ratio);
    if (layer.width !== cw || layer.height !== ch) {
      layer.width = cw;
      layer.height = ch;
    }
    if (!inked) layer.style.display = 'block';
    inked = true;
    const k = px * ratio;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, cw, ch);
    pen.setTransform(k, 0, 0, k, 0, 0);
    for (const t of jobs) for (const fn of t.draws) fn(pen, t.t);
    pen.globalAlpha = 1;
  }

  const stash = {};
  const once = (key, make) => stash[key] || (stash[key] = make());
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  function sheet(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  const light = (name) => once(`light${name}`, () => {
    const c = sheet(96);
    const g = c.getContext('2d');
    const f = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    [[0, 1], [0.35, 0.44], [0.7, 0.11], [1, 0]].forEach(([at, a]) => f.addColorStop(at, `rgba(0, 0, 0, ${a})`));
    g.fillStyle = f;
    g.fillRect(0, 0, 96, 96);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = token(name);
    g.fillRect(0, 0, 96, 96);
    return c;
  });

  const flare = () => once('flare', () => {
    const c = sheet(144);
    const g = c.getContext('2d');
    const box = new Path2D('M39 27H105Q117 27 117 39V105Q117 117 105 117H39Q27 117 27 105V39Q27 27 39 27Z');
    g.lineJoin = 'round';
    g.strokeStyle = token('--syn-cyan');
    g.fillStyle = token('--syn-cyan');
    for (const [w, a] of [[26, 0.07], [16, 0.13], [9, 0.24]]) {
      g.globalAlpha = a;
      g.lineWidth = w;
      g.stroke(box);
    }
    g.globalAlpha = 0.16;
    g.fill(box);
    g.lineWidth = 3.6;
    for (const [name, a] of [['--syn-cyan-soft', 1], ['--term-fg-strong', 0.6]]) {
      g.globalAlpha = a;
      g.strokeStyle = token(name);
      g.stroke(box);
    }
    return c;
  });

  const SHOT = 192;
  const mine = () => once('mine', () => {
    const probe = box('mine');
    probe.style.visibility = 'hidden';
    layer.parentNode.append(probe);
    const css = getComputedStyle(probe.firstChild);
    const tints = Object.fromEntries(['ink', 'glow', 'body'].map((n) => [n, css.getPropertyValue(`--ms-${n}`).trim()]));
    probe.remove();
    const base = sheet(SHOT);
    Art.paint(base.getContext('2d'), SHOT, tints);
    const small = sheet(50);
    const s = small.getContext('2d', { willReadFrequently: true });
    Art.paint(s, 50, tints);
    const { data } = s.getImageData(0, 0, 50, 50);
    const mask = new Uint8Array(2500);
    for (let i = 0; i < 2500; i++) mask[i] = data[i * 4 + 3] > 120 ? 1 : 0;
    return { base, mask, tints };
  });

  const KIND = { flag: ['flag'], q: ['q'], mine: ['mine'], scar: ['mine'], wrong: ['flag', 'cross'], lit: ['flag'] };
  function box(kind) {
    const t = once(`box${kind}`, () => {
      const el = document.createElement('template');
      el.innerHTML = `<span class="ms-box is-${kind}" data-kind="${kind}">${KIND[kind].map(Art.svg).join('')}</span>`;
      return el;
    });
    return t.content.firstChild.cloneNode(true);
  }
  const art = (tile) => tile.querySelector('.ms-box:not(.is-gone)');
  const gone = (tile) => [...tile.querySelectorAll('.ms-box.is-gone')];
  const lid = (tile) => tile.querySelector('.lid');
  const mid = (tile) => { const p = spotOf(Number(tile.dataset.idx)); return { x: p.x + 0.5, y: p.y + 0.5 }; };

  function put(tile, kind, keep) {
    const now = art(tile);
    if ((now ? now.dataset.kind : '') === kind) return now;
    if (now && keep) now.classList.add('is-gone');
    else if (now) now.remove();
    if (!kind) return null;
    const el = box(kind);
    tile.append(el);
    return el;
  }

  function shed(track, tile, wait, length = 120, frames = [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.8)' }]) {
    for (const old of gone(tile)) {
      track.move(old, frames, wait, length, SOFT);
      track.tidy.push(() => old.remove());
    }
  }

  function lift(track, tile, wait, length, plain) {
    track.move(lid(tile), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.82)' }], wait, length, SOFT);
    const num = plain ? null : tile.querySelector('.num');
    track.move(num, [{ opacity: 0, transform: 'scale(0.7)' }, { opacity: 1, transform: 'none' }], wait + length * 0.36, length * 0.85);
  }

  function glint(track, spots) {
    const img = flare();
    track.draw(Math.max(...spots.map((s) => s.wait)) + 270, (g, t) => {
      for (const s of spots) {
        const u = t - s.wait;
        const p = (u + 30) / 300;
        if (p <= 0 || p >= 1) continue;
        const k = 1.6 * lerp(0.96, 0.8, soft(span(u, 0, 230)));
        g.globalAlpha = s.a * (p < 0.24 ? soft(p / 0.24) : 1 - soft((p - 0.24) / 0.76));
        g.drawImage(img, s.x - k / 2, s.y - k / 2, k, k);
      }
    });
  }

  function flood(tiles, delays) {
    if (!tiles.length) return Promise.resolve(true);
    const track = new Track();
    const single = tiles.length === 1;
    const vast = tiles.length > 160;
    const end = Math.max(1, ...delays);
    const spots = tiles.map((tile, k) => {
      const wait = delays[k];
      const p = wait / end;
      shed(track, tile, wait);
      lift(track, tile, wait, single ? DUR.digMin : lerp(180, DUR.digMax, p), vast);
      return { ...mid(tile), wait, a: single ? 0.75 : lerp(0.9, 0.5, p) };
    });
    glint(track, spots);
    return track.play();
  }

  const dig = (tile, delay = 0) => flood([tile], [delay]);

  function edges(tiles, delays, on, length = 220) {
    if (!tiles.length) return Promise.resolve(true);
    const track = new Track();
    if (!on) {
      tiles.forEach((tile) => tile.classList.add('is-dim'));
      track.tidy.push(() => tiles.forEach((tile) => tile.classList.remove('is-dim')));
    }
    tiles.forEach((tile, k) => track.move(lid(tile), on ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], delays[k], length, SOFT, '::after'));
    return track.play();
  }

  function mark(tile, kind) {
    const old = art(tile);
    if ((old ? old.dataset.kind : '') === kind) return Promise.resolve(true);
    const track = new Track();
    const now = put(tile, kind, true);
    if (old) {
      const cloth = old.querySelector('.ms-cloth');
      if (cloth) track.move(cloth, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px) scaleX(0.08) skewY(18deg)' }], 0, 130, SOFT);
      else track.move(old.querySelector('.ms-hook'), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(6px) scale(0.5, 0.1)' }], 0, 130, SOFT);
      track.move(old, [{ opacity: 1, transform: 'none' }, { opacity: 1, transform: 'none', offset: 0.35 }, { opacity: 0, transform: 'translateY(-26%)' }], 0, 200, SOFT);
      track.tidy.push(() => old.remove());
    }
    const from = old ? 110 : 0;
    const drop = [{ opacity: 0, transform: 'translateY(-34px)' }, { opacity: 1, transform: 'none' }];
    if (kind === 'flag') {
      track.move(now.querySelector('.ms-pole'), drop, from, 150);
      track.move(now.querySelector('.ms-cloth'), [
        { opacity: 0, transform: 'translateY(8px) scaleX(0.05) skewY(24deg)' },
        { opacity: 1, transform: 'translateY(1px) scaleX(0.72) skewY(8deg)', offset: 0.5 },
        { opacity: 1, transform: 'none' }
      ], from + 100, 230);
    }
    if (kind === 'q') {
      track.move(now.querySelector('.ms-dot'), drop, from, 150);
      track.move(now.querySelector('.ms-hook'), [
        { opacity: 0, transform: 'scale(0.4, 0.05)' },
        { opacity: 1, transform: 'scale(0.86, 0.7)', offset: 0.5 },
        { opacity: 1, transform: 'none' }
      ], from + 90, 220);
    }
    return track.play();
  }

  function chord(numEl, ok, near = []) {
    const track = new Track();
    if (ok) {
      const { px } = grid();
      const c = mid(numEl.closest('[data-idx]'));
      ring.style.left = `${(c.x - 1.5) * px}px`;
      ring.style.top = `${(c.y - 1.5) * px}px`;
      track.move(ring, [
        { opacity: 0, transform: 'scale(0.36)' },
        { opacity: 0.6, transform: 'scale(0.72)', offset: 0.42 },
        { opacity: 0, transform: 'scale(1)' }
      ], 0, 300);
      return track.play();
    }
    for (const tile of near) {
      const el = document.createElement('i');
      el.className = 'need';
      tile.append(el);
      track.move(el, [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], 0, 420, SOFT);
      track.tidy.push(() => el.remove());
    }
    return track.play();
  }

  function bloom(track, spots, name, strength, length) {
    if (!spots.length) return;
    const img = light(name);
    track.draw(Math.max(...spots.map((s) => s.wait)) + length, (g, t) => {
      for (const s of spots) {
        const p = (t - s.wait) / length;
        if (p <= 0 || p >= 1) continue;
        const k = lerp(1.1, 2.1, out(p));
        g.globalAlpha = strength * (p < 0.25 ? soft(p / 0.25) : 1 - soft((p - 0.25) / 0.75));
        g.drawImage(img, s.x - k / 2, s.y - k / 2, k, k);
      }
    });
  }

  function burst(track, at, start) {
    const { base, mask, tints } = mine();
    const pink = token('--syn-pink');
    const glow = light('--syn-pink');
    const rnd = random(17);
    const cell = 0.12;
    const parts = [];
    for (let y = 0.08; y < 0.91; y += cell) {
      for (let x = 0.08; x < 0.91; x += cell) {
        let hits = 0;
        for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) hits += mask[Math.floor((y + cell * (j + 0.5) / 4) * 50) * 50 + Math.floor((x + cell * (k + 0.5) / 4) * 50)] || 0;
        if (hits < 4) continue;
        const cx = x + cell / 2 - 0.5;
        const cy = y + cell / 2 - 0.5;
        const r = Math.hypot(cx, cy);
        const a = Math.atan2(cy, cx) + (rnd() - 0.5) * 0.7;
        const go = lerp(0.35, 1.5, rnd()) * (0.5 + r * 1.4);
        parts.push({ x, y, cx, cy, dx: Math.cos(a) * go, dy: Math.sin(a) * go, wait: (0.42 - r) * 90 + rnd() * 50, keep: lerp(0.55, 1.05, rnd()), pale: rnd() < 0.16, life: lerp(420, 640, rnd()) });
      }
    }
    const crack = start + 130;
    track.draw(crack + 780, (g, t) => {
      const b = span(t, crack - 40, crack + 520);
      if (b > 0 && b < 1) {
        const k = lerp(1.2, 4.2, out(b));
        g.globalAlpha = 0.55 * (b < 0.16 ? soft(b / 0.16) : 1 - soft((b - 0.16) / 0.84));
        g.drawImage(glow, at.x - k / 2, at.y - k / 2, k, k);
      }
      const come = out(span(t, start - 20, start + 110));
      for (const f of parts) {
        const u = t - crack - f.wait;
        const fade = come * (1 - soft(span(u, f.life * 0.42, f.life)));
        if (fade <= 0) continue;
        const m = out(span(u, -30, 110));
        const q = out(span(u, 0, f.life));
        const px = at.x + f.cx * lerp(0.7, 1, come) + f.dx * q;
        const py = at.y + f.cy * lerp(0.7, 1, come) + f.dy * q;
        const w = cell * lerp(1, f.keep, q) * lerp(0.7, 1, come);
        if (m < 1) {
          g.globalAlpha = fade * (1 - m);
          g.drawImage(base, f.x * SHOT, f.y * SHOT, cell * SHOT, cell * SHOT, px - w / 2, py - w / 2, w, w);
        }
        if (m > 0) {
          g.globalAlpha = fade * m;
          g.fillStyle = f.pale ? tints.ink : pink;
          g.fillRect(px - w * 0.44, py - w * 0.44, w * 0.88, w * 0.88);
        }
      }
    });
  }

  function loss(canvas, tiles, hitIdx, delays, wait = 0) {
    if (canvas && canvas !== layer) stand(canvas);
    const track = new Track();
    const flashes = [];
    tiles.forEach((tile, k) => {
      const t = wait + delays[k];
      const now = art(tile);
      if (Number(tile.dataset.idx) === hitIdx) {
        shed(track, tile, t);
        lift(track, tile, t, 130, true);
        track.move(now, [{ opacity: 0 }, { opacity: 0.34 }], t + 620, 420, SOFT);
        burst(track, mid(tile), t + 50);
      } else if (now.dataset.kind === 'wrong') {
        shed(track, tile, t, 200, [{ opacity: 1 }, { opacity: 0 }]);
        track.move(now, [{ opacity: 0 }, { opacity: 1 }], t, 200, SOFT);
        track.move(now.querySelector('.ms-strike'), [{ opacity: 0, transform: 'scale(1.5)' }, { opacity: 1, transform: 'none' }], t + 80, 200);
      } else {
        shed(track, tile, t);
        lift(track, tile, t, 170, true);
        track.move(now, [{ opacity: 0, transform: 'scale(0.55)' }, { opacity: 1, transform: 'none' }], t + 40, 210);
        flashes.push({ ...mid(tile), wait: t + 40 });
      }
    });
    bloom(track, flashes, '--syn-pink', 0.5, 340);
    return track.play();
  }

  function win(tiles, wait = 0) {
    const track = new Track();
    const delays = winDelays(tiles.length);
    const spots = tiles.map((tile, k) => {
      const t = wait + delays[k];
      const now = art(tile);
      const olds = gone(tile);
      if (olds.some((el) => el.dataset.kind === 'flag')) {
        shed(track, tile, t, 300, [{ opacity: 1, transform: 'none' }, { opacity: 1, transform: 'translateY(-7%)', offset: 0.45 }, { opacity: 0, transform: 'none' }]);
        track.move(now, [{ opacity: 0, transform: 'none' }, { opacity: 0.5, transform: 'translateY(-7%)', offset: 0.45 }, { opacity: 1, transform: 'none' }], t, 300, SOFT);
      } else {
        shed(track, tile, t);
        track.move(now, [{ opacity: 0, transform: 'translateY(-26%)' }, { opacity: 1, transform: 'none' }], t, 260);
      }
      return { ...mid(tile), wait: t + 90 };
    });
    bloom(track, spots, '--accent', 0.42, 510);
    return track.play();
  }

  function stand(canvas) {
    layer = canvas;
    pen = canvas.getContext('2d');
    canvas.style.display = 'none';
  }

  function mount(o) {
    stand(o.layer);
    ({ ring, grid, spot: spotOf } = o);
    const warm = () => { flare(); mine(); light('--syn-pink'); light('--accent'); };
    if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 1500 });
    else setTimeout(warm, 300);
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAll(); });

  window.MinesFx = { DUR, rippleDelays, lossDelays, winDelays, mount, put, dig, flood, edges, mark, chord, loss, win, cancelAll, busy: () => tracks.size > 0, calm: () => calm.matches };
})();
