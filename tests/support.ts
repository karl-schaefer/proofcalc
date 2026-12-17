/** Shared helpers for tests that compare the prover with the oracles. */
import assert from 'node:assert/strict';
import type { Formula } from '../src/syntax/ast.ts';
import type { Condition } from '../src/logics.ts';
import { showArgument } from '../src/syntax/print.ts';
import type { TraceNode } from '../src/tableau/prover.ts';
import { solve } from '../src/features/solve.ts';
import { findKripkeCountermodel } from './oracles/kripke.ts';
import { refutes } from './oracles/evaluate.ts';
import { randomFormula, rng } from './oracles/random.ts';

export const CONDITIONS: Condition[] = ['reflexive', 'serial', 'symmetric', 'transitive', 'euclidean'];

export const printArgument = (premises: Formula[], conclusion: Formula): string => showArgument({ premises, conclusion });

export const countLines = (t: TraceNode): number => t.lines.length + t.children.reduce((n, c) => n + countLines(c), 0);

export interface Comparison {
  seed: number;
  count: number;
  conditions: Condition[];
  global?: boolean;
  premises?: number;
  modalDepth?: number;
  depth?: number;
}

/**
 * Every verdict must be definite; 'invalid' models must satisfy the oracle's
 * evaluator, and 'valid' must have no brute-force countermodel.
 */
export function agreesWithKripke(c: Comparison): { valid: number; invalid: number } {
  const { seed, count, conditions, global = false, modalDepth = 3, depth = 5 } = c;
  const random = rng(seed);
  const tally = { valid: 0, invalid: 0 };
  const make = (d: number, m: number): Formula => randomFormula(random, { depth: d, modalDepth: m, atoms: ['p', 'q'] });
  for (let i = 0; i < count; i++) {
    const premises = Array.from({ length: c.premises ?? (global ? 1 : 0) }, () => make(3, 2));
    const conclusion = make(depth, modalDepth);
    const shown = () => `${conditions.join()}${global ? ' global' : ''}: ${printArgument(premises, conclusion)}`;
    const verdict = solve({ premises, conclusion, conditions, global });
    if (verdict.status === 'invalid') {
      assert.ok(refutes(verdict.model, premises, conclusion, conditions, global), shown());
      tally.invalid++;
    } else {
      assert.equal(verdict.status, 'valid', `${shown()} ${'reason' in verdict ? verdict.reason : ''}`);
      assert.equal(findKripkeCountermodel(premises, conclusion, conditions, { global, maxWorlds: 3 }), null, shown());
      tally.valid++;
    }
  }
  return tally;
}

