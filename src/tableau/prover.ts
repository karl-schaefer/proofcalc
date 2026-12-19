/**
 * Signed, labelled tableau (docs/spec/rules.md): a depth-first search over branches, each
 * worked on until it closes, is open and complete, or exceeds a limit. This file has the
 * rules and the loop that applies them.
 */
import { EXISTS } from '../syntax/ast.ts';
import type { Formula } from '../syntax/ast.ts';
import type { FrameCondition, Domains } from '../logics.ts';
import { aboutExistence, signature } from '../syntax/inspect.ts';
import { Relation } from './frame.ts';
import { Guide } from './guide.ts';
import { Lines } from './lines.ts';
import { Points } from './points.ts';
import { alternatives, idOf, keyOf, signOf, State } from './state.ts';
import type { Pending, Task } from './state.ts';
import { Store } from './store.ts';
import { DEFAULT_LIMITS, TIME_UP } from './types.ts';
import type { Blocked, Branch, Deps, Limits, Options, Result, TraceLine, TraceNode } from './types.ts';

/** The search as a whole must end. */
class SearchLimit extends Error {}

/** A branch exceeded one of its limits; others can still be searched. No Error, as recording the stack is slow. */
class BranchLimit {
  reason: string;
  constructor(reason: string) {
    this.reason = reason;
  }
}

/** How often a search asks whether an unfinished branch already has a model. */
const TRIES = 20;

export class Prover {
  store = new Store();
  lines = new Lines();
  functions: boolean;
  domains: Domains;
  #empty: boolean;
  #serious: boolean;
  #premises: number[];
  #conclusion: number | null;
  #conditions: FrameCondition[];
  #global: boolean;
  #limits: Limits;
  #maxDomain: number | undefined;
  #maxWorlds: number | undefined;
  #convergent: boolean;
  #connected: boolean;
  #dense: boolean;
  #functional: boolean;
  #accept: Options['accept'];
  #trace: TraceNode | undefined;
  /** All worlds but perhaps the first see each other; with an equivalence, the first as well. */
  #cluster: boolean;
  #equivalence: boolean;
  #blocking: boolean;
  #equalityBlocking: boolean;
  #guide: Guide | null;
  #points: Points;
  #deadline: number;
  #steps = 0;
  #written = 0;
  #recorded = 0;
  #tries = 0;
  #constants = 0;
  #names = new Map<string, string>(); // of introduced constants, for readers
  #reserved: Set<string>;

  constructor(premises: Formula[], conclusion: Formula | null, options: Options) {
    const formulas = conclusion ? [...premises, conclusion] : premises;
    const { funcs } = signature(formulas);
    this.functions = [...funcs.values()].some((arity) => arity > 0);
    this.#reserved = new Set(funcs.keys());
    this.domains = formulas.some(aboutExistence) ? options.domains ?? 'constant' : 'constant';
    this.#empty = this.domains !== 'constant' && options.empty === true;
    this.#serious = this.domains !== 'constant' && options.serious === true;
    this.#premises = premises.map((p) => this.store.intern(p));
    this.#conclusion = conclusion && this.store.intern(conclusion);
    this.#conditions = options.conditions ?? [];
    this.#global = options.global ?? false;
    this.#limits = { ...DEFAULT_LIMITS, ...options.limits };
    this.#maxDomain = options.maxDomain;
    this.#maxWorlds = options.maxWorlds;
    this.#accept = options.accept;
    this.#trace = options.trace ? { lines: [], children: [], status: 'unfinished' } : undefined;

    const has = (c: FrameCondition) => this.#conditions.includes(c);
    this.#cluster = has('euclidean') || (has('symmetric') && has('transitive'));
    this.#equivalence = this.#cluster && has('reflexive');
    [this.#convergent, this.#connected, this.#dense, this.#functional] = (['convergent', 'connected', 'dense', 'functional'] as const).map(has);
    // Rules that make worlds need blocking to end; the finite pass ends because worlds are few.
    this.#blocking = !this.#cluster && options.maxWorlds === undefined
      && (has('transitive') || (this.#global && premises.length > 0) || this.#convergent || this.#dense);
    this.#equalityBlocking = has('symmetric') || this.domains === 'shrinking';

    this.#guide = options.guided ? new Guide(this) : null;
    this.#points = new Points(this.lines, (origin, needed) => this.#guide?.learn(origin, needed));
    this.#deadline = Date.now() + this.#limits.ms;
  }

  // ----- the search -----

  run(): Result {
    const trace = this.#trace;
    let limit: string | null = null; // why a branch was given up
    try {
      for (let branch: State | null = this.#root(); branch !== null;) {
        let conflict: Deps;
        try {
          const result = this.#expand(branch);
          if (result === 'open') return { status: 'open', branch: this.#snapshot(branch), trace };
          conflict = result;
        } catch (e) {
          if (!(e instanceof BranchLimit)) throw e;
          limit = e.reason;
          // Nothing is known about this branch: depend on every branch point above it.
          conflict = (1n << BigInt(branch.level + 1)) - 2n;
        }
        branch = this.#points.backjump(conflict);
      }
    } catch (e) {
      if (e instanceof SearchLimit) return { status: 'unknown', reason: e.message, trace };
      if (e instanceof RangeError) return { status: 'unknown', reason: 'the problem is too large', trace };
      if (e instanceof BranchLimit) return { status: 'unknown', reason: e.reason, trace };
      throw e;
    }
    return limit === null ? { status: 'closed', trace } : { status: 'unknown', reason: limit, trace };
  }

  #root(): State {
    const s = new State(this.store, new Relation(this.#conditions), this.#trace ?? null);
    const w = this.#newWorld(s, 0, 0n); // writes the premises itself when they are global
    if (!this.#global) for (const p of this.#premises) this.#put(s, w, p, true, 'premise', [], 0n);
    if (this.#conclusion !== null) this.#put(s, w, this.#conclusion, false, 'negated conclusion', [], 0n);
    return s;
  }

  /** Works on a branch until it is open, or closes: then it says what the contradiction depends on. */
  #expand(s: State): Deps | 'open' {
    for (;;) {
      if ((++this.#steps & 127) === 0 && Date.now() > this.#deadline) throw new SearchLimit(TIME_UP);
      if (this.#written > this.#limits.totalLines) throw new SearchLimit('size limit reached');
      if (s.clash !== null) {
        if (s.node) s.node.status = 'closed';
        return s.clash;
      }
      if (s.addHead < s.add.length) {
        this.#write(s, s.add[s.addHead++]);
        continue;
      }
      s.add = [];
      s.addHead = 0;
      const task = this.#next(s);
      if (task === 'open') return 'open';
      this.#perform(s, task);
    }
  }

  /** What to do once all lines are written. */
  #next(s: State): Task | 'open' {
    if (s.then) return s.then;
    if (this.#guide) {
      if (s.loose.length > 0) return { t: 'settle' };
      const task = this.#guide.next(s);
      if (this.#guide.fits && this.#accepted(s)) return 'open';
      if (task) return task;
    }
    const split = this.#branching(s);
    if (split) return split;
    if (s.loose.length > 0) return { t: 'settle' };
    if (s.agendaHead === s.agenda.length) {
      s.agenda = this.#round(s);
      s.agendaHead = 0;
      if (s.agenda.length === 0) {
        if (s.node) s.node.status = 'open';
        return 'open';
      }
    }
    return s.agenda[s.agendaHead++];
  }

  /** Whether the model of an unfinished branch has been found to be a countermodel. */
  #accepted(s: State): boolean {
    return this.#accept !== undefined && this.#tries++ < TRIES && this.#accept(this.#snapshot(s));
  }

  /** The next line to branch, preferring one with a side that closes at once. */
  #branching(s: State): Task | null {
    const has = (w: number, [id, sign]: [number, boolean]) => this.lines.has(w, keyOf(id, sign));
    let chosen = -1;
    for (let i = s.beta.length - 1; i >= 0; i--) {
      const { w, key } = s.beta[i];
      const sides = alternatives(this.store, key);
      if (sides.some((side) => side.every((x) => has(w, x)))) {
        s.beta.splice(i, 1); // already satisfied
        if (chosen > i) chosen--;
        continue;
      }
      const forced = sides.some((side) => side.some(([id, sign]) => has(w, [id, !sign])));
      if (chosen < 0 || forced) chosen = i;
      if (forced) break;
    }
    return chosen < 0 ? null : { t: 'split', beta: chosen };
  }

  /** The witness rules to be applied and then the universal instances of one round. */
  #round(s: State): Task[] {
    const blocked = this.blockers(s);
    const tasks: Task[] = [];
    s.worlds.forEach((world, w) => {
      if (blocked[w] !== null) return;
      for (const key of world.delta) if (!this.termWitnessed(s, w, key)) tasks.push({ t: 'exists', w, key });
      for (const key of world.pi) if (!this.worldWitnessed(s, blocked, w, key)) tasks.push({ t: 'world', w, key });
      if (this.#needsSuccessor(s, blocked, w)) tasks.push({ t: 'serial', w });
    });
    if (this.#convergent || this.#connected || this.#dense) tasks.push(...this.#frameTasks(s, blocked));
    // Something exists at every world: universal lines need at least one term.
    const awaited = (w?: number) => tasks.some((t) => t.t === 'exists' && (w === undefined || t.w === w));
    if (this.domains === 'constant') {
      if (s.terms.length === 0 && s.gamma.some((g) => blocked[g.w] === null) && !awaited()) this.#freshConstant(s);
    } else if (!this.#empty) {
      s.worlds.forEach(({ here }, w) => {
        if (here.length > 0 || blocked[w] !== null || awaited(w)) return;
        // If domains are related, what exists here matters elsewhere too.
        if (this.domains !== 'varying' || s.gamma.some((g) => g.w === w)) tasks.push({ t: 'exists', w, key: null });
      });
    }
    for (const { w, key, done } of s.gamma) {
      if (blocked[w] !== null) continue;
      const seen = new Set(done.map((t) => s.classOf(t)));
      for (const term of s.distinct(this.range(s, w))) {
        if (!seen.has(s.classOf(term))) tasks.push({ t: 'all', w, key, terms: [term] });
      }
    }
    return tasks;
  }

  // ----- writing lines -----

  #record(s: State, line: Omit<TraceLine, 'id'>): number {
    if (!s.node) return -1;
    const id = ++this.#recorded;
    s.node.lines.push({ id, ...line });
    return id;
  }

  /** Puts a line on the list of those to be written. */
  #put(s: State, w: number, id: number, sign: boolean, rule: string, from: number[], dep: Deps): void {
    s.add.push({ w, key: keyOf(id, sign), rule, from, dep });
  }

  #dep(w: number, key: number): Deps {
    return this.lines.get(w, key)?.dep ?? 0n;
  }

  #number(w: number, key: number): number {
    return this.lines.get(w, key)?.number ?? -1;
  }

  /** Writes a line and applies the rules that need no choice. */
  #write(s: State, pending: Pending): void {
    let { w, dep } = pending;
    const { key, rule, from } = pending;
    const live = s.relation.find(w);
    if (live !== w) { // the world has been identified with an older one
      dep |= s.relation.findDep(w);
      w = live;
    }
    if (this.lines.has(w, key)) return;
    this.#written++;
    if (++s.count > this.#limits.lines) throw new BranchLimit('line limit reached');
    const world = s.worlds[w];
    const id = idOf(key);
    const sign = signOf(key);
    const number = s.node ? this.#record(s, { world: w, sign, formula: this.store.toFormula(id, this.#rename), rule, from, dep }) : -1;
    world.keys.push(key);
    this.lines.add({ w, key, dep, number });
    const opposite = this.lines.get(w, key ^ 1);
    if (opposite) {
      s.clash = dep | opposite.dep;
      return;
    }
    for (const t of this.store.ground(id)) this.#addTerm(s, t);

    const { k, name, args, a, b } = this.store.nodes[id];
    const put = (x: number, xSign: boolean, symbol: string) => this.#put(s, w, x, xSign, symbol, [number], dep);
    switch (k) {
      case 'top': if (!sign) s.clash = dep; break;
      case 'bot': if (sign) s.clash = dep; break;
      case 'not': put(a, !sign, '¬'); break;
      case 'and':
        if (!sign) s.beta.push({ w, key });
        else { put(a, true, '∧'); put(b, true, '∧'); }
        break;
      case 'or':
        if (sign) s.beta.push({ w, key });
        else { put(a, false, '¬∨'); put(b, false, '¬∨'); }
        break;
      case 'imp':
        if (sign) s.beta.push({ w, key });
        else { put(a, true, '¬→'); put(b, false, '¬→'); }
        break;
      case 'iff': s.beta.push({ w, key }); break;
      case 'act': this.#put(s, 0, a, sign, '@', [number], dep); break; // world 0 is the actual world
      case 'box': case 'dia':
        if ((k === 'box') !== sign) {
          world.pi.push(key);
          if (this.#functional) for (const v of s.relation.succ[w]) this.#single(s, w, key, v);
        } else {
          world.nu.push(key);
          for (const v of s.relation.succ[w]) this.#necessary(s, w, key, v);
        }
        break;
      case 'all': case 'ex':
        if ((k === 'all') !== sign) world.delta.push(key);
        else s.gamma.push({ w, key, done: [] });
        break;
      case 'atom':
        if (name === EXISTS && this.domains === 'constant') {
          if (!sign) s.clash = dep; // with constant domains everything exists
          break;
        }
        if (name === EXISTS && sign) {
          world.here.push(args[0]);
          if (this.domains === 'growing') for (const v of s.relation.succ[w]) this.#inherit(s, w, args[0], v);
          if (this.domains === 'shrinking') for (const v of s.relation.pred[w]) this.#inherit(s, w, args[0], v);
        }
        // Serious actualism: what a predicate is true of exists there.
        if (this.#serious && sign && name !== EXISTS) {
          for (const t of new Set(args)) s.add.push({ w, key: this.#existence(t), rule: 'serious actualism', from: [number], dep });
        }
        s.addLiteral({ w, id, sign, dep });
        break;
      case 'eq':
        if (sign) s.addEquation(args[0], args[1], dep);
        else s.addDifference(args[0], args[1], dep);
        break;
    }
  }

  // ----- worlds -----

  #newWorld(s: State, parent: number, dep: Deps): number {
    if (s.worlds.length >= this.#limits.worlds) throw new BranchLimit('world limit reached');
    const w = s.worlds.push({ dep, parent, keys: [], nu: [], pi: [], delta: [], here: [] }) - 1;
    if (this.#cluster && !this.#equivalence) s.clusterDep |= dep;
    this.#arrows(s, s.relation.addWorld(), 'reflexive', []);
    if (this.#global) for (const p of this.#premises) this.#put(s, w, p, true, 'global premise', [], dep);
    return w;
  }

  /** Why one world sees the other. */
  #between(s: State, w: number, v: number): Deps {
    return s.worlds[w].dep | s.worlds[v].dep | s.clusterDep | s.relation.dep(w, v);
  }

  /** The line of the arrow from w to v; -1 without a trace. */
  #arrowLine(s: State, w: number, v: number): number {
    return s.arrowLines.get(`${w},${v}`) ?? -1;
  }

  /** Records new arrows, of which all but the first follow from the frame rules, and what they transmit. */
  #arrows(s: State, added: [number, number][], rule: string, from: number[]): number {
    let first = -1;
    added.forEach(([x, y], i) => {
      const id = this.#record(s, { world: x, to: y, rule: i === 0 ? rule : 'frame rule', from, dep: this.#between(s, x, y) });
      if (s.node) s.arrowLines.set(`${x},${y}`, id);
      if (i === 0) first = id;
      for (const key of s.worlds[x].nu) this.#necessary(s, x, key, y);
      if (this.#functional) for (const key of s.worlds[x].pi) this.#single(s, x, key, y);
      if (this.domains === 'growing') for (const t of s.worlds[x].here) this.#inherit(s, x, t, y);
      if (this.domains === 'shrinking') for (const t of s.worlds[y].here) this.#inherit(s, y, t, x);
    });
    return first;
  }

  /** CD: a world sees at most one world, so what is possible there is true at each world it sees. */
  #single(s: State, w: number, key: number, v: number): void {
    const { k, a } = this.store.nodes[idOf(key)];
    const from = [this.#number(w, key), this.#arrowLine(s, w, v)];
    this.#put(s, v, a, signOf(key), k === 'dia' ? '◇ (CD)' : '¬□ (CD)', from, this.#dep(w, key) | this.#between(s, w, v));
  }

  /** What the necessity `key` at w says about v, which w sees. */
  #necessary(s: State, w: number, key: number, v: number): void {
    const { k, a } = this.store.nodes[idOf(key)];
    const symbol = k === 'box' ? '□' : '¬◇';
    const from = [this.#number(w, key)];
    const dep = this.#dep(w, key) | this.#between(s, w, v);
    this.#put(s, v, a, signOf(key), symbol, from, dep);
    if (s.relation.transitive) s.add.push({ w: v, key, rule: `${symbol} (transitive)`, from, dep });
  }

  /** What exists at w also exists at v. */
  #inherit(s: State, w: number, t: number, v: number): void {
    const key = this.#existence(t);
    s.add.push({ w: v, key, rule: `${this.domains} domains`, from: [this.#number(w, key)], dep: this.#dep(w, key) | this.#between(s, w, v) });
  }

  /** For each world what blocks it: then the model needs no successors of its own for it. */
  blockers(s: State): Blocked[] {
    // A world identified with an older one is that world.
    const result: Blocked[] = s.worlds.map((_, w) => (s.relation.find(w) === w ? null : s.relation.find(w)));
    if (!this.#blocking) return result;
    for (let w = 1; w < s.worlds.length; w++) {
      if (result[w] !== null) continue;
      const { keys } = s.worlds[w];
      const parent = s.relation.find(s.worlds[w].parent);
      if (result[parent] !== null) {
        result[w] = 'indirect';
        continue;
      }
      for (let u = 0; u < w; u++) {
        const { length } = s.worlds[u].keys;
        if (result[u] !== null || length < keys.length || (this.#equalityBlocking && length > keys.length)) continue;
        if (keys.every((key) => this.lines.has(u, key))) {
          result[w] = u;
          break;
        }
      }
    }
    return result;
  }

  /**
   * What the frame rules .2, .3 and C4 still ask for. The rules that make worlds are applied
   * only where a necessity would hold there, except in the finite pass: elsewhere the new
   * world would make no line false, and the countermodel is checked anyway.
   */
  #frameTasks(s: State, blocked: Blocked[]): Task[] {
    const tasks: Task[] = [];
    const { succ } = s.relation;
    const all = this.#maxWorlds !== undefined;
    s.worlds.forEach(({ nu }, w) => {
      if (blocked[w] !== null) return;
      const next = [...succ[w]].filter((v) => blocked[v] === null);
      next.forEach((u, i) => next.slice(i).forEach((v) => {
        if (this.#convergent && (all || s.worlds[u].nu.length + s.worlds[v].nu.length > 0) && !this.#common(s, u, v)) {
          tasks.push({ t: 'converge', w, u, v });
        }
        if (this.#connected && u !== v && !succ[u].has(v) && !succ[v].has(u)) tasks.push({ t: 'connect', w, u, v });
      }));
      if (this.#dense && (all || nu.length > 0)) for (const v of next) if (!this.#intermediate(s, w, v)) tasks.push({ t: 'dense', w, v });
    });
    return tasks;
  }

  #common(s: State, u: number, v: number): boolean {
    for (const x of s.relation.succ[u]) if (s.relation.succ[v].has(x)) return true;
    return false;
  }

  #intermediate(s: State, w: number, v: number): boolean {
    for (const u of s.relation.succ[w]) if (s.relation.succ[u].has(v)) return true;
    return false;
  }

  worldWitnessed(s: State, blocked: Blocked[], w: number, key: number): boolean {
    const wanted = keyOf(this.store.nodes[idOf(key)].a, signOf(key));
    for (const v of s.relation.succ[w]) if (blocked[v] !== 'indirect' && this.lines.has(v, wanted)) return true;
    return false;
  }

  #needsSuccessor(s: State, blocked: Blocked[], w: number): boolean {
    return this.#conditions.includes('serial') && s.worlds[w].nu.length > 0
      && ![...s.relation.succ[w]].some((v) => blocked[v] !== 'indirect');
  }

  // ----- individuals -----

  #addTerm(s: State, t: number): void {
    if (s.termSet.has(t)) return;
    for (const arg of this.store.terms[t].args) this.#addTerm(s, arg);
    if (s.terms.length >= this.#limits.terms) throw new BranchLimit('term limit reached');
    if (this.#maxDomain !== undefined) s.loose.push(t);
    s.addTerm(t);
  }

  #freshConstant(s: State, source = -1): number {
    const t = this.store.constant(`$${++this.#constants}`, source);
    this.#addTerm(s, t);
    return t;
  }

  /** The line that says that t exists. */
  #existence(t: number): number {
    return keyOf(this.store.node('atom', EXISTS, [t]), true);
  }

  /** The terms over which quantifiers range at w. */
  range(s: State, w: number): number[] {
    return this.domains === 'constant' ? s.terms : s.worlds[w].here;
  }

  termWitnessed(s: State, w: number, key: number): boolean {
    return this.range(s, w).some((t) => this.lines.has(w, keyOf(this.store.instance(idOf(key), t), signOf(key))));
  }

  /** The term t if the formula is ∃x x = t: then t itself is the witness. */
  #identified(id: number): number | null {
    const { a, name } = this.store.nodes[id];
    const { k, args } = this.store.nodes[a];
    if (k !== 'eq') return null;
    const [left, right] = args.map((t) => this.store.terms[t].isVar && this.store.terms[t].name === name);
    const other = args[left ? 1 : 0];
    return left !== right && !this.store.mentions(other, name) ? other : null;
  }

  /** Finds an individual: a new one, or in the finite pass any of the old ones too. */
  #witness(s: State, source: number, dep: Deps, use: (s: State, t: number, dep: Deps) => void): void {
    if (this.#maxDomain === undefined) {
      use(s, this.#freshConstant(s, source), dep);
      return;
    }
    const choices = this.#individuals(s);
    const parent = s.node;
    const states = s.split(choices.length);
    this.#points.add(dep, states, parent); // first, in case a new constant hits a limit
    states.forEach((state, i) => {
      let t = choices[i];
      if (t === null) {
        t = this.#freshConstant(state, source);
        state.loose.pop();
        state.elements.push(t);
      }
      use(state, t, dep | state.bit);
    });
  }

  /** Finite pass: the individuals, and null for a new one while there is room. */
  #individuals(s: State): (number | null)[] {
    const known = s.distinct(s.elements);
    return known.length < this.#maxDomain! ? [...known, null] : known;
  }

  /** Finite pass: the next term stands for one of the individuals. */
  #settle(s: State): void {
    const t = s.loose.shift()!;
    if (s.elements.some((e) => s.same(e, t))) return;
    const choices = this.#individuals(s);
    const parent = s.node;
    const states = s.split(choices.length);
    this.#points.add(0n, states, parent);
    states.forEach((state, i) => {
      const e = choices[i];
      if (e === null) state.elements.push(t);
      else this.#put(state, 0, this.store.node('eq', '', [t, e]), true, 'finite domain', [], state.bit);
    });
  }

  // ----- the rules that are applied one at a time -----

  #perform(s: State, task: Task): void {
    switch (task.t) {
      case 'split': this.#split(s, task.beta); break;
      case 'settle': this.#settle(s); break;
      case 'all': if (s.relation.find(task.w) === task.w) this.#instantiate(s, task.w, task.key, task.terms); break;
      case 'converge': case 'connect': case 'dense': this.#frame(s, task); break;
      default: {
        // Since the task was set, the world may have been blocked or the witness found.
        const blocked = this.blockers(s);
        if (blocked[task.w] !== null) return;
        if (task.t === 'serial') {
          if (this.#needsSuccessor(s, blocked, task.w)) this.#succeed(s, task.w);
        } else if (task.t === 'world') {
          if (!this.worldWitnessed(s, blocked, task.w, task.key)) this.#succeed(s, task.w, task.key);
        } else if (task.key === null) {
          if (s.worlds[task.w].here.length === 0) this.#populate(s, task.w);
        } else if (!this.termWitnessed(s, task.w, task.key)) this.#exemplify(s, task.w, task.key);
      }
    }
  }

  /** Applies a frame rule if it is still needed. */
  #frame(s: State, task: Extract<Task, { t: 'converge' | 'connect' | 'dense' }>): void {
    const { succ } = s.relation;
    const { w } = task;
    const blocked = this.blockers(s);
    const fit = (x: number) => blocked[x] === null && succ[w].has(x);
    if (blocked[w] !== null) return;
    if (task.t === 'dense') {
      if (fit(task.v) && !this.#intermediate(s, w, task.v)) this.#densify(s, w, task.v);
      return;
    }
    const { u, v } = task;
    if (!fit(u) || !fit(v)) return;
    if (task.t === 'converge') {
      if (!this.#common(s, u, v)) this.#converge(s, w, u, v);
    } else if (!succ[u].has(v) && !succ[v].has(u)) this.#connect(s, w, u, v);
  }

  /**
   * A world for a rule that needs one: a new one, or in the finite pass also any old one,
   * each on its own branch.
   */
  #reach(s: State, parent: number, dep: Deps, use: (s: State, v: number, extra: Deps) => void): void {
    if (this.#maxWorlds === undefined) {
      use(s, this.#newWorld(s, parent, dep), 0n); // the arrows to a new world depend on what the world does
      return;
    }
    const live = s.worlds.flatMap((_, w) => (s.relation.find(w) === w ? [w] : []));
    const choices = live.length < this.#maxWorlds ? [...live, null] : live;
    const node = s.node;
    const states = s.split(choices.length);
    this.#points.add(dep, states, node);
    states.forEach((state, i) => {
      const choice = choices[i];
      if (choice === null) use(state, this.#newWorld(state, parent, dep | state.bit), 0n);
      else use(state, choice, dep | state.bit);
    });
  }

  /** .2: two worlds that w sees both see some world. */
  #converge(s: State, w: number, u: number, v: number): void {
    const from = [this.#arrowLine(s, w, u), this.#arrowLine(s, w, v)];
    this.#reach(s, u, this.#between(s, w, u) | this.#between(s, w, v), (state, x, extra) => {
      const ux = this.#arrows(state, state.relation.add(u, x, extra), '.2', from);
      this.#arrows(state, state.relation.add(v, x, extra), '.2', [...from, ux]);
    });
  }

  /** C4: between w and a world it sees lies a world. */
  #densify(s: State, w: number, v: number): void {
    const from = [this.#arrowLine(s, w, v)];
    this.#reach(s, w, this.#between(s, w, v), (state, x, extra) => {
      const wx = this.#arrows(state, state.relation.add(w, x, extra), 'C4', from);
      this.#arrows(state, state.relation.add(x, v, extra), 'C4', [...from, wx]);
    });
  }

  /** .3: of two worlds that w sees, one sees the other, or they are the same; with reflexivity the last is included in the others. */
  #connect(s: State, w: number, u: number, v: number): void {
    const from = [this.#arrowLine(s, w, u), this.#arrowLine(s, w, v)];
    const dep = this.#between(s, w, u) | this.#between(s, w, v);
    const sides = this.#conditions.includes('reflexive') ? ['uv', 'vu'] : ['uv', 'same', 'vu'];
    const node = s.node;
    const states = s.split(sides.length);
    this.#points.add(dep, states, node);
    states.forEach((state, i) => {
      if (sides[i] === 'same') this.#identify(state, Math.min(u, v), Math.max(u, v), from, dep | state.bit);
      else {
        const [x, y] = sides[i] === 'uv' ? [u, v] : [v, u];
        this.#arrows(state, state.relation.add(x, y, dep | state.bit), '.3', from);
      }
    });
  }

  /** The younger world becomes the older: its arrows and lines go over to it. */
  #identify(s: State, keep: number, gone: number, from: number[], dep: Deps): void {
    const id = this.#record(s, { world: keep, equal: gone, rule: '.3', from, dep });
    for (const moved of s.relation.merge(keep, gone, dep)) {
      const [[a, b], [c, d]] = [moved.was, moved.now];
      this.#arrows(s, s.relation.add(c, d, moved.dep), '=', [id, this.#arrowLine(s, a, b)]);
    }
    const world = s.worlds[gone];
    for (const key of world.keys) this.#put(s, keep, idOf(key), signOf(key), '=', [id, this.#number(gone, key)], this.#dep(gone, key) | dep);
    world.nu = [];
    world.pi = [];
    world.delta = [];
    world.here = [];
    s.beta = s.beta.filter((b) => b.w !== gone);
    s.gamma = s.gamma.filter((g) => g.w !== gone);
    if (s.then?.t === 'all' && s.then.w === gone) s.then = null;
  }

  #split(s: State, beta: number): void {
    const [{ w, key }] = s.beta.splice(beta, 1);
    const sides = alternatives(this.store, key);
    const { k } = this.store.nodes[idOf(key)];
    const symbol = { and: '¬∧', or: '∨', imp: '→', iff: signOf(key) ? '↔' : '¬↔' }[k as 'and' | 'or' | 'imp' | 'iff'];
    const from = [this.#number(w, key)];
    const dep = this.#dep(w, key);
    const parent = s.node;
    const states = s.split(sides.length);
    this.#points.add(dep, states, parent, this.store.origin(idOf(key)));
    states.forEach((state, i) => {
      for (const [id, sign] of sides[i]) this.#put(state, w, id, sign, symbol, from, dep | state.bit);
    });
  }

  /** Writes the instance for the first term; those for the others follow once it is written. */
  #instantiate(s: State, w: number, key: number, [term, ...rest]: number[]): void {
    const i = s.gamma.findIndex((g) => g.w === w && g.key === key);
    s.gamma[i] = { w, key, done: [...s.gamma[i].done, term] };
    const sign = signOf(key);
    const instance = this.store.instance(idOf(key), term);
    const from = [this.#number(w, key)];
    let dep = this.#dep(w, key);
    if (this.domains !== 'constant') {
      from.push(this.#number(w, this.#existence(term)));
      dep |= this.#dep(w, this.#existence(term));
    }
    this.#put(s, w, instance, sign, sign ? '∀' : '¬∃', from, dep);
    s.then = rest.length > 0 ? { t: 'all', w, key: keyOf(instance, sign), terms: rest } : null;
  }

  /** Gives a world a successor: one of which the possibility `key` is true, or just any. */
  #succeed(s: State, w: number, key?: number): void {
    if (key === undefined) {
      this.#reach(s, w, s.worlds[w].dep, (state, v, extra) => this.#arrows(state, state.relation.add(w, v, extra), 'serial', []));
      return;
    }
    const { k, a } = this.store.nodes[idOf(key)];
    const symbol = k === 'dia' ? '◇' : '¬□';
    const from = [this.#number(w, key)];
    const dep = this.#dep(w, key) | s.worlds[w].dep;
    this.#reach(s, w, dep, (state, v, extra) => {
      this.#arrows(state, state.relation.add(w, v, extra), symbol, from);
      // In the finite pass the line depends on the choice of the world, even if the arrow was there before.
      const old = this.#maxWorlds !== undefined;
      this.#put(state, v, a, signOf(key), symbol, from, old ? dep | extra | this.#between(state, w, v) : state.worlds[v].dep);
    });
  }

  /** Something exists at every world. */
  #populate(s: State, w: number): void {
    this.#witness(s, -1, s.worlds[w].dep, (state, t, dep) => {
      state.add.push({ w, key: this.#existence(t), rule: 'nonempty domain', from: [], dep });
    });
  }

  /** Gives an existential line its witness. */
  #exemplify(s: State, w: number, key: number): void {
    const id = idOf(key);
    const sign = signOf(key);
    const rule = sign ? '∃' : '¬∀';
    const from = [this.#number(w, key)];
    const use = (state: State, t: number, dep: Deps) => {
      if (this.domains !== 'constant') state.add.push({ w, key: this.#existence(t), rule, from, dep });
      this.#put(state, w, this.store.instance(id, t), sign, rule, from, dep);
    };
    const known = sign ? this.#identified(id) : null;
    if (known !== null) use(s, known, this.#dep(w, key));
    else this.#witness(s, id, this.#dep(w, key), use);
  }

  // ----- results -----

  /** The name by which readers know an introduced constant. */
  #rename = (name: string): string => {
    if (!name.startsWith('$')) return name;
    let shown = this.#names.get(name);
    if (!shown) {
      let n = this.#names.size;
      do shown = `c${++n}`; while (this.#reserved.has(shown));
      this.#reserved.add(shown);
      this.#names.set(name, shown);
    }
    return shown;
  };

  #snapshot(s: State): Branch {
    const { nodes, terms } = this.store;
    const blocked = this.blockers(s);
    const numbers = new Map<number, number>();
    const cls = (t: number): number => {
      const representative = s.classOf(t);
      if (!numbers.has(representative)) numbers.set(representative, numbers.size);
      return numbers.get(representative)!;
    };
    const named = s.terms.map((t) => ({ name: this.#rename(terms[t].name), args: terms[t].args.map(cls), cls: cls(t) }));
    return {
      worlds: s.worlds.map(({ keys, here }, w) => ({
        lines: keys.map((key) => ({ sign: signOf(key), formula: this.store.toFormula(idOf(key), this.#rename) })),
        blockedBy: blocked[w],
        here: this.domains === 'constant' ? undefined : [...new Set(here.map(cls))],
      })),
      access: s.relation.arrows(),
      terms: named,
      classes: numbers.size,
      atoms: s.literals.filter((l) => l.sign).map(({ w, id }) => ({ name: nodes[id].name, tuple: [w, ...nodes[id].args.map(cls)] })),
    };
  }
}

/**
 * Searches for a model of the premises and the negated conclusion (of the
 * premises alone if the conclusion is null). 'closed' means there is none.
 */
export function prove(premises: Formula[], conclusion: Formula | null, options: Options = {}): Result {
  if (options.serious && (options.domains ?? 'constant') !== 'constant') {
    return new Prover(premises.map(seriousIdentity), conclusion && seriousIdentity(conclusion), options).run();
  }
  return new Prover(premises, conclusion, options).run();
}

/**
 * Serious actualism for identity too (Williamson’s being constraint): s = t is true at a world
 * only if s and t exist there. The prover’s own = says that s and t are the same individual, so
 * s = t becomes s = t ∧ E!s ∧ E!t; the proof shows that reading.
 */
export function seriousIdentity(f: Formula): Formula {
  switch (f.k) {
    case 'eq': {
      const sides = JSON.stringify(f.left) === JSON.stringify(f.right) ? [f.left] : [f.left, f.right];
      return sides.reduce<Formula>((a, t) => ({ k: 'and', a, b: { k: 'atom', name: EXISTS, args: [t] } }), f);
    }
    case 'atom': case 'top': case 'bot': return f;
    case 'not': case 'box': case 'dia': case 'all': case 'ex': return { ...f, a: seriousIdentity(f.a) };
    default: return { ...f, a: seriousIdentity(f.a), b: seriousIdentity(f.b) };
  }
}
