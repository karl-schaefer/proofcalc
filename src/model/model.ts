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
  /** Function tables as tuples [...arguments, value]; missing entries are 0. */
  funcs: Record<string, number[][]>;
}
