/**
 * ∘A, “A is classical”: over LP the consistency operator of LFI1, over K3 determinedness, over FDE
 * both. Verdicts are checked against the semantics in many-valued.ts, not the reduction.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/features/run.ts';
import type { Results } from '../src/features/run.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { consistent } from '../src/syntax/ast.ts';
import { parseArgument } from '../src/syntax/parser.ts';
import { print, show, showArgument } from '../src/syntax/print.ts';
import { prettify } from '../src/ui/input.ts';
import type { Model } from '../src/model/model.ts';
import type { Base } from '../src/features/base.ts';
import { randomFormula, rng } from './oracles/random.ts';
import type { Rng } from './oracles/random.ts';
import { lp } from './many-valued.ts';

const status = (source: string, base: Base) => {
  const found: Results = {};
  analyze({ argument: parseArgument(source), logic: 'K', global: false, ms: 3000, base }, (part) => Object.assign(found, part));
  return found.validity!.status;
};

test('∘ and its spellings parse to one formula and print back', () => {
  const meant = JSON.stringify(parseArgument('⊨ ∘p').conclusion);
  for (const spelled of ['⊨ consistent p', '⊨ \\circ p']) assert.equal(JSON.stringify(parseArgument(spelled).conclusion), meant);
  assert.equal(prettify('consistent p', 12).text, '∘p');
  for (const source of ['∘p', '∘(p ∧ ¬p)', '¬∘p', '∘∘p', '∘p ∨ q', '□∘p', '∀x∘Fx']) {
    const f = parseArgument('⊨ ' + source).conclusion;
    assert.equal(print(parseArgument('⊨ ' + print(f)).conclusion), print(f), source);
    assert.equal(show(f), source, source);
  }
});

test('LP with ∘ is LFI1: explosion only for consistent sentences', () => {
  for (const s of ['∘p, p, ¬p ⊨ q', '∘p, p ⊨ ¬¬p', '∘q, p → q, ¬q ⊨ ¬p', 'p ∧ ¬p ⊨ ¬∘p', '⊨ ∘∘p', '∘p ⊨ ¬(p ∧ ¬p)']) assert.equal(status(s, 'LP'), 'valid', s);
  for (const s of ['p, ¬p ⊨ q', '⊨ ∘p', 'p → q, ¬q ⊨ ¬p', '¬∘p ⊨ q', '∘p ⊨ ∘¬¬¬p ∧ ∘(p ∧ q)']) assert.equal(status(s, 'LP'), 'invalid', s);
});

test('K3 with ∘ is determinedness: excluded middle for determined sentences', () => {
  for (const s of ['∘p ⊨ p ∨ ¬p', '∘p, ∘q ⊨ p → p', '⊨ ∘∘p', '∘p ⊨ ∘¬p']) assert.equal(status(s, 'K3'), 'valid', s);
  for (const s of ['⊨ p ∨ ¬p', '⊨ ∘p', '∘p ⊨ q ∨ ¬q']) assert.equal(status(s, 'K3'), 'invalid', s);
});

test('FDE with ∘ recovers classical reasoning where it is asked for', () => {
  for (const s of ['∘p, p, ¬p ⊨ q', '∘p ⊨ p ∨ ¬p', '∘p, p ∨ q, ¬p ⊨ q']) assert.equal(status(s, 'FDE'), 'valid', s);
  for (const s of ['p ∨ q, ¬p ⊨ q', '∘q, p ∨ q, ¬p ⊨ q', '⊨ ∘p']) assert.equal(status(s, 'FDE'), 'invalid', s);
});

test('classically ∘A is always true', () => {
  assert.equal(status('⊨ ∘p', 'classical'), 'valid');
  assert.equal(status('¬∘p ⊨ ⊥', 'classical'), 'valid');
  assert.equal(status('∘p ⊨ p', 'classical'), 'invalid');
});

const VALUES = { K3: [[true, false], [false, true], [false, false]], LP: [[true, false], [false, true], [true, true]],
  FDE: [[true, false], [false, true], [true, true], [false, false]] } as const;

/** Is there a valuation of p and q on one world that makes the premises true and the conclusion untrue? */
function refutable(base: keyof typeof VALUES, premises: Formula[], conclusion: Formula): boolean {
  const values = VALUES[base];
  for (let code = 0; code < values.length ** 2; code++) {
    const preds: Model['preds'] = {}; const anti: Model['preds'] = {};
    for (const [i, p] of ['p', 'q'].entries()) {
      const [t, f] = values[Math.floor(code / values.length ** i) % values.length];
      if (t) preds[p] = [[0]];
      if (f) anti[p] = [[0]];
    }
    const m: Model = { worlds: 1, access: [], domain: 1, preds, anti, funcs: {} };
    if (premises.every((x) => lp(x, m, 0).t) && !lp(conclusion, m, 0).t) return true;
  }
  return false;
}

/** Puts ∘ in front of some subformulas. */
function sprinkle(f: Formula, random: Rng): Formula {
  const inner: Formula = 'b' in f ? { ...f, a: sprinkle(f.a, random), b: sprinkle(f.b, random) }
    : 'a' in f ? { ...f, a: sprinkle(f.a, random) } : f;
  return random(4) === 0 ? consistent(inner) : inner;
}

for (const base of ['K3', 'LP', 'FDE'] as const) test(`${base} with ∘ agrees with its semantics`, () => {
  const random = rng(1618);
  const tally = { valid: 0, invalid: 0, unknown: 0 };
  for (let i = 0; i < 300; i++) {
    const make = () => sprinkle(randomFormula(random, { depth: 3, modalDepth: 0, atoms: ['p', 'q'] }), random);
    const premises = [make(), make()].slice(i % 3);
    const conclusion = make();
    const shown = showArgument({ premises, conclusion });
    const found: Results = {};
    analyze({ argument: { premises, conclusion }, logic: 'K', global: false, ms: 1500, base }, (part) => Object.assign(found, part));
    const v = found.validity!;
    tally[v.status]++;
    if (v.status === 'invalid') assert.ok(premises.every((x) => lp(x, v.model, 0).t) && !lp(conclusion, v.model, 0).t, `${shown}: not a countermodel`);
    if (v.status === 'valid') assert.ok(!refutable(base, premises, conclusion), `${shown}: valid, but there is a countermodel`);
  }
  assert.ok(tally.valid > 15 && tally.invalid > 30 && tally.unknown === 0, JSON.stringify(tally));
});
