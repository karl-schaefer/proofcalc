import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/features/engine.ts';
import type { Settings } from '../src/features/engine.ts';
import {
  conclusionAlone, droppedPremises, independence, minimalLogic, satisfiability, validity,
} from '../src/features/analysis.ts';
import { minimalSets } from '../src/features/minimal-sets.ts';
import { analyze, tableau } from '../src/features/run.ts';
import type { Request, Results } from '../src/features/run.ts';
import { handle } from '../src/features/protocol.ts';
import type { Reply } from '../src/features/protocol.ts';
import { Controller } from '../src/features/controller.ts';
import type { Event, WorkerLike } from '../src/features/controller.ts';
import { solve } from '../src/features/solve.ts';
import { parseArgument, parseFormula } from '../src/syntax/parser.ts';
import type { Argument, Formula } from '../src/syntax/ast.ts';
import { LOGICS, LOGIC_NAMES } from '../src/logics.ts';
import type { LogicName } from '../src/logics.ts';
import { refutes } from './oracles/evaluate.ts';
import { truthTableValid } from './oracles/truthtable.ts';
import { findKripkeCountermodel } from './oracles/kripke.ts';
import { randomFormula, rng } from './oracles/random.ts';
import { printArgument } from './support.ts';

const engine = (logic: LogicName = 'K', extra: Partial<Settings> = {}) =>
  new Engine({ conditions: LOGICS[logic], global: false, ...extra });
const arg = parseArgument;
const request = (source: string, extra: Partial<Request> = {}): Request =>
  ({ argument: arg(source), logic: 'K', global: false, ms: 2000, ...extra });
/** The parts of an analysis in the order in which they arrive. */
const parts = (r: Request): Results => {
  const found: Results = {};
  analyze(r, (p) => Object.assign(found, p));
  return found;
};
const part = <K extends keyof Results>(all: Results, name: K) => all[name] as NonNullable<Results[K]>;

/** All minimal entailing subsets, by trying every subset with the given oracle. */
function bruteMinimal(premises: Formula[], valid: (subset: Formula[]) => boolean): number[][] {
  const found: number[][] = [];
  const subsets = Array.from({ length: 2 ** premises.length }, (_, m) =>
    premises.map((_, i) => i).filter((i) => (m >> i) & 1)).sort((a, b) => a.length - b.length);
  for (const s of subsets) {
    if (!found.some((f) => f.every((i) => s.includes(i))) && valid(s.map((i) => premises[i]))) found.push(s);
  }
  return found;
}

function compareMinimal(seed: number, count: number, modalDepth: number, oracle: (p: Formula[], c: Formula) => boolean): void {
  const random = rng(seed);
  let nontrivial = 0;
  for (let k = 0; k < count; k++) {
    const make = () => randomFormula(random, { depth: 2 + random(2), modalDepth, atoms: ['p', 'q', 'r'].slice(0, modalDepth ? 2 : 3) });
    const distinct = new Map<string, Formula>();
    for (let i = 2 + random(modalDepth ? 3 : 7); i > 0; i--) {
      const f = make();
      distinct.set(JSON.stringify(f), f);
    }
    const argument = { premises: [...distinct.values()], conclusion: make() };
    const result = minimalSets(engine(), argument);
    const expected = bruteMinimal(argument.premises, (s) => oracle(s, argument.conclusion));
    const shown = printArgument(argument.premises, argument.conclusion);
    assert.ok(result.complete && result.sets.every((s) => s.certain), shown);
    assert.deepEqual(result.sets.map((s) => s.premises.join()).sort(), expected.map((s) => s.join()).sort(), shown);
    if (expected.some((s) => s.length > 0 && s.length < argument.premises.length)) nontrivial++;
  }
  assert.ok(nontrivial > count / 10);
}

test('features-01 validity', () => {
  assert.equal(validity(engine(), arg('p → q, p ⊨ q')).status, 'valid');
  const invalid = validity(engine(), arg('p → q, q ⊨ p'));
  assert.ok(invalid.status === 'invalid' && refutes(invalid.model, arg('p → q, q ⊨ p').premises, parseFormula('p'), []));
  const unknown = validity(engine('K', { limits: { lines: 2 } }), arg('p ↔ q ⊨ r'));
  assert.ok(unknown.status === 'unknown' && /limit/.test(unknown.reason));
});

test('features-02 queries are cached', () => {
  const e = engine();
  const p = arg('□p, q ⊨ r');
  e.ask(p.premises, p.conclusion);
  e.ask([...p.premises].reverse().concat(p.premises), p.conclusion);
  assert.equal(e.solved, 1);
  e.ask(p.premises, p.conclusion, { conditions: LOGICS.S5 });
  e.ask(p.premises, null);
  assert.equal(e.solved, 3);
});

test('features-03 consistent premises come with a model', () => {
  const premises = arg('◇p, □(p → q), ¬q ⊨ r').premises;
  const s = satisfiability(engine(), premises);
  assert.ok(s.satisfiable === 'yes' && refutes(s.model, premises, { k: 'bot' }, []));
});

test('features-04 inconsistent premises are reported', () => {
  const all = parts(request('p, p → q, ¬q ⊨ r'));
  assert.equal(part(all, 'satisfiability').satisfiable, 'no');
  assert.equal(part(all, 'validity').status, 'valid');
});

test('features-05 minimal premise sets match brute force, propositional', () => compareMinimal(805, 250, 0, truthTableValid));

test('features-06 minimal premise sets match brute force, modal', () =>
  compareMinimal(806, 120, 2, (p, c) => findKripkeCountermodel(p, c, [], { maxWorlds: 4 }) === null));

test('features-07 subset search prunes', () => {
  const e = engine();
  const result = minimalSets(e, arg('p0, p1, p2, p3, p4, p5, p6, p7 ⊨ p0 ∨ p1'));
  assert.deepEqual(result.sets.map((s) => s.premises), [[0], [1]]);
  // Together with the question about each premise, which the search asks as well.
  droppedPremises(e, arg('p0, p1, p2, p3, p4, p5, p6, p7 ⊨ p0 ∨ p1'));
  assert.ok(e.solved < 20, `${e.solved} queries for 256 subsets`);
  const none = engine();
  assert.deepEqual(minimalSets(none, arg('p, q, r ⊨ s')), { sets: [], complete: true });
  assert.equal(none.solved, 1);
});

test('features-08 unknown subqueries are marked', () => {
  // A solver that gives up on every single premise.
  const vague = engine('K', { solver: (q, limits) => (q.premises.length === 1 ? { status: 'unknown', reason: 'test' } : solve(q, limits)) });
  const doubtful = minimalSets(vague, arg('p, q ⊨ p ∧ q'));
  assert.deepEqual(doubtful, { sets: [{ premises: [0, 1], certain: false }], complete: false });
  const silent = engine('K', { solver: () => ({ status: 'unknown', reason: 'test' }) });
  assert.deepEqual(minimalSets(silent, arg('p ⊨ q')), { sets: [], complete: false });
  assert.equal(minimalSets(engine(), arg('p, q ⊨ p'), 0).complete, false);
});

test('features-09 weakest logics', () => {
  const minima = (s: string) => minimalLogic(engine(), arg(s))!.minima.map((m) => m.logic);
  assert.deepEqual(minima('□p ⊨ ◇p'), ['D']);
  assert.deepEqual(minima('□p ⊨ p'), ['T']);
  assert.deepEqual(minima('p ⊨ □◇p'), ['B']);
  assert.deepEqual(minima('□p ⊨ □□p'), ['K4']);
  assert.deepEqual(minima('◇p ⊨ □◇p'), ['S5']);
  assert.deepEqual(minima('□p ⊨ □p'), ['K']);
});

test('features-10 minimal logic agrees with asking all seven', () => {
  const random = rng(810);
  for (let i = 0; i < 300; i++) {
    const argument: Argument = {
      premises: [randomFormula(random, { depth: 3, modalDepth: 2, atoms: ['p', 'q'] })],
      conclusion: randomFormula(random, { depth: 4, modalDepth: 3, atoms: ['p', 'q'] }),
    };
    if (!/"box"|"dia"/.test(JSON.stringify(argument))) continue;
    const result = minimalLogic(engine(), argument)!;
    for (const l of LOGIC_NAMES) {
      const direct = solve({ ...argument, conditions: LOGICS[l], global: false }).status;
      assert.equal(result.status.constant![l], direct, `${l}: ${printArgument(argument.premises, argument.conclusion)}`);
    }
  }
});

test('features-11 incomparable minima and no logic at all', () => {
  const two = minimalLogic(engine(), arg('⊨ (p → □◇p) ∨ (□q → □□q)'))!;
  assert.deepEqual(two.minima, [{ logic: 'B', domains: 'constant' }, { logic: 'K4', domains: 'constant' }]);
  assert.ok(two.certain);
  const e = engine();
  const never = minimalLogic(e, arg('◇p ⊨ □p'))!;
  assert.deepEqual([never.minima, never.certain, e.solved], [[], true, 1]);
  assert.ok(Object.values(never.status.constant!).every((s) => s === 'invalid'));
});

test('features-12 no minimal logic without modal operators', () => {
  assert.equal(minimalLogic(engine(), arg('∀x Fx ⊨ Fa')), null);
  assert.equal(part(parts(request('p ⊨ p')), 'minimalLogic'), undefined);
});

test('features-13 countermodel for each needed premise', () => {
  const a = arg('p → q, p, r ⊨ q');
  const result = droppedPremises(engine(), a);
  assert.deepEqual(result.map((r) => [r.premise, r.verdict.status]), [[0, 'invalid'], [1, 'invalid'], [2, 'valid']]);
  const first = result[0].verdict;
  assert.ok(first.status === 'invalid' && refutes(first.model, a.premises.slice(1), a.conclusion, []));
});

test('features-14 independence of the premises', () => {
  const result = independence(engine(), arg('p, p → q, q, r ⊨ s').premises);
  // p is not entailed, p → q follows from q, q follows from p and p → q.
  assert.deepEqual(result.map((r) => r.verdict.status), ['invalid', 'valid', 'valid', 'invalid']);
});

const verdicts = ({ valid, contradictory }: { valid: string; contradictory: string }) => ({ valid, contradictory });

test('features-15 a valid conclusion', () => {
  const alone = conclusionAlone(engine(), parseFormula('p ∨ ¬p'));
  assert.deepEqual(verdicts(alone), { valid: 'yes', contradictory: 'no' });
  assert.ok(alone.satisfier && !alone.falsifier);
});

test('features-16 a contradictory conclusion', () => {
const contradiction = conclusionAlone(engine(), parseFormula('◇(p ∧ ¬p)'));
  assert.deepEqual(verdicts(contradiction), { valid: 'no', contradictory: 'yes' });
  assert.ok(contradiction.falsifier && !contradiction.satisfier);
  const contingent = conclusionAlone(engine(), parseFormula('p'));
  assert.deepEqual(verdicts(contingent), { valid: 'no', contradictory: 'no' });
  assert.ok(contingent.satisfier && contingent.falsifier);
});

test('features-19 the analysis emits its parts in order', () => {
  const all = parts(request('□p, □(p → q) ⊨ □q'));
  // The answer and its proof first; an open tree, which nobody waits for, last.
  assert.equal(Object.keys(all).join(' '),
    'validity tableau satisfiability conclusionAlone minimalLogic minimalSets droppedPremises independence');
  assert.equal(Object.keys(parts(request('p ⊨ q'))).at(-1), 'tableau');
  assert.equal(part(all, 'validity').status, 'valid');
});

test('features-20 the tableau', () => {
  const t = tableau(request('p → q, p ⊨ q'));
  assert.ok(t.status === 'closed' && t.root.lines.length >= 3);
  assert.equal(tableau(request('□◇p ⊨ p', { logic: 'S4' })).status, 'open');
  // The ordinary rules never end here; with one individual the tree does.
  assert.equal(tableau(request('∀x ∃y Rxy ⊨ p')).bound, 1);
});

test('features-21 worker protocol', () => {
  const replies: Reply[] = [];
  handle({ id: 7, request: request('p ⊨ p') }, (r) => replies.push(r));
  assert.ok(replies.length > 3 && replies.every((r) => r.id === 7));
  assert.equal(replies.at(-1)!.type, 'done');
  replies.length = 0;
  handle({ id: 9, request: {} as Request }, (r) => replies.push(r));
  assert.deepEqual(replies.map((r) => r.type), ['error']);
  assert.ok(structuredClone(tableau(request('∀x Fx ⊨ Fa'))));
});

test('features-22 the watchdog kills a silent worker', async () => {
  let terminated = 0;
  const silent = (): WorkerLike => ({
    postMessage() {}, terminate() { terminated++; }, onmessage: null, onerror: null,
  });
  const controller = new Controller(silent);
  controller.watchdog = () => 20;
  const event = await new Promise<Event>((done) => controller.run(request('p ⊨ p'), done));
  assert.deepEqual([event.type, terminated, controller.busy], ['timeout', 1, false]);
  const events: string[] = [];
  controller.run(request('p ⊨ p'), (e) => events.push(e.type));
  controller.stop();
  assert.deepEqual([events, terminated], [['stopped'], 2]);
});

test('a replaced worker cannot publish results or stop the new analysis', () => {
  const workers: WorkerLike[] = [];
  const controller = new Controller(() => {
    const worker: WorkerLike = { postMessage() {}, terminate() {}, onmessage: null, onerror: null };
    workers.push(worker);
    return worker;
  });
  const events: string[] = [];
  const listen = (event: Event) => events.push(event.type);
  controller.run(request('p ⊨ q'), listen);
  controller.run(request('q ⊨ q'), listen);
  try {
    workers[0].onmessage!({ data: { id: 1, type: 'done' } });
    workers[0].onerror!(new Error('old worker'));
    assert.ok(controller.busy);
    workers[1].onmessage!({ data: { id: 2, type: 'done' } });
    assert.deepEqual(events, ['stopped', 'done']);
    assert.equal(controller.busy, false);
  } finally {
    controller.stop();
  }
});

test('features-23 deadlines give unknown, not a hang', () => {
  const hard = '∀x ∃y Rxy, ∀x ∀y ∀z((Rxy ∧ Ryz) → Rxz), ∀x ¬Rxx ⊨ □⊥';
  const started = Date.now();
  const all = parts(request(hard, { ms: 60 }));
  assert.ok(Date.now() - started < 8000);
  assert.equal(part(all, 'validity').status, 'unknown');
  assert.ok(part(all, 'droppedPremises').every((d) => d.verdict.status !== 'valid'));
  assert.equal(part(all, 'minimalSets').sets.length, 0);
});

test('features-24 global mode applies to every feature', () => {
  const all = parts(request('p, q ⊨ □p', { global: true }));
  assert.equal(part(all, 'validity').status, 'valid');
  assert.deepEqual(part(all, 'minimalSets').sets.map((s) => s.premises), [[0]]);
  assert.deepEqual(part(all, 'minimalLogic').minima.map((m) => m.logic), ['K']);
  assert.deepEqual(part(all, 'droppedPremises').map((d) => d.verdict.status), ['invalid', 'valid']);
  assert.equal(part(parts(request('p ⊨ □p')), 'validity').status, 'invalid');
});

test('features-25 non-modal answers do not depend on the logic', () => {
  const answers = LOGIC_NAMES.map((logic) => JSON.stringify(parts(request('∀x (Fx → Gx), Fa, p ⊨ Ga', { logic })),
    (key, value) => (['model', 'tableau', 'satisfier', 'falsifier'].includes(key) ? undefined : value)));
  assert.equal(new Set(answers).size, 1);
});

test('features-26 duplicate premises', () => {
  const all = parts(request('p, p → q, p ⊨ q'));
  assert.deepEqual(part(all, 'duplicates'), [[2, 0]]);
  assert.deepEqual(part(all, 'minimalSets').sets.map((s) => s.premises), [[0, 1]]);
  assert.deepEqual(part(all, 'droppedPremises').map((d) => d.premise), [0, 1]);
});

test('features-27 no premises', () => {
  assert.equal(Object.keys(parts(request('⊨ p → p'))).join(' '), 'validity tableau conclusionAlone');
});

test('models with a single individual are found whatever the functions', () => {
  const monoid = arg('∀x∀y∀z m(x,m(y,z)) = m(m(x,y),z), ∀x m(e,x) = x, ∀x m(x,e) = x, ◇Fe ⊨ ∃x ¬x = x');
  const result = satisfiability(engine('T'), monoid.premises);
  assert.ok(result.satisfiable === 'yes' && result.model.domain === 1);
  assert.ok(refutes(result.model, monoid.premises, monoid.conclusion, LOGICS.T));
});

test('small countermodels do not wait for an endless search', () => {
  // The ordinary rules never finish these; the search through small domains does at once.
  for (const source of ['⊨ ∃y∀x(Exy ↔ ¬Exx)', '∀x∃y Rxy, ∀x∀y(Rxy → ¬Ryx) ⊨ p']) {
    const started = Date.now();
    assert.equal(solve({ ...arg(source), conditions: [], global: false }, { ms: 20000 }).status, 'invalid');
    assert.ok(Date.now() - started < 2000, source);
  }
});
