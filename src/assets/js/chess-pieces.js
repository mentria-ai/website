(() => {
  'use strict';
  const TYPES = ['k', 'q', 'r', 'b', 'n', 'p'];

  const base = (x1, x2, y1, y2, r) => `M${x1 + r} ${y1}H${x2 - r}Q${x2} ${y1} ${x2} ${y1 + r}V${y2 - r}Q${x2} ${y2} ${x2 - r} ${y2}H${x1 + r}Q${x1} ${y2} ${x1} ${y2 - r}V${y1 + r}Q${x1} ${y1} ${x1 + r} ${y1}Z`;
  const bead = (cx, cy) => `M${(cx - 3.4).toFixed(1)} ${cy}A3.4 3.4 0 1 1 ${(cx + 3.4).toFixed(1)} ${cy}A3.4 3.4 0 1 1 ${(cx - 3.4).toFixed(1)} ${cy}Z`;

  const SHAPES = {
    p: {
      body: 'M42.6 50.5A13 13 0 1 1 57.4 50.5C57.4 61 61 69.5 68.5 76.5H31.5C39 69.5 42.6 61 42.6 50.5Z' + base(27, 73, 76.5, 87.5, 3),
      marks: 'M39 50.5H61'
    },
    r: {
      body: 'M29.5 22H39.7V29H45V22H55V29H60.3V22H70.5V37L63.5 44L66.5 76.5H33.5L36.5 44L29.5 37Z' + base(25, 75, 76.5, 87.5, 3),
      marks: 'M36.5 44H63.5'
    },
    n: {
      body: 'M33.5 76.5C32.6 67.5 45.8 63.5 48.6 51.6C45 53.6 41 54.2 37.6 56.6C35 58.6 33.6 62 30.4 62.4C26.6 62.8 22.2 59.6 21.4 55.4C20.8 52.2 22.6 49.6 24.4 47C27.4 42.6 28.4 38 30.8 33.4C32.8 29.6 36 26.8 39.6 24.6L40.4 13.4L49.4 20.6C62.6 21.4 72.6 32.6 73 48.6C73.2 59.6 68.6 67 67.8 76.5Z' + base(25, 75, 76.5, 87.5, 3),
      marks: 'M37.6 37.4L41.4 36.2M53 29.5C61 32.6 65.6 40 65.4 49.6C65.2 57 62.4 62.4 61 68'
    },
    b: {
      body: 'M45.8 15.4A4.2 4.2 0 1 1 54.2 15.4A4.2 4.2 0 1 1 45.8 15.4ZM50 21.6C57.4 26.8 64.6 34.8 64.6 43.4C64.6 49.8 61 54.4 56.4 57C56.6 65.6 60.4 72 67.5 76.5H32.5C39.6 72 43.4 65.6 43.6 57C39 54.4 35.4 49.8 35.4 43.4C35.4 34.8 42.6 26.8 50 21.6Z' + base(26, 74, 76.5, 87.5, 3),
      marks: 'M59.6 31L50.8 43M40.4 57H59.6'
    },
    q: {
      body: bead(22.6, 29.4) + bead(35.6, 20.4) + bead(50, 16.6) + bead(64.4, 20.4) + bead(77.4, 29.4) + 'M36 60L24 33.6L34.6 45.4L36.4 24.8L44.6 42.6L50 21L55.4 42.6L63.6 24.8L65.4 45.4L76 33.6L64 60C64 67 66 72.4 71 76.5H29C34 72.4 36 67 36 60Z' + base(23.5, 76.5, 76.5, 87.5, 3),
      marks: 'M36 60H64'
    },
    k: {
      body: 'M36 60C29.4 52.6 24.6 45.4 25.2 38.4C26 30.4 36.2 25.8 43.6 30.2C46.8 32 49 34.8 50 38C51 34.8 53.2 32 56.4 30.2C63.8 25.8 74 30.4 74.8 38.4C75.4 45.4 70.6 52.6 64 60C64 67 66 72.4 71 76.5H29C34 72.4 36 67 36 60Z' + base(23.5, 76.5, 76.5, 87.5, 3),
      marks: 'M50 7V37M42.4 14.4H57.6M36 60H64'
    }
  };

  const STROKES = [
    { tint: 'glow', opacity: 0.1, width: 10 },
    { tint: 'glow', opacity: 0.26, width: 5.6 },
    { tint: 'stroke', opacity: 1, width: 2.7 }
  ];
  const FILL_OPACITY = 0.93;

  const shapeOf = (piece) => SHAPES[String(piece).toLowerCase()];
  const outline = (piece) => shapeOf(piece).body;
  const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function svg(piece, opts) {
    const s = shapeOf(piece);
    const all = s.body + s.marks;
    const title = opts && opts.title;
    const side = piece === piece.toUpperCase() ? 'w' : 'b';
    const strokes = STROKES.map((l) => `<path d="${all}" fill="none" stroke="var(--cp-${l.tint})" stroke-opacity="${l.opacity}" stroke-width="${l.width}" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
    return `<svg class="cp cp--${side}" data-piece="${piece}" viewBox="0 0 100 100" focusable="false" ${title ? 'role="img"' : 'aria-hidden="true"'}>${title ? `<title>${safe(title)}</title>` : ''}<path d="${s.body}" fill="var(--cp-fill)" fill-opacity="${FILL_OPACITY}"/>${strokes}</svg>`;
  }

  function paint(c, piece, tints) {
    const s = shapeOf(piece);
    const body = new Path2D(s.body);
    const all = new Path2D(s.body + s.marks);
    c.save();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.globalAlpha = FILL_OPACITY;
    c.fillStyle = tints.fill;
    c.fill(body);
    for (const l of STROKES) {
      c.globalAlpha = l.opacity;
      c.strokeStyle = tints[l.tint];
      c.lineWidth = l.width;
      c.stroke(all);
    }
    c.restore();
  }

  window.ChessPieces = { TYPES, svg, paint, outline };
})();
