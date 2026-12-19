/** A Kripke model with the individuals {0, …, domain-1}. World 0 is designated. */
export interface Model {
  worlds: number;
  access: [number, number][];
  domain: number;
  /** The individuals that exist at each world; all of them if missing. */
  exists?: number[][];
  /** Predicate extensions as tuples [world, ...elements]. */
  preds: Record<string, number[][]>;
  /** In LP: the tuples [world, ...elements] at which a predicate is false (it may also be true there). */
  anti?: Record<string, number[][]>;
  /** In Ł3, B3 and PWK: the name of the value of what is neither true nor false (½, meaningless). */
  third?: string;
  /** A Kripke model of intuitionistic logic: what holds at a state holds at every later one. Access
   *  then lists the covering pairs, and the order ≤ is their reflexive and transitive closure. */
  persistent?: boolean;
  /** Intuitionistic modal logic: access is the modal relation, and these are the covering pairs of ≤. */
  order?: [number, number][];
  /** Function tables as tuples [...arguments, value]; missing entries are 0. */
  funcs: Record<string, number[][]>;
}

/** 0, 1, …, n − 1. */
export const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** Every tuple of `arity` individuals from {0, …, n − 1}. */
export const tuples = (arity: number, n: number): number[][] =>
  (arity === 0 ? [[]] : tuples(arity - 1, n).flatMap((t) => range(n).map((d) => [...t, d])));
