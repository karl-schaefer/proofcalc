/** Everything there is to say about an argument, part by part. */
import type { Argument } from '../syntax/ast.ts';
import { conditionsOf } from '../logics.ts';
import type { Domains } from '../logics.ts';
import { prove } from '../tableau/prover.ts';
import type { Limits, TraceNode } from '../tableau/types.ts';
import { domainsMatter, hasQuantifier } from '../syntax/inspect.ts';
import type { Formula } from '../syntax/ast.ts';
import { readBack, translation, unreadable } from './base.ts';
import type { Base } from './base.ts';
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
  /** Without constant domains: a world's domain may be empty. */
  empty?: boolean;
  /** Without constant domains: predicates are true only of what exists (serious actualism). */
  serious?: boolean;
  /** 'classical' if missing. */
  base?: Base;
  /** Taken for granted besides the premises (by a translation), and not counted among them. */
  assume?: Formula[];
  /** The logic is fixed (by a translation): weaker ones are not compared. */
  fixedLogic?: boolean;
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
  const reason = unreadable(given.base, given.argument);
  if (reason) return emit({ validity: { status: 'unknown', reason }, tableau: unread(reason) });
  const t = translation(given);
  if (t) return analyze(translated(given, t), (part) => emit(readBack(part, t)));
  const { argument, logic, global, ms, assume } = given;
  const request = { ...given, domains: domainsMatter(argument) ? given.domains : 'constant' as const };
  const { premises, conclusion } = argument;
  const { trace, ...verdict } = solveWithProof(request);
  emit({ validity: verdict });
  // The answer gets the time there is; the many further questions a share each.
  const engine = new Engine({ conditions: conditionsOf(logic) ?? [], global, domains: request.domains, empty: given.empty, serious: given.serious, assume, limits: { ms: ms / 4 } });
  engine.remember(premises, conclusion, verdict);
  if (trace) emit({ tableau: proof(request, trace) });
  const { duplicates } = distinctPremises(premises);
  if (duplicates.length > 0) emit({ duplicates });
  if (premises.length > 0) emit({ satisfiability: satisfiability(engine, premises) });
  emit({ conclusionAlone: conclusionAlone(engine, conclusion) });
  const weakest = given.fixedLogic ? null : minimalLogic(engine, argument);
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
  /** How to read the proof when it is one of a translation. */
  note?: string;
}

/** No tree, for an argument the base cannot read. */
const unread = (reason: string): Tableau => ({ status: 'unknown', reason, root: { lines: [], children: [], status: 'unfinished' }, universal: false });

/** A request in classical logic that a translation makes. */
const translated = (r: Request, t: NonNullable<ReturnType<typeof translation>>): Request => ({
  ...r, base: 'classical', argument: t.argument, ...(t.logic ? { logic: t.logic, global: false, fixedLogic: true } : {}),
  ...(t.domains ? { domains: t.domains } : {}), ...(t.assume ? { assume: t.assume } : {}),
});

/** The classical request that decides a request: itself, or its translation. */
export function classical(request: Request): Request {
  const t = translation(request);
  return t ? translated(request, t) : request;
}

const queryOf = ({ argument, logic, global, domains, assume, empty, serious }: Request): Query =>
  ({ ...argument, conditions: conditionsOf(logic) ?? [], global, domains, assume, empty, serious });

const solveWithProof = (request: Request) => solve(queryOf(request), { ms: request.ms }, true) as Verdict & { trace?: TraceNode };

function drawn(request: Request, status: Tableau['status'], trace: TraceNode, more: Partial<Tableau> = {}): Tableau {
  const { premises, conclusion, conditions, global, assume = [] } = queryOf(request);
  return {
    status, root: present(trace, status === 'closed', conditions, global, [...assume, ...premises, conclusion!]), universal: universal(conditions, global), ...more,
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
  const { conclusion, conditions, global, domains, empty, serious } = query;
  const premises = [...(query.assume ?? []), ...query.premises];
  const search = (limits: Partial<Limits>, maxDomain?: number) =>
    prove(premises, conclusion, { conditions, global, domains, empty, serious, trace: true, maxDomain, limits: { ms: request.ms / 4, ...limits } });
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
  const reason = unreadable(request.base, request.argument);
  if (reason) return unread(reason);
  const t = translation(request);
  if (t) return readBack(tableau(translated(request, t)), t);
  const { trace } = solveWithProof(request);
  return trace ? proof(request, trace) : openTree(request);
}
