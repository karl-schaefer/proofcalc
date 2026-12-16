/** A whole analysis, emitted part by part, and the tableau on demand. */
import type { Argument } from '../syntax/ast.ts';
import { LOGICS } from '../logics.ts';
import type { LogicName } from '../logics.ts';
import { prove, DEFAULT_LIMITS } from '../tableau/prover.ts';
import type { TraceNode } from '../tableau/prover.ts';
import {
  compare, conclusionAlone, distinctPremises, droppedPremises, independence, minimalLogic, minimalSets,
  satisfiability, validity,
} from './analysis.ts';
import type {
  Comparison, ConclusionAlone, MinimalLogic, MinimalSets, PerPremise, Satisfiability,
} from './analysis.ts';
import { Engine } from './engine.ts';
import type { Verdict } from './solve.ts';

export interface Request {
  argument: Argument;
  second?: Argument;
  logic: LogicName;
  global: boolean;
  /** Time limit per query. */
  ms: number;
}

export type Part =
  | { part: 'duplicates'; data: [number, number][] }
  | { part: 'satisfiability'; data: Satisfiability }
  | { part: 'validity'; data: Verdict }
  | { part: 'conclusionAlone'; data: ConclusionAlone }
  | { part: 'minimalSets'; data: MinimalSets }
  | { part: 'minimalLogic'; data: MinimalLogic }
  | { part: 'droppedPremises'; data: PerPremise[] }
  | { part: 'independence'; data: PerPremise[] }
  | { part: 'comparison'; data: Comparison };

function engineFor({ logic, global, ms }: Request): Engine {
  return new Engine({ conditions: LOGICS[logic], global, limits: { ms } });
}

export function analyze(request: Request, emit: (part: Part) => void): void {
  const engine = engineFor(request);
  const { argument, second } = request;
  const { premises, conclusion } = argument;
  const { duplicates } = distinctPremises(premises);
  if (duplicates.length > 0) emit({ part: 'duplicates', data: duplicates });
  if (premises.length > 0) emit({ part: 'satisfiability', data: satisfiability(engine, premises) });
  emit({ part: 'validity', data: validity(engine, argument) });
  emit({ part: 'conclusionAlone', data: conclusionAlone(engine, conclusion) });
  if (premises.length > 0) {
    // The subset search as a whole gets ten times the time of one query.
    emit({ part: 'minimalSets', data: minimalSets(engine, argument, Date.now() + 10 * request.ms) });
  }
  const logic = minimalLogic(engine, argument);
  if (logic) emit({ part: 'minimalLogic', data: logic });
  if (premises.length > 0) {
    emit({ part: 'droppedPremises', data: droppedPremises(engine, argument) });
    emit({ part: 'independence', data: independence(engine, premises) });
  }
  if (second) emit({ part: 'comparison', data: compare(engine, argument, second) });
}

export interface Tableau {
  status: 'closed' | 'open' | 'unknown';
  reason?: string;
  root: TraceNode;
}

export function tableau({ argument, logic, global, ms }: Request): Tableau {
  const result = prove(argument.premises, argument.conclusion, {
    conditions: LOGICS[logic], global, trace: true,
    // A tableau anyone can read is far smaller than the search limits.
    limits: { ms, lines: Math.min(400, DEFAULT_LIMITS.lines), totalLines: 3000, worlds: 25 },
  });
  return {
    status: result.status,
    reason: result.status === 'unknown' ? result.reason : undefined,
    root: result.trace!,
  };
}
