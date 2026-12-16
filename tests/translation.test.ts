import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSorted, translate, translateArgument, DESIGNATED } from '../src/translate/translate.ts';
import { isModal, modalDepth } from '../src/syntax/inspect.ts';
import { parseFormula } from '../src/syntax/parser.ts';
import { holds } from './oracles/evaluate.ts';
import { randomFormula, randomModel, rng } from './oracles/random.ts';

const t = (s: string) => translate(parseFormula(s));

test('translation-01 atoms get a world argument, identity does not', () => {
  assert.deepEqual(t('p'), { k: 'atom', name: 'p', world: 'w0', args: [] });
  assert.deepEqual(t('Fa'), { k: 'atom', name: 'F', world: 'w0', args: [{ k: 'fn', name: 'a', args: [] }] });
  assert.deepEqual(t('a = b'), parseFormula('a = b'));
});

test('translation-02 modalities become guarded world quantifiers', () => {
  const f = t('□◇p');
  assert.ok(f.k === 'allW' && f.a.k === 'imp' && f.a.a.k === 'access' && f.a.b.k === 'exW');
  assert.equal(f.a.a.from, 'w0');
  assert.equal(f.a.a.to, f.v);
  assert.ok(f.a.b.v !== f.v && f.a.b.a.k === 'and' && f.a.b.a.a.k === 'access');
});

test('translation-03 local consequence uses one designated world', () => {
  const [p, c] = translateArgument([parseFormula('p')], parseFormula('q'));
  assert.ok(p.k === 'atom' && p.world === DESIGNATED);
  assert.ok(c.k === 'not' && c.a.k === 'atom' && c.a.world === DESIGNATED);
});

test('translation-04 global premises are quantified over worlds', () => {
  const [p, c] = translateArgument([parseFormula('p')], parseFormula('q'), true);
  assert.ok(p.k === 'allW' && p.a.k === 'atom' && p.a.world === p.v);
  assert.ok(c.k === 'not' && c.a.k === 'atom' && c.a.world === DESIGNATED);
});

test('translation-05 agrees with the Kripke semantics on random propositional models', () => {
  const random = rng(35);
  for (let i = 0; i < 3000; i++) {
    const f = randomFormula(random, { depth: 6, modalDepth: 3 });
    const m = randomModel(random, { worlds: 1 + random(4), domain: 1, constants: [] });
    assert.equal(evaluateSorted(translate(f), m), holds(f, m, 0));
  }
});

test('translation-06 agrees with the semantics on random first-order modal models', () => {
  const random = rng(36);
  const preds: [string, number][] = [['F', 1], ['R', 2], ['p', 0]];
  const functions: [string, number][] = [['f', 1]];
  for (let i = 0; i < 2000; i++) {
    const f = randomFormula(random, { depth: 5, modalDepth: 2, preds, functions, identity: true });
    const m = randomModel(random, { worlds: 1 + random(3), domain: 1 + random(3), preds, functions });
    assert.equal(evaluateSorted(translate(f), m), holds(f, m, 0));
  }
});

test('translation-07 object quantifiers and terms are unchanged', () => {
  const f = t('∀x ∃y R(f(x), y)');
  assert.ok(f.k === 'all' && f.v === 'x' && f.a.k === 'ex' && f.a.v === 'y' && f.a.a.k === 'atom');
  const g = parseFormula('∀x ∃y R(f(x), y)');
  assert.ok(g.k === 'all' && g.a.k === 'ex' && g.a.a.k === 'atom');
  assert.deepEqual(f.a.a.args, g.a.a.args);
});

test('translation-08 modal depth and modality detection', () => {
  assert.equal(modalDepth(parseFormula('□(p → ◇q) ∧ □r')), 2);
  assert.equal(modalDepth(parseFormula('∀x (Fx → p)')), 0);
  assert.equal(isModal([parseFormula('p'), parseFormula('◇q')]), true);
  assert.equal(isModal([parseFormula('p → q')]), false);
});
