/** One query: valid, invalid with a checked countermodel, or unknown. */
import { hasQuantifier } from '../syntax/inspect.ts';
import { prove } from '../tableau/prover.ts';
import { DEFAULT_LIMITS, TIME_UP } from '../tableau/limits.ts';
import type { Limits } from '../tableau/limits.ts';
import type { Options, Result } from '../tableau/prover.ts';
import { isCountermodel } from '../model/check.ts';
import type { Query } from '../model/check.ts';
import { extractModel } from '../model/extract.ts';
import { collapse, expand } from '../model/single.ts';
import { simplify } from '../model/simplify.ts';
import type { Model } from '../model/model.ts';

export type Verdict =
  | { status: 'valid' }
  | { status: 'invalid'; model: Model }
  | { status: 'unknown'; reason: string };

export const MAX_FINITE_DOMAIN = 4;

/** The verdict an open branch justifies, after its model has passed the checker. */
export function countermodel(result: Result, query: Query): Verdict | null {
  if (result.status !== 'open') return null;
  const model = extractModel(result.branch, query.conditions);
  if (!isCountermodel(model, query)) return { status: 'unknown', reason: 'a countermodel failed the check' };
  return { status: 'invalid', model: simplify(model, query) };
}

/** Time for the first, quick look at a quantified argument. */
const QUICK_MS = 50;

/**
 * Decides whether the premises entail the conclusion; with a null conclusion,
 * 'valid' means that the premises cannot be true together and 'invalid' gives a
 * model of them.
 *
 * With quantifiers the ordinary search may go on for ever although a small model
 * exists. Both searches therefore first get a moment each, and then the time there is.
 */
export function solve(query: Query, limits: Partial<Limits> = {}): Verdict {
  const { premises, conclusion, conditions, global } = query;
  const ms = limits.ms ?? DEFAULT_LIMITS.ms;
  const deadline = Date.now() + ms;
  const options: Options = { conditions, global };
  let reason = 'no verdict';

  const ordinary = (time: number): Verdict | null => {
    const result = prove(premises, conclusion, { ...options, limits: { ...limits, ms: time } });
    if (result.status === 'closed') return { status: 'valid' };
    if (result.status === 'unknown') reason = result.reason;
    return countermodel(result, query);
  };
  /** Looks for a model with at most 1, 2, … new individuals. */
  const finite = (until: number): Verdict | null => {
    for (let n = 1; n <= MAX_FINITE_DOMAIN; n++) {
      const left = until - Date.now();
      if (left <= 0) break;
      const result = prove(premises, conclusion, {
        ...options, maxDomain: n, limits: { ...limits, ms: left, lines: 800, worlds: 30, terms: 3 * n + 6 },
      });
      const found = countermodel(result, query);
      if (found?.status === 'invalid') return found;
    }
    return null;
  };

  const formulas = [...premises, ...(conclusion ? [conclusion] : [])];
  const single = (): Verdict | null => {
    const result = prove(premises.map(collapse), conclusion && collapse(conclusion), { ...options, limits: { ...limits, ms: QUICK_MS } });
    if (result.status !== 'open') return null;
    const model = expand(extractModel(result.branch, conditions), formulas);
    return isCountermodel(model, query) ? { status: 'invalid', model: simplify(model, query) } : null;
  };

  const quantified = formulas.some(hasQuantifier);
  const verdict = quantified
    ? ordinary(Math.min(QUICK_MS, ms / 4)) ?? single() ?? finite(Date.now() + Math.min(QUICK_MS, ms / 4))
      ?? (reason === TIME_UP ? ordinary((deadline - Date.now()) / 2) : null) ?? finite(deadline)
    : ordinary(ms);
  return verdict ?? { status: 'unknown', reason };
}
