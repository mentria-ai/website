import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const at = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const box = { console };
box.window = box;
vm.createContext(box);
for (const name of ['rules', 'match']) vm.runInContext(at(`src/assets/js/classics-${name}.js`), box, { filename: name });
const Match = box.ClassicsMatch;
const words = (lang) => JSON.parse(at(`src/_data/i18n/${lang}.json`));

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('checkers start with the Brazilian rules in Portuguese and the classic rules elsewhere', () => {
  assert.equal(Match.rulesFor('pt-BR'), 'international');
  for (const lang of ['en', 'es', 'fr', 'ja', '', undefined]) assert.equal(Match.rulesFor(lang), 'classic', String(lang));
});

test('rules the player picked win over the language', () => {
  assert.equal(Match.rulesFor('pt-BR', 'classic'), 'classic');
  assert.equal(Match.rulesFor('en', 'international'), 'international');
  assert.equal(Match.rulesFor('pt-BR', 'something else'), 'international');
  assert.equal(Match.rulesFor('en', 'something else'), 'classic');
});

test('a Portuguese game lets men capture backwards and a classic one does not', () => {
  const board = box.ClassicsBoards.checkers;
  const caps = (lang) => {
    const start = Match.now(Match.create('checkers', { options: { rules: Match.rulesFor(lang) } }));
    const b = new Array(32).fill(0);
    b[board.index(2, 3)] = 1;
    b[board.index(3, 4)] = -1;
    return board.moves(Object.assign({}, start, { b, side: 1 })).filter((m) => m.caps.length).length;
  };
  assert.equal(caps('pt-BR'), 1);
  assert.equal(caps('en'), 0);
});

test('only Portuguese calls those rules Brazilian', () => {
  assert.equal(words('pt-BR').tool.classics.rules_international, 'Brasileiras');
  assert.match(words('pt-BR').tool.classics.rules_note, /^Brasileiras: /);
  assert.doesNotMatch(JSON.stringify([words('pt-BR').tool.classics, words('pt-BR').tools.checkers]), /nternaciona/);
  for (const lang of ['en', 'es', 'fr', 'ja']) assert.doesNotMatch(JSON.stringify(words(lang).tool.classics), /rasil|razil|rési|ブラジル/);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok   ' + name); }
  catch (error) { failed++; console.log('FAIL ' + name + ': ' + error.message.split('\n')[0]); }
}
console.log(failed ? `${failed} of ${tests.length} checks failed` : `all ${tests.length} checks passed`);
process.exit(failed ? 1 : 0);
