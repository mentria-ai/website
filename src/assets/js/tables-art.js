(() => {
  'use strict';
  const { lerp } = window.TablesFx;
  const TAU = Math.PI * 2;
  const TONE = [
    { core: '#a5f3fc', glow: '#22d3ee', fill: '#0c3641', light: '#67e8f9' },
    { core: '#fcc4e0', glow: '#f472b6', fill: '#451a33', light: '#f9a8d4' }
  ];
  const PIP = [
    null,
    { lit: '#67e8f9', glow: '#22d3ee' },
    { lit: '#86efac', glow: '#4ade80' },
    { lit: '#fcd34d', glow: '#fbbf24' },
    { lit: '#f9a8d4', glow: '#f472b6' },
    { lit: '#c4b5fd', glow: '#a78bfa' },
    { lit: '#ffb454', glow: '#ff9500' }
  ];
  const PLAIN = { lit: '#e9fdff', glow: '#22d3ee' };
  const DOTS = [
    [],
    [[0, 0]],
    [[-1, -1], [1, 1]],
    [[-1, -1], [0, 0], [1, 1]],
    [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    [[-1, -1], [0, -1], [1, -1], [-1, 1], [0, 1], [1, 1]]
  ];
  const STAR = 'M0 -1C0.078 -0.283 0.204 -0.165 1 0C0.204 0.165 0.078 0.283 0 1C-0.078 0.283 -0.204 0.165 -1 0C-0.204 -0.165 -0.078 -0.283 0 -1Z';
  const SPARK = new Path2D(STAR);
  const BOX = 1.36;
  const TILE = { w: 2.6, h: 1.6, r: 0.17, gap: 0.045 };

  const store = new Map();
  function cached(key, w, h, draw) {
    let c = store.get(key);
    if (c) return c;
    if (store.size > 260) store.clear();
    c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    draw(c.getContext('2d'), c);
    store.set(key, c);
    return c;
  }

  function round(c, x, y, w, h, r) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
  }

  function checker(side, px) {
    const size = Math.ceil(px * BOX);
    return cached(`c${side}${px}`, size, size, (c) => {
      const t = TONE[side];
      c.translate(size / 2, size / 2);
      c.scale(px, px);
      const thin = Math.max(0.034, 1.3 / px);
      const ring = new Path2D();
      ring.arc(0, 0, 0.43, 0, TAU);
      for (const [w, a] of [[0.16, 0.1], [0.085, 0.24]]) {
        c.globalAlpha = a;
        c.strokeStyle = t.glow;
        c.lineWidth = w;
        c.stroke(ring);
      }
      c.globalAlpha = 1;
      c.fillStyle = t.fill;
      c.fill(ring);
      c.strokeStyle = t.core;
      c.lineWidth = Math.max(0.042, 1.4 / px);
      c.stroke(ring);
      c.lineWidth = thin;
      if (!side) {
        c.globalAlpha = 0.72;
        c.beginPath();
        c.arc(0, 0, 0.27, 0, TAU);
        c.stroke();
        return;
      }
      c.scale(0.27, 0.27);
      c.globalAlpha = 0.16;
      c.fillStyle = t.glow;
      c.fill(SPARK);
      c.globalAlpha = 0.92;
      c.lineWidth = thin / 0.27;
      c.lineJoin = 'round';
      c.stroke(SPARK);
    });
  }

  function rim(side, px, flat) {
    const w = flat ? 1.16 : 0.5;
    const h = flat ? 0.5 : 1.16;
    return cached(`r${side}${px}${flat ? 1 : 0}`, px * w, px * h, (c, el) => {
      const t = TONE[side];
      c.translate(el.width / 2, el.height / 2);
      c.scale(px, px);
      const a = flat ? 0.87 : 0.25;
      const b = flat ? 0.25 : 0.87;
      for (const [l, o] of [[0.14, 0.1], [0.075, 0.22]]) {
        c.globalAlpha = o;
        c.strokeStyle = t.glow;
        c.lineWidth = l;
        round(c, -a / 2, -b / 2, a, b, 0.07);
        c.stroke();
      }
      c.globalAlpha = 1;
      c.fillStyle = t.fill;
      c.fill();
      c.strokeStyle = t.core;
      c.lineWidth = Math.max(0.036, 1.2 / px);
      c.stroke();
    });
  }

  function shapeTile(c, grow = 0) {
    round(c, -1 + TILE.gap - grow, -0.5 + TILE.gap - grow, 2 - TILE.gap * 2 + grow * 2, 1 - TILE.gap * 2 + grow * 2, TILE.r + grow);
  }

  function center(c, el, px) {
    c.translate(el.width / 2, el.height / 2);
    c.scale(px, px);
  }

  function tileFace(a, b, px, hue) {
    return cached(`t${a}${b}${px}${hue ? 1 : 0}`, px * TILE.w, px * TILE.h, (c, el) => {
      center(c, el, px);
      for (const [w, o] of [[0.17, 0.09], [0.09, 0.2]]) {
        c.globalAlpha = o;
        c.strokeStyle = '#22d3ee';
        c.lineWidth = w;
        shapeTile(c);
        c.stroke();
      }
      c.globalAlpha = 1;
      c.fillStyle = '#0c1519';
      shapeTile(c);
      c.fill();
      c.strokeStyle = '#cfeef5';
      c.lineWidth = Math.max(0.042, 1.3 / px);
      c.stroke();
      c.globalAlpha = 0.5;
      c.lineWidth = Math.max(0.03, 1 / px);
      c.beginPath();
      c.moveTo(0, -0.27);
      c.lineTo(0, 0.27);
      c.stroke();
      [a, b].forEach((n, i) => {
        const tone = hue && n ? PIP[n] : PLAIN;
        for (const [x, y] of DOTS[n]) {
          for (const [r, color, o] of [[0.145, tone.glow, 0.14], [0.115, tone.glow, 0.24], [0.082, tone.lit, 1]]) {
            c.globalAlpha = o;
            c.fillStyle = color;
            c.beginPath();
            c.arc((i ? 0.5 : -0.5) + x * 0.245, y * 0.245, r, 0, TAU);
            c.fill();
          }
        }
      });
    });
  }

  function tileBack(px) {
    return cached(`b${px}`, px * TILE.w, px * TILE.h, (c, el) => {
      center(c, el, px);
      c.globalAlpha = 0.16;
      c.strokeStyle = '#22d3ee';
      c.lineWidth = 0.1;
      shapeTile(c);
      c.stroke();
      c.globalAlpha = 1;
      c.fillStyle = '#0e2027';
      c.fill();
      c.strokeStyle = '#4f9fae';
      c.lineWidth = Math.max(0.036, 1.1 / px);
      c.stroke();
      c.scale(0.2, 0.2);
      c.globalAlpha = 0.75;
      c.lineWidth = Math.max(0.036, 1 / px) / 0.2;
      c.lineJoin = 'round';
      c.stroke(SPARK);
    });
  }

  function tileShade(px) {
    return cached(`e${px}`, px * TILE.w, px * TILE.h, (c, el) => {
      center(c, el, px);
      c.fillStyle = '#000';
      shapeTile(c);
      c.fill();
    });
  }

  function tileGlow(color, px) {
    return cached(`g${color}${px}`, px * TILE.w, px * TILE.h, (c, el) => {
      center(c, el, px);
      c.strokeStyle = color;
      for (const [w, o] of [[0.26, 0.14], [0.15, 0.26], [0.065, 1]]) {
        c.globalAlpha = o;
        c.lineWidth = w;
        shapeTile(c, 0.01);
        c.stroke();
      }
    });
  }

  function drawTile(c, pair, s) {
    const { x, y, px, dpr } = s;
    const alpha = s.alpha ?? 1;
    if (alpha <= 0.004) return;
    const rot = (s.a || 0) * Math.PI / 180;
    const face = s.face ?? 1;
    const thin = Math.max(0.02, Math.abs(face * 2 - 1));
    const key = Math.max(4, Math.round((s.art || px) * dpr));
    const w = TILE.w * px;
    const h = TILE.h * px;
    const across = Math.abs(Math.cos(rot)) > 0.7;
    const lift = (s.h || 0) * px;
    const place = (dy, img, a, grow) => {
      c.save();
      c.globalAlpha = alpha * a;
      c.translate(x, y + dy);
      c.scale(across ? 1 : thin, across ? thin : 1);
      c.rotate(rot);
      c.drawImage(img, -w / 2 * grow, -h / 2 * grow, w * grow, h * grow);
      c.restore();
    };
    if (lift > 0.1) place(lift * 0.42, tileShade(key), 0.5 / (1 + s.h * 1.4), 1 + s.h * 0.07);
    const grow = 1 + (s.h || 0) * 0.06;
    place(-lift * 0.55, face >= 0.5 ? tileFace(pair[0], pair[1], key, s.hue !== false) : tileBack(key), 1, grow);
    if (s.glow) place(-lift * 0.55, tileGlow(s.glowColor || '#22d3ee', key), s.glow, grow);
  }

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const hex2 = (v) => Math.round(v).toString(16).padStart(2, '0');
  function mix(a, b, k) {
    const x = rgb(a);
    const y = rgb(b);
    return `#${x.map((v, i) => hex2(lerp(v, y[i], k))).join('')}`;
  }

  function checkerSvg(side) {
    const t = TONE[side];
    const mark = side
      ? `<path d="${STAR}" transform="translate(50 50) scale(27)" fill="none" stroke="${t.core}" stroke-width="4.5" stroke-linejoin="round" vector-effect="non-scaling-stroke" class="is-star"/>`
      : `<circle cx="50" cy="50" r="25" fill="none" stroke="${t.core}" stroke-opacity=".75" stroke-width="4.5"/>`;
    return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" fill="none" stroke="${t.glow}" stroke-opacity=".22" stroke-width="13"/><circle cx="50" cy="50" r="42" fill="${t.fill}" stroke="${t.core}" stroke-width="6"/>${mark}</svg>`;
  }

  window.TablesArt = { TONE, PIP, BOX, TILE, TAU, cached, checker, rim, round, drawTile, tileGlow, mix, checkerSvg };
})();
