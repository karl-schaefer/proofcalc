import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawnTableau as tableau } from '../src/features/run.ts';
import { countLines } from '../src/features/proof.ts';
import { prove } from '../src/tableau/prover.ts';
import type { TraceNode } from '../src/tableau/prover.ts';
import { parseArgument, parseFormula } from '../src/syntax/parser.ts';
import { show, showArgument } from '../src/syntax/display.ts';
import { LOGICS, LOGIC_NAMES } from '../src/logics.ts';
import type { LogicName } from '../src/logics.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { checkProof } from './proof-check.ts';
import { randomFormula, rng } from './oracles/random.ts';

const tree = (source: string, logic: LogicName = 'K', global = false, ms = 3000) => {
  const argument = parseArgument(source);
  const t = tableau({ argument, logic, global, ms });
  if (t.status === 'closed') checkProof(t.root, { ...argument, conditions: LOGICS[logic], global, universal: t.universal });
  return t;
};
const all = (n: TraceNode): TraceNode['lines'] => [...n.lines, ...n.children.flatMap(all)];

test('random closed trees are proofs, propositional modal', () => {
  const random = rng(4711);
  let closed = 0;
  for (let i = 0; i < 1500; i++) {
    const make = (depth: number): Formula => randomFormula(random, { depth, modalDepth: 2, atoms: ['p', 'q'] });
    const argument = { premises: [make(3), make(3)], conclusion: make(3) };
    const logic = LOGIC_NAMES[i % LOGIC_NAMES.length];
    const global = i % 5 === 0;
    const t = tableau({ argument, logic, global, ms: 2000 });
    if (t.status !== 'closed') continue;
    closed++;
    try {
      checkProof(t.root, { ...argument, conditions: LOGICS[logic], global, universal: t.universal });
    } catch (e) {
      throw new Error(`${logic}${global ? ' global' : ''} ${showArgument(argument)}`, { cause: e });
    }
  }
  assert.ok(closed > 300, String(closed));
});

test('random closed trees are proofs, first-order modal with identity', () => {
  const random = rng(1848);
  let closed = 0;
  for (let i = 0; i < 1500; i++) {
    const make = (): Formula => randomFormula(random, {
      depth: 3, modalDepth: i % 2, preds: [['F', 1], ['R', 2], ['p', 0]], functions: [['f', 1]], identity: true,
    });
    const argument = { premises: [make(), make()], conclusion: make() };
    const logic = LOGIC_NAMES[i % LOGIC_NAMES.length];
    const t = tableau({ argument, logic, global: false, ms: 60 });
    if (t.status !== 'closed') continue;
    closed++;
    try {
      checkProof(t.root, { ...argument, conditions: LOGICS[logic], global: false, universal: t.universal });
    } catch (e) {
      throw new Error(`${logic} ${showArgument(argument)}`, { cause: e });
    }
  }
  assert.ok(closed > 150, String(closed));
});

test('closed trees with quantifiers, identity and functions are proofs', () => {
  for (const [source, logic, global] of [
    ['∀x □Fx ⊨ □∀x Fx'], ['a = b, □Fa ⊨ □Fb'], ['a = b, b = c, d = e ⊨ f(a) = f(c)'], ['∀x f(x) = x ⊨ f(f(a)) = a'],
    ['⊨ ∃y∀x(Fy → Fx)'], ['∃y∃z∀x((Fx → Gy) ∧ (Gz → Fx)) ⊨ ∀x∃y(Fx ↔ Gy)'], ['a ≠ a ⊨ p'], ['⊥ ⊨ p'], ['◇◇p ⊨ ◇p', 'S4'],
    ['p ⊨ □◇p', 'B'], ['◇p ⊨ □◇p', 'S5'], ['□p ⊨ ◇p', 'D'], ['p ⊨ □□p', 'K', true], ['N(o), ∀x(Nx → N(s(x))) ⊨ N(s(s(o)))'],
  ] as [string, LogicName?, boolean?][]) assert.equal(tree(source, logic, global).status, 'closed', source);
});

test('a shown tree has no line twice, no idle line, and neat names', () => {
  const t = tree('¬p, p ∨ q, r ∨ s, ¬q ⊨ t');
  assert.equal(countLines(t.root), 7); // the branching on r ∨ s is left out, the premise is not
  assert.deepEqual(all(t.root).map((l) => l.id), [1, 2, 3, 4, 5, 6, 7]);
  const barcan = tree('∀x□Fx ⊨ □∀xFx');
  assert.deepEqual(all(barcan.root).map((l) => (l.formula ? show(l.formula) : `${l.world}R${l.to}`)),
    ['∀x□Fx', '□∀xFx', '0R1', '∀xFx', 'Fa', '□Fa', 'Fa']);
  assert.deepEqual(all(barcan.root).at(-1)!.from, [6, 3]);
  const raw = prove(parseArgument('◇p ⊨ ◇p').premises, parseFormula('◇p'), { conditions: LOGICS.S5, trace: true });
  assert.ok(countLines(raw.trace!) > 2);
  assert.ok(all(tree('◇p ⊨ □◇p', 'S5').root).every((l) => l.to === undefined));
});

test('an invalid quantified argument gets a finished tree even if the plain search runs on', () => {
  const t = tree('∀x∃y Lxy ⊨ ∃y∀x Lxy');
  assert.equal(t.status, 'open');
  assert.ok(t.bound! >= 1);
  const endless = tree('∀x∃y Rxy, ∀x∀y∀z((Rxy ∧ Ryz) → Rxz), ∀x ¬Rxx ⊨ p', 'K', false, 800);
  assert.equal(endless.status, 'unknown');
  assert.ok(countLines(endless.root) <= 120 && endless.reason);
});

test('formulas are shown with brackets where ∧ and ∨ meet, and can be read back', () => {
  for (const [source, shown] of [
    ['p | q & r', 'p ∨ (q ∧ r)'], ['p & q & r', 'p ∧ q ∧ r'], ['p & (q & r)', 'p ∧ (q ∧ r)'], ['p -> q -> r', 'p → (q → r)'],
    ['p & q -> r | s', '(p ∧ q) → (r ∨ s)'], ['all x (Fx -> Gx)', '∀x(Fx → Gx)'], ['∀x□Fx', '∀x□Fx'], ['∀x p', '∀x p'],
    ['□ a = b', '□(a = b)'], ['∃x x ≠ a', '∃x(x ≠ a)'], ['~a = b', 'a ≠ b'], ['¬¬ a = b', '¬(a ≠ b)'],
  ]) assert.equal(show(parseFormula(source)), shown);
  const random = rng(99);
  for (let i = 0; i < 3000; i++) {
    const f = randomFormula(random, i % 2 ? { depth: 5, modalDepth: 3, atoms: ['p', 'q', 'r'] } : { depth: 5, modalDepth: 2, preds: [['F', 1], ['R', 2], ['p', 0]], functions: [['f', 1]], identity: true });
    assert.deepEqual(parseFormula(show(f)), f);
  }
});
