(() => {
  'use strict';
  const SIDES = [[74, 222, 128], [244, 114, 182], [34, 211, 238], [251, 191, 36], [167, 139, 250], [255, 149, 0]];
  const GROUND = [13, 15, 18];
  const INK = { calm: [248, 250, 252], lit: [10, 10, 10] };
  const FONT = "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace";
  const LEAST = 9;
  const WIDEST = 8.4;
  const TURN = Math.PI / 180;
  const BLEED = 1.25;

  const mix = (hue, amount) => SIDES[hue].map((v, i) => Math.round(GROUND[i] + (v - GROUND[i]) * amount));
  const shade = (hue, depth, lit) => (lit ? mix(hue, 0.82 + 0.18 * depth) : mix(hue, 0.2 + 0.22 * depth));
  const css = (c, a = 1) => (a === 1 ? `rgb(${c.join()})` : `rgba(${c.join()},${a})`);

  const slices = (n) => Array.from({ length: n }, (_, i) => ({ from: i * 360 / n, to: (i + 1) * 360 / n }));
  const lines = (n) => (n > 1 ? n : 0);
  const pad = (R) => R * 0.085;
  const hub = (R) => Math.max(26, R * 0.17);
  const wide = (n) => (n > 2 ? 1.05 * n / (2 * Math.PI) : 0);

  function letter(n, R, em) {
    const most = Math.min(Math.max(22, R * 0.1), 0.7 * 2 * Math.PI * R / n);
    if (most < LEAST) return 0;
    const w = Math.max(1, Math.min(WIDEST, em * 1.04));
    const out = R - pad(R);
    const best = Math.min((out - hub(R) - 6) / w, out / (w + wide(n)));
    return Math.max(LEAST, Math.min(most, best));
  }
  const room = (n, R, f) => R - pad(R) - Math.max(hub(R) + 6, wide(n) * f);

  function cut(measure, text, width) {
    if (measure(text) <= width) return text;
    const signs = [...text];
    let lo = 0;
    let hi = signs.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (measure(`${signs.slice(0, mid).join('')}…`) <= width) lo = mid;
      else hi = mid - 1;
    }
    return lo ? `${signs.slice(0, lo).join('').trimEnd()}…` : '';
  }

  const ready = new WeakMap();
  function open(canvas, size, scale) {
    const px = Math.round(size * scale);
    if (canvas.width !== px || canvas.height !== px) { canvas.width = px; canvas.height = px; }
    let pen = ready.get(canvas);
    if (!pen) { pen = canvas.getContext('2d'); ready.set(canvas, pen); }
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, px, px);
    pen.setTransform(scale, 0, 0, scale, px / 2, px / 2);
    return pen;
  }
  function wedge(pen, R, from, to) {
    pen.beginPath();
    if (to - from >= 359.999) { pen.arc(0, 0, R, 0, 2 * Math.PI); return; }
    pen.moveTo(0, 0);
    pen.arc(0, 0, R, (from - 90) * TURN, (to - 90) * TURN);
    pen.closePath();
  }
  function fill(pen, R, hue, lit) {
    const g = pen.createRadialGradient(0, 0, R * 0.12, 0, 0, R);
    g.addColorStop(0, css(shade(hue, 0, lit)));
    g.addColorStop(1, css(shade(hue, 1, lit)));
    return g;
  }
  const style = (px) => `600 ${px}px ${FONT}`;
  let gauge = null;
  function widest(names) {
    if (!gauge) gauge = document.createElement('canvas').getContext('2d');
    gauge.font = style(100);
    let most = 0;
    for (const name of names) {
      most = Math.max(most, gauge.measureText(name).width / 100);
      if (most >= WIDEST) return WIDEST;
    }
    return most;
  }
  function word(pen, R, s, text, f) {
    if (!text) return;
    pen.save();
    pen.rotate(((s.from + s.to) / 2 - 90) * TURN);
    pen.fillText(text, R - pad(R), f * 0.35);
    pen.restore();
  }
  function letters(pen, f, ink) {
    pen.font = style(f);
    pen.textAlign = 'right';
    pen.textBaseline = 'alphabetic';
    pen.fillStyle = css(ink);
  }

  function sheet({ f, texts }, width, scale) {
    const canvas = document.createElement('canvas');
    const w = Math.ceil((width + 2) * scale);
    const h = Math.ceil(f * 1.5 * scale);
    canvas.width = w;
    canvas.height = h * texts.length;
    const pen = canvas.getContext('2d');
    letters(pen, f * scale, INK.calm);
    texts.forEach((text, i) => pen.fillText(text, w - scale, h * (i + 0.5) + f * scale * 0.35));
    return { canvas, w, h };
  }
  function stamp(pen, R, s, { canvas, w, h }, i, scale) {
    pen.save();
    pen.rotate(((s.from + s.to) / 2 - 90) * TURN);
    pen.drawImage(canvas, 0, h * i, w, h, R - pad(R) + 1 - w / scale, -h / scale / 2, w / scale, h / scale);
    pen.restore();
  }

  function base(canvas, { size, scale, parts, names, hues, set }) {
    const pen = open(canvas, size, scale);
    const R = size / 2 - 1;
    const n = parts.length;
    if (!n) {
      wedge(pen, R, 0, 360);
      pen.fillStyle = css(GROUND);
      pen.fill();
      return { f: 0, texts: [], short: 0 };
    }
    const fills = SIDES.map((_, h) => fill(pen, R, h, false));
    const thin = 0.4 / R / TURN;
    parts.forEach((s, i) => {
      if (s.to - s.from < 1e-6) return;
      wedge(pen, R, s.from, n > 1 ? s.to + thin : s.to);
      pen.fillStyle = fills[hues[i]];
      pen.fill();
    });
    pen.lineWidth = Math.max(2, R * 0.016);
    parts.forEach((s, i) => {
      if (s.to - s.from < 1e-6) return;
      pen.beginPath();
      pen.arc(0, 0, R - pen.lineWidth / 2, (s.from - 90) * TURN, (s.to - 90) * TURN);
      pen.strokeStyle = css(SIDES[hues[i]]);
      pen.stroke();
    });
    if (lines(n)) {
      pen.lineWidth = Math.min(1.5, 2 * Math.PI * R / n * 0.22);
      pen.strokeStyle = css(GROUND);
      pen.beginPath();
      parts.forEach((s) => {
        const a = (s.from - 90) * TURN;
        pen.moveTo(0, 0);
        pen.lineTo(R * Math.cos(a), R * Math.sin(a));
      });
      pen.stroke();
    }
    const f = set ? set.f : letter(n, R, widest(names));
    if (!f) return { f, texts: [], short: 0 };
    if (set) {
      const print = set.print || sheet(set, room(n, R, f), scale);
      parts.forEach((s, i) => stamp(pen, R, s, print, i, scale));
      return { ...set, print };
    }
    letters(pen, f, INK.calm);
    const measure = (t) => pen.measureText(t).width;
    const width = room(n, R, f);
    const texts = names.map((name) => cut(measure, name, width));
    parts.forEach((s, i) => word(pen, R, s, texts[i], f));
    return { f, texts, short: texts.filter((t, i) => t !== names[i]).length };
  }

  function lit(canvas, { size, scale, part, name, hue, count, em }) {
    const pen = open(canvas, size * BLEED, scale);
    const R = size / 2 - 1;
    if (count > 1) {
      wedge(pen, R, part.to, part.from + 360);
      pen.fillStyle = 'rgba(9,10,12,0.62)';
      pen.fill();
    }
    wedge(pen, R, part.from, part.to);
    pen.fillStyle = fill(pen, R, hue, true);
    pen.fill();
    const f = letter(count, R, em);
    if (!f) return;
    letters(pen, f, INK.lit);
    word(pen, R, part, cut((t) => pen.measureText(t).width, name, room(count, R, f)), f);
  }

  function squares(s, R) {
    let seed = 7;
    const next = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const inner = hub(R);
    const area = Math.PI * (R * R - inner * inner) * (s.to - s.from) / 360;
    const k = Math.max(R / 26, Math.sqrt(area / 340));
    const out = [];
    for (let r = inner + k / 2; r < R; r += k) {
      const arc = (s.to - s.from) * TURN * r;
      const n = Math.max(1, Math.round(arc / k));
      for (let j = 0; j < n; j++) {
        const a = (s.from + (s.to - s.from) * (j + 0.5) / n) * TURN;
        const push = 0.05 + next() * 0.16;
        const side = (next() - 0.5) * 0.14;
        out.push({
          x: Math.sin(a) * r, y: -Math.cos(a) * r, w: Math.min(k, Math.max(1.5, arc / n)) * 0.86,
          dx: (Math.sin(a) * push + Math.cos(a) * side) * R, dy: (-Math.cos(a) * push + Math.sin(a) * side) * R,
          late: 0.32 * (1 - (r - inner) / (R - inner)) + next() * 0.14, deep: next()
        });
      }
    }
    return out;
  }
  function dust(canvas, { size, scale, parts, hue, p, turn, veil }) {
    const pen = open(canvas, size * BLEED, scale);
    if (veil && p < 0.5) {
      wedge(pen, size / 2 - 1, 0, 360);
      pen.fillStyle = css([9, 10, 12], 0.62 * (1 - p * 2));
      pen.fill();
    }
    const spin = turn * TURN;
    const c = Math.cos(spin);
    const n = Math.sin(spin);
    for (const q of parts) {
      const t = Math.min(1, Math.max(0, (p - q.late) / 0.54));
      if (t >= 1) continue;
      const go = 1 - (1 - t) ** 2;
      const w = q.w * (1 - 0.45 * t);
      pen.globalAlpha = 1 - t * t;
      pen.fillStyle = css(shade(hue, q.deep, true));
      pen.save();
      pen.translate(q.x + q.dx * go, q.y + q.dy * go);
      pen.transform(c, -n, n, c, 0, 0);
      pen.fillRect(-w / 2, -w / 2, w, w);
      pen.restore();
    }
    pen.globalAlpha = 1;
  }
  const wipe = (canvas) => { const pen = ready.get(canvas); if (pen) { pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, canvas.width, canvas.height); } };

  window.WheelArt = { SIDES, INK, FONT, shade, slices, lines, pad, hub, letter, room, cut, widest, base, lit, squares, dust, wipe };
})();
