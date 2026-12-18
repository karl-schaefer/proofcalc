/**
 * Intuitionistic logic checked by Kripke's semantics, not by the translation the calculator uses:
 * countermodels are evaluated directly, valid verdicts are compared with every Kripke model of up to
 * three states, and the proofs of the translation go through the independent proof checker.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, tableau } from '../src/features/run.ts';
import type { Request, Results } from '../src/features/run.ts';
import { denoting, translateArgument } from '../src/features/intuitionistic.ts';
import { conditionsOf } from '../src/logics.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { parseArgument } from '../src/syntax/parser.ts';
import { showArgument } from '../src/syntax/print.ts';
import type { Model } from '../src/model/model.ts';
import { randomFormula, rng } from './oracles/random.ts';
import { checkProof } from './proof-check.ts';
import { forces, persistent } from './intuitionistic.ts';

/** Every Kripke model of up to three states over the letters p, q: is one a countermodel? */
function bruteForce(premises: Formula[], conclusion: Formula): boolean {
  const orders: [number, [number, number][]][] = [[1, []], [2, [[0, 1]]], [3, [[0, 1], [1, 2]]], [3, [[0, 1], [0, 2]]]];
  for (const [worlds, access] of orders) {
    for (let code = 0; code < 4 ** worlds; code++) {
      const preds: Model['preds'] = { p: [], q: [] };
      for (let w = 0; w < worlds; w++) {
        if (code & (1 << (2 * w))) preds.p.push([w]);
        if (code & (1 << (2 * w + 1))) preds.q.push([w]);
      }
      const m: Model = { worlds, access, domain: 1, preds, funcs: {} };
      if (!persistent(m)) continue;
      if (premises.every((f) => forces(f, m, 0)) && !forces(conclusion, m, 0)) return true;
    }
  }
  return false;
}

const results = (request: Omit<Request, 'ms' | 'base'>, ms = 2000): Results => {
  const found: Results = {};
  analyze({ ...request, base: 'intuitionistic', ms }, (part) => Object.assign(found, part));
  return found;
};
const status = (source: string, domains: 'growing' | 'constant' = 'growing') =>
  results({ argument: parseArgument(source), logic: 'K', global: false, domains }).validity!.status;

test('intuitionistic logic: the textbook cases', () => {
  for (const s of ['⊨ p ∨ ¬p', '¬¬p ⊨ p', '⊨ ((p → q) → p) → p', '¬(p ∧ q) ⊨ ¬p ∨ ¬q', '⊨ (p → q) ∨ (q → p)',
    '¬∀x Fx ⊨ ∃x ¬Fx', '⊨ ∃x(Dx → ∀y Dy)', '∀x(Fx ∨ p) ⊨ ∀x Fx ∨ p']) {
    assert.equal(status(s), 'invalid', s);
  }
  for (const s of ['⊨ ¬¬(p ∨ ¬p)', 'p ⊨ ¬¬p', '¬¬¬p ⊨ ¬p', '¬p ∨ ¬q ⊨ ¬(p ∧ q)', 'p → q ⊨ ¬q → ¬p', '¬(p ∨ q) ⊨ ¬p ∧ ¬q',
    '∃x ¬Fx ⊨ ¬∀x Fx', '∀x Fx ⊨ Fa', 'Fa ⊨ ∃x Fx', '∀x Fx ⊨ F(f(a))', '¬∃x Fx ⊨ ∀x ¬Fx']) {
    assert.equal(status(s), 'valid', s);
  }
  assert.equal(status('∀x(Fx ∨ p) ⊨ ∀x Fx ∨ p', 'constant'), 'valid'); // the logic CD
  assert.notEqual(status('∀x ¬¬Fx ⊨ ¬¬∀x Fx'), 'valid'); // its countermodels are infinite
});

test('the proof is shown with the argument’s own formulas, signed', () => {
  const t = results({ argument: parseArgument('p → q ⊨ ¬q → ¬p'), logic: 'K', global: false }).tableau!;
  const lines = (n: typeof t.root): typeof t.root.lines => [...n.lines, ...n.children.flatMap(lines)];
  assert.ok(lines(t.root).every((l) => l.signed && JSON.stringify(l.formula ?? {}).includes('"box"') === false));
});

test('intuitionistic logic agrees with Kripke semantics: propositional', () => {
  const random = rng(1952);
  const tally = { valid: 0, invalid: 0, unknown: 0 };
  for (let i = 0; i < 300; i++) {
    const make = () => randomFormula(random, { depth: 3, atoms: ['p', 'q'] });
    const premises = [make(), make()].slice(i % 3);
    const conclusion = make();
    const shown = showArgument({ premises, conclusion });
    const { validity } = results({ argument: { premises, conclusion }, logic: 'K', global: false }, 1500);
    tally[validity!.status]++;
    if (validity!.status === 'invalid') {
      const m = validity!.model;
      assert.ok(persistent(m), `${shown}: not a Kripke model`);
      assert.ok(premises.every((p) => forces(p, m, 0)) && !forces(conclusion, m, 0), `${shown}: not a countermodel`);
    }
    if (validity!.status === 'valid') {
      assert.ok(!bruteForce(premises, conclusion), `${shown}: valid, but there is a countermodel`);
      const translated = translateArgument({ premises, conclusion });
      const t = tableau({ argument: translated, logic: 'S4', global: false, ms: 1500 });
      if (t.status === 'closed') checkProof(t.root, { ...translated, conditions: conditionsOf('S4')!, global: false, universal: false });
    }
  }
  assert.ok(tally.valid > 40 && tally.invalid > 40 && tally.unknown === 0, JSON.stringify(tally));
});

test('intuitionistic logic agrees with Kripke semantics: first-order', () => {
  const random = rng(1930);
  const tally = { valid: 0, invalid: 0, unknown: 0 };
  for (let i = 0; i < 200; i++) {
    const make = () => randomFormula(random, { depth: 3, preds: [['F', 1], ['p', 0]], constants: ['a'], identity: i % 3 === 0 });
    const premises = [make()].slice(i % 2);
    const conclusion = make();
    const shown = showArgument({ premises, conclusion });
    const domains = i % 4 === 0 ? 'constant' : 'growing';
    const { validity } = results({ argument: { premises, conclusion }, logic: 'K', global: false, domains }, 1500);
    tally[validity!.status]++;
    if (validity!.status === 'invalid') {
      const m = validity!.model;
      assert.ok(persistent(m), `${shown}: not a Kripke model`);
      if (domains === 'constant') assert.ok(!m.exists || m.exists.every((d) => d.length === m.exists![0].length), `${shown}: domains change`);
      const names = (m.funcs.a ?? []).map((r) => r[0]);
      assert.ok(names.every((d) => !m.exists || m.exists[0].includes(d)), `${shown}: a name does not denote at the root`);
      assert.ok(premises.every((p) => forces(p, m, 0)) && !forces(conclusion, m, 0), `${shown}: not a countermodel`);
    }
    if (validity!.status === 'valid') {
      const translated = translateArgument({ premises, conclusion });
      const assume = denoting([...premises, conclusion]);
      const t = tableau({ argument: translated, logic: 'S4', global: false, domains, assume, ms: 1500 });
      if (t.status === 'closed') {
        checkProof(t.root, { premises: [...assume, ...translated.premises], conclusion: translated.conclusion, conditions: conditionsOf('S4')!, global: false, universal: false, domains });
      }
    }
  }
  assert.ok(tally.valid > 20 && tally.invalid > 20 && tally.unknown <= 4, JSON.stringify(tally));
});
