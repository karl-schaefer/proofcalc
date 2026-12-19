/**
 * K3, LP and FDE checked by their own semantics, not by the reduction the calculator uses: a
 * sentence is true, false, both (LP, FDE) or neither (K3, FDE); ¬ swaps truth and falsity; validity
 * preserves truth. Countermodels are evaluated directly; valid verdicts are compared with every
 * valuation over small frames.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/features/run.ts';
import type { Request, Results } from '../src/features/run.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { parseArgument } from '../src/syntax/parser.ts';
import { showArgument } from '../src/syntax/print.ts';
import type { Model } from '../src/model/model.ts';
import { randomFormula, rng } from './oracles/random.ts';
import { lp } from './many-valued.ts';
import type { ManyValued } from '../src/features/many-valued.ts';

type Four = Extract<ManyValued, 'K3' | 'LP' | 'FDE'>;
const LOGICS: Four[] = ['K3', 'LP', 'FDE'];
/** The values a logic allows, as [true, false]. */
const VALUES: Record<Four, [boolean, boolean][]> = {
  K3: [[true, false], [false, true], [false, false]],
  LP: [[true, false], [false, true], [true, true]],
  FDE: [[true, false], [false, true], [true, true], [false, false]],
};

const verdict = (logic: ManyValued, request: Request): Results => {
  const found: Results = {};
  analyze({ ...request, base: logic }, (part) => Object.assign(found, part));
  return found;
};

/** Every valuation of the letters over every frame of up to two worlds: a countermodel, or none. */
function bruteForce(logic: Four, premises: Formula[], conclusion: Formula, atoms: string[], modal: boolean): boolean {
  const values = VALUES[logic];
  const frames: [number, [number, number][]][] = [[1, []], [1, [[0, 0]]]];
  if (modal) {
    const pairs: [number, number][] = [[0, 0], [0, 1], [1, 0], [1, 1]];
    for (let mask = 0; mask < 16; mask++) frames.push([2, pairs.filter((_, i) => mask & (1 << i))]);
  }
  for (const [worlds, access] of frames) {
    const slots = atoms.length * worlds;
    for (let code = 0; code < values.length ** slots; code++) {
      const preds: Model['preds'] = {}; const anti: Model['preds'] = {};
      let c = code;
      for (let w = 0; w < worlds; w++) {
        for (const p of atoms) {
          const [t, f] = values[c % values.length]; c = Math.floor(c / values.length);
          if (t) (preds[p] ??= []).push([w]);
          if (f) (anti[p] ??= []).push([w]);
        }
      }
      const m: Model = { worlds, access, domain: 1, preds, anti, funcs: {} };
      if (premises.every((p) => lp(p, m, 0).t) && !lp(conclusion, m, 0).t) return true;
    }
  }
  return false;
}

const CASES: Record<Four, { valid: string[]; invalid: string[] }> = {
  K3: {
    valid: ['p, ¬p ⊨ q', 'p, p → q ⊨ q', 'p ∨ q, ¬p ⊨ q', '¬¬p ⊨ p', '∀x Fx ⊨ Fa'],
    invalid: ['⊨ p ∨ ¬p', '⊨ p → p', '⊨ ¬(p ∧ ¬p)', 'q ⊨ p ∨ ¬p'],
  },
  LP: {
    valid: ['⊨ p ∨ ¬p', 'p ∧ q ⊨ p', '¬¬p ⊨ p', '¬(p ∧ q) ⊨ ¬p ∨ ¬q', '□p, ◇¬p ⊨ ◇(p ∧ ¬p)', '∀x Fx ⊨ Fa', 'Fa ⊨ ∃x Fx'],
    invalid: ['p, ¬p ⊨ q', 'p, p → q ⊨ q', 'p ∨ q, ¬p ⊨ q', '∀x(Fx ∧ ¬Fx) ⊨ Ga', '∃y∀x(Mxy ↔ ¬Mxx) ⊨ ⊥', 'p ∧ ¬p ⊨ □(p ∧ ¬p)'],
  },
  FDE: {
    valid: ['p ∧ q ⊨ p', 'p ⊨ p ∨ q', '¬¬p ⊨ p', '¬(p ∧ q) ⊨ ¬p ∨ ¬q', 'p ∧ (q ∨ r) ⊨ (p ∧ q) ∨ (p ∧ r)'],
    invalid: ['⊨ p ∨ ¬p', 'p, ¬p ⊨ q', 'p, p → q ⊨ q', 'p ∧ ¬p ⊨ q ∨ ¬q', '⊨ p → p'],
  },
};

for (const logic of LOGICS) {
  test(`${logic}: the textbook cases`, () => {
    const status = (source: string) => verdict(logic, { argument: parseArgument(source), logic: 'K', global: false, ms: 2000 }).validity!.status;
    for (const s of CASES[logic].invalid) assert.equal(status(s), 'invalid', s);
    for (const s of CASES[logic].valid) assert.equal(status(s), 'valid', s);
  });
}

for (const logic of LOGICS) test(`${logic} agrees with its own semantics: propositional and modal`, () => {
  const random = rng(3141);
  const tally = { valid: 0, invalid: 0, unknown: 0 };
  for (let i = 0; i < 400; i++) {
    const modal = i % 2 === 1;
    const make = () => randomFormula(random, { depth: 3, modalDepth: modal ? 2 : 0, atoms: ['p', 'q'] });
    const premises = [make(), make()].slice(i % 3);
    const conclusion = make();
    const shown = showArgument({ premises, conclusion });
    const { validity } = verdict(logic, { argument: { premises, conclusion }, logic: 'K', global: false, ms: 1500 });
    tally[validity!.status]++;
    if (validity!.status === 'invalid') {
      const m = validity!.model;
      assert.ok(premises.every((p) => lp(p, m, 0).t), `${shown}: a premise is not true`);
      assert.ok(!lp(conclusion, m, 0).t, `${shown}: the conclusion is true`);
    }
    if (validity!.status === 'valid') assert.ok(!bruteForce(logic, premises, conclusion, ['p', 'q'], modal), `${shown}: valid, but there is a countermodel`);
  }
  assert.ok(tally.valid > 20 && tally.invalid > 40 && tally.unknown === 0, JSON.stringify(tally));
});

for (const logic of LOGICS) test(`${logic} countermodels hold up in first-order, modal and free logic`, () => {
  const random = rng(2718);
  let checked = 0;
  for (let i = 0; i < 200; i++) {
    const make = () => randomFormula(random, { depth: 3, modalDepth: i % 2, preds: [['F', 1], ['E!', 1]], constants: ['a'], identity: i % 3 === 0 });
    const premises = [make()];
    const conclusion = make();
    const shown = showArgument({ premises, conclusion });
    const { validity } = verdict(logic, { argument: { premises, conclusion }, logic: 'K', global: false, domains: i % 4 < 2 ? 'varying' : 'constant', ms: 1500 });
    assert.notEqual(validity!.status, 'unknown', shown);
    if (validity!.status !== 'invalid') continue;
    const m = validity!.model;
    assert.ok(lp(premises[0], m, 0).t && !lp(conclusion, m, 0).t, `${shown}: not a countermodel`);
    checked++;
  }
  assert.ok(checked > 50, String(checked));
});
