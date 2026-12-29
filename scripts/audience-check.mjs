import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const box = { console };
box.window = box;
box.self = box;
vm.runInContext(read('assets/js/mentria-audience.js'), vm.createContext(box), { filename: 'mentria-audience.js' });
const A = box.AudienceModel;
const plain = (v) => JSON.parse(JSON.stringify(v));

let ran = 0;
let bad = 0;
const test = (name, fn) => {
  ran++;
  try { fn(); } catch (e) { bad++; console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 6).join(' | ')}`); }
};

const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 29, 12);
const both = { news: true, support: true };
const calm = {};
const day = (n) => `2027-01-${String(n).padStart(2, '0')}`;
const visitor = () => A.read(null, day(1));
const after = (s, ...days) => days.reduce((acc, n) => A.moment(acc, day(n)), s);
const ready = () => after(visitor(), 2, 2, 3);
const ask = (s, { env = calm, on = 3, now = T0, can = both } = {}) => plain(A.decide(s, env, day(on), now, can));

test('a new visitor starts with nothing but today', () => assert.deepEqual(plain(visitor()), { first: day(1), n: 0, days: [], at: 0, last: '', no: {}, stop: [], card: 0 }));
test('nothing on the first day, however many good moments', () => assert.deepEqual(ask(after(visitor(), 1, 1, 1, 1, 1), { on: 1 }), { why: 'first-day' }));
test('three moments on one day are not enough', () => assert.deepEqual(ask(after(visitor(), 2, 2, 2, 2), { on: 2 }), { why: 'moments' }));
test('two moments on two days are not enough', () => assert.deepEqual(ask(after(visitor(), 2, 3)), { why: 'moments' }));
test('three moments across two days show the updates bar first', () => assert.deepEqual(ask(ready()), { show: 'news' }));
test('moments from the first day count, but only show later', () => {
  const s = after(visitor(), 1, 1);
  assert.deepEqual(ask(s, { on: 1 }), { why: 'first-day' });
  assert.deepEqual(ask(after(s, 2), { on: 2 }), { show: 'news' });
});
test('nothing more than three moments and two days is kept', () => {
  const s = after(visitor(), 1, 2, 3, 4, 5, 6, 7);
  assert.equal(s.n, 3);
  assert.deepEqual(plain(s.days), [day(1), day(2)]);
});
test('once every 14 days', () => {
  const s = A.shown(ready(), 'news', T0);
  assert.deepEqual(ask(s, { now: T0 }), { why: 'recent' });
  assert.deepEqual(ask(s, { now: T0 + 14 * DAY - 1 }), { why: 'recent' });
  assert.deepEqual(ask(s, { now: T0 + 14 * DAY }), { show: 'support' });
});
test('the two kinds take turns', () => {
  let s = ready();
  let now = T0;
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const { show } = ask(s, { now });
    seen.push(show);
    s = A.shown(s, show, now);
    now += 14 * DAY;
  }
  assert.deepEqual(seen, ['news', 'support', 'news', 'support']);
});
test('one "Not now" lets a kind come back, two stop it for good', () => {
  let s = A.notNow(A.shown(ready(), 'news', T0), 'news');
  s = A.shown(s, 'support', T0 + 14 * DAY);
  assert.deepEqual(ask(s, { now: T0 + 28 * DAY }), { show: 'news' });
  s = A.notNow(A.shown(s, 'news', T0 + 28 * DAY), 'news');
  s = A.shown(s, 'support', T0 + 42 * DAY);
  assert.deepEqual(ask(s, { now: T0 + 56 * DAY }), { show: 'support' });
  assert.deepEqual(ask(s, { now: T0 + 5000 * DAY }), { show: 'support' });
});
test('two "Not now"s for each kind end the bar for good', () => {
  const s = ['news', 'news', 'support', 'support'].reduce(A.notNow, ready());
  assert.deepEqual(ask(s, { now: T0 + 9999 * DAY }), { why: 'done' });
});
test('turning updates on stops that kind only', () => {
  const s = A.stop(ready(), 'news');
  assert.deepEqual(ask(s), { show: 'support' });
  assert.deepEqual(ask(A.shown(s, 'support', T0), { now: T0 + 14 * DAY }), { show: 'support' });
});
test('opening the support page stops that kind only', () => {
  const s = A.stop(A.shown(ready(), 'news', T0), 'support');
  assert.deepEqual(ask(s, { now: T0 + 14 * DAY }), { show: 'news' });
  assert.deepEqual(ask(A.stop(s, 'news'), { now: T0 + 14 * DAY }), { why: 'done' });
});
test('stopping twice keeps one entry', () => assert.deepEqual(plain(A.stop(A.stop(ready(), 'news'), 'news').stop), ['news']));
test('updates are not offered where they cannot be turned on', () => {
  assert.deepEqual(ask(ready(), { can: { news: false, support: true } }), { show: 'support' });
  assert.deepEqual(ask(A.stop(ready(), 'support'), { can: { news: false, support: true } }), { why: 'done' });
});
for (const why of ['playing', 'typing', 'dialog', 'update', 'install', 'undo', 'bar', 'hidden']) {
  test(`never while: ${why}`, () => assert.deepEqual(ask(ready(), { env: { [why]: true } }), { why }));
}
test('a passing toast only delays it', () => assert.deepEqual(ask(ready(), { env: { toast: true } }), { wait: true }));
test('a real blocker wins over a toast', () => assert.deepEqual(ask(ready(), { env: { toast: true, update: true } }), { why: 'update' }));
test('someone who cannot be asked yet never waits for a toast', () => assert.deepEqual(ask(visitor(), { env: { toast: true } }), { why: 'moments' }));
test('damaged saved state is read safely', () => {
  for (const raw of [5, 'x', [], { n: 'a', days: 3, no: 7, stop: 'news', at: 'soon', last: 4, first: 9 }]) assert.deepEqual(plain(A.read(raw, day(4))), { first: day(4), n: 0, days: [], at: 0, last: '', no: {}, stop: [], card: 0 });
  assert.deepEqual(plain(A.read({ first: day(2), n: 99, days: [day(2), day(3), day(4), 'x'], no: { news: 9, other: 4 }, stop: ['support', 'other'], card: 1 }, day(5))), { first: day(2), n: 3, days: [day(2), day(3)], at: 0, last: '', no: { news: 2 }, stop: ['support'], card: 1 });
});
test('rules never change the state they are given', () => {
  const s = ready();
  const before = JSON.stringify(s);
  A.moment(s, day(9));
  A.shown(s, 'news', T0);
  A.notNow(s, 'news');
  A.stop(s, 'news');
  assert.equal(JSON.stringify(s), before);
});
test('a day is the visitor’s own calendar day', () => assert.equal(A.dayKey(new Date(2027, 0, 5, 23, 59)), '2027-01-05'));

const store = read('assets/js/mentria-store.js');
const localKeys = /const LOCAL_KEYS = \[([^\]]+)\]/.exec(store)[1];
for (const key of ['ui.audience', 'ui.news']) test(`${key} stays on the device`, () => assert.ok(localKeys.includes(`'${key}'`)));

const nunjucks = require('nunjucks');
const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(new URL('../src/_includes', import.meta.url).pathname), { autoescape: true });
env.addFilter('t', (k) => k);
const { social } = JSON.parse(read('_data/site.json'));
const row = (links) => env.render('follow-row.njk', { site: { social: links } });
const NAMES = { x: 'X', instagram: 'Instagram', youtube: 'YouTube', github: 'GitHub' };
test('all four follow links show', () => {
  const html = row(social);
  for (const [key, name] of Object.entries(NAMES)) assert.ok(html.includes(`href="${social[key]}"`) && html.includes(`aria-label="${name}"`), key);
});
for (const key of Object.keys(NAMES)) test(`an empty ${key} link hides its icon and no other`, () => {
  const html = row({ ...social, [key]: '' });
  for (const [k, name] of Object.entries(NAMES)) assert.equal(html.includes(`aria-label="${name}"`), k !== key, k);
  assert.ok(!html.includes('href=""'));
});
test('no links at all leave no empty row', () => assert.equal(row({}).trim(), ''));

const flat = (o, p = '') => Object.entries(o || {}).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [[p + k, v]]));
const dicts = Object.fromEntries(['en', 'es', 'fr', 'ja', 'pt-BR'].map((c) => [c, JSON.parse(read(`_data/i18n/${c}.json`))]));
for (const part of ['audience', 'support']) for (const [code, dict] of Object.entries(dicts)) test(`${code} has every ${part} line`, () => {
  const want = flat(dicts.en[part]).map(([k]) => k);
  assert.ok(want.length > 5);
  const have = new Map(flat(dict[part]));
  assert.deepEqual([...have.keys()].sort(), want.slice().sort());
  for (const [k, v] of have) {
    assert.ok(typeof v === 'string' && v.trim(), k);
    if (code !== 'en' && v.length > 14) assert.notEqual(v, dicts.en[part][k], k);
    assert.ok(!/one person|one-person|solo dev|una sola persona|seule personne|uma pessoa só|ひとり|\d/i.test(v), `${k}: ${v}`);
  }
});

console.log(`audience: ${ran - bad}/${ran}`);
process.exit(bad ? 1 : 0);
