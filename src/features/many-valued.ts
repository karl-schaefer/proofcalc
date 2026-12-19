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
 *
 * Three more have a third value besides 1 (true) and 0 (false), with K3's atoms (p is 1, ¬p ∧ p⁻
 * is 0, otherwise the third value):
 *
 *   Ł3:  Łukasiewicz (1920), for future contingents: the third value is ½ (indeterminate), the
 *        connectives are Kleene's but A → B is 1 if A is no truer than B, 0 if A is 1 and B is 0.
 *   B3:  Bochvar (1938), weak Kleene: the third value is “meaningless” and infects every compound
 *        (quantifiers and □ as long conjunctions and disjunctions); validity preserves 1.
 *   PWK: Halldén (1949), paraconsistent weak Kleene: B3's tables, but validity preserves what is
 *        not 0, so a meaningless premise does no harm.
 *
 * For these the reduction writes “A is 1” and “A is 0”; validity asks for the designated values.
 */
import type { Argument, Formula } from '../syntax/ast.ts';
import { EXISTS } from '../syntax/ast.ts';
import type { Model } from '../model/model.ts';
import { tuples } from '../model/model.ts';

export type ManyValued = 'K3' | 'LP' | 'FDE' | 'Ł3' | 'B3' | 'PWK';
/** The logics with a third value besides 1 and 0, and its name. */
export const THIRD: Partial<Record<ManyValued, string>> = { 'Ł3': '½', B3: 'meaningless', PWK: 'meaningless' };

export const isManyValued = (base?: string): base is ManyValued => ['K3', 'LP', 'FDE', 'Ł3', 'B3', 'PWK'].includes(base ?? '');

/** Is a value designated, that is, does validity preserve it? The third value only in PWK. */
export const designated = (logic: ManyValued | null, value: 'true' | 'false' | 'both' | 'neither'): boolean =>
  value === 'true' || value === 'both' || (logic === 'PWK' && value === 'neither');

/** The mark of the second atom; no name typed into the field contains it. */
export const MARK = '⁻';

const not = (a: Formula): Formula => ({ k: 'not', a });
const or = (a: Formula, b: Formula): Formula => ({ k: 'or', a, b });
const and = (a: Formula, b: Formula): Formula => ({ k: 'and', a, b });

/** The reduction for one of the logics: “f is true” and “f is false”, classically. */
export function reduction(logic: ManyValued) {
  return THIRD[logic] ? threeValued(logic) : fourValued(logic);
}

const marked = (f: Formula & { k: 'atom' }): Formula => ({ ...f, name: f.name + MARK });

/** K3, LP and FDE: truth and falsity, which may come together or both be missing. */
function fourValued(logic: ManyValued) {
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
    /** “f is 1” and “f is 0”; both may hold (LP, FDE), or neither. */
    value: (f: Formula): [Formula, Formula] => [truth(f), falsity(f)],
    argument: ({ premises, conclusion }: Argument): Argument => ({ premises: premises.map(truth), conclusion: truth(conclusion) }),
    /** Where an atom is false, given where p and p⁻ hold. */
    isFalse: (p: boolean, marked: boolean) => (logic === 'K3' ? !p && marked : logic === 'LP' ? !p || marked : marked),
    /** How the proof reads, for its note. */
    note: `${logic} in classical logic: p says that p is true, ${logic === 'K3' ? '¬p ∧ p⁻' : logic === 'LP' ? '¬p ∨ p⁻' : 'p⁻'} that it is false.`,
  };
}

const ex = (v: string, a: Formula): Formula => ({ k: 'ex', v, a });
const all = (v: string, a: Formula): Formula => ({ k: 'all', v, a });
const iff = (a: Formula, b: Formula): Formula => ({ k: 'iff', a, b });

/** Ł3, B3 and PWK: “f is 1” and “f is 0”, never both; otherwise f has the third value. */
function threeValued(logic: ManyValued) {
  const weak = logic !== 'Ł3';
  const value = (f: Formula): [Formula, Formula] => {
    const sides = (a: Formula, b: Formula) => [...value(a), ...value(b)];
    /** Not of the third value. */
    const defined = (a: Formula) => or(...value(a));
    if (f.k === 'or' && f.consistent) return [defined(f.a), not(defined(f.a))];
    switch (f.k) {
      case 'atom': return f.name === EXISTS ? [f, not(f)] : [f, and(not(f), marked(f))];
      case 'eq': return [f, not(f)];
      case 'top': return [f, { k: 'bot' }];
      case 'bot': return [f, { k: 'top' }];
      case 'not': { const [one, zero] = value(f.a); return [zero, one]; }
      case 'and': {
        const [a1, a0, b1, b0] = sides(f.a, f.b);
        return [and(a1, b1), weak ? and(or(a0, b0), and(defined(f.a), defined(f.b))) : or(a0, b0)];
      }
      case 'or': {
        const [a1, a0, b1, b0] = sides(f.a, f.b);
        return [weak ? and(or(a1, b1), and(defined(f.a), defined(f.b))) : or(a1, b1), and(a0, b0)];
      }
      case 'imp': {
        const [a1, a0, b1, b0] = sides(f.a, f.b);
        // Łukasiewicz: 1 if A is no truer than B; weak Kleene: ¬A ∨ B.
        const one = weak ? and(or(a0, b1), and(defined(f.a), defined(f.b))) : and(or(not(a1), b1), or(not(b0), a0));
        return [one, and(a1, b0)];
      }
      case 'iff': {
        const [a1, a0, b1, b0] = sides(f.a, f.b);
        const one = weak ? or(and(a1, b1), and(a0, b0)) : and(iff(a1, b1), iff(a0, b0));
        return [one, or(and(a1, b0), and(a0, b1))];
      }
      case 'box': case 'dia': {
        const [a1, a0] = value(f.a);
        if (f.actual) return [{ ...f, a: a1 }, { ...f, a: a0 }];
        const box = (a: Formula): Formula => ({ k: 'box', a });
        const dia = (a: Formula): Formula => ({ k: 'dia', a });
        // Weak Kleene: a long conjunction or disjunction over the worlds seen, meaningless if any part is.
        const whole = weak ? box(defined(f.a)) : { k: 'top' } as Formula;
        return f.k === 'box' ? [box(a1), weak ? and(dia(a0), whole) : dia(a0)] : [weak ? and(dia(a1), whole) : dia(a1), box(a0)];
      }
      case 'all': case 'ex': {
        const [a1, a0] = value(f.a);
        const whole = all(f.v, defined(f.a));
        return f.k === 'all' ? [all(f.v, a1), weak ? and(ex(f.v, a0), whole) : ex(f.v, a0)] : [weak ? and(ex(f.v, a1), whole) : ex(f.v, a1), all(f.v, a0)];
      }
    }
  };
  // What validity preserves: 1, and in PWK also the third value.
  const truth = (f: Formula) => (logic === 'PWK' ? not(value(f)[1]) : value(f)[0]);
  const falsity = (f: Formula) => (logic === 'PWK' ? not(value(f)[0]) : value(f)[1]);
  return {
    truth,
    falsity,
    value,
    argument: ({ premises, conclusion }: Argument): Argument => ({ premises: premises.map(truth), conclusion: truth(conclusion) }),
    isFalse: (p: boolean, m: boolean) => !p && m,
    note: `${logic} in classical logic: p says that p is 1, ¬p ∧ p⁻ that it is 0; otherwise it is ${THIRD[logic]}.${logic === 'PWK' ? ' What is not 0 counts as true.' : ''}`,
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
  return { ...m, preds, anti, ...(THIRD[logic] ? { third: THIRD[logic] } : {}) };
}
