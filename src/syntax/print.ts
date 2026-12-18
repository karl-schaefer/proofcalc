import type { Argument, Formula, Term } from './ast.ts';

export function printTerm(t: Term): string {
  if (t.k === 'var' || t.args.length === 0) return t.name;
  return `${t.name}(${t.args.map(printTerm).join(',')})`;
}

const LEVEL = { iff: 1, imp: 2, or: 3, and: 4 } as const;
const SYMBOL = { iff: '↔', imp: '→', or: '∨', and: '∧', not: '¬', box: '□', dia: '◇', all: '∀', ex: '∃' } as const;

/** Prints with the fewest brackets that parse back to the same formula; used to compare formulas. */
export function print(f: Formula, context = 0): string {
  switch (f.k) {
    case 'top': return '⊤';
    case 'bot': return '⊥';
    case 'eq': return `${printTerm(f.left)} = ${printTerm(f.right)}`;
    case 'atom': {
      if (f.args.length === 0) return f.name;
      const simple = f.args.every((t) => t.k === 'var' || t.args.length === 0);
      return simple ? f.name + f.args.map(printTerm).join('') : `${f.name}(${f.args.map(printTerm).join(',')})`;
    }
    case 'not':
      if (f.a.k === 'eq') return `${printTerm(f.a.left)} ≠ ${printTerm(f.a.right)}`;
      return SYMBOL.not + print(f.a, 5);
    case 'box': case 'dia':
      return (f.actual ? '@' : SYMBOL[f.k]) + print(f.a, 5);
    case 'or':
      if (f.consistent) return `∘${print(f.a, 5)}`;
      return binary(f, context);
    case 'all': case 'ex':
      return `${SYMBOL[f.k]}${f.v} ${print(f.a, 5)}`;
    default: return binary(f, context);
  }
}

function binary(f: Extract<Formula, { b: Formula }>, context: number): string {
  const level = LEVEL[f.k];
  const rightAssoc = f.k === 'imp';
  const text = `${print(f.a, rightAssoc ? level + 1 : level)} ${SYMBOL[f.k]} ${print(f.b, rightAssoc ? level : level + 1)}`;
  return level < context ? `(${text})` : text;
}

// ----- for readers -----

// ∧ and ∨ are bracketed inside each other, and quantifiers stand directly before
// what they bind. This, too, parses back to the same formula.

type Binary = Extract<Formula, { b: Formula }>;
const isBinary = (f: Formula): f is Binary => 'b' in f && !(f.k === 'or' && f.consistent);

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
    case 'box': case 'dia': return (f.actual ? '@' : SYMBOL[f.k]) + scope(f.a);
    case 'all': case 'ex': {
      // A space keeps the variable apart from a propositional letter.
      const letter = f.a.k === 'atom' && /^[a-z]/.test(f.a.name);
      return `${SYMBOL[f.k]}${f.v}${letter ? ' ' : ''}${scope(f.a)}`;
    }
    case 'and': case 'or': case 'imp': case 'iff':
      if (f.consistent) return `∘${scope(f.a)}`;
      return `${side(f.a, f, true)} ${SYMBOL[f.k]} ${side(f.b, f, false)}`;
    default: return print(f);
  }
}

export function showArgument({ premises, conclusion }: Argument): string {
  const left = premises.map(show).join(', ');
  return `${left}${left ? ' ' : ''}⊨ ${show(conclusion)}`;
}
