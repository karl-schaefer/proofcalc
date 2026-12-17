export type Term =
  | { k: 'var'; name: string }
  | { k: 'fn'; name: string; args: Term[] }; // a constant has no arguments

export type Formula =
  | { k: 'atom'; name: string; args: Term[] }
  | { k: 'eq'; left: Term; right: Term }
  | { k: 'top' }
  | { k: 'bot' }
  | { k: 'not' | 'box' | 'dia'; a: Formula }
  | { k: 'and' | 'or' | 'imp' | 'iff'; a: Formula; b: Formula }
  | { k: 'all' | 'ex'; v: string; a: Formula };

/** The predicate of tableau lines such as E!a, which say that a exists at a world. Only without constant domains. */
export const EXISTS = 'E!';

export interface Argument {
  premises: Formula[];
  conclusion: Formula;
}
