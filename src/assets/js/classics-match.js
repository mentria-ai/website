(() => {
  'use strict';
  const Rules = window.ClassicsRules;
  const LONGEST = 2000;
  const HOME_RULES = { 'pt-BR': 'international' };

  const now = (m) => m.states[m.states.length - 1];
  const rulesFor = (lang, picked) => (picked === 'classic' || picked === 'international' ? picked : HOME_RULES[lang] || 'classic');

  function create(id, { options, first = 0, v = Rules[id].v } = {}) {
    const rules = Rules[id];
    const clean = rules.options(options);
    return { id, v, options: clean, first, log: [], states: [rules.start({ v, options: clean, seats: 2, first })] };
  }

  function add(m, text) {
    const rules = Rules[m.id];
    const pre = now(m);
    const move = rules.read(pre, text, []);
    if (!move) return null;
    const post = rules.play(pre, move, []);
    m.log.push(text);
    m.states.push(post);
    return { text, move, pre, post };
  }

  function back(m) {
    if (!m.log.length) return false;
    m.log.pop();
    m.states.pop();
    return true;
  }

  function rows(m) {
    const out = [];
    m.log.forEach((text, i) => {
      const k = m.states[i].side > 0 ? 0 : 1;
      const last = out[out.length - 1];
      const row = last && !last[1] && k ? last : [null, null];
      if (row !== last) out.push(row);
      row[k] = { ply: i + 1, text };
    });
    return out;
  }

  const encode = (m, extra) => ({ v: 1, rules: m.v, options: m.options, first: m.first, log: m.log.slice(), ...extra });

  function decode(id, raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    const rules = Rules[id];
    if (!Number.isInteger(raw.rules) || raw.rules < rules.oldest || raw.rules > rules.v) return null;
    if ((raw.first !== 0 && raw.first !== 1) || !Array.isArray(raw.log) || raw.log.length > LONGEST) return null;
    const options = rules.options(raw.options);
    if (!options) return null;
    const match = create(id, { options, first: raw.first, v: raw.rules });
    for (const text of raw.log) if (!add(match, text)) return null;
    const end = raw.end;
    const resigned = !!end && end.reason === 'resigned' && (end.won === 1 || end.won === -1) && match.log.length > 0 && !now(match).end;
    return {
      match,
      mode: raw.mode === 'pair' ? 'pair' : 'computer',
      human: raw.human === -1 ? -1 : 1,
      end: resigned ? { won: end.won, reason: 'resigned' } : null
    };
  }

  function progress(id, raw, mine) {
    const kept = decode(id, raw);
    if (!kept) return -1;
    const { log } = kept.match;
    const ended = kept.end || now(kept.match).end;
    const near = mine && mine.log.length - log.length <= 2 && log.every((text, i) => text === mine.log[i]);
    return ended && near ? Infinity : log.length;
  }

  function step(points, from, direction) {
    if (!points.length) return -1;
    const wide = direction === 'left' || direction === 'right';
    const way = direction === 'right' || direction === 'down' ? 1 : -1;
    const list = points.map((p, i) => ({ i, x: p.x, y: p.y }));
    if (wide) {
      const place = (p) => p.y * 100 + p.x;
      list.sort((p, q) => way * (place(p) - place(q)));
      return (list.find((p) => way * (place(p) - place(from)) > 0) || list[0]).i;
    }
    const rows = [...new Set(list.map((p) => p.y))].filter((y) => y !== from.y).sort((p, q) => way * (p - q));
    if (!rows.length) return step(points, from, way > 0 ? 'right' : 'left');
    const row = rows.find((y) => way * (y - from.y) > 0);
    const near = list.filter((p) => p.y === (row === undefined ? rows[0] : row));
    return near.sort((p, q) => Math.abs(p.x - from.x) - Math.abs(q.x - from.x) || p.x - q.x)[0].i;
  }

  const CLIPS = {
    checkers: { name: 'crown', from: 9, log: '9-14 23-18 14x23 26x19 6-9 31-26 9-14 24-20 11-16 20x11 8x15x24x31 32-27 31x24' },
    reversi: { name: 'cascade', from: 47, log: 'f5 f6 f7 c5 b5 d6 e7 f3 d3 c6 f4 d7 b7 f8 g2 c3 b3 a5 e8 f2 g8 h2 h1 c2 e3 c7 a4 b6 g5 d2 e6 d8 h3 h6 c1 b4 f1 b8 g3 g4 a6 g1 a7 e2 h4 a3 a2 d1 c4 a8' },
    'four-in-a-row': { name: 'win', from: 14, log: '3 4 6 3 3 3 4 4 5 2 4 5 4 1 2 5 5 4 5' }
  };

  window.ClassicsMatch = { rulesFor, create, add, back, now, rows, encode, decode, progress, step, CLIPS };
})();
