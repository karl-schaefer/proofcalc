/** Domains that vary from world to world, checked by translating them into constant ones. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMAIN_NAMES, LOGICS, LOGIC_NAMES } from '../src/logics.ts';
import type { Domains, LogicName } from '../src/logics.ts';
import type { Formula, Term } from '../src/syntax/ast.ts';
import type { Model } from '../src/model/model.ts';
import { parseArgument } from '../src/syntax/parser.ts';
import { solve } from '../src/features/solve.ts';
import { Engine } from '../src/features/engine.ts';
import { minimalLogic } from '../src/features/analysis.ts';
import { tableau } from '../src/features/run.ts';
import { refutes } from './oracles/evaluate.ts';
import { findFiniteCountermodel } from './oracles/finite.ts';
import { randomFormula, rng } from './oracles/random.ts';
import { checkProof } from './proof-check.ts';
import { printArgument } from './support.ts';

const exists = (name: string): Formula => ({ k: 'atom', name: 'E!', args: [{ k: 'var', name } as Term] });

/** Quantifiers restricted to what exists. */
function restricted(f: Formula): Formula {
  switch (f.k) {
    case 'all': return { ...f, a: { k: 'imp', a: exists(f.v), b: restricted(f.a) } };
    case 'ex': return { ...f, a: { k: 'and', a: exists(f.v), b: restricted(f.a) } };
    case 'not': case 'box': case 'dia': return { ...f, a: restricted(f.a) };
    case 'and': case 'or': case 'imp': case 'iff': return { ...f, a: restricted(f.a), b: restricted(f.b) };
    default: return f;
  }
}

const E = exists('x');
const AXIOMS: Record<Domains, Formula[]> = {
  constant: [{ k: 'all', v: 'x', a: E }],
  growing: [{ k: 'ex', v: 'x', a: E }, { k: 'all', v: 'x', a: { k: 'imp', a: E, b: { k: 'box', a: E } } }],
  shrinking: [{ k: 'ex', v: 'x', a: E }, { k: 'all', v: 'x', a: { k: 'imp', a: { k: 'dia', a: E }, b: E } }],
  varying: [{ k: 'ex', v: 'x', a: E }],
};
/** The axioms at every world that can be reached among three. */
const everywhere = (domains: Domains, global: boolean) => AXIOMS[domains].flatMap((a): Formula[] =>
  (global ? [a] : [a, { k: 'box', a }, { k: 'box', a: { k: 'box', a } }]));

function withPredicate(m: Model): Model {
  const all = Array.from({ length: m.domain }, (_, d) => d);
  const rows = Array.from({ length: m.worlds }, (_, w) => (m.exists?.[w] ?? all).map((d) => [w, d])).flat();
  return { ...m, preds: { ...m.preds, 'E!': rows } };
}

const status = (source: string, domains: Domains, logic: LogicName = 'K') =>
  solve({ ...parseArgument(source), conditions: LOGICS[logic], global: false, domains }).status;

test('the Barcan formula needs shrinking domains, its converse growing ones', () => {
  const answers = (source: string, logic?: LogicName) => DOMAIN_NAMES.map((d) => status(source, d, logic));
  assert.deepEqual(answers('∀x□Fx ⊨ □∀xFx'), ['valid', 'invalid', 'valid', 'invalid']);
  assert.deepEqual(answers('□∀xFx ⊨ ∀x□Fx'), ['valid', 'valid', 'invalid', 'invalid']);
  assert.deepEqual(answers('∃x◇Fx ⊨ ◇∃xFx'), ['valid', 'valid', 'invalid', 'invalid']);
  // With a symmetric relation both come to the same.
  for (const l of ['B', 'S5'] as const) {
    assert.deepEqual(answers('∀x□Fx ⊨ □∀xFx', l), ['valid', 'valid', 'valid', 'invalid']);
    assert.deepEqual(answers('□∀xFx ⊨ ∀x□Fx', l), ['valid', 'valid', 'valid', 'invalid']);
  }
});

test('names may stand for what does not exist, but something always exists', () => {
  for (const d of DOMAIN_NAMES) {
    assert.equal(status('∀xFx ⊨ Fa', d), d === 'constant' ? 'valid' : 'invalid', d);
    assert.equal(status('□∀xFx ⊨ □∃xFx', d), 'valid', d);
    assert.equal(status('⊨ ∀x∀y(x = y → □x = y)', d), 'valid', d);
    assert.equal(status('⊨ ∀x□∃y y = x', d), d === 'constant' || d === 'growing' ? 'valid' : 'invalid', d);
  }
});

test('random arguments agree with the translation into constant domains', () => {
  const random = rng(2718);
  const tally: Record<string, number> = {};
  for (let i = 0; i < 800; i++) {
    const name = i % 3 === 0;
    // Half-open formulas about a thing, which a name stands for or a quantifier binds.
    const make = (): Formula => randomFormula(random, {
      depth: 4, modalDepth: 2, preds: i % 2 ? [['F', 1], ['G', 1]] : [['F', 1], ['p', 0]], constants: ['a'], identity: i % 5 === 0,
    });
    const closed = (k: 'all' | 'ex', f: Formula): Formula => (name ? f
      : { k, v: 'w', a: JSON.parse(JSON.stringify(f).replaceAll('{"k":"fn","name":"a","args":[]}', '{"k":"var","name":"w"}')) });
    const premises = [closed('ex', make())];
    const conclusion = closed(i % 2 ? 'ex' : 'all', make());
    const domains = DOMAIN_NAMES[i % 4];
    const logic = LOGIC_NAMES[Math.floor(i / 4) % LOGIC_NAMES.length];
    const global = i % 9 === 0;
    const conditions = LOGICS[logic];
    const verdict = solve({ premises, conclusion, conditions, global, domains }, { ms: 200 });
    tally[verdict.status] = (tally[verdict.status] ?? 0) + 1;
    const shown = `${logic} ${domains}${global ? ' global' : ''}: ${printArgument(premises, conclusion)}`;
    const translated = [...premises.map(restricted), ...everywhere(domains, global)];
    if (verdict.status === 'invalid') {
      assert.ok(refutes(withPredicate(verdict.model), translated, restricted(conclusion), conditions, global), shown);
    } else if (verdict.status === 'valid') {
      let found = null;
      try {
        found = findFiniteCountermodel(translated, restricted(conclusion), conditions, { maxWorlds: 2, maxDomain: 2, global, maxBits: 12 });
      } catch { /* too many interpretations to enumerate */ }
      assert.equal(found, null, shown);
      const drawn = tableau({ argument: { premises, conclusion }, logic, global, domains, ms: 500 });
      if (drawn.status !== 'closed') continue;
      try {
        checkProof(drawn.root, { premises, conclusion, conditions, global, universal: drawn.universal, domains });
      } catch (e) {
        throw new Error(shown, { cause: e });
      }
    }
  }
  assert.ok(tally.valid > 100 && tally.invalid > 300 && (tally.unknown ?? 0) < 10, JSON.stringify(tally));
});

test('the weakest settings are pairs of a logic and domains', () => {
  const minima = (source: string) => minimalLogic(new Engine({ conditions: [], global: false }), parseArgument(source))!
    .minima.map((m) => `${m.logic} ${m.domains}`);
  assert.deepEqual(minima('∀x□Fx ⊨ □∀xFx'), ['K shrinking']);
  assert.deepEqual(minima('□∀xFx ⊨ ∀x□Fx'), ['K growing']);
  assert.deepEqual(minima('□∀xFx ⊨ □∃xFx'), ['K varying']);
  assert.deepEqual(minima('□∀xFx ⊨ ∀xFx'), ['T varying']);
  assert.deepEqual(minima('∀x□Fx ⊨ □Fa'), ['K constant']);
  assert.deepEqual(minima('□∃xFx ⊨ ∃x□Fx'), []);
});

test('the weakest settings agree with asking for every setting', () => {
  const random = rng(88);
  for (let i = 0; i < 120; i++) {
    const make = (): Formula => randomFormula(random, { depth: 4, modalDepth: 2, preds: [['F', 1], ['p', 0]], constants: ['a'] });
    const argument = { premises: [make()], conclusion: make() };
    const result = minimalLogic(new Engine({ conditions: [], global: false, limits: { ms: 300 } }), argument);
    for (const [domains, row] of Object.entries(result?.status ?? {}) as [Domains, Record<LogicName, string>][]) {
      for (const logic of LOGIC_NAMES) {
        const direct = solve({ ...argument, conditions: LOGICS[logic], global: false, domains }, { ms: 300 }).status;
        assert.equal(row[logic], direct, `${logic} ${domains}: ${printArgument(argument.premises, argument.conclusion)}`);
      }
    }
  }
});
