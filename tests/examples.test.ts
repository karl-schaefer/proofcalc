import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES } from '../src/ui/examples.ts';
import { readForm } from '../src/ui/input.ts';
import { analyze, drawnTableau as tableau } from '../src/features/run.ts';
import type { Request } from '../src/features/run.ts';
import type { Results } from '../src/ui/render.ts';
import { countLines } from '../src/features/proof.ts';
import { Engine } from '../src/features/engine.ts';
import { minimalLogic, validity } from '../src/features/analysis.ts';
import { LOGICS } from '../src/logics.ts';
import { refutes } from './oracles/evaluate.ts';
import { checkProof } from './proof-check.ts';

const request = (title: string): Request => {
  const read = readForm(EXAMPLES.find((e) => e.title === title)!.values);
  assert.ok(read.ok);
  return { ...read.request, ms: 2000 };
};
function part<K extends keyof Results>(title: string, name: K): NonNullable<Results[K]> {
  const found: Results = {};
  analyze(request(title), (x) => Object.assign(found, { [x.part]: x.data }));
  return found[name]!;
}

test('there are enough examples, with different titles', () => {
  assert.ok(EXAMPLES.length >= 25 && EXAMPLES.length <= 40);
  assert.equal(new Set(EXAMPLES.map((e) => e.title)).size, EXAMPLES.length);
});

for (const { title, expected, weakest } of EXAMPLES) {
  test(`example: ${title}`, () => {
    const r = request(title);
    const { argument, logic, global } = r;
    const conditions = LOGICS[logic];
    const engine = new Engine({ conditions, global, limits: { ms: r.ms } });
    const verdict = validity(engine, argument);
    assert.equal(verdict.status, expected);
    if (verdict.status === 'invalid') assert.ok(refutes(verdict.model, argument.premises, argument.conclusion, conditions, global));
    assert.deepEqual(minimalLogic(engine, argument)?.minima, weakest);
    const t = tableau(r);
    assert.equal(t.status, { valid: 'closed', invalid: 'open', unknown: 'unknown' }[expected]);
    if (expected === 'valid') checkProof(t.root, { ...argument, conditions, global, universal: t.universal });
    assert.ok(countLines(t.root) < 200);
  });
}

test('what the notes say about premises and second arguments is true', () => {
  const seconds = { 'Foreknowledge and fatalism': 'valid', 'The Barcan formulas': 'valid', 'The Buridan formula': 'invalid',
    'De dicto and de re': 'valid', 'The two Barbaras': 'valid', Darapti: 'valid' };
  assert.deepEqual(EXAMPLES.filter((e) => e.values.second).map((e) => e.title).sort(), Object.keys(seconds).sort());
  for (const [title, status] of Object.entries(seconds)) assert.equal(part(title, 'comparison').second, status, title);
  assert.equal(part('Both possibilities together', 'satisfiability').satisfiable, 'no');
  assert.equal(part('Chisholm’s paradox', 'satisfiability').satisfiable, 'no');
  assert.deepEqual(part('Chisholm’s paradox', 'minimalSets').sets.map((x) => x.premises), [[0, 1, 2, 3]]);
  assert.deepEqual(part('Cogito', 'minimalSets').sets.map((x) => x.premises), [[1, 3], [0, 1, 2]]);
  assert.deepEqual(part('The problem of evil', 'minimalSets').sets.map((x) => x.premises), [[0, 1, 2, 3, 4]]);
  // The Gettier case: consistent for belief, not for knowledge.
  const gettier = request('A Gettier case');
  for (const [logic, status] of [['D', 'invalid'], ['T', 'valid']] as const) {
    assert.equal(new Engine({ conditions: LOGICS[logic], global: false }).ask(gettier.argument.premises, null).status, status);
  }
  // Necessitation holds as a rule only.
  const rule = request('Necessitation as a rule');
  assert.equal(validity(new Engine({ conditions: [], global: false }), rule.argument).status, 'invalid');
});
