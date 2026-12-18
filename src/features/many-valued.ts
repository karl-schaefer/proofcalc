/**
 * Three logics of truth and falsity by their classical reduction: Kleene's K3 (a sentence may be
 * neither true nor false), Priest's LP (it may be both) and FDE (either). A sentence follows if
 * truth is preserved. An atom p becomes two classical atoms, p for “p is true” and p⁻ beside it:
 *
 *   K3:  p is false = ¬p ∧ p⁻     (never both)
 *   LP:  p is false = ¬p ∨ p⁻     (never neither)
 *   FDE: p is false = p⁻          (anything goes)
 *
 * ∘A says that A is classical, true or false but not both and not neither (Carnielli, Coniglio
 * and Marcos: over LP it is the consistency operator of LFI1, over K3 determinedness); ∘A
 * itself is always classical.
 *
 * Every combination of p and p⁻ is one of the logic's values, so nothing more is assumed.
 * Compounds have their truth and falsity conditions (¬ swaps them; → is material); modal operators
 * and quantifiers keep their classical clauses on each side (Priest, K_FDE and its kin); identity
 * and E! stay classical. The reduction is sound and complete, so the classical prover, its proofs
 * and its countermodels decide these logics.
 */
import type { Argument, Formula } from '../syntax/ast.ts';
import { EXISTS } from '../syntax/ast.ts';
import type { Model } from '../model/model.ts';
import { tuples } from '../model/model.ts';

export type ManyValued = 'K3' | 'LP' | 'FDE';

export const isManyValued = (base?: string): base is ManyValued => base === 'K3' || base === 'LP' || base === 'FDE';

/** The mark of the second atom; no name typed into the field contains it. */
export const MARK = '⁻';

const not = (a: Formula): Formula => ({ k: 'not', a });
const or = (a: Formula, b: Formula): Formula => ({ k: 'or', a, b });
const and = (a: Formula, b: Formula): Formula => ({ k: 'and', a, b });

/** The reduction for one of the logics: “f is true” and “f is false”, classically. */
export function reduction(logic: ManyValued) {
  const marked = (f: Formula & { k: 'atom' }): Formula => ({ ...f, name: f.name + MARK });
  const atomFalse = (f: Formula & { k: 'atom' }): Formula =>
    logic === 'K3' ? and(not(f), marked(f)) : logic === 'LP' ? or(not(f), marked(f)) : marked(f);

  /** f is classical: true or false, and not both. */
  const classical = (f: Formula): Formula => {
    const [t, u] = [truth(f), falsity(f)];
    return and(or(t, u), not(and(t, u)));
  };
  const truth = (f: Formula): Formula => {
    if (f.k === 'or' && f.consistent) return classical(f.a);
    switch (f.k) {
      case 'atom': case 'eq': case 'top': case 'bot': return f;
      case 'not': return falsity(f.a);
      case 'and': return and(truth(f.a), truth(f.b));
      case 'or': return or(truth(f.a), truth(f.b));
      case 'imp': return or(falsity(f.a), truth(f.b));
      case 'iff': return and(or(falsity(f.a), truth(f.b)), or(falsity(f.b), truth(f.a)));
      case 'box': case 'dia': return { ...f, a: truth(f.a) };
      case 'all': case 'ex': return { ...f, a: truth(f.a) };
    }
  };
  const falsity = (f: Formula): Formula => {
    if (f.k === 'or' && f.consistent) return not(classical(f.a));
    switch (f.k) {
      case 'atom': return f.name === EXISTS ? not(f) : atomFalse(f);
      case 'eq': return not(f);
      case 'top': return { k: 'bot' };
      case 'bot': return { k: 'top' };
      case 'not': return truth(f.a);
      case 'and': return or(falsity(f.a), falsity(f.b));
      case 'or': return and(falsity(f.a), falsity(f.b));
      case 'imp': return and(truth(f.a), falsity(f.b));
      case 'iff': return or(and(truth(f.a), falsity(f.b)), and(truth(f.b), falsity(f.a)));
      // The dual over the same relation; @ looks at one world, so it is its own dual.
      case 'box': case 'dia': return { ...f, k: f.actual || f.k === 'dia' ? 'box' : 'dia', a: falsity(f.a) };
      case 'all': return { ...f, k: 'ex', a: falsity(f.a) };
      case 'ex': return { ...f, k: 'all', a: falsity(f.a) };
    }
  };
  return {
    truth,
    falsity,
    argument: ({ premises, conclusion }: Argument): Argument => ({ premises: premises.map(truth), conclusion: truth(conclusion) }),
    /** Where an atom is false, given where p and p⁻ hold. */
    isFalse: (p: boolean, marked: boolean) => (logic === 'K3' ? !p && marked : logic === 'LP' ? !p || marked : marked),
    /** How the proof reads, for its note. */
    note: `${logic} in classical logic: p says that p is true, ${logic === 'K3' ? '¬p ∧ p⁻' : logic === 'LP' ? '¬p ∨ p⁻' : 'p⁻'} that it is false.`,
  };
}

/**
 * The model a classical model of the reduction describes: each predicate keeps the tuples at
 * which it is true (preds) and gets those at which it is false (anti).
 */
export function fromReduction(logic: ManyValued, m: Model, arities: Map<string, number>): Model {
  const { isFalse } = reduction(logic);
  const sets = new Map(Object.entries(m.preds).map(([name, rows]) => [name, new Set(rows.map((r) => r.join()))]));
  const has = (name: string, row: number[]) => sets.get(name)?.has(row.join()) ?? false;
  const preds: Model['preds'] = {};
  const anti: Model['preds'] = {};
  for (const [name, arity] of arities) {
    if (name === EXISTS) continue;
    preds[name] = m.preds[name] ?? [];
    anti[name] = Array.from({ length: m.worlds }, (_, w) => tuples(arity, m.domain).map((t) => [w, ...t]))
      .flat().filter((row) => isFalse(has(name, row), has(name + MARK, row)));
  }
  return { ...m, preds, anti };
}
