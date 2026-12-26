(() => {
  'use strict';
  const { SAFE, STARTS, facing } = window.LudoModel;
  const CAP = 'stroke-linecap="round" stroke-linejoin="round"';
  const C = 40;
  const LOCAL = facing(0);

  const TONE = [
    { core: '#a5f3fc', glow: '#22d3ee', fill: '#0b3a45', wash: '#0a1c21' },
    { core: '#fde9a9', glow: '#fbbf24', fill: '#4a380c', wash: '#211a0b' },
    { core: '#fcc4e0', glow: '#f472b6', fill: '#4d1c37', wash: '#210f19' },
    { core: '#b4f7cb', glow: '#4ade80', fill: '#124226', wash: '#0c1e13' }
  ];
  const PAWN = {
    body: 'M42.600 42.600C41.400 56 34.500 67 25.500 77.500C20.500 84.500 32.500 93 50 93C67.500 93 79.500 84.500 74.500 77.500C65.500 67 58.600 56 57.400 42.600A17.600 17.600 0 1 0 42.600 42.600Z',
    marks: 'M42.600 42.600C46.600 45.200 53.400 45.200 57.400 42.600M31.500 78.500C38 84.800 62 84.800 68.500 78.500'
  };
  const FORM = { size: 1.34, gx: 50, gy: 86, drop: 0.3 };
  const ICON = 'viewBox="0 0 100 100" aria-hidden="true" focusable="false"';

  function star(cx, cy, r, inner = 0.46) {
    let d = '';
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const k = i % 2 ? r * inner : r;
      d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * k).toFixed(3)} ${(cy + Math.sin(a) * k).toFixed(3)}`;
    }
    return `${d}Z`;
  }

  function token(p) {
    const c = TONE[p];
    return `<svg ${ICON}><path d="${PAWN.body}" fill="none" stroke="${c.glow}" stroke-opacity=".13" stroke-width="19" ${CAP}/><path d="${PAWN.body}" fill="none" stroke="${c.glow}" stroke-opacity=".3" stroke-width="10.500" ${CAP}/><path d="${PAWN.body}" fill="${c.fill}"/><path d="${PAWN.body}${PAWN.marks}" fill="none" stroke="${c.core}" stroke-width="4.400" ${CAP}/></svg>`;
  }

  const at = ([x, y], half = 18.5) => `x="${(x * C - half).toFixed(2)}" y="${(y * C - half).toFixed(2)}" width="${half * 2}" height="${half * 2}"`;
  const poly = (pts) => `M${pts.map(([x, y]) => `${(x * C).toFixed(2)} ${(y * C).toFixed(2)}`).join('L')}Z`;

  function wedge(p, geo = LOCAL) {
    const by = 0.9;
    const pts = geo.WEDGE[p];
    const cx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3;
    const cy = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
    return pts.map(([x, y]) => [cx + (x - cx) * by, cy + (y - cy) * by]);
  }

  function neon(d, c, w, soft = 1) {
    return `<path d="${d}" fill="none" stroke="${c.glow}" stroke-opacity="${0.1 * soft}" stroke-width="${w * 6}" ${CAP}/><path d="${d}" fill="none" stroke="${c.glow}" stroke-opacity="${0.22 * soft}" stroke-width="${w * 3}" ${CAP}/><path d="${d}" fill="none" stroke="${c.glow}" stroke-width="${w}" ${CAP}/>`;
  }

  function box(cx, cy, half, r) {
    const x = cx - half;
    const y = cy - half;
    const s = half * 2;
    return `M${x + r} ${y}H${x + s - r}A${r} ${r} 0 0 1 ${x + s} ${y + r}V${y + s - r}A${r} ${r} 0 0 1 ${x + s - r} ${y + s}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + s - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
  }

  function yardArt(p, on, geo) {
    const c = TONE[p];
    const [x, y] = geo.YARD[p];
    const d = box(x * C, y * C, 110, 20);
    if (!on) return `<path d="${d}" fill="#0b0e10" stroke="#fff" stroke-opacity=".07" stroke-width="1.500"/>`;
    const spots = geo.SLOTS[p].map(([sx, sy]) => `<ellipse cx="${sx * C}" cy="${sy * C + 15}" rx="27" ry="14" fill="#07090b" fill-opacity=".8" stroke="${c.glow}" stroke-opacity=".42" stroke-width="1.700"/>`).join('');
    return `<path d="${d}" fill="${c.wash}" fill-opacity=".75"/><g opacity=".62">${neon(d, c, 2)}</g>${spots}`;
  }

  function cellArt(pt, i, seats) {
    const p = STARTS.indexOf(i);
    const c = p >= 0 && seats.includes(p) ? TONE[p] : null;
    const tile = c
      ? `<rect ${at(pt)} rx="6" fill="${c.fill}" fill-opacity=".62" stroke="${c.glow}" stroke-opacity=".9" stroke-width="1.600"/>`
      : `<rect ${at(pt)} rx="6" fill="#0e1518" stroke="#9fc3d2" stroke-opacity=".2" stroke-width="1.200"/>`;
    if (!SAFE.includes(i)) return tile;
    return `${tile}<path d="${star(pt[0] * C, pt[1] * C, 12.5)}" fill="none" stroke="${c ? c.core : '#c3d6df'}" stroke-opacity="${c ? 0.85 : 0.6}" stroke-width="1.800" stroke-linejoin="round"/>`;
  }

  function endArt(p, on, geo) {
    const c = TONE[p];
    const lane = geo.LANE[p].map((pt) => `<rect ${at(pt)} rx="6" fill="${on ? c.fill : '#0b0e10'}" fill-opacity="${on ? 0.4 : 1}" stroke="${on ? c.glow : '#fff'}" stroke-opacity="${on ? 0.55 : 0.07}" stroke-width="1.400"/>`).join('');
    const d = poly(wedge(p, geo));
    if (!on) return `${lane}<path d="${d}" fill="#0b0e10" stroke="#fff" stroke-opacity=".07" stroke-width="1.400"/>`;
    const seats = geo.REST[p].map(([x, y]) => `<circle cx="${x * C}" cy="${y * C}" r="3.200" fill="${c.glow}" fill-opacity=".5"/>`).join('');
    return `${lane}<path d="${d}" fill="${c.fill}" fill-opacity=".5"/><g opacity=".8">${neon(d, c, 1.7, 0.8)}</g>${seats}`;
  }

  function board(seats, geo = LOCAL) {
    const all = [0, 1, 2, 3];
    return `<svg viewBox="0 0 600 600" aria-hidden="true" focusable="false"><rect width="600" height="600" fill="#07090b"/>${all.map((p) => yardArt(p, seats.includes(p), geo)).join('')}${geo.TRACK.map((pt, i) => cellArt(pt, i, seats)).join('')}${all.map((p) => endArt(p, seats.includes(p), geo)).join('')}</svg>`;
  }

  const lit = (geo) => `<svg viewBox="0 0 600 600" aria-hidden="true" focusable="false">${[0, 1, 2, 3].map((p) => `<path class="lb-wedge" d="${poly(wedge(p, geo))}" fill="${TONE[p].glow}"/>`).join('')}</svg>`;

  const litStar = () => `<svg viewBox="-50 -50 100 100" aria-hidden="true" focusable="false"><path d="${star(0, 0, 44, 0.5)}" fill="none" stroke="var(--glow)" stroke-opacity=".28" stroke-width="13" stroke-linejoin="round"/><path d="${star(0, 0, 44, 0.5)}" fill="var(--glow)" fill-opacity=".16" stroke="var(--core)" stroke-width="4.500" stroke-linejoin="round"/></svg>`;

  let cuts = null;
  function strokes() {
    if (cuts) return cuts;
    cuts = [];
    const take = (d, n) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      const all = path.getTotalLength();
      for (let i = 0; i < n; i++) {
        const pts = [];
        for (let j = 0; j <= 5; j++) {
          const q = path.getPointAtLength(all * (i + j / 5) / n);
          pts.push([q.x, q.y]);
        }
        cuts.push(pts);
      }
    };
    take(PAWN.body, 17);
    PAWN.marks.split('M').filter(Boolean).forEach((d) => take(`M${d}`, 2));
    return cuts;
  }

  window.LudoArt = { TONE, FORM, PAWN, token, board, lit, litStar, star, wedge, strokes };
})();
