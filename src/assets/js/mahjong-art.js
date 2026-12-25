(() => {
  'use strict';
  const { FACES } = window.MahjongModel;
  const { clamp, lerp } = window.MahjongFx;
  const n = (v) => Number(v.toFixed(2));

  const oval = (x, y, rx, ry = rx) => `M${n(x - rx)} ${n(y)}A${n(rx)} ${n(ry)} 0 1 1 ${n(x + rx)} ${n(y)}A${n(rx)} ${n(ry)} 0 1 1 ${n(x - rx)} ${n(y)}Z`;
  const turn = (x, y, a, r) => [x + Math.cos(a) * r, y + Math.sin(a) * r];

  function leaf(x1, y1, x2, y2, w) {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const d = Math.hypot(x2 - x1, y2 - y1);
    const px = -(y2 - y1) / d * w * 2;
    const py = (x2 - x1) / d * w * 2;
    return `M${n(x1)} ${n(y1)}Q${n(mx + px)} ${n(my + py)} ${n(x2)} ${n(y2)}Q${n(mx - px)} ${n(my - py)} ${n(x1)} ${n(y1)}Z`;
  }

  function blossom(x, y, r, petals = 5) {
    const step = Math.PI * 2 / petals;
    const inner = r * 0.62;
    const lobe = r * 0.5;
    let d = '';
    for (let i = 0; i <= petals; i++) {
      const [px, py] = turn(x, y, -Math.PI / 2 + (i - 0.5) * step, inner);
      d += i ? `A${n(lobe)} ${n(lobe)} 0 1 1 ${n(px)} ${n(py)}` : `M${n(px)} ${n(py)}`;
    }
    return `${d}Z`;
  }

  function stick(x, y, h, w, a = 0) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const at = (u, v) => `${n(x + u * c - v * s)} ${n(y + u * s + v * c)}`;
    const half = w / 2;
    const wall = half * 0.68;
    const part = (t, b) => `M${at(-half, t)}Q${at(-half, t + 2)} ${at(-wall, t + 2.6)}L${at(-wall, b - 2.6)}Q${at(-half, b - 2)} ${at(-half, b)}L${at(half, b)}Q${at(half, b - 2)} ${at(wall, b - 2.6)}L${at(wall, t + 2.6)}Q${at(half, t + 2)} ${at(half, t)}Z`;
    return part(-h / 2, 0) + part(0, h / 2);
  }

  function fit(d, x, y, w, h) {
    const X = (v) => n(x + Number(v) * w / 100);
    const Y = (v) => n(y + Number(v) * h / 100);
    return d.replace(/([MLCQHVZ])([^MLCQHVZ]*)/g, (all, cmd, rest) => {
      const v = rest.trim().split(/[\s,]+/).filter(Boolean);
      if (cmd === 'H') return `H${X(v[0])}`;
      if (cmd === 'V') return `V${Y(v[0])}`;
      return cmd + v.map((q, i) => (i % 2 ? Y(q) : X(q))).join(' ');
    });
  }

  const HAN = {
    1: 'M8 52H92',
    2: 'M22 26H78M8 78H92',
    3: 'M17 14H83M24 49H76M8 86H92',
    4: 'M13 18H87V84H13ZM41 18C41 42 36 54 24 62M61 18V48Q61 60 73 60H87',
    5: 'M16 12H84M48 12L35 86M22 46H73V86M6 86H94',
    6: 'M47 4L54 21M8 36H92M37 53C33 70 25 82 11 93M62 53C69 66 78 79 90 93',
    7: 'M8 47L92 33M45 8V74Q45 88 59 88H79Q91 88 91 73',
    8: 'M37 16C36 48 27 72 7 90M57 10C61 48 73 74 94 90',
    9: 'M37 6C37 52 29 76 8 93M11 34H66V76Q66 90 79 90Q92 90 92 73',
    wan: 'M8 13H92M42 13C42 52 33 76 9 93M39 43H79C79 66 76 80 71 88Q67 93 53 88',
    east: 'M12 19H88M23 35H77V63H23ZM23 49H77M50 4V96M47 63C39 76 26 87 8 92M53 63C61 76 74 87 92 92',
    south: 'M11 19H89M50 4V36M17 96V36H83V85Q83 94 71 93M37 47L42 58M63 47L58 58M30 61H70M28 76H72M50 61V93',
    west: 'M8 13H92M14 34H86V91H14ZM40 13V34C40 52 35 62 25 70M60 13V56Q60 67 71 67H86',
    north: 'M37 7V93M9 34H37M7 78L37 66M61 7V77Q61 90 73 90H82Q93 90 93 74M90 27C82 36 73 43 61 48',
    mid: 'M12 28H88V64H12ZM50 3V97',
    fa: 'M12 9H42C36 27 24 40 6 48M20 24L31 33M55 5C61 25 75 39 95 47M78 7L66 20M91 21L77 32M13 55H41V68H15V80H43C43 91 39 96 28 94M57 54C57 65 55 70 48 74M57 54H78V66H93M54 78H87C79 90 67 96 49 98M59 80C67 90 78 96 95 98'
  };

  const SPOTS = {
    2: [[30, 22, 10.5], [30, 58, 10.5]],
    3: [[15, 17, 8.4], [30, 40, 8.4], [45, 63, 8.4]],
    4: [[17, 21, 9.2], [43, 21, 9.2], [17, 59, 9.2], [43, 59, 9.2]],
    5: [[15, 18, 8], [45, 18, 8], [30, 40, 8], [15, 62, 8], [45, 62, 8]],
    6: [[18, 15, 8], [42, 15, 8], [18, 42, 8], [42, 42, 8], [18, 64, 8], [42, 64, 8]],
    7: [[13, 12, 6.2], [30, 18, 6.2], [47, 24, 6.2], [18, 46, 7.4], [42, 46, 7.4], [18, 67, 7.4], [42, 67, 7.4]],
    8: [[19, 12, 7], [41, 12, 7], [19, 30.7, 7], [41, 30.7, 7], [19, 49.3, 7], [41, 49.3, 7], [19, 68, 7], [41, 68, 7]],
    9: [[12.5, 14, 6.6], [30, 14, 6.6], [47.5, 14, 6.6], [12.5, 40, 6.6], [30, 40, 6.6], [47.5, 40, 6.6], [12.5, 66, 6.6], [30, 66, 6.6], [47.5, 66, 6.6]]
  };
  const CANES = {
    2: [[30, 22, 29, 9], [30, 58, 29, 9]],
    3: [[30, 22, 29, 9], [18, 58, 29, 9], [42, 58, 29, 9]],
    4: [[18, 22, 29, 9], [42, 22, 29, 9], [18, 58, 29, 9], [42, 58, 29, 9]],
    5: [[13, 22, 29, 8.4], [47, 22, 29, 8.4], [30, 40, 29, 8.4], [13, 58, 29, 8.4], [47, 58, 29, 8.4]],
    6: [[13, 22, 29, 8.4], [30, 22, 29, 8.4], [47, 22, 29, 8.4], [13, 58, 29, 8.4], [30, 58, 29, 8.4], [47, 58, 29, 8.4]],
    7: [[30, 15.5, 20.5, 7.6], [13, 40, 20.5, 7.6], [30, 40, 20.5, 7.6], [47, 40, 20.5, 7.6], [13, 64.5, 20.5, 7.6], [30, 64.5, 20.5, 7.6], [47, 64.5, 20.5, 7.6]],
    8: [[9.5, 22, 28, 7.2], [50.5, 22, 28, 7.2], [23, 22, 29, 7.2, 0.42], [37, 22, 29, 7.2, -0.42], [9.5, 58, 28, 7.2], [50.5, 58, 28, 7.2], [23, 58, 29, 7.2, -0.42], [37, 58, 29, 7.2, 0.42]],
    9: [[13, 15.5, 20.5, 7.6], [30, 15.5, 20.5, 7.6], [47, 15.5, 20.5, 7.6], [13, 40, 20.5, 7.6], [30, 40, 20.5, 7.6], [47, 40, 20.5, 7.6], [13, 64.5, 20.5, 7.6], [30, 64.5, 20.5, 7.6], [47, 64.5, 20.5, 7.6]]
  };

  const ART = {};
  for (let k = 2; k <= 9; k++) {
    ART[`dot${k}`] = { tint: 'cyan', parts: [{ d: SPOTS[k].map((s) => oval(...s)).join(''), body: true }, { d: SPOTS[k].map(([x, y, r]) => oval(x, y, r * 0.24)).join(''), solid: true, w: 1 }] };
    ART[`bam${k}`] = { tint: 'green', parts: [{ d: CANES[k].map((s) => stick(...s)).join(''), body: true, w: k > 5 ? 1.9 : 2.2 }] };
  }
  const petals = Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; const [x, y] = turn(30, 40, a, 8); const [u, v] = turn(30, 40, a, 16.6); return leaf(x, y, u, v, 2.7); }).join('');
  ART.dot1 = { tint: 'cyan', parts: [{ d: oval(30, 40, 22.5), w: 2.6, body: true }, { d: petals, w: 1.7 }, { d: oval(30, 40, 3.4), solid: true, w: 1.6 }] };
  ART.bam1 = {
    tint: 'green',
    parts: [
      { d: 'M14.8 21C16 13.8 25.6 11.8 30.2 17.6C34 22.6 41.4 27.6 44 37C45.4 42.4 44.6 46.4 42.4 49.6C36.4 53 27.4 51.8 21.6 46C15.6 40 16.6 33 18.2 28.8C16.2 27.2 14.6 24.2 14.8 21Z', body: true, w: 2.2 },
      { d: 'M14.9 19.4L7.4 23.4L15.6 25.6M25 32C30.4 32.4 36 37 38.4 44.4C31.4 45 25.6 40.4 25 32ZM43.6 47C48.4 52.6 52 59.6 52.6 68M40 50.8C43.8 56.4 46 62.6 46.2 70M28 51.4V59.4M33 52V59.4M8 62.6H38M23 59.6V65.6', w: 2 },
      { d: oval(21.6, 20.6, 1.4), solid: true, w: 1 }
    ]
  };
  for (let k = 1; k <= 9; k++) {
    ART[`chr${k}`] = { tint: 'pink', parts: [{ d: fit(HAN[k], 13, k === 1 ? 7 : 8, 34, 28), ink: 'pale', w: 2.7 }, { d: fit(HAN.wan, 14, 43, 32, 29), w: 2.7 }] };
  }
  const wind = (d, box, x, y) => ({ tint: 'pale', parts: [{ d: fit(d, ...box), w: 2.7 }, { d: oval(x, y, 1.6), solid: true, ink: 'amber', w: 1.6 }] });
  ART.windE = wind(HAN.east, [8, 18, 39, 45], 53, 40);
  ART.windS = wind(HAN.south, [10, 13, 40, 50], 30, 73);
  ART.windW = wind(HAN.west, [13, 18, 39, 45], 7, 40);
  ART.windN = wind(HAN.north, [10, 17, 40, 50], 30, 8.5);
  ART.red = { tint: 'pink', parts: [{ d: fit(HAN.mid, 11, 13, 38, 54), w: 3.6 }] };
  ART.green = { tint: 'green', parts: [{ d: fit(HAN.fa, 8.5, 14, 43, 52), w: 2.4 }] };
  ART.white = { tint: 'ice', parts: [{ d: 'M13 12H47Q49 12 49 14V66Q49 68 47 68H13Q11 68 11 66V14Q11 12 13 12Z', w: 2.6 }, { d: 'M19 20H41V60H19Z', w: 1.8 }] };

  const [plumX, plumY] = [34, 29];
  const stamens = Array.from({ length: 5 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI * 0.4; const [x, y] = turn(plumX, plumY, a, 3.4); const [u, v] = turn(plumX, plumY, a, 6.4); return `M${n(x)} ${n(y)}L${n(u)} ${n(v)}`; }).join('');
  ART.plum = { tint: 'amber', parts: [{ d: blossom(plumX, plumY, 15), body: true, w: 2.3 }, { d: stamens, w: 1.8 }, { d: `M10 71C15 62 20 57 28 50C32 46.6 34 46 35 44M19 59C16 56 15 53 15 49${oval(15, 45, 3.8)}M30 48.4C38 52 43 56 46 64`, w: 2.2 }] };
  ART.orchid = { tint: 'amber', parts: [{ d: 'M29 71C27 54 19 43 7 43M29 71C31 55 41 46 53 51M29 71C25 60 19 56 10 58M29 71C33 62 39 60 47 64M29 71C30 54 31 44 32 34', w: 2.2 }, { d: leaf(32, 30, 32, 9, 4) + leaf(31, 31, 14, 22, 3.6) + leaf(33, 31, 50, 22, 3.6), body: true, w: 2 }, { d: oval(32, 32, 2.2), solid: true, w: 1.4 }] };
  const rays = Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; const [x, y] = turn(30, 29, a, 5.6); const [u, v] = turn(30, 29, a, 20.6); return leaf(x, y, u, v, 1.75); }).join('');
  ART.mum = { tint: 'amber', parts: [{ d: rays, body: true, w: 1.8 }, { d: oval(30, 29, 2.4), solid: true, w: 1.4 }, { d: `M30 52V72M30 66C22 66 17 62 15 56C23 56 28 60 30 66Z`, w: 2.1 }] };
  ART.leaf = { tint: 'amber', parts: [{ d: 'M43 8C40 26 38 50 39 73M35.4 31H45M34.6 52H44', w: 2.2 }, { d: leaf(39, 31, 12, 24, 3) + leaf(38.5, 31, 10, 40, 3.2) + leaf(38.5, 31.5, 22, 53, 3) + leaf(39, 53, 17, 64, 2.8) + leaf(41, 32, 53, 47, 2.6), body: true, w: 1.9 }] };

  const RING = { d: oval(30, 40, 24), w: 2.3, body: true };
  ART.spring = { tint: 'violet', parts: [RING, { d: `M30 55V37${leaf(30, 39, 15.5, 29, 3.4)}${leaf(30, 39, 44.5, 29, 3.4)}M22 55H38`, w: 2.2 }] };
  ART.summer = { tint: 'violet', parts: [RING, { d: oval(30, 40, 6.4) + Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; const [x, y] = turn(30, 40, a, 10.6); const [u, v] = turn(30, 40, a, 16); return `M${n(x)} ${n(y)}L${n(u)} ${n(v)}`; }).join(''), w: 2.4 }] };
  ART.autumn = { tint: 'violet', parts: [RING, { d: `${leaf(41, 25.5, 23, 49, 7.2)}M36.5 31.4L18.6 54.8M33.6 35.2L33.8 28.6M33.6 35.2L40.4 35.4M29.4 40.6L28.4 33.8M29.4 40.6L36.6 41.6M25.8 45.4L24.4 40M25.8 45.4L31.6 46.2`, w: 2 }] };
  ART.winter = { tint: 'violet', parts: [RING, { d: Array.from({ length: 6 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 3; const [u, v] = turn(30, 40, a, 17); const [m, k] = turn(30, 40, a, 9.4); const [p, q] = turn(30, 40, a - 0.34, 15); const [r, s] = turn(30, 40, a + 0.34, 15); return `M30 40L${n(u)} ${n(v)}M${n(p)} ${n(q)}L${n(m)} ${n(k)}L${n(r)} ${n(s)}`; }).join(''), w: 2 }] };

  const WINDS = ['windE', 'windS', 'windW', 'windN'];
  function markOf(key, letters) {
    if (/^(dot|bam|chr)/.test(key)) return key[3];
    return WINDS.includes(key) ? letters[WINDS.indexOf(key)] || '' : '';
  }

  const TINTS = {
    line: {
      cyan: { ink: '#63e4f7', glow: '#22d3ee' },
      green: { ink: '#7df0a6', glow: '#4ade80' },
      pink: { ink: '#fb8fc6', glow: '#f472b6' },
      pale: { ink: '#eef3f8', glow: '#8896a8' },
      ice: { ink: '#c5eef8', glow: '#67e8f9' },
      amber: { ink: '#fcd259', glow: '#fbbf24' },
      violet: { ink: '#beaafd', glow: '#a78bfa' }
    },
    ivory: {
      cyan: { ink: '#0b6e86', glow: '#22d3ee' },
      green: { ink: '#1a7a45', glow: '#4ade80' },
      pink: { ink: '#bd2468', glow: '#f472b6' },
      pale: { ink: '#1f2a37', glow: '#e2e8f0' },
      ice: { ink: '#3a6c8c', glow: '#67e8f9' },
      amber: { ink: '#a85708', glow: '#fbbf24' },
      violet: { ink: '#6a3fc2', glow: '#a78bfa' }
    }
  };
  const TINT_NAMES = Object.keys(TINTS.line);

  const LAYERS = {
    line: [
      { face: '#080d0f', edge: 'rgba(103, 232, 249, 0.2)', side: '#07181d', rim: 'rgba(103, 232, 249, 0.2)', ink: 0.72, shade: 0.5 },
      { face: '#122026', edge: 'rgba(103, 232, 249, 0.34)', side: '#0b262d', rim: 'rgba(103, 232, 249, 0.28)', ink: 0.86, shade: 1 },
      { face: '#1c313a', edge: 'rgba(103, 232, 249, 0.47)', side: '#0f323b', rim: 'rgba(103, 232, 249, 0.34)', ink: 0.95, shade: 1 },
      { face: '#27434e', edge: 'rgba(103, 232, 249, 0.6)', side: '#143e49', rim: 'rgba(103, 232, 249, 0.4)', ink: 1, shade: 1 },
      { face: '#325562', edge: 'rgba(103, 232, 249, 0.74)', side: '#194b57', rim: 'rgba(103, 232, 249, 0.46)', ink: 1, shade: 1 }
    ],
    ivory: [
      { face: '#99a3a8', edge: '#aeb8bc', side: '#103f37', mid: '#6d787e', ink: 1, shade: 0.45 },
      { face: '#aeb7bc', edge: '#c4ccd0', side: '#134d43', mid: '#808b90', ink: 1, shade: 0.72 },
      { face: '#c3cbcf', edge: '#d8dee1', side: '#175f52', mid: '#939ea3', ink: 1, shade: 0.72 },
      { face: '#d1d8db', edge: '#e5e9eb', side: '#1a695b', mid: '#a0abb0', ink: 1, shade: 0.72 },
      { face: '#dde3e5', edge: '#f0f3f4', side: '#1d7364', mid: '#adb7bb', ink: 1, shade: 0.72 }
    ]
  };

  const paths = {};
  const pathOf = (key, k) => { const id = `${key}/${k}`; return paths[id] || (paths[id] = new Path2D(ART[key].parts[k].d)); };

  function paintFace(c, key, look, detail = 1) {
    const art = ART[key];
    const tints = TINTS[look];
    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    art.parts.forEach((part, k) => {
      const tint = tints[part.ink || art.tint];
      const p = pathOf(key, k);
      const w = part.w || 2.4;
      if (look === 'line') {
        c.fillStyle = tint.glow;
        if (part.body) { c.globalAlpha = 0.1; c.fill(p); }
        c.strokeStyle = tint.glow;
        c.globalAlpha = 0.1 * detail;
        c.lineWidth = w + 6;
        c.stroke(p);
        c.globalAlpha = 0.24 * detail;
        c.lineWidth = w + 2.6;
        c.stroke(p);
        c.globalAlpha = 1;
        c.strokeStyle = tint.ink;
        c.lineWidth = w * lerp(1.22, 1, detail);
        if (part.solid) { c.fillStyle = tint.ink; c.fill(p); }
        c.stroke(p);
      } else {
        c.strokeStyle = tint.ink;
        c.fillStyle = tint.ink;
        c.globalAlpha = 1;
        if (part.solid) c.fill(p);
        else if (part.body) { c.globalAlpha = art.tint === 'green' ? 0.42 : 0.16; c.fill(p); c.globalAlpha = 1; }
        c.lineWidth = w * 1.24;
        c.stroke(p);
      }
    });
    c.restore();
  }

  function rounded(x, y, w, h, r) {
    const p = new Path2D();
    p.roundRect(x, y, w, h, r);
    return p;
  }

  const MARGIN = 0.2;
  const KEEP = 3;
  const CELLS = [...FACES, ...[0, 1, 2, 3, 4].map((z) => `body${z}`), 'shade', 'select', 'hint', 'amber', 'dim', 'over', 'cursor', ...TINT_NAMES.map((t) => `ghost-${t}`), ...TINT_NAMES.map((t) => `bloom-${t}`)];
  const kept = [];

  function measure(W, tall = 4 / 3) {
    return { W, H: Math.round(W * tall / 2) * 2, T: Math.max(2, Math.round(W * 0.11)), M: Math.ceil(W * MARGIN) };
  }

  function placeOf(size, mark, letter) {
    const high = 60 * size.H / size.W;
    if (!mark) return { x: 0, y: (high - 80) / 2, k: 1 };
    const base = 4 + letter * 0.73;
    const k = Math.min(1, (high - 5 - base) / 72.5);
    return { x: 30 * (1 - k), y: high - 3.5 - 76.5 * k, k, base };
  }

  function atlas(look, W, { tall, marks = null, letter = 15 } = {}) {
    const size = measure(W, tall);
    const { H, T, M } = size;
    const id = [look, W, H, marks === null ? '-' : `${letter}${marks}`, ready ? 1 : 0].join('/');
    const at = kept.findIndex((a) => a.id === id);
    if (at >= 0) {
      const [found] = kept.splice(at, 1);
      kept.unshift(found);
      return found;
    }
    const cw = W + T + M * 2;
    const ch = H + T + M * 2;
    const across = Math.ceil(Math.sqrt(CELLS.length * ch / cw));
    const canvas = document.createElement('canvas');
    canvas.width = across * cw;
    canvas.height = Math.ceil(CELLS.length / across) * ch;
    const c = canvas.getContext('2d');
    const pos = {};
    const place = {};
    const detail = clamp((W - 40) / 50, 0.35, 1);
    const r = W * 0.1;
    const hair = Math.max(1, W / 46);

    CELLS.forEach((key, i) => {
      const x = (i % across) * cw;
      const y = Math.floor(i / across) * ch;
      pos[key] = { x, y };
      c.save();
      c.beginPath();
      c.rect(x, y, cw, ch);
      c.clip();
      c.translate(x + M, y + M);
      if (ART[key]) {
        const mark = marks === null ? '' : markOf(key, marks);
        const p = place[key] = placeOf(size, mark, letter);
        c.scale(W / 60, W / 60);
        c.save();
        c.translate(p.x, p.y);
        c.scale(p.k, p.k);
        paintFace(c, key, look, detail);
        c.restore();
        if (mark) {
          c.font = `700 ${letter}px "JetBrains Mono", monospace`;
          c.textBaseline = 'alphabetic';
          c.fillStyle = look === 'line' ? '#dbe4ee' : '#334155';
          c.fillText(mark, 4.5, p.base);
        }
      } else if (key.startsWith('body')) body(c, look, Number(key[4]), { W, H, T, r, hair });
      else if (key.startsWith('ghost-')) {
        const tint = TINTS.line[key.slice(6)];
        const p = rounded(hair, hair, W - hair * 2, H - hair * 2, r);
        c.strokeStyle = tint.glow;
        for (const [w, a] of [[7, 0.09], [3.6, 0.2]]) { c.globalAlpha = a; c.lineWidth = hair * w; c.stroke(p); }
        c.globalAlpha = 1;
        c.lineWidth = hair * 1.2;
        c.strokeStyle = tint.ink;
        c.stroke(p);
      } else if (key.startsWith('bloom-')) {
        const R = Math.min(cw, ch) / 2;
        const g = c.createRadialGradient(cw / 2 - M, ch / 2 - M, 0, cw / 2 - M, ch / 2 - M, R);
        const tint = TINTS.line[key.slice(6)].glow;
        const [cr, cg, cb] = [1, 3, 5].map((k) => parseInt(tint.slice(k, k + 2), 16));
        [[0, 0.9], [0.3, 0.46], [0.65, 0.12], [1, 0]].forEach(([s, a]) => g.addColorStop(s, `rgba(${cr}, ${cg}, ${cb}, ${a})`));
        c.fillStyle = g;
        c.fillRect(-M, -M, cw, ch);
      } else if (key === 'shade') {
        c.shadowColor = '#000';
        c.shadowBlur = T * 1.9;
        c.shadowOffsetX = T * 0.7;
        c.shadowOffsetY = T;
        c.fillStyle = '#000';
        c.fill(rounded(T * 0.4, T * 0.4, W, H, r));
      } else if (key === 'dim') {
        c.fillStyle = look === 'line' ? 'rgba(6, 8, 9, 0.62)' : 'rgba(14, 20, 24, 0.5)';
        c.fill(rounded(0, 0, W, H, r));
      } else edge(c, look, key, { W, H, r, hair });
      c.restore();
    });
    const made = { id, look, canvas, pos, place, W, H, T, M, cw, ch };
    kept.unshift(made);
    kept.length = Math.min(kept.length, KEEP);
    return made;
  }

  function body(c, look, z, { W, H, T, r, hair }) {
    const l = LAYERS[look][z];
    const hull = new Path2D();
    for (let k = 0; k <= T; k++) hull.roundRect(k, k, W, H, r);
    c.fillStyle = l.side;
    c.fill(hull);
    if (look === 'line') {
      c.strokeStyle = l.rim;
      c.lineWidth = hair;
      c.stroke(rounded(T - hair / 2, T - hair / 2, W, H, r));
      c.fillStyle = l.side;
      c.fill(rounded(0, 0, W, H, r));
      c.fillStyle = l.face;
      c.fill(rounded(0, 0, W - hair * 0.5, H - hair * 0.5, r));
      c.strokeStyle = l.edge;
      c.stroke(rounded(hair / 2, hair / 2, W - hair * 1.5, H - hair * 1.5, r - hair / 2));
    } else {
      const m = Math.max(1, Math.round(T * 0.52));
      const top = new Path2D();
      for (let k = 0; k <= m; k++) top.roundRect(k, k, W - 0.5, H - 0.5, r);
      c.fillStyle = l.mid;
      c.fill(top);
      c.fillStyle = l.edge;
      c.fill(rounded(0, 0, W - hair * 0.7, H - hair * 0.7, r));
      c.fillStyle = l.face;
      c.fill(rounded(hair, hair, W - hair * 1.9, H - hair * 1.9, r - hair * 0.6));
    }
  }

  const EDGES = { select: ['#67e8f9', '#22d3ee', 0.13], hint: ['#8ff7d5', '#6ef3c5', 0.13], amber: ['#fcd259', '#fbbf24', 0.1], over: ['rgba(255, 255, 255, 0.55)', 'rgba(255, 255, 255, 0)', 0.04], cursor: ['#22d3ee', 'rgba(34, 211, 238, 0)', 0] };
  function edge(c, look, key, { W, H, r, hair }) {
    const [ink, glow, wash] = EDGES[key];
    const out = key === 'cursor' ? -hair * 2.5 : hair * 0.4;
    const p = rounded(out, out, W - out * 2, H - out * 2, r - Math.min(0, out));
    c.fillStyle = glow;
    c.globalAlpha = look === 'line' ? wash : wash * 1.5;
    c.fill(p);
    c.strokeStyle = glow;
    if (key !== 'cursor' && key !== 'over') for (const [w, a] of [[9, 0.1], [4.6, 0.24]]) { c.globalAlpha = look === 'line' ? a : a * 1.6; c.lineWidth = hair * w; c.stroke(p); }
    c.globalAlpha = 1;
    c.lineWidth = hair * (key === 'over' ? 1 : look === 'line' && key !== 'cursor' ? 1.5 : 2.4);
    c.strokeStyle = look === 'ivory' && key !== 'over' ? { select: '#0891b2', hint: '#0c9a72', amber: '#d98806', cursor: '#22d3ee' }[key] : ink;
    c.stroke(p);
  }

  const GRID = { cols: 9, rows: 12 };
  const lit = new Map();
  function cells(key, sheet) {
    const { x: px, y: py, k: scale } = sheet.place[key];
    const id = [key, sheet.H / sheet.W, scale].map((v) => (typeof v === 'number' ? v.toFixed(2) : v)).join('/');
    if (lit.has(id)) return lit.get(id);
    const k = 5;
    const c = document.createElement('canvas');
    c.width = GRID.cols * k;
    c.height = GRID.rows * k;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.scale(c.width / 60, c.height / (60 * sheet.H / sheet.W));
    g.translate(px, py);
    g.scale(scale, scale);
    paintFace(g, key, 'line', 0.35);
    const { data } = g.getImageData(0, 0, c.width, c.height);
    const out = [];
    for (let y = 0; y < GRID.rows; y++) {
      for (let x = 0; x < GRID.cols; x++) {
        let sum = 0;
        let red = 0;
        let green = 0;
        let blue = 0;
        for (let j = 0; j < k; j++) {
          for (let i = 0; i < k; i++) {
            const p = ((y * k + j) * c.width + x * k + i) * 4;
            const a = data[p + 3] / 255;
            if (a < 0.6) continue;
            sum += a;
            red += data[p] * a;
            green += data[p + 1] * a;
            blue += data[p + 2] * a;
          }
        }
        const rim = x === 0 || y === 0 || x === GRID.cols - 1 || y === GRID.rows - 1;
        if (sum > 0) out.push({ x, y, color: `rgb(${Math.round(red / sum)}, ${Math.round(green / sum)}, ${Math.round(blue / sum)})`, power: sum / (k * k) > 0.13 ? 1 : 0.35 });
        else if (rim && (x + y) % 2 === 0) out.push({ x, y, color: TINTS.line[ART[key].tint].glow, power: 0.55, rim: true });
      }
    }
    lit.set(id, out);
    return out;
  }

  let ready = !document.fonts || document.fonts.check('700 15px "JetBrains Mono"');
  const font = ready ? Promise.resolve() : document.fonts.load('700 15px "JetBrains Mono"', '0123456789').then(() => { ready = true; }, () => { ready = true; });

  window.MahjongArt = { ART, GRID, atlas, measure, cells, markOf, font, paintFace, tintOf: (key) => ART[key].tint, inkOf: (look, z) => LAYERS[look][z].ink, shadeOf: (look, z) => LAYERS[look][z].shade };
})();
