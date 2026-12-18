/**
 * Intuitionistic logic by Gödel's translation into S4, with growing domains (Kripke's semantics)
 * or constant ones (the logic CD). Atoms, negations, implications and universal quantifiers
 * hold at a state if they hold at every later state, so the translation puts □ before them; ∧, ∨
 * and ∃ keep their classical clauses. Names denote at the root, so they denote at every state.
 * The translation is faithful, so S4 decides the argument; proofs and models are shown in the
 * language of the argument: signed T and F as in Fitting's intuitionistic tableaux, states
 * ordered by ≤, atoms persistent.
 */
import type { Argument, Formula, Term } from '../syntax/ast.ts';
import { EXISTS } from '../syntax/ast.ts';
import { signature } from '../syntax/inspect.ts';
import type { Model } from '../model/model.ts';
import type { TraceLine, TraceNode } from '../tableau/types.ts';
import { closing } from './proof.ts';

const box = (a: Formula): Formula => ({ k: 'box', a });

/** The translation of a formula without modal operators. */
export function translate(f: Formula): Formula {
  switch (f.k) {
    case 'atom': return f.name === EXISTS ? f : box(f); // what exists goes on existing
    case 'eq': case 'top': case 'bot': return f;
    case 'not': return box({ k: 'not', a: translate(f.a) });
    case 'and': case 'or': return { k: f.k, a: translate(f.a), b: translate(f.b) };
    case 'imp': return box({ k: 'imp', a: translate(f.a), b: translate(f.b) });
    case 'iff': return { k: 'and', a: translate({ k: 'imp', a: f.a, b: f.b }), b: translate({ k: 'imp', a: f.b, b: f.a }) };
    case 'all': return box({ k: 'all', v: f.v, a: translate(f.a) });
    case 'ex': return { k: 'ex', v: f.v, a: translate(f.a) };
    case 'box': case 'dia': throw new Error('intuitionistic logic has no modal operators');
  }
}

/** The formula a translated one stands for, or null for the steps in between. */
export function untranslate(f: Formula): Formula | null {
  const both = (a: Formula, b: Formula, make: (a: Formula, b: Formula) => Formula) => {
    const [x, y] = [untranslate(a), untranslate(b)];
    return x && y ? make(x, y) : null;
  };
  switch (f.k) {
    case 'atom': case 'eq': case 'top': case 'bot': return f; // an atom also stands for itself at a later state
    case 'or': return both(f.a, f.b, (a, b) => ({ k: 'or', a, b }));
    case 'ex': { const a = untranslate(f.a); return a && { k: 'ex', v: f.v, a }; }
    case 'and': {
      const [a, b] = [untranslate(f.a), untranslate(f.b)];
      if (!a || !b) return null;
      const same = (x: Formula, y: Formula) => JSON.stringify(x) === JSON.stringify(y);
      // A ↔ B was translated as (A → B) ∧ (B → A).
      if (a.k === 'imp' && b.k === 'imp' && same(a.a, b.b) && same(a.b, b.a)) return { k: 'iff', a: a.a, b: a.b };
      return { k: 'and', a, b };
    }
    case 'box': {
      const inner = f.a;
      if (inner.k === 'atom') return inner;
      if (inner.k === 'not') { const a = untranslate(inner.a); return a && { k: 'not', a }; }
      if (inner.k === 'imp') return both(inner.a, inner.b, (a, b) => ({ k: 'imp', a, b }));
      if (inner.k === 'all') { const a = untranslate(inner.a); return a && { k: 'all', v: inner.v, a }; }
      return null;
    }
    default: return null;
  }
}

/** Names and the values of function symbols denote at the root, and so everywhere later. */
export function denoting(formulas: Formula[]): Formula[] {
  const vars = (n: number): Term[] => Array.from({ length: n }, (_, i) => ({ k: 'var', name: `x${i + 1}` }));
  return [...signature(formulas).funcs].map(([name, arity]): Formula => {
    let f: Formula = { k: 'atom', name: EXISTS, args: [{ k: 'fn', name, args: vars(arity) }] };
    for (let i = arity; i >= 1; i--) f = { k: 'all', v: `x${i}`, a: f };
    return arity === 0 ? f : box(f);
  });
}

export const translateArgument = ({ premises, conclusion }: Argument): Argument =>
  ({ premises: premises.map(translate), conclusion: translate(conclusion) });

/** The Kripke model an S4 model of the translation describes: an atom holds where its □ holds. */
export function kripkeModel(m: Model): Model {
  const ups = Array.from({ length: m.worlds }, (_, w) => {
    const seen = new Set([w]);
    for (const v of seen) for (const [a, b] of m.access) if (a === v) seen.add(b);
    return [...seen];
  });
  const later = (w: number) => ups[w];
  const preds = Object.fromEntries(Object.entries(m.preds).map(([name, rows]): [string, number[][]] => {
    const has = new Set(rows.map((r) => r.join()));
    return [name, rows.filter(([w, ...t]) => later(w).every((v) => has.has([v, ...t].join())))];
  }));
  // Shown as the order's covering pairs; ≤ is their reflexive and transitive closure.
  const above = (w: number) => later(w).filter((v) => v !== w);
  const access = m.access.filter(([a, b]) => a !== b && !above(a).some((c) => c !== b && above(c).includes(b)));
  return { ...m, access, preds, persistent: true };
}

/** A signed line of the translation as one of the argument: T ¬A at a later state is F A there. */
function read(f: Formula, sign: boolean): { formula: Formula; sign: boolean } | null {
  const formula = untranslate(f);
  if (formula) return { formula, sign };
  const negated = f.k === 'not' ? untranslate(f.a) : null;
  return negated && { formula: negated, sign: !sign };
}

/** A tree of the translation in the language of the argument: steps in between are left out. */
export function intuitionisticTree(root: TraceNode): TraceNode {
  const skipped = new Map<number, number[]>();
  const kept = new Map<number, TraceLine>();
  const sources = (from: number[]): number[] => [...new Set(from.flatMap((id) => (skipped.has(id) ? sources(skipped.get(id)!) : [id])))];
  const walk = (node: TraceNode): TraceNode => {
    const lines: TraceLine[] = [];
    for (const l of node.lines) {
      const shown = l.formula && read(l.formula, l.sign!);
      if (l.formula && !shown) { skipped.set(l.id, l.from); continue; }
      const line: TraceLine = { ...l, ...shown, from: sources(l.from), signed: true };
      // □A gives A at the same state again: the same line, so it is not written twice.
      const again = line.formula && line.from.map((id) => kept.get(id)).find((k) => k && k.world === line.world && k.sign === line.sign
        && JSON.stringify(k.formula) === JSON.stringify(line.formula));
      if (again) { skipped.set(l.id, [again.id]); continue; }
      kept.set(l.id, line);
      lines.push(line);
    }
    return { ...node, lines, children: node.children.map(walk) };
  };
  const tree = walk(root);
  // Numbered again without gaps.
  const all = (n: TraceNode): TraceLine[] => [...n.lines, ...n.children.flatMap(all)];
  const number = new Map(all(tree).map((l) => l.id).sort((a, b) => a - b).map((id, i) => [id, i + 1]));
  const renumber = (n: TraceNode): TraceNode => ({
    ...n, lines: n.lines.map((l) => ({ ...l, id: number.get(l.id)!, from: l.from.map((id) => number.get(id)!) })), children: n.children.map(renumber),
    closedBy: closing(n.closedBy, number),
  });
  return renumber(tree);
}
