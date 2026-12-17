/** Features 1–8 of docs/spec/features.md, each a set of queries to the engine. */
import type { Argument, Formula } from '../syntax/ast.ts';
import { print } from '../syntax/print.ts';
import { hasQuantifier, isModal, signature } from '../syntax/inspect.ts';
import { DOMAIN_NAMES, LOGIC_NAMES, LOGICS } from '../logics.ts';
import type { Domains, LogicName } from '../logics.ts';
import { holdsAt, inDomainClass, inFrameClass } from '../model/check.ts';
import { DEFAULT_LIMITS } from '../tableau/limits.ts';
import type { Model } from '../model/model.ts';
import type { Engine } from './engine.ts';
import type { Verdict } from './solve.ts';

export type Status = Verdict['status'];
export type Answer = 'yes' | 'no' | 'unknown';

/** 'valid' answers yes, 'invalid' no. */
const answer = (v: Verdict): Answer => (v.status === 'valid' ? 'yes' : v.status === 'invalid' ? 'no' : 'unknown');

/** Indices of the premises without repetitions, and the repetitions found. */
export function distinctPremises(premises: Formula[]): { kept: number[]; duplicates: [number, number][] } {
  const first = new Map<string, number>();
  const kept: number[] = [];
  const duplicates: [number, number][] = [];
  premises.forEach((p, i) => {
    const text = print(p);
    const earlier = first.get(text);
    if (earlier === undefined) {
      first.set(text, i);
      kept.push(i);
    } else duplicates.push([i, earlier]);
  });
  return { kept, duplicates };
}

export function validity(engine: Engine, { premises, conclusion }: Argument): Verdict {
  return engine.ask(premises, conclusion);
}

export type Satisfiability =
  | { satisfiable: 'yes'; model: Model }
  | { satisfiable: 'no' }
  | { satisfiable: 'unknown'; reason: string };

export function satisfiability(engine: Engine, premises: Formula[]): Satisfiability {
  const v = engine.ask(premises, null);
  if (v.status === 'valid') return { satisfiable: 'no' };
  if (v.status === 'invalid') return { satisfiable: 'yes', model: v.model };
  return { satisfiable: 'unknown', reason: v.reason };
}

export interface MinimalSets {
  /** Premise indices; `certain` if every smaller set has a countermodel. */
  sets: { premises: number[]; certain: boolean }[];
  /** False if some set might be missing. */
  complete: boolean;
}

export const MAX_SUBSET_PREMISES = 14;

export function minimalSets(
  engine: Engine, { premises, conclusion }: Argument, deadline = Infinity,
): MinimalSets {
  const { kept } = distinctPremises(premises);
  const n = kept.length;
  const full = engine.ask(kept.map((i) => premises[i]), conclusion);
  // Without the full set entailing the conclusion, no subset does.
  if (full.status === 'invalid') return { sets: [], complete: true };
  if (n > MAX_SUBSET_PREMISES) return { sets: [], complete: false };

  const within = (a: number, b: number) => (a & b) === a;
  const size = (mask: number) => mask.toString(2).replaceAll('0', '').length;
  const members = (mask: number) => kept.filter((_, i) => (mask >> i) & 1);
  const masks = Array.from({ length: 2 ** n }, (_, m) => m).sort((a, b) => size(a) - size(b) || a - b);
  const minimal: { mask: number; certain: boolean }[] = [];
  const refuted: number[] = []; // sets with a countermodel, as large as possible
  const unknown: number[] = [];

  /**
   * Enlarges a set with a countermodel as far as possible: all its subsets are
   * then refuted too, which spares their queries.
   */
  const grow = (mask: number, model: Model): number => {
    let larger = mask;
    for (let i = 0; i < n && Date.now() <= deadline; i++) {
      if ((larger >> i) & 1) continue;
      const worlds = engine.settings.global ? Array.from({ length: model.worlds }, (_, w) => w) : [0];
      if (worlds.every((w) => holdsAt(model, premises[kept[i]], w))) {
        larger |= 1 << i;
        continue;
      }
      const v = engine.ask(members(larger | (1 << i)).map((j) => premises[j]), conclusion);
      if (v.status === 'invalid') {
        larger |= 1 << i;
        model = v.model;
      }
    }
    return larger;
  };

  const { limits } = engine.settings;
  let hopeless: number[] | null = null;
  /** If a search finds nothing with all premises but one, it seldom does with fewer: those get little time. */
  const ask = (mask: number): Verdict => {
    if (hopeless?.some((h) => h !== mask && within(mask, h))) engine.settings.limits = { ...limits, ms: (limits?.ms ?? DEFAULT_LIMITS.ms) / 40 };
    const v = engine.ask(members(mask).map((i) => premises[i]), conclusion);
    engine.settings.limits = limits;
    if (v.status === 'unknown' && !hopeless) {
      hopeless = [];
      hopeless.push(...kept.map((_, i) => 2 ** n - 1 - (1 << i)).filter((m) => ask(m).status === 'unknown'));
    }
    return v;
  };

  for (const mask of masks) {
    if (minimal.some((m) => within(m.mask, mask))) continue;
    if (refuted.some((r) => within(mask, r))) continue;
    if (Date.now() > deadline) return { sets: minimal.map((m) => ({ premises: members(m.mask), certain: m.certain })), complete: false };
    const v = ask(mask);
    if (v.status === 'valid') {
      const certain = !unknown.some((u) => within(u, mask));
      minimal.push({ mask, certain });
    } else if (v.status === 'invalid') {
      refuted.push(grow(mask, v.model));
    } else unknown.push(mask);
  }
  const complete = unknown.every((u) => refuted.some((r) => within(u, r)) || minimal.some((m) => within(m.mask, u)));
  return { sets: minimal.map((m) => ({ premises: members(m.mask), certain: m.certain })), complete };
}

/** The named logics that contain each logic. */
export const STRONGER: Record<LogicName, LogicName[]> = {
  K: ['D', 'T', 'B', 'K4', 'S4', 'S5'],
  D: ['T', 'B', 'S4', 'S5'],
  T: ['B', 'S4', 'S5'],
  B: ['S5'],
  K4: ['S4', 'S5'],
  S4: ['S5'],
  S5: [],
};

export interface Setting { logic: LogicName; domains: Domains }

export interface MinimalLogic {
  /** Only the row for constant domains if there are no quantifiers. */
  status: Partial<Record<Domains, Record<LogicName, Status>>>;
  minima: Setting[];
  /** False if an unknown verdict leaves open that a weaker setting suffices. */
  certain: boolean;
}

/** With a symmetric relation, domains that grow also shrink. */
const symmetric = (l: LogicName) => l === 'B' || l === 'S5';

/** Is every model of b a model of a? Then what is valid in a is valid in b. */
const covers = (a: Setting, b: Setting): boolean =>
  (a.logic === b.logic || STRONGER[a.logic].includes(b.logic))
  && (a.domains === b.domains || a.domains === 'varying' || b.domains === 'constant'
    || (symmetric(b.logic) && a.domains !== 'constant' && b.domains !== 'varying'));

export function minimalLogic(engine: Engine, { premises, conclusion }: Argument): MinimalLogic | null {
  const formulas = [...premises, conclusion];
  if (!isModal(formulas)) return null;
  const named = signature(formulas).funcs.size > 0;
  /** Of settings that come to the same, the one to speak of. */
  const usual = ({ logic, domains }: Setting): Setting => (!symmetric(logic) || domains === 'constant' || domains === 'varying'
    ? { logic, domains } : { logic, domains: named ? 'growing' : 'constant' });
  const rows = formulas.some(hasQuantifier) ? DOMAIN_NAMES : DOMAIN_NAMES.slice(0, 1);
  const table = rows.flatMap((domains) => LOGIC_NAMES.map((logic) => ({ logic, domains })));
  const settings = table.filter((x) => usual(x).domains === x.domains);
  const known = new Map<Setting, Status>();
  // First the strongest: if the argument fails there, the countermodel refutes the others too. Then the weakest.
  const [first, last] = [(x: Setting) => x.logic === 'S5' && x.domains === 'constant', (x: Setting) => x.logic === 'K' && x.domains === rows.at(-1)];
  for (const x of [...settings.filter(first), ...settings.filter(last), ...settings]) {
    if (known.has(x)) continue;
    const v = engine.ask(premises, conclusion, LOGICS[x.logic], x.domains);
    known.set(x, v.status);
    for (const y of settings) {
      if (v.status === 'valid' && covers(x, y)) known.set(y, 'valid');
      if (v.status === 'invalid' && inFrameClass(v.model, LOGICS[y.logic]) && inDomainClass(v.model, y.domains)) known.set(y, 'invalid');
    }
  }
  const valid = settings.filter((x) => known.get(x) === 'valid');
  const minima = valid.filter((x) => !valid.some((y) => y !== x && covers(y, x)));
  const status: MinimalLogic['status'] = {};
  for (const x of table) {
    const { domains } = usual(x);
    (status[x.domains] ??= {} as Record<LogicName, Status>)[x.logic] = known.get(settings.find((y) => y.logic === x.logic && y.domains === domains)!)!;
  }
  return { status, minima, certain: settings.every((x) => known.get(x) !== 'unknown' || minima.some((m) => covers(m, x))) };
}

export interface PerPremise {
  premise: number;
  verdict: Verdict;
}

/** Feature 5: is the argument still valid without each premise? */
export function droppedPremises(engine: Engine, { premises, conclusion }: Argument): PerPremise[] {
  const { kept } = distinctPremises(premises);
  return kept.map((i) => ({
    premise: i,
    verdict: engine.ask(kept.filter((j) => j !== i).map((j) => premises[j]), conclusion),
  }));
}

/** Feature 6: 'valid' means the other premises already entail this one. */
export function independence(engine: Engine, premises: Formula[]): PerPremise[] {
  const { kept } = distinctPremises(premises);
  return kept.map((i) => ({
    premise: i,
    verdict: engine.ask(kept.filter((j) => j !== i).map((j) => premises[j]), premises[i]),
  }));
}

export interface ConclusionAlone {
  valid: Answer;
  contradictory: Answer;
}

export function conclusionAlone(engine: Engine, conclusion: Formula): ConclusionAlone {
  const valid = answer(engine.ask([], conclusion));
  return { valid, contradictory: valid === 'yes' ? 'no' : answer(engine.ask([], { k: 'not', a: conclusion })) };
}

export interface Comparison {
  first: Status;
  second: Status;
  /** Does the one conclusion entail the other? */
  conclusionForward: Answer;
  conclusionBackward: Answer;
  /** Do the one argument's premises entail all premises of the other? */
  premisesForward: Answer;
  premisesBackward: Answer;
}

function entailsAll(engine: Engine, premises: Formula[], others: Formula[]): Answer {
  const answers = others.map((q) => answer(engine.ask(premises, q)));
  if (answers.includes('no')) return 'no';
  return answers.includes('unknown') ? 'unknown' : 'yes';
}

export function compare(engine: Engine, a: Argument, b: Argument): Comparison {
  return {
    first: validity(engine, a).status,
    second: validity(engine, b).status,
    conclusionForward: answer(engine.ask([a.conclusion], b.conclusion)),
    conclusionBackward: answer(engine.ask([b.conclusion], a.conclusion)),
    premisesForward: entailsAll(engine, a.premises, b.premises),
    premisesBackward: entailsAll(engine, b.premises, a.premises),
  };
}
