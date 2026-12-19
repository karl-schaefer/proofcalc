/**
 * Truth tables for arguments of propositional logic: every valuation of the sentence letters in
 * the values of the base, with the value of each premise and of the conclusion. A row in which
 * every premise has a designated value and the conclusion has not is a counterexample, so the
 * argument is valid if there is no such row. Many-valued formulas are evaluated by their
 * reduction (truth and falsity as classical formulas, see many-valued.ts) in a one-world model.
 */
import type { Argument, Formula } from '../syntax/ast.ts';
import { EXISTS } from '../syntax/ast.ts';
import { hasActuality, hasIdentity, hasQuantifier, isModal, signature } from '../syntax/inspect.ts';
import { holdsAt } from '../model/check.ts';
import type { Model } from '../model/model.ts';
import { designated, isManyValued, MARK, reduction, THIRD } from './many-valued.ts';
import type { ManyValued } from './many-valued.ts';
import type { Base } from './base.ts';

type Value = 'true' | 'false' | 'both' | 'neither';

export interface TruthTable {
  letters: string[];
  /** Each row: the values of the letters, then of the premises and of the conclusion. */
  rows: { values: string[]; counterexample: boolean }[];
  /** What the symbols mean, and which values are designated. */
  legend: string;
}

/** More rows than this are not worth reading; the tableau answers instead. */
export const MAX_ROWS = 64;

/** The values of a letter in each base, as [is true, is false]. */
const VALUES: Record<'classical' | ManyValued, [boolean, boolean][]> = {
  classical: [[true, false], [false, true]],
  K3: [[true, false], [false, false], [false, true]],
  LP: [[true, false], [true, true], [false, true]],
  FDE: [[true, false], [true, true], [false, false], [false, true]],
  'Ł3': [[true, false], [false, false], [false, true]],
  B3: [[true, false], [false, false], [false, true]],
  PWK: [[true, false], [false, false], [false, true]],
};

const symbol = (base: 'classical' | ManyValued, v: Value): string =>
  v === 'true' ? 'T' : v === 'false' ? 'F' : v === 'both' ? 'B' : base === 'Ł3' ? '½' : base !== 'classical' && THIRD[base] ? '*' : 'N';

const LEGEND: Record<'classical' | ManyValued, string> = {
  classical: 'T true, F false.',
  K3: 'T true, F false, N neither; T is designated.',
  LP: 'T true, F false, B both; T and B are designated.',
  FDE: 'T true, F false, B both, N neither; T and B are designated.',
  'Ł3': 'T true (1), F false (0), ½ indeterminate; T is designated.',
  B3: 'T true, F false, * meaningless; T is designated.',
  PWK: 'T true, F false, * meaningless; T and * are designated.',
};

/** The table, or null if the argument is not propositional, the base has no finite matrix or the table would be too long. */
export function truthTable({ premises, conclusion }: Argument, base: Base = 'classical'): TruthTable | null {
  const formulas = [...premises, conclusion];
  if (base === 'intuitionistic' || isModal(formulas) || formulas.some((f) => hasQuantifier(f) || hasIdentity(f) || hasActuality(f))) return null;
  const { preds, funcs } = signature(formulas);
  if (funcs.size > 0 || preds.has(EXISTS) || [...preds.values()].some((arity) => arity > 0)) return null;
  const logic = isManyValued(base) ? base : 'classical';
  const letters = [...preds.keys()].sort();
  const values = VALUES[logic];
  if (values.length ** letters.length > MAX_ROWS) return null;
  const r = logic === 'classical' ? null : reduction(logic);
  const valueOf = (m: Model, f: Formula): Value => {
    if (!r) return holdsAt(m, f) ? 'true' : 'false';
    const [one, zero] = r.value(f).map((g) => holdsAt(m, g));
    return one && zero ? 'both' : one ? 'true' : zero ? 'false' : 'neither';
  };
  const good = (v: Value) => designated(r ? logic as ManyValued : null, v);
  const rows: TruthTable['rows'] = [];
  for (let code = 0; code < values.length ** letters.length; code++) {
    // The first letter changes slowest, as in the textbooks.
    const chosen = letters.map((_, i) => values[Math.floor(code / values.length ** (letters.length - 1 - i)) % values.length]);
    const preds: Model['preds'] = {};
    letters.forEach((p, i) => {
      const [t, f] = chosen[i];
      preds[p] = t ? [[0]] : [];
      preds[p + MARK] = f ? [[0]] : [];
    });
    const m: Model = { worlds: 1, access: [], domain: 1, preds, funcs: {} };
    const letterValues = chosen.map(([t, f]): Value => (t && f ? 'both' : t ? 'true' : f ? 'false' : 'neither'));
    const results = formulas.map((f) => valueOf(m, f));
    rows.push({
      values: [...letterValues, ...results].map((v) => symbol(logic, v)),
      counterexample: results.slice(0, -1).every(good) && !good(results.at(-1)!),
    });
  }
  return { letters, rows, legend: LEGEND[logic] };
}
