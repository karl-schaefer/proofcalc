/** Ł3, B3 and PWK by their truth tables: 1, ½ and 0, where ½ is indeterminate or meaningless. */
import type { Formula } from '../src/syntax/ast.ts';
import type { Model } from '../src/model/model.ts';

export type Logic = 'Ł3' | 'B3' | 'PWK';
export const LOGICS: Logic[] = ['Ł3', 'B3', 'PWK'];
export const HALF = 0.5;

/** The value of a propositional or modal formula at a world, by the logic's matrices. */
export function value(logic: Logic, f: Formula, m: Model, w: number): number {
  const v = (g: Formula, at = w) => value(logic, g, m, at);
  const weak = logic !== 'Ł3';
  const infect = (xs: number[], classical: (ys: number[]) => number) => (weak && xs.includes(HALF) ? HALF : classical(xs));
  const seen = m.access.filter(([a]) => a === w).map(([, b]) => b);
  switch (f.k) {
    case 'atom': {
      const has = (rows?: number[][]) => (rows ?? []).some((r) => r[0] === w);
      return has(m.preds[f.name]) ? 1 : has(m.anti?.[f.name]) ? 0 : HALF;
    }
    case 'top': return 1;
    case 'bot': return 0;
    case 'not': return 1 - v(f.a);
    case 'and': return infect([v(f.a), v(f.b)], (xs) => Math.min(...xs));
    case 'or':
      if (f.consistent) return v(f.a) === HALF ? 0 : 1;
      return infect([v(f.a), v(f.b)], (xs) => Math.max(...xs));
    case 'imp': {
      const [a, b] = [v(f.a), v(f.b)];
      return weak ? infect([a, b], () => Math.max(1 - a, b)) : Math.min(1, 1 - a + b);
    }
    case 'iff': {
      const [a, b] = [v(f.a), v(f.b)];
      return weak ? infect([a, b], () => (a === b ? 1 : 0)) : 1 - Math.abs(a - b);
    }
    case 'box': case 'dia': {
      if (f.actual) return v(f.a, 0);
      const xs = seen.map((u) => v(f.a, u));
      return infect(xs, (ys) => (f.k === 'box' ? Math.min(1, ...ys) : Math.max(0, ...ys)));
    }
    default: throw new Error(`not in this test: ${f.k}`);
  }
}

export const designated = (logic: Logic, x: number) => (logic === 'PWK' ? x > 0 : x === 1);

