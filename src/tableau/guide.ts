/**
 * Chooses the next step of a branch by the model the branch describes so far: what is
 * written on it holds, and no atom holds that is not written. Only lines this model is at
 * odds with need work. The guide decides nothing but the order of the steps, so a mistake
 * here can cost time but cannot make a verdict wrong.
 */
import { EXISTS } from '../syntax/ast.ts';
import { Memo } from './lines.ts';
import type { Prover } from './prover.ts';
import { alternatives, idOf, keyOf, signOf } from './state.ts';
import type { State, Task } from './state.ts';

/**
 * How much less urgent a witness is while something happens to fit. That may be another
 * individual or world every time, so the witness must not be put off for ever.
 */
const LATER = 3;

export class Guide {
  #p: Prover;
  #s!: State; // the branch asked about
  #truth = new Memo();
  #counts = new Memo();
  #individuals: number[][] = [];
  /** How many branchings on each formula (see Store.origin) mattered and how many did not. */
  #useful = new Map<number, number>();
  #idle = new Map<number, number>();
  #best = Infinity;
  #task: Task | null = null;
  /** Whether the model fits every line of the branch last asked about. */
  fits = false;

  constructor(prover: Prover) {
    this.#p = prover;
  }

  /** To be told whether a branching on this formula was needed to close its branches. */
  learn(origin: number, needed: boolean): void {
    const counts = needed ? this.#useful : this.#idle;
    counts.set(origin, (counts.get(origin) ?? 0) + 1);
  }

  /** The most urgent step, or null if nothing is left to do. */
  next(s: State): Task | null {
    this.#s = s;
    this.#truth.clear();
    this.#counts.clear();
    this.#individuals = [];
    this.#best = Infinity;
    this.#task = null;
    this.fits = true;
    this.#branchings();
    if (this.#best > 0) this.#instances();
    if (this.#best > 0) this.#witnesses();
    return this.#task;
  }

  #offer(rank: number, task: Task): void {
    if (rank >= this.#best) return;
    this.#best = rank;
    this.#task = task;
  }

  #branchings(): void {
    this.#s.beta.forEach(({ w, key }, i) => {
      const sides = alternatives(this.#p.store, key);
      if (sides.some((side) => side.every(([x, sign]) => this.#holds(w, x) === sign))) return;
      this.fits = false;
      let branches = 0;
      for (const side of sides) branches += side.reduce((n, [x, sign]) => n * this.#branches(w, x, sign), 1);
      this.#offer(this.#rank(w, idOf(key), branches), { t: 'split', beta: i });
    });
  }

  #instances(): void {
    const p = this.#p;
    const s = this.#s;
    const blocked = p.blockers(s);
    for (const { w, key, done } of s.gamma) {
      if (blocked[w] !== null) continue;
      const seen = new Set(done.map((t) => s.classOf(t)));
      for (const t of this.#individualsAt(w)) {
        if (!seen.has(s.classOf(t))) this.#instance(w, key, p.store.instance(idOf(key), t), [t]);
        if (this.#best === 0) return;
      }
    }
  }

  /** Offers the instance of line `key` that the terms yield, or all of its own if it is universal itself. */
  #instance(w: number, key: number, id: number, terms: number[]): void {
    const { store, functions, lines } = this.#p;
    const sign = signOf(key);
    if (lines.has(w, keyOf(id, sign))) return;
    const n = store.nodes[id];
    if (n.k === (sign ? 'all' : 'ex')) {
      for (const t of this.#individualsAt(w)) this.#instance(w, key, store.instance(id, t), [...terms, t]);
      return;
    }
    if (this.#holds(w, id) !== sign) this.fits = false;
    // About a term that is not on the branch yet, such as f(a), the model is silent.
    else if (!functions || store.ground(id).every((t) => this.#s.termSet.has(t))) return;
    this.#offer(this.#rank(w, id, this.#branches(w, id, sign)), { t: 'all', w, key, terms });
  }

  #witnesses(): void {
    const p = this.#p;
    const s = this.#s;
    const blocked = p.blockers(s);
    const offer = (found: boolean, rank: number, task: Task) => {
      if (!found) this.fits = false;
      this.#offer(rank + (found ? LATER : 0), task);
    };
    s.worlds.forEach((world, w) => {
      if (blocked[w] !== null) return;
      for (const key of world.delta) {
        if (p.termWitnessed(s, w, key)) continue;
        const found = this.#individualsAt(w).some((t) => this.#holds(w, p.store.instance(idOf(key), t)) === signOf(key));
        offer(found, p.store.age(idOf(key)) + w, { t: 'exists', w, key });
      }
      for (const key of world.pi) {
        if (p.worldWitnessed(s, blocked, w, key)) continue;
        const { a } = p.store.nodes[idOf(key)];
        const sign = signOf(key);
        const found = [...s.relation.succ[w]].some((v) => blocked[v] !== 'indirect' && this.#holds(v, a) === sign);
        offer(found, this.#ahead(world.nu, a, sign) === 0 ? 0 : p.store.age(idOf(key)) + w, { t: 'world', w, key });
      }
    });
  }

  /**
   * How soon to write a line; a lower number is sooner. First come lines that close the
   * branch at once. Otherwise few branches, old terms and early worlds are better, and
   * worst are formulas that have mostly branched in vain.
   */
  #rank(w: number, id: number, branches: number): number {
    if (branches === 0) return 0;
    const { store } = this.#p;
    const origin = store.origin(id);
    const idle = this.#idle.get(origin) ?? 0;
    const waste = idle / (idle + (this.#useful.get(origin) ?? 0) + 5);
    return Math.min(branches, 4) + store.age(id) + w + 40 * waste;
  }

  /** One term for each individual over which quantifiers range at w. */
  #individualsAt(w: number): number[] {
    return (this.#individuals[w] ??= this.#s.distinct(this.#p.range(this.#s, w)));
  }

  /** A literal of this sign that says the same as the atom, its terms being equal. */
  #written(w: number, id: number, sign: boolean): boolean {
    const s = this.#s;
    if (s.equations.length === 0) return false; // it would be the atom itself
    const { nodes } = this.#p.store;
    const { name, args } = nodes[id];
    return s.literals.some((l) => l.w === w && l.sign === sign && nodes[l.id].name === name
      && s.sameAll(args, nodes[l.id].args));
  }

  #holds(w: number, id: number): boolean {
    const { lines } = this.#p;
    if (lines.has(w, keyOf(id, true))) return true;
    if (lines.has(w, keyOf(id, false))) return false;
    const known = this.#truth.get(w, id);
    if (known !== undefined) return known === 1;
    const result = this.#evaluate(w, id);
    this.#truth.set(w, id, result ? 1 : 0);
    return result;
  }

  #evaluate(w: number, id: number): boolean {
    const p = this.#p;
    const s = this.#s;
    const n = p.store.nodes[id];
    const instance = (t: number) => this.#holds(w, p.store.instance(id, t));
    switch (n.k) {
      case 'top': return true;
      case 'bot': return false;
      case 'atom': return n.name === EXISTS
        ? s.worlds[w].here.some((t) => s.classOf(t) === s.classOf(n.args[0]))
        : this.#written(w, id, true);
      case 'eq': return s.classOf(n.args[0]) === s.classOf(n.args[1]);
      case 'not': return !this.#holds(w, n.a);
      case 'and': return this.#holds(w, n.a) && this.#holds(w, n.b);
      case 'or': return this.#holds(w, n.a) || this.#holds(w, n.b);
      case 'imp': return !this.#holds(w, n.a) || this.#holds(w, n.b);
      case 'iff': return this.#holds(w, n.a) === this.#holds(w, n.b);
      case 'box': return [...s.relation.succ[w]].every((v) => this.#holds(v, n.a));
      case 'dia': return [...s.relation.succ[w]].some((v) => this.#holds(v, n.a));
      case 'act': return this.#holds(s.relation.find(0), n.a);
      case 'all': return this.#individualsAt(w).every(instance);
      case 'ex': return this.#individualsAt(w).some(instance);
    }
  }

  /** In how many branches, roughly and up to 7, the branch continues once the line is written. */
  #branches(w: number, id: number, sign: boolean): number {
    const { lines } = this.#p;
    const key = keyOf(id, sign);
    if (lines.has(w, key ^ 1)) return 0;
    if (lines.has(w, key)) return 1;
    let result = this.#counts.get(w, key);
    if (result === undefined) this.#counts.set(w, key, (result = Math.min(7, this.#count(w, id, sign))));
    return result;
  }

  #count(w: number, id: number, sign: boolean): number {
    const p = this.#p;
    const s = this.#s;
    const n = p.store.nodes[id];
    switch (n.k) {
      case 'atom': return (sign ? this.#written(w, id, false) : this.#holds(w, id)) ? 0 : 1;
      case 'eq': {
        const [a, b] = n.args.map((t) => s.classOf(t));
        if (!sign) return a === b ? 0 : 1;
        return s.differ.some((d) => {
          const [x, y] = [s.classOf(d.s), s.classOf(d.t)];
          return (x === a && y === b) || (x === b && y === a);
        }) ? 0 : 1;
      }
      case 'act': return this.#branches(s.relation.find(0), n.a, sign);
      case 'box': case 'dia':
        if ((n.k === 'box') !== sign) return Math.min(1, this.#ahead(s.worlds[w].nu, n.a, sign));
        return [...s.relation.succ[w]].reduce((product, v) => product * this.#branches(v, n.a, sign), 1);
      case 'all': case 'ex':
        if ((n.k === 'all') !== sign) return 1;
        return this.#individualsAt(w).every((t) => this.#branches(w, p.store.instance(id, t), sign) > 0) ? 1 : 0;
      default: return this.#combine(id, sign, (x, xSign) => this.#branches(w, x, xSign));
    }
  }

  /** The same for a line of a new world, of which only the necessities are known. */
  #ahead(nu: number[], id: number, sign: boolean): number {
    const { nodes } = this.#p.store;
    for (const key of nu) if (nodes[idOf(key)].a === id) return signOf(key) === sign ? 1 : 0;
    return ['atom', 'eq', 'box', 'dia', 'act', 'all', 'ex'].includes(nodes[id].k) ? 1
      : this.#combine(id, sign, (x, xSign) => this.#ahead(nu, x, xSign));
  }

  /** Adds up the branches of a disjunction, multiplies those of a conjunction. */
  #combine(id: number, sign: boolean, count: (id: number, sign: boolean) => number): number {
    const { k, a, b } = this.#p.store.nodes[id];
    switch (k) {
      case 'top': return sign ? 1 : 0;
      case 'bot': return sign ? 0 : 1;
      case 'not': return count(a, !sign);
      case 'and': return sign ? count(a, true) * count(b, true) : count(a, false) + count(b, false);
      case 'or': return sign ? count(a, true) + count(b, true) : count(a, false) * count(b, false);
      case 'imp': return sign ? count(a, false) + count(b, true) : count(a, true) * count(b, false);
      default: return count(a, true) * count(b, sign) + count(a, false) * count(b, !sign);
    }
  }
}
