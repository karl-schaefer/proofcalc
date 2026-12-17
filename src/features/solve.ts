/** One query: valid, invalid with a checked countermodel, or unknown. */
import { hasQuantifier } from '../syntax/inspect.ts';
import { prove } from '../tableau/prover.ts';
import { DEFAULT_LIMITS, TIME_UP } from '../tableau/limits.ts';
import type { Limits } from '../tableau/limits.ts';
import type { Branch, Options, Result, TraceNode } from '../tableau/state.ts';
import { isCountermodel } from '../model/check.ts';
import type { Query } from '../model/check.ts';
import { extractModel } from '../model/extract.ts';
import { simplify } from '../model/simplify.ts';
import type { Model } from '../model/model.ts';

export type Verdict =
  | { status: 'valid'; trace?: TraceNode }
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

/** Enough for most arguments; what takes more is usually a search without end. */
export const QUICK: Partial<Limits> = { lines: 150, totalLines: 2500, worlds: 12, terms: 14 };

/**
 * Decides whether the premises entail the conclusion; with a null conclusion,
 * 'valid' means that the premises cannot be true together and 'invalid' gives a
 * model of them. On request a valid verdict comes with the search that led to it.
 *
 * With quantifiers the ordinary search may go on for ever although a small model
 * exists. Both searches therefore first stay small, and then get the time there is; the
 * ordinary one is then guided by what still stands against a model (see Prover.repair).
 */
export function solve(query: Query, limits: Partial<Limits> = {}, trace = false): Verdict {
  const { premises, conclusion, conditions, global, domains } = query;
  const ms = limits.ms ?? DEFAULT_LIMITS.ms;
  const deadline = Date.now() + ms;
  const accept = (branch: Branch) => isCountermodel(extractModel(branch, conditions), query);
  const options: Options = { conditions, global, domains };
  let reason = 'no verdict';

  const ordinary = (time: number, how: Options = {}): Verdict | null => {
    const result = prove(premises, conclusion, { ...options, trace, ...how, limits: { ...how.limits, ...limits, ms: time } });
    if (result.status === 'closed') return trace ? { status: 'valid', trace: result.trace } : { status: 'valid' };
    if (result.status === 'unknown') reason = result.reason;
    return countermodel(result, query);
  };
  /** Looks for a model with at most 1, 2, … individuals. */
  const finite = (until: number, effort: Partial<Limits> = {}, most = MAX_FINITE_DOMAIN): Verdict | null => {
    for (let n = 1; n <= most; n++) {
      const left = until - Date.now();
      if (left <= 0) break;
      const result = prove(premises, conclusion, {
        ...options, maxDomain: n, limits: { ...limits, ms: left, lines: 800, worlds: 30, ...effort, terms: 60 },
      });
      const found = countermodel(result, query);
      if (found?.status === 'invalid') return found;
    }
    return null;
  };

  const quantified = [...premises, ...(conclusion ? [conclusion] : [])].some(hasQuantifier);
  const verdict = quantified
    ? ordinary(ms / 4, { limits: QUICK }) ?? finite(Date.now() + ms / 4, QUICK, 3)
      ?? ordinary((deadline - Date.now()) * 2 / 3, { guided: true, accept }) ?? finite(deadline)
    : ordinary(ms);
  return verdict ?? { status: 'unknown', reason };
}
