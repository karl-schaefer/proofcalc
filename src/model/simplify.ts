/** Greedy shrinking; every step is kept only if the checker still accepts it. */
import type { Model } from './model.ts';
import { isCountermodel } from './check.ts';
import type { Query } from './check.ts';

/** Keeps the listed worlds, in order; the first must be world 0. */
function restrictWorlds(m: Model, keep: number[]): Model {
  const index = new Map(keep.map((w, i) => [w, i]));
  return {
    ...m,
    worlds: keep.length,
    exists: m.exists && keep.map((w) => m.exists![w]),
    access: m.access.filter(([a, b]) => index.has(a) && index.has(b)).map(([a, b]) => [index.get(a)!, index.get(b)!]),
    preds: Object.fromEntries(Object.entries(m.preds).map(([name, rows]) =>
      [name, rows.filter((r) => index.has(r[0])).map(([w, ...rest]) => [index.get(w)!, ...rest])])),
  };
}

function removeElement(m: Model, gone: number): Model {
  const down = (d: number) => (d > gone ? d - 1 : d);
  return {
    ...m,
    domain: m.domain - 1,
    exists: m.exists?.map((here) => here.filter((d) => d !== gone).map(down)),
    preds: Object.fromEntries(Object.entries(m.preds).map(([name, rows]) =>
      [name, rows.filter((r) => !r.slice(1).includes(gone)).map(([w, ...rest]) => [w, ...rest.map(down)])])),
    funcs: Object.fromEntries(Object.entries(m.funcs).map(([name, rows]) =>
      [name, rows.filter((r) => !r.slice(0, -1).includes(gone)).map((r) => r.map((d) => (d === gone ? 0 : down(d))))])),
  };
}

function reachable(m: Model): number[] {
  const seen = [0];
  for (let i = 0; i < seen.length; i++) {
    for (const [a, b] of m.access) if (a === seen[i] && !seen.includes(b)) seen.push(b);
  }
  return seen;
}

export function simplify(model: Model, query: Query, deadline = Date.now() + 1000): Model {
  let best = model;
  const attempt = (candidate: Model): boolean => {
    if (Date.now() > deadline || !isCountermodel(candidate, query)) return false;
    best = candidate;
    return true;
  };
  attempt(restrictWorlds(best, reachable(best)));
  for (let w = best.worlds - 1; w > 0; w--) {
    if (w >= best.worlds) continue;
    const rest = Array.from({ length: best.worlds }, (_, i) => i).filter((v) => v !== w);
    attempt(restrictWorlds(best, rest));
  }
  attempt(restrictWorlds(best, reachable(best)));
  for (let d = best.domain - 1; d >= 0 && best.domain > 1; d--) attempt(removeElement(best, d));
  for (const [a, b] of [...best.access]) {
    attempt({ ...best, access: best.access.filter(([x, y]) => x !== a || y !== b) });
  }
  attempt(restrictWorlds(best, reachable(best)));
  for (const name of Object.keys(best.preds)) {
    for (const row of [...best.preds[name]]) {
      attempt({ ...best, preds: { ...best.preds, [name]: best.preds[name].filter((r) => r !== row) } });
    }
  }
  return best;
}
