import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdsAt, inFrameClass, isCountermodel } from '../src/model/check.ts';
import type { Query } from '../src/model/check.ts';
import { extractModel } from '../src/model/extract.ts';
import { simplify } from '../src/model/simplify.ts';
import type { Model } from '../src/model/model.ts';
import { countermodel, solve } from '../src/features/solve.ts';
import { prove } from '../src/tableau/prover.ts';
import { parseArgument, parseFormula } from '../src/syntax/parser.ts';
import { LOGICS } from '../src/logics.ts';
import type { Condition } from '../src/logics.ts';
import { frameSatisfies, holds, refutes } from './oracles/evaluate.ts';
import { randomFormula, randomModel, rng } from './oracles/random.ts';
import { CONDITIONS } from './support.ts';

const combinations: Condition[][] = Array.from({ length: 32 }, (_, m) => CONDITIONS.filter((_, i) => (m >> i) & 1));
const query = (s: string, conditions: Condition[] = [], global = false): Query => {
  const a = parseArgument(s);
  return { premises: a.premises, conclusion: a.conclusion, conditions, global };
};
const modelOf = (q: Query): Model => {
  const v = solve(q);
  assert.ok(v.status === 'invalid', v.status);
  return v.model;
};

test('model-01 the checker agrees with the oracle evaluator', () => {
  const random = rng(601);
  const preds: [string, number][] = [['F', 1], ['R', 2], ['p', 0]];
  const functions: [string, number][] = [['f', 1]];
  for (let i = 0; i < 3000; i++) {
    const f = randomFormula(random, { depth: 5, modalDepth: 2, preds, functions, identity: true });
    const m = randomModel(random, { worlds: 1 + random(3), domain: 1 + random(3), preds, functions });
    assert.equal(holdsAt(m, f), holds(f, m, 0));
    const conditions = combinations[random(32)];
    assert.equal(inFrameClass(m, conditions), frameSatisfies(m.worlds, m.access, conditions));
  }
});

test('model-02 the checker rejects non-countermodels', () => {
  const m: Model = { worlds: 2, access: [[0, 1]], domain: 1, preds: { p: [[1]] }, funcs: {} };
  assert.ok(isCountermodel(m, query('□p ⊨ p')));
  assert.ok(!isCountermodel(m, query('□p ⊨ p', ['reflexive'])), 'not reflexive');
  assert.ok(!isCountermodel(m, query('□¬p ⊨ p')), 'premise false');
  assert.ok(!isCountermodel(m, query('□p ⊨ ◇p')), 'conclusion true');
  assert.ok(!isCountermodel(m, query('◇p ⊨ p', [], true)), 'premise false somewhere');
  assert.ok(!isCountermodel({ ...m, funcs: { a: [[1]] } }, query('□p ⊨ p')), 'value outside the domain');
  assert.ok(!isCountermodel({ ...m, access: [[0, 2]] }, query('p ⊨ q')), 'arrow to no world');
});

test('model-03 extraction closes the relation', () => {
  const branch = {
    worlds: [0, 1, 2].map(() => ({ lines: [], blockedBy: null })),
    access: [[0, 1], [1, 2]] as [number, number][],
    terms: [], classes: 0, atoms: [{ name: 'p', tuple: [2] }],
  };
  const m = extractModel(branch, ['reflexive', 'transitive']);
  assert.ok(frameSatisfies(m.worlds, m.access, ['reflexive', 'transitive']));
  assert.ok(m.access.some(([a, b]) => a === 0 && b === 2));
  assert.deepEqual([m.worlds, m.domain, m.preds], [3, 1, { p: [[2]] }]);
});

test('model-04 blocked worlds are redirected', () => {
  const q: Query = { premises: [parseFormula('□◇p')], conclusion: parseFormula('p'), conditions: ['transitive', 'serial'], global: false };
  const result = prove(q.premises, q.conclusion, q);
  assert.ok(result.status === 'open');
  assert.ok(result.branch.worlds.some((w) => typeof w.blockedBy === 'number'));
  const m = extractModel(result.branch, q.conditions);
  assert.ok(m.worlds < result.branch.worlds.length);
  assert.ok(refutes(m, q.premises, q.conclusion!, q.conditions as Condition[]));
});

test('model-05 serial dead ends get a loop', () => {
  const result = prove([parseFormula('p')], null, { conditions: ['serial'] });
  assert.ok(result.status === 'open');
  assert.deepEqual(extractModel(result.branch, ['serial']).access, [[0, 0]]);
});

test('model-06 countermodels in all 32 frame combinations', () => {
  const random = rng(606);
  let count = 0;
  for (const conditions of combinations) {
    for (let i = 0; i < 40; i++) {
      const conclusion = randomFormula(random, { depth: 5, modalDepth: 3, atoms: ['p', 'q'] });
      const verdict = solve({ premises: [], conclusion, conditions, global: false });
      if (verdict.status !== 'invalid') continue;
      count++;
      assert.ok(isCountermodel(verdict.model, { premises: [], conclusion, conditions, global: false }));
      assert.ok(refutes(verdict.model, [], conclusion, conditions));
    }
  }
  assert.ok(count > 800);
});

test('model-07 countermodels for global arguments', () => {
  const random = rng(607);
  let count = 0;
  for (let i = 0; i < 600; i++) {
    const premises = [randomFormula(random, { depth: 3, modalDepth: 2 })];
    const conclusion = randomFormula(random, { depth: 4, modalDepth: 2 });
    const conditions = combinations[i % 32];
    const verdict = solve({ premises, conclusion, conditions, global: true });
    if (verdict.status !== 'invalid') continue;
    count++;
    assert.ok(refutes(verdict.model, premises, conclusion, conditions, true));
  }
  assert.ok(count > 200);
});

test('model-08 unreachable and redundant worlds are removed', () => {
  const m: Model = { worlds: 4, access: [[0, 1], [0, 2], [3, 0]], domain: 3, preds: { p: [[1], [2], [3]] }, funcs: {} };
  const s = simplify(m, query('◇p ⊨ p'));
  assert.equal(s.worlds, 2);
  assert.equal(s.domain, 1);
});

test('model-09 unnecessary arrows and atoms are removed', () => {
  const m: Model = { worlds: 1, access: [[0, 0]], domain: 1, preds: { p: [[0]], q: [[0]] }, funcs: {} };
  assert.deepEqual(simplify(m, query('p ⊨ r')).preds, { p: [[0]], q: [] });
  assert.deepEqual(simplify(m, query('p ⊨ r')).access, []);
  assert.deepEqual(simplify(m, query('p ⊨ r', ['reflexive'])).access, [[0, 0]]);
});

test('model-10 the K countermodel to □p ⊨ p is one world without arrows', () => {
  const m = modelOf(query('□p ⊨ p'));
  assert.deepEqual([m.worlds, m.access, m.preds.p ?? []], [1, [], []]);
});

test('model-11 a model that fails the check is not reported', () => {
  // An "open branch" that does not make the premise true.
  const branch = { worlds: [{ lines: [], blockedBy: null }], access: [], terms: [], classes: 0, atoms: [] };
  const v = countermodel({ status: 'open', branch }, query('p ⊨ q'));
  assert.equal(v!.status, 'unknown');
});

test('model-12 every line of an open branch is true in the extracted model', () => {
  const random = rng(612);
  let branches = 0;
  for (let i = 0; i < 400; i++) {
    const f = randomFormula(random, { depth: 5, modalDepth: 3, atoms: ['p', 'q'] });
    const conditions = [LOGICS.K, LOGICS.T, LOGICS.B, LOGICS.S5][i % 4];
    const result = prove([f], null, { conditions });
    if (result.status !== 'open') continue;
    branches++;
    const m = extractModel(result.branch, conditions);
    // Without blocking or dead ends, worlds keep their numbers.
    result.branch.worlds.forEach((world, w) => {
      for (const line of world.lines) assert.equal(holds(line.formula, m, w), line.sign);
    });
  }
  assert.ok(branches > 200);
});

test('model-13 first-order models have one domain and rigid function tables', () => {
  const q = query('◇F(f(a)), ◇¬F(f(a)) ⊨ □F(a)');
  const m = modelOf(q);
  assert.ok(refutes(m, q.premises, q.conclusion!, []));
  assert.equal(m.funcs.f.every((row) => row.length === 2 && row.every((d) => d < m.domain)), true);
  assert.equal(m.funcs.a.length, 1);
});
