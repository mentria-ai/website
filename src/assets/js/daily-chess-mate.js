(() => {
  'use strict';
  const now = () => Date.now();
  let until = Infinity;

  function lines(pos) {
    const list = genMoves(pos).map((m) => {
      const next = applyMove(pos, m);
      const check = inCheck(next, next.turn);
      return { m, next, check, rank: (check ? 4 : 0) + (m.capture ? 2 : 0) + (m.promo === 'Q' ? 1 : 0) };
    });
    return list.sort((a, b) => b.rank - a.rank);
  }

  function escape(next, n) {
    if (now() > until) throw new Error('time');
    const replies = genMoves(next);
    if (!replies.length) return inCheck(next, next.turn) ? null : { stale: true };
    if (n <= 1) return replies[0];
    const king = (m) => (next.b[m.from].toUpperCase() === 'K' ? 1 : 0) + (m.capture ? 2 : 0);
    for (const r of replies.sort((a, b) => king(b) - king(a))) if (!mates(applyMove(next, r), n - 1)) return r;
    return null;
  }

  function mates(pos, n) {
    return lines(pos).some((l) => (n > 1 || l.check) && !escape(l.next, n));
  }

  function winners(pos, n) {
    return lines(pos).filter((l) => (n > 1 || l.check) && !escape(l.next, n)).map((l) => l.m);
  }

  function find(pos, n) {
    const hit = lines(pos).find((l) => (n > 1 || l.check) && !escape(l.next, n));
    return hit ? hit.m : null;
  }

  function within(ms, job) {
    until = now() + ms;
    try { return job(); } catch (e) { return undefined; } finally { until = Infinity; }
  }

  function read(text) {
    const [rows, turn, cas, ep] = text.split(' ');
    const b = [];
    for (const ch of rows.split('/').join('')) {
      if (ch >= '1' && ch <= '8') for (let i = 0; i < +ch; i++) b.push(' ');
      else b.push(ch);
    }
    return { b, turn, cas, ep: ep === '-' ? -1 : nameSq(ep), half: 0, full: 1 };
  }

  const uci = (m) => sqName(m.from) + sqName(m.to) + (m.promo ? m.promo.toLowerCase() : '');
  const move = (pos, text) => genMoves(pos).find((m) => uci(m) === text) || null;

  self.DailyMate = { mates, winners, find, escape, within, read, uci, move };
})();
