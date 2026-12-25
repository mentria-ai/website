(() => {
  'use strict';
  const PIECES = 'KQRBNPkqrbnp';
  const ORDER = ['Q', 'R', 'B', 'N', 'P'];
  const START = { Q: 1, R: 2, B: 2, N: 2, P: 8 };
  const VALUE = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
  const BREAKUP = { p: 'pixels', n: 'shards', b: 'slice', r: 'crush', q: 'ring', k: 'wireframe' };
  const MAX_PLIES = 2000;

  const isSide = (v) => v === 'w' || v === 'b';
  const isSquare = (v) => Number.isInteger(v) && v >= 0 && v < 64;

  function cleanPos(p) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.b) || p.b.length !== 64) return null;
    if (!p.b.every((c) => c === ' ' || (typeof c === 'string' && c.length === 1 && PIECES.includes(c)))) return null;
    return {
      b: p.b.slice(),
      turn: p.turn === 'b' ? 'b' : 'w',
      cas: typeof p.cas === 'string' && /^[KQkq]{1,4}$/.test(p.cas) ? p.cas : '-',
      ep: isSquare(p.ep) ? p.ep : -1,
      half: Number.isInteger(p.half) && p.half >= 0 ? p.half : 0,
      full: Number.isInteger(p.full) && p.full > 0 ? p.full : 1
    };
  }

  function cleanEntry(h) {
    if (!h || typeof h !== 'object' || typeof h.san !== 'string' || !h.san || h.san.length > 12) return null;
    const m = h.move;
    if (!m || typeof m !== 'object' || !isSquare(m.from) || !isSquare(m.to)) return null;
    const prePos = cleanPos(h.prePos);
    if (!prePos) return null;
    return { move: m, san: h.san, key: typeof h.key === 'string' ? h.key : '', prePos };
  }

  function cleanHistory(list) {
    if (!Array.isArray(list) || list.length > MAX_PLIES) return [];
    const out = list.map(cleanEntry);
    return out.every(Boolean) ? out : [];
  }

  function migrateSaved(raw) {
    const pos = raw && typeof raw === 'object' ? cleanPos(raw.pos) : null;
    if (!pos) return null;
    const o = raw.over;
    return {
      pos,
      history: cleanHistory(raw.history),
      mode: raw.mode === 'engine' ? 'engine' : 'hotseat',
      humanColor: raw.humanColor === 'b' ? 'b' : 'w',
      flipped: !!raw.flipped,
      skill: [0, 1, 2, 3].includes(raw.skill) ? raw.skill : 1,
      over: o && o.type === 'resigned' && isSide(o.winner) ? { type: 'resigned', winner: o.winner } : null
    };
  }

  function initialMode(saved) {
    const begun = saved && ((saved.history && saved.history.length > 0) || (saved.pos && posKey(saved.pos) !== posKey(startPos())));
    return begun && saved.mode !== 'engine' ? 'hotseat' : 'engine';
  }

  function missing(pos, white) {
    const count = { Q: 0, R: 0, B: 0, N: 0, P: 0 };
    for (const c of pos.b) {
      const k = c.toUpperCase();
      if (c !== ' ' && k in count && (c === k) === white) count[k]++;
    }
    let promoted = 0;
    for (const k of ORDER) if (k !== 'P') promoted += Math.max(0, count[k] - START[k]);
    const out = [];
    for (const k of ORDER) {
      const n = START[k] - count[k] - (k === 'P' ? promoted : 0);
      for (let i = 0; i < n; i++) out.push(white ? k : k.toLowerCase());
    }
    return out;
  }

  function takenBy({ move, prePos }) {
    const { b } = prePos;
    if (b[move.to] !== ' ') return b[move.to];
    const enPassant = b[move.from].toUpperCase() === 'P' && (move.from - move.to) % 8 !== 0;
    return enPassant ? (b[move.from] === 'P' ? 'p' : 'P') : '';
  }

  function captured(pos, history) {
    const past = history || [];
    const first = past.length ? past[0].prePos : pos;
    const out = { w: missing(first, false), b: missing(first, true) };
    for (const h of past) {
      const p = takenBy(h);
      if (p) out[isW(p) ? 'b' : 'w'].push(p);
    }
    const rank = (p) => ORDER.indexOf(p.toUpperCase());
    for (const side of ['w', 'b']) out[side].sort((p, q) => rank(p) - rank(q));
    return out;
  }

  function materialLead(pos) {
    let sum = 0;
    for (const c of pos.b) if (c !== ' ') sum += (isW(c) ? 1 : -1) * VALUE[c.toUpperCase()];
    return { w: Math.max(0, sum), b: Math.max(0, -sum) };
  }

  const breakupFor = (piece) => BREAKUP[String(piece).toLowerCase()];

  function read(rows, turn) {
    const b = [];
    for (const ch of rows.split('/').join('')) {
      if (ch >= '1' && ch <= '8') for (let i = 0; i < +ch; i++) b.push(' ');
      else b.push(ch);
    }
    return { b, turn, cas: '-', ep: -1, half: 0, full: 1 };
  }

  const REPLAY = [
    ['6k1/5ppp/2p2n2/3p4/4P3/2N5/5PPP/6K1', 'w', 'e4', 'd5'],
    ['6k1/1p3ppp/p4n2/3N4/4P3/1P6/5PPP/6K1', 'b', 'f6', 'd5'],
    ['6k1/5p1p/p4bp1/8/8/1P6/PB3PPP/6K1', 'w', 'b2', 'f6'],
    ['6k1/5ppp/8/r3R3/8/1P6/5PPP/6K1', 'b', 'a5', 'e5'],
    ['6k1/pp3ppp/4q3/8/8/1Q6/PP3PPP/6K1', 'w', 'b3', 'e6'],
    ['5rk1/5Qpp/p7/1p6/8/1P6/P4PPP/6K1', 'b', 'g8', 'f7']
  ].map(([rows, turn, from, to]) => ({ pos: read(rows, turn), from: nameSq(from), to: nameSq(to) }));

  const RESULT = { checkmate: 'checkmate', stalemate: 'stalemate' };
  const PROMO = { q: 'Q', r: 'R', b: 'B', n: 'N' };

  const Rules = {
    id: 'chess',
    v: 1,
    oldest: 1,
    seats: [2, 2],
    away: true,
    draws: true,
    max: 1000,
    options: (raw) => (raw === undefined || raw === null || (typeof raw === 'object' && !Array.isArray(raw)) ? {} : null),
    start: ({ first }) => ({ pos: startPos(), keys: [], first: first === 1 ? 1 : 0, end: null }),
    turn: (s) => (s.end ? -1 : s.pos.turn === 'w' ? s.first : 1 - s.first),
    dice: () => 0,
    read(s, text) {
      if (s.end || typeof text !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(text)) return null;
      const from = nameSq(text.slice(0, 2));
      const to = nameSq(text.slice(2, 4));
      const promo = text[4] ? PROMO[text[4]] : '';
      return genMoves(s.pos).find((m) => m.from === from && m.to === to && (m.promo || '') === promo) || null;
    },
    write: (m) => sqName(m.from) + sqName(m.to) + (m.promo ? m.promo.toLowerCase() : ''),
    play(s, m) {
      const pos = applyMove(s.pos, m);
      const keys = (pos.half ? s.keys : []).concat(posKey(pos));
      const over = gameStatus(pos, keys.map((key) => ({ key })));
      const end = over ? { by: over.winner ? (over.winner === 'w' ? s.first : 1 - s.first) : null, why: RESULT[over.type] || over.reason } : null;
      return { pos, keys, first: s.first, end };
    },
    result: (s) => (s.end ? { winner: s.end.by, reason: s.end.why } : null)
  };

  window.ChessModel = { migrateSaved, initialMode, captured, materialLead, breakupFor, REPLAY };
  window.ChessRules = Rules;
})();
