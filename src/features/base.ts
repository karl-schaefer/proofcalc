/**
 * The base logic under the modal and first-order settings. Classical logic is the prover's own;
 * the others are decided by faithful translations into it, and what comes back
 * (models, the proof) is read in the language of the argument.
 */
import type { Argument, Formula } from '../syntax/ast.ts';
import { hasActuality, hasIdentity, hasQuantifier, isModal, signature } from '../syntax/inspect.ts';
import { conditionsOf } from '../logics.ts';
import type { Model } from '../model/model.ts';
import type { TraceNode } from '../tableau/types.ts';
import { denoting, intuitionisticTree, kripkeModel, translateArgument } from './intuitionistic.ts';
import { fromReduction, reduction } from './many-valued.ts';
import * as modal from './intuitionistic-modal.ts';
import { isManyValued } from './many-valued.ts';

export type Base = 'classical' | 'intuitionistic' | 'K3' | 'LP' | 'FDE' | 'Ł3' | 'B3' | 'PWK';
export const BASES: Record<Base, string> = {
  classical: 'Every sentence is true or false, not both',
  intuitionistic: 'Truth at a state of information that persists to later states (Kripke)',
  K3: 'Kleene’s strong three-valued logic: a sentence may be neither true nor false',
  LP: 'Priest’s Logic of Paradox: a sentence may be true, false or both',
  FDE: 'First-degree entailment: a sentence may be true, false, both or neither',
  'Ł3': 'Łukasiewicz’s three-valued logic: a sentence may be indeterminate (½); A → B is true if A is no truer than B',
  B3: 'Bochvar’s logic (weak Kleene): a sentence may be meaningless, and so is every sentence with a meaningless part',
  PWK: 'Halldén’s logic of nonsense (paraconsistent weak Kleene): Bochvar’s tables, but validity preserves what is not false',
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
  /** How to read the proof, if it is one of the translation. */
  note?: string;
}

/** Why the base cannot read the argument, or null: what this calculator does not decide. */
export function unreadable(base: Base | undefined, { premises, conclusion }: Argument): string | null {
  if (base !== 'intuitionistic') return null;
  const formulas = [...premises, conclusion];
  if (formulas.some(hasActuality)) return 'intuitionistic logic has no @ here';
  const { preds, funcs } = signature(formulas);
  const firstOrder = funcs.size > 0 || [...preds.values()].some((arity) => arity > 0) || formulas.some((f) => hasQuantifier(f) || hasIdentity(f));
  return isModal(formulas) && firstOrder ? 'intuitionistic modal logic is propositional here' : null;
}

/** What a translation needs to know of a request. */
export interface Given {
  base?: Base;
  argument: Argument;
  domains?: string;
  logic: string;
  global: boolean;
}

export function translation({ base, argument, domains, logic: name, global }: Given): Translation | null {
  const formulas = [...argument.premises, argument.conclusion];
  if (isManyValued(base)) {
    const logic = base;
    const { preds } = signature(formulas);
    const r = reduction(logic);
    return { argument: r.argument(argument), model: (m) => fromReduction(logic, m, preds), tree: (root) => root, note: r.note };
  }
  if (base === 'intuitionistic' && isModal(formulas)) {
    const t = modal.translateArgument(argument, conditionsOf(name) ?? [], global);
    return {
      argument: t.argument,
      logic: 'K', // first-order logic about states, without modal operators
      domains: 'constant',
      assume: t.axioms,
      model: (m) => modal.stateModel(m, t.names, t.letters, t.reflexive),
      tree: (root) => modal.readableTree(root, t.names, t.letters, t.axioms, t.labels),
      note: 'Signed lines: T A, F A at a state; w ≤ v: v is a later state; wRv: w sees v. The conditions on models (≤ transitive, persistence, F1, F2, …) are cited by name.',
    };
  }
  if (base === 'intuitionistic') {
    return {
      argument: translateArgument(argument),
      logic: 'S4',
      domains: domains === 'constant' ? 'constant' : 'growing',
      assume: denoting(formulas),
      model: kripkeModel,
      tree: intuitionisticTree,
      note: 'A signed tableau in Fitting’s style: T A, F A at a state, w ≤ v for a later state. It is read off a proof of Gödel’s translation in S4, whose steps in between are left out.',
    };
  }
  return null;
}

const isModel = (x: object): x is Model => 'worlds' in x && 'access' in x && 'preds' in x && 'funcs' in x;
const isTree = (x: object): x is TraceNode => 'lines' in x && 'children' in x && 'status' in x;
const isTableau = (x: object) => 'root' in x && 'universal' in x;

/** A part of the results with its models and trees read back. */
export function readBack<T>(part: T, t: Translation): T {
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(walk);
    if (x === null || typeof x !== 'object') return x;
    if (isModel(x)) return t.model(x);
    if (isTree(x)) return t.tree(x);
    const read = Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)]));
    return isTableau(x) && t.note ? { ...read, note: t.note } : read;
  };
  return walk(part) as T;
}
