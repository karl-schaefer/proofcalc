/** The semantics of K3, LP and FDE: truth and falsity side by side, for checking the calculator's reduction. */
import type { Formula, Term } from '../src/syntax/ast.ts';
import type { Model } from '../src/model/model.ts';

type Pair = { t: boolean; f: boolean };

/** Truth and falsity of a formula at a world of an LP model. */
export function lp(f: Formula, m: Model, w: number, env: Record<string, number> = {}): Pair {
  const term = (t: Term): number => {
    if (t.k === 'var') return env[t.name];
    const args = t.args.map(term);
    return m.funcs[t.name]?.find((r) => args.every((x, i) => r[i] === x))?.[args.length] ?? 0;
  };
  const here = (w: number) => m.exists?.[w] ?? Array.from({ length: m.domain }, (_, d) => d);
  const seen = m.access.filter(([a]) => a === w).map(([, b]) => b);
  switch (f.k) {
    case 'atom': {
      const row = [w, ...f.args.map(term)].join();
      if (f.name === 'E!') { const t = here(w).includes(term(f.args[0])); return { t, f: !t }; }
      return { t: (m.preds[f.name] ?? []).some((r) => r.join() === row), f: (m.anti?.[f.name] ?? []).some((r) => r.join() === row) };
    }
    case 'eq': { const t = term(f.left) === term(f.right); return { t, f: !t }; }
    case 'top': return { t: true, f: false };
    case 'bot': return { t: false, f: true };
    case 'not': { const a = lp(f.a, m, w, env); return { t: a.f, f: a.t }; }
    case 'and': { const [a, b] = [lp(f.a, m, w, env), lp(f.b, m, w, env)]; return { t: a.t && b.t, f: a.f || b.f }; }
    case 'or': {
      // ∘A: A is classical, exactly one of true and false; ∘A itself is classical.
      if (f.consistent) { const a = lp(f.a, m, w, env); return { t: a.t !== a.f, f: a.t === a.f }; }
      const [a, b] = [lp(f.a, m, w, env), lp(f.b, m, w, env)]; return { t: a.t || b.t, f: a.f && b.f };
    }
    case 'imp': { const [a, b] = [lp(f.a, m, w, env), lp(f.b, m, w, env)]; return { t: a.f || b.t, f: a.t && b.f }; }
    case 'iff': {
      const [a, b] = [lp(f.a, m, w, env), lp(f.b, m, w, env)];
      return { t: (a.f || b.t) && (b.f || a.t), f: (a.t && b.f) || (b.t && a.f) };
    }
    case 'box': { const v = seen.map((u) => lp(f.a, m, u, env)); return { t: v.every((x) => x.t), f: v.some((x) => x.f) }; }
    case 'dia': { const v = seen.map((u) => lp(f.a, m, u, env)); return { t: v.some((x) => x.t), f: v.every((x) => x.f) }; }
    case 'all': case 'ex': {
      const v = here(w).map((d) => lp(f.a, m, w, { ...env, [f.v]: d }));
      return f.k === 'all' ? { t: v.every((x) => x.t), f: v.some((x) => x.f) } : { t: v.some((x) => x.t), f: v.every((x) => x.f) };
    }
  }
}
