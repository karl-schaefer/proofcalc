/**
 * Models with a single individual. There every term denotes the same thing, every
 * identity is true and quantifiers say nothing, so the question becomes a propositional
 * (modal) one, which the tableau always decides.
 */
import type { Formula } from '../syntax/ast.ts';
import { signature } from '../syntax/inspect.ts';
import type { Model } from './model.ts';

/** What a formula says about a domain of one. */
export function collapse(f: Formula): Formula {
  switch (f.k) {
    case 'atom': return { k: 'atom', name: f.name, args: [] };
    case 'eq': return { k: 'top' };
    case 'top': case 'bot': return f;
    case 'all': case 'ex': return collapse(f.a);
    case 'not': case 'box': case 'dia': return { k: f.k, a: collapse(f.a) };
    default: return { k: f.k, a: collapse(f.a), b: collapse(f.b) };
  }
}

/** Turns a model of the collapsed formulas into one of the formulas themselves. */
export function expand(m: Model, formulas: Formula[]): Model {
  const { preds, funcs } = signature(formulas);
  const zeros = (n: number): number[] => Array(n).fill(0);
  return {
    ...m,
    domain: 1,
    preds: Object.fromEntries(Object.entries(m.preds).map(([name, rows]) => [name, rows.map(([w]) => [w, ...zeros(preds.get(name) ?? 0)])])),
    funcs: Object.fromEntries([...funcs].map(([name, arity]) => [name, [zeros(arity + 1)]])),
  };
}
