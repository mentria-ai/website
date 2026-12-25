(() => {
  'use strict';
  const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const SUIT = [
    'M50 6C68 26 93 41 93 61C93 73 84 80 74 80C66 80 59 76 55 70C56 80 60 88 67 94H33C40 88 44 80 45 70C41 76 34 80 26 80C16 80 7 73 7 61C7 41 32 26 50 6Z',
    'M50 92C22 69 7 52 7 34C7 19 18 9 31 9C40 9 46 14 50 22C54 14 60 9 69 9C82 9 93 19 93 34C93 52 78 69 50 92Z',
    'M35 41.500A21 21 0 1 1 65 41.500A21 21 0 1 1 55 69.500C56 80 60 88 67 94H33C40 88 44 80 45 69.500A21 21 0 1 1 35 41.500Z',
    'M50 4C58 21 70 37 86 50C70 63 58 79 50 96C42 79 30 63 14 50C30 37 42 21 50 4Z'
  ];
  const TONE = {
    cyan: { light: '#22d3ee' },
    pink: { light: '#f472b6' },
    amber: { light: '#fbbf24' },
    green: { light: '#4ade80' }
  };
  const tone = (s, four) => TONE[['cyan', 'pink', four ? 'amber' : 'cyan', four ? 'green' : 'pink'][s]];

  const gem = (s, x, y, k) => `<path class="gem" d="${SUIT[s]}" transform="translate(${x - 50 * k} ${y - 50 * k}) scale(${k})"/>`;

  const COURT = {
    11: (s) => `
<path class="body" d="M7 104C8 90 20 84 35 80L50 92L65 80C80 84 92 90 93 104Z"/>
<path class="body" d="M33 40C27 52 26 63 29 72C34 74 38 72 40 68H60C62 72 66 74 71 72C74 63 73 52 67 40Z"/>
<path class="skin" d="M35 40C34 59 42 73 50 73C58 73 66 59 65 40Z"/>
<path class="line" d="M44 72V80M56 72V80"/>
<path class="body" d="M31 82L44 78L50 91L56 78L69 82L60 97L50 91L40 97Z"/>
<path class="body" d="M71 25C78 17 87 14 92 3C97 17 90 29 77 33Z"/>
<path class="fine" d="M76 29C82 24 87 18 90 11"/>
<path class="body" d="M25 32C22 18 35 8 51 8C68 8 80 18 76 33C61 27 41 27 25 32Z"/>
<path class="body" d="M27 33C42 28 60 28 74 34L72 42C59 36 43 36 29 41Z"/>
<path class="fine" d="M40 51Q43 49 45.500 51M54.500 51Q57 49 60 51M50 52V59M46.500 64.500Q50 66.500 53.500 64.500"/>
${gem(s, 50, 20, 0.17)}`,
    12: (s) => `
<path class="body" d="M33 28C15 37 21 58 13 80C22 88 32 86 38 79H62C68 86 78 88 87 80C79 58 85 37 67 28Z"/>
<path class="body" d="M10 104C13 92 28 87 43 82C47 87 53 87 57 82C72 87 87 92 90 104Z"/>
<path class="skin" d="M34 40C33 60 42 71 50 71C58 71 67 60 66 40C62 34 56 32 50 30C44 32 38 34 34 40Z"/>
<path class="line" d="M44 70V82M56 70V82"/>
<path class="body" d="M50 30C42 32 35 37 33 52C28 42 30 32 36 28ZM50 30C58 32 65 37 67 52C72 42 70 32 64 28Z"/>
<path class="body" d="M31 29L26 11L38 19L50 4L62 19L74 11L69 29C57 25 43 25 31 29Z"/>
<path class="fine" d="M40 48.500Q43 51 46 48.500M54 48.500Q57 51 60 48.500M50 50V57M46.500 62Q50 65 53.500 62"/>
<path class="line" d="M36 87Q50 102 64 87"/>
${gem(s, 50, 17.5, 0.15)}${gem(s, 50, 96, 0.13)}`,
    13: (s) => `
<path class="body" d="M4 104C5 88 18 80 36 76H64C82 80 95 88 96 104Z"/>
<path class="fine" d="M22 82L30 104M78 82L70 104"/>
<path class="body" d="M30 38C25 47 25 57 29 66H71C75 57 75 47 70 38Z"/>
<path class="skin" d="M33 38V58H67V38Z"/>
<path class="body" d="M31 50C29 72 39 87 50 94C61 87 71 72 69 50C66 57 61 57 57 56C53 55 51 57 50 59C49 57 47 55 43 56C39 57 34 57 31 50Z"/>
<path class="fine" d="M44 66Q50 69 56 66M41 75Q45 82 50 85M59 75Q55 82 50 85"/>
<path class="fine" d="M38.500 47.500Q41.500 45.500 44.500 47.500M55.500 47.500Q58.500 45.500 61.500 47.500M50 46V53"/>
<path class="body" d="M27 32L22 9L36 20L50 2L64 20L78 9L73 32Z"/>
<path class="body" d="M26 32H74V41H26Z"/>
${gem(s, 50, 21, 0.17)}`
  };

  function sprite() {
    const hollow = (s) => `<symbol id="su-${s}" viewBox="0 0 100 100"><path class="su" d="${SUIT[s]}"/></symbol>`;
    const inner = (s) => `<symbol id="big-${s}" viewBox="-6 -6 112 112"><path class="halo" d="${SUIT[s]}"/><path class="su" d="${SUIT[s]}"/><path class="in" d="${SUIT[s]}" transform="translate(50 ${s === 1 ? 45 : s === 3 ? 50 : 54}) scale(.62) translate(-50 ${s === 1 ? -45 : s === 3 ? -50 : -54})"/></symbol>`;
    const court = (r, s) => `<symbol id="ct-${r}-${s}" viewBox="0 0 100 100">${COURT[r](s)}</symbol>`;
    const rose = [0, 1, 2, 3].map((s) => `<path class="bk-rose" d="${SUIT[s]}" transform="rotate(${s * 90} 50 70) translate(50 53) scale(.2) translate(-50 -50)"/>`).join('');
    const corner = [[0, 0], [100, 0], [0, 140], [100, 140]].map(([x, y]) => {
      const sx = x ? -1 : 1;
      const sy = y ? -1 : 1;
      return `<g transform="translate(${x} ${y}) scale(${sx} ${sy})"><path class="bk" d="M9 33A24 24 0 0 0 33 9M9 25A16 16 0 0 0 25 9M9 17A8 8 0 0 0 17 9"/></g>`;
    }).join('');
    const back = `<symbol id="back-line" viewBox="0 0 100 140"><rect class="bk" x="9" y="9" width="82" height="122" rx="5"/>${corner}<circle class="bk" cx="50" cy="70" r="31"/><circle class="bk" cx="50" cy="70" r="35"/>${rose}</symbol>`;
    let mesh = '';
    for (let i = -12; i < 9; i++) mesh += `M${i * 12 + 2} 0L${i * 12 + 142} 140M${98 - i * 12} 0L${-42 - i * 12} 140`;
    const print = `<symbol id="back-paper" viewBox="0 0 100 140"><clipPath id="bp"><rect x="8" y="8" width="84" height="124" rx="4"/></clipPath><rect class="bk-ground" x="8" y="8" width="84" height="124" rx="4"/><path class="bk-mesh" clip-path="url(#bp)" d="${mesh}"/><circle class="bk-ground" cx="50" cy="70" r="29"/><circle class="bk-ring" cx="50" cy="70" r="25"/>${rose}</symbol>`;
    const redo = '<symbol id="mk-redo" viewBox="0 0 100 100"><path d="M78 50A28 28 0 1 1 68 28.500M70 12V30H52"/></symbol>';
    const none = '<symbol id="mk-none" viewBox="0 0 100 100"><path d="M50 22A28 28 0 1 1 49.900 22ZM30.500 30.500L69.500 69.500"/></symbol>';
    const el = document.createElement('div');
    el.className = 'cd-sprite';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<svg width="0" height="0">${[0, 1, 2, 3].map((s) => hollow(s) + inner(s) + [11, 12, 13].map((r) => court(r, s)).join('')).join('')}${back}${print}${redo}${none}</svg>`;
    document.body.prepend(el);
  }

  const PIPS = {
    2: [[1, 0], [1, 6]],
    3: [[1, 0], [1, 3], [1, 6]],
    4: [[0, 0], [2, 0], [0, 6], [2, 6]],
    5: [[0, 0], [2, 0], [1, 3], [0, 6], [2, 6]],
    6: [[0, 0], [2, 0], [0, 3], [2, 3], [0, 6], [2, 6]],
    7: [[0, 0], [2, 0], [1, 1.5], [0, 3], [2, 3], [0, 6], [2, 6]],
    8: [[0, 0], [2, 0], [1, 1.5], [0, 3], [2, 3], [1, 4.5], [0, 6], [2, 6]],
    9: [[0, 0], [2, 0], [0, 2], [2, 2], [1, 3], [0, 4], [2, 4], [0, 6], [2, 6]],
    10: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2], [0, 4], [2, 4], [1, 5], [0, 6], [2, 6]]
  };

  function pips(s, r) {
    const list = PIPS[r];
    if (!list) return '';
    const spots = list.map(([x, y]) => `<use href="#su-${s}" x="${8 + x * 30}" y="${2 + y * 13}" width="24" height="24"/>`).join('');
    return `<svg class="cd-pips" viewBox="0 0 100 104" aria-hidden="true">${spots}</svg>`;
  }

  function face(s, r) {
    const art = r > 10
      ? `<svg class="cd-art cd-court" viewBox="0 0 100 100" aria-hidden="true"><use href="#ct-${r}-${s}"/></svg>`
      : `<svg class="cd-art${r === 1 ? ' cd-ace' : ' cd-num'}" viewBox="0 0 100 100" aria-hidden="true"><use href="#big-${s}"/></svg>${pips(s, r)}`;
    return `<div class="cd-face"><span class="cd-ix"><b${r === 10 ? ' class="ten"' : ''}>${RANKS[r]}</b><svg viewBox="0 0 100 100" aria-hidden="true"><use href="#su-${s}"/></svg></span>${art}</div>`;
  }

  const pip = (s) => `<svg class="${s % 2 ? 'is-red' : 'is-black'} is-s${s}" viewBox="0 0 100 100" aria-hidden="true"><use href="#su-${s}"/></svg>`;
  const back = () => '<div class="cd-back"><svg class="bk-line" viewBox="0 0 100 140" aria-hidden="true"><use href="#back-line"/></svg><svg class="bk-paper" viewBox="0 0 100 140" aria-hidden="true"><use href="#back-paper"/></svg></div>';

  function card(c, up = true) {
    const el = document.createElement('div');
    el.className = `cd ${c.s % 2 ? 'is-red' : 'is-black'} is-s${c.s}`;
    el.dataset.up = up ? 1 : 0;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<div class="cd-in">${back()}${face(c.s, c.r)}</div>`;
    return el;
  }

  function mark(kind, s) {
    const el = document.createElement('div');
    el.className = `mk mk-${kind}`;
    el.setAttribute('aria-hidden', 'true');
    if (kind === 'found') el.classList.add(s % 2 ? 'is-red' : 'is-black', `is-s${s}`);
    el.innerHTML = kind === 'found' ? `<svg viewBox="0 0 100 100" aria-hidden="true"><use href="#su-${s}"/></svg>`
      : kind === 'stock' ? '<svg class="mk-redo" viewBox="0 0 100 100" aria-hidden="true"><use href="#mk-redo"/></svg><svg class="mk-none" viewBox="0 0 100 100" aria-hidden="true"><use href="#mk-none"/></svg>'
        : kind === 'king' ? '<b>K</b>' : kind === 'done' ? '<b>K–A</b>' : '';
    return el;
  }

  window.SolitaireArt = { sprite, tone, card, mark, pip };
})();
