/** Features 1–8 of docs/spec/features.md, each a set of queries to the engine. */
import type { Argument, Formula } from '../syntax/ast.ts';
import { print } from '../syntax/print.ts';
import { isModal } from '../syntax/inspect.ts';
import { LOGICS } from '../logics.ts';
import type { LogicName } from '../logics.ts';
import { holdsAt, inFrameClass } from '../model/check.ts';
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

  for (const mask of masks) {
    if (minimal.some((m) => within(m.mask, mask))) continue;
    if (refuted.some((r) => within(mask, r))) continue;
    if (Date.now() > deadline) return { sets: minimal.map((m) => ({ premises: members(m.mask), certain: m.certain })), complete: false };
    const v = engine.ask(members(mask).map((i) => premises[i]), conclusion);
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

export interface MinimalLogic {
  status: Record<LogicName, Status>;
  minima: LogicName[];
  /** False if an unknown verdict leaves open that a weaker logic suffices. */
  certain: boolean;
}

export function minimalLogic(engine: Engine, { premises, conclusion }: Argument): MinimalLogic | null {
  if (!isModal([...premises, conclusion])) return null;
  const names = Object.keys(LOGICS) as LogicName[];
  const status: Partial<Record<LogicName, Status>> = {};
  // S5 first: if it fails there, its countermodel refutes every weaker logic.
  for (const logic of ['S5', ...names.filter((l) => l !== 'S5')] as LogicName[]) {
    if (status[logic]) continue;
    const v = engine.ask(premises, conclusion, LOGICS[logic]);
    status[logic] = v.status;
    if (v.status === 'valid') for (const l of STRONGER[logic]) status[l] = 'valid';
    if (v.status === 'invalid') {
      for (const l of names) if (inFrameClass(v.model, LOGICS[l])) status[l] = 'invalid';
    }
  }
  const all = status as Record<LogicName, Status>;
  const weaker = (l: LogicName) => names.filter((w) => STRONGER[w].includes(l));
  const minima = names.filter((l) => all[l] === 'valid' && weaker(l).every((w) => all[w] !== 'valid'));
  const certain = names.every((l) => all[l] !== 'unknown' || minima.some((m) => STRONGER[m].includes(l)));
  return { status: all, minima, certain };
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
