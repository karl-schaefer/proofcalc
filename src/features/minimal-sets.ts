/** Feature 3: the smallest sets of premises from which the conclusion still follows. */
import type { Argument } from '../syntax/ast.ts';
import { holdsAt } from '../model/check.ts';
import type { Model } from '../model/model.ts';
import { distinctPremises } from './analysis.ts';
import type { Engine } from './engine.ts';
import type { Verdict } from './solve.ts';

export interface MinimalSets {
  /** Premise indices; `certain` if every smaller set has a countermodel. */
  sets: { premises: number[]; certain: boolean }[];
  /** False if some set might be missing. */
  complete: boolean;
}

/** With more premises there are too many sets to go through. */
const MAX_PREMISES = 14;

/** The share of the time for sets of which little is to be expected. */
const HOPELESS = 1 / 40;

/** Sets of premises are bit masks here: bit i stands for the i-th distinct premise. */
const within = (a: number, b: number) => (a & b) === a;
const size = (mask: number) => mask.toString(2).replaceAll('0', '').length;

/**
 * First each premise is left out by itself. If the argument then has a countermodel, every
 * sufficient set contains that premise; only the sets with all of these are gone through,
 * the small ones first.
 */
export function minimalSets(engine: Engine, { premises, conclusion }: Argument, deadline = Infinity): MinimalSets {
  const { kept } = distinctPremises(premises);
  const n = kept.length;
  const all = 2 ** n - 1;
  const members = (mask: number) => kept.filter((_, i) => (mask >> i) & 1);
  const ask = (mask: number, share = 1): Verdict => engine.ask(members(mask).map((i) => premises[i]), conclusion, { share });

  if (ask(all).status === 'invalid') return { sets: [], complete: true };
  if (n > MAX_PREMISES) return { sets: [], complete: false };

  const minimal: { mask: number; certain: boolean }[] = [];
  const refuted: number[] = []; // sets with a countermodel, as large as possible
  const unknown: number[] = [];
  const result = (complete: boolean): MinimalSets =>
    ({ sets: minimal.map(({ mask, certain }) => ({ premises: members(mask), certain })), complete });

  let needed = 0;
  const hopeless: number[] = []; // where the search found nothing, it seldom does with fewer premises
  for (let i = 0; i < n; i++) {
    if (Date.now() > deadline) return result(false);
    const { status } = ask(all - (1 << i));
    if (status === 'invalid') needed |= 1 << i;
    if (status === 'unknown') hopeless.push(all - (1 << i));
  }

  /** Adds premises that are true in the model, or with which there is another one: that refutes more sets at once. */
  const grow = (mask: number, model: Model): number => {
    const worlds = () => (engine.settings.global ? Array.from({ length: model.worlds }, (_, w) => w) : [0]);
    for (let i = 0; i < n && Date.now() <= deadline; i++) {
      const larger = mask | (1 << i);
      if (larger === mask) continue;
      if (!worlds().every((w) => holdsAt(model, premises[kept[i]], w, engine.settings.serious && (engine.settings.domains ?? 'constant') !== 'constant'))) {
        const v = ask(larger);
        if (v.status !== 'invalid') continue;
        ({ model } = v);
      }
      mask = larger;
    }
    return mask;
  };

  const masks = Array.from({ length: all + 1 }, (_, mask) => mask).filter((mask) => within(needed, mask));
  for (const mask of masks.sort((a, b) => size(a) - size(b) || a - b)) {
    if (minimal.some((m) => within(m.mask, mask)) || refuted.some((r) => within(mask, r))) continue;
    if (Date.now() > deadline) return result(false);
    const v = ask(mask, hopeless.some((h) => h !== mask && within(mask, h)) ? HOPELESS : 1);
    if (v.status === 'valid') minimal.push({ mask, certain: !unknown.some((u) => within(u, mask)) });
    else if (v.status === 'invalid') refuted.push(grow(mask, v.model));
    else unknown.push(mask);
  }
  return result(unknown.every((u) => refuted.some((r) => within(u, r)) || minimal.some((m) => within(m.mask, u))));
}
