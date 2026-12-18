/** Changing countermodels by hand: each change, and the verdict on the changed model. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgument } from '../src/syntax/parser.ts';
import type { Model } from '../src/model/model.ts';
import type { Request } from '../src/features/run.ts';
import { addIndividual, addWorld, editable, judge, nextValue, problems, removeIndividual, removeWorld, toggleArrow, toggleExists, toggleTuple, valueAt } from '../src/ui/trial.ts';

const request = (source: string, more: Partial<Request> = {}): Request => ({ argument: parseArgument(source), logic: 'K', global: false, ms: 1000, ...more });
const empty = (more: Partial<Model> = {}): Model => ({ worlds: 1, access: [], domain: 1, preds: {}, funcs: {}, ...more });

test('a letter runs through the values its base allows', () => {
  const run = (base: Request['base'], m: Model) => {
    const seen = [];
    for (let i = 0; i < 4; i++) { seen.push(valueAt(m, 'p', [0])); m = nextValue(m, 'p', [0], request('p ⊨ q', { base })); }
    return seen;
  };
  assert.deepEqual(run('classical', empty()), ['false', 'true', 'false', 'true']);
  assert.deepEqual(run('K3', empty({ anti: {} })), ['neither', 'true', 'false', 'neither']);
  assert.deepEqual(run('LP', empty({ anti: { p: [[0]] } })), ['false', 'both', 'true', 'false']);
  assert.deepEqual(run('FDE', empty({ anti: {} })), ['neither', 'true', 'false', 'both']);
});

test('the verdict follows the values', () => {
  const c = request('p ⊨ q');
  assert.match(judge(empty({ preds: { p: [[0]] } }), c).upshot, /^Still a countermodel/);
  assert.match(judge(empty({ preds: { p: [[0]], q: [[0]] } }), c).upshot, /the conclusion is true/);
  assert.match(judge(empty(), c).upshot, /premise 1 is not true/);
  const lp = request('p, ¬p ⊨ q', { base: 'LP' });
  const glut = empty({ preds: { p: [[0]] }, anti: { p: [[0]], q: [[0]] } });
  assert.deepEqual(judge(glut, lp), { values: ['premise 1 both', 'premise 2 both', 'conclusion false'], upshot: 'Still a countermodel.', countermodel: true });
});

test('a model outside the logic is said to be so', () => {
  const t = request('□p ⊨ p', { logic: 'T' });
  const m = empty({ access: [[0, 0]], preds: { p: [] } });
  assert.deepEqual(problems(m, t), []);
  assert.deepEqual(problems(toggleArrow(m, 0, 0), t), ['in T the relation must be reflexive']);
  assert.match(judge(toggleArrow(m, 0, 0), t).upshot, /^Not a model of the logic/);
  const k3 = request('p ⊨ q', { base: 'K3' });
  assert.deepEqual(problems(empty({ preds: { p: [[0]] }, anti: { p: [[0]] } }), k3), ['in K3 nothing is both true and false, but p is']);
  const lp = request('Fa ⊨ Ga', { base: 'LP' });
  assert.match(problems(empty({ preds: { F: [[0, 0]] }, anti: { F: [], G: [] } }), lp)[0], /^in LP everything is true or false, but G\(0\) is neither/);
});

test('domains: what exists can change, and an empty world or the wrong kind is reported', () => {
  const c = request('□∃x Fx ⊨ ∃x□Fx', { domains: 'growing' });
  const m = empty({ worlds: 2, access: [[0, 1]], domain: 2, exists: [[0], [0, 1]], preds: { F: [[0, 0], [1, 1]] } });
  assert.deepEqual(problems(m, c), []);
  assert.deepEqual(problems(toggleExists(m, 1, 0), c), ['the domains are not growing']);
  assert.deepEqual(problems(toggleExists(m, 0, 0), c), ['every world needs something that exists there']);
});

test('worlds and individuals come and go with what refers to them', () => {
  const m = empty({ worlds: 2, access: [[0, 1], [1, 1]], domain: 2, preds: { F: [[0, 1], [1, 0]] }, funcs: { f: [[0, 1], [1, 1]] } });
  assert.deepEqual(addWorld(m).worlds, 3);
  const fewer = removeWorld(m);
  assert.deepEqual([fewer.worlds, fewer.access, fewer.preds.F], [1, [], [[0, 1]]]);
  assert.equal(addIndividual(m).domain, 3);
  const less = removeIndividual(m);
  assert.deepEqual([less.domain, less.preds.F, less.funcs.f], [1, [[1, 0]], [[0, 0]]]);
  assert.deepEqual(toggleTuple(m, 'F', '+', [0, 1]).preds.F, [[1, 0]]);
  assert.deepEqual(toggleTuple(m, 'F', '-', [0, 1]).anti?.F, [[0, 1]]);
});

test('only intuitionistic models stay fixed', () => {
  assert.equal(editable(empty(), request('p ⊨ q')), true);
  assert.equal(editable(empty({ anti: {} }), request('Fa ⊨ Ga', { base: 'FDE' })), true);
  assert.equal(editable(empty({ persistent: true }), request('p ⊨ q', { base: 'intuitionistic' })), false);
});
