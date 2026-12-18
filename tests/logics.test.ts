import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AXIOMS, basis, closure, conditionsOf, frames, LOGICS, logicName } from '../src/logics.ts';
import type { FrameCondition } from '../src/logics.ts';
import { solve } from '../src/features/solve.ts';
import { parseArgument } from '../src/syntax/parser.ts';

const subsets = (): FrameCondition[][] => Array.from({ length: 2 ** AXIOMS.length }, (_, bits) =>
  AXIOMS.filter((_, i) => bits & (1 << i)).map((a) => a.condition));

test('any choice of axioms names a logic: the fifteen of the modal cube and their extensions', () => {
  const names = new Set(subsets().map(logicName));
  const cube = ['B', 'D', 'K', 'K4', 'K45', 'K5', 'KB', 'KB5', 'KD4', 'KD45', 'KD5', 'KDB', 'S4', 'S5', 'T'];
  assert.ok(cube.every((name) => names.has(name)));
  assert.equal(names.size, 76); // logicName throws if two logics get one name
  for (const name of names) assert.equal(logicName(conditionsOf(name)!), name);
  for (const [name, conditions] of Object.entries(LOGICS)) {
    assert.equal(logicName(conditions), name);
    assert.deepEqual(conditionsOf(name), conditions); // the prover gets what it always got
  }
  assert.equal(logicName(['reflexive', 'symmetric', 'transitive']), 'S5');
  assert.equal(logicName(['symmetric', 'transitive']), 'KB5');
  assert.equal(logicName(['serial', 'symmetric', 'transitive']), 'S5');
  assert.equal(logicName(['reflexive', 'transitive', 'convergent']), 'S4.2');
  assert.equal(logicName(['reflexive', 'transitive', 'connected', 'convergent']), 'S4.3');
  assert.equal(logicName(['transitive', 'connected']), 'K4.3');
  assert.equal(logicName(['serial', 'functional']), 'D + CD');
  assert.equal(logicName(['reflexive', 'functional']), 'Triv');
  assert.equal(logicName(['dense']), 'K + C4');
  assert.equal(logicName(['euclidean', 'reflexive', 'dense', 'convergent']), 'S5');
  assert.equal(conditionsOf('S6'), undefined);
});

test('conditions that follow from others are added, and the fewest are kept', () => {
  assert.deepEqual(closure(['reflexive', 'euclidean']), ['serial', 'reflexive', 'symmetric', 'transitive', 'euclidean', 'convergent', 'connected', 'dense']);
  assert.deepEqual(closure(['reflexive', 'connected']), ['serial', 'reflexive', 'convergent', 'connected', 'dense']);
  assert.deepEqual(closure(['functional']), ['connected', 'functional']);
  assert.deepEqual(closure(['symmetric', 'transitive']), ['symmetric', 'transitive', 'euclidean', 'convergent', 'connected', 'dense']);
  assert.deepEqual(basis(['serial', 'reflexive', 'symmetric', 'transitive', 'euclidean']), ['reflexive', 'euclidean']);
  for (const given of subsets()) assert.deepEqual(closure(basis(given)), closure(given));
  assert.equal(frames('S5'), 'reflexive, symmetric and transitive');
  assert.equal(frames('KB5', ['symmetric', 'transitive']), 'symmetric and transitive');
  assert.equal(frames('K'), 'no condition');
});

test('each axiom is valid exactly in the logics that contain it', () => {
  const names = ['K', 'D', 'T', 'KB', 'KDB', 'B', 'K4', 'KD4', 'S4', 'K5', 'KD5', 'K45', 'KD45', 'KB5', 'S5',
    'K.2', 'K4.2', 'S4.2', 'K.3', 'K4.3', 'S4.3', 'K + CD', 'D + CD', 'K4 + CD', 'Triv', 'K + C4', 'K4 + C4', 'K4.3 + C4'];
  for (const name of names) {
    const all = closure(conditionsOf(name)!);
    for (const { letter, condition, formula } of AXIOMS) {
      const query = { ...parseArgument(`⊨ ${formula}`), conditions: conditionsOf(name)!, global: false, domains: 'constant' as const };
      assert.equal(solve(query, { ms: 3000 }).status, all.includes(condition) ? 'valid' : 'invalid', `${letter} in ${name}`);
    }
  }
});
