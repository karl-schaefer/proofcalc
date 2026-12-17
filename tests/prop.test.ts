import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prove } from '../src/tableau/prover.ts';
import type { TraceNode } from '../src/tableau/prover.ts';
import { Store } from '../src/tableau/store.ts';
import { solve } from '../src/features/solve.ts';
import { parseArgument, parseFormula } from '../src/syntax/parser.ts';
import { print } from '../src/syntax/print.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { truthTableValid } from './oracles/truthtable.ts';
import { randomFormula, rng } from './oracles/random.ts';
import { printArgument } from './support.ts';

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

test('prop-08 limits give unknown', () => {
  const f = [parseFormula('(p ↔ q) ∧ (q ↔ r) ∧ (r ↔ s)')];
  for (const limits of [{ lines: 3 }, { totalLines: 3 }]) {
    const result = prove(f, parseFormula('p ↔ s'), { limits });
    assert.ok(result.status === 'unknown' && /limit/.test(result.reason));
  }
  const hard = parseFormula(Array.from({ length: 40 }, (_, i) => `p${i}`).join(' ↔ '));
  const started = Date.now();
  const reversed = parseFormula(Array.from({ length: 40 }, (_, i) => `p${39 - i}`).join(' ↔ '));
  const result = prove([], { k: 'iff', a: hard, b: reversed }, { limits: { ms: 50, totalLines: 1e9, lines: 1e9 } });
  assert.ok(result.status === 'unknown' && /time/.test(result.reason));
  assert.ok(Date.now() - started < 2000);
});

test('prop-09 trace', () => {
  const result = prove([parseFormula('p ∨ q'), parseFormula('¬p')], parseFormula('q'), { trace: true });
  const root = result.trace!;
  assert.equal(result.status, 'closed');
  assert.deepEqual(root.lines.slice(0, 3).map((l) => l.rule), ['premise', 'premise', 'negated conclusion']);
  assert.equal(root.status, 'split');
  assert.deepEqual(root.children.map((c) => c.status), ['closed', 'closed']);
  const seen = new Set<number>();
  const walk = (node: TraceNode) => {
    for (const line of node.lines) {
      assert.ok(line.from.every((id) => seen.has(id)), 'sources come first');
      seen.add(line.id);
    }
    node.children.forEach(walk);
  };
  walk(root);
  const open = prove([], parseFormula('p'), { trace: true });
  assert.equal(open.trace!.status, 'open');
});

test('prop-10 rule branches', () => {
  // The literals on each leaf of the tableau for one signed connective.
  const leaves = (source: string, sign: boolean): string[] => {
    const f = parseFormula(source);
    const result = prove(sign ? [f] : [], sign ? null : f, { trace: true });
    const found: string[] = [];
    const walk = (node: TraceNode, lines: string[]) => {
      const here = [...lines, ...node.lines.filter((l) => /^[pq]$/.test(print(l.formula!)))
        .map((l) => `${l.sign ? '' : '¬'}${print(l.formula!)}`)];
      if (node.children.length === 0 && node.status !== 'unfinished') found.push(here.sort().join(' '));
      node.children.forEach((c) => walk(c, here));
    };
    walk(result.trace!, []);
    return found;
  };
  // An open first branch ends the search, so each side is read from the root split.
  const sides = (source: string, sign: boolean) => leaves(source, sign)[0];
  assert.equal(sides('p ∧ q', true), 'p q');
  assert.equal(sides('p ∨ q', false), '¬p ¬q');
  assert.equal(sides('p → q', false), 'p ¬q');
  const rules: [string, boolean, string][] = [
    ['p ∧ q', false, '¬p|¬q'], ['p ∨ q', true, 'p|q'], ['p → q', true, '¬p|q'],
    ['p ↔ q', true, 'p q|¬p ¬q'], ['p ↔ q', false, 'p ¬q|¬p q'],
  ];
  for (const [source, sign, expectedSides] of rules) {
    for (const side of expectedSides.split('|')) {
      // Refuting the other side leaves exactly this one open.
      const other = expectedSides.split('|').find((x) => x !== side)!.split(' ')
        .map((l) => (l.startsWith('¬') ? l.slice(1) : `¬${l}`)).join(' ∨ ');
      const a = parseFormula(source);
      const premises = [sign ? a : parseFormula(`¬(${source})`), parseFormula(other)];
      const result = prove(premises, null);
      assert.ok(result.status === 'open', source);
      const literals = result.branch.atoms.map((x) => x.name);
      for (const literal of side.split(' ')) assert.equal(literals.includes(literal.replace('¬', '')), !literal.startsWith('¬'), `${source} ${side}`);
    }
  }
});

test('prop-11 textbook theorems', () => {
  for (const s of ['((p → q) → p) → p', 'p ∨ ¬p', '¬(p ∧ q) ↔ ¬p ∨ ¬q', '¬(p ∨ q) ↔ ¬p ∧ ¬q',
    '(p → q) ↔ (¬q → ¬p)', '¬(p ∧ ¬p)', '(p → (q → r)) → ((p → q) → (p → r))', 'p → q → p']) {
    assert.equal(verdict(`⊨ ${s}`), 'valid', s);
  }
});

test('prop-12 long chains', () => {
  const atoms = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
  assert.equal(verdict(`${atoms(200).join(' ∧ ')} ⊨ p199`), 'valid');
  assert.equal(verdict(`p7 ⊨ ${atoms(200).join(' ∨ ')}`), 'valid');
  const chain = atoms(8).join(' ↔ ');
  assert.equal(verdict(`${chain} ⊨ ${atoms(8).reverse().join(' ↔ ')}`), 'valid');
});

test('prop-13 a branch over its limit does not hide an open one', () => {
  // The left disjunct needs many lines; the right one is open at once.
  const long = Array.from({ length: 60 }, (_, i) => `q${i}`).join(' ∧ ');
  const result = prove([parseFormula(`(${long}) ∨ r`)], parseFormula('s'), { limits: { lines: 40 } });
  assert.equal(result.status, 'open');
});
