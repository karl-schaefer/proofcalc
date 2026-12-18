/** Features 1–8 of docs/spec/features.md, each a set of queries to the engine. */
import type { Argument, Formula } from '../syntax/ast.ts';
import { print } from '../syntax/print.ts';
import { hasQuantifier, isModal, signature } from '../syntax/inspect.ts';
import { DOMAIN_NAMES, LOGIC_NAMES, LOGICS } from '../logics.ts';
import type { Domains, LogicName } from '../logics.ts';
import { inDomainClass, inFrameClass } from '../model/check.ts';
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
    const v = engine.ask(premises, conclusion, { conditions: LOGICS[x.logic], domains: x.domains });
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

/** The premises but one; the order does not matter to the engine. */
const others = (premises: Formula[], kept: number[], i: number) => kept.filter((j) => j !== i).map((j) => premises[j]);

/** Feature 5: is the argument still valid without each premise? */
export function droppedPremises(engine: Engine, { premises, conclusion }: Argument): PerPremise[] {
  const { kept } = distinctPremises(premises);
  return kept.map((i) => ({ premise: i, verdict: engine.ask(others(premises, kept, i), conclusion) }));
}

/** Feature 6: 'valid' means the other premises already entail this one. */
export function independence(engine: Engine, premises: Formula[]): PerPremise[] {
  const { kept } = distinctPremises(premises);
  return kept.map((i) => ({ premise: i, verdict: engine.ask(others(premises, kept, i), premises[i]) }));
}

export interface ConclusionAlone {
  valid: Answer;
  contradictory: Answer;
  /** A model in which the conclusion is true, unless it is contradictory. */
  satisfier?: Model;
  /** A model in which it is false, unless it is valid. */
  falsifier?: Model;
}

export function conclusionAlone(engine: Engine, conclusion: Formula): ConclusionAlone {
  const valid = engine.ask([], conclusion);
  const negation = engine.ask([], { k: 'not', a: conclusion });
  return {
    valid: answer(valid), contradictory: answer(negation),
    satisfier: negation.status === 'invalid' ? negation.model : undefined,
    falsifier: valid.status === 'invalid' ? valid.model : undefined,
  };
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
