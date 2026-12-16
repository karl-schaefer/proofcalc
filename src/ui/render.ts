/** Turns analysis results into page elements. */
import type { Argument, Formula } from '../syntax/ast.ts';
import { print, printArgument } from '../syntax/print.ts';
import { signature } from '../syntax/inspect.ts';
import type { Part, Tableau } from '../features/run.ts';
import type { Verdict } from '../features/solve.ts';
import type { Answer, PerPremise } from '../features/analysis.ts';
import type { Model } from '../model/model.ts';
import { h } from './vdom.ts';
import type { Element } from './vdom.ts';
import { lattice, worldGraph } from './graph.ts';
import { tableauList } from './tableau-view.ts';

export interface Context {
  argument: Argument;
  second?: Argument;
}

const table = (head: string[], rows: (string | Element)[][]): Element =>
  h('div', { class: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, head.map((c) => h('th', { scope: 'col' }, c)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))))));

const section = (title: string, ...children: (Element | Element[] | null)[]): Element =>
  h('section', {}, h('h2', {}, title), ...children);

const p = (content: string) => h('p', {}, content);

export function argumentView({ premises, conclusion }: Argument): Element {
  return section('The argument',
    premises.length > 0 ? h('ol', {}, premises.map((f) => h('li', {}, print(f)))) : p('No premises.'),
    p(`Conclusion: ${print(conclusion)}`));
}

export function errorView(source: string, message: string, pos: number): Element {
  const before = source.slice(0, pos).split('\n');
  const row = before.length - 1;
  const column = before[row].length;
  return h('div', { role: 'alert' },
    p(`Input error in line ${row + 1}, column ${column + 1}: ${message}.`),
    h('pre', {}, `${source.split('\n')[row]}\n${' '.repeat(column)}^`));
}

export function unknownExplanation(reason: string): string {
  return `The search ended without an answer (${reason}). Some arguments cannot be settled by any `
    + 'mechanical search, and this calculator never guesses. A longer time limit may help.';
}

/** Worlds, arrows, individuals and extensions as tables. */
export function modelTables(m: Model, formulas: Formula[]): Element[] {
  const { preds, funcs } = signature(formulas);
  const worlds = Array.from({ length: m.worlds }, (_, w) => w);
  const domain = Array.from({ length: m.domain }, (_, d) => d);
  const firstOrder = funcs.size > 0 || [...preds.values()].some((arity) => arity > 0);
  const result = [table(['World', 'Accesses'], worlds.map((w) =>
    [`w${w}`, m.access.filter(([a]) => a === w).map(([, b]) => `w${b}`).join(', ') || 'nothing']))];
  if (firstOrder) result.push(p(`Individuals (the same in every world): ${domain.join(', ')}.`));

  const tuples = (arity: number): number[][] =>
    arity === 0 ? [[]] : tuples(arity - 1).flatMap((t) => domain.map((d) => [...t, d]));
  const terms: string[][] = [];
  for (const [name, arity] of funcs) {
    for (const args of tuples(arity)) {
      if (terms.length >= 60) break;
      const row = m.funcs[name]?.find((r) => args.every((x, i) => r[i] === x));
      terms.push([arity === 0 ? name : `${name}(${args.join(',')})`, String(row ? row[arity] : 0)]);
    }
  }
  if (terms.length > 0) result.push(table(['Term', 'Denotes'], terms));

  if (preds.size > 0) {
    result.push(table(['Symbol', ...worlds.map((w) => `at w${w}`)], [...preds].map(([name, arity]) => [
      name,
      ...worlds.map((w) => {
        const rows = (m.preds[name] ?? []).filter((r) => r[0] === w).map((r) => r.slice(1));
        if (arity === 0) return rows.length > 0 ? 'true' : 'false';
        if (rows.length === 0) return 'empty';
        return rows.map((r) => (arity === 1 ? String(r[0]) : `⟨${r.join(',')}⟩`)).join(', ');
      }),
    ])));
  }
  return result;
}

export function modelView(m: Model, formulas: Formula[]): Element {
  return h('div', {},
    h('div', { class: 'scroll' }, worldGraph(m)),
    p('w0 is the world at which the conclusion is evaluated.'),
    modelTables(m, formulas));
}

const onDemand = (summary: string, content: Element) => h('details', {}, h('summary', {}, summary), content);

const all = ({ premises, conclusion }: Argument) => [...premises, conclusion];

const WORD = { valid: 'Valid', invalid: 'Invalid', unknown: 'Unknown' };

function verdictView(v: Verdict, context: Context): Element[] {
  const rest = v.status === 'valid' ? 'The conclusion follows from the premises.'
    : v.status === 'invalid' ? 'There is a countermodel.' : unknownExplanation(v.reason);
  const head = h('p', {}, h('strong', {}, `${WORD[v.status]}.`), ` ${rest}`);
  return v.status === 'invalid' ? [head, modelView(v.model, all(context.argument))] : [head];
}

function perPremise(
  rows: PerPremise[], context: Context, words: Record<Verdict['status'], string>, summary: string,
): Element {
  return table(['Premise', 'Result'], rows.map(({ premise, verdict }) => [
    `${premise + 1}. ${print(context.argument.premises[premise])}`,
    h('div', {}, words[verdict.status],
      verdict.status === 'invalid' ? onDemand(summary, modelView(verdict.model, all(context.argument))) : null),
  ]));
}

const setName = (indices: number[]) =>
  indices.length === 0 ? 'none (the conclusion is valid by itself)' : indices.map((i) => i + 1).join(', ');

function conclusionText(valid: Answer, contradictory: Answer): string {
  if (valid === 'yes') return 'The conclusion is logically valid by itself; the premises are not needed.';
  if (contradictory === 'yes') return 'The conclusion is contradictory: it cannot be true.';
  if (valid === 'no' && contradictory === 'no') {
    return 'The conclusion is contingent: neither logically valid nor contradictory.';
  }
  return `The conclusion alone: valid by itself ${valid}, contradictory ${contradictory}.`;
}

export function partView(part: Part, context: Context): Element {
  switch (part.part) {
    case 'duplicates':
      return p(part.data.map(([i, j]) => `Premise ${i + 1} repeats premise ${j + 1}.`).join(' '));
    case 'satisfiability': {
      const s = part.data;
      if (s.satisfiable === 'no') {
        return section('Premises', h('p', {}, h('strong', {}, 'Warning:'),
          ' the premises cannot all be true together, so the argument is valid whatever its conclusion says.'));
      }
      if (s.satisfiable === 'unknown') {
        return section('Premises', p(`Whether the premises can all be true together is unknown. ${unknownExplanation(s.reason)}`));
      }
      return section('Premises', p('The premises can all be true together.'),
        onDemand('A model of the premises', modelView(s.model, context.argument.premises)));
    }
    case 'validity':
      return section('Validity', ...verdictView(part.data, context));
    case 'conclusionAlone':
      return section('The conclusion alone', p(conclusionText(part.data.valid, part.data.contradictory)));
    case 'minimalSets': {
      const { sets, complete } = part.data;
      return section('Minimal premise sets',
        sets.length > 0
          ? table(['Premises that suffice', 'Note'], sets.map((s) =>
            [setName(s.premises), s.certain ? 'minimal' : 'possibly not minimal']))
          : p(complete ? 'No set of premises entails the conclusion.' : 'No entailing set of premises was found.'),
        complete ? null : p('The search was incomplete; there may be further sets.'));
    }
    case 'minimalLogic': {
      const { minima, certain, status } = part.data;
      const unknown = Object.values(status).includes('unknown');
      return section('Minimal logic',
        p(minima.length > 0 ? `Weakest logics in which the argument is valid: ${minima.join(', ')}.`
          : unknown ? 'No logic was shown to make the argument valid.' : 'The argument is invalid in all seven logics.'),
        certain ? null : p('Some verdicts are unknown, so a weaker logic might suffice.'),
        h('div', { class: 'scroll' }, lattice(part.data)));
    }
    case 'droppedPremises':
      return section('Dropping one premise', perPremise(part.data, context, {
        valid: 'Not needed: still valid without it.',
        invalid: 'Needed: invalid without it.',
        unknown: 'Unknown.',
      }, 'Countermodel without it'));
    case 'independence':
      return section('Independence of the premises', perPremise(part.data, context, {
        valid: 'Redundant: the other premises entail it.',
        invalid: 'Independent of the others.',
        unknown: 'Unknown.',
      }, 'Model of the others where it fails'));
    case 'comparison': {
      const c = part.data;
      const { second } = context;
      return section('Comparison of the two arguments',
        second ? p(`Second argument: ${printArgument(second.premises, second.conclusion)}`) : null,
        table(['Question', 'Answer'], [
          ['First argument', WORD[c.first]],
          ['Second argument', WORD[c.second]],
          ['Does the first conclusion entail the second?', c.conclusionForward],
          ['Does the second conclusion entail the first?', c.conclusionBackward],
          ['Do the first premises entail all the second premises?', c.premisesForward],
          ['Do the second premises entail all the first premises?', c.premisesBackward],
        ]));
    }
  }
}

export function tableauSummary({ status, reason }: Tableau): string {
  if (status === 'closed') return 'Every branch is closed: the argument is valid.';
  if (status === 'open') return 'A branch is open and complete: it describes a countermodel.';
  return `The tableau is not finished (${reason}).`;
}

export function tableauText(t: Tableau): Element {
  return h('details', {}, h('summary', {}, 'The tableau as a list'), tableauList(t.root));
}
