/** One query: valid, invalid with a checked countermodel, or unknown. */
import type { FrameCondition } from '../logics.ts';
import { hasActuality, hasQuantifier, isModal } from '../syntax/inspect.ts';
import { prove } from '../tableau/prover.ts';
import { DEFAULT_LIMITS } from '../tableau/types.ts';
import type { Branch, Limits, Options, Result, TraceNode } from '../tableau/types.ts';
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
export const MAX_FINITE_WORLDS = 4;

/** Conditions whose rules can go on making worlds or need a finished frame: their countermodels come from the finite pass. */
const OPEN_ENDED: FrameCondition[] = ['convergent', 'connected', 'functional', 'dense'];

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
 * ordinary one is then guided by what still stands against a model (see guide.ts).
 */
export function solve(query: Query, limits: Partial<Limits> = {}, trace = false): Verdict {
  const { conclusion, conditions, global, domains } = query;
  const premises = [...(query.assume ?? []), ...query.premises];
  const ms = limits.ms ?? DEFAULT_LIMITS.ms;
  const deadline = Date.now() + ms;
  const accept = (branch: Branch) => isCountermodel(extractModel(branch, conditions), query);
  const options: Options = { conditions, global, domains };
  let reason = 'no verdict';
  // The search makes the conclusion false at the actual world. With global consequence it may
  // be false elsewhere only, so with @ a closed search proves nothing; countermodels still count.
  const provable = !(global && [...premises, ...(conclusion ? [conclusion] : [])].some(hasActuality));

  const ordinary = (time: number, how: Options = {}): Verdict | null => {
    const result = prove(premises, conclusion, { ...options, trace, ...how, limits: { ...how.limits, ...limits, ms: time } });
    if (result.status === 'closed' && !provable) {
      reason = '@ with global consequence';
      return null;
    }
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

  /** Looks for a model with at most 1, 2, … worlds, and few individuals. */
  const few = (until: number): Verdict | null => {
    for (let n = 1; n <= MAX_FINITE_WORLDS; n++) {
      const left = until - Date.now();
      if (left <= 0) break;
      const result = prove(premises, conclusion, {
        ...options, maxWorlds: n, maxDomain: quantified ? 2 : undefined, limits: { ...limits, ms: left, lines: 1500, terms: 30 },
      });
      const found = countermodel(result, query);
      if (found?.status === 'invalid') return found;
    }
    return null;
  };
  /** An answer, or null to go on; a countermodel that failed the check leaves the question open. */
  const settled = (v: Verdict | null) => {
    if (v?.status === 'unknown') reason = v.reason;
    return v?.status === 'unknown' ? null : v;
  };

  const formulas = [...premises, ...(conclusion ? [conclusion] : [])];
  const quantified = formulas.some(hasQuantifier);
  const modal = isModal(formulas);
  if (conditions.some((c) => OPEN_ENDED.includes(c))) {
    const verdict = settled(ordinary(ms / 3, { limits: QUICK })) ?? few(Date.now() + ms / 3)
      ?? settled(ordinary(deadline - Date.now(), quantified ? { guided: true, accept } : {}));
    return verdict ?? { status: 'unknown', reason };
  }
  const verdict = quantified
    ? ordinary(ms / 4, { limits: QUICK }) ?? finite(Date.now() + ms / 4, QUICK, 3)
      ?? ordinary((deadline - Date.now()) * 2 / 3, { guided: true, accept }) ?? finite(deadline)
    : modal
      // A search that grows too large may still miss a small model: look among few worlds then.
      ? settled(ordinary(ms * 2 / 3)) ?? few(deadline)
      : ordinary(ms);
  return verdict ?? { status: 'unknown', reason };
}
