/**
 * Two options for free and modal logic without constant domains (SEP, "Modal Logic" and
 * "Possibilism–Actualism"): empty domains, as in Kripke's semantics, and serious actualism,
 * under which predicates are true only of what exists.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgument } from '../src/syntax/parser.ts';
import { solve } from '../src/features/solve.ts';
import { isCountermodel } from '../src/model/check.ts';
import type { Query } from '../src/model/check.ts';
import { conditionsOf } from '../src/logics.ts';
import type { Domains } from '../src/logics.ts';
import { showArgument } from '../src/syntax/print.ts';
import { randomFormula, rng } from './oracles/random.ts';

const query = (source: string, logic: string, domains: Domains, more: Partial<Query> = {}): Query =>
  ({ ...parseArgument(source), conditions: conditionsOf(logic) ?? [], global: false, domains, ...more });
const status = (source: string, logic: string, domains: Domains, more: Partial<Query> = {}) => {
  const q = query(source, logic, domains, more);
  const v = solve(q, { ms: 4000 });
  if (v.status === 'invalid') assert.ok(isCountermodel(v.model, q), `${source}: countermodel fails the check`);
  return v.status;
};

test('empty domains: something exists is no longer a theorem', () => {
  assert.equal(status('⊨ ∃x x = x', 'K', 'varying'), 'valid');
  assert.equal(status('⊨ ∃x x = x', 'K', 'varying', { empty: true }), 'invalid');
  assert.equal(status('⊨ □∃x x = x', 'K', 'varying'), 'valid');
  assert.equal(status('⊨ □∃x x = x', 'K', 'varying', { empty: true }), 'invalid');
  assert.equal(status('⊨ □∃x x = x', 'S5', 'growing', { empty: true }), 'invalid');
  assert.equal(status('∀x Fx ⊨ ∃x Fx', 'K', 'varying', { empty: true }), 'invalid');
  assert.equal(status('∀x Fx ⊨ ∃x Fx', 'K', 'varying'), 'valid');
  // What holds in every domain, empty or not, stays valid.
  assert.equal(status('∀x Fx ⊨ ∀x (Fx ∨ Gx)', 'K', 'varying', { empty: true }), 'valid');
  assert.equal(status('∃x Fx ⊨ ∃x x = x', 'K', 'varying', { empty: true }), 'valid');
  assert.equal(status('⊨ ∃x x = x', 'K', 'constant', { empty: true }), 'valid'); // constant domains stay nonempty
});

test('serious actualism: predication implies existence', () => {
  assert.equal(status('Fa ⊨ ∃x x = a', 'K', 'varying'), 'invalid');
  assert.equal(status('Fa ⊨ ∃x x = a', 'K', 'varying', { serious: true }), 'valid');
  assert.equal(status('Rab ⊨ ∃x x = b', 'K', 'varying', { serious: true }), 'valid');
  assert.equal(status('□Fa ⊨ □∃x x = a', 'K', 'varying', { serious: true }), 'valid');
  assert.equal(status('¬Fa ⊨ ∃x x = a', 'K', 'varying', { serious: true }), 'invalid');
  // Socrates might not have existed, so he is not necessarily human (Plantinga's serious actualism).
  assert.equal(status('⊨ □(Hs → ∃x x = s)', 'S5', 'varying', { serious: true }), 'valid');
  assert.equal(status('⊨ ◇¬∃x x = s → ◇¬Hs', 'S5', 'varying', { serious: true }), 'valid');
  assert.equal(status('⊨ ◇¬∃x x = s → ◇¬Hs', 'S5', 'varying'), 'invalid');
  // Identity too needs existence (Williamson's being constraint), as in negative free logic.
  assert.equal(status('a = a ⊨ ∃x x = a', 'K', 'varying', { serious: true }), 'valid');
  assert.equal(status('a = a ⊨ ∃x x = a', 'K', 'varying'), 'invalid');
  assert.equal(status('⊨ a = a', 'K', 'varying', { serious: true }), 'invalid');
  // Necessity of identity holds only where a exists.
  assert.equal(status('a = b ⊨ □ a = b', 'S5', 'varying', { serious: true }), 'invalid');
  assert.equal(status('a = b ⊨ □(E!a → a = b)', 'S5', 'varying', { serious: true }), 'valid');
  // Non-existents are indiscernible (SEP, Free Logic).
  assert.equal(status('¬E!a ∧ ¬E!b ⊨ Fa → Fb', 'K', 'varying', { serious: true }), 'valid');
});

test('both together', () => {
  assert.equal(status('⊨ ∃x x = x', 'K', 'varying', { empty: true, serious: true }), 'invalid');
  assert.equal(status('Fa ⊨ ∃x x = x', 'K', 'varying', { empty: true, serious: true }), 'valid');
  assert.equal(status('∀x□Fx ⊨ □∀xFx', 'K', 'varying', { empty: true, serious: true }), 'invalid');
});

test('random arguments: countermodels pass the check, and the options move validity the right way', () => {
  const random = rng(4242);
  const seen = { valid: 0, invalid: 0 };
  for (let i = 0; i < 120; i++) {
    const make = () => randomFormula(random, { depth: 3, modalDepth: i % 2, preds: [['F', 1], ['R', 2]], constants: ['a'], identity: i % 3 === 0 });
    const argument = { premises: [make()], conclusion: make() };
    const logic = ['K', 'T', 'S4', 'S5'][i % 4];
    const domains = (['varying', 'growing', 'shrinking'] as const)[i % 3];
    const ask = (more: Partial<Query>) => {
      const q: Query = { ...argument, conditions: conditionsOf(logic) ?? [], global: false, domains, ...more };
      const v = solve(q, { ms: 800 });
      if (v.status === 'invalid') assert.ok(isCountermodel(v.model, q), `${showArgument(argument)}: countermodel fails the check`);
      return v.status;
    };
    const [plain, empty, serious] = [ask({}), ask({ empty: true }), ask({ serious: true })];
    const shown = `${showArgument(argument)} in ${logic}, ${domains}`;
    // Empty domains allow more models, serious actualism fewer; with identity it also reads = otherwise.
    if (empty === 'valid') assert.notEqual(plain, 'invalid', `${shown}: valid with empty domains, invalid without`);
    if (plain === 'valid' && i % 3 !== 0) assert.notEqual(serious, 'invalid', `${shown}: valid, but invalid under serious actualism`);
    if (plain !== 'unknown') seen[plain]++;
  }
  assert.ok(seen.valid > 10 && seen.invalid > 10, JSON.stringify(seen));
});
