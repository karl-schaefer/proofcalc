import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prove } from '../src/tableau/prover.ts';
import type { TraceNode } from '../src/tableau/prover.ts';
import { Relation } from '../src/tableau/frame.ts';
import { solve } from '../src/features/solve.ts';
import { parseArgument, parseFormula } from '../src/syntax/parser.ts';
import { print } from '../src/syntax/print.ts';
import { LOGICS, LOGIC_NAMES } from '../src/logics.ts';
import type { Condition, LogicName } from '../src/logics.ts';
import { agreesWithKripke, CONDITIONS } from './support.ts';
import { randomFormula, rng } from './oracles/random.ts';

const verdict = (s: string, logic: LogicName = 'K', global = false) => {
  const a = parseArgument(s);
  return solve({ premises: a.premises, conclusion: a.conclusion, conditions: LOGICS[logic], global }).status;
};
const combinations: Condition[][] = Array.from({ length: 32 }, (_, m) => CONDITIONS.filter((_, i) => (m >> i) & 1));
const named = LOGIC_NAMES.map((l) => LOGICS[l].join());
const compare = (logic: LogicName, seed: number, count = 2000) => {
  const tally = agreesWithKripke({ seed, count, conditions: LOGICS[logic] });
  assert.ok(tally.valid > 20 && tally.invalid > 20);
};
/** The number of worlds on the open branch of a satisfiability search. */
const worldsFor = (source: string, conditions: Condition[]) => {
  const result = prove([parseFormula(source)], null, { conditions });
  assert.ok(result.status === 'open', `${source}: ${result.status}`);
  return result.branch.worlds.length;
};

test('modal-01 K theorems and non-theorems', () => {
  assert.equal(verdict('⊨ □(p → q) → □p → □q'), 'valid');
  assert.equal(verdict('⊨ □(p ∧ q) ↔ □p ∧ □q'), 'valid');
  assert.equal(verdict('⊨ ◇p ↔ ¬□¬p'), 'valid');
  assert.equal(verdict('⊨ □⊤'), 'valid');
  assert.equal(verdict('⊨ □p → p'), 'invalid');
  assert.equal(verdict('⊨ ◇⊤'), 'invalid');
  assert.equal(verdict('□(p ∨ q) ⊨ □p ∨ □q'), 'invalid');
});

test('modal-02 K agrees with the Kripke oracle', () => compare('K', 502, 3000));

test('modal-03 D agrees with the Kripke oracle', () => compare('D', 503));

test('modal-04 T agrees with the Kripke oracle', () => compare('T', 504));

test('modal-05 B agrees with the Kripke oracle', () => compare('B', 505));

test('modal-06 K4 agrees with the Kripke oracle', () => compare('K4', 506));

test('modal-07 S4 agrees with the Kripke oracle', () => compare('S4', 507));

test('modal-08 S5 agrees with the Kripke oracle', () => compare('S5', 508));

test('modal-09 all 32 combinations of frame conditions', () => {
  combinations.forEach((conditions, i) => agreesWithKripke({ seed: 900 + i, count: 200, conditions }));
});

test('modal-10 blocking ends infinite chains', () => {
  for (const conditions of [['transitive'], ['reflexive', 'transitive'], ['serial', 'transitive']] as Condition[][]) {
    for (const source of ['□◇p', '□◇p ∧ □◇¬p', '□◇◇p ∧ ◇□◇q']) assert.ok(worldsFor(source, conditions) <= 12);
  }
  assert.equal(verdict('□◇p, ◇⊤ ⊨ ◇p', 'K4'), 'valid');
  assert.equal(verdict('⊨ □◇p → ◇□p', 'S4'), 'invalid');
});

test('modal-11 euclidean frames stay small', () => {
  const source = '◇(p ∧ ◇(q ∧ ◇r)) ∧ □◇p ∧ □◇q ∧ □◇r';
  for (const conditions of combinations.filter((c) => c.includes('euclidean'))) {
    assert.ok(worldsFor(source, conditions) <= 13, conditions.join());
  }
});

test('modal-12 global consequence in the named logics', () => {
  LOGIC_NAMES.forEach((l, i) => agreesWithKripke({ seed: 1200 + i, count: 500, conditions: LOGICS[l], global: true }));
  assert.equal(verdict('p ⊨ □p', 'K', true), 'valid');
  assert.equal(verdict('p → □p, p ⊨ □□p', 'K', true), 'valid');
  assert.equal(verdict('◇p ⊨ p', 'T', true), 'invalid');
});

test('modal-13 global consequence in the other combinations', () => {
  combinations.filter((c) => !named.includes(c.join()))
    .forEach((conditions, i) => agreesWithKripke({ seed: 1300 + i, count: 120, conditions, global: true }));
});

test('modal-14 several premises', () => {
  for (const [i, l] of LOGIC_NAMES.entries()) {
    agreesWithKripke({ seed: 1400 + i, count: 300, conditions: LOGICS[l], premises: 3, depth: 3, modalDepth: 2 });
  }
});

test('modal-15 the trace has access lines and worlds', () => {
  const result = prove([parseFormula('□p'), parseFormula('◇q')], parseFormula('◇(p ∧ q)'), { trace: true });
  const lines = result.trace!.lines;
  const access = lines.find((l) => l.to !== undefined)!;
  assert.deepEqual([access.world, access.to, access.rule], [0, 1, '◇']);
  assert.ok(lines.some((l) => l.world === 1 && l.formula && print(l.formula) === 'p' && l.rule === '□'));
  assert.equal(result.status, 'closed');
});

test('modal-16 textbook theorems of the named logics', () => {
  const schemas: [string, LogicName[]][] = [
    ['□p → ◇p', ['D', 'T', 'B', 'S4', 'S5']],
    ['□p → p', ['T', 'B', 'S4', 'S5']],
    ['p → □◇p', ['B', 'S5']],
    ['□p → □□p', ['K4', 'S4', 'S5']],
    ['◇p → □◇p', ['S5']],
    ['□(□p → p) → □p', []],
    ['□◇□◇p ↔ □◇p', ['B', 'K4', 'S4', 'S5']],
  ];
  for (const [schema, logics] of schemas) {
    for (const l of LOGIC_NAMES) assert.equal(verdict(`⊨ ${schema}`, l), logics.includes(l) ? 'valid' : 'invalid', `${l} ${schema}`);
  }
});

test('modal-17 the relation is closed under the frame rules', () => {
  const build = (conditions: Condition[], edges: [number, number][]) => {
    const r = new Relation(conditions);
    for (let i = 0; i < 3; i++) r.addWorld();
    for (const [a, b] of edges) r.add(a, b);
    return r.arrows().map((x) => x.join('')).sort().join(' ');
  };
  const chain: [number, number][] = [[0, 1], [1, 2]];
  assert.equal(build([], chain), '01 12');
  assert.equal(build(['reflexive'], chain), '00 01 11 12 22');
  assert.equal(build(['symmetric'], chain), '01 10 12 21');
  assert.equal(build(['transitive'], chain), '01 02 12');
  assert.equal(build(['euclidean'], [[0, 1], [0, 2]]), '01 02 11 12 21 22');
  assert.equal(build(['reflexive', 'euclidean'], chain), '00 01 02 10 11 12 20 21 22');
});

test('modal-18 serial successors only where needed', () => {
  assert.equal(worldsFor('p ∧ q', ['serial']), 1);
  assert.equal(worldsFor('□p', ['serial']), 2);
  assert.equal(worldsFor('□□p', ['serial']), 3);
  assert.equal(worldsFor('□p ∧ ◇q', ['serial']), 2);
});

test('modal-19 witness rules are skipped when the line already holds', () => {
  assert.equal(worldsFor('◇p ∧ ◇(p ∧ p)', []), 3);
  assert.equal(worldsFor('p ∧ ◇p', ['reflexive']), 1);
  assert.equal(worldsFor('◇(p ∧ q) ∧ ◇p', []), 2);
  assert.equal(worldsFor('◇(p ∧ q) ∧ ◇p', ['transitive', 'euclidean']), 2);
});

test('modal-20 validity is monotone along the inclusions of the logics', () => {
  const inclusions: [LogicName, LogicName][] = [['K', 'D'], ['D', 'T'], ['T', 'B'], ['B', 'S5'], ['T', 'S4'], ['S4', 'S5'], ['K', 'K4'], ['K4', 'S4']];
  const random = rng(2000);
  for (let i = 0; i < 500; i++) {
    const source = print(randomFormula(random, { depth: 5, modalDepth: 3, atoms: ['p', 'q'] }));
    for (const [weak, strong] of inclusions) {
      if (verdict(source, weak) === 'valid') assert.equal(verdict(source, strong), 'valid', `${weak} ${strong} ${source}`);
    }
  }
});
