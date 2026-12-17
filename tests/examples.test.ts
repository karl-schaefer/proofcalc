import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES } from '../src/ui/examples.ts';
import { readForm } from '../src/ui/input.ts';
import { analyze } from '../src/features/run.ts';
import type { Request, Results } from '../src/features/run.ts';
import { LOGICS } from '../src/logics.ts';
import { isCountermodel } from '../src/model/check.ts';
import { checkProof } from './proof-check.ts';

const request = (title: string): Request => {
  const read = readForm(EXAMPLES.find((e) => e.title === title)!.values);
  assert.ok(read.ok);
  return read.request;
};
const results = new Map(EXAMPLES.map(({ title }) => {
  const found: Results = {};
  analyze(request(title), (part) => Object.assign(found, part));
  return [title, found];
}));

test('there are a few examples, each for something else', () => {
  assert.ok(EXAMPLES.length <= 10);
  for (const key of ['title', 'shows'] as const) assert.equal(new Set(EXAMPLES.map((e) => e[key])).size, EXAMPLES.length);
});

for (const { title, expected, weakest } of EXAMPLES) {
  test(`example: ${title}`, () => {
    const { argument, logic, global, domains } = request(title);
    const conditions = LOGICS[logic];
    const { validity, tableau, minimalLogic } = results.get(title)!;
    assert.equal(validity!.status, expected);
    assert.deepEqual(minimalLogic?.minima, weakest);
    if (validity!.status === 'invalid') assert.ok(isCountermodel(validity!.model, { ...argument, conditions, global, domains }));
    else checkProof(tableau!.root, { ...argument, conditions, global, universal: tableau!.universal });
  });
}

test('the examples show what they are said to show', () => {
  const of = (title: string) => results.get(title)!;
  assert.equal(of('The Barcan formula').comparison!.second, 'invalid');
  assert.equal(of('Chisholm’s paradox').satisfiability!.satisfiable, 'no');
  assert.deepEqual(of('The logical problem of evil').minimalSets!.sets, [{ premises: [0, 1, 3, 4, 5], certain: true }]);
  assert.equal(of('The logical problem of evil').satisfiability!.satisfiable, 'yes');
  assert.equal(of('One and one is two').droppedPremises!.filter((d) => d.verdict.status === 'invalid').length, 3);
  assert.equal(of('The deduction theorem fails').comparison!.second, 'invalid');
});
