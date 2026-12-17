/**
 * Times the whole analysis of the examples and the hard problems: `npm run bench`.
 * For each the time to the verdict and the total, in milliseconds; the quick ones in one line.
 */
import { analyze } from '../src/features/run.ts';
import { EXAMPLES } from '../src/ui/examples.ts';
import { DEFAULTS, readForm } from '../src/ui/input.ts';
import type { FormValues } from '../src/ui/input.ts';
import { COSMOLOGICAL, PELLETIER } from '../tests/problems.ts';

const cases: [string, Partial<FormValues>][] = [
  ...EXAMPLES.map((e): [string, FormValues] => [e.title, e.values]),
  ...Object.entries(PELLETIER).map(([n, argument]): [string, Partial<FormValues>] => [`Pelletier ${n}`, { argument }]),
  ['Cosmological argument', { argument: COSMOLOGICAL, domains: 'varying' }],
];

const ROUNDS = 5;
const median = (times: number[]) => times.sort((a, b) => a - b)[times.length >> 1];
const quick = { count: 0, verdict: 0, total: 0 };

for (const [title, values] of cases) {
  const read = readForm({ ...DEFAULTS, ...values });
  if (!read.ok) throw new Error(`${title}: ${read.message}`);
  const [verdicts, totals]: number[][] = [[], []];
  let status = '';
  for (let i = 0; i < ROUNDS; i++) {
    const start = performance.now();
    analyze(read.request, ({ validity }) => {
      if (!validity) return;
      verdicts.push(performance.now() - start);
      ({ status } = validity);
    });
    totals.push(performance.now() - start);
    if (totals[0] > 2000) break;
  }
  const [verdict, total] = [median(verdicts), median(totals)];
  if (total < 20) {
    quick.count++;
    quick.verdict += verdict;
    quick.total += total;
  } else console.log(`${title.padEnd(36)} ${status.padEnd(8)} ${verdict.toFixed(0).padStart(6)} ${total.toFixed(0).padStart(6)}`);
}
console.log(`${`${quick.count} others together`.padEnd(45)} ${quick.verdict.toFixed(0).padStart(6)} ${quick.total.toFixed(0).padStart(6)}`);
