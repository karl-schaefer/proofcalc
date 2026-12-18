import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES } from '../src/ui/examples.ts';
import { readForm } from '../src/ui/input.ts';
import { analyze } from '../src/features/run.ts';
import type { Request, Results } from '../src/features/run.ts';
import { conditionsOf } from '../src/logics.ts';
import { isCountermodel } from '../src/model/check.ts';
import { checkProof } from './proof-check.ts';
import { reduce } from '../src/features/lp.ts';
import { lp } from './lp.ts';
import { forces } from './intuitionistic.ts';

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
  assert.ok(EXAMPLES.length <= 18);
  for (const key of ['title', 'shows'] as const) assert.equal(new Set(EXAMPLES.map((e) => e[key])).size, EXAMPLES.length);
});

for (const { title, expected, weakest } of EXAMPLES) {
  test(`example: ${title}`, () => {
    const { argument: typed, logic, global, domains, base: values } = request(title);
    const argument = values === 'LP' ? reduce(typed) : typed; // LP is proved by its classical reduction
    const conditions = conditionsOf(logic)!;
    const { validity, tableau, minimalLogic } = results.get(title)!;
    assert.equal(validity!.status, expected);
    assert.deepEqual(minimalLogic?.minima, weakest);
    const { model } = validity!.status === 'invalid' ? validity! : { model: undefined };
    if (model && values === 'LP') assert.ok(typed.premises.every((p) => lp(p, model, 0).t) && !lp(typed.conclusion, model, 0).t);
    else if (model && values === 'intuitionistic') assert.ok(typed.premises.every((p) => forces(p, model, 0)) && !forces(typed.conclusion, model, 0));
    else if (model) assert.ok(isCountermodel(model, { ...argument, conditions, global, domains }));
    else checkProof(tableau!.root, { ...argument, conditions, global, universal: tableau!.universal });
  });
}

test('the examples show what they are said to show', () => {
  const of = (title: string) => results.get(title)!;
  assert.equal(of('Chisholm’s paradox').satisfiability!.satisfiable, 'no');
  assert.deepEqual(of('Problem of evil').minimalSets!.sets, [{ premises: [0, 1, 3, 4, 5], certain: true }]);
  assert.equal(of('Problem of evil').satisfiability!.satisfiable, 'yes');
  assert.equal(of('One and one is two').droppedPremises!.filter((d) => d.verdict.status === 'invalid').length, 3);
  assert.equal(of('Sea battle').minimalLogic!.minima.length, 0);
});
