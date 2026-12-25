(() => {
  'use strict';
  const { lerp, random } = window.SudokuFx;
  const WIDE = 1.6;
  const GRAIN = 0.049;
  const stash = new Map();
  const once = (key, make) => {
    if (!stash.has(key)) stash.set(key, make());
    return stash.get(key);
  };
  const token = (name, el = document.documentElement) => getComputedStyle(el).getPropertyValue(name).trim();

  function sheet(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  const flare = (name, soft) => once(`flare ${name} ${!!soft}`, () => {
    const c = sheet(144);
    const g = c.getContext('2d');
    const color = token(name);
    const box = new Path2D('M39 27H105Q117 27 117 39V105Q117 117 105 117H39Q27 117 27 105V39Q27 27 39 27Z');
    g.fillStyle = color;
    g.strokeStyle = color;
    g.lineJoin = 'round';
    const halo = (width, blur, alpha) => {
      g.save();
      g.globalAlpha = alpha;
      g.lineWidth = width;
      g.shadowColor = color;
      g.shadowBlur = blur;
      g.shadowOffsetX = 400;
      g.translate(-400, 0);
      g.stroke(box);
      g.restore();
    };
    halo(12, 24, soft ? 0.5 : 0.75);
    if (!soft) halo(5, 8, 0.6);
    g.globalAlpha = soft ? 0.17 : 0.13;
    g.fill(box);
    g.lineWidth = soft ? 2 : 3;
    g.globalAlpha = soft ? 0.36 : 0.95;
    g.stroke(box);
    if (soft) return c;
    g.globalAlpha = 0.35;
    g.strokeStyle = token('--term-fg-strong');
    g.stroke(box);
    return c;
  });

  const glow = (name) => once(`glow ${name}`, () => {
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

  const face = (host) => once('face', () => ({ font: token('--digit-font', host), weight: token('--digit-weight', host), size: Number(token('--digit-size', host)), glow: Number(token('--digit-glow', host)) }));
  const ink = (host, kind) => once(`ink ${kind}`, () => token(`--ink-${kind}`, host));

  function write(g, host, d, px, color, lit) {
    const t = face(host);
    const mid = px * WIDE / 2;
    g.font = `${t.weight} ${t.size * px}px ${t.font}`;
    g.textAlign = 'center';
    g.fillStyle = color;
    const m = g.measureText(String(d));
    const y = mid + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
    g.fillText(String(d), mid, y);
    if (!lit) return;
    g.shadowColor = color;
    g.shadowBlur = px * t.glow;
    g.fillText(String(d), mid, y);
  }

  const specks = (host, d) => once(`digit specks ${d}`, () => {
    const px = 100;
    const c = sheet(px * WIDE);
    const g = c.getContext('2d', { willReadFrequently: true });
    write(g, host, d, px, '#fff', false);
    const { data } = g.getImageData(0, 0, c.width, c.height);
    const rnd = random(d * 97 + 5);
    const list = [];
    for (let py = 0.2; py < 0.8; py += GRAIN) for (let x0 = 0.2; x0 < 0.8; x0 += GRAIN) {
      let hit = 0;
      for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) {
        const sx = Math.floor((x0 + GRAIN * (k + 0.5) / 3 + (WIDE - 1) / 2) * px);
        const sy = Math.floor((py + GRAIN * (j + 0.5) / 3 + (WIDE - 1) / 2) * px);
        if (data[(sy * c.width + sx) * 4 + 3] > 120) hit++;
      }
      if (hit < 4) continue;
      const x = x0 + GRAIN / 2 - 0.5;
      const y = py + GRAIN / 2 - 0.5;
      const a = Math.atan2(y, x) + (rnd() - 0.5) * 1.1;
      list.push({ x, y, w: GRAIN, a, go: lerp(0.12, 0.62, rnd()) * (0.6 + Math.hypot(x, y) * 1.6), wait: rnd(), keep: lerp(0.5, 1, rnd()), pale: rnd() < 0.2 });
    }
    return list;
  });

  const shot = (host, d, kind, px) => once(`digit ${d} ${kind} ${px}`, () => {
    const image = sheet(Math.round(px * WIDE));
    write(image.getContext('2d'), host, d, px, ink(host, kind), true);
    return { image, color: ink(host, kind), parts: specks(host, d) };
  });

  function stamp(pen, s, x, y, alpha) {
    if (alpha <= 0) return;
    pen.globalAlpha = alpha;
    pen.drawImage(s.image, x - WIDE / 2, y - WIDE / 2, WIDE, WIDE);
  }

  function dust(pen, s, p, where) {
    for (const f of s.parts) {
      const o = where(f);
      if (o.a <= 0) continue;
      const w = f.w * o.w * 0.94;
      pen.globalAlpha = o.a;
      pen.fillStyle = f.pale ? '#ffffff' : s.color;
      pen.fillRect(p.x + o.x - w / 2, p.y + o.y - w / 2, w, w);
    }
  }

  function lines(s, dpr) {
    const thick = Math.max(1, Math.round(1.4 * dpr));
    const thin = Math.max(1, Math.round(0.7 * dpr));
    const w = s * 9;
    const mid = (k, n) => k * s + (n % 2 ? 0.5 / dpr : 0);
    let hair = '';
    let bold = '';
    for (let k = 1; k < 9; k++) {
      const at = mid(k, k % 3 ? thin : thick);
      const d = `M${at} 0V${w}M0 ${at}H${w}`;
      if (k % 3) hair += d;
      else bold += d;
    }
    const t = thick / dpr;
    return `<path class="hair" stroke-width="${thin / dpr}" d="${hair}"/><path class="bold" stroke-width="${t}" d="${bold}"/><rect class="bold" stroke-width="${t}" x="${-t / 2}" y="${-t / 2}" width="${w + t}" height="${w + t}" rx="${s * 0.16 + t / 2}"/>`;
  }

  const ready = (document.fonts ? document.fonts.load('600 40px "JetBrains Mono"', '5') : Promise.resolve()).catch(() => {}).then(() => {
    for (const key of [...stash.keys()]) if (key.startsWith('digit')) stash.delete(key);
  });

  window.SudokuArt = { flare, glow, shot, stamp, dust, lines, token, ready };
})();
