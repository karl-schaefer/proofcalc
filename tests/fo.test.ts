import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prove } from '../src/tableau/prover.ts';
import type { TraceNode } from '../src/tableau/prover.ts';
import { solve } from '../src/features/solve.ts';
import { parseArgument, parseFormula } from '../src/syntax/parser.ts';
import { print } from '../src/syntax/print.ts';
import { LOGICS, LOGIC_NAMES } from '../src/logics.ts';
import type { LogicName } from '../src/logics.ts';
import { IDENTITY, MODAL, QUANTIFIERS } from './oracles/curated.ts';
import type { Case } from './oracles/curated.ts';
import { refutes } from './oracles/evaluate.ts';
import { findFiniteCountermodel } from './oracles/finite.ts';
import { randomFormula, rng } from './oracles/random.ts';
import { printArgument } from './support.ts';

const run = (s: string, logic: LogicName = 'K', global = false, ms = 5000) => {
  const a = parseArgument(s);
  return solve({ premises: a.premises, conclusion: a.conclusion, conditions: LOGICS[logic], global }, { ms });
};
const status = (s: string, logic?: LogicName, global?: boolean) => run(s, logic, global).status;

/** Checks the curated cases of one kind; invalid ones also against the oracle evaluator. */
function curated(cases: Case[], expect: Case['expect']): void {
  const chosen = cases.filter((c) => c.expect === expect);
  assert.ok(chosen.length >= 6);
  for (const c of chosen) {
    const verdict = run(c.argument, c.logic, c.global);
    assert.equal(verdict.status, expect, c.argument);
    if (verdict.status === 'invalid') {
      const a = parseArgument(c.argument);
      assert.ok(refutes(verdict.model, a.premises, a.conclusion, LOGICS[c.logic ?? 'K'], c.global), c.argument);
    }
  }
}

/** All formula lines of a tableau, printed. */
function lines(source: string): string[] {
  const a = parseArgument(source);
  const found: string[] = [];
  const walk = (node: TraceNode) => {
    for (const l of node.lines) if (l.formula) found.push(`${l.sign ? '' : '¬'}${print(l.formula)}`);
    node.children.forEach(walk);
  };
  walk(prove(a.premises, a.conclusion, { trace: true }).trace!);
  return found;
}

/** No verdict may contradict the brute-force search over small models. */
function fuzz(seed: number, count: number, modalDepth: number): void {
  const random = rng(seed);
  const preds: [string, number][] = [['F', 1], ['G', 1], ['R', 2]];
  let definite = 0;
  for (let i = 0; i < count; i++) {
    const make = () => randomFormula(random, {
      depth: 4, modalDepth, preds, constants: ['a'], identity: i % 3 === 0,
    });
    const premises = [make()];
    const conclusion = make();
    const verdict = solve({ premises, conclusion, conditions: [], global: false }, { ms: 150 });
    const shown = printArgument(premises, conclusion);
    if (verdict.status === 'invalid') assert.ok(refutes(verdict.model, premises, conclusion, []), shown);
    if (verdict.status === 'valid') {
      let found = null;
      try {
        found = findFiniteCountermodel(premises, conclusion, [], { maxWorlds: modalDepth ? 2 : 1, maxDomain: 2, maxBits: 14 });
      } catch { /* too many interpretations to enumerate */ }
      assert.equal(found, null, shown);
    }
    if (verdict.status !== 'unknown') definite++;
  }
  assert.ok(definite > count * 0.9, `only ${definite} of ${count} decided`);
}

test('fo-01 universal instances and the nonempty domain', () => {
  assert.equal(status('∀x Fx, Ga, Gb ⊨ Fa ∧ Fb'), 'valid');
  const seen = lines('∀x Fx, Ga, Gb ⊨ p');
  assert.ok(seen.includes('Fa') && seen.includes('Fb'));
  assert.ok(lines('∀x Fx, ∀x ¬Fx ⊨ p').includes('Fc1'));
  assert.equal(status('∀x Fx ⊨ ∃x Fx'), 'valid');
});

test('fo-02 new constants only without a witness', () => {
  assert.ok(lines('∃x Fx ⊨ p').includes('Fc1'));
  assert.ok(!lines('Fa, ∃x Fx ⊨ p').includes('Fc1'));
  assert.ok(lines('∃x Fx, ∃x ¬Fx ⊨ p').includes('¬Fc2'));
});

test('fo-03 valid quantifier arguments', () => curated(QUANTIFIERS, 'valid'));

test('fo-04 invalid quantifier arguments', () => curated(QUANTIFIERS, 'invalid'));

test('fo-05 the finite-witness pass', () => {
  for (const s of ['∀x ∃y Rxy ⊨ ∃x Rxx', '□∃x Fx ⊨ ∃x □Fx', '∀x ◇Fx ⊨ ◇∀x Fx']) {
    const a = parseArgument(s);
    assert.equal(prove(a.premises, a.conclusion, { limits: { ms: 500 } }).status, 'unknown', s);
    assert.equal(status(s), 'invalid', s);
  }
});

test('fo-06 infinity and limits give unknown', () => {
  const infinite = '∀x ∃y Rxy, ∀x ∀y ∀z((Rxy ∧ Ryz) → Rxz), ∀x ¬Rxx ⊨ p ∧ ¬p';
  assert.equal(run(infinite, 'K', false, 1500).status, 'unknown');
  const a = parseArgument('∀x(Fx → Gx), Fa ⊨ Ga');
  assert.equal(solve({ premises: a.premises, conclusion: a.conclusion, conditions: [], global: false }, { lines: 3 }).status, 'unknown');
  for (const c of QUANTIFIERS.filter((q) => q.expect === 'not-valid')) assert.notEqual(run(c.argument).status, 'valid');
});

test('fo-07 identity is a congruence', () => {
  for (const s of ['⊨ ∀x x = x', '∀x ∀y(x = y → y = x) ⊨ ⊤', 'a = b, c = b ⊨ a = c', 'a = b, c = d ⊨ h(a,c) = h(b,d)',
    'a = b ⊨ g(f(a)) = g(f(b))', 'f(a) = b, a = c, Rbc ⊨ R(f(c),a)']) assert.equal(status(s), 'valid', s);
});

test('fo-08 atoms that differ in identical terms close a branch', () => {
  assert.equal(prove([parseFormula('Rab'), parseFormula('b = c'), parseFormula('¬Rac')], null).status, 'closed');
  assert.equal(prove([parseFormula('¬Rac'), parseFormula('Rab'), parseFormula('b = c')], null).status, 'closed');
  assert.equal(prove([parseFormula('□Fa'), parseFormula('◇¬Fb'), parseFormula('a = b')], null).status, 'closed');
  assert.equal(prove([parseFormula('Fa'), parseFormula('◇¬Fa')], null).status, 'open');
});

test('fo-09 valid identity and function arguments', () => curated(IDENTITY, 'valid'));

test('fo-10 invalid identity and function arguments', () => curated(IDENTITY, 'invalid'));

test('fo-11 valid modal quantifier arguments', () => curated(MODAL, 'valid'));

test('fo-12 invalid modal quantifier arguments', () => curated(MODAL, 'invalid'));

test('fo-13 Barcan formulas in all named logics', () => {
  for (const l of LOGIC_NAMES) {
    assert.equal(status('∀x □Fx ⊨ □∀x Fx', l), 'valid', l);
    assert.equal(status('□∀x Fx ⊨ ∀x □Fx', l), 'valid', l);
    assert.equal(status('◇∃x Fx ⊨ ∃x ◇Fx', l), 'valid', l);
    assert.equal(status('∃x ◇Fx ⊨ ◇∃x Fx', l), 'valid', l);
  }
});

test('fo-14 necessity of identity and distinctness', () => {
  for (const l of LOGIC_NAMES) {
    assert.equal(status('⊨ ∀x ∀y(x = y → □x = y)', l), 'valid', l);
    assert.equal(status('⊨ ∀x ∀y(x ≠ y → □x ≠ y)', l), 'valid', l);
  }
});

test('fo-15 random first-order arguments never contradict the oracle', () => fuzz(615, 250, 0));

test('fo-16 random first-order modal arguments never contradict the oracle', () => fuzz(616, 250, 2));

test('fo-17 the time limit is respected', () => {
  const started = Date.now();
  run('∀x ∃y Rxy, ∀x ∀y ∀z((Rxy ∧ Ryz) → Rxz), ∀x ∀y (Rxy → ∃z (Rxz ∧ Rzy)) ⊨ ∃x Rxx', 'K', false, 400);
  run('∀x □◇∃y R(x,f(y)), ∀x ∀y (R(x,y) → ◇R(y,g(x,y))) ⊨ ⊥', 'S4', true, 400);
  assert.ok(Date.now() - started < 3000);
});

test('fo-18 function terms are generated fairly', () => {
  assert.equal(status('∀x (Fx → F(f(x))), Fa ⊨ F(f(f(f(a))))'), 'valid');
  assert.equal(status('∀x R(x,f(x)), ∀x R(x,g(x)), ∀y ¬R(f(g(a)),y) ⊨ p'), 'valid');
  assert.equal(status('∀x F(f(x)), ∀x (Fx → Gx), ¬G(f(a)) ⊨ p'), 'valid');
});

test('fo-19 branching first-order arguments', () => {
  const premises = '∀x (Fx ∨ Gx), ∀x (Fx → Hx), ∀x (Gx → Hx), ∀x (Hx → Ix ∨ Jx), ∀x ¬Ix';
  assert.equal(status(`${premises} ⊨ Ja ∧ Jb ∧ Jc ∧ Jd ∧ Je ∧ Ja`), 'valid');
  assert.equal(status('∀x ∀y (Rxy → Ryx), ∀x ∀y ∀z (Rxy ∧ Ryz → Rxz), Rab, Rcb ⊨ Rac ∧ Raa'), 'valid');
});

test('fo-20 vacuous and shadowed quantifiers', () => {
  assert.equal(status('∀x p ⊨ p'), 'valid');
  assert.equal(status('p ⊨ ∃x p'), 'valid');
  assert.equal(status('∀x ∃x Fx ⊨ ∃x Fx'), 'valid');
  assert.equal(status('∀x (Fx ∧ ∃x Gx) ⊨ Fa ∧ ∃y Gy'), 'valid');
  assert.equal(status('∃x ∀x Fx ⊨ Fa'), 'valid');
  assert.equal(status('∀x ∃x Fx ⊨ ∀x Fx'), 'invalid');
});
