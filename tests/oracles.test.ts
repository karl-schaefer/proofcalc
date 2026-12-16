import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Formula } from '../src/syntax/ast.ts';
import type { Condition } from '../src/logics.ts';
import { allFrames, findKripkeCountermodel, frameValidates } from './oracles/kripke.ts';
import { frameSatisfies, holds, refutes } from './oracles/evaluate.ts';
import { truthTableValid } from './oracles/truthtable.ts';
import { findFiniteCountermodel } from './oracles/finite.ts';
import { randomFormula, randomModel, rng } from './oracles/random.ts';

const p: Formula = { k: 'atom', name: 'p', args: [] };
const q: Formula = { k: 'atom', name: 'q', args: [] };
const box = (a: Formula): Formula => ({ k: 'box', a });
const dia = (a: Formula): Formula => ({ k: 'dia', a });
const imp = (a: Formula, b: Formula): Formula => ({ k: 'imp', a, b });
const x = { k: 'var', name: 'x' } as const;
const Fx: Formula = { k: 'atom', name: 'F', args: [x] };

const SCHEMAS: [Condition, Formula][] = [
  ['reflexive', imp(box(p), p)],
  ['serial', imp(box(p), dia(p))],
  ['symmetric', imp(p, box(dia(p)))],
  ['transitive', imp(box(p), box(box(p)))],
  ['euclidean', imp(dia(p), box(dia(p)))],
];

test('frame enumeration counts the isomorphism classes of relations', () => {
  assert.deepEqual([1, 2, 3, 4].map((n) => allFrames(n).length), [2, 10, 104, 3044]);
});

test('modal schemas correspond to their frame conditions', () => {
  for (const n of [1, 2, 3, 4]) {
    for (const frame of allFrames(n)) {
      for (const [condition, schema] of SCHEMAS) {
        assert.equal(frameValidates(frame, schema), frameSatisfies(n, frame.access, [condition]));
      }
    }
  }
});

test('brute-force countermodels refute, and theorems have none', () => {
  assert.equal(findKripkeCountermodel([box(imp(p, q)), box(p)], box(q), []), null);
  assert.equal(findKripkeCountermodel([box(p)], p, ['reflexive']), null);
  const m = findKripkeCountermodel([box(p)], p, ['transitive']);
  assert.ok(m && refutes(m, [box(p)], p, ['transitive']));
  const g = findKripkeCountermodel([p], box(q), ['reflexive'], { global: true });
  assert.ok(g && refutes(g, [p], box(q), ['reflexive'], true));
  assert.equal(findKripkeCountermodel([p], box(p), [], { global: true }), null);
});

test('truth tables', () => {
  assert.ok(truthTableValid([imp(p, q), p], q));
  assert.ok(!truthTableValid([imp(p, q), q], p));
});

test('first-order evaluation and finite countermodels', () => {
  const all: Formula = { k: 'all', v: 'x', a: Fx };
  const some: Formula = { k: 'ex', v: 'x', a: Fx };
  const model = { worlds: 1, access: [], domain: 2, preds: { F: [[0, 1]] }, funcs: {} };
  assert.ok(holds(some, model, 0) && !holds(all, model, 0));
  const found = findFiniteCountermodel([some], all, []);
  assert.ok(found && refutes(found, [some], all, []));
  assert.equal(findFiniteCountermodel([all], some, []), null);
});

test('the random generators are deterministic and within bounds', () => {
  const make = () => {
    const random = rng(7);
    return [randomFormula(random, { modalDepth: 2 }), randomFormula(random, { preds: [['F', 1]] }), randomModel(random)];
  };
  assert.deepEqual(make(), make());
  const depth = (f: Formula): number => ('a' in f
    ? Math.max(depth(f.a), 'b' in f ? depth(f.b) : 0) + (f.k === 'box' || f.k === 'dia' ? 1 : 0) : 0);
  const random = rng(1);
  for (let i = 0; i < 500; i++) assert.ok(depth(randomFormula(random, { modalDepth: 2, depth: 6 })) <= 2);
});
