/** Hash-consed formulas and terms, so that equality is equality of ids. */
import type { Formula, Term } from '../syntax/ast.ts';

export interface TermNode {
  isVar: boolean;
  name: string;
  args: number[];
}

export interface Node {
  k: Formula['k'];
  name: string; // predicate or bound variable
  args: number[]; // term ids (atom, eq)
  a: number;
  b: number;
}

export class Store {
  nodes: Node[] = [];
  terms: TermNode[] = [];
  #nodeIds = new Map<string, number>();
  #termIds = new Map<string, number>();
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

  node(k: Formula['k'], name = '', args: number[] = [], a = -1, b = -1): number {
    const key = `${k} ${name} ${args.join()} ${a} ${b}`;
    let id = this.#nodeIds.get(key);
    if (id === undefined) {
      id = this.nodes.push({ k, name, args, a, b }) - 1;
      this.#nodeIds.set(key, id);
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
      case 'not': case 'box': case 'dia': return this.node(f.k, '', [], this.intern(f.a));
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
    return result;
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
      case 'all': case 'ex': return { k: n.k, v: n.name, a: this.toFormula(n.a, rename) };
      default: return { k: n.k, a: this.toFormula(n.a, rename), b: this.toFormula(n.b, rename) };
    }
  }
}
