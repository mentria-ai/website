(() => {
  'use strict';
  const POLE = 'M34 17V83M23 83H45';
  const CLOTH = 'M34 19.5C47 21 61 27.5 77 35C61 42 47 49.5 34 51.5Z';
  const HOOK = 'M34.5 37C34.5 26 42 19 51 19C60.5 19 67.5 26 67.5 35.5C67.5 48 51.5 48.5 51.5 62';
  const DOT = 'M51.5 79.5V79.6';
  const CROSS = 'M27 27L73 73M73 27L27 73';
  const RING = 'M50 27A23 23 0 1 1 50 73A23 23 0 1 1 50 27Z';
  const SPIKES = 'M73 50L81 50M66.3 66.3L71.9 71.9M50 73L50 81M33.7 66.3L28.1 71.9M27 50L19 50M33.7 33.7L28.1 28.1M50 27L50 19M66.3 33.7L71.9 28.1M81 45.8L81 54.2M74.9 69L69 74.9M54.2 81L45.8 81M31 74.9L25.1 69M19 54.2L19 45.8M25.1 31L31 25.1M45.8 19L54.2 19M69 25.1L74.9 31';
  const GLINT = 'M37 50A13 13 0 0 1 50 37';

  const TONE = { 1: '--syn-cyan', 2: '--syn-green', 3: '--syn-amber', 4: '--syn-purple', 5: '--syn-pink', 6: '--accent', 7: '--syn-orange', 8: '--term-fg-strong' };

  const HALO = [[17, 0.12], [10.5, 0.26]];
  const MINE = [
    ...HALO.map(([width, alpha]) => ({ d: RING + SPIKES, tint: 'glow', width, alpha })),
    { d: SPIKES, tint: 'ink', width: 4.5, alpha: 1 },
    { d: RING, tint: 'ink', width: 5, alpha: 1, body: true },
    { d: GLINT, tint: 'ink', width: 4, alpha: 0.8 }
  ];

  const line = (d, width, alpha = 1, tint = 'ink', fill = 'none', solid = 1) => `<path d="${d}" fill="${fill}"${fill === 'none' ? '' : ` fill-opacity="${solid}"`} stroke="var(--ms-${tint})" stroke-opacity="${alpha}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const halo = (d, soft = 1) => HALO.map(([width, alpha]) => line(d, width, +(alpha * soft).toFixed(3), 'glow')).join('');
  const part = (name, body) => `<g class="${name}">${body}</g>`;

  const BODY = {
    flag: () => part('ms-pole', halo(POLE, 0.7) + line(POLE, 5)) + part('ms-cloth', halo(CLOTH) + line(CLOTH, 5, 1, 'ink', 'var(--ms-body)', 0.34)),
    q: () => part('ms-hook', halo(HOOK) + line(HOOK, 6)) + part('ms-dot', halo(DOT) + line(DOT, 9)),
    mine: () => MINE.map((l) => line(l.d, l.width, l.alpha, l.tint, l.body ? 'var(--ms-body)' : 'none')).join(''),
    cross: () => part('ms-strike', line(CROSS, 10, 0.7, 'glow') + line(CROSS, 5))
  };

  const svg = (kind) => `<svg class="ms-art ms-${kind}" viewBox="0 0 100 100" aria-hidden="true" focusable="false">${BODY[kind]()}</svg>`;

  function paint(ctx, size, tints) {
    ctx.save();
    ctx.scale(size / 100, size / 100);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const l of MINE) {
      const path = new Path2D(l.d);
      ctx.globalAlpha = l.alpha;
      if (l.body) {
        ctx.fillStyle = tints.body;
        ctx.fill(path);
      }
      ctx.strokeStyle = tints[l.tint];
      ctx.lineWidth = l.width;
      ctx.stroke(path);
    }
    ctx.restore();
  }

  window.MinesArt = { svg, TONE, paint };
})();
