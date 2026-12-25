(() => {
  'use strict';
  const Model = window.LudoModel;
  const ENTRY = /^[abcd.]$/;

  const plainObject = (raw) => typeof raw === 'object' && !Array.isArray(raw);
  const thrown = (state, dice) => (Array.isArray(dice) && dice.length === 1 ? Model.apply(state, { kind: 'roll', value: dice[0] }) : null);

  function worth(m) {
    let score = 1000 * m.hits.length + 4 * m.to;
    if (m.to === Model.HOME) score += 800;
    if (m.from < 0) score += 400;
    if (m.to > Model.LAST) score += 250;
    if (Model.isSafe(m.p, m.to)) score += 150;
    return score;
  }

  window.LudoRules = {
    id: 'ludo',
    v: 1,
    oldest: 1,
    seats: [2, 4],
    away: false,
    draws: false,
    max: 3000,
    options(raw) {
      if (raw === undefined || raw === null) return { quick: false };
      if (!plainObject(raw)) return null;
      const quick = raw.quick === undefined ? false : raw.quick;
      return typeof quick === 'boolean' ? { quick } : null;
    },
    start({ options, seats, first }) {
      return { ...Model.create({ count: seats, quick: options.quick }), at: first };
    },
    turn: (state) => (state.won >= 0 ? -1 : state.at),
    dice: (state) => (state.won >= 0 ? 0 : 1),
    read(state, text, dice) {
      if (typeof text !== 'string' || !ENTRY.test(text)) return null;
      const g = thrown(state, dice);
      if (!g) return null;
      const list = Model.moves(g);
      if (text === '.') return list.length ? null : { kind: 'pass' };
      const m = list.find((o) => 'abcd'[o.t] === text);
      return m ? { kind: 'move', ...m } : null;
    },
    write: (move) => (move.kind === 'pass' ? '.' : 'abcd'[move.t]),
    play(state, move, dice) {
      const g = thrown(state, dice);
      const out = g && Model.apply(g, move);
      return out && { ...out, base: null, log: '' };
    },
    result: (state) => (state.won >= 0 ? { winner: state.seats.indexOf(state.won), reason: 'home' } : null),
    auto(state, dice) {
      let best = { kind: 'pass' };
      let top = -1;
      for (const m of Model.moves(thrown(state, dice))) {
        const score = worth(m);
        if (score > top) {
          top = score;
          best = { kind: 'move', ...m };
        }
      }
      return best;
    },
    skip: (state) => ({ ...state, at: (state.at + 1) % state.seats.length, sixes: 0, why: '' })
  };
})();
