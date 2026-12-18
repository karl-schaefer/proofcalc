export type Term =
  | { k: 'var'; name: string }
  | { k: 'fn'; name: string; args: Term[] }; // a constant has no arguments

export type Formula =
  | { k: 'atom'; name: string; args: Term[] }
  | { k: 'eq'; left: Term; right: Term }
  | { k: 'top' }
  | { k: 'bot' }
  // actual: @A, “actually A”, true wherever A is true at the actual world. It rides on the
  // modal node so that the frozen oracles, which never see it, keep their type.
  | { k: 'not' | 'box' | 'dia'; a: Formula; actual?: true }
  // consistent: ∘A, “A is classical” (true or false, not both, not neither). It rides on A ∨ ¬A,
  // which is what it says in classical logic; K3, LP and FDE read it by the flag.
  | { k: 'and' | 'or' | 'imp' | 'iff'; a: Formula; b: Formula; consistent?: true }
  | { k: 'all' | 'ex'; v: string; a: Formula };

/** The predicate of tableau lines such as E!a, which say that a exists at a world. Only without constant domains. */
export const EXISTS = 'E!';

export const actually = (a: Formula): Formula => ({ k: 'box', a, actual: true });
export const consistent = (a: Formula): Formula => ({ k: 'or', a, b: { k: 'not', a }, consistent: true });

export const isActual = (f: Formula): boolean => (f.k === 'box' || f.k === 'dia') && f.actual === true;

export interface Argument {
  premises: Formula[];
  conclusion: Formula;
}
