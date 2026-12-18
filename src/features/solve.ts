/** One query: valid, invalid with a checked countermodel, or unknown. */
import type { FrameCondition } from '../logics.ts';
import { hasActuality, hasQuantifier, isModal } from '../syntax/inspect.ts';
import { prove } from '../tableau/prover.ts';
import { DEFAULT_LIMITS, TIME_UP } from '../tableau/types.ts';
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
const MAX_FINITE_WORLDS = 4;

/** Conditions whose rules can go on making worlds or need a finished frame: their countermodels come from the finite pass. */
const OPEN_ENDED: FrameCondition[] = ['convergent', 'connected', 'functional', 'dense'];

/** The verdict an open branch justifies, after its model has passed the checker. */
export function countermodel(result: Result, query: Query): Verdict | null {
  if (result.status !== 'open') return null;
  const model = extractModel(result.branch, query.conditions, query.empty);
  if (!isCountermodel(model, query)) return { status: 'unknown', reason: CHECK_FAILED };
  return { status: 'invalid', model: simplify(model, query) };
}

/** Said when a closed search proves nothing (@ with global consequence) and no countermodel was found. */
export const ONLY_REFUTABLE = 'with @ and global consequence only a countermodel decides, and none was found';
/** Said when a countermodel was found but failed the independent check: a fault of the calculator, not of the argument. */
const CHECK_FAILED = 'a countermodel failed the check';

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
  const { conclusion, conditions, global, domains, empty, serious } = query;
  const premises = [...(query.assume ?? []), ...query.premises];
  const ms = limits.ms ?? DEFAULT_LIMITS.ms;
  const deadline = Date.now() + ms;
  const accept = (branch: Branch) => isCountermodel(extractModel(branch, conditions, empty), query);
  const options: Options = { conditions, global, domains, empty, serious };
  /**
   * Why there is no answer. Time is the reason only if the whole time was used, or the last
   * proof search ran out of its share: a search that stopped at one of its other limits would
   * stop there again with more time. The limit named is that of the last proof search, not of
   * the passes that only look for small countermodels.
   */
  let limit: string | null = null;
  let checkFailed = false;
  let atGlobal = false;
  let smallModels: string | null = null;
  const unknown = (): Verdict => {
    const reason = checkFailed ? CHECK_FAILED
      : atGlobal ? ONLY_REFUTABLE
        : Date.now() >= deadline || limit === TIME_UP ? TIME_UP
          : [limit && `${limit} in the proof search`, smallModels && `no countermodel with at most ${smallModels} found`]
            .filter(Boolean).join('; ') || 'no verdict';
    return { status: 'unknown', reason };
  };
  // The search makes the conclusion false at the actual world. With global consequence it may
  // be false elsewhere only, so with @ a closed search proves nothing; countermodels still count.
  const provable = !(global && [...premises, ...(conclusion ? [conclusion] : [])].some(hasActuality));

  const ordinary = (time: number, how: Options = {}): Verdict | null => {
    const result = prove(premises, conclusion, { ...options, trace, ...how, limits: { ...how.limits, ...limits, ms: time } });
    if (result.status === 'closed' && !provable) {
      atGlobal = true;
      return null;
    }
    if (result.status === 'closed') return trace ? { status: 'valid', trace: result.trace } : { status: 'valid' };
    if (result.status === 'unknown') limit = result.reason;
    return settled(countermodel(result, query));
  };
  /** Looks for a model with at most 1, 2, … individuals. */
  const finite = (until: number, effort: Partial<Limits> = {}, most = MAX_FINITE_DOMAIN): Verdict | null => {
    smallModels = `${most} individual${most === 1 ? '' : 's'}`;
    for (let n = 1; n <= most; n++) {
      const left = until - Date.now();
      if (left <= 0) break;
      const result = prove(premises, conclusion, {
        ...options, maxDomain: n, limits: { ...limits, ms: left, lines: 800, worlds: 30, ...effort, terms: 60 },
      });
      const found = settled(countermodel(result, query));
      if (found) return found;
    }
    return null;
  };

  /** Looks for a model with at most 1, 2, … worlds, and few individuals. */
  const few = (until: number): Verdict | null => {
    smallModels = `${MAX_FINITE_WORLDS} worlds${quantified ? ' and 2 individuals' : ''}`;
    for (let n = 1; n <= MAX_FINITE_WORLDS; n++) {
      const left = until - Date.now();
      if (left <= 0) break;
      const result = prove(premises, conclusion, {
        ...options, maxWorlds: n, maxDomain: quantified ? 2 : undefined, limits: { ...limits, ms: left, lines: 1500, terms: 30 },
      });
      const found = settled(countermodel(result, query));
      if (found) return found;
    }
    return null;
  };
  /** An answer, or null to go on; a countermodel that failed the check leaves the question open. */
  function settled(v: Verdict | null): Verdict | null {
    if (v?.status !== 'unknown') return v;
    checkFailed = true;
    return null;
  }

  const formulas = [...premises, ...(conclusion ? [conclusion] : [])];
  const quantified = formulas.some(hasQuantifier);
  const modal = isModal(formulas);
  if (conditions.some((c) => OPEN_ENDED.includes(c))) {
    const verdict = ordinary(ms / 3, { limits: QUICK }) ?? few(Date.now() + ms / 3)
      ?? ordinary(deadline - Date.now(), quantified ? { guided: true, accept } : {});
    return verdict ?? unknown();
  }
  const verdict = quantified
    ? ordinary(ms / 4, { limits: QUICK }) ?? finite(Date.now() + ms / 4, QUICK, 3)
      ?? ordinary((deadline - Date.now()) * 2 / 3, { guided: true, accept }) ?? finite(deadline)
    : modal
      // A search that grows too large may still miss a small model: look among few worlds then.
      ? ordinary(ms * 2 / 3) ?? few(deadline)
      : ordinary(ms);
  return verdict ?? unknown();
}
