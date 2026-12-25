(() => {
  'use strict';
  const { SIZE, TAU, random, clamp } = window.RingModel;

  const TONE = {
    cyan: { line: '#22d3ee', soft: '#a5f3fc', dark: '#0b171b' },
    pink: { line: '#f472b6', soft: '#fbcfe8', dark: '#1a0f16' },
    amber: { line: '#fbbf24', soft: '#fde6ac', dark: '#1a1508' },
    mint: { line: '#6ef3c5', soft: '#c4fbe8', dark: '#0b1a16' },
    grey: { line: '#4b5563', soft: '#6b7787', dark: '#0d0f11' }
  };
  const toneOf = (brick) => (brick.max > 1 ? 'amber' : brick.ring.hue);

  function bezier(x1, y1, x2, y2) {
    const f = (a, b, s) => 3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s;
    const table = new Float32Array(257);
    for (let i = 0; i <= 256; i++) {
      let lo = 0;
      let hi = 1;
      for (let k = 0; k < 20; k++) {
        const mid = (lo + hi) / 2;
        if (f(x1, x2, mid) < i / 256) lo = mid; else hi = mid;
      }
      table[i] = f(y1, y2, (lo + hi) / 2);
    }
    table[0] = 0;
    table[256] = 1;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      const at = x * 256;
      const i = Math.floor(at);
      return table[i] + (table[i + 1] - table[i]) * (at - i);
    };
  }
  const ease = { out: bezier(0.18, 0.75, 0.3, 1), inOut: bezier(0.4, 0, 0.2, 1), in: bezier(0.5, 0, 0.8, 0.5) };
  const span = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const lerp = (a, b, p) => a + (b - a) * p;

  function sector(p, r0, r1, a0, a1, c) {
    const co = c / r1;
    const ci = c / r0;
    const at = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
    p.moveTo(...at(r1, a0 + co));
    p.arc(0, 0, r1, a0 + co, a1 - co);
    p.quadraticCurveTo(...at(r1, a1), ...at(r1 - c, a1));
    p.lineTo(...at(r0 + c, a1));
    p.quadraticCurveTo(...at(r0, a1), ...at(r0, a1 - ci));
    p.arc(0, 0, r0, a1 - ci, a0 + ci, true);
    p.quadraticCurveTo(...at(r0, a0), ...at(r0 + c, a0));
    p.lineTo(...at(r1 - c, a0));
    p.quadraticCurveTo(...at(r1, a0), ...at(r1, a0 + co));
    p.closePath();
    return p;
  }

  function glyph(g, kind, x, y, k, color) {
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = 0.95;
    g.beginPath();
    if (kind === 'wide') {
      g.moveTo(-1.5, 0);
      g.lineTo(1.5, 0);
      g.moveTo(-2, -1.35);
      g.lineTo(-3.4, 0);
      g.lineTo(-2, 1.35);
      g.moveTo(2, -1.35);
      g.lineTo(3.4, 0);
      g.lineTo(2, 1.35);
      g.stroke();
    } else {
      g.lineWidth = 0.8;
      g.moveTo(-2.15, -1.35);
      g.lineTo(0, 1.55);
      g.lineTo(2.15, -1.35);
      g.stroke();
      g.beginPath();
      for (const [dx, dy] of [[0, 1.55], [-2.15, -1.35], [2.15, -1.35]]) {
        g.moveTo(dx + 1.02, dy);
        g.arc(dx, dy, 1.02, 0, TAU);
      }
      g.fill();
    }
    g.restore();
  }

  function sheet(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  const PAD = 5;

  function brickSprite(brick, tone, px) {
    const { ring } = brick;
    const { half, r0, r1 } = ring;
    const c = TONE[tone];
    const lit = tone !== 'grey';
    const top = Math.sin(Math.min(half, Math.PI / 2)) * r1 + PAD;
    const near = r0 * Math.cos(half) - PAD;
    const far = r1 + PAD;
    const s = sheet((far - near) * px, top * 2 * px);
    const g = s.getContext('2d');
    g.setTransform(px, 0, 0, px, -near * px, top * px);
    g.lineJoin = 'round';
    const line = Math.max(0.62, 1.25 / px);
    const inset = line / 2;
    const body = sector(new Path2D(), r0 + inset, r1 - inset, -half + inset / r0, half - inset / r0, 1.7);
    if (lit) {
      g.strokeStyle = c.line;
      for (const [w, a] of [[8.4, 0.03], [5.8, 0.05], [3.6, 0.08], [2, 0.12]]) {
        g.globalAlpha = a;
        g.lineWidth = w;
        g.stroke(body);
      }
    }
    g.globalAlpha = 1;
    g.fillStyle = c.dark;
    g.fill(body);
    const f = g.createRadialGradient(0, 0, r0, 0, 0, r1);
    f.addColorStop(0, `${c.line}08`);
    f.addColorStop(0.55, `${c.line}14`);
    f.addColorStop(1, `${c.line}${lit ? '3d' : '1c'}`);
    g.fillStyle = f;
    g.fill(body);
    if (brick.max > 1) {
      const deep = brick.max > 2 ? 2 : 1;
      for (let i = 1; i <= deep; i++) {
        const q = line + 0.85 * i + (i - 1) * line;
        g.globalAlpha = lit ? 0.62 / i ** 0.3 : 0.5;
        g.strokeStyle = c.line;
        g.lineWidth = line * 0.8;
        g.stroke(sector(new Path2D(), r0 + q, r1 - q, -half + q / r0, half - q / r0, 1));
      }
      g.globalAlpha = 1;
    }
    g.strokeStyle = c.line;
    g.lineWidth = line;
    g.globalAlpha = lit ? 0.95 : 0.8;
    g.stroke(body);
    if (lit) {
      g.save();
      g.beginPath();
      g.arc(0, 0, r1 + 1, -half, half);
      g.arc(0, 0, r1 - 1.5, half, -half, true);
      g.closePath();
      g.clip();
      g.strokeStyle = c.soft;
      g.globalAlpha = 0.75;
      g.lineWidth = line * 0.7;
      g.stroke(body);
      g.restore();
    }
    g.globalAlpha = 1;
    if (brick.gift) {
      g.save();
      g.translate(ring.mid, 0);
      g.rotate(Math.PI / 2);
      glyph(g, brick.gift, 0, 0, 0.98, lit ? TONE.mint.soft : c.soft);
      g.restore();
    }
    return { c: s, x: near, y: -top, w: s.width / px, h: s.height / px };
  }

  function whiteSprite(brick, px) {
    const { half, r0, r1 } = brick.ring;
    const top = Math.sin(Math.min(half, Math.PI / 2)) * r1 + PAD;
    const near = r0 * Math.cos(half) - PAD;
    const s = sheet((r1 + PAD - near) * px, top * 2 * px);
    const g = s.getContext('2d');
    g.setTransform(px, 0, 0, px, -near * px, top * px);
    const c = TONE[toneOf(brick)];
    const body = sector(new Path2D(), r0 + 0.2, r1 - 0.2, -half + 0.2 / r0, half - 0.2 / r0, 1.7);
    g.strokeStyle = c.line;
    g.lineJoin = 'round';
    for (const [w, a] of [[8.5, 0.07], [5.4, 0.12], [2.8, 0.22]]) {
      g.globalAlpha = a;
      g.lineWidth = w;
      g.stroke(body);
    }
    g.globalAlpha = 1;
    g.fillStyle = c.soft;
    g.fill(body);
    return { c: s, x: near, y: -top, w: s.width / px, h: s.height / px };
  }

  const stash = {};
  function light(color) {
    if (stash[color]) return stash[color];
    const c = sheet(96, 96);
    const g = c.getContext('2d');
    const f = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    f.addColorStop(0, `${color}ff`);
    f.addColorStop(0.3, `${color}80`);
    f.addColorStop(0.62, `${color}26`);
    f.addColorStop(1, `${color}00`);
    g.fillStyle = f;
    g.fillRect(0, 0, 96, 96);
    return (stash[color] = c);
  }

  function cuts(brick) {
    if (brick.cuts) return brick.cuts;
    const { ring } = brick;
    const { half, r0, r1, mid } = ring;
    const rnd = random(brick.seed);
    const wide = half * 2 * mid;
    const n = Math.max(2, Math.round(wide / 6.2));
    const list = [];
    for (let i = 1; i < n; i++) {
      const a = -half + (half * 2 * i) / n;
      const j = (half * 2 / n) * 0.62;
      const lean = (rnd() - 0.5) * j;
      const pts = [[r0, a - lean + (rnd() - 0.5) * j * 0.5], [lerp(r0, r1, 0.3 + rnd() * 0.16), a + (rnd() - 0.5) * j], [lerp(r0, r1, 0.62 + rnd() * 0.14), a + (rnd() - 0.5) * j * 0.8], [r1, a + lean + (rnd() - 0.5) * j * 0.5]];
      list.push(pts);
    }
    const twig = list.map((pts, i) => {
      const from = pts[1 + (i % 2)];
      const way = rnd() < 0.5 ? -1 : 1;
      return [from, [from[0] + (rnd() - 0.5) * 2.4, from[1] + way * (half * 2 / n) * (0.36 + rnd() * 0.22)]];
    });
    return (brick.cuts = { list, twig });
  }

  function shards(brick) {
    const { half, r0, r1 } = brick.ring;
    const { list } = cuts(brick);
    const lines = [[[r0, -half], [r1, -half]], ...list, [[r0, half], [r1, half]]];
    const out = [];
    for (let i = 0; i < lines.length - 1; i++) {
      const a = lines[i];
      const b = lines[i + 1];
      const pts = [...a, ...[...b].reverse()];
      let x = 0;
      let y = 0;
      const flat = pts.map(([r, th]) => { const q = [Math.cos(th) * r, Math.sin(th) * r]; x += q[0]; y += q[1]; return q; });
      x /= flat.length;
      y /= flat.length;
      const p = new Path2D();
      flat.forEach((q, k) => (k ? p.lineTo(q[0] - x, q[1] - y) : p.moveTo(q[0] - x, q[1] - y)));
      p.closePath();
      out.push({ x, y, p });
    }
    return out;
  }

  window.RingArt = { TONE, toneOf, ease, span, lerp, sector, glyph, brickSprite, whiteSprite, light, cuts, shards, sheet };
})();
