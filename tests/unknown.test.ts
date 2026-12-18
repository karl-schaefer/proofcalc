/** "Unknown" says why: the reason must match what stopped the search, so that readers are not misled. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ONLY_REFUTABLE, solve } from '../src/features/solve.ts';
import { tableau } from '../src/features/run.ts';
import { parseArgument } from '../src/syntax/parser.ts';
import { LOGICS } from '../src/logics.ts';
import type { LogicName } from '../src/logics.ts';
import { TIME_UP } from '../src/tableau/types.ts';
import { branchEnd, tableauList } from '../src/ui/tableau-view.ts';
import { textOf } from '../src/ui/vdom.ts';

const query = (source: string, logic: LogicName = 'K', global = false) =>
  ({ ...parseArgument(source), conditions: LOGICS[logic], global });

// Serial and transitive, but nothing sees itself: every countermodel is infinite.
const INFINITE = '∀x∃y Rxy, ∀x∀y∀z((Rxy ∧ Ryz) → Rxz) ⊨ ∃x Rxx';

test('time is the reason only when time ran out', () => {
  const v = solve(query(INFINITE), { ms: 40 });
  assert.deepEqual(v, { status: 'unknown', reason: TIME_UP });
});

test('a search that stops at a limit says which, and how small the models were that it ruled out', () => {
  // Small limits end every search long before the time does; more time would not change the answer.
  const started = Date.now();
  const v = solve(query(INFINITE), { ms: 60_000, lines: 40, totalLines: 400, terms: 8 });
  assert.ok(Date.now() - started < 30_000);
  assert.equal(v.status, 'unknown');
  const { reason } = v as { reason: string };
  assert.notEqual(reason, TIME_UP);
  assert.match(reason, /^(line|term|size) limit reached in the proof search; no countermodel with at most 4 individuals found$/);
});

test('a propositional modal search names worlds, not individuals', () => {
  // Valid in S4, but three lines per branch are too few for the proof.
  const v = solve(query('□p ⊨ □□p', 'S4'), { ms: 60_000, lines: 3 });
  assert.deepEqual(v, { status: 'unknown', reason: 'line limit reached in the proof search; no countermodel with at most 4 worlds found' });
});

test('@ with global consequence: a closed search proves nothing, and the reason says so', () => {
  const v = solve(query('@p ⊨ □@p', 'S5', true));
  assert.deepEqual(v, { status: 'unknown', reason: ONLY_REFUTABLE });
});

test('closed branches say which lines close them, also by identity', () => {
  const request = { argument: parseArgument('Fa, a = b ⊨ Fb'), logic: 'K', global: false, ms: 2000 };
  const { root } = tableau(request);
  const leaves = (n: typeof root): (typeof root)[] => (n.children.length === 0 ? [n] : n.children.flatMap(leaves));
  const [leaf] = leaves(root);
  assert.deepEqual(leaf.closedBy, [1, 2, 3]);
  assert.equal(branchEnd(leaf), 'Closed: lines 1, 2 and 3 contradict each other.');
});

test('the text version numbers cases by their place and says how each branch ends', () => {
  const request = { argument: parseArgument('p ∨ q, p → r, q → r ⊨ r'), logic: 'K', global: false, ms: 2000 };
  const text = textOf(tableauList(tableau(request).root));
  for (const name of ['Case 1', 'Case 2', 'Case 1.1', 'Case 1.2']) assert.ok(text.includes(name), name);
  assert.match(text, /Closed: lines \d+ and \d+ contradict each other\./);
  assert.ok(!text.includes('Branch 1'));
});
