/** Which ground terms are equal, given some equations. */
import type { Store } from './store.ts';

/** The class of every term in the least congruence that contains the equations. */
export function congruence(store: Store, terms: number[], equations: { s: number; t: number }[]): Map<number, number> {
  const parent = new Map<number, number>();
  const find = (t: number): number => {
    const p = parent.get(t);
    if (p === undefined) return t;
    const root = find(p);
    parent.set(t, root);
    return root;
  };
  const union = (a: number, b: number): boolean => {
    const [x, y] = [find(a), find(b)];
    if (x === y) return false;
    parent.set(Math.max(x, y), Math.min(x, y));
    return true;
  };
  for (const { s, t } of equations) union(s, t);
  const compound = terms.filter((t) => store.terms[t].args.length > 0);
  for (let changed = true; changed;) {
    changed = false;
    const seen = new Map<string, number>();
    for (const t of compound) {
      const { name, args } = store.terms[t];
      const key = `${name} ${args.map(find).join()}`;
      const other = seen.get(key);
      if (other === undefined) seen.set(key, t);
      else if (union(t, other)) changed = true;
    }
  }
  return new Map(terms.map((t) => [t, find(t)]));
}
