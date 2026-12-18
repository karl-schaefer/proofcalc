/**
 * The actuality operator @, checked by its own semantics: @A is true at a world if A is true at
 * the actual world. Verdicts are compared with every model over small frames; proofs are read
 * by the independent proof checker.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, tableau } from '../src/features/run.ts';
import type { Request, Results } from '../src/features/run.ts';
import { actually } from '../src/syntax/ast.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { parseArgument } from '../src/syntax/parser.ts';
import { showArgument } from '../src/syntax/print.ts';
import { conditionsOf } from '../src/logics.ts';
import type { Model } from '../src/model/model.ts';
import { randomFormula, rng } from './oracles/random.ts';
import { checkProof } from './proof-check.ts';

const verdict = (request: Request): Results => {
  const found: Results = {};
  analyze(request, (part) => Object.assign(found, part));
  return found;
};

/** Truth at a world, with world 0 actual; written apart from src/model/check.ts. */
function truth(f: Formula, m: Model, w: number): boolean {
  const seen = m.access.filter(([a]) => a === w).map(([, b]) => b);
  switch (f.k) {
    case 'atom': return (m.preds[f.name] ?? []).some((r) => r[0] === w);
    case 'top': return true;
    case 'bot': case 'eq': return false;
    case 'not': return !truth(f.a, m, w);
    case 'and': return truth(f.a, m, w) && truth(f.b, m, w);
    case 'or': return truth(f.a, m, w) || truth(f.b, m, w);
    case 'imp': return !truth(f.a, m, w) || truth(f.b, m, w);
    case 'iff': return truth(f.a, m, w) === truth(f.b, m, w);
    case 'box': return f.actual ? truth(f.a, m, 0) : seen.every((v) => truth(f.a, m, v));
    case 'dia': return f.actual ? truth(f.a, m, 0) : seen.some((v) => truth(f.a, m, v));
    case 'all': case 'ex': throw new Error('propositional only');
  }
}

/** A countermodel over at most two worlds in the frame class, or none. */
function bruteForce(premises: Formula[], conclusion: Formula, reflexive: boolean): boolean {
  const pairs: [number, number][] = [[0, 0], [0, 1], [1, 0], [1, 1]];
  for (const worlds of [1, 2]) {
    for (let mask = 0; mask < 16; mask++) {
      const access = pairs.filter(([a, b], i) => mask & (1 << i) && a < worlds && b < worlds);
      if (reflexive && Array.from({ length: worlds }, (_, w) => w).some((w) => !access.some(([a, b]) => a === w && b === w))) continue;
      for (let code = 0; code < 4 ** worlds; code++) {
        const preds: Model['preds'] = {};
        for (let w = 0; w < worlds; w++) ['p', 'q'].forEach((p, i) => { if (code >> (2 * w + i) & 1) (preds[p] ??= []).push([w]); });
        const m: Model = { worlds, access, domain: 1, preds, funcs: {} };
        if (premises.every((p) => truth(p, m, 0)) && !truth(conclusion, m, 0)) return true;
      }
    }
  }
  return false;
}

test('@: the textbook cases', () => {
  const status = (s: string, logic = 'K', global = false) => verdict({ argument: parseArgument(s), logic, global, ms: 2000 }).validity!.status;
  for (const s of ['⊨ @p → p', '⊨ p → @p', '⊨ @p → □@p', '⊨ ◇@p → @p', '⊨ @@p ↔ @p', '⊨ @¬p ↔ ¬@p', '⊨ @(p ∧ q) ↔ @p ∧ @q']) assert.equal(status(s), 'valid', s);
  for (const s of ['⊨ □(@p → p)', '⊨ □(p → @p)', '⊨ ◇p → @p']) assert.equal(status(s), 'invalid', s);
  assert.equal(status('⊨ □∀x(@Fx → Fx)', 'S5'), 'invalid');
  assert.equal(status('◇∃x(Fx ∧ ¬@Fx) ⊨ ⊥', 'S5'), 'invalid');
  assert.equal(status('⊨ @p → p', 'K', true), 'unknown'); // global consequence: no guess
  assert.equal(status('⊨ □(@p → p)', 'K', true), 'invalid');
});

test('@ agrees with its own semantics, and its proofs check', () => {
  const random = rng(1618);
  const tally = { valid: 0, invalid: 0, unknown: 0 };
  const sprinkle = (f: Formula): Formula => {
    if (random(4) === 0 && f.k !== 'top' && f.k !== 'bot') return actually(f);
    if ('b' in f) return { ...f, a: sprinkle(f.a), b: sprinkle(f.b) };
    return 'a' in f ? { ...f, a: sprinkle(f.a) } as Formula : f;
  };
  for (let i = 0; i < 300; i++) {
    const make = () => sprinkle(randomFormula(random, { depth: 3, modalDepth: 2, atoms: ['p', 'q'] }));
    const premises = [make()].slice(i % 2);
    const conclusion = make();
    const shown = showArgument({ premises, conclusion });
    const logic = i % 3 === 0 ? 'T' : 'K';
    const request: Request = { argument: { premises, conclusion }, logic, global: false, ms: 1500 };
    const { validity } = verdict(request);
    tally[validity!.status]++;
    if (validity!.status === 'invalid') {
      const m = validity!.model;
      assert.ok(premises.every((p) => truth(p, m, 0)) && !truth(conclusion, m, 0), `${shown}: not a countermodel`);
    }
    if (validity!.status === 'valid') {
      assert.ok(!bruteForce(premises, conclusion, logic === 'T'), `${shown}: valid, but there is a countermodel`);
      const t = tableau(request);
      checkProof(t.root, { premises, conclusion, conditions: conditionsOf(logic)!, global: false, universal: t.universal });
    }
  }
  assert.ok(tally.valid > 30 && tally.invalid > 30 && tally.unknown === 0, JSON.stringify(tally));
});
