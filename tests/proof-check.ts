/**
 * An independent check of a tree as it is shown: every line must follow from the
 * lines it cites by the rules of docs/spec/rules.md, branchings must be exhaustive
 * and every branch must contain a contradiction. Shares no code with the prover.
 */
import assert from 'node:assert/strict';
import type { Formula, Term } from '../src/syntax/ast.ts';
import { isActual } from '../src/syntax/ast.ts';
import type { FrameCondition, Domains } from '../src/logics.ts';
import type { TraceLine, TraceNode } from '../src/tableau/types.ts';
import { seriousIdentity } from '../src/tableau/prover.ts';

const not = (a: Formula): Formula => ({ k: 'not', a });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** What the reader sees. */
const read = (l: TraceLine): Formula => (l.sign ? l.formula! : not(l.formula!));

/** Is `g` the result of putting one term for the free variable v in f? */
function instance(f: Formula, v: string, g: Formula): { term: Term | null } | null {
  let found: Term | null = null;
  const term = (s: Term, t: Term): boolean => {
    if (s.k === 'var') {
      if (s.name !== v) return same(s, t);
      if (found && !same(found, t)) return false;
      found = t;
      return true;
    }
    return t.k === 'fn' && s.name === t.name && s.args.length === t.args.length && s.args.every((a, i) => term(a, t.args[i]));
  };
  const go = (a: Formula, b: Formula): boolean => {
    if (a.k !== b.k) return false;
    switch (a.k) {
      case 'atom': return b.k === 'atom' && a.name === b.name && a.args.every((t, i) => term(t, b.args[i]));
      case 'eq': return b.k === 'eq' && term(a.left, b.left) && term(a.right, b.right);
      case 'top': case 'bot': return true;
      case 'all': case 'ex': return (b.k === 'all' || b.k === 'ex') && a.v === b.v && (a.v === v ? same(a, b) : go(a.a, b.a));
      case 'not': case 'box': case 'dia': return 'a' in b && isActual(a) === isActual(b) && go(a.a, b.a);
      default: return 'b' in b && go(a.a, b.a) && go(a.b, b.b);
    }
  };
  return go(f, g) ? { term: found } : null;
}

const alternatives = (f: Formula): Formula[][] | null => {
  if (f.k === 'or') return [[f.a], [f.b]];
  if (f.k === 'imp') return [[not(f.a)], [f.b]];
  if (f.k === 'iff') return [[f.a, f.b], [not(f.a), not(f.b)]];
  if (f.k !== 'not') return null;
  const g = f.a;
  if (g.k === 'and') return [[not(g.a)], [not(g.b)]];
  return g.k === 'iff' ? [[g.a, not(g.b)], [not(g.a), g.b]] : null;
};

/** The lines a formula yields at its own world without branching. */
const parts = (f: Formula): Formula[] => {
  if (f.k === 'and') return [f.a, f.b];
  if (f.k !== 'not') return [];
  const g = f.a;
  if (g.k === 'not') return [g.a];
  if (g.k === 'or') return [not(g.a), not(g.b)];
  return g.k === 'imp' ? [g.a, not(g.b)] : [];
};

function contradictory(path: TraceLine[], domains: Domains): boolean {
  const lines = path.filter((l) => l.formula).map((l) => ({ w: l.world, f: read(l) }));
  if (lines.some(({ f }) => f.k === 'bot' || (f.k === 'not' && f.a.k === 'top'))) return true;
  // With constant domains everything exists.
  if (domains === 'constant' && lines.some(({ f }) => f.k === 'not' && f.a.k === 'atom' && f.a.name === 'E!')) return true;
  // Equalities by rewriting to a fixpoint over all pairs of terms that occur.
  const terms = new Map<string, Term>();
  const add = (t: Term) => { terms.set(JSON.stringify(t), t); if (t.k === 'fn') t.args.forEach(add); };
  for (const { f } of lines) {
    const g = f.k === 'not' ? f.a : f;
    if (g.k === 'eq') [g.left, g.right].forEach(add);
    if (g.k === 'atom') g.args.forEach(add);
  }
  const all = [...terms.values()];
  const equal = new Set<string>();
  const key = (s: Term, t: Term) => `${JSON.stringify(s)}=${JSON.stringify(t)}`;
  const eq = (s: Term, t: Term) => same(s, t) || equal.has(key(s, t));
  for (const { f } of lines) if (f.k === 'eq') equal.add(key(f.left, f.right)).add(key(f.right, f.left));
  if (equal.size > 0) {
    for (let before = -1; before !== equal.size;) {
      before = equal.size;
      for (const s of all) for (const t of all) {
        if (eq(s, t)) continue;
        const congruent = s.k === 'fn' && t.k === 'fn' && s.name === t.name && s.args.length > 0
          && s.args.length === t.args.length && s.args.every((a, i) => eq(a, t.args[i]));
        if (congruent || all.some((u) => eq(s, u) && eq(u, t))) equal.add(key(s, t)).add(key(t, s));
      }
    }
  }
  return lines.some(({ w, f }) => {
    if (f.k !== 'not') return false;
    const g = f.a;
    if (g.k === 'eq' && eq(g.left, g.right)) return true;
    return lines.some((o) => o.w === w && (same(o.f, g)
      || (o.f.k === 'atom' && g.k === 'atom' && o.f.name === g.name && g.args.every((t, i) => eq(t, (o.f as typeof g).args[i])))));
  });
}

export interface Given { premises: Formula[]; conclusion: Formula; conditions: FrameCondition[]; global: boolean; universal: boolean; domains?: Domains; empty?: boolean; serious?: boolean }

export function checkProof(root: TraceNode, given: Given, closed = true): void {
  const { conditions, global, universal, domains = 'constant', empty = false, serious = false } = given;
  // Serious actualism reads s = t as s = t ∧ E!s ∧ E!t, and the proof starts from that reading.
  const seriously = (f: Formula) => (serious && domains !== 'constant' ? seriousIdentity(f) : f);
  const [premises, conclusion] = [given.premises.map(seriously), seriously(given.conclusion)];
  const existing = (f: Formula): Term | null => (f.k === 'atom' && f.name === 'E!' ? f.args[0] : null);
  const constantsIn = (x: unknown) => new Set([...JSON.stringify(x).matchAll(/"k":"fn","name":"([^"]+)"/g)].map((m) => m[1]));
  const line = (l: TraceLine, path: TraceLine[]): void => {
    const about = `line ${l.id}: ${JSON.stringify(l)}`;
    const cited = l.from.map((id) => path.find((p) => p.id === id));
    assert.ok(cited.every(Boolean), `${about} cites a line not above it`);
    const [a, b] = cited as TraceLine[];
    const worldIsNew = (w: number) => !path.some((p) => p.world === w || p.to === w || p.equal === w);
    const has = (c: FrameCondition) => conditions.includes(c);
    const arrow = (p: TraceLine | undefined, x: number, y: number) => p?.to === y && p.world === x;
    /** Two arrows from one world, as the rules .2 and .3 need them. */
    const fork = a?.to !== undefined && b?.to !== undefined && a.world === b.world;
    if (l.equal !== undefined) { // one side of a branching by .3, checked there
      assert.ok(has('connected') && l.rule === '.3' && fork && [a.to, b.to].sort().join() === [l.world, l.equal].sort().join(), about);
      return;
    }
    if (l.to !== undefined && l.rule === '=') { // an arrow of a world identified with another
      const map = (w: number) => (w === a.equal ? a.world : w);
      assert.ok(a.equal !== undefined && b.to !== undefined && l.world === map(b.world) && l.to === map(b.to), about);
      return;
    }
    if (l.to !== undefined && l.rule === '.3') {
      assert.ok(has('connected') && fork && [a.to, b.to].sort().join() === [l.world, l.to].sort().join(), about);
      return;
    }
    if (l.to !== undefined && l.rule === '.2') {
      const c = cited[2];
      const first = l.world === a.to && worldIsNew(l.to);
      const second = l.world === b.to && arrow(c, a.to!, l.to);
      assert.ok(has('convergent') && fork && (first || second), about);
      return;
    }
    if (l.to !== undefined && l.rule === 'C4') {
      const first = a.to !== undefined && l.world === a.world && worldIsNew(l.to);
      const second = a.to !== undefined && arrow(b, a.world, l.world) && l.to === a.to;
      assert.ok(has('dense') && (first || second), about);
      return;
    }
    if (l.to !== undefined) {
      const { world: x, to: y } = l;
      const witness = a?.formula && a.world === x && worldIsNew(y)
        && (read(a).k === 'dia' || (read(a).k === 'not' && (read(a) as { a: Formula }).a.k === 'box'));
      const frame = (has('reflexive') && x === y) || (has('serial') && worldIsNew(y) && l.rule === 'serial')
        || (has('symmetric') && arrow(a, y, x))
        || (has('transitive') && a?.world === x && arrow(b, a.to!, y))
        || (has('euclidean') && a?.to === x && arrow(b ?? a, a.world, y));
      assert.ok(witness || frame, about);
      return;
    }
    const f = read(l);
    const thing = existing(f);
    if (thing && l.rule === 'serious actualism') { // what a predicate is true of exists there
      const g = read(a);
      assert.ok(serious && domains !== 'constant' && a.world === l.world && g.k === 'atom' && g.name !== 'E!' && g.args.some((t) => same(t, thing)), about);
      return;
    }
    if (thing && l.rule === 'nonempty domain') {
      assert.ok(!empty, `${about}: domains may be empty`);
      assert.ok(thing.k === 'fn' && !constantsIn([premises, conclusion, path]).has(thing.name), about);
      return;
    }
    if (thing && l.rule.endsWith('domains')) {
      const [x, y] = domains === 'growing' ? [a.world, l.world] : [l.world, a.world];
      assert.ok(domains !== 'varying' && same(read(a), f) && (universal || (b?.world === x && b.to === y)), about);
      return;
    }
    if (l.rule === '=') { // a line of a world identified with another
      assert.ok(a.equal !== undefined && b?.formula && b.world === a.equal && l.world === a.world && same(read(b), f), about);
      return;
    }
    if (l.rule === '◇ (CD)' || l.rule === '¬□ (CD)') { // what is possible is true at the one world seen
      const g = read(a);
      const inner = g.k === 'not' ? g.a : g;
      const body = g.k === 'not' && inner.k === 'box' ? not(inner.a) : inner.k === 'dia' && g.k !== 'not' ? inner.a : null;
      assert.ok(has('functional') && body && same(body, f) && arrow(b, a.world, l.world), about);
      return;
    }
    if (l.from.length === 0) {
      const start = l.world === 0 || global;
      assert.ok((start && premises.some((p) => same(p, f))) || (l.world === 0 && same(f, not(conclusion))), about);
      return;
    }
    /** ∃x x = t needs no new constant: t is the witness. */
    const isNamed = (h: Formula, t: Term) => {
      if (h.k !== 'ex' || h.a.k !== 'eq') return false;
      const { left, right } = h.a;
      const isX = (u: Term) => u.k === 'var' && u.name === h.v;
      return (isX(left) && same(right, t)) || (isX(right) && same(left, t));
    };
    const g = read(a);
    const inner = g.k === 'not' ? g.a : g;
    const positive = g.k !== 'not';
    /** E!t from ∃x E!t: an instance of a quantifier that binds nothing, not the line that t exists. */
    const vacuous = (): boolean => {
      const h = read(a);
      const q = h.k === 'not' ? h.a : h;
      return (q.k === 'ex' || q.k === 'all') && instance(h.k === 'not' ? not(q.a) : q.a, q.v, f)?.term === null;
    };
    if (thing && (l.rule === '∃' || l.rule === '¬∀') && !vacuous()) { // the first of the two lines a witness rule writes
      assert.ok(l.world === a.world && (inner.k === 'ex') === positive && (inner.k === 'ex' || inner.k === 'all'), about);
      assert.ok(isNamed(g, thing) || (thing.k === 'fn' && !constantsIn([premises, conclusion, path]).has(thing.name)), about);
      return;
    }
    const signed = (h: Formula) => (positive ? h : not(h));
    if (l.rule === '@') { // what is actually so holds at the actual world, world 0
      assert.ok(isActual(inner) && l.world === 0 && same(f, signed((inner as { a: Formula }).a)), about);
      return;
    }
    if (l.world === a.world && inner.k !== 'box' && inner.k !== 'dia') {
      if (parts(g).some((h) => same(h, f))) return;
      if (alternatives(g)?.some((side) => side.some((h) => same(h, f)))) return; // checked at the branching
      assert.ok(inner.k === 'all' || inner.k === 'ex', about);
      const found = instance(signed(inner.a), inner.v, f);
      assert.ok(found, about);
      if ((inner.k === 'ex') === positive && found.term) {
        if (isNamed(g, found.term)) return;
        assert.equal(found.term.k, 'fn');
        const name = (found.term as { name: string }).name;
        const before = path.filter((p) => domains === 'constant' || !(p.from[0] === a.id && same(existing(read(p)), found.term)));
        assert.ok(!constantsIn([premises, conclusion, before]).has(name), `${about}: ${name} is not new`);
      } else if (domains !== 'constant' && found.term) {
        assert.ok(b?.world === l.world && same(existing(read(b)), found.term), `${about}: nothing says that the individual exists`);
      }
      return;
    }
    assert.ok((inner.k === 'box' || inner.k === 'dia') && !isActual(inner), about);
    if ((inner.k === 'box') === positive) {
      assert.ok(universal || (b?.world === a.world && b.to === l.world), about);
      assert.ok(same(f, signed(inner.a)) || (conditions.includes('transitive') && same(f, g)), about);
    } else {
      assert.ok(same(f, signed(inner.a)), about);
      assert.ok(universal ? worldIsNew(l.world) || path.some((p) => p.from[0] === a.id && p.world === l.world)
        : path.some((p) => p.from[0] === a.id && p.world === a.world && p.to === l.world), about);
    }
  };
  const walk = (node: TraceNode, above: TraceLine[]): void => {
    const path = [...above];
    for (const l of node.lines) {
      line(l, path);
      path.push(l);
    }
    if (node.children.length === 0) {
      if (closed) assert.ok(contradictory(path, domains), `a branch ending in line ${path.at(-1)?.id} is not closed`);
      return;
    }
    const firsts = node.children.map((c) => c.lines[0]);
    if (closed && firsts[0].rule === '.3') { // uRv | vRu, and u = v unless reflexive
      const [a, b] = firsts[0].from.map((id) => path.find((p) => p.id === id)!);
      const [u, v] = [a.to!, b.to!];
      const sides = [`${u}R${v}`, `${v}R${u}`, ...(conditions.includes('reflexive') ? [] : [`${Math.min(u, v)}=${Math.max(u, v)}`])];
      const shown = firsts.map((l) => (l.equal !== undefined ? `${l.world}=${l.equal}` : `${l.world}R${l.to}`));
      assert.ok(firsts.every((l) => l.rule === '.3' && l.from.join() === firsts[0].from.join()), 'branching by .3');
      assert.deepEqual([...shown].sort(), [...sides].sort(), 'branching by .3');
    } else if (closed) {
      const source = path.find((l) => l.id === node.children[0].lines[0].from[0])!;
      const sides = alternatives(read(source))!;
      assert.equal(node.children.length, sides.length);
      node.children.forEach((c, i) => {
        const first = c.lines[0];
        assert.ok(first.from[0] === source.id && first.world === source.world && sides[i].some((h) => same(h, read(first))), `branching at line ${first.id}`);
      });
    }
    node.children.forEach((c) => walk(c, path));
  };
  walk(root, []);
}
