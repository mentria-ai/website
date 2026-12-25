(function (root) {
  'use strict';

  const COLS = 20;
  const NL = 10;
  const HANGS = new Set('、。，．」』）］｝〕】〉》”’｡､｣,.)]}');
  const OPENS = new Set('「『（〔［｛〈《【“‘｢([{');
  const CLOSES = new Set('」』');
  const SHOUTS = new Set('！？‼⁇⁈⁉');
  const FOLLOWS = new Set([...HANGS, ...SHOUTS, ...'!?…‥―—ー～〜・']);
  const MARKS = new Set('ﾞﾟ');
  const IS_CAPITAL = /\p{Lu}/u;
  const IS_DIGIT = /\p{Nd}/u;
  const IS_LETTER = /\p{L}/u;

  const ALONE = 0;
  const DIGIT = 1;
  const SMALL = 2;
  const SIGN = 3;
  const KANA = 4;
  function halfKind(s, code) {
    if (code === 9 || code === 0xA0) return ALONE;
    if (code >= 0xFF61 && code <= 0xFF9F) return KANA;
    if (code >= 0x30 && code <= 0x39) return DIGIT;
    if (code >= 0x61 && code <= 0x7A) return SMALL;
    if (code >= 0x41 && code <= 0x5A) return ALONE;
    if (code < 0x7F) return SIGN;
    if (IS_CAPITAL.test(s)) return ALONE;
    if (IS_DIGIT.test(s)) return DIGIT;
    return IS_LETTER.test(s) ? SMALL : SIGN;
  }
  const together = (a, b) => a !== ALONE && b !== ALONE && a !== KANA && b !== KANA && (a === b || a === SIGN || b === SIGN);

  function layout(text, opts) {
    const rows = (opts && opts.rows) || 20;
    const pair = !opts || opts.pair !== false;
    const Model = root.CounterModel;
    const n = text.length;
    const most = n + (n >> 1) + 2;
    const starts = new Int32Array(most);
    const ends = new Int32Array(most);
    const hangs = new Int32Array(most);
    const from = new Int32Array(n + 2);
    const heads = new Int32Array(n + 2);
    const tails = new Int32Array(n + 2);
    const t = {};
    let cells = 0;
    let line = 0;
    let used = 0;
    let written = 0;
    let half = ALONE;
    let stop = false;
    let run = 0;
    let shout = false;

    const open = (at) => { line++; from[line] = cells; heads[line] = at; used = 0; half = ALONE; stop = false; run = 0; shout = false; };
    const put = (start, end, kind, isStop) => {
      if (used === COLS) { tails[line] = start; open(start); }
      starts[cells] = start;
      ends[cells] = end;
      hangs[cells] = -1;
      cells++;
      used++;
      half = kind;
      stop = isStop;
      written = line + 1;
    };

    Model.clusters(text, (start, end, code) => {
      if (code === NL) { tails[line] = start; open(end); return; }
      Model.traits(text, start, end, code, t);
      if (t.hidden) { if (used) ends[cells - 1] = end; return; }
      const char = end - start === 1 ? text[start] : text.slice(start, end);
      if (pair && stop && CLOSES.has(char)) { ends[cells - 1] = end; stop = false; half = ALONE; return; }
      const kind = t.full ? ALONE : halfKind(char, code);
      const opens = OPENS.has(char);
      if (shout && used < COLS && !t.space && !FOLLOWS.has(char)) { put(start, start, ALONE, false); run = 0; }
      shout = false;
      if (used && !opens && ((kind === KANA && half === KANA && MARKS.has(char)) || together(half, kind))) { ends[cells - 1] = end; half = ALONE; run = 0; return; }
      if (used === COLS && HANGS.has(char)) {
        if (hangs[cells - 1] < 0) hangs[cells - 1] = start;
        ends[cells - 1] = end;
        half = ALONE;
        stop = false;
        return;
      }
      if (opens && used === COLS - 1 && run < used) {
        const moved = run;
        const at = moved ? starts[cells - moved] : start;
        tails[line] = at;
        open(at);
        from[line] = cells - moved;
        used = moved;
        run = moved;
      }
      put(start, end, t.space ? ALONE : kind, char === '。');
      run = opens ? run + 1 : 0;
      shout = SHOUTS.has(char);
    });
    tails[line] = n;
    from[written] = cells;
    const lines = written;
    return { text, lines, rows, sheets: Math.ceil(lines / rows), full: Math.floor(lines / rows), rest: lines % rows, cells, starts, ends, hangs, from, heads, tails };
  }

  function line(text, g, n) {
    const out = [];
    if (n >= g.lines) return out;
    for (let i = g.from[n]; i < g.from[n + 1]; i++) {
      const cutAt = g.hangs[i] < 0 ? g.ends[i] : g.hangs[i];
      out.push({ at: g.starts[i], text: text.slice(g.starts[i], cutAt), hung: text.slice(cutAt, g.ends[i]) });
    }
    return out;
  }

  function lastBelow(list, from, to, value) {
    let a = from;
    let b = to - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (list[m] <= value) a = m; else b = m - 1;
    }
    return a;
  }

  function find(g, index) {
    if (!g.lines) return { line: 0, square: 0, sheet: 0 };
    const n = lastBelow(g.heads, 0, g.lines, index);
    const a = g.from[n];
    const b = g.from[n + 1];
    return { line: n, square: b > a ? lastBelow(g.starts, a, b, index) - a : 0, sheet: Math.floor(n / g.rows) };
  }

  function place(text, g, n, square) {
    if (n >= g.lines) return text.length;
    const cell = g.from[n] + square;
    return cell < g.from[n + 1] ? g.starts[cell] : g.tails[n];
  }

  const overAt = (g, sheets) => (g.lines > sheets * g.rows ? g.heads[sheets * g.rows] : -1);

  root.CounterPaper = { COLS, layout, line, find, place, overAt };
})(self);
