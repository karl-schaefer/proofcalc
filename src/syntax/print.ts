import type { Formula, Term } from './ast.ts';

export function printTerm(t: Term): string {
  if (t.k === 'var' || t.args.length === 0) return t.name;
  return `${t.name}(${t.args.map(printTerm).join(',')})`;
}

const LEVEL = { iff: 1, imp: 2, or: 3, and: 4 } as const;
const SYMBOL = { iff: '↔', imp: '→', or: '∨', and: '∧', not: '¬', box: '□', dia: '◇', all: '∀', ex: '∃' } as const;

/** Prints with the fewest brackets that parse back to the same formula. */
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
      return SYMBOL[f.k] + print(f.a, 5);
    case 'all': case 'ex':
      return `${SYMBOL[f.k]}${f.v} ${print(f.a, 5)}`;
    default: {
      const level = LEVEL[f.k];
      const rightAssoc = f.k === 'imp';
      const text = `${print(f.a, rightAssoc ? level + 1 : level)} ${SYMBOL[f.k]} ${print(f.b, rightAssoc ? level : level + 1)}`;
      return level < context ? `(${text})` : text;
    }
  }
}

export function printArgument(premises: Formula[], conclusion: Formula): string {
  const left = premises.map((p) => print(p)).join(', ');
  return `${left}${left ? ' ' : ''}⊨ ${print(conclusion)}`;
}
