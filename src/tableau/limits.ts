/** When a search gives up. */
export interface Limits {
  lines: number; // per branch
  totalLines: number;
  worlds: number;
  terms: number;
  ms: number;
}

export const DEFAULT_LIMITS: Limits = { lines: 3000, totalLines: 400000, worlds: 150, terms: 120, ms: 5000 };

/** The reason given when only more time could help. */
export const TIME_UP = 'time limit reached';
