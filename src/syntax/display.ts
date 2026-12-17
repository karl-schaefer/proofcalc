/**
 * Formulas as readers see them: ∧ and ∨ are bracketed inside each other, and
 * quantifiers stand directly before what they bind. The compact form in print.ts
 * stays the one used for comparing formulas.
 */
import type { Argument, Formula } from './ast.ts';
import { print, printTerm } from './print.ts';

const SYMBOL = { iff: '↔', imp: '→', or: '∨', and: '∧', box: '□', dia: '◇', all: '∀', ex: '∃' } as const;
type Binary = Extract<Formula, { b: Formula }>;
const isBinary = (f: Formula): f is Binary => 'b' in f;

/** The scope of ¬, □, ◇, ∀x and ∃x. */
function scope(f: Formula): string {
  const identity = f.k === 'eq' || (f.k === 'not' && f.a.k === 'eq');
  return isBinary(f) || identity ? `(${show(f)})` : show(f);
}

function side(f: Formula, parent: Binary, left: boolean): string {
  // Only repeated ∧ or ∨ can go without brackets: p ∧ q ∧ r.
  const chain = left && f.k === parent.k && (f.k === 'and' || f.k === 'or');
  return isBinary(f) && !chain ? `(${show(f)})` : show(f);
}

export function show(f: Formula): string {
  switch (f.k) {
    case 'not': return f.a.k === 'eq' ? `${printTerm(f.a.left)} ≠ ${printTerm(f.a.right)}` : `¬${scope(f.a)}`;
    case 'box': case 'dia': return SYMBOL[f.k] + scope(f.a);
    case 'all': case 'ex': {
      // A space keeps the variable apart from a propositional letter.
      const letter = f.a.k === 'atom' && /^[a-z]/.test(f.a.name);
      return `${SYMBOL[f.k]}${f.v}${letter ? ' ' : ''}${scope(f.a)}`;
    }
    case 'and': case 'or': case 'imp': case 'iff':
      return `${side(f.a, f, true)} ${SYMBOL[f.k]} ${side(f.b, f, false)}`;
    default: return print(f);
  }
}

export function showArgument({ premises, conclusion }: Argument): string {
  const left = premises.map(show).join(', ');
  return `${left}${left ? ' ' : ''}⊨ ${show(conclusion)}`;
}
