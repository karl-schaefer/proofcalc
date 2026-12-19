/**
 * The countermodel checker: the last word before anything is called invalid. It
 * shares no code with the prover.
 */
import { EXISTS } from '../syntax/ast.ts';
import type { Formula, Term } from '../syntax/ast.ts';
import type { FrameCondition, Domains } from '../logics.ts';
import type { Model } from './model.ts';

/** A model prepared for repeated evaluation. */
function evaluator(m: Model, serious = false): (f: Formula, w: number) => boolean {
  const extensions = new Map(Object.entries(m.preds).map(([name, rows]) => [name, new Set(rows.map((r) => r.join()))]));
  const tables = new Map(Object.entries(m.funcs).map(([name, rows]) =>
    [name, new Map(rows.map((r) => [r.slice(0, -1).join(), r[r.length - 1]]))]));
  const successors = Array.from({ length: m.worlds }, (_, w) => m.access.filter(([a]) => a === w).map(([, b]) => b));
  const domain = Array.from({ length: m.domain }, (_, d) => d);
  const here = (w: number) => m.exists?.[w] ?? domain;
  const env = new Map<string, number>();

  const value = (t: Term): number =>
    t.k === 'var' ? env.get(t.name)! : tables.get(t.name)?.get(t.args.map(value).join()) ?? 0;

  const holds = (f: Formula, w: number): boolean => {
    switch (f.k) {
      case 'atom':
        if (f.name === EXISTS) return here(w).includes(value(f.args[0]));
        return extensions.get(f.name)?.has([w, ...f.args.map(value)].join()) ?? false;
      // Serious actualism: s = t is true at a world only if s and t exist there.
      case 'eq': return value(f.left) === value(f.right) && (!serious || [f.left, f.right].every((t) => here(w).includes(value(t))));
      case 'top': return true;
      case 'bot': return false;
      case 'not': return !holds(f.a, w);
      case 'and': return holds(f.a, w) && holds(f.b, w);
      case 'or': return holds(f.a, w) || holds(f.b, w);
      case 'imp': return !holds(f.a, w) || holds(f.b, w);
      case 'iff': return holds(f.a, w) === holds(f.b, w);
      case 'box': case 'dia':
        if (f.actual) return holds(f.a, 0); // world 0 is the actual world
        return f.k === 'box' ? successors[w].every((v) => holds(f.a, v)) : successors[w].some((v) => holds(f.a, v));
      case 'all':
      case 'ex': {
        const outer = env.get(f.v);
        const at = (d: number) => {
          env.set(f.v, d);
          return holds(f.a, w);
        };
        const result = f.k === 'all' ? here(w).every(at) : here(w).some(at);
        if (outer !== undefined) env.set(f.v, outer);
        return result;
      }
    }
  };
  return holds;
}

export function holdsAt(m: Model, f: Formula, world = 0, serious = false): boolean {
  return evaluator(m, serious)(f, world);
}

export function inFrameClass(m: Model, conditions: FrameCondition[]): boolean {
  const arrows = new Set(m.access.map(([a, b]) => `${a},${b}`));
  const r = (a: number, b: number) => arrows.has(`${a},${b}`);
  const worlds = Array.from({ length: m.worlds }, (_, i) => i);
  if (!m.access.every(([a, b]) => worlds.includes(a) && worlds.includes(b))) return false;
  return conditions.every((condition) => {
    switch (condition) {
      case 'reflexive': return worlds.every((w) => r(w, w));
      case 'serial': return worlds.every((w) => m.access.some(([a]) => a === w));
      case 'symmetric': return m.access.every(([a, b]) => r(b, a));
      case 'transitive': return m.access.every(([a, b]) => worlds.every((c) => !r(b, c) || r(a, c)));
      case 'euclidean': return m.access.every(([a, b]) => worlds.every((c) => !r(a, c) || r(b, c)));
      case 'convergent': return m.access.every(([a, b]) => worlds.every((c) => !r(a, c) || worlds.some((d) => r(b, d) && r(c, d))));
      case 'connected': return m.access.every(([a, b]) => worlds.every((c) => !r(a, c) || b === c || r(b, c) || r(c, b)));
      case 'functional': return m.access.every(([a, b]) => worlds.every((c) => !r(a, c) || b === c));
      case 'dense': return m.access.every(([a, b]) => worlds.some((c) => r(a, c) && r(c, b)));
    }
  });
}

/** With `empty`, a world may have nothing that exists at it (Kripke's semantics allows that). */
export function inDomainClass(m: Model, domains: Domains, empty = false): boolean {
  if (!m.exists) return true;
  const sets = m.exists.map((here) => new Set(here));
  if (sets.length !== m.worlds || !sets.every((s) => (empty || s.size > 0) && [...s].every((d) => d >= 0 && d < m.domain))) return false;
  const within = (a: number, b: number) => m.exists![a].every((d) => sets[b].has(d));
  switch (domains) {
    case 'constant': return sets.every((s) => s.size === m.domain);
    case 'growing': return m.access.every(([a, b]) => within(a, b));
    case 'shrinking': return m.access.every(([a, b]) => within(b, a));
    case 'varying': return true;
  }
}

/** Serious actualism: at a world, predicates are true only of what exists there (identity is evaluated so). */
export function isSerious(m: Model): boolean {
  if (!m.exists) return true;
  return Object.entries(m.preds).every(([name, rows]) => name === EXISTS || rows.every(([w, ...args]) => args.every((d) => m.exists![w]?.includes(d))));
}

export interface Query {
  premises: Formula[];
  /** null asks for a model of the premises only. */
  conclusion: Formula | null;
  conditions: FrameCondition[];
  global: boolean;
  /** 'constant' if missing. */
  domains?: Domains;
  /** Taken for granted besides the premises, and not counted among them. */
  assume?: Formula[];
  /** Without constant domains: a world's domain may be empty. */
  empty?: boolean;
  /** Without constant domains: predicates and identity are true only of what exists (serious actualism). */
  serious?: boolean;
}

/** Is the model in the frame class, with the premises true and the conclusion false? */
export function isCountermodel(m: Model, { premises: stated, conclusion, conditions, global, domains = 'constant', assume = [], empty, serious }: Query): boolean {
  const premises = [...assume, ...stated];
  if (m.worlds < 1 || m.domain < 1 || !inFrameClass(m, conditions) || !inDomainClass(m, domains, empty)) return false;
  if (serious && !isSerious(m)) return false;
  if (!Object.values(m.funcs).every((rows) => rows.every((r) => r.every((x) => x >= 0 && x < m.domain)))) return false;
  const holds = evaluator(m, serious && domains !== 'constant');
  const worlds = global ? Array.from({ length: m.worlds }, (_, i) => i) : [0];
  return premises.every((p) => worlds.every((w) => holds(p, w))) && (conclusion === null || !holds(conclusion, 0));
}
