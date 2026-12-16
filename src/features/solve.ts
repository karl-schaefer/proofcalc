/** One query: valid, invalid with a checked countermodel, or unknown. */
import { hasQuantifier } from '../syntax/inspect.ts';
import { prove, DEFAULT_LIMITS } from '../tableau/prover.ts';
import type { Limits, Options, Result } from '../tableau/prover.ts';
import { isCountermodel } from '../model/check.ts';
import type { Query } from '../model/check.ts';
import { extractModel } from '../model/extract.ts';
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

/**
 * Decides whether the premises entail the conclusion; with a null conclusion,
 * 'valid' means that the premises cannot be true together and 'invalid' gives a
 * model of them.
 */
export function solve(query: Query, limits: Partial<Limits> = {}): Verdict {
  const { premises, conclusion, conditions, global } = query;
  const ms = limits.ms ?? DEFAULT_LIMITS.ms;
  const deadline = Date.now() + ms;
  const quantified = [...premises, ...(conclusion ? [conclusion] : [])].some(hasQuantifier);
  const options: Options = { conditions, global, limits: { ...limits, ms: quantified ? ms / 2 : ms } };

  const first = prove(premises, conclusion, options);
  if (first.status === 'closed') return { status: 'valid' };
  const found = countermodel(first, query);
  if (found) return found;
  const reason = first.status === 'unknown' ? first.reason : 'no verdict';

  if (quantified) {
    for (let n = 1; n <= MAX_FINITE_DOMAIN; n++) {
      const left = deadline - Date.now();
      if (left <= 0) break;
      const result = prove(premises, conclusion, {
        ...options,
        maxDomain: n,
        limits: { ...limits, ms: left, lines: 800, worlds: 30, terms: 3 * n + 6 },
      });
      const model = countermodel(result, query);
      if (model?.status === 'invalid') return model;
    }
  }
  return { status: 'unknown', reason };
}
