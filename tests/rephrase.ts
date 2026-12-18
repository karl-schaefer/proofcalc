/** Other ways to ask the same question; the answers must not differ. */
import type { Query } from '../src/model/check.ts';
import type { Domains, FrameCondition } from '../src/logics.ts';
import type { Formula, Term } from '../src/syntax/ast.ts';
import { signature } from '../src/syntax/inspect.ts';

const not = (a: Formula): Formula => ({ k: 'not', a });
const and = (a: Formula, b: Formula): Formula => ({ k: 'and', a, b });
const imp = (a: Formula, b: Formula): Formula => ({ k: 'imp', a, b });

/** The same formula in other words: operators by their duals, the parts of ∧, ∨ and ↔ exchanged. */
function dual(f: Formula): Formula {
  switch (f.k) {
    case 'atom': case 'top': case 'bot': return f;
    case 'eq': return { k: 'eq', left: f.right, right: f.left };
    case 'not': return not(dual(f.a));
    case 'and': return not({ k: 'or', a: not(dual(f.b)), b: not(dual(f.a)) });
    case 'or': return imp(not(dual(f.b)), dual(f.a));
    case 'imp': return not(and(not(dual(f.b)), dual(f.a)));
    case 'iff': return { k: 'iff', a: not(dual(f.b)), b: not(dual(f.a)) };
    case 'box': return not({ k: 'dia', a: not(dual(f.a)) });
    case 'dia': return not({ k: 'box', a: not(dual(f.a)) });
    case 'all': return not({ k: 'ex', v: f.v, a: not(dual(f.a)) });
    case 'ex': return not({ k: 'all', v: f.v, a: not(dual(f.a)) });
  }
}

/** The premises in the opposite order, everything in other words, and locally the last premise in the conclusion. */
export function rephrased(query: Query): Query {
  const premises = query.premises.map(dual).reverse();
  const conclusion = dual(query.conclusion!);
  if (query.global || premises.length === 0) return { ...query, premises, conclusion };
  return { ...query, premises: premises.slice(0, -1), conclusion: imp(premises.at(-1)!, conclusion) };
}

// ----- in first-order logic, where worlds are individuals and accessibility is a relation -----

const x = (name: string): Term => ({ k: 'var', name });
const atom = (name: string, ...args: Term[]): Formula => ({ k: 'atom', name, args });
const all = (names: string[], a: Formula): Formula => names.reduceRight((f, v): Formula => ({ k: 'all', v, a: f }), a);
const world = (w: string) => atom('World', x(w));
const sees = (w: string, v: string) => atom('Sees', x(w), x(v));
const exists = (w: Term, t: Term) => atom('Exists', w, t);

const or = (a: Formula, b: Formula): Formula => ({ k: 'or', a, b });
const ex = (v: string, a: Formula): Formula => ({ k: 'ex', v, a });
const same = (a: string, b: string): Formula => ({ k: 'eq', left: x(a), right: x(b) });

const FRAME: Record<FrameCondition, Formula> = {
  reflexive: all(['w'], imp(world('w'), sees('w', 'w'))),
  serial: all(['w'], imp(world('w'), { k: 'ex', v: 'v', a: sees('w', 'v') })),
  symmetric: all(['w', 'v'], imp(sees('w', 'v'), sees('v', 'w'))),
  transitive: all(['w', 'v', 'u'], imp(and(sees('w', 'v'), sees('v', 'u')), sees('w', 'u'))),
  euclidean: all(['w', 'v', 'u'], imp(and(sees('w', 'v'), sees('w', 'u')), sees('v', 'u'))),
  convergent: all(['w', 'v', 'u'], imp(and(sees('w', 'v'), sees('w', 'u')), ex('z', and(sees('v', 'z'), sees('u', 'z'))))),
  connected: all(['w', 'v', 'u'], imp(and(sees('w', 'v'), sees('w', 'u')), or(sees('v', 'u'), or(same('v', 'u'), sees('u', 'v'))))),
  functional: all(['w', 'v', 'u'], imp(and(sees('w', 'v'), sees('w', 'u')), same('v', 'u'))),
  dense: all(['w', 'v'], imp(sees('w', 'v'), ex('u', and(sees('w', 'u'), sees('u', 'v'))))),
};
const inherit = (from: string, to: string) =>
  all(['w', 'v', 'y'], imp(and(sees('w', 'v'), exists(x(from), x('y'))), exists(x(to), x('y'))));
const DOMAIN: Record<Domains, Formula[]> = {
  constant: [all(['w', 'y'], imp(and(world('w'), atom('Thing', x('y'))), exists(x('w'), x('y'))))],
  growing: [inherit('w', 'v')],
  shrinking: [inherit('v', 'w')],
  varying: [],
};

/** What the formula says about the world w. */
function about(f: Formula, w: Term, depth = 0): Formula {
  const go = (a: Formula) => about(a, w, depth);
  switch (f.k) {
    case 'atom': return atom(f.name, w, ...f.args);
    case 'eq': case 'top': case 'bot': return f;
    case 'not': return not(go(f.a));
    case 'and': case 'or': case 'imp': case 'iff': return { k: f.k, a: go(f.a), b: go(f.b) };
    case 'all': return { k: 'all', v: f.v, a: imp(exists(w, x(f.v)), go(f.a)) };
    case 'ex': return { k: 'ex', v: f.v, a: and(exists(w, x(f.v)), go(f.a)) };
    case 'box': case 'dia': {
      const v = `world${depth}`;
      const guard = atom('Sees', w, x(v));
      const inner = about(f.a, x(v), depth + 1);
      return f.k === 'box' ? { k: 'all', v, a: imp(guard, inner) } : { k: 'ex', v, a: and(guard, inner) };
    }
  }
}

/** The standard translation. Everything but the worlds is a thing, which names and functions stand for. */
export function relational({ premises, conclusion, conditions, global, domains = 'constant' }: Query): Query {
  const here: Term = { k: 'fn', name: 'here', args: [] };
  const axioms: Formula[] = [
    atom('World', here),
    all(['w', 'v'], imp(sees('w', 'v'), and(world('w'), world('v')))),
    all(['w', 'y'], imp(exists(x('w'), x('y')), atom('Thing', x('y')))),
    all(['w'], imp(world('w'), { k: 'ex', v: 'y', a: exists(x('w'), x('y')) })),
    ...conditions.map((c) => FRAME[c]),
    ...DOMAIN[domains],
  ];
  for (const [name, arity] of signature([...premises, conclusion!]).funcs) {
    const names = Array.from({ length: arity }, (_, i) => `x${i}`);
    const value = atom('Thing', { k: 'fn', name, args: names.map(x) });
    axioms.push(all(names, names.reduceRight((f, v) => imp(atom('Thing', x(v)), f), value)));
  }
  return {
    premises: [...axioms, ...premises.map((p) => (global ? all(['w'], imp(world('w'), about(p, x('w')))) : about(p, here)))],
    conclusion: about(conclusion!, here), conditions: [], global: false,
  };
}
