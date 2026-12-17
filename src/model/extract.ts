/** Reads a model off an open, complete branch. */
import type { Condition } from '../logics.ts';
import type { Branch } from '../tableau/prover.ts';
import { Relation } from '../tableau/frame.ts';
import type { Model } from './model.ts';

export function extractModel(branch: Branch, conditions: Condition[]): Model {
  const kept = branch.worlds.flatMap((w, i) => (w.blockedBy === null ? [i] : []));
  const index = new Map(kept.map((w, i) => [w, i]));
  const redirect = (w: number): number | undefined => {
    const blocker = branch.worlds[w].blockedBy;
    return index.get(typeof blocker === 'number' ? blocker : w);
  };

  const relation = new Relation(conditions);
  for (let i = 0; i < kept.length; i++) relation.addWorld();
  for (const [a, b] of branch.access) {
    const from = index.get(a);
    const to = redirect(b);
    if (from !== undefined && to !== undefined) relation.add(from, to);
  }
  if (conditions.includes('serial')) {
    // Only worlds without necessities can be dead ends, so a loop changes nothing.
    for (let w = 0; w < kept.length; w++) if (relation.succ[w].size === 0) relation.add(w, w);
  }

  const preds: Model['preds'] = {};
  for (const { name, tuple: [w, ...args] } of branch.atoms) {
    const world = index.get(w);
    if (world !== undefined) (preds[name] ??= []).push([world, ...args]);
  }
  const funcs: Model['funcs'] = {};
  const seen = new Set<string>();
  for (const { name, args, cls } of branch.terms) {
    const key = `${name} ${args.join()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    (funcs[name] ??= []).push([...args, cls]);
  }
  const domain = Math.max(1, branch.classes);
  const model: Model = { worlds: kept.length, access: relation.arrows(), domain, preds, funcs };
  // Where nothing is said to exist, nothing is said about everything either.
  const exists = kept.map((w) => branch.worlds[w].here).map((here) => (here && here.length === 0 ? [0] : here));
  if (exists.every((here) => here !== undefined) && exists.some((here) => here.length < domain)) model.exists = exists;
  return model;
}
