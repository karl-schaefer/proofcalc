import type { Argument, Formula, Term } from './ast.ts';
import { actually, consistent } from './ast.ts';
import { SyntaxProblem, tokenize } from './lexer.ts';
import type { Token, TokenType } from './lexer.ts';

// A ⥽ B, strict implication (C. I. Lewis), is read as □(A → B); it binds less tightly than →.
const BINARY: { type: 'iff' | 'strict' | 'imp' | 'or' | 'and'; right: boolean }[] = [
  { type: 'iff', right: false },
  { type: 'strict', right: true },
  { type: 'imp', right: true },
  { type: 'or', right: false },
  { type: 'and', right: false },
];

const binary = (type: (typeof BINARY)[number]['type'], a: Formula, b: Formula): Formula =>
  type === 'strict' ? { k: 'box', a: { k: 'imp', a, b } } : { k: type, a, b };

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
        return binary(type, left, rest);
      }
      left = binary(type, left, this.formula(level + 1));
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
      case 'act':
        this.next();
        return actually(this.unary());
      case 'circ':
        this.next();
        return consistent(this.unary());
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
  const end = tokens.at(-1)!;
  const rows: Token[][] = [[]];
  for (const token of tokens.slice(0, -1)) {
    if (token.type === 'newline') rows.push([]);
    else rows.at(-1)!.push(token);
  }
  const lines = rows.filter((row) => row.length > 0).map(stripLabel);
  if (lines.every((l) => l.tokens.length === 0)) throw new SyntaxProblem('there is no conclusion', end.pos);

  /** Formulas separated by commas. */
  const list = (part: Token[]): Formula[] => {
    if (part.length === 0) return [];
    // Errors at the end of a part point to what follows it, not to the end of the input.
    const { pos } = tokens[tokens.indexOf(part.at(-1)!) + 1] ?? end;
    const parser = new Parser([...part, { type: 'end', text: '', pos }], arity);
    const formulas = [parser.formula()];
    while (parser.peek().type === ',') {
      parser.next();
      formulas.push(parser.formula());
    }
    if (parser.peek().type !== 'end') parser.fail(`unexpected “${parser.peek().text}”`);
    return formulas;
  };

  const isTurnstile = (t: Token) => t.type === 'turnstile';
  const turnstiles = lines.flatMap((l) => l.tokens).filter(isTurnstile);
  if (turnstiles.length > 1) throw new SyntaxProblem('more than one turnstile', turnstiles[1].pos);

  let premises: Formula[];
  let conclusions: Formula[];
  if (turnstiles.length === 1) {
    // Whatever stands before it is a premise, over several lines if need be.
    const at = lines.findIndex((l) => l.tokens.some(isTurnstile));
    const row = lines[at].tokens;
    const k = row.findIndex(isTurnstile);
    premises = [...lines.slice(0, at).map((l) => l.tokens), row.slice(0, k)].flatMap(list);
    conclusions = list([...row.slice(k + 1), ...lines.slice(at + 1).flatMap((l) => l.tokens)]);
  } else {
    const marked = lines.findIndex((l) => l.conclusion);
    const at = marked < 0 ? lines.length - 1 : marked;
    premises = lines.filter((_, i) => i !== at).flatMap((l) => list(l.tokens));
    conclusions = list(lines[at].tokens);
  }
  if (conclusions.length === 0) throw new SyntaxProblem('there is no conclusion', end.pos);
  if (conclusions.length > 1) {
    throw new SyntaxProblem(turnstiles.length > 0 ? 'there is more than one conclusion' : 'put ⊨ before the conclusion', end.pos);
  }
  return { premises, conclusion: conclusions[0] };
}
