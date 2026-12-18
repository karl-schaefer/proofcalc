/** Strict implication: A ⥽ B is read as □(A → B) and binds less tightly than →. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgument } from '../src/syntax/parser.ts';
import { prettify, operators } from '../src/ui/input.ts';
import { solve } from '../src/features/solve.ts';
import { LOGICS } from '../src/logics.ts';
import type { LogicName } from '../src/logics.ts';

const conclusion = (source: string) => JSON.stringify(parseArgument('⊨ ' + source).conclusion);
const status = (source: string, logic: LogicName = 'K') =>
  solve({ ...parseArgument(source), conditions: LOGICS[logic], global: false }, { ms: 4000 }).status;

test('⥽ and its spellings mean □(A → B)', () => {
  const meant = conclusion('□(p → q)');
  for (const spelled of ['p ⥽ q', 'p strictly q', 'p \\strictif q']) assert.equal(conclusion(spelled), meant);
});

test('⥽ binds less tightly than → and more tightly than ↔, to the right', () => {
  assert.equal(conclusion('p ∧ q ⥽ p'), conclusion('□(p ∧ q → p)'));
  assert.equal(conclusion('p → q ⥽ r'), conclusion('□((p → q) → r)'));
  assert.equal(conclusion('p ⥽ q ⥽ r'), conclusion('□(p → □(q → r))'));
  assert.equal(conclusion('p ⥽ q ↔ r'), conclusion('□(p → q) ↔ r'));
});

test('typing "strictly" gives ⥽, and ⥽ counts as modal', () => {
  assert.equal(prettify('p strictly q', 12).text, 'p ⥽ q');
  assert.equal(operators('p ⥽ q')?.modal, true);
});

test('the paradoxes of strict implication hold, Lewis\'s non-theorems fail', () => {
  assert.equal(status('¬◇p ⊨ p ⥽ q'), 'valid');
  assert.equal(status('□q ⊨ p ⥽ q'), 'valid');
  assert.equal(status('⊨ (p ∧ ¬p) ⥽ q'), 'valid');
  assert.equal(status('⊨ p ⥽ (¬p ⥽ q)', 'S5'), 'invalid');
  assert.equal(status('⊨ q ⥽ (p ⥽ q)', 'S5'), 'invalid');
  assert.equal(status('p ⥽ q, q ⥽ r ⊨ p ⥽ r'), 'valid');
  assert.equal(status('p ⥽ q ⊨ ¬q ⥽ ¬p'), 'valid');
});
