/** Standard translation of modal formulas into two-sorted first-order logic. */
import type { Formula, Term } from '../src/syntax/ast.ts';
import type { Model } from '../src/model/model.ts';

export type Sorted =
  | { k: 'atom'; name: string; world: string; args: Term[] }
  | { k: 'access'; from: string; to: string }
  | { k: 'eq'; left: Term; right: Term }
  | { k: 'top' }
  | { k: 'bot' }
  | { k: 'not'; a: Sorted }
  | { k: 'and' | 'or' | 'imp' | 'iff'; a: Sorted; b: Sorted }
  | { k: 'all' | 'ex'; v: string; a: Sorted } // over objects
  | { k: 'allW' | 'exW'; v: string; a: Sorted }; // over worlds

export const DESIGNATED = 'w0';

export function translate(f: Formula, world = DESIGNATED, fresh = { n: 0 }): Sorted {
  switch (f.k) {
    case 'atom': return { k: 'atom', name: f.name, world, args: f.args };
    case 'eq': case 'top': case 'bot': return f;
    case 'not': return { k: 'not', a: translate(f.a, world, fresh) };
    case 'and': case 'or': case 'imp': case 'iff':
      return { k: f.k, a: translate(f.a, world, fresh), b: translate(f.b, world, fresh) };
    case 'all': case 'ex': return { k: f.k, v: f.v, a: translate(f.a, world, fresh) };
    case 'box': case 'dia': {
      const v = `w${++fresh.n}`;
      const guard: Sorted = { k: 'access', from: world, to: v };
      const body = translate(f.a, v, fresh);
      return f.k === 'box'
        ? { k: 'allW', v, a: { k: 'imp', a: guard, b: body } }
        : { k: 'exW', v, a: { k: 'and', a: guard, b: body } };
    }
  }
}

/** The formulas that must be jointly unsatisfiable for the argument to be valid. */
export function translateArgument(premises: Formula[], conclusion: Formula, global = false): Sorted[] {
  const fresh = { n: 0 };
  const translated = premises.map((p): Sorted => {
    if (!global) return translate(p, DESIGNATED, fresh);
    const v = `w${++fresh.n}`;
    return { k: 'allW', v, a: translate(p, v, fresh) };
  });
  return [...translated, { k: 'not', a: translate(conclusion, DESIGNATED, fresh) }];
}

/** Truth in a model read as a two-sorted structure; w0 denotes world 0. */
export function evaluateSorted(
  f: Sorted, m: Model, worlds: Record<string, number> = { [DESIGNATED]: 0 }, objects: Record<string, number> = {},
): boolean {
  const go = (g: Sorted, w = worlds, o = objects) => evaluateSorted(g, m, w, o);
  const value = (t: Term): number => {
    if (t.k === 'var') return objects[t.name];
    const args = t.args.map(value);
    const row = m.funcs[t.name]?.find((r) => args.every((x, i) => r[i] === x));
    return row ? row[args.length] : 0;
  };
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);
  switch (f.k) {
    case 'atom': {
      const tuple = [worlds[f.world], ...f.args.map(value)];
      return !!m.preds[f.name]?.some((r) => tuple.every((x, i) => r[i] === x));
    }
    case 'access': return m.access.some(([a, b]) => a === worlds[f.from] && b === worlds[f.to]);
    case 'eq': return value(f.left) === value(f.right);
    case 'top': return true;
    case 'bot': return false;
    case 'not': return !go(f.a);
    case 'and': return go(f.a) && go(f.b);
    case 'or': return go(f.a) || go(f.b);
    case 'imp': return !go(f.a) || go(f.b);
    case 'iff': return go(f.a) === go(f.b);
    case 'all': return range(m.domain).every((d) => go(f.a, worlds, { ...objects, [f.v]: d }));
    case 'ex': return range(m.domain).some((d) => go(f.a, worlds, { ...objects, [f.v]: d }));
    case 'allW': return range(m.worlds).every((w) => go(f.a, { ...worlds, [f.v]: w }));
    case 'exW': return range(m.worlds).some((w) => go(f.a, { ...worlds, [f.v]: w }));
  }
}
