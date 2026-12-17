/**
 * Signed, labelled tableau (docs/spec/rules.md). A depth-first search over
 * branches; each branch is saturated in rounds until it closes, is open and
 * complete, or exceeds a limit.
 */
import { EXISTS } from '../syntax/ast.ts';
import type { Formula } from '../syntax/ast.ts';
import type { Condition, Domains } from '../logics.ts';
import { hasQuantifier, signature } from '../syntax/inspect.ts';
import { congruence } from './congruence.ts';
import { Relation } from './frame.ts';
import { DEFAULT_LIMITS, TIME_UP } from './limits.ts';
import type { Limits } from './limits.ts';
import { Store } from './store.ts';
import type { Node } from './store.ts';

export interface TraceLine {
  id: number;
  world: number;
  /** A formula line, or for an access line the world reached. */
  sign?: boolean;
  formula?: Formula;
  to?: number;
  rule: string;
  from: number[];
  /** The branch points the line depends on; only for the prover. */
  dep?: Deps;
}

export interface TraceNode {
  lines: TraceLine[];
  children: TraceNode[];
  status: 'closed' | 'open' | 'unfinished' | 'split';
}

export interface SignedFormula {
  sign: boolean;
  formula: Formula;
}

/** An open, complete branch. */
export interface Branch {
  worlds: { lines: SignedFormula[]; blockedBy: number | 'indirect' | null; here?: number[] }[];
  access: [number, number][];
  /** Ground terms with the numbers of the congruence classes. */
  terms: { name: string; args: number[]; cls: number }[];
  classes: number;
  /** Atomic lines that are true, as [world, ...classes]. */
  atoms: { name: string; tuple: number[] }[];
}

export type Result =
  | { status: 'closed'; trace?: TraceNode }
  | { status: 'open'; branch: Branch; trace?: TraceNode }
  | { status: 'unknown'; reason: string; trace?: TraceNode };

export interface Options {
  conditions?: Condition[];
  global?: boolean;
  domains?: Domains;
  limits?: Partial<Limits>;
  trace?: boolean;
  /** Finite pass: at most this many individuals, and every term stands for one of them. */
  maxDomain?: number;
  /**
   * Picks each step by what the model the branch describes is at odds with, instead of
   * going round all lines in turn. Slower for each step, but finds deeper proofs.
   */
  guided?: boolean;
  /** Guided search: asked about a branch that is not complete but seems to have a model: whether that is so. */
  accept?: (branch: Branch) => boolean;
}

type Blocked = (number | 'indirect' | null)[];
/** The set of branch points something depends on, as a bit mask of their levels. */
type Deps = bigint;

/** A branch point that still has alternatives to try, and the length of the trail there. */
interface Point { origin: number; node: TraceNode | null; child: TraceNode | null; conflict: Deps; remaining: State[]; mark: number }

/** A line written on the current branch: what it depends on and its number in the trace. */
interface Entry { dep: Deps; line: number }

interface World {
  dep: Deps; // why the world exists
  keys: number[]; // its lines, as 2 * formula id + sign
  parent: number;
  nu: number[];
  pi: number[];
  delta: number[];
  here: number[]; // terms that exist at it; unused with constant domains
}

interface Pending { w: number; key: number; rule: string; from: number[]; dep: Deps }
interface Universal { w: number; key: number; done: number[] }
type Task =
  | { t: 'world'; w: number; key: number }
  | { t: 'exists'; w: number; key: number | null } // null: any individual will do
  | { t: 'serial'; w: number }
  | { t: 'all'; g: number; term: number };

interface State {
  worlds: World[];
  relation: Relation;
  add: Pending[]; // lines still to be written
  addHead: number;
  beta: { w: number; key: number }[];
  gamma: Universal[];
  agenda: Task[];
  agendaHead: number;
  terms: number[];
  termSet: Set<number>;
  elements: number[]; // finite pass: the terms that stand for the individuals
  loose: number[]; // finite pass: terms not yet known to stand for one of them
  equations: { s: number; t: number; dep: Deps }[];
  classOf: Map<number, number>; // congruence, only filled once there are equations
  differ: { s: number; t: number; dep: Deps }[];
  literals: { w: number; id: number; sign: boolean; dep: Deps }[];
  level: number; // number of branch points above this branch
  /** Why the worlds of a cluster logic exist: there one arrow can follow from any world. */
  clusterDep: Deps;
  count: number;
  clash: Deps | null;
  node: TraceNode | null;
}

const keyOf = (id: number, sign: boolean) => 2 * id + (sign ? 1 : 0);

/** A branch exceeded one of its limits; other branches can still be searched. */
class BranchLimit {
  // Not an Error: these are thrown often, and recording the stack is slow.
  message: string;
  constructor(message: string) {
    this.message = message;
  }
}

/**
 * How much less urgent a witness is while something happens to fit. That may be another
 * individual or world every time, so the witness must not be put off for ever.
 */
const LATER = 3;

class Prover {
  store = new Store();
  conditions: Condition[];
  global: boolean;
  limits: Limits;
  tracing: boolean;
  maxDomain: number | undefined;
  domains: Domains;
  cluster: boolean;
  /** An arrow then follows from the arrows that led to its two worlds, and from nothing else. */
  equivalence: boolean;
  blocking: boolean;
  equalityBlocking: boolean;
  premises: number[];
  total = 0;
  steps = 0;
  deadline: number;
  lineId = 0;
  reserved: Set<string>;
  functions: boolean;
  names = new Map<string, string>();
  open: State | null = null;
  constants = 0;
  /** How many branchings on each formula (see Store.origin) mattered and how many did not. */
  useful = new Map<number, number>();
  idle = new Map<number, number>();
  points: Point[] = [];
  /** Set when the model of the branch does not fit some line. */
  atOdds = false;
  guided: boolean;
  accept: Options['accept'];
  tries = 0;
  /** What holds and branches have found; only good until the branch grows. */
  truth = new Map<number, boolean>();
  counted = new Map<number, number>();
  /**
   * The lines of the current branch by world and key. Only one branch is worked on at
   * a time, so instead of copying them for every alternative they are taken back.
   */
  has: Map<number, Entry>[] = [];
  trail: { w: number; key: number }[] = [];

  constructor(premises: Formula[], conclusion: Formula | null, options: Options) {
    this.conditions = options.conditions ?? [];
    this.global = options.global ?? false;
    this.limits = { ...DEFAULT_LIMITS, ...options.limits };
    this.tracing = options.trace ?? false;
    this.maxDomain = options.maxDomain;
    this.guided = options.guided ?? false;
    this.accept = options.accept;
    const { funcs } = signature(conclusion ? [...premises, conclusion] : premises);
    this.functions = [...funcs.values()].some((arity) => arity > 0);
    this.reserved = new Set(funcs.keys());
    const quantified = (conclusion ? [...premises, conclusion] : premises).some(hasQuantifier);
    this.domains = quantified ? options.domains ?? 'constant' : 'constant';
    const has = (c: Condition) => this.conditions.includes(c);
    const cluster = has('euclidean') || (has('symmetric') && has('transitive'));
    this.cluster = cluster;
    this.equivalence = cluster && has('reflexive');
    this.blocking = !cluster && (has('transitive') || (this.global && premises.length > 0));
    this.equalityBlocking = has('symmetric') || this.domains === 'shrinking';
    this.deadline = Date.now() + this.limits.ms;
    this.premises = premises.map((p) => this.store.intern(p));
  }

  /** Display name of an introduced constant. */
  rename = (name: string): string => {
    if (!name.startsWith('$')) return name;
    let shown = this.names.get(name);
    if (!shown) {
      let n = this.names.size;
      do shown = `c${++n}`; while (this.reserved.has(shown) || [...this.names.values()].includes(shown));
      this.names.set(name, shown);
    }
    return shown;
  };

  // ----- writing lines -----

  record(s: State, line: Omit<TraceLine, 'id'>): number {
    if (!s.node) return -1;
    const id = ++this.lineId;
    s.node.lines.push({ id, ...line });
    return id;
  }

  push(s: State, w: number, id: number, sign: boolean, rule: string, from: number[], dep: Deps): void {
    s.add.push({ w, key: keyOf(id, sign), rule, from, dep });
  }

  depOf(w: number, key: number): Deps {
    return this.has[w].get(key)?.dep ?? 0n;
  }

  lineOf(w: number, key: number): number {
    return this.has[w].get(key)?.line ?? -1;
  }

  /** Takes back the lines written since the mark. */
  undo(mark: number): void {
    while (this.trail.length > mark) {
      const { w, key } = this.trail.pop()!;
      this.has[w].delete(key);
    }
  }

  newWorld(s: State, parent: number, dep: Deps): number {
    if (s.worlds.length >= this.limits.worlds) throw new BranchLimit('world limit reached');
    const w = s.worlds.push({ dep, keys: [], parent, nu: [], pi: [], delta: [], here: [] }) - 1;
    this.has[w] ??= new Map();
    if (this.cluster && !this.equivalence) s.clusterDep |= dep;
    this.arrows(s, s.relation.addWorld(), 'reflexive', []);
    if (this.global) for (const p of this.premises) this.push(s, w, p, true, 'global premise', [], dep);
    return w;
  }

  arrows(s: State, added: [number, number][], rule: string, from: number[]): void {
    added.forEach(([x, y], i) => {
      this.record(s, { world: x, to: y, rule: i === 0 ? rule : 'frame rule', from, dep: s.worlds[x].dep | s.worlds[y].dep | s.clusterDep });
      for (const key of s.worlds[x].nu) this.propagate(s, x, key, y);
      if (this.domains === 'growing') for (const t of s.worlds[x].here) this.spread(s, x, t, y);
      if (this.domains === 'shrinking') for (const t of s.worlds[y].here) this.spread(s, y, t, x);
    });
  }

  existence(t: number): number {
    return keyOf(this.store.node('atom', EXISTS, [t]), true);
  }

  /** What exists at w also exists at v. */
  spread(s: State, w: number, t: number, v: number): void {
    const key = this.existence(t);
    const dep = this.depOf(w, key) | s.worlds[w].dep | s.worlds[v].dep | s.clusterDep;
    s.add.push({ w: v, key, rule: `${this.domains} domains`, from: [this.lineOf(w, key)], dep });
  }

  /** Applies the ν rule of line `key` at w to the successor v. */
  propagate(s: State, w: number, key: number, v: number): void {
    const n = this.store.nodes[key >> 1];
    const symbol = n.k === 'box' ? '□' : '¬◇';
    const from = [this.lineOf(w, key)];
    const dep = this.depOf(w, key) | s.worlds[w].dep | s.worlds[v].dep | s.clusterDep;
    this.push(s, v, n.a, (key & 1) === 1, symbol, from, dep);
    if (s.relation.transitive) s.add.push({ w: v, key, rule: `${symbol} (transitive)`, from, dep });
  }

  addTerm(s: State, t: number): void {
    if (s.termSet.has(t)) return;
    for (const arg of this.store.terms[t].args) this.addTerm(s, arg);
    if (s.terms.length >= this.limits.terms) throw new BranchLimit('term limit reached');
    s.termSet.add(t);
    s.terms.push(t);
    if (this.maxDomain !== undefined) s.loose.push(t);
    if (s.equations.length > 0) {
      this.congruence(s);
      this.checkIdentity(s);
    }
  }

  classOf(s: State, t: number): number {
    return s.classOf.get(t) ?? t;
  }

  congruence(s: State): void {
    s.classOf = congruence(this.store, s.terms, s.equations);
  }

  sameArgs(s: State, a: number[], b: number[]): boolean {
    return a.every((t, i) => this.classOf(s, t) === this.classOf(s, b[i]));
  }

  /** What the identity of the terms, one by one, depends on: as few equations as possible. */
  whyEqual(s: State, a: number[], b: number[]): Deps {
    if (a.every((t, i) => t === b[i])) return 0n;
    const follows = (equations: State['equations']) => {
      const classes = congruence(this.store, s.terms, equations);
      return a.every((t, i) => classes.get(t) === classes.get(b[i]));
    };
    let used = s.equations;
    for (let i = used.length - 1; i >= 0; i--) {
      const fewer = used.filter((_, j) => j !== i);
      if (follows(fewer)) used = fewer;
    }
    return used.reduce((dep, e) => dep | e.dep, 0n);
  }

  /** After the congruence has grown, any literal may have become contradictory. */
  checkIdentity(s: State): void {
    const differ = s.differ.find((d) => this.classOf(s, d.s) === this.classOf(s, d.t));
    if (differ) s.clash = differ.dep | this.whyEqual(s, [differ.s], [differ.t]);
    const key = (l: State['literals'][number]) => {
      const n = this.store.nodes[l.id];
      return `${l.w} ${n.name} ${n.args.map((t) => this.classOf(s, t)).join()}`;
    };
    const positive = new Map(s.literals.filter((l) => l.sign).map((l) => [key(l), l]));
    const negative = s.literals.find((l) => !l.sign && positive.has(key(l)));
    if (negative) {
      const other = positive.get(key(negative))!;
      s.clash = negative.dep | other.dep | this.whyEqual(s, this.store.nodes[negative.id].args, this.store.nodes[other.id].args);
    }
  }

  write(s: State, { w, key, rule, from, dep }: Pending): void {
    const world = s.worlds[w];
    const has = this.has[w];
    if (has.has(key)) return;
    const id = key >> 1;
    const sign = (key & 1) === 1;
    world.keys.push(key);
    this.total++;
    if (++s.count > this.limits.lines) throw new BranchLimit('line limit reached');
    const line = s.node ? this.record(s, { world: w, sign, formula: this.store.toFormula(id, this.rename), rule, from, dep }) : -1;
    has.set(key, { dep, line });
    this.trail.push({ w, key });
    const opposite = has.get(key ^ 1);
    if (opposite !== undefined) {
      s.clash = dep | opposite.dep;
      return;
    }
    for (const t of this.store.ground(id)) this.addTerm(s, t);
    const n = this.store.nodes[id];
    const source = [line];
    const put = (x: number, xSign: boolean, symbol: string) => this.push(s, w, x, xSign, symbol, source, dep);
    switch (n.k) {
      case 'top': if (!sign) s.clash = dep; break;
      case 'bot': if (sign) s.clash = dep; break;
      case 'not': put(n.a, !sign, '¬'); break;
      case 'and':
        if (sign) { put(n.a, true, '∧'); put(n.b, true, '∧'); } else s.beta.push({ w, key });
        break;
      case 'or':
        if (!sign) { put(n.a, false, '¬∨'); put(n.b, false, '¬∨'); } else s.beta.push({ w, key });
        break;
      case 'imp':
        if (!sign) { put(n.a, true, '¬→'); put(n.b, false, '¬→'); } else s.beta.push({ w, key });
        break;
      case 'iff': s.beta.push({ w, key }); break;
      case 'box': case 'dia':
        if ((n.k === 'box') === sign) {
          world.nu.push(key);
          for (const v of s.relation.succ[w]) this.propagate(s, w, key, v);
        } else world.pi.push(key);
        break;
      case 'all': case 'ex':
        if ((n.k === 'all') === sign) s.gamma.push({ w, key, done: [] });
        else world.delta.push(key);
        break;
      case 'atom': {
        if (n.name === EXISTS) {
          world.here.push(n.args[0]);
          if (this.domains === 'growing') for (const v of s.relation.succ[w]) this.spread(s, w, n.args[0], v);
          if (this.domains === 'shrinking') for (const v of s.relation.pred[w]) this.spread(s, w, n.args[0], v);
          break;
        }
        for (const l of s.literals) {
          if (l.w !== w || l.sign === sign) continue;
          const m = this.store.nodes[l.id];
          if (m.name === n.name && this.sameArgs(s, n.args, m.args)) s.clash = dep | l.dep | this.whyEqual(s, n.args, m.args);
        }
        s.literals.push({ w, id, sign, dep });
        break;
      }
      case 'eq': {
        const [a, b] = n.args;
        if (sign) {
          s.equations.push({ s: a, t: b, dep });
          this.congruence(s);
          this.checkIdentity(s);
        } else {
          if (this.classOf(s, a) === this.classOf(s, b)) s.clash = dep | this.whyEqual(s, [a], [b]);
          s.differ.push({ s: a, t: b, dep });
        }
        break;
      }
    }
  }

  // ----- blocking and witnesses -----

  blockers(s: State): Blocked {
    const result: Blocked = s.worlds.map(() => null);
    if (!this.blocking) return result;
    for (let w = 1; w < s.worlds.length; w++) {
      const world = s.worlds[w];
      if (result[world.parent] !== null) {
        result[w] = 'indirect';
        continue;
      }
      for (let u = 0; u < w; u++) {
        const other = s.worlds[u];
        if (result[u] !== null || other.keys.length < world.keys.length) continue;
        if (this.equalityBlocking && other.keys.length !== world.keys.length) continue;
        if (world.keys.every((k) => this.has[u].has(k))) {
          result[w] = u;
          break;
        }
      }
    }
    return result;
  }

  worldWitnessed(s: State, blocked: Blocked, w: number, key: number): boolean {
    const wanted = keyOf(this.store.nodes[key >> 1].a, (key & 1) === 1);
    for (const v of s.relation.succ[w]) {
      if (blocked[v] !== 'indirect' && this.has[v].has(wanted)) return true;
    }
    return false;
  }

  termWitnessed(s: State, w: number, key: number): boolean {
    const n = this.store.nodes[key >> 1];
    return this.range(s, w).some((t) => this.has[w].has(keyOf(this.store.substitute(n.a, n.name, t), (key & 1) === 1)));
  }

  /** The terms over which quantifiers range at w. */
  range(s: State, w: number): number[] {
    return this.domains === 'constant' ? s.terms : s.worlds[w].here;
  }

  needsSuccessor(s: State, blocked: Blocked, w: number): boolean {
    return this.conditions.includes('serial') && s.worlds[w].nu.length > 0
      && ![...s.relation.succ[w]].some((v) => blocked[v] !== 'indirect');
  }

  freshConstant(s: State, source = -1): number {
    const t = this.store.constant(`$${++this.constants}`, source);
    this.addTerm(s, t);
    return t;
  }

  /** Collects the witness rules and then the universal instances of one round. */
  round(s: State): Task[] {
    const blocked = this.blockers(s);
    const tasks: Task[] = [];
    s.worlds.forEach((world, w) => {
      if (blocked[w] !== null) return;
      for (const key of world.delta) if (!this.termWitnessed(s, w, key)) tasks.push({ t: 'exists', w, key });
      for (const key of world.pi) if (!this.worldWitnessed(s, blocked, w, key)) tasks.push({ t: 'world', w, key });
      if (this.needsSuccessor(s, blocked, w)) tasks.push({ t: 'serial', w });
    });
    // Something exists at every world: universal lines need at least one term.
    const universal = (w: number) => s.gamma.some((g) => g.w === w);
    if (this.domains === 'constant') {
      const needsTerm = s.terms.length === 0 && s.gamma.some((g) => blocked[g.w] === null);
      if (needsTerm && !tasks.some((t) => t.t === 'exists')) this.freshConstant(s);
    } else {
      s.worlds.forEach(({ here }, w) => {
        if (here.length > 0 || blocked[w] !== null || tasks.some((t) => t.t === 'exists' && t.w === w)) return;
        // If domains are related, what exists here matters elsewhere too.
        if (this.domains !== 'varying' || universal(w)) tasks.push({ t: 'exists', w, key: null });
      });
    }
    s.gamma.forEach((g, i) => {
      if (blocked[g.w] !== null) return;
      const seen = new Set(g.done.map((t) => this.classOf(s, t)));
      for (const term of this.range(s, g.w)) {
        const cls = this.classOf(s, term);
        if (seen.has(cls)) continue;
        seen.add(cls);
        tasks.push({ t: 'all', g: i, term });
      }
    });
    return tasks;
  }

  /** Performs one task; it may split the branch. */
  perform(s: State, task: Task): void {
    if (task.t === 'all') {
      const g = s.gamma[task.g];
      const n = this.store.nodes[g.key >> 1];
      // Branches share the records, so replace rather than mutate.
      s.gamma[task.g] = { w: g.w, key: g.key, done: [...g.done, task.term] };
      const sign = (g.key & 1) === 1;
      const instance = this.store.substitute(n.a, n.name, task.term);
      const from = [this.lineOf(g.w, g.key)];
      let dep = this.depOf(g.w, g.key);
      if (this.domains !== 'constant') {
        from.push(this.lineOf(g.w, this.existence(task.term)));
        dep |= this.depOf(g.w, this.existence(task.term));
      }
      this.push(s, g.w, instance, sign, sign ? '∀' : '¬∃', from, dep);
      return;
    }
    const blocked = this.blockers(s);
    if (blocked[task.w] !== null) return;
    if (task.t === 'serial') {
      if (this.needsSuccessor(s, blocked, task.w)) {
        const v = this.newWorld(s, task.w, s.worlds[task.w].dep);
        this.arrows(s, s.relation.add(task.w, v), 'serial', []);
      }
      return;
    }
    if (task.t === 'exists' && task.key === null) {
      if (s.worlds[task.w].here.length === 0) {
        this.witness(s, -1, s.worlds[task.w].dep, (state, t, dep) => this.exist(state, task.w, t, 'nonempty domain', [], dep));
      }
      return;
    }
    const key = task.key!;
    const n = this.store.nodes[key >> 1];
    const sign = (key & 1) === 1;
    const from = [this.lineOf(task.w, key)];
    const dep = this.depOf(task.w, key);
    if (task.t === 'world') {
      if (this.worldWitnessed(s, blocked, task.w, task.key)) return;
      const v = this.newWorld(s, task.w, dep | s.worlds[task.w].dep);
      const symbol = n.k === 'dia' ? '◇' : '¬□';
      this.arrows(s, s.relation.add(task.w, v), symbol, from);
      this.push(s, v, n.a, sign, symbol, from, s.worlds[v].dep);
      return;
    }
    if (this.termWitnessed(s, task.w, key)) return;
    const symbol = sign ? '∃' : '¬∀';
    const use = (state: State, t: number, why: Deps) => {
      if (this.domains !== 'constant') this.exist(state, task.w, t, symbol, from, why);
      this.push(state, task.w, this.store.substitute(n.a, n.name, t), sign, symbol, from, why);
    };
    const named = sign ? this.identified(n) : null;
    if (named !== null) use(s, named, dep);
    else this.witness(s, key >> 1, dep, use);
  }

  /** The term t if the formula is ∃x x = t: then t itself is the witness. */
  identified({ a, name }: Node): number | null {
    const { k, args } = this.store.nodes[a];
    if (k !== 'eq') return null;
    const isX = args.map((t) => this.store.terms[t].isVar && this.store.terms[t].name === name);
    const other = args[isX[0] ? 1 : 0];
    return isX[0] !== isX[1] && !this.store.mentions(other, name) ? other : null;
  }

  exist(s: State, w: number, t: number, rule: string, from: number[], dep: Deps): void {
    s.add.push({ w, key: this.existence(t), rule, from, dep });
  }

  /** The individuals of the finite pass, and null for a new one while there is room. */
  individuals(s: State): (number | null)[] {
    const classes = new Set<number>();
    const distinct: (number | null)[] = s.elements.filter((t) => classes.size < classes.add(this.classOf(s, t)).size);
    return distinct.length < this.maxDomain! ? [...distinct, null] : distinct;
  }

  /** Finite pass: a term stands for one of the individuals. */
  settle(s: State): void {
    const t = s.loose.shift()!;
    if (s.elements.some((e) => this.classOf(s, e) === this.classOf(s, t))) return;
    const choices = this.individuals(s);
    const parent = s.node;
    const states = this.split(s, choices.length);
    this.addPoint(0n, states, parent);
    states.forEach((state, i) => {
      const e = choices[i];
      if (e === null) state.elements.push(t);
      else this.push(state, 0, this.store.node('eq', '', [t, e]), true, 'finite domain', [], this.levelBit(state));
    });
  }

  /** Finds an individual: a new one, or in the finite pass any of the old ones too. */
  witness(s: State, source: number, dep: Deps, use: (s: State, t: number, dep: Deps) => void): void {
    if (this.maxDomain === undefined) {
      use(s, this.freshConstant(s, source), dep);
      return;
    }
    const choices = this.individuals(s);
    const parent = s.node;
    const states = this.split(s, choices.length);
    this.addPoint(dep, states, parent); // first, in case a new constant hits a limit
    states.forEach((state, i) => {
      let t = choices[i];
      if (t === null) {
        t = this.freshConstant(state, source);
        state.loose.pop();
        state.elements.push(t);
      }
      use(state, t, dep | this.levelBit(state));
    });
  }

  levelBit(s: State): Deps {
    return s.level === 0 ? 0n : 1n << BigInt(s.level);
  }

  /** Registers the branch point above the given alternatives. */
  addPoint(dep: Deps, states: State[], parent: TraceNode | null, origin = -1): void {
    if (states.length > 1) {
      this.points[states[0].level] = {
        origin, node: parent, child: states[0].node, conflict: dep, remaining: states.slice(1).reverse(), mark: this.trail.length,
      };
    }
  }

  /** Takes a branching out of the trace: the child closed without the lines it was given there. */
  unsplit(node: TraceNode, child: TraceNode, level: Deps): void {
    const keep = (l: TraceLine) => (l.dep! & level) === 0n;
    const clean = (n: TraceNode): void => {
      n.lines = n.lines.filter(keep);
      n.children.forEach(clean);
    };
    clean(child);
    node.lines.push(...child.lines);
    node.children = child.children;
    node.status = child.status;
  }

  /**
   * After a branch closed, returns the next branch that is not already refuted
   * by the same conflict, or null if the whole tableau is closed.
   */
  backjump(conflict: Deps): State | null {
    for (;;) {
      // Jump to the latest branch point the conflict uses.
      const level = conflict === 0n ? 0 : conflict.toString(2).length - 1;
      while (this.points.length > Math.max(level, 0) + 1) {
        const point = this.points.pop()!;
        this.idle.set(point.origin, (this.idle.get(point.origin) ?? 0) + 1);
        if (point.node) this.unsplit(point.node, point.child!, 1n << BigInt(this.points.length));
      }
      if (level <= 0) return null;
      const point = this.points[level];
      point.conflict |= conflict & ~(1n << BigInt(level));
      const next = point.remaining.pop();
      if (next) {
        point.child = next.node;
        this.undo(point.mark);
        return next;
      }
      this.useful.set(point.origin, (this.useful.get(point.origin) ?? 0) + 1);
      conflict = point.conflict;
      this.points.length = level;
    }
  }

  // ----- what the branch is still at odds with -----

  /**
   * Truth in the model the branch describes so far: what is written on it holds,
   * and no atom holds that is not written.
   */
  holds(s: State, w: number, id: number): boolean {
    const has = this.has[w];
    if (has.has(2 * id + 1)) return true;
    if (has.has(2 * id)) return false;
    const memo = 2 ** 30 * w + id;
    const known = this.truth.get(memo);
    if (known !== undefined) return known;
    const n = this.store.nodes[id];
    const instance = (t: number) => this.holds(s, w, this.store.substitute(n.a, n.name, t));
    const value = (): boolean => {
      switch (n.k) {
        case 'top': return true;
        case 'bot': return false;
        case 'atom': return n.name === EXISTS
          ? s.worlds[w].here.some((t) => this.classOf(s, t) === this.classOf(s, n.args[0]))
          : s.literals.some((l) => l.sign && l.w === w && this.store.nodes[l.id].name === n.name
            && this.sameArgs(s, n.args, this.store.nodes[l.id].args));
        case 'eq': return this.classOf(s, n.args[0]) === this.classOf(s, n.args[1]);
        case 'not': return !this.holds(s, w, n.a);
        case 'and': return this.holds(s, w, n.a) && this.holds(s, w, n.b);
        case 'or': return this.holds(s, w, n.a) || this.holds(s, w, n.b);
        case 'imp': return !this.holds(s, w, n.a) || this.holds(s, w, n.b);
        case 'iff': return this.holds(s, w, n.a) === this.holds(s, w, n.b);
        case 'box': return [...s.relation.succ[w]].every((v) => this.holds(s, v, n.a));
        case 'dia': return [...s.relation.succ[w]].some((v) => this.holds(s, v, n.a));
        case 'all': return this.individualsAt(s, w).every(instance);
        case 'ex': return this.individualsAt(s, w).some(instance);
      }
    };
    const result = value();
    this.truth.set(memo, result);
    return result;
  }

  /** One term for each individual over which quantifiers range at w. */
  individualsAt(s: State, w: number): number[] {
    const range = this.range(s, w);
    if (s.equations.length === 0) return range;
    const seen = new Set<number>();
    return range.filter((t) => seen.size < seen.add(this.classOf(s, t)).size);
  }

  /** In how many branches, roughly, the branch continues once the line is written. */
  branches(s: State, w: number, id: number, sign: boolean): number {
    const has = this.has[w];
    if (has.has(keyOf(id, !sign))) return 0;
    if (has.has(keyOf(id, sign))) return 1;
    const memo = 2 ** 30 * w + keyOf(id, sign);
    let result = this.counted.get(memo);
    if (result === undefined) this.counted.set(memo, (result = this.count(s, w, id, sign)));
    return result;
  }

  count(s: State, w: number, id: number, sign: boolean): number {
    const n = this.store.nodes[id];
    const sides = (a: boolean, b: boolean, both: boolean) => {
      const [x, y] = [this.branches(s, w, n.a, a), this.branches(s, w, n.b, b)];
      return both ? x * y : x + y;
    };
    switch (n.k) {
      case 'top': return sign ? 1 : 0;
      case 'bot': return sign ? 0 : 1;
      case 'atom':
        return !sign && this.holds(s, w, id) ? 0
          : sign && s.literals.some((l) => !l.sign && l.w === w && this.store.nodes[l.id].name === n.name
            && this.sameArgs(s, n.args, this.store.nodes[l.id].args)) ? 0 : 1;
      case 'eq': {
        const [a, b] = n.args.map((t) => this.classOf(s, t));
        if (!sign) return a === b ? 0 : 1;
        return s.differ.some((d) => {
          const [x, y] = [this.classOf(s, d.s), this.classOf(s, d.t)];
          return (x === a && y === b) || (x === b && y === a);
        }) ? 0 : 1;
      }
      case 'not': return this.branches(s, w, n.a, !sign);
      case 'and': return sides(sign, sign, sign);
      case 'or': return sides(sign, sign, !sign);
      case 'imp': return sides(!sign, sign, !sign);
      case 'iff': return sides(true, sign, true) + sides(false, !sign, true);
      case 'box': case 'dia':
        if ((n.k === 'box') !== sign) return Math.min(1, this.ahead(s.worlds[w].nu, n.a, sign));
        return [...s.relation.succ[w]].reduce((p, v) => p * this.branches(s, v, n.a, sign), 1);
      default:
        if ((n.k === 'all') !== sign) return 1;
        return this.individualsAt(s, w).every((t) => this.branches(s, w, this.store.substitute(n.a, n.name, t), sign) > 0) ? 1 : 0;
    }
  }

  /** The same for a line of a new world, of which only the necessities are known. */
  ahead(nu: number[], id: number, sign: boolean): number {
    const n = this.store.nodes[id];
    const known = (x: boolean) => nu.some((key) => this.store.nodes[key >> 1].a === id && ((key & 1) === 1) === x);
    if (known(!sign)) return 0;
    if (known(sign)) return 1;
    const sides = (a: boolean, b: boolean, both: boolean) => {
      const [x, y] = [this.ahead(nu, n.a, a), this.ahead(nu, n.b, b)];
      return both ? x * y : x + y;
    };
    switch (n.k) {
      case 'top': return sign ? 1 : 0;
      case 'bot': return sign ? 0 : 1;
      case 'not': return this.ahead(nu, n.a, !sign);
      case 'and': return sides(sign, sign, sign);
      case 'or': return sides(sign, sign, !sign);
      case 'imp': return sides(!sign, sign, !sign);
      case 'iff': return sides(true, sign, true) + sides(false, !sign, true);
      default: return 1;
    }
  }

  /**
   * How soon to write a line that the branch is at odds with; a lower number is sooner.
   * First come lines that close the branch at once. Otherwise few branches, old terms and
   * early worlds are better, and worst are formulas that have mostly branched in vain.
   */
  rank(w: number, id: number, branches: number): number {
    if (branches === 0) return 0;
    const origin = this.store.origin(id);
    const idle = this.idle.get(origin) ?? 0;
    const waste = idle / (idle + (this.useful.get(origin) ?? 0) + 5);
    return Math.min(branches, 4) + this.store.age(id) + w + 40 * waste;
  }

  /** The rank of an instance, or of its best instance if it is universal itself. */
  rankInstance(s: State, w: number, id: number, sign: boolean): number {
    if (this.has[w].has(keyOf(id, sign))) return Infinity;
    const n = this.store.nodes[id];
    if (n.k === (sign ? 'all' : 'ex')) {
      return Math.min(...this.individualsAt(s, w)
        .map((t) => this.rankInstance(s, w, this.store.substitute(n.a, n.name, t), sign)));
    }
    if (this.holds(s, w, id) !== sign) {
      this.atOdds = true;
      return this.rank(w, id, this.branches(s, w, id, sign));
    }
    // About a term that is not on the branch yet, such as f(a), the model is silent.
    const silent = this.functions && this.store.ground(id).some((t) => !s.termSet.has(t));
    return silent ? this.rank(w, id, this.branches(s, w, id, sign)) : Infinity;
  }

  /** Does what is most urgent to make the model of the branch fit its lines; false if it does. */
  repair(s: State): boolean {
    this.truth.clear();
    this.counted.clear();
    this.atOdds = false;
    let best = Infinity;
    let act: (() => void) | null = null;
    const offer = (rank: number, todo: () => void) => {
      if (rank >= best) return;
      best = rank;
      act = todo;
    };
    const offerWitness = (fits: boolean, rank: number, todo: () => void) => {
      if (!fits) this.atOdds = true;
      offer(rank + (fits ? LATER : 0), todo);
    };
    const blocked = this.blockers(s);
    s.beta.forEach(({ w, key }, i) => {
      const sides = this.alternatives(key);
      if (sides.some((side) => side.every(([x, sign]) => this.holds(s, w, x) === sign))) return;
      this.atOdds = true;
      const branches = sides.map((side) => side.reduce((p, [x, sign]) => p * this.branches(s, w, x, sign), 1));
      offer(this.rank(w, key >> 1, branches.reduce((a, b) => a + b)), () => this.divide(s, i));
    });
    s.gamma.forEach((g, i) => {
      if (blocked[g.w] !== null) return;
      const n = this.store.nodes[g.key >> 1];
      const done = new Set(g.done.map((t) => this.classOf(s, t)));
      for (const term of this.individualsAt(s, g.w)) {
        if (done.has(this.classOf(s, term))) continue;
        const instance = this.store.substitute(n.a, n.name, term);
        offer(this.rankInstance(s, g.w, instance, (g.key & 1) === 1), () => this.perform(s, { t: 'all', g: i, term }));
      }
    });
    s.worlds.forEach((world, w) => {
      if (blocked[w] !== null) return;
      for (const key of world.delta) {
        if (this.termWitnessed(s, w, key)) continue;
        const n = this.store.nodes[key >> 1];
        const fits = this.individualsAt(s, w)
          .some((t) => this.holds(s, w, this.store.substitute(n.a, n.name, t)) === ((key & 1) === 1));
        offerWitness(fits, this.store.age(key >> 1) + w, () => this.perform(s, { t: 'exists', w, key }));
      }
      for (const key of world.pi) {
        if (this.worldWitnessed(s, blocked, w, key)) continue;
        const { a } = this.store.nodes[key >> 1];
        const sign = (key & 1) === 1;
        const fits = [...s.relation.succ[w]].some((v) => blocked[v] !== 'indirect' && this.holds(s, v, a) === sign);
        const rank = this.ahead(world.nu, a, sign) === 0 ? 0 : this.store.age(key >> 1) + w;
        offerWitness(fits, rank, () => this.perform(s, { t: 'world', w, key }));
      }
    });
    if (!this.atOdds && this.accept !== undefined && this.tries < 20) {
      this.tries++;
      if (this.accept(this.snapshot(s))) {
        this.open = s;
        return false;
      }
    }
    if (act === null) return false;
    (act as () => void)();
    return true;
  }

  // ----- branches -----

  clone(s: State): State {
    return {
      worlds: s.worlds.map((w) => ({
        dep: w.dep, keys: [...w.keys], parent: w.parent, nu: [...w.nu], pi: [...w.pi], delta: [...w.delta], here: [...w.here],
      })),
      relation: s.relation.clone(),
      add: s.add.slice(s.addHead),
      addHead: 0,
      beta: [...s.beta],
      gamma: [...s.gamma],
      agenda: s.agenda.slice(s.agendaHead),
      agendaHead: 0,
      terms: [...s.terms],
      termSet: new Set(s.termSet),
      elements: [...s.elements],
      loose: [...s.loose],
      equations: [...s.equations],
      classOf: new Map(s.classOf),
      differ: [...s.differ],
      literals: [...s.literals],
      level: s.level,
      clusterDep: s.clusterDep,
      count: s.count,
      clash: s.clash,
      node: s.node,
    };
  }

  /** s becomes the first of n branches. */
  split(s: State, n: number): State[] {
    if (n === 1) return [s];
    s.level++;
    const states = [s, ...Array.from({ length: n - 1 }, () => this.clone(s))];
    const parent = s.node;
    if (parent) {
      parent.status = 'split';
      for (const state of states) {
        state.node = { lines: [], children: [], status: 'unfinished' };
        parent.children.push(state.node);
      }
    }
    return states;
  }

  alternatives(key: number): [number, boolean][][] {
    const n = this.store.nodes[key >> 1];
    switch (n.k) {
      case 'and': return [[[n.a, false]], [[n.b, false]]];
      case 'or': return [[[n.a, true]], [[n.b, true]]];
      case 'imp': return [[[n.a, false]], [[n.b, true]]];
      default: return (key & 1) === 1
        ? [[[n.a, true], [n.b, true]], [[n.a, false], [n.b, false]]]
        : [[[n.a, true], [n.b, false]], [[n.a, false], [n.b, true]]];
    }
  }

  /** Applies one branching rule, preferring one with an immediately closing side. */
  branch(s: State): boolean {
    let chosen = -1;
    for (let i = s.beta.length - 1; i >= 0; i--) {
      const { w, key } = s.beta[i];
      const has = this.has[w];
      const options = this.alternatives(key);
      if (options.some((side) => side.every(([id, sign]) => has.has(keyOf(id, sign))))) {
        s.beta.splice(i, 1); // already satisfied
        if (chosen > i) chosen--;
        continue;
      }
      const forced = options.some((side) => side.some(([id, sign]) => has.has(keyOf(id, !sign))));
      if (chosen < 0 || forced) chosen = i;
      if (forced) break;
    }
    if (chosen < 0) return false;
    this.divide(s, chosen);
    return true;
  }

  divide(s: State, chosen: number): void {
    const [{ w, key }] = s.beta.splice(chosen, 1);
    const sides = this.alternatives(key);
    const k = this.store.nodes[key >> 1].k;
    const symbol = k === 'and' ? '¬∧' : k === 'or' ? '∨' : k === 'imp' ? '→' : (key & 1) === 1 ? '↔' : '¬↔';
    const from = [this.lineOf(w, key)];
    const dep = this.depOf(w, key);
    const parent = s.node;
    const states = this.split(s, sides.length);
    states.forEach((state, i) => {
      for (const [id, sign] of sides[i]) this.push(state, w, id, sign, symbol, from, dep | this.levelBit(state));
    });
    this.addPoint(dep, states, parent, this.store.origin(key >> 1));
  }

  /** Expands one branch until it closes (returning the conflict) or is complete (null). */
  expand(s: State): Deps | null {
    for (;;) {
      if ((++this.steps & 127) === 0 && Date.now() > this.deadline) throw new Error(TIME_UP);
      if (this.total > this.limits.totalLines) throw new Error('size limit reached');
      if (s.clash !== null) {
        if (s.node) s.node.status = 'closed';
        return s.clash;
      }
      if (s.addHead < s.add.length) {
        this.write(s, s.add[s.addHead++]);
        continue;
      }
      s.add = [];
      s.addHead = 0;
      if (this.guided) {
        if (s.loose.length > 0) {
          this.settle(s);
          continue;
        }
        if (this.repair(s)) continue;
        if (this.open !== null) return null;
      }
      if (this.branch(s)) continue;
      if (s.loose.length > 0) {
        this.settle(s);
        continue;
      }
      if (s.agendaHead >= s.agenda.length) {
        s.agenda = this.round(s);
        s.agendaHead = 0;
        if (s.agenda.length === 0 && s.add.length === 0) {
          if (s.node) s.node.status = 'open';
          this.open = s;
          return null;
        }
        continue;
      }
      this.perform(s, s.agenda[s.agendaHead++]);
    }
  }

  snapshot(s: State): Branch {
    const blocked = this.blockers(s);
    const ids = new Map<number, number>();
    const cls = (t: number) => {
      const representative = this.classOf(s, t);
      let id = ids.get(representative);
      if (id === undefined) ids.set(representative, (id = ids.size));
      return id;
    };
    const terms = s.terms.map((t) => ({
      name: this.rename(this.store.terms[t].name), args: this.store.terms[t].args.map(cls), cls: cls(t),
    }));
    return {
      worlds: s.worlds.map((w, i) => ({
        lines: w.keys.map((key) => ({ sign: (key & 1) === 1, formula: this.store.toFormula(key >> 1, this.rename) })),
        blockedBy: blocked[i],
        here: this.domains === 'constant' ? undefined : [...new Set(w.here.map(cls))],
      })),
      access: s.relation.arrows(),
      terms,
      classes: ids.size,
      atoms: s.literals.filter((l) => l.sign).map((l) => ({
        name: this.store.nodes[l.id].name, tuple: [l.w, ...this.store.nodes[l.id].args.map(cls)],
      })),
    };
  }

  run(conclusion: Formula | null): Result {
    const root: TraceNode | null = this.tracing ? { lines: [], children: [], status: 'unfinished' } : null;
    const trace = root ?? undefined;
    const state: State = {
      worlds: [], relation: new Relation(this.conditions), add: [], addHead: 0, beta: [], gamma: [],
      agenda: [], agendaHead: 0, terms: [], termSet: new Set(), elements: [], loose: [], equations: [], classOf: new Map(),
      differ: [], literals: [], level: 0, clusterDep: 0n, count: 0, clash: null, node: root,
    };
    let limit = '';
    try {
      const w0 = this.newWorld(state, 0, 0n); // writes the premises itself when global
      if (!this.global) for (const p of this.premises) this.push(state, w0, p, true, 'premise', [], 0n);
      if (conclusion) this.push(state, w0, this.store.intern(conclusion), false, 'negated conclusion', [], 0n);
      for (let next: State | null = state; next !== null;) {
        const branch: State = next;
        let conflict: Deps | null;
        try {
          conflict = this.expand(branch);
          if (conflict === null) return { status: 'open', branch: this.snapshot(this.open!), trace };
        } catch (e) {
          if (!(e instanceof BranchLimit)) throw e;
          limit = e.message;
          // Nothing is known about this branch: depend on every branch point above it.
          conflict = (1n << BigInt(branch.level + 1)) - 2n;
        }
        next = this.backjump(conflict);
      }
    } catch (e) {
      const reason = e instanceof RangeError ? 'the problem is too large' : (e as Error).message;
      return { status: 'unknown', reason, trace };
    }
    return limit ? { status: 'unknown', reason: limit, trace } : { status: 'closed', trace };
  }
}

/**
 * Searches for a model of the premises and the negated conclusion (of the
 * premises alone if the conclusion is null). 'closed' means there is none.
 */
export function prove(premises: Formula[], conclusion: Formula | null, options: Options = {}): Result {
  return new Prover(premises, conclusion, options).run(conclusion);
}
