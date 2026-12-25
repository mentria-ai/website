(() => {
  'use strict';
  const { TAU, clamp, lerp, span, ease, random } = window.ClassicsFx;
  const MAP = 50;

  const TINT = {
    1: { fill: '#12303a', glow: '#22d3ee', stroke: '#e9fdff', light: '#67e8f9', deep: '#0c2028' },
    '-1': { fill: '#1d0b15', glow: '#f472b6', stroke: '#f9a8d4', light: '#f472b6', deep: '#14060d' }
  };

  const NEON = [
    { tint: 'glow', opacity: 0.1, width: 0.1 },
    { tint: 'glow', opacity: 0.26, width: 0.056 },
    { tint: 'stroke', opacity: 1, width: 0.027 }
  ];

  function neon(c, path, tint, k = 1, a = 1) {
    c.lineJoin = 'round';
    c.lineCap = 'round';
    for (const n of NEON) {
      c.globalAlpha = n.opacity * a;
      c.strokeStyle = tint[n.tint];
      c.lineWidth = n.width * k;
      c.stroke(path);
    }
    c.globalAlpha = 1;
  }

  const MAN = { rx: 0.352, ry: 0.224, wall: 0.138, top: -0.066, lift: 0.152 };
  const MARK = { 1: 0.62, '-1': 0.26 };

  function oval(x, y, rx, ry = rx) {
    const p = new Path2D();
    p.ellipse(x, y, rx, ry, 0, 0, TAU);
    return p;
  }
  function barrel(y, rx, ry, wall) {
    const p = new Path2D();
    p.ellipse(0, y, rx, ry, 0, Math.PI, TAU);
    p.lineTo(rx, y + wall);
    p.ellipse(0, y + wall, rx, ry, 0, 0, Math.PI);
    p.closePath();
    return p;
  }
  function bow(y, rx, ry, from = 0.08, to = 0.92) {
    const p = new Path2D();
    p.ellipse(0, y, rx, ry, 0, Math.PI * from, Math.PI * to);
    return p;
  }
  function crownPath(y, k = 1) {
    const p = new Path2D();
    [[-0.145, 0.075], [-0.178, -0.052], [-0.082, 0.004], [0, -0.098], [0.082, 0.004], [0.178, -0.052], [0.145, 0.075]].forEach(([a, b], i) => {
      if (i) p.lineTo(a * k, y + b * k); else p.moveTo(a * k, y + b * k);
    });
    p.closePath();
    return p;
  }

  function man(c, side, y, top) {
    const t = TINT[side];
    const { rx, ry, wall } = MAN;
    const body = barrel(y, rx, ry, wall);
    c.globalAlpha = 0.95;
    c.fillStyle = t.fill;
    c.fill(body);
    const all = new Path2D(body);
    all.addPath(bow(y, rx, ry, 0, 1));
    if (top !== 'crown') all.addPath(oval(0, y, rx * MARK[side], ry * MARK[side]));
    neon(c, all, t);
    c.globalAlpha = 0.45;
    c.strokeStyle = t.stroke;
    c.lineWidth = 0.014;
    c.stroke(bow(y + wall * 0.52, rx, ry, 0.12, 0.88));
    c.globalAlpha = 1;
  }

  function crown(c, side, y, a = 1) {
    if (a <= 0) return;
    const t = TINT[side];
    const p = crownPath(y);
    c.globalAlpha = 0.3 * a;
    c.fillStyle = t.light;
    c.fill(p);
    neon(c, p, t, 0.86, a);
    if (side > 0) neon(c, oval(0, y, MAN.rx * 0.8, MAN.ry * 0.8), t, 0.7, a);
  }

  function king(c, side, a = 1) {
    man(c, side, MAN.top);
    man(c, side, MAN.top - MAN.lift, 'crown');
    crown(c, side, MAN.top - MAN.lift, a);
  }

  const COIN = { r: 0.395, wall: 0.12 };

  function coinFace(c, side, r, a = 1) {
    const t = TINT[side];
    c.globalAlpha = a * 0.96;
    c.fillStyle = t.fill;
    c.fill(oval(0, 0, r));
    const p = oval(0, 0, r);
    p.addPath(oval(0, 0, r * MARK[side]));
    neon(c, p, t, 1, a);
  }

  function coin(c, side, theta, axis, grow = 1) {
    const up = Math.cos(theta) >= 0 ? side : -side;
    const flat = Math.abs(Math.cos(theta));
    const lean = Math.sin(theta) * COIN.wall / 2;
    const way = up === side ? 1 : -1;
    const r = COIN.r;
    c.save();
    c.scale(grow, grow);
    c.rotate(axis);
    if (lean > 0.002) {
      const n = 6;
      for (let k = 0; k < n; k++) {
        const at = lerp(-lean, lean, k / n) * way;
        const t = TINT[k < n / 2 ? -up : up];
        const slice = oval(at, 0, Math.max(0.004, r * flat), r);
        c.globalAlpha = 1;
        c.fillStyle = t.deep;
        c.fill(slice);
        if (k === 0 || k === n / 2) {
          c.globalAlpha = 0.75;
          c.strokeStyle = t.light;
          c.lineWidth = 0.018;
          c.stroke(slice);
        }
      }
      c.translate(lean * way, 0);
    }
    c.scale(Math.max(0.02, flat), 1);
    c.rotate(-axis);
    if (flat > 0.03) coinFace(c, up, r);
    c.restore();
  }

  const CHIP = { r: 0.455, hole: 0.405 };

  function chip(c, side, lit = 0) {
    const t = TINT[side];
    c.globalAlpha = 1;
    c.fillStyle = t.fill;
    c.fill(oval(0, 0, CHIP.r));
    if (lit) {
      c.globalAlpha = 0.62 * lit;
      c.fillStyle = t.light;
      c.fill(oval(0, 0, 0.34));
    }
    const p = oval(0, 0, 0.342);
    p.addPath(oval(0, 0, side > 0 ? 0.2 : 0.085));
    neon(c, p, lit ? { ...t, stroke: '#ffffff' } : t, 1.05);
    c.globalAlpha = 0.5;
    c.strokeStyle = t.light;
    c.lineWidth = 0.024;
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * TAU - Math.PI / 2;
      c.beginPath();
      c.arc(0, 0, 0.27, a - 0.34, a + 0.34);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  function blank(w, h = w) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  const DRAW = {
    man: (g, side) => man(g, side, MAN.top),
    king: (g, side) => king(g, side),
    stack: (g, side) => king(g, side, 0),
    coin: (g, side) => coinFace(g, side, COIN.r),
    chip: (g, side) => chip(g, side),
    lit: (g, side) => chip(g, side, 1)
  };

  const kept = new Map();
  function sprite(kind, side, px) {
    const key = `${kind}${side}/${px}`;
    if (kept.has(key)) return kept.get(key);
    if (kept.size > 120) kept.clear();
    const base = blank(px);
    const g = base.getContext('2d');
    g.setTransform(px, 0, 0, px, px / 2, px / 2);
    DRAW[kind](g, side);
    const t = TINT[side];
    let light = null;
    let mask = null;
    const one = {
      base, px, color: t.light, pale: t.stroke,
      get light() {
        if (light) return light;
        light = blank(px);
        const l = light.getContext('2d');
        l.drawImage(base, 0, 0);
        l.globalCompositeOperation = 'source-atop';
        l.globalAlpha = 0.62;
        l.fillStyle = t.light;
        l.fillRect(0, 0, px, px);
        return light;
      },
      get mask() {
        if (mask) return mask;
        const m = blank(MAP).getContext('2d', { willReadFrequently: true });
        m.drawImage(base, 0, 0, MAP, MAP);
        const data = m.getImageData(0, 0, MAP, MAP).data;
        mask = new Uint8Array(MAP * MAP);
        for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 150 ? 1 : 0;
        return mask;
      }
    };
    kept.set(key, one);
    return one;
  }

  function mix(c, s, m, a) {
    if (a <= 0) return;
    if (m < 1) { c.globalAlpha = a; c.drawImage(s.base, -0.5, -0.5, 1, 1); }
    if (m > 0) { c.globalAlpha = a * m; c.drawImage(s.light, -0.5, -0.5, 1, 1); }
  }

  function pixels(s, dir, seed = 11) {
    const rnd = random(seed);
    const size = 0.114;
    const bits = [];
    const mask = s.mask;
    for (let y = 0.5 - size * 4; y < 0.5 + size * 3.5; y += size) {
      for (let x = 0.5 - size * 3.5; x < 0.5 + size * 3; x += size) {
        let hit = 0;
        for (let j = 0; j < 4; j++) {
          for (let i = 0; i < 4; i++) hit += mask[Math.floor((y + size * (j + 0.5) / 4) * MAP) * MAP + Math.floor((x + size * (i + 0.5) / 4) * MAP)] || 0;
        }
        if (hit / 16 < 0.25) continue;
        const cx = x + size / 2 - 0.5;
        const cy = y + size / 2 - 0.5;
        const near = clamp(0.5 - (cx * dir.x + cy * dir.y));
        bits.push({
          x, y, cx, cy,
          wait: near * 0.12 + rnd() * 0.07,
          dx: cx * lerp(0.7, 1.7, rnd()) + dir.x * lerp(0.05, 0.3, rnd()) + (rnd() - 0.5) * 0.34,
          dy: cy * lerp(0.6, 1.5, rnd()) + dir.y * lerp(0.03, 0.18, rnd()) + (rnd() - 0.5) * 0.3 + 0.05,
          pop: lerp(0.06, 0.24, rnd()),
          pale: rnd() < 0.28,
          keep: lerp(0.62, 1, rnd())
        });
      }
    }
    return (c, u) => {
      for (const f of bits) {
        const p = span(u, f.wait, f.wait + 0.6);
        const m = ease.out(span(u, f.wait, f.wait + 0.2));
        const fade = 1 - span(u, 0.66 + f.wait * 0.6, 0.9 + f.wait * 0.45);
        if (fade <= 0) continue;
        const go = ease.out(p);
        const px = f.cx + f.dx * go;
        const py = f.cy + f.dy * go - f.pop * 4 * p * (1 - p);
        const w = size * lerp(1, f.keep, go);
        if (m < 1) {
          c.globalAlpha = fade * (1 - m);
          c.drawImage(s.base, f.x * s.px, f.y * s.px, size * s.px, size * s.px, px - w / 2, py - w / 2, w, w);
        }
        c.globalAlpha = fade * m * 0.95;
        c.fillStyle = f.pale ? s.pale : s.color;
        c.fillRect(px - w * 0.44, py - w * 0.44, w * 0.88, w * 0.88);
      }
      c.globalAlpha = 1;
    };
  }

  function shards(s, dir, seed = 29) {
    const rnd = random(seed);
    const hub = { x: 0.03, y: 0.0 };
    const n = 7;
    const spokes = [];
    for (let i = 0; i < n; i++) spokes.push({ a: (i + (rnd() - 0.5) * 0.62) / n * TAU, mid: lerp(0.12, 0.2, rnd()) });
    const point = (a, r) => ({ x: hub.x + Math.cos(a) * r, y: hub.y + Math.sin(a) * r });
    const parts = [];
    for (let i = 0; i < n; i++) {
      const p = spokes[i];
      const q = spokes[(i + 1) % n];
      const qa = i === n - 1 ? q.a + TAU : q.a;
      const am = (p.a + qa) / 2;
      parts.push({ pts: [point(p.a, p.mid), point(p.a, 0.8), point(qa, 0.8), point(qa, q.mid)], a: am, r: 0.27, go: lerp(0.28, 0.52, rnd()), spin: (rnd() - 0.5) * 1.9 });
      parts.push({ pts: [hub, point(p.a, p.mid), point(qa, q.mid)], a: am, r: 0.09, go: lerp(0.4, 0.66, rnd()), spin: (rnd() - 0.5) * 3 });
    }
    return (c, u) => {
      const crack = ease.out(span(u, 0, 0.12)) * 0.02;
      const p = ease.out(span(u, 0.05, 0.95));
      const m = ease.inOut(span(u, 0.02, 0.36));
      const fade = 1 - ease.inOut(span(u, 0.5, 1));
      for (const f of parts) {
        const gx = hub.x + Math.cos(f.a) * f.r;
        const gy = hub.y + Math.sin(f.a) * f.r;
        const d = crack + f.go * p;
        const k = 1 - 0.12 * p;
        c.save();
        c.translate(Math.cos(f.a) * d + gx + dir.x * 0.12 * p, Math.sin(f.a) * d * 0.8 + 0.1 * p * p + gy + dir.y * 0.12 * p);
        c.rotate(f.spin * p);
        c.scale(k, k);
        c.translate(-gx, -gy);
        c.beginPath();
        f.pts.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
        c.closePath();
        c.clip();
        mix(c, s, m, fade);
        c.restore();
      }
      c.globalAlpha = 1;
    };
  }

  function round(c, x, y, w, h, r) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
  }

  const BOARD = {
    checkers(c, o) {
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          c.fillStyle = (x + y) % 2 ? '#14191d' : '#252c32';
          c.fillRect(x, y, 1.004, 1.004);
        }
      }
      if (!o.labels) return;
      c.fillStyle = 'rgba(148, 163, 179, 0.8)';
      c.font = `500 ${o.small}px "JetBrains Mono", monospace`;
      c.textBaseline = 'alphabetic';
      for (let i = 0; i < 32; i++) {
        const at = o.board.cell(i);
        const v = o.flip ? { x: 7 - at.x, y: 7 - at.y } : at;
        c.fillText(String(o.board.number(i)), v.x + 0.055, v.y + 0.06 + o.small * 0.74);
      }
    },
    reversi(c, o) {
      c.fillStyle = '#101a1b';
      c.fillRect(0, 0, 8, 8);
      c.strokeStyle = 'rgba(110, 243, 197, 0.2)';
      c.lineWidth = 0.018;
      c.beginPath();
      for (let k = 1; k < 8; k++) {
        c.moveTo(k, 0);
        c.lineTo(k, 8);
        c.moveTo(0, k);
        c.lineTo(8, k);
      }
      c.stroke();
      c.fillStyle = 'rgba(110, 243, 197, 0.6)';
      for (const [x, y] of [[2, 2], [6, 2], [2, 6], [6, 6]]) c.fill(oval(x, y, 0.055));
      if (!o.labels) return;
      c.fillStyle = 'rgba(190, 214, 208, 0.62)';
      c.font = `500 ${o.small}px "JetBrains Mono", monospace`;
      c.textBaseline = 'alphabetic';
      for (let k = 0; k < 8; k++) {
        c.textAlign = 'left';
        c.fillText(String(k + 1), 0.055, k + 0.06 + o.small * 0.74);
        c.textAlign = 'right';
        c.fillText('abcdefgh'[k], k + 0.95, 7.92);
      }
      c.textAlign = 'left';
    },
    'four-in-a-row'(c) {
      c.fillStyle = '#0b0f12';
      round(c, 0.04, 1.03, 6.92, 5.93, 0.16);
      c.fill();
    }
  };

  function rack(px) {
    const w = Math.round(px * 7);
    const s = blank(w);
    const c = s.getContext('2d');
    c.setTransform(px, 0, 0, px, 0, 0);
    round(c, 0.04, 1.03, 6.92, 5.93, 0.16);
    c.fillStyle = 'rgba(21, 28, 33, 0.94)';
    c.fill();
    c.globalCompositeOperation = 'destination-out';
    for (let y = 0; y < 6; y++) for (let x = 0; x < 7; x++) c.fill(oval(x + 0.5, y + 1.5, CHIP.hole));
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = 'rgba(148, 178, 196, 0.3)';
    c.lineWidth = 0.02;
    for (let y = 0; y < 6; y++) for (let x = 0; x < 7; x++) c.stroke(oval(x + 0.5, y + 1.5, CHIP.hole));
    c.strokeStyle = 'rgba(148, 178, 196, 0.42)';
    c.lineWidth = 0.022;
    round(c, 0.05, 1.04, 6.9, 5.91, 0.155);
    c.stroke();
    return s;
  }

  let dark = null;
  function shadow() {
    if (dark) return dark;
    dark = blank(96);
    const c = dark.getContext('2d');
    const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    g.addColorStop(0.62, 'rgba(0, 0, 0, 0.55)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 96, 96);
    return dark;
  }

  const lamps = new Map();
  function lamp(color) {
    if (lamps.has(color)) return lamps.get(color);
    const s = blank(96);
    const c = s.getContext('2d');
    const n = parseInt(color.slice(1), 16);
    const rgb = `${n >> 16}, ${(n >> 8) & 255}, ${n & 255}`;
    const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
    g.addColorStop(0, `rgba(${rgb}, 0.55)`);
    g.addColorStop(0.45, `rgba(${rgb}, 0.2)`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    c.fillStyle = g;
    c.fillRect(0, 0, 96, 96);
    lamps.set(color, s);
    return s;
  }

  function badge(el, kind, side) {
    const px = Math.round((el.clientWidth || 24) * Math.min(3, window.devicePixelRatio || 1));
    if (el.width !== px) { el.width = px; el.height = px; }
    const c = el.getContext('2d');
    c.clearRect(0, 0, px, px);
    c.drawImage(sprite(kind, side, px).base, 0, 0);
  }

  window.ClassicsArt = { TINT, MARK, MAN, COIN, CHIP, BOARD, sprite, coin, pixels, shards, rack, shadow, lamp, badge, oval };
})();
