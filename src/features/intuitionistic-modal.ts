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
          return ex(z, and(R(x, variable(z)), at(f.a, variable(z))));
        }
        return later((y) => {
          const z = fresh();
          return all(z, imp(R(y, variable(z)), at(f.a, variable(z))));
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
  const axioms: Formula[] = [
    all('x', L(x, x)),
    every(['x', 'y', 'z'], imp(and(L(x, y), L(y, z)), L(x, z))),
    ...[...letters].map((p) => every(['x', 'y'], imp(and({ k: 'atom', name: p, args: [x] }, L(x, y)), { k: 'atom', name: p, args: [y] }))),
    every(['x', 'y', 'z'], imp(and(L(x, y), R(x, z)), ex('u', and(R(y, u), L(z, u))))), // F1
    every(['x', 'y', 'z'], imp(and(R(x, y), L(y, z)), ex('u', and(L(x, u), R(u, z))))), // F2
    ...conditions.map((c): Formula => {
      switch (c) {
        case 'reflexive': return all('x', R(x, x));
        case 'serial': return all('x', ex('y', R(x, y)));
        case 'symmetric': return every(['x', 'y'], imp(R(x, y), R(y, x)));
        case 'transitive': return every(['x', 'y', 'z'], imp(and(R(x, y), R(y, z)), R(x, z)));
        case 'euclidean': return every(['x', 'y', 'z'], imp(and(R(x, y), R(x, z)), R(y, z)));
        case 'convergent': return every(['x', 'y', 'z'], imp(and(R(x, y), R(x, z)), ex('u', and(R(y, u), R(z, u)))));
        case 'connected': return every(['x', 'y', 'z'], imp(and(R(x, y), R(x, z)), or({ k: 'eq', left: y, right: z }, or(R(y, z), R(z, y)))));
        case 'functional': return every(['x', 'y', 'z'], imp(and(R(x, y), R(x, z)), { k: 'eq', left: y, right: z }));
        case 'dense': return every(['x', 'y'], imp(R(x, y), ex('z', and(R(x, z), R(z, y)))));
      }
    }),
  ];
  return {
    argument: {
      premises: argument.premises.map((p) => (global ? everywhere(p) : at(p, here))),
      conclusion: at(argument.conclusion, here),
    },
    axioms,
    names: n,
    letters: [...letters],
  };
}

/**
 * The model of states that a first-order model of the translation describes: the states that
 * can be reached from w along ≤ and R, w first; ≤ by its covering pairs.
 */
export function stateModel(m: Model, n: Names, letters: string[]): Model {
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
  return { worlds: states.length, access: within(modal), order: covering, persistent: true, domain: 1, preds, funcs: {} };
}
