/** What goes into the prover and what comes out of it. */
import type { Formula } from '../syntax/ast.ts';
import type { FrameCondition, Domains } from '../logics.ts';

/** When a search gives up. */
export interface Limits {
  lines: number; // per branch
  totalLines: number;
  worlds: number;
  terms: number;
  ms: number;
}

export const DEFAULT_LIMITS: Limits = { lines: 3000, totalLines: 400000, worlds: 150, terms: 120, ms: 5000 };

/** The reason given when only more time could help. */
export const TIME_UP = 'time limit reached';

export interface Options {
  conditions?: FrameCondition[];
  global?: boolean;
  domains?: Domains;
  /** Without constant domains: no world needs something that exists at it. */
  empty?: boolean;
  /** Without constant domains: what a predicate is true of exists there (serious actualism). */
  serious?: boolean;
  limits?: Partial<Limits>;
  trace?: boolean;
  /** Finite pass: at most this many individuals, and every term stands for one of them. */
  maxDomain?: number;
  /** Finite pass: at most this many worlds; a world that is needed may be an old one. */
  maxWorlds?: number;
  /**
   * Picks each step by what the model the branch describes is at odds with, instead of
   * going round all lines in turn. Slower for each step, but finds deeper proofs.
   */
  guided?: boolean;
  /** Guided search: asked whether a branch that is not complete, but seems to have a model, has one. */
  accept?: (branch: Branch) => boolean;
}

export type Result =
  | { status: 'closed'; trace?: TraceNode }
  | { status: 'open'; branch: Branch; trace?: TraceNode }
  | { status: 'unknown'; reason: string; trace?: TraceNode };

/** An open branch, from which src/model/extract.ts reads a model. */
export interface Branch {
  worlds: { lines: { sign: boolean; formula: Formula }[]; blockedBy: Blocked; here?: number[] }[];
  access: [number, number][];
  /** Ground terms with the numbers of the congruence classes. */
  terms: { name: string; args: number[]; cls: number }[];
  classes: number;
  /** Atomic lines that are true, as [world, ...classes]. */
  atoms: { name: string; tuple: number[] }[];
}

/** The older world that blocks a world, or that it lies behind a blocked one, or null. */
export type Blocked = number | 'indirect' | null;

/** The set of branch points something depends on, as a bit mask of their levels. */
export type Deps = bigint;

/** The search as a tree. */
export interface TraceNode {
  lines: TraceLine[];
  children: TraceNode[];
  status: 'closed' | 'open' | 'unfinished' | 'split';
  /** In a proof for readers, on a closed branch: the lines that contradict each other, with the equations needed. */
  closedBy?: number[];
}

export interface TraceLine {
  id: number;
  world: number;
  /** A formula line, an access line (to: the world reached) or an identity of worlds (equal). */
  sign?: boolean;
  formula?: Formula;
  to?: number;
  equal?: number;
  rule: string;
  from: number[];
  /** Shown with T or F, and arrows as ≤ (intuitionistic proofs). */
  signed?: boolean;
  /** In intuitionistic modal proofs: an arrow of R, not of ≤. */
  modal?: boolean;
  /** Only for the prover. */
  dep?: Deps;
}
