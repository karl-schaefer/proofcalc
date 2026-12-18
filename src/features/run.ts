/** Everything there is to say about an argument, part by part. */
import type { Argument } from '../syntax/ast.ts';
import { conditionsOf } from '../logics.ts';
import type { Domains } from '../logics.ts';
import { prove } from '../tableau/prover.ts';
import type { Limits, TraceNode } from '../tableau/types.ts';
import { domainsMatter, hasQuantifier, signature } from '../syntax/inspect.ts';
import { modelsFromReduction, reduce } from './lp.ts';
import type { Values } from './lp.ts';
import {
  conclusionAlone, distinctPremises, droppedPremises, independence, minimalLogic, satisfiability,
} from './analysis.ts';
import type { ConclusionAlone, MinimalLogic, PerPremise, Satisfiability } from './analysis.ts';
import { minimalSets } from './minimal-sets.ts';
import type { MinimalSets } from './minimal-sets.ts';
import type { Query } from '../model/check.ts';
import { Engine } from './engine.ts';
import { present, universal } from './proof.ts';
import { countermodel, MAX_FINITE_DOMAIN, QUICK, solve } from './solve.ts';
import type { Verdict } from './solve.ts';

export interface Request {
  argument: Argument;
  /** A logic of frame conditions, by its usual name (logicName): S4, KD45. */
  logic: string;
  global: boolean;
  /** Matters only with modal operators and quantifiers; 'constant' if missing. */
  domains?: Domains;
  /** Two-valued, or LP; 'two-valued' if missing. */
  values?: Values;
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
}

/** Computes the parts in the order in which a reader wants them: first the answer, then its proof. */
export function analyze(given: Request, emit: (part: Results) => void): void {
  if (given.values === 'LP') {
    // LP is decided in classical logic; its models are read back for the reader.
    const { preds } = signature([...given.argument.premises, given.argument.conclusion]);
    return analyze({ ...given, values: 'two-valued', argument: reduce(given.argument) }, (part) => emit(modelsFromReduction(part, preds)));
  }
  const { argument, logic, global, ms } = given;
  const request = { ...given, domains: domainsMatter(argument) ? given.domains : 'constant' as const };
  const { premises, conclusion } = argument;
  const { trace, ...verdict } = solveWithProof(request);
  emit({ validity: verdict });
  // The answer gets the time there is; the many further questions a share each.
  const engine = new Engine({ conditions: conditionsOf(logic) ?? [], global, domains: request.domains, limits: { ms: ms / 4 } });
  engine.remember(premises, conclusion, verdict);
  if (trace) emit({ tableau: proof(request, trace) });
  const { duplicates } = distinctPremises(premises);
  if (duplicates.length > 0) emit({ duplicates });
  if (premises.length > 0) emit({ satisfiability: satisfiability(engine, premises) });
  emit({ conclusionAlone: conclusionAlone(engine, conclusion) });
  const weakest = minimalLogic(engine, argument);
  if (weakest) emit({ minimalLogic: weakest });
  if (premises.length > 0) {
    emit({ minimalSets: minimalSets(engine, argument, Date.now() + 2 * ms) });
    emit({ droppedPremises: droppedPremises(engine, argument) });
    emit({ independence: independence(engine, premises) });
  }
  if (verdict.status !== 'valid') emit({ tableau: openTree(request) });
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

const queryOf = ({ argument, logic, global, domains }: Request): Query =>
  ({ ...argument, conditions: conditionsOf(logic) ?? [], global, domains });

const solveWithProof = (request: Request) => solve(queryOf(request), { ms: request.ms }, true) as Verdict & { trace?: TraceNode };

function drawn(request: Request, status: Tableau['status'], trace: TraceNode, more: Partial<Tableau> = {}): Tableau {
  const { premises, conclusion, conditions, global } = queryOf(request);
  return {
    status, root: present(trace, status === 'closed', conditions, global, [...premises, conclusion!]), universal: universal(conditions, global), ...more,
  };
}

const proof = (request: Request, trace: TraceNode): Tableau => drawn(request, 'closed', trace);

/** An unfinished tree is only shown as a beginning; this many lines a branch are enough. */
const BEGINNING = { lines: 25, totalLines: 100 };

/**
 * The tree of an argument that was not proved. The ordinary rules may go on for ever although
 * a small countermodel exists; then the finite pass (see solve.ts) gives a finished tree.
 */
function openTree(request: Request): Tableau {
  const query = queryOf(request);
  const { premises, conclusion, conditions, global, domains } = query;
  const search = (limits: Partial<Limits>, maxDomain?: number) =>
    prove(premises, conclusion, { conditions, global, domains, trace: true, maxDomain, limits: { ms: request.ms / 4, ...limits } });
  const quantified = [...premises, conclusion!].some(hasQuantifier);
  const ordinary = search(quantified ? QUICK : { lines: 1500, totalLines: 40000, worlds: 40 });
  if (ordinary.status !== 'unknown') return drawn(request, ordinary.status, ordinary.trace!);
  for (let n = 1; quantified && n <= MAX_FINITE_DOMAIN; n++) {
    const bounded = search({ lines: 200, totalLines: 2000, worlds: 20, terms: 60 }, n);
    if (countermodel(bounded, query)?.status === 'invalid') return drawn(request, 'open', bounded.trace!, { bound: n });
  }
  return drawn(request, 'unknown', search(BEGINNING).trace!, { reason: ordinary.reason });
}

/** The proof, or the tree that shows why there is none. */
export function tableau(request: Request): Tableau {
  const { trace } = solveWithProof(request);
  return trace ? proof(request, trace) : openTree(request);
}
