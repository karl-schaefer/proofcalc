/**
 * Backtracking. Every line knows the branch points it depends on, so a contradiction leads
 * back to the latest branch point it needs; alternatives in between are skipped.
 */
import type { Lines } from './lines.ts';
import type { State } from './state.ts';
import type { Deps, TraceLine, TraceNode } from './types.ts';

/** A branch point that still has alternatives to try. */
interface Point {
  origin: number; // the formula that branched (see Store.origin), or -1
  node: TraceNode | null;
  child: TraceNode | null; // the alternative being worked on
  conflict: Deps; // what the contradictions of the closed alternatives depend on
  remaining: State[];
  mark: number; // the number of lines above
}

export class Points {
  #points: Point[] = []; // by level; there is none at level 0
  #lines: Lines;
  #learn: (origin: number, needed: boolean) => void;

  /** `learn` is told of each branching whether it was needed to close its branches. */
  constructor(lines: Lines, learn: (origin: number, needed: boolean) => void) {
    this.#lines = lines;
    this.#learn = learn;
  }

  /** Registers the branch point above the alternatives; `dep` is why it is there. */
  add(dep: Deps, states: State[], parent: TraceNode | null, origin = -1): void {
    if (states.length < 2) return;
    this.#points[states[0].level] = {
      origin, node: parent, child: states[0].node, conflict: dep, remaining: states.slice(1).reverse(), mark: this.#lines.length,
    };
  }

  /** The next branch that the conflict does not refute as well, or null if the tableau is closed. */
  backjump(conflict: Deps): State | null {
    for (;;) {
      const level = conflict === 0n ? 0 : conflict.toString(2).length - 1;
      while (this.#points.length > level + 1) {
        const { origin, node, child } = this.#points.pop()!;
        this.#learn(origin, false);
        if (node) unsplit(node, child!, 1n << BigInt(this.#points.length));
      }
      if (level === 0) return null;
      const point = this.#points[level];
      point.conflict |= conflict & ~(1n << BigInt(level));
      const next = point.remaining.pop();
      if (next) {
        point.child = next.node;
        this.#lines.shorten(point.mark);
        return next;
      }
      this.#learn(point.origin, true);
      conflict = point.conflict;
      this.#points.length = level;
    }
  }
}

/** Takes a branching out of the trace: the child closed without the lines it was given there. */
function unsplit(node: TraceNode, child: TraceNode, bit: Deps): void {
  const keep = (l: TraceLine) => (l.dep! & bit) === 0n;
  const clean = (n: TraceNode): void => {
    n.lines = n.lines.filter(keep);
    n.children.forEach(clean);
  };
  clean(child);
  node.lines.push(...child.lines);
  node.children = child.children;
  node.status = child.status;
}
