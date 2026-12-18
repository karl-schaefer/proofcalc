/**
 * Intuitionistic modal logic: IK (Fischer Servi, Plotkin and Stirling, Simpson) and its
 * extensions by frame conditions on R (IT, IS4, IS5, …), propositional. A model has states
 * ordered by ≤ (more information) and a modal relation R, with atoms persistent along ≤ and
 *
 *   F1  if x ≤ y and xRz, then yRu and z ≤ u for some u
 *   F2  if xRy and y ≤ z, then x ≤ u and uRz for some u.
 *
 * ¬, → and □ look at every later state (□A: every state that a later state sees has A); ∧, ∨
 * and ◇ (some state that this one sees has A) do not. The prover has one relation, so the
 * argument is translated into classical first-order logic, which talks about states: Lxy for
 * x ≤ y, Rxy for xRy, px for p at x, and w for the state of evaluation. The translation is
 * faithful (the standard translation), so the classical prover, its proofs and its checked
 * countermodels decide IK; models are read back as states with both relations.
 */
import type { Argument, Formula, Term } from '../syntax/ast.ts';
import { signature } from '../syntax/inspect.ts';
import type { FrameCondition } from '../logics.ts';
import type { Model } from '../model/model.ts';
import type { TraceLine, TraceNode } from '../tableau/types.ts';
import { closing } from './proof.ts';

const and = (a: Formula, b: Formula): Formula => ({ k: 'and', a, b });
const or = (a: Formula, b: Formula): Formula => ({ k: 'or', a, b });
const imp = (a: Formula, b: Formula): Formula => ({ k: 'imp', a, b });
const all = (v: string, a: Formula): Formula => ({ k: 'all', v, a });
const ex = (v: string, a: Formula): Formula => ({ k: 'ex', v, a });
const variable = (name: string): Term => ({ k: 'var', name });

/** The state of evaluation. */
const HERE = 'w';
const LETTERS = 'xyzuvst';

export interface Names {
  /** The predicates for ≤ and R: L and R, unless a sentence letter has the name. */
  order: string;
  modal: string;
}

function names(letters: Set<string>): Names {
  const free = (want: string) => {
    let name = want;
    while (letters.has(name)) name += '′';
    return name;
  };
  return { order: free('L'), modal: free('R') };
}

/** The translation of an argument, with the axioms that make L and R the relations of an IK model. */
export function translateArgument(argument: Argument, conditions: FrameCondition[], global: boolean) {
  const formulas = [...argument.premises, argument.conclusion];
  const letters = new Set(signature(formulas).preds.keys());
  const n = names(letters);
  let used = 0;
  const fresh = () => {
    const i = used++;
    return LETTERS[i % LETTERS.length] + (i < LETTERS.length ? '' : String(Math.floor(i / LETTERS.length)));
  };
  const rel = (name: string, a: Term, b: Term): Formula => ({ k: 'atom', name, args: [a, b] });
  // With R reflexive, □ and ◇ also look at the state itself: R ∪ identity is R, and the search
  // need not derive xRx everywhere (IS4's 4 axiom: seconds become milliseconds). The other
  // conditions hold of R ∪ identity when they hold of R, except functionality (Triv).
  const reflexive = conditions.includes('reflexive') && !conditions.includes('functional');
  const kept = !reflexive ? conditions : [...new Set(conditions.flatMap((c): FrameCondition[] =>
    c === 'reflexive' || c === 'serial' || c === 'dense' ? [] : c === 'euclidean' ? ['symmetric', 'transitive'] : [c]))];
  const L = (a: Term, b: Term) => rel(n.order, a, b);
  const R = (a: Term, b: Term) => rel(n.modal, a, b);
  /** f at the state x; a quantifier over later states for ¬, → and □. */
  const at = (f: Formula, x: Term): Formula => {
    const later = (body: (y: Term) => Formula): Formula => {
      const y = fresh();
      return all(y, imp(L(x, variable(y)), body(variable(y))));
    };
    switch (f.k) {
      case 'atom': return { k: 'atom', name: f.name, args: [x] };
      case 'top': case 'bot': return f;
      case 'and': case 'or': return { k: f.k, a: at(f.a, x), b: at(f.b, x) };
      case 'not': return later((y) => ({ k: 'not', a: at(f.a, y) }));
      case 'imp': return later((y) => imp(at(f.a, y), at(f.b, y)));
      case 'iff': return and(at(imp(f.a, f.b), x), at(imp(f.b, f.a), x));
      case 'box': case 'dia': {
        if (f.actual) throw new Error('no @ in intuitionistic modal logic');
        if (f.k === 'dia') {
          const z = fresh();
          const seen = ex(z, and(R(x, variable(z)), at(f.a, variable(z))));
          return reflexive ? or(at(f.a, x), seen) : seen;
        }
        return later((y) => {
          const z = fresh();
          const seen = all(z, imp(R(y, variable(z)), at(f.a, variable(z))));
          return reflexive ? and(at(f.a, y), seen) : seen;
        });
      }
      case 'eq': case 'all': case 'ex': throw new Error('intuitionistic modal logic is propositional here');
    }
  };
  const here: Term = { k: 'fn', name: HERE, args: [] };
  const everywhere = (f: Formula) => {
    const x = fresh();
    return all(x, at(f, variable(x)));
  };
  const [x, y, z, u] = ['x', 'y', 'z', 'u'].map(variable);
  const every = (vs: string[], body: Formula) => vs.reduceRight((acc, v) => all(v, acc), body);
  /** The conditions on models, each with the name a proof cites it by. */
  const labelled: [string, Formula][] = [
    ['≤ reflexive', all('x', L(x, x))],
    ['≤ transitive', every(['x', 'y', 'z'], imp(and(L(x, y), L(y, z)), L(x, z)))],
    ...[...letters].map((p): [string, Formula] => ['persistence', every(['x', 'y'], imp(and({ k: 'atom', name: p, args: [x] }, L(x, y)), { k: 'atom', name: p, args: [y] }))]),
    ['F1', every(['x', 'y', 'z'], imp(and(L(x, y), R(x, z)), ex('u', and(R(y, u), L(z, u)))))],
    ['F2', every(['x', 'y', 'z'], imp(and(R(x, y), L(y, z)), ex('u', and(L(x, u), R(u, z)))))],
    ...kept.map((c): [string, Formula] => {
      switch (c) {
        case 'reflexive': return ['R reflexive', all('x', R(x, x))];
        case 'serial': return ['R serial', all('x', ex('y', R(x, y)))];
        case 'symmetric': return ['R symmetric', every(['x', 'y'], imp(R(x, y), R(y, x)))];
        case 'transitive': return ['R transitive', every(['x', 'y', 'z'], imp(and(R(x, y), R(y, z)), R(x, z)))];
        case 'euclidean': return ['R euclidean', every(['x', 'y', 'z'], imp(and(R(x, y), R(x, z)), R(y, z)))];
        case 'convergent': return ['R convergent', every(['x', 'y', 'z'], imp(and(R(x, y), R(x, z)), ex('u', and(R(y, u), R(z, u)))))];
        case 'connected': return ['R connected', every(['x', 'y', 'z'], imp(and(R(x, y), R(x, z)), or({ k: 'eq', left: y, right: z }, or(R(y, z), R(z, y)))))];
        case 'functional': return ['R functional', every(['x', 'y', 'z'], imp(and(R(x, y), R(x, z)), { k: 'eq', left: y, right: z }))];
        case 'dense': return ['R dense', every(['x', 'y'], imp(R(x, y), ex('z', and(R(x, z), R(z, y)))))];
      }
    }),
  ];
  const axioms = labelled.map(([, f]) => f);
  return {
    argument: {
      premises: argument.premises.map((p) => (global ? everywhere(p) : at(p, here))),
      conclusion: at(argument.conclusion, here),
    },
    axioms,
    labels: labelled.map(([label]) => label),
    names: n,
    letters: [...letters],
    reflexive,
  };
}

/**
 * The model of states that a first-order model of the translation describes: the states that
 * can be reached from w along ≤ and R, w first; ≤ by its covering pairs.
 */
export function stateModel(m: Model, n: Names, letters: string[], reflexive = false): Model {
  const pairs = (name: string) => (m.preds[name] ?? []).map((r) => [r[1], r[2]] as [number, number]);
  const order = pairs(n.order);
  const modal = pairs(n.modal);
  const start = m.funcs[HERE]?.[0]?.[0] ?? 0;
  const states = [start];
  for (let i = 0; i < states.length; i++) {
    for (const [a, b] of [...order, ...modal]) if (a === states[i] && !states.includes(b)) states.push(b);
  }
  const index = new Map(states.map((s, i) => [s, i]));
  const within = (ps: [number, number][]) => ps.filter(([a, b]) => index.has(a) && index.has(b)).map(([a, b]) => [index.get(a)!, index.get(b)!] as [number, number]);
  const le = within(order);
  const has = (a: number, b: number) => le.some(([x, y]) => x === a && y === b);
  const strictly = (a: number, b: number) => a !== b && has(a, b) && !has(b, a);
  // The covering pairs: a < b with nothing strictly between; states ≤ each other are joined both ways.
  const covering = le.filter(([a, b]) => a !== b && (has(b, a)
    || !states.some((_, c) => strictly(a, c) && strictly(c, b))));
  const preds: Model['preds'] = {};
  for (const p of letters) preds[p] = (m.preds[p] ?? []).filter((r) => index.has(r[1])).map((r) => [index.get(r[1])!]);
  const access = within(modal);
  if (reflexive) for (let w = 0; w < states.length; w++) if (!access.some(([a, b]) => a === w && b === w)) access.push([w, w]);
  access.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { worlds: states.length, access, order: covering, persistent: true, domain: 1, preds, funcs: {} };
}

// ----- the proof, read back -----

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The formula of the argument that a translated formula says holds at a state, and the state; null for steps in between. */
function readAt(f: Formula, n: Names, letters: Set<string>): { a: Formula; x: Term | null } | null {
  const rel = (g: Formula, name: string): [Term, Term] | null => (g.k === 'atom' && g.name === name && g.args.length === 2 ? [g.args[0], g.args[1]] : null);
  const at = (g: Formula, x: Term): Formula | null => {
    const r = readAt(g, n, letters);
    return r && (r.x === null || same(r.x, x)) ? r.a : null;
  };
  switch (f.k) {
    case 'atom': return letters.has(f.name) && f.args.length === 1 ? { a: { k: 'atom', name: f.name, args: [] }, x: f.args[0] } : null;
    case 'top': case 'bot': return { a: f, x: null };
    case 'and': case 'or': {
      const reflexiveModal = readReflexive(f, n, letters);
      if (reflexiveModal) return reflexiveModal;
      const [l, r] = [readAt(f.a, n, letters), readAt(f.b, n, letters)];
      if (!l || !r || (l.x && r.x && !same(l.x, r.x))) return null;
      // A ↔ B was translated as (A → B) ∧ (B → A).
      if (f.k === 'and' && l.a.k === 'imp' && r.a.k === 'imp' && same(l.a.a, r.a.b) && same(l.a.b, r.a.a)) return { a: { k: 'iff', a: l.a.a, b: l.a.b }, x: l.x ?? r.x };
      return { a: { k: f.k, a: l.a, b: r.a }, x: l.x ?? r.x };
    }
    case 'all': {
      const step = f.a.k === 'imp' ? rel(f.a.a, n.order) : null;
      if (!step || f.a.k !== 'imp' || !same(step[1], variable(f.v))) return null;
      const [x, y] = step;
      const inner = f.a.b;
      if (inner.k === 'not') { const a = at(inner.a, y); return a && { a: { k: 'not', a }, x }; }
      if (inner.k === 'imp') { const [a, b] = [at(inner.a, y), at(inner.b, y)]; return a && b && { a: imp(a, b), x }; }
      if (inner.k === 'and') { // R reflexive: A at y and at every state y sees
        const box = readReflexive(inner, n, letters);
        return box && box.a.k === 'box' && same(box.x, y) ? { a: box.a, x } : null;
      }
      if (inner.k === 'all' && inner.a.k === 'imp') {
        const seen = rel(inner.a.a, n.modal);
        if (!seen || !same(seen[0], y) || !same(seen[1], variable(inner.v))) return null;
        const a = at(inner.a.b, seen[1]);
        return a && { a: { k: 'box', a }, x };
      }
      return null;
    }
    case 'ex': {
      if (f.a.k !== 'and') return null;
      const seen = rel(f.a.a, n.modal);
      if (!seen || !same(seen[1], variable(f.v))) return null;
      const a = at(f.a.b, seen[1]);
      return a && { a: { k: 'dia', a }, x: seen[0] };
    }
    default: return null;
  }
}

/** With R reflexive: A ∧ ∀z(Rxz → A z) is □A at x seen from x, A ∨ ∃z(Rxz ∧ A z) is ◇A at x. */
function readReflexive(f: Formula, n: Names, letters: Set<string>): { a: Formula; x: Term | null } | null {
  if (f.k !== 'and' && f.k !== 'or') return null;
  const here = readAt(f.a, n, letters);
  const q = f.b;
  const want = f.k === 'and' ? 'all' : 'ex';
  if (!here || here.x === null || q.k !== want || (q.a.k !== (f.k === 'and' ? 'imp' : 'and'))) return null;
  const step = q.a.a;
  if (step.k !== 'atom' || step.name !== n.modal || !same(step.args[0], here.x) || !same(step.args[1], variable(q.v))) return null;
  const there = readAt(q.a.b, n, letters);
  if (!there || !same(there.a, here.a) || (there.x !== null && !same(there.x, variable(q.v)))) return null;
  return { a: { k: f.k === 'and' ? 'box' : 'dia', a: here.a }, x: here.x };
}

const RULE: Partial<Record<Formula['k'], string>> = { not: '¬', and: '∧', or: '∨', imp: '→', iff: '↔', box: '□', dia: '◇' };

/**
 * The proof of the translation in the language of the argument: signed lines T A and F A at
 * states, arrows x ≤ y and xRy, and the conditions on models cited by name. Steps in between
 * and the conditions themselves are left out; a line cites the lines its steps rest on.
 */
export function readableTree(root: TraceNode, n: Names, letters: string[], axioms: Formula[], labels: string[]): TraceNode {
  const known = new Set(letters);
  const states = new Map<string, number>([[HERE, 0]]);
  const state = (t: Term): number => {
    const key = JSON.stringify(t);
    if (!states.has(key)) states.set(key, states.size);
    return states.get(key)!;
  };
  states.set(JSON.stringify({ k: 'fn', name: HERE, args: [] }), 0);
  states.delete(HERE);
  const skipped = new Map<number, number[]>();
  const axiomOf = new Map<number, string>();
  const kept = new Map<number, TraceLine>();
  const sources = (from: number[]): number[] => [...new Set(from.flatMap((id) => (skipped.has(id) ? sources(skipped.get(id)!) : axiomOf.has(id) ? [] : [id])))];
  const conditions = (from: number[]): string[] => [...new Set(from.flatMap((id) => (axiomOf.has(id) ? [axiomOf.get(id)!] : skipped.has(id) ? conditions(skipped.get(id)!) : [])))];
  const walk = (node: TraceNode, introduced: Set<number>): TraceNode => {
    const lines: TraceLine[] = [];
    const seen = new Set(introduced);
    for (const l of node.lines) {
      if (!l.formula) { skipped.set(l.id, l.from); continue; }
      const axiom = l.from.length === 0 ? axioms.findIndex((a) => same(a, l.formula)) : -1;
      if (axiom >= 0) { axiomOf.set(l.id, labels[axiom]); continue; }
      let line: TraceLine | null = null;
      const f = l.formula;
      const negated = f.k === 'not' ? f.a : null;
      const relation = (g: Formula, sign: boolean) => (g.k === 'atom' && (g.name === n.order || g.name === n.modal) && g.args.length === 2
        ? { world: state(g.args[0]), to: state(g.args[1]), sign, modal: g.name === n.modal } : null);
      const arrow = relation(f, l.sign!) ?? (negated && relation(negated, !l.sign));
      if (arrow) line = { ...l, ...arrow, formula: undefined };
      else {
        const plain = readAt(f, n, known);
        const flipped = !plain && negated ? readAt(negated, n, known) : null;
        const r = plain ?? flipped;
        if (r) line = { ...l, formula: r.a, sign: plain ? l.sign : !l.sign, world: r.x ? state(r.x) : 0 };
      }
      if (!line) { skipped.set(l.id, l.from); continue; }
      const from = sources(l.from);
      const cited = conditions(l.from);
      const source = from.map((id) => kept.get(id)).find((k) => k?.formula && RULE[k.formula.k]);
      const symbol = source?.formula && RULE[source.formula.k];
      const rule = l.from.length === 0 ? l.rule
        : cited.length > 0 ? cited.join(', ')
        : source && symbol ? `${source.sign ? 'T' : 'F'}${symbol}` : l.rule;
      line = { ...line, from, rule, signed: true };
      // The same line again at the same state is not written twice.
      const again = [...kept.values()].find((k) => k.world === line!.world && k.sign === line!.sign && k.to === line!.to
        && k.modal === line!.modal && same(k.formula, line!.formula) && isAbove(k.id, l.id));
      if (again) { skipped.set(l.id, [again.id]); continue; }
      // A proof keeps only lines that close branches; where F → or F ¬ opened a later state, its arrow is shown anyway.
      if (line.formula && !seen.has(line.world) && source && !source.sign && (source.formula!.k === 'imp' || source.formula!.k === 'not')) {
        lines.push({ id: l.id - 0.5, world: source.world, to: line.world, sign: true, rule: rule, from: [source.id], signed: true });
      }
      seen.add(line.world);
      if (line.to !== undefined) seen.add(line.to);
      kept.set(l.id, line);
      lines.push(line);
    }
    return { ...node, lines, children: node.children.map((c) => walk(c, seen)) };
  };
  // Lines above a line are those on its branch; ids grow down each branch, so the tree tells.
  const branchOf = new Map<number, number[]>();
  const index = (node: TraceNode, above: number[]): void => {
    const path = [...above];
    for (const l of node.lines) { branchOf.set(l.id, [...path]); path.push(l.id); }
    for (const child of node.children) index(child, path);
  };
  index(root, []);
  const isAbove = (a: number, b: number) => branchOf.get(b)?.includes(a) ?? false;
  const tree = walk(root, new Set([0]));
  const all = (t: TraceNode): TraceLine[] => [...t.lines, ...t.children.flatMap(all)];
  const number = new Map(all(tree).map((l) => l.id).sort((a, b) => a - b).map((id, i) => [id, i + 1]));
  const renumber = (t: TraceNode): TraceNode => ({
    ...t, lines: t.lines.map((l) => ({ ...l, id: number.get(l.id)!, from: l.from.map((id) => number.get(id)!).filter(Boolean) })), children: t.children.map(renumber),
    closedBy: closing(t.closedBy, number),
  });
  return renumber(tree);
}
