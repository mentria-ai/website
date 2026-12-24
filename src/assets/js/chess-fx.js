(() => {
  'use strict';
  const DUR = { moveMin: 220, moveMax: 320, captureMax: 900, reduced: 240 };
  const TAU = Math.PI * 2;
  const MAP = 50;
  const WIDE = 3.4;
  const FADE_OUT = 110;
  const DROP = 130;

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => !!calm.matches;

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const span = (t, a, b) => clamp((t - a) / (b - a));
  const arc = (p) => Math.sin(Math.PI * clamp(p));

  function bezier(x1, y1, x2, y2) {
    const f = (a, b, s) => 3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 22; i++) {
        const mid = (lo + hi) / 2;
        if (f(x1, x2, mid) < x) lo = mid; else hi = mid;
      }
      return f(y1, y2, (lo + hi) / 2);
    };
  }

  const ease = {
    glide: bezier(0.42, 0, 0.2, 1),
    heavy: bezier(0.58, 0, 0.24, 1),
    sweep: bezier(0.5, 0, 0.16, 1),
    step: bezier(0.42, 0, 0.3, 1),
    hop: bezier(0.3, 0.12, 0.6, 0.98),
    out: bezier(0.18, 0.75, 0.3, 1),
    inOut: bezier(0.4, 0, 0.2, 1)
  };

  function random(seed) {
    let a = seed;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function lean(e, p, ux, dist, amount) {
    const s = 0.05;
    const acc = (e(clamp(p + s)) - 2 * e(p) + e(clamp(p - s))) / (s * s);
    const edge = Math.min(1, p / 0.12, (1 - p) / 0.3);
    return clamp(-acc * ux * amount * Math.min(1, dist / 3), -6, 6) * clamp(edge);
  }

  function pathOf(piece, from, to, hit) {
    const kind = String(piece).toLowerCase();
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const ux = dx / dist;
    const uy = dy / dist;
    const far = Math.max(0, dist - 1);
    let dur;
    let at;
    let contact = 0;
    let gap = 0.5;

    if (kind === 'n') {
      dur = hit ? 330 : 300;
      const top = hit ? 0.95 : 0.55;
      const way = Math.abs(ux) < 0.2 ? 0 : Math.sign(ux);
      at = (t) => {
        const p = clamp(t / dur);
        const q = ease.hop(p);
        const w = Math.pow(p, 0.92);
        return { x: from.x + dx * q, y: from.y + dy * q, h: top * 4 * w * (1 - w), rot: way * lerp(-15, 13, p) * arc(p) };
      };
      contact = dur * 0.9;
    } else if (kind === 'k' && hit) {
      const first = 210;
      const wait = 390;
      const stop = 0.6;
      dur = 640;
      at = (t) => {
        const a = ease.step(span(t, 0, first));
        const b = ease.step(span(t, wait, dur));
        const d = a * (dist - stop) + b * stop;
        return { x: from.x + ux * d, y: from.y + uy * d, h: 0.13 * arc(span(t, 0, first)) + 0.1 * arc(span(t, wait, dur)), rot: 0 };
      };
      contact = first - 30;
    } else if (kind === 'q') {
      dur = hit ? clamp(290 + far * 14, 290, 360) : clamp(230 + far * 16, 230, 320);
      const bow = Math.min(0.62, dist * 0.16) * (dx + dy * 0.01 >= 0 ? 1 : -1);
      at = (t) => {
        const p = clamp(t / dur);
        const q = ease.sweep(p);
        const o = bow * arc(q) * (dist > 1.2 ? 1 : 0.4);
        return { x: from.x + dx * q - uy * o, y: from.y + dy * q + ux * o, h: 0.07 * arc(p), rot: lean(ease.sweep, p, ux, dist, 0.8) };
      };
    } else if (kind === 'r') {
      dur = hit ? clamp(260 + far * 16, 260, 340) : clamp(240 + far * 14, 240, 320);
      gap = 0.62;
      at = (t) => {
        const p = clamp(t / dur);
        const q = ease.heavy(p);
        return { x: from.x + dx * q, y: from.y + dy * q, h: 0, rot: lean(ease.heavy, p, ux, dist, 0.5) };
      };
    } else if (kind === 'b') {
      dur = hit ? clamp(240 + far * 16, 240, 320) : clamp(230 + far * 14, 230, 310);
      at = (t) => {
        const p = clamp(t / dur);
        const q = ease.glide(p);
        return { x: from.x + dx * q, y: from.y + dy * q, h: 0.03 * arc(p), rot: lean(ease.glide, p, ux, dist, 1.1) };
      };
    } else {
      dur = kind === 'k' ? 260 : hit ? 250 : clamp(220 + far * 20, 220, 250);
      const up = kind === 'k' ? 0.12 : 0.1;
      at = (t) => {
        const p = clamp(t / dur);
        const q = ease.step(p);
        return { x: from.x + dx * q, y: from.y + dy * q, h: up * arc(p), rot: 0 };
      };
    }

    if (hit && !contact) {
      contact = dur;
      for (let t = 0; t <= dur; t += 1) {
        const s = at(t);
        if (Math.hypot(to.x - s.x, to.y - s.y) <= gap) { contact = t; break; }
      }
    }
    return { dur, at, contact, ux, uy };
  }

  function mix(c, s, m, a) {
    if (a <= 0) return;
    if (m < 1) { c.globalAlpha = a; c.drawImage(s.base, -0.5, -0.5, 1, 1); }
    if (m > 0) { c.globalAlpha = a * m; c.drawImage(s.light, -0.5, -0.5, 1, 1); }
  }

  function trace(c, pts) {
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    c.closePath();
  }

  function pixels(s, dir) {
    const rnd = random(11);
    const size = 0.12;
    const cells = [];
    for (let y = 0.2; y < 0.89; y += size) {
      for (let x = 0.5 - size * 3; x < 0.5 + size * 3 - 0.001; x += size) {
        let hit = 0;
        for (let j = 0; j < 4; j++) {
          for (let i = 0; i < 4; i++) {
            const mx = Math.floor((x + size * (i + 0.5) / 4) * MAP);
            const my = Math.floor((y + size * (j + 0.5) / 4) * MAP);
            hit += s.mask[my * MAP + mx] || 0;
          }
        }
        if (hit / 16 < 0.2) continue;
        const cx = x + size / 2 - 0.5;
        const cy = y + size / 2 - 0.5;
        const near = clamp(0.5 - (cx * dir.x + cy * dir.y));
        cells.push({
          x, y, cx, cy,
          wait: near * 0.1 + rnd() * 0.07,
          dx: dir.x * lerp(0.1, 0.5, rnd()) + Math.sign(cx || rnd() - 0.5) * lerp(0.16, 0.42, rnd()) + cx * 0.9,
          pop: lerp(0.1, 0.26, rnd()) - Math.min(0, dir.y) * 0.08,
          floor: 0.4 + (rnd() - 0.5) * 0.14,
          keep: lerp(0.6, 0.95, rnd())
        });
      }
    }
    return (c, u) => {
      for (const f of cells) {
        const p = span(u, f.wait, f.wait + 0.6);
        const m = ease.out(span(u, f.wait, f.wait + 0.22));
        const fade = 1 - span(u, 0.68 + f.wait * 0.6, 0.92 + f.wait * 0.45);
        if (fade <= 0) continue;
        const px = f.cx + f.dx * ease.out(p);
        const drop = f.floor - f.cy;
        const py = Math.min(f.floor, f.cy - f.pop * 4 * p * (1 - p) + drop * p * p * 1.25);
        const w = size * lerp(1, f.keep, ease.out(p));
        if (m < 1) {
          c.globalAlpha = fade * (1 - m);
          c.drawImage(s.base, f.x * s.px, f.y * s.px, size * s.px, size * s.px, px - w / 2, py - w / 2, w, w);
        }
        c.globalAlpha = fade * m * 0.95;
        c.fillStyle = s.color;
        c.fillRect(px - w * 0.44, py - w * 0.44, w * 0.88, w * 0.88);
      }
    };
  }

  function shards(s) {
    const rnd = random(29);
    const hub = { x: 0.03, y: -0.02 };
    const n = 7;
    const spokes = [];
    for (let i = 0; i < n; i++) spokes.push({ a: (i + (rnd() - 0.5) * 0.62) / n * TAU, mid: lerp(0.15, 0.25, rnd()) });
    const point = (a, r) => ({ x: hub.x + Math.cos(a) * r, y: hub.y + Math.sin(a) * r });
    const parts = [];
    for (let i = 0; i < n; i++) {
      const p = spokes[i];
      const q = spokes[(i + 1) % n];
      const qa = i === n - 1 ? q.a + TAU : q.a;
      const am = (p.a + qa) / 2;
      parts.push({ pts: [point(p.a, p.mid), point(p.a, 0.8), point(qa, 0.8), point(qa, q.mid)], a: am, r: 0.33, go: lerp(0.3, 0.6, rnd()), spin: (rnd() - 0.5) * 2.1 });
      if (i % 2 === 0 && i < n - 1) {
        const t = spokes[(i + 2) % n];
        const ta = i + 2 >= n ? t.a + TAU : t.a;
        parts.push({ pts: [hub, point(p.a, p.mid), point(q.a, q.mid), point(ta, t.mid)], a: qa, r: 0.12, go: lerp(0.5, 0.78, rnd()), spin: (rnd() - 0.5) * 3 });
      }
      if (i === n - 1) parts.push({ pts: [hub, point(p.a, p.mid), point(qa, q.mid)], a: am, r: 0.12, go: lerp(0.5, 0.78, rnd()), spin: (rnd() - 0.5) * 3 });
    }
    return (c, u) => {
      const crack = ease.out(span(u, 0, 0.12)) * 0.02;
      const p = ease.out(span(u, 0.07, 0.95));
      const m = ease.inOut(span(u, 0.02, 0.4));
      const fade = 1 - ease.inOut(span(u, 0.5, 1));
      for (const f of parts) {
        const gx = hub.x + Math.cos(f.a) * f.r;
        const gy = hub.y + Math.sin(f.a) * f.r;
        const d = crack + f.go * p;
        const k = 1 - 0.12 * p;
        c.save();
        c.translate(Math.cos(f.a) * d + gx, Math.sin(f.a) * d + 0.1 * p * p + gy);
        c.rotate(f.spin * p);
        c.scale(k, k);
        c.translate(-gx, -gy);
        trace(c, f.pts);
        c.clip();
        mix(c, s, m, fade);
        c.restore();
      }
    };
  }

  function slice(s, dir) {
    const angle = Math.atan2(dir.y, dir.x);
    const cy = 0.02;
    return (c, u) => {
      const open = ease.out(span(u, 0, 0.14)) * 0.018;
      const p = ease.out(span(u, 0.07, 0.8));
      const m = ease.inOut(span(u, 0.1, 0.5));
      const fade = 1 - ease.inOut(span(u, 0.52, 1));
      const edge = ease.out(span(u, 0, 0.1)) * (1 - span(u, 0.55, 0.95));
      for (const way of [-1, 1]) {
        c.save();
        c.translate(0, cy);
        c.rotate(angle);
        c.translate(way * 0.2 * p, way * (open + 0.46 * p));
        c.rotate(way * 0.26 * p);
        c.beginPath();
        c.rect(-1, way > 0 ? 0 : -1, 2, 1);
        c.clip();
        c.save();
        c.rotate(-angle);
        c.translate(0, -cy);
        mix(c, s, m, fade);
        c.restore();
        c.beginPath();
        c.rect(-1, way > 0 ? 0 : -0.026, 2, 0.026);
        c.clip();
        c.rotate(-angle);
        c.translate(0, -cy);
        c.globalAlpha = edge * fade;
        c.drawImage(s.light, -0.5, -0.5, 1, 1);
        c.drawImage(s.light, -0.5, -0.5, 1, 1);
        c.restore();
      }
    };
  }

  function ring(s) {
    const rnd = random(53);
    const spots = [];
    let guard = 0;
    while (spots.length < 84 && guard++ < 6000) {
      const x = rnd();
      const y = rnd();
      if (s.mask[Math.floor(y * MAP) * MAP + Math.floor(x * MAP)]) spots.push({ x: x - 0.5, y: y - 0.5 });
    }
    const cy = 0.04;
    spots.forEach((p) => { p.a = Math.atan2(p.y - cy, p.x); p.r = Math.hypot(p.x, p.y - cy); });
    spots.sort((a, b) => a.a - b.a);
    spots.forEach((p, i) => {
      p.turn = -Math.PI + (i + 0.5) / spots.length * TAU - p.a + 0.95;
      p.goal = 0.68 + (rnd() - 0.5) * 0.07;
      p.wait = rnd() * 0.14;
      p.size = lerp(0.014, 0.03, rnd());
      p.pale = rnd() < 0.3;
    });
    return (c, u) => {
      const gone = ease.inOut(span(u, 0.02, 0.34));
      if (gone < 1) mix(c, s, ease.out(span(u, 0, 0.16)) * 0.7, 1 - gone);
      const fade = 1 - ease.inOut(span(u, 0.66, 1));
      const after = ease.out(span(u, 0.55, 1));
      for (const p of spots) {
        const q = ease.inOut(span(u, p.wait, p.wait + 0.5));
        const a = p.a + p.turn * q + 0.3 * after;
        const r = lerp(p.r, p.goal, q) + 0.1 * after;
        c.globalAlpha = fade * ease.out(span(u, p.wait * 0.6, p.wait * 0.6 + 0.12));
        c.fillStyle = p.pale ? '#fff' : s.color;
        c.beginPath();
        c.arc(Math.cos(a) * r, cy + Math.sin(a) * r, p.size * lerp(1, 0.55, after), 0, TAU);
        c.fill();
      }
    };
  }

  function wireframe(s) {
    const rows = [];
    for (let y = 0; y < MAP; y++) {
      let l = -1;
      let r = -1;
      for (let x = 0; x < MAP; x++) {
        if (!s.mask[y * MAP + x]) continue;
        if (l < 0) l = x;
        r = x + 1;
      }
      if (l >= 0) rows.push({ y: (y + 0.5) / MAP - 0.5, l: l / MAP - 0.5, r: r / MAP - 0.5 });
    }
    const soft = rows.map((row, i) => {
      const near = rows.slice(Math.max(0, i - 1), i + 2);
      return { y: row.y, l: near.reduce((a, b) => a + b.l, 0) / near.length, r: near.reduce((a, b) => a + b.r, 0) / near.length };
    });
    const outline = new Path2D(window.ChessPieces.outline(s.piece));
    return (c, u) => {
      mix(c, s, 0, 1 - ease.inOut(span(u, 0, 0.32)));
      const wire = ease.out(span(u, 0.04, 0.26)) * (1 - ease.inOut(span(u, 0.58, 1)));
      if (wire <= 0 || !soft.length) return;
      c.strokeStyle = s.color;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.lineWidth = 0.009;
      for (let k = 0; k < 6; k++) {
        const phase = (k / 6 * Math.PI + 0.9 * u) % Math.PI;
        const f = (1 - Math.cos(phase)) / 2;
        c.globalAlpha = wire * 0.55 * Math.sin(phase);
        c.beginPath();
        soft.forEach((row, i) => {
          const x = lerp(row.l, row.r, f);
          if (i) c.lineTo(x, row.y); else c.moveTo(x, row.y);
        });
        c.stroke();
      }
      c.globalAlpha = wire * 0.5;
      const step = Math.max(3, Math.round(soft.length / 9));
      for (let i = Math.floor(step / 2); i < soft.length; i += step) {
        const row = soft[i];
        const w = (row.r - row.l) / 2;
        c.beginPath();
        c.ellipse((row.l + row.r) / 2, row.y, w, w * 0.16, 0, 0, TAU);
        c.stroke();
      }
      c.globalAlpha = wire;
      c.save();
      c.translate(-0.5, -0.5);
      c.scale(0.01, 0.01);
      c.lineWidth = 1.5;
      c.stroke(outline);
      c.restore();
    };
  }

  function bounds(s) {
    let l = MAP;
    let r = 0;
    let t = MAP;
    let b = 0;
    for (let y = 0; y < MAP; y++) {
      for (let x = 0; x < MAP; x++) {
        if (!s.mask[y * MAP + x]) continue;
        l = Math.min(l, x);
        r = Math.max(r, x + 1);
        t = Math.min(t, y);
        b = Math.max(b, y + 1);
      }
    }
    if (l > r) return { l: -0.25, r: 0.25, t: -0.3, b: 0.38 };
    return { l: l / MAP - 0.5, r: r / MAP - 0.5, t: t / MAP - 0.5, b: b / MAP - 0.5 };
  }

  function stone(c, s, a) {
    if (a <= 0) return;
    c.lineJoin = 'round';
    c.strokeStyle = s.color;
    c.globalAlpha = a * 0.16;
    c.lineWidth = 0.075;
    c.stroke();
    c.globalAlpha = a;
    c.fillStyle = s.deep;
    c.fill();
    c.lineWidth = 0.026;
    c.stroke();
  }

  function shade(c, x, y, w, a) {
    if (a <= 0) return;
    c.globalAlpha = a;
    c.fillStyle = '#000';
    c.beginPath();
    c.ellipse(x, y, w, w * 0.22, 0, 0, TAU);
    c.fill();
  }

  function tumble(o) {
    const g = 5.4e-5;
    const drop = o.y1 - o.y0;
    const T = Math.max(40, (o.hop + Math.sqrt(Math.max(0, o.hop * o.hop + 2 * g * drop))) / g);
    const real = -o.hop * T + g * T * T / 2 || 1;
    return (ms) => {
      const t = ms - o.start;
      if (t <= 0) return { x: o.x0, y: o.y0, rot: 0, down: 0 };
      if (t < T) {
        const p = t / T;
        return { x: lerp(o.x0, o.x1, p * 0.9), y: o.y0 + (-o.hop * t + g * t * t / 2) * (Math.abs(real) > 0.001 ? drop / real : 1), rot: o.rot * p, down: p * p };
      }
      const after = t - T;
      return { x: lerp(o.x0, o.x1, 0.9 + 0.1 * ease.out(span(after, 0, 110))), y: o.y1 - o.lift * arc(span(after, 0, 90)), rot: o.rot + o.rock * arc(span(after, 0, 120)), down: 1 };
    };
  }

  function crush(s, dir) {
    const rnd = random(23);
    const b = bounds(s);
    const flat = Math.abs(dir.x) > 0.5;
    const way = flat ? Math.sign(dir.x) : Math.sign(dir.y);
    const from = flat ? (way > 0 ? b.l : b.r) : (way > 0 ? b.t : b.b);
    const to = flat ? way * 0.285 : (way > 0 ? 0.41 : -0.31);
    const wall = flat ? way * 0.5 : (way > 0 ? 0.62 : -0.52);
    const size = flat ? b.r - b.l : b.b - b.t;
    const least = Math.abs(wall - to) / size;
    const n = flat ? 4 : 3;
    const cuts = [];
    for (let i = 0; i <= n; i++) {
      const edge = i === 0 || i === n;
      cuts.push({ at: i / n + (edge ? 0 : (rnd() - 0.5) * 0.07), slope: edge ? 0 : (i % 2 ? 1 : -1) * lerp(0.03, 0.06, rnd()) });
    }
    const chunks = [];
    for (let i = 0; i < n; i++) {
      const p = cuts[i];
      const q = cuts[i + 1];
      const nick = 0.2;
      const depth = (q.at - p.at) * 0.3;
      chunks.push([
        { a: 0, b: p.at - p.slope }, { a: 1 - nick, b: p.at + p.slope }, { a: 1, b: p.at + p.slope + depth },
        { a: 1, b: q.at + q.slope }, { a: nick * 0.7, b: q.at - q.slope }, { a: 0, b: q.at - q.slope - depth * 0.7 }
      ]);
    }
    const rest = flat
      ? [{ x: 0.58, up: 1, rot: 0.55 }, { x: 0.95, up: 0, rot: 1.42 }, { x: 0.7, up: 0, rot: 0.2 }, { x: 0.44, up: 0, rot: 0.04 }]
      : [{ x: -0.44, up: 0, rot: -0.24 }, { x: 0.03, up: 0, rot: 0.05 }, { x: 0.46, up: 0, rot: 0.3 }];
    const release = flat ? [170, 160, 148, 140] : [145, 160, 150];
    const map = (box, p) => (flat
      ? { x: lerp(box.near, box.far, p.a), y: lerp(box.t, box.b, p.b) }
      : { x: lerp(box.l, box.r, p.b), y: lerp(box.near, box.far, p.a) });
    const middle = (pts) => ({ x: pts.reduce((sum, p) => sum + p.x, 0) / pts.length, y: pts.reduce((sum, p) => sum + p.y, 0) / pts.length });
    let parts = null;

    function squeeze(q) {
      const near = lerp(from, to, q);
      const far = way > 0 ? Math.min(wall, near + size) : Math.max(wall, near - size);
      const ratio = Math.abs(far - near) / size;
      const bulge = 1 + 0.13 * (1 - ratio) / (1 - least);
      const tall = (b.b - b.t) * bulge;
      const wide = (b.r - b.l) * bulge;
      const mid = (b.l + b.r) / 2;
      return { near, far, press: clamp((1 - ratio) / (1 - least)), t: b.b - tall, b: b.b, l: mid - wide / 2, r: mid + wide / 2 };
    }

    function build(box) {
      const ground = flat ? b.b : box.far + (way > 0 ? 0.02 : 0.24);
      parts = chunks.map((poly, i) => {
        const pts = poly.map((p) => map(box, p));
        const m = middle(pts);
        const half = (Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y))) / 2;
        const goal = rest[i];
        const turned = Math.abs(goal.rot) > 1 ? 0.1 : half;
        return {
          pts: pts.map((p) => ({ x: p.x - m.x, y: p.y - m.y })),
          ground,
          move: tumble({ x0: m.x, y0: m.y, x1: flat ? way * goal.x : goal.x, y1: ground - turned - goal.up * 0.15, start: release[i], hop: flat ? 0.0009 : 0.0016, rot: goal.rot * (flat ? way : 1), lift: 0.022, rock: 0.05 * (i % 2 ? 1 : -1) })
        };
      });
    }

    return (c, u, press) => {
      const ms = u * BREAKUPS.crush.dur;
      const box = squeeze(ms < 140 ? press(ms) : 1);
      const dense = ease.inOut(span(box.press, 0.35, 0.9));
      if (dense < 1) {
        const m = ease.inOut(span(box.press, 0, 0.5));
        const kx = flat ? Math.abs(box.far - box.near) / size : (box.r - box.l) / (b.r - b.l);
        const ky = flat ? (box.b - box.t) / (b.b - b.t) : Math.abs(box.far - box.near) / size;
        c.save();
        c.translate(flat ? Math.min(box.near, box.far) : box.l, flat ? box.t : Math.min(box.near, box.far));
        c.scale(kx, ky);
        c.translate(-b.l, -b.t);
        mix(c, s, m, 1 - dense);
        c.restore();
      }
      if (dense <= 0) return;
      if (!parts && ms >= 120) build(squeeze(1));
      if (!parts || ms < 140) {
        const k = 1 - 0.07 * ease.out(span(ms, 95, 140));
        chunks.forEach((poly) => {
          const pts = poly.map((p) => map(box, p));
          const m = middle(pts);
          trace(c, pts.map((p) => ({ x: m.x + (p.x - m.x) * k, y: m.y + (p.y - m.y) * k })));
          stone(c, s, dense);
        });
        return;
      }
      const states = parts.map((part) => part.move(ms));
      parts.forEach((part, i) => {
        const fade = 1 - ease.inOut(span(ms, 420, 545));
        if (rest[i].up === 0) shade(c, states[i].x, part.ground, 0.14, 0.45 * states[i].down * fade);
      });
      parts.forEach((part, i) => {
        const fade = 1 - ease.inOut(span(ms, 410 + i * 10, 520 + i * 12));
        if (fade <= 0) return;
        c.save();
        c.translate(states[i].x, states[i].y);
        c.rotate(states[i].rot);
        c.scale(0.93, 0.93);
        trace(c, part.pts);
        stone(c, s, fade);
        c.restore();
      });
    };
  }

  const BREAKUPS = {
    pixels: { make: pixels, dur: 520, by: 'p', dx: 1, dy: 1, far: Math.SQRT2 },
    shards: { make: shards, dur: 460, by: 'n', dx: 1, dy: 2, far: Math.sqrt(5) },
    slice: { make: slice, dur: 470, by: 'b', dx: 1, dy: 1, far: 7 * Math.SQRT2 },
    crush: { make: crush, dur: 560, by: 'r', dx: 1, dy: 0, far: 7 },
    ring: { make: ring, dur: 540, by: 'q', dx: 1, dy: 1, far: 7 * Math.SQRT2 },
    wireframe: { make: wireframe, dur: 500, by: 'k', dx: 1, dy: 1, far: Math.SQRT2 }
  };

  function durationOf(kind, dist) {
    if (reduced()) return DUR.reduced;
    if (kind === 'move') return clamp(DUR.moveMin + (clamp(dist || 1, 1, 7) - 1) * (DUR.moveMax - DUR.moveMin) / 6, DUR.moveMin, DUR.moveMax);
    const b = BREAKUPS[kind];
    const k = (dist || b.far) / Math.hypot(b.dx, b.dy);
    const path = pathOf(b.by, { x: 0, y: 0 }, { x: b.dx * k, y: b.dy * k }, true);
    return Math.max(path.dur, path.contact + b.dur);
  }

  const jobs = new Set();
  let speed = 1;
  let frame = 0;
  let last = 0;

  function tick(now) {
    const step = Math.min(50, Math.max(0, now - last)) * speed;
    last = now;
    for (const job of [...jobs]) {
      if (!jobs.has(job)) continue;
      job.t += step;
      if (job.t >= job.dur) job.end(); else job.draw(job.t);
    }
    frame = jobs.size ? requestAnimationFrame(tick) : 0;
  }

  function run(dur, draw, finish) {
    return new Promise((done) => {
      const job = { t: 0, dur, draw, end() { if (jobs.delete(job)) { finish(); done(); } } };
      jobs.add(job);
      if (document.hidden) { job.end(); return; }
      draw(0);
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    });
  }

  function cancelAll() {
    for (const job of [...jobs]) job.end();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  const setSlow = (factor) => { speed = 1 / (factor > 0 ? factor : 1); };

  function put(el, s, size) {
    const h = Math.max(0, s.h || 0);
    const rot = s.rot || 0;
    const shadow = el.querySelector('.pc-shadow');
    const body = el.querySelector('.pc-body');
    const dx = s.x - el.home.x;
    const dy = s.y - el.home.y;
    el.style.transform = dx || dy ? `translate(${dx * size}px,${dy * size}px)` : '';
    if (!shadow || !body) return;
    if (!h && !rot) {
      shadow.style.transform = '';
      shadow.style.opacity = '';
      body.style.transform = '';
      return;
    }
    const lie = Math.sin(Math.abs(rot) * Math.PI / 180);
    shadow.style.transform = `translate(${(Math.sign(rot) * lie * 0.5 + h * 0.2) * 100}%,${h * 14 - lie * 8}%) scale(${1 + lie * 0.42 + h * 0.16},${1 + lie * 0.5 + h * 0.16})`;
    shadow.style.opacity = clamp(1 - h * 0.42, 0.35, 1);
    body.style.transform = `translate(0,${-h * 100}%) rotate(${rot}deg) scale(${1 + h * 0.1})`;
  }

  function home(el, at) {
    el.home = { x: at.x, y: at.y };
    el.style.left = `${at.x * 12.5}%`;
    el.style.top = `${at.y * 12.5}%`;
    put(el, el.home);
  }

  function lift(el, z) {
    el.style.zIndex = z;
    el.style.willChange = 'transform, opacity';
  }

  function settle(el, at) {
    el.style.zIndex = '';
    el.style.willChange = '';
    el.style.opacity = '';
    home(el, at);
  }

  function crossfade(el, from, to, t, size) {
    const into = span(t, FADE_OUT, DUR.reduced);
    put(el, into > 0 ? to : from, size);
    el.style.opacity = into > 0 ? into : 1 - span(t, 0, FADE_OUT);
  }

  const cellOf = (el) => el.parentNode.getBoundingClientRect().width / 8 || 1;
  const cells = (p, size) => ({ x: p.x / size, y: p.y / size, h: p.h || 0 });

  function glide(el, from, to, opts) {
    const size = cellOf(el);
    const a = cells(from, size);
    const b = cells(to, size);
    const done = () => settle(el, b);
    lift(el, 30);
    if (reduced()) return run(DUR.reduced, (t) => crossfade(el, a, b, t, size), done);
    const art = el.querySelector('[data-piece]');
    const ms = opts && opts.ms;
    if (art && !ms) {
      const path = pathOf(art.dataset.piece, a, b, false);
      return run(path.dur, (t) => put(el, path.at(t), size), done);
    }
    const dur = ms || durationOf('move', Math.hypot(b.x - a.x, b.y - a.y));
    return run(dur, (t) => {
      const q = ease.inOut(t / dur);
      put(el, { x: lerp(a.x, b.x, q), y: lerp(a.y, b.y, q), h: lerp(a.h, 0, q) }, size);
    }, done);
  }

  const sprites = new Map();

  function blank(w) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = w;
    return c;
  }

  function sprite(piece, px, art) {
    const key = piece + px;
    if (sprites.has(key)) return sprites.get(key);
    if (sprites.size > 48) sprites.clear();
    const css = getComputedStyle(art);
    const tint = (n) => css.getPropertyValue(`--cp-${n}`).trim();
    const base = blank(px);
    const g = base.getContext('2d');
    g.scale(px / 100, px / 100);
    window.ChessPieces.paint(g, piece, { fill: tint('fill'), glow: tint('glow'), stroke: tint('stroke') });

    const light = blank(px);
    const l = light.getContext('2d');
    l.drawImage(base, 0, 0);
    l.globalCompositeOperation = 'source-atop';
    l.globalAlpha = 0.62;
    l.fillStyle = tint('light');
    l.fillRect(0, 0, px, px);

    const m = blank(MAP).getContext('2d', { willReadFrequently: true });
    m.drawImage(base, 0, 0, MAP, MAP);
    const data = m.getImageData(0, 0, MAP, MAP).data;
    const mask = new Uint8Array(MAP * MAP);
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 150 ? 1 : 0;

    const out = { base, light, mask, px, piece, color: tint('light'), deep: tint('deep') };
    sprites.set(key, out);
    return out;
  }

  const pixelsFor = (size) => Math.max(8, Math.round(size * Math.min(2, window.devicePixelRatio || 1)));

  function warm(host, size) {
    const todo = new Map();
    host.querySelectorAll('.cp[data-piece]').forEach((art) => todo.set(art.dataset.piece, art));
    const list = [...todo];
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 60));
    const next = () => {
      const one = list.shift();
      if (!one) return;
      if (one[1].isConnected) sprite(one[0], pixelsFor(size), one[1]);
      idle(next);
    };
    idle(next);
  }

  const pool = [];

  function borrow(layer, width, css) {
    const c = pool.pop() || document.createElement('canvas');
    if (c.width !== width) { c.width = width; c.height = width; }
    c.className = 'cb-fx';
    Object.assign(c.style, css);
    layer.append(c);
    return c;
  }

  function giveBack(c) {
    c.getContext('2d').setTransform(1, 0, 0, 1, 0, 0);
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    c.remove();
    if (pool.length < 3) pool.push(c);
  }

  function capture(o) {
    const { attackerEl, victimEl, size } = o;
    const layer = o.layer.getContext ? o.layer.parentNode : o.layer;
    const from = cells(o.from, size);
    const to = cells(o.to, size);
    const spot = o.at ? cells(o.at, size) : to;
    const drop = o.drop ? cells(o.drop, size) : null;
    let canvas = null;
    let told = false;
    const tell = () => { if (!told) { told = true; if (o.onTaken) o.onTaken(); } };
    const finish = () => {
      settle(attackerEl, to);
      victimEl.remove();
      if (canvas) giveBack(canvas);
      tell();
    };
    lift(attackerEl, 30);
    lift(victimEl, 20);

    if (reduced()) {
      return run(DUR.reduced, (t) => {
        crossfade(attackerEl, from, to, drop ? DUR.reduced : t, size);
        victimEl.style.opacity = 1 - span(t, 0, FADE_OUT);
        if (t >= FADE_OUT) tell();
      }, finish);
    }

    const path = pathOf(o.attacker, from, to, true);
    const kind = BREAKUPS[window.ChessModel.breakupFor(o.attacker)];
    const px = pixelsFor(size);
    const width = Math.round(px * WIDE);
    canvas = borrow(layer, width, {
      width: `${size * WIDE}px`,
      height: `${size * WIDE}px`,
      left: `${(spot.x + 0.5 - WIDE / 2) * size}px`,
      top: `${(spot.y + 0.5 - WIDE / 2) * size}px`
    });
    const c = canvas.getContext('2d');
    const paint = kind.make(sprite(o.victim, px, victimEl.querySelector('.cp') || victimEl), { x: path.ux, y: path.uy });
    const begin = path.contact;
    const press = (ms) => {
      const s = path.at(begin + ms);
      return clamp(1 - ((spot.x - s.x) * path.ux + (spot.y - s.y) * path.uy) / 0.62);
    };
    const start = drop ? Math.max(0, begin - 30) : 0;
    const mover = drop
      ? (t) => { const q = ease.out(span(t, start, start + DROP)); return { x: lerp(drop.x, to.x, q), y: lerp(drop.y, to.y, q), h: lerp(drop.h, 0, q) }; }
      : path.at;
    const end = Math.max(drop ? start + DROP : path.dur, begin + kind.dur);
    let broken = false;

    return run(end - start, (raw) => {
      const t = raw + start;
      const u = (t - begin) / kind.dur;
      put(attackerEl, mover(t), size);
      if (u <= 0) return;
      if (!broken) { broken = true; victimEl.style.visibility = 'hidden'; }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, width, width);
      if (u < 1) {
        c.setTransform(px, 0, 0, px, width / 2, width / 2);
        paint(c, u, press);
        c.globalAlpha = 1;
      }
      if (u >= 0.68) tell();
    }, finish);
  }

  if (document) document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAll(); });

  window.ChessFx = { DUR, durationOf, setSlow, reduced, glide, capture, cancelAll, pathOf, home, put, warm };
})();
