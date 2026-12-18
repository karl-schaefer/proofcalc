/** Answers the queries of an analysis and remembers them, since its questions overlap. */
import type { Formula } from '../syntax/ast.ts';
import { print } from '../syntax/print.ts';
import type { FrameCondition, Domains } from '../logics.ts';
import type { Query } from '../model/check.ts';
import { DEFAULT_LIMITS } from '../tableau/types.ts';
import type { Limits } from '../tableau/types.ts';
import { solve } from './solve.ts';
import type { Verdict } from './solve.ts';

export interface Settings {
  conditions: FrameCondition[];
  global: boolean;
  domains?: Domains;
  empty?: boolean;
  serious?: boolean;
  /** Taken for granted in every query. */
  assume?: Formula[];
  /** For each query. */
  limits?: Partial<Limits>;
  /** Replaceable for tests. */
  solver?: (query: Query, limits: Partial<Limits>) => Verdict;
}

/** What one query does differently; `share` is the part of the usual time it gets. */
interface Exception { conditions?: FrameCondition[]; domains?: Domains; share?: number }

export class Engine {
  settings: Settings;
  /** Number of queries that were not answered from memory. */
  solved = 0;
  #known = new Map<string, Verdict>();

  constructor(settings: Settings) {
    this.settings = settings;
  }

  ask(premises: Formula[], conclusion: Formula | null, { share = 1, ...other }: Exception = {}): Verdict {
    const { limits, solver = solve, ...usual } = this.settings;
    const query: Query = { premises, conclusion, ...usual, ...other };
    const key = keyOf(query);
    let verdict = this.#known.get(key);
    if (!verdict) {
      this.solved++;
      verdict = solver(query, { ...limits, ms: (limits?.ms ?? DEFAULT_LIMITS.ms) * share });
      this.#known.set(key, verdict);
    }
    return verdict;
  }

  /** Takes over a verdict found elsewhere under the same settings. */
  remember(premises: Formula[], conclusion: Formula | null, verdict: Verdict): void {
    const { conditions, global, domains, empty, serious } = this.settings;
    this.#known.set(keyOf({ premises, conclusion, conditions, global, domains, empty, serious }), verdict);
  }
}

/** The order of the premises and repetitions make no difference. */
function keyOf({ premises, conclusion, conditions, domains = 'constant', empty = false, serious = false }: Query): string {
  return JSON.stringify([[...new Set(premises.map((p) => print(p)))].sort(), conclusion && print(conclusion), conditions, domains, empty, serious]);
}
