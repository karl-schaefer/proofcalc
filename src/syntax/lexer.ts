export type TokenType =
  | 'name' | 'not' | 'and' | 'or' | 'imp' | 'iff' | 'strict' | 'circ' | 'box' | 'dia' | 'act' | 'all' | 'ex'
  | 'top' | 'bot' | 'eq' | 'neq' | '(' | ')' | ',' | '.' | ':' | 'turnstile' | 'newline' | 'end';

export interface Token {
  type: TokenType;
  text: string;
  pos: number; // offset in the source
}

export class SyntaxProblem extends Error {
  pos: number;
  constructor(message: string, pos: number) {
    super(message);
    this.name = 'SyntaxProblem';
    this.pos = pos;
  }
}

// Longest spellings first within each prefix.
const SYMBOLS: [string, TokenType | null][] = [
  ['⥽', 'strict'], ['∘', 'circ'], ['<->', 'iff'], ['<=>', 'iff'], ['↔', 'iff'], ['≡', 'iff'], ['⟷', 'iff'],
  ['->', 'imp'], ['=>', 'imp'], ['→', 'imp'], ['⊃', 'imp'], ['⟶', 'imp'],
  ['<>', 'dia'], ['◇', 'dia'], ['♢', 'dia'], ['⋄', 'dia'],
  ['[]', 'box'], ['□', 'box'], ['◻', 'box'], ['@', 'act'],
  ['|=', 'turnstile'], ['|-', 'turnstile'], ['⊨', 'turnstile'], ['⊢', 'turnstile'], ['∴', 'turnstile'],
  ['_|_', 'bot'], ['⊥', 'bot'], ['⊤', 'top'],
  ['!=', 'neq'], ['≠', 'neq'], ['=', 'eq'],
  ['||', 'or'], ['|', 'or'], ['\\/', 'or'], ['∨', 'or'],
  ['&&', 'and'], ['&', 'and'], ['/\\', 'and'], ['^', 'and'], ['∧', 'and'], ['·', 'and'],
  ['~', 'not'], ['¬', 'not'], ['!', 'not'], ['-', 'not'], ['−', 'not'],
  ['∀', 'all'], ['∃', 'ex'],
  ['(', '('], [')', ')'], ['[', '('], [']', ')'], ['{', '('], ['}', ')'],
  [',', ','], [';', ','], ['.', '.'], [':', ':'],
  ['$', null],
];

const WORDS: Record<string, TokenType> = {
  not: 'not', and: 'and', or: 'or', implies: 'imp', strictly: 'strict', consistent: 'circ', iff: 'iff', box: 'box', dia: 'dia',
  diamond: 'dia', all: 'all', forall: 'all', exists: 'ex', some: 'ex', top: 'top', bot: 'bot',
  therefore: 'turnstile', Therefore: 'turnstile', so: 'turnstile',
  same: 'eq', other: 'neq', must: 'box', can: 'dia', actually: 'act',
};

const LATEX: Record<string, TokenType | null> = {
  neg: 'not', lnot: 'not', land: 'and', wedge: 'and', lor: 'or', vee: 'or', to: 'imp',
  rightarrow: 'imp', supset: 'imp', strictif: 'strict', circ: 'circ', leftrightarrow: 'iff', equiv: 'iff', Box: 'box',
  square: 'box', Diamond: 'dia', lozenge: 'dia', forall: 'all', exists: 'ex', neq: 'neq',
  ne: 'neq', top: 'top', bot: 'bot', models: 'turnstile', vDash: 'turnstile',
  vdash: 'turnstile', therefore: 'turnstile', left: null, right: null, quad: null, qquad: null,
};

const LETTERS = /^[A-Za-z]+/;
const SUFFIX = /^(?:[0-9'′]|_\{?[0-9]+\}?)*/;

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let pos = 0;
  const push = (type: TokenType, text: string, at: number) => tokens.push({ type, text, pos: at });
  while (pos < source.length) {
    const rest = source.slice(pos);
    const c = rest[0];
    if (c === '\n') { push('newline', c, pos); pos++; continue; }
    if (/\s/.test(c)) { pos++; continue; }
    if (c === '#' || c === '%') { // comment to the end of the line
      while (pos < source.length && source[pos] !== '\n') pos++;
      continue;
    }
    if (c === '\\' && rest[1] !== '/') {
      const word = LETTERS.exec(rest.slice(1))?.[0];
      if (word === undefined) {
        // Spacing commands such as \, and \; and line breaks \\.
        if (rest[1] === '\\') push('newline', '\\\\', pos);
        pos += 2;
        continue;
      }
      if (!Object.hasOwn(LATEX, word)) throw new SyntaxProblem(`unknown command \\${word}`, pos);
      const type = LATEX[word];
      if (type !== null) push(type, '\\' + word, pos);
      pos += word.length + 1;
      continue;
    }
    if (rest.startsWith('E!') && rest[2] !== '=') { // the existence predicate of free logic
      push('name', 'E!', pos);
      pos += 2;
      continue;
    }
    const letters = LETTERS.exec(rest)?.[0];
    if (letters !== undefined) {
      // Keywords only at the start of a word, so that Rall is R, a, l, l.
      const inWord = pos > 0 && /[A-Za-z0-9'′]/.test(source[pos - 1]);
      if (!inWord && Object.hasOwn(WORDS, letters)) {
        push(WORDS[letters], letters, pos);
        pos += letters.length;
        continue;
      }
      // Juxtaposed letters are separate names: Rxy is R, x, y.
      const suffix = SUFFIX.exec(rest.slice(1))![0];
      const name = c + suffix.replace(/[_{}]/g, '').replace(/′/g, "'");
      push('name', name, pos);
      pos += 1 + suffix.length;
      continue;
    }
    if (/[0-9]/.test(c)) {
      const digits = /^[0-9]+/.exec(rest)?.[0] ?? c;
      push('name', digits, pos);
      pos += digits.length;
      continue;
    }
    const symbol = SYMBOLS.find(([s]) => rest.startsWith(s));
    if (symbol === undefined) throw new SyntaxProblem(`unexpected character “${c}”`, pos);
    if (symbol[1] !== null) push(symbol[1], symbol[0], pos);
    pos += symbol[0].length;
  }
  push('end', '', source.length);
  return tokens;
}
