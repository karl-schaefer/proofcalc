import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AXIOMS, basis, closure, conditionsOf, frames, LOGICS, logicName, meaning } from '../src/logics.ts';
import type { Condition } from '../src/logics.ts';
import { solve } from '../src/features/solve.ts';
import { parseArgument } from '../src/syntax/parser.ts';

const subsets = (): Condition[][] => Array.from({ length: 2 ** AXIOMS.length }, (_, bits) =>
  AXIOMS.filter((_, i) => bits & (1 << i)).map((a) => a.condition));

test('any choice of axioms names one of the fifteen logics of the modal cube', () => {
  const names = new Set(subsets().map(logicName));
  assert.deepEqual([...names].sort(), ['B', 'D', 'K', 'K4', 'K45', 'K5', 'KB', 'KB5', 'KD4', 'KD45', 'KD5', 'KDB', 'S4', 'S5', 'T']);
  for (const [name, conditions] of Object.entries(LOGICS)) {
    assert.equal(logicName(conditions), name);
    assert.deepEqual(conditionsOf(name), conditions); // the prover gets what it always got
  }
  assert.equal(logicName(['reflexive', 'symmetric', 'transitive']), 'S5');
  assert.equal(logicName(['symmetric', 'transitive']), 'KB5');
  assert.equal(logicName(['serial', 'symmetric', 'transitive']), 'S5');
  assert.equal(conditionsOf('S6'), undefined);
});

test('conditions that follow from others are added, and the fewest are kept', () => {
  assert.deepEqual(closure(['reflexive', 'euclidean']), ['serial', 'reflexive', 'symmetric', 'transitive', 'euclidean']);
  assert.deepEqual(closure(['symmetric', 'transitive']), ['symmetric', 'transitive', 'euclidean']);
  assert.deepEqual(basis(['serial', 'reflexive', 'symmetric', 'transitive', 'euclidean']), ['reflexive', 'euclidean']);
  for (const given of subsets()) assert.deepEqual(closure(basis(given)), closure(given));
  assert.equal(frames('S5'), 'reflexive, symmetric and transitive');
  assert.equal(frames('KB5', ['symmetric', 'transitive']), 'symmetric and transitive');
  assert.equal(frames('K'), 'no condition');
  assert.match(meaning('KD45'), /^What is necessary is possible; .* Usual for belief\.$/);
});

test('each axiom is valid exactly in the logics that contain it', () => {
  const holds: Record<string, string> = {
    K: '', D: 'D', T: 'DT', KB: 'B', KDB: 'DB', B: 'DTB', K4: '4', KD4: 'D4', S4: 'DT4',
    K5: '5', KD5: 'D5', K45: '45', KD45: 'D45', KB5: 'B45', S5: 'DTB45',
  };
  for (const [name, letters] of Object.entries(holds)) {
    for (const { letter, formula } of AXIOMS) {
      const query = { ...parseArgument(`⊨ ${formula}`), conditions: conditionsOf(name)!, global: false, domains: 'constant' as const };
      assert.equal(solve(query, { ms: 3000 }).status, letters.includes(letter) ? 'valid' : 'invalid', `${letter} in ${name}`);
    }
  }
});
