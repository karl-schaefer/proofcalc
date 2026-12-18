/** Hash-consed formulas and terms, so that equality is equality of ids. */
import type { Formula, Term } from '../syntax/ast.ts';
import { actually } from '../syntax/ast.ts';

export interface TermNode {
  isVar: boolean;
  name: string;
  args: number[];
}

export interface Node {
  k: Formula['k'] | 'act'; // act: @, true at a world if its part is true at world 0
  name: string; // predicate or bound variable
  args: number[]; // term ids (atom, eq)
  a: number;
  b: number;
}

export class Store {
  nodes: Node[] = [];
  terms: TermNode[] = [];
  #atomIds = new Map<number | string, number>();
  #nodeIds: Record<string, Map<number | string, number>> = {}; // by operator and variable, then by parts
  #termIds = new Map<string, number>();
  #instances: number[][] = [];
  #ages: number[] = [];
  #ground: number[][] = [];
  #origin = new Map<number, number>();
  #generation = new Map<number, number>();
  #substituted = new Map<string, Map<number, number>>(); // by variable, then by formula and term

  term(isVar: boolean, name: string, args: number[] = []): number {
    const key = `${isVar ? '?' : ''}${name}(${args.join()})`;
    let id = this.#termIds.get(key);
    if (id === undefined) {
      id = this.terms.push({ isVar, name, args }) - 1;
      this.#termIds.set(key, id);
    }
    return id;
  }

  node(k: Node['k'], name = '', args: number[] = [], a = -1, b = -1): number {
    // Formulas without terms are by far the most frequent; numbers make faster keys than strings.
    const ids = args.length > 0 ? this.#atomIds : (this.#nodeIds[k + name] ??= new Map<number | string, number>());
    const key = args.length > 0 ? `${k} ${name} ${args.join()}` : (a + 1) * 2 ** 26 + b + 1;
    let id = ids.get(key);
    if (id === undefined) {
      id = this.nodes.push({ k, name, args, a, b }) - 1;
      ids.set(key, id);
    }
    return id;
  }

  internTerm(t: Term): number {
    return t.k === 'var' ? this.term(true, t.name) : this.term(false, t.name, t.args.map((x) => this.internTerm(x)));
  }

  intern(f: Formula): number {
    switch (f.k) {
      case 'atom': return this.node('atom', f.name, f.args.map((t) => this.internTerm(t)));
      case 'eq': return this.node('eq', '', [this.internTerm(f.left), this.internTerm(f.right)]);
      case 'top': case 'bot': return this.node(f.k);
      case 'not': case 'box': case 'dia': return this.node(f.k !== 'not' && f.actual ? 'act' : f.k, '', [], this.intern(f.a));
      case 'all': case 'ex': return this.node(f.k, f.v, [], this.intern(f.a));
      default: return this.node(f.k, '', [], this.intern(f.a), this.intern(f.b));
    }
  }

  #substituteTerm(t: number, v: string, by: number): number {
    const node = this.terms[t];
    if (node.isVar) return node.name === v ? by : t;
    if (node.args.length === 0) return t;
    return this.term(false, node.name, node.args.map((x) => this.#substituteTerm(x, v, by)));
  }

  /** The formula of which this one is an instance, by one or more substitutions. */
  origin(id: number): number {
    return this.#origin.get(id) ?? id;
  }

  /** Replaces the free occurrences of variable v by the ground term `by`. */
  substitute(id: number, v: string, by: number): number {
    let memo = this.#substituted.get(v);
    if (!memo) this.#substituted.set(v, (memo = new Map()));
    const key = id * 2 ** 26 + by;
    const known = memo.get(key);
    if (known !== undefined) return known;
    const n = this.nodes[id];
    let result = id;
    if (!((n.k === 'all' || n.k === 'ex') && n.name === v)) {
      const args = n.args.map((t) => this.#substituteTerm(t, v, by));
      const a = n.a < 0 ? -1 : this.substitute(n.a, v, by);
      const b = n.b < 0 ? -1 : this.substitute(n.b, v, by);
      result = this.node(n.k, n.name, args, a, b);
    }
    memo.set(key, result);
    if (result !== id && !this.#origin.has(result)) this.#origin.set(result, this.origin(id));
    return result;
  }

  /** A constant introduced as the witness of a formula. */
  constant(name: string, source: number): number {
    const id = this.term(false, name);
    this.#generation.set(id, 1 + (source < 0 ? 0 : this.age(source)));
    return id;
  }

  /** How many steps of introducing constants or applying functions lead to its youngest term. */
  age(id: number): number {
    const known = this.#ages[id];
    if (known !== undefined) return known;
    const n = this.nodes[id];
    const term = (t: number): number => {
      const { args } = this.terms[t];
      return args.length > 0 ? 1 + Math.max(...args.map(term)) : this.#generation.get(t) ?? 0;
    };
    const age = Math.max(0, ...n.args.map(term), n.a < 0 ? 0 : this.age(n.a), n.b < 0 ? 0 : this.age(n.b));
    return (this.#ages[id] = age);
  }

  /** The terms without variables in a formula; their parts are not listed. */
  ground(id: number): number[] {
    const known = this.#ground[id];
    if (known !== undefined) return known;
    const found = new Set<number>();
    const isGround = (t: number): boolean => !this.terms[t].isVar && this.terms[t].args.every(isGround);
    const add = (t: number) => {
      if (isGround(t)) found.add(t);
      else this.terms[t].args.forEach(add);
    };
    const n = this.nodes[id];
    n.args.forEach(add);
    for (const part of [n.a, n.b]) if (part >= 0) this.ground(part).forEach((t) => found.add(t));
    return (this.#ground[id] = [...found]);
  }

  /** Whether the variable occurs in the term. */
  mentions(t: number, v: string): boolean {
    const { isVar, name, args } = this.terms[t];
    return (isVar && name === v) || args.some((x) => this.mentions(x, v));
  }

  /** The instance of a quantified formula for a term without variables. */
  instance(id: number, t: number): number {
    const { a, name } = this.nodes[id];
    return ((this.#instances[id] ??= [])[t] ??= this.substitute(a, name, t));
  }

  toTerm(id: number, rename: (name: string) => string = (s) => s): Term {
    const t = this.terms[id];
    if (t.isVar) return { k: 'var', name: t.name };
    return { k: 'fn', name: rename(t.name), args: t.args.map((x) => this.toTerm(x, rename)) };
  }

  toFormula(id: number, rename: (name: string) => string = (s) => s): Formula {
    const n = this.nodes[id];
    switch (n.k) {
      case 'atom': return { k: 'atom', name: n.name, args: n.args.map((t) => this.toTerm(t, rename)) };
      case 'eq': return { k: 'eq', left: this.toTerm(n.args[0], rename), right: this.toTerm(n.args[1], rename) };
      case 'top': case 'bot': return { k: n.k };
      case 'not': case 'box': case 'dia': return { k: n.k, a: this.toFormula(n.a, rename) };
      case 'act': return actually(this.toFormula(n.a, rename));
      case 'all': case 'ex': return { k: n.k, v: n.name, a: this.toFormula(n.a, rename) };
      default: return { k: n.k, a: this.toFormula(n.a, rename), b: this.toFormula(n.b, rename) };
    }
  }
}
