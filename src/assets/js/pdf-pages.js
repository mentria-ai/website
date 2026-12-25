const SPACE = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);

function latin(b, from, to) {
  let s = '';
  for (let i = from; i < to; i += 8192) s += String.fromCharCode(...b.subarray(i, Math.min(to, i + 8192)));
  return s;
}
function toBytes(s) {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
  return b;
}
function skipSpace(b, i) {
  while (i < b.length && SPACE.has(b[i])) i++;
  return i;
}
function skipToken(b, i) {
  while (i < b.length && !SPACE.has(b[i]) && !DELIM.has(b[i])) i++;
  return i;
}
function broken() { return new Error('unreadable object'); }
function skipDigits(b, i) {
  const from = i;
  while (b[i] >= 48 && b[i] <= 57) i++;
  return i > from ? i : -1;
}
function skipReference(b, i) {
  let p = skipDigits(b, i);
  if (p < 0 || !SPACE.has(b[p])) return -1;
  p = skipDigits(b, skipSpace(b, p));
  if (p < 0 || !SPACE.has(b[p])) return -1;
  p = skipSpace(b, p);
  const end = b[p + 1];
  return b[p] === 82 && (end === undefined || SPACE.has(end) || DELIM.has(end)) ? p + 1 : -1;
}
function skipText(b, i) {
  let depth = 0;
  for (; i < b.length; i++) {
    if (b[i] === 92) i++;
    else if (b[i] === 40) depth++;
    else if (b[i] === 41 && --depth === 0) return i + 1;
  }
  throw broken();
}
function skipValue(b, i) {
  const c = b[i];
  if (c === 60 && b[i + 1] === 60) return readDict(b, i).end;
  if (c === 60) { const e = b.indexOf(62, i); if (e < 0) throw broken(); return e + 1; }
  if (c === 40) return skipText(b, i);
  if (c === 47) return skipToken(b, i + 1);
  if (c === 91) {
    i = skipSpace(b, i + 1);
    while (b[i] !== 93) {
      if (i >= b.length) throw broken();
      i = skipSpace(b, skipValue(b, i));
    }
    return i + 1;
  }
  const ref = skipReference(b, i);
  if (ref > 0) return ref;
  const e = skipToken(b, i);
  if (e === i) throw broken();
  return e;
}
export function readDict(b, at) {
  if (b[at] !== 60 || b[at + 1] !== 60) throw broken();
  const keys = new Map();
  let i = skipSpace(b, at + 2);
  while (!(b[i] === 62 && b[i + 1] === 62)) {
    if (b[i] !== 47) throw broken();
    const key = i;
    i = skipToken(b, i + 1);
    const name = latin(b, key + 1, i);
    const from = skipSpace(b, i);
    const to = skipValue(b, from);
    keys.set(name, { key, from, to, text: () => latin(b, from, to) });
    i = skipSpace(b, to);
  }
  return { at, end: i + 2, keys };
}

function findObjects(b, wanted) {
  const found = new Map();
  for (let i = b.indexOf(60); i >= 0 && i < b.length - 1; i = b.indexOf(60, i + 1)) {
    if (b[i + 1] !== 60 || !SPACE.has(b[i - 1])) continue;
    const head = latin(b, Math.max(0, i - 24), i);
    const m = /(?:^|[\r\n])(\d+) 0 obj\s$/.exec(head);
    if (!m || !wanted.has(Number(m[1]))) continue;
    const num = Number(m[1]);
    let dict;
    try { dict = readDict(b, i); } catch (_) { continue; }
    if (!wanted.get(num)(dict)) continue;
    if (found.has(num)) throw broken();
    found.set(num, dict);
  }
  if (found.size !== wanted.size) throw broken();
  return found;
}

function rewritten(b, dict, set, drop) {
  const edits = [];
  for (const [name, value] of Object.entries(set)) {
    const at = dict.keys.get(name);
    if (!at) throw broken();
    edits.push({ from: at.from, to: at.to, value });
  }
  for (const name of drop) {
    const at = dict.keys.get(name);
    if (at && !(name in set)) edits.push({ from: at.key, to: at.to, value: '' });
  }
  edits.sort((x, y) => x.from - y.from);
  let out = '';
  let pos = dict.at;
  for (const e of edits) { out += latin(b, pos, e.from) + e.value; pos = e.to; }
  return out + latin(b, pos, dict.end);
}

function textBytes(b, from, to) {
  if (b[from] === 60) {
    const hex = latin(b, from + 1, to - 1).replace(/\s/g, '');
    return Uint8Array.from({ length: Math.ceil(hex.length / 2) }, (_, i) => parseInt((hex.substr(i * 2, 2) + '0').slice(0, 2), 16));
  }
  const out = [];
  const named = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 };
  for (let i = from + 1; i < to - 1; i++) {
    if (b[i] !== 92) { out.push(b[i]); continue; }
    i++;
    const octal = /^[0-7]{1,3}/.exec(latin(b, i, Math.min(i + 3, to - 1)));
    if (octal) { out.push(parseInt(octal[0], 8) & 255); i += octal[0].length - 1; }
    else if (b[i] === 13) { if (b[i + 1] === 10) i++; }
    else if (b[i] !== 10) out.push(named[b[i]] || b[i]);
  }
  return Uint8Array.from(out);
}
function readTrailer(b) {
  const tail = latin(b, Math.max(0, b.length - 64), b.length);
  const start = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail);
  if (!start) throw broken();
  const prev = Number(start[1]);
  const open = /^\s*\d+ 0 obj\s*/.exec(latin(b, prev, Math.min(b.length, prev + 40)));
  if (!open) throw broken();
  const trailer = readDict(b, prev + open[0].length);
  const get = (name) => { const v = trailer.keys.get(name); return v ? v.text() : ''; };
  if (get('Type') !== '/XRef') throw broken();
  const ref = (name) => Number((/^(\d+) 0 R$/.exec(get(name)) || [])[1]);
  return { trailer, prev, get, ref };
}

const OWN = ['CreationDate', 'Creator', 'Producer'];
async function lockedDetails(b, wanted) {
  const { trailer, ref } = readTrailer(b);
  const num = ref('Encrypt');
  const dict = findObjects(b, new Map([[num, (d) => d.keys.has('O') && d.keys.has('U')]])).get(num);
  const at = (d, k) => d.keys.get(k);
  const word = (k, or) => (at(dict, k) ? at(dict, k).text() : or);
  const bytes = (v) => textBytes(b, v.from, v.to);
  const V = Number(word('V', 0));
  let method = V < 4 ? 'V2' : '';
  if (V >= 4) {
    const filter = at(readDict(b, at(dict, 'CF').from), word('StrF', '/StdCF').slice(1));
    method = at(readDict(b, filter.from), 'CFM').text().slice(1);
  }
  const ids = trailer.keys.get('ID');
  const first = skipSpace(b, ids.from + 1);
  const { stringLock } = await import('/assets/js/pdf-lock.js');
  const seal = await stringLock({
    method,
    R: Number(word('R', 0)),
    bits: V === 1 ? 40 : V >= 4 ? 128 : Number(word('Length', 40)),
    P: Number(word('P', 0)),
    O: bytes(at(dict, 'O')),
    U: bytes(at(dict, 'U')),
    UE: at(dict, 'UE') && bytes(at(dict, 'UE')),
    id: textBytes(b, first, skipValue(b, first)),
    coverMeta: word('EncryptMetadata', 'true') !== 'false'
  });
  if (!seal) return {};
  const out = {};
  for (const k of OWN) {
    if (typeof wanted[k] !== 'string' || !wanted[k]) continue;
    const sealed = await seal(wanted[k], ref('Info'));
    out[k] = `<${Array.from(sealed, (v) => v.toString(16).padStart(2, '0')).join('')}>`;
  }
  return out;
}

export function amend(b, turns, details = {}) {
  const { trailer, prev, get, ref } = readTrailer(b);
  const size = Number(get('Size'));
  const info = ref('Info');
  const wanted = new Map();
  for (const num of turns.keys()) wanted.set(num, (d) => d.keys.has('Rotate') && d.keys.get('Type').text() === '/Page');
  if (info) wanted.set(info, (d) => !d.keys.has('Type'));
  const found = findObjects(b, wanted);

  const parts = [];
  const rows = [];
  let at = b.length;
  const put = (num, body) => {
    const chunk = toBytes(`${num} 0 obj\n${body}\nendobj\n`);
    rows.push([num, at]);
    parts.push(chunk);
    at += chunk.length;
  };
  for (const num of [...found.keys()].sort((x, y) => x - y)) {
    if (num === info) put(num, rewritten(b, found.get(num), details, ['Creator', 'Producer'].filter((k) => !details[k])));
    else put(num, rewritten(b, found.get(num), { Rotate: String(turns.get(num)) }, []));
  }
  rows.push([size, at]);
  const table = new Uint8Array(rows.length * 7);
  rows.forEach(([, off], k) => {
    table[k * 7] = 1;
    new DataView(table.buffer).setUint32(k * 7 + 1, off);
  });
  const keep = ['Root', 'Info', 'Encrypt', 'ID'].filter((n) => trailer.keys.has(n)).map((n) => `/${n} ${get(n)}`).join(' ');
  parts.push(
    toBytes(`${size} 0 obj\n<</Type /XRef /Size ${size + 1} /Prev ${prev} ${keep} /W [1 4 2] /Index [${rows.map(([n]) => `${n} 1`).join(' ')}] /Length ${table.length}>> stream\n`),
    table,
    toBytes(`\nendstream\nendobj\nstartxref\n${at}\n%%EOF\n`)
  );
  const out = new Uint8Array(b.length + parts.reduce((n, p) => n + p.length, 0));
  out.set(b);
  let pos = b.length;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}

const cant = () => Object.assign(new Error('cannot rewrite'), { code: 'cant' });

const DETAILS = ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate'];
function keepDetails(doc, { PDFDict, PDFName, PDFString, PDFHexString }, { info, metadata }) {
  const ctx = doc.context;
  let dict = ctx.lookup(ctx.trailerInfo.Info);
  if (!(dict instanceof PDFDict)) {
    dict = ctx.obj({});
    ctx.trailerInfo.Info = ctx.register(dict);
  }
  const text = (v) => (/^D:[\dZz+'-]+$/.test(v) ? PDFString.of(v) : PDFHexString.fromText(v));
  const from = { ...info, Title: info.Title || (metadata && metadata.get('dc:title')) };
  for (const k of DETAILS) {
    if (typeof from[k] === 'string' && from[k]) dict.set(PDFName.of(k), text(from[k]));
    else dict.delete(PDFName.of(k));
  }
  for (const [k, v] of Object.entries(info.Custom || {})) if (typeof v === 'string') dict.set(PDFName.of(k), text(v));
  dict.set(PDFName.of('ModDate'), PDFString.fromDate(new Date()));
  if (info.Language) doc.setLanguage(info.Language);
}
function keepMetadata(doc, { PDFName }, raw) {
  if (!raw || /pdf(a|ua)id:/.test(raw)) return;
  const stream = doc.context.stream(new TextEncoder().encode(raw), { Type: 'Metadata', Subtype: 'XML' });
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(stream));
}

export async function fieldNames(doc) {
  const all = await doc.getFieldObjects();
  return new Set(!all ? [] : all instanceof Map ? all.keys() : Object.keys(all));
}
export async function hidesLayers(doc, pages, marker) {
  const layers = await doc.getOptionalContentConfig({ intent: 'display' });
  const all = [...layers];
  if (!all.length || all.some(([, layer]) => !layer.visible)) return all.length > 0;
  for (const i of pages) {
    const { fnArray, argsArray } = await (await doc.getPage(i + 1)).getOperatorList();
    if (fnArray.some((fn, k) => fn === marker && argsArray[k][0] === 'OC' && !layers.isVisible(argsArray[k][1]))) return true;
  }
  return false;
}
async function countFields(doc, pages) {
  const all = await doc.getFieldObjects();
  if (!all) return 0;
  let n = 0;
  for (const list of all instanceof Map ? all.values() : Object.values(all)) for (const f of list) if (pages ? pages.has(f.page) : f.page >= 0) n++;
  return n;
}

async function copied({ lib, sources, entries }, details) {
  const L = await lib();
  const { PDFDocument, degrees } = L;
  const out = await PDFDocument.create({ updateMetadata: false });
  const pages = [];
  for (const s of new Set(entries.map((e) => e.s))) {
    let src;
    try { src = await PDFDocument.load(sources[s].bytes, { updateMetadata: false, parseSpeed: 1500 }); } catch (_) { throw cant(); }
    const at = entries.flatMap((e, k) => (e.s === s ? [k] : []));
    const got = await out.copyPages(src, at.map((k) => entries[k].i));
    at.forEach((k, n) => { pages[k] = got[n]; });
  }
  pages.forEach((p, k) => {
    if (entries[k].rot) p.setRotation(degrees(((p.getRotation().angle || 0) + entries[k].rot) % 360));
    out.addPage(p);
  });
  keepDetails(out, L, details);
  return out.save({ objectsPerTick: 1500 });
}

const shut = (doc) => { try { return doc.loadingTask.destroy(); } catch (_) { return null; } };

export async function composePages({ open, lib, sources, entries }) {
  const used = new Map();
  entries.forEach((e, at) => { if (!used.has(e.s)) used.set(e.s, []); used.get(e.s).push({ i: e.i, at }); });
  const main = used.has(0) ? 0 : entries[0].s;
  const infos = [...used].map(([s, list]) => {
    list.sort((x, y) => x.i - y.i);
    return { document: s === main ? null : sources[s].bytes, includePages: list.map((x) => x.i), pageIndices: list.map((x) => x.at) };
  });
  const details = await sources[main].doc.getMetadata();
  let fields = 0;
  for (const [s, list] of used) fields += await countFields(sources[s].doc, new Set(list.map((x) => x.i)));
  const raw = await sources[main].doc.extractPages(infos);
  if (!raw) return { bytes: await copied({ lib, sources, entries }, details), lost: fields };

  const turns = new Map();
  let locked = false;
  const made = await open(raw);
  try {
    if (made.numPages !== entries.length) throw broken();
    fields -= await countFields(made);
    locked = !!(await made.getMetadata()).info.EncryptFilterName;
    for (let k = 0; k < entries.length; k++) {
      if (!entries[k].rot) continue;
      const page = await made.getPage(k + 1);
      turns.set(k, { num: page.ref.num, angle: (page.rotate + entries[k].rot) % 360 });
    }
  } finally { await shut(made); }

  const own = locked ? await lockedDetails(raw, details.info).catch(() => ({})) : {};
  const update = (info) => {
    try { return amend(raw, new Map([...turns.values()].map((t) => [t.num, t.angle])), info); }
    catch (e) { if (turns.size) throw locked ? cant() : e; return raw; }
  };
  const rebuild = async () => {
    const L = await lib();
    const doc = await L.PDFDocument.load(raw, { updateMetadata: false, parseSpeed: 1500 });
    const pages = doc.getPages();
    for (const [k, t] of turns) pages[k].setRotation(L.degrees(t.angle));
    keepDetails(doc, L, details);
    if (used.size === 1) keepMetadata(doc, L, details.metadata && details.metadata.getRaw());
    return doc.save({ objectsPerTick: 1500 });
  };
  let bytes = locked ? update(own) : await rebuild().catch(() => update({}));

  const proven = async () => {
    const last = await open(bytes);
    try {
      if (last.numPages !== entries.length) throw broken();
      for (const [k, t] of turns) if ((await last.getPage(k + 1)).rotate !== t.angle) throw broken();
      return (await last.getMetadata()).info;
    } finally { await shut(last); }
  };
  const now = await proven();
  const kept = Object.keys(own).every((k) => now[k] === details.info[k]) && ['Creator', 'Producer'].every((k) => own[k] || !now[k]);
  if (locked && !kept) { bytes = update({}); await proven(); }
  return { bytes, lost: Math.max(0, fields) };
}
