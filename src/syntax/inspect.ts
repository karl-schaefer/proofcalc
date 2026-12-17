import type { Argument, Formula, Term } from './ast.ts';

export function subformulas(f: Formula): Formula[] {
  if ('b' in f) return [f.a, f.b];
  return 'a' in f ? [f.a] : [];
}

export function modalDepth(f: Formula): number {
  const inner = Math.max(0, ...subformulas(f).map(modalDepth));
  return f.k === 'box' || f.k === 'dia' ? inner + 1 : inner;
}

export function isModal(formulas: Formula[]): boolean {
  return formulas.some((f) => modalDepth(f) > 0);
}

export function hasQuantifier(f: Formula): boolean {
  return f.k === 'all' || f.k === 'ex' || subformulas(f).some(hasQuantifier);
}

/** Without modal operators or without quantifiers there is nothing for domains to change. */
export function domainsMatter(...args: (Argument | undefined)[]): boolean {
  const formulas = args.flatMap((a) => (a ? [...a.premises, a.conclusion] : []));
  return isModal(formulas) && formulas.some(hasQuantifier);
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
