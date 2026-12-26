(() => {
  'use strict';
  const MOST = 500;
  const LONG = 60;
  const HUES = 6;
  const ALIKE = [3, 5];
  const CAP = 432;
  const SAFE = { data: 300000, bytes: 131072 };
  const TURNS = {
    short: { ms: 2000, up: 300, p: 1.2, far: 480 },
    normal: { ms: 5000, up: 450, p: 1.8 },
    long: { ms: 10000, up: 600, p: 1.8 }
  };
  const BREAKS = /\r\n|[\n\r\u000b\u000c\u0085\u2028\u2029]/;
  const HIDDEN = /[\u0000-\u0008\u000e-\u001f\u007f-\u0084\u0086-\u009f\u00ad\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
  const UNSEEN = /^[\s\u115f\u1160\u200c\u200d\u2800\u3164\ufe0e\ufe0f\uffa0]*$/;
  const BULLET = /^\s*(?:[\u2022\u2023\u2043\u25e6\u2219\u25cf\u25cb\u25a0\u25a1\u25aa\u25ab\u00b7\u30fb\u2610\u2611]\s*|[-*\u2013\u2014\u2212]\s+)(?=\S)/;
  const HEADING = /^(first ?name|full ?name|last ?name|names?|student|pupil|player|nombres?|apellidos?|alumn[oa]s?|nomes?|alun[oa]s?|pr[ée]noms?|noms?|[ée]l[èe]ves?|名前|氏名|生徒|名)$/i;

  const mod = (x) => ((x % 360) + 360) % 360;
  const random = () => crypto.getRandomValues(new Uint32Array(1))[0];

  function draw(n, next = random) {
    if (!(n >= 1)) throw new RangeError('nothing to draw from');
    const even = 4294967296 - (4294967296 % n);
    let x = next();
    while (x >= even) x = next();
    return x % n;
  }
  const spot = (next = random) => 0.1 + 0.8 * (next() / 4294967296);

  const rest = (n, i, s) => mod(-(i + s) * 360 / n);
  const under = (rot, n) => Math.min(n - 1, Math.floor(mod(-rot) * n / 360));
  const edges = (a, b, n) => (n > 1 ? Math.floor(b * n / 360) - Math.floor(a * n / 360) : 0);

  function turn({ from, n, i, spot: s, length }) {
    const kind = TURNS[length] || TURNS.normal;
    const start = mod(from);
    const reach = (ms) => (kind.up / 2 + (ms - kind.up) / (kind.p + 1)) / 1000;
    const far = kind.far || CAP * reach(kind.ms);
    const gap = mod(rest(n, i, s) - start);
    const way = gap + 360 * Math.floor((far - gap) / 360);
    const ms = Math.max(kind.ms, kind.up + (way / CAP * 1000 - kind.up / 2) * (kind.p + 1));
    const top = way / reach(ms);
    const to = start + way;
    const slow = ms - kind.up;
    return {
      from: start, to, ms,
      at(t) {
        if (t <= 0) return start;
        if (t >= ms) return to;
        if (t < kind.up) {
          const u = t / kind.up;
          return start + top * kind.up / 1000 * (u * u * u - u * u * u * u / 2);
        }
        return to - top * slow / 1000 / (kind.p + 1) * Math.pow(1 - (t - kind.up) / slow, kind.p + 1);
      },
      speed(t) {
        if (t <= 0 || t >= ms) return 0;
        if (t < kind.up) { const u = t / kind.up; return top * u * u * (3 - 2 * u); }
        return top * Math.pow(1 - (t - kind.up) / slow, kind.p);
      }
    };
  }

  function beside(hues, i) {
    const n = hues.length;
    if (n <= HUES) return hues.filter((h, j) => j !== i && h !== null);
    return [-2, -1, 1, 2].map((d) => hues[(i + d + n) % n]).filter((h) => h !== null);
  }
  function tint(given) {
    const hues = [...given];
    const n = hues.length;
    const pick = (i) => {
      const taken = beside(hues, i);
      const last = hues[(i - 1 + n) % n];
      const first = n > 1 && i > 0 && last !== null ? last + 1 : 0;
      const free = Array.from({ length: HUES }, (_, k) => (first + k) % HUES).filter((h) => !taken.includes(h));
      const next = [last, hues[(i + 1) % n]];
      return free.find((h) => !next.some((x) => ALIKE.includes(h) && ALIKE.includes(x) && x !== h)) ?? free[0] ?? first % HUES;
    };
    for (let i = 0; i < n; i++) if (hues[i] === null) hues[i] = pick(i);
    for (let i = n - 1; i >= 0; i--) if (n > 1 && beside(hues, i).includes(hues[i])) hues[i] = pick(i);
    return hues;
  }

  function clip(text) {
    let t = String(text).replace(HIDDEN, '').replace(/\s+/g, ' ').trim();
    if (UNSEEN.test(t)) return '';
    if (t.length <= LONG) return t;
    const signs = [...t];
    if (signs.length <= LONG) return t;
    t = signs.slice(0, LONG).join('');
    return t.replace(/[\u200d\ufe0f]+$/, '').trim();
  }
  function gather(list) {
    const all = list.map(clip).filter(Boolean);
    return { items: all.slice(0, MOST), out: Math.max(0, all.length - MOST) };
  }
  const lines = (text) => gather(String(text).split(BREAKS));

  function cells(text, sep) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
      else if (sep && c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    row.push(cell);
    rows.push(row);
    return rows.map((r) => r.map(clip)).filter((r) => r.some(Boolean));
  }

  function digest(raw, { csv = false } = {}) {
    const given = String(raw).replace(/\ufeff/g, '').split(BREAKS);
    const said = given.filter((l) => clip(l));
    const listed = said.length > 1 && HEADING.test(clip(said[0])) ? said.slice(1) : said;
    const text = (listed.length && listed.every((l) => BULLET.test(l)) ? given.map((l) => l.replace(BULLET, '')) : given).join('\n');
    const full = text.split('\n').filter((l) => clip(l));
    if (full.length === 1) {
      const sep = ['\t', ';', '、', ',', '，'].find((s) => full[0].includes(s));
      return gather(sep ? cells(full[0], sep)[0] || [] : csv ? cells(full[0], '')[0] : full);
    }
    for (const sep of ['\t', ';', ',']) {
      if (!text.includes(sep)) continue;
      const rows = cells(text, sep);
      const width = Math.max(...rows.map((r) => r.length));
      const same = rows.filter((r) => r.length === width).length;
      if (width < 2 || rows.length < 2 || same < rows.length * (csv ? 0.5 : 1)) continue;
      const named = rows[0].findIndex((c) => HEADING.test(c));
      const wordy = Array.from({ length: width }, (_, i) => rows.slice(1).filter((r) => /\p{L}{2}/u.test(r[i] || '')).length);
      const pick = named >= 0 ? named : Math.max(0, wordy.findIndex((w) => w >= rows.length / 2));
      const both = wordy.flatMap((w, i) => (w >= rows.length / 2 ? [i] : []));
      return { rows, sep, width, heading: named >= 0, pick, pair: both.length > 1 ? both.slice(0, 2) : null };
    }
    const list = csv ? cells(text, '').map((r) => r[0]) : full;
    if (list.length > 1 && HEADING.test(clip(list[0]))) list.shift();
    if (csv) return gather(list);
    const numbered = /^\s*\d{1,4}[.)．）]\s*(?=[^\d\s])/;
    return gather(list.every((l) => numbered.test(l)) ? list.map((l) => l.replace(numbered, '')) : list);
  }
  function column({ rows, sep }, i, heading) {
    const body = heading ? rows.slice(1) : rows;
    return gather(body.map((r) => (Array.isArray(i) ? i.map((c) => r[c]).filter(Boolean).join(' ') : i < 0 ? r.filter(Boolean).join(sep === '\t' ? ' ' : `${sep} `) : r[i] || '')));
  }

  function numbers(from, to) {
    const ends = [from, to].map((x) => (typeof x === 'string' && x.trim() ? Number(x) : x));
    if (!ends.every((x) => Number.isInteger(x) && Math.abs(x) <= 1e9)) return null;
    const lo = Math.min(...ends);
    const n = Math.abs(ends[1] - ends[0]) + 1;
    return n > MOST ? null : Array.from({ length: n }, (_, i) => String(lo + i));
  }
  const key = (name) => name.normalize('NFC');
  function repeats(list) {
    const seen = new Map();
    const items = list.filter((name) => {
      const k = key(name);
      seen.set(k, (seen.get(k) || 0) + 1);
      return seen.get(k) === 1;
    });
    return { count: [...seen.values()].filter((c) => c > 1).length, items };
  }

  function fresh(names, { name = '', list = null, kind = 'own' } = {}) {
    const items = names.slice(0, MOST);
    return { v: 1, name, list, kind, items, hues: tint(items.map(() => null)), won: [], hit: null, rot: items.length ? rest(items.length, 0, 0.5) : 0, k: 0 };
  }
  function carry(state, names) {
    const { items, hues } = state;
    const out = names.map(() => null);
    let a = 0;
    while (a < items.length && a < names.length && items[a] === names[a]) { out[a] = hues[a]; a++; }
    let z = 0;
    while (z < items.length - a && z < names.length - a && items[items.length - 1 - z] === names[names.length - 1 - z]) { out[names.length - 1 - z] = hues[items.length - 1 - z]; z++; }
    const spare = new Map();
    for (let i = a; i < items.length - z; i++) spare.set(items[i], [...(spare.get(items[i]) || []), hues[i]]);
    for (let i = a; i < names.length - z; i++) { const held = spare.get(names[i]); if (held && held.length) out[i] = held.shift(); }
    return tint(out);
  }
  function trace(old, names, i) {
    let a = 0;
    while (a < old.length && a < names.length && old[a] === names[a]) a++;
    if (i < a) return i;
    let z = 0;
    while (z < old.length - a && z < names.length - a && old[old.length - 1 - z] === names[names.length - 1 - z]) z++;
    if (i >= old.length - z) return names.length - (old.length - i);
    const at = names.indexOf(old[i], a);
    if (at >= 0 && at < names.length - z) return at;
    return old.length === names.length && a + z === old.length - 1 ? i : -1;
  }
  const replaces = (old, names) => old.length > 1 && names.length > 0 && !names.some((n) => old.includes(n));
  function retype(state, names) {
    const items = names.slice(0, MOST);
    const next = { ...state, kind: 'own', items, hues: carry(state, items), hit: null };
    const i = state.hit ? trace(state.items, items, state.hit.i) : -1;
    if (i < 0 || !items.length) return next;
    const { k } = state.hit;
    return { ...next, hit: { i, k }, rot: under(state.rot, items.length) === i ? state.rot : rest(items.length, i, 0.5), won: state.won.map((w) => (w.k === k ? { ...w, n: items[i] } : w)) };
  }
  const order = (state, names) => ({ ...state, items: [...names], hues: tint(names.map(() => null)), hit: null });

  function drawn(state, i, rot) {
    const k = state.k + 1;
    return { ...state, k, rot, hit: { i, k }, won: [...state.won, { k, n: state.items[i], h: state.hues[i], at: i, out: false }] };
  }
  const keep = (state) => (state.hit ? { ...state, hit: null } : state);
  const onWheel = (state, name) => state.items.reduce((n, x) => n + (key(x) === name ? 1 : 0), 0);
  function kin(state) {
    const groups = new Map();
    state.won.forEach((w) => { if (w.out) groups.set(key(w.n), [...(groups.get(key(w.n)) || []), w]); });
    return [...groups].map(([name, outs]) => {
      const on = onWheel(state, name);
      const left = Math.min(...outs.map((w) => w.left));
      return { left: Math.max(left, on), off: outs.slice(0, Math.max(0, outs.length - Math.max(0, on - left))) };
    });
  }
  function away(state) {
    const off = new Set(kin(state).flatMap((g) => g.off));
    return state.won.filter((w) => off.has(w));
  }
  const home = ({ left, ...w }) => ({ ...w, out: false });
  function settle(state) {
    if (!state.won.some((w) => w.out)) return state;
    const left = new Map(kin(state).flatMap((g) => g.off.map((w) => [w, g.left])));
    return { ...state, won: state.won.map((w) => (left.has(w) ? { ...w, left: left.get(w) } : w.out ? home(w) : w)) };
  }
  function take(given) {
    if (!given.hit) return given;
    const state = settle(given);
    const { i, k } = state.hit;
    const name = key(state.items[i]);
    const like = (w) => w.out && key(w.n) === name;
    const other = state.won.find(like);
    const left = (other ? other.left : onWheel(state, name)) - 1;
    const without = (list) => list.filter((_, j) => j !== i);
    const items = without(state.items);
    return {
      ...state, items, hues: tint(without(state.hues)), hit: null,
      rot: items.length ? mod(-i * 360 / items.length) : 0,
      won: state.won.map((w) => (w.k === k ? { ...w, at: i, out: true, left } : like(w) ? { ...w, left } : w))
    };
  }
  function back(given, k) {
    const state = settle(given);
    const w = state.won.find((x) => x.k === k);
    if (!w || !w.out || state.items.length >= MOST) return given;
    const at = Math.min(w.at, state.items.length);
    const put = (list, x) => [...list.slice(0, at), x, ...list.slice(at)];
    const items = put(state.items, w.n);
    const hit = state.hit && { ...state.hit, i: state.hit.i + (at <= state.hit.i ? 1 : 0) };
    const won = state.won.map((x) => (x.k === k ? home(x) : x.out && key(x.n) === key(w.n) ? { ...x, left: x.left + 1 } : x));
    return { ...state, items, hues: tint(put(state.hues, state.hues.length ? w.h : null)), hit, rot: hit ? rest(items.length, hit.i, 0.5) : state.rot, won };
  }
  const gone = (state) => away(state).reverse();
  const backAll = (state) => gone(state).reduce((s, w) => back(s, w.k), settle(state));
  const whole = (state) => gone(state).reduce((list, w) => { const at = Math.min(w.at, list.length); return [...list.slice(0, at), w.n, ...list.slice(at)]; }, state.items).slice(0, MOST);
  function clearWon(given) {
    const state = backAll(given);
    return { ...state, won: state.won.filter((w) => w.out), hit: null };
  }

  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const word = (v) => (typeof v === 'string' ? clip(v) : '');
  const hue = (v) => (Number.isInteger(v) && v >= 0 && v < HUES ? v : null);

  function read(raw) {
    if (!isObject(raw) || raw.v !== 1 || !Array.isArray(raw.items)) return null;
    const pairs = raw.items.map((n, i) => [word(n), hue(Array.isArray(raw.hues) ? raw.hues[i] : null)]).filter(([n]) => n).slice(0, MOST);
    const items = pairs.map(([n]) => n);
    const seen = new Set();
    const won = (Array.isArray(raw.won) ? raw.won : []).filter((w) => isObject(w) && word(w.n)).map((w, i) => {
      let k = Number.isInteger(w.k) && w.k > 0 && !seen.has(w.k) ? w.k : i + 1;
      while (seen.has(k)) k++;
      seen.add(k);
      const n = word(w.n);
      const out = w.out === true;
      return { k, n, h: hue(w.h) ?? 0, at: Number.isInteger(w.at) && w.at >= 0 ? w.at : 0, out, ...(out ? { left: Number.isInteger(w.left) && w.left >= 0 ? w.left : onWheel({ items }, key(n)) } : {}) };
    });
    const top = Math.max(0, ...won.map((w) => w.k));
    const rot = Number.isFinite(raw.rot) ? mod(raw.rot) : 0;
    const hit = isObject(raw.hit) && won.some((w) => w.k === raw.hit.k && !w.out) && Number.isInteger(raw.hit.i) && raw.hit.i >= 0 && raw.hit.i < items.length ? { i: raw.hit.i, k: raw.hit.k } : null;
    return {
      v: 1, name: word(raw.name), list: typeof raw.list === 'string' ? raw.list : null, kind: ['own', 'sample', 'start'].includes(raw.kind) ? raw.kind : 'own',
      items, hues: tint(pairs.map(([, h]) => h)), won, hit, rot: hit && under(rot, items.length) !== hit.i ? rest(items.length, hit.i, 0.5) : rot, k: Math.max(top, Number.isInteger(raw.k) ? raw.k : 0)
    };
  }
  function readList(raw) {
    if (!isObject(raw) || raw.v !== 1 || !Array.isArray(raw.items)) return null;
    const items = raw.items.map(word).filter(Boolean).slice(0, MOST);
    return items.length ? { name: word(raw.name), items, at: Number.isFinite(raw.at) ? raw.at : 0 } : null;
  }
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const fold = (name) => key(name).toLocaleLowerCase();
  const named = (lists, name, but = null) => lists.find((l) => l.id !== but && fold(l.name) === fold(name)) || null;
  function another(lists, name) {
    for (let n = 2; ; n++) {
      const next = `${[...name].slice(0, LONG - String(n).length - 1).join('').trim()} ${n}`;
      if (!named(lists, next)) return next;
    }
  }
  function losable(state, lists) {
    if (state.won.length) return true;
    if (!state.items.length || state.kind !== 'own') return false;
    return !lists.some((l) => same(l.items, state.items));
  }
  function oldOptions(raw) {
    if (!Array.isArray(raw)) return null;
    const list = raw.map(word).filter(Boolean).slice(0, MOST);
    return list.length > 1 ? list : null;
  }

  const fail = (code) => Object.assign(new Error(code), { code });
  function toText(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function toBytes(text) {
    const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes;
  }
  async function through(bytes, stream, most) {
    const pen = stream.writable.getWriter();
    pen.write(bytes).catch(() => {});
    pen.close().catch(() => {});
    const reader = stream.readable.getReader();
    const parts = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > most) { reader.cancel().catch(() => {}); throw fail('big'); }
      parts.push(value);
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const part of parts) { all.set(part, at); at += part.length; }
    return all;
  }
  async function pack({ name, items }, { plain = false } = {}) {
    const bytes = new TextEncoder().encode(JSON.stringify({ t: name, e: items }));
    if (!plain && typeof CompressionStream === 'function') {
      try { return `1.${toText(await through(bytes, new CompressionStream('deflate-raw'), Infinity))}`; } catch (_) { return `0.${toText(bytes)}`; }
    }
    return `0.${toText(bytes)}`;
  }
  async function unpack(data) {
    const [, kind, body] = /^(\d+)\.([\s\S]*)$/.exec(String(data)) || [];
    if (kind === undefined) throw fail('cut');
    if (kind !== '0' && kind !== '1') throw fail('new');
    if (body.length > SAFE.data) throw fail('big');
    if (kind === '1' && typeof DecompressionStream !== 'function') throw fail('new');
    let found = null;
    try {
      let bytes = toBytes(body);
      if (kind === '1') bytes = await through(bytes, new DecompressionStream('deflate-raw'), SAFE.bytes);
      if (bytes.length > SAFE.bytes) throw fail('big');
      found = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch (e) { throw e && e.code === 'big' ? e : fail('cut'); }
    if (!isObject(found) || !Array.isArray(found.e)) throw fail('cut');
    const items = found.e.slice(0, MOST * 2).map(word).filter(Boolean).slice(0, MOST);
    if (!items.length) throw fail('cut');
    return { name: word(found.t), items };
  }
  function oldLink(search) {
    const list = new URLSearchParams(search).getAll('o').map(clip).filter(Boolean).slice(0, MOST);
    return list.length ? list : null;
  }
  function fromHash(hash) {
    const found = /^#w=([^&]+)/.exec(hash || '');
    return found ? found[1] : null;
  }

  window.WheelModel = {
    MOST, LONG, HUES, TURNS, SAFE, mod, draw, spot, rest, under, edges, turn, tint, clip, lines, digest, column, numbers, repeats,
    fresh, retype, replaces, order, drawn, keep, take, back, away, backAll, whole, clearWon, read, readList, named, another, losable, oldOptions, pack, unpack, oldLink, fromHash
  };
})();
