import type { Argument, Formula, Term } from './ast.ts';
import { EXISTS, isActual } from './ast.ts';

export function subformulas(f: Formula): Formula[] {
  if ('b' in f) return [f.a, f.b];
  return 'a' in f ? [f.a] : [];
}

export function modalDepth(f: Formula): number {
  const inner = Math.max(0, ...subformulas(f).map(modalDepth));
  return (f.k === 'box' || f.k === 'dia') && !f.actual ? inner + 1 : inner; // @ needs no other world
}

/** Does the formula say what is actually the case: @A? */
export function hasActuality(f: Formula): boolean {
  return isActual(f) || subformulas(f).some(hasActuality);
}

export function isModal(formulas: Formula[]): boolean {
  return formulas.some((f) => modalDepth(f) > 0);
}

export function hasQuantifier(f: Formula): boolean {
  return f.k === 'all' || f.k === 'ex' || subformulas(f).some(hasQuantifier);
}

/** Does the formula say that something exists: E!t? */
export function hasExistence(f: Formula): boolean {
  return (f.k === 'atom' && f.name === EXISTS) || subformulas(f).some(hasExistence);
}

/** What exists matters to quantifiers and to E!. */
export const aboutExistence = (f: Formula) => hasQuantifier(f) || hasExistence(f);

/** Domains can be chosen if what exists matters: with modal operators per world, without them classical or free. */
export function domainsMatter(...args: (Argument | undefined)[]): boolean {
  return args.flatMap((a) => (a ? [...a.premises, a.conclusion] : [])).some(aboutExistence);
}

export interface Signature {
  preds: Map<string, number>;
  funcs: Map<string, number>; // constants have arity 0
}

export function signature(formulas: Formula[]): Signature {
  const result: Signature = { preds: new Map(), funcs: new Map() };
  const term = (t: Term) => {
    if (t.k !== 'fn') return;
    result.funcs.set(t.name, t.args.length);
    t.args.forEach(term);
  };
  const walk = (f: Formula) => {
    if (f.k === 'atom') {
      result.preds.set(f.name, f.args.length);
      f.args.forEach(term);
    } else if (f.k === 'eq') {
      term(f.left);
      term(f.right);
    }
    subformulas(f).forEach(walk);
  };
  formulas.forEach(walk);
  return result;
}

export function hasIdentity(f: Formula): boolean {
  return f.k === 'eq' || subformulas(f).some(hasIdentity);
}
