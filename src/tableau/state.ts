/**
 * The state of one branch, except its lines, which are in lines.ts. A branching copies it;
 * so nothing that two copies share may be changed, only replaced.
 */
import { congruence } from './congruence.ts';
import type { Relation } from './frame.ts';
import type { Store } from './store.ts';
import type { Deps, TraceNode } from './types.ts';

/** A signed formula as one number: 2 * its id, + 1 if it is true. */
export const keyOf = (id: number, sign: boolean): number => 2 * id + (sign ? 1 : 0);
export const idOf = (key: number): number => key >> 1;
export const signOf = (key: number): boolean => (key & 1) === 1;

/** The alternatives into which a line branches, each a list of formulas with signs. */
export function alternatives(store: Store, key: number): [number, boolean][][] {
  const { k, a, b } = store.nodes[idOf(key)];
  switch (k) {
    case 'and': return [[[a, false]], [[b, false]]];
    case 'or': return [[[a, true]], [[b, true]]];
    case 'imp': return [[[a, false]], [[b, true]]];
    default: return signOf(key) ? [[[a, true], [b, true]], [[a, false], [b, false]]] : [[[a, true], [b, false]], [[a, false], [b, true]]];
  }
}

export interface World {
  dep: Deps; // why the world exists
  parent: number;
  keys: number[]; // its lines
  nu: number[]; // lines about all worlds it sees
  pi: number[]; // lines that ask for a world
  delta: number[]; // lines that ask for an individual
  here: number[]; // terms that exist at it; unused with constant domains
}

/** A line still to be written. */
export interface Pending { w: number; key: number; rule: string; from: number[]; dep: Deps }

export type Task =
  | { t: 'world'; w: number; key: number }
  | { t: 'exists'; w: number; key: number | null } // null: any individual will do
  | { t: 'serial'; w: number }
  /** Frame rules about two arrows from w (.2, .3) or one (C4). */
  | { t: 'converge'; w: number; u: number; v: number }
  | { t: 'connect'; w: number; u: number; v: number }
  | { t: 'dense'; w: number; v: number }
  /** An instance of a universal line, its instance in turn, and so on for each term. */
  | { t: 'all'; w: number; key: number; terms: number[] }
  | { t: 'split'; beta: number }
  | { t: 'settle' }; // finite pass: the next loose term

interface Literal { w: number; id: number; sign: boolean; dep: Deps }
interface Equation { s: number; t: number; dep: Deps }

export class State {
  store: Store;
  relation: Relation;
  node: TraceNode | null;

  worlds: World[] = [];
  add: Pending[] = [];
  addHead = 0;
  beta: { w: number; key: number }[] = []; // lines that branch
  gamma: { w: number; key: number; done: number[] }[] = []; // universal lines and their terms so far
  agenda: Task[] = [];
  agendaHead = 0;
  then: Task | null = null; // the rest of an instance of several universal quantifiers
  terms: number[] = [];
  termSet = new Set<number>();
  elements: number[] = []; // finite pass: the terms that stand for the individuals
  loose: number[] = []; // finite pass: terms not yet known to stand for one of them
  literals: Literal[] = [];
  equations: Equation[] = [];
  differ: Equation[] = [];
  #classes = new Map<number, number>(); // empty as long as there are no equations
  level = 0; // number of branch points above this branch
  /** Why the worlds of a cluster logic exist: there one arrow can follow from any world. */
  clusterDep: Deps = 0n;
  /** Trace: the line of each arrow, by "from,to". */
  arrowLines = new Map<string, number>();
  count = 0; // lines on the branch
  clash: Deps | null = null; // what a contradiction depends on

  constructor(store: Store, relation: Relation, node: TraceNode | null) {
    this.store = store;
    this.relation = relation;
    this.node = node;
  }

  clone(): State {
    const copy = new State(this.store, this.relation.clone(), this.node);
    copy.worlds = this.worlds.map(({ dep, parent, keys, nu, pi, delta, here }) => ({
      dep, parent, keys: [...keys], nu: [...nu], pi: [...pi], delta: [...delta], here: [...here],
    }));
    copy.add = this.add.slice(this.addHead);
    copy.beta = [...this.beta];
    copy.gamma = [...this.gamma];
    copy.agenda = this.agenda.slice(this.agendaHead);
    copy.then = this.then;
    copy.terms = [...this.terms];
    copy.termSet = new Set(this.termSet);
    copy.elements = [...this.elements];
    copy.loose = [...this.loose];
    copy.literals = [...this.literals];
    copy.equations = [...this.equations];
    copy.differ = [...this.differ];
    copy.#classes = this.#classes; // replaced as a whole
    copy.level = this.level;
    copy.clusterDep = this.clusterDep;
    if (this.node) copy.arrowLines = new Map(this.arrowLines);
    copy.count = this.count;
    copy.clash = this.clash;
    return copy;
  }

  /** The bit of the branch point directly above. */
  get bit(): Deps {
    return this.level === 0 ? 0n : 1n << BigInt(this.level);
  }

  /** This branch becomes the first of n. */
  split(n: number): State[] {
    if (n === 1) return [this];
    this.level++;
    const states = [this as State, ...Array.from({ length: n - 1 }, () => this.clone())];
    const parent = this.node;
    if (parent) {
      parent.status = 'split';
      for (const state of states) {
        state.node = { lines: [], children: [], status: 'unfinished' };
        parent.children.push(state.node);
      }
    }
    return states;
  }

  // ----- literals and identity -----

  classOf(t: number): number {
    return this.equations.length === 0 ? t : this.#classes.get(t) ?? t;
  }

  same(a: number, b: number): boolean {
    return a === b || this.classOf(a) === this.classOf(b);
  }

  sameAll(a: number[], b: number[]): boolean {
    return a.every((t, i) => this.same(t, b[i]));
  }

  /** One of the terms for each individual they stand for. */
  distinct(terms: number[]): number[] {
    if (this.equations.length === 0) return terms;
    const seen = new Set<number>();
    return terms.filter((t) => seen.size < seen.add(this.classOf(t)).size);
  }

  /** To be called for every new term after its parts. */
  addTerm(t: number): void {
    this.termSet.add(t);
    this.terms.push(t);
    if (this.equations.length > 0) this.#merge();
  }

  addEquation(s: number, t: number, dep: Deps): void {
    this.equations.push({ s, t, dep });
    this.#merge();
  }

  addDifference(s: number, t: number, dep: Deps): void {
    if (this.same(s, t)) this.clash = dep | this.whyEqual([s], [t]);
    this.differ.push({ s, t, dep });
  }

  addLiteral(literal: Literal): void {
    const { nodes } = this.store;
    const { name, args } = nodes[literal.id];
    for (const l of this.literals) {
      if (l.w !== literal.w || l.sign === literal.sign) continue;
      const other = nodes[l.id];
      if (other.name === name && this.sameAll(args, other.args)) this.clash = literal.dep | l.dep | this.whyEqual(args, other.args);
    }
    this.literals.push(literal);
  }

  /** Brings the classes up to date; then any two literals may have come to contradict each other. */
  #merge(): void {
    this.#classes = congruence(this.store, this.terms, this.equations);
    const differ = this.differ.find((d) => this.same(d.s, d.t));
    if (differ) this.clash = differ.dep | this.whyEqual([differ.s], [differ.t]);
    const { nodes } = this.store;
    const content = ({ w, id }: Literal) => `${w} ${nodes[id].name} ${nodes[id].args.map((t) => this.classOf(t)).join()}`;
    const positive = new Map(this.literals.filter((l) => l.sign).map((l) => [content(l), l]));
    const negative = this.literals.find((l) => !l.sign && positive.has(content(l)));
    if (negative) {
      const other = positive.get(content(negative))!;
      this.clash = negative.dep | other.dep | this.whyEqual(nodes[negative.id].args, nodes[other.id].args);
    }
  }

  /** What the identity of the terms, one by one, depends on: as few equations as possible. */
  whyEqual(a: number[], b: number[]): Deps {
    if (a.every((t, i) => t === b[i])) return 0n;
    const follows = (equations: Equation[]) => {
      const classes = congruence(this.store, this.terms, equations);
      return a.every((t, i) => classes.get(t) === classes.get(b[i]));
    };
    let used = this.equations;
    for (let i = used.length - 1; i >= 0; i--) {
      const fewer = used.filter((_, j) => j !== i);
      if (follows(fewer)) used = fewer;
    }
    return used.reduce((dep, e) => dep | e.dep, 0n);
  }
}
