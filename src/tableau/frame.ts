/** The accessibility relation, kept closed under the frame rules. */
import type { Condition } from '../logics.ts';

export class Relation {
  succ: Set<number>[] = [];
  pred: Set<number>[] = [];
  symmetric: boolean;
  transitive: boolean;
  euclidean: boolean;
  reflexive: boolean;

  constructor(conditions: Condition[]) {
    this.reflexive = conditions.includes('reflexive');
    this.symmetric = conditions.includes('symmetric');
    this.transitive = conditions.includes('transitive');
    this.euclidean = conditions.includes('euclidean');
  }

  clone(): Relation {
    const copy = Object.assign(Object.create(Relation.prototype) as Relation, this);
    copy.succ = this.succ.map((s) => new Set(s));
    copy.pred = this.pred.map((s) => new Set(s));
    return copy;
  }

  /** Adds a world and returns the arrows this creates. */
  addWorld(): [number, number][] {
    const w = this.succ.push(new Set()) - 1;
    this.pred.push(new Set());
    return this.reflexive ? this.add(w, w) : [];
  }

  /** Adds an arrow and everything that follows from it; returns the new arrows. */
  add(from: number, to: number): [number, number][] {
    const added: [number, number][] = [];
    const todo: [number, number][] = [[from, to]];
    while (todo.length > 0) {
      const [x, y] = todo.pop()!;
      if (this.succ[x].has(y)) continue;
      this.succ[x].add(y);
      this.pred[y].add(x);
      added.push([x, y]);
      if (this.symmetric) todo.push([y, x]);
      if (this.transitive) {
        for (const z of this.succ[y]) todo.push([x, z]);
        for (const z of this.pred[x]) todo.push([z, y]);
      }
      if (this.euclidean) {
        for (const z of this.succ[x]) todo.push([y, z], [z, y]);
      }
    }
    return added;
  }

  arrows(): [number, number][] {
    return this.succ.flatMap((s, x) => [...s].map((y): [number, number] => [x, y]));
  }
}
