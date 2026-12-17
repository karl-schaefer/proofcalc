/** Answers queries under one consequence mode and remembers them. */
import type { Formula } from '../syntax/ast.ts';
import { print } from '../syntax/print.ts';
import type { Condition, Domains } from '../logics.ts';
import type { Query } from '../model/check.ts';
import type { Limits } from '../tableau/limits.ts';
import { solve } from './solve.ts';
import type { Verdict } from './solve.ts';

export interface Settings {
  conditions: Condition[];
  global: boolean;
  domains?: Domains;
  limits?: Partial<Limits>;
  /** Replaceable for tests. */
  solver?: (query: Query, limits: Partial<Limits>) => Verdict;
}

export class Engine {
  settings: Settings;
  cache = new Map<string, Verdict>();
  /** Number of queries that were not answered from the cache. */
  solved = 0;

  constructor(settings: Settings) {
    this.settings = settings;
  }

  ask(premises: Formula[], conclusion: Formula | null, conditions = this.settings.conditions, domains = this.settings.domains ?? 'constant'): Verdict {
    const { global, limits = {}, solver = solve } = this.settings;
    const key = this.#key(premises, conclusion, conditions, domains);
    let verdict = this.cache.get(key);
    if (!verdict) {
      this.solved++;
      verdict = solver({ premises, conclusion, conditions, global, domains }, limits);
      this.cache.set(key, verdict);
    }
    return verdict;
  }

  /** Takes over a verdict found elsewhere under the same settings. */
  remember(premises: Formula[], conclusion: Formula | null, verdict: Verdict): void {
    this.cache.set(this.#key(premises, conclusion, this.settings.conditions, this.settings.domains ?? 'constant'), verdict);
  }

  #key(premises: Formula[], conclusion: Formula | null, conditions: Condition[], domains: Domains): string {
    const set = [...new Set(premises.map((p) => print(p)))].sort();
    return JSON.stringify([set, conclusion && print(conclusion), conditions.join(), domains]);
  }
}
