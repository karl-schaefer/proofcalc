/**
 * Frame conditions beyond the modal cube, written out from their definitions for the
 * tests. Frames and evaluation come from the frozen oracles; nothing here is shared
 * with the prover or with src/model/check.ts.
 */
import type { FrameCondition } from '../src/logics.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { frameSatisfies } from './oracles/evaluate.ts';
import { allFrames, frameValidates } from './oracles/kripke.ts';
import type { Frame } from './oracles/kripke.ts';

/** Does a relation on worlds 0 … n−1 satisfy the condition? */
export function satisfies(n: number, access: [number, number][], condition: FrameCondition): boolean {
  const r = (a: number, b: number) => access.some(([x, y]) => x === a && y === b);
  const ws = Array.from({ length: n }, (_, i) => i);
  const forks = ws.flatMap((w) => ws.flatMap((u) => ws.filter((v) => r(w, u) && r(w, v)).map((v) => [u, v])));
  switch (condition) {
    case 'convergent': return forks.every(([u, v]) => ws.some((x) => r(u, x) && r(v, x)));
    case 'connected': return forks.every(([u, v]) => u === v || r(u, v) || r(v, u));
    case 'functional': return forks.every(([u, v]) => u === v);
    case 'dense': return ws.every((w) => ws.every((v) => !r(w, v) || ws.some((u) => r(w, u) && r(u, v))));
    default: return frameSatisfies(n, access, [condition]);
  }
}

export const inClass = (n: number, access: [number, number][], conditions: FrameCondition[]) =>
  conditions.every((c) => satisfies(n, access, c));

/** A frame with at most `most` worlds in the class on which the formula fails somewhere; null if there is none. */
export function failingFrame(f: Formula, conditions: FrameCondition[], most = 4): Frame | null {
  for (let n = 1; n <= most; n++) {
    for (const frame of allFrames(n)) {
      if (inClass(n, frame.access, conditions) && !frameValidates(frame, f)) return frame;
    }
  }
  return null;
}
