(() => {
  'use strict';
  const { clamp, lerp, ease, random, TAU } = window.WindCore;
  const { SHAPES, bow, frame, place, points, slide } = window.WindFx;
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, p) => [lerp(a[0], b[0], p), lerp(a[1], b[1], p), lerp(a[2], b[2], p)];
  const rgba = (c, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a < 0.001 ? 0 : a.toFixed(3)})`;

  const INK = { cyan: hex('#22d3ee'), pale: hex('#d6fbff'), pink: hex('#f472b6'), rose: hex('#ffd3e8'), amber: hex('#fbbf24'), cream: hex('#ffe9b0'), violet: hex('#8b6fe0'), lilac: hex('#d9ccff'), mint: hex('#6ef3c5'), ice: hex('#d3fff0'), white: hex('#f8fafc'), muted: hex('#9aa7b8'), night: hex('#08080d') };
  const TONE = {
    mine: { core: INK.pale, glow: INK.cyan },
    amber: { core: INK.cream, glow: INK.amber },
    pink: { core: INK.rose, glow: INK.pink },
    violet: { core: INK.lilac, glow: hex('#a78bfa') },
    mint: { core: INK.ice, glow: INK.mint }
  };
  const MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';

  function toneOf(kind, gold = 0) {
    const t = TONE[kind];
    return gold > 0.01 ? { core: mix(t.core, TONE.mint.core, gold), glow: mix(t.glow, TONE.mint.glow, gold) } : t;
  }

  function glowSprite(color) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d');
    const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 10; i++) f.addColorStop(i / 10, rgba(color, Math.pow(1 - i / 10, 2.4)));
    g.fillStyle = f;
    g.fillRect(0, 0, 128, 128);
    return c;
  }
  const made = {};
  const glow = (key) => (made[key] = made[key] || glowSprite(key === 'mine' ? INK.cyan : key === 'warm' ? INK.amber : TONE[key].glow));

  function poly(c, v, pts, shut) {
    c.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const x = v.X(pts[i][0]);
      const y = v.Y(pts[i][1]);
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    if (shut) c.closePath();
  }

  function ribbon(c, v, tail, tone, a, bows) {
    if (!tail || !tail.p) return;
    const { p, n } = tail;
    c.beginPath();
    c.moveTo(v.X(p[0]), v.Y(p[1]));
    for (let i = 1; i < n - 1; i++) {
      const x = (p[i * 4] + p[i * 4 + 4]) / 2;
      const y = (p[i * 4 + 1] + p[i * 4 + 5]) / 2;
      c.quadraticCurveTo(v.X(p[i * 4]), v.Y(p[i * 4 + 1]), v.X(x), v.Y(y));
    }
    c.lineTo(v.X(p[n * 4 - 4]), v.Y(p[n * 4 - 3]));
    c.strokeStyle = rgba(tone.glow, 0.2 * a);
    c.lineWidth = 5 * v.k;
    c.stroke();
    c.strokeStyle = rgba(mix(tone.glow, tone.core, 0.35), 0.85 * a);
    c.lineWidth = 1.35 * v.k;
    c.stroke();
    if (!bows) return;
    c.beginPath();
    const w = 0.4 * (tail.size / 1.9) * v.ppm;
    for (let i = 3; i < n; i += 3) {
      const dx = p[i * 4] - p[i * 4 - 4];
      const dy = p[i * 4 + 1] - p[i * 4 - 3];
      const d = Math.hypot(dx, dy) || 1;
      const nx = (dy / d) * w;
      const ny = (dx / d) * w;
      const tx = (dx / d) * w * 0.55;
      const ty = (-dy / d) * w * 0.55;
      const x = v.X(p[i * 4]);
      const y = v.Y(p[i * 4 + 1]);
      c.moveTo(x, y);
      c.lineTo(x + nx - tx, y + ny - ty);
      c.lineTo(x + nx + tx, y + ny + ty);
      c.lineTo(x - nx - tx, y - ny - ty);
      c.lineTo(x - nx + tx, y - ny + ty);
      c.closePath();
    }
    c.fillStyle = rgba(tone.glow, 0.5 * a);
    c.fill();
    c.strokeStyle = rgba(tone.core, 0.75 * a);
    c.lineWidth = 0.9 * v.k;
    c.stroke();
  }

  const F = {};
  function kite(c, v, k, t, { alpha = 1, bridle = true } = {}) {
    const shape = SHAPES[k.kite];
    const size = k.size * (v.grow || 1);
    const tone = toneOf(k.tone, k.gold);
    const f = frame(k, F);
    const pts = points(k, f, size, v.still ? 0 : t);
    const lit = clamp(k.load / 11);
    const face = clamp(f.n[0] * -0.35 + f.n[1] * -0.5 + 0.55);
    c.lineJoin = 'round';
    c.lineCap = 'round';

    const r = 3.6 * size * v.ppm;
    c.globalAlpha = (0.1 + 0.16 * lit + 0.14 * (k.gold || 0)) * alpha;
    c.drawImage(glow(k.gold > 0.5 ? 'mint' : k.tone), v.X(k.x) - r, v.Y(k.y) - r, r * 2, r * 2);
    c.globalAlpha = 1;

    ribbon(c, v, k.tail, tone, alpha, true);

    const hub = place(k, f, size, 0, shape.cross);
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % n];
      const shade = (i % 2 ? 0.2 : 0.4) + 0.24 * lit + 0.12 * face;
      poly(c, v, [p, q, hub], true);
      c.fillStyle = rgba(mix(INK.night, tone.glow, shade), 0.93 * alpha);
      c.fill();
    }

    poly(c, v, pts, true);
    c.strokeStyle = rgba(tone.glow);
    for (const [w, a] of [[11, 0.055], [7, 0.1], [4, 0.2]]) {
      c.globalAlpha = a * (0.75 + 0.6 * lit) * alpha;
      c.lineWidth = w * v.k;
      c.stroke();
    }
    c.globalAlpha = 1;
    c.strokeStyle = rgba(tone.core, alpha);
    c.lineWidth = 1.7 * v.k;
    c.stroke();

    const bend = bow(k);
    c.beginPath();
    for (const [a, b, d, e] of shape.spars) {
      const p = place(k, f, size, a, b, -bend * a * a);
      const q = place(k, f, size, d, e, -bend * d * d);
      c.moveTo(v.X(p[0]), v.Y(p[1]));
      c.lineTo(v.X(q[0]), v.Y(q[1]));
    }
    const [ra, rb, rd, re] = shape.rib;
    for (let i = 0; i <= 8; i++) {
      const u = lerp(ra, rd, i / 8);
      const p = place(k, f, size, u, lerp(rb, re, i / 8) + shape.arch * (1 - (u / rd) * (u / rd)), -bend * u * u);
      if (i) c.lineTo(v.X(p[0]), v.Y(p[1])); else c.moveTo(v.X(p[0]), v.Y(p[1]));
    }
    c.strokeStyle = rgba(tone.core, 0.62 * alpha);
    c.lineWidth = 1.05 * v.k;
    c.stroke();

    if (shape.tassel) {
      c.beginPath();
      for (const u of [-1.12, 1.12]) {
        const p = place(k, f, size, u, 0.14, -bend * u * u);
        for (const q of [-0.16, 0, 0.16]) {
          const e = place(k, f, size, u * 1.02 + q * 0.4, -0.26 + Math.abs(q) * 0.3, -bend * u * u);
          c.moveTo(v.X(p[0]), v.Y(p[1]));
          c.lineTo(v.X(e[0]), v.Y(e[1]));
        }
      }
      c.strokeStyle = rgba(tone.glow, 0.7 * alpha);
      c.lineWidth = 1 * v.k;
      c.stroke();
    }

    if (bridle) {
      c.beginPath();
      for (const s of [0.62, -0.42]) {
        const p = place(k, f, size, 0, s);
        c.moveTo(v.X(p[0]), v.Y(p[1]));
        c.lineTo(v.X(k.x), v.Y(k.y));
      }
      c.strokeStyle = rgba(tone.core, 0.55 * alpha);
      c.lineWidth = 0.8 * v.k;
      c.stroke();
    }
  }

  function heat(tone, part) {
    const p = clamp((part - 0.42) / 0.55);
    const core = p < 0.25 ? mix(tone.core, INK.white, p * 4) : p < 0.6 ? mix(INK.white, INK.cream, (p - 0.25) / 0.35) : mix(INK.cream, INK.rose, (p - 0.6) / 0.4);
    const glowing = p < 0.25 ? mix(tone.glow, INK.white, p * 2) : p < 0.6 ? mix(mix(tone.glow, INK.white, 0.5), INK.amber, (p - 0.25) / 0.35) : mix(INK.amber, INK.pink, (p - 0.6) / 0.4);
    return { core, glow: glowing, p };
  }

  function string(c, v, pts, tone, part, { alpha = 1, scars = null, coat = 0, mine = true, dim = 1 } = {}) {
    const h = mine ? heat(tone, part) : { core: mix(tone.core, INK.white, 0.5 * clamp(part)), glow: tone.glow, p: 0.5 * clamp(part) };
    const n = pts.length / 2;
    const lay = () => {
      c.beginPath();
      c.moveTo(v.X(pts[0]), v.Y(pts[1]));
      for (let i = 1; i < n - 1; i++) {
        const x = (pts[i * 2] + pts[i * 2 + 2]) / 2;
        const y = (pts[i * 2 + 1] + pts[i * 2 + 3]) / 2;
        c.quadraticCurveTo(v.X(pts[i * 2]), v.Y(pts[i * 2 + 1]), v.X(x), v.Y(y));
      }
      c.lineTo(v.X(pts[n * 2 - 2]), v.Y(pts[n * 2 - 1]));
    };
    c.lineCap = 'round';
    c.lineJoin = 'round';
    lay();
    c.strokeStyle = rgba(h.glow, (0.1 + 0.2 * h.p) * alpha);
    c.lineWidth = (5 + 3 * h.p) * v.k;
    c.stroke();
    c.strokeStyle = rgba(h.core, (0.62 + 0.35 * clamp(part * 1.4)) * alpha * dim);
    c.lineWidth = (1.05 + 0.55 * h.p) * v.k;
    c.stroke();
    if (coat > 0.02) {
      const q = along(pts, coat);
      const r = 0.95 * v.k;
      c.fillStyle = rgba(h.core, 0.95 * alpha);
      c.fillRect(v.X(q[0]) - r * 1.5, v.Y(q[1]) - r * 1.5, r * 3, r * 3);
    }
    if (scars && scars.scar > 0.05) wounds(c, v, pts, scars, h, alpha);
  }

  function wounds(c, v, pts, k, tone, alpha) {
    const { line, d } = k;
    let shown = 0;
    for (let i = 1; i < line.length - 1 && i * 0.5 < d && shown < 4; i++) {
      const w = line[i];
      if (w < 0.05 || w < line[i - 1] || w <= line[i + 1]) continue;
      frays(c, v, pts, 1 - (i * 0.5) / d, Math.min(1, w), tone, k.seed + i, alpha);
      shown++;
    }
  }

  function along(pts, u) {
    const n = pts.length / 2 - 1;
    const q = clamp(u) * n;
    const i = Math.min(n - 1, Math.floor(q));
    const f = q - i;
    const x = lerp(pts[i * 2], pts[i * 2 + 2], f);
    const y = lerp(pts[i * 2 + 1], pts[i * 2 + 3], f);
    const dx = pts[i * 2 + 2] - pts[i * 2];
    const dy = pts[i * 2 + 3] - pts[i * 2 + 1];
    const d = Math.hypot(dx, dy) || 1;
    return [x, y, dx / d, dy / d];
  }

  function frays(c, v, pts, u, wear, tone, seed, alpha) {
    const rnd = random(seed * 97 + 5);
    const m = Math.round(3 + wear * 13);
    c.beginPath();
    for (let i = 0; i < m; i++) {
      const q = along(pts, u + (rnd() - 0.5) * 0.07);
      const side = rnd() < 0.5 ? 1 : -1;
      const len = lerp(0.4, 1.2, rnd()) * (0.4 + 0.8 * wear);
      const lean = lerp(0.4, 1.1, rnd()) * (rnd() < 0.5 ? 1 : -1);
      const x = q[0] + q[2] * len * lean - q[3] * len * side;
      const y = q[1] + q[3] * len * lean + q[2] * len * side;
      c.moveTo(v.X(q[0]), v.Y(q[1]));
      c.quadraticCurveTo(v.X(q[0] + q[2] * len * lean * 0.7), v.Y(q[1] + q[3] * len * lean * 0.7), v.X(x), v.Y(y));
    }
    c.strokeStyle = rgba(mix(tone.core, INK.white, 0.4), (0.45 + 0.5 * wear) * alpha);
    c.lineWidth = 0.95 * v.k;
    c.stroke();
  }

  function strand(c, v, s, alpha) {
    const tone = TONE[s.tone];
    const p = s.p;
    c.beginPath();
    c.moveTo(v.X(p[0]), v.Y(p[1]));
    for (let i = 1; i < s.n - 1; i++) c.quadraticCurveTo(v.X(p[i * 4]), v.Y(p[i * 4 + 1]), v.X((p[i * 4] + p[i * 4 + 4]) / 2), v.Y((p[i * 4 + 1] + p[i * 4 + 5]) / 2));
    c.lineTo(v.X(p[s.n * 4 - 4]), v.Y(p[s.n * 4 - 3]));
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = rgba(tone.glow, 0.13 * alpha);
    c.lineWidth = 5 * v.k;
    c.stroke();
    c.strokeStyle = rgba(tone.core, 0.75 * alpha);
    c.lineWidth = 1.05 * v.k;
    c.stroke();
  }

  function shards(c, v, b, still) {
    const tone = toneOf(b.tone, b.gold);
    const t = still ? Math.min(b.t, 0.02) : b.t;
    const gone = still ? 1 - clamp(b.t / 0.35) : 1;
    if (gone <= 0) return;
    const hot = rgba(tone.glow);
    const pale = rgba(tone.core);
    c.lineJoin = 'round';
    for (const p of b.panes) {
      const u = Math.max(0, t - p.wait);
      const fade = (1 - ease.inOut(clamp((u - 0.14) / 0.85))) * gone;
      if (fade <= 0) continue;
      const x = p.x + slide(p.vx, u, 1.7);
      const y = p.y + slide(p.vy, u, 1.7) - 2.4 * u * u;
      const a = p.spin * slide(1, u, 1.6);
      const cs = Math.cos(a) * v.ppm;
      const sn = Math.sin(a) * v.ppm;
      const k = 1 - 0.25 * ease.out(clamp(u / 0.9));
      c.beginPath();
      p.pts.forEach((q, i) => {
        const px = v.X(x) + (q[0] * cs - q[1] * sn) * k;
        const py = v.Y(y) - (q[0] * sn + q[1] * cs) * k;
        if (i) c.lineTo(px, py); else c.moveTo(px, py);
      });
      c.closePath();
      c.globalAlpha = fade * 0.4;
      c.fillStyle = hot;
      c.fill();
      c.globalAlpha = fade * 0.25;
      c.strokeStyle = hot;
      c.lineWidth = 5 * v.k;
      c.stroke();
      c.globalAlpha = fade * 0.95;
      c.strokeStyle = pale;
      c.lineWidth = 1.3 * v.k;
      c.stroke();
    }
    for (const pass of [false, true]) {
      c.fillStyle = pass ? pale : hot;
      for (const q of b.bits) {
        if (q.pale !== pass) continue;
        const u = t - q.wait;
        if (u < 0 && !still) continue;
        const w0 = Math.max(0, u);
        const fade = (1 - ease.inOut(clamp((w0 - q.life * 0.35) / (q.life * 0.65)))) * gone;
        if (fade <= 0) continue;
        const x = v.X(q.x + slide(q.vx, w0, 2.1));
        const y = v.Y(q.y + slide(q.vy, w0, 2.1) - 2.6 * w0 * w0);
        const w = q.size * v.ppm * v.fat * lerp(1.1, 0.55, ease.out(clamp(w0 / q.life)));
        c.globalAlpha = fade * 0.2;
        c.fillRect(x - w * 1.1, y - w * 1.1, w * 2.2, w * 2.2);
        c.globalAlpha = fade;
        c.fillRect(x - w / 2, y - w / 2, w, w);
      }
    }
    c.globalAlpha = 1;
  }

  function wraps(c, v, k, t) {
    const f = frame(k, F);
    const n = Math.min(4.2, k.since * 1.6);
    c.beginPath();
    for (let i = 0; i <= Math.floor(n * 14); i++) {
      const a = (i / 14) * TAU;
      const lap = i / 14;
      const p = place(k, f, k.size * (v.grow || 1), Math.cos(a) * lerp(0.95, 0.5, clamp(lap / 4)), Math.sin(a) * 0.32 + lerp(-0.5, 0.62, clamp(lap / 4)), Math.sin(a) * 0.5 + 0.4);
      if (i) c.lineTo(v.X(p[0]), v.Y(p[1])); else c.moveTo(v.X(p[0]), v.Y(p[1]));
    }
    c.lineJoin = 'round';
    c.strokeStyle = rgba(INK.white, 0.85);
    c.lineWidth = 1.15 * v.k;
    c.stroke();
  }

  function person(c, v, x, y, hx, hy, tone, reel = 0) {
    const s = 1.62;
    const P = (a, b) => [v.X(x + a * s), v.Y(y + b * s)];
    const go = (list) => { list.forEach((p, i) => { const q = p.length === 3 ? [v.X(p[0]), v.Y(p[1])] : P(p[0], p[1]); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); };
    const a = reel * TAU;
    const ox = hx - 0.42 + Math.cos(a) * 0.2;
    const oy = hy - 0.5 + Math.sin(a) * 0.24;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const body = () => {
      c.beginPath();
      go([[-0.42, 0], [-0.36, 0.42], [-0.2, 0.84], [-0.24, 1.34]]);
      go([[0.06, 0], [-0.04, 0.44], [-0.2, 0.84]]);
      go([[-0.24, 1.32], [0.04, 1.2], [hx, hy, 1]]);
      go([[-0.24, 1.32], [-0.06, 1.02], [ox, oy, 1]]);
    };
    body();
    c.strokeStyle = rgba(tone.glow, 0.16);
    c.lineWidth = 0.42 * s * v.ppm;
    c.stroke();
    c.strokeStyle = rgba(tone.core, 0.95);
    c.lineWidth = Math.max(1.4, 0.115 * s * v.ppm);
    c.stroke();
    const h = P(-0.17, 1.63);
    c.beginPath();
    c.arc(h[0], h[1], 0.165 * s * v.ppm, 0, TAU);
    c.fillStyle = rgba(tone.core, 0.95);
    c.fill();
    c.save();
    c.translate(v.X(ox), v.Y(oy));
    c.rotate(-0.5);
    c.strokeStyle = rgba(tone.core, 0.9);
    c.lineWidth = Math.max(1, 0.07 * s * v.ppm);
    c.strokeRect(-0.15 * v.ppm, -0.26 * v.ppm, 0.3 * v.ppm, 0.52 * v.ppm);
    c.restore();
  }

  const ROOF = hex('#8b6fe0');

  function face(c, v, b, bottom) {
    const x0 = v.X(b.x0);
    const x1 = v.X(b.x1);
    const y = v.Y(b.y);
    const low = Math.min(v.h + 10, v.Y(bottom));
    if (x1 < -10 || x0 > v.w + 10 || y > v.h + 10) return;
    c.fillStyle = v.wall;
    c.fillRect(x0, y, x1 - x0, low - y);
    const rnd = random(b.seed + 1);
    const wide = b.x1 - b.x0;
    const cols = Math.max(2, Math.floor(wide / 2.6));
    const step = wide / cols;
    const rows = Math.min(9, Math.ceil((low - y) / v.ppm / 3.4));
    c.fillStyle = rgba(INK.amber);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const q = rnd();
        const wy = b.y - 2.1 - j * 3.4;
        if (q < 0.5) continue;
        c.globalAlpha = (q > 0.8 ? 0.34 : 0.09) * clamp(1.1 - j * 0.12);
        c.fillRect(v.X(b.x0 + step * (i + 0.5) - 0.42), v.Y(wy), 0.84 * v.ppm, 1.3 * v.ppm);
      }
    }
    c.globalAlpha = 1;
    c.beginPath();
    c.moveTo(x0, low);
    c.lineTo(x0, y);
    c.lineTo(x1, y);
    c.lineTo(x1, low);
    c.strokeStyle = rgba(ROOF, 0.26);
    c.lineWidth = 1;
    c.stroke();
  }

  function rim(c, v, b) {
    const x0 = v.X(b.x0 - 0.35);
    const x1 = v.X(b.x1 + 0.35);
    const y = v.Y(b.y);
    if (x1 < -10 || x0 > v.w + 10 || y > v.h + 20) return;
    c.beginPath();
    c.moveTo(x0, y);
    c.lineTo(x1, y);
    c.lineCap = 'round';
    c.strokeStyle = rgba(INK.pink, 0.16);
    c.lineWidth = 6 * v.k;
    c.stroke();
    c.strokeStyle = rgba(mix(INK.pink, ROOF, 0.35), 0.95);
    c.lineWidth = 1.6 * v.k;
    c.stroke();
    c.beginPath();
    c.moveTo(x0 + 0.35 * v.ppm, y + 0.55 * v.ppm);
    c.lineTo(x1 - 0.35 * v.ppm, y + 0.55 * v.ppm);
    c.strokeStyle = rgba(ROOF, 0.34);
    c.lineWidth = 1;
    c.stroke();
  }

  function ink(c, v, w = 1.5, a = 1) {
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = rgba(INK.pink, 0.15 * a);
    c.lineWidth = 6 * v.k;
    c.stroke();
    c.strokeStyle = rgba(mix(INK.pink, INK.white, 0.2), 0.95 * a);
    c.lineWidth = w * v.k;
    c.stroke();
  }

  function prop(c, v, b) {
    const p = b.prop;
    if (!p) return;
    const X = v.X;
    const Y = v.Y;
    if (X(p.x + 6) < 0 || X(p.x - 6) > v.w) return;
    const rnd = random(b.seed + 9);
    const top = b.y + p.h;
    c.beginPath();
    if (p.kind === 'antenna') {
      c.moveTo(X(p.x), Y(b.y));
      c.lineTo(X(p.x), Y(top));
      c.moveTo(X(p.x - p.w / 2), Y(top - 0.75));
      c.lineTo(X(p.x + p.w / 2), Y(top - 0.75));
      for (let i = 0; i < 5; i++) {
        const x = p.x + p.w * (i / 4 - 0.5);
        const r = lerp(0.72, 0.38, i / 4);
        c.moveTo(X(x), Y(top - 0.75 + r));
        c.lineTo(X(x), Y(top - 0.75 - r));
      }
      c.moveTo(X(p.x - 0.9), Y(b.y));
      c.lineTo(X(p.x), Y(b.y + p.h * 0.5));
      c.lineTo(X(p.x + 0.9), Y(b.y));
      ink(c, v, 1.4);
    }
    if (p.kind === 'tank') {
      const leg = p.h * 0.36;
      const l = p.x - p.w / 2;
      const r = p.x + p.w / 2;
      const base = b.y + leg;
      c.rect(X(l), Y(top - 0.9), p.w * v.ppm, (p.h - leg - 0.9) * v.ppm);
      c.fillStyle = '#1b1024';
      c.fill();
      c.beginPath();
      c.moveTo(X(l), Y(base));
      c.lineTo(X(l), Y(top - 0.9));
      c.quadraticCurveTo(X(p.x), Y(top + 0.35), X(r), Y(top - 0.9));
      c.lineTo(X(r), Y(base));
      c.closePath();
      c.fillStyle = '#1b1024';
      c.fill();
      c.moveTo(X(l + 0.35), Y(base));
      c.lineTo(X(l + 0.1), Y(b.y));
      c.moveTo(X(r - 0.35), Y(base));
      c.lineTo(X(r - 0.1), Y(b.y));
      c.moveTo(X(l + 0.3), Y(base - 0.2));
      c.lineTo(X(r - 0.2), Y(b.y + 0.1));
      c.moveTo(X(r - 0.3), Y(base - 0.2));
      c.lineTo(X(l + 0.2), Y(b.y + 0.1));
      ink(c, v, 1.5);
      c.beginPath();
      for (const q of [0.33, 0.66]) {
        const y = lerp(base, top - 0.9, q);
        c.moveTo(X(l), Y(y));
        c.lineTo(X(r), Y(y));
      }
      c.strokeStyle = rgba(INK.pink, 0.35);
      c.lineWidth = 1;
      c.stroke();
    }
    if (p.kind === 'tree') {
      const cy = b.y + p.h - p.w;
      const lobes = 9;
      const pts = [];
      for (let i = 0; i < lobes; i++) {
        const a = (i / lobes) * TAU + 0.3;
        const r = p.w * lerp(0.86, 1.02, rnd());
        pts.push([p.x + Math.cos(a) * r, cy + Math.sin(a) * r * 0.94]);
      }
      c.moveTo(X(p.x - 0.25), Y(b.y));
      c.lineTo(X(p.x - 0.1), Y(cy - p.w * 0.4));
      c.moveTo(X(p.x + 0.3), Y(b.y));
      c.lineTo(X(p.x + 0.12), Y(cy - p.w * 0.4));
      ink(c, v, 1.4);
      c.beginPath();
      pts.forEach((q, i) => {
        const n = pts[(i + 1) % lobes];
        const mx = (q[0] + n[0]) / 2;
        const my = (q[1] + n[1]) / 2;
        const bx = mx + (mx - p.x) * 0.34;
        const by = my + (my - cy) * 0.34;
        if (!i) c.moveTo(X(q[0]), Y(q[1]));
        c.quadraticCurveTo(X(bx), Y(by), X(n[0]), Y(n[1]));
      });
      c.closePath();
      c.fillStyle = '#180f20';
      c.fill();
      ink(c, v, 1.5);
      c.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = rnd() * TAU;
        const r = p.w * Math.sqrt(rnd()) * 0.68;
        const x = p.x + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        c.moveTo(X(x - 0.42), Y(y));
        c.quadraticCurveTo(X(x), Y(y + 0.42), X(x + 0.42), Y(y));
      }
      c.strokeStyle = rgba(INK.pink, 0.4);
      c.lineWidth = 1;
      c.stroke();
    }
  }

  function wire(c, v, w, still, t) {
    const X = v.X;
    const Y = v.Y;
    if (X(w.b[0]) < -20 || X(w.a[0]) > v.w + 20) return;
    c.beginPath();
    for (const [x, y, h] of [w.a, w.b]) {
      c.moveTo(X(x), Y(y));
      c.lineTo(X(x), Y(y + h + 0.5));
      c.moveTo(X(x - 0.8), Y(y + h));
      c.lineTo(X(x + 0.8), Y(y + h));
    }
    ink(c, v, 1.5);
    c.beginPath();
    for (const off of [-0.65, 0.65]) {
      const ax = w.a[0] + off;
      const bx = w.b[0] + off;
      const ay = w.a[1] + w.a[2];
      const by = w.b[1] + w.b[2];
      const sway = still ? 0 : Math.sin(t * 1.1 + off) * 0.12;
      c.moveTo(X(ax), Y(ay));
      c.quadraticCurveTo(X((ax + bx) / 2 + sway), Y((ay + by) / 2 - w.sag * 2), X(bx), Y(by));
    }
    ink(c, v, 1.2);
  }

  function washing(c, v, b, t, still) {
    const rnd = random(b.seed + 4);
    const l = b.x0 + 1;
    const r = Math.min(b.x1 - 1, l + 6);
    if (v.X(r) < 0 || v.X(l) > v.w) return;
    c.beginPath();
    c.moveTo(v.X(l), v.Y(b.y));
    c.lineTo(v.X(l), v.Y(b.y + 2.4));
    c.quadraticCurveTo(v.X((l + r) / 2), v.Y(b.y + 1.9), v.X(r), v.Y(b.y + 2.4));
    c.lineTo(v.X(r), v.Y(b.y));
    c.strokeStyle = rgba(ROOF, 0.6);
    c.lineWidth = 1;
    c.stroke();
    for (let i = 0; i < 4; i++) {
      const x = lerp(l, r, (i + 0.6) / 4.4);
      const w = lerp(0.7, 1.1, rnd());
      const h = lerp(0.9, 1.4, rnd());
      const y = b.y + 2.4 - 4 * 0.25 * ((i + 0.6) / 4.4) * (1 - (i + 0.6) / 4.4);
      const blow = still ? 0.25 : 0.3 + 0.16 * Math.sin(t * 3.4 + i);
      c.beginPath();
      c.moveTo(v.X(x), v.Y(y));
      c.lineTo(v.X(x + w), v.Y(y));
      c.lineTo(v.X(x + w + blow), v.Y(y - h));
      c.lineTo(v.X(x + blow), v.Y(y - h));
      c.closePath();
      c.fillStyle = rgba([INK.violet, INK.pink, INK.amber][i % 3], 0.16);
      c.fill();
      c.strokeStyle = rgba([INK.violet, INK.pink, INK.amber][i % 3], 0.5);
      c.stroke();
    }
  }

  const FAR = [
    { k: 0.05, up: 0.07, line: hex('#3f6f8f'), alpha: 0.4, fill: '#0c1020', lit: 0.1, base: 9, rough: 4, wide: [4, 10], seed: 12 },
    { k: 0.12, up: 0.16, line: hex('#6a7bea'), alpha: 0.34, fill: '#0d0d1c', lit: 0.16, base: 4.5, rough: 4, wide: [4, 9], seed: 31 },
    { k: 0.24, up: 0.3, line: hex('#8b6fe0'), alpha: 0.4, fill: '#0e0b19', lit: 0.2, base: -1.5, rough: 4, wide: [4, 8], seed: 57 }
  ].map((l) => {
    const rnd = random(l.seed);
    const list = [];
    let x = 0;
    while (x < 110) {
      const w = lerp(l.wide[0], l.wide[1], rnd());
      const y = l.base + (rnd() - 0.4) * l.rough * 2;
      const lights = [];
      for (let i = 0; i < 5; i++) if (rnd() < 0.55) lights.push([lerp(0.15, 0.8, rnd()) * w, 1.2 + rnd() * 5]);
      const mast = rnd() < 0.3 ? lerp(1.5, 3, rnd()) : 0;
      list.push({ x, w, y, lights, mast });
      x += w;
    }
    return { ...l, list, period: x };
  });

  function skyline(c, v, camX, camY) {
    for (const l of FAR) {
      const ppm = v.ppm * v.farScale;
      const off = camX * l.k + 20;
      const y0 = v.horizon + camY * l.up * ppm;
      if (y0 - 20 * ppm > v.h) continue;
      const wide = v.w / ppm;
      c.beginPath();
      let first = true;
      const lights = [];
      for (let n = Math.floor(off / l.period); n * l.period < off + wide; n++) {
        for (const b of l.list) {
          const x = n * l.period + b.x - off;
          if (x + b.w < -2 || x > wide + 2) continue;
          const sx = x * ppm;
          const sy = y0 - b.y * ppm;
          if (first) { c.moveTo(sx, sy); first = false; } else c.lineTo(sx, sy);
          if (b.mast) {
            const mx = sx + b.w * 0.4 * ppm;
            c.lineTo(mx, sy);
            c.lineTo(mx, sy - b.mast * ppm);
            c.lineTo(mx, sy);
          }
          c.lineTo(sx + b.w * ppm, sy);
          for (const [lx, ly] of b.lights) lights.push(sx + lx * ppm, sy + ly * ppm);
        }
      }
      if (first) continue;
      c.lineTo(v.w + 30, v.h + 20);
      c.lineTo(-30, v.h + 20);
      c.closePath();
      c.fillStyle = l.fill;
      c.fill();
      c.strokeStyle = rgba(l.line, l.alpha);
      c.lineWidth = 1;
      c.stroke();
      c.fillStyle = rgba(INK.amber, l.lit * 2);
      for (let i = 0; i < lights.length; i += 2) c.fillRect(lights[i], lights[i + 1], 1.6, 2.2);
    }
  }

  const FLOCK = (() => {
    const rnd = random(41);
    return Array.from({ length: 8 }, (_, i) => ({ x: rnd() * 1.2, y: lerp(0.24, 0.62, rnd()), s: lerp(2.4, 4.6, rnd()), p: rnd() * 9, tone: [INK.amber, INK.pink, INK.violet, INK.cyan][i % 4] }));
  })();

  function flock(c, v, camX, camY, t, still) {
    for (const f of FLOCK) {
      const s = f.s * v.fat;
      const x = ((((f.x * v.w * 1.2 - camX * 0.5 * s) % (v.w * 1.2)) + v.w * 1.2) % (v.w * 1.2)) - v.w * 0.1;
      const y = f.y * v.h + camY * 0.55 * s + (still ? 0 : Math.sin(t * 0.5 + f.p) * 5);
      if (y > v.h + 20) continue;
      const sway = still ? 0 : Math.sin(t * 0.8 + f.p) * 0.14;
      const cs = Math.cos(-0.5 + sway) * s;
      const sn = Math.sin(-0.5 + sway) * s;
      const P = (a, b) => [x + a * cs - b * sn, y + a * sn + b * cs];
      c.beginPath();
      [[0, -1.3], [0.95, -0.2], [0, 1.2], [-0.95, -0.2]].forEach((q, i) => { const p = P(q[0], q[1]); if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); });
      c.closePath();
      c.fillStyle = rgba(f.tone, 0.14);
      c.fill();
      const e = P(0, 1.2);
      c.moveTo(e[0], e[1]);
      c.quadraticCurveTo(e[0] + s * 1.3, e[1] + s * 1.2, e[0] + s * 2.6, e[1] + s * (0.9 + sway * 3));
      c.strokeStyle = rgba(f.tone, 0.42);
      c.lineWidth = 1;
      c.stroke();
    }
  }

  function glyph(id) {
    const s = SHAPES[id];
    const q = (p) => `${p[0].toFixed(2)} ${(-p[1]).toFixed(2)}`;
    const n = s.out.length;
    const hub = [0, s.cross];
    const panes = s.out.map((p, i) => `<path d="M${q(p)}L${q(s.out[(i + 1) % n])}L${q(hub)}Z" fill="#22d3ee" fill-opacity="${i % 2 ? 0.2 : 0.38}"/>`).join('');
    const spars = s.spars.map(([a, b, c, d]) => `M${q([a, b])}L${q([c, d])}`).join('');
    const [ra, rb, rc, rd] = s.rib;
    const tail = id === 'streamer' ? '<path d="M0 1.05q.22 .16 0 .32t.02 .3" stroke-width=".05"/>' : '';
    return `<svg viewBox="-1.45 -1.3 2.9 2.75" aria-hidden="true" fill="none" stroke="#a5f3fc" stroke-width=".055" stroke-linejoin="round" stroke-linecap="round"><g stroke="none">${panes}</g><path stroke-width=".075" d="M${s.out.map(q).join('L')}Z"/><path d="${spars}M${q([ra, rb])}Q0 ${(-(rb + s.arch * 2)).toFixed(2)} ${q([rc, rd])}"/>${tail}</svg>`;
  }

  window.WindArt = { glyph, INK, TONE, MONO, ROOF, mix, rgba, toneOf, glow, poly, kite, string, strand, shards, wraps, person, heat, face, rim, prop, wire, washing, skyline, flock };
})();
