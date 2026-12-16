/**
 * Brute force over all Kripke frames with up to four worlds (up to isomorphism)
 * and all valuations, for propositional modal arguments. Valuations are
 * evaluated 32 at a time as bit vectors.
 */
import type { Formula } from '../../src/syntax/ast.ts';
import type { Condition } from '../../src/logics.ts';
import type { Model } from '../../src/model/model.ts';
import { frameSatisfies } from './evaluate.ts';
import { atomsOf } from './truthtable.ts';

export interface Frame {
  worlds: number;
  successors: number[][];
  access: [number, number][];
}

function permutations(n: number): number[][] {
  if (n === 0) return [[]];
  return permutations(n - 1).flatMap((p) =>
    Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)]));
}

const cache = new Map<number, Frame[]>();

/** All relations on n worlds, one per isomorphism class. */
export function allFrames(n: number): Frame[] {
  const cached = cache.get(n);
  if (cached) return cached;
  const perms = permutations(n);
  const seen = new Uint8Array(2 ** (n * n));
  const frames: Frame[] = [];
  for (let bits = 0; bits < 2 ** (n * n); bits++) {
    if (seen[bits]) continue;
    const access: [number, number][] = [];
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) if ((bits >> (a * n + b)) & 1) access.push([a, b]);
    }
    for (const p of perms) {
      let image = 0;
      for (const [a, b] of access) image |= 1 << (p[a] * n + p[b]);
      seen[image] = 1;
    }
    const successors = Array.from({ length: n }, (_, w) => access.filter(([a]) => a === w).map(([, b]) => b));
    frames.push({ worlds: n, successors, access });
  }
  cache.set(n, frames);
  return frames;
}

const filtered = new Map<string, Frame[]>();

export function framesFor(n: number, conditions: Condition[]): Frame[] {
  const key = `${n}:${[...conditions].sort().join()}`;
  let result = filtered.get(key);
  if (!result) {
    result = allFrames(n).filter((f) => frameSatisfies(n, f.access, conditions));
    filtered.set(key, result);
  }
  return result;
}

/** Truth value of each atom-world bit under the valuations 32*block .. 32*block+31. */
function atomWord(bit: number, block: number): number {
  const low = [0xaaaaaaaa, 0xcccccccc, 0xf0f0f0f0, 0xff00ff00, 0xffff0000];
  if (bit < 5) return low[bit] | 0;
  return (block >> (bit - 5)) & 1 ? -1 : 0;
}

function evaluate(f: Formula, frame: Frame, names: string[], block: number): number[] {
  const n = frame.worlds;
  const all = (g: (w: number) => number) => Array.from({ length: n }, (_, w) => g(w));
  switch (f.k) {
    case 'atom': {
      const i = names.indexOf(f.name);
      return all((w) => atomWord(i * n + w, block));
    }
    case 'top': return all(() => -1);
    case 'bot': return all(() => 0);
    case 'not': {
      const a = evaluate(f.a, frame, names, block);
      return all((w) => ~a[w]);
    }
    case 'box': {
      const a = evaluate(f.a, frame, names, block);
      return all((w) => frame.successors[w].reduce((x, v) => x & a[v], -1));
    }
    case 'dia': {
      const a = evaluate(f.a, frame, names, block);
      return all((w) => frame.successors[w].reduce((x, v) => x | a[v], 0));
    }
    case 'and': case 'or': case 'imp': case 'iff': {
      const a = evaluate(f.a, frame, names, block);
      const b = evaluate(f.b, frame, names, block);
      if (f.k === 'and') return all((w) => a[w] & b[w]);
      if (f.k === 'or') return all((w) => a[w] | b[w]);
      if (f.k === 'imp') return all((w) => ~a[w] | b[w]);
      return all((w) => ~(a[w] ^ b[w]));
    }
    default: throw new Error(`not propositional modal: ${f.k}`);
  }
}

/** A countermodel with at most maxWorlds worlds, or null if there is none. */
export function findKripkeCountermodel(
  premises: Formula[], conclusion: Formula, conditions: Condition[],
  { maxWorlds = 4, global = false } = {},
): Model | null {
  const atoms = new Set<string>();
  for (const f of [...premises, conclusion]) atomsOf(f, atoms);
  const names = [...atoms];
  for (let n = 1; n <= maxWorlds; n++) {
    const bits = names.length * n;
    if (bits > 20) throw new Error('too many atoms for brute force');
    const blocks = 2 ** Math.max(0, bits - 5);
    for (const frame of framesFor(n, conditions)) {
      for (let block = 0; block < blocks; block++) {
        const ps = premises.map((p) => evaluate(p, frame, names, block));
        const c = evaluate(conclusion, frame, names, block);
        const everywhere = global
          ? ps.reduce((x, p) => p.reduce((y, v) => y & v, x), -1)
          : -1;
        for (let w = 0; w < n; w++) {
          const found = (global ? everywhere : ps.reduce((x, p) => x & p[w], -1)) & ~c[w];
          if (found === 0) continue;
          const valuation = block * 32 + (31 - Math.clz32(found & -found));
          return toModel(frame, names, valuation, w);
        }
      }
    }
  }
  return null;
}

/** Renames the refuting world w to 0. */
function toModel(frame: Frame, names: string[], valuation: number, w: number): Model {
  const n = frame.worlds;
  const rename = (v: number) => (v === w ? 0 : v === 0 ? w : v);
  const preds: Record<string, number[][]> = {};
  names.forEach((name, i) => {
    preds[name] = [];
    for (let v = 0; v < n; v++) if ((valuation >> (i * n + v)) & 1) preds[name].push([rename(v)]);
  });
  return {
    worlds: n,
    access: frame.access.map(([a, b]) => [rename(a), rename(b)]),
    domain: 1,
    preds,
    funcs: {},
  };
}

/** Is the formula true at every world under every valuation on this frame? */
export function frameValidates(frame: Frame, f: Formula): boolean {
  const names = [...atomsOf(f)];
  const blocks = 2 ** Math.max(0, names.length * frame.worlds - 5);
  for (let block = 0; block < blocks; block++) {
    if (evaluate(f, frame, names, block).some((v) => v !== -1)) return false;
  }
  return true;
}
