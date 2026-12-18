/** The logics beyond the modal cube (.2, .3, CD, C4) against brute force over small frames. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closure, conditionsOf } from '../src/logics.ts';
import { solve } from '../src/features/solve.ts';
import { tableau } from '../src/features/run.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { parseArgument } from '../src/syntax/parser.ts';
import { prove } from '../src/tableau/prover.ts';
import { showArgument } from '../src/syntax/print.ts';
import { refutes } from './oracles/evaluate.ts';
import { randomFormula, rng } from './oracles/random.ts';
import { checkProof } from './proof-check.ts';
import { failingFrame, inClass } from './frames.ts';

const NEW = ['K.2', 'K4.2', 'S4.2', 'K.3', 'K4.3', 'S4.3', 'K + CD', 'D + CD', 'K4 + CD', 'K + C4', 'K4 + C4', 'D.3 + C4'];

test('the new logics agree with brute force over frames of up to four worlds', () => {
  const random = rng(2026);
  const tally = { valid: 0, invalid: 0, unknown: 0 };
  for (const logic of NEW) {
    const conditions = conditionsOf(logic)!;
    for (let i = 0; i < 60; i++) {
      const make = (depth: number): Formula => randomFormula(random, { depth, modalDepth: 2, atoms: ['p', 'q'] });
      const premises = i % 2 ? [make(3)] : [];
      const conclusion = make(4);
      const shown = `${logic}: ${showArgument({ premises, conclusion })}`;
      const verdict = solve({ premises, conclusion, conditions, global: false }, { ms: 1500 });
      tally[verdict.status]++;
      if (verdict.status === 'invalid') {
        const { worlds, access } = verdict.model;
        assert.ok(inClass(worlds, access, closure(conditions)), `${shown}: the countermodel is not in the frame class`);
        assert.ok(refutes(verdict.model, premises, conclusion, []), `${shown}: the countermodel does not refute`);
      }
      if (verdict.status === 'valid') {
        const f: Formula = premises.length ? { k: 'imp', a: premises[0], b: conclusion } : conclusion;
        assert.equal(failingFrame(f, conditions), null, `${shown}: valid, but a frame refutes it`);
      }
    }
  }
  const total = tally.valid + tally.invalid + tally.unknown;
  assert.ok(tally.valid > total / 10 && tally.invalid > total / 2, JSON.stringify(tally));
  assert.ok(tally.unknown <= total / 50, JSON.stringify(tally));
});

test('closed trees in the new logics are proofs, the rules .2, .3, CD and C4 included', () => {
  const random = rng(777);
  const rules = new Set<string>();
  let closed = 0;
  for (let i = 0; i < 3000; i++) {
    const logic = NEW[i % NEW.length];
    const make = (depth: number): Formula => randomFormula(random, { depth, modalDepth: 3, atoms: ['p', 'q'] });
    const argument = { premises: i % 3 ? [make(3)] : [], conclusion: make(4) };
    const global = i % 7 === 0;
    const t = tableau({ argument, logic, global, ms: 1500 });
    if (t.status !== 'closed') continue;
    closed++;
    const walk = (n: typeof t.root): void => { n.lines.forEach((l) => rules.add(l.rule)); n.children.forEach(walk); };
    walk(t.root);
    try {
      checkProof(t.root, { ...argument, conditions: conditionsOf(logic)!, global, universal: t.universal });
    } catch (e) {
      throw new Error(`${logic}${global ? ' global' : ''} ${showArgument(argument)}`, { cause: e });
    }
  }
  assert.ok(closed > 300, String(closed));
  for (const rule of ['.2', '.3', '◇ (CD)', 'C4']) assert.ok(rules.has(rule), `no proof used ${rule}`);
  // The .3 axiom in K4.3 needs the side on which the two worlds are one.
  const argument = parseArgument('⊨ □(p ∧ □p → q) ∨ □(q ∧ □q → p)');
  const t = tableau({ argument, logic: 'K4.3', global: false, ms: 2000 });
  assert.equal(t.status, 'closed');
  checkProof(t.root, { ...argument, conditions: conditionsOf('K4.3')!, global: false, universal: false });
  const lines = (n: typeof t.root): typeof t.root.lines => [...n.lines, ...n.children.flatMap(lines)];
  assert.ok(lines(t.root).some((l) => l.equal !== undefined) && lines(t.root).some((l) => l.rule === '='));
});

test('the characteristic theorems', () => {
  const status = (source: string, logic: string) => {
    const a = parseArgument(source);
    return solve({ ...a, conditions: conditionsOf(logic)!, global: false }).status;
  };
  assert.equal(status('⊨ ◇□p → □◇p', 'S4.2'), 'valid');
  assert.equal(status('⊨ ◇□p → □◇p', 'S4'), 'invalid');
  assert.equal(status('⊨ □(□p → q) ∨ □(□q → p)', 'S4.3'), 'valid');
  assert.equal(status('⊨ □(□p → q) ∨ □(□q → p)', 'S4.2'), 'invalid');
  assert.equal(status('⊨ □(p ∧ □p → q) ∨ □(q ∧ □q → p)', 'K4.3'), 'valid');
  assert.equal(status('⊨ □(□p → q) ∨ □(□q → p)', 'K4.3'), 'invalid'); // the strong form needs reflexive successors
  assert.equal(status('⊨ □p ↔ ◇p', 'D + CD'), 'valid');
  assert.equal(status('⊨ ◇p → ◇◇p', 'K + C4'), 'valid');
  assert.equal(status('⊨ ◇◇p → ◇p', 'K + C4'), 'invalid');
  assert.equal(status('⊨ □p ↔ p', 'Triv'), 'valid');
});

test('the finite pass finds a countermodel wherever one with that many worlds exists', () => {
  const random = rng(31);
  let found = 0;
  for (const logic of ['K', 'T', 'K4', ...NEW]) {
    const conditions = conditionsOf(logic)!;
    for (let i = 0; i < 40; i++) {
      const conclusion = randomFormula(random, { depth: 4, modalDepth: 2, atoms: ['p', 'q'] });
      const frame = failingFrame(conclusion, conditions, 3);
      if (!frame) continue;
      const result = prove([], conclusion, { conditions, maxWorlds: 3, limits: { lines: 5000 } });
      assert.equal(result.status, 'open', `${logic}: ⊨ ${showArgument({ premises: [], conclusion })}`);
      found++;
    }
  }
  assert.ok(found > 200, String(found));
});
