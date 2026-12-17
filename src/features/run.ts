/** Everything there is to say about an argument, part by part. */
import type { Argument } from '../syntax/ast.ts';
import { LOGICS } from '../logics.ts';
import type { LogicName } from '../logics.ts';
import { prove } from '../tableau/prover.ts';
import type { Limits } from '../tableau/limits.ts';
import type { TraceNode } from '../tableau/prover.ts';
import { hasQuantifier } from '../syntax/inspect.ts';
import {
  compare, conclusionAlone, distinctPremises, droppedPremises, independence, minimalLogic, minimalSets,
  satisfiability, validity,
} from './analysis.ts';
import type {
  Comparison, ConclusionAlone, MinimalLogic, MinimalSets, PerPremise, Satisfiability,
} from './analysis.ts';
import { Engine } from './engine.ts';
import { present, universal } from './proof.ts';
import { countermodel, MAX_FINITE_DOMAIN } from './solve.ts';
import type { Verdict } from './solve.ts';

export interface Request {
  argument: Argument;
  second?: Argument;
  logic: LogicName;
  global: boolean;
  /** Time limit per query. */
  ms: number;
}

/** The parts of an analysis; those that do not apply are missing. */
export interface Results {
  validity?: Verdict;
  tableau?: Tableau;
  duplicates?: [number, number][];
  satisfiability?: Satisfiability;
  conclusionAlone?: ConclusionAlone;
  minimalLogic?: MinimalLogic;
  minimalSets?: MinimalSets;
  droppedPremises?: PerPremise[];
  independence?: PerPremise[];
  comparison?: Comparison;
}

/** Computes the parts in the order in which a reader wants them: first the answer, then its proof. */
export function analyze(request: Request, emit: (part: Results) => void): void {
  const { argument, second, logic, global, ms } = request;
  const { premises, conclusion } = argument;
  const engine = new Engine({ conditions: LOGICS[logic], global, limits: { ms } });
  const verdict = validity(engine, argument);
  emit({ validity: verdict });
  if (verdict.status === 'valid') emit({ tableau: tableau(request) });
  const { duplicates } = distinctPremises(premises);
  if (duplicates.length > 0) emit({ duplicates });
  if (premises.length > 0) emit({ satisfiability: satisfiability(engine, premises) });
  emit({ conclusionAlone: conclusionAlone(engine, conclusion) });
  const weakest = minimalLogic(engine, argument);
  if (weakest) emit({ minimalLogic: weakest });
  if (premises.length > 0) {
    // The subset search as a whole gets ten times the time of one query.
    emit({ minimalSets: minimalSets(engine, argument, Date.now() + 10 * ms) });
    emit({ droppedPremises: droppedPremises(engine, argument) });
    emit({ independence: independence(engine, premises) });
  }
  if (second) emit({ comparison: compare(engine, argument, second) });
  if (verdict.status !== 'valid') emit({ tableau: drawnTableau(request) });
}

export interface Tableau {
  status: 'closed' | 'open' | 'unknown';
  reason?: string;
  root: TraceNode;
  /** The number of new individuals allowed, if only a tree with such a bound is finished. */
  bound?: number;
  /** Access lines are left out because all worlds see each other. */
  universal: boolean;
}

/** An unfinished tree is only shown as a beginning; this many lines a branch are enough. */
const BEGINNING = 25;

function build({ argument, logic, global }: Request, limits: Partial<Limits>, maxDomain?: number) {
  const { premises, conclusion } = argument;
  const conditions = LOGICS[logic];
  const result = prove(premises, conclusion, { conditions, global, trace: true, maxDomain, limits });
  const shown = (): Tableau => ({
    status: result.status,
    reason: result.status === 'unknown' ? result.reason : undefined,
    root: present(result.trace!, result.status === 'closed', conditions, global, [...premises, conclusion]),
    bound: maxDomain,
    universal: universal(conditions, global),
  });
  return { result, shown };
}

/** The tree by the ordinary rules. */
export function tableau(request: Request): Tableau {
  const { result, shown } = build(request, { ms: request.ms, lines: 1500, totalLines: 40000, worlds: 40 });
  if (result.status !== 'unknown') return shown();
  const beginning = build(request, { ms: request.ms, lines: BEGINNING, totalLines: 4 * BEGINNING });
  return { ...beginning.shown(), status: 'unknown', reason: result.reason };
}

/**
 * The tree to draw. The ordinary rules may go on for ever although a small
 * countermodel exists; then the finite-witness pass (see solve.ts) gives a finished one.
 */
export function drawnTableau(request: Request): Tableau {
  const ordinary = tableau(request);
  const { argument: { premises, conclusion }, logic, global, ms } = request;
  if (ordinary.status !== 'unknown' || ![...premises, conclusion].some(hasQuantifier)) return ordinary;
  for (let n = 1; n <= MAX_FINITE_DOMAIN; n++) {
    const { result, shown } = build(request, { ms: ms / 4, lines: 200, totalLines: 2000, worlds: 20, terms: 3 * n + 6 }, n);
    if (countermodel(result, { premises, conclusion, conditions: LOGICS[logic], global })?.status === 'invalid') return shown();
  }
  return ordinary;
}
