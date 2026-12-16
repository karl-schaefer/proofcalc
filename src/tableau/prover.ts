/**
 * Signed, labelled tableau (docs/spec/rules.md). A depth-first search over
 * branches; each branch is saturated in rounds until it closes, is open and
 * complete, or exceeds a limit.
 */
import type { Formula } from '../syntax/ast.ts';
import type { Condition } from '../logics.ts';
import { signature } from '../syntax/inspect.ts';
import { Relation } from './frame.ts';
import { Store } from './store.ts';

export interface Limits {
  lines: number; // per branch
  totalLines: number;
  worlds: number;
  terms: number;
  ms: number;
}

export const DEFAULT_LIMITS: Limits = { lines: 3000, totalLines: 400000, worlds: 150, terms: 120, ms: 5000 };

export interface TraceLine {
  id: number;
  world: number;
  /** A formula line, or for an access line the world reached. */
  sign?: boolean;
  formula?: Formula;
  to?: number;
  rule: string;
  from: number[];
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
  worlds: { lines: SignedFormula[]; blockedBy: number | 'indirect' | null }[];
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
  limits?: Partial<Limits>;
  trace?: boolean;
  /** Finite-witness pass: at most this many new constants, existing terms tried first. */
  maxDomain?: number;
}

type Blocked = (number | 'indirect' | null)[];
/** The set of branch points something depends on, as a bit mask of their levels. */
type Deps = bigint;

/** A branch point that still has alternatives to try. */
interface Point { conflict: Deps; remaining: State[] }

interface World {
  has: Map<number, Deps>; // 2 * formula id + sign
  dep: Deps; // why the world exists
  keys: number[];
  parent: number;
  nu: number[];
  pi: number[];
  delta: number[];
}

interface Pending { w: number; key: number; rule: string; from: number[]; dep: Deps }
interface Universal { w: number; key: number; done: number[] }
type Task =
  | { t: 'world'; w: number; key: number }
  | { t: 'exists'; w: number; key: number }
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
  equations: [number, number][];
  classOf: Map<number, number>; // congruence, only filled once there are equations
  differ: { s: number; t: number; dep: Deps }[];
  literals: { w: number; id: number; sign: boolean; dep: Deps }[];
  eqDep: Deps; // union over all equations
  level: number; // number of branch points above this branch
  /** Why the worlds of a cluster logic exist: there one arrow can follow from any world. */
  clusterDep: Deps;
  where: Map<string, number>; // "world key" -> trace line id
  constants: number;
  count: number;
  clash: Deps | null;
  node: TraceNode | null;
}

const keyOf = (id: number, sign: boolean) => 2 * id + (sign ? 1 : 0);

/** A branch exceeded one of its limits; other branches can still be searched. */
class BranchLimit extends Error {}

class Prover {
  store = new Store();
  conditions: Condition[];
  global: boolean;
  limits: Limits;
  tracing: boolean;
  maxDomain: number | undefined;
  cluster: boolean;
  blocking: boolean;
  equalityBlocking: boolean;
  premises: number[];
  total = 0;
  steps = 0;
  deadline: number;
  lineId = 0;
  reserved: Set<string>;
  names = new Map<string, string>();
  open: State | null = null;
  points: Point[] = [];

  constructor(premises: Formula[], conclusion: Formula | null, options: Options) {
    this.conditions = options.conditions ?? [];
    this.global = options.global ?? false;
    this.limits = { ...DEFAULT_LIMITS, ...options.limits };
    this.tracing = options.trace ?? false;
    this.maxDomain = options.maxDomain;
    const has = (c: Condition) => this.conditions.includes(c);
    const cluster = has('euclidean') || (has('symmetric') && has('transitive'));
    this.cluster = cluster;
    this.blocking = !cluster && (has('transitive') || (this.global && premises.length > 0));
    this.equalityBlocking = has('symmetric');
    this.deadline = Date.now() + this.limits.ms;
    this.premises = premises.map((p) => this.store.intern(p));
    this.reserved = new Set(signature(conclusion ? [...premises, conclusion] : premises).funcs.keys());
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

  depOf(s: State, w: number, key: number): Deps {
    return s.worlds[w].has.get(key) ?? 0n;
  }

  lineOf(s: State, w: number, key: number): number {
    return s.node ? s.where.get(`${w} ${key}`) ?? -1 : -1;
  }

  newWorld(s: State, parent: number, dep: Deps): number {
    if (s.worlds.length >= this.limits.worlds) throw new BranchLimit('world limit reached');
    const w = s.worlds.push({ has: new Map(), dep, keys: [], parent, nu: [], pi: [], delta: [] }) - 1;
    if (this.cluster) s.clusterDep |= dep;
    this.arrows(s, s.relation.addWorld(), 'reflexive', []);
    if (this.global) for (const p of this.premises) this.push(s, w, p, true, 'global premise', [], dep);
    return w;
  }

  arrows(s: State, added: [number, number][], rule: string, from: number[]): void {
    added.forEach(([x, y], i) => {
      this.record(s, { world: x, to: y, rule: i === 0 ? rule : 'frame rule', from });
      for (const key of s.worlds[x].nu) this.propagate(s, x, key, y);
    });
  }

  /** Applies the ν rule of line `key` at w to the successor v. */
  propagate(s: State, w: number, key: number, v: number): void {
    const n = this.store.nodes[key >> 1];
    const symbol = n.k === 'box' ? '□' : '¬◇';
    const from = [this.lineOf(s, w, key)];
    const dep = this.depOf(s, w, key) | s.worlds[w].dep | s.worlds[v].dep | s.clusterDep;
    this.push(s, v, n.a, (key & 1) === 1, symbol, from, dep);
    if (s.relation.transitive) s.add.push({ w: v, key, rule: `${symbol} (transitive)`, from, dep });
  }

  addTerm(s: State, t: number): void {
    if (s.termSet.has(t)) return;
    for (const arg of this.store.terms[t].args) this.addTerm(s, arg);
    if (s.terms.length >= this.limits.terms) throw new BranchLimit('term limit reached');
    s.termSet.add(t);
    s.terms.push(t);
    if (s.equations.length > 0) {
      this.congruence(s);
      this.checkIdentity(s);
    }
  }

  classOf(s: State, t: number): number {
    return s.classOf.get(t) ?? t;
  }

  /** Recomputes the congruence closure of the equations over the branch terms. */
  congruence(s: State): void {
    const parent = new Map<number, number>();
    const find = (t: number): number => {
      let p = parent.get(t);
      if (p === undefined) return t;
      p = find(p);
      parent.set(t, p);
      return p;
    };
    const union = (a: number, b: number) => {
      const x = find(a);
      const y = find(b);
      if (x === y) return false;
      parent.set(Math.max(x, y), Math.min(x, y));
      return true;
    };
    for (const [a, b] of s.equations) union(a, b);
    for (let changed = true; changed;) {
      changed = false;
      const seen = new Map<string, number>();
      for (const t of s.terms) {
        const node = this.store.terms[t];
        if (node.args.length === 0) continue;
        const key = `${node.name} ${node.args.map(find).join()}`;
        const other = seen.get(key);
        if (other === undefined) seen.set(key, t);
        else if (union(t, other)) changed = true;
      }
    }
    s.classOf = new Map(s.terms.map((t) => [t, find(t)]));
  }

  sameArgs(s: State, a: number[], b: number[]): boolean {
    return a.every((t, i) => this.classOf(s, t) === this.classOf(s, b[i]));
  }

  /** After the congruence has grown, any literal may have become contradictory. */
  checkIdentity(s: State): void {
    const differ = s.differ.find((d) => this.classOf(s, d.s) === this.classOf(s, d.t));
    if (differ) s.clash = differ.dep | s.eqDep;
    const key = (l: State['literals'][number]) => {
      const n = this.store.nodes[l.id];
      return `${l.w} ${n.name} ${n.args.map((t) => this.classOf(s, t)).join()}`;
    };
    const positive = new Map(s.literals.filter((l) => l.sign).map((l) => [key(l), l.dep]));
    const negative = s.literals.find((l) => !l.sign && positive.has(key(l)));
    if (negative) s.clash = negative.dep | positive.get(key(negative))! | s.eqDep;
  }

  write(s: State, { w, key, rule, from, dep }: Pending): void {
    const world = s.worlds[w];
    if (world.has.has(key)) return;
    const id = key >> 1;
    const sign = (key & 1) === 1;
    world.has.set(key, dep);
    world.keys.push(key);
    this.total++;
    if (++s.count > this.limits.lines) throw new BranchLimit('line limit reached');
    if (s.node) {
      const line = this.record(s, { world: w, sign, formula: this.store.toFormula(id, this.rename), rule, from });
      s.where.set(`${w} ${key}`, line);
    }
    const opposite = world.has.get(key ^ 1);
    if (opposite !== undefined) {
      s.clash = dep | opposite;
      return;
    }
    const n = this.store.nodes[id];
    const source = [this.lineOf(s, w, key)];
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
        for (const t of n.args) this.addTerm(s, t);
        for (const l of s.literals) {
          if (l.w !== w || l.sign === sign) continue;
          const m = this.store.nodes[l.id];
          if (m.name === n.name && this.sameArgs(s, n.args, m.args)) s.clash = dep | l.dep | s.eqDep;
        }
        s.literals.push({ w, id, sign, dep });
        break;
      }
      case 'eq': {
        const [a, b] = n.args;
        this.addTerm(s, a);
        this.addTerm(s, b);
        if (sign) {
          s.equations.push([a, b]);
          s.eqDep |= dep;
          this.congruence(s);
          this.checkIdentity(s);
        } else {
          if (this.classOf(s, a) === this.classOf(s, b)) s.clash = dep | s.eqDep;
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
        if (result[u] !== null || other.has.size < world.has.size) continue;
        if (this.equalityBlocking && other.has.size !== world.has.size) continue;
        if (world.keys.every((k) => other.has.has(k))) {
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
      if (blocked[v] !== 'indirect' && s.worlds[v].has.has(wanted)) return true;
    }
    return false;
  }

  termWitnessed(s: State, w: number, key: number): boolean {
    const n = this.store.nodes[key >> 1];
    return s.terms.some((t) => s.worlds[w].has.has(keyOf(this.store.substitute(n.a, n.name, t), (key & 1) === 1)));
  }

  needsSuccessor(s: State, blocked: Blocked, w: number): boolean {
    return this.conditions.includes('serial') && s.worlds[w].nu.length > 0
      && ![...s.relation.succ[w]].some((v) => blocked[v] !== 'indirect');
  }

  freshConstant(s: State): number {
    const t = this.store.term(false, `$${++s.constants}`);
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
    // The domain is not empty: universal lines need at least one term.
    const needsTerm = s.terms.length === 0 && s.gamma.some((g) => blocked[g.w] === null);
    if (needsTerm && !tasks.some((t) => t.t === 'exists')) this.freshConstant(s);
    s.gamma.forEach((g, i) => {
      if (blocked[g.w] !== null) return;
      const seen = new Set(g.done.map((t) => this.classOf(s, t)));
      for (const term of s.terms) {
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
      this.push(s, g.w, instance, sign, sign ? '∀' : '¬∃', [this.lineOf(s, g.w, g.key)], this.depOf(s, g.w, g.key));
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
    const n = this.store.nodes[task.key >> 1];
    const sign = (task.key & 1) === 1;
    const from = [this.lineOf(s, task.w, task.key)];
    const dep = this.depOf(s, task.w, task.key);
    if (task.t === 'world') {
      if (this.worldWitnessed(s, blocked, task.w, task.key)) return;
      const v = this.newWorld(s, task.w, dep | s.worlds[task.w].dep);
      const symbol = n.k === 'dia' ? '◇' : '¬□';
      this.arrows(s, s.relation.add(task.w, v), symbol, from);
      this.push(s, v, n.a, sign, symbol, from, s.worlds[v].dep);
      return;
    }
    if (this.termWitnessed(s, task.w, task.key)) return;
    const symbol = sign ? '∃' : '¬∀';
    const instantiate = (state: State, t: number, why: Deps) =>
      this.push(state, task.w, this.store.substitute(n.a, n.name, t), sign, symbol, from, why);
    if (this.maxDomain === undefined) {
      instantiate(s, this.freshConstant(s), dep);
      return;
    }
    const seen = new Set<number>();
    const choices: (number | null)[] = s.terms.filter((t) => {
      const cls = this.classOf(s, t);
      if (seen.has(cls)) return false;
      seen.add(cls);
      return true;
    });
    if (s.constants < this.maxDomain) choices.push(null); // a new constant
    if (choices.length === 0) return;
    const states = this.split(s, choices.length);
    this.addPoint(dep, states); // first, in case a new constant hits a limit
    states.forEach((state, i) => instantiate(state, choices[i] ?? this.freshConstant(state), dep | this.levelBit(state)));
  }

  levelBit(s: State): Deps {
    return s.level === 0 ? 0n : 1n << BigInt(s.level);
  }

  /** Registers the branch point above the given alternatives. */
  addPoint(dep: Deps, states: State[]): void {
    if (states.length > 1) this.points[states[0].level] = { conflict: dep, remaining: states.slice(1).reverse() };
  }

  /**
   * After a branch closed, returns the next branch that is not already refuted
   * by the same conflict, or null if the whole tableau is closed.
   */
  backjump(conflict: Deps): State | null {
    for (;;) {
      // Without a trace, jump to the latest branch point the conflict uses.
      const level = this.tracing ? this.points.length - 1
        : conflict === 0n ? 0 : conflict.toString(2).length - 1;
      if (level <= 0) return null;
      this.points.length = level + 1;
      const point = this.points[level];
      point.conflict |= conflict & ~(1n << BigInt(level));
      const next = point.remaining.pop();
      if (next) return next;
      conflict = point.conflict;
      this.points.length = level;
    }
  }

  // ----- branches -----

  clone(s: State): State {
    return {
      worlds: s.worlds.map((w) => ({
        has: new Map(w.has), dep: w.dep, keys: [...w.keys], parent: w.parent, nu: [...w.nu], pi: [...w.pi], delta: [...w.delta],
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
      equations: [...s.equations],
      classOf: new Map(s.classOf),
      differ: [...s.differ],
      literals: [...s.literals],
      eqDep: s.eqDep,
      level: s.level,
      clusterDep: s.clusterDep,
      where: s.node ? new Map(s.where) : s.where,
      constants: s.constants,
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
    let sides: [number, boolean][][] = [];
    for (let i = s.beta.length - 1; i >= 0; i--) {
      const { w, key } = s.beta[i];
      const has = s.worlds[w].has;
      const options = this.alternatives(key);
      if (options.some((side) => side.every(([id, sign]) => has.has(keyOf(id, sign))))) {
        s.beta.splice(i, 1); // already satisfied
        if (chosen > i) chosen--;
        continue;
      }
      const forced = options.some((side) => side.some(([id, sign]) => has.has(keyOf(id, !sign))));
      if (chosen < 0 || forced) {
        chosen = i;
        sides = options;
      }
      if (forced) break;
    }
    if (chosen < 0) return false;
    const [{ w, key }] = s.beta.splice(chosen, 1);
    const k = this.store.nodes[key >> 1].k;
    const symbol = k === 'and' ? '¬∧' : k === 'or' ? '∨' : k === 'imp' ? '→' : (key & 1) === 1 ? '↔' : '¬↔';
    const from = [this.lineOf(s, w, key)];
    const dep = this.depOf(s, w, key);
    const states = this.split(s, sides.length);
    states.forEach((state, i) => {
      for (const [id, sign] of sides[i]) this.push(state, w, id, sign, symbol, from, dep | this.levelBit(state));
    });
    this.addPoint(dep, states);
    return true;
  }

  /** Expands one branch until it closes (returning the conflict) or is complete (null). */
  expand(s: State): Deps | null {
    for (;;) {
      if ((++this.steps & 127) === 0 && Date.now() > this.deadline) throw new Error('time limit reached');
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
      if (this.branch(s)) continue;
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
      agenda: [], agendaHead: 0, terms: [], termSet: new Set(), equations: [], classOf: new Map(),
      differ: [], literals: [], eqDep: 0n, level: 0, clusterDep: 0n, where: new Map(), constants: 0, count: 0, clash: null, node: root,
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
