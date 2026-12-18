/**
 * Looks for wrong answers: random arguments under random settings, every verdict checked in
 * several independent ways. `npm run audit -- <seed> <seconds>`; fails if anything is wrong.
 */
import { present, universal } from '../src/features/proof.ts';
import { solve } from '../src/features/solve.ts';
import { DOMAIN_NAMES, LOGIC_NAMES, LOGICS } from '../src/logics.ts';
import type { Condition } from '../src/logics.ts';
import type { Query } from '../src/model/check.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { showArgument } from '../src/syntax/print.ts';
import { prove } from '../src/tableau/prover.ts';
import type { TraceNode } from '../src/tableau/types.ts';
import { refutes } from '../tests/oracles/evaluate.ts';
import { findFiniteCountermodel } from '../tests/oracles/finite.ts';
import { randomFormula, rng } from '../tests/oracles/random.ts';
import { checkProof } from '../tests/proof-check.ts';
import { relational, rephrased } from '../tests/rephrase.ts';

const [seed = 1, seconds = 60] = process.argv.slice(2).map(Number);
const random = rng(seed);
const tally: Record<string, number> = {};
const count = (what: string) => { tally[what] = (tally[what] ?? 0) + 1; };

function randomQuery(i: number): Query & { conclusion: Formula; name: string } {
  const modal = i % 3 > 0;
  const make = (): Formula => randomFormula(random, {
    depth: 4, modalDepth: modal ? 2 : 0, preds: i % 2 ? [['F', 1], ['p', 0]] : [['F', 1], ['R', 2]],
    constants: i % 5 ? ['a', 'b'] : ['a'], functions: i % 4 === 1 ? [['f', 1]] : [], identity: i % 3 !== 1,
  });
  const logic = LOGIC_NAMES[i % 7];
  const domains = DOMAIN_NAMES[(i >> 2) % 4];
  const global = i % 4 === 0;
  return { premises: [make(), make()].slice(i % 2), conclusion: make(), conditions: LOGICS[logic], global, domains, name: `${logic} ${domains}${global ? ' global' : ''}` };
}

function* faultsOfProof({ premises, conclusion, conditions, global, domains }: ReturnType<typeof randomQuery>, trace: TraceNode): Generator<string> {
  count('proofs checked');
  try {
    checkProof(present(trace, true, conditions, global, [...premises, conclusion]),
      { premises, conclusion, conditions, global, domains, universal: universal(conditions, global) });
  } catch (e) {
    yield `wrong proof: ${(e as Error).message.slice(0, 300)}`;
  }
}

/** What is wrong with the verdict on this query, if anything. */
function* faults(query: ReturnType<typeof randomQuery>): Generator<string> {
  const { premises, conclusion, conditions, global, domains } = query;
  const { status, ...rest } = solve(query, { ms: 300 }, true);
  count(status);
  if (status === 'unknown') return;
  for (const [how, other] of [['rephrased', rephrased(query)], ['in first-order logic', relational(query)]] as const) {
    const again = solve(other, { ms: 100 }).status;
    count(`${how}: ${again}`);
    if (again !== 'unknown' && again !== status) yield `${status}, but ${again} ${how}`;
  }
  if ('model' in rest && domains === 'constant') {
    count('models checked by the oracle');
    if (!refutes(rest.model, premises, conclusion, conditions as Condition[], global)) yield 'the oracle rejects the countermodel';
  }
  // These arguments are too easy for `solve` to need the guided search.
  const guided = prove(premises, conclusion, { conditions, global, domains, guided: true, trace: true, limits: { ms: 100 } });
  count(`guided: ${guided.status}`);
  if (guided.status === (status === 'valid' ? 'open' : 'closed')) yield `${status}, but ${guided.status} in the guided search`;
  if (guided.status === 'closed') yield* faultsOfProof(query, guided.trace!);
  if (!('trace' in rest)) return;
  yield* faultsOfProof(query, rest.trace!);
  if (domains !== 'constant') return;
  let found = null;
  try {
    found = findFiniteCountermodel(premises, conclusion, conditions as Condition[], { maxWorlds: 2, maxDomain: 2, global, maxBits: 11 });
    count('searched for countermodels by brute force');
  } catch { /* too many interpretations to enumerate */ }
  if (found) yield 'valid, but brute force finds a countermodel';
}

let wrong = 0;
const end = Date.now() + 1000 * seconds;
for (let i = 0; Date.now() < end; i++) {
  const query = randomQuery(i);
  for (const fault of faults(query)) {
    wrong++;
    console.log(`WRONG (${query.name}) ${showArgument(query)}\n  ${fault}`);
  }
}
console.log(tally);
console.log(`seed ${seed}: ${wrong} wrong`);
if (wrong > 0) process.exit(1);
