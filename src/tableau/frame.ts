/**
 * The accessibility relation, kept closed under the frame rules that add arrows between
 * worlds there are. Worlds found to be the same (rule .3) become one: the younger is an
 * alias of the older and has no arrows of its own.
 */
import type { FrameCondition } from '../logics.ts';
import type { Deps } from './types.ts';

export class Relation {
  succ: Set<number>[] = [];
  pred: Set<number>[] = [];
  alias: number[] = [];
  /** What an identification depends on, for each world that has become another. */
  aliasDep: Deps[] = [];
  /** What an arrow depends on beyond its worlds: a branching by .3 or the choice of an old world. */
  extra = new Map<number, Deps>();
  symmetric: boolean;
  transitive: boolean;
  euclidean: boolean;
  reflexive: boolean;

  constructor(conditions: FrameCondition[]) {
    this.reflexive = conditions.includes('reflexive');
    this.symmetric = conditions.includes('symmetric');
    this.transitive = conditions.includes('transitive');
    this.euclidean = conditions.includes('euclidean');
  }

  clone(): Relation {
    const copy = Object.assign(Object.create(Relation.prototype) as Relation, this);
    copy.succ = this.succ.map((s) => new Set(s));
    copy.pred = this.pred.map((s) => new Set(s));
    copy.alias = [...this.alias];
    copy.aliasDep = [...this.aliasDep];
    copy.extra = new Map(this.extra);
    return copy;
  }

  /** Adds a world and returns the arrows this creates. */
  addWorld(): [number, number][] {
    const w = this.succ.push(new Set()) - 1;
    this.pred.push(new Set());
    this.alias.push(w);
    this.aliasDep.push(0n);
    return this.reflexive ? this.add(w, w) : [];
  }

  /** Adds an arrow and everything that follows from it; returns the new arrows. */
  add(from: number, to: number, dep: Deps = 0n): [number, number][] {
    const added: [number, number][] = [];
    const todo: [number, number, Deps][] = [[this.find(from), this.find(to), dep]];
    while (todo.length > 0) {
      const [x, y, d] = todo.pop()!;
      if (this.succ[x].has(y)) continue;
      this.succ[x].add(y);
      this.pred[y].add(x);
      if (d !== 0n) this.extra.set(x * 4096 + y, d);
      added.push([x, y]);
      if (this.symmetric) todo.push([y, x, d]);
      if (this.transitive) {
        for (const z of this.succ[y]) todo.push([x, z, d | this.dep(y, z)]);
        for (const z of this.pred[x]) todo.push([z, y, this.dep(z, x) | d]);
      }
      if (this.euclidean) {
        for (const z of this.succ[x]) {
          const e = d | this.dep(x, z);
          todo.push([y, z, e], [z, y, e]);
        }
      }
    }
    return added;
  }

  /** What the arrow depends on beyond its worlds. */
  dep(x: number, y: number): Deps {
    return this.extra.get(x * 4096 + y) ?? 0n;
  }

  /** The world that w is, after identifications. */
  find(w: number): number {
    while (this.alias[w] !== w) w = this.alias[w];
    return w;
  }

  /** What it depends on that w is the world find(w). */
  findDep(w: number): Deps {
    let dep = 0n;
    for (; this.alias[w] !== w; w = this.alias[w]) dep |= this.aliasDep[w];
    return dep;
  }

  /**
   * Makes `gone` the same world as `keep`: its arrows are taken away and returned, each
   * with the arrow it becomes; adding these is left to the caller.
   */
  merge(keep: number, gone: number, dep: Deps): { was: [number, number]; now: [number, number]; dep: Deps }[] {
    const moved: { was: [number, number]; now: [number, number]; dep: Deps }[] = [];
    const to = (w: number) => (w === gone ? keep : w);
    for (const x of this.pred[gone]) moved.push({ was: [x, gone], now: [to(x), keep], dep: dep | this.dep(x, gone) });
    for (const y of this.succ[gone]) if (y !== gone) moved.push({ was: [gone, y], now: [keep, y], dep: dep | this.dep(gone, y) });
    for (const x of this.pred[gone]) this.succ[x].delete(gone);
    for (const y of this.succ[gone]) this.pred[y].delete(gone);
    this.succ[gone] = new Set();
    this.pred[gone] = new Set();
    this.alias[gone] = keep;
    this.aliasDep[gone] = dep;
    return moved;
  }

  arrows(): [number, number][] {
    return this.succ.flatMap((s, x) => [...s].map((y): [number, number] => [x, y]));
  }
}
