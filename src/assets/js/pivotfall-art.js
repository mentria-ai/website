(() => {
  'use strict';
  const { FORMS, N, E, S, W } = window.PivotModel;
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const css = (c, a = 1) => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a})`;
  const mix = (a, b, p) => a.map((v, i) => v + (b[i] - v) * p);

  const TONES = ['--syn-orange', '--syn-pink', '--syn-amber', '--syn-purple', '--accent', '--term-fg', '--syn-cyan'].map((n) => rgb(token(n)));
  const HUES = ['--syn-cyan', '--syn-purple', '--accent', '--syn-pink'].map((n) => rgb(token(n)));
  const WARM = rgb(token('--syn-amber'));
  const PALE = rgb(token('--term-fg-strong'));
  const SLATE = rgb(token('--term-subtle'));
  const DARK = [9, 12, 15];

  const spinPoint = (x, y, i) => {
    for (let k = 0; k < i; k++) [x, y] = [100 - y, x];
    return [x, y];
  };
  const K = 0.5523;
  const SIDES = [N, E, S, W];

  function contour(links, corners, d, r) {
    const line = new Path2D();
    const body = new Path2D();
    let begun = false;
    for (let i = 0; i < 4; i++) {
      const top = links & SIDES[i];
      const right = links & SIDES[(i + 1) % 4];
      const left = links & SIDES[(i + 3) % 4];
      const notch = corners & (1 << i);
      const notchLeft = corners & (1 << ((i + 3) % 4));
      const at = (x, y) => spinPoint(x, y, i);
      const go = (x, y) => {
        const q = at(x, y);
        if (begun) body.lineTo(...q);
        else body.moveTo(...q);
        begun = true;
      };
      if (!top) {
        const x0 = left ? 0 : d + r;
        const x1 = right ? 100 : 100 - d - r;
        go(x0, d);
        go(x1, d);
        line.moveTo(...at(x0, d));
        line.lineTo(...at(x1, d));
        if (!right) {
          const bend = [...at(x1 + r * K, d), ...at(100 - d, d + r - r * K), ...at(100 - d, d + r)];
          body.bezierCurveTo(...bend);
          line.bezierCurveTo(...bend);
        }
      } else {
        go(left ? (notchLeft ? d : 0) : d, 0);
        go(right ? (notch ? 100 - d : 100) : 100 - d, 0);
        if (notch) {
          const bend = [...at(100 - d, d * K), ...at(100 - d * K, d), ...at(100, d)];
          body.bezierCurveTo(...bend);
          line.moveTo(...at(100 - d, 0));
          line.bezierCurveTo(...bend);
        }
      }
    }
    body.closePath();
    return { line, body };
  }

  const LOOK = {
    live: { body: 0.2, halo: 1, ink: 1, wide: 6.5, inner: 0.34 },
    rest: { body: 0.12, halo: 0.42, ink: 0.74, wide: 5.5, inner: 0.15 },
    ghost: { body: 0.06, halo: 0, ink: 0.58, wide: 4.5, inner: 0, clear: true },
    dead: { body: 0.05, halo: 0, ink: 0.42, wide: 5, inner: 0.08 },
    lit: { body: 0.92, halo: 1.5, ink: 1, wide: 6, inner: 0, hot: true }
  };

  const PAD = 0.26;
  function sheet(w, h = w) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  class Tiles {
    constructor(px) {
      this.px = px;
      this.pad = Math.ceil(px * PAD);
      this.cache = new Map();
    }
    get(style, kind, links, corners) {
      const key = `${style}${kind}-${links}-${corners}`;
      let c = this.cache.get(key);
      if (!c) {
        c = this.make(style, kind, links, corners);
        this.cache.set(key, c);
      }
      return c;
    }
    make(style, kind, links, corners) {
      const { px, pad } = this;
      const look = LOOK[style];
      const tone = style === 'dead' ? SLATE : TONES[kind];
      const ink = look.hot ? mix(tone, PALE, 0.7) : tone;
      const c = sheet(px + pad * 2);
      const g = c.getContext('2d');
      const k = px / 100;
      const m = pad / k;
      g.translate(pad, pad);
      g.scale(k, k);
      g.beginPath();
      const x0 = links & W ? 0 : -m;
      const y0 = links & N ? 0 : -m;
      g.rect(x0, y0, (links & E ? 100 : 100 + m) - x0, (links & S ? 100 : 100 + m) - y0);
      g.clip();
      const outer = contour(links, corners, 7, 13);
      g.lineJoin = 'round';
      if (!look.clear) {
        g.fillStyle = css(mix(DARK, look.hot ? mix(tone, PALE, 0.25) : tone, look.body));
        g.fill(outer.body);
      } else {
        g.fillStyle = css(tone, look.body);
        g.fill(outer.body);
      }
      if (look.halo) {
        for (const [wide, a] of [[26, 0.075], [17, 0.13], [11, 0.2]]) {
          g.strokeStyle = css(tone, Math.min(1, a * look.halo));
          g.lineWidth = wide;
          g.stroke(outer.line);
        }
      }
      if (look.inner) {
        g.strokeStyle = css(tone, look.inner);
        g.lineWidth = 2.6;
        g.stroke(contour(links, corners, 24, 6).line);
      }
      g.strokeStyle = css(ink, look.ink);
      g.lineWidth = look.wide;
      g.stroke(outer.line);
      if (style === 'live') {
        g.strokeStyle = css(PALE, 0.42);
        g.lineWidth = 2.2;
        g.stroke(outer.line);
      }
      return c;
    }
    put(g, style, cell, x, y) {
      g.drawImage(this.get(style, cell.kind, cell.links, cell.corners), x - this.pad, y - this.pad);
    }
  }

  const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  function cornersOf(linksAt, x, y) {
    const links = linksAt(x, y);
    let out = 0;
    for (let i = 0; i < 4; i++) {
      const a = SIDES[i];
      const b = SIDES[(i + 1) % 4];
      if (!(links & a) || !(links & b)) continue;
      const [ax, ay] = STEP[i];
      const [bx, by] = STEP[(i + 1) % 4];
      if (!(linksAt(x + ax, y + ay) & b) || !(linksAt(x + bx, y + by) & a)) out |= 1 << i;
    }
    return out;
  }

  const PIECES = FORMS.map((forms, kind) => forms.map((cells) => {
    const at = (x, y) => { const c = cells.find((q) => q.x === x && q.y === y); return c ? c.links : 0; };
    return cells.map((c) => ({ x: c.x, y: c.y, kind, links: c.links, corners: cornersOf(at, c.x, c.y) }));
  }));

  function cellsOf(grid) {
    const at = (x, y) => { const c = grid[y] && grid[y][x]; return c ? c.links : 0; };
    const out = [];
    grid.forEach((row, y) => row.forEach((c, x) => {
      if (c) out.push({ x, y, kind: c.kind, links: c.links, corners: cornersOf(at, x, y) });
    }));
    return out;
  }

  const lights = new Map();
  function light(tone) {
    const key = tone.join();
    if (!lights.has(key)) {
      const c = sheet(96);
      const g = c.getContext('2d');
      const f = g.createRadialGradient(48, 48, 0, 48, 48, 48);
      [[0, 1], [0.35, 0.44], [0.7, 0.11], [1, 0]].forEach(([at, a]) => f.addColorStop(at, css(tone, a)));
      g.fillStyle = f;
      g.fillRect(0, 0, 96, 96);
      lights.set(key, c);
    }
    return lights.get(key);
  }

  const minis = new Map();
  function mini(canvas, kind, cell, dim = false) {
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const px = Math.round(cell * ratio);
    if (!minis.has(px)) minis.set(px, new Tiles(px));
    const tiles = minis.get(px);
    const cells = kind === null ? [] : PIECES[kind][0];
    const w = px * 4 + tiles.pad * 2;
    const h = px * 2 + tiles.pad * 2;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${w / ratio}px`;
      canvas.style.height = `${h / ratio}px`;
    }
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, w, h);
    if (!cells.length) return;
    const xs = cells.map((c) => c.x);
    const ys = cells.map((c) => c.y);
    const ox = Math.round((w - (Math.max(...xs) - Math.min(...xs) + 1) * px) / 2) - Math.min(...xs) * px;
    const oy = Math.round((h - (Math.max(...ys) - Math.min(...ys) + 1) * px) / 2) - Math.min(...ys) * px;
    cells.forEach((c) => tiles.put(g, dim ? 'dead' : 'live', c, ox + c.x * px, oy + c.y * px));
  }

  window.PivotArt = { Tiles, PIECES, TONES, HUES, WARM, PALE, SLATE, cellsOf, light, mini, mix, css, sheet };
})();
