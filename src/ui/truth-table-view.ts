/** A truth table on the page: letters, premises and conclusion, with the counterexamples in bold. */
import type { Argument } from '../syntax/ast.ts';
import { show as print } from '../syntax/print.ts';
import type { TruthTable } from '../features/truth-table.ts';
import { math } from './math.ts';
import { h, table } from './vdom.ts';
import type { Element } from './vdom.ts';

export function truthTableView(t: TruthTable, { premises, conclusion }: Argument): Element {
  const counterexamples = t.rows.filter((r) => r.counterexample).length;
  const head = [...t.letters.map(math), ...premises.map((p) => math(print(p))), h('span', {}, '∴ ', math(print(conclusion))), ''];
  const rows = t.rows.map(({ values, counterexample }) => [
    ...values.map((v) => (counterexample ? h('b', {}, v) : v)),
    counterexample ? h('b', {}, 'counterexample') : '',
  ]);
  const good = t.legend.includes('designated') ? 'designated' : 'true';
  const upshot = counterexamples === 0 ? `No row has ${good} premises and a conclusion that is not ${good}: valid.`
    : `${counterexamples} row${counterexamples === 1 ? ' has' : 's have'} ${good} premises and a conclusion that is not ${good}: invalid.`;
  return h('details', {}, h('summary', {}, 'Truth table', h('span', { class: 'note' }, ` ${t.rows.length} rows`)),
    h('p', { class: 'note' }, `${t.legend} ${upshot}`), table(head, rows));
}
