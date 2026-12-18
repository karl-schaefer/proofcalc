/** The search guided by the model a branch describes: deep proofs, and the same verdicts as the oracles. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOMAIN_NAMES, LOGICS, LOGIC_NAMES } from '../src/logics.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { parseArgument } from '../src/syntax/parser.ts';
import { prove } from '../src/tableau/prover.ts';
import { extractModel } from '../src/model/extract.ts';
import { isCountermodel } from '../src/model/check.ts';
import { present, universal } from '../src/features/proof.ts';
import { tableau } from '../src/features/run.ts';
import { solve } from '../src/features/solve.ts';
import { randomFormula, rng } from './oracles/random.ts';
import { findFiniteCountermodel } from './oracles/finite.ts';
import { checkProof } from './proof-check.ts';
import { COSMOLOGICAL, PELLETIER } from './problems.ts';
import { printArgument } from './support.ts';

test('a cosmological argument is proved in every logic with every kind of domains', () => {
  const argument = parseArgument(COSMOLOGICAL);
  for (const domains of DOMAIN_NAMES) {
    for (const logic of LOGIC_NAMES) {
      const conditions = LOGICS[logic];
      const { status } = solve({ ...argument, conditions, global: false, domains }, { ms: 20000 });
      assert.equal(status, 'valid', `${logic} ${domains}`);
    }
    const drawn = tableau({ argument, logic: 'K', global: false, domains, ms: 20000 });
    assert.equal(drawn.status, 'closed');
    checkProof(drawn.root, { ...argument, conditions: [], global: false, universal: drawn.universal, domains });
  }
});

/** Associativity and the axioms of a group: these need reasoning with equations the prover does not have. */
const OUT_OF_REACH = [61, 64];

test('Pelletier’s problems are proved quickly', () => {
  for (const [number, source] of Object.entries(PELLETIER)) {
    const argument = parseArgument(source);
    const hopeless = OUT_OF_REACH.includes(Number(number));
    const { status } = solve({ ...argument, conditions: [], global: false }, { ms: hopeless ? 100 : 5000 });
    assert.equal(status, hopeless ? 'unknown' : 'valid', number);
    if (hopeless) continue;
    const drawn = tableau({ argument, logic: 'K', global: false, ms: 5000 });
    checkProof(drawn.root, { ...argument, conditions: [], global: false, universal: drawn.universal });
  }
});

test('guided search stays within its line budgets on representative proofs', () => {
  const cases = [
    { name: 'Cosmological argument', source: COSMOLOGICAL, domains: 'varying', totalLines: 12000 },
    { name: 'Pelletier 55', source: PELLETIER[55], domains: 'constant', totalLines: 300 },
  ] as const;
  for (const { name, source, domains, totalLines } of cases) {
    const { premises, conclusion } = parseArgument(source);
    // Count work across backtracked branches, independent of the speed of the runner.
    const result = prove(premises, conclusion, { domains, guided: true, limits: { totalLines, ms: 20000 } });
    assert.equal(result.status, 'closed', `${name} must close within ${totalLines} written lines`);
  }
});

test('the guided search agrees with the oracles and its proofs are correct', () => {
  const random = rng(4711);
  const tally = { closed: 0, open: 0, unknown: 0 };
  for (let i = 0; i < 1200; i++) {
    const modal = i % 3 > 0;
    const make = (): Formula => randomFormula(random, {
      depth: 4, modalDepth: modal ? 2 : 0, preds: i % 2 ? [['F', 1], ['p', 0]] : [['F', 1], ['R', 2]],
      functions: i % 4 === 1 ? [['f', 1]] : [], identity: i % 3 !== 1,
    });
    const premises = [make(), make()];
    const conclusion = make();
    const conditions = LOGICS[LOGIC_NAMES[i % 7]];
    const global = i % 4 === 0;
    const domains = DOMAIN_NAMES[(i >> 2) % 4];
    const query = { premises, conclusion, conditions, global, domains };
    const shown = `${LOGIC_NAMES[i % 7]} ${domains} ${global} ${printArgument(premises, conclusion)}`;
    const result = prove(premises, conclusion, { conditions, global, domains, guided: true, trace: true, limits: { ms: 100 } });
    tally[result.status]++;
    if (result.status === 'open') assert.ok(isCountermodel(extractModel(result.branch, conditions), query), shown);
    if (result.status !== 'closed') continue;
    if (domains === 'constant') {
      let found = null;
      try {
        found = findFiniteCountermodel(premises, conclusion, conditions, { maxWorlds: modal ? 2 : 1, maxDomain: 2, global, maxBits: 11 });
      } catch { /* too many interpretations to enumerate */ }
      assert.equal(found, null, shown);
    }
    const root = present(result.trace!, true, conditions, global, [...premises, conclusion]);
    try {
      checkProof(root, { premises, conclusion, conditions, global, domains, universal: universal(conditions, global) });
    } catch (e) {
      throw new Error(shown, { cause: e });
    }
  }
  assert.ok(tally.closed > 200 && tally.open > 500, JSON.stringify(tally));
});
