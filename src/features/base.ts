/**
 * The base logic under the modal and first-order settings. Classical logic is the prover's own;
 * intuitionistic logic and LP are decided by faithful translations into it, and what comes back
 * (models, the proof) is read in the language of the argument.
 */
import type { Argument, Formula } from '../syntax/ast.ts';
import { signature } from '../syntax/inspect.ts';
import type { Model } from '../model/model.ts';
import type { TraceNode } from '../tableau/types.ts';
import { denoting, intuitionisticTree, kripkeModel, translateArgument } from './intuitionistic.ts';
import { fromReduction, reduce } from './lp.ts';

export type Base = 'classical' | 'intuitionistic' | 'LP';
export const BASES: Record<Base, string> = {
  classical: 'Every sentence is true or false, not both',
  intuitionistic: 'Truth at a state of information that persists to later states (Kripke)',
  LP: 'Priest’s Logic of Paradox: a sentence may be true, false or both; validity preserves truth',
};

/** What a translation changes in a request, and how its results are read back. */
export interface Translation {
  argument: Argument;
  /** A fixed modal logic and domains, as the translation needs them. */
  logic?: string;
  domains?: 'constant' | 'growing';
  assume?: Formula[];
  model: (m: Model) => Model;
  tree: (root: TraceNode) => TraceNode;
}

export function translation(base: Base | undefined, argument: Argument, domains?: string): Translation | null {
  const formulas = [...argument.premises, argument.conclusion];
  if (base === 'LP') {
    const { preds } = signature(formulas);
    return { argument: reduce(argument), model: (m) => fromReduction(m, preds), tree: (root) => root };
  }
  if (base === 'intuitionistic') {
    return {
      argument: translateArgument(argument),
      logic: 'S4',
      domains: domains === 'constant' ? 'constant' : 'growing',
      assume: denoting(formulas),
      model: kripkeModel,
      tree: intuitionisticTree,
    };
  }
  return null;
}

const isModel = (x: object): x is Model => 'worlds' in x && 'access' in x && 'preds' in x && 'funcs' in x;
const isTree = (x: object): x is TraceNode => 'lines' in x && 'children' in x && 'status' in x;

/** A part of the results with its models and trees read back. */
export function readBack<T>(part: T, t: Translation): T {
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(walk);
    if (x === null || typeof x !== 'object') return x;
    if (isModel(x)) return t.model(x);
    if (isTree(x)) return t.tree(x);
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)]));
  };
  return walk(part) as T;
}
