/** Direct model checking of first-order modal formulas in a finite model. */
import type { Formula, Term } from '../../src/syntax/ast.ts';
import type { Condition } from '../../src/logics.ts';
import type { Model } from '../../src/model/model.ts';

export type Env = Record<string, number>;

export function termValue(t: Term, m: Model, env: Env): number {
  if (t.k === 'var') return env[t.name];
  const args = t.args.map((a) => termValue(a, m, env));
  const row = (m.funcs[t.name] ?? []).find((r) => args.every((x, i) => r[i] === x));
  return row ? row[args.length] : 0;
}

export function holds(f: Formula, m: Model, w: number, env: Env = {}): boolean {
  switch (f.k) {
    case 'atom': {
      const tuple = [w, ...f.args.map((a) => termValue(a, m, env))];
      return (m.preds[f.name] ?? []).some((r) => r.length === tuple.length && r.every((x, i) => x === tuple[i]));
    }
    case 'eq': return termValue(f.left, m, env) === termValue(f.right, m, env);
    case 'top': return true;
    case 'bot': return false;
    case 'not': return !holds(f.a, m, w, env);
    case 'and': return holds(f.a, m, w, env) && holds(f.b, m, w, env);
    case 'or': return holds(f.a, m, w, env) || holds(f.b, m, w, env);
    case 'imp': return !holds(f.a, m, w, env) || holds(f.b, m, w, env);
    case 'iff': return holds(f.a, m, w, env) === holds(f.b, m, w, env);
    case 'box': return m.access.every(([a, b]) => a !== w || holds(f.a, m, b, env));
    case 'dia': return m.access.some(([a, b]) => a === w && holds(f.a, m, b, env));
    case 'all':
    case 'ex': {
      const values = Array.from({ length: m.domain }, (_, d) => d);
      const test = (d: number) => holds(f.a, m, w, { ...env, [f.v]: d });
      return f.k === 'all' ? values.every(test) : values.some(test);
    }
  }
}

export function frameSatisfies(worlds: number, access: [number, number][], conditions: Condition[]): boolean {
  const r = Array.from({ length: worlds }, () => new Array<boolean>(worlds).fill(false));
  for (const [a, b] of access) r[a][b] = true;
  const ws = Array.from({ length: worlds }, (_, i) => i);
  return conditions.every((c) => {
    switch (c) {
      case 'reflexive': return ws.every((a) => r[a][a]);
      case 'serial': return ws.every((a) => ws.some((b) => r[a][b]));
      case 'symmetric': return ws.every((a) => ws.every((b) => !r[a][b] || r[b][a]));
      case 'transitive': return ws.every((a) => ws.every((b) => ws.every((d) => !(r[a][b] && r[b][d]) || r[a][d])));
      case 'euclidean': return ws.every((a) => ws.every((b) => ws.every((d) => !(r[a][b] && r[a][d]) || r[b][d])));
    }
  });
}

/** True if the model is in the frame class and refutes the argument at world 0 (globally: somewhere). */
export function refutes(
  m: Model, premises: Formula[], conclusion: Formula, conditions: Condition[], global = false,
): boolean {
  if (m.worlds < 1 || m.domain < 1 || !frameSatisfies(m.worlds, m.access, conditions)) return false;
  const inRange = (xs: number[], n: number) => xs.every((x) => Number.isInteger(x) && x >= 0 && x < n);
  if (!m.access.every((pair) => inRange(pair, m.worlds))) return false;
  if (!Object.values(m.funcs).every((rows) => rows.every((r) => inRange(r, m.domain)))) return false;
  const worlds = global ? Array.from({ length: m.worlds }, (_, i) => i) : [0];
  return premises.every((p) => worlds.every((w) => holds(p, m, w))) && !holds(conclusion, m, 0);
}
