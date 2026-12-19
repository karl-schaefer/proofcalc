/**
 * Ł3, B3 and PWK checked by their own truth tables, not by the reduction the calculator uses:
 * values 1, ½ and 0, where ½ is Łukasiewicz's indeterminate value or Bochvar's and Halldén's
 * “meaningless”. Countermodels are evaluated directly; valid verdicts are compared with every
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
import { designated, LOGICS, value } from './three-valued.ts';
import type { Logic } from './three-valued.ts';

/** Every valuation over every frame of up to two worlds: is there a countermodel? */
function bruteForce(logic: Logic, premises: Formula[], conclusion: Formula, atoms: string[], modal: boolean): boolean {
  const frames: [number, [number, number][]][] = [[1, []], [1, [[0, 0]]]];
  if (modal) {
    const pairs: [number, number][] = [[0, 0], [0, 1], [1, 0], [1, 1]];
    for (let mask = 0; mask < 16; mask++) frames.push([2, pairs.filter((_, i) => mask & (1 << i))]);
  }
  for (const [worlds, access] of frames) {
    const slots = atoms.length * worlds;
    for (let code = 0; code < 3 ** slots; code++) {
      const preds: Model['preds'] = {}; const anti: Model['preds'] = {};
      let c = code;
      for (let w = 0; w < worlds; w++) {
        for (const p of atoms) {
          const x = c % 3; c = Math.floor(c / 3);
          if (x === 1) (preds[p] ??= []).push([w]);
          if (x === 2) (anti[p] ??= []).push([w]);
        }
      }
      const m: Model = { worlds, access, domain: 1, preds, anti, funcs: {} };
      if (premises.every((p) => designated(logic, value(logic, p, m, 0))) && !designated(logic, value(logic, conclusion, m, 0))) return true;
    }
  }
  return false;
}

const verdict = (logic: Logic, request: Request): Results => {
  const found: Results = {};
  analyze({ ...request, base: logic }, (part) => Object.assign(found, part));
  return found;
};

const CASES: Record<Logic, { valid: string[]; invalid: string[] }> = {
  'Ł3': {
    valid: ['⊨ p → p', 'p, p → q ⊨ q', 'p, ¬p ⊨ q', '¬¬p ⊨ p', '⊨ (p → q) ↔ (¬q → ¬p)', '∀x Fx ⊨ Fa', '□p, □(p → q) ⊨ □q'],
    invalid: ['⊨ p ∨ ¬p', '⊨ ¬(p ∧ ¬p)', 'p → (p → q) ⊨ p → q', '⊨ ¬(p ↔ ¬p)', 'p → q, p → ¬q ⊨ ¬p'],
  },
  B3: {
    valid: ['p, ¬p ⊨ q', 'p ∧ q ⊨ p', 'p, p → q ⊨ q', '¬¬p ⊨ p', 'p ∨ q, ¬p ⊨ q'],
    invalid: ['p ⊨ p ∨ q', '⊨ p ∨ ¬p', '⊨ p → p', 'p ⊨ q → p'],
  },
  PWK: {
    valid: ['⊨ p ∨ ¬p', 'p ⊨ p ∨ q', '⊨ p → p', '¬¬p ⊨ p', 'p ∧ q ⊨ q ∧ p'],
    invalid: ['p, ¬p ⊨ q', 'p ∧ q ⊨ p', 'p, p → q ⊨ q', 'p ∨ q, ¬p ⊨ q'],
  },
};

for (const logic of LOGICS) {
  test(`${logic}: the textbook cases`, () => {
    const status = (source: string) => verdict(logic, { argument: parseArgument(source), logic: 'K', global: false, ms: 2000 }).validity!.status;
    for (const s of CASES[logic].invalid) assert.equal(status(s), 'invalid', s);
    for (const s of CASES[logic].valid) assert.equal(status(s), 'valid', s);
  });

  test(`${logic}: random arguments agree with the truth tables`, () => {
    const random = rng(logic.charCodeAt(0) * 7 + 3);
    const seen = { valid: 0, invalid: 0 };
    for (let i = 0; i < 80; i++) {
      const modal = i % 3 === 0;
      const make = () => randomFormula(random, { atoms: ['p', 'q'], depth: 3, modalDepth: modal ? 1 : 0 });
      const premises = [make()];
      const conclusion = make();
      const shown = showArgument({ premises, conclusion });
      const { validity } = verdict(logic, { argument: { premises, conclusion }, logic: 'K', global: false, ms: 2000 });
      if (validity!.status === 'invalid') {
        const m = validity!.model;
        assert.ok(premises.every((p) => designated(logic, value(logic, p, m, 0))) && !designated(logic, value(logic, conclusion, m, 0)), `${shown}: not a countermodel`);
      }
      if (validity!.status === 'valid') assert.ok(!bruteForce(logic, premises, conclusion, ['p', 'q'], modal), `${shown}: called valid`);
      if (validity!.status !== 'unknown') seen[validity!.status]++;
    }
    assert.ok(seen.valid > 5 && seen.invalid > 5, JSON.stringify(seen));
  });
}
