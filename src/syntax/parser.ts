import type { Argument, Formula, Term } from './ast.ts';
import { SyntaxProblem, tokenize } from './lexer.ts';
import type { Token, TokenType } from './lexer.ts';

const BINARY: { type: 'iff' | 'imp' | 'or' | 'and'; right: boolean }[] = [
  { type: 'iff', right: false },
  { type: 'imp', right: true },
  { type: 'or', right: false },
  { type: 'and', right: false },
];

const MAX_DEPTH = 300;

class Parser {
  tokens: Token[];
  i = 0;
  depth = 0;
  /** Variables bound at the current position. */
  bound: string[] = [];
  /** Arity of each predicate and function symbol seen so far. */
  arity: Map<string, number>;

  constructor(tokens: Token[], arity: Map<string, number>) {
    this.tokens = tokens;
    this.arity = arity;
  }

  peek(offset = 0): Token {
    return this.tokens[Math.min(this.i + offset, this.tokens.length - 1)];
  }

  next(): Token {
    const token = this.peek();
    if (token.type !== 'end') this.i++;
    return token;
  }

  fail(message: string, token = this.peek()): never {
    throw new SyntaxProblem(message, token.pos);
  }

  expect(type: TokenType, what: string): Token {
    if (this.peek().type !== type) this.fail(`expected ${what}`);
    return this.next();
  }

  checkArity(kind: 'predicate' | 'function', token: Token, n: number): void {
    const key = `${kind} ${token.text}`;
    const known = this.arity.get(key);
    if (known === undefined) this.arity.set(key, n);
    else if (known !== n) this.fail(`${kind} ${token.text} is used with ${known} and ${n} arguments`, token);
  }

  formula(level = 0): Formula {
    if (level === BINARY.length) return this.unary();
    const { type, right } = BINARY[level];
    let left = this.formula(level + 1);
    let count = 0;
    while (this.peek().type === type) {
      this.next();
      if (++count > MAX_DEPTH) this.fail('formula is too long');
      if (right) {
        if (++this.depth > MAX_DEPTH) this.fail('formula is nested too deeply');
        const rest = this.formula(level);
        this.depth--;
        return { k: type, a: left, b: rest };
      }
      left = { k: type, a: left, b: this.formula(level + 1) };
    }
    return left;
  }

  unary(): Formula {
    if (++this.depth > MAX_DEPTH) this.fail('formula is nested too deeply');
    const result = this.unaryBody();
    this.depth--;
    return result;
  }

  unaryBody(): Formula {
    const token = this.peek();
    switch (token.type) {
      case 'not': case 'box': case 'dia':
        this.next();
        return { k: token.type, a: this.unary() };
      case 'all': case 'ex':
        this.next();
        return this.quantified(token.type, false);
      case 'top': case 'bot':
        this.next();
        return { k: token.type };
      case '(': {
        const q = this.peek(1).type;
        if ((q === 'all' || q === 'ex') && this.peek(2).type === 'name' && this.peek(3).type === ')') {
          this.i += 2; // the style (∀x)Fx
          return this.quantified(q, true);
        }
        this.next();
        const inner = this.formula();
        this.expect(')', '“)”');
        return inner;
      }
      case 'name':
        return this.atom();
      default:
        return this.fail(token.type === 'end' || token.type === 'newline'
          ? 'formula ends too early' : `expected a formula, found “${token.text}”`);
    }
  }

  quantified(k: 'all' | 'ex', parenthesised: boolean): Formula {
    const v = this.expect('name', 'a variable after the quantifier');
    if (!/^[a-z]/.test(v.text)) this.fail('a variable is a lowercase letter', v);
    if (parenthesised) this.expect(')', '“)”');
    if (this.peek().type === '.') this.next();
    this.bound.push(v.text);
    const a = this.unary();
    this.bound.pop();
    return { k, v: v.text, a };
  }

  atom(): Formula {
    const token = this.peek();
    if (/^[0-9]/.test(token.text)) this.fail('expected a formula, found a number');
    if (/^[A-Z]/.test(token.text)) {
      this.next();
      const args: Term[] = [];
      if (this.peek().type === '(' && this.startsTermList()) {
        this.next();
        do args.push(this.term()); while (this.peek().type === ',' && this.next());
        this.expect(')', '“)” after the arguments');
      } else {
        while (this.peek().type === 'name' && /^[a-z]/.test(this.peek().text)) args.push(this.term());
      }
      this.checkArity('predicate', token, args.length);
      return { k: 'atom', name: token.text, args };
    }
    const after = this.peek(1).type;
    if (after === '(' || after === 'eq' || after === 'neq') {
      const left = this.term();
      const op = this.next();
      if (op.type !== 'eq' && op.type !== 'neq') this.fail('expected “=” or “≠” after a term', op);
      const eq: Formula = { k: 'eq', left, right: this.term() };
      return op.type === 'eq' ? eq : { k: 'not', a: eq };
    }
    this.next();
    this.checkArity('predicate', token, 0);
    return { k: 'atom', name: token.text, args: [] };
  }

  /** Distinguishes F(a, b) from a propositional letter followed by a group. */
  startsTermList(): boolean {
    const first = this.peek(1);
    const then = this.peek(2).type;
    return first.type === 'name' && /^[a-z]/.test(first.text) && (then === ',' || then === ')' || then === '(' || then === 'name');
  }

  term(): Term {
    const token = this.expect('name', 'a term');
    if (!/^[a-z]/.test(token.text)) this.fail('a term is a lowercase letter', token);
    if (this.peek().type !== '(') {
      if (this.bound.includes(token.text)) return { k: 'var', name: token.text };
      this.checkArity('function', token, 0);
      return { k: 'fn', name: token.text, args: [] };
    }
    if (++this.depth > MAX_DEPTH) this.fail('term is nested too deeply');
    this.next();
    const args: Term[] = [];
    do args.push(this.term()); while (this.peek().type === ',' && this.next());
    this.expect(')', '“)” after the arguments');
    this.depth--;
    this.checkArity('function', token, args.length);
    return { k: 'fn', name: token.text, args };
  }
}

export function parseFormula(source: string, arity = new Map<string, number>()): Formula {
  const tokens = tokenize(source).filter((t) => t.type !== 'newline');
  const parser = new Parser(tokens, arity);
  const formula = parser.formula();
  if (parser.peek().type !== 'end') parser.fail(`unexpected “${parser.peek().text}”`);
  return formula;
}

interface Line {
  tokens: Token[];
  conclusion: boolean;
}

/** Removes a leading label such as “1.”, “(2)”, “P1:” or “C:”. */
function stripLabel(tokens: Token[]): Line {
  let conclusion = false;
  let start = 0;
  const [a, b, c] = tokens;
  const isNumber = (t: Token | undefined) => t?.type === 'name' && /^[0-9]+$/.test(t.text);
  const closes = (t: Token | undefined) => t?.type === '.' || t?.type === ':' || t?.type === ')';
  if (a?.type === '(' && isNumber(b) && c?.type === ')') start = 3;
  else if (isNumber(a) && closes(b)) start = 2;
  else if (a?.type === 'name' && /^[PC][0-9]*$/.test(a.text) && (b?.type === ':' || b?.type === '.')) {
    start = 2;
    conclusion = a.text.startsWith('C');
  }
  if (tokens[start]?.type === 'turnstile') {
    start++;
    conclusion = true;
  }
  let end = tokens.length;
  while (end > start && (tokens[end - 1].type === '.' || tokens[end - 1].type === ',')) end--; // trailing punctuation
  return { tokens: tokens.slice(start, end), conclusion };
}

/** Parses “P1, P2 ⊨ C” or one formula per line. */
export function parseArgument(source: string, arity = new Map<string, number>()): Argument {
  const tokens = tokenize(source);
  const end = tokens[tokens.length - 1];
  const lines: Token[][] = [[]];
  for (const token of tokens.slice(0, -1)) {
    if (token.type === 'newline') lines.push([]);
    else lines[lines.length - 1].push(token);
  }
  const nonEmpty = lines.filter((l) => l.length > 0).map(stripLabel);
  if (nonEmpty.every((l) => l.tokens.length === 0)) throw new SyntaxProblem('there is no conclusion', end.pos);

  const list = (part: Token[]): Formula[] => {
    if (part.length === 0) return [];
    // Errors at the end of a part point to what follows it, not to the end of the input.
    const following = tokens[tokens.indexOf(part[part.length - 1]) + 1] ?? end;
    const parser = new Parser([...part, { type: 'end', text: '', pos: following.pos }], arity);
    const formulas = [parser.formula()];
    while (parser.peek().type === ',') {
      parser.next();
      formulas.push(parser.formula());
    }
    if (parser.peek().type !== 'end') parser.fail(`unexpected “${parser.peek().text}”`);
    return formulas;
  };

  const all = nonEmpty.flatMap((l) => l.tokens);
  const turnstiles = all.filter((t) => t.type === 'turnstile');
  if (turnstiles.length > 1) throw new SyntaxProblem('more than one turnstile', turnstiles[1].pos);

  let premises: Formula[];
  let conclusions: Formula[];
  if (turnstiles.length === 1) {
    const at = all.indexOf(turnstiles[0]);
    // Lines before an inline turnstile are separate premises.
    const before: Formula[] = [];
    const after: Token[] = [];
    let seen = false;
    for (const line of nonEmpty) {
      const k = line.tokens.indexOf(all[at]);
      if (seen) after.push(...line.tokens);
      else if (k >= 0) {
        seen = true;
        before.push(...list(line.tokens.slice(0, k)));
        after.push(...line.tokens.slice(k + 1));
      } else before.push(...list(line.tokens));
    }
    premises = before;
    conclusions = list(after);
  } else {
    let index = nonEmpty.findIndex((l) => l.conclusion);
    if (index < 0) index = nonEmpty.length - 1;
    premises = nonEmpty.filter((_, i) => i !== index).flatMap((l) => list(l.tokens));
    conclusions = list(nonEmpty[index].tokens);
  }
  if (conclusions.length !== 1) {
    throw new SyntaxProblem(conclusions.length === 0 ? 'there is no conclusion' : 'there is more than one conclusion', end.pos);
  }
  return { premises, conclusion: conclusions[0] };
}
