(() => {
  'use strict';
  const DAY = 86400000;
  const FIRST = '2026-12-28';
  const GAMES = ['minesweeper', 'chess', 'sudoku'];
  const LINK = 'mentria.ai/daily';
  const RECENT = 60;
  const SQUARES = { g: '\u{1F7E9}', y: '\u{1F7E8}', o: '\u{1F7E7}', r: '\u{1F7E5}', k: '\u2B1B' };
  const startOf = (date) => Date.parse(`${date}T00:00:00Z`);
  const BASE = startOf(FIRST) / DAY;

  const numberOf = (date) => startOf(date) / DAY - BASE + 1;
  const dateOf = (n) => new Date((BASE + n - 1) * DAY).toISOString().slice(0, 10);
  const isDate = (text) => /^\d{4}-\d\d-\d\d$/.test(text) && Number.isFinite(startOf(text)) && dateOf(numberOf(text)) === text;
  const weekday = (date) => (new Date(startOf(date)).getUTCDay() + 6) % 7;

  function hash(text) {
    let h = 1779033703 ^ text.length;
    for (let i = 0; i < text.length; i++) {
      h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function random(seed) {
    let a = hash(seed) | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const resultKey = (game, date) => `daily_${game}_${date}`;
  const slotKey = (game, date) => `daily_play_${game}_${Math.abs(numberOf(date)) % 2}`;
  const isResult = (r) => !!r && typeof r === 'object' && (r.s === 0 || r.s === 1) && typeof r.r === 'string' && Number.isFinite(r.at);
  const RESULT = new RegExp(`^daily_(${GAMES.join('|')})_(\\d{4}-\\d\\d-\\d\\d)$`);

  function firstOf(a, b) {
    if (!isResult(a)) return isResult(b) ? b : null;
    if (!isResult(b) || a.at < b.at) return a;
    if (a.at > b.at) return b;
    return JSON.stringify(a) <= JSON.stringify(b) ? a : b;
  }

  function create({ store, now = () => Date.now() }) {
    const known = new Map();
    const held = new Map();
    const tab = Math.random().toString(36).slice(2, 10);
    let saves = 0;

    const today = () => Math.floor(now() / DAY) - BASE + 1;
    const date = () => dateOf(today());
    const left = () => (today() < 1 ? startOf(FIRST) : (Math.floor(now() / DAY) + 1) * DAY) - now();
    const over = (d) => numberOf(d) < today() - 1;

    function read(key) {
      const r = store.get(key);
      if (!isResult(r)) return known.get(key) || null;
      known.set(key, firstOf(known.get(key), r));
      return r;
    }
    function slot(game, d) {
      const p = store.get(slotKey(game, d));
      return p && typeof p === 'object' && p.d === d ? p : null;
    }

    const stamp = (p) => (p ? String(p.w) : '');
    const spot = (game, d) => `${game} ${d}`;
    const moved = (game, d) => { const p = slot(game, d); return !!p && stamp(p) !== held.get(spot(game, d)); };
    function put(game, d, p) {
      store.set(slotKey(game, d), { ...p, d, w: `${tab}.${++saves}` });
      held.set(spot(game, d), stamp(slot(game, d)));
    }

    const rank = (d, r) => 2 * startOf(d) - r.at;
    function write(key, d, r) {
      known.set(key, r);
      store.set(key, r, { mtime: rank(d, r) });
    }
    function restamp() {
      if (!store.time) return;
      const end = today();
      for (let n = Math.max(1, end - RECENT); n <= end; n++) for (const game of GAMES) {
        const d = dateOf(n);
        const key = resultKey(game, d);
        const r = read(key);
        if (r && store.time(key) !== rank(d, r)) write(key, d, r);
      }
    }

    function result(game, d) {
      const key = resultKey(game, d);
      const r = read(key);
      if (r) return r;
      const p = slot(game, d);
      if (!p || !p.f || !isResult(p.r)) return null;
      write(key, d, p.r);
      return p.r;
    }

    function finish(game, d, made, board) {
      const kept = result(game, d);
      if (kept) return kept;
      const n = numberOf(d);
      if (n < 1 || n > today() || over(d)) return null;
      const r = { ...made, at: now() };
      write(resultKey(game, d), d, r);
      put(game, d, { ...board, f: 1, r });
      return r;
    }

    function settle(key) {
      const hit = RESULT.exec(key);
      if (!hit) return false;
      const mine = known.get(key);
      const theirs = store.get(key);
      const win = firstOf(mine, theirs);
      if (!win) return false;
      known.set(key, win);
      if (isResult(theirs) && JSON.stringify(win) === JSON.stringify(theirs)) return false;
      write(key, hit[2], win);
      return true;
    }

    function play(game, d) {
      const p = slot(game, d);
      if (!p || !p.f) return p;
      const r = result(game, d);
      return r && isResult(p.r) && p.r.at === r.at ? p : null;
    }
    function take(game, d) {
      held.set(spot(game, d), stamp(slot(game, d)));
      return play(game, d);
    }
    function keep(game, d, progress) {
      if (result(game, d) || moved(game, d)) return false;
      put(game, d, progress);
      return true;
    }

    function waiting(game) {
      const d = dateOf(today() - 1);
      if (numberOf(d) < 1) return null;
      const p = play(game, d);
      return p && !p.f && !result(game, d) ? d : null;
    }

    function stateOf(game, d) {
      const r = result(game, d);
      if (r) return r.s ? 'solved' : 'missed';
      return play(game, d) ? 'open' : 'new';
    }

    function all() {
      const list = [];
      const end = today();
      for (const key of new Set([...store.list(), ...known.keys()])) {
        const hit = RESULT.exec(key);
        if (!hit) continue;
        const n = numberOf(hit[2]);
        if (!(n >= 1 && n <= end)) continue;
        const r = read(key);
        if (r) list.push({ game: hit[1], n, s: r.s });
      }
      return list;
    }

    function runs(days, closed) {
      let best = 0;
      for (const n of days) {
        if (days.has(n - 1)) continue;
        let k = 1;
        while (days.has(n + k)) k++;
        best = Math.max(best, k);
      }
      let at = today();
      if (!days.has(at) && !closed) at--;
      let current = 0;
      while (days.has(at)) { current++; at--; }
      return { current, best };
    }

    function stats(game) {
      const list = all().filter((r) => r.game === game);
      const solved = new Set(list.filter((r) => r.s).map((r) => r.n));
      const end = today();
      return { played: list.length, solved: solved.size, ...runs(solved, list.some((r) => r.n === end)) };
    }

    function streak() {
      const list = all();
      const end = today();
      const days = new Set(list.filter((r) => r.s).map((r) => r.n).sort((a, b) => a - b));
      const monday = end - weekday(dateOf(end));
      const lost = !days.has(end) && list.filter((r) => r.n === end).length === GAMES.length;
      const made = { ...runs(days, lost), days, week: Array.from({ length: 7 }, (_, i) => monday + i) };
      return { ...made, note: days.has(end) ? 'safe' : lost ? 'lost' : made.current ? 'keep' : 'start', hold: lost ? null : onHold(days, end) };
    }

    function onHold(days, end) {
      const game = days.has(end - 1) ? null : GAMES.find((g) => waiting(g));
      if (!game) return null;
      let back = 0;
      while (days.has(end - 2 - back)) back++;
      const to = back + 1 + (days.has(end) ? 1 : 0);
      return to > 1 ? { game, n: end - 1, days: back, to } : null;
    }

    return { now, today, date, left, over, result, finish, settle, restamp, play, take, moved, keep, waiting, stateOf, stats, streak };
  }

  const drawn = (rows) => rows.map((row) => [...row].map((c) => SQUARES[c]).join(''));
  const shareText = ({ name, n, line, rows }) => [`${name} #${n}`, line, ...drawn(rows), '', LINK].join('\n');
  const shareDay = ({ name, n, parts }) => [`${name} #${n}`, ...parts.map((x) => ['', `${x.name}: ${x.line}`, ...drawn(x.rows)].join('\n')), '', LINK].join('\n');

  function clock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((v) => String(v).padStart(2, '0')).join(':');
  }

  function wording(dict, lang) {
    const rules = new Intl.PluralRules(lang || 'en');
    const put = (text, values) => Object.entries(values || {}).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), text);
    return {
      say: (key, values) => put(dict[key], values),
      count: (key, n, values) => put(n && rules.select(n) === 'one' ? dict[`${key}_one`] : dict[key], { n, ...values })
    };
  }

  const timeText = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

  function lineOf(w, game, r, more = {}) {
    const hints = r.x ? [w.count('hints_n', r.x)] : [];
    const tally = (key) => [...(r.m ? [w.count(key, r.m)] : []), ...hints].join(w.say('sep')) || w.say('clean');
    if (game === 'minesweeper') return r.s ? [timeText(r.t), tally('hits_n')].join(w.say('sep')) : w.say('line_out', { time: timeText(r.t), hits: tally('hits_n') });
    if (game === 'chess') return r.s ? w.say('line_mate', { n: more.mate, rest: tally('misses_n') }) : w.say('line_mate_out', { n: more.mate });
    return [more.level, timeText(r.t), tally('mistakes_n')].join(w.say('sep'));
  }

  window.MentriaDaily = { DAY, FIRST, GAMES, numberOf, dateOf, isDate, weekday, random, create, shareText, shareDay, clock, wording, timeText, lineOf };
})();
