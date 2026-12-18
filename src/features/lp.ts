/**
 * Priest's Logic of Paradox (LP) by its classical reduction. In LP a sentence is true, false,
 * or both; it follows if truth is preserved. An atom p becomes two classical atoms: p for “p is
 * true” and p° beside it, so that “p is false” is ¬p ∨ p°. Every combination of the two is one
 * of the three values (p ∧ ¬p° true only, ¬p false only, p ∧ p° both), so nothing more is assumed.
 * Modal operators and quantifiers keep their classical clauses on each side (Priest, K_LP and
 * quantified LP); identity and E! stay classical. The translation is sound and complete, so the
 * classical prover, its proofs and its countermodels decide LP.
 */
import type { Argument, Formula } from '../syntax/ast.ts';
import { EXISTS } from '../syntax/ast.ts';
import type { Model } from '../model/model.ts';

export type Values = 'two-valued' | 'LP';
export const VALUES: Record<Values, string> = {
  'two-valued': 'Two values: every sentence is true or false, not both',
  LP: 'Logic of Paradox: a sentence may be both true and false; validity preserves truth',
};

/** The mark of the second atom; no name typed into the field contains it. */
export const GLUT = '°';

const not = (a: Formula): Formula => ({ k: 'not', a });
const or = (a: Formula, b: Formula): Formula => ({ k: 'or', a, b });
const and = (a: Formula, b: Formula): Formula => ({ k: 'and', a, b });

/** “f is true”, classically. */
export function truth(f: Formula): Formula {
  switch (f.k) {
    case 'atom': case 'eq': case 'top': case 'bot': return f;
    case 'not': return falsity(f.a);
    case 'and': return and(truth(f.a), truth(f.b));
    case 'or': return or(truth(f.a), truth(f.b));
    case 'imp': return or(falsity(f.a), truth(f.b));
    case 'iff': return and(or(falsity(f.a), truth(f.b)), or(falsity(f.b), truth(f.a)));
    case 'box': case 'dia': return { k: f.k, a: truth(f.a) };
    case 'all': case 'ex': return { k: f.k, v: f.v, a: truth(f.a) };
  }
}

/** “f is false”, classically. */
export function falsity(f: Formula): Formula {
  switch (f.k) {
    case 'atom': return f.name === EXISTS ? not(f) : or(not(f), { ...f, name: f.name + GLUT });
    case 'eq': return not(f);
    case 'top': return { k: 'bot' };
    case 'bot': return { k: 'top' };
    case 'not': return truth(f.a);
    case 'and': return or(falsity(f.a), falsity(f.b));
    case 'or': return and(falsity(f.a), falsity(f.b));
    case 'imp': return and(truth(f.a), falsity(f.b));
    case 'iff': return or(and(truth(f.a), falsity(f.b)), and(truth(f.b), falsity(f.a)));
    case 'box': return { k: 'dia', a: falsity(f.a) };
    case 'dia': return { k: 'box', a: falsity(f.a) };
    case 'all': return { k: 'ex', v: f.v, a: falsity(f.a) };
    case 'ex': return { k: 'all', v: f.v, a: falsity(f.a) };
  }
}

export const reduce = ({ premises, conclusion }: Argument): Argument => ({ premises: premises.map(truth), conclusion: truth(conclusion) });

/**
 * The LP model a classical model of the reduction describes: each predicate keeps the tuples at
 * which it is true (preds) and gets those at which it is false (anti).
 */
export function fromReduction(m: Model, arities: Map<string, number>): Model {
  const tuples = (arity: number): number[][] =>
    arity === 0 ? [[]] : tuples(arity - 1).flatMap((t) => Array.from({ length: m.domain }, (_, d) => [...t, d]));
  const has = (name: string, row: number[]) => (m.preds[name] ?? []).some((r) => r.join() === row.join());
  const preds: Model['preds'] = {};
  const anti: Model['preds'] = {};
  for (const [name, arity] of arities) {
    if (name === EXISTS) continue;
    preds[name] = m.preds[name] ?? [];
    anti[name] = Array.from({ length: m.worlds }, (_, w) => tuples(arity).map((t) => [w, ...t]))
      .flat().filter((row) => !has(name, row) || has(name + GLUT, row));
  }
  return { ...m, preds, anti };
}

/** Every model in a part of the results, read back into LP. */
export function modelsFromReduction<T>(part: T, arities: Map<string, number>): T {
  const isModel = (x: object): x is Model => 'worlds' in x && 'access' in x && 'preds' in x && 'funcs' in x;
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(walk);
    if (x === null || typeof x !== 'object') return x;
    if (isModel(x)) return fromReduction(x, arities);
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)]));
  };
  return walk(part) as T;
}
