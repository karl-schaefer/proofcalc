/** Truth tables agree with the prover, and look as in the textbooks. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { truthTable } from '../src/features/truth-table.ts';
import { analyze } from '../src/features/run.ts';
import type { Results } from '../src/features/run.ts';
import type { Base } from '../src/features/base.ts';
import { parseArgument } from '../src/syntax/parser.ts';
import { showArgument } from '../src/syntax/print.ts';
import { randomFormula, rng } from './oracles/random.ts';

test('modus ponens and explosion', () => {
  const mp = truthTable(parseArgument('p → q, p ⊨ q'))!;
  assert.deepEqual(mp.letters, ['p', 'q']);
  assert.deepEqual(mp.rows.map((r) => r.values.join('')), ['TTTTT', 'TFFTF', 'FTTFT', 'FFTFF']);
  assert.ok(mp.rows.every((r) => !r.counterexample));
  const lp = truthTable(parseArgument('p, ¬p ⊨ q'), 'LP')!;
  assert.deepEqual(lp.rows.filter((r) => r.counterexample).map((r) => r.values.join('')), ['BFBBF']);
  const l3 = truthTable(parseArgument('⊨ p → p'), 'Ł3')!;
  assert.deepEqual(l3.rows.map((r) => r.values.join('')), ['TT', '½T', 'FT']);
});

test('only for propositional arguments with a finite matrix and few rows', () => {
  assert.equal(truthTable(parseArgument('□p ⊨ p')), null);
  assert.equal(truthTable(parseArgument('Fa ⊨ ∃x Fx')), null);
  assert.equal(truthTable(parseArgument('p ⊨ p'), 'intuitionistic'), null);
  assert.equal(truthTable(parseArgument('p, q, r ⊨ p ∧ q ∧ r'), 'FDE')!.rows.length, 64);
  assert.equal(truthTable(parseArgument('p, q, r, s ⊨ p'), 'FDE'), null);
  assert.equal(truthTable(parseArgument('p, q, r, s, t, u ⊨ p'))!.rows.length, 64);
});

test('random arguments: a counterexample row exactly when the prover finds the argument invalid', () => {
  const random = rng(31);
  const bases: Base[] = ['classical', 'K3', 'LP', 'FDE', 'Ł3', 'B3', 'PWK'];
  for (let i = 0; i < 140; i++) {
    const base = bases[i % bases.length];
    const make = () => randomFormula(random, { atoms: ['p', 'q', 'r'], depth: 3 });
    const argument = { premises: [make(), make()], conclusion: make() };
    const table = truthTable(argument, base);
    if (!table) continue;
    const found: Results = {};
    analyze({ argument, base, logic: 'K', global: false, ms: 2000 }, (part) => Object.assign(found, part));
    const status = found.validity!.status;
    if (status === 'unknown') continue;
    assert.equal(table.rows.some((r) => r.counterexample), status === 'invalid', `${showArgument(argument)} in ${base}`);
  }
});
