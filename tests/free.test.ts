/**
 * Positive free logic: names may denote what does not exist, quantifiers range over what
 * exists (E!), and something exists. Checked by the classical reduction: ∀x A becomes
 * ∀x (E!x → A), ∃x A becomes ∃x (E!x ∧ A), and ∃x E!x is added.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve } from '../src/features/solve.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { parseArgument } from '../src/syntax/parser.ts';
import { showArgument } from '../src/syntax/print.ts';
import { tableau } from '../src/features/run.ts';
import { holds } from './oracles/evaluate.ts';
import { findFiniteCountermodel } from './oracles/finite.ts';
import { randomFormula, rng } from './oracles/random.ts';
import { checkProof } from './proof-check.ts';

const E = (v: string): Formula => ({ k: 'atom', name: 'E!', args: [{ k: 'var', name: v }] });

function relativized(f: Formula): Formula {
  switch (f.k) {
    case 'all': return { k: 'all', v: f.v, a: { k: 'imp', a: E(f.v), b: relativized(f.a) } };
    case 'ex': return { k: 'ex', v: f.v, a: { k: 'and', a: E(f.v), b: relativized(f.a) } };
    case 'atom': case 'eq': case 'top': case 'bot': return f;
    case 'not': case 'box': case 'dia': return { ...f, a: relativized(f.a) };
    default: return { ...f, a: relativized(f.a), b: relativized(f.b) };
  }
}
const SOMETHING: Formula = { k: 'ex', v: 'x', a: E('x') };

const free = (source: string) => solve({ ...parseArgument(source), conditions: [], global: false, domains: 'varying' }).status;
const classical = (source: string) => solve({ ...parseArgument(source), conditions: [], global: false }).status;

test('free logic: the textbook cases', () => {
  for (const s of ['∀x Fx ⊨ Fa', 'Fa ⊨ ∃x Fx', '⊨ ∃x x = a', '⊨ E!a', '⊨ ∀x Fx → Fa']) {
    assert.equal(free(s), 'invalid', s);
    assert.equal(classical(s), 'valid', s);
  }
  for (const s of ['∀x Fx, E!a ⊨ Fa', '⊨ a = a', '⊨ ∀x E!x', 'E!a ⊨ ∃x x = a', '∃x x = a ⊨ E!a', 'a = b, E!a ⊨ E!b',
    '⊨ ∀x Fx → ∃x Fx', 'Fa, E!a ⊨ ∃x Fx', '⊨ ∀x (Fx → Gx) → (∀x Fx → ∀x Gx)']) {
    assert.equal(free(s), 'valid', s);
  }
  assert.equal(classical('⊨ ¬E!a'), 'invalid');
});

test('free logic agrees with its classical reduction', () => {
  const random = rng(1717);
  const tally = { valid: 0, invalid: 0, unknown: 0 };
  for (let i = 0; i < 300; i++) {
    const make = () => randomFormula(random, { depth: 3, preds: [['F', 1], ['E!', 1]], constants: ['a', 'b'], identity: i % 2 === 0 });
    const premises = [make(), make()].slice(i % 2);
    const conclusion = make();
    const shown = showArgument({ premises, conclusion });
    const verdict = solve({ premises, conclusion, conditions: [], global: false, domains: 'varying' }, { ms: 1500 });
    tally[verdict.status]++;
    if (verdict.status === 'invalid') {
      const { model } = verdict;
      const here = model.exists?.[0] ?? Array.from({ length: model.domain }, (_, d) => d);
      const classicalModel = { ...model, preds: { ...model.preds, 'E!': here.map((d) => [0, d]) } };
      assert.ok(here.length > 0, `${shown}: nothing exists`);
      assert.ok(premises.every((p) => holds(relativized(p), classicalModel, 0)), `${shown}: a premise is false`);
      assert.ok(!holds(relativized(conclusion), classicalModel, 0), `${shown}: the conclusion is true`);
    }
    if (verdict.status === 'valid') {
      const found = findFiniteCountermodel([SOMETHING, ...premises.map(relativized)], relativized(conclusion), [], { maxDomain: 3 });
      assert.equal(found, null, `${shown}: valid, but the reduction has a countermodel`);
      const t = tableau({ argument: { premises, conclusion }, logic: 'K', global: false, domains: 'varying', ms: 1500 });
      if (t.status === 'closed') {
        try {
          checkProof(t.root, { premises, conclusion, conditions: [], global: false, universal: false, domains: 'varying' });
        } catch (e) {
          throw new Error(shown, { cause: e });
        }
      }
    }
  }
  assert.ok(tally.valid > 30 && tally.invalid > 30 && tally.unknown === 0, JSON.stringify(tally));
});

test('free modal logic (varying domains) agrees with its classical reduction', () => {
  const random = rng(2026);
  const tally = { valid: 0, invalid: 0, unknown: 0 };
  const box = (f: Formula): Formula => ({ k: 'box', a: f });
  const everywhere = [SOMETHING, box(SOMETHING)]; // within the modal depth of the formulas, every world has something
  for (let i = 0; i < 200; i++) {
    const make = () => randomFormula(random, { depth: 3, modalDepth: 1, preds: [['F', 1], ['E!', 1]], constants: ['a'] });
    const premises = [make()].slice(i % 2);
    const conclusion = make();
    const shown = showArgument({ premises, conclusion });
    const verdict = solve({ premises, conclusion, conditions: [], global: false, domains: 'varying' }, { ms: 1500 });
    tally[verdict.status]++;
    if (verdict.status === 'invalid') {
      const { model } = verdict;
      const all = Array.from({ length: model.domain }, (_, d) => d);
      const exists = model.exists ?? Array.from({ length: model.worlds }, () => all); // nothing said of existence: constant
      const classicalModel = { ...model, preds: { ...model.preds, 'E!': exists.flatMap((here, w) => here.map((d) => [w, d])) } };
      assert.ok(exists.every((here) => here.length > 0), `${shown}: an empty world`);
      assert.ok(premises.every((p) => holds(relativized(p), classicalModel, 0)), `${shown}: a premise is false`);
      assert.ok(!holds(relativized(conclusion), classicalModel, 0), `${shown}: the conclusion is true`);
    }
    if (verdict.status === 'valid') {
      const found = findFiniteCountermodel([...everywhere, ...premises.map(relativized)], relativized(conclusion), [], { maxWorlds: 2, maxDomain: 2 });
      assert.equal(found, null, `${shown}: valid, but the reduction has a countermodel`);
    }
  }
  assert.ok(tally.valid > 20 && tally.invalid > 20 && tally.unknown === 0, JSON.stringify(tally));
});
