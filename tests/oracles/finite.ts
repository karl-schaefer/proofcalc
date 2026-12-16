/**
 * Brute-force search for small finite countermodels of first-order (modal)
 * arguments: every frame, every domain size and every interpretation up to the
 * bounds. Used to check the curated lists.
 */
import type { Formula, Term } from '../../src/syntax/ast.ts';
import type { Condition } from '../../src/logics.ts';
import type { Model } from '../../src/model/model.ts';
import { framesFor } from './kripke.ts';
import { refutes } from './evaluate.ts';

interface Symbols {
  preds: Map<string, number>;
  funcs: Map<string, number>;
}

export function symbolsOf(formulas: Formula[]): Symbols {
  const symbols: Symbols = { preds: new Map(), funcs: new Map() };
  const term = (t: Term) => {
    if (t.k === 'fn') {
      symbols.funcs.set(t.name, t.args.length);
      t.args.forEach(term);
    }
  };
  const walk = (f: Formula) => {
    if (f.k === 'atom') {
      symbols.preds.set(f.name, f.args.length);
      f.args.forEach(term);
    } else if (f.k === 'eq') {
      term(f.left);
      term(f.right);
    } else if ('a' in f) {
      walk(f.a);
      if ('b' in f) walk(f.b);
    }
  };
  formulas.forEach(walk);
  return symbols;
}

function tuples(length: number, size: number): number[][] {
  let result: number[][] = [[]];
  for (let i = 0; i < length; i++) {
    result = result.flatMap((t) => Array.from({ length: size }, (_, d) => [...t, d]));
  }
  return result;
}

/**
 * Returns a countermodel, or null if none exists within the bounds. Throws if a
 * size needs more than 2^maxBits interpretations, so a null answer is exhaustive.
 */
export function findFiniteCountermodel(
  premises: Formula[], conclusion: Formula, conditions: Condition[],
  { maxWorlds = 1, maxDomain = 3, global = false, maxBits = 18 } = {},
): Model | null {
  const { preds, funcs } = symbolsOf([...premises, conclusion]);
  for (let n = 1; n <= maxWorlds; n++) {
    for (let size = 1; size <= maxDomain; size++) {
      const atomSlots: [string, number[]][] = [];
      for (const [name, arity] of preds) {
        for (let w = 0; w < n; w++) for (const t of tuples(arity, size)) atomSlots.push([name, [w, ...t]]);
      }
      const funcSlots: [string, number[]][] = [];
      for (const [name, arity] of funcs) for (const t of tuples(arity, size)) funcSlots.push([name, t]);
      const bits = atomSlots.length + funcSlots.length * Math.log2(size);
      if (bits > maxBits) throw new Error(`search space 2^${Math.ceil(bits)} is too large`);
      for (const frame of framesFor(n, conditions)) {
        for (let designated = 0; designated < n; designated++) {
          const rename = (v: number) => (v === designated ? 0 : v === 0 ? designated : v);
          const access: [number, number][] = frame.access.map(([a, b]) => [rename(a), rename(b)]);
          for (let fs = 0; fs < size ** funcSlots.length; fs++) {
            const table: Model['funcs'] = {};
            let rest = fs;
            for (const [name, args] of funcSlots) {
              (table[name] ??= []).push([...args, rest % size]);
              rest = Math.floor(rest / size);
            }
            for (let as = 0; as < 2 ** atomSlots.length; as++) {
              const extension: Model['preds'] = {};
              atomSlots.forEach(([name, tuple], i) => {
                if ((as >> i) & 1) (extension[name] ??= []).push(tuple);
              });
              const model: Model = { worlds: n, access, domain: size, preds: extension, funcs: table };
              if (refutes(model, premises, conclusion, conditions, global)) return model;
            }
          }
        }
      }
    }
  }
  return null;
}
