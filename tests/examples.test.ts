import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES } from '../src/ui/examples.ts';
import { readForm } from '../src/ui/input.ts';
import { analyze, classical, tableau as treeOf } from '../src/features/run.ts';
import type { Request, Results } from '../src/features/run.ts';
import { conditionsOf } from '../src/logics.ts';
import { isCountermodel } from '../src/model/check.ts';
import { checkProof } from './proof-check.ts';
import { linesOf } from '../src/ui/tableau-view.ts';
import { lp } from './many-valued.ts';
import { forces } from './intuitionistic.ts';
import { designated, value } from './three-valued.ts';
import type { Formula } from '../src/syntax/ast.ts';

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
  assert.ok(EXAMPLES.length <= 31);
  for (const key of ['title', 'shows'] as const) assert.equal(new Set(EXAMPLES.map((e) => e[key])).size, EXAMPLES.length);
});

for (const { title, expected, weakest } of EXAMPLES) {
  test(`example: ${title}`, () => {
    const given = request(title);
    const { argument: typed, base } = given;
    // A translated logic is proved in classical logic: the proof checker reads that proof.
    const plain = classical(given);
    const { argument, logic, global, domains, empty, serious, assume = [] } = plain;
    const conditions = conditionsOf(logic)!;
    const { validity, minimalLogic } = results.get(title)!;
    const tableau = base && base !== 'classical' ? treeOf(plain) : results.get(title)!.tableau;
    assert.equal(validity!.status, expected);
    assert.deepEqual(minimalLogic?.minima, weakest);
    const { model } = validity!.status === 'invalid' ? validity! : { model: undefined };
    if (model && (base === 'K3' || base === 'LP' || base === 'FDE')) assert.ok(typed.premises.every((p) => lp(p, model, 0).t) && !lp(typed.conclusion, model, 0).t);
    else if (model && (base === 'Ł3' || base === 'B3' || base === 'PWK')) {
      const ok = (f: Formula) => designated(base, value(base, f, model, 0));
      assert.ok(typed.premises.every(ok) && !ok(typed.conclusion));
    } else if (model && base === 'intuitionistic') assert.ok(typed.premises.every((p) => forces(p, model, 0)) && !forces(typed.conclusion, model, 0));
    else if (model) assert.ok(isCountermodel(model, { ...argument, conditions, global, domains, empty, serious }));
    else checkProof(tableau!.root, { ...argument, premises: [...assume, ...argument.premises], conditions, global, universal: tableau!.universal, domains, empty, serious });
  });
}

test('the examples show what they are said to show', () => {
  const of = (title: string) => results.get(title)!;
  assert.equal(of('Chisholm’s paradox').satisfiability!.satisfiable, 'no');
  assert.deepEqual(of('Problem of evil').minimalSets!.sets, [{ premises: [0, 1, 3, 4, 5], certain: true }]);
  assert.equal(of('Problem of evil').satisfiability!.satisfiable, 'yes');
  assert.equal(of('One and one is two').droppedPremises!.filter((d) => d.verdict.status === 'invalid').length, 3);
  assert.equal(of('Sea battle').minimalLogic!.minima.length, 0);
  // Proofs with equations say which equation closes each branch.
  for (const title of ['Argument from doubt', 'Definite descriptions', 'Necessity of identity']) {
    const { root } = of(title).tableau!;
    const lines = new Map(linesOf(root).map((l) => [l.id, l]));
    const leaves = (n: typeof root): (typeof root)[] => (n.children.length === 0 ? [n] : n.children.flatMap(leaves));
    const closing = leaves(root).flatMap((n) => n.closedBy ?? []).map((id) => lines.get(id)!);
    assert.ok(closing.some((l) => l.formula?.k === 'eq' || (l.formula?.k === 'not' && l.formula.a.k === 'eq')), title);
    assert.ok(leaves(root).every((n) => n.status === 'closed' && n.closedBy), title);
  }
});
