/** A Kripke model with a constant domain {0, …, domain-1}. World 0 is designated. */
export interface Model {
  worlds: number;
  access: [number, number][];
  domain: number;
  /** Predicate extensions as tuples [world, ...elements]. */
  preds: Record<string, number[][]>;
  /** Function tables as tuples [...arguments, value]; missing entries are 0. */
  funcs: Record<string, number[][]>;
}
