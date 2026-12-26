import assert from 'node:assert/strict';
import { register } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'ai-saved-check-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const hooks = join(tmp, 'hooks.mjs');
writeFileSync(hooks, [
  "let root = '';",
  'export async function initialize(data) { root = data.root; }',
  'export async function resolve(specifier, context, next) {',
  "  if (specifier.startsWith('/assets/')) return { url: root + specifier, format: 'module', shortCircuit: true };",
  '  return next(specifier, context);',
  '}'
].join('\n'));
register(pathToFileURL(hooks).href, import.meta.url, { data: { root: pathToFileURL(join(repo, 'src')).href } });

const put = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
const memory = () => {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), clear: () => map.clear() };
};
const saved = new Map();
const cache = {
  match: async (url) => (saved.has(String(url.url || url)) ? new Response('{}') : undefined),
  put: async (url) => { saved.set(String(url.url || url), true); },
  delete: async (url) => saved.delete(String(url.url || url)),
  keys: async () => [...saved.keys()].map((url) => ({ url }))
};
const GiB = 1073741824;
const adapter = { limits: { maxBufferSize: 4 * GiB, maxStorageBufferBindingSize: 2 * GiB }, info: { vendor: 'apple', architecture: 'metal-3' }, features: new Set() };
const asked = [];
put('localStorage', memory());
put('sessionStorage', memory());
put('caches', Object.assign({ open: async () => cache }, cache));
put('navigator', { userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0, onLine: true, language: 'en', deviceMemory: 8, storage: { estimate: async () => ({ quota: 5e10, usage: 0 }) }, gpu: { requestAdapter: async () => adapter } });
put('window', Object.assign(globalThis, { addEventListener() {}, removeEventListener() {}, mentriaConfirmHeavyDownload: async () => false }));
put('location', { pathname: '/tools/ai-chat/', origin: 'http://localhost', reload() {} });
put('document', { documentElement: { lang: 'en' }, visibilityState: 'visible', getElementById: () => null, querySelector: () => null, addEventListener() {}, removeEventListener() {} });
put('fetch', async (url) => {
  if (String(url) === '/assets/models-manifest.json') return new Response(readFileSync(join(repo, 'src/assets/models-manifest.json')));
  asked.push(String(url));
  throw new TypeError('Failed to fetch');
});
console.info = () => {};
console.warn = () => {};

const Tiers = await import('/assets/js/mentria-tiers.js');
const { ensureModel } = await import('/assets/js/mentria-model.js');

const loads = [];
const engine = () => ({
  init: async () => {},
  loadModel: async (o) => { loads.push(o.shards.map((f) => o.modelUrl + f).concat((o.visionShards || []).map((f) => o.visionModelUrl + f))); return {}; },
  terminate() {},
  unload: async () => {}
});
const keep = (id, vision) => {
  const t = Tiers.TIERS[id];
  for (const file of t.shards.concat(vision ? t.visionShards : [])) saved.set(t.base + file + '?mentria_seg=meta', true);
};
const missing = () => loads.flat().filter((url) => !saved.has(url + '?mentria_seg=meta'));
const ask = async (opts) => {
  try { return (await ensureModel(engine, opts)).tier; } catch (error) { return error.message; }
};
const SMALL = Tiers.SMALL_TIER;
const OLD = Tiers.LEGACY_CHAIN[Tiers.LEGACY_CHAIN.length - 1];

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('a model counts as saved for pictures only with its picture file', async () => {
  keep(SMALL, false);
  assert.equal(await Tiers.isTierCached(SMALL), true);
  assert.equal(await Tiers.isTierCached(SMALL, { vision: true }), false);
  assert.equal(await Tiers.effectiveTier({ cachedOnly: true }), SMALL);
  assert.equal(await Tiers.effectiveTier({ cachedOnly: true, vision: true }), null);
  keep(SMALL, true);
  assert.equal(await Tiers.isTierCached(SMALL, { vision: true }), true);
  assert.equal(await Tiers.effectiveTier({ cachedOnly: true, vision: true }), SMALL);
});

test('saved models only, with pictures: a text-only copy is refused, not completed', async () => {
  keep(SMALL, false);
  assert.equal(await ask({ cachedOnly: true, vision: true }), 'model-not-cached');
  assert.equal(await ask({ cachedOnly: true, vision: true, tier: SMALL }), 'model-not-cached');
  assert.deepEqual(loads, []);
});

test('saved models only, with pictures: a smaller complete model is used instead of a bigger text-only one', async () => {
  keep('b2-4b', false);
  keep(SMALL, true);
  assert.equal(await ask({ cachedOnly: true, vision: true }), SMALL);
  assert.deepEqual(missing(), []);
});

test('saved models only, text: the picture file is neither needed nor asked for', async () => {
  keep(SMALL, false);
  assert.equal(await ask({ cachedOnly: true }), SMALL);
  assert.equal(await ask({ cachedOnly: true, tier: SMALL }), SMALL);
  assert.deepEqual(missing(), []);
});

test('opening a page by itself with pictures never completes a text-only copy', async () => {
  keep(SMALL, false);
  assert.equal(await ask({ auto: true, vision: true }), 'download-postponed');
  assert.deepEqual(loads, []);
});

test('a model from before the change of models is not completed without asking', async () => {
  keep(OLD, false);
  assert.equal(await ask({ vision: true }), 'download-postponed');
  assert.deepEqual(loads, []);
});

test('a complete model from before the change of models still opens', async () => {
  keep(OLD, true);
  assert.equal(await ask({ vision: true, cachedOnly: true }), OLD);
  assert.deepEqual(missing(), []);
});

test('a bigger model picked earlier but never saved is not fetched while a saved one can answer', async () => {
  keep(SMALL, true);
  localStorage.setItem('mentria-tier', 'b2-4b');
  localStorage.setItem('mentria-tier-validated', SMALL);
  assert.equal(await ask({ vision: true, offerUpgrade: true }), SMALL);
  assert.deepEqual(missing(), []);
});

test('what is left to download counts only the files that are missing', async () => {
  assert.equal(await Tiers.missingLabel(SMALL, { vision: true }), await Tiers.downloadLabel(SMALL, { vision: true }));
  keep(SMALL, false);
  assert.equal(await Tiers.missingLabel(SMALL, { vision: true }), await Tiers.visionLabel(SMALL));
  keep(SMALL, true);
  assert.equal(await Tiers.missingLabel(SMALL, { vision: true }), '');
  saved.set(Tiers.TIERS['27b'].base + Tiers.TIERS['27b'].shards[0] + '?mentria_seg=meta', true);
  assert.equal(await Tiers.missingLabel('27b'), '1.9 GB');
});

const failing = (id) => () => ({ ...engine(), loadModel: async (o) => { loads.push(o.shards.map((f) => o.modelUrl + f)); if (o.shards[0] === Tiers.TIERS[id].shards[0]) throw new Error('buffer too large'); return {}; } });

test('a model that does not run is never followed by a download of a smaller one', async () => {
  await assert.rejects(Tiers.loadWithFallback(failing('b2-4b'), 'b2-4b', { vision: false }), /buffer too large/);
  assert.equal(loads.length, 1);
  keep(SMALL, false);
  await assert.rejects(Tiers.loadWithFallback(failing('b2-4b'), 'b2-4b', { vision: true }), /buffer too large/);
  assert.equal(loads.length, 2, 'a text-only copy is not completed either');
  const files = Tiers.TIERS[SMALL].shards.concat(Tiers.TIERS[SMALL].visionShards);
  assert.ok(!asked.some((url) => files.some((file) => url.includes(file))));
  asked.length = 0;
});

test('a model that does not run gives way to a smaller one that is saved', async () => {
  keep(SMALL, true);
  assert.equal((await Tiers.loadWithFallback(failing('b2-4b'), 'b2-4b', { vision: true })).tier, SMALL);
  await assert.rejects(Tiers.loadWithFallback(failing('b2-4b'), 'b2-4b', { vision: true, only: true }), /buffer too large/);
});

let failed = 0;
for (const [name, fn] of tests) {
  saved.clear();
  loads.length = 0;
  asked.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  try { await fn(); assert.deepEqual(asked, [], 'nothing is fetched'); console.log('ok   ' + name); }
  catch (error) { failed++; console.log('FAIL ' + name + ': ' + error.message.split('\n').slice(0, 4).join(' ')); }
}
console.log(failed ? `${failed} of ${tests.length} checks failed` : `all ${tests.length} checks passed`);
process.exit(failed ? 1 : 0);
