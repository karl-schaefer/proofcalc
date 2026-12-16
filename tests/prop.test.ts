import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prove } from '../src/tableau/prover.ts';
import type { TraceNode } from '../src/tableau/prover.ts';
import { Store } from '../src/tableau/store.ts';
import { solve } from '../src/features/solve.ts';
import { parseArgument, parseFormula } from '../src/syntax/parser.ts';
import { print, printArgument } from '../src/syntax/print.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { truthTableValid } from './oracles/truthtable.ts';
import { randomFormula, rng } from './oracles/random.ts';

const decide = (premises: Formula[], conclusion: Formula) =>
  solve({ premises, conclusion, conditions: [], global: false }).status;
const verdict = (s: string) => {
  const a = parseArgument(s);
  return decide(a.premises, a.conclusion);
};
const expected = (premises: Formula[], conclusion: Formula) => (truthTableValid(premises, conclusion) ? 'valid' : 'invalid');

/** Compares with truth tables on random formulas that use only the given connectives. */
function fragment(seed: number, connectives: string[], count: number): void {
  const random = rng(seed);
  const uses = (f: Formula): boolean => (f.k === 'atom' || connectives.includes(f.k))
    && (!('a' in f) || (uses(f.a) && (!('b' in f) || uses(f.b))));
  for (let done = 0; done < count;) {
    const f = randomFormula(random, { depth: 4 });
    if (!uses(f)) continue;
    done++;
    assert.equal(decide([], f), expected([], f), print(f));
  }
}

test('prop-01 shared subformulas and substitution', () => {
  const store = new Store();
  assert.equal(store.intern(parseFormula('(p ∧ q) → (p ∧ q)')), store.intern(parseFormula('(p∧q)→(p∧q)')));
  assert.equal(store.nodes.length, 4);
  const open = store.intern(parseFormula('∀x (Rxy ∧ ∃y Fy)'));
  const body = store.nodes[open].a;
  const a = store.term(false, 'a');
  assert.equal(print(store.toFormula(store.substitute(body, 'x', a))), 'Ray ∧ ∃y Fy');
  assert.equal(store.substitute(open, 'x', a), open);
});

test('prop-02 ¬ and ∧', () => fragment(402, ['not', 'and'], 1500));

test('prop-03 ∨ and →', () => fragment(403, ['not', 'or', 'imp'], 1500));

test('prop-04 ↔, ⊤ and ⊥', () => {
  fragment(404, ['not', 'iff', 'top', 'bot'], 1500);
  assert.equal(verdict('⊨ ⊤'), 'valid');
  assert.equal(verdict('⊥ ⊨ p'), 'valid');
  assert.equal(verdict('⊨ ⊥'), 'invalid');
});

test('prop-05 closed means valid, an open branch means invalid', () => {
  assert.equal(prove([parseFormula('p')], parseFormula('p')).status, 'closed');
  const open = prove([parseFormula('p ∨ q')], parseFormula('p'));
  assert.ok(open.status === 'open' && open.branch.atoms.map((a) => a.name).join() === 'q');
});

test('prop-06 100000 random formulas', () => {
  const random = rng(406);
  for (let i = 0; i < 100000; i++) {
    const f = randomFormula(random, { depth: 2 + (i % 5) });
    const status = decide([], f);
    if (status !== expected([], f)) assert.fail(`${print(f)}: ${status}`);
  }
});

test('prop-07 5000 random arguments', () => {
  const random = rng(407);
  for (let i = 0; i < 5000; i++) {
    const premises = Array.from({ length: 1 + random(4) }, () => randomFormula(random, { depth: 3 }));
    const conclusion = randomFormula(random, { depth: 3 });
    assert.equal(decide(premises, conclusion), expected(premises, conclusion), printArgument(premises, conclusion));
  }
});
