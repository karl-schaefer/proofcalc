/** Truth tables for classical propositional logic. */
import type { Formula } from '../../src/syntax/ast.ts';

export function atomsOf(f: Formula, into: Set<string> = new Set()): Set<string> {
  if (f.k === 'atom') into.add(f.name);
  else if ('a' in f) {
    atomsOf(f.a, into);
    if ('b' in f) atomsOf(f.b, into);
  }
  return into;
}

export function truth(f: Formula, on: Set<string>): boolean {
  switch (f.k) {
    case 'atom': return on.has(f.name);
    case 'top': return true;
    case 'bot': return false;
    case 'not': return !truth(f.a, on);
    case 'and': return truth(f.a, on) && truth(f.b, on);
    case 'or': return truth(f.a, on) || truth(f.b, on);
    case 'imp': return !truth(f.a, on) || truth(f.b, on);
    case 'iff': return truth(f.a, on) === truth(f.b, on);
    default: throw new Error(`not propositional: ${f.k}`);
  }
}

export function truthTableValid(premises: Formula[], conclusion: Formula): boolean {
  const atoms = new Set<string>();
  for (const f of [...premises, conclusion]) atomsOf(f, atoms);
  const names = [...atoms];
  for (let bits = 0; bits < 2 ** names.length; bits++) {
    const on = new Set(names.filter((_, i) => (bits >> i) & 1));
    if (premises.every((p) => truth(p, on)) && !truth(conclusion, on)) return false;
  }
  return true;
}
