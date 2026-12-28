import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { hkdfSync, createHmac } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');
const tmp = mkdtempSync(join(tmpdir(), 'comms-check-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));

const stubs = {
  '/assets/js/mentria-unlock.js': [
    'export const ready = async () => {};',
    'export const enabled = () => !!globalThis.__kr;',
    "export const state = () => { const k = globalThis.__kr; return { enabled: !!k, setUp: !!k, unlocked: !!(k && k.unlocked), linked: k ? (k.linked || ['identity']) : [] }; };",
    "export const secrets = async (name) => { const k = globalThis.__kr; if (!k || !k.unlocked || name !== 'identity') return []; k.calls.secrets++; return (k.secrets || []).map((b, i) => ({ id: 'e' + i, bytes: new Uint8Array(b) })); };"
  ],
  '/assets/js/mentria-unlock-ui.js': [
    'export const showLaunch = async () => { const k = globalThis.__kr; if (!k) return; k.calls.showLaunch++; if (k.onLaunch) k.onLaunch(); };'
  ]
};
const stubUrls = {};
for (const [spec, lines] of Object.entries(stubs)) {
  const file = join(tmp, spec.split('/').pop());
  writeFileSync(file, lines.join('\n'));
  stubUrls[spec] = pathToFileURL(file).href;
}
const hooksPath = join(tmp, 'hooks.mjs');
writeFileSync(hooksPath, [
  "let root = '';",
  'let stubs = {};',
  'export async function initialize(data) { root = data.root; stubs = data.stubs; }',
  'export async function resolve(specifier, context, next) {',
  "  if (stubs[specifier]) return { url: stubs[specifier], format: 'module', shortCircuit: true };",
  "  if (specifier.startsWith('/assets/')) return { url: root + specifier, format: 'module', shortCircuit: true };",
  '  return next(specifier, context);',
  '}'
].join('\n'));
register(pathToFileURL(hooksPath).href, import.meta.url, { data: { root: pathToFileURL(join(repo, 'src')).href, stubs: stubUrls } });

class MemoryStorage {
  constructor() { this.map = new Map(); }
  get length() { return this.map.size; }
  key(i) { const k = Array.from(this.map.keys())[i]; return k === undefined ? null : k; }
  getItem(k) { return this.map.has(String(k)) ? this.map.get(String(k)) : null; }
  setItem(k, v) { this.map.set(String(k), String(v)); }
  removeItem(k) { this.map.delete(String(k)); }
  clear() { this.map.clear(); }
}
const ls = new MemoryStorage();
Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });
globalThis.window = globalThis;

const eq = (a, b) => assert.equal(a, b);
const deepEq = (a, b) => assert.deepEqual(a, b);
const ok = (v) => assert.ok(v);
const no = (v) => assert.ok(!v);

const need = async (path) => {
  try { return await import(path); }
  catch (e) { return new Proxy({}, { get(_, k) { if (k === 'then') return undefined; throw e; } }); }
};

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

const W = await need('/assets/js/comms/wire.js');
const I = await need('/assets/js/comms/identity.js');
const C = await need('/assets/js/comms/cards.js');
const H = await need('/assets/js/comms/threads.js');
const M = await need('/assets/js/comms/mention.js');
const A = await need('/assets/js/comms/ai-thread.js');
const L = await need('/assets/js/comms/location.js');
vm.runInThisContext(readFileSync(join(repo, 'src/assets/js/comms/media-format.js'), 'utf8'), { filename: 'media-format.js' });
const MF = globalThis.MentriaMediaFormat;
const F = await need('/assets/js/comms/files.js');
const SH = await need('/assets/js/comms/sheet.js');
const SF = await need('/assets/js/comms/self.js');
const RM = await need('/assets/js/comms/rooms.js');
const SG = await need('/assets/js/comms/sign.js');
const IV = await need('/assets/js/comms/invite.js');
const MB = await need('/assets/js/comms/members.js');
const BR = await need('/assets/js/comms/bridge.js');
const AV = await need('/assets/js/comms/agent-view.js');
const CIDM = await need('/assets/js/mentria-comms-id.js');
const DK = await need('/assets/js/comms/devkey.js');
const DV = await need('/assets/js/comms/devices.js');
const VEC = JSON.parse(readFileSync(join(repo, 'scripts/fixtures/sig-vector.json'), 'utf8'));

const FIX = {
  key: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=',
  topic: '6KIivZnJHh7w2Gas0N2XB9wOaCMAbsbyBJtQgSg2Sbg',
  enc: { v: 1, iv: 'Cq2ez/1WmnLvosqO', ct: 'Y3v63BU027prfBC19//lBA9ZvrEECRBR0a4TegW+2R8=' },
  pack: '{"v":2,"t":"hi","sfp":"A","sfp2":"B"}'
};

const KEYRING_VAULT = 'mentria.store.keyring.vault';
const fakeIdentity = ({ unlocked = false, deviceOpens = false, linked = false, setUp = true } = {}) => {
  delete globalThis.__kr;
  ls.removeItem(KEYRING_VAULT);
  const f = { calls: { tryDeviceUnlock: 0, openLinked: 0 }, secret: new Uint8Array(32).fill(5), open: unlocked };
  window.MentriaIdentity = {
    isSetUp: () => setUp,
    isUnlocked: () => f.open,
    getSecret: () => { if (!f.open) throw new Error('locked'); return f.secret; },
    tryDeviceUnlock: async () => { f.calls.tryDeviceUnlock++; if (deviceOpens) f.open = true; return deviceOpens; },
    openLinked: async (list) => { f.calls.openLinked++; if (linked && list.length) { f.open = true; return 0; } throw new Error('locked'); },
    lock: () => { f.open = false; }
  };
  return f;
};
const fakeKeyring = ({ unlocked = false, secrets = [], linked = ['identity'], onLaunch = null } = {}) => {
  ls.setItem(KEYRING_VAULT, '{"v":1}');
  globalThis.__kr = { unlocked, secrets, linked, onLaunch, calls: { secrets: 0, showLaunch: 0 } };
  return globalThis.__kr;
};

check('wire: topic is unchanged', async () => eq(await W.chatTopicFor('mentria-test-room', FIX.key), FIX.topic));
check('wire: golden ciphertext still opens', async () => eq(await W.decryptText(await W.deriveKey(FIX.key), FIX.enc), 'golden plaintext'));
check('wire: pack keeps both fingerprints', () => { const s = W.packChatPlain('hi', { fp: 'B', legacyFp: 'A' }); eq(s, FIX.pack); deepEq(JSON.parse(s), { v: 2, t: 'hi', sfp: 'A', sfp2: 'B' }); });
check('wire: pack drops a repeated fingerprint', () => deepEq(JSON.parse(W.packChatPlain('hi', { fp: 'A', legacyFp: 'A' })), { v: 2, t: 'hi', sfp: 'A' }));
check('wire: unpack reads what pack wrote', () => eq(W.unpackChatPlain(W.packChatPlain('hi', { fp: 'B', legacyFp: 'A' })).text, 'hi'));
check('wire: invite links are not rooms', () => eq(W.parseHash('#:i1.abc').room, null));
check('wire: a room link survives format and parse', () => eq(W.parseHash(W.formatHash('r1', 'k1')).room, 'r1'));

check('identity: an open identity skips device unlock', async () => { const f = fakeIdentity({ unlocked: true }); ok(await I.openQuietly()); eq(f.calls.tryDeviceUnlock, 0); });
check('identity: device unlock comes before the keyring', async () => { const f = fakeIdentity({ deviceOpens: true }); ok(await I.openQuietly()); eq(f.calls.openLinked, 0); });
check('identity: keyring secrets open a linked identity', async () => { const f = fakeIdentity({ linked: true }); fakeKeyring({ unlocked: true, secrets: [new Uint8Array(32).fill(3)] }); ok(await I.openQuietly()); eq(f.calls.openLinked, 1); });
check('identity: without a keyring only Comms can unlock', async () => { fakeIdentity({}); eq(await I.askToOpen(), 'elsewhere'); });
check('identity: a linked identity asks the one unlock', async () => { fakeIdentity({ linked: true }); const k = fakeKeyring({ secrets: [new Uint8Array(32).fill(3)], onLaunch: () => { k.unlocked = true; } }); eq(await I.askToOpen(), 'open'); eq(k.calls.showLaunch, 1); });
check('identity: closing the unlock leaves the chat unsaved', async () => { const f = fakeIdentity({ linked: true }); const k = fakeKeyring({ secrets: [new Uint8Array(32).fill(3)] }); eq(await I.askToOpen(), 'cancelled'); eq(k.calls.showLaunch, 1); eq(f.calls.openLinked, 0); });
check('identity: a lock in another tab closes this page too', async () => { const f = fakeIdentity({ unlocked: true, linked: true }); fakeKeyring({ unlocked: false }); eq(await I.stillOpen(), false); eq(f.open, false); });
check('identity: an open keyring keeps the page open', async () => { const f = fakeIdentity({ unlocked: true, linked: true }); fakeKeyring({ unlocked: true }); eq(await I.stillOpen(), true); eq(f.open, true); });
check('identity: secretCopy is a copy', () => { const f = fakeIdentity({ unlocked: true }); const s = I.secretCopy(); s[0] = 99; ok(f.secret[0] !== 99); });

check('render: a bare link stops before the comma', () => deepEq(C.findLinks('see https://example.com/a, ok').map((l) => l.href), ['https://example.com/a']));
check('render: www links get https', () => deepEq(C.findLinks('www.example.com').map((l) => l.href), ['https://www.example.com']));
check('render: balanced parentheses stay', () => deepEq(C.findLinks('(https://en.wikipedia.org/wiki/A_(b))').map((l) => l.href), ['https://en.wikipedia.org/wiki/A_(b)']));
check('render: only web and mail links', () => { ok(C.allowedHref('https://x.y')); ok(C.allowedHref('mailto:a@b.c')); no(C.allowedHref(' JavaScript:alert(1)')); no(C.allowedHref('tel:123')); no(C.allowedHref('/relative')); no(C.allowedHref('data:text/html,x')); });
check('render: no lookbehind, so older Safari can parse the modules', () => { const dir = join(repo, 'src/assets/js/comms'); for (const f of readdirSync(dir)) no(/\(\?<[=!]/.test(readFileSync(join(dir, f), 'utf8')), f); });
check('render: an email domain is not linked', () => deepEq(C.findLinks('write to a@www.example.com or b.www.example.org'), []));
check('render: outside images are spotted', () => { ok(C.isOutsideImage('https://t.example/p.gif', 'https://mentria.ai')); no(C.isOutsideImage('data:image/png;base64,AAAA', 'https://mentria.ai')); no(C.isOutsideImage('https://mentria.ai/assets/x.png', 'https://mentria.ai')); });

const SRC = {
  requests: [{ fp: 'fp-req', name: 'Req' }],
  contacts: [{ fp: 'fp-sam', name: 'Sam' }, { fp: 'fp-noor', name: 'Noor' }],
  rooms: [{ room: 'trip', key: 'k1', label: 'Trip' }],
  threads: [
    { id: 'dm-sam', kind: 'dm', title: 'Sam', meta: { fp: 'fp-sam' }, updatedAt: 300, preview: 'see you at 9' },
    { id: 'trip', kind: 'room', title: 'Trip', meta: {}, updatedAt: 200, preview: 'tickets booked' },
    { id: 'ai-1', kind: 'model', title: 'Explain ternary weights', meta: { tool: 'ai-chat' }, updatedAt: 250, preview: 'They store energy in their neck tendons' }
  ],
  unread: { 'fp-sam': { n: 2 } }
};
check('home: requests stay on top', () => eq(H.homeRows(SRC, { filter: 'all', query: '' })[0].kind, 'request'));
check('home: newest activity first', () => deepEq(H.homeRows(SRC, { filter: 'people', query: '' }).filter((r) => r.kind !== 'request').map((r) => r.key), ['fp-sam', 'room:trip', 'fp-noor']));
check('home: the AI filter keeps AI chats only', () => ok(H.homeRows(SRC, { filter: 'ai', query: '' }).every((r) => r.kind === 'ai')));
const LAST = { home: { last: { photo: 'Photo', photos: '{n} photos', video: 'Video', videos: '{n} videos', file: 'File', files: '{n} files', items: '{n} items', game: '{game} invite' } } };
check('home: the last message says what it is, in this page\'s words', () => {
  const line = (parts) => H.messageLine(parts, LAST, { chess: 'Chess' });
  const pic = { type: 'image', ref: 'a' }, film = { type: 'video', ref: 'b' }, doc = { type: 'file', ref: 'c', name: '2. plan_for_june.txt' };
  eq(line([doc]), '2. plan_for_june.txt');
  eq(line([{ type: 'file', ref: 'c' }]), 'File');
  eq(line([pic]), 'Photo');
  eq(line([{ type: 'album', aid: 'x', n: 3, items: [pic, pic, pic] }]), '3 photos');
  eq(line([{ type: 'album', aid: 'x', n: 2, items: [pic, film] }]), '2 items');
  eq(line([{ type: 'text', text: 'look\nhere' }, pic]), 'Photo · look here');
  eq(line([{ type: 'game', m: 'table', g: 'chess', tk: 't' }]), 'Chess invite');
  eq(line([{ type: 'game', m: 'table', g: 'other', tk: 't' }]), '');
  eq(line([{ type: 'text', text: 'hi' }]), '');
  eq(line([{ type: 'unknown' }, pic]), '');
  eq(line(null), '');
  eq(H.homeRows({ contacts: [{ fp: 'c1', name: 'Sam' }], threads: [{ id: 'dm-1', kind: 'dm', meta: { fp: 'c1' }, updatedAt: 1, preview: 'Sent a file.', said: '2. plan_for_june.txt' }] }, {})[0].preview, '2. plan_for_june.txt');
});
check('home: search ignores case and reads previews', () => deepEq(H.homeRows(SRC, { filter: 'all', query: 'TENDON' }).map((r) => r.key), ['ai-1']));
check('home: previews show plain text', () => eq(H.homeRows({ contacts: [], requests: [], rooms: [], threads: [{ id: 'ai-2', kind: 'model', title: 'T', meta: {}, updatedAt: 1, preview: '## **Bold** and `code`, a [link](https://x.y) and ![pic](https://x.y/p.png)\n- next' }], unread: {} }, { filter: 'all', query: '' })[0].preview, 'Bold and code, a link and pic next'));
check('home: Annotate chats open in Annotate Image', () => eq(H.aiHref({ id: 'an-1', meta: { tool: 'annotate-image' } }, '/es'), '/es/tools/annotate-image/?thread=an-1'));

check('mention: an @ at a word start opens the picker', () => eq(M.mentionQuery('hi @sa', 6), 'sa'));
check('mention: an @ inside a word does not', () => eq(M.mentionQuery('mail a@b.c', 10), null));
check('mention: insertTag puts @handle in place of the typed query and keeps the rest', () => {
  deepEq(M.insertTag('ask @si', 7, 'site'), { text: 'ask @site ', caret: 10 });
  deepEq(M.insertTag('@e later', 2, 'engine'), { text: '@engine later', caret: 8 });
  deepEq(M.insertTag('@site and @en', 13, 'engine'), { text: '@site and @engine ', caret: 18 });
  deepEq(M.insertTag('no tag here', 5, 'site'), { text: 'no tag here', caret: 5 });
});
check('mention: prefix matches come first', () => deepEq(M.matchTargets('sa', [{ kind: 'contact', id: '1', label: 'Isabel' }, { kind: 'contact', id: '2', label: 'Sam' }]).map((t) => t.label), ['Sam', 'Isabel']));
check('mention: the chosen name leaves the message', () => eq(M.splitTarget('@Sam see you at 9', { kind: 'contact', id: '2', label: 'Sam' }).body, 'see you at 9'));

const TURNS = [
  { role: 'user', text: 'What is in this photo?', img: true, thumb: 'ab12cd' },
  { role: 'assistant', text: 'A seahorse in a kelp bed.', model: 'b2-2b', repeatCut: false },
  { role: 'assistant', text: 'A seahorse. A seahorse.', model: 'b2-2b', repeatCut: true }
];
check('ai thread: turns survive the round trip', () => deepEq(A.messagesToTurns(TURNS.map((t, i) => A.turnToMessage(t, 'ai-x', i, 1000 + i))), TURNS));
check('ai thread: titles are cut at 60 characters', () => eq(A.titleFrom('a'.repeat(80), 'Photo chat').length, 60));
check('ai thread: photo-only chats get the fallback title', () => eq(A.titleFrom('', 'Photo chat'), 'Photo chat'));
check('ai thread: a message keeps its position in its id', () => { eq(A.messageIndex({ id: 'ai-x:12' }), 12); eq(A.messageIndex({ id: 'ai-x' }), null); eq(A.messageIndex({ id: 'ai-x:-1' }), null); eq(A.messageIndex({ id: 'ai-x:1.5' }), null); });
check('ai thread: legacy ids are stable', async () => { eq(await A.legacyThreadId('[1]'), await A.legacyThreadId('[1]')); ok((await A.legacyThreadId('[1]')).startsWith('ai-legacy-')); });

check('annotate: one result is a photo and an answer', () => { const [u, m] = A.annotateToMessages({ mode: 'describe', modeLabel: 'Describe', text: 'A seahorse', thumb: 'h1' }, 'an-1', 0, 5); eq(u.from, 'self'); eq(u.parts[0].thumb, 'h1'); eq(m.t, 'A seahorse'); eq(m.id, 'an-1:1'); });

const te8 = (t) => new TextEncoder().encode(t);
const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const be16 = (n) => [(n >> 8) & 255, n & 255];
const cat = (...parts) => { const n = parts.reduce((a, p) => a + p.length, 0); const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const tag = (type) => Uint8Array.from(type, (c) => c.charCodeAt(0));
const box = (type, ...payload) => { const body = cat(...payload.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)))); return cat(Uint8Array.from(be32(body.length + 8)), tag(type), body); };
const fullBox = (type, version, ...payload) => box(type, [version, 0, 0, 0], ...payload);
const ftyp = (brand) => box('ftyp', tag(brand), [0, 0, 0, 0], tag(brand));
const mdat = () => box('mdat', new Uint8Array(64).fill(7));
const mov = ({ xyz } = {}) => cat(ftyp('qt  '), box('moov', box('mvhd', new Uint8Array(20)), box('udta', ...(xyz ? [box('©xyz', be16(te8(xyz).length), be16(0x15c7), te8(xyz))] : []), box('free', [0, 0]))), mdat());
const mp4Keys = (pairs) => { const names = Object.keys(pairs); const keys = fullBox('keys', 0, be32(names.length), ...names.map((n) => cat(Uint8Array.from(be32(te8(n).length + 8)), tag('mdta'), te8(n)))); const ilst = box('ilst', ...names.map((n, i) => cat(Uint8Array.from(be32(8 + 16 + te8(pairs[n]).length)), Uint8Array.from(be32(i + 1)), box('data', be32(1), be32(0), te8(pairs[n]))))); return cat(ftyp('qt  '), box('moov', box('mvhd', new Uint8Array(20)), box('meta', box('hdlr', new Uint8Array(24)), keys, ilst)), mdat()); };
const heif = ({ exif }) => { const ex = te8('Exif\0\0' + exif); const infe = fullBox('infe', 2, be16(1), be16(0), tag('Exif'), te8('\0')); const iinf = fullBox('iinf', 0, be16(1), infe); const ilocLen = 8 + 4 + 2 + 2 + (2 + 2 + 4 + 2 + 4 + 4); const head = cat(ftyp('heic')); const metaBody = (off) => cat(box('hdlr', new Uint8Array(24)), iinf, fullBox('iloc', 0, [0x44, 0x40], be16(1), be16(1), be16(0), be32(0), be16(1), be32(off), be32(ex.length))); const metaLen = 12 + metaBody(0).length; const off = head.length + metaLen + 8; return cat(head, fullBox('meta', 0, metaBody(off)), box('mdat', ex)); };
const brokenMov = () => { const f = mov({ xyz: '+1+1/' }); const g = f.slice(); g.set(be32(9999), ftyp('qt  ').length); return g; };
const reader = (bytes) => async (start, length) => bytes.subarray(start, Math.min(bytes.length, start + length));
const text = (f, r) => String.fromCharCode(...f.subarray(r.start, r.end));
const boxes = (b) => { const out = []; for (let i = 0; i + 8 <= b.length;) { const n = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0; out.push(String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]) + ':' + n); if (n < 8) break; i += n; } return out; };

check('location: MOV ©xyz payload is found', async () => { const f = mov({ xyz: '+51.5074-000.1278/' }); const r = await L.locationRanges(reader(f), f.length, 'mp4'); eq(r.ok, true); eq(text(f, r.ranges[0]), '+51.5074-000.1278/'); });
check('location: MP4 keys/ilst location value is found', async () => { const f = mp4Keys({ 'com.apple.quicktime.location.ISO6709': '+48.8584+002.2945/' }); const r = await L.locationRanges(reader(f), f.length, 'mp4'); ok(r.ranges.some((x) => text(f, x).includes('+48.8584'))); });
check('location: HEIF Exif item is found through iloc', async () => { const f = heif({ exif: 'GPS-SECRET' }); const r = await L.locationRanges(reader(f), f.length, 'heif'); ok(r.ranges.some((x) => text(f, x).includes('GPS-SECRET'))); });
check('location: blanking keeps the size and box layout', async () => { const f = mov({ xyz: '+51.5074-000.1278/' }); const r = await L.locationRanges(reader(f), f.length, 'mp4'); const g = L.blank(f.slice(), 0, r.ranges); eq(g.length, f.length); ok(!Buffer.from(g).includes('+51.5074')); deepEq(boxes(g), boxes(f)); });
check('location: blanking across a piece edge', () => { const b = new Uint8Array(10).fill(1); L.blank(b, 100, [{ start: 95, end: 103 }]); deepEq([...b.slice(0, 4)], [0, 0, 0, 1]); });
check('location: a box that runs past the end is not ok', async () => { const f = brokenMov(); eq((await L.locationRanges(reader(f), f.length, 'mp4')).ok, false); });
check('location: a file with no location has no ranges', async () => { const f = mov({}); deepEq((await L.locationRanges(reader(f), f.length, 'mp4')).ranges, []); });

const b64u = (bytes) => Buffer.from(bytes).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const ref16 = (i) => b64u(new Uint8Array(16).fill(i));
const R16 = ref16(1);
const R32 = b64u(new Uint8Array(32).fill(2));
const img = (over = {}) => ({ type: 'image', ref: R16, mh: R32, size: 1000, mime: 'image/jpeg', w: 320, h: 240, thumb: 'QUJD', ...over });
const album = (n, thumbLen) => ({ type: 'album', aid: 'a1', n, items: Array.from({ length: n }, (_, i) => img({ ref: ref16(i + 10), thumb: 'A'.repeat(thumbLen) })) });

check('wire: no parts means identical bytes', () => eq(W.packChatPlain('hi', { fp: 'a', legacyFp: 'a' }), '{"v":2,"t":"hi","sfp":"a"}'));
check('wire: parts round-trip', () => { const p = [{ type: 'file', ref: R16, mh: R32, size: 10, mime: 'application/pdf', name: 'a.pdf' }]; deepEq(W.unpackChatPlain(W.packChatPlain('x', {}, { p })).parts, p); });
check('wire: old payloads have no parts', () => eq(W.unpackChatPlain('{"v":2,"t":"hi"}').parts, null));
check('wire: unknown part types become unknown', () => deepEq(W.cleanParts([{ type: 'hologram', x: 1 }]), [{ type: 'unknown' }]));
check('wire: bad fields are dropped', () => eq(W.cleanParts([{ type: 'file', ref: 'not-b64!', mh: R32, size: -1 }]), null));
check('wire: an oversized thumb is dropped', () => eq(W.cleanParts([img({ thumb: 'A'.repeat(16385) })])[0].thumb, undefined));
check('wire: a big album splits under the budget', async () => { const parts = [{ type: 'text', text: 'trip' }, album(12, 15000)]; const msgs = await W.splitOffer(parts, async (ps) => JSON.stringify(ps).length * 1.4); ok(msgs.length > 1); ok(msgs.every((m) => JSON.stringify(m).length * 1.4 <= 60000)); eq(msgs.flatMap((m) => m.find((x) => x.type === 'album').items).length, 12); eq(msgs[0][0].type, 'text'); });
check('wire: offer text for old pages', () => eq(W.offerText([album(3, 10)], { files: { offer_photos: 'Sent {n} photos. Update Mentria to see them.' } }), 'Sent 3 photos. Update Mentria to see them.'));

const sha = (n) => MF.sha256(new Uint8Array([n]));
check('files: bitfield round-trip', () => { const b = F.bfNew(13); F.bfSet(b, 0); F.bfSet(b, 12); eq(F.bfCount(F.bfFrom(F.bfB64(b), 13)), 2); });
check('files: next pieces skip held and in flight', () => { const b = F.bfNew(20); [0, 1, 3].forEach((i) => F.bfSet(b, i)); deepEq(F.nextPieces(b, 20, new Set([2, 4]), 3), [5, 6, 7]); });
check('files: a forged manifest fails', async () => { const h = [await sha(1), await sha(2)]; const mh = await MF.manifestHash(h); eq(await F.checkManifest({ size: 300000, pieceSize: 262144, hashes: [h[0], await sha(9)] }, mh), false); eq(await F.checkManifest({ size: 300000, pieceSize: 262144, hashes: h }, mh), true); });
check('files: a wrong piece size fails', async () => { const h = [await sha(1)]; eq(await F.checkManifest({ size: 1, pieceSize: 1024, hashes: h }, await MF.manifestHash(h)), false); });
check('files: messages are checked', () => { eq(F.cleanFilesMsg('fwq', { id: R16, i: Array(65).fill(0) }), null); eq(F.cleanFilesMsg('fwq', { id: 'x', i: [1] }), null); deepEq(F.cleanFilesMsg('fwq', { id: R16, i: [1, 2] }), { id: R16, i: [1, 2] }); });

const KEY = FIX.key;
const KEY2 = 'BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc';
const stubT = () => ({ attached: [], attach(id) { this.attached.push(id); }, detach() {} });
const stubRoom = () => ({ left: false, leave() { this.left = true; } });
const threadsN = (n) => Array.from({ length: n }, (_, i) => ({ id: 't' + i, roomName: 'r' + i, b64Key: KEY, priority: i }));
check('files: files room is stable and differs from the chat room', async () => { const a = await F.filesRoomFor('dm-abc', KEY); const b = await F.filesRoomFor('dm-abc', KEY); deepEq(a, b); ok(/^mf-[a-z2-7]{16}$/.test(a.roomId)); ok(a.roomId !== 'dm-abc'); });
check('files: different keys give different rooms', async () => ok((await F.filesRoomFor('r', KEY)).roomId !== (await F.filesRoomFor('r', KEY2)).roomId));
check('files: at most six rooms, newest first', async () => { const joined = []; const fr = new F.FilesRooms({ transfers: stubT(), join: (id) => { joined.push(id); return stubRoom(); }, max: 6 }); await fr.sync(threadsN(9)); eq(joined.length, 6); deepEq(fr.joined().sort(), ['t3', 't4', 't5', 't6', 't7', 't8']); });

check('files: a room is not rejoined until its leave has finished', async () => {
  const leaving = new Set();
  const events = [];
  const join = (id) => { if (leaving.has(id)) throw new Error('still leaving ' + id); events.push('join ' + id); return { leave: () => { leaving.add(id); events.push('leave ' + id); return new Promise((r) => setTimeout(() => { leaving.delete(id); r(); }, 40)); } }; };
  const fr = new F.FilesRooms({ transfers: stubT(), join, max: 6 });
  const t = threadsN(1);
  await fr.sync(t);
  await fr.sync([]);
  await fr.sync(t);
  deepEq(fr.joined(), ['t0']);
  eq(events.filter((e) => e.startsWith('join')).length, 2);
});

const TT = { sheet: { est_down: '{n} photos · {size}, downscaled', est_orig: '{size}, originals', est_mixed: '{n} items · {size}, photos downscaled' } };
check('sheet: estimate downscaled', () => eq(SH.estimate([{ size: 4e6, kind: 'photo', variant: 'standard', std: 6e5 }, { size: 5e6, kind: 'photo', variant: 'standard', std: 7e5 }], TT), '2 photos · 1.3 MB, downscaled'));
check('sheet: estimate originals', () => eq(SH.estimate([{ size: 24.6e6, kind: 'video', variant: 'original' }], TT), '24.6 MB, originals'));

check('accept: rules table', () => { const t = [[{ self: true, contact: false, kind: 'file', size: 2e9 }, 'auto'], [{ self: false, contact: true, kind: 'photo', size: 24e6 }, 'auto'], [{ self: false, contact: true, kind: 'video', size: 26e6 }, 'ask'], [{ self: false, contact: true, kind: 'file', size: 1e5 }, 'ask'], [{ self: false, contact: false, kind: 'photo', size: 1e5 }, 'ask']]; for (const [a, want] of t) assert.equal(F.acceptFor(a), want, JSON.stringify(a)); });
check('accept: relay ask only for people over 100 MB', () => { eq(F.relayAsk({ self: false, viaRelay: true, size: 101e6 }), true); eq(F.relayAsk({ self: true, viaRelay: true, size: 5e9 }), false); eq(F.relayAsk({ self: false, viaRelay: false, size: 5e9 }), false); });
check('accept: 25 MB is the line', () => eq(F.acceptFor({ self: false, contact: true, kind: 'photo', size: 25 * 1024 * 1024 }), 'ask'));
check('accept: a relayed pair is seen in stats', async () => { const pc = { getStats: async () => new Map([['p', { type: 'candidate-pair', state: 'succeeded', nominated: true, selected: true, localCandidateId: 'l', remoteCandidateId: 'r' }], ['l', { type: 'local-candidate', candidateType: 'relay' }], ['r', { type: 'remote-candidate', candidateType: 'host' }]]) }; eq(await F.viaRelay(pc), true); const direct = { getStats: async () => new Map([['p', { type: 'candidate-pair', state: 'succeeded', nominated: true, localCandidateId: 'l', remoteCandidateId: 'r' }], ['l', { type: 'local-candidate', candidateType: 'srflx' }], ['r', { type: 'remote-candidate', candidateType: 'host' }]]) }; eq(await F.viaRelay(direct), false); });

check('files: adding a missing record is ignored', async () => { const t = new F.Transfers({ store: { listMedia: async () => [] }, media: {} }); try { eq(await t.add(null), null); eq(await t.add({}), null); } finally { t.stop(); } });

const SEC = new Uint8Array(32).fill(4);
const syncKeyB64 = async (secret, now) => { const bucket = String(Math.floor(now / 604800000)); const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']); const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('mentria-identity-key-v1'), info: new TextEncoder().encode('aes-gcm-256|w' + bucket) }, base, 256)); return W.b64urlEncode(bits); };
check('self: same secret, same week, same room', async () => { const a = await SF.selfRoomFor(SEC, 1.7e12); const b = await SF.selfRoomFor(SEC, 1.7e12 + 1000); deepEq(a, b); ok(/^self-[a-z2-7]{16}$/.test(a.roomName)); eq(a.threadId, 'self'); });
check('self: the room changes with the week', async () => ok((await SF.selfRoomFor(SEC, 1.7e12)).roomName !== (await SF.selfRoomFor(SEC, 1.7e12 + 604800000)).roomName));
check('self: differs from the identity sync room', async () => ok((await SF.selfRoomFor(SEC, 1.7e12)).b64Key !== await syncKeyB64(SEC, 1.7e12)));
check('self: device kinds from the user agent', () => { eq(SF.kindFrom('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)', 5), 'iphone'); eq(SF.kindFrom('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), 'mac'); eq(SF.kindFrom('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'ipad'); eq(SF.kindFrom('Mozilla/5.0 (Linux; Android 15; Pixel 9)', 5), 'android'); });

check('files: hello offers are checked', () => { const d = F.cleanFilesMsg('fhi', { caps: { files: 2 }, have: [], want: [], offers: [{ id: R16, mh: R32, size: 5, mime: 'text/plain', name: 'a.txt', kind: 'file' }, { id: 'bad', mh: R32, size: 5 }, { id: R16, mh: 'short', size: 5 }] }); eq(d.offers.length, 1); deepEq(d.offers[0], { id: R16, mh: R32, size: 5, mime: 'text/plain', name: 'a.txt', kind: 'file' }); });

check('sync: newer wins', () => { eq(SF.mergeMessage({ id: 'a', ts: 1 }, { id: 'a', ts: 2 }), 'replace'); eq(SF.mergeMessage({ id: 'a', ts: 2 }, { id: 'a', ts: 1 }), 'skip'); eq(SF.mergeMessage(null, { id: 'a', ts: 1 }), 'put'); });
check('sync: only threads newer here are sent', () => deepEq(SF.threadsToSend([{ id: 'x', updatedAt: 5 }, { id: 'y', updatedAt: 1 }, { id: 'z', updatedAt: 3 }], [{ id: 'x', updatedAt: 9 }, { id: 'y', updatedAt: 0 }]), ['y', 'z']));

const fakeRoom = () => { const sent = []; const room = { sent, actions: {}, makeAction(name) { const a = { onMessage: null, send: async (d, o) => { sent.push([name, d, o]); } }; room.actions[name] = a; return a; }, getPeers: () => ({ p1: {} }), leave() {} }; return room; };
check('fix C2b: an old-path copy has its location ranges blanked', async () => { const f = new File([new Uint8Array(20).fill(7)], 'clip.mov', { type: 'video/quicktime' }); const g = await F.blankedCopy(f, [{ start: 4, end: 8 }]); const b = new Uint8Array(await g.arrayBuffer()); deepEq([...b.slice(2, 10)], [7, 7, 0, 0, 0, 0, 7, 7]); eq(g.name, 'clip.mov'); eq(g.type, 'video/quicktime'); });
check('fix I1: a re-encoded photo is not blanked with the original ranges', () => { const item = { file: { name: 'a.heic' }, ranges: [{ start: 1, end: 9 }] }; const std = { name: 'a.jpg' }; deepEq(F.importPlan(item, std), { file: std, ranges: undefined }); deepEq(F.importPlan(item, null), { file: item.file, ranges: item.ranges }); });
check('fix I9: a big send splits by count too', async () => { const items = Array.from({ length: 50 }, (_, i) => img({ ref: ref16(i), thumb: undefined })); const msgs = await W.splitOffer([{ type: 'album', aid: 'a1', n: 50, items }], async () => 10); ok(msgs.every((m) => m.reduce((a, p) => a + (p.type === 'album' ? p.items.length : 1), 0) <= 40)); eq(msgs.flatMap((m) => m.find((p) => p.type === 'album').items).length, 50); const files = Array.from({ length: 45 }, (_, i) => ({ type: 'file', ref: ref16(i), mh: R32, size: 1, mime: 'x', name: 'f' + i })); const fm = await W.splitOffer(files, async () => 10); ok(fm.every((m) => m.length <= 40)); eq(fm.flat().length, 45); });
check('fix I9: more than 200 photos become several albums', () => { const items = Array.from({ length: 450 }, (_, i) => img({ ref: ref16(i % 200) })); let k = 0; const parts = W.toAlbums(items, () => 'aid' + (k++)); eq(parts.length, 3); deepEq(parts.map((p) => p.n), [200, 200, 50]); eq(new Set(parts.map((p) => p.aid)).size, 3); eq(W.toAlbums(items.slice(0, 1), () => 'x')[0].type, 'image'); });
check('fix I4: device info goes only to pinned rooms', async () => { const t = new F.Transfers({ store: { listMedia: async () => [] }, media: {}, device: { id: 'dev1', name: 'Mac', kind: 'mac' }, pinned: ['self'] }); try { const a = fakeRoom(); const b = fakeRoom(); await t.attach('dm-x', a, {}); await t.attach('self', b, {}); const ha = a.sent.find((x) => x[0] === 'fhi'); const hb = b.sent.find((x) => x[0] === 'fhi'); eq(ha[1].device, undefined); eq(hb[1].device.id, 'dev1'); } finally { t.stop(); } });
check('fix I6: a full bitfield that never finished is finished', async () => { const h = [await sha(5)]; const rec = { id: R16, threadId: 'dm-x', role: 'in', state: 'moving', complete: false, size: 10, pieceSize: 262144, mh: await MF.manifestHash(h), hashes: MF.b64(MF.joinHashes(h)), have: MF.bfB64(MF.bfSet(MF.bfNew(1), 0)), updatedAt: 1 }; const saved = []; const t = new F.Transfers({ store: { listMedia: async () => [rec], putMedia: async (r) => { saved.push(r); } }, media: { closeFile: async () => {} } }); try { await t.attach('dm-x', fakeRoom(), {}); await new Promise((r) => setTimeout(r, 50)); eq(t.get(R16).complete, true); ok(saved.some((r) => r.complete && r.state === 'done')); } finally { t.stop(); } });
check('fix I6: patching delivery keeps the live record', async () => { const saved = []; const t = new F.Transfers({ store: { listMedia: async () => [], putMedia: async (r) => { saved.push(r); } }, media: {} }); try { await t.add({ id: R16, threadId: 'dm-x', role: 'in', state: 'done', complete: true, size: 1, have: '', hashes: '', mh: R32 }); await t.patch(R16, { delivered: true, onDevices: ['d1'] }); const r = t.get(R16); eq(r.complete, true); eq(r.state, 'done'); eq(r.delivered, true); deepEq(r.onDevices, ['d1']); ok(saved.length >= 1); } finally { t.stop(); } });
check('fix I5: a room whose name changes is rejoined', async () => { const joined = []; const left = []; const fr = new F.FilesRooms({ transfers: stubT(), join: (id) => { joined.push(id); return { leave: () => { left.push(id); } }; } }); await fr.sync([{ id: 'self', roomName: 'self-a', b64Key: KEY, pinned: true }]); await fr.sync([{ id: 'self', roomName: 'self-b', b64Key: KEY, pinned: true }]); eq(joined.length, 2); eq(left.length, 1); ok(joined[0] !== joined[1]); });
check('fix I7: a transfer nobody can serve shows as paused', () => { eq(F.shownState({ state: 'moving', complete: false }, { peers: 0 }), 'paused'); eq(F.shownState({ state: 'queued', complete: false }, { peers: 0 }), 'paused'); eq(F.shownState({ state: 'moving', complete: false }, { peers: 1 }), 'moving'); eq(F.shownState({ state: 'done', complete: true }, { peers: 0 }), 'done'); eq(F.shownState({ state: 'offered', complete: false }, { peers: 0 }), 'offered'); });

check('fix phone: a holder that stops answering is dropped and reported', async () => { const h = [await sha(1), await sha(2)]; const rec = { id: R16, threadId: 'dm-x', role: 'in', state: 'queued', complete: false, size: 300000, pieceSize: 262144, mh: await MF.manifestHash(h), hashes: MF.b64(MF.joinHashes(h)), have: MF.bfB64(MF.bfNew(2)), updatedAt: 1 }; const events = []; const t = new F.Transfers({ store: { listMedia: async () => [rec], putMedia: async () => {} }, media: {}, onChange: (id, x) => { if (x) events.push(x); }, timeoutMs: 40, tickMs: 15 }); try { const room = fakeRoom(); await t.attach('dm-x', room, {}); room.actions.fhi.onMessage({ caps: { files: 2 }, have: [R16], want: [] }, { peerId: 'p1' }); await new Promise((r) => setTimeout(r, 400)); ok(events.some((x) => x.stale && x.threadId === 'dm-x' && x.peerId === 'p1')); eq(t.peersOf('dm-x').length, 0); } finally { t.stop(); } });
check('fix phone: a files room can be rejoined on demand', async () => { const joined = []; const fr = new F.FilesRooms({ transfers: stubT(), join: (id) => { joined.push(id); return { leave: () => {} }; } }); await fr.sync(threadsN(1)); await fr.rejoin('t0'); eq(joined.length, 2); deepEq(fr.joined(), ['t0']); });

check('fix phone: a file open in another worker counts as busy on Safari and Chrome', async () => { ok(MF.isBusy({ name: 'InvalidStateError' })); ok(MF.isBusy({ name: 'NoModificationAllowedError' })); ok(!MF.isBusy({ name: 'NotFoundError' })); ok(!MF.isBusy(null)); });

const aiFlush = async () => { for (let i = 0; i < 40; i++) await null; };
const aiClock = () => {
  let t = 1000000; let n = 0; const timers = new Map();
  return {
    now: () => t,
    setTimeout: (fn, ms) => { const id = ++n; timers.set(id, { at: t + Math.max(0, ms || 0), fn }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    async advance(ms) {
      const end = t + ms;
      await aiFlush();
      for (;;) {
        let next = null;
        for (const [id, x] of timers) if (x.at <= end && (!next || x.at < next[1].at || (x.at === next[1].at && id < next[0]))) next = [id, x];
        if (!next) break;
        timers.delete(next[0]); t = next[1].at; next[1].fn(); await aiFlush();
      }
      t = end; await aiFlush();
    }
  };
};
const linkedRooms = (count) => {
  const rooms = [];
  for (let i = 0; i < count; i++) {
    const room = { id: 'p' + i, up: true, sent: [], actions: {}, onPeerJoin: null, onPeerLeave: null };
    room.makeAction = (name) => {
      if (room.actions[name]) return room.actions[name];
      const a = { onMessage: null, send: async (data, o) => {
        room.sent.push([name, data, o && o.target]);
        const target = o && o.target;
        for (const other of rooms) {
          if (other === room || !other.up || !room.up) continue;
          if (target && target !== other.id) continue;
          const b = other.actions[name];
          if (b && b.onMessage) { const copy = JSON.parse(JSON.stringify(data)); queueMicrotask(() => b.onMessage(copy, { peerId: room.id })); }
        }
      } };
      room.actions[name] = a;
      return a;
    };
    rooms.push(room);
  }
  const leave = (i) => { rooms[i].up = false; for (const r of rooms) if (r !== rooms[i] && r.onPeerLeave) r.onPeerLeave(rooms[i].id); };
  const join = (i) => { rooms[i].up = true; for (const r of rooms) if (r !== rooms[i] && r.onPeerJoin) r.onPeerJoin(rooms[i].id); };
  return { rooms, join, leave };
};
const aiDev = (id, kind = 'mac') => ({ id, name: kind === 'mac' ? 'Mac' : 'iPhone', kind });
const aiAsk = (text = 'hello') => ({ threadId: 'ai-t1', tier: '27b', messages: [{ role: 'user', content: text }], pageLang: 'en', from: { device: aiDev('dev-phone', 'iphone') } });
const aiHostFor = (L, clock, o = {}) => {
  const calls = { loads: [], answers: [], signals: [] };
  const host = new L.AiHost({
    device: aiDev('dev-mac'), page: 'comms', clock,
    listModels: async () => o.models || [{ tier: '27b', state: 'cached' }, { tier: 'b2-2b', state: 'cached' }],
    load: o.load || (async (tier) => { calls.loads.push(tier); if (tier === 'b2-9b') throw new Error('model-not-cached'); return { engine: {}, tier, contextTokens: 4096 }; }),
    answer: o.answer || (async (ctx, ask, onText, signal) => {
      calls.answers.push(ask.messages[ask.messages.length - 1].content); calls.signals.push(signal);
      for (const piece of ['Hel', 'lo', ' there']) {
        if (signal.aborted) { const e = new Error('aborted'); e.name = 'AbortError'; throw e; }
        onText(piece, { reset: false });
        await new Promise((r) => clock.setTimeout(r, 100));
      }
      if (signal.aborted) { const e = new Error('aborted'); e.name = 'AbortError'; throw e; }
      return { text: 'Hello there', tokens: 3, ms: 300 };
    }),
    isBusy: o.isBusy || (() => false),
    onActivity: o.onActivity || (() => {})
  });
  return { host, calls };
};
const aiWatch = (h) => { const ev = []; for (const k of ['wait', 'tok', 'done', 'err', 'gone']) h.on(k, (x) => ev.push([k, x])); return ev; };

check('ai-link: a host advertises its models and the asker lists it by device', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const seen = [];
  const client = new L.AiClient({ onHosts: (h) => seen.push(h), clock }); client.bind(rooms[1]);
  const { host } = aiHostFor(L, clock); host.bind(rooms[0], { ownsPeers: false });
  await aiFlush(); await clock.advance(10);
  const hs = client.hosts();
  eq(hs.length, 1); eq(hs[0].peerId, 'p0'); eq(hs[0].device.id, 'dev-mac'); eq(hs[0].page, 'comms'); eq(hs[0].busy, false);
  deepEq(hs[0].models.map((m) => m.tier), ['27b', 'b2-2b']);
  ok(seen.length >= 1);
});

check('ai-link: an answer streams in order and finishes with stats', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const client = new L.AiClient({ clock }); client.bind(rooms[1]);
  const { host } = aiHostFor(L, clock); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const h = client.ask('p0', aiAsk()); const ev = aiWatch(h);
  await clock.advance(2000);
  const toks = ev.filter((e) => e[0] === 'tok');
  ok(toks.length >= 1);
  eq(toks[toks.length - 1][1].full, 'Hello there');
  const done = ev.find((e) => e[0] === 'done');
  ok(done); eq(done[1].stats.tier, '27b'); eq(done[1].stats.tokens, 3);
  ok(ev.findIndex((e) => e[0] === 'done') > ev.findIndex((e) => e[0] === 'tok'));
  const c2 = new L.AiClient({ clock }); const { rooms: r2 } = linkedRooms(2); c2.bind(r2[1]);
  const h2 = c2.ask('p0', aiAsk()); const ev2 = aiWatch(h2);
  const sa = r2[1].actions.fas;
  sa.onMessage({ op: 'tok', id: h2.id, seq: 1, text: ' world' }, { peerId: 'p0' });
  sa.onMessage({ op: 'tok', id: h2.id, seq: 0, text: 'hello' }, { peerId: 'p0' });
  sa.onMessage({ op: 'done', id: h2.id, seq: 2, stats: { tier: '27b', tokens: 2, ms: 1 } }, { peerId: 'p0' });
  await aiFlush();
  deepEq(ev2.filter((e) => e[0] === 'tok').map((e) => e[1].full), ['hello', 'hello world']);
  eq(ev2[ev2.length - 1][0], 'done');
});

check('ai-link: a second ask waits as busy and answers after the first', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(3);
  const a = new L.AiClient({ clock }); a.bind(rooms[1]);
  const b = new L.AiClient({ clock }); b.bind(rooms[2]);
  const { host, calls } = aiHostFor(L, clock); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const order = [];
  const h1 = a.ask('p0', aiAsk('one')); const e1 = aiWatch(h1); h1.on('done', () => order.push('one'));
  await aiFlush();
  const h2 = b.ask('p0', aiAsk('two')); const e2 = aiWatch(h2); h2.on('done', () => order.push('two'));
  await clock.advance(5000);
  const w = e2.find((e) => e[0] === 'wait');
  ok(w); eq(w[1].reason, 'busy'); eq(w[1].ahead, 1);
  deepEq(order, ['one', 'two']);
  deepEq(calls.answers, ['one', 'two']);
  ok(e1.some((e) => e[0] === 'done'));
});

check('ai-link: a fourth waiting ask is refused as busy', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const { host } = aiHostFor(L, clock); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const hs = []; const evs = [];
  for (let i = 0; i < 5; i++) { const h = c.ask('p0', aiAsk('q' + i)); hs.push(h); evs.push(aiWatch(h)); await aiFlush(); }
  const refused = evs.filter((ev) => ev.some((e) => e[0] === 'err' && e[1].reason === 'busy'));
  eq(refused.length, 1);
  ok(evs[4].some((e) => e[0] === 'err' && e[1].reason === 'busy'));
  eq(L.QUEUE_MAX, 3);
});

check('ai-link: cancel stops the answer and frees the host', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const { host, calls } = aiHostFor(L, clock); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const h1 = c.ask('p0', aiAsk('one')); aiWatch(h1);
  await clock.advance(50);
  h1.cancel();
  await aiFlush();
  eq(calls.signals[0].aborted, true);
  const h2 = c.ask('p0', aiAsk('two')); const e2 = aiWatch(h2);
  await clock.advance(2000);
  ok(e2.some((e) => e[0] === 'done'));
  deepEq(calls.answers, ['one', 'two']);
});

check('ai-link: the asker leaving stops the answer', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const { host, calls } = aiHostFor(L, clock); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  c.ask('p0', aiAsk('one')); await aiFlush();
  c.ask('p0', aiAsk('two')); await clock.advance(50);
  const before = rooms[0].sent.length;
  host.peerLeft('p1');
  await clock.advance(3000);
  eq(calls.signals[0].aborted, true);
  deepEq(calls.answers, ['one']);
  eq(rooms[0].sent.slice(before).filter((s) => s[0] === 'fas').length, 0);
});

check('ai-link: a slow load keeps the asker waiting, not gone', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const load = async (tier, onStage) => { onStage('loading'); await new Promise((r) => clock.setTimeout(r, 3 * L.STALL_MS)); return { engine: {}, tier, contextTokens: 4096 }; };
  const { host } = aiHostFor(L, clock, { load }); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const h = c.ask('p0', aiAsk()); const ev = aiWatch(h);
  await clock.advance(3 * L.STALL_MS + 2000);
  ok(ev.filter((e) => e[0] === 'wait' && e[1].reason === 'loading').length >= 3);
  eq(ev.filter((e) => e[0] === 'gone').length, 0);
  ok(ev.some((e) => e[0] === 'done'));
});

check('ai-link: a host that goes silent is gone after STALL_MS', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const answer = async () => new Promise(() => {});
  const load = async (tier) => ({ engine: {}, tier, contextTokens: 4096 });
  const { host } = aiHostFor(L, clock, { answer, load }); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const h = c.ask('p0', aiAsk()); const ev = aiWatch(h);
  rooms[0].up = false;
  await clock.advance(L.STALL_MS - 100);
  eq(ev.filter((e) => e[0] === 'gone').length, 0);
  await clock.advance(200);
  eq(ev.filter((e) => e[0] === 'gone').length, 1);
});

check('ai-link: a host that leaves mid-answer is gone at once', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const { host } = aiHostFor(L, clock); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const h = c.ask('p0', aiAsk()); const ev = aiWatch(h);
  await clock.advance(150);
  c.peerLeft('p0');
  await aiFlush();
  eq(ev.filter((e) => e[0] === 'gone').length, 1);
  eq(c.hosts().length, 0);
});

check("ai-link: a tier the host can't load answers tier-unavailable", async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const { host } = aiHostFor(L, clock); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const h = c.ask('p0', Object.assign(aiAsk(), { tier: 'b2-9b' })); const ev = aiWatch(h);
  await clock.advance(500);
  ok(ev.some((e) => e[0] === 'err' && e[1].reason === 'tier-unavailable'));
});

check('ai-link: a disabled host advertises no models and refuses asks as not-hosting', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const { host, calls } = aiHostFor(L, clock); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  host.setEnabled(false);
  await clock.advance(10);
  deepEq(c.hosts()[0].models, []);
  const h = c.ask('p0', aiAsk()); const ev = aiWatch(h);
  await clock.advance(500);
  ok(ev.some((e) => e[0] === 'err' && e[1].reason === 'not-hosting'));
  eq(calls.answers.length, 0);
});

check('ai-link: asks with images, bad ids or an assistant last turn are refused as bad-request', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const good = { op: 'ai', id: 'abcDEF_-12', threadId: 'ai-t1', tier: '27b', messages: [{ role: 'user', content: 'hi' }], images: [], params: { pageLang: 'en' }, from: { device: aiDev('d1', 'iphone') } };
  ok(L.cleanAsk(good));
  eq(L.cleanAsk(Object.assign({}, good, { images: ['x'] })), null);
  eq(L.cleanAsk(Object.assign({}, good, { id: 'bad id!' })), null);
  eq(L.cleanAsk(Object.assign({}, good, { id: 'x'.repeat(65) })), null);
  eq(L.cleanAsk(Object.assign({}, good, { threadId: 't'.repeat(201) })), null);
  eq(L.cleanAsk(Object.assign({}, good, { messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] })), null);
  eq(L.cleanAsk(Object.assign({}, good, { messages: [{ role: 'system', content: 'a' }] })), null);
  eq(L.cleanAsk(Object.assign({}, good, { messages: Array.from({ length: 41 }, () => ({ role: 'user', content: 'a' })) })), null);
  eq(L.cleanAsk(Object.assign({}, good, { messages: [{ role: 'user', content: 'x'.repeat(L.CHARS_MAX + L.TEXT_MAX + 1) }] })), null);
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const { host, calls } = aiHostFor(L, clock); host.bind(rooms[0], { ownsPeers: false });
  const got = [];
  const sa = rooms[1].makeAction('fas'); sa.onMessage = (d) => got.push(d);
  rooms[1].makeAction('faq').send(Object.assign({}, good, { images: ['x'] }), { target: 'p0' });
  await clock.advance(100);
  ok(got.some((d) => d.op === 'err' && d.reason === 'bad-request' && d.id === good.id));
  eq(calls.answers.length, 0);
});

check('ai-link: a long thread is cut to the newest turns that fit', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const turns = Array.from({ length: 200 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: 'w'.repeat(299) + String(i % 10) }));
  turns.push({ role: 'user', text: 'final question' });
  const out = L.trimForRequest(turns);
  ok(out.length <= L.TURNS_MAX);
  ok(out.reduce((a, m) => a + m.content.length, 0) <= L.CHARS_MAX);
  deepEq(out[out.length - 1], { role: 'user', content: 'final question' });
  deepEq(out.map((m) => m.content), turns.slice(turns.length - out.length).map((t) => t.text));
  const big = L.trimForRequest([{ role: 'user', text: 'a' }, { role: 'assistant', text: 'b' }, { role: 'user', text: 'z'.repeat(50000) }]);
  eq(big.length, 1); eq(big[0].content.length, L.TEXT_MAX);
  const tail = L.trimForRequest([{ role: 'user', text: 'q' }, { role: 'assistant', text: 'partial' }]);
  deepEq(tail, [{ role: 'user', content: 'q' }]);
});

check('ai-link: a host is dropped HOST_TTL_MS after its last advert', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const { host } = aiHostFor(L, clock); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  eq(c.hosts().length, 1);
  await clock.advance(L.ADVERT_MS * 3);
  eq(c.hosts().length, 1);
  host.close();
  await clock.advance(L.HOST_TTL_MS + 1000);
  eq(c.hosts().length, 0);
});

check('ai-link: a newer advert from the same device replaces the old peer', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(3);
  const c = new L.AiClient({ clock }); c.bind(rooms[2]);
  const a = aiHostFor(L, clock).host; a.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const b = aiHostFor(L, clock, { models: [{ tier: 'b2-4b', state: 'loaded' }] }).host; b.bind(rooms[1], { ownsPeers: false });
  await clock.advance(10);
  const hs = c.hosts();
  eq(hs.length, 1); eq(hs[0].peerId, 'p1'); deepEq(hs[0].models, [{ tier: 'b2-4b', state: 'loaded' }]);
});

check('ai-link: remembered hosts keep the newest 8 devices', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const st = new MemoryStorage();
  for (let i = 0; i < 10; i++) L.rememberHosts([{ peerId: 'p' + i, device: aiDev('dev' + i), page: 'comms', models: [{ tier: '27b', state: 'cached' }], busy: false, at: 1000 + i }], st);
  const k = L.knownHosts(st);
  eq(Object.keys(k).length, 8);
  ok(!k.dev0 && !k.dev1 && k.dev9 && k.dev2);
  deepEq(k.dev9.models, [{ tier: '27b', state: 'cached' }]);
  ok(st.getItem('mentria.comms.aihosts'));
  st.setItem('mentria.comms.aihosts', 'not json');
  deepEq(L.knownHosts(st), {});
});

check('ai-view: a thread set to another device opens inline, every other thread opens its page', async () => {
  const V = await import('/assets/js/comms/ai-view.js');
  const me = 'dev-phone';
  eq(V.aiRoute({ id: 'ai-1', kind: 'model' }, { myDeviceId: me }), 'page');
  eq(V.aiRoute({ id: 'ai-2', kind: 'model', meta: {} }, { myDeviceId: me }), 'page');
  eq(V.aiRoute({ id: 'ai-3', kind: 'model', meta: { route: { device: me, kind: 'iphone', tier: 'b2-2b' } } }, { myDeviceId: me }), 'page');
  eq(V.aiRoute({ id: 'ai-4', kind: 'model', meta: { route: { device: 'dev-mac', kind: 'mac', tier: '27b' } } }, { myDeviceId: me }), 'inline');
  eq(V.aiRoute({ id: 'ai-5', kind: 'model', meta: { tool: 'annotate-image', route: { device: 'dev-mac', kind: 'mac', tier: '27b' } } }, { myDeviceId: me }), 'page');
  eq(V.aiRoute(null, { myDeviceId: me }), 'page');
});

const aiMenuT = { ai: { this_device: 'This device' }, devices: { kind_mac: 'Mac', kind_windows: 'Windows PC', kind_iphone: 'iPhone' } };
const aiMenuInput = () => ({
  local: [{ tier: 'b2-2b', cached: true, sizeLabel: '520 MB' }, { tier: 'b2-4b', cached: false, sizeLabel: '1.1 GB' }],
  hosts: [{ peerId: 'p1', device: { id: 'mac1', name: 'Mac', kind: 'mac' }, page: 'comms', models: [{ tier: '27b', state: 'loaded' }, { tier: 'b2-2b', state: 'cached' }], busy: false, at: 900 }],
  known: {
    mac1: { device: { id: 'mac1', name: 'Mac', kind: 'mac' }, models: [{ tier: '27b', state: 'cached' }], at: 800 },
    pc1: { device: { id: 'pc1', name: 'PC', kind: 'windows' }, models: [{ tier: 'b2-9b', state: 'cached' }], at: 700 },
    me: { device: { id: 'me', name: 'iPhone', kind: 'iphone' }, models: [], at: 990 }
  },
  myDeviceId: 'me', T: aiMenuT
});

check('ai-view: the menu puts this device first, then online devices, then asleep ones', async () => {
  const V = await import('/assets/js/comms/ai-view.js');
  const secs = V.modelSections(aiMenuInput());
  deepEq(secs.map((x) => x.title), ['This device', 'Mac', 'Windows PC']);
  eq(secs[0].device, null);
  deepEq(secs[0].items.map((i) => [i.tier, i.state, i.size]), [['b2-2b', 'cached', '520 MB'], ['b2-4b', 'download', '1.1 GB']]);
  eq(secs[1].device.id, 'mac1');
  deepEq(secs[1].items.map((i) => [i.tier, i.state]), [['27b', 'loaded'], ['b2-2b', 'cached']]);
  eq(secs[1].items[0].label, '27B');
});

check("ai-view: an asleep device's models are listed but marked asleep", async () => {
  const V = await import('/assets/js/comms/ai-view.js');
  const secs = V.modelSections(aiMenuInput());
  const pc = secs.find((x) => x.device && x.device.id === 'pc1');
  ok(pc);
  deepEq(pc.items.map((i) => [i.tier, i.state]), [['b2-9b', 'asleep']]);
  eq(pc.online, false);
  eq(secs.find((x) => x.device && x.device.id === 'me'), undefined);
});

check("ai-link: an empty advert from one page doesn't hide another page of the same device", async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(3);
  const c = new L.AiClient({ clock }); c.bind(rooms[2]);
  const page = aiHostFor(L, clock, { models: [{ tier: 'b2-2b', state: 'loaded' }] }).host; page.bind(rooms[1], { ownsPeers: false });
  await clock.advance(10);
  const comms = aiHostFor(L, clock).host; comms.bind(rooms[0], { ownsPeers: false });
  comms.setEnabled(false);
  await clock.advance(10);
  let hs = c.hosts();
  eq(hs.length, 1); eq(hs[0].peerId, 'p1'); deepEq(hs[0].models, [{ tier: 'b2-2b', state: 'loaded' }]);
  await clock.advance(L.ADVERT_MS * 2);
  hs = c.hosts();
  eq(hs.length, 1); eq(hs[0].peerId, 'p1');
  c.peerLeft('p1');
  hs = c.hosts();
  eq(hs.length, 1); eq(hs[0].peerId, 'p0'); deepEq(hs[0].models, []);
});

check('fix I4: rebinding a host to a new room drops the old room jobs', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const { host, calls } = aiHostFor(L, clock); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  c.ask('p0', aiAsk('one')); await aiFlush();
  c.ask('p0', aiAsk('two')); await clock.advance(50);
  const fresh = linkedRooms(1).rooms[0];
  const before = rooms[0].sent.length;
  host.bind(fresh, { ownsPeers: false });
  await clock.advance(3000);
  eq(calls.signals[0].aborted, true);
  deepEq(calls.answers, ['one']);
  eq(rooms[0].sent.slice(before).filter((x) => x[0] === 'fas').length, 0);
});

check('fix I4: rebinding the asker ends its pending asks as gone', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const { host } = aiHostFor(L, clock, { answer: async () => new Promise(() => {}) }); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const h = c.ask('p0', aiAsk()); const ev = aiWatch(h);
  await clock.advance(50);
  c.bind(linkedRooms(1).rooms[0]);
  await aiFlush();
  eq(ev.filter((e) => e[0] === 'gone').length, 1);
  eq(c.hosts().length, 0);
});

check('fix I6: a host answers only tiers it lists', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const { host, calls } = aiHostFor(L, clock, { models: [{ tier: 'b2-2b', state: 'loaded' }] }); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const h = c.ask('p0', aiAsk()); const ev = aiWatch(h);
  await clock.advance(500);
  ok(ev.some((e) => e[0] === 'err' && e[1].reason === 'tier-unavailable'));
  eq(calls.loads.length, 0);
});

check('fix I6: a host that lists nothing answers not-hosting without loading', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const { host, calls } = aiHostFor(L, clock, { models: [] }); host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const h = c.ask('p0', aiAsk()); const ev = aiWatch(h);
  await clock.advance(500);
  ok(ev.some((e) => e[0] === 'err' && e[1].reason === 'not-hosting'));
  eq(calls.loads.length, 0);
});

check('fix I7: a failed answer is reported so the host can drop its engine', async () => {
  const L = await import('/assets/js/comms/ai-link.js');
  const clock = aiClock(); const { rooms } = linkedRooms(2);
  const c = new L.AiClient({ clock }); c.bind(rooms[1]);
  const failures = [];
  const host = new L.AiHost({ device: aiDev('dev-mac'), page: 'comms', clock, listModels: async () => [{ tier: '27b', state: 'loaded' }], load: async (tier) => ({ engine: {}, tier, contextTokens: 4096 }), answer: async () => { throw new Error('device lost'); }, onFailure: (ctx, err) => failures.push([ctx.tier, err.message]) });
  host.bind(rooms[0], { ownsPeers: false });
  await clock.advance(10);
  const h = c.ask('p0', aiAsk()); const ev = aiWatch(h);
  await clock.advance(500);
  ok(ev.some((e) => e[0] === 'err' && e[1].reason === 'failed'));
  deepEq(failures, [['27b', 'device lost']]);
});

const fakeModules = (o = {}) => {
  const st = { calls: [], engines: [] };
  const M = {
    hostModels: async () => [{ tier: '27b', state: 'cached' }],
    ensureModel: async (factory, opts) => {
      st.calls.push(opts);
      if (o.gate) await o.gate;
      const e = { terminated: 0, unloaded: 0, terminate() { this.terminated++; }, async unload() { this.unloaded++; } };
      st.engines.push(e);
      return { engine: e, tier: opts.tier, maxSeq: 4096 };
    }
  };
  return { st, modules: async () => ({ M, D: { MentriaEngine: function () {} } }) };
};

check('fix I1: unloading during a load throws the new engine away', async () => {
  const A = await import('/assets/js/comms/ai-local.js');
  let open; const gate = new Promise((r) => { open = r; });
  const { st, modules } = fakeModules({ gate });
  const local = A.createLocalEngine({ modules });
  const p = local.load('27b');
  await aiFlush();
  await local.unload();
  open();
  await assert.rejects(p);
  eq(local.current(), null);
  eq(st.engines.length, 1);
  eq(st.engines[0].terminated, 1);
});

check('fix I7: a lost GPU device drops the local engine', async () => {
  const A = await import('/assets/js/comms/ai-local.js');
  const { st, modules } = fakeModules();
  const local = A.createLocalEngine({ modules });
  await local.load('27b');
  eq(local.current(), '27b');
  ok(typeof st.calls[0].onDeviceLost === 'function');
  st.calls[0].onDeviceLost({ reason: 'test' });
  eq(local.current(), null);
  await local.load('27b');
  eq(st.calls.length, 2);
});

const pageHostDeps = (o = {}) => {
  const st = { requests: [], joins: [], leaves: 0, ice: 0, derive: 0, rooms: [], unlocked: !!o.unlocked, released: 0 };
  const names = o.names || ['self-w1'];
  const locks = { request: (name, opts, cb) => { st.requests.push([name, opts && opts.steal]); return Promise.resolve(cb()).then(() => { st.released++; }); } };
  const deps = {
    device: { id: 'dev-mac', name: 'Mac', kind: 'mac' },
    isUnlocked: () => st.unlocked,
    locks,
    getIce: async () => { st.ice++; return [{ urls: 'stun:x' }]; },
    derive: async () => { const n = names[Math.min(st.derive, names.length - 1)]; st.derive++; return { roomId: 'mf-' + n, password: 'pw' }; },
    joinRoom: async (cfg, id) => { st.joins.push([id, cfg.rtcConfig.iceServers.length]); const r = linkedRooms(1).rooms[0]; r.leave = () => { st.leaves++; }; st.rooms.push(r); return r; },
    setInterval: () => 0
  };
  return { st, deps };
};

check('fix I1: AI Chat takes the host lock when a load starts, even while locked', async () => {
  const P = await import('/assets/js/comms/ai-page-host.js');
  const { st, deps } = pageHostDeps({ unlocked: false });
  let eng = null;
  const ph = P.startPageHost({ getEngine: () => eng, deps });
  ph.loading();
  await aiFlush();
  deepEq(st.requests, [['mentria-ai-host', true]]);
  eng = { engine: {}, tier: 'b2-2b', contextTokens: 4096 };
  await ph.refresh();
  await aiFlush();
  eq(st.requests.length, 1);
  eq(st.released, 0);
  eq(st.joins.length, 0);
  eng = null;
  await ph.refresh();
  await aiFlush();
  eq(st.released, 1);
});

check('fix I1: unlocking later starts hosting', async () => {
  const P = await import('/assets/js/comms/ai-page-host.js');
  const { st, deps } = pageHostDeps({ unlocked: false });
  const eng = { engine: {}, tier: 'b2-2b', contextTokens: 4096 };
  const ph = P.startPageHost({ getEngine: () => eng, deps });
  await ph.refresh();
  await aiFlush();
  eq(st.joins.length, 0);
  st.unlocked = true;
  await ph.refresh();
  await aiFlush();
  eq(st.joins.length, 1);
  eq(st.requests.length, 1);
});

check('fix: a model switch keeps the page host lock', async () => {
  const P = await import('/assets/js/comms/ai-page-host.js');
  const { st, deps } = pageHostDeps({ unlocked: true });
  let eng = { engine: {}, tier: 'b2-2b', contextTokens: 4096 };
  const ph = P.startPageHost({ getEngine: () => eng, deps });
  await ph.refresh();
  await aiFlush();
  eq(st.requests.length, 1);
  eng = null;
  await ph.refresh();
  ph.loading();
  await aiFlush();
  eq(st.requests.length, 2);
  eng = { engine: {}, tier: 'b2-4b', contextTokens: 4096 };
  await ph.refresh();
  await aiFlush();
  eq(st.requests.length, 2);
});

check('fix I5: the page host follows the weekly room change with fresh ICE', async () => {
  const P = await import('/assets/js/comms/ai-page-host.js');
  const { st, deps } = pageHostDeps({ unlocked: true, names: ['self-w1', 'self-w1', 'self-w2'] });
  const eng = { engine: {}, tier: 'b2-2b', contextTokens: 4096 };
  const ph = P.startPageHost({ getEngine: () => eng, deps });
  await ph.refresh();
  await aiFlush();
  deepEq(st.joins.map((j) => j[0]), ['mf-self-w1']);
  await ph.checkWeek();
  await aiFlush();
  deepEq(st.joins.map((j) => j[0]), ['mf-self-w1']);
  await ph.checkWeek();
  await aiFlush();
  deepEq(st.joins.map((j) => j[0]), ['mf-self-w1', 'mf-self-w2']);
  eq(st.leaves, 1);
  eq(st.ice, 2);
  eq(st.requests.length, 1);
});

const RK = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const ephOf = (map) => ({ get: (r) => map[r] || null, set: (r, key, kv) => { map[r] = { key, kv }; } });
check('rooms: an imported link resolves with its key', () => deepEq(RM.resolveHash('#abc:' + RK, [], ephOf({})), { room: 'abc', key: RK, kv: 1, imported: true }));
check('rooms: an imported link that matches a saved room keeps its kv', () => deepEq(RM.resolveHash('#abc:' + RK, [{ room: 'abc', key: RK, kv: 2 }], ephOf({})), { room: 'abc', key: RK, kv: 2, imported: true }));
check('rooms: a bare name resolves to the saved key', () => deepEq(RM.resolveHash('#abc', [{ room: 'abc', key: RK, kv: 2 }], ephOf({})), { room: 'abc', key: RK, kv: 2, imported: false }));
check('rooms: a bare ephemeral name resolves from this tab', () => deepEq(RM.resolveHash('#!tmp', [], ephOf({ '!tmp': { key: RK, kv: 2 } })), { room: '!tmp', key: RK, kv: 2, imported: false }));
check('rooms: an unknown bare name joins without a key', () => deepEq(RM.resolveHash('#open', [], ephOf({})), { room: 'open', key: null, kv: 1, imported: false }));
check('rooms: DM and invite hashes are not resolved here', () => {
  eq(RM.resolveHash('#dm-x:' + RK, [], ephOf({})), null);
  eq(RM.resolveHash('#!dm-x:' + RK, [], ephOf({})), null);
  eq(RM.resolveHash('#:i1.abc', [], ephOf({})), null);
  eq(RM.resolveHash('', [], ephOf({})), null);
  eq(RM.resolveHash('#', [], ephOf({})), null);
});
check('rooms: an encoded room name resolves decoded', () => deepEq(RM.resolveHash('#Trip%20photos', [{ room: 'Trip photos', key: RK }], ephOf({})), { room: 'Trip photos', key: RK, kv: 1, imported: false }));
check('rooms: the tab key memory keeps the newest 20', () => {
  const st = new MemoryStorage();
  const e = RM.ephKeys(st);
  for (let i = 0; i < 25; i++) e.set('!r' + i, RK, 2);
  eq(e.get('!r0'), null);
  deepEq(e.get('!r24'), { key: RK, kv: 2 });
  deepEq(RM.ephKeys(st).get('!r24'), { key: RK, kv: 2 });
});
check('rooms: a broken tab key memory reads as empty', () => {
  const st = new MemoryStorage();
  st.setItem('mentria.comms.ephkeys', '{nope');
  eq(RM.ephKeys(st).get('!x'), null);
  eq(RM.ephKeys(null).get('!x'), null);
});

const rawOf = (k) => Buffer.from(k.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const nodeHkdfVectors = (k, room) => {
  const ikm = rawOf(k);
  const sub = (info) => Buffer.from(hkdfSync('sha256', ikm, Buffer.from('mentria-room-v2'), Buffer.from(info), 32));
  const topic = sub('topic');
  return {
    chat: sub('chat').toString('base64url'),
    topic: topic.toString('base64url'),
    signal: sub('signal').toString('base64url'),
    files: sub('files').toString('base64url'),
    topicTag: createHmac('sha256', topic).update('mentria-comms-topic-v2|' + room).digest('base64url')
  };
};
const exportRaw = async (key) => new Uint8Array(await crypto.subtle.exportKey('raw', key));
check("keys: a v1 room keeps today's chat key, topic and password", async () => {
  const k = await W.roomKeys(FIX.key, 1);
  eq(await W.chatTopicFor('mentria-test-room', FIX.key, 1), FIX.topic);
  eq(await W.chatTopicFor('mentria-test-room', FIX.key), FIX.topic);
  eq(k.password, FIX.key);
  eq(await W.decryptText(k.chatKey, FIX.enc), 'golden plaintext');
  eq(Buffer.from(k.topicRaw).toString('base64'), FIX.key);
  eq(Buffer.from(k.filesIkm).toString('base64'), FIX.key);
});
check('keys: a v2 room splits chat, topic, signal and files keys', async () => {
  const want = nodeHkdfVectors(FIX.key, 'mentria-test-room');
  const k = await W.roomKeys(FIX.key, 2, { extractable: true });
  eq(Buffer.from(await exportRaw(k.chatKey)).toString('base64url'), want.chat);
  eq(Buffer.from(k.topicRaw).toString('base64url'), want.topic);
  eq(k.password, want.signal);
  eq(Buffer.from(k.filesIkm).toString('base64url'), want.files);
  eq(await W.chatTopicFor('mentria-test-room', FIX.key, 2), want.topicTag);
  ok(want.topicTag !== FIX.topic);
});
check('keys: a v2 room never hands the chat key to signalling', async () => {
  const want = nodeHkdfVectors(FIX.key, 'r');
  const k = await W.roomKeys(FIX.key, 2);
  ok(k.password !== FIX.key && k.password !== want.chat && k.password !== FIX.key.replace(/=+$/, ''));
  eq(new Set([want.chat, want.topic, want.signal, want.files]).size, 4);
});
check('keys: a bad key gives nothing', async () => { eq(await W.roomKeys('short', 2), null); eq(await W.roomKeys('', 1), null); eq(await W.chatTopicFor('r', 'short', 2), null); });
check('files: a v2 room derives its files room from the files key', async () => {
  const one = await F.filesRoomFor('r', FIX.key, 1);
  const two = await F.filesRoomFor('r', FIX.key, 2);
  deepEq(one, await F.filesRoomFor('r', FIX.key));
  ok(one.roomId !== two.roomId && one.password !== two.password);
  deepEq(two, await F.filesRoomFor('r', FIX.key, 2));
});

const memStore = () => { const m = new Map(); return { get: (ns, k) => (m.has(ns + '.' + k) ? structuredClone(m.get(ns + '.' + k)) : null), set: (ns, k, v) => { m.set(ns + '.' + k, structuredClone(v)); return true; }, remove: (ns, k) => m.delete(ns + '.' + k) }; };
check('sign: a signed body verifies in its room', async () => { const v = await SG.verifyBody(VEC.signed, VEC.room, VEC.cmid); eq(v.ok, true); eq(v.sigFp, await SG.sigFingerprint(VEC.spub)); eq(v.ts, VEC.ts); deepEq(v.spub, VEC.spub); });
check('sign: a body replayed into another room fails', async () => eq((await SG.verifyBody(VEC.signed, 'other-room', VEC.cmid)).ok, false));
check('sign: a changed text, part or ctl fails', async () => { for (const k of [{ t: 'hellO' }, { p: [{ type: 'text', text: 'x' }] }, { ctl: { k: 'ring' } }]) eq((await SG.verifyBody({ ...VEC.signed, ...k }, VEC.room, VEC.cmid)).ok, false); });
check('sign: a cmid or time change fails', async () => { eq((await SG.verifyBody(VEC.signed, VEC.room, 'abc:2')).ok, false); eq((await SG.verifyBody({ ...VEC.signed, sg: { ...VEC.signed.sg, ts: VEC.ts + 1 } }, VEC.room, VEC.cmid)).ok, false); });
check('sign: an unsigned or malformed body is not verified', async () => { eq((await SG.verifyBody(VEC.body, VEC.room, VEC.cmid)).ok, false); eq((await SG.verifyBody({ ...VEC.signed, sg: { pub: { x: 'a', y: 'b' }, ts: 1, s: 'zz' } }, VEC.room, VEC.cmid)).ok, false); eq((await SG.verifyBody(null, VEC.room, VEC.cmid)).ok, false); eq((await SG.verifyBody({ ...VEC.signed, sg: 'x' }, VEC.room, VEC.cmid)).ok, false); });
check('sign: a fresh signature round-trips', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const j = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const out = await SG.signBody(kp.privateKey, { x: j.x, y: j.y }, 'r', 'c:1', { v: 2, t: 'x', p: [{ type: 'text', text: 'y' }] }, 5);
  deepEq(Object.keys(out), ['v', 't', 'p', 'sg']);
  eq(out.sg.ts, 5);
  eq((await SG.verifyBody(JSON.parse(JSON.stringify(out)), 'r', 'c:1')).ok, true);
});
check('sign: signing fingerprints differ from identity fingerprints', async () => { const a = await SG.sigFingerprint(VEC.spub); ok(/^[a-z0-9]{4}-[a-z0-9]{4}$/.test(a)); ok(a !== await CIDM.fingerprint(VEC.spub)); });
check('id: the signing key is created once and kept in idkeys', async () => {
  fakeIdentity({ unlocked: true });
  window.MentriaStore = memStore();
  await CIDM.ensureKeypair();
  const before = MentriaStore.get('comms', 'idkeys');
  const a = await CIDM.ensureSigningKey();
  const b = await CIDM.ensureSigningKey();
  eq(a.sigFp, b.sigFp);
  deepEq(a.spub, b.spub);
  eq(a.sigFp, await SG.sigFingerprint(a.spub));
  const after = MentriaStore.get('comms', 'idkeys');
  deepEq(after.pub, before.pub);
  deepEq(after.wrapped, before.wrapped);
  ok(after.sign && after.sign.wrapped && after.sign.wrapped.ct);
  deepEq({ x: after.sign.pub.x, y: after.sign.pub.y }, a.spub);
  const out = await SG.signBody(a.signKey, a.spub, 'r', 'c', { v: 2, t: 'q' });
  eq((await SG.verifyBody(out, 'r', 'c')).ok, true);
  deepEq((await CIDM.ensureKeypair()).publicJwk, before.pub);
});
check('id: a contact code carries the signing key and old codes still read', () => {
  const code = CIDM.encodeContactCode({ name: 'A' }, { x: 'X', y: 'Y' }, null, { spub: { x: 'SX', y: 'SY' }, s: 'sig' });
  ok(code.startsWith('MC1.'));
  deepEq(CIDM.decodeContactCode(code).spub, { x: 'SX', y: 'SY' });
  eq(CIDM.decodeContactCode(code).ssig, 'sig');
  const old = CIDM.encodeContactCode({ name: 'A' }, { x: 'X', y: 'Y' }, 'ring1234567890123456789');
  eq(CIDM.decodeContactCode(old).spub, undefined);
  eq(CIDM.decodeContactCode(old).ring, 'ring1234567890123456789');
});
check('id: a contact code is found inside a whole message', () => {
  const code = CIDM.encodeContactCode({ name: 'A' }, { x: 'X', y: 'Y' }, null);
  const link = CIDM.contactLink('https://mentria.ai/', code);
  eq(link, 'https://mentria.ai/comms/#add=' + code);
  for (const t of [code, '  ' + code + '\n', 'add me:\n' + link + ' thanks!', 'codes start with MC1. mine is ' + code + ', ok?']) eq(CIDM.decodeContactCode(t).name, 'A', t);
  eq(CIDM.findContactCode('nothing here'), '');
  let err = '';
  try { CIDM.decodeContactCode('nothing here'); } catch (e) { err = e.message; }
  eq(err, 'not a contact code');
  err = '';
  try { CIDM.decodeContactCode(code.slice(0, 30)); } catch (e) { err = e.message; }
  ok(err && err !== 'not a contact code');
});
check('id: a contact code brings only the fields a contact code has', async () => {
  window.MentriaStore = memStore();
  const sam = await pubPair();
  const raw = { v: 1, name: 'Sam', pub: { ...sam, d: 'x' }, ring: 'r'.repeat(24), annTs: 9e15, waiting: true, keyDiff: true, rev: 99, fp: 'aaaa-aaaa', addedAt: 1 };
  const code = 'MC1.' + Buffer.from(JSON.stringify(raw)).toString('base64url');
  const got = CIDM.decodeContactCode(code);
  deepEq(Object.keys(got).sort(), ['name', 'pub', 'ring', 'v']);
  deepEq(got.pub, sam);
  await CIDM.addContact(got);
  eq(CIDM.contactByPub(sam).annTs, undefined);
  await CIDM.addContact({ name: 'Sam B', pub: sam, annTs: 50 });
  eq(CIDM.contactByPub(sam).name, 'Sam B');
  for (const bad of [{ v: 1, pub: { x: 5, y: 6 } }, { v: 1, name: 'x' }, { v: 2, pub: sam }]) { let err = ''; try { CIDM.decodeContactCode('MC1.' + Buffer.from(JSON.stringify(bad)).toString('base64url')); } catch (e) { err = e.message; } eq(err, 'bad contact code'); }
});
check('id: a contact link reads back, other addresses do not', () => {
  const code = CIDM.encodeContactCode({ name: 'A' }, { x: 'X', y: 'Y' }, null);
  eq(CIDM.parseContactLink('#add=' + code), code);
  eq(CIDM.parseContactLink('#add=' + code + '.'), code);
  eq(CIDM.parseContactLink('#add=oops'), 'oops');
  for (const h of ['', '#', '#room:key', '#:i1.AAAAAAAAAAAAAAAAAAAAAA', '#' + code]) eq(CIDM.parseContactLink(h), null, h);
});
const pubPair = async () => { const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); const j = await crypto.subtle.exportKey('jwk', kp.publicKey); return { x: j.x, y: j.y }; };
const onDevice = async (box, fn) => { const was = window.MentriaStore; window.MentriaStore = box; try { return await fn(); } finally { window.MentriaStore = was; } };
const swap = async (a, b) => { const x = await onDevice(a, () => CIDM.contactsForDevices()); const y = await onDevice(b, () => CIDM.contactsForDevices()); return [await onDevice(a, () => CIDM.takeContacts(JSON.parse(JSON.stringify(y)))), await onDevice(b, () => CIDM.takeContacts(JSON.parse(JSON.stringify(x))))]; };
const namesOn = (box) => onDevice(box, () => CIDM.getContacts().map((c) => c.name).sort().join());
check('id: my own devices share accepted contacts, both ways', async () => {
  const a = memStore(), b = memStore();
  const sam = await pubPair(), ivy = await pubPair();
  await onDevice(a, () => CIDM.addContact({ name: 'Sam', pub: sam, ring: 'r'.repeat(24) }));
  await onDevice(b, async () => { await CIDM.saveRequest({ name: 'Sam', pub: sam }); await CIDM.addContact({ name: 'Ivy', pub: ivy }); });
  deepEq(await swap(a, b), [true, true]);
  eq(await namesOn(a), 'Ivy,Sam'); eq(await namesOn(b), 'Ivy,Sam');
  eq(await onDevice(b, () => CIDM.getRequests().length), 0);
  eq(await onDevice(b, () => CIDM.contactByPub(sam).ring), 'r'.repeat(24));
  deepEq(await swap(a, b), [false, false]);
});
check('id: a contact removed on one device goes on the other and stays gone, until added again', async () => {
  const a = memStore(), b = memStore();
  const sam = await pubPair();
  const c = await onDevice(a, () => CIDM.addContact({ name: 'Sam', pub: sam }));
  await swap(a, b);
  await onDevice(b, () => CIDM.removeContact(c.fp));
  await swap(a, b); await swap(a, b);
  eq(await namesOn(a), ''); eq(await namesOn(b), '');
  await onDevice(a, () => CIDM.addContact({ name: 'Sam', pub: sam }));
  await swap(a, b); await swap(a, b);
  eq(await namesOn(a), 'Sam'); eq(await namesOn(b), 'Sam');
});
const atClock = async (ms, fn) => { const real = Date.now; Date.now = () => real() + ms; try { return await fn(); } finally { Date.now = real; } };
check('id: a device with a wrong clock cannot bring back a removed contact, or keep one away', async () => {
  for (const skew of [3 * 3600000, -3 * 3600000, 400 * 86400000]) {
    const a = memStore(), b = memStore();
    const sam = await pubPair();
    const c = await atClock(skew, () => onDevice(a, () => CIDM.addContact({ name: 'Sam', pub: sam })));
    await swap(a, b); eq(await namesOn(b), 'Sam');
    await onDevice(b, () => CIDM.removeContact(c.fp));
    await atClock(skew, () => swap(a, b)); await swap(a, b);
    eq(await namesOn(a), ''); eq(await namesOn(b), '');
    await onDevice(b, () => CIDM.addContact({ name: 'Sam', pub: sam }));
    await swap(a, b); await atClock(skew, () => swap(a, b));
    eq(await namesOn(a), 'Sam'); eq(await namesOn(b), 'Sam');
    await atClock(skew, () => onDevice(a, () => CIDM.removeContact(c.fp)));
    await swap(a, b); await swap(a, b);
    eq(await namesOn(a), ''); eq(await namesOn(b), '');
  }
});
check('id: removed here and added again there: the later step wins whatever the order they meet in', async () => {
  const a = memStore(), b = memStore(), c = memStore();
  const sam = await pubPair();
  const s = await onDevice(a, () => CIDM.addContact({ name: 'Sam', pub: sam }));
  await swap(a, b); await swap(a, c);
  await onDevice(a, () => CIDM.removeContact(s.fp));
  await onDevice(b, () => CIDM.removeContact(s.fp));
  await onDevice(b, () => CIDM.addContact({ name: 'Sam', pub: sam }));
  await swap(c, a); await swap(c, b); await swap(a, c); await swap(a, b);
  for (const box of [a, b, c]) eq(await namesOn(box), 'Sam');
  await onDevice(c, () => CIDM.takeContacts({ list: [], gone: { [sam.x + '|' + sam.y]: Number.MAX_SAFE_INTEGER } }));
  eq(await namesOn(c), 'Sam');
});
check('id: a shared contact never brings an unproven signing key or a bad entry', async () => {
  window.MentriaStore = memStore();
  const sam = await pubPair(), ivy = await pubPair();
  const real = await memberSig(), other = await memberSig();
  const proof = await SG.signLink(real.key, sam);
  await CIDM.takeContacts({ list: [
    { name: 'Sam', pub: sam, spub: other.spub, ssig: proof, addedAt: 5, ring: 'short' },
    { name: 'Bad', pub: { x: 'nope', y: 'nope' }, addedAt: 5 }, null, 'x',
    { name: 'Ivy'.repeat(30), pub: ivy, fp: 'aaaa-aaaa', addedAt: Date.now() + 9e9 }
  ], gone: { junk: 5, __proto__: 4 } });
  const list = CIDM.getContacts();
  eq(list.length, 2);
  eq(CIDM.contactByPub(sam).spub, undefined);
  eq(CIDM.contactByPub(sam).ring, undefined);
  eq(CIDM.contactByPub(ivy).fp, await CIDM.fingerprint(ivy));
  ok(CIDM.contactByPub(ivy).addedAt <= Date.now()); eq(CIDM.contactByPub(ivy).name.length, 32);
  await CIDM.takeContacts({ list: [{ name: 'Sam', pub: sam, spub: real.spub, ssig: proof, addedAt: 5 }] });
  deepEq(CIDM.contactByPub(sam).spub, real.spub);
  eq(await CIDM.takeContacts(null), false); eq(await CIDM.takeContacts({ list: 'x' }), false);
});
check('id: waiting ends when either device hears from them', async () => {
  const a = memStore(), b = memStore();
  const sam = await pubPair();
  const c = await onDevice(a, () => CIDM.addContact({ name: 'Sam', pub: sam }));
  await onDevice(a, () => CIDM.setWaiting(c.fp, true));
  await swap(a, b);
  eq(await onDevice(b, () => CIDM.contactByPub(sam).waiting), true);
  await onDevice(b, () => CIDM.addContact({ name: 'Sammy', pub: sam, annTs: 50 }));
  eq(await onDevice(b, () => CIDM.contactByPub(sam).waiting), undefined);
  await swap(a, b);
  eq(await onDevice(a, () => CIDM.contactByPub(sam).waiting), undefined); eq(await namesOn(a), 'Sammy');
});
check('id: contacts keep a signing key and a newer one replaces it', async () => {
  window.MentriaStore = memStore();
  const P = { x: 'X1', y: 'Y1' };
  const k1 = await memberSig(); const k2 = await memberSig(); const k3 = await memberSig();
  await CIDM.addContact({ name: 'B', pub: P, spub: k1.spub, ssig: await SG.signLink(k1.key, P) });
  deepEq(CIDM.contactByPub(P).spub, k1.spub);
  await CIDM.addContact({ name: 'B', pub: P, spub: k2.spub, ssig: await SG.signLink(k2.key, P), annTs: 5 });
  deepEq(CIDM.contactByPub(P).spub, k2.spub);
  await CIDM.addContact({ name: 'B', pub: P, spub: k3.spub, ssig: await SG.signLink(k3.key, P), annTs: 4 });
  deepEq(CIDM.contactByPub(P).spub, k2.spub);
  await CIDM.addContact({ name: 'B', pub: P, spub: { x: 1, y: 2 }, annTs: 9 });
  deepEq(CIDM.contactByPub(P).spub, k2.spub);
});
check('wire: unpack keeps the signature and the parsed body', () => { const u = W.unpackChatPlain(JSON.stringify(VEC.signed)); deepEq(u.sg, VEC.signed.sg); eq(u.obj.t, 'hello'); eq(u.text, 'hello'); eq(W.unpackChatPlain('{"v":2,"t":"x"}').sg, null); });
check('wire: packChatBody is what packChatPlain writes', () => { eq(JSON.stringify(W.packChatBody('hi', { fp: 'B', legacyFp: 'A' })), FIX.pack); eq(W.packChatPlain('hi', { fp: 'B', legacyFp: 'A' }), FIX.pack); });

const INV_TOKEN = 'AAECAwQFBgcICQoLDA0ODw';
const nodeInvite = (token) => {
  const ikm = Buffer.from(token, 'base64url');
  const sub = (info, n) => Buffer.from(hkdfSync('sha256', ikm, Buffer.from('mentria-invite-v1'), Buffer.from(info), n));
  return { topic: createHmac('sha256', sub('invite-topic', 32)).update('mentria-invite-v1').digest('base64url'), id: sub('invite-id', 9).toString('base64url'), sk: sub('invite-nostr', 32).toString('hex') };
};
const invBody = (over = {}) => Object.assign({ v: 1, room: 'trip', key: RK, kv: 2, label: 'Trip', by: { name: 'Alice', pub: { x: 'X', y: 'Y' } }, exp: Math.floor(Date.now() / 1000) + 3600, once: true }, over);
class FakeSock {
  constructor(reply) { this.reply = reply; this.sent = []; this.ls = new Set(); }
  addEventListener(t, fn) { if (t === 'message') this.ls.add(fn); }
  removeEventListener(t, fn) { this.ls.delete(fn); }
  emit(m) { for (const fn of [...this.ls]) fn({ data: JSON.stringify(m), target: this }); }
  send(s) { this.sent.push(s); const m = JSON.parse(s); if (m[0] === 'REQ' && this.reply) this.reply(this, m[1]); }
}
check('invite: a token makes a 22-character link that parses back', () => {
  const t = IV.newInviteToken();
  ok(/^[A-Za-z0-9_-]{22}$/.test(t));
  eq(IV.inviteUrl('https://mentria.ai', t), 'https://mentria.ai/comms/#:i1.' + t);
  eq(IV.parseInvite(IV.inviteUrl('https://mentria.ai/', t)), t);
  eq(IV.parseInvite('#:i1.' + t), t);
  eq(IV.parseInvite('i1.' + t), t);
  eq(IV.parseInvite('  ' + IV.inviteUrl('https://beta.mentria.ai', t) + '  '), t);
  eq(IV.parseInvite('#room:' + RK), null);
  eq(IV.parseInvite('#:i1.short'), null);
  eq(IV.parseInvite(''), null);
});
check('invite: keys match the independent derivation', async () => {
  const k = await IV.inviteKeys(INV_TOKEN);
  const want = nodeInvite(INV_TOKEN);
  eq(k.topic, want.topic);
  eq(k.id, want.id);
  eq(Buffer.from(k.sk).toString('hex'), want.sk);
  eq(k.id.length, 12);
  eq(await IV.inviteKeys('nope'), null);
});
check('invite: a sealed body opens with its token', async () => {
  const k = await IV.inviteKeys(INV_TOKEN);
  const body = invBody();
  const opened = await IV.openInvite(k.aes, await IV.sealInvite(k.aes, body));
  eq(opened.room, 'trip'); eq(opened.key, RK); eq(opened.kv, 2); eq(opened.label, 'Trip'); eq(opened.by.name, 'Alice'); deepEq(opened.by.pub, { x: 'X', y: 'Y' }); eq(opened.once, true);
});
check('invite: a wrong token or tampered envelope opens as null', async () => {
  const k = await IV.inviteKeys(INV_TOKEN);
  const other = await IV.inviteKeys(IV.newInviteToken());
  const sealed = await IV.sealInvite(k.aes, invBody());
  eq(await IV.openInvite(other.aes, sealed), null);
  const env = JSON.parse(sealed);
  const ct = Buffer.from(env.ct, 'base64url'); ct[3] ^= 1;
  eq(await IV.openInvite(k.aes, JSON.stringify({ ...env, ct: ct.toString('base64url') })), null);
  eq(await IV.openInvite(k.aes, '{}'), null);
  eq(await IV.openInvite(k.aes, 'not json'), null);
  eq(await IV.openInvite(k.aes, null), null);
});
check('invite: a room named like the private devices thread opens as null', async () => {
  const k = await IV.inviteKeys(INV_TOKEN);
  eq(await IV.openInvite(k.aes, await IV.sealInvite(k.aes, { ...invBody(), room: 'self' })), null);
});
check('invite: an expired or malformed body opens as null', async () => {
  const k = await IV.inviteKeys(INV_TOKEN);
  for (const over of [{ exp: Math.floor(Date.now() / 1000) - 5 }, { kv: 3 }, { room: '' }, { room: 'x'.repeat(65) }, { key: 'AAEC' }, { key: Buffer.alloc(31).toString('base64url') }, { v: 2 }]) {
    eq(await IV.openInvite(k.aes, await IV.sealInvite(k.aes, invBody(over))), null);
  }
});
check('invite: the envelope expires in 24 hours and the deletion names it', () => {
  const t = IV.envelopeTemplate('topic', 'c', 1000);
  deepEq(t, { kind: 3838, created_at: 1000, tags: [['x', 'topic'], ['expiration', String(1000 + 86400)]], content: 'c' });
  deepEq(IV.deletionTemplate('ev1', 2000), { kind: 5, created_at: 2000, tags: [['e', 'ev1'], ['k', '3838']], content: '' });
});
check('invite: a slow first socket still finds the envelope', async () => {
  const k = await IV.inviteKeys(INV_TOKEN);
  const content = await IV.sealInvite(k.aes, invBody());
  const silent = new FakeSock(null);
  const slow = new FakeSock((ws, sub) => setTimeout(() => ws.emit(['EVENT', sub, { id: 'ev9', content }]), 40));
  const t0 = Date.now();
  const got = await IV.fetchInvite([silent, slow], k.topic, k.aes, { timeoutMs: 600, retryMs: 60 });
  ok(got && got.status === 'found' && got.evId === 'ev9' && got.body.room === 'trip');
  ok(Date.now() - t0 < 400);
  ok(silent.sent.some((s) => JSON.parse(s)[0] === 'CLOSE'));
});
check('invite: nothing found resolves null after the relays say so', async () => {
  const k = await IV.inviteKeys(INV_TOKEN);
  const empty = () => new FakeSock((ws, sub) => setTimeout(() => ws.emit(['EOSE', sub]), 5));
  const t0 = Date.now();
  eq((await IV.fetchInvite([empty(), empty()], k.topic, k.aes, { timeoutMs: 5000, retryMs: 3000 })).status, 'gone');
  ok(Date.now() - t0 < 1500);
  eq((await IV.fetchInvite([new FakeSock(null)], k.topic, k.aes, { timeoutMs: 80, retryMs: 40 })).status, 'offline');
  eq((await IV.fetchInvite([], k.topic, k.aes)).status, 'offline');
});
check('invite: junk events under the topic are skipped', async () => {
  const k = await IV.inviteKeys(INV_TOKEN);
  const content = await IV.sealInvite(k.aes, invBody());
  const s = new FakeSock((ws, sub) => { ws.emit(['EVENT', sub, { id: 'junk', content: 'garbage' }]); setTimeout(() => ws.emit(['EVENT', sub, { id: 'good', content }]), 10); });
  eq((await IV.fetchInvite([s], k.topic, k.aes, { timeoutMs: 500 })).evId, 'good');
});
check('members: two signers on one invite are a double use', () => {
  const e = { room: 'r' };
  eq(MB.noteJoined(e, { k: 'joined', inv: 'i1', name: 'B', jid: 'j1' }, 'fpB').twice, null);
  deepEq(MB.noteJoined(e, { k: 'joined', inv: 'i1', name: 'C', jid: 'j2' }, 'fpC').twice, ['B', 'C']);
  deepEq(MB.noteJoined(e, { k: 'joined', inv: 'i1', name: 'C', jid: 'j2' }, 'fpC').twice, ['B', 'C']);
});
check('members: the same signer twice is not a double use', () => {
  const e = { room: 'r' };
  MB.noteJoined(e, { inv: 'i1', name: 'B', jid: 'j1' }, 'fpB');
  eq(MB.noteJoined(e, { inv: 'i1', name: 'B phone', jid: 'j9' }, 'fpB').twice, null);
});
check('members: two guests are told apart by jid', () => {
  const e = { room: 'r' };
  MB.noteJoined(e, { inv: 'i1', name: 'G1', jid: 'a' }, null);
  deepEq(MB.noteJoined(e, { inv: 'i1', name: 'G2', jid: 'b' }, null).twice, ['G1', 'G2']);
  eq(MB.noteJoined(e, { inv: 'i2', name: 'x' }, null).twice, null);
  eq(MB.noteJoined(e, { name: 'x', jid: 'c' }, 'fp').twice, null);
});
check('members: members are kept newest first, at most 50, without me', () => {
  const e = { room: 'r' };
  for (let i = 0; i < 55; i++) MB.noteMember(e, { sigFp: 'fp' + i, name: 'N' + String(i).padStart(2, '0'), pub: { x: 'x' + i, y: 'y' }, ts: i });
  eq(Object.keys(e.members).length, 50);
  ok(!e.members.fp0 && !!e.members.fp54);
  const list = MB.membersOf(e, 'fp54');
  eq(list.length, 49);
  eq(list[0].name, 'N05');
  deepEq(list[0].pub, { x: 'x5', y: 'y' });
});
check('members: sessions are kept by computer and handle, newest 20, with their on state', () => {
  const e = { room: 'r' };
  const C = { x: 'CX', y: 'CY' };
  MB.noteAgent(e, { sigFp: 'fpC', spub: C, name: 'Site', handle: 'site', host: 'Mac', on: true, ts: 1 });
  MB.noteAgent(e, { sigFp: 'fpC', spub: C, name: 'Engine', handle: 'engine', host: 'Mac', on: true, ts: 2 });
  MB.noteAgent(e, { sigFp: 'fpC', spub: C, name: 'Site', handle: 'site', host: 'Mac', on: false, ts: 3 });
  MB.noteAgent(e, { sigFp: 'fpC', spub: C, name: 'Bad', handle: 'Bad Handle!', host: 'Mac', on: true, ts: 4 });
  MB.noteAgent(e, { sigFp: '', spub: C, name: 'X', handle: 'x', host: 'Mac', on: true, ts: 5 });
  deepEq(MB.agentsOf(e).map((a) => [a.name, a.handle, a.on, a.sigFp]), [['Engine', 'engine', true, 'fpC'], ['Site', 'site', false, 'fpC']]);
  deepEq(MB.agentsOf(e)[0].spub, C);
  eq(Object.keys(e.members || {}).length, 0);
  for (let i = 0; i < 25; i++) MB.noteAgent(e, { sigFp: 'fp' + i, spub: C, name: 'S' + i, handle: 's' + i, host: 'Mac', on: true, ts: 10 + i });
  eq(MB.agentsOf(e).length, 20);
  ok(!MB.agentsOf(e).some((a) => a.handle === 'site'));
});
check('members: a session post reads as name · computer, verified only when the key is a trusted computer', () => {
  const C = { x: 'CX', y: 'CY' };
  const body = { v: 2, t: 'done', agent: { name: 'Site', handle: 'site', host: 'Mac' } };
  deepEq(MB.agentSender(body, { ok: true, spub: C, sigFp: 'fpC' }, [{ name: 'Studio Mac', spub: C }]), { who: 'Site · Studio Mac', verified: true, handle: 'site', sigFp: 'fpC' });
  eq(MB.agentSender(body, { ok: true, spub: { x: 'OX', y: 'OY' }, sigFp: 'fpO' }, [{ name: 'Studio Mac', spub: C }]), null);
  eq(MB.agentSender(body, null, []), null);
  eq(MB.agentSender({ v: 2, t: 'x' }, { ok: true, spub: C, sigFp: 'fpC' }, []), null);
  eq(MB.agentSender({ v: 2, t: 'x', agent: { name: 'A', handle: 'NO SPACES', host: 'h' } }, { ok: true, spub: C, sigFp: 'fpC' }, []), null);
});
check('members: roomsWithComputer finds the rooms where a computer has sessions', () => {
  const C = { x: 'CX', y: 'CY' }, D = { x: 'DX', y: 'DY' };
  const rooms = [{ room: 'a', agents: { 'f/site': { sigFp: 'f', spub: C, handle: 'site', name: 'site', on: true } } }, { room: 'b', agents: { 'g/eng': { sigFp: 'g', spub: D, handle: 'eng', name: 'eng', on: true } } }, { room: 'c' }];
  deepEq(MB.roomsWithComputer(rooms, C), ['a']);
  deepEq(MB.roomsWithComputer(rooms, { x: 'ZX', y: 'ZY' }), []);
});
check('members: a rekey from a member of the room is accepted', () => {
  const e = { room: 'r' };
  MB.noteMember(e, { sigFp: 'fpA', name: 'A', spub: { x: 'SX', y: 'SY' }, ts: 1 });
  eq(MB.acceptRekey(e, { kind: 'room-rekey', room: 'r', key: RK, kv: 2, ts: 5 }, { sigFp: 'fpA', spub: { x: 'SX', y: 'SY' } }), true);
});
check('members: a rekey from a non-member or for an unknown room is refused', () => {
  const e = { room: 'r' };
  const A = { sigFp: 'fpA', spub: { x: 'SX', y: 'SY' } };
  MB.noteMember(e, { sigFp: 'fpA', name: 'A', spub: A.spub, ts: 1 });
  const good = { kind: 'room-rekey', room: 'r', key: RK, kv: 2, ts: 5 };
  eq(MB.acceptRekey(e, good, { sigFp: 'fpZ', spub: A.spub }), false);
  eq(MB.acceptRekey(e, good, null), false);
  eq(MB.acceptRekey(null, good, A), false);
  eq(MB.acceptRekey(e, { ...good, room: 'other' }, A), false);
  eq(MB.acceptRekey(e, { ...good, key: 'AAEC' }, A), false);
  eq(MB.acceptRekey(e, { ...good, kv: 1 }, A), false);
  eq(MB.acceptRekey(e, { ...good, kind: 'room-invite' }, A), false);
});
check('members: a rekey dated in the future is refused', () => {
  const e = { room: 'r' };
  const A = { sigFp: 'fpA', spub: { x: 'SX', y: 'SY' } };
  MB.noteMember(e, { sigFp: 'fpA', name: 'A', spub: A.spub, ts: 1 });
  const now = Date.now();
  eq(MB.acceptRekey(e, { kind: 'room-rekey', room: 'r', key: RK, kv: 2, ts: now + 60000 }, A), true);
  eq(MB.acceptRekey(e, { kind: 'room-rekey', room: 'r', key: RK, kv: 2, ts: now + 3600000 }, A), false);
  eq(MB.acceptRekey(e, { kind: 'room-rekey', room: 'r', key: RK, kv: 2, ts: 1e15 }, A), false);
});

check('home: room invites sit with requests at the top', () => {
  const rows = H.homeRows({ requests: [{ fp: 'f1', name: 'Req' }], roomInvites: [{ room: 'r9', label: 'Trip', name: 'Alice', key: 'k' }], contacts: [{ fp: 'c1', name: 'Zed' }], rooms: [{ room: 'r1', label: 'One' }], threads: [] });
  deepEq(rows.slice(0, 2).map((r) => r.kind), ['request', 'invite']);
  eq(rows[1].key, 'inv:r9');
  eq(rows[1].title, 'Trip');
  eq(H.homeRows({ roomInvites: [{ room: 'r9', label: 'Trip' }] }, { filter: 'ai' }).length, 0);
  eq(H.homeRows({ roomInvites: [{ room: 'r9', label: 'Trip' }] }, { filter: 'people' }).length, 1);
});

check('members: a signed rekey still verifies after the inbox adds its proof', async () => {
  fakeIdentity({ unlocked: true });
  window.MentriaStore = memStore();
  await CIDM.ensureKeypair();
  const me = await CIDM.ensureSigningKey();
  const ts = 1762500000123;
  const payload = { v: 1, kind: 'room-rekey', name: 'A', pub: { x: 'X', y: 'Y' }, ts, room: 'r', key: RK, kv: 2, label: 'R' };
  const signed = await SG.signBody(me.signKey, me.spub, 'r', 'inbox:' + ts, payload);
  const opened = JSON.parse(JSON.stringify(Object.assign({}, signed, { proof: 'p' })));
  opened.verified = true;
  eq((await SG.verifyBody(opened, 'r', 'inbox:' + ts)).ok, false);
  const v = await SG.verifyBody(MB.inboxBody(opened), 'r', 'inbox:' + ts);
  eq(v.ok, true);
  eq(v.sigFp, me.sigFp);
  deepEq(Object.keys(MB.inboxBody(opened)), Object.keys(signed));
});

const memberSig = async () => { const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); const j = await crypto.subtle.exportKey('jwk', kp.publicKey); const spub = { x: j.x, y: j.y }; return { key: kp.privateKey, spub, sigFp: await SG.sigFingerprint(spub) }; };
check('fix C1: an older or replayed rekey is refused', async () => {
  const a = await memberSig();
  const e = { room: 'r', keyTs: 5000 };
  MB.noteMember(e, { sigFp: a.sigFp, name: 'A', spub: a.spub, ts: 1 });
  const p = (ts) => ({ kind: 'room-rekey', room: 'r', key: RK, kv: 2, ts });
  eq(MB.rekeyDecision(e, p(4000), { sigFp: a.sigFp, spub: a.spub }, null), 'ignore');
  eq(MB.rekeyDecision(e, p(5000), { sigFp: a.sigFp, spub: a.spub }, null), 'ignore');
  eq(MB.rekeyDecision(e, p(6000), { sigFp: a.sigFp, spub: a.spub }, null), 'offer');
  eq(MB.rekeyDecision(e, p(6000), { sigFp: a.sigFp, spub: a.spub }, a.spub), 'apply');
  eq(MB.rekeyDecision(e, p(4000), { sigFp: a.sigFp, spub: a.spub }, a.spub), 'ignore');
  eq(MB.rekeyDecision({ room: 'r', key: RK, keyTs: 1 }, p(6000), { sigFp: a.sigFp, spub: a.spub }, a.spub), 'ignore');
});
check("fix I1: a rekey needs the member's full signing key, not just its fingerprint", async () => {
  const a = await memberSig();
  const e = { room: 'r' };
  MB.noteMember(e, { sigFp: a.sigFp, name: 'A', spub: a.spub, ts: 1 });
  const p = { kind: 'room-rekey', room: 'r', key: RK, kv: 2, ts: 10 };
  eq(MB.rekeyDecision(e, p, { sigFp: a.sigFp, spub: { x: 'lookalike', y: a.spub.y } }, null), 'ignore');
  eq(MB.rekeyDecision(e, p, { sigFp: a.sigFp, spub: a.spub }, { x: 'mine', y: a.spub.y }), 'offer');
  const bare = { room: 'r' };
  MB.noteMember(bare, { sigFp: a.sigFp, name: 'A', ts: 1 });
  eq(MB.rekeyDecision(bare, p, { sigFp: a.sigFp, spub: a.spub }, null), 'ignore');
});
check('fix I4: a rekey keeps only the listed members and the sender', () => {
  const e = { room: 'r' };
  for (const fp of ['a', 'b', 'c', 'me']) MB.noteMember(e, { sigFp: fp, name: fp, ts: 1 });
  MB.keepMembers(e, ['b', 'me'], 'a');
  deepEq(Object.keys(e.members).sort(), ['a', 'b', 'me']);
  MB.keepMembers(e, 'junk', 'a');
  deepEq(Object.keys(e.members).sort(), ['a', 'b', 'me']);
});
check('fix I5: an envelope from another author is ignored', async () => {
  const k = await IV.inviteKeys(INV_TOKEN);
  const content = await IV.sealInvite(k.aes, invBody());
  const s = new FakeSock((ws, sub) => { ws.emit(['EVENT', sub, { id: 'copy', pubkey: 'eve', content }]); setTimeout(() => ws.emit(['EVENT', sub, { id: 'real', pubkey: 'pk1', content }]), 10); });
  const got = await IV.fetchInvite([s], k.topic, k.aes, { timeoutMs: 500, author: 'pk1' });
  eq(got.status, 'found');
  eq(got.evId, 'real');
  deepEq(JSON.parse(s.sent[0])[2].authors, ['pk1']);
});
check('fix I7: no relay answering is offline, not gone', async () => {
  const k = await IV.inviteKeys(INV_TOKEN);
  eq((await IV.fetchInvite([], k.topic, k.aes)).status, 'offline');
  eq((await IV.fetchInvite([new FakeSock(null)], k.topic, k.aes, { timeoutMs: 80, retryMs: 40 })).status, 'offline');
  const empty = new FakeSock((ws, sub) => setTimeout(() => ws.emit(['EOSE', sub]), 5));
  eq((await IV.fetchInvite([empty, new FakeSock(null)], k.topic, k.aes, { timeoutMs: 600, retryMs: 30 })).status, 'gone');
});
check('fix I2: a link proves the signing key belongs to the identity key', async () => {
  const a = await memberSig();
  const pub = { x: 'PX', y: 'PY' };
  const s = await SG.signLink(a.key, pub);
  eq(await SG.verifyLink(pub, a.spub, s), true);
  eq(await SG.verifyLink({ x: 'QX', y: 'PY' }, a.spub, s), false);
  const b = await memberSig();
  eq(await SG.verifyLink(pub, b.spub, s), false);
  eq(await SG.verifyLink(pub, a.spub, 'junk'), false);
  eq(await SG.verifyLink(pub, a.spub, undefined), false);
});
check('fix I2: a contact signing key without a valid link is ignored', async () => {
  window.MentriaStore = memStore();
  const a = await memberSig();
  const pub = { x: 'X7', y: 'Y7' };
  await CIDM.addContact({ name: 'Eve', pub, spub: a.spub });
  eq(CIDM.contactByPub(pub).spub, undefined);
  await CIDM.addContact({ name: 'Eve', pub, spub: a.spub, ssig: 'bad', annTs: 3 });
  eq(CIDM.contactByPub(pub).spub, undefined);
  await CIDM.addContact({ name: 'Eve', pub, spub: a.spub, ssig: await SG.signLink(a.key, pub), annTs: 4 });
  deepEq(CIDM.contactByPub(pub).spub, a.spub);
  const code = CIDM.encodeContactCode({ name: 'A' }, pub, null, { spub: a.spub, s: await SG.signLink(a.key, pub) });
  const dec = CIDM.decodeContactCode(code);
  deepEq(dec.spub, a.spub);
  eq(await SG.verifyLink(pub, dec.spub, dec.ssig), true);
});
check('fix I8: a files room whose key changes is rejoined', async () => {
  const joined = [];
  const fr = new F.FilesRooms({ transfers: stubT(), join: (id) => { joined.push(id); return stubRoom(); }, max: 6 });
  await fr.sync([{ id: 't1', roomName: 'r', b64Key: KEY, kv: 2, priority: 1 }]);
  await fr.sync([{ id: 't1', roomName: 'r', b64Key: KEY, kv: 2, priority: 1 }]);
  eq(joined.length, 1);
  await fr.sync([{ id: 't1', roomName: 'r', b64Key: KEY2, kv: 2, priority: 1 }]);
  eq(joined.length, 2);
  ok(joined[0] !== joined[1]);
});

const BK = new Uint8Array(Array.from({ length: 32 }, (_, i) => i + 1));
const bridgeGolden = (k) => {
  const sub = (info) => Buffer.from(hkdfSync('sha256', Buffer.from(k), Buffer.from('mentria-bridge-v1'), Buffer.from(info), 32));
  return { aes: sub('aes').toString('hex'), topic: createHmac('sha256', sub('topic')).update('mentria-bridge-topic-v1').digest('base64url') };
};
const pairT = () => { const a = new Set(), b = new Set(); return { left: { publish: async (c) => { for (const f of b) f(c); }, onEvent: (f) => a.add(f) }, right: { publish: async (c) => { for (const f of a) f(c); }, onEvent: (f) => b.add(f) } }; };
check("bridge: site keys match the daemon's goldens", async () => {
  const k = await BR.keysFromBridgeKey(BK);
  const g = bridgeGolden(BK);
  eq(k.topic, g.topic);
  const gk = await crypto.subtle.importKey('raw', Buffer.from(g.aes, 'hex'), { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, gk, new TextEncoder().encode('{"t":"ok"}')));
  deepEq(await BR.open(k.aes, JSON.stringify({ v: 1, iv: Buffer.from(iv).toString('base64url'), ct: Buffer.from(ct).toString('base64url') })), { t: 'ok' });
  const frames = BR.splitFrames({ pad: 'é'.repeat(50000) });
  ok(frames.length >= 3 && frames.every((f) => Buffer.from(f.d, 'base64url').length <= 30000));
  const r = new BR.Reassembler();
  let out = null;
  for (const f of frames.slice().reverse()) out = r.push(f) || out;
  eq(out.pad.length, 50000);
  const code = BR.bridgeCode({ k: BK, spub: { x: 'X', y: 'Y' }, sigFp: 'abcd-efgh' });
  ok(code.startsWith('MB1.'));
  deepEq(JSON.parse(Buffer.from(code.slice(4), 'base64url').toString()), { v: 1, k: Buffer.from(BK).toString('base64url'), spub: { x: 'X', y: 'Y' }, sigFp: 'abcd-efgh' });
});
check('bridge: the bridge key comes from the identity secret and differs from the self room', async () => {
  const secret = new Uint8Array(32).fill(5);
  const k = await BR.bridgeKeyFromSecret(secret);
  eq(Buffer.from(k).toString('hex'), Buffer.from(hkdfSync('sha256', Buffer.from(secret), Buffer.from('mentria-bridge-v1'), Buffer.from('bridge-key|v1'), 32)).toString('hex'));
  const self = await SF.selfRoomFor(secret, 0);
  ok(Buffer.from(k).toString('base64url') !== self.b64Key);
  ok(Buffer.from(k).toString('hex') !== Buffer.from(await BR.bridgeKeyFromSecret(new Uint8Array(32).fill(6))).toString('hex'));
});
check('client: a reconnect resumes from the newest turn without duplicating cards', async () => {
  const keys = await BR.keysFromBridgeKey(BK);
  const t = pairT();
  const c = BR.createBridgeClient({ transport: t.left, keys, sign: async (sid, cmid, body) => body });
  const send = async (m) => { for (const f of BR.splitFrames(m)) await t.right.publish(await BR.seal(keys.aes, f)); };
  const msg = (i) => ({ id: 'm' + i, role: i ? 'assistant' : 'user', ts: i, parts: [{ type: 'text', text: 't' + i }] });
  await send({ t: 'turn', sid: 's', n: 4, from: 0, msgs: [0, 1, 2].map(msg), earlier: false, done: false });
  await send({ t: 'turn', sid: 's', n: 4, from: 2, msgs: [2, 3].map(msg), earlier: false, done: false });
  await send({ t: 'turn', sid: 's', n: 4, from: 0, msgs: [0, 1, 2, 3].map(msg), earlier: false, done: true });
  await new Promise((r) => setTimeout(r, 30));
  const turn = c.turn('s', 4);
  deepEq(turn.msgs.map((m) => m.id), ['m0', 'm1', 'm2', 'm3']);
  eq(turn.done, true);
  await send({ t: 'turn', sid: 's', n: 5, from: 70, msgs: [70, 71].map(msg), earlier: true, done: false });
  await send({ t: 'turn', sid: 's', n: 5, from: 10, msgs: [10, 11].map(msg), earlier: true, done: false });
  await new Promise((r) => setTimeout(r, 30));
  deepEq(c.turn('s', 5).msgs.map((m) => m.id), ['m10', 'm11', 'm70', 'm71']);
  deepEq(c.turns('s'), [4, 5]);
});
check('client: say and verdict go out signed for their session', async () => {
  const keys = await BR.keysFromBridgeKey(BK);
  const t = pairT();
  const signed = [];
  const c = BR.createBridgeClient({ transport: t.left, keys, device: 'iPhone', sign: async (sid, cmid, body) => { signed.push({ sid, cmid }); return Object.assign({}, body, { sg: 'S' }); } });
  const got = [];
  const r = new BR.Reassembler();
  t.right.onEvent(async (x) => { const f = await BR.open(keys.aes, x); const m = f && r.push(f); if (m) got.push(m); });
  const cmid = await c.say('s9', 'hello');
  await c.verdict('s9', 'abcde', 'allow');
  await new Promise((res) => setTimeout(res, 30));
  eq(got[0].t, 'say'); eq(got[0].text, 'hello'); eq(got[0].cmid, cmid); eq(got[0].device, 'iPhone'); eq(got[0].sg, 'S');
  eq(got[1].t, 'verdict'); eq(got[1].request_id, 'abcde'); eq(got[1].behavior, 'allow');
  deepEq(signed.map((x) => x.sid), ['s9', 's9']);
});
check('home: agent rows show under All and AI', () => {
  const src = { agents: [{ sid: 's1', name: 'Site session', online: true, lastTs: 50, preview: 'running on your Mac' }], contacts: [{ fp: 'c1', name: 'Zed' }] };
  const all = H.homeRows(src);
  const a = all.find((r) => r.kind === 'agent');
  eq(a.key, 'agent:s1'); eq(a.title, 'Site session'); eq(a.preview, 'running on your Mac'); eq(a.ts, 50);
  eq(H.homeRows(src, { filter: 'ai' }).filter((r) => r.kind === 'agent').length, 1);
  eq(H.homeRows(src, { filter: 'people' }).filter((r) => r.kind === 'agent').length, 0);
});

check('view: the window keeps 40 turns and 60 cards per turn', () => {
  const card = (i) => ({ id: 'c' + i, role: 'assistant', parts: [{ type: 'text', text: 'x' + i }] });
  const turns = Array.from({ length: 45 }, (_, n) => ({ n, msgs: [card(0), card(1)], earlier: false }));
  turns.push({ n: 45, msgs: Array.from({ length: 1200 }, (_, i) => card(i)), earlier: false });
  const w = AV.agentWindow(turns, { maxTurns: 40, maxCards: 60 });
  eq(w.shown.length, 40);
  eq(w.shown[0].n, 6);
  eq(w.earlierTurns, true);
  const big = w.shown.at(-1);
  eq(big.msgs.length, 60);
  eq(big.msgs.at(-1).id, 'c1199');
  eq(big.earlierCards, true);
  eq(w.shown[0].earlierCards, false);
  const open = AV.agentWindow(turns, { maxTurns: 40, maxCards: 60, expanded: new Set([45]) });
  eq(open.shown.at(-1).msgs.length, 1200);
  eq(AV.agentWindow([{ n: 0, msgs: [card(1)], earlier: false }]).earlierTurns, false);
  eq(AV.agentWindow([{ n: 3, msgs: [card(1)], earlier: false }]).earlierTurns, true);
});

check('say: a sent line is matched to its prompt once', () => {
  const at = 1000000;
  const pending = [{ cmid: 'p1', text: 'run the tests', at }, { cmid: 'p2', text: 'run the tests', at: at + 10 }, { cmid: 'p3', text: 'other', at }];
  const msgs = [{ id: 'u1', role: 'user', via: 'phone', ts: at + 3000, parts: [{ type: 'text', text: 'run the tests' }] }, { id: 'a1', role: 'assistant', ts: at + 4000, parts: [{ type: 'text', text: 'ok' }] }];
  deepEq(AV.matchPending(pending, msgs).map((p) => p.cmid), ['p2', 'p3']);
  const late = [{ id: 'u9', role: 'user', via: 'phone', ts: at + 5 * 60000, parts: [{ type: 'text', text: 'other' }] }];
  deepEq(AV.matchPending(pending, late).map((p) => p.cmid), ['p1', 'p2', 'p3']);
  const typed = [{ id: 'u8', role: 'user', ts: at + 1000, parts: [{ type: 'text', text: 'other' }] }];
  deepEq(AV.matchPending(pending, typed).map((p) => p.cmid), ['p1', 'p2', 'p3']);
});
check('perm: a resolved request clears and a late verdict is dropped', () => {
  const perm = { request_id: 'abcde', ts: 5000 };
  eq(AV.permResolved(perm, [{ role: 'assistant', ts: 4000, parts: [{ type: 'tool_result', callId: 'x' }] }]), false);
  eq(AV.permResolved(perm, [{ role: 'assistant', ts: 6000, parts: [{ type: 'text', text: 'thinking' }] }]), false);
  eq(AV.permResolved(perm, [{ role: 'assistant', ts: 6000, parts: [{ type: 'tool_result', callId: 'x' }] }]), true);
  eq(AV.permResolved(perm, [{ role: 'user', ts: 7000, parts: [{ type: 'text', text: 'next' }] }]), true);
  eq(AV.permResolved(null, []), true);
});

check('fix I3: every sealed frame stays under 60 KB', async () => {
  const keys = await BR.keysFromBridgeKey(BK);
  const nasty = ('"\\\u0001\u0002' + 'é漢' + '\n\t').repeat(30000);
  const frames = BR.splitFrames({ t: 'turn', msgs: [{ parts: [{ type: 'text', text: nasty }] }] });
  for (const f of frames) ok((await BR.seal(keys.aes, f)).length <= 60000);
  const r = new BR.Reassembler();
  let out = null;
  for (const f of frames) out = r.push(f) || out;
  eq(out.msgs[0].parts[0].text, nasty);
});
check("fix I5: the approval card picks only this session's requests", () => {
  const perms = [{ sid: 'A', request_id: 'aaaaa', ts: 10 }, { sid: 'B', request_id: 'bbbbb', ts: 20 }];
  const msgsA = [{ role: 'assistant', ts: 30, parts: [{ type: 'tool_result', callId: 'x' }] }];
  const r = AV.visiblePerm(perms, 'A', msgsA);
  eq(r.perm, null);
  deepEq(r.kept.map((p) => p.request_id), ['bbbbb']);
  const r2 = AV.visiblePerm(perms, 'B', []);
  eq(r2.perm.request_id, 'bbbbb');
  deepEq(r2.kept.map((p) => p.request_id), ['aaaaa', 'bbbbb']);
});
check('fix I9: reset drops held turns', async () => {
  const keys = await BR.keysFromBridgeKey(BK);
  const t = pairT();
  const c = BR.createBridgeClient({ transport: t.left, keys, sign: async (sid, cmid, body) => body });
  const send = async (m) => { for (const f of BR.splitFrames(m)) await t.right.publish(await BR.seal(keys.aes, f)); };
  await send({ t: 'turn', sid: 's', n: 1, from: 0, msgs: [{ id: 'm', role: 'user', parts: [] }], earlier: false, done: false });
  await new Promise((r) => setTimeout(r, 20));
  deepEq(c.turns('s'), [1]);
  c.reset('s');
  deepEq(c.turns('s'), []);
});
check('fix M5: the composer waits for a channel', async () => {
  const keys = await BR.keysFromBridgeKey(BK);
  const t = pairT();
  let clock = 1000;
  const c = BR.createBridgeClient({ transport: t.left, keys, sign: async (sid, cmid, body) => body, now: () => clock });
  const send = async (m) => { for (const f of BR.splitFrames(m)) await t.right.publish(await BR.seal(keys.aes, f)); };
  eq(c.channel('s'), false);
  await send({ t: 'chan', sid: 's' });
  await new Promise((r) => setTimeout(r, 20));
  eq(c.channel('s'), true);
  clock += 80000;
  eq(c.channel('s'), false);
});
check('fix C1: the client sends a cheap watch', async () => {
  const keys = await BR.keysFromBridgeKey(BK);
  const t = pairT();
  const c = BR.createBridgeClient({ transport: t.left, keys, sign: async (sid, cmid, body) => body });
  const got = [];
  const r = new BR.Reassembler();
  t.right.onEvent(async (x) => { const f = await BR.open(keys.aes, x); const m = f && r.push(f); if (m) got.push(m); });
  await c.watch('s7');
  await new Promise((res) => setTimeout(res, 20));
  deepEq(got, [{ t: 'watch', sid: 's7' }]);
});

check('fix: the client sends a signed answer to an ask', async () => {
  const keys = await BR.keysFromBridgeKey(BK);
  const t = pairT();
  const signed = [];
  const c = BR.createBridgeClient({ transport: t.left, keys, device: 'iPhone', sign: async (room, cmid, body) => { signed.push(room); return Object.assign({}, body, { sg: { pub: 'P', ts: 1, s: 'S' } }); } });
  const got = [];
  const r = new BR.Reassembler();
  t.right.onEvent(async (x) => { const f = await BR.open(keys.aes, x); const m = f && r.push(f); if (m) got.push(m); });
  const cmid = await c.answer('s9', 'abcdefghijkl', [{ labels: ['blue.txt'] }]);
  await new Promise((res) => setTimeout(res, 20));
  eq(got.length, 1);
  eq(got[0].t, 'answer');
  eq(got[0].cmid, cmid);
  eq(got[0].id, 'abcdefghijkl');
  deepEq(got[0].answers, [{ labels: ['blue.txt'] }]);
  eq(got[0].sg.s, 'S');
  deepEq(signed, ['s9']);
});

const devStoreCtx = () => { const ctx = { localStorage: new MemoryStorage(), dispatchEvent: () => true, CustomEvent: class { constructor(n, o) { this.detail = o && o.detail; } }, Blob, navigator: {} }; ctx.window = ctx; vm.runInNewContext(readFileSync(join(repo, 'src/assets/js/mentria-store.js'), 'utf8'), ctx, { filename: 'mentria-store.js' }); return ctx.MentriaStore; };
const newDevice = async (name = 'Mac', kind = 'mac') => {
  window.MentriaStore = memStore();
  const me = await DK.ensureDeviceKeys();
  return { me, store: window.MentriaStore, entry: { sigFp: me.sign.sigFp, spub: me.sign.spub, dh: me.dh.pub, name, kind, added: Date.now() } };
};
check('devkey: made once, wrapped, local only', async () => {
  fakeIdentity({ unlocked: true });
  window.MentriaStore = memStore();
  const a = await DK.ensureDeviceKeys();
  const b = await DK.ensureDeviceKeys();
  eq(a.sign.sigFp, b.sign.sigFp);
  deepEq(a.dh.pub, b.dh.pub);
  eq(a.sign.sigFp, await SG.sigFingerprint(a.sign.spub));
  const rec = MentriaStore.get('comms', 'devkey');
  eq(rec.v, 1);
  ok(rec.sign.wrapped.ct && rec.dh.wrapped.ct);
  no(JSON.stringify(rec).includes('"d"'));
  eq(MentriaStore.get('comms', 'idkeys'), null);
  const out = await SG.signBody(a.sign.signKey, a.sign.spub, 'r', 'c', { t: 1 });
  eq((await SG.verifyBody(out, 'r', 'c')).ok, true);
  ok(devStoreCtx().isLocalOnly('comms.devkey'));
  fakeIdentity({ unlocked: false });
  let threw = false;
  try { await DK.ensureDeviceKeys(); } catch (_) { threw = true; }
  ok(threw);
});
check('devices: genesis verifies; tampering fails', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice();
  const list = await DV.makeGenesis(A.me, A.entry);
  eq(list.ver, 1);
  eq(list.kind, 'mentria-devices');
  eq(list.by, A.entry.sigFp);
  eq(await DV.verifyList(list), true);
  deepEq(DV.trustedFps(list), [A.entry.sigFp]);
  eq(await DV.verifyList(Object.assign({}, list, { ver: 2 })), false);
  eq(await DV.verifyList(Object.assign({}, list, { devices: list.devices.concat([Object.assign({}, A.entry, { sigFp: 'zzzz-zzzz' })]) })), false);
  eq(await DV.verifyList(Object.assign({}, list, { removed: [A.entry.sigFp] })), false);
  const { sg, ...bare } = list;
  eq(await DV.verifyList(bare), false);
  eq(await DV.verifyList(null), false);
});
check('devices: removed device cannot sign an accepted list', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac');
  const B = await newDevice('iPhone', 'iphone');
  let list = await DV.makeGenesis(A.me, A.entry);
  list = await DV.withDevice(list, A.me, B.entry);
  eq(list.ver, 2);
  eq(await DV.verifyList(list), true);
  deepEq(DV.trustedFps(list).sort(), [A.entry.sigFp, B.entry.sigFp].sort());
  const cut = await DV.withoutDevice(list, A.me, B.entry.sigFp);
  eq(cut.ver, 3);
  eq(await DV.verifyList(cut), true);
  deepEq(cut.removed, [B.entry.sigFp]);
  deepEq(DV.trustedFps(cut), [A.entry.sigFp]);
  const forged = await DV.withDevice(Object.assign({}, cut, { by: B.entry.sigFp }), B.me, Object.assign({}, B.entry, { added: 2 })).catch(() => null);
  ok(forged === null || (await DV.verifyList(forged)) === false);
  let selfThrew = false;
  try { await DV.withoutDevice(cut, A.me, A.entry.sigFp); } catch (_) { selfThrew = true; }
  ok(selfThrew);
});
check('devices: join with a fresh invite nonce auto-adds; without one asks', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac');
  const B = await newDevice('iPhone', 'iphone');
  const list = await DV.makeGenesis(A.me, A.entry);
  const invite = await DV.makeInvite(A.me);
  ok(invite.exp - Date.now() <= 15 * 60 * 1000 && invite.exp - Date.now() > 14 * 60 * 1000);
  const join = await DV.makeJoin(B.entry, invite.nonce, B.me);
  const r = await DV.handleJoin(list, join, invite, A.me);
  ok(r.list);
  eq(await DV.verifyList(r.list), true);
  ok(DV.trustedFps(r.list).includes(B.entry.sigFp));
  const cold = await DV.handleJoin(list, await DV.makeJoin(B.entry, '', B.me), invite, A.me);
  eq(cold.list, undefined);
  eq(cold.ask.sigFp, B.entry.sigFp);
  const stale = Object.assign({}, invite, { exp: Date.now() - 1 });
  eq((await DV.handleJoin(list, join, stale, A.me)).list, undefined);
  const forgedJoin = Object.assign({}, join, { entry: Object.assign({}, join.entry, { name: 'Evil' }) });
  deepEq(await DV.handleJoin(list, forgedJoin, invite, A.me), {});
});
check('devices: a removed sigFp is never re-added', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac');
  const B = await newDevice('iPhone', 'iphone');
  let list = await DV.withDevice(await DV.makeGenesis(A.me, A.entry), A.me, B.entry);
  list = await DV.withoutDevice(list, A.me, B.entry.sigFp);
  const invite = await DV.makeInvite(A.me);
  deepEq(await DV.handleJoin(list, await DV.makeJoin(B.entry, invite.nonce, B.me), invite, A.me), {});
  let threw = false;
  try { await DV.withDevice(list, A.me, B.entry); } catch (_) { threw = true; }
  ok(threw);
});
check('devices: joins and invites merge without losing entries', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac');
  const B = await newDevice('iPhone', 'iphone');
  const C = await newDevice('iPad', 'ipad');
  const jb = await DV.makeJoin(B.entry, '', B.me);
  const jc = await DV.makeJoin(C.entry, '', C.me);
  const m = DV.mergeJoins({ [B.entry.sigFp]: jb }, { [C.entry.sigFp]: jc });
  deepEq(Object.keys(m).sort(), [B.entry.sigFp, C.entry.sigFp].sort());
  const i1 = await DV.makeInvite(A.me);
  const i2 = Object.assign({}, i1, { exp: i1.exp + 5 });
  eq(DV.mergeInvites(i1, i2), i2);
  eq(DV.mergeInvites(i2, i1), i2);
});


check('devices: same-ver lists merge to one signed list, never an unsigned union', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac');
  const B = await newDevice('iPhone', 'iphone');
  const C = await newDevice('iPad', 'ipad');
  const base = await DV.makeGenesis(A.me, A.entry);
  const left = await DV.withDevice(base, A.me, B.entry);
  const right = await DV.withDevice(base, A.me, C.entry);
  const m = DV.mergeDeviceRecords(left, right);
  ok(m === left || m === right);
  eq(DV.mergeDeviceRecords(right, left), m);
  eq(m.needsSign, undefined);
  const forged = { v: 1, kind: 'mentria-devices', ver: 99, ts: 1, devices: [A.entry], removed: [B.entry.sigFp], by: A.entry.sigFp, needsSign: true };
  eq(DV.mergeDeviceRecords(left, forged), left);
  eq(DV.mergeDeviceRecords(forged, left), left);
});
check('devices: an unsigned or forged list from sync is never signed or adopted', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac');
  const B = await newDevice('iPhone', 'iphone');
  const L = await newDevice('Lost', 'iphone');
  let trust = await DV.withDevice(await DV.withDevice(await DV.makeGenesis(A.me, A.entry), A.me, B.entry), A.me, L.entry);
  trust = await DV.withoutDevice(trust, A.me, L.entry.sigFp);
  const unsigned = { v: 1, kind: 'mentria-devices', ver: trust.ver + 50, ts: 1, devices: [A.entry], removed: [B.entry.sigFp, L.entry.sigFp], by: A.entry.sigFp, needsSign: true };
  eq(await DV.acceptList(trust, unsigned), false);
  eq(await DV.foldLists(trust, unsigned, A.me), null);
  const byLost = await DV.makeGenesis(L.me, L.entry);
  const lostFamily = await DV.withDevice(Object.assign({}, byLost, { ver: trust.ver + 1 }), L.me, A.entry).catch(() => null);
  ok(lostFamily === null || (await DV.acceptList(trust, lostFamily)) === false);
  eq(await DV.foldLists(trust, byLost, A.me), null);
  const solo = await DV.makeGenesis(A.me, A.entry);
  eq(await DV.acceptList(solo, await DV.withDevice(await DV.makeGenesis(L.me, L.entry), L.me, A.entry)), false);
  eq(await DV.acceptList(null, trust), false);
});
check('devices: removals are permanent and version jumps are bounded', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac');
  const B = await newDevice('iPhone', 'iphone');
  const L = await newDevice('Lost', 'iphone');
  const v1 = await DV.withDevice(await DV.withDevice(await DV.makeGenesis(A.me, A.entry), A.me, B.entry), A.me, L.entry);
  const cut = await DV.withoutDevice(v1, A.me, L.entry.sigFp);
  eq(await DV.acceptList(v1, cut), true);
  const sneaky = await DV.signList(B.me, cut.ver + 1, cut.devices.concat([L.entry]), []);
  eq(await DV.acceptList(cut, sneaky), false);
  const forgetful = await DV.signList(B.me, cut.ver + 1, cut.devices, []);
  eq(await DV.acceptList(cut, forgetful), false);
  const huge = await DV.signList(B.me, cut.ver + 65, cut.devices, cut.removed);
  eq(await DV.acceptList(cut, huge), false);
  const fine = await DV.signList(B.me, cut.ver + 64, cut.devices, cut.removed);
  eq(await DV.acceptList(cut, fine), true);
});
check('devices: a fold uses only verified lists from trusted signers and keeps removals', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac');
  const B = await newDevice('iPhone', 'iphone');
  const C = await newDevice('iPad', 'ipad');
  const D = await newDevice('Phone', 'android');
  const base = await DV.withDevice(await DV.withDevice(await DV.makeGenesis(A.me, A.entry), A.me, B.entry), A.me, C.entry);
  const mine = await DV.withoutDevice(base, A.me, C.entry.sigFp);
  const theirs = await DV.withDevice(base, B.me, D.entry);
  const r = await DV.foldLists(mine, theirs, A.me);
  eq(r.list.ver, Math.max(mine.ver, theirs.ver) + 1);
  eq(await DV.verifyList(r.list), true);
  deepEq(DV.trustedFps(r.list).sort(), [A.entry.sigFp, B.entry.sigFp, D.entry.sigFp].sort());
  ok(r.list.removed.includes(C.entry.sigFp));
  deepEq(r.removed.map((d) => d.sigFp), []);
  const r2 = await DV.foldLists(theirs, mine, B.me);
  deepEq(r2.removed.map((d) => d.sigFp), [C.entry.sigFp]);
});
check('devices: a solo device adopts a family list only through canAdopt', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac');
  const B = await newDevice('iPhone', 'iphone');
  const fam = await DV.withDevice(await DV.makeGenesis(A.me, A.entry), A.me, B.entry);
  const soloB = await DV.makeGenesis(B.me, B.entry);
  const signer = await DV.canAdopt(soloB, fam, B.entry.sigFp);
  eq(signer.sigFp, A.entry.sigFp);
  eq(await DV.canAdopt(fam, fam, B.entry.sigFp), null);
  eq(await DV.canAdopt(soloB, await DV.makeGenesis(A.me, A.entry), B.entry.sigFp), null);
  eq(await DV.canAdopt(soloB, Object.assign({}, fam, { ver: 9 }), B.entry.sigFp), null);
});
check('devices: an invite lasts 15 minutes and is consumed by the join it admits', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac');
  const B = await newDevice('iPhone', 'iphone');
  const list = await DV.makeGenesis(A.me, A.entry);
  const invite = await DV.makeInvite(A.me);
  const r = await DV.handleJoin(list, await DV.makeJoin(B.entry, invite.nonce, B.me), invite, A.me);
  eq(r.consumed, true);
  ok(r.list);
  const old = await DV.makeInvite(A.me, { ttlMs: 16 * 60 * 1000 });
  eq((await DV.handleJoin(list, await DV.makeJoin(B.entry, old.nonce, B.me), old, A.me)).list, undefined);
});
check('id: a contact shared by my device keeps the signing key that contact itself announced', async () => {
  window.MentriaStore = memStore();
  const sam = await pubPair();
  const samSig = await memberSig(), other = await memberSig();
  await CIDM.addContact({ name: 'Sam', pub: sam, spub: samSig.spub, ssig: await SG.signLink(samSig.key, sam), annTs: 10 });
  await CIDM.takeContacts({ list: [{ name: 'Sam', pub: sam, spub: other.spub, ssig: await SG.signLink(other.key, sam), addedAt: 5, annTs: 11 }] });
  deepEq(CIDM.contactByPub(sam).spub, samSig.spub);
});
check('id: a different signing key from another device is flagged, and the contact itself can settle it', async () => {
  window.MentriaStore = memStore();
  const sam = await pubPair();
  const samSig = await memberSig(), other = await memberSig(), next = await memberSig();
  const from = async (sig, annTs) => ({ name: 'Sam', pub: sam, spub: sig.spub, ssig: await SG.signLink(sig.key, sam), annTs, addedAt: 5 });
  await CIDM.addContact(await from(samSig, 10));
  eq(CIDM.contactByPub(sam).keyDiff, undefined);
  await CIDM.takeContacts({ list: [await from(other, 11)] });
  eq(CIDM.contactByPub(sam).keyDiff, true);
  no(JSON.stringify(CIDM.contactsForDevices()).includes('keyDiff'));
  await CIDM.takeContacts({ list: [await from(samSig, 12)] });
  eq(CIDM.contactByPub(sam).keyDiff, undefined);
  await CIDM.takeContacts({ list: [await from(other, 13)] });
  await CIDM.addContact(await from(next, 99));
  deepEq(CIDM.contactByPub(sam).spub, next.spub);
  eq(CIDM.contactByPub(sam).keyDiff, undefined);
});

const OWN = await need('/assets/js/comms/own-sync.js');
const ownHub = () => {
  const nodes = new Map();
  const wires = [];
  const settle = async () => { for (let i = 0; i < 400; i++) { await new Promise((r) => setTimeout(r, 1)); if (wires.at !== wires.length) { wires.at = wires.length; i = 370; } } };
  const add = (id, dev, trusts, over = {}) => {
    const got = [], joins = [], intros = [];
    const n = { id, dev, trusts: new Set(trusts.map((x) => x.entry.sigFp)), got, joins, intros, links: new Set(), swap: (d) => d };
    const act = { onMessage: null, send: async (data, o) => { const to = o && o.target; const list = to ? [to] : [...n.links]; for (const t of list) { const m = JSON.parse(JSON.stringify(n.swap(data, t))); wires.push({ from: id, to: t, data: m }); const peer = nodes.get(t); if (peer && peer.links.has(id) && peer.act.onMessage) setTimeout(() => peer.act.onMessage(m, { peerId: id }), 0); } } };
    n.act = act;
    n.sync = new OWN.OwnSync(Object.assign({
      me: async () => ({ spub: dev.me.sign.spub, signKey: dev.me.sign.signKey }),
      binding: (_, peerId) => ({ local: 'cert-' + id, remote: 'cert-' + peerId }),
      trusted: (spub) => [...nodes.values()].some((x) => n.trusts.has(x.dev.entry.sigFp) && x.dev.entry.spub.x === spub.x && x.dev.entry.spub.y === spub.y),
      intro: async () => ({ size: n.trusts.size + 1 }),
      onIntro: async (spub, d) => { intros.push({ spub, d }); return n.join || null; },
      onJoin: async (spub, join) => { joins.push({ spub, join }); },
      read: () => ({ list: ['from ' + id] }),
      take: async (d, info) => { got.push({ d, trusted: info.trusted, spub: info.spub }); }
    }, over));
    n.sync.bind({ makeAction: () => act });
    nodes.set(id, n);
    return n;
  };
  const link = (a, b) => { a.links.add(b.id); b.links.add(a.id); a.sync.hello(b.id); b.sync.hello(a.id); };
  return { nodes, wires, add, link, settle };
};
const lists = (n) => n.got.filter((x) => x.trusted).flatMap((x) => x.d.list || []);
const ownTrio = async () => { fakeIdentity({ unlocked: true }); const out = []; for (const [n, k] of [['Mac', 'mac'], ['iPhone', 'iphone'], ['Lost', 'android']]) out.push(await newDevice(n, k)); return out; };
check('own-sync: two devices that trust each other share, and a change is pushed', async () => {
  const [A, B] = await ownTrio();
  const h = ownHub(); const a = h.add('a', A, [B]), b = h.add('b', B, [A]);
  h.link(a, b); await h.settle();
  ok(lists(a).includes('from b')); ok(lists(b).includes('from a'));
  const n = b.got.length; a.sync.push(); await new Promise((r) => setTimeout(r, 500)); await h.settle();
  ok(b.got.length > n);
  ok(h.wires.filter((w) => w.data.t === 'm').every((w) => w.data.b && w.data.b.sg && w.data.b.sg.s));
  const total = h.wires.length; await h.settle(); eq(h.wires.length, total);
});
check('own-sync: a device I do not trust is sent nothing and changes nothing', async () => {
  const [A, , X] = await ownTrio();
  const h = ownHub(); const a = h.add('a', A, []), x = h.add('x', X, [A]);
  h.link(a, x); await h.settle(); a.sync.push(); await new Promise((r) => setTimeout(r, 500)); await h.settle();
  no(JSON.stringify(h.wires.filter((w) => w.from === 'a')).includes('from a'));
  deepEq(lists(a), []); deepEq(lists(x), []);
});
check('own-sync: removing a device stops it at once, and trusting one later catches up', async () => {
  const [A, B] = await ownTrio();
  const h = ownHub(); const a = h.add('a', A, [B]), b = h.add('b', B, [A]);
  h.link(a, b); await h.settle();
  a.trusts.clear(); const mark = h.wires.length;
  a.sync.push(); b.sync.push(); await new Promise((r) => setTimeout(r, 500)); await h.settle();
  no(JSON.stringify(h.wires.slice(mark).filter((w) => w.from === 'a')).includes('from a'));
  const before = lists(a).length; eq(a.got.filter((x) => !x.trusted).length > 0, true); eq(lists(a).length, before);
  a.trusts.add(B.entry.sigFp); a.sync.push(); await new Promise((r) => setTimeout(r, 500)); await h.settle();
  ok(lists(a).length > before);
});
check('own-sync: a middle device cannot pass off another device\'s proof as its own', async () => {
  const [A, B, X] = await ownTrio();
  const h = ownHub(); const a = h.add('a', A, [B]), b = h.add('b', B, [A]);
  const relay = new Map([['a', 'b'], ['b', 'a']]);
  const x = { id: 'x', dev: X, links: new Set(['a', 'b']), act: { onMessage: (m, c) => { h.wires.push({ from: 'x', to: relay.get(c.peerId), data: m }); h.nodes.get(relay.get(c.peerId)).act.onMessage(m, { peerId: 'x' }); } } };
  h.nodes.set('x', x); a.links.add('x'); b.links.add('x');
  a.sync.hello('x'); b.sync.hello('x'); await h.settle();
  deepEq(a.got, []); deepEq(b.got, []);
  no(JSON.stringify(h.wires).includes('from a')); no(JSON.stringify(h.wires).includes('from b'));
});
check('own-sync: a replayed, altered or re-signed message is dropped', async () => {
  const [A, B, X] = await ownTrio();
  const h = ownHub(); const a = h.add('a', A, [B]), b = h.add('b', B, [A]);
  h.link(a, b); await h.settle();
  const data = h.wires.filter((w) => w.from === 'b' && w.data.t === 'm' && w.data.b.k === 'data').pop().data;
  const n = a.got.length; const say = async (m) => { a.act.onMessage(JSON.parse(JSON.stringify(m)), { peerId: 'b' }); await h.settle(); };
  await say(data); eq(a.got.length, n);
  await say({ t: 'm', b: Object.assign({}, data.b, { q: data.b.q + 1 }) }); eq(a.got.length, n);
  await say({ t: 'm', b: Object.assign({}, data.b, { d: { list: ['evil'] } }) }); eq(a.got.length, n);
  const { sg, ...body } = data.b; const q = data.b.q + 1;
  await say({ t: 'm', b: await SG.signBody(X.me.sign.signKey, X.me.sign.spub, 'mentria-own-v1', body.n + '|' + q, Object.assign({}, body, { q })) }); eq(a.got.length, n);
  b.sync.push(); await new Promise((r) => setTimeout(r, 500)); await h.settle(); ok(a.got.length > n);
});
check('own-sync: without a way to tie the proof to the connection nothing is shared', async () => {
  const [A, B] = await ownTrio();
  const h = ownHub(); const a = h.add('a', A, [B], { binding: () => null }), b = h.add('b', B, [A]);
  h.link(a, b); await h.settle();
  deepEq(a.got, []); deepEq(b.got, []);
});
check('own-sync: a new device can ask to join, but only for the key it proved', async () => {
  const [A, B, X] = await ownTrio();
  const h = ownHub(); const a = h.add('a', A, []), b = h.add('b', B, []);
  b.join = await DV.makeJoin(B.entry, '', B.me);
  h.link(a, b); await h.settle();
  eq(a.joins.length, 1); deepEq(a.joins[0].spub, B.entry.spub);
  ok(a.joins[0].join.entry.sigFp === B.entry.sigFp);
  const h2 = ownHub(); const a2 = h2.add('a', A, []), x2 = h2.add('x', X, []); x2.join = b.join;
  h2.link(a2, x2); await h2.settle();
  eq(a2.joins.length, 0);
});
check('own-sync: a removed device that comes back is told, and only that', async () => {
  const [A, B, X] = await ownTrio();
  const h = ownHub(); const bye = { devices: { ver: 7, removed: ['x'] } };
  const a = h.add('a', A, [B], { parting: async (spub) => (spub.x === X.entry.spub.x ? bye : null) }), x = h.add('x', X, [A]);
  h.link(a, x); await h.settle();
  deepEq(x.got.map((g) => g.d), [bye]); eq(x.got[0].trusted, true);
  a.sync.push(); await new Promise((r) => setTimeout(r, 500)); await h.settle();
  eq(x.got.length, 1); no(JSON.stringify(h.wires).includes('from a')); eq(a.intros.length, 0);
});
check('own-sync: a peer that starts again is heard again', async () => {
  const [A, B] = await ownTrio();
  const h = ownHub(); const a = h.add('a', A, [B]); let b = h.add('b', B, [A]);
  h.link(a, b); await h.settle(); const n = lists(a).length;
  b = h.add('b', B, [A]); b.links.add('a'); b.sync.hello('a'); await h.settle();
  ok(lists(a).length > n); ok(lists(b).length > 0);
  const total = h.wires.length; await h.settle(); eq(h.wires.length, total);
});
check('own-sync: the last word to a removed device carries only what it is given', async () => {
  const [A, B] = await ownTrio();
  const h = ownHub(); const a = h.add('a', A, [B]), b = h.add('b', B, [A]);
  h.link(a, b); await h.settle(); a.trusts.clear(); const n = b.got.length;
  a.sync.tell(B.entry.spub, { devices: { ver: 9 } }); await h.settle();
  eq(b.got.length, n + 1); deepEq(b.got[n].d, { devices: { ver: 9 } });
});

check('devices: only a device from the family I was paired with can bring me its list', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac'), X = await newDevice('Lost', 'android'), N = await newDevice('New', 'iphone');
  const mine = N.entry.sigFp;
  const solo = await DV.makeGenesis(N.me, N.entry);
  const paired = await DV.withoutDevice(await DV.withDevice(await DV.makeGenesis(A.me, A.entry), A.me, X.entry), A.me, X.entry.sigFp);
  const family = await DV.familyOf(paired, mine);
  ok(family); eq(await DV.familyOf(solo, mine), null); eq(await DV.familyOf(Object.assign({}, paired, { ver: 9 }), mine), null);
  const real = await DV.withDevice(paired, A.me, N.entry);
  const fake = await DV.signList(X.me, 40, [X.entry, N.entry], []);
  const from = (d, trusted = false) => ({ trusted, spub: d.entry.spub });
  eq(await DV.takesList(solo, family, real, mine, from(A)), true);
  eq(await DV.takesList(solo, family, fake, mine, from(X)), false);
  eq(await DV.takesList(solo, family, real, mine, from(X)), false);
  eq(await DV.takesList(solo, family, fake, mine, from(A)), false);
  eq(await DV.takesList(solo, null, Object.assign({}, real, { ver: 5 }), mine, from(A)), false);
  eq(await DV.takesList(real, null, fake, A.entry.sigFp, from(X)), false);
  const byN = await DV.signList(N.me, real.ver + 1, real.devices, real.removed);
  eq(await DV.takesList(real, null, byN, A.entry.sigFp, from(N, true)), true);
  eq(await DV.takesList(real, null, fake, A.entry.sigFp, from(N, true)), false);
  const cut = await DV.withoutDevice(real, A.me, mine);
  eq(await DV.takesList(cut, null, real, mine, from(A)), false);
});
check('devices: my own request to join, made with the pairing code, stays until I am in a shared list', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac'), B = await newDevice('iPhone', 'iphone'), C = await newDevice('iPad', 'ipad');
  const me = B.entry.sigFp;
  const solo = await DV.makeGenesis(B.me, B.entry), family = await DV.makeGenesis(A.me, A.entry);
  const invite = await DV.makeInvite(A.me);
  eq(DV.needsJoin(family, {}, invite, me), true); eq(DV.needsJoin(family, {}, null, me), true);
  const mine = await DV.makeJoin(B.entry, invite.nonce, B.me), theirs = await DV.makeJoin(C.entry, '', C.me);
  const joins = { [me]: mine, [C.entry.sigFp]: theirs };
  eq(DV.needsJoin(family, joins, null, me), false);
  deepEq(DV.openJoins(joins, solo, me), joins);
  ok((await DV.admitJoins(family, DV.openJoins(joins, solo, me), invite, A.me, [])).added);
  eq(DV.needsJoin(family, joins, await DV.makeInvite(A.me), me), true);
  eq(DV.needsJoin(family, joins, Object.assign({}, invite, { exp: Date.now() - 1 }), me), false);
  eq(DV.needsJoin(family, joins, Object.assign({}, invite, { by: me }), me), false);
  const shared = await DV.withDevice(await DV.withDevice(family, A.me, B.entry), A.me, C.entry);
  eq(DV.needsJoin(shared, {}, invite, me), false);
  deepEq(DV.openJoins(joins, shared, me), {});
  const cut = await DV.withoutDevice(shared, A.me, me);
  eq(DV.needsJoin(cut, {}, invite, me), false); deepEq(DV.openJoins({ [me]: mine }, cut, A.entry.sigFp), {});
});
check('devices: a question does not repeat what a device claims about its pairing code', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac'), B = await newDevice('iPhone', 'iphone'), X = await newDevice('Lost', 'android');
  const trust = await DV.makeGenesis(A.me, A.entry), invite = await DV.makeInvite(A.me), other = await DV.makeInvite(X.me);
  const r = await DV.admitJoins(trust, [await DV.makeJoin(X.entry, '', X.me), await DV.makeJoin(B.entry, other.nonce, B.me)], invite, A.me, []);
  deepEq(r.asks, [{ entry: r.asks[0].entry, contested: false }, { entry: r.asks[1].entry, contested: false }]);
  deepEq(r.asks.map((a) => a.entry.sigFp), [X.entry.sigFp, B.entry.sigFp]);
});
check('devices: a removed device is told with the list that removed it, not a newer one', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac'), X = await newDevice('Lost', 'android'), D = await newDevice('iPad', 'ipad');
  const x = X.entry.sigFp;
  const both = await DV.withDevice(await DV.makeGenesis(A.me, A.entry), A.me, X.entry);
  deepEq(DV.keepParting(null, null, both), {});
  const cut = await DV.withoutDevice(both, A.me, x);
  let kept = DV.keepParting({}, both, cut);
  deepEq(kept, { [x]: cut });
  const later = await DV.withDevice(cut, A.me, D.entry);
  kept = DV.keepParting(kept, cut, later);
  const newest = await DV.withoutDevice(later, D.me, A.entry.sigFp);
  kept = DV.keepParting(kept, later, newest);
  deepEq(kept[x], cut); deepEq(kept[A.entry.sigFp], newest);
  no(JSON.stringify(kept[x]).includes(D.entry.sigFp));
  eq(await DV.acceptList(both, newest), false);
  eq(await DV.acceptList(both, kept[x]), true);
  deepEq(DV.keepParting({ stranger: cut }, cut, cut), {});
});
check('devices: who asks to join whom', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac'), X = await newDevice('Lost', 'android'), N = await newDevice('New', 'iphone');
  const at = (d, added) => Object.assign({}, d.entry, { added });
  const old = await DV.makeGenesis(A.me, at(A, 100)), solo = await DV.makeGenesis(N.me, at(N, 200));
  const family = await DV.familyOf(old, N.entry.sigFp);
  const say = (trust, fam, me, them, d) => DV.asksToJoin(trust, fam, me.entry.sigFp, { spub: them.entry.spub, sigFp: them.entry.sigFp, size: 1, since: 100, ...d });
  eq(say(solo, family, N, A), true);
  eq(say(solo, family, N, X, { size: 5, since: 1 }), false);
  eq(say(solo, null, N, A), true);
  eq(say(old, null, A, N, { since: 200 }), false);
  eq(say(old, null, A, N, { since: 200, size: 2 }), true);
  const two = await DV.withDevice(old, A.me, N.entry);
  eq(say(two, null, A, X, { size: 9, since: 1 }), false);
  const cut = await DV.withoutDevice(two, A.me, N.entry.sigFp);
  eq(say(cut, null, A, X, { size: 9, since: 1 }), false);
  eq(say(cut, null, N, A), false);
  const gone = await DV.familyOf(cut, N.entry.sigFp);
  eq(say(solo, gone, N, A), false);
});
check('devices: one pairing invite admits one device, the way the page loops over joins', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac'), B = await newDevice('iPhone', 'iphone'), X = await newDevice('Old phone', 'android');
  let trust = await DV.makeGenesis(A.me, A.entry);
  const invite = await DV.makeInvite(A.me);
  const joins = DV.mergeJoins({ [B.entry.sigFp]: await DV.makeJoin(B.entry, invite.nonce, B.me) }, { [X.entry.sigFp]: await DV.makeJoin(X.entry, invite.nonce, X.me) });
  let let_in = 0;
  for (const j of Object.values(joins)) { const r = await DV.handleJoin(trust, j, invite, A.me); if (r.list) { trust = r.list; let_in++; } }
  eq(let_in, 1);
});
check('devices: a join never carries the pairing nonce, and its tag fits one device only', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac'), B = await newDevice('iPhone', 'iphone'), X = await newDevice('Old phone', 'android');
  const trust = await DV.makeGenesis(A.me, A.entry);
  const invite = await DV.makeInvite(A.me);
  const join = await DV.makeJoin(B.entry, invite.nonce, B.me);
  no(JSON.stringify(join).includes(invite.nonce));
  ok((await DV.handleJoin(trust, join, invite, A.me)).list);
  const borrowed = await SG.signBody(X.me.sign.signKey, X.me.sign.spub, 'devjoin', X.entry.sigFp, { v: 1, entry: X.entry, tag: join.tag, ts: Date.now() });
  const r = await DV.handleJoin(trust, borrowed, invite, A.me);
  eq(r.list, undefined); eq(r.ask.sigFp, X.entry.sigFp);
  const sameName = Object.assign({}, X.entry, { sigFp: B.entry.sigFp });
  deepEq(await DV.handleJoin(trust, await SG.signBody(X.me.sign.signKey, X.me.sign.spub, 'devjoin', B.entry.sigFp, { v: 1, entry: sameName, tag: join.tag, ts: Date.now() }), invite, A.me), {});
});
check('devices: a join in the old form is asked about, never admitted', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac'), B = await newDevice('iPhone', 'iphone');
  const trust = await DV.makeGenesis(A.me, A.entry);
  const invite = await DV.makeInvite(A.me);
  const old = await SG.signBody(B.me.sign.signKey, B.me.sign.spub, 'devjoin', B.entry.sigFp, { v: 1, entry: B.entry, nonce: invite.nonce, ts: Date.now() });
  const r = await DV.handleJoin(trust, old, invite, A.me);
  eq(r.list, undefined); eq(r.ask.sigFp, B.entry.sigFp);
});
check('devices: only the device that made an invite admits by it', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac'), B = await newDevice('iPhone', 'iphone'), C = await newDevice('iPad', 'ipad');
  const trust = await DV.withDevice(await DV.makeGenesis(A.me, A.entry), A.me, C.entry);
  const invite = await DV.makeInvite(A.me);
  const r = await DV.handleJoin(trust, await DV.makeJoin(B.entry, invite.nonce, B.me), invite, C.me);
  eq(r.list, undefined); eq(r.ask.sigFp, B.entry.sigFp);
});
check('devices: two devices on one invite are both asked about, and it is spent', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac'), B = await newDevice('iPhone', 'iphone'), X = await newDevice('Old phone', 'android'), C = await newDevice('iPad', 'ipad');
  const trust = await DV.makeGenesis(A.me, A.entry);
  const invite = await DV.makeInvite(A.me);
  const joins = { [B.entry.sigFp]: await DV.makeJoin(B.entry, invite.nonce, B.me), [X.entry.sigFp]: await DV.makeJoin(X.entry, invite.nonce, X.me), [C.entry.sigFp]: await DV.makeJoin(C.entry, '', C.me) };
  const r = await DV.admitJoins(trust, joins, invite, A.me, []);
  eq(r.list, null); eq(r.spent, true);
  deepEq(r.asks.map((a) => [a.entry.sigFp, a.contested]).sort(), [[B.entry.sigFp, true], [X.entry.sigFp, true], [C.entry.sigFp, false]].sort());
  delete joins[X.entry.sigFp];
  const later = await DV.admitJoins(trust, joins, invite, A.me, [invite]);
  eq(later.list, null);
  deepEq(later.asks.map((a) => a.contested).sort(), [false, true]);
});
check('devices: a spent invite admits nobody else, even if it comes back', async () => {
  fakeIdentity({ unlocked: true });
  const A = await newDevice('Mac', 'mac'), B = await newDevice('iPhone', 'iphone'), X = await newDevice('Old phone', 'android');
  const trust = await DV.makeGenesis(A.me, A.entry);
  const invite = await DV.makeInvite(A.me);
  const one = await DV.admitJoins(trust, { b: await DV.makeJoin(B.entry, invite.nonce, B.me) }, invite, A.me, []);
  eq(one.added.sigFp, B.entry.sigFp); eq(one.spent, true); deepEq(one.asks, []);
  eq(await DV.verifyList(one.list), true);
  const late = { x: await DV.makeJoin(X.entry, invite.nonce, X.me) };
  for (const spent of [[invite], []]) {
    const two = await DV.admitJoins(one.list, late, invite, A.me, spent);
    eq(two.list, null); eq(two.asks[0].entry.sigFp, X.entry.sigFp); eq(two.asks[0].contested, true);
  }
  const cut = await DV.withoutDevice(one.list, A.me, B.entry.sigFp);
  eq((await DV.admitJoins(cut, late, invite, A.me, [invite])).list, null);
  no(JSON.stringify(one.list).includes(invite.nonce));
});


let failed = 0;
for (const [name, fn] of checks) {
  try {
    await fn();
    console.log('PASS ' + name);
  } catch (e) {
    failed++;
    console.log('FAIL ' + name);
    console.log('     ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join('\n     ') : e));
  }
}
console.log('comms: ' + (checks.length - failed) + '/' + checks.length + ' passed');
process.exit(failed ? 1 : 0);
