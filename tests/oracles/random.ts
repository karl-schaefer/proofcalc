/** Seeded random formulas and models. */
import type { Formula, Term } from '../../src/syntax/ast.ts';

export type Rng = (n: number) => number; // an integer in [0, n)

/** mulberry32 */
export function rng(seed: number): Rng {
  let state = seed >>> 0;
  return (n) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

export interface Options {
  atoms?: string[];
  /** Maximum nesting of connectives. */
  depth?: number;
  /** Maximum nesting of □ and ◇. */
  modalDepth?: number;
  /** Predicates with arities; enables quantifiers. */
  preds?: [string, number][];
  constants?: string[];
  functions?: [string, number][];
  identity?: boolean;
}

export function randomFormula(random: Rng, options: Options = {}): Formula {
  const { atoms = ['p', 'q', 'r'], depth = 4, modalDepth = 0, preds, constants = ['a', 'b'],
    functions = [], identity = false } = options;
  const pick = <T>(xs: T[]): T => xs[random(xs.length)];

  const term = (vars: string[], nesting: number): Term => {
    if (nesting > 0 && functions.length > 0 && random(5) === 0) {
      const [name, arity] = pick(functions);
      return { k: 'fn', name, args: Array.from({ length: arity }, () => term(vars, nesting - 1)) };
    }
    if (vars.length > 0 && (constants.length === 0 || random(3) > 0)) return { k: 'var', name: pick(vars) };
    return { k: 'fn', name: pick(constants), args: [] };
  };

  const leaf = (vars: string[]): Formula => {
    if (random(20) === 0) return { k: random(2) ? 'top' : 'bot' };
    if (identity && random(4) === 0) return { k: 'eq', left: term(vars, 1), right: term(vars, 1) };
    if (preds) {
      const [name, arity] = pick(preds);
      return { k: 'atom', name, args: Array.from({ length: arity }, () => term(vars, 1)) };
    }
    return { k: 'atom', name: pick(atoms), args: [] };
  };

  const build = (d: number, m: number, vars: string[]): Formula => {
    if (d <= 0 || random(5) === 0) return leaf(vars);
    const choices = ['not', 'and', 'or', 'imp', 'iff'];
    if (m > 0) choices.push('box', 'dia', 'box', 'dia');
    if (preds) choices.push('all', 'ex', 'all', 'ex');
    const k = pick(choices) as 'not' | 'and' | 'or' | 'imp' | 'iff' | 'box' | 'dia' | 'all' | 'ex';
    switch (k) {
      case 'not': return { k, a: build(d - 1, m, vars) };
      case 'box': case 'dia': return { k, a: build(d - 1, m - 1, vars) };
      case 'all': case 'ex': {
        const v = ['x', 'y', 'z', 'u', 'v'][vars.length % 5] + (vars.length >= 5 ? String(vars.length) : '');
        return { k, v, a: build(d - 1, m, [...vars, v]) };
      }
      default: return { k, a: build(d - 1, m, vars), b: build(d - 1, m, vars) };
    }
  };

  return build(depth, modalDepth, []);
}

export interface ModelOptions {
  worlds?: number;
  domain?: number;
  preds?: [string, number][];
  constants?: string[];
  functions?: [string, number][];
}

/** A random model with exactly the given numbers of worlds and individuals. */
export function randomModel(random: Rng, options: ModelOptions = {}) {
  const { worlds = 3, domain = 2, preds = [['p', 0], ['q', 0], ['r', 0]], constants = ['a', 'b'], functions = [] } = options;
  const access: [number, number][] = [];
  for (let a = 0; a < worlds; a++) {
    for (let b = 0; b < worlds; b++) if (random(5) < 2) access.push([a, b]);
  }
  const tuples = (arity: number): number[][] => arity === 0 ? [[]]
    : tuples(arity - 1).flatMap((t) => Array.from({ length: domain }, (_, d) => [...t, d]));
  const extensions: Record<string, number[][]> = {};
  for (const [name, arity] of preds) {
    extensions[name] = [];
    for (let w = 0; w < worlds; w++) {
      for (const t of tuples(arity)) if (random(2)) extensions[name].push([w, ...t]);
    }
  }
  const funcs: Record<string, number[][]> = {};
  for (const name of constants) funcs[name] = [[random(domain)]];
  for (const [name, arity] of functions) funcs[name] = tuples(arity).map((t) => [...t, random(domain)]);
  return { worlds, access, domain, preds: extensions, funcs };
}
