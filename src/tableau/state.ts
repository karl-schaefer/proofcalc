/** What the prover works with: options and results, the trace, and the state of a branch. */
import type { Formula } from '../syntax/ast.ts';
import type { Condition, Domains } from '../logics.ts';
import type { Relation } from './frame.ts';
import type { Limits } from './limits.ts';
import type { Store } from './store.ts';

export interface TraceLine {
  id: number;
  world: number;
  /** A formula line, or for an access line the world reached. */
  sign?: boolean;
  formula?: Formula;
  to?: number;
  rule: string;
  from: number[];
  /** The branch points the line depends on; only for the prover. */
  dep?: Deps;
}

export interface TraceNode {
  lines: TraceLine[];
  children: TraceNode[];
  status: 'closed' | 'open' | 'unfinished' | 'split';
}

export interface SignedFormula {
  sign: boolean;
  formula: Formula;
}

/** An open, complete branch. */
export interface Branch {
  worlds: { lines: SignedFormula[]; blockedBy: number | 'indirect' | null; here?: number[] }[];
  access: [number, number][];
  /** Ground terms with the numbers of the congruence classes. */
  terms: { name: string; args: number[]; cls: number }[];
  classes: number;
  /** Atomic lines that are true, as [world, ...classes]. */
  atoms: { name: string; tuple: number[] }[];
}

export type Result =
  | { status: 'closed'; trace?: TraceNode }
  | { status: 'open'; branch: Branch; trace?: TraceNode }
  | { status: 'unknown'; reason: string; trace?: TraceNode };

export interface Options {
  conditions?: Condition[];
  global?: boolean;
  domains?: Domains;
  limits?: Partial<Limits>;
  trace?: boolean;
  /** Finite pass: at most this many individuals, and every term stands for one of them. */
  maxDomain?: number;
  /**
   * Picks each step by what the model the branch describes is at odds with, instead of
   * going round all lines in turn. Slower for each step, but finds deeper proofs.
   */
  guided?: boolean;
  /** Guided search: asked about a branch that is not complete but seems to have a model: whether that is so. */
  accept?: (branch: Branch) => boolean;
}

export type Blocked = (number | 'indirect' | null)[];
/** The set of branch points something depends on, as a bit mask of their levels. */
export type Deps = bigint;

/** A branch point that still has alternatives to try, and the number of lines above it. */
export interface Point { origin: number; node: TraceNode | null; child: TraceNode | null; conflict: Deps; remaining: State[]; mark: number }

export interface World {
  dep: Deps; // why the world exists
  keys: number[]; // its lines, as 2 * formula id + sign
  parent: number;
  nu: number[];
  pi: number[];
  delta: number[];
  here: number[]; // terms that exist at it; unused with constant domains
}

export interface Pending { w: number; key: number; rule: string; from: number[]; dep: Deps }
export interface Universal { w: number; key: number; done: number[] }
export type Task =
  | { t: 'world'; w: number; key: number }
  | { t: 'exists'; w: number; key: number | null } // null: any individual will do
  | { t: 'serial'; w: number }
  /** An instance of a universal line, its instance in turn, and so on for each term. */
  | { t: 'all'; w: number; key: number; terms: number[] }
  | { t: 'split'; beta: number };

export interface State {
  worlds: World[];
  relation: Relation;
  add: Pending[]; // lines still to be written
  addHead: number;
  beta: { w: number; key: number }[];
  gamma: Universal[];
  agenda: Task[];
  agendaHead: number;
  then: Task | null; // the rest of an instance of several universal quantifiers
  terms: number[];
  termSet: Set<number>;
  elements: number[]; // finite pass: the terms that stand for the individuals
  loose: number[]; // finite pass: terms not yet known to stand for one of them
  equations: { s: number; t: number; dep: Deps }[];
  classOf: Map<number, number>; // congruence, only filled once there are equations
  differ: { s: number; t: number; dep: Deps }[];
  literals: { w: number; id: number; sign: boolean; dep: Deps }[];
  level: number; // number of branch points above this branch
  /** Why the worlds of a cluster logic exist: there one arrow can follow from any world. */
  clusterDep: Deps;
  count: number;
  clash: Deps | null;
  node: TraceNode | null;
}

export const keyOf = (id: number, sign: boolean) => 2 * id + (sign ? 1 : 0);

export function clone(s: State): State {
  return {
    worlds: s.worlds.map((w) => ({
      dep: w.dep, keys: [...w.keys], parent: w.parent, nu: [...w.nu], pi: [...w.pi], delta: [...w.delta], here: [...w.here],
    })),
    relation: s.relation.clone(),
    add: s.add.slice(s.addHead),
    addHead: 0,
    beta: [...s.beta],
    gamma: [...s.gamma],
    agenda: s.agenda.slice(s.agendaHead),
    agendaHead: 0,
    then: s.then,
    terms: [...s.terms],
    termSet: new Set(s.termSet),
    elements: [...s.elements],
    loose: [...s.loose],
    equations: [...s.equations],
    classOf: new Map(s.classOf),
    differ: [...s.differ],
    literals: [...s.literals],
    level: s.level,
    clusterDep: s.clusterDep,
    count: s.count,
    clash: s.clash,
    node: s.node,
  };
}

/** The alternatives into which a line branches, each a list of formulas with signs. */
export function alternatives(store: Store, key: number): [number, boolean][][] {
  const n = store.nodes[key >> 1];
  switch (n.k) {
    case 'and': return [[[n.a, false]], [[n.b, false]]];
    case 'or': return [[[n.a, true]], [[n.b, true]]];
    case 'imp': return [[[n.a, false]], [[n.b, true]]];
    default: return (key & 1) === 1
      ? [[[n.a, true], [n.b, true]], [[n.a, false], [n.b, false]]]
      : [[[n.a, true], [n.b, false]], [[n.a, false], [n.b, true]]];
  }
}
