/** Reads a model off an open, complete branch. */
import type { FrameCondition } from '../logics.ts';
import { EXISTS } from '../syntax/ast.ts';
import type { Branch } from '../tableau/types.ts';
import { Relation } from '../tableau/frame.ts';
import type { Model } from './model.ts';

/** With `empty`, a world where nothing is said to exist keeps an empty domain. */
export function extractModel(branch: Branch, conditions: FrameCondition[], empty = false): Model {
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
    if (world !== undefined && name !== EXISTS) (preds[name] ??= []).push([world, ...args]); // E! is read off the domains
  }
  const funcs: Model['funcs'] = {};
  const seen = new Set<string>();
  for (const { name, args, cls } of branch.terms) {
    const key = `${name} ${args.join()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    (funcs[name] ??= []).push([...args, cls]);
  }
  // Where nothing is said to exist, something exists that no name denotes: then E!t may be false of every t.
  const vacant = !empty && kept.some((w) => branch.worlds[w].here?.length === 0);
  const fresh = branch.classes;
  const domain = Math.max(1, branch.classes + (vacant && fresh > 0 ? 1 : 0));
  const model: Model = { worlds: kept.length, access: relation.arrows(), domain, preds, funcs };
  const exists = kept.map((w) => branch.worlds[w].here).map((here) => (here && here.length === 0 && !empty ? [fresh > 0 ? fresh : 0] : here));
  if (exists.every((here) => here !== undefined) && exists.some((here) => here.length < domain)) model.exists = exists;
  return model;
}
