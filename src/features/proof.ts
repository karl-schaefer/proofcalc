/**
 * Turns the prover's trace into a tree for readers: lines that are printed alike
 * are merged, every line cites what it rests on, lines and branchings a closed
 * tree does not need are left out, and constants and line numbers are tidied.
 */
import type { Formula, Term } from '../syntax/ast.ts';
import type { FrameCondition } from '../logics.ts';
import type { TraceLine, TraceNode } from '../tableau/types.ts';
import { signature } from '../syntax/inspect.ts';
import { print, printTerm } from '../syntax/print.ts';

const BRANCHING = new Set(['¬∧', '∨', '→', '↔', '¬↔', '.3']);
/** The premises and the denied conclusion, with which every tree starts. */
const isStart = (l: TraceLine) => l.rule === 'premise' || l.rule === 'negated conclusion' || (l.rule === 'global premise' && l.world === 0);
const isAccess = (l: TraceLine) => l.to !== undefined;
/** An access line or an identity of worlds. */
const isRelation = (l: TraceLine) => l.to !== undefined || l.equal !== undefined;

/** A line with the lines it needs without citing them, such as the arrow to its world. */
interface Line extends TraceLine {
  needs: number[];
  /** Set on the first line of a new world; true if it alone shows that the world exists. */
  entry?: boolean;
}
interface Tree { lines: Line[]; children: Tree[]; status: TraceNode['status']; closedBy?: number[] }

// ----- citations -----

/** The earlier arrows that yield this one by a frame rule. */
function arrowSources(l: TraceLine, arrows: TraceLine[], conditions: FrameCondition[]): number[] | null {
  const find = (a: number, b: number) => arrows.find((r) => r.world === a && r.to === b)?.id;
  const [x, y] = [l.world, l.to!];
  const has = (c: FrameCondition) => conditions.includes(c);
  if (has('symmetric')) {
    const back = find(y, x);
    if (back !== undefined) return [back];
  }
  for (const { world, to } of arrows) {
    if (has('transitive') && world === x) {
      const [one, two] = [find(x, to!), find(to!, y)];
      if (one !== undefined && two !== undefined) return [one, two];
    }
    if (has('euclidean') && to === x) {
      const [one, two] = [find(world, x), find(world, y)];
      if (one !== undefined && two !== undefined) return one === two ? [one] : [one, two];
    }
  }
  return null;
}

/** The prover writes vRv for a new world v before the arrow wRv that leads to it; citations follow the swap. */
function arrivalsFirst(lines: TraceLine[], alias: Map<number, number>): TraceLine[] {
  const result = lines.map(({ dep, ...line }): TraceLine => line);
  for (let i = 0; i + 1 < result.length; i++) {
    const [loop, arrival] = [result[i], result[i + 1]];
    if (loop.rule !== 'reflexive' || arrival.to !== loop.to || arrival.world === arrival.to) continue;
    result.splice(i, 2, { ...arrival, id: loop.id }, { ...loop, id: arrival.id });
    alias.set(arrival.id, loop.id).set(loop.id, arrival.id);
    i++;
  }
  return result;
}

/** Merges repeated lines, gives new worlds their first line at once and completes the citations. */
function annotate(node: TraceNode, conditions: FrameCondition[], hideAccess: boolean, above: Line[] = [], alias = new Map<number, number>()): Tree {
  const path = [...above];
  const lines: Line[] = [];
  const resolve = (id: number) => alias.get(id) ?? id;
  const put = (line: Line) => {
    // The line's world must have been introduced.
    const entry = path.find((l) => l.entry && l.world === line.world)
      ?? path.find((l) => l.to === line.world && l.world !== line.world);
    if (entry && !isAccess(line)) line.needs.push(entry.id);
    lines.push(line);
    path.push(line);
  };
  for (const raw of arrivalsFirst(node.lines, alias)) {
    const from = raw.from.filter((id) => id > 0).map(resolve);
    // The prover derives F A from T ¬A; both are printed ¬A.
    if (raw.rule === '¬' && raw.sign === false) {
      alias.set(raw.id, from[0]);
      continue;
    }
    const arrows = path.filter(isAccess);
    const source = path.find((l) => l.id === from[0]);
    if (isRelation(raw)) {
      put({ ...raw, from: raw.rule === 'frame rule' ? arrowSources(raw, arrows, conditions) ?? from : from, needs: [] });
      if (/^(◇|¬□)$/.test(raw.rule) && source) {
        const f = source.formula as { k: string; a: Formula };
        const inner = f.k === 'not' ? (f.a as { a: Formula }) : f;
        put({
          id: raw.id + 0.5, world: raw.to!, sign: f.k === 'not' ? false : source.sign, formula: inner.a,
          rule: raw.rule, from, needs: [raw.id], entry: hideAccess,
        });
      }
      continue;
    }
    const twin = path.find((l) => l.entry !== undefined && l.world === raw.world && l.sign === raw.sign
      && print(l.formula!) === print(raw.formula!));
    if (twin) {
      alias.set(raw.id, twin.id);
      continue;
    }
    const line: Line = { ...raw, from, needs: [] };
    if (/^(□|¬◇)|domains$/.test(line.rule) && source) {
      const back = line.rule === 'shrinking domains';
      const arrow = arrows.find((r) => r.world === (back ? line : source).world && r.to === (back ? source : line).world);
      if (arrow) line.from = [from[0], arrow.id];
    }
    put(line);
  }
  return {
    lines, status: node.status,
    children: node.children.map((c) => annotate(c, conditions, hideAccess, path, new Map(alias))),
  };
}

// ----- why a branch closes -----

/** The equations, as few as possible, that make the goals equal; null if none do. */
function equationsFor(goals: [Term, Term][], equations: Line[]): Line[] | null {
  const follows = (used: Line[]) => {
    const terms = new Map<string, Term>();
    const add = (t: Term) => {
      terms.set(printTerm(t), t);
      if (t.k === 'fn') t.args.forEach(add);
    };
    const parent = new Map<string, string>();
    const find = (t: string): string => (parent.has(t) ? find(parent.get(t)!) : t);
    const union = (a: string, b: string) => {
      const [x, y] = [find(a), find(b)];
      if (x !== y) parent.set(x, y);
      return x !== y;
    };
    goals.flat().forEach(add);
    for (const { formula: f } of used) {
      if (f?.k !== 'eq') continue;
      add(f.left);
      add(f.right);
      union(printTerm(f.left), printTerm(f.right));
    }
    for (let changed = true; changed;) {
      changed = false;
      const seen = new Map<string, string>();
      for (const [name, t] of terms) {
        if (t.k !== 'fn' || t.args.length === 0) continue;
        const key = `${t.name} ${t.args.map((a) => find(printTerm(a))).join(' ')}`;
        const other = seen.get(key);
        if (other === undefined) seen.set(key, name);
        else if (union(name, other)) changed = true;
      }
    }
    return goals.every(([a, b]) => find(printTerm(a)) === find(printTerm(b)));
  };
  let used = equations;
  if (!follows(used)) return null;
  for (const e of [...equations].reverse()) {
    const rest = used.filter((x) => x !== e);
    if (follows(rest)) used = rest;
  }
  return used;
}

/** The lines that contradict each other on a closed branch. */
function reason(path: Line[]): Line[] | null {
  const formulas = path.filter((l) => l.formula);
  const absurd = formulas.find((l) => l.formula!.k === (l.sign ? 'bot' : 'top'));
  if (absurd) return [absurd];
  const seen = new Map<string, Line>();
  for (const l of formulas) {
    const shown = (sign: boolean, f: Formula) => `${l.world} ${sign ? '' : '¬'}${print(f, sign ? 0 : 5)}`;
    const opposite = seen.get(shown(!l.sign, l.formula!))
      ?? (l.sign && l.formula!.k === 'not' ? seen.get(shown(true, l.formula!.a)) : undefined);
    if (opposite) return [opposite, l];
    seen.set(shown(l.sign!, l.formula!), l);
    // T ¬A has absorbed F A.
    if (l.sign && l.formula!.k === 'not') seen.set(shown(false, l.formula!.a), l);
  }
  // Otherwise the contradiction rests on identities.
  const literals = formulas.map((l) => {
    const negated = l.sign && l.formula!.k === 'not';
    return { line: l, sign: l.sign! && !negated, f: negated ? (l.formula as { a: Formula }).a : l.formula! };
  });
  const equations = formulas.filter((l) => l.sign && l.formula!.k === 'eq');
  let best: Line[] | null = null;
  const consider = (goals: [Term, Term][], lines: Line[]) => {
    const used = equationsFor(goals, equations);
    if (used && (!best || used.length + lines.length < best.length)) best = [...used, ...lines];
  };
  for (const { line, sign, f } of literals) {
    if (sign) continue;
    if (f.k === 'eq') consider([[f.left, f.right]], [line]);
    if (f.k !== 'atom') continue;
    for (const other of literals) {
      if (!other.sign || other.f.k !== 'atom' || other.f.name !== f.name || other.line.world !== line.world) continue;
      const { args } = other.f;
      consider(f.args.map((t, i) => [t, args[i]]), [other.line, line]);
    }
  }
  return best;
}

// ----- leaving out what is not needed -----

const size = (t: Tree): number => t.lines.length + t.children.reduce((n, c) => n + size(c), 0);

/** Keeps the lines of a closed tree on which its closure rests, and returns their ids. */
function prune(tree: Tree, above: Line[] = []): { tree: Tree; used: Set<number> } {
  const path = [...above, ...tree.lines];
  let { lines, children, status } = tree;
  let used: Set<number>;
  if (children.length === 0) {
    const why = status === 'closed' ? reason(path) : null;
    used = new Set((why ?? path).map((l) => l.id));
    const last = why ? Math.max(...used) : Infinity;
    lines = lines.filter((l) => l.id <= last);
  } else {
    const done = children.map((c) => ({
      ...prune(c, path), split: c.lines.filter((l) => BRANCHING.has(l.rule) && l.from[0] === c.lines[0]?.from[0]).map((l) => l.id),
    }));
    // A side that closes without its new lines makes the branching superfluous.
    const enough = done.filter((c) => !c.split.some((id) => c.used.has(id))).sort((a, b) => size(a.tree) - size(b.tree))[0];
    if (enough) {
      used = enough.used;
      lines = [...lines, ...enough.tree.lines];
      ({ children, status } = enough.tree);
    } else {
      used = new Set(done.flatMap((c) => [...c.used]));
      children = done.map((c) => c.tree);
    }
  }
  const kept: Line[] = [];
  for (const l of [...lines].reverse()) {
    if (!used.has(l.id) && !isStart(l)) continue;
    if (used.has(l.id)) for (const id of [...l.from, ...l.needs]) used.add(id);
    kept.unshift(l);
  }
  return { tree: { lines: kept, children, status }, used };
}

// ----- names and numbers -----

function renamed(f: Formula, names: (name: string) => string): Formula {
  const term = (t: Term): Term => (t.k === 'var' ? t : { k: 'fn', name: names(t.name), args: t.args.map(term) });
  switch (f.k) {
    case 'atom': return { ...f, args: f.args.map(term) };
    case 'eq': return { k: 'eq', left: term(f.left), right: term(f.right) };
    case 'top': case 'bot': return f;
    case 'and': case 'or': case 'imp': case 'iff': return { ...f, a: renamed(f.a, names), b: renamed(f.b, names) };
    default: return { ...f, a: renamed(f.a, names) };
  }
}

const letters = (f: Formula): string[] => {
  if (f.k === 'all' || f.k === 'ex') return [f.v, ...letters(f.a)];
  if ('b' in f) return [...letters(f.a), ...letters(f.b)];
  return 'a' in f ? letters(f.a) : f.k === 'atom' ? [f.name] : [];
};

function tidy(tree: Tree, argument: Formula[]): TraceNode {
  const { funcs } = signature(argument);
  const taken = new Set([...funcs.keys(), ...argument.flatMap(letters)]);
  const free = [...'abcdeghijklmno'].filter((c) => !taken.has(c));
  const constants = new Map<string, string>();
  const nameOf = (name: string): string => {
    if (funcs.has(name)) return name;
    let shown = constants.get(name);
    if (!shown) {
      const n = constants.size;
      shown = free[n] ?? `a${n - free.length + 1}`;
      for (let i = n; taken.has(shown); i++) shown = `a${i + 1}`;
      taken.add(shown);
      constants.set(name, shown);
    }
    return shown;
  };
  const worlds = new Map<number, number>([[0, 0]]);
  const world = (w: number) => worlds.get(w) ?? (worlds.set(w, worlds.size), worlds.size - 1);
  const numbers = new Map<number, number>();
  const walk = (t: Tree): TraceNode => ({
    status: t.status,
    lines: t.lines.map(({ needs, entry, ...l }) => {
      const id = numbers.size + 1;
      numbers.set(l.id, id);
      return {
        ...l, id, world: world(l.world), from: l.from.map((i) => numbers.get(i)!),
        ...(isAccess(l) ? { to: world(l.to!) } : l.equal !== undefined ? { equal: world(l.equal) } : { formula: renamed(l.formula!, nameOf) }),
      };
    }),
    children: t.children.map(walk),
    ...(t.closedBy ? { closedBy: t.closedBy.map((i) => numbers.get(i)!) } : {}),
  });
  // The argument comes first, before such lines as wRw.
  const lines = [...tree.lines.filter(isStart), ...tree.lines.filter((l) => !isStart(l))];
  return walk({ ...tree, lines });
}

/**
 * Without access lines, for S5, where all worlds of a tree see each other. With global
 * premises they stay, since a premise may be the first thing said about a new world.
 */
export const universal = (conditions: FrameCondition[], global: boolean) =>
  !global && conditions.includes('reflexive') && conditions.includes('euclidean');

function withoutAccess(tree: Tree): Tree {
  const gone = new Set<number>();
  const walk = (t: Tree): Tree => {
    for (const l of t.lines) if (isAccess(l)) gone.add(l.id);
    const keep = (ids: number[]) => ids.filter((id) => !gone.has(id));
    return {
      ...t,
      lines: t.lines.filter((l) => !isAccess(l)).map((l) => ({ ...l, from: keep(l.from), needs: keep(l.needs) })),
      children: t.children.map(walk),
    };
  };
  return walk(tree);
}

export function present(root: TraceNode, closed: boolean, conditions: FrameCondition[], global: boolean, argument: Formula[]): TraceNode {
  const hideAccess = universal(conditions, global);
  let tree = annotate(root, conditions, hideAccess);
  if (closed) tree = prune(tree).tree;
  if (hideAccess) tree = withoutAccess(tree);
  return tidy(cite(tree), argument);
}

/** Notes on each closed branch the lines that close it. */
function cite(tree: Tree, above: Line[] = []): Tree {
  const path = [...above, ...tree.lines];
  if (tree.children.length > 0) return { ...tree, children: tree.children.map((c) => cite(c, path)) };
  const why = tree.status === 'closed' ? reason(path) : null;
  return why ? { ...tree, closedBy: why.map((l) => l.id).sort((a, b) => a - b) } : tree;
}

/** The closing lines of a tree whose lines were numbered again; none if one of them was left out. */
export const closing = (ids: number[] | undefined, number: Map<number, number>): number[] | undefined =>
  (ids?.every((id) => number.has(id)) ? ids.map((id) => number.get(id)!) : undefined);
